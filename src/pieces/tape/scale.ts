import { clamp } from '../../core';

export interface TapeScaleOptions { value: number; min: number; max: number; step: number; major: number }

/** What the numbers mean: how many steps there are, which of them carry a figure, how a value is written. */
export interface TapeScale {
  /** Steps from one end to the other. */
  total: number;
  min: number;
  max: number;
  step: number;
  /** Steps per figure, and per red figure. */
  major: number;
  red: number;
  /** Which step the first figure at or below zero sits on. */
  origin: number;
  value(steps: number): number;
  steps(value: number): number;
  /** As the case shows it. */
  read(steps: number): string;
  /** As it is printed on the blade. */
  figure(steps: number): string;
}

const tapePlaces = (n: number) => { const s = String(Number(n.toFixed(6))), dot = s.indexOf('.'); return dot < 0 ? 0 : s.length - dot - 1; };

export function tapeScale(o: TapeScaleOptions): TapeScale {
  const step = Math.max(1e-6, Math.abs(o.step) || 1), min = Math.min(o.min, o.max), span = Math.abs(o.max - o.min);
  const total = Math.max(1, Math.floor(span / step + 1e-6)), major = Math.max(2, Math.round(o.major));
  // Figures sit on round numbers when the scale passes through zero in whole steps; otherwise they count from its beginning.
  const zero = -min / step, whole = Math.abs(zero - Math.round(zero)) < 1e-4, first = whole ? Math.round(zero) : 0;
  const red = major * (total / major < 13 ? 5 : 10), origin = first % red - (first % red > 0 ? red : 0);
  const places = Math.max(tapePlaces(step), tapePlaces(min)), coarse = Math.max(tapePlaces(step * major), whole ? 0 : tapePlaces(min));
  const value = (steps: number) => Number((min + clamp(Math.round(steps), 0, total) * step).toFixed(6));
  const write = (v: number, n: number) => (Number(v.toFixed(n)) || 0).toFixed(n).replace('-', '−');
  return {
    total, min, step, major, red, origin, value,
    max: value(total),
    steps: (v) => clamp(Math.round((v - min) / step), 0, total),
    read: (s) => write(value(s), places),
    figure: (s) => write(min + s * step, coarse),
  };
}
