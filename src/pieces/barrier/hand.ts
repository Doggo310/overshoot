import { clamp, type InputTrack, type SimSpec } from '../../core';

/** The sheet in somebody's hand. Lengths in stage widths. */
export interface BarrierHand {
  /** Leading edge. */
  x: number;
  v: number;
  owned: boolean;
  down: boolean;
  /** Where the hand wants the edge. */
  want: number;
  px: number;
}
export const BARRIER_DT = 1 / 240;

interface BarrierRoom {
  script: (t: number) => number;
  /** Where the word stands whole: one such place, and the distance to the next. */
  home: () => number;
  step: () => number;
}

/** A sheet of film on paper: it follows the hand with a little drag, slides on when thrown, and stops where the picture is whole. */
export function barrierHand(room: BarrierRoom): SimSpec<BarrierHand> {
  const dt = BARRIER_DT;
  return {
    dt, every: 60,
    init: () => ({ x: 0, v: 0, owned: false, down: false, want: 0, px: 0 }),
    clone: (s) => ({ ...s }),
    advance(s, t, input: InputTrack) {
      const touch = input.at(t);
      if (!s.owned) { const x = room.script(t); s.v = (x - s.x) / dt; s.x = x; }
      if (touch.down && !s.down) {
        if (!s.owned) s.v = clamp((room.script(t) - room.script(Math.max(0, t - dt))) / dt, -6, 6);
        s.owned = true; s.want = s.x; s.px = touch.x;
      }
      s.down = touch.down;
      if (!s.owned) return;
      if (s.down) {
        s.want = clamp(s.want + touch.x - s.px, 0.02, 1.04);
        s.px = touch.x;
        const k = 64;
        s.v = (s.v + (s.want - s.x) * k * k * dt) / (1 + 2 * k * dt);
      } else {
        const step = room.step(), slow = 1 / (1 + (s.v / (step * 9)) ** 2);
        // Slides on; once slow it is drawn to the nearest place where a line stands whole.
        const off = s.x - (room.home() + Math.round((s.x - room.home()) / step) * step);
        s.v += (-off * 1500 * slow - s.v * (2.6 + 34 * slow)) * dt;
        const rub = 0.03 * dt;
        s.v -= clamp(s.v, -rub, rub);
        if (s.x < 0.06) s.v += (0.06 - s.x) * 500 * dt;
        // The grip stays in the picture.
        const wall = Math.max(room.home(), 0.965);
        if (s.x > wall) s.v -= ((s.x - wall) * 900 + s.v * 14) * dt;
      }
      s.x += s.v * dt;
    },
  };
}
