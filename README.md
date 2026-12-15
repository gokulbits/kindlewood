# Kindlewood

An idle game about a woodland camp, seen from above. Chop, mine, fish, farm and pick herbs; turn what you gather into planks, bars, tools, meals and potions; send a fighter into the wilds for rare drops. Hire helpers and the camp keeps working while you're away. Then burn it all down for embers and start again stronger.

It runs in the browser, installs as an app, and plays offline. There's no server and no account: your camp is saved in the browser.

![The camp: the Emberwood tree, workbench, forge and rocks around the campfire, with the Skills panel open](docs/screenshot.jpg)

## How to play

- **Tap a station** on the map to work it: the tree to chop, the rocks to mine, the pond to fish, the workbench to craft. Each tap gives materials and XP.
- **Drag** empty ground to look around. Zoom with the mouse wheel, a pinch, the +/− buttons on the map, or the `+` `-` `0` keys.
- **Sell** what you don't need from Stock, or turn on auto-sell. Gold buys tools and helpers in the **Shop** and new stations in **Build**. Locked stations show a build site; tap one to jump to the Build tab.
- **Hire helpers.** They work a skill on their own, online and offline, and each skill has a limited number of helper slots that grow with its level.
- **Come back later.** Time away counts, up to 8 hours (more with Grove perks), and a summary shows what the camp did while you were gone.

The **?** button in the top bar opens a How to play guide. It also opens by itself the first time someone visits.

## What's in the camp

### Ten skills

| Skill | Station | What it does |
| --- | --- | --- |
| Forestry | Tree | Logs, from pine to heartwood |
| Mining | Rocks | Ore and stone |
| Fishing | Pond | Fish, eaten in fights |
| Farming | Field | Crops that grow on their own clock; harvest when ripe |
| Herbalism | Meadow | Herbs for potions |
| Joinery | Workbench | Planks, crates and other wood goods |
| Smithing | Forge | Bars, then tools and fighting gear |
| Cooking | Kitchen | Meals: better food in fights, and boosts |
| Brewing | Brewery | Potions that boost the camp while you play |
| Combat | Arena | An auto-battling fighter clears zones for gold, XP and rare drops |

Every skill goes to level 99, and better materials open as it levels. Stations grow as you upgrade them: log piles, ore carts, a longer dock and a boat, a taller chimney, banners and training dummies. Workers carry tools in the colour of the best metal you've reached.

### Fighting

- Pick a zone in the Combat panel and the fighter fights there on their own. There are six named zones, then the endless Deepwild past them.
- Each zone has a **hazard** (thorns, chill, heat and more) that weakens the fighter until you make its counter gear.
- After 10 minutes of fighting the fighter **rests** for 4.
- From Mossy Barrows on, every 20th fight is a **boss**. Tap the arena during its red wind-up to dodge and hit back.
- Fights drop **relics**: random-stat trinkets you equip, upgrade, fuse and salvage.

### Things to do every session

- **Orders:** visitors at the fire ask for a batch of something you craft and pay 3× market price.
- **Trips:** send a crew for 1, 4 or 12 hours to a place your fighter has reached. They bring back materials, gold and sometimes a relic.
- **Daily tasks:** three a day in Goals, with a chest for clearing them and a streak that makes the chest bigger.
- **Camp events:** a fallen tree, a big fish or a trader's cart turns up every few minutes while you're playing. Tap it before its ring runs out.
- **Time of day:** dawn helps fishing, daylight crafting, dusk woodcutting and night mining, by your own clock.
- **Calendar:** a daily boon and a weekly season, picked from the date.

### Starting over, stronger

- **Rekindle** trades the camp for **embers**. Every ember you've ever earned makes everything better, and embers buy **research**: 256 nodes across 8 branches.
- **Trials** open after the first rekindle: six timed runs with a handicap, each paying a relic and a permanent trophy.
- **Replant** (later) trades embers and research for **heartseeds**, which buy 12 permanent **Grove** perks, including one that rekindles for you.
- **Achievements:** 91 of them, each worth +1% to everything.

