import { isCjk, layoutText, measurer } from '../../core';
import type { SpreadForm, SpreadPage, SpreadWalls } from './plan';

export interface SpreadCopy { head: string; text: string; figure: string; unit: string }
/** 'Headline | text | figure unit', one spread per line, five at most. */
export function spreadCopy(items: string): SpreadCopy[] {
  const rows = items.split('\n').map((r) => r.trim()).filter(Boolean).slice(0, 5).map((r) => {
    const [head = '', text = '', figure = ''] = r.split('|').map((s) => s.trim());
    const [first, ...rest] = figure.split(/\s+/);
    return { head, text, figure: first ?? '', unit: rest.join(' ') };
  });
  return rows.length ? rows : [{ head: '', text: '', figure: '', unit: '' }];
}

export interface SpreadLetter { ch: string; x: number; y: number }
export interface SpreadLine { s: string; x: number; y: number }
/** Everything a spread says, placed from the top left corner of the cell it stands in. */
export interface SpreadSetting {
  size: number; letters: SpreadLetter[];
  body: number; lines: SpreadLine[];
  /** The paragraph stands in its own column, not under the headline. */
  apart: boolean;
}

const cap = (font: string, px: number) => measurer(font, px).measureText('H').actualBoundingBoxAscent;

interface SpreadHead { size: number; letters: SpreadLetter[]; width: number; height: number }
/** The largest setting that fits, measured by its ink: margins count from what is black, not from the em box. */
export function spreadHead(text: string, font: string, width: number, height: number): SpreadHead {
  const none = { size: 0, letters: [], width: 0, height: 0 };
  if (!text || width < 8 || height < 8) return none;
  const tracking = [...text].some(isCjk) ? 0 : -0.035, leading = [...text].some(isCjk) ? 1.06 : 0.9;
  const set = (size: number): SpreadHead => {
    const block = layoutText(text, { font, size, tracking, leading, width });
    const pen = measurer(font, size);
    let [l, r, t, b] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const g of block.glyphs) {
      const m = pen.measureText(g.ch);
      l = Math.min(l, g.x - m.actualBoundingBoxLeft);
      r = Math.max(r, g.x + m.actualBoundingBoxRight);
      t = Math.min(t, g.y - m.actualBoundingBoxAscent);
      b = Math.max(b, g.y + m.actualBoundingBoxDescent);
    }
    if (r < l) return none;
    // Each line hangs from its own ink, so an O and an H share one optical margin.
    const starts = block.lines.map((q) => {
      const g = block.glyphs[q.from];
      return g ? g.x - pen.measureText(g.ch).actualBoundingBoxLeft - l : 0;
    });
    return { size, letters: block.glyphs.map((g) => ({ ch: g.ch, x: g.x - l - starts[g.line], y: g.y - t })), width: r - l, height: b - t };
  };
  let lo = 4, hi = Math.max(width, height) * 1.6, best = set(lo);
  for (let i = 0; i < 13; i++) {
    const mid = (lo + hi) / 2, s = set(mid);
    if (s.width <= width && s.height <= height) { lo = mid; best = s; } else hi = mid;
  }
  return best;
}

