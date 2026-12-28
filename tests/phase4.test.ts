import { describe, expect, it } from "vitest";
import { cloneState, newGame } from "../src/engine/state";
import type { GameState } from "../src/engine/state";
import { D } from "../src/engine/num";
import { achievements, boons, handmadeZoneCount, itemById, rarities, relicConfig, seasons, trialById, zoneAt } from "../src/engine/content";
import { autoRate, computeMods, yieldMult } from "../src/engine/modifiers";
import { advance, advanceBulk, currentNode, itemPrice, unlockedNodes, unlockedRecipes } from "../src/engine/sim";
import { skillById, wards } from "../src/engine/content";
import {
  addRelic,
  equippedRelics,
  fuseRelics,
  relicDrops,
  relicSlots,
  rollRelic,
  salvageRelic,
  upgradeCost,
  upgradeRelic,
} from "../src/engine/relics";
import { abandonTrial, startTrial, trialGoal, trialsUnlocked } from "../src/engine/trials";
import { achievementMult, boonFor, checkAchievements, seasonFor, weekIndex } from "../src/engine/achievements";
import { rekindle } from "../src/engine/prestige";
import { sanitizeSave, toSaveText } from "../src/save/schema";
import { CURRENT_VERSION, migrate } from "../src/save/migrations";

const DAY = 86_400_000;

function maxed(s: GameState, skill: string): void {
  s.skills[skill] = { level: 99, xp: 13_034_431 };
}

describe("Deepwild tiers", () => {
  it("open with skill level and the matching Deepwild zone reached once", () => {
    const s = newGame(0);
    for (const b of ["quarry", "dock", "forge", "training_yard", "farmstead", "kitchen", "herb_garden", "brewhouse"]) s.buildings[b] = 1;
    const forestry = skillById.get("forestry")!;
    maxed(s, "forestry");
    maxed(s, "joinery");
    const base = forestry.nodes!.length;
    expect(unlockedNodes(s, forestry).length).toBe(base);
    s.stats.bestZone = handmadeZoneCount; // Deepwild 1 open
    expect(unlockedNodes(s, forestry).length).toBe(base + 1);
    s.stats.bestZone = handmadeZoneCount + 4;
    const nodes = unlockedNodes(s, forestry);
    expect(nodes.length).toBe(base + 5);
    // nothing owed to terrain gear, so auto goes for the best tier
    for (const w of wards) s.inventory[w.id] = D(1);
    expect(currentNode(s, "forestry")!.item).toBe("deep_forestry_5");
    // level still gates the early tiers
    s.skills.forestry = { level: 90, xp: 5_346_332 };
    expect(unlockedNodes(s, forestry).length).toBe(base + 2);
  });

  it("make items that sell for more each tier and joinery recipes that use them", () => {
    const s = newGame(0);
    maxed(s, "forestry");
    maxed(s, "joinery");
    s.stats.bestZone = handmadeZoneCount + 2;
    const m = computeMods(s);
    expect(itemPrice(s, m, "deep_forestry_3").gt(itemPrice(s, m, "deep_forestry_2"))).toBe(true);
    expect(unlockedRecipes(s, "joinery").some((r) => r.id === "deep_joinery_3")).toBe(true);
    expect(itemById.get("deep_joinery_3")!.category).toBe("planks");
  });

  it("are reached by fighting: clearing a zone remembers the next one across camps", () => {
    const s = newGame(0);
    s.buildings.training_yard = 1;
    s.skills.combat = { level: 99, xp: 13_034_431 };
    s.inventory.aether_sword = D(1);
    s.inventory.aether_mail = D(1);
    for (let i = 0; i < handmadeZoneCount; i++) s.combat.zoneKills[zoneAt(i)!.id] = 25;
    const hollow = zoneAt(handmadeZoneCount - 1)!;
    s.combat.zone = hollow.id;
    advance(s, 1);
    expect(s.stats.bestZone).toBe(handmadeZoneCount);
  });
});

