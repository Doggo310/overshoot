import { clamp, distanceField, fontAt, isCjk, layoutText, measurer, type TextBlock } from '../../core';

/**
 * The page and the cylinder that prints it. Everything is measured in CSS pixels on the stage: `along` is the way the
 * roller travels, `across` its axis. The cylinder is exactly as big as it has to be: one turn, one page.
 */
export interface RollCopy { text: string; items: string; wet: string; font: string; small: string; way: 'auto' | 'right' | 'down' }

interface RollRun { block: TextBlock; font: string; x: number; y: number; size: number; tracking: number; head?: boolean }
export interface RollPage {
  /** The roller travels downwards instead of to the right. */
  down: boolean;
  /** Length of the stage along the way, and across it. */
  long: number;
  wide: number;
  /** Circumference, which is also the distance from one page to the next. */
  pitch: number;
  radius: number;
  /** Where the roller touches the sheet at the start, over the last letter, and when it is parked. */
  from: number;
  last: number;
  park: number;
  runs: RollRun[];
  rules: { x: number; y: number; w: number; h: number }[];
  /** Glyphs of the headline that stay wet. */
  wet: Set<number>;
}

const rollLines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);

/** Which glyphs of the headline stay wet: the words asked for, else the last word. */
function rollWet(block: TextBlock, tracking: number, want: string): Set<number> {
  const chars = block.glyphs.map((g) => g.ch), out = new Set<number>();
  if (!chars.length) return out;
  const key = want.replace(/\s/g, '').toLowerCase();
  if (key) {
    // Compared without spaces, so a line break inside the phrase does not matter.
    const at = chars.map((c) => c.toLowerCase()).join('\u0000').lastIndexOf([...key].join('\u0000'));
    if (at < 0) return out;
    const start = chars.join('\u0000').slice(0, at).split('\u0000').length - 1;
    for (let i = start; i < Math.min(chars.length, start + [...key].length); i++) out.add(i);
    return out;
  }
  let i = chars.length - 1;
  const mark = /^[\p{P}\p{S}]$/u;
  while (i > 0 && mark.test(chars[i])) out.add(i--);
  out.add(i);
  while (i > 0 && !block.glyphs[i].cjk) {
    const a = block.glyphs[i - 1], b = block.glyphs[i];
    if (a.cjk || a.line !== b.line || b.x - (a.x + a.w) > block.size * (tracking + 0.05)) break;
    out.add(--i);
  }
  return out;
}

/** Ink above and below the baseline, and the bearing left of it, of one line. */
function rollInk(line: string, font: string, size: number) {
  const m = measurer(font, size).measureText(line || 'x');
  return { up: m.actualBoundingBoxAscent, down: m.actualBoundingBoxDescent, left: -m.actualBoundingBoxLeft, right: m.actualBoundingBoxRight };
}
const rollLineText = (b: TextBlock, k: number) => b.glyphs.slice(b.lines[k].from, b.lines[k].to).map((g) => g.ch).join('');

