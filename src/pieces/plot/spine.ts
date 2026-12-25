import { fontAt, hash, layoutText, trace } from '../../core';

/**
 * The spine of a letter: the centres of all the largest circles that fit into it, with their radii.
 * Draw every one of those circles and the letter is there, corners and all, without its outline ever being followed.
 */
export interface PlotRib {
  /** x, y, radius, one after another, evenly spaced. */
  path: number[];
  /** Joints at both ends. A ring has the same one twice. */
  a: number;
  b: number;
  length: number;
}
export interface PlotNet {
  joints: number[]; // x, y
  ribs: PlotRib[];
}
/** One line of text, taken apart. Coordinates in raster pixels, y down. */
export interface PlotRow {
  nets: PlotNet[];
  box: [number, number, number, number];
}

const PLOT_EM = 300; // the size letters are measured at

type Ring = { x: Float64Array; y: Float64Array; along: Float64Array; length: number; id: number };

/** Walk an outline in small steps, without skipping its corners. */
function plotRing(p: number[], step: number, id: number): Ring {
  const n = p.length / 2, X: number[] = [], Y: number[] = [], S: number[] = [];
  let length = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, dx = p[j * 2] - p[i * 2], dy = p[j * 2 + 1] - p[i * 2 + 1], side = Math.hypot(dx, dy);
    const cuts = Math.max(1, Math.round(side / step));
    for (let c = 0; c < cuts; c++) {
      const s = length + (side * c) / cuts;
      if (S.length && s - S[S.length - 1] < 0.7) continue;
      // A breath of noise keeps four points from ever lying on one circle.
      X.push(p[i * 2] + (dx * c) / cuts + (hash(S.length, id, 1) - 0.5) * 2e-3);
      Y.push(p[i * 2 + 1] + (dy * c) / cuts + (hash(S.length, id, 2) - 0.5) * 2e-3);
      S.push(s);
    }
    length += side;
  }
  return { x: Float64Array.from(X), y: Float64Array.from(Y), along: Float64Array.from(S), length, id };
}

/** Delaunay triangles by a sweep from left to right: a triangle is finished once the sweep has left its circle. */
function plotTriangles(px: Float64Array, py: Float64Array): number[] {
  const n = px.length;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => px[a] - px[b]);
  let lx = Infinity, ly = Infinity, hx = -Infinity, hy = -Infinity;
  for (let i = 0; i < n; i++) { lx = Math.min(lx, px[i]); hx = Math.max(hx, px[i]); ly = Math.min(ly, py[i]); hy = Math.max(hy, py[i]); }
  const span = Math.max(hx - lx, hy - ly, 1) * 30, mx = (lx + hx) / 2, my = (ly + hy) / 2;
  const X = [...px, mx - span, mx, mx + span], Y = [...py, my - span, my + span, my - span * 0.9];
  type Tri = { a: number; b: number; c: number; x: number; y: number; r: number };
  const round = (a: number, b: number, c: number): Tri => {
    const bx = X[b] - X[a], by = Y[b] - Y[a], cx = X[c] - X[a], cy = Y[c] - Y[a];
    const d = 2 * (bx * cy - by * cx) || 1e-12, bb = bx * bx + by * by, cc = cx * cx + cy * cy;
    const ux = (cy * bb - by * cc) / d, uy = (bx * cc - cx * bb) / d;
    return { a, b, c, x: X[a] + ux, y: Y[a] + uy, r: ux * ux + uy * uy };
  };
  let open: Tri[] = [round(n, n + 1, n + 2)];
  const out: number[] = [];
  const edges = new Map<number, [number, number]>();
  const M = n + 3;
  const flip = (a: number, b: number) => {
    const k = a < b ? a * M + b : b * M + a;
    if (edges.has(k)) edges.delete(k); else edges.set(k, [a, b]);
  };
  for (const i of order) {
    edges.clear();
    const keep: Tri[] = [];
    for (const t of open) {
      const dx = X[i] - t.x, dy = Y[i] - t.y;
      if (dx > 0 && dx * dx > t.r) { if (t.a < n && t.b < n && t.c < n) out.push(t.a, t.b, t.c); continue; }
      if (dx * dx + dy * dy < t.r) { flip(t.a, t.b); flip(t.b, t.c); flip(t.c, t.a); } else keep.push(t);
    }
    for (const [a, b] of edges.values()) keep.push(round(a, b, i));
    open = keep;
  }
  for (const t of open) if (t.a < n && t.b < n && t.c < n) out.push(t.a, t.b, t.c);
  return out;
}

