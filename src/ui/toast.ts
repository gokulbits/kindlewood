import { h } from "./dom";

export type ToastKind = "info" | "good" | "warn" | "bad" | "epic" | "legendary";

let root: HTMLElement | null = null;

export function toast(text: string, kind: ToastKind = "info", action?: { label: string; run: () => void }, ms = 4500): void {
  root ??= document.getElementById("toasts");
  if (!root) return;
  const el = h("div", { class: `toast toast-${kind}`, role: "status" }, h("span", {}, text));
  if (action) el.append(h("button", { class: "toast-action", onclick: () => { action.run(); el.remove(); } }, action.label));
  el.addEventListener("click", (e) => {
    if ((e.target as HTMLElement).tagName !== "BUTTON") el.remove();
  });
  root.append(el);
  while (root.children.length > 5) root.firstElementChild?.remove();
  setTimeout(() => el.classList.add("toast-out"), ms);
  setTimeout(() => el.remove(), ms + 400);
}
