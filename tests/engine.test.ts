import { describe, expect, it } from "vitest";
import { checkContent } from "../src/engine/content";
import { xpForLevel, levelForXp } from "../src/engine/xp";
import { D, fmt, parseDec, decToString } from "../src/engine/num";
import { newGame, cloneState } from "../src/engine/state";
import { currentNode, advance, advanceBulk, buyUpgrade, clickCraft, clickGather, sellAll } from "../src/engine/sim";
import { applyOffline } from "../src/engine/offline";

describe("content", () => {
  it("links up", () => expect(checkContent()).toEqual([]));
});

describe("xp curve", () => {
  it("level 92 is about half of 99", () => {
    const r = xpForLevel(92) / xpForLevel(99);
    expect(r).toBeGreaterThan(0.45);
    expect(r).toBeLessThan(0.55);
  });
  it("round trips", () => {
    for (let l = 1; l <= 99; l++) expect(levelForXp(xpForLevel(l))).toBe(l);
    expect(levelForXp(xpForLevel(10) - 1)).toBe(9);
  });
});

describe("numbers", () => {
  it("formats", () => {
    expect(fmt(950)).toBe("950");
    expect(fmt(1234)).toBe("1.23K");
    expect(fmt(D("1e36"))).toBe("1.00aa");
    expect(fmt(D("1e39"))).toBe("1.00ab");
    expect(fmt(D("1.5e300"), "scientific")).toBe("1.50e300");
  });
  it("parses and writes", () => {
    expect(parseDec("1.5e300")!.exponent).toBe(300);
    expect(parseDec("abc")).toBeNull();
    expect(parseDec(NaN)).toBeNull();
    expect(decToString(D("1.5e300"))).toBe("1.5e300");
    expect(decToString(D(12.5))).toBe("12.5");
  });
});

describe("sim", () => {
  it("gathers, crafts and sells", () => {
    const s = newGame(0);
    for (let i = 0; i < 10; i++) clickGather(s, "forestry");
    expect(s.inventory.pine_log.toNumber()).toBe(10);
    const r = clickCraft(s, "joinery");
    expect("crafts" in r && r.crafts).toBe(1);
    expect(s.inventory.pine_log.toNumber()).toBe(8);
    sellAll(s);
    // the season of 1 January 1970 takes 10% off prices
    expect(s.gold.toNumber()).toBeGreaterThan(9);
  });

  it("bulk advance matches many small ticks", () => {
    const a = newGame(0);
    a.upgrades.woodcutter = 10;
    a.upgrades.bench_apprentice = 5;
    const b = cloneState(a);
    for (let i = 0; i < 6000; i++) advance(a, 0.1);
    advanceBulk(b, 600);
    expect(Math.abs(a.gold.toNumber() - b.gold.toNumber()) / a.gold.toNumber()).toBeLessThan(0.02);
    expect(Math.abs(a.skills.forestry.xp - b.skills.forestry.xp) / a.skills.forestry.xp).toBeLessThan(0.02);
  }, 20000); // 6000 ticks; slow on a busy machine

  it("helper slots cap hiring", () => {
    const s = newGame(0);
    s.gold = D(1e9);
    expect(buyUpgrade(s, "woodcutter", 1)).toBe(true);
    expect(buyUpgrade(s, "woodcutter", 1)).toBe(false);
    s.skills.forestry = { level: 8, xp: xpForLevel(8) };
    expect(buyUpgrade(s, "woodcutter", 1)).toBe(true);
  });

  it("offline is deterministic and capped at 8h", () => {
    const a = newGame(0);
    a.upgrades.woodcutter = 5;
    const b = cloneState(a);
    const sumA = applyOffline(a, 20 * 3600 * 1000);
    const sumB = applyOffline(b, 20 * 3600 * 1000);
    expect(sumA.simulatedSeconds).toBe(8 * 3600);
    expect(a.skills.forestry.xp).toBe(b.skills.forestry.xp);
    expect(decToString(a.inventory.pine_log ?? D(0))).toBe(decToString(b.inventory.pine_log ?? D(0)));
    expect(sumB.levels.forestry.to).toBeGreaterThan(1);
  });
});

