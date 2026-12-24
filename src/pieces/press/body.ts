import { distanceField, rasterize, trace } from '../../core';

/**
 * One glyph cast in foam. Everything here is measured in em, y up, origin at the middle of
 * the ink's underside, and never changes afterwards: the simulation only moves the nodes.
 */
export interface PressBody {
  /** Ink box, and how much of it is ink. */
  width: number;
  height: number;
  area: number;
  /** Ink bottom above the baseline (negative for descenders). */
  rise: number;
  /** Lattice nodes, x y pairs, with their masses. */
  nodes: Float64Array;
  mass: Float64Array;
  /** Lattice cells, four corners counter-clockwise, all of one size, and how firm each one is (0..1). */
  cells: Uint16Array;
  cellWidth: number;
  cellHeight: number;
  firm: Float64Array;
  /** Outline seen from the sides and from above and below, one sample every PRESS_BIN em. Empty = ±1e3. */
  left: Float32Array;
  right: Float32Array;
  top: Float32Array;
  under: Float32Array;
  /** Distance between two skin points. */
  skinStep: number;
  /** The skin: points on the outline, each hung between four nodes, with its neighbours along the outline (ink on the left). */
  skinNode: Uint16Array;
  skinWeight: Float64Array;
  skinBefore: Uint16Array;
  skinAfter: Uint16Array;
  /** One row per skin point: which others it can ever run into, so that a counter can close and an edge can fold. */
  facing: Uint8Array;
  /** Surface: x, y, edge, dome per vertex (heights squared; edge -1 = the far end of the side wall); atlas pixel; up to eight nodes and weights. */
  surface: Float32Array;
  pixel: Float32Array;
  node8: Float32Array;
  weight8: Float32Array;
  index: Uint32Array;
  /** How many of those belong to the front; the side wall comes after them. */
  face: number;
  /** Two maps on top of each other: the rolled edge, then the dome. Each is height squared, its gradient x and y, distance to the edge. */
  tile: Float32Array;
  tileWidth: number;
  tileHeight: number;
}

export const PRESS_BIN = 0.02;
/** Radius of the rolled edge, em. */
export const PRESS_ROLL = 0.034;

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

