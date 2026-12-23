import { graphemes, hash, type Key, type Score } from '../../core';

/** The choreography as data: which cells exist, how big they want to be after every hit, and when the hits fall. */
export interface StretchPlan {
  /** Characters, row by row. An empty string is a blank cell. */
  rows: string[][];
  /** Index of each row's first cell. */
  first: number[];
  cells: string[];
  /** What the grid wants after 0, 1, 2… hits. 0 = not opened yet. */
  states: StretchState[];
  /** When each hit lands, in beats. */
  beats: number[];
  /** The hit everything slams into place with. Only the aftershock comes later. */
  lock: number;
  /** Where the poster creeps to while it holds. */
  drift: StretchState;
}
export interface StretchState {
  /** One number per cell, relative within its row. */
  cols: number[];
  /** One number per row. */
  bands: number[];
  /** The cell that owns the second colour. */
  star: number;
  /** To be read at leisure: no extreme proportions. */
  calm?: boolean;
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
    // A closing mark never starts a row.
    for (let k = 1; k < out.length; k++) while (out[k].length > 1 && /^[、。，．・：；？！）」』!,.:;?)%]$/.test(out[k][0])) out[k - 1].push(out[k].shift()!);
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
  const swell = 1 + contrast * 7; // the cell on stage against its neighbours
  const lift = 1 + contrast * 4; // the row on stage against the others

  const star = rows.map(() => 0); // the widest cell of each row
  const open = rows.map(() => 1); // how many cells of each row have opened
  let band = 0; // the tallest row
  let seen = 1; // rows opened
  const now = (): StretchState => ({
    cols: rows.flatMap((row, r) => row.map((_, i) => (i >= open[r] ? 0 : i === star[r] ? swell : 1))),
    bands: rows.map((_, r) => (r >= seen ? 0 : r === band ? lift : 1)),
    star: first[band] + star[band],
  });
  const states = [now()];
  const beats: number[] = [];
  const hit = (beat: number, s = now()) => { states.push(s); beats.push(beat); };

  // Act one: every hit pushes a new character, or the rest of a row, in from outside.
  let at = START;
  const busy = R > 3;
  const pace = R * 2 > 7 ? 0.5 : cells.length > 4 ? 0.75 : 1;
  rows.forEach((row, r) => {
    if (r > 0) {
      band = r;
      seen = r + 1;
      if (busy) open[r] = row.length;
      states[states.length - 1].cols = now().cols; // it is still shut: let it open with the right cells
      hit((at += pace));
    }
    if (row.length > 1 && !(busy && r > 0)) {
      open[r] = row.length;
      star[r] = row.length - 1;
      hit((at += pace));
    }
  });
  // Act two: the weight jumps to the other end of every row, then to another row. A rest. The slam.
  at = Math.ceil(at) + 1;
  rows.forEach((row, r) => { star[r] = r === band ? 0 : row.length - 1; });
  if (rows[band].length > 1 || R > 1) hit(at);
  if (R > 1) {
    band = (band + 1) % R;
    star[band] = Math.min(rows[band].length - 1, 1);
    hit(at + 1);
  }
  const slam = at + 2.5;

  // The lock-up: one row stands tall, one cell in each row runs wide.
  const long = Math.max(...rows.map((r) => r.length));
  const even = rows.every((r) => r.length === long);
  const tall = even ? seed % R : rows.reduce((best, r, k) => (r.length < rows[best].length || (r.length === rows[best].length && hash(seed, k, 5) > hash(seed, best, 5)) ? k : best), 0);
  const wide = rows.map((r, k) => (k + seed) % r.length);
  const settle = (more: number, rise: number, calm = true): StretchState => ({
    cols: rows.flatMap((row, r) => row.map((ch, i) => (ch === '' ? 0.6 : i === wide[r] ? 1 + contrast * 2.4 * more : 1 + contrast * 0.3 * hash(seed, r, i)))),
    bands: rows.map((_, r) => (r === tall ? 1 + contrast * 1.3 * rise : 1 + contrast * 0.2 * hash(seed, r, 9))),
    star: first[tall] + wide[tall],
    calm,
  });
  hit(slam, settle(1.8, 2, false)); // too far
  const lock = beats.length - 1;
  hit(slam + 1, settle(0.8, 0.7)); // the aftershock: it recoils into the pose that stays
  return { rows, first, cells, states, beats, lock, drift: settle(1.3, 1.05, false) };
}

