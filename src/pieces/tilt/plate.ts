import { clamp, distanceField, fontAt, graphemes, hash, isCjk, layoutText, measurer, noise1, trace, type TextBlock } from '../../core';

/**
 * The plate: a word milled into it as a shallow pocket, the place of every ball in that pocket, the pile the balls
 * start from, and the way the last one takes. One unit is the radius of a ball; x to the right, y up the plate.
 */
export interface TiltPlate {
  /** What the camera sees of the plate's plane, in units, and pixels per unit. */
  wide: number;
  tall: number;
  unit: number;
  /** Edges of the plate that are in the picture: right and near. The other two lie outside. */
  right: number;
  near: number;
  /** Which way the balls run. */
  way: [number, number];
  /** Depth into the pocket from its outline (positive inside), sampled on a grid. */
  depth: Float32Array;
  gw: number;
  gh: number;
  gx: number;
  gy: number;
  /** Grid points per unit. */
  fine: number;
  /** Where the balls belong in the word: x, y. The last ball gets the last one. */
  slots: Float32Array;
  count: number;
  /** The pile at the start: x, y for every ball there is, deepest last. */
  pile: Float32Array;
  total: number;
  /** The way of the last ball, as points one unit apart. It ends on the brink of the last place. */
  path: Float32Array;
  glyphs: number;
}
interface TiltSetting { size: number; turned: boolean; blocks: { block: TextBlock; x: number; y: number }[] }

/** Lines share one size and are as large as the box allows. On a tall stage a short word is stacked letter by letter; a long one is only turned when it would be tiny otherwise. */
function tiltSet(source: string, font: string, W: number, H: number): TiltSetting | null {
  const said = source.trim();
  if (!said) return null;
  const ways: { lines: string[]; turned: boolean }[] = [], tall = H > W * 1.15;
  const given = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (given.length > 1) ways.push({ lines: given, turned: false });
  else {
    const chars = graphemes(said), loose = chars.some(isCjk);
    const parts = loose ? chars.filter((c) => c.trim()) : said.split(/\s+/);
    for (let rows = 1; rows <= Math.min(7, parts.length); rows++) {
      const lines: string[] = [], total = parts.reduce((a, q) => a + graphemes(q).length, 0);
      let used = 0, line: string[] = [];
      parts.forEach((q, i) => {
        line.push(q);
        used += graphemes(q).length;
        const left = parts.length - 1 - i;
        if ((used >= (total * (lines.length + 1)) / rows - 0.5 || left === rows - lines.length - 1) && lines.length < rows - 1) { lines.push(line.join(loose ? '' : ' ')); line = []; }
      });
      if (line.length) lines.push(line.join(loose ? '' : ' '));
      ways.push({ lines, turned: false });
      if (!loose && tall && rows < 4) ways.push({ lines, turned: true });
    }
    if (!loose && tall && chars.length < 6 && parts.length === 1) ways.push({ lines: chars, turned: false });
  }
  const P = 100, ctx = measurer(font, P);
  let best: TiltSetting | null = null, score = 0;
  for (const way of ways) {
    const set = way.lines.map((l) => {
      const block = layoutText(l, { font, size: P, tracking: 0.018 });
      measurer(font, P);
      let l0 = 1e9, r0 = -1e9, up = 0, down = 0;
      for (const q of block.glyphs) {
        const m = ctx.measureText(q.ch);
        l0 = Math.min(l0, q.x - m.actualBoundingBoxLeft);
        r0 = Math.max(r0, q.x + m.actualBoundingBoxRight);
        up = Math.max(up, m.actualBoundingBoxAscent);
        down = Math.max(down, m.actualBoundingBoxDescent);
      }
      return { block, l: l0, r: r0, up, down };
    }).filter((q) => q.r > q.l);
    if (!set.length) continue;
    const w = Math.max(...set.map((q) => q.r - q.l)), gap = P * 0.16;
    const h = set.reduce((a, q) => a + q.up + q.down, 0) + gap * (set.length - 1);
    const [bw, bh] = way.turned ? [H, W] : [W, H];
    const k = Math.min(bw / w, bh / h);
    const long = way.lines.map((l) => l.length), uneven = way.lines.some((l) => isCjk(l[0])) && long.some((n) => n > long[0]);
    const worth = k * (way.turned ? 0.4 : 1) * (uneven ? 0.75 : 1);
    if (worth <= score * 1.02) continue;
    score = worth;
    let y = -h / 2;
    best = { size: P * k, turned: way.turned, blocks: set.map((q) => { const at = { block: q.block, x: -(q.l + q.r) / 2, y: y + q.up }; y += q.up + q.down + gap; return at; }) };
  }
  return best;
}

