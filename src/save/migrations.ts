/**
 * Save migrations. Each entry upgrades a save from version N to N+1.
 * Add a new entry (and bump CURRENT_VERSION) whenever the save shape changes;
 * never edit an old one, since players may still have saves at that version.
 */
export const CURRENT_VERSION = 5;

type Raw = Record<string, unknown>;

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
};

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
