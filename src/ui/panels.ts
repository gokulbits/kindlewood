import { growSpeed, plotCount, ripePlots } from "../engine/farm";
import { useItem } from "../engine/buffs";
import { itemIcon } from "../render/icons";
import { h, setDisabled, setText, toggleClass } from "./dom";
import type { Game } from "../game";
import { D, fmt, fmtInt, fmtTime } from "../engine/num";
import { toast } from "./toast";
import type { Decimal } from "../engine/num";
import { buildingById, buildings, combatConfig, deep, deepNode, foods, itemById, items, parseDeep, recipesBySkill, skillById, skills, toolsBySkill, upgrades } from "../engine/content";
import type { ItemCategory, SkillDef, UpgradeDef } from "../engine/content";
import type { GameState } from "../engine/state";
import { autoRate, bestOwned, computeMods, globalMult, quality, xpPace, yieldMult } from "../engine/modifiers";
import {
  autoGoal,
  deepTiersOpen,
  buildingCost,
  buildingMaxed,
  canBuild,
  currentNode,
  currentRecipe,
  describeInputs,
  itemPrice,
  itemsInUse,
  craftingMaterials,
  maxAffordable,
  maxCraftable,
  skillUnlocked,
  stalled,
  unlockedNodes,
  unlockedRecipes,
  upgradeCost,
  upgradeLocked,
} from "../engine/sim";
import { naps } from "../render/naps";
import { openGuide } from "./guide";
import { bossTooStrong, combatStats, combatStatus, counterItem, currentFoe, fightOdds, foeOf, foodHealAvailable, visibleZones, zoneHazard, zoneUnlocked } from "../engine/combat";
import { MAX_LEVEL, levelProgress, xpForLevel } from "../engine/xp";
import { masteryOf, perRank } from "../engine/mastery";
import { CollectionSection, HuntSection, WorksSection } from "./late";
import { describeEffects } from "../engine/buffs";
import { PinButton } from "./pins";

export interface Panel {
  el: HTMLElement;
  update(): void;
}

/** Panels rebuild their DOM only when their structure key changes; otherwise they patch text. */
export abstract class KeyedPanel implements Panel {
  el = h("div", { class: "panel-body" });
  /** null until first built, so a panel whose list starts out empty still gets drawn */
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

const hiddenUpgrade = (s: GameState, u: UpgradeDef) => !!upgradeLocked(s, u)?.startsWith("Needs");

function nextUnlock(def: SkillDef, level: number): string | null {
  const opts: { level: number; text: string }[] = [...def.unlocks];
  for (const n of def.nodes ?? []) opts.push({ level: n.level, text: n.name });
  for (const r of recipesBySkill.get(def.id) ?? []) opts.push({ level: r.level, text: itemById.get(r.output.item)?.name ?? r.id });
  const next = opts.filter((o) => o.level > level).sort((a, b) => a.level - b.level)[0];
  return next ? `Lv ${next.level}: ${next.text}` : null;
}

const itemName = (id: string) => itemById.get(id)?.name ?? id;

// ---------------- Skills ----------------

interface SkillRefs {
  bar?: HTMLElement;
  xp?: HTMLElement;
  next?: HTMLElement;
  helpers?: HTMLElement;
  tool?: HTMLElement;
  rows: { el: HTMLElement; recipe: string; count: HTMLElement; pin?: PinButton }[];
  stripLv: Map<string, HTMLElement>;
  combat?: { stats: HTMLElement; gear: HTMLElement; food: HTMLElement; terrain: HTMLElement; fight: HTMLElement; zones: { id: string; el: HTMLElement; info: HTMLElement }[]; start: HTMLElement };
}

export class SkillsPanel extends KeyedPanel {
  private refs: SkillRefs = { rows: [], stripLv: new Map() };
  private hunt = new HuntSection(this.game);
  private sets = new CollectionSection(this.game);

  constructor(game: Game, private openTab: (id: string) => void) {
    super(game);
  }

  protected structureKey(): string {
    const s = this.game.state;
    const f = s.focus;
    const zones = f === "combat" ? `${visibleZones(s).length}:${s.combat.zone}` : "";
    return `${f}|${s.skills[f]?.level}|${s.selection[f]}|${skills.map((k) => (skillUnlocked(s, k.id) ? 1 : 0)).join("")}|${zones}|${s.stats.bestZone}`;
  }

