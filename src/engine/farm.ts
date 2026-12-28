// Farming: crops grow in plots on their own clock. Farmhands harvest and replant ripe plots;
// with none, a ripe plot just waits for the player to come and harvest it.
import { skillById } from "./content";
import type { NodeDef } from "./content";
import { D, Decimal } from "./num";
import type { Mods } from "./modifiers";
import { autoRate, clickPower, yieldMult, xpMult } from "./modifiers";
import type { GameState } from "./state";

export interface Plot {
  /** crop id, or null for bare earth */
  crop: string | null;
  /** 0 to 1 = ripe */
  grown: number;
  /**
   * How much of that came from tending. Those taps have had their XP, so the harvest leaves it out.
   * Not saved: a reload forgets it, which is worth one harvest at most.
   */
  tended?: number;
}

export interface FarmState {
  plots: Plot[];
}

export const FARM = {
  basePlots: 4,
  /** 8 from the Fields and 2 from the Glasshouse */
  maxPlots: 14,
  /**
   * A tap on a field with nothing ripe tends it: this many crops' worth of growth per click power,
   * shared by the whole field, so more plots don't make each tap worth more than a swing of the axe.
   */
  tend: 1,
  /** each farmhand also makes the crops grow this much faster */
  handGrow: 2.5,
};

export const newFarm = (): FarmState => ({ plots: [] });

export const cropDef = (id: string | null): NodeDef | undefined =>
  id ? skillById.get("farming")?.nodes?.find((n) => n.id === id) : undefined;

export const plotCount = (m: Mods) => Math.min(FARM.maxPlots, FARM.basePlots + Math.floor(m.get("farmPlots")));

/** Growth per second as a fraction of the crop's growing time. */
export function growSpeed(m: Mods): number {
  return Math.max(0.1, 1 + m.get("autoRateMult", "farming")) * (1 + autoRate(m, "farming") * FARM.handGrow);
}

function fitPlots(s: GameState, m: Mods): void {
  const n = plotCount(m);
  while (s.farm.plots.length < n) s.farm.plots.push({ crop: null, grown: 0 });
  if (s.farm.plots.length > n) s.farm.plots.length = n;
}

export interface Harvest {
  item: string;
  qty: Decimal;
  xp: number;
  plots: number;
}

function reap(_s: GameState, m: Mods, plot: Plot, out: Harvest | null, xpFactor: number, add: (item: string, q: Decimal) => void, addXp: (xp: number) => void): Harvest | null {
  const def = cropDef(plot.crop);
  if (!def) return out;
  const qty = D((def.yield ?? 6) * yieldMult(m, "farming"));
  const xp = def.xp * (def.yield ?? 6) * (1 - Math.min(1, plot.tended ?? 0)) * xpMult(m, "farming") * xpFactor;
  plot.tended = Math.max(0, (plot.tended ?? 0) - 1);
  add(def.item, qty);
  addXp(xp);
  if (!out || out.item !== def.item) out = { item: def.item, qty: D(0), xp: 0, plots: 0 };
  out.qty = out.qty.add(qty);
  out.xp += xp;
  out.plots++;
  return out;
}

/** Time passing on the farm. Farmhands harvest and replant; ripe plots wait for the player otherwise. */
export function tickFarm(
  s: GameState,
  m: Mods,
  dt: number,
  crop: NodeDef | undefined,
  xpFactor: number,
  add: (item: string, q: Decimal) => void,
  addXp: (xp: number) => void,
): void {
  fitPlots(s, m);
  const hands = autoRate(m, "farming") > 0;
  const speed = growSpeed(m);
  for (const p of s.farm.plots) {
    if (!p.crop) {
      if (hands && crop) p.crop = crop.id;
      continue;
    }
    const def = cropDef(p.crop);
    if (!def) {
      p.crop = null;
      continue;
    }
    p.grown += (dt * speed) / (def.grow ?? 60);
    if (!hands) {
      p.grown = Math.min(1, p.grown);
      continue;
    }
    // a long offline stretch can ripen a plot more than once
    let guard = 0;
    while (p.grown >= 1 && guard++ < 1000) {
      reap(s, m, p, null, xpFactor, add, addXp);
      p.grown -= 1;
      if (crop && p.crop !== crop.id) {
        p.crop = crop.id;
        p.grown = 0;
      }
    }
  }
}

/** A tap on the field: harvest whatever's ripe and replant, or tend the crops if nothing is. */
export function tapFarm(
  s: GameState,
  m: Mods,
  crop: NodeDef | undefined,
  add: (item: string, q: Decimal) => void,
  addXp: (xp: number) => void,
): (Harvest & { tended: boolean }) | null {
  fitPlots(s, m);
  // a tap is worth one crop's XP, like a swing of the axe. Paying a whole field's worth for each
  // harvest a few taps had forced took Farming from 51 to 58 in five minutes
  const tapXp = (def: NodeDef | undefined) => {
    const xp = (def?.xp ?? 0) * xpMult(m, "farming");
    addXp(xp);
    return xp;
  };
  let out: Harvest | null = null;
  for (const p of s.farm.plots) {
    if (p.crop && p.grown >= 1) {
      out = reap(s, m, p, out, 1, add, addXp);
      p.crop = crop?.id ?? null;
      p.grown = 0;
    }
  }
  if (out) return { ...out, xp: out.xp + tapXp(cropDef(out.item)), tended: false };
  // nothing ripe: plant bare plots and give everything a nudge
  let planted = false;
  for (const p of s.farm.plots) {
    if (!p.crop && crop) {
      p.crop = crop.id;
      p.grown = 0;
      planted = true;
    }
    if (!p.crop) continue;
    const share = (FARM.tend * clickPower(m, "farming")) / (s.farm.plots.length * (cropDef(p.crop)?.yield ?? 6));
    // farmhands gather in the extra when one tap is worth more than a harvest; without them it stops at ripe
    const nudge = autoRate(m, "farming") > 0 ? share : Math.min(1 - p.grown, share);
    p.grown += nudge;
    p.tended = (p.tended ?? 0) + nudge;
  }
  if (!crop && !planted && !s.farm.plots.some((p) => p.crop)) return null;
  const def = crop ?? cropDef(s.farm.plots.find((p) => p.crop)?.crop ?? null);
  return { item: def?.item ?? "wheat", qty: D(0), xp: tapXp(def), plots: 0, tended: true };
}

export const ripePlots = (s: GameState) => s.farm.plots.filter((p) => p.crop && p.grown >= 1).length;
