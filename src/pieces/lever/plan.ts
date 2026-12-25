import { clamp, distanceField, fitText, fontAt, type TextBlock } from '../../core';

/**
 * Everything in units of the lever: 1 is from its pivot to its tip. The plate lies in z = 0, x to the right, y away
 * from the viewer, z towards the lamp.
 */
export interface LeverPlan {
  /** Middle of the plate and half its size, radius of its corners, thickness. */
  plate: [x: number, y: number, w: number, h: number];
  round: number;
  thick: number;
  /** Half the width and height of the picture in the plane z = 0 seen square on. */
  frame: [number, number];
  /** What the camera looks at. */
  aim: [number, number];
  /** How high it stands: the angle above the plate. Not used in live mode. */
  rise: number;
  /** Cells for the printed words: middle, half size. */
  words: LeverWord[];
  /** The sheet the words are drawn on: its corner and size. */
  sheet: [number, number, number, number];
}
export interface LeverWord { kind: 'on' | 'off' | 'label'; text: string; x: number; y: number; w: number; h: number; align: 'left' | 'center' | 'right' }

export interface LeverAsk { width: number; height: number; live: boolean; on: string; off: string; label: string; size: number; throw_: number }

/** Radius of nut and collar together, seen from above. */
export const LEVER_NUT = 0.2;
/** Middle of the ring of light round the nut. */
export const LEVER_HALO = 0.252;

export function leverPlan(o: LeverAsk): LeverPlan {
  const aspect = o.width / o.height, a = (o.throw_ * Math.PI) / 180, nut = LEVER_NUT * o.size;
  const words: LeverWord[] = [];
  const pair = (x: number, y: number, inner: number, outer: number, h: number, align: boolean) => {
    const w = (outer - inner) / 2, m = (outer + inner) / 2;
    words.push({ kind: 'off', text: o.off, x: x - m, y, w, h, align: align ? 'left' : 'center' }, { kind: 'on', text: o.on, x: x + m, y, w, h, align: align ? 'right' : 'center' });
  };
  if (o.live) {
    /* Seen square on through a shift lens: the plate is the box, one unit is `u` px. */
    const top = 0.15 + 0.92 * Math.cos(a), near = LEVER_FAR / (LEVER_FAR - top), tall = LEVER_TILT * top * near + 0.11 * o.size, side = Math.sin(a) * near + 0.1 * o.size, below = nut + 0.12, cell = Math.min(o.width, o.height * 1.95), wide = o.width > cell * 1.35;
    /* Room for a row of words under the nut, or only beside it. */
    const under = o.height > cell * 0.72, row = 0.3;
    const u = under
      ? Math.min((o.height * 0.86) / (tall + nut + row + 0.12), (cell * 0.43) / Math.max(side, nut + 0.3))
      : Math.min((o.height - Math.min(12, o.height * 0.13)) / (tall + below), (cell * 0.5 - 4) / Math.max(side, nut + 0.3));
    const W = o.width / u / 2, H = o.height / u / 2, half = cell / u / 2, m = Math.min(9, o.height * 0.09) / u, px = W - half;
    const lift = Math.max(0, 2 * H - tall - (under ? nut + row + 0.12 : below)) / 2;
    const at = under ? -H + lift + row + 0.12 + nut : -H + below + lift * 0.4;
    if (under) pair(px, at - nut - 0.12 - row / 2, 0.05, Math.min(half - Math.max(m * 2, 10 / u), 1), row / 2, true);
    else {
      const h = 0.125, free = Math.max(m, 9 / u);
      pair(px, Math.max(at - nut * 0.35, -H + free + h), nut + 0.13, half - free, h, true);
    }
    if (wide && o.label) words.push({ kind: 'label', text: o.label, x: -W + m * 2 + (W * 2 - half * 2 - m * 3) / 2, y: 0, w: (W * 2 - half * 2 - m * 3) / 2, h: Math.min(H * 0.6, 26 / u), align: 'left' });
    return leverShift({ plate: [0, 0, W, H], round: Math.min(6, o.height * 0.06) / u, thick: 0.1, frame: [W, H], aim: [0, 0], rise: 90, words, sheet: [-W, -H, W * 2, H * 2] }, px, at);
  }
  const front = aspect < 1.25, tower = aspect < 0.72, rise = front ? 43 : 41, e = (rise * Math.PI) / 180, up = Math.cos(e), flat = Math.sin(e);
  let left: number, low: number;
  if (tower) {
    /* Tall and narrow: each word takes a whole line. */
    words.push({ kind: 'off', text: o.off, x: 0, y: -nut - 0.42, w: 0.8, h: 0.31, align: 'left' }, { kind: 'on', text: o.on, x: 0, y: -nut - 1.18, w: 0.8, h: 0.31, align: 'right' });
    left = 0.875; low = nut + 1.5;
  } else if (front) { pair(0, -nut - 0.27, 0.05, 0.79, 0.18, true); left = 0.875; low = nut + 0.46; }
  else { pair(0, -nut * 0.2, nut + 0.09, nut + 0.78, 0.17, false); left = nut + 0.86; low = nut + 0.16; }
  const top = Math.cos(a) * up + 0.12 * o.size, bottom = low * flat, need = (top + bottom) * 0.5 + 0.13;
  const Hh = Math.max(need, left / aspect);
  const plate: [number, number, number, number] = [0, front ? 0.16 : 0.2, Math.max(left + 0.14, Hh * aspect * 1.12), 0];
  const near = -low - (front ? 0.12 : 0.6), far = tower ? 5 : 2.6;
  plate[1] = (near + far) / 2; plate[3] = (far - near) / 2;
  return {
    plate, round: 0.07, thick: 0.11, frame: [Hh * aspect, Hh], aim: [0, (top - bottom) / 2 / flat], rise, words,
    sheet: [-left - 0.1, -low - 0.1, left * 2 + 0.2, low + 0.4],
  };
}
/** In live mode a point z above the plate appears this much higher in the picture. */
export const LEVER_TILT = 0.7;
/** How far away it is. */
export const LEVER_FAR = 9;

