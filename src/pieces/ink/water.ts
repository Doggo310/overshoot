/**
 * Water in a tank: incompressible flow on a grid, in vorticity form. The stream function comes from an exact solve
 * (sine transform one way, a tridiagonal system the other), so nothing leaks and one step is one solve.
 *
 * Ink is never smeared over the grid. The water carries a map instead: for every place, where the water that is there
 * now used to be. A shape looked up through that map keeps a hard edge however long it has been stirred.
 */

/** Sine transform of rows with n - 1 values between two zeros, two rows for the price of one. n = 2^a 3^b. */
class InkSine {
  readonly n: number;
  private m: number;
  private c: Float64Array;
  private s: Float64Array;
  private radix: number[] = [];
  private a: Float64Array;
  private b: Float64Array;
  private p: Float64Array;
  private q: Float64Array;
  constructor(n: number) {
    this.n = n;
    const m = this.m = 2 * n;
    this.c = new Float64Array(m);
    this.s = new Float64Array(m);
    for (let i = 0; i < m; i++) { this.c[i] = Math.cos((2 * Math.PI * i) / m); this.s[i] = -Math.sin((2 * Math.PI * i) / m); }
    let left = m;
    for (const r of [4, 3, 2]) while (left % r === 0) { this.radix.push(r); left /= r; }
    this.a = new Float64Array(m); this.b = new Float64Array(m); this.p = new Float64Array(m); this.q = new Float64Array(m);
  }
  /** Stockham: every pass writes in order, so nothing has to be unscrambled. */
  private fft() {
    const { m, c, s } = this;
    let x = this.a, y = this.b, u = this.p, v = this.q, done = 1;
    for (const r of this.radix) {
      const span = m / r, turn = m / (done * r);
      for (let k = 0; k < done; k++) {
        const t1 = k * turn, c1 = c[t1], s1 = s[t1];
        for (let j = k, o = k; j < span; j += done, o += done * r) {
          if (r === 4) {
            const c2 = c[2 * t1], s2 = s[2 * t1], c3 = c[3 * t1], s3 = s[3 * t1];
            const x0 = x[j], y0 = y[j], j1 = j + span, j2 = j1 + span, j3 = j2 + span;
            const x1 = x[j1] * c1 - y[j1] * s1, y1 = x[j1] * s1 + y[j1] * c1, x2 = x[j2] * c2 - y[j2] * s2, y2 = x[j2] * s2 + y[j2] * c2, x3 = x[j3] * c3 - y[j3] * s3, y3 = x[j3] * s3 + y[j3] * c3;
            const ar = x0 + x2, ai = y0 + y2, br = x0 - x2, bi = y0 - y2, cr = x1 + x3, ci = y1 + y3, dr = x1 - x3, di = y1 - y3;
            u[o] = ar + cr; v[o] = ai + ci; u[o + done] = br + di; v[o + done] = bi - dr; u[o + 2 * done] = ar - cr; v[o + 2 * done] = ai - ci; u[o + 3 * done] = br - di; v[o + 3 * done] = bi + dr;
          } else if (r === 3) {
            const c2 = c[2 * t1], s2 = s[2 * t1], x0 = x[j], y0 = y[j], j1 = j + span, j2 = j1 + span;
            const x1 = x[j1] * c1 - y[j1] * s1, y1 = x[j1] * s1 + y[j1] * c1, x2 = x[j2] * c2 - y[j2] * s2, y2 = x[j2] * s2 + y[j2] * c2;
            const sr = x1 + x2, si = y1 + y2, hr = x0 - 0.5 * sr, hi = y0 - 0.5 * si, dr = 0.8660254037844386 * (y1 - y2), di = 0.8660254037844386 * (x1 - x2);
            u[o] = x0 + sr; v[o] = y0 + si; u[o + done] = hr + dr; v[o + done] = hi - di; u[o + 2 * done] = hr - dr; v[o + 2 * done] = hi + di;
          } else {
            const j1 = j + span, xr = x[j1] * c1 - y[j1] * s1, xi = x[j1] * s1 + y[j1] * c1;
            u[o] = x[j] + xr; v[o] = y[j] + xi; u[o + done] = x[j] - xr; v[o + done] = y[j] - xi;
          }
        }
      }
      done *= r;
      let w = x; x = u; u = w;
      w = y; y = v; v = w;
    }
    return [x, y];
  }
  /** In place, unscaled, on d[at0 + i step] and d[at1 + i step], i = 1..n-1. Its own inverse up to 2 / n. */
  run(d: Float64Array, at0: number, at1: number, step: number) {
    const { n, m, a, b } = this;
    a[0] = b[0] = a[n] = b[n] = 0;
    for (let i = 1; i < n; i++) { const p = d[at0 + i * step], q = d[at1 + i * step]; a[i] = p; b[i] = q; a[m - i] = -p; b[m - i] = -q; }
    const [x, y] = this.fft();
    for (let i = 1; i < n; i++) { d[at0 + i * step] = -0.5 * y[i]; d[at1 + i * step] = 0.5 * x[i]; }
  }
}

