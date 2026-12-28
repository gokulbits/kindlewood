// Balance properties of the late game: great works, elite hunts, commissions, mastery, Deepwild goods.
import { describe, expect, it } from "vitest";
import { D } from "../src/engine/num";
import { newGame } from "../src/engine/state";
import type { GameState } from "../src/engine/state";
import { buildings, skills, foods, zoneAt } from "../src/engine/content";
import { FARM } from "../src/engine/farm";
import { computeMods, globalMult, xpMult } from "../src/engine/modifiers";
import { combatStats, enemyDps, fightOdds, foodHealAvailable } from "../src/engine/combat";
import { itemPrice, unlockedRecipes } from "../src/engine/sim";
import { useItem } from "../src/engine/buffs";
import { HUNTS, TRAITS, eliteFoe, eliteGold, huntOdds, startHunt, tickHunts } from "../src/engine/hunts";
import { WORKS, contribute, workById, workGold, workLoad, workNeeds, workRemaining } from "../src/engine/works";
import { COMMISSIONS, bestCraftWorth, chainRate, commissionGold, tickCommissions } from "../src/engine/commissions";
import { MASTERY, rankCost } from "../src/engine/mastery";
import { MAX_LEVEL, xpForLevel } from "../src/engine/xp";

/** A kitted-out camp with every skill at `level` and as many helpers as it has slots for. */
function camp(level: number, embers = 0, seeds = 0): GameState {
  const s = newGame(0);
  for (const b of ["quarry", "dock", "farmstead", "forge", "kitchen", "training_yard", "herb_garden", "brewhouse"]) s.buildings[b] = 1;
  s.buildings.fields = 8;
  for (const b of ["lumber_shed", "sawmill", "smelter"]) s.buildings[b] = 6;
  for (const t of ["hatchet", "pickaxe", "rod"]) s.inventory[`emberite_${t}`] = D(1);
  for (const k of skills) s.skills[k.id] = { level, xp: xpForLevel(level) };
  const slots = [1, 9, 20, 32, 47, 61, 76, 91].filter((x) => x <= level).length;
  for (const h of ["woodcutter", "bench_apprentice", "miner", "angler", "forge_hand", "farmhand", "kitchen_hand", "herbalist", "brewer"]) s.upgrades[h] = slots;
  s.prestige.embersEarned = D(embers);
  s.grove.seedsEarned = D(seeds);
  s.clockHour = 12;
  s.combat.zone = null;
  return s;
}

function fighter(level: number, gear: string, bestZone: number): GameState {
  const s = camp(level);
  s.inventory[`${gear}_sword`] = D(1);
  s.inventory[`${gear}_mail`] = D(1);
  s.inventory.stormray = D(1000);
  s.upgrades.sparring = 15;
  s.stats.bestZone = bestZone;
  return s;
}

const elite = (zone: number, trait: string) => ({ name: "Test", zone, look: "", trait, left: HUNTS.stays, done: 0 });
const COUNTER: Record<string, string> = { ironhide: "ember_brew", savage: "potato_bake", venom: "frost_feast", crushing: "trout_stew" };

describe("great works cost", () => {
  /** hours of helper work for the slowest good of a stage */
  const hours = (s: GameState, id: string, stage: number) => {
    const m = computeMods(s);
    return Math.max(...Object.entries(workById.get(id)!.stages[stage].items).map(([it, n]) => (n * workLoad(m, it)) / chainRate(s, m, it) / 3600));
  };

  it("every stage is hours of work once its goods are in reach, never minutes or weeks", () => {
    for (const w of WORKS)
      for (const [stage, level, lo, hi] of [[0, 62, 0.5, 4], [1, 76, 1, 10], [2, 90, 2, 24]]) {
        const h = hours(camp(level), w.id, stage);
        expect(h, `${w.id} ${stage}`).toBeGreaterThan(lo);
        expect(h, `${w.id} ${stage}`).toBeLessThan(hi);
      }
  });

  it("asks a camp full of embers and seeds for the same hours as one without", () => {
    for (const w of WORKS) for (const stage of [0, 1, 2]) expect(hours(camp(90, 1e6, 40), w.id, stage) / hours(camp(90), w.id, stage)).toBeCloseTo(1, 1);
    const m = computeMods(camp(90, 1e6, 40));
    expect(workGold(m, WORKS[0].stages[0]).div(WORKS[0].stages[0].gold).toNumber()).toBeCloseTo(m.ember * m.seed, 0);
  });

  it("the share handed over survives growing embers, and old saves keep theirs", () => {
    const s = camp(62);
    const st = WORKS[0].stages[0];
    const item = Object.keys(st.items)[0];
    s.works.lighthouse = { stage: 0, given: { ...st.items, [item]: st.items[item] / 2 } };
    s.prestige.embersEarned = D(5000);
    expect([...workRemaining(WORKS[0], s.works.lighthouse)]).toEqual([[item, st.items[item] / 2]]);
    const load = workLoad(computeMods(s), item);
    expect(workNeeds(s).get(item)).toBe((st.items[item] / 2) * load);
    // part of a load stays in the stockroom
    s.inventory[item] = D(load * 2.5);
    expect(contribute(s, "lighthouse")).toBe(load * 2);
    expect(s.inventory[item].toNumber()).toBeCloseTo(load * 0.5, 3);
  });

  it("no stage pays only in farm plots, and there is room for the plots it gives", () => {
    for (const w of WORKS)
      for (const st of w.stages) {
        expect(st.effects.some((e) => e.type !== "farmPlots"), st.name).toBe(true);
      }
    const plots = WORKS.flatMap((w) => w.stages).flatMap((st) => st.effects).reduce((n, e) => n + (e.type === "farmPlots" ? e.add : 0), 0);
    const fields = buildings.find((b) => b.id === "fields")!;
    expect(FARM.basePlots + fields.maxLevel + plots).toBeLessThanOrEqual(FARM.maxPlots);
  });
});

