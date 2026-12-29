import { z } from "zod";
import { ORDERS } from "../engine/orders";
import { FARM, cropDef } from "../engine/farm";
import { MAX_DOSES } from "../engine/buffs";
import { TRIPS, expeditionById } from "../engine/expeditions";
import { HUNTS, traitById } from "../engine/hunts";
import { COMMISSIONS, sealItemById } from "../engine/commissions";
import { workById } from "../engine/works";
import { MAX_PINS, isPinned, pinLocked } from "../engine/pins";
import type { Pin } from "../engine/pins";
import { regularById, stepsOpen } from "../engine/regulars";
import { cleanName } from "../engine/dog";
import { Decimal, D, decToString, parseDec } from "../engine/num";
import {
  buildingById,
  combatConfig,
  config,
  itemById,
  parseDeep,
  perkById,
  rarities,
  recipesBySkill,
  relicConfig,
  relicKindById,
  relicStatById,
  researchById,
  skillById,
  skills,
  trialById,
  upgradeById,
  zoneAt,
  zoneById,
} from "../engine/content";
import { bagSize } from "../engine/relics";
import { computeMods, offlineCapHours } from "../engine/modifiers";
import type { Relic, RelicStat } from "../engine/state";
import type { GameState, SkillState } from "../engine/state";
import { defaultAutoSell, defaultSettings, newGame } from "../engine/state";
import { MAX_LEVEL, levelForXp, xpForLevel } from "../engine/xp";
import { CURRENT_VERSION } from "./migrations";

export const GAME_ID = "kindlewood";

/** A problem found while loading. The game fixes it and carries on. */
export interface SaveIssue {
  path: string;
  message: string;
}

// ---------- field schemas ----------

const numeric = z.union([
  z.number(),
  z
    .string()
    .trim()
    .regex(/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i, "not a number")
    .transform(Number),
]).refine((n) => Number.isFinite(n), "not a finite number");

const decimal = z.union([z.string(), z.number()]).transform((v, ctx) => {
  const d = parseDec(v);
  if (!d) {
    ctx.addIssue({ code: "custom", message: "not a number" });
    return z.NEVER;
  }
  return d;
});

const bool = z.union([z.boolean(), z.enum(["true", "false"]).transform((v) => v === "true")]);
const timestamp = z.union([z.number(), z.string()]).transform((v, ctx) => {
  const t = typeof v === "number" ? v : Date.parse(v);
  if (!Number.isFinite(t)) {
    ctx.addIssue({ code: "custom", message: "not a date" });
    return z.NEVER;
  }
  return t;
});
const objectSchema = z.record(z.string(), z.unknown());
const notationSchema = z.enum(["letters", "scientific"]);

function show(v: unknown): string {
  if (typeof v === "string") return JSON.stringify(v.length > 30 ? v.slice(0, 30) + "…" : v);
  if (v instanceof Decimal) return decToString(v);
  try {
    const s = JSON.stringify(v);
    return s === undefined ? String(v) : s.length > 30 ? s.slice(0, 30) + "…" : s;
  } catch {
    return String(v);
  }
}

class Fixer {
  issues: SaveIssue[] = [];

  note(path: string, message: string): void {
    this.issues.push({ path, message });
  }

  /** Parse with a schema; on failure note it and fall back to the default. Missing fields are silent. */
  field<T>(path: string, raw: unknown, schema: z.ZodType<T>, def: T): T {
    if (raw === undefined) return def;
    const r = schema.safeParse(raw);
    if (r.success) return r.data;
    const was = def instanceof Decimal ? decToString(def) : show(def);
    this.note(path, `${show(raw)} is invalid (${r.error.issues[0]?.message ?? "wrong type"}), reset to ${was}`);
    return def;
  }

  num(path: string, raw: unknown, def: number, min: number, max: number, int = false): number {
    let n = this.field(path, raw, numeric, def);
    if (int && !Number.isInteger(n)) {
      this.note(path, `${n} rounded down to ${Math.floor(n)}`);
      n = Math.floor(n);
    }
    if (n < min || n > max) {
      const c = Math.min(max, Math.max(min, n));
      this.note(path, `${n} is out of range ${min}–${max}, clamped to ${c}`);
      n = c;
    }
    return n;
  }

  dec(path: string, raw: unknown, def: Decimal): Decimal {
    const d = this.field(path, raw, decimal, def);
    if (d.lt(0)) {
      this.note(path, `${decToString(d)} is negative, set to 0`);
      return D(0);
    }
    return d;
  }

  obj(path: string, raw: unknown): Record<string, unknown> {
    if (raw === undefined) return {};
    const r = objectSchema.safeParse(raw);
    if (r.success && !Array.isArray(raw)) return r.data;
    this.note(path, `expected an object, got ${show(raw)}; reset`);
    return {};
  }
}

// ---------- load ----------

/**
 * Turn raw (already migrated) JSON into a valid GameState, fixing whatever is wrong.
 * `prev` is the state currently running, if any: it tells which of level/xp the player edited.
 */
