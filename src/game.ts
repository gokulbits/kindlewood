import { tickDaily } from "./engine/daily";
import { clock } from "./clock";
import { expeditionById } from "./engine/expeditions";
import { workById } from "./engine/works";
import { togglePin } from "./engine/pins";
import type { Pin } from "./engine/pins";
import { hasKeepsake, regularById } from "./engine/regulars";
import { DOG, errand, lookFor, nameDog, strayAbout } from "./engine/dog";
import { Decimal, D, fmt } from "./engine/num";
import { achievementById, buildingById, checkContent, config, handmadeZoneCount, itemById, rarities, skillById, trialById, zoneAt, zoneById } from "./engine/content";
import { describeEffects } from "./engine/buffs";
import type { GameState } from "./engine/state";
import { newGame } from "./engine/state";
import {
  advance,
  advanceBulk,
  build,
  buyUpgrade,
  clickCraft,
  clickGather,
  events,
  sellAll,
  sellItem,
} from "./engine/sim";
import { CAMP_EVENTS, acceptTrader, claimWindfall, newEventClock, possibleEvents, tickEventClock, traderOffer, windfallNode } from "./engine/camp";
import { clickAttack } from "./engine/combat";
import { TAPPING, TapGate } from "./engine/tapping";
import { autoRekindle, buyResearch, rekindle, replant } from "./engine/prestige";
import { buyPerk } from "./engine/grove";
import { fuseRelics, relicName, salvageRelic, toggleEquip, toggleKeep, upgradeRelic } from "./engine/relics";
import { abandonTrial, startTrial } from "./engine/trials";
import { checkAchievements } from "./engine/achievements";
import { applyOffline } from "./engine/offline";
import { computeMods, offlineCapHours } from "./engine/modifiers";
import type { OfflineSummary } from "./engine/offline";
import { SaveStore, SAVE_KEY, decodeImport, parseSaveText, sealState } from "./save/storage";
import { enforcePlausible } from "./save/integrity";
import type { LoadOutcome } from "./save/storage";
import type { SaveIssue } from "./save/schema";

import { Scene } from "./render/scene";
import { toast } from "./ui/toast";
import { awayReport } from "./ui/away";
import { modal } from "./ui/modal";
import { h } from "./ui/dom";
import { showKeepsakes, tellStory } from "./ui/regulars";

const TICK_MS = 1000 / config.tickRate;
/** Gaps longer than this are treated as "away" and get a summary. */
const AWAY_SUMMARY_S = config.offline.minSecondsForSummary;

export const ACHIEVEMENT_CHEATER = "creative_accounting";

export class Game {
  state: GameState;
  readonly store = new SaveStore();
  scene!: Scene;
  /** smoothed gold per second, for display */
  goldPerSec = D(0);
  private rateSampleGold = D(0);
  private rateSampleAt = 0;
  private listeners: (() => void)[] = [];
  private lastAchCheck = 0;
  /** switch the side panel to a tab, and point at one card in it (set by main) */
  openTab: (id: string, at?: string) => void = () => {};

  constructor() {
    const errs = checkContent();
    if (errs.length) console.error("Content problems:", errs);
    const now = clock.now();
    const loaded = this.store.loadInitial(now);
    this.state = loaded.state;
    this.reportLoad(loaded, "Save loaded");
    if (loaded.source === "new") this.store.write(this.state, now);
    this.rateSampleGold = new Decimal(this.state.stats.lifetimeGold);
    this.rateSampleAt = now;
  }

  attachScene(scene: Scene): void {
    this.scene = scene;
  }

  /** UI rebuilds itself when the whole state is swapped (reload, import, reset). */
  onReplace(fn: () => void): void {
    this.listeners.push(fn);
  }

  private replaceState(s: GameState): void {
    this.state = s;
    this.rateSampleGold = new Decimal(s.stats.lifetimeGold);
    this.goldPerSec = D(0);
    for (const fn of this.listeners) fn();
  }

  // ---------- time ----------

