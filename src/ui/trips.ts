import { h, setDisabled, setText, toggleClass } from "./dom";
import { KeyedPanel } from "./panels";
import { itemIcon } from "../render/icons";
import { fmt, fmtInt, fmtTime } from "../engine/num";
import { itemById } from "../engine/content";
import { computeMods } from "../engine/modifiers";
import { campIncome } from "../engine/income";
import { EXPEDITIONS, TRIPS, collectExpedition, crewSlots, destOpen, expeditionById, expeditionsOpen, haulOf, sendExpedition, tripGold } from "../engine/expeditions";
import type { ExpeditionDef } from "../engine/expeditions";
import { toast } from "./toast";

interface TripRow {
  i: number;
  fill: HTMLElement;
  left: HTMLElement;
  btn: HTMLButtonElement;
  /** item id -> its count in the haul */
  loot: Map<string, HTMLElement>;
}

export class TripsPanel extends KeyedPanel {
  private rows: TripRow[] = [];
  private sendBtns: HTMLButtonElement[] = [];
  private pays: { d: ExpeditionDef; el: HTMLElement }[] = [];
  private free = h("span", { class: "badge" });

  protected structureKey(): string {
    const s = this.game.state;
    return [expeditionsOpen(s), s.stats.bestZone, crewSlots(computeMods(s)), s.expeditions.trips.map((t) => `${t.dest}${t.left > 0}`).join()].join("|");
  }

  protected build(): void {
    const s = this.game.state;
    this.rows = [];
    this.sendBtns = [];
    this.pays = [];
    if (!expeditionsOpen(s)) {
      this.el.append(h("p", { class: "small muted" }, "Once the Training Yard is up, you can send crews out on trips to far places. They come back hours later with materials, gold and sometimes a relic, even while you're away."));
      return;
    }
    this.el.append(
      h("p", { class: "small" }, "Send a crew to a far place. They're gone for hours, offline included, and bring back that place's materials, gold and maybe a relic. Longer trips bring a little more gold and goods for the time. The gold depends on how well the camp is doing when you collect."),
    );

    // out on the road
    const out = h("section", { class: "card" }, h("div", { class: "card-head" }, h("h3", {}, "Crews"), this.free));
    s.expeditions.trips.forEach((t, i) => {
      const d = expeditionById.get(t.dest)!;
      const fill = h("div", { class: "xpbar-fill" });
      const left = h("span", { class: "muted small" });
      const btn = h("button", { class: "btn btn-primary", onclick: () => this.collect(i) }, "Collect") as HTMLButtonElement;
      const counts = new Map(d.loot.map((l) => [l.item, h("span")]));
      const loot = h(
        "div",
        { class: "trip-loot" },
        ...[...counts].map(([id, n]) => h("span", { class: "trip-item", title: itemById.get(id)?.name ?? id }, h("img", { src: itemIcon(id), alt: "" }), n)),
      );
      out.append(
        h(
          "div",
          { class: "trip", "data-at": `trip-${i}` },
          h("div", { class: "row-between" }, h("b", {}, `${d.name}, ${t.hours}h`), left),
          h("div", { class: "xpbar" }, fill),
          h("div", { class: "row-between" }, loot, btn),
        ),
      );
      this.rows.push({ i, fill, left, btn, loot: counts });
    });
    if (!s.expeditions.trips.length) out.append(h("p", { class: "small muted" }, "Nobody's out right now."));
    this.el.append(out);

    // places to go
    for (const d of EXPEDITIONS) {
      if (!destOpen(s, d)) continue;
      const pay = h("span", { class: "badge" });
      this.pays.push({ d, el: pay });
      const card = h("section", { class: "card" }, h("div", { class: "card-head" }, h("h3", {}, d.name), pay));
      card.append(
        h("p", { class: "small" }, d.desc),
        h(
          "div",
          { class: "trip-loot" },
          ...d.loot.map((l) => h("span", { class: "trip-item", title: itemById.get(l.item)?.name ?? l.item }, h("img", { src: itemIcon(l.item), alt: "" }), itemById.get(l.item)?.name ?? l.item)),
          h("span", { class: "muted small" }, `${Math.round(d.relic * 100)}% relic chance an hour`),
        ),
      );
      const chips = h("div", { class: "chips" });
      for (const t of TRIPS) {
        const b = h("button", { class: "btn btn-small", onclick: () => this.send(d.id, t.hours) }, `Send ${t.hours}h`) as HTMLButtonElement;
        this.sendBtns.push(b);
        chips.append(b);
      }
      card.append(chips);
      this.el.append(card);
    }
  }

  protected refresh(): void {
    const s = this.game.state;
    const m = computeMods(s);
    const income = campIncome(s);
    const slots = crewSlots(m);
    const busy = s.expeditions.trips.length;
    setText(this.free, `${busy} of ${slots} out`);
    for (const r of this.rows) {
      const t = s.expeditions.trips[r.i];
      if (!t) continue;
      const done = t.left <= 0;
      r.fill.style.width = `${(1 - t.left / (t.hours * 3600)) * 100}%`;
      toggleClass(r.fill, "done", done);
      setText(r.left, done ? "back at camp" : `back in ${fmtTime(t.left)}`);
      setDisabled(r.btn, !done);
      // the haul grows with the camp until it's collected
      for (const [id, q] of Object.entries(haulOf(s, t, m, income).items)) setText(r.loot.get(id)!, fmtInt(q, s.settings.notation));
    }
    for (const b of this.sendBtns) setDisabled(b, busy >= slots);
    for (const p of this.pays) setText(p.el, `${fmt(tripGold(p.d, m, income), s.settings.notation)} gold/h`);
  }

  private send(dest: string, hours: number): void {
    const err = sendExpedition(this.game.state, dest, hours);
    if (err) toast(err, "warn");
    this.update();
  }

  private collect(i: number): void {
    const s = this.game.state;
    const name = expeditionById.get(s.expeditions.trips[i]?.dest ?? "")?.name;
    const haul = collectExpedition(s, i);
    if (haul) toast(`Haul from ${name}: +${fmt(haul.gold, s.settings.notation)} gold and ${Object.keys(haul.items).length} kinds of goods${haul.relics > 1 ? `, and ${haul.relics} relics!` : haul.relics ? ", and a relic!" : "."}`, "good", undefined, 5000);
    this.game.drainEvents();
    this.update();
  }
}

export const tripsReady = (s: { expeditions: { trips: { left: number }[] } }) => s.expeditions.trips.filter((t) => t.left <= 0).length;