export function sanitizeSave(raw: unknown, now: number, prev?: GameState): { state: GameState; issues: SaveIssue[] } {
  const f = new Fixer();
  const root = f.obj("(root)", raw);
  const s = newGame(now);

  const known = new Set([
    "saveVersion", "game", "lastWrittenAt", "createdAt", "lastTickAt", "gold", "skills", "inventory",
    "upgrades", "selection", "autoSell", "settings", "stats", "achievements", "buildings", "combat", "focus",
    "prestige", "research", "relics", "trials", "rng", "grove", "orders", "farm", "buffs", "expeditions", "daily",
    "mastery", "works", "hunts", "commissions", "found", "pins", "regulars", "dog",
  ]);
  for (const k of Object.keys(root)) if (!known.has(k)) f.note(k, "unknown field, dropped");

  if (root.game !== undefined && root.game !== GAME_ID) f.note("game", `expected "${GAME_ID}", got ${show(root.game)}`);

  s.createdAt = f.field("createdAt", root.createdAt, timestamp, now);
  s.lastTickAt = f.field("lastTickAt", root.lastTickAt, timestamp, now);
  let ahead = 0;
  if (s.lastTickAt > now + 60_000) {
    f.note("lastTickAt", "is in the future, set to now");
    ahead = (s.lastTickAt - now) / 1000;
    s.lastTickAt = now;
  }
  // with a game running, a bad value keeps what you had instead of zeroing it
  s.gold = f.dec("gold", root.gold, prev?.gold ?? D(0));

  // skills
  const rawSkills = f.obj("skills", root.skills);
  for (const [id, v] of Object.entries(rawSkills)) {
    if (!skillById.has(id)) {
      f.note(`skills.${id}`, "unknown skill, dropped");
      continue;
    }
    const o = f.obj(`skills.${id}`, v);
    const xp = f.num(`skills.${id}.xp`, o.xp, 0, 0, config.maxXp);
    const level = o.level === undefined ? levelForXp(xp) : f.num(`skills.${id}.level`, o.level, levelForXp(xp), 1, MAX_LEVEL, true);
    s.skills[id] = reconcileSkill(id, level, xp, prev?.skills[id], f);
  }

  // inventory
  const rawInv = f.obj("inventory", root.inventory);
  for (const [id, v] of Object.entries(rawInv)) {
    if (!itemById.has(id)) {
      f.note(`inventory.${id}`, "unknown item, dropped");
      continue;
    }
    const d = f.dec(`inventory.${id}`, v, prev?.inventory[id] ?? D(0));
    if (d.gt(0)) s.inventory[id] = d;
  }

  // upgrades
  const rawUp = f.obj("upgrades", root.upgrades);
  for (const [id, v] of Object.entries(rawUp)) {
    const def = upgradeById.get(id);
    if (!def) {
      f.note(`upgrades.${id}`, "unknown upgrade, dropped");
      continue;
    }
    const n = f.num(`upgrades.${id}`, v, prev?.upgrades[id] ?? 0, 0, def.maxLevel ?? 1_000_000, true);
    if (n > 0) s.upgrades[id] = n;
  }

  // selection
  const rawSel = f.obj("selection", root.selection);
  for (const [id, v] of Object.entries(rawSel)) {
    const def = skillById.get(id);
    if (!def) {
      f.note(`selection.${id}`, "unknown skill, dropped");
      continue;
    }
    const sel = f.field(`selection.${id}`, v, z.string(), "auto");
    const valid =
      sel === "auto" ||
      (def.nodes ?? []).some((n) => n.id === sel) ||
      (recipesBySkill.get(id) ?? []).some((r) => r.id === sel) ||
      parseDeep(sel)?.skill === id;
    if (!valid) f.note(`selection.${id}`, `${show(sel)} is not a ${def.name} option, set to "auto"`);
    s.selection[id] = valid ? sel : "auto";
  }

  // auto-sell
  const rawAuto = f.obj("autoSell", root.autoSell);
  for (const [id, v] of Object.entries(rawAuto)) {
    if (!itemById.has(id)) {
      f.note(`autoSell.${id}`, "unknown item, dropped");
      continue;
    }
    s.autoSell[id] = f.field(`autoSell.${id}`, v, bool, defaultAutoSell(id));
  }

  // settings
  const rawSet = f.obj("settings", root.settings);
  const ds = defaultSettings();
  s.settings = {
    notation: f.field("settings.notation", rawSet.notation, notationSchema, ds.notation),
    floatingText: f.field("settings.floatingText", rawSet.floatingText, bool, ds.floatingText),
    particles: f.field("settings.particles", rawSet.particles, bool, ds.particles),
  };

  // stats
  const st = f.obj("stats", root.stats);
  s.stats = {
    lifetimeGold: f.dec("stats.lifetimeGold", st.lifetimeGold, D(0)),
    clicks: f.num("stats.clicks", st.clicks, 0, 0, Number.MAX_SAFE_INTEGER, true),
    crafts: f.num("stats.crafts", st.crafts, 0, 0, 1e300),
    playSeconds: f.num("stats.playSeconds", st.playSeconds, 0, 0, 1e12),
    offlineSeconds: f.num("stats.offlineSeconds", st.offlineSeconds, 0, 0, 1e12),
    kills: f.num("stats.kills", st.kills, prev?.stats.kills ?? 0, 0, 1e15),
    relicsFound: f.num("stats.relicsFound", st.relicsFound, prev?.stats.relicsFound ?? 0, 0, 1e12, true),
    trialsWon: f.num("stats.trialsWon", st.trialsWon, prev?.stats.trialsWon ?? 0, 0, 1e9, true),
    bestZone: f.num("stats.bestZone", st.bestZone, prev?.stats.bestZone ?? -1, -1, 100_000, true),
    lifetimeEmbers: D(0), // checked with prestige below
    clockDebt: f.num("stats.clockDebt", st.clockDebt, prev?.stats.clockDebt ?? 0, 0, 1e9),
  };
  if (s.stats.lifetimeGold.lt(s.gold)) s.stats.lifetimeGold = new Decimal(s.gold);

  // achievements: id -> date earned
  const rawAch = f.obj("achievements", root.achievements);
  for (const [id, v] of Object.entries(rawAch)) {
    s.achievements[id] = f.field(`achievements.${id}`, v, timestamp, now);
  }

  // buildings
  const rawB = f.obj("buildings", root.buildings);
  for (const [id, v] of Object.entries(rawB)) {
    const def = buildingById.get(id);
    if (!def) {
      f.note(`buildings.${id}`, "unknown building, dropped");
      continue;
    }
    const n = f.num(`buildings.${id}`, v, 0, 0, def.maxLevel, true);
    if (n > 0) s.buildings[id] = n;
  }

  // combat
  const c = f.obj("combat", root.combat);
  const zone = f.field("combat.zone", c.zone, z.string().nullable(), null);
  if (zone !== null && !zoneById(zone)) f.note("combat.zone", `${show(zone)} is not a zone, set to null`);
  s.combat.zone = zone !== null && zoneById(zone) ? zone : null;
  s.combat.progress = f.num("combat.progress", c.progress, 0, 0, 0.999999);
  s.combat.totalKills = f.num("combat.totalKills", c.totalKills, 0, 0, 1e15);
  // older saves have neither: a fresh, rested fighter
  s.combat.stamina = f.num("combat.stamina", c.stamina ?? combatConfig.rest.fightSeconds, combatConfig.rest.fightSeconds, 0, combatConfig.rest.fightSeconds);
  s.combat.rest = f.num("combat.rest", c.rest ?? 0, 0, 0, combatConfig.rest.restSeconds);
  for (const [id, v] of Object.entries(f.obj("combat.zoneKills", c.zoneKills))) {
    if (!zoneById(id)) {
      f.note(`combat.zoneKills.${id}`, "unknown zone, dropped");
      continue;
    }
    const n = f.num(`combat.zoneKills.${id}`, v, 0, 0, 1e15);
    if (n > 0) s.combat.zoneKills[id] = n;
  }
  for (const [id, v] of Object.entries(f.obj("combat.dropProgress", c.dropProgress))) {
    if (!itemById.has(id)) {
      f.note(`combat.dropProgress.${id}`, "unknown item, dropped");
      continue;
    }
    const n = f.num(`combat.dropProgress.${id}`, v, 0, 0, 0.999999);
    if (n > 0) s.combat.dropProgress[id] = n;
  }

  // older saves: derive what the new stats can from this camp
  if (st.kills === undefined) s.stats.kills = Math.max(s.stats.kills, s.combat.totalKills);
  for (const [id, k] of Object.entries(s.combat.zoneKills)) {
    const zd = zoneById(id);
    if (zd) s.stats.bestZone = Math.max(s.stats.bestZone, k >= combatConfig.unlockKills ? zd.index + 1 : zd.index);
  }

  const focus = f.field("focus", root.focus, z.string(), s.focus);
  if (!skillById.has(focus)) f.note("focus", `${show(focus)} is not a skill, reset`);
  else s.focus = focus;

  // prestige
  const p = f.obj("prestige", root.prestige);
  s.prestige.embers = f.dec("prestige.embers", p.embers, prev?.prestige.embers ?? D(0));
  s.prestige.embersEarned = f.dec("prestige.embersEarned", p.embersEarned, prev?.prestige.embersEarned ?? D(0));
  s.prestige.rekindles = f.num("prestige.rekindles", p.rekindles, prev?.prestige.rekindles ?? 0, 0, 1e9, true);
  s.prestige.runStartedAt = f.field("prestige.runStartedAt", p.runStartedAt, timestamp, prev?.prestige.runStartedAt ?? s.createdAt);
  if (s.prestige.runStartedAt > now + 60_000) {
    f.note("prestige.runStartedAt", "is in the future, set to now");
    s.prestige.runStartedAt = now;
  }
  s.prestige.cycleGold = f.dec("prestige.cycleGold", p.cycleGold, prev?.prestige.cycleGold ?? s.stats.lifetimeGold);
  if (s.prestige.cycleGold.gt(s.stats.lifetimeGold)) {
    f.note("prestige.cycleGold", "is more than lifetime gold, lowered to match");
    s.prestige.cycleGold = new Decimal(s.stats.lifetimeGold);
  }
  // gold on hand was earned in this glade, since replanting empties the purse
  if (s.prestige.cycleGold.lt(s.gold)) s.prestige.cycleGold = new Decimal(s.gold);
  s.stats.lifetimeEmbers = f.dec("stats.lifetimeEmbers", st.lifetimeEmbers, prev?.stats.lifetimeEmbers ?? s.prestige.embersEarned);
  if (s.stats.lifetimeEmbers.lt(s.prestige.embersEarned)) s.stats.lifetimeEmbers = new Decimal(s.prestige.embersEarned);

  // grove
  const g = f.obj("grove", root.grove);
  s.grove.seeds = f.dec("grove.seeds", g.seeds, prev?.grove.seeds ?? D(0));
  s.grove.seedsEarned = f.dec("grove.seedsEarned", g.seedsEarned, prev?.grove.seedsEarned ?? D(0));
  s.grove.replants = f.num("grove.replants", g.replants, prev?.grove.replants ?? 0, 0, 1e9, true);
  s.grove.autoRekindle = f.num("grove.autoRekindle", g.autoRekindle, prev?.grove.autoRekindle ?? 0, 0, 100);
  for (const [id, v] of Object.entries(f.obj("grove.perks", g.perks))) {
    const def = perkById.get(id);
    if (!def) {
      f.note(`grove.perks.${id}`, "unknown perk, dropped");
      continue;
    }
    const n = f.num(`grove.perks.${id}`, v, 0, 0, def.maxLevel, true);
    if (n > 0) s.grove.perks[id] = n;
  }

  // research
  for (const [id, v] of Object.entries(f.obj("research", root.research))) {
    const def = researchById.get(id);
    if (!def) {
      f.note(`research.${id}`, "unknown research, dropped");
      continue;
    }
    const n = f.num(`research.${id}`, v, prev?.research[id] ?? 0, 0, def.maxLevel, true);
    if (n > 0) s.research[id] = n;
  }

  // relics
  const rl = f.obj("relics", root.relics);
  s.relics.dust = f.num("relics.dust", rl.dust, prev?.relics.dust ?? 0, 0, 1e15);
  s.relics.progress = f.num("relics.progress", rl.progress, 0, 0, 0.999999);
  const rawOwned = rl.owned === undefined ? [] : Array.isArray(rl.owned) ? rl.owned : (f.note("relics.owned", "expected a list; reset"), []);
  const seen = new Set<number>();
  for (let i = 0; i < rawOwned.length; i++) {
    const r = readRelic(f, `relics.owned[${i}]`, rawOwned[i]);
    if (!r) continue;
    if (seen.has(r.id)) {
      f.note(`relics.owned[${i}].id`, `${r.id} is used twice; dropped the copy`);
      continue;
    }
    if (s.relics.owned.length >= bagSize(s)) {
      f.note(`relics.owned[${i}]`, `more than ${bagSize(s)} relics; dropped`);
      continue;
    }
    seen.add(r.id);
    s.relics.owned.push(r);
  }
  const maxId = Math.max(0, ...s.relics.owned.map((r) => r.id));
  s.relics.nextId = Math.max(maxId + 1, f.num("relics.nextId", rl.nextId, maxId + 1, 1, Number.MAX_SAFE_INTEGER, true));
  const rawEq = rl.equipped === undefined ? [] : Array.isArray(rl.equipped) ? rl.equipped : (f.note("relics.equipped", "expected a list; reset"), []);
  for (const v of rawEq) {
    const id = Number(v);
    if (!seen.has(id)) f.note("relics.equipped", `${show(v)} is not an owned relic id, dropped`);
    else if (!s.relics.equipped.includes(id)) s.relics.equipped.push(id);
  }

  // trials
  const tr = f.obj("trials", root.trials);
  for (const [id, v] of Object.entries(f.obj("trials.completed", tr.completed))) {
    if (!trialById.has(id)) {
      f.note(`trials.completed.${id}`, "unknown trial, dropped");
      continue;
    }
    const n = f.num(`trials.completed.${id}`, v, prev?.trials.completed[id] ?? 0, 0, 1000, true);
    if (n > 0) s.trials.completed[id] = n;
  }
  if (tr.active !== undefined && tr.active !== null) {
    const a = f.obj("trials.active", tr.active);
    const id = f.field("trials.active.id", a.id, z.string(), "");
    const def = trialById.get(id);
    if (!def) f.note("trials.active.id", `${show(a.id)} is not a trial; the trial was cancelled`);
    else {
      const st0 = f.obj("trials.active.start", a.start);
      s.trials.active = {
        id,
        tier: f.num("trials.active.tier", a.tier, s.trials.completed[id] ?? 0, 0, 1000, true),
        elapsed: f.num("trials.active.elapsed", a.elapsed, 0, 0, def.minutes * 60),
        start: {
          gold: f.dec("trials.active.start.gold", st0.gold, s.stats.lifetimeGold),
          levels: f.num("trials.active.start.levels", st0.levels, 0, 0, 100_000, true),
          crafts: f.num("trials.active.start.crafts", st0.crafts, s.stats.crafts, 0, 1e300),
          kills: f.num("trials.active.start.kills", st0.kills, s.stats.kills, 0, 1e15),
        },
      };
    }
  }

  s.rng = f.num("rng", root.rng, prev?.rng ?? s.rng, 0, 4294967295, true);

  // orders
  const od = f.obj("orders", root.orders);
  if (root.orders !== undefined) {
    s.orders.nextId = f.num("orders.nextId", od.nextId, 1, 1, Number.MAX_SAFE_INTEGER, true);
    s.orders.refill = f.num("orders.refill", od.refill, ORDERS.every, 0, ORDERS.every);
    s.orders.done = f.num("orders.done", od.done, 0, 0, 1e9, true);
    const list = Array.isArray(od.open) ? od.open : [];
    if (od.open !== undefined && !Array.isArray(od.open)) f.note("orders.open", "expected a list; cleared");
    list.slice(0, ORDERS.maxOpen).forEach((raw, i) => {
      const o = f.obj(`orders.open.${i}`, raw);
      const item = f.field(`orders.open.${i}.item`, o.item, z.string(), "");
      if (!itemById.has(item)) {
        f.note(`orders.open.${i}.item`, `${show(o.item)} is not an item; order dropped`);
        return;
      }
      s.orders.open.push({
        id: f.num(`orders.open.${i}.id`, o.id, i + 1, 1, Number.MAX_SAFE_INTEGER, true),
        who: f.field(`orders.open.${i}.who`, o.who, z.string().max(40), "A visitor"),
        why: f.field(`orders.open.${i}.why`, o.why, z.string().max(80), ""),
        item,
        qty: f.num(`orders.open.${i}.qty`, o.qty, 1, 1, ORDERS.maxQty, true),
        left: f.num(`orders.open.${i}.left`, o.left, ORDERS.lasts, 0, ORDERS.lasts),
      });
    });
  }

  // farm
  const fm = f.obj("farm", root.farm);
  if (Array.isArray(fm.plots))
    fm.plots.slice(0, FARM.maxPlots).forEach((raw, i) => {
      const o = f.obj(`farm.plots.${i}`, raw);
      const crop = typeof o.crop === "string" && cropDef(o.crop) ? o.crop : null;
      if (o.crop !== null && o.crop !== undefined && !crop) f.note(`farm.plots.${i}.crop`, `${show(o.crop)} is not a crop; plot cleared`);
      s.farm.plots.push({ crop, grown: crop ? f.num(`farm.plots.${i}.grown`, o.grown, 0, 0, 1) : 0 });
    });

  // boosts from meals and potions
  if (Array.isArray(root.buffs))
    root.buffs.slice(0, 40).forEach((raw, i) => {
      const o = f.obj(`buffs.${i}`, raw);
      const def = typeof o.item === "string" ? itemById.get(o.item) : undefined;
      if (!def?.buff) return f.note(`buffs.${i}.item`, `${show(o.item)} gives no boost; dropped`);
      s.buffs.push({ item: def.id, left: f.num(`buffs.${i}.left`, o.left, 0, 0, def.buff.seconds * MAX_DOSES) });
    });

  // expeditions
  const ex = f.obj("expeditions", root.expeditions);
  s.expeditions.sent = f.num("expeditions.sent", ex.sent, 0, 0, 1e9, true);
  if (Array.isArray(ex.trips))
    ex.trips.slice(0, 5).forEach((raw, i) => {
      const o = f.obj(`expeditions.trips.${i}`, raw);
      if (typeof o.dest !== "string" || !expeditionById.has(o.dest)) return f.note(`expeditions.trips.${i}.dest`, `${show(o.dest)} is not a place; trip dropped`);
      const hours = TRIPS.find((t) => t.hours === o.hours)?.hours ?? 1;
      s.expeditions.trips.push({
        dest: o.dest,
        hours,
        left: f.num(`expeditions.trips.${i}.left`, o.left, 0, 0, hours * 3600),
        seed: f.num(`expeditions.trips.${i}.seed`, o.seed, 0, 0, 4294967295, true),
      });
    });

  // daily tasks
  const dy = f.obj("daily", root.daily);
  if (root.daily !== undefined) {
    s.daily.day = f.field("daily.day", dy.day, z.string().max(10), "");
    s.daily.lastChest = f.field("daily.lastChest", dy.lastChest, z.string().max(10).nullable(), null);
    s.daily.streak = f.num("daily.streak", dy.streak, 0, 0, 100000, true);
    s.daily.chest = f.field("daily.chest", dy.chest, z.boolean(), false);
    const xp = f.obj("daily.xp", dy.xp);
    for (const [k, v] of Object.entries(xp)) if (s.skills[k]) s.daily.xp[k] = f.num(`daily.xp.${k}`, v, 0, 0, 1e15);
    if (Array.isArray(dy.tasks))
      dy.tasks.slice(0, 3).forEach((raw, i) => {
        const o = f.obj(`daily.tasks.${i}`, raw);
        const kind = f.field(`daily.tasks.${i}.kind`, o.kind, z.enum(["xp", "kills", "crafts", "taps"]), "taps");
        const skill = kind === "xp" && typeof o.skill === "string" && s.skills[o.skill] ? o.skill : undefined;
        if (kind === "xp" && !skill) return f.note(`daily.tasks.${i}.skill`, "unknown skill; task dropped");
        s.daily.tasks.push({
          kind,
          skill,
          target: f.num(`daily.tasks.${i}.target`, o.target, 100, 1, 1e15),
          base: f.num(`daily.tasks.${i}.base`, o.base, 0, 0, 1e15),
          claimed: f.field(`daily.tasks.${i}.claimed`, o.claimed, z.boolean(), false),
        });
      });
  }

  readLateGame(f, root, s);
  readCampLife(f, root, s);
  // that time has been played already, so it's owed back like any other clock set ahead (Game.step);
  // or opening the game with the clock set back, then putting it right, would pay it out twice
  if (ahead) s.stats.clockDebt = Math.min(offlineCapHours(computeMods(s)) * 3600, s.stats.clockDebt + ahead);
  return { state: s, issues: f.issues };
}

