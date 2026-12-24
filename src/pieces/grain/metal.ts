import { stream } from '../../core';

/** Rows across the scratches and columns along them. A scratch is long, so a column is worth many rows. */
export const GRAIN_ROWS = 2048;
export const GRAIN_COLS = 128;
/** Slopes are stored in units of their own standard deviation, up to this many. */
export const GRAIN_SPAN = 4;

/**
 * The scratches an abrasive leaves: thousands of grooves, each with its own width, depth, start and end.
 * Stored are the slope across the grain and its square. Averaged down, the two still tell how much slope
 * went missing, and the shader gives that back as roughness: nothing shimmers, at any distance.
 */
export function grainScratches(seed: number): Uint8Array {
  const rnd = stream(seed * 131 + 7);
  const V = GRAIN_ROWS, U = GRAIN_COLS;
  const slope = new Float32Array(U * V);
  const groove = (v0: number, u0: number, width: number, long: number, steep: number, drift: number) => {
    const reach = Math.ceil(width * 2.6);
    const cols = Math.min(U, Math.ceil(long));
    for (let i = 0; i < cols; i++) {
      const p = (i + 0.5) / cols;
      const fade = long >= U ? 1 : Math.min(1, Math.min(p, 1 - p) * 5);
      const col = (((u0 + i) % U) + U) % U;
      const mid = v0 + drift * (long >= U ? 0 : i / U);
      const from = Math.round(mid) - reach;
      for (let k = 0; k <= reach * 2; k++) {
        const x = (from + k - mid) / width;
        slope[((((from + k) % V) + V) % V) * U + col] += steep * fade * x * Math.exp(0.5 - x * x * 0.5);
      }
    }
  };
  // Many fine ones, few deep ones. Narrow grooves are as steep as wide ones, or they would not be seen at all.
  for (let i = 0; i < 2300; i++) {
    const w = 0.9 * (1 - rnd() * 0.985) ** -0.62;
    groove(rnd() * V, Math.floor(rnd() * U), Math.min(w, 5.5), 10 + 120 * rnd() ** 2, (0.35 + 0.9 * rnd() ** 3) * (rnd() < 0.72 ? -1 : 0.6), (rnd() - 0.5) * 9);
  }
  // Bands, where the hand leaned harder.
  for (let i = 0; i < 60; i++) groove(rnd() * V, 0, 12 + 50 * rnd() ** 2, U, (rnd() - 0.5) * 0.22, 0);
  let sum = 0;
  for (let i = 0; i < slope.length; i++) sum += slope[i] * slope[i];
  const k = 1 / Math.sqrt(sum / slope.length);
  const out = new Uint8Array(U * V * 2);
  for (let i = 0; i < slope.length; i++) {
    const s = Math.max(-GRAIN_SPAN, Math.min(GRAIN_SPAN, slope[i] * k)) / GRAIN_SPAN;
    out[i * 2] = Math.round((s * 0.5 + 0.5) * 255);
    out[i * 2 + 1] = Math.round(s * s * 255);
  }
  return out;
}
