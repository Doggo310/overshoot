import { clamp, fontAt, graphemes, isCjk, layoutText, trace, type TextBlock } from '../../core';

/** Lengths are in half short sides of the stage, y up. */
export interface StrataWord {
  /** Exact distance to the outline, negative inside. */
  field: Float32Array;
  width: number;
  height: number;
  /** Half the size of the bitmap in the world. */
  box: [number, number];
  /** Half the size of the word itself. */
  ink: [number, number];
  /** The thickest place of the letters, measured from the edge. */
  core: number;
  letters: number;
}

interface StrataRow { block: TextBlock; left: number; width: number; up: number; down: number }

/** Every way of breaking the text into rows that respects words; given line breaks are kept. */
function strataBreaks(said: string, tall: boolean): string[][] {
  const lines = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 1) return [lines.slice(0, 7)];
  const units: string[] = [];
  for (const part of lines[0].split(/\s+/)) {
    let first = true;
    for (const ch of graphemes(part)) {
      const last = units[units.length - 1] ?? '', tail = last.slice(-1);
      const apart = (isCjk(ch) || (!!tail && isCjk(tail))) && !/[\p{P}]/u.test(ch);
      if (first || apart) units.push((first && units.length ? ' ' : '') + ch);
      else units[units.length - 1] += ch;
      first = false;
    }
  }
  // One long word on a tall stage may be cut.
  const all = graphemes(units[0]);
  if (units.length === 1 && tall && all.length > 3) return [1, 2, 3].map((n) => Array.from({ length: n }, (_, i) => all.slice(Math.round((all.length * i) / n), Math.round((all.length * (i + 1)) / n)).join('')));
  const out: string[][] = [];
  for (let n = 1; n <= Math.min(6, units.length); n++) {
    const rows: string[] = [];
    let i = 0, left = units.reduce((a, u) => a + graphemes(u).length, 0);
    for (let r = 0; r < n; r++) {
      const want = left / (n - r);
      let row = '';
      while (i < units.length && (!row || (units.length - i > n - r - 1 && graphemes(row).length + graphemes(units[i]).length / 2 <= want))) row += units[i++];
      left -= graphemes(row).length;
      rows.push(row.trim());
    }
    if (i === units.length) out.push(rows);
  }
  return out;
}

const STRATA_EM = 200;
const STRATA_LOOSE = 0.1; // letters may move apart by this much of their size to fill a wide page

