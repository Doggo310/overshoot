import { clamp, fontAt, rasterize, signedArea, smooth, trace } from '../../core';

/**
 * Turns one glyph of any font into a shape that can be made wider or taller without its strokes
 * getting fatter.
 *
 * 1. Trace the glyph. From every outline point look straight across the stroke; halfway is the
 *    middle line. What is left are short runs without an opposite side: caps, joints and bends.
 * 2. Mark which slices of the x axis hold upright strokes and which slices of the y axis hold level
 *    ones. Those slices are rigid, everything between them is rubber: nine-slice scaling with as
 *    many slices as the character has strokes.
 * 3. To reach a new size only the middle line is stretched, mostly in the rubber. The outline is
 *    then put back around it at its old distance, turned with the stroke, and the runs in between are
 *    rebuilt from the strokes they join. So stems, diagonals and curves all keep their weight, and
 *    thin only when there is no space left between them.
 */
export interface StretchGlyph {
  /** Ink size in raster pixels. */
  width: number;
  height: number;
  /** Mean stroke thickness in raster pixels. */
  stroke: number;
  /** A colour emoji: no outline, only a picture. */
  picture?: HTMLCanvasElement;
  /** Outline points, relative to the ink's top left. */
  n: number;
  x: Float32Array;
  y: Float32Array;
  corner: Uint8Array;
  /** Unit normal into the ink. */
  nx: Float32Array;
  ny: Float32Array;
  /** Index where each contour starts, plus one past the end. */
  starts: number[];
  /** Points that have an opposite side, and the runs of points between them that have none. */
  sure: Uint8Array;
  runs: StretchRun[];
  ax: StretchAxis;
  ay: StretchAxis;
}
/** One axis: how much of it is rigid, and where things are on it. */
interface StretchAxis {
  size: number;
  rigid: number;
  /** The point of the middle line each outline point belongs to, and a little further along both ways. */
  core: StretchSpots;
  fore: StretchSpots;
  back: StretchSpots;
  /** Rigid length before a position. */
  read: (u: number) => number;
  /** From that point to the outline. */
  arm: Float32Array;
}
/** Points between two sure ones, a and b, that have no opposite side of their own. */
interface StretchRun {
  /**
   * bend: a joint or corner, rebuilt where its two sides now meet; p and q = distances from there.
   * flat: the end of an upright or level stroke, or a level cut; p = position between its two sides.
   * cap: anything else. It moves with the middle line, p of the way from a to b.
   */
  kind: 'bend' | 'flat' | 'cap';
  a: number;
  b: number;
  /** Where the directions at a and b are read. */
  fromA: number;
  fromB: number;
  /** flat: 1 = the stroke runs along y. */
  axis: 0 | 1;
  /** bend: distance from a and b to the corner. flat: reachA = least thickness. */
  reachA: number;
  reachB: number;
  /** Which way it turns. round: bend: tan(half the turn), as a wider corner needs a shorter fillet. flat: how upright its sides must stay. */
  side: number;
  round: number;
  /** bend: for a notch, the outline point behind it and how much ink has to stay in between. */
  wall: number;
  depth: number;
  points: number[];
  p: number[];
  /** flat: the height each point hangs from, and the rigid length before it. */
  q: number[];
  firm: number[];
  /** Position along the outline from a to b. */
  way: number[];
}
interface StretchSpots { at: Float32Array; firm: Float32Array }

const GRAIN = 380; // font size the outline is traced at
const pictureLike = /\p{Emoji_Presentation}|\ufe0f|\u200d/u;

