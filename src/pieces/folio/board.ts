import { clamp, fontAt, graphemes, measurer } from '../../core';

/* What does not move: the cut of every board, and what is printed on it. A board is 1 high up to its shoulder,
   the tab stands on top of that. */

export interface FolioItem { name: string; detail: string }
export const folioItems = (source: string): FolioItem[] => {
  const rows = source.split('\n').map((r) => r.trim()).filter(Boolean).slice(0, FOLIO_MOST);
  return (rows.length ? rows : ['']).map((r) => { const [name, ...rest] = r.split('|'); return { name: name.trim(), detail: rest.join('|').trim() }; });
};
export const FOLIO_MOST = 24;

export interface FolioCut {
  /** Width of a board, height of a tab. */
  wide: number; tab: number;
  /** Left and right edge of every tab. */
  tabs: [number, number][];
  /** How far below the top of a tab its name stands, as a share of the tab. */
  name: number;
}

/** Outline of a board, walked by height: at every level one left and one right edge. */
function folioLevels(cut: FolioCut, i: number): [s: number, l: number, r: number][] {
  const { wide, tab } = cut, [tl, tr] = cut.tabs[i], h = wide / 2, out: [number, number, number][] = [];
  const corner = Math.min(0.035, wide * 0.03), round = Math.min(tab * 0.26, (tr - tl) * 0.2), slope = Math.min(tab * 0.1, (tr - tl) * 0.06);
  const first = tl <= -h + corner * 1.5, last = tr >= h - corner * 1.5;
  for (let k = 0; k <= 8; k++) out.push([(k / 8) * (1 - corner), -h, h]);
  for (let k = 1; k <= 4; k++) {
    const p = (k / 4) * (Math.PI / 2), c = corner * (1 - Math.cos(p));
    out.push([1 - corner + corner * Math.sin(p), first ? -h : -h + c, last ? h : h - c]);
  }
  out.push([1.0001, tl, tr]);
  for (let k = 1; k <= 3; k++) { const p = k / 3; out.push([1 + (tab - round) * p, tl + slope * p, tr - slope * p]); }
  for (let k = 1; k <= 5; k++) {
    const p = (k / 5) * (Math.PI / 2), c = round * (1 - Math.cos(p));
    out.push([1 + tab - round + round * Math.sin(p), tl + slope + c, tr - slope - c]);
  }
  return out;
}

/** All boards in one mesh. `spot` = across, up the board, 0 front … 1 back, which board; `turn` = across, up, along the outline; `from` = where each board begins, and
    where the middle of it begins, which nobody sees while the next board stands close in front. */
export function folioMesh(cut: FolioCut, n: number) {
  const spot: number[] = [], turn: number[] = [], index: number[] = [], from: number[] = [];
  const add = (x: number, s: number, side: number, i: number, nx: number, ns: number, rim: number) => { spot.push(x, s, side, i); turn.push(nx, ns, rim); return spot.length / 4 - 1; };
  for (let i = 0; i < n; i++) {
    const rows = folioLevels(cut, i);
    from.push(index.length);
    const inner: number[] = [];
    for (const side of [0, 1]) {
      let was: number[] = [];
      rows.forEach(([s, l, r], k) => {
        const now = [l, l + (r - l) * 0.05, r - (r - l) * 0.05, r].map((x) => add(x, s, side, i, 0, 0, 0));
        for (let c = 0; k && c < 3; c++) {
          const [p, q, u, v] = [was[c], was[c + 1], now[c], now[c + 1]];
          (c === 1 && k > 1 && k < 8 ? inner : index).push(...(side ? [p, u, q, q, u, v] : [p, q, u, q, v, u]));
        }
        was = now;
      });
    }
    const way = [...rows.map(([s, , r]) => [r, s]), ...rows.map(([s, l]) => [l, s]).reverse()];
    for (let k = 0; k < way.length; k++) {
      const [x0, s0] = way[k], [x1, s1] = way[(k + 1) % way.length], d = Math.hypot(x1 - x0, s1 - s0);
      if (d < 1e-5) continue;
      const nx = (s1 - s0) / d, ns = -(x1 - x0) / d;
      const a = add(x0, s0, 0, i, nx, ns, 1), b = add(x1, s1, 0, i, nx, ns, 1), c = add(x0, s0, 1, i, nx, ns, 1), e = add(x1, s1, 1, i, nx, ns, 1);
      index.push(a, c, b, b, c, e);
    }
    from.push(index.length);
    index.push(...inner);
  }
  return { spot: new Float32Array(spot), turn: new Float32Array(turn), index: new Uint16Array(index), from: [...from, index.length] };
}

