import { fontAt, graphemes, isCjk } from '../../core';

/** Ten digits down a strip, as a summed-area table: table[y][x] = ink above and left of it. */
export interface NumeralTable { data: Float32Array; width: number; height: number; mean: number }

const canvas2d = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', { willReadFrequently: true })!;
};

/** Print 0–9 for a drum of a given width (in drum radii). All digits share one size and one baseline. */
export function printNumerals(font: string, drumWidth: number): NumeralTable {
  const W = 288;
  const cell = Math.round(((2 * Math.PI) / 10 / drumWidth) * W);
  const H = cell * 10;
  const ctx = canvas2d(W, H);
  const probe = 200;
  ctx.font = fontAt(font, probe);
  const boxes = Array.from({ length: 10 }, (_, d) => ctx.measureText(String(d)));
  const rise = Math.max(...boxes.map((m) => m.actualBoundingBoxAscent));
  const drop = Math.max(...boxes.map((m) => m.actualBoundingBoxDescent));
  const wide = Math.max(1, ...boxes.map((m) => m.actualBoundingBoxRight + m.actualBoundingBoxLeft));
  const px = probe * Math.min((cell * 0.8) / Math.max(1, rise + drop), (W * 0.8) / wide);
  ctx.font = fontAt(font, px);
  ctx.fillStyle = '#fff';
  boxes.forEach((m, d) => {
    const k = px / probe;
    const x = W / 2 - ((m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2) * k;
    ctx.fillText(String(d), x, cell * (d + 0.5) + ((rise - drop) / 2) * k);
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
  return { data, width: W, height: H, mean };
}

export interface Plate { x: number; y: number; w: number; h: number; text: string; stacked: boolean }

/** Short Chinese units are set upright, one character over the other, as on a real instrument. */
export const setsUpright = (s: string) => { const g = graphemes(s); return g.length > 1 && g.length <= 4 && g.every(isCjk); };

/** Width / height of a unit when set on one line. */
export function plateAspect(s: string, font: string): number {
  const ctx = canvas2d(1, 1);
  ctx.font = fontAt(font, 100);
  return ctx.measureText(s).width / 100;
}

/** Everything printed on the front plate: red = plate lettering, green = painted separators. */
export function printFace(o: {
  body: readonly number[];
  plates: readonly Plate[];
  marks: readonly { x: number; y: number; comma: boolean }[];
  font: string;
}): HTMLCanvasElement {
  const [cx, cy, hx, hy] = o.body;
  const k = Math.min(2048 / (hx * 2), 1024 / (hy * 2), 420);
  const ctx = canvas2d(Math.ceil(hx * 2 * k), Math.ceil(hy * 2 * k));
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(k, 0, 0, k, (hx - cx) * k, (hy + cy) * k); // y down from here on
  ctx.fillStyle = '#f00';
  for (const p of o.plates) {
    const rows = p.stacked ? graphemes(p.text) : [p.text];
    // Canvas fonts below 10 px are unreliable: measure and draw at 100, scale the context instead.
    ctx.font = fontAt(o.font, 100);
    const boxes = rows.map((r) => ctx.measureText(r));
    const w = Math.max(1, ...boxes.map((m) => m.actualBoundingBoxLeft + m.actualBoundingBoxRight));
    const h = Math.max(1, ...boxes.map((m) => m.actualBoundingBoxAscent + m.actualBoundingBoxDescent));
    const lead = 116;
    const size = Math.min((p.w * 0.68) / w, (p.h * 0.7) / (h + (rows.length - 1) * lead));
    rows.forEach((r, i) => {
      const m = boxes[i];
      ctx.save();
      ctx.translate(p.x, -p.y + (i - (rows.length - 1) / 2) * lead * size);
      ctx.scale(size, size);
      ctx.fillText(r, -(m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      ctx.restore();
    });
  }
  ctx.fillStyle = '#0f0';
  for (const m of o.marks) {
    const r = 0.052;
    ctx.beginPath();
    ctx.arc(m.x, -m.y, r, 0, Math.PI * 2);
    if (m.comma) {
      ctx.moveTo(m.x + r, -m.y);
      ctx.bezierCurveTo(m.x + r, -m.y + 0.08, m.x + r * 0.4, -m.y + 0.13, m.x - r * 0.75, -m.y + 0.17);
      ctx.bezierCurveTo(m.x - r * 0.1, -m.y + 0.11, m.x, -m.y + 0.08, m.x, -m.y + r * 0.9);
    }
    ctx.fill();
  }
  return ctx.canvas;
}
