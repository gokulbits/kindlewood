import { Geometry, UniformGroup } from "pixi.js";
import type { Mesh, Shader } from "pixi.js";
import { COMMON, HEAD, MVP, weatherMesh } from "./wind";
import type { Weather } from "./wind";

// The campfire, looking down into it: embers breathing under the logs, and flames that well up
// from the middle, tear off and lean away with the wind. All of it is worked out per pixel.

const VERT = `${HEAD}
in vec2 aPosition;
out vec2 vC;
uniform vec4 uFire;
${MVP}
void main() {
  vC = aPosition;
  gl_Position = place(uFire.xy + aPosition * 86.0);
}`;

const FRAG = `${HEAD}
in vec2 vC;
out vec4 fragColor;
uniform vec4 uFire;
${COMMON}
float n(vec2 p) { return texture(uNoise, p).r; }
void main() {
  float heat = uFire.z;
  float size = uFire.w;
  float t = uTime;
  vec2 p = vC * 86.0;
  // coals: a crust with the glow coming and going in its cracks
  float r = length(p);
  float coal = smoothstep(21.0, 5.0, r);
  float crust = texture(uNoise, p / 58.0 + 0.4).b;
  float breath = 0.6 + 0.4 * sin(t * 1.3 + n(p / 90.0) * 14.0);
  float hot = coal * smoothstep(0.56, 0.36, crust) * (0.45 + 0.55 * breath) * (0.55 + 0.45 * heat);
  vec3 col = mix(vec3(0.62, 0.1, 0.02), vec3(1.0, 0.55, 0.16), hot) * hot;
  float cover = hot * 0.7;

  // Looking down, a flame rises toward you, so each tongue is drawn leaning a little up the
  // picture and downwind. Seven of them come and go out of step, and the wind frays their tips.
  float reach = 34.0 * size * (0.5 + 0.5 * heat);
  float blow = gust(uFire.xy);
  float f = 0.0;
  for (int i = 0; i < 7; i++) {
    float k = float(i);
    float turn = k * 2.4;
    vec2 root = vec2(cos(turn), sin(turn) * 0.8) * (i == 0 ? 0.0 : 0.3) * reach + vec2(0.0, 3.0);
    float beat = t * (0.9 + 0.13 * k) + k * 1.7;
    float tall = reach * (0.72 + 0.34 * sin(beat) + 0.16 * sin(beat * 2.7)) * (i == 0 ? 1.35 : 1.0);
    vec2 dir = normalize(vec2(0.28 + blow * 0.8 + 0.3 * cos(turn) + 0.16 * sin(beat * 1.6), -1.0));
    vec2 q = p - root;
    float along = dot(q, dir) / tall;
    float side = q.x * -dir.y + q.y * dir.x;
    // it wavers more the further it gets from the wood
    side += (n(p / 74.0 - dir * t * 0.5 + k * 0.21) - 0.5) * reach * 1.5 * clamp(along + 0.15, 0.0, 1.2);
    float wide = reach * 0.4 * sqrt(smoothstep(-0.3, 0.04, along)) * pow(max(0.0, 1.0 - along), 0.75);
    f = max(f, (1.0 - abs(side) / max(wide, 0.001)) * smoothstep(1.05, 0.45, along) * step(0.02, wide));
  }
  float lick = n(p / 40.0 + vec2(-0.3, 0.9) * t * 0.8);
  f *= 0.72 + (lick - 0.32) * 0.9;
  float a = smoothstep(0.02, 0.24, f);
  vec3 flame = mix(vec3(0.72, 0.15, 0.02), vec3(1.0, 0.43, 0.07), smoothstep(0.03, 0.26, f));
  flame = mix(flame, vec3(1.0, 0.72, 0.24), smoothstep(0.24, 0.5, f));
  flame = mix(flame, vec3(1.0, 0.92, 0.66), smoothstep(0.5, 0.8, f));
  col = mix(col, flame * (0.92 + 0.08 * lick), a);
  cover = max(cover, a * 0.86);

  // warm light on what's around it, dying away before the edge of the picture
  float d = length(vC);
  float halo = pow(max(0.0, 1.0 - d), 2.4) * (0.17 + 0.1 * heat) * (0.93 + 0.07 * sin(t * 9.0) * sin(t * 5.3));
  col += vec3(1.0, 0.47, 0.14) * halo * (1.0 - a * 0.7);
  fragColor = vec4(col, cover);
}`;

export class Fire {
  readonly mesh: Mesh<Geometry, Shader>;
  private set_: UniformGroup;

  constructor(weather: Weather, x: number, y: number) {
    this.set_ = new UniformGroup({ uFire: { value: new Float32Array([x, y, 1, 1]), type: "vec4<f32>" } });
    const geometry = new Geometry({ attributes: { aPosition: new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]) } });
    this.mesh = weatherMesh(weather, geometry, VERT, FRAG, { fire: this.set_ });
  }

  /** How fiercely it burns, 0 to 1, and how big it's grown. */
  burn(heat: number, size: number): void {
    const u = this.set_.uniforms.uFire as Float32Array;
    u[2] = heat;
    u[3] = size;
  }
}
