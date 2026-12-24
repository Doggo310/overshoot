import { clamp, type InputTrack } from '../../core';
import { MIURA_FULL, miuraReach, type MiuraGrid } from './sheet';

/**
 * A hand on the sheet. Distance from the hand is a short chain of springs: the panels under the finger obey it,
 * the next ring follows them, and so on, so a push travels and a release rings through the paper.
 */
export const MIURA_RINGS = 6;
export const MIURA_DT = 1 / 240;

export interface MiuraState {
  /** 0: nobody has touched it, the score is in charge. */
  taken: boolean;
  /** Where in the score the sheet is when it moves on its own, and how fast it is going through it. */
  cue: number;
  rate: number;
  running: boolean;
  /** The two pictures have changed places this many times. */
  turns: number;
  /** Fold of every ring, 0..1 of the full angle, and its speed. */
  fold: number[];
  speed: number[];
  /** Point of the paper that is held: fractions of the sheet from its middle, -0.5..0.5. */
  p: number;
  q: number;
  /** Fold the hand asks for, and how the grip began. */
  want: number;
  offset: number;
  held: boolean;
  /** How far the camera has come down. */
  view: number;
}

export interface MiuraCues {
  /** Folding starts, is complete; opening starts; all is still. */
  start: number;
  shut: number;
  pull: number;
  hold: number;
  fold: (t: number) => number;
  view: (t: number) => number;
}

/** Fold at which the point (p, q) of the paper lies as far from the middle as the finger is. */
export function miuraFollow(g: MiuraGrid, p: number, q: number, x: number, y: number): number {
  // Close to the middle nothing moves: hold the paper at least this far out.
  const far = Math.hypot(p, q), k = Math.max(1, 0.22 / Math.max(far, 1e-3));
  const a = p * k * g.P, b = q * k * g.Q;
  const len = Math.hypot(a, b) || 1;
  const goal = ((x * a + y * b) / len) * k;
  let lo = 0, hi = 1;
  for (let i = 0; i < 22; i++) {
    const m = (lo + hi) / 2;
    const [rp, rq] = miuraReach(g, m * MIURA_FULL);
    if ((a * a * (rp * 2)) / g.P / len + (b * b * (rq * 2)) / g.Q / len > goal) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

export function miuraHand(g: MiuraGrid, cue: MiuraCues, bounce: number, pick: (x: number, y: number, view: number) => [number, number]) {
  const advance = (s: MiuraState, t: number, input: InputTrack) => {
    const touch = input.at(t);
    if (!s.taken) {
      if (!touch.down) return;
      s.taken = true;
      s.cue = Math.min(t, cue.hold);
      s.running = s.cue > cue.start && s.cue < cue.hold - 0.01;
      s.view = cue.view(s.cue);
      const f = cue.fold(s.cue);
      s.fold.fill(f);
      if (s.cue >= cue.pull) { s.turns++; s.cue = s.cue >= cue.hold - 0.01 ? cue.start : s.cue; }
    }
    const air = s.running && s.cue > cue.shut && s.cue < cue.pull;
    if (touch.down && !air) {
      const [x, y] = pick(touch.x, touch.y, s.view);
      if (!s.held) {
        s.held = true;
        s.running = false;
        const [rp, rq] = miuraReach(g, s.fold[0] * MIURA_FULL);
        s.p = clamp(x / (rp * 2), -0.5, 0.5);
        s.q = clamp(y / (rq * 2), -0.5, 0.5);
        s.fold.fill(s.fold[0]);
        s.offset = s.fold[0] - miuraFollow(g, s.p, s.q, x, y);
        s.want = s.fold[0];
      }
      s.want = clamp(miuraFollow(g, s.p, s.q, x, y) + s.offset, 0, 1);
    } else if (s.held) {
      s.held = false;
      // Packed to about two thirds of its width, or thrown that way: it goes all the way. Otherwise it springs open again.
      const go = s.fold[0] + s.speed[0] * 0.12;
      if (go > 0.82) {
        let lo = cue.start, hi = cue.shut;
        for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (cue.fold(m) < s.fold[0]) lo = m; else hi = m; }
        s.cue = lo;
        s.running = true;
        const own = (cue.fold(lo + 0.02) - cue.fold(lo)) / 0.02;
        s.rate = clamp(s.speed[0] / Math.max(own, 0.6), 0.75, 1.7);
      }
    }
    if (s.running) {
      const before = s.cue;
      s.cue += MIURA_DT * s.rate;
      s.rate += (1 - s.rate) * MIURA_DT * 4;
      if (before < cue.pull && s.cue >= cue.pull) s.turns++;
      if (s.cue >= cue.hold) { s.running = false; s.cue = cue.start; }
    }
    // The first ring is led by the hand or by the score; free, it is a spring that wants to lie flat.
    const led = s.held || s.running;
    const goal = s.held ? s.want : s.running ? cue.fold(s.cue) : 0;
    const stiff = led ? 2600 : 420, damp = led ? 90 : 7 + 16 * (1 - bounce);
    let v = s.speed[0];
    v += ((goal - s.fold[0]) * stiff - v * damp) * MIURA_DT;
    s.speed[0] = v;
    s.fold[0] += v * MIURA_DT;
    for (let i = 1; i < s.fold.length; i++) {
      s.speed[i] += ((s.fold[i - 1] - s.fold[i]) * 3000 - s.speed[i] * 62) * MIURA_DT;
      s.fold[i] += s.speed[i] * MIURA_DT;
    }
    const mean = s.fold[2];
    const see = s.running ? cue.view(s.cue) : clamp((mean - 0.35) / 0.6) ** 2 * 0.8;
    s.view += (see - s.view) * (1 - Math.exp(-MIURA_DT * (s.running ? 16 : 5)));
    // Paper at rest is at rest.
    if (!led && s.view < 2e-4 && s.fold.every((f, i) => Math.abs(f) < 4e-4 && Math.abs(s.speed[i]) < 4e-3)) { s.fold.fill(0); s.speed.fill(0); s.view = 0; }
  };
  return {
    init: (): MiuraState => ({
      taken: false, cue: 0, rate: 1, running: false, turns: 0, fold: new Array(MIURA_RINGS).fill(0), speed: new Array(MIURA_RINGS).fill(0),
      p: 0.5, q: 0.5, want: 0, offset: 0, held: false, view: 0,
    }),
    clone: (s: MiuraState): MiuraState => ({ ...s, fold: s.fold.slice(), speed: s.speed.slice() }),
    advance,
  };
}
