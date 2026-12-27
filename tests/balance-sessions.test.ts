// Orders, trips, daily tasks and time away should be worth about the same slice of a camp's time
// whether it's an hour or a year old.
import { describe, expect, it } from "vitest";
import { D } from "../src/engine/num";
import { newGame } from "../src/engine/state";
import type { GameState } from "../src/engine/state";
import { buildings, itemById, seasons, skills, upgrades } from "../src/engine/content";
import { advance, buyUpgrade, itemPrice } from "../src/engine/sim";
import { computeMods } from "../src/engine/modifiers";
import { xpForLevel } from "../src/engine/xp";
import { campCrafts, campIncome, helperXp } from "../src/engine/income";
import { orderReward, tickOrders } from "../src/engine/orders";
import { TRIPS, expeditionById, haulOf } from "../src/engine/expeditions";
import { claimTask, openChest, taskGold, tickDaily } from "../src/engine/daily";
import { applyOffline } from "../src/engine/offline";
import { MAX_DOSES, useItem } from "../src/engine/buffs";
import { sanitizeSave, toSaveText } from "../src/save/schema";

const HOUR = 3600_000;

/** A camp with every skill at `level`, all the helpers it has room for, and `embers` earned. */
function camp(level: number, embers = 0): GameState {
  const s = newGame(0);
  for (const b of buildings) if (b.unlocksSkill) s.buildings[b.id] = 1;
  for (const k of skills) s.skills[k.id] = { level, xp: xpForLevel(level) };
  s.prestige.embersEarned = D(embers);
  s.gold = D(1e30);
  for (const u of upgrades) if (u.slotSkill) while (buyUpgrade(s, u.id, 1));
  s.stats.bestZone = 5;
  return s;
}
const CAMPS: [string, GameState][] = [
  ["an hour in", camp(20)],
  ["a day in", camp(45, 14)],
  ["a week in", camp(60, 5000)],
  ["months in", camp(99, 1e9)],
];

describe("orders", () => {
  it.each(CAMPS)("pay between half a minute's earnings and a few minutes' %s", (_, s) => {
    const minute = campIncome(s) * 60;
    expect(minute).toBeGreaterThan(0);
    const pay: number[] = [];
    for (let i = 1; i <= 60; i++) {
      const c = { ...s, orders: { open: [], nextId: i, refill: 0, done: 0 } };
      tickOrders(c, 0.1);
      pay.push(orderReward(c, c.orders.open[0]).gold.toNumber() / minute);
    }
    pay.sort((a, b) => a - b);
    expect(pay[30]).toBeGreaterThan(0.5);
    expect(pay[59]).toBeLessThan(8);
  });

  it("a big order survives a save and load", () => {
    const s = camp(99, 1e9);
    tickOrders(s, 60);
    const qty = s.orders.open[0].qty;
    expect(qty).toBeGreaterThan(1e6);
    const back = sanitizeSave(JSON.parse(toSaveText(s, 0)), 0);
    expect(back.issues).toEqual([]);
    expect(back.state.orders.open[0].qty).toBe(qty);
  });
});

describe("trips", () => {
  const perHour = (s: GameState, dest: string, hours: number) => {
    let gold = 0;
    let relics = 0;
    let goods = 0;
    const n = 400;
    const m = computeMods(s);
    for (let i = 0; i < n; i++) {
      const h = haulOf(s, { dest, hours, left: 0, seed: (i * 2654435761) >>> 0 }, m);
      gold += h.gold.toNumber() / n / hours;
      relics += h.relics / n / hours;
      for (const [id, q] of Object.entries(h.items)) goods += itemPrice(s, m, id).mul(q).toNumber() / n / hours;
    }
    return { gold, relics, goods };
  };

  it.each(CAMPS)("bring back a few minutes' earnings for each hour away, %s", (_, s) => {
    const minute = campIncome(s) * 60;
    const near = perHour(s, "old_road", 1).gold / minute;
    const far = perHour(s, "hollow_deep", 1).gold / minute;
    expect(near).toBeGreaterThan(1);
    expect(far).toBeGreaterThan(near);
    expect(far).toBeLessThan(6);
  });

  it("pay a little more an hour for longer trips, relics included", () => {
    const s = camp(60, 5000);
    const [one, , twelve] = TRIPS.map((t) => perHour(s, "hollow_deep", t.hours));
    expect(twelve.gold / one.gold).toBeCloseTo(14 / 12, 1);
    expect(one.relics).toBeCloseTo(expeditionById.get("hollow_deep")!.relic, 1);
    expect(Math.abs(twelve.relics - one.relics)).toBeLessThan(0.05);
  });

  it("don't buy a new glade its first rekindle", () => {
    // a crew sent before replanting, collected in a camp with nothing in it
    const s = newGame(0);
    s.stats.bestZone = 5;
    const h = haulOf(s, { dest: "hollow_deep", hours: 12, left: 0, seed: 7 });
    let worth = h.gold.toNumber();
    for (const [id, q] of Object.entries(h.items)) worth += itemById.get(id)!.value * q.toNumber();
    expect(h.gold.toNumber()).toBeGreaterThan(10_000);
    // it took 1.5 million before; the first ember needs 100,000
    expect(worth).toBeLessThan(150_000);
  });

  it("finish while the player's away, even past the offline cap", () => {
    const s = camp(20);
    s.expeditions.trips.push({ dest: "old_road", hours: 12, left: 12 * 3600, seed: 1 });
    const sum = applyOffline(s, 12 * HOUR);
    expect(sum.simulatedSeconds).toBe(8 * 3600);
    expect(s.expeditions.trips[0].left).toBeLessThan(1);
  });
});

