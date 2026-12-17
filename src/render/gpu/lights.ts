import { Container, Geometry, ImageSource, Mesh, Shader, Texture, UniformGroup } from "pixi.js";
import { bakeCtx } from "../bake";

// Night lights that trace their way back to the lamp through a height map of the camp. A pixel
// whose ray passes under a tree or a roof on the way gets no light, so everything throws a
// real shadow away from every fire, lantern and lamp, long when the light sits low.

/** Something that stands up and blocks light: a round footprint, or a box when `box` is set. */
export interface Occluder {
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** height in world units, up to 255 */
  z: number;
  box?: boolean;
}

export interface LightOpts {
  /** how high the light sits above its spot */
  h?: number;
  /** ignore anything this close to the light: its own post, tower or stones */
  skip?: number;
  /** a lighthouse beam turning to `angle`, `spread` radians either side, landing `land` units out */
  beam?: { angle: number; spread: number; land: number };
  /** also draw the beam faintly in the air, this strong, fanning out from `hazeAt` (the lamp as drawn) */
  haze?: number;
  hazeAt?: { x: number; y: number };
}

const VERT = `#version 300 es
in vec2 aPosition;
out vec2 vWorld;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec2 uCenter;
uniform float uR;
void main() {
  vec2 w = uCenter + aPosition * uR;
  mat3 mvp = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
  gl_Position = vec4((mvp * vec3(w, 1.0)).xy, 0.0, 1.0);
  vWorld = w;
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vWorld;
out vec4 fragColor;
uniform sampler2D uOcc;
uniform vec4 uMap;
uniform vec2 uCenter;
uniform float uR;
uniform float uH;
uniform float uSkip;
uniform vec3 uTint;
uniform float uPower;
uniform vec4 uBeam;
uniform float uLand;
uniform float uSteps;

float height(vec2 p) {
  return texture(uOcc, (p - uMap.xy) * uMap.zw).r * 255.0;
}

// same curve the old glow sprite had
float falloff(float t) {
  if (t >= 1.0) return 0.0;
  if (t < 0.35) return mix(1.0, 0.6, t / 0.35);
  if (t < 0.7) return mix(0.6, 0.18, (t - 0.35) / 0.35);
  return mix(0.18, 0.0, (t - 0.7) / 0.3);
}

void main() {
  vec2 d = vWorld - uCenter;
  float dist = length(d);
  float lit = falloff(dist / uR);
  if (uBeam.z > 0.0) {
    float c = dot(d / max(dist, 0.001), uBeam.xy);
    float far = 1.0 - dist / uR;
    // the lamp is high up, so the beam only comes down to the ground some way out
    lit = smoothstep(uBeam.z, uBeam.w, c) * far * sqrt(max(far, 0.0)) * smoothstep(uLand * 0.5, uLand, dist);
  }
  if (lit <= 0.002) {
    fragColor = vec4(0.0);
    return;
  }
  float vis = 1.0;
  if (uSteps > 0.0) {
    float h0 = height(vWorld);
    // a pixel on a treetop or roof starts out inside its own shape; that doesn't shade it
    bool inside = h0 > 2.0;
    for (int i = 1; i <= 40; i++) {
      float s = float(i) / uSteps;
      if (s >= 1.0 || dist * (1.0 - s) < uSkip) break;
      float o = height(vWorld - d * s);
      if (inside) {
        if (o >= h0 - 3.0) continue;
        inside = false;
      }
      float z = mix(h0, uH, s);
      vis *= 1.0 - 0.9 * smoothstep(z - 3.0, z + 9.0, o);
      if (vis < 0.02) break;
    }
  }
  fragColor = vec4(uTint * (lit * uPower * vis), 1.0);
}`;

/** One square per light. The light map is cleared to the night's ambient and these add on top. */
const QUAD = new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]);

interface Lamp {
  mesh: Mesh<Geometry, Shader>;
  u: UniformGroup;
}

export class TracedLights {
  /** the light map's lights; a second, fainter set for beams seen in the air */
  readonly scene = new Container();
  readonly haze = new Container();
  private pool: Lamp[] = [];
  private hazePool: Lamp[] = [];
  private n = 0;
  private nHaze = 0;
  private geometry = new Geometry({ attributes: { aPosition: QUAD } });
  private canvas = document.createElement("canvas");
  private tex: Texture;
  private map = new Float32Array(4);
  private key: string | null = null;
  /** ray steps per pixel; 0 turns shadows off */
  steps = 24;

