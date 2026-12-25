import { GL, glslKit, type Program, type Tex } from '../../core';
import { RING_TURN, type RingCut, type RingGlyph } from './plan';

/*
 Rings are painted straight in their colours, each by the shortest way: closed ones flat, resting ones from the edge
 itself, fast ones from running sums. Then the cuts are gone over with a pen a few pixels wide that sees both
 neighbours, part and counterpart, so the parts always add up to the whole letter and there is no seam to hide.
 Loops that run once or not at all stand where one would write if: some machines work through both sides of an if.
*/
const RING_SEGMENTS = 120;
/** plain: at rest and not the red one. join: a cut between two that rest; seam: any other cut. */
type RingWay = 'flat' | 'plain' | 'rest' | 'fast' | 'join' | 'seam';

const ringVert = `#version 300 es
precision highp float;
uniform vec2 halfs;
uniform vec2 centre;
uniform vec2 rim;     // inner and outer radius
void main() {
  int k = gl_VertexID / 2;
  float a = float(k == ${RING_SEGMENTS} ? 0 : k) * ${((Math.PI * 2) / RING_SEGMENTS).toFixed(9)};
  float r = gl_VertexID % 2 == 0 ? rim.x : rim.y * ${(1 / Math.cos(Math.PI / RING_SEGMENTS)).toFixed(6)};
  vec2 p = (centre + vec2(cos(a), sin(a)) * r) / halfs;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
}`;
const ringFlatFrag = `#version 300 es
precision highp float;
out vec4 o;
uniform vec4 flat_;
void main() { o = flat_; }`;
const ringFrag = (way: Exclude<RingWay, 'flat'>) => `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
out vec4 o;
uniform vec2 halfs;
uniform vec2 centre;
uniform float px;
uniform vec4 cut[2];    // of this ring and of the one outside it: from, to; where it begins in the letter, how much wider it is there
uniform vec4 pose[2];   // cos, sin, the angle swept while the shutter is open, and how far the ring's ink runs out along it
uniform vec4 goal[2];   // what it runs out into: 1 a closed ring of ink, 0 of paper; which way it trails; is it red; is it there
uniform vec3 red;       // how much of its width is red; the stretch of it that stays black
uniform sampler2D field;
uniform sampler2D sums;
uniform vec4 box;       // the letter's bitmap, seen from the middle of the rings
uniform vec2 table;     // radius the table reaches, its rows
uniform vec4 ink;
uniform vec4 paper;
uniform vec4 accent;
uniform vec4 flats[3];  // the three once more, as they go to the screen
const float TAU = 6.2831853;
${glslKit}
${way !== 'fast' && way !== 'seam' ? '' : `// Interpolated by hand: 32-bit textures do not filter everywhere.
vec2 summed(float turns, int row) {
  float n = ${RING_TURN}.0;
  float whole = floor(turns);
  float x = (turns - whole) * n;
  float i = min(floor(x), n - 1.0);
  int c = int(i);
  vec2 a = vec2(texelFetch(sums, ivec2(c, row), 0).r, texelFetch(sums, ivec2(c, row + 1), 0).r);
  vec2 b = vec2(texelFetch(sums, ivec2(c + 1, row), 0).r, texelFetch(sums, ivec2(c + 1, row + 1), 0).r);
  vec2 e = vec2(0.0);
  int past = whole == 0.0 ? 0 : 1;
  for (int k = 0; k < 1 && k < past; k++) e = whole * vec2(texelFetch(sums, ivec2(${RING_TURN}, row), 0).r, texelFetch(sums, ivec2(${RING_TURN}, row + 1), 0).r);
  return mix(a, b, x - i) + e;
}
// The ink on the arc that went by, as the difference of two running sums. Exact for any speed.
// Running out: any ink on that arc is enough to fill it (or any paper to empty it), and the edge stays sharp.
float inkFast(vec4 p, vec2 way, float turn, float at, float r) {
  float soft = max(p.z, px / max(r, px));
  float w = max(p.w * TAU, soft);
  float mid = turn - way.y * 0.5 * (w - soft) / TAU;
  float y = clamp(at / table.x * table.y - 0.5, 0.0, table.y - 1.001);
  float j = floor(y);
  vec2 s = (summed(mid + w * 0.5 / TAU, int(j)) - summed(mid - w * 0.5 / TAU, int(j))) / (w / TAU * ${RING_TURN}.0);
  float f = clamp(mix(s.x, s.y, y - j), 0.0, 1.0);
  float c = way.x > 0.5 ? clamp(f * w / soft, 0.0, 1.0) : 1.0 - clamp((1.0 - f) * w / soft, 0.0, 1.0);
  return mix(c, way.x, smoothstep(0.93, 1.0, p.w));
}`}
${way === 'fast' ? '' : `// Standing still or nearly so: the edge itself, straight from the distance field.
float inkRest(vec4 p, vec2 l, int taps) {
  float c = 0.0;
  float part = p.z / float(taps);
  for (int k = 0; k < 5 && k < taps; k++) {
    float a = (float(k) + 0.5) * part - 0.5 * p.z;
    vec2 u = (vec2(l.x - l.y * a, l.y + l.x * a) - box.xy) / box.zw * 0.5 + 0.5;
    vec4 f = textureLod(field, u, 0.0);
    vec2 in_ = step(abs(u - 0.5), vec2(0.5));
    c += in_.x * in_.y * clamp(0.5 - f.x / (px + part * abs(f.z * l.x - f.y * l.y)), 0.0, 1.0);
  }
  return c / float(taps);
}`}
// Black and red ink of one of the two rings at this pixel.
vec2 inkOf(int i, vec2 q, float r) {
  vec4 p = pose[i];
  float at = cut[i].z + (r - cut[i].x) * cut[i].w;   // the same place in the letter
  vec2 l = vec2(q.x * p.x + q.y * p.y, q.y * p.x - q.x * p.y) * (at / max(r, 0.00001));
  float arc = p.z * r / px;
${way === 'plain' ? '' : '  float turn = fract(atan(l.y, l.x + 0.0000001) / TAU);\n'}  float c = ${way === 'plain' || way === 'rest' || way === 'join' ? 'inkRest(p, l, arc < 0.6 ? 1 : arc < 2.5 ? 3 : 5)' : way === 'fast' ? 'inkFast(p, goal[i].xy, turn, at, r)' : '0.0'};
${way === 'seam' ? `  if (p.w <= 0.0 && arc < 6.0) c = inkRest(p, l, arc < 0.6 ? 1 : arc < 2.5 ? 3 : 5);
  else c = inkFast(p, goal[i].xy, turn, at, r);
