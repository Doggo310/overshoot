import { at, curves, mix, type Score } from '../../core';

/** The most sheets the shader has room for. */
export const STRATA_MAX = 20;

export interface StrataTiming { sheets: number; stiff: number }

/** Quiet, one sheet, another, then all the rest in one go; a silence on the white floor; red. */
export function strataScore(o: StrataTiming): Score {
  const n = o.sheets, at1 = (k: number) => k / n;
  const first = 0.86, second = 1.3, run = 1.6, down = 2.5 + n * 0.012;
  const red = down + 0.44, calm = red + 0.62, hold = calm + 2.05;
  const lean = hold + 0.05, pull = lean + 0.42, each = 0.62 / (n + 1), one = 0.86, end = pull + each * (n - 1) + one + 0.06;
  return {
    tracks: {
      loose: { label: '字塊鬆動', unit: '張', count: 1, keys: [
        { t: 0, v: 0.8, e: [0.4, 0, 0.4, 1] }, { t: 0.52, v: 0.1, e: [0.5, 0, 0.7, 0.4] }, { t: first, v: 0.55, e: curves.swing }, { t: first + 0.2, v: 0 },
      ] },
      dig: { label: '挖到第幾張', count: 1, keys: [
        { t: first - 0.02, v: 0, e: 'linear' }, { t: first + 0.02, v: at1(1), e: 'hold' }, { t: second - 0.02, v: at1(1), e: 'linear' }, { t: second + 0.02, v: at1(2), e: 'hold' },
        { t: run, v: at1(2), e: [0.42, 0, 0.72, 0.62] }, { t: down, v: 1 },
      ] },
      red: { label: '底層掀開', count: 1, keys: [{ t: red, v: 0, e: [0.5, 0, 0.3, 1] }, { t: red + 0.2, v: 1 }] },
      light: { label: '光的方位', unit: '°', count: 1, keys: [
        { t: 0, v: 128, e: 'linear' }, { t: first, v: 121, e: [0.5, 0, 0.4, 1] }, { t: down, v: 146, e: [0.4, 0, 0.5, 1] }, { t: red + 0.1, v: 142, e: [0.3, 0, 0.6, 1] }, { t: hold, v: 64, e: [0.4, 0.4, 0.3, 1] }, { t: end - 0.1, v: 128 },
      ] },
      low: { label: '光的斜度', count: 1, keys: [
        { t: 0, v: 1.5, e: [0.5, 0, 0.4, 1] }, { t: down, v: 0.95, e: [0.4, 0, 0.3, 1] }, { t: calm, v: 1.15, e: [0.4, 0, 0.6, 1] }, { t: hold, v: 1.5, e: curves.swing }, { t: end, v: 1.5 },
      ] },
      lean: { label: '攤開', count: 1, keys: [{ t: lean, v: 0, e: [0.45, 0, 0.2, 1] }, { t: lean + 0.62, v: 1 }] },
      fan: { label: '抽紙', each, count: n, keys: [{ t: pull, v: 0, e: [0.6, 0, 0.2, 1] }, { t: pull + one, v: 1 }] },
      camera: { label: '鏡頭遠近', count: 1, keys: [
        { t: 0, v: 1, e: curves.swing }, { t: first, v: 1.012, e: [0.5, 0, 0.3, 1] }, { t: down, v: 0.955, e: 'hold' }, { t: red, v: 0.955, e: [0.1, 0.8, 0.3, 1] }, { t: red + 0.3, v: 0.94, e: [0.3, 0, 0.6, 1] }, { t: hold, v: 0.965, e: curves.swing }, { t: end, v: 1 },
      ] },
    },
    marks: [{ t: first, label: '第一張' }, { t: down, label: '見底' }, { t: red, label: '紅' }, { t: pull, label: '抽紙' }],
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
