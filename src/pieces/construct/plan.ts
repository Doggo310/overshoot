import { distanceField } from '../../core';
import { constructSample, constructTrace, type ConstructSeg, type ConstructShape } from './path';

/** A half-plane, the inside of a circle or the outside of one: everything a cut is made of. */
export type ConstructPrim =
  | { kind: 'line'; nx: number; ny: number; d: number; x: number; y: number; long: number }
  | { kind: 'disc'; x: number; y: number; r: number; out: boolean; long: number };

export interface ConstructCut {
  /** What is taken away is the part that all of these have in common. */
  prims: ConstructPrim[];
  /** 'body' leaves a disc standing, 'plane' takes one side of a line, 'cell' is where several of them meet. */
  kind: 'body' | 'plane' | 'disc' | 'cell';
  /** What it turns and grows around. */
  x: number;
  y: number;
  /** Direction it comes in from. */
  dx: number;
  dy: number;
  /** Half its size where it matters. */
  reach: number;
  turn: number;
  /** In cells of the grid; negative when it has no end. */
  area: number;
  /** The part of it that no other cut takes. */
  own: number;
}
export interface ConstructPlan {
  shape: ConstructShape;
  width: number;
  height: number;
  path: Path2D;
  cuts: ConstructCut[];
  /** The primitives do not account for everything: one more cut has to trim the rest. */
  trim: boolean;
  /** Middle and radius of the largest disc that fits into an opening of the mark; without one, into the space beside it. */
  gate: [number, number, number];
}

/** Positive where the primitive cuts, in units of the mark. */
export const constructSide = (p: ConstructPrim, x: number, y: number) =>
  p.kind === 'line' ? p.nx * x + p.ny * y - p.d : (Math.hypot(x - p.x, y - p.y) - p.r) * (p.out ? 1 : -1);

type ConstructPlace = [number, number];
const EXACT = 4e-4; // four cubics for a circle are this good
const NEAR = 2.8e-3;

/** Best circle through points (Kåsa), with its worst error. */
function constructCircle(p: ConstructPlace[]): { x: number; y: number; r: number; err: number } {
  let mx = 0, my = 0;
  for (const [x, y] of p) { mx += x / p.length; my += y / p.length; }
  let xx = 0, xy = 0, yy = 0, xz = 0, yz = 0, zz = 0;
  for (const q of p) {
    const x = q[0] - mx, y = q[1] - my, z = x * x + y * y;
    xx += x * x; xy += x * y; yy += y * y; xz += x * z; yz += y * z; zz += z;
  }
  const det = 2 * (xx * yy - xy * xy);
  if (Math.abs(det) < 1e-16) return { x: 0, y: 0, r: Infinity, err: Infinity };
  const a = (xz * yy - yz * xy) / det, b = (yz * xx - xz * xy) / det, r = Math.sqrt(a * a + b * b + zz / p.length);
  let err = 0;
  for (const q of p) err = Math.max(err, Math.abs(Math.hypot(q[0] - mx - a, q[1] - my - b) - r));
  return { x: mx + a, y: my + b, r, err };
}

