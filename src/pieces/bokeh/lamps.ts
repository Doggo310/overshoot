import { clamp, fitText, hash, rasterize, type Raster, type TextBlock } from '../../core';

/** A word hung in the dark: lamps on vertical wires, in px from the middle of the frame, y up. */
export interface BokehCurtain {
  /** x, y, depth inside the curtain (-1..1), power of every lamp. The bright ones come first. */
  lamps: Float32Array;
  /** How warm it burns, 0..1. */
  warm: Float32Array;
  /** x, lowest lamp, highest lamp, seed of every wire. */
  wires: Float32Array;
  count: number;
  bright: number;
  strands: number;
}
const EM = 220; // bitmap em the letters are measured at
const PAD = 3;
const MOST = 2600; // lamps in one word
const FEW = 44; // bright ones among them

/** Where wires go in one character: exactly on every upright edge, evenly in between. */
function columns(r: Raster, pitch: number, inset: number): number[] {
  const { data, width: w, height: h } = r;
  const ink = (x: number, y: number) => x >= 0 && x < w && data[y * w + x] > 127;
  const edges: { x: number; long: number }[] = [];
  let first = w;
  let last = 0;
  for (const side of [1, -1]) {
    const run = new Float32Array(w + 2);
    for (let x = 0; x <= w; x++) {
      for (let y = 0; y < h; y++) {
        const a = ink(x - 1, y), b = ink(x, y);
        if (side > 0 ? b && !a : a && !b) run[x]++;
        if (b) { first = Math.min(first, x); last = Math.max(last, x + 1); }
      }
    }
    // A stem gives one tall step within a pixel or two; a slope spreads it out.
    for (let x = 1; x <= w; x++) {
      const long = run[x - 1] + run[x] + run[x + 1];
      if (long > EM * 0.17 && run[x] >= run[x - 1] && run[x] > run[x + 1]) edges.push({ x: x + side * inset, long });
    }
  }
  if (last <= first) return [];
  edges.push({ x: first + inset * 2, long: EM * 0.1 }, { x: last - inset * 2, long: EM * 0.1 });
  const kept: number[] = [];
  for (const e of edges.sort((a, b) => b.long - a.long)) if (kept.every((x) => Math.abs(x - e.x) > pitch * 0.7)) kept.push(e.x);
  kept.sort((a, b) => a - b);
  const out = [kept[0]];
  for (let i = 1; i < kept.length; i++) {
    const n = Math.max(1, Math.round((kept[i] - kept[i - 1]) / pitch));
    for (let k = 1; k <= n; k++) out.push(kept[i - 1] + ((kept[i] - kept[i - 1]) * k) / n);
  }
  return out;
}