/** Pinned goals, the regulars and the dog. Read last: whether a pin still stands depends on the rest. */
function readCampLife(f: Fixer, root: Record<string, unknown>, s: GameState): void {
  if (root.pins !== undefined && !Array.isArray(root.pins)) f.note("pins", "expected a list, reset");
  (Array.isArray(root.pins) ? root.pins : []).slice(0, MAX_PINS).forEach((raw, i) => {
    const o = f.obj(`pins.${i}`, raw);
    const p = { kind: o.kind, id: o.id } as Pin;
    const ok = typeof o.id === "string" && (o.kind === "item" || o.kind === "building" || o.kind === "work") && !isPinned(s, p) && !pinLocked(s, p);
    if (ok) s.pins.push(p);
    else f.note(`pins.${i}`, `${show(o.id)} can't be pinned, dropped`);
  });

  for (const [k, v] of Object.entries(f.obj("regulars", root.regulars))) {
    if (!regularById.has(k)) {
      f.note(`regulars.${k}`, "nobody by that name, dropped");
      continue;
    }
    const o = f.obj(`regulars.${k}`, v);
    const served = f.num(`regulars.${k}.served`, o.served, 0, 0, 1e9, true);
    if (served > 0) s.regulars[k] = { served, heard: f.num(`regulars.${k}.heard`, o.heard, 0, 0, stepsOpen(served), true) };
  }

  const dog = f.obj("dog", root.dog);
  s.dog.name = cleanName(f.field("dog.name", dog.name ?? "", z.string().max(200), ""));
}

