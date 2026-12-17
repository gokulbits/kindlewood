import { describe, expect, it } from "vitest";
import { newGame } from "../src/engine/state";
import { buildingById, buildings } from "../src/engine/content";
import { buildPlan, buildingCost } from "../src/engine/sim";
import { D } from "../src/engine/num";

// a camp with every one-off building up, so the plan moves on to upgrades
function settled() {
  const s = newGame(0);
  for (const b of buildings) s.buildings[b.id] = 1;
  return s;
}

describe("build plan upgrades", () => {
  it("waits for the gold before aiming at an upgrade", () => {
    const s = settled();
    s.gold = D(0);
    expect(buildPlan(s).size).toBe(0);
  });

  it("aims at the cheapest upgrade there's gold for", () => {
    const s = settled();
    s.gold = D(5000);
    const plan = buildPlan(s);
    // More Fields level 2 is the cheapest at 4.5K
    expect(plan.get("pine_plank")?.building).toBe("More Fields");
    expect(plan.has("copper_bar")).toBe(true);
  });

  it("skips an upgrade that's short on a drop", () => {
    const s = settled();
    s.buildings.watchtower = 0;
    for (const b of buildings) if (b.maxLevel > 1 && b.id !== "watchtower") s.buildings[b.id] = b.maxLevel;
    s.gold = D(1e9);
    expect(buildPlan(s).has("barrow_bone")).toBe(false);
    s.inventory.barrow_bone = D(100);
    expect(buildPlan(s).get("barrow_bone")?.building).toBe("Watchtower");
  });

  it("asks for barrow bones on the watchtower's first build only", () => {
    const w = buildingById.get("watchtower")!;
    expect(buildingCost(w, 0).items.barrow_bone).toBe(3);
    expect(buildingCost(w, 1).items.barrow_bone).toBeUndefined();
    expect(buildingCost(w, 9).items.iron_bar).toBeGreaterThan(buildingCost(w, 0).items.iron_bar);
  });
});
