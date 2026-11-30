import { APP_URL } from "./config.js";
import { refreshEntitlement, refreshUntilPro } from "./lib/entitlement.js";

const APP_ORIGIN = new URL(APP_URL).origin;

function refreshQuietly() {
  refreshEntitlement({ interactive: false }).catch(() => {});
}

chrome.runtime.onInstalled.addListener(refreshQuietly);
chrome.runtime.onStartup.addListener(refreshQuietly);

// From the website (/upgrade/success) via externally_connectable.
// The message is only a hint to re-check; the plan always comes from the server.
chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  if (!sender.url || new URL(sender.url).origin !== APP_ORIGIN) return false;
  if (message?.type !== "PAID") return false;

  refreshUntilPro()
    .then((e) => sendResponse({ ok: true, plan: e?.plan ?? null }))
    .catch(() => sendResponse({ ok: false }));
  return true; // keep the channel open for the async response
});