const inkSizes = [24, 32, 36, 48, 54, 64, 72, 81, 96, 108, 128, 144, 162, 192];

/** The place of a grid in the world: x0, y0 is node 0, 0. y points up. */
export interface InkGrid { nx: number; ny: number; cell: number; x0: number; y0: number }

/** A grid that covers a rectangle, and a little more where the transform wants a round number. */
export function inkGrid(left: number, right: number, foot: number, head: number, cell: number): InkGrid {
  const want = (head - foot) / cell, n = inkSizes.find((s) => s >= want - 0.01) ?? 192, e = Math.max(cell, (head - foot) / n);
  const nx = Math.ceil((right - left) / e / 2) * 2 + 1, spare = (n * e - (head - foot)) / 2;
  return { nx, ny: n + 1, cell: e, x0: (left + right) / 2 - ((nx - 1) / 2) * e, y0: foot - spare };
}

/** Solves for a field with a given curvature and nothing at the walls. */
export class InkSolver {
  private g: InkGrid;
  private sine: InkSine;
  private up: Float64Array;
  private low: Float64Array;
  private d: Float64Array;
  constructor(g: InkGrid) {
    this.g = g;
    const { nx, ny } = g, n = ny - 1;
    this.sine = new InkSine(n);
    this.d = new Float64Array(nx * ny);
    this.up = new Float64Array(nx * ny);
    this.low = new Float64Array(nx * ny);
    for (let k = 1; k < n; k++) {
      const mid = -2 - (2 - 2 * Math.cos((Math.PI * k) / n));
      let c = 0;
      for (let i = 1; i < nx - 1; i++) { const m = 1 / (mid - c); this.low[k * nx + i] = m; this.up[k * nx + i] = c = m; }
    }
  }
  /** out: laplacian(out) = rhs * scale. */
  run(rhs: Float32Array, scale: number, out: Float32Array) {
    const { nx, ny, cell } = this.g, { d, up, low, sine } = this, k2 = (scale * cell * cell * 2) / (ny - 1);
    for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) d[n] = rhs[n] * k2;
    for (let i = 1; i < nx - 1; i += 2) sine.run(d, i, Math.min(i + 1, nx - 2), nx);
    for (let j = 1; j < ny - 1; j++) {
      const o = j * nx;
      let p = 0;
      for (let i = 1; i < nx - 1; i++) d[o + i] = p = (d[o + i] - p) * low[o + i];
      for (let i = nx - 3; i > 0; i--) d[o + i] = p = d[o + i] - up[o + i] * p;
    }
    for (let i = 1; i < nx - 1; i += 2) sine.run(d, i, Math.min(i + 1, nx - 2), nx);
    for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) out[n] = d[n];
  }
}

