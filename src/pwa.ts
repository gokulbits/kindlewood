import { toast } from "./ui/toast";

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

/** Registers the service worker in production builds and offers a reload when a new version is ready. */
export function registerServiceWorker(beforeReload: () => void): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .then((reg) => {
        navigator.serviceWorker.ready.then(() => { offlineReady = true; });
        const offer = (w: ServiceWorker) =>
          toast("A new version of Kindlewood is ready.", "info", { label: "Update", run: () => { beforeReload(); w.postMessage("skipWaiting"); } }, 30000);
        if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
        reg.addEventListener("updatefound", () => {
          const w = reg.installing;
          w?.addEventListener("statechange", () => {
            // only an update counts; the very first install just quietly makes the game work offline
            if (w.state === "installed" && navigator.serviceWorker.controller) offer(w);
          });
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
  });
}