/** Mastery, great works, elite hunts and commissions. */
function readLateGame(f: Fixer, root: Record<string, unknown>, s: GameState): void {
  const found = Array.isArray(root.found) ? root.found : [];
  if (root.found !== undefined && !Array.isArray(root.found)) f.note("found", "expected a list, reset");
  for (const id of found) {
    if (typeof id === "string" && itemById.has(id) && !s.found.includes(id)) s.found.push(id);
    else f.note("found", `dropped ${show(id)}`);
  }

  for (const [k, v] of Object.entries(f.obj("mastery", root.mastery))) {
    if (!skillById.has(k)) {
      f.note(`mastery.${k}`, "unknown skill, dropped");
      continue;
    }
    const n = f.num(`mastery.${k}`, v, 0, 0, 1e18);
    if (n > 0) s.mastery[k] = n;
  }

  for (const [k, v] of Object.entries(f.obj("works", root.works))) {
    const def = workById.get(k);
    if (!def) {
      f.note(`works.${k}`, "unknown great work, dropped");
      continue;
    }
    const o = f.obj(`works.${k}`, v);
    const stage = f.num(`works.${k}.stage`, o.stage, 0, 0, def.stages.length, true);
    const st = def.stages[stage];
    const given: Record<string, number> = {};
    for (const [id, q] of Object.entries(f.obj(`works.${k}.given`, o.given))) {
      if (!st || st.items[id] === undefined) {
        f.note(`works.${k}.given.${id}`, "not needed for this stage, dropped");
        continue;
      }
      const n = f.num(`works.${k}.given.${id}`, q, 0, 0, st.items[id], true);
      if (n > 0) given[id] = n;
    }
    s.works[k] = { stage, given };
  }

  if (root.hunts !== undefined) {
    const hu = f.obj("hunts", root.hunts);
    const h = s.hunts;
    h.next = f.num("hunts.next", hu.next, HUNTS.first, 0, HUNTS.every);
    h.hunting = f.field("hunts.hunting", hu.hunting, bool, false);
    h.hp = f.num("hunts.hp", hu.hp, 1, 0, 1);
    h.seen = f.num("hunts.seen", hu.seen, 0, 0, 1e9, true);
    h.slain = f.num("hunts.slain", hu.slain, 0, 0, 1e9, true);
    h.trophies = f.num("hunts.trophies", hu.trophies, 0, 0, 1e9, true);
    if (hu.elite !== undefined && hu.elite !== null) {
      const e = f.obj("hunts.elite", hu.elite);
      const zone = f.num("hunts.elite.zone", e.zone, 0, 0, 100000, true);
      const trait = typeof e.trait === "string" && traitById.has(e.trait) ? e.trait : null;
      if (!trait) f.note("hunts.elite.trait", `${show(e.trait)} is not a trait; the elite moved on`);
      else if (!zoneAt(zone)) f.note("hunts.elite.zone", "no such zone; the elite moved on");
      else
        h.elite = {
          name: f.field("hunts.elite.name", e.name, z.string().min(1).max(60), "An elite beast"),
          zone,
          look: f.field("hunts.elite.look", e.look, z.string().max(60), zoneAt(zone)!.enemies[0]),
          trait,
          left: f.num("hunts.elite.left", e.left, HUNTS.stays, 0, HUNTS.stays),
          done: f.num("hunts.elite.done", e.done, 0, 0, 1),
        };
    }
    if (!h.elite) h.hunting = false;
  }

  if (root.commissions !== undefined) {
    const co = f.obj("commissions", root.commissions);
    const c = s.commissions;
    c.nextId = f.num("commissions.nextId", co.nextId, 1, 1, 1e9, true);
    c.refill = f.num("commissions.refill", co.refill, COMMISSIONS.first, 0, COMMISSIONS.every);
    c.seals = f.num("commissions.seals", co.seals, 0, 0, 1e9, true);
    c.done = f.num("commissions.done", co.done, 0, 0, 1e9, true);
    for (const [id, v] of Object.entries(f.obj("commissions.bought", co.bought))) {
      const it = sealItemById.get(id);
      if (!it) {
        f.note(`commissions.bought.${id}`, "unknown seal shop item, dropped");
        continue;
      }
      const n = f.num(`commissions.bought.${id}`, v, 0, 0, it.cost.length, true);
      if (n > 0) c.bought[id] = n;
    }
    const open = Array.isArray(co.open) ? co.open : [];
    open.slice(0, COMMISSIONS.maxOpen).forEach((raw, i) => {
      const o = f.obj(`commissions.open.${i}`, raw);
      const lines = (Array.isArray(o.items) ? o.items : []).flatMap((x, j) => {
        const l = f.obj(`commissions.open.${i}.items.${j}`, x);
        if (typeof l.item !== "string" || !itemById.has(l.item)) return [];
        return [{ item: l.item, qty: f.num(`commissions.open.${i}.items.${j}.qty`, l.qty, 10, 1, COMMISSIONS.maxQty, true) }];
      });
      if (!lines.length) return f.note(`commissions.open.${i}`, "asks for nothing known; dropped");
      c.open.push({
        id: f.num(`commissions.open.${i}.id`, o.id, i + 1, 1, 1e9, true),
        who: f.field(`commissions.open.${i}.who`, o.who, z.string().max(80), "A patron"),
        why: f.field(`commissions.open.${i}.why`, o.why, z.string().max(120), ""),
        items: lines,
        left: f.num(`commissions.open.${i}.left`, o.left, COMMISSIONS.lasts, 0, COMMISSIONS.lasts),
        seals: f.num(`commissions.open.${i}.seals`, o.seals, 3, 0, 100, true),
      });
    });
  }
}

