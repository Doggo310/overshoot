import { clamp, hash, noise1, smooth } from '../../core';

/** Lengths are in radii of the record. Angles turn clockwise, as the record does. */
export const deckSize = { outer: 0.965, inner: 0.425, label: 0.34, cap: 0.06, arm: 1.2, reach: 1.36, lift: 0.075 };
/** The pivot stands upper right. With these two lengths the needle crosses the record along a straight line. */
export const deckPivot = [Math.cos(0.73) * deckSize.reach, Math.sin(0.73) * deckSize.reach] as const;
export const deckRows = 512;
export const deckCols = 512;

/** Where the needle is on the plate for a given distance from the middle, and which way the arm then points. */
export function deckNeedle(r: number) {
  const { reach: d, arm: l } = deckSize;
  const a = Math.acos(clamp((d * d + r * r - l * l) / (2 * d * r), -1, 1));
  const at = 0.73 - a;
  const x = Math.cos(at) * r, y = Math.sin(at) * r;
  return { x, y, turn: Math.atan2(y - deckPivot[1], x - deckPivot[0]) };
}
/** The other way round: how far out the needle stands when the arm points there. */
export function deckReach(turn: number) {
  const x = deckPivot[0] + Math.cos(turn) * deckSize.arm, y = deckPivot[1] + Math.sin(turn) * deckSize.arm;
  // Beyond the line pivot–middle the distance would grow again: that side counts as negative.
  const side = Math.cos(turn) * deckPivot[1] - Math.sin(turn) * deckPivot[0];
  return side < 0 ? 0 : Math.hypot(x, y);
}

/** '3:42, 7:05' or '222 425' to seconds. */
export const deckTimes = (list: string, end: number) =>
  (list.match(/\d+(?::\d+)*(?:\.\d+)?/g) ?? [])
    .map((s) => s.split(':').reduce((sum, part) => sum * 60 + Number(part), 0))
    .filter((t) => t > 0 && t < end)
    .sort((a, b) => a - b);

export interface DeckRecord {
  /** Seconds to distance from the middle, and back. */
  radius(t: number): number;
  time(r: number): number;
  /** Loudness over angle (across) and distance (down), and beside it how much bare land there is. */
  groove(): Uint8Array;
}

/**
 * Cuts the record. Loud music needs wide grooves, so it takes more room; between two tracks the groove
 * hurries on and leaves a bare ring. Without `peaks` the music is made up from the seed.
 */
export function deckCut(duration: number, chapters: string, peaks: string, seed: number): DeckRecord {
  const { outer, inner } = deckSize;
  const starts = [0, ...deckTimes(chapters, duration)].slice(0, 40);
  const given = (peaks.match(/\d*\.?\d+/g) ?? []).map(Number);
  const top = Math.max(...given, 1e-6);
  const track = (t: number) => {
    let i = starts.length - 1;
    while (i && starts[i] > t) i--;
    return i;
  };
  const level = (t: number) => {
    if (given.length > 1) {
      const p = clamp(t / duration) * (given.length - 1), i = Math.min(given.length - 2, Math.floor(p));
      return clamp((given[i] + (given[i + 1] - given[i]) * (p - i)) / top);
    }
    const i = track(t), from = starts[i], to = starts[i + 1] ?? duration, p = (t - from) / (to - from);
    // Passages: a track has five to nine of them, each at its own level.
    const parts = 5 + Math.floor(hash(i, seed, 1) * 5), k = Math.floor(p * parts), f = p * parts - k;
    const of = (n: number) => (n < 0 || n >= parts ? 0.12 : 0.2 + 0.8 * hash(i * 17 + n, seed, 2) ** 0.8);
    const now = of(k) + (of(k + 1) - of(k)) * smooth(0.93, 1, f);
    return clamp((0.45 + 0.55 * hash(i, seed, 3)) * now * (0.85 + 0.3 * noise1(t * 0.3, seed)) * smooth(0, 0.012, p) * smooth(1, 0.975, p));
  };

  const n = 1400, sum = new Float64Array(n + 1);
  const gap = 0.02 * Math.min(1, 8 / starts.length); // share of the width a bare ring takes
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + (0.55 + 0.9 * level(((i + 0.5) / n) * duration)) / n;
  const bare = gap * sum[n];
  const cell = duration / n;
  for (let k = 1; k < starts.length; k++) {
    const j = clamp(Math.round(starts[k] / cell), 1, n);
    for (let i = j; i <= n; i++) sum[i] += bare;
  }
  const all = sum[n];
  const radius = (t: number) => {
    const p = clamp(t / duration) * n, i = Math.min(n - 1, Math.floor(p));
    return outer - ((outer - inner) * (sum[i] + (sum[i + 1] - sum[i]) * (p - i))) / all;
  };
  const time = (r: number) => {
    const want = (clamp((outer - r) / (outer - inner)) * all);
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (sum[m] <= want) lo = m; else hi = m; }
    return ((lo + clamp((want - sum[lo]) / (sum[lo + 1] - sum[lo] || 1))) / n) * duration;
  };

  const groove = () => {
    const out = new Uint8Array(deckRows * deckCols * 4);
    const rings = starts.slice(1).map((t) => { const i = clamp(Math.round(t / cell), 1, n); return [outer - ((outer - inner) * sum[i]) / all, outer - ((outer - inner) * (sum[i] - bare)) / all]; });
    const beat = new Float32Array(deckCols);
    for (let row = 0; row < deckRows; row++) {
      const r = (row + 0.5) / deckRows;
      const t = time(r), i = track(t), loud = r > outer || r < inner ? 0 : level(t);
      const land = r > outer ? smooth(outer, outer + 0.004, r) : r < inner ? smooth(inner, inner - 0.003, r)
        : Math.max(0, ...rings.map(([a, b]) => smooth(a - 0.0015, a + 0.0005, r) * smooth(b + 0.0015, b - 0.0005, r)));
      // A bar of music lasts about one turn, so its beats lie side by side and draw a slow spiral.
      const beats = [4, 3, 4, 8, 2, 6][Math.floor(hash(i, seed, 5) * 6)], sway = hash(i, seed, 6) - 0.5;
      const from = starts[i], to = starts[i + 1] ?? duration, lead = ((t - from) / Math.max(1, to - from)) * (sway + Math.sign(sway) * 0.35);
      const punch = 0.25 + 0.6 * hash(i, seed, 7), grain = hash(row, seed, 8) - 0.5;
      for (let c = 0; c < deckCols; c++) {
        const p = ((c / deckCols + lead) * beats) % 1;
        const q = p < 0 ? p + 1 : p;
        beat[c] = Math.exp(-q * 5) * smooth(0, 0.05, q) * 1.5 + 0.35 * Math.exp(-((q + 0.5) % 1) * 9);
      }
      for (let c = 0; c < deckCols; c++) {
        const a = clamp(loud * (1 - punch + punch * beat[c]) + loud * 0.3 * grain);
        const o = (row * deckCols + c) * 4;
        out[o] = a * 255;
        out[o + 1] = land * 255;
        out[o + 2] = clamp(0.5 + grain) * 255;
        out[o + 3] = 255;
      }
    }
    return out;
  };
  return { radius, time, groove };
}
