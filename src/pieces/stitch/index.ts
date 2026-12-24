import {
  GL, Shutter, Sim, at, clamp, color, curves, define, font, hash, linear, mix, noise1, num, quadVert, smooth, stream, text,
  type CommonOptions, type Host, type InputTrack, type Mesh, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { planStitches, type StitchPlan } from './plan';
import { stitchFrag, stitchHoleFrag, stitchHoleVert, stitchLens, stitchSoft, stitchRibbonFrag, stitchRibbonVert, stitchShade, stitchVert } from './shaders';

/**
 * Stitch: a word machine-sewn into canvas by one thread, then undone by pulling that thread.
 *
 * strokes.ts finds the strokes of any glyph, plan.ts digitises them the way an embroidery machine
 * wants them, and this file runs the needle, the camera, the light and the loose thread.
 */
const params = {
  text: text('UN\nDONE', '文字', { max: 30, multiline: true, hint: '中文、英文、混排都可以，可換行' }),
  font: font('900 "Helvetica Neue Condensed Black", "Arial Narrow", "Roboto Condensed", "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  cloth: color('#e3e1dc', '帆布顏色', { clear: true, hint: '設為透明時只留下繡線、影子和針孔' }),
  yarn: color('#0a0a0a', '繡線顏色'),
  live: color('#f0240a', '動線顏色', { hint: '正在走針或被抽走的那一段線' }),
  thread: num(9.5, '線粗', { min: 6, max: 24, step: 0.5, unit: '‰', hint: '相對於字級；越細針數越多' }),
  longest: num(40, '最長針', { min: 4, max: 48, step: 1, unit: '線寬', hint: '筆畫比這更寬時，改用磚形接針' }),
  gloss: num(1, '線的光澤', { min: 0, max: 2, hint: '0 像棉線，2 像人造絲' }),
  weave: num(1.25, '布紋粗細', { min: 0.5, max: 2.5, step: 0.05, unit: '線寬', hint: '一根紗的寬度，以繡線為準' }),
  pucker: num(1, '布面皺縮', { min: 0, max: 2, hint: '繡線把布拉緊的程度' }),
  rake: num(24, '斜光角度', { min: 10, max: 60, step: 1, unit: '°', hint: '越低，線的影子越長' }),
  crop: num(0.92, '取景', { min: 0.6, max: 2, step: 0.01, unit: '×', hint: '0.9 看得到整個字，1 以上會切出畫面' }),
  angle: num(1, '側拍角度', { min: -1.4, max: 1.4, step: 0.05, unit: '×', hint: '0 是正上方，負值從右邊拍' }),
  depth: num(1, '景深', { min: 0, max: 2 }),
};
type Options = Values<typeof params> & CommonOptions;

function score(_: Options, n: number): Score {
  // Five strikes in time, then the machine opens up. The plan gives the sewing its phrases: letters, and the strokes in them.
  const slow = Math.min(5, n * 0.3);
  return {
    tracks: {
      feed: { label: '走針', unit: '針', keys: [{ t: 0, v: -0.24, e: [0.4, 0, 0.8, 0.6] }, { t: 0.26, v: 0, e: 'linear' }, { t: 0.98, v: slow * 0.44, e: 'linear' }, { t: 1.38, v: slow, e: [0.55, 0, 0.8, 0.7] }, { t: 1.8, v: slow + (n - slow) * 0.07, e: [0.33, 0.33, 0.72, 0.86] }, { t: 4.65, v: n, e: [0.3, 0, 0.8, 0.6] }, { t: 5.2, v: n + 1 }] },
      zoom: { label: '鏡頭拉遠', keys: [{ t: 0, v: 0, e: 'linear' }, { t: 1.3, v: 0.035, e: [0.5, 0, 0.7, 0.8] }, { t: 2.4, v: 0.54, e: [0.3, 0.3, 0.2, 1] }, { t: 4.75, v: 1, e: 'linear' }, { t: 8.4, v: 1.03, e: [0.7, 0, 0.2, 1] }, { t: 9.5, v: 0 }] },
      tilt: { label: '俯仰', unit: '°', keys: [{ t: 0, v: 50, e: 'linear' }, { t: 1.4, v: 46, e: [0.5, 0, 0.2, 1] }, { t: 4.9, v: 30, e: 'linear' }, { t: 8.4, v: 26, e: curves.swing }, { t: 9.5, v: 50 }] },
      yaw: { label: '側角', unit: '°', keys: [{ t: 0, v: 24, e: 'linear' }, { t: 1.4, v: 20, e: [0.5, 0, 0.2, 1] }, { t: 5, v: -25, e: 'linear' }, { t: 8.4, v: -21, e: curves.swing }, { t: 9.5, v: 24 }] },
      sun: { label: '光的方位', unit: '°', keys: [{ t: 0, v: 132, e: 'linear' }, { t: 2, v: 138, e: [0.4, 0, 0.6, 1] }, { t: 4.6, v: 128, e: [0.3, 0, 0.6, 1] }, { t: 6.4, v: 66, e: 'linear' }, { t: 8.4, v: 58, e: curves.swing }, { t: 9.5, v: 132 }] },
      tug: { label: '拉線頭', unit: '×', keys: [{ t: 6, v: 0, e: [0.6, 0, 0.15, 1] }, { t: 6.45, v: 1, e: 'linear' }, { t: 8, v: 1, e: [0.5, 0, 0.8, 0.5] }, { t: 8.4, v: 3 }] },
      pull: { label: '抽線', keys: [{ t: 6.35, v: 0, e: [0.62, 0, 0.72, 0.62] }, { t: 8.05, v: 1 }] },
      heal: { label: '布面復原', keys: [{ t: 8.6, v: 0, e: [0.5, 0, 0.6, 1] }, { t: 9.42, v: 1 }] },
    },
    marks: [{ t: 0.26, label: '第一針' }, { t: 1.38, label: '加速' }, { t: 4.65, label: '繡完' }, { t: 6, label: '拉緊' }, { t: 6.45, label: '開始抽線' }, { t: 8.05, label: '全部拆完' }],
    hold: 6,
    end: 9.5,
  };
}

const LENS = Math.tan((13.5 * Math.PI) / 180); // half the vertical angle of view
const CUT = 0.38; // the thread is cut this far into the needle's way out
const EYE = 0.232; // how far up the needle its eye is
const DIVE = 4.6; // how deep the point goes, in threads: the eye stays in sight
const NODES = 52; // points along any loose thread
const LOW = 26; // of the working thread's points, this many lie between cloth and needle eye
const FINER = 3; // drawn points per simulated one
const SHAFT = 12; // points along the needle
const PANE = 0.15; // where the window's bar falls, in stage heights from the middle
const COPIES = 8; // most moments of needle and thread drawn into one frame
const BRUSH = [44, 28] as const;

interface Tail { live: boolean; loose: boolean; tugged: boolean; rest: number; home: [number, number, number]; p: Float64Array; q: Float64Array }
interface Hand { x: number; y: number; vx: number; vy: number; on: number; lean: Float32Array }
type Point = [number, number, number];
interface Aim { eye: number[]; R: number[]; U: number[]; F: number[]; span: number; dist: number; look: number[] }

const TILE = 1024;
const YARNS = 48; // across one tile, each way
let canvasShared: Uint8Array | null = null;
/** A tile of plain-woven raw cotton: height, tone, and the slope of the height both ways. Shared by every instance. */
function canvasTile(): Uint8Array {
  if (canvasShared) return canvasShared;
  const S = TILE, per = S / YARNS, height = new Float32Array(S * S), tone = new Float32Array(S * S);
  const turn = (2 * Math.PI) / S;
  // Every yarn wanders and swells a little along its way; whole numbers of waves keep the tile closed.
  const yarns = Array.from({ length: YARNS * 2 }, (_, i) => {
    const h = (k: number) => hash(i, k, 77);
    const thick = 0.5 + (h(1) - 0.5) * 0.16, swell = h(2) > 0.7 ? 0.24 : 0.07;
    const at = new Float32Array(S), wide = new Float32Array(S);
    for (let y = 0; y < S; y++) {
      at[y] = 0.09 * Math.sin(y * turn * (2 + Math.floor(h(3) * 4)) + h(4) * 6.28) + 0.05 * Math.sin(y * turn * (7 + Math.floor(h(5) * 9)) + h(6) * 6.28);
      wide[y] = thick + swell * Math.max(0, Math.sin(y * turn * (1 + Math.floor(h(7) * 2)) + h(8) * 6.28)) ** 3 + 0.03 * Math.sin(y * turn * (11 + Math.floor(h(9) * 14)) + h(10) * 6.28);
    }
    return { at, wide, tone: h(11) - 0.5, seed: h(12) * 100 };
  });
  // A million texels: everything that repeats comes out of tables.
  const rise = Float32Array.from({ length: S }, (_, k) => Math.cos(Math.PI * (k / per - 0.5)) * 0.24);
  const round = Float32Array.from({ length: 257 }, (_, k) => Math.sqrt(1 - (k / 128 - 1) ** 2) * 0.46);
  const wrap = Float32Array.from({ length: 257 }, (_, k) => (Math.asin(k / 128 - 1) * 6.6 * 1024) / 6.2832);
  const wave = Float32Array.from({ length: 1024 }, (_, k) => Math.sin((k / 1024) * 6.2832) * 0.5);
  const grit = Float32Array.from({ length: 4096 }, (_, k) => hash(k, 5, 31) - 0.5);
  /** One yarn system at a point: across in yarns, along in pixels. Height over the middle of the cloth, or nothing. */
  let top = 0, shade = 0;
  const lay = (first: number, across: number, along: number, sign: number) => {
    const near = Math.floor(across), side = across - near < 0.5 ? -1 : 1;
    for (let k = 0; k < 2; k++) {
      const n = near + k * side, i = (n + YARNS) % YARNS, q = yarns[first + i], d = (across - n - 0.5 - q.at[along]) / q.wide[along];
      if (d <= -1 || d >= 1) continue;
      const u = ((d + 1) * 128) | 0;
      // Fibres are spun in at a slant.
      const f = wave[(wrap[u] + along * 174 + q.seed * 97 + 4096) & 1023] + grit[(((d * 5 + along * 0.32 + 8) | 0) * 61 + i * 137 + first) & 4095];
      const z = rise[along] * (i % 2 ? -sign : sign) + round[u] + f * 0.075 + q.tone * 0.08;
      if (z > top) { top = z; shade = q.tone * 0.7 + f * 0.3; }
    }
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    top = -0.35; shade = -0.3;
    lay(0, x / per, y, 1);
    lay(YARNS, y / per, x, -1);
    height[y * S + x] = top; tone[y * S + x] = shade;
  }
  // Raw cotton keeps a few specks of seed hull and stray fibres.
  const rand = stream(91);
  for (let i = 0; i < 26; i++) {
    let x = rand() * S, y = rand() * S, a = rand() * 6.28;
    const dark = rand() < 0.6, long = dark ? 5 + rand() * 9 : 40 + rand() * 90, bend = (rand() - 0.5) * 0.09;
    for (let k = 0; k < long; k++) {
      a += bend; x += Math.cos(a); y += Math.sin(a);
      for (const [u, v] of dark ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0], [1, 0]]) {
        const j = (((Math.floor(y) + v) % S) + S) % S * S + (((Math.floor(x) + u) % S) + S) % S;
        tone[j] = dark ? -1.1 : 0.55;
        height[j] += dark ? 0.02 : 0.16;
      }
    }
  }
  const out = new Uint8Array(S * S * 4), slope = per / 2 / 1.9; // to height per yarn, both in yarns
  for (let y = 0, k = 0; y < S; y++) {
    const up = ((y + S - 1) % S) * S, down = ((y + 1) % S) * S;
    for (let x = 0; x < S; x++, k += 4) {
      const byte = (v: number) => Math.round(clamp(v) * 255);
      out[k] = byte(height[y * S + x] * 0.8 + 0.25);
      out[k + 1] = byte(tone[y * S + x] * 0.5 + 0.5);
      out[k + 2] = byte(0.5 + (height[y * S + ((x + 1) % S)] - height[y * S + ((x + S - 1) % S)]) * slope * 0.5);
      out[k + 3] = byte(0.5 + (height[down + x] - height[up + x]) * slope * 0.5);
    }
  }
  return (canvasShared = out);
}

