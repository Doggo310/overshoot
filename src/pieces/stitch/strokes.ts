import { clamp, distanceField } from '../../core';

/**
 * From a glyph bitmap to the strokes a digitiser would see in it.
 * Skeleton → graph → tidy → straight-through pairs at every crossing → columns that lap where strokes meet.
 * Works on any font, because it only looks at the shape.
 */
export interface StitchStroke {
  /** Centre line, evenly spaced: [x0, y0, x1, y1, …], whole numbers are pixel centres. */
  mid: number[];
  /** Unit normals along it. */
  nor: number[];
  /** Distance to the edge on either side of the centre line. One is negative where a slanted end runs on past the line. */
  left: number[];
  right: number[];
  closed: boolean;
  /** Does it end in the open, at the first point and at the last, or under a neighbour? */
  open: [boolean, boolean];
  /** Strokes (by index) this one tucks an end under. They should be sewn later. */
  under: number[];
  /** Strokes that cross this one and should lie on top. */
  beneath: number[];
}
interface StitchArm { a: number; b: number; pts: number[] }
interface StitchNode { x: number; y: number; r: number; arms: StitchArm[] }
/** tip: runs out to the edge of the ink. butt: slides under another stroke. corner: runs square through a corner that another stroke slides under. */
type StitchEnd = { kind: 'tip' | 'butt' | 'corner'; node: number };
/** One column to be: raw centre line, how each end is finished, and which chain it came from. */
interface StitchPiece { pts: number[]; from: StitchEnd; to: StitchEnd; chain: number; closed: boolean; own: number[]; wide: number; hosts: [number[], number[]]; beneath: number[]; dead?: boolean; straight?: boolean }
interface StitchZone { x: number; y: number; r: number }
type StitchDepth = (x: number, y: number) => number;

const STEP = 1; // spacing of centre-line samples, bitmap pixels

