import {
  GL, Sim, at, clamp, color, curves, define, font, linear, mix, noise1, num, pick, quadVert, rgba, text,
  type Host, type Renderer, type Score, type Target, type Tex, type Values,
} from '../../core';
import { GRAIN_COLS, GRAIN_ROWS, grainScratches } from './metal';
import { grainSetting, type GrainSetting } from './setting';
import { GRAIN_DT, GRAIN_STROKES, grainHands, grainLedger, type GrainHand } from './hand';
import { grainFrag, grainStrokeFrag, grainStrokeVert } from './shaders';

/**
 * Grain: one flat aluminium plate. Nothing is printed on it and nothing is cut into it: inside the letters it was
 * turned on a lathe, outside it was brushed straight. The word is only there when the light comes from the right side.
 * On the way out a cutter faces the whole plate from the centre, and there is one grain again.
 */
const params = {
  text: text('NO INK', '文字', { max: 40, multiline: true, hint: '可換行；直幅會自動疊成幾行' }),
  font: font('900 "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  hand: pick('brush', '拖曳時', { brush: '刷金屬', lamp: '移動燈' }, { hint: '刷金屬：紋路順著筆畫走；移動燈：反光跟著手走' }),
  depth: num(0.5, '刮痕深度', { min: 0.05, max: 1, hint: '淺：接近緞面；深：每一條都看得見' }),
  scale: num(1, '刮痕粗細', { min: 0.5, max: 2.5, step: 0.05, unit: '×' }),
  spread: num(0.5, '反光寬度', { min: 0.15, max: 1, hint: '垂直紋路方向散開多遠；越小，明暗切換越快' }),
  wave: num(0.4, '板面起伏', { min: 0, max: 1.5, hint: '0 = 研磨平台般的平面，1 = 薄鋁板' }),
  box: num(1, '柔光箱大小', { min: 0.4, max: 1.8, step: 0.05, unit: '×' }),
  exposure: num(1, '曝光', { min: 0.4, max: 2, step: 0.05, unit: '×' }),
  feed: num(0.2, '每圈進刀', { min: 0.1, max: 0.32, hint: '退場時銑刀每轉一圈往外走多遠；越小，圈數越多' }),
  metal: color('#e9ebec', '金屬顏色', { hint: '鋁、黃銅、鈦都只差在這個顏色' }),
  tool: color('#f0240a', '刀具顏色'),
  ground: color('#0a0a0a', '桌面顏色', { clear: true, hint: '選透明時只留鋁板和影子' }),
};

function score(): Score {
  const wide = 1.62, cutIn = 1.76, flip = 3.12, hold = 5.65;
  const touch = hold + 0.42, off = hold + 1.36, end = hold + 1.85;
  return {
    tracks: {
      zoom: { label: '推近', count: 1, keys: [
        { t: 0, v: 1, e: 'linear' }, { t: 1.06, v: 0.94, e: [0.72, 0, 0.16, 1] }, { t: wide, v: -0.025, e: curves.swing }, { t: cutIn + 0.1, v: 0, e: 'linear' },
        { t: hold, v: 0.014, e: 'linear' }, { t: off - 0.34, v: 0, e: [0.8, 0, 0.34, 1] }, { t: end, v: 1 },
      ] },
      travel: { label: '鏡頭位移', count: 1, keys: [
        { t: 0, v: 0, e: [0.45, 0.02, 0.62, 0.8] }, { t: 1.06, v: 0.42, e: [0.4, 0.35, 0.3, 1] }, { t: wide, v: 1, e: 'hold' },
        { t: touch + 0.42, v: 1, e: [0.6, 0, 0.2, 1] }, { t: off + 0.28, v: 0, e: 'hold' },
      ] },
      tilt: { label: '鏡頭俯角', count: 1, unit: '°', keys: [
        { t: 0, v: 34, e: 'linear' }, { t: 1.06, v: 30, e: curves.swing }, { t: wide + 0.1, v: 15, e: 'linear' }, { t: hold, v: 12, e: 'linear' }, { t: touch + 0.42, v: 12, e: curves.swing }, { t: end, v: 34 },
      ] },
      around: { label: '主燈方位', count: 1, unit: '°', keys: [
        { t: 0, v: -34, e: 'linear' }, { t: 0.3, v: -4, e: [0.4, 0.15, 0.5, 0.95] }, { t: 0.86, v: 70, e: 'linear' }, { t: 1.06, v: 78, e: curves.swing }, { t: wide, v: 90, e: 'linear' }, { t: flip, v: 87, e: [0.5, 0, 0.3, 1] },
        { t: flip + 0.44, v: -13, e: curves.swing }, { t: flip + 0.86, v: 5, e: 'linear' }, { t: hold, v: -7, e: 'linear' }, { t: off, v: -7, e: [0.5, 0, 0.8, 0.8] }, { t: end, v: -34 },
      ] },
      reach: { label: '主燈距離', count: 1, keys: [
        { t: 0, v: 1.45, e: 'linear' }, { t: 1.02, v: 1.4, e: curves.swing }, { t: wide, v: 0.04, e: 'linear' }, { t: cutIn, v: 0, e: [0.4, 0, 0.6, 1] },
        { t: cutIn + 0.16, v: -0.2, e: [0.56, 0, 0.3, 1] }, { t: cutIn + 0.62, v: 2.24, e: curves.swing }, { t: cutIn + 1.0, v: 2, e: 'linear' },
        { t: flip, v: 1.94, e: curves.swing }, { t: flip + 0.5, v: 2, e: curves.swing }, { t: flip + 0.9, v: 2.08, e: 'linear' }, { t: hold, v: 2.17, e: 'linear' }, { t: end, v: 1.45 },
      ] },
      bar: { label: '燈管掃過', count: 1, keys: [{ t: 1.16, v: -1.3, e: [0.3, 0.1, 0.62, 0.86] }, { t: cutIn + 0.3, v: 1.15 }] },
      cutter: { label: '銑刀', count: 1, keys: [
        { t: hold - 0.02, v: -1, e: [0.2, 0.6, 0.3, 1] }, { t: touch - 0.08, v: 0, e: 'hold' }, { t: touch, v: 0, e: [0.42, 0.06, 0.72, 0.8] }, { t: off, v: 1 },
      ] },
    },
    marks: [{ t: cutIn + 0.16, label: '甩燈' }, { t: flip, label: '反相' }, { t: touch, label: '下刀' }, { t: off, label: '同一塊金屬' }],
    hold,
    end,
  };
}

const TILE = 0.17;          // tangent of half the angle seen along the longer side: about 100 mm
const MACRO = Math.log(12.5);
const SHUTTER = 1 / 72;    // a crisp third of a frame at 24 a second
const HIGH = 2.3;           // how far up the lamps hang

interface Camera { eye: number[]; axes: Float32Array; dist: number; gaze: [number, number]; tilt: number }
const blank = (): Camera => ({ eye: [0, 0, 1], axes: new Float32Array(9), dist: 1, gaze: [0, 0], tilt: 0 });

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const metal = g.program(quadVert, grainFrag);
  const pad = g.program(grainStrokeVert, grainStrokeFrag);

  let scratches: Tex | null = null;
  let letters: Tex | null = null;
  let set: GrainSetting = grainSetting('', 'sans-serif', [1, 0.5], 0.4);
  const lens = [TILE, TILE];
  let far = 6;

  const ledger = grainLedger();
  let laid: Target | null = null;
  let drawn = 0;              // strokes already in the texture
  let last = 0;               // the clock of the last frame
  const segs = new Float32Array(GRAIN_STROKES * 4), infos = new Float32Array(GRAIN_STROKES * 3);
  const capsule = g.mesh({
    corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) }, seg: { size: 4, data: segs, instanced: true }, info: { size: 3, data: infos, instanced: true },
  }, ['corner', 'seg', 'info'], new Uint16Array([0, 1, 2, 2, 1, 3]));

  const upload = (data: Float32Array | Uint8Array, width: number, height: number, channels: 1 | 2, old: Tex | null, repeat: boolean) => {
    if (old) gl.deleteTexture(old.tex);
    return g.texture({ data, width, height, channels }, repeat ? { repeat: true, mipmap: true } : {});
  };

  /** The plate takes the shape of the stage and leaves an even strip of table around it. */
  function arrange() {
    const o = host.opts;
    const A = clamp(host.width / host.height, 0.3, 3.6);
    lens[0] = A >= 1 ? TILE : TILE * A;
    lens[1] = A >= 1 ? TILE / A : TILE;
    const strip = 0.085 * Math.min(A, 1);
    const shape = (A - strip) / (1 - strip) / Math.cos(0.22);
    const half: [number, number] = [Math.sqrt(0.5 * shape), Math.sqrt(0.5 / shape)];
    far = (half[0] / (1 - strip / A) / lens[0]) * 1.03;
    set = grainSetting(o.text, o.font, half, 0.37);
    letters = upload(set.data, set.cols, set.rows, 1, letters, false);
    drawn = -1;
  }

  /* ---- everything below is a function of time ---- */
  function camera(t: number, out: Camera): Camera {
    const s = host.score;
    const zoom = at(s, 'zoom', t), go = at(s, 'travel', t);
    const near = clamp(zoom);
    out.dist = far * Math.exp(-MACRO * zoom);
    const [hx, hy, hr] = set.hub;
    // It starts a little off the centre of the turning, and the plate is never dead centre either.
    const ax = Math.cos(set.grain), ay = Math.sin(set.grain);
    const from = [hx - ax * hr * 0.16 - ay * hr * 0.1, hy - ay * hr * 0.16 + ax * hr * 0.1];
    out.gaze[0] = mix(from[0], 0, go) + near * 0.0016 * noise1(t * 1.7, 3);
    out.gaze[1] = mix(from[1], 0, go) + near * 0.0016 * noise1(t * 1.7, 4);
    const tilt = (at(s, 'tilt', t) * Math.PI) / 180;
    const yaw = 0.1 * noise1(t * 0.23, 5) + near * 0.42;
    const roll = near * -0.3;
    out.tilt = tilt;
    const st = Math.sin(tilt), ct = Math.cos(tilt);
    const e = [Math.sin(yaw) * st, -Math.cos(yaw) * st, ct];
    const f = [-e[0], -e[1], -e[2]];
    const up = [Math.sin(roll), Math.cos(roll), 0];
    let r = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]];
    const l = Math.hypot(r[0], r[1], r[2]);
    r = r.map((v) => v / l);
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    out.eye[0] = out.gaze[0] + e[0] * out.dist;
    out.eye[1] = out.gaze[1] + e[1] * out.dist;
    out.eye[2] = e[2] * out.dist;
    out.axes.set([...r, ...u, ...f]);
    return out;
  }
  /** Lamp from the point where the camera would see it mirrored. */
  function lampAt(t: number): [number, number] {
    const a = set.grain + (at(host.score, 'around', t) * Math.PI) / 180, d = at(host.score, 'reach', t);
    return [Math.cos(a) * d, Math.sin(a) * d];
  }
  const lookout = blank();
  function place(x: number, y: number, t: number): [number, number] {
    const c = camera(t, lookout), m = c.axes;
    const a = (x * 2 - 1) * lens[0], b = (1 - y * 2) * lens[1];
    const d = [0, 1, 2].map((i) => m[i] * a + m[3 + i] * b + m[6 + i]);
    const k = -c.eye[2] / Math.min(d[2], -0.02);
    return [c.eye[0] + d[0] * k, c.eye[1] + d[1] * k];
  }

  const during = (t: number) => Math.min(t, host.score.hold);
  const padSize = () => 0.17 * Math.min(set.half[0], set.half[1]);
  const sim = new Sim<GrainHand>(grainHands({
    script: (t) => lampAt(during(t)),
    lamp: (x, y) => [(x - 0.5) * 4.6 * Math.max(1, lens[0] / lens[1] * 0.6), (0.5 - y) * 4.6 * Math.max(1, lens[1] / lens[0] * 0.6)],
    place: (x, y, t) => place(x, y, during(t)),
    brush: () => host.opts.hand === 'brush',
  }, ledger), host.input);

  /** Lay the strokes made since the last frame into the direction map. */
  function polish(n: number) {
    if (!laid) laid = g.target(8, 8, { float: true });
    const long = 640;
    const [a, b] = set.half;
    g.resize(laid, Math.round(a > b ? long : (long * a) / b), Math.round(a > b ? (long * b) / a : long));
    if (drawn < 0 || drawn > n) { g.begin(laid); drawn = 0; }
    if (n === drawn) return;
    const k = n - drawn;
    for (let i = 0; i < k; i++) {
      const j = (drawn + i) * 5;
      segs.set(ledger.subarray(j, j + 4), i * 4);
      const joined = j > 0 && ledger[j - 1] === ledger[j + 4] ? j - 5 : j;
      const dx = ledger[joined + 2] - ledger[joined], dy = ledger[joined + 3] - ledger[joined + 1], l = Math.hypot(dx, dy) || 1;
      infos[i * 3] = ledger[j + 4];
      infos[i * 3 + 1] = dx / l;
      infos[i * 3 + 2] = dy / l;
    }
    capsule.update('seg', segs.subarray(0, k * 4));
    capsule.update('info', infos.subarray(0, k * 3));
    g.begin(laid, null);
    g.blend('over');
    pad.use({ plate: set.half, pad: padSize(), soft: padSize() * 0.16 });
    g.draw(capsule, undefined, k);
    g.blend('off');
    drawn = n;
  }

  const now = blank(), then = blank();
  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!scratches || changed.has('seed')) scratches = upload(grainScratches(o.seed), GRAIN_COLS, GRAIN_ROWS, 2, scratches, true);
      if (!letters || ['*', 'size', 'font', 'text'].some((k) => changed.has(k))) arrange();
      sim.forget(0);
      drawn = -1;
      return Math.max(1, set.count);
    },
    onInput(t) {
      sim.forget(t);
      if (t < last - 1e-3) drawn = -1;
    },
    draw({ t, clock }) {
      const { opts: o, score: s } = host;
      last = clock;
      const W = g.canvas.width;
      const leaving = t === clock && t > s.hold;
      const cap = leaving ? s.end : s.hold;
      const open = SHUTTER;
      const cam = camera(t, now);
      camera(Math.min(t + open / 2, cap), then);

      /* lamp */
      const touched = !leaving && host.input.touches.length > 0;
      const hand = touched ? sim.at(clock) : null;
      let L = lampAt(t);
      let V = lampAt(Math.min(t + open / 2, cap));
      V = [(V[0] - L[0]) * 2, (V[1] - L[1]) * 2];
      if (hand?.taken) {
        const lead = clock - Math.floor(clock / GRAIN_DT + 1e-6) * GRAIN_DT;
        L = [hand.x + hand.vx * lead, hand.y + hand.vy * lead];
        V = [hand.vx * open, hand.vy * open];
      }
      // Where the camera's own line of sight goes after the plate: the lamp is counted from there.
      const e = cam.eye, gaze = cam.gaze;
      const mirror = [gaze[0] - ((e[0] - gaze[0]) / e[2]) * HIGH, gaze[1] - ((e[1] - gaze[1]) / e[2]) * HIGH];
      const reach = Math.hypot(L[0], L[1]);
      const home = set.grain;
      // The box turns to face the plate; straight overhead there is no such thing as facing, so it eases into square.
      const axis = reach > 1e-3 ? Math.atan2(L[1], L[0]) : home;
      const X = [Math.cos(axis), Math.sin(axis)];
      const size = o.box;
      // A long box: broadside when it lights the letters, end on when it lights the plate around them.
      const facing = clamp((reach - 0.24) / 1.12);
      const halfLamp = [mix(10, 0.6, facing) * size, mix(10, 1.6 + 0.32 * Math.cos(axis - home) ** 2, facing) * size];

      /* cutter */
      const v = at(s, 'cutter', t), ahead = at(s, 'cutter', Math.min(t + open / 2, cap));
      const R0 = set.hub[2];
      const away = set.grain ? -Math.PI / 2 : 0;
      const outer = Math.hypot(Math.abs(set.hub[0]) + set.half[0], Math.abs(set.hub[1]) + set.half[1]) + o.feed;
      const turns = (q: number) => Math.max(0, q) * ((outer - R0) / o.feed);
      const radius = v >= 0 ? R0 + turns(v) * o.feed : R0 + -v * (outer * 0.9);
      const a = o.feed * 0.56;
      const turned = turns(v) * Math.PI * 2;
      const arc = Math.min(5.6, Math.max(0, (turns(ahead) - turns(v)) * Math.PI * 4));
      let tool = [radius, away + turned, a, arc];
      let body = [0.13, v < 0 ? 0.16 * Math.min(1, -v * 2.4) : 0, leaving && v > -1 && v < 1 ? 1 : 0];

      const brushing = o.hand === 'brush' && !!hand?.taken;
      if (brushing) {
        polish(hand!.strokes);
        const x = hand!.px - set.hub[0], y = hand!.py - set.hub[1];
        tool = [Math.hypot(x, y), Math.atan2(y, x), padSize(), 0];
        body = [0.09, hand!.up * 0.3, 1 - clamp(hand!.up * 1.25 - 0.25)];
      }

      const zoom = clamp(at(s, 'zoom', t));
      const wave = o.wave * 0.02;
      const rest = 0.34 * o.spread;
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      g.begin(null);
      metal.use({
        eye: cam.eye, eyeB: then.eye, axes: cam.axes, axesB: then.axes, lens,
        focus: [cam.dist, 0.016 * zoom * zoom, (2 * lens[0] * cam.dist) / W, o.exposure],
        plate: set.half, thick: 0.045, hub: set.hub, turn: set.turn, dir: [Math.cos(set.grain), Math.sin(set.grain)],
        letters: letters!, field: set.field, scratches: scratches!,
        cut: [0.46 * o.depth, o.scale, rest, 0.02],
        wave: [wave, o.seed * 1.7, o.seed * 2.9 + 1, o.seed * 4.1 + 2],
        lamp: [mirror[0] + L[0], mirror[1] + L[1], halfLamp[0], halfLamp[1]],
        lampB: [X[0], X[1], Math.abs(V[0] * X[0] + V[1] * X[1]) * 0.3, Math.abs(V[1] * X[0] - V[0] * X[1]) * 0.3],
        strip: [mirror[0] - 1.6, mirror[1] - 2.6, 2.2, 1.1], power: [9.6 * mix(0.18, 1, facing * facing), 0.07, 0.003, 1 - facing], high: HIGH,
        bar: [mirror[0] + at(s, 'bar', t) * set.half[0], mirror[1], 0.42 * set.half[0]],
        metal: linear(o.metal).slice(0, 3), base: linear(o.ground).slice(0, 3), tint: linear(o.tool).slice(0, 3), solid: rgba(o.ground)[3] < 0.5 ? 0 : 1,
        tool, pass: [leaving && v > 0 ? turned + 1e-3 : 0, R0, o.feed, away], body,
        strokes: laid ?? scratches!, brushed: brushing ? 1 : 0,
      });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

export const grain = define({
  id: 'grain',
  params,
  score,
  mount,
  poster: 0.98,
  ratio: 0.4545,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3.4,
  say: (o) => o.text,
});
