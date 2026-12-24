import { clamp, hash, mix, smooth, type InputTrack, type Touch } from '../../core';

/**
 * The cloth: a sheet of points held together by lengths, lying on a table that is the picture plane.
 * Units: the short side of the stage is 1; x to the right, y up, z towards the camera.
 */
export const YANK_DT = 1 / 120;
/** From the camera to the table. The lens is chosen so that the table fills the stage exactly. */
export const YANK_FAR = 1.95;

export interface YankState {
  /** Where every point is, and how fast it goes. */
  p: Float32Array;
  v: Float32Array;
  /** 0 lying flat and untouched, 1 moving, 2 out of the picture. */
  mode: number;
  /** Who holds it: 0 nobody, 1 the score, 2 a finger, 3 a throw that carries on after the finger. */
  held: number;
  /** The place on the cloth (at rest) that is pinched, and how closed the fingers are. */
  gx: number; gy: number; grip: number;
  hx: number; hy: number; hz: number;
  ux: number; uy: number; uz: number;
  /** Seconds since the cloth was let go to lie down again, or -1. */
  back: number;
  /** The score's yank is put off by this much after a hand has played with the cloth. */
  late: number;
  /** 1 while the cloth is being thrown back. */
  thrown: number;
}

/** What the score asks for at a moment. */
export interface YankCue { grip: number; pull: number; lift: number; fly: number; high: number; calm: number }
export interface YankPlan {
  wide: number; tall: number;
  /** Direction of the pull, and the place that is pinched. */
  dx: number; dy: number; px: number; py: number;
  /** Distance the hand travels. */
  travel: number;
  weight: number; stiff: number; seed: number;
  /** When the yank begins, when the picture has changed, when the way back is over. */
  start: number; hold: number; end: number;
  cue: (t: number) => YankCue;
}
export type YankWorld = ReturnType<typeof yankWorld>;

