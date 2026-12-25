import { clamp, distanceField, fontAt, graphemes, isCjk, mix, stream, trace } from '../../core';

/** One slab of the field is 1 high and this wide. Those of the word have the same shape, smaller. */
export const DOMINO_WIDE = 0.5;
const LANE = 0.545;
/** How steeply the camera looks down in the end, in radians. */
export const DOMINO_LOOK = 1.13;

/** Where every slab stands, which way it falls, and whom it can hit. All lengths in heights of a field slab. */
export interface DominoField {
  count: number;
  /** Middle of the lower front edge. */
  x: Float32Array;
  y: Float32Array;
  /** Which way it falls: 0 = towards the camera (+y). */
  yaw: Float32Array;
  /** Height. */
  size: Float32Array;
  /** How wide, 1 = like those of the field. */
  wide: Float32Array;
  /** 1 = part of the word. */
  word: Uint8Array;
  /** Which letter it belongs to, counted without spaces; the field has 0. */
  glyph: Uint16Array;
  /** The ones a finger pushes: the very first (1), and where a letter is begun (2). */
  start: Uint8Array;
  /** Two slabs each one may hit, -1 = nobody, and how far away they stand, in its own heights. */
  next: Int32Array;
  dist: Float32Array;
  /** Order of being set up again, 0 = first. */
  rank: Float32Array;
  /** How long the ways through the field are, but for the few that go into every bay, and the longest stroke. */
  way: number;
  stroke: number;
  glyphs: number;
  /** Outline of the word on the floor, and of everything. */
  box: number[];
  all: number[];
  /** The first slab. */
  home: [number, number];
}

export interface DominoLook { text: string; font: string; size: number; gap: number; air: number; seed: number }

type Way = [x: number, y: number][];
interface Ink { w: number; h: number; inside: Float32Array; left: number; right: number; top: number; bottom: number; base: number; halves: number[] }

/** A letter as depth below its own outline, in pixels. Drawn a little too tall: the camera looks down at a slant. */
function dominoInk(ch: string, font: string, px: number): Ink | null {
  const c = document.createElement('canvas'), pen = c.getContext('2d', { willReadFrequently: true })!, tall = 1 / Math.sin(DOMINO_LOOK);
  const face = fontAt(isCjk(ch) ? font.replace(/^\s*(bold|[6-9]00)\b/, '500') : font, px), pad = Math.ceil(px * 0.1);
  pen.font = face;
  const m = pen.measureText(ch), ox = Math.ceil(m.actualBoundingBoxLeft) + pad, oy = Math.ceil(m.actualBoundingBoxAscent * tall) + pad;
  const w = c.width = Math.max(1, ox + Math.ceil(m.actualBoundingBoxRight) + pad), h = c.height = Math.max(1, oy + Math.ceil(m.actualBoundingBoxDescent * tall) + pad);
  pen.font = face;
  pen.setTransform(1, 0, 0, tall, ox, oy);
  pen.fillText(ch, 0, 0);
  const rgba = pen.getImageData(0, 0, w, h).data, data = new Uint8ClampedArray(w * h);
  let left = w, right = 0, top = h, bottom = 0;
  for (let i = 0; i < data.length; i++) if ((data[i] = rgba[i * 4 + 3]) > 127) {
    const x = i % w, y = Math.floor(i / w);
    left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
  }
  if (right <= left) return null;
  const inside = distanceField({ data, width: w, height: h }).map((d) => -d), halves: number[] = [];
  spine(inside, w, h, (i) => halves.push(inside[i]));
  return { w, h, inside, left, right, top, bottom, base: oy, halves };
}
/** Pixels in the middle of a stroke: as far from one side as from the other. Spurs into corners do not count. */
function spine(inside: Float32Array, w: number, h: number, hit: (i: number) => void) {
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, d = inside[i];
    if (d > 0.4 && Math.hypot(inside[i + 2] - inside[i - 2], inside[i + 2 * w] - inside[i - 2 * w]) < 1.4) hit(i);
  }
}
/** Half the thickness of the stroke that every pixel belongs to. */
function thickness({ inside, w, h }: Ink, usual: number) {
  let ring: number[] = [], out = new Float32Array(w * h);
  spine(inside, w, h, (i) => { out[i] = inside[i]; ring.push(i); });
  if (!ring.length) return out.fill(usual);
  while (ring.length) {
    const more: number[] = [];
    for (const i of ring) for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < out.length && !out[j]) { out[j] = out[i]; more.push(j); }
    ring = more;
  }
  // Even out, along both axes, so that lanes do not jump.
  for (const d of [1, w, 1, w]) {
    const soft = new Float32Array(w * h);
    for (let i = 0; i < soft.length; i++) { let sum = 0, n = 0; for (let q = -4; q <= 4; q++) { const v = out[i + q * d]; if (v !== undefined) { sum += v; n++; } } soft[i] = sum / n; }
    out = soft;
  }
  return out;
}
/** How far every pixel is from the places where f is above a level. */
function mask(f: Float32Array, w: number, h: number, level: number) {
  const data = new Uint8ClampedArray(w * h);
  for (let i = 0; i < data.length; i++) if (f[i] > level) data[i] = 255;
  return distanceField({ data, width: w, height: h });
}
/** Outlines of the places where sign * f is above a level. */
function lines(f: Float32Array, w: number, h: number, sign: number, level: number) {
  const data = new Uint8ClampedArray(w * h);
  for (let i = 0; i < data.length; i++) data[i] = 127.5 + (sign * f[i] - level) * 50;
  return trace({ data, width: w, height: h }, 0.1)
  .map(({ points, area, hole }) => { const p: Way = []; for (let i = 0; i < points.length; i += 2) p.push([points[i], points[i + 1]]); return { p, area, hole }; });
}