  protected build(): void {
    const s = this.game.state;
    this.refs = { rows: [], stripLv: new Map() };
    const strip = h("div", { class: "skill-strip" });
    // skills still waiting on a building stay off the strip; Build says what each one opens
    for (const def of skills) {
      if (!skillUnlocked(s, def.id)) continue;
      const lv = h("span", { class: "strip-lv" });
      this.refs.stripLv.set(def.id, lv);
      strip.append(
        h(
          "button",
          { class: `strip-btn ${s.focus === def.id ? "on" : ""}`, onclick: () => { this.game.focusOn(def.id); this.update(); }, style: `--c:${def.color}` },
          h("span", { class: "strip-name" }, def.name),
          lv,
        ),
      );
    }
    this.el.append(strip);

    const def = skillById.get(s.focus) ?? skills[0];
    if (!skillUnlocked(s, def.id)) {
      const b = buildingById.get(def.requires?.building ?? "");
      this.el.append(
        h(
          "section",
          { class: "card" },
          h("h3", { class: "inked", style: `--c:${def.color}` }, def.name),
          h("p", {}, `Build the ${b?.name} to unlock ${def.name}.`),
          h("p", { class: "small muted" }, b?.desc ?? ""),
          h("button", { class: "btn btn-primary", onclick: () => this.openTab("build") }, "Go to Build"),
        ),
      );
      return;
    }
    const lvl = s.skills[def.id].level;
    const bar = h("div", { class: "xpbar-fill", style: `background:${def.color}` });
    const xp = h("span", { class: "xp-text" });
    const helpers = h("div", { class: "helpers muted" });
    const tool = h("div", { class: "helpers muted" });
    const next = nextUnlock(def, lvl);
    const nextEl = h("span", { class: "next" }, next ? `Next → ${next}` : "Mastered");
    const card = h(
      "section",
      { class: "card skill-card", "data-at": "skill" },
      h("div", { class: "card-head" }, h("h3", { class: "inked", style: `--c:${def.color}` }, def.name), h("span", { class: "badge" }, `Lv ${lvl}`)),
      h("div", { class: "xpbar" }, bar),
      h("div", { class: "row-between small" }, xp, nextEl),
      def.hint ? h("p", { class: "small skill-hint" }, def.hint) : "",
      helpers,
      tool,
    );
    Object.assign(this.refs, { bar, xp, helpers, tool, next: nextEl });
    if (def.kind === "gathering") card.append(this.nodePicker(def));
    if (def.kind === "production") card.append(this.recipeList(def));
    if (def.kind === "combat") card.append(this.combatView());
    card.append(this.milestones(def, lvl));
    this.el.append(card);
  }

  private nodePicker(def: SkillDef): HTMLElement {
    const s = this.game.state;
    const lvl = s.skills[def.id].level;
    const sel = s.selection[def.id];
    const pick = (id: string) => {
      s.selection[def.id] = id;
      this.update();
    };
    const wrap = h(
      "div",
      { class: "chips" },
      h("button", { class: `chip ${sel === "auto" ? "on" : ""}`, onclick: () => pick("auto"), title: "Always work the best one you can" }, "Best"),
    );
    // only what's open; the "Next" line already says what comes after
    for (const n of def.nodes ?? []) {
      if (n.level > lvl) continue;
      const item = itemById.get(n.item);
      wrap.append(
        h(
          "button",
          { class: `chip ${sel === n.id ? "on" : ""}`, onclick: () => pick(n.id), title: `${item?.name}: ${item?.value}g, ${+(n.xp * xpPace(def.id, lvl)).toFixed(1)} XP${item?.heal ? `, heals ${item.heal}` : ""}` },
          h("i", { class: "dot", style: `background:${n.color}` }),
          n.name,
        ),
      );
    }
    if (def.id in deep.gather) {
      const open = deepTiersOpen(s, def.id);
      for (let t = 1; t <= open; t++) {
        const n = deepNode(def.id, t)!;
        wrap.append(h("button", { class: `chip deep ${sel === n.id ? "on" : ""}`, onclick: () => pick(n.id), title: `Deepwild tier ${t}` }, h("i", { class: "dot", style: `background:${n.color}` }), n.name));
      }
    }
    return wrap;
  }

