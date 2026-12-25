import { clamp, graphemes, isCjk, rasterize, stream, type Raster } from '../../core';

/** One slab is 1 high. It falls about its lower front edge, towards the camera (+y). */
export const DOMINO_WIDE = 0.5;
/** Lane to lane. */
export const DOMINO_LANE = 0.545;
/** How steeply the camera looks down in the end, in radians. */
export const DOMINO_LOOK = 1.1;

/** Where every slab stands, which ones carry the word, and who can hit whom. */
export interface DominoField {
  count: number;
  /** Lower front edge. */
  x: Float32Array;
  y: Float32Array;
  yaw: Float32Array;
  /** 1 = part of the word: stands on a sprung hinge and gets up again. */
  word: Uint8Array;
  row: Uint16Array;
  /** Two slabs each one may hit, further towards the camera; -1 = nobody. */
  next: Int32Array;
  /** How many slabs the first row holds. */
  first: number;
  rows: number;
  lanes: number;
  /** Outline of the word on the floor, or of the whole block when there is no word. */
  box: [x0: number, y0: number, x1: number, y1: number];
  /** The first slab and the last row. */
  back: number;
  front: number;
  wide: number;
  glyphs: number;
}

export interface DominoLook { text: string; font: string; size: number; gap: number; seed: number }

interface Mark { ch: string; r: Raster | null; left: number; right: number; top: number; bottom: number; cjk: boolean }

const PX = 110;
function measure(ch: string, font: string): Mark {
  // A Chinese character has up to nine strokes on top of each other: a lighter cut keeps the rows between them open.
  const r = rasterize(ch, isCjk(ch) ? font.replace(/^\s*(bold|[6-9]00)\b/, '500') : font, PX, 1);
  let left = r.width, right = 0, top = r.height, bottom = 0;
  for (let y = 0; y < r.height; y++) for (let x = 0; x < r.width; x++) if (r.data[y * r.width + x] > 90) {
    if (x < left) left = x;
    if (x >= right) right = x + 1;
    if (y < top) top = y;
    if (y >= bottom) bottom = y + 1;
  }
  if (right <= left) return { ch, r: null, left: 0, right: PX * 0.25, top: 0, bottom: 0, cjk: false };
  return { ch, r, left, right, top: top - r.oy, bottom: bottom - r.oy, cjk: isCjk(ch) || right - left > PX * 0.8 };
}

/** How many separate strokes a line crosses, tiny ones and tiny gaps left out. */
function strokes(n: number, step: number, at: (k: number) => boolean) {
  let runs = 0, black = 0, white = 9;
  for (let k = 0; k < n; k++) {
    if (at(k)) { if (white >= step && black < step && ++black >= step) { runs++; white = 0; } else if (white < step) white = 0; }
    else { if (black < step) black = 0; if (++white >= step) black = 0; }
  }
  return runs;
}

/**
 * A letter on whole lanes and rows. From the camera a standing slab also covers the row behind it, so it is that picture,
 * not the plan on the floor, that has to come out like the letter: cells are flipped until nothing makes it any better.
 * What counts is the ink, and that every row and column still crosses as many strokes as it did: eyes and notches stay open.
 */
