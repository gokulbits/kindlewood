# Kindlewood save format

The save is JSON, but it's stored **sealed**: scrambled and signed (`src/save/seal.ts`). The fields below describe the JSON inside the seal.

| Key | What it holds |
| --- | --- |
| `kindlewood.save` | The current game, sealed. |
| `kindlewood.save.backup` | The previous good save, sealed. It rotates on every autosave. |
| `kindlewood.save.broken` | Only present if a save couldn't be read or was rejected. It keeps the text so nothing is lost. |
| `kindlewood.sealed` | Set once this device has written a sealed save. After that, plain JSON is never trusted. |

## Saves can't be edited

- **Outside edits are thrown away.** If the stored save isn't one the game sealed (it was edited in devtools, by a script or by hand), the running game keeps going and is written back over it. On a cold start, a rejected save falls back to the backup, or to a new game if the backup is bad too.
- **Export and import use the sealed text.** You can move a save to another device; a save edited on the way won't import. Plain JSON can't be imported.
- **There's no in-game save editor.** It was removed when saves were sealed.
- **Old plain saves still load.** A plain JSON save from before sealing loads once and is sealed on the next autosave. That only works until 15 January 2027 (`LEGACY_UNTIL` in `src/save/storage.ts`), and never on a device that has already written a sealed save.
- **Impossible values are pulled back.** On every load and before every save, `enforcePlausible` (`src/save/integrity.ts`) cuts gold to what was ever earned plus a run's starting gold.
- **Clock tricks don't pay.** The time comes from the server the game is on, not from the device (`src/clock.ts`), so changing the device's clock does nothing while there's a connection. With no connection the device's clock is all there is: if it goes backwards, or a save turns out to be from the future, the time it had skipped ahead becomes `stats.clockDebt`, which comes off the next away time. So moving the clock forward, collecting, and moving it back can't be repeated for free.
- **No console handle in release builds.** `window.kindlewood` exists only in dev (`npm run dev`) and QA (`npm run build:qa`) builds.

Invalid values inside a genuine save still never crash the game. Each bad value is repaired: wrong types and `NaN` fall back to what the running game has (or a default on a cold start), out-of-range numbers are clamped, and unknown items or fields are dropped.

**Limits.** The key ships inside the game, so this stops casual and scripted edits, not someone willing to dig the key out of the code and re-seal a save, or to change the game's memory with a debugger. Only server-held saves could stop that.

## Fields (saveVersion 10)

