import {
  GL, Shutter, Sim, at, clamp, color, colors, curves, define, font, linear, mix, noise1, num, pick, quadVert, smooth, stream, text,
  type CommonOptions, type Host, type InputTrack, type Mesh, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { planStitches, type StitchPlan } from './plan';
import { stitchFrag, stitchHoleFrag, stitchHoleVert, stitchLens, stitchRibbonFrag, stitchRibbonVert, stitchShade, stitchVert } from './shaders';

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
  accentOn: pick('outline', '配色線用在', { outline: '外框', glyphs: '逐字換色', dip: '整條線漸層' }),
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

function score(_: Options, n: number): Score {
  const slow = Math.min(18, n * 0.3);
  const last = Math.max(slow, n - 4);
  return {
    tracks: {
      feed: { label: '車縫', unit: '針', keys: [{ t: 0, v: -1, e: curves.settle }, { t: 0.42, v: 0, e: [0.5, 0.12, 0.8, 0.5] }, { t: 1.65, v: slow, e: [0.62, 0.004, 0.4, 1] }, { t: 3.65, v: last, e: [0.2, 0.55, 0.6, 0.85] }, { t: 4.35, v: n, e: [0.4, 0, 0.7, 0.4] }, { t: 4.95, v: n + 1 }] },
      zoom: { label: '鏡頭拉遠', keys: [{ t: 0, v: 0, e: 'linear' }, { t: 1.5, v: 0.07, e: [0.54, 0.03, 0.16, 1] }, { t: 3.85, v: 1, e: 'linear' }, { t: 6.95, v: 1.04, e: curves.swing }, { t: 8.3, v: 0 }] },
      tilt: { label: '鏡頭傾角', unit: '°', keys: [{ t: 0, v: 47, e: 'linear' }, { t: 1.5, v: 41, e: [0.6, 0, 0.2, 1] }, { t: 4, v: 13, e: 'linear' }, { t: 6.95, v: 8, e: curves.swing }, { t: 8.3, v: 47 }] },
      sun: { label: '燈的方位', unit: '°', keys: [{ t: 0, v: 128, e: 'linear' }, { t: 3.4, v: 146, e: [0.3, 0, 0.6, 1] }, { t: 6.4, v: 98, e: curves.swing }, { t: 8.3, v: 128 }] },
      tug: { label: '拉線頭', unit: '×', keys: [{ t: 5.75, v: 0, e: [0.5, 0, 0.2, 1] }, { t: 6.25, v: 1, e: 'linear' }, { t: 7.4, v: 1, e: [0.5, 0, 0.8, 0.5] }, { t: 7.95, v: 3 }] },
      pull: { label: '拆線', keys: [{ t: 6.12, v: 0, e: [0.62, 0, 0.62, 0.86] }, { t: 7.5, v: 1 }] },
      heal: { label: '針孔復原', keys: [{ t: 7.4, v: 0, e: [0.4, 0, 0.5, 1] }, { t: 8.25, v: 1 }] },
    },
    marks: [{ t: 0.42, label: '第一針' }, { t: 2.5, label: '全速' }, { t: 4.35, label: '收針' }, { t: 4.74, label: '剪線' }, { t: 6.12, label: '拆線' }, { t: 7.5, label: '線頭離開' }],
    hold: 5.75,
    end: 8.3,
  };
}

const LENS = Math.tan((13.5 * Math.PI) / 180); // half the vertical angle of view
const CUT = 0.38; // the thread is cut this far into the needle's way out
const NODES = 52; // points along any loose thread
const LOW = 26; // of the working thread's points, this many lie between cloth and needle eye
const FINER = 3; // drawn points per simulated one
const COPIES = 8; // most moments of needle and thread drawn into one frame
const BRUSH = [44, 28] as const;

interface Tail { live: boolean; loose: boolean; tugged: boolean; rest: number; home: [number, number, number]; p: Float64Array; q: Float64Array }
interface Hand { x: number; y: number; vx: number; vy: number; on: number; lean: Float32Array }
type Point = [number, number, number];

/** Ribbons rebuilt every frame: a few copies of one curve, each a triangle strip facing the lens. */
class StitchRibbon {
  readonly mesh: Mesh;
  private pos: Float32Array;
  private way: Float32Array;
  private info: Float32Array;
  readonly points: number;
  constructor(g: GL, points: number) {
    this.points = points;
    const v = points * COPIES * 2;
    this.pos = new Float32Array(v * 4);
    this.way = new Float32Array(v * 4);
    this.info = new Float32Array(v * 4);
    const index = new Uint16Array((points - 1) * COPIES * 6);
    let k = 0;
    for (let c = 0; c < COPIES; c++) for (let i = 0; i < points - 1; i++) {
      const a = (c * points + i) * 2;
      index.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], k);
      k += 6;
    }
    this.mesh = g.mesh({ pos: { size: 4, data: this.pos }, way: { size: 4, data: this.way }, info: { size: 4, data: this.info } }, ['pos', 'way', 'info'], index);
  }
  /** p: xyz per point. Weight 0 hides a copy. */
  put(copy: number, p: Float64Array, radius: (i: number) => number, slot: (i: number) => number, unit: number, weight: number) {
    const n = this.points;
    let run = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, c = i * 3;
      if (i) run += Math.hypot(p[c] - p[c - 3], p[c + 1] - p[c - 2], p[c + 2] - p[c - 1]);
      const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
      const d = Math.hypot(dx, dy, dz) || 1;
      for (let s = 0; s < 2; s++) {
        const v = ((copy * n + i) * 2 + s) * 4;
        this.pos[v] = p[c]; this.pos[v + 1] = p[c + 1]; this.pos[v + 2] = p[c + 2]; this.pos[v + 3] = radius(i);
        this.way[v] = dx / d; this.way[v + 1] = dy / d; this.way[v + 2] = dz / d; this.way[v + 3] = s ? 1 : -1;
        this.info[v] = run / unit; this.info[v + 1] = slot(i); this.info[v + 2] = i / (n - 1); this.info[v + 3] = weight;
      }
    }
  }
  send() {
    this.mesh.update('pos', this.pos);
    this.mesh.update('way', this.way);
    this.mesh.update('info', this.info);
  }
}