  /** Catch the simulation up to wall-clock time. Runs every frame and on a slow timer while hidden. */
  step(now = clock.now()): void {
    const s = this.state;
    const gapMs = now - s.lastTickAt;
    if (gapMs < 0) {
      // clock went backwards. The time it skipped ahead was already played, so it's owed
      // back out of the next absence; otherwise moving the clock forward and back farms time.
      // a jump can't have paid out more than the offline cap, so that's the most owed
      const cap = offlineCapHours(computeMods(s)) * 3600;
      s.stats.clockDebt = Math.min(cap, s.stats.clockDebt + -gapMs / 1000);
      s.lastTickAt = now;
      return;
    }
    // the hour counts while someone's here; offline catch-up clears it
    s.clockHour = new Date(now).getHours();
    if (gapMs > AWAY_SUMMARY_S * 1000) {
      this.showAway(applyOffline(s, now));
      s.clockHour = new Date(now).getHours();
    } else if (gapMs > 5000) {
      advanceBulk(s, gapMs / 1000);
      s.stats.playSeconds += gapMs / 1000;
      s.lastTickAt = now;
    } else {
      this.tickCamp(gapMs / 1000);
      const ticks = Math.floor(gapMs / TICK_MS);
      for (let i = 0; i < ticks; i++) advance(s, TICK_MS / 1000);
      s.lastTickAt += ticks * TICK_MS;
      s.stats.playSeconds += (ticks * TICK_MS) / 1000;
    }
    this.sampleRate(now);
    if (now - this.lastAchCheck > 1000) {
      this.lastAchCheck = now;
      this.noticeStray();
      if (tickDaily(s, now) && s.daily.tasks.length) toast("New daily tasks are up.", "good", { label: "Goals", run: () => this.openTab("goals") }, 5000);
      checkAchievements(s, now);
      if (autoRekindle(s, now)) {
        this.afterReset();
        return;
      }
    }
    this.drainEvents();
  }

  /** 0..1 progress into the next tick, for smooth in-between rendering. */
  alpha(now = clock.now()): number {
    return Math.max(0, Math.min(1, (now - this.state.lastTickAt) / TICK_MS));
  }

  private sampleRate(now: number): void {
    const dt = (now - this.rateSampleAt) / 1000;
    if (dt < 1) return;
    const earned = this.state.stats.lifetimeGold.sub(this.rateSampleGold).div(dt);
    this.goldPerSec = this.goldPerSec.mul(0.8).add(earned.mul(0.2));
    this.rateSampleGold = new Decimal(this.state.stats.lifetimeGold);
    this.rateSampleAt = now;
  }

