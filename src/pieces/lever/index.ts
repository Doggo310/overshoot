import {
  GL, Sim, at, clamp, color, control, controlParams, define, flag, font, linear, mix, num, text,
  type Host, type Renderer, type Tex, type Values,
} from '../../core';
import { leverScore } from './score';
import { LEVER_DT, leverAdvance, leverClone, leverRest, type LeverSetup, type LeverState } from './mech';
import { LEVER_FAR, LEVER_HALO, LEVER_NUT, LEVER_TILT, leverPlan, leverSheet, type LeverPlan } from './plan';
import { LeverTiles } from './tiles';

/**
 * Lever: a toggle switch. An over-centre spring holds it to one side; push it past the middle and it runs away from
 * your finger. What it switches is the lamp above it: ON is printed in ink and needs light, OFF is milled into bare
 * metal and shows in the dark.
 */
const leverParams = {
  ...controlParams,
  value: flag(true, '開關', { hint: '開或關；影片會從相反的一邊開始' }),
  on: text('ON', '開的字', { max: 24, hint: '印在開的那一側；留空就不印' }),
  off: text('OFF', '關的字', { max: 24 }),
  label: text('', '名稱', { max: 24, hint: '寬版的左邊會印出來，螢幕閱讀器也會唸' }),
  font: font('800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  plate: color('#f4f4f2', '面板顏色'),
  steel: color('#d9dadb', '撥桿顏色'),
  mark: color('#f0240a', '桿頭顏色'),
  size: num(1, '撥桿粗細', { min: 0.75, max: 1.35, unit: '×' }),
  throw: num(25, '扳動角度', { min: 14, max: 34, step: 1, unit: '°', hint: '從正中間到停住的角度' }),
  force: num(1, '彈簧力道', { min: 0.45, max: 1.8, unit: '×', hint: '低：慢慢倒過去；高：清脆' }),
};
type LeverOptions = Values<typeof leverParams>;

type LeverVec = [number, number, number];
const LEVER_RAD = Math.PI / 180;
/** Half the height of the picture at distance 1: 80 mm on full frame. Air above and below, as a part of half the picture. */
const LEVER_LENS = 0.15, LEVER_AIR = 0.2;
const leverDot = (a: LeverVec, b: LeverVec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const leverUnit = (a: LeverVec): LeverVec => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const leverCross = (a: LeverVec, b: LeverVec): LeverVec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function leverMount(host: Host<LeverOptions>): Renderer {
  const g = new GL(host.canvas()), { gl } = g;
  const tiles = new LeverTiles(g);
  let plan: LeverPlan, sheet: Tex | null = null, sim: Sim<LeverState> | null = null, key = '', leaving = true, unit = 1;
  const turns = [0, 0, 0, 0, 0];
  const setup: LeverSetup = { on: true, force: 1, stage: [1, 1], travel: 100, hand: null };

  function lay(print: boolean) {
    const o = host.opts;
    plan = leverPlan({ width: host.width, height: host.height, live: host.live, on: o.on, off: o.off, label: o.label, size: o.size, throw_: o.throw });
    if (!host.live) frameIt();
    unit = host.width / (plan.frame[0] * 2);
    if (!print) return;
    if (sheet) gl.deleteTexture(sheet.tex);
    sheet = g.texture({ ...leverSheet(plan, o.font, unit * Math.min(2, window.devicePixelRatio || 1) * 1.15), channels: 4 });
  }
  /** The film's camera for a turn of the orbit track. */
  function shoot(turn: number, near: number, close = 0) {
    const e = plan.rise * LEVER_RAD, z = turn * LEVER_RAD, [fw, fh] = plan.frame, k = Math.abs(close), a = host.opts.throw * LEVER_RAD, zoom = near * (1 + 1.35 * k), far = fh / zoom / LEVER_LENS;
    /* from the middle of everything to the upper half of the lever, leaning to the side that `close` says */
    const ax = mix(plan.aim[0], Math.sin(a) * 0.45 * Math.sign(close), k), ay = mix(plan.aim[1], 0, k), az = mix(0, Math.max(0.15 + Math.cos(a) * 0.72, (fh / near / 2.35 - 0.1) / Math.cos(e)), k);
    const F = leverUnit([-Math.sin(z) * Math.cos(e), Math.cos(z) * Math.cos(e), -Math.sin(e)]), r: LeverVec = [Math.cos(z), Math.sin(z), 0], u = leverCross(r, F), wide = (LEVER_LENS * fw) / fh;
    return { eye: [ax - F[0] * far, ay - F[1] * far, az - F[2] * far] as LeverVec, F, zoom, R: [r[0] * wide, r[1] * wide, 0] as LeverVec, U: [u[0] * LEVER_LENS, u[1] * LEVER_LENS, u[2] * LEVER_LENS] as LeverVec };
  }
  /** Step back until lever and words fit at both ends of the camera's way, and put them in the middle. */
  function frameIt() {
    const o = host.opts, a = o.throw * LEVER_RAD, r = 0.11 * o.size, spots: LeverVec[] = [];
    for (const k of [-1, 1]) spots.push([Math.sin(a) * k + r * k, 0, 0.15 + Math.cos(a) + r], [0, 0, 1.15 + r], [LEVER_NUT * o.size * k, -LEVER_NUT * o.size, 0]);
    for (const w of plan.words) if (w.text.trim()) for (const k of [-1, 1]) for (const j of [-1, 1]) spots.push([w.x + w.w * k, w.y + w.h * j, 0]);
    const keys = host.score.tracks.orbit.keys.map((k) => k.v), turns = [Math.min(...keys), Math.max(...keys)], aspect = host.width / host.height;
    for (let n = 0; n < 8; n++) {
      let x = 0, y0 = 9, y1 = -9;
      for (const turn of turns) {
        const c = shoot(turn, 1);
        for (const p of spots) {
          const q: LeverVec = [p[0] - c.eye[0], p[1] - c.eye[1], p[2] - c.eye[2]], z = leverDot(q, c.F);
          x = Math.max(x, Math.abs(leverDot(q, c.R)) / leverDot(c.R, c.R) / z);
          const y = leverDot(q, c.U) / leverDot(c.U, c.U) / z;
          y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
      }
      const room = 1 - LEVER_AIR * Math.max(1, 1 / aspect) * 0.5, more = Math.max(x / 0.925, (y1 - y0) / 2 / room);
      plan.aim[1] += ((y0 + y1) / 2 * plan.frame[1]) / Math.sin(plan.rise * LEVER_RAD);
      plan.frame[1] *= more; plan.frame[0] = plan.frame[1] * aspect;
    }
    plan.plate[2] = plan.frame[0] * 1.7;
  }
  function wake() {
    const o = host.opts, s = host.score, k = JSON.stringify([host.live, o.value, o.force, o.throw, host.width, host.height, s.hold, s.end, s.tracks]);
    if (sim && k === key) return;
    key = k;
    const side = o.value ? 1 : -1;
    Object.assign(setup, {
      on: host.live ? o.value : !o.value, force: o.force, stage: [host.width, host.height], travel: Math.max(30, 2 * Math.sin((o.throw * Math.PI) / 180) * unit),
      hand: host.live ? null : (t: number): [number, number] => { const q = leaving ? t : Math.min(t, s.hold); return [at(s, 'hand', q) * side, at(s, 'grip', q)]; },
    });
    sim = new Sim<LeverState>({ dt: LEVER_DT, every: 72, init: () => leverRest(setup.on), clone: leverClone, advance: (q, t, input) => leverAdvance(q, t, input, setup) }, host.input);
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, `${o.on}${o.off}${o.label}`);
      if (!plan! || ['*', 'size', 'font', 'on', 'off', 'label', 'throw', 'live'].some((k) => changed.has(k))) lay(true);
      if (changed.has('*') || changed.has('value') || changed.has('live')) key = '';
      wake();
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    value: (t) => (sim ? sim.at(t).on : host.opts.value),
    grab: () => !host.opts.disabled,
    draw({ t, clock, still, quality }) {
      const o = host.opts, score = host.score, p = plan!, live = host.live;
      wake();
      // Past the hold either the way out is played or a visitor's take goes on: two different futures.
      if (!live && clock > score.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(score.hold); }
      const full = o.throw * LEVER_RAD;
      const angle = (at: number) => { const q = sim!.at(at), lead = at - Math.floor(at / LEVER_DT + 1e-6) * LEVER_DT; return clamp(q.x + q.v * lead, -1, 1) * full + q.ring * 0.4; };
      /* The shutter is open for the sixtieth of a second before this moment: where the lever was at its quarters. */
      for (let i = 0; i < 5; i++) turns[i] = angle(Math.max(0, clock - (4 - i) * LEVER_DT * 3));
      const s = sim!.at(clock), least = Math.min(...turns), most = Math.max(...turns);

      /* ---- camera: a shift lens square on the plate in a product, a long lens from the front in the film ---- */
      let eye: LeverVec, F: LeverVec, R: LeverVec, U: LeverVec, px: number;
      const [fw, fh] = p.frame, H = g.canvas.height;
      if (live) {
        const far = LEVER_FAR, [ax, ay] = p.aim;
        eye = [ax, ay - far * LEVER_TILT, far];
        F = [0, far * LEVER_TILT, -far]; R = [fw, 0, 0]; U = [0, fh, 0];
        px = (fh * 2) / H;
      } else {
        const c = shoot(at(score, 'orbit', t), at(score, 'camera', t), at(score, 'close', t) * (o.value ? 1 : -1));
        ({ eye, F, R, U } = c);
        px = (fh * 2) / c.zoom / H;
      }
      /* The plate gives under the blow: seen from it, the camera nods. */
      const c = Math.cos(s.flex), n = Math.sin(s.flex), nod = (a: LeverVec): LeverVec => [a[0] * c - a[2] * n, a[1], a[0] * n + a[2] * c];
      if (!live) { eye = nod(eye); F = nod(F); R = nod(R); U = nod(U); }

      const flash = live ? 0.28 : 1.15, day = s.light * (1 + flash * Math.max(0, s.light - s.used)), dusk = (1 - s.light) * (0.12 + 0.88 * (1 - s.used) ** 1.5);
      const off = o.disabled ? 1 : 0, sway = live ? 0 : s.sway;
      const lamp: LeverVec = live ? [1.35, -1.3, 2.8] : [1.35 + sway * 2.2, -1.45 + sway * 0.5, 2.6];
      const paint = linear(o.plate).slice(0, 3), dark = paint[0] * 0.3 + paint[1] * 0.6 + paint[2] * 0.1 < 0.25;
      const moving = most - least > 0.004, shots = moving ? (still ? 8 : quality > 0.5 ? 5 : 3) : 1, looks = still || quality > 0.8 ? 4 : 2;
      /* where the shadow can be: from the foot to the tip, for the first and the last moment of the exposure */
      const drop = (a: number, k: number): [number, number] => { const z = 0.15 * o.size + Math.cos(a) * k, x = Math.sin(a) * k, q = z / (lamp[2] - z); return [x + (x - lamp[0]) * q, -lamp[1] * q]; };
      const middle = (least + most) / 2, from = drop(middle, 0), to = drop(middle, 1), wander = moving ? Math.max(...[least, most].map((k) => { const e = drop(k, 1); return Math.hypot(e[0] - to[0], e[1] - to[1]); })) : 0;
      const aspect = host.width / host.height, RR = leverDot(R, R), UU = leverDot(U, U), FF = leverDot(F, F);
      /* into the picture; R, U are square on each other and, in the film, on F too */
      const seen = (q: LeverVec): [number, number] => { const w: LeverVec = [q[0] - eye[0], q[1] - eye[1], q[2] - eye[2]], z = live ? w[2] / F[2] : leverDot(w, F) / FF; return [((leverDot(w, R) / z - leverDot(F, R)) / RR + 1) / 2 * aspect, ((leverDot(w, U) / z - leverDot(F, U)) / UU + 1) / 2]; };
      const foot = seen([0, 0, 0.15 * o.size]), wide = 1 / (px * H), body = (a: number) => ({ a: foot, b: seen([Math.sin(a), 0, 0.15 * o.size + Math.cos(a)]), r: 0.14 * o.size * wide });
      const bodies = moving ? [0, 0.25, 0.5, 0.75, 1].map((k) => body(mix(least, most, k))) : [body(middle)];
      /* light in the ring: the colour of the tip, unless that would drown in the plate */
      const grey = (c: number[]) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722 + 0.05, tip = linear(o.mark).slice(0, 3), night = 0.055, pit = mix(night, grey(paint), day), far = Math.max(grey(tip) / pit, pit / grey(tip));
      const lit = far > 2.6 ? tip : linear(pit > 0.2 ? '#0a0a0a' : '#f4f4f2').slice(0, 3);
      g.begin(null);
      tiles.draw(aspect, {
        onPlate: (u, v) => { const x = u * 2 - 1, y = v * 2 - 1, d = [0, 1, 2].map((i) => F[i] + R[i] * x + U[i] * y), k = -eye[2] / d[2]; return [eye[0] + d[0] * k, eye[1] + d[1] * k]; },
        edge: (x, y) => { const qx = Math.abs(x - p.plate[0]) - p.plate[2] + p.round, qy = Math.abs(y - p.plate[1]) - p.plate[3] + p.round; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - p.round; },
        hem: live ? 7 / unit : 0.03,
        bodies,
        nut: { a: seen([0, 0, 0.03 * o.size]), b: seen([0, 0, 0.17 * o.size]), r: 0.205 * o.size * wide },
        shades: [{ a: from, b: to, r: 0.25 * o.size + wander }, { a: [0, 0], b: [0, 0], r: 0.36 * o.size }],
        words: p.words,
      }, {
        shadeFrom: from, shadeTo: to, reach: 0.25 * o.size + wander,
        eye, camF: F, camR: R, camU: U, px, pixel: [2 / g.canvas.width, 2 / H], plate: p.plate, slab: [p.round, p.thick], bare: live ? 1 : 0, hem: [live ? 1.4 / unit : 0.02, 1 / unit], size: o.size,
        turnA: turns.slice(0, 4), turnB: turns.slice(1), lean: [least, most, 0.098 * o.size, 0.042 * o.size], lamp, day, dusk, off,
        sheet: sheet!, page: [p.sheet[0], p.sheet[1], 1 / p.sheet[2], 1 / p.sheet[3]],
        paint, ink: linear(dark ? '#f4f4f2' : '#0a0a0a').slice(0, 3), ground: linear('#f4f4f2').slice(0, 3), steel: linear(o.steel).slice(0, 3), mark: linear(o.disabled ? '#6b6b6a' : o.mark).slice(0, 3),
        ring: 0.05, beam: [...lit, host.focused ? 1 : 0], halo: [LEVER_HALO * o.size, Math.max(0.03 * o.size, live ? 1.5 / unit : 0)], shots, looks,
      });
    },
    dispose: () => { if (sheet) gl.deleteTexture(sheet.tex); g.dispose(); },
  };
}

export const lever = define({
  id: 'lever',
  params: leverParams,
  score: leverScore,
  mount: leverMount,
  poster: 0.72,
  ratio: 0.6,
  interactive: 'press',
  touch: 'pan-y',
  settle: 1.6,
  control: control<LeverOptions>({
    kind: 'switch',
    label: (o) => o.label.trim() || '開關',
  }),
  say: (o) => `${o.label.trim() || '開關'}：${(o.value ? o.on : o.off).trim() || (o.value ? '開' : '關')}`,
});