/** Catmull–Rom through the simulated points, so a coarse rope draws as a smooth thread. */
function finer(p: Float64Array, out: Float64Array) {
  const n = p.length / 3;
  for (let i = 0, k = 0; i < n - 1; i++) for (let q = 0; q < (i === n - 2 ? FINER + 1 : FINER); q++, k++) {
    const u = q / FINER, a = Math.max(0, i - 1) * 3, b = i * 3, c = b + 3, d = Math.min(n - 1, i + 2) * 3;
    for (let x = 0; x < 3; x++) {
      const A = p[a + x], B = p[b + x], C = p[c + x], D = p[d + x];
      out[k * 3 + x] = B + 0.5 * u * (C - A + u * (2 * A - 5 * B + 4 * C - D + u * (3 * (B - C) + D - A)));
    }
  }
}

/** A tile of matted wool: thousands of short curled fibres. Red is height, green is tint. Shared by every instance. */
let feltShared: HTMLCanvasElement | null = null;
function feltTile(): HTMLCanvasElement {
  if (feltShared) return feltShared;
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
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
  return (feltShared = c);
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
  const loose = new StitchRibbon(g, (NODES - 1) * FINER + 1);
  const needle = new StitchRibbon(g, 12);
  const lead = new StitchRibbon(g, NODES - LOW + 1); // what stays in the needle after the cut
  const wool = g.texture(feltTile(), { repeat: true, mipmap: true });
  const brushBytes = new Uint8Array(BRUSH[0] * BRUSH[1] * 2).fill(128);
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
  let pricks: Mesh | null = null;
  let field: Tex | null = null;

  /* One stitch, as seen from the sewing list. */
  const E = (i: number, c: number) => plan!.ends[clamp(i, 0, Math.max(0, plan!.count - 1)) * 4 + c];
  const axis: Point = [0.5, 0.5, Math.SQRT1_2];
  const needleLength = () => plan!.thread * 34;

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
  const drawn3 = new Float64Array(((NODES - 1) * FINER + 1) * 3);
  const spool = new Float64Array((NODES - LOW + 1) * 3);
  const shaft = new Float64Array(12 * 3);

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
          q[k * 3] = p[k * 3] - (Math.sin(e * 5) * 60 * e + 90 * e) * w * 0.003;
          q[k * 3 + 1] = p[k * 3 + 1] - (Math.cos(e * 5) * 50 * e - 190 * e) * w * 0.003;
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
      for (let it = 0; it < 14; it++) {
        if (!s.loose) p.set(foot, 0);
        if (s.tugged) p.set(hand, z);
        for (let k = 1; k < NODES; k++) {
          for (const [gap, stiff, hold] of [[1, 1, false], [2, 0.6, true], [6, 0.22, true]] as const) {
            if (k < gap) continue;
            const a = k * 3, b = (k - gap) * 3;
            const dx = p[a] - p[b], dy = p[a + 1] - p[b + 1], dz = p[a + 2] - p[b + 2];
            const d = Math.hypot(dx, dy, dz) || 1e-6, want = s.rest * gap * (hold ? 0.985 : 1);
            if (hold && d > want) continue;
            const f = ((d - want) / d) * 0.5 * stiff;
            p[a] -= dx * f; p[a + 1] -= dy * f; p[a + 2] -= dz * f;
            p[b] += dx * f; p[b + 1] += dy * f; p[b + 2] += dz * f;
          }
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
  const opening = [0, 0]; // where the first stitches go: the close-up is framed on them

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
        pricks?.dispose();
        if (field) gl.deleteTexture(field.tex);
        const list = { ends: { size: 4, data: plan.ends, instanced: true }, bed: { size: 4, data: plan.bed, instanced: true }, tag: { size: 4, data: plan.tag, instanced: true } };
        const stations = [0, 0.05, 0.14, 0.3, 0.5, 0.7, 0.86, 0.95, 1];
        const corner: number[] = [], index: number[] = [];
        stations.forEach((s, i) => {
          corner.push(s, -1, s, 0, s, 1);
          if (i) for (const c of [0, 1]) { const a = (i - 1) * 3 + c, b = a + 3; index.push(a, a + 1, b, b, a + 1, b + 1); }
        });
        const names = ['corner', 'ends', 'bed', 'tag'];
        stitches = g.mesh({ corner: { size: 2, data: new Float32Array(corner) }, ...list }, names, new Uint16Array(index));
        pricks = g.mesh({ corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) }, ...list }, names, new Uint16Array([0, 1, 2, 2, 1, 3]));
        field = g.texture({ ...plan.field, channels: 4 });
      }
      timed = null;
      hand.forget(0);
      return plan?.count ?? 0;
    },
    onInput: (t) => hand.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s, width: W, height: H } = host;
      if (!plan || !field || !stitches || !pricks) return;
      const N = plan.count, w = plan.thread;
      if (timed !== s) {
        // When does the feed pass the cut? Keys can be dragged, so look it up instead of assuming.
        timed = s;
        opening[0] = opening[1] = 0;
        for (let i = 0; i < 22; i++) for (let c = 0; c < 2; c++) opening[c] += (E(i, c) + E(i, c + 2)) / 44;
        cutAt = Infinity;
        for (let q = 0; q < s.end; q += 1 / 240) if (at(s, 'feed', q) >= N + CUT) { cutAt = q; break; }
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
      g.resize(cast, cw >> 1, ch >> 1);

      const mine = hand.at(Math.max(0, clock));
      if (mine.on > 0.001) {
        for (let i = 0; i < brushBytes.length; i++) brushBytes[i] = Math.round(128 + mine.lean[i] * 127);
      } else if (!host.input.touches.length) brushBytes.fill(128);
      gl.bindTexture(gl.TEXTURE_2D, brush.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BRUSH[0], BRUSH[1], gl.RG, gl.UNSIGNED_BYTE, brushBytes);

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
        const feed = at(s, 'feed', now);
        const left = (1 - at(s, 'pull', now)) * N;
        const heal = 1 - at(s, 'heal', now);
        const head = clamp(feed, 0, N);
        const sewn = Math.min(head, left);

        /* camera: starts on the first stitches, follows the needle loosely, ends on the whole word */
        const zoom = at(s, 'zoom', now);
        const tilt = (at(s, 'tilt', now) * Math.PI) / 180;
        const near = w * (W > H ? 34 : 46);
        const drift = smooth(0, 1, now) * (1 - smooth(s.end - 1, s.end, now)); // the last frame has to meet the first
        const span = near * Math.pow((H * 0.94) / near, zoom);
        const keep = N ? 1 - zoom : 0;
        const lookX = (opening[0] + w * 3) * keep + noise1(now * 0.35, 8) * span * 0.008 * drift, lookY = (opening[1] + w * 2) * keep + noise1(now * 0.31, 9) * span * 0.008 * drift;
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
        const eyeOn = left < N ? 0 : clamp(feed, 0, Math.min(24, N - 1)), fi = Math.floor(eyeOn), close = N ? 1 - smooth(0.05, 0.6, zoom) : 0;
        const spot = [0, 1].map((c) => mix(lookX * (1 - c) + lookY * c, mix(E(fi, c) + E(fi, c + 2), E(fi + 1, c) + E(fi + 1, c + 2), eyeOn - fi) / 2, close));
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
          for (let k = 0; k < 10; k++) ages[k] = Math.min(at(s, 'feed', now - k * 0.02), N + 1) - 1;
          for (let k = 0; k < 6; k++) loosen[k] = left < N || at(s, 'pull', now + 0.1) > 0 ? (1 - at(s, 'pull', now + k * 0.012)) * N : 1e6 - k;
          sewing.use({ vp, ages, loosen, hand: o.hand });
          // A stitch exists once the needle has gone down at its far end.
          g.draw(stitches!, undefined, left < N ? Math.ceil(left) : Math.floor(sewn));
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
        const f0 = clamp(at(s, 'feed', now - open / 2), -1, N + 1), f1 = clamp(at(s, 'feed', now + open / 2), -1, N + 1);
        tipAt(f0, tip);
        const [sx, sy] = tip;
        tipAt(f1, tip);
        const fi1 = Math.floor(clamp(f1, 0, Math.max(0, N - 1))), stride = Math.hypot(E(fi1, 2) - E(fi1, 0), E(fi1, 3) - E(fi1, 1));
        const smear = Math.max((Math.hypot(tip[0] - sx, tip[1] - sy) / copies) * 1.5, Math.min(((f1 - f0) * 2.5) / copies, 0.45) * stride);
        let flutter = smear;
        for (let m = 0; m < COPIES; m++) {
          const tm = m < copies ? now + (copies > 1 ? m / (copies - 1) - 0.5 : 0) * open : now;
          const weight = m < copies && N ? 1 / copies : 0;
          const fm = at(s, 'feed', tm);
          tipAt(clamp(fm, -1, N + 1), tip);
          const L = needleLength();
          for (let i = 0; i < 12; i++) for (let c = 0; c < 3; c++) shaft[i * 3 + c] = tip[c] + axis[c] * L * NEEDLE[i][0];
          const there = fm > -0.999 && fm < N + 0.999 ? weight : 0;
          needle.put(m, shaft, (i) => NEEDLE[i][1] * w, () => 0, w, there);
          if (tm < cutAt) {
            workingThread(clamp(fm, -1, N + 1), tm, work);
            const slot = plan!.tag[clamp(Math.floor(fm), 0, N - 1) * 4];
            finer(work, drawn3);
            loose.put(m, drawn3, () => w * 0.5, () => slot, w, there);
            lead.put(m, spool, () => w * 0.5, () => 0, w, 0);
          } else {
            workingThread(clamp(fm, -1, N + 1), tm, work);
            spool.set(work.subarray((LOW - 1) * 3));
            lead.put(m, spool, () => w * 0.5, () => plan!.tag[(N - 1) * 4], w, there);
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
            finer(work, drawn3);
            loose.put(m, drawn3, () => w * 0.5, (k) => plan!.tag[clamp(Math.floor(g_ + k * 0.2), 0, N - 1) * 4], w, off);
          }
        }
        loose.send();
        lead.send();
        needle.send();
        const view = { vp, eye, camF: F, lamp, lampRef, lampCol: lampOn, sky, ground, gloss: o.gloss, thread: w, palette, focus, aperture, resY: ch, fov: LENS };
        const ribbons = (shadow: number) => {
          g.blend('add');
          ribbon.use({ ...view, shadow, steel: 0, smear: flutter });
          g.draw(loose.mesh);
          if (feed < N + 1) {
            if (cut) g.draw(lead.mesh);
            ribbon.use({ steel: 1, smear });
            g.draw(needle.mesh);
          }
          g.blend('off');
        };
        g.begin(cast);
        ribbons(1);
        g.begin(over);
        ribbons(0);

        /* 3. light */
        tipAt(clamp(feed, -1, N + 1), tip);
        const push = feed > 0 && feed < N ? smooth(w * 5, 0, Math.abs(tip[2] + w * 1.5)) * (feed % 1 < 0.8 ? 1 : -0.55) : 0;
        g.begin(lit);
        shade.use({
          g0, g1, wool, field: field!, brush, shadows: cast, res: [cw, ch], jitter: [jx, jy], stage: [W, H], vp, eye, camR: R, camU: U, camF: F, fov: LENS,
          thread: w, head, sewn, total: Math.max(N, 1), nap: o.nap, clear, press: heal, tile: small * 0.3, cloth, poke: [tip[0], tip[1], push],
          palette, lamp, lampRef, lampCol: lampOn, sky, ground, gloss: o.gloss,
        });
        g.draw();

        /* 4. lens */
        g.begin(target, null);
        lens.use({ src: lit, over, res: [cw, ch], eye, camR: R, camU: U, camF: F, fov: LENS, focus, aperture, vignette: 0.42, turn, clear });
        g.draw();
      });
    },
    dispose() {
      layers.forEach((q) => gl.deleteTexture(q));
      gl.deleteFramebuffer(frame);
      gl.deleteRenderbuffer(deep);
      g.dispose();
    },
  };
}

/** Needle profile: share of its length, radius in thread widths. */
const NEEDLE: readonly (readonly [number, number])[] = [[0, 0.02], [0.012, 0.13], [0.035, 0.27], [0.065, 0.39], [0.1, 0.48], [0.14, 0.48], [0.3, 0.5], [0.6, 0.53], [0.76, 0.56], [0.8, 0.9], [0.985, 0.9], [1, 0.75]];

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
