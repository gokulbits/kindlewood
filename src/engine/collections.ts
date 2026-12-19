import { type Effect, type ZoneDef, handmadeZoneCount, zoneAt } from "./content";
import { events } from "./sim";
import type { GameState } from "./state";

/** Zones with a set to collect: the handmade ones plus one for all of the Deepwild. */
export function setZones(): ZoneDef[] {
  const out: ZoneDef[] = [];
  for (let i = 0; i <= handmadeZoneCount; i++) {
    const z = zoneAt(i)!;
    if (z.set) out.push(z);
  }
  return out;
}

/** Deepwild zones share one set, so key it by the set's name rather than each depth. */
const setKey = (z: ZoneDef) => (z.index >= handmadeZoneCount ? "deepwild" : z.id);

export interface SetProgress {
  key: string;
  zone: ZoneDef;
  items: { item: string; tier: string; found: boolean }[];
  done: boolean;
}

export function setProgress(s: GameState): SetProgress[] {
  const found = new Set(s.found);
  return setZones().map((z) => {
    const items = z.drops.map((d) => ({ item: d.item, tier: d.tier ?? "rare", found: found.has(d.item) }));
    return { key: setKey(z), zone: z, items, done: items.every((x) => x.found) };
  });
}

export function setsDone(s: GameState): number {
  return setProgress(s).filter((p) => p.done).length;
}

/** Every finished set's bonus, plus a little extra for finishing them all. */
export function collectionEffects(s: GameState): { effect: Effect; times: number }[] {
  const all = setProgress(s);
  const out: { effect: Effect; times: number }[] = [];
  for (const p of all) if (p.done) for (const e of p.zone.set!.effects) out.push({ effect: e, times: 1 });
  if (all.length && all.every((p) => p.done)) out.push({ effect: { type: "globalMult", add: 0.25 }, times: 1 });
  return out;
}

/** Note a combat find. Fires an event the first time it finishes a set. */
export function markFound(s: GameState, item: string): void {
  if (s.found.includes(item)) return;
  const before = new Set(setProgress(s).filter((p) => p.done).map((p) => p.key));
  s.found.push(item);
  const now = setProgress(s);
  for (const p of now) {
    if (p.done && !before.has(p.key)) events.push({ type: "setComplete", zone: p.key, all: now.every((x) => x.done) });
  }
}
