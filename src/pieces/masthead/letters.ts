import { clamp, layoutText, rasterize, trace } from '../../core';

/**
 * Letters that can be pressed flat or drawn tall without their strokes changing weight.
 *
 * Any font: each character is traced once into outlines. To set it in another proportion it is scaled unevenly,
 * a little too large, and then every edge is moved inwards along its own normal, by one amount for uprights and
 * another for levels. That is what a type designer does by hand for a wide or a narrow cut.
 */
interface MastType {
  /** Closed outlines in em, origin at the left end of the baseline, ink on the right of the way round. */
  lines: number[][];
  /** The way inwards at every point. */
  inwards: number[][];
  /** Left, top, right, bottom of the ink. */
  box: [number, number, number, number];
  /** Weight of uprights and levels, and the thinnest of each, in em. */
  stem: number;
  bar: number;
  thinStem: number;
}
export interface MastRow {
  letters: { type: MastType; x: number }[];
  /** Ink of the whole row in em: left edge, width, top, and the height down to the line it stands on. */
  l: number;
  w: number;
  t: number;
  h: number;
  stem: number;
  bar: number;
  thin: number;
}

const MAST_EM = 900;
const mastCase = new Map<string, MastType | null>();

/** Tracing cuts every corner by a pixel or two. Put the corners back, or they would grow into spikes when edges move. */
function mastSharpen(p: number[]): number[] {
  const n = p.length / 2, near = 3, far = 10;
  const X = (i: number) => p[(((i % n) + n) % n) * 2], Y = (i: number) => p[(((i % n) + n) % n) * 2 + 1];
  /** The point this far along the outline from point i, forwards or back. */
  const walk = (i: number, way: number, dir: number): [number, number] => {
    for (let k = 0; k < n; k++) {
      const dx = X(i + dir) - X(i), dy = Y(i + dir) - Y(i), d = Math.hypot(dx, dy);
      if (d >= way) return [X(i) + (dx * way) / (d || 1), Y(i) + (dy * way) / (d || 1)];
      way -= d;
      i += dir;
    }
    return [X(i), Y(i)];
  };
  const step = (i: number) => Math.hypot(X(i + 1) - X(i), Y(i + 1) - Y(i));
  const sharp = Array.from({ length: n }, (_, i) => {
    const [ax, ay] = walk(i, far, -1), [bx, by] = walk(i, far, 1), ux = X(i) - ax, uy = Y(i) - ay, vx = bx - X(i), vy = by - Y(i);
    return (ux * vx + uy * vy) / ((Math.hypot(ux, uy) * Math.hypot(vx, vy)) || 1) < 0.78;
  });
  let start = 0;
  while (start < n && (sharp[start] || sharp[(start + n - 1) % n])) start++;
  if (start === n) return p;
  const out: number[] = [], crisp: boolean[] = [];
  const add = (x: number, y: number, corner: boolean) => { out.push(x, y); crisp.push(corner); };
  for (let i = start; i < start + n; ) {
    if (!sharp[i % n]) { add(X(i), Y(i), false); i++; continue; }
    let k = i;
    while (k + 1 < start + n && sharp[(k + 1) % n] && step(k) < near * 2) k++;
    const [ax, ay] = walk(i, far, -1), [bx, by] = walk(i, near, -1), [cx, cy] = walk(k, near, 1), [dx, dy] = walk(k, far, 1);
    const ux = bx - ax, uy = by - ay, vx = dx - cx, vy = dy - cy, cross = ux * vy - uy * vx;
    const q = Math.abs(cross) > 1e-6 ? ((cx - bx) * vy - (cy - by) * vx) / cross : 0;
    const x = bx + ux * q, y = by + uy * q;
    if (Math.hypot(x - X(i), y - Y(i)) < near * 2.5) add(x, y, true); else for (let j = i; j <= k; j++) add(X(j), Y(j), false);
    i = k + 1;
  }
  // What lies right beside a corner says nothing about the direction of its edges.
  const m = crisp.length, apart = (i: number, k: number) => Math.hypot(out[i * 2] - out[k * 2], out[i * 2 + 1] - out[k * 2 + 1]);
  const idle = crisp.map((c, i) => { const a = (i + m - 1) % m, b = (i + 1) % m; return m > 6 && !c && ((crisp[a] && apart(i, a) < near) || (crisp[b] && apart(i, b) < near)); });
  return out.filter((_, j) => !idle[j >> 1]);
}

/** For every point, where it goes when the whole outline moves inwards by one. In the font's own proportions, so that a round stays round in any other. */
function mastInwards(p: number[]): number[] {
  const n = p.length / 2, out: number[] = [];
  const side = (i: number, k: number) => { const ex = p[k * 2] - p[i * 2], ey = p[k * 2 + 1] - p[i * 2 + 1], e = Math.hypot(ex, ey) || 1; return [-ey / e, ex / e]; };
  for (let i = 0; i < n; i++) {
    const [ax, ay] = side((i + n - 1) % n, i), [bx, by] = side(i, (i + 1) % n), det = ax * by - ay * bx;
    let x = ax + bx, y = ay + by;
    if (Math.abs(det) > 0.25) { x = (by - ay) / det; y = (ax - bx) / det; }
    else { const c = Math.max(0.3, x * x + y * y); x *= 2 / c; y *= 2 / c; }
    const long = Math.max(1, Math.hypot(x, y) / 2);
    out.push(x / long, y / long);
  }
  return out;
}

