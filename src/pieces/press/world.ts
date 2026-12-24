import { clamp, hash, smooth, type InputTrack } from '../../core';
import type { PressBody } from './body';

/**
 * Foam letters in a slot, and the slab that comes down on them. Every lattice cell is pulled towards the
 * nearest rotation of its rest shape and towards its rest area; the outlines press flat against each other,
 * against the slab, the floor and the walls. Counters close because an outline also meets itself.
 *
 * Units: em and seconds. The slab is moved by the score or by a hand, never by the letters: that is the point.
 * Nothing here knows how large the canvas is. No ** anywhere: its last digit may change once the browser has
 * compiled the code, and a squeeze amplifies every last digit.
 */
export const PRESS_DT = 1 / 240;
const PATCH = 40;
const GRAVITY = 16;
/** How far apart outlines may be to be considered neighbours, em. */
const NEAR = 0.13;
/** Deeper than this nobody can be behind an outline: it is another one, seen from the back. */
const DEEP = 0.08;
/** How far beside a letter a finger may land and still take it. */
export const PRESS_CATCH = 0.1;

export interface PressPlace {
  body: PressBody;
  size: number;
  /** Where the middle of its underside belongs. */
  x: number;
  y: number;
}
export interface PressFeel { softness: number; bounce: number; seed: number }
/** What the score says at one moment. */
export interface PressCue {
  /** -1 = the slab hovers, 0 = it touches the tallest letter, 1 = full stroke. */
  slab: number;
  /** Radians, positive = the right side is lower. */
  tilt: number;
  /** How firmly each letter is led back to its place. */
  guide: number;
}
/** The machine: half the width of the slot, and the heights the slab stops at. */
export interface PressRoom { half: number; hover: number; top: number; low: number }

export interface PressState {
  /** Set apart so a renderer can extrapolate inside a step. */
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  /** Underside of the slab at the middle of the slot, its speed, its slope. */
  slab: number;
  slabV: number;
  slope: number;
  /** Set once a hand has taken the slab: from then on the score no longer moves it. */
  taken: boolean;
  /** Seconds since the load was let go, 9 = long ago; and how much there was. */
  since: number;
  load: number;
  /** Per letter: seconds since a finger let go, 9 = never touched; and whether it is passing in front of the others. */
  free: Float64Array;
  ghost: Uint8Array;
  /** Finger: down, what it holds (-1 nothing, -2 the slab), position, grip offset, then the nodes it holds. */
  down: boolean;
  grip: number;
  fx: number;
  fy: number;
  offset: number;
  held: number;
  patch: Int32Array;
  patchW: Float64Array;
  patchX: Float64Array;
  patchY: Float64Array;
  step: number;
}

export interface PressWorld {
  nodes: number;
  /** First node of every body, plus the end. */
  from: Int32Array;
  restX: Float64Array;
  restY: Float64Array;
  /** Distance from a point to the nearest letter. */
  reach(s: PressState, x: number, y: number): number;
  init(): PressState;
  clone(s: PressState): PressState;
  advance(s: PressState, t: number, input: InputTrack): void;
}

