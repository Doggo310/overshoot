import { clamp, distanceField, isCjk, measurer, rasterize, trace } from '../../core';
import { redlineLetter } from './letters';

/**
 * Handwriting without stroke data. A glyph of a pen-like font is thinned to its centre line, the
 * line is cut and joined into strokes the way a hand would make them, and the strokes are put in
 * writing order. What comes out is a set of paths for the pencil to follow, not a picture of a font.
 */
export interface RedlineGlyph {
  /** Each stroke as x, y, thickness, … in em, baseline at 0. Thickness is relative to the glyph's mean. */
  strokes: number[][];
  /** Advance width in em. */
  w: number;
  /** Written by the built-in hand, which leans and joins its letters. */
  own?: boolean;
}

const REDLINE_EM = 84; // raster size used for thinning
const redlineGlyphs = new Map<string, RedlineGlyph>();

type RedlineNode = { x: number; y: number; end: boolean; dot?: boolean }; // dot: nothing else is attached
type RedlineEdge = { a: number; b: number; pts: number[]; dead?: boolean }; // pts: x, y pairs

/** Guo–Hall thinning, in place: what is left is one pixel wide and still connected. */
function redlineThin(m: Uint8Array, w: number, h: number) {
  const kill: number[] = [];
  let pass = 0;
  let idle = 0;
  while (idle < 2 && pass < 200) {
    kill.length = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (!m[i]) continue;
        const p2 = m[i - w], p3 = m[i - w + 1], p4 = m[i + 1], p5 = m[i + w + 1], p6 = m[i + w], p7 = m[i + w - 1], p8 = m[i - 1], p9 = m[i - w - 1];
        const c = ((p2 ^ 1) & (p3 | p4)) + ((p4 ^ 1) & (p5 | p6)) + ((p6 ^ 1) & (p7 | p8)) + ((p8 ^ 1) & (p9 | p2));
        if (c !== 1) continue;
        const n = Math.min((p9 | p2) + (p3 | p4) + (p5 | p6) + (p7 | p8), (p2 | p3) + (p4 | p5) + (p6 | p7) + (p8 | p9));
        if (n < 2 || n > 3) continue;
        const e = pass % 2 ? (p6 | p7 | (p9 ^ 1)) & p8 : (p2 | p3 | (p5 ^ 1)) & p4; // alternate sides
        if (!e) kill.push(i);
      }
    }
    for (const i of kill) m[i] = 0;
    idle = kill.length ? 0 : idle + 1;
    pass++;
  }
}

function redlineGraph(m: Uint8Array, w: number, thick: (x: number, y: number) => number) {
  const around = [-w, 1, w, -1, -w + 1, w + 1, w - 1, -w - 1];
  const lit: number[] = [];
  for (let i = 0; i < m.length; i++) if (m[i]) lit.push(i);
  const degree = (i: number) => around.reduce((n, d) => n + m[i + d], 0);
  const nodes: RedlineNode[] = [];
  const at = new Map<number, number>(); // pixel → node
  for (const i of lit) {
    if (at.has(i)) continue;
    const d = degree(i);
    if (d === 2) continue;
    const id = nodes.length;
    if (d <= 1) { nodes.push({ x: i % w, y: (i / w) | 0, end: true, dot: d === 0 }); at.set(i, id); continue; }
    // A crossing is often several touching pixels: treat the cluster as one node.
    const group = [i];
    at.set(i, id);
    for (let k = 0; k < group.length; k++) for (const o of around) { const q = group[k] + o; if (m[q] && !at.has(q) && degree(q) > 2) { at.set(q, id); group.push(q); } }
    nodes.push({ x: group.reduce((s, q) => s + (q % w), 0) / group.length, y: group.reduce((s, q) => s + ((q / w) | 0), 0) / group.length, end: false });
  }
  const seen = new Uint8Array(m.length);
  const edges: RedlineEdge[] = [];
  const walk = (from: number, first: number, home: number): RedlineEdge => {
    const pts: number[] = [];
    let prev = from;
    let i = first;
    for (;;) {
      const n = at.get(i);
      if (n !== undefined) return { a: home, b: n, pts };
      seen[i] = 1;
      pts.push(i % w, (i / w) | 0);
      let next = -1;
      for (const o of around) {
        const q = i + o;
        if (!m[q] || q === prev || seen[q]) continue;
        const hit = at.get(q);
        if (hit !== undefined && hit === home && pts.length <= 2) continue;
        next = q;
        if (hit !== undefined) break;
        if (Math.abs(o) === 1 || Math.abs(o) === w) break;
      }
      if (next < 0) return { a: home, b: -1, pts };
      prev = i;
      i = next;
    }
  };
  for (const [i, id] of at) {
    for (const o of around) {
      const q = i + o;
      if (!m[q] || seen[q] || at.get(q) === id) continue;
      if (at.has(q)) { if (at.get(q)! > id) edges.push({ a: id, b: at.get(q)!, pts: [] }); continue; }
      edges.push(walk(i, q, id));
    }
  }
  for (const i of lit) if (!seen[i] && !at.has(i)) edges.push({ ...walk(-1, i, -1), a: -1 }); // plain rings

  // Two T-junctions a stroke's width apart are really one crossing.
  for (const e of edges) {
    if (e.a < 0 || e.b < 0 || e.a === e.b) continue;
    const p = nodes[e.a], q = nodes[e.b];
    if (p.end || q.end || e.pts.length / 2 > thick(p.x, p.y) * 0.9) continue;
    e.dead = true;
    p.x = (p.x + q.x) / 2;
    p.y = (p.y + q.y) / 2;
    const [keep, drop] = [e.a, e.b];
    for (const f of edges) { if (f.a === drop) f.a = keep; if (f.b === drop) f.b = keep; }
  }
  // Two or three pixels on their own are a dot as well.
  for (const e of edges) if (!e.dead && e.a >= 0 && e.b >= 0 && nodes[e.a].end && nodes[e.b].end && e.pts.length <= 6) { e.dead = true; nodes[e.a].dot = true; }
  // Whiskers that thinning leaves on thick corners.
  const count = (n: number) => edges.reduce((s, e) => s + (e.dead ? 0 : +(e.a === n) + +(e.b === n)), 0);
  for (const e of edges) {
    if (e.dead || e.a < 0 || e.b < 0) continue;
    const tip = nodes[e.a].end ? e.a : nodes[e.b].end ? e.b : -1;
    const root = tip === e.a ? e.b : e.a;
    if (tip < 0 || nodes[root].end) continue;
    if (e.pts.length / 2 < thick(nodes[root].x, nodes[root].y) * 0.75 && count(root) > 2) e.dead = true;
  }
  return { nodes, edges: edges.filter((e) => !e.dead && (e.pts.length > 2 || e.a !== e.b)) };
}