| Field | Type | Valid range / notes |
| --- | --- | --- |
| `saveVersion` | integer | Schema version. Older saves are migrated on load. Missing means 0. |
| `game` | string | Always `"kindlewood"`. |
| `lastWrittenAt` | ISO date string | When the game wrote this save. Informational. |
| `createdAt` | ISO date string or unix ms | When the game was started. |
| `lastTickAt` | ISO date string or unix ms | The point the simulation has reached. Offline progress is counted from here, up to the offline cap (8 h). A date in the future is reset to now, and the difference is added to `stats.clockDebt`. |
| `gold` | number string | ≥ 0. Big numbers look like `"1.5e300"`. Plain numbers are accepted too. |
| `skills.<skillId>.level` | integer | 1–99. |
| `skills.<skillId>.xp` | number | 0–500,000,000. |
| `inventory.<itemId>` | number string | ≥ 0. Fractions are allowed (helpers produce continuously). Zero entries are left out. |
| `upgrades.<upgradeId>` | integer | ≥ 0, the number owned. Helper upgrades are normally capped by slots. |
| `selection.<skillId>` | string | A tree id (gathering), a recipe id (production) or `"auto"`. |
| `autoSell.<itemId>` | boolean | Sells the item as soon as it's made. |
| `settings.notation` | `"letters"` \| `"scientific"` | Number display. |
| `settings.floatingText` | boolean | |
| `settings.particles` | boolean | |
| `stats.lifetimeGold` | number string | ≥ 0. Every coin ever earned, across all camps and glades. It's raised to at least `gold` if lower. |
| `stats.clicks` | integer | ≥ 0 |
| `stats.crafts` | number | 0 to 1e300 |
| `stats.playSeconds` | number | ≥ 0 |
| `stats.offlineSeconds` | number | ≥ 0. Offline time that was counted. |
| `stats.kills` | number | ≥ 0. Fights won across every camp. *(v4)* |
| `stats.relicsFound` | integer | ≥ 0. *(v4)* |
| `stats.trialsWon` | integer | ≥ 0. *(v4)* |
| `stats.bestZone` | integer | -1 or more. Furthest zone index ever opened (0 = Briar Thicket, 6 = Deepwild 1). Deepwild resource tiers need this. *(v4)* |
| `stats.lifetimeEmbers` | number string | ≥ `prestige.embersEarned`. Embers earned across every glade; replanting doesn't reset it. *(v5)* |
| `achievements.<id>` | ISO date string | When it was earned. |
| `buildings.<buildingId>` | integer | 0 to the building's max level. One-time buildings (the ones that unlock a skill) are 0 or 1. *(v2)* |
| `combat.zone` | string or `null` | The zone being fought, or `null` to rest at camp. Hand-made ids are listed below. Endless zones are `deepwild_<n>` with n ≥ 1. Picking a zone that isn't unlocked yet just sends the fighter back to camp. *(v2)* |
| `combat.progress` | number | 0 to just under 1: how far through the current fight. *(v2)* |
| `combat.zoneKills.<zoneId>` | number | ≥ 0. Twenty wins in a zone open the next one. *(v2)* |
| `combat.dropProgress.<itemId>` | number | 0 to just under 1: progress toward the next drop of that rare item. *(v2)* |
| `combat.totalKills` | number | ≥ 0 *(v2)* |
| `combat.stamina` | number | 0 to 600: seconds of fighting left before the fighter has to rest. *(v6)* |
| `combat.rest` | number | 0 to 240: seconds of rest left. While it's above 0 the fighter sits out. *(v6)* |
| `focus` | string | The skill id the camera and Skills tab are centred on. *(v2)* |
| `prestige.embers` | number string | ≥ 0. Embers on hand, spent on research. *(v3)* |
| `prestige.embersEarned` | number string | ≥ 0. Every ember earned in this glade (replanting sets it back to 0). This drives the bonus (+10% to everything each, plus XP per doubling) and the next rekindle: a rekindle grants `floor(sqrt(prestige.cycleGold / 100000) × (1 + ember gain)) − embersEarned`. *(v3)* |
| `prestige.cycleGold` | number string | 0 to `stats.lifetimeGold`, and at least `gold`. Gold earned since the last replant; embers are worked out from this. *(v5)* |
| `prestige.rekindles` | integer | ≥ 0. How many times the camp was rekindled, all time. *(v3)* |
| `prestige.runStartedAt` | ISO date string or unix ms | When the current camp started. *(v3)* |
| `research.<researchId>` | integer | 0 to the node's `maxLevel` (see `src/data/research.json`). Levels above the max are clamped. A node bought without its parent still counts, it just shows the parent as needed. *(v3)* |
| `relics.owned[]` | list | Up to 60 relics. Each is `{ id, kind, rarity, tier, level, kept, stats }`. `kind` is from `src/data/relics.json`; `rarity` is `common`, `uncommon`, `rare`, `epic` or `legendary`; `tier` ≥ 1; `level` 0–10 (+10% stats per level); `kept` protects it from fusing and salvage. Unknown kinds are dropped, unknown rarities become common. *(v4)* |
| `relics.owned[].stats[]` | list | `{ stat, skill?, value }`. `stat` is a relic stat id (`yield_skill`, `xp_all`, `attack`…); `skill` is required for the skill-bound ones; `value` is the level-0 roll (0.05 = 5%). Unknown stats are dropped and huge values clamped. *(v4)* |
| `relics.equipped` | list of ids | Relic ids in slots. Ids you don't own are dropped; extras past your slot count are ignored. *(v4)* |
| `relics.dust` | number | ≥ 0. Spent on relic upgrades. *(v4)* |
| `relics.nextId` | integer | Id for the next relic found; always above every owned id. *(v4)* |
| `relics.progress` | number | 0–1. Chance built up toward the next relic drop. *(v4)* |
| `trials.completed.<trialId>` | integer | 0–1000. Clears of each trial; each one adds its trophy bonus and makes the next run harder. *(v4)* |
| `trials.active` | object or null | The running trial: `{ id, tier, elapsed, start: { gold, levels, crafts, kills } }`. `elapsed` is seconds played (offline counts); the goal is progress past `start`. An unknown id cancels it. *(v4)* |
| `rng` | integer | 0–4294967295. Seed for relic rolls, saved so offline time rolls the same relics. *(v4)* |
| `grove.seeds` | number string | ≥ 0. Heartseeds on hand, spent on grove perks. *(v5)* |
| `grove.seedsEarned` | number string | ≥ 0. Every heartseed ever earned. Each one gives +25% to everything (its own multiplier, stacked on the ember bonus), embers 10% stronger and 10% more embers. Past 8 heartseeds those two ember bonuses grow more slowly (they follow a logarithm). A replant grants `floor((prestige.embersEarned / 10000) ^ 0.3)`. *(v5)* |
| `grove.replants` | integer | ≥ 0. *(v5)* |
| `grove.perks.<perkId>` | integer | 0 to the perk's `maxLevel` (see `src/data/grove.json`). Unknown perks are dropped. *(v5)* |
| `orders.open[]` | list | Up to 3 visitor orders: `{ id, who, why, item, qty, left }`. `item` must be a known item, `qty` 1 to 1e15, `left` is seconds until the visitor gives up (0–2700). An order for an unknown item is dropped; other bad values are clamped. Added without a version bump: a save without it just starts with no orders. |
| `orders.nextId` | integer | Id for the next order. |
| `orders.refill` | number | Seconds of play until the next visitor turns up. |
| `orders.done` | integer | ≥ 0. Orders delivered, all time. |
| `grove.autoRekindle` | number | 0–100. With the Tireless Keeper perk, the camp rekindles itself once the embers waiting reach this share of `prestige.embersEarned` (0.5 = half). 0 = off. *(v5)* |
| `farm.plots[]` | list | Up to 14 plots: `{ crop, grown }`. `crop` is a Farming node id or `null` (bare earth); `grown` is 0–1, 1 = ripe. An unknown crop clears the plot. *(v6)* |
| `buffs[]` | list | Meals and potions working right now: `{ item, left }`. `item` must have a boost; `left` is seconds of play, 0 to 3× the item's boost length. *(v6)* |
| `expeditions.trips[]` | list | Up to 5 crews out: `{ dest, hours, left, seed }`. `dest` is a place id, `hours` is 1, 4 or 12, `left` is seconds until they're back (0 = waiting to be collected), `seed` fixes the haul. Unknown places are dropped. *(v6)* |
| `expeditions.sent` | integer | ≥ 0. Trips sent, all time. *(v6)* |
| `daily.day` | string | `YYYY-MM-DD` the tasks are for. *(v6)* |
| `daily.tasks[]` | list | Up to 3: `{ kind, skill?, target, base, claimed }`. `kind` is `xp`, `kills`, `crafts` or `taps`; `skill` only for `xp`; `base` is the counter's value when the task was set. *(v6)* |
| `daily.xp.<skillId>` | number | XP earned today in that skill. *(v6)* |
| `daily.chest` | boolean | Today's chest has been opened. *(v6)* |
| `daily.streak` | integer | ≥ 0. Days in a row the chest was opened. *(v6)* |
| `daily.lastChest` | string or null | Last day the chest was opened. *(v6)* |
| `mastery.<skillId>` | number | ≥ 0. XP earned past level 99, which sets the mastery rank. *(v7)* |
| `works.<id>` | object | A great work under way or finished: `{ stage, given }`. `stage` is how many stages stand; `given` is what's been handed over for the next one, by item. *(v7)* |
| `hunts` | object | `{ elite, next, hunting, hp, seen, slain, trophies }`. `elite` is `{ name, zone, look, trait, left, done }` or null, `next` is seconds until another turns up, and `hp` and `done` run 0 to 1. *(v7)* |
| `commissions` | object | `{ open, nextId, refill, seals, bought, done }`. `open[]` holds `{ id, who, why, items, left, seals }`; `bought.<id>` is the grade owned from the seal shop. *(v7)* |
| `found[]` | list | Item ids of the rare, epic and legendary drops ever found, for collections. *(v9)* |
| `pins[]` | list | Up to 3 goals the helpers work toward first: `{ kind, id }`. `kind` is `item`, `building` or `work`. Anything unknown, already finished, not open yet or pinned twice is dropped. *(v10)* |
| `regulars.<id>` | object | A visitor you've met: `{ served, heard }`. `served` is orders filled for them, all time; `heard` is how many parts of their story you've read, never more than those orders have opened. Ids are in `src/data/regulars.json`. Stays through every reset. *(v10)* |
| `dog.name` | string | The camp dog's name, up to 14 characters. Empty until it's been taken in. Stays through every reset. *(v10)* |

