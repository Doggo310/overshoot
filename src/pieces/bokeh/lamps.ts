import { clamp, distanceField, fitText, hash, rasterize, trace, type Raster, type TextBlock } from '../../core';

/** A word built as a sign: open metal letters with rows of bulbs in them. In px from the middle of the frame, y up. */
export interface BokehSign {
  /** x, y, depth (always 0: a sign is flat), brightness of every bulb. The strong ones come first. */
  lamps: Float32Array;
  /** Colour temperature 0..1 and size of every bulb. */
  kind: Float32Array;
  count: number;
  strong: number;
  /** Bulb to bulb, and the radius of one. */
  pitch: number;
  globe: number;
  /** Left, bottom, right, top of the letters. */
  ink: number[];
  /** Distance to the edge of the letters in px, negative inside, over `rect` (left, bottom, right, top). First row on top. */
  field: Float32Array;
  across: number;
  down: number;
  rect: number[];
}
const EM = 220; // bitmap em the letters are measured at
const PAD = 8;
const MOST = 1500; // bulbs in one word
export const BOKEH_DEEP = 0.022; // how much nearer the lens the open front of a letter is than its back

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

/** Points along the outline a little inside the edge: every corner gets one, the runs between are even. */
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

/** An edge read from an antialiased bitmap wavers by a fraction of a pixel. A thin lit lip would show it. */
function even(field: Float32Array, width: number): Float32Array {
  let from = field;
  for (const step of [1, width, 1, width]) {
    const to = from.slice();
    for (let i = step; i < from.length - step; i++) to[i] = (from[i - step] + 2 * from[i] + from[i + step]) / 4;
    from = to;
  }
  return from;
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
 * Set a word as large as its box allows, and wire it. `box` is [left, bottom, right, top] in px;
 * `disc` is how large a bulb gets out of focus: a small word gets fewer strong ones, or their discs would close up.
 * `ax`, `ay` say which way the word leans when it does not fill it (-1 left / bottom … 1 right / top).
 */
export function buildBokehSign(source: string, font: string, box: number[], ax: number, ay: number, spacing: number, least: number, wear: number, disc: number, seed: number): BokehSign {
  const text = source.trim();
  const cjk = /[\u2e80-\uffff]/.test(text);
  const leading = cjk ? 1.04 : /[a-z]/.test(text) ? 0.96 : 0.8;
  const width = box[2] - box[0];
  const height = box[3] - box[1];
  const trial = (wrap: boolean) => {
    const block = fitText(text, { font, leading, align: ax < 0 ? 'left' : ax > 0 ? 'right' : 'center', tracking: 0.03 }, { width, height: height * 1.3, wrap });
    const rasters = block.glyphs.map((q) => rasterize(q.ch, font, EM, PAD));
    const ink = inkOf(block, rasters);
    const grow = Math.min(width / Math.max(1, ink[2] - ink[0]), height / Math.max(1, ink[3] - ink[1]));
    return { block, rasters, ink, grow, size: block.size * grow };
  };
  // One line or several: whichever lets the letters grow larger.
  let best = trial(false);
  const wrapped = trial(true);
  if (wrapped.size * 0.9 > best.size) best = wrapped;
  const { block, rasters, ink, grow, size } = best;
  if (!text || !block.glyphs.length) return { lamps: new Float32Array(4), kind: new Float32Array(2), count: 0, strong: 0, pitch: 1, globe: 1, ink: [0, 0, 0, 0], field: new Float32Array([1]), across: 1, down: 1, rect: [0, 0, 1, 1] };
  const k = size / EM; // px of the frame in one px of a letter's bitmap
  const wide = (ink[2] - ink[0]) * grow;
  const high = (ink[3] - ink[1]) * grow;
  const left = box[0] + (width - wide) * (ax + 1) * 0.5;
  const top = box[3] - (height - high) * (1 - ay) * 0.5;
  const fields = new Map<string, Float32Array>();
  block.glyphs.forEach((q, u) => { if (!fields.has(q.ch)) fields.set(q.ch, even(distanceField(rasters[u]), rasters[u].width)); });
  /** Where a letter's bitmap begins in the frame. */
  const origin = (u: number) => [left + (block.glyphs[u].x - ink[0]) * grow - rasters[u].ox * k, top - (block.glyphs[u].y - ink[1]) * grow + rasters[u].oy * k];

  // Small letters get their bulbs closer together, or a stem would be a single row.
  let pitch = Math.max(least, Math.min(spacing, size * 0.075));
  // The rows must fill a stem exactly, so the step gives way a little to the width of the strokes.
  const stems: number[] = [];
  fields.forEach((field, ch) => {
    const { width: w, height: h } = rasters[block.glyphs.findIndex((q) => q.ch === ch)];
    for (let y = 4; y < h - 4; y += 3) for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      if (field[i] < -2 && field[i] <= field[i - 1] && field[i] < field[i + 1]) stems.push(-2 * field[i] * k);
    }
  });
  const stem = stems.sort((a, b) => a - b)[stems.length >> 1] ?? pitch;
  const fitted = (p: number) => clamp(stem / Math.max(1, Math.round(stem / p)), p * 0.8, p * 1.25);
  let spots: number[] = [];
  for (;;) {
    pitch = fitted(pitch);
    spots = [];
    const p = pitch / k;
    const drawn = new Map<string, number[]>();
    block.glyphs.forEach((q, u) => {
      const r = rasters[u];
      const field = fields.get(q.ch)!;
      let own = drawn.get(q.ch);
      if (!own) {
        drawn.set(q.ch, (own = []));
        const taken = new Spread(p);
        const put = (x: number, y: number, need: number) => { if (taken.free(x, y, need * p)) { taken.add(x, y); own!.push(x, y); } };
        // Rows follow the edge of the letter, the way a sign maker drills them, until the stem is full.
        for (let n = 0; n < 40; n++) {
          const row = rim(field, r, p * (0.52 + n), p);
          if (!row.length) break;
          for (let i = 0; i < row.length; i += 2) put(row[i], row[i + 1], 0.84);
        }
        // Strokes too thin for a row of their own, and what the rows left open, are wired down the middle.
        for (let y = 2; y < r.height - 2; y++) for (let x = 2; x < r.width - 2; x++) {
          const i = y * r.width + x;
          const d = field[i];
          if (d > -Math.min(p * 0.3, 2)) continue;
          if ((d <= field[i - 2] && d < field[i + 2]) || (d <= field[i - 2 * r.width] && d < field[i + 2 * r.width])) put(x, y, 0.97);
        }
      }
      const [x0, y0] = origin(u);
      for (let i = 0; i < own.length; i += 2) spots.push(x0 + own[i] * k, y0 - own[i + 1] * k);
    });
    if (spots.length / 2 <= MOST) break;
    pitch *= Math.max(1.3, Math.sqrt(spots.length / 2 / MOST));
  }
  const count = spots.length / 2;

  // One bulb in a dozen is far stronger than the rest. In focus they all burn white; out of focus
  // those few draw the picture, and the others are the glow around them.
  const few = Math.max(1, Math.min(count * 0.2, 30, ((wide * high) / (disc * disc)) * 1.15));
  const order = Array.from({ length: count }, (_, i) => i).sort((a, c) => hash(a, 14, seed) - hash(c, 14, seed));
  const room = Math.max(pitch, Math.sqrt((count * pitch * pitch) / few) * 0.86);
  const apart = new Spread(room);
  const chosen: number[] = [];
  const rest: number[] = [];
  for (const i of order) {
    if (chosen.length < few && apart.free(spots[i * 2], spots[i * 2 + 1], room)) { apart.add(spots[i * 2], spots[i * 2 + 1]); chosen.push(i); }
    else rest.push(i);
  }
  // Small bulbs, close together, still have to draw discs as bright as large ones do.
  const globe = pitch * 0.235;
  const boost = clamp(((disc * 0.047) / globe) ** 2, 0.5, 6);
  const lamps = new Float32Array(Math.max(1, count) * 4);
  const kind = new Float32Array(Math.max(1, count) * 2);
  [...chosen, ...rest].forEach((i, n) => {
    const u = hash(i, 15, seed);
    const old = hash(i, 16, seed);
    const power = n < chosen.length ? boost * (4 + 34 * (1 - n / chosen.length) ** 1.7) : old < wear * 0.16 ? 0.012 : old < wear * 0.4 ? 0.12 + 0.3 * u : 0.75 + 0.5 * u;
    const out = 1 + BOKEH_DEEP * 0.5;
    lamps.set([spots[i * 2] * out, spots[i * 2 + 1] * out, 0, power], n * 4);
    kind.set([hash(i, 17, seed), 0.94 + 0.12 * hash(i, 18, seed)], n * 2);
  });

  // The letters themselves, as one field for the whole word.
  const far = Math.max(Math.abs(left), Math.abs(left + wide), Math.abs(top), Math.abs(top - high)) * BOKEH_DEEP;
  const m = far + pitch * 0.6;
  const rect = [left - m, top - high - m, left + wide + m, top + m];
  const fine = Math.min(1 / k, 1800 / (wide + 2 * m), 1800 / (high + 2 * m));
  const across = Math.max(2, Math.ceil((wide + 2 * m) * fine));
  const down = Math.max(2, Math.ceil((high + 2 * m) * fine));
  const field = new Float32Array(across * down).fill(PAD * k);
  const sx = (rect[2] - rect[0]) / across;
  const sy = (rect[3] - rect[1]) / down;
  block.glyphs.forEach((q, u) => {
    const r = rasters[u];
    const from = fields.get(q.ch)!;
    const [x0, y0] = origin(u);
    const i0 = Math.max(0, Math.ceil((x0 - rect[0]) / sx)), i1 = Math.min(across, Math.floor((x0 + r.width * k - rect[0]) / sx));
    const j0 = Math.max(0, Math.ceil((rect[3] - y0) / sy)), j1 = Math.min(down, Math.floor((rect[3] - y0 + r.height * k) / sy));
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const x = clamp((rect[0] + (i + 0.5) * sx - x0) / k - 0.5, 0, r.width - 1.001);
      const y = clamp((y0 - rect[3] + (j + 0.5) * sy) / k - 0.5, 0, r.height - 1.001);
      const n = (y | 0) * r.width + (x | 0);
      const fx = x % 1;
      const fy = y % 1;
      const d = ((from[n] * (1 - fx) + from[n + 1] * fx) * (1 - fy) + (from[n + r.width] * (1 - fx) + from[n + r.width + 1] * fx) * fy) * k;
      if (d < field[j * across + i]) field[j * across + i] = d;
    }
  });
  return { lamps, kind, count, strong: chosen.length, pitch, globe, ink: [left, top - high, left + wide, top], field, across, down, rect };
}
