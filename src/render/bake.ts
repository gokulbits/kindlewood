/**
 * A 2D context for art that's painted once and kept. It lives in main memory: Chrome can wipe
 * GPU-backed canvases in a tab left in the background, and baked art never repaints itself, so
 * the camp came back as bare dirt plots.
 */
export function bakeCtx(c: HTMLCanvasElement): CanvasRenderingContext2D {
  return c.getContext("2d", { willReadFrequently: true })!;
}

/** A blank canvas to work on and throw away, on the page or on a background thread. */
export function scratch(w: number, h: number): CanvasRenderingContext2D {
  const c = typeof document === "undefined" ? new OffscreenCanvas(w, h) : document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
}