  private recipeList(def: SkillDef): HTMLElement {
    const s = this.game.state;
    const sel = s.selection[def.id];
    const pick = (id: string) => {
      s.selection[def.id] = id;
      this.update();
    };
    const list = h(
      "div",
      { class: "recipes" },
      h(
        "div",
        { class: "recipe-tools" },
        h("button", { class: `chip ${sel === "auto" ? "on" : ""}`, onclick: () => pick("auto"), title: "Craft the best recipe you have materials for" }, "Auto: best available"),
      ),
    );
    for (const r of unlockedRecipes(s, def.id)) {
      const out = itemById.get(r.output.item);
      const count = h("span", { class: "muted" });
      const row = h(
        "button",
        { class: `recipe ${sel === r.id ? "on" : ""}`, onclick: () => pick(r.id) },
        h("i", { class: "dot", style: `background:${out?.color}` }),
        h("span", { class: "recipe-name" }, out?.name),
        h("span", { class: "recipe-in muted" }, describeInputs(r)),
        count,
      );
      // tools and gear are made once and kept, so they're worth setting your heart on
      const goal = out?.category === "tools" || out?.category === "gear";
      const pin = goal ? new PinButton(this.game, { kind: "item", id: r.output.item }) : undefined;
      list.append(pin ? h("div", { class: "recipe-pin" }, row, pin.el) : row);
      this.refs.rows.push({ el: row, recipe: r.id, count, pin });
    }
    return list;
  }

  private combatView(): HTMLElement {
    const s = this.game.state;
    const stats = h("div", { class: "small" });
    const gear = h("div", { class: "small muted" });
    const food = h("div", { class: "small muted" });
    const terrain = h("div", { class: "small terrain" });
    const fight = h("div", { class: "fight small" });
    const zones: { id: string; el: HTMLElement; info: HTMLElement }[] = [];
    // one obvious first move: send the fighter to the toughest zone they can still win easily
    const startBtn = h("button", { class: "btn btn-primary", onclick: () => { const z = this.suggestZone(); if (z) { this.game.setZone(z); this.update(); } } }, "Start fighting") as HTMLButtonElement;
    const start = h("div", { class: "combat-start" }, startBtn, h("span", { class: "small muted" }, "or pick a zone yourself."));
    const list = h("div", { class: "recipes" });
    for (const { zone, open } of visibleZones(s)) {
      if (!open) continue;
      const info = h("span", { class: "muted" });
      const drop = `${zone.drops.filter((d) => !d.tier).map((d) => itemName(d.item)).join(", ")}${zone.drops.some((d) => d.tier) ? ", and rarely more" : ""}`;
      const hz = zoneHazard(zone);
      const el = h(
        "button",
        { class: `recipe zone ${s.combat.zone === zone.id ? "on" : ""}`, onclick: () => { this.game.setZone(zone.id); this.update(); } },
        h("i", { class: "dot", style: `background:${zone.color}` }),
        h("span", { class: "recipe-name" }, zone.name),
        h("span", { class: "recipe-in muted" }, `Lv ${zone.level} · ${hz ? `${hz.name} · ` : ""}drops ${drop}`),
        info,
      );
      list.append(el);
      zones.push({ id: zone.id, el, info });
    }
    this.refs.combat = { stats, gear, food, terrain, fight, zones, start };
    return h(
      "div",
      {},
      h(
        "p",
        { class: "small combat-intro" },
        "Your fighter battles on their own: choose a zone below and they fight there until you call them back. Wins pay gold, Combat XP and rare drops, with a slim chance of an epic or legendary find, and fish heal them between fights. ",
        h("a", { href: "#", onclick: (e: Event) => { e.preventDefault(); openGuide(this.game.state, "combat"); } }, "How combat works"),
      ),
      start,
      this.hunt.el,
      this.sets.el,
      h("div", { class: "combat-box" }, stats, gear, food, terrain, fight),
      h(
        "div",
        { class: "recipe-tools" },
        h("span", { class: "small muted" }, `Win ${combatConfig.unlockKills} fights in a zone to open the next.`),
        h("button", { class: "btn btn-small", onclick: () => { this.game.setZone(null); this.update(); } }, "Rest at camp"),
      ),
      list,
    );
  }

  private milestones(def: SkillDef, lvl: number): HTMLElement {
    return h(
      "details",
      { class: "milestones" },
      h("summary", {}, "Milestones"),
      h("ul", {}, ...def.unlocks.map((u) => h("li", { class: u.level <= lvl ? "done" : "" }, h("b", {}, `Lv ${u.level}`), " ", u.text))),
    );
  }

