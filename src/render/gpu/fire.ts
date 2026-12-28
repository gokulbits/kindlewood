import { Geometry, UniformGroup } from "pixi.js";
import type { Mesh, Shader } from "pixi.js";
import { COMMON, HEAD, MVP, weatherMesh } from "./wind";
import type { Weather } from "./wind";

// The campfire, looking down into it: embers breathing under the logs, and flames that
// climb off the wood, split into licks and lean away with the wind. All of it is worked out per pixel.
// The forge burns the same gas (FORGE): drawn smaller, over a bed of coals that a bellows blows on.

const VERT = `${HEAD}
in vec2 aPosition;
out vec2 vC;
uniform vec4 uFire;
${MVP}
#ifdef FORGE
const float SPAN = 41.0;
#else
const float SPAN = 86.0;
#endif
void main() {
  vC = aPosition;
  gl_Position = place(uFire.xy + aPosition * SPAN);
}`;

const FRAG = `${HEAD}
in vec2 vC;
out vec4 fragColor;
uniform vec4 uFire;
uniform vec4 uWhim;
${COMMON}
float n(vec2 p) { return textureLod(uNoise, p, 0.0).r; }

/** Noise read along a slant that never lands on the same line of the tile twice, so nothing climbing repeats. */
float wild(float x, float climb) { return n(vec2(x * 0.851 - climb * 0.525, x * 0.525 + climb * 0.851)); }

/** One curtain of flame seen from the front: x across, up from the wood, both in world units. Gives how much it glows. */
float curtain(float x, float up, float wide, float tall, float seed, float t, float blow) {
  // it has moods of its own: taller, lower, leaning, nearly out
  float mood = wild(seed * 7.0, t * 0.13);
  tall *= 0.55 + 0.95 * mood;
  float h = up / tall;
  if (h < -0.1 || h > 1.5) return 0.0;
  float k = max(h, 0.0);
  // the pattern is carried upward, faster the higher it gets
  float climb = up / 95.0 * (1.0 - 0.18 * k) - t * 0.52;
  x -= (blow * 16.0 + 3.0 + (wild(seed * 3.0, t * 0.09 + 0.5) - 0.5) * 46.0) * k * k;
  // big slow swings, then the small curls that ride on them
  x += (wild(x / 260.0 + seed, climb * 0.4) - 0.5) * wide * 3.0 * smoothstep(0.0, 1.1, k);
  x += (wild(x / 74.0 + seed * 2.3, climb) - 0.5) * wide * 1.5 * smoothstep(0.05, 0.8, k);
  float side = abs(x) / wide;
  // each spot along the wood sends up its own tongue, and they rise and drop
  float fuel = wild(x / 80.0 + seed * 3.7, t * 0.17) * 2.1 - 0.2;
  float f = (1.0 - side * side) * smoothstep(-0.1, 0.16, h) - k / max(fuel, 0.08) * 0.95;
  // holes and threads: gas burns only where it meets the air
  float thread = wild(x / 40.0 + seed * 5.1, climb * 1.4);
  f += (thread - 0.5) * 1.5 * smoothstep(0.0, 0.6, k);
  float fine = wild(x / 21.0 + seed * 1.3, climb * 2.1);
  float skin = smoothstep(0.0, 0.3, f) * (1.0 - 0.45 * k);
  float vein = smoothstep(0.4, 0.6, thread) * 0.55 + smoothstep(0.42, 0.62, fine) * 0.45;
  return skin * (0.16 + 0.5 * vein) * (0.45 + 0.55 * smoothstep(0.0, 0.2, h)) + smoothstep(0.3, 0.95, f) * 0.22;
}

void main() {
  float heat = uFire.z;
  float size = uFire.w;
#ifdef FORGE
  // quicker, and nowhere near the campfire in the noise, so the two never move alike
  float t = uTime * 1.7 + 31.0;
#else
  float t = uTime;
#endif
  vec2 p = vC * 86.0;
  // coals: a crust with the glow coming and going in its cracks
  float r = length(p);
#ifdef FORGE
  float coal = smoothstep(33.0, 14.0, r);
#else
  float coal = smoothstep(21.0, 5.0, r);
#endif
#ifdef FORGE
  // drawn smaller, where the grit would turn to speckle: soft patches instead
  float crust = n(p / 150.0 + 0.4);
#else
  float crust = textureLod(uNoise, p / 58.0 + 0.4, 0.0).b;
#endif
  float breath = 0.6 + 0.4 * sin(t * 1.3 + n(p / 90.0) * 14.0);
  float hot = coal * smoothstep(0.56, 0.36, crust) * (0.45 + 0.55 * breath) * (0.55 + 0.45 * heat);
#ifdef FORGE
  // the blast takes them from orange towards white
  vec3 col = mix(vec3(0.8, 0.16, 0.02), vec3(1.0, 0.66 + 0.2 * heat, 0.22 + 0.3 * heat), hot) * hot;
#else
  vec3 col = mix(vec3(0.62, 0.1, 0.02), vec3(1.0, 0.55, 0.16), hot) * hot;
#endif
  float cover = hot * 0.7;
#ifdef FORGE
  // left alone the bed dulls, and the flames show against it; a blast wakes it up
  // towards a deep red: plain shade over lit coals comes out olive
  float dull = coal * (0.95 - 0.8 * heat);
  col += vec3(0.36, 0.07, 0.01) * max(dull - cover, 0.0);
  cover = max(cover, dull);
#endif

  // Flames are thin sheets of burning gas you can see through. Five curtains stand one behind
  // another across the wood, and a pixel adds up the glow of all the ones in front of it.
  float reach = size * (0.55 + 0.45 * heat);
  float glow = 0.0;
  if (abs(p.x) < 60.0 && p.y < 24.0) {
#ifdef FORGE
    // down in its stone rim the wind barely gets at it
    float blow = gust(uFire.xy) * 0.3 + uWhim.y * 0.5;
    const float BASE = 11.0, ACROSS = 9.0, DEEP = 4.0, WIDE = 12.0, TALL = 60.0;
#else
    float blow = gust(uFire.xy) + uWhim.y;
    const float BASE = 5.0, ACROSS = 4.0, DEEP = 4.0, WIDE = 17.0, TALL = 50.0;
#endif
    for (int i = 0; i < 5; i++) {
      float k = float(i) - 2.0;
      float mid = 1.0 - 0.13 * k * k;
      // the middle ones are widest and tallest
      glow += curtain(p.x - (sin(k * 2.2) * ACROSS + uWhim.w * (1.0 - 0.3 * k)) * reach, BASE + k * DEEP * reach - p.y, WIDE * uWhim.z * reach * mid, TALL * uWhim.x * reach * mid, 0.17 + 0.23 * float(i), t, blow);
    }
  }
  // never cut off by the edge of the picture
  glow *= smoothstep(84.0, 66.0, -p.y);
  // thin gas shows red, deep gas runs through orange to yellow
#ifdef FORGE
  // forced air: deeper and hotter, white at the heart
  glow *= 1.1;
  vec3 flame = 1.0 - exp(-glow * vec3(3.2, 1.45, 0.42));
#else
  vec3 flame = 1.0 - exp(-glow * vec3(3.0, 1.12, 0.24));
#endif
  float a = 1.0 - exp(-glow * 2.2);
  col = col * (1.0 - a) + flame;
  cover = max(cover, a * 0.92);

  // warm light on what's around it, dying away before the edge of the picture
  float d = length(vC);
  float halo = pow(max(0.0, 1.0 - d), 2.4) * (0.15 + 0.1 * heat) * uWhim.x;
  col += vec3(1.0, 0.42, 0.12) * halo * (1.0 - a);
  fragColor = vec4(col, cover);
}`;

