import { clamp, distanceField, fontAt, graphemes, hash, isCjk, layoutText, mix, type TextBlock } from '../../core';

export const RING_MAX = 12;
export const RING_STRIPS = 14;
/** Columns of the polar table: how finely a full turn is stored. */
export const RING_TURN = 2048;
const RING_ROWS = 768;

/** One letter (or two, or a short text) set as large as the stage takes, and everything the shader wants to know about it. */
export interface RingGlyph {
  /** Distance to the edge and the direction of the nearest edge, four numbers per texel. World units, y down. */
  field: Float32Array;
  width: number;
  height: number;
  /** Centre and half size of the bitmap in the world. */
  box: [number, number, number, number];
  /** Middle of the ink and half its size. */
  ink: [number, number, number, number];
  cover: (x: number, y: number, soft: number) => number;
}

/** What is shown one after the other: words, up to four; a longer text stays together as one block. */
export function ringSteps(said: string): string[] {
  const words = said.split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  return words.length <= 4 && words.every((w) => graphemes(w).length <= 10) ? words : [words.join(' ')];
}

/** Ways of breaking a text into rows. Words stay whole; one long word may be cut when the stage is tall. */
function ringBreaks(said: string): { rows: string[]; cost: number }[] {
  const g = graphemes(said);
  if (!said.includes(' ')) {
    const cjk = g.some(isCjk);
    return [1, 2, 3, 4, 5].filter((n) => n === 1 || g.length >= n * (cjk ? 1 : 3)).map((n) => ({
      rows: Array.from({ length: n }, (_, i) => g.slice(Math.round((g.length * i) / n), Math.round((g.length * (i + 1)) / n)).join('')),
      cost: cjk ? 1 : 0.8 ** (n - 1),
    }));
  }
  const words = said.split(' ');
  return Array.from({ length: Math.min(8, words.length) }, (_, k) => {
    const rows: string[] = [];
    let i = 0;
    for (let r = 0; r <= k; r++) {
      const want = graphemes(words.slice(i).join(' ')).length / (k + 1 - r);
      let row = '';
      while (i < words.length && (!row || (words.length - i > k - r && graphemes(`${row} ${words[i]}`).length <= want + 1.5))) row = row ? `${row} ${words[i++]}` : words[i++];
      rows.push(row);
    }
    while (i < words.length) rows[k] += ` ${words[i++]}`;
    return { rows, cost: 1 };
  });
}

const RING_EM = 200;

