import { Buffer, BufferUsage, Geometry, UniformGroup } from "pixi.js";
import type { Mesh, Shader, TextureSource } from "pixi.js";
import type { Frame } from "../atlas";
import { COMMON, HEAD, MVP, weatherMesh } from "./wind";
import type { Weather } from "./wind";

// Treetops. Every tree goes out in one draw: a soft shadow shaped like its own crown, thrown the
// way the sun says, then the crown itself. The GPU does all the moving: crowns rock and rustle as
// gusts reach them, and stand up off the ground by sliding a little against it as the view moves.

const VERT = `${HEAD}
in vec2 aPosition;
in vec2 aOff;
in vec2 aUv;
in vec4 aRect;
in vec4 aInfo;
in vec4 aTone;
out vec2 vUv;
out vec2 vOff;
out vec2 vView;
flat out vec4 vRect;
flat out vec4 vInfo;
flat out vec4 vTone;
out float vGust;
uniform vec4 uKick;
${COMMON}
${MVP}
void main() {
  float r = aInfo.x;
  float seed = aInfo.y;
  float crown = aInfo.z;
  float g = gust(aPosition);
  // the top leans over with the wind; big old trees move slower than saplings
  float slow = 1.6 - min(r, 90.0) / 130.0;
  vec2 lean = WIND * (g * 0.085 + sin(uTime * slow + seed) * (0.012 + g * 0.022)) * r;
  lean += vec2(-WIND.y, WIND.x) * sin(uTime * slow * 0.7 + seed * 1.7) * 0.012 * r;
  float up = r * 0.75;
  vec2 w = aPosition + aOff * (1.0 + uKick.z) + vec2(uKick.x, uKick.y) + lean;
  if (crown > 0.5) w += (aPosition - uCam.xy) * uKick.w * r;
  else w += uSun.xy * uSun.z * up;
  vUv = aUv;
  vOff = aOff / r;
  vView = (aPosition - uCam.xy) / max(uCam.z, uCam.w) * 0.05;
  vRect = aRect;
  vInfo = aInfo;
  vTone = aTone;
  // a knock sets every leaf going, as a gust would
  vGust = g + uKick.z * 26.0;
  gl_Position = place(w);
}`;

const FRAG = `${HEAD}
in vec2 vUv;
in vec2 vOff;
in vec2 vView;
flat in vec4 vRect;
flat in vec4 vInfo;
flat in vec4 vTone;
in float vGust;
out vec4 fragColor;
uniform sampler2D uAtlas;
uniform sampler2D uForm;
${COMMON}
vec2 keep(vec2 uv) { return clamp(uv, vRect.xy, vRect.zw); }
void main() {
  vec2 size = vRect.zw - vRect.xy;
  if (vInfo.z < 0.5) {
    // the crown's own outline, softened by reading it from a smaller copy
    float a = texture(uAtlas, keep(vUv), 3.2).a;
    // light gets through near the rim, so the edge is fainter than the middle
    a *= mix(0.5, 0.13, 1.0 - uSun.w) * (1.0 - 0.35 * smoothstep(0.5, 1.0, length(vOff)));
    fragColor = vec4(vec3(0.02, 0.035, 0.05) * a, a);
    return;
  }
  // world directions, turned into the tree's own frame
  float cs = cos(vInfo.w);
  float sn = sin(vInfo.w);
  mat2 own = mat2(cs, -sn, sn, cs);
  vec2 uv = vUv;
  if (uLevel > 0.5) {
    // leaves flutter, most out at the tips
    vec2 k = vOff * 9.0 + vInfo.y;
    float amp = (0.0025 + 0.006 * vGust) * smoothstep(0.15, 0.9, length(vOff));
    uv += vec2(sin(k.y * 1.3 + uTime * 5.1), sin(k.x * 1.7 + uTime * 4.3)) * amp * size;
    // the top of the crown is nearer to us than its skirts, so it slides further as the view moves
    float h = texture(uForm, keep(uv), 1.0).b;
    uv -= own * vView * (h - 0.35) * size;
  }
  uv = keep(uv);
  vec4 c = texture(uAtlas, uv);
  if (c.a < 0.004) discard;
  vec3 f = texture(uForm, uv).rgb;
  vec2 lean = f.rg * 2.0 - 1.004;
  vec3 n = vec3(lean.x * cs - lean.y * sn, lean.x * sn + lean.y * cs, 0.0);
  n.z = sqrt(max(0.05, 1.0 - dot(n.xy, n.xy)));
  vec3 sun = normalize(vec3(-uSun.xy * (0.55 + 0.75 * uSun.z), 0.75));
  float lit = 1.0;
  if (uLevel > 0.5) {
    // boughs between here and the sun shade this one
    vec2 to = own * -uSun.xy * size;
    float rise = 0.55 / (0.5 + uSun.z);
    float over = texture(uForm, keep(uv + to * 0.022), 0.5).b - f.b - 0.022 * rise * 2.4;
    over = max(over, texture(uForm, keep(uv + to * 0.055), 1.5).b - f.b - 0.055 * rise * 2.4);
    if (uLevel > 1.5) over = max(over, texture(uForm, keep(uv + to * 0.12), 2.5).b - f.b - 0.12 * rise * 2.4);
    lit = 1.0 - smoothstep(0.0, 0.16, over) * 0.8;
  }
  float face = max(0.0, dot(n, sun));
  float day = 0.35 + 0.65 * uSun.w;
  // leaves glow a little when the sun is behind them
  float through = pow(max(0.0, dot(vOff, -uSun.xy)), 2.0) * 0.35 * lit;
  vec3 sky = vec3(0.4, 0.47, 0.52) * (0.55 + 0.45 * n.z) * (0.75 + 0.35 * f.b);
  // deep in the wood the next tree's in the way, so only the top of a crown sees the sun
  float reach = mix(smoothstep(0.15, 0.8, f.b), 1.0, vTone.a);
  vec3 light = sky * mix(0.72, 1.05, vTone.a) + uGlow.rgb * (face * lit * 1.75 + through * vec3(1.0, 1.05, 0.45)) * day * reach;
  // colours were stored for the eye; light adds up in linear
  vec3 col = c.rgb / max(c.a, 0.01) * vTone.rgb;
  col = sqrt(col * col * light);
  col += vec3(0.05, 0.055, 0.02) * vGust * face * uSun.w;
  fragColor = vec4(col * c.a, c.a);
}`;

