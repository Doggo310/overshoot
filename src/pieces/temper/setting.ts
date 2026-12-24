import { distanceField, fontAt, graphemes, isCjk, measurer } from '../../core';

/** Slab around the word that its drawing takes in, on every side. */
export const TEMPER_PAD = 0.15;

/** The word as steel: where it is, how far every place is from an edge, and how much of it lies in each cell of the heat grid. */
export interface TemperWord {
  /** Distance to the outline (negative inside) and its direction, over `box`. World units: the short side of the stage is 1. */
  field: { data: Float32Array; width: number; height: number };
  /** Left, bottom, width, height. */
  box: [number, number, number, number];
  /** Share of each grid cell that is letter, how deep inside a stroke it is (0..1), and which letter it belongs to. */
  cover: Float32Array;
  deep: Float32Array;
  letter: Float32Array;
  units: number;
  /** Size of the type, and half the width of a usual stroke, in world units. */
  em: number;
  stroke: number;
}
export interface TemperGrid { nx: number; ny: number; cell: number; x0: number; y0: number }

/** Ways to set the text: as typed, by words, and on a tall stage letter under letter. */
function temperBreaks(said: string, tall: boolean): string[][] {
  const typed = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (typed.length !== 1) return [typed];
  const all = graphemes(typed[0]), loose = all.some(isCjk);
  const spaced = typed[0].includes(' ');
  const bits = spaced ? typed[0].split(/\s+/) : loose || (tall && all.length > 2 && all.length < 9) ? all : [typed[0]];
  // A word is only ever cut into equal parts.
  const whole = !spaced && !loose;
  const ways: string[][] = [];
  for (let rows = 1; rows <= Math.min(7, bits.length); rows++) {
    if (whole && bits.length % rows) continue;
    const total = bits.reduce((a, b) => a + graphemes(b).length, 0);
    const out: string[] = [];
    let i = 0, left = total;
    for (let r = 0; r < rows; r++) {
      const want = left / (rows - r), line: string[] = [];
      let n = 0;
      while (i < bits.length && (!line.length || (n + graphemes(bits[i]).length / 2 <= want && bits.length - i > rows - r - 1))) {
        n += graphemes(bits[i]).length;
        line.push(bits[i++]);
      }
      // Punctuation never begins a line.
      while (i < bits.length && /^[\p{P}]/u.test(bits[i])) { n++; line.push(bits[i++]); }
      left -= n;
      if (line.length) out.push(line.join(spaced ? ' ' : ''));
    }
    ways.push(out);
  }
  return ways;
}