describe("phase 2", () => {
  it("buildings unlock skills and cost materials", async () => {
    const { build } = await import("../src/engine/sim");
    const s = newGame(0);
    expect(clickGather(s, "mining")).toBeNull();
    s.gold = D(100);
    expect(build(s, "quarry")).toBe(false);
    s.inventory.pine_log = D(30);
    expect(build(s, "quarry")).toBe(true);
    expect(s.inventory.pine_log.toNumber()).toBe(5);
    expect(clickGather(s, "mining")?.item).toBe("copper_ore");
  });

  it("best tool boosts yield", () => {
    const s = newGame(0);
    const a = clickGather(s, "forestry")!.qty.toNumber();
    s.inventory.copper_hatchet = D(1);
    const b = clickGather(s, "forestry")!.qty.toNumber();
    expect(b).toBeGreaterThan(a);
  });

  it("combat in bulk matches small ticks, eats food, drops rares", async () => {
    const { advanceCombat } = await import("../src/engine/combat");
    const { computeMods } = await import("../src/engine/modifiers");
    const a = newGame(0);
    a.buildings.training_yard = 1;
    a.combat.zone = "briar_thicket";
    a.inventory.sunfish = D(50);
    const b = cloneState(a);
    for (let i = 0; i < 6000; i++) advanceCombat(a, 0.1, computeMods(a));
    advanceBulk(b, 600);
    expect(a.combat.totalKills).toBeGreaterThan(20);
    expect(Math.abs(a.combat.totalKills - b.combat.totalKills) / a.combat.totalKills).toBeLessThan(0.03);
    expect(a.inventory.briar_pelt?.toNumber() ?? 0).toBeGreaterThan(0);
    expect(a.inventory.sunfish.toNumber()).toBeLessThan(50);
  });

  it("an overwhelming zone makes no progress", async () => {
    const { combatStatus } = await import("../src/engine/combat");
    const s = newGame(0);
    s.buildings.training_yard = 1;
    for (const z of ["briar_thicket", "mossy_barrows", "cinder_flats", "frostfang_pass", "starfall_crater"]) s.combat.zoneKills[z] = 20;
    s.combat.zone = "hollow_spire";
    advanceBulk(s, 600);
    expect(s.combat.totalKills).toBe(0);
    expect(combatStatus(s)).toBe("outmatched");
  });

  it("procedural zones go on forever", async () => {
    const { zoneAt, zoneById } = await import("../src/engine/content");
    const z = zoneAt(500)!;
    expect(z.id).toMatch(/^deepwild_/);
    expect(zoneById(z.id)?.hp).toBe(z.hp);
    expect(zoneAt(7)!.hp).toBeGreaterThan(zoneAt(6)!.hp);
  });
});

describe("auto-sell", () => {
  it("keeps the gear in use even when auto-selling it", () => {
    const s = newGame(0);
    s.inventory.copper_sword = D(3);
    s.inventory.pine_crate = D(5);
    s.autoSell.copper_sword = true;
    advance(s, 0.1);
    expect(s.inventory.copper_sword.toNumber()).toBe(1);
    expect(s.inventory.pine_crate.toNumber()).toBe(0);
  });

  it("keeps what an unbuilt building needs and auto works toward it", () => {
    const s = newGame(0);
    s.buildings.quarry = 1;
    s.inventory.pine_plank = D(20);
    advance(s, 0.1);
    expect(s.inventory.pine_plank.toNumber()).toBe(12); // dock needs 12
    s.autoHold = {}; // checking the fresh pick, not the one advance() is holding
    s.skills.forestry = { level: 30, xp: xpForLevel(30) };
    s.inventory.pine_log = D(0);
    s.inventory.pine_plank = D(0);
    expect(currentNode(s, "forestry")?.item).toBe("pine_log"); // for the dock's planks
    s.buildings.dock = 1;
    s.buildings.forge = 1;
    s.buildings.training_yard = 1;
    for (const b of ["farmstead", "kitchen", "herb_garden", "brewhouse"]) s.buildings[b] = 1;
    // with nothing for joinery to work, it tops up pine first, then goes back to the best tree
    expect(currentNode(s, "forestry")?.item).toBe("pine_log");
    s.inventory.pine_log = D(50);
    expect(currentNode(s, "forestry")?.item).not.toBe("pine_log");
  });
});
