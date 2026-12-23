import { clamp, fontAt, rasterize, smooth } from '../../core';
import { readStretchOutline, type StretchKind } from './outline';

/**
 * Makes one glyph of any font wider or taller the way a type designer would.
 *
 * outline.ts gives the letter as a handful of points and curves. Here every point gets a place on two
 * rulers, one per axis. Slices of a ruler that hold a stem are stiff, the space between stems gives:
 * nine-slice scaling with as many slices as the character has strokes. Curves open at their extremes.
 * After that each side is moved in or out until its stroke is as thick as it was, which is what keeps
 * the diagonals right; and when space runs out, all strokes get thinner before any gap closes.
 */
export interface StretchGlyph {
  /** Ink size in raster pixels, and the mean thickness of a stroke. */
  width: number;
  height: number;
  stroke: number;
  /** Bottom edge of the ink relative to the baseline, in raster pixels. Positive is below. */
  drop: number;
  /** Smallest size, against the natural one, at which the strokes can keep their weight. Below it everything shrinks. */
  small: number;
  /** How far sides may be moved to correct their stroke, 0..1. Below 1 for outlines too dense or odd for it. */
  trust: number;
  /** The outline cannot be taken apart safely: scale it as a whole, and only a little. */
  plain: boolean;
  /** Allowed width / height. */
  ratio: [number, number];
  /** Never stretched, only scaled: pictures and punctuation. */
  still: boolean;
  /** Its width is given by its strokes: I, l, ！. It may only get taller. */
  narrow: boolean;
  /** The same the other way round: 一. */
  flat: boolean;
  /** A colour emoji: no outline, only a picture. */
  picture?: HTMLCanvasElement;

  n: number;
  x: Float64Array;
  y: Float64Array;
  prev: Int32Array;
  next: Int32Array;
  starts: number[];
  kind: StretchKind[];
  corner: Uint8Array;
  ax: Float64Array;
  ay: Float64Array;
  bx: Float64Array;
  by: Float64Array;
  rulers: [StretchRuler, StretchRuler];
  /** Places where a stroke is measured, and places where the white between strokes is. */
  ink: StretchProbe[];
  white: StretchProbe[];
  /** How freely a side may move to correct its stroke. Sides that make the outer shape stay put, the inner ones move. */
  free: Float64Array;
  /** Dots: contours that move but never change size. */
  dots: { from: number; to: number; x: number; y: number }[];
}
interface StretchRuler {
  /** Natural length of every slice. */
  slice: Float64Array;
  /** 1 = belongs to a stem. */
  stiff: Float64Array;
  /** Share of the extra length it takes. */
  give: Float64Array;
  /** Every point sits halfway between two marks, which are mostly the same one. */
  lo: Int32Array;
  hi: Int32Array;
  /** White between two parallel strokes: from mark, to mark, how much of it is needed (in strokes). */
  gaps: { a: number; b: number; need: number }[];
  /** For slices outside any gap: the run of soft slices they belong to. */
  runs: { a: number; b: number }[];
}
/** From a spot on side `a` straight across to a spot on side `b`. */
interface StretchProbe {
  a: number; u: number; b: number; v: number;
  far: number;
  /** Direction it looks in. */
  nx: number; ny: number;
  /** Length of outline it speaks for. */
  share: number;
}

const GRAIN = 300; // font size the outline is traced at
const THIN = 0.4; // strokes never get thinner than this share of their weight
const AIR = 0.8; // white between strokes, in strokes
/** How much white a gap needs, given what it had. Where parts nearly touch by design they may go on doing so. */
const airFor = (own: number) => (own < 0.35 ? own : clamp(own, 0.45, AIR));
/** Strokes are never thinner than this against the size of their letter: boxes up to this many times the natural size are verified. */
export const STRETCH_BIG = 1.6;
const pictureLike = /\p{Emoji_Presentation}|\ufe0f|\u200d/u;
const smallMark = /^[.,:;'"`´^~*°·…‥、。，．・：；’‘“”〝〞﹑﹐﹒-]$/;
const tallMark = /^[!?！？%％&＆@#＃/／()（）[\]「」『』《》〈〉【】$€¥£+=＋＝]$/;

export function readStretchGlyph(ch: string, font: string): StretchGlyph | null {
  if (!ch) return null;
  const r = rasterize(ch, font, GRAIN);
  const o = readStretchOutline(r);
  if (!o) return null;
  const { n, stroke } = o;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { x0 = Math.min(x0, o.x[i]); x1 = Math.max(x1, o.x[i]); y0 = Math.min(y0, o.y[i]); y1 = Math.max(y1, o.y[i]); }
  const prev = new Int32Array(n);
  o.next.forEach((j, i) => { prev[j] = i; });
  const g: StretchGlyph = {
    width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0), stroke, drop: y1 - r.oy, small: 1, ratio: [0.2, 5], trust: 1, plain: false, still: false, narrow: false, flat: false,
    n, x: Float64Array.from(o.x, (v) => v - x0), y: Float64Array.from(o.y, (v) => v - y0), prev, next: Int32Array.from(o.next), starts: o.starts,
    kind: o.kind, corner: Uint8Array.from(o.corner, Number), ax: Float64Array.from(o.ax), ay: Float64Array.from(o.ay), bx: Float64Array.from(o.bx), by: Float64Array.from(o.by),
    rulers: [] as unknown as StretchGlyph['rulers'], ink: [], white: [], dots: [], free: new Float64Array(n).fill(1),
  };
  const own = g.width / g.height;
  if (pictureLike.test(ch)) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(g.width);
    c.height = Math.ceil(g.height);
    const pen = c.getContext('2d')!;
    pen.font = fontAt(font, GRAIN);
    pen.fillText(ch, r.ox - x0, r.oy - y0);
    g.picture = c;
  }
  if (/^[■□●○◆▲▼★♥]$/.test(ch)) { // a block fills its cell
    g.plain = true;
    g.ratio = [own / 8, own * 8];
    g.small = 0.02;
    return g;
  }
  if (g.picture || smallMark.test(ch)) {
    g.still = true;
    g.ratio = [own, own];
    return g;
  }
  stretchMeasure(g);
  g.rulers = [stretchRuler(g, 0), stretchRuler(g, 1)];
  stretchLimits(g, tallMark.test(ch), o.traced.map((l) => l.map((v, i) => v - (i % 2 ? y0 : x0))));
  return g;
}

/* ---- reading the strokes ------------------------------------------------------------------------ */

