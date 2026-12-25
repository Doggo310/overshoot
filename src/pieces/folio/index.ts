import {
  GL, Sim, at, clamp, color, control, controlParams, curves, define, font, linear, mix, num, quadVert, text,
  type CommonOptions, type Host, type Key, type Mesh, type Renderer, type Score, type Signal, type Touch, type Values,
} from '../../core';
import { FOLIO_MOST, folioFaces, folioItems, folioMesh, type FolioCut } from './board';
import { folioBlurFrag, folioCastFrag, folioFrag, folioOutFrag, folioRoomFrag, folioRoomVert, folioRushFrag, folioVert } from './shaders';
import { FOLIO_DT, folioWorld, type FolioState } from './world';

/**
 * Folio: a drawer of cut boards, one for every choice. Picking one throws the packet in front of it over, all of it at once,
 * because the boards push each other; the chosen one is left standing and shows its face. The tabs are printed on both
 * sides, the back head to foot, so a name can be read whichever way its board lies.
 */
const params = {
  ...controlParams,
  value: num(4, '目前選項', { min: 0, max: FOLIO_MOST - 1, step: 1, hint: '第幾張，從 0 算起' }),
  items: text('A0 | 841 × 1189 mm\nA1 | 594 × 841 mm\nA2 | 420 × 594 mm\nA3 | 297 × 420 mm\nA4 | 210 × 297 mm\nA5 | 148 × 210 mm\nA6 | 105 × 148 mm\nA7 | 74 × 105 mm', '選項', { max: 900, multiline: true, hint: '一行一張：名稱 | 說明。3 到 12 張' }),
  label: text('Paper size', '欄位名稱', { max: 40, hint: '印在抽屜底，選第一張時看得到；螢幕報讀也用它' }),
  font: font('700 "Helvetica Neue", Helvetica, Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  card: color('#f4f4f2', '卡紙顏色'),
  ink: color('#0a0a0a', '文字顏色'),
  accent: color('#f0240a', '標籤顏色', { hint: '只有選到的那一張' }),
  ground: color('#191a1b', '抽屜顏色', { clear: true }),
  view: num(32, '俯角', { min: 22, max: 44, step: 1, unit: '°', hint: '越大越像從正上方看，倒下的標籤越好讀' }),
  tab: num(1, '標籤高度', { min: 0.7, max: 1.5, step: 0.05, unit: '×' }),
  stiff: num(0.5, '紙板硬度', { min: 0, max: 1, hint: '0 是名片紙，推的時候會彎；1 是厚紙板' }),
};
type FolioOptions = Values<typeof params> & CommonOptions;

const folioCount = (o: FolioOptions) => folioItems(o.items).length;
/** The film sets out from the far end when the first board is the one to be shown. */
const folioHome = (o: FolioOptions) => (Math.min(o.value, folioCount(o) - 1) > 0 ? 0 : folioCount(o) - 1);

function score(o: FolioOptions): Score {
  const n = folioCount(o), k = Math.min(o.value, n - 1), home = folioHome(o);
  const there = (x: number) => (home ? n - x : x), p = home ? n - 1 - k : k;
  const pick = 2.1, hold = 4.7, back = hold + 0.04, run = back + 0.46;
  const cards: Key[] = [{ t: 0, v: home, e: 'hold' }, { t: pick, v: k, e: 'hold' }, { t: back, v: home, e: 'hold' }];
  const pace = Math.min(0.076, 0.8 / Math.max(1, n - 1));
  let t = run;
  for (let i = 1; i < n; i++) { cards.push({ t, v: home ? n - 1 - i : i, e: 'hold' }); t += pace * mix(1.45, 0.8, i / n); }
  const home_ = t + 0.2, end = home_ + 0.95;
  if (n > 1) cards.push({ t: home_, v: home, e: 'hold' });
  return {
    tracks: {
      finger: { label: '指尖位置', count: 1, unit: '張', keys: [
        { t: 0.3, v: there(-0.5), e: [0.3, 0.1, 0.35, 1] }, { t: 1.22, v: there(Math.min(p + 1.75, n + 0.1)), e: curves.swing },
        { t: 1.5, v: there(p + 0.62), e: 'linear' }, { t: 1.6, v: there(p + 0.66), e: curves.swing }, { t: 1.82, v: there(p + 1.2), e: curves.swing }, { t: 2.04, v: there(p + 0.5) },
      ] },
      press: { label: '指尖（1 輕觸，2 按下）', count: 1, keys: [{ t: 0, v: 0, e: 'hold' }, { t: 0.3, v: 1, e: 'hold' }, { t: pick, v: 2, e: 'hold' }, { t: pick + 0.2, v: 0, e: 'hold' }] },
      card: { label: '選到第幾張', count: 1, keys: cards },
      pitch: { label: '鏡頭俯角', count: 1, unit: '°', keys: [
        { t: 0, v: -7, e: [0.4, 0, 0.6, 1] }, { t: pick - 0.1, v: -5, e: curves.swing }, { t: pick + 0.75, v: 0, e: 'linear' }, { t: hold, v: 1.2, e: curves.swing }, { t: run + 0.3, v: -1.5, e: 'linear' }, { t: home_, v: -1, e: curves.swing }, { t: end, v: -7 },
      ] },
      near: { label: '鏡頭距離', count: 1, unit: '×', keys: [
        { t: 0, v: 0.9, e: [0.4, 0, 0.6, 1] }, { t: pick - 0.1, v: 0.87, e: curves.swing }, { t: pick + 0.8, v: 1, e: 'linear' }, { t: hold, v: 0.985, e: 'linear' }, { t: home_, v: 0.97, e: curves.swing }, { t: end, v: 0.9 },
      ] },
      frame: { label: '取景高低', count: 1, keys: [{ t: 0, v: 0.24, e: [0.4, 0, 0.6, 1] }, { t: pick - 0.1, v: 0.27, e: curves.swing }, { t: pick + 0.6, v: 0, e: 'linear' }, { t: hold, v: 0, e: curves.swing }, { t: run, v: 0.07, e: curves.swing }, { t: home_, v: 0, e: curves.swing }, { t: end, v: 0.24 }] },
      side: { label: '鏡頭側移', count: 1, unit: '°', keys: [{ t: 0, v: -5, e: [0.4, 0, 0.5, 1] }, { t: pick + 0.6, v: 2, e: 'linear' }, { t: hold, v: 3.2, e: curves.swing }, { t: end, v: -5 }] },
      lamp: { label: '主燈移動', count: 1, keys: [{ t: 0, v: -0.5, e: 'linear' }, { t: pick, v: 0, e: curves.settle }, { t: hold, v: 0.35, e: curves.swing }, { t: end, v: -0.5 }] },
    },
    marks: [{ t: 0.3, label: '指尖劃過' }, { t: 1.4, label: '猶豫' }, { t: pick, label: '選定' }, { t: pick + 0.28, label: '落下' }, { t: run, label: '翻過整疊' }, { t: home_, label: '收回' }],
    hold,
    end,
  };
}

/** The demo's finger lives on the run of tabs, not on the stage: a height no real touch can have says so. */
const FOLIO_DEMO = -9;
function demo(o: FolioOptions, s: Score): Touch[] {
  const n = folioCount(o), out: Touch[] = [], last = s.tracks.press.keys[s.tracks.press.keys.length - 1].t;
  for (let t = 0; t < last + 0.02; t += 1 / 120) {
    const p = at(s, 'press', t);
    out.push({ t, x: at(s, 'finger', t) / n, y: FOLIO_DEMO, down: p > 1.5, over: p > 0.5 });
  }
  return out;
}
const script = (_: FolioOptions, s: Score): Signal[] => s.tracks.card.keys.slice(1).map((k) => ({ t: k.t, value: k.v }));

type Mat = Float32Array;
interface FolioLens { eye: number[]; r: number[]; u: number[]; f: number[]; m: Mat; tan: number }
interface FolioPlan extends FolioCut {
  n: number; gap: number; thick: number; lean: number; rise: number;
  pitch: number; tan: number; far: number; shift: number;
  /** Pixels on the stage to one height of a board, at the standing ones and at the ends of the fallen ones. */
  scale: number; close: number;
  /** Where the tabs end and the face begins, and where the fallen tabs begin, in fractions of the stage. */
  upper: number; lower: number;
}
const FOLIO_SHUTTER = 0.5 / 24;
const rad = Math.PI / 180;

function folioLens(p: { gap: number; n: number; tan: number }, pitch: number, yaw: number, far: number, aspect: number, shift: number): FolioLens {
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const f = [-sy * cp, -sp, -cy * cp], r = [cy, 0, -sy], u = [-sy * sp, cp, -cy * sp], aim = [0, 0.3, 0.2];
  const eye = aim.map((v, i) => v - f[i] * far), d = (a: number[]) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
  const X = 1 / (p.tan * aspect), Y = 1 / p.tan, n = far * 0.4, z = far * 2.2, A = (z + n) / (z - n), B = (-2 * z * n) / (z - n);
  const m = new Float32Array(16);
  for (let i = 0; i < 3; i++) { m[i * 4] = r[i] * X; m[i * 4 + 1] = u[i] * Y - f[i] * shift; m[i * 4 + 2] = f[i] * A; m[i * 4 + 3] = f[i]; }
  m[12] = d(r) * X; m[13] = d(u) * Y - d(f) * shift; m[14] = d(f) * A + B; m[15] = d(f);
  return { eye, r, u, f, m, tan: p.tan };
}

/** Everything that follows from the shape of the stage: how wide the boards are, how far they lean, where the camera stands. */
function folioPlan(o: FolioOptions, n: number, width: number, height: number, live: boolean): FolioPlan {
  const aspect = width / height, tan = Math.tan((live ? 3.5 : 8.5) * rad);
  const pitch = (o.view + (live ? 9 : 0)) * rad, lean = clamp(pitch - 20 * rad, 0.14, 0.5);
  const gap = live ? Math.min(0.034, 0.2 / n) : Math.min(0.06, 0.42 / n), thick = Math.min(live ? 0.019 : 0.014, gap * 0.6);
  const p: FolioPlan = { n, gap, thick, lean, rise: 0.05, pitch, tan, far: 1, shift: 0, wide: 1, tab: live ? 0.4 : Math.min(0.2, 1.9 * aspect / n) * o.tab, tabs: [], scale: 1, close: 1, upper: 0, lower: 1 };
  const [over, under] = live ? [6 / height, 6 / height] : [0.075, 0.06];
  const seen = (y: number, z: number, l: FolioLens) => { const v = [0 - l.eye[0], y - l.eye[1], z - l.eye[2]], dot = (a: number[]) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]; return { v: dot(l.u) / dot(l.f) / tan, deep: dot(l.f) }; };
  for (let pass = 0; pass < (live ? 5 : 1); pass++) {
    p.rise = Math.min(0.26 * p.tab, 0.055);      // less than the margins of the print, or the neighbour's would show or be cut
    const long = 1 + p.tab, top = [long * Math.cos(lean) + p.rise, -(n - 1) * gap - long * Math.sin(lean)], low = [0, long + thick];
    let a = 1, b = 200;
    for (let i = 0; i < 40; i++) {
      const m = Math.sqrt(a * b), l = folioLens(p, pitch, 0, m, aspect, 0);
      if (seen(top[0], top[1], l).v - seen(low[0], low[1], l).v > 2 * (1 - over - under)) a = m; else b = m;
    }
    p.far = b;
    const l = folioLens(p, pitch, 0, b, aspect, 0), hi = seen(top[0], top[1], l), lo = seen(low[0], low[1], l), mid = seen(Math.cos(lean) * 0.5, -((n - 1) * gap) / 2 - 0.5 * Math.sin(lean), l);
    p.shift = (hi.v + lo.v) / 2 - (under - over);
    p.scale = height / (2 * tan * mid.deep); p.close = height / (2 * tan * lo.deep);
    p.upper = 0.5 - (seen(Math.cos(lean), -Math.sin(lean), l).v - p.shift) / 2;
    p.lower = 0.5 - (seen(0, 1, l).v - p.shift) / 2;
    p.wide = (width - 2 * (live ? 8 : Math.max(10, width * 0.03))) / p.close;
    if (live) p.tab = (clamp(0.12 * height + 11, 22, 38) * o.tab) / p.scale;
  }
  const slot = p.wide / n, w = Math.min(slot - Math.min(0.02, slot * 0.06), Math.max(p.tab * 5.5, slot * 0.4)), step = n > 1 ? (p.wide - w) / (n - 1) : 0;
  p.tabs = Array.from({ length: n }, (_, i) => [-p.wide / 2 + i * step, -p.wide / 2 + i * step + w]);
  // A finger needs its 44 pixels, whatever the picture leaves for the tabs.
  p.upper = Math.max(p.upper, Math.min(44 / height, 0.4)); p.lower = Math.min(p.lower, 1 - Math.min(44 / height, 0.4));
  return p;
}

