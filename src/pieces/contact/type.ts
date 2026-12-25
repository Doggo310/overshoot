import { clamp, fitText, fontAt, layoutText, type TextBlock } from '../../core';
import { CONTACT_FRAMES, CONTACT_HIGH, CONTACT_STEP, CONTACT_STRIPS, CONTACT_WIDE, contactKept, type ContactItem } from './film';

export const CONTACT_MONO = '500 "OS Mono", ui-monospace, "SF Mono", Menlo, Consolas, monospace';
type Rect = [x: number, y: number, w: number, h: number];

/** The same face, another weight. */
export const contactWeight = (font: string, weight: number) => `${weight} ${font.replace(/^((?:normal|italic|oblique|bold|[1-9]\d\d)\s+)*/, '')}`;

function draw(ctx: CanvasRenderingContext2D, b: TextBlock, font: string, x: number, y: number) {
  ctx.font = fontAt(font, b.size);
  for (const g of b.glyphs) ctx.fillText(g.ch, x + g.x, y + g.y);
}
/** A paragraph whose lines are about equally long, so no word is left alone at the end. */
function even(source: string, font: string, size: number, width: number, leading: number, tracking = 0): TextBlock {
  const at = (w: number) => layoutText(source, { font, size, width: w, leading, tracking });
  const full = at(width);
  if (full.lines.length < 2) return full;
  let [lo, hi] = [width * 0.55, width];
  for (let i = 0; i < 7; i++) { const mid = (lo + hi) / 2; if (at(mid).lines.length === full.lines.length) hi = mid; else lo = mid; }
  return at(hi);
}
const capOf = (ctx: CanvasRenderingContext2D, font: string, size: number) => { ctx.font = fontAt(font, size); return ctx.measureText('H').actualBoundingBoxAscent; };
/** Small print, in CSS px: grows slowly with the stage and never gets too small to read. */
export const contactSmall = (w: number, h: number) => clamp(Math.sqrt(w * h) * 0.0155, w < 480 ? 14 : 13, 20);

export interface ContactSheetPlan {
  /** Px per mm when the whole sheet is seen, and the point of the sheet in the middle of the stage. */
  scale: number;
  x: number;
  y: number;
  /** Where the words are, on the stage. */
  title: Rect;
  index: Rect;
  stacked: boolean;
}
/** The whole sheet on this stage: beside its title when there is width, below it when there is height. */
export function contactOverview(w: number, h: number): ContactSheetPlan {
  const m = Math.round(clamp(Math.min(w, h) * 0.036, 14, 40));
  const stacked = w / h < 1.15;
  if (stacked) {
    const scale = (w - 2 * m) / (CONTACT_WIDE + 2);
    const high = CONTACT_HIGH * scale;
    // A tall stage shows all six strips; on a square one the last ones run off the page.
    const top = Math.max(Math.min(h * 0.26, w * 0.24), h - m - high);
    return { scale, x: CONTACT_WIDE / 2, y: (h / 2 - top) / scale, stacked, title: [m, m, w - 2 * m, top - 2 * m], index: [m, m, w - 2 * m, top - 2 * m] };
  }
  const wide = w * 0.52, scale = Math.max(wide / CONTACT_WIDE, Math.min((h - 2 * m) / CONTACT_HIGH, (w * 0.56) / CONTACT_WIDE));
  const left = w - m - CONTACT_WIDE * scale - scale;
  return { scale, x: (w / 2 - left) / scale, y: CONTACT_HIGH / 2, stacked, title: [m, m, left - 2.2 * m, h * 0.62], index: [m, h - m, left - 2.2 * m, h * 0.24] };
}

