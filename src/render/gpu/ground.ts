import { Buffer, BufferImageSource, BufferUsage, Container, Geometry, UniformGroup } from "pixi.js";
import type { Mesh, Renderer, RenderTexture, Shader } from "pixi.js";
import { COMMON, HEAD, MVP, weatherMesh } from "./wind";
import type { Weather } from "./wind";
import type { Wear } from "../layout";

// Paints the ground, once each time the camp changes. Soil and forest floor go down first, then
// everything lying on it, then a couple of hundred thousand blades of grass, each placed, sized
// and coloured by what the wear maps say about its spot. The GPU does it in a few milliseconds,
// so nothing repeats and nothing has to be tiled.

/** What the picture's alpha means to the shader that shows it: 1 is grass, 0 is bare ground. */
const LAND = `
uniform sampler2D uWearA;
uniform sampler2D uWearB;
uniform vec4 uMap;
vec4 wearA(vec2 p) { return textureLod(uWearA, (p - uMap.xy) * uMap.zw, 0.0); }
vec4 wearB(vec2 p) { return textureLod(uWearB, (p - uMap.xy) * uMap.zw, 0.0); }
float slow(vec2 p) { return textureLod(uNoise, p, 0.0).r; }
/** Bends a spot about, so the noise's own grid never shows as a straight edge. */
vec2 astray(vec2 p) {
  return p + (vec2(slow(p / 610.0 + 0.1), slow(p / 610.0 + 0.6)) - 0.5) * 420.0 + (vec2(slow(p / 170.0 + 0.3), slow(p / 170.0 + 0.8)) - 0.5) * 90.0;
}

/** Ragged edges come from the noise: feet don't stop at a line. */
float bareAt(vec2 p, float worn) {
  float n = slow(p.yx / 470.0) * 0.5 + slow((p + p.yx * 0.4) / 160.0 + 0.37) * 0.5;
  float f = textureLod(uNoise, p / 64.0 + 0.11, 0.0).b;
  return smoothstep(0.41, 0.6, worn + (n - 0.5) * 0.8 + (f - 0.5) * 0.3);
}

/** Leaves and needles pile up where the forest is thick enough to keep the grass down. */
float litterAt(vec2 p, float shade) {
  return smoothstep(0.34, 0.62, shade + (slow(p / 190.0 + 0.61) - 0.5) * 0.7);
}

/** Under the trees it's darker and cooler. */
vec3 shaded(float shade) {
  return mix(vec3(1.0), vec3(0.5, 0.57, 0.6), smoothstep(0.08, 0.72, shade));
}

vec3 grassTint(vec2 p, float worn, float lush, float damp) {
  vec2 s = astray(p);
  float t = (slow(s / 1150.0 + 0.2) - 0.5) * 1.9 + (slow(s / 330.0 + 0.55) - 0.5) * 1.3;
  vec3 c = mix(vec3(0.27, 0.365, 0.195), vec3(0.37, 0.435, 0.215), smoothstep(-0.45, 0.0, t));
  c = mix(c, vec3(0.485, 0.5, 0.25), smoothstep(-0.02, 0.5, t));
  // tired and yellow where it's walked on, deep green by the water and in the meadow
  c = mix(c, vec3(0.52, 0.475, 0.275), smoothstep(0.06, 0.52, worn + (slow(p / 130.0 + 0.24) - 0.5) * 0.3 * step(0.02, worn)) * 0.72);
  c = mix(c, vec3(0.3, 0.43, 0.2), lush * 0.6);
  return mix(c, vec3(0.23, 0.36, 0.18), damp * 0.5);
}
`;

const BASE_VERT = `${HEAD}
in vec2 aPosition;
out vec2 vWorld;
${MVP}
void main() {
  vWorld = aPosition;
  gl_Position = place(aPosition);
}`;

