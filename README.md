# Kindlewood

An idle woodland camp seen from above. Ten skills feed each other: chop, mine, fish, farm and pick herbs; turn logs into planks and ore into bars, forge tools and gear, cook meals and brew potions; then send your fighter into the wilds for rare drops. Helpers keep working while you're away.

Tap a station on the map to work it, and drag empty ground to look around. Locked stations show a build site; tap one to jump to the Build tab. The **?** button in the top bar opens a How to play guide, which also opens by itself on a player's first visit. The guide's text is in `src/ui/guide.ts`, and each skill's one-line hint is in `src/data/skills.json`.

```
npm install
npm run dev        # http://localhost:5230  (?debug shows fps, ?stress keeps 300+ particles alive)
npm test           # engine + save tests
npm run test:e2e   # browser tests (Playwright, uses the installed Edge; builds to dist-e2e and serves on :5232)
npm run build      # static site in dist/, works from any subpath
npm run preview    # serve the build on :5231 (the service worker only runs here, not in dev)
```

The build is a PWA: it installs from the browser (or Settings → App) and plays with no connection. `vite.config.ts` writes `sw.js` at build time with every built file listed, and the cache name changes with the build, so a new deploy shows an "Update" toast instead of serving a stale mix. Once the game is installed or the camp has been rekindled, it asks the browser to keep its storage so the save isn't cleared when space runs low. Settings → App shows whether the browser agreed and has a button to ask again.

Data generators live in `tools/`; see [DEVELOPMENT.md](DEVELOPMENT.md) for which files they write, and for the dos and don'ts of changing the game.

Balance sim: `BALANCE=1 npx vitest run tests/balance.test.ts --silent=false` prints a no-prestige curve, a week of rekindling and three weeks with replanting (`DAYS=n` to change). Each takes several minutes.

## Layout

- `tools/`: Python generators for the research tree, relics, trials, achievements, calendar, deep tiers, the homestead skills and app icons.
- `src/data/`: all game content (skills, nodes, items, recipes, upgrades, buildings, combat zones and their terrain hazards, config). To add a skill, tree or recipe, edit the JSON. No code changes needed.
- `src/engine/`: deterministic simulation. `advance(state, dt)` is used for both live ticks and offline catch-up.
- `src/save/`: sealed (scrambled and signed) saves, zod-validated loading, migrations, backup rotation and plausibility checks. Outside edits are rejected. See [SAVE_FORMAT.md](SAVE_FORMAT.md).
- `src/render/`: Canvas 2D top-down scene. A procedural sprite atlas and a painted ground image are both drawn once at boot, so each frame only copies images.
- `src/ui/`: HTML panels on smoked glass, floating over the map. On phones the panel is a sheet over the lower half.

The simulation runs on a fixed 10 Hz tick anchored to timestamps. Rendering uses `requestAnimationFrame`, which stops in hidden tabs. A 1 s timer keeps the simulation and autosave going until the tab comes back.

## Phase status

- **Phase 1 (MVP):** done.
- **Phase 2:** done. All 6 skills (Forestry, Mining, Fishing, Joinery, Smithing, Combat), crafting chains, buildings, helper automation, auto-battle with endless scaled zones and rare drops, and an in-game save editor (since removed: saves are now sealed).
- **Phase 3:** done. Rekindling (prestige layer 1) trades the camp for embers worth sqrt(lifetime gold / 100K). Each ember ever earned gives +10% to everything. Embers buy research: 8 branches, 256 nodes, rising costs per level. Auto modes now work toward the next skill building on their own.
- **Phase 4:** done.
  - **Relics** drop from fights (more often deeper in), roll random stats, and can be equipped, upgraded with dust, fused 3-into-1 and salvaged. They survive rekindling.
  - **Trials** open after the first rekindle: six timed handicap runs on your current camp. Each clear pays a relic and a permanent trophy, and makes that trial harder.
  - **Achievements:** 91 of them (8 added for replanting in phase 5), from the first coin to a year of play. Each one gives +1% to everything, and every 15 add a relic slot.
  - **Calendar:** a daily boon and a weekly season (with a trade-off) are picked from the date.
  - **Deepwild tiers:** endless resource tiers past the hand-made ones, opened by skill level plus how deep you've fought.
