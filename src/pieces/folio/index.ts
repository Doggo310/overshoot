import {
  GL, Sim, at, clamp, color, control, controlParams, curves, define, font, linear, mix, num, quadVert, text,
  type CommonOptions, type Host, type Key, type Mesh, type Renderer, type Score, type Signal, type Target, type Touch, type Values,
} from '../../core';
import { FOLIO_MOST, folioFaces, folioItems, folioMesh, type FolioCut } from './board';
import { FOLIO_ROWS, folioFrag, folioOutFrag, folioRoomFrag, folioRoomVert, folioSweepFrag, folioSweepVert, folioVeilFrag, folioVert } from './shaders';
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
  /** Tabs in a row, how many rows, and how much further apart two boards are where a new row begins. */
  cols: number; rows: number; extra: number;
  pitch: number; tan: number; far: number; shift: number;
  /** Pixels on the stage to one height of a board, at the standing ones and at the ends of the fallen ones. */
  scale: number; close: number;
  /** For every row: where its tabs end and the face begins, and where its fallen tabs begin, in fractions of the stage. */
  upper: number[]; lower: number[];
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

/** Where a board has its foot. */
const folioFoot = (p: { gap: number; cols: number; extra: number }, i: number) => i * p.gap + Math.floor(i / p.cols) * p.extra;

/**
 * Tabs that would be too narrow to read, or to hit with a finger, stand in rows, one row behind the other. A space in the run, as deep as a tab is
 * high, is all it takes: the back row looks over the front one while it stands, and the front row sticks out from under the back one once both lie.
 */
function folioRows(n: number, width: number, height: number, live: boolean) {
  const per = Math.max(1, Math.floor(live ? (width - 16) / 40 : (width * 0.94) / (0.1 * Math.min(width, height))));
  const most = live ? Math.max(1, Math.floor((height - 20) / 75)) : 4;
  return clamp(Math.ceil(n / per), 1, most);
}

/** Everything that follows from the shape of the stage: how wide the boards are, how far they lean, where the camera stands. */
function folioPlan(o: FolioOptions, n: number, width: number, height: number, live: boolean): FolioPlan {
  const aspect = width / height, tan = Math.tan((live ? 3.5 : 8.5) * rad), rows = folioRows(n, width, height, live), cols = Math.ceil(n / rows);
  const pitch = (o.view + (live ? 9 : 0)) * rad, lean = clamp(pitch - 20 * rad, 0.14, 0.5);
  const gap = live ? Math.min(0.034, 0.2 / n) : Math.min(0.06, 0.42 / n), thick = Math.min(live ? 0.019 : 0.014, gap * 0.6);
  const p: FolioPlan = {
    n, gap, thick, lean, rise: 0.05, cols, rows, extra: 0, pitch, tan, far: 1, shift: 0, wide: 1, tab: live ? 0.4 : Math.min(0.2, 1.9 * aspect / cols) * o.tab, tabs: [], name: rows > 1 ? 0.4 : 0.44,
    scale: 1, close: 1, upper: [], lower: [],
  };
  const [over, under] = live ? [6 / height, 6 / height] : [0.075, 0.06];
  const seen = (y: number, z: number, l: FolioLens) => { const v = [0 - l.eye[0], y - l.eye[1], z - l.eye[2]], dot = (a: number[]) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]; return { v: dot(l.u) / dot(l.f) / tan, deep: dot(l.f) }; };
  for (let pass = 0; pass < (live ? 6 : 1); pass++) {
    p.extra = rows > 1 ? Math.max(0, 1.2 * p.tab - cols * gap) : 0;
    p.rise = Math.min(0.26 * p.tab, 0.055);      // less than the margins of the print, or the neighbour's would show or be cut
    const long = 1 + p.tab, deep = folioFoot(p, n - 1), top = [long * Math.cos(lean) + p.rise, -deep - long * Math.sin(lean)], low = [0, long + thick];
    let a = 1, b = 200;
    for (let i = 0; i < 40; i++) {
      const m = Math.sqrt(a * b), l = folioLens(p, pitch, 0, m, aspect, 0);
      if (seen(top[0], top[1], l).v - seen(low[0], low[1], l).v > 2 * (1 - over - under)) a = m; else b = m;
    }
    p.far = b;
    const l = folioLens(p, pitch, 0, b, aspect, 0), hi = seen(top[0], top[1], l), lo = seen(low[0], low[1], l), mid = seen(Math.cos(lean) * 0.5, -deep / 2 - 0.5 * Math.sin(lean), l);
    p.shift = (hi.v + lo.v) / 2 - (under - over);
    p.scale = height / (2 * tan * mid.deep); p.close = height / (2 * tan * lo.deep);
    const place = (y: number, z: number) => 0.5 - (seen(y, z, l).v - p.shift) / 2;
    p.upper = Array.from({ length: rows }, (_, k) => place(Math.cos(lean), -folioFoot(p, k * cols) - Math.sin(lean)));
    p.lower = Array.from({ length: rows }, (_, k) => place(0, 1 - folioFoot(p, Math.min(n, (k + 1) * cols) - 1)));
    p.wide = (width - 2 * (live ? 8 : Math.max(10, width * 0.03))) / p.close;
    if (live) p.tab = (clamp(0.12 * height + 11, 22, rows > 1 ? 30 : 38) * (rows > 1 ? 0.85 : 1) * o.tab) / p.scale;
  }
  const slot = p.wide / cols, w = Math.min(slot - Math.min(0.02, slot * 0.06), Math.max(p.tab * 5.5, slot * 0.4)), step = cols > 1 ? (p.wide - w) / (cols - 1) : 0;
  p.tabs = Array.from({ length: n }, (_, i) => [-p.wide / 2 + (i % cols) * step, -p.wide / 2 + (i % cols) * step + w]);
  return p;
}