const spotOn = (g: StretchGlyph, X: ArrayLike<number>, Y: ArrayLike<number>, H: ArrayLike<number>[], i: number, u: number, out: number[]) => {
  const j = g.next[i];
  if (g.kind[i] !== 'curve') { out[0] = X[i] + (X[j] - X[i]) * u; out[1] = Y[i] + (Y[j] - Y[i]) * u; return; }
  const v = 1 - u, b1 = 3 * v * v * u, b2 = 3 * v * u * u, b0 = v * v * v + b1, b3 = u * u * u + b2;
  out[0] = X[i] * b0 + X[j] * b3 + H[0][i] * b1 + H[2][i] * b2;
  out[1] = Y[i] * b0 + Y[j] * b3 + H[1][i] * b1 + H[3][i] * b2;
};

/** Look across the ink, and across the white, from the middle of every side. */
function stretchMeasure(g: StretchGlyph) {
  const { n, x, y, next, stroke } = g;
  const H = [g.ax, g.ay, g.bx, g.by];
  const sx: number[] = [], sy: number[] = [], ex: number[] = [], ey: number[] = [], of: number[] = [], u0: number[] = [], u1: number[] = [];
  const p = [0, 0], q = [0, 0];
  for (let i = 0; i < n; i++) {
    if (g.kind[i] === 'seam') continue;
    const cuts = g.kind[i] === 'line' ? 1 : 6;
    for (let k = 0; k < cuts; k++) {
      spotOn(g, x, y, H, i, k / cuts, p); spotOn(g, x, y, H, i, (k + 1) / cuts, q);
      sx.push(p[0]); sy.push(p[1]); ex.push(q[0]); ey.push(q[1]); of.push(i); u0.push(k / cuts); u1.push((k + 1) / cuts);
    }
  }
  const cast = (from: number, u: number, px: number, py: number, dx: number, dy: number, reach: number, facing: number): StretchProbe | null => {
    let near = reach, hit = -1, at = 0, face = 0;
    for (let k = 0; k < of.length; k++) {
      if (of[k] === from) continue;
      const vx = ex[k] - sx[k], vy = ey[k] - sy[k], det = dx * vy - dy * vx;
      if (Math.abs(det) < 1e-9) continue;
      const wx = sx[k] - px, wy = sy[k] - py;
      const t = (wx * vy - wy * vx) / det, s = (wx * dy - wy * dx) / det;
      if (t < 0.5 || t >= near || s < -1e-6 || s > 1 + 1e-6) continue;
      near = t; hit = k; at = s; face = Math.abs(det) / Math.hypot(vx, vy);
    }
    if (hit < 0 || face < facing) return null;
    let b = of[hit], v = u0[hit] + (u1[hit] - u0[hit]) * at;
    // Landing next to the tip of a curve means landing on its seam: that is where the stroke will be straight.
    const hx = px + dx * near, hy = py + dy * near;
    for (const k of [g.prev[b], next[b]]) if (g.kind[b] === 'curve' && g.kind[k] === 'seam' && Math.hypot(x[k] - hx, y[k] - hy) < stroke * (g.kind[from] === 'seam' ? 0.5 : 0.12)) { b = k; v = 0.5; break; }
    return { a: from, u, b, v, far: near, nx: dx, ny: dy, share: 0 };
  };
  /** Does the outline turn round the ink at point i, rather than into it? */
  const convex = (i: number) => {
    const a = g.prev[i], ux = g.kind[a] === 'curve' ? -g.bx[a] : g.ax[a], uy = g.kind[a] === 'curve' ? -g.by[a] : g.ay[a];
    return g.corner[i] && ux * g.ay[i] - uy * g.ax[i] > 0.3 * Math.hypot(ux, uy) * Math.hypot(g.ax[i], g.ay[i]);
  };
  for (let i = 0; i < n; i++) {
    const long = Math.hypot(x[next[i]] - x[i], y[next[i]] - y[i]);
    if (g.kind[i] !== 'seam' && long < 1.5) continue;
    // A seam has no length yet, but it speaks for the arcs on both sides.
    const weight = g.kind[i] === 'seam' ? (Math.hypot(x[g.prev[i]] - x[i], y[g.prev[i]] - y[i]) + Math.hypot(x[next[next[i]]] - x[i], y[next[next[i]]] - y[i])) * 0.25 : long;
    const cap = g.kind[i] !== 'seam' && convex(i) && convex(next[i]); // the end of a stroke: looking in from here is looking along it
    const spots = g.kind[i] === 'line' ? Math.round(clamp(long / stroke / 0.5, 1, 11)) : g.kind[i] === 'curve' && long > stroke * 0.7 ? 3 : 1;
    for (let c = 0; c < spots; c++) {
      const u = spots === 3 && g.kind[i] === 'curve' ? [0.5, 0.1, 0.9][c] : (c + 0.5) / spots;
      spotOn(g, x, y, H, i, u, p);
      let tx = g.ax[i], ty = g.ay[i];
      if (g.kind[i] === 'curve') {
        spotOn(g, x, y, H, i, u - 0.04, p); spotOn(g, x, y, H, i, u + 0.04, q);
        tx = q[0] - p[0]; ty = q[1] - p[1];
        spotOn(g, x, y, H, i, u, p);
      }
      const l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l;
      const inside = cast(i, u, p[0], p[1], nx, ny, stroke * 2.1, 0.9);
      if (inside && !(cap && long < inside.far * 1.1)) g.ink.push({ ...inside, share: weight / spots });
      const outside = cast(i, u, p[0], p[1], -nx, -ny, stroke * 3, 0.7);
      if (outside && outside.far > stroke * 0.15) g.white.push({ ...outside, share: weight / spots });
    }
  }
  const rim = (i: number) => Math.min(x[i], y[i], g.width - x[i], g.height - y[i]) < stroke * 0.1;
  for (let i = 0; i < n; i++) if (rim(i) && rim(next[i])) g.free[i] = 0.08;
  // Small loose parts are one thing each.
  for (let c = 0; c + 1 < g.starts.length; c++) {
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity, area = 0;
    for (let i = g.starts[c]; i < g.starts[c + 1]; i++) { l = Math.min(l, x[i]); r = Math.max(r, x[i]); t = Math.min(t, y[i]); b = Math.max(b, y[i]); area += x[i] * y[next[i]] - x[next[i]] * y[i]; }
    const size = Math.max(r - l, b - t);
    if (area > 0 && size < stroke * 1.9 && size < Math.max(g.width, g.height) * 0.4) g.dots.push({ from: g.starts[c], to: g.starts[c + 1], x: (l + r) / 2, y: (t + b) / 2 });
  }
}

