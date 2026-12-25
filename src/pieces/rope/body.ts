import { clamp, stream } from '../../core';
import { ropeTaut, type RopeTurn, type RopeWay } from './script';

/** What the simulation has to know about the stage: one rope per line of text, and the pegs in the floor. */
export interface RopePlan {
  /** Radius of the rope, of a peg, height of a peg. */
  r: number; rp: number; tall: number;
  /** Half of the floor that can be seen. */
  hx: number; hy: number;
  lines: RopeTurn[][];
  /** Pegs that carry nothing. */
  dots: { x: number; y: number }[];
  /** Bits of grit on the floor. */
  grit: number;
  /** How much more rope lies in the picture before the pull than after it. */
  slack: number;
  /** Pegs stand too close for a rope to find its way alone: help it home once it is tight. */
  dense: boolean;
  /** What a pull of 1 is: an acceleration times a length, for a stage of usual size. */
  force: number;
  seed: number;
  /** Distance between two points of the rope, in its own radius. */
  step: number;
}
export interface RopeState {
  /** Place, velocity (x, y, z), turn about its own axis and the speed of it. */
  p: Float64Array; v: Float64Array; a: Float64Array; w: Float64Array;
  /** Where a node was when a throw took it off the floor. */
  o: Float64Array;
  /** Grit: place, speed. */
  g: Float64Array; gv: Float64Array;
  /** Hand: node it holds (-1 = none), where on the rope it took hold (x, y), since when it holds, when it let go, whether it tore the rope off a peg, node it let go, how fast the ends ran, how long it has lain still, the pull it lies still under, where the node was when it was taken, how long all has been tight, since when it is being helped home, how far it has crept, the greatest speed, whether grit is in the air, whether it is home. */
  h: Float64Array;
}
export interface RopeHand { x: number; y: number; down: boolean }
export interface RopeCue {
  /** Pull at the left and at the right end; at 1 the rope is as tight as it gets. */
  left: number; right: number;
  /** Seconds since the left end was thrown; below nought it has not been. */
  thrown: number;
  /** How far the taut rope has crept round its pegs, 0 to 1: slowly while it creaks, all at once when it slips. */
  creep: number;
  hand: RopeHand;
}
export interface RopeStrand { from: number; to: number; way: RopeWay; y0: number; y1: number; start: number }

export const ROPE_DT = 1 / 180;
const G = 34;
/** Share of the slack that is taken out to the left, and how long the wave of a throw needs to run through and to fly. */
const LEFT = 0.8, RUN = 0.75, FLY = 0.46, SLIDE = 0.16, HOP = 0.12;
/** How far the taut rope creeps in all, in units. */
const CREEP = 0.24;
export const ROPE_THROW = RUN + FLY + SLIDE + HOP;

