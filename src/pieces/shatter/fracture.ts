import { clamp, hash, mix, smooth, stream } from '../../core';

/**
 * How a brittle slab breaks: cracks run out from the hit, fork when they have room, and are joined by
 * short crosswise cracks that never line up. Everything here is geometry at rest, in slab units
 * (one unit is the square root of the slab's area, y up, the origin in the middle).
 */
export interface ShatterChunk {
  /** x, y around the centre of mass, counter-clockwise. */
  outline: Float64Array;
  /** Per outline point: when the crack gets there, 0 = at the hit, 1 = the last corner. */
  when: Float64Array;
  /** Per outline point: unit normal pointing out. */
  normal: Float64Array;
  /** Triangles of the front face, as outline indices. */
  tris: number[];
  x: number;
  y: number;
  area: number;
  /** Second moments of area divided by the area: x², y², xy. */
  xx: number;
  yy: number;
  xy: number;
  /** Radius of the circle around it, and width of the chip along its edge. */
  radius: number;
  chip: number;
  /** Distance to the hit. */
  far: number;
}
/** Two chunks that share a crack. */
export interface ShatterBond { a: number; b: number; p: [number, number, number, number]; nx: number; ny: number; length: number }
export interface ShatterPattern { key: string; hit: [number, number]; reach: number; chunks: ShatterChunk[]; bonds: ShatterBond[] }

interface Point { x: number; y: number; v: number }
type Side = (r: number) => number;
/** A piece of the web that still grows outwards: between two radial cracks, from an inner edge on. */
interface Cell { left: Side; right: Side; inner: Point[]; pace: number }

const STEP = 0.016; // spacing of outline points
const OVER = 0.045;  // the slab goes on a little outside the picture

/** Value noise without rounding: a brittle crack turns in kinks, not in curves. */
export function shatterNoise(x: number, y: number, seed: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  const u = x - i, v = y - j;
  return mix(mix(hash(i, j, seed), hash(i + 1, j, seed), u), mix(hash(i, j + 1, seed), hash(i + 1, j + 1, seed), u), v) * 2 - 1;
}

