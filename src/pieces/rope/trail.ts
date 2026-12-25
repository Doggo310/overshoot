import { rasterize, trace } from '../../core';
import type { RopeForm, RopePoint } from './script';

const ropeTrails = new Map<string, RopeForm[]>();

/**
 * A letter the alphabet does not have (Chinese, signs, emoji): thin its ink down to a centre line, straighten that,
 * and walk along all of it without lifting the rope.
 */
export function ropeGlyph(ch: string, font: string): RopeForm[] {
  const key = `${font}|${ch}`;
  let got = ropeTrails.get(key);
  if (!got) ropeTrails.set(key, (got = trailOf(ch, font)));
  return got;
}

function trailOf(ch: string, font: string): RopeForm[] {
  const px = 72, ras = rasterize(ch, font, px, 3), w = ras.width, h = ras.height, on = new Uint8Array(w * h);
  let ink = 0;
  for (let i = 0; i < on.length; i++) if (ras.data[i] > 110) { on[i] = 1; ink++; }
  const wide = 1.4;
  const plain = (at: RopePoint[]): RopeForm[] => [{ from: 'B', to: 'B', cost: 4, square: true, at, wide }, { from: 'T', to: 'T', cost: 4, square: true, at, wide }];
  if (ink < 6) return plain([{ x: 0, y: 0.4 }, { x: wide * 0.5, y: 0.6 }, { x: wide, y: 0.4 }]);
  thin(on, w, h);
  /* ---- nodes and edges of the centre line ---- */
  const around = (p: number) => [p - w, p - w + 1, p + 1, p + w + 1, p + w, p + w - 1, p - 1, p - w - 1].filter((q) => on[q]);
  const knot = (p: number) => {
    const ring = [p - w, p - w + 1, p + 1, p + w + 1, p + w, p + w - 1, p - 1, p - w - 1].map((q) => on[q]);
    let runs = 0;
    for (let k = 0; k < 8; k++) if (ring[k] && !ring[(k + 7) % 8]) runs++;
    return runs !== 2;
  };
  let nodes: { x: number; y: number }[] = [];
  const owner = new Int32Array(w * h).fill(-1);
  for (let p = 0; p < on.length; p++) if (on[p] && owner[p] < 0 && knot(p)) {
    const id = nodes.length, blob = [p];
    owner[p] = id;
    for (let k = 0; k < blob.length; k++) for (const q of around(blob[k])) if (owner[q] < 0 && knot(q)) { owner[q] = id; blob.push(q); }
    nodes.push({ x: blob.reduce((a, q) => a + (q % w), 0) / blob.length, y: blob.reduce((a, q) => a + Math.floor(q / w), 0) / blob.length });
  }
  let edges: { a: number; b: number; path: { x: number; y: number }[] }[] = [];
  const seen = new Uint8Array(w * h);
  const follow = (from: number, first: number) => {
    const path = [nodes[from]];
    let p = first, prev = -1;
    for (let guard = 0; guard < 4000; guard++) {
      seen[p] = 1;
      path.push({ x: p % w, y: Math.floor(p / w) });
      const next = around(p).filter((q) => q !== prev && !seen[q]), end = next.find((q) => owner[q] >= 0 && (owner[q] !== from || path.length > 4));
      if (end !== undefined) { path.push(nodes[owner[end]]); edges.push({ a: from, b: owner[end], path }); return; }
      const go = next.filter((q) => owner[q] < 0)[0];
      if (go === undefined) { nodes.push(path[path.length - 1]); edges.push({ a: from, b: nodes.length - 1, path }); return; }
      prev = p; p = go;
    }
  };
  for (let p = 0; p < on.length; p++) if (on[p] && owner[p] >= 0) for (const q of around(p)) if (owner[q] < 0 && !seen[q]) follow(owner[p], q);
  for (let p = 0; p < on.length; p++) if (on[p] && owner[p] < 0 && !seen[p]) { nodes.push({ x: p % w, y: Math.floor(p / w) }); owner[p] = nodes.length - 1; const q = around(p)[0]; if (q !== undefined) follow(nodes.length - 1, q); }
  /* spurs left by the thinning */
  const span = (e: { path: { x: number; y: number }[] }) => { let l = 0; for (let k = 1; k < e.path.length; k++) l += Math.hypot(e.path[k].x - e.path[k - 1].x, e.path[k].y - e.path[k - 1].y); return l; };
  const deg = () => { const d = new Array(nodes.length).fill(0); for (const e of edges) { d[e.a]++; d[e.b]++; } return d; };
  let d = deg();
  edges = edges.filter((e) => !(span(e) < 7 && (d[e.a] === 1) !== (d[e.b] === 1)));
  /* nodes that lie close together become one: ropes are thick */
  const root = nodes.map((_, i) => i), find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
  for (const e of edges) if (e.a !== e.b && span(e) < 8) root[find(e.a)] = find(e.b);
  const sum = nodes.map(() => [0, 0, 0]);
  nodes.forEach((p, i) => { const s = sum[find(i)]; s[0] += p.x; s[1] += p.y; s[2]++; });
  nodes = nodes.map((_, i) => { const s = sum[find(i)]; return { x: s[0] / s[2], y: s[1] / s[2] }; });
  edges = edges.map((e) => ({ a: find(e.a), b: find(e.b), path: straighten([nodes[find(e.a)], ...e.path.slice(1, -1), nodes[find(e.b)]], 2.6) })).filter((e) => e.a !== e.b || span(e) > 14);
  if (!edges.length) { const p = nodes[0] ?? { x: w / 2, y: h / 2 }; edges = [{ a: 0, b: 0, path: [p, { x: p.x + 4, y: p.y }] }]; }

  /* a solid shape has no centre line worth the name: lay the rope along its edge */
  let laid = 0;
  for (const e of edges) laid += span(e);
  if (ink / laid > px * 0.24) {
    const edge = trace(ras, 1.4).sort((a, b) => b.area - a.area)[0];
    if (edge) {
      const ring = Array.from({ length: edge.points.length / 2 }, (_, i) => ({ x: edge.points[i * 2], y: edge.points[i * 2 + 1] }));
      const low = ring.reduce((a, p, i) => (p.y > ring[a].y ? i : a), 0), path = [...ring.slice(low), ...ring.slice(0, low + 1)];
      nodes = [path[0]];
      edges = [{ a: 0, b: 0, path }];
    }
  }

  /* ---- one walk over everything: strokes first, back over a stroke only when stuck, a leap between parts ---- */
  const used = edges.map(() => false), out: RopePoint[] = [];
  const links = (i: number) => edges.map((e, k) => ({ e, k })).filter(({ e }) => e.a === i || e.b === i);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const e of edges) for (const p of e.path) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const alive = [...new Set(edges.flatMap((e) => [e.a, e.b]))];
  let at = alive.reduce((a, b) => (nodes[a].x * 1.2 - nodes[a].y < nodes[b].x * 1.2 - nodes[b].y ? a : b));
  const put = (list: { x: number; y: number }[]) => { for (const p of list) out.push({ x: p.x, y: p.y }); };
  put([nodes[at]]);
  for (let left = edges.length; left > 0;) {
    const here = links(at).filter(({ k }) => !used[k]);
    if (here.length) {
      /* dead ends first, so that the way back is short */
      d = nodes.map(() => 0);
      edges.forEach((e, k) => { if (!used[k]) { d[e.a]++; d[e.b]++; } });
      here.sort((p, q) => { const f = (z: typeof p) => (d[z.e.a === at ? z.e.b : z.e.a] === 1 ? 0 : 1) * 1000 + span(z.e); return f(p) - f(q); });
      const { e, k } = here[0], ahead = e.a === at;
      put(ahead ? e.path.slice(1) : e.path.slice(0, -1).reverse());
      used[k] = true; left--;
      at = ahead ? e.b : e.a;
      continue;
    }
    /* the nearest place with something left to lay, along the strokes if there is a way, straight across otherwise */
    const cost = nodes.map(() => 1e9), from = nodes.map(() => -1), open = new Set(alive);
    cost[at] = 0;
    let goal = -1;
    while (open.size) {
      let i = -1;
      for (const q of open) if (i < 0 || cost[q] < cost[i]) i = q;
      if (cost[i] >= 1e9) break;
      open.delete(i);
      if (links(i).some(({ k }) => !used[k])) { goal = i; break; }
      for (const { e, k } of links(i)) { const j = e.a === i ? e.b : e.a, c = cost[i] + span(e); if (c < cost[j]) { cost[j] = c; from[j] = k; } }
    }
    if (goal >= 0) {
      const legs: { x: number; y: number }[][] = [];
      for (let i = goal; i !== at;) { const e = edges[from[i]], ahead = e.b === i; legs.unshift(ahead ? e.path.slice(1) : e.path.slice(0, -1).reverse()); i = ahead ? e.a : e.b; }
      legs.forEach(put);
      at = goal;
    } else {
      const rest = alive.filter((i) => links(i).some(({ k }) => !used[k]));
      at = rest.reduce((a, b) => (Math.hypot(nodes[a].x - nodes[at].x, nodes[a].y - nodes[at].y) < Math.hypot(nodes[b].x - nodes[at].x, nodes[b].y - nodes[at].y) ? a : b));
      put([nodes[at]]);
    }
  }
  const k = Math.max(x1 - x0, (y1 - y0) * 0.92, 20), W = Math.max(0.25, ((x1 - x0) / k) * 2.5);
  const walk = out.map((p) => ({ x: ((p.x - x0) / k) * 2.5, y: 1 - (p.y - y0 + (k - (y1 - y0)) * 0.2) / k }));
  return [{ from: 'B', to: 'B', cost: 4, square: true, at: walk, wide: W }, { from: 'T', to: 'T', cost: 4, square: true, at: walk, wide: W }];
}