/** `px`: pixels per em of the height maps. `cell`: lattice spacing in em. `skin`: spacing of the contact points in em. `fine`: surface grid step in pixels. */
export function pressBody(ch: string, font: string, px: number, cell: number, skin: number, fine: number): PressBody | null {
  const pad = 9;
  const r = rasterize(ch, font, px, pad);
  const w = r.width;
  const h = r.height;
  // A blade never cuts a perfectly sharp corner.
  let sd = soften(distanceField(r), w, h, 4);
  // Thin typefaces are fattened, or they would buckle like string; heavy ones are left alone.
  const depths = sd.filter((v) => v < 0).sort();
  const heavy = depths.length ? -depths[(depths.length * 0.12) | 0] / px : 0;
  const grow = Math.min(0.03, 0.055 - heavy);
  if (grow > 0) sd = soften(plump(sd, w, h, grow * px, 0.02 * px), w, h, 3);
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
  const boxOf = (x: number, y: number) => Math.min(ny - 1, ((base - y - 0.5) / px / sy) | 0) * nx + Math.min(nx - 1, ((x + 0.5 - x0) / px / sx) | 0);
  // A lattice cell with ink on both sides of a counter becomes two cells, one for each side: an opening has to be open.
  interface Copy { i: number; j: number; ink: number; x: number; y: number; live: number }
  const copies: Copy[] = [];
  const label = new Int32Array(w * h).fill(-1);
  const flow = (from: number, to: number, own: boolean) => {
    const queue = [from];
    const home = boxOf(from % w, (from / w) | 0);
    label[from] = to;
    for (let q = 0; q < queue.length; q++) {
      const k = queue[q], x = k % w, y = (k / w) | 0;
      if (own) { const c = copies[to]; c.ink++; c.x += (x + 0.5 - cx) / px; c.y += (base - y - 0.5) / px; }
      for (const e of [k - 1, k + 1, k - w, k + w]) if (label[e] < 0 && sd[e] < 0 && (!own || boxOf(e % w, (e / w) | 0) === home)) { label[e] = to; queue.push(e); }
    }
    return queue.length;
  };
  let area = 0;
  let pieces = 0;
  for (let k = 0; k < sd.length; k++) if (sd[k] < 0 && label[k] < 0) { const n = flow(k, 1, false); area += n; if (n > 12) pieces++; }
  label.fill(-1);
  const full = sx * sy * px * px;
  if (pieces === 1) {
    for (let k = 0; k < sd.length; k++) {
      if (sd[k] >= 0 || label[k] >= 0) continue;
      const c = boxOf(k % w, (k / w) | 0);
      copies.push({ i: c % nx, j: (c / nx) | 0, ink: 0, x: 0, y: 0, live: 1 });
      flow(k, copies.length - 1, true);
    }
    for (const c of copies) { c.x /= c.ink; c.y /= c.ink; c.ink = Math.min(1, c.ink / full); }
  } else {
    const live = new Float64Array(nx * ny);
    const ink = new Float64Array(nx * ny);
    for (let k = 0; k < sd.length; k++) if (sd[k] < 0) { const c = boxOf(k % w, (k / w) | 0); ink[c]++; live[c] = 1; }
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
    const at = new Int32Array(nx * ny).fill(-1);
    for (let c = 0; c < live.length; c++) {
      if (!live[c]) continue;
      at[c] = copies.length;
      const i = c % nx, j = (c / nx) | 0;
      copies.push({ i, j, ink: Math.min(1, ink[c] / full), x: (i + 0.5) * sx - W / 2, y: (j + 0.5) * sy, live: live[c] });
    }
    for (let k = 0; k < sd.length; k++) if (sd[k] < 0) label[k] = at[boxOf(k % w, (k / w) | 0)];
  }
  // Corners become one node wherever ink runs across the edge between two cells.
  const root = Int32Array.from({ length: copies.length * 4 }, (_, i) => i);
  const find = (i: number) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  const join = (a: number, b: number) => { root[find(a)] = find(b); };
  const meet = (a: number, b: number) => {
    const p = copies[a], q = copies[b];
    if (p.i === q.i - 1) { join(a * 4 + 1, b * 4); join(a * 4 + 2, b * 4 + 3); }
    else if (p.i === q.i + 1) { join(a * 4, b * 4 + 1); join(a * 4 + 3, b * 4 + 2); }
    else if (p.j === q.j - 1) { join(a * 4 + 3, b * 4); join(a * 4 + 2, b * 4 + 1); }
    else { join(a * 4, b * 4 + 3); join(a * 4 + 1, b * 4 + 2); }
  };
  if (pieces === 1) {
    for (let k = 0; k < label.length - w; k++) for (const e of [k + 1, k + w]) if (label[k] >= 0 && label[e] >= 0 && label[k] !== label[e]) meet(label[k], label[e]);
  } else copies.forEach((p, a) => copies.forEach((q, b) => { if (a < b && Math.abs(p.i - q.i) + Math.abs(p.j - q.j) === 1) meet(a, b); }));
  const name = new Map<number, number>();
  const nodes: number[] = [];
  const mass: number[] = [];
  const cells: number[] = [];
  const firm: number[] = [];
  copies.forEach((c, k) => {
    for (let e = 0; e < 4; e++) {
      const r = find(k * 4 + e);
      let n = name.get(r);
      if (n === undefined) {
        name.set(r, (n = mass.length));
        nodes.push((c.i + (e === 1 || e === 2 ? 1 : 0)) * sx - W / 2, (c.j + (e > 1 ? 1 : 0)) * sy);
        mass.push(0);
      }
      mass[n] += 0.1 + 0.5 * c.ink;
      cells.push(n);
    }
    // A cell that holds little ink gives way first.
    firm.push(c.live * (0.35 + 0.65 * Math.min(1, c.ink * 1.3)));
  });
  /** The cell that owns the ink nearest to a point. */
  const ownerOf = (x: number, y: number) => {
    const X = Math.round(x * px + cx - 0.5), Y = Math.round(base - y * px - 0.5);
    for (let r = 0; r < 12; r++) {
      let best = 1e9, who = -1;
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r || X + i < 0 || Y + j < 0 || X + i >= w || Y + j >= h) continue;
        const k = label[(Y + j) * w + X + i];
        if (k >= 0 && i * i + j * j < best) { best = i * i + j * j; who = k; }
      }
      if (who >= 0) return who;
    }
    return 0;
  };

  /* ---- silhouettes, for even gaps and for standing on each other ---- */
  const left = new Float32Array(Math.ceil(H / PRESS_BIN)).fill(1e3);
  const right = new Float32Array(left.length).fill(-1e3);
  const under = new Float32Array(Math.ceil(W / PRESS_BIN)).fill(1e3);
  const top = new Float32Array(under.length).fill(-1e3);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (sd[y * w + x] >= 0) continue;
      const X = (x + 0.5 - cx) / px, Y = (base - y - 0.5) / px;
      const j = Math.min(left.length - 1, (Y / PRESS_BIN) | 0), i = Math.min(top.length - 1, ((X + W / 2) / PRESS_BIN) | 0);
      left[j] = Math.min(left[j], X);
      right[j] = Math.max(right[j], X);
      under[i] = Math.min(under[i], Y);
      top[i] = Math.max(top[i], Y);
    }
  }

  /* ---- the skin ---- */
  const cover = new Uint8ClampedArray(w * h);
  for (let i = 0; i < cover.length; i++) cover[i] = 127.5 - sd[i] * 90;
  const loops = trace({ data: cover, width: w, height: h }, 0.12).filter((l) => l.area > 12);
  /** Even steps along a closed outline, in em. */
  const walk = (loop: number[], step: number) => {
    const n = loop.length / 2;
    let long = 0;
    const run = [0];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; long += Math.hypot(loop[j * 2] - loop[i * 2], loop[j * 2 + 1] - loop[i * 2 + 1]) / px; run.push(long); }
    const m = Math.max(6, Math.round(long / step));
    const out: [number, number][] = [];
    for (let k = 0, i = 0; k < m; k++) {
      const at = (k / m) * long;
      while (run[i + 1] < at) i++;
      const p = (at - run[i]) / Math.max(1e-9, run[i + 1] - run[i]), j = (i + 1) % n;
      out.push([(loop[i * 2] + (loop[j * 2] - loop[i * 2]) * p - cx) / px, (base - loop[i * 2 + 1] - (loop[j * 2 + 1] - loop[i * 2 + 1]) * p) / px]);
    }
    return out;
  };
  const skinNode: number[] = [];
  const skinWeight: number[] = [];
  const skinBefore: number[] = [];
  const skinAfter: number[] = [];
  const spots: number[][] = []; // x, y, normal
  for (const { points } of loops) {
    const ring = walk(points, skin);
    const first = spots.length, m = ring.length;
    // Ink on the left of the direction of travel, whichever way the tracer went.
    const [ax, ay] = ring[0], [bx, by] = ring[1];
    const tx = bx - ax, ty = by - ay, tl = Math.hypot(tx, ty) || 1;
    if (dist((ax + bx) / 2 - (ty / tl) * 0.012, (ay + by) / 2 + (tx / tl) * 0.012) > dist((ax + bx) / 2 + (ty / tl) * 0.012, (ay + by) / 2 - (tx / tl) * 0.012)) ring.reverse();
    ring.forEach(([x, y], k) => {
      const [px0, py0] = ring[(k + m - 1) % m], [px1, py1] = ring[(k + 1) % m];
      const l = Math.hypot(px1 - px0, py1 - py0) || 1;
      spots.push([x, y, (py1 - py0) / l, -(px1 - px0) / l]);
      skinBefore.push(first + ((k + m - 1) % m));
      skinAfter.push(first + ((k + 1) % m));
      const o = ownerOf(x - ((py1 - py0) / l) * 0.006, y + ((px1 - px0) / l) * 0.006), c = copies[o];
      const a = (x + W / 2) / sx - c.i, b = y / sy - c.j;
      skinNode.push(cells[o * 4], cells[o * 4 + 1], cells[o * 4 + 2], cells[o * 4 + 3]);
      skinWeight.push((1 - a) * (1 - b), a * (1 - b), a * b, (1 - a) * b);
    });
  }
  const S = spots.length;
  const facing = new Uint8Array(S * S);
  for (let i = 0; i < S; i++) {
    for (let j = i + 1; j < S; j++) {
      const [ax, ay, anx, any] = spots[i], [bx, by, bnx, bny] = spots[j];
      const dx = bx - ax, dy = by - ay;
      const far = Math.hypot(dx, dy);
      // Two sides of one stroke never meet, whatever happens; two ends of one edge do when it folds.
      if (far > skin * 2.5 && dx * anx + dy * any > -0.35 * far && dx * bnx + dy * bny < 0.35 * far) facing[i * S + j] = facing[j * S + i] = 1;
    }
  }

  /* ---- surface: a clipped grid, exact on the outline ---- */
  const u = swellField(sd, w, h);
  const roll = new Float32Array(w * h);
  for (let i = 0; i < roll.length; i++) { const d = Math.min(PRESS_ROLL * px, -sd[i]); roll[i] = 2 * PRESS_ROLL * px * d - (d > 0 ? d * d : 0); }
  const tile = new Float32Array(w * h * 8);
  [roll, u].forEach((f, layer) => {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, o = (i + layer * w * h) * 4;
        const l = Math.max(0, x - 1), q = Math.min(w - 1, x + 1), t = Math.max(0, y - 1), b = Math.min(h - 1, y + 1);
        tile[o] = f[i] / px / px;
        tile[o + 1] = (f[y * w + q] - f[y * w + l]) / (q - l) / px;
        tile[o + 2] = -(f[b * w + x] - f[t * w + x]) / (b - t) / px;
        tile[o + 3] = sd[i] / px;
      }
    }
  });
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
      v = surface.length / 4;
      made.set(key, v);
      const X = x * px + cx, Y = base - y * px;
      surface.push(x, y, edge ? 0 : Math.max(0, sampleField(roll, w, h, X - 0.5, Y - 0.5)) / px / px, edge ? 0 : Math.max(0, sampleField(u, w, h, X - 0.5, Y - 0.5)) / px / px);
      pixel.push(X, Y);
    }
    return v;
  };
  // The edge rolls over steeply at the rim, so the surface gets extra rings there. Every grid cell is cut
  // into bands by distance to the outline; new vertices always sit on grid edges, shared by both sides.
  const rings = [0, -0.002, -0.009, -0.024];
  interface Spot { sd: number; v: number; side: number }
  const spotAt = (key: number, x: number, y: number, sdHere: number, side: number): Spot => ({ sd: sdHere, side, v: vertex(key, x, y, sdHere === 0) });
  const cross = (c: number[][], e: number, value: number[], level: number): Spot => {
    const [i, j] = c[e], [k, l] = c[(e + 1) % 4];
    const p = (level - value[e]) / (value[(e + 1) % 4] - value[e]);
    const key = (Math.min(j, l) * (gx + 1) + Math.min(i, k)) * 16 + (j === l ? 1 : 6) + rings.indexOf(level);
    return spotAt(key, ox + (i + (k - i) * p) * step, oy + (j + (l - j) * p) * step, level, e);
  };
  // The side wall hangs from the very same points as the front, or light would shine through the seam.
  const behind = (v: number) => {
    let q = backs.get(v);
    if (q === undefined) {
      q = surface.length / 4;
      backs.set(v, q);
      surface.push(surface[v * 4], surface[v * 4 + 1], -1, 0);
      pixel.push(pixel[v * 2], pixel[v * 2 + 1]);
    }
    return q;
  };
  const backs = new Map<number, number>();
  const wall: number[] = [];
  const side = (a: Spot, b: Spot) => { const c = behind(a.v), d = behind(b.v); wall.push(a.v, b.v, c, b.v, d, c); };
  const fan = (ring: Spot[]) => { for (let k = 2; k < ring.length; k++) index.push(ring[0].v, ring[k - 1].v, ring[k].v); };
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) {
      const o = j * (gx + 1) + i;
      if (grid[o] >= 0 && grid[o + 1] >= 0 && grid[o + gx + 1] >= 0 && grid[o + gx + 2] >= 0) continue;
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      const value = c.map(([a, b]) => grid[b * (gx + 1) + a]);
      const corner = (e: number) => spotAt((c[e][1] * (gx + 1) + c[e][0]) * 16, ox + c[e][0] * step, oy + c[e][1] * step, value[e], e);
      // Two opposite corners: cut into two separate tips, so thin gaps stay gaps.
      if (value[0] < 0 === value[2] < 0 && value[1] < 0 === value[3] < 0 && value[0] < 0 !== value[1] < 0) {
        for (let e = 0; e < 4; e++) {
          if (value[e] >= 0) continue;
          const a = cross(c, e, value, 0), b = cross(c, (e + 3) % 4, value, 0);
          fan([corner(e), a, b]);
          side(a, b);
        }
        continue;
      }
      let ring: Spot[] = [];
      for (let e = 0; e < 4; e++) {
        if (value[e] < 0) ring.push(corner(e));
        if (value[e] < 0 !== value[(e + 1) % 4] < 0) ring.push(cross(c, e, value, 0));
      }
      // Along the outline with the ink on the left, so that walls facing away can be left out.
      const cuts = ring.filter((q) => q.sd === 0), out = cuts.findIndex((q) => value[q.side] < 0);
      if (cuts.length === 2) side(cuts[out], cuts[1 - out]);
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
  const count = surface.length / 4;
  const node8 = new Float32Array(count * 8);
  const weight8 = new Float32Array(count * 8);
  const reachable = 1.41; // never more than eight nodes
  // Every cell and the ones it shares a corner with. Across a counter there is nothing to share.
  const users: number[][] = mass.map(() => []);
  copies.forEach((_, c) => { for (let e = 0; e < 4; e++) users[cells[c * 4 + e]].push(c); });
  const ring = copies.map((_, c) => [...new Set([c, ...[0, 1, 2, 3].flatMap((e) => users[cells[c * 4 + e]])])]);
  for (let v = 0; v < count; v++) {
    const x = surface[v * 4], y = surface[v * 4 + 1];
    const X = (x + W / 2) / sx, Y = y / sy;
    const own = ownerOf(x, y);
    // Beyond the tip of an opening two nodes lie on the same spot: take the one from this side.
    const pick = new Map<number, [number, number]>();
    for (const c of ring[own]) {
      const far = c === own ? -1 : (copies[c].x - x) ** 2 + (copies[c].y - y) ** 2;
      for (let e = 0; e < 4; e++) {
        const i = copies[c].i + (e === 1 || e === 2 ? 1 : 0), j = copies[c].j + (e > 1 ? 1 : 0);
        const seen = pick.get(j * (nx + 1) + i);
        if (!seen || far < seen[1]) pick.set(j * (nx + 1) + i, [cells[c * 4 + e], far]);
      }
    }
    let n = 0;
    let sum = 0;
    for (const [spot, [k]] of pick) {
      const d = ((X - (spot % (nx + 1))) ** 2 + (Y - ((spot / (nx + 1)) | 0)) ** 2) / (reachable * reachable);
      if (d >= 1 || n > 7) continue;
      const q = (1 - d) ** 3 + 1e-9;
      node8[v * 8 + n] = k;
      weight8[v * 8 + n++] = q;
      sum += q;
    }
    for (let e = 0; e < n; e++) weight8[v * 8 + e] /= sum;
  }

  return {
    width: W, height: H, area: area / px / px, rise: (r.oy - base) / px,
    nodes: Float64Array.from(nodes), mass: Float64Array.from(mass),
    cells: Uint16Array.from(cells), cellWidth: sx, cellHeight: sy, firm: Float64Array.from(firm),
    left, right, top, under,
    skinStep: skin, skinNode: Uint16Array.from(skinNode), skinWeight: Float64Array.from(skinWeight), skinBefore: Uint16Array.from(skinBefore), skinAfter: Uint16Array.from(skinAfter), facing,
    surface: Float32Array.from(surface), pixel: Float32Array.from(pixel), node8, weight8, index: Uint32Array.from([...index, ...wall]), face: index.length,
    tile, tileWidth: w, tileHeight: h * 2,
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

/**
 * How far apart the middles of two neighbours have to be for their outlines to just touch, `a` on the left.
 * Shapes may lean into each other (A after V), but only a little: a word is read by its rhythm.
 */
export function pressNest(a: PressBody, ka: number, b: PressBody, kb: number): number {
  let need = -1e3;
  const slack = 3; // bins above and below that count as the same height
  for (let i = 0; i < a.right.length; i++) {
    const j = Math.round((i * ka) / kb);
    for (let q = Math.max(0, j - slack); q <= Math.min(b.left.length - 1, j + slack); q++) need = Math.max(need, a.right[i] * ka - b.left[q] * kb);
  }
  return Math.max(need, (a.width * ka + b.width * kb) / 2 - 0.14);
}

/** Height at which `b` comes to stand on `a`, `dx` to the right of it. Below zero when it misses. */
export function pressStand(a: PressBody, ka: number, b: PressBody, kb: number, dx: number): number {
  let high = -1e3;
  for (let i = 0; i < b.under.length; i++) {
    const x = (((i + 0.5) * PRESS_BIN - b.width / 2) * kb + dx) / ka;
    const j = Math.floor((x + a.width / 2) / PRESS_BIN);
    if (j >= 0 && j < a.top.length) high = Math.max(high, a.top[j] * ka - b.under[i] * kb);
  }
  return high;
}
