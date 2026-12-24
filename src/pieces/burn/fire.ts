import { clamp, hash, smooth, stream } from '../../core';

/**
 * Where the fire is going to be, and when. A front leaves the hot spot and runs through a film that is not equally
 * thick everywhere; every cell of a coarse grid gets the moment it is reached. Computed once, so any frame can ask.
 */
export interface BurnGrid {
  cols: number;
  rows: number;
  /** Centre of a cell, in stage heights. */
  step: number;
  aspect: number;
  /** How willingly each cell burns; around 1. */
  speed: Float32Array;
}

const burnBump = (x: number, y: number, seed: number) => {
  const i = Math.floor(x), j = Math.floor(y), a = smooth(0, 1, x - i), b = smooth(0, 1, y - j);
  const at = (p: number, q: number) => hash(i + p, j + q, seed);
  return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
};

export function burnGrid(width: number, height: number, seed: number): BurnGrid {
  const px = Math.max(width, height) / 144;
  const cols = Math.max(8, Math.ceil(width / px)), rows = Math.max(8, Math.ceil(height / px));
  const speed = new Float32Array(cols * rows);
  // Noise is measured against the short side, so a portrait burns in the same handwriting.
  const k = px / Math.min(width, height);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const u = x * k, v = y * k;
      const n = burnBump(u * 3.1, v * 3.1, seed) * 0.55 + burnBump(u * 7.3, v * 7.3, seed + 31) * 0.3 + burnBump(u * 15, v * 15, seed + 77) * 0.15;
      speed[y * cols + x] = Math.exp((n - 0.5) * 3.6);
    }
  }
  return { cols, rows, step: px / height, aspect: width / height, speed };
}

/** Times of arrival from the cells in `from` (with their head start), in stage heights of average film. `wind` hurries the front along a direction. */
export function burnArrival(g: BurnGrid, from: readonly { cell: number; t: number }[], wind: readonly [number, number] = [0, 0]) {
  const { cols, rows, step, speed } = g;
  const T = new Float32Array(cols * rows).fill(1e6);
  const heap: number[] = [], due: number[] = [];
  const push = (cell: number, t: number) => {
    let i = heap.length;
    heap.push(cell); due.push(t);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (due[up] <= t) break;
      heap[i] = heap[up]; due[i] = due[up];
      i = up;
    }
    heap[i] = cell; due[i] = t;
  };
  const pop = () => {
    const cell = heap.pop()!, t = due.pop()!;
    if (!heap.length) return;
    let i = 0;
    for (;;) {
      let k = i * 2 + 1;
      if (k >= heap.length) break;
      if (k + 1 < heap.length && due[k + 1] < due[k]) k++;
      if (due[k] >= t) break;
      heap[i] = heap[k]; due[i] = due[k];
      i = k;
    }
    heap[i] = cell; due[i] = t;
  };
  for (const s of from) if (s.t < T[s.cell]) { T[s.cell] = s.t; push(s.cell, T[s.cell]); }
  while (heap.length) {
    const c = heap[0], t = due[0];
    pop();
    if (t > T[c]) continue;
    const x = c % cols, y = (c / cols) | 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy;
        if ((!dx && !dy) || X < 0 || Y < 0 || X >= cols || Y >= rows) continue;
        const n = Y * cols + X, far = dx && dy ? Math.SQRT2 : 1;
        const push1 = clamp(1 + (dx * wind[0] + dy * wind[1]) / far, 0.45, 3);
        const next = Math.fround(t + (far * step) / (speed[n] * push1)); // as the grid will remember it
        if (next < T[n]) { T[n] = next; push(n, next); }
      }
    }
  }
  return T;
}

/** The whole burn on its own: one hot spot, and a few weak places that blister open before the front gets there. 0..2. */
export function burnSpread(g: BurnGrid, x: number, y: number, seed: number) {
  const { cols, rows } = g;
  const cell = (u: number, v: number) => clamp(Math.floor(v * rows), 0, rows - 1) * cols + clamp(Math.floor(u * cols), 0, cols - 1);
  const alone = burnArrival(g, [{ cell: cell(x, y), t: 0 }]);
  const rnd = stream(seed * 13 + 5);
  const from = [{ cell: cell(x, y), t: 0 }];
  const short = Math.min(1, g.aspect);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5 + rnd() * 0.16) * Math.PI * 2, r = short * (0.24 + 0.34 * rnd());
    const u = x + (Math.cos(a) * r) / g.aspect, v = y + Math.sin(a) * r;
    if (u < 0.04 || u > 0.96 || v < 0.05 || v > 0.95) continue;
    const c = cell(u, v);
    from.push({ cell: c, t: alone[c] * (0.52 + 0.3 * rnd()) });
  }
  const T = burnArrival(g, from);
  let last = 0;
  for (const t of T) last = Math.max(last, t);
  // The heat has been in the film for a while when it gives way: the first stretch goes nearly at once.
  const lag = (t: number) => (t * t) / (t + 0.22);
  return T.map((t) => (2 * lag(t / last)) / lag(1));
}
