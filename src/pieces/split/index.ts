import {
  Sim, clamp, color, define, font, layoutText, media, mediaKit, num, rgba, scrollKit, scrollParams, text, trackSpan,
  type CommonOptions, type Ease, type Host, type Key, type Plate, type Renderer, type Score, type Values,
} from '../../core';
import { splitAimed, splitDevelop, type SplitPicture } from './lens';
import { splitCast, splitPlan, splitStage, type SplitEdge, type SplitHold, type SplitPanel, type SplitPlan, type SplitStage } from './plan';
import { splitFont, splitForget, splitSet, splitTrack } from './words';

/**
 * Split: one picture is cut into windows that look at it from different distances. The windows multiply, say the same
 * thing twelve times, line up into another picture, and one of them runs through all the others.
 *
 * plan.ts is the page: rows that are always full, so whatever opens or is dragged takes its room from its neighbours.
 * lens.ts places a picture behind a window, words.ts finds the cut of the type that fills a panel.
 */
const params = {
  ...scrollParams,
  items: text('MEANWHILE\nTHE SAME\nSUN\nELSEWHERE', '句子', { max: 160, multiline: true, hint: '一行一格，照順序說出來，最後排成整句；倒數第二行是停最久的大字' }),
  note: text('Six pictures, one lamp. It hangs 149.6 million kilometres away, and none of them was asked to pose.', '小字', { max: 240, multiline: true, hint: '停最久的那一格上方的一段話；留空就不放' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  picture1: media('', '圖一', { hint: '開場那張，會被切開，從三種距離看' }),
  picture2: media('', '圖二'),
  picture3: media('', '圖三'),
  picture4: media('', '圖四', { hint: '重複十二格的那張，主體單純最好' }),
  picture5: media('', '圖五', { hint: '停最久的那張' }),
  picture6: media('', '圖六', { hint: '最後和整句放在一起的那張' }),
  focus: text('', '焦點', { max: 200, multiline: true, hint: '一行一張：橫、直、主體大小，都是百分比；空著就自己找反差最大的地方' }),
  zoom: num(2.1, '距離差', { min: 1.2, max: 3.2, step: 0.05, unit: '×', hint: '全景、近景、特寫之間每一級放大多少' }),
  bpm: num(150, '節拍', { min: 84, max: 184, step: 1, unit: 'BPM', hint: '每一刀都落在拍子上' }),
  stay: num(1.6, '停留', { min: 0.6, max: 4, step: 0.05, unit: '秒', hint: '大字那一格和整句各停多久' }),
  gap: num(1.1, '格線', { min: 0.2, max: 4, step: 0.1, unit: '%', hint: '格子之間的黑線，佔短邊的比例' }),
  over: num(0.5, '衝過頭', { min: 0, max: 1, hint: '格子撞到位時多推鄰居多少，再讓回來' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉；捲動停下時一律清晰' }),
  red: color('#f0240a', '紅'),
  ground: color('#0a0a0a', '底色'),
};
type SplitOptions = Values<typeof params>;
const splitKeys = ['picture1', 'picture2', 'picture3', 'picture4', 'picture5', 'picture6'] as const;

function score(o: SplitOptions & CommonOptions): Score {
  const beat = 60 / o.bpm, cast = splitCast(o.items), n = cast.words.length, w = o.over;
  /** Set off late, arrive hard, lean on the neighbour, let go. */
  const shove = (from: number, beats: number, e: Ease = [0.72, 0, 0.16, 1], much = 1): Key[] => [
    { t: from, v: 0, e }, { t: from + beats * beat * 0.6, v: 1 + 0.07 * w * much, e: [0.4, 0, 0.3, 1] }, { t: from + beats * beat, v: 1 },
  ];
  const first = 1.25 * beat, dozen = first + 3.75 * beat, slip = dozen + 1.35 * beat, match = slip + 1.45 * beat, one = match + 0.6 * beat;
  const calm = one + 1.25 * beat, run = calm + o.stay, land = run + 2 * beat, lines = land - 0.15 * beat;
  const last = lines + (n > 1 ? (n - 2) * 0.5 * beat + 1 * beat : 0.2);
  const hold = last + Math.max(1.2, o.stay), end = hold + 1.6 * beat;
  return {
    tracks: {
      split: { label: '一切二、三、六', count: 3, each: 1.15 * beat, keys: shove(first, 0.95) },
      twelve: { label: '推成十二格', count: 4, each: 0.09 * beat, keys: shove(dozen, 0.95) },
      slip: { label: '長條滑一格', count: 3, each: 0.16 * beat, keys: [{ t: slip, v: 0, e: [0.7, 0, 0.2, 1] }, { t: slip + 0.8 * beat, v: 1 }] },
      match: { label: '換到同一張', count: 12, each: 0.06 * beat, keys: [{ t: match, v: 0, e: 'linear' }, { t: match + 0.04, v: 1 }] },
      one: { label: '合為一張', count: 1, keys: shove(one, 1.25, [0.6, 0, 0.1, 1]) },
      run: { label: '一格穿過', count: 2, each: 0.55 * beat, keys: [{ t: run, v: 0, e: [0.62, 0, 0.24, 1] }, { t: run + 1.45 * beat, v: 1 }] },
      lines: { label: '排成整句', count: Math.max(1, n - 1), each: 0.5 * beat, keys: shove(lines, 1, [0.5, 0, 0.12, 1]) },
      push: { label: '緩推', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: hold, v: 1, e: 'linear' }, { t: end, v: 1 }] },
      out: { label: '末行接回開頭', count: 1, keys: [{ t: hold, v: 0, e: [0.7, 0, 0.14, 1] }, { t: end, v: 1 }] },
    },
    marks: [{ t: first, label: '第一刀' }, { t: dozen + 0.6 * beat, label: '十二格' }, { t: calm, label: '大字' }, { t: land, label: '撞到邊' }],
    hold,
    end,
  };
}

/** Reading gets three fifths of the way, moving the rest, whatever their lengths in the film. */
function splitPace(share: number, s: Score): number {
  const spans: [number, number][] = [];
  for (const id in s.tracks) {
    if (id === 'push' || id === 'out') continue;
    const tr = s.tracks[id], [a, b] = trackSpan({ ...tr, count: 1 }, 1);
    for (let i = 0; i < (tr.count ?? 1); i++) spans.push([a + i * (tr.each ?? 0), b + i * (tr.each ?? 0)]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const legs: { t: number; rest: boolean }[] = [];
  let t = 0;
  for (const [a, b] of spans) {
    if (a > t + 0.02) legs.push({ t: a - t, rest: true });
    if (b > t) { const from = Math.max(a, t); legs.push({ t: b - from, rest: false }); t = b; }
  }
  if (s.hold > t) legs.push({ t: s.hold - t, rest: true });
  // A short rest gets more than its share, or nobody could stop in it.
  const heft = (l: { t: number; rest: boolean }) => (l.rest ? Math.sqrt(l.t + 0.15) : l.t);
  const sum = (rest: boolean) => legs.reduce((a, l) => a + (l.rest === rest ? heft(l) : 0), 0) || 1;
  const all = [sum(false), sum(true)];
  let left = share, now = 0;
  for (const l of legs) {
    const part = (heft(l) / all[+l.rest]) * (l.rest ? 0.6 : 0.4);
    if (left <= part) return (now + (l.t * left) / part) / s.hold;
    left -= part;
    now += l.t;
  }
  return 1;
}

interface SplitHand { id: string; j: number; upright: boolean; total: number; grip: number; d: number; v: number; down: boolean }

function mount(host: Host<SplitOptions>): Renderer {
  const canvas = host.canvas(), ctx = canvas.getContext('2d')!;
  const tile = document.createElement('canvas').getContext('2d')!;
  /** Type on its paper is put together here before it counts as light. */
  const slip = document.createElement('canvas').getContext('2d')!;
  const pics: SplitPicture[] = [];
  let stage: SplitStage | null = null;
  let sim: Sim<SplitHand> | null = null;
  let shown = 0; // where the page stood when it was last drawn: with a reader's hand on the scroll bar, only the page knows

  /* ---- pictures ---- */
  /** Four to three, larger than the stage: a close-up needs something to come closer to. */
  const plates = (): Plate[] => {
    const long = Math.max(host.width, host.height), fine = Math.min(2, devicePixelRatio || 1);
    const want = clamp(long * fine * 1.35, 1100, 1840);
    let w = want / fine;
    if (w * fine > 2400) w = want / (2400 / w);
    return splitKeys.map((key) => host.plate(key, Math.round(w), Math.round(w * 0.75)));
  };
  const develop = (aim: boolean) => plates().forEach((p, i) => {
    if (!aim && pics[i]?.version === p.version && pics[i].steps[0] === p.canvas) return;
    pics[i] = splitDevelop(p, splitAimed(host.opts.focus, i), pics[i]);
  });

  /* ---- the hand ---- */
  const time = (clock: number) => (host.scrolled ? shown : Math.min(clock, host.score.hold));
  const nearest = (edges: SplitEdge[], x: number, y: number, reach: number): SplitEdge | null => {
    let best: SplitEdge | null = null, near = reach;
    for (const e of edges) {
      const along = e.upright ? y : x, across = Math.abs((e.upright ? x : y) - e.at);
      const d = across + Math.max(0, e.from - along, along - e.to) * 2;
      if (d < near) { near = d; best = e; }
    }
    return best;
  };
  const edgesAt = (t: number) => (stage ? splitPlan(stage, pics, host.score, t, t, host.opts.zoom, null).edges : []);
  const reach = () => clamp(Math.min(host.width, host.height) * 0.07, 22, 40);
  const start = () => {
    sim = new Sim<SplitHand>({
      dt: 1 / 240, every: 60,
      init: () => ({ id: '', j: 0, upright: true, total: 1, grip: 0, d: 0, v: 0, down: false }),
      clone: (s) => ({ ...s }),
      advance(s, t, input) {
        const q = input.at(t), x = q.x * host.width, y = q.y * host.height, dt = 1 / 240;
        if (q.down && !s.down) {
          const e = nearest(edgesAt(time(t)), x, y, reach() * 1.5);
          if (e) { if (e.id !== s.id || e.j !== s.j) { s.d = 0; s.v = 0; } s.id = e.id; s.j = e.j; s.upright = e.upright; s.total = e.total; s.grip = (e.upright ? x : y) / e.total - s.d; }
        }
        s.down = q.down;
        if (!s.id) return;
        if (q.down) {
          const to = (s.upright ? x : y) / s.total - s.grip, d = s.d + (to - s.d) * (1 - Math.exp(-dt / 0.02));
          s.v = (d - s.d) / dt;
          s.d = d;
        } else {
          // The row wants to be full its own way: it goes back, leans over once, and stands.
          s.v += (-s.d * 210 - s.v * 15) * dt;
          s.d += s.v * dt;
          if (Math.abs(s.d) < 1e-4 && Math.abs(s.v) < 1e-3) { s.d = 0; s.v = 0; s.id = ''; }
        }
      },
    }, host.input);
  };

  /* ---- drawing ---- */
  const inkOn = (css: string) => { const [r, g, b] = rgba(css); return r * 0.3 + g * 0.59 + b * 0.11 > 0.32 ? '#0a0a0a' : '#f4f4f2'; };
  const paint = (c: CanvasRenderingContext2D, p: SplitPanel, dpr: number, ox: number, oy: number, crisp: boolean) => {
    const st = stage!, o = host.opts;
    const snap = (v: number) => (crisp ? Math.round(v * dpr) / dpr : v);
    const x0 = snap(p.x), y0 = snap(p.y), x1 = snap(p.x + p.w), y1 = snap(p.y + p.h), w = x1 - x0, h = y1 - y0;
    if (w <= 0 || h <= 0) return;
    c.setTransform(dpr, 0, 0, dpr, -ox, -oy);
    if (p.pic >= 0) {
      const { steps } = pics[p.pic], v = p.view!;
      // The smallest version that still has a pixel for every pixel.
      let level = 0;
      while (level < steps.length - 1 && v.s * dpr * 2 ** (level + 1) <= 1.06) level++;
      const m = steps[level], q = steps[0].width / m.width, r = steps[0].height / m.height;
      c.drawImage(m, (x0 - v.x) / v.s / q, (y0 - v.y) / v.s / r, w / v.s / q, h / v.s / r, x0, y0, w, h);
      return;
    }
    const paper = p.fill === 'red' ? o.red : o.ground;
    c.fillStyle = paper;
    c.fillRect(x0, y0, w, h);
    if (!p.type) return;
    c.save();
    c.beginPath();
    c.rect(x0, y0, w, h);
    c.clip();
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = inkOn(paper);
    const { block, box } = p.type;
    splitSet(c, block, o.font, box.x, box.y, box.w, box.h, splitTrack(block.lines[0].text));
    if (p.note && st.note.lines.length) {
      const { size, lines } = st.note, left = p.x + st.pad, width = p.w - 2 * st.pad;
      c.font = splitFont(noteFont(), size);
      const set = lines.some((l) => c.measureText(l).width > width + 1) ? layoutText(lines.join(' '), { font: noteFont(), size, width }).lines.map((_, i) => lines[i] ?? '') : lines;
      set.forEach((l, i) => c.fillText(l, left, p.y + st.pad + size * (0.76 + i * 1.34)));
    }
    c.restore();
  };
  const noteFont = () => host.opts.font.replace(/^((?:normal|italic|oblique)\s+)?(\d+|bold)\s/, '$1600 ');

  return {
    layout(changed) {
      const o = host.opts;
      if (changed.has('*') || changed.has('font')) splitForget();
      const letters = `${o.items}${o.note}` || ' ';
      host.needFont(o.font, letters);
      host.needFont(noteFont(), letters);
      develop(changed.has('*') || changed.has('focus') || changed.has('media'));
      stage = splitStage(host.width, host.height, { items: o.items, note: o.note, font: o.font, noteFont: noteFont(), gap: o.gap });
      start();
      return stage.rows.length;
    },
    grab: (x, y) => !!nearest(edgesAt(shown), x * host.width, y * host.height, reach()),
    onInput(t) { sim?.forget(t); },
    draw({ t, clock, still, quality }) {
      if (!stage) return;
      const st = stage, o = host.opts, s = host.score, { width: W } = host, dpr = canvas.width / W;
      shown = t;
      develop(false);
      const hand = sim!.at(clock), hold: SplitHold | null = hand.id ? { id: hand.id, j: hand.j, d: hand.d } : null;
      const plan = (when: number): SplitPlan => splitPlan(st, pics, s, when, t, o.zoom, hold);
      const now = plan(t).panels;
      // A reader who stops sees a page, not a photograph of one.
      const open = host.scrolled && still ? 0 : o.shutter / 360 / 30;
      const a = open ? plan(t - open / 2).panels : now, b = open ? plan(t + open / 2).panels : now;
      const find = (list: SplitPanel[], id: string) => list.find((p) => p.id === id);
      const slack = (p: SplitPanel, q?: SplitPanel) => {
        if (!q) return 0;
        let d = Math.max(Math.abs(p.x - q.x), Math.abs(p.y - q.y), Math.abs(p.x + p.w - q.x - q.w), Math.abs(p.y + p.h - q.y - q.h));
        if (p.view && q.view && p.pic === q.pic) {
          const at = (v: NonNullable<SplitPanel['view']>, x: number, y: number) => [(x - v.x) / v.s, (y - v.y) / v.s];
          for (const [x, y] of [[p.x, p.y], [p.x + p.w, p.y + p.h]]) { const u = at(p.view, x, y), v = at(q.view, x, y); d = Math.max(d, Math.hypot(u[0] - v[0], u[1] - v[1]) * p.view.s); }
        }
        return d * dpr;
      };
      const loose = now.map((p) => Math.max(slack(p, find(a, p.id)), slack(p, find(b, p.id))) * 2);
      const most = Math.max(0, ...loose), n = most < 1.5 ? 1 : Math.round(clamp(most / (still ? 1.6 : 5), 3, still ? 24 : 4 + 6 * quality));
      const shots = n > 1 ? Array.from({ length: n }, (_, i) => plan(t + ((i + 0.5) / n - 0.5) * open).panels) : [];

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      // Windows never overlap, so light simply adds up, also where one leaves and the next arrives during one exposure.
      ctx.globalCompositeOperation = 'lighter';
      ctx.imageSmoothingQuality = still ? 'high' : 'medium';
      now.forEach((p, i) => {
        if (n === 1 || loose[i] < 1.5) return paint(ctx, p, dpr, 0, 0, loose[i] < 0.02 || n === 1 && most < 0.6);
        const run = shots.map((l) => find(l, p.id)).filter((q): q is SplitPanel => !!q);
        const x0 = Math.max(0, Math.floor(Math.min(...run.map((q) => q.x)) * dpr) - 1), y0 = Math.max(0, Math.floor(Math.min(...run.map((q) => q.y)) * dpr) - 1);
        const x1 = Math.min(canvas.width, Math.ceil(Math.max(...run.map((q) => q.x + q.w)) * dpr) + 1), y1 = Math.min(canvas.height, Math.ceil(Math.max(...run.map((q) => q.y + q.h)) * dpr) + 1);
        const w = x1 - x0, h = y1 - y0;
        if (w <= 0 || h <= 0) return;
        const c = tile;
        for (const { canvas: k } of [tile, slip]) if (k.width < w || k.height < h) { k.width = Math.max(w, k.width); k.height = Math.max(h, k.height); }
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.globalAlpha = 1;
        c.globalCompositeOperation = 'source-over';
        c.clearRect(0, 0, w, h);
        c.imageSmoothingQuality = 'medium';
        // The mean of what has been seen so far, kept up to date with every further instant.
        run.forEach((q, j) => {
          c.globalAlpha = 1 / (j + 1);
          if (j) { c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; c.fillRect(0, 0, w, h); }
          c.globalCompositeOperation = 'lighter';
          if (!q.type) return paint(c, q, dpr, x0, y0, false);
          slip.setTransform(1, 0, 0, 1, 0, 0);
          slip.clearRect(0, 0, w, h);
          paint(slip, q, dpr, x0, y0, false);
          c.setTransform(1, 0, 0, 1, 0, 0);
          c.drawImage(slip.canvas, 0, 0, w, h, 0, 0, w, h);
        });
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(c.canvas, 0, 0, w, h, x0, y0, w, h);
      });
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = o.ground;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    },
    dispose() { sim = null; stage = null; },
  };
}

export const split = define({
  id: 'split',
  params,
  score,
  mount,
  media: mediaKit,
  scroll: scrollKit,
  pace: splitPace,
  poster: 0.55,
  ratio: 0.55,
  interactive: 'press',
  settle: 1.4,
  say: (o) => [splitCast(o.items).words.join(' '), o.note.trim()].filter(Boolean).join('. '),
});