const BASE_FRAG = `${HEAD}
in vec2 vWorld;
out vec4 fragColor;
${COMMON}
${LAND}
void main() {
  vec2 p = vWorld;
  vec4 a = wearA(p);
  vec4 b = wearB(p);
  float bare = bareAt(p, a.r);
  float litter = litterAt(p, a.g) * (1.0 - bare);
  float big = slow(p / 330.0 + 0.13);
  float mid = slow(p / 104.0 + 0.7);
  float grit = textureLod(uNoise, p / 96.0, 0.0).b;
  float step_ = textureLod(uNoise, (p + vec2(1.3, 1.6)) / 96.0, 0.0).b;

  // earth: dusty where it's dry and swept, darker where it isn't
  vec3 earth = mix(vec3(0.385, 0.3, 0.215), vec3(0.6, 0.505, 0.38), smoothstep(0.34, 0.64, big * 0.45 + mid * 0.55));
  earth = mix(earth, vec3(0.655, 0.565, 0.44), smoothstep(0.72, 1.0, a.r + (mid - 0.5) * 0.7) * 0.55);
  // roots and thin turf at the ragged edge
  earth = mix(vec3(0.335, 0.295, 0.17), earth, smoothstep(0.42, 0.82, a.r + (mid - 0.5) * 0.4));
  earth *= 1.0 + (grit - 0.5) * 0.34 + (step_ - grit) * 0.5;
  float wet = b.r * smoothstep(0.36, 0.6, mid + b.r * 0.2);
  earth *= mix(vec3(1.0), vec3(0.6, 0.6, 0.63), wet);
  float black = smoothstep(0.2, 0.8, b.g + (mid - 0.5) * 1.1 + (grit - 0.5) * 0.4);
  earth = mix(earth, vec3(0.19, 0.172, 0.155) * (0.75 + grit * 0.6), black * 0.78);

  // forest floor: old leaves gone to mould, with moss on it
  vec3 mould = mix(vec3(0.225, 0.165, 0.1), vec3(0.36, 0.27, 0.165), smoothstep(0.3, 0.7, mid * 0.6 + grit * 0.4));
  mould = mix(mould, vec3(0.25, 0.3, 0.125), smoothstep(0.54, 0.66, slow(p / 240.0 + 0.9) * 0.7 + grit * 0.3) * 0.75);
  mould *= 1.0 + (grit - 0.5) * 0.5 + (step_ - grit) * 0.7;

  // between the blades you see down to their shaded feet
  vec3 turf = grassTint(p, a.r, a.b, b.r) * (0.66 + 0.26 * grit);
  vec3 col = mix(mix(turf, mould, litter), earth, bare);
  fragColor = vec4(col * shaded(a.g), (1.0 - bare) * (1.0 - litter));
}`;

const BLADE_VERT = `${HEAD}
in vec2 aPosition;
flat out vec3 vRoot;
flat out vec3 vTip;
out vec2 vC;
${COMMON}
${LAND}
${MVP}
uniform vec4 uGrid;
uint scramble(uint x) {
  x ^= x >> 16u; x *= 0x7feb352du; x ^= x >> 15u; x *= 0x846ca68bu; x ^= x >> 16u;
  return x;
}
float roll(uint x) { return float(scramble(x) & 0xffffffu) / 16777216.0; }
void main() {
  uint id = uint(gl_InstanceID);
  int across = int(uGrid.z);
  vec2 cell = vec2(float(gl_InstanceID % across), float(gl_InstanceID / across));
  float r0 = roll(id * 4u);
  float r1 = roll(id * 4u + 1u);
  float r2 = roll(id * 4u + 2u);
  float r3 = roll(id * 4u + 3u);
  vec2 p = uGrid.xy + (cell + vec2(r0, r1) * 1.7) * uGrid.w;
  vec4 a = wearA(p);
  vec4 b = wearB(p);
  float bare = bareAt(p, a.r);
  float litter = litterAt(p, a.g);
  float rim = smoothstep(0.02, 0.3, bare) * (1.0 - smoothstep(0.55, 0.95, bare));
  float cover = (1.0 - bare) * (1.0 - litter * 0.86);
  // a few sprigs hold on out in the dirt
  cover = max(cover * (1.0 - 0.25 * smoothstep(0.2, 0.45, a.r)), rim * 0.55);
  if (r2 > cover) {
    gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
    return;
  }
  // clumps: neighbours lean together and stand about as tall
  float clump = slow(p / 74.0 + 0.4);
  float swirl = slow(p / 210.0 + 0.8);
  float worn = smoothstep(0.05, 0.5, a.r) * (1.0 - rim);
  float len = (4.2 + 6.2 * r3 * r3 + 9.0 * max(0.0, clump - 0.5)) * mix(1.0, 0.5, worn) * (1.0 + a.b * 0.5 + b.r * 0.3) * (1.0 + rim * 0.25);
  float wid = 0.62 + 0.45 * r1 + 0.045 * len;
  float lean = -1.5708 + (swirl - 0.5) * 3.4 + (r0 - 0.5) * 1.5;
  float t = aPosition.y;
  vec2 dir = vec2(cos(lean), sin(lean));
  // they bow over at the tip
  float bow = (r1 - 0.5) * 1.6 + dir.x * 0.5;
  vec2 along = dir * t + vec2(-dir.y, dir.x) * bow * t * t * 0.45;
  vec2 side = vec2(-dir.y, dir.x);
  vec2 w = p + along * len + side * aPosition.x * wid * (1.0 - t * 0.75);
  vC = vec2(aPosition.x, t);
  vec3 tint = grassTint(p, a.r, a.b, b.r) * (0.87 + 0.26 * r3 + (clump - 0.5) * 0.75);
  // now and then a dry one
  if (r1 > 0.95) tint = mix(tint, vec3(0.56, 0.52, 0.31), 0.5);
  vec3 dim = shaded(a.g);
  // blades that lean toward the sun are the bright ones
  float face = 0.92 - dot(dir, vec2(0.55, 0.62)) * 0.2;
  vRoot = tint * 0.7 * dim;
  vTip = tint * 1.14 * face * dim;
  gl_Position = place(w);
}`;

