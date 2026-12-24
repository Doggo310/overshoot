import { clamp, hash, smooth, type InputTrack } from '../../core';
import type { FerroPlate } from './setting';

/** One step of the simulation. */
export const FERRO_DT = 1 / 90;
/** Numbers kept per particle of liquid and per cone. */
const P = 6, C = 11;

/** Math.hypot guards against overflow and is ten times slower. */
const ferroLong = (x: number, y: number) => Math.sqrt(x * x + y * y);

/** What the timeline asks for at a moment. */
export interface FerroCue {
  /** The magnet under the plate: where, and how strong its field is where the liquid lies. */
  x: number;
  y: number;
  pull: number;
  /** How far along the lines it has come, 0..1; the liquid it passes stays where the poles of the word hold it. */
  write: number;
  /** Strength of those poles. */
  poles: number;
  /** 1 = every field is cut. */
  cut: number;
  /** How hard the liquid runs back to the lowest place of the plate. */
  gather: number;
}
export interface FerroState {
  /** Liquid: x, y, vx, vy, how firmly its place in the word holds it, how nearly it has got there. */
  p: Float32Array;
  /** Cones: x, y, vx, vy, amplitude, lean x, lean y, speed of the lean x, y, hold, field. */
  c: Float32Array;
  /** Which place belongs to whom, handed out when the magnet begins to write. */
  own: Int16Array;
  coneOwn: Int16Array;
  dealt: number;
  /** The visitor's magnet: where, how fast, how close to the plate. */
  hx: number;
  hy: number;
  hand: number;
  /** The liquid lies still in the word: nothing to work out until something pulls at it again. */
  lies: boolean;
  /** Mean height of the cones: what stands up is missing from the pool. */
  risen: number;
}
export interface FerroSpec {
  plate: FerroPlate;
  /** Thickness of the liquid, 0 = runs like water, 1 = like honey. */
  thick: number;
  /** Strength of all magnets. */
  field: number;
  cue: (t: number) => FerroCue;
  pick: (x: number, y: number, t: number) => [number, number];
}

/**
 * Liquid as particles: each keeps its distance from its neighbours, clings to them when it is drawn away, and is
 * pulled by the magnet under the plate. The cones are a second crowd that floats on it. They repel each other, which
 * is what sets them out in a hexagonal field, and each decides for itself when to stand up: a cone appears suddenly
 * above a critical field, and only falls again well below it.
 */
