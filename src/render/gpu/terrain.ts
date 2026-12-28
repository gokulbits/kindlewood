import { Geometry, RenderTexture, UniformGroup } from "pixi.js";
import type { Mesh, Renderer, Shader } from "pixi.js";
import { GroundPainter } from "./ground";
import { COMMON, HEAD, MVP, weatherMesh } from "./wind";
import type { Weather } from "./wind";
import { wearMaps } from "../layout";
import type { Plant } from "../layout";
import { scatter } from "../litter";

// The ground as it's shown. The painted picture (ground.ts) is one big still, so on its own it
// goes soft up close and never moves. This sharpens it with fine grass and grit, lights that from
// wherever the sun is, lets the grass throw a little shade on bare earth, drops flecks of sun
// through the forest, and bends the grass as gusts go by.

const VERT = `${HEAD}
in vec2 aPosition;
out vec2 vWorld;
${MVP}
void main() {
  vWorld = aPosition;
  gl_Position = place(aPosition);
}`;

const FRAG = `${HEAD}
in vec2 vWorld;
out vec4 fragColor;
uniform sampler2D uGround;
uniform sampler2D uWearA;
uniform vec4 uMap;
${COMMON}
void main() {
  vec2 p = vWorld;
  vec2 uv = (p - uMap.xy) * uMap.zw;
  // past the painted picture it's forest floor, worked out here so it costs no memory
  vec2 in_ = min(p - uMap.xy, uMap.xy + 1.0 / uMap.zw - p);
  float inside = smoothstep(0.0, 110.0, min(in_.x, in_.y));
  vec3 floor_ = vec3(0.0);
  if (inside < 1.0) {
    float mid = textureLod(uNoise, p / 104.0 + 0.7, 0.0).r;
    float grit = textureLod(uNoise, p / 96.0, 0.0).b;
    vec3 mould = mix(vec3(0.225, 0.165, 0.1), vec3(0.36, 0.27, 0.165), smoothstep(0.3, 0.7, mid * 0.6 + grit * 0.4));
    mould = mix(mould, vec3(0.25, 0.3, 0.125), smoothstep(0.54, 0.66, textureLod(uNoise, p / 240.0 + 0.9, 0.0).r * 0.7 + grit * 0.3) * 0.75);
    floor_ = mould * (0.75 + grit * 0.5) * vec3(0.55, 0.64, 0.66);
  }
  vec4 here = texture(uGround, uv);
  if (uLevel < 0.5) {
    fragColor = vec4(mix(floor_, here.rgb, inside), 1.0);
    return;
  }
  float g = gust(p);
  // only real grass moves: a stone in the dirt counts as cover, but there's bare ground all round it
  float loose = smoothstep(0.5, 0.92, textureLod(uGround, uv, 3.0).a);
  // blades lean with the gust and shiver a little on their own
  vec2 bend = WIND * (g * 2.2 + sin(dot(p, vec2(0.07, 0.045)) + uTime * 2.3) * 0.35) * loose;
  here = texture(uGround, uv - bend * uMap.zw);
  vec3 col = here.rgb;
  float grass = here.a;
  // two turned copies of the detail, so no eye can find the repeat
  vec2 q = (p - bend * 1.6) / 170.0;
  vec2 q2 = mat2(0.8, 0.6, -0.6, 0.8) * p / 271.0;
  float pick = smoothstep(0.4, 0.6, texture(uNoise, p / 610.0 + 0.31).r);
  vec3 d = mix(texture(uNoise, q).rgb, texture(uNoise, q2).rgb, pick);
  float tone = mix((d.b - 0.5) * 0.3, (d.g - 0.42) * 0.16, grass);
  if (uLevel > 1.5) {
    // the same detail a step toward the sun: where it's higher there, this side is in its shade
    vec2 off = uSun.xy * 0.0052;
    vec3 e = mix(texture(uNoise, q - off).rgb, texture(uNoise, q2 - mat2(0.8, 0.6, -0.6, 0.8) * off * 0.63).rgb, pick);
    tone += mix(d.b - e.b, d.g - e.g, grass) * mix(0.4, 0.16, grass) * (0.35 + 0.65 * uSun.w);
    // grass stands a little above the dirt, so it shades the edge that faces away from the sun
    float over = textureLod(uGround, uv - uSun.xy * (2.0 + 4.0 * uSun.z) * uMap.zw, 1.0).a;
    col *= 1.0 - 0.34 * over * (1.0 - grass) * (0.4 + 0.6 * uSun.w);
  }
  col *= 1.0 + tone;
  // the pale undersides show as a gust goes over
  col += vec3(0.052, 0.056, 0.026) * g * loose * (0.6 + d.g) * (0.3 + 0.7 * uSun.w);
  // sun finds its way down between the crowns, and moves about as they do
  float shade = texture(uWearA, uv).g;
  if (shade > 0.06) {
    vec2 s = p + WIND * sin(uTime * 0.9 + p.y * 0.02) * (1.5 + g * 5.0);
    float fleck = texture(uNoise, s / 190.0 + 0.2).r * 0.62 + texture(uNoise, s / 71.0).r * 0.38;
    fleck = smoothstep(0.545, 0.64, fleck) * smoothstep(0.06, 0.3, shade) * (1.0 - smoothstep(0.62, 0.95, shade) * 0.6);
    col *= 1.0 + fleck * uGlow.rgb * vec3(1.1, 1.0, 0.8) * uSun.w * 0.55;
  }
  fragColor = vec4(mix(floor_, col, inside), 1.0);
}`;

/** A picture laid on the ground, in world units. */
export interface Patch {
  img: HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Pixels per world unit in the wear maps. */
const WEAR_RES = 0.25;

export class Terrain {
  readonly mesh: Mesh<Geometry, Shader>;
  private rt: RenderTexture;
  private key: string | null = null;
  private painter: GroundPainter;

  constructor(
    weather: Weather,
    private area: { x0: number; y0: number; x1: number; y1: number },
    surround: { x0: number; y0: number; x1: number; y1: number },
    res: number,
  ) {
    const { x0, y0, x1, y1 } = area;
    this.rt = RenderTexture.create({ width: Math.round((x1 - x0) * res), height: Math.round((y1 - y0) * res), resolution: 1, autoGenerateMipmaps: true, scaleMode: "linear" });
    this.painter = new GroundPainter(weather, area, res, { w: Math.ceil((x1 - x0) * WEAR_RES), h: Math.ceil((y1 - y0) * WEAR_RES) });
    const s = surround;
    const geometry = new Geometry({ attributes: { aPosition: new Float32Array([s.x0, s.y0, s.x1, s.y0, s.x1, s.y1, s.x0, s.y0, s.x1, s.y1, s.x0, s.y1]) } });
    const map = new UniformGroup({ uMap: { value: new Float32Array([x0, y0, 1 / (x1 - x0), 1 / (y1 - y0)]), type: "vec4<f32>" } });
    this.mesh = weatherMesh(weather, geometry, VERT, FRAG, { map, uGround: this.rt.source, uWearA: this.painter.a });
  }

  /** Paint the ground for what's open and which trees stand. Only redone when `key` changes. */
  compose(renderer: Renderer, key: string, now: () => { open: Set<string>; forest: Plant[] }): void {
    if (key === this.key) return;
    this.key = key;
    const { open, forest } = now();
    const wear = wearMaps(this.area, WEAR_RES, open, forest);
    this.painter.paint(renderer, this.rt, wear, scatter(this.area, open, wear));
    this.rt.source.updateMipmaps();
  }

  /** The GPU lost its textures: paint the ground again. */
  reset(): void {
    this.key = null;
  }
}