function mastType(ch: string, font: string): MastType | null {
  const key = `${font}|${ch}`;
  let hit = mastCase.get(key);
  if (hit !== undefined) return hit;
  if (mastCase.size > 240) mastCase.clear();
  const r = rasterize(ch, font, MAST_EM);
  const lines = trace(r, 0.22).filter((o) => o.area > 12).map((o) => mastSharpen(o.points).map((v, i) => (v - (i % 2 ? r.oy : r.ox)) / MAST_EM));
  const box: MastType['box'] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const l of lines) for (let i = 0; i < l.length; i++) {
    box[i % 2] = Math.min(box[i % 2], l[i]);
    box[(i % 2) + 2] = Math.max(box[(i % 2) + 2], l[i]);
  }
  // Runs of ink across and down: the middle one of the short runs is the weight of a stroke.
  const runs = (across: boolean) => {
    const out: number[] = [], [n, m] = across ? [r.height, r.width] : [r.width, r.height];
    for (let i = 0; i < n; i += 5) {
      let from = -1;
      for (let k = 0; k <= m; k++) {
        const on = k < m && r.data[across ? i * r.width + k : k * r.width + i] > 127;
        if (on && from < 0) from = k;
        if (!on && from >= 0) { if (k - from < MAST_EM * 0.36) out.push((k - from) / MAST_EM); from = -1; }
      }
    }
    return out.sort((a, b) => a - b);
  };
  const h = runs(true), v = runs(false), pick = (list: number[], f: number) => list[Math.floor((list.length - 1) * f)] ?? 0.12;
  hit = lines.length ? { lines, inwards: lines.map(mastInwards), box, stem: pick(h, 0.5), bar: pick(v, 0.5), thinStem: pick(h, 0.12) } : null;
  mastCase.set(key, hit);
  return hit;
}
/** A face read from a stand-in, before the real one had arrived. */
export const mastForget = (font: string) => { for (const k of [...mastCase.keys()]) if (k.startsWith(`${font}|`)) mastCase.delete(k); };

export function mastRow(text: string, font: string): MastRow | null {
  const letters = layoutText(text, { font, size: 100, tracking: -0.03 }).glyphs
    .map((g) => ({ type: mastType(g.ch, font), x: g.x / 100 })).filter((g): g is { type: MastType; x: number } => !!g.type);
  if (!letters.length) return null;
  const most = (f: (t: MastType) => number) => Math.max(...letters.map((g) => f(g.type)));
  const mean = (f: (t: MastType) => number) => { const s = letters.map((g) => f(g.type)).sort((a, b) => a - b); return s[s.length >> 1]; };
  const l = Math.min(...letters.map((g) => g.x + g.type.box[0])), r = Math.max(...letters.map((g) => g.x + g.type.box[2]));
  const t = -most((g) => -g.box[1]), low = most((g) => g.box[3]);
  // Rounds dip a hair below the line that flat feet stand on; the line covers it. Real descenders do count.
  const foot = low > 0 && low < 0.045 ? 0 : low;
  return { letters, l, w: r - l, t, h: foot - t, stem: mean((g) => g.stem), bar: mean((g) => g.bar), thin: Math.min(...letters.map((g) => g.type.thinStem)) };
}

/** How a letter takes to another width or height: its ends give less, the middle more, so that shoulders stay shoulders. 0..1 onto itself. */
const mastGive = (v: number, a: number) => v - (a * Math.sin(2 * Math.PI * v)) / (2 * Math.PI);
const mastSlope = (v: number, a: number) => 1 - a * Math.cos(2 * Math.PI * clamp(v));

/**
 * Add a row to a path, its ink filling x..x+w. The foot may slope: it is asked for at every x.
 */
export function mastCast(ctx: CanvasRenderingContext2D, row: MastRow, x: number, w: number, top: number, foot: (x: number) => number) {
  const { letters } = row, tall = Math.max(1, foot(x + w / 2) - top), fx = w / row.w, fy = tall / row.h;
  // Pressed flat, uprights lose weight, though not as fast as the levels do. Drawn tall, it is the other way round.
  const stem = fx * Math.min(1, fy / fx) ** 0.5, bar = fy * Math.min(1, fx / fy) ** 0.72;
  const wide = 0.42 * clamp(Math.log2(fx / fy) / 2), high = 0.55 * clamp(Math.log2(fy / fx) / 2);
  // The space between letters grows with their weight, not with their width.
  let ink = 0;
  for (const g of letters) ink += g.type.box[2] - g.type.box[0];
  const gap = Math.min(fx, stem * 1.15), sx = (w - (row.w - ink) * gap) / ink;
  /** How far an upright and a level edge move inwards, by how much their part of the letter has been stretched. */
  const thinner = (slope: number) => Math.max(0, Math.min((row.stem * (sx * slope - stem)) / 2, row.thin * sx * slope * 0.36));
  const lower = (slope: number) => (row.bar * (fy * slope - bar)) / 2;
  const dx = thinner(1 - wide), dy = lower(1 - high);
  let at = x, before = row.l;
  for (const g of letters) {
    const { box, lines, inwards } = g.type, own = box[2] - box[0];
    at += (g.x + box[0] - before) * gap;
    before = g.x + box[2];
    lines.forEach((l, q) => {
      const go = inwards[q];
      for (let i = 0; i < l.length; i += 2) {
        const u = (l[i] - box[0]) / own, v = (l[i + 1] - row.t) / row.h;
        // A little too large, so that the letter has its size once the edges have moved.
        const px = at - dx + mastGive(u, wide) * (own * sx + dx * 2) + go[i] * thinner(mastSlope(u, wide));
        const deep = foot(clamp(px, x, x + w)) - top;
        const py = top + ((mastGive(v, high) * (tall + dy * 2) - dy + go[i + 1] * lower(mastSlope(v, high))) * deep) / tall;
        if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
      }
      ctx.closePath();
    });
    at += own * sx;
  }
}
