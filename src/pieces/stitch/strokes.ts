import { clamp, distanceField } from '../../core';

/**
 * From a glyph bitmap to the strokes a digitiser would see in it.
 * Skeleton → graph → straight-through pairs at every crossing → split at sharp corners.
 * Works on any font, because it only looks at the shape.
 */
export interface StitchStroke {
  /** Centre line, evenly spaced: [x0, y0, x1, y1, …], whole numbers are pixel centres. */
  mid: number[];
  /** Unit normals along it. */
  nor: number[];
  /** Distance to the edge on either side of the centre line. */
  left: number[];
  right: number[];
  closed: boolean;
}
interface StitchArm { a: number; b: number; pts: number[] }
interface StitchNode { x: number; y: number; r: number; arms: StitchArm[] }
type StitchEnd = { kind: 'tip' | 'butt' | 'cut'; node: number };

const STEP = 1; // spacing of centre-line samples, bitmap pixels

export function findStrokes(data: Uint8ClampedArray, w: number, h: number): { strokes: StitchStroke[]; sd: Float32Array } {
  const sd = distanceField({ data, width: w, height: h });
  const depth = (x: number, y: number) => {
    const i = clamp(Math.floor(x), 0, w - 2), j = clamp(Math.floor(y), 0, h - 2);
    const u = clamp(x - i), v = clamp(y - j);
    const k = j * w + i;
    return -((sd[k] * (1 - u) + sd[k + 1] * u) * (1 - v) + (sd[k + w] * (1 - u) + sd[k + w + 1] * u) * v);
  };
  const thin = thinShape(data, w, h);
  const { nodes, arms, loops, dots } = readGraph(thin, w, h, depth);
  tidyGraph(nodes, arms);

  const strokes: StitchStroke[] = [];
  const add = (pts: number[], from: StitchEnd, to: StitchEnd) => {
    for (const piece of splitCorners(pts, from, to, depth)) {
      const s = shapeStroke(piece.pts, piece.from, piece.to, nodes, depth);
      if (s) strokes.push(s);
    }
  };
  for (const c of chains(nodes, arms)) add(c.pts, c.from, c.to);
  for (const pts of loops) {
    const s = shapeLoop(pts, depth);
    if (s) strokes.push(s);
  }
  // A lone dot has no direction of its own: give it a short slanted one.
  for (const [x, y] of dots) {
    const r = Math.max(1, depth(x, y));
    strokes.push(...[shapeStroke([x - r * 0.3, y - r * 0.4, x + r * 0.3, y + r * 0.4], { kind: 'tip', node: -1 }, { kind: 'tip', node: -1 }, nodes, depth)].filter((s) => s !== null));
  }
  return { strokes, sd };
}

/** Zhang–Suen thinning, then the redundant corner pixels are dropped so every line is one pixel wide. */
function thinShape(data: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) m[y * w + x] = data[y * w + x] > 127 ? 1 : 0;
  let live: number[] = [];
  for (let i = 0; i < m.length; i++) if (m[i]) live.push(i);
  const drop: number[] = [];
  for (let changed = true; changed;) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      drop.length = 0;
      for (const i of live) {
        const n = m[i - w], ne = m[i - w + 1], e = m[i + 1], se = m[i + w + 1], s = m[i + w], sw = m[i + w - 1], we = m[i - 1], nw = m[i - w - 1];
        const count = n + ne + e + se + s + sw + we + nw;
        if (count < 2 || count > 6) continue;
        const turns = +(!n && ne) + +(!ne && e) + +(!e && se) + +(!se && s) + +(!s && sw) + +(!sw && we) + +(!we && nw) + +(!nw && n);
        if (turns !== 1) continue;
        if (pass ? n * e * we || n * s * we : n * e * s || e * s * we) continue;
        drop.push(i);
      }
      if (drop.length) { changed = true; for (const i of drop) m[i] = 0; live = live.filter((i) => m[i]); }
    }
  }
  for (const i of live) {
    const n = m[i - w], e = m[i + 1], s = m[i + w], we = m[i - 1];
    if ((n && e && !s && !we && !m[i + w - 1]) || (e && s && !n && !we && !m[i - w - 1]) || (s && we && !n && !e && !m[i - w + 1]) || (we && n && !s && !e && !m[i + w + 1])) m[i] = 0;
  }
  return m;
}

