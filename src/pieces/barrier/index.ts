import {
  GL, Sim, at, clamp, color, curves, define, font, linear, num, pick, quadVert, text,
  type Host, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { BARRIER_DT, barrierHand, type BarrierHand } from './hand';
import { barrierFrag } from './look';
import { barrierDrums, barrierFaces, barrierNeed, barrierOpen, barrierPrint, type BarrierSpec } from './print';

/**
 * Barrier: a barrier-grid print. Six pictures of a turning word are cut into strips and laid side by side on one sheet
 * of paper; nothing on it ever moves. A sheet with black bars slides over it, its slits show one picture at a time,
 * and that is all the animation there is: every frame follows from where the sheet lies.
 */
const params = {
  text: text('MOVE\nSTOP', '文字', { max: 60, multiline: true, hint: '每行是一個面，滑動時輪流翻出來；停住時是最後一行' }),
  font: font('400 Impact, "Arial Narrow", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  paper: color('#f4f4f2', '亮色'),
  ink: color('#0a0a0a', '暗色', { hint: '底色，也是柵條的顏色' }),
  grip: color('#f0240a', '握邊顏色', { hint: '會動的那張片的前緣' }),
  act: pick('roll', '翻法', { roll: '上下滾', turn: '左右轉', pass: '往上推' }),
  print: pick('light', '印法', { light: '字亮', dark: '底亮' }, { hint: '底亮：字是黑的，從一片亮線裡空出來' }),
  depth: num(0.5, '縱深', { min: 0, max: 1.2, step: 0.05, hint: '滾和轉到一半時，遠的那邊縮多少；0 是平的' }),
  phases: num(8, '格數', { min: 4, max: 12, step: 1, unit: '格', hint: '印刷品裡交錯幾張畫面；越多越順，也越暗' }),
  lines: num(36, '柵條數', { min: 16, max: 90, step: 1, unit: '條', hint: '長邊排幾條；少：粗獷，多：細緻' }),
  stand: num(0.92, '停在哪裡', { min: 0.6, max: 1.04, step: 0.01, unit: '寬', hint: '紅邊最後停的位置，字排到這裡為止；右邊還是沒解開的印刷' }),
  crawl: num(1.5, '爬行速度', { min: 0.4, max: 3, step: 0.1, unit: '圈/秒', hint: '慢下來的時候，字每秒翻幾圈' }),
  moire: num(8, '第二張的差距', { min: 2, max: 25, step: 1, unit: '%', hint: '退場那張片的柵距差多少；越小，波紋越大' }),
};

function score(o: Values<typeof params>): Score {
  const V = o.stand;
  const p1 = V * 0.36, p2 = V * 0.7;
  const in1 = 0.84, out1 = in1 + 0.86, in2 = out1 + 0.34, out2 = in2 + 0.85, in3 = out2 + 0.36, stop = in3 + 0.92;
  const flip = stop + 1, back = flip + 0.5, hold = back + 1.1;
  const cross = hold + 0.06, over = cross + 0.42, part = over + 0.72, end = part + 0.56;
  return {
    tracks: {
      sheet: { label: '柵片位置', unit: '寬', count: 1, keys: [
        // The grip looks in first, then the push.
        { t: 0.06, v: -0.04, e: [0.3, 0, 0.2, 1] }, { t: 0.34, v: 0.006, e: curves.swing }, { t: 0.46, v: -0.002, e: [0.5, 0, 0.2, 1] }, { t: in1, v: p1, e: 'hold' },
        { t: out1, v: p1, e: [0.6, 0, 0.2, 1] }, { t: in2, v: p2, e: 'hold' },
        { t: out2, v: p2, e: [0.6, 0, 0.2, 1] }, { t: in3, v: V, e: 'hold' },
        { t: part, v: V, e: [0.6, 0, 0.62, 0.75] }, { t: end - 0.03, v: 2.18 },
      ] },
      // Under the pushes it never quite stands still, until it does. A round is one pitch: every line once.
      crawl: { label: '爬行', unit: '圈', count: 1, keys: [
        { t: 0.46, v: 0, e: [0.5, 0, 0.2, 1] }, { t: in1, v: -o.crawl * (stop - in1), e: 'linear' }, { t: stop, v: 0 },
      ] },
      nudge: { label: '停住後的滑動', unit: '格', count: 1, keys: [
        { t: stop, v: 0, e: curves.toss }, { t: stop + 0.07, v: 0.8, e: curves.swing }, { t: stop + 0.2, v: -0.22, e: curves.swing }, { t: stop + 0.34, v: 0, e: 'hold' },
        { t: flip, v: 0, e: [0.6, 0, 0.3, 1] }, { t: flip + 0.2, v: -o.phases / 2, e: 'hold' },
        { t: back, v: -o.phases / 2, e: [0.6, 0, 0.3, 1] }, { t: back + 0.2, v: 0.3, e: curves.swing }, { t: back + 0.36, v: 0 },
      ] },
      breath: { label: '顫動', count: 1, keys: [
        { t: stop + 0.3, v: 0, e: curves.swing }, { t: stop + 0.7, v: 1, e: curves.swing }, { t: flip, v: 0, e: 'hold' },
        { t: back + 0.4, v: 0, e: curves.swing }, { t: back + 0.75, v: 1, e: curves.swing }, { t: hold, v: 0 },
      ] },
      second: { label: '第二張片', unit: '寬', count: 1, keys: [
        { t: cross, v: 1.04, e: [0.45, 0, 0.2, 1] }, { t: over, v: 0.05, e: 'hold' }, { t: part - 0.05, v: 0.05, e: [0.6, 0, 0.62, 0.75] }, { t: end - 0.08, v: -1.16 },
      ] },
      // It creeps on by less than two bars, and its waves run across the whole stage.
      wave: { label: '波紋', unit: '圈', count: 1, keys: [{ t: over - 0.12, v: 2, e: 'linear' }, { t: part + 0.1, v: 0 }] },
    },
    marks: [{ t: 0.46, label: '推' }, { t: stop, label: '停' }, { t: flip, label: '滑半圈' }, { t: cross, label: '第二張' }, { t: part, label: '抽走' }],
    hold,
    end,
  };
}

const BARRIER_LONG = 1.14; // length of a sheet, in stage widths

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const look = g.program(quadVert, barrierFrag);
  const paper = document.createElement('canvas');
  let print: Tex | null = null;
  let made = '';
  let fonts = 0;
  let drums = 1;
  let strip = 4;

  const width = () => Math.max(1, Math.round(host.width * host.dpr));
  const height = () => Math.max(1, Math.round(host.height * host.dpr));
  const make = () => {
    const o = host.opts, W = width(), H = height();
    const key = JSON.stringify([o.text, o.font, o.act, o.depth, o.phases, o.lines, o.stand, W, H, fonts]);
    if (key === made) return;
    made = key;
    const spec: BarrierSpec = { text: o.text, font: o.font, act: o.act as BarrierSpec['act'], phases: o.phases, depth: o.depth, gap: 0.022, stand: o.stand };
    const long = Math.max(W, H), row = barrierDrums(spec, W, H);
    // Strips are whole device pixels, so the print is exact at any size; a slit is never a hairline.
    strip = Math.max(Math.ceil(2 / barrierOpen(o.text, o.phases)), Math.round(long / (Math.max(o.lines, barrierNeed(row, long)) * o.phases)));
    drums = row.length;
    barrierPrint(paper, W, H, spec, row, strip);
    if (print) gl.deleteTexture(print.tex);
    print = g.texture(paper, { linear: false, flip: true });
  };

  /** Slits to stage widths. */
  const slit = () => strip / width();
  /** 0.04 before the edge of the stage always means: grip and all just out of sight, however wide it is. */
  const outside = (v: number) => (v < 0 && v > -0.041 ? (v / 0.04) * (slit() * host.opts.phases + 0.01) : v);
  const script = (time: number) => {
    const s = host.score, t = Math.min(time, s.end);
    const b = at(s, 'breath', t) * 0.45;
    const shake = b * (0.62 * Math.sin(t * 7.1) + 0.38 * Math.sin(t * 12.7 + 1));
    return outside(at(s, 'sheet', t)) + (at(s, 'crawl', t) * host.opts.phases + at(s, 'nudge', t) + shake) * slit();
  };
  const cross = (t: number) => 1 - outside(1 - at(host.score, 'second', t)) + at(host.score, 'wave', t) * host.opts.phases * slit();
  const sim = new Sim<BarrierHand>(barrierHand({
    script: (t) => script(Math.min(t, host.score.hold)),
    home: () => host.opts.stand,
    step: () => (slit() * host.opts.phases) / barrierFaces(host.opts.text, host.opts.phases),
  }), host.input);
  let simKey = '';

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (changed.has('font')) fonts++;
      make();
      return Math.max(1, drums);
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock }) {
      const { opts: o, score: s } = host;
      make();
      const W = width(), n = o.phases, pitch = strip * n;
      const key = JSON.stringify([o.stand, W, n, s]);
      if (key !== simKey) { simKey = key; sim.forget(0); }
      const hand = host.input.touches.length ? sim.at(clock) : null;
      const open = 1 / 48, top = t === clock ? s.end : s.hold;
      let a: number, b: number;
      if (hand?.owned) {
        const x = hand.x + hand.v * (clock - Math.floor(clock / BARRIER_DT + 1e-6) * BARRIER_DT);
        a = x - (hand.v * open) / 2; b = x + (hand.v * open) / 2;
      } else { a = script(clamp(t - open / 2, 0, top)); b = script(clamp(t + open / 2, 0, top)); }
      // The slits are ruled on the sheet so that the last line shows when the grip is where it stops.
      const faces = barrierFaces(o.text, n);
      const rule = (x: number) => ((x - o.stand) * W) / pitch + (faces - 1) / faces;
      const u = rule(a);
      const pitch2 = pitch * (1 + o.moire / 100);
      const c = cross(clamp(t - open / 2, 0, top)), d = cross(clamp(t + open / 2, 0, top));
      const grip = pitch;
      g.blend('off');
      g.begin(null, null);
      look.use({
        print_: print!, flip: o.print === 'dark' ? 1 : 0,
        one: [pitch, u - Math.floor(u), rule(b) - u, barrierOpen(o.text, n) / n],
        oneAt: [(a - BARRIER_LONG) * W, a * W, (b - a) * W, grip],
        two: [pitch2, ((c * W) / pitch2) % 1, ((d - c) * W) / pitch2, 0.5], // bars half as wide as its pitch: light and dark waves of equal width
        twoAt: [c * W, (c + BARRIER_LONG) * W, (d - c) * W, grip],
        paper: linear(o.paper).slice(0, 3), ink: linear(o.ink).slice(0, 3), grip: linear(o.grip).slice(0, 3),
      });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

export const barrier = define({
  id: 'barrier',
  params,
  score,
  mount,
  poster: 0.7,
  // One fetch per pixel: there is never a reason to draw it smaller than the screen.
  least: () => 2,
  ratio: 0.55,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3,
  say: (o) => o.text.replace(/\s*\n\s*/g, ' '),
});