export function temperWord(said: string, font: string, wide: number, tall: number, area: { width: number; height: number }, grid: TemperGrid): TemperWord {
  const PX = 200, pen = measurer(font, PX), GAP = 0.07 * PX;
  interface Row { chars: { ch: string; x: number }[]; left: number; width: number; up: number; down: number }
  const row = (line: string): Row => {
    const chars: Row['chars'] = [], all = graphemes(line);
    let x = 0;
    all.forEach((ch, i) => {
      if (ch.trim()) chars.push({ ch, x });
      x += i + 1 < all.length ? pen.measureText(ch + all[i + 1]).width - pen.measureText(all[i + 1]).width : pen.measureText(ch).width;
    });
    let left = 1e9, right = -1e9, up = -1e9, down = -1e9;
    for (const c of chars) {
      const m = pen.measureText(c.ch);
      left = Math.min(left, c.x - m.actualBoundingBoxLeft); right = Math.max(right, c.x + m.actualBoundingBoxRight);
      up = Math.max(up, m.actualBoundingBoxAscent); down = Math.max(down, m.actualBoundingBoxDescent);
    }
    return { chars, left, width: right - left, up, down };
  };
  let best = 0, setting: { row: Row; k: number; y: number }[] = [], high = 0;
  for (const way of temperBreaks(said, tall > wide * 1.15)) {
    const rows = way.map(row).filter((r) => r.chars.length && r.width > 1);
    if (!rows.length) continue;
    // Short lines are set larger, within reason, so that lines share both edges.
    const mean = Math.exp(rows.reduce((a, r) => a + Math.log(r.width), 0) / rows.length);
    // One letter to a line: then they share their height instead.
    const single = rows.length > 1 && rows.every((r) => r.chars.length === 1);
    const width = single ? Math.max(...rows.map((r) => r.width)) : Math.max(...rows.map((r) => r.width * Math.min(1.6, Math.max(0.62, mean / r.width))));
    let y = 0;
    const out = rows.map((r) => {
      const k = single ? 1 : Math.min(1.6, width / r.width), at = y + r.up * k;
      y = at + r.down * k + GAP * (0.6 + 0.4 * k);
      return { row: r, k, y: at };
    });
    y -= GAP * (0.6 + 0.4 * out[out.length - 1].k);
    const size = Math.min(area.width / width, area.height / y);
    if (size > best * (tall > wide ? 0.9 : 1.06)) { best = size; setting = out; high = y; }
  }
  const em = best ? best * PX * (setting.reduce((a, r) => a + r.k, 0) / setting.length) : 0.3;
  const w = Math.max(0.1, ...setting.map((r) => r.row.width * r.k)) * (best || 0.001), h = Math.max(0.1, high * best);
  const pad = TEMPER_PAD, mid = 0;
  const box: TemperWord['box'] = [-w / 2 - pad, mid - h / 2 - pad, w + pad * 2, h + pad * 2];
  const fine = Math.min(560, 1150 / box[2], 1150 / box[3]);
  const W = Math.max(8, Math.round(box[2] * fine)), H = Math.max(8, Math.round(box[3] * fine));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const spots: { x: number; y: number }[] = [];
  for (const { row: r, k, y } of setting) {
    const s = best * k, px = PX * s * fine;
    ctx.font = fontAt(font, px);
    for (const q of r.chars) {
      const x = -((r.width * s) / 2) + (q.x - r.left) * s, base = mid + h / 2 - y * best;
      ctx.fillText(q.ch, (x - box[0]) * fine, (box[1] + box[3] - base) * fine);
      spots.push({ x: x + (pen.measureText(q.ch).width * s) / 2, y: base + r.up * s * 0.5 });
    }
  }
  const rgba = ctx.getImageData(0, 0, W, H).data, ink = new Uint8ClampedArray(W * H);
  // Rows run upwards from here on, like everything in the world.
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) ink[(H - 1 - j) * W + i] = rgba[(j * W + i) * 4 + 3];
  const sd = distanceField({ data: ink, width: W, height: H });
  // The direction of a chamfer must not tremble with the pixels of the drawing: it is read from a softened copy.
  let soft: Float32Array = sd, spare: Float32Array = new Float32Array(W * H);
  for (const step of [1, W, 1, W]) {
    const reach = step * 2, from = soft;
    for (let i = 0; i < reach; i++) { spare[i] = from[i]; spare[W * H - 1 - i] = from[W * H - 1 - i]; }
    for (let i = reach, e = W * H - reach; i < e; i++) spare[i] = (from[i - reach] + from[i - step] + from[i] + from[i + step] + from[i + reach]) * 0.2;
    soft = spare;
    spare = from === sd ? new Float32Array(W * H) : from;
  }
  const data = new Float32Array(W * H * 4);
  let deepest = 1e-3, depth = 0, inked = 1;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const a = j * W + i, l = Math.max(i - 2, 0), r = Math.min(i + 2, W - 1), d = Math.max(j - 2, 0), u = Math.min(j + 2, H - 1);
    data[a * 4] = soft[a] / fine;
    data[a * 4 + 1] = (soft[j * W + r] - soft[j * W + l]) / 4;
    data[a * 4 + 2] = (soft[u * W + i] - soft[d * W + i]) / 4;
    if (sd[a] < 0) { depth -= sd[a]; inked++; if (-sd[a] > deepest) deepest = -sd[a]; }
  }
  const cells = grid.nx * grid.ny;
  const cover = new Float32Array(cells), deep = new Float32Array(cells), letter = new Float32Array(cells), count = new Float32Array(cells);
  for (let j = 0; j < H; j++) {
    const gy = Math.floor((box[1] + (j + 0.5) / fine - grid.y0) / grid.cell);
    if (gy < 0 || gy >= grid.ny) continue;
    for (let i = 0; i < W; i++) {
      const gx = Math.floor((box[0] + (i + 0.5) / fine - grid.x0) / grid.cell);
      if (gx < 0 || gx >= grid.nx) continue;
      const g = gy * grid.nx + gx, a = j * W + i;
      count[g]++;
      cover[g] += ink[a] / 255;
      deep[g] += Math.max(0, -sd[a]) / deepest;
    }
  }
  for (let g = 0; g < cells; g++) {
    if (!count[g]) continue;
    cover[g] /= count[g];
    deep[g] /= count[g];
    if (cover[g] <= 0) continue;
    const x = grid.x0 + ((g % grid.nx) + 0.5) * grid.cell, y = grid.y0 + (Math.floor(g / grid.nx) + 0.5) * grid.cell;
    let near = 1e9;
    spots.forEach((s, i) => { const d = Math.abs(s.x - x) + Math.abs(s.y - y) * 0.6; if (d < near) { near = d; letter[g] = i; } });
  }
  return { field: { data, width: W, height: H }, box, cover, deep, letter, units: Math.max(1, spots.length), em, stroke: Math.max(1, Math.min(deepest, (2 * depth) / inked)) / fine };
}
