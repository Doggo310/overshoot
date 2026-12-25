import { clamp, graphemes, layoutText, measurer, type TextBlock } from '../../core';
import { mastRow, type MastRow } from './letters';

/** One line of the contents: on the cover a row of a table, afterwards a word in the navigation. */
export interface MastItem {
  name: string;
  page: string;
  /** Widths on the cover, and in the navigation. */
  nameW: number;
  pageW: number;
  smallNameW: number;
  smallW: number;
  /** Left end in the navigation; NaN when there is no room for it. */
  x: number;
}
export interface MastPage {
  W: number;
  H: number;
  m: number;
  tall: boolean;
  /** Small print, contents, running text. */
  small: number;
  list: number;
  /** The title, row by row: height of one row as the running head, and where each row stands there. */
  rows: MastRow[];
  headH: number;
  headX: number[];
  headW: number;
  headTop: number;
  /** Height of the strip, and of the line under it, on the cover and later. */
  strip: number;
  rule: number;
  hair: number;
  /** The line on the cover. */
  line: number;
  rowGap: number;
  meta: { text: string; x: number }[];
  metaH: number;
  /** The contents: column, first baseline below the picture's top, distance between rows. */
  listX: number;
  rowH: number;
  /** From a row's baseline down to its hairline. */
  ruleY: number;
  items: MastItem[];
  navY: number;
  navGap: number;
  /** Right edge of the picture on the cover. */
  cropR: number;
  /** Where the picture ends once the text has come. */
  band: number;
  text: number;
  leading: number;
  /** Baseline of the headline below the edge of the text, its size, and the words. */
  headline: { text: string; size: number; x: number; y: number };
  /** Set lines, in the order they are read. */
  lines: { text: string; x: number; y: number; row: number; order: number }[];
  /** Which item is the one where the reader is. */
  here: number;
}

const mastSplit = (s: string) => s.split(/\s*[|｜]\s*/).map((v) => v.trim());