/** The headline as large as the box allows, set solid: lines as close as their ink lets them. */
function rollHead(text: string, font: string, box: { x: number; y: number; w: number; h: number }): RollRun & { bottom: number } {
  const wide = /["']?[^,"']*(Wide|Didone)/.test(font) ? -0.02 : -0.032;
  const tracking = [...text].some(isCjk) ? 0 : wide;
  const set = (size: number, fold: boolean) => {
    const width = fold ? box.w * 1.02 : undefined;
    let block = layoutText(text, { font, size, tracking, leading: 1, width });
    const ink = block.lines.map((_, k) => rollInk(rollLineText(block, k), font, size));
    let lead = 0.8 * size;
    for (let k = 1; k < ink.length; k++) lead = Math.max(lead, ink[k - 1].down + ink[k].up + 0.045 * size);
    if (!block.lines.length) return { block, ink, high: 0, across: 0 };
    block = layoutText(text, { font, size, tracking, leading: lead / size, width });
    const high = ink[0].up + (ink.length - 1) * lead + ink[ink.length - 1].down;
    const across = Math.max(...block.lines.map((l, k) => l.w - ink[k].left));
    return { block, ink, high, across };
  };
  const fit = (fold: boolean) => {
    let lo = 6, hi = Math.max(box.w, box.h) * 1.4;
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2, s = set(mid, fold);
      if (s.high <= box.h && s.across <= box.w) lo = mid; else hi = mid;
    }
    return lo;
  };
  // The breaks as they were typed, unless folding makes the type a good deal larger.
  const as = fit(false), folded = fit(true), fold = folded > as * 1.35;
  const size = fold ? folded : as;
  const { block, ink } = set(size, fold);
  // Optical margin: every line starts with its ink on the edge, not with the empty space beside the letter.
  block.lines.forEach((l, k) => { for (let i = l.from; i < l.to; i++) block.glyphs[i].x -= ink[k].left; });
  const top = block.lines.length ? block.lines[0].y - ink[0].up : 0;
  const foot = block.lines.length ? block.lines[block.lines.length - 1].y + ink[ink.length - 1].down : 0;
  return { block, font, x: box.x, y: box.y - top, size, tracking, head: true, bottom: box.y + foot - top };
}

export function rollPlan(o: RollCopy, W: number, H: number): RollPage {
  const down = o.way === 'down' || (o.way === 'auto' && H > W);
  const long = down ? H : W, wide = down ? W : H;
  const pitch = long * 0.84, radius = pitch / (2 * Math.PI);
  const from = long * 0.03;
  // The page inside its margins, in x and y. It ends where the parked roller begins to hang over it.
  const edge = clamp(Math.min(W, H) * 0.062, 14, 72);
  const a0 = Math.max(long * 0.048, down ? edge : 0), a1 = long * 0.775;
  const box = down ? { x: edge, y: a0, w: W - 2 * edge, h: a1 - a0 } : { x: a0, y: edge, w: a1 - a0, h: H - 2 * edge };
  const runs: RollRun[] = [], rules: RollPage['rules'] = [];

  /* Small print first: it takes what it needs, the headline gets the rest. */
  const rows = rollLines(o.items).map((l) => l.split('|').map((p) => p.trim()));
  let size = clamp(Math.min(W / 74, H / 34), 9.6, 17);
  if (down) size = clamp(W / 28, 9.6, 18);
  if (Math.min(W, H) >= 380 && Math.max(W, H) >= 800) size = Math.max(size, 12);
  const line = Math.max(0.75, size / 14);
  let used = 0;
  const cell = (s: string, x: number, y: number, w: number, strong: boolean) => {
    const font = strong ? o.small.replace(/^((?:italic|oblique)\s+)?(?:bold|\d{3})\s+/, (_, slant: string | undefined) => `${slant ?? ''}700 `) : o.small;
    const set = (width: number) => layoutText(s, { font, size, tracking: 0.002, leading: 1.28, width });
    // No last line with one lonely word: as narrow as it goes without another line.
    let block = set(w), lo = w * 0.5, hi = w;
    if (block.lines.length > 1) for (let i = 0; i < 7; i++) {
      const mid = (lo + hi) / 2, b = set(mid);
      if (b.lines.length === block.lines.length && b.lines.every((l) => l.w <= mid)) { block = b; hi = mid; } else lo = mid;
    }
    runs.push({ block, font, x, y, size, tracking: 0.002 });
    return block.height;
  };
  const lay = (y0: number) => {
    runs.length = rules.length = 0;
    if (!rows.length) return 0;
    const gap = size * 1.5;
    if (down || box.w < size * 26) {
      const split = rows.some((r) => r.length > 1) ? box.w * 0.34 : 0;
      let y = y0;
      for (const r of rows) {
        rules.push({ x: box.x, y, w: box.w, h: line });
        y += size * 0.42;
        const a = cell(r[0], box.x, y, (split || box.w) - gap / 2, r.length > 1);
        const b = r.length > 1 ? cell(r.slice(1).join('\n'), box.x + split, y, box.w - split, false) : 0;
        y += Math.max(a, b) + size * 0.42;
      }
      return y - y0 - size * 0.42;
    }
    const most = Math.max(1, Math.floor((box.w + gap) / (size * 8.4 + gap)));
    const cols = Math.min(rows.length, rows.length <= most ? rows.length : Math.min(most, Math.ceil(rows.length / Math.ceil(rows.length / most))));
    const w = (box.w - gap * (cols - 1)) / cols;
    let y = y0;
    for (let k = 0; k < rows.length; k += cols) {
      rules.push({ x: box.x, y, w: box.w, h: line });
      let high = 0;
      rows.slice(k, k + cols).forEach((r, c) => {
        const x = box.x + c * (w + gap), top = y + size * 0.62;
        const a = cell(r[0], x, top, w, r.length > 1);
        high = Math.max(high, a + (r.length > 1 ? size * 0.12 + cell(r.slice(1).join('\n'), x, top + a + size * 0.12, w, false) : 0));
      });
      y += size * 0.62 + high + size * 0.9;
    }
    return y - y0 - size * 0.9;
  };
  for (let i = 0; i < 12 && (used = lay(0)) > box.h * 0.46; i++) size = Math.max(6, size * 0.93);

  const air = rows.length ? Math.max(size * 1.2, box.h * 0.05) : 0;
  const head = rollHead(o.text.trim(), o.font, { ...box, h: Math.max(10, box.h - used - air) });
  lay(box.y + box.h - used);
  runs.unshift(head);

  /* Where the last letter is, seen along the way. */
  const { block } = head;
  let last = a1;
  if (block.lines.length) {
    if (down) last = head.y + block.lines[block.lines.length - 1].y - head.size * 0.3;
    else {
      const ends = block.lines.map((l) => { const g = block.glyphs[l.to - 1]; return g ? head.x + g.x + g.w * 0.5 : 0; });
      last = Math.max(...ends, box.x + 1);
    }
  }
  last = clamp(last, from + pitch * 0.2, a1);
  return { down, long, wide, pitch, radius, from, last, park: from + pitch, runs, rules, wet: rollWet(block, head.tracking, o.wet) };
}