function dominoLetter(m: Mark, n: number, w: number) {
  const r = m.r!, wide = m.right - m.left, tall = (m.bottom - m.top) / n, Q = 4;
  const cover = new Float32Array(w * n), fine = new Uint8Array(w * Q * n * Q);
  for (let y = 0; y < n * Q; y++) for (let x = 0; x < w * Q; x++) {
    const px = Math.floor(m.left + ((x + 0.5) * wide) / (w * Q)), py = Math.floor(m.top + r.oy + ((y + 0.5) * tall) / Q);
    const v = py >= 0 && py < r.height && px >= 0 && px < r.width ? r.data[py * r.width + px] / 255 : 0;
    fine[y * w * Q + x] = v > 0.5 ? 1 : 0;
    cover[Math.floor(y / Q) * w + Math.floor(x / Q)] += v / (Q * Q);
  }
  const across = Array.from({ length: n }, (_, k) => strokes(w * Q, 2, (x) => !!fine[(k * Q + 2) * w * Q + x]));
  const down = Array.from({ length: w }, (_, c) => strokes(n * Q, 2, (y) => !!fine[y * w * Q + c * Q + 2]));
  const on = Uint8Array.from(cover, (v) => (v > 0.5 ? 1 : 0));
  const has = (y: number, x: number) => (y >= 0 && y < n && x >= 0 && x < w ? on[y * w + x] : 0);
  const seen = (y: number, x: number) => !!(has(y, x) || has(y + 1, x));
  const wrong = (y: number, x: number) => {
    const s = seen(y, x) ? 1 : 0, v = y < 0 ? 0 : cover[y * w + x];
    return (s - v) ** 2 * (y < 0 ? 0.8 : v > s ? 1.45 : 1);
  };
  const row = (y: number) => (y < 0 ? 0 : 0.5 * Math.abs(across[y] - strokes(w, 1, (x) => seen(y, x))));
  const column = (x: number) => 0.8 * Math.abs(down[x] - strokes(n, 1, (y) => seen(y, x)));
  const cost = (y: number, x: number) => {
    let sum = wrong(y, x) + wrong(y - 1, x) + row(y) + row(y - 1) + column(x);
    // Neighbours like to agree, and a slab counts for a little in itself, so that strokes stay solid.
    const me = has(y, x);
    for (const [b, a] of [[y, x - 1], [y, x + 1], [y - 1, x], [y + 1, x]]) if (has(b, a) !== me) sum += 0.055;
    return sum + (me ? 0 : 0.12 * cover[y * w + x]);
  };
  for (let turn = 0, more = true; more && turn < 12; turn++) {
    more = false;
    for (let k = 0; k < on.length; k++) {
      const y = Math.floor(k / w), x = k % w, was = cost(y, x);
      on[k] ^= 1;
      if (cost(y, x) < was - 1e-6) more = true; else on[k] ^= 1;
    }
  }
  if (!on.some(Boolean)) on[on.length - 1] = 1;
  let off = 0;
  for (let k = 0; k < on.length; k++) off += wrong(Math.floor(k / w), k % w);
  for (let y = 0; y < n; y++) off += row(y);
  for (let x = 0; x < w; x++) off += column(x);
  return { on, w, off: off / on.length };
}
/** Of three widths, the one the letter survives best. */
function dominoFit(m: Mark, n: number, wish: number) {
  let best: ReturnType<typeof dominoLetter> | null = null, least = 1e9;
  for (let w = Math.max(1, Math.round(wish - 0.75)); w <= Math.round(wish + 0.75); w++) {
    const it = dominoLetter(m, n, w), bad = it.off + 0.035 * Math.abs(w - wish);
    if (bad < least) { least = bad; best = it; }
  }
  return best!;
}

/** All the ways to break a text into n lines are too many: fill lines evenly instead. */
function broken(words: string[][], n: number): string[][] {
  const len = (w: string[]) => w.reduce((s, c) => s + (isCjk(c) ? 1.7 : 1), 0);
  const total = words.reduce((s, w) => s + len(w), 0);
  const lines: string[][] = [];
  let line: string[] = [], done = 0;
  words.forEach((w, k) => {
    const glue = line.length && !(isCjk(line[line.length - 1]) && isCjk(w[0]));
    if (line.length && lines.length < n - 1 && done + len(w) / 2 > (total * (lines.length + 1)) / n) { lines.push(line); line = [...w]; }
    else line = [...line, ...(glue ? [' '] : []), ...w];
    done += len(w);
    if (k === words.length - 1) lines.push(line);
  });
  return lines;
}