/** Is a point in the ink? Counts crossings over all outlines of the letter. */
const plotInside = (rings: Ring[], x: number, y: number) => {
  let odd = false;
  for (const { x: X, y: Y } of rings) for (let i = 0, j = X.length - 1; i < X.length; j = i++) {
    if (Y[i] > y !== Y[j] > y && x < ((X[j] - X[i]) * (y - Y[i])) / (Y[j] - Y[i]) + X[i]) odd = !odd;
  }
  return odd;
};

/** Distance from a point to the nearest outline. */
const plotRoom = (rings: Ring[], x: number, y: number) => {
  let best = Infinity;
  for (const { x: X, y: Y } of rings) for (let i = 0, j = X.length - 1; i < X.length; j = i++) {
    const ex = X[i] - X[j], ey = Y[i] - Y[j], qx = x - X[j], qy = y - Y[j];
    const f = Math.max(0, Math.min(1, (qx * ex + qy * ey) / (ex * ex + ey * ey || 1)));
    const dx = qx - ex * f, dy = qy - ey * f;
    best = Math.min(best, dx * dx + dy * dy);
  }
  return Math.sqrt(best);
};

/** The spine of one connected piece of ink: its outer outline and its counters. */
function plotSpine(rings: Ring[]): PlotNet[] {
  const from: number[] = [], total = rings.reduce((n, r) => n + r.x.length, 0);
  const px = new Float64Array(total), py = new Float64Array(total), owner = new Int32Array(total), along = new Float64Array(total);
  let k = 0;
  rings.forEach((r, i) => { from.push(k); px.set(r.x, k); py.set(r.y, k); along.set(r.along, k); owner.fill(i, k, k + r.x.length); k += r.x.length; });
  /** Do these two outline points hold a circle between them that means something, or are they just neighbours on a curve? */
  const across = (p: number, q: number) => {
    if (owner[p] !== owner[q]) return true;
    const L = rings[owner[p]].length, d = Math.abs(along[p] - along[q]), arc = Math.min(d, L - d);
    return arc > 5 && arc > 1.13 * Math.hypot(px[p] - px[q], py[p] - py[q]);
  };
  const tris = plotTriangles(px, py), n = tris.length / 3;
  const cx = new Float64Array(n), cy = new Float64Array(n), cr = new Float64Array(n), good = new Uint8Array(n);
  let widest = -1;
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [tris[i * 3], tris[i * 3 + 1], tris[i * 3 + 2]];
    if (!plotInside(rings, (px[a] + px[b] + px[c]) / 3, (py[a] + py[b] + py[c]) / 3)) continue;
    const bx = px[b] - px[a], by = py[b] - py[a], ex = px[c] - px[a], ey = py[c] - py[a];
    const d = 2 * (bx * ey - by * ex) || 1e-12, bb = bx * bx + by * by, cc = ex * ex + ey * ey;
    const ux = (ey * bb - by * cc) / d, uy = (bx * cc - ex * bb) / d;
    cx[i] = px[a] + ux; cy[i] = py[a] + uy; cr[i] = Math.hypot(ux, uy);
    good[i] = 1;
    if (widest < 0 || cr[i] > cr[widest]) widest = i;
  }
  if (widest < 0) return [];
  // Circles of neighbouring triangles follow one another along the spine.
  const links: number[][] = Array.from({ length: n }, () => []);
  const seen = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    if (!good[i]) continue;
    for (let e = 0; e < 3; e++) {
      const p = tris[i * 3 + e], q = tris[i * 3 + ((e + 1) % 3)], key = Math.min(p, q) * total + Math.max(p, q);
      const j = seen.get(key);
      if (j === undefined) seen.set(key, i);
      else if (across(p, q)) { links[i].push(j); links[j].push(i); }
    }
  }
  const cut = (i: number, j: number) => { links[i].splice(links[i].indexOf(j), 1); links[j].splice(links[j].indexOf(i), 1); };
  // Twigs whose circles are already covered by the branch they grow from say nothing about the shape.
  for (let round = 0; round < 6; round++) {
    let gone = 0;
    for (let i = 0; i < n; i++) {
      if (links[i].length !== 1) continue;
      let at = i, prev = -1, len = 0;
      const walk = [i];
      while (links[at].length <= 2) {
        const next = links[at].find((j) => j !== prev);
        if (next === undefined) break;
        len += Math.hypot(cx[next] - cx[at], cy[next] - cy[at]);
        prev = at; at = next;
        walk.push(at);
        if (walk.length > n) break;
      }
      if (links[at].length < 3 || len + cr[i] - cr[at] > 0.09 * cr[at] + 0.6) continue;
      for (let w = 0; w + 1 < walk.length; w++) cut(walk[w], walk[w + 1]);
      gone++;
    }
    if (!gone) break;
  }

  /* Chains between joints become ribs. */
  const nets: PlotNet[] = [];
  const done = new Uint8Array(n);
  const rib = (walk: number[], a: number, b: number): PlotRib | null => {
    const path = plotEven(walk.map((i) => [cx[i], cy[i]]), a === b);
    if (!path) return null;
    const out: number[] = [];
    let length = 0;
    for (let i = 0; i < path.length; i++) {
      const [x, y] = path[i];
      if (i) length += Math.hypot(x - path[i - 1][0], y - path[i - 1][1]);
      out.push(x, y, plotRoom(rings, x, y));
    }
    return { path: out, a, b, length };
  };
  for (let s = 0; s < n; s++) {
    if (!good[s] || done[s] || !links[s].length) continue;
    const all = [s];
    done[s] = 1;
    for (let q = 0; q < all.length; q++) for (const j of links[all[q]]) if (!done[j]) { done[j] = 1; all.push(j); }
    const net: PlotNet = { joints: [], ribs: [] };
    let heads = all.filter((i) => links[i].length !== 2);
    if (!heads.length) heads = [all[0]];
    const name = new Map(heads.map((i, k) => [i, k]));
    heads.forEach((i) => net.joints.push(cx[i], cy[i]));
    const used = new Set<number>();
    for (const h of heads) for (const first of links[h]) {
      if (used.has(h * n + first)) continue;
      const walk = [h, first];
      used.add(h * n + first);
      while (!name.has(walk[walk.length - 1])) {
        const at = walk[walk.length - 1], prev = walk[walk.length - 2];
        walk.push(links[at][0] === prev ? links[at][1] : links[at][0]);
      }
      used.add(walk[walk.length - 1] * n + walk[walk.length - 2]);
      const r = rib(walk, name.get(h)!, name.get(walk[walk.length - 1])!);
      if (r) net.ribs.push(r);
    }
    if (net.ribs.reduce((sum, r) => sum + r.length, 0) > 4) nets.push(net);
  }
  if (!nets.length) {
    // A round dot has one centre and nothing to walk along. Loops of half its size, once round, fill it like a rosette.
    const x = cx[widest], y = cy[widest], half = plotRoom(rings, x, y) / 2, path: number[] = [];
    for (let i = 0; i <= 48; i++) path.push(x - Math.cos((i / 24) * Math.PI) * half, y - Math.sin((i / 24) * Math.PI) * half, half);
    nets.push({ joints: [x - half, y], ribs: [{ path, a: 0, b: 0, length: 2 * Math.PI * half }] });
  }
  return nets;
}

