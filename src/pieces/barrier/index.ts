import {
  GL, Sim, at, clamp, color, curves, define, flag, font, linear, num, pick, quadVert, text,
  type Host, type Key, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { BARRIER_DT, barrierHand, type BarrierPose, type BarrierTable } from './hand';
import { barrierFrag } from './look';
import { barrierCells, barrierNeed, barrierPictures, barrierPrint, type BarrierSpec, type BarrierTone, type BarrierWay } from './print';

/**
 * Barrier: a barrier-grid print. Two pictures are cut into strips and laid side by side on one sheet of paper; nothing on it ever
 * moves. A film with black bars slides over it and its slits find one picture, then the other. While the film lies askew the flip
 * rolls through the word; square, a word stands. Then a second film, which carries the strips the bars had covered, locks onto the first.
 */
const params = {
  text: text('MOVE\nSTOP', '文字', { max: 80, multiline: true, hint: '每行是一張畫面，最多四行；停住時是最後一行' }),
  font: font('400 Impact, "Arial Narrow", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  paper: color('#f4f4f2', '亮色'),
  ink: color('#0a0a0a', '暗色', { hint: '也是柵條的顏色' }),
  grip: color('#f0240a', '握邊顏色', { hint: '會動的片的前緣' }),
  tone: pick('turn', '字與底', { turn: '輪流，最後亮字', back: '輪流，最後暗字', light: '都是亮字', dark: '都是暗字' }, { hint: '輪流：字翻面的時候，底也跟著反過來' }),
  way: pick('right', '片往哪裡推', { right: '往右', left: '往左', down: '往下', up: '往上' }, { hint: '往下、往上時柵條是橫的' }),
  lines: num(32, '柵條數', { min: 8, max: 120, step: 1, unit: '條', hint: '長邊排幾條；少：粗獷，多：細緻' }),
  stand: num(0.92, '停在哪裡', { min: 0.6, max: 1.04, step: 0.01, hint: '前緣最後停的位置，字排到這裡為止；再過去是沒解開的印刷' }),
  slack: num(1, '歪斜', { min: 0, max: 3, step: 0.1, unit: '格', hint: '片滑動時歪掉多少；翻面會斜斜捲過整個字，0 是整面一起翻' }),
  crawl: num(1.3, '翻面速度', { min: 0.3, max: 2, step: 0.1, unit: '面/秒', hint: '慢慢推的時候，每秒翻幾面' }),
  pair: flag(true, '第二張片', { hint: '帶著被柵條遮住的另一半，疊上去字就完整；關掉就停在條紋' }),
};

function score(o: Values<typeof params>): Score {
  const V = o.stand, n = barrierPictures(o.text, o.tone as BarrierTone).length;
  // A short push, a rest, one long run. It lands one round and one picture before the end.
  const push = 0.4, rest = push + 0.3, run = rest + 0.42, land = run + 0.4, square = land + 0.3;
  const beat = 1 / o.crawl, creep = square + 0.75, stop = creep + (n + 1) * beat - beat * 0.38, second = stop + 0.36, lock = second + 0.4;
  const hold = lock + 1.9, off = hold + 0.2, end = off + 0.8;
  // Every picture rolls in askew, squares up and is allowed to be read.
  const flips = Array.from({ length: n + 1 }, (_, i) => creep + i * beat), roll = beat * 0.62;
  const S = o.slack;
  return {
    tracks: {
      sheet: { label: '柵片位置', unit: '寬', count: 1, keys: [
        // The grip looks in first, then the push.
        { t: 0.05, v: -0.04, e: [0.3, 0, 0.2, 1] }, { t: 0.28, v: 0.008, e: curves.swing }, { t: push, v: -0.002, e: [0.5, 0, 0.2, 1] }, { t: rest, v: V * 0.26, e: 'linear' },
        { t: run, v: V * 0.275, e: [0.62, 0, 0.12, 1] }, { t: land, v: V, e: 'hold' },
        { t: off, v: V, e: [0.55, 0, 0.7, 0.6] }, { t: end - 0.04, v: -0.041 },
      ] },
      crawl: { label: '爬行', unit: '面', count: 1, keys: [
        { t: run, v: 0, e: [0.62, 0, 0.12, 1] }, { t: land, v: -(n + 1), e: 'hold' }, ...flips.flatMap((t, i): Key[] => [{ t, v: i - n - 1, e: [0.45, 0, 0.3, 1] }, { t: t + roll, v: i - n, e: 'hold' }]),
      ] },
      slant: { label: '歪斜', unit: '格', count: 1, keys: [
        { t: push, v: 0, e: curves.settle }, { t: rest, v: -0.8 * S, e: curves.swing }, { t: run + 0.2, v: 1.4 * S, e: curves.swing }, { t: land + 0.06, v: 0.5 * S, e: [0.4, 0, 0.2, 1.3] }, { t: square, v: 0, e: 'hold' },
        ...flips.flatMap((t, i): Key[] => [{ t, v: 0, e: [0.3, 0, 0.4, 1] }, { t: t + roll * 0.45, v: i % 2 ? -S : S, e: [0.5, 0, 0.3, 1] }, { t: t + roll, v: 0, e: 'hold' }]),
      ] },
      second: { label: '第二張片', unit: '寬', count: 1, keys: [
        { t: second, v: -0.04, e: [0.5, 0, 0.16, 1] }, { t: lock, v: V, e: 'hold' }, { t: off - 0.08, v: V, e: [0.5, 0, 0.7, 0.55] }, { t: end - 0.1, v: 2.2 },
      ] },
      knock: { label: '撞上', unit: '面', count: 1, keys: [
        { t: lock - 0.02, v: 0, e: curves.toss }, { t: lock + 0.05, v: 0.5, e: curves.swing }, { t: lock + 0.16, v: -0.16, e: curves.swing }, { t: lock + 0.28, v: 0, e: 'hold' },
        { t: hold + 0.02, v: 0, e: curves.swing }, { t: off - 0.08, v: -1, e: 'hold' }, { t: off + 0.3, v: 0 },
      ] },
      breath: { label: '呼吸', count: 1, keys: [{ t: lock + 0.3, v: 0, e: curves.swing }, { t: lock + 0.7, v: 1, e: 'hold' }, { t: hold - 0.5, v: 1, e: curves.swing }, { t: hold - 0.14, v: 0 }] },
    },
    marks: [{ t: push, label: '推' }, { t: run, label: '衝' }, { t: square, label: '擺正' }, { t: stop, label: '停' }, { t: lock, label: '疊上' }, { t: off, label: '分開' }],
    hold,
    end,
  };
}

const BARRIER_LONG = 1.16; // length of a sheet, in stages

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const look = g.program(quadVert, barrierFrag);
  const paper = document.createElement('canvas'), whole = document.createElement('canvas');
  let print: Tex | null = null, last: Tex | null = null;
  let made = '';
  let fonts = 0;
  let cells = 1;
  let strip = 4, pictures = 2;

  const width = () => Math.max(1, Math.round(host.width * host.dpr));
  const height = () => Math.max(1, Math.round(host.height * host.dpr));
  const lying = () => host.opts.way === 'right' || host.opts.way === 'left';
  const turned = () => host.opts.way === 'left' || host.opts.way === 'up';
  /** The way the sheets slide, in device pixels. */
  const long = () => (lying() ? width() : height());
  const make = () => {
    const o = host.opts, W = width(), H = height();
    const key = JSON.stringify([o.text, o.font, o.tone, o.way, o.lines, o.stand, W, H, fonts]);
    if (key === made) return;
    made = key;
    const spec: BarrierSpec = { text: o.text, font: o.font, way: o.way as BarrierWay, tone: o.tone as BarrierTone, gap: 0.022, stand: o.stand };
    const most = Math.max(W, H), all = barrierCells(spec, W, H);
    pictures = barrierPictures(o.text, spec.tone).length;
    // Strips are whole device pixels, so the print is exact at any size; a slit is never a hairline.
    strip = Math.max(4, Math.round(most / (Math.max(o.lines, barrierNeed(all, lying(), most)) * pictures)));
    cells = all.length;
    barrierPrint(paper, whole, W, H, spec, all, strip, guard());
    if (print) gl.deleteTexture(print.tex);
    if (last) gl.deleteTexture(last.tex);
    print = g.texture(paper, { linear: false, flip: true });
    last = g.texture(whole, { flip: true });
  };

  /** One picture further, in stages. */
  const step = () => strip / long();
  /** A hair on each side of a slit, so that a word stands without a trace of its neighbour. */
  const guard = () => Math.max(1, Math.round(strip * 0.08));
  /** How far the second sheet laps over the slits: the word stays closed while it breathes. */
  const lap = () => Math.max(1, Math.round((strip - 2 * guard()) * 0.24));
  const home = () => Math.round(host.opts.stand * long()) / long();
  /** 0.04 before the edge of the stage always means: grip and all just out of sight, however wide it is. */
  const outside = (v: number) => (v < 0 && v > -0.0411 ? (v / 0.04) * (step() * (pictures + 1) + 0.012) : v);
  const place = (v: number) => outside(v) + home() - host.opts.stand;
  const script = (time: number): BarrierPose => {
    const s = host.score, t = Math.min(time, s.end);
    // The hidden grating slides a little under the closed word: only the red edge tells.
    const b = at(s, 'breath', t) * ((lap() - 0.5) / long());
    return {
      x: place(at(s, 'sheet', t)) + at(s, 'crawl', t) * step() + (host.opts.pair ? b * (0.5 - 0.5 * Math.cos((t - s.hold) * 5.4)) : 0),
      y: host.opts.pair ? place(at(s, 'second', t)) + at(s, 'knock', t) * step() : -0.2,
      slant: at(s, 'slant', t),
    };
  };
  const sim = new Sim<BarrierTable>(barrierHand({
    script: (t) => script(Math.min(t, host.score.hold)),
    home,
    step,
    along: (x, y) => {
      // A finger on a phone scrolls the page up and down, so pulling sideways moves a blind as well.
      const a = lying() ? x : y;
      return (turned() ? -a : a) + (lying() ? 0 : (x * host.width) / host.height);
    },
    across: (x, y) => (lying() ? 1 - 2 * y : 2 * x - 1),
    slack: () => host.opts.slack,
    pair: () => host.opts.pair,
  }), host.input);
  let simKey = '';

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (changed.has('font')) fonts++;
      make();
      return Math.max(1, cells);
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock }) {
      const { opts: o, score: s } = host;
      make();
      const L = long(), pitch = strip * pictures;
      const key = JSON.stringify([o.stand, o.way, o.pair, o.slack, L, host.height, pitch, s]);
      if (key !== simKey) { simKey = key; sim.forget(0); }
      const hand = host.input.touches.length ? sim.at(clock) : null;
      const open = 1 / 48, top = t === clock ? s.end : s.hold;
      let a: BarrierPose, b: BarrierPose;
      if (hand?.owned) {
        const late = clock - Math.floor(clock / BARRIER_DT + 1e-6) * BARRIER_DT;
        const pose = (q: number): BarrierPose => ({ x: hand.x + hand.v * q, y: hand.y + hand.w * q, slant: hand.slant + hand.turn * q });
        a = pose(late - open / 2); b = pose(late + open / 2);
      } else { a = script(clamp(t - open / 2, 0, top)); b = script(clamp(t + open / 2, 0, top)); }
      const edge = Math.round(home() * L), slit = strip - 2 * guard();
      // Where the slits lie behind the edge: over the last picture when the edge is home.
      const start = (((pictures - 1) * strip + guard() - edge) % pitch + pitch) % pitch;
      const seen = Math.max(a.y, b.y) * L > -pitch && Math.min(a.y, b.y) < 1 + BARRIER_LONG;
      const steps = seen ? clamp(Math.ceil(Math.abs(b.y - a.y) * L / 2.5), 1, 16) : 1;
      const sign = turned() ? -1 : 1, off = (v: number) => (v * pitch) / 2;
      g.blend('off');
      g.begin(null, null);
      look.use({
        print_: print!, whole_: last!,
        axis: lying() ? [sign, 0, turned() ? L : 0, height() / 2] : [0, -sign, turned() ? 0 : L, width() / 2],
        one: [a.x * L, (b.x - a.x) * L, off(a.slant), off(b.slant - a.slant)],
        two: [a.y * L, (b.y - a.y) * L, 0, 0],
        rule: [pitch, start, slit, lap()],
        size: [BARRIER_LONG * L, pitch, edge, steps],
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
  poster: 0.86,
  // One fetch per pixel: there is never a reason to draw it smaller than the screen.
  least: () => 2,
  ratio: 0.55,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3.4,
  say: (o) => o.text.replace(/\s*\n\s*/g, ' '),
});
