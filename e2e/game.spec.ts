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
