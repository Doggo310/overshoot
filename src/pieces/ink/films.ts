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

/** A drop and the thread it hangs from: lower end, radius, length upwards. The first map of a film knows them at its start. */
export type InkBlob = [x: number, y: number, r: number, long: number];
export interface InkPlan {
  word: InkWord;
  /** Height of the surface. */
  line: number;
  /** The black drop with its followers, and others that fall further back, each at the first moment of its film. */
  drops: InkBlob[];
  distant: InkBlob[];
  /** The other drop, and the moment it comes in. */
  second: InkBlob;
  enter: number;
  /** Lengths of the films. */
  bloom: number;
  deep: number;
  form: number;
  loose: number;
}
export interface InkTuning { word: InkWord; heavy: number; roll: number; fine: number; drop: number; current: number; seed: number }
/** The drop opening; the ones behind it; the word coming apart into a cloud, shown backwards, with a second map that leads on to the cloud; the word raining out. */
export type InkReel = 'bloom' | 'deep' | 'form' | 'loose';
export interface InkTank {
  plan: InkPlan;
  films: Record<InkReel, InkFilm>;
  /** What is left to work out for each. Whoever asks decides how long to work at a time, and in which order. */
  work: Record<InkReel, Generator<void, void> | null>;
}
/** One step of the work on a film. False when there is nothing left to do. */
export function inkWork(tank: InkTank, name: InkReel) {
  if (tank.work[name]?.next().done) tank.work[name] = null;
  return !!tank.work[name];
}

/** How much thinner the ink of a drop is after so long: it has spread that much. */
export const inkWide = (s: number, k = INK_OPEN) => { const q = Math.min(s, 1.1); return Math.exp(-0.5 * k * (q - (q * q) / 2.2)); };
/** How fast a drop opens at first, per second; it stops after 1.1. */
const INK_OPEN = 4.4;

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

