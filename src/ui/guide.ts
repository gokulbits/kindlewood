import { h } from "./dom";
import { modal } from "./modal";
import type { GameState } from "../engine/state";
import { prestigeRevealed } from "../engine/prestige";
import { relicsRevealed } from "../engine/relics";
import { groveRevealed } from "../engine/grove";
import { combatConfig } from "../engine/content";

interface Section {
  id: string;
  title: string;
  /** Not shown until the player gets there. */
  later?: (s: GameState) => boolean;
  points: string[];
}

const SECTIONS: Section[] = [
  {
    id: "start",
    title: "The basics",
    points: [
      "Tap a station on the map to work it. Drag to look around, scroll or pinch to zoom.",
      "What you make goes into Stock. Sell it for gold there, or switch on auto-sell.",
      "Gold buys helpers in the Shop and buildings in Build. Helpers keep working while you're away.",
    ],
  },
  {
    id: "combat",
    title: "Combat",
    points: [
      `Pick a zone in the Combat panel and your fighter takes it from there. Win ${combatConfig.unlockKills} fights to open the next zone.`,
      "Each zone's ground weakens your fighter. The Combat panel names the counter gear that cancels it.",
      "When a boss winds up a big swing, a red ring closes in. Tap the arena to dodge.",
      "Find a zone's rare, epic and legendary drop to finish its collection, a bonus that lasts for good.",
    ],
  },
  {
    id: "camp",
    title: "Around the camp",
    points: [
      "Orders pay three times the market price. Trips send a crew off for hours at a time.",
      "Tap anything that turns up on the map before its ring runs out.",
      "Goals has three tasks a day and a chest for finishing them.",
      "Pin a tool, a building or a great work, and helpers on Best or Auto work toward it first.",
      "If a stray turns up by the trees, give it a name. The dog sits by whatever's waiting for you.",
    ],
  },
  {
    id: "embers",
    title: "Embers",
    later: (s) => !prestigeRevealed(s),
    points: [
      "Rekindle to start the camp over for embers. Levels go back to 1, but each ember speeds the whole camp up for good.",
      "Rekindle when you have a few minutes to play, not on your way out. A new camp earns nothing while you're away until it has helpers.",
    ],
  },
  {
    id: "relics",
    title: "Relics",
    later: (s) => !relicsRevealed(s),
    points: ["Relics drop from fights, more often in deeper zones. Equip them in Relics; they stay when you rekindle.",
      "When the bag is full, a rarer find takes the place of your weakest loose relic. Mark the ones you want with Keep."],
  },
  {
    id: "grove",
    title: "The Grove",
    later: (s) => !groveRevealed(s),
    points: ["Replant to trade embers and research for heartseeds, which speed everything up for good."],
  },
  {
    id: "late",
    title: "Past level 60",
    later: (s) => !Object.values(s.skills).some((k) => k.level >= 60),
    points: ["Elite hunts, great works in Build and master commissions in Orders. Past 99, XP goes into mastery."],
  },
];

/** Opens the how-to-play guide, scrolled to a section if one is given. */
export function openGuide(s: GameState, section?: string, onClose?: () => void): void {
  const body = h("div", { class: "guide" });
  for (const sec of SECTIONS) {
    if (sec.later?.(s)) continue;
    body.append(
      h("section", { class: "guide-sec", id: `guide-${sec.id}` }, h("h3", {}, sec.title), h("ul", {}, ...sec.points.map((p) => h("li", {}, p)))),
    );
  }
  modal("How to play", body, [{ label: "Got it", kind: "primary" }], onClose);
  // focusing "Got it" scrolls the dialog to the bottom; start at the top or at the asked-for section
  requestAnimationFrame(() => {
    const target = section ? document.getElementById(`guide-${section}`) : null;
    if (target) target.scrollIntoView({ block: "start" });
    else body.closest(".modal")?.scrollTo(0, 0);
  });
}

const SEEN_KEY = "kindlewood.guideSeen";

/** Show the guide once to brand-new players. */
export function guideOnFirstVisit(s: GameState): void {
  if (localStorage.getItem(SEEN_KEY)) return;
  const seen = () => localStorage.setItem(SEEN_KEY, "1");
  if (s.stats.playSeconds > 120 || s.prestige.rekindles > 0) return seen(); // an existing player: they'll find the ? button
  // only counts once they close it, so a reload while it's up shows it again
  openGuide(s, "start", seen);
}