const BLADE_FRAG = `${HEAD}
flat in vec3 vRoot;
flat in vec3 vTip;
in vec2 vC;
out vec4 fragColor;
void main() {
  float a = smoothstep(1.0, 0.45, abs(vC.x));
  vec3 c = mix(vRoot, vTip, smoothstep(0.0, 0.85, vC.y)) * (1.06 - 0.14 * vC.x);
  fragColor = vec4(c * a, a);
}`;

// stones, leaves, chips and straw, each a small quad with its shape worked out in the shader
const FLECK_VERT = `${HEAD}
in vec2 aPosition;
in vec4 aSpot;
in vec2 aTurn;
in vec4 aTint;
out vec2 vC;
flat out vec4 vTint;
flat out vec4 vShape;
flat out vec2 vCos;
${COMMON}
${LAND}
${MVP}
void main() {
  float cs = cos(aTurn.x);
  float sn = sin(aTurn.x);
  vec2 half_ = aSpot.zw + 1.6;
  vec2 q = aPosition * half_;
  vC = q;
  vCos = vec2(cs, sn);
  vShape = vec4(aSpot.zw, aTurn.y, fract(aSpot.x * 0.37 + aSpot.y * 0.71));
  float lit = aTurn.y > 3.5 && aTurn.y < 4.5 ? 0.0 : 1.0;
  vTint = vec4(aTint.rgb * mix(vec3(1.0), shaded(wearA(aSpot.xy).g), lit), aTint.a);
  gl_Position = place(aSpot.xy + vec2(q.x * cs - q.y * sn, q.x * sn + q.y * cs));
}`;

const FLECK_FRAG = `${HEAD}
in vec2 vC;
flat in vec4 vTint;
flat in vec4 vShape;
flat in vec2 vCos;
out vec4 fragColor;
const vec2 SUN = vec2(-0.635, -0.773);
float shape(vec2 q, vec2 h, float kind) {
  vec2 u = q / h;
  if (kind < 0.5) {
    float an = atan(u.y, u.x);
    return 1.0 - length(u) * (1.0 + 0.09 * sin(an * 3.0 + vShape.w * 9.0) + 0.06 * sin(an * 5.0 + vShape.w * 30.0));
  }
  if (kind < 1.5) return (1.0 - u.x * u.x) - abs(u.y - 0.18 * u.x * u.x);
  if (kind < 2.5) return min(1.0 - abs(u.x), 1.0 - abs(u.y + 0.3 * u.x * u.x - 0.15));
  if (kind < 3.5) return min(1.0 - abs(u.x), 1.0 - abs(u.y));
  float an = atan(u.y, u.x);
  return (0.62 + 0.38 * abs(cos(an * 2.5 + vShape.w * 6.0))) - length(u);
}
void main() {
  vec2 h = vShape.xy;
  float kind = vShape.z;
  if (kind > 3.5 && kind < 4.5) {
    // a smudge: dust, ash or a rut
    float d = length(vC / (h + 1.6));
    float a = (1.0 - smoothstep(0.1, 1.0, d)) * vTint.a;
    fragColor = vec4(vTint.rgb * a, a);
    return;
  }
  vec2 sun = vec2(SUN.x * vCos.x + SUN.y * vCos.y, -SUN.x * vCos.y + SUN.y * vCos.x);
  float s = shape(vC, h, kind);
  float edge = fwidth(s) + 0.0001;
  float a = smoothstep(0.0, edge * 1.4, s);
  // it lifts a little off the ground, so there's a thin shadow on the far side
  float under = smoothstep(0.0, 0.5, shape(vC + sun * min(1.1, h.y * 0.8), h, kind)) * 0.5;
  vec3 c = vTint.rgb;
  if (kind < 0.5) {
    vec2 n = vC / h;
    float z = sqrt(max(0.0, 1.0 - dot(n, n)));
    c *= 0.62 + 0.62 * max(0.0, dot(n, sun) * 0.62 + z * 0.62) + (vShape.w - 0.5) * 0.1;
  } else if (kind < 1.5) {
    float vein = smoothstep(0.16, 0.0, abs(vC.y / h.y - 0.18 * vC.x * vC.x / (h.x * h.x)));
    c *= 1.0 - vein * 0.28 + dot(vC / h, sun) * 0.24;
  } else if (kind < 2.5) c *= 1.0 + dot(vC / h, sun) * 0.26;
  else if (kind > 4.5) c = mix(vec3(0.86, 0.68, 0.24), c * (0.9 + 0.2 * length(vC / h)), smoothstep(0.2, 0.34, length(vC / h)));
  float k = max(a, under * (1.0 - a)) * vTint.a;
  fragColor = vec4(c * a * vTint.a, k);
}`;

