import { clamp, hash, stream } from '../../core';
import type { ShatterPattern } from './fracture';

/**
 * The chunks as rigid bodies. They start in contact along every crack, so what lets go first pushes and
 * wedges the rest; angular momentum is kept as such, which is why long plates tumble the way they do.
 */
export interface ShatterBodies {
  /** Position, turn (x, y, z, w), speed, angular momentum. */
  x: Float64Array;
  q: Float64Array;
  v: Float64Array;
  l: Float64Array;
  /** Angular velocity, kept for drawing between two steps. */
  w: Float64Array;
  /** 1 once it has let go of the wall. */
  free: Uint8Array;
  /** Bonds that can never touch again. */
  gone: Uint8Array;
  /** Seconds of falling time since the slab let go. */
  tau: number;
}
/** Gravity in slab units: the slab is about two metres wide, so it falls with some weight. */
export const SHATTER_G = 5.4;
export interface ShatterLaw {
  pattern: ShatterPattern;
  thick: number;
  /** Air between the back of the slab and the picture behind it. */
  gap: number;
  gravity: number;
  force: number;
  tall: number;
  seed: number;
  /** When each chunk lets go, in falling time. */
  release: Float64Array;
}

export function shatterLaw(pattern: ShatterPattern, o: { thick: number; gap: number; gravity: number; force: number; tall: number; seed: number }): ShatterLaw {
  const release = Float64Array.from(pattern.chunks, (c, k) => {
    const up = (c.y - pattern.hit[1]) / o.tall;
    return Math.max(0, (c.far - 0.1) / 3.1) + Math.max(0, up) * 0.06 + hash(k, o.seed, 5) * 0.07 * Math.min(1, c.far * 3);
  });
  // One large plate high up hangs on for a moment longer than anybody expects.
  let last = -1, most = 0;
  pattern.chunks.forEach((c, k) => {
    const score = c.area * clamp((c.y / o.tall + 0.1) * 3) * clamp((c.far - 0.25) * 5) * clamp((o.tall / 2 - c.y) * 12, 0.2, 1);
    if (score > most) { most = score; last = k; }
  });
  if (last >= 0) release[last] += 0.17;
  return { pattern, release, ...o };
}

export function shatterStart(law: ShatterLaw): ShatterBodies {
  const n = law.pattern.chunks.length;
  const s: ShatterBodies = {
    x: new Float64Array(n * 3), q: new Float64Array(n * 4), v: new Float64Array(n * 3), l: new Float64Array(n * 3), w: new Float64Array(n * 3),
    free: new Uint8Array(n), gone: new Uint8Array(law.pattern.bonds.length), tau: 0,
  };
  law.pattern.chunks.forEach((c, k) => { s.x[k * 3] = c.x; s.x[k * 3 + 1] = c.y; s.x[k * 3 + 2] = -law.thick / 2; s.q[k * 4 + 3] = 1; });
  return s;
}
export const shatterClone = (s: ShatterBodies): ShatterBodies => ({
  x: s.x.slice(), q: s.q.slice(), v: s.v.slice(), l: s.l.slice(), w: s.w.slice(), free: s.free.slice(), gone: s.gone.slice(), tau: s.tau,
});

/** Turn a vector by the quaternion at q[i]. */
export function shatterTurn(q: ArrayLike<number>, i: number, x: number, y: number, z: number, out: Float64Array) {
  const a = q[i], b = q[i + 1], c = q[i + 2], w = q[i + 3];
  const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  out[0] = x + w * tx + b * tz - c * ty;
  out[1] = y + w * ty + c * tx - a * tz;
  out[2] = z + w * tz + a * ty - b * tx;
}

const ROOM = 512;
/* Scratch, so that nothing is allocated while stepping: inverse mass and inverse inertia in the world. */
const shatterInv = new Float64Array(ROOM);
const shatterIn = new Float64Array(ROOM * 9);
const shatterA = new Float64Array(3);
const shatterB = new Float64Array(3);
const shatterN = new Float64Array(3);

