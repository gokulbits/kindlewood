// What a tap is worth at each station, next to what its helpers do by themselves.
import { describe, expect, it } from "vitest";
import { D } from "../src/engine/num";
import { newGame } from "../src/engine/state";
import type { GameState } from "../src/engine/state";
import { itemById, items, skills } from "../src/engine/content";
import { computeMods, globalMult } from "../src/engine/modifiers";
import { clickCraft, clickGather } from "../src/engine/sim";
import { xpForLevel } from "../src/engine/xp";

/** A camp with every station open at level 50 and plenty of everything to craft with. */
function camp(tapUpgrades: number, embers = 0): GameState {
  const s = newGame(0);
  for (const b of ["quarry", "dock", "farmstead", "forge", "kitchen", "training_yard", "herb_garden", "brewhouse"]) s.buildings[b] = 1;
  for (const k of skills) s.skills[k.id] = { level: 50, xp: xpForLevel(50) };
  for (const u of ["honed_axe", "sturdy_pick", "fine_bait", "sharp_hoe", "gathering_basket", "iron_skillet", "long_ladle"]) s.upgrades[u] = tapUpgrades;
  for (const i of items) if (!itemById.get(i.id)?.ward) s.inventory[i.id] = D(1e12);
  s.prestige.embersEarned = D(embers);
  return s;
}

/** XP from one tap, with the skill's own XP bonuses the same in every camp compared. */
function tap(s: GameState, skill: string): number {
  const before = s.skills[skill].xp;
  const r = skills.find((k) => k.id === skill)!.kind === "production" ? clickCraft(s, skill) : clickGather(s, skill);
  expect(r && !("error" in r), skill).toBeTruthy();
  return s.skills[skill].xp - before;
}

describe("a tap", () => {
  const tapped = skills.filter((k) => k.id !== "combat");

  it("teaches no more for a better tool, at any station", () => {
    for (const k of tapped) expect(tap(camp(100), k.id), k.id).toBeCloseTo(tap(camp(0), k.id), 6);
  });

  it("makes more for a better tool", () => {
    for (const k of ["cooking", "brewing"]) {
      const made = (n: number) => {
        const r = clickCraft(camp(n), k);
        return "error" in r ? 0 : r.crafts;
      };
      expect(made(100), k).toBeGreaterThanOrEqual(made(0) + 99);
    }
  });

  it("teaches as much from a big batch as embers make it, not more", () => {
    const s = camp(20, 1e6);
    const m = computeMods(s);
    expect(globalMult(m)).toBeGreaterThan(1000);
    const r = clickCraft(s, "cooking");
    if ("error" in r) throw new Error(r.error);
    expect(r.crafts).toBeGreaterThan(20_000);
    // one craft's XP, times the skill's own XP bonus
    expect(r.xp / r.recipe.xp).toBeLessThan(20);
  });
});
