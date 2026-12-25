import { at, clamp, curves, mix, smooth, type Key, type Score } from '../../core';
import { DIGITS_PITCH, DIGITS_PART } from './shader';

const { settle, swing, gather } = curves;

/** The code the film sets, and the one figure it gets wrong on the way. */
export function filmCode(value: string, length: number) {
  const right = (value + '40731826'.slice(value.length)).slice(0, length);
  const wrong = Math.max(0, length - 2);
  const d = Number(right[wrong]);
  const slip = d === 9 ? 8 : d + 1;
  return { right, wrong, slip: right.slice(0, wrong) + slip + right.slice(wrong + 1), turn: d - slip };
}

export function digitsScore(length: number): Score {
  // The rhythm of somebody copying a number: groups, not a metronome.
  const gaps = [0, 0.29, 0.2, 0.34, 0.21, 0.15, 0.3, 0.17];
  const half = Math.ceil(length / 2);
  const typed: Key[] = [{ t: 0, v: 0, e: 'hold' }];
  let t = 0.9;
  for (let i = 0; i < length; i++) {
    t += (i === half ? 0.46 : gaps[i]) * (i ? 1 : 0);
    typed.push({ t: r(t), v: i + 1, e: 'hold' });
  }
  const last = t;
  const ask = r(last + 0.28);
  const calm = r(ask + 0.72); // all but one fall back into line
  const near = r(ask + 1.2); // the lens has found that one
  const hand = r(near + 0.32);
  const free = r(hand + 0.5);
  const back = r(free + 0.42); // seen that it fits: only now away again
  const yes = r(back + 0.24);
  const through = r(yes + 0.45);
  const hold = r(through + 1.65);
  const go = r(hold + 0.12);
  const end = r(hold + 1.25);
  const wrong = Math.max(0, length - 2), middle = length / 2 - 0.5;
  return {
    hold, end,
    tracks: {
      typed: { label: '輸入', unit: '位', keys: typed },
      answer: { label: '開／錯／對', keys: [{ t: 0, v: 0, e: 'hold' }, { t: ask, v: 1, e: 'hold' }, { t: calm, v: 0, e: 'hold' }, { t: yes, v: 2, e: 'hold' }, { t: go, v: 0 }] },
      finger: { label: '手指撥輪', unit: '格', keys: [{ t: hand, v: 0, e: [0.5, 0, 0.3, 1] }, { t: free, v: 1 }] },
      along: { label: '鏡頭跟到第幾輪', unit: '輪', keys: [
        { t: 0, v: 0.15, e: 'linear' }, { t: 0.83, v: 0.3, e: [0.45, 0, 0.35, 1] }, { t: r(typed[half + 1]?.t ?? last), v: Math.max(0.3, half - 0.9), e: [0.5, 0, 0.3, 1] },
        { t: ask, v: middle, e: swing }, { t: near, v: wrong, e: 'linear' }, { t: back, v: wrong - 0.1, e: swing }, { t: r(through + 0.2), v: middle, e: 'linear' },
        { t: go, v: middle, e: [0.6, 0, 0.3, 1] }, { t: end, v: 0.15 },
      ] },
      zoom: { label: '全景', keys: [
        { t: 0, v: 0, e: [0.3, 0, 0.5, 1] }, { t: 0.98, v: 0.1, e: 'linear' }, { t: r(typed[half].t + 0.1), v: 0.16, e: swing }, { t: r(ask + 0.02), v: 0.97, e: 'linear' }, { t: r(ask + 0.6), v: 0.99, e: swing },
        { t: near, v: 0.42, e: 'linear' }, { t: back, v: 0.39, e: [0.6, 0, 0.12, 1] }, { t: r(yes + 0.16), v: 0.96, e: 'linear' }, { t: hold, v: 1, e: gather }, { t: end, v: 0 },
      ] },
      orbit: { label: '鏡頭環繞', unit: '°', keys: [{ t: 0, v: 7, e: [0.4, 0, 0.6, 1] }, { t: ask, v: 0, e: [0.4, 0, 0.6, 1] }, { t: near, v: -5, e: 'linear' }, { t: back, v: -7, e: [0.4, 0, 0.5, 1] }, { t: r(through + 0.4), v: 1.5, e: 'linear' }, { t: hold, v: -1.5, e: [0.4, 0, 0.6, 1] }, { t: end, v: 7 }] },
      light: { label: '燈的角度', unit: '°', keys: [{ t: 0, v: -14, e: [0.3, 0, 0.4, 1] }, { t: 1.2, v: 4, e: 'linear' }, { t: ask, v: 0, e: 'linear' }, { t: through, v: 3, e: settle }, { t: hold, v: -3, e: gather }, { t: end, v: -14 }] },
      throw: { label: '甩開', keys: [{ t: r(go + 0.1), v: 0, e: 'linear' }, { t: r(go + 0.2), v: 1 }], each: 0.045 },
    },
    marks: [{ t: r(ask + 0.12), label: '頂不進去' }, { t: free, label: '撥回一格' }, { t: r(yes + 0.12), label: '穿過' }],
  };
}
const r = (t: number) => Math.round(t * 100) / 100;

