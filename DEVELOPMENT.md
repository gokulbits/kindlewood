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
- **Do** run `npm run balance` after any change to numbers or content. It should end with every check on target; see Rebalancing below.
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
- **Do** give every zone a `hazard` from the `hazards` table in `zones.json`. Each hazard names a `counter` item: a `gear` item with a matching `ward`, made by some recipe. `checkContent()` fails if any link is missing. Counters should use the previous zone's rare drop, not one from far back, or a fighter who's moved on can't get them. Their planks or bars must open before the counter does, or lowering its level does nothing.
- **Don't** let counter gear be eaten as filler. The auto crafter makes a missing counter first and won't spend rare drops a missing counter is waiting on. If you add another way to consume rares, keep that rule. After counters it makes one of each better weapon and armour, and filler never burns rare drops.
- **Do** make a new zone out-pay the older ones in XP and gold a minute, or fighters stay behind in an easy one. In the Deepwild, `easeAfter` sets the tier where enemies start growing more slowly.
- **Do** size gold and XP rewards with `src/engine/income.ts`, which works out what the camp makes in a stretch of time. A fixed number is worth nothing a week later.
- **Do** keep each new station's goods within five levels of what the earlier ones needed. A bigger jump leaves a new player with nothing to open.
- **Do** give trials that count levels or kills their own `tiers`. Those don't grow with the camp the way gold does.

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

- **Do** keep these targets: Forestry about 18 at 1 hour, about 42 after a day, about 68 after a week, about 78 after two weeks, and 99 in about two months. The top levels are stretched (`xpLateStretch` in config), so slowing the late game leaves the first hour alone. Every skill should reach 99 at about the same time: skills that earn XP faster get a `xpPace` in config, which eases in with level so the first hour stays the same. Re-tune it with `npm run balance:tune`. Players should have a prestige goal within the first hour. The first rekindle should come at about 1 hour, then one every 10 hours or so. The first replant should come at about a week, the next ones roughly 5–6 days apart.
- **Do** remember that numbers changed in JSON apply to every existing player on their next load. If a change would take away something a player earned, refund it or protect it with a migration.
- **Do** keep taps at one item's XP, whatever the tool. Better tools make a tap give more goods, not more XP, and arena taps find drops only as fast as the fighter's own wins do. The balance bot barely taps after the first hour and never in the arena, so it won't catch a tap that pays too much; `tests/balance-taps.test.ts` does. New things to tap go through `Game.act`, where `TapGate` (`src/engine/tapping.ts`) turns auto-clickers away.
- **Don't** make a bonus feed itself (attack scaling attack, XP scaling XP). Those ran away in the sim. Embers are deliberately kept off attack and linear XP.
- **Don't** remove the helper slot cap. Without it, helpers took a skill to 99 in minutes.

### Rebalancing

The targets above live as numbers in `tests/balance/targets.json`, and `npm run balance` checks the game against them. To rebalance:

1. **Change the numbers.** Edit the JSON, or try a `config.json` value first with `npm run balance -- --only curve --set prestige.emberExponent=0.45` (`--set` can be repeated).
2. **Run `npm run balance`.** The brackets in the level table show the change from the saved baseline. Lines marked `OFF` missed their target.
3. **Fix stalls before pacing.** When a skill stalls, the report names the ingredient it was waiting for. More XP won't help a crafter with nothing to craft, so look at who else uses that ingredient, and at the auto picks in `sim.ts`.
4. **Run `npm run balance:tune -- --write`** if skills reach 99 at different times. It plays several paces side by side for three rounds (`--rounds`, `--runs`) and saves the best `xpPace`. To move every skill at once, change `tune.day99` and `curve.day99` in the targets and tune again. Paces only change how fast XP comes in, so saves are untouched; changing `xpCurveScale` or `xpLateStretch` moves the levels themselves and needs a save migration (see `rescaleXp`).
5. **Run `npm run balance -- --save`** once it's all on target, and commit `tests/balance/baseline.json` with the change, so the next person compares against it.

- **Don't** edit game code or data while it runs. Each round loads the files again.
- **Do** change `targets.json` when you mean to change the game's pace, in the same commit, along with the summary above.
- The bot is in `tests/balance/bot.ts`. It doesn't take orders, trips, commissions or hunts, so a real player who does will be somewhat faster. It does live through the weekly seasons, so its results depend a little on which week comes first.
- **Do** simulate about 60 days after touching embers, heartseeds or Grove perks. `npm run balance` stops after the third replant, and replants that speed each other up only show after a month.

## Art and UI

- **Do** give each new enemy name a look in `ENEMY_LOOKS` (`src/render/beasts.ts`): a body plan, colours, features and one of the attack styles (pounce, charge, bite, slam, cast, breath). A name with no entry borrows another enemy's look, so nothing breaks, but it won't be its own creature.

