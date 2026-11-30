/**
 * Classic-script version of lib/plan.js for content scripts (which can't use
 * static `import`). List it before your own content script in manifest.json:
 *
 *   "content_scripts": [{
 *     "matches": ["https://example.com/*"],
 *     "js": ["content/plan-helper.js", "content/your-script.js"]
 *   }]
 *
 * Then in your script:
 *   const plan = await MyExtPlan.getCachedPlan();   // "free" | "pro"
 *   MyExtPlan.onPlanChanged((plan) => { ... });
 *
 * Content scripts can read chrome.storage.local directly; no extra permission needed.
 */
(() => {
  const STORAGE_KEY = "entitlement";

  async function readCachedEntitlement() {
    const result = await chrome.storage.local.get(STORAGE_KEY);
    return result[STORAGE_KEY] ?? null;
  }

  async function getCachedPlan() {
    const e = await readCachedEntitlement();
    if (!e || e.plan !== "pro") return "free";
    if (e.validUntil && new Date(e.validUntil).getTime() < Date.now()) return "free";
    return "pro";
  }

  function onPlanChanged(callback) {
    const listener = (changes, area) => {
      if (area === "local" && STORAGE_KEY in changes) getCachedPlan().then(callback);
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }

  globalThis.MyExtPlan = Object.freeze({ readCachedEntitlement, getCachedPlan, onPlanChanged });
})();
