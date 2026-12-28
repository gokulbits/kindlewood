// Elite hunts: from Combat 60, a named elite beast turns up every few hours and hangs about for a
// while. Each one has a trait that only the right meal or potion gets around, so it pays to
// prepare. Beating one gives a trophy (spent on great works), a relic, gold and Combat XP.
// Elites come and go on game time, so offline counts; the fight itself is run like normal combat.
import { combatConfig, zoneAt } from "./content";
import type { EffectType, ZoneDef } from "./content";
import { D } from "./num";
import type { Mods } from "./modifiers";
import { computeMods, globalMult, xpMult } from "./modifiers";
import { COMBAT, combatStats, eat, enemyDps, foodHealAvailable } from "./combat";
import { buffEffects } from "./buffs";
import { bestCraftWorth } from "./commissions";
import { addRelic, rollRelic } from "./relics";
import { hashInt } from "./rng";
import type { GameState } from "./state";
import { addGold, addXp, events, skillUnlocked } from "./sim";

export const HUNTS = {
  needLevel: 60,
  /** seconds between one elite leaving and the next turning up */
  every: 3 * 3600,
  /** how long an elite stays before moving on */
  stays: 2 * 3600,
  /** the first one shows up soon after Combat 60 */
  first: 120,
  /** an elite is its zone's usual beast, only much tougher */
  hpMult: 300,
  attackMult: 1.5,
  goldMult: 150,
  xpMult: 300,
  /** the bounty is at least this many seconds of what the camp's best craft would sell for */
  bountySeconds: 600,
  /** mid-fight there's only time to snatch bites: food heals up to this share of max HP a second */
  eatRate: 0.05,
};

export interface TraitDef {
  id: string;
  name: string;
  /** what it does when you aren't prepared */
  desc: string;
  /** a boost of this kind gets around it */
  counter: EffectType;
  counterName: string;
}

export const TRAITS: TraitDef[] = [
  { id: "ironhide", name: "Ironhide", desc: "Blows glance off: you deal half damage.", counter: "attackMult", counterName: "an attack boost" },
  { id: "savage", name: "Savage", desc: "It hits twice as hard.", counter: "defenseAdd", counterName: "a defense boost" },
  { id: "venom", name: "Venomous", desc: "Its bite stops your HP from healing.", counter: "regenMult", counterName: "an HP regen boost" },
  { id: "crushing", name: "Crushing", desc: "Every hit staggers you: half your max HP.", counter: "maxHpAdd", counterName: "a max HP boost" },
];
export const traitById = new Map(TRAITS.map((t) => [t.id, t]));

const NAMES = ["Grimmaw", "Old Scarback", "Hollowtooth", "Ashmane", "Rimebite", "Thornjaw", "Mossgrave", "Duskhide", "Ironbristle", "Gloomfang", "Cindertusk", "Mirewalker"];
const EPITHETS = ["the Unbroken", "the Hungry", "Who Waits", "the Old", "of the Long Night", "the Restless", "the Scarred", "the Last"];

export interface Elite {
  name: string;
  /** zone the elite is a tougher version of */
  zone: number;
  /** which of the zone's beasts it looks like */
  look: string;
  trait: string;
  /** seconds before it moves on */
  left: number;
  /** share of its HP already dealt, 0..1 */
  done: number;
}

export interface HuntState {
  elite: Elite | null;
  /** seconds until the next one turns up, while none is about */
  next: number;
  /** the fighter is out after it right now */
  hunting: boolean;
  /** fighter's HP during a hunt, as a share of max */
  hp: number;
  /** all elites ever seen; seeds the next one */
  seen: number;
  slain: number;
  /** trophies on hand, spent on great works */
  trophies: number;
}

export const newHunts = (): HuntState => ({ elite: null, next: HUNTS.first, hunting: false, hp: 1, seen: 0, slain: 0, trophies: 0 });

export const huntsOpen = (s: GameState) => skillUnlocked(s, COMBAT) && (s.skills[COMBAT]?.level ?? 1) >= HUNTS.needLevel;

/** The toughest zone already opened that the fighter's level is up to. */
function baseZone(s: GameState): number {
  const lvl = s.skills[COMBAT]?.level ?? 1;
  let best = 0;
  for (let i = 0; i <= Math.max(0, s.stats.bestZone); i++) {
    const z = zoneAt(i);
    if (z && z.level <= lvl) best = i;
  }
  return best;
}

function spawn(s: GameState): Elite {
  const h = s.hunts;
  const seed = hashInt((h.seen + 1) * 2654435761 + s.createdAt);
  const zone = baseZone(s);
  const z = zoneAt(zone)!;
  h.seen++;
  return {
    name: `${NAMES[seed % NAMES.length]} ${EPITHETS[(seed >>> 8) % EPITHETS.length]}`,
    zone,
    look: z.enemies[(seed >>> 16) % z.enemies.length],
    trait: TRAITS[(seed >>> 4) % TRAITS.length].id,
    left: HUNTS.stays,
    done: 0,
  };
}

/** The elite as a foe: its zone's numbers, scaled up. */
export function eliteFoe(e: Elite): ZoneDef {
  const z = zoneAt(e.zone)!;
  return { ...z, hp: z.hp * HUNTS.hpMult, attack: z.attack * HUNTS.attackMult, gold: z.gold * HUNTS.goldMult, xp: z.xp * HUNTS.xpMult, drops: [] };
}

