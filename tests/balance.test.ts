// Balance simulator, not a regular test. Run with:
//   BALANCE=1 npx vitest run tests/balance.test.ts --silent=false
// HOURS=1440 runs the curve past a month; XP_SCALE=16, XP_LATE=3 or XP_PACE='{"smithing":0.1}' tries another XP curve without touching config.
declare const process: { env: Record<string, string | undefined> };
import { describe, it, vi } from "vitest";

vi.mock("../src/data/config.json", async (load) => {
  const c = (await load()) as { default: Record<string, unknown> };
  const scale = Number(process.env.XP_SCALE) || c.default.xpCurveScale;
  const late = Number(process.env.XP_LATE) || c.default.xpLateStretch;
  const pace = process.env.XP_PACE ? JSON.parse(process.env.XP_PACE) : c.default.xpPace;
  return { ...c, default: { ...c.default, xpCurveScale: scale, xpLateStretch: late, xpPace: pace } };
});
import { newGame } from "../src/engine/state";
import type { GameState } from "../src/engine/state";
import { buildings, itemById, skills, upgrades } from "../src/engine/content";
import { buildPlan, advance, advanceBulk, build, buildingCost, buyUpgrade, canBuild, clickCraft, clickGather, itemsInUse, sellItem, skillUnlocked, upgradeCost, upgradeLocked } from "../src/engine/sim";
import { combatStats, fightOdds, foeOf, visibleZones } from "../src/engine/combat";
import { computeMods } from "../src/engine/modifiers";
import { D, fmt, fmtTime } from "../src/engine/num";
import { buyResearch, openResearch, pendingEmbers, rekindle, replant, researchCost } from "../src/engine/prestige";
import { buyPerk, pendingSeeds, perkCost } from "../src/engine/grove";
import { perks } from "../src/engine/content";
import { checkAchievements } from "../src/engine/achievements";

/** How much of each material the bot keeps on hand; the rest gets sold. */
const KEEP: Record<string, number> = { logs: 300, ore: 300, bars: 60, fish: 150, rare: 40, planks: 30, crops: 200, herbs: 150, meals: 30, potions: 30 };

export function manage(s: GameState): void {
  const m = computeMods(s);
  // buildings that unlock a skill first, then leveled ones when they're cheap relative to gold
  for (const b of buildings) {
    const lv = s.buildings[b.id] ?? 0;
    if (b.maxLevel === 1 && lv === 0) {
        build(s, b.id);
    } else if (lv < b.maxLevel && canBuild(s, b) && s.gold.gte(buildingCost(b, lv).gold.mul(3))) build(s, b.id);
  }
  const plan = buildPlan(s);
  const inUse = itemsInUse(s);
  for (const [id, q] of Object.entries(s.inventory)) {
    const cat = itemById.get(id)?.category;
    if (!cat) continue;
    let keep = KEEP[cat] ?? 0;
    keep = Math.max(keep, plan.get(id)?.qty ?? 0);
    if (cat === "tools" || cat === "gear") keep = inUse.has(id) ? 1 : 0;
    if (q.gt(keep)) sellItem(s, id, true, m, q.sub(keep));
  }
  // cheapest-first upgrades
  for (;;) {
    let best: { id: string; cost: number } | null = null;
    for (const u of upgrades) {
      if (upgradeLocked(s, u)) continue;
      const c = upgradeCost(u, s.upgrades[u.id] ?? 0).toNumber();
      if (!best || c < best.cost) best = { id: u.id, cost: c };
    }
    if (!best || s.gold.lt(best.cost) || !buyUpgrade(s, best.id, 1)) break;
  }
  // fight the toughest zone that's still winnable
  if (skillUnlocked(s, "combat")) {
    const ok = visibleZones(s).filter((z) => {
      const st = combatStats(s, m, z.zone);
      const o = fightOdds(st, foeOf(s, z.zone));
      return z.open && o.canWin && o.damage < st.maxHp * 0.6;
    });
    s.combat.zone = ok.length ? ok[ok.length - 1].zone.id : null;
  }
}

function lvls(s: GameState): string {
  return skills.map((k) => `${k.id.slice(0, 2)}${s.skills[k.id].level}`).join(" ");
}

export function line(label: string, s: GameState): string {
  const b = Object.entries(s.buildings).map(([k, v]) => `${k.slice(0, 4)}${v}`).join(",");
  return `${label.padEnd(6)} ${lvls(s)} gold=${fmt(s.gold)} life=${fmt(s.stats.lifetimeGold)} [${b}]`;
}

/** An active player for `seconds`: clicks gathering skills in turn, crafts, manages every 10s. */
export function playActive(s: GameState, seconds: number, onSecond?: (t: number) => void): void {
  for (let t = 1; t <= seconds; t++) {
    const gather = skills.filter((k) => k.kind === "gathering" && skillUnlocked(s, k.id));
    const clicks = t < 600 ? 3 : 2;
    for (let i = 0; i < clicks; i++) clickGather(s, gather[(t + i) % gather.length].id);
    if (t % 2 === 0) for (const k of skills) if (k.kind === "production" && skillUnlocked(s, k.id)) clickCraft(s, k.id);
    advance(s, 1);
    if (t % 10 === 0) manage(s);
    onSecond?.(t);
  }
}

/** Idle for `seconds`, checking in every `every` seconds. */
export function playIdle(s: GameState, seconds: number, every: number): void {
  for (let t = 0; t < seconds; t += every) {
    advanceBulk(s, Math.min(every, seconds - t));
    manage(s);
  }
}