describe("relics", () => {
  it("roll the same from the same seed", () => {
    const a = newGame(0);
    const b = newGame(0);
    expect(JSON.stringify(rollRelic(a, 5))).toBe(JSON.stringify(rollRelic(b, 5)));
    expect(JSON.stringify(rollRelic(a, 5))).not.toBe(JSON.stringify(rollRelic(newGame(1), 5)));
  });

  it("drop from kills through an accumulator and fill free slots", () => {
    const s = newGame(0);
    const zone = zoneAt(2)!;
    const fights = 1 / (relicConfig.dropChance * (1 + relicConfig.tierChance * zone.index));
    relicDrops(s, zone, fights / 2, 0);
    expect(s.relics.owned.length).toBe(0);
    relicDrops(s, zone, fights, 0);
    expect(s.relics.owned.length).toBe(1);
    expect(s.relics.owned[0].tier).toBe(3);
    expect(equippedRelics(s).length).toBe(1);
    expect(s.stats.relicsFound).toBe(1);
  });

  it("boost what their stats name once equipped", () => {
    const s = newGame(0);
    const before = yieldMult(computeMods(s), "forestry");
    const r = rollRelic(s, 1, 2, "root_knot");
    addRelic(s, r, "test");
    expect(yieldMult(computeMods(s), "forestry")).toBeGreaterThan(before);
  });

  it("upgrade with dust, salvage into dust, and fuse three into the next rarity", () => {
    const s = newGame(0);
    for (let i = 0; i < 3 + relicSlots(s); i++) addRelic(s, rollRelic(s, 2, 0), "test");
    // the first few fill the slots; the rest are loose
    const loose = s.relics.owned.filter((r) => !s.relics.equipped.includes(r.id));
    expect(loose.length).toBe(3);
    const fused = fuseRelics(s, 0)!;
    expect(fused.rarity).toBe(1);
    expect(s.relics.owned.length).toBe(relicSlots(s) + 1);

    const r = s.relics.owned[0];
    s.relics.dust = 0;
    expect(upgradeRelic(s, r.id)).toBe(false);
    s.relics.dust = upgradeCost(r);
    expect(upgradeRelic(s, r.id)).toBe(true);
    expect(r.level).toBe(1);
    const dust = salvageRelic(s, fused.id);
    expect(dust).toBeGreaterThan(0);
    expect(s.relics.owned.some((x) => x.id === fused.id)).toBe(false);
  });

  it("turn into dust when the bag is full", () => {
    const s = newGame(0);
    for (let i = 0; i < relicConfig.maxOwned; i++) addRelic(s, rollRelic(s, 1, 0), "test");
    addRelic(s, rollRelic(s, 1, 0), "test");
    expect(s.relics.owned.length).toBe(relicConfig.maxOwned);
    expect(s.relics.dust).toBeGreaterThan(0);
  });

  it("survive rekindling", () => {
    const s = newGame(0);
    addRelic(s, rollRelic(s, 3, 3), "test");
    s.stats.lifetimeGold = D(1e7);
    s.prestige.cycleGold = D(1e7);
    rekindle(s, 1000);
    expect(s.relics.owned.length).toBe(1);
    expect(equippedRelics(s).length).toBe(1);
  });
});

describe("trials", () => {
  it("open after the first rekindle and apply their handicap", () => {
    const s = newGame(0);
    s.upgrades.woodcutter = 2;
    expect(trialsUnlocked(s)).toBe(false);
    expect(startTrial(s, "bare_hands")).toBe(false);
    s.prestige.rekindles = 1;
    expect(autoRate(computeMods(s), "forestry")).toBeGreaterThan(0);
    expect(startTrial(s, "bare_hands")).toBe(true);
    expect(autoRate(computeMods(s), "forestry")).toBe(0);
    abandonTrial(s);
    expect(s.trials.active).toBeNull();
  });

  it("pay a relic and a trophy when the goal is met, and get harder", () => {
    const s = newGame(0);
    s.prestige.rekindles = 1;
    startTrial(s, "bare_hands");
    const def = trialById.get("bare_hands")!;
    s.stats.lifetimeGold = s.stats.lifetimeGold.add(trialGoal(def, 0));
    advance(s, 0.1);
    expect(s.trials.active).toBeNull();
    expect(s.trials.completed.bare_hands).toBe(1);
    expect(s.relics.owned.length).toBe(1);
    expect(s.relics.owned[0].rarity).toBeGreaterThanOrEqual(1);
    expect(computeMods(s).get("clickPower", "forestry")).toBeGreaterThanOrEqual(1);
    expect(trialGoal(def, 1).gt(trialGoal(def, 0))).toBe(true);
  });

  it("fail when time runs out", () => {
    const s = newGame(0);
    s.prestige.rekindles = 1;
    startTrial(s, "lean_season");
    advanceBulk(s, 61 * 60);
    expect(s.trials.active).toBeNull();
    expect(s.trials.completed.lean_season ?? 0).toBe(0);
  });
});