/** Title and index as they lie beside the sheet, in white on nothing. */
export function contactTitle(c: HTMLCanvasElement, w: number, h: number, dpr: number, p: ContactSheetPlan, title: string, items: readonly ContactItem[], font: string) {
  c.width = Math.max(1, Math.round(w * dpr));
  c.height = Math.max(1, Math.round(h * dpr));
  const ctx = c.getContext('2d')!;
  ctx.scale(c.width / w, c.height / h);
  ctx.fillStyle = '#fff';
  const small = contactSmall(w, h) * (p.stacked ? 0.92 : 1), lead = 1.5;
  const names = items.filter((i) => i.name);
  const [x, y, bw, bh] = p.title;
  // Without height for it under the title, the index stands to the right of it.
  const below = !p.stacked || bh > 150;
  const indexH = below && names.length ? names.length * small * lead : 0;
  const words = title.trim(), aside = below || !names.length ? 0 : bw * 0.36;
  if (words) {
    const spec = { font, tracking: -0.035, leading: 1 };
    const box = { width: bw - aside, height: p.stacked ? bh - indexH - (indexH ? small * 1.4 : 0) : bh, max: p.stacked ? bw * 0.19 : Math.min(h * 0.19, w * 0.105) };
    const b = fitText(words, spec, box);
    ctx.font = fontAt(font, b.size);
    // Cap height, not line box, meets the margin; round letters hang out a little.
    draw(ctx, b, font, x - b.size * 0.055, y - b.ascent + capOf(ctx, font, b.size));
  }
  if (!names.length) return;
  const ix = p.index[0] + (aside ? bw - aside * 0.86 : 0), iw = aside ? aside * 0.86 : p.index[2];
  const base = aside ? y + small * 0.72 + (names.length - 1) * small * lead : p.stacked ? y + bh - small * 0.1 : p.index[1];
  const plain = contactWeight(font, 400);
  names.forEach((item, i) => {
    const line = base - (names.length - 1 - i) * small * lead, gap = small * 2.6;
    ctx.font = fontAt(CONTACT_MONO, small * 0.94);
    const no = String(contactKept[i] + 1);
    ctx.fillText(no, ix + ctx.measureText('00').width - ctx.measureText(no).width, line);
    let size = small;
    const wide = layoutText(item.name, { font: plain, size });
    if (wide.width > iw - gap) size *= (iw - gap) / wide.width;
    const b = layoutText(item.name, { font: plain, size });
    draw(ctx, b, plain, ix + gap, line - b.ascent);
  });
}

export interface ContactPage {
  /** What the picture keeps once the words have come out from under it. */
  picture: Rect;
  /** What it leaves. */
  words: Rect;
  /** Middle of the frame number and half the size of the ring round it. */
  ring: [x: number, y: number, w: number, h: number];
}
/** One opened frame with its words beside or below it. Draws them when given a canvas. */
export function contactPage(w: number, h: number, item: ContactItem, number: number, font: string, c?: HTMLCanvasElement, dpr = 1): ContactPage {
  const m = Math.round(clamp(Math.min(w, h) * 0.036, 16, 40));
  const stacked = w / h < 1.15;
  const small = contactSmall(w, h);
  const plain = contactWeight(font, 400);
  const ctx = (c ?? document.createElement('canvas')).getContext('2d')!;
  const left = stacked ? 0 : Math.round(clamp(w * 0.36, Math.min(w * 0.42, 260), 620));
  const col = stacked ? Math.round(clamp(w * 0.17, 58, 130)) : 0;
  const room = stacked ? w - 2 * m - col : left - 2 * m;
  const big = stacked ? clamp(w * 0.078, 24, 60) : clamp(left * 0.155, 26, 84);
  const fit = item.name ? fitText(item.name, { font, tracking: -0.03, leading: 1.02 }, { width: room, height: big * 3.2, max: big }) : null;
  const head = fit && even(item.name, font, fit.size, room, 1.02, -0.03);
  const text = item.text ? even(item.text, plain, small, Math.min(room, small * 30), 1.42) : null;
  const headH = head ? (head.lines.length - 1) * head.size * 1.02 + capOf(ctx, font, head.size) : 0;
  const textH = text ? (text.lines.length - 1) * small * 1.42 + capOf(ctx, plain, small) : 0;
  const gap = head && text ? small * 1.75 : 0;
  const num = Math.round(clamp(small * (stacked ? 1.3 : 1.55), 17, 30));
  ctx.font = fontAt(CONTACT_MONO, num);
  const label = String(number), nw = ctx.measureText(label).width, nh = ctx.measureText('0').actualBoundingBoxAscent;
  let picture: Rect, words: Rect, y: number;
  if (stacked) {
    const low = Math.max(headH + gap + textH, nh * 2.4) + m * 2.3;
    const cut = Math.round(clamp(h - low, h * 0.42, h * 0.8));
    picture = [0, 0, w, cut];
    words = [0, cut, w, h - cut];
    y = cut + m * 1.15;
  } else {
    picture = [left, 0, w - left, h];
    words = [0, 0, left, h];
    y = h - m - headH - gap - textH - small * 0.25;
  }
  const rw = nw / 2 + num * 0.62, rh = nh / 2 + num * 0.52;
  const nx = m + rw - num * 0.12, ny = (stacked ? y + Math.max(headH && head ? capOf(ctx, font, head.size) / 2 : nh / 2, rh * 0.8) : m + rh);
  if (c) {
    c.width = Math.max(1, Math.round(w * dpr));
    c.height = Math.max(1, Math.round(h * dpr));
    ctx.scale(c.width / w, c.height / h);
    ctx.fillStyle = '#fff';
    ctx.font = fontAt(CONTACT_MONO, num);
    ctx.fillText(label, nx - nw / 2, ny + nh / 2);
    const x = m + col;
    if (head) draw(ctx, head, font, x - head.size * 0.05, y - head.ascent + capOf(ctx, font, head.size));
    if (text) draw(ctx, text, plain, x, y + headH + gap - text.ascent + capOf(ctx, plain, small));
  }
  return { picture, words, ring: [nx, ny, rw, rh] };
}

