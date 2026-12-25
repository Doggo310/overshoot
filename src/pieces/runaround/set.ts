import { fontAt, graphemes, isCjk } from '../../core';

/**
 * The compositor. Text is cut into units once (words, syllables that may be divided, single Chinese characters);
 * after that, setting a page is arithmetic on their widths, cheap enough to do again for every frame.
 */

/** What stands before a unit: a new paragraph, a word space, a place to divide, or nothing at all (between Chinese characters). */
export type RunaroundJoint = 'para' | 'space' | 'divide' | 'open';
export interface RunaroundUnit { s: string; chars: string[]; joint: RunaroundJoint; cjk: boolean }

const runaroundStart = /^[、。，．・：；？！）〕］｝〉》」』】〙”’…‥—～ー!),.:;?\]}%‰℃]/;
const runaroundEnd = /[（〔［｛〈《「『【〘“‘([{$£¥#]$/;
const runaroundVowel = /[aeiouy]/i;
const runaroundTails = /(?:tion|sion|ment|ness|less|ling|ture|ance|ence|able|ible|ing|ful|ly)s?$/i;
/** Letters that are one sound and must stay together. */
const runaroundPairs = /^(?:th|ch|sh|ph|gh|ck|wh|qu|gn|st|tr|dr|br|cr|gr|pr|fr|pl|bl|cl|gl|sl|fl)$/i;

/** Where a long Latin word may be divided. No dictionary: before a common ending, or between two consonants with a vowel on either side. */
export function runaroundDivide(word: string): string[] {
  if (word.includes('\u00ad')) return word.split('\u00ad').filter(Boolean);
  const core = /^[^A-Za-z]*([A-Za-z]+)[^A-Za-z]*$/.exec(word);
  if (!core || core[1].length < 9 || /[A-Z]/.test(core[1].slice(1))) return [word];
  const at0 = word.indexOf(core[1]), w = core[1], cuts = new Set<number>();
  const tail = runaroundTails.exec(w);
  if (tail && tail.index >= 4) cuts.add(tail.index);
  for (let i = 3; i <= w.length - 4; i++) {
    const [a, b, c, d] = [w[i - 2], w[i - 1], w[i], w[i + 1]];
    if (runaroundVowel.test(a) && !runaroundVowel.test(b) && !runaroundVowel.test(c) && runaroundVowel.test(d) && !runaroundPairs.test(b + c)) cuts.add(i);
  }
  const at = [...cuts].sort((p, q) => p - q).filter((c, i, all) => !i || c - all[i - 1] > 2).map((c) => c + at0);
  return [0, ...at].map((c, i) => word.slice(c, at[i] ?? word.length));
}

export function runaroundUnits(text: string): RunaroundUnit[] {
  const out: RunaroundUnit[] = [];
  const add = (s: string, joint: RunaroundJoint) => {
    const last = out[out.length - 1];
    // What may not begin or end a line is not a unit of its own.
    if (last && joint !== 'para' && joint !== 'space' && joint !== 'divide' && (runaroundStart.test(s) || runaroundEnd.test(last.s))) last.s += s;
    else out.push({ s, joint, chars: [], cjk: false });
  };
  for (const para of text.split(/\n+/)) {
    let joint: RunaroundJoint = 'para';
    for (const word of para.trim().split(/\s+/)) {
      if (!word) continue;
      let run = '';
      const flush = () => {
        if (!run) return;
        // A dash or a hyphen of its own lets the line go after it.
        run.split(/(?<=[\u2013\u2014/-])(?=.)/).forEach((part, i) => runaroundDivide(part).forEach((s, k) => { add(s, k ? 'divide' : i ? 'open' : joint); }));
        run = '';
        joint = 'open';
      };
      for (const ch of graphemes(word)) {
        if (isCjk(ch)) { flush(); add(ch, joint); joint = 'open'; } else run += ch;
      }
      flush();
      joint = 'space';
    }
  }
  for (const u of out) { u.chars = graphemes(u.s); u.cjk = isCjk(u.chars[0]); }
  return out;
}

/** Widths at one size, in px. */
export interface RunaroundType {
  size: number;
  units: RunaroundUnit[];
  w: Float64Array;
  /** How far the first and the last mark of a unit may stand out of the column. */
  left: Float64Array;
  right: Float64Array;
  /** Places of the letters inside a unit. */
  letters: number[][];
  hyphen: number;
  space: number;
  cap: number;
  x: number;
  descent: number;
}
const runaroundHang: Record<string, number> = { '.': 0.8, ',': 0.8, '-': 0.7, '’': 0.6, '”': 0.7, ':': 0.4, ';': 0.4, '—': 0.25, '–': 0.4, '“': 0.8, '‘': 0.8, '"': 0.7, '。': 0.5, '，': 0.5, '、': 0.5 };

export function runaroundMeasure(units: RunaroundUnit[], font: string, size: number, pen: CanvasRenderingContext2D): RunaroundType {
  pen.font = fontAt(font, size);
  const seen = new Map<string, number>();
  const wide = (s: string) => { let v = seen.get(s); if (v === undefined) seen.set(s, (v = pen.measureText(s).width)); return v; };
  const n = units.length, w = new Float64Array(n), left = new Float64Array(n), right = new Float64Array(n);
  const letters = units.map((u, i) => {
    let x = 0;
    const at = u.chars.map((ch, k) => { const p = x; x += k < u.chars.length - 1 ? wide(ch + u.chars[k + 1]) - wide(u.chars[k + 1]) : wide(ch); return p; });
    w[i] = x;
    const a = u.chars[0], b = u.chars[u.chars.length - 1];
    if (/[“‘"]/.test(a)) left[i] = wide(a) * runaroundHang[a];
    right[i] = /[“‘]/.test(b) ? 0 : wide(b) * (runaroundHang[b] ?? 0);
    return at;
  });
  const cap = pen.measureText('H').actualBoundingBoxAscent, x = pen.measureText('x').actualBoundingBoxAscent;
  return { size, units, w, left, right, letters, hyphen: wide('-'), space: Math.min(0.27, Math.max(0.2, wide(' ') / size)) * size, cap, x, descent: pen.measureText('p').actualBoundingBoxDescent };
}

export interface RunaroundGrid {
  cols: number;
  rows: number;
  spreads: number;
  colX: number[];
  colW: number;
  /** Baselines of one spread. */
  base: number[];
  lead: number;
  /** From the start of one line to the start of the next, along the line: the column and a little way round the corner. */
  turn: number;
}
/** Free pieces of one line in stage px, [from, to, from, to …]. */
export type RunaroundFree = (row: number, spread: number, from: number, to: number) => number[];

/** One page, set: for each unit its line, counted through all columns, its place on that line, and the room between its letters. */
export interface RunaroundPage { line: Float64Array; x: Float64Array; track: Float64Array; used: number }

/**
 * Set the whole text. Best fit line by line: earlier lines never depend on later ones, so what stands above the ball stays put.
 */
export function runaroundSet(type: RunaroundType, grid: RunaroundGrid, free: RunaroundFree): RunaroundPage {
  const { units, w, left, right, size, space, hyphen } = type, n = units.length;
  const lines = new Float64Array(n), xs = new Float64Array(n), track = new Float64Array(n);
  const least = size * 6.8, shrink = space * 0.22, total = grid.rows * grid.cols * grid.spreads;
  let i = 0, divided = 0, used = 0;
  for (let line = 0; i < n; line++) {
    const spread = Math.floor(line / (grid.rows * grid.cols)), col = Math.floor(line / grid.rows) % grid.cols, row = line % grid.rows;
    const x0 = grid.colX[col], over = line >= total;
    const gaps = over ? [x0, x0 + grid.colW] : free(row, spread, x0, x0 + grid.colW);
    for (let g = 0; g < gaps.length && i < n; g += 2) {
      const whole = gaps[g + 1] - gaps[g] > grid.colW - 0.5;
      const indent = units[i].joint === 'para' && i ? (units[i].cjk ? 2 : 1.15) * size : 0;
      const from = gaps[g] + indent - left[i], room = gaps[g + 1] - from;
      if (!whole && room < least) continue;
      let set = 0, gives = 0, spaces = 0, chars = 0, best = -1, cost = Infinity, spare = 0, stretch = 0, letters = 0, last = false, cut = false;
      for (let j = i; j < n; j++) {
        if (j > i) {
          const jt = units[j].joint;
          if (jt === 'para') break;
          if (jt === 'space') { set += space; gives += 1; spaces++; } else if (jt === 'open') {
            // A quarter space between Chinese and Latin.
            if (units[j].cjk !== units[j - 1].cjk) set += size * 0.12;
            gives += 0.4;
          }
        }
        set += w[j];
        chars += units[j].chars.length;
        const next = j + 1 < n ? units[j + 1].joint : 'para';
        const ends = next === 'para', div = next === 'divide';
        const need = set + (div ? hyphen * 0.4 : -right[j]), diff = room - need;
        if (diff < -spaces * shrink - 0.01) break;
        if (ends) { best = j; spare = Math.min(0, diff); stretch = gives; letters = chars; last = true; cut = false; break; }
        const r = diff < 0 ? diff / (spaces * shrink) : diff / (Math.max(gives, 0.25) * size * 0.3);
        const alone = j + 2 >= n || units[j + 2].joint === 'para' ? 1.6 : 0; // a last line of one word
        const c = r * r * (diff < 0 ? 0.5 : 1) + (div ? 0.5 + divided : 0) + alone;
        if (c <= cost) { cost = c; best = j; spare = diff; stretch = gives; letters = chars; last = false; cut = div; }
      }
      if (best < 0) { if (!whole) continue; best = i; spare = 0; stretch = 0; letters = 1; }
      // Mostly word space, and a hair between the letters.
      const hair = spare > 0 && !last && !units[i].cjk ? Math.min((spare * 0.3) / letters, size * 0.022) : 0;
      const each = stretch > 0 ? Math.min((spare - hair * letters) / stretch, size * 0.8) : 0; // looser than that, and it is better ragged
      let x = from - x0;
      for (let j = i; j <= best; j++) {
        if (j > i) {
          const jt = units[j].joint;
          if (jt === 'space') x += space + each;
          else if (jt === 'open') x += (units[j].cjk !== units[j - 1].cjk ? size * 0.12 : 0) + each * 0.4;
        }
        lines[j] = line;
        xs[j] = x;
        track[j] = hair;
        x += w[j] + hair * units[j].chars.length;
      }
      divided = cut ? divided + 0.6 : 0;
      i = best + 1;
      used = line + 1;
    }
  }
  return { line: lines, x: xs, track, used };
}
