import { signedArea, trace, type Raster } from '../../core';

/**
 * A traced glyph written down the way a type designer would draw it: as few points as possible,
 * on corners, on extremes and where a straight side runs into a curve, with cubic curves between them.
 * Moving those points instead of every pixel of the edge is what keeps straight sides straight and
 * curves round when the letter changes its proportions.
 */
export interface StretchOutline {
  /** Points, contour after contour. Segment i runs from point i to point next[i], ink on its right. */
  n: number;
  x: number[];
  y: number[];
  next: number[];
  /** First point of every contour, plus one past the end. */
  starts: number[];
  /** The two sides of this point meet at an angle. */
  corner: boolean[];
  kind: StretchKind[];
  /** Curve handles, relative to the point they belong to: leaving point i, and arriving at next[i]. */
  ax: number[];
  ay: number[];
  bx: number[];
  by: number[];
  /** Mean stroke thickness. */
  stroke: number;
  /** The contours as they were traced, for shapes that are better left alone. */
  traced: number[][];
}
/**
 * 'seam' is a straight piece of no length at the extreme of a curve. A round letter grows by opening
 * its seams, the way a condensed or a wide face gets its shape: the arcs stay, a straight is put in.
 */
export type StretchKind = 'line' | 'curve' | 'seam';

type Spot = [number, number];
/** One side of the outline while it is being read. */
interface Side { kind: 'line' | 'curve'; a: Spot; b: Spot; ta: Spot; tb: Spot; h1?: Spot; h2?: Spot }

const minus = (p: Spot, q: Spot): Spot => [p[0] - q[0], p[1] - q[1]];
const dotOf = (p: Spot, q: Spot) => p[0] * q[0] + p[1] * q[1];
const crossOf = (p: Spot, q: Spot) => p[0] * q[1] - p[1] * q[0];
const unitOf = (p: Spot): Spot => { const l = Math.hypot(p[0], p[1]) || 1; return [p[0] / l, p[1] / l]; };
const turnOf = (p: Spot, q: Spot) => Math.atan2(crossOf(p, q), dotOf(p, q));
/** Nearly level or upright is level or upright. */
const squared = (d: Spot, slack: number): Spot => (Math.abs(d[0]) < slack ? [0, Math.sign(d[1])] : Math.abs(d[1]) < slack ? [Math.sign(d[0]), 0] : d);

/** Where two lines, each a point and a direction, cross. */
const stretchMeet = ([o, d]: [Spot, Spot], [o2, d2]: [Spot, Spot]): Spot | null => {
  const c = crossOf(d, d2);
  if (Math.abs(c) < 0.1) return null;
  const s = crossOf(minus(o2, o), d2) / c;
  return [o[0] + d[0] * s, o[1] + d[1] * s];
};

export function readStretchOutline(r: Raster): StretchOutline | null {
  const loops = trace(r, 0).filter((l) => l.area > 12).map((l) => l.points);
  if (!loops.length) return null;
  let edge = 0;
  let area = 0;
  for (const p of loops) {
    area += signedArea(p);
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) edge += Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1]);
  }
  const out: StretchOutline = { n: 0, x: [], y: [], next: [], starts: [], corner: [], kind: [], ax: [], ay: [], bx: [], by: [], traced: trace(r, 0.12).filter((l) => l.area > 12).map((l) => l.points), stroke: (2 * Math.abs(area)) / (edge * 0.96) };
  for (const p of loops) {
    const sides = stretchSides(stretchEven(p), out.stroke);
    if (sides.length < 2) continue;
    out.starts.push(out.n);
    const from = out.n;
    const add = (at: Spot, corner: boolean, kind: StretchKind, h1: Spot, h2: Spot) => {
      out.x.push(at[0]); out.y.push(at[1]);
      out.corner.push(corner); out.kind.push(kind);
      out.ax.push(h1[0]); out.ay.push(h1[1]); out.bx.push(h2[0]); out.by.push(h2[1]);
      out.next.push(++out.n);
    };
    sides.forEach((s, i) => {
      const before = sides[(i + sides.length - 1) % sides.length];
      const corner = Math.abs(turnOf(before.tb, s.ta)) > 0.12;
      const extreme = !corner && before.kind === 'curve' && s.kind === 'curve' && s.ta[0] * s.ta[1] === 0;
      if (extreme) add(s.a, false, 'seam', s.ta, s.ta);
      const long = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) / 3;
      add(s.a, corner, s.kind, s.h1 ?? [s.ta[0] * long, s.ta[1] * long], s.h2 ?? [-s.tb[0] * long, -s.tb[1] * long]);
    });
    out.next[out.n - 1] = from;
  }
  out.starts.push(out.n);
  return out.n ? out : null;
}