/** Something that wanders: it picks a new place at odd moments and drifts there. */
class Whim {
  at: number;
  private to: number;
  private left = 0;
  constructor(
    private pick: () => number,
    private wait: [number, number],
    /** share of the way it goes in a second */
    private quick: number,
  ) {
    this.at = this.to = pick();
  }
  step(dt: number): number {
    this.left -= dt;
    if (this.left <= 0) {
      this.to = this.pick();
      this.left = this.wait[0] + Math.random() * (this.wait[1] - this.wait[0]);
    }
    return (this.at += (this.to - this.at) * (1 - Math.exp(-this.quick * dt)));
  }
}

const about = (mid: number, by: number) => () => mid + (Math.random() + Math.random() - 1) * by;

export class Fire {
  readonly mesh: Mesh<Geometry, Shader>;
  private set_: UniformGroup;
  // mostly it just varies; now and then a log catches and it flares, or it sinks for a moment
  private surge = new Whim(() => (Math.random() < 0.14 ? 1.3 + Math.random() * 0.15 : Math.random() < 0.14 ? 0.68 : about(0.98, 0.2)()), [0.35, 2.2], 3.2);
  private lean = new Whim(about(0, 0.7), [0.8, 3.5], 1.4);
  private spread = new Whim(about(1, 0.22), [0.7, 3], 1.8);
  private shift = new Whim(about(0, 6), [0.6, 2.8], 1.6);

  constructor(weather: Weather, x: number, y: number, forge = false) {
    this.set_ = new UniformGroup({
      uFire: { value: new Float32Array([x, y, 1, 1]), type: "vec4<f32>" },
      /** how strong it is this moment, how far it leans, how broad, and which side burns best */
      uWhim: { value: new Float32Array([1, 0, 1, 0]), type: "vec4<f32>" },
    });
    const geometry = new Geometry({ attributes: { aPosition: new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]) } });
    const variant = (src: string) => (forge ? src.replace(HEAD, () => `${HEAD}#define FORGE\n`) : src);
    this.mesh = weatherMesh(weather, geometry, variant(VERT), variant(FRAG), { fire: this.set_ });
  }

  /** How strong it is at the moment, about 1. The light it throws goes by this too. */
  get strength(): number {
    return this.surge.at;
  }

  /** How fiercely it burns, 0 to 1, and how big it's grown. */
  burn(heat: number, size: number, dt: number): void {
    const u = this.set_.uniforms.uFire as Float32Array;
    u[2] = heat;
    u[3] = size;
    (this.set_.uniforms.uWhim as Float32Array).set([this.surge.step(dt), this.lean.step(dt), this.spread.step(dt), this.shift.step(dt)]);
  }
}
