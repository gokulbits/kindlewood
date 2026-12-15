// Daily tasks: three small goals each day, picked from what the camp can do. Claiming all three
// opens the day's chest, and coming back on consecutive days grows the streak and the chest.
import { skillById, skills } from "./content";
import type { Decimal } from "./num";
import { addRelic, rollRelic } from "./relics";
import { hashInt } from "./rng";
import type { GameState } from "./state";
import { addGold, skillUnlocked } from "./sim";
import { xpForLevel } from "./xp";

export type TaskKind = "xp" | "kills" | "crafts" | "taps";

export interface DailyTask {
  kind: TaskKind;
  skill?: string;
  target: number;
  /** counter value when the task was set (kills, crafts, taps); xp counts from 0 */
  base: number;
  claimed: boolean;
}

export interface DailyState {
  /** local date the tasks are for, YYYY-MM-DD */
  day: string;
  tasks: DailyTask[];
  /** XP earned today, per skill */
  xp: Record<string, number>;
  chest: boolean;
  streak: number;
  /** last day the chest was opened */
  lastChest: string | null;
}

export const newDaily = (): DailyState => ({ day: "", tasks: [], xp: {}, chest: false, streak: 0, lastChest: null });

export function dayKey(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function prevDay(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return dayKey(new Date(y, m - 1, d - 1, 12).getTime());
}

const counter = (s: GameState, k: TaskKind) => (k === "kills" ? s.stats.kills : k === "crafts" ? s.stats.crafts : k === "taps" ? s.stats.clicks : 0);

/** Starts a new day's tasks when the date changes. */
export function tickDaily(s: GameState, now: number): boolean {
  const today = dayKey(now);
  if (s.daily.day === today) return false;
  // missing a whole day breaks the streak
  if (s.daily.lastChest && s.daily.lastChest !== prevDay(today) && s.daily.lastChest !== today) s.daily.streak = 0;
  const seed = hashInt(Number(today.replace(/-/g, "")) * 2654435761 + s.createdAt);
  const open = skills.filter((k) => k.kind !== "combat" && skillUnlocked(s, k.id));
  const pick = (i: number, list: typeof open) => list[hashInt(seed + i * 97) % list.length];
  const tasks: DailyTask[] = [];
  // two XP goals in different skills, about half a level's worth each
  const a = pick(1, open);
  const b = pick(2, open.length > 1 ? open.filter((k) => k.id !== a.id) : open);
  for (const k of [a, b]) {
    const lvl = s.skills[k.id]?.level ?? 1;
    const need = xpForLevel(Math.min(99, lvl + 1)) - xpForLevel(lvl);
    tasks.push({ kind: "xp", skill: k.id, target: roundNice(Math.max(50, need * 0.5)), base: 0, claimed: false });
  }
  const third: TaskKind[] = skillUnlocked(s, "combat") ? ["kills", "crafts", "taps"] : ["crafts", "taps"];
  const kind = third[hashInt(seed + 7) % third.length];
  const target = kind === "kills" ? 40 : kind === "crafts" ? 150 : 250;
  tasks.push({ kind, target, base: counter(s, kind), claimed: false });
  s.daily = { ...s.daily, day: today, tasks, xp: {}, chest: false };
  return true;
}

function roundNice(n: number): number {
  const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(n)) - 1));
  return Math.ceil(n / p) * p;
}

export function taskProgress(s: GameState, t: DailyTask): number {
  const v = t.kind === "xp" ? s.daily.xp[t.skill!] ?? 0 : Math.max(0, counter(s, t.kind) - t.base);
  return Math.min(t.target, v);
}

export function taskText(t: DailyTask): string {
  const n = t.target.toLocaleString("en-US");
  if (t.kind === "xp") return `Earn ${n} ${skillById.get(t.skill!)?.name ?? t.skill} XP`;
  if (t.kind === "kills") return `Win ${n} fights`;
  if (t.kind === "crafts") return `Craft ${n} things`;
  return `Tap ${n} times`;
}

/** Gold for one task: grows with how much the camp has earned this glade. */
export const taskGold = (s: GameState) => s.prestige.cycleGold.mul(0.004).add(250).floor();

export function claimTask(s: GameState, i: number): Decimal | null {
  const t = s.daily.tasks[i];
  if (!t || t.claimed || taskProgress(s, t) < t.target) return null;
  t.claimed = true;
  const g = taskGold(s);
  addGold(s, g);
  return g;
}

export const chestReady = (s: GameState) => !s.daily.chest && s.daily.tasks.length > 0 && s.daily.tasks.every((t) => t.claimed);

export interface Chest {
  gold: Decimal;
  dust: number;
  relic: boolean;
  streak: number;
}

/** The streak multiplier for the chest: grows a quarter a day, up to triple. */
export const streakMult = (streak: number) => 1 + 0.25 * Math.min(8, Math.max(0, streak - 1));

export function openChest(s: GameState): Chest | null {
  if (!chestReady(s)) return null;
  s.daily.chest = true;
  s.daily.streak = s.daily.lastChest === prevDay(s.daily.day) ? s.daily.streak + 1 : 1;
  s.daily.lastChest = s.daily.day;
  const k = streakMult(s.daily.streak);
  const gold = taskGold(s).mul(3 * k).floor();
  const dust = Math.round(15 * k);
  addGold(s, gold);
  s.relics.dust += dust;
  // every seventh day in a row brings a relic
  const relic = s.daily.streak % 7 === 0;
  if (relic) addRelic(s, rollRelic(s, Math.max(1, s.stats.bestZone + 1)), `a ${s.daily.streak}-day streak`);
  return { gold, dust, relic, streak: s.daily.streak };
}

export const anyClaimable = (s: GameState) =>
  chestReady(s) || s.daily.tasks.some((t) => !t.claimed && taskProgress(s, t) >= t.target);
