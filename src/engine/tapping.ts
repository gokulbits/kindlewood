// Keeps auto-clickers from playing the game. Tapping should pay a person at the camp, not a machine
// left running overnight. Nobody tapping by hand should ever notice this is here.

export const TAPPING = {
  /** taps a second that count, all fingers together; two quick thumbs manage about ten */
  perSecond: 12,
  /** seconds of tapping without a pause before hands need a rest */
  runSeconds: 300,
  /** seconds without a tap that make a pause */
  pauseSeconds: 2,
};

/** ok: it counts. fast: more than hands can do, ignored. tired: ignored until there's a pause. */
export type TapVerdict = "ok" | "fast" | "tired";

export class TapGate {
  private left = TAPPING.perSecond;
  private last = -Infinity;
  private since = 0;

  /** Judge a tap at `now` (milliseconds on any steady clock). Ignored taps still count as tapping, so a machine never gets its pause. */
  tap(now: number): TapVerdict {
    const gap = Math.max(0, (now - this.last) / 1000);
    if (gap >= TAPPING.pauseSeconds) this.since = now;
    this.last = now;
    this.left = Math.min(TAPPING.perSecond, this.left + gap * TAPPING.perSecond);
    if (now - this.since > TAPPING.runSeconds * 1000) return "tired";
    if (this.left < 1) return "fast";
    this.left--;
    return "ok";
  }
}