### Level vs XP

Both are stored; they're reconciled on load.

- **On Reload or Apply, while the game is running:** if you changed `level` and the XP still belongs to the old level, XP is set to the start of the new level. A few points of XP earned by helpers while you were editing don't count as an XP edit. Otherwise XP wins and the level is recalculated.
- **On a cold start (page load) where the two disagree:** whichever implies more progress wins.

### IDs

- **Skills:** `forestry`, `mining`, `fishing`, `farming`, `herbalism`, `joinery`, `smithing`, `cooking`, `brewing`, `combat`
- **Buildings:** `quarry`, `dock`, `farmstead`, `forge`, `kitchen`, `training_yard`, `herb_garden`, `brewhouse`, `fields` (max 8), `lumber_shed` (max 10), `sawmill` (max 10), `smokehouse` (max 10), `smelter` (max 10), `trail_lodge` (max 2), `watchtower` (max 10)
- **Upgrades:** `honed_axe`, `woodcutter`, `bench_apprentice`, `field_notebook`, `haggling`, `sturdy_pick`, `miner`, `fine_bait`, `angler`, `forge_hand`, `sparring`, `sharp_hoe`, `farmhand`, `iron_skillet`, `kitchen_hand`, `gathering_basket`, `herbalist`, `long_ladle`, `brewer`
- **Expedition places:** `old_road`, `barrow_fens`, `cinder_pass`, `frost_reach`, `fallen_star`, `hollow_deep`
- **Research:** `<branch>_root`, `<branch>_<path 1-3>_<depth 1-10>` and `<branch>_cap`, where branch is one of `grove`, `seam`, `water`, `bench`, `anvil`, `drums`, `hearth`, `market`. For example `grove_1_3` or `hearth_cap`.
- **Combat zones:** `briar_thicket`, `mossy_barrows`, `cinder_flats`, `frostfang_pass`, `starfall_crater`, `hollow_spire`, then `deepwild_1`, `deepwild_2`, …
- **Gathering nodes, items and recipes:** listed in `src/data/skills.json`, `src/data/items.json` and `src/data/recipes.json`
- **Deepwild items, nodes and recipes:** `deep_<skill>_<tier>`, generated past the hand-made tiers: `deep_forestry_3` (logs), `deep_mining_3` (ore), `deep_fishing_3` (fish), `deep_joinery_3` (planks), `deep_smithing_3` (bars). Tier 1–1000.
- **Relic kinds and stats:** listed in `src/data/relics.json`
- **Trials:** `bare_hands`, `still_hands`, `lean_season`, `full_larder`, `iron_stomach`, `tight_purse`
- **Grove perks:** `golden_hour`, `deep_kindling`, `tireless`, `seedbed`, `root_memory`, `bright_coals`, `thrift`, `old_paths`, `long_night`, `wide_satchel`, `spare_hook`, `seeker`
- **Achievements:** listed in `src/data/achievements.json`. Removing one from the save takes it away; adding one grants it.