/** The strings of a set block. Opening quotes hang in the margin. */
function mastLines(b: TextBlock, px: number, wide: (s: string) => number) {
  return b.lines.map((l) => {
    let text = '', end = 0;
    for (let i = l.from; i < l.to; i++) {
      const g = b.glyphs[i];
      if (i > l.from && g.x - end > px * 0.08) text += ' ';
      text += g.ch;
      end = g.x + g.w;
    }
    const hang = /^[“‘"'«„]/.exec(text);
    return { text, dx: hang ? -wide(hang[0]) : 0, w: l.w };
  });
}

/** Set a paragraph as evenly as its measure allows: a few narrower measures are tried, and no word stays alone. */
function mastSet(text: string, font: string, px: number, width: number) {
  const wide = (s: string) => measurer(font, px).measureText(s).width;
  let best: { cost: number; lines: ReturnType<typeof mastLines> } | null = null;
  for (let k = 0; k < 9; k++) {
    const w = width * (1 - k * 0.012), b = layoutText(text, { font, size: px, width: w });
    let cost = k * 0.02;
    const lines = mastLines(b, px, wide);
    lines.forEach((l, i) => {
      const last = i === lines.length - 1, free = 1 - l.w / w;
      cost += last ? (l.w < w * 0.33 ? 1.4 : 0) : free * free * 3 + (/(^|\s)([A-Za-z]|[\d.,]+)$/.test(l.text) ? 0.12 : 0);
    });
    if (!best || cost < best.cost) best = { cost, lines };
  }
  return best!.lines;
}

export function mastPlan(o: { text: string; meta: string; items: string; body: string; font: string; small: string; here: number }, W: number, H: number): MastPage {
  const tall = W < H * 0.95;
  const m = Math.round(clamp(tall ? W * 0.041 : W * 0.0167, 10, 28));
  const small = tall ? clamp(W * 0.0325, 11, 17) : clamp(Math.min(W * 0.0115, H * 0.023), 9.5, 17);
  const usable = W - m * 2;

  /* ---- title and strip ---- */
  const rows = o.text.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 3).map((s) => mastRow(s, o.font)).filter((r): r is MastRow => !!r);
  const strip = Math.round(small * (tall ? 5.7 : 3.55));
  let headH = small * (tall ? 1.35 : 1.18);
  const word = headH * 0.36;
  const natural = (h: number) => rows.map((r) => (r.w / r.h) * h);
  let ws = natural(headH);
  const total = () => ws.reduce((a, b) => a + b, 0) + word * (rows.length - 1);
  const most = usable * (tall ? 1 : 0.42);
  if (total() > most) { headH *= most / total(); ws = natural(headH); }
  const headX = ws.map((_, i) => m + ws.slice(0, i).reduce((a, b) => a + b + word, 0));
  const headTop = tall ? strip * 0.27 : (strip - headH) / 2;

  const metaH = Math.round(small * 3);
  const titleH = H * (tall ? 0.5 : W / H > 2 ? 0.52 : 0.55);
  const line = Math.round(m + titleH);

  // The table of contents fills what is left beside the picture, as far as its words allow.
  const entries = o.items.split('\n').map(mastSplit).filter((p) => p[0]).slice(0, 8);
  const depth = H - line - small * 0.4 - metaH - m;

  /* ---- meta, on the columns of the page ---- */
  const parts = mastSplit(o.meta).filter(Boolean).slice(0, 5);
  const pen = measurer(o.small, small), width = (s: string) => pen.measureText(s).width;
  const col = (k: number, of: number) => m + ((usable + m) * k) / of;
  const listX = Math.round(tall ? col(6, 12) : col(8, 12));
  let meta: MastPage['meta'] = [];
  for (let n = parts.length; n > 0; n--) {
    // The last one stands over the contents, the others share the picture's width.
    const xs = parts.slice(0, n).map((_, i) => (i === n - 1 && n > 1 ? listX : m + ((listX - m) * i) / Math.max(1, n - 1)));
    meta = parts.slice(0, n).map((text, i) => ({ text, x: xs[i] }));
    if (meta.every((q, i) => q.x + width(q.text) + small * 0.8 <= (i + 1 < n ? xs[i + 1] : W - m + small * 0.8))) break;
  }

  /* ---- contents ---- */
  const wideAt = (s: string, px: number) => measurer(o.small, px).measureText(s).width;
  const longest = Math.max(1, ...entries.map(([a, b = '']) => wideAt(a, 100) + (b ? 60 + wideAt(b, 100) : 0))) / 100;
  const list = Math.min(small * (tall ? 2.1 : 2.3), (W - m - listX) / longest, Math.max(small * 0.95, depth / Math.max(1, entries.length) / 1.5));
  const rowH = Math.min(list * (tall ? 2.05 : 1.62), depth / Math.max(1, entries.length));
  const items: MastItem[] = entries.map(([name, page = '']) => ({
    name, page, nameW: wideAt(name, list), pageW: page ? wideAt(page, list) : 0, smallNameW: wideAt(name, small), smallW: 0, x: NaN,
  }));
  const figure = small * 0.42;
  for (const it of items) it.smallW = it.smallNameW + (it.page ? figure + wideAt(it.page, small) : 0);
  const least = small * (tall ? 0.95 : 1.5), room = tall ? usable : usable - total() - small * 3;
  // Everything that fits, and in any case the one where the reader is.
  const here = clamp(Math.round(o.here) - 1, 0, items.length - 1);
  const sum = (k: MastItem[]) => k.reduce((a, b) => a + b.smallW, 0) + least * (k.length - 1);
  let kept = items.slice();
  while (kept.length > 1 && sum(kept) > room) {
    const drop = kept[kept.length - 1] === items[here] ? 0 : kept.length - 1;
    kept = kept.filter((_, i) => i !== drop);
  }
  const spare = room - sum(kept) + least * (kept.length - 1);
  const navGap = kept.length > 1 ? Math.min(spare / (kept.length - 1), tall ? least * 4 : small * 2.3) : least;
  let x = W - m;
  for (let i = kept.length - 1; i >= 0; i--) { kept[i].x = x - kept[i].smallW; x = kept[i].x - navGap; }

  /* ---- the text ---- */
  const lead = items[here]?.name ?? '';
  const below = H - strip, gapX = small * 2.2;
  const cols = tall && W < 620 ? 1 : 2;
  const from = tall ? m : Math.round(col(4, 12));
  const colX = cols === 1 ? [from] : [from, tall ? from + (usable + gapX) / 2 : listX];
  const colW = cols === 1 ? W - m - from : Math.min(colX[1] - gapX - from, W - m - colX[1]);
  const paras = o.body.split('\n').map((v) => v.trim()).filter(Boolean);
  const ideal = clamp(tall ? W * 0.048 : Math.min(W * 0.0225, H * 0.05), 11, 34), floor = Math.min(ideal, tall || Math.min(W, H) > 700 ? 12.5 : 9.5);
  let text = ideal, band = 0, rowsOf: ReturnType<typeof mastSet> = [], deep = 0, first = 0, gaps: number[] = [];
  let size = 0, headY = 0, textY = 0;
  for (let k = 0; k <= 22; k++) {
    text = Math.max(floor, ideal * (1 - k * 0.03));
    band = strip + below * (tall ? 0.4 : 0.36) * (1 - Math.max(0, k - 14) * 0.09);
    size = clamp(tall ? H * 0.085 : H * 0.23, 20, 220);
    const headRoom = tall ? usable : from - m - small * 2;
    const has = lead ? measurer(o.font, 100).measureText(lead).width / 100 : 1;
    size = Math.min(size, headRoom / Math.max(0.1, has));
    headY = tall ? size * 0.72 + text * 1.7 : size * 0.72 + text * 1.75;
    textY = tall && lead ? headY + text * 2.3 : text * 1.75 + text * 0.72;
    const set = paras.map((v) => mastSet(v, o.small, text, colW));
    rowsOf = set.flat();
    first = Math.ceil(rowsOf.length / cols);
    if (cols > 1) {
      // The second column starts with a paragraph if one begins near the middle, and never with the last line of one.
      const ends = set.map((_, i) => set.slice(0, i + 1).flat().length), near = ends.slice(0, -1).sort((a, b) => Math.abs(a - first) - Math.abs(b - first))[0];
      if (near !== undefined && Math.abs(near - rowsOf.length / 2) <= rowsOf.length * 0.16) first = near;
      else if (ends.includes(first + 1)) first++;
    }
    // Half a line of air between paragraphs that share a column.
    const starts = new Set(set.map((_, i) => set.slice(0, i).flat().length));
    let air = 0;
    gaps = rowsOf.map((_, i) => { if (i === first && cols > 1) air = 0; else if (i && starts.has(i)) air += 0.5; return air; });
    deep = Math.ceil(Math.max(...rowsOf.map((_, i) => (cols > 1 && i >= first ? i - first : i) + gaps[i] + 1), 0));
    if (band + textY + (deep - 1) * text * 1.45 + m * 1.2 <= H) break;
  }
  const leading = text * 1.45;
  const fits = Math.max(1, Math.floor((H - m * 1.2 - band - textY) / leading) + 1);
  if (deep > fits) {
    // More than the page holds: it ends with the last line there is room for.
    first = Math.max(1, fits - Math.ceil(Math.max(...gaps)));
    rowsOf = rowsOf.slice(0, first * cols);
    gaps = gaps.map((v, i) => (i < first ? v : 0));
    const last = rowsOf[rowsOf.length - 1], g = graphemes(last.text), pen2 = measurer(o.small, text);
    while (g.length && (pen2.measureText(`${g.join('')}…`).width > colW || /[\s,.;:，。、；：]/.test(g[g.length - 1]))) g.pop();
    last.text = `${g.join('')}…`;
  }
  const lines = rowsOf.map((l, i) => {
    const c = cols === 1 || i < first ? 0 : 1, row = i - c * first;
    return { text: l.text, x: colX[c] + l.dx, y: textY + (row + gaps[i]) * leading, row, order: row + c * 1.5 };
  });
  return {
    W, H, m, tall, small, list, rows, headH, headX, headW: total(), headTop, strip, rule: Math.max(3, Math.round(small * 0.4)), hair: Math.max(2, Math.round(small * 0.2)), line,
    rowGap: titleH * 0.045, meta, metaH, listX, rowH, ruleY: (rowH - list * 0.72) * 0.52, items, navY: tall ? strip - small * 1.02 : headTop + headH, navGap, cropR: listX - Math.round(small * 1.6), band: Math.round(band),
    text, leading, headline: { text: lead, size, x: m - size * 0.04, y: headY }, lines, here,
  };
}
