import { D } from "./num";
import { armors, combatConfig, foods, hazards, itemById, weapons, zoneAt, zoneById } from "./content";
import type { HazardDef, ItemDef, ZoneDef } from "./content";
import type { GameState } from "./state";
import { bestOwned, clickPower, computeMods, globalMult, xpMult } from "./modifiers";
import type { Mods } from "./modifiers";
import { addGold, addXp, events, skillUnlocked } from "./sim";
import { markFound } from "./collections";
import { relicDrops } from "./relics";
import { hashInt } from "./rng";

export const COMBAT = "combat";

export interface CombatStats {
  attack: number;
  defense: number;
  maxHp: number;
  /** HP per second, always ticking */
  regen: number;
  weapon?: ItemDef;
  armor?: ItemDef;
  /** multiplier on damage taken */
  hurt: number;
  /** multiplier on food healing */
  food: number;
  /** the zone's terrain, if stats were worked out for one */
  hazard?: HazardDef;
  /** true when the counter gear is owned and the hazard does nothing */
  warded: boolean;
}

export function zoneHazard(zone: ZoneDef | undefined): HazardDef | undefined {
  return zone?.hazard ? hazards.get(zone.hazard) : undefined;
}

export function hasWard(s: GameState, h: HazardDef): boolean {
  return !!s.inventory[h.counter]?.gte(1);
}

export const counterItem = (h: HazardDef) => itemById.get(h.counter);

/** Fighter stats, worn down by the zone's terrain unless its counter gear is owned. */
export function combatStats(s: GameState, m: Mods, zone?: ZoneDef): CombatStats {
  const lvl = s.skills[COMBAT]?.level ?? 1;
  const weapon = bestOwned(s, weapons);
  const armor = bestOwned(s, armors);
  const hazard = zoneHazard(zone);
  const warded = !!hazard && hasWard(s, hazard);
  const h = hazard && !warded ? hazard : undefined;
  const maxHp = (40 + 8 * (lvl - 1) + (armor?.equip?.hp ?? 0) + m.get("maxHpAdd")) * (1 + (h?.maxHp ?? 0));
  return {
    attack: (2 + 0.8 * lvl + (weapon?.equip?.attack ?? 0)) * (1 + m.get("attackMult")) * (1 + (h?.attack ?? 0)),
    defense: ((armor?.equip?.defense ?? 0) + 0.3 * lvl + m.get("defenseAdd")) * (1 + (h?.defense ?? 0)),
    maxHp,
    regen: maxHp * 0.03 * (1 + m.get("regenMult")) * (1 + (h?.regen ?? 0)),
    weapon,
    armor,
    hurt: 1 + (h?.hurt ?? 0),
    food: 1 + (h?.food ?? 0),
    hazard,
    warded,
  };
}

/** Armor softens hits: damage = atk² / (atk + def). */
export function enemyDps(zone: ZoneDef, defense: number): number {
  return (zone.attack * zone.attack) / (zone.attack + Math.max(0, defense));
}

export interface FightOdds {
  killTime: number;
  /** damage taken during one fight */
  damage: number;
  /** damage left after natural regen over a whole fight + respawn */
  net: number;
  cycle: number;
  canWin: boolean;
}

export function fightOdds(st: CombatStats, zone: ZoneDef): FightOdds {
  const killTime = zone.hp / Math.max(1e-9, st.attack);
  const damage = enemyDps(zone, st.defense) * st.hurt * killTime;
  const cycle = killTime + combatConfig.respawnSeconds;
  return { killTime, damage, net: Math.max(0, damage - st.regen * cycle), cycle, canWin: damage < st.maxHp };
}

function bossOf(zone: ZoneDef): ZoneDef {
  const b = combatConfig.boss;
  return { ...zone, hp: zone.hp * b.hpMult, attack: zone.attack * b.attackMult, gold: zone.gold * b.goldMult, xp: zone.xp * b.xpMult, drops: [] };
}

/** Only the boss is left between the fighter and the next zone. */
function bossNext(s: GameState, zone: ZoneDef): boolean {
  const k = s.combat.zoneKills[zone.id] ?? 0;
  return !!zone.boss && k >= combatConfig.unlockKills - 1 && k < combatConfig.unlockKills;
}

/**
 * The boss is next, but too strong for now. The fighter keeps to the zone's usual enemies until
 * they're up to it; standing about in front of it used to cost whole nights.
 */
