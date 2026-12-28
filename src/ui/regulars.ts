import type { Game } from "../game";
import { REGULARS, STEPS, hasKeepsake, hear, keepsakes, regularById, stepsOpen, untold } from "../engine/regulars";
import { h } from "./dom";
import { Section } from "./section";
import { modal } from "./modal";

/** What someone has told you so far, with anything new last. */
export function tellStory(game: Game, id: string): void {
  const s = game.state;
  const def = regularById.get(id);
  const r = s.regulars[id];
  if (!def || !r) return;
  const open = stepsOpen(r.served);
  const heard = r.heard;
  hear(s, id);
  const parts: Node[] = def.story.slice(0, open).map((text, i) => h("p", { class: i < heard && heard < open ? "muted" : "" }, text));
  if (hasKeepsake(r)) parts.push(h("p", { class: "keepsake" }, h("b", {}, def.keepsake.name), h("br"), def.keepsake.text));
  else parts.push(h("p", { class: "small muted" }, `There's more to tell. Fill ${STEPS[open] - r.served} more order${STEPS[open] - r.served === 1 ? "" : "s"} for them to hear it.`));
  modal(def.name, h("div", { class: "story" }, ...parts), [{ label: heard < open && hasKeepsake(r) ? "Put it on the shelf" : "Close", kind: "primary", run: () => { if (heard < open && hasKeepsake(r)) game.scene.shelved(); } }]);
}

/** Everything on the keepsake shelf, and who left it. */
export function showKeepsakes(game: Game): void {
  const got = keepsakes(game.state);
  modal(
    "Keepsakes",
    h("div", { class: "story" }, ...got.map((r) => h("p", { class: "keepsake" }, h("b", {}, r.keepsake.name), h("span", { class: "muted" }, ` from ${r.name}`), h("br"), r.keepsake.text))),
    [{ label: "Close", kind: "primary" }],
  );
}

/** The neighbours you've met, and how much of each one's story you know. */
export class NeighboursSection extends Section {
  protected structureKey(): string {
    return REGULARS.map((r) => `${this.game.state.regulars[r.id]?.served ?? 0}.${this.game.state.regulars[r.id]?.heard ?? 0}`).join();
  }

  protected build(): void {
    const s = this.game.state;
    const met = REGULARS.filter((r) => s.regulars[r.id]);
    if (!met.length) return;
    const got = keepsakes(s).length;
    const news = new Set(untold(s));
    this.el.append(
      h("div", { class: "late-head" }, h("h3", { class: "inked" }, "Neighbours"), h("span", { class: "badge" }, `${met.length}/${REGULARS.length} met`)),
      h("p", { class: "small muted" }, `Fill someone's orders and they'll tell you more about themselves. Hear the whole story and they leave you a keepsake${got ? ` (${got}/${REGULARS.length} on the shelf)` : ""}. Turning anyone away costs nothing.`),
    );
    for (const r of met) {
      const st = s.regulars[r.id];
      const open = stepsOpen(st.served);
      this.el.append(
        h(
          "div",
          { class: "task neighbour" },
          h("div", { class: "row-between" }, h("b", {}, r.name), h("span", { class: "muted small" }, hasKeepsake(st) ? r.keepsake.name : `part ${open} of ${STEPS.length}`)),
          h(
            "div",
            { class: "row-between" },
            h("span", { class: "small muted" }, `${st.served} order${st.served === 1 ? "" : "s"} filled${open < STEPS.length ? `, more at ${STEPS[open]}` : ""}`),
            h("button", { class: `btn btn-small${news.has(r) ? " btn-primary" : ""}`, onclick: () => { tellStory(this.game, r.id); this.update(); } }, news.has(r) ? "Listen" : "Read again"),
          ),
        ),
      );
    }
  }

  protected refresh(): void {}
}