/** Join edges that run straight through a crossing. */
function redlineChains(nodes: RedlineNode[], edges: RedlineEdge[]): { pts: number[]; ring: boolean }[] {
  type End = { e: number; side: 0 | 1 };
  const full = edges.map((e) => {
    const pts = e.pts.slice();
    if (e.a >= 0) pts.unshift(nodes[e.a].x, nodes[e.a].y);
    if (e.b >= 0) pts.push(nodes[e.b].x, nodes[e.b].y);
    return pts;
  });
  const dir = ({ e, side }: End): [number, number] => {
    const p = full[e];
    const n = p.length / 2;
    const k = Math.min(n - 1, 9);
    const i = side ? n - 1 : 0;
    const j = side ? n - 1 - k : k;
    const dx = p[j * 2] - p[i * 2], dy = p[j * 2 + 1] - p[i * 2 + 1];
    const l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
  };
  const link = new Map<string, End>();
  const key = (q: End) => `${q.e}:${q.side}`;
  nodes.forEach((_, n) => {
    const ends: End[] = [];
    edges.forEach((e, k) => { if (e.a === n) ends.push({ e: k, side: 0 }); if (e.b === n) ends.push({ e: k, side: 1 }); });
    const pairs: [number, End, End][] = [];
    for (let i = 0; i < ends.length; i++) {
      for (let j = i + 1; j < ends.length; j++) {
        const p = dir(ends[i]), q = dir(ends[j]);
        pairs.push([p[0] * q[0] + p[1] * q[1], ends[i], ends[j]]);
      }
    }
    pairs.sort((p, q) => p[0] - q[0]);
    for (const [dot, p, q] of pairs) {
      if (dot > (ends.length === 2 ? 0.6 : -0.72) || link.has(key(p)) || link.has(key(q))) continue;
      link.set(key(p), q);
      link.set(key(q), p);
    }
  });
  const used = new Uint8Array(edges.length);
  const out: { pts: number[]; ring: boolean }[] = [];
  const follow = (start: End) => {
    const pts: number[] = [];
    let cur = start;
    let ring = false;
    for (;;) {
      if (used[cur.e]) { ring = true; break; }
      used[cur.e] = 1;
      const p = full[cur.e];
      const n = p.length / 2;
      for (let k = pts.length ? 1 : 0; k < n; k++) { const i = cur.side ? n - 1 - k : k; pts.push(p[i * 2], p[i * 2 + 1]); }
      const next = link.get(`${cur.e}:${1 - cur.side}`);
      if (!next) break;
      cur = next;
    }
    out.push({ pts, ring });
  };
  edges.forEach((_, e) => { for (const side of [0, 1] as const) if (!used[e] && !link.has(`${e}:${side}`)) follow({ e, side }); });
  edges.forEach((e, k) => {
    if (used[k]) return;
    follow({ e: k, side: 0 });
    if (e.a < 0) out[out.length - 1].ring = true;
  });
  return out;
}

