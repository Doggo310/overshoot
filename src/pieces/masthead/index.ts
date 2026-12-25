import {
  Sim, at, clamp, color, curves, define, font, media, mediaKit, mix, num, rgba, scrollKit, scrollParams, smooth, text,
  type CommonOptions, type Ease, type Host, type Key, type Renderer, type Score, type Values,
} from '../../core';
import { mastForget } from './letters';
import { mastPlan, type MastPage } from './page';
import { mastEdge, mastLine, mastScene, type MastInk, type MastState } from './scene';

/**
 * Masthead: a cover whose title carries the page. What arrives presses it flat, the contents are drawn up into the
 * line beside it, and what is left is the running head.
 *
 * letters.ts sets any font in any proportion without its strokes changing weight, page.ts measures the cover and the
 * page after it, scene.ts draws one instant, and the score below says when.
 */
const params = {
  ...scrollParams,
  text: text('OFFCUT', '刊名', { max: 60, multiline: true, hint: '一到三行，每行撐滿版面寬度；換行分行' }),
  meta: text('No. 14 | Winter 2026 | What is left when things are made', '刊頭資訊', { max: 160, hint: '用 | 分開，最多五項；最後一項排在目錄上方' }),
  items: text('Kerf | 8\nSwarf | 22\nSelvedge | 36\nSprue | 51\nChaff | 64', '目錄', { max: 400, multiline: true, hint: '一行一項：名稱 | 頁碼。頁碼可省略，最多八項' }),
  here: num(1, '目前在第幾項', { min: 1, max: 8, step: 1, hint: '紅色的那一項，也是內文的標題' }),
  body: text(
    'A table-saw blade is 3.2 millimetres wide, and so is the slot it leaves. The slot is called the kerf. Thirty cuts, and 96 millimetres of the board are on the floor. A bandsaw asks for one millimetre. A Japanese pull saw, which cuts on the stroke that stretches the blade, makes do with half.\nThis issue follows what stays behind when a thing is finished: dust, turnings, the edge of the cloth, the plastic tree the parts were snapped from. Most of it has a name. Some of it has a price.',
    '內文', { max: 1600, multiline: true, hint: '寬版面排兩欄，窄版面一欄；放不下時先縮照片，再收在最後一行' },
  ),
  picture1: media('', '圖一'),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '刊名字體'),
  small: font('400 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '內文字體'),
  give: num(0.5, '彈性', { min: 0, max: 1, hint: '刊名受壓時頂回來多少、鬆手時衝過頭多少、壓下來的那頁歪多少' }),
  stay: num(1, '停留', { min: 0.4, max: 2.5, step: 0.05, unit: '×', hint: '封面、滿版照片和內文各停多久' }),
  ground: color('#0a0a0a', '底色', { hint: '字的黑白會跟著底色換' }),
  red: color('#f0240a', '紅'),
};
type Options = Values<typeof params> & CommonOptions;

const mastRows = (o: { items: string }) => o.items.split('\n').filter((l) => l.replace(/[|｜].*/, '').trim()).slice(0, 8).length;