export function findStrokes(data: Uint8ClampedArray, w: number, h: number): { strokes: StitchStroke[]; sd: Float32Array } {
  const sd = distanceField({ data, width: w, height: h });
  const depth: StitchDepth = (x, y) => {
    const i = clamp(Math.floor(x), 0, w - 2), j = clamp(Math.floor(y), 0, h - 2);
    const u = clamp(x - i), v = clamp(y - j);
    const k = j * w + i;
    return -((sd[k] * (1 - u) + sd[k + 1] * u) * (1 - v) + (sd[k + w] * (1 - u) + sd[k + w + 1] * u) * v);
  };
  const { nodes, arms, loops, dots } = readGraph(thinShape(data, w, h), w, h, depth);
  for (let k = 0; k < 2; k++) { cutNecks(nodes, arms, depth); tidyGraph(nodes, arms, depth); }
  for (const s of arms.slice()) if (s.a === s.b && nodes[s.a].arms.every((q) => q === s)) { loops.push(s.pts.slice(0, -2)); arms.splice(arms.indexOf(s), 1); }
  // Short fat things have no direction in their skeleton: lay one column along their long side.
  const blobs = dots.slice();
  for (const s of arms.slice()) {
    const a = nodes[s.a], b = nodes[s.b];
    const fat = Math.max(...radiiAlong(s.pts, depth));
    if (a.arms.length > 1 || b.arms.length > 1 || armLength(s.pts) > fat * 1.6) continue;
    arms.splice(arms.indexOf(s), 1);
    a.arms = []; b.arms = [];
    const mid = pointAlong(s.pts, armLength(s.pts) / 2);
    blobs.push([Math.round(mid[0]), Math.round(mid[1])]);
  }

  /* ---- columns: chains of arms, cut at corners a needle cannot turn ---- */
  const pieces: StitchPiece[] = [];
  const zones: StitchZone[] = nodes.filter((n) => n.arms.length > 2).map((n) => ({ x: n.x, y: n.y, r: n.r }));
  const tipEnd: StitchEnd = { kind: 'tip', node: -1 };
  let chain = 0;
  const add = (pts: number[], from: StitchEnd, to: StitchEnd, closed = false) => {
    if (!closed && from.kind === 'tip') pts = backwards(cleanTip(backwards(pts), depth));
    if (!closed && to.kind === 'tip') pts = cleanTip(pts, depth);
    const cut = splitCorners(pts, depth, closed);
    const first = pieces.length;
    cut.parts.forEach((p, k) => {
      const more = k < cut.parts.length - 1;
      pieces.push({ pts: p, from: k || (cut.closed === false && closed) ? tipEnd : from, to: more || (cut.closed === false && closed) ? tipEnd : to, chain, closed: cut.closed, own: [], wide: stitchMedian(radiiAlong(p, depth)), hosts: [[], []], beneath: [] });
    });
    // At a cut corner one column runs square through to the outer edge and the other slides under it: the heavier one, or else the upright.
    const n = cut.parts.length;
    const rank = (i: number) => { const p = pieces[i].pts, dy = Math.abs(p[p.length - 1] - p[1]), dx = Math.abs(p[p.length - 2] - p[0]), len = armLength(p); return pieces[i].wide ** 1.5 * len * (Math.hypot(dx, dy) < len * 0.93 ? 0.3 : dy > dx * 1.5 ? 1.7 : 1); };
    for (let k = 0; k < (closed && !cut.closed ? n : n - 1); k++) {
      const a = first + k, b = first + ((k + 1) % n);
      const p = pieces[b].pts;
      zones.push({ x: p[0], y: p[1], r: Math.max(pieces[a].wide, pieces[b].wide) });
      if (rank(a) > rank(b)) { pieces[a].to = { kind: 'corner', node: -1 }; pieces[b].from = { kind: 'butt', node: -1 }; pieces[b].hosts[0].push(a); }
      else { pieces[b].from = { kind: 'corner', node: -1 }; pieces[a].to = { kind: 'butt', node: -1 }; pieces[a].hosts[1].push(b); }
    }
    chain++;
  };
  for (const c of chains(nodes, arms, depth)) add(c.pts, c.from, c.to, c.closed);
  for (const pts of loops) add(pts, tipEnd, tipEnd, true);
  for (const [x, y] of blobs) add(blobLine(x, y, sd, w, h), tipEnd, tipEnd);

  /* ---- a stem that a bowl sets out from and comes back to is one stroke, though the graph saw a loop with a tail ---- */
  nodes.forEach((n, id) => {
    const ends: [number, 0 | 1][] = [];
    pieces.forEach((p, i) => { if (p.from.node === id) ends.push([i, 0]); if (p.to.node === id) ends.push([i, 1]); });
    for (const [i, si] of ends) for (const [j, sj] of ends) {
      if (i >= j || pieces[i].dead || pieces[j].dead || nodes[id].arms.every((q) => q.a !== q.b)) continue;
      const a = si ? pieces[i].pts : backwards(pieces[i].pts), b = sj ? backwards(pieces[j].pts) : pieces[j].pts;
      const la = armLength(a), lb = armLength(b), ca = Math.min(n.r * 1.4, la * 0.44), cb = Math.min(n.r * 1.4, lb * 0.44);
      const [ax, ay] = pointAlong(a, la - ca), [bx, by] = pointAlong(b, cb), [px, py] = pointAlong(a, Math.max(0, la - ca - n.r * 1.5)), [qx, qy] = pointAlong(b, Math.min(lb, cb + n.r * 1.5));
      const ux = ax - px, uy = ay - py, vx = qx - bx, vy = qy - by;
      if (ux * vx + uy * vy < 0.95 * Math.hypot(ux, uy) * Math.hypot(vx, vy) || Math.abs(Math.log(pieces[i].wide / pieces[j].wide)) > 0.35) continue;
      const p = pieces[i], q = pieces[j];
      const start = si ? [p.from, p.hosts[0]] as const : [p.to, p.hosts[1]] as const, stop = sj ? [q.from, q.hosts[0]] as const : [q.to, q.hosts[1]] as const;
      pieces[i] = { ...p, pts: [...slicePath(a, 0, la - ca), ...slicePath(b, cb, lb)], from: start[0], to: stop[0], hosts: [[...start[1]], [...stop[1]]] };
      q.dead = true;
      for (const o of pieces) o.hosts = o.hosts.map((list) => list.map((k) => (k === j ? i : k))) as [number[], number[]];
    }
  });

  /* ---- who meets whom ---- */
  nodes.forEach((n, id) => {
    if (n.arms.length < 3) return;
    const ends: [number, 0 | 1][] = [];
    pieces.forEach((p, i) => { if (p.dead) return; if (p.from.node === id) ends.push([i, 0]); if (p.to.node === id) ends.push([i, 1]); });
    let hosts = pieces.flatMap((p, i) => (p.dead || ends.some(([e]) => e === i) || nearestOn(p.pts, n.x, n.y).d > Math.max(2, n.r * 0.6) ? [] : [i]));
    // The bar of an R comes back to the stem it set out from: that end goes under its own column.
    const own = ends.length === 1 ? pieces[ends[0][0]] : null, away = own ? Math.round(n.r * 3) * 2 : 0;
    if (!hosts.length && own && own.pts.length > away * 2 && nearestOn(ends[0][1] ? own.pts.slice(0, -away) : own.pts.slice(away), n.x, n.y).d < n.r * 0.6) own.hosts[ends[0][1]].push(ends[0][0]);
    else if (!hosts.length && ends.length) {
      // Nobody runs straight through: the broadest column takes the corner, the others go under it.
      const [top, side] = ends.reduce((p, q) => (weight(pieces[q[0]]) > weight(pieces[p[0]]) ? q : p));
      if (side) pieces[top].to = tipEnd; else pieces[top].from = tipEnd;
      hosts = [top];
    } else for (const a of hosts) for (const b of hosts) if (weight(pieces[a]) < weight(pieces[b])) pieces[a].beneath.push(b);
    for (const [i, side] of ends) if (!hosts.includes(i)) pieces[i].hosts[side].push(...hosts);
  });

  /* ---- each column's own width, blind to the bulges where others join ---- */
  for (const p of pieces) {
    if (!p.closed) {
      const pts = resamplePath(p.pts, STEP), line = ruled(pts, depth);
      p.straight = line !== pts;
      p.pts = line;
    }
    p.own = ownWidth(p, zones, depth);
  }
  const claim = claims(pieces, w, h);
  const strokes: StitchStroke[] = [];
  const index = new Map<number, number>();
  pieces.forEach((p, i) => {
    if (p.dead) return;
    const mid = p.closed ? closeLoop(p, depth) : finishEnds(p, pieces, depth);
    const s = mid && measure(mid, p, i, zones, claim, w, h, depth);
    if (!s) return;
    index.set(i, strokes.length);
    s.under = [...p.hosts[0], ...p.hosts[1]];
    s.beneath = p.beneath;
    strokes.push(s);
  });
  const renamed = (list: number[]) => list.flatMap((i) => (index.has(i) ? [index.get(i)!] : []));
  for (const s of strokes) { s.under = renamed(s.under); s.beneath = renamed(s.beneath); }
  return { strokes, sd };
}