/** Ink measured, not the font's box: the letter itself touches the margins. */
export function ringGlyph(said: string, font: string, half: readonly [number, number], centre: readonly [number, number], pixels: number): RingGlyph | null {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const margin = 0.075;
  let best: { rows: { block: TextBlock; left: number; width: number; y: number }[]; w: number; h: number; k: number } | null = null;
  let most = 0;
  for (const { rows: way, cost } of ringBreaks(said)) {
    ctx.font = fontAt(font, RING_EM);
    let h = 0;
    const rows = way.map((line, n) => {
      const block = layoutText(line, { font, size: RING_EM, tracking: -0.035 });
      let l = 1e9, r = -1e9, up = -1e9, down = -1e9;
      for (const q of block.glyphs) {
        const m = ctx.measureText(q.ch);
        l = Math.min(l, q.x - m.actualBoundingBoxLeft); r = Math.max(r, q.x + m.actualBoundingBoxRight);
        up = Math.max(up, m.actualBoundingBoxAscent); down = Math.max(down, m.actualBoundingBoxDescent);
      }
      const y = h + (n ? 0.07 * RING_EM : 0) + up;
      h = y + down;
      return { block, left: l, width: r - l, y };
    });
    if (rows.some((r) => !(r.width > 0)) || !(h > 0)) continue;
    const w = Math.max(...rows.map((r) => r.width));
    const k = Math.min((half[0] * 2 - margin * 2) / w, (half[1] * 2 - margin * 2) / h);
    if (k * cost > most) { most = k * cost; best = { rows, w, h, k }; }
  }
  if (!best) return null;
  const { rows, w, h, k } = best;
  const pad = 6;
  const f = Math.min(1080 / Math.max(w, h), Math.max(480 / Math.max(w, h), pixels * k));
  const width = Math.ceil(w * f) + pad * 2, height = Math.ceil(h * f) + pad * 2;
  c.width = width;
  c.height = height;
  for (const r of rows) {
    ctx.setTransform(f, 0, 0, f, pad + ((w - r.width) / 2 - r.left) * f, pad + r.y * f);
    ctx.font = fontAt(font, RING_EM);
    for (const g of r.block.glyphs) ctx.fillText(g.ch, g.x, 0);
  }
  const px = ctx.getImageData(0, 0, width, height).data;
  const data = new Uint8ClampedArray(width * height);
  let coloured = 0;
  for (let i = 0; i < data.length; i++) {
    // Type is drawn black. What comes out in colour is an emoji: its light parts become ink, its dark lines stay open.
    const light = Math.max(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
    data[i] = px[i * 4 + 3];
    if (light > 30) coloured++;
  }
  if (coloured > data.length / 50) for (let i = 0; i < data.length; i++) data[i] = data[i] * clamp((Math.max(px[i * 4], px[i * 4 + 1]) - 150) / 50);
  const d = distanceField({ data, width, height });
  const unit = k / f;
  const field = new Float32Array(width * height * 4);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      const gx = d[x < width - 1 ? i + 1 : i] - d[x ? i - 1 : i], gy = d[y < height - 1 ? i + width : i] - d[y ? i - width : i];
      const n = Math.hypot(gx, gy) || 1;
      field[i * 4] = d[i] * unit;
      field[i * 4 + 1] = gx / n;
      field[i * 4 + 2] = gy / n;
    }
  }
  // Where the stage has room to spare, the letter moves over and the rings get the middle.
  const ink: [number, number] = [(w * k) / 2, (h * k) / 2];
  const over = [0, 1].map((a) => { const room = Math.max(0, half[a] - margin - ink[a]); return clamp(-centre[a] * ink[a] * 0.6, -room, room); });
  const box: RingGlyph['box'] = [over[0], over[1], (width / 2) * unit, (height / 2) * unit];
  return {
    field, width, height, box, ink: [over[0], over[1], ink[0], ink[1]],
    cover(x, y, soft) {
      const u = (x - box[0] + box[2]) / unit - 0.5, v = (y - box[1] + box[3]) / unit - 0.5;
      if (u < 0 || v < 0 || u >= width - 1 || v >= height - 1) return 0;
      const a = u | 0, b = v | 0, i = b * width + a, p = u - a, q = v - b;
      return clamp(0.5 - ((d[i] * (1 - p) + d[i + 1] * p) * (1 - q) + (d[i + width] * (1 - p) + d[i + width + 1] * p) * q) * unit / soft);
    },
  };
}

/** The cut: where the rings lie, how far each is turned away, who turns with whom. */
export interface RingCut {
  centre: [number, number];
  /** Radii, from 0 to the outside; ring i lies between edge[i] and edge[i + 1]. */
  edge: Float32Array;
  count: number;
  /** How far each ring is turned in the first frame, radians. */
  away: number[];
  /** 0 = heavy, 1 = middle, 2 = light, 3 = the red one. */
  voice: number[];
  /** When within its voice, in units of the track's own stagger. */
  turn: number[];
  red: number;
  /** Running sum of ink along every circle, for motion blur of any length in two look-ups. */
  sums: Float32Array;
  rows: number;
}