function score(o: Options, units: number): Score {
  const g = o.give, n = mastRows(o), k: Record<string, Key[]> = {};
  const on = (id: string, t: number, v: number, e?: Ease) => { (k[id] ??= [{ t: 0, v: 0, e: 'hold' }]).push(e ? { t, v, e } : { t, v }); };
  const lean = Math.min(1.4, g * 2);
  // The first blow. The title holds, and pushes back.
  const a = 1.3 * o.stay;
  on('load', a, 0, [0.5, 0, 0.3, 1]);
  on('load', a + 0.2, 0.34, [0.3, 0, 0.35, 1]);
  on('load', a + 0.48, 0.34 - 0.13 * g, [0.4, 0, 0.6, 1]);
  on('load', a + 0.66, 0.32 - 0.03 * g, 'hold');
  on('tilt', a - 0.02, 0, [0.4, 0, 0.3, 1]);
  on('tilt', a + 0.2, -1.5 * lean, [0.4, 0, 0.4, 1]);
  on('tilt', a + 0.5, 0.5 * lean, [0.4, 0, 0.4, 1]);
  on('tilt', a + 0.68, 0.3 * lean, 'hold');
  // The second. It gives.
  const b = a + 0.8;
  on('load', b, 0.32 - 0.03 * g, [0.62, 0, 0.24, 1]);
  on('load', b + 0.34, 0.9, [0.3, 0, 0.5, 1]);
  on('load', b + 0.62, 0.87, [0.5, 0, 0.3, 1]);
  on('tilt', b, 0.3 * lean, [0.5, 0, 0.3, 1]);
  on('tilt', b + 0.2, 1.3 * lean, [0.4, 0, 0.3, 1]);
  on('tilt', b + 0.42, 0, 'hold');
  // The contents are drawn up, one line after the other, and push the title aside; then it lets go of the margin.
  const c = b + 0.36, drawn = c + 0.14 * n + 0.1;
  on('roll', c, 0, [0.35, 0, 0.45, 1]);
  on('roll', drawn, n, 'hold');
  const snap = drawn - 0.06;
  on('narrow', snap, 0, [0.6, 0, 0.2, 1]);
  on('narrow', snap + 0.26, 1 + 0.1 * g, [0.4, 0, 0.4, 1]);
  on('narrow', snap + 0.5, 1, 'hold');
  on('load', snap + 0.24, 1 + 0.02 * g, [0.4, 0, 0.4, 1]);
  on('load', snap + 0.5, 1, 'hold');
  on('open', drawn - 0.12, 0, [0.7, 0, 0.16, 1]);
  on('open', drawn + 0.52, 1, 'linear');
  on('rule', snap + 0.2, 0, [0.7, 0, 0.14, 1]);
  on('rule', snap + 0.72, 1, 'hold');
  // The next slab: the picture gives way, and the lines come to lie on each other.
  const d = drawn + 0.52 + 1.05 * o.stay;
  on('lead', d, 0, [0.62, 0, 0.2, 1]);
  on('lead', d + 0.55, 1 + 0.03 * g, [0.4, 0, 0.4, 1]);
  on('lead', d + 0.82, 1, 'hold');
  on('tilt', d, 0, 'hold');
  on('tilt', d + 0.001, 0.9 * lean, [0.5, 0, 0.3, 1]);
  on('tilt', d + 0.6, 0, 'hold');
  on('stack', d + 0.22, 0, [0.3, 0.5, 0.2, 1]);
  on('stack', d + 0.74, 1, 'hold');
  const read = d + 1.05, hold = read + 1.8 * o.stay;
  // The weight is taken away: everything drops, the line runs out to both margins, and the title springs open.
  const out = hold + 0.05;
  on('open', out, 2, [0.5, 0, 0.5, 1]);
  on('open', out + 0.1, 1, [0.6, 0, 0.3, 1]);
  on('open', out + 0.42, 0);
  on('rule', out, 1, [0.6, 0, 0.2, 1]);
  on('rule', out + 0.3, 0);
  on('lead', out + 0.02, 1, curves.gather);
  on('lead', out + 0.42, 0);
  on('stack', out + 0.45, 1, 'hold');
  on('stack', out + 0.46, 0);
  on('roll', out + 0.3, n, [0.5, 0, 0.6, 1]);
  on('roll', out + 0.68, 0);
  on('narrow', out + 0.34, 1, [0.6, 0, 0.2, 1]);
  on('narrow', out + 0.62, 0);
  on('load', out + 0.5, 1, [0.55, 0, 0.2, 1]);
  on('load', out + 0.8, -0.05 * g, [0.4, 0, 0.4, 1]);
  on('load', out + 1, 0.012 * g, [0.4, 0, 0.4, 1]);
  on('load', out + 1.16, 0);
  for (const id in k) k[id].sort((x, y) => x.t - y.t);
  return {
    tracks: {
      load: { label: '壓力', count: 1, keys: k.load },
      tilt: { label: '傾斜', unit: '°', count: 1, keys: k.tilt },
      roll: { label: '目錄收成導覽', unit: '項', count: 1, keys: k.roll },
      narrow: { label: '刊名收窄', count: 1, keys: k.narrow },
      open: { label: '照片', count: 1, keys: k.open },
      rule: { label: '紅線', count: 1, keys: k.rule },
      lead: { label: '內文頁', count: 1, keys: k.lead },
      stack: { label: '逐行落定', each: 0.028, count: units, keys: k.stack },
    },
    marks: [{ t: a + 0.2, label: '第一下' }, { t: b + 0.34, label: '壓扁' }, { t: snap + 0.26, label: '歸位' }, { t: drawn + 0.52, label: '滿版' }, { t: d, label: '內文' }],
    hold,
    end: out + 1.25,
  };
}

