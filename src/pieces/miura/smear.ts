import { clamp, glslKit, quadVert, type GL, type Program, type Target } from '../../core';

/**
 * Motion blur without countable copies. The open shutter is cut into a few moments; each is drawn once, and
 * every pixel then looks at a slightly different instant between that moment and the next, along the way things
 * travel there. What is left of the steps is fine grain, and a single moment is enough while playing.
 */

/** For the fragment shader of the motion pass: where a point goes from one moment to the next. */
export const miuraSmearGlsl = `
uniform vec2 smearScale;
vec4 smearOf(vec4 a, vec4 b) {
  vec2 v = (b.xy / b.w - a.xy / a.w) * smearScale;
  return vec4(v / max(1.0, length(v)) * 0.5 + 0.5, 0.0, 1.0);
}`;

const miuraSmearTile = 8; // texels of the motion map in one tile

/** The fastest thing in every tile, then in the tiles around it. */
const miuraSmearMost = (n: number, from: string) => `#version 300 es
precision highp float;
uniform sampler2D src; out vec4 o;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), last = textureSize(src, 0) - 1;
  vec4 most = vec4(0.5, 0.5, 0.0, 1.0); float far = 0.0;
  for (int j = 0; j < ${n}; j++) for (int i = 0; i < ${n}; i++) {
    vec4 c = texelFetch(src, clamp(${from} + ivec2(i, j), ivec2(0), last), 0);
    vec2 v = c.xy - 0.5; float l = dot(v, v);
    if (l > far) { far = l; most = c; }
  }
  o = most;
}`;

const miuraSmearGather = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src, own, near;
uniform vec2 size, tile; uniform float reach, taps, seed, count, share;
vec2 way(sampler2D m, vec2 q) { return (textureLod(m, q, 0.0).xy * 2.0 - 1.0) * reach; }
/** The shutter opens and closes softly: hard ends would make a smear look like a solid side of the thing. */
float open(float d) { float x = (seed + 0.5 + d) / count * 2.0 - 1.0; return 1.0 - 0.92 * x * x; }
void main() {
  vec2 p = gl_FragCoord.xy + 5.588238 * seed;
  float noise = fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  float other = fract(52.9829189 * fract(dot(p.yx + 17.0, vec2(0.06711056, 0.00583715))));
  vec4 here = textureLod(src, uv, 0.0);
  here.a = 1.0 - here.a;
  // Borders between tiles are blurred by looking a little aside.
  vec2 big = way(near, uv * tile + (vec2(noise, other) - 0.5) * 0.5 / vec2(textureSize(near, 0)));
  if (dot(big, big) < 0.3) { o = here * share; return; }
  // The map is coarse: at an outline the pixel belongs to whatever moves most around it.
  vec2 cell = 0.7 / vec2(textureSize(own, 0)), mine = way(own, uv);
  float far = length(mine);
  for (int i = 0; i < 4; i++) {
    vec2 v = way(own, uv + cell * vec2(float(i & 1), float(i >> 1)) * 2.0 - cell);
    if (length(v) > far) { far = length(v); mine = v; }
  }
  vec4 sum = vec4(0.0); float all = 0.0;
  // Alpha tells the last pass how far things were spread here.
  for (int i = 0; i < 16; i++) {
    if (float(i) >= taps) break;
    // Every other look follows the pixel's own way, if it has one.
    vec2 step1 = (i & 1) == 1 && far > 0.5 ? mine : big;
    float when = (float(i) + noise) / taps - 0.5, w = open(when);
    vec2 d = step1 * when, q = uv + d / size;
    // What is seen there passes over this pixel, or this pixel moves off and lets it be seen. Otherwise both stand still.
    float need = max(length(d) - 0.75, 0.2);
    vec4 there = here;
    if (far * 0.5 >= need || length(way(own, q)) * 0.5 >= need) {
      there = textureLod(src, q, 0.0);
      there.a = max(1.0 - there.a, clamp(length(step1) * 0.2 - 0.3, 0.0, 1.0));
    }
    sum += there * w;
    all += w;
  }
  o = sum / all * share;
}`;

export class MiuraSmear {
  private scene: Target;
  private sum: Target;
  private own: Target;
  private tiles: Target;
  private near: Target;
  private most: Program[];
  private gather: Program;
  private out: Program;
  private g: GL;
  constructor(g: GL) {
    this.g = g;
    this.scene = g.target(4, 4, { float: true });
    this.sum = g.target(4, 4, { float: true });
    this.own = g.target(4, 4, { float: true, depth: true, linear: false });
    this.tiles = g.target(4, 4, { float: true, linear: false });
    this.near = g.target(4, 4, { float: true, linear: false });
    this.most = [g.program(quadVert, miuraSmearMost(miuraSmearTile, `at * ${miuraSmearTile}`)), g.program(quadVert, miuraSmearMost(3, 'at - 1'))];
    this.gather = g.program(quadVert, miuraSmearGather);
    this.out = g.program(quadVert, `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; uniform float mend, raw; out vec4 o;${glslKit}