/** The raw web for one size of chunk, before it is bent and roughened. */
function shatterWeb(hx: number, hy: number, halfW: number, halfH: number, size: number, seed: number): Point[][] {
  const rnd = stream(seed * 31 + 7);
  const reach = Math.hypot(Math.abs(hx) + halfW, Math.abs(hy) + halfH);
  const out: Point[][] = [];
  const polar = (a: number, r: number, v: number): Point => ({ x: hx + Math.cos(a) * r, y: hy + Math.sin(a) * r, v });
  const inside = (p: Point) => Math.abs(p.x) < halfW + 0.05 && Math.abs(p.y) < halfH + 0.05;

  const n = Math.round(8 + rnd() * 3);
  const gaps = Array.from({ length: n }, () => 0.45 + rnd() * 1.2);
  const sum = gaps.reduce((a, b) => a + b, 0);
  let angle = rnd() * 6.283;
  const rays: Side[] = [];
  gaps.forEach((g) => {
    const a = angle, k = rnd() * 99, room = Math.min(g, 1) / sum;
    // A crack wanders a little, never so much that it would meet its neighbour.
    rays.push((r) => a + room * 0.7 * shatterNoise(r * 4.5, k, seed) * smooth(0, 0.12, r));
    angle += (g / sum) * Math.PI * 2;
  });
  const first = rays[0];
  rays.push((r) => first(r) + Math.PI * 2);
  // The plug under the hit.
  const core = 0.016 * (0.7 + size * 0.5);
  const plug: Point[] = [];
  const cells: Cell[] = [];
  for (let i = 0; i < n; i++) {
    const a = rays[i](core), b = rays[i + 1](core), r0 = core * (0.7 + hash(i, seed, 3) * 0.8), r1 = core * (0.7 + hash((i + 1) % n, seed, 3) * 0.8);
    const edge = [polar(a, r0, 0), polar((a + b) / 2, (r0 + r1) * 0.5, 0), polar(b, r1, 0)];
    plug.push(edge[0], edge[1]);
    cells.push({ left: rays[i], right: rays[i + 1], inner: edge, pace: 0.85 + rnd() * 0.45 });
  }
  out.push(plug);

  while (cells.length && out.length < 900) {
    const { left, right, inner, pace } = cells.shift()!;
    if (!inner.some(inside)) {
      const mid = inner[inner.length >> 1];
      const back = polar(Math.atan2(mid.y - hy, mid.x - hx), Math.hypot(mid.x - hx, mid.y - hy) + 0.02, 0);
      if (!inside(back)) continue;
    }
    const rOf = (p: Point) => Math.hypot(p.x - hx, p.y - hy);
    const r0 = rOf(inner[0]), r1 = rOf(inner[inner.length - 1]), r = (r0 + r1) / 2;
    const wide = (right(r) - left(r)) * r;
    const want = size * (0.034 + 0.27 * r ** 0.75);
    // Most chunks are about as long as wide; now and then one is a blade that runs a long way.
    const long = want * (rnd() < 0.22 ? 2.2 + rnd() * 1.6 : 0.65 + rnd() ** 1.6 * 1.1);
    const tilt = (rnd() - 0.5) * 1.1 * Math.min(long, wide), sagged = (rnd() - 0.5) * 0.14;
    let z0 = 0, z1 = 0;
    let end0 = inner[0], end1 = inner[0];
    // Crosswise cracks run straight from one radial crack to the next.
    const top = (u: number): Point => {
      const s = sagged * (u < 0.4 ? u / 0.4 : (1 - u) / 0.6);
      return { x: mix(end0.x, end1.x, u) + (end1.y - end0.y) * s, y: mix(end0.y, end1.y, u) - (end1.x - end0.x) * s, v: 0 };
    };
    // A straight crack cuts the corner of a wide sector: move it out until it clears the one before.
    for (let i = 0, more = long; i < 6; i++, more *= 1.35) {
      z0 = Math.max(r0, r1) + more + tilt / 2;
      z1 = z0 - tilt;
      end0 = polar(left(z0), z0, 0);
      end1 = polar(right(z1), z1, 0);
      if (inner.every((_, k) => rOf(top(k / (inner.length - 1))) > rOf(inner[k]) + long * 0.3)) break;
    }
    const across = Math.hypot(end0.x - end1.x, end0.y - end1.y);
    const fork = across > want * 1.1;
    const cut = fork ? 0.32 + rnd() * 0.36 : -1;
    const spots = Math.max(2, Math.ceil(across / STEP));
    const us = Array.from({ length: spots + 1 }, (_, i) => i / spots);
    if (fork) us.push(cut);
    us.sort((a, b) => a - b);
    const delay = 0.05 + rnd() * 0.1;
    const outer = us.map((u) => { const q = top(u); q.v = (rOf(q) / reach) * 0.82 * pace + delay; return q; });
    const along = (side: Side, from: number, to: number) => {
      const list: Point[] = [];
      for (let j = Math.floor(from / STEP) + 1; j * STEP < to; j++) list.push(polar(side(j * STEP), j * STEP, ((j * STEP) / reach) * 0.82));
      return list;
    };
    // Inner edge backwards, out along one crack, across, and back along the other: counter-clockwise.
    const ring = [...inner.slice().reverse(), ...along(left, r0, z0), ...outer, ...along(right, r1, z1).reverse()];
    // One in three is cracked across as well, corner to corner.
    const m = inner.length, count = ring.length;
    if (rnd() < 0.42 && long * wide > want * want * 0.4 && count > 12) {
      const i = Math.floor(m * rnd() * 0.5), j = Math.min(count - 2, Math.floor(count * (0.42 + rnd() * 0.2)));
      const a = ring[i], b = ring[j], steps = Math.max(2, Math.round(Math.hypot(a.x - b.x, a.y - b.y) / STEP));
      const sag = (rnd() - 0.5) * 0.07, chord: Point[] = [];
      for (let k = 1; k < steps; k++) {
        const u = k / steps, s = sag * 4 * u * (1 - u);
        chord.push({ x: mix(a.x, b.x, u) - (b.y - a.y) * s, y: mix(a.y, b.y, u) + (b.x - a.x) * s, v: Math.max(a.v, b.v) + 0.06 });
      }
      // Only if the new crack stays inside.
      if (chord.every((p) => shatterHolds(ring, p))) out.push([...ring.slice(i, j + 1), ...chord.slice().reverse()], [...ring.slice(j), ...ring.slice(0, i + 1), ...chord]);
      else out.push(ring);
    } else out.push(ring);
    if (fork) {
      const at = us.indexOf(cut), root = outer[at], start = rOf(root), k = rnd() * 99, l = left, q = right;
      const turn = Math.atan2(root.y - hy, root.x - hx) - l(start), share = (turn - Math.floor(turn / (Math.PI * 2)) * Math.PI * 2) / (q(start) - l(start));
      const middle: Side = (x) => mix(l(x), q(x), clamp(share + 0.2 * shatterNoise(x * 5, k, seed) * smooth(start, start + 0.15, x), Math.min(share, 0.12), Math.max(share, 0.88)));
      cells.push({ left, right: middle, inner: outer.slice(0, at + 1), pace }, { left: middle, right, inner: outer.slice(at), pace: 0.85 + rnd() * 0.45 });
    } else cells.push({ left, right, inner: outer, pace });
  }
  return out;
}

