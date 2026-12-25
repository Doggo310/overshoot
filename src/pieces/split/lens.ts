import { clamp, type Plate } from '../../core';

/** Where to look in a picture: a point and a size, as shares of its width and height. */
export interface SplitFocus { x: number; y: number; size: number }
/** A picture on the stage: scale and top left corner. */
export interface SplitView { s: number; x: number; y: number }
export interface SplitBox { x: number; y: number; w: number; h: number }

export interface SplitPicture {
  /** The picture, and the same at a half, a quarter…, so that a small window shows it without glitter. */
  steps: HTMLCanvasElement[];
  w: number;
  h: number;
  focus: SplitFocus;
  version: number;
}

/** The busiest spot, a little rather in the middle than at the edge. */
function splitFind(small: HTMLCanvasElement): SplitFocus {
  const w = 48, h = 36, c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data, light = (x: number, y: number) => d[(y * w + x) * 4] * 0.3 + d[(y * w + x) * 4 + 1] * 0.59 + d[(y * w + x) * 4 + 2] * 0.11;
  const edge = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) edge[y * w + x] = Math.hypot(light(x + 1, y) - light(x - 1, y), light(x, y + 1) - light(x, y - 1));
  let best = -1, bx = 0.5, by = 0.5;
  const r = 6;
  for (let y = r; y < h - r; y++) for (let x = r; x < w - r; x++) {
    let sum = 0, mx = 0, my = 0;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const e = edge[(y + j) * w + x + i]; sum += e; mx += e * (x + i); my += e * (y + j); }
    const much = sum * (1 - 0.7 * Math.hypot(x / w - 0.5, y / h - 0.5));
    if (much > best && sum > 0) { best = much; bx = (mx / sum + 0.5) / w; by = (my / sum + 0.5) / h; }
  }
  return { x: bx, y: by, size: 0.4 };
}

/** What the visitor wrote for picture `i`: "x y size" in per cent, one line each. */
export function splitAimed(text: string, i: number): SplitFocus | null {
  const n = (text.split('\n')[i] ?? '').match(/-?\d+(\.\d+)?/g)?.map(Number);
  return n && n.length > 1 ? { x: clamp(n[0] / 100), y: clamp(n[1] / 100), size: clamp((n[2] ?? 40) / 100, 0.05, 1) } : null;
}

export function splitDevelop(plate: Plate, aim: SplitFocus | null, old?: SplitPicture): SplitPicture {
  const { canvas, version } = plate, steps: HTMLCanvasElement[] = [canvas];
  for (let i = 1; i < 4; i++) {
    const from = steps[i - 1], c = old?.steps[i] ?? document.createElement('canvas');
    c.width = Math.max(1, from.width >> 1);
    c.height = Math.max(1, from.height >> 1);
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(from, 0, 0, c.width, c.height);
    steps.push(c);
  }
  return { steps, w: canvas.width, h: canvas.height, focus: aim ?? splitFind(steps[3]), version };
}

/** The view with the focus at (cx, cy) of a box, never smaller than what covers the box, never past the picture's edge. */
export function splitLook(p: SplitPicture, box: SplitBox, scale: number, cx: number, cy: number): SplitView {
  const s = Math.max(scale, box.w / p.w, box.h / p.h);
  const x = cx - p.focus.x * p.w * s, y = cy - p.focus.y * p.h * s;
  return { s, x: clamp(x, box.x + box.w - p.w * s, box.x), y: clamp(y, box.y + box.h - p.h * s, box.y) };
}
export const splitCover = (p: SplitPicture, w: number, h: number) => Math.max(w / p.w, h / p.h);
/** Halfway between two views the focus is halfway, and the zoom grows by the same factor all the way. */
export function splitDolly(p: SplitPicture, a: SplitView, b: SplitView, f: number): SplitView {
  if (f <= 0) return a;
  if (f === 1) return b;
  const s = Math.exp(Math.log(a.s) + (Math.log(b.s) - Math.log(a.s)) * f), fx = p.focus.x * p.w, fy = p.focus.y * p.h;
  // The way on the stage follows the zoom, or the picture would drift sideways first and grow later.
  const q = Math.abs(b.s - a.s) < 1e-6 ? f : (s - a.s) / (b.s - a.s);
  return { s, x: a.x + fx * a.s + (b.x + fx * b.s - a.x - fx * a.s) * q - fx * s, y: a.y + fy * a.s + (b.y + fy * b.s - a.y - fy * a.s) * q - fy * s };
}
/** Whatever happened before: the window is full. */
export function splitFill(p: SplitPicture, v: SplitView, b: SplitBox): SplitView {
  const s = Math.max(v.s, b.w / p.w, b.h / p.h), k = s / v.s;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  return { s, x: clamp(cx - (cx - v.x) * k, b.x + b.w - p.w * s, b.x), y: clamp(cy - (cy - v.y) * k, b.y + b.h - p.h * s, b.y) };
}