export function dominoField(o: DominoLook, width: number, height: number): DominoField {
  const next = stream(o.seed + 11), s = o.gap, P = DOMINO_LANE;
  /* ---- lines ---- */
  const paras = o.text.split('\n').map((p) => {
    const words: string[][] = [];
    for (const w of p.trim().split(/\s+/)) {
      let run: string[] = [];
      for (const c of graphemes(w)) {
        if (isCjk(c)) { if (run.length) words.push(run); run = []; words.push([c]); }
        else { run.push(c); if (run.length >= 12) { words.push(run); run = []; } }
      }
      if (run.length) words.push(run);
    }
    return words;
  }).filter((p) => p.length);
  const marks = new Map<string, Mark>();
  const mark = (c: string) => { let m = marks.get(c); if (!m) marks.set(c, (m = measure(c, o.font))); return m; };

  /* How thick a stroke of this face is: lanes are chosen so that it covers a whole number of them. */
  const runs: number[] = [];
  for (const m of new Set(paras.flat(2).map(mark))) if (m.r) for (let y = 0; y < m.r.height; y += 5) {
    let run = 0;
    for (let q = 0; q <= m.r.width; q++) { if (q < m.r.width && m.r.data[y * m.r.width + q] > 127) run++; else { if (run > 3) runs.push(run); run = 0; } }
  }
  const stem = runs.sort((a, b) => a - b)[Math.floor(runs.length * 0.4)] ?? PX * 0.2;

  type Line = { marks: Mark[]; cells: (Uint8Array | null)[]; from: number[]; widths: number[]; rows: number };
  const rowsBetween = 4, before = 3, after = 3, side = 2;
  const fits = new Map<string, { on: Uint8Array | null; w: number }>();
  const plan = (lines: string[][], tall: number, squeeze: number, draft: boolean) => {
    const all = lines.map((l) => l.map(mark));
    // One scale for the whole text: the tallest line decides.
    const reach = all.map((l) => [Math.min(...l.filter((m) => m.r).map((m) => m.top), 0), Math.max(...l.filter((m) => m.r).map((m) => m.bottom), -PX * 0.3)]);
    const most = Math.max(...reach.map(([a, b]) => b - a), 1);
    const perRow = most / tall, perLane = (perRow / s) * P / (Math.sin(DOMINO_LOOK) / squeeze);
    const out: Line[] = all.map((l, k) => {
      const [top, bottom] = reach[k], line: Line = { marks: l, cells: [], from: [], widths: [], rows: Math.max(1, Math.round((bottom - top) / perRow)) };
      for (const m of l) {
        // Its own ink is stretched onto whole rows and lanes: outer edges land on the grid.
        const from = Math.max(0, Math.round((m.top - top) / perRow)), n = Math.max(1, Math.round((m.bottom - top) / perRow) - from);
        const wish = (m.right - m.left) / perLane, key = `${m.ch} ${n} ${wish.toFixed(2)}`;
        let fit: { on: Uint8Array | null; w: number } | undefined = !m.r ? { on: null, w: 2 } : draft ? { on: null, w: Math.max(1, Math.round(wish)) } : fits.get(key);
        if (!fit) fits.set(key, (fit = dominoFit(m, n, wish)));
        line.cells.push(fit.on); line.from.push(from); line.widths.push(fit.w);
      }
      return line;
    });
    const lanes = Math.max(...out.map((l) => l.widths.reduce((a, b) => a + b, 0) + l.widths.length - 1));
    const rows = out.reduce((a, l) => a + l.rows, 0) + rowsBetween * (out.length - 1);
    // How large one slab would come out on the stage.
    const scale = Math.min((width * 0.92) / ((lanes + 2) * P), (height * 0.74) / ((rows + 1) * s * Math.sin(DOMINO_LOOK) + 0.6));
    return { out, lanes, rows, scale, tall, stem: stem / perLane };
  };
  let best: (ReturnType<typeof plan> & { squeeze: number; lines: string[][] }) | null = null;
  if (paras.length) {
    const cjk = paras.flat(2).some(isCjk);
    const count = paras.reduce((a, p) => a + p.length, 0);
    const signs = paras.flat(2).length, most = cjk ? (signs < 3 ? 2100 : 3000) : signs < 7 ? 1450 : signs < 13 ? 2200 : 2900;
    for (const tall of (cjk ? [28, 26, 24, 22, 20, 18, 16] : [16, 14, 13, 12, 11, 10]).map((v) => Math.max(cjk ? 15 : 9, Math.round(v / o.size)))) {
      for (let extra = 0; extra < Math.min(7, count); extra++) {
        const lines = paras.flatMap((p) => broken(p, Math.min(p.length, 1 + Math.round((extra * p.length) / Math.max(1, count - paras.length + 1)))));
        if (extra >= 1 && paras.length === 1 && lines.length < extra + 1) continue;
        for (const squeeze of [0.88, 0.94, 1, 1.07, 1.14, 1.22, 1.3, 1.38]) {
          const p = plan(lines, tall, squeeze, true);
          const wedge = Math.min(36, p.lanes + 2 * side);
          const slabs = (p.lanes + 2 * side) * (p.rows + before + after) + wedge * (p.lanes + 2 * side - wedge / 2);
          if (slabs > most) continue;
          // Bigger on the stage is better; more slabs in a letter and an unforced shape count too.
          const worth = (q: typeof p, z: number) => q.scale * q.tall ** 1.4 * (1 - Math.abs(z - 1) * 0.35) * (cjk ? 1 : (1 - 0.9 * Math.abs(Math.max(q.stem, 0.6) - Math.max(1, Math.round(q.stem)))) * (q.stem < 1.45 ? 0.8 : 1));
          if (!best || worth(p, squeeze) > worth(best, best.squeeze) * 1.02) best = Object.assign(p, { squeeze, lines });
        }
      }
    }
    if (!best) best = Object.assign(plan(paras.flatMap((p) => broken(p, Math.min(p.length, 4))), cjk ? 13 : 9, 1.18, true), { squeeze: 1.18, lines: paras.flatMap((p) => broken(p, Math.min(p.length, 4))) });
    best = Object.assign(plan(best.lines, best.tall, best.squeeze, false), { squeeze: best.squeeze, lines: best.lines });
  }

  /* ---- which cells the word covers ---- */
  const tallStage = height / width;
  const inner = best ? best.lanes : Math.round(20 / o.size), deep = best ? best.rows : Math.round(clamp(20 * tallStage, 12, 34) / o.size);
  const lanes = inner + 2 * side, rowsBlock = deep + before + after;
  const cell = new Uint8Array(lanes * rowsBlock);
  let glyphs = 0;
  if (best) {
    let r0 = before;
    for (const l of best.out) {
      const used = l.widths.reduce((a, b) => a + b, 0) + l.widths.length - 1;
      let c0 = side + Math.floor((inner - used) / 2);
      l.marks.forEach((_, k) => {
        const w = l.widths[k], on = l.cells[k];
        if (on) {
          glyphs++;
          on.forEach((v, q) => { if (v) cell[(r0 + l.from[k] + Math.floor(q / w)) * lanes + c0 + (q % w)] = 1; });
        }
        c0 += w + 1;
      });
      r0 += l.rows + rowsBetween;
    }
  }

  /* ---- slabs, far to near ---- */
  const wedge = Math.min(36, lanes - 1), rows = wedge + rowsBlock;
  const x: number[] = [], y: number[] = [], yaw: number[] = [], word: number[] = [], row: number[] = [];
  const at = new Map<number, number>(), key = (r: number, c: number) => r * 512 + c;
  for (let r = 0; r < rows; r++) {
    const n = r < wedge ? lanes - wedge + r : lanes, b = r - wedge;
    for (let c = 0; c < n; c++) {
      const own = b >= 0 && cell[b * lanes + c];
      // Room for the last one to lie down before a slab that will get up again.
      if (!own && b >= 0 && b + 1 < rowsBlock && cell[(b + 1) * lanes + c]) { next(); next(); next(); continue; }
      at.set(key(r, c), x.length);
      x.push((c - (n - 1) / 2) * P + (next() - 0.5) * 0.016);
      y.push(r * s + (next() - 0.5) * 0.07 * s);
      yaw.push((next() - 0.5) * 0.03);
      word.push(own ? 1 : 0);
      row.push(r);
    }
  }
  const count = x.length, link = new Int32Array(count * 2).fill(-1);
  for (const [k, i] of at) {
    const r = Math.floor(k / 512), c = k % 512;
    if (r < wedge) { link[i * 2] = at.get(key(r + 1, c)) ?? -1; link[i * 2 + 1] = at.get(key(r + 1, c + 1)) ?? -1; }
    else link[i * 2] = at.get(key(r + 1, c)) ?? at.get(key(r + 2, c)) ?? -1;
  }
  const mid = ((rows - 1) * s) / 2, near = (r: number) => (wedge + r) * s - mid;
  return {
    count, x: Float32Array.from(x), y: Float32Array.from(y, (v) => v - mid), yaw: Float32Array.from(yaw), word: Uint8Array.from(word), row: Uint16Array.from(row),
    next: link, first: lanes - wedge, rows, lanes,
    box: [-(inner / 2) * P, near(before) - 0.2, (inner / 2) * P, near(before + deep - 1)],
    back: -mid, front: mid, wide: lanes * P, glyphs,
  };
}
