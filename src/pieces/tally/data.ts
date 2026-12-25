import { TALLY_ROWS } from './plan';

/** One row of the visitor's data. */
export interface TallyRow { label: string; value: number }
export interface TallyData {
  rows: TallyRow[];
  /** What stands before or after every figure: '$', 'h', '%'. */
  before: string;
  after: string;
}
export type TallyFormat = 'comma' | 'space' | 'point' | 'short' | 'plain';

const TALLY_MONEY = '(?:NT\\$|US\\$|HK\\$|[$€£¥₩])';
const TALLY_NUMBER = '(?<![\\d.])(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?|\\.\\d+)';
const tallyLast = new RegExp(`(${TALLY_MONEY})?\\s?${TALLY_NUMBER}\\s*([^\\d\\s]{0,8})\\s*$`, 'u');
const tallyFirst = new RegExp(`^\\s*(${TALLY_MONEY})?\\s?${TALLY_NUMBER}([%°]?)[\\s,:;=|]+(.*)$`, 'u');

/** "Label 340", "Label, 1,340", "Label: 34 %", "$12.5 Label", tabs, full-width figures: whatever has a name and a number. */
export function tallyRead(source: string): TallyData {
  const rows: TallyRow[] = [];
  const marks = new Map<string, number>();
  let before = '';
  for (const raw of source.normalize('NFKC').split('\n')) {
    if (rows.length === TALLY_ROWS) break;
    const line = raw.trim();
    let label = '', figure = '', sign = '', unit = '';
    const end = tallyLast.exec(line);
    if (end) { label = line.slice(0, end.index); sign = end[1] ?? ''; figure = end[2]; unit = end[3]; }
    else {
      const head = tallyFirst.exec(line);
      if (!head) continue;
      [, sign = '', figure, unit, label] = head;
    }
    label = label.replace(/[\s,:;=|\-–—、]+$/u, '').trim();
    if (!label && unit.length > 1) { label = unit; unit = ''; }
    const value = Number(figure.replace(/,/g, ''));
    if (!Number.isFinite(value)) continue;
    rows.push({ label, value });
    if (sign) before = sign;
    if (unit) marks.set(unit, (marks.get(unit) ?? 0) + 1);
  }
  const after = [...marks].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  return { rows, before, after };
}

/** What one dot stands for: a round amount that brings the number of dots near the wanted one. */
export function tallyUnit(total: number, wanted: number): number {
  if (!(total > 0)) return 1;
  let best = 1, off = Infinity;
  const ten = Math.floor(Math.log10(total / wanted));
  for (let k = ten - 1; k <= ten + 1; k++) for (const m of [1, 2, 2.5, 5]) {
    const unit = m * 10 ** k, miss = Math.abs(Math.log(total / unit / wanted));
    if (miss < off && total / unit <= 1250) { off = miss; best = unit; }
  }
  return Number(best.toPrecision(3));
}

/** Share out whole dots so that they add up to the total: the largest remainders get the last ones. */
export function tallyShare(values: readonly number[], unit: number): number[] {
  const exact = values.map((v) => v / unit), out = exact.map(Math.floor);
  let left = Math.round(exact.reduce((a, b) => a + b, 0)) - out.reduce((a, b) => a + b, 0);
  for (const i of exact.map((_, k) => k).sort((a, b) => (exact[b] % 1) - (exact[a] % 1))) if (left > 0 && exact[i] % 1 > 0) { out[i]++; left--; }
  return out;
}

/** As many decimals as the figures themselves have, three at most. */
export function tallyPlaces(values: readonly number[]): number {
  for (let d = 0; d < 3; d++) if (values.every((v) => Math.abs(v * 10 ** d - Math.round(v * 10 ** d)) < 1e-6)) return d;
  return 3;
}

export function tallySet(value: number, places: number, format: TallyFormat): string {
  let tail = '';
  if (format === 'short') for (const [size, letter] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']] as const) {
    if (value >= size) { value /= size; tail = letter; places = value < 100 ? 1 : 0; break; }
  }
  let [whole, part = ''] = value.toFixed(places).split('.');
  if (tail) part = part.replace(/0+$/, '');
  const gap = { comma: ',', space: '\u2009', point: '.', short: ',', plain: '' }[format];
  whole = whole.replace(/\B(?=(\d{3})+$)/g, gap);
  return whole + (part ? (format === 'point' ? ',' : '.') + part : '') + tail;
}