/** The real geometry of an outline: its straight lines, and the best circles for its curves. */
function constructPrims({ loops, rule }: ConstructShape, path: Path2D): ConstructPrim[] {
  const pen = document.createElement('canvas').getContext('2d')!;
  const ink = (x: number, y: number) => pen.isPointInPath(path, x, y, rule);
  const out: ConstructPrim[] = [];
  const keep = (p: ConstructPrim) => {
    const twin = out.find((q) =>
      p.kind === 'line' && q.kind === 'line' ? p.nx * q.nx + p.ny * q.ny > 0.99996 && Math.abs(p.d - q.d) < 0.003
        : p.kind === 'disc' && q.kind === 'disc' ? p.out === q.out && Math.hypot(p.x - q.x, p.y - q.y) + Math.abs(p.r - q.r) < 0.004 : false);
    if (!twin) out.push(p);
    else if (p.long > twin.long) Object.assign(twin, p, { long: twin.long + p.long });
    else twin.long += p.long;
  };
  const line = (a: ConstructPlace, b: ConstructPlace) => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (long < 0.004) return;
    const nx = (b[1] - a[1]) / long, ny = (a[0] - b[0]) / long, x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
    for (const s of [1, -1]) {
      if (!ink(x + nx * s * 0.002, y + ny * s * 0.002)) keep({ kind: 'line', nx: nx * s, ny: ny * s, d: (nx * x + ny * y) * s, x, y, long });
    }
  };
  const arc = (p: ConstructPlace[], c: { x: number; y: number; r: number }) => {
    let long = 0;
    for (let i = 1; i < p.length; i++) long += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    if (long < 0.004) return;
    if (c.r > 12) return line(p[0], p[p.length - 1]);
    const m = p[p.length >> 1], ux = (m[0] - c.x) / c.r, uy = (m[1] - c.y) / c.r;
    for (const s of [1, -1]) if (!ink(m[0] + ux * s * 0.002, m[1] + uy * s * 0.002)) keep({ kind: 'disc', x: c.x, y: c.y, r: c.r, out: s > 0, long });
    // What lies outside a rounded corner is only reached with a line across it: the chord of the arc.
    const a = p[0], b = p[p.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.02 || long > c.r * 3) return;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, s = (b[1] - a[1]) * ux + (a[0] - b[0]) * uy > 0 ? 1 / l : -1 / l;
    const nx = (b[1] - a[1]) * s, ny = (a[0] - b[0]) * s;
    keep({ kind: 'line', nx, ny, d: nx * mx + ny * my, x: mx, y: my, long: long * 0.2 });
  };
  const curve = (p: ConstructPlace[]) => {
    for (let from = 0; from < p.length - 2;) {
      // The longest stretch from here that is one circle; a true circle is worth more than a near one.
      const reach = (tol: number) => {
        let lo = Math.min(from + 3, p.length - 1), hi = p.length - 1;
        if (constructCircle(p.slice(from, hi + 1)).err < tol) return hi;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (constructCircle(p.slice(from, m + 1)).err < tol) lo = m; else hi = m; }
        return lo;
      };
      let to = reach(EXACT);
      if (to - from < 12) to = reach(NEAR);
      const run = p.slice(from, to + 1), fit = constructCircle(run);
      if (Number.isFinite(fit.r)) arc(run, fit); else line(run[0], run[run.length - 1]);
      from = to;
    }
  };
  for (const loop of loops) {
    const heading = (g: ConstructSeg, end: boolean) => { const p = constructSample(g, 24), [a, b] = end ? [p[23], p[24]] : [p[0], p[1]]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
    const smooth = (g: ConstructSeg, h: ConstructSeg) => { const t = heading(h, false) - heading(g, true); return Math.abs(t - Math.round(t / (Math.PI * 2)) * Math.PI * 2) < 0.12; };
    const n = loop.length;
    // Begin where a curve does not simply go on.
    let first = 0;
    while (first < n && loop[first].length > 4 && loop[(first + n - 1) % n].length > 4 && smooth(loop[(first + n - 1) % n], loop[first])) first++;
    let run: ConstructPlace[] = [];
    const end = () => { if (run.length > 2) curve(run); run = []; };
    for (let i = 0; i < n; i++) {
      const g = loop[(first + i) % n], before = loop[(first + i + n - 1) % n];
      if (g.length === 4) { end(); line([g[0], g[1]], [g[2], g[3]]); continue; }
      if (run.length && !smooth(before, g)) end();
      const p = constructSample(g, 12);
      run.push(...(run.length ? p.slice(1) : p));
    }
    end();
  }
  return out.sort((a, b) => b.long - a.long).slice(0, 160);
}

const MARGIN = 0.3;
const constructCount = (v: number) => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };

/**
 * Take a shape apart into as few and as large cuts as possible. The black is a block without end; every cut is
 * a half-plane, a disc, the outside of a disc, or where a few of these meet, and none of them touches the mark.
 * Whatever is left when all are in place is the mark.
 */
