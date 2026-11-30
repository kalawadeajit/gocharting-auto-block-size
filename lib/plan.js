/**
 * Read-only helpers for the cached plan (ES module, for the popup / background /
 * extension pages). Content scripts: use content/plan-helper.js instead.
 *
 * The cache is a UI hint only. Anything that costs you money or must be enforced
 * belongs on your server, which checks entitlement itself.
 */

export const STORAGE_KEY = "entitlement";

/** @returns {Promise<{plan:"free"|"pro",status:string,validUntil:string|null,cancelAtCycleEnd:boolean,email:string|null,fetchedAt:number}|null>} */
export async function readCachedEntitlement() {
  const result = await chrome.storage.local.get(STORAGE_KEY);
  return result[STORAGE_KEY] ?? null;
}

/** "pro" only if the cached plan is pro AND its validUntil hasn't passed. */
export async function getCachedPlan() {
  const e = await readCachedEntitlement();
  if (!e || e.plan !== "pro") return "free";
  if (e.validUntil && new Date(e.validUntil).getTime() < Date.now()) return "free";
  return "pro";
}

export async function isPro() {
  return (await getCachedPlan()) === "pro";
}

/** Calls `callback(plan)` whenever the cached plan changes. Returns an unsubscribe function. */
export function onPlanChanged(callback) {
  const listener = (changes, area) => {
    if (area === "local" && STORAGE_KEY in changes) getCachedPlan().then(callback);
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
