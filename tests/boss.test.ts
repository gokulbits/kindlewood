import { describe, expect, it } from "vitest";
import { D } from "../src/engine/num";
import { newGame } from "../src/engine/state";
import { combatConfig, zoneAt } from "../src/engine/content";
import { advanceCombat, bossUp, clickAttack, currentFoe, foeOf, zoneUnlocked } from "../src/engine/combat";
import { computeMods } from "../src/engine/modifiers";
import { events } from "../src/engine/sim";

const U = combatConfig.unlockKills;

function camp(kills: number) {
  const s = newGame(0);
  s.buildings.training_yard = 1;
  s.skills.combat = { level: 30, xp: 0 };
  s.inventory.barrow_lantern = D(1);
  s.inventory.sunfish = D(1e5);
  s.combat.zoneKills[zoneAt(0)!.id] = U;
  s.combat.zone = zoneAt(1)!.id;
  s.combat.zoneKills[zoneAt(1)!.id] = kills;
  return s;
}

describe("zone bosses", () => {
  it("guard the last fight before a zone is cleared, from the second zone on", () => {
    expect(zoneAt(0)!.boss).toBeUndefined();
    const z = zoneAt(1)!;
    expect(bossUp(camp(U - 2), z)).toBe(false);
    const s = camp(U - 1);
    expect(bossUp(s, z)).toBe(true);
    expect(currentFoe(s, z)).toEqual({ name: z.boss!.name, look: z.boss!.enemy, boss: true });
    expect(foeOf(s, z).hp).toBe(z.hp * combatConfig.boss.hpMult);
    expect(bossUp(camp(U + 3), z)).toBe(false);
  });

  it("must be beaten to open the next zone, and pay out when they fall", () => {
    const s = camp(U - 1);
    const next = zoneAt(2)!;
    expect(zoneUnlocked(s, next)).toBe(false);
    events.length = 0;
    advanceCombat(s, 0.2, computeMods(s));
    expect(s.combat.zoneKills[zoneAt(1)!.id]).toBeLessThan(U);
    advanceCombat(s, 600, computeMods(s));
    // the boss stops the fight at exactly U kills
    expect(s.combat.zoneKills[zoneAt(1)!.id]).toBe(U);
    expect(zoneUnlocked(s, next)).toBe(true);
    expect(events.some((e) => e.type === "boss")).toBe(true);
    expect(s.inventory.barrow_bone?.toNumber()).toBeGreaterThanOrEqual(combatConfig.boss.drops);
  });

  it("only takes a heavy counter after a dodge", () => {
    const a = camp(U - 1);
    const b = camp(U - 1);
    const plain = clickAttack(a)!.damage;
    const counter = clickAttack(b, true)!.damage;
    expect(counter).toBeCloseTo(plain * combatConfig.boss.dodgeMult);
    // against ordinary enemies a "counter" is just a blow
    expect(clickAttack(camp(3), true)!.damage).toBeCloseTo(plain);
  });

  it("Deepwild zones have bosses too", () => {
    const d = zoneAt(9)!;
    expect(d.boss?.name).toMatch(/^Elder /);
  });
});
