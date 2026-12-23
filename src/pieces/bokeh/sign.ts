import { distanceField, fitText, fontAt, graphemes, hash, rasterize, type GL, type Raster, type Tex, type TextBlock } from '../../core';

/** One lamp of the sign, in px from the centre of the frame, y up. */
export interface BokehBulb {
  x: number;
  y: number;
  /** Which character it belongs to, and where the switch-on wave finds it (0..1). */
  unit: number;
  order: number;
  /** How far along its stroke it sits (0..1): what a chase runs on. */
  run: number;
  /** 0 = works, 1 = dead, 2 = the one that needs a moment longer than the others. */
  fault: number;
}
export interface BokehSign {
  bulbs: BokehBulb[];
  units: number;
  /** Radius of a lamp and distance between lamps, px. */
  radius: number;
  pitch: number;
  /** Bounds of every line of letters in px, tin included: [left, bottom, right, top]. */
  plots: number[][];
  /** r: iron frame, g: tin letters, b: sockets. Covers more than the frame, so the camera can drift. */
  stuff: Tex | null;
}
export type BokehLay = 'spine' | 'edge' | 'fill';

/** How much wider than the frame the sign's plane is drawn. */
export const BOKEH_MARGIN = 1.2;
const EM = 150; // bitmap em the strokes are analysed at

/** Thin a bitmap to one-pixel strokes (Zhang and Suen, 1984). */
function skeleton(r: Raster): Uint8Array {
  const { width: w, height: h } = r;
  const m = new Uint8Array(w * h);
  for (let i = 0; i < m.length; i++) m[i] = r.data[i] > 127 ? 1 : 0;
  const ring = [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1];
  const drop: number[] = [];
  for (let busy = true; busy;) {
    busy = false;
    for (let pass = 0; pass < 2; pass++) {
      drop.length = 0;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (!m[i]) continue;
          let count = 0;
          let turns = 0;
          for (let k = 0; k < 8; k++) {
            const a = m[i + ring[k]];
            count += a;
            if (!a && m[i + ring[(k + 1) & 7]]) turns++;
          }
          if (count < 2 || count > 6 || turns !== 1) continue;
          const n = m[i - w], e = m[i + 1], s = m[i + w], q = m[i - 1];
          if (pass ? n * e * q || n * s * q : n * e * s || e * s * q) continue;
          drop.push(i);
        }
      }
      for (const i of drop) m[i] = 0;
      busy ||= drop.length > 0;
    }
  }
  return m;
}

/** Follow the skeleton from node to node. Returns polylines in bitmap px; pixels that were left out go to `lost`. */
function strands(r: Raster, d: Float32Array | null, lost: number[] = []): number[][] {
  const { width: w } = r;
  const m = skeleton(r);
  const ring = [-w, 1, w, -1, -w + 1, w + 1, w - 1, -w - 1]; // straight neighbours first
  const near = (i: number) => ring.filter((d) => m[i + d]).map((d) => i + d);
  const degree = new Uint8Array(m.length);
  const nodes: number[] = [];
  for (let i = 0; i < m.length; i++) {
    if (!m[i]) continue;
    degree[i] = near(i).length;
    if (degree[i] !== 2) nodes.push(i);
  }
  const used = new Set<number>();
  const found: { path: number[]; fork: number }[] = [];
  const walk = (from: number, to: number) => {
    const path = [from, to];
    let back = from;
    let here = to;
    used.add(here);
    while (degree[here] === 2) {
      const next = near(here).find((i) => i !== back && (!used.has(i) || degree[i] !== 2));
      if (next === undefined) break;
      back = here;
      here = next;
      path.push(here);
      if (degree[here] !== 2) break;
      used.add(here);
    }
    const free = degree[from] === 1 || degree[here] === 1;
    const inner = degree[from] > 2 || degree[here] > 2;
    if (path.length < 4 && inner && !free) { lost.push(...path); return; }
    found.push({ path, fork: free && inner ? (degree[from] > 2 ? from : here) : -1 });
  };
  for (const n of nodes) {
    if (!degree[n]) { found.push({ path: [n], fork: -1 }); continue; }
    for (const i of near(n)) if (degree[i] === 2 ? !used.has(i) : i > n) walk(n, i);
  }
  for (let i = 0; i < m.length; i++) if (m[i] && degree[i] === 2 && !used.has(i)) { used.add(i); walk(i, near(i)[0]); }
  // A stroke ends in a small fork that points at its two corners: drop both prongs. A single short whisker
  // is a bump, unless it is longer than the stroke is wide; then it is a foot.
  const half = (i: number) => (d ? -d[i] : EM * 0.05);
  const beside = (a: number, b: number) => Math.abs(a % w - b % w) < 4 && Math.abs(((a / w) | 0) - ((b / w) | 0)) < 4;
  const kept = found.filter((s) => {
    if (s.fork < 0 || s.path.length > half(s.fork) * 2.8) return true;
    const twins = found.filter((q) => q.fork >= 0 && beside(q.fork, s.fork) && q.path.length <= half(q.fork) * 2.8).length;
    const keep = twins < 2 && s.path.length > half(s.fork) * 1.05;
    if (!keep) lost.push(...s.path);
    return keep;
  });
  return kept.map((s) => s.path.flatMap((i) => [i % w + 0.5, ((i / w) | 0) + 0.5]));
}

