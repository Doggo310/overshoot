/**
 * Optimal transport on a rectangle: how to rearrange an even sheet of light into a given picture with the
 * least movement. The answer is the gradient of a convex function, which is exactly what one polished
 * surface can do to light, so it can be read as a lens. Solved with the back-and-forth method
 * (Jacobs & Léger 2020): ascend the dual problem from both sides, jumping between them by c-transforms.
 */
export interface CausticPlan {
  nx: number;
  ny: number;
  /** Where the light of each corner of the grid goes: (nx+1)(ny+1) pairs, 0..1 on both axes. */
  to: Float32Array;
}

/** Cosine transform of many rows at once, by way of a radix-2 complex FFT. */
class CausticCosine {
  readonly n: number;
  private rev: Uint16Array;
  private c: Float64Array;
  private s: Float64Array;
  private a: Float64Array;
  private b: Float64Array;
  constructor(n: number) {
    this.n = n;
    this.rev = new Uint16Array(n);
    this.c = new Float64Array(n);
    this.s = new Float64Array(n);
    this.a = new Float64Array(n);
    this.b = new Float64Array(n);
    for (let i = 0, bits = Math.log2(n); i < n; i++) {
      let r = 0;
      for (let k = 0; k < bits; k++) if (i & (1 << k)) r |= 1 << (bits - 1 - k);
      this.rev[i] = r;
      this.c[i] = Math.cos((Math.PI * i) / (2 * n));
      this.s[i] = Math.sin((Math.PI * i) / (2 * n));
    }
  }
  private fft(re: Float64Array, im: Float64Array) {
    const { n, rev, c, s } = this;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) { const p = re[i]; re[i] = re[j]; re[j] = p; const q = im[i]; im[i] = im[j]; im[j] = q; }
    }
    for (let half = 1; half < n; half *= 2) {
      const step = (n * 2) / half; // angle pi k / half, in steps of pi / 2n
      for (let k = 0; k < half; k++) {
        // The table covers a quarter turn; the rest follows by symmetry.
        const q = k * step;
        const wr = q < n ? c[q] : q === n ? 0 : -c[2 * n - q], wi = q < n ? -s[q] : q === n ? -1 : -s[2 * n - q];
        for (let i = k; i < n; i += half * 2) {
          const j = i + half;
          const x = re[j] * wr - im[j] * wi, y = re[j] * wi + im[j] * wr;
          re[j] = re[i] - x; im[j] = im[i] - y;
          re[i] += x; im[i] += y;
        }
      }
    }
  }
  /** Two real rows for the price of one: they travel as the real and the imaginary part. */
  forward(d: Float64Array, o0: number, o1: number, step: number) {
    const { n, a, b, c, s } = this;
    for (let i = 0; i < n / 2; i++) {
      a[i] = d[o0 + 2 * i * step]; a[n - 1 - i] = d[o0 + (2 * i + 1) * step];
      b[i] = d[o1 + 2 * i * step]; b[n - 1 - i] = d[o1 + (2 * i + 1) * step];
    }
    this.fft(a, b);
    for (let k = 0; k < n; k++) {
      const m = (n - k) % n;
      const ar = (a[k] + a[m]) / 2, ai = (b[k] - b[m]) / 2, br = (b[k] + b[m]) / 2, bi = (a[m] - a[k]) / 2;
      d[o0 + k * step] = ar * c[k] + ai * s[k];
      d[o1 + k * step] = br * c[k] + bi * s[k];
    }
  }
  inverse(d: Float64Array, o0: number, o1: number, step: number) {
    const { n, a, b, c, s } = this;
    for (let k = 0; k < n; k++) {
      // Rebuild both spectra, add the second times i, and go back with a conjugated transform.
      const p = d[o0 + k * step], q = k ? d[o0 + (n - k) * step] : 0, u = d[o1 + k * step], v = k ? d[o1 + (n - k) * step] : 0;
      const pr = p * c[k] + q * s[k], pi = p * s[k] - q * c[k], ur = u * c[k] + v * s[k], ui = u * s[k] - v * c[k];
      a[k] = pr - ui;
      b[k] = -(pi + ur);
    }
    this.fft(a, b);
    for (let i = 0; i < n / 2; i++) {
      d[o0 + 2 * i * step] = a[i] / n; d[o0 + (2 * i + 1) * step] = a[n - 1 - i] / n;
      d[o1 + 2 * i * step] = -b[i] / n; d[o1 + (2 * i + 1) * step] = -b[n - 1 - i] / n;
    }
  }
}

