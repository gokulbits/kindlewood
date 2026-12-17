import { describe, expect, it } from "vitest";
import { newGame, cloneState } from "../src/engine/state";
import { itemById, zoneAt } from "../src/engine/content";
import { zoneDrops } from "../src/engine/combat";
import { events, sellAll } from "../src/engine/sim";
import { D } from "../src/engine/num";

// as a fight would: the kill count moves on, then the drops roll
function fight(s: ReturnType<typeof newGame>, zone: ReturnType<typeof zoneAt> & object, kills: number, boost = 0) {
  s.combat.totalKills += kills;
  zoneDrops(s, zone, kills, boost);
}

const have = (s: ReturnType<typeof newGame>, id: string) => s.inventory[id]?.toNumber() ?? 0;

describe("combat drops", () => {
  const z = zoneAt(0)!;
  const [rare, epic, legendary] = z.drops;

  it("every zone has a rare, then a rarer epic and a rarer still legendary", () => {
    for (let i = 0; i < 8; i++) {
      const d = zoneAt(i)!.drops;
      expect(d.map((x) => x.tier ?? "rare")).toEqual(["rare", "epic", "legendary"]);
      expect(d[1].chance).toBeLessThan(d[0].chance);
      expect(d[2].chance).toBeLessThan(d[1].chance);
      expect(itemById.get(d[1].item)?.rarity).toBe("epic");
      expect(itemById.get(d[2].item)?.rarity).toBe("legendary");
    }
  });

  it("rares come on a steady count, a quarter as often as before", () => {
    const s = newGame(0);
    for (let i = 0; i < 2000; i++) fight(s, z, 1, 0);
    expect(rare.chance).toBe(0.05);
    expect(have(s, rare.item)).toBe(100);
  });

  it("epic and legendary drops are luck, close to their odds over many fights", () => {
    const s = newGame(0);
    const kills = 400_000;
    for (let i = 0; i < kills / 10; i++) fight(s, z, 10, 0);
    events.length = 0;
    const want = (c: number) => c * kills;
    // within 4 standard deviations
    expect(Math.abs(have(s, epic.item) - want(epic.chance))).toBeLessThan(4 * Math.sqrt(want(epic.chance)));
    expect(Math.abs(have(s, legendary.item) - want(legendary.chance))).toBeLessThan(4 * Math.sqrt(want(legendary.chance)));
  });

  it("a night of fights at once rolls about the same as one at a time", () => {
    const s = newGame(0);
    fight(s, z, 400_000, 0);
    events.length = 0;
    const mean = epic.chance * 400_000;
    expect(Math.abs(have(s, epic.item) - mean)).toBeLessThan(4 * Math.sqrt(mean));
  });

  it("rolls the same from the same save", () => {
    const a = newGame(0);
    const b = cloneState(a);
    for (let i = 0; i < 5000; i++) {
      fight(a, z, 3, 0.5);
      fight(b, z, 3, 0.5);
    }
    events.length = 0;
    expect(have(a, epic.item)).toBe(have(b, epic.item));
    expect(have(a, legendary.item)).toBe(have(b, legendary.item));
    // relic, elite and trip rolls are left alone
    expect(a.rng).toBe(newGame(0).rng);
  });

  it("sell everything leaves epic and legendary finds alone", () => {
    const s = newGame(0);
    s.inventory[rare.item] = D(3);
    s.inventory[epic.item] = D(1);
    s.inventory[legendary.item] = D(1);
    sellAll(s);
    expect(have(s, rare.item)).toBe(0);
    expect(have(s, epic.item)).toBe(1);
    expect(have(s, legendary.item)).toBe(1);
  });
});
