import { graphemes, hash, type Key, type Score } from '../../core';

/** The poster as numbers: which cells exist, how big they want to be after every hit, and when the hits fall. */
export interface StretchPlan {
  /** Characters, row by row. An empty string is a blank cell. */
  rows: string[][];
  /** Index of each row's first cell. */
  first: number[];
  cells: string[];
  /** Cell widths after 0, 1, 2… moves of the upright seams (one number per cell, relative within its row). */
  cols: number[][];
  /** Row heights after 0, 1, 2… moves of the level seams. */
  bands: number[][];
  /** The cell that carries the second colour after 0, 1, 2… hits. */
  stars: number[];
  /** When each of those moves lands, in beats. */
  colBeats: number[];
  bandBeats: number[];
  starBeats: number[];
  /** Beat of the final lock-up. */
  lock: number;
  /** The widest cell of each row and the tallest row in the lock-up: they keep creeping while it holds. */
  wide: number[];
  tall: number;
}
interface StretchPlanSpec { text: string; perRow: number; contrast: number; seed: number }

const START = 1; // beats of line before the first cell opens

/** Lines as typed, or a near-square block when there is only one. */
function stretchRows(text: string, perRow: number): string[][] {
  const chars = (l: string) => graphemes(l).filter((c) => !/^\s*$/.test(c));
  const typed = text.split('\n').filter((l) => l.trim());
  // Words get a row each when they were typed on one line, or when their line is too long.
  const lines = typed.flatMap((l) => (typed.length === 1 || chars(l).length > 8 ? l.trim().split(/\s+/) : [l])).map(chars);
  const split = (line: string[], count: number) => {
    const out: string[][] = [];
    for (let k = 0, at = 0; k < count; k++) {
      const size = Math.ceil((line.length - at) / (count - k));
      out.push(line.slice(at, at + size));
      at += size;
    }
    return out;
  };
  if (!lines.length) return [['', '']];
  if (perRow > 0) return lines.flatMap((l) => split(l, Math.ceil(l.length / perRow)));
  if (lines.length === 1) {
    const line = lines[0];
    if (line.length === 1) return [[line[0], '']]; // a lone character gets an empty cell to push against
    return split(line, Math.max(1, Math.round(Math.sqrt(line.length / 1.3))));
  }
  return lines.flatMap((l) => split(l, Math.ceil(l.length / 8)));
}