  constructor() {
    this.canvas.width = this.canvas.height = 1;
    this.tex = new Texture({ source: new ImageSource({ resource: this.canvas, scaleMode: "linear", addressMode: "clamp-to-edge" }) });
  }

  /** Redraw the height map when what stands in the camp changes. */
  occluders(x0: number, y0: number, x1: number, y1: number, k: number, list: Occluder[], key: string): void {
    if (key === this.key) return;
    this.key = key;
    const c = this.canvas;
    c.width = Math.ceil((x1 - x0) * k);
    c.height = Math.ceil((y1 - y0) * k);
    const g = bakeCtx(c);
    g.clearRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = "lighten";
    for (const o of list) {
      const z = Math.round(Math.min(255, Math.max(0, o.z)));
      g.fillStyle = `rgb(${z},${z},${z})`;
      const x = (o.x - x0) * k;
      const y = (o.y - y0) * k;
      if (o.box) g.fillRect(x - o.rx * k, y - o.ry * k, o.rx * 2 * k, o.ry * 2 * k);
      else {
        g.beginPath();
        g.ellipse(x, y, Math.max(0.5, o.rx * k), Math.max(0.5, o.ry * k), 0, 0, Math.PI * 2);
        g.fill();
      }
    }
    this.map.set([x0, y0, 1 / (x1 - x0), 1 / (y1 - y0)]);
    this.tex.source.resize(c.width, c.height);
    this.tex.source.update();
  }

  begin(): void {
    this.n = 0;
    this.nHaze = 0;
  }

  add(x: number, y: number, r: number, color: number, a: number, o: LightOpts): void {
    this.place(this.lamp(this.pool, this.n++, this.scene), x, y, r, color, a, o);
    // the shaft hangs in the air, so nothing on the ground shades it
    if (o.haze && o.haze > 0) this.place(this.lamp(this.hazePool, this.nHaze++, this.haze), o.hazeAt?.x ?? x, o.hazeAt?.y ?? y, r, color, a * o.haze, o, true);
  }

  end(): void {
    for (let i = this.n; i < this.pool.length; i++) this.pool[i].mesh.visible = false;
    for (let i = this.nHaze; i < this.hazePool.length; i++) this.hazePool[i].mesh.visible = false;
  }

  private place(l: Lamp, x: number, y: number, r: number, color: number, a: number, o: LightOpts, air = false): void {
    const u = l.u.uniforms;
    (u.uCenter as Float32Array).set([x, y]);
    u.uR = r;
    u.uH = o.h ?? 24;
    u.uSkip = o.skip ?? 0;
    (u.uTint as Float32Array).set([((color >> 16) & 255) / 255, ((color >> 8) & 255) / 255, (color & 255) / 255]);
    u.uPower = a;
    const b = u.uBeam as Float32Array;
    if (o.beam) b.set([Math.cos(o.beam.angle), Math.sin(o.beam.angle), Math.cos(o.beam.spread), Math.cos(o.beam.spread * 0.3)]);
    else b.set([1, 0, 0, 1]);
    // the shaft in the air runs all the way from the lamp
    u.uLand = o.beam && !air ? o.beam.land : 0;
    u.uSteps = air ? 0 : this.steps;
    l.mesh.visible = true;
  }

  private lamp(pool: Lamp[], i: number, into: Container): Lamp {
    if (pool[i]) return pool[i];
    const u = new UniformGroup({
      uMap: { value: this.map, type: "vec4<f32>" },
      uCenter: { value: new Float32Array(2), type: "vec2<f32>" },
      uR: { value: 1, type: "f32" },
      uH: { value: 24, type: "f32" },
      uSkip: { value: 0, type: "f32" },
      uTint: { value: new Float32Array(3), type: "vec3<f32>" },
      uPower: { value: 1, type: "f32" },
      uBeam: { value: new Float32Array([1, 0, 0, 1]), type: "vec4<f32>" },
      uLand: { value: 0, type: "f32" },
      uSteps: { value: 24, type: "f32" },
    });
    const shader = Shader.from({ gl: { vertex: VERT, fragment: FRAG }, resources: { u, uOcc: this.tex.source } });
    const mesh = new Mesh({ geometry: this.geometry, shader });
    mesh.blendMode = "add";
    const l = { mesh, u };
    pool.push(l);
    into.addChild(mesh);
    return l;
  }
}