/** Reading gets more of the way than moving: the parts of the score in which nothing much happens are stretched. */
function pace(share: number, s: Score): number {
  const N = 160, step = s.hold / N, ways = Object.values(s.tracks).map(({ keys }) => keys);
  let sum = 0;
  const cost = Array.from({ length: N }, (_, i): number => {
    const t = (i + 0.5) * step;
    const busy = ways.some((keys) => keys.some((q, j) => j > 0 && q.t > t && keys[j - 1].t <= t && keys[j - 1].e !== 'hold' && Math.abs(q.v - keys[j - 1].v) / (q.t - keys[j - 1].t) > 0.4 + (Math.abs(q.v) > 1.5 ? 0.3 : 0)));
    return busy ? 1 : 0;
  });
  const moving = cost.reduce((a, b) => a + b, 0), rest = N - moving;
  if (!moving || !rest) return share;
  const want = share * N;
  for (let i = 0; i < N; i++) {
    const w = cost[i] ? (0.42 * N) / moving : (0.58 * N) / rest;
    if (sum + w >= want) return (i + (want - sum) / w) / N;
    sum += w;
  }
  return 1;
}

/** A hand on the running head: how far the line has been pulled, as a share of its way, and how fast it goes. */
interface MastHand { d: number; v: number; down: boolean; from: number; y: number }
const MAST_DT = 1 / 240;

