import { clamp, hash, mix, smooth, type InputTrack } from '../../core';
import type { SagSetting } from './setting';

/**
 * Castings on a rubber band. The band is a chain of light nodes held by springs, the letters are rigid bodies that
 * feel it through their real outlines, with friction and turning; positions are corrected five times per step.
 * A quiet guide knows where every letter belongs and leans on it harder the longer it has been lying there.
 */
export const SAG_DT = 1 / 240;
const SAG_SUB = 5;
const SAG_STEP = SAG_DT / SAG_SUB;
const SAG_SLACK = 0.95;     // the band at rest is a little shorter than the frame …
const SAG_FIRM = 6000;      // … and when it has to be stiffer than this, shorter still
const SAG_RUBBER = 0.3;     // weight of a band against everything that lies on it
const SAG_LEAN = -0.085;    // the first letter hangs a little crooked

export interface SagState {
  /** Band: place, speed, load, turn around its own length and how fast. */
  x: Float64Array;
  y: Float64Array;
  u: Float64Array;
  v: Float64Array;
  load: Float64Array;
  turn: Float64Array;
  spin: Float64Array;
  /** Bodies: place, angle, speeds. The ball is the last one. */
  bx: Float64Array;
  by: Float64Array;
  ba: Float64Array;
  bu: Float64Array;
  bv: Float64Array;
  bw: Float64Array;
  /** 0 not here yet, 1 in the picture, 2 gone. */
  live: Uint8Array;
  /** Seconds since it fell or was let go; seconds without touching the band; 1 while it slips in between others. */
  age: Float64Array;
  air: Float64Array;
  /** … and 2 while it is lifted back over the band, because it got stuck on the wrong side or on a neighbour. */
  ghost: Uint8Array;
  /** What the hand holds: -1 nothing, -2 the band, else a body; where on it; where the hand is. */
  held: number;
  /** A band that was drawn out and let go throws: how much, dying away. */
  shot: number;
  grip: [number, number];
  hand: [number, number];
  down: boolean;
}
export interface SagCue {
  /** How many letters have been let go. */
  drop: number;
  /** The ball has been let go. */
  ball: number;
  /** 0..1 the last centimetre. */
  give: number;
  /** The right end is drawn down. */
  pluck: number;
  /** 0..1 how far the snap has run along the band. */
  snap: number;
  /** Seconds until the end of the way out; negative while it has not begun. */
  left: number;
}
export interface SagLaw {
  gravity: number;
  bounce: number;
  grip: number;
  seed: number;
}

const sagNear = new Float64Array(3);
/** Distance and its slope at a place seen from the centre of mass (em, y up). */
function sagFeel(s: { field: Float32Array; w: number; h: number; res: number; cx: number; cy: number }, lx: number, ly: number) {
  const X = s.cx + lx * s.res - 0.5, Y = s.cy - ly * s.res - 0.5;
  const x = X < 0 ? 0 : X > s.w - 1.001 ? s.w - 1.001 : X, y = Y < 0 ? 0 : Y > s.h - 1.001 ? s.h - 1.001 : Y;
  const i = x | 0, j = y | 0, f = x - i, g = y - j, o = j * s.w + i, d = s.field;
  const a = d[o], b = d[o + 1], c = d[o + s.w], e = d[o + s.w + 1];
  sagNear[0] = (a + (b - a) * f) * (1 - g) + (c + (e - c) * f) * g + Math.hypot(X - x, Y - y) / s.res;
  sagNear[1] = (b - a) * (1 - g) + (e - c) * g;
  sagNear[2] = -((c - a) * (1 - f) + (e - b) * f);
}

