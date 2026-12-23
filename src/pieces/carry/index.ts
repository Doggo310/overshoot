import {
  GL, Shutter, Sim, at, clamp, color, define, flag, font, hash, linear, mix, num, quadVert, rgba, text,
  type CommonOptions, type Host, type InputTrack, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { CARRY_MAX, carryFrag } from './shader';
import { plateAspect, printFace, printNumerals, setsUpright, type NumeralTable, type Plate } from './numerals';
import { countScore, gearTrain, homeDigit, inputAt, readCount, type Count } from './motion';

/**
 * Carry: a mechanical counter. Only the lowest drum is driven; every other drum moves when the one
 * below it goes from 9 to 0 and drags it along through a pinion.
 */
const params = {
  from: num(0, '起始值', { min: 0, max: 99999999, step: 1 }),
  to: num(1000, '目標值', { min: 0, max: 99999999, step: 1, hint: '小於起始值時倒著數' }),
  decimals: num(1, '小數位', { min: 0, max: 3, step: 1, unit: '位', hint: '小數字輪用強調色' }),
  digits: num(4, '最少位數', { min: 1, max: 8, step: 1, unit: '位', hint: '不足的位數補 0' }),
  group: flag(true, '千分位', { hint: '逗號漆在視窗下緣' }),
  prefix: text('', '前綴牌', { max: 6, hint: '例如 NT$' }),
  suffix: text('公里', '單位牌', { max: 6, hint: '二到四個漢字會直排' }),
  font: font('600 "DIN Condensed", "Bahnschrift", "Arial Narrow", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  shell: color('#5a1420', '外殼琺瑯'),
  drum: color('#efe5d0', '字輪顏色', { hint: '數字自動取深或淺' }),
  accent: color('#b8281f', '小數輪顏色'),
  ground: color('#d3a59a', '背景', { clear: true }),
  detent: num(0.7, '頓點', { min: 0, max: 1, hint: '慢速時每一格卡住與回彈的力道' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '字輪拖影的長度，0 = 關閉' }),
};
type Options = Values<typeof params> & CommonOptions;

const RAD = Math.PI / 180;
const FOV = 3.3;
const FRONT = 1.2;

interface Works {
  /** Turn of the crank by hand, in steps of the lowest drum, and its speed. */
  hand: number; spin: number; held: boolean; grabY: number; grab: number; grip: number;
  /** Moment at which a hand took over from the score. */
  taken: number;
  /** Springy part of every drum's position, its speed, and the speed the gears gave it. */
  sway: Float64Array; rate: Float64Array; geared: Float64Array;
  /** Housing: drop and pitch, with speeds. */
  drop: number; dropV: number; tilt: number; tiltV: number;
  lever: number;
}

/** Where things are, in drum radii. */
interface Plan { drums: number; wide: number; gap: number; left: number; win: [number, number]; body: [number, number, number, number]; plates: Plate[]; marks: { x: number; y: number; comma: boolean }[] }

function draughtPlan(o: Options, c: Count, tall: boolean): Plan {
  const drums = c.whole + c.places;
  const wide = tall ? 0.46 : 0.52;
  const gap = tall ? 0.18 : 0.2;
  const span = drums * (wide + gap) - gap;
  const win: [number, number] = [span / 2 + 0.1, 0.86];
  const rim = 0.36;
  const plates: Plate[] = [];
  let l = -win[0] - rim;
  let r = win[0] + rim;
  let b = -win[1] - 0.52;
  const texts = [o.prefix.trim(), o.suffix.trim()];
  if (tall) {
    // Portrait: plates move under the window so the drums can stay large.
    const used = texts.filter(Boolean);
    if (used.length) {
      const h = 0.46;
      const w = used.map((s) => clamp(plateAspect(s, o.font) * h * 0.78 + 0.26, 0.6, (win[0] * 2) / used.length - 0.1));
      const y = -win[1] - 0.46 - h / 2;
      const at0 = used.length === 2 ? [-win[0] + w[0] / 2, win[0] - w[1] / 2] : [0];
      used.forEach((s, i) => plates.push({ x: at0[i], y, w: w[i], h, text: s, stacked: false }));
      b = y - h / 2 - 0.24;
    }
  } else {
    texts.forEach((s, i) => {
      if (!s) return;
      const upright = setsUpright(s);
      const h = upright ? 1.3 : 0.74;
      const w = upright ? 0.66 : clamp(plateAspect(s, o.font) * 0.62 + 0.24, 0.6, 2.2);
      const edge = win[0] + 0.24;
      plates.push({ x: (i ? 1 : -1) * (edge + w / 2), y: 0, w, h, text: s, stacked: upright });
      if (i) r = edge + w + 0.28;
      else l = -(edge + w + 0.28);
    });
  }
  const top = win[1] + 0.36;
  const left = -span / 2;
  const marks: Plan['marks'] = [];
  for (let i = 0; i < drums - 1; i++) {
    const rest = c.whole - 1 - i; // whole digits to the right of this gap
    const x = left + (i + 1) * (wide + gap) - gap / 2;
    if (rest === 0) marks.push({ x, y: -win[1] - 0.2, comma: false });
    else if (o.group && rest > 0 && rest % 3 === 0) marks.push({ x, y: -win[1] - 0.2, comma: true });
  }
  return { drums, wide, gap, left, win, body: [(l + r) / 2, (top + b) / 2, (r - l) / 2, (top - b) / 2], plates, marks };
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const film = new Shutter(g);
  const program = g.program(quadVert, carryFrag);
  let table: Tex | null = null;
  let sums: NumeralTable | null = null;
  let face: Tex | null = null;
  let plan!: Plan;
  let count!: Count;

  // Only this patch swallows vertical drags; everywhere else on the stage a finger still scrolls the page.
  const crank = document.createElement('div');
  crank.style.cssText = 'position:absolute;left:0;top:0;touch-action:none;cursor:ns-resize;';
  host.root.append(crank);

  /* ---- camera ---- */
  const view = { eye: [0, 0, 0], look: [0, 0, 0], dist: 1 };
  function aim(t: number) {
    const { score: s, width, height } = host;
    const p = at(s, 'pull', t);
    const push = at(s, 'push', t);
    const aspect = width / height;
    const [cx, cy, hx, hy] = plan.body;
    // Whole instrument, lever included.
    const x1 = cx + 0.2;
    const wideShot = Math.max(hy * 1.3, (hx + 0.2) * (aspect < 1 ? 1.07 : 1.12) / aspect) * FOV + FRONT;
    const low = plan.left + (plan.drums - 1) * (plan.wide + plan.gap);
    const closeShot = Math.max(0.74, 0.6 / aspect) * FOV + 0.9;
    // Just the window: for the moment before the last carry.
    const tightShot = Math.min(wideShot * 0.82, Math.max(1.14, (plan.win[0] + 0.17) / aspect) * FOV + FRONT);
    const k = clamp(p, 0, 1);
    const over = p - k;
    // Distances interpolate as ratios, so the pull-back feels even.
    const dist = closeShot * (wideShot / closeShot) ** k * (tightShot / wideShot) ** (push * k) * (1 - over * 0.8);
    const swing = k * k * (3 - 2 * k);
    const yaw = mix(0.5, 0.035, swing) - over * 3 - push * k * 0.16;
    const pitch = mix(0.2, 0.075, swing);
    const lx = mix(low - (plan.drums > 1 ? plan.gap * 0.5 : -plan.wide / 2) + 0.02, x1, k ** 1.6);
    view.dist = dist;
    view.look[0] = mix(lx, 0, push * k);
    view.look[1] = mix(mix(-0.2, cy, k), -0.06, push * k);
    view.look[2] = mix(0.8, 0.4, k);
    const z = dist - view.look[2];
    view.eye[0] = view.look[0] + Math.sin(yaw) * Math.cos(pitch) * z;
    view.eye[1] = view.look[1] + Math.sin(pitch) * z;
    view.eye[2] = view.look[2] + Math.cos(yaw) * Math.cos(pitch) * z;
    return view;
  }
  /** Lowest drum's patch on the stage as fractions [x0, y0, x1, y1], and stage heights per drum radius. */
  const patch = [0, 0, 0, 0, 1];
  function locate(t: number) {
    const v = aim(t);
    const f = [v.look[0] - v.eye[0], v.look[1] - v.eye[1], v.look[2] - v.eye[2]];
    const fl = Math.hypot(f[0], f[1], f[2]);
    f[0] /= fl; f[1] /= fl; f[2] /= fl;
    const rl = Math.hypot(f[2], f[0]);
    const r = [-f[2] / rl, 0, f[0] / rl];
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const x0 = plan.left + (plan.drums - 1) * (plan.wide + plan.gap);
    const aspect = host.width / host.height;
    const put = (x: number, y: number, k: number) => {
      const d = [x - v.eye[0], y - v.eye[1], 0.8 - v.eye[2]];
      const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
      patch[k] = 0.5 + ((d[0] * r[0] + d[2] * r[2]) * FOV) / z / 2 / aspect;
      patch[k + 1] = 0.5 - ((d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) * FOV) / z / 2;
      patch[4] = FOV / z / 2;
    };
    put(x0 - 0.06, 0.95, 0);
    put(x0 + plan.wide + 0.14, -0.95, 2);
    return patch;
  }

  /* ---- mechanics ---- */
  const DT = 1 / 240;
  const now = new Float64Array(CARRY_MAX);
  const soon = new Float64Array(CARRY_MAX);
  const scoreTime = (clock: number) => Math.min(clock, host.opts.exit && !host.input.touches.length ? host.score.end : host.score.hold);
  /** Position of every drum in digits, springs left out. */
  function gearsAt(t: number, taken: number, hand: number, out: Float64Array) {
    const s = host.score;
    const n = plan.drums;
    gearTrain(inputAt(s, count, Math.min(t, taken), host.opts.detent) + hand, n, out);
    for (let k = 0; k < n; k++) {
      const z = at(s, 'zero', t, n - 1 - k);
      if (z === 0) continue;
      const digit = ((out[k] % 10) + 10) % 10;
      out[k] -= z * (20 + ((digit - homeDigit(count, k) + 10) % 10));
    }
  }
  const sim = new Sim<Works>({
    dt: DT,
    init: () => ({ hand: 0, spin: 0, held: false, grabY: 0, grab: 0, grip: 0, taken: 1e9, sway: new Float64Array(CARRY_MAX), rate: new Float64Array(CARRY_MAX), geared: new Float64Array(CARRY_MAX), drop: 0, dropV: 0, tilt: 0, tiltV: 0, lever: 0 }),
    clone: (s) => ({ ...s, sway: s.sway.slice(), rate: s.rate.slice(), geared: s.geared.slice() }),
    advance(s, clock, input: InputTrack) {
      const n = plan.drums;
      const t = scoreTime(clock);
      const next = scoreTime(clock + DT);
      const q = input.at(clock);
      // 1. The hand
      if (q.down && !s.held) {
        const b = locate(t);
        if (q.x > b[0] && q.x < b[2] && q.y > b[1] && q.y < b[3]) {
          s.held = true;
          s.taken = Math.min(s.taken, t);
          s.grabY = q.y;
          s.grab = s.hand;
          s.grip = 1 / (b[4] * 0.2 * Math.PI); // digits per stage height: the numeral stays under the finger
        }
      }
      if (!q.down) s.held = false;
      if (s.held) {
        const want = s.grab - (q.y - s.grabY) * s.grip;
        s.spin += ((want - s.hand) * 2600 - s.spin * 92) * DT;
      } else if (s.spin !== 0 || s.taken < 1e9) {
        // Bearing drag, friction, and the detent that decides which digit it stops on.
        const p = inputAt(host.score, count, Math.min(t, s.taken), host.opts.detent) + s.hand;
        s.spin += (-1.1 * s.spin - 16 * Math.tanh(s.spin * 0.6) - 190 * Math.sin(2 * Math.PI * p)) * DT;
        if (Math.abs(s.spin) < 6) s.spin -= s.spin * 9 * DT;
      }
      s.spin = clamp(s.spin, -170, 170);
      s.hand += s.spin * DT;
      // 2. Every drum is a mass on the spring of its detent, shaken by what the gears do to it.
      gearsAt(t, s.taken, s.hand - s.spin * DT, now);
      gearsAt(next, s.taken, s.hand, soon);
      let push = 0;
      let twist = 0;
      const loose = 0.25 + host.opts.detent * 1.05;
      for (let k = 0; k < n; k++) {
        const speed = clamp((soon[k] - now[k]) / DT, -24, 24);
        const jerk = speed - s.geared[k];
        s.geared[k] = speed;
        const w = 2 * Math.PI * Math.max(5.5, 14 - 2 * k); // higher drums drag more gear, so they answer slower
        s.rate[k] += -jerk * 0.75 * loose - (w * w * s.sway[k] + 2 * 0.15 * w * s.rate[k]) * DT;
        s.sway[k] = clamp(s.sway[k] + s.rate[k] * DT, -0.34, 0.34);
        push += s.sway[k] * (1 + k * 0.35);
        twist += s.sway[k];
      }
      // 3. The case takes the reaction.
      const lever = at(host.score, 'lever', next);
      const slam = clamp((lever - s.lever) / DT, -8, 8);
      s.lever = lever;
      const wc = 2 * Math.PI * 8.5;
      s.dropV += (-push * 210 - slam * 1.6 - wc * wc * s.drop - 2 * 0.22 * wc * s.dropV) * DT;
      s.drop += s.dropV * DT;
      s.tiltV += (twist * 130 + slam * 2 - wc * wc * s.tilt - 2 * 0.2 * wc * s.tiltV) * DT;
      s.tilt += s.tiltV * DT;
    },
  }, host.input);

  const open = new Float64Array(CARRY_MAX);
  const shut = new Float64Array(CARRY_MAX);
  const drums = new Float32Array(CARRY_MAX * 4);
  const gears = new Float32Array(CARRY_MAX * 4);
  const u: Record<string, any> = {
    res: [0, 0], jitter: [0, 0], strip: [0, 0], win: [0, 0], key: [0, 0, 1], keyTint: [1.16, 1.08, 0.97], fov: FOV,
    drums, gears, plates: new Float32Array(8), screws: [0, 0, 0, 0], lever: [1, 0, 0], recoil: [0, 0], eye: view.eye, look: view.look,
  };
  const rgb = (css: string) => linear(css).slice(0, 3);
  const luma = (css: string) => { const [r, gr, b] = linear(css); return r * 0.2126 + gr * 0.7152 + b * 0.0722; };

  return {
    layout(changed) {
      const o = host.opts;
      const all = changed.has('*');
      const has = (...k: string[]) => all || k.some((x) => changed.has(x));
      host.needFont(o.font, `0123456789${o.prefix}${o.suffix}`);
      const wideBefore = plan?.wide;
      count = readCount(o, CARRY_MAX);
      if (has('size', 'font', 'from', 'to', 'decimals', 'digits', 'group', 'prefix', 'suffix')) {
        plan = draughtPlan(o, count, host.height > host.width * 1.15);
        const [cx, cy, hx, hy] = plan.body;
        if (face) g.gl.deleteTexture(face.tex);
        face = g.texture(printFace({ body: plan.body, plates: plan.plates, marks: plan.marks, font: o.font }), { mipmap: true });
        u.body = [cx, cy, hx, hy];
        u.plates.fill(0);
        plan.plates.forEach((p, i) => u.plates.set([p.x, p.y, p.w / 2, p.h / 2], i * 4));
        u.screws = [hx - 0.2, hy - 0.2, hash(o.seed, 1) * 3, 0.6 + hash(o.seed, 2) * 1.6];
      }
      if (has('font') || plan.wide !== wideBefore || !table) {
        sums = printNumerals(o.font, plan.wide);
        const { gl } = g;
        if (table) gl.deleteTexture(table.tex);
        table = g.texture({ data: null, width: 1, height: 1, channels: 1 }, { linear: false });
        // Full 32-bit floats, read texel by texel: half floats would lose the small differences between sums.
        gl.bindTexture(gl.TEXTURE_2D, table.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, sums.width + 1, sums.height + 1, 0, gl.RED, gl.FLOAT, sums.data);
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
      const lever = at(s, 'lever', t);
      for (let i = 0; i < n; i++) {
        const k = n - 1 - i; // drawn left to right, counted right to left
        const seat = (hash(o.seed, k, 7) - 0.5) * 0.07; // no drum sits perfectly
        const sway = st.sway[k] + st.rate[k] * rest;
        const a = open[k] + sway - st.rate[k] * half + seat;
        const b = shut[k] + sway + st.rate[k] * half + seat;
        const lo = Math.min(a, b);
        drums.set([((lo / 10) % 1 + 1) % 1, Math.abs(b - a) / 10, (hash(o.seed, k, 8) - 0.5) * 0.02, k < count.places ? 1 : 0], i * 4);
      }
      const turn = (k: number) => { const m = (open[k] + shut[k]) / 2 + st.sway[k]; return (m - Math.floor(m / 10) * 10) * 36 * RAD; };
      const blur = (k: number, teeth: number) => { const x = Math.abs(shut[k] - open[k]) * 36 * RAD * teeth * 0.5; return x < 1e-3 ? 1 : Math.max(0, Math.sin(Math.min(x, Math.PI)) / x); };
      for (let i = 0; i < n - 1; i++) {
        const hi = n - 1 - i;
        gears.set([turn(hi), blur(hi, 30), -0.86 + turn(hi - 1) - 9.5 * 36 * RAD, blur(hi - 1, 3)], i * 4);
      }
      const e = at(s, 'light', t) * RAD;
      const side = 0.18;
      const kl = Math.hypot(side, 1);
      u.key = [-side / kl, Math.sin(e) / kl, Math.cos(e) / kl];
      const angle = mix(64, 4, lever) * RAD;
      u.lever = [Math.cos(angle), Math.sin(angle), 0.13 * clamp(lever)];
      u.recoil = [st.drop + st.dropV * rest, st.tilt + st.tiltV * rest];
      u.table = table; u.face = face; u.strip = [sums!.width, sums!.height]; u.mean = sums!.mean;
      u.count = n; u.wide = plan.wide; u.gap = plan.gap; u.left = plan.left; u.win = plan.win;
      const inkOn = (css: string) => (luma(css) > 0.22 ? [0.012, 0.01, 0.009] : luma(o.drum) > 0.22 ? rgb(o.drum) : [0.86, 0.8, 0.68]);
      const clear = rgba(o.ground)[3] < 0.01;
      u.shellTint = rgb(o.shell); u.drumTint = rgb(o.drum); u.inkTint = inkOn(o.drum); u.accentTint = rgb(o.accent); u.accentInk = inkOn(o.accent);
      // Separators must show on a light case as well.
      u.markTint = Math.abs(luma(o.shell) - luma(o.drum)) > 0.18 ? rgb(o.drum) : inkOn(o.drum);
      u.groundTint = clear ? [0.45, 0.42, 0.4] : rgb(o.ground); u.opaque = clear ? 0 : 1;
      u.res[0] = g.canvas.width; u.res[1] = g.canvas.height;
      const samples = still ? 8 : quality > 0.8 ? 2 : 1;
      let pass = 0;
      film.expose(t, Math.max(o.shutter, 1e-6), samples, (tm) => {
        // Numerals are already blurred exactly; these passes smooth edges and blur the camera move.
        pass++;
        u.jitter[0] = samples > 1 ? ((pass * 0.754877) % 1) - 0.5 : 0;
        u.jitter[1] = samples > 1 ? ((pass * 0.56984) % 1) - 0.5 : 0;
        aim(Math.max(0, tm));
        program.use(u);
        g.draw();
      });
      const b = locate(t);
      crank.style.transform = `translate(${b[0] * host.width}px, ${b[1] * host.height}px)`;
      crank.style.width = `${(b[2] - b[0]) * host.width}px`;
      crank.style.height = `${(b[3] - b[1]) * host.height}px`;
    },
    dispose: () => g.dispose(),
  };
}

export const carry = define({
  id: 'carry',
  params,
  score: (o, units): Score => countScore(readCount(o, CARRY_MAX), units),
  mount,
  poster: 0.86,
  ratio: 0.625,
  interactive: 'press',
  settle: 3.4,
  say(o) {
    const c = readCount(o, CARRY_MAX);
    const v = (c.to / c.scale).toLocaleString('en-US', { minimumFractionDigits: c.places, maximumFractionDigits: c.places, useGrouping: o.group });
    return `${o.prefix}${v}${o.suffix}`;
  },
});