/** The same outline in steps of one pixel, with the grain of the tracing smoothed off. */
function stretchEven(p: number[]): number[] {
  const n = p.length / 2;
  let total = 0;
  const way = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; total += Math.hypot(p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1]); way[i + 1] = total; }
  const m = Math.max(8, Math.round(total));
  const q = new Array<number>(m * 2);
  for (let k = 0, i = 0; k < m; k++) {
    const s = (k * total) / m;
    while (way[i + 1] < s) i++;
    const f = (s - way[i]) / (way[i + 1] - way[i] || 1), j = (i + 1) % n;
    q[k * 2] = p[i * 2] + (p[j * 2] - p[i * 2]) * f;
    q[k * 2 + 1] = p[i * 2 + 1] + (p[j * 2 + 1] - p[i * 2 + 1]) * f;
  }
  const at = (k: number) => q[(k + m * 2) % (m * 2)];
  return q.map((v, k) => v * 0.375 + (at(k - 2) + at(k + 2)) * 0.25 + (at(k - 4) + at(k + 4)) * 0.0625);
}

/** Cut one dense closed outline into straight sides and curves. */
function stretchSides(p: number[], stroke: number): Side[] {
  const n = p.length / 2;
  const P = (i: number): Spot => { const k = ((i % n) + n) % n; return [p[k * 2], p[k * 2 + 1]]; };
  const len = Float64Array.from({ length: n }, (_, i) => Math.hypot(...minus(P(i + 1), P(i))));
  /** The point at least `far` along the outline from i, in direction d. */
  const step = (i: number, d: 1 | -1, far: number) => {
    let k = i;
    for (let w = 0, c = 0; w < far && c < n; c++) { w += len[(((d > 0 ? k : k - 1) % n) + n) % n]; k += d; }
    return k;
  };
  const bend = (i: number, near: number, far: number) => turnOf(minus(P(step(i, -1, near)), P(step(i, -1, far))), minus(P(step(i, 1, far)), P(step(i, 1, near))));

  // A corner turns at once, whatever length it is looked at from; an arc turns more the further one looks.
  const sharp = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const close = bend(i, 2, 5);
    if (Math.abs(close) < 0.32) continue;
    const wide = bend(i, 2, 10), tight = Math.abs(bend(i, 1, 3));
    if ((close * wide > 0 && Math.abs(close) > Math.abs(wide) * 0.8 && tight > Math.abs(close) * 0.72) || tight > 0.75) sharp[i] = tight + Math.abs(close);
  }
  const corners: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!sharp[i]) continue;
    let best = true;
    for (let k = step(i, -1, 3); k <= step(i, 1, 3); k++) { const s = sharp[((k % n) + n) % n]; if (s > sharp[i] || (s === sharp[i] && k < i)) best = false; }
    if (best) corners.push(i);
  }

  /** Least-squares line through points a..b: a point on it and its direction. */
  const lineThrough = (a: number, b: number): [Spot, Spot] => {
    let mx = 0, my = 0, xx = 0, xy = 0, yy = 0;
    const c = b - a + 1;
    for (let k = a; k <= b; k++) { const q = P(k); mx += q[0]; my += q[1]; }
    mx /= c; my /= c;
    for (let k = a; k <= b; k++) { const q = P(k), dx = q[0] - mx, dy = q[1] - my; xx += dx * dx; xy += dx * dy; yy += dy * dy; }
    const t = Math.atan2(2 * xy, xx - yy) / 2;
    const d: Spot = [Math.cos(t), Math.sin(t)];
    return [[mx, my], dotOf(d, minus(P(b), P(a))) < 0 ? [-d[0], -d[1]] : d];
  };
  const off = (q: Spot, [o, d]: [Spot, Spot]) => Math.abs(crossOf(d, minus(q, o)));

  // Runs between corners. Without any corner the run starts at the leftmost point and comes back to it.
  let first = 0;
  for (let i = 1; i < n; i++) if (p[i * 2] < p[first * 2]) first = i;
  const cuts = corners.length ? corners : [first];
  type Piece = { from: number; to: number; line?: [Spot, Spot] };
  const pieces: (Piece & { open: boolean; shut: boolean })[] = [];
  cuts.forEach((from, c) => {
    const to = c + 1 < cuts.length ? cuts[c + 1] : cuts[0] + n;
    const angular = corners.length > 0;
    const a = angular ? from + 2 : from, b = angular ? to - 2 : to;
    const run: Piece[] = [];
    const total = (() => { let w = 0; for (let k = from; k < to; k++) w += len[k % n]; return w; })();
    const trim = b - a > 30 ? 5 : 0; // next to a sharp corner the tracing is soft
    const whole = b - a >= 2 ? lineThrough(a + trim, b - trim) : ([P(from), unitOf(minus(P(to), P(from)))] as [Spot, Spot]);
    let worst = 0;
    for (let k = a + trim; k <= b - trim; k++) worst = Math.max(worst, off(P(k), whole));
    const turn = b - a < 2 ? 0 : Math.abs(turnOf(minus(P(step(a, 1, 5)), P(a)), minus(P(b), P(step(b, -1, 5)))));
    const q1 = Math.round(a + (b - a) / 4), q3 = Math.round(b - (b - a) / 4);
    const middle = b - a < 24 ? 1 : Math.abs(turnOf(minus(P(q1 + 5), P(q1)), minus(P(q3), P(q3 - 5))));
    if (angular && (b - a < 2 || worst < Math.min(0.95, 0.12 + total * 0.01, 0.38 + total * 0.0035))) run.push({ from, to, line: whole });
    else if (angular && turn > 0.07 && turn < 0.75 && middle > turn * 0.3 && total < Math.hypot(...minus(P(to), P(from))) * 1.12) run.push({ from, to }); // one gentle sweep: a curve all the way
    else {
      // Straight stretches inside a run: grow each one as far as it stays straight, take the longest first.
      const found: Piece[] = [];
      const seek = (lo: number, hi: number) => {
        const least = Math.max(9, stroke * 0.42);
        let best: Piece | null = null, bestLen = least;
        for (let i = lo; i < hi; i = step(i, 1, 4)) {
          let j = Math.min(hi, step(i, 1, bestLen + 0.5));
          if (j >= hi && Math.hypot(...minus(P(hi), P(i))) < bestLen) break;
          let line: [Spot, Spot] | null = null, good = -1;
          for (; j <= hi; j = Math.min(hi, step(j, 1, 5)) + (j === hi ? 1 : 0)) {
            const q = lineThrough(i, j);
            let bad = 0;
            for (let k = i; k <= j && bad < 0.16; k++) bad = Math.max(bad, off(P(k), q));
            const third = Math.max(1, Math.round((j - i) / 3));
            if (bad >= 0.16 || (Math.abs(q[1][0] * q[1][1]) > 0.02 && j < hi && Math.hypot(...minus(P(j), P(i))) < stroke * 0.8 && Math.hypot(...minus(P(hi), P(i))) < stroke * 0.8) || Math.abs(turnOf(lineThrough(i, i + third)[1], lineThrough(j - third, j)[1])) > 0.018 + 0.12 / Math.hypot(...minus(P(j), P(i)))) break;
            line = q; good = j;
          }
          if (line) { const l = Math.hypot(...minus(P(good), P(i))); if (l > bestLen) { bestLen = l; best = { from: i, to: good, line }; } }
        }
        if (!best) return;
        const hit: Piece = best;
        for (let round = 0; round < 3; round++) {
          while (hit.from > lo && off(P(hit.from - 1), hit.line!) < 0.22) hit.from--;
          while (hit.to < hi && off(P(hit.to + 1), hit.line!) < 0.22) hit.to++;
          hit.line = lineThrough(hit.from + 2, hit.to - 2); // the longer it is, the better its direction is known
        }
        if (hit.from - lo > 8) seek(lo, hit.from);
        found.push(hit);
        if (hi - hit.to > 8) seek(hit.to, hi);
      };
      seek(a, b);

      let at = from;
      for (const f of found) {
        // What is left between a straight and a corner is the tracing going soft, unless it really bends away.
        const straight = (lo: number, hi: number, slack: number) => { for (let k = lo; k <= hi; k++) if (off(P(k), f.line!) > slack) return false; return true; };
        if (angular && (straight(a + 5, f.from, 0.4) || (f.from - a < 42 && straight(a, f.from, 2)))) f.from = from;
        if (angular && (straight(f.to, b - 5, 0.4) || (b - f.to < 42 && straight(f.to, b, 2)))) f.to = to;
        if (f.from > at) run.push({ from: at, to: f.from });
        run.push(f);
        at = f.to;
      }
      if (at < to) run.push({ from: at, to });
    }
    run.forEach((q, i) => pieces.push({ ...q, open: angular && i === 0, shut: angular && i === run.length - 1 }));
  });
  for (const q of pieces) if (q.line) {
    const d = squared(q.line[1], Math.min(0.03, 0.4 / Math.max(8, Math.hypot(...minus(P(q.to), P(q.from))))));
    q.line[1] = d;
  }
  // Two straights with next to nothing between them meet in a corner. Tracing blunts needle-sharp ones most.
  for (let i = 0; i < pieces.length && pieces.length > 3; i++) {
    const q = pieces[i], a = pieces[(i + pieces.length - 1) % pieces.length], b = pieces[(i + 1) % pieces.length];
    if (!a.line || !b.line || a === b) continue;
    const l = Math.hypot(...minus(P(q.to), P(q.from))), t = Math.abs(turnOf(a.line[1], b.line[1]));
    if (l > (t > 2.1 ? 5 : 3.2) || t < 0.12) continue;
    const meet = stretchMeet(a.line, b.line);
    if (meet && Math.hypot(...minus(meet, P(q.from))) < (t > 2.6 ? 10 : 5)) pieces.splice(i--, 1);
  }

  // Where two pieces meet: on the crossing of two lines, or on the line a curve runs into.
  const joints = pieces.map((q, i): Spot => {
    const before = pieces[(i + pieces.length - 1) % pieces.length];
    const at = P(q.from);
    if (before.line && q.line && before !== q) {
      const x = stretchMeet(before.line, q.line);
      if (x && Math.hypot(...minus(x, at)) < (Math.abs(turnOf(before.line[1], q.line[1])) > 2.6 ? 12 : 6)) return x;
    }
    const l = q.line ?? before.line;
    if (l) { const s = dotOf(minus(at, l[0]), l[1]); return [l[0][0] + l[1][0] * s, l[0][1] + l[1][1] * s]; }
    if (!q.open) return at;
    // Tracing nibbles the tip off a corner between two curves: carry both sides on until they meet.
    const lead = (d: 1 | -1): [Spot, Spot] => { const u = P(step(q.from, d, 2)), v = P(step(q.from, d, 6)); return [u, unitOf(minus(u, v))]; };
    const x = stretchMeet(lead(-1), lead(1));
    return x && Math.hypot(...minus(x, at)) < 3 ? x : at;
  });

  const sides: Side[] = [];
  pieces.forEach((q, i) => {
    const m = pieces.length, before = pieces[(i + m - 1) % m], after = pieces[(i + 1) % m];
    const a = joints[i], b = joints[(i + 1) % m];
    if (Math.hypot(...minus(b, a)) < 0.3 && m > 2 && q.to - q.from < 4) return;
    if (q.line) {
      const d = q.line[1][0] * q.line[1][1] === 0 ? q.line[1] : unitOf(minus(b, a));
      sides.push({ kind: 'line', a, b, ta: d, tb: d });
      return;
    }
    const pts: Spot[] = [a];
    for (let k = step(q.from, 1, 2); k <= step(q.to, -1, 2); k++) pts.push(P(k));
    pts.push(b);
    /** Direction at the end of a curve, corrected for how much it bends on the way. */
    const lean = (from: Spot, list: Spot[]): Spot => {
      const near = list.find((s) => Math.hypot(...minus(s, from)) > 5) ?? list[list.length - 1];
      const far = list.find((s) => Math.hypot(...minus(s, from)) > 10) ?? near;
      const u = unitOf(minus(near, from)), t = far === near ? 0 : -turnOf(u, unitOf(minus(far, from)));
      return squared([u[0] * Math.cos(t) - u[1] * Math.sin(t), u[0] * Math.sin(t) + u[1] * Math.cos(t)], 0.05);
    };
    const loop = m === 1;
    const flip = (d: Spot): Spot => [-d[0], -d[1]];
    const ta: Spot = loop ? [0, Math.sign(P(first + 3)[1] - P(first - 3)[1])] : before.line && !q.open ? before.line[1] : lean(a, pts.slice(1));
    const tb: Spot = loop ? ta : after.line && !q.shut ? after.line[1] : flip(lean(b, pts.slice(0, -1).reverse()));
    stretchCurves(pts, ta, tb, sides);
  });
  return sides;
}