/** Places of the wheels: one shaft, or two on a tall stage. Origin in the middle. */
export interface DigitsPlan {
  length: number; first: number; lines: number; slot: number; plateZ: number;
  /** Left edge and row of every wheel. */
  x: number[]; row: number[];
  /** Height of the shaft, first and last edge. */
  rows: [y: number, from: number, to: number][];
  wide: number; tall: number;
}
export function digitsPlan(length: number, scale: number, tall: boolean): DigitsPlan {
  const slot = 0.575 / scale;
  const lines = tall && length > 4 ? 2 : 1;
  const first = lines > 1 ? Math.ceil(length / 2) : length;
  const rows: DigitsPlan['rows'] = [];
  const x: number[] = [];
  const row: number[] = [];
  const apart = slot * 2 + 0.5;
  const width = first * DIGITS_PITCH - DIGITS_PART.gap;
  for (let k = 0; k < lines; k++) {
    const n = k ? length - first : first;
    const y = lines > 1 ? (0.5 - k) * apart : 0;
    rows.push([y, -width / 2, -width / 2 + n * DIGITS_PITCH - DIGITS_PART.gap]);
    for (let i = 0; i < n; i++) { x.push(-width / 2 + i * DIGITS_PITCH); row.push(k); }
  }
  return { length, first, lines, slot, plateZ: Math.sqrt(1 - (slot - 0.035) ** 2), x, row, rows, wide: width + 0.21, tall: apart * (lines - 1) + slot * 2 };
}

export interface DigitsView { eye: number[]; look: number[]; top: number[]; focus: number; fov: number; half: number }
export const digitsView = (): DigitsView => ({ eye: [0, 0, 0], look: [0, 0, 0], top: [0, 1, 0], focus: 1, fov: 6, half: 1 });

function place(v: DigitsView, x: number, y: number, z: number, half: number, yaw: number, pitch: number, roll: number, fov: number) {
  const far = half * fov;
  v.fov = fov;
  v.half = half;
  v.look[0] = x; v.look[1] = y; v.look[2] = z;
  v.eye[0] = x + Math.sin(yaw) * Math.cos(pitch) * far;
  v.eye[1] = y + Math.sin(pitch) * far;
  v.eye[2] = z + Math.cos(yaw) * Math.cos(pitch) * far;
  v.top[0] = Math.sin(roll); v.top[1] = Math.cos(roll); v.top[2] = 0;
  v.focus = far;
}

/** In a product: straight from the front through a very long lens, as large as the room allows. */
export function liveView(v: DigitsView, p: DigitsPlan, w: number, h: number) {
  const up = 0.08, down = 0.185; // plate over the slot, and under it with the caret
  const half = Math.max((p.tall + up + down) / 2, (p.wide + 0.05) / 2 / (w / h));
  place(v, 0, (up - down) / 2, 0.96, half, 0, 0, 0, 26);
}