/** Is the point inside the outline? */
function shatterHolds(ring: Point[], p: Point): boolean {
  let odd = false;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    if (a.y > p.y !== b.y > p.y && p.x < a.x + ((p.y - a.y) / (b.y - a.y)) * (b.x - a.x)) odd = !odd;
  });
  return odd;
}

/** Cut a polygon to one side of a line: keep where x·nx + y·ny < d. */
function shatterClip(ring: Point[], nx: number, ny: number, d: number): Point[] {
  const out: Point[] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], p = a.x * nx + a.y * ny - d, q = b.x * nx + b.y * ny - d;
    if (p <= 0) out.push(a);
    if (p * q < 0) { const u = p / (p - q); out.push({ x: mix(a.x, b.x, u), y: mix(a.y, b.y, u), v: mix(a.v, b.v, u) }); }
  });
  return out;
}

/** Ear clipping. Outlines are short, so the simple way is quick enough. */
function shatterEars(x: Float64Array): number[] {
  const n = x.length / 2, left = Array.from({ length: n }, (_, i) => i), out: number[] = [];
  const turn = (a: number, b: number, c: number) => (x[b * 2] - x[a * 2]) * (x[c * 2 + 1] - x[a * 2 + 1]) - (x[b * 2 + 1] - x[a * 2 + 1]) * (x[c * 2] - x[a * 2]);
  let guard = 0;
  let i = 0;
  while (left.length > 3) {
    if (guard >= left.length) {
      // The outline touches itself: give up the sharpest corner and carry on, a hole would show.
      let best = 0, most = -Infinity;
      left.forEach((b, k) => { const t = turn(left[(k + left.length - 1) % left.length], b, left[(k + 1) % left.length]); if (t > most) { most = t; best = k; } });
      const z = left.length;
      out.push(left[(best + z - 1) % z], left[best], left[(best + 1) % z]);
      left.splice(best, 1);
      guard = 0;
      i %= left.length;
      continue;
    }
    const m = left.length, a = left[(i + m - 1) % m], b = left[i % m], c = left[(i + 1) % m];
    let ear = turn(a, b, c) > 1e-10;
    if (ear) for (const p of left) if (p !== a && p !== b && p !== c && turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0) { ear = false; break; }
    if (ear) { out.push(a, b, c); left.splice(i % m, 1); guard = 0; i++; } // step on, so that no fan of needles grows from one corner
    else { i++; guard++; }
    if (i >= left.length) i %= left.length;
  }
  if (left.length === 3) out.push(left[0], left[1], left[2]);
  return out;
}