/** Fit curves through a smooth run of points: one per quarter turn, more only where that is not close enough. */
function stretchCurves(pts: Spot[], ta: Spot, tb: Spot, out: Side[]) {
  const m = pts.length;
  const way = [0];
  for (let i = 1; i < m; i++) way.push(way[i - 1] + Math.hypot(...minus(pts[i], pts[i - 1])));
  const heading = (i: number): Spot => {
    let a = i, b = i;
    while (a > 0 && way[i] - way[a] < 4) a--;
    while (b < m - 1 && way[b] - way[i] < 4) b++;
    return unitOf(minus(pts[b], pts[a]));
  };
  // Extremes: a designer always has a point there, and its handles lie exactly level or upright.
  const cuts: { i: number; t: Spot }[] = [{ i: 0, t: ta }];
  for (const axis of [0, 1] as const) {
    let sign = Math.sign(ta[axis]);
    for (let i = 1; i < m - 1; i++) {
      const h = heading(i)[axis];
      if (Math.abs(h) < 0.02 || Math.sign(h) === sign) continue;
      if (sign) {
        // The turning point itself: the outermost of the points around here.
        let best = i;
        for (let k = i; k > 0 && way[i] - way[k] < 7; k--) if ((pts[k][axis] - pts[best][axis]) * sign > 0) best = k;
        for (let k = i; k < m - 1 && way[k] - way[i] < 7; k++) if ((pts[k][axis] - pts[best][axis]) * sign > 0) best = k;
        const o = pts[best][axis];
        let lo = best, hi = best; // the top is flat to within a hair: take the middle of that
        while (lo > 1 && Math.abs(pts[lo - 1][axis] - o) < 0.12) lo--;
        while (hi < m - 2 && Math.abs(pts[hi + 1][axis] - o) < 0.12) hi++;
        const mid = Math.round((lo + hi) / 2);
        if (way[mid] > 2.5 && way[m - 1] - way[mid] > 2.5) {
          const g = heading(mid);
          cuts.push({ i: mid, t: axis ? [Math.sign(g[0]) || 1, 0] : [0, Math.sign(g[1]) || 1] });
        }
      }
      sign = Math.sign(h);
    }
  }
  cuts.push({ i: m - 1, t: tb });
  cuts.sort((p, q) => p.i - q.i);
  const kept = cuts.filter((c, i) => i === 0 || i === cuts.length - 1 || (way[c.i] - way[cuts[i - 1].i] > 2 && c.i !== cuts[i + 1].i));

  const fit = (a: number, b: number, t0: Spot, t1: Spot, depth: number) => {
    const p = pts[a], q = pts[b], span = way[b] - way[a];
    const d = minus(q, p);
    if (span < 0.4) return;
    let best: { h1: Spot; h2: Spot; err: number; at: number } | null = null;
    let u = Array.from({ length: b - a + 1 }, (_, k) => (way[a + k] - way[a]) / span);
    for (let round = 0; round < 4; round++) {
      let c00 = 0, c01 = 0, c11 = 0, r0 = 0, r1 = 0;
      for (let k = 0; k < u.length; k++) {
        const s = u[k], v = 1 - s, b1 = 3 * v * v * s, b2 = 3 * v * s * s, b0 = v * v * v + b1, b3 = s * s * s + b2;
        const e: Spot = [pts[a + k][0] - p[0] * b0 - q[0] * b3, pts[a + k][1] - p[1] * b0 - q[1] * b3];
        c00 += b1 * b1; c11 += b2 * b2; c01 -= b1 * b2 * dotOf(t0, t1);
        r0 += b1 * dotOf(e, t0); r1 -= b2 * dotOf(e, t1);
      }
      const det = c00 * c11 - c01 * c01;
      const chord = Math.hypot(...d);
      let l0 = det > 1e-9 ? (r0 * c11 - r1 * c01) / det : 0, l1 = det > 1e-9 ? (r1 * c00 - r0 * c01) / det : 0;
      if (!(l0 > chord * 0.05) || !(l1 > chord * 0.05)) l0 = l1 = chord / 3;
      l0 = Math.min(l0, chord * 1.4); l1 = Math.min(l1, chord * 1.4);
      const h1: Spot = [t0[0] * l0, t0[1] * l0], h2: Spot = [-t1[0] * l1, -t1[1] * l1];
      let err = 0, at = 0;
      const p1: Spot = [p[0] + h1[0], p[1] + h1[1]], p2: Spot = [q[0] + h2[0], q[1] + h2[1]];
      const better: number[] = [];
      for (let k = 0; k < u.length; k++) {
        const s = u[k], v = 1 - s;
        const X = (j: 0 | 1) => v * v * v * p[j] + 3 * v * v * s * p1[j] + 3 * v * s * s * p2[j] + s * s * s * q[j];
        const D = (j: 0 | 1) => 3 * (v * v * (p1[j] - p[j]) + 2 * v * s * (p2[j] - p1[j]) + s * s * (q[j] - p2[j]));
        const ex = X(0) - pts[a + k][0], ey = X(1) - pts[a + k][1], e = Math.hypot(ex, ey);
        if (e > err) { err = e; at = k; }
        const dx = D(0), dy = D(1), dd = dx * dx + dy * dy;
        better.push(k === 0 ? 0 : k === u.length - 1 ? 1 : Math.min(1, Math.max(0, s - (dd > 1e-6 ? (ex * dx + ey * dy) / dd : 0))));
      }
      if (!best || err < best.err) best = { h1, h2, err, at: a + at };
      u = better;
    }
    if (best!.err > 0.8 + span * 0.004 && depth < 3 && span > 14) {
      const lo = a + 1, hi = b - 1;
      let k = Math.min(hi, Math.max(lo, best!.at));
      while (k < hi && way[k] - way[a] < 5) k++;
      while (k > lo && way[b] - way[k] < 5) k--;
      const t = heading(k);
      fit(a, k, t0, t, depth + 1);
      fit(k, b, t, t1, depth + 1);
      return;
    }
    out.push({ kind: 'curve', a: p, b: q, ta: t0, tb: t1, h1: best!.h1, h2: best!.h2 });
  };
  for (let i = 0; i + 1 < kept.length; i++) fit(kept[i].i, kept[i + 1].i, kept[i].t, kept[i + 1].t, 0);
}