export function planStretch({ text, perRow, contrast, seed }: StretchPlanSpec): StretchPlan {
  const rows = stretchRows(text, perRow);
  const R = rows.length;
  const cells = rows.flat();
  const first = rows.map((_, r) => rows.slice(0, r).reduce((n, row) => n + row.length, 0));
  const swell = 1 + contrast * 10; // the cell on stage against its neighbours
  const lift = 1 + contrast * 7; // the row on stage against the others

  const star = rows.map(() => 0); // the widest cell of each row
  const open = rows.map(() => 1); // how many cells of each row have opened
  let band = 0; // the tallest row
  let seen = 1; // rows opened
  const colsNow = () => rows.flatMap((row, r) => row.map((_, i) => (i >= open[r] ? 0 : i === star[r] ? swell : 1)));
  const bandsNow = () => rows.map((_, r) => (r >= seen ? 0 : r === band ? lift : 1));

  const cols = [colsNow()], bands = [bandsNow()], stars = [0];
  const colBeats: number[] = [], bandBeats: number[] = [], starBeats: number[] = [];
  const hit = (beat: number, what: 'cols' | 'bands' | 'both') => {
    if (what !== 'bands') { cols.push(colsNow()); colBeats.push(beat); }
    if (what !== 'cols') { bands.push(bandsNow()); bandBeats.push(beat); }
    const next = first[band] + star[band];
    if (next !== stars[stars.length - 1]) { stars.push(next); starBeats.push(beat); }
  };

  // Act one: every cell is opened from nothing by its own hit and takes the stage.
  let at = START;
  rows.forEach((row, r) => {
    const quick = R > 4;
    const groups = Math.min(row.length, quick ? 4 : 8);
    const phrase = quick ? row.map((_, k) => (k * 0.5) / groups) : groups === 5 ? [0, 0.25, 0.5, 0.75, 1.5] : groups > 3 ? row.map((_, k) => k * 0.25) : [0, 0.5, 1.5];
    for (let k = 0; k < groups; k++) {
      open[r] = Math.ceil((row.length * (k + 1)) / groups);
      star[r] = open[r] - 1;
      if (r > 0 && k === 0) { band = r; seen = r + 1; cols[cols.length - 1] = colsNow(); hit(at, 'bands'); } else if (k > 0) hit(at + phrase[k], 'cols');
    }
    at += quick ? 0.5 : groups === 1 ? 1.5 : 2;
  });
  // Act two: the seams of all rows, then the rows, then both; a stop; and everything slams into place.
  at = Math.ceil(at - (rows[R - 1].length < 3 ? 1 : 0));
  rows.forEach((row, r) => { star[r] = r % 2 ? 0 : row.length - 1; });
  if (star[band] === stars[stars.length - 1] - first[band]) star[band] = rows[band].length - 1 - star[band];
  hit(at, 'cols');
  if (R > 1) { band = (band + 1) % R; hit(at + 0.5, 'bands'); }
  rows.forEach((row, r) => { star[r] = (star[r] + 1) % row.length; });
  if (R > 2) band = (band + 1) % R;
  hit(at + 1.5, R > 2 ? 'both' : 'cols');
  const lock = at + 3;

  // The lock-up: long rows lie flat, one row stands tall, one cell in each row runs wide.
  const long = Math.max(...rows.map((r) => r.length));
  const even = rows.every((r) => r.length === long);
  const tall = even ? seed % R : rows.reduce((best, r, k) => (r.length < rows[best].length || (r.length === rows[best].length && hash(seed, k, 5) > hash(seed, best, 5)) ? k : best), 0);
  const wide = rows.map((r, k) => (k + seed) % r.length);
  const slim = /^[iIjl1.,:;!|'’、。，．・：；！]$/;
  cols.push(rows.flatMap((row, r) => row.map((ch, i) => (ch === '' ? 0.5 : (i === wide[r] ? 1 + contrast * 2.4 : 1 + contrast * 0.6 * hash(seed, r, i)) * (slim.test(ch) ? 0.6 : 1)))));
  bands.push(rows.map((row, r) => (r === tall ? 1 + contrast * 1.1 : (1 + contrast * 0.4 * hash(seed, r, 9)) * (!even && row.length === long ? 1 - contrast * 0.55 : 1))));
  colBeats.push(lock);
  bandBeats.push(lock);
  stars.push(first[tall] + wide[tall]);
  starBeats.push(lock);
  return { rows, first, cells, cols, bands, stars, colBeats, bandBeats, starBeats, lock, wide, tall };
}

export function scoreStretch(p: StretchPlan, bpm: number, swing: number): Score {
  const beat = 60 / bpm;
  // Swing leans on every half beat; quarters move along with it.
  const time = (b: number) => {
    const whole = Math.floor(b), f = b - whole, mid = 0.5 + swing / 6;
    return (whole + (f < 0.5 ? f * 2 * mid : mid + (f - 0.5) * 2 * (1 - mid))) * beat;
  };
  /** A staircase: each move sets off just before its beat and lands on it. */
  const steps = (beats: number[]): Key[] => {
    const keys: Key[] = [];
    beats.forEach((b, k) => {
      const t = time(b), from = Math.max(t - 0.1, k ? time(beats[k - 1]) + 0.005 : 0);
      keys.push({ t: from, v: k, e: [0.7, -0.35, 0.8, 0.5] }, { t, v: k + 1, e: 'hold' });
    });
    if (!keys.length) keys.push({ t: 0, v: 0 });
    return keys;
  };
  const go = time(START);
  const slam = time(p.lock);
  const hold = slam + Math.max(1.9, beat * 4);
  return {
    tracks: {
      wide: { label: '線長', keys: [{ t: 0, v: 1, e: [0.8, -0.12, 0.7, 1] }, { t: go * 0.66, v: 0.04, e: [0.5, 0, 0.6, 0.4] }, { t: go - 0.05, v: 0.03, e: [0.5, 0, 0.3, 1] }, { t: go + 0.07, v: 1 }] },
      tall: { label: '開口高', keys: [{ t: go - 0.03, v: 0, e: [0.5, 0, 0.6, 0.7] }, { t: go + 0.08, v: 1, e: [0.2, 0.7, 0.6, 1] }, { t: go + 0.15, v: 0.93, e: [0.4, 0, 0.5, 1] }, { t: go + 0.26, v: 1, e: 'hold' }, { t: hold, v: 1, e: [0.7, -0.05, 0.85, 0.5] }, { t: hold + beat * 0.5, v: 0.24, e: [0.15, 0.8, 0.3, 1] }, { t: hold + beat * 0.75, v: 0.3, e: [0.7, 0, 0.9, 0.5] }, { t: hold + beat * 1.5, v: 0 }] },
      cols: { label: '直縫', unit: '拍', keys: steps(p.colBeats) },
      bands: { label: '橫縫', unit: '拍', keys: steps(p.bandBeats) },
      field: { label: '色塊', unit: '格', keys: steps(p.starBeats) },
      drift: { label: '呼吸', keys: [{ t: slam + 0.3, v: 0, e: 'linear' }, { t: hold + beat, v: 1 }] },
    },
    marks: [{ t: go, label: '打開' }, { t: time(p.colBeats[p.colBeats.length - 2] ?? p.lock), label: '急停' }, { t: slam, label: '定版' }, { t: hold + beat * 0.5, label: '壓扁' }],
    hold,
    end: hold + beat * 1.5 + 0.12,
  };
}
