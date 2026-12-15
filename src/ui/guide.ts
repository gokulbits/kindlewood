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
  /** Hidden-until-later features get a tag so new players know they're coming. */
  later?: (s: GameState) => boolean;
  points: string[];
}

const SECTIONS: Section[] = [
  {
    id: "start",
    title: "Getting started",
    points: [
      "The map is your camp. Tap a station to work it: the tree gives logs, the workbench turns logs into planks.",
      "Drag empty ground to look around. Zoom with the mouse wheel, a pinch, or the + and − buttons on the map.",
      "The panel shows the skill you're working on. Pick what to gather or make, or press Best and the game picks for you.",
    ],
  },
  {
    id: "gold",
    title: "Earning gold",
    points: [
      "Everything you gather or make goes into Stock. Sell it there for gold, or switch on auto-sell for an item. Auto-sell never sells what one of your unlocked recipes needs.",
      "Made goods are worth more than raw logs and ore, so keep the workbench busy.",
      "Gold buys helpers and upgrades in the Shop, and buildings in Build.",
    ],
  },
  {
    id: "helpers",
    title: "Helpers and the Shop",
    points: [
      "Helpers (woodcutters, apprentices and the rest) work their station for you, even while the game is closed. Offline time counts for up to 8 hours.",
      "Levelling a skill gives you room for more helpers and opens new things to gather or make. Open Milestones on a skill to see what's next.",
      "Tools from the Forge give a big boost to the skill they're for.",
    ],
  },
  {
    id: "forge",
    title: "Mining and the Forge",
    points: [
      "Mining starts with copper. More ores open as Mining levels up: iron at 10, coal at 15, silver at 20, cobalt at 30, then glimmer, emberite, starmetal and aether.",
      "At the Forge (Smithing), smelt ore with fuel (logs, or coal, which burns longer) into bars, then make hatchets, pickaxes and fishing rods from bars and planks. Each tool is a big boost to its skill.",
      "Swords and mail from the Forge make your fighter stronger. The best weapon and armour you own are used automatically.",
      "Higher Smithing levels open recipes for the newer metals. The next couple are shown dimmed in the list.",
    ],
  },
  {
    id: "build",
    title: "Building",
    points: [
      "Mining, Fishing, Smithing and Combat start locked. Build their stations in the Build tab: Quarry Path, Fishing Dock, Forge and Training Yard.",
      "Later buildings speed up skills you already have.",
    ],
  },
  {
    id: "combat",
    title: "Combat",
    points: [
      "Your fighter battles on their own. You don't tap to attack: choose a zone in the Combat panel and they start fighting there.",
      "Each win pays gold and Combat XP, and can drop rare items. Fish from the pond are eaten between fights to heal.",
      `Win ${combatConfig.unlockKills} fights in a zone to open the next one. Each zone is marked easy, fair, hard or too strong for you right now.`,
      `After ${Math.round(combatConfig.rest.fightSeconds / 60)} minutes of fighting your fighter has to rest for ${Math.round(combatConfig.rest.restSeconds / 60)}. They'll get back to it on their own.`,
      `From Mossy Barrows on, the last of those ${combatConfig.unlockKills} fights is against the zone's boss: tougher, but it pays well and always drops rare items. When the boss winds up a big swing, a red ring closes on your fighter. Tap the arena then to dodge and land a heavy counter.`,
      "If a zone is too strong, you make no progress there. Level Combat, or forge a better weapon and armour; the best you own is always used.",
      "Every zone's ground works against your fighter: thorns, grave chill, heat, cold, star-sickness, gloom or tangling roots. Each cuts one of their stats while they fight there.",
      "Each hazard has its own counter gear, made at the Forge or the Workbench, mostly from the previous zone's rare drops. Own one and that zone's hazard does nothing. The Combat panel shows the hazard and whether you're covered.",
      "Fighting deeper opens deeper resource tiers for your other skills.",
    ],
  },
  {
    id: "camp",
    title: "Camp life",
    points: [
      "Visitors bring orders: a batch of something your camp makes. They pay three times the market price plus XP. Open the Orders tab to hand them over. Auto-sell holds back what they need, and auto crafting works toward it.",
      "Now and then something turns up on the map: a fallen tree, a big fish in the pond, a seam glinting in the rocks at night, or a trader's cart. Tap it before the ring around it runs out.",
      "The camp keeps your clock. Dawn is good for fishing, daylight for crafting, dusk for woodcutting and night for mining. The top bar shows which part of the day it is. These only count while you're playing.",
    ],
  },
  {
    id: "homestead",
    title: "The homestead",
    points: [
      "Build the Farmstead to open Farming. Crops grow in plots on their own clock. Tap the field to harvest what's ripe, or to tend the crops and speed them along when nothing is. Farmhands harvest and replant for you; the Fields building adds plots.",
      "The Herb Garden opens Herbalism: herbs are gathered like logs or ore.",
      "The Kitchen turns fish and crops into meals. Meals heal more than plain fish in fights, and you can eat one from Stock for a boost.",
      "The Brewhouse turns herbs and crops into potions. Drink one from Stock for a boost. Boosts only count down while you're playing, and drinking the same one again adds to it, up to three doses.",
      "Every upgrade shows up around the camp: log piles at the tree, carts at the rocks, a longer dock and a boat at the pond, tool racks at the workbench, a taller chimney at the forge, banners round the arena. Workers carry tools in the metal you've reached.",
    ],
  },
  {
    id: "trips",
    title: "Trips",
    points: [
      "Once the Training Yard is up, send a crew on a trip from the Trips tab: 1, 4 or 12 hours, offline included. They bring back that place's materials, gold and sometimes a relic.",
      "Further places open as your fighter gets deeper. The Trail Lodge sends out more crews at once.",
    ],
  },
  {
    id: "goals",
    title: "Goals",
    points: [
      "Every day there are three tasks in Goals. Claim each for gold, and finish all three to open the daily chest. Coming back day after day grows a streak that makes the chest bigger, and every seventh day adds a relic.",
      "Achievements each give +1% to everything.",
      "Every day brings a new boon, and every week a season that helps one thing and hinders another.",
    ],
  },
  {
    id: "embers",
    title: "Embers (rekindling)",
    later: (s) => !prestigeRevealed(s),
    points: [
      "Once your camp has earned enough gold, you can rekindle: start the camp over in exchange for embers.",
      "Every ember you've ever earned gives +10% to gathering, crafting and combat gold, and you spend embers on research that lasts through rekindles.",
      "After your first rekindle, Trials open in Goals: timed challenges that pay out relics.",
    ],
  },
  {
    id: "relics",
    title: "Relics",
    later: (s) => !relicsRevealed(s),
    points: [
      "Relics drop from fights, more often the deeper you go. Each one rolls random bonuses.",
      "Equip relics in the Relics tab. Upgrade them with dust, fuse three into one, or salvage the ones you don't need. They're kept when you rekindle.",
    ],
  },
  {
    id: "grove",
    title: "The Grove (replanting)",
    later: (s) => !groveRevealed(s),
    points: [
      "After many rekindles, you can replant: give up your embers and research for heartseeds, which keep everything growing faster for good.",
      "Heartseeds buy Grove perks, such as a keeper who rekindles for you.",
    ],
  },
  {
    id: "late",
    title: "Past level 60",
    later: (s) => !Object.values(s.skills).some((k) => k.level >= 60),
    points: [
      "At Combat 60, elites turn up every few hours. Check their trait on the Combat card and eat or drink its counter before you hunt.",
      "Great works open at level 60 in Fishing, Farming, Combat and Joinery. Hand goods over in Build whenever you have spare, then raise each stage with gold and elite trophies.",
      "Master commissions come with a crafting skill at 60. Deliver them from Orders for seals, which buy master tools and decorations.",
      "Past level 99, XP goes into mastery ranks. Everything here is kept when you rekindle or replant.",
    ],
  },
  {
    id: "save",
    title: "Saving",
    points: [
      "The game saves itself every few seconds. Settings has export and import if you want to keep a copy.",
      "Install it from Settings → App to play from your home screen, even with no connection.",
    ],
  },
];

/** Opens the how-to-play guide, scrolled to a section if one is given. */
export function openGuide(s: GameState, section?: string, onClose?: () => void): void {
  const body = h("div", { class: "guide" });
  const nav = h("div", { class: "guide-nav" });
  for (const sec of SECTIONS) {
    const later = sec.later?.(s) ?? false;
    const el = h(
      "section",
      { class: `guide-sec ${later ? "later" : ""}`, id: `guide-${sec.id}` },
      h("h3", {}, sec.title, later ? h("span", { class: "guide-tag" }, "later") : ""),
      h("ul", {}, ...sec.points.map((p) => h("li", {}, p))),
    );
    nav.append(h("button", { class: "chip", onclick: () => el.scrollIntoView({ block: "start", behavior: "smooth" }) }, sec.title));
    body.append(el);
  }
  modal("How to play", h("div", {}, nav, body), [{ label: "Got it", kind: "primary" }], onClose);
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
