import { GL, glslKit, type Program, type Tex } from '../../core';
import { RING_TURN, type RingCut, type RingGlyph, type RingStrips } from './plan';

/*
 Nothing here is a colour until the last pass: rings and drawers add up how much black and how much red ink a pixel
 has seen while the shutter was open. Neighbours share each edge pixel, part and counterpart, so the parts always
 add up to the whole letter and there is no seam to hide.
*/
const RING_SEGMENTS = 96;
/** The rings run on beyond the stage; the paper in the drawers is this much larger on every side. */
export const RING_RIM = 0.7;

const ringVert = `#version 300 es
precision highp float;
uniform vec2 halfs;
uniform vec2 centre;
uniform vec2 rim;     // inner and outer radius
uniform float px;
void main() {
  int k = gl_VertexID / 2;
  float a = float(k == ${RING_SEGMENTS} ? 0 : k) * ${(Math.PI * 2 / RING_SEGMENTS).toFixed(9)};
  float r = gl_VertexID % 2 == 0 ? max(0.0, rim.x - 2.0 * px) : (rim.y + px) * ${(1 / Math.cos(Math.PI / RING_SEGMENTS)).toFixed(6)};
  vec2 p = (centre + vec2(cos(a), sin(a)) * r) / halfs;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
}`;
const ringHead = (drain: boolean) => `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
out vec4 o;
uniform vec2 halfs;
uniform vec2 centre;
uniform vec2 rim;
uniform vec2 ends;    // 1 where another ring follows, 0 at the middle and at the rim
uniform float px;
uniform vec3 pose;    // cos, sin, and the angle swept while the shutter is open
uniform vec3 red;     // is this the red one; how much of it is black again; where that begins
uniform float page;   // which of two pictures this is
const float TAU = 6.2831853;
// From the pixel, not from the mesh: two rings that share an edge must agree on it to the last digit.
vec2 here() { return vec2(gl_FragCoord.x * px, 2.0 * halfs.y - gl_FragCoord.y * px) - halfs - centre; }
void lay(float c, vec2 l, float r) {
  c *= mix(1.0, clamp((r - rim.x) / px + 0.5, 0.0, 1.0), ends.x) * mix(step(r, rim.y), clamp((rim.y - r) / px + 0.5, 0.0, 1.0), ends.y);
${drain ? `  // The red runs out along the arc.
  float a = fract(atan(l.y, l.x) / TAU - red.z);
  float hot = red.x * (1.0 - clamp((red.y - a) * TAU * max(r, px) / px + 0.5, 0.0, 1.0));` : '  float hot = red.x;'}
  vec2 k = vec2(c * (1.0 - hot), c * hot);
  o = page < 0.5 ? vec4(k, 0.0, 0.0) : vec4(0.0, 0.0, k);
}
`;
/** Standing still or nearly so: the edge itself, straight from the distance field. */
const ringNearFrag = (drain: boolean) => `${ringHead(drain)}
uniform sampler2D field;
uniform vec4 box;     // the letter's bitmap, seen from the middle of the rings
uniform float taps;
void main() {
  vec2 q = here();
  float r = length(q);
  vec2 l = vec2(q.x * pose.x + q.y * pose.y, q.y * pose.x - q.x * pose.y);
  float part = pose.z / taps;
  float c = 0.0;
  for (int k = 0; k < 5; k++) {
    if (float(k) >= taps) break;
    float a = (float(k) + 0.5) * part - 0.5 * pose.z;
    vec2 t = vec2(l.x - l.y * a, l.y + l.x * a);
    vec2 u = (t - box.xy) / box.zw * 0.5 + 0.5;
    vec4 f = textureLod(field, u, 0.0);
    vec2 in_ = step(abs(u - 0.5), vec2(0.5));
    c += in_.x * in_.y * clamp(0.5 - f.x / (px + part * abs(f.z * l.x - f.y * l.y)), 0.0, 1.0);
  }
  lay(c / taps, l, r);
}`;
/** Fast: the ink on the arc that went by, as the difference of two running sums. Exact for any speed. */
const ringFastFrag = `${ringHead(false)}
uniform sampler2D sums;
uniform vec2 table;   // radius the table reaches, its rows
// Interpolated by hand: 32-bit textures do not filter everywhere.
vec2 summed(float turns, int row) {
  float n = ${RING_TURN}.0;
  float whole = floor(turns);
  float x = (turns - whole) * n;
  float i = min(floor(x), n - 1.0);
  int c = int(i);
  vec2 a = vec2(texelFetch(sums, ivec2(c, row), 0).r, texelFetch(sums, ivec2(c, row + 1), 0).r);
  vec2 b = vec2(texelFetch(sums, ivec2(c + 1, row), 0).r, texelFetch(sums, ivec2(c + 1, row + 1), 0).r);
  vec2 e = whole == 0.0 ? vec2(0.0) : vec2(texelFetch(sums, ivec2(${RING_TURN}, row), 0).r, texelFetch(sums, ivec2(${RING_TURN}, row + 1), 0).r);
  return mix(a, b, x - i) + whole * e;
}
void main() {
  vec2 q = here();
  float r = length(q);
  vec2 l = vec2(q.x * pose.x + q.y * pose.y, q.y * pose.x - q.x * pose.y);
  float a = atan(l.y, l.x) / TAU;
  float w = pose.z / TAU;
  float y = clamp(r / table.x * table.y - 0.5, 0.0, table.y - 1.001);
  float j = floor(y);
  vec2 s = (summed(a + w * 0.5, int(j)) - summed(a - w * 0.5, int(j))) / (w * ${RING_TURN}.0);
  lay(clamp(mix(s.x, s.y, y - j), 0.0, 1.0), l, r);
}`;