export const stitchMedian = (a: number[]) => a.slice().sort((p, q) => p - q)[a.length >> 1] ?? 1;
const radiiAlong = (p: number[], depth: StitchDepth) => { const o: number[] = []; for (let i = 0; i < p.length; i += 2) o.push(Math.max(0.6, depth(p[i], p[i + 1]))); return o; };
const weight = (p: StitchPiece) => p.wide * p.wide * Math.min(p.pts.length, p.wide * 14);
function nearestOn(p: number[], x: number, y: number) {
  let d = Infinity, i = 0;
  for (let k = 0; k < p.length; k += 2) { const q = Math.hypot(p[k] - x, p[k + 1] - y); if (q < d) { d = q; i = k / 2; } }
  return { d, i };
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

/** Strokes that merely touch are held together by a narrow neck. Cut it, or they would be sewn as one. */
function cutNecks(nodes: StitchNode[], arms: StitchArm[], depth: StitchDepth) {
  for (const arm of arms.slice()) {
    const p = arm.pts, n = p.length / 2, r = radiiAlong(p, depth), run = [0];
    for (let i = 1; i < n; i++) run.push(run[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]));
    let at = -1, least = Infinity;
    for (let i = 1; i < n - 1; i++) {
      if (r[i] >= least) continue;
      // Thick again soon on both sides: a neck. A thin stroke between thick ones is longer than that.
      const side = (d: number) => { for (let j = i; j >= 0 && j < n; j += d) if (r[j] > r[i] * 1.9 + 1 && Math.abs(run[j] - run[i]) < r[j] * 1.25) return true; return false; };
      if (side(1) && side(-1)) { at = i; least = r[i]; }
    }
    if (at < 0) continue;
    const loose = (pts: number[], from: number) => {
      if (pts.length < 4) return;
      const id = nodes.length, half = { a: from, b: id, pts };
      nodes.push({ x: pts[pts.length - 2], y: pts[pts.length - 1], r: 1, arms: [half] });
      nodes[from].arms.push(half);
      arms.push(half);
    };
    arms.splice(arms.indexOf(arm), 1);
    for (const k of new Set([arm.a, arm.b])) nodes[k].arms = nodes[k].arms.filter((q) => q !== arm);
    loose(p.slice(0, at * 2 + 2), arm.a);
    loose(backwards(p.slice(at * 2)), arm.b);
  }
}

/** Remove what is a corner of the ink and not a stroke, and pull split crossings back into one point. */
function tidyGraph(nodes: StitchNode[], arms: StitchArm[], depth: StitchDepth) {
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
  /** How far an arm sticks out of the disc it grows from, in disc radii; Infinity when it is a stroke for sure. */
  const spur = (arm: StitchArm, root: number) => {
    const tip = arm.a === root ? arm.b : arm.a;
    if (arm.a === arm.b || nodes[tip].arms.length !== 1) return Infinity;
    const p = arm.a === root ? arm.pts : backwards(arm.pts), len = armLength(p), r = nodes[root].r;
    const at = (u: number) => depth(...pointAlong(p, len * u));
    const out = (len + Math.max(0, at(1)) - r) / r;
    // The skeleton runs into every corner of a triangle, thinning all the way; a stroke keeps its width for a while.
    const thins = at(0.88) < at(0.45) * 0.55 && at(0.5) < r * 0.8;
    return out < 0.45 || (thins && out < 1.25) ? out : Infinity;
  };
  for (let round = 0; round < 4; round++) {
    let changed = false;
    nodes.forEach((n, id) => {
      if (n.arms.length < 3) return;
      const all = n.arms.map((arm) => ({ arm, out: spur(arm, id) })).sort((p, q) => q.out - p.out);
      const solid = all.filter((q) => q.out === Infinity).length;
      if (solid === 2 && all.length === 3) {
        // The short end of a bar that something else stands on is no corner: without it the two would become one bent stroke.
        const [p, q, e] = all.map(({ arm }) => heading(n, id, arm, depth));
        const line = (a: { x: number; y: number }, b: { x: number; y: number }) => -(a.x * b.x + a.y * b.y);
        if (line(p, q) < 0.5 && Math.max(line(p, e), line(q, e)) > 0.88) return;
      }
      // A blob has nothing but corners: keep its long axis.
      all.slice(Math.max(solid, solid ? 1 : 2)).forEach((q) => { detach(q.arm); changed = true; });
    });
    nodes.forEach((_, i) => joinTwo(i));
    for (const s of arms.slice()) {
      const a = nodes[s.a], b = nodes[s.b];
      if (s.a === s.b || a.arms.length < 3 || b.arms.length < 3 || !arms.includes(s)) continue;
      const gap = armLength(s.pts) / Math.max(a.r, b.r);
      if (gap > 1.2 && !(gap < 2.6 && crossed(nodes, s, depth))) continue;
      detach(s);
      changed = true;
      const u = a.r / (a.r + b.r);
      a.x = a.x * u + b.x * (1 - u);
      a.y = a.y * u + b.y * (1 - u);
      a.r = Math.max(a.r, b.r);
      for (const q of b.arms.slice()) { if (q.a === s.b) q.a = s.a; if (q.b === s.b) q.b = s.a; if (!a.arms.includes(q)) a.arms.push(q); }
      b.arms = [];
      for (const q of a.arms) {
        if (q.a === s.a) { q.pts[0] = a.x; q.pts[1] = a.y; }
        if (q.b === s.a) { q.pts[q.pts.length - 2] = a.x; q.pts[q.pts.length - 1] = a.y; }
      }
    }
    if (!changed) break;
  }
}

