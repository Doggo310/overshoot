import { clamp, fitText, layoutText, type TextBlock } from '../../core';
import { redlineIsPunct } from './diff';
import { REDLINE_NOT_FIRST } from './marks';

/**
 * Line breaks a typesetter would choose: never inside a word if it can be helped, gladly after a
 * comma, no lonely last letter, and closing punctuation may hang a little into the margin.
 */
const REDLINE_NOT_LAST = /^[（〔［｛〈《「『【‘“(\[{$]$/;
const REDLINE_HANG = 0.42; // share of a closing mark's em that may stick out

interface RedlineBreaks { text: string; cost: number; lines: number }

function redlineBreak(source: string, font: string, room: number): RedlineBreaks {
  let cost = 0;
  let lines = 0;
  const out = source.split('\n').map((para) => {
    // Measured at 100 px; `room` is the line width in em.
    const g = layoutText(para, { font, size: 100 }).glyphs;
    const n = g.length;
    if (!n) { lines++; return ''; }
    const gap = (i: number) => i > 0 && i < n && !(g[i].cjk && g[i - 1].cjk) && g[i].x - g[i - 1].x - g[i - 1].w > 8;
    const inside = new Uint8Array(n + 1); // a break here would split a word
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      let i = 0;
      for (const w of new Intl.Segmenter('zh-Hant', { granularity: 'word' }).segment(g.map((q) => q.ch).join(''))) {
        let left = w.segment.length;
        for (let k = 0; left > 0 && i < n; k++) { if (k) inside[i] = 1; left -= g[i++].ch.length; }
      }
    }
    const legal = (i: number) => {
      const a = g[i - 1], b = g[i];
      if (REDLINE_NOT_FIRST.test(b.ch) || REDLINE_NOT_LAST.test(a.ch)) return false;
      return gap(i) || a.cjk || b.cjk;
    };
    const best = new Float64Array(n + 1).fill(Infinity);
    const from = new Int32Array(n + 1);
    const count = new Int32Array(n + 1);
    best[0] = 0;
    for (let j = 1; j <= n; j++) {
      if (j < n && !legal(j)) continue;
      const end = g[j - 1];
      const hang = end.cjk && redlineIsPunct(end.ch) ? REDLINE_HANG * end.w : 0;
      for (let i = 0; i < j; i++) {
        if (best[i] === Infinity) continue;
        const w = (end.x + end.w - g[i].x - hang) / 100;
        if (w > room + 0.01) continue;
        const slack = 1 - w / room;
        const last = j === n;
        let c = 1 + slack * slack * (last ? 0.35 : 1.1); // each line costs one
        if (last && i && j - i < 2) c += 0.8;
        if (!last) c += inside[j] && !gap(j) ? 0.9 : redlineIsPunct(end.ch) ? -0.35 : 0;
        if (best[i] + c < best[j]) { best[j] = best[i] + c; from[j] = i; count[j] = count[i] + 1; }
      }
    }
    if (best[n] === Infinity) { cost += 1e3; lines++; return para; }
    cost += best[n];
    lines += count[n];
    const cuts = new Set<number>();
    for (let j = from[n]; j > 0; j = from[j]) cuts.add(j);
    return g.map((q, i) => (cuts.has(i) ? '\n' : gap(i) ? ' ' : '') + q.ch).join('');
  });
  return { text: out.join('\n'), cost, lines };
}

interface RedlineBox {
  font: string;
  leading: number;
  width: number;
  height: number;
  max: number;
  scale: number;
  align: 'left' | 'center' | 'right';
}

/** One size for all these texts, as large as they fit but not at the price of ugly breaks. */
function redlineSize(texts: readonly string[], o: RedlineBox): { size: number; set: string[] } {
  const { font, leading, width, height } = o;
  const fit = Math.min(...texts.map((s) => fitText(s || '　', { font, leading }, { width, height, max: o.max }).size));
  let size = fit;
  let set = texts.map((s) => redlineBreak(s, font, width / fit));
  let top = -Infinity;
  for (let k = 1.1; k > 0.72; k -= 0.03) {
    const s = Math.min(o.max, fit * k);
    const tries = texts.map((q) => redlineBreak(q, font, width / s));
    if (tries.some((q) => q.cost > 900 || (q.lines - 1) * leading * s + s * 1.1 > height)) continue;
    const worth = k * 4.2 - tries.reduce((a, q) => a + q.cost - q.lines, 0);
    if (worth > top) { top = worth; size = s; set = tries; }
  }
  return { size, set: set.map((q) => q.text) };
}

/**
 * Set the two versions. They share a size, so that a small correction leaves the page as it was; a sentence
 * that came out much shorter is set again in a larger one, as a typesetter would to fill the sheet.
 */
export function redlineSetting(before: string, after: string, o: RedlineBox): [TextBlock, TextBlock] {
  const { font, leading, width } = o;
  const both = redlineSize([before, after], o);
  const own = redlineSize([after], { ...o, max: Math.min(o.max, both.size * 1.6) });
  const large = after.trim() !== '' && own.size > both.size * 1.16;
  const scale = clamp(o.scale, 0.1, 1);
  const sizes = [both.size, large ? own.size : both.size].map((v) => Math.max(6, v * scale));
  const blocks = [both.set[0], large ? own.set[0] : both.set[1]].map((text, k) => {
    const b = layoutText(text, { font, size: sizes[k], leading, align: 'left' });
    for (const l of b.lines) {
      const end = b.glyphs[l.to - 1];
      const w = l.w - (end && end.cjk && redlineIsPunct(end.ch) ? REDLINE_HANG * end.w : 0);
      const dx = o.align === 'left' ? 0 : (width - w) * (o.align === 'center' ? 0.5 : 1);
      l.x += dx;
      for (let i = l.from; i < l.to; i++) b.glyphs[i].x += dx;
    }
    return b;
  }) as [TextBlock, TextBlock];
  // Each version stands in the middle of the sheet by itself: a sentence that got shorter does not stay up at the top.
  const tall = Math.max(...blocks.map((b) => b.height));
  for (const b of blocks) {
    const down = (tall - b.height) / 2;
    for (const l of b.lines) l.y += down;
    for (const g of b.glyphs) g.y += down;
  }
  return blocks;
}
