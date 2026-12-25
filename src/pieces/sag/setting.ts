import { clamp, distanceField, graphemes, hash, isCjk, layoutText, rasterize, trace } from '../../core';

/** One character as a casting: its distance field, its outline, its mass and how it is spread. All in em, y up. */
export interface SagShape {
  ch: string;
  /** Distance to the outline in em, negative inside, on a grid of `res` cells per em. */
  field: Float32Array;
  w: number;
  h: number;
  res: number;
  /** Centre of mass, in cells. */
  cx: number;
  cy: number;
  /** Where the casting sits against the origin of the character. */
  left: number;
  base: number;
  area: number;
  /** Mean squared distance from the centre of mass. */
  spread: number;
  /** Points along the outline, seen from the centre of mass. */
  points: Float32Array;
  /** Extent of the ink around the centre of mass: left, bottom, right, top. */
  box: [number, number, number, number];
}
/** One body on a band. */
export interface SagPart {
  shape: SagShape;
  row: number;
  /** Where the typesetter wants it. */
  x: number;
  mass: number;
  /** Radius of everything it could ever touch. */
  reach: number;
  /** The light last one. */
  light: boolean;
  /** Place in the order of falling. */
  turn: number;
  tilt: number;
}
export interface SagRow {
  from: number;
  to: number;
  /** Height of the band when nothing is on it. */
  y: number;
  /** Middle of the frame is 0; the band goes on beyond both edges. */
  left: number;
  right: number;
  em: number;
  /** How far it hangs with everything on, and with the last little thing on top of that. */
  sag: number;
  sink: number;
  nodes: number;
}
/** Everything that depends on the words and the frame. The frame is one unit high, 0 in the middle. */
export interface SagSetting {
  wide: number;
  parts: SagPart[];
  rows: SagRow[];
  shapes: SagShape[];
  ball: { row: number; r: number; x: number } | null;
  /** The band is this thick and this deep, the letters this deep. */
  gauge: number;
  strap: number;
  depth: number;
  /** From the letters back to the wall. */
  gap: number;
  /** Where the first letter hangs before it falls. */
  start: [number, number];
}
export interface SagWish {
  text: string;
  font: string;
  size: number;
  sag: number;
  depth: number;
  last: string;
  order: string;
  tracking: number;
  seed: number;
}

const SAG_MARGIN = 0.17;

function sagShape(ch: string, font: string, res: number): SagShape | null {
  const r = rasterize(ch, font, res, Math.ceil(res * 0.09));
  const outlines = trace(r, res * 0.004);
  if (!outlines.length) return null;
  let m = 0, mx = 0, my = 0, mm = 0;
  for (let y = 0; y < r.height; y++) for (let x = 0; x < r.width; x++) {
    const a = r.data[y * r.width + x];
    if (!a) continue;
    m += a; mx += a * (x + 0.5); my += a * (y + 0.5); mm += a * ((x + 0.5) ** 2 + (y + 0.5) ** 2);
  }
  const cx = mx / m, cy = my / m, field = distanceField(r);
  // Slanted edges come out of the bitmap as fine steps: one pass of smoothing in either direction takes them away.
  for (const way of [1, r.width]) {
    const was = field.slice();
    for (let i = way, e = field.length - way; i < e; i++) field[i] = (was[i - way] + 2 * was[i] + was[i + way]) / 4;
  }
  for (let i = 0; i < field.length; i++) field[i] /= res;
  const points: number[] = [], box: [number, number, number, number] = [9, 9, -9, -9], gap = 0.055;
  for (const o of outlines) {
    const p = o.points, n = p.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, x = (p[i * 2] - cx) / res, y = (cy - p[i * 2 + 1]) / res, X = (p[j * 2] - cx) / res, Y = (cy - p[j * 2 + 1]) / res;
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
      if (o.hole) continue;
      const k = Math.max(1, Math.round(Math.hypot(X - x, Y - y) / gap));
      // Curves come as many short pieces: keep only as many as a contact needs.
      if (k === 1 && points.length && Math.hypot(points[points.length - 2] - x, points[points.length - 1] - y) < gap * 0.6) continue;
      for (let q = 0; q < k; q++) points.push(x + ((X - x) * q) / k, y + ((Y - y) * q) / k);
    }
  }
  return {
    ch, field, w: r.width, h: r.height, res, cx, cy, left: (cx - r.ox) / res, base: (r.oy - cy) / res,
    area: m / 255 / res / res, spread: Math.max(1e-4, (mm / m - cx * cx - cy * cy) / res / res), points: Float32Array.from(points), box,
  };
}

