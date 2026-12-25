import { clamp, mix, stream } from '../../core';
import type { InkWord } from './word';
import { InkSolver, InkWater, inkGrid, type InkGrid } from './water';

/** One run of the water, kept: the maps at moments that lie closer together where it moves fast. */
export interface InkFilm {
  g: InkGrid;
  times: number[];
  /** For each moment, one or two maps. A map that did not exist yet is missing. */
  maps: Int16Array[][];
}
/** One step of 16 bits, in units. */
export const INK_STEP = 1 / 12000;
/** A film's map at any moment, for the graphics card. Before the map began: where everything is. */
export function inkLook(film: InkFilm, s: number, which: number, out: Float32Array) {
  const { times } = film;
  let lo = 0, hi = times.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (times[m] <= s) lo = m; else hi = m; }
  const k = clamp((s - times[lo]) / (times[hi] - times[lo] || 1)), a = film.maps[lo][which], b = film.maps[hi][which];
  if (!b) { out.fill(0); return; }
  const p = (1 - k) * INK_STEP, q = k * INK_STEP;
  if (a) for (let i = 0; i < out.length; i++) out[i] = a[i] * p + b[i] * q;
  else for (let i = 0; i < out.length; i++) out[i] = b[i] * INK_STEP;
}

/** A drop and the thread it hangs from: lower end, radius, length upwards. The first map of the bloom knows them at its start. */
export type InkBlob = [x: number, y: number, r: number, long: number];
export interface InkPlan {
  word: InkWord;
  /** The black drop with its followers, in the bloom's first moment. */
  drops: InkBlob[];
  /** The other drop, and the moment it comes in. */
  second: InkBlob;
  enter: number;
  /** Lengths of the three films. */
  bloom: number;
  form: number;
  loose: number;
}
export interface InkTuning { word: InkWord; heavy: number; roll: number; fine: number; drop: number; current: number; seed: number }
export interface InkTank {
  plan: InkPlan;
  /** `form` is whole, both maps of it. */
  formed: boolean;
  /** The drop opening; the word coming apart into a cloud, shown backwards; the word raining out. */
  bloom: InkFilm;
  /** Its second map leads on to the cloud. */
  form: InkFilm;
  loose: InkFilm;
}

const inkBlob = (x: number, y: number, blobs: readonly InkBlob[]) => {
  let near = 9;
  for (let i = 0; i < blobs.length; i++) {
    const b = blobs[i], p = x - b[0], q = y - b[1], k = q < 0 ? q : q > b[3] ? q - b[3] : 0, d = Math.sqrt(p * p + k * k) - b[2];
    if (d < near) near = d;
  }
  return near;
};
const inkSoft = (d: number, e: number) => { const k = clamp(0.5 - d / (2 * e)); return k * k * (3 - 2 * k); };

/** Eddies of about one size, as spin: a stream function made of a few waves, seeded. */
function inkEddies(g: InkGrid, size: number, seed: number, out: Float32Array, force: number) {
  const rnd = stream(seed), waves = Array.from({ length: 14 }, () => { const a = rnd() * 6.2832, k = (6.2832 / size) * (0.7 + 0.7 * rnd()); return [Math.cos(a) * k, Math.sin(a) * k, rnd() * 6.2832]; });
  for (let j = 0, n = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++, n++) {
    const x = g.x0 + i * g.cell, y = g.y0 + j * g.cell;
    let s = 0;
    for (const [a, b, c] of waves) s += Math.cos(a * x + b * y + c);
    out[n] += (force * s) / 2.65;
  }
}

/** Small unrest along the undersides (or the upper sides) of a shape: where heavy hangs over light it grows into fingers. */
function inkUnrest(g: InkGrid, shape: Float32Array, size: number, seed: number, out: Float32Array, force: number, side: 1 | -1) {
  const { nx, ny } = g, seedling = new Float32Array(out.length);
  inkEddies(g, size, seed, seedling, force);
  for (let j = 2; j < ny - 2; j++) for (let i = 2, n = j * nx + 2; i < nx - 2; i++, n++) {
    const edge = clamp((shape[n + nx * 2] - shape[n - nx * 2]) * side), flat = Math.abs(shape[n + 2] - shape[n - 2]);
    out[n] += seedling[n] * edge * clamp(1 - flat);
  }
}

