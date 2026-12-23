import {
  GL, Shutter, Sim, at, clamp, color, colors, curves, define, font, hash, linear, mix, noise1, num, pick, quadVert, smooth, stream, text,
  type CommonOptions, type Host, type InputTrack, type Mesh, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { planStitches, type StitchPlan } from './plan';
import { stitchFrag, stitchHoleFrag, stitchHoleVert, stitchLens, stitchSoft, stitchRibbonFrag, stitchRibbonVert, stitchShade, stitchVert } from './shaders';

/**
 * Stitch: a word embroidered on felt by one thread, then unravelled by pulling that thread.
 *
 * strokes.ts finds the strokes of any glyph, plan.ts digitises them the way an embroidery machine
 * wants them, and this file runs the needle, the camera, the light and the loose thread.
 */
const params = {
  text: text('慢慢來', '文字', { max: 30, multiline: true, hint: '中文、英文、混排都可以，可換行' }),
  font: font('800 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  cloth: color('#1f4a38', '羊毛氈顏色', { clear: true, hint: '設為透明時只留下繡線、影子和針孔' }),
  yarn: color('#f4e4c1', '主線顏色'),
  accents: colors(['#ec6a4c', '#e2a52e'], '配色線'),
  accentOn: pick('outline', '配色線用在', { outline: '外框', glyphs: '逐字換色', dip: '由上往下染' }),
  thread: num(9.5, '線粗', { min: 7, max: 24, step: 0.5, unit: '‰', hint: '相對於字高；越細針數越多' }),
  longest: num(22, '最長針', { min: 4, max: 30, step: 1, unit: '線寬', hint: '筆畫比這更寬時，改用磚形接針' }),
  outline: num(0.085, '外框距離', { min: 0, max: 0.2, step: 0.005, unit: 'em', hint: '0 = 不要外框' }),
  hand: num(0.5, '手工感', { min: 0, max: 1, hint: '針腳長短與間距的不規則' }),
  rake: num(24, '斜光角度', { min: 10, max: 60, step: 1, unit: '°', hint: '越低，線的影子越長' }),
  gloss: num(1, '線的光澤', { min: 0, max: 2, hint: '0 像棉線，2 像人造絲' }),
  nap: num(1, '毛氈絨感', { min: 0, max: 1.6 }),
  depth: num(1, '景深', { min: 0, max: 2 }),
};
type Options = Values<typeof params> & CommonOptions;

/** `n` counts the stitches of the letters; the outline has a track of its own. */
function score(o: Options, n: number): Score {
  const slow = Math.min(18, n * 0.3), rim = o.outline > 0;
  return {
    tracks: {
      feed: { label: '繡字', unit: '針', keys: [{ t: 0, v: -1, e: curves.settle }, { t: 0.42, v: 0, e: [0.5, 0.12, 0.8, 0.5] }, { t: 1.6, v: slow, e: [0.55, 0.02, 0.75, 0.6] }, { t: 2.15, v: slow + (n - slow) * 0.09, e: [0.3, 0.25, 0.6, 0.9] }, { t: 3.6, v: n }] },
      rim: { label: '外框', keys: [{ t: 3.6, v: 0, e: rim ? [0.35, 0, 0.45, 1] : 'linear' }, { t: rim ? 4.6 : 3.62, v: 1, e: [0.4, 0, 0.7, 0.4] }, { t: rim ? 5.2 : 4.22, v: 2 }] },
      zoom: { label: '鏡頭拉遠', keys: [{ t: 0, v: 0, e: 'linear' }, { t: 1.6, v: 0.07, e: [0.46, 0.06, 0.3, 1] }, { t: 3.75, v: 1, e: 'linear' }, { t: 7.45, v: 1.03, e: curves.swing }, { t: 8.8, v: 0 }] },
      tilt: { label: '鏡頭傾角', unit: '°', keys: [{ t: 0, v: 47, e: 'linear' }, { t: 1.6, v: 41, e: [0.6, 0, 0.2, 1] }, { t: 4.1, v: 13, e: 'linear' }, { t: 7.45, v: 8, e: curves.swing }, { t: 8.8, v: 47 }] },
      sun: { label: '燈的方位', unit: '°', keys: [{ t: 0, v: 128, e: 'linear' }, { t: 3.6, v: 146, e: [0.3, 0, 0.6, 1] }, { t: 6.6, v: 98, e: curves.swing }, { t: 8.8, v: 128 }] },
      sweep: { label: '掃光', keys: [{ t: 4.45, v: 0, e: [0.4, 0.1, 0.5, 0.95] }, { t: 5.9, v: 1 }] },
      tug: { label: '拉線頭', unit: '×', keys: [{ t: 6.1, v: 0, e: [0.5, 0, 0.2, 1] }, { t: 6.6, v: 1, e: 'linear' }, { t: 7.85, v: 1, e: [0.5, 0, 0.8, 0.5] }, { t: 8.5, v: 3 }] },
      pull: { label: '拆線', keys: [{ t: 6.45, v: 0, e: [0.6, 0, 0.7, 0.8] }, { t: 7.95, v: 1 }] },
      heal: { label: '針孔復原', keys: [{ t: 7.85, v: 0, e: [0.4, 0, 0.5, 1] }, { t: 8.75, v: 1 }] },
    },
    marks: [{ t: 0.42, label: '第一針' }, { t: 2.15, label: '全速' }, { t: 3.6, label: '字繡完' }, { t: rim ? 4.6 : 3.62, label: '收針' }, { t: 6.45, label: '拆線' }, { t: 7.95, label: '線頭離開' }],
    hold: 6.1,
    end: 8.8,
  };
}

const LENS = Math.tan((13.5 * Math.PI) / 180); // half the vertical angle of view
const CUT = 0.38; // the thread is cut this far into the needle's way out
const NODES = 52; // points along any loose thread
const LOW = 26; // of the working thread's points, this many lie between cloth and needle eye
const FINER = 3; // drawn points per simulated one
const SHAFT = 12; // points along the needle
const COPIES = 8; // most moments of needle and thread drawn into one frame
const BRUSH = [44, 28] as const;

interface Tail { live: boolean; loose: boolean; tugged: boolean; rest: number; home: [number, number, number]; p: Float64Array; q: Float64Array }
interface Hand { x: number; y: number; vx: number; vy: number; on: number; lean: Float32Array }
type Point = [number, number, number];

/** A tile of matted wool: thousands of short curled fibres. Height, tint, and the slope of the height both ways. Shared by every instance. */
let feltShared: Uint8Array | null = null;
const FELT = 1024;
function feltTile(): Uint8Array {
  if (feltShared) return feltShared;
  const S = FELT;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = 'rgb(70,128,0)';
  ctx.fillRect(0, 0, S, S);
  const rand = stream(56);
  const total = 15000;
  for (let i = 0; i < total; i++) {
    const u = i / total; // deeper fibres first
    const x = rand() * S, y = rand() * S, a = rand() * 6.2832, l = 14 + rand() * rand() * 74;
    const curl = (rand() - 0.5) * 3.2;
    const v = Math.round(clamp(30 + u * 120 + (rand() - 0.5) * 120, 0, 255));
    const tint = Math.round(clamp(128 + (rand() - 0.5) * 220, 0, 255));
    ctx.strokeStyle = `rgba(${v},${tint},0,${(0.4 + rand() * 0.5).toFixed(2)})`;
    ctx.lineWidth = 1 + rand() * rand() * 2.4;
    const mx = Math.cos(a + curl * 0.5) * l * 0.5, my = Math.sin(a + curl * 0.5) * l * 0.5;
    const ex = mx + Math.cos(a - curl * 0.5) * l * 0.5, ey = my + Math.sin(a - curl * 0.5) * l * 0.5;
    // A fibre that crosses the border is drawn again on the other side.
    const xs = x < l ? [0, S] : x > S - l ? [0, -S] : [0], ys = y < l ? [0, S] : y > S - l ? [0, -S] : [0];
    ctx.beginPath();
    for (const ox of xs) for (const oy of ys) {
      ctx.moveTo(x + ox, y + oy);
      ctx.quadraticCurveTo(x + ox + mx, y + oy + my, x + ox + ex, y + oy + ey);
    }
    ctx.stroke();
  }
  const d = ctx.getImageData(0, 0, S, S).data, out = new Uint8Array(S * S * 4);
  for (let y = 0, k = 0; y < S; y++) {
    const up = ((y + S - 1) % S) * S, down = ((y + 1) % S) * S;
    for (let x = 0; x < S; x++, k += 4) {
      out[k] = d[k];
      out[k + 1] = d[k + 1];
      out[k + 2] = 127.5 + (d[(y * S + ((x + 1) % S)) * 4] - d[(y * S + ((x + S - 1) % S)) * 4]) / 2;
      out[k + 3] = 127.5 + (d[(down + x) * 4] - d[(up + x) * 4]) / 2;
    }
  }
  return (feltShared = out);
}

/** Slow unevenness of the dye, three octaves, repeating. */
function dyeClouds(S: number): Uint8Array {
  const out = new Uint8Array(S * S);
  const soft = (f: number) => f * f * (3 - 2 * f);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0;
    for (const [n, share] of [[8, 0.5], [22, 0.3], [54, 0.2]]) {
      const u = (x / S) * n, w = (y / S) * n, i = Math.floor(u), j = Math.floor(w);
      const h = (a: number, b: number) => hash(a % n, b % n, n);
      v += share * mix(mix(h(i, j), h(i + 1, j), soft(u - i)), mix(h(i, j + 1), h(i + 1, j + 1), soft(u - i)), soft(w - j));
    }
    out[y * S + x] = v * 255;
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
  const layRope = (row: number, p: Float64Array, from: number, n: number, weight: number, slot: (k: number) => number) => {
    let run = 0;
    const a = row * NODES * 4, b = (row + COPIES * 2) * NODES * 4;
    for (let k = 0; k < NODES; k++) {
      const u = (k / (NODES - 1)) * (n - 1), i = Math.min(n - 2, Math.floor(u)), f = u - i, q = (from + i) * 3, o = a + k * 4;
      for (let c = 0; c < 3; c++) ropeData[o + c] = p[q + c] + (p[q + 3 + c] - p[q + c]) * f;
      if (k) run += Math.hypot(ropeData[o] - ropeData[o - 4], ropeData[o + 1] - ropeData[o - 3], ropeData[o + 2] - ropeData[o - 2]);
      ropeData[o + 3] = run;
      ropeData[b + k * 4] = slot(k);
      ropeData[b + k * 4 + 1] = weight;
    }
    for (let k = 0; k < NODES; k++) ropeData[b + k * 4 + 2] = run;
  };
  const tips = new Float32Array(COPIES * 4);
  const wool = g.texture({ data: feltTile(), width: FELT, height: FELT, channels: 4 }, { repeat: true, mipmap: true });
  const clouds = g.texture({ data: dyeClouds(128), width: 128, height: 128, channels: 1 }, { repeat: true, mipmap: true });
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
  const axis: Point = [0.5, 0.5, Math.SQRT1_2];
  const needleLength = () => plan!.thread * 34;
  /** The stitch the needle is at: letters first, then the outline, then away. */
  const needleAt = (t: number) => {
    const { letters: n, count } = plan!, f = at(host.score, 'feed', t), r = at(host.score, 'rim', t);
    return f < n || r <= 0 ? Math.min(f, n) : r < 1 ? n + r * (count - n) : count + r - 1;
  };
  /** Where sewing is going on around stitch f: the mean of its neighbours. */
  let sums = new Float64Array(2);
  const front = (f: number, c: number) => {
    const n = plan!.letters;
    if (!n) return 0;
    const half = 11 + Math.min(Math.max(0, f) * 0.3, n * 0.06);
    const a = clamp(Math.floor(f - half), 0, n - 1), b = clamp(Math.ceil(f + half), a + 1, n);
    return (sums[b * 2 + c] - sums[a * 2 + c]) / (b - a);
  };

  /** Needle tip at a feed value: over to the next hole, down through the cloth, back up. */
  const tipAt = (f: number, out: Point) => {
    const n = plan!.count, w = plan!.thread;
    if (f < 0 || f >= n) {
      const away = f < 0 ? -f : f - n;
      const i = f < 0 ? 0 : n - 1;
      const lift = w * 190 * away ** 1.7;
      for (let c = 0; c < 3; c++) out[c] = (c < 2 ? E(i, f < 0 ? c : c + 2) : 0) + axis[c] * lift;
      return;
    }
    const i = Math.floor(f), u = f - i;
    const go = smooth(0, 0.52, u), under = i + 1 < n ? smooth(0.74, 0.94, u) : 0;
    for (let c = 0; c < 2; c++) out[c] = mix(mix(E(i, c), E(i, c + 2), go), E(i + 1, c), under);
    const len = Math.hypot(E(i, 2) - E(i, 0), E(i, 3) - E(i, 1));
    out[2] = u < 0.6 ? (w * 3.2 + len * 0.55) * Math.sin((Math.PI * u) / 0.6) : -w * 9 * Math.sin((Math.PI * (u - 0.6)) / 0.4);
  };
  const tip: Point = [0, 0, 0];
  const work = new Float64Array(NODES * 3);

  /** The thread from the last hole, through the eye, up to the spool somewhere off frame. */
  const workingThread = (f: number, t: number, p: Float64Array) => {
    const n = plan!.count, w = plan!.thread, L = needleLength();
    tipAt(f, tip);
    const i = clamp(Math.floor(f), 0, n - 1);
    const eye: Point = [tip[0] + axis[0] * L * 0.105, tip[1] + axis[1] * L * 0.105, tip[2] + axis[2] * L * 0.105];
    // Until the needle has arrived there is no thread in the cloth, only the end it carries.
    const sunk = f < 0 ? smooth(-0.12, 0, f) : 1, c0 = f >= n ? 2 : 0;
    const from: Point = [mix(eye[0], E(i, c0), sunk), mix(eye[1], E(i, c0 + 1), sunk), mix(eye[2], 0, sunk)];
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
    const top: Point = [tip[0] + axis[0] * L * 0.9 - w, tip[1] + axis[1] * L * 0.9 + w, tip[2] + axis[2] * L * 0.9 + w];
    const reach = Math.max(host.width, host.height) * 0.9;
    for (let k = LOW; k < NODES; k++) {
      const s = (k - LOW + 1) / (NODES - LOW);
      if (s < 0.4) {
        const q = s / 0.4;
        for (let c = 0; c < 3; c++) p[k * 3 + c] = mix(eye[c], top[c], q) + (c === 0 ? -w * 0.9 : c === 1 ? w * 0.9 : 0) * Math.sin(q * Math.PI);
      } else {
        const q = (s - 0.4) / 0.6, wave = Math.sin(q * 5 - t * 9) * w * 3 * q;
        p[k * 3] = top[0] + reach * (0.42 * q + 0.36 * q * q) + wave;
        p[k * 3 + 1] = top[1] + reach * (0.5 * q - 0.05 * q * q) - wave;
        p[k * 3 + 2] = top[2] + reach * 0.34 * q * (1 - q * 0.35);
      }
    }
  };

  /* ---- the thread once it is cut: a rope lying on felt, then pulled ---- */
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
          q[k * 3] = p[k * 3] - (Math.sin(e * 4) * 50 * e + 90 * e) * w * 0.003;
          q[k * 3 + 1] = p[k * 3 + 1] - (Math.cos(e * 4) * 36 * e - 190 * e) * w * 0.003;
          q[k * 3 + 2] = p[k * 3 + 2];
          if (k) s.rest += Math.hypot(p[k * 3] - p[k * 3 - 3], p[k * 3 + 1] - p[k * 3 - 2], p[k * 3 + 2] - p[k * 3 - 1]);
        }
        s.rest /= NODES - 1;
      }
      const tug = at(host.score, 'tug', t);
      const g1 = (1 - at(host.score, 'pull', t)) * plan.count;
      const z = (NODES - 1) * 3;
      if (tug > 0 && !s.tugged) { s.tugged = true; s.home = [p[z], p[z + 1], p[z + 2]]; }
      s.loose = s.tugged && g1 <= 0;
      const i = Math.floor(g1), u = g1 - i;
      const foot: Point = [mix(E(i, 0), E(i, 2), u), mix(E(i, 1), E(i, 3), u), g1 < plan.count ? w * 0.8 : 0];
      const out: Point = [host.width * 0.6 + w * 20, -host.height * 0.2, w * 46];
      const hand: Point = [mix(s.home[0], out[0], tug), mix(s.home[1], out[1], tug) + Math.sin(t * 23) * w * 5 * Math.min(1, tug), mix(s.home[2], out[2], Math.min(1.4, tug))];
      if (s.tugged && !s.loose) s.rest = Math.max(s.rest, (Math.hypot(hand[0] - foot[0], hand[1] - foot[1], hand[2] - foot[2]) * 1.035) / (NODES - 1));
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
          const grip = s.tugged ? 0.1 : 0.4; // wool holds on to thread
          q[a] = mix(q[a], p[a], grip);
          q[a + 1] = mix(q[a + 1], p[a + 1], grip);
        }
      }
    },
  }, host.input);

  /* ---- the visitor's hand: carries the lamp, and brushes the nap while pressed ---- */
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
      const aspect = host.width / host.height;
      const [bw_, bh_] = BRUSH;
      for (let j = 0; j < bh_; j++) for (let i = 0; i < bw_; i++) {
        const dx = ((i + 0.5) / bw_ - s.x) * aspect, dy = (j + 0.5) / bh_ - (1 - s.y);
        const k = Math.exp(-(dx * dx + dy * dy) / 0.007) * Math.min(1, speed * 0.22);
        if (k < 0.004) continue;
        const a = (j * bw_ + i) * 2;
        s.lean[a] += (s.vx / speed - s.lean[a]) * k;
        s.lean[a + 1] += (-s.vy / speed - s.lean[a + 1]) * k;
      }
    },
  }, host.input);

  const vp = new Float32Array(16);
  const ages = new Float32Array(10), loosen = new Float32Array(6);
  const palette = new Float32Array(18);

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      const needs = ['*', 'size', 'font', 'text', 'thread', 'longest', 'outline', 'hand', 'accentOn', 'accents', 'seed'];
      if (needs.some((k) => changed.has(k)) && host.width && host.height) {
        plan = planStitches({
          text: o.text.trim(), font: o.font, width: host.width, height: host.height, thread: o.thread / 1000 / 1.22, longest: o.longest,
          outline: o.outline, hand: o.hand, accentOn: o.accentOn, accents: Math.min(5, o.accents.length), seed: o.seed,
        });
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
        pricks = g.mesh({ corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) }, ...list }, names, new Uint16Array([0, 1, 2, 2, 1, 3]));
        field = g.texture({ ...plan.field, channels: 4 });
        sums = new Float64Array((plan.letters + 1) * 2);
        for (let i = 0; i < plan.letters; i++) for (let c = 0; c < 2; c++) sums[i * 2 + 2 + c] = sums[i * 2 + c] + (plan.ends[i * 4 + c] + plan.ends[i * 4 + 2 + c]) / 2;
      }
      timed = null;
      hand.forget(0);
      return plan?.letters ?? 0;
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
      }
      const cols = [o.yarn, ...o.accents.slice(0, 5)];
      for (let i = 0; i < 6; i++) palette.set(linear(cols[Math.min(i, cols.length - 1)]).slice(0, 3), i * 3);
      const bare = linear(o.cloth);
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

      const lampOn = [1.0, 0.845, 0.63].map((c) => c * 2.35);
      const sky = [0.1, 0.125, 0.14];
      const ground = cloth.map((c) => c * 0.55);
      const samples = still ? 8 : host.dpr < 1.4 && quality > 0.8 ? 2 : 1;
      const copies = still ? COPIES : quality > 0.6 ? COPIES : 5;
      const small = Math.min(W, H);
      let pass = 0;

      film.expose(t, samples > 1 ? 150 : 0, samples, (now, target) => {
        const jx = samples > 1 ? ((pass * 0.7548777 + 0.5) % 1) - 0.5 : 0, jy = samples > 1 ? ((pass * 0.5698403 + 0.5) % 1) - 0.5 : 0;
        const turn = pass * 1.7;
        pass++;
        const feed = needleAt(now);
        const left = (1 - at(s, 'pull', now)) * N;
        const heal = 1 - at(s, 'heal', now);
        const head = clamp(feed, 0, N);
        const sewn = Math.min(head, left);

        /* camera: starts on the first stitches, follows the needle loosely, ends on the whole word */
        const zoom = at(s, 'zoom', now);
        const tilt = (at(s, 'tilt', now) * Math.PI) / 180;
        const near = w * (W > H ? 34 : 46);
        const drift = smooth(0, 1, now) * (1 - smooth(s.end - 1, s.end, now)); // the last frame has to meet the first
        // The whole word, outline included, with air around it: whichever of width and height asks for more.
        const { box } = plan!, whole = Math.max((((box.x1 - box.x0) * H) / W) * 1.13, (box.y1 - box.y0) * 1.2, H * 0.6);
        const span = near * Math.pow(whole / near, zoom);
        // Before that the picture stays with the place where thread is going in, or coming out.
        const keep = N ? clamp(1 - zoom) : 0, seen = Math.min(sewn, plan!.letters);
        const look = [w * 3, w * 2].map((off, c) => (front(seen, c) + off) * keep + ((c ? box.y0 + box.y1 : box.x0 + box.x1) / 2) * (1 - keep));
        const lookX = look[0] + noise1(now * 0.35, 8) * span * 0.008 * drift, lookY = look[1] + noise1(now * 0.31, 9) * span * 0.008 * drift;
        const dist = span / 2 / LENS;
        const yaw = (1 - zoom) * 0.34 + noise1(now * 0.22, 5) * 0.02 * drift;
        const F = [Math.sin(yaw) * Math.cos(tilt) * -1, Math.sin(tilt), -Math.cos(tilt) * Math.cos(yaw)];
        const fl = Math.hypot(F[0], F[1], F[2]);
        for (let c = 0; c < 3; c++) F[c] /= fl;
        const rl = Math.hypot(F[2], F[0]);
        const R = [-F[2] / rl, 0, F[0] / rl];
        const U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
        const eye = [lookX - F[0] * dist, lookY - F[1] * dist, -F[2] * dist];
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
        const spot = [mix(lookX, front(seen, 0), close), mix(lookY, front(seen, 1), close)];
        const focus = (spot[0] - eye[0]) * F[0] + (spot[1] - eye[1]) * F[1] + (w * 2 * close - eye[2]) * F[2];
        const aperture = (o.depth * 10 * ch) / span;

        /* lamp: low and far, or wherever the visitor carries it */
        const az = (at(s, 'sun', now) * Math.PI) / 180, el = (o.rake * Math.PI) / 180;
        const far = Math.max(W, H) * 1.25;
        const hx = (mine.x - 0.5) * W, hy = (0.5 - mine.y) * H, hz = small * (0.1 + 0.28 * Math.tan(el));
        const lamp = [mix(Math.cos(az) * Math.cos(el) * far, hx, mine.on), mix(Math.sin(az) * Math.cos(el) * far, hy, mine.on), mix(Math.sin(el) * far, hz, mine.on)];
        const lampRef = mix(far, small * 0.62, mine.on);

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
          for (let k = 0; k < 10; k++) ages[k] = Math.min(needleAt(now - k * 0.02), N + 1) - 1;
          for (let k = 0; k < 6; k++) loosen[k] = left < N || at(s, 'pull', now + 0.1) > 0 ? (1 - at(s, 'pull', now + k * 0.012)) * N : 1e6 - k;
          sewing.use({ vp, ages, loosen, hand: o.hand });
          // A stitch exists once the needle has gone down at its far end.
          g.draw((w * ch) / span < 11 && !still ? coarse! : stitches!, undefined, left < N ? Math.ceil(left) : Math.floor(sewn));
        }
        const pierced = Math.min(N, Math.floor(head));
        if (pierced > 0 && heal > 0.01) {
          gl.depthMask(false);
          gl.enable(gl.BLEND);
          gl.blendEquation(gl.MAX);
          gl.blendFunc(gl.ONE, gl.ONE);
          holes.use({ vp, heal });
          g.draw(pricks!, undefined, pierced);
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
        for (let m = 0; m < COPIES; m++) {
          const tm = m < copies ? now + (copies > 1 ? m / (copies - 1) - 0.5 : 0) * open : now;
          const weight = m < copies && N ? 1 / copies : 0;
          const fm = needleAt(tm);
          tipAt(clamp(fm, -1, N + 1), tip);
          const there = fm > -0.999 && fm < N + 0.999 ? weight : 0;
          tips.set(tip, m * 4);
          tips[m * 4 + 3] = there;
          if (tm < cutAt) {
            workingThread(clamp(fm, -1, N + 1), tm, work);
            const slot = plan!.tag[clamp(Math.floor(fm), 0, N - 1) * 4];
            layRope(m, work, 0, NODES, there, () => slot);
            ropeData.fill(0, (m + COPIES * 3) * NODES * 4, (m + COPIES * 3 + 1) * NODES * 4);
          } else {
            workingThread(clamp(fm, -1, N + 1), tm, work);
            const last = plan!.tag[(N - 1) * 4];
            layRope(m + COPIES, work, LOW - 1, NODES - LOW + 1, there, () => last);
            const rope = tail.at(tm);
            const g_ = (1 - at(s, 'pull', tm)) * N;
            // The rope moves in steps of 1/240 s; between two steps it is somewhere in between.
            const part = clamp(tm * 240 - Math.floor(tm * 240 + 1e-6));
            let moved = 0;
            for (let k = 0; k < work.length; k++) { work[k] = mix(rope.q[k], rope.p[k], part); moved += (rope.p[k] - rope.q[k]) ** 2; }
            flutter = (Math.sqrt(moved / NODES) * 240 * open * 1.2) / copies;
            // Freshly pulled thread keeps the zigzag it was sewn in for a while.
            if (g_ < N) for (let k = 1; k < NODES - 1; k++) {
              const d = k * rope.rest, bend = Math.sin((d / w) * 0.62 - g_ * 1.9) * w * 1.5 * Math.exp(-d / (small * 0.28)) * Math.min(1, k / 3);
              const dx = rope.p[k * 3 + 3] - rope.p[k * 3 - 3], dy = rope.p[k * 3 + 4] - rope.p[k * 3 - 2], dl = Math.hypot(dx, dy) || 1;
              work[k * 3] -= (dy / dl) * bend;
              work[k * 3 + 1] += (dx / dl) * bend;
              work[k * 3 + 2] += Math.abs(bend) * 0.6;
            }
            const off = at(s, 'tug', tm) >= 3 ? 0 : weight;
            layRope(m, work, 0, NODES, off, (k) => plan!.tag[clamp(Math.floor(g_ + k * 0.6), 0, N - 1) * 4]);
          }
        }
        gl.bindTexture(gl.TEXTURE_2D, ropes.tex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NODES, COPIES * 4, gl.RGBA, gl.FLOAT, ropeData);
        const view = { vp, eye, camF: F, lamp, lampRef, lampCol: lampOn, sky, ground, gloss: o.gloss, thread: w, palette, focus, aperture, resY: ch, fov: LENS, ropes, deep: COPIES * 2, tips, axis, reach: needleLength() };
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
        const sweep = at(s, 'sweep', now);
        tipAt(clamp(feed, -1, N + 1), tip);
        const push = feed > 0 && feed < N ? smooth(w * 5, 0, Math.abs(tip[2] + w * 1.5)) * (feed % 1 < 0.8 ? 1 : -0.55) : 0;
        g.begin(lit);
        shade.use({
          g0, g1, wool, clouds, field: field!, brush, shadows: cast, res: [cw, ch], jitter: [jx, jy], stage: [W, H], vp, eye, camR: R, camU: U, camF: F, fov: LENS,
          thread: w, head, sewn, total: Math.max(N, 1), nap: o.nap, clear, press: heal, tile: small * 0.3, cloth, poke: [tip[0], tip[1], push],
          palette, lamp, lampRef, lampCol: lampOn, sky, ground, gloss: o.gloss,
          steps: still ? 8 : 6,
          beam: [mix(((box.x0 - H * 0.3) / W) * 13.3, ((box.x1 + H * 0.3) / W) * 13.3, sweep), sweep > 0 && sweep < 1 ? Math.min(1, sweep * 6, (1 - sweep) * 6) * 2.4 : 0],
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
        lens.use({ ...optics, soft, over, vignette: 0.42, clear, quick: still ? 0 : 1 });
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
  poster: 0.94,
  ratio: 0.625,
  interactive: 'hover',
  settle: 2.4,
  say: (o) => o.text,
});
