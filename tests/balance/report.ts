// Turns simulation results into a pass/fail list and readable tables, and works out better XP paces.
import type { Curve, Rekindles, Replants } from "./sims";
import { hashInt } from "../../src/engine/rng";
import targets from "./targets.json";

export interface Results {
  curve?: Curve;
  rekindle?: Rekindles;
  replant?: Replants;
}
export interface Check {
  ok: boolean;
  name: string;
  got: string;
  want: string;
  hint?: string;
}

type Range = number[];
const within = (x: number, [lo, hi]: Range) => x >= lo && x <= hi;
const range = ([lo, hi]: Range) => `${lo} to ${hi}`;
const n1 = (x: number) => String(Math.round(x * 10) / 10);
const when = (h: number) => (h < 1 ? `${Math.round(h * 60)}m` : h < 48 ? `${h}h` : `day ${n1(h / 24)}`);
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const gaps = (xs: number[]) => xs.slice(1).map((x, i) => x - xs[i]);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** What an idle crafter was mostly waiting for, as a sentence. */
function shortOf(c: Curve, skill: string, to: number): string | undefined {
  const x = c.crafts.find((q) => q.skill === skill && q.to === to);
  if (!x) return undefined;
  const top = Object.entries(x.short).sort((a, b) => b[1] - a[1]).slice(0, 2);
  return `idle ${Math.round(x.idle * 100)}% of the time${top.length ? `, short of ${top.map(([k, v]) => `${k} (${Math.round(v * 100)}%)`).join(" and ")}` : ""}`;
}

export function checkCurve(c: Curve): Check[] {
  const t = targets.curve;
  const out: Check[] = [];
  for (const [h, want] of Object.entries(t.forestry)) {
    const m = c.marks.find((x) => x.hour === Number(h));
    if (m) out.push({ ok: within(m.levels.forestry, want), name: `Forestry at ${when(Number(h))}`, got: String(m.levels.forestry), want: range(want) });
  }
  for (const [i, m] of c.marks.entries()) {
    if (m.hour < t.spreadFromHour) continue;
    const by = Object.entries(m.levels).sort((a, b) => a[1] - b[1]);
    const [low, high] = [by[0], by[by.length - 1]];
    out.push({
      ok: high[1] - low[1] <= t.maxSpread,
      name: `Skills close together at ${when(m.hour)}`,
      got: `${high[1] - low[1]} apart (${low[0]} ${low[1]}, ${high[0]} ${high[1]})`,
      want: `at most ${t.maxSpread}`,
      hint: shortOf(c, low[0], m.hour),
    });
    // a skill that's behind and barely moving is stuck on something
    const prev = c.marks[i - 1];
    if (!prev) continue;
    const gain = (id: string) => m.levels[id] - prev.levels[id];
    const mid = median(Object.keys(m.levels).map(gain));
    const midLevel = median(Object.values(m.levels));
    for (const id of Object.keys(m.levels))
      if (m.levels[id] < midLevel && gain(id) < mid * t.stallShare)
        out.push({ ok: false, name: `${id} stalls, ${when(prev.hour)} to ${when(m.hour)}`, got: `+${gain(id)} levels`, want: `the others gain about ${mid}`, hint: shortOf(c, id, m.hour) });
  }
  const last = c.marks[c.marks.length - 1].hour / 24;
  if (last >= t.day99[1])
    for (const id of Object.keys(c.day99Guess)) {
      const d = c.day99[id];
      out.push({ ok: d !== undefined && within(d, t.day99), name: `${id} reaches 99`, got: d ? `day ${n1(d)}` : `not by day ${n1(last)}`, want: `day ${range(t.day99)}`, hint: "npm run balance:tune" });
    }
  return out;
}

export function checkRekindle(r: Rekindles): Check[] {
  const t = targets.rekindle;
  const g = gaps(r.at);
  const out: Check[] = [{ ok: r.at.length > 0 && within(r.at[0], t.firstHours), name: "First rekindle", got: r.at.length ? `${n1(r.at[0])} h` : "never", want: `${range(t.firstHours)} h` }];
  if (g.length) {
    out.push({ ok: within(mean(g), t.averageGapHours), name: "Time between rekindles", got: `${n1(mean(g))} h on average`, want: `${range(t.averageGapHours)} h` });
    out.push({ ok: Math.max(...g) <= t.longestGapHours, name: "Longest wait for a rekindle", got: `${n1(Math.max(...g))} h`, want: `at most ${t.longestGapHours} h` });
  }
  return out;
}

export function checkReplant(r: Replants): Check[] {
  const t = targets.replant;
  const g = gaps(r.at);
  const out: Check[] = [{ ok: r.at.length > 0 && within(r.at[0], t.firstDays), name: "First replant", got: r.at.length ? `day ${n1(r.at[0])}` : "never", want: `day ${range(t.firstDays)}` }];
  if (g.length) out.push({ ok: within(mean(g), t.averageGapDays), name: "Time between replants", got: `${n1(mean(g))} days on average`, want: `${range(t.averageGapDays)} days` });
  return out;
}

export function check(r: Results): Check[] {
  return [...(r.curve ? checkCurve(r.curve) : []), ...(r.rekindle ? checkRekindle(r.rekindle) : []), ...(r.replant ? checkReplant(r.replant) : [])];
}

