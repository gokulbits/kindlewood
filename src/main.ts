import "./styles.css";
import { TIERS, graphics } from "./render/quality";
import { startCarving } from "./render/atlas";
import { Stage } from "./render/gpu/stage";
import type { Quality } from "./render/quality";
import { clock } from "./clock";
import { Game } from "./game";
import { Scene } from "./render/scene";
import { h, setText } from "./ui/dom";
import { BuildPanel, SkillsPanel, StockPanel, UpgradesPanel } from "./ui/panels";
import type { Panel } from "./ui/panels";
import { SettingsPanel } from "./ui/settings";
import { EmbersPanel } from "./ui/embers";
import { DAYTIME, dayPart } from "./engine/daytime";
import { OrdersPanel } from "./ui/orders";
import { TripsPanel, tripsReady } from "./ui/trips";
import { anyClaimable } from "./engine/daily";
import { expeditionsOpen } from "./engine/expeditions";
import { deliverable } from "./engine/orders";
import { RelicsPanel } from "./ui/relics";
import { GoalsPanel } from "./ui/goals";
import { GrovePanel } from "./ui/grove";
import { groveRevealed } from "./engine/grove";
import { relicsRevealed } from "./engine/relics";
import { trialById } from "./engine/content";
import { trialGoal, trialProgress } from "./engine/trials";
import { fmtTime } from "./engine/num";
import { prestigeRevealed } from "./engine/prestige";
import { Decimal, fmt } from "./engine/num";
import { config } from "./engine/content";
import { SAVE_KEY } from "./save/storage";
import { toast } from "./ui/toast";
import { checkStorage, installed, keepStorage, registerServiceWorker, storageKept } from "./pwa";
import { guideOnFirstVisit, openGuide } from "./ui/guide";

// ask what time it is before opening the save, so time away is counted by the right clock; the
// answer comes while the graphics are setting up. A slow line isn't worth more than two seconds
const timed = Promise.race([clock.sync(), new Promise((r) => setTimeout(r, 2000))]);
const canvas = document.getElementById("scene") as HTMLCanvasElement;
startCarving();
const stage = await Stage.create(canvas);
await timed;
const game = new Game();
const scene = new Scene(canvas, stage);
await scene.ready;
game.attachScene(scene);

const params = new URLSearchParams(location.search);
scene.debug = params.has("debug");

// ---------- panels & tabs ----------

