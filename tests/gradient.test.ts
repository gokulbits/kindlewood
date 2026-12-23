import { describe, expect, it } from "vitest";
import { Gradient } from "../src/render/gpu/canvas";

// every different set of stops becomes a texture that's kept for good
describe("gradients that pulse", () => {
  it("use a small, fixed set of colours however long they run", () => {
    const seen = new Set<string>();
    for (let t = 0; t < 600; t += 1 / 15) {
      const g = new Gradient("radial", [0, 0, 4, 0, 0, 60]);
      g.addColorStop(0, `rgba(111,224,160,${0.3 + Math.sin(t * 2) * 0.06})`);
      seen.add(g.stops[0][1]);
    }
    expect(seen.size).toBeLessThan(10);
  });

  it("leave other colours alone", () => {
    const g = new Gradient("linear", [0, 0, 1, 0]);
    for (const c of ["#ff8800", "rgb(12,34,56)", "rgba(1,2,3,0)", "rgba(80,76,70,1)"]) g.addColorStop(0, c);
    expect(g.stops.map((s) => s[1])).toEqual(["#ff8800", "rgb(12,34,56)", "rgba(1,2,3,0)", "rgba(80,76,70,1)"]);
  });
});