describe("daily tasks", () => {
  const day = (d: number) => new Date(2026, 11, d, 12).getTime();

  it.each(CAMPS)("take minutes rather than seconds or days, %s", (_, s) => {
    for (let d = 1; d <= 28; d++) {
      s.daily.day = "";
      tickDaily(s, day(d));
      for (const t of s.daily.tasks) {
        if (t.kind === "xp") {
          const minutes = t.target / helperXp(s, t.skill!) / 60;
          expect(minutes).toBeLessThan(25);
          if (s.skills[t.skill!].level === 99) expect(minutes).toBeGreaterThan(15);
        } else if (t.kind === "crafts") {
          const minutes = t.target / campCrafts(s) / 60;
          expect(minutes).toBeGreaterThan(2);
          expect(minutes).toBeLessThan(25);
        }
      }
    }
  });

  it.each(CAMPS)("pay a few minutes' earnings, however long the camp has gone without a rekindle, %s", (_, s) => {
    const minute = campIncome(s) * 60;
    // a month-old camp has made about nine days' worth of what it earns now
    s.prestige.cycleGold = D(minute * 13_000);
    const pay = taskGold(s).toNumber() / minute;
    expect(pay).toBeGreaterThan(4);
    expect(pay).toBeLessThan(8);
  });

  it("don't come round again when the date goes back, and the streak holds", () => {
    const s = camp(20);
    const open = () => {
      s.daily.tasks.forEach((t) => (t.claimed = true));
      return openChest(s);
    };
    tickDaily(s, day(10));
    expect(open()?.streak).toBe(1);
    tickDaily(s, day(11));
    expect(open()?.streak).toBe(2);
    // a flight west, or a clock put back
    expect(tickDaily(s, day(10))).toBe(false);
    expect(s.daily.streak).toBe(2);
    expect(claimTask(s, 0)).toBeNull();
    expect(openChest(s)).toBeNull();
    expect(tickDaily(s, day(11))).toBe(false);
    expect(tickDaily(s, day(12))).toBe(true);
    expect(open()?.streak).toBe(3);
  });

  it("pick up again the next day after a clock that was months ahead", () => {
    const s = camp(20);
    tickDaily(s, new Date(2027, 5, 1, 12).getTime());
    s.daily.tasks.forEach((t) => (t.claimed = true));
    openChest(s);
    tickDaily(s, day(10));
    expect(s.daily.day).toBe("2026-12-10");
    expect(openChest(s)).toBeNull();
    expect(tickDaily(s, day(11))).toBe(true);
    s.daily.tasks.forEach((t) => (t.claimed = true));
    expect(openChest(s)?.streak).toBe(2);
  });
});

describe("time away", () => {
  it("moving the clock a day on and back again earns nothing the second time", () => {
    const s = camp(20);
    expect(applyOffline(s, 24 * HOUR).simulatedSeconds).toBe(8 * 3600);
    // what Game.step does when the clock goes back
    s.stats.clockDebt = 8 * 3600;
    s.lastTickAt = 0;
    const again = applyOffline(s, 24 * HOUR);
    expect(again.simulatedSeconds).toBe(0);
    expect(again.owedSeconds).toBe(8 * 3600);
  });
});

describe("boosts and seasons", () => {
  it("a dose that would add nothing stays in the pack", () => {
    const s = camp(20);
    s.clockHour = 12;
    s.inventory.mint_tonic = D(5);
    for (let i = 0; i < MAX_DOSES; i++) expect(useItem(s, "mint_tonic")).toBeNull();
    expect(useItem(s, "mint_tonic")).toMatch(/longest/);
    expect(s.inventory.mint_tonic.toNumber()).toBe(5 - MAX_DOSES);
    advance(s, 60);
    expect(useItem(s, "mint_tonic")).toBeNull();
  });

  it("no season slows the helpers: that cost more XP than any bonus gave back", () => {
    for (const x of seasons) for (const e of x.effects) if (e.type === "autoRateMult") expect(e.add).toBeGreaterThan(0);
  });
});
