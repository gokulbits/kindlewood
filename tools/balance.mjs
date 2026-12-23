// Checks the game's balance against tests/balance/targets.json, or tunes the per-skill XP pace.
//
//   npm run balance                      play all three simulations and check them
//   npm run balance -- --only curve      just one: curve, rekindle or replant (or a list, a,b)
//   npm run balance -- --set xpLateStretch=3 --set prestige.emberExponent=0.45
//                                        try config.json values without editing the file
//   npm run balance -- --save            keep on-target results as the baseline later runs compare with
//   npm run balance:tune                 find the xpPace that brings every skill to 99 together
//   npm run balance:tune -- --write      ...and put it in config.json
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { createServer } from "vite";

const root = fileURLToPath(new URL("..", import.meta.url));
const CONFIG = `${root}src/data/config.json`;
const BASELINE = `${root}tests/balance/baseline.json`;

/** The game's TypeScript, loaded through Vite the way the game itself is. */
async function withGame(use) {
  const vite = await createServer({
    root,
    configFile: false,
    appType: "custom",
    logLevel: "error",
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, watch: null, ws: false, hmr: false },
  });
  try {
    return await use((path) => vite.ssrLoadModule(path));
  } finally {
    await vite.close();
  }
}

function setPath(obj, path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  for (const k of keys) {
    obj = obj?.[k];
    if (typeof obj !== "object" || obj === null) throw new Error(`No "${path}" in config.json`);
  }
  if (!(last in obj)) throw new Error(`No "${path}" in config.json`);
  obj[last] = value;
}

/** Run one simulation on its own thread, with any config changes applied before the engine loads. */
function simulate(sim, days, set = {}) {
  return new Promise((resolve, reject) => {
    const w = new Worker(fileURLToPath(import.meta.url), { workerData: { sim, days, set } });
    w.once("message", resolve);
    w.once("error", reject);
    w.once("exit", (code) => code && reject(new Error(`The ${sim} simulation stopped (exit ${code})`)));
  });
}

if (!isMainThread) {
  const { sim, days, set } = workerData;
  const result = await withGame(async (load) => {
    const config = (await load("/src/data/config.json")).default;
    for (const [path, value] of Object.entries(set)) setPath(config, path, value);
    return (await load("/tests/balance/sims.ts"))[`${sim}Sim`](days);
  });
  parentPort.postMessage(result);
} else {
  // a bad flag deserves one line, not a stack trace
  process.on("uncaughtException", (e) => {
    console.error(e.message);
    process.exit(2);
  });
  const { values: opt, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      only: { type: "string" },
      set: { type: "string", multiple: true, default: [] },
      save: { type: "boolean", default: false },
      write: { type: "boolean", default: false },
      rounds: { type: "string", default: "3" },
      runs: { type: "string", default: String(Math.max(3, Math.min(6, availableParallelism() - 2))) },
    },
  });
  const config = JSON.parse(readFileSync(CONFIG, "utf8"));
  const set = {};
  for (const x of opt.set) {
    const i = x.indexOf("=");
    if (i < 1) throw new Error(`--set wants name=value, got "${x}"`);
    set[x.slice(0, i)] = JSON.parse(x.slice(i + 1));
    setPath(config, x.slice(0, i), set[x.slice(0, i)]);
  }
  await withGame(async (load) => {
    const R = await load("/tests/balance/report.ts");
    const targets = (await load("/tests/balance/targets.json")).default;
    if (positionals[0] === "tune") await tune(R, targets);
    else await run(R, targets);
  });

  async function run(R, targets) {
    const sims = (opt.only ?? "curve,rekindle,replant").split(",");
    for (const s of sims) if (!["curve", "rekindle", "replant"].includes(s)) throw new Error(`No simulation called "${s}"`);
    if (opt.save && opt.set.length) throw new Error("--save keeps a baseline for the real config, so it can't go with --set");
    console.log(`Playing ${sims.map((s) => `${s} (${targets[s].days} days)`).join(", ")}. This takes several minutes.\n`);
    const results = {};
    await Promise.all(
      sims.map(async (s) => {
        const t = Date.now();
        results[s] = await simulate(s, targets[s].days, set);
        console.log(`  ${s} done in ${Math.round((Date.now() - t) / 1000)}s`);
      }),
    );
    const base = existsSync(BASELINE) ? JSON.parse(readFileSync(BASELINE, "utf8")) : undefined;
    console.log(`\n${R.report(results, base)}`);
    const off = R.check(results).some((c) => !c.ok);
    if (opt.save && off) console.log("\nNot saved: a baseline has to be on target.");
    else if (opt.save) {
      writeFileSync(BASELINE, `${JSON.stringify({ ...base, ...results }, (_, v) => (typeof v === "number" ? Number(v.toPrecision(5)) : v), 1)}\n`);
      console.log("\nSaved as the baseline.");
    }
    if (off) process.exitCode = 1;
  }

  async function tune(R, targets) {
    const goal = targets.tune.day99;
    const skills = JSON.parse(readFileSync(`${root}src/data/skills.json`, "utf8")).map((k) => k.id);
    let pace = Object.fromEntries(skills.map((id) => [id, config.xpPace[id] ?? 1]));
    const ids = Object.keys(pace);
    const days = targets.curve.days;
    const [rounds, runs] = [Number(opt.rounds), Number(opt.runs)];
    let best = null;
    const consider = (p, c) => {
      const miss = R.worstMiss(c, ids, goal);
      if (!best || miss < best.miss) best = { pace: p, curve: c, miss };
    };
    let spread = 0.2;
    const [tried, seen] = [[], []];
    for (let r = 1; r <= rounds; r++) {
      // the current best guess runs too, so every round also checks the last one's answer
      const trials = [pace, ...R.paceTrials(pace, runs - 1, spread)];
      const curves = await Promise.all(trials.map((p) => simulate("curve", days, { ...set, xpPace: p })));
      trials.forEach((p, i) => consider(p, curves[i]));
      console.log(`Round ${r} of ${rounds}: the best so far has its furthest skill ${best.miss.toFixed(1)} days from day ${goal}.`);
      tried.push(...trials);
      seen.push(...curves);
      pace = R.nextPace(tried, seen, goal, spread);
      spread /= 2;
    }
    consider(pace, await simulate("curve", days, { ...set, xpPace: pace }));
    console.log(`\n${R.report({ curve: best.curve })}\n\nxpPace: ${JSON.stringify(best.pace, null, 2)}`);
    if (opt.write) {
      const file = JSON.parse(readFileSync(CONFIG, "utf8"));
      file.xpPace = best.pace;
      writeFileSync(CONFIG, `${JSON.stringify(file, null, 2)}\n`);
      console.log("\nWritten to src/data/config.json. Run npm run balance to check rekindles and replants too.");
    } else console.log("\nNothing was changed. Add -- --write to put this in config.json.");
  }
}
