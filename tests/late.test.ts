import { describe, expect, it } from "vitest";
import { D } from "../src/engine/num";
import { newGame } from "../src/engine/state";
import type { GameState } from "../src/engine/state";
import { addXp, advance, advanceBulk, events } from "../src/engine/sim";
import { computeMods, yieldMult } from "../src/engine/modifiers";
import { MAX_LEVEL, levelForXp, levelProgress, xpForLevel, xpTable } from "../src/engine/xp";
import { masteryOf, masteryRank, rankCost } from "../src/engine/mastery";
import { HUNTS, countered, huntOdds, startHunt } from "../src/engine/hunts";
import { WORKS, canRaise, contribute, raiseStage, workById, workItemErrors, workLoad } from "../src/engine/works";
import { COMMISSIONS, SEAL_SHOP, buySeal, chainRate, fulfil, sealLevel } from "../src/engine/commissions";
import { useItem } from "../src/engine/buffs";
import { rekindle } from "../src/engine/prestige";
import { CURRENT_VERSION, migrate } from "../src/save/migrations";
import { sanitizeSave, serialize } from "../src/save/schema";
import { itemById } from "../src/engine/content";

function camp(): GameState {
  const s = newGame(0);
  for (const b of ["quarry", "dock", "farmstead", "forge", "kitchen", "training_yard", "herb_garden", "brewhouse"]) s.buildings[b] = 1;
  return s;
}

function setLevel(s: GameState, skill: string, level: number): void {
  s.skills[skill] = { level, xp: xpForLevel(level) };
}

describe("mastery", () => {
  it("XP past 99 fills mastery ranks instead of the skill", () => {
    const s = camp();
    setLevel(s, "forestry", MAX_LEVEL);
    const before = yieldMult(computeMods(s), "forestry");
    events.length = 0;
    addXp(s, "forestry", rankCost(0) + 10);
    expect(s.skills.forestry.xp).toBe(xpForLevel(MAX_LEVEL));
    expect(s.mastery.forestry).toBeCloseTo(rankCost(0) + 10);
    expect(masteryRank(s, "forestry")).toBe(1);
    expect(events.some((e) => e.type === "mastery" && e.skill === "forestry" && e.rank === 1)).toBe(true);
    expect(yieldMult(computeMods(s), "forestry")).toBeGreaterThan(before);
  });

  it("ranks get dearer and stop at the cap", () => {
    expect(rankCost(1)).toBeGreaterThan(rankCost(0));
    expect(masteryOf(1e30).need).toBe(0);
  });

  it("old saves turn XP past 99 into mastery", () => {
    const old = xpTable(8)[MAX_LEVEL];
    const { save } = migrate({ saveVersion: 6, skills: { cooking: { level: 99, xp: old + 5000 }, mining: { level: 40, xp: 1000 } } });
    expect(save.saveVersion).toBe(CURRENT_VERSION);
    expect((save.skills as Record<string, { xp: number }>).cooking.xp).toBe(xpForLevel(MAX_LEVEL));
    // mastery moves onto the new curve along with levels
    expect((save.mastery as Record<string, number>).cooking).toBe(Math.floor(5000 * (xpForLevel(MAX_LEVEL) / old)));
    expect((save.mastery as Record<string, number>).mining).toBeUndefined();
  });

  it("v7 saves keep their levels and mastery ranks on the slower curve", () => {
    const old = xpTable(8);
    const { save } = migrate({ saveVersion: 7, skills: { forestry: { level: 40, xp: (old[40] + old[41]) / 2 }, mining: { level: 99, xp: old[99] } }, mastery: { mining: old[99] * 0.25 } });
    const sk = save.skills as Record<string, { xp: number }>;
    expect(levelForXp(sk.forestry.xp)).toBe(40);
    expect(levelProgress(sk.forestry.xp)).toBeCloseTo(0.5, 1);
    expect(sk.mining.xp).toBe(xpForLevel(MAX_LEVEL));
    // 0.05 + 0.055 + 0.0605 + 0.0666 of the XP for 99 buys four ranks on either curve
    expect(masteryOf((save.mastery as Record<string, number>).mining).rank).toBe(4);
  });
});

