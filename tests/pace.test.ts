import { describe, expect, it } from "vitest";
import { config } from "../src/engine/content";
import { computeMods, xpMult, xpPace } from "../src/engine/modifiers";
import { newGame } from "../src/engine/state";

describe("per-skill XP pace", () => {
  const pace = config.xpPace as Record<string, number>;

  it("barely touches the early levels and reaches its full value at 99", () => {
    expect(pace.smithing).toBeLessThan(1);
    expect(xpPace("smithing", 1)).toBeGreaterThan(0.99);
    expect(xpPace("smithing", 99)).toBeCloseTo(pace.smithing);
    expect(xpPace("smithing", 60)).toBeLessThan(xpPace("smithing", 30));
  });

  it("leaves skills without a pace alone", () => {
    expect(pace.whittling).toBeUndefined();
    expect(xpPace("whittling", 99)).toBe(1);
  });

  it("follows the skill's level in the XP multiplier", () => {
    const s = newGame(0);
    s.skills.smithing = { level: 80, xp: 0 };
    const m = computeMods(s);
    // the day's boon or season can add XP on top
    expect(xpMult(m, "smithing") / Math.max(0.1, 1 + m.get("xpMult", "smithing"))).toBeCloseTo(xpPace("smithing", 80));
  });
});