function readRelic(f: Fixer, path: string, raw: unknown): Relic | null {
  const o = f.obj(path, raw);
  const kind = f.field(`${path}.kind`, o.kind, z.string(), "");
  if (!relicKindById.has(kind)) {
    f.note(`${path}.kind`, `${show(o.kind)} is not a relic kind; relic dropped`);
    return null;
  }
  const rname = f.field(`${path}.rarity`, o.rarity, z.string(), "common");
  let rarity = rarities.findIndex((r) => r.id === rname);
  if (rarity < 0) {
    f.note(`${path}.rarity`, `${show(rname)} is not a rarity, set to common`);
    rarity = 0;
  }
  const stats: RelicStat[] = [];
  const rawStats = Array.isArray(o.stats) ? o.stats : (f.note(`${path}.stats`, "expected a list; reset"), []);
  for (let i = 0; i < rawStats.length; i++) {
    const x = f.obj(`${path}.stats[${i}]`, rawStats[i]);
    const def = relicStatById.get(String(x.stat));
    if (!def) {
      f.note(`${path}.stats[${i}].stat`, `${show(x.stat)} is not a relic stat, dropped`);
      continue;
    }
    const skill = x.skill === undefined ? undefined : String(x.skill);
    if (def.skills && !(skill && skillById.has(skill))) {
      f.note(`${path}.stats[${i}].skill`, `${show(x.skill)} is not a skill, stat dropped`);
      continue;
    }
    // a relic stat can't be more than a legendary roll at a deep tier, so hand edits stay in reason
    const cap = def.base * 6.5 * 1.25 * 200;
    const value = f.num(`${path}.stats[${i}].value`, x.value, def.base, 0, cap);
    stats.push(def.skills ? { stat: def.id, skill, value } : { stat: def.id, value });
  }
  return {
    id: f.num(`${path}.id`, o.id, 0, 0, Number.MAX_SAFE_INTEGER, true),
    kind,
    rarity,
    tier: f.num(`${path}.tier`, o.tier, 1, 1, 100_000, true),
    level: f.num(`${path}.level`, o.level, 0, 0, relicConfig.maxLevel, true),
    kept: f.field(`${path}.kept`, o.kept, bool, false),
    stats,
  };
}

