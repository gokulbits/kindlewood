// How much work the map does each frame. High draws everything live. Balanced and Low bake each
// station's still art into an image and repaint it a few times a second, and Low also drops
// resolution and the extra effects. Auto picks the level from how fast frames actually come.

export type Quality = 0 | 1 | 2;
export type Pick = "auto" | Quality;
export const QUALITY_NAMES: Record<Quality, string> = { 0: "Low", 1: "Balanced", 2: "High" };

export interface Tier {
  /** highest device pixel ratio the map renders at */
  dpr: number;
  /** seconds between repaints of station art that moves a little (crops, reeds, banners) */
  sway: number;
  /** seconds between repaints of workers and fish */
  crew: number;
  /** art layers allowed to repaint in one frame, so repaints spread out */
  budget: number;
  /** smoke and cloud shadows */
  fx: boolean;
  /** the frosted blur behind the panel, which the GPU redoes whenever the map moves */
  blur: boolean;
  /** depth of field: things away from the middle go soft */
  depth: boolean;
}

/** What each level does. Station art lives on the GPU; these say how often the moving parts rebuild. */
export const TIERS: Record<Quality, Tier> = {
  0: { dpr: 1, sway: 1 / 4, crew: 1 / 20, budget: 1, fx: false, blur: false, depth: false },
  1: { dpr: 1.5, sway: 1 / 10, crew: 1 / 30, budget: 2, fx: true, blur: false, depth: true },
  2: { dpr: 2, sway: 1 / 15, crew: 1 / 30, budget: 3, fx: true, blur: true, depth: true },
};

/** Frames slower than this on average (a 60 Hz screen missing more than about 1 in 12) mean step down. */
const SLOW_MS = 18;
/** Frames this slow (about 33 fps) skip straight to Low. */
const AWFUL_MS = 30;
/** Frames this quick on average mean we're pinned at the display's rate with room to spare. */
const QUICK_MS = 17.5;
/** Average over this much time before deciding anything. */
const WINDOW_MS = 1500;
/** How long a level has to hold steady before trying the one above it. */
const CLIMB_AFTER_MS = 30000;
/** A climb that turns slow within this long was a mistake: don't try it again this visit. */
const FAILED_CLIMB_MS = 8000;

/** Watches frame times and moves the level up or down. */
export class Governor {
  private ms = 0;
  private n = 0;
  private age = 0;
  private climbed = false;
  private wait = 0;

  /** `ceiling` is the highest level worth trying; a climb that fails lowers it. */
  constructor(
    public tier: Quality,
    public ceiling: Quality = 2,
  ) {
    this.tier = Math.min(tier, ceiling) as Quality;
  }

  /** Ignore the next stretch, e.g. while the page is still settling in. */
  pause(ms: number): void {
    this.wait = Math.max(this.wait, ms);
    this.ms = this.n = 0;
  }

  /** One frame's length in ms. Returns the new level when it changes. */
  frame(ms: number): Quality | null {
    if (this.wait > 0) {
      this.wait -= ms;
      return null;
    }
    // stalls and tab switches aren't the map's fault
    if (ms > 250) {
      this.ms = this.n = 0;
      return null;
    }
    this.ms += ms;
    this.n++;
    this.age += ms;
    if (this.ms < WINDOW_MS) return null;
    const avg = this.ms / this.n;
    this.ms = this.n = 0;
    if (avg > SLOW_MS && this.tier > 0) {
      const down = (this.tier - 1) as Quality;
      // a climb that didn't hold goes back to the level that did, however slow it got
      if (this.climbed && this.age < FAILED_CLIMB_MS) {
        this.ceiling = down;
        return this.set(down);
      }
      return this.set(avg > AWFUL_MS ? 0 : down);
    }
    if (avg < QUICK_MS && this.tier < this.ceiling && this.age > CLIMB_AFTER_MS) {
      const next = this.set((this.tier + 1) as Quality);
      this.climbed = true;
      return next;
    }
    return null;
  }

  private set(q: Quality): Quality {
    this.tier = q;
    this.age = 0;
    this.climbed = false;
    // give the new level a moment before judging it
    this.wait = 1000;
    return q;
  }
}

const PICK_KEY = "kindlewood.gfx";
const AUTO_KEY = "kindlewood.gfxAuto";
const CEILING_KEY = "kindlewood.gfxCeiling";

const store = typeof localStorage === "undefined" ? null : localStorage;

function readLevel(v: string | null | undefined): Quality | null {
  return v === "0" || v === "1" || v === "2" ? (Number(v) as Quality) : null;
}

/** The player's choice (kept per device, not in the save) plus the auto level. */
class Graphics {
  pick: Pick = readLevel(store?.getItem(PICK_KEY)) ?? "auto";
  governor = new Governor(readLevel(store?.getItem(AUTO_KEY)) ?? 2, readLevel(store?.getItem(CEILING_KEY)) ?? 2);
  private listeners: ((q: Quality) => void)[] = [];

  get level(): Quality {
    return this.pick === "auto" ? this.governor.tier : this.pick;
  }

  setPick(p: Pick): void {
    this.pick = p;
    store?.setItem(PICK_KEY, String(p));
    if (p === "auto") {
      // picking Auto again starts the search over, in case this device has changed
      store?.removeItem(CEILING_KEY);
      this.governor = new Governor(this.governor.tier);
      this.governor.pause(2000);
    }
    this.notify();
  }

  frame(ms: number): void {
    if (this.pick !== "auto") return;
    const q = this.governor.frame(ms);
    if (q === null) return;
    store?.setItem(AUTO_KEY, String(q));
    store?.setItem(CEILING_KEY, String(this.governor.ceiling));
    this.notify();
  }

  onChange(fn: (q: Quality) => void): void {
    this.listeners.push(fn);
  }

  private notify(): void {
    for (const fn of this.listeners) fn(this.level);
  }
}

export const graphics = new Graphics();
