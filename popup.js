import { APP_URL } from "./config.js";
import { apiFetch, getGoogleToken, lastAuthError, signOut } from "./lib/auth.js";
import { clearEntitlement, readCachedEntitlement, refreshEntitlement } from "./lib/entitlement.js";

const $ = (id) => document.getElementById(id);
const VIEWS = ["view-loading", "view-signed-out", "view-free", "view-pro"];

function show(viewId) {
  for (const id of VIEWS) $(id).hidden = id !== viewId;
  $("footer").hidden = viewId === "view-signed-out" || viewId === "view-loading";
}

function showError(message) {
  $("error").textContent = message || "";
  $("error").hidden = !message;
}

function formatDate(iso) {
  return iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
}

function render(e) {
  const badge = $("plan-badge");
  if (!e) {
    badge.hidden = true;
    show("view-signed-out");
    return;
  }
  for (const el of document.querySelectorAll(".email")) el.textContent = e.email || "";
  badge.hidden = false;

  const isPro = e.plan === "pro" && (!e.validUntil || new Date(e.validUntil) > new Date());
  badge.textContent = isPro ? "Pro" : "Free";
  badge.classList.toggle("pro", isPro);

  if (isPro) {
    const label = e.cancelAtCycleEnd ? "Pro until" : e.status === "pending" ? "Payment retrying · access until" : "Renews on";
    $("renewal").textContent = e.validUntil ? `${label} ${formatDate(e.validUntil)}` : "";
    show("view-pro");
  } else {
    show("view-free");
  }
}

function setBusy(busy) {
  for (const b of document.querySelectorAll("button")) b.disabled = busy;
}

async function refresh({ interactive = false } = {}) {
  showError("");
  try {
    render(await refreshEntitlement({ interactive }));
  } catch (err) {
    showError(err?.message || "Could not reach the server.");
  }
}

/** Gets a one-time token and opens the website already signed in. */
async function openWebsite(path) {
  setBusy(true);
  showError("");
  try {
    const { token } = await apiFetch("/api/ext/handoff", { method: "POST" });
    await chrome.tabs.create({ url: `${APP_URL}${path}?t=${encodeURIComponent(token)}` });
    window.close();
  } catch (err) {
    showError(err?.message || "Could not open the website.");
  } finally {
    setBusy(false);
  }
}

$("btn-sign-in").addEventListener("click", async () => {
  setBusy(true);
  const token = await getGoogleToken(true);
  if (!token) {
    setBusy(false);
    showError(`Sign-in failed: ${lastAuthError || "cancelled or not available in this browser."}`);
    return;
  }
  await refresh();
  setBusy(false);
});

$("btn-upgrade").addEventListener("click", () => openWebsite("/upgrade"));
$("btn-manage").addEventListener("click", () => openWebsite("/account"));

$("btn-refresh").addEventListener("click", async () => {
  setBusy(true);
  await refresh();
  setBusy(false);
});

$("btn-sign-out").addEventListener("click", async () => {
  setBusy(true);
  await signOut();
  await clearEntitlement();
  render(null);
  setBusy(false);
});

// Show the cached state instantly, then refresh from the server.
(async () => {
  const cached = await readCachedEntitlement();
  if (cached) render(cached);
  else show("view-loading");
  await refresh();
})();