  drainEvents(): void {
    if (!events.length) return;
    const batch = events.splice(0);
    const lastLevel = new Map<string, number>();
    // a pile of achievements at once (an old save loading) gets one toast, not twenty
    const achs = batch.filter((e) => e.type === "achievement");
    const found = batch.filter((e) => e.type === "relic" && !e.salvaged);
    if (found.length > 2) toast(`${found.length} relics found!`, "good", { label: "Relics", run: () => this.openTab("relics") }, 6000);
    if (achs.length > 3) toast(`${achs.length} achievements earned!`, "good", { label: "Goals", run: () => this.openTab("goals") }, 6000);
    let killed = false;
    for (const e of batch) {
      if (e.type === "levelUp") lastLevel.set(e.skill, e.level);
      else if (e.type === "unlock") toast(`${skillById.get(e.skill)?.name}: ${e.text}`, "good");
      else if (e.type === "sold") {
        if (e.from === "trader") this.scene?.soldToTrader(this.state, e.gold);
        else this.scene?.sold(this.state, e.gold);
      }
      else if (e.type === "kill") killed = true;
      else if (e.type === "delivered") {
        this.scene?.soldToVisitor(this.state, e.gold, e.id);
        toast(`${e.who} is delighted: +${fmt(e.gold, this.state.settings.notation)} gold.`, "good", undefined, 4000);
      } else if (e.type === "order" && this.state.orders.open.length === 1) {
        toast("A visitor has an order for you.", "good", { label: "Orders", run: () => this.openTab("orders") }, 6000);
      } else if (e.type === "boss") {
        this.scene?.bossDown(this.state, e.name);
        const next = zoneAt((zoneById(e.zone)?.index ?? 0) + 1);
        toast(`${e.name} is beaten!${next ? ` ${next.name} is open.` : ""}`, "good", undefined, 7000);
      }
      else if (e.type === "drop") {
        const it = itemById.get(e.item);
        const name = it?.name ?? e.item;
        const tier = it?.rarity;
        this.scene?.drop(this.state, `+${e.qty} ${name}!`, tier);
        if (tier === "legendary") toast(`Legendary drop: ${name}!`, "legendary", { label: "Stock", run: () => this.openTab("stock") }, 10000);
        else if (tier === "epic") toast(`Epic drop: ${name}!`, "epic", { label: "Stock", run: () => this.openTab("stock") }, 7000);
        else toast(`Rare drop: ${name}`, "good", undefined, 3000);
      } else if (e.type === "rekindled") {
        this.scene?.rekindled(this.state);
        const n = `+${fmt(e.embers, this.state.settings.notation)} ember${e.embers.eq(1) ? "" : "s"}`;
        toast(e.auto ? `The keeper rekindled the camp: ${n}.` : `The camp is rekindled: ${n}.`, "good", { label: "Embers", run: () => this.openTab("embers") }, 6000);
      } else if (e.type === "replanted") {
        this.scene?.rekindled(this.state);
        toast(`A new glade: +${fmt(e.seeds, this.state.settings.notation)} heartseed${e.seeds.eq(1) ? "" : "s"}.`, "good", { label: "Grove", run: () => this.openTab("grove") }, 8000);
      } else if (e.type === "relic") {
        const r = rarities[e.relic.rarity];
        const name = relicName(e.relic);
        if (e.salvaged) toast(`Found a ${name}, but the relic bag is full: +${e.salvaged} dust.`, "warn", undefined, 5000);
        else if (found.length <= 2) {
          this.scene?.drop(this.state, `${r?.name ?? ""} relic!`);
          toast(`Relic found: ${name} (from ${e.source})`, "good", { label: "Relics", run: () => this.openTab("relics") }, 6000);
        }
      } else if (e.type === "trial") {
        const t = trialById.get(e.id);
        if (e.won) toast(`Trial complete: ${t?.name}! Trophy earned and a relic for your trouble.`, "good", undefined, 8000);
        else if (e.reason !== "abandoned") toast(`Trial over: ${t?.name}, ${e.reason}.`, "warn", undefined, 6000);
      } else if (e.type === "achievement" && achs.length <= 3) {
        const a = achievementById.get(e.id);
        toast(`Achievement: ${a?.name}. ${a?.desc}.`, "good", { label: "Goals", run: () => this.openTab("goals") }, 5000);
      } else if (e.type === "expedition") {
        const d = expeditionById.get(e.dest);
        toast(`The crew is back from ${d?.name ?? "their trip"}.`, "good", { label: "Trips", run: () => this.openTab("trips") }, 6000);
      } else if (e.type === "mastery") {
        const def = skillById.get(e.skill);
        if (def) this.scene?.levelUp(this.state, e.skill, `${def.name} mastery ${e.rank}!`, def.color);
        toast(`${def?.name} mastery rank ${e.rank}.`, "good", undefined, 4000);
      } else if (e.type === "setComplete") {
        const z = e.zone === "deepwild" ? zoneAt(handmadeZoneCount) : zoneById(e.zone);
        const set = z?.set;
        if (e.all) toast("Every collection is complete: +25% to everything, for good.", "legendary", { label: "View", run: () => { this.focusOn("combat"); this.openTab("skills"); } }, 10000);
        else if (set) toast(`Collection complete: ${set.name}. ${describeEffects(set.effects)}, for good.`, "epic", { label: "View", run: () => { this.focusOn("combat"); this.openTab("skills"); } }, 8000);
      } else if (e.type === "story") {
        const r = regularById.get(e.id);
        const last = hasKeepsake(this.state.regulars[e.id]);
        toast(last ? `${r?.name} has left you something.` : `${r?.name} has something to tell you.`, "good", { label: "Read", run: () => tellStory(this, e.id) }, last ? 12000 : 8000);
      } else if (e.type === "pinDone") {
        toast(`Goal reached: ${itemById.get(e.item)?.name}.`, "good", { label: "Goals", run: () => this.openTab("goals") }, 6000);
      } else if (e.type === "workOpen") {
        toast(`A great work can begin: ${workById.get(e.id)?.name}.`, "good", { label: "Build", run: () => this.openTab("build") }, 8000);
      } else if (e.type === "workRaised") {
        const w = workById.get(e.id);
        const st = w?.stages[e.stage - 1];
        this.scene?.workRaised(this.state, e.id, `${st?.name ?? w?.name}!`);
        toast(`${w?.name}: ${st?.name} is up. ${st?.gives}.`, "good", undefined, 7000);
      } else if (e.type === "elite") {
        toast(`An elite beast is about: ${e.name}.`, "good", { label: "Hunt", run: () => { this.focusOn("combat"); this.openTab("skills"); } }, 8000);
      } else if (e.type === "eliteSlain") {
        this.scene?.bossDown(this.state, e.name);
        toast(`${e.name} is slain! +1 elite trophy.`, "good", undefined, 7000);
      } else if (e.type === "eliteFled") {
        toast(`${e.name} has moved on.`, "warn", undefined, 5000);
      } else if (e.type === "huntRetreat") {
        toast(`${e.name} beat your fighter back. They're resting; its wounds stay.`, "warn", undefined, 6000);
      } else if (e.type === "commission") {
        toast(`A commission from ${e.who}.`, "good", { label: "Orders", run: () => this.openTab("orders") }, 7000);
      } else if (e.type === "commissionDone") {
        this.scene?.soldToPatron(this.state, e.gold);
        toast(`${e.who} is well pleased: +${e.seals} seals and ${fmt(e.gold, this.state.settings.notation)} gold.`, "good", undefined, 6000);
      } else if (e.type === "commissionLapsed") {
        toast(e.count > 1 ? "Two commissions ran out of time." : "A commission ran out of time.", "warn", undefined, 5000);
      } else if (e.type === "built") {
        const b = buildingById.get(e.building);
        const label = b?.maxLevel === 1 ? `${b?.name} built!` : `${b?.name} level ${e.level}`;
        this.scene?.built(this.state, e.building, b?.unlocksSkill, label);
        if (b?.unlocksSkill) toast(`${skillById.get(b.unlocksSkill)?.name} unlocked!`, "good");
      }
    }
    if (killed) this.scene?.kill(this.state);
    for (const [skill, level] of lastLevel) {
      const def = skillById.get(skill);
      if (def) this.scene?.levelUp(this.state, skill, `${def.name} ${level}!`, def.color);
    }
  }