describe("elite hunts", () => {
  function fighter(): GameState {
    const s = camp();
    setLevel(s, "combat", HUNTS.needLevel);
    s.stats.bestZone = 3;
    s.inventory.glimmer_sword = D(1);
    s.inventory.glimmer_mail = D(1);
    s.inventory.salmon = D(1e6);
    return s;
  }

  it("no elites before Combat 60", () => {
    const s = camp();
    setLevel(s, "combat", 50);
    advanceBulk(s, HUNTS.first + 60);
    expect(s.hunts.elite).toBeNull();
  });

  it("an elite turns up, can be hunted down, and pays a trophy", () => {
    const s = fighter();
    advanceBulk(s, HUNTS.first + 1);
    const e = s.hunts.elite!;
    expect(e).toBeTruthy();
    e.trait = "ironhide"; // slower without a boost, but no deadlier
    expect(startHunt(s)).toBeNull();
    const gold = s.gold;
    advanceBulk(s, 3600);
    expect(s.hunts.elite).toBeNull();
    expect(s.hunts.slain).toBe(1);
    expect(s.hunts.trophies).toBe(1);
    expect(s.gold.gt(gold)).toBe(true);
    expect(s.hunts.next).toBeGreaterThan(0);
  });

  it("an elite left alone moves on", () => {
    const s = fighter();
    advanceBulk(s, HUNTS.first + 1);
    expect(s.hunts.elite).toBeTruthy();
    advanceBulk(s, HUNTS.stays + 5);
    expect(s.hunts.elite).toBeNull();
    expect(s.hunts.slain).toBe(0);
  }, 20000); // a day of bulk advance; slow on a busy machine

  it("without food the fighter is beaten back and has to rest", () => {
    const s = fighter();
    delete s.inventory.salmon;
    advanceBulk(s, HUNTS.first + 1);
    const e = s.hunts.elite!;
    // a fighter far too weak for it
    setLevel(s, "combat", 60);
    delete s.inventory.glimmer_sword;
    delete s.inventory.glimmer_mail;
    e.zone = 5;
    expect(huntOdds(s, e).ready).toBe(false);
    startHunt(s);
    for (let i = 0; i < 6000 && s.hunts.hunting; i++) advance(s, 0.1);
    expect(s.hunts.hunting).toBe(false);
    expect(s.hunts.elite).toBeTruthy();
    expect(s.combat.rest).toBeGreaterThan(0);
  });

  it("the right boost gets around its trait", () => {
    const s = fighter();
    advanceBulk(s, HUNTS.first + 1);
    const e = s.hunts.elite!;
    e.trait = "ironhide";
    s.clockHour = 12;
    const before = huntOdds(s, e).attack;
    expect(countered(s, e)).toBe(false);
    s.inventory.pike_skewers = D(1);
    expect(useItem(s, "pike_skewers")).toBeNull();
    expect(countered(s, e)).toBe(true);
    expect(huntOdds(s, e).attack).toBeGreaterThan(before * 1.9);
  });
});

describe("great works", () => {
  it("every stage asks for real items", () => {
    expect(workItemErrors()).toEqual([]);
  });

  it("open at 60, take goods a bit at a time, then rise for gold and trophies", () => {
    const s = camp();
    setLevel(s, "fishing", 60);
    advance(s, 0.1);
    expect(s.works.lighthouse).toBeTruthy();
    const w = workById.get("lighthouse")!;
    const st = w.stages[0];
    const [a, b] = Object.keys(st.items);
    // goods go by the cartload
    const la = workLoad(computeMods(s), a);
    const lb = workLoad(computeMods(s), b);
    s.inventory[a] = D((st.items[a] / 2) * la);
    expect(contribute(s, "lighthouse")).toBe((st.items[a] / 2) * la);
    expect(canRaise(s, "lighthouse")).toMatch(/goods/);
    s.inventory[a] = D(st.items[a] * la);
    s.inventory[b] = D(st.items[b] * lb);
    contribute(s, "lighthouse");
    expect(s.inventory[a].toNumber()).toBe((st.items[a] / 2) * la);
    expect(canRaise(s, "lighthouse")).toMatch(/gold/);
    s.gold = D(st.gold);
    expect(canRaise(s, "lighthouse")).toMatch(/troph/);
    s.hunts.trophies = st.trophies;
    const before = yieldMult(computeMods(s), "fishing");
    expect(raiseStage(s, "lighthouse")).toBe(true);
    expect(s.works.lighthouse.stage).toBe(1);
    expect(s.hunts.trophies).toBe(0);
    expect(yieldMult(computeMods(s), "fishing")).toBeGreaterThan(before);
  });

  it("works, mastery, trophies and seals stay through a rekindle", () => {
    const s = camp();
    s.works.lighthouse = { stage: 2, given: { aether_bar: 5 } };
    s.mastery.cooking = 123;
    s.hunts.trophies = 3;
    s.commissions.seals = 9;
    s.commissions.bought.statue = 1;
    s.prestige.cycleGold = D(1e12);
    s.stats.lifetimeGold = D(1e12);
    expect(rekindle(s, 1000)).toBeTruthy();
    expect(s.works.lighthouse.stage).toBe(2);
    expect(s.mastery.cooking).toBe(123);
    expect(s.hunts.trophies).toBe(3);
    expect(s.commissions.seals).toBe(9);
    expect(sealLevel(s, "statue")).toBe(1);
  });

  it("all four have somewhere of their own on the map", () => {
    for (const a of WORKS) for (const b of WORKS) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(300);
  });
});

