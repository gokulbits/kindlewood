import { h, setDisabled, setText, toggleClass } from "./dom";
import { KeyedPanel } from "./panels";
import { modal } from "./modal";
import { describeEffect } from "./embers";
import { fmt } from "../engine/num";
import type { Decimal, Notation } from "../engine/num";
import { groveConfig, perks } from "../engine/content";
import type { PerkDef } from "../engine/content";
import { autoRekindleOwned, embersForSeeds, emberSeeds, pendingSeeds, perkCost, seedMult } from "../engine/grove";

const G = groveConfig;
const pct = (x: number) => `${+(x * 100).toFixed(1)}%`;
const seedsText = (d: Decimal, n: Notation) => `${fmt(d, n)} heartseed${d.eq(1) ? "" : "s"}`;

interface PerkRefs {
  def: PerkDef;
  el: HTMLElement;
  level: HTMLElement;
  now: HTMLElement;
  cost: HTMLElement;
  btn: HTMLButtonElement;
}

export class GrovePanel extends KeyedPanel {
  private refs: {
    onHand?: HTMLElement;
    bonus?: HTMLElement;
    pending?: HTMLElement;
    next?: HTMLElement;
    bar?: HTMLElement;
    replant?: HTMLButtonElement;
    perks: PerkRefs[];
    steps: { share: number; btn: HTMLButtonElement }[];
  } = { perks: [], steps: [] };

  protected structureKey(): string {
    return autoRekindleOwned(this.game.state) ? "auto" : "plain";
  }

  protected build(): void {
    this.refs = { perks: [], steps: [] };
    const r = this.refs;
    r.onHand = h("b", { class: "seed-count" });
    r.bonus = h("div", { class: "small" });
    r.pending = h("span", { class: "small" });
    r.next = h("div", { class: "small muted" });
    r.bar = h("div", { class: "xpbar-fill seed-fill" });
    r.replant = h("button", { class: "btn btn-primary", onclick: () => this.confirmReplant() }, "Replant") as HTMLButtonElement;

    this.el.append(
      h(
        "section",
        { class: "card seed-card" },
        h("div", { class: "card-head" }, h("h3", {}, "Heartseeds"), h("span", { class: "badge" }, r.onHand)),
        h(
          "p",
          { class: "small muted" },
          "Pack up and move the fire to a new glade. You give up your embers and research; the embers you earned here sprout into heartseeds, which never go away.",
        ),
        r.bonus,
        h("div", { class: "xpbar" }, r.bar),
        r.next,
        h("div", { class: "row-between" }, r.pending, r.replant),
      ),
    );

    if (autoRekindleOwned(this.game.state)) {
      const row = h("div", { class: "chips" });
      const off = h("button", { class: "chip", onclick: () => this.game.setAutoRekindle(0) }, "Off") as HTMLButtonElement;
      r.steps.push({ share: 0, btn: off });
      row.append(off);
      for (const share of G.autoRekindleSteps) {
        const b = h("button", { class: "chip", onclick: () => this.game.setAutoRekindle(share) }, `+${pct(share)}`) as HTMLButtonElement;
        r.steps.push({ share, btn: b });
        row.append(b);
      }
      this.el.append(
        h(
          "section",
          { class: "card" },
          h("div", { class: "card-head" }, h("h3", {}, "Tireless Keeper")),
          h("p", { class: "small muted" }, "Rekindle by itself once the embers waiting reach this share of the embers earned this glade. Unspent embers wait for you. The new camp starts with its skill buildings and a helper at each."),
          row,
        ),
      );
    }

    const list = h("section", { class: "card" }, h("div", { class: "card-head" }, h("h3", {}, "Grove")));
    list.append(h("p", { class: "small muted" }, "Spend heartseeds on perks that last through every rekindle and replant. Spending never lowers the seed bonus."));
    for (const def of perks) list.append(this.perkRow(def));
    this.el.append(list);
  }

