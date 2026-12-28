import { describe, expect, it } from "vitest";
import { FUEL, buildings, itemById, recipeFor, recipes, skillById, skills, wards } from "../src/engine/content";
import { plotCount } from "../src/engine/farm";
import { clickPower, computeMods, yieldMult } from "../src/engine/modifiers";
import { D } from "../src/engine/num";
import { addItem, advance, buildPlan, clickGather, currentNode, currentRecipe } from "../src/engine/sim";
import { newGame } from "../src/engine/state";
import type { GameState } from "../src/engine/state";
import { WORKS } from "../src/engine/works";
import { xpForLevel } from "../src/engine/xp";

const value = (id: string) => itemById.get(id)!.value;

/** Every one-off building up, all skills at `level`, everything on auto and nobody at the door. */
function camp(level: number): GameState {
  const s = newGame(0);
  for (const b of buildings) if (b.maxLevel === 1) s.buildings[b.id] = 1;
  for (const k of skills) {
    s.skills[k.id] = { level, xp: xpForLevel(level) };
    s.selection[k.id] = "auto";
  }
  s.orders.refill = 1e9;
  return s;
}

describe("gathering tiers", () => {
  it("each one brings in more gold and more XP than the one before", () => {
    for (const sk of skills.filter((k) => k.kind === "gathering")) {
      let gold = 0;
      let xp = 0;
      for (const n of [...sk.nodes!].sort((a, b) => a.level - b.level)) {
        // crops are judged by the second of growing, the rest by the swing
        const per = (n.yield ?? 1) / (n.grow ?? 1);
        const g = per * (value(n.item) + (n.byproduct ? n.byproduct.qty * value(n.byproduct.item) : 0));
        const x = n.grow ? per * n.xp : n.xp;
        expect(g, `${n.id} gold`).toBeGreaterThan(gold);
        expect(x, `${n.id} XP`).toBeGreaterThan(xp);
        [gold, xp] = [g, x];
      }
    }
  });

  it("auto miners leave coal alone, since it comes up with the ore", () => {
    const s = camp(17);
    s.inventory.iron_ore = D(500);
    s.inventory.copper_ore = D(500);
    expect(currentNode(s, "mining")?.id).toBe("iron");
    s.selection.mining = "coal";
    expect(currentNode(s, "mining")?.id).toBe("coal");
  });
});

describe("recipes", () => {
  it("meals and potions all sell for a fair margin over their ingredients", () => {
    for (const r of recipes) {
      if (r.skill !== "cooking" && r.skill !== "brewing") continue;
      const cost = Object.entries(r.inputs).reduce((a, [k, q]) => a + value(k) * q, 0);
      // the first tonic is worth a few coins either way
      if (cost < 5) continue;
      const margin = (value(r.output.item) * r.output.qty) / cost;
      expect(margin, r.id).toBeGreaterThan(1.25);
      expect(margin, r.id).toBeLessThan(2);
    }
  });

  it("nothing sells for less than what went into it", () => {
    for (const r of recipes) {
      const cost = Object.entries(r.inputs).reduce((a, [k, q]) => a + (k === FUEL ? 0 : value(k) * q), 0);
      expect(value(r.output.item) * r.output.qty, r.id).toBeGreaterThan(cost);
    }
  });
});

describe("counter gear", () => {
  it("opens soon after its zone does, from goods the camp can already make", () => {
    // the camp reaches about this crafting level by the time each of the late zones has been open a few hours
    const by: Record<string, number> = { star_glass_charm: 40, warding_talisman: 45, wildwalker_boots: 58 };
    for (const [id, level] of Object.entries(by)) expect(recipeFor.get(id)!.level, id).toBeLessThanOrEqual(level);
    for (const w of wards) {
      const r = recipeFor.get(w.id)!;
      for (const k of Object.keys(r.inputs)) if (recipeFor.has(k)) expect(recipeFor.get(k)!.level, `${w.id} needs ${k}`).toBeLessThanOrEqual(r.level);
    }
  });
});

