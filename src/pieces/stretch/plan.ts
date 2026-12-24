import { graphemes, hash, type Key, type Score } from '../../core';

/** The choreography as data: which cells exist, how big they want to be after every hit, and when the hits fall. */
export interface StretchPlan {
  /** Characters, row by row. An empty string is a blank cell. */
  rows: string[][];
  /** Index of each row's first cell. */
  first: number[];
  cells: string[];
  /** What the grid wants after 0, 1, 2… hits. 0 = not there. The last state is the first one again. */
  states: StretchState[];
  /** When each hit lands, in beats. */
  beats: number[];
  /** Named hits: the one that turns the ground over, the slam, its aftershock, and the first of the way out. */
  flip: number;
  lock: number;
  after: number;
  leave: number;
}
export interface StretchState {
  /** One number per cell, relative within its row. */
  cols: number[];
  /** One number per row. */
  bands: number[];
  /** The cell that pushes. It owns the colour. */
  star: number;
  /** To be read at leisure: characters of a font stay away from their limits. */
  calm?: boolean;
}
interface StretchPlanSpec { text: string; perRow: number; contrast: number; seed: number }

const START = 1; // beats the first letter has the stage to itself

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

/** Give one of `n` shares `part` of the whole, and the others the same each. */
const favour = (n: number, star: number, part: number) => Array.from({ length: n }, (_, i) => (i === star ? (n > 1 ? (part / (1 - part)) * (n - 1) : 1) : 1));

export function planStretch({ text, perRow, contrast, seed }: StretchPlanSpec): StretchPlan {
  const rows = stretchRows(text, perRow);
  const R = rows.length;
  const cells = rows.flat();
  const first = rows.map((_, r) => rows.slice(0, r).reduce((n, row) => n + row.length, 0));
  /** What the favourite of `n` gets: an even share, or nearly everything. */
  const part = (n: number, most: number, greed = 1) => 1 / n + (most - 1 / n) * contrast * greed;

  const star = rows.map(() => 0); // the widest cell of each row
  const open = rows.map(() => 1); // how many cells of each row are on stage
  let band = 0; // the tallest row
  let seen = 1; // rows on stage
  const now = (greed = 1): StretchState => ({
    cols: rows.flatMap((row, r) => [...favour(open[r], star[r], part(open[r], 0.9, greed)), ...row.slice(open[r]).map(() => 0)]),
    bands: rows.map((_, r) => (r < seen ? favour(seen, band, part(seen, 0.9, greed))[r] : 0)),
    star: first[band] + star[band],
  });
  const alone = now();
  const states = [alone];
  const beats: number[] = [];
  const hit = (beat: number, s = now()) => { states.push(s); beats.push(beat); };

  // First bar: the row fills up. Every newcomer takes nearly all of it. A long row arrives in threes.
  let at = START;
  const n0 = rows[0].length, runs = Math.min(3, n0 - 1);
  for (let k = 1; k <= runs; k++) {
    open[0] = 1 + Math.round(((n0 - 1) * k) / runs);
    star[0] = open[0] - 1;
    hit(at);
    at += 0.5;
  }
  if (runs) at = Math.floor(at) + 1;
  // Second bar: the other rows push up from below, and the weight runs along them.
  rows.forEach((row, r) => {
    if (!r) return;
    const n = row.length;
    band = r;
    seen = r + 1;
    open[r] = n;
    states[states.length - 1].cols = now().cols; // still shut: let it come in with the right cells
    hit(at);
    const more = R === 2 ? (n > 2 ? [n >> 1, n - 1] : [n - 1]) : R === 3 && n > 1 ? [n - 1] : [];
    for (const [k, i] of more.entries()) { star[r] = i; hit((at += k ? 0.75 : 0.5), now(k ? 0.42 : 1)); } // the last one leaves the others some room: a breath
    at = R > 3 ? at + 0.5 : Math.floor(at) + 1;
  });
  // Third bar: back to the top row, and the ground turns over. A breath, not a rest: this pose is the hardest to read.
  band = 0;
  star[0] = Math.max(0, n0 - 2);
  hit((at = Math.ceil(at)));
  const flip = beats.length - 1;

  // The accent: the lock-up. One row stands tall, one cell in each row runs wide.
  const long = Math.max(...rows.map((r) => r.length));
  const even = rows.every((r) => r.length === long);
  const tall = even ? seed % R : rows.reduce((best, r, k) => (r.length < rows[best].length || (r.length === rows[best].length && hash(seed, k, 5) > hash(seed, best, 5)) ? k : best), 0);
  const wide = rows.map((r, k) => (k + seed) % r.length);
  const lead = Math.min(0.76, 1 - (R - 1) * 0.12); // many rows: each keeps enough height to be read
  const settle = (more: number, calm = true): StretchState => ({
    cols: rows.flatMap((row, r) => favour(row.length, wide[r], Math.min(0.9, part(row.length, r === tall ? 0.62 : 0.48) * more)).map((w, i) => (row[i] === '' ? 0.6 : w * (i === wide[r] ? 1 : 1 + contrast * 0.35 * (hash(seed, r, i) - 0.5))))),
    bands: favour(R, tall, Math.min(0.9, part(R, lead) * more)),
    star: first[tall] + wide[tall],
    calm,
  });
  hit((at += 1.5), settle(1.22, false)); // too far
  const lock = beats.length - 1;
  hit((at += 0.75), settle(1)); // and back into the pose that stays
  const after = beats.length - 1;

  // The way out: the first letter wants the stage back, asks once, and gets it.
  rows.forEach((_, r) => { star[r] = r ? wide[r] : 0; });
  hit((at += 4.75));
  const leave = beats.length - 1;
  hit(at + 0.75, { ...alone, cols: cells.map((_, i) => (i ? 0 : 1)) });
  return { rows, first, cells, states, beats, flip, lock, after, leave };
}

