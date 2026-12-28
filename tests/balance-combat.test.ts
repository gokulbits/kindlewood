import { describe, expect, it } from "vitest";
import { D } from "../src/engine/num";
import { newGame } from "../src/engine/state";
import type { GameState } from "../src/engine/state";
import { combatConfig, hazards, relicConfig, zoneAt, zoneById } from "../src/engine/content";
import type { ZoneDef } from "../src/engine/content";
import { advanceCombat, bossTooStrong, bossUp, clickAttack, combatStats, combatStatus, fightOdds, zoneUnlocked } from "../src/engine/combat";
import { computeMods } from "../src/engine/modifiers";
import { addRelic, bagSize, fuseRelics, rollRelic, toggleKeep, upgradeCost } from "../src/engine/relics";
import { events } from "../src/engine/sim";

const U = combatConfig.unlockKills;
const HOUR = 3600;

/** A fighter in zone `index` with every earlier zone cleared and `kills` wins there. */
function fighter(level: number, index: number, kills: number): GameState {
  const s = newGame(0);
  s.buildings.training_yard = 1;
  s.skills.combat = { level, xp: 0 };
  for (let i = 0; i < index; i++) s.combat.zoneKills[zoneAt(i)!.id] = U;
  for (const h of hazards.values()) s.inventory[h.counter] = D(1);
  s.inventory.sunfish = D(1e7);
  s.combat.zone = zoneAt(index)!.id;
  s.combat.zoneKills[zoneAt(index)!.id] = kills;
  return s;
}
const wins = (s: GameState) => s.combat.zoneKills[s.combat.zone!];

describe("bosses that are too strong", () => {
  const cinder = zoneAt(2)!;
  // level 99, so a night of XP can't make them strong enough along the way
  const stuck = (kills: number) => {
    for (let i = 6; i < 20; i++) {
      const s = fighter(99, i, kills);
      s.inventory.starmetal_sword = D(1);
      s.combat.zoneKills[zoneAt(i)!.id] = U - 1;
      if (!bossTooStrong(s, zoneAt(i)!)) continue;
      s.combat.zoneKills[zoneAt(i)!.id] = kills;
      return s;
    }
    throw new Error("no zone with a boss that strong");
  };

  it("don't stop the fighter earning from the zone overnight", () => {
    const s = stuck(U - 1);
    const zone = zoneById(s.combat.zone!)!;
    const m = computeMods(s);
    expect(bossUp(s, zone, m)).toBe(false);
    expect(combatStatus(s, m)).toBe("fighting");
    advanceCombat(s, 8 * HOUR, m);
    expect(s.combat.totalKills).toBeGreaterThan(1000);
    // but the way on stays shut
    expect(wins(s)).toBe(U - 1);
    expect(zoneUnlocked(s, zoneAt(zone.index + 1)!)).toBe(false);
  });

  it("step up as soon as the fighter can win", () => {
    const s = fighter(24, 2, U - 1);
    s.inventory.aether_sword = D(1);
    expect(bossUp(s, cinder)).toBe(true);
    advanceCombat(s, 60, computeMods(s));
    expect(zoneUnlocked(s, zoneAt(3)!)).toBe(true);
  });

  it("can't be walked past in one long offline step", () => {
    const s = stuck(3);
    advanceCombat(s, 8 * HOUR, computeMods(s));
    expect(wins(s)).toBe(U - 1);
    // one that can be beaten is fought on the way, and pays
    const t = fighter(60, 2, 3);
    t.inventory.cobalt_sword = D(1);
    events.length = 0;
    advanceCombat(t, 400, computeMods(t));
    expect(events.some((e) => e.type === "boss")).toBe(true);
    expect(t.inventory.ember_core.toNumber()).toBeGreaterThanOrEqual(combatConfig.boss.drops);
  });
});

