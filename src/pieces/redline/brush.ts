import { clamp, hash, noise1, smooth, stream } from '../../core';

/** One pull of the pencil, sampled along its path. */
export interface RedlineStroke {
  n: number;
  x: Float32Array;
  y: Float32Array;
  /** Half width in px and pressure 0..1 at each sample. */
  w: Float32Array;
  p: Float32Array;
  /** When the tip passes each sample, 0..1 of the stroke. */
  at: Float32Array;
  /** Natural length of the stroke and of the pause before it, in seconds. */
  dur: number;
  gap: number;
  /** Begin and end within its mark, 0..1. Filled in once the mark is complete. */
  from: number;
  to: number;
  /** Which handwritten glyph it belongs to; -1 for proof marks. */
  glyph: number;
}

export interface RedlineHand {
  /** Stroke width in px. */
  width: number;
  /** 0..1 */
  pressure: number;
  /** 0 = furious, 1 = tidy. */
  neat: number;
  seed: number;
}

/** Centripetal Catmull–Rom through the points, as evenly spaced samples. */
function redlineCurve(pts: readonly number[], stride: number, step: number): { x: number[]; y: number[]; k: number[] } {
  const n = pts.length / stride;
  const P = (i: number): [number, number, number] => [pts[i * stride], pts[i * stride + 1], stride > 2 ? pts[i * stride + 2] : 1];
  const fx: number[] = [], fy: number[] = [], fk: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const b = P(i), c = P(i + 1);
    const a = i ? P(i - 1) : [2 * b[0] - c[0], 2 * b[1] - c[1], b[2]];
    const d = i < n - 2 ? P(i + 2) : [2 * c[0] - b[0], 2 * c[1] - b[1], c[2]];
    const gap = (u: number[], v: number[]) => Math.max(1e-3, Math.sqrt(Math.hypot(u[0] - v[0], u[1] - v[1])));
    const ab = gap(a, b), bc = gap(b, c), cd = gap(c, d);
    const m = (j: 0 | 1) => {
      const m1 = bc * ((b[j] - a[j]) / ab - (c[j] - a[j]) / (ab + bc) + (c[j] - b[j]) / bc);
      const m2 = bc * ((c[j] - b[j]) / bc - (d[j] - b[j]) / (bc + cd) + (d[j] - c[j]) / cd);
      return [m1, m2];
    };
    const [x1, x2] = m(0), [y1, y2] = m(1);
    const parts = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let q = i ? 1 : 0; q <= parts; q++) {
      const u = q / parts, u2 = u * u, u3 = u2 * u;
      const h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = 3 * u2 - 2 * u3, h3 = u3 - u2;
      fx.push(h0 * b[0] + h1 * x1 + h2 * c[0] + h3 * x2);
      fy.push(h0 * b[1] + h1 * y1 + h2 * c[1] + h3 * y2);
      fk.push(b[2] + (c[2] - b[2]) * u);
    }
  }
  const x = [fx[0]], y = [fy[0]], k = [fk[0]];
  let left = step;
  for (let i = 1; i < fx.length; i++) {
    let dx = fx[i] - fx[i - 1], dy = fy[i] - fy[i - 1];
    let len = Math.hypot(dx, dy);
    let px = fx[i - 1], py = fy[i - 1];
    while (len >= left) {
      const u = left / len;
      px += dx * u;
      py += dy * u;
      x.push(px);
      y.push(py);
      k.push(fk[i]);
      dx = fx[i] - px;
      dy = fy[i] - py;
      len -= left;
      left = step;
    }
    left -= len;
  }
  x.push(fx[fx.length - 1]);
  y.push(fy[fy.length - 1]);
  k.push(fk[fk.length - 1]);
  return { x, y, k };
}

/**
 * Draw the path the way a hand does: slow at both ends and in the bends, fast in between, lighter
 * where it is fast, with a tremor that belongs to time and not to distance.
 */