export function readStretchGlyph(ch: string, font: string): StretchGlyph | null {
  if (!ch) return null;
  const r = rasterize(ch, font, GRAIN);
  const loops = trace(r, 0.12).map((o) => stretchSharpen(o.points)).filter((p) => p.length >= 6);
  if (!loops.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of loops) for (let i = 0; i < p.length; i += 2) {
    x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]);
    y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]);
  }
  const width = Math.max(1, x1 - x0);
  const height = Math.max(1, y1 - y0);

  // The largest outline is certainly ink; those running the other way round are holes.
  const areas = loops.map(signedArea);
  const main = areas.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
  const hollow = areas.map((a) => a * main < 0);

  // Short edges everywhere: a long straight line has to be able to bend when its two ends move apart.
  const inkArea = Math.abs(areas.reduce((a, b) => a + b, 0));
  const inkEdge = loops.reduce((sum, p) => { for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; sum += Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]); } return sum; }, 0);
  const stroke = (2 * inkArea) / inkEdge;
  const step = clamp(stroke * 0.2, 4, 12);
  const px: number[] = [];
  const py: number[] = [];
  const corner: number[] = [];
  const starts: number[] = [];
  for (const p of loops) {
    starts.push(px.length);
    const n = p.length / 2;
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n, b = (i + 1) % n;
      const ax = p[i * 2] - p[a * 2], ay = p[i * 2 + 1] - p[a * 2 + 1];
      const bx = p[b * 2] - p[i * 2], by = p[b * 2 + 1] - p[i * 2 + 1];
      const cos = (ax * bx + ay * by) / ((Math.hypot(ax, ay) * Math.hypot(bx, by)) || 1);
      const long = Math.hypot(bx, by);
      const sharp = cos < 0.8 ? 1 : 0;
      // Even a short side gets points of its own: it may be all there is of a stem between two counters.
      const square = long > 2.5 && Math.min(Math.abs(bx), Math.abs(by)) < long * 0.04;
      const cuts = Math.max(long > 6 && sharp ? 4 : square ? 3 : 1, Math.ceil(long / step));
      for (let k = 0; k < cuts; k++) {
        px.push(p[i * 2] - x0 + (bx * k) / cuts);
        py.push(p[i * 2 + 1] - y0 + (by * k) / cuts);
        corner.push(k === 0 ? sharp : 0);
      }
    }
  }
  const n = px.length;
  starts.push(n);
  const x = Float32Array.from(px), y = Float32Array.from(py);

  const prev = new Int32Array(n), next = new Int32Array(n), nx = new Float32Array(n), ny = new Float32Array(n);
  for (let c = 0; c + 1 < starts.length; c++) {
    const from = starts[c], end = starts[c + 1];
    for (let i = from; i < end; i++) {
      prev[i] = i > from ? i - 1 : end - 1;
      next[i] = i + 1 < end ? i + 1 : from;
    }
  }
  /** Follow the outline for a while, but not round a corner. */
  const walk = (i: number, to: Int32Array, far: number) => {
    let k = i;
    for (let w = 0; w < far && !(corner[k] && k !== i); k = to[k]) w += Math.hypot(x[to[k]] - x[k], y[to[k]] - y[k]);
    return k;
  };
  // Normals into the ink. trace() keeps the ink on the right of travel (y points down).
  const chord = (a: number, b: number) => {
    const l = Math.hypot(x[b] - x[a], y[b] - y[a]) || 1;
    return [-(y[b] - y[a]) / l, (x[b] - x[a]) / l];
  };
  for (let i = 0; i < n; i++) [nx[i], ny[i]] = chord(prev[i], next[i]);
  // Traced slopes wobble a little. Where the outline is straight, read its direction from further apart.
  const calm = Array.from({ length: n }, (_, i) => {
    const near = [nx[i], ny[i]];
    if (corner[i] || Math.max(Math.abs(nx[i]), Math.abs(ny[i])) > 0.9999) return near;
    const a = walk(i, prev, stroke * 0.3), b = walk(i, next, stroke * 0.3), c = chord(a, b);
    for (let k = next[a]; k !== b; k = next[k]) if (nx[k] * c[0] + ny[k] * c[1] < 0.994) return near;
    return c;
  });
  // Level means level: half a degree of tracing noise would show once a stroke is ten times as wide.
  calm.forEach((c, i) => {
    nx[i] = Math.abs(c[0]) < 0.03 ? 0 : Math.abs(c[1]) < 0.03 ? Math.sign(c[0]) : c[0];
    ny[i] = Math.abs(c[1]) < 0.03 ? 0 : Math.abs(c[0]) < 0.03 ? Math.sign(c[1]) : c[1];
  });
  // Dots and blocks have no strokes to protect: they simply fill the space.
  const solid = stroke > Math.min(width, height) * 0.42 && Math.max(width, height) < 3 * Math.min(width, height);

  // Look across the stroke from every point.
  const sure = new Uint8Array(n);
  const far = new Float32Array(n);
  const mate = new Int32Array(n);
  const reach = stroke * 2;
  if (!solid) for (let i = 0; i < n; i++) {
    if (corner[i]) continue;
    const dx = nx[i], dy = ny[i];
    let near = reach, facing = 0;
    for (let k = 0; k < n; k++) {
      const ex = x[next[k]] - x[k], ey = y[next[k]] - y[k];
      const l = Math.hypot(ex, ey) || 1e-6;
      const cos = (dy * ex - dx * ey) / l; // our normal against theirs
      if (cos > -0.05) continue;
      const wx = x[k] - x[i], wy = y[k] - y[i];
      const t = (wy * ex - wx * ey) / (l * cos);
      if (t < 0.5 || t >= near) continue;
      const along = ((dx * t - wx) * ex + (dy * t - wy) * ey) / l;
      if (along < -0.01 || along > l + 0.01) continue;
      near = t;
      facing = -cos;
      mate[i] = k;
    }
    far[i] = near;
    if (near < reach && facing > 0.95) sure[i] = 1;
  }

  // A lucky hit inside a joint is not a stroke, and neither is a tight bend or the short slope of a
  // cut corner. Doubt those: if the bend can be rebuilt between the two strokes it joins, it will be.
  const doubt = new Uint8Array(n);
  const tight = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const a = walk(i, prev, stroke * 0.5), b = walk(i, next, stroke * 0.5);
    tight[i] = !sure[i] || (!corner[a] && !corner[b] && nx[a] * nx[b] + ny[a] * ny[b] < 0.82) ? 1 : 0;
  }
  const lone: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!sure[i]) continue;
    const agree = (k: number) => sure[k] && Math.abs(far[i] - far[k]) < stroke * 0.15 && nx[i] * nx[k] + ny[i] * ny[k] > 0.9;
    if (!agree(prev[i]) && !agree(next[i]) && Math.max(Math.abs(nx[i]), Math.abs(ny[i])) < 0.9995) lone.push(i);
    else if (tight[i] && tight[mate[i]]) doubt[i] = 1;
  }
  for (const i of lone) sure[i] = 0;
  for (let i = 0; i < n; i++) {
    if (!sure[i] || sure[prev[i]]) continue;
    const run = [i];
    let w = 0;
    for (let k = i; sure[next[k]] && next[k] !== i; k = next[k]) { run.push(next[k]); w += Math.hypot(x[next[k]] - x[k], y[next[k]] - y[k]); }
    const m = run[run.length >> 1];
    if (w < stroke * 0.9 && Math.max(Math.abs(nx[m]), Math.abs(ny[m])) < 0.97) for (const k of run) doubt[k] = 1;
  }

  // Where a straight side runs into a fillet, its last point already leans. Leave that one to the bend.
  for (const [to, from] of [[next, prev], [prev, next]]) {
    for (let i = 0; i < n; i++) {
      const a = from[i], b = from[a];
      if (!sure[i] || sure[to[i]] || !sure[a]) continue;
      if (nx[a] * ny[a] === 0 && nx[i] * ny[i] !== 0 && nx[a] * nx[i] + ny[a] * ny[i] > 0.9) sure[i] = doubt[i] = 0;
      if (!sure[b]) continue;
      if (nx[a] * nx[b] + ny[a] * ny[b] > 0.9999 && nx[a] * nx[i] + ny[a] * ny[i] < 0.9995) sure[i] = doubt[i] = 0;
    }
  }

  // A dot is one blob, not a stroke; and an outline that is mostly guesswork is better left alone.
  const blobs: number[] = [];
  for (let c = 0; c + 1 < starts.length; c++) {
    let l = Infinity, r2 = -Infinity, t = Infinity, b = -Infinity, all = 0, lean = 0, sides = 0, turns = 0;
    for (let i = starts[c]; i < starts[c + 1]; i++) {
      l = Math.min(l, x[i]); r2 = Math.max(r2, x[i]); t = Math.min(t, y[i]); b = Math.max(b, y[i]);
      const len = Math.hypot(x[next[i]] - x[i], y[next[i]] - y[i]);
      all += len;
      turns += corner[i];
      if (sure[i] && !doubt[i]) sides |= Math.abs(nx[i]) > Math.abs(ny[i]) ? (nx[i] > 0 ? 1 : 2) : ny[i] > 0 ? 4 : 8;
      if (Math.min(Math.abs(nx[i]), Math.abs(ny[i])) > 0.15 && nx[prev[i]] * nx[next[i]] + ny[prev[i]] * ny[next[i]] > 0.99) lean += len;
    }
    const dot = Math.max(r2 - l, b - t) < stroke * 2.6 && !hollow[c];
    if (dot) blobs.push(c);
    // A hole is safe when at least three of its sides belong to a stroke. Small slanted ones hardly ever are.
    const guess = hollow[c] && ([7, 11, 13, 14, 15].indexOf(sides) < 0 || (turns > 3 && lean > all * 0.35 && Math.min(r2 - l, b - t) < stroke * 1.4));
    if (dot || guess) for (let i = starts[c]; i < starts[c + 1]; i++) sure[i] = doubt[i] = 0;
  }

  const cx = x.slice(), cy = y.slice();
  for (const c of blobs) {
    let l = Infinity, r2 = -Infinity, t = Infinity, b = -Infinity;
    for (let i = starts[c]; i < starts[c + 1]; i++) { l = Math.min(l, x[i]); r2 = Math.max(r2, x[i]); t = Math.min(t, y[i]); b = Math.max(b, y[i]); }
    if (!solid) for (let i = starts[c]; i < starts[c + 1]; i++) { cx[i] = (l + r2) / 2; cy[i] = (t + b) / 2; }
  }
  for (let i = 0; i < n; i++) if (sure[i]) { cx[i] += (nx[i] * far[i]) / 2; cy[i] += (ny[i] * far[i]) / 2; }
  let runs: StretchRun[] = [];
  const known = sure.slice();
  for (let i = 0; i < n; i++) if (doubt[i]) sure[i] = 0;
  // The last stretch before a joint is a poor place to read a direction from: step back into the stroke.
  const inside = (i: number, to: Int32Array) => {
    let k = i;
    for (let w = 0; w < stroke * 1.3; k = to[k]) {
      const m = to[k];
      if (m === i || !sure[m] || nx[m] * nx[i] + ny[m] * ny[i] < 0.985) break;
      w += Math.hypot(x[m] - x[k], y[m] - y[k]);
    }
    return k;
  };
  const connect = () => {
    runs = [];
    for (let a = 0; a < n; a++) {
      if (!sure[a] || sure[next[a]]) continue;
      const points: number[] = [];
      const way = [Math.hypot(x[next[a]] - x[a], y[next[a]] - y[a])];
      let b = next[a];
      for (; !sure[b]; b = next[b]) { points.push(b); way.push(way[way.length - 1] + Math.hypot(x[next[b]] - x[b], y[next[b]] - y[b])); }
      // Direction of travel on both sides.
      const fromA = inside(a, prev), fromB = inside(b, next);
      const ax = ny[fromA], ay = -nx[fromA], bx = ny[fromB], by = -nx[fromB];
      const cross = ax * by - ay * bx, dot = ax * bx + ay * by;
      const run: StretchRun = { kind: 'cap', a, b, fromA, fromB, axis: 0, reachA: 0, reachB: 0, side: Math.sign(cross), round: 1, wall: -1, depth: 0, points, p: [], q: [], way: [], firm: [] };
      runs.push(run);
      const wx = x[b] - x[a], wy = y[b] - y[a];
      const total = way[way.length - 1];
      const outward = nx[a] * wx + ny[a] * wy > 0; // round the end of a stroke, not into a notch
      const ends = points.filter((i) => corner[i]);
      for (const axis of [0, 1] as const) {
        const [u, v] = axis ? [x, y] : [y, x]; // v = the axis the stroke runs along
        const [au, av, bu, bv] = axis ? [ax, ay, bx, by] : [ay, ax, by, bx];
        const level = ends.length === 2 && Math.abs(v[ends[0]] - v[ends[1]]) < stroke * 0.05 && Math.abs(u[ends[0]] - u[ends[1]]) > stroke * 0.35;
        const upright = Math.max(Math.abs(av), Math.abs(bv)) > 0.996;
        if (!(level || upright) || !outward || dot > -0.3 || av * bv > 0 || Math.min(Math.abs(av), Math.abs(bv)) < 0.4 || total > stroke * 12) continue;
        const tip = av < 0 ? Math.min(...points.map((i) => v[i])) : Math.max(...points.map((i) => v[i]));
        const line = (at: number) => [u[a] + (au / av) * (at - v[a]), u[b] + (bu / bv) * (at - v[b])];
        const [ta, tb] = line(tip);
        const side = Math.sign(u[b] - u[a]);
        const least = clamp((tb - ta) * side, stroke * 0.7, stroke);
        const across = points.map((i) => { const [la, lb] = line(v[i]); return ((u[i] - la) * side) / Math.max((lb - la) * side, least); });
        if (across.some((m) => !(m > -0.12 && m < 1.12))) continue;
        run.kind = 'flat';
        run.axis = axis;
        run.side = side;
        run.reachA = least;
        run.round = upright ? 0.06 : 0.6;
        const hang = tip - Math.sign(av) * stroke * 0.5;
        run.p = across.map((m) => clamp(m));
        run.q = points.map((i) => ((v[i] - hang) * av > 0 ? hang : v[i]));
        run.way = way.map((w) => w / total);
        break;
      }
      if (run.kind === 'cap' && Math.abs(cross) > 0.2 && dot > (outward ? -0.5 : -0.98)) {
        const alpha = (wx * by - wy * bx) / cross, beta = (ax * wy - ay * wx) / cross;
        const vx = x[a] + ax * alpha, vy = y[a] + ay * alpha;
        const pq = points.map((i) => {
          // point = corner - p * (direction at a) + q * (direction at b)
          const dx = x[i] - vx, dy = y[i] - vy;
          return [-(dx * by - dy * bx) / cross, (ax * dy - ay * dx) / cross];
        });
        const fits = alpha > -2 && beta > -2 && alpha + beta < total * 6 + 4 && total < stroke * 7;
        const curve = points.some((i) => known[i]); // a wide curve is a stroke of its own, however tight
        if (fits && !(curve && dot < -0.35) && pq.every(([p, q]) => p > -stroke * 0.12 && q > -stroke * 0.12 && p < alpha + 2 && q < beta + 2)) {
          run.kind = 'bend';
          run.reachA = Math.max(alpha, 0.1);
          run.reachB = Math.max(beta, 0.1);
          run.round = Math.abs(cross) / (1 + dot);
          for (const [p, q] of pq) { run.p.push(p); run.q.push(q); }
          if (!outward) {
            // A notch may move, but not break through the other side: remember what is behind it.
            const ux = ax - bx, uy = ay - by, l = Math.hypot(ux, uy) || 1;
            let near = stroke * 5;
            for (let k = 0; k < n; k++) {
              const dx = x[k] - vx, dy = y[k] - vy, d = (dx * ux + dy * uy) / l;
              if (d > stroke * 0.2 && d < near && Math.abs(dx * uy - dy * ux) / l < step && (nx[k] * ux + ny[k] * uy) / l < -0.9) { near = d; run.wall = k; }
            }
            run.depth = Math.min(near, stroke) * 0.95;
          }
        }
      }
      if (run.kind === 'cap') run.p = run.way = way.map((w) => w / total);
    }
  };
  connect();
  let back = 0;
  for (const run of runs) if (run.kind === 'cap') for (const i of run.points) if (known[i]) { sure[i] = 1; back++; }
  if (back) connect();
  for (const { kind, a, b, points, way: along } of runs) {
    if (kind === 'bend') continue;
    let total = Math.hypot(x[b] - x[prev[b]], y[b] - y[prev[b]]);
    const way = points.map((i) => (total += Math.hypot(x[i] - x[prev[i]], y[i] - y[prev[i]])) - Math.hypot(x[b] - x[prev[b]], y[b] - y[prev[b]]));
    points.forEach((i, k) => {
      const m = along[k];
      // Far from any stroke this is a solid area, which stretches like one.
      const hold = 1 - smooth(stroke * 2.5, stroke * 4, Math.min(way[k], total - way[k]));
      cx[i] = x[i] + (cx[a] + (cx[b] - cx[a]) * m - x[i]) * hold;
      cy[i] = y[i] + (cy[a] + (cy[b] - cy[a]) * m - y[i]) * hold;
    });
  }

  const axis = (size: number, across: number, p: Float32Array, c: Float32Array, nn: Float32Array, tt: Float32Array, sign: number): StretchAxis => {
    const N = Math.ceil(size) + 1;
    const raw = new Float32Array(N + 1);
    // Under a slanted stroke a rigid slice would put a kink in it, so those slices stay elastic.
    const slant = new Float32Array(N + 1);
    for (let i = 0; i < n; i++) {
      if (!sure[i]) continue;
      const len = Math.hypot(x[next[i]] - x[prev[i]], y[next[i]] - y[prev[i]]) / 2;
      const upright = smooth(0.97, 0.995, Math.abs(nn[i])) * len;
      const leaning = smooth(0.12, 0.25, Math.min(Math.abs(nn[i]), Math.abs(tt[i]))) * len;
      const q = p[i] + nn[i] * far[i];
      for (let k = Math.max(0, Math.floor(Math.min(p[i], q))), end = Math.min(N, Math.max(p[i], q)); k < end; k++) { raw[k] += upright; slant[k] += leaning; }
    }
    for (const c of blobs) {
      let lo = Infinity, hi = -Infinity, wlo = Infinity, whi = -Infinity;
      const w = p === x ? y : x;
      for (let i = starts[c]; i < starts[c + 1]; i++) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); wlo = Math.min(wlo, w[i]); whi = Math.max(whi, w[i]); }
      for (let k = Math.max(0, Math.floor(lo)); k < Math.min(N, hi); k++) raw[k] += whi - wlo;
    }
    const sum = new Float32Array(N + 1);
    const soft = Math.max(1, Math.round(stroke * 0.12));
    // From "how much of an upright stroke is here" to rigid or not. Both ends are always rigid, so ink touches the box.
    const full = across * 0.17;
    const firm = Float32Array.from(raw, (w, k) => (k < stroke / 2 || k > size - stroke / 2 ? 1 : smooth(full * 0.3, full, w) * (1 - smooth(0.05, 0.3, slant[k] / (slant[k] + w + 1)))));
    for (let k = 0; k < N; k++) {
      let s = 0;
      for (let d = -soft; d <= soft; d++) s += firm[clamp(k + d, 0, N - 1)];
      const edge = k < stroke / 2 + 1 || k > size - stroke / 2 - 2;
      sum[k + 1] = sum[k] + (edge ? 1 : s / (soft * 2 + 1)) * clamp(size - k);
    }
    if (solid) sum.fill(0);
    else if (size < stroke * 1.7) for (let k = 0; k <= N; k++) sum[k] = Math.min(k, size); // 一, l: nothing but stroke
    const read = (u: number) => { const v = clamp(u, 0, N); const k = Math.min(Math.floor(v), N - 1); return sum[k] + (sum[k + 1] - sum[k]) * (v - k); };
    const spots = (at: Float32Array): StretchSpots => ({ at, firm: at.map((u) => read(u)) });
    const ahead = (d: number) => spots(c.map((v, i) => v + tt[i] * sign * d));
    return { size, rigid: sum[N], core: spots(c), fore: ahead(stroke * 0.5), back: ahead(stroke * -0.5), read, arm: p.map((v, i) => v - c[i]) };
  };
  runs.sort((r, q) => (r.wall < 0 ? 0 : 1) - (q.wall < 0 ? 0 : 1)); // notches last: they look at the outline behind them
  const g: StretchGlyph = {
    width, height, stroke, n, x, y, corner: Uint8Array.from(corner), starts, sure, runs, nx, ny,
    ax: axis(width, height, x, cx, nx, ny, 1),
    ay: axis(height, width, y, cy, ny, nx, -1),
  };
  for (const r of runs) if (r.kind === 'flat') r.firm = r.q.map((r.axis ? g.ay : g.ax).read);
  if (pictureLike.test(ch)) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(width);
    c.height = Math.ceil(height);
    const pen = c.getContext('2d')!;
    pen.font = fontAt(font, GRAIN);
    pen.fillText(ch, r.ox - x0, r.oy - y0);
    g.picture = c;
  }
  return g;
}