/** Set the word as large as it goes into `room` (half width, half height), with `reach` of field around it. */
export function strataWord(said: string, font: string, room: readonly [number, number], reach: number, pixels: number): StrataWord | null {
  let best: { rows: StrataRow[]; scale: number[]; y: number[]; w: number; h: number; k: number; lying: boolean } | null = null;
  let most = 0;
  const pen = document.createElement('canvas').getContext('2d')!;
  const measure = (line: string, tracking: number): StrataRow => {
    const block = layoutText(line, { font, size: STRATA_EM, tracking });
    pen.font = fontAt(font, STRATA_EM);
    let l = 1e9, r = -1e9, up = -1e9, down = -1e9;
    for (const q of block.glyphs) {
      const m = pen.measureText(q.ch);
      l = Math.min(l, q.x - m.actualBoundingBoxLeft); r = Math.max(r, q.x + m.actualBoundingBoxRight);
      up = Math.max(up, m.actualBoundingBoxAscent); down = Math.max(down, m.actualBoundingBoxDescent);
    }
    return { block, left: l, width: r - l, up, down };
  };
  const tall = room[1] > room[0] * 1.3, western = !/[^\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{N}\p{P}\p{S}\s]/u.test(said) && !/\p{Extended_Pictographic}/u.test(said);
  const ways = strataBreaks(said, tall).map((way) => ({ way, lying: false }));
  // On a tall page a western word may lie on its side, like the title on the spine of a book.
  if (tall && western && graphemes(said.trim()).length > 1) ways.push(...ways.filter(({ way }) => way.length <= 2).map(({ way }) => ({ way, lying: true })));
  for (const { way, lying } of ways) {
    const across = lying ? room[1] : room[0], upright = lying ? room[0] : room[1];
    let rows = way.map((line) => measure(line, 0)).filter((r) => r.width > 0 && r.up + r.down > 0);
    if (!rows.length) continue;
    if (rows.length === 1 && rows[0].block.glyphs.length > 1) {
      const [r] = rows, spare = (across / upright) * (r.up + r.down) - r.width;
      const track = clamp(spare / (r.block.glyphs.length - 1) / STRATA_EM, 0, STRATA_LOOSE);
      if (track > 0.005) rows = [measure(way[0], track)];
    }
    const w = Math.max(...rows.map((r) => r.width));
    // Rows become equally wide, unless a short one would have to shout for it.
    const scale = rows.map((r) => Math.min(w / r.width, 1.9));
    const gap = 0.13 * Math.min(...rows.map((r, i) => (r.up + r.down) * scale[i]));
    const y: number[] = [];
    let h = 0;
    rows.forEach((r, i) => { h += (i ? gap : 0) + r.up * scale[i]; y.push(h); h += r.down * scale[i]; });
    const k = Math.min((across * 2) / w, (upright * 2) / h);
    const cut = rows.length > 1 && !/\s/.test(said.trim()) && !graphemes(said).some(isCjk);
    const ink = rows.reduce((a, r, i) => a + r.width * (r.up + r.down) * scale[i] ** 2, 0) * k * k * (cut ? 0.6 ** (rows.length - 1) : 1) * Math.sqrt(1 / Math.max(...scale)) * (lying ? 0.7 : 1);
    if (ink > most) { most = ink; best = { rows, scale, y, w, h, k, lying }; }
  }
  if (!best) return null;
  const { rows, scale, y, w, h, k, lying } = best;

  /* 1. the letters, drawn fine, turned into straight little pieces of outline */
  const ink: [number, number] = lying ? [(h * k) / 2, (w * k) / 2] : [(w * k) / 2, (h * k) / 2];
  const box: [number, number] = [ink[0] + reach, ink[1] + reach];
  const grid = Math.min(pixels, 1150 / (2 * box[0]), 900 / (2 * box[1])); // texels per world unit
  const FINE = Math.min(3, 2200 / (2 * ink[0] * grid), 1500 / (2 * ink[1] * grid));
  const f = (k * grid) * FINE, pad = 4;
  const c = document.createElement('canvas');
  c.width = Math.ceil(w * f) + pad * 2; c.height = Math.ceil(h * f) + pad * 2;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  let letters = 0;
  rows.forEach((r, i) => {
    ctx.setTransform(f * scale[i], 0, 0, f * scale[i], pad + (w * f) / 2 - (r.width / 2 + r.left) * f * scale[i], pad + y[i] * f);
    ctx.font = fontAt(font, STRATA_EM);
    for (const g of r.block.glyphs) { ctx.fillText(g.ch, g.x, 0); letters++; }
  });
  const rgba = ctx.getImageData(0, 0, c.width, c.height).data;
  const [cw, ch] = lying ? [c.height, c.width] : [c.width, c.height];
  const data = new Uint8ClampedArray(cw * ch);
  for (let i = 0; i < data.length; i++) {
    const x = i % cw, y = (i - x) / cw;
    data[i] = rgba[(lying ? (cw - 1 - x) * c.width + y : i) * 4 + 3];
  }
  const outlines = trace({ data, width: cw, height: ch }, 0.12);
  if (!outlines.length) return null;

  /* 2. for every texel the nearest of those pieces, and the exact distance to it */
  const W = Math.ceil(box[0] * 2 * grid), H = Math.ceil(box[1] * 2 * grid);
  const mid = [pad + (w * f) / 2, pad + (h * f) / 2]; // of the word, in the drawing
  if (lying) mid.reverse()[0] = cw - (pad + (h * f) / 2);
  const ox = W / 2 - mid[0] / FINE, oy = H / 2 - mid[1] / FINE;
  const seg: number[] = [];
  for (const { points: p } of outlines) {
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
      const ax = p[j] / FINE + ox, ay = p[j + 1] / FINE + oy, bx = p[i] / FINE + ox, by = p[i + 1] / FINE + oy;
      const dx = bx - ax, dy = by - ay;
      seg.push(ax, ay, dx, dy, 1 / Math.max(1e-9, dx * dx + dy * dy));
    }
  }
  const S = new Float64Array(seg);
  const near = new Int32Array(W * H).fill(-1);
  const dist = new Float64Array(W * H).fill(1e18);
  const visit = (i: number, x: number, y: number, s: number) => {
    const px = x + 0.5 - S[s], py = y + 0.5 - S[s + 1];
    let u = (px * S[s + 2] + py * S[s + 3]) * S[s + 4];
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const ex = px - u * S[s + 2], ey = py - u * S[s + 3], d = ex * ex + ey * ey;
    if (d < dist[i]) { dist[i] = d; near[i] = s; }
  };
  for (let s = 0; s < S.length; s += 5) {
    const x0 = Math.max(0, Math.floor(Math.min(S[s], S[s] + S[s + 2]) - 1)), x1 = Math.min(W - 1, Math.ceil(Math.max(S[s], S[s] + S[s + 2]) + 1));
    const y0 = Math.max(0, Math.floor(Math.min(S[s + 1], S[s + 1] + S[s + 3]) - 1)), y1 = Math.min(H - 1, Math.ceil(Math.max(S[s + 1], S[s + 1] + S[s + 3]) + 1));
    // A long straight piece crosses a big box: only the texels beside it matter.
    const steep = Math.abs(S[s + 3]) > Math.abs(S[s + 2]);
    if (steep) for (let y = y0; y <= y1; y++) { const m = S[s] + S[s + 2] * Math.min(1, Math.max(0, (y + 0.5 - S[s + 1]) / S[s + 3])); for (let x = Math.max(x0, Math.floor(m) - 2); x <= Math.min(x1, Math.floor(m) + 2); x++) visit(y * W + x, x, y, s); }
    else for (let x = x0; x <= x1; x++) { const m = S[s + 1] + (S[s + 2] ? S[s + 3] * Math.min(1, Math.max(0, (x + 0.5 - S[s]) / S[s + 2])) : 0); for (let y = Math.max(y0, Math.floor(m) - 2); y <= Math.min(y1, Math.floor(m) + 2); y++) visit(y * W + x, x, y, s); }
  }
  const ask = (i: number, x: number, y: number, j: number) => { const s = near[j]; if (s >= 0 && s !== near[i]) visit(i, x, y, s); };
  for (let round = 0; round < 2; round++) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) { const i = y * W + x; if (x) ask(i, x, y, i - 1); if (y) { ask(i, x, y, i - W); if (x) ask(i, x, y, i - W - 1); if (x < W - 1) ask(i, x, y, i - W + 1); } }
      for (let x = W - 2; x >= 0; x--) ask(y * W + x, x, y, y * W + x + 1);
    }
    for (let y = H - 1; y >= 0; y--) {
      for (let x = W - 1; x >= 0; x--) { const i = y * W + x; if (x < W - 1) ask(i, x, y, i + 1); if (y < H - 1) { ask(i, x, y, i + W); if (x) ask(i, x, y, i + W - 1); if (x < W - 1) ask(i, x, y, i + W + 1); } }
      for (let x = 1; x < W; x++) ask(y * W + x, x, y, y * W + x - 1);
    }
  }

  /* 3. inside or outside: the bitmap knows, half a texel off at worst, where the sign hardly matters */
  const field = new Float32Array(W * H);
  const unit = 1 / grid;
  const cover = (x: number, y: number) => {
    const fx = (x + 0.5 - ox) * FINE - 0.5, fy = (y + 0.5 - oy) * FINE - 0.5;
    const ix = Math.floor(fx), iy = Math.floor(fy);
    if (ix < 0 || iy < 0 || ix >= cw - 1 || iy >= ch - 1) return 0;
    const a = fx - ix, b = fy - iy, i = iy * cw + ix;
    return (data[i] * (1 - a) + data[i + 1] * a) * (1 - b) + (data[i + cw] * (1 - a) + data[i + cw + 1] * a) * b;
  };
  let core = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, inside = cover(x, y) > 127.5, d = Math.sqrt(dist[i]) * unit;
    if (inside && d > core) core = d;
    field[i] = inside ? -d : d;
  }
  return { field, width: W, height: H, box: [(W / 2) * unit, (H / 2) * unit], ink, core, letters };
}
