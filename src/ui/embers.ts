import { clock } from "../clock";
import { h, setDisabled, setText, toggleClass } from "./dom";
import { KeyedPanel } from "./panels";
import { modal } from "./modal";
import type { Game } from "../game";
import { fmt, fmtTime } from "../engine/num";
import type { Decimal, Notation } from "../engine/num";
import { buildingById, config, research, researchBranches, skillById } from "../engine/content";
import type { Effect, ResearchDef } from "../engine/content";
import { computeMods } from "../engine/modifiers";
import { goldForEmbers, nextEmberAt, pendingEmbers, perEmberBonus, researchCost, researchLocked } from "../engine/prestige";

const pct = (x: number) => `${+(x * 100).toFixed(1)}%`;
const skillName = (id?: string) => (id ? skillById.get(id)?.name ?? id : "");

/** Plain-language text for an effect at a given number of levels. */
export function describeEffect(e: Effect, times = 1): string {
  const v = e.add * times;
  const sk = skillName(e.skill);
  switch (e.type) {
    case "yieldMult": return `+${pct(v)} ${sk} yield`;
    case "autoRateMult": return `+${pct(v)} ${sk} helper speed`;
    case "xpMult": return `+${pct(v)} ${sk ? `${sk} ` : ""}XP${sk ? "" : " (all skills)"}`;
    case "clickPower": return `+${v} per ${sk ? `${sk} ` : ""}tap`;
    case "qualityMult": return `+${pct(v)} ${sk} quality`;
    case "helperSlots": return `+${v} ${sk} helper slot${v === 1 ? "" : "s"}`;
    case "attackMult": return `+${pct(v)} attack`;
    case "defenseAdd": return `+${v} defense`;
    case "maxHpAdd": return `+${v} max HP`;
    case "regenMult": return `+${pct(v)} HP regen`;
    case "dropMult": return `+${pct(v)} rare drops`;
    case "healMult": return `+${pct(v)} food healing`;
    case "sellMult": return `+${pct(v)} sell prices`;
    case "globalMult": return `+${pct(v)} to everything`;
    case "emberPower": return `each ember ${pct(v)} stronger`;
    case "emberGain": return `+${pct(v)} embers from gold`;
    case "offlineCapHours": return `+${fmtTime(v * 3600)} offline time`;
    case "startGold": return `start each camp with ${fmt(v)} gold`;
    case "startBuilding": return `start each camp with the ${buildingById.get(e.target ?? "")?.name ?? e.target} built`;
    case "autoRate": return `+${v} ${sk} actions/s`;
    case "relicFind": return `+${pct(v)} relic find`;
    case "startEmbers": return `start each glade with ${fmt(v)} embers`;
    case "keepRoots": return "research roots survive replanting";
    case "researchDiscount": return `research ${pct(Math.min(0.9, v))} cheaper`;
    case "autoRekindle": return "rekindles by itself";
    case "relicBag": return `+${v} relic bag space`;
    case "relicSlots": return `+${v} relic slot${v === 1 ? "" : "s"}`;
    default: return `${e.type} +${v}`;
  }
}

const embersText = (d: Decimal, n: Notation) => `${fmt(d, n)} ember${d.eq(1) ? "" : "s"}`;

const LANE_LABEL = ["Root", "", "", "", "Capstone"];

interface NodeRefs {
  def: ResearchDef;
  el: HTMLElement;
  level: HTMLElement;
  now: HTMLElement;
  cost: HTMLElement;
  btn: HTMLButtonElement;
}

export class EmbersPanel extends KeyedPanel {
  private branch = researchBranches[0].id;
  private refs: {
    onHand?: HTMLElement;
    bonus?: HTMLElement;
    run?: HTMLElement;
    pending?: HTMLElement;
    bar?: HTMLElement;
    next?: HTMLElement;
    rekindle?: HTMLButtonElement;
    nodes: NodeRefs[];
  } = { nodes: [] };

  constructor(game: Game) {
    super(game);
  }

