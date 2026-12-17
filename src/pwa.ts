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

/** Set once a newer worker has taken over this page, so the swap is just a reload. */
let swapped = false;

/**
 * A new version is in: say so and swap it in after a short countdown. A popup that's open
 * (like the away summary) holds the countdown, so reloading doesn't throw it away unread.
 * `w` is a worker still waiting its turn, from builds that didn't take over on their own.
 */
function announceUpdate(beforeReload: () => void, w?: ServiceWorker): void {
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
    if (swapped || !w) return location.reload();
    w.postMessage("skipWaiting");
    // the swap reloads; this is in case it never comes
    setTimeout(() => location.reload(), 4000);
  }
  goNow = () => { if (!popupOpen() && left <= 0) go(); };
}
let goNow: (() => void) | null = null;

/** Registers the service worker in production builds and swaps in new versions as they land. */
export function registerServiceWorker(beforeReload: () => void): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  const sw = navigator.serviceWorker;
  // a new worker checks which pages can handle the swap themselves and reloads the rest
  sw.addEventListener("message", (e) => {
    if (e.data === "ping") (e.source as ServiceWorker | null)?.postMessage("pong");
  });
  sw.startMessages();
  // the first install also takes over (clients.claim); only a swap from an old worker is news
  const hadController = !!sw.controller;
  sw.addEventListener("controllerchange", () => {
    if (!hadController) return;
    swapped = true;
    announceUpdate(beforeReload);
    goNow?.();
  });
  // the renderer boots before this runs, so the page has usually finished loading by now;
  // waiting for a load event that already fired meant the worker was never set up
  const start = () => {
    sw.register("./sw.js")
      .then((reg) => {
        sw.ready.then(() => { offlineReady = true; });
        if (reg.waiting && sw.controller) announceUpdate(beforeReload, reg.waiting);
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
  };
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}