Roughly: the first rekindle comes after about an hour, then one every 10 hours or so; the first replant comes after about a week.

## Your save

The camp saves to the browser every 30 seconds and when you leave the page. Saves are sealed, so they can't be edited by hand. Use **Settings → Export / import** to copy your save to another browser or keep a backup. Once the game is installed, or you've rekindled, it asks the browser not to clear its storage. Settings → App shows whether the browser agreed. The format is documented in [SAVE_FORMAT.md](SAVE_FORMAT.md).

## Running it yourself

You need Node 20.19 or newer (22 recommended). The browser tests use Microsoft Edge through Playwright, and the data generators need Python 3.

```
npm install
npm run dev
```

Then open http://localhost:5230.

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on :5230. Add `?debug` for an fps counter, or `?stress` to keep 300+ particles alive |
| `npm run build` | Type-checks, then builds the release site into `dist/`. It works from any subpath |
| `npm run build:qa` | The same build with a test hook (`window.kindlewood`) for checking things in the browser. Never ship it |
| `npm run preview` | Serves `dist/` on :5231. The service worker only runs here, not in dev |
| `npm test` | Engine, save and content tests (Vitest) |
| `npm run test:e2e` | Browser tests (Playwright). Builds into `dist-e2e/` and serves it on :5232 |
| `npm run typecheck` | TypeScript only |

The dev server, the preview and the browser tests each run on their own port, so each keeps its own save. Testing a build never touches the camp you play in dev.

### Deploying

`npm run build` and upload `dist/` to any static host. It's a PWA: it installs from the browser (or Settings → App) and works with no connection. Each build gets its own cache name, so players see an **Update** prompt for a new version instead of a stale mix of files.

## Project layout

```
src/
  data/      all game content as JSON: skills, items, recipes, upgrades, buildings, zones, research, relics, perks
  engine/    the simulation: one advance(state, dt) for live play and offline catch-up
  save/      sealed saves, validation, migrations and backups
  render/    the top-down canvas scene, the sprite atlas and the station art
  ui/        HTML panels over the map, modals, the guide
tests/       unit tests and the balance simulator
e2e/         Playwright browser tests
tools/       Python generators for the larger data files and the app icons
public/      icons and the web app manifest
```

- Content lives in `src/data/`. A new tree, recipe, zone or perk is a JSON edit with no code change. Some files are generated; [DEVELOPMENT.md](DEVELOPMENT.md) says which generator writes each one.
- The simulation runs on a fixed 10 Hz tick anchored to timestamps, so a tab that was hidden, or a player who was away, catches up to exactly the same state.
- The map is drawn once into a sprite atlas and a baked ground image at startup, so each frame mostly copies images. On a slow device, particles and smoke turn themselves down.
- On screens under 820 px wide, the panel becomes a sheet over the lower half of the map.

Built with TypeScript, Vite, Canvas 2D, [break_infinity.js](https://github.com/Patashu/break_infinity.js) for big numbers and [zod](https://zod.dev) for save validation.

## Balance

`tests/balance.test.ts` has a bot that plays the game and prints how fast it levels. It's skipped in normal test runs. Turn it on with `BALANCE=1`:

```
BALANCE=1 npx vitest run tests/balance.test.ts -t "prints a curve" --silent=false
```

The other runs are `-t "prints a prestige curve"` (a week of rekindling) and `-t "prints a replant curve"`, which you can shorten with `DAYS=10`. Each takes 15 minutes to an hour, and Vitest prints the log only when a run finishes. The targets are in [DEVELOPMENT.md](DEVELOPMENT.md#balance). Forestry should be around level 18 after an hour, 45 after a day, 77 after a week and 99 after about a month.

## More

- [DEVELOPMENT.md](DEVELOPMENT.md): rules for changing content, the save and the balance without breaking existing players. Read it before making changes.
- [SAVE_FORMAT.md](SAVE_FORMAT.md): what's in a save and how old versions are migrated.
- [CHANGELOG.md](CHANGELOG.md): how the game was built, phase by phase.
