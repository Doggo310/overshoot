import { InputTrack, clamp, hash, type SimSpec } from '../../core';
import type { TemperGrid, TemperWord } from './setting';

export const TEMPER_DT = 1 / 60;
/** Temperatures are in thousands of kelvin. The shop is warm. */
export const TEMPER_COOL = 0.38;

/**
 * Three bodies on one grid: the skin of the letters, their core, and the plate they stand on.
 * Letters and plate share cells but not temperatures, so a letter keeps a sharp edge.
 */
export interface TemperState {
  skin: Float32Array;
  core: Float32Array;
  plate: Float32Array;
  /** New oxide on bare steel: 1 is a full black scale. */
  oxide: Float32Array;
  wet: Float32Array;
  /** The torch: place, speed per step, how far open. */
  torch: [number, number, number, number, number];
}
export interface TemperCue {
  /** Set point of each letter, 0..1. */
  heat: (letter: number) => number;
  /** Where the water line is along its way, in world units, and where the heat front is. */
  jet: number;
  front: number;
  /** Set point the fire is banked at, before the first blow and behind the last heat. */
  bank: number;
  /** Nothing grows on steel that is still under its old scale. */
  bare: boolean;
}
export interface TemperSet {
  grid: TemperGrid;
  word: TemperWord;
  /** Kelvin / 1000 at full heat. */
  peak: number;
  conduct: number;
  seed: number;
  /** Direction in which the water line travels. */
  way: [number, number];
  cue: (t: number) => TemperCue;
  hand: (x: number, y: number, t: number) => [number, number];
}

/** Smooth noise over the plate, 0..1: where the water takes hold first. */
export function temperPatch(x: number, y: number, seed: number): number {
  const n = (a: number, b: number, k: number) => {
    const i = Math.floor(a), j = Math.floor(b), f = a - i, g = b - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    const h = (p: number, q: number) => hash(p + 50, q + 50, seed + k);
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
  };
  return clamp((n(x * 11, y * 11, 0) * 0.62 + n(x * 27, y * 27, 9) * 0.38 - 0.5) * 1.7 + 0.5);
}

