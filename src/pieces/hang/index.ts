import {
  GL, Sim, at, clamp, color, curves, define, font, hash, linear, mix, num, quadVert, smooth, text,
  type Host, type Renderer, type Score, type Values,
} from '../../core';
import { hangRig, type HangRig } from './word';
import { HANG_CEILING, HANG_DT, hangDrive, hangHand, hangPose, type HangDrive, type HangHand, type HangPose, type HangRay } from './drive';
import { hangBeadFrag, hangBeadVert, hangHallFrag, hangShadeFrag, hangShadeVert, hangWireFrag, hangWireVert } from './shaders';

/**
 * Hang: a thousand steel spheres on wires in a dark hall, every one on its own winch. They move as one body until they
 * come apart; then there is one point in the room from which the pieces are a word, and the camera walks there.
 */
const hangParams = {
  text: text('HANG ON', '文字', { max: 40, multiline: true, hint: '可換行；句尾的句點就是紅球' }),
  font: font('900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  count: num(1150, '球數', { min: 400, max: 1500, step: 10, unit: '顆', hint: '越多筆畫越細緻' }),
  depth: num(1, '縱深', { min: 0.5, max: 1.6, unit: '×', hint: '前後排開多遠；越深，離開正面時字散得越快' }),
  steel: color('#d6d8da', '鋼球顏色'),
  red: color('#f0240a', '領頭球顏色'),
  stone: color('#656564', '混凝土顏色', { hint: '深色是夜裡的廠房，淺色是白天的展廳' }),
  ahead: num(0.22, '領先', { min: 0, max: 0.6, unit: '秒', hint: '紅球比其他球早多少動作' }),
  swell: num(1, '起伏', { min: 0, max: 1.6, unit: '×' }),
  stretch: num(1, '鋼索彈性', { min: 0.2, max: 2.5, step: 0.05, unit: '×', hint: '低：硬停；高：煞住後多彈幾下' }),
  light: num(0, '日光方向', { min: -1, max: 1, hint: '影子往左或往右拉長' }),
  polish: num(0.7, '地面拋光', { min: 0, max: 1 }),
  focus: num(0.5, '景深', { min: 0, max: 1, hint: '0 = 全部清楚' }),
};
type HangOptions = Values<typeof hangParams>;

function hangScore(_: HangOptions, units: number): Score {
  const go = 1.7, stand = 3.3, face = 3.75, hold = 5.75, end = 8.5, n = Math.max(1, units - 1);
  return {
    tracks: {
      swell: { label: '起伏幅度', count: 1, keys: [{ t: 0, v: 1, e: 'linear' }, { t: 0.7, v: 1, e: curves.swing }, { t: go, v: 1.35 }] },
      hoist: { label: '絞盤', each: 0.75 / n, keys: [{ t: go - 0.2, v: 0, e: [0.4, 0, 0.7, 0.4] }, { t: go, v: -0.07, e: [0.5, 0, 0.12, 1] }, { t: go + 1.05, v: 1 }] },
      trim: { label: '收攏', count: 1, keys: [{ t: stand - 0.15, v: 0, e: [0.6, 0, 0.5, 1] }, { t: face - 0.05, v: 1 }] },
      slide: { label: '滑車', each: 0.7 / n, keys: [{ t: go, v: 0, e: curves.swing }, { t: go + 1.0, v: 1 }] },
      solo: { label: '紅球滑車', count: 1, keys: [{ t: go, v: 0, e: [0.5, 0, 0.25, 1] }, { t: go + 1.75, v: 1 }] },
      orbit: { label: '鏡頭繞行', count: 1, unit: '°', keys: [
        { t: 0, v: -38, e: 'linear' }, { t: go - 0.2, v: -46, e: [0.45, 0.1, 0.5, 0.75] }, { t: stand, v: -25, e: [0.3, 0.3, 0.14, 1] }, { t: face + 0.3, v: 0.35, e: 'linear' }, { t: hold, v: -0.7, e: curves.swing }, { t: end, v: -38 },
      ] },
      dolly: { label: '鏡頭距離', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: go - 0.2, v: 0.04, e: curves.swing }, { t: face, v: 1, e: 'linear' }, { t: hold + 0.5, v: 0.97, e: curves.swing }, { t: end, v: 0 },
      ] },
      sun: { label: '日光', count: 1, keys: [{ t: 0, v: 0.6, e: 'linear' }, { t: stand, v: 0.45, e: [0.6, 0, 0.3, 1] }, { t: face + 0.45, v: 0.72, e: 'linear' }, { t: hold, v: 0.8, e: curves.swing }, { t: end, v: 0.6 }] },
      gate: { label: '開門', count: 1, keys: [{ t: stand + 0.25, v: 0, e: [0.45, 0, 0.5, 1] }, { t: face + 0.35, v: 1.2, e: curves.swing }, { t: face + 0.95, v: 1, e: 'linear' }, { t: hold + 1.35, v: 1, e: curves.swing }, { t: end - 0.4, v: 0 }] },
      drop: { label: '鬆開', each: 0.02, keys: [{ t: hold + 0.06, v: 0, e: 'hold' }, { t: hold + 0.08, v: 1 }] },
      back: { label: '滑車歸位', each: 0.35 / n, keys: [{ t: hold + 0.85, v: 0, e: curves.swing }, { t: hold + 1.6, v: 1 }] },
      rise: { label: '升起', each: 0.6 / n, keys: [{ t: hold + 1.2, v: 0, e: [0.55, 0, 0.2, 1] }, { t: end - 0.75, v: 1 }] },
    },
    marks: [{ t: go, label: '散開' }, { t: stand, label: '收攏' }, { t: face, label: '正面' }, { t: hold + 0.07, label: '鬆開' }, { t: hold + 0.85, label: '接住' }],
    hold,
    end,
  };
}

