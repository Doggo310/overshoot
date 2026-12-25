import { clamp, fontAt, graphemes, isCjk, layoutText, rasterize, smooth, trace } from '../../core';

/** Closed outlines as [x0, y0, x1, y1, …]. Counters run the other way round. */
export type NestLines = number[][];

/** One character, read once from the font. Lengths in em, origin at the left end of the baseline. */
export interface NestType {
  ch: string;
  lines: NestLines;
  hole: boolean[];
  /** Ink box: left, top, right, bottom. */
  box: [number, number, number, number];
  path: Path2D;
  /** A colour emoji has a silhouette but no ink of its own. */
  picture: boolean;
  /** Cut to measure: no longer the letter the font has. */
  cut?: boolean;
}
/** A character on its poster. The poster's centre is 0, 0; lengths in px of the stage. */
export interface NestLetter { type: NestType; x: number; y: number; size: number }

const NEST_TRACED = 1000;
const nestCase = new Map<string, NestType | null>();
const nestPicture = /\p{Emoji_Presentation}|\ufe0f|\u200d/u;

export function nestPath(lines: NestLines): Path2D {
  const p = new Path2D();
  for (const l of lines) {
    p.moveTo(l[0], l[1]);
    for (let i = 2; i < l.length; i += 2) p.lineTo(l[i], l[i + 1]);
    p.closePath();
  }
  return p;
}

export function nestType(ch: string, font: string): NestType | null {
  const key = `${font}|${ch}`;
  let hit = nestCase.get(key);
  if (hit === undefined) {
    if (nestCase.size > 300) nestCase.clear();
    const r = rasterize(ch, font, NEST_TRACED);
    const found = trace(r, 0.3).filter((o) => o.area > 12);
    const lines = found.map((o) => o.points.map((v, i) => (v - (i % 2 ? r.oy : r.ox)) / NEST_TRACED));
    const box: NestType['box'] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const l of lines) for (let i = 0; i < l.length; i++) {
      const k = i % 2;
      box[k] = Math.min(box[k], l[i]);
      box[k + 2] = Math.max(box[k + 2], l[i]);
    }
    hit = lines.length ? { ch, lines, hole: found.map((o) => o.hole), box, path: nestPath(lines), picture: nestPicture.test(ch) } : null;
    nestCase.set(key, hit);
  }
  return hit;
}
/** A face read from a stand-in, before the real one had arrived. */
export const nestForget = (font: string) => { for (const k of [...nestCase.keys()]) if (k.startsWith(`${font}|`)) nestCase.delete(k); };

/** The words, one per poster. A single word is nested in itself, on three grounds. */
export function nestWords(text: string): string[] {
  const words = text.split(/[,，、\n]+/).map((w) => w.trim()).filter(Boolean).slice(0, 8);
  if (!words.length) return ['', '', ''];
  return words.length === 1 ? [words[0], words[0], words[0]] : words;
}

/** Ways to break a word into rows, with what each break costs its legibility. */
function nestRows(word: string, tall: boolean): { rows: string[]; worth: number }[] {
  const units: string[] = [];
  let loose = true; // may be broken without cutting a Latin word
  for (const part of word.split(/\s+/)) {
    let first = true;
    for (const ch of graphemes(part)) {
      const last = units[units.length - 1] ?? '';
      const apart = isCjk(ch) || isCjk(graphemes(last).pop() ?? '');
      if (first || (apart && !/\p{P}/u.test(ch))) units.push((first && units.length ? ' ' : '') + ch);
      else units[units.length - 1] += ch;
      first = false;
    }
  }
  let bits = units;
  if (units.length === 1 && tall && graphemes(word).length > 2) { bits = graphemes(word); loose = false; }
  const out: { rows: string[]; worth: number }[] = [];
  const size = (s: string) => graphemes(s.trim()).length;
  for (let n = 1; n <= Math.min(6, bits.length); n++) {
    const rows: string[] = [];
    let i = 0, left = bits.reduce((a, b) => a + size(b), 0);
    for (let r = 0; r < n; r++) {
      let row = '';
      while (i < bits.length && (!row || (bits.length - i > n - r - 1 && size(row) + size(bits[i]) / 2 <= left / (n - r)))) row += bits[i++];
      left -= size(row);
      rows.push(row.trim());
    }
    if (i === bits.length) out.push({ rows, worth: n === 1 ? 1 : loose ? 0.8 : 0.7 });
  }
  return out;
}

