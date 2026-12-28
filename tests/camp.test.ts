import { describe, expect, it } from "vitest";
import { D } from "../src/engine/num";
import { newGame } from "../src/engine/state";
import { computeMods, yieldMult } from "../src/engine/modifiers";
import { events, itemPrice } from "../src/engine/sim";
import { CAMP_EVENTS, acceptTrader, claimWindfall, possibleEvents, traderOffer, windfall } from "../src/engine/camp";
import { dayPart } from "../src/engine/daytime";
import { applyOffline } from "../src/engine/offline";

describe("camp events", () => {
  it("a fallen tree is worth a good pile of logs", () => {
    const s = newGame(0);
    const w = windfall(s, "fallenTree")!;
    expect(w.item).toBe("pine_log");
    expect(w.qty.toNumber()).toBeGreaterThanOrEqual(CAMP_EVENTS.taps);
    claimWindfall(s, "fallenTree");
    expect(s.inventory.pine_log.toNumber()).toBeCloseTo(w.qty.toNumber());
  });

  it("ore only glints at night", () => {
    const s = newGame(0);
    s.buildings.quarry = 1;
    expect(possibleEvents(s, 13)).not.toContain("oreGlint");
    expect(possibleEvents(s, 23)).toContain("oreGlint");
    expect(possibleEvents(s, 2)).toContain("oreGlint");
  });

  it("the trader buys your most valuable stack at a markup", () => {
    const s = newGame(0);
    expect(traderOffer(s)).toBeNull();
    s.inventory.pine_plank = D(100);
    s.inventory.pine_crate = D(10);
    const m = computeMods(s);
    const o = traderOffer(s)!;
    const best = itemPrice(s, m, "pine_crate").mul(10).gt(itemPrice(s, m, "pine_plank").mul(CAMP_EVENTS.traderQty)) ? "pine_crate" : "pine_plank";
    expect(o.item).toBe(best);
    expect(o.gold.toNumber()).toBeCloseTo(itemPrice(s, m, o.item).mul(o.qty).mul(CAMP_EVENTS.traderMult).toNumber());
    const gold = s.gold;
    events.length = 0;
    acceptTrader(s);
    expect(s.gold.sub(gold).toNumber()).toBeCloseTo(o.gold.toNumber());
    // one sale, and it says who paid, so the map can show it beside them
    expect(events.filter((e) => e.type === "sold")).toMatchObject([{ from: "trader" }]);
  });
});

describe("time of day", () => {
  it("splits the day", () => {
    expect([6, 12, 19, 23, 3].map(dayPart)).toEqual(["dawn", "day", "dusk", "night", "night"]);
  });

  it("helps only while someone's playing", () => {
    const s = newGame(0);
    s.buildings.dock = 1;
    const base = yieldMult(computeMods(s), "fishing");
    s.clockHour = 6;
    expect(yieldMult(computeMods(s), "fishing")).toBeCloseTo(base * 1.25 / 1, 5);
    s.clockHour = 13;
    expect(yieldMult(computeMods(s), "fishing")).toBeCloseTo(base);
    s.clockHour = 6;
    applyOffline(s, s.lastTickAt + 3_600_000);
    expect(s.clockHour).toBeNull();
  });
});
