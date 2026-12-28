import { h } from "./dom";

export type ToastKind = "info" | "good" | "warn" | "bad" | "epic" | "legendary";

let root: HTMLElement | null = null;

export function toast(text: string, kind: ToastKind = "info", action?: { label: string; run: () => void }, ms = 4500): void {
  root ??= document.getElementById("toasts");
  if (!root) return;
  const el = h("div", { class: `toast toast-${kind}`, role: "status" }, h("span", {}, text));
  if (action) el.append(h("button", { class: "toast-action", onclick: () => { action.run(); el.remove(); } }, action.label));
  el.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).tagName !== "BUTTON") leave(el);
  });
  root.append(el);
  // a few at a time, or they'd cover the camp: the oldest goes first, unless it's asking something
  const room = innerWidth < 560 ? 2 : 3;
  const up = [...root.querySelectorAll<HTMLElement>(".toast:not(.toast-out)")];
  let over = up.length - room;
  for (const old of [...up.filter((o) => !o.querySelector("button")), ...up.filter((o) => o.querySelector("button"))])
    if (over > 0 && old !== el) {
      over--;
      leave(old);
    }
  setTimeout(() => leave(el), ms);
}

/** Fade out and close the gap it leaves, so the ones below slide up instead of jumping. */
function leave(el: HTMLElement): void {
  if (!el.isConnected || el.classList.contains("toast-out")) return;
  el.style.marginTop = `-${el.offsetHeight + 8}px`;
  el.classList.add("toast-out");
  setTimeout(() => el.remove(), 320);
}