` : ''}${way === 'seam' || way === 'join' ? '  c *= goal[i].w;\n' : ''}  float hot = 0.0;
${way === 'plain' ? '' : `  if (goal[i].z > 0.5) {
    // Red drains towards the outer cut and stays there as a line. Scraps are never red.
    hot = clamp((r - cut[i].y + red.x * (cut[i].y - cut[i].x + px)) / px + 0.5, 0.0, 1.0);
    float run = p.w + 0.5 * p.z / TAU;
    float a = fract(turn - red.y);
    if (a > (goal[i].y > 0.0 ? run : 0.0) && a < red.z - (goal[i].y > 0.0 ? 0.0 : run)) hot = 0.0;
  }
`}  return vec2(c * (1.0 - hot), c * hot);
}
void main() {
  vec2 q = vec2(gl_FragCoord.x * px, 2.0 * halfs.y - gl_FragCoord.y * px) - halfs - centre;
  float r = length(q);
  vec2 c = inkOf(0, q, r);
${way === 'seam' || way === 'join' ? '  c = mix(c, inkOf(1, q, r), clamp((r - cut[0].y) / px + 0.5, 0.0, 1.0));\n' : ''}  float all = c.x + c.y;
  // Flat colour is copied; only pixels on an edge are mixed, in linear light.
  int mixed = all < 0.004 || (all > 0.996 && min(c.x, c.y) < 0.002) ? 0 : 1;
  o = all < 0.5 ? flats[1] : c.x > c.y ? flats[0] : flats[2];
  for (int k = 0; k < 1 && k < mixed; k++) {
    vec4 s = ink * c.x + accent * c.y + paper * max(0.0, 1.0 - all);
    vec3 v = s.a > 0.0 ? toSrgb(s.rgb / s.a) : vec3(0.0);
    o = vec4((v + dither(gl_FragCoord.xy)) * s.a, s.a);
  }
}`;

