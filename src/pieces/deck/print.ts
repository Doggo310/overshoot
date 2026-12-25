import { fontAt, layoutText, measurer, type TextBlock } from '../../core';

/** Everything printed: the label of the record and the time on the plinth. */

/**
 * The label is a disc of one ink on one paper: words above and below the button, as large as the circle allows.
 * `button`: its share of the label's radius.
 */
export function deckLabel(c: HTMLCanvasElement, o: { title: string; artist: string; font: string }, foot: string, ink: string, button: number) {
  const S = c.width, R = S / 2, ctx = c.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, S, S);
  ctx.fillStyle = ink;
  const say = (b: TextBlock, x: number, base: number, font: string) => {
    ctx.font = fontAt(font, b.size);
    for (const g of b.glyphs) ctx.fillText(g.ch, x + g.x, base + g.y - b.ascent);
  };
  /** Room to the left and right between two heights. */
  const chord = (a: number, b: number, rim: number) => { const y = Math.max(Math.abs(a), Math.abs(b)); return y < rim ? Math.sqrt(rim * rim - y * y) : 0; };
  const caps = (font: string) => { const m = measurer(font, 100).measureText('H國'); return m.actualBoundingBoxAscent / 100; };

  const title = o.title.trim(), artist = o.artist.trim();
  const cap = caps(o.font);
  const rim = R * 0.91, hole = R * (button + 0.035);
  type Plan = { size: number; up: TextBlock | null; down: TextBlock | null };
  const cut = (lines: string[], size: number) => (lines.length ? layoutText(lines.join('\n'), { font: o.font, size, tracking: -0.025, leading: 0.94, align: 'center' }) : null);
  const words = title ? layoutText(title, { font: o.font, size: 100, tracking: -0.025 }) : null;
  let best: Plan = { size: 0, up: null, down: null };
  if (words) {
    for (let k = 1; k <= 6; k++) {
      // Break the title into about k lines, then share them between the two halves.
      const wide = Math.max(...words.lines.map((l) => l.w));
      const seen = new Set<string>();
      for (const slack of [1, 1.15, 1.35, 1.6]) {
        const b = layoutText(title, { font: o.font, size: 100, tracking: -0.025, width: (wide / k) * slack });
        const lines = b.lines.map((l) => rowText(b, l.from, l.to));
        const key = lines.join('\n');
        if (seen.has(key) || lines.length > 7) continue;
        seen.add(key);
        const half = Math.ceil(lines.length / 2);
        const wides = b.lines.map((l) => l.w / 100);
        const [up, down] = [lines.slice(0, half), lines.slice(half)];
        let lo = 4, hi = R;
        for (let i = 0; i < 14; i++) {
          const size = (lo + hi) / 2, ok = [up, down].every((ls, below) => ls.every((_, n) => {
            const base = below ? hole + cap * size + n * 0.94 * size : -hole - (ls.length - 1 - n) * 0.94 * size;
            const top = base - cap * size;
            const room = chord(top, base + size * 0.04, rim) * 2;
            const last = below ? base < rim * (artist && foot ? 0.55 : artist || foot ? 0.64 : 0.8) : top > -rim * 0.84;
            return last && wides[n + (below ? half : 0)] * size <= room;
          }));
          if (ok) lo = size; else hi = size;
        }
        if (lo > best.size) best = { size: lo, up: cut(up, lo), down: cut(down, lo) };
      }
    }
  }
  if (best.up) say(best.up, R - best.up.width / 2, R - hole - (best.up.lines.length - 1) * 0.94 * best.size, o.font);
  let y = hole;
  if (best.down) { say(best.down, R - best.down.width / 2, R + hole + cap * best.size, o.font); y = hole + cap * best.size + (best.down.lines.length - 1) * 0.94 * best.size; }

  // Small print: who, and how long the side is. One size, set in the free part of the lower half.
  const small = [artist, foot].filter(Boolean);
  if (small.length) {
    const from = y + R * (best.down ? 0.1 : 0.06), room = rim - from;
    const font = o.font.replace(/^(?:(?:normal|bold|[1-9]\d\d)\s+)+/, '600 ');
    let lo = 3, hi = Math.min(R * 0.17, room / (small.length * 1.3));
    const make = (size: number) => layoutText(small.join('\n'), { font, size, leading: 1.18, tracking: -0.005, align: 'center' });
    for (let i = 0; i < 12; i++) {
      const size = (lo + hi) / 2, b = make(size);
      if (b.lines.every((l, n) => l.w <= chord(from, from + size * (0.8 + n * 1.18), rim) * 1.94)) lo = size; else hi = size;
    }
    const b = make(lo);
    say(b, R - b.width / 2, R + from + lo * 0.76, font);
  }
}
const rowText = (b: TextBlock, from: number, to: number) => {
  let out = '';
  for (let i = from; i < to; i++) {
    const g = b.glyphs[i], p = b.glyphs[i - 1];
    if (i > from && g.x - (p.x + p.w) > b.size * 0.08) out += ' ';
    out += g.ch;
  }
  return out;
};

export const deckClock = (seconds: number, fine: boolean, end: number) => {
  const t = Math.max(0, seconds) + 1e-4, h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = Math.floor(t % 60);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${end >= 3600 ? `${h}:${two(m)}` : m}:${two(s)}${fine ? `.${Math.floor((t * 10) % 10)}` : ''}`;
};

/** Height of the figures, in em. */
export const deckFigures = (font: string) => measurer(font, 100).measureText('0123456789').actualBoundingBoxAscent / 100;
const SET = -0.01; // figures this large stand closer
/** Width of a time with the widest figures in it: what has to be kept free. */
export function deckWide(font: string, text: string) {
  const m = measurer(font, 100), zero = Math.max(...'023456789'.split('').map((d) => m.measureText(d).width)) / 100;
  return [...text].reduce((w, c) => w + (/\d/.test(c) ? zero : m.measureText(c).width / 100) + SET, -SET);
}
/** The two times share one canvas, one row each: played, and left to play. */
export interface DeckRow { font: string; widest: string; left: boolean; /** Top and height in pixels. */ top: number; tall: number }
/**
 * Prints one time into its row, as wide as the widest time that may come. Every last figure has the room of the
 * widest one, so while the seconds run nothing before them shifts, and the right edge stays true.
 */
export function deckReadout(c: HTMLCanvasElement, row: DeckRow, words: string) {
  const ctx = c.getContext('2d')!, f = deckFigures(row.font), size = (c.width - 4) / deckWide(row.font, row.widest);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, row.top, c.width, row.tall);
  ctx.fillStyle = '#fff';
  ctx.font = fontAt(row.font, size);
  const last = Math.max(0, words.search(/\d\d(?:\.\d)?$/)), fixed = words.slice(0, last);
  let x = row.left ? 2 : c.width - 2 - ctx.measureText(fixed).width - (fixed.length * SET + deckWide(row.font, words.slice(last))) * size;
  [...words].forEach((ch, i, all) => {
    ctx.fillText(ch, x, row.top + 2 + f * size - (ch === ':' ? size * 0.045 : 0));
    const next = all[i + 1] ?? '';
    x += ctx.measureText(ch + next).width - ctx.measureText(next).width + SET * size;
  });
}