/** How the cloth lies: broad low waves. Height, unevenness, slope both ways; repeating. */
function drapeTile(S: number): Uint8Array {
  const soft = (f: number) => f * f * (3 - 2 * f);
  const layer = (parts: number[][], seed: number) => {
    const v = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) for (const [n, share] of parts) {
      const u = (x / S) * n, w = (y / S) * n, i = Math.floor(u), j = Math.floor(w);
      const h = (a: number, b: number) => hash(a % n, b % n, n + seed);
      v[y * S + x] += share * mix(mix(h(i, j), h(i + 1, j), soft(u - i)), mix(h(i, j + 1), h(i + 1, j + 1), soft(u - i)), soft(w - j));
    }
    return v;
  };
  const wave = layer([[3, 0.6], [7, 0.3], [15, 0.1]], 0), tone = layer([[9, 0.6], [31, 0.4]], 50);
  const out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = wave[y * S + ((x + 1) % S)] - wave[y * S + ((x + S - 1) % S)], dy = wave[((y + 1) % S) * S + x] - wave[((y + S - 1) % S) * S + x];
    out.set([wave[y * S + x] * 255, tone[y * S + x] * 255, clamp(0.5 + dx * 9) * 255, clamp(0.5 + dy * 9) * 255], (y * S + x) * 4);
  }
  return out;
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = new Shutter(g);
  const sewing = g.program(stitchVert, stitchFrag);
  const holes = g.program(stitchHoleVert, stitchHoleFrag);
  const shade = g.program(quadVert, stitchShade);
  const lens = g.program(quadVert, stitchLens);
  const ribbon = g.program(stitchRibbonVert, stitchRibbonFrag);
  const cast = g.target(4, 4, { float: true });
  const lit = g.target(4, 4, { float: true });
  const over = g.target(4, 4, { float: true });
  const soft = g.target(4, 4, { float: true });
  const blur = g.program(quadVert, stitchSoft);
  // Ribbons are strips of points and sides; where they run is worked out on the GPU. One instance per moment.
  const strip = (points: number, step: number) => {
    const corner = new Float32Array(points * 4), index = new Uint16Array((points - 1) * 6);
    for (let i = 0; i < points; i++) {
      corner.set([i * step, -1, i * step, 1], i * 4);
      if (i) index.set([i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1], (i - 1) * 6);
    }
    return g.mesh({ corner: { size: 2, data: corner }, copy: { size: 1, data: Float32Array.from({ length: COPIES }, (_, i) => i), instanced: true } }, ['corner', 'copy'], index);
  };
  const threadStrip = strip((NODES - 1) * FINER + 1, 1 / FINER);
  const needleStrip = strip(SHAFT, 1);
  // Rows of the rope texture: loose thread and the end left in the needle, a row per copy; then what else they need to know.
  const ropeData = new Float32Array(NODES * COPIES * 4 * 4);
  const ropes: Tex = { tex: gl.createTexture()!, width: NODES, height: COPIES * 4 };
  gl.bindTexture(gl.TEXTURE_2D, ropes.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, NODES, COPIES * 4, 0, gl.RGBA, gl.FLOAT, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  /** Lay `n` points into a row, stretched over its whole width. */
  const layRope = (row: number, p: Float64Array, from: number, n: number, weight: number) => {
    let run = 0;
    const a = row * NODES * 4, b = (row + COPIES * 2) * NODES * 4;
    for (let k = 0; k < NODES; k++) {
      const u = (k / (NODES - 1)) * (n - 1), i = Math.min(n - 2, Math.floor(u)), f = u - i, q = (from + i) * 3, o = a + k * 4;
      for (let c = 0; c < 3; c++) ropeData[o + c] = p[q + c] + (p[q + 3 + c] - p[q + c]) * f;
      if (k) run += Math.hypot(ropeData[o] - ropeData[o - 4], ropeData[o + 1] - ropeData[o - 3], ropeData[o + 2] - ropeData[o - 2]);
      ropeData[o + 3] = run;
      ropeData[b + k * 4] = weight;
    }
    for (let k = 0; k < NODES; k++) ropeData[b + k * 4 + 1] = run;
  };
  const tips = new Float32Array(COPIES * 4);
  const canvas = g.texture({ data: canvasTile(), width: TILE, height: TILE, channels: 4 }, { repeat: true, mipmap: true });
  const drape = g.texture({ data: drapeTile(128), width: 128, height: 128, channels: 4 }, { repeat: true, mipmap: true });
  const brushBytes = new Uint8Array(BRUSH[0] * BRUSH[1] * 2).fill(128);
  let brushed = false; // does the texture hold anything but rest?
  const brush = g.texture({ data: brushBytes, width: BRUSH[0], height: BRUSH[1], channels: 2 });

  // Two float layers and depth: what the light pass needs to know about every pixel.
  const layers = [0, 1].map(() => gl.createTexture()!);
  const frame = gl.createFramebuffer()!;
  const deep = gl.createRenderbuffer()!;
  let bw = 0, bh = 0;
  const g0: Tex = { tex: layers[0], width: 0, height: 0 }, g1: Tex = { tex: layers[1], width: 0, height: 0 };
  const sizeLayers = (w: number, h: number) => {
    if (w === bw && h === bh) return;
    bw = w; bh = h;
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    layers.forEach((tex, i) => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, tex, 0);
    });
    gl.bindRenderbuffer(gl.RENDERBUFFER, deep);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, deep);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  };

  let plan: StitchPlan | null = null;
  let stitches: Mesh | null = null;
  let coarse: Mesh | null = null; // the same with fewer points along, for when they are small on screen
  let pricks: Mesh | null = null;
  let field: Tex | null = null;

  /* One stitch, as seen from the sewing list. */
  const E = (i: number, c: number) => plan!.ends[clamp(i, 0, Math.max(0, plan!.count - 1)) * 4 + c];
  const axis: Point = [0.05, 0.06, 0.9969];
  const needleLength = () => plan!.thread * 34;
  /** Which stitch is being sewn. The track runs evenly; the plan's phrasing says how much work each stitch is. */
  const needleAt = (t: number) => {
    const { pace, count: n } = plan!, v = at(host.score, 'feed', t);
    if (v <= 0 || v >= n) return Math.min(v, n + 1);
    let a = 0, b = n;
    while (b - a > 1) { const m = (a + b) >> 1; if (pace[m] <= v) a = m; else b = m; }
    return a + clamp((v - pace[a]) / (pace[a + 1] - pace[a] || 1));
  };
  /** Stitches left while the thread is pulled. The hand pulls evenly; the cloth lets go in fits, corner by corner. */
  const leftAt = (t: number) => {
    const { toil, count: n } = plan!, want = toil[n] * (1 - at(host.score, 'pull', t));
    if (want >= toil[n]) return n;
    let a = 0, b = n;
    while (b - a > 1) { const m = (a + b) >> 1; if (toil[m] <= want) a = m; else b = m; }
    return a + clamp((want - toil[a]) / (toil[a + 1] - toil[a] || 1));
  };
  /** Where sewing is going on around stitch f: the mean of its neighbours. */
  let sums = new Float64Array(2);
  const front = (f: number, c: number, few = 0) => {
    const n = plan!.count;
    if (!n) return 0;
    const half = few || 11 + Math.min(Math.max(0, f) * 0.3, n * 0.06);
    const a = clamp(Math.floor(f - half), 0, n - 1), b = clamp(Math.ceil(f + half), a + 1, n);
    return (sums[b * 2 + c] - sums[a * 2 + c]) / (b - a);
  };

  /** Needle tip at a feed value. One strike a stitch: up, across while it is clear of the cloth, down, and a moment's stop. */
  const tipAt = (f: number, out: Point) => {
    const n = plan!.count, w = plan!.thread;
    if (f < 0 || f >= n) {
      const away = f < 0 ? -f : f - n;
      const lift = w * 150 * away ** 1.6 - w * DIVE * (1 - smooth(0, 0.07, away));
      for (let c = 0; c < 3; c++) out[c] = (c < 2 ? E(f < 0 ? 0 : n - 1, f < 0 ? c : c + 2) : 0) + axis[c] * lift;
      return;
    }
    const i = Math.floor(f), u = f - i, go = smooth(0.2, 0.7, u);
    for (let c = 0; c < 2; c++) out[c] = mix(i ? E(i - 1, c + 2) : E(0, c), E(i, c + 2), go);
    const len = Math.hypot(E(i, 2) - E(i, 0), E(i, 3) - E(i, 1));
    out[2] = -w * DIVE + smooth(0.07, 0.42, u) * (1 - smooth(0.68, 0.93, u)) * (w * (DIVE + 5) + len * 0.12);
  };
  const tip: Point = [0, 0, 0];
  const work = new Float64Array(NODES * 3);

  /** The thread from the last hole, through the eye, up to the spool somewhere off frame. */
  const workingThread = (f: number, t: number, p: Float64Array) => {
    const n = plan!.count, w = plan!.thread, L = needleLength();
    tipAt(f, tip);
    const i = clamp(Math.floor(f), 0, n - 1);
    const eye: Point = [tip[0] + axis[0] * L * EYE, tip[1] + axis[1] * L * EYE, tip[2] + axis[2] * L * EYE];
    // Until the needle has arrived there is no thread in the cloth, only the end it carries.
    const sunk = f < 0 ? smooth(-0.12, 0, f) : 1, c0 = f >= n ? 2 : 0;
    const from: Point = [mix(eye[0], E(i, c0), sunk), mix(eye[1], E(i, c0 + 1), sunk), mix(eye[2], -w * 1.4, sunk)];
    const span = Math.hypot(eye[0] - from[0], eye[1] - from[1], eye[2] - from[2]);
    const u = f - Math.floor(f);
    const slack = f >= n ? 0.06 : f < 0 ? 0 : 0.3 * (1 - smooth(0.55, 1, u)) + 0.12;
    const sway = noise1(t * 2.1, 4) * 0.5;
    for (let k = 0; k < LOW; k++) {
      const s = k / (LOW - 1), arc = 4 * s * (1 - s) * span * slack;
      p[k * 3] = mix(from[0], eye[0], s) - arc * (0.5 + sway);
      p[k * 3 + 1] = mix(from[1], eye[1], s) + arc * 0.35;
      p[k * 3 + 2] = mix(from[2], eye[2], s) + arc * 0.8;
    }
    const top: Point = [tip[0] + axis[0] * L * 0.9 - w * 2, tip[1] + axis[1] * L * 0.9 - w * 0.4, tip[2] + axis[2] * L * 0.9 + w];
    const reach = Math.max(host.width, host.height) * 0.9;
    for (let k = LOW; k < NODES; k++) {
      const s = (k - LOW + 1) / (NODES - LOW);
      if (s < 0.4) {
        const q = s / 0.4;
        for (let c = 0; c < 3; c++) p[k * 3 + c] = mix(eye[c], top[c], q) + (c === 0 ? -w * 1.4 : 0) * Math.sin(Math.min(1, q * 4) * Math.PI * 0.5) * (1 - q);
      } else {
        const q = (s - 0.4) / 0.6, wave = Math.sin(q * 5 - t * 9) * w * 3 * q;
        p[k * 3] = top[0] + reach * (0.2 * q + 0.2 * q * q) + wave;
        p[k * 3 + 1] = top[1] + reach * 0.24 * q - wave;
        p[k * 3 + 2] = top[2] + reach * 0.7 * q;
      }
    }
  };

  /* ---- the thread once it is cut: a rope lying on canvas, then pulled ---- */
  let cutAt = 0;
  let timed: Score | null = null;
  const tail = new Sim<Tail>({
    dt: 1 / 240,
    init: () => ({ live: false, loose: false, tugged: false, rest: 0, home: [0, 0, 0], p: new Float64Array(NODES * 3), q: new Float64Array(NODES * 3) }),
    clone: (s) => ({ ...s, home: [...s.home], p: s.p.slice(), q: s.q.slice() }),
    advance(s, t) {
      if (!plan || !plan.count || t < cutAt) return;
      const w = plan.thread, { p, q } = s;
      if (!s.live) {
        s.live = true;
        const full = new Float64Array(NODES * 3);
        workingThread(plan.count + CUT, cutAt, full);
        for (let k = 0; k < NODES; k++) {
          const u = (k / (NODES - 1)) * (LOW - 1), j = Math.min(LOW - 2, Math.floor(u));
          for (let c = 0; c < 3; c++) p[k * 3 + c] = mix(full[j * 3 + c], full[(j + 1) * 3 + c], u - j);
          // Springs back from the blade, with a twist left in it from the spool.
          const e = k / (NODES - 1);
          q[k * 3] = p[k * 3] - (Math.sin(e * 4) * 50 * e - 70 * e) * w * 0.003;
          q[k * 3 + 1] = p[k * 3 + 1] - (Math.cos(e * 4) * 36 * e + 300 * e) * w * 0.003;
          q[k * 3 + 2] = p[k * 3 + 2];
          if (k) s.rest += Math.hypot(p[k * 3] - p[k * 3 - 3], p[k * 3 + 1] - p[k * 3 - 2], p[k * 3 + 2] - p[k * 3 - 1]);
        }
        s.rest /= NODES - 1;
      }
      const tug = at(host.score, 'tug', t);
      const g1 = leftAt(t);
      const z = (NODES - 1) * 3;
      if (tug > 0 && !s.tugged) { s.tugged = true; s.home = [p[z], p[z + 1], p[z + 2]]; }
      s.loose = s.tugged && g1 <= 0;
      const i = Math.floor(g1), u = g1 - i;
      // At speed the zigzag of single stitches is a blur, and the thread comes from the middle of it.
      const rush = smooth(60, 300, (leftAt(t - 0.02) - g1) / 0.02);
      const foot: Point = [mix(mix(E(i, 0), E(i, 2), u), front(g1, 0, 9), rush), mix(mix(E(i, 1), E(i, 3), u), front(g1, 1, 9), rush), g1 < plan.count ? w * 0.8 : 0];
      const out: Point = [host.width * 0.62 + w * 20, -host.height * 0.34, w * 16];
      const hand: Point = [mix(s.home[0], out[0], tug), mix(s.home[1], out[1], tug) + Math.sin(t * 19) * w * 3 * Math.min(1, tug), mix(s.home[2], out[2], Math.min(1.4, tug))];
      if (s.tugged && !s.loose) {
        // The hand takes in what the cloth lets go. Held at a corner the thread is a straight line; when it slips, some slack runs through.
        const span = Math.hypot(hand[0] - foot[0], hand[1] - foot[1], hand[2] - foot[2]) / (NODES - 1);
        const free = Math.min(1, (leftAt(t - 0.02) - g1) / 0.02 / 900);
        const want = span * (1.003 + 0.05 * free);
        s.rest = Math.max(span * 1.002, s.rest + (want - s.rest) * (want < s.rest ? 0.07 : 0.4));
      }
      const fall = (w * 420) / 240 / 240, drag = s.tugged ? 0.988 : 0.982;
      for (let k = 0; k < NODES; k++) {
        const a = k * 3;
        for (let c = 0; c < 3; c++) {
          const v = (p[a + c] - q[a + c]) * drag;
          q[a + c] = p[a + c];
          p[a + c] += v - (c === 2 ? fall : 0);
        }
      }
      // Keep the length, and resist bending over two spans and over six.
      const pull = (k: number, gap: number, stiff: number, want: number, only: boolean) => {
        const a = k * 3, b = a - gap * 3;
        const dx = p[a] - p[b], dy = p[a + 1] - p[b + 1], dz = p[a + 2] - p[b + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        if (only && d > want) return;
        const f = ((d - want) / d) * 0.5 * stiff;
        p[a] -= dx * f; p[a + 1] -= dy * f; p[a + 2] -= dz * f;
        p[b] += dx * f; p[b + 1] += dy * f; p[b + 2] += dz * f;
      };
      const { rest } = s;
      for (let it = 0; it < 14; it++) {
        if (!s.loose) p.set(foot, 0);
        if (s.tugged) p.set(hand, z);
        for (let k = 1; k < NODES; k++) {
          pull(k, 1, 1, rest, false);
          if (k > 1) pull(k, 2, 0.6, rest * 1.97, true);
          if (k > 5) pull(k, 6, 0.22, rest * 5.91, true);
        }
      }
      for (let k = 0; k < NODES; k++) {
        const a = k * 3;
        if (p[a + 2] < w * 0.5 && (k || s.loose)) {
          p[a + 2] = w * 0.5;
          const grip = s.tugged ? 0.1 : 0.4; // canvas holds on to thread
          q[a] = mix(q[a], p[a], grip);
          q[a + 1] = mix(q[a + 1], p[a + 1], grip);
        }
      }
    },
  }, host.input);

  /* ---- camera: starts on the first stitches, follows the needle loosely, ends across the whole word ---- */
  const axes = (yaw: number, tilt: number, roll: number) => {
    const F = [-Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), -Math.cos(tilt) * Math.cos(yaw)];
    const rl = Math.hypot(F[2], F[0]), r0 = [-F[2] / rl, 0, F[0] / rl];
    const u0 = [r0[1] * F[2] - r0[2] * F[1], r0[2] * F[0] - r0[0] * F[2], r0[0] * F[1] - r0[1] * F[0]];
    const c = Math.cos(roll), s = Math.sin(roll);
    return { F, R: r0.map((v, i) => v * c + u0[i] * s), U: u0.map((v, i) => v * c - r0[i] * s) };
  };
  const RAD = Math.PI / 180;
  /** Seen at an angle, a long word needs more room than a stack: the shape of the text decides how far aside we stand. */
  const pose = (t: number, wide: number) => {
    const s = host.score, z = clamp(at(s, 'zoom', t));
    const k = mix(1, host.opts.angle * wide, z);
    const yaw = at(s, 'yaw', t) * k + noise1(t * 0.22, 5) * 1.1 * alive(t);
    return axes(yaw * RAD, at(s, 'tilt', t) * mix(1, 0.35 + 0.65 * Math.min(1, Math.abs(host.opts.angle)), z) * RAD, -0.32 * yaw * z * RAD);
  };
  const alive = (t: number) => smooth(0, 1, t) * (1 - smooth(host.score.end - 1, host.score.end, t)); // the last frame has to meet the first
  let framing: { x: number; y: number; span: number; wide: number } | null = null;
  /** Where to stand so that the word, seen from the angle of the hold, fills the frame as asked. */
  const frameWord = () => {
    const { box, lines } = plan!, a = host.width / host.height, wide = smooth(0.7, 2.6, (box.x1 - box.x0) / (box.y1 - box.y0));
    if (!plan!.count) return { x: 0, y: 0, span: host.height, wide };
    const { F, R, U } = pose(host.score.hold, wide);
    let x = (box.x0 + box.x1) / 2, y = (box.y0 + box.y1) / 2, span = host.height;
    for (let turn = 0; turn < 24; turn++) {
      const d = span / 2 / LENS, eye = [x - F[0] * d, y - F[1] * d, -F[2] * d];
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const line of lines) for (const px of [line.x0, line.x1]) for (const py of [line.y0, line.y1]) {
        const v = [px - eye[0], py - eye[1], -eye[2]], dot = (q: number[]) => v[0] * q[0] + v[1] * q[1] + v[2] * q[2];
        const z = Math.max(d * 0.2, dot(F)), sx = dot(R) / z / LENS / a, sy = dot(U) / z / LENS;
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
      }
      // Slide until it is centred on screen, step back until the wider side fits.
      const mx = ((x0 + x1) / 2) * (span / 2) * a, my = ((y0 + y1) / 2) * (span / 2);
      x += (R[0] * mx + U[0] * my) * 0.8; y += (R[1] * mx + U[1] * my) * 0.8;
      span *= Math.max((x1 - x0) / 2, (y1 - y0) / 2) ** 0.8;
    }
    // What the crop costs is taken from the beginning: the end of the word is where the thread will be picked up.
    const lost = (1 - 1 / Math.max(1, host.opts.crop)) * span * 0.42;
    x += (R[0] * a * 0.7 - U[0] * 1.85) * lost; y += (R[1] * a * 0.7 - U[1] * 1.85) * lost;
    return { x, y, span: span / host.opts.crop, wide };
  };
  const aim = (t: number): Aim => {
    const { count: N, thread: w } = plan!, whole = (framing ??= frameWord()), zoom = at(host.score, 'zoom', t);
    // Close enough to count fibres, but the first stitches have to be in the picture from end to end.
    const lead = N ? Math.hypot(E(2, 2) - E(2, 0), E(2, 3) - E(2, 1)) : 0;
    const near = Math.max(w * 22 * Math.max(1, (host.height / host.width) * 0.9), (lead * 1.4 * host.height) / host.width);
    const span = near * Math.pow(whole.span / near, zoom);
    // Close up, the picture stays with the place where thread is going in, or coming out.
    const keep = N ? clamp(1 - Math.abs(zoom) ** 1.4) : 0, seen = Math.min(clamp(needleAt(t), 0, N), leftAt(t));
    const look = [mix(whole.x, front(seen, 0), keep) + noise1(t * 0.35, 8) * span * 0.01 * alive(t), mix(whole.y, front(seen, 1) + w * 3, keep) + noise1(t * 0.31, 9) * span * 0.01 * alive(t)];
    const dist = span / 2 / LENS, { F, R, U } = pose(t, whole.wide);
    return { eye: [look[0] - F[0] * dist, look[1] - F[1] * dist, -F[2] * dist], F, R, U, span, dist, look };
  };
  /** The spot on the cloth under a point of the stage (0..1, y down), and how much cloth the picture shows there. */
  const ground = (x: number, y: number, t: number): Point => {
    if (!plan || !plan.count) return [0, 0, 1];
    const { eye, F, R, U, span } = aim(t), sx = (x * 2 - 1) * LENS * (host.width / host.height), sy = (1 - y * 2) * LENS;
    const d = F.map((v, i) => v + R[i] * sx + U[i] * sy), k = -eye[2] / Math.min(d[2], -0.08);
    return [eye[0] + d[0] * k, eye[1] + d[1] * k, span];
  };

  /* ---- the visitor's hand: carries the lamp, and brushes cloth and satin while pressed ---- */
  const hand = new Sim<Hand>({
    dt: 1 / 120,
    init: () => ({ x: 0.5, y: 0.3, vx: 0, vy: 0, on: 0, lean: new Float32Array(BRUSH[0] * BRUSH[1] * 2) }),
    clone: (s) => ({ ...s, lean: s.lean.slice() }),
    advance(s, t, input: InputTrack) {
      const m = input.at(t);
      if (m.over && s.on < 0.01) { s.x = m.x; s.y = m.y; }
      const here = m.over || m.down;
      s.on += ((here ? 1 : 0) - s.on) * (here ? 0.05 : 0.016);
      s.vx += (90 * (m.x - s.x) - 17 * s.vx) / 120;
      s.vy += (90 * (m.y - s.y) - 17 * s.vy) / 120;
      if (here) { s.x += s.vx / 120; s.y += s.vy / 120; }
      const speed = Math.hypot(s.vx, s.vy);
      if (!m.down || speed < 0.03) return;
      // The camera looks at an angle: find the spot on the cloth, and which way the hand moves over it.
      const seen = Math.min(t, host.score.hold), here_ = ground(s.x, s.y, seen), next = ground(s.x + s.vx * 0.01, s.y + s.vy * 0.01, seen);
      const wx = next[0] - here_[0], wy = next[1] - here_[1], wl = Math.hypot(wx, wy) || 1, wide = here_[2] * 0.0065;
      const [bw_, bh_] = BRUSH;
      for (let j = 0; j < bh_; j++) for (let i = 0; i < bw_; i++) {
        const dx = ((i + 0.5) / bw_ - 0.5) * host.width - here_[0], dy = ((j + 0.5) / bh_ - 0.5) * host.height - here_[1];
        const k = Math.exp(-(dx * dx + dy * dy) / (wide * here_[2])) * Math.min(1, speed * 0.22);
        if (k < 0.004) continue;
        const a = (j * bw_ + i) * 2;
        s.lean[a] += (wx / wl - s.lean[a]) * k;
        s.lean[a + 1] += (wy / wl - s.lean[a + 1]) * k;
      }
    },
  }, host.input);

  const vp = new Float32Array(16);
  const ages = new Float32Array(12), loosen = new Float32Array(6);
  const past = [0, 0.02, 0.04, 0.07, 0.1, 0.14, 0.19, 0.25, 0.32, 0.4, 0.5, 0.62];

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      const needs = ['*', 'size', 'font', 'text', 'thread', 'longest', 'seed'];
      if (needs.some((k) => changed.has(k)) && host.width && host.height) {
        plan = planStitches({
          text: o.text.trim(), font: o.font, width: host.width, height: host.height, thread: o.thread / 1000 / 1.22, longest: o.longest, seed: o.seed });
        stitches?.dispose();
        coarse?.dispose();
        pricks?.dispose();
        if (field) gl.deleteTexture(field.tex);
        const list = { ends: { size: 4, data: plan.ends, instanced: true }, bed: { size: 4, data: plan.bed, instanced: true }, tag: { size: 4, data: plan.tag, instanced: true } };
        const names = ['corner', 'ends', 'bed', 'tag'];
        const arcs = (stations: number[]) => {
          const corner: number[] = [], index: number[] = [];
          stations.forEach((s, i) => {
            corner.push(s, -1, s, 0, s, 1);
            if (i) for (const c of [0, 1]) { const a = (i - 1) * 3 + c, b = a + 3; index.push(a, a + 1, b, b, a + 1, b + 1); }
          });
          return g.mesh({ corner: { size: 2, data: new Float32Array(corner) }, ...list }, names, new Uint16Array(index));
        };
        stitches = arcs([0, 0.05, 0.14, 0.3, 0.5, 0.7, 0.86, 0.95, 1]);
        coarse = arcs([0, 0.08, 0.26, 0.74, 0.92, 1]);
        const squares = [0, 1, 2].flatMap((k) => [-1, -1, k, 1, -1, k, -1, 1, k, 1, 1, k]);
        pricks = g.mesh({ corner: { size: 3, data: new Float32Array(squares) }, ...list }, names, new Uint16Array([0, 4, 8].flatMap((k) => [k, k + 1, k + 2, k + 2, k + 1, k + 3])));
        field = g.texture({ ...plan.field, channels: 4 });
        sums = new Float64Array((plan.count + 1) * 2);
        for (let i = 0; i < plan.count; i++) for (let c = 0; c < 2; c++) sums[i * 2 + 2 + c] = sums[i * 2 + c] + (plan.ends[i * 4 + c] + plan.ends[i * 4 + 2 + c]) / 2;
      }
      timed = null;
      framing = null;
      hand.forget(0);
      return plan?.count ?? 0;
    },
    onInput: (t) => hand.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s, width: W, height: H } = host;
      if (!plan || !field || !stitches || !coarse || !pricks) return;
      const N = plan.count, w = plan.thread;
      if (timed !== s) {
        // When does the feed pass the cut? Keys can be dragged, so look it up instead of assuming.
        timed = s;
        cutAt = Infinity;
        for (let q = 0; q < s.end; q += 1 / 240) if (needleAt(q) >= N + CUT) { cutAt = q; break; }
        tail.forget(0);
        framing = null;
      }
      const yarn = linear(o.yarn).slice(0, 3), live = linear(o.live).slice(0, 3), bare = linear(o.cloth);
      const clear = bare[3] < 0.5 ? 1 : 0;
      const cloth = clear ? [0.1, 0.1, 0.1] : bare.slice(0, 3);
      const cw = g.canvas.width, ch = g.canvas.height;
      sizeLayers(cw, ch);
      g.resize(lit, cw, ch);
      g.resize(over, cw, ch);
      g.resize(cast, Math.max(1, cw >> 1), Math.max(1, ch >> 1));
      if (!still) g.resize(soft, Math.max(1, cw >> 1), Math.max(1, ch >> 1));

      const mine = hand.at(Math.max(0, clock));
      const leaning = host.input.touches.length > 0;
      if (leaning || brushed) {
        for (let i = 0; i < brushBytes.length; i++) brushBytes[i] = Math.round(128 + (leaning ? mine.lean[i] * 127 : 0));
        gl.bindTexture(gl.TEXTURE_2D, brush.tex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BRUSH[0], BRUSH[1], gl.RG, gl.UNSIGNED_BYTE, brushBytes);
        brushed = leaning;
      }

      const lampOn = [2.5, 2.42, 2.28]; // late sun, kept close to neutral
      const sky = [0.262, 0.272, 0.288];
      const samples = still ? 8 : host.dpr < 1.4 && quality > 0.8 ? 2 : 1;
      const copies = still ? COPIES : quality > 0.6 ? 6 : 4;
      const small = Math.min(W, H);
      let pass = 0;

      film.expose(t, samples > 1 ? 150 : 0, samples, (now, target) => {
        const jx = samples > 1 ? ((pass * 0.7548777 + 0.5) % 1) - 0.5 : 0, jy = samples > 1 ? ((pass * 0.5698403 + 0.5) % 1) - 0.5 : 0;
        const turn = pass * 1.7;
        pass++;
        const feed = needleAt(now);
        const left = leftAt(now);
        const heal = 1 - at(s, 'heal', now);
        const head = clamp(feed, 0, N);
        const sewn = Math.min(head, left);

        const { eye, F, R, U, span, dist, look } = aim(now), [lookX, lookY] = look, zoom = at(s, 'zoom', now);
        const n = dist * 0.25, f = dist * 4, a = cw / ch;
        const row = (v: number[], k: number) => [v[0] * k, v[1] * k, v[2] * k, -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]) * k];
        const X = row(R, 1 / (LENS * a)), Y = row(U, 1 / LENS), Z = row(F, 1);
        for (let c = 0; c < 4; c++) {
          vp[c * 4] = X[c] - Z[c] * ((2 * jx) / cw);
          vp[c * 4 + 1] = Y[c] - Z[c] * ((2 * jy) / ch);
          vp[c * 4 + 2] = Z[c] * ((f + n) / (f - n)) - (c === 3 ? (2 * f * n) / (f - n) : 0);
          vp[c * 4 + 3] = Z[c];
        }
        // Focus rides on the needle during the close-up and rests on the cloth afterwards.
        const close = N ? 1 - smooth(0.05, 0.6, zoom) : 0;
        const spot = [mix(lookX, front(Math.min(sewn, N), 0), close), mix(lookY, front(Math.min(sewn, N), 1), close)];
        const focus = (spot[0] - eye[0]) * F[0] + (spot[1] - eye[1]) * F[1] + (w * 2 * close - eye[2]) * F[2];
        const aperture = o.depth * ch * mix(0.055, 0.045, clamp(zoom));

        /* lamp: low and far, or wherever the visitor carries it */
        const az = (at(s, 'sun', now) * Math.PI) / 180, el = (o.rake * Math.PI) / 180;
        const far = Math.max(W, H) * 1.25;
        const [hx, hy] = mine.on > 0.001 ? ground(mine.x, mine.y, now) : [0, 0], hz = span * (0.1 + 0.28 * Math.tan(el));
        const lamp = [mix(Math.cos(az) * Math.cos(el) * far, hx, mine.on), mix(Math.sin(az) * Math.cos(el) * far, hy, mine.on), mix(Math.sin(el) * far, hz, mine.on)];
        // The window's light lies across the cloth and creeps on as the sun moves.
        const across = 0.62 + (az - 2) * 0.3, pane = [Math.cos(across), Math.sin(across), PANE + (at(s, 'sun', now) - 140) * 0.006, 0.8 * (1 - mine.on) * (1 - clear)];
        const lampRef = mix(far, span * 0.62, mine.on);

        /* 1. stitches into the layers */
        gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
        gl.viewport(0, 0, cw, ch);
        gl.clearColor(0, 0, 0, 0);
        gl.depthMask(true);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        const drawn = Math.min(N, Math.ceil(sewn));
        if (drawn > 0) {
          for (let k = 0; k < 12; k++) ages[k] = needleAt(now - past[k]) - 1 + (needleAt(now - past[k]) > N ? 1e-3 * (12 - k) : 0);
          for (let k = 0; k < 6; k++) loosen[k] = left < N || at(s, 'pull', now + 0.12) > 0 ? leftAt(now + k * 0.02) : 1e6 - k;
          sewing.use({ vp, ages, loosen });
          // A stitch exists once the needle has gone down at its far end.
          g.draw((w * ch) / span < 11 && !still ? coarse! : stitches!, undefined, left < N ? Math.ceil(left) : Math.floor(sewn));
        }
        if (left < N && heal > 0.01) {
          gl.depthMask(false);
          gl.enable(gl.BLEND);
          gl.blendEquation(gl.MAX);
          gl.blendFunc(gl.ONE, gl.ONE);
          holes.use({ vp, heal, left, weave: w * o.weave });
          g.draw(pricks!, undefined, N);
          gl.blendEquation(gl.FUNC_ADD);
          gl.disable(gl.BLEND);
          gl.depthMask(true);
        }
        gl.disable(gl.DEPTH_TEST);

        /* 2. needle and loose thread, at several moments inside this one */
        const open = 1 / 24 / 2.4 / samples;
        const cut = now >= cutAt;
        // What still separates neighbouring moments is spread over the gap, or a fast needle would leave stripes.
        const f0 = clamp(needleAt(now - open / 2), -1, N + 1), f1 = clamp(needleAt(now + open / 2), -1, N + 1);
        tipAt(f0, tip);
        const [sx, sy] = tip;
        tipAt(f1, tip);
        const fi1 = Math.floor(clamp(f1, 0, Math.max(0, N - 1))), stride = Math.hypot(E(fi1, 2) - E(fi1, 0), E(fi1, 3) - E(fi1, 1));
        const smear = Math.max((Math.hypot(tip[0] - sx, tip[1] - sy) / copies) * 1.5, Math.min(((f1 - f0) * 2.5) / copies, 0.45) * stride);
        let flutter = smear;
        // Many strikes in one exposure: thread and needle are everywhere and nowhere, and spread too thin to count.
        const thin = 1 - 0.68 * smooth(0.3, 2, f1 - f0), rush = smooth(0.07, 0.28, f1 - f0);
        for (let m = 0; m < COPIES; m++) {
          const tm = m < copies ? now + (copies > 1 ? m / (copies - 1) - 0.5 : 0) * open : now;
          const weight = m < copies && N ? 1 / copies : 0;
          const fm = needleAt(tm);
          tipAt(clamp(fm, -1, N + 1), tip);
          const there = fm > -0.999 && fm < N + 0.999 ? weight * thin : 0;
          tips.set(tip, m * 4);
          tips[m * 4 + 3] = there;
          if (tm < cutAt) {
            workingThread(clamp(fm, -1, N + 1), tm, work);
            layRope(m, work, 0, NODES, there);
            // Thread bunched up between hole and eye, or folded round the eye, would add up to sparks in a blur.
            const e = LOW * 3 - 3, room = smooth(w * 2, w * 7, Math.hypot(work[e] - work[0], work[e + 1] - work[1], work[e + 2] - work[2]));
            if (rush > 0) for (let k = 0; k < LOW + 14; k++) ropeData[((m + COPIES * 2) * NODES + k) * 4] *= 1 - rush * (1 - smooth(3, 13, Math.abs(k - LOW + 0.5)) * (k < LOW ? room : 1));
            ropeData.fill(0, (m + COPIES * 3) * NODES * 4, (m + COPIES * 3 + 1) * NODES * 4);
          } else {
            workingThread(clamp(fm, -1, N + 1), tm, work);
            layRope(m + COPIES, work, LOW - 1, NODES - LOW + 1, there);
            const tr = Math.max(t + (tm - t) * 0.2, cutAt + 1 / 120); // a taut thread is stiff: it hardly smears
            const rope = tail.at(tr);
            const g_ = leftAt(tr);
            // The rope moves in steps of 1/240 s; between two steps it is somewhere in between.
            const part = clamp(tr * 240 - Math.floor(tr * 240 + 1e-6));
            let moved = 0;
            for (let k = 0; k < work.length; k++) { work[k] = mix(rope.q[k], rope.p[k], part); moved += (rope.p[k] - rope.q[k]) ** 2; }
            flutter = (Math.sqrt(moved / NODES) * 240 * open * 0.35) / copies;
            // Freshly pulled thread keeps the zigzag it was sewn in for a while.
            const calm = 1 - 0.85 * smooth(60, 300, (leftAt(tr - 0.02) - g_) / 0.02);
            if (g_ < N) for (let k = 1; k < NODES - 1; k++) {
              const d = k * rope.rest, bend = Math.sin((d / w) * 0.62 - g_ * 1.9) * w * 1.5 * calm * Math.exp(-d / (small * 0.28)) * Math.min(1, k / 3);
              const dx = rope.p[k * 3 + 3] - rope.p[k * 3 - 3], dy = rope.p[k * 3 + 4] - rope.p[k * 3 - 2], dl = Math.hypot(dx, dy) || 1;
              work[k * 3] -= (dy / dl) * bend;
              work[k * 3 + 1] += (dx / dl) * bend;
              work[k * 3 + 2] += Math.abs(bend) * 0.6;
            }
            const off = at(s, 'tug', tm) >= 3 ? 0 : weight;
            layRope(m, work, 0, NODES, off);
          }
        }
        gl.bindTexture(gl.TEXTURE_2D, ropes.tex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NODES, COPIES * 4, gl.RGBA, gl.FLOAT, ropeData);
        const view = { vp, eye, camF: F, lamp, lampRef, lampCol: lampOn, sky, pane, unit: small, gloss: o.gloss, thread: w, live, focus, aperture, resY: ch, fov: LENS, ropes, deep: COPIES * 2, tips, axis, reach: needleLength() };
        const ribbons = (shadow: number) => {
          g.blend('add');
          ribbon.use({ ...view, shadow, steel: 0, smear: flutter, first: 0, cutEnds: [left <= 0 ? 1 : 0, cut ? 1 : 0] });
          g.draw(threadStrip, undefined, copies);
          if (feed < N + 1) {
            if (cut) { ribbon.use({ first: COPIES, cutEnds: [1, 0] }); g.draw(threadStrip, undefined, copies); }
            ribbon.use({ steel: 1, smear });
            g.draw(needleStrip, undefined, copies);
          }
          g.blend('off');
        };
        g.begin(cast);
        ribbons(1);
        g.begin(over);
        ribbons(0);

        /* 3. light */
        tipAt(clamp(feed, -1, N + 1), tip);
        // While the needle is in, the cloth goes down with it; on the way out it clings and is lifted a little.
        const sunk = feed > 0 && feed < N ? smooth(w * 2.5, -w * 1.5, tip[2]) : 0, push = sunk * (feed % 1 > 0.5 ? 1 : mix(1, -0.5, smooth(0.05, 0.2, feed % 1)));
        const down = tip[2] / axis[2];
        // Where the working thread comes out it holds the cloth down until the next strike.
        const seat = clamp(Math.floor(feed), 0, N - 1), grip = feed > 0 && left > 0 ? 0.85 * smooth(0.12, 0.3, feed % 1) * (1 - smooth(0.5, 0.68, feed % 1)) : 0;
        const poke = grip > sunk ? [E(seat, 0), E(seat, 1), grip * (1 - rush)] : [tip[0] - axis[0] * down, tip[1] - axis[1] * down, push * (1 - rush)]; // at speed the cloth has no time to give
        g.begin(lit);
        shade.use({
          g0, g1, canvas, drape, field: field!, brush, shadows: cast, res: [cw, ch], jitter: [jx, jy], stage: [W, H], vp, eye, camR: R, camU: U, camF: F, fov: LENS,
          thread: w, head, sewn, total: Math.max(N, 1), clear, press: heal, weave: w * o.weave, pucker: o.pucker, unit: small, touched: leaning ? 1 : 0, cloth, poke, root: [E(seat, feed >= N ? 2 : 0), E(seat, feed >= N ? 3 : 1), feed > -0.05 && left > 0 ? 1 - smooth(0.2, 0.6, zoom) : 0],
          yarn, live, lamp, lampRef, lampCol: lampOn, sky, pane, gloss: o.gloss,
          steps: still ? 8 : 5,
        });
        g.draw();

        /* 4. lens */
        const optics = { src: lit, res: [cw, ch], eye, camR: R, camU: U, camF: F, fov: LENS, focus, aperture, turn };
        if (!still) {
          g.begin(soft);
          blur.use(optics);
          g.draw();
        }
        g.begin(target, null);
        lens.use({ ...optics, soft, over, vignette: 0.2, clear, quick: still ? 0 : 1 });
        g.draw();
      });
    },
    dispose() {
      layers.forEach((q) => gl.deleteTexture(q));
      gl.deleteFramebuffer(frame);
      gl.deleteRenderbuffer(deep);
      gl.deleteTexture(ropes.tex);
      g.dispose();
    },
  };
}

export const stitch = define({
  id: 'stitch',
  params,
  score,
  mount,
  poster: 0.93,
  ratio: 0.625,
  interactive: 'hover',
  settle: 2.4,
  say: (o) => o.text.replace(/\s*\n\s*/g, ' '),
});
