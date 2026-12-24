import { distanceField, fitText, hash, rasterize, stream, trace, type Raster, type TextBlock } from '../../core';

/** A word hung in the dark: lamps in px from the middle of the frame, y up. */
export interface BokehCurtain {
  /** x, y, depth inside the curtain (-1..1), power of every lamp. The bright ones come first. */
  lamps: Float32Array;
  /** How warm it burns, 0..1. */
  warm: Float32Array;
  count: number;
  bright: number;
}
const EM = 220; // bitmap em the letters are measured at
const PAD = 3;
const MOST = 3600; // lamps in one word
const FEW = 27; // bright ones among them

/** Keeps points at least `gap` apart without comparing every pair. */
class Spread {
  private cells = new Map<number, number[]>();
  private gap: number;
  constructor(gap: number) { this.gap = gap; }
  free(x: number, y: number, need: number): boolean {
    const n = Math.ceil(need / this.gap);
    const cx = Math.floor(x / this.gap);
    const cy = Math.floor(y / this.gap);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const c = this.cells.get((cy + j) * 8192 + cx + i);
      if (c) for (let q = 0; q < c.length; q += 2) if ((c[q] - x) ** 2 + (c[q + 1] - y) ** 2 < need * need) return false;
    }
    return true;
  }
  add(x: number, y: number) {
    const k = Math.floor(y / this.gap) * 8192 + Math.floor(x / this.gap);
    const c = this.cells.get(k);
    if (c) c.push(x, y);
    else this.cells.set(k, [x, y]);
  }
}

/** Points along the outline just inside the edge: every corner gets one, the runs between are even. */
function rim(field: Float32Array, r: Raster, inset: number, step: number): number[] {
  const data = new Uint8ClampedArray(field.length);
  for (let i = 0; i < data.length; i++) data[i] = 127.5 - (field[i] + inset) * 80;
  const out: number[] = [];
  for (const { points: p } of trace({ data, width: r.width, height: r.height }, 0.45)) {
    const n = p.length / 2;
    const at = (i: number) => [p[(i % n) * 2], p[(i % n) * 2 + 1]];
    const corners: number[] = [];
    for (let i = 0; i < n; i++) {
      const [a, b, c] = [at(i + n - 1), at(i), at(i + 1)];
      const bend = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (Math.abs(Math.atan2(Math.sin(bend), Math.cos(bend))) > 0.6) corners.push(i);
    }
    if (!corners.length) corners.push(0);
    corners.forEach((from, q) => {
      const to = q + 1 < corners.length ? corners[q + 1] : corners[0] + n;
      let whole = 0;
      for (let i = from; i < to; i++) whole += Math.hypot(at(i + 1)[0] - at(i)[0], at(i + 1)[1] - at(i)[1]);
      const pace = whole / Math.max(1, Math.round(whole / step));
      let due = 0;
      for (let i = from; i < to; i++) {
        const [a, b] = [at(i), at(i + 1)];
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
        for (; due < long - 0.01; due += pace) out.push(a[0] + ((b[0] - a[0]) * due) / long, a[1] + ((b[1] - a[1]) * due) / long);
        due -= long;
      }
    });
  }
  return out;
}

const inkOf = (block: TextBlock, rasters: Raster[]) => {
  const e = block.size / EM;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  block.glyphs.forEach((q, i) => {
    const r = rasters[i];
    x0 = Math.min(x0, q.x - (r.ox - PAD) * e); x1 = Math.max(x1, q.x + (r.width - r.ox - PAD) * e);
    y0 = Math.min(y0, q.y - (r.oy - PAD) * e); y1 = Math.max(y1, q.y + (r.height - r.oy - PAD) * e);
  });
  return [x0, y0, x1, y1];
};

/**
 * Set a word as large as its box allows, and hang it. `box` is [left, bottom, right, top] in px;
 * `ax`, `ay` say which way the word leans when it does not fill it (-1 left / bottom … 1 right / top).
 * `welcome` is the chance, 0..1, that a bright lamp may hang at a place.
 * With `turn`, a Latin word that would grow a good deal larger lying on its side is turned a quarter clockwise.
 */
