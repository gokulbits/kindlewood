import { describe, expect, it } from "vitest";
import { D } from "../src/engine/num";
import { newGame } from "../src/engine/state";
import type { GameState } from "../src/engine/state";
import { advance, advanceBulk, clickGather } from "../src/engine/sim";
import { autoRate, clickPower, computeMods, yieldMult } from "../src/engine/modifiers";
import { clickAttack, combatStatus } from "../src/engine/combat";
import { plotCount, ripePlots } from "../src/engine/farm";
import { MAX_DOSES, useItem } from "../src/engine/buffs";
import { collectExpedition, crewSlots, haulOf, sendExpedition } from "../src/engine/expeditions";
import { chestReady, claimTask, dayKey, openChest, taskProgress, tickDaily } from "../src/engine/daily";
import { migrate } from "../src/save/migrations";
import { sanitizeSave, serialize } from "../src/save/schema";
import { levelForXp, levelProgress, xpTable } from "../src/engine/xp";

const clickPowerOf = (s: GameState) => clickPower(computeMods(s), "herbalism") * yieldMult(computeMods(s), "herbalism");

function homestead(): GameState {
  const s = newGame(0);
  for (const b of ["quarry", "dock", "farmstead", "forge", "kitchen", "training_yard", "herb_garden", "brewhouse"]) s.buildings[b] = 1;
  return s;
}

describe("farming", () => {
  it("crops ripen on their own and wait for a tap without farmhands", () => {
    const s = homestead();
    expect(clickGather(s, "farming")?.tended).toBe(true);
    expect(s.farm.plots.length).toBe(plotCount(computeMods(s)));
    expect(s.farm.plots.every((p) => p.crop === "wheat")).toBe(true);
    advanceBulk(s, 3600);
    expect(ripePlots(s)).toBe(s.farm.plots.length);
    expect(s.inventory.wheat?.toNumber() ?? 0).toBe(0);
    const r = clickGather(s, "farming")!;
    expect(r.tended).toBe(false);
    expect(r.qty.toNumber()).toBeGreaterThan(0);
    expect(s.inventory.wheat.toNumber()).toBeGreaterThan(0);
    expect(s.skills.farming.xp).toBeGreaterThan(0);
    expect(ripePlots(s)).toBe(0);
  });

  it("farmhands harvest and replant, offline included", () => {
    const s = homestead();
    s.upgrades.farmhand = 1;
    advanceBulk(s, 4 * 3600);
    expect(s.inventory.wheat?.toNumber() ?? 0).toBeGreaterThan(100);
    expect(s.farm.plots.every((p) => p.crop && p.grown < 1)).toBe(true);
  });

  it("the Fields building adds plots", () => {
    const s = homestead();
    s.buildings.fields = 3;
    advance(s, 0.1);
    expect(s.farm.plots.length).toBe(7);
  });
});

describe("herbs", () => {
  it("come up two to a pick, by hand and from herbalists", () => {
    const s = homestead();
    const r = clickGather(s, "herbalism");
    expect(r?.item).toBe("mint");
    expect(r?.qty.toNumber()).toBeCloseTo(2 * clickPowerOf(s), 6);
    s.upgrades.herbalist = 1;
    const before = s.inventory.mint?.toNumber() ?? 0;
    advance(s, 10);
    const per = autoRate(computeMods(s), "herbalism") * 10 * 2;
    expect((s.inventory.mint?.toNumber() ?? 0) - before).toBeGreaterThan(per * 0.5);
  });
});

describe("meals and potions", () => {
  it("give a boost that runs only while playing, and stacks up to a cap", () => {
    const s = homestead();
    s.inventory.mint_tonic = D(5);
    expect(useItem(s, "mint_tonic")).toBeNull();
    expect(s.inventory.mint_tonic.toNumber()).toBe(4);
    const base = s.buffs[0].left;
    for (let i = 0; i < 4; i++) useItem(s, "mint_tonic");
    expect(s.buffs.length).toBe(1);
    expect(s.buffs[0].left).toBe(base * MAX_DOSES);
    // offline: no countdown and no effect
    s.clockHour = null;
    advance(s, 60);
    expect(s.buffs[0].left).toBe(base * MAX_DOSES);
    const off = computeMods(s).get("xpMult", "herbalism");
    s.clockHour = 12;
    expect(computeMods(s).get("xpMult", "herbalism")).toBeGreaterThan(off);
    advance(s, 60);
    expect(s.buffs[0].left).toBeCloseTo(base * MAX_DOSES - 60);
  });

  it("can't be used without one in stock, and plain items can't be eaten", () => {
    const s = homestead();
    expect(useItem(s, "mint_tonic")).toMatch(/no Mint/);
    s.inventory.pine_log = D(5);
    expect(useItem(s, "pine_log")).not.toBeNull();
  });
});

