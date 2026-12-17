import { describe, expect, it } from "vitest";
import { newGame } from "../src/engine/state";
import { D } from "../src/engine/num";
import { research, researchById } from "../src/engine/content";
import { computeMods, craftXpBoost, globalMult, xpMult, yieldMult } from "../src/engine/modifiers";
import { clickGather } from "../src/engine/sim";
import { buyResearch, nextEmberAt, pendingEmbers, prestigeRevealed, rekindle, researchCost, researchLocked } from "../src/engine/prestige";
import { sanitizeSave, toSaveText } from "../src/save/schema";
import { migrate } from "../src/save/migrations";

describe("embers", () => {
  it("are worth sqrt(lifetime gold / 1M)", () => {
    const s = newGame(0);
    s.stats.lifetimeGold = D(99_999);
    s.prestige.cycleGold = D(99_999);
    expect(pendingEmbers(s).toNumber()).toBe(0);
    s.stats.lifetimeGold = D(1e5);
    s.prestige.cycleGold = D(1e5);
    expect(pendingEmbers(s).toNumber()).toBe(1);
    s.stats.lifetimeGold = D(25e5);
    s.prestige.cycleGold = D(25e5);
    expect(pendingEmbers(s).toNumber()).toBe(5);
    s.prestige.embersEarned = D(3);
    expect(pendingEmbers(s).toNumber()).toBe(2);
    expect(nextEmberAt(s).toNumber()).toBeCloseTo(36e5);
  });

  it("reveal at the first ember (100K lifetime gold)", () => {
    const s = newGame(0);
    expect(prestigeRevealed(s)).toBe(false);
    s.stats.lifetimeGold = D(1e5);
    s.prestige.cycleGold = D(1e5);
    expect(prestigeRevealed(s)).toBe(true);
  });

  it("boost output by 10% each", () => {
    const s = newGame(0);
    const before = yieldMult(computeMods(s), "forestry");
    s.prestige.embersEarned = D(5);
    expect(yieldMult(computeMods(s), "forestry")).toBeCloseTo(before * 1.5);
  });
});

describe("rekindle", () => {
  it("resets the camp and keeps embers, research, stats and settings", () => {
    const s = newGame(0);
    s.gold = D(5e6);
    s.stats.lifetimeGold = D(16e5);
    s.prestige.cycleGold = D(16e5);
    s.skills.forestry = { level: 40, xp: 1e6 };
    s.upgrades.woodcutter = 5;
    s.buildings.quarry = 1;
    s.inventory.pine_log = D(100);
    s.settings.notation = "scientific";
    s.research.grove_root = 2;
    s.lastTickAt = 12345;
    const gained = rekindle(s, 99_000);
    expect(gained?.toNumber()).toBe(4);
    expect(s.gold.toNumber()).toBe(0);
    expect(s.skills.forestry.level).toBe(1);
    expect(s.upgrades).toEqual({});
    expect(s.buildings).toEqual({});
    expect(s.inventory).toEqual({});
    expect(s.settings.notation).toBe("scientific");
    expect(s.research.grove_root).toBe(2);
    expect(s.stats.lifetimeGold.toNumber()).toBe(16e5);
    expect(s.prestige.embers.toNumber()).toBe(4);
    expect(s.prestige.rekindles).toBe(1);
    expect(s.prestige.runStartedAt).toBe(99_000);
    expect(s.lastTickAt).toBe(12345);
    // nothing more until more gold is earned
    expect(rekindle(s, 100_000)).toBeNull();
  });

  it("applies head-start research", () => {
    const s = newGame(0);
    s.stats.lifetimeGold = D(4e5);
    s.prestige.cycleGold = D(4e5);
    s.research.hearth_3_1 = 2; // starting gold
    s.research.hearth_3_2 = 1; // prebuilt quarry
    rekindle(s, 1);
    expect(s.gold.toNumber()).toBe(2 * 600);
    expect(s.buildings.quarry).toBe(1);
  });
});

describe("research", () => {
  it("has a few hundred valid nodes", () => {
    expect(research.length).toBeGreaterThanOrEqual(200);
    for (const r of research) for (const q of r.requires) expect(researchById.has(q)).toBe(true);
  });

  it("needs its parent and enough embers, and costs grow", () => {
    const s = newGame(0);
    const child = researchById.get("grove_1_1")!;
    expect(researchLocked(s, child)).toContain("Sapling Lore");
    expect(buyResearch(s, "grove_root")).toBe(false); // no embers
    s.prestige.embers = D(100);
    expect(buyResearch(s, "grove_root")).toBe(true);
    expect(researchLocked(s, child)).toBeNull();
    expect(researchCost(child, 1).gt(researchCost(child, 0))).toBe(true);
    expect(s.prestige.embers.toNumber()).toBe(99);
  });

  it("prebuilt buildings appear right away", () => {
    const s = newGame(0);
    s.research.hearth_root = 1;
    s.research.hearth_3_1 = 1;
    s.prestige.embers = D(1000);
    expect(buyResearch(s, "hearth_3_2")).toBe(true);
    expect(s.buildings.quarry).toBe(1);
  });
});

describe("save v3", () => {
  it("round-trips embers and research, and fixes bad levels", () => {
    const s = newGame(0);
    s.prestige.embers = D("1.5e40");
    s.prestige.embersEarned = D("2e40");
    s.prestige.rekindles = 7;
    s.research.grove_root = 3;
    const raw = JSON.parse(toSaveText(s, 0));
    raw.research.grove_1_1 = 999;
    raw.research.nonsense = 2;
    const { state, issues } = sanitizeSave(migrate(raw).save, 0);
    expect(state.prestige.embers.toString()).toBe("1.5e+40");
    expect(state.prestige.rekindles).toBe(7);
    expect(state.research.grove_root).toBe(3);
    expect(state.research.grove_1_1).toBe(researchById.get("grove_1_1")!.maxLevel);
    expect(issues.map((i) => i.path)).toEqual(expect.arrayContaining(["research.grove_1_1", "research.nonsense"]));
  });

  it("migrates a v2 save with no prestige data", () => {
    const s = newGame(0);
    const raw = JSON.parse(toSaveText(s, 0));
    raw.saveVersion = 2;
    delete raw.prestige;
    delete raw.research;
    const m = migrate(raw);
    expect(m.from).toBe(2);
    const { state, issues } = sanitizeSave(m.save, 0);
    expect(state.prestige.embers.toNumber()).toBe(0);
    expect(issues).toEqual([]);
  });
});

describe("embers and crafting XP", () => {
  const at = (embers: number) => {
    const s = newGame(0);
    s.prestige.embersEarned = D(embers);
    return { s, m: computeMods(s) };
  };

  it("make crafts faster without making each one worth more", () => {
    const { m } = at(500);
    expect(globalMult(m)).toBeGreaterThan(40);
    // crafts run globalMult times faster, so XP a second ends up where gathering's is
    expect(globalMult(m) * craftXpBoost(m)).toBeCloseTo(1, 9);
    expect(craftXpBoost(at(0).m)).toBe(1);
  });

  it("leave gathering XP to the XP bonus alone", () => {
    const base = at(0);
    const late = at(500);
    const ratio = clickGather(late.s, "forestry")!.xp / clickGather(base.s, "forestry")!.xp;
    expect(ratio).toBeCloseTo(xpMult(late.m, "forestry") / xpMult(base.m, "forestry"), 9);
  });
});
