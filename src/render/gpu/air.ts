import { Container, Geometry } from "pixi.js";
import { rnd } from "../paint";
import { COMMON, HEAD, MVP, weatherMesh } from "./wind";
import type { Weather } from "./wind";

// What hangs in the air over the camp: cloud shadows, slanting sunlight, a darker edge to the
// picture, and drifting things (pollen, leaves and butterflies by day, fireflies by night).
// It's one sheet and one batch of specks, both worked out on the GPU.

const SHEET_VERT = `${HEAD}
in vec2 aPosition;
out vec2 vWorld;
out vec2 vScreen;
${COMMON}
${MVP}
void main() {
  vScreen = aPosition;
  vWorld = uCam.xy + aPosition * uCam.zw;
  gl_Position = place(vWorld);
}`;

// the hour's own colour, multiplied over everything: warm where the sun comes in, cool away from it
const TINT_FRAG = `${HEAD}
in vec2 vWorld;
in vec2 vScreen;
out vec4 fragColor;
${COMMON}
void main() {
  float side = 0.5 - dot(vScreen, uSun.xy) * 0.36;
  // light lies in broad patches, not one smooth slope
  side += (texture(uNoise, vWorld / 1300.0 + 0.3).r - 0.5) * 0.9;
  fragColor = vec4(mix(uShade.rgb, uSunny.rgb, smoothstep(0.12, 0.78, side)), 1.0);
}`;

// blended as light + scene * (1 - shade), so one pass both darkens and brightens
const SHEET_FRAG = `${HEAD}
in vec2 vWorld;
in vec2 vScreen;
out vec4 fragColor;
${COMMON}
void main() {
  vec2 drift = WIND * uTime * 0.006;
  float n = texture(uNoise, vWorld / 2300.0 - drift).r * 0.7 + texture(uNoise, vWorld / 900.0 - drift * 1.7).r * 0.3;
  float cloud = smoothstep(0.5, 0.66, n);
  float edge = smoothstep(0.55, 1.5, length(vScreen * vec2(0.95, 1.0)));
  float shade = cloud * 0.17 * uSun.w + edge * 0.24;
  // shafts of light run the way shadows fall and slowly come and go
  float across = dot(vWorld, vec2(-uSun.y, uSun.x)) / 1500.0;
  float shaft = texture(uNoise, vec2(across, uTime * 0.0022)).r * 0.55 + texture(uNoise, vec2(across * 3.1, 0.37 - uTime * 0.0035)).r * 0.45;
  shaft = smoothstep(0.47, 0.72, shaft);
  // strongest on the side the light comes in from
  float side = clamp(0.5 - dot(vScreen, uSun.xy) * 0.5, 0.0, 1.0);
  float warm = uGlow.a * uSun.w;
  vec3 light = uGlow.rgb * (shaft * side * (1.0 - cloud * 0.8) * (0.07 + 0.52 * warm) * uSun.w + warm * 0.13 * (0.35 + side));
  shade += warm * 0.12;
  // mist lies in the hollows and thins as the day warms
  if (uShade.a > 0.01) {
    float bank = texture(uNoise, vWorld / 1500.0 - drift * 1.4 + 0.2).r * 0.6 + texture(uNoise, vWorld / 520.0 - drift * 3.2).r * 0.4;
    float mist = smoothstep(0.4, 0.68, bank) * uShade.a * 0.5;
    light += mix(vec3(0.56, 0.62, 0.7), uGlow.rgb * 0.85, 0.35 * uSun.w) * mist * (0.25 + 0.55 * uSun.w);
    shade += mist * 0.62;
  }
  fragColor = vec4(light * (1.0 - edge * 0.5), clamp(shade, 0.0, 1.0));
}`;

