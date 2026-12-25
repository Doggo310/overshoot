import { clamp, hash, type InputTrack } from '../../core';
import { TILT_RED, type TiltPlate } from './plate';

/** One step of the simulation, seconds. */
export const TILT_DT = 1 / 240;
/** What a ball is doing: rolling about, dropping into its place, lying in it, or over the edge and gone. */
export const TILT_FREE = 0, TILT_IN = 1, TILT_LIES = 2, TILT_GONE = 3;
/** Numbers per ball: place, speed, how it is turned (a quaternion). */
export const TILT_STRIDE = 10;
const S = TILT_STRIDE;

/** What the timeline asks for at a moment. */
export interface TiltCue {
  /** Tilt of the plate along the way the balls run and across it, radians. */
  along: number;
  across: number;
  /** How far the last ball has come, 0..1. */
  last: number;
  /** Turns to 1 when the plate is struck from below. */
  knock: number;
  /** How fast time runs. */
  rate: number;
  /** How firmly everybody is led back to the pile, and how much film time is left for it. */
  gather: number;
  left: number;
  /** The wave has passed: places still empty may send for a ball. */
  close: boolean;
}
export interface TiltState {
  p: Float32Array;
  mode: Uint8Array;
  /** Which place a ball is making for or lies in, and since when. */
  own: Int16Array;
  since: Float32Array;
  /** On its way over the plate to a place it cannot reach from inside this pocket. */
  sent: Uint8Array;
  /** Which ball a place is promised to. */
  got: Int16Array;
  lying: number;
  /** The visitor's hand: how far it has tilted the plate, how fast, and how much it is in charge. */
  ax: number;
  ay: number;
  wx: number;
  wy: number;
  hand: number;
  gone: number;
  fx: number;
  fy: number;
  /** Everybody has been told where in the pile to go. */
  told: boolean;
  home: Int16Array;
  /** Tilt of the plate right now, for the camera. */
  tx: number;
  ty: number;
}
export interface TiltFeel {
  plate: TiltPlate;
  depth: number;
  bounce: number;
  weight: number;
  strike: number;
  seed: number;
  cue: (t: number) => TiltCue;
}

