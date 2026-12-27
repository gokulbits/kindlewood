// Late-game sections that sit inside the existing tabs: the elite hunt (Combat), great works
// (Build), and commissions with the seal shop (Orders). Each rebuilds itself only when its shape
// changes and patches text the rest of the time, like the panels do.
import { h, setDisabled, setText, toggleClass } from "./dom";
import type { Game } from "../game";
import { fmt, fmtInt, fmtTime } from "../engine/num";
import { handmadeZoneCount, itemById, items, skillById, zoneAt } from "../engine/content";
import { setProgress } from "../engine/collections";
import { describeEffects, useItem } from "../engine/buffs";
import { computeMods, xpMult } from "../engine/modifiers";
import { COMBAT } from "../engine/combat";
import { HUNTS, countered, eliteFoe, eliteGold, huntOdds, huntsOpen, startHunt, stopHunt, traitById } from "../engine/hunts";
import { WORKS, canRaise, contribute, raiseStage, workDone, workGold, workLoad, workStage } from "../engine/works";
import {
  COMMISSIONS,
  SEAL_SHOP,
  buySeal,
  canFulfil,
  commissionGold,
  commissionsOpen,
  declineCommission,
  fulfil,
  sealCost,
  sealLevel,
} from "../engine/commissions";
import { toast } from "./toast";

const itemName = (id: string) => itemById.get(id)?.name ?? id;

abstract class Section {
  el = h("div", { class: "late-section" });
  private key: string | null = null;
  constructor(protected game: Game) {}
  protected abstract structureKey(): string;
  protected abstract build(): void;
  protected abstract refresh(): void;
  update(): void {
    const k = this.structureKey();
    if (k !== this.key) {
      this.key = k;
      this.el.replaceChildren();
      this.build();
    }
    this.refresh();
  }
}

// ---------------- collections ----------------

const TIER_LABEL: Record<string, string> = { rare: "Rare", epic: "Epic", legendary: "Legendary" };

/** One card per zone set; the names of finds not made yet stay hidden. */
export class CollectionSection extends Section {
  protected structureKey(): string {
    return `${this.game.state.found.length}`;
  }

  protected build(): void {
    const s = this.game.state;
    if (!s.found.length) return;
    const sets = setProgress(s);
    const done = sets.filter((p) => p.done).length;
    const rows = sets.map((p) => {
      const name = p.zone.index >= handmadeZoneCount ? "The Deepwild" : p.zone.name;
      return h(
        "li",
        { class: `set ${p.done ? "done" : ""}` },
        h("div", { class: "set-head" }, h("b", {}, p.zone.set!.name), h("span", { class: "muted" }, ` · ${name}`)),
        h(
          "div",
          { class: "set-items" },
          ...p.items.map((x) =>
            h("span", { class: `set-item tier-${x.tier} ${x.found ? "got" : ""}`, title: TIER_LABEL[x.tier] ?? x.tier }, x.found ? itemName(x.item) : `${TIER_LABEL[x.tier] ?? ""} ?`),
          ),
        ),
        h("div", { class: `small ${p.done ? "ok" : "muted"}` }, `${p.done ? "Done: " : "Set bonus: "}${describeEffects(p.zone.set!.effects)}`),
      );
    });
    this.el.append(
      h(
        "details",
        { class: "card collections" },
        h("summary", { class: "card-head" }, h("h3", {}, "Collections"), h("span", { class: "badge" }, `${done}/${sets.length} sets`)),
        h("p", { class: "small muted" }, "Find a zone's rare, epic and legendary drop to finish its set. Set bonuses last through every rekindle and replant, and finishing them all adds +25% to everything."),
        h("ul", { class: "sets" }, ...rows),
      ),
    );
  }

  protected refresh(): void {}
}

// ---------------- elite hunts ----------------

export class HuntSection extends Section {
  private r: {
    status?: HTMLElement;
    trait?: HTMLElement;
    odds?: HTMLElement;
    bar?: HTMLElement;
    hp?: HTMLElement;
    left?: HTMLElement;
    btn?: HTMLButtonElement;
    boosts?: HTMLElement;
    next?: HTMLElement;
    trophies?: HTMLElement;
  } = {};

  protected structureKey(): string {
    const s = this.game.state;
    const e = s.hunts.elite;
    return `${huntsOpen(s)}|${e?.name ?? ""}|${s.hunts.hunting}|${(s.skills[COMBAT]?.level ?? 1) >= 45}`;
  }

