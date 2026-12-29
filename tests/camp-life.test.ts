import { describe, expect, it } from "vitest";
import { D } from "../src/engine/num";
import { newGame } from "../src/engine/state";
import type { GameState } from "../src/engine/state";
import { advance, build, buildPlan, currentNode, currentRecipe, events } from "../src/engine/sim";
import { MAX_PINS, pinReady, pinView, togglePin, withinReach } from "../src/engine/pins";
import { REGULARS, STEPS, aside, hasKeepsake, hear, keepsakes, regularErrors, untold } from "../src/engine/regulars";
import { DOG, cleanName, errand, lookFor, nameDog, strayAbout } from "../src/engine/dog";
import { deliverOrder, orderReward, tickOrders } from "../src/engine/orders";
import { rekindle } from "../src/engine/prestige";
import { buildings } from "../src/engine/content";
import { WORKS } from "../src/engine/works";
import { xpForLevel } from "../src/engine/xp";
import { sanitizeSave, toSaveText } from "../src/save/schema";
import { migrate } from "../src/save/migrations";

function camp(level: number): GameState {
  const s = newGame(1000);
  for (const b of buildings) if (b.unlocksSkill) s.buildings[b.id] = 1;
  for (const k of Object.keys(s.skills)) s.skills[k] = { level, xp: xpForLevel(level) };
  return s;
}
const reload = (s: GameState) => sanitizeSave(migrate(JSON.parse(toSaveText(s, 2000))).save, 2000);

describe("pinned goals", () => {
  it("turns helpers to what a pin needs, before their usual pick", () => {
    const s = camp(30);
    const usual = currentNode(s, "mining")!.id;
    expect(togglePin(s, { kind: "item", id: "copper_hatchet" })).toBeNull();
    expect(currentNode(s, "mining")!.item).toBe("copper_ore");
    expect(usual).not.toBe(currentNode(s, "mining")!.id);
    s.inventory.copper_ore = D(500);
    s.inventory.coal = D(500);
    s.inventory.pine_log = D(500);
    s.inventory.oak_log = D(500);
    expect(["copper_hatchet", "copper_bar", "pine_plank"]).toContain(currentRecipe(s, "smithing")!.output.item);
  });

  it("comes off by itself once the thing is made", () => {
    const s = camp(10);
    togglePin(s, { kind: "item", id: "copper_hatchet" });
    s.inventory.copper_hatchet = D(1);
    events.length = 0;
    advance(s, 0.1);
    expect(s.pins).toEqual([]);
    expect(events.some((e) => e.type === "pinDone" && e.item === "copper_hatchet")).toBe(true);
    expect(togglePin(s, { kind: "item", id: "copper_hatchet" })).toMatch(/already/);
  });

  it("counts a pinned building once, even when it's next in line anyway", () => {
    const s = newGame(0);
    const next = buildings.find((b) => b.maxLevel === 1)!;
    const plain = [...buildPlan(s)].map(([k, v]) => [k, v.qty]);
    togglePin(s, { kind: "building", id: next.id });
    expect([...buildPlan(s)].map(([k, v]) => [k, v.qty])).toEqual(plain);
    for (const [id, q] of Object.entries(next.items)) s.inventory[id] = D(q);
    s.gold = D(1e9);
    expect(pinReady(s)?.id).toBe(next.id);
    expect(build(s, next.id)).toBe(true);
    expect(s.pins).toEqual([]);
  });

  it("doesn't tie the camp up over goods nobody can make yet", () => {
    const s = camp(5);
    s.works.hall = { stage: 0, given: {} };
    const before = [...buildPlan(s).keys()];
    togglePin(s, { kind: "work", id: "hall" });
    expect(withinReach(s, "frostpine_plank")).toBe(false);
    expect([...buildPlan(s).keys()]).toEqual(before);
    expect(pinView(s, s.pins[0]).holdup).toMatch(/Needs Joinery \d+/);
  });

  it("says what's in the way: a skill set to something else, nobody hired, or the slowest link", () => {
    const s = camp(40);
    togglePin(s, { kind: "item", id: "copper_hatchet" });
    expect(pinView(s, s.pins[0]).holdup).toMatch(/tapping/);
    s.upgrades.miner = 2;
    s.upgrades.forge_hand = 2;
    s.upgrades.woodcutter = 2;
    s.upgrades.bench_apprentice = 2;
    s.inventory.coal = D(1000);
    expect(pinView(s, s.pins[0]).holdup).toMatch(/^Slowest part: /);
    s.selection.mining = "iron";
    expect(pinView(s, s.pins[0]).holdup).toMatch(/Mining is set to .*Best/);
  });

  it("holds three at most, and keeps them through a rekindle and a reload", () => {
    const s = camp(30);
    for (const w of WORKS) s.works[w.id] = { stage: 0, given: {} };
    for (const w of WORKS.slice(0, MAX_PINS)) expect(togglePin(s, { kind: "work", id: w.id })).toBeNull();
    expect(togglePin(s, { kind: "work", id: WORKS[3].id })).toMatch(/3 goals/);
    s.prestige.cycleGold = s.stats.lifetimeGold = D(1e12);
    expect(rekindle(s, 5000)).not.toBeNull();
    expect(s.pins.length).toBe(3);
    const r = reload(s);
    expect(r.issues.map((i) => i.path)).toEqual([]);
    expect(r.state.pins).toEqual(s.pins);
  });

  it("gives the same result played live or caught up offline", () => {
    const run = (step: number) => {
      const s = camp(30);
      s.upgrades.miner = 3;
      s.upgrades.forge_hand = 3;
      s.upgrades.woodcutter = 3;
      togglePin(s, { kind: "item", id: "iron_pickaxe" });
      for (let t = 0; t < 1800; t += step) advance(s, step);
      return s;
    };
    expect(run(0.5).pins.length).toBe(run(2).pins.length);
  }, 30_000);
});