export const enum Bit {
  Stone,
  Leaf,
  Chip,
  Straw,
  Smudge,
  Flower,
}

/** Floats per fleck: x, y, half length, half width, turn, kind, red, green, blue, alpha. */
export const FLECK = 10;

/** Units between blades of grass; small enough to cover, big enough to count. */
const BLADE_GAP = 3.9;

export interface Area {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export class GroundPainter {
  private meshes: Mesh<Geometry, Shader>[];
  private flecks = new Buffer({ data: new Float32Array(FLECK), usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  private litter: Geometry;
  readonly a: BufferImageSource;
  readonly b: BufferImageSource;

  constructor(
    weather: Weather,
    private area: Area,
    private res: number,
    wear: { w: number; h: number },
  ) {
    const { x0, y0, x1, y1 } = area;
    const map = () => new BufferImageSource({ resource: new Uint8Array(wear.w * wear.h * 4), width: wear.w, height: wear.h, format: "rgba8unorm", alphaMode: "no-premultiply-alpha", scaleMode: "linear" });
    this.a = map();
    this.b = map();
    const across = Math.ceil((x1 - x0) / BLADE_GAP);
    const down = Math.ceil((y1 - y0 + 12) / BLADE_GAP);
    const land = { uMap: { value: new Float32Array([x0, y0, 1 / (x1 - x0), 1 / (y1 - y0)]), type: "vec4<f32>" }, uGrid: { value: new Float32Array([x0, y0, across, BLADE_GAP]), type: "vec4<f32>" } } as const;
    const shared = { land: new UniformGroup(land), uWearA: this.a, uWearB: this.b };
    const base = new Geometry({ attributes: { aPosition: new Float32Array([x0, y0, x1, y0, x1, y1, x0, y0, x1, y1, x0, y1]) } });
    const blade = new Geometry({
      attributes: { aPosition: new Float32Array([-1, 0, 1, 0, -1, 0.5, 1, 0.5, -1, 1, 1, 1]) },
      indexBuffer: new Uint32Array([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4]),
      instanceCount: across * down,
    });
    const at = (offset: number, format: "float32x2" | "float32x4") => ({ buffer: this.flecks, format, stride: FLECK * 4, offset: offset * 4, instance: true });
    this.litter = new Geometry({
      attributes: { aPosition: new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), aSpot: at(0, "float32x4"), aTurn: at(4, "float32x2"), aTint: at(6, "float32x4") },
      indexBuffer: new Uint32Array([0, 1, 2, 0, 2, 3]),
    });
    this.meshes = [
      weatherMesh(weather, base, BASE_VERT, BASE_FRAG, shared),
      weatherMesh(weather, this.litter, FLECK_VERT, FLECK_FRAG, shared),
      weatherMesh(weather, blade, BLADE_VERT, BLADE_FRAG, shared),
    ];
  }

  paint(renderer: Renderer, into: RenderTexture, wear: Wear, flecks: Float32Array): void {
    this.a.resource = wear.a;
    this.b.resource = wear.b;
    this.a.update();
    this.b.update();
    this.flecks.data = flecks;
    this.litter.instanceCount = Math.max(1, flecks.length / FLECK);
    const all = new Container();
    all.scale.set(this.res);
    all.position.set(-this.area.x0 * this.res, -this.area.y0 * this.res);
    all.addChild(...this.meshes);
    renderer.render({ container: all, target: into, clear: true, clearColor: [0, 0, 0, 0] });
    all.removeChildren();
    all.destroy();
  }
}
