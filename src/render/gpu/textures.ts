import { CanvasSource, Rectangle, Texture } from "pixi.js";

// GPU copies of the canvases the art draws from: the atlas, baked ground, label and sprite
// caches. Uploaded once; a canvas that gets repainted has to say so with markDirty.

const bases = new WeakMap<object, Texture>();
const all = new Set<Texture>();
const subs = new WeakMap<Texture, Map<string, Texture>>();

export function textureOf(img: HTMLCanvasElement | OffscreenCanvas): Texture {
  let t = bases.get(img);
  if (!t) {
    // mipmaps keep big art from shimmering when it's drawn small, as at full-map zoom
    const source = new CanvasSource({ resource: img as HTMLCanvasElement, autoGenerateMipmaps: true, scaleMode: "linear" });
    t = new Texture({ source });
    bases.set(img, t);
    all.add(t);
  }
  return t;
}

/** The part sx,sy,sw,sh of a canvas, as when drawImage is given a source rectangle. */
export function subTexture(img: HTMLCanvasElement | OffscreenCanvas, sx: number, sy: number, sw: number, sh: number): Texture {
  const base = textureOf(img);
  if (sx === 0 && sy === 0 && sw === img.width && sh === img.height) return base;
  let m = subs.get(base);
  if (!m) subs.set(base, (m = new Map()));
  const key = `${sx},${sy},${sw},${sh}`;
  let t = m.get(key);
  if (!t) {
    t = new Texture({ source: base.source, frame: new Rectangle(sx, sy, sw, sh) });
    m.set(key, t);
  }
  return t;
}

/** The canvas was repainted (or resized): upload it again. */
export function markDirty(img: HTMLCanvasElement | OffscreenCanvas): void {
  const t = bases.get(img);
  if (!t) return;
  if (t.source.pixelWidth !== img.width || t.source.pixelHeight !== img.height) {
    forget(img);
    return;
  }
  t.source.update();
}

// Every drawing run keeps the set of images it drew this time round; an image still on screen
// in any of them must not be freed, or the GPU would draw from a destroyed texture.
const users = new Set<Set<object>>();

export function track(uses: Set<object>): void {
  users.add(uses);
}

export function untrack(uses: Set<object>): void {
  users.delete(uses);
}

export function busy(img: object): boolean {
  for (const u of users) if (u.has(img)) return true;
  return false;
}

/** The canvas is going away: free its GPU copy. */
export function forget(img: HTMLCanvasElement | OffscreenCanvas): void {
  const t = bases.get(img);
  if (!t) return;
  bases.delete(img);
  all.delete(t);
  for (const s of subs.get(t)?.values() ?? []) s.destroy(false);
  subs.delete(t);
  t.destroy(true);
}

/** Drop every GPU copy so each canvas goes up again on its next draw. */
export function reuploadAll(): void {
  for (const t of all) t.source.unload();
}