  protected refresh(): void {
    const s = this.game.state;
    const m = computeMods(s);
    const n = s.settings.notation;
    for (const [id, el] of this.refs.stripLv) setText(el, `${s.skills[id].level}`);
    const def = skillById.get(s.focus);
    if (!def || !this.refs.bar || !skillUnlocked(s, def.id)) return;
    const sk = s.skills[def.id];
    if (sk.level >= MAX_LEVEL) {
      // at 99 the bar tracks mastery: XP past the cap fills ranks
      const ms = masteryOf(s.mastery[def.id] ?? 0);
      this.refs.bar.style.width = `${ms.need ? ((ms.into / ms.need) * 100).toFixed(1) : 100}%`;
      setText(this.refs.xp!, ms.need ? `Mastery ★${ms.rank} · ${fmtInt(ms.into, n)} / ${fmtInt(ms.need, n)} XP` : `Mastery ★${ms.rank} (the highest)`);
      setText(this.refs.next!, `Each rank: ${describeEffects(perRank(def.id).map((e) => ({ ...e, skill: e.skill ? def.name : undefined })))}`);
      toggleClass(this.refs.bar, "mastery", true);
    } else {
      this.refs.bar.style.width = `${(levelProgress(sk.xp) * 100).toFixed(1)}%`;
      setText(this.refs.xp!, `${fmtInt(sk.xp, n)} / ${fmtInt(xpForLevel(sk.level + 1), n)} XP`);
    }
    const rate = autoRate(m, def.id);
    let helperText = "";
    let toolText = "";
    if (def.kind === "gathering") {
      const node = currentNode(s, def.id);
      if (def.station.kind === "field") {
        // plots ripen on their own clock, so the rate is plots × yield over the growing time
        const plots = plotCount(m);
        const ripe = ripePlots(s);
        const per = node?.grow ? (plots * (node.yield ?? 6) * yieldMult(m, def.id) * growSpeed(m)) / node.grow : 0;
        helperText =
          rate > 0
            ? `${plots} plots · ${def.workerName}s harvest about ${fmt(per * 60, n)} ${itemName(node?.item ?? "")}/min`
            : `${plots} plots · ${ripe ? `${ripe} ripe, tap the field to harvest` : "tap the field to tend the crops"}. Hire farmhands to harvest for you.`;
      } else
        helperText = rate > 0 ? `${def.workerName}s: ${fmt(rate * yieldMult(m, def.id) * (node?.yield ?? 1), n)} ${itemName(node?.item ?? "")}/s` : `No ${def.workerName.toLowerCase()}s yet, so it's all you.`;
      const goal = s.selection[def.id] === "auto" ? autoGoal(s, node?.item) : null;
      if (goal) helperText += ` · Auto: ${itemName(node!.item)} for the ${goal}`;
      const tool = bestOwned(s, toolsBySkill.get(def.id) ?? []);
      toolText = tool ? `Tool: ${tool.name} (${tool.toolEffects?.map((e) => `+${Math.round(e.add * 100)}% ${e.type === "yieldMult" ? "yield" : "speed"}`).join(", ")})` : "No tool. Forge one at the Forge for a big boost.";
    } else if (def.kind === "production") {
      const r = currentRecipe(s, def.id);
      // the same test the crew on the map goes by, so a trickle that's used at once doesn't read as waiting
      const stall = naps.get(def.id)?.asleep ? stalled(s, def.id) : null;
      const what = stall?.item === "fuel" ? "fuel" : stall?.item ? itemName(stall.item) : "materials";
      const plan = stall?.why === "held" ? autoGoal(s, stall.item!) : null;
      const doing = !stall ? `${fmt(rate * globalMult(m), n)}/s on ${r ? itemName(r.output.item) : "nothing (no materials)"}` : stall.why === "short" ? `waiting for ${what}` : `holding ${what} back${plan ? ` for the ${plan}` : ""}`;
      helperText = `${rate > 0 ? `${def.workerName}s: ${doing}` : `No ${def.workerName.toLowerCase()}s yet.`} · Quality ×${quality(s, m, def.id).toFixed(2)}`;
      const goal = s.selection[def.id] === "auto" ? autoGoal(s, r?.output.item) : null;
      if (goal) helperText += ` · Auto: making ${itemName(r!.output.item)} for the ${goal}`;
    }
    setText(this.refs.helpers!, helperText);
    setText(this.refs.tool!, toolText);
    for (const row of this.refs.rows) {
      const r = unlockedRecipes(s, def.id).find((x) => x.id === row.recipe);
      if (!r) continue;
      const c = maxCraftable(s, r).floor();
      setText(row.count, c.gt(0) ? `×${fmtInt(c, n)}` : "");
      toggleClass(row.el, "dim", c.lte(0));
      row.pin?.update();
    }
    if (def.kind === "combat" && this.refs.combat) {
      this.refreshCombat(m);
      this.hunt.update();
      this.sets.update();
    }
  }

