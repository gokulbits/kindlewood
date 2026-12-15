import { h, setDisabled, setText, toggleClass } from "./dom";
import { KeyedPanel } from "./panels";
import { itemIcon } from "../render/icons";
import { fmt, fmtInt, fmtTime } from "../engine/num";
import { itemById } from "../engine/content";
import { computeMods } from "../engine/modifiers";
import { EXPEDITIONS, TRIPS, collectExpedition, crewSlots, destOpen, expeditionById, expeditionsOpen, haulOf, sendExpedition } from "../engine/expeditions";
import { zoneAt } from "../engine/content";
import { toast } from "./toast";

interface TripRow {
  i: number;
  fill: HTMLElement;
  left: HTMLElement;
  btn: HTMLButtonElement;
}

export class TripsPanel extends KeyedPanel {
  private rows: TripRow[] = [];
  private sendBtns: HTMLButtonElement[] = [];
  private free = h("span", { class: "badge" });

  protected structureKey(): string {
    const s = this.game.state;
    return [expeditionsOpen(s), s.stats.bestZone, crewSlots(computeMods(s)), s.expeditions.trips.map((t) => `${t.dest}${t.left > 0}`).join()].join("|");
  }

  protected build(): void {
    const s = this.game.state;
    this.rows = [];
    this.sendBtns = [];
    if (!expeditionsOpen(s)) {
      this.el.append(h("p", { class: "small muted" }, "Once the Training Yard is up, you can send crews out on trips to far places. They come back hours later with materials, gold and sometimes a relic, even while you're away."));
      return;
    }
    this.el.append(
      h("p", { class: "small" }, "Send a crew to a far place. They're gone for hours, offline included, and bring back that place's materials, gold and maybe a relic. Longer trips pay a little better for the time."),
    );

    // out on the road
    const out = h("section", { class: "card" }, h("div", { class: "card-head" }, h("h3", {}, "Crews"), this.free));
    s.expeditions.trips.forEach((t, i) => {
      const d = expeditionById.get(t.dest)!;
      const fill = h("div", { class: "xpbar-fill" });
      const left = h("span", { class: "muted small" });
      const btn = h("button", { class: "btn btn-primary", onclick: () => this.collect(i) }, "Collect") as HTMLButtonElement;
      const haul = haulOf(s, t);
      const loot = h(
        "div",
        { class: "trip-loot" },
        ...Object.entries(haul.items).map(([id, q]) =>
          h("span", { class: "trip-item", title: itemById.get(id)?.name ?? id }, h("img", { src: itemIcon(id), alt: "" }), fmtInt(q.toNumber(), s.settings.notation)),
        ),
      );
      out.append(
        h(
          "div",
          { class: "trip" },
          h("div", { class: "row-between" }, h("b", {}, `${d.name}, ${t.hours}h`), left),
          h("div", { class: "xpbar" }, fill),
          h("div", { class: "row-between" }, loot, btn),
        ),
      );
      this.rows.push({ i, fill, left, btn });
    });
    if (!s.expeditions.trips.length) out.append(h("p", { class: "small muted" }, "Nobody's out right now."));
    this.el.append(out);

    // places to go
    for (const d of EXPEDITIONS) {
      const open = destOpen(s, d);
      const card = h("section", { class: `card${open ? "" : " locked"}` }, h("div", { class: "card-head" }, h("h3", {}, d.name), h("span", { class: "badge" }, `${fmt(d.gold, s.settings.notation)} gold/h`)));
      if (!open) {
        card.append(h("p", { class: "small muted" }, `Your fighter needs to reach ${zoneAt(d.needZone)?.name ?? "further"} first.`));
        this.el.append(card);
        continue;
      }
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
    const slots = crewSlots(computeMods(s));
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
    }
    for (const b of this.sendBtns) setDisabled(b, busy >= slots);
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
    if (haul) toast(`Haul from ${name}: +${fmt(haul.gold, s.settings.notation)} gold and ${Object.keys(haul.items).length} kinds of goods${haul.relic ? ", and a relic!" : "."}`, "good", undefined, 5000);
    this.game.drainEvents();
    this.update();
  }
}

export const tripsReady = (s: { expeditions: { trips: { left: number }[] } }) => s.expeditions.trips.filter((t) => t.left <= 0).length;
