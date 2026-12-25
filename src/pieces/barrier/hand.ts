import { clamp, type InputTrack, type SimSpec } from '../../core';

/** Both sheets on the table. Lengths in stages, along the way they slide; slants in pitches from one side of the stage to the other. */
export interface BarrierTable {
  /** Leading edge of the grating. */
  x: number;
  v: number;
  slant: number;
  turn: number;
  /** Leading edge of the second sheet. */
  y: number;
  w: number;
  owned: boolean;
  down: boolean;
  /** Where the hand wants the grating. */
  want: number;
  px: number;
  /** Seconds since the hand let go. */
  idle: number;
}
export interface BarrierPose { x: number; y: number; slant: number }
export const BARRIER_DT = 1 / 240;

interface BarrierRoom {
  script: (t: number) => BarrierPose;
  /** Where the last word stands whole, and the distance to the next place where any word does. */
  home: () => number;
  step: () => number;
  /** Position of a touch along the way, and across it from -1 to 1. */
  along: (x: number, y: number) => number;
  across: (x: number, y: number) => number;
  slack: () => number;
  /** Is there a second sheet at all? */
  pair: () => boolean;
}

/**
 * Film on paper: it follows the hand with a little drag, goes askew when pushed off centre, slides on when thrown and stops where
 * a word stands whole. Left alone it squares up, goes home, and the second sheet comes back to complete the word.
 */
export function barrierHand(room: BarrierRoom): SimSpec<BarrierTable> {
  const dt = BARRIER_DT;
  return {
    dt, every: 60,
    init: () => ({ x: 0, v: 0, slant: 0, turn: 0, y: 0, w: 0, owned: false, down: false, want: 0, px: 0, idle: 0 }),
    clone: (s) => ({ ...s }),
    advance(s, t, input: InputTrack) {
      const touch = input.at(t), at = room.along(touch.x, touch.y);
      if (!s.owned) {
        const a = room.script(t);
        s.v = clamp((a.x - s.x) / dt, -6, 6); s.w = clamp((a.y - s.y) / dt, -6, 6);
        s.x = a.x; s.y = a.y; s.slant = a.slant;
      }
      if (touch.down && !s.down) { s.owned = true; s.want = s.x; s.px = at; }
      s.down = touch.down;
      if (!s.owned) return;
      const home = room.home();
      let lean = 0;
      if (s.down) {
        s.idle = 0;
        s.want = clamp(s.want + at - s.px, 0.02, 1.04);
        s.px = at;
        const k = 64;
        s.v = (s.v + (s.want - s.x) * k * k * dt) / (1 + 2 * k * dt);
        // The side that is held leads, the other lags behind.
        lean = clamp(s.v * room.across(touch.x, touch.y) * 1.6, -1, 1) * room.slack();
      } else {
        s.idle += dt;
        if (s.idle < 1) {
          const step = room.step(), slow = 1 / (1 + (s.v / (step * 9)) ** 2);
          const off = s.x - (home + Math.round((s.x - home) / step) * step);
          s.v += (-off * 1500 * slow - s.v * (2.6 + 34 * slow)) * dt;
          const rub = 0.03 * dt;
          s.v -= clamp(s.v, -rub, rub);
        } else s.v += ((home - s.x) * 160 - s.v * 26) * dt;
        if (s.x < 0.06) s.v += (0.06 - s.x) * 500 * dt;
        // The grip stays in the picture.
        const wall = Math.max(home, 0.965);
        if (s.x > wall) s.v -= ((s.x - wall) * 900 + s.v * 14) * dt;
      }
      s.x += s.v * dt;
      s.turn += ((lean - s.slant) * 900 - s.turn * 40) * dt;
      s.slant += s.turn * dt;
      // The second sheet makes way for the hand and comes back when the grating is home.
      const back = room.pair() && !s.down && s.idle > 1 && Math.abs(home - s.x) < 0.004;
      const goal = back ? home : -0.12;
      s.w += ((goal - s.y) * (back ? 420 : 150) - s.w * (back ? 34 : 24)) * dt;
      s.y += s.w * dt;
    },
  };
}
