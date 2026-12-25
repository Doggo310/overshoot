/**
 * The few elements a cell can hold, and how they are drawn. A cell is one small number:
 * element * 8 + quarter turns * 2 + inverted. Inverted means light ground, dark element.
 */
export const MODULE_VOID = 0, MODULE_QUARTER = 1, MODULE_HALF = 2, MODULE_WEDGE = 3, MODULE_BAR = 4, MODULE_BELT = 5;

export const moduleCell = (kind: number, turn = 0, inverted: number | boolean = 0) =>
  kind * 8 + ((((kind === MODULE_BELT ? turn % 2 : turn) % 4) + 4) % 4) * 2 + (inverted ? 1 : 0);
export const moduleKind = (cell: number) => cell >> 3;
export const moduleTurn = (cell: number) => (cell >> 1) & 3;
export const moduleTurned = (cell: number, by: number) => (cell < 8 ? cell : moduleCell(cell >> 3, moduleTurn(cell) + by, cell & 1));

/** Outlines in the unit square, y down, clockwise, as x, y, x, y… All of them are convex. */
const moduleOutlines = new Map<number, Float64Array>();
export function moduleOutline(kind: number, turn: number, fine: number): Float64Array {
  const key = kind * 1000 + turn * 100 + fine;
  let out = moduleOutlines.get(key);
  if (out) return out;
  const p: number[] = [];
  const arc = (x: number, y: number, r: number, from: number, sweep: number, n: number) => {
    for (let i = 0; i <= n; i++) { const a = ((from + (sweep * i) / n) * Math.PI) / 180; p.push(x + r * Math.cos(a), y + r * Math.sin(a)); }
  };
  if (kind === MODULE_QUARTER) { p.push(0, 1); arc(0, 1, 1, -90, 90, fine); }
  else if (kind === MODULE_HALF) arc(0, 0.5, 0.5, -90, 180, fine * 2);
  else if (kind === MODULE_WEDGE) p.push(0, 0, 1, 1, 0, 1);
  else if (kind === MODULE_BAR) p.push(0, 0, 0.5, 0, 0.5, 1, 0, 1);
  else if (kind === MODULE_BELT) p.push(0.25, 0, 0.75, 0, 0.75, 1, 0.25, 1);
  else p.push(0, 0, 1, 0, 1, 1, 0, 1);
  for (let k = 0; k < turn; k++) for (let i = 0; i < p.length; i += 2) { const x = p[i]; p[i] = 1 - p[i + 1]; p[i + 1] = x; }
  // Exact on the cell's own edges, so that neighbours share them to the last bit.
  for (let i = 0; i < p.length; i++) p[i] = Math.abs(p[i] - Math.round(p[i] * 2) / 2) < 1e-9 ? Math.round(p[i] * 2) / 2 : p[i];
  moduleOutlines.set(key, (out = Float64Array.from(p)));
  return out;
}
/** Arc segments per quarter circle that keep a curve true at this cell size, in device pixels. */
export const moduleFine = (px: number) => [4, 6, 9, 14, 20, 30, 44][Math.min(6, Math.max(0, Math.ceil(Math.log2(Math.max(px, 1) / 8))))];

/** Is a point of the unit square light? For fitting, not for drawing. */
export function moduleLight(cell: number, x: number, y: number): number {
  let u = x, v = y;
  for (let k = moduleTurn(cell); k > 0; k--) { const s = u; u = v; v = 1 - s; }
  const kind = moduleKind(cell);
  const inside = kind === MODULE_QUARTER ? u * u + (1 - v) ** 2 < 1
    : kind === MODULE_HALF ? u * u + (v - 0.5) ** 2 < 0.25
      : kind === MODULE_WEDGE ? v > u
        : kind === MODULE_BAR ? u < 0.5
          : kind === MODULE_BELT ? Math.abs(u - 0.5) < 0.25 : false;
  return inside === !(cell & 1) ? 1 : 0;
}

/** Adds shapes to the current path of a canvas. Everything of one colour goes into one path, so neighbours leave no seam. */
export class ModulePen {
  fine = 12;
  private readonly ctx: CanvasRenderingContext2D;
  constructor(ctx: CanvasRenderingContext2D) { this.ctx = ctx; }

