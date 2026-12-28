// The "while you were away" report: a headline, one tile per skill, and the stores as an icon grid.
// Built to fit on one screen; the long tail of items folds away behind a "more" tile.
import type { GameState } from "../engine/state";
import type { OfflineSummary } from "../engine/offline";
import { itemById, skills } from "../engine/content";
import { Decimal, fmt, fmtTime } from "../engine/num";
import { computeMods } from "../engine/modifiers";
import { itemPrice } from "../engine/sim";
import { itemIcon } from "../render/icons";
import { h } from "./dom";
import { levelProgress } from "../engine/xp";

const SHOW_ITEMS = 8;

export function awayReport(s: GameState, sum: OfflineSummary): HTMLElement {
  const n = s.settings.notation;
  const root = h("div", { class: "away" });

  // when, and how much of it counted
  const counted = sum.simulatedSeconds;
  const capped = counted < sum.awaySeconds - sum.owedSeconds;
  const when = h("p", { class: "away-when" }, `Gone ${fmtTime(sum.awaySeconds)}`);
  if (capped) when.append(h("span", { class: "away-cap", title: `Offline time is capped at ${sum.capHours}h. Research, grove perks and some relics raise it.` }, `${fmtTime(counted)} counted`));
  root.append(when);
  if (sum.owedSeconds > 0)
    root.append(h("p", { class: "small muted" }, `${fmtTime(sum.owedSeconds)} of it was already counted earlier, when this device's clock was set ahead.`));

  // headline: gold, with fights and relics beside it
  const hero = h("div", { class: "away-hero" });
  const goldNum = h("b", {}, `+${fmt(sum.gold, n)}`);
  hero.append(h("div", { class: "away-gold" }, h("span", { class: "coin", "aria-hidden": "true" }), goldNum, h("span", { class: "muted" }, " gold")));
  const side = h("div", { class: "away-side" });
  if (sum.kills >= 1) side.append(h("span", { class: "pill" }, `${fmt(Math.floor(sum.kills), n)} fights won`));
  if (sum.relics > 0) side.append(h("span", { class: "pill pill-hot" }, `${sum.relics} relic${sum.relics > 1 ? "s" : ""} found`));
  if (side.childElementCount) hero.append(side);
  if (sum.gold.gt(0) || side.childElementCount) root.append(hero);
  if (sum.gold.gt(0)) countUp(goldNum, sum.gold, n);

  for (const t of sum.trials) root.append(h("p", { class: "away-trial" }, t));

  // one tile per skill that did anything
  const crew = skills.filter((k) => (sum.xp[k.id] ?? 0) > 0);
  if (crew.length) {
    const grid = h("div", { class: "away-skills" });
    for (const k of crew) {
      const lv = sum.levels[k.id];
      grid.append(
        h(
          "div",
          { class: `away-skill${lv ? " up" : ""}`, style: `--c:${k.color}` },
          h("span", { class: "away-skill-name" }, k.name),
          h("span", { class: "away-skill-lv" }, lv ? `Lv ${lv.from} → ${lv.to}` : `Lv ${s.skills[k.id]?.level ?? 1}`),
          h("span", { class: "away-skill-xp" }, `+${fmt(sum.xp[k.id], n)} XP`),
          h("span", { class: "away-skill-bar" }, h("i", { style: `width:${(levelProgress(s.skills[k.id]?.xp ?? 0) * 100).toFixed(1)}%` })),
        ),
      );
    }
    root.append(h("h4", { class: "away-h" }, "The crew"), grid);
  }

  // the stores: gains as icon tiles, most valuable first; what got used up as one quiet line
  const m = computeMods(s);
  const worth = (id: string, q: Decimal) => itemPrice(s, m, id).mul(q.abs());
  const entries = Object.entries(sum.items).filter(([id]) => itemById.has(id));
  const gained = entries.filter(([, q]) => q.gt(0)).sort(([a, qa], [b, qb]) => worth(b, qb).cmp(worth(a, qa)));
  const used = entries.filter(([, q]) => q.lt(0)).sort(([a, qa], [b, qb]) => worth(b, qb).cmp(worth(a, qa)));
  if (gained.length) {
    const grid = h("div", { class: "away-items" });
    const tile = (id: string, q: Decimal) =>
      h(
        "div",
        { class: "away-item", title: `${itemById.get(id)!.name}: +${fmt(q, n)}` },
        h("img", { src: itemIcon(id), alt: "", width: 34, height: 34 }),
        h("b", {}, `+${fmt(q, n)}`),
        h("span", {}, itemById.get(id)!.name),
      );
    const fold = gained.length > SHOW_ITEMS + 1;
    for (const [id, q] of fold ? gained.slice(0, SHOW_ITEMS - 1) : gained) grid.append(tile(id, q));
    if (fold) {
      const rest = gained.slice(SHOW_ITEMS - 1);
      const more = h(
        "button",
        {
          class: "away-item away-more",
          onclick: () => {
            more.remove();
            for (const [id, q] of rest) grid.append(tile(id, q));
          },
        },
        h("b", {}, `+${rest.length}`),
        h("span", {}, "more"),
      );
      grid.append(more);
    }
    root.append(h("h4", { class: "away-h" }, "The stores"), grid);
  }
  if (used.length) {
    const names = used.slice(0, 3).map(([id, q]) => `${fmt(q.abs(), n)} ${itemById.get(id)!.name}`);
    const extra = used.length > 3 ? ` and ${used.length - 3} more` : "";
    root.append(h("p", { class: "away-used" }, `Used along the way: ${names.join(", ")}${extra}.`));
  }

  if (!sum.gold.gt(0) && !crew.length && !gained.length && sum.kills < 1)
    root.append(h("p", { class: "muted" }, "Nothing happened. Hire some workers so the camp keeps busy while you're gone."));
  return root;
}

/** Runs the headline number up from zero; skipped when motion is turned down. */
function countUp(el: HTMLElement, to: Decimal, n: GameState["settings"]["notation"]): void {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const start = performance.now();
  const step = (t: number) => {
    const k = Math.min(1, (t - start) / 700);
    const e = 1 - (1 - k) ** 3;
    el.textContent = `+${fmt(to.mul(e), n)}`;
    if (k < 1 && el.isConnected) requestAnimationFrame(step);
  };
  el.textContent = "+0";
  requestAnimationFrame(step);
}
