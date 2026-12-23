import { at, clamp, curves, smooth, type Key, type Score } from '../../core';

/** Seconds at which the last unit begins to turn, and how the count is written down. */
export interface Count { from: number; to: number; scale: number; places: number; whole: number }

/** Counting is done in whole steps of the lowest drum. */
export function readCount(o: { from: number; to: number; decimals: number; digits: number }, max: number): Count {
  const places = Math.round(clamp(o.decimals, 0, 3));
  const scale = 10 ** places;
  const top = 10 ** (max - places) - 1;
  const step = (v: number) => Math.round(clamp(Number.isFinite(v) ? v : 0, 0, top) * scale);
  const from = step(o.from);
  const to = step(o.to);
  const need = String(Math.floor(Math.max(from, to) / scale)).length;
  return { from, to, scale, places, whole: Math.round(clamp(Math.max(need, o.digits), 1, max - places)) };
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

export function countScore(c: Count, drums: number): Score {
  const n = Math.max(1, Math.abs(c.to - c.from));
  const still = c.to === c.from;
  // The last step is a scene of its own: everything before it ends one step short.
  // A handful of steps gets a shorter run; from 60 up the length no longer depends on the number.
  const a = 1.9 + 1.84 * Math.min(1, Math.log(n) / Math.log(60));
  let points: [number, number, number][];
  if (n > 60) {
    // Heavy start and one slow carry in close-up, then exponential run-up and exponential braking.
    points = [[0.35, 0, 0], [1.0, 9, 9], [1.24, 10.4, 11], [1.5, Math.min(24, n * 0.2), 0], [2.02, n * 0.16, 0], [2.42, n * 0.74, 0], [2.9, n - Math.max(12, n * 0.012), 0], [3.36, n - 3, 0], [a, n - 1, 0]];
    for (let i = 3; i < 8; i++) {
      const [t0, p0] = points[i - 1];
      const [t1, p1] = points[i + 1];
      // Geometric mean of the two neighbouring speeds: the natural speed on an exponential.
      const s0 = (points[i][1] - p0) / (points[i][0] - t0);
      const s1 = (p1 - points[i][1]) / (t1 - points[i][0]);
      points[i][2] = Math.sqrt(Math.max(0, s0 * s1));
    }
  } else {
    points = [[0.35, 0, 0], [a, n - 1, 0]];
  }
  const land = a + 1.1;
  const keys = flow(points, n);
  // Slack is taken up, the load is felt, then the drum goes over and stops dead in its detent.
  keys[keys.length - 1].e = [0.4, 0, 0.6, 1];
  keys.push({ t: a + 0.76, v: (n - 0.7) / n, e: [0.45, 0.25, 0.75, 0.6] }, { t: land, v: 1 });
  const hold = land + 2.1;
  const zero = hold + 0.3;
  const each = 0.085;
  const done = zero + 0.72 + each * (drums - 1);
  return {
    tracks: {
      count: { label: '計數', count: 1, keys: still ? [{ t: 0, v: 1 }] : keys },
      pull: { label: '鏡頭拉遠', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: a * 0.3, v: 0.03, e: [0.62, 0, 0.16, 1] }, { t: a * 0.775, v: 1, e: 'linear' }, { t: hold + 0.35, v: 1.02, e: [0.7, 0, 0.12, 1] }, { t: done + 0.55, v: 0 }] },
      push: { label: '鏡頭逼近', count: 1, keys: [{ t: a * 0.79, v: 0, e: [0.6, 0, 0.3, 1] }, { t: a + 0.35, v: 0.92, e: 'linear' }, { t: land + 0.18, v: 1, e: [0.55, 0, 0.15, 1] }, { t: land + 1.2, v: 0 }] },
      light: { label: '柔光箱', unit: '°', count: 1, keys: [{ t: 0, v: 62, e: [0.5, 0, 0.3, 1] }, { t: a * 0.775, v: 47, e: 'linear' }, { t: hold + 0.3, v: 41, e: curves.swing }, { t: done + 0.5, v: 62 }] },
      lever: { label: '歸零桿', count: 1, keys: [{ t: hold, v: 0, e: [0.6, 0, 0.8, 0.5] }, { t: hold + 0.26, v: 1, e: 'linear' }, { t: done - 0.12, v: 1, e: [0.3, 0, 0.2, 1.3] }, { t: done + 0.28, v: 0 }] },
      zero: { label: '歸零', unit: '輪', each, count: drums, keys: [{ t: zero, v: 0, e: [0.42, 0, 0.62, 0.82] }, { t: zero + 0.72, v: 1 }] },
    },
    marks: [
      ...(n > 60 ? [{ t: 1.0, label: '第一次進位' }] : []), ...(still ? [] : [{ t: a, label: '差一步' }, { t: land, label: '進位' }]),
      { t: hold, label: '按下歸零' }, { t: done, label: '歸零' },
    ],
    hold,
    end: done + 0.72,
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

/** Digits the trip button sends each drum back to: those of the starting value, so a loop joins up. */
export const homeDigit = (c: Count, k: number) => Math.floor(c.from / 10 ** k + 1e-9) % 10;