/** Every sensible way to break the text into at most `most` lines. */
function sagBreaks(text: string, most: number, narrow: boolean): string[][] {
  const out: string[][] = [], lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  out.push(lines);
  if (lines.length > 1) return out;
  const only = lines[0], cells = graphemes(only), atoms: string[] = [];
  // In a narrow frame a short word may be stacked, as posters do.
  const loose = narrow && !/\s/.test(only) && cells.length >= 4 && cells.length <= 9;
  if (cells.some(isCjk) || loose || cells.length > 16 && !/\s/.test(only)) atoms.push(...cells);
  else atoms.push(...only.split(/(?<=\s)/));
  for (let k = 2; k <= Math.min(loose ? 2 : most, atoms.length); k++) {
    // Lines of about the same length.
    const total = atoms.reduce((a, c) => a + c.length, 0), rows: string[] = [];
    let row = '', done = 0;
    for (const a of atoms) {
      const goal = (total * (rows.length + 1)) / k;
      if (row && done + a.length / 2 > goal && rows.length < k - 1) { rows.push(row.trim()); row = ''; }
      row += a;
      done += a.length;
    }
    if (row.trim()) rows.push(row.trim());
    if (rows.length === k) out.push(rows);
  }
  return out;
}

export function sagSetting(width: number, height: number, o: SagWish): SagSetting {
  const wide = width / height, narrow = wide < 0.85;
  const all = graphemes(o.text.replace(/\s/g, ''));
  const res = all.length <= 8 ? 176 : all.length <= 16 ? 120 : 84;
  const thin = o.last === 'letter' && all.length > 1;
  const cast = new Map<string, SagShape | null>();
  const get = (ch: string, light: boolean) => {
    const key = ch + light;
    if (!cast.has(key)) cast.set(key, sagShape(ch, light ? sagLight(o.font) : o.font, res));
    return cast.get(key)!;
  };
  type Spot = { shape: SagShape; x: number; light: boolean };
  const set = (lines: string[]) => {
    let n = 0;
    return lines.map((l) => {
      const spots: Spot[] = [];
      const cells = graphemes(l);
      let c = 0, gaps = 0;
      for (const g of layoutText(l, { font: o.font, size: res, tracking: o.tracking }).glyphs) {
        // On a curve the space between two words has to be a little wider.
        while (/\s/.test(cells[c] ?? '')) { c++; gaps++; }
        c++;
        const light = thin && ++n === all.length, shape = get(g.ch, light);
        if (shape) spots.push({ shape, x: g.x / res + shape.left + gaps * 0.12, light });
      }
      const from = Math.min(...spots.map((s) => s.x + s.shape.box[0])), to = Math.max(...spots.map((s) => s.x + s.shape.box[2]));
      return { spots, mid: (from + to) / 2, long: to - from, tall: Math.max(...spots.map((s) => s.shape.box[3] - s.shape.box[1])) };
    }).filter((r) => r.spots.length);
  };
  let best: ReturnType<typeof set> = [], em = 0, score = 0;
  for (const lines of sagBreaks(o.text, 6, narrow)) {
    const rows = set(lines);
    if (!rows.length) continue;
    const across = wide * (narrow ? 0.9 : 0.89) - (o.last === 'ball' ? 0.03 : 0);
    const size = o.size * Math.min(across / Math.max(...rows.map((r) => r.long)), (rows.length === 1 ? 0.53 : 0.56 / rows.length) / Math.max(...rows.map((r) => r.tall)));
    // A broken word has to earn it.
    const worth = size * (rows.length > 1 && !/\s/.test(o.text.trim()) && !isCjk(all[0]) ? 0.8 : 1);
    if (worth > score) { score = worth; best = rows; em = size; }
  }
  const lines = best.length ? best : [];
  const tall = em * Math.max(0.01, ...lines.map((l) => l.tall)), count = Math.max(1, lines.length);
  const strap = lines.length ? clamp(Math.min(0.2 * wide ** 0.5, tall * 0.85), 0.05, 0.3) : 0.2, gauge = clamp(strap * 0.055, 0.0085, 0.016);
  const depth = clamp(tall * 0.19 * o.depth, 0.01, strap * 0.55);
  // The first letter hangs in full above the first band.
  const head = Math.min(0.36, tall + 0.085 + strap * 0.35), room = count > 1 ? (1 - head - 0.03) / (count - 0.42) : 1;
  const rows: SagRow[] = [], parts: SagPart[] = [];
  const sink = (o.last === 'none' ? 0 : Math.min(0.085, wide * 0.062)) * Math.min(1, room * 1.4);
  const sag = Math.min(o.sag * 0.21, wide * 0.17 * Math.max(0.6, o.sag), Math.max(0.03, room - tall - sink - (count > 1 ? 0.03 : 0.24)));
  lines.forEach((l, k) => {
    const from = parts.length;
    // The block of word and hollow stands in the middle of its share of the frame, a little low.
    const block = tall + sag * 0.75 + sink, low = 0.5 - room * k - (room - block) * 0.5 - block;
    let y = low + sag + sink;
    if (count > 1) y = 0.5 - head - ((1 - head - sag - sink - strap * 0.35 - 0.075) / (count - 1)) * k;
    else y = Math.max(-0.5 + sag + sink + 0.05 + strap * 0.28, Math.min(y, 0.5 - tall - 0.05 - 0.1));
    for (const s of l.spots) parts.push({ shape: s.shape, row: k, x: (s.x - l.mid) * em - (o.last === 'ball' && k === count - 1 ? tall * 0.05 : 0), mass: s.shape.area * (s.light ? 0.12 : 1), reach: 0, light: s.light, turn: 0, tilt: 0 });
    rows.push({ from, to: parts.length, y, left: -wide / 2 - SAG_MARGIN, right: wide / 2 + SAG_MARGIN, em, sag, sink, nodes: count === 1 ? 96 : count === 2 ? 72 : 52 });
  });
  if (!rows.length) rows.push({ from: 0, to: 0, y: -0.04, left: -wide / 2 - SAG_MARGIN, right: wide / 2 + SAG_MARGIN, em: 0.3, sag: 0.1, sink: 0, nodes: 96 });
  for (const r of rows) {
    let sum = 0;
    for (let i = r.from; i < r.to; i++) sum += parts[i].mass;
    // A band is as strong as its load is heavy: every row weighs one.
    for (let i = r.from; i < r.to; i++) {
      const p = parts[i], b = p.shape.box;
      p.mass /= sum;
      p.reach = em * Math.hypot(Math.max(-b[0], b[2]), Math.max(-b[1], b[3])) + 0.01;
      p.tilt = (hash(i, o.seed, 3) - 0.5) * 0.42;
    }
  }
  const queue = parts.map((_, i) => i).filter((i) => !parts[i].light);
  if (o.order === 'right') queue.sort((a, b) => parts[a].row - parts[b].row || b - a);
  if (o.order === 'middle') queue.sort((a, b) => parts[a].row - parts[b].row || Math.abs(parts[a].x) - Math.abs(parts[b].x));
  parts.forEach((p, i) => { if (p.light) queue.push(i); });
  queue.forEach((i, n) => { parts[i].turn = n; });
  const last = rows[rows.length - 1], r = clamp(tall * 0.125, 0.007, 0.06);
  const edge = parts.length ? Math.max(...parts.slice(last.from).map((p) => p.x + p.shape.box[2] * em)) : 0;
  const first = parts[queue[0]], top = rows[0];
  const start: [number, number] = first ? [first.x, Math.min(top.y + strap * 0.33 + tall * 0.4, 0.5 - 0.04 - first.shape.box[3] * em + first.shape.box[1] * em) - first.shape.box[1] * em] : [0, 0];
  return {
    wide, parts, rows, shapes: [...new Set(parts.map((p) => p.shape))], ball: o.last === 'ball' ? { row: rows.length - 1, r, x: parts.length ? edge + r * 1.6 : 0 } : null,
    gauge, strap, depth, gap: clamp(tall * 0.42, 0.06, 0.2), start,
  };
}

/** The same face, as thin as it comes. */
export const sagLight = (font: string) => (/^((normal|italic|oblique)\s+)*([1-9]\d\d|bold)\s/.test(font) ? font.replace(/\b([1-9]\d\d|bold)\b/, '200') : `200 ${font}`);
