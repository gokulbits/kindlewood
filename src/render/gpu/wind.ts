import { Geometry, ImageSource, Mesh, Shader, Texture, UniformGroup } from "pixi.js";
import { bakeCtx } from "../bake";
import { rnd } from "../paint";

// What the ground, forest and air shaders share: one noise tile, one wind and one sun, so a
// gust that bends the grass goes on to rock the trees it reaches.

export const TILE = 512;

/** Smooth noise that repeats every `cells` cells, sampled over an n x n tile. */
function valueNoise(n: number, cells: number, seed: number): Float32Array {
  const r = rnd(seed);
  const grid = Float32Array.from({ length: cells * cells }, () => r());
  const out = new Float32Array(n * n);
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < n; y++) {
    const gy = (y / n) * cells;
    const y0 = Math.floor(gy);
    const fy = ease(gy - y0);
    const a = y0 * cells;
    const b = ((y0 + 1) % cells) * cells;
    for (let x = 0; x < n; x++) {
      const gx = (x / n) * cells;
      const x0 = Math.floor(gx);
      const fx = ease(gx - x0);
      const x1 = (x0 + 1) % cells;
      const top = grid[a + x0] + (grid[a + x1] - grid[a + x0]) * fx;
      const low = grid[b + x0] + (grid[b + x1] - grid[b + x0]) * fx;
      out[y * n + x] = top + (low - top) * fy;
    }
  }
  return out;
}

/** Blades of grass as a height map: each stroke is dark at the root and bright at the tip. */
function blades(n: number): Uint8ClampedArray {
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const g = bakeCtx(c);
  g.fillStyle = "#505050";
  g.fillRect(0, 0, n, n);
  g.lineCap = "round";
  const r = rnd(311);
  for (let i = 0; i < 2600; i++) {
    const x = r() * n;
    const y = r() * n;
    const len = 9 + r() * 13;
    const lean = (r() - 0.5) * 12;
    const v = Math.round(70 + r() * 150);
    g.strokeStyle = `rgb(${v},${v},${v})`;
    g.lineWidth = 1.6 + r() * 1.6;
    // strokes crossing the edge are drawn again on the far side so the tile repeats cleanly
    for (const ox of x < 24 ? [0, n] : x > n - 24 ? [0, -n] : [0])
      for (const oy of y < 24 ? [0, n] : [0]) {
        g.beginPath();
        g.moveTo(x + ox, y + oy);
        g.quadraticCurveTo(x + ox + lean * 0.3, y + oy - len * 0.6, x + ox + lean, y + oy - len);
        g.stroke();
      }
  }
  return g.getImageData(0, 0, n, n).data;
}

/** red: slow drifting noise. green: grass blades. blue: gritty soil. */
export function noiseTile(): Texture {
  const n = TILE;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const g = bakeCtx(c);
  const img = g.createImageData(n, n);
  const slow = [4, 8, 16, 32].map((k, i) => valueNoise(n, k, 21 + i));
  const soil = [24, 64, 160].map((k, i) => valueNoise(n, k, 71 + i));
  const grass = blades(n);
  const r = rnd(9);
  for (let i = 0; i < n * n; i++) {
    const s = slow[0][i] * 0.5 + slow[1][i] * 0.27 + slow[2][i] * 0.15 + slow[3][i] * 0.08;
    // ridges where the soil has dried and cracked, under finer grit
    const crack = 1 - Math.min(1, Math.abs(soil[0][i] - 0.5) * 9);
    const d = 0.5 + (soil[1][i] - 0.5) * 0.5 + (soil[2][i] - 0.5) * 0.55 - crack * 0.16 + (r() - 0.5) * 0.14;
    img.data[i * 4] = s * 255;
    img.data[i * 4 + 1] = grass[i * 4];
    img.data[i * 4 + 2] = d * 255;
    img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return new Texture({ source: new ImageSource({ resource: c, addressMode: "repeat", scaleMode: "linear", autoGenerateMipmaps: true }) });
}

/** Set once a frame and read by every shader here. */
export class Weather {
  readonly noise = noiseTile();
  readonly group = new UniformGroup({
    uTime: { value: 0, type: "f32" },
    /** which way shadows fall (unit vector), how far per unit of height, how strong the sun is */
    uSun: { value: new Float32Array([0.6, 0.8, 0.5, 1]), type: "vec4<f32>" },
    /** middle of the view, and half its size, in world units */
    uCam: { value: new Float32Array([0, 0, 400, 300]), type: "vec4<f32>" },
    /** colour of the light, and how low the sun sits (0 at noon, 1 at the horizon) */
    uGlow: { value: new Float32Array([1, 0.9, 0.7, 0]), type: "vec4<f32>" },
    /** what the shaded and the sunny side of the picture are multiplied by; mist rides in the first */
    uShade: { value: new Float32Array([1, 1, 1, 0]), type: "vec4<f32>" },
    uSunny: { value: new Float32Array([1, 1, 1, 0]), type: "vec4<f32>" },
    /** 2 everything, 1 the cheaper half, 0 plain */
    uLevel: { value: 2, type: "f32" },
  });

  set(time: number, sun: SunLight, cam: [number, number, number, number], level: number): void {
    const u = this.group.uniforms;
    // starts over every 100 minutes: left to grow, the motion gets jerky on phones with short floats
    u.uTime = time % 6000;
    (u.uSun as Float32Array).set([sun.x, sun.y, sun.long, sun.day]);
    (u.uCam as Float32Array).set(cam);
    (u.uGlow as Float32Array).set([...sun.color, sun.low]);
    (u.uShade as Float32Array).set([...sun.shade, sun.mist]);
    (u.uSunny as Float32Array).set(sun.sunny);
    u.uLevel = level;
  }
}

export interface SunLight {
  x: number;
  y: number;
  /** shadow length per unit of height */
  long: number;
  /** 1 by day, 0 in the dead of night */
  day: number;
  /** 0 at noon, 1 when the sun's on the horizon */
  low: number;
  color: [number, number, number];
  /** see sky.ts */
  shade: [number, number, number];
  sunny: [number, number, number];
  mist: number;
}

export const COMMON = `
uniform sampler2D uNoise;
uniform float uTime;
uniform vec4 uSun;
uniform vec4 uCam;
uniform vec4 uGlow;
uniform vec4 uShade;
uniform vec4 uSunny;
uniform float uLevel;
const vec2 WIND = vec2(0.93, 0.36);

/** How hard the wind blows at a spot, 0 to 1: gusts roll across the camp from the west. */
float gust(vec2 p) {
  float a = textureLod(uNoise, p / 1100.0 - WIND * uTime * 0.05, 0.0).r;
  float b = textureLod(uNoise, p / 430.0 - WIND * uTime * 0.12, 0.0).r;
  return smoothstep(0.46, 0.7, a * 0.62 + b * 0.38);
}
`;

export const MVP = `
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
vec4 place(vec2 w) {
  return vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(w, 1.0)).xy, 0.0, 1.0);
}
`;

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

export function weatherMesh(weather: Weather, geometry: Geometry, vertex: string, fragment: string, resources: Record<string, unknown> = {}): Mesh<Geometry, Shader> {
  const shader = Shader.from({ gl: { vertex, fragment }, resources: { weather: weather.group, uNoise: weather.noise.source, ...resources } });
  return new Mesh({ geometry, shader });
}