class CausticLevel {
  readonly nx: number;
  readonly ny: number;
  readonly hx: number;
  readonly hy: number;
  private X: CausticCosine;
  private Y: CausticCosine;
  private lap: Float64Array;
  private tmp: Float64Array;
  private cx: Float64Array;
  private cy: Float64Array;
  private v: Int32Array;
  private z: Float64Array;
  private f: Float64Array;
  readonly work: Float64Array;
  constructor(nx: number, ny: number, aspect: number) {
    this.nx = nx; this.ny = ny;
    this.hx = aspect / nx; this.hy = 1 / ny;
    this.X = new CausticCosine(nx); this.Y = new CausticCosine(ny);
    const n = nx * ny, m = Math.max(nx, ny) + 2;
    this.lap = new Float64Array(n); this.tmp = new Float64Array(n); this.work = new Float64Array(n);
    this.cx = new Float64Array((nx + 1) * (ny + 1)); this.cy = new Float64Array((nx + 1) * (ny + 1));
    this.v = new Int32Array(m); this.z = new Float64Array(m); this.f = new Float64Array(m);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const e = (2 - 2 * Math.cos((Math.PI * i) / nx)) / this.hx ** 2 + (2 - 2 * Math.cos((Math.PI * j) / ny)) / this.hy ** 2;
      this.lap[j * nx + i] = e ? 1 / e : 0;
    }
  }
  /** phi += step * (-laplacian)^-1 (want - have). Returns the squared size of the gradient. */
  climb(phi: Float64Array, want: Float64Array, have: Float64Array, step: number): number {
    const { nx, ny, work: w, lap, X, Y } = this, n = nx * ny;
    for (let i = 0; i < n; i++) w[i] = want[i] - have[i];
    for (let j = 0; j < ny; j += 2) X.forward(w, j * nx, (j + 1) * nx, 1);
    for (let i = 0; i < nx; i += 2) Y.forward(w, i, i + 1, nx);
    let size = 0;
    for (let i = 0; i < n; i++) {
      const o = w[i] * lap[i];
      size += w[i] * o * (i % nx ? 2 : 1) * (i >= nx ? 2 : 1);
      w[i] = o;
    }
    for (let i = 0; i < nx; i += 2) Y.inverse(w, i, i + 1, nx);
    for (let j = 0; j < ny; j += 2) X.inverse(w, j * nx, (j + 1) * nx, 1);
    for (let i = 0; i < n; i++) phi[i] += w[i] * step;
    return size / (n * n);
  }
  /** out(y) = min over x of |x-y|^2 / 2 - src(x): lower envelopes of parabolas, one axis after the other. */
  turn(src: Float64Array, out: Float64Array) {
    const { nx, ny, tmp } = this;
    for (let i = 0; i < nx * ny; i++) tmp[i] = -src[i];
    for (let j = 0; j < ny; j++) this.envelope(tmp, out, j * nx, 1, nx, this.hx);
    tmp.set(out);
    for (let i = 0; i < nx; i++) this.envelope(tmp, out, i, nx, ny, this.hy);
  }
  private envelope(src: Float64Array, out: Float64Array, o: number, step: number, n: number, h: number) {
    const { v, z, f } = this, a = 2 / (h * h);
    for (let q = 0; q < n; q++) f[q] = src[o + q * step] * a;
    let k = 0;
    v[0] = 0; z[0] = -1e20; z[1] = 1e20;
    for (let q = 1; q < n; q++) {
      const e = f[q] + q * q;
      let s = (e - f[v[k]] - v[k] * v[k]) / (2 * (q - v[k]));
      while (s <= z[k]) { k--; s = (e - f[v[k]] - v[k] * v[k]) / (2 * (q - v[k])); }
      v[++k] = q; z[k] = s; z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      const d = q - v[k];
      out[o + q * step] = (d * d + f[v[k]]) / a;
    }
  }
  /** Gradient at the corners of the cells; the light at the border may only slide along it. */
  private corners(phi: Float64Array) {
    const { nx, ny, hx, hy, cx, cy } = this, w = nx + 1;
    for (let j = 0; j <= ny; j++) {
      const a = Math.max(0, j - 1) * nx, b = Math.min(ny - 1, j) * nx;
      for (let i = 0; i <= nx; i++) {
        const l = Math.max(0, i - 1), r = Math.min(nx - 1, i);
        cx[j * w + i] = ((phi[a + r] - phi[a + l] + phi[b + r] - phi[b + l]) * 0.5) / hx;
        cy[j * w + i] = ((phi[b + l] - phi[a + l] + phi[b + r] - phi[a + r]) * 0.5) / hy;
      }
    }
  }
  /** Carry a mass along x - grad phi and see what density arrives. */
  push(phi: Float64Array, mass: Float64Array, out: Float64Array) {
    this.corners(phi);
    const { nx, ny, hx, hy, cx, cy } = this, w = nx + 1;
    out.fill(0);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const c = j * w + i;
      const x0 = i - cx[c] / hx, x1 = i + 1 - cx[c + 1] / hx, x2 = i - cx[c + w] / hx, x3 = i + 1 - cx[c + w + 1] / hx;
      const y0 = j - cy[c] / hy, y1 = j - cy[c + 1] / hy, y2 = j + 1 - cy[c + w] / hy, y3 = j + 1 - cy[c + w + 1] / hy;
      const kx = Math.min(12, Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(x3 - x2), Math.abs(y1 - y0), Math.abs(y3 - y2)))));
      const ky = Math.min(12, Math.max(1, Math.ceil(Math.max(Math.abs(x2 - x0), Math.abs(x3 - x1), Math.abs(y2 - y0), Math.abs(y3 - y1)))));
      const m = mass[j * nx + i] / (kx * ky);
      for (let q = 0; q < ky; q++) {
        const v = (q + 0.5) / ky;
        const ax = x0 + (x2 - x0) * v, bx = x1 + (x3 - x1) * v, ay = y0 + (y2 - y0) * v, by = y1 + (y3 - y1) * v;
        for (let p = 0; p < kx; p++) {
          const u = (p + 0.5) / kx;
          const X = Math.max(0, Math.min(nx - 1.0001, ax + (bx - ax) * u - 0.5)), Y = Math.max(0, Math.min(ny - 1.0001, ay + (by - ay) * u - 0.5));
          const I = X | 0, J = Y | 0, fx = X - I, fy = Y - J, o = J * nx + I;
          out[o] += m * (1 - fx) * (1 - fy); out[o + 1] += m * fx * (1 - fy);
          out[o + nx] += m * (1 - fx) * fy; out[o + nx + 1] += m * fx * fy;
        }
      }
    }
  }
  /** A binomial blur that keeps the slope at the border. With `where` (0..1 per cell) only in some places. */
  smooth(phi: Float64Array, passes: number, where?: Float32Array) {
    const { nx, ny, tmp, work } = this;
    for (let k = 0; k < passes; k++) {
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const o = j * nx + i;
        tmp[o] = phi[o] * 0.5 + (phi[i ? o - 1 : o] + phi[i < nx - 1 ? o + 1 : o]) * 0.25;
      }
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const o = j * nx + i, v = tmp[o] * 0.5 + (tmp[j ? o - nx : o] + tmp[j < ny - 1 ? o + nx : o]) * 0.25;
        work[o] = where ? phi[o] + (v - phi[o]) * where[o] : v;
      }
      phi.set(work);
    }
  }
  /** Less than 1 where neighbouring light parts for two different strokes: there the surface keeps its crease. */
  torn(phi: Float64Array): Float32Array {
    this.corners(phi);
    const { nx, ny, hx, hy, cx, cy } = this, w = nx + 1, out = new Float32Array(nx * ny).fill(1);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const c = j * w + i;
      const x = Math.max(Math.abs(cx[c + 1] - cx[c]), Math.abs(cx[c + w + 1] - cx[c + w]), Math.abs(cx[c + w] - cx[c]), Math.abs(cx[c + w + 1] - cx[c + 1])) / hx;
      const y = Math.max(Math.abs(cy[c + 1] - cy[c]), Math.abs(cy[c + w + 1] - cy[c + w]), Math.abs(cy[c + w] - cy[c]), Math.abs(cy[c + w + 1] - cy[c + 1])) / hy;
      if (Math.max(x, y) > 3.5) out[j * nx + i] = 0.6;
    }
    return out;
  }
  /** Is the light of a cell bound for the middle of something bright, or for an edge? */
  settled(phi: Float64Array, picture: Float64Array): Float32Array {
    this.corners(phi);
    const { nx, ny, hx, hy, cx, cy } = this, w = nx + 1, out = new Float32Array(nx * ny);
    let top = 0;
    for (let i = 0; i < nx * ny; i++) top = Math.max(top, picture[i]);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const c = j * w + i;
      const x = Math.round(i - (cx[c] + cx[c + 1] + cx[c + w] + cx[c + w + 1]) / 4 / hx), y = Math.round(j - (cy[c] + cy[c + 1] + cy[c + w] + cy[c + w + 1]) / 4 / hy);
      let low = top;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) low = Math.min(low, picture[Math.max(0, Math.min(ny - 1, y + b)) * nx + Math.max(0, Math.min(nx - 1, x + a))]);
      out[j * nx + i] = low > top * 0.8 ? 1 : 0;
    }
    return out;
  }
  read(phi: Float64Array): Float32Array {
    this.corners(phi);
    const { nx, ny, cx, cy } = this, w = nx + 1, to = new Float32Array(w * (ny + 1) * 2);
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const c = j * w + i;
      to[c * 2] = Math.max(0, Math.min(1, (i * this.hx - cx[c]) / (nx * this.hx)));
      to[c * 2 + 1] = Math.max(0, Math.min(1, j * this.hy - cy[c]));
    }
    return to;
  }
}