describe("the neighbours", () => {
  const visit = (s: GameState, who: string, n: number) => {
    for (let i = 0; i < n; i++) {
      s.orders.open = [{ id: 9000 + i, who, why: "", item: "pine_plank", qty: 1, left: 100 }];
      s.inventory.pine_plank = D(5);
      expect(deliverOrder(s, 9000 + i)).toBe(true);
    }
  };

  it("are all written: five steps, a keepsake, and something to say on any day", () => {
    expect(regularErrors()).toEqual([]);
    expect(REGULARS.length).toBe(14);
    const lines = REGULARS.flatMap((r) => [...r.story, ...r.asides.map((a) => a.say), r.keepsake.text]);
    expect(new Set(lines).size).toBe(lines.length);
  });

  it("tell their story a step at a time and leave a keepsake at the end", () => {
    const s = newGame(0);
    events.length = 0;
    visit(s, "Marra the miller", STEPS.at(-1)! - 1);
    expect(events.filter((e) => e.type === "story").length).toBe(4);
    expect(keepsakes(s)).toEqual([]);
    visit(s, "Marra the miller", 1);
    // hers to give, but not on the shelf until you've heard her out
    expect(hasKeepsake(s.regulars.marra)).toBe(true);
    expect(keepsakes(s)).toEqual([]);
    expect(untold(s).map((r) => r.id)).toEqual(["marra"]);
    hear(s, "marra");
    expect(keepsakes(s).map((r) => r.id)).toEqual(["marra"]);
    expect(untold(s)).toEqual([]);
  });

  it("never pay more for being known", () => {
    const s = newGame(0);
    const o = { id: 1, who: "Marra the miller", why: "", item: "pine_plank", qty: 10, left: 100 };
    const first = orderReward(s, o);
    s.regulars.marra = { served: 50, heard: 5 };
    expect(orderReward(s, o).gold.eq(first.gold)).toBe(true);
    expect(orderReward(s, o).xp).toBe(first.xp);
  });

  it("don't turn up twice at once, and say the same thing for a whole visit", () => {
    const s = newGame(77);
    for (let i = 0; i < 200; i++) {
      tickOrders(s, 150);
      const who = s.orders.open.map((o) => o.who);
      expect(new Set(who).size).toBe(who.length);
      const o = s.orders.open[0];
      if (o) expect(aside(s, o.who, o.id, 12)).toBe(aside(s, o.who, o.id, 12));
    }
    expect(aside(s, "A visitor", 1, 12)).toBeNull();
  });
});