const redlineReverse = (p: number[]) => { const q: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); return q; };

function redlineSmooth(p: number[], ring: boolean, sigma: number): number[] {
  const n = p.length / 2;
  const r = Math.ceil(sigma * 2.5);
  const out = new Array<number>(p.length);
  for (let i = 0; i < n; i++) {
    // Shrink the window near the ends so strokes keep their length.
    const reach = ring ? r : Math.min(r, i, n - 1 - i);
    let x = 0, y = 0, s = 0;
    for (let k = -reach; k <= reach; k++) {
      const j = ring ? (i + k + n * 4) % n : i + k;
      const w = Math.exp((-k * k) / (2 * sigma * sigma));
      x += p[j * 2] * w;
      y += p[j * 2 + 1] * w;
      s += w;
    }
    out[i * 2] = x / s;
    out[i * 2 + 1] = y / s;
  }
  return out;
}

/** Cut where a Chinese stroke would end, and turn every piece the way it is written: right and down. */
function redlineCut(c: { pts: number[]; ring: boolean }): number[][] {
  let p = redlineSmooth(c.pts, c.ring, 1.6);
  let n = p.length / 2;
  const span = 6;
  if (n < span * 2 + 2) {
    const dx = p[n * 2 - 2] - p[0], dy = p[n * 2 - 1] - p[1];
    return [dx * 0.6 + dy < 0 ? redlineReverse(p) : p];
  }
  if (c.ring) {
    // Open the ring at its top left corner.
    let best = 0;
    for (let i = 1; i < n; i++) if (p[i * 2] + p[i * 2 + 1] < p[best * 2] + p[best * 2 + 1]) best = i;
    p = [...p.slice(best * 2), ...p.slice(0, best * 2 + 2)];
    n = p.length / 2;
  }
  const turn = (i: number) => {
    const a = Math.max(0, i - span), b = Math.min(n - 1, i + span);
    const ux = p[i * 2] - p[a * 2], uy = p[i * 2 + 1] - p[a * 2 + 1], vx = p[b * 2] - p[i * 2], vy = p[b * 2 + 1] - p[i * 2 + 1];
    return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
  };
  const cuts = [0];
  for (let i = span; i < n - span; i++) {
    const t = turn(i);
    if (t < 1) continue;
    let peak = i;
    for (let k = i; k < Math.min(n - span, i + span * 2); k++) if (turn(k) > turn(peak)) peak = k;
    cuts.push(peak);
    i = peak + span;
  }
  cuts.push(n - 1);
  const parts = cuts.slice(1).map((b, k) => p.slice(cuts[k] * 2, b * 2 + 2)).filter((q) => q.length > 4);
  const kind = (q: number[]) => {
    const dx = q[q.length - 2] - q[0], dy = q[q.length - 1] - q[1];
    return { flip: dx * 0.6 + dy < 0, flat: Math.abs(dx) > Math.abs(dy) * 1.6, size: Math.hypot(dx, dy), dx, dy };
  };
  const out: number[][] = [];
  const forward = (list: number[][]) => {
    let cur: number[] | null = null;
    let was = kind(p);
    for (const q of list) {
      const k = kind(q);
      const hook = cur && k.size < 0.2 * REDLINE_EM && k.size < was.size; // 鉤: a short last flick may go anywhere
      if (cur && !k.flip && was.flat !== k.flat) cur.push(...q.slice(2));
      else if (cur && hook && !was.flip) cur.push(...q.slice(2));
      else { cur = k.flip ? null : q.slice(); out.push(k.flip ? redlineReverse(q) : cur!); }
      was = k;
    }
  };
  // Walk the chain in whichever direction agrees with more of its length.
  const against = parts.reduce((s, q) => s + (kind(q).flip ? 1 : -1) * kind(q).size, 0) > 0;
  forward(against ? parts.map(redlineReverse).reverse() : parts);
  return out;
}

