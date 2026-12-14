// Values that can't happen in real play. A sealed save should never trip these; if one does,
// the key was dug out and a save forged, so the impossible part is pulled back into range.
import { config } from "../engine/content";
import { computeMods } from "../engine/modifiers";
import { D } from "../engine/num";
import type { GameState } from "../engine/state";
import type { SaveIssue } from "./schema";

export function enforcePlausible(s: GameState): SaveIssue[] {
  const issues: SaveIssue[] = [];
  // every coin comes through addGold, which also counts it in lifetimeGold; only a run's
  // starting gold skips that
  const start = D(config.startingGold).add(computeMods(s).get("startGold"));
  const maxGold = s.stats.lifetimeGold.add(start);
  if (s.gold.gt(maxGold.mul(1.0001).add(1))) {
    issues.push({ path: "gold", message: `more than was ever earned, cut to ${maxGold.floor().toString()}` });
    s.gold = maxGold.floor();
  }
  if (s.prestige.cycleGold.gt(s.stats.lifetimeGold.mul(1.0001).add(1))) {
    issues.push({ path: "prestige.cycleGold", message: "more than lifetime gold, cut to match" });
    s.prestige.cycleGold = s.stats.lifetimeGold;
  }
  return issues;
}