/** One push at a place on a body: changes speed, angular momentum and angular velocity together. */
function shatterPush(s: ShatterBodies, k: number, rx: number, ry: number, rz: number, jx: number, jy: number, jz: number) {
  const i = k * 3, m = shatterInv[k];
  if (!m) return;
  s.v[i] += jx * m; s.v[i + 1] += jy * m; s.v[i + 2] += jz * m;
  const tx = ry * jz - rz * jy, ty = rz * jx - rx * jz, tz = rx * jy - ry * jx;
  s.l[i] += tx; s.l[i + 1] += ty; s.l[i + 2] += tz;
  const I = shatterIn, o = k * 9;
  s.w[i] += I[o] * tx + I[o + 1] * ty + I[o + 2] * tz;
  s.w[i + 1] += I[o + 3] * tx + I[o + 4] * ty + I[o + 5] * tz;
  s.w[i + 2] += I[o + 6] * tx + I[o + 7] * ty + I[o + 8] * tz;
}
/** How easily a point moves along a direction: the denominator of every contact. */
function shatterEase(k: number, rx: number, ry: number, rz: number, nx: number, ny: number, nz: number) {
  if (!shatterInv[k]) return 0;
  const cx = ry * nz - rz * ny, cy = rz * nx - rx * nz, cz = rx * ny - ry * nx, I = shatterIn, o = k * 9;
  return shatterInv[k] + cx * (I[o] * cx + I[o + 1] * cy + I[o + 2] * cz) + cy * (I[o + 3] * cx + I[o + 4] * cy + I[o + 5] * cz) + cz * (I[o + 6] * cx + I[o + 7] * cy + I[o + 8] * cz);
}

/** Inverse inertia and angular velocity from the present turn. Mass is area: thickness cancels out. */
function shatterMass(s: ShatterBodies, law: ShatterLaw, k: number) {
  const o = k * 9, i = k * 3, I = shatterIn;
  if (!s.free[k]) { shatterInv[k] = 0; I.fill(0, o, o + 9); s.w[i] = s.w[i + 1] = s.w[i + 2] = 0; return; }
  const c = law.pattern.chunks[k], m = c.area, t = law.thick * law.thick / 12;
  shatterInv[k] = 1 / m;
  // In the chunk's own frame: about x it is y² + t²/12, about y x² + t²/12, and they are coupled.
  const a = m * (c.yy + t), b = m * (c.xx + t), d = -m * c.xy, det = a * b - d * d, zz = 1 / (m * (c.xx + c.yy));
  const ia = b / det, ib = a / det, id = -d / det;
  const q = s.q, j = k * 4, x = q[j], y = q[j + 1], z = q[j + 2], w = q[j + 3];
  const r00 = 1 - 2 * (y * y + z * z), r01 = 2 * (x * y - z * w), r02 = 2 * (x * z + y * w);
  const r10 = 2 * (x * y + z * w), r11 = 1 - 2 * (x * x + z * z), r12 = 2 * (y * z - x * w);
  const r20 = 2 * (x * z - y * w), r21 = 2 * (y * z + x * w), r22 = 1 - 2 * (x * x + y * y);
  const p0 = r00 * ia + r01 * id, p1 = r00 * id + r01 * ib, p2 = r02 * zz;
  const u0 = r10 * ia + r11 * id, u1 = r10 * id + r11 * ib, u2 = r12 * zz;
  const e0 = r20 * ia + r21 * id, e1 = r20 * id + r21 * ib, e2 = r22 * zz;
  I[o] = p0 * r00 + p1 * r01 + p2 * r02; I[o + 1] = p0 * r10 + p1 * r11 + p2 * r12; I[o + 2] = p0 * r20 + p1 * r21 + p2 * r22;
  I[o + 3] = I[o + 1]; I[o + 4] = u0 * r10 + u1 * r11 + u2 * r12; I[o + 5] = u0 * r20 + u1 * r21 + u2 * r22;
  I[o + 6] = I[o + 2]; I[o + 7] = I[o + 5]; I[o + 8] = e0 * r20 + e1 * r21 + e2 * r22;
  const l = s.l;
  s.w[i] = I[o] * l[i] + I[o + 1] * l[i + 1] + I[o + 2] * l[i + 2];
  s.w[i + 1] = I[o + 3] * l[i] + I[o + 4] * l[i + 1] + I[o + 5] * l[i + 2];
  s.w[i + 2] = I[o + 6] * l[i] + I[o + 7] * l[i + 1] + I[o + 8] * l[i + 2];
}

