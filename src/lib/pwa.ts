/**
 * Offline support for the web app: registers the service worker (/sw.js,
 * written into the build by scripts/build-sw.mjs), which saves every file
 * on the phone. It needs a production build on a secure (HTTPS) page, e.g.
 * the home server (`npm run home`). The Android app (APK) has all its files
 * inside it, so it skips this.
 */
let started = false;

export function startPwa() {
  if (started || typeof window === "undefined") return;
  started = true;
  if (navigator.userAgent.includes("TogetherApp")) return;
  if (process.env.NODE_ENV !== "production" || !window.isSecureContext || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker
    .register("/sw.js", { scope: "/", updateViaCache: "none" })
    .catch((err) => console.warn("Offline support unavailable", err));
}