  private away: OfflineSummary | null = null;
  private closeAway: (() => void) | null = null;

  /**
   * One "while you were away" popup, however many absences pile up. A background tab only
   * wakes about once a minute, and each wake counts as time away, so they're merged here and
   * shown once the tab is visible again.
   */
  private showAway(sum: OfflineSummary): void {
    this.away = this.away ? mergeAway(this.away, sum) : sum;
    if (typeof document !== "undefined" && document.hidden) return;
    this.openAway();
  }

  /** Show any away summary that built up while the tab was hidden. */
  flushAway(): void {
    if (this.away && !this.closeAway) this.openAway();
  }

  private openAway(): void {
    const sum = this.away;
    if (!sum) return;
    // already showing: swap in the merged summary
    if (this.closeAway) {
      const close = this.closeAway;
      this.closeAway = null;
      this.away = null; // the old popup's close mustn't clear the merged summary
      close();
      this.away = sum;
    }
    this.closeAway = modal("While you were away", awayReport(this.state, sum), [{ label: "Collect", kind: "primary" }], () => {
      this.away = null;
      this.closeAway = null;
    });
  }

  // ---------- player actions ----------

  // ---------- camp events ----------

  private eventClock = newEventClock();

  private tickCamp(dt: number): void {
    const sc = this.scene;
    if (!sc) return;
    if (sc.campEvent) {
      if (sc.time > sc.campEvent.until) sc.campEvent = null;
      return;
    }
    if (document.hidden) return;
    const kind = tickEventClock(this.eventClock, dt, () => possibleEvents(this.state, clock.date().getHours()), Math.random);
    if (!kind) return;
    sc.campEvent = { kind, item: null, born: sc.time, until: sc.time + CAMP_EVENTS.lasts };
  }