/** Water, its spin, and maps it carries: pairs of numbers that say how far each place is from where it came. */
export class InkWater {
  readonly g: InkGrid;
  readonly spin: Float32Array;
  readonly u: Float32Array;
  readonly v: Float32Array;
  readonly maps: Float32Array[] = [];
  private solver: InkSolver;
  private flow: Float32Array;
  private sheet: Float32Array;
  private to: Float32Array;
  private next: Float32Array;
  private fresh: Float32Array;
  constructor(g: InkGrid, solver = new InkSolver(g)) {
    this.g = g;
    this.solver = solver;
    const n = g.nx * g.ny;
    this.spin = new Float32Array(n);
    this.u = new Float32Array(n);
    this.v = new Float32Array(n);
    this.flow = new Float32Array(n);
    this.sheet = new Float32Array(n);
    this.to = new Float32Array(n * 2);
    this.next = new Float32Array(n * 2);
    this.fresh = new Float32Array(n);
  }
  /** Velocity from spin. `swell` is how fast the water spreads here, per second: ink that opens towards the lens. */
  solve(swell?: Float32Array) {
    const { nx, ny, cell } = this.g, { u, v, flow } = this, k = 0.5 / cell;
    this.solver.run(this.spin, -1, flow);
    for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) { u[n] = (flow[n + nx] - flow[n - nx]) * k; v[n] = (flow[n - 1] - flow[n + 1]) * k; }
    if (swell) {
      const s = this.sheet;
      this.solver.run(swell, 1, s);
      for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) { u[n] += (s[n + 1] - s[n - 1]) * k; v[n] += (s[n + nx] - s[n - nx]) * k; }
    }
    this.wall();
  }
  /** At the glass the water slides along. */
  private wall() {
    const { nx, ny } = this.g;
    for (const a of [this.u, this.v]) {
      for (let i = 0; i < nx; i++) { a[i] = a[i + nx]; a[(ny - 1) * nx + i] = a[(ny - 2) * nx + i]; }
      for (let j = 0; j < ny; j++) { a[j * nx] = a[j * nx + 1]; a[j * nx + nx - 1] = a[j * nx + nx - 2]; }
    }
  }
  /** Carry spin and maps along for dt seconds. A drift (px, py) per second is added everywhere. */
  carry(dt: number, px = 0, py = 0) {
    const { nx, ny, cell } = this.g, { u, v, to } = this, k = dt / cell, top = nx - 1.001, high = ny - 1.001;
    for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) {
      let x = i - 0.5 * k * (u[n] + px), y = j - 0.5 * k * (v[n] + py);
      x = x < 0 ? 0 : x > top ? top : x; y = y < 0 ? 0 : y > high ? high : y;
      const a = x | 0, b = y | 0, s = x - a, t = y - b, m = b * nx + a, w0 = (1 - s) * (1 - t), w1 = s * (1 - t), w2 = (1 - s) * t, w3 = s * t;
      to[n * 2] = i - k * (u[m] * w0 + u[m + 1] * w1 + u[m + nx] * w2 + u[m + nx + 1] * w3 + px);
      to[n * 2 + 1] = j - k * (v[m] * w0 + v[m + 1] * w1 + v[m + nx] * w2 + v[m + nx + 1] * w3 + py);
    }
    this.pull(this.spin, this.maps[0]);
    if (this.maps[1]) this.pull(null, this.maps[1]);
  }
  /** Look the fields up where the water came from, with a cubic, so that fine curls survive hundreds of steps. */
  private pull(spin: Float32Array | null, map: Float32Array) {
    const { nx, ny, cell } = this.g, { to, next, fresh } = this, f = spin ?? fresh;
    for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) {
      const X = to[n * 2], Y = to[n * 2 + 1], x = X < 0 ? 0 : X > nx - 1.001 ? nx - 1.001 : X, y = Y < 0 ? 0 : Y > ny - 1.001 ? ny - 1.001 : Y;
      const a = x | 0, b = y | 0, s = x - a, t = y - b, o = 2 * n;
      let dx: number, dy: number;
      if (a > 0 && b > 0 && a < nx - 2 && b < ny - 2) {
        const s2 = s * s, s3 = s2 * s, t2 = t * t, t3 = t2 * t;
        const p0 = -0.5 * s3 + s2 - 0.5 * s, p1 = 1.5 * s3 - 2.5 * s2 + 1, p2 = -1.5 * s3 + 2 * s2 + 0.5 * s, p3 = 0.5 * s3 - 0.5 * s2;
        const q0 = -0.5 * t3 + t2 - 0.5 * t, q1 = 1.5 * t3 - 2.5 * t2 + 1, q2 = -1.5 * t3 + 2 * t2 + 0.5 * t, q3 = 0.5 * t3 - 0.5 * t2;
        const m1 = b * nx + a, m0 = m1 - nx, m2 = m1 + nx, m3 = m2 + nx, i0 = 2 * m0, i1 = 2 * m1, i2 = 2 * m2, i3 = 2 * m3;
        if (spin) fresh[n] = q0 * (p0 * f[m0 - 1] + p1 * f[m0] + p2 * f[m0 + 1] + p3 * f[m0 + 2]) + q1 * (p0 * f[m1 - 1] + p1 * f[m1] + p2 * f[m1 + 1] + p3 * f[m1 + 2])
          + q2 * (p0 * f[m2 - 1] + p1 * f[m2] + p2 * f[m2 + 1] + p3 * f[m2 + 2]) + q3 * (p0 * f[m3 - 1] + p1 * f[m3] + p2 * f[m3 + 1] + p3 * f[m3 + 2]);
        dx = q0 * (p0 * map[i0 - 2] + p1 * map[i0] + p2 * map[i0 + 2] + p3 * map[i0 + 4]) + q1 * (p0 * map[i1 - 2] + p1 * map[i1] + p2 * map[i1 + 2] + p3 * map[i1 + 4])
          + q2 * (p0 * map[i2 - 2] + p1 * map[i2] + p2 * map[i2 + 2] + p3 * map[i2 + 4]) + q3 * (p0 * map[i3 - 2] + p1 * map[i3] + p2 * map[i3 + 2] + p3 * map[i3 + 4]);
        dy = q0 * (p0 * map[i0 - 1] + p1 * map[i0 + 1] + p2 * map[i0 + 3] + p3 * map[i0 + 5]) + q1 * (p0 * map[i1 - 1] + p1 * map[i1 + 1] + p2 * map[i1 + 3] + p3 * map[i1 + 5])
          + q2 * (p0 * map[i2 - 1] + p1 * map[i2 + 1] + p2 * map[i2 + 3] + p3 * map[i2 + 5]) + q3 * (p0 * map[i3 - 1] + p1 * map[i3 + 1] + p2 * map[i3 + 3] + p3 * map[i3 + 5]);
      } else {
        const m = b * nx + a, k = 2 * m, w0 = (1 - s) * (1 - t), w1 = s * (1 - t), w2 = (1 - s) * t, w3 = s * t, up = 2 * nx;
        if (spin) fresh[n] = f[m] * w0 + f[m + 1] * w1 + f[m + nx] * w2 + f[m + nx + 1] * w3;
        dx = map[k] * w0 + map[k + 2] * w1 + map[k + up] * w2 + map[k + up + 2] * w3;
        dy = map[k + 1] * w0 + map[k + 3] * w1 + map[k + up + 1] * w2 + map[k + up + 3] * w3;
      }
      next[o] = dx + (X - i) * cell;
      next[o + 1] = dy + (Y - j) * cell;
    }
    map.set(next);
    if (spin) spin.set(fresh);
  }
}