export function hangBokehWord(source: string, font: string, box: number[], ax: number, ay: number, turn: boolean, spacing: number, least: number, loose: number, seed: number, welcome: (x: number, y: number) => number): BokehCurtain {
  const none: BokehCurtain = { lamps: new Float32Array(4), warm: new Float32Array(1), count: 0, bright: 0 };
  const text = source.trim();
  if (!text) return none;
  const cjk = /[\u2e80-\uffff]/.test(text);
  const leading = cjk ? 1.04 : /[a-z]/.test(text) ? 0.96 : 0.8;
  const trial = (turned: boolean, wrap: boolean) => {
    const b = turned ? [-box[3], box[0], -box[1], box[2]] : box;
    const width = b[2] - b[0];
    const height = b[3] - b[1];
    const block = fitText(text, { font, leading, align: ax < 0 ? 'left' : ax > 0 ? 'right' : 'center', tracking: -0.012 }, { width, height: height * 1.3, wrap });
    const rasters = block.glyphs.map((q) => rasterize(q.ch, font, EM, PAD));
    const ink = inkOf(block, rasters);
    const grow = Math.min(width / Math.max(1, ink[2] - ink[0]), height / Math.max(1, ink[3] - ink[1]));
    return { turned, b, width, height, block, rasters, ink, grow, size: block.size * grow };
  };
  // One line, several, or on its side: whichever lets the letters grow larger.
  let best = trial(false, false);
  const wrapped = trial(false, true);
  if (wrapped.size * 0.9 > best.size) best = wrapped;
  if (turn && !cjk) {
    const side = trial(true, false);
    if (side.size > best.size * 1.25) best = side;
  }
  const { turned, b, width, height, block, rasters, ink, grow, size } = best;
  if (!block.glyphs.length) return none;
  const k = size / EM;
  const wide = (ink[2] - ink[0]) * grow;
  const high = (ink[3] - ink[1]) * grow;
  const slack = width - wide;
  // A word that fills the width runs off both edges. One that does not keeps clear of its own.
  const left = b[0] + slack * (ax + 1) * 0.5 - (turned ? 0 : ax * Math.min(slack * 0.5, width * 0.05));
  const top = b[3] - (height - high) * (1 - ay) * 0.5;
  const fields = new Map<string, Float32Array>();
  block.glyphs.forEach((q, u) => { if (!fields.has(q.ch)) fields.set(q.ch, distanceField(rasters[u])); });

  // Small letters get their lamps closer together, or a stem would be a single row.
  let pitch = Math.max(least, Math.min(spacing, spacing * (size / least) * 0.021));
  for (;;) {
    const spots: number[] = []; // x, y, depth, 1 on the outline
    const p = pitch / k;
    const step = p * 0.5;
    const outlines = new Map<string, number[]>();
    block.glyphs.forEach((q, u) => {
      const r = rasters[u];
      const field = fields.get(q.ch)!;
      const next = stream(seed * 131 + u * 17 + 3);
      const near = new Spread(p);
      const put = (x: number, y: number, edge: number) => {
        near.add(x, y);
        const sx = left + (q.x - ink[0]) * grow + (x - r.ox) * k;
        const sy = top - ((q.y - ink[1]) * grow + (y - r.oy) * k);
        spots.push(turned ? sy : sx, turned ? -sx : sy, (next() * 2 - 1) * (edge ? 0.25 : 1), edge);
      };
      // The outline is ordered, so the letter keeps its drawing. Everything inside hangs as it likes.
      let line = outlines.get(q.ch);
      if (!line) outlines.set(q.ch, (line = rim(field, r, Math.min(p * 0.16, 2.4), step)));
      const wobble = loose * step * 0.8;
      for (let i = 0; i < line.length; i += 2) {
        const x = line[i] + (next() - 0.5) * wobble;
        const y = line[i + 1] + (next() - 0.5) * wobble;
        if (near.free(x, y, step * 0.6)) put(x, y, 1);
      }
      const gap = p * (1 - 0.22 * loose);
      const tries = Math.min(40000, Math.round(((r.width * r.height) / (gap * gap)) * 22));
      for (let i = 0; i < tries; i++) {
        const x = next() * r.width;
        const y = next() * r.height;
        // Closer together towards the edge, thinner in the middle of a stem.
        const deep = -field[(y | 0) * r.width + (x | 0)] / gap;
        if (deep > 0.45 && near.free(x, y, gap * (0.5 + 0.28 * Math.min(1, deep / 2.2) + 0.3 * loose * next()))) put(x, y, 0);
      }
    });
    const count = spots.length / 4;
    if (count > MOST) { pitch *= Math.max(1.05, Math.sqrt(count / MOST)); continue; }
    if (!count) return none;

    // Most lamps are small, a few are far brighter. In focus those few carry the stars; out of focus they
    // draw the picture. They keep some distance from each other, so their discs overlap without piling up.
    const share = Math.min(1.1, Math.sqrt((wide * high) / (least * least * 5000)));
    const few = Math.max(1, Math.min(count * 0.3, FEW * share));
    const order = Array.from({ length: count }, (_, i) => i).sort((a, c) => hash(a, 14, seed) - hash(c, 14, seed));
    const room = Math.sqrt((wide * high) / few) * 0.42;
    const apart = new Spread(room);
    const chosen: number[] = [];
    const rest: number[] = [];
    for (const i of order) {
      if (chosen.length < few && hash(i, 16, seed) < welcome(spots[i * 4], spots[i * 4 + 1]) && apart.free(spots[i * 4], spots[i * 4 + 1], room)) { apart.add(spots[i * 4], spots[i * 4 + 1]); chosen.push(i); }
      else rest.push(i);
    }
    const lamps = new Float32Array(count * 4);
    const warm = new Float32Array(count);
    [...chosen, ...rest].forEach((i, n) => {
      const u = hash(i, 15, seed);
      const strong = 1 - n / Math.max(1, chosen.length);
      const w = n < chosen.length ? share * (24 + 380 * strong ** 2.4) : spots[i * 4 + 3] ? 0.45 + 8 * u ** 6 : 0.2 + 15 * u ** 7;
      lamps.set([spots[i * 4], spots[i * 4 + 1], spots[i * 4 + 2], w], n * 4);
      warm[n] = hash(i, 17, seed);
    });
    return { lamps, warm, count, bright: chosen.length };
  }
}
