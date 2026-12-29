import { clock } from "../clock";
import { chestReady, claimTask, openChest, streakMult, taskGold, taskProgress, taskText } from "../engine/daily";
import type { DailyTask } from "../engine/daily";
import { toast } from "./toast";
import { h, setDisabled, setText, toggleClass } from "./dom";
import { KeyedPanel } from "./panels";
import { modal } from "./modal";
import { PinsSection } from "./pins";
import { describeEffect } from "./embers";
import { D, fmt, fmtTime } from "../engine/num";
import { achievementBonus, achievements, rarities, trialConfig, trials } from "../engine/content";
import type { AchievementDef, TrialDef, TrialRule } from "../engine/content";
import { achievementValue, boonFor, nextDayAt, nextWeekAt, seasonFor } from "../engine/achievements";
import { rewardRarity, trialGoal, trialMastered, trialProgress, trialsUnlocked } from "../engine/trials";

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
  private pins = new PinsSection(this.game);
  private boonEl = h("span", { class: "muted small" });
  private seasonEl = h("span", { class: "muted small" });
  private active?: { bar: HTMLElement; text: HTMLElement; time: HTMLElement };
  private trialRefs: TrialRefs[] = [];
  private achCount = h("span", { class: "badge" });
  private achBonus = h("span", { class: "muted small" });
  private nextRefs: { a: AchievementDef; bar: HTMLElement; text: HTMLElement }[] = [];
  private taskRefs: { t: DailyTask; i: number; bar: HTMLElement; text: HTMLElement; btn: HTMLButtonElement }[] = [];
  private chestBtn = h("button", { class: "btn btn-primary", onclick: () => this.chest() }, "Open the chest") as HTMLButtonElement;
  private chestText = h("span", { class: "small" });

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
      s.daily.day,
      s.daily.tasks.map((x) => x.claimed).join(),
      s.daily.chest,
    ].join("|");
  }

  protected build(): void {
    const s = this.game.state;
    const n = s.settings.notation;
    const t = s.lastTickAt;

    this.el.append(this.pins.el);

    // daily tasks
    this.taskRefs = [];
    const dc = h(
      "section",
      { class: "card daily" },
      h("div", { class: "card-head" }, h("h3", {}, "Today's tasks"), h("span", { class: "badge" }, s.daily.streak > 0 ? `${s.daily.streak}-day streak` : "no streak yet")),
    );
    s.daily.tasks.forEach((task, i) => {
      const bar = h("div", { class: "xpbar-fill" });
      const text = h("span", { class: "muted small" });
      const btn = h("button", { class: "btn btn-small btn-primary", onclick: () => this.claim(i) }, task.claimed ? "Done" : `Claim ${fmt(taskGold(s), n)}g`) as HTMLButtonElement;
      this.taskRefs.push({ t: task, i, bar, text, btn });
      dc.append(
        h(
          "div",
          { class: `task${task.claimed ? " claimed" : ""}`, "data-at": `task-${i}` },
          h("div", { class: "row-between" }, h("b", {}, taskText(task)), text),
          h("div", { class: "row-between" }, h("div", { class: "xpbar thin" }, bar), btn),
        ),
      );
    });
    const mult = streakMult(s.daily.lastChest === s.daily.day ? s.daily.streak : s.daily.streak + 1);
    dc.append(
      h(
        "div",
        { class: "row-between chest-row", "data-at": "chest" },
        h("span", { class: "small" }, s.daily.chest ? "Chest opened. New tasks tomorrow. " : `Finish all three for the chest (×${mult.toFixed(2)} from your streak; every 7th day adds a relic). `, this.chestText),
        s.daily.chest ? "" : this.chestBtn,
      ),
    );
    this.el.append(dc);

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
        const mastered = trialMastered(s, def);
        const now = done ? ` (now ${describeEffect({ type: def.trophy.type, add: def.trophy.add }, done)})` : "";
        tc.append(
          h(
            "div",
            { class: `trial ${run?.id === def.id ? "on" : ""}` },
            h("div", { class: "row-between" }, h("b", {}, def.name), h("span", { class: "muted small" }, mastered ? `mastered ×${done}` : done ? `cleared ×${done}${def.tiers ? ` of ${def.tiers}` : ""}` : "not cleared")),
            h("p", { class: "small muted" }, def.desc),
            mastered ? "" : h("p", { class: "small" }, `${RULE_TEXT[def.rule]} · ${fmt(trialGoal(def, done), n)} ${GOAL_TEXT[def.goal]} in ${fmtTime(def.minutes * 60)}`),
            h(
              "div",
              { class: "row-between" },
              mastered
                ? h("span", { class: "small" }, `Every tier cleared · ${def.trophy.label} each`, h("span", { class: "muted" }, now))
                : h("span", { class: "small" }, "Reward: ", h("span", { style: `color:${rr.color}` }, `${rr.name} relic`), ` · ${def.trophy.label}`, h("span", { class: "muted" }, now)),
              mastered ? "" : btn,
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
    const now = clock.now();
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

  private claim(i: number): void {
    const g = claimTask(this.game.state, i);
    if (g) {
      this.game.scene?.sold(this.game.state, g);
      toast(`Task done: +${fmt(g, this.game.state.settings.notation)} gold.`, "good", undefined, 3000);
    }
    this.update();
  }

  private chest(): void {
    const s = this.game.state;
    const c = openChest(s);
    if (c) {
      this.game.scene?.sold(s, c.gold);
      toast(`Daily chest, day ${c.streak}: +${fmt(c.gold, s.settings.notation)} gold, +${c.dust} relic dust${c.relic ? " and a relic!" : "."}`, "good", undefined, 6000);
    }
    this.game.drainEvents();
    this.update();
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
    this.pins.update();
    setText(this.boonEl, `changes in ${fmtTime((nextDayAt(t) - t) / 1000)}`);
    setText(this.seasonEl, `changes in ${fmtTime((nextWeekAt(t) - t) / 1000)}`);
    for (const r of this.trialRefs) setDisabled(r.btn, !!s.trials.active);
    for (const r of this.taskRefs) {
      const got = taskProgress(s, r.t);
      r.bar.style.width = `${((got / r.t.target) * 100).toFixed(1)}%`;
      toggleClass(r.bar, "done", got >= r.t.target);
      setText(r.text, `${fmt(Math.floor(got), n)} / ${fmt(r.t.target, n)}`);
      setDisabled(r.btn, r.t.claimed || got < r.t.target);
    }
    setDisabled(this.chestBtn, !chestReady(s));
    setText(this.chestText, "");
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
    const now = clock.now();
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
