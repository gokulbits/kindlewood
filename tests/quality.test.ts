import { describe, expect, it } from "vitest";
import { Governor } from "../src/render/quality";
import type { Quality } from "../src/render/quality";

/** Feed `seconds` of frames at `ms` each; returns every level change seen. */
function run(g: Governor, ms: number, seconds: number): Quality[] {
  const seen: Quality[] = [];
  for (let t = 0; t < seconds * 1000; t += ms) {
    const q = g.frame(ms);
    if (q !== null) seen.push(q);
  }
  return seen;
}

describe("auto graphics", () => {
  it("stays put on a device that keeps up", () => {
    const g = new Governor(2);
    expect(run(g, 16.7, 60)).toEqual([]);
    expect(g.tier).toBe(2);
  });

  it("steps down one level when frames are a bit slow", () => {
    const g = new Governor(2);
    expect(run(g, 22, 3)).toEqual([1]);
  });

  it("drops straight to Low when frames are very slow", () => {
    const g = new Governor(2);
    expect(run(g, 60, 3)).toEqual([0]);
  });

  it("ignores stalls like tab switches and the pause after loading", () => {
    const g = new Governor(2);
    g.pause(3000);
    expect(run(g, 40, 2.5)).toEqual([]);
    for (let i = 0; i < 20; i++) expect(g.frame(1000)).toBeNull();
    expect(g.tier).toBe(2);
  });

  it("tries the level above after a steady stretch, and gives up on it if it can't hold", () => {
    const g = new Governor(0);
    expect(run(g, 16.7, 35)).toEqual([1]);
    // Balanced turns out too much
    expect(run(g, 25, 4)).toEqual([0]);
    expect(g.ceiling).toBe(0);
    // so it doesn't try again
    expect(run(g, 16.7, 120)).toEqual([]);
    expect(g.tier).toBe(0);
  });

  it("settles one below a level it can't hold, even when that level is very slow", () => {
    const g = new Governor(1);
    expect(run(g, 16.7, 35)).toEqual([2]);
    // High crawls, but Balanced was fine, so back to Balanced rather than Low
    // slow frames only until it reacts, since Balanced runs fine again
    let q: Quality | null = null;
    for (let i = 0; i < 200 && q === null; i++) q = g.frame(60);
    expect(q).toBe(1);
    expect(g.ceiling).toBe(1);
    expect(run(g, 16.7, 120)).toEqual([]);
  });

  it("starts no higher than a remembered ceiling", () => {
    const g = new Governor(2, 0);
    expect(g.tier).toBe(0);
    expect(run(g, 16.7, 120)).toEqual([]);
  });
});
