import { at, clamp, curves, smooth, type Key, type Score } from '../../core';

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

export function countScore(c: Count): Score {
  const { drums, going } = c;
  const n = Math.max(1, Math.abs(c.to - c.from));
  const still = c.to === c.from;
  // The last step is a scene of its own: everything before it ends one step short.
  // A handful of steps gets a shorter run; from 60 up the length no longer depends on the number.
  const a = (going ? 0.75 : 1.9) + (going ? 1.7 : 1.84) * Math.min(1, Math.log(n) / Math.log(60));
  const brake = n - Math.max(12, n * 0.012);
  let points: [number, number, number][];
  if (n <= 60) points = [[going ? 0.2 : 0.35, 0, 0], [a, n - 1, 0]];
  else if (going) {
    points = [[0.2, 0, 0], [0.62, n * 0.05, 0], [1.12, n * 0.7, 0], [1.62, brake, 0], [2.07, n - 3, 0], [a, n - 1, 0]];
    cruise(points, 1, 4);
  } else {
    // Heavy start and one slow carry in close-up before it runs.
    points = [[0.35, 0, 0], [1.0, 9, 9], [1.24, 10.4, 11], [1.5, Math.min(24, n * 0.2), 0], [2.02, n * 0.16, 0], [2.42, n * 0.74, 0], [2.9, brake, 0], [3.36, n - 3, 0], [a, n - 1, 0]];
    cruise(points, 3, 7);
  }
  const land = a + 1.1;
  const keys = flow(points, n);
  // Slack is taken up, the load is felt, then the drum goes over and stops dead in its detent.
  keys[keys.length - 1].e = [0.4, 0, 0.6, 1];
  keys.push({ t: a + 0.76, v: (n - 0.7) / n, e: [0.45, 0.25, 0.75, 0.6] }, { t: land, v: 1 });
  const hold = land + 2.4;
  const zero = hold + 0.24;
  const each = Math.min(0.085, 0.5 / Math.max(1, drums - 1));
  const done = zero + 0.68 + each * (drums - 1);
  const away = a * 0.775; // the camera has pulled back by now
  const rest: [turn: number, light: number, back: number] = [9, 41, 1.02]; // the picture it comes to rest in
  return {
    tracks: {
      count: { label: '計數', count: 1, keys: still ? [{ t: 0, v: 1 }] : keys },
      pull: {
        label: '鏡頭拉遠', count: 1, keys: going ? [{ t: 0, v: rest[2] }]
          : [{ t: 0, v: 0, e: 'linear' }, { t: a * 0.3, v: 0.03, e: [0.62, 0, 0.16, 1] }, { t: away, v: 1, e: 'linear' }, { t: hold, v: rest[2], e: 'hold' }, { t: hold + 0.3, v: rest[2], e: [0.7, 0, 0.12, 1] }, { t: done + 0.5, v: 0 }],
      },
      push: { label: '鏡頭逼近', count: 1, keys: [{ t: a * (going ? 0.3 : 0.79), v: 0, e: [0.6, 0, 0.3, 1] }, { t: a + (going ? 0 : 0.35), v: 0.92, e: 'linear' }, { t: land + 0.5, v: 1.02, e: [0.5, 0, 0.14, 1] }, { t: land + 1.4, v: 0 }] },
      orbit: {
        label: '鏡頭繞行', unit: '°', count: 1, keys: [
          { t: going ? 0 : away * 0.6, v: going ? rest[0] : 0, e: [0.4, 0, 0.3, 1] }, { t: a * 0.85, v: 0 },
          { t: land + 0.5, v: 0, e: [0.45, 0, 0.35, 0.94] }, { t: land + 1.4, v: rest[0] + 5, e: [0.3, 0.3, 0.45, 1] }, { t: hold, v: rest[0] },
          ...(going ? [] : [{ t: hold + 0.3, v: rest[0], e: [0.6, 0, 0.2, 1] as const }, { t: done + 0.4, v: 0 }]),
        ],
      },
      light: { label: '柔光箱', unit: '°', count: 1, keys: going ? [{ t: 0, v: rest[1] }] : [{ t: 0, v: 62, e: [0.5, 0, 0.3, 1] }, { t: away, v: 47, e: 'linear' }, { t: hold, v: rest[1], e: curves.swing }, { t: done + 0.45, v: 62 }] },
      lever: { label: '歸零桿', count: 1, keys: [{ t: hold, v: 0, e: [0.6, 0, 0.8, 0.5] }, { t: hold + 0.22, v: 1, e: 'linear' }, { t: done - 0.12, v: 1, e: [0.3, 0, 0.2, 1.3] }, { t: done + 0.28, v: 0 }] },
      zero: { label: '歸零', unit: '輪', each, count: drums, keys: [{ t: zero, v: 0, e: [0.42, 0, 0.62, 0.82] }, { t: zero + 0.68, v: 1 }] },
    },
    marks: [
      ...(n > 60 && !going ? [{ t: 1.0, label: '第一次進位' }] : []), ...(still ? [] : [{ t: a, label: '差一步' }, { t: land, label: '進位' }]),
      { t: hold, label: '按下歸零' }, { t: done, label: '歸零' },
    ],
    hold,
    end: done + 0.6,
  };
}

/** Play between gear teeth: the part of a carry in which the lower drum turns and the higher one does not yet. */
const SLACK = 0.07;

/**
 * One input, many drums. Drum k+1 stands still while drum k goes from 0 to 9 and is dragged along
 * from 9 to 0. Slack adds up along the train, so in 0999 → 1000 the last drum starts latest.
 */
export function gearTrain(p: number, drums: number, out: Float64Array) {
  out[0] = p;
  for (let k = 1; k < drums; k++) {
    const turn = Math.floor(out[k - 1] / 10);
    const u = out[k - 1] - turn * 10 - 9;
    out[k] = turn + (u > SLACK ? (u - SLACK) / (1 - SLACK) : 0);
  }
}

/**
 * A detent holds a slow drum back, then lets it fall into the next notch, so it arrives with speed
 * and has something to rattle with. A fast drum runs straight over the notches.
 */
export function detented(p: number, speed: number, strength: number, forward: boolean): number {
  const w = strength * (1 - smooth(9, 55, speed));
  if (w <= 0) return p;
  const i = Math.floor(p);
  const f = p - i;
  const m = 1 + 1.25 * w;
  return i + (forward ? f ** m : 1 - (1 - f) ** m);
}

/** Input of the train at time t, before the hand is added. */
export function inputAt(s: Score, c: Count, t: number, strength: number): number {
  const span = c.to - c.from;
  const h = 1 / 480;
  const speed = (Math.abs(at(s, 'count', t + h) - at(s, 'count', t - h)) * Math.abs(span)) / (2 * h);
  return detented(c.from + span * at(s, 'count', t), speed, strength, span >= 0);
}

/** Digits the reset lever sends each drum back to: those of the starting value, so a loop joins up. */
export const homeDigit = (c: Count, k: number) => (c.signed && k === c.drums - 1 ? +(c.from < 0) : Math.floor(Math.abs(c.from) / 10 ** k + 1e-9) % 10);
