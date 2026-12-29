import { clock } from "../clock";
import { h, setDisabled, setText, toggleClass } from "./dom";
import { KeyedPanel } from "./panels";
import { fmt, fmtInt, fmtTime } from "../engine/num";
import { itemById, skillById } from "../engine/content";
import { canDeliver, declineOrder, deliverOrder, orderReward, ORDERS } from "../engine/orders";
import type { Order } from "../engine/orders";
import { CommissionsSection } from "./late";
import { NeighboursSection, tellStory } from "./regulars";
import { aside, regularNamed, untold } from "../engine/regulars";

interface Row {
  o: Order;
  have: HTMLElement;
  fill: HTMLElement;
  pays: HTMLElement;
  left: HTMLElement;
  btn: HTMLButtonElement;
}

export class OrdersPanel extends KeyedPanel {
  private rows: Row[] = [];
  private next = h("p", { class: "small muted" });
  private commissions = new CommissionsSection(this.game);
  private neighbours = new NeighboursSection(this.game);

  protected structureKey(): string {
    const s = this.game.state;
    return `${s.orders.open.map((o) => o.id).join(",")}|${untold(s).map((r) => r.id).join(",")}`;
  }

  protected build(): void {
    const s = this.game.state;
    this.rows = [];
    this.el.append(
      h(
        "p",
        { class: "small" },
        `Visitors come by asking for things your camp makes. They pay ${ORDERS.priceMult}× the market price and give XP to whoever makes it. The more your helpers can make, the more they ask for. Auto-sell holds back what they need, and auto crafting works toward it.`,
      ),
    );
    const news = untold(s);
    for (const o of s.orders.open) {
      const teller = news.find((r) => r === regularNamed(o.who));
      const says = aside(s, o.who, o.id, clock.date().getHours());
      const item = itemById.get(o.item);
      const have = h("span", { class: "muted small" });
      const fill = h("div", { class: "xpbar-fill" });
      const pays = h("p", { class: "small" });
      const left = h("span", { class: "muted small" });
      const btn = h("button", { class: "btn btn-primary", onclick: () => this.deliver(o.id) }, "Deliver") as HTMLButtonElement;
      const no = h("button", { class: "btn btn-small", onclick: () => { declineOrder(this.game.state, o.id); this.update(); } }, "Turn away");
      this.el.append(
        h(
          "section",
          { class: "card order", "data-at": `order-${o.id}` },
          h("div", { class: "card-head" }, h("h3", {}, o.who), left),
          h("p", { class: "small" }, `Wants ${fmtInt(o.qty, s.settings.notation)} ${item?.name ?? o.item} ${o.why}.`),
          says ? h("p", { class: "small muted says" }, `"${says}"`) : null,
          h("div", { class: "xpbar" }, fill),
          pays,
          h("div", { class: "row-between" }, have, h("span", { class: "chips" }, teller ? h("button", { class: "btn btn-small", onclick: () => { tellStory(this.game, teller.id); this.update(); } }, "Read") : null, no, btn)),
        ),
      );
      this.rows.push({ o, have, fill, pays, left, btn });
    }
    this.el.append(this.next, this.neighbours.el, this.commissions.el);
  }

  protected refresh(): void {
    const s = this.game.state;
    const n = s.settings.notation;
    this.commissions.update();
    this.neighbours.update();
    for (const r of this.rows) {
      const got = s.inventory[r.o.item]?.toNumber() ?? 0;
      const frac = Math.min(1, got / r.o.qty);
      setText(r.have, `You have ${fmtInt(Math.floor(got), n)} of ${fmtInt(r.o.qty, n)}`);
      r.fill.style.width = `${frac * 100}%`;
      toggleClass(r.fill, "done", frac >= 1);
      const rw = orderReward(s, r.o);
      setText(r.pays, `Pays ${fmt(rw.gold, n)} gold${rw.skill && rw.xp > 0 ? ` and ${fmt(rw.xp, n)} ${skillById.get(rw.skill)?.name} XP` : ""}.`);
      setText(r.left, `leaves in ${fmtTime(r.o.left)}`);
      setDisabled(r.btn, !canDeliver(s, r.o));
    }
    const o = s.orders;
    setText(
      this.next,
      o.open.length >= ORDERS.maxOpen ? "The board is full. Deliver or turn someone away to make room." : `Next visitor in about ${fmtTime(Math.max(1, o.refill))}.`,
    );
  }

  private deliver(id: number): void {
    deliverOrder(this.game.state, id);
    this.game.drainEvents();
    this.update();
  }
}
