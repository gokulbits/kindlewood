/**
 * Save migrations. Each entry upgrades a save from version N to N+1.
 * Add a new entry (and bump CURRENT_VERSION) whenever the save shape changes;
 * never edit an old one, since players may still have saves at that version.
 */
import config from "../data/config.json";
import zones from "../data/zones.json";
import { rescaleXp, xpTable } from "../engine/xp";

export const CURRENT_VERSION = 10;

type Raw = Record<string, unknown>;

/** xpCurveScale up to save v5 */
const V5_XP_SCALE = 4;
/** xpCurveScale for saves v6 and v7 */
const V7_XP_SCALE = 8;

const MIGRATIONS: Record<number, (save: Raw) => Raw> = {
  // 0 = hand-written or very early saves without a version field
  0: (save) => ({ ...save, saveVersion: 1 }),
  // v2 (phase 2): buildings, combat and camera focus. Old saves start with none built.
  1: (save) => ({ ...save, saveVersion: 2, buildings: save.buildings ?? {}, combat: save.combat ?? {}, focus: save.focus ?? "forestry" }),
  // v3 (phase 3): embers and research. Everyone starts with none; the current camp counts as run one.
  2: (save) => ({ ...save, saveVersion: 3, prestige: save.prestige ?? {}, research: save.research ?? {} }),
  // v4 (phase 4): relics and trials, empty. New stats are filled in from what the save already shows.
  3: (save) => ({ ...save, saveVersion: 4, relics: save.relics ?? {}, trials: save.trials ?? {} }),
  // v5 (phase 5): the grove. Every glade so far counts as the first one: all gold earned feeds embers,
  // and all embers earned count toward lifetime embers.
  4: (save) => {
    const stats = obj(save.stats);
    const prestige = obj(save.prestige);
    return {
      ...save,
      saveVersion: 5,
      stats: { ...stats, lifetimeEmbers: stats.lifetimeEmbers ?? prestige.embersEarned ?? "0" },
      prestige: { ...prestige, cycleGold: prestige.cycleGold ?? stats.lifetimeGold ?? "0" },
      grove: save.grove ?? {},
    };
  },
  // v6: the homestead. Farm plots, boosts, expeditions and daily tasks all start empty.
  // Levels got slower to earn, so XP moves to the new curve: everyone keeps their level and
  // how far they were into it.
  5: (save) => {
    const from = xpTable(V5_XP_SCALE);
    const to = xpTable(V7_XP_SCALE);
    const skills = Object.fromEntries(
      Object.entries(obj(save.skills)).map(([id, raw]) => {
        const sk = obj(raw);
        const xp = Number(sk.xp);
        return [id, Number.isFinite(xp) && xp >= 0 ? { ...sk, xp: Math.min(config.maxXp, Math.round(rescaleXp(xp, from, to))) } : sk];
      }),
    );
    return { ...save, saveVersion: 6, skills, farm: save.farm ?? {}, buffs: save.buffs ?? [], expeditions: save.expeditions ?? {}, daily: save.daily ?? {} };
  },
  // v7: the late game. XP already earned past 99 becomes mastery, so nobody loses what they put
  // in; great works, elite hunts and commissions start fresh.
  6: (save) => {
    const cap = xpTable(V7_XP_SCALE)[config.maxLevel];
    const mastery: Raw = { ...obj(save.mastery) };
    const skills = Object.fromEntries(
      Object.entries(obj(save.skills)).map(([id, raw]) => {
        const sk = obj(raw);
        const xp = Number(sk.xp);
        if (!Number.isFinite(xp) || xp <= cap) return [id, sk];
        mastery[id] = Math.floor(xp - cap);
        return [id, { ...sk, xp: cap }];
      }),
    );
    return { ...save, saveVersion: 7, skills, mastery, works: save.works ?? {}, hunts: save.hunts ?? {}, commissions: save.commissions ?? {} };
  },
  // v8: levels got slower again. Same move as v6: everyone keeps their level and how far into it
  // they were. Mastery ranks are priced off the XP for 99, so mastery XP scales the same way.
  7: (save) => {
    const from = xpTable(V7_XP_SCALE);
    const to = xpTable(config.xpCurveScale, config.xpLateStretch);
    const skills = Object.fromEntries(
      Object.entries(obj(save.skills)).map(([id, raw]) => {
        const sk = obj(raw);
        const xp = Number(sk.xp);
        return [id, Number.isFinite(xp) && xp >= 0 ? { ...sk, xp: Math.min(config.maxXp, Math.round(rescaleXp(xp, from, to))) } : sk];
      }),
    );
    const k = to[config.maxLevel] / from[config.maxLevel];
    const mastery = Object.fromEntries(Object.entries(obj(save.mastery)).map(([id, v]) => [id, typeof v === "number" ? Math.floor(v * k) : v]));
    return { ...save, saveVersion: 8, skills, mastery };
  },
  // v9 remembers combat finds for collections; anything already in the bag counts
  8: (save) => {
    const drops = new Set(zoneDropIds());
    const found = Object.keys(obj(save.inventory)).filter((id) => drops.has(id));
    return { ...save, saveVersion: 9, found };
  },
  // v10 adds pinned goals, the neighbours' stories and the camp dog
  9: (save) => ({ ...save, saveVersion: 10, pins: save.pins ?? [], regulars: save.regulars ?? {}, dog: save.dog ?? { name: "" } }),
};

const zoneDropIds = () => [...zones.zones, zones.procedural].flatMap((z) => z.drops.map((d) => d.item));

function obj(v: unknown): Raw {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Raw) : {};
}

export interface MigrationResult {
  save: Raw;
  from: number;
  newerThanGame: boolean;
}

export function migrate(raw: unknown): MigrationResult {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new Error("save is not a JSON object");
  let save = raw as Raw;
  const v = Number(save.saveVersion);
  const from = Number.isInteger(v) && v >= 0 ? v : 0;
  if (from > CURRENT_VERSION) return { save, from, newerThanGame: true };
  for (let n = from; n < CURRENT_VERSION; n++) {
    const step = MIGRATIONS[n];
    if (!step) throw new Error(`no migration from save version ${n}`);
    save = step(save);
  }
  return { save, from, newerThanGame: false };
}
