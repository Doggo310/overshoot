import { distanceField, hash, rasterize } from '../../core';

/**
 * One glyph turned into dough. Everything here is measured in em, y up, origin at the middle of
 * the ink's underside, and never changes afterwards: the simulation only moves the nodes.
 */
export interface MochiBody {
  /** Ink box. */
  width: number;
  height: number;
  /** Ink bottom above the baseline (negative for descenders). */
  rise: number;
  /** Ink centre relative to the glyph's own origin. */
  shift: number;
  /** Lattice nodes, x y pairs, with their masses. */
  nodes: Float64Array;
  mass: Float64Array;
  /** Lattice cells, four corners counter-clockwise, all of one size, and how firm each one is (0..1). */
  cells: Uint16Array;
  cellWidth: number;
  cellHeight: number;
  firm: Float64Array;
  /** Outline seen from the sides and from above and below, one sample every MOCHI_BIN em. Empty = ±1e3. */
  left: Float32Array;
  right: Float32Array;
  top: Float32Array;
  under: Float32Array;
  /** Discs that stand for the outer skin when bodies touch: four nodes, four weights, a radius. */
  discNode: Uint16Array;
  discWeight: Float64Array;
  discRadius: Float64Array;
  /** Surface: x, y, swell, per vertex; atlas pixel; up to eight nodes and weights. */
  surface: Float32Array;
  pixel: Float32Array;
  node8: Float32Array;
  weight8: Float32Array;
  index: Uint32Array;
  /** swell, its gradient x and y, distance to the edge. `tileWidth` by `tileHeight` pixels. */
  tile: Float32Array;
  tileWidth: number;
  tileHeight: number;
}

export const MOCHI_BIN = 0.02;

/** Solve ∇²u = -2 inside the ink, u = 0 on its outline. √u is then a round, crease-free puff. */
function swellField(sd: Float32Array, w: number, h: number): Float32Array {
  const u = new Float32Array(w * h);
  const inside = new Int32Array(w * h);
  let n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (sd[y * w + x] < 0) inside[n++] = y * w + x;
  const step = [1, -1, w, -w];
  const diag = new Float32Array(n);
  let deep = 0;
  for (let k = 0; k < n; k++) {
    const i = inside[k];
    let d = 4;
    // The outline runs between pixels. Where a neighbour is outside, extrapolate to the exact crossing.
    for (const s of step) if (sd[i + s] >= 0) { const p = Math.max(0.12, sd[i] / (sd[i] - sd[i + s])); d += (1 - p) / p; }
    diag[k] = 1 / d;
    deep = Math.max(deep, -sd[i]);
    u[i] = sd[i] * sd[i];
  }
  const omega = 2 / (1 + Math.PI / Math.max(8, deep * 2.6));
  const rounds = Math.min(160, 14 + deep * 2);
  for (let r = 0; r < rounds; r++) {
    for (let k = 0; k < n; k++) {
      const i = inside[k];
      u[i] += omega * ((u[i + 1] + u[i - 1] + u[i + w] + u[i - w] + 2) * diag[k] - u[i]); // u is still 0 outside
    }
  }
  // Carry the slope two pixels past the outline, so filtering never sees a cliff.
  for (let ring = 0; ring < 3; ring++) {
    const add: [number, number][] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (sd[i] < 0 || sd[i] > 4 || u[i] !== 0) continue;
        let sum = 0;
        let count = 0;
        for (const s of step) {
          const j = i + s;
          if (u[j] === 0 || (sd[j] >= 0 && ring === 0)) continue;
          const steep = Math.min(Math.abs(u[j]) / Math.max(0.35, Math.abs(sd[j])), deep * 1.6);
          sum += -steep * sd[i];
          count++;
        }
        if (count) add.push([i, sum / count]);
      }
    }
    for (const [i, v] of add) u[i] = v;
  }
  return u;
}

function sampleField(f: Float32Array, w: number, h: number, x: number, y: number): number {
  const fx = Math.min(w - 1.001, Math.max(0, x));
  const fy = Math.min(h - 1.001, Math.max(0, y));
  const ix = fx | 0, iy = fy | 0, a = fx - ix, b = fy - iy, i = iy * w + ix;
  return (f[i] * (1 - a) + f[i + 1] * a) * (1 - b) + (f[i + w] * (1 - a) + f[i + w + 1] * a) * b;
}

