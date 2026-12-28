// Movement by key poses: a handful of positions a body hits, and how it gets from each to the next.

/** Gathering speed, settling into place, or both. */
export type Ease = "in" | "out" | "both";
const EASE: Record<Ease, (k: number) => number> = { in: (k) => k ** 1.9, out: (k) => 1 - (1 - k) ** 2.4, both: (k) => k * k * (3 - 2 * k) };

/** When a pose is reached, how it's come at from the one before, and the pose. */
export type Key<P> = [number, Ease, P];

export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
export const smooth = (k: number) => k * k * (3 - 2 * k);
/** How far v is through the stretch from a to b, 0 to 1, starting and stopping gently. */
export const seg = (v: number, a: number, b: number) => smooth(clamp((v - a) / (b - a), 0, 1));

/** Keys that each change a few things about a resting pose. */
export const posed =
  <P extends object>(rest: P) =>
  (u: number, ease: Ease, p: Partial<P>): Key<P> => [u, ease, { ...rest, ...p }];

/** The pose at u, from keys in order of time. */
export function keyed<P extends object>(keys: Key<P>[], u: number): P {
  let i = 1;
  while (i < keys.length - 1 && u > keys[i][0]) i++;
  const [u0, , a] = keys[i - 1];
  const [u1, ease, b] = keys[i];
  return blend(a, b, EASE[ease](clamp((u - u0) / (u1 - u0), 0, 1)));
}

/** Part way from one pose to another. */
export function blend<P extends object>(a: P, b: P, k: number): P {
  const p = { ...a } as Record<string, number>;
  const from = a as Record<string, number>;
  const to = b as Record<string, number>;
  for (const key in p) p[key] = mix(from[key], to[key], k);
  return p as P;
}

/** A knocked thing shivering to a stop, t seconds after the knock. */
export const ring = (t: number, fast: number, dies: number) => (t < 0 ? 0 : Math.sin(t * fast) * Math.exp(-t * dies));
