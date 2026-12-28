// When the crafters' helpers have nothing to work with, they nod off. Late on, ingredients trickle
// in and are used at once, so this goes by what has lately been made, not by what's in stock.
// Only in memory: nothing here is saved.
import { clamp, smooth } from "./poses";

/** Seconds with nothing made before they put the work down. */
export const SLEEP_AFTER = 5;
/** Work has to still be coming this long after the first of it before they wake. */
export const WAKE_AFTER = 0.8;
/** Seconds they're given on first sight, before anything has had a chance to be made. */
const FIRST_LOOK = 1.5;
const DOZING_OFF = 1.4;
const GETTING_UP = 0.8;

export interface Nap {
  asleep: boolean;
  /** the helpers' craft count when last looked at */
  count: number;
  /** when something was last made */
  last: number;
  /** while asleep, when work started coming in again */
  since: number;
  /** 0 at work, 1 dozing */
  level: number;
  /** their own clock, which stops while they doze so they carry on where they left off */
  work: number;
}

export const newNap = (now: number, count: number): Nap => ({ asleep: false, count, last: now - SLEEP_AFTER + FIRST_LOOK, since: -1, level: 0, work: now });

export function stepNap(n: Nap, now: number, dt: number, count: number): void {
  if (count !== n.count) {
    if (n.asleep) {
      if (n.since < 0 || now - n.last >= SLEEP_AFTER) n.since = now;
      else if (now - n.since >= WAKE_AFTER) n.asleep = false;
    }
    n.count = count;
    n.last = now;
  } else if (!n.asleep && now - n.last >= SLEEP_AFTER) {
    n.asleep = true;
    n.since = -1;
  }
  n.level = clamp(n.level + (n.asleep ? dt / DOZING_OFF : -dt / GETTING_UP), 0, 1);
  n.work += dt * (1 - smooth(n.level));
}

/** The camp's crews, by skill: the map moves them on and the skill card reads them. */
export const naps = new Map<string, Nap>();