/** Everything printed along the rims of the film: 3 cells across, one for each rim of each frame. */
export const CONTACT_CELLS = [3, (CONTACT_STRIPS * CONTACT_FRAMES * 2) / 3] as const;
export const CONTACT_RIM = 2.05;
export function contactEdge(c: HTMLCanvasElement, density: number, code: string) {
  const cw = CONTACT_STEP * density, ch = CONTACT_RIM * density;
  c.width = Math.round(cw * CONTACT_CELLS[0]);
  c.height = Math.round(ch * CONTACT_CELLS[1]);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#fff';
  const size = 1.72 * density, base = ch * 0.5 + size * 0.36;
  ctx.font = fontAt(CONTACT_MONO, size);
  for (let i = 0; i < CONTACT_STRIPS * CONTACT_FRAMES; i++) {
    for (let rim = 0; rim < 2; rim++) {
      const k = i * 2 + rim, x = (k % CONTACT_CELLS[0]) * cw, y = Math.floor(k / CONTACT_CELLS[0]) * ch;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, cw, ch);
      ctx.clip();
      const put = (s: string, mm: number, align: CanvasTextAlign = 'left') => { ctx.textAlign = align; ctx.fillText(s, x + mm * density, y + base); };
      const arrow = (mm: number) => { const [ax, ay, r] = [x + mm * density, y + ch / 2, 0.62 * density]; ctx.beginPath(); ctx.moveTo(ax, ay - r); ctx.lineTo(ax + r * 1.5, ay); ctx.lineTo(ax, ay + r); ctx.fill(); };
      const n = i + 1;
      if (rim) {
        // Number under the frame, the half step between two, and its bars for the machine.
        arrow(16.4); put(String(n), 18.1); arrow(35.2 - 1.9); put(`${n}A`, 35);
        for (let b = 0; b < 13; b++) if (b === 0 || b === 12 || ((n * 37 + 211) >> (b % 9)) & 1) ctx.fillRect(x + (23 + b * 0.42) * density, y + ch * 0.12, 0.42 * density, ch * 0.76);
      } else if (i % 2 === 0) put(code, 2);
      else put(`${String.fromCharCode(65 + (i % 7))}${(i * 7) % 10}${(i * 3) % 10}`, 2);
      ctx.restore();
    }
  }
}
