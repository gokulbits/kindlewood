// The people behind the orders. Fourteen neighbours come by with the same faces and names each time,
// and each has a story told a step at a time as you fill their orders, with a keepsake at the end.
// None of it pays anything: orders are worth the same whoever brings them.
import data from "../data/regulars.json";
import { dayPart } from "./daytime";
import { seasonFor } from "./achievements";
import { workById } from "./works";
import type { GameState } from "./state";
import { hashInt } from "./rng";

interface Aside {
  /** when it's worth saying; left out, any time */
  when?: string;
  say: string;
}

export interface RegularDef {
  id: string;
  name: string;
  /** what they want each kind of goods for */
  needs: Record<string, string>;
  story: string[];
  keepsake: { name: string; text: string };
  asides: Aside[];
}

export interface RegularState {
  /** orders filled for them, ever */
  served: number;
  /** steps of their story the player has read */
  heard: number;
}

/** regular id -> how well you know them; only those you've served are listed */
export type RegularsState = Record<string, RegularState>;

export const REGULARS: RegularDef[] = data.people;
/** Orders filled for someone when each step of their story opens. */
export const STEPS: number[] = data.steps;
export const regularById = new Map(REGULARS.map((r) => [r.id, r]));
const byName = new Map(REGULARS.map((r) => [r.name, r]));
/** Orders keep the name they came with, so ones saved before the regulars had stories still match. */
export const regularNamed = (who: string) => byName.get(who);

/** Steps of the story open to someone served this often. */
export const stepsOpen = (served: number) => STEPS.filter((n) => served >= n).length;
export const hasKeepsake = (r: RegularState | undefined) => !!r && stepsOpen(r.served) >= STEPS.length;
/** What's on the shelf: it goes up when you hear the end of their story. */
export const keepsakes = (s: GameState) => REGULARS.filter((r) => (s.regulars[r.id]?.heard ?? 0) >= STEPS.length);
/** Someone with a part of their story you haven't read yet. */
export const untold = (s: GameState) => REGULARS.filter((r) => (s.regulars[r.id]?.heard ?? 0) < stepsOpen(s.regulars[r.id]?.served ?? 0));

/** Count an order filled for them. True if it opened the next step of their story. */
export function serve(s: GameState, who: string): RegularDef | null {
  const def = byName.get(who);
  if (!def) return null;
  const r = (s.regulars[def.id] ??= { served: 0, heard: 0 });
  const before = stepsOpen(r.served);
  r.served++;
  return stepsOpen(r.served) > before ? def : null;
}

/** The player has read their story up to where it's open. */
export function hear(s: GameState, id: string): void {
  const r = s.regulars[id];
  if (r) r.heard = Math.max(r.heard, stepsOpen(r.served));
}

/** Seasons an aside can wait for, by a short word. */
const SEASONS: Record<string, string> = { thaw: "The Thaw", forge: "Forge Week", drums: "War Drums", waters: "Still Waters", bountiful: "Bountiful" };
const DAY_PARTS = ["dawn", "day", "dusk", "night"];
const known = (when: string) => ["friend", "dog", "rekindled", "replanted", ...DAY_PARTS].includes(when) || when in SEASONS || workById.has(when);

/** Whether it's the moment for an aside. A great work's id means once some of it stands. */
function apt(s: GameState, r: RegularDef, when: string | undefined, hour: number): boolean {
  if (!when) return true;
  if (when === "friend") return hasKeepsake(s.regulars[r.id]);
  if (when === "dog") return !!s.dog.name;
  if (when === "rekindled") return s.prestige.rekindles > 0;
  if (when === "replanted") return s.grove.replants > 0;
  if (DAY_PARTS.includes(when)) return dayPart(hour) === when;
  if (when in SEASONS) return seasonFor(s.lastTickAt).name === SEASONS[when];
  return (s.works[when]?.stage ?? 0) > 0;
}

/** What a visitor says while they wait: something about today if they can, and it stays the same for the whole visit. */
export function aside(s: GameState, who: string, visit: number, hour: number): string | null {
  const def = byName.get(who);
  if (!def) return null;
  const fits = def.asides.filter((a) => apt(s, def, a.when, hour));
  const pick = fits[hashInt(visit * 7919 + 17) % fits.length];
  return pick ? pick.say.replaceAll("{dog}", s.dog.name) : null;
}

/** For content checks. */
export function regularErrors(): string[] {
  const errs: string[] = [];
  const seen = new Set<string>();
  for (const r of REGULARS) {
    if (seen.has(r.id) || seen.has(r.name)) errs.push(`regular ${r.id}: used twice`);
    seen.add(r.id).add(r.name);
    if (r.story.length !== STEPS.length) errs.push(`regular ${r.id}: ${r.story.length} story steps, expected ${STEPS.length}`);
    for (const k of ["planks", "goods", "bars"]) if (!r.needs[k] || r.needs[k].length > 80) errs.push(`regular ${r.id}: needs a short reason for ${k}`);
    if (!r.asides.some((a) => !a.when)) errs.push(`regular ${r.id}: nothing to say on an ordinary day`);
    for (const a of r.asides) if (a.when && !known(a.when)) errs.push(`regular ${r.id}: unknown time "${a.when}"`);
  }
  return errs;
}