  private claimEvent(): void {
    const sc = this.scene;
    const ev = sc.campEvent;
    if (!ev) return;
    const s = this.state;
    const n = s.settings.notation;
    if (ev.kind === "trader") {
      const o = traderOffer(s);
      if (!o) {
        sc.campEvent = null;
        return;
      }
      const name = itemById.get(o.item)?.name ?? o.item;
      this.afterTap(() => modal(
        "A trader's cart",
        `They'll take ${fmt(o.qty, n)} ${name} off your hands for ${fmt(o.gold, n)} gold, ${CAMP_EVENTS.traderMult}× what the market pays.`,
        [
          { label: "Sell", kind: "primary", run: () => { acceptTrader(this.state); sc.campEvent = null; this.drainEvents(); } },
          { label: "No thanks", run: () => { sc.campEvent = null; } },
        ],
      ));
      return;
    }
    const r = claimWindfall(s, ev.kind);
    if (r) sc.eventClaimed(s, `+${fmt(r.qty, n)} ${itemById.get(r.item)?.name ?? r.item}`, ev.kind === "bigFish" ? `fish_${windfallNode(s, "bigFish")?.id}` : `chip_${r.item}`);
    sc.campEvent = null;
    this.drainEvents();
  }

  /** Tap on the map at screen coords. Returns false if nothing was there (so the map can be dragged). */
  tap(sx: number, sy: number): boolean {
    if (this.scene.eventHit(sx, sy)) {
      this.claimEvent();
      return true;
    }
    if (this.scene.dogHit(sx, sy)) {
      this.afterTap(() => this.greetDog());
      return true;
    }
    if (this.scene.shelfHit(sx, sy, this.state)) {
      this.afterTap(() => showKeepsakes(this));
      return true;
    }
    const caller = this.scene.visitorHit(sx, sy, this.state);
    if (caller) {
      this.openTab("orders", `order-${caller.id}`);
      return true;
    }
    const hit = this.scene.hit(sx, sy, this.state);
    if (!hit) {
      const work = this.scene.workHit(sx, sy, this.state);
      if (!work) return false;
      this.openTab("build", `work-${work}`);
      return true;
    }
    this.state.focus = hit.skill;
    this.act(hit.skill, sx, sy);
    return true;
  }

  private taps = new TapGate();
  private tired = false;

  /** The skill's click action: gather, craft or strike. */
  act(skill: string, sx?: number, sy?: number): void {
    const def = skillById.get(skill);
    if (!def) return;
    const verdict = this.taps.tap(performance.now());
    if (verdict === "tired" && !this.tired) toast(`${TAPPING.runSeconds / 60} minutes without a pause: your hands need a rest. Let go for a few seconds, then tap on.`, "info");
    this.tired = verdict === "tired";
    if (verdict !== "ok") return;
    if (def.kind === "gathering") {
      const r = clickGather(this.state, skill);
      if (r) {
        const at = sx === undefined ? this.stationScreen(skill) : { x: sx, y: sy! };
        this.scene.gather(this.state, skill, at.x, at.y, itemById.get(r.item)?.name ?? r.item, r.item, r.qty, r.xp);
      }
    } else if (def.kind === "production") {
      const r = clickCraft(this.state, skill);
      if ("error" in r) this.scene.craftFail(skill, r.error);
      else this.scene.craft(this.state, skill, `+${r.crafts * r.recipe.output.qty} ${itemById.get(r.recipe.output.item)?.name}`, r.xp);
    } else {
      const counter = this.scene.tryDodge();
      const r = clickAttack(this.state, counter);
      if (r) this.scene.strike(this.state, r.damage, counter);
    }
    this.drainEvents();
  }

