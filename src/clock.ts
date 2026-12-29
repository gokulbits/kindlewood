// The camp's clock. A device's own clock can be set to any hour, so the time comes from whoever
// serves the game: every reply carries the date, which costs one tiny request and tells nobody
// else anything. The time zone is still the device's, so eight in the evening is the player's own.
//
// Between requests it runs on the browser's stopwatch, which changing the device's clock doesn't
// move. With no connection there's only the device to go by; `stats.clockDebt` then takes back
// whatever a moved clock gave (see Game.step).

export interface Reading {
  /** unix ms */
  time: number;
  /** what the stopwatch said at that moment */
  at: number;
}

/** How far the device's clock and ours may drift apart before it's worth asking again. */
const DRIFT_MS = 5000;
/** How long to leave it after a request that failed. */
const RETRY_MS = 60_000;
/** A reply slower than this says too little about what time it is now. */
const SLOW_MS = 8000;

/** The date on the game's own server. HEAD, so neither the service worker nor a cache answers it. */
async function askHost(): Promise<Reading | null> {
  const from = performance.now();
  try {
    const r = await fetch("./?clock", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(SLOW_MS) });
    const at = performance.now();
    const time = Date.parse(r.headers.get("date") ?? "");
    if (!Number.isFinite(time) || at - from > SLOW_MS) return null;
    // the header is in whole seconds, and it was written about halfway through the wait
    return { time: time + 500 + (at - from) / 2, at };
  } catch {
    return null;
  }
}

export class Clock {
  private reading: (Reading & { ahead: number }) | null = null;
  private asking: Promise<boolean> | null = null;
  private failedAt = -Infinity;

  constructor(
    private ask: () => Promise<Reading | null> = askHost,
    private device: () => number = () => Date.now(),
    private stopwatch: () => number = () => performance.now(),
  ) {}

  /** True while the time comes from the internet and not from this device. */
  get trusted(): boolean {
    return this.reading !== null;
  }

  /** Unix ms. */
  now(): number {
    const { reading } = this;
    if (!reading) {
      if (this.asked) this.retry();
      return this.device();
    }
    const now = reading.time + this.stopwatch() - reading.at;
    // someone moved the device's clock, or it slept and the stopwatch stopped with it
    if (Math.abs(this.device() - now - reading.ahead) > DRIFT_MS) this.retry();
    return now;
  }

  /** The same, with hours and dates in the device's time zone. */
  date(): Date {
    return new Date(this.now());
  }

  private asked = false;
  private retry(): void {
    if (!this.asking && this.stopwatch() - this.failedAt > RETRY_MS) void this.sync();
  }

  /** Ask for the time. False when nobody answered. */
  sync(): Promise<boolean> {
    this.asked = true;
    return (this.asking ??= this.ask().then((r) => {
      this.asking = null;
      const drifted = this.reading && Math.abs(this.device() - (this.reading.time + this.stopwatch() - this.reading.at) - this.reading.ahead) > DRIFT_MS;
      if (r) {
        this.failedAt = -Infinity;
        this.reading = { ...r, ahead: this.device() - (r.time + this.stopwatch() - r.at) };
      } else {
        this.failedAt = this.stopwatch();
        // still running true: a dropped connection is no reason to stop trusting it
        if (drifted) this.reading = null;
      }
      return !!r;
    }));
  }
}

export const clock = new Clock();
