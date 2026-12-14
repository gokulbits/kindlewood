import { h, setDisabled, setText, toggleClass } from "./dom";
import { KeyedPanel } from "./panels";
import { modal } from "./modal";
import { describeEffect } from "./embers";
import { D, fmt, fmtTime } from "../engine/num";
import { achievementBonus, achievements, rarities, trialConfig, trials } from "../engine/content";
import type { AchievementDef, TrialDef, TrialRule } from "../engine/content";
import { achievementValue, boonFor, nextDayAt, nextWeekAt, seasonFor } from "../engine/achievements";
import { rewardRarity, trialGoal, trialProgress, trialsUnlocked } from "../engine/trials";

const RULE_TEXT: Record<TrialRule, string> = {
  noHelpers: "Helpers don't work",
  noClicks: "No tapping",
  halfYield: "Half yields",
  noAutoSell: "No auto-selling",
  noFood: "No food in fights",
  noShop: "No upgrades or building",
};
const GOAL_TEXT = { gold: "gold earned", levels: "levels gained", crafts: "items crafted", kills: "fights won" };

/** "1.2K / 5K"-style progress for an achievement still to earn. */
function achProgress(a: AchievementDef, v: number): number {
  return a.value > 0 ? Math.max(0, Math.min(1, v / a.value)) : 0;
}

interface TrialRefs {
  def: TrialDef;
  btn: HTMLButtonElement;
}

export class GoalsPanel extends KeyedPanel {
  private boonEl = h("span", { class: "muted small" });
  private seasonEl = h("span", { class: "muted small" });
  private active?: { bar: HTMLElement; text: HTMLElement; time: HTMLElement };
  private trialRefs: TrialRefs[] = [];
  private achCount = h("span", { class: "badge" });
  private achBonus = h("span", { class: "muted small" });
  private nextRefs: { a: AchievementDef; bar: HTMLElement; text: HTMLElement }[] = [];

  protected structureKey(): string {
    const s = this.game.state;
    const t = s.lastTickAt;
    return [
      boonFor(t).id,
      seasonFor(t).id,
      trialsUnlocked(s),
      s.trials.active?.id ?? "",
      JSON.stringify(s.trials.completed),
      Object.keys(s.achievements).length,
    ].join("|");
  }

