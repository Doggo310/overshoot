import { distanceField, fontAt, graphemes, isCjk, layoutText, mix, smooth, type TextBlock } from '../../core';

/** Two equal sheets lying on each other. Lengths are in half short sides of the stage, y up. */
export interface PolarPlan {
  /** Half the stage. */
  half: readonly [number, number];
  radius: number;
  /** Centre of the lower sheet; the upper one lies opposite, at minus this. */
  home: readonly [number, number];
}

export function polarPlan(width: number, height: number, size: number, apart: number): PolarPlan {
  const short = Math.min(width, height) / 2;
  const half = [width / 2 / short, height / 2 / short] as const;
  const long = Math.min(2.6, Math.max(...half));
  // On a stage that is nearly square both discs lie in it whole, with a margin; on a long one they run off it.
  const whole = Math.min((long - 0.1) / (1 + 0.478 * apart), 0.905 / (1 + 0.148 * apart));
  const radius = size * mix(whole, 0.9 + 0.38 * long, smooth(1.16, 1.42, long));
  // Side by side on a wide stage, one above the other on a tall one, never quite level.
  const turn = width >= height ? -0.3 : Math.PI / 2 - 0.3;
  const d = radius * apart * 0.5;
  return { half, radius, home: [-Math.cos(turn) * d, -Math.sin(turn) * d] };
}

interface PolarRow { block: TextBlock; left: number; width: number; up: number; down: number }
export interface PolarWord {
  /** Distance to the edge of the letters in world units, negative inside. */
  field: Float32Array;
  width: number;
  height: number;
  /** Centre and half size of the bitmap in the world. */
  box: [number, number, number, number];
  letters: number;
}

/** Every way of breaking the text into rows that respects words; given line breaks are kept. */
function polarBreaks(said: string, tall: boolean): string[][] {
  const lines = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 1) return [lines.slice(0, 7)];
  const units: string[] = [];
  for (const part of lines[0].split(/\s+/)) {
    let first = true;
    for (const ch of graphemes(part)) {
      const last = units[units.length - 1] ?? '';
      const tail = last.slice(-1);
      const apart = (isCjk(ch) || (!!tail && isCjk(tail))) && !/[\p{P}]/u.test(ch);
      if (first || apart) units.push((first && units.length ? ' ' : '') + ch);
      else units[units.length - 1] += ch;
      first = false;
    }
  }
  // One long word on a tall stage may be cut in two or three.
  if (units.length === 1 && tall && graphemes(units[0]).length > 5) {
    const g = graphemes(units[0]);
    return [1, 2, 3].map((n) => Array.from({ length: n }, (_, i) => g.slice(Math.round((g.length * i) / n), Math.round((g.length * (i + 1)) / n)).join('')));
  }
  const out: string[][] = [];
  for (let n = 1; n <= Math.min(6, units.length); n++) {
    const rows: string[] = [];
    let i = 0, left = units.reduce((a, u) => a + graphemes(u).length, 0);
    for (let r = 0; r < n; r++) {
      const want = left / (n - r);
      let row = '';
      while (i < units.length && (!row || (units.length - i > n - r - 1 && graphemes(row).length + graphemes(units[i]).length / 2 <= want))) row += units[i++];
      left -= graphemes(row).length;
      rows.push(row.trim());
    }
    if (i === units.length) out.push(rows);
  }
  return out;
}

const POLAR_EM = 200;

/** Set the word as large as the overlap of the sheets allows, whole, rows of equal width where that is sane. */
export function polarWord(said: string, font: string, plan: PolarPlan, pixels: number): PolarWord | null {
  const { radius, home, half } = plan;
  const edge = 0.06;
  const fits = (x: number, y: number) =>
    Math.hypot(Math.abs(x) + Math.abs(home[0]), Math.abs(y) + Math.abs(home[1])) < radius - edge && Math.abs(x) < half[0] - 0.12 && Math.abs(y) < half[1] - 0.12;
  let best: { rows: PolarRow[]; scale: number[]; y: number[]; w: number; h: number; k: number } | null = null;
  let most = 0;
  const whole = !/[\s]/.test(said.trim()) && !graphemes(said).some(isCjk);
  for (const way of polarBreaks(said, half[1] > half[0])) {
    const rows = way.map((line): PolarRow => {
      const block = layoutText(line, { font, size: POLAR_EM, tracking: -0.018 });
      const c = document.createElement('canvas').getContext('2d')!;
      c.font = fontAt(font, POLAR_EM);
      let l = 1e9, r = -1e9, up = -1e9, down = -1e9;
      for (const q of block.glyphs) {
        const m = c.measureText(q.ch);
        l = Math.min(l, q.x - m.actualBoundingBoxLeft); r = Math.max(r, q.x + m.actualBoundingBoxRight);
        up = Math.max(up, m.actualBoundingBoxAscent); down = Math.max(down, m.actualBoundingBoxDescent);
      }
      return { block, left: l, width: r - l, up, down };
    }).filter((r) => r.width > 0 && r.up + r.down > 0);
    if (!rows.length) continue;
    const mean = Math.exp(rows.reduce((a, r) => a + Math.log(r.width), 0) / rows.length);
    const w = Math.max(...rows.map((r) => r.width * Math.min(2, Math.max(0.6, mean / r.width))));
    const scale = rows.map((r) => Math.min(w / r.width, Math.max(0.6, mean / r.width) * 1.8));
    const gap = 0.085 * Math.min(...rows.map((r, i) => (r.up + r.down) * scale[i]));
    const y: number[] = [];
    let h = 0;
    rows.forEach((r, i) => { h += (i ? gap : 0) + r.up * scale[i]; y.push(h); h += r.down * scale[i]; });
    let lo = 0, hi = (half[0] * 2) / w;
    for (let i = 0; i < 24; i++) {
      const k = (lo + hi) / 2;
      const ok = rows.every((r, j) => [y[j] - r.up * scale[j], y[j] + r.down * scale[j]].every((q) => fits((r.width * scale[j] * k) / 2, (h / 2 - q) * k)));
      if (ok) lo = k; else hi = k;
    }
    const ink = rows.reduce((a, r, i) => a + r.width * (r.up + r.down) * scale[i] ** 2, 0) * lo * lo * (whole ? 0.62 ** (rows.length - 1) : 1); // a cut word has to earn it
    if (ink > most) { most = ink; best = { rows, scale, y, w, h, k: lo }; }
  }
  if (!best) return null;
  const { rows, scale, y, w, h, k } = best;
  const pad = 14;
  const f = Math.min(1000 / w, 700 / h, pixels * k);
  const width = Math.ceil(w * f) + pad * 2, height = Math.ceil(h * f) + pad * 2;
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  let letters = 0;
  rows.forEach((r, i) => {
    ctx.setTransform(f * scale[i], 0, 0, f * scale[i], pad + (w * f) / 2 - ((r.width / 2 + r.left) * f * scale[i]), pad + y[i] * f);
    ctx.font = fontAt(font, POLAR_EM);
    for (const g of r.block.glyphs) { ctx.fillText(g.ch, g.x, 0); letters++; }
  });
  const px = ctx.getImageData(0, 0, width, height).data;
  const data = new Uint8ClampedArray(width * height);
  for (let i = 0; i < data.length; i++) data[i] = px[i * 4 + 3];
  const field = distanceField({ data, width, height });
  const unit = k / f;
  for (let i = 0; i < field.length; i++) field[i] *= unit;
  return { field, width, height, box: [0, 0, (width / 2) * unit, (height / 2) * unit], letters };
}