  /** The deepest open zone that's easy or fair right now, else the first open one. */
  private suggestZone(): string | null {
    const s = this.game.state;
    const m = computeMods(s);
    const open = visibleZones(s).filter((v) => v.open && zoneUnlocked(s, v.zone));
    const ok = open.filter((v) => {
      const st = combatStats(s, m, v.zone);
      const o = fightOdds(st, foeOf(s, v.zone));
      return o.canWin && o.damage / st.maxHp < 0.5;
    });
    return (ok.at(-1) ?? open[0])?.zone.id ?? null;
  }

  private refreshCombat(m: ReturnType<typeof computeMods>): void {
    const s = this.game.state;
    const c = this.refs.combat!;
    const n = s.settings.notation;
    const zone = s.combat.zone ? visibleZones(s).find((z) => z.zone.id === s.combat.zone)?.zone : undefined;
    const st = combatStats(s, m, zone);
    setText(c.stats, `HP ${fmt(st.maxHp, n)} · Attack ${fmt(st.attack, n)} · Defense ${fmt(st.defense, n)}`);
    setText(c.gear, `Weapon: ${st.weapon?.name ?? "fists"} · Armor: ${st.armor?.name ?? "none"} (the best you own is used)`);
    const fishCount = foods.reduce((a, f) => a + (s.inventory[f.id]?.toNumber() ?? 0), 0);
    setText(c.food, `Food: ${fmtInt(fishCount, n)} fish, ${fmt(foodHealAvailable(s, m, st.food), n)} HP of healing. Weakest fish are eaten first.`);
    const hz = st.hazard;
    if (hz) {
      const counter = counterItem(hz);
      const where = counter ? recipeStation(counter.id) : "";
      setText(c.terrain, st.warded ? `Terrain: ${hz.name}, kept off by your ${counter?.name}.` : `Terrain: ${hz.desc} ${counter ? `Make ${counter.name}${where} to cancel it.` : ""}`);
      toggleClass(c.terrain, "warn", !st.warded);
    } else setText(c.terrain, "");
    c.terrain.hidden = !hz;
    if (s.hunts.hunting && s.hunts.elite) {
      setText(c.fight, `Out hunting ${s.hunts.elite.name}. ${zone ? `${zone.name} waits until they're back.` : ""}`);
      toggleClass(c.fight, "warn", false);
    } else if (zone) {
      const odds = fightOdds(st, foeOf(s, zone));
      const status = combatStatus(s, m);
      const foe = currentFoe(s, zone);
      const verdict =
        status === "outmatched" ? "Too strong for you: no progress. Level up or get better gear." :
        status === "resting" ? "Out of food: resting between fights (slow)." :
        status === "tired" ? `Worn out: resting for ${fmtTime(s.combat.rest)} before the next fight. Fighters need a break after every ${fmtTime(combatConfig.rest.fightSeconds)} of fighting.` :
        foe.boss ? `Boss fight: ${foe.name}, about ${odds.killTime.toFixed(0)}s. When it winds up a big swing, tap the arena to dodge and counter.` :
        `Fighting ${foe.name}: ${odds.killTime.toFixed(1)}s per fight, ${odds.net > 0 ? `${fmt(odds.net, n)} HP of food per fight` : "no food needed"}.`;
      const guard = bossTooStrong(s, zone, m) ? ` ${zone.boss?.name} guards the way on and is too strong for you yet. Level up or get better gear.` : "";
      setText(c.fight, (status === "fighting" ? `${verdict} Stamina: ${fmtTime(s.combat.stamina)} until a rest.` : verdict) + guard);
      toggleClass(c.fight, "warn", status !== "fighting");
    } else setText(c.fight, "Resting at camp. Press Start fighting, or tap a zone below.");
    c.start.hidden = !!zone;
    for (const z of c.zones) {
      const zone = visibleZones(s).find((v) => v.zone.id === z.id)?.zone;
      if (!zone) continue;
      const kills = Math.floor(s.combat.zoneKills[z.id] ?? 0);
      const zst = combatStats(s, m, zone);
      const odds = fightOdds(zst, foeOf(s, zone));
      const ratio = odds.damage / zst.maxHp;
      const risk = !odds.canWin ? "too strong" : bossTooStrong(s, zone, m) ? "boss too strong" : ratio < 0.2 ? "easy" : ratio < 0.5 ? "fair" : "hard";
      setText(z.info, zoneUnlocked(s, zone) ? `${kills < combatConfig.unlockKills ? `${kills}/${combatConfig.unlockKills}` : fmtInt(kills, n)} · ${risk}` : "");
      toggleClass(z.el, "danger", !odds.canWin);
    }
  }
}

/** " at the Forge" / " at the Workbench", from whichever skill makes the item. */
function recipeStation(item: string): string {
  for (const [skill, list] of recipesBySkill) {
    if (!list.some((r) => r.output.item === item)) continue;
    const st = buildings.find((b) => b.unlocksSkill === skill)?.name ?? (skill === "joinery" ? "Workbench" : skillById.get(skill)?.name);
    return st ? ` at the ${st}` : "";
  }
  return "";
}

// ---------------- Upgrades ----------------

export class UpgradesPanel extends KeyedPanel {
  private mode: 1 | 10 | "max" = 1;
  private refs: { id: string; owned: HTMLElement; cost: HTMLElement; btn: HTMLButtonElement; lock: HTMLElement }[] = [];

