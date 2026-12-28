import { describe, expect, it } from "vitest";
import { BOUNDS, GROUND, MAX_ZOOM, MIN_ZOOM, SURROUND, clampCamera, zoomFor } from "../src/render/camera";
import type { View } from "../src/render/camera";
import { plantSurround } from "../src/render/layout";
import { skills } from "../src/engine/content";
import { WORKS } from "../src/engine/works";

// window sizes, with the panel beside the map (wide) or a sheet under it (phones), open and tucked
const SIZES: [number, number][] = [[1280, 800], [1920, 1080], [2560, 1080], [3440, 1440], [3840, 2160], [5120, 1440], [320, 568], [390, 844], [430, 932], [820, 1180], [844, 390], [1024, 768], [7680, 2160]];
const HUD = 43;
function insets(w: number, h: number): View["inset"][] {
  return w <= 820 ? [{ right: 0, bottom: Math.round((h - HUD) * 0.58) + 6 }, { right: 0, bottom: 63 }] : [{ right: 396, bottom: 0 }, { right: 0, bottom: 0 }];
}

/** Every view, including a zoom still fitted to the panel as it was a moment ago. */
function views(): View[] {
  return SIZES.flatMap(([w, h]) =>
    insets(w, h).flatMap((inset) =>
      insets(w, h).flatMap((was) => [MIN_ZOOM, 1, MAX_ZOOM].map((u) => ({ W: w, H: h - HUD, inset, zoom: zoomFor(w, h - HUD, was, u) }))),
    ),
  );
}

const at = (x: number, y: number, v: View) => {
  const c = { x, y };
  clampCamera(c, v);
  return c;
};

describe("camera limits", () => {
  it("never shows past the trees, however far it's dragged", () => {
    for (const v of views())
      for (const [x, y] of [[-1e6, -1e6], [1e6, 1e6]]) {
        const c = at(x, y, v);
        const hw = v.W / 2 / v.zoom;
        const hh = v.H / 2 / v.zoom;
        expect(c.x - hw).toBeGreaterThanOrEqual(SURROUND.x0 - 0.01);
        expect(c.x + hw).toBeLessThanOrEqual(SURROUND.x1 + 0.01);
        expect(c.y - hh).toBeGreaterThanOrEqual(SURROUND.y0 - 0.01);
        expect(c.y + hh).toBeLessThanOrEqual(SURROUND.y1 + 0.01);
      }
  });

  it("can bring every station out from beside the panel", () => {
    const spots = [...skills.map((s) => s.station), ...WORKS];
    for (const v of views()) {
      const hw = v.W / 2 / v.zoom;
      const hh = v.H / 2 / v.zoom;
      for (const s of spots) {
        // aim the middle of what's showing at it, as the scene does
        const c = at(s.x + v.inset.right / 2 / v.zoom, s.y + v.inset.bottom / 2 / v.zoom, v);
        expect(s.x).toBeGreaterThan(c.x - hw);
        expect(s.x).toBeLessThan(c.x + hw - v.inset.right / v.zoom);
        expect(s.y).toBeGreaterThan(c.y - hh);
        expect(s.y).toBeLessThan(c.y + hh - v.inset.bottom / v.zoom);
      }
    }
  });

  it("leaves no bare patch in the wood beyond the painted ground", () => {
    const trees = plantSurround(GROUND, SURROUND);
    for (let y = SURROUND.y0 + 60; y < SURROUND.y1 - 60; y += 90)
      for (let x = SURROUND.x0 + 60; x < SURROUND.x1 - 60; x += 90) {
        if (x > GROUND.x0 && x < GROUND.x1 && y > GROUND.y0 && y < GROUND.y1) continue;
        expect(trees.some((t) => Math.hypot(t.x - x, t.y - y) < 100)).toBe(true);
      }
    expect(BOUNDS.x1).toBeLessThan(GROUND.x1);
  });
});