describe("achievements and the calendar", () => {
  it("are earned from stats and add to everything", () => {
    const s = newGame(0);
    const before = yieldMult(computeMods(s), "forestry");
    s.stats.lifetimeGold = D(150);
    s.prestige.cycleGold = D(150);
    const got = checkAchievements(s, 0);
    expect(got).toContain("gold_1");
    expect(got).toContain("gold_2");
    expect(achievementMult(s)).toBeCloseTo(0.02);
    expect(yieldMult(computeMods(s), "forestry")).toBeGreaterThan(before);
    expect(checkAchievements(s, 0)).toEqual([]);
  });

  it("reach out to month six and beyond", () => {
    const s = newGame(0);
    expect(checkAchievements(s, 179 * DAY)).not.toContain("age_6");
    expect(checkAchievements(s, 181 * DAY)).toContain("age_6");
    expect(achievements.some((a) => a.stat === "campDays" && a.value >= 365)).toBe(true);
  });

  it("pick the daily boon and weekly season from the date alone", () => {
    const t = Date.UTC(2026, 11, 14, 9); // a Monday
    expect(boonFor(t).id).toBe(boonFor(t + 3600_000).id);
    const days = new Set(Array.from({ length: 30 }, (_, i) => boonFor(t + i * DAY).id));
    expect(days.size).toBeGreaterThan(3);
    expect(weekIndex(t)).toBe(weekIndex(t + 6 * DAY));
    expect(weekIndex(t - DAY)).toBe(weekIndex(t) - 1);
    expect(seasons).toContain(seasonFor(t));
    expect(boons).toContain(boonFor(t));
  });
});

describe("offline", () => {
  it("rolls the same relics in one bulk run as in many small steps", () => {
    const s = newGame(0);
    s.buildings.training_yard = 1;
    s.skills.combat = { level: 60, xp: 1_000_000 };
    s.inventory.starmetal_sword = D(1);
    s.combat.zone = zoneAt(0)!.id;
    s.relics.progress = 0.9;
    const a = cloneState(s);
    const b = cloneState(s);
    advanceBulk(a, 3600);
    for (let i = 0; i < 360; i++) advance(b, 10);
    expect(a.relics.owned.length).toBeGreaterThan(0);
    expect(a.relics.owned.map((r) => r.kind)).toEqual(b.relics.owned.map((r) => r.kind));
  });
});

describe("save v4", () => {
  it("round-trips relics, trials and the seed", () => {
    const s = newGame(0);
    s.prestige.rekindles = 1;
    addRelic(s, rollRelic(s, 4, 3), "test");
    s.relics.owned[0].level = 3;
    s.relics.owned[0].kept = true;
    s.relics.dust = 77;
    startTrial(s, "full_larder");
    s.trials.completed.bare_hands = 2;
    const text = toSaveText(s, 0);
    const json = JSON.parse(text);
    expect(json.saveVersion).toBe(CURRENT_VERSION);
    expect(json.relics.owned[0].rarity).toBe(rarities[3].id);
    const back = sanitizeSave(json, 0);
    expect(back.issues).toEqual([]);
    expect(back.state.relics.owned).toEqual(s.relics.owned);
    expect(back.state.relics.equipped).toEqual(s.relics.equipped);
    expect(back.state.trials.active?.id).toBe("full_larder");
    expect(back.state.trials.completed.bare_hands).toBe(2);
    expect(back.state.rng).toBe(s.rng);
  });

  it("fixes bad relic edits instead of crashing", () => {
    const s = newGame(0);
    addRelic(s, rollRelic(s, 2, 1), "test");
    const json = JSON.parse(toSaveText(s, 0));
    json.relics.owned.push({ id: 99, kind: "toaster", rarity: "rare", tier: 1, level: 0, stats: [] });
    json.relics.owned[0].rarity = "mythic";
    json.relics.owned[0].level = 50;
    json.relics.owned[0].stats.push({ stat: "nonsense", value: 1 });
    json.relics.equipped.push(12345);
    json.trials = { active: { id: "nope" }, completed: { bare_hands: "lots" } };
    const out = sanitizeSave(json, 0);
    expect(out.state.relics.owned.length).toBe(1);
    expect(out.state.relics.owned[0].rarity).toBe(0);
    expect(out.state.relics.owned[0].level).toBe(relicConfig.maxLevel);
    expect(out.state.relics.equipped).toEqual([s.relics.owned[0].id]);
    expect(out.state.trials.active).toBeNull();
    expect(out.issues.length).toBeGreaterThanOrEqual(5);
  });

  it("migrates a v3 save and fills in the new stats from it", () => {
    const v3 = JSON.parse(toSaveText(newGame(0), 0));
    v3.saveVersion = 3;
    delete v3.relics;
    delete v3.trials;
    delete v3.rng;
    delete v3.stats.kills;
    delete v3.stats.bestZone;
    v3.combat.totalKills = 120;
    v3.combat.zoneKills = { briar_thicket: 30, mossy_barrows: 4 };
    const m = migrate(v3);
    const out = sanitizeSave(m.save, 0);
    expect(out.issues).toEqual([]);
    expect(out.state.stats.kills).toBe(120);
    expect(out.state.stats.bestZone).toBe(1);
    expect(out.state.relics.owned).toEqual([]);
  });
});
