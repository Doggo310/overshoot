import { clamp, fontAt, layoutText, measurer, type TextBlock } from '../../core';

/** Where things stand, in CSS pixels. */
export interface ShredPlan {
  /** Sheet. */
  wide: number; high: number;
  /** Middle of the sheet, and the middle of the bar when nothing moves. */
  x: number; base: number;
  /** How much of what is fed the bar climbs to meet: 1 = the sheet stands still and the bar runs up it, 0 = the sheet comes all the way down. */
  climb: number;
  /** How far the camera may look down after the strips. */
  look: number;
  /** Half the height of the bar, and the height of the lip that stays at its foot (in a product only). */
  bar: number; lip: number;
  /** Free room at the sides of the sheet. */
  rim: number;
  /** What is printed on the sheet, the arrow beside the last of it, and what stands on the wall behind. */
  print: ShredWord[]; arrow: ShredArrow | null;
  after: ShredWord[];
}
export interface ShredWord { block: TextBlock; x: number; y: number }
/** A solid triangle that points into the slit: left edge, top, width, height. */
export interface ShredArrow { x: number; y: number; w: number; h: number }

/** What the letters really cover, per block. */
function shredInk(block: TextBlock, face: string) {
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

type ShredSet = { block: TextBlock; size: number; ink: ReturnType<typeof shredInk>; w: number; h: number };
/** The largest setting that fits a box, wrapping where it helps. */
function shredSet(words: string, face: string, w: number, h: number, wrap: boolean, most = Infinity): ShredSet {
  let lo = 3, hi = Math.min(most, Math.max(w, h) * 1.6);
  const make = (size: number) => {
    const block = layoutText(words, { font: face, size, tracking: -0.005, leading: 0.98, width: wrap ? w * 1.02 : undefined });
    const covers = shredInk(block, face);
    return { block, size, ink: covers, w: covers.right - covers.left, h: covers.foot - covers.top };
  };
  const fits = (m: ReturnType<typeof make>) => m.w <= w && m.h <= h;
  if (hi > lo && fits(make(hi))) return make(hi);
  for (let i = 0; i < 13; i++) { const mid = (lo + hi) / 2; if (fits(make(mid))) lo = mid; else hi = mid; }
  return make(lo);
}

/** Put the ink of a setting at a point. */
const shredAt = (m: ShredSet, x: number, y: number): ShredWord => ({ block: m.block, x: x - m.ink.left, y: y - m.ink.top });

/** Words in `n` rows, about equally long. */
function shredRows(words: string, n: number): string[] {
  const all = words.split(/\s+/), per = words.length / n, rows: string[] = [''];
  all.forEach((word, i) => {
    const row = rows[rows.length - 1];
    const must = all.length - i <= n - rows.length;
    if (row && rows.length < n && (must || row.length + word.length / 2 > per)) rows.push(word);
    else rows[rows.length - 1] = row ? `${row} ${word}` : word;
  });
  return rows;
}

export function shredPlan(width: number, height: number, live: boolean, o: { text: string; item: string; cue: string; done: string; font: string }): ShredPlan {
  const [text, item, cue, done] = [o.text, o.item, o.cue, o.done].map((v) => v.trim());
  const face = o.font, tall = height > width * 0.7;
  const bar = live ? clamp(height * 0.024, 1.75, 4) : Math.max(2.5, Math.min(width, height) * 0.0095);
  const rim = live ? clamp(height * 0.065, 7, 12) : width * (tall ? 0.04 : 0.035);
  const wide = width - rim * 2;
  // A button fills its box. A film leaves the wall some air.
  const most = live ? height - rim - bar : height * (tall ? 0.86 : 0.8);
  const side = live ? Math.min(most * 0.19, wide * 0.05) : Math.min(wide * 0.034, most * 0.09);
  const room = wide - side * 2, gap = side * (live ? 0.8 : 0.72);
  const print: ShredWord[] = [];
  let arrow: ShredArrow | null = null;
  let high = most, size = 0;

  /** The call to action, `h` high; the arrow follows it, or stands at the far end of the row. */
  const call = (h: number, w: number) => {
    const m = shredSet(cue, face, w - h * 1.5, h, false);
    return { m, w: m.w + h * 1.45 };
  };
  const put = (c: ReturnType<typeof call>, x: number, foot: number, end = x + c.w) => {
    const tip = c.m.h * 0.86;
    print.push(shredAt(c.m, x, foot - c.m.h));
    arrow = { x: end - tip * 1.12, y: foot - (c.m.h + tip) / 2, w: tip * 1.12, h: tip };
  };

  const full = shredSet(text, face, room, most - side * 2, true);
  size = full.size;
  /* 1. A tall sheet: every row as wide as the sheet, like a poster. */
  const small = clamp(room * 0.052, 11, 40);
  let rows: ShredSet[] = [];
  let used = 0;
  for (let n = 1; item && n <= Math.min(3, item.split(/\s+/).length); n++) {
    const made = shredRows(item, n).map((row) => shredSet(row, face, room, full.h * 1.25, false));
    const sum = side * 2 + full.h + made.reduce((v, m) => v + m.h + gap, 0) + (cue ? small + gap * 1.2 : 0);
    if (sum <= most) { rows = made; used = sum; }
  }
  /* 2. The word as wide as the sheet, what it is about and what to do in one row below. */
  const foot = clamp(full.h * 0.17, 11, most * 0.13);
  const two = side * 2 + full.h + (item || cue ? foot + gap * 1.15 : 0);

  let y = side;
  if (rows.length) {
    high = live ? most : used;
    y += (high - used) / 2;
    for (const m of [full, ...rows]) { print.push(shredAt(m, side, y)); y += m.h + gap; }
    if (cue) put(call(small, room), side, high - side - (high - used) / 2, side + room);
  } else if (two <= most && full.w > room * 0.8) {
    high = live ? most : two;
    y += (high - two) / 2;
    print.push(shredAt(full, side, y));
    const end = y + full.h + gap * 1.15 + foot;
    const c = cue ? call(foot, room * 0.4) : null;
    if (item) { const m = shredSet(item, face, room - (c ? c.w + gap * 2 : 0), foot, false); print.push(shredAt(m, side, end - m.h)); }
    if (c) put(c, side + room - c.w, end);
  } else {
    /* 3. A long sheet: the word at the left, the rest in a column at the right end. */
    const word = shredSet(text, face, room * (item || cue ? 0.74 : 1), most - side * 2, true);
    size = word.size;
    high = live ? most : word.h + side * 2;
    y = (high - word.h) / 2;
    print.push(shredAt(word, side, y));
    // The column keeps its size when the word is short, and never gets louder than half of it.
    const tallest = Math.max(word.h, high * 0.5), top = (high - tallest) / 2;
    const col = room - word.w - side * (live ? 0.9 : 1.1);
    const h = clamp(tallest * 0.23, 10, 60);
    const c = cue ? call(h, col) : null;
    const m = item ? shredSet(item, face, col, tallest - (c ? h * 1.7 : 0), col < tallest * 1.2, word.size * 0.4) : null;
    const left = side + room - Math.max(m ? m.w : 0, c ? c.w : 0);
    if (m) print.push(shredAt(m, left, top));
    if (c) put(c, left, top + tallest);
  }

  // Same place and same size as the word it takes the place of; a poster is filled again.
  const end = shredSet(done, face, room, high - side * 2, true, rows.length || !text ? undefined : size);
  const under = live ? (high - end.h) / 2 : high - side - end.h;
  const above = live ? rim : (height - high) * (height > width ? 0.36 : tall ? 0.42 : 0.5);
  const below = height - above - high;
  return {
    wide, high, x: width / 2, base: live ? height - bar : above + high, climb: live ? 1 : tall ? clamp(1 - below / high, 0.5, 0.7) : 0.56,
    look: live ? 0 : above * 0.55, bar, lip: live ? bar : 0, rim, print, arrow, after: [shredAt(end, side, under)],
  };
}

/** Print words on a clear canvas the size of the sheet. */
export function shredPrint(c: HTMLCanvasElement, plan: ShredPlan, words: ShredWord[], arrow: ShredArrow | null, face: string, colour: string, scale: number) {
  c.width = Math.max(2, Math.round(plan.wide * scale));
  c.height = Math.max(2, Math.round(plan.high * scale));
  const pen = c.getContext('2d')!;
  pen.setTransform(c.width / plan.wide, 0, 0, c.height / plan.high, 0, 0);
  pen.fillStyle = colour;
  for (const w of words) {
    pen.font = fontAt(face, w.block.size);
    for (const g of w.block.glyphs) pen.fillText(g.ch, w.x + g.x, w.y + g.y);
  }
  if (!arrow) return;
  pen.beginPath();
  pen.moveTo(arrow.x, arrow.y);
  pen.lineTo(arrow.x + arrow.w, arrow.y);
  pen.lineTo(arrow.x + arrow.w / 2, arrow.y + arrow.h);
  pen.fill();
}
