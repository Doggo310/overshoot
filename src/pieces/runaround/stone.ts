import { fontAt, graphemes, stream, trace } from '../../core';

/** The thing the text goes round. Every shape is a closed outline about its middle; 1 is the radius of the ball. */
export interface RunaroundStone {
  /** Outline at a state of wear, 0 = as it broke off, 1 = as it ends. [x0, y0, x1, y1 …] */
  outline(wear: number): Float64Array;
  /** For letters: how to draw it instead of filling the outline. */
  letter?: { ch: string; font: string; size: number; x: number; y: number };
}

const runaroundRing = 144;

/** A broken stone: flat sides that all touch the ball inside it. Wear takes off what lies farthest out, until only the ball is left. */
export function runaroundBroken(seed: number, flats: number[]): RunaroundStone {
  const rnd = stream(seed), sides = flats.map((a) => ({ a, d: 1 }));
  // Fill the round with sides of unequal length.
  for (let guard = 0; guard < 12; guard++) {
    const round = sides.map((s) => ((s.a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)).sort((p, q) => p - q);
    let wide = 0, at = 0;
    round.forEach((a, i) => { const gap = (round[(i + 1) % round.length] - a + Math.PI * 2) % (Math.PI * 2) || Math.PI * 2; if (gap > wide) { wide = gap; at = a; } });
    if (wide < 1.36) break;
    sides.push({ a: at + (wide > 2.4 ? 1.05 + rnd() * 0.25 : wide * (0.42 + rnd() * 0.16)), d: 1 + rnd() * 0.05 });
  }
  const far = new Float64Array(runaroundRing).map((_, i) => {
    const q = (i / runaroundRing) * Math.PI * 2;
    return sides.reduce((r, s) => { const c = Math.cos(q - s.a); return c > 0.2 ? Math.min(r, s.d / c) : r; }, 1.6);
  });
  const most = Math.max(...far), out = new Float64Array(runaroundRing * 2);
  return {
    outline(wear) {
      const limit = most + (1 - most) * wear;
      for (let i = 0; i < runaroundRing; i++) {
        const q = (i / runaroundRing) * Math.PI * 2, r = Math.min(limit, far[i]);
        out[i * 2] = Math.cos(q) * r;
        out[i * 2 + 1] = Math.sin(q) * r;
      }
      return out;
    },
  };
}

const runaroundFixed = (pts: number[]): RunaroundStone => { const p = Float64Array.from(pts); return { outline: () => p }; };
export const runaroundDisc = () => runaroundFixed(Array.from({ length: runaroundRing * 2 }, (_, i) => (i % 2 ? Math.sin : Math.cos)(((i >> 1) / runaroundRing) * Math.PI * 2)));
export const runaroundSquare = () => runaroundFixed([-0.9, -0.9, 0.9, -0.9, 0.9, 0.9, -0.9, 0.9]);

/** Middle the outlines and bring the larger side to the ball's diameter. */
function runaroundTraced(data: Uint8ClampedArray, width: number, height: number) {
  const lines = trace({ data, width, height }, 0.6).filter((l) => !l.hole && l.area > 12);
  if (!lines.length) return null;
  const pts = lines.flatMap((l) => l.points);
  let [x0, y0, x1, y1] = [1e9, 1e9, -1e9, -1e9];
  for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]); }
  return { pts, x: (x0 + x1) / 2, y: (y0 + y1) / 2, k: 2 / Math.max(x1 - x0, y1 - y0) };
}

export function runaroundLetter(sign: string, font: string): RunaroundStone {
  const ch = graphemes(sign.trim())[0] ?? '&', px = 180, side = px * 2;
  const c = document.createElement('canvas');
  c.width = c.height = side;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.font = fontAt(font, px);
  ctx.fillText(ch, px * 0.4, px * 1.4);
  const rgba = ctx.getImageData(0, 0, side, side).data, data = new Uint8ClampedArray(side * side);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
  const t = runaroundTraced(data, side, side);
  if (!t) return runaroundDisc();
  return { ...runaroundFixed(t.pts.map((v, i) => (v - (i % 2 ? t.y : t.x)) * t.k)), letter: { ch, font, size: px * t.k, x: (px * 0.4 - t.x) * t.k, y: (px * 1.4 - t.y) * t.k } };
}

/** A cut-out: the outline is wherever the picture is not transparent. */
export function runaroundCut(plate: HTMLCanvasElement): RunaroundStone {
  const side = 150, c = document.createElement('canvas');
  c.width = c.height = side + 4;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(plate, 2, 2, side, side);
  const data = new Uint8ClampedArray((side + 4) ** 2);
  try {
    const rgba = ctx.getImageData(0, 0, side + 4, side + 4).data;
    for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
  } catch { return runaroundSquare(); }
  const lines = trace({ data, width: side + 4, height: side + 4 }, 0.6).filter((l) => !l.hole && l.area > 12);
  return lines.length ? runaroundFixed(lines.flatMap((l) => l.points).map((v) => (v - side / 2 - 2) / (side / 2))) : runaroundDisc();
}

/** Turn, scale and move an outline. */
export function runaroundPlace(line: Float64Array, r: number, turn: number, x: number, y: number, into: Float64Array): Float64Array {
  const out = into.length === line.length ? into : new Float64Array(line.length), c = Math.cos(turn) * r, s = Math.sin(turn) * r;
  for (let i = 0; i < line.length; i += 2) {
    out[i] = x + line[i] * c - line[i + 1] * s;
    out[i + 1] = y + line[i] * s + line[i + 1] * c;
  }
  return out;
}

/** How far the turned outline reaches below its middle: that is where it touches the line it stands on. */
export function runaroundReach(line: Float64Array, turn: number): number {
  const c = Math.cos(turn), s = Math.sin(turn);
  let most = 0;
  for (let i = 0; i < line.length; i += 2) most = Math.max(most, line[i] * s + line[i + 1] * c);
  return most;
}

/** Left and right end of the outline between two heights; null when it is not there. Bays and holes count as filled. */
export function runaroundSpan(line: Float64Array, top: number, bottom: number): [number, number] | null {
  let a = Infinity, b = -Infinity;
  for (let i = 0, j = line.length - 2; i < line.length; j = i, i += 2) {
    let [x0, y0, x1, y1] = [line[j], line[j + 1], line[i], line[i + 1]];
    if (y0 > y1) [x0, y0, x1, y1] = [x1, y1, x0, y0];
    if (y1 < top || y0 > bottom) continue;
    const at = (y: number) => (y1 === y0 ? x0 : x0 + ((x1 - x0) * (y - y0)) / (y1 - y0));
    const p = at(Math.max(y0, top)), q = at(Math.min(y1, bottom));
    a = Math.min(a, p, q);
    b = Math.max(b, p, q);
    if (y1 === y0) { a = Math.min(a, x1); b = Math.max(b, x1); }
  }
  return a <= b ? [a, b] : null;
}