/** One cut letter on the graphics card. */
export interface RingFace { glyph: RingGlyph; cut: RingCut; field: Tex; sums: Tex }
/** One picture of it. */
export interface RingPicture {
  face: RingFace | null;
  centre: [number, number];
  edge: Float32Array;
  angle: Float64Array;
  sweep: Float64Array;
  /** How far the ink has run out along each ring, 0 to 1, and which way it trails. */
  run: Float64Array;
  trail: Float64Array;
  red: number;
  /** Width of the red, as a part of its ring. */
  hot: number;
}

const ringScreen = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

export class RingPress {
  readonly g: GL;
  private ways: Record<RingWay, Program>;
  private cut = new Float32Array(8);
  private pose = new Float32Array(8);
  private goal = new Float32Array(8);
  private flats = new Float32Array(12);

  constructor(canvas: HTMLCanvasElement) {
    const g = (this.g = new GL(canvas));
    const make = (way: Exclude<RingWay, 'flat'>) => g.program(ringVert, ringFrag(way));
    this.ways = { flat: g.program(ringVert, ringFlatFrag), plain: make('plain'), rest: make('rest'), fast: make('fast'), join: make('join'), seam: make('seam') };
  }

  /** 32-bit numbers: a running sum needs all its digits. Read with texelFetch only. */
  table(data: Float32Array, width: number, height: number): Tex {
    const { gl } = this.g, tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, width, height, 0, gl.RED, gl.FLOAT, data);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return { tex, width, height };
  }

  draw(p: RingPicture, halfs: readonly number[], colours: Record<'ink' | 'paper' | 'accent', number[]>) {
    const { g, cut, pose, goal, flats } = this, { gl } = g, { face } = p;
    [colours.ink, colours.paper, colours.accent].forEach((c, i) => {
      for (let k = 0; k < 3; k++) flats[i * 4 + k] = c[3] > 0 ? ringScreen(c[k] / c[3]) * c[3] : 0;
      flats[i * 4 + 3] = c[3];
    });
    g.blend('off');
    g.begin(null, [flats[4], flats[5], flats[6], flats[7]]);
    if (!face) return; // nothing to say: bare paper
    const { glyph } = face, own = face.cut, n = own.count, px = 2 / Math.min(g.canvas.width, g.canvas.height);
    const shared = {
      halfs, centre: p.centre, px, cut, pose, goal, red: [p.hot, own.scrap[0], p.red === own.red ? own.scrap[1] : 0], field: face.field, sums: face.sums,
      box: [glyph.box[0] - own.centre[0], glyph.box[1] - own.centre[1], glyph.box[2], glyph.box[3]], table: [own.edge[n], own.rows], ...colours, flats,
    };
    /** Ring i as the inner (0) or outer (1) of the two the pen can see. */
    const put = (i: number, k: number) => {
      const last = Math.min(i, n - 1), from = p.edge[last], to = p.edge[last + 1];
      cut.set([from, to, own.edge[last], (own.edge[last + 1] - own.edge[last]) / Math.max(1e-6, to - from)], k * 4);
      pose.set([Math.cos(p.angle[last]), Math.sin(p.angle[last]), p.sweep[last], p.run[last]], k * 4);
      goal.set([last === 0 || (last - own.red) % 2 === 0 ? 1 : 0, p.trail[last], last === p.red ? 1 : 0, i < n ? 1 : 0], k * 4);
    };
    let flat_ = colours.ink;
    const ring = (way: RingWay, from: number, to: number) => {
      this.ways[way].use({ ...shared, rim: [Math.max(0, from), to], flat_ });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, (RING_SEGMENTS + 1) * 2);
    };
    const rests = (i: number) => i >= n || (p.run[i] <= 0 && (p.sweep[i] * p.edge[i + 1]) / px < 6);
    for (let i = 0; i < n; i++) {
      put(i, 0);
      const c = goal[0] < 0.5 ? 1 : goal[2] > 0.5 ? 2 : 0;
      flat_ = [flats[c * 4], flats[c * 4 + 1], flats[c * 4 + 2], flats[c * 4 + 3]];
      ring(p.run[i] >= 1 ? 'flat' : !rests(i) ? 'fast' : i === p.red ? 'rest' : 'plain', p.edge[i], p.edge[i + 1]);
    }
    for (let i = 0; i < n; i++) {
      put(i, 0);
      put(i + 1, 1);
      ring(rests(i) && rests(i + 1) ? 'join' : 'seam', p.edge[i + 1] - 0.75 * px, p.edge[i + 1] + 0.75 * px);
    }
  }

  dispose() { this.g.dispose(); }
}