/** The printing form as a picture: red = there is type, green = type that stays wet. Same place, same size as on the stage. */
export function rollForm(page: RollPage, canvas: HTMLCanvasElement, W: number, H: number, scale: number) {
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  ctx.textBaseline = 'alphabetic';
  ctx.globalCompositeOperation = 'lighter';
  for (const r of page.runs) {
    ctx.font = fontAt(r.font, r.size);
    r.block.glyphs.forEach((g, i) => {
      ctx.fillStyle = r.head && page.wet.has(i) ? '#ff0' : '#f00';
      ctx.fillText(g.ch, r.x + g.x, r.y + g.y);
    });
  }
  ctx.fillStyle = '#f00';
  for (const r of page.rules) ctx.fillRect(r.x, Math.round(r.y * scale) / scale, r.w, Math.max(1, Math.round(r.h * scale)) / scale);
  ctx.globalCompositeOperation = 'source-over';
}

export const ROLL_REACH = 9;
/** Distance to the edge of the type, 9 px either way in 8 bits: for the squeezed rim of the ink. Coarse is enough. */
export function rollEdges(form: HTMLCanvasElement, W: number, H: number) {
  const s = Math.min(1, Math.sqrt(420000 / (W * H)), form.width / W);
  const c = document.createElement('canvas');
  c.width = Math.max(8, Math.round(W * s));
  c.height = Math.max(8, Math.round(H * s));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(form, 0, 0, c.width, c.height);
  const px = ctx.getImageData(0, 0, c.width, c.height).data, n = c.width * c.height;
  const cover = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) cover[i] = px[i * 4];
  const d = distanceField({ data: cover, width: c.width, height: c.height });
  const data = new Uint8Array(n);
  for (let i = 0; i < n; i++) data[i] = clamp(0.5 - d[i] / s / (2 * ROLL_REACH)) * 255;
  return { data, width: c.width, height: c.height, channels: 1 as const };
}
