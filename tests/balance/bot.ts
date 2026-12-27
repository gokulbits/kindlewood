// The bot that plays the game for the balance simulations (see tools/balance.mjs).
import type { GameState } from "../../src/engine/state";
import { buildings, itemById, skills, upgrades } from "../../src/engine/content";
import { buildPlan, advance, advanceBulk, build, buildingCost, buyUpgrade, canBuild, clickCraft, clickGather, itemsInUse, sellItem, skillUnlocked, upgradeCost, upgradeLocked } from "../../src/engine/sim";
import { combatStats, fightOdds, foeOf, visibleZones } from "../../src/engine/combat";
import { computeMods } from "../../src/engine/modifiers";

/** How much of each material the bot keeps on hand; the rest gets sold. */
const KEEP: Record<string, number> = { logs: 300, ore: 300, bars: 60, fish: 150, rare: 40, planks: 30, crops: 200, herbs: 150, meals: 30, potions: 30 };

export function manage(s: GameState): void {
  const m = computeMods(s);
  // buildings that unlock a skill first, then leveled ones when they're cheap relative to gold
  for (const b of buildings) {
    const lv = s.buildings[b.id] ?? 0;
    if (b.maxLevel === 1 && lv === 0) {
        build(s, b.id);
    } else if (lv < b.maxLevel && canBuild(s, b) && s.gold.gte(buildingCost(b, lv).gold.mul(3))) build(s, b.id);
  }
  const plan = buildPlan(s);
  const inUse = itemsInUse(s);
  for (const [id, q] of Object.entries(s.inventory)) {
    const cat = itemById.get(id)?.category;
    if (!cat) continue;
    let keep = KEEP[cat] ?? 0;
    keep = Math.max(keep, plan.get(id)?.qty ?? 0);
    if (cat === "tools" || cat === "gear") keep = inUse.has(id) ? 1 : 0;
    if (q.gt(keep)) sellItem(s, id, true, m, q.sub(keep));
  }
  // cheapest-first upgrades
  for (;;) {
    let best: { id: string; cost: number } | null = null;
    for (const u of upgrades) {
      if (upgradeLocked(s, u)) continue;
      const c = upgradeCost(u, s.upgrades[u.id] ?? 0).toNumber();
      if (!best || c < best.cost) best = { id: u.id, cost: c };
    }
    if (!best || s.gold.lt(best.cost) || !buyUpgrade(s, best.id, 1)) break;
  }
  // fight the toughest zone that's still winnable
  if (skillUnlocked(s, "combat")) {
    const ok = visibleZones(s).filter((z) => {
      const st = combatStats(s, m, z.zone);
      const o = fightOdds(st, foeOf(s, z.zone));
      return z.open && o.canWin && o.damage < st.maxHp * 0.6;
    });
    s.combat.zone = ok.length ? ok[ok.length - 1].zone.id : null;
  }
}

/** An active player for `seconds`: clicks gathering skills in turn, crafts, manages every 10s. */
export function playActive(s: GameState, seconds: number, onSecond?: (t: number) => void): void {
  for (let t = 1; t <= seconds; t++) {
    const gather = skills.filter((k) => k.kind === "gathering" && skillUnlocked(s, k.id));
    const clicks = t < 600 ? 3 : 2;
    for (let i = 0; i < clicks; i++) clickGather(s, gather[(t + i) % gather.length].id);
    if (t % 2 === 0) for (const k of skills) if (k.kind === "production" && skillUnlocked(s, k.id)) clickCraft(s, k.id);
    advance(s, 1);
    s.lastTickAt += 1000;
    if (t % 10 === 0) manage(s);
    onSecond?.(t);
  }
}

/** Idle for `seconds`, checking in every `every` seconds. `onStep` sees the camp after each slice of time. */
export function playIdle(s: GameState, seconds: number, every: number, onStep?: (dt: number) => void): void {
  for (let t = 0; t < seconds; t += every) {
    const stretch = Math.min(every, seconds - t);
    if (onStep) {
      // the same slices advanceBulk uses, so watching doesn't change the result
      const chunk = Math.min(20, Math.max(0.1, stretch / 1500));
      for (let left = stretch; left > 1e-9; left -= chunk) {
        const dt = Math.min(chunk, left);
        advance(s, dt);
        onStep(dt);
      }
    } else advanceBulk(s, stretch);
    // the date moves on, so the day's boon and the week's season change as they do in the game
    s.lastTickAt += stretch * 1000;
    manage(s);
  }
}