function readGraph(m: Uint8Array, w: number, h: number, depth: (x: number, y: number) => number) {
  const ring = [-w, 1, w, -1, -w + 1, w + 1, w - 1, -w - 1]; // straight neighbours first
  const degree = (i: number) => { let d = 0; for (const o of ring) d += m[i + o]; return d; };
  const owner = new Int32Array(w * h).fill(-1);
  const nodes: StitchNode[] = [];
  const dots: [number, number][] = [];
  const cells: number[][] = [];
  for (let i = w; i < w * (h - 1); i++) {
    if (!m[i] || owner[i] >= 0) continue;
    const d = degree(i);
    if (d === 0) dots.push([i % w, (i / w) | 0]);
    if (d === 2 || d === 0) continue;
    const mine = [i];
    owner[i] = nodes.length;
    if (d > 2) for (let k = 0; k < mine.length; k++) for (const o of ring) { const j = mine[k] + o; if (m[j] && owner[j] < 0 && degree(j) > 2) { owner[j] = nodes.length; mine.push(j); } }
    let x = 0, y = 0;
    for (const j of mine) { x += j % w; y += (j / w) | 0; }
    x = x / mine.length; y = y / mine.length;
    nodes.push({ x, y, r: Math.max(1, depth(x, y)), arms: [] });
    cells.push(mine);
  }
  const seen = new Uint8Array(w * h);
  const arms: StitchArm[] = [];
  const walk = (from: number, start: number, home: number) => {
    const pts: number[] = [];
    let prev = from, at = start, end = -1;
    for (;;) {
      seen[at] = 1;
      pts.push(at % w, (at / w) | 0);
      let go = -1;
      for (const o of ring) {
        const j = at + o;
        if (!m[j] || j === prev) continue;
        if (owner[j] >= 0) { if (owner[j] !== home || pts.length > 6) { end = owner[j]; break; } }
        else if (!seen[j] && go < 0) go = j;
      }
      if (end >= 0 || go < 0) break;
      prev = at;
      at = go;
    }
    return { pts, end };
  };
  cells.forEach((mine, id) => {
    for (const c of mine) for (const o of ring) {
      const j = c + o;
      if (!m[j] || owner[j] >= 0 || seen[j]) continue;
      const { pts, end } = walk(c, j, id);
      if (end < 0) continue;
      const arm = { a: id, b: end, pts: [nodes[id].x, nodes[id].y, ...pts, nodes[end].x, nodes[end].y] };
      arms.push(arm);
      nodes[id].arms.push(arm);
      nodes[end].arms.push(arm);
    }
  });
  const loops: number[][] = [];
  for (let i = w; i < w * (h - 1); i++) {
    if (!m[i] || seen[i] || owner[i] >= 0 || degree(i) !== 2) continue;
    const { pts } = walk(-1, i, -1);
    if (pts.length > 12) loops.push(pts);
  }
  return { nodes, arms, loops, dots };
}

const armLength = (p: number[]) => { let s = 0; for (let i = 2; i < p.length; i += 2) s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return s; };
const backwards = (p: number[]) => { const o: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; };

/** Remove the little forks thinning leaves at stroke ends, and pull split crossings back into one point. */
function tidyGraph(nodes: StitchNode[], arms: StitchArm[]) {
  const detach = (arm: StitchArm) => {
    arms.splice(arms.indexOf(arm), 1);
    for (const n of [arm.a, arm.b]) nodes[n].arms = nodes[n].arms.filter((q) => q !== arm);
  };
  const joinTwo = (id: number) => {
    const n = nodes[id];
    if (n.arms.length !== 2 || n.arms[0] === n.arms[1]) return;
    const [p, q] = n.arms;
    const head = p.b === id ? p.pts : backwards(p.pts);
    const tail = q.a === id ? q.pts : backwards(q.pts);
    const arm = { a: p.b === id ? p.a : p.b, b: q.a === id ? q.b : q.a, pts: [...head, ...tail.slice(2)] };
    detach(p);
    detach(q);
    arms.push(arm);
    nodes[arm.a].arms.push(arm);
    nodes[arm.b].arms.push(arm);
  };
  for (let round = 0; round < 3; round++) {
    const spurs = arms.filter((s) => {
      const tip = nodes[s.a].arms.length === 1 ? s.a : nodes[s.b].arms.length === 1 ? s.b : -1;
      if (tip < 0) return false;
      const root = nodes[tip === s.a ? s.b : s.a];
      return root.arms.length > 1 && armLength(s.pts) < root.r * 1.12 + 1;
    });
    spurs.forEach(detach);
    nodes.forEach((_, i) => joinTwo(i));
    for (const s of arms.slice()) {
      const a = nodes[s.a], b = nodes[s.b];
      if (s.a === s.b || a.arms.length < 3 || b.arms.length < 3 || armLength(s.pts) > Math.max(a.r, b.r) * 1.15) continue;
      detach(s);
      a.x = (a.x + b.x) / 2;
      a.y = (a.y + b.y) / 2;
      a.r = Math.max(a.r, b.r);
      for (const q of b.arms.slice()) { if (q.a === s.b) q.a = s.a; if (q.b === s.b) q.b = s.a; a.arms.push(q); }
      b.arms = [];
      for (const q of a.arms) {
        if (q.a === s.a) { q.pts[0] = a.x; q.pts[1] = a.y; }
        if (q.b === s.a) { q.pts[q.pts.length - 2] = a.x; q.pts[q.pts.length - 1] = a.y; }
      }
    }
    if (!spurs.length) break;
  }
}