export function bossTooStrong(s: GameState, zone: ZoneDef, m?: Mods): boolean {
  return bossNext(s, zone) && !fightOdds(combatStats(s, m ?? computeMods(s), zone), bossOf(zone)).canWin;
}

/** The last fight before a zone is cleared for the first time is against its boss, once it can be won. */
export function bossUp(s: GameState, zone: ZoneDef, m?: Mods): boolean {
  return bossNext(s, zone) && !bossTooStrong(s, zone, m);
}

/** What the fighter is actually up against in a zone: its boss, when one's up, is a tougher zone. */
export function foeOf(s: GameState, zone: ZoneDef, m?: Mods): ZoneDef {
  return bossUp(s, zone, m) ? bossOf(zone) : zone;
}

/** Wins that can count before something changes: the boss falling, or the boss stepping up. */
function winsLeft(s: GameState, zone: ZoneDef, boss: boolean): number {
  const k = s.combat.zoneKills[zone.id] ?? 0;
  if (boss) return combatConfig.unlockKills - k;
  return zone.boss && k < combatConfig.unlockKills - 1 ? combatConfig.unlockKills - 1 - k : Infinity;
}

/** Name to show and which creature to draw for the current fight. */
export function currentFoe(s: GameState, zone: ZoneDef): { name: string; look: string; boss: boolean } {
  if (bossUp(s, zone) && zone.boss) return { name: zone.boss.name, look: zone.boss.enemy, boss: true };
  const name = currentEnemyName(s, zone);
  return { name, look: name, boss: false };
}

export function zoneUnlocked(s: GameState, zone: ZoneDef): boolean {
  if (zone.index === 0) return true;
  const prev = zoneAt(zone.index - 1);
  return !!prev && (s.combat.zoneKills[prev.id] ?? 0) >= combatConfig.unlockKills;
}

/** Open zones plus the next locked one (so there's always a visible target). */
export function visibleZones(s: GameState): { zone: ZoneDef; open: boolean }[] {
  const out: { zone: ZoneDef; open: boolean }[] = [];
  for (let i = 0; ; i++) {
    const z = zoneAt(i)!;
    const open = zoneUnlocked(s, z);
    out.push({ zone: z, open });
    if (!open || i > 10000) break;
  }
  return out;
}

export const healMult = (m: Mods) => 1 + m.get("healMult");

/** `terrain` is the zone's food multiplier (CombatStats.food). */
export function foodHealAvailable(s: GameState, m: Mods, terrain = 1): number {
  if (m.flags.has("noFood")) return 0;
  let total = 0;
  for (const f of foods) total += (s.inventory[f.id]?.toNumber() ?? 0) * f.heal! * healMult(m) * terrain;
  return total;
}

/** Eat the weakest food first until `amount` HP is restored. */
export function eat(s: GameState, amount: number, m: Mods, terrain: number): void {
  let need = amount;
  const hm = healMult(m) * terrain;
  for (const f of foods) {
    if (need <= 1e-9) break;
    const have = s.inventory[f.id]?.toNumber() ?? 0;
    if (have <= 0) continue;
    const per = f.heal! * hm;
    const used = Math.min(have, need / per);
    s.inventory[f.id] = D(Math.max(0, have - used));
    need -= used * per;
  }
}

export type CombatStatus = "locked" | "idle" | "fighting" | "resting" | "tired" | "outmatched";

export function combatStatus(s: GameState, m: Mods = computeMods(s)): CombatStatus {
  if (!skillUnlocked(s, COMBAT)) return "locked";
  const zone = s.combat.zone ? zoneById(s.combat.zone) : undefined;
  if (!zone) return "idle";
  if (s.combat.rest > 0) return "tired";
  const st = combatStats(s, m, zone);
  const odds = fightOdds(st, foeOf(s, zone, m));
  if (!odds.canWin) return "outmatched";
  if (odds.net > 0 && foodHealAvailable(s, m, st.food) <= 0) return "resting";
  return "fighting";
}

