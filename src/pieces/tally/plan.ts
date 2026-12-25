import { clamp, fontAt, measurer } from '../../core';
import type { TallyRow } from './data';
import { tallyDisc, tallyWord } from './word';

/** The poses, in the order in which the dots take them. The last one is the first again, reached by falling. */
export const TALLY_BARS = 0, TALLY_DISCS = 1, TALLY_FIELD = 2, TALLY_COINS = 3, TALLY_WORD = 4, TALLY_BACK = 5;
/** Longest fall, and the time over which the falls land one after another, in seconds. */
export const TALLY_FALL = 0.46, TALLY_FILL = 0.44;
/** Delays run from 0 to this many steps; the score says how long a step is. */
export const TALLY_STEPS = 100;

export interface TallyGroup {
  label: string;
  value: number;
  count: number;
  /** Index of its first dot. */
  from: number;
  hot: boolean;
  bar: { x: number; w: number };
  disc: { x: number; y: number; r: number };
  head: { x: number; y: number };
}
export interface TallyPlan {
  n: number;
  groups: TallyGroup[];
  hot: number;
  /** Which group a dot counts for. */
  of: Uint8Array;
  /** Where every dot stands in each pose. In the discs: relative to the centre of its disc. */
  x: Float32Array[];
  y: Float32Array[];
  /** Radius of the dots in each pose. */
  r: number[];
  /** When a dot leaves for a pose, in steps. */
  lag: Float32Array[];
  /** Where the crowd lines up, out of the picture, before it pours into the word. */
  queue: { x: Float32Array; y: Float32Array };
  /** Share of the longest fall that a dot has to go. */
  drop: Float32Array;
  margin: number;
  /** Baseline of the header, size of small print and of the figures over the bars. */
  head: number;
  small: number;
  /** Sizes of names and figures under and over the bars, and with the discs. */
  type: { barName: number; barFigure: number; discName: number; discFigure: number };
  bars: { base: number; pitch: number; columns: number };
  wide: boolean;
  /** Fixed lines for the labels of the discs: a row below them, or a column beside them. */
  rail: number;
  field: { size: number; dot: number };
  coins: { x: number; y: number; w: number; h: number };
  word: { x: number; y: number; w: number; h: number; hotX: number; hotW: number };
  /** Room under the word for the whole table, on a tall stage. */
  table: { y: number; line: number } | null;
}

export interface TallyBrief {
  rows: readonly TallyRow[];
  counts: readonly number[];
  hot: number;
  width: number;
  height: number;
  /** Dot diameter as a share of the distance between dots. */
  size: number;
  /** Font of the word, font of the labels. */
  font: string;
  plain: string;
  said: string;
  /** A row as the field sets it: name and figure. */
  heads: readonly string[];
  figures: readonly string[];
}

