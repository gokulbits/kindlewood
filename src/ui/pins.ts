import type { Game } from "../game";
import { MAX_PINS, isPinned, pinLocked, pinName, pinView } from "../engine/pins";
import type { Pin } from "../engine/pins";
import { itemById, recipeFor } from "../engine/content";
import { fmt, fmtInt } from "../engine/num";
import { h, setText, toggleClass } from "./dom";
import { Section } from "./section";

/** A small Pin / Unpin switch for anything that can be a goal. Hides itself once there's nothing to pin. */
export class PinButton {
  el: HTMLButtonElement;
  constructor(private game: Game, private pin: Pin) {
    this.el = h("button", { class: "link pin", onclick: () => { game.togglePin(pin); this.update(); } });
    this.update();
  }
  update(): void {
    const s = this.game.state;
    const on = isPinned(s, this.pin);
    this.el.hidden = !on && !!pinLocked(s, this.pin);
    setText(this.el, on ? "Unpin" : "Pin");
    if (this.el.getAttribute("aria-pressed") !== String(on)) {
      this.el.setAttribute("aria-pressed", String(on));
      this.el.title = on ? "Take this off your goals" : "Make this a goal: helpers on Best or Auto work toward it first";
      this.el.setAttribute("aria-label", `${on ? "Unpin" : "Pin"} ${pinName(this.pin)}`);
    }
  }
}

interface Row {
  pin: Pin;
  bar: HTMLElement;
  pct: HTMLElement;
  parts: HTMLElement;
  why: HTMLElement;
  go: HTMLButtonElement;
  to: { tab: string; skill?: string };
}

/** The goals you've pinned, how far each has got, and what it's waiting for. */
export class PinsSection extends Section {
  private rows: Row[] = [];
  private at = 0;

  protected structureKey(): string {
    return this.game.state.pins.map((p) => p.kind + p.id).join() || "none";
  }

  protected build(): void {
    const s = this.game.state;
    this.at = 0;
    this.rows = [];
    const card = h("section", { class: "card" }, h("div", { class: "card-head" }, h("h3", {}, "Pinned goals"), h("span", { class: "badge" }, `${s.pins.length}/${MAX_PINS}`)));
    this.el.append(card);
    if (!s.pins.length) {
      card.append(h("p", { class: "small muted" }, "Pick something you want next and your helpers work toward it first. Press Pin beside a tool or some gear in Skills, or on a building or great work in Build."));
      return;
    }
    for (const pin of s.pins) {
      const row: Row = {
        pin,
        bar: h("div", { class: "xpbar-fill" }),
        pct: h("span", { class: "muted small" }),
        parts: h("p", { class: "small muted" }),
        why: h("p", { class: "small" }),
        go: h("button", { class: "btn btn-small", onclick: () => this.game.show(row.to.tab, row.to.skill) }),
        to: { tab: "build" },
      };
      card.append(
        h(
          "div",
          { class: "task" },
          h("div", { class: "row-between" }, h("b", {}, pinName(pin)), row.pct),
          h("div", { class: "xpbar thin" }, row.bar),
          row.parts,
          row.why,
          h("div", { class: "row-between" }, row.go, new PinButton(this.game, pin).el),
        ),
      );
      this.rows.push(row);
    }
  }

  protected refresh(): void {
    // following each chain down is more work than the other lines here, and it changes slowly
    const now = performance.now();
    if (this.at && now - this.at < 1000) return;
    this.at = now;
    const s = this.game.state;
    const n = s.settings.notation;
    for (const r of this.rows) {
      if (!isPinned(s, r.pin)) continue;
      const v = pinView(s, r.pin);
      r.bar.style.width = `${(v.share * 100).toFixed(1)}%`;
      toggleClass(r.bar, "done", v.ready);
      setText(r.pct, `${Math.floor(v.share * 100)}%`);
      const parts = v.parts.map((p) => `${fmtInt(p.have, n)}/${fmtInt(p.need, n)} ${itemById.get(p.item)?.name ?? p.item}`);
      if (v.gold) parts.push(`${fmt(v.gold.have.lt(v.gold.need) ? v.gold.have : v.gold.need, n)}/${fmt(v.gold.need, n)} gold`);
      if (v.trophies) parts.push(`${Math.min(v.trophies.have, v.trophies.need)}/${v.trophies.need} elite trophies`);
      setText(r.parts, parts.join(" · "));
      setText(r.why, v.holdup);
      toggleClass(r.why, "ok", v.ready);
      toggleClass(r.go, "btn-primary", v.ready);
      const skill = v.skill ?? (r.pin.kind === "item" ? recipeFor.get(r.pin.id)?.skill : undefined);
      r.to = skill && !v.ready ? { tab: "skills", skill } : { tab: "build" };
      setText(r.go, r.to.tab === "build" ? "Go to Build" : "Show me");
    }
  }
}