  protected structureKey(): string {
    const s = this.game.state;
    const lv = research.filter((r) => r.branch === this.branch).map((r) => `${s.research[r.id] ?? 0}${researchLocked(s, r) ? "L" : ""}`);
    return `${this.branch}|${lv.join(",")}|${s.prestige.rekindles}`;
  }

  protected build(): void {
    const s = this.game.state;
    this.refs = { nodes: [] };
    const onHand = h("b", { class: "ember-count" });
    const bonus = h("div", { class: "small" });
    const run = h("div", { class: "small muted" });
    const pending = h("span", {});
    const bar = h("div", { class: "xpbar-fill ember-fill" });
    const next = h("div", { class: "small muted" });
    const rekindle = h("button", { class: "btn btn-primary", onclick: () => this.confirmRekindle() }, "Rekindle") as HTMLButtonElement;
    Object.assign(this.refs, { onHand, bonus, run, pending, bar, next, rekindle });
    this.el.append(
      h(
        "section",
        { class: "card ember-card" },
        h("div", { class: "card-head" }, h("h3", {}, "Embers"), h("span", { class: "badge" }, onHand)),
        bonus,
        run,
        h("div", { class: "xpbar" }, bar),
        next,
        h("div", { class: "row-between" }, pending, rekindle),
        h(
          "p",
          { class: "small muted" },
          "Rekindling starts a new camp: gold, skills, upgrades, buildings, stock and fights reset. Embers, research, achievements and settings stay. Every ember you've ever earned boosts the next camp.",
        ),
      ),
    );

    // research
    const chips = h("div", { class: "chips branch-chips" });
    for (const b of researchBranches) {
      const spent = research.filter((r) => r.branch === b.id).reduce((a, r) => a + (s.research[r.id] ?? 0), 0);
      chips.append(
        h(
          "button",
          { class: `chip ${this.branch === b.id ? "on" : ""}`, onclick: () => { this.branch = b.id; this.update(); } },
          h("i", { class: "dot", style: `background:${b.color}` }),
          b.name,
          spent ? h("span", { class: "muted" }, ` ${spent}`) : null,
        ),
      );
    }
    const def = researchBranches.find((b) => b.id === this.branch)!;
    const card = h(
      "section",
      { class: "card" },
      h("h3", {}, "Research"),
      h("p", { class: "small muted" }, "Spend embers on permanent boosts. Each level costs more than the last, and buying one opens the next along its path."),
      chips,
      h("p", { class: "small branch-desc", style: `--c:${def.color}` }, def.desc),
    );
    const nodes = research.filter((r) => r.branch === this.branch);
    for (let lane = 0; lane <= 4; lane++) {
      const list = nodes.filter((r) => r.lane === lane);
      // owned ones and ones that can be bought now
      const shown = list.filter((r) => (s.research[r.id] ?? 0) > 0 || !researchLocked(s, r));
      if (!shown.length) continue;
      const label = LANE_LABEL[lane] || `Path ${lane}: ${list[0].name.split(" ").slice(1).join(" ") || list[0].name}`;
      const group = h("div", { class: "lane" }, h("h4", { class: "stock-cat" }, label));
      for (const r of shown) group.append(this.node(r));
      card.append(group);
    }
    this.el.append(card);
  }

  private node(r: ResearchDef): HTMLElement {
    const level = h("span", { class: "badge" });
    const now = h("div", { class: "small" });
    const cost = h("span", { class: "small" });
    const btn = h("button", { class: "btn btn-small", onclick: () => { if (this.game.buyResearch(r.id)) this.update(); } }, "Buy") as HTMLButtonElement;
    const el = h(
      "div",
      { class: "research" },
      h("div", { class: "row-between" }, h("b", {}, r.name), level),
      now,
      h("div", { class: "row-between" }, cost, btn),
    );
    this.refs.nodes.push({ def: r, el, level, now, cost, btn });
    return el;
  }

