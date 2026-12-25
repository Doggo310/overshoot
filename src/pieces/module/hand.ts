import { ease, type Ease, type InputTrack, type SimSpec } from '../../core';

const MODULE_LANE_REST = 0, MODULE_LANE_HELD = 1, MODULE_LANE_FREE = 2, MODULE_LANE_CLICK = 3, MODULE_LANE_HOME = 4;
export interface ModuleTap { c: number; r: number; t: number }
/** Rows or columns pushed away from where the score has them. Only one of the two at a time: they share the cells. */
export interface ModuleHands {
  down: boolean;
  /** 0 not decided yet, 1 rows, 2 columns. */
  grip: number; lane: number; from: number;
  px: number; py: number;
  axis: 1 | 2;
  off: Float64Array; vel: Float64Array; mode: Uint8Array;
  /** Per lane: when its present mode began, where it was then, when it last moved and which way. */
  since: Float64Array; start: Float64Array; moved: Float64Array; way: Float64Array;
  taps: ModuleTap[];
}
interface ModuleRoom {
  cols: number; rows: number;
  /** Stage size and origin in cells. */
  wide: number; high: number; x: number; y: number;
  /** Cells per second and pixels, for telling a tap from a push. */
  px: number;
  bounce: number;
  /** The word is in: a lane is a closed ring now. */
  ring: (t: number) => boolean;
}
export const MODULE_DT = 1 / 240;
const MODULE_LINGER = 0.65; // a lane that was pushed stays for this long
const MODULE_RETURN = 0.46;

export const moduleReach = 3.4;
const moduleTurnEase = (k: number): Ease => [0.5, -0.5 * k, 0.24, 1 + 0.75 * k];
/** Quarter turns a tap gives to a cell this far away, t seconds later: out as a ring, back from the rim. */
export function moduleRipple(far: number, t: number, k: number): number {
  if (far > moduleReach) return 0;
  const a = (t - far * 0.06) / 0.26, b = (t - 0.95 - (moduleReach - far) * 0.06) / 0.3;
  return ease(moduleTurnEase(k), a) - ease(moduleTurnEase(k), b);
}
export const MODULE_TAP = 1.6; // seconds until everything is back

export function moduleHands(room: ModuleRoom): SimSpec<ModuleHands> {
  const n = Math.max(room.cols, room.rows), dt = MODULE_DT;
  const arr = (v = 0) => new Float64Array(n).fill(v);
  const enter = (s: ModuleHands, i: number, mode: number, t: number) => { s.mode[i] = mode; s.since[i] = t; s.start[i] = s.off[i]; };
  return {
    dt, every: 60,
    init: () => ({ down: false, grip: 0, lane: 0, from: 0, px: 0, py: 0, axis: 1, off: arr(), vel: arr(), mode: new Uint8Array(n), since: arr(), start: arr(), moved: arr(-9), way: arr(1), taps: [] }),
    clone: (s) => ({ ...s, off: s.off.slice(), vel: s.vel.slice(), mode: s.mode.slice(), since: s.since.slice(), start: s.start.slice(), moved: s.moved.slice(), way: s.way.slice(), taps: s.taps.slice() }),
    advance(s, t, input: InputTrack) {
      const q = input.at(t), x = q.x * room.wide - room.x, y = q.y * room.high - room.y;
      if (q.down && !s.down) { s.px = x; s.py = y; s.grip = 0; }
      if (q.down && !s.grip) {
        const dx = Math.abs(x - s.px), dy = Math.abs(y - s.py);
        if (Math.max(dx, dy) * room.px > 5) {
          const axis = dx >= dy ? 1 : 2;
          s.grip = axis;
          if (axis !== s.axis) { s.off.fill(0); s.vel.fill(0); s.mode.fill(0); s.moved.fill(-9); s.axis = axis; }
          s.lane = Math.max(0, Math.min((axis === 1 ? room.rows : room.cols) - 1, Math.floor(axis === 1 ? s.py : s.px)));
          s.from = s.off[s.lane];
          enter(s, s.lane, MODULE_LANE_HELD, t);
        }
      }
      if (!q.down && s.down) {
        if (!s.grip) {
          const c = Math.floor(s.px), r = Math.floor(s.py);
          if (c >= 0 && r >= 0 && c < room.cols && r < room.rows) s.taps = [...s.taps.filter((p) => t - p.t < MODULE_TAP), { c, r, t }].slice(-6);
        } else {
          enter(s, s.lane, MODULE_LANE_FREE, t);
          s.vel[s.lane] = Math.max(-70, Math.min(70, s.vel[s.lane]));
        }
        s.grip = 0;
      }
      s.down = q.down;
      const k = room.bounce, size = s.axis === 1 ? room.cols : room.rows;
      for (let i = 0; i < n; i++) {
        const mode = s.mode[i];
        if (!mode) continue;
        const was = s.off[i];
        if (mode === MODULE_LANE_HELD) {
          s.off[i] = s.from + (s.axis === 1 ? x - s.px : y - s.py);
          s.vel[i] += ((s.off[i] - was) / dt - s.vel[i]) * 0.09; // what the hand was doing over the last few hundredths
        } else if (mode === MODULE_LANE_FREE) {
          s.vel[i] *= Math.exp(-dt * 2.6);
          s.off[i] += s.vel[i] * dt;
          if (Math.abs(s.vel[i]) < 4.5) { enter(s, i, MODULE_LANE_CLICK, t); s.start[i] = Math.round(s.off[i] + s.vel[i] * 0.09); }
        } else if (mode === MODULE_LANE_CLICK) {
          s.vel[i] += ((s.start[i] - s.off[i]) * 900 - s.vel[i] * 60 * (1 - 0.62 * k)) * dt;
          s.off[i] += s.vel[i] * dt;
          if (Math.abs(s.vel[i]) < 0.04 && Math.abs(s.off[i] - s.start[i]) < 0.004) { s.off[i] = s.start[i]; s.vel[i] = 0; }
          if (t - s.since[i] > MODULE_LINGER) {
            // Round the ring the shorter way.
            s.off[i] = room.ring(t) ? s.start[i] - Math.round(s.start[i] / size) * size : s.start[i];
            enter(s, i, s.off[i] ? MODULE_LANE_HOME : MODULE_LANE_REST, t);
            continue;
          }
        } else {
          const p = (t + dt - s.since[i]) / MODULE_RETURN, far = Math.abs(s.start[i]);
          const over = 0.45 * k / Math.max(1, far);
          s.off[i] = s.start[i] * (1 - ease([0.62, -over * 1.4, 0.2, 1 + over * 2], p));
          if (p >= 1) { s.off[i] = 0; s.vel[i] = 0; enter(s, i, MODULE_LANE_REST, t); }
        }
        const step = s.off[i] - was;
        if (mode === MODULE_LANE_HELD || Math.abs(step) > 1e-4) { s.moved[i] = t; if (step) s.way[i] = Math.sign(step); }
        if (mode === MODULE_LANE_HOME) s.vel[i] = step / dt;
      }
    },
  };
}
