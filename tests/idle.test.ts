import { describe, expect, it } from "vitest";
import { newGame } from "../src/engine/state";
import type { GameState } from "../src/engine/state";
import { buildings, itemById } from "../src/engine/content";
import { advance, currentRecipe, helperCrafts, stalled, unlockedRecipes } from "../src/engine/sim";
import { autoRate, computeMods, globalMult } from "../src/engine/modifiers";
import { D } from "../src/engine/num";
import { SLEEP_AFTER, WAKE_AFTER, newNap, stepNap } from "../src/render/naps";
import type { Nap } from "../src/render/naps";

const CREWS: [string, string][] = [["joinery", "bench_apprentice"], ["smithing", "forge_hand"], ["cooking", "kitchen_hand"], ["brewing", "brewer"]];

// only the one crafter has helpers, so nothing else moves the stock during a tick
function camp(skill: string, helpers: number, level = 60): GameState {
  const s = newGame(0);
  for (const b of buildings) if (b.maxLevel === 1) s.buildings[b.id] = 1;
  for (const k of Object.keys(s.skills)) s.skills[k].level = level;
  s.upgrades[CREWS.find((c) => c[0] === skill)![1]] = helpers;
  s.gold = D(0);
  return s;
}

/** A small seeded generator, so a failing state can be found again. */
function dice(seed: number): () => number {
  return () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
}

describe("stalled", () => {
  it.each(CREWS)("says %s is stalled exactly when a tick makes nothing", (skill) => {
    const seen = { made: 0, short: 0, held: 0 };
    for (let seed = 1; seed <= 600; seed++) {
      const roll = dice(seed * 7919);
      const s = camp(skill, 4, 1 + Math.floor(roll() * 90));
      const open = unlockedRecipes(s, skill);
      s.selection[skill] = roll() < 0.6 ? "auto" : open[Math.floor(roll() * open.length)].id;
      // stock anything from nothing, through part of a craft, to plenty
      for (const r of open)
        for (const id of [...Object.keys(r.inputs), r.output.item]) {
          const p = roll();
          if (itemById.has(id)) s.inventory[id] = D(p < 0.5 ? 0 : p < 0.65 ? roll() : p < 0.9 ? Math.floor(roll() * 12) : 5000);
          else for (const fuel of ["pine_log", "coal"]) s.inventory[fuel] = D(p < 0.5 ? 0 : p < 0.7 ? roll() : 500);
        }
      if (roll() < 0.3) for (const b of buildings) if (roll() < 0.5) delete s.buildings[b.id];
      // the kitchen and brewery have to stay up, or there's no crew to stall
      s.buildings.kitchen = s.buildings.brewhouse = s.buildings.forge = 1;
      const why = stalled(s, skill);
      const before = helperCrafts(s, skill);
      advance(s, 0.1);
      const made = helperCrafts(s, skill) > before;
      expect({ seed, stalled: why !== null }).toEqual({ seed, stalled: !made });
      seen[why ? why.why : "made"]++;
    }
    expect(seen.made).toBeGreaterThan(50);
    expect(seen.short).toBeGreaterThan(20);
  });

  it("names the missing ingredient for a recipe picked by hand", () => {
    const s = camp("smithing", 2);
    const bar = unlockedRecipes(s, "smithing")[0];
    s.selection.smithing = bar.id;
    for (const id of Object.keys(bar.inputs)) if (id !== "fuel") s.inventory[id] = D(0);
    s.inventory.pine_log = D(100);
    expect(stalled(s, "smithing")).toEqual({ why: "short", item: Object.keys(bar.inputs).find((i) => i !== "fuel") });
  });

  it("says when auto is keeping the stock for something", () => {
    const s = camp("joinery", 2, 1);
    delete s.buildings.watchtower;
    s.selection.joinery = "auto";
    // an order wants the logs themselves, and there are only just enough for it
    s.orders.open = [{ who: "Marra", item: "pine_log", qty: 10 } as GameState["orders"]["open"][number]];
    s.inventory.pine_log = D(10);
    expect(currentRecipe(s, "joinery")).toBeUndefined();
    expect(stalled(s, "joinery")).toEqual({ why: "held", item: "pine_log" });
  });

  it("has nothing to say without helpers", () => {
    const s = camp("cooking", 0);
    expect(stalled(s, "cooking")).toBeNull();
  });
});

/** Run a crafter as the game does, ten ticks a second, adding `supply` of its first input each second. */
function run(s: GameState, skill: string, secs: number, supply: number, nap: Nap, t0 = 0): { asleep: number; t: number } {
  const [input] = Object.keys(currentRecipe(s, skill)?.inputs ?? unlockedRecipes(s, skill)[0].inputs);
  let asleep = 0;
  let t = t0;
  for (let i = 0; i < secs * 10; i++) {
    t += 0.1;
    if (supply) s.inventory[input] = (s.inventory[input] ?? D(0)).add(supply * 0.1);
    advance(s, 0.1);
    stepNap(nap, t, 0.1, helperCrafts(s, skill));
    if (nap.asleep) asleep++;
  }
  return { asleep, t };
}

describe("naps", () => {
  it.each(["picked", "auto"])("keeps a crafter at work on a trickle, recipe %s", (mode) => {
    const s = camp("joinery", 4, 1);
    for (const b of buildings) s.buildings[b.id] = 1;
    const plank = unlockedRecipes(s, "joinery")[0];
    s.selection.joinery = mode === "auto" ? "auto" : plank.id;
    const [[input, qty]] = Object.entries(plank.inputs);
    const m = computeMods(s);
    const supply = autoRate(m, "joinery") * globalMult(m) * qty * 0.3;
    s.inventory[input] = D(0);
    // by stock alone it looks stalled almost all the time
    expect(stalled(s, "joinery")).not.toBeNull();
    // once the first whole craft has come in
    const nap = newNap(0, 0);
    const { t } = run(s, "joinery", 15, supply, nap);
    expect(run(s, "joinery", 120, supply, nap, t).asleep).toBe(0);
  });

  it("nods off with nothing to work with, and wakes once work keeps coming", () => {
    const s = camp("joinery", 4, 1);
    for (const b of buildings) s.buildings[b.id] = 1;
    s.selection.joinery = unlockedRecipes(s, "joinery")[0].id;
    s.inventory.pine_log = D(0);
    const nap = newNap(0, 0);
    let { t } = run(s, "joinery", 10, 0, nap);
    expect(nap).toMatchObject({ asleep: true, level: 1 });
    const work = nap.work;
    ({ t } = run(s, "joinery", 5, 0, nap, t));
    expect(nap.work).toBe(work);
    s.inventory.pine_log = D(1e6);
    ({ t } = run(s, "joinery", WAKE_AFTER - 0.2, 0, nap, t));
    expect(nap.asleep).toBe(true);
    run(s, "joinery", 2, 0, nap, t);
    expect(nap).toMatchObject({ asleep: false, level: 0 });
    // their clock carries on from where it stopped, so nobody jumps
    expect(nap.work).toBeGreaterThan(work);
    expect(nap.work - work).toBeLessThan(2);
  });

  it("isn't woken by one scrap that's used up at once", () => {
    const nap = newNap(0, 0);
    let count = 0;
    for (let i = 1; i <= 200; i++) {
      // one tick's work, again long after the first
      if (i === 100 || i === 100 + Math.round((SLEEP_AFTER + 1) * 10)) count++;
      stepNap(nap, i / 10, 0.1, count);
    }
    expect(nap.asleep).toBe(true);
  });
});