/** Even steps along a chain of circle centres, with the jitter of the measuring taken out. */
function plotEven(p: number[][], ring: boolean): number[][] | null {
  const sum = [0];
  for (let i = 1; i < p.length; i++) sum.push(sum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const length = sum[sum.length - 1];
  if (length < 0.4) return ring ? null : [p[0], p[p.length - 1]];
  const n = Math.max(2, Math.ceil(length / 2) + 1);
  let out: number[][] = [];
  for (let k = 0, i = 0; k < n; k++) {
    const s = (length * k) / (n - 1);
    while (i < p.length - 2 && sum[i + 1] < s) i++;
    const f = (s - sum[i]) / (sum[i + 1] - sum[i] || 1);
    out.push([p[i][0] + (p[i + 1][0] - p[i][0]) * f, p[i][1] + (p[i + 1][1] - p[i][1]) * f]);
  }
  for (let round = 0; round < 6; round++) {
    out = out.map((q, i) => {
      if (!ring && (!i || i === n - 1)) return q;
      const a = i ? out[i - 1] : out[n - 2], b = i < n - 1 ? out[i + 1] : out[1];
      return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4];
    });
    if (ring) out[n - 1] = out[0];
  }
  return out;
}

const plotShelf = new Map<string, PlotRow | null>();