export function shatterPattern(o: { hit: [number, number]; wide: number; tall: number; chunks: number; seed: number }): ShatterPattern {
  const { seed } = o;
  const halfW = o.wide / 2 + OVER, halfH = o.tall / 2 + OVER;
  const [hx, hy] = o.hit;
  const reach = Math.hypot(Math.abs(hx) + halfW, Math.abs(hy) + halfH);
  const trim = (ring: Point[]) => [[1, 0, halfW], [-1, 0, halfW], [0, 1, halfH], [0, -1, halfH]].reduce((r, [a, b, d]) => (r.length > 2 ? shatterClip(r, a, b, d) : r), ring);
  const areaOf = (r: Point[]) => r.reduce((s, a, i) => { const b = r[(i + 1) % r.length]; return s + a.x * b.y - b.x * a.y; }, 0) / 2;

  // The number asked for is met by trying sizes.
  let size = Math.sqrt(70 / o.chunks) * 1.4;
  let best: Point[][] = [];
  let miss = Infinity;
  for (let i = 0; i < 7; i++) {
    const rings = shatterWeb(hx, hy, halfW, halfH, size, seed).map(trim).filter((r) => r.length > 2 && areaOf(r) > 2e-5);
    const off = Math.abs(Math.log(rings.length / o.chunks));
    if (off < miss) { miss = off; best = rings; }
    if (off < 0.05) break;
    size *= clamp((rings.length / o.chunks) ** 0.55, 0.5, 2);
  }

  /** A few kinks first, then the tooth of the break. The same for both sides of a crack, so they still fit. */
  const bend = (p: Point): Point => {
    const near = smooth(0, 0.3, Math.hypot(p.x - hx, p.y - hy)), edge = Math.min(halfW - Math.abs(p.x), halfH - Math.abs(p.y));
    const k = 0.007 * near * smooth(0, 0.03, edge), j = 0.0036 * (0.35 + 0.65 * near), f = 0.0022;
    return {
      x: p.x + k * shatterNoise(p.x * 3, p.y * 3, seed) + j * shatterNoise(p.x * 26, p.y * 26, seed + 1) + f * shatterNoise(p.x * 80, p.y * 80, seed + 2),
      y: p.y + k * shatterNoise(p.x * 3, p.y * 3, seed + 3) + j * shatterNoise(p.x * 26, p.y * 26, seed + 4) + f * shatterNoise(p.x * 80, p.y * 80, seed + 5),
      v: p.v,
    };
  };
  const chunks = best.map((raw): ShatterChunk => {
    const ring = raw.filter((p, i) => { const q = raw[(i + 1) % raw.length]; return Math.hypot(p.x - q.x, p.y - q.y) > 0.0012; }).map(bend);
    const area = Math.max(areaOf(ring), 1e-6);
    let x = 0, y = 0;
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], c = a.x * b.y - b.x * a.y; x += (a.x + b.x) * c; y += (a.y + b.y) * c; });
    x /= 6 * area;
    y /= 6 * area;
    const n = ring.length, outline = new Float64Array(n * 2), when = new Float64Array(n), normal = new Float64Array(n * 2);
    let xx = 0, yy = 0, xy = 0, radius = 0, round = 0;
    ring.forEach((p, i) => { outline[i * 2] = p.x - x; outline[i * 2 + 1] = p.y - y; when[i] = p.v; radius = Math.max(radius, Math.hypot(p.x - x, p.y - y)); });
    for (let i = 0; i < n; i++) {
      const j = ((i + 1) % n) * 2, h = ((i + n - 1) % n) * 2, k = i * 2;
      const [ax, ay, bx, by] = [outline[k], outline[k + 1], outline[j], outline[j + 1]];
      const c = ax * by - bx * ay;
      xx += c * (ax * ax + ax * bx + bx * bx) / 12;
      yy += c * (ay * ay + ay * by + by * by) / 12;
      xy += c * (ax * by + 2 * ax * ay + 2 * bx * by + bx * ay) / 24;
      round += Math.hypot(bx - ax, by - ay);
      const tx = bx - outline[h], ty = by - outline[h + 1], l = Math.hypot(tx, ty) || 1;
      normal[k] = ty / l;
      normal[k + 1] = -tx / l;
    }
    return {
      outline, when, normal, tris: shatterEars(outline), x, y, area, radius,
      xx: Math.max(xx / area, 1e-7), yy: Math.max(yy / area, 1e-7), xy: xy / area, chip: Math.min(0.0062, (area / round) * 0.35), far: Math.hypot(x - hx, y - hy),
    };
  });

  /* Who touches whom: outlines were sampled at the same places, so neighbours have points in common. */
  const grid = new Map<number, number[]>();
  const slot = (x: number, y: number) => Math.floor(x / STEP + 500) * 1024 + Math.floor(y / STEP + 500);
  chunks.forEach((c, k) => { for (let i = 0; i < c.when.length; i++) { const s = slot(c.x + c.outline[i * 2], c.y + c.outline[i * 2 + 1]); const l = grid.get(s); l ? l.push(k, i) : grid.set(s, [k, i]); } });
  const shared = new Map<number, number[]>();
  chunks.forEach((c, k) => {
    for (let i = 0; i < c.when.length; i++) {
      const x = c.x + c.outline[i * 2], y = c.y + c.outline[i * 2 + 1];
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) {
        const l = grid.get(slot(x + a * STEP, y + b * STEP));
        if (l) for (let q = 0; q < l.length; q += 2) {
          if (l[q] <= k) continue;
          const d = chunks[l[q]], w = l[q + 1];
          if (Math.hypot(d.x + d.outline[w * 2] - x, d.y + d.outline[w * 2 + 1] - y) > STEP * 0.35) continue;
          const id = k * 2048 + l[q], list = shared.get(id);
          list ? list.push(x, y) : shared.set(id, [x, y]);
        }
      }
    }
  });
  const bonds: ShatterBond[] = [];
  shared.forEach((pts, id) => {
    const a = id >> 11, b = id & 2047;
    let far = 0;
    let p: ShatterBond['p'] = [0, 0, 0, 0];
    for (let i = 0; i < pts.length; i += 2) for (let j = i + 2; j < pts.length; j += 2) {
      const d = Math.hypot(pts[i] - pts[j], pts[i + 1] - pts[j + 1]);
      if (d > far) { far = d; p = [pts[i], pts[i + 1], pts[j], pts[j + 1]]; }
    }
    if (far < STEP * 1.2) return;
    let nx = -(p[3] - p[1]) / far, ny = (p[2] - p[0]) / far;
    if (nx * (chunks[b].x - chunks[a].x) + ny * (chunks[b].y - chunks[a].y) < 0) { nx = -nx; ny = -ny; }
    bonds.push({ a, b, p, nx, ny, length: far });
  });
  return { key: '', hit: o.hit, reach, chunks, bonds };
}