export function redlineStroke(pts: readonly number[], hand: RedlineHand, o: {
  stride?: 2 | 3;
  /** Pause before it, seconds. */
  gap?: number;
  /** 0 = stops dead, 1 = leaves the paper while still moving. */
  flick?: number;
  /** Weight of this stroke, 1 = normal. */
  weight?: number;
  /** Pace, 1 = normal. */
  haste?: number;
  /** How much heavier it gets when pulled down than when pushed up: little for a mark, a lot for a letter. */
  swell?: number;
  glyph?: number;
  /** Size of what is being drawn, px: sets the pace, since hands take about as long for big shapes as for small. */
  scale: number;
}): RedlineStroke {
  const { stride = 2, gap = 0.05, flick = 0.3, weight = 1, haste = 1, swell = 0.3, glyph = -1, scale } = o;
  const step = Math.max(0.9, hand.width * 0.3);
  const c = redlineCurve(pts, stride, step);
  const n = c.x.length;
  const x = Float32Array.from(c.x), y = Float32Array.from(c.y);
  const at = new Float32Array(n), w = new Float32Array(n), p = new Float32Array(n);
  const length = step * (n - 1);
  const speed = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const s = i / Math.max(1, n - 1);
    const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3);
    const ux = x[i] - x[a], uy = y[i] - y[a], vx = x[b] - x[i], vy = y[b] - y[i];
    const bend = i > 2 && i < n - 3 ? Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) / (3 * step) : 0;
    const free = (0.02 + s) ** 0.6 * (0.02 + flick * 0.5 + 1 - s) ** 0.6; // minimum-jerk speed, seen along the path
    speed[i] = free / (1 + (bend * scale * 0.12) ** 0.7);
    if (i) { sum += 2 / (speed[i] + speed[i - 1]); at[i] = sum; }
  }
  let top = 0;
  for (let i = 0; i < n; i++) { at[i] = sum ? at[i] / sum : i ? 1 : 0; top = Math.max(top, speed[i]); }
  const dur = (0.055 + 0.13 * (length / scale) ** 0.62) / haste;
  const loose = 1 - hand.neat;
  const shake = hand.width * (0.05 + 0.16 * loose);
  for (let i = 0; i < n; i++) {
    const time = at[i] * dur * 11 + hand.seed * 7.31;
    x[i] += noise1(time, hand.seed) * shake;
    y[i] += noise1(time, hand.seed + 0.5) * shake;
    const s = i / Math.max(1, n - 1);
    const fast = speed[i] / top;
    const land = 0.5 + 0.5 * smooth(0, Math.min(0.5, (hand.width * 1.3) / Math.max(1, length)), s);
    // A sharpened pencil held at a slant: heavy when it is pulled down, a hairline when it is pushed up.
    const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2);
    const heavy = (y[b] - y[a]) / Math.max(1e-6, Math.hypot(x[b] - x[a], y[b] - y[a]));
    const lift = 1 - flick * 0.85 * smooth(1 - Math.min(0.55, (hand.width * 7) / Math.max(1, length)), 1, s);
    const breath = 1 + noise1(s * length * 0.035 / Math.max(1, hand.width * 0.2) + 9, hand.seed + 0.2) * 0.13;
    p[i] = clamp((0.5 + 0.5 * hand.pressure) * weight * land * lift * breath * (1.12 - 0.28 * fast) * (1 + 0.16 * swell * heavy));
    w[i] = hand.width * 0.5 * c.k[i] * (0.52 + 0.62 * p[i]) * (0.35 + 0.65 * lift) * (1.03 + 0.38 * swell * heavy);
  }
  return { n, x, y, w, p, at, dur, gap, from: 0, to: 1, glyph };
}

/** Index (with fraction) of the sample the tip has reached at progress u. */
export function redlineReach(s: RedlineStroke, u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return s.n - 1;
  let lo = 0, hi = s.n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (s.at[mid] <= u) lo = mid; else hi = mid; }
  return lo + (u - s.at[lo]) / Math.max(1e-6, s.at[hi] - s.at[lo]);
}

const REDLINE_LEVELS = 9;
const REDLINE_TILE = 256;
let redlineToothMap: Float32Array | null = null;

