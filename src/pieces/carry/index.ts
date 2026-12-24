import {
  GL, Shutter, Sim, at, clamp, color, define, flag, font, hash, linear, mix, num, quadVert, rgba, smooth, text,
  type CommonOptions, type Host, type InputTrack, type Renderer, type Score, type Target, type Tex, type Values,
} from '../../core';
import { CARRY_BOKEH, CARRY_DISCS, CARRY_MAX, carryFrag, carryLens } from './shader';
import { dotWidth, engrave, inkWidth, leads, printNumerals, type Engraving, type NumeralTable } from './numerals';
import { carriedOn, countScore, gearTrain, homeDigit, inputCurve, readCount, type Count, type CountOptions } from './motion';

/**
 * Carry: a mechanical counter, seen from very close. Only the lowest drum is driven; every other drum
 * moves when the one below it goes from 9 to 0 and drags it along through a pinion.
 *
 * Holds 12 digits before the point and 13 in all; larger numbers stop at the limit with a warning.
 * On an upright stage the axle stands up and the number reads from top to bottom.
 * New number later: `piece.set({ to: 2500 }); piece.replay();` rolls on from the number showing.
 */
const params = {
  from: num(0, '起始值', { min: -999999999999, max: 999999999999, step: 1, hint: '任一端是負數時，最高位前多一輪正負號' }),
  to: num(10000, '目標值', { min: -999999999999, max: 999999999999, step: 1, hint: '小於起始值時倒著數，最多 12 位整數' }),
  decimals: num(0, '小數位', { min: 0, max: 3, step: 1, unit: '位', hint: '整數加小數最多 13 輪' }),
  digits: num(5, '最少位數', { min: 1, max: 12, step: 1, unit: '位', hint: '不足的位數補 0' }),
  group: flag(true, '千分位', { hint: '逗號刻在字輪之間不轉的薄片上' }),
  unit: text('', '單位', { max: 8, hint: '刻在不轉的一片上；$、€、+ 這類符號排在數字前' }),
  font: font('750 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  drum: color('#0a0a0a', '字輪顏色', { hint: '數字自動取黑或白' }),
  accent: color('#f0240a', '主動輪顏色', { hint: '唯一被驅動的那一輪' }),
  ground: color('#0a0a0a', '背景', { clear: true, hint: '背景越亮，攝影棚越亮' }),
  angle: num(13, '機位角度', { min: -40, max: 40, step: 1, unit: '°', hint: '停下時從哪一側看；0 = 正面' }),
  crop: num(0.85, '裁切', { min: 0.6, max: 1.6, step: 0.05, unit: '×', hint: '1 = 數字撐滿，主動輪裁出畫面一些；0.85 以下每一輪都完整' }),
  detent: num(0.8, '頓點', { min: 0, max: 1, hint: '慢速時每一格卡住與回彈的力道' }),
  resume: flag(true, '接著數', { hidden: true, hint: '停下後只換目標值，就從目前的數字接著數；關閉、循環或含退場時一律從起始值開始' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '字輪拖影的長度，0 = 關閉' }),
};
type Options = Values<typeof params> & CommonOptions & CountOptions;

const RAD = Math.PI / 180;
/** Focal length for a picture 2 high: a short telephoto. */
const FOV = 6;
/** Diameter of the lens opening in drum radii. */
const LENS = 0.26;

interface Works {
  /** Turn of the lowest drum by hand, in steps, and its speed. */
  hand: number; spin: number; held: boolean; grabAt: number; grab: number; grip: number;
  /** Moment at which a hand took over from the score. */
  taken: number;
  /** Where the gears had every drum a step ago; the springy part on top of that, its speed, and the gears' speed. */
  geared: Float64Array; sway: Float64Array; rate: Float64Array; speed: Float64Array;
  /** The whole axle gives a little under every blow. */
  jolt: number; joltV: number;
}

/** Where things are along the axle, in drum radii. */
interface Plan {
  drums: number; upright: boolean; wide: number; gap: number;
  /** Left edge, right edge, kind (0 plain, 1 digits, 2 engraved, 3 sign), drum counted from the left. */
  discs: [number, number, number, number][];
  /** Disc of every drum, counted from the left. */
  at: number[];
  engravings: Engraving[];
}

function draughtPlan(o: Options, c: Count, upright: boolean, half: number, size: number): Plan {
  const { drums } = c;
  // Lying: as narrow as the numerals allow. Standing: as thick as a numeral is high.
  const wide = upright ? 0.6 : 0.47;
  const gap = 0.042;
  const discs: Plan['discs'] = [];
  const at0: number[] = [];
  const engravings: Engraving[] = [];
  let x = 0;
  const add = (w: number, kind: number, k = 0) => { discs.push([x, x + w, kind, k]); x += w + gap; };
  const unit = o.unit.trim();
  const addUnit = () => {
    if (!unit) return;
    const em = inkWidth(unit, o.font);
    // Quiet type: a fifth of a numeral, smaller if it would run round the corner.
    const s = upright ? Math.min(0.26, 0.9 / em) : Math.min(0.2, 1.4 / em);
    const w = upright ? 0.4 : Math.max(0.34, em * s + 0.18);
    engravings.push({ text: unit, x: x + w / 2, y: 0, size: s, baseline: false });
    add(w, 2);
  };
  if (leads(unit)) addUnit();
  for (let i = 0; i < drums; i++) {
    at0.push(discs.length);
    add(wide, c.signed && !i ? 3 : 1, i);
    const rest = c.whole + +c.signed - 1 - i; // whole digits still to come
    const mark = i < +c.signed || i === drums - 1 ? '' : rest === 0 ? '.' : o.group && rest > 0 && rest % 3 === 0 ? ',' : '';
    if (!mark) continue;
    const w = upright ? 0.2 : dotWidth(o.font) * size + 0.045;
    engravings.push({ text: mark, x: x + w / 2, y: upright ? 0.24 : -half, size: upright ? size * 0.62 : size, baseline: !upright });
    add(w, 2);
  }
  if (!leads(unit)) addUnit();
  // The number sits round the origin.
  const mid = (discs[0][0] + discs[discs.length - 1][1]) / 2;
  for (const d of discs) { d[0] -= mid; d[1] -= mid; }
  for (const e of engravings) e.x -= mid;
  return { drums, upright, wide, gap, discs, at: at0, engravings };
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const film = new Shutter(g);
  const program = g.program(quadVert, carryFrag);
  const lens = g.program(quadVert, carryLens);
  let scene: Target | null = null;
  let table: Tex | null = null;
  let sums!: NumeralTable;
  let sheet: Tex | null = null;
  let plan!: Plan;
  let count!: Count;

  // Only this patch swallows drags; everywhere else on the stage a finger still scrolls the page.
  const crank = document.createElement('div');
  crank.style.cssText = 'position:absolute;left:0;top:0;touch-action:none;';
  host.root.append(crank);
  // `touch: 'none'` below lets a pull start at once; the page still scrolls from anywhere but the drum.
  if (host.opts.interactive && host.root.parentElement) host.root.parentElement.style.touchAction = 'pan-y';

  /* ---- camera ---- */
  const view = { eye: [0, 0, 0], look: [0, 0, 0], focus: 1 };
  /** Centre of drum k, counted from the lowest, fractions allowed. */
  const centre = (k: number) => {
    const i = clamp(plan.drums - 1 - k, 0, plan.drums - 1);
    const a = plan.discs[plan.at[Math.floor(i)]], b = plan.discs[plan.at[Math.ceil(i)]];
    return mix((a[0] + a[1]) / 2, (b[0] + b[1]) / 2, i - Math.floor(i));
  };
  /** Where to look and from how far, so that the stretch x0..x1 of the axle spans the picture seen from an angle. */
  function frame(x0: number, x1: number, yaw: number, share: number): [look: number, far: number] {
    const aspect = host.width / host.height;
    const w = (plan.upright ? 1 : aspect) * share;
    const c = Math.cos(yaw) * FOV, s = Math.sin(yaw);
    const need = plan.upright ? 0.56 / aspect : 0.6; // a single drum: never closer than its numeral
    const span = x1 - x0;
    const far = Math.max((span * (c * c - w * w * s * s)) / (2 * w * c), (need * FOV) / 2 / share);
    return [x0 + (w * far) / (c - w * s) + (span - (2 * w * far * c) / (c * c - w * w * s * s)) / 2, far];
  }
  /** How much of the outer drums the frame cuts off, left and right, in drum radii; below zero is air beside them. */
  const trim = [0.16, -0.07];
  function aim(t: number) {
    const { score: s, opts: o } = host;
    const p = at(s, 'pull', t);
    const drift = at(s, 'orbit', t) * RAD;
    const { discs, drums } = plan;
    const last = discs[discs.length - 1][1];
    const low = discs[plan.at[drums - 1]];
    const turn = o.angle * RAD;
    // 2: the whole number. 1: all but the highest drum. 0: the driven drum.
    const yaw2 = turn, yaw1 = turn * 0.6 + 0.3, yaw0 = plan.upright ? 0.42 : 0.62;
    // The barrel runs in from the left and ends in the picture, with the driven drum clear of its edge.
    const first = discs[plan.at[0]];
    const whole = frame(discs[0][0] + (discs[0] === first ? trim[0] : 0), last - (last === low[1] ? trim[1] : 0), yaw2, o.crop);
    const most = drums > 2 ? frame(discs[plan.at[1]][0], low[1], yaw1, Math.max(1, o.crop)) : [whole[0], whole[1] * 0.93];
    // Nearer than everything else, but with room for one whole numeral.
    const near = Math.max((plan.upright ? 1.1 : 0.72) * FOV / 2, Math.min(((plan.upright ? 1.25 : 0.92) * FOV) / 2, most[1] * 0.86));
    const a = clamp(p, 0, 1), b = p - a;
    const yaw = mix(yaw0, yaw1, a) + (yaw2 - yaw1) * b + drift;
    const pitch = mix(0.17, 0.09, a) - 0.05 * b;
    const x = mix(low[0] + (plan.upright ? 0.26 : -0.02), most[0], a) + (whole[0] - most[0]) * b;
    const z = near * (most[1] / near) ** a * (whole[1] / most[1]) ** b;
    const drop = plan.upright ? 0 : -0.075 * b; // off centre, so that the row above is cut by the frame
    view.look[0] = x; view.look[1] = drop; view.look[2] = 1;
    view.eye[0] = x + Math.sin(yaw) * Math.cos(pitch) * z;
    view.eye[1] = drop + Math.sin(pitch) * z;
    view.eye[2] = 1 + Math.cos(yaw) * Math.cos(pitch) * z;
    // Focus on the skin of one drum, on the reading line.
    const fx = centre(at(s, 'focus', t)) - view.eye[0];
    view.focus = -(fx * (view.eye[0] - x) + -view.eye[1] * (view.eye[1] - drop) + (1 - view.eye[2]) * (view.eye[2] - 1)) / z;
    return view;
  }
  /** Lowest drum's patch on the stage as fractions [x0, y0, x1, y1], and its radius as a share of the way a drag goes. */
  const patch = [0, 0, 0, 0, 1];
  function locate(t: number) {
    const v = aim(t);
    const f = [v.look[0] - v.eye[0], v.look[1] - v.eye[1], v.look[2] - v.eye[2]];
    const fl = Math.hypot(f[0], f[1], f[2]);
    f[0] /= fl; f[1] /= fl; f[2] /= fl;
    const top = plan.upright ? [-1, 0, 0] : [0, 1, 0];
    const r = [f[1] * top[2] - f[2] * top[1], f[2] * top[0] - f[0] * top[2], f[0] * top[1] - f[1] * top[0]];
    const rl = Math.hypot(r[0], r[1], r[2]);
    r[0] /= rl; r[1] /= rl; r[2] /= rl;
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const [x0, x1] = plan.discs[plan.at[plan.drums - 1]];
    const aspect = host.width / host.height;
    const box = [1, 1, 0, 0];
    for (const x of [x0, x1]) for (const y of [-0.75, 0.75]) {
      const d = [x - v.eye[0], y - v.eye[1], 0.8 - v.eye[2]];
      const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
      const sx = 0.5 + ((d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) * FOV) / z / 2 / aspect;
      const sy = 0.5 - ((d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) * FOV) / z / 2;
      box[0] = Math.min(box[0], sx); box[1] = Math.min(box[1], sy); box[2] = Math.max(box[2], sx); box[3] = Math.max(box[3], sy);
      patch[4] = FOV / z / 2 / (plan.upright ? aspect : 1);
    }
    // Easier to hit than it looks, and never outside the picture.
    for (let i = 0; i < 4; i++) patch[i] = clamp(box[i] + (i < 2 ? -0.015 : 0.015), 0, 1);
    return patch;
  }

  /* ---- mechanics ---- */
  const DT = 1 / 240;
  const feel = new Float64Array(CARRY_MAX);
  const soon = new Float64Array(CARRY_MAX);
  const scoreTime = (clock: number) => Math.min(clock, host.opts.exit && !host.input.touches.length ? host.score.end : host.score.hold);
  let input!: (t: number) => number;
  let inputOf: unknown[] = [];
  function input0(t: number) {
    const { score: s, opts: o } = host;
    const { keys } = s.tracks.count;
    if (inputOf[0] !== keys || inputOf[1] !== count || inputOf[2] !== o.detent) {
      input = inputCurve(s, count, o.detent);
      inputOf = [keys, count, o.detent];
    }
    return input(t);
  }
  /** Position of every drum in digits, springs left out. */
  function gearsAt(t: number, taken: number, hand: number, out: Float64Array) {
    const s = host.score;
    const n = plan.drums;
    const lag = s.tracks.count.each ?? 0;
    // The carry climbs the train: the higher a drum, the later the input reaches it.
    for (let k = 0; k < n; k++) feel[k] = input0(Math.min(t - lag * k, taken)) + hand;
    if (count.signed) {
      // Below zero the digits count up again, and the first step over the line turns the sign drum by one face.
      const sign = smooth(0, 0.7, -feel[n - 1]);
      for (let k = 0; k < n; k++) feel[k] = Math.abs(feel[k]);
      gearTrain(feel, n - 1, out);
      out[n - 1] = sign;
    } else gearTrain(feel, n, out);
    for (let k = 0; k < n; k++) {
      const z = at(s, 'zero', t, n - 1 - k);
      if (z === 0) continue;
      const digit = ((out[k] % 10) + 10) % 10;
      out[k] -= z * (20 + ((digit - homeDigit(count, k) + 10) % 10));
    }
  }
  const fresh = () => new Float64Array(CARRY_MAX);
  const sim = new Sim<Works>({
    dt: DT,
    init: () => ({ hand: 0, spin: 0, held: false, grabAt: 0, grab: 0, grip: 0, taken: 1e9, geared: fresh().fill(NaN), sway: fresh(), rate: fresh(), speed: fresh(), jolt: 0, joltV: 0 }),
    clone: (s) => ({ ...s, geared: s.geared.slice(), sway: s.sway.slice(), rate: s.rate.slice(), speed: s.speed.slice() }),
    advance(s, clock, touch: InputTrack) {
      const n = plan.drums;
      const t = scoreTime(clock);
      const next = scoreTime(clock + DT);
      const q = touch.at(clock);
      if (s.geared[0] !== s.geared[0]) gearsAt(t, s.taken, s.hand, s.geared);
      // 1. The hand
      const pull = plan.upright ? -q.x : q.y;
      if (q.down && !s.held) {
        const b = locate(t);
        if (q.x > b[0] && q.x < b[2] && q.y > b[1] && q.y < b[3]) {
          s.held = true;
          s.taken = Math.min(s.taken, t);
          s.grabAt = pull;
          s.grab = s.hand;
          s.grip = 1 / (b[4] * 0.2 * Math.PI); // digits per stage: the numeral stays under the finger
        }
      }
      if (!q.down) s.held = false;
      if (s.held) {
        const want = s.grab - (pull - s.grabAt) * s.grip;
        s.spin += ((want - s.hand) * 2600 - s.spin * 92) * DT;
      } else if (s.spin !== 0 || s.taken < 1e9) {
        // Bearing drag, friction, and the detent that decides which digit it stops on.
        const p = input0(Math.min(t, s.taken)) + s.hand;
        s.spin += (-1.1 * s.spin - 16 * Math.tanh(s.spin * 0.6) - 190 * Math.sin(2 * Math.PI * p)) * DT;
        if (Math.abs(s.spin) < 6) s.spin -= s.spin * 9 * DT;
      }
      s.spin = clamp(s.spin, -170, 170);
      s.hand += s.spin * DT;
      // 2. Every drum is a mass on the spring of its detent, shaken by what the gears do to it.
      gearsAt(next, s.taken, s.hand, soon);
      const loose = 0.2 + host.opts.detent * 0.95;
      let blow = 0;
      for (let k = 0; k < n; k++) {
        const speed = clamp((soon[k] - s.geared[k]) / DT, -24, 24);
        const jerk = speed - s.speed[k];
        s.geared[k] = soon[k];
        s.speed[k] = speed;
        const w = 2 * Math.PI * Math.max(6, 11 - 1.2 * k); // higher drums drag more gear, so they answer slower
        s.rate[k] += -jerk * 0.62 * loose - (w * w * s.sway[k] + 2 * 0.17 * w * s.rate[k]) * DT;
        s.sway[k] = clamp(s.sway[k] + s.rate[k] * DT, -0.3, 0.3);
        blow -= jerk;
      }
      // 3. The axle takes the reaction.
      const wj = 2 * Math.PI * 9;
      s.joltV += clamp(blow, -20, 20) * 0.006 * loose - (wj * wj * s.jolt + 2 * 0.2 * wj * s.joltV) * DT;
      s.jolt += s.joltV * DT;
    },
  }, host.input);

  const open = fresh();
  const shut = fresh();
  const drums = new Float32Array(CARRY_MAX * 4);
  const gears = new Float32Array(CARRY_DISCS * 4);
  const discs = new Float32Array(CARRY_DISCS * 4);
  const u: Record<string, any> = {
    res: [0, 0], jitter: [0, 0], strip: [0, 0], sheetBox: [0, 1, 1, 1], top: [0, 1, 0], light: [1, 3.4, 0, 1], fov: FOV, lens: LENS,
    drums, gears, discs, eye: [0, 0, 0], look: [0, 0, 0], eyeGo: [0, 0, 0], lookGo: [0, 0, 0],
  };
  const glass: Record<string, any> = { res: u.res };
  /** The number on show once the count has come to rest, in steps of the lowest drum; null while it runs. */
  let showing: number | null = null;
  let seen = 0; // time of the frame on screen
  const rgb = (css: string) => linear(css).slice(0, 3);
  const luma = (css: string) => { const [r, gr, b] = linear(css); return r * 0.2126 + gr * 0.7152 + b * 0.0722; };
  /** Black wherever it reads: white numerals would turn a fast red drum pink. */
  const inkOn = (css: string) => rgb(luma(css) > 0.12 ? '#0a0a0a' : '#f4f4f2');

  return {
    layout(changed) {
      const o = host.opts as Options;
      // A new target while the last number stands there: go on from that number. The note travels with the options,
      // so the score, which is written from the options alone, knows about it too.
      if (changed.has('from') || !o.resume || o.loop || o.exit) o[carriedOn] = undefined; // a loop needs its opening shot
      else if (changed.has('to') && changed.size === 1 && showing !== null) o[carriedOn] = Math.round(showing) / count.scale;
      showing = null;
      const all = changed.has('*');
      const has = (...k: string[]) => all || k.some((x) => changed.has(x));
      const { gl } = g;
      host.needFont(o.font, `0123456789,.${o.unit}`);
      count = readCount(o);
      if (count.cut && has('from', 'to', 'decimals')) {
        const say = (v: number) => (v / count.scale).toFixed(count.places);
        console.warn(`overshoot: carry has room for 12 digits before the point and 13 in all, so it counts from ${say(count.from)} to ${say(count.to)}`);
      }
      const upright = host.height > host.width * 1.15;
      const turned = !plan || plan.upright !== upright;
      if (has('font') || turned || !table) {
        sums = printNumerals(o.font, upright ? 0.6 : 0.47, upright);
        if (table) gl.deleteTexture(table.tex);
        table = g.texture({ data: null, width: 1, height: 1, channels: 1 }, { linear: false });
        // Full 32-bit floats, read texel by texel: half floats would lose the small differences between sums.
        gl.bindTexture(gl.TEXTURE_2D, table.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, sums.width + 1, sums.height + 1, 0, gl.RED, gl.FLOAT, sums.data);
      }
      if (turned || has('font', 'from', 'to', 'decimals', 'digits', 'group', 'unit')) {
        plan = draughtPlan(o, count, upright, sums.half, sums.size);
        const still = plan.discs.filter((d) => d[2] === 2);
        const from = still.length ? still[0][0] : 0, to = still.length ? still[still.length - 1][1] : 0.1;
        const print = engrave(plan.engravings, o.font, from, to, upright);
        if (sheet) gl.deleteTexture(sheet.tex);
        sheet = g.texture(print.canvas, { mipmap: true });
        u.sheetBox = [print.x0, print.span, print.half, print.canvas.width / print.span];
        discs.fill(0);
        plan.discs.forEach((d, i) => discs.set(d, i * 4));
        // Standing up, a numeral has neighbours to its left and right, and they must not read as one number.
        u.doors = upright ? [6.5, 2.8] : [3.4, 1.1]; // in the black studio, in the white one
        u.light[1] = upright ? 1.6 : 3.4;
        u.top = upright ? [-1, 0, 0] : [0, 1, 0];
      }
      if (!(changed.size === 1 && changed.has('size'))) sim.forget(0);
      return plan.drums;
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      const n = plan.drums;
      const st = sim.at(Math.max(0, clock));
      const rest = clock - Math.floor(clock / DT + 1e-6) * DT;
      const half = o.shutter / 360 / 24 / 2;
      gearsAt(t - half, st.taken, st.hand + st.spin * (rest - half), open);
      gearsAt(t + half, st.taken, st.hand + st.spin * (rest + half), shut);
      for (let i = 0; i < n; i++) {
        const k = n - 1 - i; // drawn left to right, counted right to left
        const seat = (hash(o.seed, k, 7) - 0.5) * 0.05; // no drum sits perfectly
        const sway = st.sway[k] + st.rate[k] * rest;
        const a = open[k] + sway - st.rate[k] * half + seat;
        const b = shut[k] + sway + st.rate[k] * half + seat;
        const lo = Math.min(a, b); // beyond nine turns within one exposure it is an even grey anyway
        drums.set([((lo / 10) % 1 + 1) % 1, Math.min(9, Math.abs(b - a) / 10), 0, k ? 0 : 1], i * 4);
      }
      const turn = (k: number) => { const m = (open[k] + shut[k]) / 2 + st.sway[k]; return (m - Math.floor(m / 10) * 10) * 36 * RAD; };
      const blur = (k: number, teeth: number) => { const x = Math.abs(shut[k] - open[k]) * 36 * RAD * teeth * 0.5; return x < 1e-3 ? 1 : Math.max(0, Math.sin(Math.min(x, Math.PI)) / x); };
      gears.fill(0);
      for (let i = +count.signed; i < n - 1; i++) {
        const hi = n - 1 - i;
        // Between two drums, a still disc for the separator included, runs one pinion.
        for (let d = plan.at[i]; d < plan.at[i + 1]; d++) gears.set([turn(hi), blur(hi, 40), 1, 0], d * 4);
      }
      const clear = rgba(o.ground)[3] < 0.01;
      u.table = table; u.sheet = sheet; u.strip = [sums.width, sums.height]; u.mean = sums.mean;
      u.count = plan.discs.length; u.gap = plan.gap; u.wide = plan.wide;
      u.drumTint = rgb(o.drum); u.inkTint = inkOn(o.drum); u.accentTint = rgb(o.accent); u.accentInk = inkOn(o.accent);
      u.groundTint = clear ? [0, 0, 0] : rgb(o.ground);
      u.bright = clear ? 0 : smooth(0.15, 0.7, luma(o.ground));
      glass.groundTint = u.groundTint; glass.opaque = clear ? 0 : 1;
      u.light[0] = at(s, 'light', t) * RAD;
      const w = g.canvas.width, h = g.canvas.height;
      u.res[0] = w; u.res[1] = h;
      // Numerals are already blurred exactly; these passes smooth edges and blur the camera move.
      const open24 = o.shutter / 360 / 24;
      const a = aim(Math.max(0, t - open24 / 2)), ax = a.eye[0], ay = a.eye[1], az = a.eye[2];
      const z = aim(t + open24 / 2);
      const travel = (Math.hypot(z.eye[0] - ax, z.eye[1] - ay, z.eye[2] - az) / z.focus) * w; // in px, roughly
      const samples = still ? clamp(Math.ceil(travel / 5), 6, 20) : quality > 0.8 ? 2 : 1;
      glass.taps = still ? 16 : samples > 1 ? 10 : 14;
      const jolt = st.jolt + st.joltV * rest;
      if (!scene) scene = g.target(w, h, { float: true });
      g.resize(scene, w, h);
      let pass = 0;
      film.expose(t, Math.max(o.shutter, 1e-6), samples, (tm, target) => {
        pass++;
        // Few exposures while playing: spread each over less than its share, or bright bevels turn to sand.
        const half = samples > 1 ? (open24 / samples / 2) * (still ? 1 : 0.35) : 0;
        u.jitter[0] = samples > 1 ? ((pass * 0.754877) % 1) - 0.5 : 0;
        u.jitter[1] = samples > 1 ? ((pass * 0.56984) % 1) - 0.5 : 0;
        glass.shift = u.shift = (pass * 0.618034) % 1;
        aim(Math.max(0, tm - half));
        for (let k = 0; k < 3; k++) { u.eye[k] = view.eye[k]; u.look[k] = view.look[k]; }
        aim(Math.max(0, tm + half));
        for (let k = 0; k < 3; k++) {
          u.eyeGo[k] = view.eye[k] - u.eye[k]; u.lookGo[k] = view.look[k] - u.look[k];
          u.eye[k] += u.eyeGo[k] / 2; u.look[k] += u.lookGo[k] / 2;
        }
        u.eye[1] += jolt; u.look[1] += jolt;
        u.focus = view.focus;
        u.lens = LENS * Math.min(1, view.focus / 2.6); // stopped down at the closest range, or nothing would be sharp
        // The light stays with whatever the lens is on.
        const far = Math.hypot(u.eye[0] - u.look[0], u.eye[1] - u.look[1], u.eye[2] - u.look[2]);
        u.light[2] = mix(centre(at(s, 'focus', tm)), u.look[0], 0.6);
        u.light[3] = (far / FOV) * (plan.upright ? 1 : w / h) * mix(1.3, 2.2, smooth(0.6, 2, at(s, 'pull', tm)));
        g.begin(scene);
        program.use(u);
        g.draw();
        const { gl } = g;
        gl.bindTexture(gl.TEXTURE_2D, scene!.tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST); // half the reads of a trilinear one
        gl.generateMipmap(gl.TEXTURE_2D);
        g.begin(target);
        glass.scene = scene;
        glass.limb = Math.min(CARRY_BOKEH, (u.lens * 0.95 * FOV) / (view.focus + 0.95) / (4 * view.focus));
        lens.use(glass);
        g.draw();
      });
      seen = t;
      const { keys, each = 0 } = s.tracks.count;
      const p = input0(Math.min(t, st.taken)) + st.hand;
      const landed = t >= keys[keys.length - 1].t + each * (n - 1) || st.taken < 1e9;
      // Only a number it was seen to roll to counts: after three quick set() calls it still goes on from the last of those.
      if (!landed || t > s.hold) showing = null;
      else if (!still) showing = p;
      const b = locate(t);
      crank.style.transform = `translate(${b[0] * host.width}px, ${b[1] * host.height}px)`;
      crank.style.width = `${(b[2] - b[0]) * host.width}px`;
      crank.style.height = `${(b[3] - b[1]) * host.height}px`;
      crank.style.cursor = plan.upright ? 'ew-resize' : 'ns-resize';
      crank.style.display = o.interactive ? 'block' : 'none';
    },
    // Only the lowest drum can be turned, and only while the camera is not on its way out.
    grab(x, y) {
      if (seen > host.score.hold) return false;
      const b = locate(seen);
      return x > b[0] && x < b[2] && y > b[1] && y < b[3];
    },
    dispose: () => g.dispose(),
  };
}

export const carry = define({
  id: 'carry',
  params,
  score: (o): Score => countScore(readCount(o)),
  mount,
  poster: 0.94,
  ratio: 0.625,
  interactive: 'press',
  touch: 'none',
  settle: 3.4,
  say(o) {
    const c = readCount(o);
    const v = (c.to / c.scale).toLocaleString('en-US', { minimumFractionDigits: c.places, maximumFractionDigits: c.places, useGrouping: o.group });
    const unit = o.unit.trim();
    return leads(unit) ? `${unit}${v}` : `${v}${unit}`;
  },
});