  protected build(): void {
    const s = this.game.state;
    this.r = {};
    if (!huntsOpen(s)) {
      if ((s.skills[COMBAT]?.level ?? 1) >= 45)
        this.el.append(h("p", { class: "small muted late-tease" }, `Elite hunts open at Combat ${HUNTS.needLevel}: named beasts that turn up now and then, guarding trophies for the great works.`));
      return;
    }
    const trophies = h("span", { class: "badge" });
    this.r.trophies = trophies;
    const e = s.hunts.elite;
    if (!e) {
      const next = h("p", { class: "small muted" });
      this.r.next = next;
      this.el.append(h("section", { class: "card hunt" }, h("div", { class: "card-head" }, h("h3", {}, "Elite hunt"), trophies), next));
      return;
    }
    const t = traitById.get(e.trait)!;
    const status = h("p", { class: "small" });
    const trait = h("p", { class: "small" });
    const odds = h("p", { class: "small" });
    const bar = h("div", { class: "xpbar-fill elite-fill" });
    const hp = h("div", { class: "xpbar-fill hp-fill" });
    const left = h("span", { class: "muted small" });
    const btn = h("button", { class: "btn btn-primary", onclick: () => this.toggle() }, s.hunts.hunting ? "Call back" : "Hunt it") as HTMLButtonElement;
    const boosts = h("div", { class: "chips hunt-boosts" });
    Object.assign(this.r, { status, trait, odds, bar, hp, left, btn, boosts });
    const zone = zoneAt(e.zone);
    this.el.append(
      h(
        "section",
        { class: "card hunt" },
        h("div", { class: "card-head" }, h("h3", { class: "elite-name" }, e.name), trophies),
        h("p", { class: "small muted" }, `An elite ${e.look} out of ${zone?.name ?? "the wilds"}, far tougher than the rest.`),
        trait,
        h("p", { class: "small muted" }, `${t.name} is beaten by ${t.counterName}. Eat or drink one before the fight:`),
        boosts,
        h("div", { class: "hunt-bars" }, h("span", { class: "small muted" }, "Its HP"), h("div", { class: "xpbar" }, bar), h("span", { class: "small muted" }, "Your fighter"), h("div", { class: "xpbar" }, hp)),
        odds,
        status,
        h("div", { class: "row-between" }, left, btn),
      ),
    );
  }

  protected refresh(): void {
    const s = this.game.state;
    const n = s.settings.notation;
    const r = this.r;
    if (r.trophies) setText(r.trophies, `${s.hunts.trophies} troph${s.hunts.trophies === 1 ? "y" : "ies"}`);
    if (r.next) setText(r.next, `No elite is about. The next one turns up in about ${fmtTime(s.hunts.next)}, and stays for ${fmtTime(HUNTS.stays)}. You've slain ${s.hunts.slain}.`);
    const e = s.hunts.elite;
    if (!e || !r.btn) return;
    const m = computeMods(s);
    const t = traitById.get(e.trait)!;
    const ready = countered(s, e);
    setText(r.trait!, ready ? `${t.name}: kept in check by your boost.` : `${t.name}: ${t.desc}`);
    toggleClass(r.trait!, "warn", !ready);
    toggleClass(r.trait!, "ok", ready);
    const o = huntOdds(s, e, m);
    const foe = eliteFoe(e);
    setText(
      r.odds!,
      `About ${fmtTime(o.killTime)} to bring down. ${o.bleed > 0 ? (o.ready ? `Your food should see you through (${fmt(o.food, n)} HP of healing).` : `You'd last about ${fmtTime(o.lasts)}: ${o.eats * o.killTime > o.food ? "bring more food" : "there's only time to snatch bites, so bring a boost or better gear"}. Its wounds stay if you're beaten back.`) : "It can't hurt you faster than you heal."} Reward: a trophy, a relic, ${fmt(eliteGold(s, e, m), n)} gold and ${fmt(foe.xp * xpMult(m, COMBAT), n)} Combat XP.`,
    );
    toggleClass(r.odds!, "warn", !o.ready);
    r.bar!.style.width = `${((1 - e.done) * 100).toFixed(1)}%`;
    r.hp!.style.width = `${(s.hunts.hp * 100).toFixed(1)}%`;
    setText(r.left!, `moves on in ${fmtTime(e.left)}`);
    const resting = s.combat.rest > 0 && !s.hunts.hunting;
    setText(r.status!, s.hunts.hunting ? "Your fighter is on the hunt. The zone waits until they're back." : resting ? `Your fighter is resting for ${fmtTime(s.combat.rest)}.` : "");
    setText(r.btn, s.hunts.hunting ? "Call back" : "Hunt it");
    setDisabled(r.btn, resting);
    // meals and potions on hand that get around the trait
    const fix = items.filter((it) => it.buff?.effects.some((x) => x.type === t.counter) && s.inventory[it.id]?.gte(1));
    const key = fix.map((it) => `${it.id}:${Math.floor(s.inventory[it.id].toNumber())}`).join(",");
    if (r.boosts!.dataset.key !== key) {
      r.boosts!.dataset.key = key;
      r.boosts!.replaceChildren(
        ...(fix.length
          ? fix.map((it) =>
              h("button", { class: "btn btn-small", onclick: () => { const err = useItem(s, it.id); if (err) toast(err, "warn"); this.update(); } }, `${it.name} ×${fmtInt(s.inventory[it.id].floor(), n)}`),
            )
          : [h("span", { class: "small muted" }, `None on hand. ${counterSources(t.counter)}`)]),
      );
    }
  }