export interface TiltWish { text: string; font: string; size: number; spare: number; seed: number; lift: number }
/** Radius of the red ball; the others have 1. */
export const TILT_RED = 1.32;
/** Balls one plate can carry. */
const TILT_MOST = 1900;

export function tiltPlate(W: number, H: number, o: TiltWish): TiltPlate {
  /* Everything in CSS pixels first, measured on the plate, which the camera sees a little from the front. */
  const tallPx = H / o.lift, upright = H > W * 1.15;
  const set = tiltSet(o.text, o.font, W * (upright ? 0.78 : 0.8), tallPx * (upright ? 0.76 : 0.7));
  const midX = upright ? W * 0.02 : W * 0.03, midY = tallPx * (upright ? 0.005 : 0.045);
  const paint = (k: number) => {
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.ceil(W * k));
    c.height = Math.max(2, Math.ceil(tallPx * k));
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.translate(c.width / 2 + midX * k, c.height / 2 - midY * k);
    if (set) {
      if (set.turned) ctx.rotate(Math.PI / 2);
      ctx.scale((k * set.size) / 100, (k * set.size) / 100);
      ctx.font = fontAt(o.font, 100);
      for (const b of set.blocks) for (const q of b.block.glyphs) ctx.fillText(q.ch, b.x + q.x, b.y);
    } else { ctx.beginPath(); ctx.arc(0, 0, Math.min(W, tallPx) * 0.12 * k, 0, 7); ctx.fill(); }   // no word: one round pocket
    const rgba = ctx.getImageData(0, 0, c.width, c.height).data, data = new Uint8ClampedArray(c.width * c.height);
    for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
    return { data, width: c.width, height: c.height };
  };

  /* How wide is a stroke? A whole number of rows has to fit into it. */
  const rough = Math.min(1, 560 / Math.max(W, tallPx)), probe = paint(rough), pd = distanceField(probe), ridge: number[] = [];
  let ink = 0;
  for (let y = 1; y < probe.height - 1; y++) for (let x = 1; x < probe.width - 1; x++) {
    const i = y * probe.width + x, d = -pd[i];
    if (d <= 0) continue;
    ink++;
    if (d < 0.7) continue;
    const ax = pd[i + 1] - pd[i - 1], ay = pd[i + probe.width] - pd[i - probe.width];
    if (ax * ax + ay * ay < 1.1) ridge.push(d);
  }
  ridge.sort((a, b) => a - b);
  const stem = ridge.length ? (2 * ridge[Math.floor(ridge.length * 0.5)]) / rough : 8;
  let rows = Math.max(1, Math.round(4 / o.size));
  const radius = (n: number) => stem / (2 + 1.75 * (n - 1)) / 1.015;
  while (rows > 1 && ink / rough / rough / (3.7 * radius(rows) ** 2) > TILT_MOST * 0.62) rows--;
  const unit = Math.max(radius(rows), Math.sqrt(ink / rough / rough / (3.7 * TILT_MOST * 0.62)));

  const wide = W / unit, tall = tallPx / unit, fine = Math.min(6, 1500 / Math.max(wide, tall)), art = paint(fine / unit), sd = distanceField(art);
  const gw = art.width, gh = art.height, depth = new Float32Array(gw * gh);
  for (let i = 0; i < sd.length; i++) depth[i] = -sd[i] / fine;
  /* Hairlines are opened up until one ball fits: whatever is ink and lies far from any place wide enough for one. */
  const thin: [number, number][] = [], hw = gw >> 1, hh = gh >> 1, wideEnough = new Uint8ClampedArray(hw * hh);
  for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) if (depth[y * 2 * gw + x * 2] >= 0.97) wideEnough[y * hw + x] = 255;
  const away = distanceField({ data: wideEnough, width: hw, height: hh });
  for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) {
    const i = y * gw + x, d = depth[i];
    if (d <= 0 || d >= 0.97 || (away[Math.min(hh - 1, y >> 1) * hw + Math.min(hw - 1, x >> 1)] * 2) / fine < 2.5) continue;
    if ((d >= depth[i - 1] && d >= depth[i + 1]) || (d >= depth[i - gw] && d >= depth[i + gw])) thin.push([x, y]);
  }
  for (const [x, y] of thin) {
    const R = Math.ceil(fine * 1.6);
    for (let b = Math.max(0, y - R); b <= Math.min(gh - 1, y + R); b++) for (let a = Math.max(0, x - R); a <= Math.min(gw - 1, x + R); a++) {
      const d = 1.2 - Math.hypot(a - x, b - y) / fine;
      if (d > depth[b * gw + a]) depth[b * gw + a] = d;
    }
  }
  /* the outline came from pixels: iron out their steps */
  const line = new Float32Array(Math.max(gw, gh));
  for (let y = 1; y < gh - 1; y++) { for (let x = 1; x < gw - 1; x++) { const i = y * gw + x; line[x] = 0.25 * (depth[i - 1] + depth[i + 1]) + 0.5 * depth[i]; } for (let x = 1; x < gw - 1; x++) depth[y * gw + x] = line[x]; }
  for (let x = 1; x < gw - 1; x++) { for (let y = 1; y < gh - 1; y++) { const i = y * gw + x; line[y] = 0.25 * (depth[i - gw] + depth[i + gw]) + 0.5 * depth[i]; } for (let y = 1; y < gh - 1; y++) depth[y * gw + x] = line[y]; }
  const gx = -gw / 2, gy = gh / 2;                       // grid (0, 0) is up on the left
  const deep = (x: number, y: number) => {
    const a = Math.round(x * fine - gx - 0.5), b = Math.round(gy - y * fine - 0.5);
    return a < 0 || b < 0 || a >= gw || b >= gh ? -9 : depth[b * gw + a];
  };

  /* ---- a place for every ball: rows along the outline, then whatever fits in between, then everybody is pushed until nobody overlaps ---- */
  const xs: number[] = [], ys: number[] = [], span = 2.2, cols = Math.ceil(wide / span) + 4, rowsOf = Math.ceil(tall / span) + 4;
  const head = new Int32Array(cols * rowsOf).fill(-1), next: number[] = [];
  const key = (x: number, y: number) => clamp(Math.floor((y + tall / 2) / span) + 2, 1, rowsOf - 2) * cols + clamp(Math.floor((x + wide / 2) / span) + 2, 1, cols - 2);
  const around = [-cols - 1, -cols, -cols + 1, -1, 0, 1, cols - 1, cols, cols + 1];
  const nearest = (x: number, y: number) => {
    let d = 81;
    const k = key(x, y);
    for (const q of around) for (let j = head[k + q]; j >= 0; j = next[j]) { const a = xs[j] - x, b = ys[j] - y; d = Math.min(d, a * a + b * b); }
    return Math.sqrt(d);
  };
  const note = (i: number) => { const k = key(xs[i], ys[i]); next[i] = head[k]; head[k] = i; };
  const add = (x: number, y: number) => { xs.push(x); ys.push(y); note(xs.length - 1); };
  const level = new Uint8ClampedArray(gw * gh);
  for (let ring = 0; ring < 14; ring++) {
    const at = 1.02 + ring * 1.75;
    let any = false;
    for (let i = 0; i < depth.length; i++) { const v = 127.5 + (depth[i] - at) * 160; level[i] = v; any ||= v > 127.5; }
    if (!any) break;
    for (const loop of trace({ data: level, width: gw, height: gh }, 0)) {
      const n0 = loop.points.length / 2, L = [0], X = (i: number) => (loop.points[(i % n0) * 2] + gx) / fine, Y = (i: number) => (gy - loop.points[(i % n0) * 2 + 1]) / fine;
      for (let i = 1; i <= n0; i++) L.push(L[i - 1] + Math.hypot(X(i) - X(i - 1), Y(i) - Y(i - 1)));
      const long = L[n0];
      if (long < 2.4) { if (nearest(X(0), Y(0)) > 1.7) add(X(0), Y(0)); continue; }
      let from = 0;
      const on = (s: number): [number, number] => {
        s = ((s % long) + long) % long;
        if (L[from] > s) from = 0;
        while (L[from + 1] < s) from++;
        const m = (s - L[from]) / (L[from + 1] - L[from] || 1);
        return [X(from) + (X(from + 1) - X(from)) * m, Y(from) + (Y(from + 1) - Y(from)) * m];
      };
      /* a corner gets a ball of its own */
      const turns: number[] = [], marks: number[] = [], step = 0.25, m = Math.floor(long / step);
      for (let i = 0; i < m; i++) {
        const a = on(i * step - 0.9), b = on(i * step), c = on(i * step + 0.9);
        const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
        turns.push(1 - (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) + 1e-6));
      }
      for (let i = 0; i < m; i++) if (turns[i] > 0.5) {
        let top = true;
        for (let k = -5; k <= 5; k++) if (k && (turns[(i + k + m) % m] > turns[i] || (turns[(i + k + m) % m] === turns[i] && k < 0))) top = false;
        if (top) marks.push(i * step);
      }
      if (!marks.length) marks.push(ring * 1.0);
      marks.forEach((s0, k) => {
        const s1 = k + 1 < marks.length ? marks[k + 1] : marks[0] + long, n = Math.max(1, Math.floor((s1 - s0) / 2 + 0.18));
        for (let q = 0; q < n; q++) { const [x, y] = on(s0 + ((s1 - s0) * q) / n); if (nearest(x, y) > (ring ? 1.62 : 1.5)) add(x, y); }
      });
    }
  }
  const fill = (room: number) => {
    const free: [number, number, number][] = [];
    for (let b = 1; b < gh; b += 2) for (let a = 1; a < gw; a += 2) { const d = depth[b * gw + a]; if (d > 0.96) free.push([(a + 0.5 + gx) / fine, (gy - b - 0.5) / fine, d]); }
    free.sort((p, q) => p[2] - q[2] || p[0] - q[0]);
    for (const [x, y] of free) if (nearest(x, y) > room) add(x, y);
  };
  const index = () => { head.fill(-1); for (let i = 0; i < xs.length; i++) note(i); };
  const relax = (rounds: number) => {
    for (let r = 0; r < rounds; r++) {
      if (r % 6 === 0) index();
      for (let i = 0; i < xs.length; i++) {
        const k = key(xs[i], ys[i]);
        for (const q of around) for (let j = head[k + q]; j >= 0; j = next[j]) {
          if (j <= i) continue;
          const dx = xs[j] - xs[i], dy = ys[j] - ys[i], d2 = dx * dx + dy * dy;
          if (d2 >= 4 || d2 < 1e-8) continue;
          const d = Math.sqrt(d2), f = ((2.004 - d) / d) * 0.5;
          xs[i] -= dx * f; ys[i] -= dy * f; xs[j] += dx * f; ys[j] += dy * f;
        }
        /* and stay off the wall */
        const s = deep(xs[i], ys[i]);
        if (s < 1.0) {
          const e = 0.35, nx = deep(xs[i] + e, ys[i]) - deep(xs[i] - e, ys[i]), ny = deep(xs[i], ys[i] + e) - deep(xs[i], ys[i] - e), l = Math.hypot(nx, ny);
          if (l > 1e-4) { xs[i] += (nx / l) * (1.0 - s); ys[i] += (ny / l) * (1.0 - s); }
        }
      }
    }
  };
  const thinOut = (least: number) => {
    index();
    const drop = new Set<number>();
    for (let i = 0; i < xs.length; i++) {
      if (drop.has(i)) continue;
      if (deep(xs[i], ys[i]) < 0.8) { drop.add(i); continue; }
      const k = key(xs[i], ys[i]);
      for (const q of around) for (let j = head[k + q]; j >= 0; j = next[j])
        if (j > i && !drop.has(j) && Math.hypot(xs[j] - xs[i], ys[j] - ys[i]) < least) drop.add(j);
    }
    const keepX = xs.filter((_, i) => !drop.has(i)), keepY = ys.filter((_, i) => !drop.has(i));
    xs.length = ys.length = 0;
    xs.push(...keepX); ys.push(...keepY);
    index();
  };
  /* a gap shows from afar, a hair's breadth too little between two balls does not: so rather one more */
  fill(1.6); relax(30); thinOut(1.66); fill(1.58); relax(40); thinOut(1.7); fill(1.62); relax(40); thinOut(1.74);
  for (let k = 0; k < 3; k++) { fill(1.5); relax(36); thinOut(1.76); }
  fill(1.66); relax(24);
  if (!xs.length) add(0, 0);
  let count = xs.length;

  /* ---- the last place: in the middle of a stroke, behind one row or two, on the side turned to the open plate, near the end of the word ---- */
  const way: [number, number] = upright ? [0, -1] : [1, 0], off: [number, number] = upright ? [-1, 0] : [0, -1];
  const U = (i: number) => xs[i] * way[0] + ys[i] * way[1], V = (i: number) => xs[i] * off[0] + ys[i] * off[1];
  let far = -1e9, near = 1e9, low = -1e9, high = 1e9;
  for (let i = 0; i < count; i++) { far = Math.max(far, U(i)); near = Math.min(near, U(i)); low = Math.max(low, V(i)); high = Math.min(high, V(i)); }
  let last = 0, worth = -1e9;
  for (let i = 0; i < count; i++) {
    let before = 0;                                      // how many it has to climb over
    for (let j = 0; j < count && before < 9; j++) if (j !== i && Math.abs(U(j) - U(i)) < 1.7 && V(j) - V(i) > 0.6) before += V(j) - V(i) > 6 ? 9 : 1;
    if (before > 4) continue;
    const u = (U(i) - near) / (far - near || 1), w = -Math.abs(u - 0.9) * 3 - (low - V(i)) * 0.12 + 1.6 * Math.min(1, (deep(xs[i], ys[i]) - 1) / 1.5);
    if (w > worth) { worth = w; last = i; }
  }
  [xs[last], xs[count - 1]] = [xs[count - 1], xs[last]];
  [ys[last], ys[count - 1]] = [ys[count - 1], ys[last]];
  /* it is the larger one: its neighbours make room */
  for (let round = 0; round < 24; round++) {
    const g = count - 1, s = deep(xs[g], ys[g]), e = 0.35;
    if (s < TILT_RED) {
      const nx = deep(xs[g] + e, ys[g]) - deep(xs[g] - e, ys[g]), ny = deep(xs[g], ys[g] + e) - deep(xs[g], ys[g] - e), l = Math.hypot(nx, ny) || 1;
      xs[g] += (nx / l) * (TILT_RED - s) * 0.5; ys[g] += (ny / l) * (TILT_RED - s) * 0.5;
    }
    for (let i = 0; i < g; i++) { const dx = xs[i] - xs[g], dy = ys[i] - ys[g], d = Math.hypot(dx, dy); if (d < 1 + TILT_RED && d > 1e-4) { xs[i] += (dx / d) * (1 + TILT_RED - d); ys[i] += (dy / d) * (1 + TILT_RED - d); } }
    relax(1);
  }
  const slots = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) { slots[i * 2] = xs[i]; slots[i * 2 + 1] = ys[i]; }

  const right = wide / 2 - (upright ? wide * 0.05 : wide * 0.026), nearEdge = -tall / 2 + tall * (upright ? 0.045 : 0.075);
  const halfU = upright ? tall / 2 : wide / 2, halfV = upright ? wide / 2 : tall / 2, rim = upright ? halfV : -nearEdge;
  /* the last ball runs along the word outside it, then turns in */
  const g = count - 1, gu = U(g), gv = V(g), lane = Math.min(rim - 1.6, Math.max(low + 3.1, (low + rim) / 2)), bend = Math.max(1.5, Math.min(14, (lane - gv) * 2.2)), path: number[] = [];
  const wayBack = (u: number, v: number) => path.push(u * way[0] + v * off[0], u * way[1] + v * off[1]);
  const slack = halfU * 0.02;
  for (let u = -halfU - 6; u < gu - bend; u += 0.5) wayBack(u, lane + slack * Math.sin((u / halfU) * 2.2));
  const v0 = lane + slack * Math.sin(((gu - bend) / halfU) * 2.2);
  for (let k = 0; k <= 60; k++) {
    /* a curve that arrives square to the outline */
    const p = k / 60, q = 1 - p, u = q * q * q * (gu - bend) + 3 * q * q * p * (gu - bend * 0.35) + 3 * q * p * p * gu + p * p * p * gu, v = q * q * q * v0 + 3 * q * q * p * v0 + 3 * q * p * p * (gv + (v0 - gv) * 0.7) + p * p * p * gv;
    if (Math.hypot(u - gu, v - gv) < 0.95) break;
    wayBack(u, v);
  }
  /* one step per unit of length */
  const even: number[] = [path[0], path[1]];
  for (let i = 1, need = 1, s = 0; i < path.length / 2; i++) {
    const ax = path[i * 2 - 2], ay = path[i * 2 - 1], bx = path[i * 2], by = path[i * 2 + 1], l = Math.hypot(bx - ax, by - ay);
    while (s + l >= need) { const m = (need - s) / l; even.push(ax + (bx - ax) * m, ay + (by - ay) * m); need++; }
    s += l;
  }

  /* ---- the pile: a third of the picture, deepest in the lanes that have most to fill, and it lies across the first letter ---- */
  const lanes: number[] = [], need: number[] = [], all: [number, number][] = [], broad = Math.max(5, halfV * 0.5);
  for (let v = -halfV * (upright ? 1.22 : 1.04); v < (upright ? halfV * 1.22 : rim - 2.2); v += 1.76) {
    let c = 0;
    for (let i = 0; i < count; i++) { const d = Math.abs(V(i) - v) / broad; if (d < 1) c += (1 - d * d) ** 2; }
    lanes.push(v);
    need.push(c);
  }
  const most = Math.max(...need), more = halfU * (upright ? 0.24 : 0.07);        // the far side of a tilted plate shows more
  const share = lanes.map((v, k) => (upright ? 0.26 + 0.74 * (need[k] / most) : 0.5 + 0.5 * (need[k] / most)) + 0.16 * noise1((v / halfV) * 1.9 + 7.3, o.seed) + 0.05 * (hash(k, o.seed, 3) - 0.5));
  const third = (lanes.length * (halfU * 0.68 + more)) / 2.05, wanted = Math.min(TILT_MOST, clamp(third, count * 1.5, count * 1.85) * (0.73 + 0.6 * o.spare)), each = wanted / share.reduce((a, b) => a + b, 0);
  lanes.forEach((v, k) => {
    const n = Math.max(2, Math.round(each * share[k]));
    let u = -halfU - more + n * 2.05 + (k & 1 ? 1 : 0) + (hash(k, o.seed, 5) - 0.5) * 1.6;
    for (let i = 0; i < n; i++) {
      all.push([u + (hash(k, i, 1) - 0.5) * 0.1, v + (hash(k, i, 2) - 0.5) * 0.1]);
      u -= 2.03 + (hash(k, i, 4) ** (i < 3 ? 3 : 9)) * 2.4;
    }
  });
  while (all.length < count + 8) all.push([-halfU - 90 - hash(all.length, 7) * 40, (hash(all.length, 8) - 0.5) * halfV]);
  /* pressed together they settle: nobody inside anybody */
  const settle = (rounds: number) => {
    const K = 2.1, w = 200, at = new Map<number, number[]>();
    for (let r = 0; r < rounds; r++) {
      if (r % 5 === 0) { at.clear(); all.forEach(([u, v], i) => { const k = Math.floor(u / K) * w + Math.floor(v / K); const c = at.get(k); if (c) c.push(i); else at.set(k, [i]); }); }
      for (const [k, own] of at) for (const q of [0, 1, w - 1, w, w + 1]) {
        const more = q ? at.get(k + q) : own;
        if (more) for (const i of own) for (const j of more) {
          if (!q && j <= i) continue;
          const a = all[i], b = all[j], dx = b[0] - a[0], dy = b[1] - a[1], d2 = dx * dx + dy * dy;
          if (d2 >= 4.04 || d2 < 1e-6) continue;
          const d = Math.sqrt(d2), f = ((2.01 - d) / d) * 0.5;
          a[0] -= dx * f; a[1] -= dy * f; b[0] += dx * f; b[1] += dy * f;
        }
      }
      if (!upright) for (const a of all) a[1] = Math.min(a[1], rim - 1.4);
    }
  };
  /* never more than a plate can carry: whoever waits furthest back stays at home */
  all.sort((a, b) => b[0] - a[0]);
  all.length = Math.min(all.length, Math.max(TILT_MOST, count + 8));
  settle(24);
  all.sort((a, b) => b[0] - a[0]);
  const total = all.length, pile = new Float32Array(total * 2);
  all.forEach(([u, v], i) => { pile[i * 2] = u * way[0] + v * off[0]; pile[i * 2 + 1] = u * way[1] + v * off[1]; });
  return { wide, tall, unit, right, near: nearEdge, way, depth, gw, gh, gx, gy, fine, slots, count, pile, total, path: Float32Array.from(even), glyphs: clamp(graphemes(o.text.replace(/\s/g, '')).length, 1, 99) };
}
