/** Setting type by its ink: every word is placed and sized by the black it prints, not by its side bearings. */
export type Ctx = CanvasRenderingContext2D;
export const BLACK = '#0a0a0a';
export const WHITE = '#f4f4f2';

export interface Face { family: string; weight: number; /** Tracking in em. */ track: number; stretch?: CanvasFontStretch; /** Ink spread in em, so that hairlines survive on a photograph. */ spread?: number }
export const TALL: Face = { family: '"OS Tall", Impact, sans-serif', weight: 400, track: -0.012 };
export const WIDE: Face = { family: '"OS Wide", "Arial Black", sans-serif', weight: 800, track: -0.055 };
export const GROTESK: Face = { family: '"OS Grotesk", "Helvetica Neue", Arial, sans-serif', weight: 700, track: -0.05 };
export const HEAVY: Face = { ...GROTESK, weight: 900, track: -0.055 };
export const DIDONE: Face = { family: '"OS Didone", Didot, "Bodoni 72", serif', weight: 500, track: -0.04 };
export const DIDONE_ON: Face = { ...DIDONE, weight: 500, track: -0.02, spread: 0.0105 };
export const NARROW: Face = { family: '"OS Archivo", "Arial Narrow", sans-serif', weight: 800, track: -0.025, stretch: 'extra-condensed' };
export const EXPANDED: Face = { ...NARROW, weight: 900, track: -0.03, stretch: 'expanded' };
export const TEXT: Face = { ...GROTESK, weight: 500, track: -0.008 };

const FACES = [TALL, WIDE, GROTESK, HEAVY, DIDONE, DIDONE_ON, NARROW, EXPANDED, TEXT];
export const fonts = () => Promise.allSettled(FACES.map((f) => document.fonts.load(`${f.weight} 100px ${f.family.split(',')[0]}`, 'AaBbGg0123')));

export interface Ink { size: number; l: number; r: number; t: number; b: number; w: number; h: number }
function use(ctx: Ctx, f: Face, size: number) {
  ctx.font = `${f.weight} ${size}px ${f.family}`;
  if ('fontStretch' in ctx) ctx.fontStretch = f.stretch ?? 'normal';
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${f.track * size}px`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}
/** What a word covers at this size, measured from the point it is drawn at. */
export function ink(ctx: Ctx, text: string, f: Face, size: number): Ink {
  use(ctx, f, 400);
  const m = ctx.measureText(text);
  const k = size / 400;
  const [l, r, t, b] = [-m.actualBoundingBoxLeft * k, m.actualBoundingBoxRight * k, -m.actualBoundingBoxAscent * k, m.actualBoundingBoxDescent * k];
  return { size, l, r, t, b, w: r - l, h: b - t };
}

export interface Place {
  /** The point the ink hangs from, and which point of the ink that is: 0 left/top, 1 right/bottom. */
  x: number; y: number; ax?: number; ay?: number;
  /** Size in px, or as large as fits this width and height of ink. */
  size?: number; w?: number; h?: number;
  fill?: string; turn?: number;
  /** Stand on the baseline instead of on the lowest ink. */
  base?: boolean;
}
export function word(ctx: Ctx, text: string, f: Face, p: Place): Ink {
  let size = p.size ?? Infinity;
  if (p.w || p.h) {
    const one = ink(ctx, text, f, 100);
    size = Math.min(size, p.w ? (100 * p.w) / one.w : Infinity, p.h ? (100 * p.h) / one.h : Infinity);
  }
  const m = ink(ctx, text, f, size);
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.turn) ctx.rotate(p.turn);
  use(ctx, f, size);
  ctx.fillStyle = p.fill ?? BLACK;
  const [x, y] = [-m.l - m.w * (p.ax ?? 0), p.base ? 0 : -m.t - m.h * (p.ay ?? 0)];
  ctx.fillText(text, x, y);
  if (f.spread) {
    ctx.lineWidth = f.spread * size;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ctx.fillStyle;
    ctx.strokeText(text, x, y);
  }
  ctx.restore();
  return m;
}
export const fill = (ctx: Ctx, w: number, h: number, colour: string) => { ctx.fillStyle = colour; ctx.fillRect(0, 0, w, h); };
/** The one margin and the one small size of the publication. */
export const page = (w: number, h: number) => {
  const s = Math.sqrt(w * h);
  return { m: Math.max(12, s * 0.032), small: Math.max(10, s * 0.0185), tall: h > w * 1.12, square: h <= w * 1.12 && w < h * 1.3, flat: w > h * 2 };
};
/** Small print, line by line, from its first or last baseline. */
export function small(ctx: Ctx, lines: string[], x: number, y: number, size: number, colour: string, o: { ax?: number; up?: boolean } = {}) {
  const lead = size * 1.22;
  lines.forEach((line, i) => word(ctx, line, TEXT, { x, y: y + (o.up ? (i - lines.length + 1) * lead : i * lead + size * 0.72), size, ax: o.ax, base: true, fill: colour }));
}
