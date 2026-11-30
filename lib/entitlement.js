import { ENTITLEMENT_TTL_MS } from "../config.js";
import { apiFetch, NotSignedInError } from "./auth.js";
import { STORAGE_KEY, readCachedEntitlement } from "./plan.js";

export { readCachedEntitlement };

/**
 * Fetches { plan, status, validUntil, email } from the server and caches it.
 * Returns null when the user is not signed in (and clears the cache).
 */
export async function refreshEntitlement({ interactive = false } = {}) {
  try {
    const data = await apiFetch("/api/ext/entitlement", { interactive });
    const entry = {
      plan: data.plan === "pro" ? "pro" : "free",
      status: data.status ?? "none",
      validUntil: data.validUntil ?? null,
      cancelAtCycleEnd: !!data.cancelAtCycleEnd,
      email: data.email ?? null,
      fetchedAt: Date.now(),
    };
    await chrome.storage.local.set({ [STORAGE_KEY]: entry });
    return entry;
  } catch (err) {
    if (err instanceof NotSignedInError) {
      await chrome.storage.local.remove(STORAGE_KEY);
      return null;
    }
    throw err;
  }
}

/** Cached value if fresh (< ~6h), otherwise refreshed from the server. */
export async function getEntitlement() {
  const cached = await readCachedEntitlement();
  if (cached && Date.now() - cached.fetchedAt < ENTITLEMENT_TTL_MS) return cached;
  return refreshEntitlement();
}

/** After payment the webhook may land a few seconds later: retry until Pro (~30s max). */
export async function refreshUntilPro() {
  const delays = [0, 2000, 4000, 8000, 15000];
  let last = null;
  for (const delay of delays) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    try {
      last = await refreshEntitlement();
      if (!last || last.plan === "pro") return last;
    } catch {
      /* network hiccup: keep trying */
    }
  }
  return last;
}

export async function clearEntitlement() {
  await chrome.storage.local.remove(STORAGE_KEY);
}