/** Direction in which an arm leaves a node, taken clear of the bend at the crossing but before the next corner. */
function heading(n: StitchNode, id: number, arm: StitchArm, depth: StitchDepth) {
  const p = arm.a === id ? arm.pts : backwards(arm.pts), len = armLength(p);
  const s0 = Math.min(n.r * 0.95, len * 0.4), s1 = Math.min(len, s0 + Math.max(6, n.r * 1.5));
  const near = pointAlong(p, s0), far = pointAlong(p, s1);
  const d = Math.hypot(far[0] - near[0], far[1] - near[1]);
  return { arm, r: Math.max(0.6, depth(...pointAlong(p, (s0 + s1) / 2))), x: d > 0.5 ? (far[0] - near[0]) / d : 0, y: d > 0.5 ? (far[1] - near[1]) / d : 0 };
}

/** An X of two thick strokes comes out of the thinning as >–<. Is this short arm the bar of one? */
function crossed(nodes: StitchNode[], bar: StitchArm, depth: StitchDepth): boolean {
  const ways = [bar.a, bar.b].map((id) => nodes[id].arms.filter((q) => q !== bar).map((q) => heading(nodes[id], id, q, depth)));
  if (ways[0].length !== 2 || ways[1].length !== 2) return false;
  const line = (p: { x: number; y: number }, q: { x: number; y: number }) => -(p.x * q.x + p.y * q.y);
  const [[a, b], [c, d]] = ways;
  const over = Math.max(Math.min(line(a, c), line(b, d)), Math.min(line(a, d), line(b, c)));
  return over > 0.78 && line(a, b) < 0.8 && line(c, d) < 0.8;
}