export function ferroWorld(o: FerroSpec) {
  const { plate } = o, { home, turn, cone, coneTurn, coneField, grain, pitch, drop } = plate;
  const N = turn.length, K = coneTurn.length, dt = FERRO_DT;
  const H = grain * 2.75, H2 = H * H;
  const drag = 6 + 16 * o.thick;

  /* how crowded a particle is at rest (a little more than on the lattice: that much its neighbours push back) */
  let rest = 0;
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const r = ferroLong((i + (j & 1) * 0.5) * grain, j * 0.866 * grain); if (r > 0 && r < H) rest += (1 - r / H) ** 2; }

  /* ---- neighbours ---- */
  const gw = Math.ceil((plate.sx * 1.4) / H), gh = Math.ceil((plate.sy * 1.4) / H);
  const start = new Int32Array(gw * gh + 1), order = new Int32Array(N), where = new Int32Array(N);
  let pairs = new Int32Array(N * 60), dist = new Float32Array(N * 30), count = 0;
  const rho = new Float32Array(N), near = new Float32Array(N), shift = new Float32Array(N * 2), lx = new Float32Array(N), ly = new Float32Array(N);
  const beside = [0, 1, gw - 1, gw, gw + 1];         // each pair of cells is visited once
  function meet(p: Float32Array) {
    const X = plate.sx * 0.7, Y = plate.sy * 0.7, first = start, who = order, xs = lx, ys = ly, h2 = H2;
    let out = pairs, far = dist, c = 0;
    first.fill(0);
    for (let i = 0; i < N; i++) {
      const a = Math.min(gw - 2, Math.max(1, Math.floor((p[i * P] + X) / H))), b = Math.min(gh - 2, Math.max(1, Math.floor((p[i * P + 1] + Y) / H)));
      first[(where[i] = b * gw + a) + 1]++;
    }
    for (let k = 0; k < gw * gh; k++) first[k + 1] += first[k];
    for (let i = N - 1; i >= 0; i--) { const m = --first[where[i] + 1]; who[m] = i; xs[m] = p[i * P]; ys[m] = p[i * P + 1]; }
    // Now each cell k begins at first[k + 1] and ends where the next one begins.
    for (let k = gw; k < gw * gh - gw - 1; k++) {
      const from = first[k + 1], to = first[k + 2];
      if (from === to) continue;
      if (out.length < (c + (to - from) * 200) * 2) {
        const more = new Int32Array(out.length * 2), wide = new Float32Array(far.length * 2);
        more.set(out); wide.set(far); out = more; far = wide;
      }
      for (let q = 0; q < 5; q++) {
        const n0 = first[k + beside[q] + 1], n1 = first[k + beside[q] + 2];
        for (let m = from; m < to; m++) {
          const x = xs[m], y = ys[m], i = who[m];
          for (let n = q ? n0 : m + 1; n < n1; n++) {
            const dx = xs[n] - x, dy = ys[n] - y, d2 = dx * dx + dy * dy;
            if (d2 < h2) { out[c * 2] = i; out[c * 2 + 1] = who[n]; far[c++] = Math.sqrt(d2); }
          }
        }
      }
    }
    pairs = out; dist = far; count = c;
  }

  /** Incompressible, and in love with itself. */
  function relax(p: Float32Array, cling: number) {
    meet(p);
    const two = pairs, far = dist, all = count, crowd = rho, tight = near, move = shift;
    crowd.fill(0); tight.fill(0);
    for (let k = 0; k < all; k++) { const q = 1 - far[k] / H, i = two[k * 2], j = two[k * 2 + 1], a = q * q, b = a * q; crowd[i] += a; crowd[j] += a; tight[i] += b; tight[j] += b; }
    for (let i = 0; i < N; i++) { const e = rho[i] / (rest * 1.29) - 1; rho[i] = e < 0 ? Math.max(e, -0.6) * cling : Math.min(e * 1.6, 4); near[i] = Math.min(near[i] / rest, 3); }
    shift.fill(0);
    for (let k = 0; k < all; k++) {
      const a = two[k * 2], b = two[k * 2 + 1], i = a * P, j = b * P, d = Math.max(far[k], 1e-6), q = 1 - d / H;
      const f = (((crowd[a] + crowd[b]) * 0.055 + (tight[a] + tight[b]) * 0.05 * q) * q * H * 0.5) / d;
      const dx = (p[j] - p[i]) * f, dy = (p[j + 1] - p[i + 1]) * f;
      move[a * 2] -= dx; move[a * 2 + 1] -= dy; move[b * 2] += dx; move[b * 2 + 1] += dy;
      // Neighbours drag each other along.
      const u = (p[j + 2] - p[i + 2]) * q * 0.045, v = (p[j + 3] - p[i + 3]) * q * 0.045;
      p[i + 2] += u; p[i + 3] += v; p[j + 2] -= u; p[j + 3] -= v;
    }
    /* however crowded it gets, nobody is thrown out */
    const most = grain * 0.3;
    for (let i = 0; i < N; i++) {
      const x = shift[i * 2], y = shift[i * 2 + 1], l = ferroLong(x, y), f = l > most ? most / l : 1;
      p[i * P] += x * f; p[i * P + 1] += y * f;
    }
  }

  const disc = (n: number, gap: number) => {
    const all: [number, number][] = [], R = Math.ceil(Math.sqrt(n)) + 2;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) all.push([(i + (j & 1) * 0.5 + 0.21) * gap, (j * 0.866 + 0.13) * gap]);
    return all.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2).slice(0, n);
  };
  const init = (): FerroState => {
    const p = new Float32Array(N * P), c = new Float32Array(K * C);
    disc(N, grain).forEach(([x, y], i) => { p[i * P] = drop[0] + x; p[i * P + 1] = drop[1] + y; });
    disc(K, pitch).forEach(([x, y], i) => { c[i * C] = drop[0] + x; c[i * C + 1] = drop[1] + y; c[i * C + 4] = 0.015 + 0.02 * hash(i, 9); });
    return { p, c, own: new Int16Array(N).fill(-1), coneOwn: new Int16Array(K).fill(-1), dealt: 0, hx: 0, hy: 0, hand: 0, lies: false, risen: 0 };
  };
  const clone = (s: FerroState): FerroState => ({ ...s, p: s.p.slice(), c: s.c.slice(), own: s.own.slice(), coneOwn: s.coneOwn.slice() });

  /** Hand out the places in the word: what trails behind the magnet is left behind first. */
  function deal(a: Float32Array, stride: number, n: number, places: Float32Array, own: Int16Array) {
    const [x0, y0] = plate.path[0], [x1, y1] = plate.path[1], l = ferroLong(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / l, uy = (y1 - y0) / l;
    const who = Array.from({ length: n }, (_, i) => i).sort((i, j) => (a[i * stride] - a[j * stride]) * ux + (a[i * stride + 1] - a[j * stride + 1]) * uy || i - j);
    const block = Math.max(4, Math.round(n / 40));
    for (let k = 0; k < n; k += block) {
      const m = Math.min(n, k + block);
      const some = who.slice(k, m).sort((i, j) => a[i * stride + 1] - a[j * stride + 1] || i - j);
      const to = Array.from({ length: m - k }, (_, i) => k + i).sort((i, j) => places[i * 2 + 1] - places[j * 2 + 1] || i - j);
      some.forEach((i, q) => { own[i] = to[q]; });
    }
  }

  /** Force of a magnet at a distance: none right above it, most at its rim, fading slowly. */
  const tug = (r: number) => 1 / ((0.07 + r) * (1 + 0.9 * r));
  const depth2 = 0.34 * 0.34;
  const field = (x: number, y: number) => 1 / (1 + (x * x + y * y) / depth2);

  /* what pulls during this step, for both crowds */
  let cue: FerroCue = o.cue(0), pull = 0, hand = 0, hx = 0, hy = 0, free = 1, keep = 1, still = 1, slow = 1;
  /** One crowd's share of the forces: the same for liquid and cones. */
  function push(a: Float32Array, stride: number, n: number, places: Float32Array, own: Int16Array, turns: Float32Array, grip: number, share: number) {
    for (let i = 0; i < n; i++) {
      const e = i * stride, at = own[i], x = a[e], y = a[e + 1];
      const hold = a[e + grip] += ((at >= 0 && cue.write >= turns[at] && cue.cut < 0.5 ? 1 : 0) - a[e + grip]) * (cue.cut < 0.5 ? 0.16 : 0.3);
      let ax = 0, ay = 0, taken = 0;
      if (hand > 0.01) {
        const dx = hx - x, dy = hy - y, r = ferroLong(dx, dy) + 1e-6;
        taken = hand * smooth(0.3, 0.1, r);
        const f = (hand * 5 * tug(r) * smooth(0.55, 0.12, r)) / r;
        ax += dx * f * Math.min(1, r / 0.03); ay += dy * f * Math.min(1, r / 0.03);
      }
      if (hold < 0.995 && pull > 0.001) {
        const dx = cue.x - x, dy = cue.y - y, r = ferroLong(dx, dy) + 1e-6, f = ((1 - hold) * pull * share * tug(r) * free * Math.min(1, r / 0.06)) / r;
        ax += dx * f; ay += dy * f;
      }
      if (hold > 0.005) {
        const dx = places[at * 2] - x, dy = places[at * 2 + 1] - y, r = ferroLong(dx, dy) + 1e-6;
        const f = (Math.min(330 * r, 46) * hold * Math.max(0, 1 - 0.93 * taken)) / r;
        ax += dx * f; ay += dy * f;
      }
      if (cue.gather > 0) {
        const dx = drop[0] - x, dy = drop[1] - y, r = ferroLong(dx, dy) + 1e-6, f = (cue.gather * 11 * Math.min(1, r / 0.1)) / r;
        ax += dx * f; ay += dy * f;
      }
      const k = cue.gather > 0 || cue.cut > 0.5 ? slow : keep + (still - keep) * hold;
      a[e + 2] = (a[e + 2] + ax * dt) * k;
      a[e + 3] = (a[e + 3] + ay * dt) * k;
    }
  }

  function advance(s: FerroState, t: number, input: InputTrack) {
    const { p, c } = s, touch = input.at(t);
    cue = o.cue(t);
    /* ---- the visitor's magnet ---- */
    if (touch.down) {
      const [x, y] = o.pick(touch.x, touch.y, t);
      if (s.hand < 0.02) { s.hx = x; s.hy = y; }
      s.hx += (x - s.hx) * 0.35;
      s.hy += (y - s.hy) * 0.35;
    }
    s.hand += ((touch.down ? 1 : 0) - s.hand) * (touch.down ? 0.12 : 0.06);
    if (!s.dealt && cue.write > 0) { s.dealt = 1; deal(p, P, N, home, s.own); deal(c, C, K, cone, s.coneOwn); }

    pull = cue.pull * o.field; hand = s.hand * 1.15 * o.field; free = 1 - cue.cut; hx = s.hx; hy = s.hy;
    keep = Math.exp(-drag * dt); still = Math.exp(-(13 + 14 * o.thick) * dt); slow = Math.exp(-(3.2 + 9 * o.thick) * dt);
    s.lies &&= hand < 0.01 && cue.cut < 0.5;
    if (!s.lies) flow(s);
    push(c, C, K, cone, s.coneOwn, coneTurn, 9, 0.9);

    /* ---- cones ---- */
    for (let i = 0; i < K * C; i += C) { c[i] += c[i + 2] * dt; c[i + 1] += c[i + 3] * dt; }
    const far = pitch * 1.42;
    for (let i = 0; i < K; i++) for (let j = i + 1; j < K; j++) {
      const a = i * C, b = j * C, dx = c[b] - c[a], dy = c[b + 1] - c[a + 1];
      if (dx > far || dx < -far || dy > far || dy < -far) continue;
      const d = ferroLong(dx, dy), gap = pitch * (1.42 - 0.19 * (c[a + 9] + c[b + 9]));
      if (d >= gap || d < 1e-6) continue;
      const f = ((gap - d) / d) * 0.3, fx = dx * f, fy = dy * f, w = 10;
      c[a] -= fx; c[a + 1] -= fy; c[b] += fx; c[b + 1] += fy;
      c[a + 2] -= fx * w; c[a + 3] -= fy * w; c[b + 2] += fx * w; c[b + 3] += fy * w;
    }
    let up = 0;
    for (let i = 0; i < K; i++) {
      const e = i * C, at = s.coneOwn[i], hold = c[e + 9], x = c[e], y = c[e + 1];
      const mx = x - cue.x, my = y - cue.y, ux = x - hx, uy = y - hy;
      const m = pull * free * field(mx, my) * 2.05, h = hand * field(ux, uy) * 1.7;
      const B = m * (1 - 0.6 * hold) + h + (at >= 0 ? cue.poles * hold * coneField[at] * o.field * free : 0);
      /* the instability itself: nothing below the critical field, a jump above it, and a memory of having stood */
      const eps = B * B - 1, a = c[e + 4], rate = eps > 0 || cue.cut > 0.5 ? 26 : 11;
      const grow = 1 + dt * rate * (Math.max(eps, 0) + 1.6 * a * a), fall = 1 + dt * rate * (a ** 4 + Math.max(-eps, 0));
      c[e + 4] = Math.max(0.015, (a * grow) / fall);
      c[e + 10] += (Math.min(B, 2.2) - c[e + 10]) * 0.1;
      up += Math.min(1.5, c[e + 4]);
      /* they point along the field, which fans out from every magnet, and bend when they are dragged */
      const L = 2.1, tx = L * (mx * m * (1 - hold) + ux * h) / Math.max(0.6, B) - c[e + 2] * 0.13, ty = L * (my * m * (1 - hold) + uy * h) / Math.max(0.6, B) - c[e + 3] * 0.13;
      c[e + 7] += ((tx - c[e + 5]) * 900 - c[e + 7] * 26) * dt;
      c[e + 8] += ((ty - c[e + 6]) * 900 - c[e + 8] * 26) * dt;
      c[e + 5] += c[e + 7] * dt; c[e + 6] += c[e + 8] * dt;
    }
    s.risen = up / Math.max(1, K);
  }
  function flow(s: FerroState) {
    const { p } = s;
    push(p, P, N, home, s.own, turn, 4, 7);
    for (let i = 0; i < N * P; i += P) {
      const v = ferroLong(p[i + 2], p[i + 3]), f = v > 4.5 ? 4.5 / v : 1;
      p[i] += p[i + 2] * f * dt; p[i + 1] += p[i + 3] * f * dt;
      rho[i / P] = 0;
    }
    const was = scratch;
    was.set(p);
    relax(p, 0.8);
    let calm = s.dealt === 1;
    for (let i = 0; i < N; i++) {
      const e = i * P, vx = (p[e] - was[e]) / dt, vy = (p[e + 1] - was[e + 1]) / dt;
      p[e + 2] += clamp(vx, -1, 1) * 0.35; p[e + 3] += clamp(vy, -1, 1) * 0.35;
      const at = s.own[i], hold = p[e + 4];
      let got = 0;
      if (hold > 0.01) got = hold * smooth(4.5, 2, ferroLong(home[at * 2] - p[e], home[at * 2 + 1] - p[e + 1]) / grain);
      p[e + 5] += (got - p[e + 5]) * (got > p[e + 5] ? 0.1 : cue.cut > 0.5 ? 0.055 : 0.2);
      calm &&= p[e + 5] > 0.995 && p[e + 2] ** 2 + p[e + 3] ** 2 < 0.004;
    }
    s.lies = calm;
    if (calm) for (let i = 0; i < N; i++) p[i * P + 2] = p[i * P + 3] = 0;
  }
  const scratch = new Float32Array(N * P);

  /* ---- what the picture needs: thickness, how firmly the shape is held, and the flow, on a grid ---- */
  const { nx, ny, cell } = plate, sum = new Float32Array(nx * ny), firm = new Float32Array(nx * ny), vx = new Float32Array(nx * ny), vy = new Float32Array(nx * ny), wide = new Float32Array(nx * ny), line = new Float32Array(Math.max(nx, ny));
  const reach = Math.max(grain * 3.1, cell * 2.6), unit = (0.866 * grain * grain * 3) / (Math.PI * reach * reach);
  const box: [number, number, number, number] = [0, 0, 1, 1];
  function pose(s: FerroState, moment: number, out: Float32Array) {
    sum.fill(0); firm.fill(0); vx.fill(0); vy.fill(0);
    const { p } = s, r2 = reach * reach;
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (let i = 0; i < N; i++) {
      const e = i * P, x = p[e] + p[e + 2] * moment, y = p[e + 1] + p[e + 3] * moment;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      const cx = (x + plate.sx / 2) / cell - 0.5, cy = (y + plate.sy / 2) / cell - 0.5, r = reach / cell;
      for (let j = Math.max(0, Math.ceil(cy - r)); j <= Math.min(ny - 1, cy + r); j++) for (let k = Math.max(0, Math.ceil(cx - r)); k <= Math.min(nx - 1, cx + r); k++) {
        const d = 1 - (((k - cx) ** 2 + (j - cy) ** 2) * cell * cell) / r2;
        if (d <= 0) continue;
        const w = d * d * unit, n = j * nx + k;
        sum[n] += w; firm[n] += w * p[e + 5]; vx[n] += w * p[e + 2]; vy[n] += w * p[e + 3];
      }
    }
    for (let n = 0; n < sum.length; n++) wide[n] = Math.min(sum[n], 1.25);
    soften(wide, Math.max(1, Math.round(0.022 / cell)));
    for (let n = 0; n < sum.length; n++) {
      const w = sum[n], q = 1 / Math.max(w, 0.05);
      out[n * 4] = (Math.min(w, 1.12) - 0.5) * (0.2 + 0.9 * Math.min(1, wide[n]) ** 2);
      out[n * 4 + 1] = clamp(firm[n] * q * 1.12) * smooth(0.008, 0.05, w);
      out[n * 4 + 2] = vx[n] * q; out[n * 4 + 3] = vy[n] * q;
    }
    box[0] = x0; box[1] = y0; box[2] = x1; box[3] = y1;
    return box;
  }
  function soften(a: Float32Array, r: number) {
    for (let pass = 0; pass < 2; pass++) for (const [step, across, along] of [[1, nx, ny], [nx, ny, nx]]) for (let j = 0; j < along; j++) {
      const from = j * (step === 1 ? nx : 1);
      let t = 0;
      for (let i = -r; i <= r; i++) t += a[from + clamp(i, 0, across - 1) * step];
      for (let i = 0; i < across; i++) { line[i] = t / (2 * r + 1); t += a[from + Math.min(across - 1, i + r + 1) * step] - a[from + Math.max(0, i - r) * step]; }
      for (let i = 0; i < across; i++) a[from + i * step] = line[i];
    }
  }
  /** Is there liquid under a place? 0..1 */
  const wet = (x: number, y: number) => sum[clamp(Math.round((y + plate.sy / 2) / cell - 0.5), 0, ny - 1) * nx + clamp(Math.round((x + plate.sx / 2) / cell - 0.5), 0, nx - 1)];
  /** A brisk particle: only one in twenty is faster. */
  function speed(s: FerroState) {
    for (let i = 0; i < N; i++) rho[i] = ferroLong(s.p[i * P + 2], s.p[i * P + 3]);
    return rho.slice().sort()[Math.floor(N * 0.95)];
  }
  /** The cones for the graphics card: where, how tall, lean. After pose(). Returns the tallest. */
  function stand(s: FerroState, moment: number, tall: number, at: Float32Array, lean: Float32Array) {
    let top = 0;
    for (let i = 0; i < K; i++) {
      const e = i * C, c = s.c, x = c[e] + c[e + 2] * moment, y = c[e + 1] + c[e + 3] * moment;
      const a = Math.max(0, c[e + 4] - 0.03) * (0.62 + 0.38 * Math.max(0.6, c[e + 10])) * tall * smooth(0.35, 0.95, wet(x, y));
      const l = ferroLong(c[e + 5], c[e + 6]), foot = pitch * (1.3 - 0.38 * c[e + 9]), f = foot * 0.8 * (l > 1e-5 ? Math.tanh(l * 1.1) / l : 1.1);
      at[i * 4] = x; at[i * 4 + 1] = y; at[i * 4 + 2] = a; at[i * 4 + 3] = foot; lean[i * 2] = c[e + 5] * f; lean[i * 2 + 1] = c[e + 6] * f;
      if (a > top) top = a;
    }
    return top;
  }
  return { init, clone, advance, pose, stand, speed, cones: K };
}
export type FerroWorld = ReturnType<typeof ferroWorld>;