/** Follow each stroke straight through the crossings it passes. */
function chains(nodes: StitchNode[], arms: StitchArm[]) {
  // Which arm continues which, at which node.
  const through = new Map<StitchArm, { a?: StitchArm; b?: StitchArm }>();
  arms.forEach((s) => through.set(s, {}));
  nodes.forEach((n, id) => {
    if (n.arms.length < 3) return;
    const ways = n.arms.flatMap((arm) => (arm.a === id && arm.b === id ? [] : [arm])).map((arm) => {
      const p = arm.a === id ? arm.pts : backwards(arm.pts);
      // Far enough out to be clear of the bend at the crossing, not so far that the next corner gets in.
      const near = pointAlong(p, n.r * 0.8), far = pointAlong(p, n.r * 0.8 + Math.max(4, n.r * 1.1));
      const d = Math.hypot(far[0] - near[0], far[1] - near[1]);
      return { arm, x: d > 0.5 ? (far[0] - near[0]) / d : 0, y: d > 0.5 ? (far[1] - near[1]) / d : 0 };
    });
    const pairs: [number, number, number][] = [];
    for (let i = 0; i < ways.length; i++) for (let j = i + 1; j < ways.length; j++) pairs.push([-(ways[i].x * ways[j].x + ways[i].y * ways[j].y), i, j]);
    pairs.sort((p, q) => q[0] - p[0]);
    const used = new Set<number>();
    for (const [straight, i, j] of pairs) {
      if (straight < 0.78 || used.has(i) || used.has(j)) continue;
      used.add(i).add(j);
      const p = ways[i].arm, q = ways[j].arm;
      through.get(p)![p.a === id ? 'a' : 'b'] = q;
      through.get(q)![q.a === id ? 'a' : 'b'] = p;
    }
  });
  const done = new Set<StitchArm>();
  const out: { pts: number[]; from: StitchEnd; to: StitchEnd }[] = [];
  const endAt = (id: number): StitchEnd => ({ kind: nodes[id].arms.length < 2 ? 'tip' : 'butt', node: id });
  const run = (first: StitchArm, startNode: number) => {
    let arm = first, from = startNode;
    let pts: number[] = [];
    for (;;) {
      done.add(arm);
      const p = arm.a === from ? arm.pts : backwards(arm.pts);
      const to = arm.a === from ? arm.b : arm.a;
      const next = through.get(arm)![to === arm.b && arm.a === from ? 'b' : 'a'];
      // Skeletons bend towards the crossing: leave those points out and bridge the gap straight.
      const len = armLength(p);
      const cutIn = pts.length ? Math.min(nodes[from].r * 1.15, len * 0.42) : 0;
      const cutOut = next && !done.has(next) ? Math.min(nodes[to].r * 1.15, len * 0.42) : 0;
      pts = pts.concat(slicePath(p, cutIn, len - cutOut));
      if (!next || done.has(next)) return { pts, from: endAt(startNode), to: endAt(to) };
      arm = next;
      from = to;
    }
  };
  for (const s of arms) {
    if (done.has(s)) continue;
    const t = through.get(s)!;
    if (!t.a) out.push(run(s, s.a));
    else if (!t.b) out.push(run(s, s.b));
  }
  for (const s of arms) if (!done.has(s)) out.push(run(s, s.a)); // rings made of crossings only
  return out;
}

