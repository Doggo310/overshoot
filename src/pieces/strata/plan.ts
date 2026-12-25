import { at, curves, mix, type Score } from '../../core';

/** The most sheets the shader has room for. */
export const STRATA_MAX = 20;

export interface StrataTiming { sheets: number; stiff: number }

const STRATA_SUNK = 3.6; // how many sheets deep the letters lie on the first page: deep enough for a shadow one sees from afar

/**
 * The letters lie sunk in the page. Quiet, one sheet gives, three more, then all the rest in one go; a silence on the white
 * floor; red. Then the pit shuts, ring by ring from below, until every sheet stands at the edge of the letters and
 * they are a shaft; the floor closes and comes up, to where it all began.
 */
export function strataScore(o: StrataTiming): Score {
  const n = o.sheets, at1 = (k: number) => k / n;
  const first = 0.74, second = 1.14, run = 1.42, down = 2.26 + n * 0.012;
  const red = down + 0.42, calm = red + 0.62, hold = calm + 2.05;
  const shut = hold + 0.08, each = 0.42 / (n - 1), one = 0.36, tight = shut + 0.42 + one, lid = tight + 0.36, rise = lid + 0.17, end = rise + 0.74;
  return {
    tracks: {
      loose: { label: '字塊深度', unit: '張', count: 1, keys: [
        { t: 0, v: STRATA_SUNK, e: [0.5, 0, 0.6, 1] }, { t: first - 0.12, v: STRATA_SUNK - 0.9, e: curves.gather }, { t: first, v: STRATA_SUNK - 0.6, e: 'hold' }, { t: run, v: STRATA_SUNK - 0.6, e: [0.4, 0, 0.6, 1] }, { t: down, v: 0 },
      ] },
      dig: { label: '挖到第幾張', count: 1, keys: [
        { t: first - 0.02, v: 0, e: 'linear' }, { t: first + 0.02, v: at1(1), e: 'hold' }, { t: second - 0.02, v: at1(1), e: 'linear' }, { t: second + 0.02, v: at1(4), e: 'hold' },
        { t: run, v: at1(4), e: [0.42, 0, 0.72, 0.62] }, { t: down, v: 1 },
      ] },
      red: { label: '底層掀開', count: 1, keys: [
        { t: red, v: 0, e: [0.5, 0, 0.3, 1] }, { t: red + 0.34, v: 1, e: 'hold' }, { t: lid, v: 1, e: [0.6, 0, 0.7, 1] }, { t: lid + 0.24, v: 0 },
      ] },
      light: { label: '光的方位', unit: '°', count: 1, keys: [
        { t: 0, v: 128, e: 'linear' }, { t: first, v: 122, e: [0.5, 0, 0.4, 1] }, { t: down, v: 146, e: [0.4, 0, 0.5, 1] }, { t: red + 0.1, v: 142, e: [0.3, 0, 0.6, 1] }, { t: hold, v: 64, e: [0.4, 0.4, 0.3, 1] }, { t: end, v: 128 },
      ] },
      low: { label: '光的斜度', count: 1, keys: [
        { t: 0, v: 2, e: [0.5, 0, 0.4, 1] }, { t: down, v: 0.95, e: [0.4, 0, 0.3, 1] }, { t: calm, v: 1.15, e: [0.4, 0, 0.6, 1] }, { t: hold, v: 1.5, e: curves.swing }, { t: end, v: 2 },
      ] },
      shut: { label: '坑口收攏', each, count: n, keys: [{ t: shut, v: 0, e: [0.66, 0, 0.36, 1] }, { t: shut + one, v: 1 }] },
      rise: { label: '字塊升起', count: 1, keys: [{ t: rise, v: 0, e: [0.5, 0, 0.16, 1.12] }, { t: end - 0.04, v: 1 }] },
      camera: { label: '鏡頭遠近', count: 1, keys: [
        { t: 0, v: 1, e: curves.swing }, { t: first, v: 1.012, e: [0.5, 0, 0.3, 1] }, { t: down, v: 0.955, e: 'hold' }, { t: red, v: 0.955, e: [0.1, 0.8, 0.3, 1] }, { t: red + 0.3, v: 0.94, e: [0.3, 0, 0.6, 1] }, { t: hold, v: 0.965, e: curves.swing }, { t: end, v: 1 },
      ] },
    },
    marks: [{ t: first, label: '第一張' }, { t: down, label: '見底' }, { t: red, label: '紅' }, { t: tight, label: '收緊' }, { t: rise, label: '升起' }],
    hold,
    end,
  };
}

/** When each sheet gives way: the moments at which the digging passes it. */
export function strataFalls(score: Score, n: number): number[] {
  const out: number[] = [];
  for (let t = 0, k = 0; k < n && t < score.end; t += 1 / 480) while (k < n && at(score, 'dig', t) * n >= k + 0.5) { out.push(t); k++; }
  while (out.length < n) out.push(1e9);
  return out;
}

/** What a stiff sheet does when it gives way: 0 before, 1 long after, a little past 1 in between. */
export function strataGive(t: number, stiff: number): number {
  if (t <= 0) return 0;
  const w = mix(16, 46, stiff), z = mix(0.95, 0.42, stiff), d = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * t) * (Math.cos(d * t) + ((z * w) / d) * Math.sin(d * t));
}
