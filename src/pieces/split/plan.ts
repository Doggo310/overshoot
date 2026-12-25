import { at, clamp, layoutText, mix, smooth, type Score } from '../../core';
import { splitCover, splitDolly, splitFill, splitLook, type SplitBox, type SplitPicture, type SplitView } from './lens';
import { splitBest, splitLine, splitWays, type SplitBlock } from './words';

/** Words by their part in the sequence: the strip, the cells, the long rest, the last line. */
export interface SplitCast {
  words: string[];
  big: number;
  end: number;
  /** Said in the grid of twelve, and before that in the grid of six; '' where there is none. */
  twelve: string;
  six: string;
}
export function splitCast(items: string): SplitCast {
  const words = items.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 8);
  if (!words.length) words.push('');
  const end = words.length - 1, big = end > 1 ? end - 1 : end;
  const between = words.slice(1, big);
  return { words, big, end, six: between.length > 1 ? between[0] : '', twelve: (between.length > 1 ? between.slice(1) : between).join(' ') };
}

export interface SplitType { block: SplitBlock; box: SplitBox }
export interface SplitPanel extends SplitBox {
  id: string;
  /** Which picture and how it lies behind the window; or a plain colour. */
  pic: number;
  view?: SplitView;
  fill?: 'red' | 'ground';
  type?: SplitType;
  note?: boolean;
}
export interface SplitEdge { id: string; j: number; upright: boolean; at: number; from: number; to: number; start: number; total: number }
/** An edge that a hand has moved, by a share of its row. */
export interface SplitHold { id: string; j: number; d: number }

/** Measured once per layout. */
export interface SplitStage {
  W: number;
  H: number;
  tall: boolean;
  gap: number;
  pad: number;
  cast: SplitCast;
  strip: number;
  stripBlock: SplitBlock;
  twelve: SplitBlock | null;
  six: SplitBlock | null;
  /** The red panel of the long rest. */
  red: { w: number; h: number };
  note: { size: number; lines: string[]; height: number };
  /** The sentence: its block, its rows. */
  text: { w: number; h: number };
  rows: { block: SplitBlock; h: number }[];
}

const splitInk = (b: SplitBlock, w: number) => (w * b.height) / b.width;