  private confirmRekindle(): void {
    const s = this.game.state;
    const m = computeMods(s);
    const gain = pendingEmbers(s, m);
    if (gain.lt(1)) return;
    const n = s.settings.notation;
    const after = s.prestige.embersEarned.add(gain).toNumber() * perEmberBonus(m);
    modal(
      "Rekindle the camp?",
      h(
        "div",
        {},
        h("p", {}, `You'll gain ${embersText(gain, n)}, raising your bonus to +${pct(after)} on everything.`),
        // rekindling for a sliver over and over is the slowest way to play: each new camp has to catch up first
        s.prestige.embersEarned.gt(0) && gain.lt(s.prestige.embersEarned.mul(0.25))
          ? h("p", { class: "small" }, "That's less than a quarter of what you've already earned. A new camp takes a while to catch up, so it usually pays to wait for more.")
          : null,
        h("p", { class: "small" }, "Resets: gold, skill levels, upgrades, buildings, stock and combat progress."),
        h("p", { class: "small" }, "Keeps: embers, research, relics, trial trophies, achievements, the grove, settings and lifetime stats."),
      ),
      [
        { label: "Not yet", kind: "plain" },
        { label: `Rekindle for ${fmt(gain, n)}`, kind: "primary", run: () => { this.game.rekindle(); } },
      ],
    );
  }

  protected refresh(): void {
    const s = this.game.state;
    const m = computeMods(s);
    const n = s.settings.notation;
    const r = this.refs;
    const earned = s.prestige.embersEarned;
    setText(r.onHand!, fmt(s.prestige.embers, n));
    const xpBonus = Math.log2(1 + earned.toNumber()) * config.prestige.xpPerEmberDoubling;
    setText(
      r.bonus!,
      earned.gt(0)
        ? `${fmt(earned, n)} earned in all: +${pct(earned.toNumber() * perEmberBonus(m))} to everything, +${pct(xpBonus)} XP.`
        : "No embers yet. Each one will add +10% to everything you make.",
    );
    setText(r.run!, `This camp: ${fmtTime((clock.now() - s.prestige.runStartedAt) / 1000)} old · gold this glade ${fmt(s.prestige.cycleGold, n)}${s.prestige.rekindles ? ` · rekindled ${s.prestige.rekindles}×` : ""}`);
    const pending = pendingEmbers(s, m);
    const nextAt = nextEmberAt(s, m);
    // progress from the last ember threshold to the next
    const prevAt = goldForEmbers(s.prestige.embersEarned.add(pending), m);
    const span = nextAt.sub(prevAt);
    const frac = span.gt(0) ? s.prestige.cycleGold.sub(prevAt).div(span).toNumber() : 0;
    r.bar!.style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`;
    setText(r.next!, `Next ember at ${fmt(nextAt, n)} gold earned this glade`);
    setText(r.pending!, pending.gte(1) ? `Ready: +${embersText(pending, n)}` : "Earn more gold for your next ember");
    setText(r.rekindle!, pending.gte(1) ? `Rekindle (+${fmt(pending, n)})` : "Rekindle");
    setDisabled(r.rekindle!, pending.lt(1));
    for (const x of r.nodes) {
      const lvl = s.research[x.def.id] ?? 0;
      setText(x.level, `${lvl}/${x.def.maxLevel}`);
      const eff = x.def.effects.map((e) => describeEffect(e, 1)).join(", ");
      const total = lvl ? ` (now ${x.def.effects.map((e) => describeEffect(e, lvl)).join(", ")})` : "";
      setText(x.now, `Per level: ${eff}${total}`);
      const lock = researchLocked(s, x.def);
      const cost = researchCost(x.def, lvl, s);
      setText(x.cost, lock ?? embersText(cost, n));
      x.btn.style.display = lock ? "none" : "";
      setDisabled(x.btn, !!lock || s.prestige.embers.lt(cost));
      toggleClass(x.el, "locked", !!lock && lock !== "Maxed");
      toggleClass(x.cost, "cant", !lock && s.prestige.embers.lt(cost));
    }
  }
}