describe("expeditions", () => {
  it("send, come back after the trip, and pay out once", () => {
    const s = homestead();
    s.stats.bestZone = 1;
    expect(sendExpedition(s, "hollow_deep", 1)).toMatch(/hasn't reached/);
    expect(sendExpedition(s, "barrow_fens", 4)).toBeNull();
    expect(sendExpedition(s, "old_road", 1)).toMatch(/already out/);
    expect(crewSlots(computeMods(s))).toBe(1);
    const expect1 = haulOf(s, s.expeditions.trips[0]);
    advanceBulk(s, 3 * 3600);
    expect(collectExpedition(s, 0)).toBeNull();
    advanceBulk(s, 3600);
    const gold = s.gold;
    const haul = collectExpedition(s, 0)!;
    expect(haul.gold.toNumber()).toBe(expect1.gold.toNumber());
    expect(s.gold.sub(gold).toNumber()).toBeCloseTo(haul.gold.toNumber());
    expect(s.inventory.maple_log?.toNumber() ?? 0).toBeGreaterThan(0);
    expect(s.expeditions.trips.length).toBe(0);
  });

  it("the Trail Lodge adds crews", () => {
    const s = homestead();
    s.buildings.trail_lodge = 2;
    expect(crewSlots(computeMods(s))).toBe(3);
  });
});

describe("daily tasks", () => {
  const day = (d: number) => new Date(2026, 11, d, 12).getTime();

  it("set three tasks a day; claiming all opens the chest and grows the streak", () => {
    const s = homestead();
    expect(tickDaily(s, day(1))).toBe(true);
    expect(s.daily.tasks.length).toBe(3);
    expect(tickDaily(s, day(1))).toBe(false);
    for (const t of s.daily.tasks) {
      if (t.kind === "xp") s.daily.xp[t.skill!] = t.target;
      else if (t.kind === "kills") s.stats.kills += t.target;
      else if (t.kind === "crafts") s.stats.crafts += t.target;
      else s.stats.clicks += t.target;
      expect(taskProgress(s, t)).toBe(t.target);
    }
    expect(chestReady(s)).toBe(false);
    for (let i = 0; i < 3; i++) expect(claimTask(s, i)).not.toBeNull();
    expect(claimTask(s, 0)).toBeNull();
    expect(openChest(s)?.streak).toBe(1);
    expect(openChest(s)).toBeNull();

    // the next day carries the streak on; skipping one resets it
    tickDaily(s, day(2));
    s.daily.tasks.forEach((t) => (t.claimed = true));
    expect(openChest(s)?.streak).toBe(2);
    tickDaily(s, day(4));
    expect(s.daily.streak).toBe(0);
    expect(s.daily.day).toBe(dayKey(day(4)));
  });

  it("count XP earned today", () => {
    const s = homestead();
    tickDaily(s, day(1));
    clickGather(s, "forestry");
    expect(s.daily.xp.forestry).toBeGreaterThan(0);
  });
});

describe("save v6", () => {
  it("round-trips farm, boosts, trips and tasks", () => {
    const s = homestead();
    s.stats.bestZone = 2;
    s.upgrades.farmhand = 2;
    s.inventory.mint_tonic = D(2);
    s.clockHour = 12;
    useItem(s, "mint_tonic");
    sendExpedition(s, "cinder_pass", 12);
    tickDaily(s, Date.now());
    advance(s, 30);
    const raw = JSON.parse(JSON.stringify(serialize(s, Date.now())));
    const { state, issues } = sanitizeSave(migrate(raw).save, Date.now());
    expect(issues).toEqual([]);
    expect(state.farm.plots.length).toBe(s.farm.plots.length);
    expect(state.farm.plots[0].crop).toBe(s.farm.plots[0].crop);
    expect(state.buffs[0].item).toBe("mint_tonic");
    expect(state.expeditions.trips[0].dest).toBe("cinder_pass");
    expect(state.expeditions.trips[0].seed).toBe(s.expeditions.trips[0].seed);
    expect(state.daily.tasks.length).toBe(3);
  });

  it("drops junk instead of trusting it", () => {
    const s = homestead();
    const raw = JSON.parse(JSON.stringify(serialize(s, Date.now())));
    raw.farm = { plots: [{ crop: "gold_bar", grown: 9 }] };
    raw.buffs = [{ item: "pine_log", left: 1e9 }];
    raw.expeditions = { sent: 1, trips: [{ dest: "moon", hours: 1, left: 0, seed: 1 }] };
    const { state, issues } = sanitizeSave(raw, Date.now());
    expect(state.farm.plots[0].crop).toBeNull();
    expect(state.buffs.length).toBe(0);
    expect(state.expeditions.trips.length).toBe(0);
    expect(issues.length).toBeGreaterThan(0);
  });

  it("v5 saves come up with an empty homestead", () => {
    const s = newGame(0);
    const raw = JSON.parse(JSON.stringify(serialize(s, Date.now())));
    raw.saveVersion = 5;
    delete raw.farm;
    delete raw.buffs;
    delete raw.expeditions;
    delete raw.daily;
    const m = migrate(raw);
    expect(m.from).toBe(5);
    const { state } = sanitizeSave(m.save, Date.now());
    expect(state.farm.plots).toEqual([]);
    expect(state.daily.streak).toBe(0);
  });

  it("v5 saves keep their levels on the slower curve", () => {
    const s = newGame(0);
    const raw = JSON.parse(JSON.stringify(serialize(s, Date.now())));
    raw.saveVersion = 5;
    const old = xpTable(4);
    // a level 40 woodcutter halfway to 41, and a maxed miner, on the old curve
    raw.skills.forestry = { level: 40, xp: (old[40] + old[41]) / 2 };
    raw.skills.mining = { level: 99, xp: old[99] + 1000 };
    delete raw.farm;
    delete raw.buffs;
    delete raw.expeditions;
    delete raw.daily;
    const { state, issues } = sanitizeSave(migrate(raw).save, Date.now());
    expect(issues).toEqual([]);
    expect(state.skills.forestry.level).toBe(40);
    expect(levelForXp(state.skills.forestry.xp)).toBe(40);
    expect(levelProgress(state.skills.forestry.xp)).toBeCloseTo(0.5, 1);
    expect(state.skills.mining.level).toBe(99);
  });
});

describe("fighter rest", () => {
  function fighter(): GameState {
    const s = homestead();
    s.skills.combat = { level: 30, xp: 0 };
    s.inventory.sunfish = D(1e6);
    s.combat.zone = "briar_thicket";
    return s;
  }

  it("stops for a rest after a stretch of fighting, and no fights happen meanwhile", () => {
    const s = fighter();
    advance(s, 599);
    expect(s.combat.rest).toBe(0);
    advance(s, 2);
    expect(s.combat.rest).toBeGreaterThan(200);
    expect(combatStatus(s)).toBe("tired");
    const kills = s.stats.kills;
    expect(clickAttack(s)).toBeNull();
    advance(s, 200);
    expect(s.stats.kills).toBe(kills);
    advance(s, 60);
    expect(s.combat.rest).toBe(0);
    expect(s.stats.kills).toBeGreaterThan(kills);
  });

  it("goes through rounds of fighting and resting offline", () => {
    const s = fighter();
    advanceBulk(s, 8 * 3600);
    const fought = s.stats.kills;
    const t = fighter();
    t.combat.stamina = 1e9; // never tires, for comparison
    advanceBulk(t, 8 * 3600);
    const share = fought / t.stats.kills;
    expect(share).toBeGreaterThan(0.6);
    expect(share).toBeLessThan(0.8);
  });

  it("time away from the arena counts as rest", () => {
    const s = fighter();
    advance(s, 300);
    s.combat.zone = null;
    advance(s, 120);
    expect(s.combat.stamina).toBeCloseTo(600);
  });
});