/** Follow each stroke straight through the crossings it passes. */
function chains(nodes: StitchNode[], arms: StitchArm[], depth: StitchDepth) {
  // Which arm continues which, at which node.
  const through = new Map<StitchArm, { a?: StitchArm; b?: StitchArm }>();
  arms.forEach((s) => through.set(s, {}));
  nodes.forEach((n, id) => {
    if (n.arms.length < 3) return;
    const ways = n.arms.filter((arm) => arm.a !== arm.b).map((arm) => heading(n, id, arm, depth));
    const score = (i: number, j: number) => -(ways[i].x * ways[j].x + ways[i].y * ways[j].y) - 0.16 * Math.abs(Math.log(ways[i].r / ways[j].r));
    // The best set of pairs, not the best pair first: at an X the two shallow legs must not be taken for one arch.
    let best: [number, number][] = [], top = 0;
    const search = (left: number[], pairs: [number, number][], sum: number) => {
      if (pairs.length && sum > top && (pairs.length === 1 || pairs.every(([i, j]) => score(i, j) > 0.7))) { top = sum; best = pairs; }
      if (left.length < 2) return;
      const [i, ...rest] = left;
      search(rest, pairs, sum);
      for (const j of rest) { const q = score(i, j); if (q > 0.5) search(rest.filter((k) => k !== j), [...pairs, [i, j]], sum + q - 0.4); }
    };
    search(ways.slice(0, 7).map((_, i) => i), [], 0);
    for (const [i, j] of best) {
      const p = ways[i].arm, q = ways[j].arm;
      through.get(p)![p.a === id ? 'a' : 'b'] = q;
      through.get(q)![q.a === id ? 'a' : 'b'] = p;
    }
  });
  const done = new Set<StitchArm>();
  const out: { pts: number[]; from: StitchEnd; to: StitchEnd; closed: boolean }[] = [];
  const endAt = (id: number): StitchEnd => (id < 0 || nodes[id].arms.length < 3 ? { kind: 'tip', node: -1 } : { kind: 'butt', node: id });
  const run = (first: StitchArm, startNode: number, ring = false) => {
    let arm = first, from = startNode;
    let pts: number[] = [];
    for (;;) {
      done.add(arm);
      const p = arm.a === from ? arm.pts : backwards(arm.pts);
      const to = arm.a === from ? arm.b : arm.a;
      const next = through.get(arm)![to === arm.b && arm.a === from ? 'b' : 'a'];
      // Skeletons bend towards the crossing: leave those points out and bridge the gap straight.
      const len = armLength(p);
      const cutIn = pts.length || ring ? Math.min(nodes[from].r * 1.4, len * 0.44) : 0;
      const cutOut = next && (ring || !done.has(next)) ? Math.min(nodes[to].r * 1.4, len * 0.44) : 0;
      pts = pts.concat(slicePath(p, cutIn, len - cutOut));
      if (!next || done.has(next)) return ring ? { pts, from: endAt(-1), to: endAt(-1), closed: true } : { pts, from: endAt(startNode), to: endAt(to), closed: false };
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
  for (const s of arms) if (!done.has(s)) out.push(run(s, s.a, true)); // rings that only have crossings on them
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

/** The skeleton of a square end runs off into one of its corners, and that of a serif climbs into its head. Take both back. */
function cleanTip(raw: number[], depth: StitchDepth): number[] {
  const p = resamplePath(raw, STEP), r = radiiAlong(p, depth), n = r.length, wide = stitchMedian(r);
  let k = n - 1;
  const full = Math.max(...r.slice(-Math.ceil(Math.min(n, wide * 2.2))));
  while (k > 0 && r[k] < full * 0.86) k--;
  // A long taper is a brush leaving the paper, not a corner.
  if (n - 1 - k > full * 1.75 || k < n * 0.4) k = n - 1;
  if (r[k] > wide * 1.45) {
    let j = k;
    while (j > 0 && r[j] > wide * 1.45) j--;
    if (j > n * 0.4 && k - j < full * 2.6) k = Math.max(1, j - Math.round(wide));
  }
  return p.slice(0, k * 2 + 2);
}

/** Where a line has to be cut into two columns. Even bends stay whole: their stitches fan around the corner. */
function splitCorners(raw: number[], depth: StitchDepth, closed: boolean): { parts: number[][]; closed: boolean } {
  let p = resamplePath(closed ? [...raw, raw[0], raw[1]] : raw, STEP);
  if (closed) p = p.slice(0, -2);
  p = smoothPath(p, 2, 1.5, closed);
  const n = p.length / 2;
  if (n < 8) return { parts: [p], closed };
  const radii = radiiAlong(p, depth);
  const r = stitchMedian(radii);
  const at = (i: number) => (closed ? ((i % n) + n) % n : clamp(i, 0, n - 1));
  const X = (i: number) => p[at(i) * 2], Y = (i: number) => p[at(i) * 2 + 1];
  const a0 = Math.max(1, Math.round(r * 0.35)), a1 = Math.max(4, Math.round(r * 1.7));
  const turnAt = (i: number, near: number, far: number) => {
    const ux = X(i - near) - X(i - far), uy = Y(i - near) - Y(i - far), vx = X(i + far) - X(i + near), vy = Y(i + far) - Y(i + near);
    return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
  };
  const lo = closed ? 0 : a1, hi = closed ? n : n - a1;
  const bend = new Array<number>(n).fill(0);
  for (let i = lo; i < hi; i++) {
    const wide = turnAt(i, a0, a1);
    if (wide < 0.7) continue;
    // A square corner of the ink wants two columns lapped square; a round one wants the stitches to fan.
    if (wide > 1.15) {
      let ox = X(i - a0) - X(i - a1) - X(i + a1) + X(i + a0), oy = Y(i - a0) - Y(i - a1) - Y(i + a1) + Y(i + a0);
      const ol = Math.hypot(ox, oy) || 1, own = radii[at(i)];
      ox /= ol; oy /= ol;
      let out = own * 0.8;
      while (out < own * 3 && depth(X(i) + ox * out, Y(i) + oy * out) > 0) out += 0.5;
      if (out > own * 1.27) { bend[i] = wide; continue; }
    }
    // Thin into thick, or a turn sharper than a right angle, cannot be sewn in one go.
    const side = (d: number) => { const o: number[] = []; for (let q = a1; q <= a1 * 2.2; q++) o.push(radii[at(i + d * q)]); return stitchMedian(o); };
    const uneven = Math.abs(Math.log(side(1) / side(-1))) > 0.42;
    const sharp = turnAt(i, a0 >> 1, Math.max(3, a1 >> 1)) > wide * 0.62;
    if (wide > 2.05 || (((uneven && wide > 1.25) || wide > 1.85) && sharp)) bend[i] = wide;
  }
  const cuts: number[] = closed ? [] : [0];
  for (let i = lo; i < hi; i++) {
    if (!bend[i]) continue;
    let top = true;
    for (let q = -a1; q <= a1; q++) { const v = bend[at(i + q)]; if (v > bend[i] || (q < 0 && v === bend[i])) top = false; }
    if (top && (closed || i - cuts[cuts.length - 1] > r * 1.1)) cuts.push(i);
  }
  if (!closed) cuts.push(n - 1);
  if (closed && !cuts.length) return { parts: [p], closed: true };
  const parts: number[][] = [];
  if (closed) cuts.push(cuts[0] + n);
  for (let k = 1; k < cuts.length; k++) {
    const q: number[] = [];
    for (let i = cuts[k - 1]; i <= cuts[k]; i++) q.push(X(i), Y(i));
    parts.push(q);
  }
  return { parts, closed: false };
}

/** A line through the middle of a patch of ink, along its longest side. */
function blobLine(x0: number, y0: number, sd: Float32Array, w: number, h: number): number[] {
  const seen = new Set([y0 * w + x0]);
  for (const i of seen) for (const o of [1, -1, w, -w]) { const j = i + o; if (j >= 0 && j < w * h && sd[j] < 0) seen.add(j); }
  let mx = 0, my = 0, xx = 0, xy = 0, yy = 0;
  for (const i of seen) { mx += i % w; my += (i / w) | 0; }
  mx /= seen.size; my /= seen.size;
  for (const i of seen) { const x = (i % w) - mx, y = ((i / w) | 0) - my; xx += x * x; xy += x * y; yy += y * y; }
  // Round dots are sewn at a slant, as a brush would leave them.
  const a = Math.hypot(xx - yy, 2 * xy) < (xx + yy) * 0.14 ? 0.95 : 0.5 * Math.atan2(2 * xy, xx - yy);
  const l = Math.sqrt(seen.size) * 0.22 + 1;
  return [mx - Math.cos(a) * l, my - Math.sin(a) * l, mx, my, mx + Math.cos(a) * l, my + Math.sin(a) * l];
}

/** Skeletons lean towards whatever joins them. A stroke that is straight wherever it is alone is straight all the way. */
function ruled(p: number[], depth: StitchDepth): number[] {
  const r = radiiAlong(p, depth), n = r.length;
  if (n < 8) return p;
  const thin = r.slice().sort((a, b) => a - b)[Math.floor(n * 0.3)], wide = stitchMedian(r);
  let use = r.flatMap((v, i) => (v <= thin * 1.05 + 0.4 ? [i] : []));
  if (use.length < n * 0.25) return p;
  let mx = 0, my = 0, ux = 0, uy = 0;
  const off = (i: number) => Math.abs((p[i * 2] - mx) * uy - (p[i * 2 + 1] - my) * ux);
  for (let turn = 0; turn < 3; turn++) {
    mx = 0; my = 0;
    for (const i of use) { mx += p[i * 2] / use.length; my += p[i * 2 + 1] / use.length; }
    let xx = 0, xy = 0, yy = 0;
    for (const i of use) { const x = p[i * 2] - mx, y = p[i * 2 + 1] - my; xx += x * x; xy += x * y; yy += y * y; }
    const a = 0.5 * Math.atan2(2 * xy, xx - yy);
    ux = Math.cos(a); uy = Math.sin(a);
    // Within a degree or so of upright or level, that is what was meant.
    if (Math.abs(ux) < 0.022) { ux = 0; uy = 1; } else if (Math.abs(uy) < 0.022) { ux = 1; uy = 0; }
    const near = use.filter((i) => off(i) < wide * 0.05 + 0.5);
    if (near.length < use.length * 0.6 || near.length < n * 0.2) return p;
    use = near;
  }
  const along = (i: number) => (p[i * 2] - mx) * ux + (p[i * 2 + 1] - my) * uy;
  const a = along(0), b = along(n - 1);
  if (Math.abs(along(use[use.length - 1]) - along(use[0])) < Math.abs(b - a) * 0.35) return p;
  // Where it strays further, the straight way has to lie in the ink as well: a hook is not a leaning stem.
  for (let i = 0; i < n; i++) if (off(i) > wide * 0.4 && depth(mx + ux * along(i), my + uy * along(i)) < thin * 0.8) return p;
  return resamplePath([mx + ux * a, my + uy * a, mx + ux * b, my + uy * b], STEP);
}

/** Half width along a piece. Inside a meeting place the value is carried over from outside it. */
function ownWidth(p: StitchPiece, zones: StitchZone[], depth: StitchDepth): number[] {
  const r = radiiAlong(p.pts, depth), n = r.length;
  const free = r.map((_, i) => !zones.some((z) => Math.hypot(p.pts[i * 2] - z.x, p.pts[i * 2 + 1] - z.y) < z.r * 1.15));
  if (!free.some(Boolean)) { const least = Math.min(...r); return r.map(() => Math.max(least, p.wide * 0.6)); }
  const out = r.slice();
  for (let i = 0; i < n; i++) {
    if (free[i]) continue;
    let a = i, b = i;
    while (a >= 0 && !free[a]) a--;
    while (b < n && !free[b]) b++;
    const va = a >= 0 ? r[a] : r[b], vb = b < n ? r[b] : r[a];
    out[i] = Math.min(r[i] * 1.02, va + (vb - va) * (a >= 0 && b < n ? (i - a) / (b - a) : 0));
  }
  return out;
}

/** Which piece each ink pixel belongs to, and where along it: the one whose brush covers it deepest. -1 where no brush went. */
interface StitchClaim { owner: Int16Array; at: Int32Array }
function claims(pieces: StitchPiece[], w: number, h: number): StitchClaim {
  const owner = new Int16Array(w * h).fill(-1), at = new Int32Array(w * h), best = new Float32Array(w * h);
  pieces.forEach((p, id) => {
    if (p.dead) return;
    for (let i = 0; i < p.own.length; i++) {
      const x = p.pts[i * 2], y = p.pts[i * 2 + 1], r = p.own[i];
      for (let v = Math.max(0, Math.ceil(y - r)); v <= Math.min(h - 1, y + r); v++) for (let u = Math.max(0, Math.ceil(x - r)); u <= Math.min(w - 1, x + r); u++) {
        const d = r - Math.hypot(u - x, v - y);
        if (d > best[v * w + u]) { best[v * w + u] = d; owner[v * w + u] = id; at[v * w + u] = i; }
      }
    }
  });
  return { owner, at };
}

/** Run a free end out to the edge of the ink, and a meeting end just far enough under its neighbour. */
function finishEnds(piece: StitchPiece, pieces: StitchPiece[], depth: StitchDepth): number[] | null {
  const r = piece.wide;
  const finish = (q: number[], end: StitchEnd, hosts: number[]): number[] => {
    // q runs towards the end that is being finished.
    const len = armLength(q);
    const last = Math.max(0.6, depth(q[q.length - 2], q[q.length - 1]));
    const lap = end.kind !== 'tip';
    const trim = lap ? Math.min(len * 0.45, Math.max(last, r) * 1.1) : Math.min(len * 0.3, last * 0.3);
    q = slicePath(q, 0, len - trim);
    const rest = len - trim;
    const a = pointAlong(q, Math.max(0, rest - Math.max(6, r * (lap ? 1.3 : 2.2))));
    const x = q[q.length - 2], y = q[q.length - 1];
    let dx = x - a[0], dy = y - a[1];
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    let go = 0;
    if (end.kind === 'butt') {
      // Slide under until the whole width of this column is hidden: at a slant that takes longer on one side.
      const most = trim + Math.max(last, r) * 7;
      const hidden = () => {
        const cx = x + dx * go, cy = y + dy * go;
        for (const i of hosts) {
          const near = nearestOn(pieces[i].pts, cx, cy), p = pieces[i].pts, k = clamp(near.i, 1, p.length / 2 - 2) * 2;
          const hx = p[k + 2] - p[k - 2], hy = p[k + 3] - p[k - 1];
          if (near.d < pieces[i].own[near.i] * 0.3 && Math.abs(hx * dx + hy * dy) < 0.75 * Math.hypot(hx, hy)) return true;
        }
        for (let q = -r; q <= r; q += Math.max(1, r / 5)) {
          const u = cx - dy * q, v = cy + dx * q;
          if (depth(u, v) > 0 && !hosts.some((i) => { const near = nearestOn(pieces[i].pts, u, v); return near.d < pieces[i].own[near.i] * 0.85; })) return false;
        }
        return true;
      };
      while (go < most && !hidden()) go += 1;
    } else {
      while (depth(x + dx * (go + 0.5), y + dy * (go + 0.5)) > 0.35) go += 0.5;
      // An end is seldom square: go on beyond the edge and let measure() take what ink there is to either side.
      go += Math.max(last, r) * 1.1;
    }
    return go > 0.2 ? [...q, x + dx * go, y + dy * go] : q;
  };
  let p = finish(piece.pts, piece.to, piece.hosts[1]);
  p = backwards(finish(backwards(p), piece.from, piece.hosts[0]));
  if (armLength(p) < 1.5) return null;
  return smoothPath(resamplePath(p, STEP), 2, r * 0.5);
}

function closeLoop(piece: StitchPiece, depth: StitchDepth): number[] {
  const p = piece.pts, n = p.length / 2, r = Math.max(1, depth(p[0], p[1]));
  // Hide the seam on the straightest stretch.
  const k = Math.min(n >> 2, Math.ceil(r * 1.5));
  let from = 0, best = -1;
  for (let i = 0; i < n; i++) {
    const a = ((i + n - k) % n) * 2, b = ((i + k) % n) * 2, chord = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]);
    if (chord > best + 0.01) { best = chord; from = i; }
  }
  return smoothPath([...p.slice(from * 2), ...p.slice(0, from * 2)], 2, r * 0.45, true);
}

/** Normals and widths along a finished centre line. */
function measure(p: number[], piece: StitchPiece, id: number, zones: StitchZone[], claim: StitchClaim, w: number, h: number, depth: StitchDepth): StitchStroke | null {
  const n = p.length / 2, closed = piece.closed;
  if (n < 3) return null;
  const get = (i: number) => (closed ? ((i % n) + n) % n : clamp(i, 0, n - 1));
  let nor: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = get(i - 1), b = get(i + 1);
    const dx = p[b * 2] - p[a * 2], dy = p[b * 2 + 1] - p[a * 2 + 1];
    const d = Math.hypot(dx, dy) || 1;
    nor.push(-dy / d, dx / d);
  }
  nor = smoothPath(nor, 2, piece.wide * 0.8, closed);
  for (let i = 0; i < n; i++) { const d = Math.hypot(nor[i * 2], nor[i * 2 + 1]) || 1; nor[i * 2] /= d; nor[i * 2 + 1] /= d; }
  const past = new Array<boolean>(n).fill(false);
  const lapped = [piece.from.kind !== 'tip', piece.to.kind !== 'tip'];
  const seat = Array.from({ length: n }, (_, i) => nearestOn(piece.pts, p[i * 2], p[i * 2 + 1]).i), size = piece.pts.length / 2;
  /** Is this spot another stroke's, or a far part of this one that comes back? */
  const theirs = (x: number, y: number, i: number) => {
    const u = Math.round(x), v = Math.round(y), k = v * w + u, c = u >= 0 && v >= 0 && u < w && v < h ? claim.owner[k] : -1;
    if (c < 0) return false;
    if (c !== id) return true;
    const gap = Math.abs(claim.at[k] - seat[i]);
    return Math.min(gap, closed ? size - gap : gap) > piece.wide * 5;
  };
  /* Distance to the edge of the ink on one side, and whether that edge is this stroke's own. */
  const far = [new Array<number>(n).fill(0), new Array<number>(n).fill(0)], mine = [new Array<boolean>(n).fill(false), new Array<boolean>(n).fill(false)], cap = [new Array<number>(n).fill(1e9), new Array<number>(n).fill(1e9)];
  const own = seat.map((k) => piece.own[k]);
  for (let i = 0; i < n; i++) {
    const x = p[i * 2], y = p[i * 2 + 1];
    if (!closed && depth(x, y) <= 0) { past[i] = true; continue; }
    const meets = zones.some((z) => Math.hypot(x - z.x, y - z.y) < z.r * 1.6 + own[i] * 0.5);
    // How fast the stitches turn here, and to which side: on the inside they may not cross.
    const a = get(i - 2), b = get(i + 2);
    const turn = (nor[a * 2] * nor[b * 2 + 1] - nor[a * 2 + 1] * nor[b * 2]) / 4;
    for (const c of [0, 1]) {
      const side = c ? -1 : 1, nx = nor[i * 2] * side, ny = nor[i * 2 + 1] * side;
      if (turn * side > 0.004) cap[c][i] = 1 / (turn * side);
      let s = 0, met = false;
      while (s < cap[c][i] && depth(x + nx * (s + 0.4), y + ny * (s + 0.4)) > 0) {
        s += 0.4;
        met ||= s > own[i] * 0.8 && theirs(x + nx * s, y + ny * s, i);
      }
      far[c][i] = s;
      // Where strokes meet, an edge much further away than usual is somebody else's.
      mine[c][i] = !met && !(meets && s > own[i] * 1.22);
    }
  }
  // Edges run straight on through a meeting place, from where they are last seen before it to where they are seen again.
  const edges = far.map((s, c) => {
    const ok = mine[c].map((v, i) => v && [-3, -2, -1, 1, 2, 3].every((q) => { const j = closed ? get(i + q) : i + q; return j < 0 || j >= n || past[j] || mine[c][j]; }));
    if (!ok.some(Boolean)) return own.slice();
    if (piece.straight) {
      // A straight stroke with parallel sides has one width, whatever leans on it.
      const list = s.filter((_, i) => ok[i]), usual = stitchMedian(list);
      if (list.filter((v) => Math.abs(v - usual) < usual * 0.06 + 0.6).length > list.length * 0.7) return s.map((v, i) => (ok[i] && Math.abs(v - usual) > usual * 0.2 + 0.6 ? v : usual));
    }
    const seen = (i: number, d: number) => { let sum = 0, k = 0; for (let q = 0; q < 6; q++) { const j = closed ? get(i + d * q) : i + d * q; if (j < 0 || j >= n || !ok[j]) break; sum += s[j]; k++; } return sum / k; };
    return s.map((v, i) => {
      if (ok[i]) return v;
      let a = 1, b = 1;
      while (a < n && (closed || i - a >= 0) && !ok[get(i - a)]) a++;
      while (b < n && (closed || i + b < n) && !ok[get(i + b)]) b++;
      const ha = a < n && (closed || i - a >= 0), hb = b < n && (closed || i + b < n);
      const va = ha ? seen(get(i - a), -1) : 0, vb = hb ? seen(get(i + b), 1) : 0;
      return ha && hb ? va + ((vb - va) * a) / (a + b) : ha ? va : vb;
    });
  });
  const left: number[] = [], right: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!past[i]) {
      left.push(Math.max(0.5, Math.min(edges[0][i], far[0][i], cap[0][i])));
      right.push(Math.max(0.5, Math.min(edges[1][i], far[1][i], cap[1][i])));
      continue;
    }
    // Past the end of the line: the nearest run of ink across it, if any, no wider than the stroke was.
    const x = p[i * 2], y = p[i * 2 + 1], nx = nor[i * 2], ny = nor[i * 2 + 1], lap = lapped[i < n / 2 ? 0 : 1];
    const free = (q: number) => q <= edges[0][i] + 1 && q >= -edges[1][i] - 1 && depth(x + nx * q, y + ny * q) > 0 && (lap || !theirs(x + nx * q, y + ny * q, i));
    let from = Infinity;
    for (let s = 0; s < Math.max(edges[0][i], edges[1][i]) && from === Infinity; s += 0.4) for (const q of [s, -s]) if (free(q)) from = q;
    let a = from === Infinity ? 1e6 : from, b = a;
    if (from !== Infinity) { while (free(b + 0.4)) b += 0.4; while (free(a - 0.4)) a -= 0.4; }
    left.push(b);
    right.push(-a);
  }
  // That ink has to hang together with the stroke, or the end would jump over to a neighbour.
  let a = n >> 1, b = a;
  if (past[a]) return null;
  while (a > 0 && !past[a - 1]) a--;
  while (b < n - 1 && !past[b + 1]) b++;
  const joined = (i: number, j: number) => -right[i] < left[j] + 0.5 && left[i] > -right[j] - 0.5 && left[i] + right[i] > 0.8;
  while (a > 0 && past[a - 1] && joined(a - 1, a)) a--;
  while (b < n - 1 && past[b + 1] && joined(b + 1, b)) b++;
  b++;
  if (b - a < 3) return null;
  const cut = (q: number[], size: number) => (closed ? q : q.slice(a * size, b * size));
  return { mid: cut(p, 2), nor: cut(nor, 2), left: smoothPath(cut(left, 1), 1, 1.2, closed), right: smoothPath(cut(right, 1), 1, 1.2, closed), closed, open: [piece.from.kind !== 'butt', piece.to.kind !== 'butt'], under: [], beneath: [] };
}
