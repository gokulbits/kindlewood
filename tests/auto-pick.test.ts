import { describe, expect, it } from "vitest";
import { newGame } from "../src/engine/state";
import { buildings, wards } from "../src/engine/content";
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

  it("keeps feeding the best bars the smith can make when mining gets a tier ahead", () => {
    const s = lateCamp();
    s.selection.mining = "auto";
    s.selection.smithing = "auto";
    s.skills.mining.level = 94;
    s.skills.smithing.level = 92;
    s.stats.bestZone = 20;
    for (const id of [...wards.map((w) => w.id), "aether_sword", "aether_mail"]) s.inventory[id] = D(1);
    // out of good ore and down to scraps, with plenty of the new ore nobody can smelt yet
    s.inventory.copper_ore = D(12);
    s.inventory.coal = D(500);
    s.inventory.deep_mining_2 = D(0);
    s.inventory.deep_mining_3 = D(900);
    expect(currentNode(s, "mining")?.id).toBe("deep_mining_2");
  });

  it("counts what's already growing, so one crop doesn't crowd out another", () => {
    const s = lateCamp();
    s.skills.farming.level = 75;
    s.selection.farming = "auto";
    // the kitchen wants starbeans and the brewery emberpeppers, and both have just run out
    s.selection.cooking = "starlit_platter";
    s.skills.cooking.level = 75;
    s.selection.brewing = "glow_draught";
    s.skills.brewing.level = 60;
    s.inventory.starbean = D(0);
    s.inventory.emberpepper = D(0);
    const field = (crop: string) => (s.farm.plots = Array.from({ length: 12 }, () => ({ crop, grown: 0.9 })));
    field("starbean");
    expect(currentNode(s, "farming")?.id).toBe("emberpepper");
    field("emberpepper");
    expect(currentNode(s, "farming")?.id).toBe("starbean");
  });
});