/** Longest time any seam lags behind the first one, in steps. */
export const STRETCH_LAGS = 4;

export function scoreStretch(p: StretchPlan, bpm: number, bounce: number): Score {
  const beat = 60 / bpm;
  const over = 0.02 + bounce * 0.12;
  const each = 0.026;
  const last = p.beats.length - 1;
  const time = (k: number) => p.beats[k] * beat;
  // A hit has to be over before the next one draws breath: whatever the pace, each takes its times from the rests around it.
  const rest = (k: number) => (k < 0 ? 1 : k > last ? 1 : k ? time(k) - time(k - 1) : time(0));
  const soft = (k: number) => k === p.after; // the aftershock is a recoil, not a blow
  /** Travel into hit k, the breath before it, and the way home after it. */
  const go = (k: number) => Math.min(soft(k) ? 0.16 : 0.07, rest(k) * 0.38);
  const wind = (k: number) => Math.min(0.09, rest(k) * 0.16);
  const start = (k: number) => time(k) - go(k) - wind(k);
  const home = (k: number) => Math.min(soft(k) ? 0.3 : 0.19, k < last ? start(k + 1) - time(k) : 1);
  // Every hit: a hint of the other way, four frames of travel, past the mark on the beat, home.
  const push: Key[] = [{ t: 0, v: 0, e: 'hold' }];
  const count: Key[] = [{ t: 0, v: 0, e: 'hold' }];
  const field: Key[] = [{ t: 0, v: 0, e: 'hold' }];
  const creep: Key[] = [{ t: 0, v: 0, e: 'linear' }];
  p.beats.forEach((_, k) => {
    const t = time(k), from = start(k), off = t - go(k), back = t + home(k);
    // The slam goes too far as a whole, and the aftershock brings it back: no second overshoot on top.
    const past = soft(k) || k === last || k === p.lock ? 0 : over;
    if (k) count.push({ t: from, v: k, e: 'hold' });
    push.push(
      { t: from, v: 0, e: [0.4, 0, 0.6, 1] },
      { t: off, v: soft(k) ? 0 : -0.035, e: soft(k) ? [0.4, 0, 0.3, 1] : [0.5, 0, 0.6, 1] },
      { t, v: 1 + past, e: [0.35, 0, 0.3, 1] },
      { t: back, v: 1, e: 'hold' },
    );
    if (k === p.lock || p.states[k + 1].star !== p.states[k].star) field.push({ t: t - go(k) * 0.65, v: k + 1, e: 'hold' });
    // Between hits nothing stands quite still.
    creep.push({ t: off - wind(k) / 2, v: k === p.leave ? 1 : k ? Math.min(1, rest(k) * 0.7) : 0, e: [0.4, 0, 0.6, 1] }, { t, v: 0, e: 'hold' }, { t: back, v: 0, e: soft(k) ? [0.3, 0, 0.6, 1] : 'linear' });
  });
  // Red is for pushing. During the rest nobody does.
  field.push({ t: time(p.flip) + beat * 0.75, v: -1, e: 'hold' });
  field.sort((a, b) => a.t - b.t);
  const slam = time(p.lock), hold = time(p.leave) - 0.2, flood = time(last), flip = time(p.flip);
  const end = flood + beat * 0.75;
  const heavy = 1.5;
  return {
    tracks: {
      count: { label: '第幾下', unit: '下', each, count: STRETCH_LAGS, keys: count },
      push: { label: '推擠', each, count: STRETCH_LAGS, keys: push },
      field: { label: '紅格', unit: '下', keys: field },
      flip: { label: '翻底', keys: [{ t: 0, v: 0, e: 'hold' }, { t: flip - 0.034, v: 1, e: 'hold' }, { t: slam - 0.034, v: 0 }] },
      heft: { label: '筆畫', unit: '×', keys: [
        { t: 0, v: heavy, e: [0.5, 0, 0.2, 1] }, { t: time(0) - 0.05, v: 1, e: 'hold' },
        { t: flip + 0.1, v: 1, e: [0.4, 0, 0.8, 1] }, { t: slam - 0.08, v: 0.82, e: [0.4, 0, 0.6, 1] }, { t: slam, v: 1.16, e: [0.3, 0, 0.3, 1] }, { t: time(p.after) + 0.2, v: 1, e: 'hold' },
        { t: flood - 0.075, v: 1, e: [0.5, 0, 0.2, 1] }, { t: flood + beat * 0.5, v: heavy },
      ] },
      creep: { label: '呼吸', keys: creep },
    },
    marks: [{ t: time(0), label: '進場' }, { t: flip, label: '翻底' }, { t: slam, label: '定版' }, { t: flood, label: '滿版' }],
    hold,
    end,
  };
}
