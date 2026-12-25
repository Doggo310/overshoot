import { distanceField, fontAt, measurer } from '../../core';

/** Faces round a wheel: ten figures and one left blank. */
export const DIGITS_FACES = 11;
/** The angle from one face to the next, and half of it. */
export const DIGITS_STEP = (2 * Math.PI) / DIGITS_FACES;
/** Half the height of a face, in wheel radii (the radius reaches the edge between two faces). */
export const DIGITS_HALF = Math.sin(DIGITS_STEP / 2);

/**
 * The strip that goes round a wheel. `edge` is the distance to the outline of the figure (one read, sharp at any
 * size); `sum` is the ink above each texel, so the ink that went by while the shutter was open costs two reads.
 */
export interface FigureStrip { width: number; height: number; edge: Float32Array; sum: Float32Array }

export function figureStrip(font: string, faceWidth: number): FigureStrip {
  const cell = 176;
  const width = Math.round((cell * faceWidth) / (2 * DIGITS_HALF));
  const height = cell * DIGITS_FACES;
  const edge = new Float32Array(width * height);
  const sum = new Float32Array(width * (height + 1));
  const probe = 200;
  const pen = measurer(font, probe);
  const boxes = Array.from({ length: 10 }, (_, d) => pen.measureText(String(d)));
  const rise = Math.max(1, ...boxes.map((m) => m.actualBoundingBoxAscent));
  const drop = Math.max(0, ...boxes.map((m) => m.actualBoundingBoxDescent));
  const wide = Math.max(1, ...boxes.map((m) => m.actualBoundingBoxRight + m.actualBoundingBoxLeft));
  // All ten share one size and one baseline.
  const k = Math.min((cell * 0.76) / (rise + drop), (width * 0.86) / wide);
  // Measured at twice the size and averaged: a distance taken from a few grey pixels wobbles along slanted edges.
  const c = document.createElement('canvas');
  const W = (c.width = width * 2);
  const H = (c.height = cell * 2);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.font = fontAt(font, probe * k * 2);
  const ink = new Uint8ClampedArray(W * H);
  for (let d = 0; d < DIGITS_FACES; d++) {
    ctx.clearRect(0, 0, W, H);
    const m = boxes[d];
    if (m) ctx.fillText(String(d), W / 2 - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) * k, H / 2 + (rise - drop) * k);
    const px = ctx.getImageData(0, 0, W, H).data;
    for (let i = 0; i < ink.length; i++) ink[i] = px[i * 4 + 3];
    const sd = m ? distanceField({ data: ink, width: W, height: H }) : null;
    const unit = (2 * DIGITS_HALF) / H / 4; // texels to wheel radii, for a sum of four
    for (let y = 0; y < cell; y++) for (let x = 0; x < width; x++) {
      const i = (y * W + x) * 2;
      const at = (d * cell + y) * width + x;
      edge[at] = sd ? Math.max(-0.2, Math.min(0.2, (sd[i] + sd[i + 1] + sd[i + W] + sd[i + W + 1]) * unit)) : 0.2;
      sum[at + width] = sum[at] + (ink[i] + ink[i + 1] + ink[i + W] + ink[i + W + 1]) / 1020 / cell; // in faces
    }
  }
  return { width, height, edge, sum };
}

/** Angles across, softness down: what a steel surface sees round the shaft. First number the soft box, second everything else. */
export const DIGITS_LIGHT = { wide: 512, rows: 24, least: 0.02, most: 2.6 };
const box = (a: number, from: number, to: number, soft0: number, soft1: number) => {
  const up = Math.min(1, Math.max(0, (a - from) / soft0));
  const down = Math.min(1, Math.max(0, (to - a) / soft1));
  return up * up * (3 - 2 * up) * down * down * (3 - 2 * down);
};
export function lightTable(): Float32Array {
  const { wide: W, rows, least, most } = DIGITS_LIGHT;
  const out = new Float32Array(W * rows * 2);
  const src = [new Float32Array(W), new Float32Array(W)];
  for (let i = 0; i < W; i++) {
    const a = ((i + 0.5) / W) * 2 * Math.PI - Math.PI;
    // One large box above the lens: long feathered foot, hard upper edge.
    src[0][i] = box(a, -0.62, 0.6, 0.75, 0.05);
    // A long strip behind the top, a thin one at the floor, and a room that is not quite black.
    src[1][i] = box(a, 1.75, 2.1, 0.08, 0.04) * 1.5 + box(a, -1.62, -1.38, 0.05, 0.1) * 0.42 + 0.022;
  }
  for (let r = 0; r < rows; r++) {
    const s = least * (most / least) ** (r / (rows - 1));
    const reach = Math.max(1, Math.min(W / 2 - 1, Math.round((s / (2 * Math.PI)) * W)));
    for (let c = 0; c < 2; c++) for (let i = 0; i < W; i++) {
      let sum = 0;
      let all = 0;
      const jump = Math.max(1, Math.floor(reach / 24));
      for (let k = -reach; k <= reach; k += jump) {
        const w = 1 - Math.abs(k) / (reach + 1);
        sum += src[c][(i + k + W) % W] * w;
        all += w;
      }
      out[(r * W + i) * 2 + c] = sum / all;
    }
  }
  return out;
}
