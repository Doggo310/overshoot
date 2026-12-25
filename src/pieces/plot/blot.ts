/**
 * The dry line, worked out once on the processor. The whole drawing is some two thousand loops lying on each other:
 * slow for a graphics card to blend again after every jump in time, but only a few million pixels to walk through.
 * Copies of the unfinished sheet are kept on the way, so any moment is a copy and a short stretch of line.
 */
export interface PlotBlot {
  /** What the ink has let through so far, 65535 = bare paper. Top row first. */
  bare: Uint16Array;
  width: number;
  height: number;
  /** Points of the line that are on it. */
  laid: number;
  kept: { laid: number; bare: Uint16Array }[];
}
const PLOT_KEEP = 8;
const PLOT_HUGE = 5e6; // pixels: beyond this the copies would weigh more than they save

export const plotBlank = (width: number, height: number): PlotBlot => ({ bare: new Uint16Array(width * height).fill(65535), width, height, laid: 0, kept: [] });

export interface PlotStretch {
  /** x, y, turns, width: four numbers a point, one extra point in front and two behind. */
  points: Float32Array;
  count: number;
  /** Width of the line in px of the sheet, px of the picture per px of the sheet, share of light one pass takes. */
  ink: number;
  scale: number;
  take: number;
}

/** Bring the sheet to exactly `goal` points. Returns the rows that have changed. */
export function plotInk(b: PlotBlot, line: PlotStretch, goal: number): [number, number] {
  const rows: [number, number] = [b.height, 0];
  let from = -1;
  b.kept.forEach((k, i) => { if (k.laid <= goal) from = i; });
  const base = from < 0 ? 0 : b.kept[from].laid;
  if (goal < b.laid || base > b.laid) {
    if (from < 0) b.bare.fill(65535); else b.bare.set(b.kept[from].bare);
    b.laid = base;
    rows[0] = 0; rows[1] = b.height;
  }
  const copies = b.width * b.height > PLOT_HUGE ? 0 : PLOT_KEEP;
  while (b.laid < goal) {
    const cut = b.kept.length < copies ? Math.round((line.count * (b.kept.length + 1)) / (copies + 1)) : Infinity;
    const next = Math.min(goal, cut);
    if (next > b.laid) plotSpread(b, line, b.laid, next, rows);
    b.laid = next;
    if (next === cut) b.kept.push({ laid: cut, bare: b.bare.slice() });
  }
  return rows;
}

/** Each stretch between two points as two straight pieces. A pixel belongs to exactly one of them, so a turn never darkens itself. */
function plotSpread(b: PlotBlot, { points: P, ink, scale, take }: PlotStretch, from: number, to: number, rows: [number, number]) {
  const { bare, width: W, height: H } = b;
  for (let i = from; i < to; i++) {
    const o = i * 4;
    const x0 = P[o + 4] * scale, y0 = P[o + 5] * scale, x1 = P[o + 8] * scale, y1 = P[o + 9] * scale;
    const ex = x1 - x0, ey = y1 - y0;
    if (ex * ex + ey * ey < 1e-9) continue;
    const mx = (x1 - P[o] * scale) / 2, my = (y1 - P[o + 1] * scale) / 2, nx = (P[o + 12] * scale - x0) / 2, ny = (P[o + 13] * scale - y0) / 2;
    const cx = (x0 + x1) / 2 + (mx - nx) / 8, cy = (y0 + y1) / 2 + (my - ny) / 8;
    const tx = 1.5 * ex - (mx + nx) / 4, ty = 1.5 * ey - (my + ny) / 4;
    for (let half = 0; half < 2; half++) {
      const ax = half ? cx : x0, ay = half ? cy : y0, bx = half ? x1 : cx, by = half ? y1 : cy;
      const px = half ? tx : mx, py = half ? ty : my, qx = half ? nx : tx, qy = half ? ny : ty;
      const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1e-6, ux = dx / l, uy = dy / l;
      const wide = ink * scale * (P[o + 7] * (half ? 0.25 : 0.75) + P[o + 11] * (half ? 0.75 : 0.25));
      const reach = Math.max(wide, 1) / 2 + 0.5, dark = take * Math.min(wide, 1);
      const left = Math.max(0, Math.floor(Math.min(ax, bx) - reach)), right = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + reach));
      const top = Math.max(0, Math.floor(Math.min(ay, by) - reach)), low = Math.min(H - 1, Math.ceil(Math.max(ay, by) + reach));
      if (top < rows[0]) rows[0] = top;
      if (low + 1 > rows[1]) rows[1] = low + 1;
      for (let y = top; y <= low; y++) {
        const vy = y + 0.5 - ay, wy = y + 0.5 - by;
        for (let x = left, at = y * W + left; x <= right; x++, at++) {
          const vx = x + 0.5 - ax, side = Math.abs(vx * uy - vy * ux);
          if (side >= reach || vx * px + vy * py < 0 || (x + 0.5 - bx) * qx + wy * qy >= 0) continue;
          bare[at] = bare[at] * (1 - dark * Math.min(1, reach - side)) + 0.5;
        }
      }
    }
  }
}