  protected structureKey(): string {
    return upgrades.map((u) => (hiddenUpgrade(this.game.state, u) ? "h" : upgradeLocked(this.game.state, u) ? "L" : "o")).join("") + this.mode;
  }

  protected build(): void {
    this.el.append(
      h(
        "div",
        { class: "chips buy-mode" },
        h("span", { class: "muted small" }, "Buy"),
        ...([1, 10, "max"] as const).map((m) =>
          h("button", { class: `chip ${this.mode === m ? "on" : ""}`, onclick: () => { this.mode = m; this.update(); } }, m === "max" ? "Max" : `×${m}`),
        ),
      ),
    );
    this.refs = [];
    // only what can be bought; ones still waiting on a building or level stay out of sight
    const s = this.game.state;
    for (const u of upgrades) {
      if (hiddenUpgrade(s, u)) continue;
      const owned = h("span", { class: "badge" });
      const cost = h("span", { class: "cost" });
      const lock = h("span", { class: "muted small" });
      const btn = h("button", { class: "btn btn-primary", onclick: () => this.buy(u.id) }, "Buy") as HTMLButtonElement;
      this.el.append(
        h(
          "section",
          { class: "card upgrade" },
          h("div", { class: "card-head" }, h("h3", {}, u.name), owned),
          h("p", { class: "small" }, u.desc),
          h("div", { class: "row-between" }, h("span", {}, cost, " ", lock), btn),
        ),
      );
      this.refs.push({ id: u.id, owned, cost, btn, lock });
    }
  }

  private count(id: string): number {
    const def = upgrades.find((u) => u.id === id)!;
    if (this.mode === "max") return Math.max(1, maxAffordable(this.game.state, def));
    return this.mode;
  }

  private buy(id: string): void {
    if (this.game.buy(id, this.count(id))) this.update();
  }

  protected refresh(): void {
    const s = this.game.state;
    const n = s.settings.notation;
    for (const r of this.refs) {
      const def = upgrades.find((u) => u.id === r.id)!;
      const owned = s.upgrades[r.id] ?? 0;
      const k = this.count(r.id);
      const cost = upgradeCost(def, owned, k);
      const locked = upgradeLocked(s, def);
      setText(r.owned, `Owned ${owned}`);
      setText(r.cost, `${fmt(cost, n)} gold`);
      setText(r.lock, locked ?? "");
      setText(r.btn, k > 1 ? `Buy ×${k}` : "Buy");
      setDisabled(r.btn, !!locked || s.gold.lt(cost));
      toggleClass(r.cost, "cant", s.gold.lt(cost));
    }
  }
}

// ---------------- Build ----------------

export class BuildPanel extends KeyedPanel {
  private refs: { id: string; level: HTMLElement; cost: HTMLElement; btn: HTMLButtonElement; pin: PinButton }[] = [];
  private works = new WorksSection(this.game);

  protected structureKey(): string {
    return buildings.map((b) => this.game.state.buildings[b.id] ?? 0).join(",");
  }

  protected build(): void {
    this.refs = [];
    this.el.append(this.works.el);
    this.el.append(h("p", { class: "small muted" }, "Buildings open new skills and make your helpers better. They cost gold and materials, so keep what you need instead of auto-selling it."));
    for (const b of buildings) {
      const level = h("span", { class: "badge" });
      const cost = h("div", { class: "cost-list small" });
      const btn = h("button", { class: "btn btn-primary", onclick: () => { if (this.game.build(b.id)) this.update(); } }, "Build") as HTMLButtonElement;
      const pin = new PinButton(this.game, { kind: "building", id: b.id });
      const unlock = b.unlocksSkill ? h("p", { class: "small next" }, `Unlocks ${skillById.get(b.unlocksSkill)?.name}`) : null;
      this.el.append(
        h(
          "section",
          { class: "card upgrade", "data-at": `building-${b.id}` },
          h("div", { class: "card-head" }, h("h3", {}, b.name), pin.el, level),
          h("p", { class: "small" }, b.desc),
          unlock,
          h("div", { class: "row-between" }, cost, btn),
        ),
      );
      this.refs.push({ id: b.id, level, cost, btn, pin });
    }
  }

