import { distanceField, fontAt, graphemes, isCjk, layoutText, measurer, stream, type TextBlock } from '../../core';

/**
 * The word as birds know it: a place for each of them, and which way the side of its stroke lies.
 * Lengths are in half stage heights, y up, the middle of the stage at 0.
 */
export interface SwarmWord {
  count: number;
  /** Half the width of the stage. */
  wide: number;
  /** One place per bird: x, y. */
  seat: Float32Array;
  /** Wing span that fills the letters. */
  span: number;
  /** The map of the letters: distance to the edge (negative inside), `cols` by `rows` cells. */
  cols: number;
  rows: number;
  cell: number;
  edge: Float32Array;
  /** Towards the middle of the stroke, 1 long at the edge and 0 on its spine. */
  inX: Float32Array;
  inY: Float32Array;
  /** Where the middle of the word goes when it is turned (sine and cosine of the angle), so that both ends stay in the picture. */
  middle: (s: number, c: number) => number;
  left: number;
  top: number;
  /** How far a bird keeps from the edge of its letter, and how far the edge can be, in cells. */
  keep: number;
  deepest: number;
  glyphs: number;
}

/** Distance from the lens to the flock, in half stage heights: a long lens. */
export const SWARM_EYE = 4.6;
/** The word is laid out for its widest pose. */
const SWARM_TURNED = (19 * Math.PI) / 180;
/** Where the two ends of a turned word of this half width are seen. */
function swarmEnds(half: number, s: number, c: number) {
  return [(-half * c * SWARM_EYE) / (SWARM_EYE - half * s), (half * c * SWARM_EYE) / (SWARM_EYE + half * s)];
}
/** Width of a word that fills this sky when it is turned. */
function swarmFit(wide: number) {
  let half = wide;
  for (let i = 0; i < 8; i++) { const [a, b] = swarmEnds(half, Math.sin(SWARM_TURNED), Math.cos(SWARM_TURNED)); half *= (1.74 * wide) / (b - a); }
  return half * 2;
}

interface SwarmType { size: number; blocks: { block: TextBlock; x: number; y: number }[]; ring: number }

/** One size for all lines, as large as the sky allows; words go on lines of their own when the stage is tall. */
function swarmType(source: string, font: string, W: number, H: number): SwarmType {
  const text = source.trim(), P = 100;
  const none = { size: 0, blocks: [], ring: Math.min(W, H) * 0.3 };
  if (!text) return none;
  const given = text.split('\n').map((l) => l.trim()).filter(Boolean), ways: string[][] = [];
  if (given.length > 1) ways.push(given);
  else {
    const loose = graphemes(text).some(isCjk), parts = loose ? graphemes(text).filter((c) => c.trim()) : text.split(/\s+/);
    const total = parts.reduce((a, q) => a + graphemes(q).length, 0);
    for (let rows = 1; rows <= Math.min(6, parts.length); rows++) {
      const lines: string[] = [];
      let line: string[] = [], used = 0;
      parts.forEach((q, i) => {
        line.push(q);
        used += graphemes(q).length;
        if (lines.length < rows - 1 && (used >= (total * (lines.length + 1)) / rows - 0.5 || parts.length - 1 - i === rows - lines.length - 1)) { lines.push(line.join(loose ? '' : ' ')); line = []; }
      });
      if (line.length) lines.push(line.join(loose ? '' : ' '));
      ways.push(lines);
    }
  }
  const ctx = measurer(font, P);
  let best: SwarmType = none, most = 0;
  for (const lines of ways) {
    const set = lines.map((l) => {
      const block = layoutText(l, { font, size: P, tracking: 0.005 });
      measurer(font, P);
      // A flock has no use for wide word spaces.
      let tight = 0;
      for (const q of block.glyphs) { q.x -= tight; if (q.ch === ' ') tight += ctx.measureText(' ').width * 0.35; }
      let l0 = 1e9, r0 = -1e9, up = 0, down = 0;
      for (const q of block.glyphs) {
        const m = ctx.measureText(q.ch);
        l0 = Math.min(l0, q.x - m.actualBoundingBoxLeft); r0 = Math.max(r0, q.x + m.actualBoundingBoxRight);
        up = Math.max(up, m.actualBoundingBoxAscent); down = Math.max(down, m.actualBoundingBoxDescent);
      }
      return { block, l: l0, r: r0, up, down };
    }).filter((q) => q.r > q.l);
    if (!set.length) continue;
    const gap = P * 0.17, w = Math.max(...set.map((q) => q.r - q.l)), h = set.reduce((a, q) => a + q.up + q.down, 0) + gap * (set.length - 1);
    const k = Math.min(swarmFit(W / H) * H * 0.5 / w, (H * 0.6) / h);
    if (k <= most * (1 + 0.12 * (lines.length - 1))) continue;   // another line has to be worth it
    most = k;
    let y = -h / 2;
    best = { size: P * k, ring: 0, blocks: set.map((q) => { const at = { block: q.block, x: -(q.l + q.r) / 2, y: y + q.up }; y += q.up + q.down + gap; return at; }) };
  }
  return best;
}

