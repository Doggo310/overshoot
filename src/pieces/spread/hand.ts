import type { InputTrack, SimSpec } from '../../core';
import { spreadFind, spreadHeld, spreadUpright, type SpreadPage, type SpreadWalls } from './plan';

/** How far a hand has moved each wall from where the score has it. */
export interface SpreadGrip { down: boolean; wall: number; miss: number; off: Float64Array; vel: Float64Array }
export const SPREAD_DT = 1 / 240;

export const spreadUnder = (page: SpreadPage, base: SpreadWalls, off: ArrayLike<number>): SpreadWalls => {
  let v = base;
  for (let i = 0; i < 6; i++) if (off[i]) v = spreadHeld(page, v, i, off[i]);
  return v;
};
/** A wall follows the finger to the pixel; let go, it is a spring with the mass of everything it had pushed. */
export function spreadHand(page: SpreadPage, reach: number, weight: number, base: (t: number) => SpreadWalls): SimSpec<SpreadGrip> {
  const stiff = 300 - 150 * weight, drag = 2 * Math.sqrt(stiff) * (0.95 - 0.5 * weight);
  return {
    dt: SPREAD_DT, every: 48,
    init: () => ({ down: false, wall: -1, miss: 0, off: new Float64Array(6), vel: new Float64Array(6) }),
    clone: (s) => ({ ...s, off: s.off.slice(), vel: s.vel.slice() }),
    advance(s, t, input: InputTrack) {
      const q = input.at(t), x = q.x * page.w, y = q.y * page.h;
      if (q.down && !s.down) {
        const now = spreadUnder(page, base(t), s.off);
        s.wall = spreadFind(page, now, x, y, reach);
        if (s.wall >= 0) s.miss = now[s.wall] - (spreadUpright(page, s.wall) ? x : y);
      }
      if (!q.down) s.wall = -1;
      s.down = q.down;
      for (let i = 0; i < 6; i++) {
        if (i === s.wall) {
          const up = spreadUpright(page, i), end = up ? page.w : page.h;
          const want = Math.max(page.least, Math.min(end - page.least, (up ? x : y) + s.miss)) - base(t)[i];
          s.vel[i] = (want - s.off[i]) / SPREAD_DT * 0.1 + s.vel[i] * 0.9;
          s.off[i] = want;
        } else if (s.off[i] || s.vel[i]) {
          s.vel[i] = Math.max(-4000, Math.min(4000, s.vel[i])) - (s.off[i] * stiff + s.vel[i] * drag) * SPREAD_DT;
          s.off[i] += s.vel[i] * SPREAD_DT;
          if (Math.abs(s.off[i]) < 0.08 && Math.abs(s.vel[i]) < 3) s.off[i] = s.vel[i] = 0;
        }
      }
    },
  };
}
