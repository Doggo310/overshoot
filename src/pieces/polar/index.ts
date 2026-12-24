import {
  GL, Sim, at, clamp, color, curves, define, font, linear, num, quadVert, text,
  type Host, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { POLAR_DT, polarHands, polarPick, type PolarHands, type PolarPose } from './hand';
import { POLAR_HALF, polarDelay, polarFilm } from './optics';
import { polarFrag } from './paint';
import { polarPlan, polarWord, type PolarPlan } from './word';

/**
 * Polar: two round sheets of polarising film on a light table, and between them a word cut from clear film that turns
 * the swing of light by a quarter. Turn the upper sheet and the crossing goes black, except where the word is.
 * Then a third sheet is pushed in between, and because of it the light comes back.
 */
const params = {
  text: text('CROSS\nOUT', '文字', { max: 40, multiline: true, hint: '從透明片切下來的字；換行會疊成幾排' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  tape: color('#f0240a', '膠帶顏色', { hint: '貼在會動的那張濾片邊上' }),
  lamp: color('#ffffff', '燈箱顏色'),
  size: num(1, '濾片大小', { min: 0.6, max: 1.7, step: 0.01, hint: '小：整個圓都在畫面裡；大：黑到滿版' }),
  apart: num(0.24, '兩張錯開', { min: 0, max: 0.8, step: 0.01, unit: '半徑', hint: '0 = 完全疊合，變黑的是一整個圓' }),
  cross: num(90, '交叉角度', { min: 60, max: 90, step: 1, unit: '°', hint: '最後停在幾度；90 全黑，少幾度就開始漏光' }),
  waves: num(0.5, '字片相位差', { min: 0.15, max: 0.85, step: 0.01, unit: '波長', hint: '0.5 時字最亮；0.25 時字怎麼轉都是灰的' }),
  weight: num(0.5, '轉動慣性', { min: 0, max: 1, hint: '輕：停得快；重：衝過頭，也滑得遠' }),
  thick: num(0.7, '片厚', { min: 0, max: 1, hint: '切邊的寬度，和片子之間的影子' }),
  pane: num(1, '窗戶反光', { min: 0, max: 3, step: 0.05, hint: '黑的地方最看得見' }),
  exposure: num(1, '曝光', { min: 0.4, max: 1.8, step: 0.05, hint: '低：燈箱是灰的，濾片分明；高：白到燒掉' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '拖影的長度，0 = 關閉' }),
};

const POLAR_START = 11; // the word turns the light away from the upper sheet and is dark, the rest passes

function score(o: Values<typeof params>): Score {
  const w = o.weight;
  const wound = 1.28, go = 1.56;
  const black = go + 0.3 + 0.16 * w;
  const back = black + 0.2 + 0.16 * w, rest = back + 0.24 + 0.2 * w;
  const past = 2.5 + 7 * w;
  const hold = rest + 2.3;
  const slide = hold + 0.12, lie = slide + 0.9;
  const pull = slide + 0.7, gone = pull + 0.62, end = gone + 0.16;
  return {
    tracks: {
      turn: { label: '上片角度', unit: '°', count: 1, keys: [
        { t: 0, v: POLAR_START, e: [0.3, 0, 0.5, 1] }, { t: 0.46, v: 37, e: [0.45, 0, 0.3, 1] }, { t: wound, v: 4, e: 'linear' }, { t: go, v: 2.5, e: [0.55, 0, 0.35, 0.95] },
        { t: black, v: o.cross + past, e: [0.4, 0, 0.4, 1] }, { t: back, v: o.cross - past * 0.3, e: [0.4, 0, 0.4, 1] }, { t: rest, v: o.cross, e: [0.5, 0, 0.5, 1] },
        // It lies loose: it gives a few degrees, and black with it, and is brought back.
        { t: rest + 0.95, v: o.cross - 3.4, e: [0.5, 0, 0.35, 1] }, { t: rest + 1.75, v: o.cross + 0.6, e: curves.settle }, { t: hold, v: o.cross },
      ] },
      enter: { label: '第三片推入', count: 1, keys: [{ t: slide, v: 0, e: [0.16, 0.62, 0.28, 1] }, { t: lie, v: 1 }] },
      spin: { label: '第三片轉動', unit: '°', count: 1, keys: [{ t: slide, v: 6, e: [0.2, 0.6, 0.3, 1] }, { t: lie, v: 24, e: curves.swing }, { t: end - 0.02, v: 0 }] },
      leave: { label: '上片抽走', count: 1, keys: [{ t: back, v: 0, e: curves.swing }, { t: hold, v: -0.012, e: curves.swing }, { t: pull, v: -0.018, e: [0.6, 0, 0.75, 0.6] }, { t: gone, v: 1 }] },
      iris: { label: '光圈', count: 1, keys: [
        { t: go + 0.16, v: 0, e: [0.4, 0, 0.3, 1] }, { t: black + 0.16, v: 1.3, e: curves.swing }, { t: rest + 0.5, v: 1, e: 'linear' }, { t: pull + 0.2, v: 1, e: curves.swing }, { t: end, v: 0 },
      ] },
      camera: { label: '鏡頭距離', count: 1, keys: [
        { t: 0, v: 1, e: curves.swing }, { t: go, v: 1.012, e: curves.settle }, { t: rest, v: 0.985, e: 'linear' }, { t: hold, v: 0.978, e: curves.swing }, { t: end, v: 1 },
      ] },
    },
    marks: [{ t: go, label: '轉' }, { t: black, label: '全黑' }, { t: slide, label: '第三片' }, { t: pull, label: '抽走' }],
    hold,
    end,
  };
}

const POLAR_RAD = Math.PI / 180;
const POLAR_TAPE = 0.14;  // half the length of the tape, radians
const POLAR_HIGH = 6;     // height of the lens over the table

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const light = g.program(quadVert, polarFrag);
  const blank = g.texture({ data: new Float32Array([1]), width: 1, height: 1, channels: 1 });
  let field: Tex | null = null;
  let box: number[] = [0, 0, 1, 1];
  let letters = 1;
  let plan: PolarPlan = polarPlan(960, 600, 1, 0.42);
  let from: [number, number] = [4, 0];  // where the third sheet comes from
  let to: [number, number] = [0, 4];    // where the upper one goes
  let tapeAt = 0;

  /** The nearest place in a direction from which a sheet no longer reaches into the picture. */
  const outside = (angle: number): [number, number] => {
    const [hx, hy] = plan.half, [cx, cy] = [-plan.home[0], -plan.home[1]];
    const c = Math.cos(angle), s = Math.sin(angle);
    let lo = 0, hi = 14;
    for (let i = 0; i < 24; i++) {
      const k = (lo + hi) / 2, x = cx + c * k, y = cy + s * k;
      if (Math.hypot(x - clamp(x, -hx, hx), y - clamp(y, -hy, hy)) < plan.radius + 0.12) lo = k; else hi = k;
    }
    return [cx + c * hi, cy + s * hi];
  };

  const still = (t: number) => Math.min(t, host.score.end);
  /** The score's pose of the lower sheet (0), the upper one (1), the one between (2). */
  const script = (i: number, time: number, out: PolarPose = { x: 0, y: 0, a: 0 }): PolarPose => {
    const s = host.score, t = still(time), x = -plan.home[0], y = -plan.home[1];
    if (i === 0) { out.x = plan.home[0]; out.y = plan.home[1]; out.a = 0; return out; }
    if (i === 1) {
      const k = at(s, 'leave', t);
      out.x = x + (to[0] - x) * k; out.y = y + (to[1] - y) * k;
      out.a = (at(s, 'turn', t) + 24 * k) * POLAR_RAD;
      return out;
    }
    const k = at(s, 'enter', t);
    out.x = from[0] + (x - from[0]) * k; out.y = from[1] + (y - from[1]) * k;
    out.a = (POLAR_START + at(s, 'spin', t)) * POLAR_RAD;
    return out;
  };

  const sim = new Sim<PolarHands>(polarHands({
    radius: () => plan.radius, half: () => plan.half,
    script: (i, t) => script(i, Math.min(t, host.score.hold)),
    iris: (t) => at(host.score, 'iris', Math.min(t, host.score.hold)),
    weight: () => host.opts.weight,
  }), host.input);
  let simKey = '';
  let shown: PolarPose[] = [];

  const mats = [0, 1, 2, 3].map(() => new Float32Array(16));
  const now = [0, 1, 2].map((): PolarPose => ({ x: 0, y: 0, a: 0 }));
  const poses = [0, 1, 2].map((): PolarPose => ({ x: 0, y: 0, a: 0 }));
  const SUB = 9;

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (['*', 'size', 'font', 'text', 'apart'].some((k) => changed.has(k))) {
        plan = polarPlan(host.width, host.height, o.size, o.apart);
        const lie = Math.atan2(-plan.home[1], -plan.home[0]) || (host.width >= host.height ? -0.3 : Math.PI / 2 - 0.3);
        from = outside(lie - 0.1);
        to = outside(lie + 1.35);
        tapeAt = (host.width >= host.height ? Math.PI : -Math.PI / 2) + 0.4 - Math.PI / 2;
        if (field) gl.deleteTexture(field.tex);
        field = null;
        const w = polarWord(o.text, o.font, plan, Math.min(host.width, host.height) * 0.8);
        letters = w?.letters ?? 1;
        if (w) { field = g.texture({ data: w.field, width: w.width, height: w.height, channels: 1 }); box = w.box; }
      }
      return Math.max(1, letters);
    },
    onInput: (t) => sim.forget(t),
    grab: (x, y) => shown.length > 0 && polarPick((x * 2 - 1) * plan.half[0], (1 - y * 2) * plan.half[1], shown, plan.radius) >= 0,
    draw({ t, clock }) {
      const { opts: o, score: s } = host;
      const key = JSON.stringify([o.weight, plan, s.hold, s.tracks]);
      if (key !== simKey) { simKey = key; sim.forget(0); }
      const open = o.shutter / 360 / 24;
      const hand = host.input.touches.length ? sim.at(clock) : null;
      const lead = clock - Math.floor(clock / POLAR_DT + 1e-6) * POLAR_DT;
      const top = t === clock ? s.end : s.hold;
      const mine = (i: number) => (i < 2 && hand?.sheets[i].owned ? hand.sheets[i] : null);
      const poseAt = (i: number, d: number, out: PolarPose) => {
        const q = mine(i);
        if (!q) return script(i, clamp(t + d, 0, top), out);
        out.x = q.x + q.vx * (d + lead); out.y = q.y + q.vy * (d + lead); out.a = q.a + q.va * (d + lead);
        return out;
      };
      for (let i = 0; i < 3; i++) poseAt(i, 0, now[i]);
      shown = [{ ...now[0] }, { ...now[1] }];

      /* What each sheet does to the light, averaged while the shutter is open. */
      const sweep = [0, 1, 2].map((i) => {
        const a = poseAt(i, -open / 2, poses[0]), b = poseAt(i, open / 2, poses[1]);
        return [b.x - a.x, b.y - a.y, Math.abs(b.a - a.a)];
      });
      for (const m of mats) m.fill(0);
      for (let k = 0; k < SUB; k++) {
        const d = ((k + 0.5) / SUB - 0.5) * open;
        for (let i = 0; i < 3; i++) polarFilm(poseAt(i, d, poses[2]).a, mats[i], 1 / SUB);
        polarDelay(poseAt(0, d, poses[2]).a + Math.PI / 4, o.waves, mats[3], 1 / SUB);
      }

      const iris = hand && hand.sheets.some((q) => q.owned) ? hand.iris : at(s, 'iris', t);
      const loop = ((t === clock ? t : clock) / s.end) * Math.PI * 2;
      const eye = [0.35 * Math.sin(loop) + 0.25, -1.9 + 0.22 * Math.cos(loop), 1 / POLAR_HIGH];
      const zoom = at(s, 'camera', t);
      const spot = (i: number) => [now[i].x, now[i].y, sweep[i][0], sweep[i][1]];
      const tape = (i: number) => [now[i].a, now[i].a + tapeAt, sweep[i][2], i ? POLAR_TAPE : -9];
      const dir = (i: number) => [Math.cos(now[i].a), Math.sin(now[i].a), Math.cos(now[i].a - 0.75), Math.sin(now[i].a - 0.75)];
      const red = linear(o.tape), thick = 0.004 + 0.03 * o.thick, curl = 0.05 + 0.18 * o.thick;
      g.blend('off');
      g.begin(null, null);
      light.use({
        halfs: plan.half, px: (2 * zoom) / Math.min(g.canvas.width, g.canvas.height), zoom, radius: plan.radius,
        // With nothing on top of it any more, the third sheet lies where the upper one lay.
        thick, curl, midZ: thick * (2.3 + 1.7 * clamp(at(s, 'leave', t) * 1.6)), expose_: 2.45 * o.exposure * (1 + 0.7 * iris), pane: o.pane, half_: POLAR_HALF, eye,
        low: spot(0), mid_: spot(2), top_: spot(1), lowD: dir(0), midD: dir(2), topD: dir(1), lowT: tape(0), midT: tape(2), topT: tape(1),
        lowM: mats[0], midM: mats[2], topM: mats[1], letterM: mats[3],
        field: field ?? blank, box, pin: [plan.home[0], plan.home[1], Math.cos(now[0].a), Math.sin(now[0].a)], hasWord: field ? 1 : 0, third: at(s, 'enter', t + open) > 0 ? 1 : 0, bright: 2.2 ** -Math.cos(2 * (now[1].a - now[0].a)),
        lamp: linear(o.lamp).slice(0, 3), tape: red.slice(0, 3).map((v) => -Math.log(1 - Math.min(0.985, v))),
      });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

export const polar = define({
  id: 'polar',
  params,
  score,
  mount,
  poster: 0.54,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3,
  say: (o) => o.text.replace(/\s*\n\s*/g, ' '),
});
