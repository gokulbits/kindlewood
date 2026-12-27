// The camp keeps the player's own clock. Each part of the day favours one kind of work, but
// only while someone's watching: offline catch-up ignores it.
import type { Effect } from "./content";

export type DayPart = "dawn" | "day" | "dusk" | "night";

export function dayPart(hour: number): DayPart {
  if (hour >= 5 && hour < 8) return "dawn";
  if (hour >= 8 && hour < 18) return "day";
  if (hour >= 18 && hour < 21) return "dusk";
  return "night";
}

export const isNight = (hour: number) => dayPart(hour) === "night";

export const DAYTIME: Record<DayPart, { text: string; effects: Effect[] }> = {
  dawn: { text: "Dawn: the fish are biting. +25% fishing.", effects: [{ type: "yieldMult", skill: "fishing", add: 0.25 }] },
  day: { text: "Daylight: long, even light for close work. +15% joinery and smithing speed.", effects: [{ type: "autoRateMult", skill: "joinery", add: 0.15 }, { type: "autoRateMult", skill: "smithing", add: 0.15 }] },
  dusk: { text: "Dusk: cool air for heavy work. +20% woodcutting.", effects: [{ type: "yieldMult", skill: "forestry", add: 0.2 }] },
  night: { text: "Night: ore glints by lantern light. +20% mining, and seams can show in the rocks.", effects: [{ type: "yieldMult", skill: "mining", add: 0.2 }] },
};