/** Repeated 3x3 binomial blur. */
function soften(sd: Float32Array, w: number, h: number, passes: number): Float32Array {
  let from: Float32Array = sd;
  let to: Float32Array = new Float32Array(sd);
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 1; y < h - 1; y++) {
      for (let i = y * w + 1; i < y * w + w - 1; i++) {
        to[i] = (4 * from[i] + 2 * (from[i - 1] + from[i + 1] + from[i - w] + from[i + w]) + from[i - w - 1] + from[i - w + 1] + from[i + w - 1] + from[i + w + 1]) / 16;
      }
    }
    [from, to] = [to, from === sd ? new Float32Array(from) : from];
  }
  return from;
}

/** Fatten strokes by `grow` pixels, and keep every gap about `2 * keep` wide: narrower ones are opened a little. */
function plump(sd: Float32Array, w: number, h: number, grow: number, keep: number): Float32Array {
  // Middle lines of narrow gaps: outside, close to ink, and the distance stops rising there.
  const ridge = new Uint8ClampedArray(w * h);
  let any = false;
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      if (sd[i] <= -0.35 || sd[i] > grow + keep + 1) continue;
      const gx = (sd[i + 2] - sd[i - 2]) / 4, gy = (sd[i + w * 2] - sd[i - w * 2]) / 4;
      if (gx * gx + gy * gy < 0.17) { ridge[i] = 255; any = true; }
    }
  }
  const away = any ? distanceField({ data: ridge, width: w, height: h }) : null;
  const out = new Float32Array(sd.length);
  for (let i = 0; i < out.length; i++) {
    const a = sd[i] - grow;
    const b = away ? Math.min(keep - away[i] + 0.3, sd[i] + keep) : -1e9;
    // Smooth maximum, or the fattened outline would crease where the two meet.
    const k = keep, m = Math.max(0, 1 - Math.abs(a - b) / k);
    out[i] = Math.max(a, b) + m * m * k * 0.25;
  }
  return out;
}

