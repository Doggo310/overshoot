import { fontAt, graphemes, isCjk, layoutText, rasterize, trace } from '../../core';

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
}
/** A character on its poster. The poster's centre is 0, 0; lengths in px of the stage. */
export interface NestLetter { type: NestType; x: number; y: number; size: number }

const NEST_TRACED = 640;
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
    const found = trace(r, 0.12).filter((o) => o.area > 12);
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

/** Set one word as a poster: as large as it goes, every row flush with both margins, the block against one edge. */
export function nestSet(word: string, font: string, width: number, height: number, size: number, turn: number): NestLetter[] {
  const edge = Math.min(width, height) * 0.055;
  const wide = (width - edge * 2) * size, high = (height - edge * 2) * size;
  let best: { score: number; letters: NestLetter[]; w: number; h: number } | null = null;
  for (const { rows, worth } of nestRows(word, width < height * 0.95)) {
    const set = rows.map((row) => {
      const letters = layoutText(row, { font, size: 100, tracking: -0.018 }).glyphs
        .map((g) => ({ type: nestType(g.ch, font), x: g.x / 100 }))
        .filter((g): g is { type: NestType; x: number } => !!g.type);
      const l = Math.min(...letters.map((g) => g.x + g.type.box[0])), r = Math.max(...letters.map((g) => g.x + g.type.box[2]));
      const t = Math.min(...letters.map((g) => g.type.box[1])), b = Math.max(...letters.map((g) => g.type.box[3]));
      return { letters, l, t, w: r - l, h: b - t };
    }).filter((r) => r.letters.length);
    if (!set.length) continue;
    const least = Math.min(...set.map((r) => wide / r.w));
    let ems = set.map((r) => Math.min(wide / r.w, least * 1.7));
    const gap = 0.055 * Math.min(...ems.map((e, i) => e * set[i].h));
    let tall = set.reduce((s, r, i) => s + r.h * ems[i], gap * (set.length - 1));
    const fit = Math.min(1, high / tall);
    ems = ems.map((e) => e * fit);
    tall *= fit;
    const broad = Math.max(...set.map((r, i) => r.w * ems[i]));
    const score = broad * tall * worth;
    if (best && score <= best.score) continue;
    // What is left over lies on one side, not all round.
    const spareX = width - edge * 2 - broad, spareY = height - edge * 2 - tall;
    const x = spareX > width * 0.05 ? (turn % 2 ? spareX / 2 : -spareX / 2) : 0;
    let y = -tall / 2 + (spareY > height * 0.05 ? (turn % 2 ? -spareY / 2 : spareY / 2) : 0);
    const letters: NestLetter[] = [];
    set.forEach((r, i) => {
      const e = ems[i], own = r.w * e, from = x + (turn % 2 ? broad / 2 - own : -broad / 2);
      for (const g of r.letters) letters.push({ type: g.type, x: from + (g.x - r.l) * e, y: y - r.t * e, size: e });
      y += r.h * e + gap * fit;
    });
    best = { score, letters, w: broad, h: tall };
  }
  return best?.letters ?? [];
}

/** The font call for letters larger than the traced ones: there the browser's own curves are exact. */
export const nestFont = (font: string) => fontAt(font, 200);
export const nestLarge = (px: number) => px > NEST_TRACED * 0.85;
/** How far off the traced outline may be, in em. */
export const NEST_SLACK = 0.0005;
