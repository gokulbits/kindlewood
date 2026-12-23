// A background thread that sculpts one sprite at a time (see carving.ts).
import { carve } from "./carve";
import type { Job } from "./carve";

self.onmessage = (e: MessageEvent<Job>) => {
  const done = carve(e.data);
  const pics = [done.pic, done.leaves, done.form].filter((p) => p !== undefined);
  self.postMessage(done, { transfer: pics.map((p) => p.data.buffer) });
};