/** `px`: pixels per em of the height field. `cell`: lattice spacing in em. `fine`: surface grid step in pixels. */
export function mochiBody(ch: string, font: string, px: number, cell: number, fine: number): MochiBody | null {
  const pad = 13;
  const r = rasterize(ch, font, px, pad);
  const w = r.width;
  const h = r.height;
  // Dough has no sharp corners, whatever the typeface says.
  let sd = soften(distanceField(r), w, h, 2);
  // Thin typefaces are fattened, heavy ones hardly at all.
  const depths = sd.filter((v) => v < 0).sort();
  const heavy = depths.length ? -depths[(depths.length * 0.12) | 0] / px : 0;
  sd = plump(sd, w, h, Math.min(0.032, Math.max(0.004, 0.078 - heavy)) * px, 0.026 * px);
  sd = soften(sd, w, h, 3);
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (sd[y * w + x] < 0) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < x0) return null;
  // Pixel centre (x, y) sits at em position ((x + .5 - cx) / px, (base - y - .5) / px).
  const cx = (x0 + x1 + 1) / 2;
  const base = y1 + 1;
  const W = (x1 - x0 + 1) / px;
  const H = (y1 - y0 + 1) / px;
  const dist = (x: number, y: number) => sampleField(sd, w, h, x * px + cx - 0.5, base - y * px - 0.5) / px;

  /* ---- lattice ---- */
  const nx = Math.max(1, Math.round(W / cell));
  const ny = Math.max(1, Math.round(H / cell));
  const sx = W / nx;
  const sy = H / ny;
  const ink = new Float64Array(nx * ny);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (sd[y * w + x] >= 0) continue;
      const i = Math.min(nx - 1, (((x + 0.5 - x0) / px / sx) | 0));
      const j = Math.min(ny - 1, (((base - y - 0.5) / px / sy) | 0));
      ink[j * nx + i]++;
    }
  }
  const full = sx * sy * px * px;
  for (let i = 0; i < ink.length; i++) ink[i] = Math.min(1, ink[i] / full);
  const live = Float64Array.from(ink, (v) => (v > 0 ? 1 : 0));
  // 心, 三, i: parts that do not touch are joined by cells you never see, or they would drift apart.
  for (;;) {
    const group = new Int32Array(live.length).fill(-1);
    const from = new Int32Array(live.length).fill(-1);
    const first = live.findIndex((v) => v > 0);
    let queue = [first];
    group[first] = 0;
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      for (const d of around(c, nx, ny)) if (group[d] < 0 && live[d]) { group[d] = 0; queue.push(d); }
    }
    if (live.every((v, i) => !v || group[i] === 0)) break;
    let hit = -1;
    for (let q = 0; q < queue.length && hit < 0; q++) {
      for (const d of around(queue[q], nx, ny)) {
        if (group[d] >= 0) continue;
        group[d] = 1;
        from[d] = queue[q];
        if (live[d]) { hit = d; break; }
        queue.push(d);
      }
    }
    for (let c = from[hit]; c >= 0 && !live[c]; c = from[c]) live[c] = 0.4;
  }
  const id = new Int32Array((nx + 1) * (ny + 1)).fill(-1);
  const nodes: number[] = [];
  const mass: number[] = [];
  const cells: number[] = [];
  const firm: number[] = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = live[j * nx + i];
      if (!k) continue;
      const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => {
        const s = b * (nx + 1) + a;
        if (id[s] < 0) { id[s] = mass.length; nodes.push(a * sx - W / 2, b * sy); mass.push(0); }
        mass[id[s]] += 0.12 + 0.5 * ink[j * nx + i];
        return id[s];
      });
      cells.push(...q);
      firm.push(k * (0.55 + 0.45 * Math.min(1, ink[j * nx + i] * 1.6)));
    }
  }

  /* ---- silhouettes, for even gaps and for standing on each other ---- */
  const left = new Float32Array(Math.ceil(H / MOCHI_BIN)).fill(1e3);
  const right = new Float32Array(left.length).fill(-1e3);
  const under = new Float32Array(Math.ceil(W / MOCHI_BIN)).fill(1e3);
  const top = new Float32Array(under.length).fill(-1e3);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (sd[y * w + x] >= 0) continue;
      const X = (x + 0.5 - cx) / px, Y = (base - y - 0.5) / px;
      const j = Math.min(left.length - 1, (Y / MOCHI_BIN) | 0), i = Math.min(top.length - 1, ((X + W / 2) / MOCHI_BIN) | 0);
      left[j] = Math.min(left[j], X);
      right[j] = Math.max(right[j], X);
      under[i] = Math.min(under[i], Y);
      top[i] = Math.max(top[i], Y);
    }
  }

  /* ---- skin discs: big ones first, then whatever they leave uncovered ---- */
  const seen = new Uint8Array(w * h);
  const open = 0.03 * px;
  const flood = [0];
  seen[0] = 1;
  while (flood.length) {
    const i = flood.pop()!;
    const x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j] && sd[j] > open) { seen[j] = 1; flood.push(j); }
  }
  const spots: [number, number, number][] = [];
  for (let y = y0; y <= y1; y += 3) for (let x = x0; x <= x1; x += 3) { const d = -sd[y * w + x] / px; if (d > 0.012) spots.push([Math.min(0.16, d), (x + 0.5 - cx) / px, (base - y - 0.5) / px]); }
  spots.sort((a, b) => Math.round(b[0] * 200) - Math.round(a[0] * 200));
  const taken: [number, number, number][] = [];
  for (const [d, x, y] of spots) {
    let ok = true;
    for (const [e, X, Y] of taken) { const g = 0.62 * Math.max(0.05, Math.min(d, e) * 0.5 + e * 0.5); if ((X - x) ** 2 + (Y - y) ** 2 < g * g) { ok = false; break; } }
    if (ok) taken.push([d, x, y]);
  }
  const reach = (d: number, x: number, y: number) => {
    for (let a = 0; a < 20; a++) {
      const X = Math.round((x + Math.cos((a * Math.PI) / 10) * (d + 0.045)) * px + cx - 0.5);
      const Y = Math.round(base - (y + Math.sin((a * Math.PI) / 10) * (d + 0.045)) * px - 0.5);
      if (X < 0 || Y < 0 || X >= w || Y >= h || seen[Y * w + X]) return true;
    }
    return false;
  };
  const discs = taken.filter(([d, x, y]) => reach(d, x, y));
  const discNode: number[] = [];
  const discWeight: number[] = [];
  const discRadius: number[] = [];
  for (const [d, x, y] of discs) {
    const i = Math.min(nx - 1, Math.max(0, ((x + W / 2) / sx) | 0));
    const j = Math.min(ny - 1, Math.max(0, (y / sy) | 0));
    const a = (x + W / 2) / sx - i;
    const b = y / sy - j;
    discNode.push(id[j * (nx + 1) + i], id[j * (nx + 1) + i + 1], id[(j + 1) * (nx + 1) + i + 1], id[(j + 1) * (nx + 1) + i]);
    discWeight.push((1 - a) * (1 - b), a * (1 - b), a * b, (1 - a) * b);
    discRadius.push(d);
  }

  /* ---- surface: a clipped grid, exact on the outline ---- */
  const u = swellField(sd, w, h);
  const tile = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const l = Math.max(0, x - 1), q = Math.min(w - 1, x + 1), t = Math.max(0, y - 1), b = Math.min(h - 1, y + 1);
      tile[i * 4] = u[i] / px / px;
      tile[i * 4 + 1] = (u[y * w + q] - u[y * w + l]) / (q - l) / px;
      tile[i * 4 + 2] = -(u[b * w + x] - u[t * w + x]) / (b - t) / px;
      tile[i * 4 + 3] = sd[i] / px;
    }
  }
  const surface: number[] = [];
  const pixel: number[] = [];
  const index: number[] = [];
  const made = new Map<number, number>();
  const step = fine / px;
  const gx = Math.ceil(W / step) + 2;
  const gy = Math.ceil(H / step) + 2;
  const ox = (-gx / 2) * step;
  const oy = -step * 0.5;
  const grid = new Float32Array((gx + 1) * (gy + 1));
  for (let j = 0; j <= gy; j++) for (let i = 0; i <= gx; i++) grid[j * (gx + 1) + i] = dist(ox + i * step, oy + j * step);
  const vertex = (key: number, x: number, y: number, edge: boolean) => {
    let v = made.get(key);
    if (v === undefined) {
      v = surface.length / 3;
      made.set(key, v);
      const X = x * px + cx, Y = base - y * px;
      surface.push(x, y, edge ? 0 : Math.max(0, sampleField(u, w, h, X - 0.5, Y - 0.5)) / px / px);
      pixel.push(X, Y);
    }
    return v;
  };
  // The puff rises steeply at the rim, so the surface gets two extra rings there. Every grid cell is cut
  // into bands by distance to the outline; new vertices always sit on grid edges, shared by both sides.
  const rings = [0, -0.0022, -0.0085];
  interface Spot { sd: number; v: number; side: number }
  const spotAt = (key: number, x: number, y: number, sdHere: number, side: number): Spot => ({ sd: sdHere, side, v: vertex(key, x, y, sdHere === 0) });
  const cross = (c: number[][], e: number, value: number[], level: number): Spot => {
    const [i, j] = c[e], [k, l] = c[(e + 1) % 4];
    const p = (level - value[e]) / (value[(e + 1) % 4] - value[e]);
    const key = (Math.min(j, l) * (gx + 1) + Math.min(i, k)) * 8 + (j === l ? 1 : 4) + rings.indexOf(level);
    return spotAt(key, ox + (i + (k - i) * p) * step, oy + (j + (l - j) * p) * step, level, e);
  };
  const fan = (ring: Spot[]) => { for (let k = 2; k < ring.length; k++) index.push(ring[0].v, ring[k - 1].v, ring[k].v); };
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) {
      const o = j * (gx + 1) + i;
      if (grid[o] >= 0 && grid[o + 1] >= 0 && grid[o + gx + 1] >= 0 && grid[o + gx + 2] >= 0) continue;
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      const value = c.map(([a, b]) => grid[b * (gx + 1) + a]);
      const corner = (e: number) => spotAt((c[e][1] * (gx + 1) + c[e][0]) * 8, ox + c[e][0] * step, oy + c[e][1] * step, value[e], e);
      // Two opposite corners: cut into two separate tips, so thin gaps stay gaps.
      if (value[0] < 0 === value[2] < 0 && value[1] < 0 === value[3] < 0 && value[0] < 0 !== value[1] < 0) {
        for (let e = 0; e < 4; e++) if (value[e] < 0) fan([corner(e), cross(c, e, value, 0), cross(c, (e + 3) % 4, value, 0)]);
        continue;
      }
      let ring: Spot[] = [];
      for (let e = 0; e < 4; e++) {
        if (value[e] < 0) ring.push(corner(e));
        if (value[e] < 0 !== value[(e + 1) % 4] < 0) ring.push(cross(c, e, value, 0));
      }
      for (let q = 1; q < rings.length && ring.length > 2; q++) {
        const level = rings[q];
        const outer: Spot[] = [];
        const inner: Spot[] = [];
        for (let k = 0; k < ring.length; k++) {
          const a = ring[k], b = ring[(k + 1) % ring.length];
          if (a.sd >= level) outer.push(a);
          if (a.sd <= level) inner.push(a);
          if ((a.sd - level) * (b.sd - level) < 0) { const x = cross(c, a.side, value, level); outer.push(x); inner.push(x); }
        }
        fan(outer);
        ring = inner;
      }
      fan(ring);
    }
  }

  /* ---- skinning: smooth weights, so shading never shows the lattice ---- */
  const count = surface.length / 3;
  const node8 = new Float32Array(count * 8);
  const weight8 = new Float32Array(count * 8);
  const reachable = 1.41; // never more than eight nodes
  for (let v = 0; v < count; v++) {
    const X = (surface[v * 3] + W / 2) / sx;
    const Y = surface[v * 3 + 1] / sy;
    let n = 0;
    let sum = 0;
    for (let j = Math.max(0, Math.ceil(Y - reachable)); j <= Math.min(ny, Y + reachable) && n < 8; j++) {
      for (let i = Math.max(0, Math.ceil(X - reachable)); i <= Math.min(nx, X + reachable) && n < 8; i++) {
        const k = id[j * (nx + 1) + i];
        const d = ((X - i) ** 2 + (Y - j) ** 2) / (reachable * reachable);
        if (k < 0 || d >= 1) continue;
        const q = (1 - d) ** 3 + 1e-9;
        node8[v * 8 + n] = k;
        weight8[v * 8 + n++] = q;
        sum += q;
      }
    }
    for (let e = 0; e < n; e++) weight8[v * 8 + e] /= sum;
  }

  return {
    width: W, height: H, rise: (r.oy - base) / px, shift: (cx - r.ox) / px,
    nodes: Float64Array.from(nodes), mass: Float64Array.from(mass),
    cells: Uint16Array.from(cells), cellWidth: sx, cellHeight: sy, firm: Float64Array.from(firm),
    left, right, top, under,
    discNode: Uint16Array.from(discNode), discWeight: Float64Array.from(discWeight), discRadius: Float64Array.from(discRadius),
    surface: Float32Array.from(surface), pixel: Float32Array.from(pixel), node8, weight8, index: Uint32Array.from(index),
    tile, tileWidth: w, tileHeight: h,
  };
}

