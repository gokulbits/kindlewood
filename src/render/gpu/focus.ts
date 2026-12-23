import { Container, Geometry, Mesh, RenderTexture, Shader, State, UniformGroup } from "pixi.js";
import type { Renderer, WebGLRenderer } from "pixi.js";
import { HEAD, MVP } from "./wind";

// Depth of field. The camp is drawn to a picture, two softer copies are made of it at half and a
// quarter of the size, and the three are blended by how far each spot is from where you're looking.

const VERT = `${HEAD}
in vec2 aPosition;
out vec2 vUv;
${MVP}
void main() {
  vUv = aPosition;
  gl_Position = place(aPosition);
}`;

/** Covers the whole target, so it needs no matrices. */
const FULL = `${HEAD}
in vec2 aPosition;
out vec2 vUv;
void main() {
  vUv = aPosition;
  gl_Position = vec4(aPosition * 2.0 - 1.0, 0.0, 1.0);
}`;

const BLUR = `${HEAD}
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSrc;
uniform vec2 uStep;
void main() {
  // thirteen taps' worth from seven, by sampling between texels
  vec3 c = texture(uSrc, vUv).rgb * 0.1965;
  c += (texture(uSrc, vUv + uStep * 1.4118).rgb + texture(uSrc, vUv - uStep * 1.4118).rgb) * 0.2969;
  c += (texture(uSrc, vUv + uStep * 3.2941).rgb + texture(uSrc, vUv - uStep * 3.2941).rgb) * 0.0945;
  c += (texture(uSrc, vUv + uStep * 5.1765).rgb + texture(uSrc, vUv - uStep * 5.1765).rgb) * 0.0104;
  fragColor = vec4(c, 1.0);
}`;

const MIX = `${HEAD}
in vec2 vUv;
out vec4 fragColor;
uniform sampler2D uSharp;
uniform sampler2D uSoft;
uniform sampler2D uSofter;
uniform float uAmount;
void main() {
  float d = length((vUv - 0.5) * 2.0);
  float blur = smoothstep(0.74, 1.55, d) * uAmount;
  vec3 c = texture(uSharp, vUv).rgb;
  if (blur > 0.004) {
    vec3 soft = texture(uSoft, vUv).rgb;
    c = mix(c, soft, min(1.0, blur * 2.4));
    c = mix(c, texture(uSofter, vUv).rgb, smoothstep(0.35, 1.0, blur));
  }
  fragColor = vec4(c, 1.0);
}`;

const square = () => new Geometry({ attributes: { aPosition: new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]) } });

interface Pass {
  shader: Shader;
  to: RenderTexture;
}

/** One blur of `from` into `to`, reaching dx,dy of `to`'s pixels. */
function pass(from: RenderTexture, to: RenderTexture, dx: number, dy: number): Pass {
  const uStep = new Float32Array([dx / to.width, dy / to.height]);
  const resources = { uSrc: from.source, blur: new UniformGroup({ uStep: { value: uStep, type: "vec2<f32>" } }) };
  return { shader: Shader.from({ gl: { vertex: FULL, fragment: BLUR }, resources }), to };
}

export class Focus {
  /** the finished picture, to go under anything that must stay sharp */
  readonly view = new Container();
  private scene: RenderTexture;
  private half: [RenderTexture, RenderTexture];
  private quarter: [RenderTexture, RenderTexture];
  private steps: Pass[];
  private last: Mesh<Geometry, Shader>;
  private quad = square();
  private state = new State();

  constructor(
    private w: number,
    private h: number,
    private res: number,
  ) {
    const px = (k: number) => ({ width: Math.max(1, Math.round((w * res) / k)), height: Math.max(1, Math.round((h * res) / k)), resolution: 1 });
    this.scene = RenderTexture.create({ width: w, height: h, resolution: res, antialias: true });
    this.half = [RenderTexture.create(px(2)), RenderTexture.create(px(2))];
    this.quarter = [RenderTexture.create(px(4)), RenderTexture.create(px(4))];
    const [a, b] = this.half;
    const [c, d] = this.quarter;
    // softness is set in screen terms, so it looks the same on a sharp display
    const s = Math.max(0.6, res * 0.62);
    this.steps = [pass(this.scene, a, s, 0), pass(a, b, 0, s), pass(b, c, s, 0), pass(c, d, 0, s)];
    this.state.blend = false;
    this.last = new Mesh({
      geometry: square(),
      shader: Shader.from({
        gl: { vertex: VERT, fragment: MIX },
        resources: { uSharp: this.scene.source, uSoft: b.source, uSofter: d.source, mixing: new UniformGroup({ uAmount: { value: 0, type: "f32" } }) },
      }),
    });
    this.last.scale.set(w, h);
    this.view.addChild(this.last);
  }

  fits(w: number, h: number, res: number): boolean {
    return w === this.w && h === this.h && res === this.res;
  }

  render(renderer: Renderer, from: Container, amount: number): void {
    renderer.render({ container: from, target: this.scene, clear: true });
    // straight to the GPU: going through the scene graph for each of these cost more than the blur
    const gl = renderer as WebGLRenderer;
    for (const { shader, to } of this.steps) {
      gl.renderTarget.bind({ target: to, clear: false });
      gl.encoder.draw({ geometry: this.quad, shader, state: this.state });
    }
    this.last.shader!.resources.mixing.uniforms.uAmount = amount;
  }

  destroy(): void {
    // shaders first: Pixi complains about pictures going away while one still holds them
    for (const s of this.steps) s.shader.destroy();
    this.last.shader?.destroy();
    this.view.destroy({ children: true });
    this.quad.destroy();
    for (const t of [this.scene, ...this.half, ...this.quarter]) t.destroy(true);
  }
}
