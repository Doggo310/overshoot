import { fontAt, graphemes, isCjk, layoutText, measurer, type TextBlock } from '../../core';
import type { WalkBox, WalkItem } from './plan';

/** A paragraph without a lonely last word, and with its opening quotes hanging in the margin. */
function walkSet(source: string, font: string, size: number, width: number, leading: number): TextBlock {
  let best = layoutText(source, { font, size, width, leading });
  const n = best.lines.length;
  if (n > 1) for (let k = 1; k > 0.8 && best.lines[n - 1].w < best.width * 0.4; k -= 0.02) {
    const b = layoutText(source, { font, size, width: width * k, leading });
    if (b.lines.length > n) break;
    best = b;
  }
  return best;
}
function walkSetLines(ctx: CanvasRenderingContext2D, b: TextBlock, font: string, x: number, top: number) {
  ctx.font = fontAt(font, b.size);
  for (const l of b.lines) {
    const head = b.glyphs[l.from];
    const hang = head && /[“‘「『（(]/.test(head.ch) ? head.w * (isCjk(head.ch) ? 0.5 : 1) : 0;
    for (let i = l.from; i < l.to; i++) { const g = b.glyphs[i]; ctx.fillText(g.ch, x + g.x - hang, top + g.y); }
  }
}

/**
 * A label, printed straight on the wall: one large figure on a line with the top of the print, title and text on a line
 * with its foot. Coverage only, white on black.
 */
export function walkNote(ctx: CanvasRenderingContext2D, it: WalkItem, box: WalkBox, font: string, stacked: boolean, unit: number) {
  const { w, h } = box;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff';
  const heavy = font.replace(/^\s*(normal\s+)?(\d{3}|bold)?\s*/, '700 '), plain = font.replace(/^\s*(normal\s+)?(\d{3}|bold)?\s*/, '450 ');
  const twin = stacked && w > 420;
  const col = twin ? w * 0.47 : w; // where the text column begins, and how wide it is
  const x = twin ? w - col : 0;
  const cap = (spec: string, px: number, s: string) => { const m = measurer(spec, px).measureText(s || 'H'); return { up: m.actualBoundingBoxAscent, left: m.actualBoundingBoxLeft, right: m.actualBoundingBoxRight }; };
  /* The figure. */
  let big = stacked ? unit * (twin ? 4.2 : 3.4) : unit * 5.6;
  if (it.fact) {
    const room = twin ? w - col - unit * 1.5 : w;
    const m = cap(heavy, 100, it.fact);
    big = Math.min(big, (room / (m.left + m.right)) * 100);
    if (graphemes(it.fact).length > 14) big = Math.min(big, unit * 2);
    ctx.font = fontAt(heavy, big);
    ctx.letterSpacing = `${-0.025 * big}px`;
    ctx.wordSpacing = `${0.06 * big}px`;
    const q = cap(heavy, big, it.fact);
    ctx.fillText(it.fact, q.left, q.up);
    ctx.letterSpacing = ctx.wordSpacing = '0px';
  } else big = 0;
  const used = it.fact ? cap(heavy, big, it.fact).up : 0;
  /* Title and text; they give way in size before they give way in words. */
  let size = unit;
  for (let i = 0; i < 12; i++) {
    const t = walkSet(it.title, heavy, size * (stacked ? 1.08 : 1.2), col, 1.25), p = it.text ? walkSet(it.text, plain, size, col, 1.42) : null;
    const gap = size * 0.55, tall = t.height + (p ? gap + p.height : 0);
    // Beside the print the last baseline stands on its foot; under it, the first line starts where the figure does.
    const top = !stacked ? h - tall + (p ?? t).descent : twin ? cap(heavy, t.size, it.title).up - t.lines[0].y : used + unit * 1.35;
    if (i === 11 || (stacked ? top + tall <= h : tall <= h - used - unit)) {
      walkSetLines(ctx, t, heavy, x, top);
      if (p) walkSetLines(ctx, p, plain, x, top + t.height + gap);
      return;
    }
    size *= 0.93;
  }
}
