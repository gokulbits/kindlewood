import { describe, expect, it } from "vitest";
import { TAPPING, TapGate } from "../src/engine/tapping";

/** Taps that count, tapping `rate` times a second for `seconds`, with a pause every so often. */
function counted(rate: number, seconds: number, pauseEvery = Infinity, wobble = 0): number {
  const gate = new TapGate();
  let ok = 0;
  let nextPause = pauseEvery;
  for (let t = 0, i = 0; t < seconds; i++) {
    if (gate.tap(t * 1000) === "ok") ok++;
    t += (1 / rate) * (1 + wobble * Math.sin(i * 1.7));
    if (t >= nextPause) {
      t += TAPPING.pauseSeconds;
      nextPause += pauseEvery;
    }
  }
  return ok;
}

describe("tapping by hand", () => {
  it("always counts, from slow to as fast as two thumbs go", () => {
    for (const rate of [1, 3, 6, 10]) {
      const gate = new TapGate();
      for (let i = 0; i < rate * 60; i++) expect(gate.tap((i * 1000) / rate + 40 * Math.sin(i * 1.7)), `${rate} a second`).toBe("ok");
    }
  });

  it("counts for hours, as long as there's a short pause now and then", () => {
    const gate = new TapGate();
    let t = 0;
    for (let round = 0; round < 60; round++) {
      for (let i = 0; i < 4 * 240; i++) expect(gate.tap((t += 250))).toBe("ok");
      t += TAPPING.pauseSeconds * 1000;
    }
  });

  it("works again as soon as hands have rested", () => {
    const gate = new TapGate();
    let t = 0;
    for (let i = 0; i < 4 * (TAPPING.runSeconds + 10); i++) gate.tap((t += 250));
    expect(gate.tap((t += 250))).toBe("tired");
    expect(gate.tap(t + TAPPING.pauseSeconds * 1000)).toBe("ok");
  });
});

describe("an auto-clicker", () => {
  it("gets no more than the fastest hands", () => {
    for (const rate of [20, 100, 1000]) expect(counted(rate, 60), `${rate} a second`).toBeLessThanOrEqual(TAPPING.perSecond * 61);
  });

  it("left on overnight, stops paying after a few minutes", () => {
    const night = 8 * 3600;
    for (const rate of [2, 10, 50]) expect(counted(rate, night), `${rate} a second`).toBeLessThanOrEqual(Math.min(rate, TAPPING.perSecond) * (TAPPING.runSeconds + 2) + TAPPING.perSecond);
    // a wobble in the timing doesn't fool it
    expect(counted(10, night, Infinity, 0.5)).toBeLessThanOrEqual(TAPPING.perSecond * (TAPPING.runSeconds + 2));
  });
});