/** Move the origin to the pivot. */
function leverShift(p: LeverPlan, x: number, y: number): LeverPlan {
  p.plate[0] -= x; p.plate[1] -= y; p.aim[0] -= x; p.aim[1] -= y; p.sheet[0] -= x; p.sheet[1] -= y;
  for (const w of p.words) { w.x -= x; w.y -= y; }
  return p;
}

/**
 * The words as distances to their outlines, in units, three channels: ON, OFF and the label. ON and OFF always share
 * one size, or the longer word would look less important.
 */
export function leverSheet(p: LeverPlan, font: string, px: number): { data: Float32Array; width: number; height: number } {
  const [x0, y0, w, h] = p.sheet, k = clamp(px, 40, 1400 / Math.max(w, h)), W = Math.max(8, Math.ceil(w * k)), H = Math.max(8, Math.ceil(h * k));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!, data = new Float32Array(W * H * 4).fill(9);
  const fit = (q: LeverWord, wrap = true): TextBlock => fitText(q.text, { font, tracking: -0.02, leading: 1.02, align: q.align }, { width: q.w * 2 * k, height: q.h * 2 * k * 1.75, max: q.h * 2 * k * 1.36, wrap });
  const sizes = p.words.filter((q) => q.kind !== 'label' && q.text.trim()).map((q) => fit(q).size), pair = Math.min(...sizes);
  for (const [i, kind] of (['on', 'off', 'label'] as const).entries()) {
    const q = p.words.find((z) => z.kind === kind);
    if (!q || !q.text.trim()) continue;
    // A label stays on one line as long as that does not make it tiny.
    const line = kind === 'label' ? fit(q, false) : null, size = line ? line.size : pair, broken = line && fit(q).size > line.size * 1.7;
    const b = broken ? fit(q) : fitText(q.text, { font, tracking: -0.02, leading: 1.02, align: q.align }, { width: q.w * 2 * k, height: 1e4, max: size, wrap: !line });
    ctx.clearRect(0, 0, W, H);
    ctx.font = fontAt(font, b.size);
    ctx.fillStyle = '#000';
    /* centre the ink, not the line */
    let top = 1e9, bottom = -1e9, left = 1e9, right = -1e9;
    for (const g of b.glyphs) {
      const m = ctx.measureText(g.ch);
      top = Math.min(top, g.y - m.actualBoundingBoxAscent); bottom = Math.max(bottom, g.y + m.actualBoundingBoxDescent);
      left = Math.min(left, g.x - m.actualBoundingBoxLeft); right = Math.max(right, g.x + m.actualBoundingBoxRight);
    }
    const cx = (q.x - x0) * k, cy = H - (q.y - y0) * k, half = q.w * k;
    const ox = q.align === 'left' ? cx - half - left : q.align === 'right' ? cx + half - right : cx - (left + right) / 2, oy = cy - (top + bottom) / 2;
    for (const g of b.glyphs) ctx.fillText(g.ch, ox + g.x, oy + g.y);
    const a = ctx.getImageData(0, 0, W, H).data, ink = new Uint8ClampedArray(W * H);
    for (let n = 0; n < ink.length; n++) ink[n] = a[n * 4 + 3];
    const d = distanceField({ data: ink, width: W, height: H });
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data[((H - 1 - y) * W + x) * 4 + i] = d[y * W + x] / k;
  }
  return { data, width: W, height: H };
}
