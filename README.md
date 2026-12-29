<div align="center">

# 🔥 Kindlewood

**An idle game about a woodland camp that keeps working while you're away.**

Chop, mine, fish, farm and forage. Craft, cook and brew. Send a fighter into the wilds.
Then burn it all down for embers and build it back stronger.

[![Play now](https://img.shields.io/badge/play-kindlewoods.netlify.app-ff7a2a?logo=netlify&logoColor=white)](https://kindlewoods.netlify.app)
![Version](https://img.shields.io/badge/version-0.2.0-blue)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![PixiJS](https://img.shields.io/badge/WebGL-PixiJS-E34F26)
![PWA](https://img.shields.io/badge/PWA-installable%20%C2%B7%20offline-5A0FC8?logo=pwa&logoColor=white)
![Platform](https://img.shields.io/badge/platform-browser%20%C2%B7%20desktop%20%C2%B7%20mobile-2ea44f)

<img src="docs/screenshots/camp.jpg" alt="The camp at dusk: a fire lighting the trails between the pine, the workbench and the arena, where the fighter is on an elite hunt, with the elite's hunt card open in the side panel" width="800">

**[▶ Play in your browser](https://kindlewoods.netlify.app)**

[Features](#features) · [Screenshots](#screenshots) · [How to play](#how-to-play) · [Controls](#controls) · [Getting started](#getting-started) · [Development](#development) · [Contributing](#contributing)

</div>

---

## Table of contents

- [About](#about)
- [Features](#features)
- [Screenshots](#screenshots)
- [How to play](#how-to-play)
- [Controls](#controls)
- [Getting started](#getting-started)
- [Development](#development)
- [Saves and privacy](#saves-and-privacy)
- [Contributing](#contributing)
- [Acknowledgements](#acknowledgements)
- [License](#license)

## About

Kindlewood is a browser idle game played on a detailed, top-down map of a camp in the woods. Every station on the map is a skill. Tap the tree and you chop logs; tap the forge and you smelt bars. Hire helpers and each station runs on its own, even with the tab closed. The ten skills feed into each other, so the camp slowly grows from one pine tree and a workbench into a working village.

There's no account, no server and no ads. The game runs entirely in your browser, saves locally, installs as an app and plays offline. While you're online it asks the site it came from what time it is, and nothing else.

## Features

- **10 skills that feed each other:** Forestry, Mining, Fishing, Farming and Herbalism gather. Joinery, Smithing, Cooking and Brewing craft. Combat spends what the rest make. Every skill goes to level 99, and past level 86 the gathering skills keep opening endless Deepwild resource tiers.
- **A camp that grows:** a station only appears on the map once you build it. After that, log piles, ore carts, a longer dock, banners and training dummies show up as you upgrade it, and workers carry tools in the colour of your best metal.
- **A living map:** the camp follows your real clock from sunny afternoons to lantern-lit nights, with soft shadows, firelight, water shimmer and a lighthouse beam sweeping the dark.
- **Idle and offline progress:** helpers keep working while you're gone, for up to 8 hours (longer with perks). A summary greets you when you're back.
- **Auto-battle combat:** six hand-made zones and the endless Deepwild past them, with terrain hazards to gear up against, boss fights you can dodge, rest breaks, and rare, epic and legendary drops.
- **Relics:** random-stat trinkets from fights. Equip, upgrade, fuse and salvage them.
- **A farm and a kitchen:** crops grow on their own clock, meals make the fighter tougher and potions boost the camp.
- **Something every session:** visitor orders at the campfire, crews sent on 1–12 hour trips, three daily tasks with a streak, surprise camp events, and bonuses that change with the time of day and the calendar.
- **Company:** fourteen regulars with stories that open as you fill their orders, a shelf for the keepsakes they leave, and a stray dog that sits by whatever's waiting for you once you've given it a name.
- **Pinned goals:** pin the next thing you want, see what's holding it up, and the helpers work toward it first.
- **Past level 60 and 99:**
  - **Mastery:** XP past 99 keeps going into up to 50 mastery ranks per skill, each a small boost that stays through every reset.
  - **Great works:** a lighthouse, a glasshouse, a watchtower and a great hall, each raised in three stages from huge amounts of goods, gold and elite trophies.
  - **Elite hunts:** at Combat 60, a named elite turns up every few hours. Each one has a trait that only the right meal or potion gets around.
  - **Collections:** find a zone's rare, epic and legendary drop to finish its set. Each of the seven sets gives a lasting bonus, and finishing all of them adds +25% to everything.
  - **Master commissions:** patrons ask for several of your best goods at once and pay seals, which buy master tools and decorations for the camp.
- **Two layers of prestige:**
  - **Rekindle** the camp for embers and spend them on a 256-node research tree.
  - Later, **Replant** for heartseeds and 12 permanent Grove perks.
  - Six **Trials** and 91 achievements add more on top.
- **Plays anywhere:** a side panel on desktop and a bottom sheet on phones, and either one tucks away to show the whole map. It installs as an app, runs with no connection, updates itself, and picks a graphics level that keeps the map smooth on the device it's on.

## Screenshots

<table>
  <tr>
    <td colspan="2"><img src="docs/screenshots/map.jpg" alt="The whole camp on a sunny afternoon with the side panel hidden: a forest clearing with trails between the stations, and the pull tab on the right edge"><br><sub><b>Hide the panel</b> with the pull tab on its edge and the whole camp fills the screen.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/combat.jpg" alt="The fighter facing a Meteor Wyrm among the crystals of Starfall Crater, with the Combat panel open"><br><sub><b>Combat:</b> the fighter clears zones on their own. Every zone has a hazard to gear up for.</sub></td>
    <td width="50%"><img src="docs/screenshots/farm.jpg" alt="Farmhands in straw hats hoeing and harvesting a fenced wheat field, with the Farming panel open"><br><sub><b>The homestead:</b> farmhands plant, tend and harvest on their own clock.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/away.jpg" alt="The While you were away summary with gold, skill levels and items gathered"><br><sub><b>While you were away:</b> what the camp did, skill by skill.</sub></td>
    <td width="50%" align="center">
      <img src="docs/screenshots/phone.jpg" alt="Kindlewood on a phone at dusk, with the Great works list open in the bottom sheet under the campfire, the Workbench and the Kitchen" width="150">
      <img src="docs/screenshots/phone-map.jpg" alt="Kindlewood on a phone at dusk with the sheet tucked down to its tab row, showing an elite hunt, the Watchtower, the pond and the Lighthouse around the campfire" width="150"><br>
      <sub><b>On a phone:</b> swipe the sheet down to its tabs to see the whole camp.</sub>
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center"><b>Past level 60</b></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/hunt.jpg" alt="The fighter battling Ironbristle the Unbroken, an elite Hollow Knight, in the arena at dusk, with the elite's trait and counter boosts in the Combat panel"><br><sub><b>Elite hunts:</b> a named elite turns up every few hours. Eat or drink the counter to its trait, then go after it for a trophy.</sub></td>
    <td width="50%"><img src="docs/screenshots/works.jpg" alt="The finished Lighthouse sweeping its beam across the pond at night, with the Great works list open in Build"><br><sub><b>Great works:</b> a lighthouse, a glasshouse, a watchtower and a great hall, raised stage by stage with goods, gold and trophies.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/commissions.jpg" alt="The campfire at night ringed with glowing lanterns, banners and a statue, with a visitor's order, a master commission and the seal shop open in Orders"><br><sub><b>Master commissions:</b> patrons pay seals for your best goods. Seals buy master tools and lanterns, banners and a statue for the camp.</sub></td>
    <td width="50%"><img src="docs/screenshots/mastery.jpg" alt="The Smithing card at level 99 with a mastery rank bar, and smiths striking a hot bar at the Forge, with its star rank under it on the map"><br><sub><b>Mastery:</b> past level 99, XP goes into mastery ranks, shown as stars under each station.</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/regulars.jpg" alt="Three visitors warming their hands at the campfire, the dog sitting by with a mark over its head, a shelf of keepsakes behind a red banner, and the Neighbours list open in Orders"><br><sub><b>Company:</b> the regulars tell you their stories a part at a time and leave keepsakes for the shelf, and the dog sits by whatever's waiting for you.</sub></td>
  </tr>
</table>

## How to play

1. **Tap the tree** to chop logs. Every tap gives materials and XP.
2. **Sell** what you don't need from **Stock**, or tick auto-sell.
3. **Spend gold:** tools and helpers in the **Shop**, new stations in **Build**.
4. **Pick what to work on** in the Skills panel, or press **Best** and the game chooses for you.
5. **Hire helpers** so a skill runs without you. Each skill gets more helper slots as it levels.
6. **Come back later** and collect what the camp made.

Once skills reach 60 there's more to chase: elite hunts on the Combat card, great works in **Build**, and master commissions in **Orders**. At 99, XP keeps going into mastery ranks.

Around the first hour you'll be able to **rekindle**: start the camp over in exchange for embers, which make everything faster forever.

New players get a How to play guide on their first visit. The **?** button in the top bar opens it again any time.

## Controls

| Action | Mouse and keyboard | Touch |
| --- | --- | --- |
| Work a station | Click it | Tap it. Each finger counts, so two thumbs tap twice as fast |
| Look around | Drag empty ground | Drag empty ground |
| Zoom | Mouse wheel, the `+` / `−` buttons, or the `+` `-` keys | Pinch on empty ground, or the `+` / `−` buttons |
| Fit the whole camp | `0`, or the frame button | The frame button |
| Dodge a boss | Click the arena during its red wind-up | Tap the arena |
| Grab a camp event | Click it before its ring runs out | Tap it |
| Close a dialog | `Esc` | Tap outside it |
| Hide or show the panel | Click the tab on the panel's left edge | Tap or swipe the handle on top of the panel, or tap the open tab |

## Getting started

The quickest way to play is **[kindlewoods.netlify.app](https://kindlewoods.netlify.app)**. To run your own copy:

### Prerequisites

- [Node.js](https://nodejs.org) 20.19 or newer (22 recommended)
- npm, which comes with Node.js

### Install and run

```bash
git clone https://github.com/gokulbits/kindlewood.git
cd kindlewood
npm install
npm run dev
```

Then open **http://localhost:5230** and start chopping.

### Build and host

```bash
npm run build      # the release build, in dist/
npm run preview    # try that build on http://localhost:5231
```

`dist/` is a static site that works from any subpath, so you can put it on GitHub Pages, Netlify or any other static host. It's a PWA: players can install it from the browser or from **Settings → App**, and it plays offline. Each release gets its own cache. A new version downloads in the background, and open games reload into it on their own after a short notice.

## Development

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on :5230. Add `?debug` for an fps counter, or `?stress` for a particle stress test |
| `npm run build` | Type-check and build the release site into `dist/` |
| `npm run build:qa` | The same build with a test hook (`window.kindlewood`) for poking at it in the browser. Never ship it |
| `npm run preview` | Serve `dist/` on :5231 (the service worker only runs in a build) |
| `npm test` | Engine, save and content tests (Vitest) |
| `npm run test:e2e` | Browser tests with Playwright and Microsoft Edge, on their own port (:5232) and profile |
| `npm run typecheck` | TypeScript only |
| `npm run balance` | Play months of the game with a bot and check the pacing against its targets |
| `npm run balance:tune` | Work out the XP pace that brings every skill to 99 together |

The dev server, the preview and the browser tests each run on a different port, so each keeps its own save. Testing never touches the camp you actually play.

### Balance simulator

A bot plays two months of the game, a week of rekindling and three weeks of replanting, then checks the result against the targets in `tests/balance/targets.json`:

```bash
npm run balance                               # everything, side by side; takes several minutes
npm run balance -- --only curve               # just one: curve, rekindle or replant
npm run balance -- --set autoHoldSeconds=40   # try a config value without editing the file
npm run balance:tune -- --write               # re-pace every skill and save it to config.json
```

Anything off target is marked `OFF`, with what a stuck skill was waiting for. Run it after any change to content or balance; [DEVELOPMENT.md](DEVELOPMENT.md#rebalancing) walks through a full pass.

### Tech stack

- **Language and build:** TypeScript and [Vite](https://vite.dev).
- **Rendering:** [PixiJS](https://pixijs.com) on WebGL. Every sprite is sculpted and lit in code, with no image assets. The art is written against Canvas 2D, and a small bridge turns it into GPU geometry.
- **Numbers:** [break_infinity.js](https://github.com/Patashu/break_infinity.js) for very large values.
- **Saves:** [zod](https://zod.dev) validation, versioned migrations, and a signed save format.
- **Tests:** [Vitest](https://vitest.dev) and [Playwright](https://playwright.dev).

### Project structure

```
src/
  data/      all game content as JSON: skills, items, recipes, buildings, zones, research, perks
  engine/    the simulation: one advance(state, dt) for both live play and offline catch-up
  save/      sealed saves, validation, migrations and backups
  render/    the top-down scene, sprite atlas and station art; gpu/ holds the WebGL bridge
  ui/        the panels, dialogs and guide
  sw.js      the service worker template
tests/       unit tests and the balance-simulating bot
e2e/         browser tests
tools/       the balance command, and Python generators for the larger data files and app icons
docs/        screenshots for this README
```

New trees, recipes, zones and perks are JSON edits and need no code. Before changing content, saves or balance, read **[DEVELOPMENT.md](DEVELOPMENT.md)**. It covers which data files are generated, how to keep old saves working, and the balance targets the simulator checks against.

### More docs

- [DEVELOPMENT.md](DEVELOPMENT.md): rules for changing the game without breaking it for existing players.
- [SAVE_FORMAT.md](SAVE_FORMAT.md): what a save holds and how old versions are migrated.
- [CHANGELOG.md](CHANGELOG.md): how the game was built, phase by phase.

## Saves and privacy

The camp saves to your browser every 30 seconds and whenever you leave the page. Nothing is sent anywhere: there's no account, no analytics and no server. Saves are sealed against hand-editing. Use **Settings → Export / import** to move your camp to another browser or keep a backup, and **Keep my save safe** asks the browser not to clear it.

## Contributing

Bug reports, balance feedback and pull requests are welcome.

- **Found a bug?** [Open an issue](https://github.com/gokulbits/kindlewood/issues) with what happened, what you expected, and your browser and device. An exported save helps a lot.
- **Sending a pull request?**
  1. Fork the repo and create a branch from `main`.
  2. Read [DEVELOPMENT.md](DEVELOPMENT.md), especially before you touch saves or balance.
  3. Make sure `npm run typecheck`, `npm test` and `npm run test:e2e` pass.
  4. If you change content or balance, run `npm run balance` and include its output.
  5. Add a line to [CHANGELOG.md](CHANGELOG.md) and keep each PR to one change.

## Acknowledgements

- [PixiJS](https://pixijs.com) for the WebGL renderer.
- [break_infinity.js](https://github.com/Patashu/break_infinity.js) for big numbers.
- [zod](https://zod.dev) for save validation.
- Everyone who has played the camp and said what felt off.

## License

Kindlewood is released under the [MIT License](LICENSE).