  private toggle(): void {
    const s = this.game.state;
    if (s.hunts.hunting) stopHunt(s);
    else {
      const err = startHunt(s);
      if (err) toast(err, "warn");
      else this.game.focusOn(COMBAT);
    }
    this.update();
  }
}

/** "Cook Pike Skewers or brew Ember Brew." for a boost type. */
function counterSources(type: string): string {
  const names = items.filter((it) => it.buff?.effects.some((x) => x.type === type)).map((it) => it.name);
  return names.length ? `Make ${names.join(" or ")}.` : "";
}

// ---------------- great works ----------------

export class WorksSection extends Section {
  private rows: { id: string; lines: HTMLElement; cost: HTMLElement; give: HTMLButtonElement; raise: HTMLButtonElement }[] = [];
  private trophies = h("span", { class: "badge" });

  protected structureKey(): string {
    const s = this.game.state;
    const anyNear = WORKS.some((w) => (s.skills[w.skill]?.level ?? 1) >= 45);
    return `${anyNear}|${WORKS.map((w) => s.works[w.id]?.stage ?? -1).join(",")}`;
  }

  protected build(): void {
    const s = this.game.state;
    this.rows = [];
    const open = WORKS.filter((w) => s.works[w.id]);
    const near = WORKS.some((w) => (s.skills[w.skill]?.level ?? 1) >= 45);
    if (!open.length && !near) return;
    this.el.append(
      h("div", { class: "late-head" }, h("h3", { class: "inked" }, "Great works"), this.trophies),
      h("p", { class: "small muted" }, "Landmarks raised a stage at a time. Hand over goods by the cartload whenever you have them. The stronger your embers and heartseeds make the camp, the more a stage asks for, but the share you've handed over always counts. Finished stages stay through rekindling and replanting. Each stage also needs elite trophies from the hunt."),
    );
    for (const w of WORKS) {
      const p = s.works[w.id];
      if (!p) {
        this.el.append(h("p", { class: "small muted late-tease" }, `${w.name}: opens at ${skillById.get(w.skill)?.name} ${w.level}.`));
        continue;
      }
      const done = workDone(w, p);
      const st = workStage(w, p);
      const steps = h(
        "ol",
        { class: "work-steps small" },
        ...w.stages.map((x, i) => h("li", { class: i < p.stage ? "done" : i === p.stage ? "now" : "" }, h("b", {}, x.name), ` · ${x.gives}`)),
      );
      const lines = h("div", { class: "work-lines" });
      const cost = h("p", { class: "small" });
      const give = h("button", { class: "btn btn-small", onclick: () => this.give(w.id) }, "Hand over goods") as HTMLButtonElement;
      const raise = h("button", { class: "btn btn-primary", onclick: () => this.raise(w.id) }, st ? `Raise: ${st.name}` : "Finished") as HTMLButtonElement;
      this.el.append(
        h(
          "section",
          { class: `card work ${done ? "finished" : ""}` },
          h("div", { class: "card-head" }, h("h3", {}, w.name), h("span", { class: "badge" }, done ? "Finished" : `Stage ${p.stage + 1}/${w.stages.length}`)),
          h("p", { class: "small" }, w.desc),
          steps,
          done ? null : lines,
          done ? null : cost,
          done ? null : h("div", { class: "row-between" }, give, raise),
        ),
      );
      this.rows.push({ id: w.id, lines, cost, give, raise });
    }
  }