/** Paper tooth: height of every point of the sheet, ranked 0..1, tiling. Peaks take wax first. */
export function redlineTooth(): { data: Float32Array; size: number } {
  const N = REDLINE_TILE;
  if (!redlineToothMap) {
    const r = stream(20);
    const raw = new Float32Array(N * N);
    for (let i = 0; i < raw.length; i++) raw[i] = r();
    const blur = (src: Float32Array, k: number[]) => {
      const mid = new Float32Array(N * N), out = new Float32Array(N * N);
      const h = (k.length - 1) / 2;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let q = -h; q <= h; q++) s += src[y * N + ((x + q + N) % N)] * k[q + h]; mid[y * N + x] = s; }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let q = -h; q <= h; q++) s += mid[((y + q + N) % N) * N + x] * k[q + h]; out[y * N + x] = s; }
      return out;
    };
    const norm = (a: Float32Array) => { let m = 0, v = 0; for (const q of a) m += q / a.length; for (const q of a) v += (q - m) ** 2 / a.length; const d = Math.sqrt(v); return a.map((q) => (q - m) / d); };
    const fine = norm(blur(raw, [0.25, 0.5, 0.25]));
    const felt = norm(blur(raw, [0.06, 0.12, 0.2, 0.24, 0.2, 0.12, 0.06]));
    const sum = fine.map((v, i) => v * 0.7 + felt[i] * 0.75);
    // Rank instead of raw height, so "coverage 0.4" really covers 40% of the sheet.
    const order = Array.from(sum.keys()).sort((a, b) => sum[b] - sum[a]);
    redlineToothMap = new Float32Array(N * N);
    order.forEach((i, k) => { redlineToothMap![i] = k / order.length; });
  }
  return { data: redlineToothMap, size: N };
}

/** Where wax sticks at each amount of pressure (white), and where it piles up (black): the same for every colour. */
let redlineMoulds: { lit: HTMLCanvasElement; deep: HTMLCanvasElement }[] | null = null;
function redlineMould() {
  if (redlineMoulds) return redlineMoulds;
  const { data, size } = redlineTooth();
  const picture = (tone: number, alpha: (height: number) => number) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    const img = ctx.createImageData(size, size);
    const px = new Uint32Array(img.data.buffer);
    for (let i = 0; i < px.length; i++) px[i] = (Math.round(255 * alpha(data[i])) << 24) | tone;
    ctx.putImageData(img, 0, 0);
    return c;
  };
  redlineMoulds = Array.from({ length: REDLINE_LEVELS }, (_, l) => {
    const cover = 0.1 + (0.88 * l) / (REDLINE_LEVELS - 1);
    return {
      lit: picture(0xffffff, (h) => 0.94 * clamp((cover - h) / 0.2 + 0.5)), // 1 on the peaks, 0 in the valleys
      deep: picture(0, (h) => 0.12 * clamp((cover - h) * 1.4)), // a little darker and glossier
    };
  });
  return redlineMoulds;
}

/** A coloured pencil: one tooth texture per amount of pressure, fixed to the paper. */
export class RedlineWax {
  readonly color: string;
  private tiles: HTMLCanvasElement[];
  private fills = new WeakMap<CanvasRenderingContext2D, CanvasPattern[]>();
  constructor(color: string) {
    this.color = color;
    this.tiles = redlineMould().map(({ lit, deep }) => {
      const c = document.createElement('canvas');
      c.width = c.height = lit.width;
      const ctx = c.getContext('2d', { willReadFrequently: true })!; // kept in main memory: used by CPU and GPU canvases
      ctx.drawImage(lit, 0, 0);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.globalCompositeOperation = 'source-atop';
      ctx.drawImage(deep, 0, 0);
      return c;
    });
  }
  /** Tooth size in px per texel; the pattern stays put on the paper whatever the stroke does. */
  patterns(ctx: CanvasRenderingContext2D, grain: number): CanvasPattern[] {
    let f = this.fills.get(ctx);
    if (!f) this.fills.set(ctx, (f = this.tiles.map((t) => ctx.createPattern(t, 'repeat')!)));
    for (const p of f) p.setTransform({ a: grain, b: 0, c: 0, d: grain, e: 0, f: 0 });
    return f;
  }
}

