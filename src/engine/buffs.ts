// Meals and potions: eat or drink one from Stock for a boost. Boosts only count down, and only
// apply, while someone is playing, so drinking before closing the tab doesn't waste them.
import { itemById } from "./content";
import type { Effect } from "./content";
import { D } from "./num";
import type { GameState } from "./state";

export interface Buff {
  item: string;
  /** seconds of play left */
  left: number;
}

/** drinking the same thing again stacks the time, up to this many doses */
export const MAX_DOSES = 3;

export const playing = (s: GameState) => s.clockHour !== null && s.clockHour !== undefined;

export function useItem(s: GameState, id: string): string | null {
  const def = itemById.get(id);
  if (!def?.buff) return "That can't be eaten or drunk.";
  const have = s.inventory[id];
  if (!have || have.lt(1)) return `You have no ${def.name}.`;
  const cur = s.buffs.find((b) => b.item === id);
  const cap = def.buff.seconds * MAX_DOSES;
  if (cur && cur.left > cap - 1) return `${def.name} is already at its longest. Save it for later.`;
  s.inventory[id] = have.sub(1).lt(1e-9) ? D(0) : have.sub(1);
  if (cur) cur.left = Math.min(cap, cur.left + def.buff.seconds);
  else s.buffs.push({ item: id, left: def.buff.seconds });
  return null;
}

export function tickBuffs(s: GameState, dt: number): void {
  if (!playing(s) || !s.buffs.length) return;
  for (const b of s.buffs) b.left -= dt;
  s.buffs = s.buffs.filter((b) => b.left > 0);
}

export function buffEffects(s: GameState): Effect[] {
  if (!playing(s)) return [];
  const out: Effect[] = [];
  for (const b of s.buffs) out.push(...(itemById.get(b.item)?.buff?.effects ?? []));
  return out;
}

/** Plain words for a boost's effects, for tooltips and the Stock list. */
export function describeEffects(effects: Effect[]): string {
  const pct = (n: number) => `+${Math.round(n * 100)}%`;
  const what = (e: Effect) => {
    const sk = e.skill ? `${e.skill[0].toUpperCase()}${e.skill.slice(1)} ` : "";
    switch (e.type) {
      case "xpMult": return `${pct(e.add)} ${sk}XP`;
      case "yieldMult": return `${pct(e.add)} ${sk || "gathering "}yield`;
      case "autoRateMult": return `${pct(e.add)} ${sk}helper speed`;
      case "sellMult": return `${pct(e.add)} sell price`;
      case "attackMult": return `${pct(e.add)} attack`;
      case "maxHpAdd": return `+${e.add} max HP`;
      case "defenseAdd": return `+${e.add} defense`;
      case "regenMult": return `${pct(e.add)} HP regen`;
      case "dropMult": return `${pct(e.add)} rare drops`;
      case "globalMult": return `${pct(e.add)} to everything`;
      case "qualityMult": return `${pct(e.add)} ${sk}quality`;
      case "expeditionSlots": return `+${e.add} expedition crew`;
      case "healMult": return `${pct(e.add)} healing from food`;
      case "relicFind": return `${pct(e.add)} relic finds`;
      case "offlineCapHours": return `+${e.add}h offline time`;
      case "farmPlots": return `+${e.add} farm plot${e.add === 1 ? "" : "s"}`;
      default: return `${e.type} ${e.add}`;
    }
  };
  return effects.map(what).join(", ");
}
