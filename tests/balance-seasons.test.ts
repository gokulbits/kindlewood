import { describe, expect, it } from "vitest";
import { boonFor, seasonFor } from "../src/engine/achievements";
import { newGame } from "../src/engine/state";
import { playActive, playIdle } from "./balance/bot";

describe("the balance bot's calendar", () => {
  it("moves the date on as it plays", () => {
    const s = newGame(0);
    playActive(s, 60);
    expect(s.lastTickAt).toBe(60_000);
    playIdle(s, 7200, 1800);
    expect(s.lastTickAt).toBe(7_260_000);
  });

  it("sees several seasons and boons over a two-month run", () => {
    const days = Array.from({ length: 62 }, (_, d) => d * 86_400_000);
    expect(new Set(days.map((t) => seasonFor(t).id)).size).toBeGreaterThan(3);
    expect(new Set(days.map((t) => boonFor(t).id)).size).toBeGreaterThan(5);
  });
});
