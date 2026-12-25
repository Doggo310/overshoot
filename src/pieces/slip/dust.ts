import { clamp, mix, stream } from '../../core';
import { SLIP_RIP } from './score';
import { slipRun, slipSeen, type SlipEye } from './paper';

/** Torn paper gives off fibres. Most fly where the paper starts to give and where it snaps; the air stops them and they sink. */
export const SLIP_FIBRES = 18;
const SLIP_LAST = 1.2;                      // seconds the last of them is in the air

export function slipDust(seed: number) {
  const next = stream(seed + 41);
  const all = Array.from({ length: SLIP_FIBRES }, (_, i) => {
    const u = i % 3 === 0 ? 0.03 + 0.1 * next() : i % 3 === 1 ? 0.985 - 0.16 * next() ** 2 : 0.3 + 0.55 * next();
    let p = 0;
    while (p < 1 && slipRun(p) < u) p += 0.01;
    const lot = next();
    return {
      u, born: p * SLIP_RIP, size: mix(0.0011, 0.0036, lot ** 5), long: 1 + 2 * next() * next(), lean: next() * 6.3, spin: (next() - 0.5) * 9,
      v: [mix(-0.35, 1.5, next()), mix(-1.5, 0.5, next()), mix(0.2, 1.8, next())], brake: mix(0.07, 0.2, next()), sink: mix(0.16, 0.5, lot), sway: next() * 6.3, last: mix(0.35, 0.85, next()),
    };
  });
  /**
   * Two ends (canvas pixels), half a width and a strength for every fibre, `since` the tear began. `open` is
   * how long the shutter stands open. Returns false when the air is clear.
   */
  return (out: Float32Array, since: number, side: number, lens: SlipEye, w: number, h: number, unit: number, open: number) => {
    if (since <= 0 || since > SLIP_LAST) return false;
    all.forEach((f, i) => {
      const o = i * 6, age = since - f.born;
      out[o + 5] = 0;
      if (age <= 0 || age >= f.last) return;
      const where = (a: number, end: number) => {
        const gone = f.brake * (1 - Math.exp(-a / f.brake)), turn = f.lean + f.spin * a, half = end * f.size * f.long;
        const [x, y] = slipSeen(lens,
          (0.5 - f.u) * side - side * f.v[0] * gone + 0.012 * Math.sin(a * 5 + f.sway) + Math.cos(turn) * half,
          -0.02 + f.v[1] * gone - f.sink * (a - gone) + Math.sin(turn) * half,
          0.02 + f.v[2] * gone);
        return [x * w, (1 - y) * h];
      };
      const [x0, y0] = where(Math.max(0, age - open / 2), -1), [x1, y1] = where(age + open / 2, 1), r = f.size * unit;
      out[o] = x0; out[o + 1] = y0; out[o + 2] = x1; out[o + 3] = y1; out[o + 4] = r;
      const drawn = (r * (2 + 2 * f.long)) / (r * 2 + Math.hypot(x1 - x0, y1 - y0));        // the same light, spread along the way
      out[o + 5] = clamp(drawn * 1.3, 0.12, 1) * clamp((f.last - age) / 0.35);
    });
    return true;
  };
}
