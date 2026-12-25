import { clamp, fontAt, layoutText, measurer, type TextBlock } from '../../core';

/** Where things stand, in CSS pixels. */
export interface ShredPlan {
  /** Sheet. */
  wide: number; high: number;
  /** Middle of the slit when nothing moves, and how far down it goes when the camera follows the strips. */
  x: number; slit: number; low: number;
  /** Half the height of the bar, and the height of the line along the bottom (in a product only). */
  bar: number; tray: number;
  /** The two words, set in the same corner of the sheet at sizes that look alike. */
  word: ShredWord; after: ShredWord;
}
export interface ShredWord { block: TextBlock; x: number; y: number; size: number }

/** What the letters really cover, per block. */
function ink(block: TextBlock, face: string) {
  const pen = measurer(face, block.size);
  let left = Infinity, right = -Infinity, top = Infinity, foot = -Infinity;
  for (const g of block.glyphs) {
    const m = pen.measureText(g.ch);
    left = Math.min(left, g.x - m.actualBoundingBoxLeft);
    right = Math.max(right, g.x + m.actualBoundingBoxRight);
    top = Math.min(top, g.y - m.actualBoundingBoxAscent);
    foot = Math.max(foot, g.y + m.actualBoundingBoxDescent);
  }
  return block.glyphs.length ? { left, right, top, foot } : { left: 0, right: 0, top: 0, foot: 0 };
}

/** The largest setting that fits a box, wrapping where it helps. */
function set(words: string, face: string, w: number, h: number, wrap: boolean, most = Infinity) {
  let lo = 3, hi = Math.min(most, Math.max(w, h) * 1.6);
  const make = (size: number) => {
    const block = layoutText(words, { font: face, size, tracking: -0.005, leading: 0.98, width: wrap ? w * 1.02 : undefined });
    return { block, size, ink: ink(block, face) };
  };
  const fits = (m: ReturnType<typeof make>) => m.ink.right - m.ink.left <= w && m.ink.foot - m.ink.top <= h;
  if (hi > lo && fits(make(hi))) return make(hi);
  for (let i = 0; i < 13; i++) { const mid = (lo + hi) / 2; if (fits(make(mid))) lo = mid; else hi = mid; }
  return make(lo);
}

export function shredPlan(width: number, height: number, live: boolean, o: { text: string; done: string; font: string }): ShredPlan {
  const text = o.text.trim(), done = o.done.trim();
  const tall = height > width * 1.15;
  let wide: number, high: number, slit: number, low: number, bar: number, side: number, foot: number;
  let tray = 0;
  if (live) {
    // The box is the sheet, the slit under it, and a strip of room for what comes out.
    const rim = Math.max(5, Math.min(8, height * 0.06));
    bar = clamp(height * 0.026, 1.75, 4);
    tray = Math.max(1.5, bar * 0.8);
    wide = width - rim * 2;
    slit = Math.round(height * 0.7);
    high = slit - rim;
    low = slit;
    side = high * 0.2;
    foot = high * 0.17;
  } else {
    wide = width * (tall ? 0.88 : 0.92);
    const one = set(text || 'I', o.font, wide * 0.93, height, false);
    const cap = one.ink.foot - one.ink.top;
    high = tall ? height * 0.54 : clamp(cap * 1.2, height * 0.42, height * 0.77);
    side = Math.min(wide * 0.035, high * 0.12);
    foot = side;
    slit = (height - high) * (tall ? 0.24 : 0.34) + high;
    low = Math.max(slit - high * 0.5, Math.min(slit, height * 0.4));
    bar = Math.max(2, high * 0.013);
  }
  const roomW = wide - side * 2, roomH = Math.max(6, high - foot * 2);
  const place = (m: ReturnType<typeof set>): ShredWord => ({
    block: m.block, size: m.size, x: side - m.ink.left,
    y: live ? (high - (m.ink.foot - m.ink.top)) / 2 - m.ink.top : high - foot - m.ink.foot,
  });
  const word = set(text, o.font, roomW, roomH, true);
  const after = set(done, o.font, roomW, roomH, true, text ? word.size : undefined);
  return { wide, high, x: width / 2, slit, low, bar, tray, word: place(word), after: place(after) };
}

/** Print a word on a clear canvas the size of the sheet. */
export function shredPrint(c: HTMLCanvasElement, plan: ShredPlan, w: ShredWord, face: string, colour: string, scale: number) {
  c.width = Math.max(2, Math.round(plan.wide * scale));
  c.height = Math.max(2, Math.round(plan.high * scale));
  const pen = c.getContext('2d')!;
  pen.setTransform(c.width / plan.wide, 0, 0, c.height / plan.high, 0, 0);
  pen.font = fontAt(face, w.size);
  pen.fillStyle = colour;
  for (const g of w.block.glyphs) pen.fillText(g.ch, w.x + g.x, w.y + g.y);
}
