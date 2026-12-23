// The big sculptures (trees, rocks, enemies) take a second or two of work between them, so they're
// shared out between background threads while the ground is being painted.
import { carve } from "./carve";
import type { Carved, Job } from "./carve";

export function carveAll(jobs: Job[]): Promise<Carved[]> {
  const queue = [...jobs];
  const done: Carved[] = [];
  const slow = async () => {
    // no threads here, or they broke: do what's left on this one
    const have = new Set(done.map((d) => d.name));
    for (const j of jobs) if (!have.has(j.name)) done.push(carve(j));
    return done;
  };
  if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") return slow();

  return new Promise<Carved[]>((resolve) => {
    const crew: Worker[] = [];
    let over = false;
    const finish = (result: Promise<Carved[]>) => {
      if (over) return;
      over = true;
      for (const w of crew) w.terminate();
      resolve(result);
    };
    // leave a core for the page itself
    const hands = Math.min(4, jobs.length, Math.max(1, (navigator.hardwareConcurrency || 4) - 1));
    try {
      for (let i = 0; i < hands; i++) {
        const w = new Worker(new URL("./carver.ts", import.meta.url), { type: "module" });
        crew.push(w);
        const next = () => {
          const j = queue.shift();
          if (j) w.postMessage(j);
        };
        w.onmessage = (e: MessageEvent<Carved>) => {
          if (over) return;
          done.push(e.data);
          if (done.length === jobs.length) finish(Promise.resolve(done));
          else next();
        };
        w.onerror = () => finish(slow());
        next();
      }
    } catch {
      finish(slow());
    }
  });
}
