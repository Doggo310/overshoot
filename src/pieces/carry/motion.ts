import { at, clamp, smooth, type Key, type Score } from '../../core';

/** Digits before the decimal point, and digits in all. Beyond that a counter stops at its largest number. */
const WHOLE_DIGITS = 12;
const ALL_DIGITS = 13;

/** Set on a counter's options when it should go on from the number it is showing. */
export const carriedOn = Symbol('number showing when the target changed');

export interface CountOptions { from: number; to: number; decimals: number; digits: number; [carriedOn]?: number }

/** How the count is written down. Counting is done in whole steps of the lowest drum. */
export interface Count {
  from: number;
  to: number;
  /** Steps per unit. */
  scale: number;
  /** Digits after and before the decimal point. */
  places: number;
  whole: number;
  /** There is a sign drum in front of the digits. */
  signed: boolean;
  /** Goes on from the number that was showing: no opening shot, it starts as it had come to rest. */
  going: boolean;
  /** Digits and sign drum together. */
  drums: number;
  /** The numbers asked for did not fit. */
  cut: boolean;
}

export function readCount(o: CountOptions): Count {
  const going = o[carriedOn] !== undefined;
  const ends = [o[carriedOn] ?? o.from, o.to].map((v) => (Number.isFinite(v) ? v : 0));
  const top = 10 ** WHOLE_DIGITS - 1;
  const kept = ends.map((v) => clamp(v, -top, top));
  const asked = Math.round(clamp(o.decimals, 0, 3));
  const need = Math.max(...kept.map((v) => String(Math.floor(Math.abs(v) + 0.5 / 10 ** asked)).length));
  const places = Math.min(asked, ALL_DIGITS - need);
  const scale = 10 ** places;
  const [from, to] = kept.map((v) => Math.round(v * scale) || 0); // no minus zero
  const whole = Math.round(clamp(o.digits, need, Math.min(WHOLE_DIGITS, ALL_DIGITS - places)));
  const signed = from < 0 || to < 0;
  return { from, to, scale, places, whole, signed, going, drums: whole + places + +signed, cut: places < asked || ends.some((v) => Math.abs(v) > top) };
}

/** Turn positions and speeds into keys whose bezier handles match those speeds: no kinks at a key. */
function flow(points: readonly (readonly [t: number, p: number, speed: number])[], total: number): Key[] {
  return points.map(([t, p, v], i) => {
    const next = points[i + 1];
    if (!next) return { t, v: p / total };
    const dt = next[0] - t;
    const dp = next[1] - p;
    if (Math.abs(dp) < 1e-9) return { t, v: p / total, e: 'linear' };
    const y1 = clamp((v * dt) / (3 * dp), 0, 1);
    const y2 = clamp(1 - (next[2] * dt) / (3 * dp), 0, 1);
    return { t, v: p / total, e: [1 / 3, y1, 2 / 3, y2] };
  });
}

/** Exponential run-up and braking: at a middle point, the geometric mean of the speeds on either side. */
function cruise(points: [number, number, number][], first: number, last: number) {
  for (let i = first; i <= last; i++) {
    const [t0, p0] = points[i - 1];
    const [t1, p1] = points[i + 1];
    const s0 = (points[i][1] - p0) / (points[i][0] - t0);
    const s1 = (p1 - points[i][1]) / (t1 - points[i][0]);
    points[i][2] = Math.sqrt(Math.max(0, s0 * s1));
  }
}

/**
 * Three framings on one track: 0 = the driven drum in close-up, 1 = everything but the highest drum,
 * 2 = the whole number. The highest drum therefore enters the picture as the carry reaches it.
 */
