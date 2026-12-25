import { graphemes, isCjk } from '../../core';

/** What the caller decides about the board. */
export interface FlapSetting {
  value: string; rows: number; cols: number; alphabet: string; align: 'left' | 'center' | 'right'; mark: 'auto' | 'cell' | 'row' | 'run' | 'none'; live: boolean;
}
/** Lines inside one string. A text field cannot hold a line break, so the board writes a bar. */
export const FLAP_BREAK = '|';
export const FLAP_BLANK = ' ';
const FLAP_ROWS = 8, FLAP_COLS = 28;

const flapLines = (s: string) => s.replace(/\r\n?|\n/g, FLAP_BREAK).split(FLAP_BREAK);
const flapDigits = 'A–Z 0–9 .:/-';

/** 'A–Z 0–9 .:/-' spelled out: a dash between two characters is a range, blanks only separate. */
export function flapLetters(spec: string): string[] {
  const out: string[] = [];
  const put = (c: string) => { if (c.trim() && c !== FLAP_BREAK && !out.includes(c)) out.push(c); };
  for (const part of (spec.trim() || flapDigits).split(/\s+/)) {
    const g = graphemes(part);
    for (let i = 0; i < g.length; i++) {
      if (/[-–]/.test(g[i + 1] ?? '') && g[i + 2] && g[i + 2].codePointAt(0)! > g[i].codePointAt(0)!) {
        const a = g[i].codePointAt(0)!, b = Math.min(g[i + 2].codePointAt(0)!, a + 60);
        for (let c = a; c <= b; c++) put(String.fromCodePoint(c));
        i += 2;
      } else put(g[i]);
    }
  }
  return out.slice(0, 90);
}

/** Leaves that fill a Chinese drum up, so that it has somewhere to come from. */
const flapHan = '上下中北南口土大小山左右日月木東水火西金';

/** The two drums a board is fitted with: the alphabet, and one for Chinese. Leaf 0 is blank on both. */
export function flapDrums(letters: string[], text: string): { latin: string[]; han: string[] } {
  const latin = [FLAP_BLANK, ...letters], han = new Set<string>();
  for (const ch of graphemes(text)) {
    if (!ch.trim() || ch === FLAP_BREAK || latin.includes(ch)) continue;
    if (isCjk(ch)) { han.add(ch); continue; }
    // An accented letter hangs right behind its plain one, anything else at the end.
    const at = latin.indexOf(ch.normalize('NFD')[0]);
    if (at > 0) latin.splice(at + 1, 0, ch);
    else latin.push(ch);
  }
  if (han.size) for (const ch of flapHan) if (!latin.includes(ch)) han.add(ch);
  return { latin, han: [FLAP_BLANK, ...[...han].sort((a, b) => a.codePointAt(0)! - b.codePointAt(0)!)] };
}

/** Write a line the way the drums can show it: capitals where there are no small letters. */
const flapCase = (s: string, letters: string[]) => graphemes(s.replace(/[\t\u3000]/g, ' ')).map((c) => {
  if (letters.includes(c)) return c;
  const up = c.toUpperCase();
  return graphemes(up).length === 1 && (letters.includes(up) || letters.includes(up.normalize('NFD')[0])) ? up : c;
});

/** One place on the board and the piece of the string that stands there. */
export interface FlapSeat { row: number; col: number; from: number; to: number }
export interface FlapPlace { cells: string[]; seats: FlapSeat[]; lines: string[][]; fits: boolean }

/** Break a text into rows of at most `cols`: words stay whole where they can, Chinese breaks anywhere. */
function flapWrap(text: string, cols: number): { ch: string; from: number }[][] {
  const rows: { ch: string; from: number }[][] = [];
  let at = 0;
  for (const line of text.split(FLAP_BREAK)) {
    let row: { ch: string; from: number }[] = [];
    const g = graphemes(line);
    const unit = (i: number) => { let n = i; if (isCjk(g[i])) return i + 1; while (n < g.length && g[n] !== ' ' && !isCjk(g[n])) n++; return n; };
    for (let i = 0; i < g.length;) {
      const end = g[i] === ' ' ? i + 1 : unit(i);
      if (row.length + end - i > cols && row.some((c) => c.ch !== ' ') && g[i] !== ' ') { rows.push(row); row = []; }
      for (; i < end; i++) {
        if (row.length >= cols) { rows.push(row); row = []; if (g[i] === ' ') { at += g[i].length; continue; } }
        row.push({ ch: g[i], from: at });
        at += g[i].length;
      }
    }
    rows.push(row);
    at += 1;
  }
  return rows;
}

export function flapPlace(text: string, cols: number, rows: number, align: string): FlapPlace {
  const cells = new Array<string>(cols * rows).fill(FLAP_BLANK), seats: FlapSeat[] = [];
  const all = flapWrap(text, cols);
  all.slice(0, rows).forEach((line, row) => {
    const free = cols - line.length, dx = align === 'left' ? 0 : align === 'right' ? free : free >> 1;
    line.forEach((c, i) => { cells[row * cols + dx + i] = c.ch; seats.push({ row, col: dx + i, from: c.from, to: c.from + c.ch.length }); });
  });
  return { cells, seats, lines: all.map((l) => l.map((c) => c.ch)), fits: all.length <= rows };
}

/** How many cells the text gets. `shape` = width / height of the stage counted in cells, for a board that chooses by itself. */
export function flapSize(o: FlapSetting, text: string, shape = 0): { cols: number; rows: number } {
  const lines = text.split(FLAP_BREAK).map((l) => graphemes(l).length);
  let cols = Math.round(o.cols);
  if (cols < 1) {
    const long = Math.min(FLAP_COLS, Math.max(1, ...lines));
    cols = o.live ? Math.max(12, long) : long;
    if (!o.live && shape) {
      // The wrapping that leaves the largest letters; the caller's own lines win a tie.
      const word = Math.min(long, Math.max(1, ...text.split(/[ |]/).map((w) => (graphemes(w).some(isCjk) ? 1 : graphemes(w).length))));
      let best = 0;
      for (let c = long; c >= word; c--) {
        const n = flapWrap(text, c).length, size = Math.min(shape / (c + 0.6), 1 / (n + 0.3)) * (c === long ? 1.25 : 1);
        if (size > best * 1.02 && (n <= FLAP_ROWS || c === long)) { best = size; cols = c; }
      }
    }
  }
  const rows = Math.round(o.rows) || Math.min(FLAP_ROWS, Math.max(1, flapWrap(text, cols).length));
  return { cols, rows };
}

/** What the board can show of what was typed, in the letters it has. This is the value. */
export function flapAccept(typed: string, o: FlapSetting): string {
  const letters = flapLetters(o.alphabet);
  const clean = flapLines(typed).map((l) => flapCase(l, letters).join('')).join(FLAP_BREAK);
  const { cols, rows } = flapSize({ ...o, rows: o.rows || (o.live ? Math.max(1, flapLines(o.value).length) : 0) }, flapLines(o.value).join(FLAP_BREAK));
  if (!o.live && !o.cols && !o.rows) return clean;
  const g = graphemes(clean);
  while (g.length && !flapPlace(g.join(''), cols, rows, 'left').fits) g.pop();
  return g.join('');
}