export function constructPlan(shape: ConstructShape, width: number, height: number, most: number, seed: number): ConstructPlan {
  const path = new Path2D();
  constructTrace(path, shape);
  const prims = constructPrims(shape, path);
  const CELL = prims.length > 40 ? 1 / 140 : 1 / 200; // a whole word is looked at a little less closely

  /* Looked at through a grid: which cells are mark, which are not, and which of them does a primitive cover. */
  const w = Math.ceil((width + MARGIN * 2) / CELL), h = Math.ceil((height + MARGIN * 2) / CELL), n = w * h, words = Math.ceil(n / 32);
  const X = (i: number) => ((i % w) + 0.5 - w / 2) * CELL, Y = (i: number) => (Math.floor(i / w) + 0.5 - h / 2) * CELL;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.setTransform(1 / CELL, 0, 0, 1 / CELL, w / 2, h / 2);
  ctx.fill(path, shape.rule);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const cover = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) cover[i] = rgba[i * 4 + 3];
  const bits = (on: (i: number) => boolean) => { const b = new Uint32Array(words); for (let i = 0; i < n; i++) if (on(i)) b[i >> 5] |= 1 << (i & 31); return b; };
  const ink = bits((i) => cover[i] > 150), left = bits((i) => cover[i] < 8), air = left.slice();
  const count = (a: Uint32Array, b: Uint32Array) => { let s = 0; for (let i = 0; i < words; i++) s += constructCount(a[i] & b[i]); return s; };
  /** Each primitive twice: as it is, and drawn in by a hair, which is the one that must stay clear of the mark. */
  const full: Uint32Array[] = [], safe: Uint32Array[] = [];
  for (const p of prims) {
    const a = new Uint32Array(words), b = new Uint32Array(words);
    for (let i = 0; i < n; i++) { const s = constructSide(p, X(i), Y(i)); if (s > 0) { a[i >> 5] |= 1 << (i & 31); if (s > CELL * 0.8) b[i >> 5] |= 1 << (i & 31); } }
    full.push(a); safe.push(b);
  }
  const field = distanceField({ data: cover, width: w, height: h });
  // Open space that cannot be reached from the edge of the picture is an opening.
  const sea = new Uint8Array(n), todo = [0];
  sea[0] = 1;
  while (todo.length) {
    const i = todo.pop()!, x = i % w;
    for (const j of [x ? i - 1 : i, x < w - 1 ? i + 1 : i, i - w, i + w]) if (j >= 0 && j < n && !sea[j] && cover[j] < 128) { sea[j] = 1; todo.push(j); }
  }
  let gate = -1;
  for (let i = 0; i < n; i++) if (!sea[i] && field[i] > 0.03 / CELL && (gate < 0 || field[i] > field[gate])) gate = i;
  if (gate < 0) {
    // No opening: then a gap, a place with black in most directions; and beside the mark if there is none either.
    let best = 0;
    for (let i = 0; i < n; i += 2) {
      if (field[i] <= 1 || Math.abs(X(i)) > width / 2 || Math.abs(Y(i)) > height / 2) continue;
      let walls = 0;
      for (let k = 0; k < 8; k++) {
        const ux = Math.cos((k * Math.PI) / 4) * 3, uy = Math.sin((k * Math.PI) / 4) * 3;
        for (let q = 1, x = i % w, y = Math.floor(i / w); q < 90; q++) {
          const gx = Math.round(x + ux * q), gy = Math.round(y + uy * q);
          if (gx < 0 || gy < 0 || gx >= w || gy >= h) break;
          if (cover[gy * w + gx] > 127) { walls++; break; }
        }
      }
      const v = Math.min(field[i], 0.12 / CELL) * (walls >= 5 ? 6 : 1);
      if (v > best) { best = v; gate = i; }
    }
  }
  if (gate < 0) gate = 0;

  type Find = { ids: number[]; all: Uint32Array; gain: number };
  const clear = prims.flatMap((_, k): Find[] => (count(safe[k], ink) < 3 ? [{ ids: [k], all: full[k], gain: 0 }] : []));
  /**
   * The part of the open space around a point: take in primitives until none of the mark is left inside.
   * `near` deals with the black closest to the point first, otherwise whatever takes away most black at once goes first.
   */
  const grow = (seed: number, near: boolean): Find | null => {
    const all = new Uint32Array(words).fill(0xffffffff), tight = all.slice(), ids: number[] = [];
    let has = count(tight, ink);
    while (has > 2 && ids.length < 9) {
      const open = count(all, left);
      let best = -1, score = -Infinity, wall = -1;
      if (near) {
        for (let q = 0, close = Infinity; q < words; q++) {
          const v = tight[q] & ink[q];
          if (v) for (let b = 0; b < 32; b++) if (v & (1 << b)) {
            const i = q * 32 + b, d = (i % w - seed % w) ** 2 + (Math.floor(i / w) - Math.floor(seed / w)) ** 2;
            if (d < close) { close = d; wall = i; }
          }
        }
      }
      for (let k = 0; k < prims.length; k++) {
        if (!(full[k][seed >> 5] & (1 << (seed & 31))) || ids.includes(k) || (wall >= 0 && safe[k][wall >> 5] & (1 << (wall & 31)))) continue;
        let inkLeft = 0, openLeft = 0;
        for (let i = 0; i < words; i++) { inkLeft += constructCount(tight[i] & safe[k][i] & ink[i]); openLeft += constructCount(all[i] & full[k][i] & left[i]); }
        const s = has - inkLeft - (open - openLeft) * (near ? 1.5 : 0.3);
        if (inkLeft < has && s > score) { score = s; best = k; }
      }
      if (best < 0) return null;
      ids.push(best);
      for (let i = 0; i < words; i++) { all[i] &= full[best][i]; tight[i] &= safe[best][i]; }
      has = count(tight, ink);
    }
    if (has > 2) return null;
    // One that turned out to be unnecessary goes again.
    for (let q = ids.length - 1; q >= 0 && ids.length > 1; q--) {
      const rest = ids.filter((_, j) => j !== q);
      let s = 0;
      for (let i = 0; i < words; i++) { let v = ink[i]; for (const k of rest) v &= safe[k][i]; s += constructCount(v); }
      if (s < 3) ids.splice(q, 1);
    }
    all.fill(0xffffffff);
    for (let i = 0; i < words; i++) for (const k of ids) all[i] &= full[k][i];
    // A sliver between two lines can slip through the grid: it has to lie in the open, not across the mark.
    return count(all, ink) < count(all, air) * 0.12 ? { ids, all, gain: 0 } : null;
  };

  const found: Find[] = [];
  const box = (width * height) / (CELL * CELL);
  const tried = new Uint8Array(n);
  let cells: Find[] = [];
  const total = () => count(left, left);
  while (found.length < most && total() > box * 0.0012) {
    // Ask at the widest open spots that nothing covers yet, a few at a time.
    for (let q = 0; q < 2; q++) {
      let at = -1;
      for (let i = 0; i < n; i++) if (left[i >> 5] & (1 << (i & 31)) && !tried[i] && (at < 0 || field[i] > field[at])) at = i;
      if (at < 0) break;
      for (const near of [true, false]) { const cell = grow(at, near); if (cell) cells.push(cell); }
      const r = Math.max(2, Math.round(field[at] * 0.6)), ax = at % w, ay = Math.floor(at / w);
      for (let y = Math.max(0, ay - r); y <= Math.min(h - 1, ay + r); y++) for (let x = Math.max(0, ax - r); x <= Math.min(w - 1, ax + r); x++) tried[y * w + x] = 1;
    }
    let best: Find | null = null;
    for (const f of clear) { f.gain = count(f.all, left) * (prims[f.ids[0]].kind === 'disc' ? 1.8 : 1.4); if (!best || f.gain > best.gain) best = f; }
    for (const f of cells) { f.gain = count(f.all, left); if (!best || f.gain > best.gain) best = f; }
    if (!best || best.gain < box * 0.0006) break;
    found.push(best);
    const hit = best.all;
    for (let i = 0; i < words; i++) left[i] &= ~hit[i];
    cells = cells.filter((f) => f !== best);
  }
  const trim = total() > box * 0.0008;
  /** What only this one cuts away. A cut that the later ones have made needless goes. */
  const alone = (f: Find) => {
    let s = 0;
    for (let i = 0; i < words; i++) { let v = air[i] & f.all[i]; for (const g of found) if (g !== f) v &= ~g.all[i]; s += constructCount(v); }
    return s;
  };
  for (let i = found.length - 1; i > 0; i--) if (alone(found[i]) < box * 0.0004) found.splice(i, 1);

  /* What each of them looks like, and where it comes from. */
  const dots: ConstructPlace[] = [];
  for (let i = 0; i < n; i += 23) if (cover[i] > 127) dots.push([X(i), Y(i)]);
  const cuts = found.map((f): ConstructCut => {
    const { ids, all } = f, own = ids.map((k) => prims[k]), one = own.length === 1 ? own[0] : null;
    let mx = 0, my = 0, m = 0, edge = false;
    for (let i = 0; i < n; i++) if (all[i >> 5] & (1 << (i & 31))) {
      mx += X(i); my += Y(i); m++;
      const x = i % w, y = Math.floor(i / w);
      if (!x || !y || x === w - 1 || y === h - 1) edge = true;
    }
    mx /= m || 1; my /= m || 1;
    let reach = 0;
    for (let i = 0; i < n; i++) if (all[i >> 5] & (1 << (i & 31))) reach = Math.max(reach, Math.hypot(X(i) - mx, Y(i) - my));
    return {
      prims: own, kind: !one ? 'cell' : one.kind === 'line' ? 'plane' : one.out ? 'body' : 'disc',
      x: one ? one.x : mx, y: one ? one.y : my, dx: 0, dy: 0, reach: one?.kind === 'disc' ? one.r : reach, turn: 0,
      area: edge && !(one?.kind === 'disc' && !one.out) ? -m : m, own: alone(f),
    };
  });

  /* Order: the block it is all cut from first and the largest opening last. In between the big ones early, */
  // then from the middle outwards, because that is how the camera draws back.
  // What nothing else would take counts: a cut that only finishes off what others have left can wait.
  // A notch comes soon after the cut that opened its way, a hole late.
  const worth = (c: ConstructCut, close = 0.3) => (Math.abs(c.area) * 0.15 + c.own) /
    (c.area > 0 && c.own < c.area * 0.5 ? 0.3 * (0.1 + Math.hypot(c.x, c.y)) ** 2 : close + Math.max(...c.prims.map((p) => Math.max(0, -constructSide(p, 0, 0)))));
  const rest = cuts.slice().sort((a, b) => worth(b) - worth(a));
  const order: ConstructCut[] = [];
  const take = (c?: ConstructCut) => { if (c) { rest.splice(rest.indexOf(c), 1); order.push(c); } };
  const inside = rest.filter((c) => c.area > 0 && c.own > c.area * 0.5 && Math.hypot(c.x / width, c.y / height) < 0.5).sort((a, b) => b.own - a.own);
  const final = trim || rest.length < 2 ? undefined : inside.find((c) => c.kind === 'disc') ?? inside[0] ?? rest[rest.length - 1];
  if (final) rest.splice(rest.indexOf(final), 1);
  take(rest.find((c) => c.kind === 'body') ?? rest.find((c) => c.kind === 'plane'));
  if (!order.length) {
    // Nothing that simple in it: lay the block against its left side.
    const x = -width / 2;
    order.push({ prims: [{ kind: 'line', nx: -1, ny: 0, d: -x, x, y: 0, long: height }], kind: 'plane', x, y: 0, dx: 0, dy: 0, reach: 0.5, turn: 0, area: -n * MARGIN, own: 0 });
  }
  // The very first cut goes where the picture is looking, or nothing would be seen of it.
  take(rest.slice().sort((a, b) => worth(b, 0.05) - worth(a, 0.05))[0]);
  while (rest.length) {
    const before = order[order.length - 1];
    take(rest.slice(0, 3).find((c) => c.kind !== before.kind) ?? rest[0]);
  }
  if (final) order.push(final);

  let px = Math.cos(seed * 2.4), py = Math.sin(seed * 2.4), way = seed % 2 ? 1 : -1;
  for (const cut of order) {
    let best = Infinity;
    const p = cut.prims[0], off = Math.hypot(cut.x, cut.y), flats = cut.prims.flatMap((q) => (q.kind === 'line' ? [q] : []));
    if (cut.kind === 'plane' && p.kind === 'line') { cut.dx = p.nx; cut.dy = p.ny; }
    else if (cut.kind === 'disc' && off > 0.1 && (cut.reach > 0.4 || (off > cut.reach * 0.7 && off > 0.35))) { cut.dx = cut.x / off; cut.dy = cut.y / off; } // it bites from its own side
    else if (cut.kind === 'cell' && cut.area > 0 && flats.length === 1) { cut.dx = flats[0].nx; cut.dy = flats[0].ny; } // its flat side runs up against the mark
    else for (let k = 0; k < 16; k++) {
      const a = ((k + 0.5) / 16) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
      let hits = 0;
      // How much of the mark it slides over on its way; a slot is entered from its open end.
      if (cut.kind === 'cell') for (const [x, y] of dots) for (let s = 0.12; s < 1.3; s += 0.2) if (cut.prims.every((p) => constructSide(p, x - dx * s, y - dy * s) > 0)) { hits++; break; }
      const v = hits / (dots.length || 1) * 4 + (dx * px + dy * py) * 0.3 - (cut.area < 0 ? (dx * cut.x + dy * cut.y) / (off || 1) : 0);
      if (v < best) { best = v; cut.dx = dx; cut.dy = dy; }
    }
    cut.turn = way;
    way = -way;
    px = cut.dx; py = cut.dy;
  }
  return { shape, width, height, path, cuts: order, trim, gate: [X(gate), Y(gate), Math.max(CELL, field[gate] * CELL)] };
}
