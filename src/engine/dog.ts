// The camp dog. A stray turns up once there's been a fire going for a while, and stays for good if
// you give it a name. It earns nothing and needs nothing: it goes and sits by whatever's waiting for
// you, so a glance at the map says what to do next.
import type { GameState } from "./state";
import { anyClaimable, claimable } from "./daily";
import { autoRate, computeMods } from "./modifiers";
import { ripePlots } from "./farm";
import { canDeliver } from "./orders";
import { pinReady } from "./pins";
import { regularNamed, untold } from "./regulars";
import { skillUnlocked } from "./sim";

export interface DogState {
  /** empty until it's been taken in */
  name: string;
}

export const DOG = {
  /** seconds of play before the stray turns up */
  after: 600,
  longest: 14,
};

export const newDog = (): DogState => ({ name: "" });
/** A stray is hanging about, waiting to be asked in. */
export const strayAbout = (s: GameState) => !s.dog.name && s.stats.playSeconds >= DOG.after;

/** What a typed name comes to: one line, no odd spaces, not too long. */
export const cleanName = (raw: string) => [...raw.replace(/[\p{C}\s]+/gu, " ").trim()].slice(0, DOG.longest).join("").trim();

export function nameDog(s: GameState, raw: string): boolean {
  const name = cleanName(raw);
  if (!name) return false;
  s.dog.name = name;
  return true;
}

/** Something the dog has noticed, and where it goes to sit about it. */
export type Errand =
  | { why: "crew" }
  | { why: "order"; slot: number }
  | { why: "story"; id: string; slot: number }
  | { why: "pin"; kind: "building" | "work"; id: string }
  | { why: "crops" }
  | { why: "elite" }
  | { why: "tasks" };

/** The first thing waiting for the player, most worth their while first; null when all's well. */
export function errand(s: GameState): Errand | null {
  if (s.expeditions.trips.some((t) => t.left <= 0)) return { why: "crew" };
  const pin = pinReady(s);
  if (pin && pin.kind !== "item") return { why: "pin", kind: pin.kind, id: pin.id };
  const slot = s.orders.open.findIndex((o) => canDeliver(s, o));
  if (slot >= 0) return { why: "order", slot };
  const teller = untold(s)[0];
  if (teller) return { why: "story", id: teller.id, slot: s.orders.open.findIndex((o) => regularNamed(o.who) === teller) };
  if (anyClaimable(s)) return { why: "tasks" };
  if (s.hunts.elite && !s.hunts.hunting) return { why: "elite" };
  if (skillUnlocked(s, "farming") && ripePlots(s) > 0 && autoRate(computeMods(s), "farming") <= 0) return { why: "crops" };
  return null;
}

/** Where in the side panel that is: the tab, the skill it's under, and the card to point at. */
export function lookFor(s: GameState, e: Exclude<Errand, { why: "story" }>): { tab: string; skill?: string; at: string } {
  switch (e.why) {
    case "crew":
      return { tab: "trips", at: `trip-${s.expeditions.trips.findIndex((t) => t.left <= 0)}` };
    case "order":
      return { tab: "orders", at: `order-${s.orders.open[e.slot]?.id}` };
    case "pin":
      return { tab: "build", at: `${e.kind}-${e.id}` };
    case "tasks": {
      const i = s.daily.tasks.findIndex((t) => claimable(s, t));
      return { tab: "goals", at: i < 0 ? "chest" : `task-${i}` };
    }
    case "elite":
      return { tab: "skills", skill: "combat", at: "hunt" };
    case "crops":
      return { tab: "skills", skill: "farming", at: "skill" };
  }
}