/** What a chunk is given when it lets go: the shock lifts the edge that is nearest to the hit. */
function shatterKick(s: ShatterBodies, law: ShatterLaw, k: number, hand: readonly [number, number]) {
  const c = law.pattern.chunks[k], rnd = stream(k * 7 + law.seed * 101);
  const dx = c.x - law.pattern.hit[0], dy = c.y - law.pattern.hit[1], d = Math.hypot(dx, dy) || 1;
  const near = Math.exp(-d * 3.4), small = clamp(0.055 / c.radius, 0.25, 1.15);
  const out = law.force * (0.1 + 1.25 * near) * (0.75 + rnd() * 0.5);
  // Splinters thicker than they are wide stay behind; what comes at the lens should be a plate.
  const front = clamp(c.radius / law.thick - 0.3, 0.3, 1) * law.force * (0.2 + 2.9 * near ** 1.2 + 0.9 * rnd() ** 3) * (0.55 + rnd() * 0.8) * (0.75 + 0.35 * small);
  const i = k * 3, m = c.area;
  s.v[i] = (dx / d) * out + hand[0] * (0.15 + near) * 0.7;
  s.v[i + 1] = (dy / d) * out * 0.8 + 0.1 * law.force * near + hand[1] * (0.15 + near) * 0.7;
  s.v[i + 2] = front;
  // The turn that opens it like a petal, and a little of its own.
  const spin = law.force * (0.8 + 2.6 * near) * small * (0.6 + rnd() * 0.9);
  // Far from the hit they mostly topple: the foot is held by its neighbours, the head comes forward.
  const topple = (1 - near) * (1.2 + 4.2 * rnd()) * (rnd() < 0.78 ? 1 : -0.7) * Math.sqrt(small);
  const wx = (-dy / d) * spin + topple + (rnd() - 0.5) * 1.6 * small, wy = (dx / d) * spin + (rnd() - 0.5) * (2.4 * small + 1.6), wz = (rnd() - 0.5) * (2.6 * small + 1);
  const t = law.thick * law.thick / 12;
  s.l[i] = m * ((c.yy + t) * wx - c.xy * wy);
  s.l[i + 1] = m * ((c.xx + t) * wy - c.xy * wx);
  s.l[i + 2] = m * (c.xx + c.yy) * wz;
}

