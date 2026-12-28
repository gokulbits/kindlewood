// How far the camera may go, and how much land has to be there for it to look at. Kept apart from
// the scene so it can be tested: whatever the camera can show must be ground or forest.

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface View {
  W: number;
  H: number;
  zoom: number;
  /** screen px of the map covered by the floating panel */
  inset: { right: number; bottom: number };
}

/** Where the camp is: the part of the map the camera roams. */
export const BOUNDS: Box = { x0: -200, y0: -320, x1: 1400, y1: 1160 };

/** Area the painted ground covers: the map plus a margin for the camera's edge views. */
export const GROUND: Box = { x0: BOUNDS.x0 - 320, y0: BOUNDS.y0 - 280, x1: BOUNDS.x1 + 320, y1: BOUNDS.y1 + 280 };

/**
 * Plain forest beyond the painted ground. Zoomed out on a very wide window, or sliding stations
 * out from behind the panel on a phone, the camera sees this far.
 */
export const SURROUND: Box = { x0: -1600, y0: -800, x1: 3000, y1: 2700 };

export const MIN_ZOOM = 0.55;
export const MAX_ZOOM = 2.2;

// world units that should fit on screen
const VIEW_W = 640;
const VIEW_H = 460;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** Zoom that fits the camp in what the panel leaves showing; the player's zoom multiplies this. */
export function baseZoom(W: number, H: number, inset: View["inset"]): number {
  return clamp(Math.min((W - inset.right) / VIEW_W, (H - inset.bottom) / VIEW_H), 0.4, 2.2);
}

/** The zoom to use. Only a window bigger than any tested would be held back by the land's size. */
export function zoomFor(W: number, H: number, inset: View["inset"], userZoom: number): number {
  return Math.max(baseZoom(W, H, inset) * userZoom, W / (SURROUND.x1 - SURROUND.x0), H / (SURROUND.y1 - SURROUND.y0));
}

export function clampCamera(c: { x: number; y: number }, v: View): void {
  const hw = v.W / 2 / v.zoom;
  const hh = v.H / 2 / v.zoom;
  // the panel covers the right or bottom edge, so let the map slide that much further to bring those stations into view
  const ex = v.inset.right / v.zoom;
  const ey = v.inset.bottom / v.zoom;
  // zoomed out past the map's size: keep it centred rather than pinned to a corner
  c.x = hw * 2 >= BOUNDS.x1 - BOUNDS.x0 + ex ? (BOUNDS.x0 + BOUNDS.x1 + ex) / 2 : clamp(c.x, BOUNDS.x0 + hw, BOUNDS.x1 - hw + ex);
  c.y = hh * 2 >= BOUNDS.y1 - BOUNDS.y0 + ey ? (BOUNDS.y0 + BOUNDS.y1 + ey) / 2 : clamp(c.y, BOUNDS.y0 + hh, BOUNDS.y1 - hh + ey);
  // and never past the last of the trees
  c.x = clamp(c.x, SURROUND.x0 + hw, SURROUND.x1 - hw);
  c.y = clamp(c.y, SURROUND.y0 + hh, SURROUND.y1 - hh);
}