/** A line with even steps, and its corners taken round. */
class DominoLane {
  p: Way = [];
  length = 0;
  private step = 1;
  constructor(way: Way, closed: boolean, step: number, soft: number) {
    const src = closed ? [...way, way[0]] : way, sum = [0];
    for (let i = 1; i < src.length; i++) sum.push(sum[i - 1] + Math.hypot(src[i][0] - src[i - 1][0], src[i][1] - src[i - 1][1]));
    const total = sum[sum.length - 1], n = Math.max(3, Math.round(total / step)), even: Way = [];
    for (let i = 0, k = 0; i <= n; i++) {
      const s = (total * i) / n;
      while (k < sum.length - 2 && sum[k + 1] < s) k++;
      const f = (s - sum[k]) / (sum[k + 1] - sum[k] || 1);
      even.push([mix(src[k][0], src[k + 1][0], f), mix(src[k][1], src[k + 1][1], f)]);
    }
    if (closed) even.pop();
    const m = even.length, reach = Math.ceil((soft * 2.5) / step);
    this.p = even.map((_, i) => {
      let x = 0, y = 0, all = 0;
      const r = closed ? Math.min(reach, m >> 1) : Math.min(reach, i, m - 1 - i);
      for (let q = -r; q <= r; q++) { const g = Math.exp(-((q * step) ** 2) / (2 * soft * soft + 1e-9)), [a, b] = even[(i + q + m) % m]; x += a * g; y += b * g; all += g; }
      return [x / all, y / all];
    });
    // Rounding shortens the way: measure again.
    for (let i = 1; i < this.p.length + (closed ? 1 : 0); i++) { const a = this.p[i - 1], b = this.p[i % m]; this.length += Math.hypot(a[0] - b[0], a[1] - b[1]); }
    this.step = this.length / (closed ? m : m - 1);
    this.closed = closed;
  }
  private closed: boolean;
  at(s: number): [number, number] {
    const m = this.p.length, f = this.closed ? s / this.step : clamp(s / this.step, 0, m - 1.0001), i = Math.floor(f), a = this.p[((i % m) + m) % m], b = this.p[(((i + 1) % m) + m) % m];
    return [mix(a[0], b[0], f - i), mix(a[1], b[1], f - i)];
  }
}