/** Zhang and Suen's thinning. */
function thin(on: Uint8Array, w: number, h: number) {
  for (let again = true; again;) {
    again = false;
    for (let pass = 0; pass < 2; pass++) {
      const drop: number[] = [];
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (!on[p]) continue;
        const a = [on[p - w], on[p - w + 1], on[p + 1], on[p + w + 1], on[p + w], on[p + w - 1], on[p - 1], on[p - w - 1]];
        let b = 0, c = 0;
        for (let k = 0; k < 8; k++) { b += a[k]; if (!a[k] && a[(k + 1) % 8]) c++; }
        if (b < 2 || b > 6 || c !== 1) continue;
        if (pass ? a[0] * a[2] * a[6] === 0 && a[0] * a[4] * a[6] === 0 : a[0] * a[2] * a[4] === 0 && a[2] * a[4] * a[6] === 0) drop.push(p);
      }
      for (const p of drop) on[p] = 0;
      again ||= drop.length > 0;
    }
  }
}

function straighten(p: { x: number; y: number }[], tol: number): { x: number; y: number }[] {
  if (p.length < 3) return p;
  const a = p[0], b = p[p.length - 1], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
  let worst = tol, at = -1;
  for (let i = 1; i < p.length - 1; i++) {
    const e = l > 1e-6 ? Math.abs((p[i].x - a.x) * dy - (p[i].y - a.y) * dx) / l : Math.hypot(p[i].x - a.x, p[i].y - a.y);
    if (e > worst) { worst = e; at = i; }
  }
  return at < 0 ? [a, b] : [...straighten(p.slice(0, at + 1), tol).slice(0, -1), ...straighten(p.slice(at), tol)];
}