  protected build(): void {
    const s = this.game.state;
    const n = s.settings.notation;
    const t = s.lastTickAt;

    // today
    const boon = boonFor(t);
    const season = seasonFor(t);
    this.el.append(
      h(
        "section",
        { class: "card" },
        h("h3", {}, "Around the camp"),
        h("div", { class: "cal" }, h("span", { class: "cal-tag" }, "Today"), h("b", {}, boon.name), h("span", {}, boon.desc), this.boonEl),
        h("div", { class: "cal" }, h("span", { class: "cal-tag" }, "This week"), h("b", {}, season.name), h("span", {}, season.desc), this.seasonEl),
      ),
    );

    // trials
    this.trialRefs = [];
    this.active = undefined;
    const tc = h("section", { class: "card" }, h("h3", {}, "Trials"));
    if (!trialsUnlocked(s)) {
      tc.append(h("p", { class: "small muted" }, `Trials open after your ${trialConfig.unlockRekindles === 1 ? "first" : `${trialConfig.unlockRekindles}th`} rekindle: timed runs with a handicap that pay out relics and permanent trophies.`));
    } else {
      tc.append(h("p", { class: "small muted" }, "Pick a handicap and race the clock on your current camp. Nothing resets. Each clear makes that trial harder and pays more."));
      const run = s.trials.active;
      if (run) {
        const def = trials.find((x) => x.id === run.id)!;
        const bar = h("div", { class: "xpbar-fill" });
        const text = h("span", { class: "small" });
        const time = h("span", { class: "small muted" });
        this.active = { bar, text, time };
        tc.append(
          h(
            "div",
            { class: "trial-run" },
            h("div", { class: "row-between" }, h("b", {}, `${def.name} · tier ${run.tier + 1}`), time),
            h("p", { class: "small" }, `${RULE_TEXT[def.rule]}. Goal: ${fmt(trialGoal(def, run.tier), n)} ${GOAL_TEXT[def.goal]}.`),
            h("div", { class: "xpbar" }, bar),
            h("div", { class: "row-between" }, text, h("button", { class: "btn btn-small btn-danger", onclick: () => this.confirmAbandon() }, "Give up")),
          ),
        );
      }
      for (const def of trials) {
        const done = s.trials.completed[def.id] ?? 0;
        const btn = h("button", { class: "btn btn-small btn-primary", onclick: () => { this.game.startTrial(def.id); this.update(); } }, "Start") as HTMLButtonElement;
        this.trialRefs.push({ def, btn });
        const rr = rarities[rewardRarity(done)];
        tc.append(
          h(
            "div",
            { class: `trial ${run?.id === def.id ? "on" : ""}` },
            h("div", { class: "row-between" }, h("b", {}, def.name), h("span", { class: "muted small" }, done ? `cleared ×${done}` : "not cleared")),
            h("p", { class: "small muted" }, def.desc),
            h("p", { class: "small" }, `${RULE_TEXT[def.rule]} · ${fmt(trialGoal(def, done), n)} ${GOAL_TEXT[def.goal]} in ${fmtTime(def.minutes * 60)}`),
            h(
              "div",
              { class: "row-between" },
              h("span", { class: "small" }, "Reward: ", h("span", { style: `color:${rr.color}` }, `${rr.name} relic`), ` · ${def.trophy.label}`, done ? h("span", { class: "muted" }, ` (now ${describeEffect({ type: def.trophy.type, add: def.trophy.add }, done)})`) : ""),
              btn,
            ),
          ),
        );
      }
    }
    this.el.append(tc);

    // achievements
    const has = (id: string) => id in s.achievements;
    const earned = achievements.filter((a) => has(a.id));
    const open = achievements.filter((a) => !has(a.id) && a.stat !== "hidden");
    const now = Date.now();
    const next = open
      .map((a) => ({ a, p: achProgress(a, achievementValue(s, a.stat, now)) }))
      .sort((x, y) => y.p - x.p)
      .slice(0, 5)
      .map((x) => x.a);
    this.nextRefs = [];
    const ac = h(
      "section",
      { class: "card" },
      h("div", { class: "card-head" }, h("h3", {}, "Achievements"), this.achCount),
      this.achBonus,
      h("h4", { class: "lane-title" }, "Closest"),
    );
    for (const a of next) {
      const bar = h("div", { class: "xpbar-fill" });
      const text = h("span", { class: "muted small" });
      this.nextRefs.push({ a, bar, text });
      ac.append(h("div", { class: "ach" }, h("div", { class: "row-between" }, h("b", {}, a.name), text), h("span", { class: "small muted" }, a.desc), h("div", { class: "xpbar thin" }, bar)));
    }
    const all = h("details", { class: "milestones" }, h("summary", {}, `All achievements (${earned.length}/${achievements.filter((a) => a.stat !== "hidden" || has(a.id)).length})`));
    const list = h("ul", { class: "ach-list" });
    for (const a of achievements) {
      if (a.stat === "hidden" && !has(a.id)) continue;
      list.append(h("li", { class: has(a.id) ? "done" : "" }, h("b", {}, a.name), h("span", { class: "muted" }, ` · ${a.desc}`)));
    }
    all.append(list);
    ac.append(all);
    this.el.append(ac);
  }

  private confirmAbandon(): void {
    modal("Give up this trial?", "The handicap lifts right away. You keep everything you earned during it, but there's no reward.", [
      { label: "Keep going" },
      { label: "Give up", kind: "danger", run: () => { this.game.abandonTrial(); this.update(); } },
    ]);
  }

  protected refresh(): void {
    const s = this.game.state;
    const n = s.settings.notation;
    const t = s.lastTickAt;
    setText(this.boonEl, `changes in ${fmtTime((nextDayAt(t) - t) / 1000)}`);
    setText(this.seasonEl, `changes in ${fmtTime((nextWeekAt(t) - t) / 1000)}`);
    for (const r of this.trialRefs) setDisabled(r.btn, !!s.trials.active);
    const run = s.trials.active;
    if (run && this.active) {
      const def = trials.find((x) => x.id === run.id)!;
      const goal = trialGoal(def, run.tier);
      const got = trialProgress(s, run);
      const frac = goal.gt(0) ? Math.min(1, got.div(goal).toNumber()) : 1;
      this.active.bar.style.width = `${(frac * 100).toFixed(1)}%`;
      setText(this.active.text, `${fmt(Decimal0(got), n)} / ${fmt(goal, n)}`);
      setText(this.active.time, `${fmtTime(Math.max(0, def.minutes * 60 - run.elapsed))} left`);
    }
    const count = Object.keys(s.achievements).length;
    setText(this.achCount, String(count));
    setText(this.achBonus, `+${(count * achievementBonus * 100).toFixed(0)}% to everything from achievements`);
    const now = Date.now();
    for (const r of this.nextRefs) {
      const v = achievementValue(s, r.a.stat, now);
      r.bar.style.width = `${(achProgress(r.a, v) * 100).toFixed(1)}%`;
      const show = r.a.stat === "campDays" ? `${fmtTime(Math.max(0, v) * 86400)} / ${fmtTime(r.a.value * 86400)}` : `${fmt(Math.max(0, v), n)} / ${fmt(r.a.value, n)}`;
      setText(r.text, show);
      toggleClass(r.bar, "done", v >= r.a.value);
    }
  }
}

const Decimal0 = (d: ReturnType<typeof D>) => (d.lt(0) ? D(0) : d);