export interface Tree {
  x: number;
  y: number;
  frame: Frame;
  /** world units per sprite unit */
  sc: number;
  rot: number;
  /** colour it leans to, and how much of the sun reaches it */
  tone?: [number, number, number, number];
}

const PLAIN: [number, number, number, number] = [1, 1, 1, 1];
const STRIDE = 18;
/** Atlas pixels per sprite unit, unless the frame says otherwise. */
const RES = 2;

export class Forest {
  readonly mesh: Mesh<Geometry, Shader>;
  private verts = new Buffer({ data: new Float32Array(STRIDE * 8), usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
  private index = new Buffer({ data: new Uint32Array(12), usage: BufferUsage.INDEX | BufferUsage.COPY_DST });
  private kick: UniformGroup;
  private key: string | null = null;
  private atlas: TextureSource | null = null;

  /** `lift`: how far crowns slide against the ground as the view moves. */
  constructor(weather: Weather, atlas: TextureSource, form: TextureSource, lift: number) {
    const at = (offset: number, format: "float32x2" | "float32x4") => ({ buffer: this.verts, format, stride: STRIDE * 4, offset: offset * 4 });
    const geometry = new Geometry({
      attributes: { aPosition: at(0, "float32x2"), aOff: at(2, "float32x2"), aUv: at(4, "float32x2"), aRect: at(6, "float32x4"), aInfo: at(10, "float32x4"), aTone: at(14, "float32x4") },
      indexBuffer: this.index,
    });
    this.kick = new UniformGroup({ uKick: { value: new Float32Array([0, 0, 0, lift]), type: "vec4<f32>" } });
    this.mesh = weatherMesh(weather, geometry, VERT, FRAG, { kick: this.kick, uAtlas: atlas, uForm: form });
    this.atlas = atlas;
  }

  /** Nudge every tree here: a knock (dx, dy) and a swell. Used for the tree being chopped. */
  nudge(dx: number, dy: number, swell: number): void {
    const k = this.kick.uniforms.uKick as Float32Array;
    k[0] = dx;
    k[1] = dy;
    k[2] = swell;
  }

  /** Which trees stand, in drawing order. Only rebuilt when `key` or the atlas changes. */
  plant(atlas: TextureSource, form: TextureSource, key: string, list: () => Tree[]): void {
    if (atlas !== this.atlas) {
      this.atlas = atlas;
      this.mesh.shader!.resources.uAtlas = atlas;
      this.mesh.shader!.resources.uForm = form;
      this.key = null;
    }
    if (key === this.key) return;
    this.key = key;
    const trees = list();
    const v = new Float32Array(Math.max(1, trees.length) * 8 * STRIDE);
    const ix = new Uint32Array(Math.max(1, trees.length) * 12);
    const tw = 1 / atlas.pixelWidth;
    const th = 1 / atlas.pixelHeight;
    let o = 0;
    trees.forEach((t, i) => {
      const f = t.frame;
      const hw = ((f.w / (f.res ?? RES)) * t.sc) / 2;
      const hh = ((f.h / (f.res ?? RES)) * t.sc) / 2;
      const r = hw * 0.88;
      const cos = Math.cos(t.rot);
      const sin = Math.sin(t.rot);
      const seed = (t.x * 0.131 + t.y * 0.273) % 6.283;
      // the shadow, then the crown, so a tree also shades the ones behind it
      for (const crown of [0, 1]) {
        for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          v.set(
            [
              t.x, t.y,
              cx * hw * cos - cy * hh * sin, cx * hw * sin + cy * hh * cos,
              (f.x + ((cx + 1) / 2) * f.w) * tw, (f.y + ((cy + 1) / 2) * f.h) * th,
              (f.x + 1) * tw, (f.y + 1) * th, (f.x + f.w - 1) * tw, (f.y + f.h - 1) * th,
              r, seed, crown, t.rot,
              ...(t.tone ?? PLAIN),
            ],
            o,
          );
          o += STRIDE;
        }
        const b = i * 8 + crown * 4;
        ix.set([b, b + 1, b + 2, b, b + 2, b + 3], (i * 2 + crown) * 6);
      }
    });
    this.verts.data = v;
    this.index.data = ix;
    this.mesh.visible = trees.length > 0;
  }
}