  private stationScreen(skill: string): { x: number; y: number } {
    const st = skillById.get(skill)!.station;
    const sc = this.scene;
    return { x: (st.x - sc.cam.x) * sc.zoom + sc.W / 2, y: (st.y - sc.cam.y) * sc.zoom + sc.H / 2 };
  }

  /** Open a tab, on one skill if it's the Skills tab, and point at one card in it. */
  show(tab: string, skill?: string, at?: string): void {
    if (skill) this.focusOn(skill);
    this.openTab(tab, at);
  }

  togglePin(p: Pin): void {
    const why = togglePin(this.state, p);
    if (why) toast(why, "warn", undefined, 4000);
  }

  /**
   * Do something once this tap is over. Taps on the map count from the press, and a window opened
   * then would lose the cursor to the rest of the click, or on a phone be closed by it.
   */
  private afterTap(run: () => void): void {
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      window.removeEventListener("click", go, true);
      run();
    };
    window.addEventListener("click", go, true);
    window.addEventListener("pointerup", () => setTimeout(go, 400), { once: true });
  }

  // ---------- the dog ----------

  /** A tap on the dog: a pat, and if it's sitting by something, that opens too. */
  private greetDog(): void {
    const s = this.state;
    if (strayAbout(s)) return this.askName();
    this.scene.petDog();
    // it takes a moment to notice that something's been dealt with, so go by how things stand now
    const e = this.scene.dogWaits() && errand(s);
    if (!e) return;
    if (e.why === "story") return tellStory(this, e.id);
    const to = lookFor(s, e);
    this.show(to.tab, to.skill, to.at);
  }

  private strayTold = false;
  /** Say so once a visit, for anyone who hasn't looked that way. */
  private noticeStray(): void {
    if (this.strayTold || !strayAbout(this.state)) return;
    this.strayTold = true;
    toast("There's a dog at the edge of the trees, watching your fire.", "good", { label: "Go and see", run: () => this.askName() }, 9000);
  }

  /** Take the stray in, or give the dog another name. */
  askName(): void {
    const s = this.state;
    const was = s.dog.name;
    const input = h("input", { type: "text", maxlength: String(DOG.longest), value: was, placeholder: "Biscuit", "aria-label": "The dog's name", autocomplete: "off" }) as HTMLInputElement;
    const save = () => {
      if (!nameDog(s, input.value || (was ? "" : "Biscuit"))) return false;
      toast(was ? `The dog answers to ${s.dog.name} now.` : `${s.dog.name} is staying. If something's waiting for you, that's where you'll find them.`, "good", undefined, 7000);
      this.scene.petDog();
      this.saveNow();
      return true;
    };
    const close = modal(
      was ? "A new name" : "A stray by the trees",
      h("div", { class: "story" }, was ? null : h("p", {}, "A dog has been watching your fire from the edge of the trees. It has no collar, and one ear that won't stay up. It doesn't look as if it means to leave."), h("label", { class: "field" }, was ? "Name " : "What will you call it? ", input)),
      [{ label: was ? "Save" : "Let it stay", kind: "primary", run: save }, { label: was ? "Cancel" : "Not now" }],
    );
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && save()) close();
    });
    input.focus();
    input.select();
  }

  focusOn(skill: string): void {
    this.state.focus = skill;
    this.scene?.recenter();
  }

  rekindle(): void {
    if (rekindle(this.state, clock.now())) this.afterReset();
  }

  replant(): void {
    if (replant(this.state, clock.now())) this.afterReset();
  }

  /** After the camp was swapped for a fresh one. */
  private afterReset(): void {
    this.drainEvents();
    this.scene?.recenter();
    // a fresh camp earns nothing yet; don't let the old rate linger in the HUD
    this.rateSampleGold = new Decimal(this.state.stats.lifetimeGold);
    this.rateSampleAt = clock.now();
    this.goldPerSec = new Decimal(0);
    this.saveNow();
    for (const f of this.listeners) f();
  }

  buyPerk(id: string): boolean {
    return buyPerk(this.state, id);
  }

  setAutoRekindle(share: number): void {
    this.state.grove.autoRekindle = share;
  }

  buyResearch(id: string): boolean {
    const ok = buyResearch(this.state, id);
    if (ok) this.drainEvents();
    return ok;
  }

  build(id: string): boolean {
    const ok = build(this.state, id);
    this.drainEvents();
    return ok;
  }

  setZone(zone: string | null): void {
    // picking the zone you're already in shouldn't throw away the fight in progress
    if (this.state.combat.zone === zone) return;
    this.state.combat.zone = zone;
    this.state.combat.progress = 0;
  }

  sell(id: string): void {
    sellItem(this.state, id);
    this.drainEvents();
  }

  sellEverything(): void {
    const g = sellAll(this.state);
    events.length = 0;
    if (g.gt(0)) this.scene.sold(this.state, g);
  }

  buy(id: string, count: number): boolean {
    return buyUpgrade(this.state, id, count);
  }

  // relics
  equipRelic(id: number): boolean {
    return toggleEquip(this.state, id);
  }
  keepRelic(id: number): void {
    toggleKeep(this.state, id);
  }
  upgradeRelic(id: number): boolean {
    return upgradeRelic(this.state, id);
  }
  salvageRelic(id: number): number {
    return salvageRelic(this.state, id);
  }
  fuse(rarity: number): void {
    const r = fuseRelics(this.state, rarity);
    if (r) toast(`Fused into a ${relicName(r)}.`, "good");
  }

  // trials
  startTrial(id: string): boolean {
    return startTrial(this.state, id);
  }
  abandonTrial(): void {
    abandonTrial(this.state);
    this.drainEvents();
  }

  // ---------- saving ----------

  /** Autosave entry point. Never overwrites a save someone edited behind our back. */
  saveNow(): void {
    try {
      if (this.store.isExternallyChanged()) {
        this.reloadFromStorage("Save edited externally, reloaded");
        return;
      }
      // values poked into memory from the console get pulled back before they're sealed in
      enforcePlausible(this.state);
      this.store.write(this.state, clock.now());
    } catch (e) {
      // autosave retries every few seconds; say so once a minute, not every time
      if (clock.now() - this.saveWarnedAt > 60_000) {
        this.saveWarnedAt = clock.now();
        toast(`Couldn't save, so progress since the last save isn't kept yet. The browser's storage may be full. (${e instanceof Error ? e.message : e})`, "bad", undefined, 8000);
      }
    }
  }
  private saveWarnedAt = 0;

  reloadFromStorage(message = "Save reloaded from storage"): void {
    const prev = this.state;
    const out = this.store.loadExternal(clock.now(), prev);
    if (out.source === "kept") {
      for (const n of out.notices) toast(n, "warn", undefined, 8000);
      if (this.store.read(SAVE_KEY) === null) this.store.write(prev, clock.now());
      return;
    }
    this.checkCheating(prev, out.state);
    this.replaceState(out.state);
    this.reportLoad(out, message);
  }

  restoreBackup(): void {
    try {
      const p = this.store.restoreBackup(clock.now());
      if (!p) {
        toast("There's no backup yet.", "warn");
        return;
      }
      this.replaceState(p.state);
      this.reportLoad({ ...p, source: "backup" }, "Backup restored");
    } catch (e) {
      toast(`Backup is unreadable: ${e instanceof Error ? e.message : e}`, "bad");
    }
  }

  /** The save, sealed, for copying to another device. */
  exportText(): string {
    return sealState(this.state, clock.now());
  }

  importText(input: string, message = "Save imported"): string | null {
    try {
      const now = clock.now();
      const text = decodeImport(input);
      const p = parseSaveText(this.store.open(text, now), now, this.state);
      this.store.writeText(text, now);
      this.checkCheating(this.state, p.state);
      this.replaceState(p.state);
      this.reportLoad({ ...p, source: "save" }, message);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : String(e);
    }
  }

  hardReset(): void {
    const fresh = newGame(clock.now());
    this.store.writeText(sealState(fresh, clock.now()), clock.now());
    this.replaceState(fresh);
    toast("New game started. Your old save is in the backup slot.", "info", { label: "Undo", run: () => this.restoreBackup() }, 10000);
  }

  private reportLoad(out: LoadOutcome | (LoadOutcome & { source: string }), message: string): void {
    for (const n of out.notices) toast(n, out.source === "backup" ? "warn" : "info", undefined, 9000);
    if (out.issues.length) {
      toast(`${message}, with ${out.issues.length} value${out.issues.length > 1 ? "s" : ""} fixed.`, "warn", {
        label: "Details",
        run: () => showIssues(out.issues),
      }, 9000);
    } else if (out.source === "save" && message !== "Save loaded") {
      toast(message, "good");
    }
  }

  /** Big jumps between saves earn a joke achievement. Nothing is blocked. */
  private checkCheating(prev: GameState, next: GameState): void {
    if (ACHIEVEMENT_CHEATER in next.achievements) return;
    const goldJump = next.gold.gt(1e5) && next.gold.gt(prev.gold.mul(1000));
    const levelJump = Object.keys(next.skills).some((k) => next.skills[k].level - (prev.skills[k]?.level ?? 1) >= 15);
    const emberJump = next.prestige.embersEarned.gt(100) && next.prestige.embersEarned.gt(prev.prestige.embersEarned.mul(100));
    if (goldJump || levelJump || emberJump) {
      next.achievements[ACHIEVEMENT_CHEATER] = clock.now();
      const a = achievementById.get(ACHIEVEMENT_CHEATER);
      toast(`Achievement: ${a?.name}. ${a?.desc}`, "good", undefined, 8000);
    }
  }
}