describe("elite hunts", () => {
  const stages: [number, string, number][] = [[62, "glimmer", 5], [75, "emberite", 6], [84, "starmetal", 6], [99, "aether", 8]];

  it("the right meal or potion wins a fair fight, in minutes rather than seconds", () => {
    for (const [level, gear, zone] of stages)
      for (const t of TRAITS) {
        const s = fighter(level, gear, zone);
        const z = zoneAt(zone)!.level <= level ? zone : zone - 1;
        s.inventory[COUNTER[t.id]] = D(1);
        expect(useItem(s, COUNTER[t.id])).toBeNull();
        const o = huntOdds(s, elite(z, t.id));
        expect(o.ready, `${level} ${t.id}`).toBe(true);
        expect(o.killTime, `${level} ${t.id}`).toBeGreaterThan(120);
        expect(o.killTime, `${level} ${t.id}`).toBeLessThan(900);
      }
  });

  it("a full larder doesn't make up for ignoring the trait", () => {
    for (const [level, gear, zone] of stages.slice(1)) {
      const s = fighter(level, gear, zone);
      s.inventory.stormray = D(1e9);
      for (const t of TRAITS) {
        const o = huntOdds(s, elite(zone, t.id));
        if (t.id === "ironhide") expect(o.killTime).toBeGreaterThan(300);
        else expect(o.ready, `${level} ${t.id}`).toBe(false);
      }
    }
  });

  it("fights the same in small ticks as in one offline stretch", () => {
    const run = (dt: number) => {
      const s = fighter(75, "emberite", 6);
      s.hunts.elite = elite(6, "savage");
      startHunt(s);
      for (let t = 0; t < 60 && s.hunts.hunting; t += dt) tickHunts(s, dt, computeMods(s));
      return s;
    };
    const [a, b] = [run(0.1), run(20)];
    expect(a.hunts.hunting).toBe(false);
    expect(b.hunts.hunting).toBe(false);
    expect(b.hunts.elite!.done).toBeCloseTo(a.hunts.elite!.done, 3);
  });

  it("pays better than the same time spent on ordinary fights, and a bounty worth noticing", () => {
    for (const [level, gear, zone] of stages) {
      const s = fighter(level, gear, zone);
      const m = computeMods(s);
      const z = zoneAt(zone)!.level <= level ? zone : zone - 1;
      const e = elite(z, "savage");
      const st = combatStats(s, m);
      const o = fightOdds(st, zoneAt(z)!);
      const usual = (zoneAt(z)!.xp * xpMult(m, "combat") * huntOdds(s, e).killTime) / o.cycle;
      expect(eliteFoe(e).xp * xpMult(m, "combat")).toBeGreaterThan(usual);
      expect(eliteGold(s, e, m)).toBeGreaterThanOrEqual(bestCraftWorth(s, m) * HUNTS.bountySeconds);
      expect(enemyDps(eliteFoe(e), st.defense)).toBeGreaterThan(0);
    }
  });
});

describe("commissions keep up with the camp", () => {
  const draw = (s: GameState) => {
    s.commissions.open = [];
    s.commissions.refill = 0;
    tickCommissions(s, 0.001);
    return s.commissions.open[0];
  };

  it("ask a heavily prestiged camp for real work, not a second of it", () => {
    const s = camp(70, 1e6);
    const m = computeMods(s);
    expect(globalMult(m)).toBeGreaterThan(1e4);
    for (let i = 0; i < 20; i++) for (const x of draw(s).items) expect(x.qty / chainRate(s, m, x.item)).toBeGreaterThan(COMMISSIONS.workSeconds * 0.7);
  });

  it("pay in step with Deepwild goods once those are open", () => {
    const s = camp(99);
    s.stats.bestZone = 8;
    const m = computeMods(s);
    expect(unlockedRecipes(s, "joinery").some((r) => r.id === "deep_joinery_3")).toBe(true);
    expect(chainRate(s, m, "deep_joinery_3")).toBeGreaterThan(0);
    // a tier not reached yet can't be supplied
    expect(chainRate(s, m, "deep_joinery_4")).toBe(0);
    let gold = D(0);
    for (let i = 0; i < 40; i++) gold = gold.add(commissionGold(s, draw(s)));
    const best = chainRate(s, m, "deep_joinery_3") * itemPrice(s, m, "deep_joinery_3").toNumber();
    expect(gold.div(40).toNumber() / best / 60).toBeGreaterThan(15);
  });
});

describe("after 99", () => {
  it("a mastery rank comes within days at first and the last ones stay a long goal", () => {
    const x99 = xpForLevel(MAX_LEVEL);
    expect(rankCost(0) / x99).toBeLessThan(0.06);
    let all = 0;
    for (let r = 0; r < MASTERY.maxRank; r++) all += rankCost(r) / x99;
    expect(all).toBeGreaterThan(30);
    expect(all).toBeLessThan(100);
  });

  it("the fighter can eat Deepwild eels", () => {
    const s = camp(99);
    s.inventory.deep_fishing_2 = D(10);
    expect(foodHealAvailable(s, computeMods(s))).toBeGreaterThan(0);
    for (let i = 1; i < foods.length; i++) expect(foods[i].heal!).toBeGreaterThanOrEqual(foods[i - 1].heal!);
  });
});
