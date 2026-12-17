import { h } from "./ui/dom";

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
}

let installPrompt: InstallPrompt | null = null;
/** True once the service worker has cached the game, so it runs with no connection. */
export let offlineReady = false;
export const canInstall = () => installPrompt !== null;
export const installed = () => matchMedia("(display-mode: standalone)").matches;

export async function promptInstall(): Promise<void> {
  const p = installPrompt;
  if (!p) return;
  installPrompt = null;
  await p.prompt();
  await p.userChoice.catch(() => undefined);
}

window.addEventListener("beforeinstallprompt", (e) => {
  // keep it for the Settings button instead of the browser's own banner
  e.preventDefault();
  installPrompt = e as InstallPrompt;
});
window.addEventListener("appinstalled", () => {
  installPrompt = null;
  void keepStorage();
});

/**
 * Browsers may clear a site's storage when space runs low, and Safari does after about a week
 * without a visit. Asking for persistent storage keeps the save and the offline copy safe.
 * null means the browser can't say.
 */
export let storageKept: boolean | null = null;
export const canKeepStorage = () => typeof navigator.storage?.persist === "function";

export async function checkStorage(): Promise<boolean | null> {
  if (typeof navigator.storage?.persisted !== "function") return (storageKept = null);
  storageKept = await navigator.storage.persisted().catch(() => null);
  return storageKept;
}

/** Ask once it matters. Chrome and Safari decide quietly; Firefox may ask the player. */
export async function keepStorage(): Promise<boolean | null> {
  if (!canKeepStorage()) return null;
  if ((await checkStorage()) === true) return true;
  storageKept = await navigator.storage.persist().catch(() => false);
  return storageKept;
}

/** Seconds the update notice counts down before it reloads. */
const UPDATE_COUNTDOWN = 5;

/**
 * A new version is waiting: say so and swap it in after a short countdown. A popup that's open
 * (like the away summary) holds the countdown, so reloading doesn't throw it away unread.
 */
function announceUpdate(w: ServiceWorker, beforeReload: () => void): void {
  if (document.getElementById("update-bar")) return;
  let left = UPDATE_COUNTDOWN;
  const msg = h("span", {});
  const now = h("button", { class: "update-now", type: "button", onclick: () => go() }, "Update now") as HTMLButtonElement;
  const bar = h("div", { id: "update-bar", class: "update-bar", role: "alert" }, msg, now);
  document.body.append(bar);
  const popupOpen = () => (document.getElementById("modal-root")?.childElementCount ?? 0) > 0;
  const tick = () => {
    if (popupOpen()) {
      msg.textContent = "A new version of Kindlewood is ready. It'll update once you close this.";
      return;
    }
    if (left <= 0) return go();
    msg.textContent = `A new version of Kindlewood is ready. Updating in ${left}…`;
    left--;
  };
  const timer = setInterval(tick, 1000);
  tick();
  function go(): void {
    clearInterval(timer);
    msg.textContent = "Updating…";
    now.disabled = true;
    beforeReload();
    w.postMessage("skipWaiting");
    // controllerchange normally reloads; this is in case the swap never comes
    setTimeout(() => location.reload(), 4000);
  }
}

/** Registers the service worker in production builds and swaps in new versions as they land. */
export function registerServiceWorker(beforeReload: () => void): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  // the renderer boots before this runs, so the page has usually finished loading by now;
  // waiting for a load event that already fired meant the worker was never set up
  const start = () => {
    navigator.serviceWorker
      .register("./sw.js")
      .then((reg) => {
        navigator.serviceWorker.ready.then(() => { offlineReady = true; });
        const offer = (w: ServiceWorker) => announceUpdate(w, beforeReload);
        if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const w = reg.installing;
          w?.addEventListener("statechange", () => {
            // only an update counts; the very first install just quietly makes the game work offline
            if (w.state === "installed" && navigator.serviceWorker.controller) offer(w);
          });
        });
        // a tab left open for days should still hear about new versions
        const check = () => void reg.update().catch(() => undefined);
        setInterval(check, 30 * 60 * 1000);
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") check();
        });
      })
      .catch(() => {
        // file:// or a browser that refuses; the game runs fine without it
      });
    // the first install also changes controller (clients.claim); only a swap from an old worker needs a reload
    const hadController = !!navigator.serviceWorker.controller;
    let reloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloading || !hadController) return;
      reloading = true;
      location.reload();
    });
  };
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}
