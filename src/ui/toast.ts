import { h } from "./dom";

export type ToastKind = "info" | "good" | "warn" | "bad" | "epic" | "legendary";
type Action = { label: string; run: () => void };

let root: HTMLElement | null = null;
/** pushed out before their time but with something to offer: they come back when there's room */
const waiting: (() => void)[] = [];
const MAX_WAITING = 5;
const again = new WeakMap<HTMLElement, () => void>();

// a few at a time, or they'd cover the camp
const room = () => (innerWidth < 560 ? 2 : 3);
const showing = () => [...(root?.querySelectorAll<HTMLElement>(".toast:not(.toast-out)") ?? [])];

export function toast(text: string, kind: ToastKind = "info", action?: Action, ms = 4500): void {
  root ??= document.getElementById("toasts");
  if (!root) return;
  const el = h("div", { class: `toast toast-${kind}`, role: "status" }, h("span", {}, text));
  if (action) {
    el.append(h("button", { class: "toast-action", onclick: () => { action.run(); leave(el); } }, action.label));
    again.set(el, () => toast(text, kind, action, ms));
  }
  el.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).tagName !== "BUTTON") leave(el);
  });
  // the newest always shows; the oldest makes way, plain ones before any with a button
  const up = showing();
  const order = [...up.filter((o) => !again.has(o)), ...up.filter((o) => again.has(o))];
  for (const old of order.slice(0, Math.max(0, up.length + 1 - room()))) {
    const back = again.get(old);
    if (back && waiting.length < MAX_WAITING) waiting.push(back);
    leave(old, false);
  }
  root.append(el);
  setTimeout(() => leave(el), ms);
}

/** Fade out and close the gap it leaves, so the ones below slide up instead of jumping. */
function leave(el: HTMLElement, next = true): void {
  if (!el.isConnected || el.classList.contains("toast-out")) return;
  el.style.marginTop = `-${el.offsetHeight + 8}px`;
  el.classList.add("toast-out");
  setTimeout(() => el.remove(), 320);
  if (next && showing().length < room()) waiting.shift()?.();
}