/** Shorten until it fits, the way a printer would. */
const folioTrim = (words: string, font: string, px: number, room: number) => {
  const pen = measurer(font, px), all = graphemes(words);
  if (pen.measureText(words).width <= room) return words;
  let k = all.length;
  while (k > 0 && pen.measureText(all.slice(0, k).join('').trimEnd() + '…').width > room) k--;
  return k > 0 ? all.slice(0, k).join('').trimEnd() + '…' : '';
};
/** Names for tabs that are too narrow for them: what they all begin with goes, then as many letters as fit. Two that look the same then get their number. */
const folioShort = (names: string[], font: string, px: number, room: number) => {
  const pen = measurer(font, px), wide = (w: string) => pen.measureText(w).width;
  if (names.every((w) => wide(w) <= room)) return names;
  const words = names.map((w) => w.split(/\s+/));
  let same = 0;
  while (words.length > 1 && words.every((w) => w.length > same + 1 && w[same] === words[0][same])) same++;
  const out = words.map((w) => { const all = graphemes(w.slice(same).join(' ')); let k = all.length; while (k > 1 && wide(all.slice(0, k).join('')) > room) k--; return all.slice(0, k).join('').trim(); });
  return new Set(out).size === new Set(names).size ? out : names.map((_, i) => String(i + 1));
};
/** Ink of a line at 100 px. */
const folioInk = (words: string, font: string) => {
  const m = measurer(font, 100).measureText(words || ' ');
  return { l: m.actualBoundingBoxLeft / 100, r: m.actualBoundingBoxRight / 100, up: m.actualBoundingBoxAscent / 100, down: m.actualBoundingBoxDescent / 100, w: m.width / 100 };
};

/**
 * Every face on a canvas of its own size, white on black: how much ink. `px` = pixels in a height of a board, `see` = how
 * many of them make one CSS pixel on the stage, so that small print never falls below what an eye can read there.
 */
export function folioFaces(o: { items: FolioItem[]; label: string; font: string; cut: FolioCut; px: number; see: number }, page: (canvas: HTMLCanvasElement, i: number) => void) {
  const { items, font, cut, px, see } = o;
  const W = Math.round(cut.wide * px), H = Math.round((1 + cut.tab) * px), top = cut.tab * px;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const m = Math.min(0.105 * px, W * 0.06), bw = W - 2 * m, bh = px - 2 * m;
  const small = font.replace(/^((?:(?:normal|italic|oblique)\s+)?)(?:bold|[7-9]00)/, '$1600'); // small print a step lighter, never heavier

  /* one size for the whole set, unless one name is so long that it would make all the others small */
  const inks = items.map((it) => folioInk(it.name, font));
  const up = Math.max(0.3, ...inks.map((k) => k.up)), down = Math.max(0, ...inks.map((k) => k.down));
  const some = items.some((it) => it.detail), notes = Math.max(0.01, ...items.map((it) => (it.detail ? measurer(small, 100).measureText(it.detail).width / 100 : 0)));
  const note = clamp(Math.min(0.15 * px, (0.46 * bw) / notes), 13 * see, 28 * see), widest = some ? notes * note : 0;
  const fit = (room: number, tall: number) => {
    const own = inks.map((k) => Math.min(tall / (up + down * 0.55), room / Math.max(k.l + k.r, 0.05))), most = Math.max(...own), least = Math.min(...own);
    return own.map((v) => Math.min(v, Math.max(least, most * 0.5)));
  };
  const beside = fit(bw - (some ? widest + 1.5 * note : 0), bh), below = fit(bw, bh - (some ? note * 1.75 : 0));
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0), stack = some && sum(below) > sum(beside) * 1.05, sizes = stack ? below : beside;

  /* tabs: one size again */
  const roomy = Math.min(...cut.tabs.map(([l, r]) => (r - l) * px)) * 0.86 - 3 * see;
  const head = Math.min(cut.tab * px * 0.58, 17 * see + 0.04 * px), tabInk = items.map((it) => folioInk(it.name, small).w);
  const tabSize = clamp(Math.min(...tabInk.map((w) => roomy / Math.max(w, 0.1))), Math.min(head, 10.5 * see), head);
  const cap = folioInk('H', small).up, tags = folioShort(items.map((it) => it.name), small, tabSize, roomy);

  for (let i = 0; i <= items.length; i++) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'alphabetic';
    const it = items[i];
    if (it) {
      const k = inks[i], size = sizes[i];
      ctx.textAlign = 'left';
      ctx.font = fontAt(font, size);
      ctx.fillText(it.name, m + k.l * size, stack ? top + m + up * size : top + px - m - down * size * 0.55);
      ctx.font = fontAt(small, note);
      const words = folioTrim(it.detail, small, note, stack ? bw : Math.max(0, bw - (k.l + k.r) * size - note));
      ctx.textAlign = stack ? 'left' : 'right';
      ctx.fillText(words, stack ? m : W - m, top + px - m - (stack ? 0 : down * size * 0.55));
      const [l, r] = cut.tabs[i];
      ctx.font = fontAt(small, tabSize);
      ctx.textAlign = 'center';
      ctx.fillText(tags[i], ((l + r) / 2 + cut.wide / 2) * px, top * cut.name + (cap * tabSize) / 2);
    } else {
      ctx.textAlign = 'left';
      const size = clamp(0.13 * px, 12 * see, 26 * see);
      ctx.font = fontAt(small, size);
      ctx.fillText(folioTrim(o.label, small, size, bw), m, size);
    }
    page(canvas, i);
  }
}
