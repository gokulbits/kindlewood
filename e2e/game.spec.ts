import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// window.kindlewood is only there in QA builds
type KW = { game: any; scene: any };
const kw = <T>(page: Page, fn: (k: KW) => T) => page.evaluate(`(${fn.toString()})(window.kindlewood)`) as Promise<T>;

async function start(page: Page) {
  await page.goto("/");
  // the ground bake and WebGL setup take a while in headless Edge
  await expect(page.locator("#scene")).toBeVisible({ timeout: 20_000 });
  await page.waitForFunction(() => !!(window as any).kindlewood, null, { timeout: 20_000 });
}

async function closeModals(page: Page) {
  while (await page.locator(".modal-wrap").count()) {
    await page.keyboard.press("Escape");
  }
}

test("a new camp loads with the guide open", async ({ page }) => {
  await start(page);
  await expect(page.locator(".modal")).toContainText("How to play");
  await closeModals(page);
  await expect(page.locator("#gold")).toHaveText(/\d/);
  await expect(page.locator("#daypart")).toHaveText(/Dawn|Daylight|Dusk|Night/);
});

test("every tab opens its panel", async ({ page }) => {
  await start(page);
  await closeModals(page);
  const tabs = page.locator("#tabs .tab:visible");
  const n = await tabs.count();
  expect(n).toBeGreaterThanOrEqual(4);
  for (let i = 0; i < n; i++) {
    await tabs.nth(i).click();
    await expect(tabs.nth(i)).toHaveClass(/\bon\b/);
    await expect(page.locator("#tab-content > *")).toHaveCount(1);
  }
});

test("the Orders and Stock tabs say something before there's anything in them", async ({ page }) => {
  await start(page);
  await closeModals(page);
  await page.getByRole("tab", { name: /^Orders/ }).click();
  await expect(page.locator("#tab-content")).toContainText("Next visitor in about");
  await page.getByRole("tab", { name: /^Stock/ }).click();
  await expect(page.locator("#tab-content")).not.toBeEmpty();
  await expect(page.locator("#tab-content .panel-body")).toContainText(/\w+/);
});

test("tapping the tree gathers logs", async ({ page }) => {
  await start(page);
  await closeModals(page);
  const before = await kw(page, (k) => k.game.state.inventory.pine_log?.toNumber() ?? 0);
  const at = await kw(page, (k) => k.game.stationScreen("forestry"));
  const box = (await page.locator("#scene").boundingBox())!;
  for (let i = 0; i < 5; i++) await page.mouse.click(box.x + at.x, box.y + at.y);
  const after = await kw(page, (k) => k.game.state.inventory.pine_log.toNumber());
  expect(after).toBeGreaterThan(before);
});

test("start fighting picks a zone and wins fights", async ({ page }) => {
  await start(page);
  await closeModals(page);
  await kw(page, (k) => {
    k.game.state.buildings.training_yard = 1;
    k.game.state.focus = "combat";
  });
  await kw(page, (k) => k.game.focusOn("combat"));
  await page.locator('#tabs [data-tab="skills"]').click();
  await page.getByRole("button", { name: "Start fighting" }).click();
  await expect(page.getByRole("button", { name: "Start fighting" })).toBeHidden();
  await expect.poll(() => kw(page, (k) => k.game.state.combat.zone), { timeout: 5000 }).toBeTruthy();
  await expect.poll(() => kw(page, (k) => k.game.state.combat.totalKills), { timeout: 20_000 }).toBeGreaterThan(0);
});

test("a save exports sealed, imports back, and refuses edits", async ({ page }) => {
  await start(page);
  await closeModals(page);
  await kw(page, (k) => {
    k.game.state.gold = k.game.state.gold.add(12345);
  });
  await page.locator("#settings-btn").click();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  const text = await page.locator("textarea.code").first().inputValue();
  expect(text.startsWith("KW1.")).toBe(true);
  const gold = await kw(page, (k) => Math.floor(k.game.state.gold.toNumber()));
  expect(gold).toBeGreaterThanOrEqual(12345);

  // spend it, then bring the save back
  await kw(page, (k) => {
    k.game.state.gold = k.game.state.gold.mul(0);
  });
  const area = page.locator("textarea.code").nth(1);
  await area.fill(text);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await closeModals(page);
  await expect.poll(() => kw(page, (k) => Math.floor(k.game.state.gold.toNumber()))).toBeGreaterThanOrEqual(12345);

  // one changed character and it's refused
  const i = Math.floor(text.length / 2);
  const tampered = text.slice(0, i) + (text[i] === "A" ? "B" : "A") + text.slice(i + 1);
  if (!(await area.isVisible())) await page.locator("#settings-btn").click();
  await area.fill(tampered);
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText(/Import failed/)).toBeVisible();
});