  protected refresh(): void {
    const s = this.game.state;
    const n = s.settings.notation;
    const m = computeMods(s);
    setText(this.trophies, `${s.hunts.trophies} troph${s.hunts.trophies === 1 ? "y" : "ies"} on hand`);
    for (const r of this.rows) {
      const w = WORKS.find((x) => x.id === r.id)!;
      const p = s.works[w.id];
      const st = workStage(w, p);
      if (!p || !st) continue;
      const parts = Object.entries(st.items).map(([id, loads]) => {
        const load = workLoad(m, id);
        return { id, load, need: loads * load, got: (p.given[id] ?? 0) * load, have: Math.floor(s.inventory[id]?.toNumber() ?? 0) };
      });
      const key = parts.map((x) => `${x.got}/${x.need}/${Math.min(x.have, x.need - x.got)}`).join(";") + n;
      if (r.lines.dataset.key !== key) {
        r.lines.dataset.key = key;
        r.lines.replaceChildren(
          ...parts.map((x) =>
            h(
              "div",
              { class: "work-line" },
              h("div", { class: "row-between small" }, h("span", {}, itemName(x.id)), h("span", { class: x.got >= x.need ? "ok" : "muted" }, `${fmtInt(x.got, n)} / ${fmtInt(x.need, n)}${x.got < x.need && x.have > 0 ? ` (+${fmtInt(Math.min(x.have, x.need - x.got), n)} on hand)` : ""}`)),
              h("div", { class: "xpbar thin" }, h("div", { class: `xpbar-fill ${x.got >= x.need ? "done" : ""}`, style: `width:${Math.min(100, (x.got / x.need) * 100).toFixed(1)}%` })),
            ),
          ),
        );
      }
      setText(r.cost, `Then ${fmt(workGold(m, st), n)} gold and ${st.trophies} elite troph${st.trophies === 1 ? "y" : "ies"} to raise it.`);
      toggleClass(r.cost, "warn", s.gold.lt(workGold(m, st)) || s.hunts.trophies < st.trophies);
      const canGive = parts.some((x) => x.got < x.need && x.have >= x.load);
      setDisabled(r.give, !canGive);
      r.give.title = canGive ? "" : `Goods go by the cartload: ${parts.filter((x) => x.got < x.need).map((x) => `${fmtInt(x.load, n)} ${itemName(x.id)}`).join(", ")}.`;
      setDisabled(r.raise, !!canRaise(s, w.id));
      r.raise.title = canRaise(s, w.id) ?? "";
    }
  }

  private give(id: string): void {
    const n = contribute(this.game.state, id);
    if (n > 0) toast(`Handed over ${fmtInt(n, this.game.state.settings.notation)} goods.`, "good", undefined, 2500);
    this.update();
  }

  private raise(id: string): void {
    const err = canRaise(this.game.state, id);
    if (err) return toast(err, "warn");
    raiseStage(this.game.state, id);
    this.game.drainEvents();
    this.update();
  }
}

// ---------------- commissions and the seal shop ----------------

export class CommissionsSection extends Section {
  private rows: { id: number; lines: HTMLElement; pays: HTMLElement; left: HTMLElement; btn: HTMLButtonElement }[] = [];
  private shop: { id: string; level: HTMLElement; btn: HTMLButtonElement }[] = [];
  private seals = h("span", { class: "badge" });
  private next = h("p", { class: "small muted" });

  protected structureKey(): string {
    const s = this.game.state;
    const near = ["joinery", "smithing", "cooking", "brewing"].some((k) => (s.skills[k]?.level ?? 1) >= 45);
    return `${near}|${commissionsOpen(s)}|${s.commissions.open.map((c) => c.id).join(",")}|${s.commissions.seals > 0 || Object.keys(s.commissions.bought).length > 0}`;
  }

