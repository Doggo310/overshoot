import { clamp, hash, mix, noise1, smooth } from '../../core';

/**
 * The paper: where it breaks and how it bends. Lengths are fractions of the stage's short side, x to the
 * right, y down, z towards the camera, the middle of the stage at 0.
 */
export const TEAR_N = 1024;

/** One fracture: it enters the sheet at `e`, runs along `a`, and wanders `path[s]` to its side. */
export interface TearCut {
  ex: number; ey: number;
  ax: number; ay: number;
  /** Where it leaves the sheet again. */
  end: number;
  /** Length covered by the table. */
  span: number;
  path: Float32Array;
}

/** How far it is from p to the edge of the sheet, going along d. */
export function tearReach(px: number, py: number, dx: number, dy: number, hw: number, hh: number) {
  const x = Math.abs(dx) < 1e-6 ? 1e9 : ((dx > 0 ? hw : -hw) - px) / dx;
  const y = Math.abs(dy) < 1e-6 ? 1e9 : ((dy > 0 ? hh : -hh) - py) / dy;
  return Math.max(0, Math.min(x, y));
}

export function tearPoint(c: TearCut, s: number): [number, number] {
  const f = clamp((s / c.span) * (TEAR_N - 1), 0, TEAR_N - 1.001);
  const i = Math.floor(f);
  const o = mix(c.path[i], c.path[i + 1], f - i);
  return [c.ex + c.ax * s + c.ay * o, c.ey + c.ay * s - c.ax * o];
}

/** The first place where the path is outside the sheet for good. */
export function tearEnd(c: TearCut, hw: number, hh: number) {
  for (let i = 1; i < TEAR_N; i++) {
    const s = (i / (TEAR_N - 1)) * c.span;
    const [x, y] = tearPoint(c, s);
    if (s > 0.12 && (Math.abs(x) > hw || Math.abs(y) > hh)) return s + 0.02;
  }
  return c.span;
}

export function tearCut(ex: number, ey: number, ax: number, ay: number, hw: number, hh: number): TearCut {
  const span = Math.hypot(hw, hh) * 2 + 0.12;
  return { ex, ey, ax, ay, end: span, span, path: new Float32Array(TEAR_N) };
}

/** The path nobody holds: it follows the grain, loses it wherever the tear had stopped, and finds it again. */
export function tearWander(angle: number, seed: number, rough: number, stalls: readonly number[], hw: number, hh: number): TearCut {
  const r = (angle * Math.PI) / 180;
  const ax = Math.sin(r), ay = Math.cos(r);
  // Never through the exact middle: a sheet does not tear into two equal halves.
  const off = (0.1 + 0.06 * noise1(seed * 1.7, 5)) * (hash(seed, 3) < 0.7 ? -1 : 1) * Math.min(1.3, hw * 2);
  const mx = off * ay, my = -off * ax;
  const back = tearReach(mx, my, -ax, -ay, hw, hh);
  const c = tearCut(mx - ax * back, my - ay * back, ax, ay, hw, hh);
  const length = back + tearReach(mx, my, ax, ay, hw, hh);
  const wild = 0.4 + rough * 1.2;
  let kink = 0;
  for (let i = 0; i < TEAR_N; i++) {
    const s = (i / (TEAR_N - 1)) * c.span;
    kink = 0;
    stalls.forEach((f, k) => {
      const x = s - f * length;
      const side = hash(k, seed, 9) < 0.5 ? -1 : 1;
      // A jog where it stood still, then a slow way back to the grain.
      kink += side * 0.028 * wild * smooth(-0.012, 0.045, x) * Math.exp(-Math.max(0, x) * 2.2);
    });
    c.path[i] = smooth(0, 0.3, s) * wild * (0.05 * noise1(s * 1.6 + 3, seed) + 0.02 * noise1(s * 4.6, seed + 20)) + kink;
  }
  c.end = tearEnd(c, hw, hh);
  return c;
}

/** Path, bevel and slope for the shader: the slow line above plus what the fibres make of it. */
export function tearTable(out: Float32Array, c: TearCut, seed: number, rough: number, lip: number) {
  const ds = c.span / (TEAR_N - 1);
  let before = 0;
  for (let i = 0; i < TEAR_N; i++) {
    const s = i * ds;
    const o = c.path[i] + rough * (0.011 * noise1(s * 17, seed + 1) + 0.006 * noise1(s * 47, seed + 2) + 0.0035 * noise1(s * 120, seed + 3));
    // The sheet splits inside its thickness, so one side keeps the print and the other shows the core. Sometimes they swap.
    const w = lip * (0.62 + 0.8 * noise1(s * 2.9 + 1, seed + 4) + 0.34 * noise1(s * 9.7, seed + 5) + 0.1 * rough * noise1(s * 41, seed + 6));
    const high = Math.round(o * 64) / 64;
    out[i * 4] = high; // two halves of one number: half floats alone would show steps
    out[i * 4 + 1] = o - high;
    out[i * 4 + 2] = w;
    out[i * 4 + 3] = 1 / Math.hypot(1, i ? Math.max(-2, Math.min(2, (o - before) / ds)) * 0.8 : 0);
    before = o;
  }
}

