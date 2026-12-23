import { describe, expect, it } from "vitest";
import { FUEL, itemById, recipes, skills } from "../src/engine/content";
import { newGame } from "../src/engine/state";
import { playIdle } from "./balance/bot";
import { check, checkCurve, checkRekindle, checkReplant, curveTable, fitPace, paceTrials, report } from "./balance/report";
import { curveSim } from "./balance/sims";
import type { Curve } from "./balance/sims";

const even = (level: number) => Object.fromEntries(skills.map((k) => [k.id, level]));
/** A run with every skill right on target. */
function goodCurve(): Curve {
  const at = (hour: number, level: number) => ({ hour, levels: even(level), lifetimeGold: 0 });
  return { marks: [at(1, 18), at(24, 42), at(168, 68), at(336, 78), at(62 * 24, 99)], crafts: [], day99: even(58), day99Guess: even(58) };
}

describe("balance report", () => {
  it("passes a run that's on target", () => {
    expect(checkCurve(goodCurve()).filter((c) => !c.ok)).toEqual([]);
  });

  it("flags a stuck skill and says what it's waiting for", () => {
    const c = goodCurve();
    c.marks[2].levels.brewing = 60;
    c.marks[3].levels.brewing = 61;
    c.crafts.push({ from: 168, to: 336, skill: "brewing", idle: 0.98, short: { emberpepper: 0.9 } });
    const bad = checkCurve(c).filter((x) => !x.ok);
    expect(bad.map((x) => x.name)).toContain("brewing stalls, day 7 to day 14");
    expect(bad.find((x) => x.name.startsWith("brewing stalls"))?.hint).toContain("emberpepper");
  });

  it("flags a skill that reaches 99 early or never", () => {
    const c = goodCurve();
    c.day99.smithing = 45;
    delete c.day99.cooking;
    expect(checkCurve(c).filter((x) => !x.ok).map((x) => x.name)).toEqual(["smithing reaches 99", "cooking reaches 99"]);
  });

  it("checks prestige timing, including a run that never gets there", () => {
    expect(checkRekindle({ at: [1, 11, 21], embers: 1 }).every((c) => c.ok)).toBe(true);
    expect(checkRekindle({ at: [1, 11, 41], embers: 1 }).some((c) => !c.ok)).toBe(true);
    expect(checkRekindle({ at: [], embers: 0 })[0]).toMatchObject({ ok: false, got: "never" });
    expect(checkReplant({ at: [7, 12.5], seeds: 2 }).every((c) => c.ok)).toBe(true);
  });

  it("shows the change from a baseline", () => {
    const now = goodCurve();
    now.marks[1].levels.forestry = 45;
    expect(curveTable(now, goodCurve())).toContain("45 (+3)");
    expect(report({ curve: now })).toContain("on target");
    expect(check({})).toEqual([]);
  });
});

describe("pace tuning", () => {
  it("tries each skill at several paces without moving them all together", () => {
    const start = Object.fromEntries(skills.map((k) => [k.id, 1]));
    const trials = paceTrials(start, 5, 0.2);
    for (const k of skills) expect(new Set(trials.map((t) => t[k.id])).size).toBe(5);
    for (const t of trials) {
      expect(Object.values(t).some((p) => p > 1)).toBe(true);
      expect(Object.values(t).some((p) => p < 1)).toBe(true);
    }
  });

  it("finds the pace that lands on the goal", () => {
    // day 58 at pace 0.5, 10 days sooner for each e-fold
    const day = (p: number) => 58 - 10 * Math.log(p / 0.5);
    const tries = [0.4, 0.45, 0.55].map((pace) => ({ pace, day: day(pace) }));
    expect(fitPace(tries, 58, 0.2)).toBeCloseTo(0.5, 2);
  });

  it("aims inside a sudden jump instead of averaging past it", () => {
    const tries = [{ pace: 0.1, day: 64 }, { pace: 0.112, day: 52 }, { pace: 0.12, day: 52 }, { pace: 0.13, day: 51 }];
    const p = fitPace(tries, 58, 0.2);
    expect(p).toBeGreaterThan(0.1);
    expect(p).toBeLessThan(0.112);
  });

  it("falls back to the closest run when more XP doesn't look faster", () => {
    expect(fitPace([{ pace: 0.4, day: 50 }, { pace: 0.6, day: 57 }], 58, 0.2)).toBe(0.6);
  });
});

describe("balance simulations", () => {
  it("records what crafters wait for", { timeout: 60_000 }, () => {
    const c = curveSim(1 / 6);
    expect(c.marks.at(-1)?.hour).toBe(4);
    const cook = c.crafts.find((x) => x.skill === "cooking")!;
    expect(cook.idle).toBeGreaterThan(0);
    expect(Object.keys(cook.short).length).toBeGreaterThan(0);
  });

  it("plays the same whether or not it's being watched", { timeout: 60_000 }, () => {
    const a = newGame(0);
    const b = newGame(0);
    for (const s of [a, b]) s.upgrades.woodcutter = 1;
    playIdle(a, 3600, 1800);
    playIdle(b, 3600, 1800, () => {});
    expect(b.skills.forestry.xp).toBe(a.skills.forestry.xp);
    expect(b.gold.eq(a.gold)).toBe(true);
  });
});

describe("craft prices", () => {
  it("pays at least a quarter more than the ingredients would sell for", () => {
    const poor = recipes.filter((r) => {
      const cost = Object.entries(r.inputs).reduce((sum, [id, q]) => sum + (id === FUEL ? 0 : itemById.get(id)!.value * q), 0);
      return itemById.get(r.output.item)!.value * r.output.qty < cost * 1.25;
    });
    expect(poor.map((r) => r.id)).toEqual([]);
  });
});