describe("the camp dog", () => {
  it("turns up after a while and stays once it has a name", () => {
    const s = newGame(0);
    expect(strayAbout(s)).toBe(false);
    s.stats.playSeconds = DOG.after;
    expect(strayAbout(s)).toBe(true);
    expect(nameDog(s, "   ")).toBe(false);
    expect(nameDog(s, "  Sir \n Barks-a-lot the Third ")).toBe(true);
    expect(s.dog.name.length).toBeLessThanOrEqual(DOG.longest);
    expect(strayAbout(s)).toBe(false);
    expect(reload(s).state.dog.name).toBe(s.dog.name);
    expect(cleanName("🐕".repeat(30))).toBe("🐕".repeat(DOG.longest));
  });

  it("notices what's waiting, a crew home first", () => {
    const s = newGame(0);
    expect(errand(s)).toBeNull();
    s.orders.open = [{ id: 1, who: "Odile", why: "", item: "pine_plank", qty: 1, left: 100 }];
    expect(errand(s)).toBeNull();
    s.inventory.pine_plank = D(1);
    expect(errand(s)).toEqual({ why: "order", slot: 0 });
    s.expeditions.trips = [{ dest: "briar", hours: 1, left: 0, seed: 1 }];
    expect(errand(s)).toEqual({ why: "crew" });
  });

  it("knows just what to show for each thing it notices", () => {
    const s = newGame(0);
    s.orders.open = [4, 9].map((id) => ({ id, who: "Odile", why: "", item: "pine_plank", qty: 1, left: 100 }));
    expect(lookFor(s, { why: "order", slot: 1 })).toEqual({ tab: "orders", at: "order-9" });
    s.expeditions.trips = [30, 0].map((left) => ({ dest: "briar", hours: 1, left, seed: 1 }));
    expect(lookFor(s, { why: "crew" })).toEqual({ tab: "trips", at: "trip-1" });
    expect(lookFor(s, { why: "pin", kind: "work", id: "hall" })).toEqual({ tab: "build", at: "work-hall" });
    expect(lookFor(s, { why: "elite" })).toEqual({ tab: "skills", skill: "combat", at: "hunt" });
    expect(lookFor(s, { why: "crops" })).toEqual({ tab: "skills", skill: "farming", at: "skill" });
  });
});

describe("saves from before all this", () => {
  it("load with nothing lost and nothing to report", () => {
    const old = JSON.parse(toSaveText(camp(20), 2000));
    for (const k of ["pins", "regulars", "dog"]) delete old[k];
    old.saveVersion = 9;
    old.orders.open = [{ id: 3, who: "Old Tobin", why: "for a new roof before the rains", item: "pine_plank", qty: 4, left: 60 }];
    const r = sanitizeSave(migrate(old).save, 2000);
    expect(r.issues).toEqual([]);
    expect(r.state.pins).toEqual([]);
    expect(r.state.dog.name).toBe("");
    expect(r.state.orders.open[0].who).toBe("Old Tobin");
  });

  it("put right anything that makes no sense", () => {
    const raw = JSON.parse(toSaveText(camp(20), 2000));
    raw.pins = [{ kind: "item", id: "pine_log" }, { kind: "work", id: "nope" }, 7, { kind: "building", id: "quarry" }];
    raw.regulars = { marra: { served: 2, heard: 99 }, nobody: { served: 4 } };
    raw.dog = { name: 5 };
    const { state } = sanitizeSave(raw, 2000);
    expect(state.pins).toEqual([]);
    expect(state.regulars).toEqual({ marra: { served: 2, heard: 1 } });
    expect(state.dog.name).toBe("");
  });
});
