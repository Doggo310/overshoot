import { clamp, type InputTrack, type SimSpec } from '../../core';

/** The strip as a row of springs, from left to right on the stage. q: how far each panel is pulled open, in radians. */
export interface AccordPull { q: Float64Array; v: Float64Array; down: boolean; from: number; side: number }

/** Panels that hang together: the one in the hand goes first, each pulls the next, and all of them want their fold back. */
export function accordHand(n: number): SimSpec<AccordPull> {
  const dt = 1 / 240;
  const own = (2 * Math.PI * 1.7) ** 2, pass = 2600, loss = 2 * 0.2 * Math.sqrt(own);
  return {
    dt,
    init: () => ({ q: new Float64Array(n), v: new Float64Array(n), down: false, from: 0.5, side: 1 }),
    clone: (s) => ({ ...s, q: s.q.slice(), v: s.v.slice() }),
    advance(s, t, input: InputTrack) {
      const touch = input.at(t), { q, v } = s;
      if (touch.down && !s.down) { s.from = touch.x; s.side = touch.x < 0.5 ? -1 : 1; }
      s.down = touch.down;
      let quiet = !s.down;
      const want = clamp((touch.x - s.from) * s.side * 1.9, -0.8, 0.75), held = s.side > 0 ? n - 1 : 0;
      for (let i = 0; i < n; i++) {
        let f = -own * (s.down ? 0.12 : 1) * q[i] - loss * (s.down ? 5 : 1) * v[i];
        if (i) f += pass * (q[i - 1] - q[i]) + 16 * (v[i - 1] - v[i]);
        if (i < n - 1) f += pass * (q[i + 1] - q[i]) + 16 * (v[i + 1] - v[i]);
        if (s.down && i === held) f += 5200 * (want - q[i]) - 60 * v[i];
        v[i] += f * dt;
        if (Math.abs(q[i]) > 2e-4 || Math.abs(v[i]) > 2e-3) quiet = false;
      }
      for (let i = 0; i < n; i++) q[i] = quiet ? (v[i] = 0) : q[i] + v[i] * dt;
    },
  };
}