/** Lamps down one wire: the ends of every stroke are met exactly, the rest is spaced evenly. */
function hangers(r: Raster, x: number, pitch: number, inset: number): number[] {
  const { data, width: w, height: h } = r;
  const c = clamp(Math.floor(x), 0, w - 1);
  const out: number[] = [];
  let from = -1;
  for (let y = 0; y <= h; y++) {
    const on = y < h && data[y * w + c] > 127;
    if (on && from < 0) from = y;
    if (on || from < 0) continue;
    const room = y - from - inset * 2;
    if (room < pitch * 0.45) { if (y - from > EM * 0.012) out.push((from + y) / 2); }
    else {
      const n = Math.max(1, Math.round(room / pitch));
      for (let k = 0; k <= n; k++) out.push(from + inset + (room * k) / n);
    }
    from = -1;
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
 */
export function hangBokehWord(source: string, font: string, box: number[], ax: number, ay: number, spacing: number, least: number, loose: number, seed: number): BokehCurtain {
  const none: BokehCurtain = { lamps: new Float32Array(4), warm: new Float32Array(1), wires: new Float32Array(4), count: 0, bright: 0, strands: 0 };
  const text = source.trim();
  if (!text) return none;
  const width = box[2] - box[0];
  const height = box[3] - box[1];
  const leading = /[\u2e80-\uffff]/.test(text) ? 1.04 : /[a-z]/.test(text) ? 0.96 : 0.8;
  // One line or several: whichever lets the letters grow larger.
  const trials = [false, true].map((wrap) => {
    const block = fitText(text, { font, leading, align: ax < 0 ? 'left' : ax > 0 ? 'right' : 'center', tracking: -0.012 }, { width, height: height * 1.3, wrap });
    const rasters = block.glyphs.map((q) => rasterize(q.ch, font, EM, PAD));
    const ink = inkOf(block, rasters);
    const grow = Math.min(width / Math.max(1, ink[2] - ink[0]), height / Math.max(1, ink[3] - ink[1]));
    return { block, rasters, ink, grow, size: block.size * grow };
  });
  const { block, rasters, ink, grow, size } = trials[0].size >= trials[1].size * 0.9 ? trials[0] : trials[1];
  if (!block.glyphs.length) return none;
  const k = size / EM;
  const wide = (ink[2] - ink[0]) * grow;
  const high = (ink[3] - ink[1]) * grow;
  const left = box[0] + (width - wide) * (ax + 1) * 0.5;
  const top = box[3] - (height - high) * (1 - ay) * 0.5;

  // Small letters get their lamps closer together, or a stem would be a single wire.
  let pitch = Math.max(least, Math.min(spacing, spacing * (size / least) * 0.021));
  for (;;) {
    const lamps: number[] = [];
    const warm: number[] = [];
    const wires: number[] = [];
    const cache = new Map<string, number[]>();
    block.glyphs.forEach((q, u) => {
      const r = rasters[u];
      let spots = cache.get(q.ch);
      if (!spots) {
        spots = [];
        const p = pitch / k;
        for (const x of columns(r, p, p * 0.2)) {
          const ys = hangers(r, x, p * 0.5, p * 0.2);
          if (ys.length) spots.push(x, ys.length, ...ys);
        }
        cache.set(q.ch, spots);
      }
      for (let i = 0; i < spots.length; i += 2 + spots[i + 1]) {
        const id = wires.length / 4;
        const deep = hash(id, 11, seed) * 2 - 1;
        const x = left + (q.x * grow - ink[0] * grow) + (spots[i] - r.ox) * k + (hash(id, 12, seed) - 0.5) * loose * pitch * 0.5;
        let low = 1e9, up = -1e9;
        for (let j = 0; j < spots[i + 1]; j++) {
          const n = lamps.length / 4;
          const y = top - ((q.y * grow - ink[1] * grow) + (spots[i + 2 + j] - r.oy) * k) + (hash(n, 13, seed) - 0.5) * loose * pitch;
          lamps.push(x, y, deep, hash(n, 14, seed));
          warm.push(hash(n, 17, seed));
          low = Math.min(low, y); up = Math.max(up, y);
        }
        wires.push(x, low, up, hash(id, 18, seed));
      }
    });
    const count = lamps.length / 4;
    if (count > MOST) { pitch *= Math.max(1.05, Math.sqrt(count / MOST)); continue; }
    if (!count) return none;
    // Most lamps are alike, a few are far brighter. In focus they all burn white; out of focus the few draw the picture.
    // A small word gets fewer and weaker ones, so its light stays as thin as a large one's.
    const share = Math.min(1.1, Math.sqrt((wide * high) / (least * least * 5000)));
    const few = Math.min(0.3, (FEW * share) / count);
    const order: number[] = [];
    for (const some of [true, false]) for (let i = 0; i < count; i++) if (lamps[i * 4 + 3] < few === some) order.push(i);
    const bright = order.findIndex((i) => lamps[i * 4 + 3] >= few);
    const sorted = order.flatMap((i) => {
      const u = lamps[i * 4 + 3];
      return [lamps[i * 4], lamps[i * 4 + 1], lamps[i * 4 + 2], u < few ? share * (17 + 60 * (u / few) ** 1.5) : 0.6 + 0.4 * u];
    });
    return { lamps: new Float32Array(sorted), warm: new Float32Array(order.map((i) => warm[i])), wires: new Float32Array(wires), count, bright: bright < 0 ? count : bright, strands: wires.length / 4 };
  }
}