- **Phase 5:** done.
  - **Replanting** (prestige layer 2) unlocks at 10K embers earned. It trades embers and research for heartseeds worth sqrt(embers earned this glade / 10K). Each heartseed ever earned gives ×1.25 to everything on top of the ember bonus, makes embers 10% stronger and gives 10% more of them.
  - **The Grove:** heartseeds buy 12 permanent perks. These include auto-rekindle (Tireless Keeper), starting embers, keeping research roots, cheaper research, more relic slots and bag space, and longer offline time.
  - **PWA:** installable, works offline, and shows an update prompt for new versions.
  - **Polish:** settings moved behind the gear in the top bar, and the tab row scrolls instead of squashing labels. The Settings screen has an App section and more lifetime stats.
  - **Art pass:** hand-painted look. Trees have lumpy leafy crowns and layered pine boughs, rocks are faceted, shadows are soft, and the ground has patchy grass, tufts, wildflowers and worn dirt paths. The campfire has a stone ring, charred logs, flickering flames, smoke and sparks.
  - **Map zoom:** mouse wheel, pinch, the +/− buttons on the map, or the + / − / 0 keys. The zoom is kept per browser, not in the save.
  - **Steadier auto picks:** "Best" mode holds its choice for 20 s of game time (`autoHoldSeconds` in config.json) instead of flipping every tick.
- **After phase 5:**
  - **Terrain:** each zone has a hazard (thorns, chill, heat, cold, starsick, gloom, tangle) that weakens the fighter until you make its counter gear. The gear shows on the fighter in the arena.
  - **Rest:** after 10 minutes of fighting the fighter has to rest for 4 minutes. They camp in the arena until they're ready to go again.
  - **Zone bosses:** from Mossy Barrows on, the 20th fight in a zone is its boss. Tap the arena during the red wind-up to dodge and counter. A boss win pays extra and drops two of the zone's rare.
  - **Orders:** visitors wait by the fire and ask for a batch of something you craft, paying 3× market price plus XP. Auto-sell holds back what they need. See the Orders tab.
  - **Camp events:** while you play, a fallen tree, a big fish, a night-time ore seam or a trader's cart turns up every few minutes. Tap it before its ring runs out. Not saved; they only happen while someone's watching.
  - **Time of day:** dawn helps fishing, daylight crafting, dusk woodcutting and night mining, by the player's own clock, during active play only.
  - **Porters** carry logs to the workbench, ore to the forge and fish to the fighter once a skill has helpers.
  - **Slow devices:** if frames average over 28 ms for 5 s, particles, smoke and cloud shadows turn off once, with a toast.
- **The homestead (save v6):**
  - **Farming:** crops grow in plots on their own clock (40 s to 9 min). Tap the field to harvest what's ripe or tend what isn't; farmhands harvest and replant. The Fields building adds plots.
  - **Herbalism:** gathered like the other skills, at the meadow.
  - **Cooking and Brewing:** meals (better food in fights) and potions. Either one eaten or drunk from Stock gives a boost that only counts down while you're playing, stacking up to three doses.
  - **Trips:** send a crew for 1, 4 or 12 hours to a place your fighter has reached. They come back with its materials, gold and maybe a relic. Offline counts. The Trail Lodge adds crews.
  - **Daily tasks:** three a day in Goals, a chest for clearing them, and a streak that grows the chest (a relic every 7th day).
  - **Stations grow:** log piles, ore carts and rails, a longer dock and a boat, a smoke rack, a tool rack and saw horse, a taller chimney and crucibles, banners and training dummies all appear as the matching building or upgrade goes up. Workers' tools are coloured by the best metal reached.
  - **Slower pace:** XP per level doubled.

  - **Balance:** research costs ×5 per depth, auto gathering keeps crafters supplied, and relics drop less often. A simulated 10 days (`BALANCE=1 DAYS=10`) replants for the first time within 5 days, then every 2–3 days (seeds 1 → 2 → 4). A freshly replanted camp catches back up within about a day.
