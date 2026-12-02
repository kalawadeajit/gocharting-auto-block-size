import { APP_URL } from "../config.js";

/** Reason the last getGoogleToken() call failed (for showing in the UI). */
export let lastAuthError = "";

/** Google access token from chrome.identity, or null if not signed in (non-interactive). */
export async function getGoogleToken(interactive = false) {
  try {
    const result = await chrome.identity.getAuthToken({ interactive });
    // Chrome 105+ resolves to { token }, older versions to the token string.
    const token = typeof result === "string" ? result : result?.token;
    lastAuthError = "";
    return token || null;
  } catch (err) {
    lastAuthError = err instanceof Error ? err.message : String(err);
    return null; // not signed in, user closed the dialog, or unsupported browser
  }
}

export async function removeCachedToken(token) {
  if (!token) return;
  try {
    await chrome.identity.removeCachedAuthToken({ token });
  } catch {
    /* ignore */
  }
}

export class NotSignedInError extends Error {}

/**
 * Calls the backend with `Authorization: Bearer <google token>`.
 * On 401 the cached token is dropped and the call retried once with a fresh token.
 */
export async function apiFetch(path, { method = "GET", interactive = false } = {}) {
  let token = await getGoogleToken(interactive);
  if (!token) throw new NotSignedInError("Not signed in");

  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${APP_URL}${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401 && attempt === 0) {
      await removeCachedToken(token);
      token = await getGoogleToken(false);
      if (!token) throw new NotSignedInError("Not signed in");
      continue;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `Request failed (${res.status})`);
    return data;
  }
  throw new NotSignedInError("Not signed in");
}

export async function signOut() {
  const token = await getGoogleToken(false);
  await removeCachedToken(token);
  try {
    await chrome.identity.clearAllCachedAuthTokens();
  } catch {
    /* older Chrome */
  }
}