export function tallyPlan(b: TallyBrief): TallyPlan {
  const { width: W, height: H, size } = b;
  const n = b.counts.reduce((a, c) => a + c, 0);
  const margin = clamp(Math.min(W, H) * 0.056, 12, 72);
  const small = clamp(Math.sqrt(W * H) * 0.0205, 10, 34), large = small * 2.3;
  const wide = W >= H * 0.95;
  const head = margin + small * 0.74, top = head + margin * 0.85;
  const groups: TallyGroup[] = [];
  const of = new Uint8Array(n);
  let from = 0;
  b.rows.forEach((row, g) => {
    of.fill(g, from, from + b.counts[g]);
    groups.push({ label: row.label, value: row.value, count: b.counts[g], from, hot: g === b.hot, bar: { x: 0, w: 0 }, disc: { x: 0, y: 0, r: 0 }, head: { x: 0, y: 0 } });
    from += b.counts[g];
  });
  const make = () => Array.from({ length: 6 }, () => new Float32Array(n));
  const x = make(), y = make(), lag = make(), drop = new Float32Array(n), r = [1, 1, 1, 1, 1, 1];
  const G = groups.length, most = Math.max(1, ...b.counts), inner = W - margin * 2;

  /* ---- bars: as many columns as make the dots largest ---- */
  const base = H - margin - small * 1.55, room = base - top - large * 1.05;
  let columns = 1, pitch = 0, worthy = 0;
  for (let k = 1; k <= 60; k++) {
    const p = Math.min(inner / (G * k + (G - 1) * Math.max(0.9, k * 0.13)), room / Math.ceil(most / k));
    // Whole rows look better than a few larger dots, above all in the bar that matters.
    let even = 0;
    groups.forEach((g) => { const over = g.count % k; even += (over ? (over === 1 ? -1 : 0) : 1) * (g.hot ? 3 : 1); });
    const worth = p * (1 + (0.35 * even) / (G + 2));
    if (worth > worthy) { worthy = worth; pitch = p; columns = k; }
  }
  const step = G > 1 ? (inner - columns * pitch) / (G - 1) : 0;
  groups.forEach((g, i) => {
    g.bar = { x: margin + step * i, w: columns * pitch };
    for (let k = 0; k < g.count; k++) {
      const row = Math.floor(k / columns);
      x[0][g.from + k] = g.bar.x + ((k % columns) + 0.5) * pitch;
      y[0][g.from + k] = base - (row + 0.5) * pitch;
    }
  });
  r[0] = r[5] = (pitch * size) / 2;

  /* ---- discs: area is the figure ---- */
  const live = groups.filter((g) => g.count), roots = live.reduce((s, g) => s + Math.sqrt(g.count), 0) || 1;
  const across = wide ? inner : H - margin - top, over = wide ? H - margin - top - large * 2.6 : inner * 0.56;
  const c = Math.min((across - (live.length - 1) * small * 0.35) / (2 * roots), over / (2 * Math.sqrt(most)));
  const between = live.length > 1 ? (across - 2 * c * roots) / (live.length - 1) : 0;
  const biggest = c * Math.sqrt(most);
  let along = wide ? margin : top;
  const axis = wide ? top + (H - margin - top - large * 2.6) / 2 + small * 0.4 : margin + biggest;
  for (const g of live) {
    const R = c * Math.sqrt(g.count);
    g.disc = wide ? { x: live.length > 1 ? along + R : W / 2, y: axis, r: R } : { x: axis, y: live.length > 1 ? along + R : (top + H - margin) / 2, r: R };
    along += R * 2 + between;
  }
  const type = { barName: small, barFigure: large, discName: small, discFigure: large };
  const fit = (said: readonly string[], widths: readonly number[], size: number, least: number) => {
    let s = size;
    said.forEach((w, i) => { if (w) s = Math.min(s, (widths[i] * 100) / Math.max(1e-6, measurer(b.plain, 100).measureText(w).width)); });
    return Math.max(least, s);
  };
  const names = groups.map((g) => g.label), slot = groups.map((g, i) => (i < G - 1 ? step - small * 0.5 : G > 1 ? g.bar.w : inner));
  type.barName = fit(names, slot, small, small * 0.72);
  type.barFigure = fit(b.figures, slot, large, small * 0.72);
  const plots = groups.map((g, i) => (wide ? (groups.slice(i + 1).find((q) => q.count)?.disc.x ?? W - margin + groups[i].disc.r) - (groups.slice(i + 1).find((q) => q.count)?.disc.r ?? 0) - g.disc.x + g.disc.r - small * 0.4 : inner));
  type.discName = fit(names.map((w, i) => (groups[i].count ? w : '')), plots, wide ? small : large * 0.72, small * 0.72);
  type.discFigure = fit(b.figures.map((w, i) => (groups[i].count ? w : '')), plots, wide ? large : large * 0.72, small * 0.72);
  const rail = wide ? axis + biggest + large * 1.3 : margin + biggest * 2 + small * 1.6;

  /* ---- field: a paragraph set in dots, the largest first; each row's name runs in like a headword ---- */
  const cap = measurer(b.plain, 100).measureText('H').actualBoundingBoxAscent / 100 || 0.72;
  const rank = groups.map((_, i) => i).sort((p, q) => groups[q].count - groups[p].count || p - q).filter((i) => groups[i].count);
  const floor = H - margin;
  let field = { size: 10, dot: 1 };
  const set = (cols: number): number => {
    const p = inner / cols, dot = p * size;
    let type = dot / cap;
    const wides = rank.map((i) => measurer(b.plain, 100).measureText(b.heads[i]).width / 100);
    type = Math.min(type, (inner * 0.92) / Math.max(1e-6, ...wides));
    let col = 0, row = 0;
    const spots: [number, number][] = [];
    rank.forEach((i, k) => {
      const w = wides[k] * type, air = Math.max(type * 0.05, type * 0.24 - (p - dot));
      let cells = Math.ceil((w + air * 2) / p);
      if (col + cells > cols) { col = 0; row++; }
      if (!col) cells = Math.min(cols, Math.ceil((w + air) / p));
      const lead = col ? (cells * p - w) / 2 - (p - dot) / 2 : 0;
      spots.push([col * p + lead + (p - dot) / 2, row]);
      col += cells;
      const g = groups[i];
      for (let q = 0; q < g.count; q++) {
        if (col >= cols) { col = 0; row++; }
        x[2][g.from + q] = margin + (col + 0.5) * p;
        y[2][g.from + q] = row;
        col++;
      }
    });
    const lines = row + 1, high = Math.min(p * 1.12, (floor - top) / lines), high0 = top + (floor - top - high * lines) * 0.5;
    if (p * lines > floor - top + 0.5) return 0;
    for (let i = 0; i < n; i++) y[2][i] = high0 + (y[2][i] + 0.5) * high;
    rank.forEach((i, k) => { groups[i].head = { x: margin + spots[k][0], y: high0 + (spots[k][1] + 0.5) * high + dot / 2 }; });
    field = { size: type, dot };
    return p;
  };
  if (n) for (let cols = 5; cols < 200; cols++) { const p = set(cols); if (p) { r[2] = (p * size) / 2; break; } }

  /* ---- coins: the camera goes in on one row until its dots are as large as the frame allows ---- */
  const file = new Int32Array(groups[b.hot]?.count ?? 0); // column of each coin
  const star = groups[b.hot], coins = { x: margin, y: top, w: inner, h: 0 };
  if (star?.count) {
    const over = head + small * 2.7, tall = floor - over;
    let best = 0, cols = 1;
    for (let k = 1; k <= star.count; k++) {
      const lines = Math.ceil(star.count / k), p = Math.min(inner / k, tall / lines) * (1 - 0.16 * (lines * k - star.count) / k);
      if (p > best) { best = p; cols = k; }
    }
    const lines = Math.ceil(star.count / cols), p = Math.min(inner / cols, tall / lines), was = r[2];
    r[3] = (p * size) / 2;
    coins.w = cols * p; coins.h = lines * p;
    coins.x = margin; coins.y = floor - coins.h;
    if (coins.h < tall * 0.7) coins.y -= (tall - coins.h) * 0.3;
    let first = Infinity, last = -Infinity, cx = 0;
    for (let i = star.from; i < star.from + star.count; i++) { first = Math.min(first, y[2][i]); last = Math.max(last, y[2][i]); cx += x[2][i] / star.count; }
    const zoom = r[3] / was, place = rank.indexOf(b.hot);
    for (let i = 0; i < n; i++) {
      const g = of[i];
      if (g === b.hot) {
        const k = i - star.from;
        x[3][i] = coins.x + ((k % cols) + 0.5) * p;
        y[3][i] = coins.y + (Math.floor(k / cols) + 0.5) * p;
        file[k] = k % cols;
        lag[3][i] = 10 * (k / star.count);
        continue;
      }
      // The crowd is as large as the coins now, and just out of the picture: what was above lies above, the rest below.
      const up = rank.indexOf(g) < place;
      x[3][i] = W / 2 + (x[2][i] - cx) * zoom;
      y[3][i] = up ? -r[3] * 1.3 - (first - y[2][i]) * zoom - r[3] : H + r[3] * 1.3 + (y[2][i] - last) * zoom + r[3];
      lag[3][i] = 6 + clamp((up ? first - y[2][i] : y[2][i] - last) / H, 0, 1) * 14;
    }
  }

  /* ---- the word: read from left to right it is still the whole, divided ---- */
  const table = !wide && H > W * 1.2 ? { y: 0, line: small * 1.62 } : null;
  const under = table ? table.line * (G + 1) + margin : small * 2.4;
  const word = tallyWord(b.said, b.font, n, inner, H - margin - top - under);
  const box = { x: margin, y: top, w: 0, h: 0, hotX: margin, hotW: 0 };
  if (word) {
    box.w = word.width; box.h = word.height;
    box.x = margin + (inner - word.width) / 2;
    box.y = top + (H - margin - top - under - word.height) * 0.5;
    r[4] = (word.pitch * size) / 2;
    const order = Array.from({ length: n }, (_, i) => i).sort((p, q) => word.x[p] - word.x[q]);
    let hot0 = Infinity, hot1 = -Infinity;
    for (const g of groups) {
      const slots = order.slice(g.from, g.from + g.count);
      const dots = Array.from({ length: g.count }, (_, k) => g.from + k).sort((p, q) => x[3][p] - x[3][q] || y[3][p] - y[3][q]);
      // The wall of coins folds up like a blind: each of its columns stays a column.
      if (g.hot) for (let k = 0; k < g.count;) {
        let e = k;
        while (e < g.count && file[dots[e] - g.from] === file[dots[k] - g.from]) e++;
        slots.splice(k, e - k, ...slots.slice(k, e).sort((p, q) => word.y[p] - word.y[q]));
        k = e;
      }
      dots.forEach((i, k) => {
        x[4][i] = box.x + word.x[slots[k]];
        y[4][i] = box.y + word.y[slots[k]];
        if (g.hot) { hot0 = Math.min(hot0, x[4][i] - r[4]); hot1 = Math.max(hot1, x[4][i] + r[4]); }
      });
    }
    if (hot1 > hot0) { box.hotX = hot0; box.hotW = hot1 - hot0; }
    // The star goes first, then the crowd closes in on it from both sides.
    const mid = (hot0 + hot1) / 2, far = Math.max(mid - box.x, box.x + box.w - mid, 1);
    for (let i = 0; i < n; i++) lag[4][i] = of[i] === b.hot ? 8 * ((hot1 - x[4][i]) / Math.max(1, hot1 - hot0)) : 30 + 70 * (Math.abs(x[4][i] - mid) / far);
  }
  // Every column hangs just outside the frame, in order: it only has to come down, or up.
  const queue = { x: x[4].slice(), y: y[4].slice() };
  groups.forEach((g) => {
    if (g.hot || !g.count) return;
    const up = y[3][g.from] < 0;
    for (let i = g.from; i < g.from + g.count; i++) queue.y[i] += up ? -(box.y + box.h + r[3]) : H - box.y + r[3];
  });
  if (table) table.y = floor - table.line * G + table.line * 0.7;

  /* ---- who goes where, and when ---- */
  groups.forEach((g, gi) => {
    if (!g.count) return;
    const dots = Array.from({ length: g.count }, (_, k) => g.from + k);
    // Bar to disc: whatever is nearest to the centre goes there first, row by row, alternately from the left and the right.
    const key = (i: number) => {
      const row = Math.floor((i - g.from) / columns), col = (i - g.from) % columns;
      return Math.abs(base - (row + 0.5) * pitch - g.disc.y) / pitch + 0.9 * ((row & 1 ? columns - 1 - col : col) / columns);
    };
    const near = dots.slice().sort((p, q) => key(p) - key(q));
    const rows = Math.ceil(most / columns);
    const disc = tallyDisc(g.count);
    r[1] = Math.min(gi ? r[1] || 1e9 : 1e9, (disc.pitch * g.disc.r * size) / 2);
    near.forEach((i, k) => {
      x[1][i] = disc.x[k] * g.disc.r; y[1][i] = disc.y[k] * g.disc.r;
      lag[1][i] = Math.min(100, gi * (24 / G) + (g.hot ? 10 : 0) + 66 * (Math.floor(k / columns) + (k % columns) / columns) / rows);
      // Disc to field: the outermost seed leaves first and becomes the first of its run.
      lag[2][i] = rank.indexOf(gi) * (18 / G) + 82 * ((g.count - 1 - k) / most) ** 0.85;
    });
    const spots = dots.map((i) => [x[2][i], y[2][i], x[3][i], y[3][i], lag[3][i], x[4][i], y[4][i], lag[4][i], queue.x[i], queue.y[i]]);
    near.forEach((i, k) => {
      const s = spots[g.count - 1 - k];
      [x[2][i], y[2][i], x[3][i], y[3][i], lag[3][i], x[4][i], y[4][i], lag[4][i], queue.x[i], queue.y[i]] = s;
    });
    // Word to bars: the lowest dot falls to the lowest place.
    const low = dots.slice().sort((p, q) => y[4][q] - y[4][p]);
    for (let row = 0; row * columns < g.count; row++) {
      low.slice(row * columns, (row + 1) * columns).sort((p, q) => x[4][p] - x[4][q]).forEach((i, k) => {
        x[5][i] = g.bar.x + (k + 0.5) * pitch;
        y[5][i] = base - (row + 0.5) * pitch;
        lag[5][i] = (row + 0.8 * (row & 1 ? columns - 1 - k : k) / columns) / rows; // landing order, made a delay below
      });
    }
  });
  let deep = 1;
  for (let i = 0; i < n; i++) deep = Math.max(deep, y[5][i] - y[4][i]);
  for (let i = 0; i < n; i++) {
    drop[i] = Math.sqrt(Math.max(0.06, (y[5][i] - y[4][i]) / deep));
    lag[5][i] = lag[5][i] * TALLY_STEPS + ((1 - drop[i]) * TALLY_FALL * TALLY_STEPS) / TALLY_FILL;
  }
  return { n, groups, hot: b.hot, of, x, y, r, lag, queue, drop, margin, head, small, type, bars: { base, pitch, columns }, wide, rail, field, coins, word: box, table };
}

/** Make a line of type fit: smaller first, then shorter. */
export function tallyFit(ctx: CanvasRenderingContext2D, said: string, font: string, size: number, width: number): [string, number] {
  ctx.font = fontAt(font, size);
  const w = ctx.measureText(said).width;
  if (w <= width || !said) return [said, size];
  const least = size * 0.72;
  if (w * 0.72 <= width) return [said, (size * width) / w];
  ctx.font = fontAt(font, least);
  let cut = said;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1).trimEnd();
  return [`${cut}…`, least];
}