export function sagWorld(set: SagSetting, law: SagLaw, cue: (t: number) => SagCue, spot: (x: number, y: number, t: number) => [number, number]) {
  const { parts, rows, ball, gauge } = set, n = parts.length, m = n + (ball ? 1 : 0);
  const starts: number[] = [];
  let N = 0;
  for (const r of rows) { starts.push(N); N += r.nodes; }
  const mass = new Float64Array(m), ease = new Float64Array(m), rowOf = new Int32Array(m), size = new Float64Array(m);
  parts.forEach((p, i) => { mass[i] = p.mass; size[i] = rows[p.row].em; ease[i] = 1 / (p.mass * p.shape.spread * size[i] * size[i]); rowOf[i] = p.row; });
  if (ball) { mass[n] = 0.012; ease[n] = 0; rowOf[n] = ball.row; size[n] = ball.r; }
  const stiff = rows.map(() => [90, 90] as [number, number]);
  /** Where everything comes to rest, before and after the last centimetre. */
  const rest = [0, 1].map(() => ({ x: new Float64Array(m), y: new Float64Array(m), a: new Float64Array(m), up: new Float64Array(m) }));
  const G = 7 * law.gravity;
  // Scratch: where everything was before this small step.
  const own = mass.slice(), spread = ease.slice();
  const px = new Float64Array(N), py = new Float64Array(N), qx = new Float64Array(m), qy = new Float64Array(m), qa = new Float64Array(m), was = new Float64Array(m);
  const still = new Uint8Array(rows.length), touch = new Uint8Array(m), hit = new Float64Array(N);

  const blank = (): SagState => ({
    x: new Float64Array(N), y: new Float64Array(N), u: new Float64Array(N), v: new Float64Array(N), load: new Float64Array(N), turn: new Float64Array(N), spin: new Float64Array(N),
    bx: new Float64Array(m), by: new Float64Array(m), ba: new Float64Array(m), bu: new Float64Array(m), bv: new Float64Array(m), bw: new Float64Array(m),
    live: new Uint8Array(m), age: new Float64Array(m), air: new Float64Array(m), ghost: new Uint8Array(m), held: -1, shot: 0, grip: [0, 0], hand: [0, 0], down: false,
  });
  const straight = (s: SagState) => rows.forEach((r, k) => { for (let i = 0; i < r.nodes; i++) { s.x[starts[k] + i] = mix(r.left, r.right, i / (r.nodes - 1)); s.y[starts[k] + i] = r.y; } });

  /** One body against another, both ways round. */
  function shoulder(s: SagState, a: number, b: number) {
    const dx = s.bx[b] - s.bx[a], dy = s.by[b] - s.by[a], far = parts[a].reach + parts[b].reach;
    if (dx * dx + dy * dy > far * far) return;
    for (let side = 0; side < 2; side++) {
      const i = side ? b : a, j = side ? a : b, P = parts[i].shape.points, S = parts[j].shape, si = size[i], sj = size[j], B = S.box;
      for (let k = 0; k < P.length; k += 2) {
        const ci = Math.cos(s.ba[i]), ni = Math.sin(s.ba[i]), cj = Math.cos(s.ba[j]), nj = Math.sin(s.ba[j]);
        // The angles hardly change in one step: leave the rest of the points to the same turn.
        for (; k < P.length; k += 2) {
          const rx = (ci * P[k] - ni * P[k + 1]) * si, ry = (ni * P[k] + ci * P[k + 1]) * si;
          const wx = s.bx[i] + rx - s.bx[j], wy = s.by[i] + ry - s.by[j];
          const lx = (cj * wx + nj * wy) / sj, ly = (cj * wy - nj * wx) / sj;
          if (lx < B[0] || lx > B[2] || ly < B[1] || ly > B[3]) continue;
          sagFeel(S, lx, ly);
          const deep = -sagNear[0] * sj;
          if (deep <= 0) continue;
          const len = Math.hypot(sagNear[1], sagNear[2]) || 1, gx = sagNear[1] / len, gy = sagNear[2] / len;
          const nx = cj * gx - nj * gy, ny = nj * gx + cj * gy;
          const ta = rx * ny - ry * nx, tb = wx * ny - wy * nx, wa = 1 / mass[i], wb = 1 / mass[j];
          const l = Math.min(deep, 0.0035) / (wa + wb + ta * ta * ease[i] + tb * tb * ease[j]);
          s.bx[i] += l * wa * nx; s.by[i] += l * wa * ny; s.ba[i] += l * ta * ease[i];
          s.bx[j] -= l * wb * nx; s.by[j] -= l * wb * ny; s.ba[j] -= l * tb * ease[j];
          // Iron on iron: a little drag.
          const tx = -ny, ty = nx, mx = s.bx[i] - qx[i] - (s.ba[i] - qa[i]) * ry - (s.bx[j] - qx[j]) + (s.ba[j] - qa[j]) * wy, my = s.by[i] - qy[i] + (s.ba[i] - qa[i]) * rx - (s.by[j] - qy[j]) - (s.ba[j] - qa[j]) * wx;
          const slip = mx * tx + my * ty, fa = rx * ty - ry * tx, fb = wx * ty - wy * tx, wt = wa + wb + fa * fa * ease[i] + fb * fb * ease[j];
          const f = clamp(slip / wt, -0.12 * l, 0.12 * l);
          s.bx[i] -= f * wa * tx; s.by[i] -= f * wa * ty; s.ba[i] -= f * fa * ease[i];
          s.bx[j] += f * wb * tx; s.by[j] += f * wb * ty; s.ba[j] += f * fb * ease[j];
          break;
        }
      }
    }
  }

  /** Five small steps. `k` is the stiffness of every row, `tight` how much a place on the band has been drawn up. */
  function step(s: SagState, k: readonly number[], drag: number, c: SagCue | null, push: (h: number) => void) {
    hit.fill(0);
    const fx = parts.length ? set.start[0] : 0, snap = c ? c.snap : 0;
    // Where the snap has arrived the band is many times stronger than what lies on it. Same thing: the iron weighs less.
    for (let i = 0; i < m; i++) {
      const r = rows[rowOf[i]], front = Math.max(r.right - fx, fx - r.left) * (1 - snap) * 1.15 - 0.15;
      const light = snap > 0 ? 1 - 0.9 * smooth(front - 0.05, front + 0.12, Math.abs(s.bx[i] - fx)) : 1 - 0.85 * s.shot;
      mass[i] = own[i] * light; ease[i] = spread[i] / light;
    }
    // A band that nobody has touched yet costs nothing.
    rows.forEach((r, q) => {
      const a = starts[q], e = a + r.nodes;
      let quiet = !(c && (c.pluck || c.snap)) && !(s.held === -2 && s.grip[0] >= a && s.grip[0] < e) && !(ball && ball.row === q && s.live[n] === 1);
      for (let b = r.from; b < r.to && quiet; b++) quiet = s.live[b] !== 1;
      for (let i = a; i < e && quiet; i++) quiet = Math.abs(s.y[i] - r.y) + Math.abs(s.v[i]) * 0.02 < 2e-5;
      still[q] = quiet ? 1 : 0;
    });
    for (let z = 0; z < SAG_SUB; z++) {
      push(SAG_STEP);
      for (let i = 0; i < m; i++) {
        if (s.live[i] !== 1) continue;
        qx[i] = s.bx[i]; qy[i] = s.by[i]; qa[i] = s.ba[i]; touch[i] = 0;
        s.bv[i] -= G * SAG_STEP;
        was[i] = s.bv[i];
        s.bx[i] += s.bu[i] * SAG_STEP; s.by[i] += s.bv[i] * SAG_STEP; s.ba[i] += s.bw[i] * SAG_STEP;
      }
      rows.forEach((r, q) => {
        if (still[q]) return;
        const a = starts[q], e = a + r.nodes - 1, ds = (r.right - r.left) / (r.nodes - 1), wn = (r.nodes - 2) / SAG_RUBBER, stay = Math.exp(-drag * SAG_STEP);
        for (let i = a; i <= e; i++) {
          px[i] = s.x[i]; py[i] = s.y[i];
          if (i === a || i === e) continue;
          s.u[i] *= stay; s.v[i] *= stay;
          s.x[i] += s.u[i] * SAG_STEP; s.y[i] += s.v[i] * SAG_STEP;
        }
        const pull = c ? c.pluck : 0;
        s.x[a] = r.left; s.y[a] = r.y; s.x[e] = r.right + pull * 0.05; s.y[e] = r.y - pull * 0.17;
        if (s.held === -2 && s.grip[0] >= a && s.grip[0] <= e) { const i = s.grip[0]; s.x[i] = s.hand[0]; s.y[i] = s.hand[1]; }
        const soft = ds / (Math.min(k[q], SAG_FIRM) * SAG_STEP * SAG_STEP), slack = SAG_SLACK / (1 + Math.max(0, Math.log(k[q] / SAG_FIRM)) * 0.12), reach = Math.max(r.right - fx, fx - r.left), front = reach * (1 - snap) * 1.15 - 0.15;
        // Springs, once from either end so that no direction is favoured.
        for (let pass = 0; pass < 2; pass++) for (let g = 0; g < r.nodes - 1; g++) {
          const i = pass ? e - 1 - g : a + g, j = i + 1;
          const wi = i === a || (s.held === -2 && i === s.grip[0]) ? 0 : wn, wj = j === e || (s.held === -2 && j === s.grip[0]) ? 0 : wn;
          if (wi + wj === 0) continue;
          const dx = s.x[j] - s.x[i], dy = s.y[j] - s.y[i], len = Math.hypot(dx, dy) || 1e-9;
          let want = ds * slack * (1 - 0.12 * s.shot), give = (soft * 2) / (1 + 6 * s.shot);
          if (snap > 0) { const up = smooth(front, front + 0.15, Math.abs(mix(r.left, r.right, (i - a + 0.5) / (r.nodes - 1)) - fx)); want *= 1 - 0.25 * up; give /= 1 + 8 * up; }
          const l = (len - want) / (wi + wj + give) / len;
          if (l <= 0) continue; // rubber only pulls
          s.x[i] += l * wi * dx; s.y[i] += l * wi * dy; s.x[j] -= l * wj * dx; s.y[j] -= l * wj * dy;
        }
        for (let i = r.from; i < r.to; i++) if (s.live[i] === 1 && !s.ghost[i]) for (let j = i + 1; j < Math.min(r.to, i + 4); j++) if (s.live[j] === 1 && !s.ghost[j]) shoulder(s, i, j);
        for (let b = r.from; b < r.to; b++) {
          if (s.live[b] !== 1 || s.ghost[b] === 2) continue;
          const S = parts[b].shape, sb = size[b], R = parts[b].reach + 0.02, B = S.box, wb = 1 / mass[b], we = ease[b];
          if (s.by[b] - R > r.y + 0.2) continue;
          const i0 = Math.max(a + 1, Math.floor(a + (s.bx[b] - R - r.left) / ds) - 3), i1 = Math.min(e - 1, Math.ceil(a + (s.bx[b] + R - r.left) / ds) + 3), half = gauge / 2, edge = half / sb;
          let co = Math.cos(s.ba[b]), si = Math.sin(s.ba[b]);
          for (let g = i0; g <= i1; g++) {
            const i = z & 1 ? i1 + i0 - g : g;
            const rx = s.x[i] - s.bx[b], ry = s.y[i] - s.by[b], lx = (co * rx + si * ry) / sb, ly = (co * ry - si * rx) / sb;
            if (lx < B[0] - edge || lx > B[2] + edge || ly < B[1] - edge || ly > B[3] + edge) continue;
            sagFeel(S, lx, ly);
            const deep = half - sagNear[0] * sb;
            if (deep <= 0) continue;
            const len = Math.hypot(sagNear[1], sagNear[2]) || 1, gx = sagNear[1] / len, gy = sagNear[2] / len;
            const nx = co * gx - si * gy, ny = si * gx + co * gy, tn = rx * ny - ry * nx, wi = s.held === -2 && i === s.grip[0] ? 0 : wn;
            const l = Math.min(deep, 0.008) / (wi + wb + tn * tn * we);
            s.x[i] += l * wi * nx; s.y[i] += l * wi * ny;
            s.bx[b] -= l * wb * nx; s.by[b] -= l * wb * ny; s.ba[b] -= l * tn * we;
            const tx = -ny, ty = nx, sx = s.x[i] - px[i] - (s.bx[b] - qx[b]) + (s.ba[b] - qa[b]) * ry, sy = s.y[i] - py[i] - (s.by[b] - qy[b]) - (s.ba[b] - qa[b]) * rx;
            const tt = rx * ty - ry * tx, f = clamp((sx * tx + sy * ty) / (wi + wb + tt * tt * we), -law.grip * l, law.grip * l);
            s.x[i] -= f * wi * tx; s.y[i] -= f * wi * ty;
            s.bx[b] += f * wb * tx; s.by[b] += f * wb * ty; s.ba[b] += f * tt * we;
            co = Math.cos(s.ba[b]); si = Math.sin(s.ba[b]);
            hit[i] += l;
            touch[b] = 1;
          }
        }
        if (ball && ball.row === q && s.live[n] === 1) {
          const wb = 1 / mass[n], R = ball.r;
          for (let i = Math.max(a + 1, Math.floor(a + (s.bx[n] - R - r.left) / ds) - 4), g = 0; i < e && g < 14; i++, g++) {
            const rx = s.bx[n] - s.x[i], ry = s.by[n] - s.y[i], d = Math.hypot(rx, ry) || 1, deep = R + gauge / 2 - d;
            if (deep <= 0) continue;
            const l = deep / (wn + wb) / d;
            s.bx[n] += l * wb * rx; s.by[n] += l * wb * ry; s.x[i] -= l * wn * rx; s.y[i] -= l * wn * ry;
            touch[n] = 1;
            s.ghost[n] = 0; // until here it fell past the letters, not onto them
          }
          if (!s.ghost[n]) for (let j = Math.max(r.from, r.to - 3); j < r.to; j++) {
            if (s.live[j] !== 1) continue;
            const co = Math.cos(s.ba[j]), si = Math.sin(s.ba[j]), wx = s.bx[n] - s.bx[j], wy = s.by[n] - s.by[j];
            sagFeel(parts[j].shape, (co * wx + si * wy) / size[j], (co * wy - si * wx) / size[j]);
            const deep = R - sagNear[0] * size[j];
            if (deep <= 0) continue;
            const len = Math.hypot(sagNear[1], sagNear[2]) || 1, gx = sagNear[1] / len, gy = sagNear[2] / len;
            s.bx[n] += (co * gx - si * gy) * deep; s.by[n] += (si * gx + co * gy) * deep;
          }
        }
      });
      if (s.held >= 0) {
        const b = s.held, co = Math.cos(s.ba[b]), si = Math.sin(s.ba[b]), rx = co * s.grip[0] - si * s.grip[1], ry = si * s.grip[0] + co * s.grip[1];
        let dx = s.hand[0] - s.bx[b] - rx, dy = s.hand[1] - s.by[b] - ry;
        const d = Math.hypot(dx, dy);
        if (d > 1e-7) {
          dx /= d; dy /= d;
          const tn = rx * dy - ry * dx, l = (d * 0.5) / (1 / mass[b] + tn * tn * ease[b]);
          s.bx[b] += (l / mass[b]) * dx; s.by[b] += (l / mass[b]) * dy; s.ba[b] += l * tn * ease[b];
        }
      }
      for (let i = 0; i < m; i++) {
        if (s.live[i] !== 1) continue;
        s.bu[i] = (s.bx[i] - qx[i]) / SAG_STEP; s.bv[i] = (s.by[i] - qy[i]) / SAG_STEP; s.bw[i] = (s.ba[i] - qa[i]) / SAG_STEP;
        if (i === n && touch[i] && was[i] < -0.25 && s.bv[i] > was[i]) s.bv[i] = -was[i] * 0.36;
        s.air[i] = touch[i] ? 0 : s.air[i] + SAG_STEP;
      }
      rows.forEach((r, q) => { if (!still[q]) for (let i = starts[q]; i < starts[q] + r.nodes; i++) { s.u[i] = (s.x[i] - px[i]) / SAG_STEP; s.v[i] = (s.y[i] - py[i]) / SAG_STEP; } });
    }
    // What lies on the band off its middle line turns it; the turn runs along it as a wave.
    rows.forEach((r, q) => {
      const a = starts[q], e = a + r.nodes - 1, wave = 0.35;
      for (let i = a; i <= e; i++) s.load[i] += (hit[i] / SAG_STEP / SAG_STEP / G / SAG_SUB - s.load[i]) * 0.12;
      for (let i = a + 1; i < e; i++) s.spin[i] += (s.turn[i - 1] + s.turn[i + 1] - 2 * s.turn[i]) * wave - s.turn[i] * 0.002 + s.load[i] * 0.02 * lean(i - a, r.nodes) - s.spin[i] * 0.03 + s.v[i] * 0.0006 * lean(r.nodes - i + a, r.nodes);
      for (let i = a + 1; i < e; i++) s.turn[i] = clamp(s.turn[i] + s.spin[i], -0.5, 0.5);
    });
  }
  const lean = (i: number, of: number) => Math.sin((i / of) * 9 + law.seed);

  /** Height of a band at a place. */
  const level = (s: SagState, q: number, x: number) => {
    const r = rows[q], a = starts[q], f = clamp((x - r.left) / (r.right - r.left)) * (r.nodes - 1), i = Math.min(r.nodes - 2, Math.floor(f));
    return mix(s.y[a + i], s.y[a + i + 1], f - i);
  };
  /** Slope of the band under a body. */
  const slope = (s: SagState, b: number) => {
    const r = rows[rowOf[b]], a = starts[rowOf[b]], ds = (r.right - r.left) / (r.nodes - 1), half = b < n ? parts[b].shape.box[2] * size[b] * 0.8 : 0.01;
    const i = clamp(Math.round((s.bx[b] - half - r.left) / ds), 0, r.nodes - 2), j = clamp(Math.round((s.bx[b] + half - r.left) / ds), i + 1, r.nodes - 1);
    return Math.atan2(s.y[a + j] - s.y[a + i], s.x[a + j] - s.x[a + i]);
  };

  /* Find the resting places first: everything laid on carefully, and the rubber chosen so that it hangs as deep as the picture wants. */
  const calm = blank();
  straight(calm);
  // Begin with a guess: a parabola as deep as it should become.
  const hollow = (r: (typeof rows)[number], x: number) => r.y - (r.to > r.from ? r.sag * (1 - (x / r.right) ** 2) : 0);
  rows.forEach((r, q) => { for (let i = 1; i < r.nodes - 1; i++) calm.y[starts[q] + i] = hollow(r, calm.x[starts[q] + i]); });
  parts.forEach((p, i) => {
    const r = rows[p.row], a = Math.atan((2 * r.sag * p.x) / r.right ** 2);
    calm.ba[i] = clamp(a, -0.24, 0.24); calm.bx[i] = p.x; calm.by[i] = hollow(r, p.x) + gauge / 2 - p.shape.box[1] * size[i] + 0.004; calm.live[i] = 1;
  });
  const before = rows.map((r) => r.sag);
  const force = rows.map((r) => 7 / Math.max(0.05, r.sag / (set.wide / 2)) / 2.2);
  const deepest = (s: SagState, q: number) => { let low = 9; for (let i = starts[q]; i < starts[q] + rows[q].nodes; i++) low = Math.min(low, s.y[i]); return rows[q].y - low; };
  let k = rows.map((_, q) => force[q] * 12);
  const want = Float64Array.from(parts, (p) => p.x);
  const settle = (steps: number, goal: (r: (typeof rows)[number]) => number) => {
    for (let i = 0; i < steps; i++) {
      // Whoever has no room makes some, and the row stays in the middle: nobody may be left leaning on a neighbour.
      rows.forEach((r) => {
        let off = 0;
        for (let b = r.from; b < r.to; b++) { want[b] += (calm.bx[b] - want[b]) * 0.05 + (parts[b].x - want[b]) * 0.012; off += (want[b] - parts[b].x) / (r.to - r.from); }
        for (let b = r.from; b < r.to; b++) want[b] -= off;
      });
      step(calm, k, 14, null, (h) => {
        for (let b = 0; b < m; b++) {
          if (calm.live[b] !== 1) continue;
          const f = Math.exp(-9 * h), to = b < n ? want[b] : ball!.x;
          calm.bu[b] = calm.bu[b] * f + (to - calm.bx[b]) * (b < n ? 90 : 8) * h; calm.bv[b] *= f;
          if (b < n) calm.bw[b] = calm.bw[b] * Math.exp(-50 * h) + (clamp(slope(calm, b) * 0.55, -0.24, 0.24) - calm.ba[b]) * 1600 * h;
        }
      });
      // Tighten while it is too deep or on its way there.
      rows.forEach((r, q) => {
        if (r.to === r.from) return;
        const now = deepest(calm, q), way = (now - before[q]) / SAG_DT;
        before[q] = now;
        if (i > 8) k[q] = clamp(k[q] * Math.exp(clamp(((now + way * 0.24) / goal(r) - 1) * 0.25, -0.07, 0.07)), 2, 1e6);
      });
    }
  };
  const note = (g: number) => { rest[g].x.set(calm.bx); rest[g].y.set(calm.by); rest[g].a.set(calm.ba); for (let b = 0; b < m; b++) rest[g].up[b] = calm.by[b] - level(calm, rowOf[b], calm.bx[b]); rows.forEach((_, q) => { stiff[q][g] = k[q]; }); };
  if (n) {
    settle(210, (r) => r.sag);
    if (ball) { calm.bx[n] = ball.x; calm.by[n] = rows[ball.row].y + 0.01; calm.live[n] = 1; settle(40, (r) => r.sag); }
    note(0);
    settle(170, (r) => r.sag + r.sink);
    note(1);
  }

  /** The ball has to come down beside the last letter, not on it. */
  let clearOf = -9;
  if (n) {
    const q = parts[n - 1].shape.points, c = Math.cos(rest[0].a[n - 1]), d = Math.sin(rest[0].a[n - 1]);
    for (let i = 0; i < q.length; i += 2) clearOf = Math.max(clearOf, rest[0].x[n - 1] + (c * q[i] - d * q[i + 1]) * size[n - 1]);
  }
  const turnOf = parts.map((p) => p.turn), first = turnOf.indexOf(0);
  /** Above the frame, waiting. */
  const above = (b: number) => (b < n ? 0.5 - parts[b].shape.box[1] * size[b] + 0.03 : 0.5 + ball!.r);

  function init(): SagState {
    const s = blank();
    straight(s);
    if (first >= 0) { s.live[first] = 1; [s.bx[first], s.by[first]] = set.start; s.ba[first] = SAG_LEAN; }
    return s;
  }
  function clone(s: SagState): SagState {
    const c = (a: Float64Array) => a.slice();
    return {
      x: c(s.x), y: c(s.y), u: c(s.u), v: c(s.v), load: c(s.load), turn: c(s.turn), spin: c(s.spin),
      bx: c(s.bx), by: c(s.by), ba: c(s.ba), bu: c(s.bu), bv: c(s.bv), bw: c(s.bw),
      live: s.live.slice(), age: c(s.age), air: c(s.air), ghost: s.ghost.slice(),
      held: s.held, shot: s.shot, grip: [s.grip[0], s.grip[1]], hand: [s.hand[0], s.hand[1]], down: s.down,
    };
  }
  /** What is under this place: a body, the band, or nothing. */
  function find(s: SagState, x: number, y: number): { held: number; grip: [number, number] } | null {
    for (let b = n - 1; b >= 0; b--) {
      if (s.live[b] !== 1) continue;
      const co = Math.cos(s.ba[b]), si = Math.sin(s.ba[b]), rx = x - s.bx[b], ry = y - s.by[b], lx = co * rx + si * ry, ly = co * ry - si * rx, B = parts[b].shape.box, e = size[b];
      // Counters and gaps between strokes count as the letter.
      if (lx > B[0] * e - 0.01 && lx < B[2] * e + 0.01 && ly > B[1] * e - 0.005 && ly < B[3] * e + 0.01) return { held: b, grip: [lx, ly] };
    }
    let best = 0.085, at = -1;
    rows.forEach((r, q) => { for (let i = starts[q] + 3; i < starts[q] + r.nodes - 3; i++) { const d = Math.hypot((s.x[i] - x) * 0.6, s.y[i] - y); if (d < best) { best = d; at = i; } } });
    return at < 0 ? null : { held: -2, grip: [at, 0] };
  }

  /** Speed that carries a body out over the top. */
  const clear = (b: number, y: number) => Math.sqrt(2 * G * Math.max(0, 0.62 + (b < n ? parts[b].reach : 0) - y));

  /** A shower of letters has to be steered from the start. */
  const flight = n > 8 ? 45 : 6;
  const stiffNow = rows.map(() => 0);
  function advance(s: SagState, t: number, input: InputTrack) {
    const c = cue(t), out = c.left >= 0;
    const q = input.at(t);
    if (q.down) {
      const [hx, hy] = spot(q.x, q.y, t);
      if (!s.down) { const f = find(s, hx, hy); s.held = f ? f.held : -1; s.grip = f ? f.grip : [0, 0]; s.hand = f && f.held === -2 ? [s.x[f.grip[0]], s.y[f.grip[0]]] : [hx, hy]; }
      // A hand is quick, but not a step function.
      s.hand[0] += (clamp(hx, -set.wide / 2, set.wide / 2) - s.hand[0]) * 0.2;
      s.hand[1] += (clamp(hy, -0.49, 0.7) - s.hand[1]) * 0.2;
    } else if (s.held !== -1) {
      const row = s.held >= 0 ? rowOf[s.held] : rows.findIndex((r, k) => s.grip[0] < starts[k] + r.nodes);
      for (let b = 0; b < n; b++) if (b === s.held || (s.held === -2 && rowOf[b] === row)) s.age[b] = Math.min(s.age[b], 0.2);
      if (s.held >= 0) s.ghost[s.held] = 0;
      s.shot = clamp((rows[row].y - rows[row].sag - s.hand[1] - 0.04) * 6);
      s.held = -1;
    }
    s.shot = s.shot > 0.01 ? s.shot * 0.988 : 0;
    s.down = q.down;

    for (let b = 0; b < m; b++) {
      if (s.live[b] === 0 && !out && (b < n ? c.drop > parts[b].turn + 0.5 : c.ball > 0.5)) {
        s.live[b] = 1; s.age[b] = 0; s.air[b] = 0; s.ghost[b] = b < n ? 0 : 1;
        s.bx[b] = b < n ? rest[0].x[b] + (hash(b, law.seed, 7) - 0.5) * 0.05 * size[b] : Math.min(Math.max(rest[1].x[b] + ball!.r * 1.5, clearOf + ball!.r * 3), set.wide / 2 - ball!.r * 1.5);
        s.by[b] = above(b); s.ba[b] = b < n ? parts[b].tilt : 0;
        s.bu[b] = 0; s.bv[b] = b < n ? -1.1 : -0.7; s.bw[b] = b < n ? (hash(b, law.seed, 9) - 0.5) * 1.2 : 0;
      }
      if (s.live[b] !== 1) continue;
      s.age[b] += SAG_DT;
      const R = b < n ? parts[b].reach : ball!.r;
      if (out) { if (s.ghost[b] === 2) s.ghost[b] = 1; if (s.by[b] - R > 0.5 && b !== first) s.live[b] = 2; }
      else if (s.held !== b && (Math.abs(s.bx[b]) - R > set.wide / 2 + 0.05 || s.by[b] + R < -0.55 || s.by[b] - R > 1.1)) s.live[b] = 0;
      else if (b < n && s.held !== b) {
        // Lying across the others with no room of its own: it slips down in front of them.
        const off = Math.abs(s.bx[b] - mix(rest[0].x[b], rest[1].x[b], c.give)) / size[b];
        const up = s.by[b] - level(s, rowOf[b], s.bx[b]) - rest[0].up[b], ta = mix(rest[0].a[b], rest[1].a[b], c.give), turn = Math.abs(Math.atan2(Math.sin(s.ba[b] - ta), Math.cos(s.ba[b] - ta)));
        if (s.ghost[b] === 2) { if (off < 0.03 && turn < 0.05 && up > -0.05 * size[b]) s.ghost[b] = 0; }
        else if (s.age[b] > 1.5 && (off > 0.13 || turn > 0.3 || up < -0.2 * size[b])) s.ghost[b] = 2;
        else if (s.age[b] > 1.1 && (s.air[b] > 0.9 || off > 0.13)) s.ghost[b] = 1;
        else if (s.ghost[b] && s.air[b] === 0 && off < 0.09) s.ghost[b] = 0;
      }
    }

    rows.forEach((_, k) => { stiffNow[k] = stiff[k][0] * (stiff[k][1] / stiff[k][0]) ** c.give * (1 + 0.04 * c.give * Math.sin(t * 2.3)); });
    const lost = 0.35 + 2.6 * (1 - law.bounce) ** 2;
    step(s, stiffNow, out && c.snap > 0 ? 1.2 + 5 * c.snap : 0.6, c, (h) => {
      for (let b = 0; b < m; b++) {
        if (s.live[b] !== 1 || s.held === b) continue;
        const inAir = s.air[b] > 0.02, age = s.age[b];
        if (out) {
          if (b === first && c.snap > 0.6 && inAir) {
            // The first letter is the last to leave, and hangs where it will hang at the beginning.
            const T = Math.max(c.left, 0.02), f = 6 / T / T, d = 4 / T;
            if (c.left > 0.012) {
              s.bu[b] += ((set.start[0] - s.bx[b]) * f - s.bu[b] * d) * h;
              s.bv[b] += ((set.start[1] - s.by[b]) * f - s.bv[b] * d + G) * h;
              s.bw[b] += ((SAG_LEAN - s.ba[b]) * f - s.bw[b] * d) * h;
            } else { s.bu[b] = s.bw[b] = 0; s.bv[b] = G * h; s.bx[b] = set.start[0]; s.by[b] = set.start[1]; s.ba[b] = SAG_LEAN; }
          }
          // The others are thrown clear of the frame, as long as the band is behind them.
          else if (b !== first && mass[b] < own[b] * 0.5 && s.bv[b] < clear(b, s.by[b])) s.bv[b] += (s.air[b] < 0.04 && b < n ? 50 : b < n ? 25 : 90) * h;
          else if (b === first && c.snap > 0) {
            s.bv[b] = Math.min(s.bv[b], (2 * (set.start[1] - s.by[b])) / Math.max(0.1, c.left - 0.02));
            s.bu[b] = clamp(s.bu[b], -0.15, 0.15); s.bw[b] = clamp(s.bw[b], -1.2, 1.2);
          }
          continue;
        }
        if (b === n) { const g = smooth(0.25, 1.1, age); s.bu[b] += ((rest[1].x[b] - s.bx[b]) * (12 + 50 * g) - s.bu[b] * (2 + 8 * g)) * h; continue; }
        // Rubber gives back a lot, but nobody jumps up to the band above.
        if (s.shot < 0.02 && s.bv[b] > 0) { const most = 2 * G * Math.max(0.002, rest[0].y[b] + size[b] * (rows.length > 1 ? 0.45 : 0.9) - s.by[b]); if (s.bv[b] * s.bv[b] > most) s.bv[b] -= (s.bv[b] - Math.sqrt(most)) * 60 * h; }
        const tx = mix(rest[0].x[b], rest[1].x[b], c.give), ta = mix(rest[0].a[b], rest[1].a[b], c.give);
        if (s.ghost[b] === 2) {
          const to = level(s, rowOf[b], s.bx[b]) + mix(rest[0].up[b], rest[1].up[b], c.give) + 0.01 + 0.25 * Math.min(0.4, Math.abs(tx - s.bx[b]));
          s.bu[b] += ((tx - s.bx[b]) * 190 - s.bu[b] * 26) * h; s.bv[b] += ((to - s.by[b]) * 190 - s.bv[b] * 26 + G) * h;
          s.bw[b] += (Math.atan2(Math.sin(ta - s.ba[b]), Math.cos(ta - s.ba[b])) * 190 - s.bw[b] * 26) * h;
          continue;
        }
        const g = smooth(0.35, 1.5, age), sure = smooth(1.1, 2.4, age), miss = Math.abs(tx - s.bx[b]);
        const kx = (mix(inAir ? flight : 14, 60, g) + 420 * sure) * (s.ghost[b] ? 1.6 : 1), dx = mix(1, 9, g) + 24 * sure;
        s.bu[b] += ((tx - s.bx[b]) * kx - s.bu[b] * (miss > 0.15 ? 2.5 : dx)) * h;
        let off = (ta - s.ba[b]) % (2 * Math.PI);
        if (off > Math.PI) off -= 2 * Math.PI; else if (off < -Math.PI) off += 2 * Math.PI;
        const wild = smooth(0.22, 0.5, Math.abs(off)), ka = mix(18, 220, Math.max(g, wild * 0.7)) + 2600 * sure, da = mix(1.2, 16, Math.max(g, wild * 0.5)) + 70 * sure;
        s.bw[b] += (off * ka - s.bw[b] * da) * h;
        if (s.shot > 0.3 && !inAir && s.bv[b] > 0.1 && s.bv[b] < 2.6 * s.shot) s.bv[b] += 26 * h;
        // Quiet before the last little thing lands; what follows may swing again.
        if (!inAir) s.bv[b] -= s.bv[b] * (lost * (0.5 + g) + smooth(0.5, 1.6, age) * mix(7, 1.6, c.give)) * h;
      }
    });
    // The hum dies away into the first frame: straight, flat, unloaded.
    if (out && c.left < 0.3) {
      const by = c.left < 0.012 ? 1 : Math.min(1, (3 * SAG_DT) / c.left);
      rows.forEach((r, q) => {
        for (let i = starts[q], k = 0; k < r.nodes; i++, k++) {
          s.x[i] += (mix(r.left, r.right, k / (r.nodes - 1)) - s.x[i]) * by; s.y[i] += (r.y - s.y[i]) * by;
          s.u[i] *= 1 - by; s.v[i] *= 1 - by; s.turn[i] *= 1 - by; s.spin[i] *= 1 - by; s.load[i] *= 1 - by;
        }
      });
    }
  }
  return { init, clone, advance, find, starts, rest, stiff, count: m, nodes: N };
}
export type SagWorld = ReturnType<typeof sagWorld>;