describe("tapping the field", () => {
  const tapped = (skill: string, node: string) => {
    const s = camp(50);
    s.upgrades.sharp_hoe = 25;
    s.upgrades.gathering_basket = 25;
    s.upgrades.farmhand = 5;
    s.selection[skill] = node;
    const before = s.skills[skill].xp;
    for (let i = 0; i < 600; i++) {
      if (i % 2 === 0) clickGather(s, skill);
      advance(s, 0.1);
    }
    return s.skills[skill].xp - before;
  };

  it("earns about what tapping herbs does, however sharp the hoe", () => {
    const farm = tapped("farming", "emberpepper");
    const herbs = tapped("herbalism", "frostcap");
    expect(farm).toBeGreaterThan(herbs * 0.5);
    expect(farm).toBeLessThan(herbs * 5);
  });

  it("brings in crops like picking herbs does, and more with every hoe", () => {
    const crops = (hoes: number) => {
      const run = (taps: boolean) => {
        const s = camp(50);
        s.upgrades.sharp_hoe = hoes;
        s.upgrades.farmhand = 5;
        s.selection.farming = "emberpepper";
        for (let i = 0; i < 300; i++) {
          if (taps && i % 4 === 0) clickGather(s, "farming");
          advance(s, 0.1);
        }
        return s.inventory.emberpepper?.toNumber() ?? 0;
      };
      const s = camp(50);
      s.upgrades.sharp_hoe = hoes;
      const m = computeMods(s);
      return (run(true) - run(false)) / 75 / (clickPower(m, "farming") * yieldMult(m, "farming"));
    };
    // about one crop per click power for each tap, with no point where a sharper hoe stops counting
    for (const hoes of [5, 60, 150]) {
      expect(crops(hoes), `${hoes} hoes`).toBeGreaterThan(0.7);
      expect(crops(hoes), `${hoes} hoes`).toBeLessThan(1.3);
    }
  });

  it("still pays in full for crops that ripened on their own", () => {
    const s = camp(1);
    clickGather(s, "farming");
    const mods = computeMods(s);
    const plots = plotCount(mods);
    advance(s, 3600);
    const xp = clickGather(s, "farming")!.xp;
    const wheat = skillById.get("farming")!.nodes![0];
    // one tap's worth of the growth was the player's
    expect(xp).toBeGreaterThan(plots * wheat.yield! * wheat.xp * (1 - 0.04 * clickPower(mods, "farming")) * 0.95);
  });

  it("has room for every plot the Fields and the Glasshouse promise", () => {
    const plotsFrom = (fx: { type: string; add: number }[]) => fx.filter((e) => e.type === "farmPlots").reduce((a, e) => a + e.add, 0);
    const s = camp(60);
    s.buildings.fields = buildings.find((b) => b.id === "fields")!.maxLevel;
    const m = computeMods(s);
    const fields = plotCount(m);
    const glass = WORKS.flatMap((w) => w.stages).flatMap((x) => x.effects);
    for (const e of glass) if (e.type === "farmPlots") m.add(e);
    expect(plotCount(m) - fields).toBe(plotsFrom(glass));
  });
});

describe("auto smithing and rare drops", () => {
  function smith(): GameState {
    const s = camp(75);
    for (const w of wards) s.inventory[w.id] = D(1);
    s.stats.bestZone = 6;
    for (const id of ["starmetal_bar", "emberite_bar", "starwood_plank", "emberwood_plank", "coal"]) s.inventory[id] = D(5000);
    s.inventory.silver_sword = D(1);
    s.inventory.frost_shard = D(40);
    s.inventory.star_dust = D(40);
    s.upgrades.forge_hand = 5;
    return s;
  }

  it("makes the better sword and mail once each, and keeps the other drops", () => {
    const s = smith();
    for (let i = 0; i < 60; i++) advance(s, 20);
    expect(s.inventory.starmetal_sword.toNumber()).toBe(1);
    expect(s.inventory.starmetal_mail.toNumber()).toBe(1);
    expect(s.inventory.frost_shard.toNumber()).toBe(39);
    expect(s.inventory.star_dust.toNumber()).toBe(38);
  });

  it("keeps making Deepwild bars and planks, which take ore and logs rather than drops", () => {
    const s = camp(99);
    for (const id of [...wards.map((w) => w.id), "aether_sword", "aether_mail"]) s.inventory[id] = D(1);
    for (const id of ["deep_mining_1", "deep_forestry_1", "coal", "deep_smithing_1", "deep_joinery_1"]) s.inventory[id] = D(5000);
    s.stats.bestZone = 7;
    expect(currentRecipe(s, "smithing")?.id).toBe("deep_smithing_1");
    expect(currentRecipe(s, "joinery")?.id).toBe("deep_joinery_1");
  });

  it("leaves drops for counter gear that's still missing, even before its recipe opens", () => {
    const s = smith();
    // the talisman takes star dust, and so does starmetal mail
    s.inventory.warding_talisman = D(0);
    s.skills.joinery = { level: 40, xp: xpForLevel(40) };
    s.inventory.star_dust = D(2);
    expect(buildPlan(s).has("starmetal_mail")).toBe(false);
    s.inventory.star_dust = D(3);
    expect(buildPlan(s).has("starmetal_mail")).toBe(true);
  });

  it("makes a missing counter before a better sword", () => {
    const s = smith();
    s.inventory.star_glass_charm = D(0);
    s.inventory.cobalt_bar = D(10);
    expect(currentRecipe(s, "smithing")?.id).toBe("star_glass_charm");
  });
});

describe("auto-sell", () => {
  it("starts on for Deepwild planks like any other, and off for bars", () => {
    const s = newGame(0);
    addItem(s, "deep_joinery_1", 1);
    addItem(s, "deep_smithing_1", 1);
    expect(s.autoSell.deep_joinery_1).toBe(true);
    expect(s.autoSell.deep_smithing_1).toBe(false);
  });

  it("leaves a choice the player already made", () => {
    const s = newGame(0);
    s.autoSell.deep_joinery_1 = false;
    addItem(s, "deep_joinery_1", 1);
    expect(s.autoSell.deep_joinery_1).toBe(false);
  });
});