/** Lay down part of a stroke. `fade` takes wax off again, valleys first. */
export function redlineInk(ctx: CanvasRenderingContext2D, s: RedlineStroke, wax: RedlineWax, grain: number, o: { from?: number; to?: number; fade?: number; rich?: boolean } = {}) {
  const { from = 0, to = s.n - 1, fade = 0, rich = true } = o;
  if (to - from < 0.01 || fade >= 1) return;
  const pat = wax.patterns(ctx, grain);
  // Runs of similar pressure share one shape and one texture. Runs end now and then so that a
  // stroke crossing itself builds up like wax does.
  const longest = 26;
  let i = Math.floor(from);
  const end = Math.ceil(to);
  const level = (k: number) => clamp(s.p[k]) * (REDLINE_LEVELS - 1) * (1 - fade);
  while (i < end) {
    const l = Math.round(level(i));
    let j = i + 1;
    while (j < end && j - i < longest && Math.abs(level(j) - l) < 1.1) j++;
    const a = Math.max(from, i), b = Math.min(to, j);
    const first = i === Math.floor(from), last = j >= end;
    const layer = (k: number, off: number, fill: string | CanvasPattern, alpha: number) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fill;
      ctx.beginPath();
      redlineRibbon(ctx, s, a, b, k, off, first, last);
      ctx.fill();
    };
    if (rich) layer(1.12, 0, pat[clamp(l - 3, 0, REDLINE_LEVELS - 1)], 1);
    layer(0.86, 0.06, pat[clamp(l, 0, REDLINE_LEVELS - 1)], 1);
    layer(0.66, 0.06, pat[clamp(l + 2, 0, REDLINE_LEVELS - 1)], 0.95); // the core is dense, the grain shows at the edge
    layer(0.74, 0, wax.color, 0.46 * clamp(s.p[i]) * (1 - fade));
    i = j;
  }
  ctx.globalAlpha = 1;
}

function redlineRibbon(ctx: CanvasRenderingContext2D, s: RedlineStroke, a: number, b: number, k: number, off: number, capA: boolean, capB: boolean) {
  const lo = Math.floor(a), hi = Math.ceil(b);
  const point = (i: number) => {
    const q = clamp(i, a, b);
    const m = Math.min(s.n - 2, Math.floor(q));
    const f = q - m;
    return [s.x[m] + (s.x[m + 1] - s.x[m]) * f, s.y[m] + (s.y[m + 1] - s.y[m]) * f, s.w[m] + (s.w[m + 1] - s.w[m]) * f];
  };
  const side: number[] = [];
  let ex = 0, ey = 0, er = 0, en = 0;
  for (let i = lo; i <= hi; i++) {
    const [x, y, w] = point(i);
    const p = Math.max(0, i - 1), q = Math.min(s.n - 1, i + 1);
    let nx = -(s.y[q] - s.y[p]), ny = s.x[q] - s.x[p];
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    const r = w * k;
    const cx = x + w * off, cy = y + w * off;
    if (i === lo) {
      if (capA) ctx.arc(cx, cy, r, Math.atan2(ny, nx), Math.atan2(-ny, -nx));
      else { ctx.moveTo(cx + nx * r, cy + ny * r); ctx.lineTo(cx - nx * r, cy - ny * r); }
    } else ctx.lineTo(cx - nx * r, cy - ny * r);
    side.push(cx + nx * r, cy + ny * r);
    ex = cx; ey = cy; er = r; en = Math.atan2(ny, nx);
  }
  if (capB) ctx.arc(ex, ey, er, en + Math.PI, en);
  for (let i = side.length - 2; i >= 0; i -= 2) ctx.lineTo(side[i], side[i + 1]);
  ctx.closePath();
}

/** Small personal irregularity, the same every time for the same seed. */
export const redlineJit = (seed: number, k: number) => hash(seed, k, 3.7) * 2 - 1;