describe.skipIf(!process.env.BALANCE)("balance", () => {
  it("prints a curve", { timeout: 3_600_000 }, () => {
    const s = newGame(0);
    const log: string[] = [];
    // when each skill first reaches 99, to the nearest 8h check-in
    const maxed: Record<string, number> = {};
    const seeMaxed = (hours: number) => {
      for (const k of skills) if (s.skills[k.id].level >= 99) maxed[k.id] ??= hours;
    };
    playActive(s, 3600, (t) => {
      if ([60, 300, 600, 1200, 1800, 2700, 3600].includes(t)) log.push(line(`${t / 60}m`, s));
    });
    // then a player who checks in every 30 min for a day, then every 8h
    let h = 1;
    for (const target of [2, 3, 4, 6, 8, 12, 24]) {
      playIdle(s, (target - h) * 3600, 1800);
      h = target;
      log.push(line(`${h}h`, s));
    }
    for (const target of [48, 96, 168, 336, 720, 1080, 1440].filter((x) => x <= Number(process.env.HOURS ?? 720))) {
      for (; h < target; h += 8) {
        playIdle(s, 8 * 3600, 8 * 3600);
        seeMaxed(h + 8);
      }
      log.push(line(`${h}h`, s));
    }
    log.push(`first 99 (day): ${skills.map((k) => `${k.id.slice(0, 2)}${maxed[k.id] ? Math.round(maxed[k.id] / 24) : "-"}`).join(" ")}`);
    log.push(`XP earned incl. mastery: ${skills.map((k) => `${k.id}=${fmt(s.skills[k.id].xp + (s.mastery[k.id] ?? 0))}`).join(" ")}`);
    console.log(log.join("\n"));
    void D;
  });

  it("prints a prestige curve", { timeout: 1_800_000 }, () => {
    const s = newGame(0);
    const log: string[] = [];
    let now = 0;
    const spend = () => {
      for (;;) {
        const open = openResearch(s).sort((a, b) => researchCost(a, s.research[a.id] ?? 0).cmp(researchCost(b, s.research[b.id] ?? 0)));
        if (!open.length || !buyResearch(s, open[0].id)) return;
      }
    };
    const tryRekindle = () => {
      const p = pendingEmbers(s);
      if (p.gte(Math.max(1, s.prestige.embersEarned.toNumber() * 0.5))) {
        const run = now - s.prestige.runStartedAt;
        log.push(`${fmtTime(now).padEnd(10)} rekindle #${s.prestige.rekindles + 1} after ${fmtTime(run)}: +${fmt(p)} embers ${lvls(s)} life=${fmt(s.stats.lifetimeGold)}`);
        rekindle(s, now);
        spend();
        // a fresh camp needs a few minutes of tapping to get going
        playActive(s, 600);
        now += 600;
      }
    };
    // first hour active, then a check-in every 30 min for a week
    playActive(s, 3600);
    now = 3600;
    tryRekindle();
    while (now < 7 * 86400) {
      playIdle(s, 1800, 1800);
      now += 1800;
      spend();
      tryRekindle();
    }
    log.push(`end: embers earned ${fmt(s.prestige.embersEarned)}, research levels ${Object.values(s.research).reduce((a, b) => a + b, 0)}, nodes touched ${Object.keys(s.research).length}`);
    console.log(log.join("\n"));
  });

  it("prints a replant curve", { timeout: 7_200_000 }, () => {
    const days = Number(process.env.DAYS ?? 21);
    const s = newGame(0);
    let now = 0;
    const spend = () => {
      for (;;) {
        const open = openResearch(s).sort((a, b) => researchCost(a, s.research[a.id] ?? 0, s).cmp(researchCost(b, s.research[b.id] ?? 0, s)));
        if (!open.length || !buyResearch(s, open[0].id)) break;
      }
      for (;;) {
        const open = perks.filter((p) => (s.grove.perks[p.id] ?? 0) < p.maxLevel).sort((a, b) => perkCost(a, s.grove.perks[a.id] ?? 0).cmp(perkCost(b, s.grove.perks[b.id] ?? 0)));
        if (!open.length || !buyPerk(s, open[0].id)) break;
      }
    };
    const restart = () => {
      spend();
      playActive(s, 600);
      now += 600;
    };
    const tick = () => {
      checkAchievements(s, now * 1000);
      const seeds = pendingSeeds(s);
      // replant once it would at least double the seeds earned
      if (seeds.gte(Math.max(1, s.grove.seedsEarned.toNumber()))) {
        // print as it goes so a long run shows progress
        console.log(`${fmtTime(now).padEnd(10)} REPLANT #${s.grove.replants + 1}: +${fmt(seeds)} seeds, embers earned ${fmt(s.prestige.embersEarned)} ${lvls(s)}`);
        replant(s, now);
        restart();
        return;
      }
      const p = pendingEmbers(s);
      if (p.gte(Math.max(1, s.prestige.embersEarned.toNumber() * 0.5))) {
        rekindle(s, now);
        restart();
      }
    };
    playActive(s, 3600);
    now = 3600;
    tick();
    let nextLog = 86400;
    while (now < days * 86400) {
      playIdle(s, 1800, 1800);
      now += 1800;
      spend();
      tick();
      if (now >= nextLog) {
        nextLog += 86400;
        console.log(`${fmtTime(now).padEnd(10)} day: seeds ${fmt(s.grove.seedsEarned)} embers ${fmt(s.prestige.embersEarned)} rekindles ${s.prestige.rekindles} ach ${Object.keys(s.achievements).length} ${lvls(s)} life=${fmt(s.stats.lifetimeGold)}`);
      }
    }
  });
});