const folioSlots = ['spot', 'turn'] as const;

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const boards = g.program(folioVert, folioFrag), shadow = g.program(folioVert, folioCastFrag), speed = g.program(folioVert, folioRushFrag);
  const room = g.program(folioRoomVert, folioRoomFrag), blur = g.program(quadVert, folioBlurFrag), out = g.program(quadVert, folioOutFrag);
  const frame = g.target(4, 4), sum = g.target(4, 4, { float: true }), rushes = g.target(4, 4, { depth: true });

  /* the lamp's own picture: depth only */
  const dark = { tex: gl.createTexture()!, width: 0, height: 0 }, darkBox = gl.createFramebuffer()!;
  const sizeDark = (n: number) => {
    if (dark.width === n) return;
    dark.width = dark.height = n;
    gl.bindTexture(gl.TEXTURE_2D, dark.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, n, n, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST);
    for (const f of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, f, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, darkBox);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dark.tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
  };
  /* multisampled stage */
  const stage = gl.createFramebuffer()!, stageColor = gl.createRenderbuffer()!, stageDepth = gl.createRenderbuffer()!;
  const most = Math.min(4, (gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES) as Int32Array | null)?.[0] ?? 0);
  let stageKey = '';
  const sizeStage = (w: number, h: number, samples: number) => {
    if (stageKey === `${w} ${h} ${samples}`) return;
    stageKey = `${w} ${h} ${samples}`;
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    for (const [rb, kind, slot] of [[stageColor, gl.RGBA8, gl.COLOR_ATTACHMENT0], [stageDepth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]] as const) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, kind, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, rb);
    }
  };
  /* the tooth of the board: slopes of a fine felt of short fibres */
  const grain = (() => {
    const n = 128, tall = new Float32Array(n * n), data = new Uint8Array(n * n * 2);
    let q = 77;
    const next = () => (q = (Math.imul(q, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let k = 0; k < 2600; k++) {
      let x = next() * n, y = next() * n;
      const a = next() * 6.283, v = next() - 0.5, long = 3 + next() * 7;
      for (let s = 0; s < long; s++) { tall[(Math.floor(y + n) % n) * n + (Math.floor(x + n) % n)] += v; x += Math.cos(a); y += Math.sin(a); }
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (const [c, d] of [[0, y * n + ((x + 1) % n)], [1, ((y + 1) % n) * n + x]]) data[(y * n + x) * 2 + c] = clamp(128 + (tall[d] - tall[y * n + x]) * 62, 0, 255);
    return g.texture({ data, width: n, height: n, channels: 2 }, { repeat: true });
  })();
  const print = { tex: gl.createTexture()!, width: 1, height: 1 };

  let plan!: FolioPlan, mesh: Mesh | null = null, shell: Mesh | null = null, sim: Sim<FolioState> | null = null;
  let starts: number[] = [], printed = '', cutKey = '', stale = true;
  const pose = new Float32Array(FOLIO_MOST * 4), rush = new Float32Array(FOLIO_MOST * 4);

  /** Floor, two rails and a front lip. In a page there is only the floor. */
  function build() {
    const p = plan, spot: number[] = [], turn: number[] = [], index: number[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[], n: number[]) => { const k = spot.length / 3; spot.push(...a, ...b, ...c, ...d); turn.push(...n, ...n, ...n, ...n); index.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
      quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]);
      quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
      quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]);
      quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
    };
    const X = p.wide * 6 + 20, y = -0.006;
    const lap = 0.006, floor = (x0: number, x1: number, z0: number, z1: number) => quad([x0 - lap, y, z1 + lap], [x1 + lap, y, z1 + lap], [x1 + lap, y, z0 - lap], [x0 - lap, y, z0 - lap], [0, 1, 0]);
    /* The last board always stands and the first one often lies: the floor behind the one and under the other is left out. */
    const h1 = p.wide / 2 - 0.17, a0 = -(p.n - 1) * p.gap - 0.1, a1 = a0 - 0.82 * (Math.sin(p.lean) + Math.cos(p.lean) / Math.tan(p.pitch + 0.06)), h2 = p.wide / 2 - 0.04, b0 = 0.06, b1 = 0.92;
    floor(-h2, h2, b0, b1);
    floor(-X, X, b1, 12); floor(-X, -h2, b0, b1); floor(h2, X, b0, b1); floor(-X, X, a0, b0);
    floor(-X, -h1, a1, a0); floor(h1, X, a1, a0); floor(-X, X, -14, a1);
    if (!host.live) {
      const h = p.wide / 2 + 0.035, back = -(p.n - 1) * p.gap - 0.5, front = 1 + p.tab + 0.09;
      box(-h - 0.022, -h, 0, 0.13, back, front); box(h, h + 0.022, 0, 0.13, back, front); box(-h - 0.022, h + 0.022, 0, 0.06, front, front + 0.022);
    }
    shell?.dispose();
    shell = g.mesh({ spot: { size: 3, data: new Float32Array(spot) }, turn: { size: 3, data: new Float32Array(turn) } }, folioSlots, new Uint16Array(index));
  }

  function paint(items: ReturnType<typeof folioItems>) {
    const o = host.opts, dense = Math.min(host.dpr, 2) * (host.live ? 1 : 1.12), see = clamp(dense, 0.6, 1500 / Math.max(plan.scale * plan.wide, 1));
    const px = plan.scale * see, W = Math.round(plan.wide * px), H = Math.round((1 + plan.tab) * px);
    const key = JSON.stringify([o.items, o.label, o.font, W, H, plan.tabs[0], document.fonts?.check?.(`16px ${o.font.replace(/^[\d\s]+/, '')}`) ?? 1, epoch]);
    if (key === printed) return;
    printed = key;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, print.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.R8, W, H, items.length + 1, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    folioFaces({ items, label: o.label, font: o.font, cut: plan, px, see }, (canvas, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, W, H, 1, gl.RED, gl.UNSIGNED_BYTE, canvas));
    // Printed at the size it is seen at: no smaller copies are needed.
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, f, gl.LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, w, gl.CLAMP_TO_EDGE);
  }
  let epoch = 0;

  const feel = (x: number, y: number) => {
    if (y === FOLIO_DEMO) return { x: x * plan.n, band: true, graze: true };
    const low = y > (plan.upper + plan.lower) / 2, across = ((x - 0.5) * host.width) / (low ? plan.close : plan.scale);
    const [[l0, r0]] = plan.tabs, step = plan.n > 1 ? plan.tabs[1][0] - l0 : r0 - l0;
    return { x: (across - (l0 + r0) / 2) / step + 0.5, band: y < plan.upper || y > plan.lower, graze: false };
  };
  /** The run as it is asked for, from the first touch on. */
  function ready() {
    if (sim && !stale) return sim;
    stale = false;
    const o = host.opts, w = folioWorld({ ...plan, stiff: o.stiff, seed: o.seed, value: host.live ? Math.min(o.value, plan.n - 1) : folioHome(o) }, feel);
    return (sim = new Sim<FolioState>({ dt: FOLIO_DT, every: 60, ...w }, host.input));
  }

  /** Read a moment into the uniforms. Returns the longest way anything travels while the shutter is open, roughly, in pixels. */
  function take(s: FolioState, open: number) {
    let fast = 0;
    for (let i = 0; i < plan.n; i++) {
      // Where a board slaps down it gives a little; the picture must not show it going through what it lands on.
      pose.set([Math.min(s.a[i], Math.PI / 2 - plan.thick * (0.3 + 0.8 * i)), s.q[i], s.l[i], s.f[i]], i * 4);
      const way = Math.abs(s.w[i]) * open * (1 + plan.tab) + Math.abs(s.m[i]) * open * plan.rise + Math.abs(s.g[i]) * open * plan.tab * 0.5;
      const on = way * plan.close * host.dpr > 0.7;
      rush.set(on ? [s.u[i] * open, s.w[i] * open, s.m[i] * open, s.g[i] * open] : [0, 0, 0, 0], i * 4);
      if (on) fast = Math.max(fast, way * plan.close * host.dpr);
    }
    return fast;
  }

  /** Is the middle of this board behind its neighbour? Asked of the poses in the uniforms. */
  function hidden(i: number, l: FolioLens) {
    const turn = pose[i * 4 + 1] - Math.asin(l.f[1]) - Math.PI / 2, j = i + (turn < 0 ? -1 : 1);
    if (Math.abs(turn) < 0.2 || j < 0 || j >= plan.n) return false;
    return Math.abs(pose[i * 4] - pose[j * 4]) < 0.09 && Math.abs(pose[i * 4 + 1] - pose[j * 4 + 1]) < 0.09;
  }

  return {
    layout(changed) {
      const o = host.opts, items = folioItems(o.items);
      host.needFont(o.font, o.items + o.label);
      if (changed.has('font') || changed.has('*')) epoch++;
      plan = folioPlan(o, items.length, host.width, host.height, host.live);
      const key = JSON.stringify([plan, host.live]);
      if (key !== cutKey) {
        cutKey = key;
        const m = folioMesh(plan, plan.n);
        starts = m.from;
        mesh?.dispose();
        mesh = g.mesh({ spot: { size: 4, data: m.spot }, turn: { size: 3, data: m.turn } }, folioSlots, m.index);
        build();
      }
      paint(items);
      stale = true;
      return plan.n;
    },
    onInput: (t) => sim?.forget(t),
    value: (t) => ready().at(t).value,
    grab(x, y) {
      const f = feel(x, y);
      return f.x > -0.3 && f.x < plan.n + 0.3;
    },
    draw({ t, clock, still, quality }) {
      const o = host.opts, s = host.score, live = host.live, W = g.canvas.width, H = g.canvas.height, p = plan;
      const run = ready(), film = live ? 0 : 1, upright = clamp((W / H - 0.5) / 0.6); // a narrow stage has no room for a camera that comes close
      const lens = live ? folioLens(p, p.pitch, 0, p.far, W / H, p.shift)
        : folioLens(p, p.pitch + at(s, 'pitch', t) * rad, at(s, 'side', t) * rad * mix(0.5, 1, upright), p.far * mix(1, at(s, 'near', t), upright), W / H, p.shift + at(s, 'frame', t));
      const open = FOLIO_SHUTTER, fast = take(run.at(clock), open);

      /* the lamp: low from the left in the film, higher and more from the front in a page */
      const L = (live ? [-0.5, 0.95, 0.62] : [-1.15 + 0.3 * at(s, 'lamp', t), 0.95, 0.62]), len = Math.hypot(L[0], L[1], L[2]), lamp = L.map((v) => v / len);
      const lr = [lamp[2], 0, -lamp[0]].map((v) => v / Math.hypot(lamp[0], lamp[2])), lu = [lamp[1] * lr[2], lamp[2] * lr[0] - lamp[0] * lr[2], -lamp[1] * lr[0]];
      const lo = [9, 9, 9], hi = [-9, -9, -9], long = 1 + p.tab, back = -(p.n - 1) * p.gap - 0.5;
      for (const x of [-p.wide / 2 - 0.06, p.wide / 2 + 0.06]) for (const [y, z] of [[0, back], [long + 0.05, back], [long + 0.05, 0.3], [long * 0.75, long * 0.8], [0, long + 0.12]]) {
        [lr, lu, lamp].forEach((a, i) => { const v = a[0] * x + a[1] * y + a[2] * z; lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); });
      }
      const shade = new Float32Array(16), cast = new Float32Array(16), deep = hi[2] - lo[2];
      [lr, lu, lamp].forEach((a, i) => {
        const k = 1 / (hi[i] - lo[i]), sign = i === 2 ? -1 : 1, off = i === 2 ? hi[2] * k : -lo[i] * k;
        for (let j = 0; j < 3; j++) { shade[j * 4 + i] = sign * a[j] * k; cast[j * 4 + i] = 2 * sign * a[j] * k; }
        shade[12 + i] = off; cast[12 + i] = 2 * off - 1;
      });
      shade[15] = cast[15] = 1;
      const texels = still && !live ? 1024 : quality > 0.75 ? 640 : 512;
      sizeDark(texels);

      const bare = linear(o.ground)[3] < 0.5, out_ = o.disabled ? 1 : 0;
      const card = linear(o.card).slice(0, 3), ink0 = linear(o.ink).slice(0, 3), hue = linear(o.accent).slice(0, 3), ground = linear(bare ? '#000' : o.ground).slice(0, 3);
      const bright = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], apart = (a: number[], b: number[]) => { const [x, y] = [bright(a) + 0.05, bright(b) + 0.05]; return Math.max(x / y, y / x); };
      const ink = out_ ? ink0.map((v, i) => mix(v, card[i], 0.22)) : ink0, red = out_ ? ink.map((v, i) => mix(v, card[i], 0.62)) : hue;
      const chosen = run.at(clock).value, airy = clamp((bright(ground) - 0.3) / 0.35), back_ = ground.map((v) => v * (live ? 1 : airy * 0.8));
      const shared = {
        pose, rush, view: lens.m, count: p.n, high: H, body: [p.thick, p.gap, p.tab, p.rise], shade, lamp, film,
        beam: [Math.max(hi[0] - lo[0], hi[1] - lo[1]) / texels, live ? 0.10 : 0.075, deep, texels], wide: p.wide, taps: still ? 14 : live || quality > 0.8 ? 10 : 7,
        dark, print_: print, grain, card, ink, red, onRed: apart(ink, red) >= apart(card, red) ? ink : card,
        flag: [...lr.map((v, i) => v * 0.94 + lu[i] * 0.34), p.wide * (0.17 + 0.05 * at(s, 'lamp', t))], onBack: card, drawn: clamp(0.85 / Math.sin(p.pitch), 1, 1.5),
        eye: lens.eye, over: [Math.cos(pose[1]), Math.sin(pose[1])], chosen, fine_: still ? 1 : 0, feelers: still ? 6 : 4, out_, near_: clamp((p.scale * host.dpr) / 260),
        frame_: [live && host.focused ? 1 : 0, 0.028, Math.max(0.018, 2.6 / p.scale)],
        ground, pale: apart(card, ground) > apart(ink0, ground) ? card : ink0, bare: bare ? 1 : 0, page: p.n, airy, void_: back_,
      };

      const n = fast > 1.5 ? (still ? Math.round(clamp(fast / 7, 2, quality > 0.8 ? 14 : 4)) : 1) : 1;
      g.resize(frame, W, H);
      if (n > 1) { g.resize(sum, W, H); g.begin(sum); }
      // A machine that has fallen behind gets softened edges in place of multisampled ones.
      const samples = still || quality > 0.75 ? most : 0;
      sizeStage(W, H, samples);
      for (let i = 0; i < n; i++) {
        const way = n > 1 ? take(run.at(Math.max(0, clock + ((i + 0.5) / n - 0.5) * open)), open / n) : fast;
        g.blend('off');
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(true);
        gl.clearDepth(1);
        gl.bindFramebuffer(gl.FRAMEBUFFER, darkBox);
        gl.viewport(0, 0, texels, texels);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.CULL_FACE);
        shadow.use({ ...shared, view: cast });
        g.draw(mesh!);

        gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
        gl.viewport(0, 0, W, H);
        const veil = bare ? 0 : 1;
        gl.clearColor(Math.sqrt(back_[0]) * veil, Math.sqrt(back_[1]) * veil, Math.sqrt(back_[2]) * veil, veil);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        boards.use(shared);
        // What lies in front goes first, so that nothing is painted that nobody will see: the chosen one, those behind it, the fallen from the top down.
        gl.bindVertexArray(mesh!.vao);
        for (let q = 0; q < p.n; q++) {
          const b = q < p.n - chosen ? chosen + q : p.n - 1 - q, from = starts[b * 2], to = starts[b * 2 + (hidden(b, lens) ? 1 : 2)];
          gl.drawElements(gl.TRIANGLES, to - from, gl.UNSIGNED_SHORT, from * 2);
        }
        gl.bindVertexArray(null);
        gl.disable(gl.CULL_FACE);
        room.use(shared);
        const lies = pose[1] > 1.47 && pose[0] > 1.47 ? 6 : 0;
        gl.bindVertexArray(shell!.vao);
        gl.drawElements(gl.TRIANGLES, shell!.count - lies, gl.UNSIGNED_SHORT, lies * 2);
        gl.bindVertexArray(null);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, frame.fbo);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        const smear = way > 1.6 ? Math.min(way * (n > 1 ? 1.8 : 1.4), H * 0.5) : 0;
        if (smear) {
          g.resize(rushes, Math.ceil(W / 3), Math.ceil(H / 3));
          g.begin(rushes);
          speed.use({ ...shared, most: smear });
          g.draw(mesh!);
        }
        gl.disable(gl.DEPTH_TEST);
        g.begin(n > 1 ? sum : null, n > 1 ? null : [0, 0, 0, 0]);
        if (n > 1) g.blend('add');
        blur.use({ src: frame, rush: rushes, most: smear, high: H, weight: 1 / n, coded: n > 1 ? 0 : 1, soft: samples ? [0, 0] : [0.36 / W, 0.36 / H], taps: still ? 16 : quality > 0.6 ? (live ? 20 : quality > 0.75 ? 14 : 10) : 9 });
        g.draw();
        g.blend('off');
      }
      if (n > 1) { g.begin(null); out.use({ src: sum }); g.draw(); }
    },
    dispose() {
      gl.deleteFramebuffer(stage); gl.deleteFramebuffer(darkBox);
      gl.deleteRenderbuffer(stageColor); gl.deleteRenderbuffer(stageDepth);
      gl.deleteTexture(dark.tex); gl.deleteTexture(print.tex);
      g.dispose();
    },
  };
}

export const folio = define({
  id: 'folio',
  params,
  score,
  mount,
  demo,
  script,
  control: control<FolioOptions>({
    kind: 'choice',
    label: (o) => o.label,
    choices: (o) => folioItems(o.items).map((i) => [i.name, i.detail].filter(Boolean).join('，')),
  }),
  poster: 0.72,
  ratio: 0.643,
  interactive: 'press',
  settle: 1.5,
  say: (o) => { const all = folioItems(o.items), it = all[clamp(Math.round(o.value), 0, all.length - 1)]; return `${o.label}：${[it.name, it.detail].filter(Boolean).join('，')}`; },
});