/** How much of the box is ink, in slices across it: axis 0 cuts upright slices, axis 1 level ones. */
function nestInk(letters: readonly NestLines[], axis: 0 | 1, from: number, to: number): number[] {
  const N = 72, ink: number[] = [];
  for (let i = 0; i < N; i++) {
    const at = from + ((to - from) * (i + 0.5)) / N;
    let sum = 0;
    for (const lines of letters) {
      const cuts: number[] = [];
      for (const l of lines) for (let k = 0, j = l.length - 2; k < l.length; j = k, k += 2) {
        const p = l[j + axis], q = l[k + axis];
        if (p > at !== q > at) cuts.push(l[j + 1 - axis] + ((l[k + 1 - axis] - l[j + 1 - axis]) * (at - p)) / (q - p));
      }
      cuts.sort((x, y) => x - y);
      for (let k = 1; k < cuts.length; k += 2) sum += cuts[k] - cuts[k - 1];
    }
    ink.push(sum);
  }
  const most = Math.max(...ink, 1e-6);
  return ink.map((v) => v / most);
}

/** Air in each slice, without steps, so that a curve that runs across it stays a curve. */
function nestAir(ink: readonly number[]): number[] {
  const at = (i: number) => (1 - ink[clamp(i, 0, ink.length - 1)]) ** 1.4;
  return ink.map((_, i) => { let s = 0; for (let k = -6; k <= 6; k++) s += at(i + k) * (7 - Math.abs(k)); return 0.1 + (s / 49) * 0.9; });
}

/** Where each place goes when air gives way `k` times as much as ink does. */
function nestGive(air: readonly number[], from: number, to: number, k: number): (v: number) => number {
  const d = (to - from) / air.length, sum = [0];
  for (const a of air) sum.push(sum[sum.length - 1] + (1 + k * a) * d);
  return (v) => {
    const f = (v - from) / d, i = clamp(Math.floor(f), 0, air.length - 1);
    return from + sum[i] + (f - i) * (sum[i + 1] - sum[i]);
  };
}

const nestTotal = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
const nestMoved = (type: NestType, fx: (v: number) => number, fy: (v: number) => number): NestType => {
  const lines = type.lines.map((l) => l.map((v, i) => (i % 2 ? fy(v) : fx(v)))), [a, b, c, d] = type.box;
  return { ...type, lines, box: [fx(a), fy(b), fx(c), fy(d)], path: nestPath(lines), cut: true };
};

interface NestRow { letters: { type: NestType; x: number }[]; l: number; t: number; w: number; h: number }

const nestRow = (letters: NestRow['letters']): NestRow => {
  const l = Math.min(...letters.map((g) => g.x + g.type.box[0])), r = Math.max(...letters.map((g) => g.x + g.type.box[2]));
  const t = Math.min(...letters.map((g) => g.type.box[1])), b = Math.max(...letters.map((g) => g.type.box[3]));
  return { letters, l, t, w: r - l, h: b - t };
};

/**
 * Cut the letters to measure, as one draws a wider or a taller face: the counters give way, stems and bars keep their
 * weight. A stop stays round and a picture stays as it is; both only move along.
 */
function nestCut(row: NestRow, wide: number, high: number): NestRow {
  const stiff = (g: NestType) => g.picture || g.box[3] - g.box[1] < 0.34;
  let { letters } = row;
  if (wide > 1.002) {
    const air = letters.map(({ type: g }) => (stiff(g) ? null : nestAir(nestInk([g.lines], 0, g.box[0], g.box[2]))));
    const own = letters.map(({ type: g }, i) => (air[i] ? (nestTotal(air[i]!) / air[i]!.length) * (g.box[2] - g.box[0]) : 0));
    const gaps = letters.map((g, i) => (i ? g.x + g.type.box[0] - letters[i - 1].x - letters[i - 1].type.box[2] : 0));
    const slack = 0.3, k = (row.w * (wide - 1)) / Math.max(0.02, nestTotal(own) + slack * nestTotal(gaps.map((v) => Math.max(0, v))));
    let x = row.l;
    letters = letters.map(({ type: g }, i) => {
      x += gaps[i] + Math.max(0, gaps[i]) * slack * k;
      const type = air[i] ? nestMoved(g, nestGive(air[i]!, g.box[0], g.box[2], k), (v) => v) : g;
      const at = x - type.box[0];
      x = at + type.box[2];
      return { type, x: at };
    });
  }
  const solid = letters.filter((g) => !stiff(g.type)).map((g) => g.type.lines);
  if (high > 1.002 && solid.length) {
    // Shoulders and feet are drawn round: they keep their curve, the height comes from between them.
    const air = nestAir(nestInk(solid, 1, row.t, row.t + row.h)).map((a, i, all) => (0.35 + a) * smooth(0.12, 0.34, Math.min(i, all.length - 1 - i) / all.length));
    const k = (high - 1) / Math.max(0.02, nestTotal(air) / air.length);
    const f = nestGive(air, row.t, row.t + row.h, k);
    letters = letters.map(({ type, x }) => {
      const m = (type.box[1] + type.box[3]) / 2, low = m > row.t + row.h / 2 ? type.box[3] : type.box[1];
      return { x, type: nestMoved(type, (v) => v, stiff(type) ? (v) => v + f(low) - low : f) };
    });
  }
  return nestRow(letters);
}