/** Put the points on one ruler and find out which slices of it are stems. */
function stretchRuler(g: StretchGlyph, axis: 0 | 1): StretchRuler {
  const { n, next, prev, kind, stroke } = g;
  const p = axis ? g.y : g.x, w = axis ? g.x : g.y;
  const across = axis ? g.width : g.height;
  const along = axis ? [g.ay, g.by] : [g.ax, g.bx]; // handles in this direction
  const isSeam = (i: number) => kind[i] === 'seam' && Math.abs(axis ? g.ay[i] : g.ax[i]) > 0.5;

  // The inside and the outside of a round letter have their tips near one another: open them at the same place.
  const tips: number[] = [];
  for (let i = 0; i < n; i++) if (isSeam(i)) tips.push(i);
  tips.sort((a, b) => p[a] - p[b]);
  for (let a = 0; a < tips.length; ) {
    let b = a, sum = 0;
    while (b < tips.length && p[tips[b]] - p[tips[a]] < stroke * 0.4) sum += p[tips[b++]];
    const at = sum / (b - a);
    for (const i of tips.slice(a, b)) {
      const j = next[i], before = prev[i], shift = at - p[i];
      const la = p[i] - p[before], lb = p[next[j]] - p[j];
      if (Math.min(Math.abs(la), Math.abs(lb)) <= Math.abs(shift) * 2.5) continue;
      for (const [s, k] of [[before, (la + shift) / la], [j, (lb - shift) / lb]]) { along[0][s] *= k; along[1][s] *= k; }
      p[i] = p[j] = at;
    }
    a = b;
  }

  // Marks: one for every place where a point is, two where a curve can open.
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => p[a] - p[b]);
  const marks: number[] = [];
  const lo = new Int32Array(n), hi = new Int32Array(n);
  const open: number[] = []; // slices of no length
  for (let a = 0; a < n; ) {
    let b = a;
    while (b < n && p[order[b]] - p[order[a]] < 1.1) b++;
    const group = order.slice(a, b);
    const at = group.reduce((s, i) => s + p[i], 0) / group.length;
    const m = marks.push(at) - 1;
    const wide = group.some((i) => isSeam(i));
    if (wide) { marks.push(at); open.push(m); }
    for (const i of group) {
      lo[i] = m; hi[i] = wide ? m + 1 : m;
      p[i] = at;
    }
    for (const i of group) if (isSeam(i)) { const right = along[0][i] > 0; lo[i] = hi[i] = right ? m : m + 1; lo[next[i]] = hi[next[i]] = right ? m + 1 : m; }
    a = b;
  }
  const K = marks.length - 1;
  const slice = Float64Array.from({ length: K }, (_, k) => marks[k + 1] - marks[k]);
  const stem = new Float64Array(K), flat = new Float64Array(K), all = new Float64Array(K);
  const markAt = (v: number, up: boolean) => { let k = up ? 0 : K; if (up) while (k < K && marks[k] < v - 1.5) k++; else while (k > 0 && marks[k] > v + 1.5) k--; return k; };
  const where = (s: StretchProbe, end: 'a' | 'b') => { const i = s[end], u = end === 'a' ? s.u : s.v; return p[i] + (p[next[i]] - p[i]) * u; };

  for (const s of g.ink) {
    const i = s.a, up = Math.abs(axis ? s.ny : s.nx);
    if (up < 0.985 && !(up > 0.9 && (kind[i] === 'curve' || Math.abs(w[next[i]] - w[i]) < stroke * 0.6))) continue;
    const long = kind[i] === 'seam' ? s.share * 1.5 : s.share;
    const a = where(s, 'a'), b = a + (axis ? s.ny : s.nx) * s.far;
    for (let k = 0; k < K; k++) { const m = (marks[k] + marks[k + 1]) / 2; if (m > Math.min(a, b) && m < Math.max(a, b)) stem[k] += long / 2; }
  }
  for (let i = 0; i < n; i++) {
    if (kind[i] === 'seam') continue;
    const a = Math.min(lo[i], lo[next[i]]), b = Math.max(hi[i], hi[next[i]]);
    const dx = Math.abs(p[next[i]] - p[i]), dy = Math.abs(w[next[i]] - w[i]);
    if (dx < 0.5) continue;
    const level = kind[i] === 'line' ? clamp(1 - (dy / dx) * 3) : 0;
    for (let k = a; k < b; k++) { all[k]++; flat[k] += level; }
  }
  const tip = new Float64Array(K);
  for (const i of tips) { const k = Math.min(lo[i], lo[next[i]]); all[k]++; flat[k]++; tip[k] = Math.max(tip[k], Math.min(Math.abs(p[i] - p[prev[i]]), Math.abs(p[next[next[i]]] - p[i]))); }

  const stems = Float64Array.from(stem, (v) => smooth(across * 0.01, across * 0.05, v));
  const stiff = stems.slice();
  // Rounded ends, small fillets and slanted cuts keep their shape too.
  for (let i = 0; i < n; i++) {
    const du = Math.abs(p[next[i]] - p[i]), dw = Math.abs(w[next[i]] - w[i]);
    if (kind[i] === 'seam' || du > stroke * (kind[i] === 'curve' ? 1 : 0.8) || dw > stroke * (kind[i] === 'curve' ? 0.8 : 1.3) || (kind[i] === 'line' && (du < 1 || dw < 1))) continue;
    for (let k = Math.min(lo[i], lo[next[i]]), b = Math.max(hi[i], hi[next[i]]); k < b; k++) if (slice[k] > 0) stiff[k] = Math.max(stiff[k], 0.85);
  }
  for (const d of g.dots) {
    let a = K, b = 0;
    for (let i = d.from; i < d.to; i++) { a = Math.min(a, lo[i]); b = Math.max(b, hi[i]); }
    for (let k = a; k < b; k++) if (slice[k] > 0) stiff[k] = Math.max(stiff[k], 0.8);
  }

  const gaps = new Map<string, StretchRuler['gaps'][number]>();
  for (const s of g.white) {
    if (Math.abs(axis ? s.ny : s.nx) < 0.92) continue;
    const a = where(s, 'a'), b = a + (axis ? s.ny : s.nx) * s.far;
    const from = markAt(Math.min(a, b), true), to = markAt(Math.max(a, b), false);
    if (to <= from) continue;
    // White is never stiff, whatever small thing sticks into it.
    const slack = () => { let l = 0; for (let k = from; k < to; k++) l += slice[k] * (1 - stiff[k]); return l; };
    if (slack() < s.far * 0.45) for (let k = from; k < to; k++) stiff[k] = Math.min(stiff[k], Math.max(stems[k], 0.3));
    const loose = slack();
    if (loose > s.far * 0.3) gaps.set(`${from},${to}`, { a: from, b: to, need: airFor(s.far / stroke) });
  }
  // The blunt tip of an A or V is as wide as its strokes need it, not as wide as the letter.
  /** The next side along that is more than a rounded corner. */
  const beyond = (i: number, to: Int32Array) => { let k = to[i]; for (let c = 0; c < 2 && kind[k] === 'curve' && Math.hypot(p[next[k]] - p[k], w[next[k]] - w[k]) < stroke * 0.9; c++) k = to[k]; return k; };
  const leans = (i: number) => { const j = next[i], u = Math.abs(p[j] - p[i]) / (Math.hypot(p[j] - p[i], w[j] - w[i]) || 1); return u > 0.12 && u < 0.97 && Math.abs(w[j] - w[i]) > stroke; };
  for (let i = 0; i < n; i++) {
    const j = next[i];
    if (kind[i] !== 'line' || Math.abs(w[j] - w[i]) > 1 || Math.abs(p[j] - p[i]) > stroke * 3) continue;
    if (leans(beyond(i, prev)) && leans(beyond(i, next))) for (let k = Math.min(lo[i], lo[j]), b = Math.max(hi[i], hi[j]); k < b; k++) if (slice[k] > 0) stiff[k] = Math.max(stiff[k], 0.97);
  }
  // Only a single stem may have nothing that gives. Anything wider has a weakest place: its slopes.
  if (slice.reduce((s, l, k) => s + l * (1 - stiff[k]) ** 2, 0) < stroke * 0.1 && (axis ? g.height : g.width) > stroke * 3) for (let k = 0; k < K; k++) if (stem[k] < across * 0.35) stiff[k] = Math.min(stiff[k], 0.4);
  const give = Float64Array.from(slice, (l, k) => {
    const level = all[k] ? 0.35 + 0.65 * (flat[k] / all[k]) : 0.3; // empty between two loose parts: they should stay together
    // A rounded end does not open: that would make its stroke wider.
    return l > 0 ? l * (1 - stiff[k]) ** 2 * level : tip[k] > stroke * 0.8 ? tip[k] * level * 0.8 : 0;
  });
  const runs: StretchRuler['runs'] = [];
  for (let k = 0; k < K; ) {
    if (stiff[k] > 0.5) { k++; continue; }
    let b = k;
    while (b < K && stiff[b] <= 0.5) b++;
    runs.push({ a: k, b });
    k = b;
  }
  return { slice, stiff, give, lo, hi, gaps: [...gaps.values()], runs };
}

