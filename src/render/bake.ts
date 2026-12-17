/**
 * A 2D context for art that's painted once and kept. It lives in main memory: Chrome can wipe
 * GPU-backed canvases in a tab left in the background, and baked art never repaints itself, so
 * the camp came back as bare dirt plots.
 */
export function bakeCtx(c: HTMLCanvasElement): CanvasRenderingContext2D {
  return c.getContext("2d", { willReadFrequently: true })!;
}