const panels: Record<string, { label: string; panel: Panel }> = {
  skills: { label: "Skills", panel: new SkillsPanel(game, (id) => showTab(id)) },
  upgrades: { label: "Shop", panel: new UpgradesPanel(game) },
  build: { label: "Build", panel: new BuildPanel(game) },
  stock: { label: "Stock", panel: new StockPanel(game) },
  orders: { label: "Orders", panel: new OrdersPanel(game) },
  trips: { label: "Trips", panel: new TripsPanel(game) },
  relics: { label: "Relics", panel: new RelicsPanel(game) },
  goals: { label: "Goals", panel: new GoalsPanel(game) },
  embers: { label: "Embers", panel: new EmbersPanel(game) },
  grove: { label: "Grove", panel: new GrovePanel(game) },
  settings: { label: "Settings", panel: new SettingsPanel(game) },
};
let active = "skills";
const tabBar = document.getElementById("tabs")!;
const content = document.getElementById("tab-content")!;
const panelEl = document.getElementById("panel")!;
// settings lives behind the gear in the top bar, not in the tab row
const gear = document.getElementById("settings-btn")!;
document.getElementById("help-btn")!.addEventListener("click", () => openGuide(game.state));
function showTab(id: string): void {
  active = id;
  for (const b of tabBar.querySelectorAll("button")) b.classList.toggle("on", b.dataset.tab === id);
  gear.classList.toggle("on", id === "settings");
  content.replaceChildren(panels[id].panel.el);
  content.scrollTop = 0;
  panels[id].panel.update();
  tabBar.querySelector<HTMLElement>(`[data-tab="${id}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
for (const [id, { label }] of Object.entries(panels)) {
  if (id === "settings") continue;
  const b = h("button", { class: "tab", onclick: () => pickTab(id), role: "tab" }, label);
  b.dataset.tab = id;
  tabBar.append(b);
}
gear.addEventListener("click", () => pickTab(active === "settings" ? "skills" : "settings"));
// fade the edge of the tab row when some tabs are scrolled out of view
function markTabScroll(): void {
  const more = tabBar.scrollWidth > tabBar.clientWidth + 1;
  tabBar.classList.toggle("scrolls", more);
  tabBar.classList.toggle("at-end", more && tabBar.scrollLeft + tabBar.clientWidth >= tabBar.scrollWidth - 2);
}
tabBar.addEventListener("scroll", markTabScroll, { passive: true });
new ResizeObserver(markTabScroll).observe(tabBar);
new MutationObserver(markTabScroll).observe(tabBar, { attributes: true, subtree: true, attributeFilter: ["hidden"] });
showTab("skills");
game.openTab = (id, at) => {
  // already there: keep the player's place and slide to the card, rather than starting over at the top
  const here = !!at && id === active;
  if (here) panels[id].panel.update();
  else showTab(id);
  setSheet(true);
  if (at) pointAt(at, here);
};

let pointed: { el: HTMLElement; timer: number } | null = null;
/** Bring one card of the open tab into view and light it up for a moment. */
function pointAt(at: string, slide: boolean): void {
  const el = content.querySelector<HTMLElement>(`[data-at="${CSS.escape(at)}"]`);
  if (!el) return;
  const box = content.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  // upper middle of the panel, or its top edge when the card is taller than that leaves room for
  const top = content.scrollTop + r.top - box.top - Math.max(12, Math.min(box.height / 4, (box.height - r.height) / 2));
  content.scrollTo({ top, behavior: slide && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" });
  if (pointed) {
    clearTimeout(pointed.timer);
    pointed.el.classList.remove("look");
    void el.offsetWidth; // so a second tap lights it again from the start
  }
  el.classList.add("look");
  pointed = { el, timer: window.setTimeout(() => el.classList.remove("look"), 2600) };
}
game.onReplace(() => {
  syncEmbersTab();
  syncRelicsTab();
  syncGroveTab();
  const gone =
    (active === "embers" && !prestigeRevealed(game.state)) ||
    (active === "relics" && !relicsRevealed(game.state)) ||
    (active === "grove" && !groveRevealed(game.state));
  if (gone) showTab("skills");
  panels[active].panel.update();
});

// the Embers tab appears once the first ember is within reach
const embersTab = tabBar.querySelector('[data-tab="embers"]') as HTMLElement;
let revealed = prestigeRevealed(game.state);
function syncEmbersTab(): void {
  revealed = prestigeRevealed(game.state);
  embersTab.hidden = !revealed;
}
syncEmbersTab();
function checkReveal(): void {
  if (revealed || !prestigeRevealed(game.state)) return;
  syncEmbersTab();
  embersTab.classList.add("new");
  toast("Your camp has earned its first ember. Open the Embers tab to see what rekindling does.", "good", { label: "Show me", run: () => showTab("embers") }, 12000);
}
embersTab.addEventListener("click", () => embersTab.classList.remove("new"));

// the part of the day, and what it favours
const dayEl = document.getElementById("daypart")!;
const DAY_LABEL = { dawn: "Dawn", day: "Daylight", dusk: "Dusk", night: "Night" };
function syncDay(): void {
  const part = dayPart(clock.date().getHours());
  dayEl.textContent = DAY_LABEL[part];
  dayEl.title = DAYTIME[part].text;
}
syncDay();
setInterval(syncDay, 30_000);
dayEl.addEventListener("click", () => toast(dayEl.title, "good", undefined, 5000));

// the Orders tab shows how many orders are ready to hand over
const ordersTab = tabBar.querySelector('[data-tab="orders"]') as HTMLElement;
let ordersReady = -1;
function syncOrdersTab(): void {
  const n = deliverable(game.state);
  if (n === ordersReady) return;
  ordersReady = n;
  ordersTab.textContent = n > 0 ? `Orders (${n})` : "Orders";
  ordersTab.classList.toggle("new", n > 0);
}
syncOrdersTab();
setInterval(syncOrdersTab, 1000);

// Trips shows crews waiting to be collected, Goals shows claimable tasks
const tripsTab = tabBar.querySelector('[data-tab="trips"]') as HTMLElement;
const goalsTab = tabBar.querySelector('[data-tab="goals"]') as HTMLElement;
let badgeKey = "";
function syncBadges(): void {
  const s = game.state;
  const back = tripsReady(s);
  const tasks = anyClaimable(s);
  const key = `${back}|${tasks}|${expeditionsOpen(s)}`;
  if (key === badgeKey) return;
  badgeKey = key;
  tripsTab.hidden = !expeditionsOpen(s);
  tripsTab.textContent = back > 0 ? `Trips (${back})` : "Trips";
  tripsTab.classList.toggle("new", back > 0);
  goalsTab.textContent = tasks ? "Goals •" : "Goals";
  goalsTab.classList.toggle("new", tasks);
}
syncBadges();
setInterval(syncBadges, 1000);

// the Relics tab appears with the first relic
const relicsTab = tabBar.querySelector('[data-tab="relics"]') as HTMLElement;
let relicsShown = relicsRevealed(game.state);
function syncRelicsTab(): void {
  relicsShown = relicsRevealed(game.state);
  relicsTab.hidden = !relicsShown;
}
syncRelicsTab();
function checkRelicReveal(): void {
  if (relicsShown || !relicsRevealed(game.state)) return;
  syncRelicsTab();
  relicsTab.classList.add("new");
}
relicsTab.addEventListener("click", () => relicsTab.classList.remove("new"));

// the Grove tab appears once a replant is in sight
const groveTab = tabBar.querySelector('[data-tab="grove"]') as HTMLElement;
let groveShown = groveRevealed(game.state);
function syncGroveTab(): void {
  groveShown = groveRevealed(game.state);
  groveTab.hidden = !groveShown;
}
syncGroveTab();
function checkGroveReveal(): void {
  if (groveShown || !groveRevealed(game.state)) return;
  syncGroveTab();
  groveTab.classList.add("new");
  toast("The fire has grown strong enough to seed a new glade. Have a look at the Grove.", "good", { label: "Show me", run: () => showTab("grove") }, 12000);
}
groveTab.addEventListener("click", () => groveTab.classList.remove("new"));

// ---------- HUD ----------

const goldEl = document.getElementById("gold")!;
const rateEl = document.getElementById("gold-rate")!;
let shownGold = new Decimal(game.state.gold);

const embersBox = document.getElementById("embers-box")!;
const embersEl = document.getElementById("embers")!;
const trialBox = document.getElementById("trial-box")!;

function updateTrialChip(): void {
  const run = game.state.trials.active;
  const def = run && trialById.get(run.id);
  trialBox.hidden = !def;
  if (!run || !def) return;
  const goal = trialGoal(def, run.tier);
  const frac = goal.gt(0) ? Math.min(1, Math.max(0, trialProgress(game.state, run).div(goal).toNumber())) : 1;
  setText(trialBox, `${def.name} · ${Math.floor(frac * 100)}% · ${fmtTime(Math.max(0, def.minutes * 60 - run.elapsed))}`);
}
trialBox.addEventListener("click", () => showTab("goals"));

function updateHud(dt: number): void {
  checkReveal();
  checkRelicReveal();
  checkGroveReveal();
  updateTrialChip();
  embersBox.hidden = !revealed;
  if (revealed) setText(embersEl, fmt(game.state.prestige.embers, game.state.settings.notation));
  const g = game.state.gold;
  // ease the counter toward the real value; snap on big jumps
  const diff = g.sub(shownGold);
  if (diff.abs().lt(0.01) || g.eq(0) || diff.abs().gt(g.abs().mul(10))) shownGold = new Decimal(g);
  else shownGold = shownGold.add(diff.mul(Math.min(1, dt * 12)));
  const n = game.state.settings.notation;
  setText(goldEl, fmt(shownGold, n));
  setText(rateEl, game.goldPerSec.gt(0.05) ? `+${fmt(game.goldPerSec, n)}/s` : "");
}

// ---------- input ----------

// Tapping a station acts right away (clicker feel); pressing on empty ground drags the map.
// Two fingers pinch to zoom; the wheel and the +/- buttons zoom too.
let drag: { id: number; x: number; y: number } | null = null;
const touches = new Map<number, { x: number; y: number }>();
let pinch: { dist: number } | null = null;
const local = (e: { clientX: number; clientY: number }) => {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};
const spread = () => {
  const [a, b] = [...touches.values()];
  return { dist: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
};
canvas.addEventListener("pointerdown", (e) => {
  // a script in the page pretending to be a finger
  if (!e.isTrusted) return;
  const p = local(e);
  // every finger that lands on something taps it, so two thumbs tap twice as fast;
  // only fingers on open ground pan and pinch
  if (game.tap(p.x, p.y)) return;
  touches.set(e.pointerId, p);
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {
    // pointer already gone; nothing to capture
  }
  if (touches.size === 2) {
    // second finger: stop dragging and start pinching
    drag = null;
    pinch = { dist: spread().dist };
    return;
  }
  if (touches.size > 2) return;
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
  canvas.style.cursor = "grabbing";
});
canvas.addEventListener("pointermove", (e) => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, local(e));
  if (pinch && touches.size === 2) {
    const sp = spread();
    if (pinch.dist > 0) scene.zoomAt(sp.dist / pinch.dist, sp.mx, sp.my);
    pinch.dist = sp.dist;
    return;
  }
  if (drag && e.pointerId === drag.id) {
    scene.pan(e.clientX - drag.x, e.clientY - drag.y);
    drag.x = e.clientX;
    drag.y = e.clientY;
    return;
  }
  const p = local(e);
  canvas.style.cursor = scene.hit(p.x, p.y, game.state) || scene.dogHit(p.x, p.y) || scene.shelfHit(p.x, p.y, game.state) || scene.visitorHit(p.x, p.y, game.state) ? "pointer" : "grab";
});
const endDrag = (e: PointerEvent) => {
  touches.delete(e.pointerId);
  if (touches.size < 2) pinch = null;
  if (drag && e.pointerId === drag.id) {
    drag = null;
    canvas.style.cursor = "grab";
  }
};
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    const p = local(e);
    // trackpads send small deltas, mouse wheels big ones; both end up smooth
    const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    scene.zoomAt(Math.exp(-dy * 0.0015), p.x, p.y);
  },
  { passive: false },
);
document.getElementById("zoom-in")!.addEventListener("click", () => scene.zoomAt(1.25));
document.getElementById("zoom-out")!.addEventListener("click", () => scene.zoomAt(0.8));
document.getElementById("zoom-reset")!.addEventListener("click", () => scene.resetZoom());
window.addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
  if (e.key === "+" || e.key === "=") scene.zoomAt(1.25);
  else if (e.key === "-" || e.key === "_") scene.zoomAt(0.8);
  else if (e.key === "0") scene.resetZoom();
});

// ---------- loops ----------

const stageEl = document.getElementById("stage")!;
const versionEl = document.getElementById("version")!;
versionEl.textContent = `v${__APP_VERSION__}${__APP_COMMIT__ ? ` · ${__APP_COMMIT__}` : ""}`;
versionEl.title = "Kindlewood version";

// the panel floats over the map; tell the camera how much of it is covered
function fitScene(): void {
  const c = canvas.getBoundingClientRect();
  const p = panelEl.getBoundingClientRect();
  const side = p.left > c.left + c.width / 2;
  const right = side ? Math.max(0, c.right - p.left) : 0;
  const bottom = side ? 0 : Math.max(0, c.bottom - p.top);
  scene.setInset(right, bottom);
  scene.resize();
  // the version tag sits in the corner of the map that the panel leaves showing
  stageEl.style.setProperty("--cover-r", `${right}px`);
  stageEl.style.setProperty("--cover-b", `${bottom}px`);
}
const ro = new ResizeObserver(fitScene);
ro.observe(canvas);
ro.observe(panelEl);
fitScene();

// ---------- hiding the panel: down to its tabs on phones, off to the side on wider screens ----------

const SHEET_KEY = "kindlewood.sheet";
const sheetMode = matchMedia("(max-width: 820px)");
const handle = h("button", { class: "sheet-handle", type: "button" }) as HTMLButtonElement;
panelEl.prepend(handle);
let sheetOpen = localStorage.getItem(SHEET_KEY) !== "down";

/** True when the panel is tucked away. */
function sheetDown(): boolean {
  return !sheetOpen;
}

function setSheet(open: boolean): void {
  const changed = open !== sheetOpen;
  sheetOpen = open;
  localStorage.setItem(SHEET_KEY, open ? "up" : "down");
  applySheet();
  // with motion turned down there's no slide, so no transitionend to re-fit on;
  // a panel that was already there leaves the map where the player put it
  if (changed && !panelEl.getAnimations().length) fitScene();
  if (open && changed) panels[active].panel.update();
}

function applySheet(): void {
  const down = sheetDown();
  panelEl.classList.toggle("down", down);
  content.inert = down;
  handle.setAttribute("aria-expanded", String(!down));
  const label = down ? "Show panel" : "Hide panel to see the whole map";
  handle.setAttribute("aria-label", label);
  handle.title = label;
  // the bit that stays on screen: the handle plus the tab row
  panelEl.style.setProperty("--peek", `${handle.offsetHeight + tabBar.offsetHeight}px`);
}

/** Tab taps open a tucked sheet; on phones, tapping the open tab again tucks it. */
function pickTab(id: string): void {
  if (sheetMode.matches && sheetOpen && id === active) return setSheet(false);
  showTab(id);
  setSheet(true);
}

// the camera re-centres once the sheet has finished sliding
panelEl.addEventListener("transitionend", (e) => {
  if (e.target === panelEl && e.propertyName === "transform") fitScene();
});
sheetMode.addEventListener("change", () => {
  applySheet();
  fitScene();
});

// a plain click toggles on wide screens (and from the keyboard anywhere); phones also get the drag below
handle.addEventListener("click", (e) => {
  if (!sheetMode.matches || e.detail === 0) setSheet(!sheetOpen);
});

// on phones, tap the handle to toggle or drag it: the sheet follows the finger and settles on release
let sheetDrag: { y: number; dy: number; h: number } | null = null;
handle.addEventListener("pointerdown", (e) => {
  if (!sheetMode.matches) return;
  handle.setPointerCapture(e.pointerId);
  sheetDrag = { y: e.clientY, dy: 0, h: panelEl.offsetHeight };
  panelEl.classList.add("dragging");
});
handle.addEventListener("pointermove", (e) => {
  if (!sheetDrag) return;
  const peek = handle.offsetHeight + tabBar.offsetHeight;
  const base = sheetOpen ? 0 : sheetDrag.h - peek;
  sheetDrag.dy = e.clientY - sheetDrag.y;
  const y = Math.max(0, Math.min(sheetDrag.h - peek, base + sheetDrag.dy));
  panelEl.style.transform = `translateY(${y}px)`;
});
const endSheetDrag = () => {
  if (!sheetDrag) return;
  const { dy } = sheetDrag;
  sheetDrag = null;
  panelEl.classList.remove("dragging");
  panelEl.style.transform = "";
  if (Math.abs(dy) < 6) setSheet(!sheetOpen);
  else setSheet(dy < 0);
};
handle.addEventListener("pointerup", endSheetDrag);
handle.addEventListener("pointercancel", endSheetDrag);
applySheet();
fitScene();

let lastFrame = performance.now();
let lastUi = 0;

// the graphics level follows the player's pick, or what this device manages
function applyGraphics(q: Quality): void {
  scene.setQuality(q);
  document.documentElement.classList.toggle("gfx-noblur", !TIERS[q].blur);
}
applyGraphics(graphics.level);
graphics.onChange(applyGraphics);
// the first few seconds include loading and baking, so don't judge those
graphics.governor.pause(3000);

let drawFailed = false;
function frame(t: number): void {
  const rawMs = t - lastFrame;
  // the first frame's timestamp can land before lastFrame was set; never run time backwards
  const dt = Math.max(0, Math.min(0.1, rawMs / 1000));
  lastFrame = t;
  if (!document.hidden) graphics.frame(rawMs);
  game.step();
  if (!document.hidden) {
    try {
      scene.render(game.state, dt);
    } catch (e) {
      // a drawing bug shouldn't stop the game; say it once and keep going
      if (!drawFailed) console.error(e);
      drawFailed = true;
    }
    updateHud(dt);
    if (t - lastUi > 100 && !sheetDown()) {
      lastUi = t;
      panels[active].panel.update();
    }
    if (!booted) reveal();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// the splash in index.html stays up until the camp has drawn once
let booted = false;
function reveal(): void {
  booted = true;
  document.documentElement.classList.add("ready");
  const boot = document.getElementById("boot");
  if (boot) setTimeout(() => boot.remove(), 600);
}

// rAF stops in hidden tabs; keep the sim and autosave honest from timestamps
setInterval(() => {
  if (document.hidden) game.step();
}, 1000);
setInterval(() => game.saveNow(), config.autosaveSeconds * 1000);
// a phone can drop a sleeping tab's art, so a long sleep gets it checked and sent up again
const LONG_SLEEP_MS = 30_000;
let hiddenAt = 0;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    hiddenAt = performance.now();
    game.saveNow();
  } else {
    lastFrame = performance.now();
    if (hiddenAt && lastFrame - hiddenAt > LONG_SLEEP_MS) scene.recover();
    // the catch-up frames are slow for a moment; don't take that as this device being slow
    graphics.governor.pause(3000);
    game.step();
    game.flushAway();
  }
});
window.addEventListener("online", () => void clock.sync().then(syncDay));
canvas.addEventListener("webglcontextrestored", () => scene.recover());
window.addEventListener("pagehide", () => game.saveNow());
window.addEventListener("beforeunload", () => game.saveNow());
window.addEventListener("storage", (e) => {
  if (e.key === SAVE_KEY && e.newValue !== game.store.lastWrittenText && e.newValue !== null) {
    game.reloadFromStorage("Save changed in another tab, reloaded");
  }
});

if (params.has("stress")) {
  setInterval(() => {
    if (scene.particleCount() < 300) scene.stress(60);
  }, 250);
  toast("Stress mode: keeping 300+ particles on screen", "info");
}

registerServiceWorker(() => game.saveNow());
guideOnFirstVisit(game.state);

// Ask to keep storage once there's something worth losing: an installed app, or a camp that has
// been rekindled. Asking on a first visit would put a permission prompt in front of a new player.
const worthKeeping = () => installed() || game.state.prestige.rekindles > 0 || game.state.grove.replants > 0;
void checkStorage().then(() => {
  if (worthKeeping()) void keepStorage();
});
game.onReplace(() => {
  if (storageKept !== true && worthKeeping()) void keepStorage();
});

// devtools handle, for dev and QA builds only: in a release build it would let anyone edit
// the running game and have the game seal the edit into the save
if (import.meta.env.DEV || import.meta.env.VITE_QA === "1") (window as unknown as { kindlewood: unknown }).kindlewood = { game, scene, clock };