/** True when a boost that gets around the elite's trait is working right now. */
export function countered(s: GameState, e: Elite): boolean {
  const t = traitById.get(e.trait);
  return !!t && buffEffects(s).some((b) => b.type === t.counter);
}

export interface HuntOdds {
  attack: number;
  maxHp: number;
  /** seconds to bring it down */
  killTime: number;
  /** HP lost per second after regen */
  bleed: number;
  /** HP per second food makes up while it lasts */
  eats: number;
  /** HP all the food on hand would heal */
  food: number;
  /** seconds the fighter lasts with the food on hand */
  lasts: number;
  ready: boolean;
}

export function huntOdds(s: GameState, e: Elite, m: Mods = computeMods(s)): HuntOdds {
  const st = combatStats(s, m);
  const foe = eliteFoe(e);
  const t = countered(s, e) ? null : e.trait;
  const attack = st.attack * (t === "ironhide" ? 0.5 : 1);
  const maxHp = st.maxHp * (t === "crushing" ? 0.5 : 1);
  const regen = t === "venom" ? 0 : st.regen * (maxHp / st.maxHp);
  const hit = enemyDps(foe, st.defense) * (t === "savage" ? 2 : 1);
  const killTime = (foe.hp * (1 - e.done)) / Math.max(1e-9, attack);
  const bleed = Math.max(0, hit - regen);
  const food = foodHealAvailable(s, m);
  const eats = Math.min(bleed, maxHp * HUNTS.eatRate);
  const hp = maxHp * s.hunts.hp;
  // eating slows the bleeding until the food runs out, then it's down to what HP is left
  const fed = eats > 0 ? food / eats : 0;
  const net = bleed - eats;
  const lasts = bleed <= 0 ? Infinity : net * fed >= hp ? hp / net : fed + (hp - net * fed) / bleed;
  return { attack, maxHp, killTime, bleed, eats, food, lasts, ready: lasts >= killTime };
}

export function startHunt(s: GameState): string | null {
  const h = s.hunts;
  if (!huntsOpen(s)) return `Reach Combat ${HUNTS.needLevel} first.`;
  if (!h.elite) return "No elite is about right now.";
  if (s.combat.rest > 0) return "Your fighter is resting.";
  h.hunting = true;
  return null;
}

/** Call the fighter back; the elite keeps the wounds it has. */
export function stopHunt(s: GameState): void {
  s.hunts.hunting = false;
}

/** Gold for beating the elite: its own purse, or a bounty worth a while of the camp's work. */
export function eliteGold(s: GameState, e: Elite, m: Mods): number {
  return Math.max(eliteFoe(e).gold * globalMult(m), bestCraftWorth(s, m) * HUNTS.bountySeconds);
}

function slay(s: GameState, e: Elite, m: Mods): void {
  const h = s.hunts;
  const foe = eliteFoe(e);
  h.slain++;
  h.trophies++;
  h.elite = null;
  h.hunting = false;
  h.hp = 1;
  h.next = HUNTS.every;
  addGold(s, D(eliteGold(s, e, m)));
  addXp(s, COMBAT, foe.xp * xpMult(m, COMBAT));
  addRelic(s, rollRelic(s, e.zone + 1), e.name);
  events.push({ type: "eliteSlain", name: e.name });
}

function fight(s: GameState, e: Elite, dt: number, m: Mods): void {
  const h = s.hunts;
  const o = huntOdds(s, e, m);
  const step = Math.min(dt, o.killTime, o.lasts);
  e.done = Math.min(1, e.done + (step * o.attack) / eliteFoe(e).hp);
  const hurt = o.bleed * step;
  if (hurt > 0) {
    const fed = Math.min(o.eats * step, o.food);
    if (fed > 0) eat(s, fed, m, 1);
    h.hp -= (hurt - fed) / o.maxHp;
  }
  if (h.hp <= 1e-6) {
    // beaten back: the fighter limps home to rest, and the elite keeps its wounds
    h.hp = 1;
    h.hunting = false;
    s.combat.rest = combatConfig.rest.restSeconds;
    s.combat.stamina = 0;
    events.push({ type: "huntRetreat", name: e.name });
    return;
  }
  if (e.done >= 1 - 1e-9) slay(s, e, m);
}

export function tickHunts(s: GameState, dt: number, m: Mods): void {
  const h = s.hunts;
  if (!huntsOpen(s)) {
    h.hunting = false;
    return;
  }
  if (!h.elite) {
    h.next -= dt;
    if (h.next > 0) return;
    h.elite = spawn(s);
    h.hp = 1;
    events.push({ type: "elite", name: h.elite.name });
    return;
  }
  const e = h.elite;
  if (h.hunting) fight(s, e, dt, m);
  if (!h.elite) return;
  // out of the fight, the fighter gets their breath back
  if (!h.hunting) h.hp = Math.min(1, h.hp + dt / 120);
  e.left -= dt;
  if (e.left <= 0) {
    h.elite = null;
    h.hunting = false;
    h.hp = 1;
    h.next = HUNTS.every;
    events.push({ type: "eliteFled", name: e.name });
  }
}