export function splitStage(W: number, H: number, o: { items: string; note: string; font: string; noteFont: string; gap: number }): SplitStage {
  const tall = W < H * 0.9, short = Math.min(W, H), cast = splitCast(o.items);
  const gap = Math.max(1, Math.round((short * o.gap) / 100)), pad = Math.round(short * (tall ? 0.034 : 0.026) + 2);
  const ways = cast.words.map((w) => splitWays(w, o.font));

  /* The first word on one line across the stage, as tall as the strip may get. */
  const most = H * (tall ? 0.22 : 0.3), least = H * 0.1;
  let stripBlock = ways[0][0], best = -1;
  for (const b of ways[0]) {
    const h = splitInk(b, W - 2 * pad) + 2 * pad, good = h <= most ? h : most * (most / h) ** 2;
    if (good > best) { best = good; stripBlock = b; }
  }
  const strip = Math.round(clamp(splitInk(stripBlock, W - 2 * pad) + 2 * pad, least, most));

  /* The sentence, justified: every line as wide as the column, and the column as wide as makes the lines fill it. */
  const n = cast.words.length;
  // One line speaks louder than the others.
  const lead = cast.words.map((_, i) => (i === cast.big ? 2.4 : 1)), leads = lead.reduce((a, b) => a + b, 0);
  const column = (w: number, h: number) => {
    const blocks = ways.map((all, i) => splitLine(all, w - 2 * pad, (h * lead[i]) / leads - 2 * pad));
    return { blocks, high: blocks.map((b) => splitInk(b, w - 2 * pad) + 2 * pad) };
  };
  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0) + gap * (n - 1);
  const text = tall ? { w: W, h: H * 0.5 } : { w: W * 0.42, h: H };
  let set = column(text.w, text.h);
  if (!tall) {
    let off = Infinity;
    for (let q = 0.34; q <= 0.6; q += 0.01) {
      const c = column(W * q, H), d = Math.abs(sum(c.high) - H) + W * Math.abs(q - 0.44) * 0.15;
      if (d < off) { off = d; set = c; text.w = Math.round(W * q); }
    }
  }
  let total = sum(set.high);
  const room = tall ? H * 0.62 : H;
  if (tall) text.h = Math.round(clamp(total, Math.min(H * 0.3, total * 1.6), room));
  // What is left over, or missing, goes to the lines in proportion.
  const k = (text.h - gap * (n - 1)) / (total - gap * (n - 1));
  const rows = set.blocks.map((block, i) => ({ block, h: Math.round(set.high[i] * k) }));
  rows[cast.end].h += text.h - gap * (n - 1) - rows.reduce((a, r) => a + r.h, 0);

  /* The long rest: the panel is made to the measure of its word. */
  const size = clamp(short * 0.019 + (tall ? 5.6 : 2.2), 9.5, 26), line = 1.34;
  const word = rows[cast.big].block;
  let rw = tall ? W : Math.round(W * 0.4);
  if (!tall && splitInk(word, rw - 2 * pad) > H * 0.52) rw = Math.round((H * 0.52 * word.width) / word.height + 2 * pad);
  const noteAt = (w: number) => (o.note.trim() ? layoutText(o.note.trim(), { font: o.noteFont, size, width: Math.min(w, size * 25), leading: line }) : null);
  rw = Math.max(rw, Math.round(W * 0.24));
  const said = noteAt(rw - 2 * pad);
  const lines = said ? splitLinesOf(o.note.trim(), said) : [];
  const noteH = lines.length ? lines.length * size * line : 0;
  const rh = Math.round(clamp(Math.min(splitInk(word, rw - 2 * pad), H * 0.55) + noteH + 2 * pad + (noteH ? pad * 2.4 : 0), H * (tall ? 0.24 : 0.36), H * 0.86));

  const cell = { w: tall ? W / 3 : W / 4, h: tall ? H / 4 : H / 3 };
  const inCell = (t: string) => (t ? splitBest(splitWays(t, o.font), cell.w - gap - 2 * pad, cell.h - gap - 2 * pad) : null);
  return { W, H, tall, gap, pad, cast, strip, stripBlock, twelve: inCell(cast.twelve), six: inCell(cast.six), red: { w: rw, h: rh }, note: { size, lines, height: noteH }, text, rows };
}

/** The lines of a measured text, with their spaces. */
function splitLinesOf(source: string, b: ReturnType<typeof layoutText>): string[] {
  let rest = source;
  return b.lines.map((l) => {
    let line = '';
    for (const g of b.glyphs.slice(l.from, l.to)) {
      const i = rest.indexOf(g.ch) + g.ch.length;
      line += rest.slice(0, i);
      rest = rest.slice(i);
    }
    return line.trim();
  });
}

/* Shares of the row, picture by picture. */
const splitBars = [[0.56, 0.17, 0.27, 0], [0.56, 0.17, 0.27, 0], [0.45, 0.21, 0.34, 0], [0.29, 0.43, 0.28, 0]];
const splitCells = [[0.38, 0.62], [0.64, 0.36], [0.57, 0.43]];
/** In the second column the newcomer pushes from above. */
const splitOld = [0, 1, 0];
const splitWave = [0, 2, 5, 1, 3, 8, 4, 6, 9, 11, 7, 10];

export interface SplitPlan { panels: SplitPanel[]; edges: SplitEdge[] }

/**
 * Where every panel is at time `t`. There is one rule: a row is always full. Whatever opens, grows or is dragged takes
 * its room from the others, so panels never lie on each other. `cut` is the moment that decides what is in a window:
 * all instants of one exposure share it, because a cut falls between two frames.
 */