/** Read one line of text in a font. Nothing in it: null. */
export function plotRead(text: string, font: string, fresh = false): PlotRow | null {
  const key = `${font}|${text}`;
  if (fresh) plotShelf.delete(key);
  const known = plotShelf.get(key);
  if (known !== undefined) return known;
  if (plotShelf.size > 60) plotShelf.clear();
  const row = plotMeasure(text, font);
  plotShelf.set(key, row);
  return row;
}

function plotMeasure(text: string, font: string): PlotRow | null {
  const block = layoutText(text, { font, size: PLOT_EM, tracking: 0.012 });
  if (!block.glyphs.length) return null;
  const pad = PLOT_EM * 0.35, c = document.createElement('canvas');
  // Long lines are read a little smaller, so that the bitmap stays a reasonable size.
  const k = Math.min(1, 6000 / (block.width + pad * 2));
  const w = (c.width = Math.ceil((block.width + pad * 2) * k)), h = (c.height = Math.ceil((block.ascent + block.descent + pad * 2) * k));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.scale(k, k);
  ctx.font = fontAt(font, PLOT_EM);
  for (const g of block.glyphs) ctx.fillText(g.ch, g.x + pad, block.ascent + pad);
  const rgba = ctx.getImageData(0, 0, w, h).data, data = new Uint8ClampedArray(w * h);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
  const lines = trace({ data, width: w, height: h }, 0.2).filter((o) => o.area > 12);
  const rings = lines.map((o, i) => ({ hole: o.hole, area: o.area, ring: plotRing(o.points, 2.6, i) }));
  const outer = rings.filter((r) => !r.hole).sort((a, b) => a.area - b.area);
  if (!outer.length) return null;
  const parts = outer.map((o) => [o.ring]);
  for (const r of rings) if (r.hole) {
    const i = outer.findIndex((o) => o.area > r.area && plotInside([o.ring], r.ring.x[0], r.ring.y[0]));
    if (i >= 0) parts[i].push(r.ring);
  }
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { ring } of outer) for (let i = 0; i < ring.x.length; i++) {
    box[0] = Math.min(box[0], ring.x[i]); box[1] = Math.min(box[1], ring.y[i]);
    box[2] = Math.max(box[2], ring.x[i]); box[3] = Math.max(box[3], ring.y[i]);
  }
  // Left to right, by where the ink begins.
  const nets = parts.map((p) => ({ x: Math.min(...p[0].x), nets: plotSpine(p) })).sort((a, b) => a.x - b.x).flatMap((p) => p.nets);
  return { nets, box };
}