function pointAlong(p: number[], s: number): [number, number] {
  for (let i = 2; i < p.length; i += 2) {
    const d = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    if (s <= d && d > 0) return [p[i - 2] + ((p[i] - p[i - 2]) * s) / d, p[i - 1] + ((p[i + 1] - p[i - 1]) * s) / d];
    s -= d;
  }
  return [p[p.length - 2], p[p.length - 1]];
}
function slicePath(p: number[], from: number, to: number): number[] {
  const out: number[] = [...pointAlong(p, Math.max(0, from))];
  let s = 0;
  for (let i = 2; i < p.length; i += 2) {
    s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    if (s > from + 0.01 && s < to - 0.01) out.push(p[i], p[i + 1]);
  }
  out.push(...pointAlong(p, Math.max(from, to)));
  return out;
}
export function resamplePath(p: number[], step: number): number[] {
  const len = armLength(p);
  const n = Math.max(1, Math.round(len / step));
  const out: number[] = [p[0], p[1]];
  let i = 2, s = 0;
  for (let k = 1; k <= n; k++) {
    const want = (len * k) / n;
    for (;;) {
      const d = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      if (s + d >= want - 1e-6 || i >= p.length - 2) {
        const u = d ? clamp((want - s) / d) : 1;
        out.push(p[i - 2] + (p[i] - p[i - 2]) * u, p[i - 1] + (p[i + 1] - p[i - 1]) * u);
        break;
      }
      s += d;
      i += 2;
    }
  }
  return out;
}
/** Gaussian smoothing of interleaved values. Open ends are mirrored through the end point, so they stay put. */
function smoothPath(p: number[], size: number, sigma: number, closed = false): number[] {
  const n = p.length / size;
  if (sigma < 0.3 || n < 3) return p.slice();
  const R = Math.min(Math.ceil(sigma * 2.5), closed ? 1e9 : n - 1);
  const k = Array.from({ length: R + 1 }, (_, i) => Math.exp((-i * i) / (2 * sigma * sigma)));
  const out = new Array<number>(p.length);
  for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) {
    let sum = 0, w = 0;
    for (let q = -R; q <= R; q++) {
      let j = i + q, v: number;
      if (closed) v = p[(((j % n) + n) % n) * size + c];
      else if (j < 0) v = 2 * p[c] - p[-j * size + c];
      else if (j >= n) v = 2 * p[(n - 1) * size + c] - p[(2 * (n - 1) - j) * size + c];
      else v = p[j * size + c];
      const g = k[Math.abs(q)];
      sum += v * g;
      w += g;
    }
    out[i * size + c] = sum / w;
  }
  return out;
}

/** 橫折 and the like: two columns that meet, not one that fans around the corner. */
function splitCorners(raw: number[], from: StitchEnd, to: StitchEnd, depth: (x: number, y: number) => number) {
  const p = smoothPath(resamplePath(raw, STEP), 2, 1.5);
  const n = p.length / 2;
  const radii: number[] = [];
  for (let i = 0; i < n; i++) radii.push(depth(p[i * 2], p[i * 2 + 1]));
  const r = radii.slice().sort((a, b) => a - b)[n >> 1];
  const a0 = Math.max(1, Math.round(r * 0.35)), a1 = Math.max(4, Math.round(r * 1.7));
  const turnAt = (i: number, near: number, far: number) => {
    const ux = p[(i - near) * 2] - p[(i - far) * 2], uy = p[(i - near) * 2 + 1] - p[(i - far) * 2 + 1];
    const vx = p[(i + far) * 2] - p[(i + near) * 2], vy = p[(i + far) * 2 + 1] - p[(i + near) * 2 + 1];
    return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
  };
  const bend = new Array<number>(n).fill(0);
  for (let i = a1; i < n - a1; i++) {
    const wide = turnAt(i, a0, a1);
    // A corner turns as much over a short distance as over a long one; a curve does not, unless it doubles back.
    if (wide > 1.7 || (wide > 0.9 && turnAt(i, a0 >> 1, Math.max(3, a1 >> 1)) > wide * 0.68)) bend[i] = wide;
  }
  const cuts = [0];
  for (let i = a1; i < n - a1; i++) {
    if (!bend[i]) continue;
    let top = true;
    for (let q = -a1; q <= a1; q++) if ((bend[i + q] ?? 0) > bend[i] || (q < 0 && bend[i + q] === bend[i])) top = false;
    if (top && i - cuts[cuts.length - 1] > r * 1.1) cuts.push(i);
  }
  cuts.push(n - 1);
  const out: { pts: number[]; from: StitchEnd; to: StitchEnd }[] = [];
  for (let k = 1; k < cuts.length; k++) {
    const pts = p.slice(cuts[k - 1] * 2, cuts[k] * 2 + 2);
    out.push({ pts, from: k === 1 ? from : { kind: 'cut', node: -1 }, to: k === cuts.length - 1 ? to : { kind: 'cut', node: -1 } });
  }
  return out;
}