  protected refresh(): void {
    const s = this.game.state;
    const n = s.settings.notation;
    this.works.update();
    for (const r of this.refs) {
      const def = buildingById.get(r.id)!;
      const lv = s.buildings[r.id] ?? 0;
      r.pin.update();
      setText(r.level, def.maxLevel === 1 ? (lv ? "Built" : "Not built") : `Lv ${lv}/${def.maxLevel}`);
      if (buildingMaxed(s, def)) {
        setText(r.cost, def.maxLevel === 1 ? "" : "Fully upgraded");
        r.btn.style.display = "none";
        continue;
      }
      r.btn.style.display = "";
      setText(r.btn, lv === 0 ? "Build" : "Upgrade");
      setDisabled(r.btn, !canBuild(s, def));
      const cost = buildingCost(def, lv);
      // rebuild the small cost list only when numbers change
      const parts: [string, boolean, string | null][] = [[`${fmt(cost.gold, n)} gold`, s.gold.gte(cost.gold), null]];
      for (const [id, q] of Object.entries(cost.items)) {
        const have = s.inventory[id] ?? D(0);
        parts.push([`${fmtInt(have.gte(q) ? q : have, n)}/${fmt(q, n)} ${itemName(id)}`, have.gte(q), s.autoSell[id] ? id : null]);
      }
      const key = parts.map((p) => p.join("|")).join(";");
      if (r.cost.dataset.key === key) continue;
      r.cost.dataset.key = key;
      r.cost.replaceChildren(
        ...parts.map(([text, ok, selling]) =>
          h(
            "div",
            { class: ok ? "ok" : "cant" },
            text,
            selling
              ? h("button", { class: "link", onclick: () => { s.autoSell[selling] = false; r.cost.dataset.key = ""; }, title: "This item is being auto-sold" }, "stop auto-selling")
              : null,
          ),
        ),
      );
    }
  }
}

// ---------------- Stock ----------------

const CATEGORY_LABEL: Record<ItemCategory, string> = {
  logs: "Logs",
  ore: "Ore",
  fish: "Fish (food)",
  crops: "Crops",
  herbs: "Herbs",
  planks: "Planks",
  bars: "Bars",
  meals: "Meals (food)",
  potions: "Potions",
  tools: "Tools",
  gear: "Weapons & armor",
  goods: "Goods",
  rare: "Combat drops",
};

export class StockPanel extends KeyedPanel {
  private refs: { id: string; qty: HTMLElement; price: HTMLElement; total: HTMLElement; sell: HTMLButtonElement; use: HTMLElement; eat?: HTMLButtonElement }[] = [];
  private boosts = h("div", { class: "boosts" });
  private totalEl = h("span", { class: "gold" });
  private sellAllBtn = h("button", { class: "btn btn-primary", onclick: () => this.game.sellEverything() }, "Sell everything") as HTMLButtonElement;

  private visibleItems(): string[] {
    const s = this.game.state;
    const ids = new Set<string>();
    for (const def of skills) {
      if (!skillUnlocked(s, def.id)) continue;
      for (const n of unlockedNodes(s, def)) ids.add(n.item);
      for (const r of unlockedRecipes(s, def.id)) {
        ids.add(r.output.item);
        for (const k of Object.keys(r.inputs)) ids.add(k);
      }
    }
    for (const [id, v] of Object.entries(s.inventory)) if (v.gte(1)) ids.add(id);
    // keep data-file order so categories group naturally; Deepwild goods go last, by tier
    const deepIds = [...ids].filter((id) => parseDeep(id)).sort((a, b) => parseDeep(a)!.tier - parseDeep(b)!.tier || a.localeCompare(b));
    return [...items.filter((i) => ids.has(i.id)).map((i) => i.id), ...deepIds];
  }

  protected structureKey(): string {
    return this.visibleItems().join(",");
  }

