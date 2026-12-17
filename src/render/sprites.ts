import { busy, forget } from "./gpu/textures";
import { bakeCtx } from "./bake";

// Little pictures drawn once and reused: a crop plant, a herb clump, a lily pad. Drawing one of
// these is a single image copy instead of a dozen shapes, which is what slower GPUs choke on.

interface Sprite {
  img: HTMLCanvasElement;
  r: number;
  used: number;
}

export class Sprites {
  /** device pixels per world unit, so sprites stay as sharp as the layer they land in */
  scale = 1;
  private cache = new Map<string, Sprite>();
  private clock = 0;

  /** Draw `paint` (which draws around 0,0, inside radius r) at x,y, turned by rot. */
  draw(ctx: CanvasRenderingContext2D, key: string, r: number, x: number, y: number, rot: number, paint: (g: CanvasRenderingContext2D) => void): void {
    const k = `${key}|${this.scale}`;
    let s = this.cache.get(k);
    if (!s) {
      if (this.cache.size > 2000) this.prune();
      const img = document.createElement("canvas");
      img.width = img.height = Math.ceil(r * 2 * this.scale);
      const g = bakeCtx(img);
      g.setTransform(this.scale, 0, 0, this.scale, r * this.scale, r * this.scale);
      paint(g);
      s = { img, r, used: 0 };
      this.cache.set(k, s);
    }
    s.used = ++this.clock;
    if (rot === 0) {
      ctx.drawImage(s.img, x - r, y - r, r * 2, r * 2);
      return;
    }
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.drawImage(s.img, -r, -r, r * 2, r * 2);
    ctx.restore();
  }

  clear(): void {
    for (const s of this.cache.values()) forget(s.img);
    this.cache.clear();
  }

  /** Forget the least recently drawn half, e.g. growth stages long gone. */
  private prune(): void {
    const order = [...this.cache.entries()].sort((a, b) => a[1].used - b[1].used);
    for (const [k, s] of order.slice(0, order.length / 2)) {
      if (busy(s.img)) continue;
      forget(s.img);
      this.cache.delete(k);
    }
  }
}
