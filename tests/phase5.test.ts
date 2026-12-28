import { describe, expect, it } from "vitest";
import { newGame } from "../src/engine/state";
import { D } from "../src/engine/num";
import { groveConfig, perkById, research } from "../src/engine/content";
import { computeMods, globalMult } from "../src/engine/modifiers";
import { advance, currentNode, currentRecipe } from "../src/engine/sim";
import { playActive } from "./balance/bot";
import { autoRekindle, buyResearch, pendingEmbers, rekindle, replant, researchCost } from "../src/engine/prestige";
import { buyPerk, groveRevealed, pendingSeeds, perkCost } from "../src/engine/grove";
import { bagSize, relicSlots } from "../src/engine/relics";
import { checkAchievements } from "../src/engine/achievements";
import { sanitizeSave, toSaveText } from "../src/save/schema";
import { CURRENT_VERSION, migrate } from "../src/save/migrations";

function withEmbers(earned: number) {
  const s = newGame(0);
  s.prestige.embersEarned = D(earned);
  s.prestige.embers = D(earned);
  s.stats.lifetimeEmbers = D(earned);
  s.prestige.rekindles = 12;
  return s;
}

describe("replanting", () => {
  it("shows up at the reveal line and pays seeds for the embers earned", () => {
    expect(groveRevealed(withEmbers(groveConfig.revealEmbers - 1))).toBe(false);
    expect(groveRevealed(withEmbers(groveConfig.revealEmbers))).toBe(true);
    expect(pendingSeeds(withEmbers(9_999)).toNumber()).toBe(0);
    expect(pendingSeeds(withEmbers(10_000)).toNumber()).toBe(1);
    expect(pendingSeeds(withEmbers(100_000)).toNumber()).toBe(1);
    expect(pendingSeeds(withEmbers(102_000)).toNumber()).toBe(2);
  });

  it("resets embers and research but keeps relics, trials, rekindle count and lifetime stats", () => {
    const s = withEmbers(120_000);
    s.research[research[0].id] = 3;
    s.gold = D(1e9);
    s.prestige.cycleGold = D(1e15);
    s.stats.lifetimeGold = D(1e15);
    s.relics.dust = 77;
    s.trials.completed.bare_hands = 2;
    s.achievements.first_coin = 5;
    const gain = replant(s, 1000)!;
    expect(gain.toNumber()).toBe(2);
    expect(s.grove.seeds.toNumber()).toBe(2);
    expect(s.grove.replants).toBe(1);
    expect(s.prestige.embers.toNumber()).toBe(0);
    expect(s.prestige.embersEarned.toNumber()).toBe(0);
    expect(s.prestige.cycleGold.toNumber()).toBe(0);
    expect(Object.keys(s.research)).toHaveLength(0);
    expect(s.gold.toNumber()).toBe(0);
    expect(s.prestige.rekindles).toBe(12);
    expect(s.relics.dust).toBe(77);
    expect(s.trials.completed.bare_hands).toBe(2);
    expect(s.stats.lifetimeGold.toNumber()).toBe(1e15);
    expect(s.stats.lifetimeEmbers.toNumber()).toBe(120_000);
    expect(replant(s, 2000)).toBeNull();
  });

  it("seeds multiply everything and make embers stronger and more plentiful", () => {
    const s = newGame(0);
    s.prestige.cycleGold = D(1e9);
    const before = { g: globalMult(computeMods(s)), e: pendingEmbers(s).toNumber() };
    s.grove.seedsEarned = D(4);
    const m = computeMods(s);
    expect(globalMult(m) / before.g).toBeCloseTo(1 + 4 * groveConfig.perSeed.globalMult);
    expect(pendingEmbers(s, m).toNumber()).toBeGreaterThan(before.e);
    expect(m.get("emberPower")).toBeCloseTo(4 * groveConfig.perSeed.emberPower);
  });

  it("only gold from this glade feeds embers", () => {
    const s = newGame(0);
    s.stats.lifetimeGold = D(1e12);
    s.prestige.cycleGold = D(0);
    expect(pendingEmbers(s).toNumber()).toBe(0);
    s.prestige.cycleGold = D(4e5);
    expect(pendingEmbers(s).toNumber()).toBe(2);
  });
});