/** Towards the tall gate behind the visitor's left shoulder. */
const HANG_GATE = [-0.48, 0.52, 0.7065];

interface HangView { eye: number[]; r: number[]; f: number[]; lens: number[]; far: number }

/** Worn concrete: large clouds in the first channel, fine grain in the second. Joins up with itself on all sides. */
function hangGrit(n: number): Uint8Array {
  const out = new Uint8Array(n * n * 4);
  const layer = (cells: number, k: number, x: number, y: number) => {
    const u = (x / n) * cells, v = (y / n) * cells, i = Math.floor(u), j = Math.floor(v), s = smooth(0, 1, u - i), t = smooth(0, 1, v - j);
    const h = (a: number, b: number) => hash(a % cells, b % cells, k);
    return mix(mix(h(i, j), h(i + 1, j), s), mix(h(i, j + 1), h(i + 1, j + 1), s), t);
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const q = (y * n + x) * 4;
    out[q] = 255 * (0.45 * layer(6, 1, x, y) + 0.3 * layer(13, 2, x, y) + 0.17 * layer(31, 3, x, y) + 0.08 * layer(83, 4, x, y));
    out[q + 1] = 255 * (0.4 * layer(23, 5, x, y) + 0.35 * layer(61, 6, x, y) + 0.25 * hash(x, y, 7));
    out[q + 3] = 255;
  }
  return out;
}