export function showIssues(issues: SaveIssue[]): void {
  modal(
    "Save fixes",
    h(
      "div",
      {},
      h("p", { class: "muted" }, "These values in the save were invalid and were repaired. Nothing else was changed."),
      h("ul", { class: "issue-list" }, ...issues.map((i) => h("li", {}, h("code", {}, i.path), " ", i.message))),
    ),
  );
}

/** Add one absence onto another for the single away popup. */
function mergeAway(a: OfflineSummary, b: OfflineSummary): OfflineSummary {
  const items = { ...a.items };
  for (const [id, q] of Object.entries(b.items)) items[id] = (items[id] ?? D(0)).add(q);
  const xp = { ...a.xp };
  for (const [id, v] of Object.entries(b.xp)) xp[id] = (xp[id] ?? 0) + v;
  const levels = { ...a.levels };
  for (const [id, lv] of Object.entries(b.levels)) levels[id] = { from: levels[id]?.from ?? lv.from, to: lv.to };
  return {
    awaySeconds: a.awaySeconds + b.awaySeconds,
    owedSeconds: a.owedSeconds + b.owedSeconds,
    simulatedSeconds: a.simulatedSeconds + b.simulatedSeconds,
    capHours: b.capHours,
    gold: a.gold.add(b.gold),
    items,
    xp,
    levels,
    kills: a.kills + b.kills,
    relics: a.relics + b.relics,
    trials: [...a.trials, ...b.trials],
  };
}
