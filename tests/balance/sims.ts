// The three balance simulations. Each plays a fresh camp with the bot and returns plain data,
// so report.ts can check it against targets.json. Run them with `npm run balance`.
import { FUEL, itemById, perks, skills } from "../../src/engine/content";
import { checkAchievements } from "../../src/engine/achievements";
import { buyPerk, pendingSeeds, perkCost } from "../../src/engine/grove";
import { buyResearch, openResearch, pendingEmbers, rekindle, replant, researchCost } from "../../src/engine/prestige";
import { fuelOnHand, skillUnlocked, unlockedRecipes } from "../../src/engine/sim";
import { newGame } from "../../src/engine/state";
import type { GameState } from "../../src/engine/state";
import { MAX_LEVEL, xpForLevel } from "../../src/engine/xp";
import { playActive, playIdle } from "./bot";

export type Levels = Record<string, number>;

export interface Mark {
  hour: number;
  levels: Levels;
  lifetimeGold: number;
}

/** What a crafting skill did over a stretch of the curve. */
export interface Craft {
  from: number;
  to: number;
  skill: string;
  /** share of the time it made nothing */
  idle: number;
  /** what it was short of while idle, and for what share of that time */
  short: Record<string, number>;
}

export interface Curve {
  marks: Mark[];
  crafts: Craft[];
  /** day each skill first reached 99 */
  day99: Record<string, number>;
  /** the same, guessed from XP so far for a skill that never got there */
  day99Guess: Record<string, number>;
}
export interface Rekindles {
  /** hours into the game */
  at: number[];
  embers: number;
}
export interface Replants {
  /** days into the game */
  at: number[];
  seeds: number;
}

const levels = (s: GameState): Levels => Object.fromEntries(skills.map((k) => [k.id, s.skills[k.id].level]));
const mark = (s: GameState, hour: number): Mark => ({ hour, levels: levels(s), lifetimeGold: s.stats.lifetimeGold.toNumber() });

/** Watches the crafters and notes what each idle one is waiting for. */
function watcher(s: GameState) {
  const seen = new Map<string, { time: number; idle: number; short: Record<string, number> }>();
  const crafters = skills.filter((k) => k.kind === "production");
  const xpOf = (id: string) => s.skills[id].xp + (s.mastery[id] ?? 0);
  const before = new Map(crafters.map((k) => [k.id, xpOf(k.id)]));
  return {
    step(dt: number): void {
      for (const sk of crafters) {
        if (!skillUnlocked(s, sk.id)) continue;
        const x = seen.get(sk.id) ?? { time: 0, idle: 0, short: {} };
        seen.set(sk.id, x);
        x.time += dt;
        // judged by what got made: a quick crafter uses up each delivery and only looks idle afterwards
        const xp = xpOf(sk.id);
        const worked = xp > before.get(sk.id)!;
        before.set(sk.id, xp);
        if (worked) continue;
        x.idle += dt;
        // the best thing it could be making, and which ingredients are missing
        const r = unlockedRecipes(s, sk.id).filter((q) => !itemById.get(q.output.item)?.ward).at(-1);
        for (const [item, q] of Object.entries(r?.inputs ?? {})) {
          const have = item === FUEL ? fuelOnHand(s) : s.inventory[item];
          if (!have || have.lt(q)) x.short[item] = (x.short[item] ?? 0) + dt;
        }
      }
    },
    take(from: number, to: number): Craft[] {
      const out = [...seen].map(([skill, x]) => ({
        from,
        to,
        skill,
        idle: x.idle / x.time,
        short: Object.fromEntries(Object.entries(x.short).map(([k, v]) => [k, v / x.idle])),
      }));
      seen.clear();
      return out;
    },
  };
}