const drawerVert = `#version 300 es
precision highp float;
uniform vec2 halfs;
uniform vec2 dir;
uniform vec2 rim;     // the two long edges
uniform float px;
uniform float joint;
void main() {
  vec2 at = vec2((gl_VertexID % 2 == 0 ? -1.0 : 1.0) * joint * 1.05, gl_VertexID < 2 ? rim.x - px : rim.y + px);
  vec2 p = (dir * at.x + vec2(-dir.y, dir.x) * at.y) / halfs;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
}`;
/** This picture and the next lie end to end in the same drawer. */
const drawerFrag = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 halfs;
uniform vec2 dir;
uniform vec2 rim;
uniform float px;
uniform float reach;
uniform vec3 pull;    // shift, smear, side
uniform float taps;
uniform float joint;
uniform vec2 sheet;   // half the paper, which is larger than the stage
uniform vec2 dots;    // and its pixels
uniform sampler2D pages;
void main() {
  vec2 q = vec2(gl_FragCoord.x * px, 2.0 * halfs.y - gl_FragCoord.y * px) - halfs;
  vec2 at = vec2(dot(q, dir), dot(q, vec2(-dir.y, dir.x))); // along and across the drawer
  vec2 c = vec2(0.0);
  float part = pull.y / taps;
  float lod = part > px ? log2(part / px) + 0.9 : 0.0; // each look is as wide as the way to the next
  for (int k = 0; k < 18; k++) {
    if (float(k) >= taps) break;
    float x = pull.x + (float(k) + 0.5) * part - 0.5 * pull.y;
    // Only one end of the drawer can be at this place.
    float next = step((at.x - x) * pull.z, -joint);
    vec2 p = dir * (at.x - x + next * pull.z * reach) + vec2(-dir.y, dir.x) * at.y;
    vec2 u = vec2(sheet.x + p.x, sheet.y - p.y) / (px * dots);
    vec2 in_ = clamp((0.5 - abs(u - 0.5)) * dots / max(part / px, 1.0), 0.0, 1.0);
    vec4 f = textureLod(pages, u, lod) * in_.x * in_.y;
    c += mix(f.xy, f.zw, next);
  }
  float w = clamp((at.y - rim.x) / px + 0.5, 0.0, 1.0) * clamp((rim.y - at.y) / px + 0.5, 0.0, 1.0);
  o = vec4(c / taps * w, 0.0, 0.0);
}`;
const ringDoneVert = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;
const ringDoneFrag = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D seen;
uniform vec4 ink;
uniform vec4 paper;
uniform vec4 accent;
${glslKit}
void main() {
  vec2 c = textureLod(seen, uv, 0.0).xy;
  // The eye sees one thousandth of white in black, so the last thousandths are given back to the ink.
  float bare = clamp((1.0 - c.x - c.y - 0.008) / 0.984, 0.0, 1.0);
  c *= (1.0 - bare) / max(c.x + c.y, 0.0001);
  vec4 s = ink * c.x + accent * c.y + paper * bare;
  vec3 v = s.a > 0.0 ? toSrgb(s.rgb / s.a) : vec3(0.0);
  o = vec4((v + dither(gl_FragCoord.xy)) * s.a, s.a);
}`;

/** One cut letter on the graphics card. */
export interface RingFace { glyph: RingGlyph; cut: RingCut; field: Tex; sums: Tex }
/** One picture of it: the angle of every ring, how far it sweeps, and the red. */
export interface RingPicture { face: RingFace | null; angle: Float64Array; sweep: Float64Array; red: number; drain: number; from: number }

