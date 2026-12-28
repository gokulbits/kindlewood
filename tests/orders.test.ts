import { describe, expect, it } from "vitest";
import { D } from "../src/engine/num";
import { newGame } from "../src/engine/state";
import { advance, events, itemPrice } from "../src/engine/sim";
import { computeMods } from "../src/engine/modifiers";
import { ORDERS, declineOrder, deliverOrder, tickOrders } from "../src/engine/orders";
import { sanitizeSave, toSaveText } from "../src/save/schema";

describe("orders", () => {
  it("visitors turn up over time, three at most, the same way every time", () => {
    const a = newGame(1000);
    const b = newGame(1000);
    tickOrders(a, 900);
    for (let i = 0; i < 90; i++) tickOrders(b, 10);
    expect(a.orders.open.length).toBe(ORDERS.maxOpen);
    expect(b.orders.open.map((o) => [o.item, o.qty, o.who])).toEqual(a.orders.open.map((o) => [o.item, o.qty, o.who]));
  });

  it("pays well over market for a delivery, and only with the goods in hand", () => {
    const s = newGame(0);
    tickOrders(s, 60);
    const o = s.orders.open[0];
    expect(o).toBeDefined();
    expect(deliverOrder(s, o.id)).toBe(false);
    s.inventory[o.item] = D(o.qty + 2);
    const gold = s.gold;
    const price = itemPrice(s, computeMods(s), o.item);
    events.length = 0;
    expect(deliverOrder(s, o.id)).toBe(true);
    // one event for the gold, naming the order, so the map knows which visitor paid
    expect(events.filter((e) => e.type === "delivered" || e.type === "sold")).toMatchObject([{ type: "delivered", id: o.id }]);
    expect(s.gold.sub(gold).toNumber()).toBeCloseTo(price.mul(o.qty * ORDERS.priceMult).toNumber());
    expect(s.inventory[o.item].toNumber()).toBe(2);
    expect(s.orders.open.find((x) => x.id === o.id)).toBeUndefined();
    expect(s.orders.done).toBe(1);
  });

  it("auto-sell holds back what an order needs", () => {
    const s = newGame(0);
    tickOrders(s, 60);
    const o = s.orders.open[0];
    s.autoSell[o.item] = true;
    s.inventory[o.item] = D(o.qty * 2);
    advance(s, 1);
    expect(s.inventory[o.item].toNumber()).toBeGreaterThanOrEqual(o.qty);
  });

  it("visitors give up after a while, and can be turned away", () => {
    const s = newGame(0);
    tickOrders(s, 60);
    const first = s.orders.open[0].id;
    declineOrder(s, first);
    expect(s.orders.open.some((o) => o.id === first)).toBe(false);
    tickOrders(s, 300);
    const ids = s.orders.open.map((o) => o.id);
    tickOrders(s, ORDERS.lasts + 1);
    expect(s.orders.open.some((o) => ids.includes(o.id))).toBe(false);
  });

  it("come about six minutes apart, and five after the last was served or turned away", () => {
    const s = newGame(0);
    const at: number[] = [];
    const play = (from: number, to: number, serve: boolean) => {
      for (let t = from; t <= to; t++) {
        const n = s.orders.nextId;
        tickOrders(s, 1);
        if (s.orders.nextId > n) at.push(t);
        if (serve) for (const o of [...s.orders.open]) declineOrder(s, o.id);
      }
    };
    // a new camp still meets its first visitor straight away
    play(1, 740, false);
    expect(at).toEqual([20, 380, 740]);
    play(741, 741 + 3600, true);
    const gaps = at.slice(4).map((t, i) => t - at[i + 3]);
    expect(new Set(gaps)).toEqual(new Set([ORDERS.next]));
    expect(ORDERS.next).toBe(300);
  });

  it("keep a full wait through a save and load", () => {
    const s = newGame(0);
    tickOrders(s, 20);
    expect(s.orders.refill).toBe(ORDERS.every);
    const back = sanitizeSave(JSON.parse(toSaveText(s, 0)), 0);
    expect(back.issues).toEqual([]);
    expect(back.state.orders.refill).toBe(ORDERS.every);
    // one saved when the waits were shorter is left as it was
    s.orders.refill = 90;
    expect(sanitizeSave(JSON.parse(toSaveText(s, 0)), 0).state.orders.refill).toBe(90);
  });

  it("survive a save and load", () => {
    const s = newGame(0);
    tickOrders(s, 400);
    const back = sanitizeSave(JSON.parse(toSaveText(s, 0)), 0).state;
    expect(back.orders.open.map((o) => [o.id, o.item, o.qty])).toEqual(s.orders.open.map((o) => [o.id, o.item, o.qty]));
    expect(back.orders.nextId).toBe(s.orders.nextId);
  });
});
