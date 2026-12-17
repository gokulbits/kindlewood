import { describe, expect, it } from "vitest";
import { newGame } from "../src/engine/state";
import { buildings } from "../src/engine/content";
import { currentNode } from "../src/engine/sim";
import { D } from "../src/engine/num";

// every one-off building up and no gold, so nothing in the build plan steers the pick
function lateCamp() {
  const s = newGame(0);
  for (const b of buildings) s.buildings[b.id] = 1;
  s.gold = D(0);
  s.skills.forestry.level = 85;
  s.skills.joinery.level = 99;
  s.selection.forestry = "auto";
  s.selection.joinery = "auto";
  return s;
}

describe("auto gathering pick", () => {
  it("stays on the best tree when old plank recipes run low", () => {
    const s = lateCamp();
    // the forge burned the cheap logs as fuel; joinery is busy on heartwood
    s.inventory.oak_log = D(3);
    s.inventory.birch_log = D(0);
    s.inventory.heartwood_log = D(400);
    expect(currentNode(s, "forestry")?.id).toBe("heartwood");
  });

  it("tops up what the crafters are actually making", () => {
    const s = lateCamp();
    s.selection.joinery = "oak_plank";
    s.inventory.oak_log = D(3);
    s.inventory.heartwood_log = D(400);
    expect(currentNode(s, "forestry")?.id).toBe("oak");
  });

  it("looks through a recipe chain to the raw goods", () => {
    const s = lateCamp();
    // making starwood planks for a harp still needs starwood logs
    s.selection.joinery = "star_harp";
    s.inventory.starwood_log = D(5);
    s.inventory.frostpine_log = D(400);
    s.inventory.heartwood_log = D(400);
    expect(currentNode(s, "forestry")?.id).toBe("starwood");
  });
});