export function yankWorld(plan: YankPlan) {
  const { wide, tall, dx, dy } = plan;
  const cell = Math.sqrt((wide * tall) / 2700);
  const nx = Math.round(wide / cell) + 1, ny = Math.round(tall / cell) + 1;
  const n = nx * ny;
  const lx = wide / (nx - 1), ly = tall / (ny - 1);
  const rx = new Float32Array(n), ry = new Float32Array(n), rough = new Float32Array(n);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    rx[k] = (i / (nx - 1) - 0.5) * wide;
    ry[k] = (j / (ny - 1) - 0.5) * tall;
    rough[k] = hash(i, j, plan.seed) - 0.5;
  }
  const q = new Float32Array(n * 3);      // positions being solved for
  const w = new Float32Array(n);          // 0 = between the fingers
  const push = new Float32Array(n * 3);   // what evens out the folds of the thrown sheet
  const reach = new Float32Array(n);      // length of cloth between a point and the fingers

  const init = (): YankState => {
    const p = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { p[k * 3] = rx[k]; p[k * 3 + 1] = ry[k]; }
    return { p, v: new Float32Array(n * 3), mode: 0, held: 0, gx: 0, gy: 0, grip: 0, hx: 0, hy: 0, hz: 0, ux: 0, uy: 0, uz: 0, back: -1, late: 0, thrown: 0 };
  };
  const clone = (s: YankState): YankState => ({ ...s, p: s.p.slice(), v: s.v.slice() });
  const flat = (s: YankState) => {
    for (let k = 0; k < n; k++) { s.p[k * 3] = rx[k]; s.p[k * 3 + 1] = ry[k]; s.p[k * 3 + 2] = 0; }
    s.v.fill(0);
    s.mode = 0; s.held = 0; s.back = -1; s.thrown = 0; s.grip = 0;
  };

  /** The highest point of cloth under a place on the stage (fractions, y down), or -1. */
  const under = (s: YankState, x: number, y: number): number => {
    if (s.mode === 2) return -1;
    const X = (x - 0.5) * wide, Y = (0.5 - y) * tall;
    let best = -1, top = -1;
    const near = cell * cell * 0.9;
    for (let k = 0; k < n; k++) {
      const z = s.p[k * 3 + 2], e = YANK_FAR / Math.max(0.2, YANK_FAR - z);
      const a = s.p[k * 3] * e - X, b = s.p[k * 3 + 1] * e - Y, d = a * a + b * b;
      if (d < near * e * e && z - d * 2 > top) { top = z - d * 2; best = k; }
    }
    return best;
  };

  /* ---- one length of thread between two points ---- */
  const run = (from: number, step: number, count: number, off: number, L: number, push: number, pull: number) => {
    const most = L * L;
    for (let c = 0, a = from | 0; c < count; c++, a = (a + step) | 0) {
      const b = (a + off) | 0, a3 = (a * 3) | 0, b3 = (b * 3) | 0;
      const X = q[b3] - q[a3], Y = q[b3 + 1] - q[a3 + 1], Z = q[b3 + 2] - q[a3 + 2];
      const dd = X * X + Y * Y + Z * Z, k = dd > most ? pull : push;
      if (k === 0 || dd < 1e-16) continue;
      const wa = w[a], wb = w[b], sum = wa + wb;
      if (sum === 0) continue;
      const e = ((1 - L / Math.sqrt(dd)) * k) / sum, ea = e * wa, eb = e * wb;
      q[a3] += X * ea; q[a3 + 1] += Y * ea; q[a3 + 2] += Z * ea;
      q[b3] -= X * eb; q[b3 + 1] -= Y * eb; q[b3 + 2] -= Z * eb;
    }
  };
  const diag = Math.hypot(lx, ly);
  const threads = (odd: boolean, bend: number, shear: number) => {
    // Alternate the order, or the sheet would creep towards one corner.
    if (odd) for (let j = 0; j < ny; j++) run(j * nx, 1, nx - 1, 1, lx, 1, 1);
    else for (let j = ny - 1; j >= 0; j--) run(j * nx + nx - 2, -1, nx - 1, 1, lx, 1, 1);
    if (odd) for (let j = 0; j < ny - 1; j++) run(j * nx, 1, nx, nx, ly, 1, 1);
    else for (let j = ny - 2; j >= 0; j--) run(j * nx, 1, nx, nx, ly, 1, 1);
    for (let j = 0; j < ny - 1; j++) {
      run(j * nx, 1, nx - 1, nx + 1, diag, shear, shear);
      run(j * nx + 1, 1, nx - 1, nx - 1, diag, shear, shear);
    }
    if (!bend) return;
    for (let j = 0; j < ny; j++) run(j * nx, 1, nx - 2, 2, lx * 2, bend, 0);
    for (let j = 0; j < ny - 2; j++) run(j * nx, 1, nx, nx * 2, ly * 2, bend, 0);
  };

  /* ---- cloth on cloth: layers keep a little distance, so a fold lies on the sheet and not in it ---- */
  const MASK = 8191, THICK = cell * 0.62, ROOM = THICK * 2;
  const from = new Int32Array(MASK + 2), who = new Int32Array(n), slotOf = new Int32Array(n);
  const slot = (x: number, y: number, z: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & MASK;
  const layers = () => {
    from.fill(0);
    for (let k = 0, o = 0; k < n; k++, o += 3) {
      const h = slot(Math.floor(q[o] / ROOM), Math.floor(q[o + 1] / ROOM), Math.floor(q[o + 2] / ROOM));
      slotOf[k] = h;
      from[h + 1]++;
    }
    for (let h = 0; h <= MASK; h++) from[h + 1] += from[h];
    for (let k = n - 1; k >= 0; k--) who[--from[slotOf[k] + 1]] = k;
    // from[h + 1] is now where slot h begins; it ends where the next one begins.
    for (let a = 0, o = 0; a < n; a++, o += 3) {
      if (q[o + 2] < THICK * 0.3) continue;
      const cx = Math.floor(q[o] / ROOM - 0.5), cy = Math.floor(q[o + 1] / ROOM - 0.5), cz = Math.floor(q[o + 2] / ROOM - 0.5);
      const ai = a % nx, aj = (a / nx) | 0;
      for (let e = 0; e < 8; e++) {
        const h = slot(cx + (e & 1), cy + ((e >> 1) & 1), cz + (e >> 2)), end = h < MASK ? from[h + 2] : n;
        for (let i = from[h + 1]; i < end; i++) {
          const b = who[i];
          if (b === a) continue;
          const r = b * 3, X = q[r] - q[o], Y = q[r + 1] - q[o + 1], Z = q[r + 2] - q[o + 2], dd = X * X + Y * Y + Z * Z;
          if (dd >= THICK * THICK || dd < 1e-14) continue;
          if (Math.abs((b % nx) - ai) < 3 && Math.abs(((b / nx) | 0) - aj) < 3) continue;
          const sum = w[a] + w[b];
          if (!sum) continue;
          const d = Math.sqrt(dd), m = ((d - THICK) / d / sum) * 0.7, ma = m * w[a], mb = m * w[b];
          q[o] += X * ma; q[o + 1] += Y * ma; q[o + 2] += Z * ma;
          q[r] -= X * mb; q[r + 1] -= Y * mb; q[r + 2] -= Z * mb;
        }
      }
    }
  };

  const pinch = (s: YankState, x: number, y: number) => {
    s.gx = x; s.gy = y; s.grip = 0;
    s.back = -1;
  };

  const PATCH = 0.12;
  function advance(s: YankState, t: number, input: InputTrack) {
    const dt = YANK_DT;
    /* ---- who has the cloth ---- */
    const touch: Touch = input.at(t);
    const played = input.touches.length > 0 && t >= input.touches[0].t;
    if (touch.down && s.held !== 2) {
      const k = under(s, touch.x, touch.y);
      if (k >= 0) {
        s.mode = 1; s.held = 2; s.thrown = 0;
        pinch(s, rx[k], ry[k]);
        s.hx = s.p[k * 3]; s.hy = s.p[k * 3 + 1]; s.hz = s.p[k * 3 + 2];
        s.ux = s.uy = s.uz = 0;
      }
    } else if (!touch.down && s.held === 2) {
      const fast = Math.hypot(s.ux, s.uy);
      const out = Math.abs(s.hx) > wide * 0.5 || Math.abs(s.hy) > tall * 0.5;
      if (fast > 1.1 || out) {
        s.held = 3;
        if (fast < 0.4) { s.ux = Math.abs(s.hx) * tall > Math.abs(s.hy) * wide ? Math.sign(s.hx) * 0.5 : 0; s.uy = s.ux ? 0 : Math.sign(s.hy) * 0.5; }
      } else { s.held = 0; s.back = 0; }
    }
    if (!played && t >= plan.hold - 1e-6 && !s.thrown) toss(s);
    const cue = plan.cue(s.thrown ? t : t - s.late);
    if (s.mode === 2) return;
    if (s.mode === 0) {
      if (t - s.late < plan.start - 1e-6 || s.thrown) return;
      s.mode = 1; s.held = 1;
      pinch(s, plan.px, plan.py);
      s.hx = plan.px; s.hy = plan.py; s.hz = 0;
    }
    const { p, v } = s;
    if (s.thrown && t >= plan.end - 0.03) return flat(s);

    /* ---- the hand ---- */
    let X = s.hx, Y = s.hy, Z = s.hz;
    if (s.held === 1) {
      X = plan.px + dx * cue.pull * plan.travel; Y = plan.py + dy * cue.pull * plan.travel; Z = cue.lift;
      s.grip = cue.grip;
    } else if (s.held === 2) {
      s.grip = Math.min(1, s.grip + dt / 0.16);
      const far = Math.hypot(X - s.gx, Y - s.gy);
      const lift = 0.05 + 0.24 * smooth(0, 0.7, far);
      const e = (YANK_FAR - s.hz) / YANK_FAR;
      const tx = (touch.x - 0.5) * wide * e, ty = (0.5 - touch.y) * tall * e;
      // Fingers reach the pointer smoothly although it only reports now and then.
      const k = 1 - Math.exp(-dt * 38);
      X += (tx - X) * k; Y += (ty - Y) * k; Z += (lift - Z) * (1 - Math.exp(-dt * 9));
    } else if (s.held === 3) {
      s.grip = 1;
      const fast = Math.max(1e-6, Math.hypot(s.ux, s.uy)), go = Math.min(9, fast + 26 * dt);
      X += (s.ux / fast) * go * dt; Y += (s.uy / fast) * go * dt; Z += (0.34 - Z) * (1 - Math.exp(-dt * 7));
    }
    if (s.held) {
      const soft = s.held === 2 ? 1 - Math.exp(-dt * 45) : 1;
      s.ux += ((X - s.hx) / dt - s.ux) * soft; s.uy += ((Y - s.hy) / dt - s.uy) * soft; s.uz = (Z - s.hz) / dt;
      s.hx = X; s.hy = Y; s.hz = Z;
    }

    /* ---- weight and air ---- */
    const airy = mix(2.6, 0.55, plan.weight), fall = 9.8 * mix(0.75, 1.05, plan.weight) * dt;
    const drag = Math.exp(-dt * mix(0.9, 0.35, plan.weight));
    // Thrown, the sheet is full of air: only broad folds live in it, small ones are gone before they are seen.
    const calm = s.thrown ? 0.12 : 0.06, even = s.thrown ? 0.03 + 0.05 * smooth(0.3, 0.7, cue.calm) : 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, o = k * 3;
      const a = (i ? k - 1 : k) * 3, b = (i < nx - 1 ? k + 1 : k) * 3, c = (j ? k - nx : k) * 3, d = (j < ny - 1 ? k + nx : k) * 3;
      const ax = p[b] - p[a], ay = p[b + 1] - p[a + 1], az = p[b + 2] - p[a + 2];
      const bx = p[d] - p[c], by = p[d + 1] - p[c + 1], bz = p[d + 2] - p[c + 2];
      let mx = ay * bz - az * by, my = az * bx - ax * bz, mz = ax * by - ay * bx;
      const m = Math.sqrt(mx * mx + my * my + mz * mz) || 1;
      mx /= m; my /= m; mz /= m;
      // Neighbours rub on each other: what trembles from thread to thread dies at once, what moves together does not.
      v[o] += (v[a] + v[b] + v[c] + v[d] - 4 * v[o]) * calm; v[o + 1] += (v[a + 1] + v[b + 1] + v[c + 1] + v[d + 1] - 4 * v[o + 1]) * calm; v[o + 2] += (v[a + 2] + v[b + 2] + v[c + 2] + v[d + 2] - 4 * v[o + 2]) * calm;
      if (even) for (let e = 0; e < 3; e++) push[o + e] = (p[a + e] + p[b + e] + p[c + e] + p[d + e] - 4 * p[o + e] - (e === 0 ? rx[a / 3] + rx[b / 3] - 2 * rx[k] : e === 1 ? ry[c / 3] + ry[d / 3] - 2 * ry[k] : 0)) * even;
      const vn = v[o] * mx + v[o + 1] * my + v[o + 2] * mz;
      const e = -vn * Math.min(0.5, airy * (0.6 + Math.abs(vn)) * dt * 1.6);
      v[o] = (v[o] + mx * e) * drag; v[o + 1] = (v[o + 1] + my * e) * drag; v[o + 2] = (v[o + 2] + mz * e) * drag - fall;
      w[k] = 1;
    }

    /* ---- lying down again: by hand, or after the throw ---- */
    if (s.back >= 0) {
      s.back += dt;
      if (s.back >= 0.95) { flat(s); s.late = t + 0.55 - plan.start; return; }
      const c = smooth(0, 0.7, s.back), rate = 3 + 17 * c, spring = rate * rate * dt * c, brake = Math.exp(-2 * rate * dt * c);
      for (let k = 0, o = 0; k < n; k++, o += 3) {
        const X = rx[k] - p[o], Y = ry[k] - p[o + 1];
        v[o] = (v[o] + X * spring) * brake; v[o + 1] = (v[o + 1] + Y * spring) * brake;
        v[o + 2] = (v[o + 2] + (Math.min(0.3, Math.sqrt(X * X + Y * Y) * 0.5) - p[o + 2]) * spring) * brake + fall * c;
      }
    } else if (s.thrown) {
      /* Air is caught under the sheet. It is pressed out from the hands towards the free edge, lifts that edge last, and is gone. */
      const c = smooth(0.7, 1, cue.fly), front = cue.calm * 1.45 - 0.15, last = smooth(0.72, 0.98, cue.calm), full = c * (1 - 0.3 * cue.calm), run = cue.calm * 5, slack = 1 - smooth(0.25, 0.85, cue.calm), deep = 0.085 * Math.sqrt(slack);
      // The sheet goes with the hands: it neither shoots past them nor springs back when they stop.
      const go = (side * (plan.cue(t - dt).fly - cue.fly) * long * 1.12) / dt, along = (1 - Math.exp(-dt * 7)) * (1 - smooth(0.0, 0.3, cue.calm));
      for (let k = 0, o = 0; k < n; k++, o += 3) {
        const u = 0.5 - (A[k] / long) * side, b = (B[k] / broad) * 2;
        v[o + ia] += (go - v[o + ia]) * along;
        const down = Math.max(last, 1 - smooth(-0.12, 0.3, u - front + 0.1 * b * Math.sin(plan.seed * 2.4))), up = 1 - down;
        const rate = 5 * c + 17 * down, spring = rate * rate * dt, brake = Math.exp(-(1.0 + 0.9 * down) * rate * dt);
        // What is still in the air has not opened quite as far yet: a few broad folds, and the edge a little short of its place.
        const X = A[k] + side * long * 0.05 * u * up * slack, Y = B[k] * (1 - 0.09 * up * slack), folds = Math.sin(B[k] * 13.5 + u * 5.2 + plan.seed - run) * 0.6 + Math.sin(B[k] * 5.3 - u * 12.5 + plan.seed * 2.7 + run) * 0.6;
        v[o + ia] = (v[o + ia] + (X - p[o + ia]) * spring) * brake; v[o + ib] = (v[o + ib] + (Y - p[o + ib]) * spring) * brake;
        // Highest in the middle; at the free edge some of it already gets away.
        const sail = (0.2 * (1 - 0.7 * b * b) * (1 - 0.45 * smooth(0.6, 1, u)) + deep * folds) * full * up, hold = c * up * 240;
        v[o + 2] = (v[o + 2] + (sail - p[o + 2]) * hold * dt) * Math.exp(-c * up * 17 * dt) + fall * c * up * 0.9;
        const most = -0.5 - 1.1 * u;
        if (v[o + 2] < most) v[o + 2] += (most - v[o + 2]) * 0.25;
        const press = (8 + 14 * down) * down;
        v[o + 2] = (v[o + 2] - p[o + 2] * press * press * dt) * Math.exp(-1.6 * press * dt) + fall * down;
      }
    }

    if (s.thrown) for (let k = 0; k < n * 3; k++) q[k] = p[k] + v[k] * dt + push[k];
    else for (let k = 0; k < n * 3; k++) q[k] = p[k] + v[k] * dt;

    /* ---- the fingers ---- */
    if (s.held) {
      const tight = 1 - 0.85 * s.grip;
      for (let k = 0; k < n; k++) {
        const o = k * 3, ax = rx[k] - s.gx, ay = ry[k] - s.gy, r = Math.sqrt(ax * ax + ay * ay);
        reach[k] = r;
        if (r < PATCH) {
          w[k] = 0;
          q[o] = s.hx + ax * tight; q[o + 1] = s.hy + ay * tight; q[o + 2] = Math.max(0, s.hz - r * 0.55 * s.grip);
        } else if (r < 0.6) q[o + 2] += rough[k] * 0.005 * s.grip * (1.08 - s.grip) * (1 - r / 0.6);
      }
    }
    if (s.thrown) hands(cue);

    /* ---- lengths ---- */
    const bend = s.thrown ? mix(0.3, 0.7, plan.stiff) : mix(0.0, 0.6, plan.stiff ** 1.5), shear = mix(0.08, 0.6, plan.stiff);
    for (let it = s.thrown ? 1 : 0; it < 3; it++) {
      threads((it & 1) === 0, it === 1 && !s.thrown ? 0 : bend, shear);
      if (s.thrown) lip(t - plan.hold);
      if (s.held) for (let k = 0; k < n; k++) {
        if (!w[k]) continue;
        // A yarn runs from the fingers to every point: nothing can lag further behind than it is long.
        const o = k * 3, ax = q[o] - s.hx, ay = q[o + 1] - s.hy, az = q[o + 2] - s.hz, d = Math.sqrt(ax * ax + ay * ay + az * az), most = reach[k] * 1.015;
        if (d > most) { const e = most / d; q[o] = s.hx + ax * e; q[o + 1] = s.hy + ay * e; q[o + 2] = s.hz + az * e; }
      }
      for (let o = 2; o < n * 3; o += 3) if (q[o] < 0) q[o] = 0;
    }

    // The thrown sheet never lies on itself; the pulled one is looked at every other step.
    if (!s.thrown && Math.round(t / dt) & 1) {
      layers();
      for (let o = 2; o < n * 3; o += 3) if (q[o] < 0) q[o] = 0;
    }

    /* The last fraction of a millimetre, where a real sheet would be stopped by friction, is walked home. */
    const left = s.thrown ? plan.end - 0.03 - t : s.back >= 0 ? 0.95 - s.back : 1;
    if (left < 0.25) {
      const e = Math.min(1, (1.6 * dt) / Math.max(left, dt));
      for (let k = 0, o = 0; k < n; k++, o += 3) { q[o] += (rx[k] - q[o]) * e; q[o + 1] += (ry[k] - q[o + 1]) * e; q[o + 2] -= q[o + 2] * e; }
    }

    /* ---- new speeds; the table rubs ---- */
    const rub = mix(1.2, 3.2, plan.weight) * dt;
    let seen = false;
    for (let k = 0; k < n; k++) {
      const o = k * 3;
      let a = (q[o] - p[o]) / dt, b = (q[o + 1] - p[o + 1]) / dt, c = (q[o + 2] - p[o + 2]) / dt;
      if (q[o + 2] < 0.0015 && left >= 0.25) {
        const fast = Math.sqrt(a * a + b * b), keep = fast > rub ? 1 - rub / fast : 0;
        a *= keep; b *= keep;
        q[o] = p[o] + a * dt; q[o + 1] = p[o + 1] + b * dt;
      }
      p[o] = q[o]; p[o + 1] = q[o + 1]; p[o + 2] = q[o + 2];
      v[o] = a; v[o + 1] = b; v[o + 2] = c;
      const e = YANK_FAR / Math.max(0.1, YANK_FAR - p[o + 2]);
      seen ||= (Math.abs(p[o]) * e < wide * 0.5 + 0.12 && Math.abs(p[o + 1]) * e < tall * 0.5 + 0.12) || (Math.abs(p[o]) < wide * 0.5 + 0.5 && Math.abs(p[o + 1]) < tall * 0.5 + 0.5);
    }
    if (!seen && !s.thrown) { s.mode = 2; s.held = 0; }
  }

  /* ---- the way back: two hands keep the near edge and send the far one over the table ---- */
  const across = Math.abs(dx) * tall >= Math.abs(dy) * wide * 0.8;
  const side = across ? Math.sign(dx || 1) : Math.sign(dy || 1);        // where it comes from
  const long = across ? wide : tall, broad = across ? tall : wide;
  const A = across ? rx : ry, B = across ? ry : rx, ia = across ? 0 : 1, ib = across ? 1 : 0;
  function toss(s: YankState) {
    flat(s);
    s.thrown = 1; s.mode = 1;
    const c = plan.cue(plan.hold), d = plan.cue(plan.hold + 0.02);
    const speed = (side * (c.fly - d.fly) * long * 1.12) / 0.02, up = (d.high - c.high) / 0.02;
    for (let k = 0; k < n; k++) {
      // u runs from the hands (0) to the free edge (1). It arrives bunched up in a few broad folds and opens in flight.
      const o = k * 3, u = 0.5 - (A[k] / long) * side, b = B[k];
      const wave = (Math.sin(b * 12.5 + u * 1.6 + plan.seed) * 0.03 + Math.sin(b * 7.1 - u * 2.3 + plan.seed * 2.7) * 0.03) * (1 - 0.6 * u);
      s.p[o + ia] = A[k] + side * ((1 - c.fly) * long * 1.12 + u * long * 0.03); s.p[o + ib] = B[k] * (0.86 - 0.04 * u);
      s.p[o + 2] = c.high + wave + Math.sin(u * 5.5) * 0.07;
      s.v[o + ia] = speed * (1 + 0.12 * u); s.v[o + ib] = B[k] * 0.35; s.v[o + 2] = up + Math.cos(u * 5.5) * 0.4;
    }
    for (let k = 0; k < n * 3; k++) q[k] = s.p[k];
    lip(0, 1);
    for (let k = 0; k < n * 3; k++) s.p[k] = q[k];
  }
  /* The free edge comes in turned up and over, lining outside. It rolls open on the way: the middle first, the corners last. */
  const na = across ? nx : ny, nb = across ? ny : nx, la = across ? lx : ly;
  const lead = Math.min(0.48, long * 0.4), rows = Math.max(3, Math.round(lead / la)), root = na - 1 - rows;
  const place = (m: number, c: number) => { const a = side > 0 ? na - 1 - m : m; return (across ? c * nx + a : a * nx + c) * 3; };
  const slopeA = new Float32Array(nb), slopeZ = new Float32Array(nb);
  function lip(age: number, firm = 0.55) {
    if (age > 0.75) return;
    for (let c = 0; c < nb; c++) { const o = place(root, c), h = place(root - 3, c); slopeA[c] = q[o + ia] - q[h + ia]; slopeZ[c] = q[o + 2] - q[h + 2]; }
    for (let pass = 0; pass < 4; pass++) for (const s of [slopeA, slopeZ]) {
      let before = s[0];
      for (let c = 1; c < nb - 1; c++) { const now = s[c]; s[c] = now * 0.5 + (before + s[c + 1]) * 0.25; before = now; }
    }
    for (let c = 0; c < nb; c++) {
      const b = (c / (nb - 1)) * 2 - 1, late = 0.1 * b * b + 0.05 * Math.sin(b * 2.2 + plan.seed);
      const turn = 3.7 * (1 - smooth(0.07, 0.46, age - late));
      // Once open it is kept from curling under until it lies down.
      const hold = firm * Math.max(smooth(0.0, 0.9, turn), 0.4 * (1 - smooth(0.55, 0.75, age)));
      const rise = clamp(slopeZ[c] / Math.max(1e-6, -slopeA[c] * side), -0.7, 0.7), l = Math.hypot(1, rise), ta = -side / l, tz = rise / l, back = side;
      const o = place(root, c);
      let x = q[o + ia], z = q[o + 2];
      for (let m = 1; m <= rows; m++) {
        const e = (m - 0.5) / rows, a = turn * e * e * (3 - 2 * e) * back, co = Math.cos(a) * la, si = Math.sin(a) * la;
        x += ta * co + tz * si; z += tz * co - ta * si;
        const i = place(root + m, c), k = hold * Math.min(1, m / rows * 3);
        q[i + ia] += (x - q[i + ia]) * k; q[i + 2] += (Math.max(0, z) - q[i + 2]) * k;
      }
    }
  }
  function hands(c: YankCue) {
    if (c.fly > 0.995) return;
    for (let k = 0; k < n; k++) {
      if (A[k] * side < long / 2 - 1e-4) continue;
      const u = Math.abs(B[k]) / broad * 2;
      if (u < 0.5 || u > 0.72) continue;
      const o = k * 3;
      w[k] = 0;
      q[o + ia] = A[k] + side * (1 - c.fly) * long * 1.12; q[o + ib] = B[k] * (0.8 + 0.2 * c.fly); q[o + 2] = Math.max(0, c.high);
    }
  }

  return { nx, ny, n, init, clone, advance, under, rx, ry };
}
