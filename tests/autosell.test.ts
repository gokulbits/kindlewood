import { describe, expect, it } from "vitest";
import { D } from "../src/engine/num";
import { newGame } from "../src/engine/state";
import { advance, clickCraft, craftingMaterials } from "../src/engine/sim";

describe("auto-sell and crafting", () => {
  it("still sells planks before any recipe can use them", () => {
    const s = newGame(0);
    s.inventory.pine_log = D(100);
    s.selection.joinery = "pine_plank";
    clickCraft(s, "joinery");
    advance(s, 0.1);
    expect(s.inventory.pine_plank?.toNumber() ?? 0).toBe(0);
    expect(s.gold.toNumber()).toBeGreaterThan(0);
  });

  it("keeps planks once Pine Crate can use them, so the crate can be made", () => {
    const s = newGame(0);
    s.skills.joinery.level = 10;
    s.inventory.pine_log = D(100);
    s.selection.joinery = "pine_plank";
    for (let i = 0; i < 10; i++) clickCraft(s, "joinery");
    const planks = s.inventory.pine_plank.toNumber();
    expect(planks).toBeGreaterThanOrEqual(3);
    advance(s, 1);
    expect(s.inventory.pine_plank.toNumber()).toBe(planks);
    expect(craftingMaterials(s).get("pine_plank")).toBe("pine_crate");

    s.selection.joinery = "pine_crate";
    const r = clickCraft(s, "joinery");
    expect("error" in r).toBe(false);
    // the crate itself is a finished good, so that one still sells
    advance(s, 0.1);
    expect(s.inventory.pine_crate?.toNumber() ?? 0).toBe(0);
  });
});