export function tiltWorld(o: TiltFeel) {
  const { plate } = o, { slots, count: C, total: N, pile, path, depth: field, gw, gh, gx, gy, fine, right, near, way } = plate;
  const [ux, uy] = way, off: [number, number] = ux ? [0, -1] : [-1, 0];
  const run = ux ? plate.wide : plate.tall, G = 13.4 * run * o.weight, D = o.depth, R = C - 1, hop = Math.sqrt(2.6 * G);
  const floor = 1 - D, back = (-run / 2) * (ux ? 1 : 1.16) - 7;
  const X1 = plate.wide * 0.5 + 24, Y1 = plate.tall * 0.5 + 24, reach = ux ? [run * 1.6, plate.tall * 1.2] : [plate.wide * 1.2, run * 1.6];
  const cell = 2.06, gridX = Math.ceil((2 * X1 + reach[0]) / cell) + 2, gridY = Math.ceil((2 * Y1 + reach[1]) / cell) + 2, ox = X1 + reach[0], oy = Y1;
  const first = new Int32Array(gridX * gridY), who = new Int32Array(N), where = new Int32Array(N);
  let pairs = new Int32Array(N * 24), hits = new Float32Array(N * 12);
  const was = new Float32Array(N * 3), live = new Int32Array(N), vary = Float32Array.from({ length: N }, (_, i) => hash(i, o.seed, 41));   // no two run alike
  /** Depth into the pocket and its slope, between grid points. */
  let s = 0, sx = 0, sy = 0;
  const feel = (x: number, y: number) => {
    const a = x * fine - gx - 0.5, b = gy - y * fine - 0.5, i = Math.floor(a), j = Math.floor(b);
    if (i < 0 || j < 0 || i >= gw - 1 || j >= gh - 1) { s = -9; sx = sy = 0; return; }
    const u = a - i, v = b - j, n = j * gw + i, p = field[n], q = field[n + 1], r = field[n + gw], t = field[n + gw + 1];
    s = (p * (1 - u) + q * u) * (1 - v) + (r * (1 - u) + t * u) * v;
    sx = ((q - p) * (1 - v) + (t - r) * v) * fine;
    sy = -((r - p) * (1 - u) + (t - q) * u) * fine;
  };
  const deep = (x: number, y: number) => {
    const a = Math.round(x * fine - gx - 0.5), b = Math.round(gy - y * fine - 0.5);
    return a < 0 || b < 0 || a >= gw || b >= gh ? -9 : field[b * gw + a];
  };
  /** Can a ball get from here to there without leaving the pocket? */
  const joined = (x: number, y: number, X: number, Y: number) => {
    const n = Math.ceil(Math.hypot(X - x, Y - y) / 1.2);
    for (let k = 1; k < n; k++) if (deep(x + ((X - x) * k) / n, y + ((Y - y) * k) / n) < 0.45) return false;
    return true;
  };

  /** Height of a ball that lies still here. */
  const rest = (x: number, y: number) => { feel(x, y); return s <= 0 ? 1 : Math.max(floor, s < 1 ? Math.sqrt(1 - s * s) : floor); };

  const init = (): TiltState => {
    const start = o.cue(0);
    const p = new Float32Array(N * S);
    for (let i = 0; i < N; i++) {
      p[i * S] = pile[i * 2]; p[i * S + 1] = pile[i * 2 + 1]; p[i * S + 2] = rest(pile[i * 2], pile[i * 2 + 1]);
      const q = [0, 1, 2, 3].map((k) => hash(i, o.seed, k + 11) - 0.5), l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
      for (let k = 0; k < 4; k++) p[i * S + 6 + k] = q[k] / l;
    }
    /* the red one is not in the crowd: it waits outside */
    p[RED * S] = path[0]; p[RED * S + 1] = path[1];
    const mode = new Uint8Array(N), own = new Int16Array(N).fill(-1);
    mode[RED] = TILT_GONE;
    return { p, mode, own, since: new Float32Array(N), sent: new Uint8Array(N), got: new Int16Array(C).fill(-1), lying: 0, ax: 0, ay: 0, wx: 0, wy: 0, hand: 0, gone: 0, fx: 0, fy: 0, told: false, home: new Int16Array(N), tx: start.along * ux - start.across * off[0], ty: start.along * uy - start.across * off[1] };
  };
  const clone = (a: TiltState): TiltState => ({ ...a, p: a.p.slice(), mode: a.mode.slice(), own: a.own.slice(), since: a.since.slice(), sent: a.sent.slice(), got: a.got.slice(), home: a.home.slice() });
  /** Its number: the deepest of the pile, so that it comes back last. */
  const RED = N - 1, wideRed = (1 + TILT_RED) ** 2;

  const pathLast = path.length / 2 - 1;
  const lane = (k: number): [number, number] => {
    const f = clamp(k) * pathLast, i = Math.min(pathLast - 1, Math.floor(f)), m = f - i;
    return [path[i * 2] + (path[i * 2 + 2] - path[i * 2]) * m, path[i * 2 + 1] + (path[i * 2 + 3] - path[i * 2 + 1]) * m];
  };
  /** The plate is tilted by whoever steers the last ball: the tilt is read off the way it has to go, by a calm hand. */
  const wrist = [new Float32Array(1440), new Float32Array(1440)], e0 = 0.06, spots = Array.from({ length: 1440 }, (_, n) => lane(o.cue(n / 120).last)), step = Math.round(e0 * 120);
  for (let k = 0; k < 2; k++) {
    const w = wrist[k];
    for (let n = step; n < 1440 - step; n++) w[n] = clamp((spots[n - step][k] + spots[n + step][k] - 2 * spots[n][k]) / (e0 * e0 * G * 0.714), -0.3, 0.3);
    for (let pass = 0; pass < 2; pass++) { const from = w.slice(); for (let n = 0; n < 1440; n++) { let sum = 0; for (let d = -13; d <= 13; d++) sum += from[clamp(n + d, 0, 1439)]; w[n] = clamp(sum / 27, -0.12, 0.12); } }
  }
  const steer = (t: number): [number, number] => { const f = clamp(t * 120, 0, 1438), n = Math.floor(f), m = f - n; return [wrist[0][n] * (1 - m) + wrist[0][n + 1] * m, wrist[1][n] * (1 - m) + wrist[1][n + 1] * m]; };

  /** Give a ball that has dropped in the lowest place it can still reach. */
  function claim(st: TiltState, i: number, dx: number, dy: number, far: number) {
    const { p, got } = st, x = p[i * S], y = p[i * S + 1];
    let best = -1, worth = -1e9;
    for (let k = 0; k < R; k++) {
      if (got[k] >= 0) continue;
      const a = slots[k * 2] - x, b = slots[k * 2 + 1] - y, d2 = a * a + b * b;
      if (d2 > far * far) continue;
      const d = Math.sqrt(d2), w = a * dx + b * dy - 0.5 * d;
      if (w > worth && joined(x, y, slots[k * 2], slots[k * 2 + 1])) { worth = w; best = k; }
    }
    if (best >= 0) { got[best] = i; st.own[i] = best; st.mode[i] = TILT_IN; st.since[i] = 0; st.sent[i] = 0; }
    return best >= 0;
  }
  const loose = (st: TiltState, i: number) => { if (st.own[i] >= 0) st.got[st.own[i]] = -1; if (st.mode[i] === TILT_LIES) st.lying--; st.own[i] = -1; st.mode[i] = TILT_FREE; st.sent[i] = 0; };

  /** Tell everybody where in the pile to go: who is furthest along the way back goes deepest. */
  function tell(st: TiltState) {
    const { p, mode } = st, U = (i: number) => (mode[i] === TILT_GONE ? -1e6 + hash(i, 3) : p[i * S] * ux + p[i * S + 1] * uy), V = (x: number, y: number) => x * off[0] + y * off[1];
    const some = Array.from({ length: N - 1 }, (_, i) => i).sort((a, b) => U(b) - U(a) || a - b);
    const block = 46;
    for (let k = 0; k < N - 1; k += block) {
      const m = Math.min(N - 1, k + block), who_ = some.slice(k, m).sort((a, b) => V(p[a * S], p[a * S + 1]) - V(p[b * S], p[b * S + 1]) || a - b);
      const to = Array.from({ length: m - k }, (_, i) => k + i).sort((a, b) => V(pile[a * 2], pile[a * 2 + 1]) - V(pile[b * 2], pile[b * 2 + 1]) || a - b);
      who_.forEach((i, q) => {
        st.home[i] = to[q];
        if (mode[i] !== TILT_GONE) return;
        /* who went over the edge comes in again from the side that is out of the picture */
        const side = ux ? -plate.tall * 1.12 : plate.wide * 1.2, e = i * S;
        mode[i] = TILT_FREE;
        p[e] = pile[to[q] * 2] + side * off[0]; p[e + 1] = pile[to[q] * 2 + 1] + side * off[1]; p[e + 2] = 1; p[e + 3] = side * off[0] * -0.5; p[e + 4] = side * off[1] * -0.5; p[e + 5] = 0;
      });
    }
    st.home[RED] = RED;
    st.told = true;
  }

  function advance(st: TiltState, t: number, input: InputTrack) {
    const head = first, chain = who, spot = where, alive = live, prev = was;
    let two = pairs, touchd = hits;
    const c = o.cue(t), before = o.cue(t - TILT_DT), { p, mode, own, got } = st, h = TILT_DT * c.rate;
    /* ---- the plate ---- */
    const touch = input.at(t);
    if (touch.down && st.hand < 0.02) { st.fx = touch.x; st.fy = touch.y; st.hand = 0.02; }
    const wantX = touch.down ? clamp((touch.x - st.fx) * 1.5, -0.5, 0.5) : 0, wantY = touch.down ? clamp((st.fy - touch.y) * 1.1, -0.5, 0.5) : 0;
    const k = touch.down ? 210 : 95, damp = touch.down ? 21 : 8, oldX = st.wx, oldY = st.wy;
    st.wx += (k * (wantX - st.ax) - damp * st.wx) * TILT_DT; st.wy += (k * (wantY - st.ay) - damp * st.wy) * TILT_DT;
    st.ax += st.wx * TILT_DT; st.ay += st.wy * TILT_DT;
    if (touch.down) st.hand = Math.min(1, st.hand + 0.05);
    else st.hand *= 0.994;
    const [px, py] = c.gather > 0 ? [0, 0] : steer(t);
    const tx = c.along * ux - c.across * off[0] + px + st.ax, ty = c.along * uy - c.across * off[1] + py + st.ay;
    st.tx = tx; st.ty = ty;
    const gax = G * Math.sin(tx), gay = G * Math.sin(ty), gz = G * Math.cos(tx) * Math.cos(ty);
    const turnX = (st.wx - oldX) / TILT_DT, turnY = (st.wy - oldY) / TILT_DT;            // the plate falls away under some and throws others
    const lean = Math.hypot(tx, ty), downX = lean > 0.01 ? tx / lean : ux, downY = lean > 0.01 ? ty / lean : uy;
    const strike = c.knock >= 0.5 && before.knock < 0.5;

    /* ---- the red one ---- */
    if (c.last > 0 && before.last < 1 && mode[RED] !== TILT_LIES && own[RED] < 0 && !c.gather) {
      const [x, y] = lane(c.last), [x0, y0] = lane(before.last), b = RED * S;
      mode[RED] = TILT_FREE;
      p[b + 3] = (x - x0) / TILT_DT; p[b + 4] = (y - y0) / TILT_DT; p[b + 5] = 0;
      /* it climbs over whoever lies in its way */
      let up = 1;
      for (let j = 0; j < RED; j++) {
        const e = j * S, d2 = (p[e] - x0) ** 2 + (p[e + 1] - y0) ** 2;
        if (mode[j] >= TILT_IN && mode[j] !== TILT_GONE && d2 < wideRed) up = Math.max(up, p[e + 2] + Math.sqrt(wideRed - d2) + 1 - TILT_RED);
      }
      if (c.last < 1) { p[b] = x0; p[b + 1] = y0; p[b + 2] = up; }
      else { own[RED] = R; got[R] = RED; mode[RED] = TILT_IN; st.since[RED] = 0; st.sent[RED] = 1; }
    }
    if (strike) for (let i = 0; i < N; i++) {
      if (mode[i] === TILT_GONE) continue;
      const b = i * S, u = (p[b] * ux + p[b + 1] * uy) / run + 0.5, v = Math.sqrt(2 * G * o.strike * (0.34 + 0.56 * u) * (0.6 + 0.7 * hash(i, o.seed, 21)));
      loose(st, i);
      p[b + 5] = v; p[b + 3] = -ux * v * 0.16 + (hash(i, 22) - 0.5) * 22; p[b + 4] = -uy * v * 0.16 + (hash(i, 23) - 0.5) * 22;
    }
    if (c.gather > 0 && !st.told) tell(st);

    /* ---- a hand can shake them out; on a steep plate nothing drops in ---- */
    const spill = st.hand > 0.05 && lean > 0.19;
    if (st.hand > 0.05 && (lean > 0.13 || Math.abs(turnX) + Math.abs(turnY) > 14)) for (let i = 0; i < N; i++) if (mode[i] === TILT_LIES) {
      const b = i * S, give = 0.15 + 0.13 * hash(i, o.seed, 31) + 0.07 * D, up = -(turnX * p[b] + turnY * p[b + 1]) - gz;
      if (lean > give) { loose(st, i); p[b + 5] = Math.sqrt(2 * G * D * 1.1); p[b + 3] = downX * 30; p[b + 4] = downY * 30; }
      else if (up > 0) loose(st, i);
    }

    /* ---- forces ---- */
    let n = 0, busy = 0;
    const roll = 0.0035 * G * h;
    const tau = Math.max(c.left, 0.012), pull = c.gather;
    for (let i = 0; i < N; i++) {
      const m = mode[i], b = i * S;
      if (m === TILT_GONE) continue;
      if (m === TILT_LIES) {
        if (st.since[i] >= 0) continue;
        /* the last hair's breadth */
        const e = own[i], f = (st.since[i] += h) >= 0 ? 1 : 0.16;
        p[b] += (slots[e * 2] - p[b]) * f; p[b + 1] += (slots[e * 2 + 1] - p[b + 1]) * f; p[b + 2] += (floor - p[b + 2]) * f;
        p[b + 3] = p[b + 4] = p[b + 5] = 0;
        busy++;
        continue;
      }
      if (i === RED && own[i] < 0 && c.last < 1 && !c.gather && !(st.hand > 0.05 && c.last <= 0)) { alive[n++] = i; prev[i * 3] = p[b]; prev[i * 3 + 1] = p[b + 1]; prev[i * 3 + 2] = p[b + 2]; p[b] += p[b + 3] * h; p[b + 1] += p[b + 4] * h; continue; }
      const low = p[b + 2] < 1.15;
      let ax = gax * (low ? 0.714 : 1), ay = gay * (low ? 0.714 : 1), az = -gz;
      if (low && st.hand > 0.05) { const up = -(turnX * p[b] + turnY * p[b + 1]); if (up > 0) az += up; }
      if (st.sent[i] && own[i] < 0) { ax += (ux * G * 0.3) / o.weight; ay += (uy * G * 0.3) / o.weight; }
      if (c.gather > 0 && c.left <= 0) {
        /* there: the last hair's breadth */
        const j = st.home[i], f = c.gather >= 0.999 ? 1 : 0.1, x = pile[j * 2], y = pile[j * 2 + 1];
        p[b] += (x - p[b]) * f; p[b + 1] += (y - p[b + 1]) * f; p[b + 2] += (rest(x, y) - p[b + 2]) * f;
        p[b + 3] *= 0.8; p[b + 4] *= 0.8; p[b + 5] = 0;
        if (f === 1) p[b + 3] = p[b + 4] = 0;
        busy++;
        continue;
      }
      if (pull > 0) {
        const j = st.home[i], dx = pile[j * 2] - p[b], dy = pile[j * 2 + 1] - p[b + 1], q = pull * 16;
        if (p[b + 2] < 2.2 || c.left < 0.2) {
          const du = dx * ux + dy * uy, dv = dx * off[0] + dy * off[1], vu = p[b + 3] * ux + p[b + 4] * uy, vv = p[b + 3] * off[0] + p[b + 4] * off[1];
          const first = i === RED, last = first ? 1 : clamp((pull - 0.35) / 0.4), soon = first ? Math.max(c.left - 0.24, 0.05) : tau;          // the red one is out of the picture before the pile closes
          const au = (ax * ux + ay * uy) * (1 - last) + ((du * 2.1) / soon - vu) * q * last, av = ((dv * 2.1) / soon - vv) * q;
          ax = au * ux + av * off[0]; ay = au * uy + av * off[1];
          const l = Math.sqrt(ax * ax + ay * ay), most = 26 * G; if (l > most) { ax *= most / l; ay *= most / l; }
        }
      } else if (m === TILT_IN) {
        const e = own[i], dx = slots[e * 2] - p[b], dy = slots[e * 2 + 1] - p[b + 1], d = Math.sqrt(dx * dx + dy * dy) + 1e-6;
        st.since[i] += h;
        const late = st.since[i], f = Math.min(d * 5, 1) * G * (0.16 + 0.5 * late * late), soft = 9 + 26 * Math.exp(-d * 1.2);
        if (st.sent[i]) { const v = Math.min(d * 7 + 14, run * 0.95) / d; ax = (dx * v - p[b + 3]) * 11; ay = (dy * v - p[b + 4]) * 11; }
        else { ax = ax * Math.min(1, d * 0.6) + (dx / d) * f - p[b + 3] * soft; ay = ay * Math.min(1, d * 0.6) + (dy / d) * f - p[b + 4] * soft; }
        if (p[b + 2] < Math.min(floor + 0.62, 0.92) && (d < 0.35 || (late > 0.25 && d < 0.9))) { mode[i] = TILT_LIES; st.lying++; st.since[i] = -0.12; continue; }
      }
      if (st.told && p[b + 2] < -5) { const j = st.home[i]; p[b] = pile[j * 2]; p[b + 1] = pile[j * 2 + 1]; p[b + 2] = 1; p[b + 3] = p[b + 4] = p[b + 5] = 0; }
      const drag = 1 - (0.25 + 1.3 * vary[i]) * h;
      p[b + 3] = (p[b + 3] + ax * h) * drag; p[b + 4] = (p[b + 4] + ay * h) * drag; p[b + 5] += az * h;
      if (st.sent[i] && p[b + 5] > hop) p[b + 5] = hop;
      const v = Math.sqrt(p[b + 3] * p[b + 3] + p[b + 4] * p[b + 4]);
      if (low && v > 0 && !pull) { const f = Math.max(0, 1 - roll / v); p[b + 3] *= f; p[b + 4] *= f; }
      const top = run * (st.told ? 1.6 : 2.6); if (v > top) { p[b + 3] *= top / v; p[b + 4] *= top / v; }
      prev[i * 3] = p[b]; prev[i * 3 + 1] = p[b + 1]; prev[i * 3 + 2] = p[b + 2];
      p[b] += p[b + 3] * h; p[b + 1] += p[b + 4] * h; p[b + 2] += p[b + 5] * h;
      alive[n++] = i;
      busy++;
    }
    if (!n) return;

    /* ---- who touches whom ---- */
    head.fill(-1);
    for (let i = N - 1; i >= 0; i--) {
      if (mode[i] === TILT_GONE) continue;
      const a = Math.min(gridX - 2, Math.max(1, ((p[i * S] + ox) / cell) | 0)), b = Math.min(gridY - 2, Math.max(1, ((p[i * S + 1] + oy) / cell) | 0)), g = b * gridX + a;
      spot[i] = g; chain[i] = head[g]; head[g] = i;
    }
    let q = 0;
    const apart = pull > 0.8 ? 2 - (pull - 0.8) * 4 : 2, near2 = (apart + 0.08) ** 2, nearRed = (apart + 0.08 + TILT_RED - 1) ** 2;
    for (let e = 0; e < n; e++) {
      const i = alive[e], b = i * S, x = p[b], y = p[b + 1], z = p[b + 2], at = spot[i];
      for (let r = -1; r <= 1; r++) {
        const g0 = at + r * gridX;
        for (let g = g0 - 1; g <= g0 + 1; g++) for (let j = head[g]; j >= 0; j = chain[j]) {
          if (j === i || (j < i && mode[j] < TILT_LIES)) continue;
          const c2 = j * S, dx = p[c2] - x, dy = p[c2 + 1] - y, dz = p[c2 + 2] - z;
          if (dx * dx + dy * dy + dz * dz < (j === RED || i === RED ? nearRed : near2)) {
            if (q * 2 + 2 > two.length) { const more = new Int32Array(two.length * 2), wide = new Float32Array(touchd.length * 2); more.set(two); wide.set(touchd); pairs = two = more; hits = touchd = wide; }
            two[q * 2] = i; two[q * 2 + 1] = j; touchd[q++] = 0;
          }
        }
      }
    }
    /* ---- nobody inside anybody, nobody inside the plate; while the pile rests or is led home, two rounds do ---- */
    const tipped = c.along > 0.02 || st.hand > 0.05 || c.close;
    for (let round = pull > 0 || !tipped ? 1 : 0; round < 3; round++) {
      for (let f = 0; f < q; f++) {
        const i = two[f * 2], j = two[f * 2 + 1], a = i * S, b = j * S;
        const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        const gap = j === RED || i === RED ? apart + TILT_RED - 1 : apart;
        if (d2 >= gap * gap || d2 < 1e-9) continue;
        const d = Math.sqrt(d2), still = mode[j] === TILT_LIES;
        touchd[f] = 1;
        let push = (gap - d) / d;
        const wait = Math.max(mode[i] === TILT_IN ? st.since[i] : 0, mode[j] === TILT_IN ? st.since[j] : 0);
        if (wait > 0.5) push *= Math.max(0, 1 - (wait - 0.5) * 2.5);
        if (mode[j] >= TILT_IN && (mode[i] === TILT_FREE || st.sent[i]) && dz < -0.3) { const lift = Math.sqrt(Math.max(0, 4 - dx * dx - dy * dy)) + dz; if (lift > 0) p[a + 2] += lift * 0.6; touchd[f] = 0; continue; }   // rolling over a packed row is a rumble, not a wall
        if (mode[i] >= TILT_IN && (mode[j] === TILT_FREE || st.sent[j]) && dz > 0.3) { const lift = Math.sqrt(Math.max(0, 4 - dx * dx - dy * dy)) - dz; if (lift > 0) p[b + 2] += lift * 0.6; touchd[f] = 0; continue; }
        if (still) { p[a] -= dx * push; p[a + 1] -= dy * push; p[a + 2] -= dz * push; }
        else { push *= 0.5; p[a] -= dx * push; p[a + 1] -= dy * push; p[a + 2] -= dz * push; p[b] += dx * push; p[b + 1] += dy * push; p[b + 2] += dz * push; }
      }
      for (let e = 0; e < n; e++) {
        const b = alive[e] * S, z = p[b + 2];
        if (z >= 1 || z < -8) continue;
        const x = p[b], y = p[b + 1], outside = x * ux + y * uy < -run / 2 - 2, over = outside ? -1 : Math.max(x - right, near - y);
        if (outside && y < near + 1 && ux) p[b + 1] = near + 1;
        if (over > 0) {
          /* past the edge: only the edge itself is left to touch */
          const l = Math.sqrt(over * over + z * z);
          if (z > -0.3 && l < 1 && l > 1e-4) { const f = (1 - l) / l; if (x - right > near - y) p[b] += over * f; else p[b + 1] -= over * f; p[b + 2] += z * f; }
          continue;
        }
        feel(x, y);
        if (s <= 0 || c.knock >= 0.5 || st.sent[alive[e]] || (spill && mode[alive[e]] === TILT_FREE)) { if (s <= 0 || pull < 0.9) p[b + 2] = Math.max(z, prev[alive[e] * 3 + 2], z + (1 - z) * 0.2); continue; }
        if (s < 1) {
          const l = Math.sqrt(s * s + z * z);
          if (l < 1 && l > 1e-4) { const f = (1 - l) / l; p[b] += sx * s * f; p[b + 1] += sy * s * f; p[b + 2] = z + Math.max(0, z) * f; }
        }
        if (p[b + 2] < floor) p[b + 2] = floor;
      }
    }
    /* ---- speeds, with what is left of them after a hit ---- */
    const inv = 1 / h, slow = G * 0.016;
    for (let f = 0; f < q; f++) {
      if (!touchd[f]) continue;
      const a = two[f * 2] * S, b = two[f * 2 + 1] * S, still = mode[two[f * 2 + 1]] === TILT_LIES;
      const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6;
      touchd[f] = ((still ? 0 : p[b + 3] * dx + p[b + 4] * dy + p[b + 5] * dz) - (p[a + 3] * dx + p[a + 4] * dy + p[a + 5] * dz)) / d;
    }
    for (let e = 0; e < n; e++) {
      const i = alive[e], b = i * S, fall = p[b + 5];
      p[b + 3] = (p[b] - prev[i * 3]) * inv; p[b + 4] = (p[b + 1] - prev[i * 3 + 1]) * inv;
      let vz = (p[b + 2] - prev[i * 3 + 2]) * inv;
      if (fall < -slow * 1.6 && vz > fall + 1) vz = -fall * o.bounce * 0.72;
      p[b + 5] = vz > 0 && fall < 0 ? Math.min(vz, -fall * 0.6 + slow * 0.4) : vz;
    }
    for (let f = 0; f < q; f++) {
      const v0 = touchd[f];
      if (!v0) continue;
      const i = two[f * 2], j = two[f * 2 + 1], a = i * S, b = j * S, still = mode[j] === TILT_LIES;
      const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6, X = dx / d, Y = dy / d, Z = dz / d;
      const rx = (still ? 0 : p[b + 3]) - p[a + 3], ry = (still ? 0 : p[b + 4]) - p[a + 4], rz = (still ? 0 : p[b + 5]) - p[a + 5], now = rx * X + ry * Y + rz * Z;
      let f1 = 0;
      if (v0 < -slow) f1 = Math.max(0, -v0 * o.bounce - now);
      const w = still ? 1 : 0.5, fr = 0.035;
      p[a + 3] -= f1 * X * w - (rx - now * X) * fr; p[a + 4] -= f1 * Y * w - (ry - now * Y) * fr; p[a + 5] -= f1 * Z * w;
      if (!still) { p[b + 3] += f1 * X * w - (rx - now * X) * fr; p[b + 4] += f1 * Y * w - (ry - now * Y) * fr; p[b + 5] += f1 * Z * w; }
    }

    /* ---- turning over, dropping in, going over the edge ---- */
    const calm = c.gather <= 0 && c.knock < 0.5;
    for (let e = 0; e < n; e++) {
      const i = alive[e], b = i * S, x = p[b], y = p[b + 1], z = p[b + 2];
      if (z < 1.6 && z > -1) {
        const wx = -p[b + 4] * h * 0.5, wy = p[b + 3] * h * 0.5, a = p[b + 6], d = p[b + 7], f = p[b + 8], g = p[b + 9];
        let A = a + wx * g + wy * f, B = d + wy * g - wx * f, F = f + wx * d - wy * a, E = g - wx * a - wy * d;
        const l = 1 / Math.sqrt(A * A + B * B + F * F + E * E);
        p[b + 6] = A * l; p[b + 7] = B * l; p[b + 8] = F * l; p[b + 9] = E * l;
      }
      if (z < -26 && !c.gather) { mode[i] = TILT_GONE; if (own[i] >= 0) { got[own[i]] = -1; own[i] = -1; } p[b + 2] = -99; continue; }
      if (st.told || (c.along <= 0.02 && c.knock < 0.5 && st.hand < 0.05 && !c.close)) {
        /* a rim, outside the picture, dams the pile */
        const j = st.told ? st.home[i] : i, u = (pile[j * 2] - x) * ux + (pile[j * 2 + 1] - y) * uy - 0.8;
        if (u > 0 && i !== RED) { p[b] += u * ux; p[b + 1] += u * uy; const v = p[b + 3] * ux + p[b + 4] * uy; if (v < 0) { p[b + 3] -= v * ux * 1.2; p[b + 4] -= v * uy * 1.2; } }
      }
      if (st.hand > 0.05 || st.told) { const u = x * ux + y * uy; if (u < back && !st.told) { p[b] += (back - u) * ux; p[b + 1] += (back - u) * uy; }
        const w = x * off[0] + y * off[1] + (ux ? plate.tall : plate.wide) / 2 + 6;
        if (w < 0 && !st.told) { p[b] -= w * off[0]; p[b + 1] -= w * off[1]; } }
      if (calm && tipped && mode[i] === TILT_FREE && i !== RED && z < 1 - 0.5 * D && !spill) { feel(x, y); if (s > 0.3) claim(st, i, downX, downY, 15); }
    }

    if (c.close) for (let e = 0; e < n; e++) {
      const i = alive[e], k2 = own[i];
      if (mode[i] === TILT_IN && !st.sent[i] && st.since[i] > 0.7 && i !== RED) {
        /* no way through: out, over the plate, and in again */
        st.sent[i] = 1; st.since[i] = 0;
        if (p[i * S + 2] < 0.9) p[i * S + 5] = hop;
      }
      if (st.sent[i] && k2 >= 0 && (p[i * S] - slots[k2 * 2]) ** 2 + (p[i * S + 1] - slots[k2 * 2 + 1]) ** 2 < 0.4) { st.sent[i] = 0; st.since[i] = 0.4; }
    }

    /* ---- the wave has passed: empty places send for somebody ---- */
    if (c.close && calm && st.lying < C && !touch.down && Math.round(t / TILT_DT) % 6 === 0) {
      let sent = 0;
      for (let k2 = 0; k2 < C && sent < 24; k2++) {
        if (got[k2] >= 0 || (k2 === R && (c.last < 1 || st.lying < (C - 1) * 0.97))) continue;
        let best = -1, d0 = 1e9;
        if (k2 === R) best = RED;
        else for (let i = 0; i < N - 1; i++) {
          if (mode[i] !== TILT_FREE) continue;
          const d = (p[i * S] - slots[k2 * 2]) ** 2 + (p[i * S + 1] - slots[k2 * 2 + 1]) ** 2;
          if (d < d0) { d0 = d; best = i; }
        }
        if (best < 0) {
          for (let i = 0; i < N - 1 && best < 0; i++) if (mode[i] === TILT_GONE) best = i;
        }
        if (best < 0) break;
        if (mode[best] === TILT_GONE) {
          /* in from the side that is out of the picture, aslant */
          const b = best * S, u = slots[k2 * 2] * ux + slots[k2 * 2 + 1] * uy - run * (0.1 + 0.2 * hash(k2, o.seed, 51)), v = ux ? -plate.tall * 0.56 - 3 : plate.wide * 0.58 + 3;
          p[b] = u * ux + v * off[0]; p[b + 1] = u * uy + v * off[1]; p[b + 2] = 1; p[b + 3] = (slots[k2 * 2] - p[b]) * 3; p[b + 4] = (slots[k2 * 2 + 1] - p[b + 1]) * 3; p[b + 5] = 0;
        }
        const from = mode[best];
        mode[best] = TILT_IN; own[best] = k2; got[k2] = best; st.since[best] = 0;
        st.sent[best] = from !== TILT_GONE && p[best * S + 2] < 0.7 && joined(p[best * S], p[best * S + 1], slots[k2 * 2], slots[k2 * 2 + 1]) ? 0 : 1;
        if (st.sent[best] && p[best * S + 2] < 0.9) p[best * S + 5] = hop;
        sent++;
      }
      /* who is still about has no place: over the edge with it */
      if (!st.hand || st.hand < 0.3) for (let e = 0; e < n; e++) if (mode[alive[e]] === TILT_FREE && alive[e] !== RED && !st.sent[alive[e]] && sent < 24) { const b = alive[e] * S; st.sent[alive[e]] = 1; if (p[b + 2] < 0.9) p[b + 5] = hop; }
    }
  }
  /** The six nearest neighbours of every ball, as steps from its middle: what it will see of them in itself. */
  const wideCell = 3.3, W2 = Math.ceil((2 * X1) / wideCell) + 3, H2 = Math.ceil((2 * Y1) / wideCell) + 3, head = new Int32Array(W2 * H2), next = new Int32Array(N), dist = new Float32Array(6), pickd = new Int32Array(6);
  function around(st: TiltState, out: Float32Array) {
    const { p, mode } = st;
    head.fill(-1);
    for (let i = 0; i < N; i++) {
      if (mode[i] === TILT_GONE) continue;
      const a = Math.floor((p[i * S] + X1) / wideCell) + 1, b = Math.floor((p[i * S + 1] + Y1) / wideCell) + 1;
      if (a < 1 || b < 1 || a >= W2 - 1 || b >= H2 - 1) { where[i] = -1; continue; }
      where[i] = b * W2 + a; next[i] = head[where[i]]; head[where[i]] = i;
    }
    for (let i = 0; i < N; i++) {
      if (mode[i] === TILT_GONE || where[i] < 0) continue;
      const x = p[i * S], y = p[i * S + 1], z = p[i * S + 2];
      let n = 0;
      for (let r = -1; r <= 1; r++) for (let q = -1; q <= 1; q++) for (let j = head[where[i] + r * W2 + q]; j >= 0; j = next[j]) {
        if (j === i) continue;
        const dx = p[j * S] - x, dy = p[j * S + 1] - y, dz = p[j * S + 2] - z, d = dx * dx + dy * dy + dz * dz;
        if (d > 12 || (n === 6 && d >= dist[5])) continue;
        let k = n < 6 ? n++ : 5;
        while (k > 0 && dist[k - 1] > d) { dist[k] = dist[k - 1]; pickd[k] = pickd[k - 1]; k--; }
        dist[k] = d; pickd[k] = j;
      }
      for (let k = 0; k < 6; k++) {
        const e = i * 20 + k * 3;
        if (k < n) { const j = pickd[k] * S; out[e] = p[j] - x; out[e + 1] = p[j + 1] - y; out[e + 2] = p[j + 2] - z; }
        else { out[e] = 0; out[e + 1] = 0; out[e + 2] = -40; }
      }
    }
  }
  return { init, advance, clone, around, pocket: (x: number, y: number) => deep(x, y) > 0.6, RED, G, floor };
}
