// Where the camp dog goes: a spot beside whatever it's noticed, somewhere warm at night, and its
// own rounds when there's nothing to tell you.
import type { Errand } from "../engine/dog";
import type { GameState } from "../engine/state";
import { skillById, skills } from "../engine/content";
import { workById } from "../engine/works";
import { skillUnlocked } from "../engine/sim";
import type { Pt } from "./body";
import type { Place, Pose } from "./companion";
import { HUB } from "./layout";
import { noise } from "./relief";

/** A step back from each station and great work, clear of anyone working and of a tap meant for it. */
const BESIDE: Record<string, [number, number]> = {
  forestry: [410, 324], joinery: [836, 330], mining: [404, 600], fishing: [626, 738], smithing: [820, 572],
  farming: [150, 512], herbalism: [112, 88], cooking: [1096, 462], brewing: [1106, 98], combat: [614, 126],
  lighthouse: [820, 936], greenhouse: [92, 934], watchtower: [838, -72], hall: [1122, 900],
};

const place = (key: string, x: number, y: number, to: Pt, pose: Pose): Place => ({ key, x, y, pose, face: Math.atan2(to.y - y, to.x - x) });
const FIRESIDE = place("fire", 652, 474, HUB, "curl");

/** Beside a station, or looking off toward where it will be. */
function beside(s: GameState, key: string, id: string, pose: Pose): Place {
  const work = workById.get(id);
  const at = work ?? skillById.get(id)?.station ?? HUB;
  const [x, y] = BESIDE[id] ?? [HUB.x, HUB.y + 90];
  if (work ? s.works[id] : skillUnlocked(s, id)) return place(key, x, y, at, pose);
  const a = Math.atan2(at.y - HUB.y, at.x - HUB.x);
  return place(key, HUB.x + Math.cos(a) * 150, HUB.y + Math.sin(a) * 150, at, pose);
}

/** At the edge of the trees, deciding about you. */
export const STRAY = place("stray", 436, 446, HUB, "sit");

export function haunt(s: GameState, e: Errand | null, night: boolean, time: number, visitor: (slot: number) => Pt): Place {
  if (e) {
    const key = `${e.why}|${"slot" in e ? e.slot : "id" in e ? e.id : ""}`;
    if ((e.why === "order" || e.why === "story") && e.slot >= 0) {
      // at the visitor's side, a little behind
      const v = visitor(e.slot);
      return place(key, HUB.x + (v.x - HUB.x) * 1.36 - 10, HUB.y + (v.y - HUB.y) * 1.4 + 6, v, "sit");
    }
    if (e.why === "elite") return beside(s, key, "combat", "sit");
    if (e.why === "crops") return beside(s, key, "farming", "sit");
    if (e.why === "pin") return beside(s, key, e.kind === "work" ? e.id : (skills.find((k) => k.requires?.building === e.id)?.id ?? s.focus), "sit");
    // back from the trail with the crew, by the tent
    if (e.why === "crew") return place(key, 616, 330, { x: 604, y: 240 }, "sit");
    return place(key, 562, 508, HUB, "sit");
  }
  if (night) return FIRESIDE;
  // a new idea every so often
  const turn = Math.floor(time / 34);
  const rounds: Place[] = [
    { ...FIRESIDE, pose: "sit" },
    beside(s, `with|${s.focus}`, s.focus, "sit"),
    place("logs", 462, 508, { x: 495, y: 470 }, "stand"),
    FIRESIDE,
    beside(s, `with|${s.focus}`, s.focus, "sit"),
    place("tent", 716, 356, { x: 690, y: 320 }, "stand"),
    place("sun", 540, 492, HUB, "curl"),
  ];
  const next = rounds[turn === 0 ? 0 : Math.floor(noise(turn * 7.31, 3.7) * 0.999 * rounds.length)];
  return { ...next, key: `${next.key}|${next.pose}` };
}