test("a visitor's order can be delivered", async ({ page }) => {
  await start(page);
  await closeModals(page);
  await kw(page, (k) => {
    const s = k.game.state;
    s.orders.refill = 0;
  });
  await expect.poll(() => kw(page, (k) => k.game.state.orders.open.length), { timeout: 5000 }).toBeGreaterThan(0);
  const gold0 = await kw(page, (k) => {
    const o = k.game.state.orders.open[0];
    k.game.state.inventory[o.item] = k.game.state.gold.mul(0).add(o.qty);
    return k.game.state.gold.toNumber();
  });
  await page.locator('#tabs [data-tab="orders"]').click();
  await page.getByRole("button", { name: "Deliver" }).first().click();
  await expect.poll(() => kw(page, (k) => k.game.state.gold.toNumber())).toBeGreaterThan(gold0);
  await expect.poll(() => kw(page, (k) => k.game.state.orders.done)).toBe(1);
});

test("the camp's art comes back after a phone wipes it while asleep", async ({ page }) => {
  test.setTimeout(60_000);
  await start(page);
  await closeModals(page);
  await page.evaluate(() => {
    const w = window as any;
    w.__hidden = true;
    Object.defineProperty(document, "hidden", { configurable: true, get: () => w.__hidden });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (w.__hidden ? "hidden" : "visible") });
    document.dispatchEvent(new Event("visibilitychange"));
    // what the phone did: the atlas canvas came back empty
    const a = w.kindlewood.scene.atlas.canvas as HTMLCanvasElement;
    a.getContext("2d")!.clearRect(0, 0, a.width, a.height);
    const gap = 3600_000;
    const pn = performance.now.bind(performance);
    performance.now = () => pn() + gap;
    const dn = Date.now;
    Date.now = () => dn() + gap;
    w.__hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  // the trees are sculpted again on background threads, so they take a moment
  await expect.poll(() => kw(page, (k) => {
    const at = k.scene.atlas;
    const f = at.frames.get("canopy_pine");
    return at.canvas.getContext("2d").getImageData(f.x + f.w / 2, f.y + f.h / 2, 1, 1).data[3];
  }), { timeout: 20_000 }).toBeGreaterThan(0);
});


// every reason the dog has for a "!", with its tab already open and scrolled somewhere else
for (const [why, tab, at] of [
  ["crew", "trips", "trip-1"],
  ["order", "orders", "order-93"],
  ["pin", "build", "building-sawmill"],
  ["tasks", "goals", "task-2"],
  ["elite", "skills", "hunt"],
  ["crops", "skills", "skill"],
]) {
  test(`the dog points at what it found: ${why}`, async ({ page }) => {
    test.setTimeout(60_000);
    await start(page);
    await closeModals(page);
    await page.evaluate(([why, tab]) => {
      const { game } = (window as any).kindlewood;
      const s = game.state;
      const D = s.gold.constructor;
      for (const b of ["quarry", "dock", "farmstead", "forge", "kitchen", "training_yard", "herb_garden", "brewhouse"]) s.buildings[b] = 1;
      for (const k in s.skills) s.skills[k].level = 80;
      s.dog.name = "Moss";
      s.orders.open = [];
      s.orders.next = 1e6;
      for (const t of s.daily.tasks) t.claimed = true;
      s.daily.chest = true;
      if (why === "crew") s.expeditions.trips = [50, 0].map((left, i) => ({ dest: "old_road", hours: 1, left, seed: i }));
      if (why === "order") {
        s.orders.open = [91, 92, 93].map((id) => ({ id, who: "Odile", why: "", item: id === 93 ? "pine_plank" : "heartwood_plank", qty: 5, left: 5000 }));
        s.inventory.pine_plank = new D(1e6);
      }
      if (why === "pin") {
        s.pins = [{ kind: "building", id: "sawmill" }];
        s.gold = new D(1e12);
        for (const i of ["pine_plank", "oak_plank", "birch_plank", "stone", "copper_bar", "iron_bar"]) s.inventory[i] = new D(1e6);
      }
      if (why === "tasks") Object.assign(s.daily.tasks[2], { claimed: false, target: 0 });
      if (why === "elite") s.hunts.elite = { name: "Old Grist", zone: 1, look: "Barrow Rat", trait: "savage", left: 5000, done: 0 };
      if (why === "crops") s.farm.plots = [{ crop: "wheat", grown: 1 }, { crop: "wheat", grown: 1 }];
      game.focusOn(why === "elite" ? "combat" : why === "crops" ? "farming" : "forestry");
      game.openTab(tab);
    }, [why, tab]);
    await expect.poll(() => kw(page, (k) => k.scene.dogWaits()?.why), { timeout: 30_000 }).toBe(why);
    // somewhere the player dragged the map to, with the dog in view
    const at0 = await page.evaluate(() => {
      const c = (window as any).kindlewood.scene;
      c.camTarget.x = c.cam.x = c.dog.x + 90;
      c.camTarget.y = c.cam.y = c.dog.y + 40;
      const body = document.querySelector("#tab-content")!;
      body.scrollTop = body.scrollHeight;
      return { ...c.camTarget };
    });
    await page.waitForTimeout(300);
    const spot = await kw(page, (k) => {
      const c = k.scene;
      const r = document.getElementById("scene")!.getBoundingClientRect();
      // on the "!" over its head, not on the dog; a visitor has the "!" when it's about an order
      const up = c.dogWaits().why === "order" ? 0 : 24;
      return { x: (c.dog.x - c.cam.x) * c.zoom + c.W / 2 + r.left, y: (c.dog.y - up - c.cam.y) * c.zoom + c.H / 2 + r.top };
    });
    await page.mouse.click(spot.x, spot.y);
    const el = page.locator(`#tab-content [data-at="${at}"]`);
    await expect(page.locator(`#tabs [data-tab="${tab}"]`)).toHaveClass(/\bon\b/);
    await expect(el).toHaveClass(/\blook\b/);
    await expect(el).toBeInViewport({ ratio: 0.9 });
    // the map only flies off when it's to the station the dog means
    if (tab !== "skills") expect(await kw(page, (k) => ({ ...k.scene.camTarget }))).toEqual(at0);
  });
}

