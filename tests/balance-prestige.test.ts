// Balance rules for prestige and permanent progress: seeds, the Keeper, trials and achievements.
import { describe, expect, it } from "vitest";
import { achievements, combatConfig, groveConfig, skills, trialById, trials } from "../src/engine/content";
import { emberSeeds, embersForSeeds, pendingSeeds, seedMult } from "../src/engine/grove";
import { computeMods, globalMult, helperSlots } from "../src/engine/modifiers";
import { D } from "../src/engine/num";
import { autoRekindle } from "../src/engine/prestige";
import { advanceBulk } from "../src/engine/sim";
import { newGame } from "../src/engine/state";
import { rewardRarity, startTrial, trialGoal, trialMastered } from "../src/engine/trials";

const withSeeds = (n: number) => {
  const s = newGame(0);
  s.grove.seedsEarned = D(n);
  return s;
};

describe("heartseeds", () => {
  it("count in full toward embers at first, then ever less", () => {
    const soft = groveConfig.emberSoftSeeds;
    for (const n of [0, 1, soft]) expect(emberSeeds(n)).toBe(n);
    for (const n of [soft * 2, soft * 10, soft * 1000]) {
      expect(emberSeeds(n)).toBeGreaterThan(emberSeeds(n / 2));
      expect(emberSeeds(n) - emberSeeds(n / 2)).toBeLessThan(soft);
    }
    // the bonus to everything still counts every seed
    expect(seedMult(withSeeds(400))).toBeCloseTo(1 + 400 * groveConfig.perSeed.globalMult);
  });

  // embers come in at about seeds x ember power x ember gain squared. When doubling the seeds sped
  // that up more than it raised the price, replants came every few hours by the end of a month
  it("cost more to double than doubling them speeds a glade up", () => {
    const speed = (n: number) => {
      const s = withSeeds(n);
      const m = computeMods(s);
      return seedMult(s) * (1 + m.get("emberPower")) * (1 + m.get("emberGain")) ** 2;
    };
    for (let n = 1; n < 1e6; n *= 2) expect(embersForSeeds(2 * n).div(embersForSeeds(n)).toNumber()).toBeGreaterThan(2 * (speed(2 * n) / speed(n)));
  });

  it("still take 10K embers for the first", () => {
    const s = newGame(0);
    s.prestige.embersEarned = D(9_999);
    expect(pendingSeeds(s).toNumber()).toBe(0);
    s.prestige.embersEarned = D(10_000);
    expect(pendingSeeds(s).toNumber()).toBe(1);
  });
});

describe("the Tireless Keeper", () => {
  const ready = () => {
    const s = newGame(0);
    s.grove.perks.tireless = 1;
    s.grove.autoRekindle = 0.5;
    s.prestige.embersEarned = D(100);
    s.prestige.cycleGold = D(1e5 * 160 ** 2);
    s.prestige.rekindles = 5;
    return s;
  };

  it("leaves a camp that works by itself, with no more helpers than it has room for", () => {
    const s = ready();
    expect(autoRekindle(s, 120_000)?.toNumber()).toBe(60);
    const m = computeMods(s);
    expect(s.upgrades.miner).toBe(1);
    for (const k of skills) if (k.kind !== "combat") expect(helperSlots(m, k.id)).toBeGreaterThanOrEqual(1);
    const gold = s.stats.lifetimeGold;
    advanceBulk(s, 3600);
    expect(s.stats.lifetimeGold.sub(gold).toNumber()).toBeGreaterThan(100 * globalMult(m));
    expect(s.skills.mining.level).toBeGreaterThan(1);
  });

  it("waits for a trial to finish", () => {
    const s = ready();
    startTrial(s, "still_hands");
    expect(autoRekindle(s, 120_000)).toBeNull();
    expect(s.trials.active?.id).toBe("still_hands");
  });
});

describe("trials", () => {
  const lean = trialById.get("lean_season")!;
  const stomach = trialById.get("iron_stomach")!;

  it("never ask for more than a camp could do", () => {
    for (const t of trials) if (t.goal === "levels" || t.goal === "kills") expect(t.tiers, t.id).toBeGreaterThan(0);
    expect(trialGoal(lean, lean.tiers! - 1).toNumber()).toBeLessThanOrEqual(skills.length * 98 * 0.9);
    const { fightSeconds, restSeconds } = combatConfig.rest;
    const fights = ((stomach.minutes * 60) / combatConfig.respawnSeconds) * (fightSeconds / (fightSeconds + restSeconds));
    expect(trialGoal(stomach, stomach.tiers! - 1).toNumber()).toBeLessThan(fights * 0.9);
  });

  it("stop at their last tier and keep what was won before there was one", () => {
    const s = newGame(0);
    s.prestige.rekindles = 1;
    s.trials.completed.iron_stomach = stomach.tiers! - 1;
    expect(trialMastered(s, stomach)).toBe(false);
    s.trials.completed.iron_stomach = stomach.tiers! + 2;
    expect(startTrial(s, "iron_stomach")).toBe(false);
    expect(computeMods(s).get("attackMult")).toBeCloseTo((stomach.tiers! + 2) * stomach.trophy.add);
    expect(startTrial(s, "bare_hands")).toBe(true);
  });

  it("don't hand out legendary relics for a few early levels", () => {
    let tier = 0;
    while (rewardRarity(tier) < 4) tier++;
    // a first rekindled camp gains about 200 levels in an hour of steady play
    expect(trialGoal(lean, tier).toNumber()).toBeGreaterThan(220);
    expect(trialGoal(lean, 0).toNumber()).toBeLessThan(150);
  });
});

describe("achievements", () => {
  it("that say every skill mean every skill", () => {
    const find = (id: string) => achievements.find((a) => a.id === id)!;
    expect(find("levels_9").value).toBe(skills.length * 99);
    expect(find("skills_2").value).toBe(skills.length);
  });
});
