import { h } from "./dom";

export interface ModalButton {
  label: string;
  kind?: "primary" | "danger" | "plain";
  run?: () => void | boolean;
}

/** Opens a modal; a button's run() returning false keeps it open. */
export function modal(title: string, body: Node | string, buttons: ModalButton[] = [{ label: "OK", kind: "primary" }], onClose?: () => void): () => void {
  const root = document.getElementById("modal-root")!;
  let open = true;
  const close = () => {
    if (!open) return;
    open = false;
    wrap.remove();
    document.removeEventListener("keydown", onKey);
    onClose?.();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") close();
  };
  const card = h(
    "div",
    { class: "modal", role: "dialog", "aria-modal": "true", "aria-label": title },
    h("h2", {}, title),
    h("div", { class: "modal-body" }, body),
    h(
      "div",
      { class: "modal-buttons" },
      ...buttons.map((b) =>
        h("button", { class: `btn btn-${b.kind ?? "plain"}`, onclick: () => { if (b.run?.() !== false) close(); } }, b.label),
      ),
    ),
  );
  const wrap = h("div", { class: "modal-wrap", onclick: (e: Event) => { if (e.target === wrap) close(); } }, card);
  root.append(wrap);
  document.addEventListener("keydown", onKey);
  // a long one opens at its top, not down at the button
  (card.querySelector(".btn-primary, .btn") as HTMLElement | null)?.focus({ preventScroll: true });
  return close;
}