  /**
   * The light part of a cell lying in the box x0..x1, y0..y1, smeared along dx or dy: everything it covered
   * while it came from there. What was dark all the way stays dark.
   */
  light(cell: number, x0: number, y0: number, x1: number, y1: number, dx = 0, dy = 0) {
    const kind = moduleKind(cell), ctx = this.ctx;
    if (cell & 1 && kind && (dx || dy)) return this.around(cell, x0, y0, x1 - x0, y1 - y0, dx, dy);
    if (cell & 1) {
      const l = x0 + Math.min(0, dx), t = y0 + Math.min(0, dy), r = x1 + Math.max(0, dx), b = y1 + Math.max(0, dy);
      ctx.moveTo(l, t); ctx.lineTo(r, t); ctx.lineTo(r, b); ctx.lineTo(l, b); ctx.closePath();
    }
    if (!kind) return;
    const p = moduleOutline(kind, moduleTurn(cell), this.fine), w = x1 - x0, h = y1 - y0, n = p.length;
    if (cell & 1) {
      // The dark element is a hole, wound the other way round.
      ctx.moveTo(x0 + p[n - 2] * w, y0 + p[n - 1] * h);
      for (let i = n - 4; i >= 0; i -= 2) ctx.lineTo(x0 + p[i] * w, y0 + p[i + 1] * h);
      ctx.closePath();
      return;
    }
    if (!dx && !dy) {
      ctx.moveTo(x0 + p[0] * w, y0 + p[1] * h);
      for (let i = 2; i < n; i += 2) ctx.lineTo(x0 + p[i] * w, y0 + p[i + 1] * h);
      ctx.closePath();
      return;
    }
    // A convex outline swept along a line: edges facing that way are carried along, the others stay.
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n, far = (p[j + 1] - p[i + 1]) * h * dx - (p[j] - p[i]) * w * dy > 0 ? 1 : 0;
      const ax = x0 + p[i] * w + far * dx, ay = y0 + p[i + 1] * h + far * dy;
      if (i) ctx.lineTo(ax, ay); else ctx.moveTo(ax, ay);
      ctx.lineTo(x0 + p[j] * w + far * dx, y0 + p[j + 1] * h + far * dy);
    }
    ctx.closePath();
  }

  /**
   * What surrounds the dark element, swept: the light in front of it and behind it, each on its own. Where the
   * dark reaches the side of the cell there is nothing to sweep, so an arch over two cells stays one arch.
   */
  private around(cell: number, x0: number, y0: number, w: number, h: number, dx: number, dy: number) {
    const ctx = this.ctx, p = moduleOutline(moduleKind(cell), moduleTurn(cell), this.fine), n = p.length;
    const level = dx !== 0, d = level ? dx / w : dy / h, A = level ? 0 : 1, C = 1 - A; // A along the way, C across it
    let top = 1, end = 0;
    for (let i = 0; i < n; i += 2) { top = Math.min(top, p[i + C]); end = Math.max(end, p[i + C]); }
    /** A piece between a straight side and a chain of points, always clockwise. */
    const piece = (side: number, chain: number[], near: boolean) => {
      const s = side + (near ? Math.min(0, d) : Math.max(0, d)), o = near ? Math.max(0, d) : Math.min(0, d), m = chain.length;
      const pts = [s, chain[1], ...chain.flatMap((v, k) => (k % 2 ? [] : [v + o, chain[k + 1]])), s, chain[m - 1]];
      let area = 0;
      for (let k = 0; k < pts.length; k += 2) { const q = (k + 2) % pts.length; area += pts[k] * pts[q + 1] - pts[q] * pts[k + 1]; }
      const turn = area > 0 === level ? 1 : -1;
      for (let k = 0; k < pts.length; k += 2) {
        const q = turn > 0 ? k : pts.length - 2 - k;
        const x = x0 + (level ? pts[q] : pts[q + 1]) * w, y = y0 + (level ? pts[q + 1] : pts[q]) * h;
        if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.closePath();
    };
    if (top > 0) piece(0, [1, 0, 1, top], true);
    if (end < 1) piece(0, [1, end, 1, 1], true);
    const chains: [number[], number[]] = [[], []];
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n, step = (p[j + C] - p[i + C]) * (level ? 1 : -1);
      if (Math.abs(step) < 1e-9) continue;
      chains[step > 0 ? 1 : 0].push(p[i + A], p[i + C], p[j + A], p[j + C]);
    }
    for (const k of [0, 1] as const) {
      const pts: [number, number][] = [];
      for (let i = 0; i < chains[k].length; i += 2) pts.push([chains[k][i], chains[k][i + 1]]);
      if (!pts.some(([a]) => Math.abs(a - k) > 1e-6)) continue;
      pts.sort((a, b) => a[1] - b[1]);
      piece(k, pts.flat(), k === 0);
    }
  }

  /** The element alone, turned by an angle about the middle of its cell. A full cell is a square. */
  turned(cell: number, x: number, y: number, size: number, angle: number) {
    const p = moduleOutline(moduleKind(cell), moduleTurn(cell), this.fine), ctx = this.ctx;
    const c = Math.cos(angle) * size, s = Math.sin(angle) * size;
    for (let i = 0; i < p.length; i += 2) {
      const u = p[i] - 0.5, v = p[i + 1] - 0.5, px = x + u * c - v * s, py = y + u * s + v * c;
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath();
  }
}