/** The page as the hand has it: pulled down, the cover comes back; pushed up from the cover, the title gives. */
function mastPull(s: MastState, d: number): MastState {
  if (Math.abs(d) < 1e-4) return s;
  if (d < 0) return { ...s, load: s.load + (1.03 - Math.min(1.03, s.load)) * (1 - Math.exp(d * 1.5)) };
  const u = clamp(d / Math.max(0.12, s.load)), past = Math.max(0, d - s.load);
  return {
    ...s,
    load: s.load * (1 - u) - 0.07 * Math.tanh(past * 2.5),
    narrow: s.narrow * (1 - smooth(0.02, 0.4, u)),
    rule: s.rule * (1 - smooth(0, 0.22, u)),
    roll: s.roll * (1 - smooth(0.04, 0.6, u)),
    open: Math.min(1, s.open) * (1 - smooth(0.45, 1, u)),
    lead: s.lead * (1 - smooth(0.1, 0.85, u)),
  };
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const canvas = host.canvas(), out = canvas.getContext('2d')!;
  const sheet = document.createElement('canvas').getContext('2d')!;
  let page!: MastPage, ink!: MastInk;
  let lineNow = 0;

  // A finger on the running head pulls it. Anywhere else, and as long as the cover stands, it scrolls the page.
  const handle = document.createElement('div');
  handle.style.cssText = 'position:absolute;left:0;right:0;top:0;height:0;touch-action:none;';
  host.root.append(handle);
  handle.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || !e.isTrusted) return;
    e.stopPropagation();
    // The stage would take a vertical finger for scrolling; here it is certain that it is not.
    handle.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: e.pointerId, pointerType: 'mouse', isPrimary: e.isPrimary, clientX: e.clientX, clientY: e.clientY, button: 0, buttons: 1 }));
  });

  const script = (t: number): MastState => {
    const s = host.score, v = (id: string) => at(s, id, t);
    return { load: v('load'), narrow: v('narrow'), roll: v('roll'), open: v('open'), rule: v('rule'), lead: v('lead'), tilt: v('tilt'), stack: (row) => at(s, 'stack', t, row) };
  };
  const hand = () => new Sim<MastHand>({
    dt: MAST_DT, every: 60,
    init: () => ({ d: 0, v: 0, down: false, from: 0, y: 0 }),
    clone: (s) => ({ ...s }),
    advance(s, t, input) {
      const q = input.at(t);
      if (q.down && !s.down) { s.y = q.y; s.from = s.d; }
      s.down = q.down;
      const was = s.d;
      if (s.down) {
        s.d += (s.from + ((q.y - s.y) * page.H) / (page.line - page.strip) - s.d) * (1 - Math.exp(-MAST_DT / 0.02));
        s.v += ((s.d - was) / MAST_DT - s.v) * (1 - Math.exp(-MAST_DT / 0.04));
      } else {
        s.v += (-s.d * 210 - s.v * mix(26, 12, host.opts.give)) * MAST_DT;
        s.d += s.v * MAST_DT;
      }
    },
  }, host.input);
  let sim = hand();
  const state = (t: number, clock: number) => mastPull(script(t), host.input.touches.length ? sim.at(clock).d : 0);

  return {
    layout(changed) {
      const o = host.opts, { width: W, height: H } = host;
      const all = changed.has('*'), any = (...keys: string[]) => all || keys.some((q) => changed.has(q));
      if (any('font', 'small', 'text', 'items', 'meta', 'body')) { host.needFont(o.font, `${o.text}${o.items}A`); host.needFont(o.small, `${o.meta}${o.items}${o.body}…`); }
      if (changed.has('font')) mastForget(o.font);
      if (any('size', 'font', 'small', 'text', 'items', 'meta', 'body', 'here')) { page = mastPlan(o, W, H); sim = hand(); }
      if (any('ground', 'red', 'font', 'small')) {
        const [r, g, b] = rgba(o.ground), dark = r * 0.3 + g * 0.59 + b * 0.11 < 0.52;
        const tone = (a: number) => (dark ? `rgba(244,244,242,${a})` : `rgba(10,10,10,${a})`);
        ink = { ground: o.ground, red: o.red, ink: dark ? '#f4f4f2' : '#0a0a0a', soft: tone(0.66), hair: tone(0.3), font: o.font, small: o.small };
      }
      host.plate('picture1', W * 1.1, (H - page.strip) * 1.1);
      return Math.max(1, Math.ceil(Math.max(0, ...page.lines.map((l) => l.order)) + 1));
    },
    draw({ t, clock, still, quality }) {
      const { width: W, height: H } = host, dot = canvas.width / W;
      const picture = host.plate('picture1', W * 1.1, (H - page.strip) * 1.1).canvas;
      const now = state(t, clock);
      lineNow = mastLine(page, now);
      if (now.load > 0.9) handle.style.height = `${Math.max(44, lineNow + 6)}px`; else handle.style.height = '0';
      // Half a frame of open shutter, for a film. Somebody who scrolls and stops wants a sharp page.
      const open = host.scrolled ? 0 : 1 / 60, before = open ? state(Math.max(0, t - open), Math.max(0, clock - open)) : now;
      const wide = (s: MastState) => page.W * (1 - clamp(s.narrow)) * 0.5, window = (s: MastState) => (page.W - page.cropR) * clamp(s.open);
      const way = Math.max(Math.abs(lineNow - mastLine(page, before)), Math.abs(mastEdge(page, now) - mastEdge(page, before)), Math.abs(wide(now) - wide(before)), Math.abs(window(now) - window(before)), Math.abs(now.roll - before.roll) * (page.W - page.listX) * 0.7) * dot;
      const taps = way < 1.2 ? 1 : Math.min(Math.ceil(way / (still ? 2 : 5)) + 1, still ? 24 : Math.round(3 + 5 * quality));
      if (taps === 1) return mastScene(out, dot, page, now, ink, picture);
      if (sheet.canvas.width !== canvas.width || sheet.canvas.height !== canvas.height) { sheet.canvas.width = canvas.width; sheet.canvas.height = canvas.height; }
      out.setTransform(1, 0, 0, 1, 0, 0);
      for (let i = 0; i < taps; i++) {
        const back = (open * i) / (taps - 1);
        mastScene(sheet, dot, page, i ? state(Math.max(0, t - back), Math.max(0, clock - back)) : now, ink, picture);
        out.globalAlpha = 1 / (i + 1);
        out.drawImage(sheet.canvas, 0, 0);
      }
      out.globalAlpha = 1;
    },
    grab: (_, y) => y * host.height < lineNow + 26,
    onInput: (t) => sim.forget(t),
  };
}

export const masthead = define({
  id: 'masthead',
  params,
  score,
  mount,
  media: mediaKit,
  scroll: scrollKit,
  pace,
  poster: 0,
  ratio: 0.625,
  interactive: 'press',
  settle: 1.4,
  say: (o) => [o.text.replace(/\n/g, ' '), o.meta.replace(/\s*[|｜]\s*/g, ', '), o.items.replace(/\s*[|｜]\s*/g, ', '), o.body].map((s) => s.trim()).filter(Boolean).join('\n'),
});