describe("combat pay", () => {
  it("one tap wins one fight at most, however strong the blow", () => {
    const s = fighter(99, 0, U);
    s.inventory.aether_sword = D(1);
    const before = s.combat.totalKills;
    expect(clickAttack(s)!.damage).toBeGreaterThan(zoneAt(0)!.hp * 20);
    expect(s.combat.totalKills - before).toBeLessThanOrEqual(1);
  });

  // XP and gold a second for a fighter who takes three seconds over zone `at`
  const rate = (z: ZoneDef, at: ZoneDef, pay: number) => pay / (z.hp / (at.hp / 3) + combatConfig.respawnSeconds);

  it("moving on beats farming any easier zone once fights there take about three seconds", () => {
    for (let i = 2; i < 16; i++) {
      const top = zoneAt(i)!;
      for (let j = 0; j < i; j++) {
        const z = zoneAt(j)!;
        expect(rate(top, top, top.xp), `XP in ${top.name} against ${z.name}`).toBeGreaterThan(rate(z, top, z.xp));
        expect(rate(top, top, top.gold), `gold in ${top.name} against ${z.name}`).toBeGreaterThan(rate(z, top, z.gold));
      }
    }
  });

  it("the first zone isn't the best place to hunt relics", () => {
    const C = relicConfig;
    // chance a fight, times how strong that tier's stats roll
    const worth = (z: ZoneDef) => C.dropChance * (1 + C.tierChance * z.index) * (1 + 0.15 * z.index);
    const first = zoneAt(0)!;
    for (let i = 4; i < 16; i++) {
      const top = zoneAt(i)!;
      expect(rate(top, top, worth(top)), top.name).toBeGreaterThan(rate(first, top, worth(first)));
    }
  });

  it("the deep Deepwild asks for more each time, but not more than months of mastery can give", () => {
    // attack times HP needed to win, for a fighter in full aether (about 650 defense)
    const need = (z: ZoneDef) => (z.hp * z.attack * z.attack) / (z.attack + 650);
    for (let i = 7; i < 60; i++) {
      const step = need(zoneAt(i)!) / need(zoneAt(i - 1)!);
      expect(step, zoneAt(i)!.name).toBeGreaterThan(1.3);
      // aether gear is in hand by Deepwild 7; past it nothing doubles a fighter's strength
      if (i > 11) expect(step, zoneAt(i)!.name).toBeLessThan(1.6);
    }
  });

  it("every hazard costs a well-fed fighter without the counter something", () => {
    for (let i = 0; i <= 6; i++) {
      const z = zoneAt(i)!;
      const h = hazards.get(z.hazard!)!;
      const s = fighter(z.level, i, U);
      const m = computeMods(s);
      const safe = fightOdds(combatStats(s, m, z), z);
      const share = safe.damage / combatStats(s, m, z).maxHp;
      delete s.inventory[h.counter];
      const st = combatStats(s, m, z);
      const bare = fightOdds(st, z);
      const worse = Math.max(bare.damage / st.maxHp / share, bare.net / Math.max(1e-9, safe.net), bare.killTime / safe.killTime);
      expect(worse, h.name).toBeGreaterThan(1.05);
    }
  });
});

describe("relic losses", () => {
  it("a full bag gives up a loose common for a better find, never a kept or worn one", () => {
    const s = newGame(0);
    while (s.relics.owned.length < bagSize(s)) addRelic(s, rollRelic(s, 1, 0), "test");
    const kept = s.relics.owned.at(-1)!;
    toggleKeep(s, kept.id);
    const worn = [...s.relics.equipped];
    addRelic(s, rollRelic(s, 1, 4), "test");
    expect(s.relics.owned.length).toBe(bagSize(s));
    expect(s.relics.owned.some((r) => r.rarity === 4)).toBe(true);
    expect(s.relics.owned).toContain(kept);
    for (const id of worn) expect(s.relics.owned.some((r) => r.id === id)).toBe(true);
    // the same rarity isn't worth a swap
    const ids = s.relics.owned.map((r) => r.id);
    addRelic(s, rollRelic(s, 9, 0), "test");
    expect(s.relics.owned.map((r) => r.id)).toEqual(ids);
  });

  it("fusing gives back half the dust spent on levels, as salvaging does", () => {
    const s = newGame(0);
    for (let i = 0; i < 3; i++) s.relics.owned.push(rollRelic(s, 1, 0));
    const r = s.relics.owned[0];
    const spent = upgradeCost(r);
    r.level = 1;
    fuseRelics(s, 0);
    expect(s.relics.dust).toBe(Math.floor(spent / 2));
  });
});

describe("tapping the arena", () => {
  /** Five minutes in a zone at so many taps a second: what was won, and what was found (rares, counted in fights' worth). */
  const fight = (index: number, taps: number) => {
    const s = fighter(40, index, U);
    const zone = zoneAt(index)!;
    const rare = zone.drops.find((d) => !d.tier)!;
    s.stats.lifetimeGold = D(0);
    for (let t = 0; t < 300; t++) {
      for (let i = 0; i < taps; i++) clickAttack(s);
      advanceCombat(s, 1, computeMods(s));
    }
    const boost = 1 + computeMods(s).get("dropMult");
    return { wins: s.combat.totalKills, gold: s.stats.lifetimeGold.toNumber(), finds: ((s.inventory[rare.item]?.toNumber() ?? 0) + (s.combat.dropProgress[rare.item] ?? 0)) / rare.chance / boost };
  };

  it("pays gold for every blow but at most doubles what turns up, however fast", () => {
    for (const index of [0, 1, 2]) {
      const alone = fight(index, 0);
      expect(alone.finds).toBeCloseTo(alone.wins, 3);
      const steady = fight(index, 3);
      const clicker = fight(index, 20);
      expect(clicker.gold).toBeGreaterThan(steady.gold);
      expect(steady.gold).toBeGreaterThan(alone.gold * 1.5);
      expect(steady.finds).toBeGreaterThan(alone.finds * 1.3);
      expect(clicker.finds).toBeLessThanOrEqual(alone.finds * 2 + 1);
    }
  });

  it("can't bank finds in an easy zone for a hard one", () => {
    const s = fighter(40, 0, U);
    advanceCombat(s, 500, computeMods(s));
    s.combat.zone = zoneAt(2)!.id;
    const before = s.relics.progress;
    for (let i = 0; i < 500; i++) clickAttack(s);
    expect(s.relics.progress - before).toBeLessThan(relicConfig.dropChance * 10);
  });
});