  private perkRow(def: PerkDef): HTMLElement {
    const level = h("span", { class: "badge" });
    const now = h("div", { class: "small" });
    const cost = h("span", { class: "small" });
    const btn = h("button", { class: "btn btn-small", onclick: () => { if (this.game.buyPerk(def.id)) this.update(); } }, "Plant") as HTMLButtonElement;
    const el = h(
      "div",
      { class: "research perk" },
      h("div", { class: "row-between" }, h("b", {}, def.name), level),
      h("div", { class: "small muted" }, def.desc),
      now,
      h("div", { class: "row-between" }, cost, btn),
    );
    this.refs.perks.push({ def, el, level, now, cost, btn });
    return el;
  }

  private confirmReplant(): void {
    const s = this.game.state;
    const gain = pendingSeeds(s);
    if (gain.lt(1)) return;
    const n = s.settings.notation;
    const after = s.grove.seedsEarned.add(gain).toNumber() * G.perSeed.globalMult;
    modal(
      "Move to a new glade?",
      h(
        "div",
        {},
        h("p", {}, `You'll gain ${seedsText(gain, n)}, raising the seed bonus to +${pct(after)} on everything, with stronger and more plentiful embers.`),
        h("p", { class: "small" }, "Resets: the camp, embers, embers earned and research."),
        h("p", { class: "small" }, "Keeps: heartseeds, grove perks, relics, trial trophies, achievements, settings and lifetime stats."),
      ),
      [
        { label: "Stay", kind: "plain" },
        { label: `Replant for ${fmt(gain, n)}`, kind: "primary", run: () => { this.game.replant(); } },
      ],
    );
  }

  protected refresh(): void {
    const s = this.game.state;
    const n = s.settings.notation;
    const r = this.refs;
    const earned = s.grove.seedsEarned;
    setText(r.onHand!, fmt(s.grove.seeds, n));
    const p = G.perSeed;
    setText(
      r.bonus!,
      earned.gt(0)
        ? `${fmt(earned, n)} earned in all: ×${fmt(seedMult(s))} to everything, embers ${pct(emberSeeds(earned.toNumber()) * p.emberPower)} stronger, +${pct(emberSeeds(earned.toNumber()) * p.emberGain)} embers.`
        : `Each heartseed: +${pct(p.globalMult)} to everything, embers ${pct(p.emberPower)} stronger and +${pct(p.emberGain)} more of them (a little less from each seed past ${G.emberSoftSeeds}).`,
    );
    const pending = pendingSeeds(s);
    const at = embersForSeeds(pending.toNumber());
    const next = embersForSeeds(pending.toNumber() + 1);
    const frac = next.sub(at).gt(0) ? s.prestige.embersEarned.sub(at).div(next.sub(at)).toNumber() : 0;
    r.bar!.style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`;
    setText(r.next!, `Next heartseed at ${fmt(next, n)} embers earned this glade (now ${fmt(s.prestige.embersEarned, n)})`);
    setText(r.pending!, pending.gte(1) ? `Ready: +${seedsText(pending, n)}` : "Earn more embers for your first heartseed");
    setText(r.replant!, pending.gte(1) ? `Replant (+${fmt(pending, n)})` : "Replant");
    setDisabled(r.replant!, pending.lt(1));
    for (const x of r.steps) toggleClass(x.btn, "on", s.grove.autoRekindle === x.share);
    for (const x of r.perks) {
      const lvl = s.grove.perks[x.def.id] ?? 0;
      setText(x.level, `${lvl}/${x.def.maxLevel}`);
      const eff = x.def.effects.map((e) => describeEffect(e, 1)).join(", ");
      const total = lvl && x.def.maxLevel > 1 ? ` (now ${x.def.effects.map((e) => describeEffect(e, lvl)).join(", ")})` : "";
      setText(x.now, x.def.maxLevel > 1 ? `Per level: ${eff}${total}` : eff[0].toUpperCase() + eff.slice(1));
      const maxed = lvl >= x.def.maxLevel;
      const cost = perkCost(x.def, lvl);
      setText(x.cost, maxed ? "Maxed" : seedsText(cost, n));
      x.btn.style.display = maxed ? "none" : "";
      setDisabled(x.btn, maxed || s.grove.seeds.lt(cost));
      toggleClass(x.cost, "cant", !maxed && s.grove.seeds.lt(cost));
    }
  }
}