/** The deepest point of every separate piece of ink: each dot and stroke that stands alone. */
function islands(d: Float32Array, w: number): number[] {
  const seen = new Uint8Array(d.length);
  const out: number[] = [];
  for (let s = 0; s < d.length; s++) {
    if (seen[s] || d[s] >= 0) continue;
    const queue = [s];
    seen[s] = 1;
    let best = s;
    for (let i = queue.pop(); i !== undefined; i = queue.pop()) {
      if (d[i] < d[best]) best = i;
      for (const k of [i - 1, i + 1, i - w, i + w]) if (d[k] < 0 && !seen[k]) { seen[k] = 1; queue.push(k); }
    }
    out.push(best);
  }
  return out;
}

/** Lamps for one character as [x, y, run, …] in bitmap px, evenly spaced. */
function seats(r: Raster, lay: BokehLay, gap: number): number[] {
  const out: number[] = [];
  // Lamps are screwed in by hand: where two rows meet, the later one gives way.
  const place = (x: number, y: number, room: number, run = 0.5) => {
    for (let i = 0; i < out.length; i += 3) if ((out[i] - x) ** 2 + (out[i + 1] - y) ** 2 < room * room) return;
    out.push(x, y, run);
  };
  const along = (line: number[], room: number) => {
    // Average neighbours: thinning leaves stairs, a sign maker does not.
    const n = line.length / 2;
    const p = line.slice();
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 2; i < n * 2 - 2; i++) p[i] = (p[i - 2] + 2 * p[i] + p[i + 2]) / 4;
    }
    let length = 0;
    for (let i = 2; i < p.length; i += 2) length += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    const count = Math.max(1, Math.round(length / gap));
    const step = length / count;
    let want = 0;
    let gone = 0;
    place(p[0], p[1], room, 0);
    for (let i = 2; i < p.length; i += 2) {
      const d = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      while (d > 0 && want + step <= gone + d + 1e-6) {
        want += step;
        const k = (want - gone) / d;
        place(p[i - 2] + (p[i] - p[i - 2]) * k, p[i - 1] + (p[i + 1] - p[i - 1]) * k, room, want / length);
      }
      gone += d;
    }
  };
  const d = distanceField(r);
  const alone = islands(d, r.width);
  const finish = () => {
    // A full stop is smaller than the row that would have run through it. It gets its lamp all the same.
    for (const i of alone) {
      const x = i % r.width + 0.5, y = ((i / r.width) | 0) + 0.5;
      place(x, y, Math.max(gap * 0.6, -d[i] * 1.6));
    }
    return out;
  };
  /* One row down the middle of every stroke. */
  const spine = (room: number) => {
    const lost: number[] = [];
    const lines = strands(r, d, lost).sort((a, b) => b.length - a.length);
    // Thinning eats the ends of strokes. Walk each free end on, straight, until the edge is near.
    const joined = (x: number, y: number) => lines.filter((l) => Math.hypot(l[0] - x, l[1] - y) < 3 || Math.hypot(l[l.length - 2] - x, l[l.length - 1] - y) < 3).length > 1;
    const reach = (l: number[]) => {
      const n = l.length / 2;
      const x = l[n * 2 - 2], y = l[n * 2 - 1];
      if (n < 4 || joined(x, y)) return;
      // A skeleton that runs into a corner bends there: leave that bit out, and aim along what is before it.
      const deep = (i: number) => -d[(l[i * 2 + 1] | 0) * r.width + (l[i * 2] | 0)];
      const wide = Math.max(3, Math.round(deep(n >> 1)));
      const keep = deep(n - 1) > wide * 0.9 ? n : Math.max(2, n - Math.min(wide, n >> 1));
      const back = Math.max(0, keep - 1 - wide * 2);
      let ux = l[keep * 2 - 2] - l[back * 2], uy = l[keep * 2 - 1] - l[back * 2 + 1];
      const long = Math.hypot(ux, uy);
      if (long < 1) return;
      ux /= long; uy /= long;
      if (Math.abs(ux) < 0.2) { ux = 0; uy = Math.sign(uy); } else if (Math.abs(uy) < 0.2) { uy = 0; ux = Math.sign(ux); }
      l.length = keep * 2;
      let px = l[l.length - 2], py = l[l.length - 1];
      for (let i = 0; i < EM * 0.3; i++) {
        px += ux; py += uy;
        if (px < 0 || py < 0 || px >= r.width || py >= r.height || d[(py | 0) * r.width + (px | 0)] > -gap * 0.42) break;
        l.push(px, py);
      }
    };
    const flip = (l: number[]) => { const o: number[] = []; for (let i = l.length - 2; i >= 0; i -= 2) o.push(l[i], l[i + 1]); return o; };
    lines.map((l) => { const a = l.slice(); reach(a); const b = flip(a); reach(b); return b; }).forEach((l) => along(l, joined(l[0], l[1]) && joined(l[l.length - 2], l[l.length - 1]) ? room : gap * 0.86));
    // Whatever was left out but is too far from any lamp was a stroke after all: a dot, an accent, the bar of a t.
    lost.filter((i) => d[i] < -gap * 0.42).sort((a, b) => d[a] - d[b] || a - b).forEach((i) => place(i % r.width + 0.5, ((i / r.width) | 0) + 0.5, gap * 0.92));
  };
  if (lay === 'spine') {
    spine(gap * 0.62);
    return finish();
  }
  const inset = Math.max(1.5, gap * 0.34);
  const { width: w, height: h } = r;
  if (lay === 'fill') {
    const row = gap * 0.866;
    for (let k = 0, y = row / 2; y < h; y += row, k++) for (let x = (k & 1) * gap * 0.5; x < w; x += gap) if (d[(y | 0) * w + (x | 0)] < -inset * 0.8) place(x, y, 0, (x / w + y / h) / 2);
    spine(gap * 0.9); // strokes too thin for the grid still get a row
    return finish();
  }
  // Edge: the skeleton of a thin band that follows the outline just inside it.
  const band = new Uint8ClampedArray(w * h);
  for (let i = 0; i < band.length; i++) band[i] = Math.abs(d[i] + inset) < 1.6 ? 255 : 0;
  strands({ ...r, data: band }, null).sort((a, b) => b.length - a.length).forEach((s) => along(s, gap * 0.62));
  return finish();
}