export function ropeBody(plan: RopePlan) {
  const { r, rp, tall, hx, hy } = plan, R = r + rp, ds = r * plan.step, tail = 1.2, far = hx + tail;
  const strands: RopeStrand[] = [];
  let n = 0;
  for (const turns of plan.lines) {
    const way = ropeTaut(turns, r * 0.25), len = way.s.length;
    /* arc length where the line comes into the picture, and where it leaves */
    let i0 = 0, i1 = len - 1;
    while (i0 < len && way.x[i0] < -far) i0++;
    while (i1 > 0 && way.x[i1] > far) i1--;
    const seen = way.s[i1] - way.s[i0], extra = seen * (plan.slack - 1), count = Math.ceil((seen + extra) / ds) + 1;
    strands.push({ from: n, to: n + count, way, y0: way.y[0], y1: way.y[len - 1], start: way.s[i0] - extra * LEFT });
    n += count;
  }
  /* a long rope is heavy: pull harder, and it moves no slower */
  const thin_ = (0.102 * 0.136) / (ds * R), force = Math.min(4200, plan.force * clamp((n * ds) / plan.lines.length / 46, 0.35, 2.6) * Math.max(1, (plan.slack - 1) / 0.5)) * Math.min(1, thin_ ** -0.15);
  /* and the harder the pull on a thin one, the finer the steps, or it would go through a peg */
  const SUB = Math.max(2, Math.ceil(2 * Math.sqrt((force * thin_) / 940) - 0.02));
  const pegs: { x: number; y: number }[] = [...plan.lines.flatMap((l) => l.filter((t) => t.way)), ...plan.dots];
  /** The rope pulled straight: where every node belongs. */
  const home = new Float64Array(n * 3);
  const along = (way: RopeWay, s: number, out: Float64Array, o: number) => {
    const S = way.s, m = S.length;
    if (s <= 0) { out[o] = way.x[0] + s; out[o + 1] = way.y[0]; return; }
    if (s >= S[m - 1]) { out[o] = way.x[m - 1] + s - S[m - 1]; out[o + 1] = way.y[m - 1]; return; }
    let lo = 0, hi = m - 1;
    while (hi - lo > 1) { const k = (lo + hi) >> 1; if (S[k] <= s) lo = k; else hi = k; }
    const k = (s - S[lo]) / (S[hi] - S[lo]);
    out[o] = way.x[lo] + (way.x[hi] - way.x[lo]) * k; out[o + 1] = way.y[lo] + (way.y[hi] - way.y[lo]) * k;
  };
  for (const s of strands) for (let i = s.from; i < s.to; i++) { along(s.way, s.start + (i - s.from) * ds, home, i * 3); home[i * 3 + 2] = r; }

  /* what the rope remembers from lying on a coil: how it likes to bend */
  const curl = new Float64Array(n), next = stream(plan.seed * 131 + 7);
  for (const s of strands) {
    let value = 0, aim = 0, left = 0, sign = next() > 0.5 ? 1 : -1;
    for (let i = s.from; i < s.to; i++) {
      if (left-- <= 0) { sign = next() > 0.25 ? -sign : sign; aim = sign * (0.9 + next() * 1.5); left = (0.5 + next() * 1.3) / ds; }
      value += (aim - value) * 0.12;
      curl[i] = value;
    }
  }

  /* ---- pegs by cell ---- */
  const cell = 0.5, gx = Math.ceil((2 * far + 8) / cell), gy = Math.ceil((2 * hy + 8) / cell), shelf: number[][] = Array.from({ length: gx * gy }, () => []);
  const cx = (x: number) => clamp(Math.floor((x + far + 4) / cell), 0, gx - 1), cy = (y: number) => clamp(Math.floor((y + hy + 4) / cell), 0, gy - 1);
  pegs.forEach((q, k) => { for (let j = cy(q.y - R * 1.3); j <= cy(q.y + R * 1.3); j++) for (let i = cx(q.x - R * 1.3); i <= cx(q.x + R * 1.3); i++) shelf[j * gx + i].push(k); });

  /* ---- strands that touch each other ---- */
  const fine = 2 * r * 1.35, bx = Math.ceil((2 * far + 2) / fine), by = Math.ceil((2 * hy + 2) / fine);
  const head = new Int32Array(bx * by), link = new Int32Array(n);
  let pairs = new Int32Array(4096), pairCount = 0;
  function meet(p: Float64Array) {
    head.fill(-1);
    pairCount = 0;
    const lim = fine * fine;
    for (let j = 0; j < n; j++) {
      const x = p[j * 3], y = p[j * 3 + 1], c = Math.floor((x + far + 1) / fine), d = Math.floor((y + hy + 1) / fine);
      if (c < 1 || d < 1 || c >= bx - 1 || d >= by - 1) { link[j] = -1; continue; }
      for (let e = d - 1; e <= d + 1; e++) for (let f = c - 1; f <= c + 1; f++) for (let i = head[e * bx + f]; i >= 0; i = link[i]) {
        if (j - i < 5) continue;
        const dx = p[i * 3] - x, dy = p[i * 3 + 1] - y;
        if (dx * dx + dy * dy < lim) {
          if (pairCount * 2 + 2 > pairs.length) { const more = new Int32Array(pairs.length * 2); more.set(pairs); pairs = more; }
          pairs[pairCount * 2] = i; pairs[pairCount * 2 + 1] = j; pairCount++;
        }
      }
      const at = d * bx + c;
      link[j] = head[at]; head[at] = j;
    }
  }

  const nx = new Float64Array(n), ny = new Float64Array(n), nz = new Float64Array(n), low = new Float64Array(n), long = new Float64Array(n), rhs = new Float64Array(n), q = new Float64Array(n * 3);
  /** 1 = moves as it must; 0 = held at an end, or thrown: its way through the air was settled when it left the floor. */
  const free = new Uint8Array(n).fill(1);
  /** 0 = lifted by the hand, clear of the pegs. */
  let air = false;
  const steer = (p: Float64Array, h: number) => {
    for (let i = 0; i < n; i++) if (flight[i] > 0) { const f = 1 - Math.pow(1 - Math.min(flight[i], 0.999), h * 60); for (let k = i * 3; k < i * 3 + 3; k++) p[k] += (aim[k] - p[k]) * f; }
  };
  const held_ = new Uint8Array(n).fill(1);
  /** For a thrown node: how firmly it already follows the way that ends in its place, and where on that way it should be. */
  const flight = new Float64Array(n), aim = new Float64Array(n * 3), ease_ = new Float64Array(n);
  /** Outward direction at a peg for a node that is pressed against it, else nought. */
  const cu = new Float64Array(n), cv = new Float64Array(n);
  function lean(p: Float64Array) {
    const reach = R * R * 1.02;
    for (let i = 1; i < n - 1; i++) {
      cu[i] = cv[i] = 0;
      if (!free[i] || !held_[i] || flight[i] > 0) continue;
      const k = i * 3, at = shelf[cy(p[k + 1]) * gx + cx(p[k])];
      for (let m = 0; m < at.length; m++) {
        const g = pegs[at[m]], x = p[k] - g.x, y = p[k + 1] - g.y, d2 = x * x + y * y;
        if (d2 > reach) continue;
        if (x * (p[k + 3] + p[k - 3] - 2 * p[k]) + y * (p[k + 4] + p[k - 2] - 2 * p[k + 1]) < 0) { const l = Math.sqrt(d2) || 1; cu[i] = x / l; cv[i] = y / l; }
      }
    }
  }
  /**
   * All lengths at once: the links of a chain form a system with three diagonals, so a pull at the end is felt
   * everywhere. A node pressed against a peg can only slide round it, which takes nothing but its own direction out.
   */
  function hold(p: Float64Array, len: number, push: number) {
    lean(p);
    for (const s of strands) {
      const a = s.from, b = s.to - 1;
      for (let i = a; i < b; i++) {
        const k = i * 3, x = p[k + 3] - p[k], y = p[k + 4] - p[k + 1], z = p[k + 5] - p[k + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-9;
        nx[i] = x / l; ny[i] = y / l; nz[i] = z / l; long[i] = l;
      }
      let c = 0;
      for (let i = a; i < b; i++) {
        const m = free[i], m1 = free[i + 1], X = nx[i], Y = ny[i], Z = nz[i], l = long[i];
        const in0 = X * cu[i] + Y * cv[i], in1 = X * cu[i + 1] + Y * cv[i + 1];
        const cross = i > a ? -m * (X * nx[i - 1] + Y * ny[i - 1] + Z * nz[i - 1] - in0 * (nx[i - 1] * cu[i] + ny[i - 1] * cv[i])) : 0;
        const loose = flight[i] > 0 || flight[i + 1] > 0, d = m * (1 - in0 * in0) + m1 * (1 - in1 * in1) + (loose ? 1.2 : 0.02) - cross * c;
        rhs[i] = ((m + m1 && !(loose && l < len) ? (l < len ? push : 1) * (l - len) : 0) - (i > a ? cross * rhs[i - 1] : 0)) / d;
        c = i < b - 1 ? (-m1 * (X * nx[i + 1] + Y * ny[i + 1] + Z * nz[i + 1] - in1 * (nx[i + 1] * cu[i + 1] + ny[i + 1] * cv[i + 1]))) / d : 0;
        low[i] = c;
      }
      for (let i = b - 2; i >= a; i--) rhs[i] -= low[i] * rhs[i + 1];
      for (let i = a; i < b; i++) {
        const l = rhs[i], u = free[i] * l, w = free[i + 1] * l, k = i * 3, X = nx[i], Y = ny[i];
        const in0 = X * cu[i] + Y * cv[i], in1 = X * cu[i + 1] + Y * cv[i + 1];
        p[k] += u * (X - in0 * cu[i]); p[k + 1] += u * (Y - in0 * cv[i]); p[k + 2] += u * nz[i];
        p[k + 3] -= w * (X - in1 * cu[i + 1]); p[k + 4] -= w * (Y - in1 * cv[i + 1]); p[k + 5] -= w * nz[i];
      }
    }
  }
  function touch(p: Float64Array, pass: boolean) {
    for (let m = 0; m < pairCount; m++) {
      const i = pairs[m * 2] * 3, j = pairs[m * 2 + 1] * 3, x = p[j] - p[i], y = p[j + 1] - p[i + 1], d2 = x * x + y * y, need = 2 * r;
      if (d2 >= need * need || flight[pairs[m * 2]] > 0 || flight[pairs[m * 2 + 1]] > 0) continue;
      const z = p[j + 2] - p[i + 2], l = Math.sqrt(d2 + z * z);
      if (z > 0.35 * r && !pass) {
        if (l >= need) continue;
        const k = (0.5 * (need - l)) / l, a = free[pairs[m * 2]], b = free[pairs[m * 2 + 1]];
        if (b) { p[j] += x * k; p[j + 1] += y * k; p[j + 2] += z * k; }
        if (a) { p[i] -= x * k; p[i + 1] -= y * k; p[i + 2] -= z * k; }
      } else {
        /* what was laid later lies on top: that is why a rope pulled off the floor never ties a knot */
        const lack = Math.sqrt(need * need - d2) - z, k = lack * 0.25, a = free[pairs[m * 2]], b = free[pairs[m * 2 + 1]];
        if (lack > 0) { p[j + 2] += k * b; p[i + 2] -= k * a; }
        if (!pass && l < need && d2 > 1e-8) { const e = (0.15 * (need - l)) / Math.sqrt(d2); p[j] += x * e * b; p[j + 1] += y * e * b; p[i] -= x * e * a; p[i + 1] -= y * e * a; }
      }
    }
  }
  function stand(p: Float64Array) {
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      if (p[k + 2] < r) p[k + 2] = r;
      if (!free[i] || !held_[i] || flight[i] > 0) continue;
      const at = shelf[cy(p[k + 1]) * gx + cx(p[k])];
      for (let m = 0; m < at.length; m++) {
        const g = pegs[at[m]];
        let x = p[k] - g.x, y = p[k + 1] - g.y;
        const d2 = x * x + y * y;
        if (d2 >= R * R) continue;
        /* pressed hard: what goes inward is taken away, what goes round the peg stays, so it can slide but never pass through */
        const ox = q[k] - g.x, oy = q[k + 1] - g.y, ol = Math.sqrt(ox * ox + oy * oy) || 1e-9, in_ = ((x - ox) * ox + (y - oy) * oy) / ol;
        if (d2 < 0.8 * R * R && in_ < 0) { x -= (in_ * ox) / ol; y -= (in_ * oy) / ol; }
        const f = R / Math.sqrt(x * x + y * y || 1e-9);
        p[k] = g.x + x * f; p[k + 1] = g.y + y * f;
      }
    }
  }

  const work = { draw: 1, push: 1, slip: 5, inner: 0.12, stiff: 0.12, curl: 0, drag: 0.8, rub: 0.3, len: ds, pass: false, fixed: false, walls: false };
  function substep(s: RopeState, h: number, cue: RopeCue) {
    const { p, v } = s, keep = Math.exp(-work.drag * h), most = (0.85 * R) / h;
    q.set(p);
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      if (!free[i]) continue;
      v[k + 2] -= G * h;
      if (p[k + 2] < r * 1.3) { const sp = Math.sqrt(v[k] * v[k] + v[k + 1] * v[k + 1]), f = sp > 1e-9 ? Math.max(0, 1 - (work.rub * G * h) / sp) : 0; v[k] *= f; v[k + 1] *= f; }
      v[k] *= keep; v[k + 1] *= keep;
      p[k] += v[k] * h; p[k + 1] += v[k + 1] * h; p[k + 2] += v[k + 2] * h;
    }
    for (const st of strands) {
      const a = st.from * 3, b = (st.to - 1) * 3;
      if (!work.fixed) {
        p[a] -= ((cue.left * force * work.draw) / ds) * h * h; p[b] += ((cue.right * force * work.draw) / ds) * h * h;
        /* whoever pulls does not let the line run back through their hands */
        const slip = work.slip * h;
        p[a] = Math.min(p[a], q[a] + slip, -hx - 0.4); p[b] = Math.max(p[b], q[b] - slip, hx + 0.4);
        p[a + 1] = st.y0; p[b + 1] = st.y1; p[a + 2] = p[b + 2] = r;
      }
      /* bending: every node wants to sit where its neighbours' curve would have it */
      const bend = air ? 0.8 : work.stiff;
      for (let i = st.from + 1; i < st.to - 1; i++) {
        const k = i * 3, tx = p[k + 3] - p[k - 3], ty = p[k + 4] - p[k - 2], c = curl[i] * work.curl * ds * 0.25;
        const ex = (p[k - 3] + p[k + 3]) * 0.5 + ty * c - p[k], ey = (p[k - 2] + p[k + 4]) * 0.5 - tx * c - p[k + 1], ez = (p[k - 1] + p[k + 5]) * 0.5 - p[k + 2];
        const f = bend * 0.5;
        if (!free[i]) continue;
        p[k] += ex * f; p[k + 1] += ey * f; p[k + 2] += ez * f;
        const a = f * 0.5 * free[i - 1], b = f * 0.5 * free[i + 1];
        p[k - 3] -= ex * a; p[k - 2] -= ey * a; p[k - 1] -= ez * a;
        p[k + 3] -= ex * b; p[k + 4] -= ey * b; p[k + 5] -= ez * b;
      }
    }
    if (work.walls) for (let i = 0; i < n; i++) { const k = i * 3 + 1, y = clamp(p[k], -0.72 * hy, 0.78 * hy); p[k] += (y - p[k]) * 0.1; }
    for (let m = 0; m < 2; m++) { hold(p, work.len, work.push); touch(p, work.pass); stand(p); }
    if (!work.fixed) for (const st of strands) { const a = st.from * 3, b = (st.to - 1) * 3; p[a] = Math.min(p[a], q[a] + work.slip * h); p[b] = Math.max(p[b], q[b] - work.slip * h); }
    if (air) steer(p, h);
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      if (!free[i]) continue;
      let x = p[k] - q[k], y = p[k + 1] - q[k + 1];
      /* never so fast that it could jump over a peg */
      const l = Math.sqrt(x * x + y * y);
      if (l > most * h && !(flight[i] > 0)) { x *= (most * h) / l; y *= (most * h) / l; p[k] = q[k] + x; p[k + 1] = q[k + 1] + y; }
      v[k] = x / h; v[k + 1] = y / h; v[k + 2] = (p[k + 2] - q[k + 2]) / h;
      /* being pushed up by the strand below is no throw */
      if (v[k + 2] > 2.5 && !(flight[i] > 0)) v[k + 2] = 2.5;
    }
    /* strands rub against each other: a short wave dies at once, a long one hardly */
    for (const st of strands) for (let c = 0; c < 3; c++) {
      let was = v[st.from * 3 + c];
      for (let i = st.from + 1, k = i * 3 + c; i < st.to - 1; i++, k += 3) { const own = v[k]; if (free[i]) v[k] = own + work.inner * (was + v[k + 3] - 2 * own); was = own; }
    }
  }

  /** How it lies before anything happens: the same line round the same pegs, with too much rope in it. */
  const clone = (s: RopeState): RopeState => ({ p: s.p.slice(), v: s.v.slice(), a: s.a.slice(), w: s.w.slice(), o: s.o.slice(), g: s.g.slice(), gv: s.gv.slice(), h: s.h.slice() });
  /* grit lies anywhere, thicker near the lines the rope will take */
  const M = plan.grit, grit = new Float64Array(M * 3), fate = new Float64Array(M);
  for (let i = 0; i < M; i++) {
    fate[i] = next();
    if (next() < 0.22) { grit[i * 3] = (next() - 0.5) * 2.1 * hx; grit[i * 3 + 1] = (next() - 0.5) * 2.1 * hy; }
    else { const k = Math.floor(next() * n) * 3, a = next() * 6.283, d = r * 1.2 + 0.4 * next() * next(); grit[i * 3] = home[k] + Math.cos(a) * d; grit[i * 3 + 1] = home[k + 1] + Math.sin(a) * d; }
  }
  let rest: RopeState | null = null;
  function lie(): RopeState {
    const s: RopeState = { p: new Float64Array(n * 3), v: new Float64Array(n * 3), a: new Float64Array(n), w: new Float64Array(n), o: new Float64Array(n * 3), g: grit.slice(), gv: new Float64Array(grit.length), h: new Float64Array([-1, 0, 0, 0, -9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9, 0, 0]) };
    for (const st of strands) {
      const c = st.to - st.from - 1, squeeze = 1 / plan.slack, s0 = st.start + c * ds * (1 - squeeze) * LEFT;
      for (let i = 0; i <= c; i++) { along(st.way, s0 + i * ds * squeeze, s.p, (st.from + i) * 3); s.p[(st.from + i) * 3 + 2] = r; }
    }
    Object.assign(work, { fixed: true, pass: true, walls: true, drag: 5, rub: 0.02, curl: 1, stiff: 0.5 });
    for (const st of strands) free[st.from] = free[st.to - 1] = 0;
    const steps = 420;
    for (let k = 0; k < steps; k++) {
      work.len = ds * Math.min(1, 1 / plan.slack + (1 - 1 / plan.slack) * (k / (steps * 0.7)));
      if (k % 2 === 0) meet(s.p);
      substep(s, 1 / 200, { left: 0, right: 0, thrown: -1, creep: 0, hand: { x: 0, y: 0, down: false } });
    }
    s.v.fill(0);
    rest = clone(s);
    return s;
  }
  /** One step. */
  function advance(s: RopeState, t: number, cue: RopeCue) {
    const { p, v, h } = s, held = cue.hand, both = cue.left + cue.right;
    /* nothing moves and nobody asks for anything: leave it lying */
    if (held.down || cue.thrown >= 0 || h[5] || h[0] >= 0 || both !== h[9] || cue.creep !== h[14] || h[16]) h[8] = 0;
    h[9] = both;
    if (h[8] > 20) return;
    /* a rope under tension hangs between its pegs and hardly touches the floor */
    const tight = clamp((Math.min(cue.left, cue.right) - 0.45) / 0.3);
    work.fixed = work.walls = false;
    /* pulled hard, strands that cross slide over one another and never jam */
    work.pass = tight > 0.9; work.draw = 1; work.slip = 5 - 4.4 * tight; work.inner = 0.12 + 0.08 * tight;
    work.drag = 0.8 + 0.4 * tight; work.rub = 0.32 * (1 - tight); work.curl = 1 - clamp(both / 0.4); work.stiff = 0.2 - 0.12 * tight; work.len = ds; work.push = 1 - 0.96 * tight;
    air = false;
    flight.fill(0);
    meet(p);
    free.fill(1);
    held_.fill(1);
    /* ---- the hand ---- */
    if (held.down && cue.thrown < 0) {
      if (h[0] < 0) {
        let best = 1e9;
        for (let i = 0; i < n; i++) { const d = (p[i * 3] - held.x) ** 2 + (p[i * 3 + 1] - held.y) ** 2 - i * 1e-9; if (d < best) { best = d; h[0] = i; } }
        h[10] = p[h[0] * 3]; h[11] = p[h[0] * 3 + 1]; h[1] = h[10] - held.x; h[2] = h[11] - held.y; h[3] = t;
      }
      grip(s, held.x + h[1], held.y + h[2], tight);
    } else if (h[0] >= 0) { h[4] = t; h[6] = h[0]; h[0] = -1; }
    /* a hand can pull a loop over the end or round the wrong side; once all is tight, see whether the word still stands */
    if (h[0] < 0 && h[4] > 0 && !h[5] && tight === 1 && cue.thrown < 0 && t - h[4] > 0.7 && h[7] < 1.2) { if (astray(p)) { h[5] = 1; h[6] = 0; h[4] = t - 0.3; } else h[4] = -9; }
    const back = h[5] && h[0] < 0 ? t - h[4] - 0.38 : -1;
    if (tight === 1 && h[0] < 0 && cue.thrown < 0 && back < 0) {
      h[12] += ROPE_DT;
      if (plan.dense) { if (!h[13] && h[12] > 0.12) h[13] = h[12]; }
      /* now and then, once it hardly moves: is it home, or has a loop caught on a peg? */
      else if (!h[13] && !h[17] && h[12] > 0.3 && (h[15] < 1.5 || h[12] > 1.9) && Math.round(h[12] / ROPE_DT) % 9 === 0) { if (!astray(p)) h[17] = 1; else if (h[12] > 0.6) h[13] = h[12]; }
    } else h[12] = h[13] = h[17] = 0;
    if (cue.thrown >= 0) { work.fixed = true; work.curl = 1; work.stiff = 0.3; work.rub = 0.5; fly(s, cue.thrown, rest!.p, -1); }
    /* torn off its pegs, the rope is flicked back over them */
    else if (back >= 0) { work.fixed = true; work.stiff = 0.3; work.rub = 0.5; if (fly(s, back, home, h[6])) h[5] = 0; }
    if (h[13]) {
      const near = clamp((h[12] - h[13]) / 0.5), f = 0.3 * near * near;
      work.draw = 1 - near;
      if (near > 0.15) held_.fill(0);
      for (let k = 0; k < n * 3; k++) if (k % 3 < 2) p[k] += (home[k] - p[k]) * f;
    }
    /* taut and at rest it sticks to its pegs; the pull creeps on, it creaks and trembles, then it slips a little and rings */
    const rate = (cue.creep - h[14]) / ROPE_DT;
    let slipped = 0;
    if (tight === 1 && h[0] < 0 && cue.thrown < 0 && back < 0 && h[17] && h[15] < 6) {
      const go = -rate * CREEP, quick = rate > 1.5, beat = quick ? 0 : Math.min(1, rate * 6) * Math.sin(t * 74) * 0.16;
      if (quick) slipped = 0.3;
      work.slip += Math.abs(go) * 1.2;
      for (const st of strands) for (let i = st.from + 1; i < st.to - 1; i++) {
        const k = i * 3, x = p[k + 3] - p[k - 3], y = p[k + 4] - p[k - 2], l = Math.sqrt(x * x + y * y) || 1, tx = x / l, ty = y / l;
        const f = (go - (v[k] * tx + v[k + 1] * ty)) * (quick ? 0.5 : 0.2), a = (i - st.from) * ds, side = (Math.sin(a * 2.3 + 1) + Math.sin(a * 3.7)) * (beat + (quick ? 0.2 : 0));
        v[k] += tx * f - ty * side; v[k + 1] += ty * f + tx * side;
      }
    }
    h[14] = cue.creep;
    for (let k = 0; k < SUB; k++) substep(s, ROPE_DT / SUB, cue);
    if (h[13] && h[12] > h[13] + 0.4) for (let k = 0; k < n * 3; k++) v[k] *= 0.3;
    /* ---- it rolls where it is dragged sideways, and passes the turn on along itself ---- */
    const { a, w } = s;
    for (const st of strands) for (let i = st.from + 1; i < st.to - 1; i++) {
      const k = i * 3, tx = p[k + 3] - p[k - 3], ty = p[k + 4] - p[k - 2], l = Math.sqrt(tx * tx + ty * ty) || 1;
      const side = (v[k + 1] * tx - v[k] * ty) / l, flying = cue.thrown >= 0 && (!free[i] || flight[i] > 0);
      w[i] += ((side / r) * 0.45 - w[i]) * 0.2;
      a[i] += (w[i] * (flying ? 0.5 : 1) + (flying ? -a[i] * (free[i] ? 10 : 45) : 0)) * ROPE_DT;
      if (cue.thrown >= 0 && !free[i]) w[i] *= 0.8;
      a[i] += (a[i - 1] + a[i + 1] - 2 * a[i]) * 0.2;
    }
    /* ---- a jerk goes through the pegs into the floor ---- */
    let now = 0;
    for (const st of strands) now = Math.max(now, Math.abs(v[st.from * 3]), Math.abs(v[st.to * 3 - 3]));
    let jolt = 0;
    if (now > h[7]) h[7] = now;
    else if (now < h[7] * 0.4 && h[7] > 2.5) { jolt = clamp((h[7] - now) / 9); h[7] = now; }
    else h[7] += (now - h[7]) * 0.05;
    let most = 0;
    for (let k = 0; k < n * 3; k++) { const q2 = v[k] < 0 ? -v[k] : v[k]; if (q2 > most) most = q2; }
    h[8] = most < 0.12 ? h[8] + 1 : 0;
    h[15] = most;
    h[16] = hop(s, cue.thrown < 0 && back < 0 && both > 0.2 ? Math.max(jolt, slipped) : 0, cue.thrown, Math.round(t / ROPE_DT) & 3);
  }
  function astray(p: Float64Array): boolean {
    for (const st of strands) for (let i = st.from; i < st.to; i += 2) {
      const x = p[i * 3], y = p[i * 3 + 1], w = st.way;
      if (Math.abs(x) > hx) continue;
      let near = 1e9;
      for (let k = 0; k < w.x.length; k += 2) { const d = (w.x[k] - x) ** 2 + (w.y[k] - y) ** 2; if (d < near) near = d; }
      if (near > (2.1 * r) ** 2) return true;
    }
    return false;
  }
  /** Lead the rope. Pulled far against its pegs it is lifted, and slips over those beside the hand. */
  function grip(s: RopeState, x: number, y: number, tight: number) {
    const { p, v, h } = s, i = h[0], k = i * 3, dx = x - p[k], dy = y - p[k + 1], l = Math.sqrt(dx * dx + dy * dy), step = Math.min(1, (22 * ROPE_DT) / (l || 1));
    const tug = tight * clamp((Math.sqrt((x - h[10]) ** 2 + (y - h[11]) ** 2) - 0.62) / 0.3), z = r + tug * (tall + r * 2);
    v[k] = (dx * step) / ROPE_DT; v[k + 1] = (dy * step) / ROPE_DT; v[k + 2] = (z - p[k + 2]) * 0.2 / ROPE_DT;
    p[k] += dx * step; p[k + 1] += dy * step; p[k + 2] += (z - p[k + 2]) * 0.2;
    free[i] = 0;
    work.slip = 16;
    /* what the hand has lifted takes its neighbours along, and none of that minds the pegs */
    if (tug > 0.5) { h[5] = 1; for (let j = Math.max(1, i - 24); j <= Math.min(n - 2, i + 24); j++) { const f = Math.exp(-((j - i) ** 2) / 130); held_[j] = 0; p[j * 3 + 2] = Math.max(p[j * 3 + 2], p[k + 2] * f); } }
  }
  const nearHome = (() => {
    const out = new Float64Array(M).fill(9);
    for (let i = 0; i < M; i++) { let b = 1e9; for (let k = 0; k < n; k++) b = Math.min(b, (home[k * 3] - grit[i * 3]) ** 2 + (home[k * 3 + 1] - grit[i * 3 + 1]) ** 2); out[i] = Math.sqrt(b); }
    return out;
  })();
  /** Every third grain is so fine that it hangs in the air. */
  const dust = (i: number) => i % 3 === 0;
  function hop(s: RopeState, jolt: number, thrown: number, turn: number): number {
    const { g, gv, p, v } = s, h = ROPE_DT;
    let up_ = 0;
    for (let i = 0; i < M; i++) {
      const k = i * 3;
      if (jolt > 0.02) {
        const f = jolt * Math.exp(-nearHome[i] / 0.45) * (0.35 + 1.1 * fate[i]);
        if (f > 0.05) { gv[k + 2] = Math.max(gv[k + 2], f * (dust(i) ? 3 + 7 * fate[(i + 4) % M] : 5.2)); gv[k] += (fate[(i + 1) % M] - 0.5) * f * 1.5; gv[k + 1] += (fate[(i + 2) % M] - 0.5) * f * 1.5; }
      }
      if (g[k + 2] <= 0 && gv[k + 2] <= 0) {
        /* swept along by whatever comes past low enough */
        const c = Math.floor((g[k] + far + 1) / fine), d = Math.floor((g[k + 1] + hy + 1) / fine);
        if ((i & 3) === turn && c > 0 && d > 0 && c < bx - 1 && d < by - 1) for (let e = d - 1; e <= d + 1; e++) for (let f = c - 1; f <= c + 1; f++) for (let j = head[e * bx + f]; j >= 0; j = link[j]) {
          const x = g[k] - p[j * 3], y = g[k + 1] - p[j * 3 + 1], q2 = x * x + y * y;
          if (q2 > r * r || p[j * 3 + 2] > r * 1.6) continue;
          const l = Math.sqrt(q2) || 1e-6, push = (r - l) / l, sp = Math.sqrt(v[j * 3] ** 2 + v[j * 3 + 1] ** 2);
          g[k] += x * push; g[k + 1] += y * push;
          if (thrown < 0 && sp > 1.5) { gv[k] = v[j * 3] * 0.5; gv[k + 1] = v[j * 3 + 1] * 0.5; gv[k + 2] = Math.min(2.6, sp * 0.3 * fate[i]); }
        }
        if (thrown >= 0) {
          /* the rope comes down: everything jumps once more, and this time back to where it lay */
          const due = RUN * clamp((grit[k] + hx) / (2 * hx)) + FLY + fate[i] * 0.05, left = thrown - due;
          if (left >= 0 && left < h) { const up = 1.6 + 2.4 * fate[(i + 3) % M], air = (2 * up) / G; gv[k + 2] = up; gv[k] = (grit[k] - g[k]) / air; gv[k + 1] = (grit[k + 1] - g[k + 1]) / air; }
          else if (left > 0.26) { for (let c2 = 0; c2 < 2; c2++) g[k + c2] += (grit[k + c2] - g[k + c2]) * 0.2; }
        }
        if (g[k + 2] <= 0 && gv[k + 2] <= 0) continue;
      }
      up_ = 1;
      if (dust(i)) {
        /* fine dust: the air stops it, then it sinks */
        const f = 7 * h, a = i * 2.4;
        gv[k] += (0.05 * Math.cos(a) - gv[k]) * f; gv[k + 1] += (0.05 * Math.sin(a) - gv[k + 1]) * f; gv[k + 2] += ((thrown < 0 ? -0.24 - 0.3 * fate[i] : -2) - gv[k + 2]) * f;
      } else gv[k + 2] -= G * h;
      g[k] += gv[k] * h; g[k + 1] += gv[k + 1] * h; g[k + 2] += gv[k + 2] * h;
      if (g[k + 2] <= 0 && gv[k + 2] < 0) { g[k + 2] = 0; const b = -gv[k + 2] * 0.34; gv[k + 2] = b > 0.35 && thrown < 0 ? b : 0; gv[k] *= gv[k + 2] ? 0.5 : 0; gv[k + 1] *= gv[k + 2] ? 0.5 : 0; }
    }
    return up_;
  }
  /** The wave of a throw: node after node leaves the floor, and comes down where it belongs. True when all have. */
  function fly(s: RopeState, t: number, goal: Float64Array, from: number): boolean {
    const { p, v, o } = s;
    let last = 0, lo = n, hi = 0;
    air = true;
    flight.fill(0);
    for (const st of strands) {
      if (from >= 0 && (from < st.from || from >= st.to)) continue;
      for (let i = st.from; i < st.to; i++) {
        const k = i * 3, on = from < 0 ? (RUN * (i - st.from)) / (st.to - st.from) : Math.min(0.5, Math.abs(i - from) * ds * 0.05), e = t - on;
        last = Math.max(last, on);
        if (e < 0) { if (i === st.to - 1 || i === st.from) free[i] = 0; continue; }
        if (e < ROPE_DT) for (let c = 0; c < 3; c++) o[k + c] = p[k + c];
        /* it flies most of the way, touches down, slides out and hops once more */
        const u = Math.min(1, e / FLY), d = Math.max(0, e - FLY), sl = Math.min(1, d / SLIDE), way = 0.86 * u + 0.14 * (1 - (1 - sl) ** 2);
        const again = d > 0 && d < HOP ? 0.5 * G * d * (HOP - d) : 0;
        for (let c = 0; c < 2; c++) aim[k + c] = o[k + c] + (goal[k + c] - o[k + c]) * way;
        aim[k + 2] = o[k + 2] + (goal[k + 2] - o[k + 2]) * u + 0.5 * G * e * Math.max(0, FLY - e) * (1 + (from < 0 ? 0.35 * Math.sin((Math.PI * on) / RUN) ** 2 : 0)) + again;
        if (u < 1 && i > st.from && i < st.to - 1) {
          /* on its way its neighbours still have a say, less and less */
          flight[i] = 0.12 + 0.88 * u * u * u;
          lo = Math.min(lo, i); hi = Math.max(hi, i);
          ease_[i] = 0.5 * Math.min(1, 5 * u * (1 - u));
          if (e < ROPE_DT) { v[k] = (goal[k] - o[k]) * 0.86 / FLY; v[k + 1] = (goal[k + 1] - o[k + 1]) * 0.86 / FLY; v[k + 2] = G * FLY * 0.5; }
          continue;
        }
        free[i] = 0;
        for (let c = 0; c < 3; c++) { v[k + c] = (aim[k + c] - p[k + c]) / ROPE_DT; p[k + c] = aim[k + c]; }
      }
    }
    /* two shapes halfway into each other have corners that no rope has */
    for (let m = 0; m < 14; m++) for (let i = lo + 1; i < hi; i++) if (flight[i] > 0 && flight[i - 1] > 0 && flight[i + 1] > 0) for (let k = i * 3; k < i * 3 + 3; k++) aim[k] += ((aim[k - 3] + aim[k + 3]) * 0.5 - aim[k]) * ease_[i];
    return t > last + FLY + SLIDE + HOP;
  }
  return { n, pegs, strands, home, lie, advance, clone, ds, R, grit, fate };
}
export type RopeBody = ReturnType<typeof ropeBody>;