/** Longest time any seam lags behind the first one, in steps. */
export const STRETCH_LAGS = 4;

export function scoreStretch(p: StretchPlan, bpm: number, swing: number, bounce: number): Score {
  const beat = 60 / bpm;
  // Swing leans on every half beat; quarters move along with it.
  const time = (b: number) => {
    const whole = Math.floor(b), f = b - whole, mid = 0.5 + swing / 6;
    return (whole + (f < 0.5 ? f * 2 * mid : mid + (f - 0.5) * 2 * (1 - mid))) * beat;
  };
  const go = time(START);
  const over = 0.03 + bounce * 0.12;
  const each = 0.04;
  // Every hit: pull back, travel, pass the mark on the beat, come home.
  const push: Key[] = [{ t: 0, v: 0, e: 'hold' }];
  const count: Key[] = [{ t: 0, v: 0, e: 'hold' }];
  const field: Key[] = [{ t: 0, v: 0, e: 'hold' }];
  p.beats.forEach((b, k) => {
    const t = time(b);
    const room = t - (k ? time(p.beats[k - 1]) : go);
    const s = Math.min(1, room / (0.3 + 0.17 + each * 2)); // at a very quick pace everything gets shorter
    const last = k === p.beats.length - 1;
    const small = last ? 0.6 : 1;
    if (k) count.push({ t: t - 0.3 * s, v: k, e: 'hold' });
    push.push(
      { t: t - 0.3 * s, v: 0, e: [0.3, 0, 0.6, 1] },
      { t: t - 0.22 * s, v: -0.09 * small, e: [0.5, 0, 0.5, 1] },
      { t, v: 1 + over, e: [0.45, 0, 0.5, 1] },
      { t: t + 0.17 * s, v: 1, e: 'hold' },
    );
    if (p.states[k + 1].star !== p.states[k].star) field.push({ t: t - 0.07 * s, v: k + 1, e: 'hold' });
  });
  const slam = time(p.beats[p.lock]);
  const after = time(p.beats[p.beats.length - 1]);
  const hold = after + Math.max(1.9, beat * 3.5);
  const shut = hold + 0.62;
  return {
    tracks: {
      wide: { label: '線長', keys: [{ t: 0, v: 1, e: [0.75, 0, 0.6, 1] }, { t: go - 0.24, v: 0.05, e: [0.4, 0, 0.6, 1] }, { t: go - 0.16, v: 0.03, e: [0.6, 0, 0.3, 1] }, { t: go + 0.04, v: 1 }] },
      tall: { label: '開口高', keys: [{ t: go - 0.13, v: 0, e: [0.6, 0, 0.35, 1] }, { t: go + 0.08, v: 1 + over * 0.6, e: [0.4, 0, 0.5, 1] }, { t: go + 0.22, v: 1, e: 'hold' }, { t: hold, v: 1, e: [0.4, 0, 0.5, 1] }, { t: hold + 0.1, v: 1.02, e: [0.7, 0, 0.7, 0.9] }, { t: hold + 0.32, v: 0.2, e: [0.2, 0.6, 0.4, 1] }, { t: hold + 0.42, v: 0.25, e: [0.6, 0, 0.8, 0.6] }, { t: shut, v: 0 }] },
      count: { label: '第幾下', unit: '下', each, count: STRETCH_LAGS, keys: count },
      push: { label: '推擠', each, count: STRETCH_LAGS, keys: push },
      field: { label: '色塊', unit: '下', keys: field },
      drift: { label: '呼吸', keys: [{ t: after + 0.1, v: 0, e: [0.3, 0, 0.5, 1] }, { t: hold + 0.1, v: 0.65 }] },
    },
    marks: [{ t: go, label: '打開' }, { t: slam, label: '定版' }, { t: after, label: '餘震' }, { t: hold + 0.32, label: '壓扁' }],
    hold,
    end: shut + 0.1,
  };
}