/** Most of the sky lies above the horizon, so the word stands a little above the middle. */
export const SWARM_HIGH = 0.1;

export function swarmWord(text: string, font: string, W: number, H: number, want: number, size: number, seed: number): SwarmWord {
  const set = swarmType(text, font, W, H), unit = H / 2;
  const k = Math.min(1.25, 640 / Math.max(W, H)), cols = Math.ceil(W * k), rows = Math.ceil(H * k), cell = 1 / (k * unit);
  const c = document.createElement('canvas');
  c.width = cols; c.height = rows;
  const pen = c.getContext('2d', { willReadFrequently: true })!;
  pen.translate(cols / 2, rows / 2 - SWARM_HIGH * unit * k);
  if (set.ring) { pen.lineWidth = set.ring * k * 0.34; pen.beginPath(); pen.arc(0, 0, set.ring * k * 0.86, 0, 7); pen.stroke(); }
  else {
    pen.scale((k * set.size) / 100, (k * set.size) / 100);
    pen.font = fontAt(font, 100);
    for (const b of set.blocks) for (const q of b.block.glyphs) pen.fillText(q.ch, b.x + q.x, b.y);
  }
  const rgba = pen.getImageData(0, 0, cols, rows).data, data = new Uint8ClampedArray(cols * rows);
  let ink = 0;
  for (let i = 0; i < data.length; i++) { data[i] = rgba[i * 4 + 3]; ink += data[i] / 255; }
  const edge = distanceField({ data, width: cols, height: rows });

  /* depth inside the strokes, softened: its slope points away from the nearest side */
  let deep = Float32Array.from(edge, (d) => Math.max(0, -d)), swap = new Float32Array(deep.length);
  let most = 1;
  for (const d of deep) if (d > most) most = d;
  const r = Math.max(1, Math.round(Math.min(5, most * 0.4)));
  for (let pass = 0; pass < 2; pass++) for (const [step, line, long, count] of [[1, cols, cols, rows], [cols, 1, rows, cols]]) {
    for (let j = 0; j < count; j++) {
      let sum = 0;
      const from = j * line;
      for (let i = -r; i <= r; i++) sum += i >= 0 && i < long ? deep[from + i * step] : 0;
      for (let i = 0; i < long; i++) {
        swap[from + i * step] = sum / (2 * r + 1);
        sum += (i + r + 1 < long ? deep[from + (i + r + 1) * step] : 0) - (i - r >= 0 ? deep[from + (i - r) * step] : 0);
      }
    }
    [deep, swap] = [swap, deep];
  }
  const inX = new Float32Array(deep.length), inY = new Float32Array(deep.length);
  for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {
    const i = y * cols + x, gx = deep[i + 1] - deep[i - 1], gy = deep[i - cols] - deep[i + cols], l = Math.max(Math.hypot(gx, gy), 1);
    inX[i] = gx / l; inY[i] = gy / l;
  }

  /* as many birds as asked for, unless the letters are too small to hold them */
  const area = ink * cell * cell, small = 2.3 / unit;
  let count = Math.max(300, Math.min(want, Math.round((1.6 * area) / (0.3 * small * small))));
  let span = Math.sqrt((1.6 * area) / (0.3 * count)) * size;
  span = Math.min(Math.max(span, small), most * cell * 0.75);
  /* even places: a loose honeycomb over the ink, a wing away from the edge */
  const next = stream(seed + 5), keep = Math.min(span * 0.36, most * cell * 0.45) / cell;
  let list: number[] = [], pitch = Math.sqrt((ink * 1.1547) / count) * 0.94;
  for (let round = 0; round < 7; round++) {
    list = [];
    for (let row = 0, y = pitch * 0.3; y < rows; y += pitch * 0.866, row++) for (let x = (row & 1) * pitch * 0.5; x < cols; x += pitch) {
      const X = x + (next() - 0.5) * pitch * 0.75, Y = y + (next() - 0.5) * pitch * 0.75, i = Math.floor(Y) * cols + Math.floor(X);
      if (X >= 1 && Y >= 1 && X < cols - 1 && Y < rows - 1 && edge[i] < -keep) list.push(X, Y);
    }
    const n = list.length / 2;
    if (Math.abs(n / count - 1) < 0.03 || n < 2) break;
    pitch *= Math.sqrt(n / count);
  }
  if (list.length < 4) list = [cols / 2, rows / 2, cols / 2 + 1, rows / 2];
  count = list.length / 2;
  const seat = new Float32Array(count * 2), left = -(cols / 2) * cell, top = (rows / 2) * cell;
  for (let i = 0; i < count; i++) { seat[i * 2] = left + list[i * 2] * cell; seat[i * 2 + 1] = top - list[i * 2 + 1] * cell; }
  let half = 0.1;
  for (let i = 0; i < count; i++) half = Math.max(half, Math.abs(seat[i * 2]));
  const middle = (s: number, c: number) => { const [a, b] = swarmEnds(half, s, c); return -(a + b) / 2; };
  return { count, wide: W / H, seat, span, cols, rows, cell, edge, inX, inY, middle, left, top, keep, deepest: most, glyphs: set.blocks.reduce((a, b) => a + b.block.glyphs.length, 0) };
}