export function pressWorld(
  places: readonly PressPlace[],
  feel: PressFeel,
  room: PressRoom,
  cue: (t: number) => PressCue,
  pick: (x: number, y: number, t: number) => [number, number],
): PressWorld {
  const dt = PRESS_DT;
  const B = places.length;
  const from = new Int32Array(B + 1);
  const skinFrom = new Int32Array(B + 1);
  const cellFrom = new Int32Array(B + 1);
  places.forEach(({ body }, b) => {
    from[b + 1] = from[b] + body.mass.length;
    skinFrom[b + 1] = skinFrom[b] + body.skinBefore.length;
    cellFrom[b + 1] = cellFrom[b] + body.firm.length;
  });
  const N = from[B];
  const D = skinFrom[B];
  const C = cellFrom[B];
  const mass = new Float64Array(N);
  const restX = new Float64Array(N);
  const restY = new Float64Array(N);
  const goalX = new Float64Array(N); // where every node is when the word can be read
  const goalY = new Float64Array(N);
  const heft = new Float64Array(B);
  const cell = new Int32Array(C * 4);
  const cellK = new Float64Array(C);
  const cellB = new Int32Array(C);
  const halfX = new Float64Array(B);
  const halfY = new Float64Array(B);
  const dn = new Int32Array(D * 4);
  const dw = new Float64Array(D * 4);
  const di = new Float64Array(D); // how easily the point moves: Σ w² / m
  const owner = new Int32Array(D);
  const beside = new Float64Array(D); // half the reach of a skin point along the outline
  const before = new Int32Array(D);
  const after = new Int32Array(D);
  // Share of the strain taken back per sweep. No two castings are quite the same, so they do not fail together.
  const elastic = 0.36 * Math.exp(-2.12 * feel.softness);
  places.forEach(({ body, size, x, y }, b) => {
    const o = from[b];
    for (let i = 0; i < body.mass.length; i++) {
      const n = o + i;
      mass[n] = body.mass[i];
      heft[b] += mass[n];
      restX[n] = body.nodes[i * 2] * size;
      restY[n] = body.nodes[i * 2 + 1] * size;
      goalX[n] = x + restX[n];
      goalY[n] = y + restY[n];
    }
    halfX[b] = (body.cellWidth * size) / 2;
    halfY[b] = (body.cellHeight * size) / 2;
    const batch = 0.6 + 0.8 * hash(b, feel.seed, 11);
    for (let i = 0; i < body.firm.length; i++) {
      const k = cellFrom[b] + i;
      for (let e = 0; e < 4; e++) cell[k * 4 + e] = o + body.cells[i * 4 + e];
      cellK[k] = Math.min(0.9, elastic * body.firm[i] * batch * (0.85 + 0.3 * hash(k, feel.seed, 12)));
      cellB[k] = b;
    }
    const first = skinFrom[b];
    for (let i = 0; i < body.skinBefore.length; i++) {
      const k = first + i;
      owner[k] = b;
      beside[k] = body.skinStep * size;
      before[k] = first + body.skinBefore[i];
      after[k] = first + body.skinAfter[i];
      for (let e = 0; e < 4; e++) {
        const w = body.skinWeight[i * 4 + e];
        dn[k * 4 + e] = o + body.skinNode[i * 4 + e];
        dw[k * 4 + e] = w;
        di[k] += (w * w) / mass[dn[k * 4 + e]];
      }
    }
  });
  const exact = new Float64Array(B); // how firmly every point is put where the type designer had it
  const tall = new Float64Array(B); // how much taller than its rest shape a letter wants to be: the ring after the release
  const friction = 3 + 24 * (1 - feel.bounce) * Math.sqrt(1 - feel.bounce);
  const px = new Float64Array(N);
  const py = new Float64Array(N);
  const X = new Float64Array(D);
  const Y = new Float64Array(D);
  const X0 = new Float64Array(D); // where the skin was when the step began, for friction
  const Y0 = new Float64Array(D);
  const nX = new Float64Array(D);
  const nY = new Float64Array(D);
  const cosB = new Float64Array(B).fill(1);
  const sinB = new Float64Array(B);
  const pairA = new Int32Array(D * 2);
  const pairB = new Int32Array(D * 2);
  let pairs = 0;
  let pairsAt = -1; // step they were found at

  /** Where a skin point is right now. Points share nodes, so moving one moves others: always look again. */
  const locate = (d: number) => {
    const e = d * 4;
    X[d] = px[dn[e]] * dw[e] + px[dn[e + 1]] * dw[e + 1] + px[dn[e + 2]] * dw[e + 2] + px[dn[e + 3]] * dw[e + 3];
    Y[d] = py[dn[e]] * dw[e] + py[dn[e + 1]] * dw[e + 1] + py[dn[e + 2]] * dw[e + 2] + py[dn[e + 3]] * dw[e + 3];
  };
  const shift = (d: number, dx: number, dy: number) => {
    const o = d * 4;
    const k = 1 / di[d];
    for (let e = 0; e < 4; e++) {
      const n = dn[o + e];
      const s = (dw[o + e] / mass[n]) * k;
      px[n] += dx * s;
      py[n] += dy * s;
    }
    X[d] += dx;
    Y[d] += dy;
  };

  function init(): PressState {
    return {
      x: goalX.slice(), y: goalY.slice(), vx: new Float64Array(N), vy: new Float64Array(N),
      slab: room.hover, slabV: 0, slope: 0, taken: false, since: 9, load: 0,
      free: new Float64Array(B).fill(9), ghost: new Uint8Array(B),
      down: false, grip: -1, fx: 0, fy: 0, offset: 0, held: 0,
      patch: new Int32Array(PATCH), patchW: new Float64Array(PATCH), patchX: new Float64Array(PATCH), patchY: new Float64Array(PATCH), step: 0,
    };
  }
  const clone = (s: PressState): PressState => {
    const c = { ...s } as unknown as Record<string, unknown>;
    for (const k in c) { const v = c[k]; if (ArrayBuffer.isView(v)) c[k] = (v as Float64Array).slice(); }
    return c as unknown as PressState;
  };

  /** Distance from a point to one letter: to its skin, or nothing when it is on the ink. */
  const distance = (s: PressState, b: number, x: number, y: number) => {
    let best = 1e3;
    for (let k = cellFrom[b]; k < cellFrom[b + 1]; k++) {
      const a = cell[k * 4], c = cell[k * 4 + 2];
      best = Math.min(best, Math.hypot((s.x[a] + s.x[c]) / 2 - x, (s.y[a] + s.y[c]) / 2 - y) - Math.max(halfX[b], halfY[b]) * 1.2);
    }
    return Math.max(0, best);
  };

  /** Take hold of the foam nearest to the finger. */
  function grab(s: PressState) {
    let best = PRESS_CATCH, who = -1;
    for (let b = 0; b < B; b++) { const q = distance(s, b, s.fx, s.fy); if (q < best) { best = q; who = b; } }
    s.grip = who;
    s.held = 0;
    if (who < 0) return;
    const near: [number, number][] = [];
    for (let n = from[who]; n < from[who + 1]; n++) near.push([Math.hypot(s.x[n] - s.fx, s.y[n] - s.fy), n]);
    near.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    // A handful, not a point: that is what keeps a pull from drawing a spike.
    const reach = Math.max(0.26 * places[who].size, near[Math.min(5, near.length - 1)][0] * 1.35);
    for (const [r, n] of near) {
      if (r >= reach || s.held >= PATCH) break;
      s.patch[s.held] = n;
      const firm = 1 - (r * r) / (reach * reach);
      s.patchW[s.held] = 0.3 * firm * firm * firm;
      s.patchX[s.held] = s.x[n] - s.fx;
      s.patchY[s.held] = s.y[n] - s.fy;
      s.held++;
    }
  }

  /** The finger: where it is, and what happens when it closes and opens. */
  function hand(s: PressState, x: number, y: number, down: boolean, t: number) {
    const [tx, ty] = pick(x, y, t);
    if (down && !s.down) {
      s.fx = tx;
      s.fy = ty;
      if (ty > s.slab + s.slope * tx - 0.05) { s.grip = -2; s.held = 0; s.offset = s.slab - ty; s.taken = true; }
      else grab(s);
    }
    s.down = down;
    if (down) {
      // Pointer events come 60 times a second at best; glide between them.
      const k = 1 - Math.exp(-dt * 60);
      s.fx += (tx - s.fx) * k;
      s.fy += (ty - s.fy) * k;
    } else {
      if (s.grip >= 0) s.free[s.grip] = 0;
      s.grip = -1;
      s.held = 0;
    }
  }

  /** The slab: led by the score until somebody takes it. Down with all the weight in the world, up in an instant. */
  function drive(s: PressState, c: PressCue) {
    const was = s.slab;
    if (!s.taken) {
      s.slab = c.slab < 0 ? room.top + (room.hover - room.top) * -c.slab : room.top + (room.low - room.top) * c.slab;
      s.slope = -Math.tan(c.tilt);
      s.slabV = (s.slab - was) / dt;
    } else {
      const mine = s.grip === -2;
      const goal = mine ? clamp(s.fy + s.offset, room.low - 0.02, room.hover + 0.3) : room.hover;
      const deep = clamp((room.top - s.slab) / (room.top - room.low));
      const want = clamp((goal - s.slab) * (mine ? 26 : 14), -5 / (1 + 7 * deep), mine ? 14 : 26);
      s.slabV += (want - s.slabV) * (1 - Math.exp(-dt * (mine ? 60 : 45)));
      s.slab = Math.max(room.low - 0.02, s.slab + s.slabV * dt);
      s.slope += ((mine ? clamp((s.fx / room.half) * -0.02 * (1 - deep), -0.02, 0.02) : 0) - s.slope) * (1 - Math.exp(-dt * 8));
    }
    const load = clamp((room.top - s.slab) / (room.top - room.low));
    // What the foam remembers of the load fades within a moment: opened slowly it does not jump.
    if (load > 0) { s.since = 0; s.load = Math.max(load, s.load * Math.exp(-dt * 6)); } else s.since = Math.min(9, s.since + dt);
  }

  /** One letter as a whole: gravity, the way home, inner friction. */
  function lead(s: PressState, b: number, c: PressCue, pressed: number) {
    const a0 = from[b], a1 = from[b + 1];
    const mine = s.grip === b;
    if (!mine && s.free[b] < 9) s.free[b] = Math.min(8.9, s.free[b] + dt);
    let cx = 0, cy = 0, vx = 0, vy = 0, gx = 0, gy = 0;
    for (let n = a0; n < a1; n++) { const m = mass[n]; cx += s.x[n] * m; cy += s.y[n] * m; vx += s.vx[n] * m; vy += s.vy[n] * m; gx += goalX[n] * m; gy += goalY[n] * m; }
    const im0 = 1 / heft[b];
    cx *= im0; cy *= im0; vx *= im0; vy *= im0; gx *= im0; gy *= im0;
    let cs = 0, sn = 0, spin = 0, inertia = 0;
    for (let n = a0; n < a1; n++) {
      const m = mass[n], u = s.x[n] - cx, w = s.y[n] - cy, qx = goalX[n] - gx, qy = goalY[n] - gy;
      cs += m * (qx * u + qy * w);
      sn += m * (qx * w - qy * u);
      spin += m * (u * s.vy[n] - w * s.vx[n]);
      inertia += m * (u * u + w * w);
    }
    const angle = Math.atan2(sn, cs);
    spin /= inertia || 1;
    cosB[b] = Math.cos(angle);
    sinB[b] = Math.sin(angle);
    const dx = gx - cx, dy = gy - cy;
    // Pulled out of the row, it finds its way back in front of the others.
    const far = Math.hypot(dx, dy) > 0.34 || Math.abs(angle) > 0.9;
    if (!mine && s.free[b] < 8.9 && far && pressed < 0.2) s.ghost[b] = 1;
    if (mine || Math.hypot(dx, dy) < 0.05 || pressed >= 0.2) s.ghost[b] = 0;
    const ghost = s.ghost[b] > 0;
    // Under load nobody is led anywhere; afterwards the way home gets firmer by and by.
    const after = Math.min(s.since, s.free[b]);
    const will = mine || pressed > 0 ? 0 : (ghost ? 1 : s.taken || s.free[b] < 8.9 ? 1 : c.guide) * smooth(0.02, 0.75, after);
    const lift = will * GRAVITY;
    const turn = will * clamp(-angle * 500 - spin * 30, -400, 400);
    const kx = will * clamp(dx * 230 - vx * 20, -60, 60);
    const ky = will * clamp(dy * 230 - vy * 20, -60, 60) - GRAVITY + lift;
    // Foam eats its own waves: the squeeze is damped hard, the release much less.
    const slow = Math.exp(-dt * (friction + will * 7));
    // Oil, not springs: while the slab leads, everything creeps.
    if (pressed > 0) { const calm = Math.exp(-dt * 110); for (let n = a0; n < a1; n++) { s.vx[n] *= calm; s.vy[n] *= calm; } vx *= calm; vy *= calm; spin *= calm; }
    exact[b] = will * smooth(0.55, 1.5, after) * 0.06;
    for (let n = a0; n < a1; n++) {
      const u = s.x[n] - cx, w = s.y[n] - cy;
      const rx = vx - spin * w, ry = vy + spin * u;
      s.vx[n] = rx + (s.vx[n] - rx) * slow + (kx - turn * w) * dt;
      s.vy[n] = ry + (s.vy[n] - ry) * slow + (ky + turn * u) * dt;
    }
  }

  /** The foam itself: every cell towards its rest shape and its rest area. */
  function knead(up: boolean) {
    for (let j = 0; j < C; j++) {
      const k = up ? j : C - 1 - j;
      const o = k * 4, b = cellB[k];
      const hx = halfX[b], hy = halfY[b];
      const ex = 0.25 / hx, ey = 0.25 / hy;
      const n0 = cell[o], n1 = cell[o + 1], n2 = cell[o + 2], n3 = cell[o + 3];
      const x0 = px[n0], x1 = px[n1], x2 = px[n2], x3 = px[n3], y0 = py[n0], y1 = py[n1], y2 = py[n2], y3 = py[n3];
      // Deformation of the cell: F takes the rest rectangle to where it is now.
      const f0 = (x1 + x2 - x0 - x3) * ex, f1 = (x2 + x3 - x0 - x1) * ey;
      const f2 = (y1 + y2 - y0 - y3) * ex, f3 = (y2 + y3 - y0 - y1) * ey;
      // Nearest rotation, always a proper one: a cell inside out is told to turn back, not to stay.
      let co = f0 + f3, si = f2 - f1;
      const r = Math.sqrt(co * co + si * si);
      if (r > 0.12) { co /= r; si /= r; } else { co = cosB[b]; si = sinB[b]; }
      // F = R S. S is the stretch, symmetric.
      let sa = co * f0 + si * f2, sb = 0.5 * (co * f1 + si * f3 - si * f0 + co * f2), sd = co * f3 - si * f1;
      const wa = sa, wb = sb, wd = sd;
      // The further it is bent the harder it gets, so the squeeze spreads instead of folding one place flat.
      const strain = (1 - sa) * (1 - sa) + 2 * sb * sb + (1 - sd) * (1 - sd);
      const e = Math.min(0.8, cellK[k] * (1 + 5 * strain));
      sa += (1 - 0.45 * tall[b] - sa) * e; sb -= sb * e; sd += (1 + tall[b] - sd) * e;
      // Little of it can escape: what is lost in height comes out at the sides, the rest towards the camera.
      const area = sa * sd - sb * sb;
      if (area > 0.05) { const z = 1 + (area < 1 ? 0.16 + 0.5 * (1 - area) : 0.12) * (1 / Math.sqrt(area) - 1); sa *= z; sb *= z; sd *= z; }
      const mid = (sa + sd) / 2, off = (sa - sd) / 2, dev = Math.sqrt(off * off + sb * sb);
      const hi = Math.min(STRETCH, mid + dev), lo = Math.max(SQUEEZE, mid - dev);
      if (hi < mid + dev || lo > mid - dev) {
        const m2 = (hi + Math.min(lo, hi)) / 2, z = dev > 1e-9 ? Math.max(0, hi - lo) / 2 / dev : 0;
        sa = m2 + (sa - mid) * z; sd = m2 + (sd - mid) * z; sb *= z;
      }
      const ga = sa - wa, gb = sb - wb, gd = sd - wd;
      // The pattern no stretch can describe (a trapezoid): bending. A little of it is taken back too.
      const tx = (x0 - x1 + x2 - x3) * 0.25 * e * 0.8, ty = (y0 - y1 + y2 - y3) * 0.25 * e * 0.8;
      const ax = (co * ga - si * gb) * hx, ay = (si * ga + co * gb) * hx, vx = (co * gb - si * gd) * hy, vy = (si * gb + co * gd) * hy;
      px[n0] = x0 - ax - vx - tx; py[n0] = y0 - ay - vy - ty;
      px[n1] = x1 + ax - vx + tx; py[n1] = y1 + ay - vy + ty;
      px[n2] = x2 + ax + vx - tx; py[n2] = y2 + ay + vy - ty;
      px[n3] = x3 - ax + vx + tx; py[n3] = y3 - ay + vy + ty;
    }
  }

  /* ---- who is next to whom: looked up every fourth step ---- */
  const cellsAcross = Math.max(1, Math.ceil((room.half * 2) / NEAR));
  const bins = new Map<number, number[]>();
  function neighbours(s: PressState) {
    pairs = 0;
    for (const list of bins.values()) list.length = 0;
    const slot = (x: number, y: number) => (Math.floor(y / NEAR) + 64) * (cellsAcross + 256) + Math.floor((x + room.half) / NEAR) + 128;
    for (let d = 0; d < D; d++) {
      if (s.ghost[owner[d]]) continue;
      const k = slot(X[d], Y[d]);
      const list = bins.get(k);
      if (list) list.push(d); else bins.set(k, [d]);
    }
    for (let d = 0; d < D; d++) {
      const b = owner[d];
      if (s.ghost[b]) continue;
      const { facing, skinBefore } = places[b].body, first = skinFrom[b], S = skinBefore.length;
      let best = NEAR * NEAR, who = -1;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const list = bins.get(slot(X[d] + i * NEAR, Y[d] + j * NEAR));
          if (!list) continue;
          for (let q = 0; q < list.length; q++) {
            const e = list[q];
            if (owner[e] === b && !facing[(d - first) * S + e - first]) continue;
            if (nX[d] * nX[e] + nY[d] * nY[e] > -0.15) continue;
            const u = X[d] - X[e], v = Y[d] - Y[e], l = u * u + v * v;
            // Behind somebody's outline, but not right behind it: that is the far side of something else.
            if (l < best && (u * nX[e] + v * nY[e] >= 0 || Math.abs(v * nX[e] - u * nY[e]) < beside[d])) { best = l; who = e; }
          }
        }
      }
      if (who >= 0) { pairA[pairs] = d; pairB[pairs++] = who; }
    }
  }

  /** Skin against skin: a point may not go behind the outline it faces. */
  function touch() {
    for (let k = 0; k < pairs; k++) {
      const d = pairA[k], e = pairB[k];
      const nx = nX[e], ny = nY[e];
      locate(d);
      locate(e);
      const dx = X[d] - X[e], dy = Y[d] - Y[e];
      const gap = dx * nx + dy * ny;
      if (gap >= 0 || gap < -DEEP) continue;
      const slide = Math.abs(dy * nx - dx * ny);
      if (slide > beside[d]) continue;
      const push = Math.min(0.015, -gap);
      const share = di[d] / (di[d] + di[e]);
      shift(d, nx * push * share, ny * push * share);
      shift(e, -nx * push * (1 - share), -ny * push * (1 - share));
      // Foam on foam hardly slides.
      const slip = (X[d] - X0[d] - X[e] + X0[e]) * -ny + (Y[d] - Y0[d] - Y[e] + Y0[e]) * nx;
      const f = clamp(slip, -push * 0.7, push * 0.7) * 0.5;
      shift(d, ny * f * share, -nx * f * share);
      shift(e, -ny * f * (1 - share), nx * f * (1 - share));
    }
  }

  /** Floor, walls and slab: these never give. */
  function walls(s: PressState, grip: number) {
    for (let d = 0; d < D; d++) {
      locate(d);
      const x = X[d];
      const roof = s.slab + s.slope * x;
      const deep = Math.max(-Y[d], Y[d] - roof);
      if (deep > 0) {
        const low = Y[d] < 0 && !(Y[d] > roof);
        // Steel on foam: it sticks until it is dragged.
        const drag = clamp(X0[d] - x, -deep * 1.2 - grip, deep * 1.2 + grip) * 0.8;
        shift(d, drag, low ? -Y[d] : roof - Y[d]);
      }
      if (s.ghost[owner[d]]) continue;
      if (X[d] < -room.half) shift(d, -room.half - X[d], 0);
      else if (X[d] > room.half) shift(d, room.half - X[d], 0);
    }
  }

  function advance(s: PressState, t: number, input: InputTrack) {
    const c = cue(t);
    const q = input.at(t);
    if ((q.down && q.over) || s.down) hand(s, q.x, q.y, q.down, t);
    drive(s, c);
    s.step++;
    const pressed = clamp((room.top + 0.02 - s.slab) / (room.top - room.low));
    // Nothing touches it and nothing moves: a word at rest costs nothing.
    if (s.since >= 1.9 && !pressed && !s.down && s.slab > room.top + 0.03) {
      let calm = true;
      for (let b = 0; b < B; b++) if (s.free[b] < 1.9 || s.ghost[b]) calm = false;
      if (calm) { if (s.vx.some((v) => v !== 0)) { s.x.set(goalX); s.y.set(goalY); s.vx.fill(0); s.vy.fill(0); } pairsAt = -1; return; }
    }
    for (let b = 0; b < B; b++) lead(s, b, c, pressed);
    px.set(s.x);
    py.set(s.y);
    for (let d = 0; d < D; d++) { locate(d); X0[d] = X[d]; Y0[d] = Y[d]; }
    for (let d = 0; d < D; d++) {
      const a = before[d], e = after[d];
      const u = X[e] - X[a], v = Y[e] - Y[a], l = 1 / (Math.sqrt(u * u + v * v) + 1e-9);
      nX[d] = v * l;
      nY[d] = -u * l;
    }
    for (let b = 0; b < B; b++) {
      const beat = 19 * (0.88 + 0.24 * hash(b, feel.seed, 13));
      tall[b] = pressed > 0 || s.since > 1.5 ? 0 : s.load * 0.36 * feel.bounce * Math.exp(-s.since * 5.5) * Math.sin(s.since * beat);
    }
    if ((s.step - 1) % 4 === 0 || pairsAt < 0) { neighbours(s); pairsAt = s.step; }
    for (let n = 0; n < N; n++) { px[n] += s.vx[n] * dt; py[n] += s.vy[n] * dt; }
    if (pressed > 0) {
      // The back of the slot holds on to the foam a little: it is squeezed flat rather than sent snaking.
      const flat = Math.min(1, s.slab / room.top), hold = 0.08;
      for (let n = 0; n < N; n++) { px[n] += (goalX[n] - px[n]) * hold; py[n] += (goalY[n] * flat - py[n]) * hold; }
    }
    const rounds = pressed > 0 ? 6 : 2;
    for (let i = 0; i < rounds; i++) {
      knead(((s.step + i) & 1) > 0);
      for (let k = 0; k < s.held; k++) {
        const n = s.patch[k], w = s.patchW[k];
        px[n] += (s.fx + s.patchX[k] - px[n]) * w;
        py[n] += (s.fy + s.patchY[k] - py[n]) * w;
      }
      touch();
      walls(s, pressed > 0 ? 0.0004 : 0);
    }
    for (let b = 0; b < B; b++) if (exact[b] > 0) for (let n = from[b]; n < from[b + 1]; n++) { px[n] += (goalX[n] - px[n]) * exact[b]; py[n] += (goalY[n] - py[n]) * exact[b]; }
    const top = (pressed > 0 ? 3 + Math.abs(s.slabV) : 22) * dt;
    for (let n = 0; n < N; n++) {
      let dx = px[n] - s.x[n], dy = py[n] - s.y[n];
      const l = Math.sqrt(dx * dx + dy * dy);
      if (l > top) { dx *= top / l; dy *= top / l; }
      s.vx[n] = dx / dt;
      s.vy[n] = dy / dt;
      s.x[n] += dx;
      s.y[n] += dy;
    }
  }

  const reach = (s: PressState, x: number, y: number) => {
    let best = 1e3;
    for (let b = 0; b < B; b++) best = Math.min(best, distance(s, b, x, y));
    return best;
  };
  return { nodes: N, from, restX, restY, reach, init, clone, advance };
}

const STRETCH = 2.6;
const SQUEEZE = 0.3;