export class RingPress {
  readonly g: GL;
  private near: Program;
  private runs: Program;
  private fast: Program;
  private drawer: Program;
  private done: Program;
  private seen;
  private pages: { tex: WebGLTexture; fbo: WebGLFramebuffer; width: number; height: number };
  private kept = '';

  constructor(canvas: HTMLCanvasElement) {
    const g = (this.g = new GL(canvas)), { gl } = g;
    this.near = g.program(ringVert, ringNearFrag(false));
    this.runs = g.program(ringVert, ringNearFrag(true));
    this.fast = g.program(ringVert, ringFastFrag);
    this.drawer = g.program(drawerVert, drawerFrag);
    this.done = g.program(ringDoneVert, ringDoneFrag);
    this.seen = g.target(4, 4, { float: true, linear: false });
    this.pages = { tex: gl.createTexture()!, fbo: gl.createFramebuffer()!, width: 0, height: 0 };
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

  /** Forget the two pictures in the drawers. */
  stale() { this.kept = ''; }

  private rings(p: RingPicture, page: number, halfs: readonly number[], px: number) {
    if (!p.face) return;
    const { gl } = this.g, { cut, glyph, field, sums } = p.face;
    const far = cut.edge[cut.count];
    for (let i = 0; i < cut.count; i++) {
      const arc = (p.sweep[i] * cut.edge[i + 1]) / px;
      const hot = i === p.red && p.drain < 1, runs = hot && p.drain > 0;
      (runs ? this.runs : arc > 6 ? this.fast : this.near).use({
        halfs, centre: cut.centre, rim: [cut.edge[i], cut.edge[i + 1]], ends: [i ? 1 : 0, i < cut.count - 1 ? 1 : 0], px,
        pose: [Math.cos(p.angle[i]), Math.sin(p.angle[i]), p.sweep[i]], red: [hot ? 1 : 0, p.drain, p.from], page,
        field, box: [glyph.box[0] - cut.centre[0], glyph.box[1] - cut.centre[1], glyph.box[2], glyph.box[3]], taps: arc < 0.6 ? 1 : 5,
        sums, table: [far, cut.rows],
      });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, (RING_SEGMENTS + 1) * 2);
    }
  }

  /** Both pictures into one texture: this one in the first two channels, the next one in the others. */
  private print(now: RingPicture, next: RingPicture, halfs: readonly number[], px: number, key: string) {
    const { g, pages } = this, { gl } = g, rim = Math.round(RING_RIM / px), w = g.canvas.width + rim * 2, h = g.canvas.height + rim * 2;
    const mark = `${key}|${w}x${h}|${now.angle}|${now.sweep}|${now.drain}|${next.angle}`;
    if (mark === this.kept) return;
    this.kept = mark;
    const all = halfs.map((v) => v + rim * px);
    if (pages.width !== w || pages.height !== h) {
      Object.assign(pages, { width: w, height: h });
      gl.bindTexture(gl.TEXTURE_2D, pages.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, pages.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, pages.tex, 0);
    }
    g.begin(pages);
    g.blend('add');
    this.rings(now, 0, all, px);
    this.rings(next, 1, all, px);
    gl.bindTexture(gl.TEXTURE_2D, pages.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
  }

  /** `pull` holds shift and smear for each drawer, or nothing while they are shut. */
  draw(now: RingPicture, next: RingPicture, halfs: readonly number[], strips: RingStrips, pull: Float64Array | null, colours: Record<'ink' | 'paper' | 'accent', number[]>, quality: number, key: string) {
    const { g } = this, { gl } = g;
    const px = 2 / Math.min(g.canvas.width, g.canvas.height);
    if (pull) this.print(now, next, halfs, px, key);
    g.resize(this.seen, g.canvas.width, g.canvas.height);
    g.begin(this.seen);
    g.blend('add');
    if (!pull) this.rings(now, 0, halfs, px);
    else for (let j = 0; j < strips.count; j++) {
      const smear = pull[j * 2 + 1];
      this.drawer.use({
        halfs, dir: strips.dir, rim: [strips.cut[j], strips.cut[j + 1]], px, reach: strips.reach, joint: strips.joint,
        sheet: halfs.map((v) => v + Math.round(RING_RIM / px) * px), dots: [this.pages.width, this.pages.height],
        pull: [pull[j * 2], smear, strips.side[j]], taps: smear < px * 0.3 ? 1 : Math.min(Math.round(12 + 6 * quality), Math.ceil(smear / px / 1.5) + 1), pages: this.pages,
      });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    g.blend('off');
    g.begin(null, null);
    this.done.use({ seen: this.seen, ...colours });
    g.draw();
  }

  dispose() {
    this.g.gl.deleteTexture(this.pages.tex);
    this.g.gl.deleteFramebuffer(this.pages.fbo);
    this.g.dispose();
  }
}