### Migrations

- **0 → 1:** sets `saveVersion`.
- **1 → 2:** adds `buildings`, `combat` and `focus`. Phase 1 saves keep all their progress and start with the new skills locked until their building is up.
- **2 → 3:** adds `prestige` and `research`, empty. The camp you're playing counts as your first run, and all the gold it has earned counts toward embers.
- **3 → 4:** adds `relics` and `trials`, empty. `stats.kills` and `stats.bestZone` are filled in from the current camp's combat record.
- **4 → 5:** adds an empty `grove`. Everything so far counts as the first glade: `prestige.cycleGold` starts at `stats.lifetimeGold`, and `stats.lifetimeEmbers` at `prestige.embersEarned`.
- **5 → 6:** adds an empty `farm`, `buffs`, `expeditions` and `daily`. The four homestead skills start locked until their building is up. Levels got about twice as slow in v6, so every skill's XP is moved onto the new curve: same level, same share of the way to the next one. A save without `combat.stamina` gets a fresh fighter.
- **6 → 7:** adds empty `works`, `hunts` and `commissions`. XP past level 99 moves into `mastery` for that skill.
- **7 → 8:** the top levels got slower (level 99 now takes about two months), so skill XP moves onto the new curve the same way as in 5 → 6, keeping every level. Mastery XP is scaled by how much dearer 99 got, so mastery ranks stay the same.
- **8 → 9:** adds `found`, the rare, epic and legendary drops you've ever picked up. Anything already in the bag counts.
- **9 → 10:** adds empty `pins`, `regulars` and `dog`. Orders filled before this don't count toward anyone's story, as nobody wrote down who they were for.

