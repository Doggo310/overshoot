import { distanceField, fontAt, graphemes, isCjk, layoutText, measurer, type TextBlock } from '../../core';

/** Where everything sits on the plate. Units: a plate has an area of two. */
export interface GrainSetting {
  /** Half extents of the plate. */
  half: [number, number];
  /** The turned disc: centre and radius. The cutter faces the plate from here. */
  hub: [number, number, number];
  /** Centre of the arcs in the letters: the same place, or further off when the disc stands in line with them. */
  turn: [number, number];
  /** Direction of the straight brushing, radians. */
  grain: number;
  /** Distance to the letters: x, y of the lower left corner, width, height in plate units. */
  field: [number, number, number, number];
  data: Float32Array;
  cols: number;
  rows: number;
  count: number;
}

const PAD = 20;

/** Every sensible way to break the text, fewest lines first. */
function ways(said: string, font: string, tall: boolean): TextBlock[] {
  const cjk = [...said].some(isCjk);
  const spec = { font, size: 100, tracking: cjk ? 0.02 : -0.012, leading: cjk ? 1.04 : 0.9, align: 'left' as const };
  const out = [layoutText(said, spec)];
  if (said.includes('\n')) return out;
  const whole = out[0].width;
  for (let n = 2; n <= 7; n++) for (const slack of [1.02, 1.18, 1.4]) {
    const b = layoutText(said, { ...spec, width: (whole / n) * slack });
    if (b.lines.length === n && b.lines.every((l) => l.w <= whole * 0.98)) { out.push(b); break; }
  }
  // A single word on a tall plate may be stacked.
  const g = graphemes(said.trim());
  if (tall && out.length === 1 && g.length > 3 && !/\s/.test(said.trim())) for (const per of [1, 2, 3, 4]) {
    if (per >= g.length) break;
    const rows: string[] = [];
    for (let i = 0; i < g.length; i += per) rows.push(g.slice(i, i + per).join(''));
    out.push(layoutText(rows.join('\n'), spec));
  }
  return out;
}

interface Ink { x: number; y: number; w: number; h: number }
/** What the letters really cover, which is not what the font reserves for them. */
function inkOf(b: TextBlock, font: string, line = -1): Ink | null {
  const ctx = measurer(font, b.size);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const g of b.glyphs) {
    if (line >= 0 && g.line !== line) continue;
    const m = ctx.measureText(g.ch);
    if (m.actualBoundingBoxRight + m.actualBoundingBoxLeft <= 0) continue;
    x0 = Math.min(x0, g.x - m.actualBoundingBoxLeft); x1 = Math.max(x1, g.x + m.actualBoundingBoxRight);
    y0 = Math.min(y0, g.y - m.actualBoundingBoxAscent); y1 = Math.max(y1, g.y + m.actualBoundingBoxDescent);
  }
  return x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/**
 * The letters carry arcs around the disc, the plate is brushed straight towards it. The two directions are square to
 * each other along the axis and close up away from it, so the disc keeps its distance from a tall block of text.
 */