export function ringCut(g: RingGlyph, o: { rings: number; uneven: number; cx: number; cy: number; seed: number; half: readonly [number, number] }): RingCut {
  const n = clamp(Math.round(o.rings), 3, RING_MAX);
  const centre: [number, number] = [g.ink[0] + o.cx * g.ink[2], g.ink[1] + o.cy * g.ink[3]];
  // As far as there is ink.
  let far = 0;
  for (let y = 0; y < g.height; y += 2) for (let x = 0; x < g.width; x += 2) {
    if (g.field[(y * g.width + x) * 4] < 0) far = Math.max(far, Math.hypot(((x + 0.5) / g.width * 2 - 1) * g.box[2] + g.box[0] - centre[0], ((y + 0.5) / g.height * 2 - 1) * g.box[3] + g.box[1] - centre[1]));
  }
  far = Math.max(0.1, far * 1.004);
  // Broad and narrow take turns, never by the same amount.
  const wide = Array.from({ length: n }, (_, i) => Math.exp(o.uneven * ((i % 2 ? -1 : 1) * (0.45 + 0.75 * hash(i, o.seed, 3)) + 0.5 * (hash(i, o.seed, 4) - 0.5))) * (i ? 1 : 1.25));
  const all = wide.reduce((a, b) => a + b, 0);
  const edge = new Float32Array(RING_MAX + 1).fill(1e3);
  edge[0] = 0;
  for (let i = 0, s = 0; i < n; i++) edge[i + 1] = ((s += wide[i]) / all) * far;

  const rows = RING_ROWS, sums = new Float32Array(rows * (RING_TURN + 1));
  const inkOf = new Array<number>(n).fill(0), roomOf = new Array<number>(n).fill(1e-6);
  for (let j = 0; j < rows; j++) {
    const r = ((j + 0.5) / rows) * far, soft = Math.max((r * Math.PI * 2) / RING_TURN, far / rows);
    let ring = 0;
    while (ring < n - 1 && r > edge[ring + 1]) ring++;
    let s = 0;
    for (let i = 0; i < RING_TURN; i++) {
      const a = ((i + 0.5) / RING_TURN) * Math.PI * 2;
      s += g.cover(centre[0] + Math.cos(a) * r, centre[1] + Math.sin(a) * r, soft);
      sums[j * (RING_TURN + 1) + i + 1] = s;
    }
    inkOf[ring] += s * r;
    roomOf[ring] += RING_TURN * r;
  }
  // The red one has something to show, but is no closed ring; never the disc in the middle, never the rim.
  const show = (i: number) => { const full = inkOf[i] / roomOf[i]; return inkOf[i] * (1 - full) ** 1.3; };
  let red = Math.min(1, n - 1);
  for (let i = 1; i < n - 1; i++) if (show(i) > show(red)) red = i;

  const voice: number[] = [], turn: number[] = [];
  const others = Array.from({ length: n }, (_, i) => i).filter((i) => i !== red);
  const away = ringAway({ centre, edge, count: n, sums, rows, red }, o.half, o.seed);
  for (let i = 0; i < n; i++) {
    const k = others.indexOf(i), third = Math.min(2, Math.floor((k / others.length) * 3));
    voice.push(i === red ? 3 : 2 - third);
    turn.push(0);
  }
  for (let v = 0; v < 3; v++) {
    const mine = others.filter((i) => voice[i] === v);
    // The rim goes first among the heavy; elsewhere the order is mixed. The rests between them are unequal.
    mine.sort((a, b) => (v === 0 ? b - a : hash(a, o.seed, 7) - hash(b, o.seed, 7)));
    mine.forEach((i, k) => { turn[i] = [0, 1, 1.55, 2.6][k] ?? k; });
  }
  return { centre, edge, count: n, away, voice, turn, red, sums, rows };
}

/**
 * The first picture. Each ring is turned to where its ink stays on the stage, lands where the stage is still empty,
 * and does not run on into its neighbour's: from the rim inwards, best place first, the seed deciding between good ones.
 */