export function splitPlan(st: SplitStage, pics: SplitPicture[], score: Score, t: number, cut: number, zoom: number, hold: SplitHold | null): SplitPlan {
  const { W, H, tall, gap, pad, cast } = st;
  const panels: SplitPanel[] = [], edges: SplitEdge[] = [];
  const k = (id: string, i = 0, when = t) => at(score, id, when, i);
  const push = k('push');

  /** A full row: sizes as asked, the gutters between them, and what the hand has done to it. */
  const row = (id: string, upright: boolean, start: number, total: number, sizes: number[], gaps: number[], cross: [number, number], loose = -1): [number, number][] => {
    const free = total - gaps.reduce((a, b) => a + b, 0), all = sizes.reduce((a, b) => a + Math.max(0, b), 0) || 1;
    let x = 0;
    const out = sizes.map((v, i): [number, number] => { const s = (Math.max(0, v) / all) * free, at: [number, number] = [x, s]; x += s + (gaps[i] ?? 0); return at; });
    for (let j = 0; j < out.length - 1; j++) if (out[j + 1][1] > 3 && out[j][1] > 3 && (gaps[j] >= 1 || loose === j)) {
      edges.push({ id, j, upright, at: start + (out[j][0] + out[j][1] + out[j + 1][0]) / 2, from: cross[0], to: cross[1], start, total });
    }
    if (hold && hold.id === id && hold.j < out.length - 1 && total > 0) {
      const b = (out[hold.j][0] + out[hold.j][1] + out[hold.j + 1][0]) / 2, to = clamp(b + hold.d * total, Math.min(b, total * 0.1), Math.max(b, total * 0.9));
      const bend = (v: number) => (v <= b ? (b ? (v * to) / b : v) : total - ((total - v) * (total - to)) / (total - b));
      // Everything on one side gives in proportion; the gutters keep their width.
      const ends = out.map(([a, s]) => [a, a + s]);
      out.forEach((p, i) => {
        const g0 = i ? gaps[i - 1] : 0, g1 = gaps[i] ?? 0;
        const a = i ? bend(ends[i][0] - g0 / 2) + g0 / 2 : 0, z = i < out.length - 1 ? bend(ends[i][1] + g1 / 2) - g1 / 2 : total;
        p[0] = a; p[1] = Math.max(0, z - a);
      });
    }
    return out.map(([a, s]) => [start + a, s]);
  };
  const box = (m: [number, number], c: [number, number]): SplitBox => (tall ? { x: c[0], y: m[0], w: c[1], h: m[1] } : { x: m[0], y: c[0], w: m[1], h: c[1] });
  const inner = (b: SplitBox, keep = 0): SplitBox => ({ x: b.x + pad, y: b.y + pad + keep, w: b.w - 2 * pad, h: b.h - 2 * pad - keep });
  const add = (p: SplitPanel) => { if (p.w > 0.3 && p.h > 0.3) panels.push(p); };

  /* ---- shots ---- */
  const own = (i: number, b: SplitBox, z: number) => splitLook(pics[i], b, splitCover(pics[i], b.w, b.h) * z, b.x + b.w / 2, b.y + b.h / 2);
  const same = (i: number, b: SplitBox) => splitLook(pics[i], b, (0.6 * Math.min(b.w, b.h)) / (pics[i].focus.size * pics[i].h), b.x + b.w / 2, b.y + b.h / 2);
  const first: SplitBox = { x: 0, y: 0, w: W, h: H - st.strip - gap };
  const road = own(0, first, 1);
  /** The picture of the long rest. On a phone it draws back as the red panel takes the floor, so that it is seen whole. */
  const wide = (f: number): SplitView => {
    const all = { x: 0, y: 0, w: W, h: H }, c: [number, number] = tall ? [W / 2, (H - st.red.h) / 2] : [(W - st.red.w) / 2, H / 2], creep = 1 + 0.03 * push;
    const far = splitLook(pics[4], all, splitCover(pics[4], W, H) * creep, c[0], c[1]);
    if (!tall) return far;
    const left = { ...all, h: H - st.red.h };
    return splitDolly(pics[4], far, splitLook(pics[4], left, splitCover(pics[4], W, left.h) * creep, c[0], c[1]), f);
  };
  const moonIn = (b: SplitBox) => own(5, b, 1 + 0.03 * push);

  const strip = (y: number, h: number, w: number, word: 'first' | 'end', keep = st.strip): SplitPanel => {
    const last = st.rows[cast.end];
    return { id: 'strip', x: 0, y, w, h, pic: -1, fill: 'red', type: word === 'first'
      ? { block: st.stripBlock, box: { x: pad, y: y + pad, w: W - 2 * pad, h: keep - 2 * pad } }
      : { block: last.block, box: { x: pad, y: y + pad, w: st.text.w - 2 * pad, h: last.h - 2 * pad } } };
  };

  const out = k('out');
  if (k('out', 0, cut) > 0) {
    /* ---- the last line becomes the first ---- */
    const o = out, end = st.rows[cast.end], above = st.text.h - end.h, word = o > 0.5 ? 'first' : 'end';
    const line = Math.min(1, o * 8) * gap;
    if (tall) {
      const y = mix(above, H - st.strip, o), h = mix(end.h, st.strip, o), up = above * o;
      let top = 0;
      st.rows.forEach((r, i) => { if (i < cast.end) { const b = { x: 0, y: top - up, w: W, h: r.h }; add({ ...b, id: `row${i}`, pic: -1, fill: 'ground', type: { block: r.block, box: inner(b) } }); top += r.h + gap; } });
      const from = above - up;
      add({ id: 'road', x: 0, y: from, w: W, h: y - line - from, pic: 0, view: splitFill(pics[0], { ...road, y: road.y + from }, { x: 0, y: from, w: W, h: Math.max(1, y - line - from) }) });
      add(strip(y, h, W, word));
      const m = { x: 0, y: y + h + gap, w: W, h: H - st.text.h - gap }, home = { x: 0, y: st.text.h + gap, w: W, h: H - st.text.h - gap }, v = moonIn(home);
      add({ ...m, id: 'moon', pic: 5, view: { ...v, y: v.y + m.y - home.y } });
    } else {
      const y = mix(H - end.h, H - st.strip, o), w = mix(st.text.w, W + gap, o), away = (W + gap) * o;
      const home = { x: st.text.w + gap, y: 0, w: W - st.text.w - gap, h: H }, v = moonIn(home);
      let top = 0;
      st.rows.forEach((r, i) => { if (i < cast.end) { const b = { x: -away, y: top, w: st.text.w, h: Math.min(r.h, y - gap - top) }; add({ ...b, id: `row${i}`, pic: -1, fill: 'ground', type: { block: r.block, box: inner({ ...b, h: r.h }) } }); top += r.h + gap; } });
      add({ id: 'moon', x: home.x - away, y: 0, w: home.w, h: y - line, pic: 5, view: { ...v, x: v.x - away } });
      add({ id: 'moon2', x: w + gap, y, w: W - w - gap, h: H - y, pic: 5, view: splitFill(pics[5], { ...v, x: v.x + w - st.text.w }, { x: w + gap, y, w: Math.max(1, W - w - gap), h: H - y }) });
      const b = { x: W + gap - away, y: 0, w: W, h: y - gap };
      add({ ...b, id: 'road', pic: 0, view: splitFill(pics[0], { ...road, x: road.x + b.x }, b) });
      add(strip(y, H - y, Math.min(W, w), word));
    }
    return { panels, edges };
  }

  const grow = k('run'), go = clamp(k('run', 1));
  if (k('run', 0, cut) <= 0) {
    /* ---- one, two, three, six, twelve, one ---- */
    const two = k('split'), three = k('split', 1), six = (c: number) => k('split', 2 + c * 0.09), dozen = (c: number) => k('twelve', c), one = k('one');
    const top = mix(H - st.strip - gap, H, clamp(k('split', 2))), main = tall ? top : W, cross = tall ? W : top;
    const open = 1 - clamp(one), mean = dozen(1.5);
    const redMain = tall ? st.red.h / H : st.red.w / W, redCross = tall ? 1 : st.red.h / H;
    const share = [0, 1, 2, 3].map((c) => {
      let v = mix(splitBars[0][c], splitBars[1][c], two);
      v = mix(v, splitBars[2][c], three);
      v = mix(v, splitBars[3][c], six(1));
      v = mix(v, 0.25, mean);
      return mix(v, c < 3 ? (1 - redMain) / 3 : redMain, one);
    });
    const g = [clamp(two), clamp(three), clamp(mean)].map((v) => v * gap * open);
    const bars = row('bars', !tall, 0, main, share, g, [0, cross], one > 0.5 ? 2 : -1);
    const cutTo = (id: string, i: number, at = 0.3) => k(id, i, cut) > at;
    const all = wide(one);
    bars.forEach((m, c) => {
      const s = clamp(six(c)), d = clamp(dozen(c));
      const third = 1 / 3, want = c < 3 ? splitCells[c] : [0.5, 0.5], old = splitOld[c];
      let v = c < 3 ? [0, 1].map((r) => mix(r === old ? 1 : 0, want[r], six(c))) : [third, third];
      v = [mix(v[0], third, c < 3 ? dozen(c) : 1), mix(v[1], third, c < 3 ? dozen(c) : 1), c < 3 ? third * dozen(c) : third];
      if (c === 3) v = [mix(third, 1 - redCross, one), mix(third, redCross, one), mix(third, 0, one)];
      const lines = c < 3 ? [s, d] : [1, 1];
      const cells = row(`cells${c}`, tall, 0, cross, v, lines.map((q) => q * gap * open), [m[0], m[0] + m[1]], c === 3 && one > 0.5 ? 0 : -1);
      cells.forEach((x, r) => {
        // The strips slide on by one window, and nothing has changed: every window says the same.
        const slip = c === 3 ? 0 : (k('slip', c) % 1) * (c % 2 ? 1 : -1), step = slip * (cross / 3 + gap / 3);
        if (slip) {
          const far = r === (slip < 0 ? 0 : 2);
          const go = (d: number) => { const q = box(m, [x[0] + d, x[1]]); add({ ...q, id: `c${c}${r}${d === step ? '' : '+'}`, pic: 3, view: same(3, q) }); };
          go(step);
          if (far) go(step - Math.sign(slip) * (cross + gap));
          return;
        }
        const b = box(m, x), id = `c${c}${r}`, order = splitWave.indexOf(c * 3 + r);
        if (c === 3 && r === 1) {
          // The cell that speaks. It takes the big word and makes room for it.
          const big = k('one', 0, cut) > 0;
          if (!big && !st.twelve) return add({ ...b, id, pic: 3, view: same(3, b) });
          const sill = gap * clamp(one), red = tall ? { ...b, y: b.y + sill, h: b.h - sill } : { x: b.x + sill, y: b.y + sill, w: b.w - sill, h: b.h - sill };
          const shown = big && one > 0.93, keep = st.note.height ? (st.note.height + pad * 2.4) * clamp(one) : 0;
          return add({ ...red, id, pic: -1, fill: 'red', note: shown, type: { block: big ? st.rows[cast.big].block : st.twelve!, box: inner(red, big ? keep : 0) } });
        }
        if (cutTo('match', order, 0.5)) return add({ ...b, id, pic: 4, view: tall && c === 3 ? splitFill(pics[4], all, b) : all });
        if (c === 3 || r === 2 || cutTo('twelve', c + (r === old ? 0 : 0.5))) return add({ ...b, id, pic: 3, view: same(3, b) });
        if (r !== old) {
          if (c === 2 && st.six) return add({ ...b, id, pic: -1, fill: 'red', type: { block: st.six, box: inner(b) } });
          return add({ ...b, id, pic: c === 1 ? 2 : 1, view: own(c === 1 ? 2 : 1, b, c === 2 ? zoom : 1) });
        }
        // One picture. The cut goes through it, and behind the cut the lens goes in.
        let view: SplitView;
        if (!c) view = splitDolly(pics[0], road, own(0, b, 1), clamp(two, 0, 1.2));
        else {
          const pair = box([bars[1][0], bars[2][0] + bars[2][1] - bars[1][0]], x);
          view = splitDolly(pics[0], road, own(0, three > 0 ? b : pair, zoom), two);
          if (three > 0) view = splitDolly(pics[0], splitDolly(pics[0], road, own(0, pair, zoom), two), own(0, b, c === 1 ? zoom : zoom * zoom), three);
        }
        add({ ...b, id, pic: 0, view });
      });
    });
    if (top < H - 0.01) add(strip(top + gap, st.strip, W, 'first'));
  } else if (go < 1) {
    /* ---- one runs through the others ---- */
    const main = tall ? H : W, cross = tall ? W : H, redMain = tall ? st.red.h : st.red.w, land = tall ? st.text.h : st.text.w;
    const head = (main - redMain) * (1 - go), thick = mix(redMain, land, go), high = tall ? W : mix(st.red.h, H, clamp(grow));
    const start = main - redMain, slab = main * 0.07, view = wide(1);
    // Pushed windows close up to a slab each, and the slabs shove one another out.
    const foot = [0, 1, 2, 3].map((j) => (j === 3 ? head : Math.min((start * j) / 3, head - slab * (3 - j))));
    for (let j = 0; j < 3; j++) {
      const tight = clamp((start / 3 - (foot[j + 1] - foot[j])) / (gap * 3)) * gap, b = box([foot[j], foot[j + 1] - foot[j] - tight * (j < 2 ? 1 : 0)], [0, cross]);
      const ride = foot[j] - (start * j) / 3;
      add({ ...b, id: `bar${j}`, pic: 4, view: tall ? { ...view, y: view.y + ride } : { ...view, x: view.x + ride } });
    }
    const lip = Math.min(gap, Math.max(0, head)), above = cross - high;
    if (!tall && above > gap) add({ id: 'c30', x: head, y: 0, w: thick, h: above, pic: 4, view });
    const red = tall ? { x: 0, y: head + lip, w: W, h: thick - lip } : { x: head + lip, y: above + (above > 0 ? Math.min(gap, above) : 0), w: thick - lip, h: high - (above > 0 ? Math.min(gap, above) : 0) };
    add({ ...red, id: 'red', pic: -1, fill: 'red', type: { block: st.rows[cast.big].block, box: splitSit(st, red, red.h) } });
    const from = head + thick + gap, home = box([land + gap, main - land - gap], [0, cross]);
    const b = box([from, main - from], [0, cross]);
    if (main - from > 0.5) add({ ...b, id: 'moon', pic: 5, view: splitFill(pics[5], moonIn(home), b) });
  } else {
    /* ---- the sentence ---- */
    const n = st.rows.length, main = tall ? H : W, cross = tall ? W : H, land = tall ? st.text.h : st.text.w;
    const two = row('half', !tall, 0, main, [land, main - land - gap], [gap], [0, cross]);
    const text = box(two[0], [0, cross]), moon = box(two[1], [0, cross]);
    const come = st.rows.map((_, i) => (i === cast.big ? 1 : k('lines', i < cast.big ? i : i - 1)));
    const sizes = st.rows.map((r, i) => (i === cast.big ? 0 : r.h * Math.max(0, come[i])));
    const gaps = st.rows.slice(1).map((_, i) => gap * clamp(Math.min(i === cast.big ? 1 : come[i], i + 1 === cast.big ? 1 : come[i + 1]) * 6));
    const whole = st.text.h;
    sizes[cast.big] = Math.max(1, whole - sizes.reduce((a, b) => a + b, 0) - gaps.reduce((a, b) => a + b, 0));
    const rows = row('rows', false, text.y, text.h, sizes, gaps, [text.x, text.x + text.w]);
    const passed = cast.big === cast.end ? false : k('lines', n - 2, cut) > 0.02;
    rows.forEach(([y, h], i) => {
      const b = { x: text.x, y, w: text.w, h }, r = st.rows[i], full = Math.max(h, r.h * Math.min(1, text.h / whole));
      const type: SplitType = i === cast.big ? { block: r.block, box: splitSit(st, b, mix(h, r.h, smooth(0, 1, come[n - 1]))) } : { block: r.block, box: inner({ ...b, y: i < cast.big ? y + h - (come[i] < 1 ? full : h) : y, h: come[i] < 1 ? full : h }) };
      add({ ...b, id: `row${i}`, pic: -1, fill: i === cast.end || (i === cast.big && !passed) ? 'red' : 'ground', type });
    });
    add({ ...moon, id: 'moon', pic: 5, view: moonIn(moon) });
  }
  return { panels, edges };
}

/** The big word stands on the floor of its panel, as wide as the panel, whatever the ceiling does. */
function splitSit(st: SplitStage, b: SplitBox, room: number): SplitBox {
  const { pad } = st, block = st.rows[st.cast.big].block, w = b.w - 2 * pad, h = Math.min(splitInk(block, w), Math.max(1, room - 2 * pad));
  return { x: b.x + pad, y: b.y + b.h - pad - h, w, h };
}