// moves the device's clock and nothing else, the way its settings do
const shiftClock = () => {
  const R = Date;
  const w = window as any;
  w.__ahead = Number(sessionStorage.getItem("ahead") ?? w.__startAhead ?? 0);
  class Shifted extends R {
    constructor(...a: any[]) {
      if (a.length) super(...(a as [any]));
      else super(R.now() + w.__ahead);
    }
    static now() {
      return R.now() + w.__ahead;
    }
  }
  w.__real = () => R.now();
  w.Date = Shifted;
};
const HOUR = 3_600_000;
/** How far the camp's clock is from the real time, in seconds. */
const off = (page: Page) => page.evaluate(() => Math.abs((window as any).kindlewood.clock.now() - (window as any).__real()) / 1000);

test("the time of day comes from the internet, not the device's clock", async ({ page }) => {
  await page.addInitScript((h) => ((window as any).__startAhead = h), 9 * HOUR);
  await page.addInitScript(shiftClock);
  await start(page);
  await closeModals(page);
  expect(await kw(page, (k: any) => k.clock.trusted)).toBe(true);
  expect(await off(page)).toBeLessThan(3);
  const hour = await page.evaluate(() => new Date((window as any).__real()).getHours());
  const part = hour >= 5 && hour < 8 ? "Dawn" : hour >= 8 && hour < 18 ? "Daylight" : hour >= 18 && hour < 21 ? "Dusk" : "Night";
  await expect(page.locator("#daypart")).toHaveText(part);
  // and moving it during play changes nothing either
  const before = await kw(page, (k) => k.game.state.stats.offlineSeconds);
  await page.evaluate((h) => ((window as any).__ahead = h), 20 * HOUR);
  await page.waitForTimeout(1500);
  expect(await off(page)).toBeLessThan(3);
  expect(await kw(page, (k) => k.game.state.stats.offlineSeconds)).toBe(before);
  await expect(page.locator(".modal-wrap")).toHaveCount(0);
});

test("with no connection it goes by the device, and a moved clock is paid back later", async ({ page }) => {
  await page.addInitScript(shiftClock);
  let online = false;
  await page.route("**/?clock", (r) => (online ? r.continue() : r.abort()));
  await start(page);
  await closeModals(page);
  expect(await kw(page, (k: any) => k.clock.trusted)).toBe(false);
  await page.evaluate((h) => ((window as any).__ahead = h), 5 * HOUR);
  await expect(page.locator(".modal-wrap")).toContainText("While you were away");
  await closeModals(page);
  online = true;
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => kw(page, (k: any) => k.clock.trusted)).toBe(true);
  expect(await off(page)).toBeLessThan(3);
  await expect.poll(() => kw(page, (k) => Math.round(k.game.state.stats.clockDebt / 3600))).toBe(5);
});