void main() {
  vec4 c = textureLod(src, uv, 0.0);
  if (raw > 0.5) c.a = 1.0 - c.a;
  float k = mend * smoothstep(0.05, 0.3, c.a);
  if (k > 0.0) {
    // The grain of a few looks, spread over its neighbours; what stands still is not touched.
    vec2 e = 1.0 / vec2(textureSize(src, 0));
    vec4 s = textureLod(src, uv + e * vec2(1.5, 0.5), 0.0) + textureLod(src, uv + e * vec2(-0.5, 1.5), 0.0) + textureLod(src, uv + e * vec2(-1.5, -0.5), 0.0) + textureLod(src, uv + e * vec2(0.5, -1.5), 0.0);
    c = mix(c, c * 0.12 + s * 0.22, k);
  }
  o = vec4(toSrgb(c.rgb) + dither(gl_FragCoord.xy), 1.0);
}`);
  }
  /**
   * `scene(t, target)` draws one moment in linear light; an alpha below 1 is no transparency
   * but asks for the grain there to be smoothed while playing. `motion(t, gap, uniforms)` draws the same shapes into
   * a small map, each point with its place at t and at t + gap. `far` is how many pixels anything travels in all.
   */
  expose(t: number, open: number, samples: number, far: number, still: boolean,
    scene: (t: number, target: Target, gap: number) => void, motion: (t: number, gap: number, uniforms: { smearScale: number[] }) => void) {
    const { g } = this;
    const { gl } = g;
    const w = g.canvas.width, h = g.canvas.height;
    const n = Math.max(1, Math.round(samples));
    const gap = open / n;
    const reach = Math.max(2, (far / n) * 1.15);
    const smear = far / n > 1.2;
    g.resize(this.scene, w, h);
    if (n > 1 || smear) { g.resize(this.sum, w, h); g.begin(this.sum); }
    if (smear) {
      const cell = Math.max(still ? 2 : 3, Math.ceil(reach / 2 / (miuraSmearTile * 0.7)));
      const mw = Math.ceil(w / cell), mh = Math.ceil(h / cell);
      g.resize(this.own, mw, mh);
      for (const m of [this.tiles, this.near]) g.resize(m, Math.ceil(mw / miuraSmearTile), Math.ceil(mh / miuraSmearTile));
    }
    const taps = clamp(Math.ceil((far / n) / (still ? 1.6 : 2.5)), 2, still ? 12 : 16);
    // How long each moment counts: see open() in the shader.
    const shares = Array.from({ length: n }, (_, i) => { const x = ((i + 0.5) / n) * 2 - 1; return 1 - 0.92 * (x * x + 1 / (3 * n * n)); });
    const all = shares.reduce((a, b) => a + b, 0);
    for (let i = 0; i < n; i++) {
      const at = t + ((i + 0.5) / n - 0.5) * open;
      g.blend('off');
      g.begin(this.scene);
      scene(at, this.scene, gap);
      if (n < 2 && !smear) break;
      g.blend('off');
      if (smear) {
        g.begin(this.own, [0.5, 0.5, 0, 1]);
        motion(at, gap, { smearScale: [(w * 0.5) / reach, (h * 0.5) / reach] });
        gl.disable(gl.DEPTH_TEST);
        g.begin(this.tiles, null);
        this.most[0].use({ src: this.own });
        g.draw();
        g.begin(this.near, null);
        this.most[1].use({ src: this.tiles });
        g.draw();
      }
      gl.disable(gl.DEPTH_TEST);
      g.blend('add');
      g.begin(this.sum, null);
      this.gather.use({ src: this.scene, own: this.own, near: this.near, size: [w, h], tile: [this.own.width / miuraSmearTile / this.near.width, this.own.height / miuraSmearTile / this.near.height], reach: smear ? reach : 0, taps, seed: i, count: n, share: smear || n > 1 ? shares[i] / all : 1 });
      g.draw();
    }
    gl.disable(gl.DEPTH_TEST);
    g.blend('off');
    g.begin(null);
    this.out.use({ src: n > 1 || smear ? this.sum : this.scene, mend: still ? 0 : 1, raw: n > 1 || smear ? 0 : 1 });
    g.draw();
  }
}