export function shatterStep(s: ShatterBodies, law: ShatterLaw, dt: number, hand: readonly [number, number]) {
  const { chunks, bonds } = law.pattern, n = chunks.length;
  const [a, b, nrm] = [shatterA, shatterB, shatterN];
  for (let k = 0; k < n; k++) {
    if (!s.free[k] && s.tau >= law.release[k]) { s.free[k] = 1; shatterKick(s, law, k, hand); }
    if (s.free[k]) s.v[k * 3 + 1] -= SHATTER_G * law.gravity * dt;
    shatterMass(s, law, k);
  }
  /* Crack faces against each other: four corners of the surface they share. */
  for (let pass = 0; pass < 2; pass++) for (let e = 0; e < bonds.length; e++) {
    if (s.gone[e]) continue;
    const bond = bonds[e], A = bond.a, B = bond.b;
    if (!s.free[A] && !s.free[B]) continue;
    shatterTurn(s.q, A * 4, bond.nx, bond.ny, 0, nrm);
    const nx = nrm[0], ny = nrm[1], nz = nrm[2], i = A * 3, j = B * 3;
    let apart = 0;
    for (let c = 0; c < 4; c++) {
      const px = bond.p[c & 1 ? 2 : 0], py = bond.p[c & 1 ? 3 : 1], pz = c & 2 ? law.thick / 2 : -law.thick / 2;
      shatterTurn(s.q, A * 4, px - chunks[A].x, py - chunks[A].y, pz, a);
      shatterTurn(s.q, B * 4, px - chunks[B].x, py - chunks[B].y, pz, b);
      const gx = s.x[j] + b[0] - s.x[i] - a[0], gy = s.x[j + 1] + b[1] - s.x[i + 1] - a[1], gz = s.x[j + 2] + b[2] - s.x[i + 2] - a[2];
      const d = gx * nx + gy * ny + gz * nz, side = Math.hypot(gx - d * nx, gy - d * ny, gz - d * nz);
      if (side > law.thick * 1.6 + bond.length * 0.25 || d > 0.08) { apart++; continue; }
      if (d > 0.0004) continue;
      const w = s.w, v = s.v;
      const vx = v[j] + w[j + 1] * b[2] - w[j + 2] * b[1] - v[i] - w[i + 1] * a[2] + w[i + 2] * a[1];
      const vy = v[j + 1] + w[j + 2] * b[0] - w[j] * b[2] - v[i + 1] - w[i + 2] * a[0] + w[i] * a[2];
      const vz = v[j + 2] + w[j] * b[1] - w[j + 1] * b[0] - v[i + 2] - w[i] * a[1] + w[i + 1] * a[0];
      const vn = vx * nx + vy * ny + vz * nz;
      const want = Math.min(0.35, -d * 12) + 0.02;
      if (vn >= want) continue;
      const give = shatterEase(A, a[0], a[1], a[2], nx, ny, nz) + shatterEase(B, b[0], b[1], b[2], nx, ny, nz);
      const jn = (want - vn) / give;
      // Rough faces drag on each other while they slide.
      const tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz, slip = Math.hypot(tx, ty, tz);
      const jt = slip > 1e-6 ? Math.min(0.4 * jn, (slip / give) * 0.5) / slip : 0;
      const Jx = jn * nx - jt * tx, Jy = jn * ny - jt * ty, Jz = jn * nz - jt * tz;
      shatterPush(s, B, b[0], b[1], b[2], Jx, Jy, Jz);
      shatterPush(s, A, a[0], a[1], a[2], -Jx, -Jy, -Jz);
    }
    if (apart === 4) s.gone[e] = 1;
  }
  for (let k = 0; k < n; k++) {
    if (!s.free[k]) continue;
    const i = k * 3, j = k * 4, c = chunks[k];
    /* The picture behind is a wall. */
    if (s.x[i + 2] - c.radius < -law.gap) {
      const m = c.when.length, by = Math.max(1, m >> 3);
      for (let p = 0; p < m; p += by) {
        shatterTurn(s.q, j, c.outline[p * 2], c.outline[p * 2 + 1], -law.thick / 2, a);
        if (s.x[i + 2] + a[2] > -law.gap) continue;
        const vz = s.v[i + 2] + s.w[i] * a[1] - s.w[i + 1] * a[0];
        if (vz < 0) shatterPush(s, k, a[0], a[1], a[2], 0, 0, (-vz * 1.35) / shatterEase(k, a[0], a[1], a[2], 0, 0, 1));
      }
      if (s.x[i + 2] < -law.gap + law.thick / 2) s.x[i + 2] = -law.gap + law.thick / 2;
    }
    s.x[i] += s.v[i] * dt; s.x[i + 1] += s.v[i + 1] * dt; s.x[i + 2] += s.v[i + 2] * dt;
    shatterSpin(s.q, j, s.w[i] * dt, s.w[i + 1] * dt, s.w[i + 2] * dt, s.q);
  }
  s.tau += dt;
}

/** Turn a quaternion further by a small rotation vector. */
export function shatterSpin(q: Float64Array, j: number, x: number, y: number, z: number, out: Float64Array, o = j) {
  const angle = Math.hypot(x, y, z), f = angle > 1e-9 ? Math.sin(angle / 2) / angle : 0.5;
  const a = x * f, b = y * f, c = z * f, w = Math.cos(angle / 2);
  const [qx, qy, qz, qw] = [q[j], q[j + 1], q[j + 2], q[j + 3]];
  const X = w * qx + a * qw + b * qz - c * qy, Y = w * qy + b * qw + c * qx - a * qz, Z = w * qz + c * qw + a * qy - b * qx, W = w * qw - a * qx - b * qy - c * qz;
  const l = 1 / Math.hypot(X, Y, Z, W);
  out[o] = X * l; out[o + 1] = Y * l; out[o + 2] = Z * l; out[o + 3] = W * l;
}