/**
 * Level and XP are both stored so either can be edited by hand.
 * With a running game to compare against, whichever one changed wins.
 * Without one (cold load), the field implying more progress wins.
 */
function reconcileSkill(id: string, level: number, xp: number, prev: SkillState | undefined, f: Fixer): SkillState {
  const fromXp = levelForXp(xp);
  if (fromXp === level) return { level, xp };
  // the running game keeps earning XP while you edit, so "xp unchanged" means
  // "xp still sits in the old level", not an exact match
  const levelEdited = prev ? level !== prev.level && fromXp === prev.level : level > fromXp;
  if (levelEdited) {
    const newXp = xpForLevel(level);
    if (!prev) f.note(`skills.${id}`, `level ${level} doesn't match xp ${Math.floor(xp)}; xp set to ${newXp}`);
    return { level, xp: newXp };
  }
  if (!prev) f.note(`skills.${id}`, `level ${level} doesn't match xp ${Math.floor(xp)}; level set to ${fromXp}`);
  return { level: fromXp, xp };
}

// ---------- write ----------

function iso(t: number): string {
  return new Date(t).toISOString();
}

/** Plain JSON object with stable, readable field names. */
export function serialize(s: GameState, now: number): Record<string, unknown> {
  const skillsOut: Record<string, { level: number; xp: number }> = {};
  for (const sk of skills) {
    const v = s.skills[sk.id];
    skillsOut[sk.id] = { level: v.level, xp: Math.floor(v.xp * 100) / 100 };
  }
  const inv: Record<string, string> = {};
  for (const [id, v] of Object.entries(s.inventory)) if (v.gt(0)) inv[id] = decToString(v);
  const ach: Record<string, string> = {};
  for (const [id, t] of Object.entries(s.achievements)) ach[id] = iso(t);
  return {
    saveVersion: CURRENT_VERSION,
    game: GAME_ID,
    lastWrittenAt: iso(now),
    createdAt: iso(s.createdAt),
    lastTickAt: iso(s.lastTickAt),
    gold: decToString(s.gold),
    skills: skillsOut,
    inventory: inv,
    upgrades: { ...s.upgrades },
    selection: { ...s.selection },
    autoSell: { ...s.autoSell },
    settings: { ...s.settings },
    stats: {
      lifetimeGold: decToString(s.stats.lifetimeGold),
      clicks: s.stats.clicks,
      crafts: Math.floor(s.stats.crafts),
      playSeconds: Math.floor(s.stats.playSeconds),
      offlineSeconds: Math.floor(s.stats.offlineSeconds),
      kills: Math.floor(s.stats.kills),
      relicsFound: s.stats.relicsFound,
      trialsWon: s.stats.trialsWon,
      bestZone: s.stats.bestZone,
      lifetimeEmbers: decToString(s.stats.lifetimeEmbers),
      clockDebt: Math.ceil(s.stats.clockDebt),
    },
    achievements: ach,
    buildings: { ...s.buildings },
    combat: {
      zone: s.combat.zone,
      progress: Math.round(s.combat.progress * 1e4) / 1e4,
      zoneKills: Object.fromEntries(Object.entries(s.combat.zoneKills).map(([k, v]) => [k, Math.round(v * 100) / 100])),
      dropProgress: Object.fromEntries(Object.entries(s.combat.dropProgress).map(([k, v]) => [k, Math.round(v * 1e4) / 1e4])),
      totalKills: Math.round(s.combat.totalKills * 100) / 100,
      stamina: Math.round(s.combat.stamina),
      rest: Math.round(s.combat.rest),
    },
    focus: s.focus,
    prestige: {
      embers: decToString(s.prestige.embers),
      embersEarned: decToString(s.prestige.embersEarned),
      rekindles: s.prestige.rekindles,
      runStartedAt: iso(s.prestige.runStartedAt),
      cycleGold: decToString(s.prestige.cycleGold),
    },
    research: { ...s.research },
    relics: {
      dust: Math.floor(s.relics.dust),
      progress: Math.round(s.relics.progress * 1e4) / 1e4,
      nextId: s.relics.nextId,
      equipped: [...s.relics.equipped],
      owned: s.relics.owned.map((r) => ({
        id: r.id,
        kind: r.kind,
        rarity: rarities[r.rarity]?.id ?? "common",
        tier: r.tier,
        level: r.level,
        kept: r.kept,
        stats: r.stats.map((x) => (x.skill ? { stat: x.stat, skill: x.skill, value: x.value } : { stat: x.stat, value: x.value })),
      })),
    },
    trials: {
      active: s.trials.active
        ? {
            id: s.trials.active.id,
            tier: s.trials.active.tier,
            elapsed: Math.round(s.trials.active.elapsed * 10) / 10,
            start: { ...s.trials.active.start, gold: decToString(s.trials.active.start.gold), crafts: Math.floor(s.trials.active.start.crafts) },
          }
        : null,
      completed: { ...s.trials.completed },
    },
    rng: s.rng,
    grove: {
      seeds: decToString(s.grove.seeds),
      seedsEarned: decToString(s.grove.seedsEarned),
      replants: s.grove.replants,
      perks: { ...s.grove.perks },
      autoRekindle: s.grove.autoRekindle,
    },
    orders: {
      open: s.orders.open.map((o) => ({ ...o, left: Math.round(o.left) })),
      nextId: s.orders.nextId,
      refill: Math.round(s.orders.refill),
      done: s.orders.done,
    },
    farm: { plots: s.farm.plots.map((p) => ({ crop: p.crop, grown: Math.round(p.grown * 1e4) / 1e4 })) },
    buffs: s.buffs.map((b) => ({ item: b.item, left: Math.round(b.left) })),
    expeditions: { sent: s.expeditions.sent, trips: s.expeditions.trips.map((t) => ({ ...t, left: Math.round(t.left) })) },
    daily: { ...s.daily, tasks: s.daily.tasks.map((t) => ({ ...t })), xp: { ...s.daily.xp } },
    mastery: Object.fromEntries(Object.entries(s.mastery).map(([k, v]) => [k, Math.floor(v)])),
    found: [...s.found],
    pins: s.pins.map((p) => ({ ...p })),
    regulars: Object.fromEntries(Object.entries(s.regulars).map(([k, v]) => [k, { ...v }])),
    dog: { ...s.dog },
    works: Object.fromEntries(Object.entries(s.works).map(([k, v]) => [k, { stage: v.stage, given: { ...v.given } }])),
    hunts: {
      ...s.hunts,
      next: Math.round(s.hunts.next),
      hp: Math.round(s.hunts.hp * 1e4) / 1e4,
      elite: s.hunts.elite ? { ...s.hunts.elite, left: Math.round(s.hunts.elite.left), done: Math.round(s.hunts.elite.done * 1e5) / 1e5 } : null,
    },
    commissions: {
      ...s.commissions,
      refill: Math.round(s.commissions.refill),
      open: s.commissions.open.map((c) => ({ ...c, left: Math.round(c.left), items: c.items.map((x) => ({ ...x })) })),
      bought: { ...s.commissions.bought },
    },
  };
}

export function toSaveText(s: GameState, now: number): string {
  return JSON.stringify(serialize(s, now), null, 2);
}