/** Tracing nibbles a pixel off every corner. Put the point back where the two long sides meet. */
function stretchSharpen(p: number[]): number[] {
  const n = p.length / 2;
  const X = (i: number) => p[(((i % n) + n) % n) * 2], Y = (i: number) => p[(((i % n) + n) % n) * 2 + 1];
  const len = (i: number) => Math.hypot(X(i + 1) - X(i), Y(i + 1) - Y(i));
  let first = 0;
  while (first < n && len(first) < 5) first++;
  if (first === n) return p;
  const out: number[] = [];
  for (let i = first; i < first + n; ) {
    // Side i ends at point i + 1; look for the next long side a few crumbs further on.
    let j = i + 1, crumbs = 0;
    while (j < first + n && len(j) < 2.6 && crumbs + len(j) < 4 && len(i) >= 5) { crumbs += len(j); j++; }
    const ux = X(i + 1) - X(i), uy = Y(i + 1) - Y(i), vx = X(j + 1) - X(j), vy = Y(j + 1) - Y(j);
    const det = ux * vy - uy * vx;
    if (j > i + 1 && len(j) >= 5 && Math.abs(det) > len(i) * len(j) * 0.4) {
      const s = ((X(j) - X(i)) * vy - (Y(j) - Y(i)) * vx) / det;
      const cx = X(i) + ux * s, cy = Y(i) + uy * s;
      if (Math.hypot(cx - X(i + 1), cy - Y(i + 1)) < 4) { out.push(cx, cy); i = j; continue; }
    }
    out.push(X(i + 1), Y(i + 1));
    i++;
  }
  return out;
}

