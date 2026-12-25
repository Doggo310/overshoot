import { clamp, type SimSpec } from '../../core';
import type { RollPage } from './page';

/** Steps per second in which the way of the roller is kept. */
export const ROLL_RATE = 240;
export const ROLL_STRIPES = 1024;

/**
 * What the paper knows: for every stripe across the page when the roller last stood on it and how much ink it has
 * left there. Written by walking the way of the roller from the start, so any moment can be asked for in any order.
 */
export class RollInk {
  /** Per stripe: seconds since the last contact, ink 0..1 and more, contacts by hand, unused. */
  readonly data = new Float32Array(ROLL_STRIPES * 4);
  private when = new Float32Array(ROLL_STRIPES);
  private sum = new Float32Array(ROLL_STRIPES);
  private hand = new Float32Array(ROLL_STRIPES);
  private at = 0;
  private from = 0;
  private per = 1;
  begin(page: RollPage, nip: number) {
    this.when.fill(-1);
    this.sum.fill(0);
    this.hand.fill(0);
    this.from = page.from;
    this.per = ROLL_STRIPES / page.pitch;
    this.at = nip;
  }
  /** The roller goes on to `nip`, where it is at `time`. */
  to(nip: number, time: number, press: number, byHand = 0) {
    const a = (Math.min(this.at, nip) - this.from) * this.per, b = (Math.max(this.at, nip) - this.from) * this.per;
    // The slower it goes, the more ink the sheet can take; standing still it still gives a little.
    const run = (b - a) / this.per;
    const give = press * (0.8 + 0.5 / (1 + run / 0.7));
    const lo = Math.max(0, Math.ceil(a)), hi = Math.min(ROLL_STRIPES - 1, Math.floor(b));
    for (let i = lo; i <= hi; i++) {
      this.when[i] = time;
      this.sum[i] += give;
      this.hand[i] += byHand;
    }
    if (hi < lo) {
      const i = Math.round((nip - this.from) * this.per);
      if (i >= 0 && i < ROLL_STRIPES && this.sum[i] > 0) { this.when[i] = time; this.sum[i] += press * 0.01; }
    }
    this.at = nip;
  }
  /** Ages as seen at `now`. Beyond `edge` nothing is printed: scrolling back takes the print off again. */
  finish(now: number, edge = Infinity) {
    const { data, when, sum, hand } = this;
    for (let i = 0; i < ROLL_STRIPES; i++) {
      const on = when[i] >= 0 && this.from + i / this.per <= edge;
      data[i * 4] = on ? Math.min(99, Math.max(0, now - when[i])) : 99;
      data[i * 4 + 1] = on ? sum[i] : 0;
      data[i * 4 + 2] = on ? hand[i] : 0;
    }
  }
}

/** The hand on the roller: how far it is pushed away from where the score has it. */
export interface RollHand { off: number; v: number; held: boolean; grip: number }
export const ROLL_DT = 1 / ROLL_RATE;

/**
 * A heavy cylinder: it follows the hand late, rolls on when let go, loses its way to the paper and comes back.
 * `way` keeps every offset by step, for the ink. Going back in time overwrites it with the same numbers.
 */
export function rollHand(page: RollPage, nip: (clock: number) => number, way: number[]): SimSpec<RollHand> {
  return {
    dt: ROLL_DT,
    every: 60,
    init: () => { way.length = 1; way[0] = 0; return { off: 0, v: 0, held: false, grip: 0 }; },
    clone: (s) => ({ ...s }),
    advance(s, t, input) {
      const q = input.at(t + ROLL_DT), at = (page.down ? q.y : q.x) * page.long, base = nip(t + ROLL_DT);
      if (q.down && !s.held) s.grip = base + s.off - at;
      s.held = q.down;
      let a: number;
      if (q.down) {
        const want = clamp(at + s.grip, page.from - page.long * 0.02, page.park + page.radius * 0.6) - base;
        a = (want - s.off) * 210 - s.v * 21;
      } else a = -s.off * 7.5 - s.v * 3.6;
      s.v += a * ROLL_DT;
      s.off += s.v * ROLL_DT;
      if (!q.down && Math.abs(s.off) < 0.4 && Math.abs(s.v) < 2) { s.off *= 0.96; s.v *= 0.96; if (Math.abs(s.off) < 0.02) s.off = s.v = 0; }
      way[Math.round(t / ROLL_DT) + 1] = s.off;
    },
  };
}