/** The part of the sheet a half may cover, with some margin: a convex outline. */
export function tearOutline(hw: number, hh: number, c: TearCut | null, side: number, margin: number): number[][] {
  let poly = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => [x + Math.sign(x) * 0.01, y + Math.sign(y) * 0.01]);
  if (!c) return poly;
  let far = -1e9;
  for (let i = 0; i < TEAR_N; i += 8) far = Math.max(far, -side * c.path[i]);
  const dist = ([x, y]: number[]) => far + margin + side * ((x - c.ex) * c.ay - (y - c.ey) * c.ax);
  const out: number[][] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], a = dist(p), b = dist(q);
    if (a >= 0) out.push(p);
    if (a >= 0 !== b >= 0) out.push([mix(p[0], q[0], a / (a - b)), mix(p[1], q[1], a / (a - b))]);
  });
  return out.length > 2 ? out : [[0, 0], [0, 0], [0, 0]];
}

export const TEAR_ROWS = 84;
export interface TearStrip { u: Float32Array; rest: Float32Array; pos: Float32Array }
export const tearStrip = (): TearStrip => ({ u: new Float32Array(TEAR_ROWS), rest: new Float32Array(TEAR_ROWS * 4), pos: new Float32Array(TEAR_ROWS * 8) });
export const tearIndex = () => {
  const out = new Uint16Array((TEAR_ROWS - 1) * 6);
  for (let i = 0; i < TEAR_ROWS - 1; i++) out.set([0, 1, 2, 2, 1, 3].map((k) => k + i * 2), i * 6);
  return out;
};

export interface TearBend {
  /** The paper lies flat up to the line dot(p, n) = q and bends after it. */
  nx: number; ny: number; q: number;
  /** How far beyond the line it is known to lie flat all the same. */
  flat?: number;
  /** Angle of the paper at a distance u behind that line. */
  angle: (u: number) => number;
  /** What the whole thing does as one body: turn about a point, shift, lift. */
  turn: number; px: number; py: number;
  dx: number; dy: number; dz: number;
}

/**
 * Bends a sheet without stretching it: rulings stay straight, and the way across them is integrated from the
 * angle. Rows run from the flat part to the free end, which is also from far to near: painted in that order
 * the paper covers itself correctly without a depth buffer, so every edge can be soft.
 * With `like`, the rows are those of another strip: the same points of the paper at another time.
 */
export function tearBend(out: TearStrip, poly: number[][], b: TearBend, dense = 1.6, like?: TearStrip) {
  const { nx, ny } = b;
  const us = poly.map(([x, y]) => x * nx + y * ny), ws = poly.map(([x, y]) => y * nx - x * ny);
  const lo = Math.min(...us), hi = Math.max(...us);
  const from = Math.max(lo, Math.min(hi, b.q));
  const u = out.u;
  for (let i = 0; i < TEAR_ROWS; i++) u[i] = like ? like.u[i] : i === 0 ? lo : from + (hi - from) * ((i - 1) / (TEAR_ROWS - 2)) ** dense;
  /** The stretch of the ruling at u that is inside the outline. */
  const wide = (at: number): [number, number] => {
    let a = 1e9, z = -1e9;
    for (let i = 0; i < us.length; i++) {
      const j = (i + 1) % us.length;
      if ((us[i] - at) * (us[j] - at) > 0) continue;
      const k = Math.abs(us[i] - us[j]) < 1e-9 ? 0 : (at - us[i]) / (us[j] - us[i]);
      const w = mix(ws[i], ws[j], k);
      a = Math.min(a, w); z = Math.max(z, w);
      if (Math.abs(us[i] - us[j]) < 1e-9) { a = Math.min(a, ws[j]); z = Math.max(z, ws[j]); }
    }
    return a > z ? [0, 0] : [a, z];
  };
  const ranges = Array.from(u, wide);
  const cos = Math.cos(b.turn), sin = Math.sin(b.turn);
  let x = u[0], z = 0, last = 0;
  if (lo > b.q) { // the line has left the sheet: start where the paper would be by now
    const n = 24, h = (lo - b.q) / n;
    x = b.q;
    for (let i = 0; i < n; i++) { const f = b.angle((i + 0.5) * h); x += Math.cos(f) * h; z += Math.sin(f) * h; }
  }
  for (let i = 0; i < TEAR_ROWS; i++) {
    const f = u[i] > b.q ? b.angle(u[i] - b.q) : 0;
    if (i) {
      const h = u[i] - u[i - 1], m = u[i] > b.q ? b.angle(Math.max(0, (u[i] + u[i - 1]) / 2 - b.q)) : 0;
      x += h * (i === 1 ? 1 : Math.cos(m));
      z += h * (i === 1 ? 0 : Math.sin(m));
    }
    last = f;
    let [w0, w1] = ranges[i];
    // Corners of the sheet lie between two rows: give both rows enough length to cover them.
    for (const j of [i - 1, i + 1]) if (ranges[j]) { w0 = Math.min(w0, ranges[j][0]); w1 = Math.max(w1, ranges[j][1]); }
    if (i < 2) for (const w of ws) { w0 = Math.min(w0, w); w1 = Math.max(w1, w); }
    [w0, w1].forEach((w, k) => {
      const v = i * 2 + k;
      out.rest[v * 2] = u[i] * nx - w * ny;
      out.rest[v * 2 + 1] = u[i] * ny + w * nx;
      const X = x * nx - w * ny - b.px, Y = x * ny + w * nx - b.py;
      out.pos[v * 4] = b.px + b.dx + X * cos - Y * sin;
      out.pos[v * 4 + 1] = b.py + b.dy + X * sin + Y * cos;
      out.pos[v * 4 + 2] = z + b.dz;
      out.pos[v * 4 + 3] = last;
    });
  }
}