  protected build(): void {
    const s = this.game.state;
    this.rows = [];
    this.shop = [];
    const open = commissionsOpen(s);
    const near = ["joinery", "smithing", "cooking", "brewing"].some((k) => (s.skills[k]?.level ?? 1) >= 45);
    const hasSeals = s.commissions.seals > 0 || Object.keys(s.commissions.bought).length > 0;
    if (!open && !s.commissions.open.length && !hasSeals) {
      if (near) this.el.append(h("p", { class: "small muted late-tease" }, `Master commissions open at ${COMMISSIONS.needLevel} in a crafting skill: big contracts from patrons that pay in seals.`));
      return;
    }
    this.el.append(
      h("div", { class: "late-head" }, h("h3", { class: "inked" }, "Master commissions"), this.seals),
      h("p", { class: "small muted" }, `Patrons want several of your best goods at once and give a day to deliver. They pay seals, which you keep through rekindling and replanting, plus ${COMMISSIONS.priceMult}× the market price.`),
    );
    for (const c of s.commissions.open) {
      const lines = h("div", { class: "work-lines" });
      const pays = h("p", { class: "small" });
      const left = h("span", { class: "muted small" });
      const btn = h("button", { class: "btn btn-primary", onclick: () => this.deliver(c.id) }, "Deliver") as HTMLButtonElement;
      const no = h("button", { class: "btn btn-small", onclick: () => { declineCommission(s, c.id); this.update(); } }, "Decline");
      this.el.append(
        h(
          "section",
          { class: "card commission" },
          h("div", { class: "card-head" }, h("h3", {}, c.who), left),
          h("p", { class: "small" }, `Wants these ${c.why}:`),
          lines,
          pays,
          h("div", { class: "row-between" }, h("span", {}), h("span", { class: "chips" }, no, btn)),
        ),
      );
      this.rows.push({ id: c.id, lines, pays, left, btn });
    }
    this.el.append(this.next);
    if (!hasSeals && !s.commissions.done) return;
    this.el.append(h("h4", { class: "late-sub" }, "Seal shop"));
    for (const it of SEAL_SHOP) {
      const level = h("span", { class: "muted small" });
      const btn = h("button", { class: "btn btn-small", onclick: () => this.buy(it.id) }, "Buy") as HTMLButtonElement;
      this.el.append(
        h(
          "div",
          { class: "seal-item" },
          h("div", {}, h("b", {}, it.name), " ", level, h("div", { class: "small muted" }, `${it.desc} ${describeEffects(it.effects.map((e) => ({ ...e, skill: e.skill ? skillById.get(e.skill)?.name : undefined })))}${it.cost.length > 1 ? " per grade" : ""}.`)),
          btn,
        ),
      );
      this.shop.push({ id: it.id, level, btn });
    }
  }

  protected refresh(): void {
    const s = this.game.state;
    const n = s.settings.notation;
    setText(this.seals, `${s.commissions.seals} seal${s.commissions.seals === 1 ? "" : "s"}`);
    for (const r of this.rows) {
      const c = s.commissions.open.find((x) => x.id === r.id);
      if (!c) continue;
      const key = c.items.map((x) => Math.min(x.qty, Math.floor(s.inventory[x.item]?.toNumber() ?? 0))).join(",") + n;
      if (r.lines.dataset.key !== key) {
        r.lines.dataset.key = key;
        r.lines.replaceChildren(
          ...c.items.map((x) => {
            const have = Math.min(x.qty, Math.floor(s.inventory[x.item]?.toNumber() ?? 0));
            return h(
              "div",
              { class: "work-line" },
              h("div", { class: "row-between small" }, h("span", {}, itemName(x.item)), h("span", { class: have >= x.qty ? "ok" : "muted" }, `${fmtInt(have, n)} / ${fmtInt(x.qty, n)}`)),
              h("div", { class: "xpbar thin" }, h("div", { class: `xpbar-fill ${have >= x.qty ? "done" : ""}`, style: `width:${((have / x.qty) * 100).toFixed(1)}%` })),
            );
          }),
        );
      }
      setText(r.pays, `Pays ${c.seals} seals and ${fmt(commissionGold(s, c), n)} gold.`);
      setText(r.left, `${fmtTime(c.left)} left`);
      setDisabled(r.btn, !canFulfil(s, c));
    }
    const co = s.commissions;
    setText(
      this.next,
      !commissionsOpen(s) ? "" : co.open.length >= COMMISSIONS.maxOpen ? "No room for more patrons until one is settled." : `Next patron in about ${fmtTime(Math.max(1, co.refill))}.`,
    );
    for (const r of this.shop) {
      const it = SEAL_SHOP.find((x) => x.id === r.id)!;
      const lv = sealLevel(s, it.id);
      const cost = sealCost(s, it);
      setText(r.level, it.cost.length > 1 ? `${lv}/${it.cost.length}` : lv ? "owned" : "");
      setText(r.btn, cost === null ? "Owned" : `${cost} seals`);
      setDisabled(r.btn, cost === null || s.commissions.seals < cost);
    }
  }

  private deliver(id: number): void {
    fulfil(this.game.state, id);
    this.game.drainEvents();
    this.update();
  }

  private buy(id: string): void {
    if (buySeal(this.game.state, id)) toast(`Bought ${SEAL_SHOP.find((x) => x.id === id)?.name}.`, "good", undefined, 2500);
    this.update();
  }
}