const causticHalve = (src: Float64Array, nx: number, ny: number) => {
  const out = new Float64Array((nx * ny) / 4);
  for (let j = 0; j < ny; j += 2) for (let i = 0; i < nx; i += 2) out[(j / 2) * (nx / 2) + i / 2] = (src[j * nx + i] + src[j * nx + i + 1] + src[(j + 1) * nx + i] + src[(j + 1) * nx + i + 1]) / 4;
  return out;
};
const causticDouble = (src: Float64Array, nx: number, ny: number) => {
  const out = new Float64Array(nx * ny * 4), at = (i: number, j: number) => src[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
  for (let j = 0; j < ny * 2; j++) for (let i = 0; i < nx * 2; i++) {
    const a = i >> 1, b = j >> 1, da = i & 1 ? 1 : -1, db = j & 1 ? 1 : -1;
    out[j * nx * 2 + i] = (9 * at(a, b) + 3 * at(a + da, b) + 3 * at(a, b + db) + at(a + da, b + db)) / 16;
  }
  return out;
};

/** `picture`: how much light each cell should get, nx * ny values above zero, powers of two on each side. */
export function causticTransport(picture: Float32Array, nx: number, ny: number, aspect: number, rounds = [12, 8, 4], smooth = 2): CausticPlan {
  const pictures = [Float64Array.from(picture)];
  while (pictures.length < rounds.length) { const s = 2 ** (pictures.length - 1); pictures.push(causticHalve(pictures[pictures.length - 1], nx / s, ny / s)); }
  let psi = new Float64Array(0), level!: CausticLevel, phi!: Float64Array;
  rounds.forEach((turns, r) => {
    const s = 2 ** (rounds.length - 1 - r), X = nx / s, Y = ny / s, n = X * Y;
    const nu = pictures[rounds.length - 1 - r];
    let sum = 0, top = 1;
    for (let i = 0; i < n; i++) sum += nu[i];
    for (let i = 0; i < n; i++) { nu[i] *= n / sum; top = Math.max(top, nu[i]); }
    level = new CausticLevel(X, Y, aspect);
    const mu = new Float64Array(n).fill(1), rho = new Float64Array(n);
    psi = r ? causticDouble(psi, X / 2, Y / 2) : new Float64Array(n);
    phi = new Float64Array(n);
    const value = () => { let v = 0; for (let i = 0; i < n; i++) v += psi[i] * nu[i] + phi[i] * mu[i]; return v / n; };
    const pace = (step: number, was: number, now: number, size: number) => (now - was > size * step * 0.7 ? step * 1.25 : now - was < size * step * 0.3 ? step * 0.75 : step);
    level.turn(psi, phi); level.turn(phi, psi);
    let step = 4 / top, old = value();
    for (let k = 0; k < turns; k++) {
      level.push(phi, mu, rho);
      let size = level.climb(psi, nu, rho, step);
      level.turn(psi, phi); level.turn(phi, psi);
      let now = value();
      step = pace(step, old, now, size); old = now;
      level.push(psi, nu, rho);
      size = level.climb(phi, mu, rho, step);
      level.turn(phi, psi); level.turn(psi, phi);
      now = value();
      step = pace(step, old, now, size); old = now;
    }
  });
  // The envelopes only know whole cells, which scars the second derivative, and that is what brightness is made of.
  level.smooth(phi, 1, level.torn(phi));
  level.smooth(phi, smooth, level.settled(phi, pictures[0]));
  return { nx, ny, to: level.read(phi) };
}