/** How much strokes (s) and the space between them (g) scale to make `size` measure `want`. */
function stretchShare(a: StretchAxis, scale: number, want: number): { s: number; g: number; off: number } {
  const firm = a.rigid * scale;
  const loose = (a.size - a.rigid) * scale;
  // All stroke in this direction: keep the thickness and centre it.
  if (loose < firm * 0.05) {
    const s = Math.min(1, want / (firm + loose));
    return { s, g: s, off: (want - (firm + loose) * s) / 2 };
  }
  const least = firm + loose * 0.3; // gaps never drop below 30 % of their natural share of the glyph
  const s = (1 + (least / Math.max(want, 1e-3)) ** 7) ** (-1 / 7);
  return { s, g: (want - firm * s) / loose, off: 0 };
}

/** Draws stretched glyphs. Holds the scratch space they share. */
export class StretchPen {
  private X = new Float32Array(0);
  private Y = new Float32Array(0);
  private turn = new Float32Array(0);

  /** Fit the glyph's outline to a w × h box at the origin. */
  private shape(g: StretchGlyph, w: number, h: number, scale: number, lock: number) {
    const { n } = g;
    if (this.X.length < n) {
      this.X = new Float32Array(n);
      this.Y = new Float32Array(n);
      this.turn = new Float32Array(n);
    }
    const { X, Y, turn } = this;
    const a = stretchShare(g.ax, scale, w);
    const b = stretchShare(g.ay, scale, h);
    const sx = w / g.width, sy = h / g.height;
    const fx = (p: StretchSpots, i: number) => a.off + scale * (a.s * p.firm[i] + a.g * (p.at[i] - p.firm[i]));
    const fy = (p: StretchSpots, i: number) => b.off + scale * (b.s * p.firm[i] + b.g * (p.at[i] - p.firm[i]));
    // How far stretching turned each stroke.
    for (let i = 0; i < n; i++) {
      if (!g.sure[i]) continue;
      const ux = g.ax.fore.at[i] - g.ax.back.at[i], uy = g.ay.fore.at[i] - g.ay.back.at[i];
      const vx = fx(g.ax.fore, i) - fx(g.ax.back, i), vy = fy(g.ay.fore, i) - fy(g.ay.back, i);
      turn[i] = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    }
    const place = (i: number, r: number) => {
      const c = Math.cos(r), s = Math.sin(r);
      const dx = g.ax.arm[i] * scale * a.s, dy = g.ay.arm[i] * scale * b.s;
      X[i] = fx(g.ax.core, i) + dx * c - dy * s;
      Y[i] = fy(g.ay.core, i) + dx * s + dy * c;
    };
    for (let i = 0; i < n; i++) place(i, g.sure[i] ? turn[i] : 0);
    for (const run of g.runs) {
      const p = run.a, q = run.b, rp = turn[run.fromA], rq = turn[run.fromB];
      // Which way both sides travel now.
      const ia = run.fromA, ib = run.fromB;
      const px = g.ny[ia] * Math.cos(rp) + g.nx[ia] * Math.sin(rp), py = g.ny[ia] * Math.sin(rp) - g.nx[ia] * Math.cos(rp);
      const qx = g.ny[ib] * Math.cos(rq) + g.nx[ib] * Math.sin(rq), qy = g.ny[ib] * Math.sin(rq) - g.nx[ib] * Math.cos(rq);
      const wx = X[q] - X[p], wy = Y[q] - Y[p];
      if (run.kind === 'bend') {
        const cross = px * qy - py * qx;
        const alpha = (wx * qy - wy * qx) / cross, beta = (px * wy - py * wx) / cross;
        const span = Math.hypot(wx, wy);
        if (cross * run.side > 0.06 && alpha > 0 && beta > 0 && alpha + beta < span * 4) {
          let vx = X[p] + px * alpha, vy = Y[p] + py * alpha;
          if (run.wall >= 0) {
            const ux = px - qx, uy = py - qy, l = Math.hypot(ux, uy) || 1;
            const short = run.depth * scale * Math.min(a.s, b.s) - ((X[run.wall] - vx) * ux + (Y[run.wall] - vy) * uy) / l;
            if (short > 0) { vx -= (ux / l) * short; vy -= (uy / l) * short; }
          }
          const fillet = clamp(cross * run.side / (1 + px * qx + py * qy + 1e-6) / run.round, 0.05, 3);
          const ka = Math.min(scale * (a.s * px * px + b.s * py * py) * fillet, alpha / run.reachA);
          const kb = Math.min(scale * (a.s * qx * qx + b.s * qy * qy) * fillet, beta / run.reachB);
          for (let k = 0; k < run.points.length; k++) {
            const i = run.points[k], u = run.p[k] * ka, v = run.q[k] * kb;
            X[i] = vx - px * u + qx * v;
            Y[i] = vy - py * u + qy * v;
          }
          continue;
        }
      }
      const calm = Math.abs(rp) < Math.abs(rq) ? rp : rq;
      if (run.kind === 'flat' && Math.min(Math.abs(run.axis ? py : px), Math.abs(run.axis ? qy : qx)) > run.round) {
        const c = run.axis ? b : a, v = run.axis ? g.y : g.x;
        for (let k = 0; k < run.points.length; k++) {
          const i = run.points[k], m = run.p[k], hang = run.q[k];
          const z = c.off + scale * (c.s * (run.firm[k] + v[i] - hang) + c.g * (hang - run.firm[k]));
          if (run.axis) {
            const l = X[p] + (px / py) * (z - Y[p]), r = X[q] + (qx / qy) * (z - Y[q]);
            X[i] = l + run.side * Math.max((r - l) * run.side, run.reachA * scale * a.s) * m;
            Y[i] = z;
          } else {
            const l = Y[p] + (py / px) * (z - X[p]), r = Y[q] + (qy / qx) * (z - X[q]);
            Y[i] = l + run.side * Math.max((r - l) * run.side, run.reachA * scale * b.s) * m;
            X[i] = z;
          }
        }
        continue;
      }
      for (let k = 0; k < run.points.length; k++) place(run.points[k], px * qx + py * qy > 0 ? rp + (rq - rp) * run.way[k] : calm);
    }
    for (let i = 0; i < n; i++) {
      X[i] = clamp(X[i], 0, w); // a rebuilt joint may reach a little too far; ink never leaves its cell
      Y[i] = clamp(Y[i], 0, h);
      X[i] = g.x[i] * sx + (X[i] - g.x[i] * sx) * lock;
      Y[i] = g.y[i] * sy + (Y[i] - g.y[i] * sy) * lock;
    }
  }

  /**
   * Add the glyph, fitted to a box, to the current path.
   * `scale` = CSS px per raster px of the strokes; `lock` = 1 keeps their weight, 0 scales naively.
   */
  draw(ctx: CanvasRenderingContext2D, g: StretchGlyph, x: number, y: number, w: number, h: number, scale: number, lock: number) {
    this.shape(g, w, h, scale, lock);
    const { X, Y } = this;
    // Corners stay corners; everything between them is one smooth curve, sharp at any size.
    for (let c = 0; c + 1 < g.starts.length; c++) {
      const from = g.starts[c], end = g.starts[c + 1];
      ctx.moveTo(x + (X[end - 1] + X[from]) / 2, y + (Y[end - 1] + Y[from]) / 2);
      for (let i = from; i < end; i++) {
        const q = i + 1 < end ? i + 1 : from;
        const ex = x + (X[i] + X[q]) / 2, ey = y + (Y[i] + Y[q]) / 2;
        if (g.corner[i]) { ctx.lineTo(x + X[i], y + Y[i]); ctx.lineTo(ex, ey); } else ctx.quadraticCurveTo(x + X[i], y + Y[i], ex, ey);
      }
      ctx.closePath();
    }
  }
}