/** All the ways to break a text into n lines are too many: fill lines evenly instead. */
function broken(words: string[][], n: number): string[][] {
  const len = (w: string[]) => w.reduce((s, c) => s + (isCjk(c) ? 1.7 : 1), 0);
  const total = words.reduce((s, w) => s + len(w), 0);
  const out: string[][] = [];
  let line: string[] = [], done = 0;
  words.forEach((w, k) => {
    const glue = line.length && !(isCjk(line[line.length - 1]) && isCjk(w[0]));
    if (line.length && out.length < n - 1 && done + len(w) / 2 > (total * (out.length + 1)) / n) { out.push(line); line = [...w]; }
    else line = [...line, ...(glue ? [' '] : []), ...w];
    done += len(w);
    if (k === words.length - 1) out.push(line);
  });
  return out;
}

export function dominoField(o: DominoLook, width: number, height: number): DominoField {
  const rnd = stream(o.seed + 11), aspect = width / height;
  const x: number[] = [], y: number[] = [], yaw: number[] = [], size: number[] = [], wide: number[] = [], word: number[] = [], glyph: number[] = [], start: number[] = [], next: number[] = [], dist: number[] = [], depth: number[] = [];
  const add = (px: number, py: number, turn: number, h: number, w: number, g: number, s: number, broad = 1) => {
    const wild = rnd() - 0.5, across = (rnd() - 0.5) * 0.03 * h;
    turn += (rnd() - 0.5) * 0.07;
    x.push(px + Math.cos(turn) * across - Math.sin(turn) * wild * 0.05 * h); y.push(py + Math.sin(turn) * across + Math.cos(turn) * wild * 0.05 * h);
    yaw.push(turn); size.push(h); wide.push(broad); word.push(w); glyph.push(g); start.push(0); next.push(-1, -1); dist.push(0, 0); depth.push(s);
    return x.length - 1;
  };
  const link = (i: number, j: number) => {
    const q = next[i * 2] < 0 ? i * 2 : i * 2 + 1, turn = (yaw[i] + yaw[j]) / 2 + (Math.abs(yaw[i] - yaw[j]) > Math.PI ? Math.PI : 0);
    next[q] = j;
    dist[q] = clamp(((y[j] - y[i]) * Math.cos(turn) - (x[j] - x[i]) * Math.sin(turn)) / size[i], o.gap * 0.72, Math.max(o.gap * 1.25, 0.72));
  };
  /** Sets slabs along a line from one place to another; the last one has just room to lie down. Each looks where its own head will land, not where the line points: so they lie in the curve, not across it. */
  const row = (lane: DominoLane, from: number, to: number, h: number, w: number, g: number, before: number, begun: number, broad?: (x: number, y: number) => number) => {
    const sign = Math.sign(to - from) || 1, room = Math.abs(to - from) - h * 0.99, n = Math.max(1, Math.round(room / (o.gap * h)) + 1), pitch = n > 1 ? room / (n - 1) : 0;
    let last = before, first = -1;
    for (let k = 0; k < n; k++) {
      const s = from + sign * pitch * k, a = lane.at(s), b = lane.at(s + sign * h * 0.85), i = add(a[0], a[1], Math.atan2(-(b[0] - a[0]), b[1] - a[1]), h, w, g, begun + pitch * k, broad?.(a[0], a[1]));
      if (last >= 0) link(last, i); else first = i;
      last = i;
    }
    return first;
  };

  /* ---- the word ---- */
  const paras = o.text.split('\n').map((p) => {
    const words: string[][] = [];
    for (const w of p.trim().split(/\s+/)) {
      let run: string[] = [];
      for (const c of graphemes(w)) {
        if (isCjk(c)) { if (run.length) words.push(run); run = []; words.push([c]); }
        else { run.push(c); if (run.length >= 12) { words.push(run); run = []; } }
      }
      if (run.length) words.push(run);
    }
    return words;
  }).filter((p) => p.length);
  const signs = paras.flat(2), PX = signs.length > 14 ? 90 : signs.some(isCjk) ? 160 : 130;
  const inks = new Map(signs.map((c) => [c, null as Ink | null]));
  for (const c of inks.keys()) inks.set(c, dominoInk(c, o.font, PX));

  /** Lines set tight by eye: every pair stands equally far apart where it is closest. */
  type Seat = { ink: Ink; x: number; y: number };
  const set = (rows: string[][]) => {
    const seats: Seat[] = [], apart = PX * (rows.flat().some(isCjk) ? 0.11 : 0.078);
    let down = 0, wide = 0;
    for (const r of rows) {
      const line: Seat[] = [];
      let pen = 0, space = 0, high = 0, low = 0;
      for (const c of r) {
        const ink = inks.get(c);
        if (!ink) { space += PX * 0.24; continue; }
        let at = line.length ? -1e9 : 0;
        const prev = line[line.length - 1];
        if (prev) {
          // The closest any two edges come, a little above and below as well.
          for (let v = -ink.base; v < ink.h - ink.base; v += 3) {
            let l = 1e9, e = -1e9;
            for (let u = 0; u < ink.w; u++) if ((ink.inside[(v + ink.base) * ink.w + u] ?? -1) > 0) { l = u; break; }
            for (let z = -9; z <= 9; z += 9) for (let u = prev.ink.w - 1, q = (v + z + prev.ink.base) * prev.ink.w; u >= 0 && u > e && q >= 0; u--) if ((prev.ink.inside[q + u] ?? -1) > 0) { e = u; break; }
            if (l < 1e9 && e > -1e9) at = Math.max(at, prev.x + e - l + apart);
          }
          at = Math.max(at, prev.x + mix(prev.ink.left, prev.ink.right, 0.6) - ink.left) + space;
        }
        line.push({ ink, x: at - (prev ? 0 : ink.left), y: 0 });
        pen = Math.max(pen, line[line.length - 1].x + ink.right);
        high = Math.max(high, ink.base - ink.top); low = Math.max(low, ink.bottom - ink.base);
        space = 0;
      }
      if (!line.length) continue;
      const shift = -pen / 2, base = down + high;
      for (const s of line) { s.x += shift; s.y = base - s.ink.base; }
      seats.push(...line);
      down = base + low + apart * 2.1; wide = Math.max(wide, pen);
    }
    return { seats, wide, tall: Math.max(1, down - apart * 2.1) };
  };
  const frame = (wide: number, tall: number) => { const w = Math.max(wide / 0.92, (tall * Math.sin(DOMINO_LOOK) * aspect) / 0.7); return [w, w / aspect / Math.sin(DOMINO_LOOK)]; };
  let best: ReturnType<typeof set> | null = null;
  const count = paras.reduce((a, p) => a + p.length, 0);
  for (let extra = 0; extra < Math.min(7, Math.max(1, count)); extra++) {
    const it = set(paras.flatMap((p) => broken(p, Math.min(p.length, 1 + Math.round((extra * p.length) / Math.max(1, count - paras.length + 1))))));
    if (it.seats.length && (!best || frame(it.wide, it.tall)[0] < frame(best.wide, best.tall)[0] * 0.98)) best = it;
  }
  /* How large a slab is: so many to a picture, and a whole number of lanes to a stroke. */
  const seen = best ? frame(best.wide, best.tall) : [1, 1 / aspect / Math.sin(DOMINO_LOOK)];
  const unit = best ? Math.sqrt((seen[0] * seen[1]) / 640) * o.size : 1;
  const Z = 1 / unit, W = best ? best.wide * Z : 0, H = best ? best.tall * Z : 0;
  let glyphs = 0, stroke = 0;
  const body: Seat[] = [];
  if (best) {
    const halves = best.seats.flatMap((s) => s.ink.halves).sort((a, b) => a - b), half = halves[Math.floor(halves.length * 0.45)] ?? PX * 0.08;
    const pairs = Math.max(1, Math.round((half * Z) / (LANE * 0.52 * Math.sqrt(o.size)))), lane = (half / pairs), h = (lane * Z) / LANE;
    const made = new Map<Ink, { girth: Float32Array; loops: { lane: DominoLane; from: number }[] }>();
    for (const seat of best.seats) {
      const { ink } = seat, { w, h: tall } = ink;
      let it = made.get(ink);
      if (!it) {
        /* A hairline too fine for two slabs is drawn fuller. */
        const fine = new Float32Array(w * tall), least = 0.45 * half;
        let some = false;
        spine(ink.inside, w, tall, (i) => { if (ink.inside[i] < least) { fine[i] = 1; some = true; } });
        if (some) { const near = mask(fine, w, tall, 0); for (let i = 0; i < near.length; i++) ink.inside[i] = Math.max(ink.inside[i], least - near[i]); }
        /* A stroke that swells keeps its lanes: they only grow wider. */
        const girth = thickness(ink, half), inside = new Float32Array(w * tall);
        for (let i = 0; i < inside.length; i++) inside[i] = (ink.inside[i] / girth[i]) * half;
        /* Lanes run along the outline, one inside the other. */
        const loops: { lane: DominoLane; from: number }[] = [], order = reading(inside, w, tall, lane);
        for (let k = 0; k < pairs; k++) {
          const level = (k + 0.5) * lane, r = 0.34 * lane, deep = mask(inside, w, tall, level + r);
          for (const { p, area } of lines(deep, w, tall, -1, -r)) {
            if (area < lane * lane * 0.3) continue;
            const l = new DominoLane(p.map(([a, b]) => [a * Z, b * Z]), true, 0.05, 0.28 * lane * Z);
            let from = 0, least = 1e9;
            for (let s = 0; s < l.length; s += 0.1) { const [a, b] = l.at(s), v = order[clamp(Math.floor(b / Z), 0, tall - 1) * w + clamp(Math.floor(a / Z), 0, w - 1)]; if (v < least) { least = v; from = s; } }
            loops.push({ lane: l, from });
          }
        }
        made.set(ink, (it = { girth, loops }));
      }
      body.push(seat);
      const ax = seat.x * Z, ay = seat.y * Z - H / 2;
      const { girth } = it, broad = (px: number, py: number) => 1.09 * clamp(girth[clamp(Math.floor((py - ay) / Z), 0, ink.h - 1) * ink.w + clamp(Math.floor((px - ax) / Z), 0, ink.w - 1)] / half, 0.5, 1.5);
      for (const { lane: l, from } of it.loops) {
        const moved = Object.assign(Object.create(DominoLane.prototype), l, { p: l.p.map(([a, b]) => [a + ax, b + ay]) }) as DominoLane;
        /* At the end of a stroke one slab stands for both sides and takes them down together. On a ring there is no end: two begin back to back. */
        const d = 0.8 * h, ends: number[] = [];
        if (l.length > 5 * h) for (let s = -1.6 * h; s < 1.6 * h; s += 0.03) {
          const [p, q, u, v] = [d - 0.08, d + 0.08, -d + 0.08, -d - 0.08].map((e) => moved.at(from + s + e));
          if ((q[0] - p[0]) * (v[0] - u[0]) + (q[1] - p[1]) * (v[1] - u[1]) > 0.7 * Math.hypot(q[0] - p[0], q[1] - p[1]) * Math.hypot(v[0] - u[0], v[1] - u[1])) ends.push(s);
        }
        let one = -1, s0 = from, off = Math.min(0.04, l.length * 0.01);
        if (ends.length) {
          s0 = from + ends[ends.length >> 1]; off = d;
          const p = moved.at(s0), a = moved.at(s0 + d), b = moved.at(s0 - d), ix = (a[0] + b[0]) / 2 - p[0], iy = (a[1] + b[1]) / 2 - p[1], far = Math.hypot(ix, iy) || 1, back = 0.35 * h;
          one = add(p[0] - (ix / far) * back, p[1] - (iy / far) * back, Math.atan2(-ix, iy), h, 1, glyphs, 0, broad(p[0], p[1]));
          start[one] = 2;
        }
        for (const s of [1, -1]) { const i = row(moved, s0 + s * off, s0 + (s * l.length) / 2, h, 1, glyphs, one, one < 0 ? 0 : o.gap * h, broad); if (one < 0) start[i] = 2; }
        stroke = Math.max(stroke, l.length / 2);
      }
      glyphs++;
    }
  }

  /* ---- the garden: lines around the word, each one a little further from the last ---- */
  const c = [0.36 + LANE / 2 + 0.1 * o.air], roomY = best ? (seen[1] * Z - H) / 2 : 11;
  while (c.length < 13 && (c[c.length - 1] < roomY - 0.6 || c.length < 4)) c.push(c[c.length - 1] + LANE + 0.03 + o.air * (0.15 + 0.055 * c.length));
  const K = c.length, far = c[K - 1] + 1.6, q = 5.5;
  const gx = -W / 2 - far, gy = -H / 2 - far, gw = Math.ceil((W + 2 * far) * q), gh = Math.ceil((H + 2 * far) * q), ground = new Uint8ClampedArray(gw * gh);
  for (const seat of body) {
    const { w, h, inside } = seat.ink, ax = (seat.x * Z - gx) * q, ay = (seat.y * Z - H / 2 - gy) * q, s = Z * q;
    for (let v = Math.max(0, Math.floor(ay)); v < Math.min(gh, ay + h * s); v++) for (let u = Math.max(0, Math.floor(ax)); u < Math.min(gw, ax + w * s); u++) {
      const d = inside[Math.min(h - 1, Math.max(0, Math.floor((v + 0.5 - ay) / s))) * w + Math.min(w - 1, Math.max(0, Math.floor((u + 0.5 - ax) / s)))] ?? -9;
      ground[v * gw + u] = Math.max(ground[v * gw + u], 127.5 + d * s * 255);
    }
  }
  if (!best) for (let v = 0; v < gh; v++) for (let u = 0; u < gw; u++) ground[v * gw + u] = 127.5 + 255 * (0.5 * q - Math.hypot(u + 0.5 - gw / 2, v + 0.5 - gh / 2));
  const away = distanceField({ data: ground, width: gw, height: gh });
  const rings = c.map((level, k) => {
    let f = away, sign = -1, at = -level * q;
    if (k < 4) {
      // Too tight a bay is left out: opposite sides of a line never come closer than two lanes.
      const r = 0.44 * q * (1 + k * 0.5), open = new Float32Array(gw * gh), todo = [0];
      open[0] = 1;
      while (todo.length) { const i = todo.pop()!, u = i % gw; for (const j of [u ? i - 1 : -1, u < gw - 1 ? i + 1 : -1, i - gw, i + gw]) if (j >= 0 && j < open.length && !open[j] && away[j] > r - at) { open[j] = 1; todo.push(j); } }
      f = mask(open, gw, gh, 0); sign = 1; at = r;
    }
    const loop = lines(f, gw, gh, sign, at).sort((a, b) => b.area - a.area)[0];
    return loop.p.map(([a, b]) => [a / q + gx, b / q + gy] as [number, number]);
  });

  /* ---- one slab, two, three …: a wedge, and out of it one lane for each side of each line ---- */
  const rowsIn = 2 * K, side = -W * 0.13, foot = -H / 2 - c[K - 1] - 2.6, back = foot - (rowsIn - 1) * o.gap, wedge: number[][] = [];
  for (let r = 0; r < rowsIn; r++) {
    wedge.push([]);
    for (let k = 0; k <= r; k++) wedge[r].push(add(side + (k - r / 2) * LANE, back + r * o.gap, 0, 1, 0, 0, r * o.gap));
  }
  for (let r = 0; r < rowsIn - 1; r++) wedge[r].forEach((i, k) => { link(i, wedge[r + 1][k]); link(i, wedge[r + 1][k + 1]); });
  start[wedge[0][0]] = 1;
  const ways: number[] = [];
  rings.forEach((ring, k) => {
    const n = ring.length, top = (px: number) => {
      let hit = 0, high = 1e9, f = 0;
      for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; if ((a[0] - px) * (b[0] - px) <= 0 && Math.min(a[1], b[1]) < high && a[0] !== b[0]) { high = Math.min(a[1], b[1]); hit = i; f = (px - a[0]) / (b[0] - a[0]); } }
      return { hit, p: [px, mix(ring[hit][1], ring[(hit + 1) % n][1], f)] as [number, number] };
    };
    const spread = LANE / 2 + 0.06 + (c[k] - c[0]), ends = [-1, 1].map((s) => top(side + s * spread));
    // Which way round is it to the left?
    const turn = ring[(ends[0].hit + 1) % n][0] < ring[ends[0].hit][0] ? 1 : -1;
    const walk = (from: number, d: number, to: number) => { const out: Way = []; for (let i = d > 0 ? from + 1 : from, z = 0; z < n; z++, i += d) { const j = ((i % n) + n) % n; out.push(ring[j]); if (j === ((d > 0 ? to : to + 1) + n) % n) break; } return out; };
    const round: Way = [ends[0].p, ...walk(ends[0].hit, turn, ends[1].hit), ends[1].p];
    const lane = [-1, 1].map((s, e) => wedge[rowsIn - 1][e ? K + k : K - 1 - k]);
    const head: Way = [[x[lane[0]], y[lane[0]]]], tail: Way = [[x[lane[1]], y[lane[1]]]];
    const whole = new DominoLane([...head, ...round, ...tail], false, 0.08, 0.62);
    const begun = (rowsIn - 1) * o.gap, mid = whole.length / 2 + (rnd() - 0.5) * 13;
    row(whole, o.gap, mid, 1, 0, 0, lane[0], begun + o.gap);
    row(whole, whole.length - o.gap, mid, 1, 0, 0, lane[1], begun + o.gap);
    ways.push(begun + mid);
  });

  ways.sort((a, b) => a - b);
  const longest = Math.max(0.01, stroke), way = ways[K - 1], n = x.length;
  const all = [Math.min(...x) - 1, Math.min(...y) - 1, Math.max(...x) + 1, Math.max(...y) + 1];
  return {
    count: n, x: Float32Array.from(x), y: Float32Array.from(y), yaw: Float32Array.from(yaw), size: Float32Array.from(size), wide: Float32Array.from(wide), word: Uint8Array.from(word), glyph: Uint16Array.from(glyph), start: Uint8Array.from(start),
    next: Int32Array.from(next), dist: Float32Array.from(dist),
    rank: Float32Array.from(depth, (d, i) => (word[i] ? 0.3 * (1 - d / longest) : 1 - d / way)),
    way: ways[Math.floor(K * 0.75)], stroke, glyphs, box: best ? [-W / 2, -H / 2, W / 2, H / 2] : [-7, -7, 7, 7], all, home: [side, back],
  };
}

/** How far along its strokes every pixel of a letter lies, counted from where a hand would begin. */
function reading(inside: Float32Array, w: number, h: number, lane: number) {
  const far = new Float32Array(w * h).fill(1e9), done = new Uint8Array(w * h);
  const flood = (from: number, out: Float32Array) => {
    let ring = [from], step = 0, last = from;
    out[from] = 0;
    const seen: number[] = [from];
    while (ring.length) {
      const more: number[] = [];
      step++;
      for (const i of ring) for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < out.length && inside[j] > lane * 0.35 && out[j] > step) { out[j] = step; more.push(j); seen.push(j); last = j; }
      ring = more;
    }
    return { last, seen };
  };
  for (let i = 0; i < inside.length; i++) if (!done[i] && inside[i] > lane * 0.35) {
    const any = new Float32Array(w * h).fill(1e9), one = flood(i, any);
    one.seen.forEach((j) => { done[j] = 1; });
    const a = one.last, two = flood(a, new Float32Array(w * h).fill(1e9)), b = two.last, worth = (j: number) => Math.floor(j / w) + 0.35 * (j % w);
    flood(worth(a) <= worth(b) ? a : b, far);
  }
  return far;
}