## Example

```json
{
  "saveVersion": 6,
  "game": "kindlewood",
  "lastWrittenAt": "2026-12-14T09:30:00.000Z",
  "createdAt": "2026-12-14T09:00:00.000Z",
  "lastTickAt": "2026-12-14T09:30:00.000Z",
  "gold": "1520.5",
  "skills": {
    "forestry": { "level": 12, "xp": 6100 },
    "joinery": { "level": 7, "xp": 2450 },
    "mining": { "level": 3, "xp": 400 }
  },
  "inventory": { "pine_log": "40", "birch_log": "12.5" },
  "upgrades": { "honed_axe": 5, "woodcutter": 2 },
  "selection": { "forestry": "auto", "joinery": "pine_plank" },
  "autoSell": { "pine_log": false, "pine_plank": true },
  "settings": { "notation": "letters", "floatingText": true, "particles": true },
  "stats": { "lifetimeGold": "4200", "clicks": 830, "crafts": 120, "playSeconds": 1800, "offlineSeconds": 0, "lifetimeEmbers": "40" },
  "achievements": {},
  "buildings": { "quarry": 1, "sawmill": 2 },
  "combat": { "zone": null, "progress": 0, "zoneKills": {}, "dropProgress": {}, "totalKills": 0, "stamina": 600, "rest": 0 },
  "focus": "forestry",
  "prestige": { "embers": "4", "embersEarned": "12", "rekindles": 2, "runStartedAt": "2026-12-14T08:00:00.000Z", "cycleGold": "4200" },
  "research": { "grove_root": 2, "grove_1_1": 3 },
  "relics": {
    "dust": 12, "progress": 0.31, "nextId": 3, "equipped": [1],
    "owned": [
      { "id": 1, "kind": "root_knot", "rarity": "rare", "tier": 3, "level": 2, "kept": true,
        "stats": [{ "stat": "yield_skill", "skill": "forestry", "value": 0.19 }, { "stat": "sell", "value": 0.08 }] },
      { "id": 2, "kind": "owl_feather", "rarity": "common", "tier": 1, "level": 0, "kept": false,
        "stats": [{ "stat": "drops", "value": 0.05 }] }
    ]
  },
  "trials": { "active": null, "completed": { "bare_hands": 1 } },
  "rng": 2654435769,
  "grove": { "seeds": "1", "seedsEarned": "2", "replants": 1, "perks": { "golden_hour": 1 }, "autoRekindle": 0 }
}
```

## For developers: changing the format

Bump `CURRENT_VERSION` in `src/save/migrations.ts` and add a migration from the old version. Never edit an existing migration. Then update this file.