/** Rewards scale continuously with fight progress. Rares build up on a counter; epic and legendary finds are rolled. */
function award(s: GameState, zone: ZoneDef, kills: number, m: Mods, boss: boolean, finds = kills): void {
  if (!(kills > 0)) return;
  const c = s.combat;
  c.progress += kills;
  const whole = Math.floor(c.progress);
  c.progress -= whole;
  const before = c.zoneKills[zone.id] ?? 0;
  const U = combatConfig.unlockKills;
  // with the boss still in the way, wins pay as usual but don't open the next zone
  c.zoneKills[zone.id] = !boss && bossNext(s, zone) ? before : before + kills;
  // fractions can land a hair short; a boss fight that's all but won is won
  if (zone.boss && Math.abs(c.zoneKills[zone.id] - (U - 1)) < 1e-6) c.zoneKills[zone.id] = U - 1;
  if (boss && zone.boss && c.zoneKills[zone.id] > U - 1e-6) {
    c.zoneKills[zone.id] = U;
    c.progress = Math.round(c.progress);
    const rare = zoneById(zone.id)?.drops.find((d) => !d.tier)?.item;
    if (rare) {
      s.inventory[rare] = (s.inventory[rare] ?? D(0)).add(combatConfig.boss.drops);
      markFound(s, rare);
      events.push({ type: "drop", item: rare, qty: combatConfig.boss.drops });
    }
    events.push({ type: "boss", zone: zone.id, name: zone.boss.name });
  }
  c.totalKills += kills;
  s.stats.kills += kills;
  // clearing a zone opens the next; the furthest one ever opened is remembered across camps
  if (c.zoneKills[zone.id] >= combatConfig.unlockKills) s.stats.bestZone = Math.max(s.stats.bestZone, zone.index + 1);
  else s.stats.bestZone = Math.max(s.stats.bestZone, zone.index);
  addXp(s, COMBAT, zone.xp * kills * xpMult(m, COMBAT));
  addGold(s, D(zone.gold * kills * globalMult(m)));
  zoneDrops(s, zone, finds, m.get("dropMult"));
  relicDrops(s, zone, finds, m.get("relicFind"));
  if (whole > 0) events.push({ type: "kill", zone: zone.id, count: whole });
}

/** A zone's drops for `kills` fights: rares on a steady count, epic and legendary by luck. */
export function zoneDrops(s: GameState, zone: ZoneDef, kills: number, boost: number): void {
  const c = s.combat;
  const dropBoost = 1 + boost;
  for (const [i, d] of zone.drops.entries()) {
    let n: number;
    if (d.tier) n = luck(s, d.chance * dropBoost * kills, i);
    else {
      const acc = (c.dropProgress[d.item] ?? 0) + d.chance * dropBoost * kills;
      n = Math.floor(acc);
      c.dropProgress[d.item] = acc - n;
    }
    if (n > 0) {
      s.inventory[d.item] = (s.inventory[d.item] ?? D(0)).add(n);
      events.push({ type: "drop", item: d.item, qty: n });
      markFound(s, d.item);
    }
  }
}

/**
 * How many of a lucky drop turn up when `mean` are expected (Poisson), rolled from the save's seed.
 * Works the same whether the fights come one at a time or as a whole night offline.
 */
function luck(s: GameState, mean: number, salt: number): number {
  if (!(mean > 0)) return 0;
  if (mean > 30) return Math.max(0, Math.round(mean + Math.sqrt(mean) * normal(s, salt)));
  const u = roll(s, salt);
  let p = Math.exp(-mean);
  let sum = p;
  let n = 0;
  while (u > sum && n < 100) {
    n++;
    p *= mean / n;
    sum += p;
  }
  return n;
}

function normal(s: GameState, salt: number): number {
  return Math.sqrt(-2 * Math.log(1 - roll(s, salt))) * Math.cos(2 * Math.PI * roll(s, salt + 7919));
}

// keyed off the kill count rather than drawn from s.rng, so relic, elite and trip rolls don't shift
function roll(s: GameState, salt: number): number {
  const k = Math.floor(s.combat.totalKills * 1e6);
  return hashInt((hashInt(k) ^ hashInt(Math.floor(k / 4294967296) + salt * 40503) ^ s.createdAt) >>> 0) / 4294967296;
}

/** Auto-battle for dt seconds, computed in bulk: fights, food eaten, rest time. */
/**
 * The fighter can only keep at it for so long: after `fightSeconds` of fighting they stop for
 * `restSeconds`, offline included. Time spent away from the arena counts as rest too.
 */
