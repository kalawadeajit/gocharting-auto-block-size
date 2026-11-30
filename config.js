// Where the website + API live. Change to your production domain before publishing,
// and keep manifest.json host_permissions / externally_connectable in sync.
export const APP_URL = "https://auto-block-size-extension-payment-w.vercel.app";
// export const APP_URL = "http://localhost:3000";

// How long a fetched plan is trusted before it is re-checked with the server.
export const ENTITLEMENT_TTL_MS = 6 * 60 * 60 * 1000;
