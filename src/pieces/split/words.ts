import { fontAt, layoutText, measurer } from '../../core';

/** One word (or a few) broken and measured, ready to be set at any size. Everything is in em. */
export interface SplitBlock {
  lines: { text: string; /** Ink, from the pen's start. */ left: number; width: number }[];
  /** Baseline to baseline. */
  lead: number;
  rise: number;
  width: number;
  height: number;
  width100: string;
}

/** The widths a family may have. One that has only one width gives the same measure for all of them, and the first wins. */
const splitWidths = ['normal', 'semi-condensed', 'condensed', 'extra-condensed', 'semi-expanded', 'expanded'];

export const splitFont = (spec: string, px: number, wide = 'normal') => {
  const css = fontAt(spec, px);
  if (wide === 'normal') return css;
  const at = css.indexOf(`${px}px `);
  return `${css.slice(0, at)}${wide} ${css.slice(at)}`;
};

const splitEm = 200;
export const splitTrack = (text: string) => (/[a-z]/.test(text) ? -0.022 : -0.012);
export function splitTracking(ctx: CanvasRenderingContext2D, em: number) {
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${em.toFixed(3)}px`;
}

const splitBlocks = new Map<string, SplitBlock[]>();
export const splitForget = () => splitBlocks.clear();

/** Every sensible way to break the words, in every width the family has. */
export function splitWays(text: string, font: string): SplitBlock[] {
  const key = `${font}|${text}`, known = splitBlocks.get(key);
  if (known) return known;
  const breaks = new Map<string, string[]>();
  const whole = layoutText(text || ' ', { font, size: 100 }).width;
  for (const n of [1, 1.35, 1.75, 2.3, 3, 4, 6, 9]) {
    const b = layoutText(text, { font, size: 100, width: whole / n + 1 });
    if (b.lines.length > 6) break;
    const lines: string[] = [];
    // Read the lines back from the source, so that spaces inside a line survive.
    let rest = text.replace(/\s+/g, ' ').trim();
    b.lines.forEach((l) => {
      let left = l.to - l.from, line = '';
      for (const ch of b.glyphs.slice(l.from, l.to)) {
        const at = rest.indexOf(ch.ch);
        line += rest.slice(0, at + ch.ch.length);
        rest = rest.slice(at + ch.ch.length);
        if (!--left) break;
      }
      lines.push(line.trim());
    });
    breaks.set(lines.join('\n'), lines);
  }
  const out: SplitBlock[] = [];
  const seen = new Set<string>();
  for (const wide of splitWidths) {
    for (const lines of breaks.values()) {
      const ctx = measurer(font, splitEm);
      ctx.save();
      ctx.font = splitFont(font, splitEm, wide);
      splitTracking(ctx, splitTrack(text) * splitEm);
      let rise = 0, fall = 0;
      const set = lines.map((line) => {
        const m = ctx.measureText(line);
        rise = Math.max(rise, m.actualBoundingBoxAscent / splitEm);
        fall = Math.max(fall, m.actualBoundingBoxDescent / splitEm);
        return { text: line, left: -m.actualBoundingBoxLeft / splitEm, width: (m.actualBoundingBoxRight + m.actualBoundingBoxLeft) / splitEm };
      });
      splitTracking(ctx, 0);
      ctx.restore();
      const lead = rise + fall + 0.075, width = Math.max(0.05, ...set.map((l) => l.width));
      const height = Math.max(0.05, (set.length - 1) * lead + rise + fall);
      const sign = `${set.length} ${width.toFixed(3)}`;
      if (seen.has(sign)) continue;
      seen.add(sign);
      out.push({ lines: set, lead, rise, width, height, width100: wide });
    }
  }
  splitBlocks.set(key, out);
  return out;
}

/** The way that covers most of a box. */
export function splitBest(ways: SplitBlock[], w: number, h: number): SplitBlock {
  let best = ways[0], most = -1;
  for (const b of ways) {
    const s = Math.min(w / b.width, h / b.height), area = s * s * b.width * b.height;
    if (area > most * 1.001) { best = b; most = area; }
  }
  return best;
}

/** One line whose height, set across `w`, comes nearest to `h`. */
export function splitLine(ways: SplitBlock[], w: number, h: number): SplitBlock {
  let best = ways[0], off = Infinity;
  for (const b of ways) {
    const tall = (w * b.height) / b.width;
    const d = Math.abs(Math.log(tall / h)) + (b.lines.length - 1) * 0.25;
    if (d < off) { best = b; off = d; }
  }
  return best;
}

/** Set it, ink against the left and lower edge of the box. */
export function splitSet(ctx: CanvasRenderingContext2D, b: SplitBlock, font: string, x: number, y: number, w: number, h: number, track: number) {
  const em = Math.min(w / b.width, h / b.height);
  if (em < 1) return;
  ctx.font = splitFont(font, em, b.width100);
  splitTracking(ctx, track * em);
  const top = y + h - b.height * em + b.rise * em;
  b.lines.forEach((l, i) => ctx.fillText(l.text, x - l.left * em, top + i * b.lead * em));
  splitTracking(ctx, 0);
}
