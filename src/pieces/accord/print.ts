import { distanceField, fontAt, layoutText, measurer, type TextBlock } from '../../core';
import type { AccordPlan } from './plan';

export interface AccordInk { font: string; paper: string; ink: string }

/** The same family in another weight. */
export const accordWeight = (font: string, weight: number) => `${weight} ${font.replace(/^((?:normal|italic|oblique|bold|[1-9]\d\d)\s+)*/, '')}`;

function pour(c: CanvasRenderingContext2D, b: TextBlock, font: string, x: number, y: number) {
  c.font = fontAt(font, b.size);
  c.textBaseline = 'alphabetic';
  for (const g of b.glyphs) c.fillText(g.ch, x + g.x, y + g.y);
}
/** Opening quotes hang in the margin, and round or slanted letters stand a little further out, so the edge looks straight. */
function hang(b: TextBlock, font: string): TextBlock {
  const c = measurer(font, b.size);
  for (const l of b.lines) {
    const first = b.glyphs[l.from];
    if (!first) continue;
    const by = /^[“‘"'«]/.test(first.ch) ? first.w : -c.measureText(first.ch).actualBoundingBoxLeft;
    for (let k = l.from; k < l.to; k++) b.glyphs[k].x -= by;
  }
  return b;
}
/** Break a paragraph so that no line is much shorter than the others and no word is left alone at the end. */
function paragraph(text: string, font: string, size: number, width: number, leading: number): TextBlock {
  const set = (w: number) => layoutText(text, { font, size, width: w, leading });
  const wide = set(width);
  let best = wide, score = Infinity;
  for (let w = width; w > width * 0.7; w -= size * 0.35) {
    const b = set(w);
    if (b.lines.length > wide.lines.length) break;
    const long = Math.max(...b.lines.map((l) => l.w));
    const rag = b.lines.reduce((a, l, k) => a + (k === b.lines.length - 1 ? Math.max(0, 0.5 - l.w / long) * 3 : (1 - l.w / long) ** 2 * 2), 0) + (1 - w / width) * 0.4;
    if (rag < score) { score = rag; best = b; }
  }
  return hang(best, font);
}
/** Capital height of the font as a share of its size. */
const caps = (font: string) => measurer(font, 100).measureText('H').actualBoundingBoxAscent / 100;

/** Sizes that hold for the whole book, so that it reads as one. */
export interface AccordSetting { title: number; body: number; margin: number }
export function accordSetting(plan: AccordPlan, font: string, pictured: readonly boolean[]): AccordSetting {
  // Everything here is in panel widths.
  const { pair, tall, scale, chapters } = plan, px = 100;
  const margin = pair ? 0.075 : 0.07;
  const heavy = measurer(font, px);
  let widest = 0;
  chapters.forEach((c, k) => {
    if (!pictured[k]) return;
    for (const word of c.title.split(/\s+/)) widest = Math.max(widest, heavy.measureText(word).width / px);
    // Short titles stay on one line.
    if (c.title.length <= 7) widest = Math.max(widest, heavy.measureText(c.title).width / px);
  });
  const title = Math.min(pair ? 0.3 : 0.27, (1 - 2 * margin) / Math.max(0.5, widest * 0.965));
  const most = Math.max(0, ...chapters.map((c) => c.body.length + 1.1 * (c.body.match(/[\u3000-\u9fff\uff00-\uffef]/g)?.length ?? 0)));
  const room = pair ? tall - 0.95 : tall * 0.4;
  const body = Math.min(pair ? 0.054 : 0.052, Math.max(11.5 / scale, Math.sqrt((room * (1 - 2 * margin)) / Math.max(40, most) / 0.72)));
  return { title, body, margin };
}

type Draw = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => void;

/**
 * One chapter, printed flat: two panels side by side, or one. The canvas is in panel widths. A chapter with a
 * picture has the picture on the first panel; without one, its title runs across the fold as large as it goes.
 */
export function accordPrint(c: CanvasRenderingContext2D, plan: AccordPlan, k: number, o: AccordInk, set: AccordSetting, picture: Draw | null) {
  const { pair, tall, chapters } = plan, { margin: m } = set;
  const { title, body } = chapters[k] ?? { title: '', body: '' };
  const wide = pair ? 2 : 1, light = accordWeight(o.font, 450);
  c.fillStyle = o.paper;
  c.fillRect(0, 0, wide, tall);
  // Fonts are set at a hundred times the size: browsers round very small ones.
  const Z = 100, inner = (1 - 2 * m) * Z;
  const at = (x: number, y: number, draw: () => void) => { c.save(); c.translate(x, y); c.scale(1 / Z, 1 / Z); c.fillStyle = o.ink; draw(); c.restore(); };
  const text = paragraph(body, light, set.body * Z, Math.min(inner, set.body * Z * 21), 1.32);
  const foot = tall - m - (text.lines.length - 1) * set.body * 1.32;
  const x = pair ? 1 + m : m;
  const heads = (size: number, width: number, wrap = true) => hang(layoutText(title, { font: o.font, size, tracking: -0.035, leading: 0.9, width: wrap ? width : undefined }), o.font);
  if (picture) {
    /*
     * Three ways to set a spread, in turn: picture on the left; picture across the fold with the words above it;
     * picture on the right.
     */
    const way = pair ? [0, 1, 2, 0][k % 4] : 0, cap = caps(o.font) * set.title;
    const b = heads(set.title * Z, inner), deep = pair ? tall : tall * 0.5;
    if (way === 1) {
      const top = m + cap + (b.lines.length - 1) * 0.9 * set.title + m * 1.5;
      picture(c, 0, top, 2, tall - top);
      at(m, m + cap, () => pour(c, b, o.font, 0, -b.ascent));
      at(1 + m, m + caps(light) * set.body, () => pour(c, text, light, 0, -text.ascent));
      return;
    }
    const from = way === 2 ? m : x;
    picture(c, way === 2 ? 1 : 0, 0, 1, deep);
    at(from, (pair ? m : deep + m) + cap, () => pour(c, b, o.font, 0, -b.ascent));
    at(from, foot, () => pour(c, text, light, 0, -text.ascent));
    return;
  } else {
    // As large as the spread allows.
    const full = (wide - 2 * m) * Z, high = (foot - set.body * 2.2 - m) * Z;
    let [lo, hi] = [4, 200];
    for (let i = 0; i < 14; i++) {
      const s = (lo + hi) / 2, b = heads(s, full);
      const h = caps(o.font) * s + (b.lines.length - 1) * 0.9 * s;
      if (h <= high && b.lines.every((l) => l.w <= full)) lo = s; else hi = s;
    }
    const b = heads(lo, full);
    at(m, m + caps(o.font) * (lo / Z), () => pour(c, b, o.font, 0, -b.ascent));
  }
  at(x, foot, () => pour(c, text, light, 0, -text.ascent));
}

/** The back of the last panel: the outside of the closed book. */
export function accordCover(c: CanvasRenderingContext2D, plan: AccordPlan, line: string, o: AccordInk, set: AccordSetting) {
  c.fillStyle = o.paper;
  c.fillRect(0, 0, 1, plan.tall);
  const Z = 100, font = accordWeight(o.font, 600), size = 0.098 * Z;
  const b = paragraph(line, font, size, 0.62 * Z, 1.04);
  c.save();
  c.translate(set.margin, set.margin + caps(font) * (size / Z));
  c.scale(1 / Z, 1 / Z);
  c.fillStyle = o.ink;
  pour(c, b, font, 0, -b.ascent);
  c.restore();
}

/**
 * The word as a distance field that covers its band. On the way it is seen five times as large as at the end, and a
 * distance stays sharp at any size.
 */
export function accordWord(word: string, font: string, aspect: number, reach: number): { data: Uint8Array; width: number; height: number } {
  const width = 1536, height = Math.max(24, Math.min(1024, Math.round(width / aspect)));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  const lines = word.split('\n');
  const spec = { font, tracking: -0.02 };
  const b = layoutText(lines.join('\n'), { ...spec, size: 100, leading: 0.86, align: 'center' });
  // Fit the ink, not the line boxes.
  let [x0, x1, y0, y1] = [1e9, -1e9, 1e9, -1e9];
  const pen = measurer(font, 100);
  for (const g of b.glyphs) {
    const m = pen.measureText(g.ch);
    x0 = Math.min(x0, g.x - m.actualBoundingBoxLeft); x1 = Math.max(x1, g.x + m.actualBoundingBoxRight);
    y0 = Math.min(y0, g.y - m.actualBoundingBoxAscent); y1 = Math.max(y1, g.y + m.actualBoundingBoxDescent);
  }
  if (b.glyphs.length) {
    const s = Math.min((width * 0.955) / (x1 - x0), (height * 0.86) / (y1 - y0));
    c.translate(width / 2, height / 2);
    c.scale(s, s);
    c.translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    pour(c, b, font, 0, 0);
  }
  const rgba = c.getImageData(0, 0, width, height).data, cover = new Uint8ClampedArray(width * height);
  for (let i = 0; i < cover.length; i++) cover[i] = rgba[i * 4 + 3];
  const d = distanceField({ data: cover, width, height });
  return { data: Uint8Array.from(d, (v) => Math.max(0, Math.min(255, Math.round((v / reach + 0.5) * 255)))), width, height };
}
