/**
 * Mueller calculus: light as four numbers (how much; how much more of it swings at 0° than at 90°, at 45° than at 135°,
 * how much of it turns) and every sheet as a matrix that acts on them. Matrices are written column by column for WebGL.
 */

/** Share of light a real sheet lets through along its axis, and across it. */
const POLAR_ALONG = 0.9;
const POLAR_ACROSS = 0.00006;
/** What is left of ordinary light behind one sheet. */
export const POLAR_HALF = (POLAR_ALONG + POLAR_ACROSS) / 2;

/** Add a polarising sheet with its axis at `a` to `m`, `k` parts of it. */
export function polarFilm(a: number, m: Float32Array, k = 1) {
  const c = Math.cos(2 * a), s = Math.sin(2 * a);
  const p = (POLAR_ALONG + POLAR_ACROSS) / 2, d = (POLAR_ALONG - POLAR_ACROSS) / 2, q = Math.sqrt(POLAR_ALONG * POLAR_ACROSS);
  const e = [p, d * c, d * s, 0, d * c, p * c * c + q * s * s, (p - q) * c * s, 0, d * s, (p - q) * c * s, p * s * s + q * c * c, 0, 0, 0, 0, q];
  for (let i = 0; i < 16; i++) m[i] += e[i] * k;
}

/** Add a clear sheet that holds one direction of swing back by `waves` of the light: half a wave mirrors the swing about its axis `a`. */
export function polarDelay(a: number, waves: number, m: Float32Array, k = 1) {
  const c = Math.cos(2 * a), s = Math.sin(2 * a);
  const C = Math.cos(waves * 2 * Math.PI), S = Math.sin(waves * 2 * Math.PI);
  const e = [1, 0, 0, 0, 0, c * c + s * s * C, c * s * (1 - C), s * S, 0, c * s * (1 - C), s * s + c * c * C, -c * S, 0, -s * S, c * S, C];
  for (let i = 0; i < 16; i++) m[i] += e[i] * k;
}