function hangMount(host: Host<HangOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const hall = g.program(quadVert, hangHallFrag), bead = g.program(hangBeadVert, hangBeadFrag), wire = g.program(hangWireVert, hangWireFrag), shadow = g.program(hangShadeVert, hangShadeFrag);
  const shade = g.target(8, 8), twin = g.target(8, 8);
  const grit = g.texture({ data: hangGrit(256), width: 256, height: 256, channels: 4 }, { repeat: true, mipmap: true });

  const corners = gl.createBuffer()!, stream = gl.createBuffer()!;
  let vao: WebGLVertexArrayObject | null = null;
  let rig: HangRig | null = null, drive: HangDrive | null = null, sim: Sim<HangHand> | null = null;
  let made = 0, key = '';
  let now: HangPose, before: HangPose, after: HangPose;
  let data = new Float32Array(0), odd = new Float32Array(0);
  let far = new Float32Array(0), order = new Uint16Array(0);
  const bins = new Uint32Array(2049);

  /** Verticals stay vertical: the camera never tips, it shifts its lens. */
  const view = (t: number, step: number): HangView => {
    const s = host.score, v = at(s, 'dolly', t), yaw = (at(s, 'orbit', t) * Math.PI) / 180 + step, { frame, eye } = rig!;
    const tall = frame.tall > frame.wide, D = eye[2];
    const dist = mix(D * (tall ? 0.72 : 0.74), D, v), up = mix(drive!.mean + (tall ? 1.35 : 1.15), eye[1], v), aim = mix(drive!.mean + (tall ? 0.6 : -0.08), frame.foot + frame.tall / 2, v);
    const sy = Math.sin(yaw), cy = Math.cos(yaw), ly = D / (frame.tall / 2);
    return { eye: [sy * dist, up, cy * dist], r: [cy, 0, -sy], f: [-sy, 0, -cy], lens: [(ly * frame.tall) / frame.wide, ly, (-(aim - up) / dist) * ly, HANG_CEILING], far: dist };
  };
  const ray = (x: number, y: number, t: number, step: number): HangRay => {
    const c = view(t, step), a = (x * 2 - 1) / c.lens[0], b = (1 - y * 2 - c.lens[2]) / c.lens[1], d = [c.f[0] + c.r[0] * a, b, c.f[2] + c.r[2] * a], l = Math.hypot(d[0], d[1], d[2]);
    return { eye: c.eye, f: c.f, r: c.r, d: d.map((k) => k / l) };
  };

  function build() {
    const o = host.opts;
    rig = hangRig(host.width, host.height, { text: o.text, font: o.font, count: o.count, depth: o.depth, seed: o.seed });
    made++;
    const n = rig!.count;
    now = hangPose(n); before = hangPose(n); after = hangPose(n);
    data = new Float32Array(n * 12);
    far = new Float32Array(n); order = new Uint16Array(n);
    odd = Float32Array.from({ length: n }, (_, i) => (Math.sin(i * 12.9898 + o.seed) * 43758.5453) % 1).map(Math.abs);
    if (!vao) {
      vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, corners);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      for (const k of [1, 2, 3]) { gl.enableVertexAttribArray(k); gl.vertexAttribDivisor(k, 1); }
      gl.bindVertexArray(null);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, stream);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  }
  function wake() {
    const o = host.opts, s = host.score, k = JSON.stringify([made, o.swell, o.stretch, o.ahead, o.seed, s.hold, s.end, s.tracks]);
    if (k === key) return;
    key = k;
    drive = hangDrive(rig!, s, { swell: o.swell, stretch: o.stretch, ahead: o.ahead, seed: o.seed });
    sim = new Sim<HangHand>({ dt: HANG_DT, every: 40, ...hangHand(rig!, drive, ray, (t) => (leaving ? t : Math.min(t, host.score.hold))) }, host.input);
  }
  let leaving = true;

  /** Draws spheres or wires, those from `first` on. Twelve numbers each, in the order of the last sort. */
  const some = (first: number, n: number) => {
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, stream);
    for (const k of [0, 1, 2]) gl.vertexAttribPointer(k + 1, 4, gl.FLOAT, false, 48, first * 48 + k * 16);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.bindVertexArray(null);
  };
  /** Far to near, so that every edge and every hair lies over what is behind it. */
  function sort(c: HangView) {
    const n = rig!.count, p = now.at;
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i < n; i++) { far[i] = p[i * 3] * c.f[0] + p[i * 3 + 2] * c.f[2]; const d = far[i]; if (d < lo) lo = d; if (d > hi) hi = d; }
    const k = 2047 / (hi - lo || 1);
    bins.fill(0);
    for (let i = 0; i < n; i++) bins[Math.floor((hi - far[i]) * k) + 1]++;
    for (let b = 1; b < bins.length; b++) bins[b] += bins[b - 1];
    for (let i = 0; i < n; i++) order[bins[Math.floor((hi - far[i]) * k)]++] = i;
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!rig || ['*', 'size', 'font', 'text', 'seed', 'count', 'depth'].some((k) => changed.has(k))) build();
      return rig!.columns;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, quality }) {
      const { opts: o, score: s } = host;
      wake();
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold); }
      const hand = sim!.at(clock), open = 0.5 / 24, n = rig!.count, lead = clock - Math.floor(clock / HANG_DT + 1e-6) * HANG_DT;
      drive!.pose(t, now); drive!.pose(Math.max(0, t - open / 2), before); drive!.pose(Math.min(s.end, t + open / 2), after);
      const { u, v } = hand;
      if (hand.awake) for (let j = 0; j < n * 3; j++) now.at[j] += u[j] + v[j] * lead;
      const c = view(t, hand.step + hand.pace * lead), W = g.canvas.width, H = g.canvas.height;
      sort(c);
      const ends = 1 / Math.max(1e-3, Math.min(s.end, t + open / 2) - Math.max(0, t - open / 2)) * open;
      for (let k = 0; k < n; k++) {
        const i = order[k], j = i * 3, q = k * 12;
        data[q] = now.at[j]; data[q + 1] = now.at[j + 1]; data[q + 2] = now.at[j + 2]; data[q + 3] = i ? rig!.r : rig!.lead;
        for (let a = 0; a < 3; a++) data[q + 4 + a] = (after.at[j + a] - before.at[j + a]) * ends + (hand.awake ? v[j + a] * open : 0);
        data[q + 7] = i ? 0 : 1;
        data[q + 8] = now.lean[i] - (hand.awake ? u[j] : 0); data[q + 9] = now.pulse[i]; data[q + 10] = now.hit[i]; data[q + 11] = odd[i];
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, stream);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);

      const sun = [-0.66 - 0.25 * o.light, 0.62, -0.34 + 0.34 * o.light], l = Math.hypot(...sun), toSun = sun.map((k) => k / l);
      const stone = linear(o.stone).slice(0, 3), pale = Math.min(6, (stone[0] + stone[1] + stone[2]) / 0.39);
      const stands = smooth(0.85, 1, at(s, 'dolly', t)) * (1 - smooth(s.hold, s.hold + 0.2, t));
      const gate = at(s, 'gate', t);
      const day = Math.max(0, at(s, 'sun', t)), light = { toSun, power: [4.3 + 1.6 * day, 2.6 * day, 2.4, pale], gate: [...HANG_GATE, gate * mix(1, 0.2, smooth(1.5, 5, pale))], leaf: [mix(-rig!.halfX - 1.6, rig!.halfX + rig!.frame.tall * 0.4 + 1.6, Math.min(1, gate)), Math.min(1, gate)] };
      const drift = 5, ground = [-rig!.halfX - 1, -rig!.halfZ - 1.2, rig!.halfX * 2 + 2 + drift, rig!.halfZ * 2 + 2.4 + drift];
      const size = quality > 0.75 ? 768 : 448;
      g.resize(shade, size, size);
      gl.disable(gl.DEPTH_TEST);
      g.begin(shade, [1, 1, 1, 1]);
      g.blend('over');
      gl.colorMask(true, false, false, true);
      shadow.use({ toSun, ground, grain: ground[3] / size });
      some(0, n);
      if (gate > 0.01) { gl.colorMask(false, true, false, true); shadow.use({ toSun: HANG_GATE }); some(0, n); }
      gl.colorMask(true, true, true, true);

      const reds = linear(o.red).slice(0, 3), steel = linear(o.steel).slice(0, 3);
      const focus = mix((now.at[0] - c.eye[0]) * c.f[0] + (now.at[2] - c.eye[2]) * c.f[2], c.far, clamp(at(s, 'dolly', t)));
      const lensPx = o.focus * 0.055 * H;
      const look = {
        ...light, eye: c.eye, camR: c.r, camF: c.f, lens: c.lens, steel, red: reds, air: stone.map((k) => k * 0.025 * pale), thin: 0.018, title: [rig!.top, stands * mix(1, 0.45, smooth(1.5, 5, pale)), rig!.eye[2]],
        lead: [now.at[0], now.at[1], now.at[2], rig!.lead], crowd: [drive!.mean, 0.85 - 0.6 * at(s, 'dolly', t)],
      };
      const tw = Math.ceil(W * 0.4), th = Math.ceil(H * 0.4);
      g.resize(twin, tw, th);
      g.begin(twin, [0, 0, 0, 0]);
      const horizon = clamp((c.lens[2] * 0.5 + 0.5) * th + 1, 0, th);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, tw, Math.max(1, Math.round(horizon)));
      bead.use({ ...look, haze: (0.0016 + 0.005 * stands) * th, view: [tw, th, -1], focus: [focus, lensPx * 0.4] });
      some(0, n);
      gl.disable(gl.SCISSOR_TEST);

      g.blend('off');
      g.begin(null);
      hall.use({ ...light, eye: c.eye, camR: c.r, camF: c.f, lens: c.lens, view: [W, H, 1], shade, twin, grit, ground, air: look.air, stone, polish: o.polish, thin: look.thin });
      g.draw();
      g.blend('over');
      /* slice by slice from the back, so that wires and spheres cover each other as they should */
      const front = { ...look, haze: 0, view: [W, H, 1], focus: [focus, lensPx] }, slices = 20;
      for (let k = 0; k < slices; k++) {
        const from = Math.floor((n * k) / slices), many = Math.floor((n * (k + 1)) / slices) - from;
        if (!many) continue;
        wire.use(k ? {} : front); some(from, many);
        bead.use(k ? {} : front); some(from, many);
      }
      g.blend('off');
    },
    dispose() {
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(corners);
      gl.deleteBuffer(stream);
      g.dispose();
    },
  };
}

export const hang = define({
  id: 'hang',
  params: hangParams,
  score: hangScore,
  mount: hangMount,
  poster: 0.8,
  ratio: 0.66,
  interactive: 'press',
  settle: 3,
  say: (o) => o.text.replace(/\s+/g, ' ').trim(),
});