/** Runs the three films into a tank that can be looked at meanwhile. A generator, so that whoever asks decides how long to work at a time. */
export function* inkTank(o: InkTuning): Generator<InkTank, void> {
  const { word } = o, { wide, tall } = word, W = wide / 2, H = tall / 2, cell = 0.0116;
  const pack = (m: Float32Array) => { const a = new Int16Array(m.length), k = 1 / INK_STEP; for (let i = 0; i < m.length; i++) { const v = m[i] * k; a[i] = v > 32767 ? 32767 : v < -32767 ? -32767 : v; } return a; };
  /** One film: forces push, the water answers, a picture is kept after every step. */
  function* run(name: 'bloom' | 'form' | 'loose', g: InkGrid, water: InkWater, length: number, steps: number, force: (s: number, dt: number) => { swell?: Float32Array; px?: number; py?: number }, watch?: (dt: number) => void): Generator<InkTank, InkFilm> {
    const film = tank[name] = { g, times: [0], maps: [water.maps.map(pack)] }, even = length / steps;
    let s = 0, dt = even;
    while (s < length - 1e-6) {
      const f = force(s, dt), px = f.px ?? 0, py = f.py ?? 0;
      water.solve(f.swell);
      let fast = 0;
      for (let n = 0; n < water.u.length; n += 3) fast = Math.max(fast, Math.abs(water.u[n] + px) + Math.abs(water.v[n] + py));
      dt = Math.min(length - s, clamp((4.5 * g.cell) / (fast + 1e-6), even * 0.7, even * 1.5));
      watch?.(dt);
      water.carry(dt, px, py);
      s += dt;
      film.times.push(s);
      film.maps.push(water.maps.map(pack));
      yield tank;
    }
    return film;
  }
  /** Weight of the ink, as spin: heavy water beside light water starts to turn. */
  const sink = (g: InkGrid, spin: Float32Array, load: Float32Array, k: number) => {
    const { nx, ny } = g, q = (-k * 0.5) / g.cell;
    for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) spin[n] += (load[n + 1] - load[n - 1]) * q;
  };
  const calm = (spin: Float32Array, k: number) => { const q = Math.exp(-k); for (let n = 0; n < spin.length; n++) spin[n] *= q; };

  /* ---- the drop ---- */
  const fall = clamp(tall / 0.95, 1, 1.9);         // a tall stage is a deep tank
  const r = 0.15 * o.drop, cx = -0.04 * W, plan: InkPlan = {
    word, drops: [[cx, H + r * 0.7, r, 0], [cx + r * 0.2, H + r, r * 0.42, 0.6], [cx - r * 1.9, H + r * 1.3, r * 0.5, 0.1], [cx + r * 1.9, H + r * 1.5, r * 0.55, 0.1]],
    second: [0.2 * W, H + 0.1, 0.08 * o.drop, 0], enter: 0.8, bloom: 1.3, form: 0.8, loose: 2.4,
  };
  const g = inkGrid(-W - 0.085, W + 0.085, -H - 0.085, H + r * 2.4, cell), N = g.nx * g.ny, soft = g.cell * 1.5;
  const none = (): InkFilm => ({ g, times: [0], maps: [[]] }), tank: InkTank = { plan, formed: false, bloom: none(), form: none(), loose: none() };
  /** How much of the grid's cells a set of drops fills, seen through a map. */
  const soak = (m: Float32Array, blobs: readonly InkBlob[], out: Float32Array) => {
    for (let j = 0, n = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++, n++) out[n] = inkSoft(inkBlob(g.x0 + i * g.cell + m[2 * n], g.y0 + j * g.cell + m[2 * n + 1], blobs), soft);
  };
  const water = new InkWater(g), load = new Float32Array(N), swell = new Float32Array(N), red = new Float32Array(N);
  water.maps.push(new Float32Array(N * 2));
  inkEddies(g, 0.13, o.seed * 7 + 1, water.spin, 6 * o.roll);
  soak(water.maps[0], plan.drops, load);
  sink(g, water.spin, load, 2.4 * fall);
  yield* run('bloom', g, water, plan.bloom, 50, (s, dt) => {
    const open = 2.4 * clamp(1 - s / 1.2);
    soak(water.maps[0], plan.drops, load);
    for (let n = 0; n < N; n++) swell[n] = load[n] * open;
    if (s >= plan.enter && water.maps.length < 2) {
      water.maps.push(new Float32Array(N * 2));
      soak(water.maps[1], [plan.second], red);
      sink(g, water.spin, red, 6 * fall);
    }
    if (water.maps[1]) {
      soak(water.maps[1], [plan.second], red);
      for (let n = 0; n < N; n++) { const k = red[n]; if (k > load[n]) load[n] = k; swell[n] = Math.max(swell[n] * (1 - k), k * 1.6); }
    }
    sink(g, water.spin, load, 3.2 * fall * o.heavy * dt);
    calm(water.spin, dt * (0.5 + 1.2 * clamp((s - 0.5) / 0.4)));
    return { swell, py: -0.45 * Math.max(0, tall - 0.95) };
  });

  /* ---- the word, towards the cloud ---- */
  const G = inkGrid(-W - 0.08, W + 0.08, -H - 0.08, H + 0.08, cell), M = G.nx * G.ny, solver = new InkSolver(G);
  const letters = new Float32Array(M), rest = new Float32Array(M), weight = new Float32Array(M), zero = new Float32Array(M * 2);
  /** The letters as the grid sees them: how much of each cell is ink. */
  const print = new Float32Array(M);
  for (let j = 0, n = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++, n++) {
    const a = Math.floor(((G.x0 + i * G.cell + W) / wide) * word.w), b = Math.floor(((G.y0 + j * G.cell + H) / tall) * word.h);
    print[n] = a < 0 || b < 0 || a >= word.w || b >= word.h ? 0.3 : word.sd[b * word.w + a];
  }
  const weigh = (m: Float32Array) => {
    const { nx, ny, cell: e } = G, top = nx - 1.001, high = ny - 1.001;
    for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) {
      let x = i + m[2 * n] / e, y = j + m[2 * n + 1] / e;
      x = x < 0 ? 0 : x > top ? top : x; y = y < 0 ? 0 : y > high ? high : y;
      const a = x | 0, b = y | 0, p = x - a, q = y - b, k = b * nx + a;
      letters[n] = inkSoft((print[k] * (1 - p) + print[k + 1] * p) * (1 - q) + (print[k + nx] * (1 - p) + print[k + nx + 1] * p) * q, e * 1.2);
    }
  };
  /** Held up, the word weighs nothing; only what has left its shape does. That is what lets it rain from its edges. */
  const hang = (held: number) => { for (let n = 0; n < M; n++) weight[n] = letters[n] - rest[n] * held; };
  weigh(zero);
  rest.set(letters);
  const stir = new Float32Array(M);
  const back = new InkWater(G, solver);
  back.maps.push(new Float32Array(M * 2));
  inkUnrest(G, rest, 0.075, o.seed * 3 + 8, back.spin, 14, -1);
  inkEddies(G, 0.34, o.seed * 13 + 5, stir, 24 * o.roll);
  for (let j = 0, n = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++, n++) stir[n] *= clamp((Math.min(i, G.nx - 1 - i, j, G.ny - 1 - j) * G.cell - 0.04) / 0.22);
  const flows: { dt: number; u: Float32Array; v: Float32Array }[] = [];
  const form = yield* run('form', G, back, plan.form, 22, (s, dt) => {
    weigh(back.maps[0]);
    hang(1 - clamp((s - 0.35) / 0.3));
    sink(G, back.spin, weight, -5 * dt * clamp(1 - s / plan.form));
    const k = dt * clamp((s - 0.1) / 0.2) * clamp(1 - s / (plan.form * 0.75));
    for (let n = 0; n < M; n++) back.spin[n] += stir[n] * k;
    calm(back.spin, dt * 4 * clamp((s - plan.form * 0.6) / (plan.form * 0.4)));
    return {};
  }, (dt) => { flows.push({ dt, u: back.u.slice(), v: back.v.slice() }); });
  /* The same water once more, from the cloud to the word: where each place will be when the cloud is whole. */
  const fore = new InkWater(G, solver);
  fore.maps.push(new Float32Array(M * 2));
  form.maps[form.maps.length - 1].push(pack(fore.maps[0]));
  for (let i = flows.length - 1; i >= 0; i--) {
    for (let n = 0; n < M; n++) { fore.u[n] = -flows[i].u[n]; fore.v[n] = -flows[i].v[n]; }
    fore.carry(flows[i].dt);
    form.maps[i].push(pack(fore.maps[0]));
    yield tank;
  }
  tank.formed = true;

  /* ---- the word, raining out ---- */
  const rain = new InkWater(G, solver);
  rain.maps.push(new Float32Array(M * 2));
  const thin = clamp(word.stroke / 0.05, 0.3, 1);  // fine strokes would be gone before they were read
  inkUnrest(G, rest, mix(0.045, 0.13, o.fine), o.seed * 5 + 2, rain.spin, 9 * thin, 1);
  yield* run('loose', G, rain, plan.loose, 54, (s, dt) => {
    weigh(rain.maps[0]);
    hang(1 - clamp((s - 0.7) / 0.35));
    sink(G, rain.spin, weight, 2.6 * o.heavy * dt * mix(thin, 1, clamp((s - 0.6) / 0.4)));
    const c = clamp((s - 0.95) / 0.8);
    return { px: o.current * 2.5 * c * c };
  });
}
