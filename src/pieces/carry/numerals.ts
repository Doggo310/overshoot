import { fontAt, isCjk } from '../../core';

/** Ten digits down a strip, as a summed-area table: table[y][x] = ink above and left of it. */
export interface NumeralTable {
  data: Float32Array; width: number; height: number; mean: number;
  /** Font size and half the height of a digit, in drum radii: small type on the still discs follows it. */
  size: number; half: number;
}

const canvas2d = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', { willReadFrequently: true })!;
};

/**
 * Engrave 0–9 for a drum of a given width (in drum radii). All digits share one size and one baseline.
 * On an upright axle the digits lie on their side in the strip, so that they stand up in the picture.
 */
export function printNumerals(font: string, drumWidth: number, upright: boolean): NumeralTable {
  const turn = (2 * Math.PI) / 10;
  // As fine as fits a 4096 px texture, which every WebGL2 device has.
  const W = Math.min(400, Math.floor((4080 / 10 / turn) * drumWidth));
  const cell = Math.round((turn / drumWidth) * W);
  const H = cell * 10;
  const ctx = canvas2d(W, H);
  const probe = 200;
  ctx.font = fontAt(font, probe);
  const boxes = Array.from({ length: 10 }, (_, d) => ctx.measureText(String(d)));
  const rise = Math.max(...boxes.map((m) => m.actualBoundingBoxAscent));
  const drop = Math.max(...boxes.map((m) => m.actualBoundingBoxDescent));
  const wide = Math.max(1, ...boxes.map((m) => m.actualBoundingBoxRight + m.actualBoundingBoxLeft));
  const [across, down] = upright ? [cell * 0.8, W * 0.86] : [W * 0.925, cell * 0.87];
  const k = Math.min(down / Math.max(1, rise + drop), across / wide);
  ctx.font = fontAt(font, probe * k);
  ctx.fillStyle = '#fff';
  boxes.forEach((m, d) => {
    ctx.setTransform(1, 0, 0, 1, W / 2, cell * (d + 0.5));
    if (upright) ctx.rotate(-Math.PI / 2);
    ctx.fillText(String(d), -((m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2) * k, ((rise - drop) / 2) * k);
  });
  const ink = ctx.getImageData(0, 0, W, H).data;
  let sum = 0;
  for (let i = 3; i < ink.length; i += 4) sum += ink[i];
  const mean = sum / 255 / (W * H);
  // Removing the mean keeps the running sums small, which is what 32-bit floats need to stay exact.
  const w = W + 1;
  const data = new Float32Array(w * (H + 1));
  const above = new Float64Array(w);
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      row += ink[(y * W + x) * 4 + 3] / 255 - mean;
      above[x + 1] += row;
      data[(y + 1) * w + x + 1] = above[x + 1];
    }
  }
  const unit = drumWidth / W;
  return { data, width: W, height: H, mean, size: probe * k * unit, half: ((rise + drop) / 2) * k * unit };
}

/** Ink width of a string in font sizes. */
export function inkWidth(s: string, font: string): number {
  const ctx = canvas2d(1, 1);
  ctx.font = fontAt(font, 100);
  const m = ctx.measureText(s);
  return Math.max(0.05, (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / 100);
}

/** Width of a full stop or the head of a comma in font sizes: a little more than the font's own, because it is round. */
export const dotWidth = (font: string) => inkWidth('.', font) * 1.16;

/** A round full stop on the baseline, `r` its radius; with a tail it is a comma. Many grotesques only have a slanted block, which reads as dirt here. */
function point(ctx: CanvasRenderingContext2D, r: number, tail: boolean) {
  ctx.beginPath();
  ctx.arc(0, -r, r, 0, Math.PI * 2);
  if (tail) {
    ctx.moveTo(r, -r);
    ctx.bezierCurveTo(r, r * 0.7, r * 0.25, r * 1.75, -r * 0.72, r * 2.2);
    ctx.lineTo(-r * 1.02, r * 1.62);
    ctx.bezierCurveTo(-r * 0.35, r * 1.25, r * 0.02, r * 0.7, 0, -r * 0.1);
    ctx.closePath();
  }
  ctx.fill();
}

/** Something engraved on a disc that never turns. x along the axle, y round it (up is positive), in drum radii. */
export interface Engraving { text: string; x: number; y: number; size: number; /** The y given is a baseline; otherwise the ink is centred on it. */ baseline: boolean }

/** All of them on one sheet: `x0` and `span` along the axle, `half` the height to either side of the reading line. */
export interface Sheet { canvas: HTMLCanvasElement; x0: number; span: number; half: number }
export function engrave(list: readonly Engraving[], font: string, x0: number, x1: number, upright: boolean): Sheet {
  const half = 0.7;
  const span = Math.max(0.1, x1 - x0);
  const k = Math.min(3072 / span, 640);
  const ctx = canvas2d(Math.ceil(span * k), Math.ceil(half * 2 * k));
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = '#fff';
  for (const e of list) {
    // Canvas fonts below 10 px are unreliable: measure and draw at 100, scale the context instead.
    ctx.font = fontAt(font, 100);
    const m = ctx.measureText(e.text);
    const s = (e.size * k) / 100;
    ctx.setTransform(1, 0, 0, 1, (e.x - x0) * k, (half - e.y) * k);
    if (upright) ctx.rotate(-Math.PI / 2);
    ctx.scale(s, s);
    if (e.text === ',' || e.text === '.') { point(ctx, dotWidth(font) * 50, e.text === ','); continue; }
    ctx.fillText(e.text, -(m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, e.baseline ? 0 : (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  }
  return { canvas: ctx.canvas, x0, span, half };
}

/** Currency signs, plus and the like stand in front of a number; words and units come after it. */
export const leads = (s: string) => /^[\p{Sc}+\-−±~≈#№<>≤≥]/u.test(s) && !isCjk(s[0]);