  protected build(): void {
    const s = this.game.state;
    this.el.append(h("div", { class: "row-between stock-head" }, h("span", {}, "Stock value: ", this.totalEl), this.sellAllBtn));
    this.el.append(h("p", { class: "muted small" }, "Auto-sell sells an item as soon as it's made, except when one of your recipes uses it: planks stay for crates, bars for tools. Sell everything keeps one of each tool and gear piece you're using, and never touches epic or legendary finds."));
    this.el.append(this.boosts);
    this.refs = [];
    const byCat = new Map<ItemCategory, string[]>();
    for (const id of this.visibleItems()) {
      const c = itemById.get(id)!.category;
      byCat.set(c, [...(byCat.get(c) ?? []), id]);
    }
    for (const [cat, ids] of byCat) {
      const table = h("div", { class: "stock" }, h("h4", { class: "stock-cat" }, CATEGORY_LABEL[cat]));
      for (const id of ids) {
        const it = itemById.get(id)!;
        const qty = h("span", { class: "qty" });
        const price = h("span", { class: "muted small" });
        const total = h("span", { class: "small" });
        const use = h("span", { class: "in-use small" });
        const sell = h("button", { class: "btn btn-small", onclick: () => this.game.sell(id) }, "Sell") as HTMLButtonElement;
        const eat = it.buff
          ? (h("button", { class: "btn btn-small btn-primary", title: describeEffects(it.buff.effects), onclick: () => this.use(id) }, it.category === "potions" ? "Drink" : "Eat") as HTMLButtonElement)
          : undefined;
        const auto = h("input", { type: "checkbox", checked: !!s.autoSell[id], onchange: (e: Event) => { this.game.state.autoSell[id] = (e.target as HTMLInputElement).checked; } });
        table.append(
          h(
            "div",
            { class: "stock-row" },
            h("i", { class: "dot", style: `background:${it.color}` }),
            h("span", { class: "stock-name" }, it.rarity ? h("span", { class: `tier-${it.rarity}` }, it.name) : it.name, " ", use, h("br"), price),
            qty,
            total,
            eat ? h("span", { class: "stock-btns" }, eat, sell) : sell,
            h("label", { class: "auto small", title: "Auto-sell" }, auto, "Auto"),
          ),
        );
        this.refs.push({ id, qty, price, total, sell, use, eat });
      }
      this.el.append(table);
    }
  }

  protected refresh(): void {
    const s = this.game.state;
    const n = s.settings.notation;
    const m = computeMods(s);
    const inUse = itemsInUse(s);
    const mats = craftingMaterials(s);
    let sum: Decimal = D(0);
    for (const r of this.refs) {
      const q = s.inventory[r.id] ?? D(0);
      const p = itemPrice(s, m, r.id);
      const t = p.mul(q);
      sum = sum.add(t);
      setText(r.qty, fmtInt(q, n));
      const def = itemById.get(r.id);
      const heal = def?.heal;
      const buff = def?.buff ? ` · ${describeEffects(def.buff.effects)} for ${fmtTime(def.buff.seconds)}` : "";
      setText(r.price, `${fmt(p, n)}g each${heal ? ` · heals ${heal}` : ""}${buff}`);
      if (r.eat) setDisabled(r.eat, q.lt(1));
      setText(r.total, q.gte(1) ? `${fmt(t, n)}g` : "");
      const forRecipe = s.autoSell[r.id] && !inUse.has(r.id) ? mats.get(r.id) : undefined;
      setText(r.use, inUse.has(r.id) ? "in use" : forRecipe ? `kept for ${itemName(forRecipe)}` : "");
      setDisabled(r.sell, q.lte(0));
    }
    setText(this.totalEl, `${fmt(sum, n)} gold`);
    setDisabled(this.sellAllBtn, sum.lte(0));
    this.showBoosts();
  }

  private boostKey = "";
  private showBoosts(): void {
    const s = this.game.state;
    const key = s.buffs.map((b) => `${b.item}:${Math.ceil(b.left)}`).join();
    if (key === this.boostKey) return;
    this.boostKey = key;
    this.boosts.replaceChildren(
      ...s.buffs.map((b) => {
        const def = itemById.get(b.item);
        return h(
          "span",
          { class: "boost", title: def?.buff ? describeEffects(def.buff.effects) : "" },
          h("img", { src: itemIcon(b.item), alt: "" }),
          `${def?.name ?? b.item} `,
          h("b", {}, fmtTime(b.left)),
        );
      }),
    );
    this.boosts.hidden = !s.buffs.length;
  }

  private use(id: string): void {
    const err = useItem(this.game.state, id);
    if (err) toast(err, "warn");
    else {
      const def = itemById.get(id)!;
      toast(`${def.name}: ${describeEffects(def.buff!.effects)}. Counts down only while you play.`, "good", undefined, 4000);
    }
    this.update();
  }
}