- **Do** keep the map top-down: canopies seen from above, an overhead bench, helpers turning to face their work.
- **Do** keep the look realistic: real materials in muted colours, no outlines, warm light from the top-left. Props are sculpted, not drawn: build them from solid shapes in `src/render/props.ts` with a material from `relief.ts`, and the light, gaps and shadows come out by themselves.
- **Do** move people with the shared body in `src/render/body.ts`. Walk them with `tour` and `walking`, so their feet stay planted, and give work a wind-up and a landing with `overheadBlow` or `sideSwing`. Don't slide a sprite about or spin it on the spot.
- **Do** build new worker motion in `crew.ts` (or `homestead.ts` for the field, meadow, kitchen and brewery) from key poses with `keyed` in `poses.ts`. The fighter's strikes are in `fighter.ts` the same way. `STRIKE_AT` is the moment a blow lands: chips, sparks and sounds go on it.
- **Do** sculpt an enemy's parts in `creatures.ts` and move them in `puppet.ts`; `beasts.ts` only says which look it has.
- **Do** keep the dog's body in `dog.ts`, its movement in `companion.ts`, where it goes in `haunts.ts` and the way there in `paths.ts`. What it notices is the engine's business (`errand` in `engine/dog.ts`). A trail to a new station past another one needs a way round in `ROUND`; `tests/dog-map.test.ts` walks every route and fails if one goes through a station.
- **Do** give a new regular (`src/data/regulars.json`) a look in `LOOKS` (`body.ts`) and a keepsake in `shelf.ts`. A test fails if either is missing.
- **Do** open a dialog from a tap on the map through `afterTap`. Taps count from the press, and the rest of the click would take the cursor out of it.
- **Do** place things through `layout.ts`. A new station needs a `SITES` entry, a `LABELS` entry and a trail. Props stand in `furnish.ts`, small mess comes from `litter.ts`, and porters' routes are in `drawPorters` (`scene.ts`): check them when you put anything near the fire.
- **Do** use `honed` for tools and blades, not `metal`, or the pale tiers burn out to white. Added light doesn't show on snow, so paint effects there in a deeper colour.
- **Don't** let the sprite sheet pass 4096 pixels either way: many phones stop there.
- **Don't** move a radial gradient's inner centre over time, as each new gradient makes a new image. Fade it with `globalAlpha`.
- **Do** change the ground in `gpu/ground.ts`, which paints it from the wear maps in `layout.ts`. `bakeGround` is only what browsers without WebGL see. The light for each hour is in `sky.ts`.
- **Don't** let the camera see past the land. Its limits are in `camera.ts`: the painted ground (`GROUND`, a big texture) and the plain wood beyond it (`SURROUND`, only trees and a shader, so it costs no texture memory). `tests/camera.test.ts` checks a range of window sizes; add yours there if you change the zoom or the panel.
- **Do** keep the campfire and the forge fire (both `gpu/fire.ts`) drawn after the night's light and tint, or they bleach them. Read its climbing noise through `wild()`, which never repeats; its random swells come from `Whim`, and the light it throws follows `strength`.
- **Don't** copy another game's look or assets. Take inspiration from general qualities only.
- **Do** paint expensive things once at boot (sprite atlas, baked ground) and only copy images each frame. Anything that takes more than about 10 ms to sculpt belongs in `carve.ts`, which runs on background threads. Arena floors live in `floors.ts`; lasting wear goes in `fought()` and `wreckage()`, and the marks live fights leave are the `mark_*` sprites. Check `?debug` and keep 60 fps with `?stress`.
- **Do** put anything that moves all the time, everywhere (wind, grass, drifting specks) in a shader. The ground, forest and air live in `src/render/gpu/` (`terrain.ts`, `forest.ts`, `air.ts`) and share one wind and sun from `wind.ts`. The processor, not the graphics card, is what runs out first on a slow machine, so test with the CPU slowed 4× in devtools.
- **Do** draw text, bars and rings after `sharpFromHere()`. Everything before it goes soft away from the middle of the screen when you're zoomed in.
- **Do** give a `layer()` a key when its art only changes now and then, so it's rebuilt only when the key changes. `sway` and `crew` layers take turns; don't rebuild one every frame.
- **Do** judge colours at midday. The scene follows the real clock and is darker in the evening.
- **Do** read the time with `clock.now()` or `clock.date()` (`src/clock.ts`), never `Date.now()` or `new Date()`. It's the server's time in the device's time zone, so nobody can pick their hour. Code in `src/engine/` is handed the time and never asks for it. To see another hour while testing, answer the `./?clock` request with a different `date` header.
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