export function countScore(c: Count): Score {
  const { drums, going } = c;
  const n = Math.max(1, Math.abs(c.to - c.from));
  const still = c.to === c.from;
  // Everything before the last step ends one step short: the last one is a scene of its own.
  // A handful of steps gets a shorter run; from 60 up the length no longer depends on the number.
  const a = going ? 0.75 + 1.7 * Math.min(1, Math.log(n) / Math.log(60)) : n > 60 ? 3.7 : 0.9 + 2.6 * (Math.log(n) / Math.log(60));
  const brake = n - Math.max(12, n * 0.012);
  let points: [number, number, number][];
  if (n <= 60) points = [[going ? 0.2 : 0.3, 0, 0], [a, n - 1, 0]];
  else if (going) {
    points = [[0.2, 0, 0], [0.62, n * 0.05, 0], [1.12, n * 0.7, 0], [1.62, brake, 0], [2.07, n - 3, 0], [a, n - 1, 0]];
    cruise(points, 1, 4);
  } else {
    // Three clicks, each with less rest than the one before, then it runs away.
    points = [
      [0.26, 0, 0], [0.54, 1, 0], [0.86, 1, 0], [1.08, 2, 0], [1.3, 2, 0], [1.48, 3, 0], [1.56, 3, 0],
      [1.92, Math.min(24, n * 0.1), 0], [2.3, n * 0.16, 0], [2.62, n * 0.74, 0], [2.98, brake, 0], [3.34, n - 3, 0], [a, n - 1, 0],
    ];
    cruise(points, 7, 11);
  }
  const keys = flow(points, n);
  // One step short: nothing moves. Then the slack is taken up, the load is felt, and the drum goes over.
  const go = a + (going ? 0.3 : 0.72);
  const each = Math.min(0.16, 0.85 / Math.max(1, drums - 1));
  keys.push({ t: go, v: (n - 1) / n, e: [0.45, 0.1, 0.75, 0.6] }, { t: go + 0.34, v: (n - 0.68) / n, e: [0.4, 0.2, 0.8, 0.8] }, { t: go + 0.6, v: 1 });
  const land = go + 0.6 + each * (drums - 1);
  const hold = land + 1.75;
  const back = Math.min(0.085, 0.5 / Math.max(1, drums - 1));
  const zero = hold + 0.1;
  const done = zero + 0.85 + back * (drums - 1);
  const end = done + 0.3;
  const top = drums - 1;
  return {
    tracks: {
      count: { label: '計數', each, count: drums, keys: still ? [{ t: 0, v: 1 }] : keys },
      pull: {
        label: '景別', count: 1, keys: going ? [{ t: 0, v: 2.03 }] : [
          { t: 0, v: 0, e: 'linear' }, { t: a * 0.36, v: 0.03, e: [0.6, 0, 0.14, 1] }, { t: a * 0.88, v: 1, e: 'linear' }, { t: go + 0.2, v: 1.05, e: [0.55, 0, 0.1, 1] },
          { t: land + 0.35, v: 2, e: 'linear' }, { t: hold, v: 2.03, e: [0.72, 0, 0.1, 1] }, { t: end, v: 0 },
        ],
      },
      orbit: {
        label: '環繞', unit: '°', count: 1, keys: going ? [{ t: 0, v: 5 }] : [
          { t: 0, v: 0, e: 'linear' }, { t: a * 0.36, v: -4, e: [0.5, 0, 0.3, 1] }, { t: a, v: 0, e: 'linear' }, { t: go, v: 1.5, e: [0.4, 0, 0.25, 1] },
          { t: land + 0.2, v: 0, e: 'linear' }, { t: hold, v: 5, e: [0.6, 0, 0.2, 1] }, { t: end, v: 0 },
        ],
      },
      focus: {
        label: '對焦字輪', count: 1, keys: going ? [{ t: 0, v: top * 0.5 }] : [
          { t: 0, v: 0, e: 'hold' }, { t: go + 0.25, v: 0, e: [0.35, 0, 0.4, 1] }, { t: land, v: top, e: [0.5, 0, 0.4, 1] }, { t: land + 0.9, v: top * 0.5, e: 'hold' },
          { t: hold, v: top * 0.5, e: [0.6, 0, 0.3, 1] }, { t: done, v: 0 },
        ],
      },
      light: {
        label: '柔光箱', unit: '°', count: 1, keys: going ? [{ t: 0, v: 66 }] : [
          { t: 0, v: 104, e: [0.2, 0.2, 0.5, 1] }, { t: a * 0.42, v: 38, e: [0.5, 0, 0.5, 1] }, { t: go, v: 58, e: [0.4, 0, 0.3, 1] }, { t: land + 0.3, v: 74, e: 'linear' },
          { t: hold, v: 66, e: [0.5, 0, 0.3, 1] }, { t: end, v: 104 },
        ],
      },
      zero: { label: '倒回', unit: '輪', each: back, count: drums, keys: [{ t: zero, v: 0, e: [0.5, 0, 0.5, 0.92] }, { t: zero + 0.85, v: 1 }] },
    },
    marks: [...(still ? [] : [{ t: a, label: '差一步' }, { t: go + 0.6, label: '進位' }, { t: land, label: '到頂' }]), { t: zero, label: '倒回' }, { t: done, label: '歸位' }],
    hold,
    end,
  };
}

/** Play between gear teeth: the part of a carry in which the lower drum turns and the higher one does not yet. */
const SLACK = 0.1;

/**
 * One input, many drums. Drum k+1 stands still while drum k goes from 0 to 9 and is dragged along
 * from 9 to 0. `p[k]` is the input as drum k feels it; the higher the drum, the later.
 */
export function gearTrain(p: ArrayLike<number>, drums: number, out: Float64Array) {
  for (let k = 0; k < drums; k++) {
    let v = p[k];
    for (let j = 0; j < k; j++) {
      const turn = Math.floor(v / 10);
      const u = v - turn * 10 - 9;
      v = turn + (u > SLACK ? (u - SLACK) / (1 - SLACK) : 0);
    }
    out[k] = v;
  }
}

/**
 * A detent holds a slow drum back, then lets it fall into the next notch, so it arrives with speed
 * and has something to rattle with. A fast drum runs straight over the notches.
 */
function detented(p: number, speed: number, strength: number, forward: boolean): number {
  const w = strength * (1 - smooth(9, 55, speed));
  if (w <= 0) return p;
  const i = Math.floor(p);
  const f = p - i;
  const m = 1 + 1.25 * w;
  return i + (forward ? f ** m : 1 - (1 - f) ** m);
}

/**
 * The input of the train over time, before the hand is added. Every drum asks for it several times per
 * step of the simulation, so it is worked out once and looked up afterwards.
 */
export function inputCurve(s: Score, c: Count, strength: number): (t: number) => number {
  const rate = 480;
  const keys = s.tracks.count.keys;
  const last = Math.ceil(keys[keys.length - 1].t * rate) + 2;
  const span = c.to - c.from;
  const raw = Float64Array.from({ length: last + 2 }, (_, i) => at(s, 'count', (i - 1) / rate));
  const curve = Float64Array.from({ length: last }, (_, i) => detented(c.from + span * raw[i + 1], (Math.abs(raw[i + 2] - raw[i]) * Math.abs(span) * rate) / 2, strength, span >= 0));
  return (t) => {
    const x = clamp(t * rate, 0, last - 1);
    const i = Math.min(last - 2, Math.floor(x));
    return curve[i] + (curve[i + 1] - curve[i]) * (x - i);
  };
}

/** Where the exit takes each drum back to: the digits of the starting value, so a loop joins up. */
export const homeDigit = (c: Count, k: number) => (c.signed && k === c.drums - 1 ? +(c.from < 0) : Math.floor(Math.abs(c.from) / 10 ** k + 1e-9) % 10);