export function advanceCombat(s: GameState, dt: number, m: Mods): void {
  if (!skillUnlocked(s, COMBAT)) return;
  // out after an elite: the zone waits
  if (s.hunts.hunting) return;
  const c = s.combat;
  const { fightSeconds, restSeconds } = combatConfig.rest;
  if (!c.zone) {
    if (c.rest > 0) c.rest = Math.max(0, c.rest - dt);
    if (c.rest === 0) c.stamina = Math.min(fightSeconds, c.stamina + (dt * fightSeconds) / restSeconds);
    return;
  }
  // a long stretch can run through several fight/rest rounds
  for (let guard = 0; dt > 1e-9 && guard < 10000; guard++) {
    if (c.rest > 0) {
      const r = Math.min(dt, c.rest);
      c.rest -= r;
      dt -= r;
      if (c.rest <= 1e-9) {
        c.rest = 0;
        c.stamina = fightSeconds;
      }
      continue;
    }
    const f = Math.min(dt, c.stamina);
    // standing about outmatched doesn't tire anyone
    const used = fightFor(s, f, m);
    if (!(used > 0)) return;
    c.stamina -= used;
    dt -= used;
    if (c.stamina <= 1e-9) {
      c.stamina = 0;
      c.rest = restSeconds;
      events.push({ type: "tired" });
    }
    if (!c.zone) return;
  }
}

/** Fights for up to `dt` seconds and returns how many were used; stops early when the boss steps up. */
function fightFor(s: GameState, dt: number, m: Mods): number {
  if (!s.combat.zone || dt <= 0) return 0;
  const zone = zoneById(s.combat.zone);
  if (!zone || !zoneUnlocked(s, zone)) {
    s.combat.zone = null;
    return 0;
  }
  const st = combatStats(s, m, zone);
  const boss = bossUp(s, zone, m);
  const foe = boss ? bossOf(zone) : zone;
  const odds = fightOdds(st, foe);
  if (!odds.canWin) return 0;
  const perFight = odds.net;
  // once the food runs out, the fighter rests between fights until regen covers the damage
  const fed = perFight > 0 ? foodHealAvailable(s, m, st.food) / perFight : Infinity;
  const hungry = odds.cycle + perFight / st.regen;
  let kills = dt / odds.cycle;
  if (kills > fed) kills = fed + (dt - fed * odds.cycle) / hungry;
  let used = dt;
  const cap = winsLeft(s, zone, boss);
  if (kills > cap) {
    kills = cap;
    // a boss fight stops at the boss; the next stretch carries on against the zone's usual enemies.
    // Before it, only the time it took to get there is spent, so a long night can't walk past it
    if (!boss) used = Math.min(cap, fed) * odds.cycle + Math.max(0, cap - fed) * hungry;
  }
  if (perFight > 0) eat(s, Math.min(kills, fed) * perFight, m, st.food);
  award(s, foe, kills, m, boss);
  s.combat.tapFinds = Math.min(TAP_FINDS, (s.combat.tapFinds ?? 0) + kills);
  return Math.min(dt, used);
}

/** Most wins' worth of finds that taps can have waiting; small, so an easy zone can't bank them for a hard one. */
const TAP_FINDS = 2;

/** Clicking the arena lands an extra blow. */
export function clickAttack(s: GameState, counter = false): { damage: number; zone: ZoneDef } | null {
  if (!s.combat.zone || !skillUnlocked(s, COMBAT) || s.hunts.hunting) return null;
  if (s.combat.rest > 0) return null;
  const zone = zoneById(s.combat.zone);
  if (!zone) return null;
  const m = computeMods(s);
  const st = combatStats(s, m, zone);
  const boss = bossUp(s, zone, m);
  const foe = boss ? bossOf(zone) : zone;
  if (!fightOdds(st, foe).canWin) return null;
  if (m.flags.has("noClicks")) return null;
  // dodging a boss's big swing leaves it open for a heavy counter
  const damage = st.attack * clickPower(m, COMBAT) * (counter && boss ? combatConfig.boss.dodgeMult : 1);
  // one blow fells one foe at most, or tapping a weak zone paid hundreds of wins a second
  const kills = Math.min(1, damage / foe.hp, winsLeft(s, zone, boss));
  // gold and XP pay in full, but taps only turn up as much as the fighter does, or fast fingers
  // (or a clicker) empty a zone of its rarest finds in an evening
  const finds = Math.min(kills, s.combat.tapFinds ?? 0);
  s.combat.tapFinds = (s.combat.tapFinds ?? 0) - finds;
  award(s, foe, kills, m, boss, finds);
  s.stats.clicks++;
  return { damage, zone };
}

/** Name of the enemy currently being fought (cosmetic, varies per kill). */
export function currentEnemyName(s: GameState, zone: ZoneDef): string {
  const k = Math.floor(s.combat.zoneKills[zone.id] ?? 0);
  return zone.enemies[(k * 7 + zone.index * 3) % zone.enemies.length];
}
