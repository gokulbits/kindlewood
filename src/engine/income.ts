// What the camp's helpers can turn out and roughly what that earns, so visitors' orders, trips and
// daily tasks stay worth about the same slice of a camp's time at every stage.
import { FUEL, config, recipeFor, skillById, skills } from "./content";
import type { RecipeDef } from "./content";
import type { Mods } from "./modifiers";
import { autoRate, computeMods, craftXpBoost, globalMult, xpMult, yieldMult } from "./modifiers";
import { growSpeed, plotCount } from "./farm";
import type { GameState } from "./state";
import { currentNode, itemPrice, skillUnlocked, unlockedNodes, unlockedRecipes } from "./sim";

/** How many a second the helpers can gather of something; 0 if it isn't open or nobody's hired. */
export function gatherRate(s: GameState, m: Mods, item: string): number {
  for (const sk of skills) {
    if (sk.kind !== "gathering" || !skillUnlocked(s, sk.id)) continue;
    const n = unlockedNodes(s, sk).find((x) => x.item === item);
    if (!n) continue;
    const hands = autoRate(m, sk.id);
    if (hands <= 0) return 0;
    if (sk.station.kind === "field") return (plotCount(m) * (n.yield ?? 6) * yieldMult(m, sk.id) * growSpeed(m)) / (n.grow ?? 60);
    return hands * yieldMult(m, sk.id) * (n.yield ?? 1);
  }
  return 0;
}

/** How many a second the camp can keep making of a recipe, held back by its slowest ingredient. */
export function makeRate(s: GameState, m: Mods, r: RecipeDef, depth = 0): number {
  if (depth > 4 || !skillUnlocked(s, r.skill) || (s.skills[r.skill]?.level ?? 1) < r.level) return 0;
  let crafts = autoRate(m, r.skill) * globalMult(m);
  for (const [inp, q] of Object.entries(r.inputs)) {
    if (inp === FUEL) continue;
    const sub = recipeFor.get(inp);
    crafts = Math.min(crafts, (sub ? makeRate(s, m, sub, depth + 1) : gatherRate(s, m, inp)) / q);
  }
  return crafts * r.output.qty;
}

/** The newest few recipes a skill's helpers can keep making, and how many a second; older ones earn less. */
function steady(s: GameState, m: Mods, skillId: string): { r: RecipeDef; rate: number }[] {
  const out: { r: RecipeDef; rate: number }[] = [];
  if (!skillUnlocked(s, skillId)) return out;
  const open = unlockedRecipes(s, skillId);
  for (let i = open.length - 1; i >= 0 && out.length < 4; i--) {
    const rate = makeRate(s, m, open[i]);
    if (rate > 0) out.push({ r: open[i], rate });
  }
  return out;
}

/** Bonuses without boosts or time of day, so there's no gain in drinking a potion just before claiming something. */
const steadyMods = (s: GameState) => computeMods({ ...s, clockHour: null });

/** Gold a second the helpers' crafting is good for. */
export function campIncome(s: GameState): number {
  const m = steadyMods(s);
  let sum = 0;
  for (const sk of skills) {
    if (sk.kind === "production") sum += Math.max(0, ...steady(s, m, sk.id).map(({ r, rate }) => rate * itemPrice(s, m, r.output.item).toNumber()));
  }
  return sum;
}

/** Crafts a second the helpers get through, all crafting skills together. */
export function campCrafts(s: GameState): number {
  const m = steadyMods(s);
  let sum = 0;
  for (const sk of skills) {
    if (sk.kind === "production") sum += Math.max(0, ...steady(s, m, sk.id).map(({ r, rate }) => rate / r.output.qty));
  }
  return sum;
}

/** XP a second a skill's helpers earn; 0 with nobody hired. */
export function helperXp(s: GameState, skillId: string): number {
  const sk = skillById.get(skillId);
  if (!sk || !skillUnlocked(s, skillId)) return 0;
  const m = steadyMods(s);
  const per = xpMult(m, skillId) * config.autoActionXpFactor;
  if (sk.kind === "production")
    return Math.max(0, ...steady(s, m, skillId).map(({ r, rate }) => (rate / r.output.qty) * r.xp)) * per * craftXpBoost(m);
  const n = currentNode(s, skillId);
  const hands = autoRate(m, skillId);
  if (!n || hands <= 0) return 0;
  if (sk.station.kind === "field") return ((plotCount(m) * (n.yield ?? 6) * growSpeed(m)) / (n.grow ?? 60)) * n.xp * per;
  return hands * n.xp * per;
}
