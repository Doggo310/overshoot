import { Sim, clamp, type InputTrack } from '../../core';
import { InkWater, inkGrid, type InkGrid } from './water';

/** Ink a finger lets go of: where, in the water as it was before the hand, how big, and when. */
export interface InkDab { x: number; y: number; r: number; born: number }
export interface InkStirred {
  spin: Float32Array;
  map: Float32Array;
  dabs: InkDab[];
  x: number;
  y: number;
  /** Speed of the water where the hand is. */
  u: number;
  v: number;
  on: boolean;
  /** Seconds since the hand last did anything. */
  quiet: number;
}
export const INK_DT = 1 / 60;
export const INK_DABS = 6;
/** How much of a dab is left at an age. */
export const inkLeft = (age: number) => clamp(age / 0.12) * clamp((2.3 - age) / 1.4);

/**
 * The hand in the water. It pushes a second body of water that lies over the film: the film goes on underneath,
 * seen through whatever the hand has displaced, and when the water has calmed down the displacement runs back.
 */
export function inkHand(wide: number, tall: number, input: InputTrack, spot: (x: number, y: number, t: number) => [number, number]) {
  const g: InkGrid = inkGrid(-wide / 2 - 0.05, wide / 2 + 0.05, -tall / 2 - 0.05, tall / 2 + 0.05, 0.0135);
  const water = new InkWater(g), N = g.nx * g.ny, blot = new Float32Array(N);
  water.maps.push(new Float32Array(N * 2));
  const { nx, ny, cell, x0, y0 } = g, reach = 0.075;
  const near = (x: number, y: number) => { const i = clamp(Math.round((x - x0) / cell), 1, nx - 2), j = clamp(Math.round((y - y0) / cell), 1, ny - 2); return j * nx + i; };
  /** A push on a round patch of water, as spin. */
  const push = (x: number, y: number, r: number, fx: number, fy: number) => {
    const i0 = Math.max(1, Math.floor((x - 3 * r - x0) / cell)), i1 = Math.min(nx - 2, Math.ceil((x + 3 * r - x0) / cell)), j0 = Math.max(1, Math.floor((y - 3 * r - y0) / cell)), j1 = Math.min(ny - 2, Math.ceil((y + 3 * r - y0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const a = (x0 + i * cell - x) / r, b = (y0 + j * cell - y) / r, m = Math.exp(-a * a - b * b) * (2 / r);
      water.spin[j * nx + i] += (b * fx - a * fy) * m;
    }
  };
  const sim = new Sim<InkStirred>({
    dt: INK_DT,
    every: 30,
    init: () => ({ spin: new Float32Array(N), map: new Float32Array(N * 2), dabs: [], x: 0, y: 0, u: 0, v: 0, on: false, quiet: 9 }),
    clone: (s) => ({ ...s, spin: s.spin.slice(), map: s.map.slice(), dabs: s.dabs.slice() }),
    advance(s, t) {
      const touch = input.at(t + INK_DT), [x, y] = spot(touch.x, touch.y, t);
      if (!touch.down && !s.on && s.quiet > 6) return;
      const { u, v } = water, map = water.maps[0];
      water.spin.set(s.spin);
      map.set(s.map);
      s.quiet += INK_DT;
      if (touch.down) {
        if (!s.on) {
          const n = near(x, y);
          s.dabs = [...s.dabs.filter((d) => t - d.born < 3.1), { x: x + map[2 * n], y: y + map[2 * n + 1], r: 0.036, born: t }].slice(-INK_DABS);
          push(x, y, 0.045, 0, -0.55);
          s.quiet = 0;
        } else {
          const vx = clamp((x - s.x) / INK_DT, -6, 6), vy = clamp((y - s.y) / INK_DT, -6, 6);
          if (vx * vx + vy * vy > 1e-4) {
            push(s.x, s.y, reach, (vx - s.u) * 0.3, (vy - s.v) * 0.3);
            s.quiet = 0;
          }
        }
      }
      s.on = touch.down;
      s.x = x;
      s.y = y;
      /* its own ink is heavy too */
      blot.fill(0);
      let any = false;
      for (const d of s.dabs) {
        const age = t - d.born;
        if (age > 1.3) continue;
        any = true;
        const r2 = d.r * d.r;
        for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) {
          const a = x0 + i * cell + map[2 * n] - d.x, b = y0 + j * cell + map[2 * n + 1] - d.y, q = a * a + b * b;
          if (q < r2 * 1.4) blot[n] += Math.min(1, 1.4 - q / r2);
        }
      }
      if (any) for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) water.spin[n] -= ((blot[n + 1] - blot[n - 1]) / (2 * cell)) * 1.6 * INK_DT;
      water.solve();
      const under = near(x, y);
      s.u = u[under];
      s.v = v[under];
      water.carry(INK_DT);
      /* the way back: quiet first, then all of it at once */
      const home = clamp((s.quiet - 0.7) / 1.1), back = Math.exp(-INK_DT * 3.4 * home * home), still = Math.exp(-INK_DT * (0.7 + 3 * home));
      for (let n = 0; n < N; n++) { s.spin[n] = water.spin[n] * still; s.map[2 * n] = map[2 * n] * back; s.map[2 * n + 1] = map[2 * n + 1] * back; }
      if (s.quiet > 6) { s.spin.fill(0); s.map.fill(0); }
    },
  }, input);
  return { g, sim };
}
