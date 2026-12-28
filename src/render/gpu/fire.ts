import { Geometry, UniformGroup } from "pixi.js";
import type { Mesh, Shader } from "pixi.js";
import { COMMON, HEAD, MVP, weatherMesh } from "./wind";
import type { Weather } from "./wind";

// The campfire, looking down into it: embers breathing under the logs, and flames that
// climb off the wood, split into licks and lean away with the wind. All of it is worked out per pixel.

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
float soften(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (a - b) / k, 0.0, 1.0);
  return mix(b, a, h) + k * h * (1.0 - h);
}

/** One flame, above zero inside it. Everything that shapes it travels up it, so it flows instead of boiling on the spot. */
float tongue(vec2 q, float tall, float wide, float seed, float t, float blow) {
  float y = -q.y / tall;
  float up = clamp(y, 0.0, 1.4);
  float x = q.x / wide - (blow * 0.75 + 0.12 + 0.16 * sin(t * 0.9 + seed * 9.0)) * up * up;
  // slow bends climbing the flame, wider the higher they get
  x += (n(vec2(seed, y * 0.13 - t * 0.3)) - 0.5) * 3.4 * smoothstep(0.0, 1.0, up);
  // round where it sits on the wood, drawn out to a point
  float body = sqrt(clamp((y + 0.3) / 0.55, 0.0, 1.0)) * pow(max(0.0, 1.0 - y), 0.85);
  // gaps rising through it split the top into licks that tear free
  float gap = n(vec2(x * 0.1 + seed * 1.7, y * 0.17 - t * 0.44));
  // rounded off in the middle, or a bright seam runs up it
  return body - (sqrt(x * x + 0.03) - 0.17) * 1.08 - (gap - 0.34) * 2.3 * smoothstep(0.05, 0.9, up) - smoothstep(0.85, 1.25, y);
}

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

  // Looking down, a flame rises toward you, so it's drawn leaning up the picture and downwind.
  // One big flame with smaller ones round it, melted together so there are no seams.
  float reach = size * (0.55 + 0.45 * heat);
  float blow = gust(uFire.xy);
  float f = -1.0;
  for (int i = 0; i < 5; i++) {
    float k = float(i);
    float seed = 0.13 + k * 0.217;
    float swell = n(vec2(seed * 3.1, t * 0.11 + k * 0.3));
    vec2 root = i == 0 ? vec2(0.0, 6.0) : vec2(k * 7.4 - 18.5, 2.0 + 6.0 * sin(k * 2.6)) * reach;
    float tall = (i == 0 ? 58.0 : 14.0 + 46.0 * swell) * reach * (0.8 + 0.4 * swell);
    f = soften(f, tongue(p - root, tall, (i == 0 ? 14.0 : 6.5 + 4.0 * swell) * reach, seed, t, blow), 0.1);
  }
  float high = clamp((6.0 - p.y) / (58.0 * reach), 0.0, 1.0);
  // see-through at the rim and down by the wood, solid in the middle
  float a = smoothstep(0.0, 0.3, f) * smoothstep(20.0, 5.0, p.y);
  // hottest low in the middle, with darker folds drifting up through it
  float fold = n(vec2(p.x / 60.0 + 0.3, p.y / 130.0 + t * 0.4)) - 0.5;
  float glow = clamp(f, 0.0, 1.0) * (1.05 - 0.7 * high) + fold * 0.9 * smoothstep(0.1, 0.5, f);
  vec3 flame = mix(vec3(0.78, 0.13, 0.02), vec3(1.0, 0.38, 0.05), smoothstep(0.0, 0.2, glow));
  flame = mix(flame, vec3(1.0, 0.58, 0.13), smoothstep(0.16, 0.48, glow));
  flame = mix(flame, vec3(1.0, 0.82, 0.42), smoothstep(0.48, 0.95, glow));
  col = mix(col, flame, a);
  cover = max(cover, a * 0.8);

  // warm light on what's around it, dying away before the edge of the picture
  float d = length(vC);
  float halo = pow(max(0.0, 1.0 - d), 2.4) * (0.15 + 0.1 * heat) * (0.9 + 0.2 * n(vec2(0.7, t * 0.35)));
  col += vec3(1.0, 0.42, 0.12) * halo * (1.0 - a);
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