function around(c: number, nx: number, ny: number): number[] {
  const x = c % nx;
  const y = (c / nx) | 0;
  const out: number[] = [];
  if (x > 0) out.push(c - 1);
  if (x < nx - 1) out.push(c + 1);
  if (y > 0) out.push(c - nx);
  if (y < ny - 1) out.push(c + nx);
  return out;
}

/** Order in which letters fall: shuffled, but the heaviest always comes last. */
export function mochiOrder(weight: readonly number[], row: readonly number[], seed: number): number[] {
  const who = weight.map((_, i) => i);
  // Lower rows first, or there would be nothing to land on.
  who.sort((a, b) => row[b] - row[a] || hash(a, seed, 3) - hash(b, seed, 3));
  const top = who.filter((i) => row[i] === 0);
  const heavy = top.reduce((a, b) => (weight[b] > weight[a] ? b : a), top[0]);
  const order = who.filter((i) => i !== heavy);
  if (heavy !== undefined) order.push(heavy);
  const rank = new Array<number>(who.length);
  order.forEach((i, k) => { rank[i] = k; });
  return rank;
}

/**
 * How far apart the middles of two neighbours have to be for their outlines to just touch, `a` on the left.
 * Shapes may lean into each other (A after V), but only a little: a word is read by its rhythm.
 */
export function mochiNest(a: MochiBody, ka: number, b: MochiBody, kb: number): number {
  let need = -1e3;
  const slack = 3; // bins above and below that count as the same height
  for (let i = 0; i < a.right.length; i++) {
    const j = Math.round((i * ka) / kb);
    for (let q = Math.max(0, j - slack); q <= Math.min(b.left.length - 1, j + slack); q++) need = Math.max(need, a.right[i] * ka - b.left[q] * kb);
  }
  return Math.max(need, (a.width * ka + b.width * kb) / 2 - 0.14);
}

/** Height at which `b` comes to stand on `a`, `dx` to the right of it. Below zero when it misses. */
export function mochiStand(a: MochiBody, ka: number, b: MochiBody, kb: number, dx: number): number {
  let high = -1e3;
  for (let i = 0; i < b.under.length; i++) {
    const x = (((i + 0.5) * MOCHI_BIN - b.width / 2) * kb + dx) / ka;
    const j = Math.floor((x + a.width / 2) / MOCHI_BIN);
    if (j >= 0 && j < a.top.length) high = Math.max(high, a.top[j] * ka - b.under[i] * kb);
  }
  return high;
}
