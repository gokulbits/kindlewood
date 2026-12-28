import type { Game } from "../game";
import { h } from "./dom";

/** Part of a tab that rebuilds itself only when its shape changes, and patches text the rest of the time. */
export abstract class Section {
  el = h("div", { class: "late-section" });
  private key: string | null = null;
  constructor(protected game: Game) {}
  protected abstract structureKey(): string;
  protected abstract build(): void;
  protected abstract refresh(): void;
  update(): void {
    const k = this.structureKey();
    if (k !== this.key) {
      this.key = k;
      this.el.replaceChildren();
      this.build();
    }
    this.refresh();
  }
}