/** Sets up the films. They do not need each other, so any of them can be asked for first. */
export function inkTank(o: InkTuning): InkTank {
  const { word } = o, { wide, tall } = word, W = wide / 2, H = tall / 2, cell = 0.0116;
  const pack = (m: Float32Array) => { const a = new Int16Array(m.length), k = 1 / INK_STEP; for (let i = 0; i < m.length; i++) { const v = m[i] * k; a[i] = v > 32767 ? 32767 : v < -32767 ? -32767 : v; } return a; };
  /** One film: forces push, the water answers, a picture is kept after every step. */
  function* run(name: InkReel, g: InkGrid, water: InkWater, length: number, steps: number, force: (s: number, dt: number) => { swell?: Float32Array; add?: (u: Float32Array, v: Float32Array) => void; px?: number; py?: number }, watch?: (dt: number) => void): Generator<void, InkFilm> {
    const film = tank.films[name] = { g, times: [0], maps: [water.maps.map(pack)] }, even = length / steps;
    let s = 0, dt = even;
    while (s < length - 1e-6) {
      const f = force(s, dt), px = f.px ?? 0, py = f.py ?? 0;
      water.solve(f.swell);
      f.add?.(water.u, water.v);
      let fast = 0;
      for (let n = 0; n < water.u.length; n += 3) fast = Math.max(fast, Math.abs(water.u[n] + px) + Math.abs(water.v[n] + py));
      dt = Math.min(length - s, clamp((4.5 * g.cell) / (fast + 1e-6), even * 0.7, even * 1.5));
      watch?.(dt);
      water.carry(dt, px, py);
      s += dt;
      film.times.push(s);
      film.maps.push(water.maps.map(pack));
      yield;
    }
    return film;
  }
  /** Weight of the ink, as spin: heavy water beside light water starts to turn. */
  const sink = (g: InkGrid, spin: Float32Array, load: Float32Array, k: number) => {
    const { nx, ny } = g, q = (-k * 0.5) / g.cell;
    for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) spin[n] += (load[n + 1] - load[n - 1]) * q;
  };
  const calm = (spin: Float32Array, k: number) => { const q = Math.exp(-k); for (let n = 0; n < spin.length; n++) spin[n] *= q; };
  /** How much of a grid's cells a set of drops fills, seen through a map. */
  const soak = (g: InkGrid, m: Float32Array, blobs: readonly InkBlob[], out: Float32Array) => {
    for (let j = 0, n = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++, n++) out[n] = inkSoft(inkBlob(g.x0 + i * g.cell + m[2 * n], g.y0 + j * g.cell + m[2 * n + 1], blobs), g.cell * 1.5);
  };

  const fall = clamp(tall / 0.95, 1, 1.9);         // a tall stage is a deep tank
  const line = H - 0.05, room = clamp(wide / 1.1, 0.85, 1), r = 0.088 * o.drop * room, cx = -0.02 * W, plan: InkPlan = {
    word, line, drops: [[cx, line + r * 1.1, r, 0], [cx + r * 0.45, line + r * 1.6, r * 0.3, 0.6], [cx - r * 0.7, line + r * 2.4, r * 0.4, 0], [cx + r * 1.7, line + r * 2.5, r * 0.46, 0]],
    distant: [[-0.62 * W, line + 0.05, 0.05, 0], [0.56 * W, line + 0.09, 0.062, 0], [-0.6 * W, line + 0.1, 0.016, 0.4], [0.57 * W, line + 0.12, 0.018, 0.4]],
    second: [mix(0.02, -0.24, clamp((wide - 1) / 0.3)) * W, line + 0.065, 0.06 * o.drop, 0], enter: 0.8, bloom: 1.3, deep: 1.3, form: 0.8, loose: 2.4,
  };
  const at0 = (g: InkGrid): InkFilm => ({ g, times: [0], maps: [[]] });

  /* ---- the drop ---- */
  const g = inkGrid(-W - 0.085, W + 0.085, -H - 0.085, line + r * 3.6, 0.0142);
  function* bloom(): Generator<void, void> {
    const N = g.nx * g.ny, water = new InkWater(g), load = new Float32Array(N), swell = new Float32Array(N), red = new Float32Array(N);
    water.maps.push(new Float32Array(N * 2));
    inkEddies(g, 0.3, o.seed * 7 + 1, water.spin, 2.4 * o.roll);
    soak(g, water.maps[0], plan.drops, load);
    sink(g, water.spin, load, 2.6 * fall);
    yield* run('bloom', g, water, plan.bloom, 50, (s, dt) => {
      const open = INK_OPEN * clamp(1 - s / 1.1);
      soak(g, water.maps[0], plan.drops, load);
      for (let n = 0; n < N; n++) swell[n] = load[n] * open;
      if (s >= plan.enter && water.maps.length < 2) {
        water.maps.push(new Float32Array(N * 2));
        soak(g, water.maps[1], [plan.second], red);
        sink(g, water.spin, red, 3 * fall);
        /* and it comes in with a twist, or it would roll up into a pair of eyes */
        for (let n = 0; n < N; n++) water.spin[n] -= red[n] * 26;
      }
      if (water.maps[1]) {
        soak(g, water.maps[1], [plan.second], red);
        for (let n = 0; n < N; n++) { const k = red[n]; load[n] = Math.max(load[n] * (1 - k), k * 0.6); swell[n] = Math.max(swell[n] * (1 - k), k * 2.6); }
      }
      sink(g, water.spin, load, 3.2 * fall * o.heavy * dt);
      calm(water.spin, dt * (0.5 + 1.2 * clamp((s - 0.5) / 0.4)));
      return { swell, py: -0.45 * Math.max(0, tall - 0.95) };
    });
  }

  /* ---- drops further back: out of focus, so a coarse grid is enough ---- */
  const d = inkGrid(-W - 0.1, W + 0.1, -H - 0.1, line + 0.3, 0.0205);
  function* deep(): Generator<void, void> {
    const N = d.nx * d.ny, water = new InkWater(d), load = new Float32Array(N), swell = new Float32Array(N);
    water.maps.push(new Float32Array(N * 2));
    inkEddies(d, 0.24, o.seed * 11 + 3, water.spin, 1.6 * o.roll);
    soak(d, water.maps[0], plan.distant, load);
    sink(d, water.spin, load, 2 * fall);
    yield* run('deep', d, water, plan.deep, 30, (s, dt) => {
      soak(d, water.maps[0], plan.distant, load);
      for (let n = 0; n < N; n++) swell[n] = load[n] * INK_OPEN * 0.85 * clamp(1 - s / 1.1);
      sink(d, water.spin, load, 3.6 * fall * o.heavy * dt);
      calm(water.spin, dt * 0.6);
      return { swell };
    });
  }

  /* ---- the letters as the grid sees them ---- */
  const G = inkGrid(-W - 0.08, W + 0.08, -H - 0.08, H + 0.08, cell), M = G.nx * G.ny, solver = new InkSolver(G);
  const rest = new Float32Array(M), print = new Float32Array(M);
  for (let j = 0, n = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++, n++) {
    const a = Math.floor(((G.x0 + i * G.cell + W) / wide) * word.w), b = Math.floor(((G.y0 + j * G.cell + H) / tall) * word.h);
    print[n] = a < 0 || b < 0 || a >= word.w || b >= word.h ? 0.3 : word.sd[b * word.w + a];
  }
  /** How much of each cell is ink, seen through a map. */
  const weigh = (m: Float32Array, out: Float32Array) => {
    const { nx, ny, cell: e } = G, top = nx - 1.001, high = ny - 1.001;
    for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) {
      let x = i + m[2 * n] / e, y = j + m[2 * n + 1] / e;
      x = x < 0 ? 0 : x > top ? top : x; y = y < 0 ? 0 : y > high ? high : y;
      const a = x | 0, b = y | 0, p = x - a, q = y - b, k = b * nx + a;
      out[n] = inkSoft((print[k] * (1 - p) + print[k + 1] * p) * (1 - q) + (print[k + nx] * (1 - p) + print[k + nx + 1] * p) * q, e * 1.2);
    }
  };
  weigh(new Float32Array(M * 2), rest);

  /* ---- the word, towards the cloud ---- */
  function* form(): Generator<void, void> {
    /* The cloud has to be known first: how much ink stands where. */
    while (inkWork(tank, 'bloom') || inkWork(tank, 'deep')) yield;
    const cloud = new Float32Array(M), blur = (a: Float32Array, times: number) => {
      const b = new Float32Array(M), { nx, ny } = G;
      for (let k = 0; k < times; k++) for (const [from, to, step] of [[a, b, 1], [b, a, nx]] as const) for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) to[n] = (from[n - step] + 2 * from[n] + from[n + step]) / 4;
    };
    const { bloom, deep } = tank.films;
    for (const [film, blobs, k] of [[bloom, plan.drops, 1], [deep, plan.distant, 0.8]] as const) {
      const q = film.g, m = film.maps[film.maps.length - 1][0];
      for (let j = 0, n = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++, n++) {
        const x = G.x0 + i * G.cell, y = G.y0 + j * G.cell, c = clamp(Math.round((y - q.y0) / q.cell), 0, q.ny - 1) * q.nx + clamp(Math.round((x - q.x0) / q.cell), 0, q.nx - 1);
        if (y < line) cloud[n] = Math.max(cloud[n], k * inkSoft(inkBlob(x + m[2 * c] * INK_STEP, y + m[2 * c + 1] * INK_STEP, blobs), 0.03));
      }
    }
    yield;
    /* Then the shortest way from the one to the other: ink runs from where there is too much of it to where there is too little. */
    const full = rest.slice(), pile = new Float32Array(M), way = new Float32Array(M), { nx, ny } = G;
    blur(full, 1); blur(cloud, 4); yield; blur(cloud, 4);
    let a = 0, b = 0;
    for (let n = 0; n < M; n++) { a += full[n]; b += cloud[n]; }
    for (let n = 0; n < M; n++) { cloud[n] *= a / (b + 1); pile[n] = full[n] - cloud[n]; }
    yield;
    solver.run(pile, 1, way);
    const stir = new Float32Array(M), letters = new Float32Array(M), weight = new Float32Array(M), back = new InkWater(G, solver);
    back.maps.push(new Float32Array(M * 2));
    inkEddies(G, 0.42, o.seed * 13 + 5, stir, 15 * o.roll);
    for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) stir[n] *= clamp((Math.min(i, nx - 1 - i, j, ny - 1 - j) * G.cell - 0.04) / 0.22);
    yield;
    const flows: { dt: number; u: Float32Array; v: Float32Array }[] = [];
    const film = yield* run('form', G, back, plan.form, 24, (s, dt) => {
      weigh(back.maps[0], letters);
      const free = clamp((s - 0.15) / 0.4), k = dt * clamp((s - 0.08) / 0.2) * clamp(1 - s / (plan.form * 0.8));
      for (let n = 0; n < M; n++) weight[n] = letters[n] - rest[n] * (1 - free);
      sink(G, back.spin, weight, -3 * dt * clamp(1 - s / plan.form));
      for (let n = 0; n < M; n++) back.spin[n] += stir[n] * k;
      calm(back.spin, dt * 4 * clamp((s - plan.form * 0.6) / (plan.form * 0.4)));
      const long = plan.form - 0.14, done = clamp((s - 0.14) / long), rate = s < 0.14 ? 0 : (6 * done * (1 - done)) / long, part = done * done * (3 - 2 * done), e = rate / (2 * G.cell);
      return { add: (u, v) => {
        for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) {
          const q = e / (full[n] * (1 - part) + cloud[n] * part + 0.09);
          u[n] += (way[n + 1] - way[n - 1]) * q;
          v[n] += (way[n + nx] - way[n - nx]) * q;
        }
      } };
    }, (dt) => { flows.push({ dt, u: back.u.slice(), v: back.v.slice() }); });
    /* The same water once more, from the cloud to the word: where each place will be when the cloud is whole. */
    const fore = new InkWater(G, solver);
    fore.maps.push(new Float32Array(M * 2));
    film.maps[film.maps.length - 1].push(pack(fore.maps[0]));
    for (let i = flows.length - 1; i >= 0; i--) {
      for (let n = 0; n < M; n++) { fore.u[n] = -flows[i].u[n]; fore.v[n] = -flows[i].v[n]; }
      fore.carry(flows[i].dt);
      film.maps[i].push(pack(fore.maps[0]));
      yield;
    }
  }

  /* ---- the word, raining out ---- */
  function* loose(): Generator<void, void> {
    const letters = new Float32Array(M), weight = new Float32Array(M), rain = new InkWater(G, solver);
    rain.maps.push(new Float32Array(M * 2));
    const thin = clamp(word.stroke / 0.05, 0.3, 1);  // fine strokes would be gone before they were read
    let low = 0;
    while (low < M - 1 && rest[low] < 0.5) low++;
    const foot = G.y0 + Math.floor(low / G.nx) * G.cell;
    /** At first it only drips from its foot: an edge further up that lets go would close a counter while the word is still being read. */
    const above = new Float32Array(G.ny);
    for (let j = 0; j < G.ny; j++) above[j] = clamp((G.y0 + j * G.cell - foot - 0.035) / 0.06);
    inkUnrest(G, rest, mix(0.045, 0.13, o.fine), o.seed * 5 + 2, rain.spin, 9 * thin, 1);
    for (let j = 0, n = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++, n++) rain.spin[n] *= 1 - above[j];
    yield* run('loose', G, rain, plan.loose, 54, (s, dt) => {
      weigh(rain.maps[0], letters);
      /* Held up, the word weighs nothing; only what has left its shape does. */
      const free = clamp((s - 0.7) / 0.35), wake = clamp((s - 0.6) / 0.25);
      for (let j = 0, n = 0; j < G.ny; j++) { const k = mix(1 - above[j], 1, wake); for (let i = 0; i < G.nx; i++, n++) weight[n] = (letters[n] - rest[n] * (1 - free)) * k; }
      sink(G, rain.spin, weight, 2.6 * o.heavy * dt * mix(thin, 1, clamp((s - 0.6) / 0.4)) * (1 - 0.85 * clamp((s - 1.1) / 0.4)));
      calm(rain.spin, dt * 1.6 * clamp((s - 1.2) / 0.6));
      const c = clamp((s - 0.95) / 0.5) * clamp((plan.loose + 0.05 - s) / 0.8);
      return { px: o.current * 0.6 * c };
    });
  }
  const tank: InkTank = { plan, films: { bloom: at0(g), deep: at0(d), form: at0(G), loose: at0(G) }, work: { bloom: bloom(), deep: deep(), form: form(), loose: loose() } };
  for (const name of ['bloom', 'deep', 'form', 'loose'] as const) inkWork(tank, name);
  return tank;
}
