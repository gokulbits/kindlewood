// Great works: big landmarks raised in stages around the camp. Each opens once its skill reaches
// 60, and every stage asks for a large haul of late goods, gold and elite trophies. Goods can be
// handed over a bit at a time. Finished stages stand for good: rekindling and replanting keep them.
import { itemById } from "./content";
import type { Effect } from "./content";
import { D } from "./num";
import type { GameState } from "./state";
import { events } from "./sim";

export interface WorkStage {
  name: string;
  gold: number;
  items: Record<string, number>;
  trophies: number;
  effects: Effect[];
  /** plain words for what it does */
  gives: string;
}

export interface WorkDef {
  id: string;
  name: string;
  desc: string;
  /** opens once this skill reaches `level` in any camp */
  skill: string;
  level: number;
  /** where it stands on the map */
  x: number;
  y: number;
  stages: WorkStage[];
}

export const WORKS: WorkDef[] = [
  {
    id: "lighthouse", name: "The Lighthouse", skill: "fishing", level: 60, x: 870, y: 950,
    desc: "A stone tower by the pond whose lamp brings the fish up and guides crews home.",
    stages: [
      { name: "Stone footing", gold: 2e6, items: { emberite_bar: 400, frostpine_plank: 300 }, trophies: 1,
        effects: [{ type: "yieldMult", skill: "fishing", add: 0.25 }], gives: "+25% Fishing yield" },
      { name: "The tower", gold: 2e7, items: { starmetal_bar: 400, starwood_plank: 400, glowfin: 600 }, trophies: 2,
        effects: [{ type: "expeditionSlots", add: 1 }], gives: "+1 expedition crew" },
      { name: "The lamp", gold: 2e8, items: { aether_bar: 300, star_harp: 60, stormray: 800 }, trophies: 3,
        effects: [{ type: "yieldMult", skill: "fishing", add: 0.5 }, { type: "globalMult", add: 0.05 }], gives: "+50% Fishing yield, +5% to everything" },
    ],
  },
  {
    id: "greenhouse", name: "The Glasshouse", skill: "farming", level: 60, x: 30, y: 900,
    desc: "Glass frames over warm beds, so crops and herbs grow through any season.",
    stages: [
      { name: "Glass frames", gold: 2e6, items: { glimmer_bar: 500, frostpine_plank: 300 }, trophies: 1,
        effects: [{ type: "farmPlots", add: 1 }], gives: "+1 farm plot" },
      { name: "Warm beds", gold: 2e7, items: { frostmelon: 800, glowshroom: 600, starmetal_bar: 300 }, trophies: 2,
        effects: [{ type: "yieldMult", skill: "farming", add: 0.3 }, { type: "yieldMult", skill: "herbalism", add: 0.3 }], gives: "+30% Farming and Herbalism yield" },
      { name: "Winter garden", gold: 2e8, items: { starbean: 800, starbloom: 800, heartwood_plank: 300 }, trophies: 3,
        effects: [{ type: "farmPlots", add: 1 }, { type: "xpMult", add: 0.1 }], gives: "+1 farm plot, +10% XP" },
    ],
  },
  {
    id: "watchtower", name: "The Watchtower", skill: "combat", level: 60, x: 880, y: -110,
    desc: "A lookout over the wilds with a signal fire. Your fighter trains under it.",
    stages: [
      { name: "Timber frame", gold: 2e6, items: { emberwood_plank: 600, emberite_bar: 300 }, trophies: 1,
        effects: [{ type: "attackMult", add: 0.15 }], gives: "+15% attack" },
      { name: "The lookout", gold: 2e7, items: { starwood_plank: 400, starmetal_bar: 400, frost_feast: 300 }, trophies: 2,
        effects: [{ type: "dropMult", add: 0.25 }, { type: "defenseAdd", add: 20 }], gives: "+25% rare drops, +20 defense" },
      { name: "Signal fire", gold: 2e8, items: { heartwood_plank: 300, aether_bar: 300, star_elixir: 200 }, trophies: 3,
        effects: [{ type: "attackMult", add: 0.25 }, { type: "maxHpAdd", add: 500 }], gives: "+25% attack, +500 max HP" },
    ],
  },
  {
    id: "hall", name: "The Great Hall", skill: "joinery", level: 60, x: 1170, y: 880,
    desc: "A carved longhouse where the camp's crafters work and feast together.",
    stages: [
      { name: "Longhouse floor", gold: 2e6, items: { frostpine_plank: 600, ember_lantern: 200 }, trophies: 1,
        effects: [{ type: "qualityMult", add: 0.15 }], gives: "+15% quality on everything crafted" },
      { name: "Carved beams", gold: 2e7, items: { starwood_plank: 500, star_harp: 40, glow_draught: 300 }, trophies: 2,
        effects: [{ type: "autoRateMult", add: 0.2 }], gives: "+20% helper speed" },
      { name: "The hearth hall", gold: 2e8, items: { heartwood_plank: 300, aether_bar: 200, heartroot_banquet: 100 }, trophies: 3,
        effects: [{ type: "sellMult", add: 0.25 }, { type: "globalMult", add: 0.05 }], gives: "+25% sell price, +5% to everything" },
    ],
  },
];
export const workById = new Map(WORKS.map((w) => [w.id, w]));