/** Left part before right part, top before bottom, and inside a part roughly from the top left. */
function redlineOrder(list: number[][]): number[][] {
  type Item = { p: number[]; x0: number; x1: number; y0: number; y1: number };
  const items: Item[] = list.map((p) => {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    return { p, x0, x1, y0, y1 };
  });
  const cut = (set: Item[], lo: 'x0' | 'y0', hi: 'x1' | 'y1'): [Item[], Item[]] | null => {
    const s = set.slice().sort((a, b) => a[lo] - b[lo]);
    let edge = s[0][hi];
    for (let i = 1; i < s.length; i++) {
      if (s[i][lo] > edge + (lo === 'x0' ? 1 : -1.5)) return [s.slice(0, i), s.slice(i)];
      edge = Math.max(edge, s[i][hi]);
    }
    return null;
  };
  const sort = (set: Item[]): Item[] => {
    if (set.length < 2) return set;
    const c = cut(set, 'x0', 'x1') ?? cut(set, 'y0', 'y1');
    if (c) return [...sort(c[0]), ...sort(c[1])];
    return set.sort((a, b) => a.p[1] + a.p[0] * 0.35 + (a.y0 + a.y1) * 0.3 - (b.p[1] + b.p[0] * 0.35 + (b.y0 + b.y1) * 0.3));
  };
  return sort(items).map((q) => q.p);
}

/** Strokes for one grapheme: Latin letters as the editor writes them, the rest from a pen-like font. */
export function redlineGlyph(ch: string, font: string): RedlineGlyph {
  const id = `${font}\u0000${ch}`;
  const known = redlineGlyphs.get(id);
  if (known) return known;
  const letter = redlineLetter(ch);
  if (letter) { redlineGlyphs.set(id, { ...letter, own: true }); return redlineGlyphs.get(id)!; }
  const r = rasterize(ch, font, REDLINE_EM, 3);
  const { width: w, height: h, data } = r;
  const field = distanceField(r);
  const thick = (x: number, y: number) => Math.max(1, -2 * field[clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)]);
  const picture = /\p{Extended_Pictographic}/u.test(ch);
  let paths: number[][];
  if (picture) {
    // An emoji has no centre line worth following; an editor would draw round it.
    paths = trace(r, 0.8).filter((o) => Math.abs(o.area) > 60).slice(0, 8).map((o) => [...o.points, o.points[0], o.points[1]]);
  } else {
    const m = new Uint8Array(w * h);
    for (let i = 0; i < m.length; i++) m[i] = data[i] > 115 ? 1 : 0;
    redlineThin(m, w, h);
    const g = redlineGraph(m, w, thick);
    const chains = redlineChains(g.nodes, g.edges);
    // A dot thins down to a point: give it a short press of the pencil.
    g.nodes.forEach((q) => { if (q.dot) chains.push({ pts: [-0.3, -0.3, 0, 0.05, 0.25, 0.4].map((v, i) => (i % 2 ? q.y : q.x) + v * thick(q.x, q.y)), ring: false }); });
    const cjk = isCjk(ch);
    paths = chains.flatMap((c) => {
      if (cjk) return redlineCut(c);
      let p = redlineSmooth(c.pts, c.ring, 1.8);
      const n = p.length;
      if (c.ring) {
        // Letters like o start near the top right and go round to the left.
        let best = 0;
        for (let i = 0; i < n; i += 2) if (p[i + 1] - p[i] * 0.5 < p[best + 1] - p[best] * 0.5) best = i;
        p = [...p.slice(best), ...p.slice(0, best + 2)];
        let area = 0;
        for (let i = 0; i < p.length - 2; i += 2) area += p[i] * p[i + 3] - p[i + 2] * p[i + 1];
        return [area > 0 ? redlineReverse(p) : p];
      }
      return [(p[n - 2] - p[0]) * 0.35 + (p[n - 1] - p[1]) < 0 ? redlineReverse(p) : p];
    });
    paths = redlineOrder(paths.filter((p) => p.length > 4));
  }
  let mean = 0;
  let total = 0;
  for (const p of paths) for (let i = 0; i < p.length; i += 2) { mean += thick(p[i], p[i + 1]); total++; }
  mean = mean / Math.max(1, total) || 1;
  const strokes = paths.map((p) => {
    // Every few pixels is enough: the brush draws a smooth curve through the points.
    const n = p.length / 2;
    const step = picture ? 1 : Math.max(1, Math.min(6, (n - 1) / 2));
    const out: number[] = [];
    for (let k = 0; ; k += step) {
      const i = Math.min(n - 1, Math.round(k));
      out.push((p[i * 2] + 0.5 - r.ox) / REDLINE_EM, (p[i * 2 + 1] + 0.5 - r.oy) / REDLINE_EM, picture ? 1 : clamp(thick(p[i * 2], p[i * 2 + 1]) / mean, 0.5, 1.6));
      if (i === n - 1) break;
    }
    return out;
  });
  const made = { strokes, w: measurer(font, 100).measureText(ch).width / 100 };
  redlineGlyphs.set(id, made);
  return made;
}

/** Glyphs are measured from the font: forget them when a web font arrives. */
export const redlineForget = () => redlineGlyphs.clear();