/** Square off both ends, smooth the line and measure how wide the stroke is along it. */
function shapeStroke(raw: number[], from: StitchEnd, to: StitchEnd, nodes: StitchNode[], depth: (x: number, y: number) => number): StitchStroke | null {
  let p = raw;
  const half = p.length >> 2;
  const r = Math.max(1, depth(p[half * 2], p[half * 2 + 1]));
  const finish = (q: number[], end: StitchEnd): number[] => {
    // q runs towards the end that is being finished.
    const len = armLength(q);
    const local = end.kind === 'butt' ? nodes[end.node].r : r;
    const trim = Math.min(len * 0.4, local * (end.kind === 'butt' ? 1.05 : end.kind === 'cut' ? 0.9 : 0.75));
    q = slicePath(q, 0, len - trim);
    const rest = len - trim;
    const a = pointAlong(q, Math.max(0, rest - Math.max(5, r * 2.2)));
    const x = q[q.length - 2], y = q[q.length - 1];
    let dx = x - a[0], dy = y - a[1];
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    let go = 0;
    if (end.kind === 'butt') {
      const node = nodes[end.node];
      go = Math.max(0, (node.x - x) * dx + (node.y - y) * dy - node.r * 0.35);
    } else while (go < trim + r * 2.6 && depth(x + dx * (go + 0.5), y + dy * (go + 0.5)) > 0.35) go += 0.5;
    return go > 0.2 ? [...q, x + dx * go, y + dy * go] : q;
  };
  p = finish(p, to);
  p = backwards(finish(backwards(p), from));
  if (armLength(p) < 1.5) return null;
  p = smoothPath(resamplePath(p, STEP), 2, r * 0.55);
  return measure(p, false, depth);
}

function shapeLoop(raw: number[], depth: (x: number, y: number) => number): StitchStroke | null {
  let p = resamplePath([...raw, raw[0], raw[1]], STEP).slice(0, -2);
  const r = Math.max(1, depth(p[0], p[1]));
  // Hide the seam on the straightest stretch.
  const n = p.length / 2, k = Math.min(n >> 2, Math.ceil(r * 1.5));
  let from = 0, best = -1;
  for (let i = 0; i < n; i++) {
    const a = ((i + n - k) % n) * 2, b = ((i + k) % n) * 2, chord = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]);
    if (chord > best + 0.01) { best = chord; from = i * 2; }
  }
  p = [...p.slice(from), ...p.slice(0, from)];
  return measure(smoothPath(p, 2, r * 0.5, true), true, depth);
}

function measure(p: number[], closed: boolean, depth: (x: number, y: number) => number): StitchStroke | null {
  const n = p.length / 2;
  if (n < 3) return null;
  const get = (i: number) => (closed ? ((i % n) + n) % n : clamp(i, 0, n - 1));
  const r: number[] = [];
  for (let i = 0; i < n; i++) r.push(Math.max(0.6, depth(p[i * 2], p[i * 2 + 1])));
  const typical = r.slice().sort((a, b) => a - b)[n >> 1];
  let nor: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = get(i - 1), b = get(i + 1);
    const dx = p[b * 2] - p[a * 2], dy = p[b * 2 + 1] - p[a * 2 + 1];
    const d = Math.hypot(dx, dy) || 1;
    nor.push(-dy / d, dx / d);
  }
  nor = smoothPath(nor, 2, typical * 0.8, closed);
  // The stroke's own width, blind to the bulges where others cross it.
  const span = Math.max(3, Math.round(typical * 2.4));
  const own: number[] = [];
  for (let i = 0; i < n; i++) {
    const near: number[] = [];
    for (let q = -span; q <= span; q++) if (closed || (i + q >= 0 && i + q < n)) near.push(r[get(i + q)]);
    near.sort((a, b) => a - b);
    own.push(near[(near.length * 0.45) | 0]);
  }
  const cast = (i: number, side: number) => {
    const x = p[i * 2], y = p[i * 2 + 1], nx = nor[i * 2] * side, ny = nor[i * 2 + 1] * side;
    const limit = own[i] * 1.55 + 1;
    let s = 0;
    while (s < limit && depth(x + nx * (s + 0.4), y + ny * (s + 0.4)) > 0) s += 0.4;
    return s >= limit ? own[i] : Math.max(0.5, s);
  };
  const left: number[] = [], right: number[] = [];
  for (let i = 0; i < n; i++) { left.push(cast(i, 1)); right.push(cast(i, -1)); }
  return { mid: p, nor, left: smoothPath(left, 1, 1.4, closed), right: smoothPath(right, 1, 1.4, closed), closed };
}
