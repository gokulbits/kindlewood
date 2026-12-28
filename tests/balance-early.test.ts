// Balance of the first hours: the order stations open in, and what camp events are worth.
import { describe, expect, it } from "vitest";
import { buildings, itemById, producerSkill, recipeFor, skills, upgrades } from "../src/engine/content";
import { D } from "../src/engine/num";
import { newGame } from "../src/engine/state";
import type { GameState } from "../src/engine/state";
import { autoRate, computeMods, globalMult, xpMult } from "../src/engine/modifiers";
import { currentNode, itemPrice } from "../src/engine/sim";
import { CAMP_EVENTS, traderOffer, windfall, windfallNode } from "../src/engine/camp";
import { playActive } from "./balance/bot";

/** Highest skill level a station's goods ask for, following recipes down to what's gathered. */
function levelNeeded(item: string): number {
  const r = recipeFor.get(item);
  if (r) return Math.max(r.level, ...Object.keys(r.inputs).filter((k) => itemById.has(k)).map(levelNeeded));
  for (const sk of skills) for (const n of sk.nodes ?? []) if (n.item === item) return n.level;
  return 1;
}

describe("stations", () => {
  const stations = buildings.filter((b) => b.unlocksSkill);

  it("each one's goods come from stations already open", () => {
    const open = new Set(skills.filter((k) => !k.requires).map((k) => k.id));
    const makeable = (item: string): boolean => {
      const maker = producerSkill.get(item) ?? skills.find((k) => k.nodes?.some((n) => n.item === item))?.id;
      if (!maker || !open.has(maker)) return false;
      return Object.keys(recipeFor.get(item)?.inputs ?? {}).every((k) => !itemById.has(k) || makeable(k));
    };
    for (const b of stations) {
      for (const item of Object.keys(b.items)) expect(makeable(item), `${b.id} needs ${item}`).toBe(true);
      open.add(b.unlocksSkill!);
    }
  });

  it("get dearer in small steps of skill, so none is a wall", () => {
    const need = stations.map((b) => Math.max(...Object.keys(b.items).map(levelNeeded)));
    for (let i = 1; i < stations.length; i++) {
      expect(stations[i].gold).toBeGreaterThan(stations[i - 1].gold);
      expect(need[i] - Math.max(...need.slice(0, i)), stations[i].id).toBeLessThanOrEqual(5);
    }
  });

  it("keep coming: the bot never waits more than eight minutes for the next one", () => {
    const s = newGame(0);
    const at: number[] = [];
    playActive(s, 2400, (t) => {
      stations.forEach((b, i) => {
        if (s.buildings[b.id]) at[i] ??= t;
      });
    });
    expect(at.filter(Boolean).length).toBe(stations.length);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1], stations[i].id).toBeLessThanOrEqual(480);
  }, 30_000);
});

describe("shop and build cards", () => {
  it("all say what they do", () => {
    for (const x of [...upgrades, ...buildings]) expect(x.desc, x.id).toBeTruthy();
  });
});

/** A camp some way in, with helpers and a pile of embers. */
function later(embers: number): GameState {
  const s = newGame(0);
  for (const b of buildings) if (b.maxLevel === 1) s.buildings[b.id] = 1;
  for (const k of skills) s.skills[k.id].level = 45;
  s.prestige.embersEarned = D(embers);
  for (const u of upgrades) s.upgrades[u.id] = u.slotSkill ? 5 : 15;
  return s;
}

describe("camp event rewards", () => {
  it("a windfall is the station's best even while auto tops up on something cheap", () => {
    const s = later(0);
    s.inventory = { emberwood_log: D(1e6), ironbark_log: D(1e6), maple_log: D(1e6), oak_log: D(1e6), birch_log: D(1e6) };
    s.autoHold.forestry = { id: "pine", left: 20 };
    expect(currentNode(s, "forestry")!.id).toBe("pine");
    expect(windfallNode(s, "fallenTree")!.id).toBe("emberwood");
    // a tree picked by hand is still what falls
    s.selection.forestry = "oak";
    expect(windfall(s, "fallenTree")!.item).toBe("oak_log");
  });

  it("a windfall's XP counts the camp's XP bonuses, like taps do", () => {
    for (const s of [later(0), later(1000)]) {
      const node = windfallNode(s, "fallenTree")!;
      expect(windfall(s, "fallenTree")!.xp / (node.xp * xpMult(computeMods(s), "forestry"))).toBeCloseTo(CAMP_EVENTS.taps / 2);
    }
  });

  it("the trader buys at least a minute of helper work however big the camp gets", () => {
    for (const embers of [0, 100, 10_000]) {
      const s = later(embers);
      s.inventory.eel_curry = D(1e12);
      const o = traderOffer(s)!;
      const m = computeMods(s);
      expect(o.item).toBe("eel_curry");
      const minute = autoRate(m, "cooking") * globalMult(m) * 60;
      expect(o.qty.toNumber()).toBeGreaterThanOrEqual(Math.floor(minute));
      // and no more than a few, or hoarding for the cart beats selling
      expect(o.qty.toNumber()).toBeLessThan(minute * 10);
      expect(o.gold.toNumber()).toBeCloseTo(itemPrice(s, m, o.item).mul(o.qty).mul(CAMP_EVENTS.traderMult).toNumber(), -3);
    }
  });

  it("the trader leaves what a building or a visitor is waiting for", () => {
    const s = newGame(0);
    s.orders.open = [{ id: 1, who: "Juniper", why: "", item: "pine_plank", qty: 20, left: 999 }];
    s.inventory.pine_plank = D(22);
    expect(traderOffer(s)).toBeNull();
    s.inventory.pine_plank = D(30);
    expect(traderOffer(s)!.qty.toNumber()).toBe(10);
  });
});