/** Which row of tabs a finger means, and whether it is on the tabs at all. The rows change places with the boards: what stands is above, what lies below. */
function folioBand(p: FolioPlan, y: number, height: number, chosen: number, along: boolean) {
  const last = p.rows - 1, now = Math.floor(chosen / p.cols), own = 40 / height, slack = along ? 5 / height : 0;
  const high = along ? 0 : now, deep = along ? last : Math.floor(Math.max(0, chosen - 1) / p.cols);
  // A finger needs its 40 pixels, whatever the picture leaves for the tabs.
  const above = Math.max(p.upper[high], high < last ? p.upper[high + 1] + own : own + 4 / height), below = Math.min(p.lower[deep], deep > 0 ? p.lower[deep - 1] - own : 1 - own - 4 / height);
  if (y > (p.upper[now] + p.lower[deep]) / 2) {
    let row = deep;
    while (row > 0 && y > p.lower[row - 1] + (row === now ? slack : -slack)) row--;
    return { row, band: y > below, low: true };
  }
  let row = high;
  while (row < last && y < p.upper[row + 1] - (row === now ? slack : -slack)) row++;
  return { row, band: y < above, low: false };
}

const folioSlots = ['spot', 'turn'] as const;

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const boards = g.program(folioVert, folioFrag), veil = g.program(folioVert, folioVeilFrag);
  const room = g.program(folioRoomVert, folioRoomFrag), sweep = g.program(folioSweepVert, folioSweepFrag), out = g.program(quadVert, folioOutFrag);
  const frame = g.target(4, 4), under = g.target(4, 4), loose = g.target(4, 4), short = g.target(4, 4, { float: true }), sum = g.target(4, 4, { float: true });

  /** A multisampled stage. What moves has its own: clearing one while its picture is still on the way to a texture loses that picture on some drivers. */
  const most = Math.min(4, (gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES) as Int32Array | null)?.[0] ?? 0);
  const makeStage = () => {
    const box = gl.createFramebuffer()!, color_ = gl.createRenderbuffer()!, depth = gl.createRenderbuffer()!;
    let key = '', W = 0, H = 0;
    return {
      size(w: number, h: number, samples: number) {
        if (key === `${w} ${h} ${samples}`) return;
        key = `${w} ${h} ${samples}`; W = w; H = h;
        gl.bindFramebuffer(gl.FRAMEBUFFER, box);
        for (const [rb, kind, slot] of [[color_, gl.RGBA8, gl.COLOR_ATTACHMENT0], [depth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]] as const) {
          gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
          gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, kind, w, h);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, rb);
        }
      },
      wipe(c: number[]) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, box);
        gl.viewport(0, 0, W, H);
        gl.clearColor(c[0], c[1], c[2], c[3]);
        gl.clearDepth(1);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(true);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      },
      keep(to: Target) {
        gl.disable(gl.DEPTH_TEST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, box);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fbo);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      },
      dispose() { gl.deleteFramebuffer(box); gl.deleteRenderbuffer(color_); gl.deleteRenderbuffer(depth); },
    };
  };
  const stage = makeStage(), flight = makeStage();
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
  const pose = new Float32Array(FOLIO_MOST * 4), rush = new Float32Array(FOLIO_MOST * 4), moves = new Uint8Array(FOLIO_MOST), pace = new Float32Array((FOLIO_ROWS + 1) * 4);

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
    const depth = folioFoot(p, p.n - 1), h1 = p.wide / 2 - 0.17, a0 = -depth - 0.1, a1 = a0 - 0.82 * (Math.sin(p.lean) + Math.cos(p.lean) / Math.tan(p.pitch + 0.06)), h2 = p.wide / 2 - 0.04, b0 = 0.06, b1 = 0.92;
    floor(-h2, h2, b0, b1);
    floor(-X, X, b1, 12); floor(-X, -h2, b0, b1); floor(h2, X, b0, b1); floor(-X, X, a0, b0);
    floor(-X, -h1, a1, a0); floor(h1, X, a1, a0); floor(-X, X, -14, a1);
    if (!host.live) {
      const h = p.wide / 2 + 0.035, back = -depth - 0.5, front = 1 + p.tab + 0.09;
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

  const feel = (x: number, y: number, chosen: number, along: boolean) => {
    const p = plan;
    if (y === FOLIO_DEMO) { const row = clamp(Math.floor((x * p.n) / p.cols), 0, p.rows - 1); return { x: x * p.n - row * p.cols, row, band: true, graze: true }; }
    const { row, band, low } = folioBand(p, y, host.height, chosen, along), across = ((x - 0.5) * host.width) / (low ? p.close : p.scale);
    const [[l0, r0]] = p.tabs, step = p.cols > 1 ? p.tabs[1][0] - l0 : r0 - l0;
    return { x: (across - (l0 + r0) / 2) / step + 0.5, row, band, graze: false };
  };
  /** The run as it is asked for, from the first touch on. */
  function ready() {
    if (sim && !stale) return sim;
    stale = false;
    const o = host.opts, gaps = Array.from({ length: plan.n }, (_, i) => folioFoot(plan, i) - folioFoot(plan, Math.max(0, i - 1)));
    const w = folioWorld({ ...plan, gaps, stiff: o.stiff, seed: o.seed, value: host.live ? Math.min(o.value, plan.n - 1) : folioHome(o) }, feel);
    return (sim = new Sim<FolioState>({ dt: FOLIO_DT, every: 60, ...w }, host.input));
  }

  /** Read a moment into the uniforms. */
  function take(s: FolioState, open: number) {
    for (let i = 0; i < plan.n; i++) {
      // Where a board slaps down it gives a little; the picture must not show it going through what it lands on.
      pose.set([Math.min(s.a[i], Math.PI / 2 - plan.thick * (0.3 + 0.8 * i)), s.q[i], s.l[i], s.f[i]], i * 4);
      rush.set([s.u[i] * open, s.w[i] * open, s.m[i] * open, s.g[i] * open], i * 4);
    }
  }
  /**
   * Which boards travel far enough for the eye to notice while the shutter is open? Those that go together are one party, 1 the one furthest back.
   * Returns the longest way of every party, roughly, in pixels.
   */
  function sort() {
    const far: number[] = [];
    let last = -1;
    for (let i = plan.n - 1; i >= 0; i--) {
      const way = (Math.abs(rush[i * 4 + 1]) * (1 + plan.tab) + Math.abs(rush[i * 4 + 2]) * plan.rise + Math.abs(rush[i * 4 + 3]) * plan.tab * 0.5) * plan.close * host.dpr;
      moves[i] = 0;
      if (way <= 2) continue;
      const apart = last < 0 || Math.max(way, far[far.length - 1]) > 1.7 * Math.min(way, far[far.length - 1]) || Math.abs(pose[i * 4 + 1] - pose[last * 4 + 1]) > 0.5;
      if (apart && far.length < 3) far.push(way); else far[far.length - 1] = Math.max(far[far.length - 1], way);
      moves[i] = far.length;
      last = i;
    }
    return far;
  }

  /** How far things travel at every height of the picture while the shutter is open. What stands in front has the say. Returns the rows in which this party moves. */
  function measure(l: FolioLens, party: number) {
    const p = plan, m = l.m, steps = 14, spot = [0, 0], here = [0, 0, 0, 0, 0], was = [0, 0, 0, 0, 0];
    const at_ = (i: number, s: number, x: number, d: number) => {
      const [a, q, out, bent] = [0, 1, 2, 3].map((k) => pose[i * 4 + k] + d * rush[i * 4 + k]);
      const half = (q - a) * s, w = a + half, k = s * (1 - (half * half) / 6), e = Math.max(s - 1, 0) / p.tab, lean = a + 2 * half, tip = bent * e * e * 0.5 * p.tab;
      const y = k * Math.cos(w) + out * p.rise * Math.cos(a) + Math.sin(lean) * tip, z = k * Math.sin(w) + out * p.rise * Math.sin(a) - Math.cos(lean) * tip - folioFoot(p, i);
      const deep = m[3] * x + m[7] * y + m[11] * z + m[15];
      spot[0] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / deep) * 0.5 + 0.5; spot[1] = ((m[1] * x + m[5] * y + m[9] * z + m[13]) / deep) * 0.5 + 0.5;
    };
    pace.fill(0);
    let from = FOLIO_ROWS, to = 0;
    for (let i = p.n - 1; i >= 0; i--) if (moves[i] === party) {
      for (let k = 0; k <= steps; k++) {
        const s = (k / steps) * (1 + p.tab);
        let lo = 9, hi = -9, way = 0;
        for (const side of [0, 1]) {
          const x = (side - 0.5) * p.wide;
          at_(i, s, x, -0.5); const x0 = spot[0], y0 = spot[1];
          at_(i, s, x, 0.5);
          const dy = spot[1] - y0;
          lo = Math.min(lo, y0, spot[1]); hi = Math.max(hi, y0, spot[1]); way = Math.max(way, Math.abs(dy));
          here[3 + side] = Math.abs(dy) > 1e-4 ? clamp((spot[0] - x0) / dy, -1.5, 1.5) : 0;
        }
        here[0] = lo; here[1] = hi; here[2] = way;
        if (k) {
          const a = clamp(Math.floor(Math.min(lo, was[0]) * FOLIO_ROWS) - 1, 0, FOLIO_ROWS), b = clamp(Math.ceil(Math.max(hi, was[1]) * FOLIO_ROWS) + 1, 0, FOLIO_ROWS);
          for (let q = a; q <= b; q++) { pace[q * 4] = Math.max(way, was[2]); pace[q * 4 + 1] = (here[3] + was[3]) / 2; pace[q * 4 + 2] = (here[4] + was[4]) / 2; }
          from = Math.min(from, a); to = Math.max(to, b);
        }
        for (let q = 0; q < 5; q++) was[q] = here[q];
      }
    }
    return [from, Math.max(from, to)];
  }

  /** Is the middle of this board behind its neighbour? Asked of the poses in the uniforms. */
  function hidden(i: number, l: FolioLens) {
    const turn = pose[i * 4 + 1] - Math.asin(l.f[1]) - Math.PI / 2, j = i + (turn < 0 ? -1 : 1);
    if (Math.abs(turn) < 0.2 || j < 0 || j >= plan.n || moves[j] !== moves[i] || Math.floor(i / plan.cols) !== Math.floor(j / plan.cols)) return false;
    return Math.abs(pose[i * 4] - pose[j * 4]) < 0.09 && Math.abs(pose[i * 4 + 1] - pose[j * 4 + 1]) < 0.09;
  }

  /** One party, or with 0 the boards that stand still. What lies in front goes first, so that nothing is painted that nobody will see: the chosen one, those behind it, the fallen from the top down. */
  function deal(party: number, chosen: number, l: FolioLens) {
    const { n } = plan;
    gl.enable(gl.CULL_FACE);
    gl.bindVertexArray(mesh!.vao);
    for (let q = 0; q < n; q++) {
      const b = q < n - chosen ? chosen + q : n - 1 - q;
      if (moves[b] !== party) continue;
      const from = starts[b * 2], to = starts[b * 2 + (hidden(b, l) ? 1 : 2)];
      gl.drawElements(gl.TRIANGLES, to - from, gl.UNSIGNED_SHORT, from * 2);
    }
    gl.bindVertexArray(null);
    gl.disable(gl.CULL_FACE);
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
      const f = feel(x, y, 0, false);
      return f.x > -0.3 && f.x < plan.cols + 0.3;
    },
    draw({ t, clock, still, quality }) {
      const o = host.opts, s = host.score, live = host.live, W = g.canvas.width, H = g.canvas.height, p = plan;
      const run = ready(), film = live ? 0 : 1, upright = clamp((W / H - 0.5) / 0.6); // a narrow stage has no room for a camera that comes close
      const lens = live ? folioLens(p, p.pitch, 0, p.far, W / H, p.shift)
        : folioLens(p, p.pitch + at(s, 'pitch', t) * rad, at(s, 'side', t) * rad * mix(0.5, 1, upright), p.far * mix(1, at(s, 'near', t), upright), W / H, p.shift + at(s, 'frame', t));
      const open = FOLIO_SHUTTER;
      take(run.at(clock), open);
      const parties = sort();

      /* the lamp: low from the left in the film, higher and more from the front in a page */
      const L = (live ? [-0.5, 0.95, 0.62] : [-1.15 + 0.3 * at(s, 'lamp', t), 0.95, 0.62]), len = Math.hypot(L[0], L[1], L[2]), lamp = L.map((v) => v / len);
      const lr = [lamp[2], 0, -lamp[0]].map((v) => v / Math.hypot(lamp[0], lamp[2])), lu = [lamp[1] * lr[2], lamp[2] * lr[0] - lamp[0] * lr[2], -lamp[1] * lr[0]];

      const bare = linear(o.ground)[3] < 0.5, out_ = o.disabled ? 1 : 0;
      const card = linear(o.card).slice(0, 3), ink0 = linear(o.ink).slice(0, 3), hue = linear(o.accent).slice(0, 3), ground = linear(bare ? '#000' : o.ground).slice(0, 3);
      const bright = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], apart = (a: number[], b: number[]) => { const [x, y] = [bright(a) + 0.05, bright(b) + 0.05]; return Math.max(x / y, y / x); };
      const ink = out_ ? ink0.map((v, i) => mix(v, card[i], 0.22)) : ink0, red = out_ ? ink.map((v, i) => mix(v, card[i], 0.62)) : hue;
      const chosen = run.at(clock).value, airy = clamp((bright(ground) - 0.3) / 0.35), back_ = ground.map((v) => v * (live ? 1 : airy * 0.8));
      const [[l0, r0]] = p.tabs, step = p.cols > 1 ? p.tabs[1][0] - l0 : 0;
      const shared = {
        pose, rush, view: lens.m, count: p.n, body: [p.thick, p.gap, p.tab, p.rise], rows: [p.cols, p.extra], cut: [(l0 + r0) / 2, step, (r0 - l0) / 2, 1 - p.name], lamp, film,
        beam: live ? 0.05 : 0.038, wide: p.wide, rail: [p.wide / 2 + 0.035, 0.13, 1 + p.tab + 0.09, 0.06],
        print_: print, grain, card, ink, red, onRed: apart(ink, red) >= apart(card, red) ? ink : card,
        flag: [...lr.map((v, i) => v * 0.94 + lu[i] * 0.34), p.wide * (0.17 + 0.05 * at(s, 'lamp', t))], onBack: card, drawn: clamp(0.85 / Math.sin(p.pitch), 1, 1.5),
        eye: lens.eye, over: [Math.cos(pose[1]), Math.sin(pose[1])], chosen, fine_: still ? 1 : 0, out_, near_: clamp((p.scale * host.dpr) / 260),
        frame_: [live && host.focused ? 1 : 0, 0.028, Math.max(0.018, 2.6 / p.scale)],
        ground, pale: apart(card, ground) > apart(ink0, ground) ? card : ink0, bare: bare ? 1 : 0, page: p.n, airy, void_: back_,
      };

      /* everything that stands still */
      const samples = still || quality > 0.6 ? most : 0, veiled = bare ? 0 : 1;
      g.blend('off');
      g.resize(frame, W, H);
      stage.size(W, H, samples);
      stage.wipe([...back_.map((v) => Math.sqrt(v) * veiled), veiled]);
      boards.use(shared);
      deal(0, chosen, lens);
      room.use(shared);
      const lies = pose[1] > 1.47 && pose[0] > 1.47 && !moves[0] ? 6 : 0;
      gl.bindVertexArray(shell!.vao);
      gl.drawElements(gl.TRIANGLES, shell!.count - lies, gl.UNSIGNED_SHORT, lies * 2);
      gl.bindVertexArray(null);
      stage.keep(frame);

      /* everything that moves: exposed on its own, drawn out along its way and laid over the rest, the furthest first */
      let below: Target = frame, band = [1, 0];
      if (parties.length) { for (const target of [loose, short, sum]) g.resize(target, W, H); flight.size(W, H, samples); }
      parties.forEach((far, k) => {
        const n = still ? Math.round(clamp(far / 16, 4, quality > 0.8 ? 10 : 4)) : 1, run_ = (count: number) => { gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLES, 0, count * 6); };
        if (k) {
          const next = below === frame ? under : frame;
          g.resize(next, W, H);
          g.begin(next);
          out.use({ src: below, moved: sum, band, soft: [0, 0], coded: 0 });
          g.draw();
          below = next;
        }
        band = [1, 0];
        g.begin(sum);
        for (let i = 0; i < n; i++) {
          if (n > 1) take(run.at(Math.max(0, clock + ((i + 0.5) / n - 0.5) * open)), open / n);
          const nudge = n > 1 ? ((i + 0.5) / n - 0.5) * (2 / W) : 0, view = lens.m.slice(), [from, to] = measure(lens, k + 1);
          for (let c = 0; c < 4; c++) view[c * 4] += nudge * view[c * 4 + 3];
          flight.wipe([0, 0, 0, 0]);
          gl.colorMask(false, false, false, false);
          veil.use({ ...shared, view });
          deal(0, chosen, lens);
          gl.colorMask(true, true, true, true);
          boards.use({ ...shared, view });
          deal(k + 1, chosen, lens);
          flight.keep(loose);
          g.begin(short);
          sweep.use({ src: loose, pace, from, share: 0.125, coded: 1, weight: 1, soft: samples ? 0 : 0.3 / W });
          run_(to - from);
          g.begin(sum, null);
          g.blend('add');
          sweep.use({ src: short, pace, from, share: 1, coded: 0, weight: 1 / n, soft: 0 });
          run_(to - from);
          g.blend('off');
          band = [Math.min(band[0], from / FOLIO_ROWS), Math.max(band[1], to / FOLIO_ROWS)];
        }
      });
      gl.disable(gl.DEPTH_TEST);
      g.begin(null);
      out.use({ src: below, moved: sum, band, soft: samples ? [0, 0] : [0.36 / W, 0.36 / H], coded: 1 });
      g.draw();
    },
    dispose() {
      stage.dispose(); flight.dispose();
      gl.deleteTexture(print.tex);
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