describe("commissions", () => {
  function crafter(): GameState {
    const s = camp();
    setLevel(s, "smithing", 60);
    setLevel(s, "mining", 60);
    s.upgrades.miner = 5;
    s.upgrades.forge_hand = 5;
    return s;
  }

  it("a crafting skill at 60 brings patrons asking for things the camp can supply", () => {
    const s = crafter();
    advanceBulk(s, COMMISSIONS.first + 5);
    expect(s.commissions.open.length).toBe(1);
    const c = s.commissions.open[0];
    const m = computeMods(s);
    for (const x of c.items) {
      expect(itemById.has(x.item)).toBe(true);
      expect(chainRate(s, m, x.item)).toBeGreaterThan(0);
    }
  });

  it("delivering pays seals that buy from the shop", () => {
    const s = crafter();
    advanceBulk(s, COMMISSIONS.first + 5);
    const c = s.commissions.open[0];
    for (const x of c.items) s.inventory[x.item] = D(x.qty);
    expect(fulfil(s, c.id)).toBe(true);
    expect(s.commissions.seals).toBe(c.seals);
    expect(s.commissions.open.length).toBe(0);
    const it = SEAL_SHOP.find((x) => x.id === "m_axe")!;
    s.commissions.seals = it.cost[0];
    const before = yieldMult(computeMods(s), "forestry");
    expect(buySeal(s, "m_axe")).toBe(true);
    expect(s.commissions.seals).toBe(0);
    expect(yieldMult(computeMods(s), "forestry")).toBeGreaterThan(before);
    expect(buySeal(s, "m_axe")).toBe(false);
  });

  it("an unanswered commission lapses after a day", () => {
    const s = crafter();
    advanceBulk(s, COMMISSIONS.first + 5);
    const id = s.commissions.open[0].id;
    advanceBulk(s, COMMISSIONS.lasts + 10);
    expect(s.commissions.open.some((c) => c.id === id)).toBe(false);
  }, 20000); // over a day of bulk advance
});

describe("saving the late game", () => {
  it("round-trips through a save", () => {
    const s = camp();
    setLevel(s, "combat", 60);
    setLevel(s, "smithing", 60);
    s.stats.bestZone = 2;
    s.mastery.cooking = 4567;
    s.works.hall = { stage: 1, given: { starwood_plank: 20 } };
    s.commissions.seals = 7;
    s.commissions.bought.m_pick = 2;
    advanceBulk(s, Math.max(HUNTS.first, COMMISSIONS.first) + 5);
    expect(s.hunts.elite).toBeTruthy();
    s.hunts.trophies = 4;
    const raw = JSON.parse(JSON.stringify(serialize(s, 5000)));
    const { state, issues } = sanitizeSave(migrate(raw).save, 5000);
    expect(issues).toEqual([]);
    expect(state.mastery).toEqual({ cooking: 4567 });
    expect(state.works).toEqual(s.works);
    expect(state.hunts.elite?.name).toBe(s.hunts.elite!.name);
    expect(state.hunts.trophies).toBe(4);
    expect(state.commissions.seals).toBe(7);
    expect(state.commissions.bought).toEqual({ m_pick: 2 });
    expect(state.commissions.open.map((c) => c.items)).toEqual(s.commissions.open.map((c) => c.items));
  });

  it("drops what it doesn't know", () => {
    const { state, issues } = sanitizeSave(
      { saveVersion: 7, works: { castle: { stage: 1 }, hall: { stage: 9, given: { oak_log: 5 } } }, mastery: { cooking: -5, nope: 1 }, commissions: { bought: { m_axe: 99 } } },
      0,
    );
    expect(state.works.castle).toBeUndefined();
    expect(state.works.hall.stage).toBe(3);
    expect(state.works.hall.given).toEqual({});
    expect(state.mastery).toEqual({});
    expect(state.commissions.bought.m_axe).toBe(3);
    expect(issues.length).toBeGreaterThan(3);
  });
});