const SPECK_VERT = `${HEAD}
in vec2 aPosition;
in vec4 aSeed;
in float aKind;
out vec2 vC;
flat out float vKind;
flat out vec3 vTint;
out float vA;
${COMMON}
${MVP}
const vec2 SPAN = vec2(1500.0, 1150.0);
void main() {
  float t = uTime;
  vec2 home = aSeed.xy * SPAN;
  float day = uSun.w;
  float size;
  vec2 c = aPosition;
  vA = 1.0;
  vTint = vec3(1.0);
  if (aKind < 0.5) {
    // pollen, only noticeable when the light catches it
    home += WIND * t * (9.0 + aSeed.z * 12.0) + vec2(sin(t * 0.7 + aSeed.w * 40.0), cos(t * 0.6 + aSeed.z * 40.0)) * 14.0;
    size = 1.1 + aSeed.w * 1.3;
    vA = day * (0.25 + 0.75 * pow(0.5 + 0.5 * sin(t * (0.8 + aSeed.z) + aSeed.w * 60.0), 3.0)) * (0.5 + 0.5 * uGlow.a);
    vTint = uGlow.rgb;
  } else if (aKind < 1.5) {
    // a loose leaf, turning over as it goes
    home += WIND * t * (24.0 + aSeed.z * 20.0) + vec2(sin(t * 1.1 + aSeed.w * 30.0) * 22.0, t * 7.0 + cos(t * 0.9 + aSeed.w * 30.0) * 9.0);
    size = 3.2 + aSeed.w * 1.6;
    float a = t * (0.8 + aSeed.z) + aSeed.w * 20.0;
    c.y *= 0.35 + 0.65 * abs(cos(t * 1.7 + aSeed.z * 20.0));
    c = mat2(cos(a), sin(a), -sin(a), cos(a)) * c;
    vA = (0.25 + 0.75 * day) * 0.95;
    vTint = aSeed.z < 0.4 ? vec3(0.86, 0.42, 0.16) : aSeed.z < 0.7 ? vec3(0.83, 0.66, 0.22) : vec3(0.45, 0.62, 0.24);
  } else if (aKind < 2.5) {
    // butterflies dawdle about one patch, wings beating
    float a = t * (0.35 + aSeed.z * 0.2) + aSeed.w * 30.0;
    vec2 way = vec2(cos(a) * 70.0 + cos(a * 2.7) * 24.0, sin(a * 1.3) * 52.0 + sin(a * 3.1) * 18.0);
    vec2 next = vec2(cos(a + 0.05) * 70.0 + cos((a + 0.05) * 2.7) * 24.0, sin((a + 0.05) * 1.3) * 52.0 + sin((a + 0.05) * 3.1) * 18.0) - way;
    home += way + vec2(0.0, sin(t * 7.0 + aSeed.w * 9.0) * 2.5);
    size = 6.0;
    c.y *= 0.25 + 0.75 * abs(sin(t * 11.0 + aSeed.w * 20.0));
    vec2 f = normalize(next + 1e-4);
    c = vec2(f.x * c.x - f.y * c.y, f.y * c.x + f.x * c.y);
    vA = smoothstep(0.5, 0.9, day);
    vTint = aSeed.z < 0.33 ? vec3(1.0, 0.82, 0.3) : aSeed.z < 0.66 ? vec3(0.95, 0.96, 1.0) : vec3(0.5, 0.72, 1.0);
  } else {
    // fireflies: a slow wander and a blink that's mostly dark
    float a = t * (0.25 + aSeed.z * 0.2) + aSeed.w * 30.0;
    home += vec2(cos(a) * 34.0 + cos(a * 2.3) * 12.0, sin(a * 1.4) * 26.0 + sin(a * 2.9) * 9.0);
    size = 15.0;
    vA = smoothstep(0.75, 0.25, day) * pow(max(0.0, sin(t * (0.9 + aSeed.z * 0.7) + aSeed.w * 50.0)), 1.4);
    vTint = vec3(0.78, 1.0, 0.35);
  }
  // the same few specks follow the view round, wrapping at the edge of a patch bigger than it
  vec2 w = uCam.xy + (fract((home - uCam.xy) / SPAN) - 0.5) * SPAN;
  vC = aPosition;
  vKind = aKind;
  gl_Position = vA < 0.01 ? vec4(2.0, 2.0, 0.0, 1.0) : place(w + c * size);
}`;

const SPECK_FRAG = `${HEAD}
in vec2 vC;
flat in float vKind;
flat in vec3 vTint;
in float vA;
out vec4 fragColor;
void main() {
  float r = length(vC);
  if (vKind < 0.5) {
    float a = smoothstep(1.0, 0.0, r) * vA * 0.8;
    fragColor = vec4(vTint * a, a * 0.3);
  } else if (vKind < 1.5) {
    // pointed at both ends, with a darker vein
    float w = 0.5 * (1.0 - vC.x * vC.x);
    float a = smoothstep(w, w - 0.16, abs(vC.y)) * vA;
    fragColor = vec4(vTint * (1.0 - 0.35 * smoothstep(0.12, 0.0, abs(vC.y))) * a, a);
  } else if (vKind < 2.5) {
    // two wings either side of a thin body
    vec2 q = vec2(vC.x, abs(vC.y));
    float fore = length((q - vec2(0.22, 0.5)) / vec2(0.5, 0.46));
    float hind = length((q - vec2(-0.4, 0.36)) / vec2(0.38, 0.34));
    float d = min(fore, hind);
    float body = step(q.y, 0.09) * step(abs(q.x), 0.6);
    float a = max(smoothstep(1.0, 0.86, d), body) * vA;
    vec3 col = mix(vTint, vec3(0.16, 0.1, 0.07), max(smoothstep(0.62, 0.9, d), body));
    fragColor = vec4(col * a, a);
  } else {
    float g = max(0.0, 1.0 - r);
    float a = (g * g * 0.5 + smoothstep(0.2, 0.06, r)) * vA;
    fragColor = vec4(vTint * a, 0.0);
  }
}`;

/** pollen, leaves, butterflies, fireflies */
const COUNTS = [70, 16, 9, 64];

export class Air {
  readonly scene = new Container();
  readonly tint;
  private specks;

  constructor(weather: Weather) {
    const sheet = weatherMesh(weather, new Geometry({ attributes: { aPosition: new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]) } }), SHEET_VERT, SHEET_FRAG);
    this.tint = weatherMesh(weather, new Geometry({ attributes: { aPosition: new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]) } }), SHEET_VERT, TINT_FRAG);
    this.tint.blendMode = "multiply";
    const n = COUNTS.reduce((a, b) => a + b, 0);
    const pos = new Float32Array(n * 12);
    const seed = new Float32Array(n * 24);
    const kind = new Float32Array(n * 6);
    const r = rnd(808);
    let i = 0;
    COUNTS.forEach((count, k) => {
      for (let j = 0; j < count; j++, i++) {
        const s = [r(), r(), r(), r()];
        pos.set([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1], i * 12);
        for (let v = 0; v < 6; v++) {
          seed.set(s, (i * 6 + v) * 4);
          kind[i * 6 + v] = k;
        }
      }
    });
    this.specks = weatherMesh(
      weather,
      new Geometry({ attributes: { aPosition: { buffer: pos, format: "float32x2" }, aSeed: { buffer: seed, format: "float32x4" }, aKind: { buffer: kind, format: "float32" } } }),
      SPECK_VERT,
      SPECK_FRAG,
    );
    this.scene.addChild(sheet, this.specks);
  }

  /** Pollen, leaves, butterflies and fireflies follow the player's Particles setting. */
  set life(on: boolean) {
    this.specks.visible = on;
  }
}
