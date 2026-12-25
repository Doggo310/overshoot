import { clamp, fontAt, measurer } from '../../core';
import type { TallyRow } from './data';
import { tallyDisc, tallyWord } from './word';

/** The poses, in the order in which the dots take them. The last one is the first again, reached by falling. */
export const TALLY_BARS = 0, TALLY_DISCS = 1, TALLY_FIELD = 2, TALLY_COINS = 3, TALLY_WORD = 4, TALLY_BACK = 5;
/** Longest fall, and the time over which the falls land one after another, in seconds. */
export const TALLY_FALL = 0.46, TALLY_FILL = 0.44;
/** Delays run from 0 to this many steps; the score says how long a step is. */
export const TALLY_STEPS = 100;
/** So many rows at most. */
export const TALLY_ROWS = 9;

export interface TallyGroup {
  label: string;
  value: number;
  count: number;
  /** Index of its first dot. */
  from: number;
  hot: boolean;
  bar: { x: number; w: number };
  /** foot: the shelf that it stands on, on a wide stage. */
  disc: { x: number; y: number; r: number; foot: number };
  /** Its name in the field: left end, baseline, size, and the block cut out for it. */
  head: { x: number; y: number; size: number; w: number; h: number };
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
  /**
   * The wall: the enlarged row stands on a grid, and the crowd continues that grid on both sides, out of the picture.
   * Stepping back brings it into view. x and y are where a dot stands in the wall; ax, ay the middle of the row there, bx, by
   * its middle in the word, and p, q the distance between dots before and after.
   */
  wall: { x: Float32Array; y: Float32Array; ax: number; ay: number; bx: number; by: number; p: number; q: number };
  /** Share of the longest fall that a dot has to go. */
  drop: Float32Array;
  margin: number;
  /** Baseline of the header, size of small print and of the figures over the bars. */
  head: number;
  small: number;
  /** Size of the line over the coins and under the word. */
  mid: number;
  /** Sizes of names and figures under and over the bars, and with the discs. */
  type: { barName: number; barFigure: number; discName: number; discFigure: number };
  bars: { base: number; pitch: number; columns: number };
  wide: boolean;
  /** On a tall stage: left edge of the names beside the discs. */
  rail: number;
  /** How far the names reach below their baseline, as a share of their size. */
  deepest: number;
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
  const small = clamp(Math.sqrt(W * H) * 0.029, 11, 48), large = small * 1.9, mid = small * 1.5;
  const wide = W >= H * 0.95;
  const head = margin + small * 0.74, top = head + margin * 0.85;
  const groups: TallyGroup[] = [];
  const of = new Uint8Array(n);
  let from = 0;
  b.rows.forEach((row, g) => {
    of.fill(g, from, from + b.counts[g]);
    groups.push({ label: row.label, value: row.value, count: b.counts[g], from, hot: g === b.hot, bar: { x: 0, w: 0 }, disc: { x: 0, y: 0, r: 0, foot: 0 }, head: { x: 0, y: 0, size: 0, w: 0, h: 0 } });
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

  const ink = (said: string, size: number) => (measurer(b.plain, 100).measureText(said).width * size) / 100;
  const type = { barName: small, barFigure: large, discName: small, discFigure: large };
  const fit = (said: readonly string[], widths: readonly number[], size: number, least: number) => {
    let s = size;
    said.forEach((w, i) => { if (w) s = Math.min(s, (widths[i] * size) / Math.max(1e-6, ink(w, size))); });
    return Math.max(least, s);
  };
  const names = groups.map((g) => g.label), slot = groups.map((g, i) => (i < G - 1 ? step - small * 0.5 : G > 1 ? g.bar.w : inner));
  type.barName = fit(names, slot, small, small * 0.72);
  type.barFigure = fit(b.figures, slot, large, small * 0.72);

  /* ---- discs: area is the figure. They stand on one shelf or two, whichever lets them grow largest ---- */
  const live = groups.filter((g) => g.count), roots = live.map((g) => 2 * Math.sqrt(g.count));
  const seen = groups.map((_, i) => i).filter((i) => groups[i].count);
  type.discName = fit(seen.map((i) => names[i]), seen.map(() => inner * (wide ? 0.3 : 0.4)), wide ? small : large * 0.8, small * 0.72);
  type.discFigure = fit(seen.map((i) => b.figures[i]), seen.map(() => inner * (wide ? 0.3 : 0.25)), wide ? large : large * 0.8, small * 0.72);
  if (wide && live.length) {
    const said = seen.map((i) => Math.min(inner * 0.3, Math.max(ink(names[i], type.discName), ink(b.figures[i], type.discFigure))));
    const under = type.discFigure * 1.1 + type.discName * 1.35, aside = small * 0.8, apart = small * 1.2, room = H - margin - top;
    const cell = (k: number, c: number) => Math.max(roots[k] * c, said[k]);
    const row = (from: number, to: number, c: number) => { let w = 0; for (let k = from; k < to; k++) w += cell(k, c) + (k > from ? aside : 0); return w; };
    const tallest = (from: number, to: number) => Math.max(...roots.slice(from, to));
    // A layout: how many stand alone at the left, as high as the picture (none or one), and where the second shelf begins.
    let best = { c: 0, alone: 0, cut: live.length }, worth = 0;
    for (const alone of live.length > 2 && roots[0] >= tallest(0, live.length) ? [0, 1] : [0]) for (let cut = alone + 1; cut <= live.length; cut++) {
      if (alone && cut === live.length) continue;
      const two = cut < live.length, left = (c: number) => (alone ? cell(0, c) + aside : 0);
      const fits = (c: number) => left(c) + Math.max(row(alone, cut, c), two ? row(cut, live.length, c) : 0) <= inner
        && (alone ? roots[0] * c + under : 0) <= room && tallest(alone, cut) * c + under + (two ? tallest(cut, live.length) * c + under + apart : 0) <= room;
      let c = 0;
      for (let half = Math.max(W, H); half > 0.01; half /= 2) if (fits(c + half)) c += half;
      // One line reads best: two have to earn it, and a giant beside them even more.
      const merit = c * (alone ? 0.8 : two ? 0.9 : 1);
      if (merit > worth) { worth = merit; best = { c, alone, cut }; }
    }
    const { c, alone, cut } = best, two = cut < live.length;
    const stand = (from: number, to: number, x0: number, foot: number) => {
      const free = margin + inner - x0 - row(from, to, c), gap = aside + (to - from > 1 ? Math.min(free / (to - from - 1), small * 6) : 0);
      for (let k = from, x = x0; k < to; x += cell(k, c) + gap, k++) live[k].disc = { x: x + (roots[k] * c) / 2, y: foot - (roots[k] * c) / 2, r: (roots[k] * c) / 2, foot };
    };
    const upper = tallest(alone, cut) * c, high = two ? upper + under + apart + tallest(cut, live.length) * c : upper;
    const all = Math.max(high, alone ? roots[0] * c : 0) + under, foot = top + (room + all) / 2 - under;
    const x0 = margin + (alone ? cell(0, c) + aside : 0);
    if (alone) stand(0, 1, margin, foot);
    stand(alone, cut, x0, two ? foot - high + upper : foot);
    if (two) stand(cut, live.length, x0, foot);
  } else if (live.length) {
    const sum = roots.reduce((a, b) => a + b, 0), across = H - margin - top, few = live.length - 1;
    const c = Math.min((across - few * small * 0.35) / sum, (inner * 0.56) / Math.max(...roots)), between = few ? (across - c * sum) / few : 0;
    const axis = margin + (c * Math.max(...roots)) / 2;
    let along = top;
    live.forEach((g, k) => {
      const R = (roots[k] * c) / 2;
      g.disc = { x: axis, y: few ? along + R : (top + H - margin) / 2, r: R, foot: 0 };
      along += R * 2 + between;
    });
  }
  const rail = margin + Math.max(0, ...groups.map((g) => g.disc.r)) * 2 + small * 1.2;

  /* ---- field: set like a page. The largest comes first, each on a new line; its name is an initial, cut into the block as
     many lines deep as the row is heavy. ---- */
  const rank = groups.map((_, i) => i).sort((p, q) => groups[q].count - groups[p].count || p - q).filter((i) => groups[i].count);
  const inks = b.heads.map((w) => measurer(b.plain, 100).measureText(w)), wides = inks.map((m) => m.width / 100);
  const deepest = Math.max(0, ...rank.map((i) => inks[i].actualBoundingBoxDescent / 100)), tall = Math.max(0.6, ...rank.map((i) => inks[i].actualBoundingBoxAscent / 100)) + deepest;
  const floor = H - margin;
  const set = (cols: number): number => {
    const p = inner / cols, dot = p * size, air = (p - dot) / 2;
    let line = 0;
    const starts: number[] = [];
    for (const i of rank) {
      const g = groups[i];
      let deep = g.count > cols * 4 ? 3 : 2, type = 0, cells = 0;
      for (; deep > 0; deep--) {
        type = ((deep - 1) * p + dot * 0.8) / tall;
        cells = Math.ceil((wides[i] * type + dot * 0.75) / p);
        if (cells <= cols * 0.7) break;
      }
      if (deep < 1) {
        deep = 1;
        type = Math.min(type, (inner * 0.8) / wides[i]);
        cells = Math.min(cols, Math.ceil((wides[i] * type + dot * 0.75) / p));
      }
      starts.push(line);
      g.head = { x: margin + air, y: line + deep, size: type, w: wides[i] * type, h: (deep - 1) * p + dot };
      let row = 0, col = cells;
      for (let q = 0; q < g.count; q++) {
        if (col >= cols) { row++; col = row < deep ? cells : 0; }
        if (col >= cols) { row = deep; col = 0; }
        x[2][g.from + q] = margin + (col + 0.5) * p;
        y[2][g.from + q] = line + row + 0.5;
        col++;
      }
      line += Math.max(deep, row + 1);
    }
    // What is left over goes between the rows, as between paragraphs.
    const spare = floor - top - line * p, gap = Math.min(p * 0.8, spare / Math.max(1, rank.length - 1));
    if (spare < 0 || gap < p * 0.3) return 0;
    const over = top + (spare - gap * (rank.length - 1)) / 2;
    rank.forEach((i, k) => {
      const g = groups[i], down = over + gap * k;
      for (let q = g.from; q < g.from + g.count; q++) y[2][q] = down + y[2][q] * p;
      g.head.y = down + g.head.y * p - air - dot * 0.2 - deepest * g.head.size;
    });
    return p;
  };
  if (n) for (let cols = 5; cols < 260; cols++) { const p = set(cols); if (p) { r[2] = (p * size) / 2; break; } }

  /* ---- coins: the camera goes in on one row until its dots are as large as the frame allows ---- */
  const file = new Int32Array(groups[b.hot]?.count ?? 0); // column of each coin
  const star = groups[b.hot], coins = { x: margin, y: top, w: inner, h: 0 };
  let grid = 1, files = 1; // of the coins: distance, columns
  if (star?.count) {
    const over = head + mid * 0.9, tall = floor - over;
    let best = 0, cols = 1;
    for (let k = 1; k <= star.count; k++) {
      const lines = Math.ceil(star.count / k), p = Math.min(inner / k, tall / lines) * (1 - 0.16 * (lines * k - star.count) / k);
      if (p > best) { best = p; cols = k; }
    }
    const lines = Math.ceil(star.count / cols), p = Math.min(inner / cols, tall / lines), was = r[2];
    r[3] = (p * size) / 2;
    grid = p; files = cols;
    coins.w = cols * p; coins.h = lines * p;
    coins.x = margin; coins.y = floor - coins.h;
    if (coins.h < tall * 0.7) coins.y -= (tall - coins.h) * 0.5;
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
  const under = table ? table.line * (G + 1) + margin : mid * 2;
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
    // The row itself turns first; the rest follows, the nearest to it before the farthest.
    const middle = (hot0 + hot1) / 2, far = Math.max(middle - box.x, box.x + box.w - middle, 1);
    for (let i = 0; i < n; i++) lag[4][i] = of[i] === b.hot ? 0 : 100 * clamp((Math.abs(x[4][i] - middle) - (hot1 - hot0) / 2) / far);
  }
  const wall = {
    x: x[3].slice(), y: y[3].slice(), ax: coins.x + coins.w / 2, ay: coins.y + coins.h / 2,
    bx: box.hotX + box.hotW / 2, by: box.y + box.h / 2, p: grid, q: r[4] / (size / 2),
  };
  if (word && star?.count) {
    // As many lines as the word is high, on the lines of the coins; read from left to right the dots keep their order.
    const lines = Math.round(coins.h / grid), high = Math.max(lines, Math.round(box.h / wall.q)), over = Math.round((lines - high) / 2);
    for (const side of [-1, 1]) {
      // The first column waits just outside the frame, however wide the margin is.
      const out = (side < 0 ? coins.x : W - coins.x - coins.w) + grid * 0.12;
      const line = Array.from({ length: n }, (_, i) => i).filter((i) => (side < 0 ? of[i] < b.hot : of[i] > b.hot)).sort((p, q) => (x[4][p] - x[4][q]) * side);
      for (let c = 0; c * high < line.length; c++) {
        const file = line.slice(c * high, (c + 1) * high).sort((p, q) => y[4][p] - y[4][q]), short = Math.floor((high - file.length) / 2);
        file.forEach((i, k) => {
          wall.x[i] = coins.x + (side < 0 ? -c - 0.5 : files + c + 0.5) * grid + side * out;
          wall.y[i] = coins.y + (over + short + k + 0.5) * grid;
        });
      }
    }
  }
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
    const spots = dots.map((i) => [x[2][i], y[2][i], x[3][i], y[3][i], lag[3][i], x[4][i], y[4][i], lag[4][i], wall.x[i], wall.y[i]]);
    near.forEach((i, k) => {
      const s = spots[g.count - 1 - k];
      [x[2][i], y[2][i], x[3][i], y[3][i], lag[3][i], x[4][i], y[4][i], lag[4][i], wall.x[i], wall.y[i]] = s;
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
  return { n, groups, hot: b.hot, deepest, of, x, y, r, lag, wall, drop, margin, head, small, mid, type, bars: { base, pitch, columns }, wide, rail, coins, word: box, table };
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