export interface WorkProgress {
  /** stages finished */
  stage: number;
  /** goods handed over toward the current stage */
  given: Record<string, number>;
}

/** workId -> progress; a work is listed once it has opened */
export type WorksState = Record<string, WorkProgress>;

export const workStage = (w: WorkDef, p: WorkProgress | undefined): WorkStage | undefined => w.stages[p?.stage ?? 0];
export const workDone = (w: WorkDef, p: WorkProgress | undefined) => (p?.stage ?? 0) >= w.stages.length;

/** Open works whose skill has reached the mark; once open, a work stays open. */
export function discoverWorks(s: GameState): void {
  for (const w of WORKS)
    if (!s.works[w.id] && (s.skills[w.skill]?.level ?? 1) >= w.level) {
      s.works[w.id] = { stage: 0, given: {} };
      events.push({ type: "workOpen", id: w.id });
    }
}

export function worksEffects(s: GameState): Effect[] {
  const out: Effect[] = [];
  for (const w of WORKS) {
    const p = s.works[w.id];
    if (!p) continue;
    for (let i = 0; i < Math.min(p.stage, w.stages.length); i++) out.push(...w.stages[i].effects);
  }
  return out;
}

/** What's still owed on the current stage, item by item. */
export function workRemaining(w: WorkDef, p: WorkProgress): Map<string, number> {
  const out = new Map<string, number>();
  const st = workStage(w, p);
  if (!st) return out;
  for (const [id, qty] of Object.entries(st.items)) {
    const left = qty - (p.given[id] ?? 0);
    if (left > 0) out.set(id, left);
  }
  return out;
}

/** Hand over whatever's on hand toward the current stage. Returns how many goods moved. */
export function contribute(s: GameState, id: string): number {
  const w = workById.get(id);
  const p = s.works[id];
  if (!w || !p || workDone(w, p)) return 0;
  let moved = 0;
  for (const [item, left] of workRemaining(w, p)) {
    const have = Math.floor(s.inventory[item]?.toNumber() ?? 0);
    const n = Math.min(have, left);
    if (n <= 0) continue;
    s.inventory[item] = s.inventory[item].sub(n);
    p.given[item] = (p.given[item] ?? 0) + n;
    moved += n;
  }
  return moved;
}

export function canRaise(s: GameState, id: string): string | null {
  const w = workById.get(id);
  const p = s.works[id];
  if (!w || !p) return "Not open yet.";
  const st = workStage(w, p);
  if (!st) return "Already finished.";
  if (workRemaining(w, p).size) return "Hand over all the goods first.";
  if (s.gold.lt(st.gold)) return "Not enough gold.";
  if (s.hunts.trophies < st.trophies) return `Needs ${st.trophies} elite troph${st.trophies === 1 ? "y" : "ies"}.`;
  return null;
}

/** Pay the gold and trophies and finish the stage. */
export function raiseStage(s: GameState, id: string): boolean {
  if (canRaise(s, id)) return false;
  const w = workById.get(id)!;
  const p = s.works[id];
  const st = workStage(w, p)!;
  s.gold = s.gold.sub(D(st.gold));
  s.hunts.trophies -= st.trophies;
  p.stage++;
  p.given = {};
  events.push({ type: "workRaised", id, stage: p.stage });
  return true;
}

/** Goods the open works still want, so auto-sell holds them back. */
export function workNeeds(s: GameState): Map<string, number> {
  const need = new Map<string, number>();
  for (const w of WORKS) {
    const p = s.works[w.id];
    if (!p) continue;
    for (const [id, n] of workRemaining(w, p)) need.set(id, (need.get(id) ?? 0) + n);
  }
  return need;
}

/** For content checks: every item a stage asks for must exist. */
export function workItemErrors(): string[] {
  const errs: string[] = [];
  for (const w of WORKS) for (const st of w.stages) for (const id of Object.keys(st.items)) if (!itemById.has(id)) errs.push(`${w.id}: unknown item ${id}`);
  return errs;
}