/** Levels over time, with the change from a baseline run in brackets. */
export function curveTable(c: Curve, base?: Curve): string {
  const ids = Object.keys(c.marks[0].levels);
  const cell = (now: number, was?: number) => `${n1(now)}${was === undefined || n1(was) === n1(now) ? "" : ` (${now > was ? "+" : ""}${n1(now - was)})`}`;
  const rows = [["", ...ids]];
  for (const m of c.marks) {
    const b = base?.marks.find((x) => x.hour === m.hour);
    rows.push([when(m.hour), ...ids.map((id) => cell(m.levels[id], b?.levels[id]))]);
  }
  rows.push(["99 on day", ...ids.map((id) => (c.day99[id] ? cell(c.day99[id], base?.day99[id]) : "-"))]);
  const wide = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  return rows.map((r) => r.map((x, i) => (i ? x.padStart(wide[i]) : x.padEnd(wide[i]))).join("  ")).join("\n");
}

export function report(r: Results, base?: Results): string {
  const out: string[] = [];
  if (r.curve) {
    out.push(`Skill levels${base?.curve ? " (change from the saved baseline)" : ""}`, curveTable(r.curve, base?.curve), "");
    const idle = r.curve.crafts.filter((x) => x.idle > 0.9);
    if (idle.length) out.push("Crafters idle over 90% of the time", ...idle.map((x) => `  ${x.skill}, ${when(x.from)} to ${when(x.to)}: ${shortOf(r.curve!, x.skill, x.to)}`), "");
  }
  if (r.rekindle) out.push(`Rekindles at hours: ${r.rekindle.at.map(n1).join(", ")}`, ...(base?.rekindle ? [`          baseline: ${base.rekindle.at.map(n1).join(", ")}`] : []), "");
  if (r.replant) out.push(`Replants on days: ${r.replant.at.map(n1).join(", ")}`, ...(base?.replant ? [`        baseline: ${base.replant.at.map(n1).join(", ")}`] : []), "");
  const all = check(r);
  const bad = all.filter((x) => !x.ok);
  out.push(...all.map((x) => `${x.ok ? "ok  " : "OFF "} ${x.name}: ${x.got}${x.ok ? "" : `, want ${x.want}${x.hint ? ` [${x.hint}]` : ""}`}`));
  out.push("", bad.length ? `${bad.length} of ${all.length} checks are off target.` : `All ${all.length} checks are on target.`);
  return out.join("\n");
}

// ---------- tuning ----------

export type Pace = Record<string, number>;
const round = (x: number) => Math.round(x * 1000) / 1000;

/**
 * Paces to try side by side. Every run nudges each skill by a different step, and each skill takes
 * the steps in its own shuffled order, so one round shows how they all respond without a run apiece.
 */
export function paceTrials(pace: Pace, runs: number, spread: number): Pace[] {
  const order = Object.keys(pace).map((_, i) =>
    Array.from({ length: runs }, (_, r) => r).sort((a, b) => hashInt(i * 7919 + a * 104729) - hashInt(i * 7919 + b * 104729)),
  );
  return Array.from({ length: runs }, (_, r) =>
    Object.fromEntries(Object.entries(pace).map(([id, p], i) => [id, round(p * Math.exp(spread * ((2 * order[i][r]) / Math.max(1, runs - 1) - 1)))])),
  );
}

export interface Try {
  pace: number;
  day: number;
}

/** The pace that should bring a skill to 99 on day `goal`, from the paces tried so far. */
export function fitPace(tries: Try[], goal: number, spread: number): number {
  const by = [...tries].sort((a, b) => a.pace - b.pace);
  // two tries either side of the goal: aim between the closest such pair. A new tier opening can
  // make the days jump, so a line through every try would miss
  let near: [Try, Try] | null = null;
  for (let i = 1; i < by.length; i++) {
    const [slow, fast] = [by[i - 1], by[i]];
    if (fast.pace > slow.pace && slow.day >= goal && fast.day <= goal && slow.day > fast.day && (!near || fast.pace / slow.pace < near[1].pace / near[0].pace)) near = [slow, fast];
  }
  if (near) {
    const [slow, fast] = near;
    return round(slow.pace * Math.pow(fast.pace / slow.pace, (slow.day - goal) / (slow.day - fast.day)));
  }
  const x = tries.map((t) => Math.log(t.pace));
  const y = tries.map((t) => t.day);
  const [mx, my] = [mean(x), mean(y)];
  const sxx = x.reduce((a, v) => a + (v - mx) ** 2, 0);
  const slope = sxx > 0 ? x.reduce((a, v, i) => a + (v - mx) * (y[i] - my), 0) / sxx : 0;
  // more XP has to mean sooner; if the runs are too noisy to show that, keep the closest one
  if (slope > -1) return tries.reduce((a, b) => (Math.abs(b.day - goal) < Math.abs(a.day - goal) ? b : a)).pace;
  // don't trust the line far outside what was tried
  const step = Math.max(-2 * spread, Math.min(2 * spread, (goal - my) / slope));
  return round(Math.exp(mx + step));
}

/** `trials` and `curves` can cover several rounds; more tries only make the fit better. */
export function nextPace(trials: Pace[], curves: Curve[], goal: number, spread: number): Pace {
  return Object.fromEntries(Object.keys(trials[0]).map((id) => [id, fitPace(trials.map((p, i) => ({ pace: p[id], day: curves[i].day99Guess[id] })), goal, spread)]));
}

/** How far the worst skill is from the goal, in days. */
export const worstMiss = (c: Curve, ids: string[], goal: number) => Math.max(...ids.map((id) => Math.abs(c.day99Guess[id] - goal)));