export function grainSetting(said: string, font: string, half: [number, number], disc: number): GrainSetting {
  const [a, b] = half;
  const least = Math.min(a, b);
  const R = disc * least;
  const edge = 0.17 * least;
  let best: { size: number; block: TextBlock; ink: Ink; below: boolean; k: number; dist: number } | null = null;
  for (const block of ways(said, font, b > a)) {
    const ink = inkOf(block, font);
    if (!ink) continue;
    for (const below of [false, true]) {
      const [A, B] = below ? [b, a] : [a, b];         // A runs along the axis from the word to the disc
      const [w, h] = below ? [ink.h, ink.w] : [ink.w, ink.h];
      let lo = 0, hi = (2 * B - edge * 1.6) / h;
      const need = (k: number) => Math.max(R * 1.42, (k * h) / 2 / (a > b * 1.15 ? 0.64 : 0.76));
      for (let i = 0; i < 24; i++) {
        const k = (lo + hi) / 2;
        if (w * k + need(k) + R + edge * 2 <= 2 * A) lo = k; else hi = k;
      }
      const size = lo * (below === b > a ? 1 : 0.86);
      if (!best || size > best.size * 1.02) best = { size, block, ink, below, k: lo, dist: need(lo) };
    }
  }
  /* Several lines: the disc is one more letter, as tall as they are, at the end of the line that has room for it. */
  const rim = 0.15 * least;
  let row: { block: TextBlock; ink: Ink; k: number; x: number; y: number; r: number } | null = null;
  for (const block of ways(said, font, b > a)) {
    const ink = inkOf(block, font);
    if (!ink || block.lines.length < 2) continue;
    block.lines.forEach((_, i) => {
      const l = inkOf(block, font, i);
      if (!l) return;
      const wide = Math.max(ink.w, l.x - ink.x + l.w + l.h * 1.16);
      const k = Math.min((2 * a - rim * 2) / wide, (2 * b - rim * 2) / ink.h), last = i === block.lines.length - 1;
      if (row && k * (last ? 1.08 : 1) <= row.k) return;
      // Room to spare goes between the word and the disc, which stays in line with the margin.
      const spare = Math.min((2 * a - rim * 2) / k - wide, l.h * 0.9) + wide;
      row = { block, ink, k, x: spare - l.h / 2, y: l.y - ink.y + l.h / 2, r: l.h / 2 };
    });
  }
  const line = row as { block: TextBlock; ink: Ink; k: number; x: number; y: number; r: number } | null;
  if (line && (!best || line.k > best.k * 0.92)) {
    const { k, ink } = line, w = ink.w * k, h = ink.h * k;
    const wide = Math.max(w, (line.x + line.r) * k), left = -wide / 2, top = h / 2;
    return {
      half, hub: [left + line.x * k, top - line.y * k, line.r * k], turn: [left + w + h * 0.9, 0], grain: 0,
      ...grainPlate(line.block, ink, font, k, left, top), count: line.block.glyphs.length,
    };
  }

  const below = best ? best.below : b > a;
  if (!best) return { half, hub: [0, 0, R], turn: [0, 0], grain: below ? Math.PI / 2 : 0, field: [9, 9, 1, 1], data: new Float32Array(4).fill(1), cols: 2, rows: 2, count: 0 };

  const { block, ink, k } = best;
  const w = ink.w * k, h = ink.h * k;
  // Any room to spare puts the disc further away: the arcs in the letters get flatter and the word reads better.
  const spare = 2 * (below ? b : a) - ((below ? h : w) + best.dist + R + edge * 2);
  const dist = best.dist + Math.max(0, Math.min(spare * (below ? 0.6 : 0.4), (below ? w : h) * 1.1 - best.dist));
  const along = (below ? h : w) + dist + R;
  // Word and disc share the plate; what is left over goes mostly between the disc and the edge it faces.
  const [A] = below ? [b] : [a];
  const lead = edge + (2 * A - along - edge * 2) * 0.5;
  const left = below ? -w / 2 : -a + lead;
  const top = below ? b - lead : h / 2;
  const hub: [number, number, number] = below ? [0, top - h - dist, R] : [left + w + dist, 0, R];

  return { half, hub, turn: [hub[0], hub[1]], grain: below ? Math.PI / 2 : 0, ...grainPlate(block, ink, font, k, left, top), count: block.glyphs.length };
}

/** The distance to the letters, for a block whose ink starts at left, top. */
function grainPlate(block: TextBlock, ink: Ink, font: string, k: number, left: number, top: number): Pick<GrainSetting, 'field' | 'data' | 'cols' | 'rows'> {
  const px = Math.min(1400 / ink.w, 860 / ink.h);     // pixels per unit of the measured block
  const cols = Math.ceil(ink.w * px) + PAD * 2, rows = Math.ceil(ink.h * px) + PAD * 2;
  const c = document.createElement('canvas');
  c.width = cols;
  c.height = rows;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.font = fontAt(font, block.size * px);
  for (const g of block.glyphs) ctx.fillText(g.ch, (g.x - ink.x) * px + PAD, (g.y - ink.y) * px + PAD);
  const rgba = ctx.getImageData(0, 0, cols, rows).data;
  const cover = new Uint8ClampedArray(cols * rows);
  for (let i = 0; i < cover.length; i++) cover[i] = rgba[i * 4 + 3];
  const data = distanceField({ data: cover, width: cols, height: rows });
  const unit = k / px;
  // The close-up magnifies this field ten times: take the steps of the bitmap out of it.
  for (const step of [1, cols, 1, cols]) {
    let before = data[0];
    for (let i = step; i < data.length - step; i++) {
      const was = data[i];
      data[i] = ((step === 1 ? before : data[i - step]) + was * 2 + data[i + step]) / 4;
      before = was;
    }
  }
  for (let i = 0; i < data.length; i++) data[i] *= unit;
  return { data, cols, rows, field: [left - PAD * unit, top - ink.h * k - PAD * unit, cols * unit, rows * unit] };
}