/** One camp that never rekindles: an active first hour, half-hourly check-ins for a day, then every 8 hours. */
export function curveSim(days: number): Curve {
  const s = newGame(0);
  const out: Curve = { marks: [], crafts: [], day99: {}, day99Guess: {} };
  playActive(s, 3600, (t) => {
    if ([600, 1800, 3600].includes(t)) out.marks.push(mark(s, t / 3600));
  });
  const w = watcher(s);
  let h = 1;
  const end = days * 24;
  for (const target of [...new Set([4, 8, 24, 48, 96, 168, 336, 720, 1080, end])].filter((x) => x <= end).sort((a, b) => a - b)) {
    const from = h;
    while (h < target) {
      const step = h < 24 ? 0.5 : 8;
      playIdle(s, step * 3600, step * 3600, w.step);
      h += step;
      for (const k of skills) if (s.skills[k.id].level >= MAX_LEVEL) out.day99[k.id] ??= h / 24;
    }
    out.marks.push(mark(s, h));
    out.crafts.push(...w.take(from, h));
  }
  // XP piles up at roughly time^2 late on, which is close enough to aim the tuner
  for (const k of skills) out.day99Guess[k.id] = out.day99[k.id] ?? days / Math.sqrt(s.skills[k.id].xp / xpForLevel(MAX_LEVEL));
  return out;
}

const spendEmbers = (s: GameState) => {
  for (;;) {
    const cost = (id: string, r: Parameters<typeof researchCost>[0]) => researchCost(r, s.research[id] ?? 0, s);
    const next = openResearch(s).sort((a, b) => cost(a.id, a).cmp(cost(b.id, b)))[0];
    if (!next || !buyResearch(s, next.id)) return;
  }
};

const spendSeeds = (s: GameState) => {
  for (;;) {
    const next = perks
      .filter((p) => (s.grove.perks[p.id] ?? 0) < p.maxLevel)
      .sort((a, b) => perkCost(a, s.grove.perks[a.id] ?? 0).cmp(perkCost(b, s.grove.perks[b.id] ?? 0)))[0];
    if (!next || !buyPerk(s, next.id)) return;
  }
};

/** Rekindles once it would add half again to the embers earned. */
const wantsRekindle = (s: GameState) => pendingEmbers(s).gte(Math.max(1, s.prestige.embersEarned.toNumber() * 0.5));

/** Half-hourly check-ins, rekindling when it's worth it. */
export function rekindleSim(days: number): Rekindles {
  const s = newGame(0);
  const at: number[] = [];
  let now = 0;
  const look = () => {
    if (!wantsRekindle(s)) return;
    at.push(now / 3600);
    rekindle(s, now);
    spendEmbers(s);
    // a fresh camp needs a few minutes of tapping to get going
    playActive(s, 600);
    now += 600;
  };
  playActive(s, 3600);
  now = 3600;
  look();
  while (now < days * 86400) {
    playIdle(s, 1800, 1800);
    now += 1800;
    spendEmbers(s);
    look();
  }
  return { at, embers: s.prestige.embersEarned.toNumber() };
}

/** The same player, also replanting once that would at least double their heartseeds. */
export function replantSim(days: number): Replants {
  const s = newGame(0);
  const at: number[] = [];
  let now = 0;
  const spend = () => {
    spendEmbers(s);
    spendSeeds(s);
  };
  const restart = () => {
    spend();
    playActive(s, 600);
    now += 600;
  };
  const look = () => {
    checkAchievements(s, now * 1000);
    if (pendingSeeds(s).gte(Math.max(1, s.grove.seedsEarned.toNumber()))) {
      at.push(now / 86400);
      replant(s, now);
      restart();
    } else if (wantsRekindle(s)) {
      rekindle(s, now);
      restart();
    }
  };
  playActive(s, 3600);
  now = 3600;
  look();
  while (now < days * 86400) {
    playIdle(s, 1800, 1800);
    now += 1800;
    spend();
    look();
  }
  return { at, seeds: s.grove.seedsEarned.toNumber() };
}