/** Full-width marks leave half their box empty. Centre every line by its words and let the marks hang out half way. */
function hang(block: TextBlock, rasters: Raster[]) {
  const k = block.size / EM;
  const mark = /[\u3000-\u303f\uff00-\uff0f\uff1a-\uff20!?,.:;…—]/;
  const middle = block.width / 2;
  for (const l of block.lines) {
    const span = (from: number, to: number) => {
      const a = block.glyphs[from], b = block.glyphs[to - 1];
      return (a.x - (rasters[from].ox - 3) * k + b.x + (rasters[to - 1].width - rasters[to - 1].ox - 3) * k) / 2;
    };
    if (l.to <= l.from) continue;
    let from = l.from, to = l.to;
    while (to - from > 1 && mark.test(block.glyphs[to - 1].ch)) to--;
    while (to - from > 1 && mark.test(block.glyphs[from].ch)) from++;
    const shift = middle - (span(from, to) + span(l.from, l.to)) / 2;
    l.x += shift;
    for (let i = l.from; i < l.to; i++) block.glyphs[i].x += shift;
  }
}

/** Turn text into a rooftop sign: tin letters, an iron frame, and a lamp every few centimetres. */
export function buildBokehSign(
  g: GL, source: string, font: string, lay: BokehLay, spacing: number, seed: number,
  stage: { width: number; height: number; centre: number; box: [number, number] }, old: Tex | null,
): BokehSign {
  const { width: W, height: H } = stage;
  if (old) g.gl.deleteTexture(old.tex);
  const clean = source.trim();
  if (!graphemes(clean).length) return { bulbs: [], units: 1, radius: 1, pitch: 1, plots: [], stuff: null };
  // Capitals have nothing below the line, so their rows can stand closer.
  const leading = /[\u2e80-\uffff]/.test(clean) ? 1.08 : /[a-z]/.test(clean) ? 1 : 0.84;
  // Try it wrapped and on one line. The metrics only give a first guess: the ink decides how large it can get.
  const trials = [false, true].map((wrap) => {
    const block = fitText(clean, { font, leading, align: 'center', tracking: 0.02 }, { width: stage.box[0], height: stage.box[1] * 1.25, wrap });
    const rasters = block.glyphs.map((q) => rasterize(q.ch, font, EM, 3));
    hang(block, rasters);
    const e = block.size / EM;
    const row = (from: number, to: number) => {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let i = from; i < to; i++) {
        const q = block.glyphs[i], r = rasters[i];
        x0 = Math.min(x0, q.x - (r.ox - 3) * e); x1 = Math.max(x1, q.x + (r.width - r.ox - 3) * e);
        y0 = Math.min(y0, q.y - (r.oy - 3) * e); y1 = Math.max(y1, q.y + (r.height - r.oy - 3) * e);
      }
      return [x0, y0, x1, y1];
    };
    const ink = row(0, block.glyphs.length);
    const lines = block.lines.filter((l) => l.to > l.from);
    const grow = Math.min(stage.box[0] / (ink[2] - ink[0]), (stage.box[1] * (lines.length > 1 ? 1.13 : 1)) / (ink[3] - ink[1]));
    const lone = lines.length > 1 && lines.some((l) => l.to - l.from === 1);
    return { block, rasters, ink, plots: lines.map((l) => row(l.from, l.to)), grow, worth: block.size * grow * (lone ? 0.75 : 1) };
  });
  const { block, rasters, ink, plots, grow } = trials[0].worth >= trials[1].worth * 0.95 ? trials[0] : trials[1];
  for (const q of [...block.glyphs, ...block.lines]) { q.x *= grow; q.y *= grow; }
  block.ascent *= grow;
  const [x0, y0, x1, y1] = ink.map((v) => v * grow);
  const px = block.size * grow;
  const k = px / EM;
  const pitch = Math.max(spacing * px, Math.min(W, H) * 0.0085);
  const midX = (x0 + x1) / 2;
  const midY = (y0 + y1) / 2;
  const cache = new Map<string, number[]>();
  const bulbs: BokehBulb[] = [];
  block.glyphs.forEach((q, u) => {
    const r = rasters[u];
    let s = cache.get(q.ch);
    if (!s) cache.set(q.ch, s = seats(r, lay, pitch / k));
    for (let i = 0; i < s.length; i += 3) {
      bulbs.push({
        x: q.x + (s[i] - r.ox) * k - midX, y: midY - (q.y + (s[i + 1] - r.oy) * k) + stage.centre,
        unit: u, order: (s[i] / r.width) * 0.45 + (s[i + 1] / r.height) * 0.35 + hash(i, u, seed + 5) * 0.2,
        run: s[i + 2], fault: 0,
      });
    }
  });
  const units = Math.max(1, block.glyphs.length);
  // A long sign has a dead lamp here and there, never two in one character. A short one is looked after.
  for (let u = 0; u < units - 1; u++) {
    const own = bulbs.filter((b) => b.unit === u);
    if (units > 3 && own.length > 14 && hash(u, 71, seed) < 0.3) own[Math.floor(hash(u, 72, seed) * own.length)].fault = 1;
  }
  // One lamp near the end of the last character misses its cue.
  const last = bulbs.filter((b) => b.unit === bulbs[bulbs.length - 1]?.unit).sort((a, b) => a.order - b.order);
  if (last.length > 3) last[Math.floor(last.length * 0.78)].fault = 2;
  const radius = pitch * 0.34;

  /* ---- what the lamps are screwed to ---- */
  const c = document.createElement('canvas');
  c.width = Math.round(W * BOKEH_MARGIN);
  c.height = Math.round(H * BOKEH_MARGIN);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2 - stage.centre);
  const iw = x1 - x0;
  const ih = y1 - y0;
  const bar = Math.max(1.2, Math.min(W, H) * 0.0042);
  ctx.strokeStyle = '#f00';
  const line = (ax: number, ay: number, bx: number, by: number, w: number) => { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); };
  const wing = Math.min(px * 0.14, W * 0.035);
  const left = -iw / 2 - wing;
  const right = iw / 2 + wing;
  // Rails behind every line of letters, uprights between them.
  for (const l of block.lines) {
    const inkTop = l.y - block.ascent * 0.66 - midY;
    for (const f of [0, 0.74]) line(left, inkTop + block.ascent * f, right, inkTop + block.ascent * f, bar * 1.25);
  }
  const under = ih / 2 + px * 0.1;
  const deep = under + Math.min(px * 0.2, Math.min(W, H) * 0.075);
  const bays = Math.max(4, Math.round((right - left) / (deep - under)));
  const post = (i: number) => left + ((right - left) * i) / bays;
  for (let i = 0; i <= bays; i++) {
    if (i % 3 === 0 || i === bays) line(post(i), -ih / 2 + px * 0.05, post(i), deep, bar);
    if (i < bays) line(post(i), i & 1 ? deep : under, post(i + 1), i & 1 ? under : deep, bar * 0.9);
  }
  line(left, under, right, under, bar * 1.7);
  line(left, deep, right, deep, bar * 1.7);
  // Two ladder legs run down out of the picture.
  for (const side of [-1, 1]) {
    const x = side * (right - left) * 0.36;
    const w = (deep - under) * 0.36;
    line(x - w, deep, x - w, c.height, bar * 1.6);
    line(x + w, deep, x + w, c.height, bar * 1.6);
    for (let y = deep, k = 0; y < c.height; y += w * 2.4, k++) line(x - w, k & 1 ? y : y + w * 2.4, x + w, k & 1 ? y + w * 2.4 : y, bar * 0.8);
  }
  const tin = document.createElement('canvas');
  tin.width = c.width;
  tin.height = c.height;
  const t = tin.getContext('2d')!;
  t.translate(c.width / 2 - midX, c.height / 2 - stage.centre - midY);
  t.font = fontAt(font, px);
  t.lineJoin = 'round';
  t.lineWidth = Math.max(2, px * 0.028);
  for (const q of block.glyphs) { t.strokeText(q.ch, q.x, q.y); t.fillText(q.ch, q.x, q.y); }
  t.setTransform(1, 0, 0, 1, 0, 0);
  t.globalCompositeOperation = 'source-in';
  t.fillStyle = '#0f0';
  t.fillRect(0, 0, c.width, c.height);
  // The letters are boxes. From below, their undersides show, drawn towards the vanishing point.
  const side = document.createElement('canvas');
  side.width = c.width;
  side.height = c.height;
  const s = side.getContext('2d')!;
  s.drawImage(tin, 0, 0);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = '#f0f';
  s.fillRect(0, 0, c.width, c.height);
  const thick = Math.max(2, px * 0.045);
  for (let i = thick; i > 0; i -= 1) {
    const k = 1 - (i / thick) * 0.012;
    ctx.drawImage(side, (-c.width / 2) * k, (-c.height / 2 + stage.centre) * k + i, c.width * k, c.height * k);
  }
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(tin, -c.width / 2, -c.height / 2 + stage.centre);
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(tin, -c.width / 2, -c.height / 2 + stage.centre);
  ctx.fillStyle = '#00f';
  for (const b of bulbs) {
    ctx.beginPath();
    ctx.arc(b.x, stage.centre - b.y, radius * 1.45, 0, 7);
    ctx.fill();
  }
  return {
    bulbs, units, radius, pitch,
    plots: plots.map(([l, t, r, b]) => [l * grow - midX, midY - b * grow + stage.centre, r * grow - midX, midY - t * grow + stage.centre]),
    stuff: g.texture(c, { mipmap: true, flip: true }),
  };
}
