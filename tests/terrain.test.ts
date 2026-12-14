import { describe, expect, it } from "vitest";
import { D } from "../src/engine/num";
import { newGame } from "../src/engine/state";
import type { GameState } from "../src/engine/state";
import { handmadeZoneCount, hazards, recipes, zoneAt } from "../src/engine/content";
import { advanceCombat, combatStats, fightOdds, foodHealAvailable } from "../src/engine/combat";
import { computeMods } from "../src/engine/modifiers";
import { currentRecipe, itemsInUse } from "../src/engine/sim";

function fighter(level = 40): GameState {
  const s = newGame(0);
  s.buildings.training_yard = 1;
  s.skills.combat = { level, xp: 0 };
  for (let i = 0; i < handmadeZoneCount; i++) s.combat.zoneKills[zoneAt(i)!.id] = 25;
  return s;
}

describe("terrain hazards", () => {
  it("every zone has one, Deepwild included", () => {
    for (let i = 0; i < handmadeZoneCount + 3; i++) expect(hazards.has(zoneAt(i)!.hazard!)).toBe(true);
    expect(zoneAt(handmadeZoneCount + 5)!.hazard).toBe("tangle");
  });

  it("each counter needs the previous zone's rare drop, except the first", () => {
    for (let i = 1; i < handmadeZoneCount; i++) {
      const h = hazards.get(zoneAt(i)!.hazard!)!;
      const r = recipes.find((x) => x.output.item === h.counter)!;
      const rare = zoneAt(i - 1)!.drops[0].item;
      expect(r.inputs[rare], `${h.counter} uses ${rare}`).toBeGreaterThan(0);
    }
  });

  it("hurts the fighter until the counter is owned", () => {
    const s = fighter();
    const m = computeMods(s);
    const base = combatStats(s, m);
    for (let i = 0; i < handmadeZoneCount; i++) {
      const zone = zoneAt(i)!;
      const h = hazards.get(zone.hazard!)!;
      delete s.inventory[h.counter];
      const bare = combatStats(s, m, zone);
      expect(bare.warded).toBe(false);
      if (h.attack) expect(bare.attack).toBeCloseTo(base.attack * (1 + h.attack));
      if (h.defense) expect(bare.defense).toBeCloseTo(base.defense * (1 + h.defense));
      if (h.maxHp) expect(bare.maxHp).toBeCloseTo(base.maxHp * (1 + h.maxHp));
      if (h.regen) expect(bare.regen).toBeCloseTo(base.regen * (1 + h.regen));
      if (h.hurt) expect(fightOdds(bare, zone).damage).toBeGreaterThan(fightOdds(base, zone).damage);
      if (h.food) expect(bare.food).toBeLessThan(1);
      s.inventory[h.counter] = D(1);
      const covered = combatStats(s, m, zone);
      expect(covered.warded).toBe(true);
      expect(fightOdds(covered, zone)).toEqual(fightOdds(base, zone));
    }
  });

  it("gloom halves food healing", () => {
    const s = fighter();
    s.inventory.sunfish = D(100);
    const m = computeMods(s);
    const spire = zoneAt(5)!;
    const st = combatStats(s, m, spire);
    expect(foodHealAvailable(s, m, st.food)).toBeCloseTo(foodHealAvailable(s, m) / 2);
  });

  it("an unprotected fighter wins fewer fights", () => {
    const run = (ward: boolean) => {
      const s = fighter(45);
      s.combat.zone = zoneAt(3)!.id; // biting cold: -25% attack
      if (ward) s.inventory.fur_gloves = D(1);
      s.inventory.sunfish = D(1e6);
      advanceCombat(s, 600, computeMods(s));
      return s.combat.zoneKills[zoneAt(3)!.id] - 25;
    };
    const cold = run(false);
    const warm = run(true);
    expect(cold).toBeGreaterThan(0);
    expect(warm).toBeGreaterThan(cold * 1.2);
  });

  it("auto makes a missing counter once, and keeps it", () => {
    const s = fighter();
    s.buildings.forge = 1;
    s.skills.smithing = { level: 5, xp: 0 };
    s.inventory.copper_bar = D(50);
    s.inventory.pine_plank = D(5);
    s.inventory.coal = D(50);
    expect(currentRecipe(s, "smithing")?.id).toBe("thornproof_boots");
    s.inventory.thornproof_boots = D(1);
    expect(currentRecipe(s, "smithing")?.id).not.toBe("thornproof_boots");
    expect(itemsInUse(s).has("thornproof_boots")).toBe(true);
  });
});
