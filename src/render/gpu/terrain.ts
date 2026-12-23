import { Container, Geometry, RenderTexture, Sprite, UniformGroup } from "pixi.js";
import type { Mesh, Renderer, Shader } from "pixi.js";
import { textureOf } from "./textures";
import { COMMON, HEAD, MVP, weatherMesh } from "./wind";
import type { Weather } from "./wind";

// The ground. The painted map is one big picture, so on its own it goes soft up close and never
// moves. This lays fine grass and grit over it, lights both from wherever the sun is, lets the
// grass throw a little shade on the paths, and bends it as gusts go by.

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
uniform vec4 uMap;
${COMMON}
/** Painted ground is grass where it's greener than it is red. */
float grassy(vec3 c) {
  return smoothstep(-0.005, 0.07, c.g - c.r);
}

void main() {
  vec2 p = vWorld;
  vec2 uv = (p - uMap.xy) * uMap.zw;
  vec3 col = texture(uGround, uv).rgb;
  if (uLevel < 0.5) {
    fragColor = vec4(col, 1.0);
    return;
  }
  float grass = grassy(col);
  float g = gust(p);
  // blades lean with the gust and shiver a little on their own
  vec2 bend = WIND * (g * 2.2 + sin(dot(p, vec2(0.07, 0.045)) + uTime * 2.3) * 0.35) * grass;
  col = texture(uGround, uv - bend * uMap.zw).rgb;
  vec2 q = (p - bend * 1.6) / 170.0;
  vec3 d = texture(uNoise, q).rgb;
  float tone = mix((d.b - 0.5) * 0.34, (d.g - 0.42) * 0.42, grass);
  if (uLevel > 1.5) {
    // the same detail a step toward the sun: where it's higher there, this side is in its shade
    vec3 e = texture(uNoise, q - uSun.xy * 0.0052).rgb;
    tone += mix(d.b - e.b, d.g - e.g, grass) * mix(0.42, 0.34, grass) * (0.35 + 0.65 * uSun.w);
    // grass stands a little above the dirt, so it shades the edge that faces away from the sun
    float over = grassy(textureLod(uGround, uv - uSun.xy * (3.0 + 5.0 * uSun.z) * uMap.zw, 1.5).rgb);
    col *= 1.0 - 0.3 * over * (1.0 - grass) * (0.4 + 0.6 * uSun.w);
  }
  col *= 1.0 + tone;
  // the pale undersides show as a gust goes over
  col += vec3(0.06, 0.066, 0.028) * g * grass * (0.6 + d.g) * (0.3 + 0.7 * uSun.w);
  fragColor = vec4(col, 1.0);
}`;

/** A picture laid on the ground, in world units. */
export interface Patch {
  img: HTMLCanvasElement;
  x: number;
  y: number;
  w: number;
  h: number;
}

export class Terrain {
  readonly mesh: Mesh<Geometry, Shader>;
  private rt: RenderTexture;
  private key: string | null = null;

  constructor(
    weather: Weather,
    private area: { x0: number; y0: number; x1: number; y1: number },
    private res: number,
  ) {
    const { x0, y0, x1, y1 } = area;
    this.rt = RenderTexture.create({ width: Math.round((x1 - x0) * res), height: Math.round((y1 - y0) * res), resolution: 1, autoGenerateMipmaps: true, scaleMode: "linear" });
    const geometry = new Geometry({ attributes: { aPosition: new Float32Array([x0, y0, x1, y0, x1, y1, x0, y0, x1, y1, x0, y1]) } });
    const map = new UniformGroup({ uMap: { value: new Float32Array([x0, y0, 1 / (x1 - x0), 1 / (y1 - y0)]), type: "vec4<f32>" } });
    this.mesh = weatherMesh(weather, geometry, VERT, FRAG, { map, uGround: this.rt.source });
  }

  /** Lay these pictures down as the ground, bottom first. Only redone when `key` changes. */
  compose(renderer: Renderer, key: string, patches: () => Patch[]): void {
    if (key === this.key) return;
    this.key = key;
    const all = new Container();
    const list = patches();
    for (const p of list) {
      const s = new Sprite(textureOf(p.img));
      s.position.set((p.x - this.area.x0) * this.res, (p.y - this.area.y0) * this.res);
      s.width = p.w * this.res;
      s.height = p.h * this.res;
      all.addChild(s);
    }
    renderer.render({ container: all, target: this.rt, clear: true });
    this.rt.source.updateMipmaps();
    all.destroy({ children: true });
    // the finished ground is its own texture now, so the pieces needn't stay on the GPU
    for (const p of list) textureOf(p.img).source.unload();
  }

  /** The GPU lost its textures: build the ground again. */
  reset(): void {
    this.key = null;
  }
}
