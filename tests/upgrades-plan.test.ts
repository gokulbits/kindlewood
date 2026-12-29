import { describe, expect, it } from "vitest";
import { newGame } from "../src/engine/state";
import { buildingById, buildings } from "../src/engine/content";
import { advance, buildPlan, buildingCost, currentRecipe } from "../src/engine/sim";
import { D } from "../src/engine/num";
import { WORKS } from "../src/engine/works";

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
    expect(buildPlan(s).get("barrow_bone")?.building).toBe("Lookout Post");
  });

  it("asks for barrow bones on the Lookout Post's first build only", () => {
    const w = buildingById.get("watchtower")!;
    expect(buildingCost(w, 0).items.barrow_bone).toBe(3);
    expect(buildingCost(w, 1).items.barrow_bone).toBeUndefined();
    expect(buildingCost(w, 9).items.iron_bar).toBeGreaterThan(buildingCost(w, 0).items.iron_bar);
  });

  it("gives no building a great work's name", () => {
    const plain = (name: string) => name.replace(/^The /, "").toLowerCase();
    const works = WORKS.map((w) => plain(w.name));
    for (const b of buildings) expect(works).not.toContain(plain(b.name));
  });

  it("doesn't turn planks an upgrade needs into crates", () => {
    const s = settled();
    s.gold = D(5000);
    s.skills.joinery.level = 10;
    s.upgrades.bench_apprentice = 5;
    const need = buildPlan(s).get("pine_plank")!.qty;
    s.inventory.pine_plank = D(need - 1);
    expect(currentRecipe(s, "joinery")?.id).not.toBe("pine_crate");
    for (let i = 0; i < 30; i++) advance(s, 1);
    expect(s.inventory.pine_crate?.toNumber() ?? 0).toBe(0);
    expect(s.inventory.pine_plank.toNumber()).toBeGreaterThanOrEqual(need - 1);
  });

  it("asks for whole crafts when an upgrade is a sliver short", () => {
    const s = settled();
    s.gold = D(5000);
    const bars = buildPlan(s).get("copper_bar")!.qty;
    s.inventory.copper_bar = D(bars - 0.01);
    s.inventory.copper_ore = D(1);
    // a bar takes 2 ore, so 1 isn't enough to finish
    expect(buildPlan(s).get("copper_ore")!.qty).toBeGreaterThanOrEqual(2);
  });
});

describe("build plan with shared goods", () => {
  // More Fields wants pine planks, and so does a visitor
  function shared(orderQty: number) {
    const s = settled();
    s.gold = D(5000);
    const forUpgrade = buildPlan(s).get("pine_plank")!.qty;
    s.orders.open = [{ id: 1, who: "Juniper", why: "", item: "pine_plank", qty: orderQty, left: 1e6 }];
    s.orders.refill = 1e6;
    s.inventory.copper_bar = D(1000);
    return { s, forUpgrade };
  }

  it("asks for logs when the planks on hand only cover the upgrade", () => {
    const { s, forUpgrade } = shared(24);
    s.inventory.pine_plank = D(forUpgrade);
    const plan = buildPlan(s);
    expect(plan.get("pine_plank")?.qty).toBe(forUpgrade + 24);
    expect(plan.get("pine_log")?.qty).toBe(48);
    // enough for both: nothing more to fetch
    s.inventory.pine_plank = D(forUpgrade + 24);
    expect(buildPlan(s).has("pine_log")).toBe(false);
  });

  it("counts spare planks once, however many things want them", () => {
    const { s, forUpgrade } = shared(24);
    s.orders.open.push({ id: 2, who: "Odile", why: "", item: "pine_plank", qty: 10, left: 1e6 });
    s.inventory.pine_plank = D(forUpgrade + 4);
    // short by 20 for the first order and 10 for the second
    expect(buildPlan(s).get("pine_log")?.qty).toBe(60);
  });

  it("rounds to whole crafts once, not for each thing that's a sliver short", () => {
    const { s, forUpgrade } = shared(1);
    s.inventory.pine_plank = D(forUpgrade - 0.5);
    // one and a half planks short in all is two crafts
    expect(buildPlan(s).get("pine_log")?.qty).toBe(4);
  });

  it("makes enough for the order while the upgrade's planks sit waiting", () => {
    const { s, forUpgrade } = shared(24);
    s.inventory.pine_plank = D(forUpgrade);
    s.skills.forestry.level = 30;
    s.skills.joinery.level = 10;
    s.upgrades.woodcutter = 5;
    s.upgrades.bench_apprentice = 5;
    for (let i = 0; i < 300; i++) advance(s, 1);
    expect(s.inventory.pine_plank.toNumber()).toBeGreaterThanOrEqual(forUpgrade + 24 - 1e-6);
  });
});