/** The letter that takes in the next poster, and by how much its counter gives way for it, in em. */
export interface NestGuest { letter: number; by: number }

/** Set one word as a poster: as large as it goes, every row flush with both margins; what still stays free lies on one side. */
export function nestSet(word: string, font: string, width: number, height: number, size: number, fill: number, turn: number, host?: NestGuest): NestLetter[] {
  const edge = Math.min(width, height) * 0.055;
  const wide = (width - edge * 2) * size, high = (height - edge * 2) * size;
  let best: { score: number; set: NestRow[]; ems: number[]; gap: number; tall: number } | null = null;
  for (const { rows, worth } of nestRows(word, width < height * 0.95)) {
    const glyphs = rows.map((row) => layoutText(row, { font, size: 100, tracking: -0.018 }).glyphs
      .map((g) => ({ type: nestType(g.ch, font), x: g.x / 100 }))
      .filter((g): g is { type: NestType; x: number } => !!g.type)).filter((r) => r.length);
    if (!glyphs.length) continue;
    let seen = 0;
    const set = glyphs.map((row) => {
      const i = host ? host.letter - seen : -1;
      seen += row.length;
      if (!host || !row[i]) return nestRow(row);
      const own = nestRow([row[i]]), more = nestCut(own, 1 + host.by / own.w, 1);
      return nestRow(row.map((g, k) => (k === i ? more.letters[0] : k > i ? { ...g, x: g.x + more.w - own.w } : g)));
    });
    const least = Math.min(...set.map((r) => wide / r.w));
    let ems = set.map((r) => Math.min(wide / r.w, least * 1.7));
    let gap = 0.055 * Math.min(...ems.map((e, i) => e * set[i].h));
    let tall = nestTotal(set.map((r, i) => r.h * ems[i])) + gap * (set.length - 1);
    const fit = Math.min(1, high / tall);
    ems = ems.map((e) => e * fit);
    gap *= fit;
    tall *= fit;
    const score = Math.max(...set.map((r, i) => r.w * ems[i])) * tall * worth;
    if (!best || score > best.score) best = { score, set, ems, gap, tall };
  }
  if (!best) return [];
  const { ems, gap } = best, gaps = gap * (ems.length - 1);
  const stretch = (free: number, most: number) => 1 + (Math.min(most, Math.max(1, free)) - 1) * fill;
  const taller = stretch((high - gaps) / (best.tall - gaps), 1.6);
  const set = best.set.map((r, i) => nestCut(r, stretch(wide / (r.w * ems[i]), 1.34), taller));
  const broad = Math.max(...set.map((r, i) => r.w * ems[i])), tall = nestTotal(set.map((r, i) => r.h * ems[i])) + gaps;
  const spareX = width - edge * 2 - broad, spareY = height - edge * 2 - tall;
  const x = spareX > width * 0.05 ? (turn % 2 ? spareX / 2 : -spareX / 2) : 0;
  let y = -tall / 2 + (spareY > height * 0.05 ? (turn % 2 ? -spareY / 2 : spareY / 2) : 0);
  const letters: NestLetter[] = [];
  set.forEach((r, i) => {
    const e = ems[i], from = x + (turn % 2 ? broad / 2 - r.w * e : -broad / 2);
    for (const g of r.letters) letters.push({ type: g.type, x: from + (g.x - r.l) * e, y: y - r.t * e, size: e });
    y += r.h * e + gap;
  });
  return letters;
}

/** The font call for letters larger than the traced ones: there the browser's own curves are exact. */
export const nestFont = (font: string) => fontAt(font, 200);
export const nestLarge = (px: number) => px > NEST_TRACED * 0.85;
/** How far off the traced outline may be, in em. */
export const NEST_SLACK = 0.0005;