describe("grove perks", () => {
  it("cost seeds, cap at max level and don't lower the seed bonus", () => {
    const s = newGame(0);
    s.grove.seeds = D(100);
    s.grove.seedsEarned = D(100);
    const def = perkById.get("spare_hook")!;
    const slots = relicSlots(s);
    for (let i = 0; i < 10; i++) buyPerk(s, def.id);
    expect(s.grove.perks.spare_hook).toBe(def.maxLevel);
    expect(relicSlots(s)).toBe(slots + def.maxLevel);
    expect(s.grove.seeds.toNumber()).toBe(100 - [0, 1, 2].reduce((a, l) => a + perkCost(def, l).toNumber(), 0));
    expect(s.grove.seedsEarned.toNumber()).toBe(100);
    expect(buyPerk(s, "nope")).toBe(false);
  });

  it("satchel, thrift, seedbed and root memory do what they say", () => {
    const s = withEmbers(40_000);
    s.grove.seeds = D(1000);
    const bag = bagSize(s);
    buyPerk(s, "wide_satchel");
    expect(bagSize(s)).toBe(bag + 20);
    const node = research.find((r) => r.depth === 3)!;
    const full = researchCost(node, 0, s);
    for (let i = 0; i < 8; i++) buyPerk(s, "thrift");
    expect(researchCost(node, 0, s).toNumber()).toBeLessThan(full.toNumber() * 0.65);
    buyPerk(s, "seedbed");
    buyPerk(s, "root_memory");
    const root = research.find((r) => r.lane === 0)!;
    const lane = research.find((r) => r.lane === 1 && r.requires.includes(root.id))!;
    s.research[root.id] = 4;
    s.research[lane.id] = 2;
    replant(s, 1000);
    expect(s.research[root.id]).toBe(4);
    expect(s.research[lane.id]).toBeUndefined();
    expect(s.prestige.embers.toNumber()).toBe(250);
    expect(buyResearch(s, lane.id)).toBe(true);
  });

  it("the keeper rekindles once enough embers are waiting, and not before", () => {
    const s = newGame(0);
    s.prestige.embersEarned = D(100);
    s.prestige.cycleGold = D(1e5 * 120 ** 2); // 120 embers in all, 20 waiting
    s.grove.autoRekindle = 0.5;
    expect(autoRekindle(s, 120_000)).toBeNull(); // no perk yet
    s.grove.perks.tireless = 1;
    expect(autoRekindle(s, 120_000)).toBeNull(); // 20 < 50
    s.prestige.cycleGold = D(1e5 * 160 ** 2);
    expect(autoRekindle(s, 30_000)).toBeNull(); // camp too new
    expect(autoRekindle(s, 120_000)?.toNumber()).toBe(60);
    expect(s.prestige.rekindles).toBe(1);
  });
});

describe("save v5", () => {
  it("round-trips the grove and fixes bad edits", () => {
    const s = withEmbers(20_000);
    s.grove = { seeds: D(3), seedsEarned: D(9), replants: 2, perks: { golden_hour: 4, seeker: 2 }, autoRekindle: 1 };
    const json = JSON.parse(toSaveText(s, 0));
    expect(json.saveVersion).toBe(CURRENT_VERSION);
    expect(json.grove.perks.golden_hour).toBe(4);
    json.grove.perks.golden_hour = 9999;
    json.grove.perks.made_up = 1;
    json.grove.seeds = "banana";
    json.prestige.cycleGold = "1e300";
    const { state, issues } = sanitizeSave(migrate(json).save, 0);
    expect(state.grove.perks.golden_hour).toBe(perkById.get("golden_hour")!.maxLevel);
    expect(state.grove.perks.made_up).toBeUndefined();
    expect(state.grove.seeds.toNumber()).toBe(0);
    expect(state.grove.seedsEarned.toNumber()).toBe(9);
    expect(state.prestige.cycleGold.lte(state.stats.lifetimeGold)).toBe(true);
    expect(issues.length).toBeGreaterThanOrEqual(4);
  });

  it("a v4 save counts its whole history as the first glade", () => {
    const s = withEmbers(5000);
    s.stats.lifetimeGold = D(3e9);
    const v4 = JSON.parse(toSaveText(s, 0));
    v4.saveVersion = 4;
    delete v4.grove;
    delete v4.prestige.cycleGold;
    delete v4.stats.lifetimeEmbers;
    const { state, issues } = sanitizeSave(migrate(v4).save, 0);
    expect(state.prestige.cycleGold.toNumber()).toBe(3e9);
    expect(state.stats.lifetimeEmbers.toNumber()).toBe(5000);
    expect(state.grove.replants).toBe(0);
    expect(issues).toHaveLength(0);
  });

  it("a phase 1 save still loads", () => {
    const old = { saveVersion: 1, gold: "1234", skills: { forestry: { level: 12, xp: 0 } }, inventory: { pine_log: "40" }, upgrades: { honed_axe: 2 } };
    const { state } = sanitizeSave(migrate(old).save, 0);
    expect(state.gold.toNumber()).toBe(1234);
    expect(state.skills.forestry.level).toBe(12);
    expect(state.prestige.cycleGold.toNumber()).toBe(state.stats.lifetimeGold.toNumber());
    advance(state, 1);
    checkAchievements(state, 0);
  });
});

void rekindle;

describe("auto picks", () => {
  it("hold a pick for a while instead of flipping every tick", { timeout: 60_000 }, () => {
    const s = newGame(0);
    playActive(s, 1800);
    let switches = 0;
    let last = "";
    for (let t = 0; t < 600; t++) {
      advance(s, 0.1);
      const now = ["forestry", "mining", "fishing"].map((k) => currentNode(s, k)?.id).join() + "|" + ["joinery", "smithing"].map((k) => currentRecipe(s, k)?.id).join();
      if (now !== last) switches++;
      last = now;
    }
    // 60 seconds at 10 ticks/s: a few switches at most, never one per tick
    expect(switches).toBeLessThan(15);
  });
});