/** Try the letter at ever more extreme sizes and note where it stops holding together. */
function stretchLimits(g: StretchGlyph, mark: boolean, rough: number[][]) {
  const pen = new StretchPen();
  const { width: W, height: H, stroke } = g, own = W / H;
  /** 0 = broken, 1 = whole. `thin`, `lumps`: how much of that is allowed. */
  const holds = (w: number, h: number, thin: number, lumps: number) => {
    const s = pen.shape(g, w, h, 1, 1);
    if (s.thin < thin || s.air < 0.5 || s.lumps > lumps) return false;
    for (let i = 0; i < g.n; i++) if (Math.max(-pen.X[i], pen.X[i] - w, -pen.Y[i], pen.Y[i] - h) > stroke * 0.2) return false;
    return !pen.crossed(g);
  };
  const [rx, ry] = g.rulers;
  const soft = (r: StretchRuler) => r.give.reduce((a, b) => a + b, 0);
  // How much of the letter leans or bends: that part looks odd first.
  let lean = 0, all = 0;
  for (let i = 0; i < g.n; i++) {
    if (g.kind[i] === 'seam') continue;
    const dx = Math.abs(g.x[g.next[i]] - g.x[i]), dy = Math.abs(g.y[g.next[i]] - g.y[i]), l = Math.hypot(dx, dy);
    all += l;
    if (l > stroke * 0.8) lean += l * smooth(0.06, 0.3, Math.min(dx, dy) / (l || 1)) * (g.kind[i] === 'curve' && g.ax[i] * g.ay[i] === 0 && g.bx[i] * g.by[i] === 0 ? 0.15 : 1); // a quarter round is fine
  }
  const most = 4.6 - 2 * smooth(0.02, 0.5, lean / (all || 1));
  const rigid = [mark || soft(rx) < stroke * 0.05, soft(ry) < stroke * 0.05];

  g.narrow = rigid[0];
  g.flat = rigid[1] && !rigid[0];

  /** Walk away from the natural size along one axis for as long as the letter holds. */
  const reach = (axis: 0 | 1) => {
    let best = 1;
    if (rigid[axis]) return best;
    for (const k of [1.25, 1.6, 2, 2.6, 3.4, 4.6]) {
      const q = Math.min(k, most);
      if (!holds(axis ? W : W * q, axis ? H * q : H, 0, 0.09) || !holds(axis ? W * STRETCH_BIG : W * q * STRETCH_BIG, axis ? H * q * STRETCH_BIG : H * STRETCH_BIG, 0, 0.09)) break;
      best = q;
      if (q < k) break;
    }
    return best;
  };
  // Correct the strokes fully if the outline can take it, less if not. Without any correction points only
  // slide along the rulers, which cannot turn anything inside out.
  let score = 0;
  const { ratio } = g;
  const range = [1, 1];
  let best = -1;
  for (const trust of [1, 0.6, 0.25, 0]) {
    g.trust = trust;
    if (!holds(W, H, 0, 0.12) || !holds(W * STRETCH_BIG, H * STRETCH_BIG, 0, 0.12)) continue;
    const wide = reach(0), tall = reach(1);
    const now = Math.min(wide, most * 0.7) * Math.min(tall, most * 0.7) * (0.5 + trust / 2);
    if (now > score * 1.15) { score = now; best = trust; range[0] = wide; range[1] = tall; }
    if (wide > most * 0.6 && tall > most * 0.6) break;
  }
  g.trust = Math.max(0, best);
  if (best >= 0) {
    // What held along the way has to hold in between as well, at any size.
    const sound = (q: number, axis: 0 | 1, big: number) => holds((axis ? W : W * q) * big, (axis ? H * q : H) * big, big < 1 ? 0.42 : 0, 0.12);
    for (const axis of [0, 1] as const) {
      while (range[axis] > 1.05 && ![0.15, 0.35, 0.6, 0.8, 1].every((f) => sound(range[axis] ** f, axis, 1) && sound(range[axis] ** f, axis, 1.3) && sound(range[axis] ** f, axis, STRETCH_BIG))) range[axis] **= 0.8;
      if (range[axis] <= 1.05) range[axis] = 1;
    }
    // And once more at five steps from the narrowest to the widest.
    const steps = () => [0, 0.25, 0.5, 0.75, 1].every((f) => {
      const q = range[1] ** (f - 1) * range[0] ** f;
      return [1, STRETCH_BIG].every((big) => sound(Math.max(q, 1 / q), q < 1 ? 1 : 0, big));
    });
    for (let i = 0; i < 6 && !steps(); i++) { range[0] **= 0.85; range[1] **= 0.85; }
    ratio[0] = own / range[1]; ratio[1] = own * range[0];
    for (const size of [0.85, 0.72, 0.6, 0.5]) {
      if (![0, 0.25, 0.5, 0.75, 1].every((f) => sound(range[0] ** f, 0, size) && sound(range[1] ** f, 1, size))) break;
      g.small = size;
    }
  }
  // A letter that hardly moves is better scaled as a whole: a quarter either way goes unnoticed.
  if (!mark && !rigid[0] && range[0] * range[1] < 1.5) {
    g.plain = true;
    ratio[0] = own / 1.35; ratio[1] = own * 1.35;
    g.small = 1;
    // Reading it as curves may have let two parts touch. Then keep the traced outline as it is.
    pen.shape(g, W, H, 1, 0);
    if (pen.crossed(g, stroke * 0.005) && rough.length) stretchAsTraced(g, rough);
  }
}