export interface SpreadBlock { lines: SpreadLine[]; height: number }
/** A ragged paragraph. `careful` looks for the measure with the calmest edge and no lonely word at the end. */
export function spreadBody(text: string, font: string, size: number, width: number, careful: boolean): SpreadBlock {
  if (!text || width < size * 2) return { lines: [], height: 0 };
  const cjk = [...text].filter(isCjk).length > text.length / 3;
  const leading = cjk ? 1.62 : 1.38;
  let best = layoutText(text, { font, size, width, leading });
  if (careful && best.lines.length > 2) {
    let least = Infinity;
    for (let k = 0; k <= 10; k++) {
      const b = layoutText(text, { font, size, width: width * (1 - k * 0.02), leading });
      if (b.lines.length > best.lines.length + 1) break;
      const ws = b.lines.map((l) => l.w), end = ws.pop()!, full = Math.max(...ws);
      const lonely = b.glyphs.slice(b.lines[b.lines.length - 1].from).every((g, i, all) => !i || g.x - all[i - 1].x - all[i - 1].w < size * 0.12);
      const cost = ws.reduce((s, w) => s + ((full - w) / full) ** 2, 0) / ws.length + (end < full * 0.3 || (lonely && !cjk) ? 1 : 0) + k * 0.002;
      if (cost < least) { least = cost; best = b; }
    }
  }
  const top = cap(font, size), pen = measurer(font, size);
  const lines = best.lines.map((l, k) => {
    const row = best.glyphs.slice(l.from, l.to);
    let s = '';
    row.forEach((g, i) => { s += (i && g.x - row[i - 1].x - row[i - 1].w > size * 0.1 ? ' ' : '') + g.ch; });
    // Quotation marks hang in the margin.
    const hang = row.length && /[“‘"'「『]/.test(row[0].ch) ? pen.measureText(row[0].ch).width * (isCjk(row[0].ch) ? 0.5 : 1) : 0;
    return { s, x: -hang, y: top + k * leading * size };
  });
  return { lines, height: top + (lines.length - 1) * leading * size };
}

export const spreadPad = (p: SpreadPage) => Math.round(Math.max(9, Math.min(p.w, p.h) * (p.tall ? 0.04 : 0.024)));
/** Small print grows more slowly than the page. */
const print = (p: SpreadPage) => (p.tall ? Math.max(12, 9.4 + 0.0085 * Math.sqrt(p.w * p.h)) : Math.max(9.4, 5 + 0.0122 * Math.sqrt(p.w * p.h)));

/**
 * Sets one spread for the walls it stands between. With `walls` still in the hands of the designer (`hug`), the wall
 * above the headline is put where headline and paragraph want it, and returned with the others.
 */
export function setSpread(p: SpreadPage, form: SpreadForm, walls: SpreadWalls, copy: SpreadCopy, fonts: { head: string; body: string }, free: boolean): { setting: SpreadSetting; walls: SpreadWalls } {
  const v = walls.slice(), pad = spreadPad(p), [a, , , , , f] = v;
  const left = p.tall ? 0 : a, wide = p.w - left - pad * 2;
  const step = p.w / 12;
  let body = print(p);
  const apart = form.text === 'note';
  if (apart) {
    const head = spreadHead(copy.head, fonts.head, wide, free ? p.h * form.high : p.h - v[4] - pad * 2);
    if (free && form.hug && copy.head) v[4] = p.h - head.height - pad * 2;
    const top = p.tall ? a : 0, room = v[4] - top - pad * 2, column = (f < p.w - 1 ? f : p.w) - left - pad * 2;
    // First the measure of the design, then smaller print, then a wider column.
    let measure = Math.min(column, Math.max(form.measure * step - (p.tall ? pad : 0), body * 11));
    let block = spreadBody(copy.text, fonts.body, body, measure, free);
    for (let k = 0; k < 8 && block.height > room; k++) {
      if (body > print(p) * 0.86) body *= 0.95;
      else measure = Math.min(column, measure * 1.25);
      block = spreadBody(copy.text, fonts.body, body, measure, free);
    }
    const lines = block.lines.map((l) => ({ ...l, x: l.x + pad, y: l.y + pad })).filter((l) => l.y < v[4] - top - pad * 0.4);
    const down = p.h - v[4] - pad - head.height;
    return { walls: v, setting: { size: head.size, letters: head.letters.map((g) => ({ ch: g.ch, x: g.x + pad, y: g.y + down })), body, lines, apart } };
  }
  const beside = form.text === 'beside';
  const aside = beside ? Math.min(wide * 0.5, form.measure * step) : 0;
  let block = spreadBody(copy.text, fonts.body, body, beside ? aside : wide, free);
  const gap = body * 1.25;
  if (free) {
    // The cell is as high as its copy needs, within reason.
    const head = beside ? 0 : spreadHead(copy.head, fonts.head, wide, p.h * form.high).height + gap;
    v[4] = Math.max(Math.min(v[4], p.h - block.height - head - pad * 2), (p.tall ? a : 0) + p.h * 0.12);
  }
  const room = p.h - v[4] - pad * 2;
  const least = beside ? 0 : Math.min(room * 0.24, p.h * 0.07) + gap;
  for (let k = 0; k < 5 && block.height > room - least; k++) { body *= 0.95; block = spreadBody(copy.text, fonts.body, body, beside ? aside : wide, free); }
  const head = spreadHead(copy.head, fonts.head, beside ? wide - aside - pad * 2 : wide, beside ? room : Math.min(p.h * form.high, room - block.height - gap));
  const x = pad + (beside ? wide - aside : 0);
  // Under a headline the paragraph stands on the foot of the page; beside it, both hang from the same line.
  const y = pad + (beside ? 0 : Math.max(head.height + gap, room - block.height));
  return {
    walls: v,
    setting: { size: head.size, letters: head.letters.map((g) => ({ ch: g.ch, x: g.x + pad, y: g.y + pad })), body, lines: block.lines.map((l) => ({ s: l.s, x: l.x + x, y: l.y + y })).filter((l) => l.y < p.h - v[4]), apart },
  };
}

/** The figure in the red block is the one thing that grows and shrinks with its cell. Widths are kept per em. */
export function spreadFigure(text: string, font: string) {
  const m = measurer(font, 200).measureText(text);
  return { left: m.actualBoundingBoxLeft / 200, width: Math.max(0.05, (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / 200), up: Math.max(0.05, m.actualBoundingBoxAscent / 200), down: Math.max(0, m.actualBoundingBoxDescent / 200) };
}
