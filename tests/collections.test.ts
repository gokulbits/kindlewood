import { describe, expect, it } from "vitest";
import { newGame } from "../src/engine/state";
import { handmadeZoneCount, itemById, zoneAt } from "../src/engine/content";
import { zoneDrops } from "../src/engine/combat";
import { collectionEffects, markFound, setProgress, setsDone } from "../src/engine/collections";
import { computeMods } from "../src/engine/modifiers";
import { events } from "../src/engine/sim";
import { rekindle } from "../src/engine/prestige";
import { D } from "../src/engine/num";
import { migrate } from "../src/save/migrations";
import { sanitizeSave, serialize } from "../src/save/schema";

const findAll = (s: ReturnType<typeof newGame>, zoneIndex: number) => {
  for (const d of zoneAt(zoneIndex)!.drops) markFound(s, d.item);
};

describe("collections", () => {
  it("has a set for each handmade zone and one for the Deepwild", () => {
    const sets = setProgress(newGame(0));
    expect(sets).toHaveLength(handmadeZoneCount + 1);
    expect(sets.at(-1)!.key).toBe("deepwild");
    for (const p of sets) {
      expect(p.zone.set!.effects.length).toBeGreaterThan(0);
      expect(p.items.map((x) => x.tier)).toEqual(["rare", "epic", "legendary"]);
      for (const x of p.items) expect(itemById.has(x.item)).toBe(true);
    }
  });

  it("a drop is remembered once and a full set pays its bonus", () => {
    const s = newGame(0);
    const z = zoneAt(0)!;
    s.combat.totalKills = 1;
    zoneDrops(s, z, 100, 0); // five rares, the epic and legendary are luck
    expect(s.found).toContain(z.drops[0].item);
    const drop = computeMods(s).get("dropMult");
    events.length = 0;
    findAll(s, 0);
    findAll(s, 0);
    expect(s.found.filter((x) => x === z.drops[0].item)).toHaveLength(1);
    expect(setsDone(s)).toBe(1);
    expect(events.filter((e) => e.type === "setComplete")).toEqual([{ type: "setComplete", zone: z.id, all: false }]);
    expect(computeMods(s).get("dropMult")).toBeCloseTo(drop + 0.15);
  });

  it("any Deepwild depth counts toward the one Deepwild set", () => {
    const s = newGame(0);
    findAll(s, handmadeZoneCount + 7);
    expect(setProgress(s).find((p) => p.key === "deepwild")!.done).toBe(true);
  });

  it("finishing every set adds the extra bonus", () => {
    const s = newGame(0);
    for (let i = 0; i <= handmadeZoneCount; i++) findAll(s, i);
    expect(events.some((e) => e.type === "setComplete" && e.all)).toBe(true);
    const extra = collectionEffects(s).filter((x) => x.effect.type === "globalMult");
    expect(extra.reduce((a, x) => a + x.effect.add, 0)).toBeCloseTo(0.35); // Wildheart's 10% plus 25%
  });

  it("collections last through a rekindle and a save", () => {
    const s = newGame(0);
    findAll(s, 1);
    s.prestige.cycleGold = D(1e12);
    s.stats.lifetimeGold = D(1e12);
    expect(rekindle(s, 1000)).toBeTruthy();
    expect(setsDone(s)).toBe(1);
    const back = sanitizeSave(JSON.parse(JSON.stringify(serialize(s, 2000))), 2000).state;
    expect(back.found).toEqual(s.found);
  });

  it("an old save counts drops already in the bag", () => {
    const old = { saveVersion: 8, inventory: { briar_pelt: "3", oak_log: "50" } };
    const { save } = migrate(old);
    expect(save.found).toEqual(["briar_pelt"]);
    expect(sanitizeSave(save, 0).state.found).toEqual(["briar_pelt"]);
  });

  it("drops unknown or junk entries from a save", () => {
    const { state, issues } = sanitizeSave({ saveVersion: 9, found: ["briar_pelt", "nope", 5] }, 0);
    expect(state.found).toEqual(["briar_pelt"]);
    expect(issues.length).toBeGreaterThan(0);
  });
});