/** Straight from the tracing: many short lines. Only good for scaling, but exactly what the font draws. */
function stretchAsTraced(g: StretchGlyph, loops: number[][]) {
  const n = loops.reduce((s, l) => s + l.length / 2, 0);
  const x: number[] = [], y: number[] = [], next: number[] = [];
  g.starts = [];
  for (const l of loops) {
    const from = x.length;
    g.starts.push(from);
    for (let i = 0; i < l.length; i += 2) { x.push(l[i]); y.push(l[i + 1]); next.push(x.length); }
    next[next.length - 1] = from;
  }
  g.starts.push(n);
  g.n = n;
  g.x = Float64Array.from(x); g.y = Float64Array.from(y); g.next = Int32Array.from(next);
  g.kind = x.map(() => 'line');
  g.ax = new Float64Array(n); g.ay = new Float64Array(n); g.bx = new Float64Array(n); g.by = new Float64Array(n);
  g.ink = []; g.white = []; g.dots = [];
}

/* ---- drawing ------------------------------------------------------------------------------------ */

/** Draws stretched glyphs. Holds the scratch space they share. */
export class StretchPen {
  X = new Float64Array(0);
  Y = new Float64Array(0);
  private H = [new Float64Array(0), new Float64Array(0), new Float64Array(0), new Float64Array(0)];
  private inset = new Float64Array(0);
  private seen = new Float64Array(0);
  private fit = new Float64Array(0);
  private marks = [new Float64Array(0), new Float64Array(0)];
  private len = new Float64Array(0);
  private p = [0, 0];
  private q = [0, 0];

