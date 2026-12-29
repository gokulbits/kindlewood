// The camp's clock keeps to the internet's time whatever the device's own clock is set to.
import { describe, expect, it } from "vitest";
import { Clock } from "../src/clock";

const HOUR = 3_600_000;
const NOON = Date.UTC(2026, 11, 29, 12);

/** A world with the real time, a device whose clock can be moved, and a connection that can drop. */
function world(ahead = 0) {
  const w = { real: NOON, ahead, stopwatch: 1000, online: true, asked: 0 };
  const clock = new Clock(
    async () => {
      w.asked++;
      return w.online ? { time: w.real, at: w.stopwatch } : null;
    },
    () => w.real + w.ahead,
    () => w.stopwatch,
  );
  const pass = (ms: number, asleep = false) => {
    w.real += ms;
    if (!asleep) w.stopwatch += ms;
  };
  const settle = () => new Promise((r) => setTimeout(r, 0));
  return { w, clock, pass, settle };
}

describe("the camp's clock", () => {
  it("ignores a device clock that's wrong from the start", async () => {
    const { clock, pass } = world(9 * HOUR);
    expect(await clock.sync()).toBe(true);
    expect(clock.trusted).toBe(true);
    expect(clock.now()).toBe(NOON);
    pass(HOUR);
    expect(clock.now()).toBe(NOON + HOUR);
  });

  it("doesn't move when the device's clock is changed during play", async () => {
    const { w, clock, settle } = world();
    await clock.sync();
    w.ahead = 8 * HOUR;
    expect(clock.now()).toBe(NOON);
    await settle();
    expect(w.asked).toBe(2);
    expect(clock.now()).toBe(NOON);
    // settled again: no more asking
    clock.now();
    await settle();
    expect(w.asked).toBe(2);
  });

  it("catches up after a sleep that stopped the stopwatch", async () => {
    const { clock, pass, settle } = world();
    await clock.sync();
    pass(7 * HOUR, true);
    clock.now();
    await settle();
    expect(clock.now()).toBe(NOON + 7 * HOUR);
  });

  it("goes by the device with no connection, and asks again later", async () => {
    const { w, clock, pass, settle } = world(60_000);
    w.online = false;
    expect(await clock.sync()).toBe(false);
    expect(clock.trusted).toBe(false);
    expect(clock.now()).toBe(NOON + 60_000);
    for (let i = 0; i < 50; i++) clock.now();
    await settle();
    expect(w.asked).toBe(1);
    w.online = true;
    pass(61_000);
    clock.now();
    await settle();
    expect(clock.trusted).toBe(true);
    expect(clock.now()).toBe(NOON + 61_000);
  });

  it("keeps good time through a dropped connection", async () => {
    const { w, clock, pass } = world(3 * HOUR);
    await clock.sync();
    w.online = false;
    pass(HOUR);
    await clock.sync();
    expect(clock.trusted).toBe(true);
    expect(clock.now()).toBe(NOON + HOUR);
  });
});
