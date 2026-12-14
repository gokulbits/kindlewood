import { h, setDisabled, setText } from "./dom";
import { KeyedPanel } from "./panels";
import { modal } from "./modal";
import { rarities, relicConfig, relicKindById } from "../engine/content";
import type { Relic } from "../engine/state";
import {
  bagSize,
  describeStat,
  equippedRelics,
  fuseCandidates,
  isEquipped,
  relicName,
  relicScore,
  relicSlots,
  salvageValue,
  upgradeCost,
} from "../engine/relics";

const C = relicConfig;

interface RowRefs {
  r: Relic;
  up?: HTMLButtonElement;
  eq?: HTMLButtonElement;
}

export class RelicsPanel extends KeyedPanel {
  private dustEl = h("b", { class: "relic-dust" });
  private slotsEl = h("span", { class: "muted small" });
  private rows: RowRefs[] = [];
  private fuseBtns: { rarity: number; btn: HTMLButtonElement; have: HTMLElement }[] = [];

  protected structureKey(): string {
    const s = this.game.state;
    const eq = s.relics.equipped.join(".");
    return `${relicSlots(s)}|${eq}|` + s.relics.owned.map((r) => `${r.id}:${r.level}:${r.kept ? 1 : 0}`).join(",");
  }

  protected build(): void {
    const s = this.game.state;
    this.rows = [];
    this.fuseBtns = [];

    this.el.append(
      h(
        "section",
        { class: "card" },
        h("div", { class: "card-head" }, h("h3", {}, "Relics"), h("span", { class: "badge" }, `${s.relics.owned.length}/${bagSize(s)}`)),
        h("p", { class: "small muted" }, "Rare finds from the wilds. Equipped relics add their stats to everything they name. They stay with you when you rekindle."),
        h("div", { class: "row-between small" }, h("span", {}, "Relic dust: ", this.dustEl), this.slotsEl),
      ),
    );

    const equipped = equippedRelics(s);
    const eqCard = h("section", { class: "card" }, h("div", { class: "card-head" }, h("h3", {}, "Equipped"), h("span", { class: "badge" }, `${equipped.length}/${relicSlots(s)}`)));
    if (!equipped.length) eqCard.append(h("p", { class: "small muted" }, "Nothing equipped. Pick a relic below."));
    for (const r of equipped) eqCard.append(this.relicRow(r));
    this.el.append(eqCard);

    const fuseCard = h(
      "section",
      { class: "card" },
      h("h3", {}, "Fuse"),
      h("p", { class: "small muted" }, `${C.fuseCount} loose relics of one rarity become one of the next, at the best tier of the ${C.fuseCount}. Kept and equipped relics are never used.`),
    );
    for (let i = 0; i < rarities.length - 1; i++) {
      const have = h("span", { class: "muted small" });
      const btn = h("button", { class: "btn btn-small", onclick: () => { this.game.fuse(i); this.update(); } }, "Fuse") as HTMLButtonElement;
      fuseCard.append(
        h(
          "div",
          { class: "fuse-row" },
          h("span", {}, h("i", { class: "dot", style: `background:${rarities[i].color}` }), ` ${C.fuseCount} ${rarities[i].name} → 1 `, h("span", { style: `color:${rarities[i + 1].color}` }, rarities[i + 1].name)),
          have,
          btn,
        ),
      );
      this.fuseBtns.push({ rarity: i, btn, have });
    }
    this.el.append(fuseCard);

    const loose = s.relics.owned.filter((r) => !isEquipped(s, r.id)).sort((a, b) => relicScore(b) - relicScore(a));
    const bag = h("section", { class: "card" }, h("div", { class: "card-head" }, h("h3", {}, "Bag"), h("span", { class: "badge" }, String(loose.length))));
    if (!loose.length) bag.append(h("p", { class: "small muted" }, "Empty. Relics drop from fights; deeper zones drop them more often and roll stronger stats."));
    for (const r of loose) bag.append(this.relicRow(r));
    this.el.append(bag);
  }

  private relicRow(r: Relic): HTMLElement {
    const s = this.game.state;
    const rar = rarities[r.rarity];
    const kind = relicKindById.get(r.kind);
    const on = isEquipped(s, r.id);
    const refs: RowRefs = { r };
    const actions = h("div", { class: "btn-row" });

    refs.eq = h("button", { class: `btn btn-small ${on ? "" : "btn-primary"}`, onclick: () => { this.game.equipRelic(r.id); this.update(); } }, on ? "Unequip" : "Equip") as HTMLButtonElement;
    actions.append(refs.eq);
    if (r.level < C.maxLevel) {
      refs.up = h("button", { class: "btn btn-small", onclick: () => { this.game.upgradeRelic(r.id); this.update(); } }, `Upgrade · ${upgradeCost(r)} dust`) as HTMLButtonElement;
      actions.append(refs.up);
    }
    actions.append(h("button", { class: `btn btn-small ${r.kept ? "kept" : ""}`, title: "Kept relics are never fused or salvaged", onclick: () => { this.game.keepRelic(r.id); this.update(); } }, r.kept ? "★ Kept" : "☆ Keep"));
    if (!r.kept && !on)
      actions.append(
        h("button", {
          class: "btn btn-small btn-danger",
          onclick: () =>
            modal("Salvage relic?", `${relicName(r)} turns into ${salvageValue(r)} relic dust. This can't be undone.`, [
              { label: "Keep it" },
              { label: "Salvage", kind: "danger", run: () => { this.game.salvageRelic(r.id); this.update(); } },
            ]),
        }, `Salvage +${salvageValue(r)}`),
      );

    this.rows.push(refs);
    return h(
      "div",
      { class: `relic ${on ? "on" : ""}`, style: `--rc:${rar.color};--kc:${kind?.color ?? rar.color}` },
      h("div", { class: "relic-head" }, h("i", { class: "relic-gem" }), h("b", { class: "relic-name" }, relicName(r)), h("span", { class: "muted small" }, `Tier ${r.tier}${r.level ? ` · +${r.level}` : ""}`)),
      h("ul", { class: "relic-stats" }, ...r.stats.map((x) => h("li", {}, describeStat(r, x)))),
      actions,
    );
  }

  protected refresh(): void {
    const s = this.game.state;
    setText(this.dustEl, String(Math.floor(s.relics.dust)));
    const have = Object.keys(s.achievements).length;
    const next = (Math.floor(have / C.achievementsPerSlot) + 1) * C.achievementsPerSlot;
    setText(this.slotsEl, `Next slot at ${next} achievements (${have} now)`);
    for (const row of this.rows) if (row.up) setDisabled(row.up, s.relics.dust < upgradeCost(row.r));
    for (const f of this.fuseBtns) {
      const n = fuseCandidates(s, f.rarity).length;
      setText(f.have, `${n} loose`);
      setDisabled(f.btn, n < C.fuseCount);
    }
  }
}