export function temperHeat(s: TemperSet): SimSpec<TemperState> {
  const { grid: { nx, ny, cell, x0, y0 }, word: { cover, deep, letter, units } } = s;
  const n = nx * ny;
  const spread = Math.min(0.23, ((0.0004 + 0.0021 * s.conduct) * TEMPER_DT) / (cell * cell));
  const patch = new Float32Array(n), along = new Float32Array(n), rim = new Float32Array(n);
  for (let j = 0, i = 0; j < ny; j++) for (let k = 0; k < nx; k++, i++) {
    const x = x0 + (k + 0.5) * cell, y = y0 + (j + 0.5) * cell;
    patch[i] = temperPatch(x, y, s.seed);
    along[i] = x * s.way[0] + y * s.way[1];
    // Side walls: the share of its neighbours a cell has lost to the air.
    if (cover[i] > 0) for (const q of [i - 1, i + 1, i - nx, i + nx]) rim[i] += Math.max(0, cover[i] - (cover[q] ?? 0)) / Math.max(cover[i], 0.2) / 4;
  }
  const next = new Float32Array(n);
  const set = new Float32Array(units);
  const even = (f: Float32Array, solid: boolean) => {
    next.set(f);
    for (let j = 1; j < ny - 1; j++) for (let i = j * nx + 1, e = i + nx - 2; i < e; i++) {
      if (solid) {
        const c = cover[i];
        if (c < 0.02) continue;
        const v = f[i], a = Math.min(c, cover[i - 1]), b = Math.min(c, cover[i + 1]), d = Math.min(c, cover[i - nx]), u = Math.min(c, cover[i + nx]);
        next[i] = v + (spread * (a * (f[i - 1] - v) + b * (f[i + 1] - v) + d * (f[i - nx] - v) + u * (f[i + nx] - v))) / c;
      } else next[i] = f[i] + spread * (f[i - 1] + f[i + 1] + f[i - nx] + f[i + nx] - 4 * f[i]);
    }
    f.set(next);
  };
  const warm = () => new Float32Array(n).fill(TEMPER_COOL);
  const still = new InputTrack();
  const spec: SimSpec<TemperState> = {
    dt: TEMPER_DT,
    every: 30,
    // The word has been lying in a banked fire: a second of it, so that a loop ends where it began.
    init: () => {
      const q: TemperState = { skin: warm(), core: warm(), plate: warm(), oxide: new Float32Array(n), wet: new Float32Array(n), torch: [0, 0, 0, 0, 0] };
      for (let i = 70; i > 0; i--) spec.advance(q, -i * TEMPER_DT, still);
      q.oxide.fill(0);
      return q;
    },
    clone: (q) => ({ skin: q.skin.slice(), core: q.core.slice(), plate: q.plate.slice(), oxide: q.oxide.slice(), wet: q.wet.slice(), torch: [...q.torch] }),
    advance(q, t, input: InputTrack) {
      const { skin, core, plate, oxide, wet } = q;
      const now = s.cue(t + TEMPER_DT);
      // A slab that never gets past dull red is still banked at the same red.
      const low = clamp((s.peak - 0.55) / 0.85, 0.3, 1), bank = now.bank ** low;
      for (let i = 0; i < units; i++) set[i] = now.heat(i) ** low;
      even(skin, true); even(core, true); even(plate, false);
      // The torch follows the hand closely. Let go, it swings on a little and goes out by itself.
      const touch = input.at(t + TEMPER_DT), flameAt = q.torch;
      let [ax, ay] = flameAt;
      if (touch.down) {
        const [hx, hy] = s.hand(touch.x, touch.y, t);
        if (flameAt[4] < 0.05) { flameAt[0] = ax = hx; flameAt[1] = ay = hy; flameAt[2] = flameAt[3] = 0; }
        const px = flameAt[0], py = flameAt[1];
        flameAt[0] += (hx - px) * 0.5; flameAt[1] += (hy - py) * 0.5;
        flameAt[2] += (flameAt[0] - px - flameAt[2]) * 0.6; flameAt[3] += (flameAt[1] - py - flameAt[3]) * 0.6;
        flameAt[4] = 1;
      } else if (flameAt[4] > 0) {
        flameAt[0] += flameAt[2]; flameAt[1] += flameAt[3];
        flameAt[2] *= 0.86; flameAt[3] *= 0.86;
        flameAt[4] = flameAt[4] < 0.02 ? 0 : flameAt[4] * 0.8;
      }
      const lit = flameAt[4], bx = flameAt[0], by = flameAt[1], len = (bx - ax) ** 2 + (by - ay) ** 2;
      // It draws a line between two steps, so its heat per place falls with its speed.
      const flame = 1 / (0.034 * 0.034), strength = (lit * 1.0) / (1 + Math.sqrt(len) / 0.045), dt = TEMPER_DT;
      for (let j = 0, i = 0; j < ny; j++) for (let k = 0; k < nx; k++, i++) {
        const c = cover[i], x = x0 + (k + 0.5) * cell, y = y0 + (j + 0.5) * cell;
        const past = now.jet - along[i];
        let gain = 0;
        if (lit > 0) {
          const p = len > 0 ? clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / len) : 0;
          const d = ((x - ax - (bx - ax) * p) ** 2 + (y - ay - (by - ay) * p) ** 2) * flame;
          if (d < 7) gain = 1 - Math.exp(-Math.exp(-d) * strength);
        }
        if (past > 0 && past < 0.6) wet[i] = Math.max(wet[i], Math.min(1, past * 14));
        if (c > 0.02) {
          let S = skin[i], C = core[i];
          // The last heat runs along inside the letters; it has no edge, only a slope.
          const roll = (x - now.front) / (x > now.front ? 0.20 : 0.30), wave = now.front > -9 ? Math.exp(-roll * roll) : 0;
          const want = now.front > -9 ? Math.max(wave * 1.02, bank * clamp((now.front - x) / 0.25)) : past > 0 ? 0 : set[letter[i]];
          if (want > 0) C += (TEMPER_COOL + (s.peak - TEMPER_COOL) * want * (0.68 + 0.33 * deep[i]) - C) * dt * (now.front > -9 ? 20 : 10);
          const flow = (C - S) * dt * (now.front > -9 ? 32 : want > 0 ? 15 : 4.6);
          S += flow; C -= flow * (want > 0 ? 0.42 : 0.13);
          // Radiation, more of it where there is a side wall as well.
          const lost = (S * S * S * S - 0.021) * dt * (0.075 + 0.62 * rim[i]);
          S -= lost;
          if (want <= 0) C -= (C - TEMPER_COOL) * dt * 0.7;
          if (past > 0 && past < 0.42) S -= (S - TEMPER_COOL) * (1 - Math.exp(-dt * 34 * (0.42 + 0.58 * patch[i])));
          // Above some 700 degrees water floats on its own steam and takes little; below, it bites.
          if (wet[i] > 0) S -= (S - TEMPER_COOL) * wet[i] * dt * (S > 0.98 ? 1.2 : 6.5);
          S += (1.56 - S) * gain;
          C += (1.42 - C) * gain * 0.45;
          if (now.bare && S > 0.56) {
            const grow = (now.front > -9 ? 8200 * Math.exp(-5.5 / S) : 620 * Math.exp(-8.56 / S)) * dt * clamp((S - 0.56) * 3);
            oxide[i] = Math.min(1.2, Math.sqrt(oxide[i] * oxide[i] + grow));
          }
          skin[i] = S; core[i] = C;
        }
        let P = plate[i];
        const edge = c > 0 ? c : Math.max(cover[i - 1] ?? 0, cover[i + 1] ?? 0, cover[i - nx] ?? 0, cover[i + nx] ?? 0) * 0.5;
        if (edge > 0) P += ((c > 0.02 ? core[i] : core[cover[i - 1] > 0.02 ? i - 1 : cover[i + 1] > 0.02 ? i + 1 : cover[i - nx] > 0.02 ? i - nx : cover[i + nx] > 0.02 ? i + nx : i]) - P) * edge * dt * 2.2;
        P -= (P - TEMPER_COOL) * dt * (1.6 + wet[i] * 7);
        P += (1.5 - P) * gain * 0.92;
        plate[i] = P;
        wet[i] *= 1 - dt * (1.1 + 2.2 * Math.max(0, (c > 0.02 ? skin[i] : P) - 0.4));
      }
    },
  };
  return spec;
}
