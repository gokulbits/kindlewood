# Developing Kindlewood

Rules for changing the game without breaking it for people already playing. Read this before adding content, touching the save, or rebalancing.

## Before you call a change done

```
npm run typecheck
npm test
npm run test:e2e
npm run build
npm run preview    # check the build on :5231
```

- **Do** run all five. `test:e2e` builds a QA copy into `dist-e2e/` and serves it on :5232 in a fresh browser profile each test, so it never touches either real save. Tests don't cover rendering, so look at visual changes in the browser too.
- **Do** run the balance sim after any change to numbers or content: `BALANCE=1 npx vitest run tests/balance.test.ts --silent=false` (add `DAYS=10` for a shorter replant run). Compare it with the targets under Balance below.
- **Do** check phones as well as desktop. The panel turns into a bottom sheet under 820 px, and the map, zoom buttons and tabs all have to fit around it.

## Content (skills, trees, recipes, zones, research, perks, relics, achievements)

- **Do** add content in `src/data/*.json`. No engine code should be needed for a new tree, recipe, zone or perk.
- **Do** let `checkContent()` catch mistakes. It runs at boot and in the tests. If you add a new kind of content, extend it so broken references fail loudly.
- **Don't ever rename or delete an id** that has shipped. Saves store ids, and the loader drops ones it doesn't know, so the player loses that progress. To retire something, hide it or stop it from unlocking, and keep the id.
- **Don't** hand-edit generated files. Change the generator in `tools/` and run it again, or the next regeneration will wipe your edit:

  | Files | Generator |
  | --- | --- |
  | `research.json` | `python tools/gen_research.py` |
  | `achievements.json`, `relics.json`, `trials.json`, `calendar.json`, `deep.json` | `python tools/gen_phase4.py` (set `PYTHONIOENCODING=utf-8` on Windows) |
  | Farming, Herbalism, Cooking and Brewing entries in `skills.json`, `items.json`, `recipes.json`, `upgrades.json`, `buildings.json` | `python tools/gen_homestead.py` (replaces only its own entries, so it's safe to run again) |
  | `public/icons/*.png` | `python tools/make_icons.py` (needs Pillow) |

  The other data files (`skills`, `items`, `recipes`, `upgrades`, `buildings`, `zones`, `config`, `grove`) are edited by hand.
- **Don't** run `tools/archive/gen_phase2.py`. It was a one-time patch from phase 2, and running it again would undo later tuning and duplicate items. It refuses to run on its own.
- **Do** run the tests after regenerating. A generator that has drifted from the data shows up as changed files and failing checks.
- **Do** add new content at the end of a list, or with fresh ids. Never reuse an old id for something different.
- **Do** give every zone a `hazard` from the `hazards` table in `zones.json`. Each hazard names a `counter` item: a `gear` item with a matching `ward`, made by some recipe. `checkContent()` fails if any link is missing. Counters should use the previous zone's rare drop, not one from far back, or a fighter who's moved on can't get them.
- **Don't** let counter gear be eaten as filler. The auto crafter makes a missing counter first and won't spend rare drops a missing counter is waiting on. If you add another way to consume rares, keep that rule.

## Save format

The save is JSON, sealed (scrambled and signed) in localStorage. [SAVE_FORMAT.md](SAVE_FORMAT.md) documents every field and how sealing works.

- **Don't** ship a QA build. `npm run build:qa` exposes `window.kindlewood` so the running game can be edited from the console. Deploy only `npm run build`.
- **Don't** change the seal key or format in `src/save/seal.ts` without a fallback that still opens the old seal, or every existing save will be rejected as tampered.

- **Do** bump `CURRENT_VERSION` in `src/save/migrations.ts` and add one migration step whenever the shape of the save changes: a field is added, moved, renamed or changes meaning.
- **Do** give every new field a safe default in `sanitizeSave` (`src/save/schema.ts`). An old save, or a damaged one, must load without crashing.
- **Do** clamp and validate every number the loader reads: range, integer, and not more than it could really be. A bad value gets fixed with a note, never a crash.
- **Do** update SAVE_FORMAT.md, including its example and migration notes, in the same change.
- **Do** keep the phase 1 save test passing (`tests/phase5.test.ts`). It proves the oldest saves still load.
- **Don't** change what an existing field means without a migration. Old saves would load fine but be wrong.
- **Don't** put view preferences in the save (zoom, open panels). They belong in their own localStorage key, like `kindlewood.zoom`.
- **Don't** let anything stored grow without limit: no logs, history lists or per-visit records in the save or in localStorage. Today the save is about 5 KB, with one backup slot, against a browser limit of roughly 5 MB. Anything that keeps growing needs a cap, the way the relic bag has one.
- **Don't** make the service worker cache responses while the game runs. It caches only the fixed list of built files (about 0.5 MB) and deletes the old version's cache on update, so offline storage stays at one copy of the game.

## Engine

- **Do** keep `src/engine/` deterministic. `advance(state, dt)` runs both live play and offline catch-up, and both must give the same result. Use the seeded `rng` kept in the state, never `Math.random()` or `Date.now()` inside the sim.
- **Do** put anything that happens once a second or needs real time (autosave, the Tireless Keeper's auto-rekindle) in `game.step`, not inside `advance`.
- **Do** use `Decimal` (break_infinity.js) for gold, embers, seeds and anything else that can grow without limit. Plain numbers are fine for levels and counts.
- **Do** fold every bonus into `computeMods` (`src/engine/modifiers.ts`) so there's one place where multipliers add up. Read grove perks with `perkTotal`, which doesn't call `computeMods`, so they can't loop back into it.
- **Don't** make the UI or renderer change game state directly. Go through `Game` methods so saving, events and toasts all happen.
- **Don't** leave fields in `GameState` that aren't saved and aren't rebuilt on load (`autoHold` is rebuilt; that's fine).

## Balance

- **Do** keep these targets: Forestry about 18 at 1 hour, about 42 after a day, about 68 after a week, about 78 after two weeks, and 99 in about two months. The top levels are stretched (`xpLateStretch` in config), so slowing the late game leaves the first hour alone. Every skill should reach 99 at about the same time: skills that earn XP faster get a `xpPace` in config, which eases in with level so the first hour stays the same. Re-tune it with `HOURS=1440` and `XP_PACE` (the sim prints the day each skill first hits 99). Players should have a prestige goal within the first hour. The first rekindle should come at about 1 hour, then one every 10 hours or so. The first replant should come at about a week, the next ones roughly 5–6 days apart.
- **Do** remember that numbers changed in JSON apply to every existing player on their next load. If a change would take away something a player earned, refund it or protect it with a migration.
- **Don't** make a bonus feed itself (attack scaling attack, XP scaling XP). Those ran away in the sim. Embers are deliberately kept off attack and linear XP.
- **Don't** remove the helper slot cap. Without it, helpers took a skill to 99 in minutes.

## Art and UI

- **Do** give each new enemy name a look in `ENEMY_LOOKS` (`src/render/beasts.ts`): a body plan, colours, features and one of the attack styles (pounce, charge, bite, slam, cast, breath). A name with no entry borrows another enemy's look, so nothing breaks, but it won't be its own creature.

- **Do** keep the map top-down: canopies seen from above, an overhead bench, helpers turning to face their work.
- **Do** keep the hand-painted look: lumpy organic shapes, dark outlines, warm light from the top-left, soft shadows, a little texture. The helpers live in `src/render/paint.ts`.
- **Don't** copy another game's look or assets. Take inspiration from general qualities only.
- **Do** paint expensive things once at boot (sprite atlas, baked ground) and only copy images each frame. Check `?debug` and keep 60 fps with `?stress`.
- **Do** judge colours at midday. The scene follows the real clock and is darker in the evening.
- **Do** keep the "lantern glass" panel style: smoked glass, brass hairlines, amber only on things you can act on.
- **Don't** let automatic choices flicker. Anything that picks for the player holds its choice for a while (`autoHoldSeconds` in config.json).

## Testing in the browser

- **Do** test on the preview build (:5231). It has its own save, separate from the dev server's (:5230). Build it with `npm run build:qa` when you need `window.kindlewood` there, then run `npm run build` again before deploying.
- **Don't** change, reset or overwrite the save on :5230. That one is real play.
- **Do** remember the service worker only runs on the build. After a rebuild, accept the "Update" toast to get the new version.
- **Don't** save transient things. Camp events and `clockHour` (the player's local hour, for the time-of-day bonus) live only in memory; offline catch-up sets `clockHour` to null so time of day never pays out while away.
- **Do** use git. Commit each finished change with a short message.

## Code style

- **Do** keep comments short and natural, explaining why rather than what.
- **Do** keep TypeScript strict and clean (`npm run typecheck` with no errors).
- **Don't** commit `dist/` or `node_modules/`.