function ringAway(c: Pick<RingCut, 'centre' | 'edge' | 'count' | 'sums' | 'rows' | 'red'>, half: readonly [number, number], seed: number): number[] {
  const n = c.count, far = c.edge[n], bins = 96, cells = 6;
  const taken = new Float32Array(cells * cells);
  const row = (r: number) => clamp(Math.floor((r / far) * c.rows), 0, c.rows - 1) * (RING_TURN + 1);
  const part = (r: number, b: number) => { const at = row(r), k = RING_TURN / bins; return (c.sums[at + (b + 1) * k] - c.sums[at + b * k]) / k; };
  const away = new Array<number>(n).fill(0);
  let outer: number[] | null = null; // ink of the ring outside this one, along the shared edge
  for (let i = n - 1; i >= 0; i--) {
    const radii = [0.17, 0.5, 0.83].map((f) => mix(c.edge[i], c.edge[i + 1], f));
    const ink = radii.map((r) => Array.from({ length: bins }, (_, b) => part(r, b)));
    const edgeInk = Array.from({ length: bins }, (_, b) => part(c.edge[i + 1] - 1.5 * (far / c.rows), b));
    const all = ink.reduce((a, l, k) => a + l.reduce((x, y) => x + y, 0) * radii[k], 0) || 1;
    let best = -1e9;
    for (let q = 10; q <= bins - 10; q++) {
      let seen = 0, fresh = 0, meet = 0, joint = 0;
      ink.forEach((l, k) => l.forEach((v, b) => {
        if (!v) return;
        const a = ((b + q + 0.5) / bins) * Math.PI * 2;
        const u = (c.centre[0] + Math.cos(a) * radii[k] + half[0]) / (2 * half[0]), w = (c.centre[1] + Math.sin(a) * radii[k] + half[1]) / (2 * half[1]);
        if (u < 0 || w < 0 || u >= 1 || w >= 1) return;
        seen += v * radii[k];
        fresh += (v * radii[k]) / (1 + taken[Math.floor(w * cells) * cells + Math.floor(u * cells)]);
      }));
      if (outer) for (let b = 0; b < bins; b++) { const v = edgeInk[(b - q + bins) % bins], w = outer[b]; meet += v * w; joint += Math.min(1, v + w); }
      const value = ((i === c.red ? 2.4 : 0.9) * seen + 1.1 * fresh) / all - 0.8 * (joint ? meet / joint : 0) + 0.5 * hash(q, seed, 31 + i);
      if (value > best) { best = value; away[i] = q; }
    }
    const q = away[i];
    ink.forEach((l, k) => l.forEach((v, b) => {
      const a = ((b + q + 0.5) / bins) * Math.PI * 2;
      const u = Math.floor(((c.centre[0] + Math.cos(a) * radii[k] + half[0]) / (2 * half[0])) * cells), w = Math.floor(((c.centre[1] + Math.sin(a) * radii[k] + half[1]) / (2 * half[1])) * cells);
      if (u >= 0 && w >= 0 && u < cells && w < cells) taken[w * cells + u] += (v * radii[k] * (c.edge[i + 1] - c.edge[i]) * 12) / bins / (half[0] * half[1]);
    }));
    const inner = Array.from({ length: bins }, (_, b) => part(c.edge[i] + 1.5 * (far / c.rows), b));
    outer = Array.from({ length: bins }, (_, b) => inner[(b - q + bins) % bins]);
    away[i] = ((q > bins / 2 ? q - bins : q) / bins) * Math.PI * 2;
  }
  return away;
}

/** The other cut: straight strips, each a drawer with this picture in one half and the next one in the other. */
export interface RingStrips {
  count: number;
  /** Direction the drawers run in. */
  dir: [number, number];
  cut: Float32Array;
  /** Which way, how far it is pulled at first, and when. */
  side: number[];
  give: number[];
  turn: number[];
  /** From the middle of one picture to the middle of the next, and to where the one ends and the other begins. */
  reach: number;
  joint: number;
}

export function ringStrips(half: readonly [number, number], count: number, seed: number): RingStrips {
  const n = clamp(Math.round(count), 3, RING_STRIPS);
  const a = (half[0] > half[1] * 1.15 ? -64 : -28) * (Math.PI / 180);
  const dir: [number, number] = [Math.cos(a), Math.sin(a)];
  const across = Math.abs(dir[1]) * half[0] + Math.abs(dir[0]) * half[1], along = Math.abs(dir[0]) * half[0] + Math.abs(dir[1]) * half[1];
  const wide = Array.from({ length: n }, (_, i) => 0.55 + 1.1 * hash(i, seed, 21));
  const all = wide.reduce((x, y) => x + y, 0);
  const cut = new Float32Array(RING_STRIPS + 1).fill(1e3);
  cut[0] = -across - 0.02;
  for (let i = 0, s = 0; i < n; i++) cut[i + 1] = i === n - 1 ? across + 0.02 : -across + ((s += wide[i]) / all) * across * 2;
  const order = Array.from({ length: n }, (_, i) => i).sort((x, y) => hash(x, seed, 22) - hash(y, seed, 22));
  const side: number[] = [], give: number[] = [], turn: number[] = [];
  let way = 1;
  for (let i = 0; i < n; i++) {
    if (hash(i, seed, 23) > 0.18) way = -way;
    side.push(way);
    give.push(0.35 + 1.1 * hash(i, seed, 24));
    turn.push((order.indexOf(i) / Math.max(1, n - 1)) ** 1.5);
  }
  return { count: n, dir, cut, side, give, turn, joint: along + 0.03, reach: along * 2 + 0.55 };
}