const RAD = Math.PI / 180;
/** A normal lens held close: the near wheels are clearly larger than the far ones. */
const FILM_LENS = 2.7;
/** The hold shows the whole row: move and widen until its corners sit inside the margins. */
export interface DigitsFrame { x: number; y: number; half: number; key: string }
export function frameWhole(p: DigitsPlan, aspect: number, key: string): DigitsFrame {
  const v = digitsView();
  const f = { x: 0, y: 0, half: 2, key };
  for (let k = 0; k < 14; k++) {
    place(v, f.x, f.y, 0.9, f.half, TURN * RAD, PITCH, ROLL, FILM_LENS);
    let [x0, x1, y0, y1] = [9, -9, 9, -9];
    for (const r of p.rows) for (const x of [r[1] - 0.26, r[2] + 0.08]) for (const y of [r[0] - p.slot - 0.14, r[0] + p.slot]) {
      const [sx, sy] = project(v, x, y, 0.88);
      x0 = Math.min(x0, sx / aspect); x1 = Math.max(x1, sx / aspect); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    f.half *= Math.max((x1 - x0) / 1.86, (y1 - y0) / 1.84);
    f.x += ((x0 + x1) / 2) * aspect * f.half / Math.cos(TURN * RAD);
    f.y += ((y0 + y1) / 2 + 0.07) * f.half;
  }
  return f;
}
/** Where the camera stands in the end: from the left, degrees round the row. */
const TURN = -36;
const PITCH = 9 * RAD, ROLL = 8 * RAD;
export function filmView(v: DigitsView, p: DigitsPlan, whole: DigitsFrame, score: Score, t: number, w: number, h: number) {
  const aspect = w / h;
  const zoom = at(score, 'zoom', t);
  const along = clamp(at(score, 'along', t), 0, p.length - 1);
  const i = Math.floor(along), k = Math.min(p.length - 1, i + 1), f = along - i;
  const x = mix(p.x[i], p.x[k], f) + 0.29;
  const y = mix(p.rows[p.row[i]][0], p.rows[p.row[k]][0], smooth(0, 1, f));
  const z = clamp(zoom);
  const yaw = (mix(-37, TURN, z) + at(score, 'orbit', t)) * RAD;
  const near = Math.max(0.46, 0.40 / aspect);
  const s = smooth(0.35, 0.95, zoom);
  const under = 0.13 * smooth(0.2, 0.42, zoom); // room for the slider under the wheel
  place(v, mix(x, whole.x, s), mix(y - under, whole.y, s), 0.93, near * (whole.half / near) ** zoom, yaw, mix(13 * RAD, PITCH, z), ROLL, FILM_LENS);
  return v;
}

const unit = (a: number[]) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Right, up and forward of the camera, column by column. */
export const digitsAxes = (v: DigitsView): number[] => { const [f, r, u] = axes(v); return [...r, ...u, ...f]; };
const axes = (v: DigitsView) => {
  const f = unit([v.look[0] - v.eye[0], v.look[1] - v.eye[1], v.look[2] - v.eye[2]]);
  const r = unit(cross(f, v.top));
  return [f, r, cross(r, f)];
};
/** A point in the scene on the picture; the picture is 2 high. */
function project(v: DigitsView, x: number, y: number, z: number): [number, number] {
  const d = [x - v.eye[0], y - v.eye[1], z - v.eye[2]];
  const [f, r, u] = axes(v).map((a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2]);
  return [(r / f) * v.fov, (u / f) * v.fov];
}

/** Where a point of the stage (fractions) meets the front of the wheels. */
export function digitsPick(v: DigitsView, sx: number, sy: number, aspect: number): [x: number, y: number] {
  const [f, r, u] = axes(v);
  const qx = (sx * 2 - 1) * aspect, qy = 1 - sy * 2;
  const d = [0, 1, 2].map((k) => f[k] * v.fov + r[k] * qx + u[k] * qy);
  const t = (0.95 - v.eye[2]) / d[2];
  return [v.eye[0] + d[0] * t, v.eye[1] + d[1] * t];
}