  /** Lay one ruler out at length `want`. Returns how much of the needed white there is (1 = enough). */
  private lay(r: StretchRuler, want: number, scale: number, stroke: number, thin: number, out: Float64Array): number {
    const K = r.slice.length, { len } = this;
    let firm = 0, soft = 0, give = 0;
    for (let k = 0; k < K; k++) { len[k] = r.slice[k] * (1 - r.stiff[k]) * scale; firm += r.slice[k] * r.stiff[k] * scale * thin; give += r.give[k]; }
    const stem = (k: number) => r.slice[k] * r.stiff[k] * scale * thin;
    // Gaps that are too tight from the start open up first.
    for (const gap of r.gaps) {
      let rigid = 0, loose = 0;
      for (let k = gap.a; k < gap.b; k++) { rigid += stem(k); loose += len[k]; }
      const need = gap.need * stroke * scale * thin - rigid;
      if (loose < need && loose > 0) for (let k = gap.a; k < gap.b; k++) len[k] *= need / loose;
    }
    for (let k = 0; k < K; k++) soft += len[k];
    const space = want - firm;
    let off = 0;
    if (space >= soft) {
      const extra = space - soft;
      if (give > stroke * 0.05) for (let k = 0; k < K; k++) len[k] += (extra * r.give[k]) / give;
      else off = extra / 2; // nothing here can grow: a single stem keeps its width and stands in the middle
    } else {
      // Not enough room: all gaps shrink alike, except those already as tight as they may be.
      const width = this.width;
      if (width.length < K) this.width = new Float64Array(K * 2);
      this.width.fill(0, 0, K);
      const note = (a: number, b: number) => { let l = 0; for (let k = a; k < b; k++) l += len[k]; for (let k = a; k < b; k++) this.width[k] = this.width[k] ? Math.min(this.width[k], l) : l; };
      for (const gap of r.gaps) note(gap.a, gap.b);
      for (const run of r.runs) { let l = 0; for (let k = run.a; k < run.b; k++) l += len[k]; for (let k = run.a; k < run.b; k++) this.width[k] ||= l; }
      const tight = AIR * stroke * scale * thin;
      const part = (k: number, m: number) => Math.min(1, Math.max(tight / (this.width[k] || 1), m));
      let lo = 0, hi = 1;
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        let sum = 0;
        for (let k = 0; k < K; k++) sum += len[k] * part(k, mid);
        if (sum > space) hi = mid; else lo = mid;
      }
      let sum = 0;
      for (let k = 0; k < K; k++) { len[k] *= part(k, lo); sum += len[k]; }
      const left = Math.max(0, space) / (sum || 1);
      for (let k = 0; k < K; k++) len[k] *= Math.min(1.5, left);
    }
    let at = off;
    out[0] = at;
    for (let k = 0; k < K; k++) out[k + 1] = at += len[k] + stem(k);
    // Even without any soft part the ink never leaves its box.
    if (at > want + 0.01) for (let k = 0; k <= K; k++) out[k] *= want / at;
    let air = 1;
    for (const gap of r.gaps) air = Math.min(air, (out[gap.b] - out[gap.a]) / (gap.need * stroke * scale * thin));
    return air;
  }
  private width = new Float64Array(64);

  /** Fit the glyph to a w × h box at the origin. `scale` = size of its strokes against the traced ones. */
  shape(g: StretchGlyph, w: number, h: number, scale: number, lock: number): { thin: number; air: number; lumps: number } {
    const { n } = g;
    if (this.X.length < n) {
      this.X = new Float64Array(n); this.Y = new Float64Array(n);
      this.H = this.H.map(() => new Float64Array(n));
      this.inset = new Float64Array(n * 2); this.seen = new Float64Array(n * 2); this.fit = new Float64Array(n * 5);
    }
    if (g.plain || lock <= 0) {
      const { X, Y, H } = this, sx = w / g.width, sy = h / g.height;
      for (let i = 0; i < n; i++) { X[i] = g.x[i] * sx; Y[i] = g.y[i] * sy; H[0][i] = g.ax[i] * sx; H[1][i] = g.ay[i] * sy; H[2][i] = g.bx[i] * sx; H[3][i] = g.by[i] * sy; }
      return { thin: 1, air: 1, lumps: 0 };
    }
    const [rx, ry] = g.rulers;
    const K = Math.max(rx.slice.length, ry.slice.length);
    if (this.len.length < K) { this.len = new Float64Array(K); this.marks = [new Float64Array(K + 1), new Float64Array(K + 1)]; }
    const [mx, my] = this.marks;
    const lay = (t: number) => Math.min(this.lay(rx, w, scale, g.stroke, t, mx), this.lay(ry, h, scale, g.stroke, t, my));
    let thin = 1;
    if (lay(1) < 1) {
      let lo = THIN, hi = 1;
      for (let i = 0; i < 6; i++) { const mid = (lo + hi) / 2; if (lay(mid) < 1) hi = mid; else lo = mid; }
      thin = lo;
      lay(thin);
    }
    let air = this.place(g, scale, thin);
    if (air < 1 && thin > THIN) {
      // A slanted gap is still too tight: the same rule, once more for the whole letter.
      thin = Math.max(THIN, thin * Math.max(0.55, (air * AIR + 1) / (AIR + 1)));
      lay(thin);
      air = this.place(g, scale, thin);
    }
    if (lock < 1) {
      const { X, Y, H } = this, sx = w / g.width, sy = h / g.height;
      for (let i = 0; i < n; i++) {
        X[i] = g.x[i] * sx + (X[i] - g.x[i] * sx) * lock; Y[i] = g.y[i] * sy + (Y[i] - g.y[i] * sy) * lock;
        H[0][i] = g.ax[i] * sx + (H[0][i] - g.ax[i] * sx) * lock; H[1][i] = g.ay[i] * sy + (H[1][i] - g.ay[i] * sy) * lock;
        H[2][i] = g.bx[i] * sx + (H[2][i] - g.bx[i] * sx) * lock; H[3][i] = g.by[i] * sy + (H[3][i] - g.by[i] * sy) * lock;
      }
    }
    // How much of the outline belongs to a stroke of the wrong weight.
    let wrong = 0, all = 1e-9;
    for (const s of g.ink) {
      const k = this.span(g, s, 1) / (s.far * scale * thin);
      wrong += s.share * clamp(Math.max(k - 1.2, (0.8 - k) * 1.5));
      all += s.share;
    }
    return { thin, air, lumps: wrong / all };
  }

  /** Direction of a side as it lies now. */
  private dir(g: StretchGlyph, i: number, u: number, out: number[]) {
    const { X, Y, H } = this, j = g.next[i];
    if (g.kind[i] === 'seam') { out[0] = g.ax[i]; out[1] = g.ay[i]; return; }
    let dx = X[j] - X[i], dy = Y[j] - Y[i];
    if (g.kind[i] === 'curve') {
      if (u === 0) { if (H[0][i] || H[1][i]) { dx = H[0][i]; dy = H[1][i]; } }
      else if (u === 1) { if (H[2][i] || H[3][i]) { dx = -H[2][i]; dy = -H[3][i]; } }
      else {
        const v = 1 - u, a = v * v - 2 * v * u, b = 2 * v * u - u * u, c = 2 * v * u;
        dx = c * dx + a * H[0][i] + b * H[2][i]; dy = c * dy + a * H[1][i] + b * H[3][i];
      }
    }
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) { out[0] = g.ax[i] || 1; out[1] = g.ay[i]; } else { out[0] = dx / l; out[1] = dy / l; }
  }

  /** How far apart the two ends of a probe are now, seen from its first side: across the ink (1) or across the white (-1). */
  private span(g: StretchGlyph, s: StretchProbe, outward: number): number {
    const { X, Y, H, p, q } = this;
    this.dir(g, s.a, s.u, p);
    const nx = -p[1] * outward, ny = p[0] * outward;
    spotOn(g, X, Y, H, s.a, s.u, p); spotOn(g, X, Y, H, s.b, s.v, q);
    return (q[0] - p[0]) * nx + (q[1] - p[1]) * ny;
  }

  /** Points from the rulers, then every side moved until its stroke measures right. Returns the tightest gap against what it should be. */
  private place(g: StretchGlyph, scale: number, thin: number): number {
    const { n, kind, next, prev } = g;
    const { X, Y, H, inset, seen, p, q } = this;
    const [mx, my] = this.marks;
    const [rx, ry] = g.rulers;
    for (let i = 0; i < n; i++) { X[i] = (mx[rx.lo[i]] + mx[rx.hi[i]]) / 2; Y[i] = (my[ry.lo[i]] + my[ry.hi[i]]) / 2; }
    this.bend(g, scale * thin);
    const want = scale * thin;

    inset.fill(0, 0, n * 2); seen.fill(0, 0, n * 2); this.fit.fill(0, 0, n * 5); // two per side: where it starts and where it ends
    const dir = (i: number, u: number, out: number[]) => this.dir(g, i, u, out);
    const span = (s: StretchProbe, outward: number) => this.span(g, s, outward);
    const ends = (s: StretchProbe) => (kind[s.a] === 'curve' ? (s.u < 0.3 ? 1 : s.u > 0.7 ? 2 : 0) : 3);
    for (const s of g.ink) {
      const e = ends(s), free = g.free[s.a] / (g.free[s.a] + g.free[s.b]);
      const d = (span(s, 1) - s.far * want) * free, k = s.a * 2;
      if (e === 3) { const f = this.fit, i = s.a * 5; f[i] += s.share; f[i + 1] += s.share * s.u; f[i + 2] += s.share * s.u * s.u; f[i + 3] += s.share * d; f[i + 4] += s.share * d * s.u; continue; }
      if (e & 1) { inset[k] += d * s.share; seen[k] += s.share; }
      if (e & 2) { inset[k + 1] += d * s.share; seen[k + 1] += s.share; }
    }
    for (let k = 0; k < n * 2; k++) if (seen[k]) inset[k] /= seen[k];
    // A straight side may need more at one end than at the other; it turns a little then, and stays straight.
    for (let i = 0; i < n; i++) {
      const f = this.fit, m = f[i * 5];
      if (kind[i] === 'curve' || !m) continue;
      const mu = f[i * 5 + 1] / m, md = f[i * 5 + 3] / m, vu = f[i * 5 + 2] / m - mu * mu;
      const j = next[i], level = g.x[i] === g.x[j] || g.y[i] === g.y[j]; // upright stays upright
      const slope = vu > 0.02 && !level ? (f[i * 5 + 4] / m - mu * md) / vu : 0;
      inset[i * 2] = md - slope * mu; inset[i * 2 + 1] = md + slope * (1 - mu);
      seen[i * 2] = seen[i * 2 + 1] = 1;
    }
    for (let i = 0; i < n; i++) if (kind[i] === 'curve') { if (!seen[i * 2] && seen[i * 2 + 1]) inset[i * 2] = inset[i * 2 + 1] / 2; else if (!seen[i * 2 + 1] && seen[i * 2]) inset[i * 2 + 1] = inset[i * 2] / 2; }
    // Never grow a stroke into the white next to it.
    const limit = g.stroke * want;
    for (const s of g.white) {
      const ka = s.a * 2 + (s.u > 0.5 ? 1 : 0), kb = s.b * 2 + (s.v > 0.5 ? 1 : 0);
      if (inset[ka] >= 0 && inset[kb] >= 0) continue;
      const short = airFor(s.far / g.stroke) * limit - (span(s, -1) + inset[ka] + inset[kb]);
      if (short <= 0) continue;
      const a = Math.max(0, -inset[ka]), b = Math.max(0, -inset[kb]), k = Math.min(1, short / (a + b));
      for (const [i, d] of [[s.a, a * k], [s.b, b * k]]) { if (kind[i] === 'curve') inset[i === s.a ? ka : kb] += d; else { inset[i * 2] += d; inset[i * 2 + 1] += d; } }
    }

    // Move the points to where the moved sides meet.
    const { mX, mY } = this.room(n);
    for (let i = 0; i < n; i++) {
      const a = prev[i];
      let da = inset[a * 2 + 1], db = inset[i * 2];
      mX[i] = mY[i] = 0;
      if (!da && !db) continue;
      dir(a, 1, p); dir(i, 0, q);
      const ax = -p[1], ay = p[0], bx = -q[1], by = q[0];
      const det = ax * by - ay * bx;
      if (g.corner[i] && Math.abs(det) > 0.1) {
        // Both sides as they will lie, and the point where they cross.
        const turned = (k: number) => {
          if (kind[k] !== 'line') return;
          const j = next[k], d = inset[k * 2 + 1] - inset[k * 2], l = Math.hypot(X[j] - X[k], Y[j] - Y[k]) || 1;
          const s = d / l, c = Math.hypot(1, s), tx = p[0], ty = p[1];
          p[0] = (tx - ty * s) / c; p[1] = (ty + tx * s) / c;
        };
        const ox = ax * da, oy = ay * da, ux = bx * db, uy = by * db;
        turned(a);
        const cx = p[0], cy = p[1];
        p[0] = q[0]; p[1] = q[1];
        turned(i);
        const cross = cx * p[1] - cy * p[0];
        if (Math.abs(cross) > 0.08) {
          const s = ((ux - ox) * p[1] - (uy - oy) * p[0]) / cross;
          const vx = ox + cx * s, vy = oy + cy * s, l = Math.hypot(vx, vy), most = 3.2 * Math.max(Math.abs(da), Math.abs(db));
          const k = l > most ? most / l : 1;
          mX[i] = vx * k; mY[i] = vy * k;
          continue;
        }
      }
      if (g.corner[i] && ax * bx + ay * by < 0) continue; // a needle: leave its tip
      if (kind[a] !== 'curve' && kind[i] === 'curve') db = da; else if (kind[i] !== 'curve' && kind[a] === 'curve') da = db;
      else if (!seen[a * 2 + 1]) da = db; else if (!seen[i * 2]) db = da;
      const d = (da + db) / 2, l = Math.hypot(ax + bx, ay + by) || 1;
      mX[i] = ((ax + bx) / l) * d; mY[i] = ((ay + by) / l) * d;
    }
    // Moving points may shorten a side, but never turn it round.
    for (let round = 0; round < 2; round++) for (let i = 0; i < n; i++) {
      if (kind[i] === 'seam') continue;
      const j = next[i], ox = X[j] - X[i], oy = Y[j] - Y[i], l = Math.hypot(ox, oy);
      const less = -((mX[j] - mX[i]) * ox + (mY[j] - mY[i]) * oy) / (l || 1);
      if (less <= l * 0.8) continue;
      const k = (l * 0.8) / less;
      mX[i] *= k; mY[i] *= k; mX[j] *= k; mY[j] *= k;
    }
    for (let i = 0; i < n; i++) { X[i] += mX[i] * g.trust; Y[i] += mY[i] * g.trust; }
    for (const d of g.dots) {
      let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
      for (let i = d.from; i < d.to; i++) { l = Math.min(l, X[i]); r = Math.max(r, X[i]); t = Math.min(t, Y[i]); b = Math.max(b, Y[i]); }
      for (let i = d.from; i < d.to; i++) { X[i] = (l + r) / 2 + (g.x[i] - d.x) * want; Y[i] = (t + b) / 2 + (g.y[i] - d.y) * want; }
    }
    this.bend(g, want);
    // The middle of a curve: longer or shorter handles bring it to the right distance.
    for (const s of g.ink) {
      const i = s.a;
      if (kind[i] !== 'curve' || s.u !== 0.5) continue;
      const rest = (span(s, 1) - s.far * want) / 2;
      dir(i, 0.5, p);
      const lift = (H[0][i] + H[2][i]) * -p[1] + (H[1][i] + H[3][i]) * p[0];
      if (Math.abs(lift) < limit * 0.15) continue;
      const k = 1 + clamp((rest * 8) / 3 / lift, -0.22, 0.22);
      for (const v of H) v[i] *= k;
    }
    let air = 1;
    for (const s of g.white) {
      let room = span(s, -1);
      if (room < 0) room = Math.hypot(q[0] - p[0], q[1] - p[1]); // the sides turned past one another: no longer opposite, but still apart
      air = Math.min(air, room / (airFor(s.far / g.stroke) * limit));
    }
    return air;
  }

  /** Handles follow their curve: each is scaled with the box its curve spans, and both sides of a smooth point stay in line. */
  private bend(g: StretchGlyph, scale: number) {
    const { n, kind, next, prev } = g;
    const { X, Y, H } = this;
    for (let i = 0; i < n; i++) {
      if (kind[i] !== 'curve') { H[0][i] = H[1][i] = H[2][i] = H[3][i] = 0; continue; }
      const j = next[i], dx = g.x[j] - g.x[i], dy = g.y[j] - g.y[i];
      const sx = Math.abs(dx) > 0.8 ? Math.max(0, (X[j] - X[i]) / dx) : scale, sy = Math.abs(dy) > 0.8 ? Math.max(0, (Y[j] - Y[i]) / dy) : scale;
      H[0][i] = g.ax[i] * sx; H[1][i] = g.ay[i] * sy; H[2][i] = g.bx[i] * sx; H[3][i] = g.by[i] * sy;
    }
    for (let i = 0; i < n; i++) {
      const a = prev[i];
      if (g.corner[i] || (kind[a] !== 'curve' && kind[i] !== 'curve')) continue;
      let ux = -H[2][a], uy = -H[3][a], vx = H[0][i], vy = H[1][i];
      const la = Math.hypot(ux, uy), lb = Math.hypot(vx, vy);
      if (kind[a] === 'line') { ux = X[i] - X[a]; uy = Y[i] - Y[a]; } else if (kind[a] === 'seam') { ux = g.ax[a]; uy = g.ay[a]; }
      if (kind[i] === 'line') { vx = X[next[i]] - X[i]; vy = Y[next[i]] - Y[i]; } else if (kind[i] === 'seam') { vx = g.ax[i]; vy = g.ay[i]; }
      const lu = Math.hypot(ux, uy) || 1, lv = Math.hypot(vx, vy) || 1;
      const ka = kind[a] !== 'curve' ? 1 : kind[i] !== 'curve' ? 0 : lu, kb = kind[i] !== 'curve' ? 1 : kind[a] !== 'curve' ? 0 : lv;
      const tx = (ux / lu) * ka + (vx / lv) * kb, ty = (uy / lu) * ka + (vy / lv) * kb, l = Math.hypot(tx, ty);
      if (l < 1e-6) continue;
      if (kind[a] === 'curve') { H[2][a] = (-tx / l) * la; H[3][a] = (-ty / l) * la; }
      if (kind[i] === 'curve') { H[0][i] = (tx / l) * lb; H[1][i] = (ty / l) * lb; }
    }
    // A handle never reaches past the far end of its own curve: that would put a bulge there.
    for (let i = 0; i < n; i++) {
      if (kind[i] !== 'curve') continue;
      const w = Math.abs(X[next[i]] - X[i]) + scale, h = Math.abs(Y[next[i]] - Y[i]) + scale;
      for (const e of [0, 2]) {
        const k = Math.min(1, w / (Math.abs(H[e][i]) || 1e-6), h / (Math.abs(H[e + 1][i]) || 1e-6));
        H[e][i] *= k; H[e + 1][i] *= k;
      }
    }
  }

  private moveX = new Float64Array(0);
  private moveY = new Float64Array(0);
  private room(n: number) {
    if (this.moveX.length < n) { this.moveX = new Float64Array(n); this.moveY = new Float64Array(n); }
    return { mX: this.moveX, mY: this.moveY };
  }

  /** Does the outline, as shaped last, run through itself anywhere? */
  crossed(g: StretchGlyph, slack = g.stroke * 0.035): boolean {
    const { X, Y, H, p } = this;
    const px: number[] = [], py: number[] = [], loop: number[] = [], ends: number[] = [];
    for (let c = 0; c + 1 < g.starts.length; c++) {
      for (let i = g.starts[c]; i < g.starts[c + 1]; i++) {
        const cuts = g.kind[i] === 'curve' ? 5 : 1;
        for (let k = 0; k < cuts; k++) {
          spotOn(g, X, Y, H, i, k / cuts, p);
          const m = px.length - 1;
          if (m >= 0 && loop[m] === c && Math.hypot(p[0] - px[m], p[1] - py[m]) < 0.05) continue;
          px.push(p[0]); py.push(p[1]); loop.push(c);
        }
      }
      ends.push(px.length);
    }
    const m = px.length;
    const after = (i: number) => (ends.indexOf(i + 1) >= 0 ? (loop[i] ? ends[loop[i] - 1] : 0) : i + 1);
    const to = Int32Array.from({ length: m }, (_, i) => after(i));
    for (let i = 0; i < m; i++) {
      const a = to[i], l = Math.min(px[i], px[a]), r = Math.max(px[i], px[a]), t = Math.min(py[i], py[a]), b = Math.max(py[i], py[a]);
      for (let j = i + 1; j < m; j++) {
        const c = to[j];
        if (c === i || a === j || Math.max(px[j], px[c]) < l || Math.min(px[j], px[c]) > r || Math.max(py[j], py[c]) < t || Math.min(py[j], py[c]) > b) continue;
        const side = (k: number, u: number, v: number) => (px[v] - px[u]) * (py[k] - py[u]) - (py[v] - py[u]) * (px[k] - px[u]);
        const s1 = side(j, i, a), s2 = side(c, i, a), s3 = side(i, j, c), s4 = side(a, j, c);
        // Parts that touch by design graze each other by a hair. Only count what the eye could see.
        const e1 = slack * Math.hypot(px[a] - px[i], py[a] - py[i]), e2 = slack * Math.hypot(px[c] - px[j], py[c] - py[j]);
        if (((s1 > e1 && s2 < -e1) || (s1 < -e1 && s2 > e1)) && ((s3 > e2 && s4 < -e2) || (s3 < -e2 && s4 > e2))) return true;
      }
    }
    return false;
  }

  /** Add the glyph, fitted to a box, to the current path. `lock` = 1 keeps the weight of its strokes, 0 scales them along. */
  draw(ctx: CanvasRenderingContext2D, g: StretchGlyph, x: number, y: number, w: number, h: number, scale: number, lock: number) {
    this.shape(g, w, h, scale, lock);
    const { X, Y, H } = this;
    for (let c = 0; c + 1 < g.starts.length; c++) {
      const from = g.starts[c], end = g.starts[c + 1];
      ctx.moveTo(x + X[from], y + Y[from]);
      for (let i = from; i < end; i++) {
        const j = g.next[i];
        if (g.kind[i] === 'curve') ctx.bezierCurveTo(x + X[i] + H[0][i], y + Y[i] + H[1][i], x + X[j] + H[2][i], y + Y[j] + H[3][i], x + X[j], y + Y[j]);
        else ctx.lineTo(x + X[j], y + Y[j]);
      }
      ctx.closePath();
    }
  }
}
