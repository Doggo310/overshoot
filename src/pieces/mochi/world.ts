import { clamp, hash, smooth, type InputTrack } from '../../core';
import type { MochiBody } from './body';

/**
 * Soft bodies in a plane: springs and area-keeping cells solved with small-step XPBD, one pass per
 * 1/240 s. Bodies touch through skin discs, stick to each other and to a floor that is itself a
 * springy board, so a heavy landing travels sideways and makes the neighbours hop.
 * Units: em and seconds. Angles are counter-clockwise.
 */
export const MOCHI_DT = 1 / 240;
export const MOCHI_DUST = 220;
const BOARD = 28;
const PATCH = 20;

export interface MochiPlace {
  body: MochiBody;
  size: number;
  /** Where the middle of its underside belongs once it can be read. */
  x: number;
  y: number;
  /** Nothing underneath it there: the guide has to carry it (一, 、, quotes). */
  floats: boolean;
  heavy: number;
  /** Rows beneath it. Upper rows start higher up, so there is something to land on when they arrive. */
  row: number;
  /** Arrival order, 0 first. */
  rank: number;
}
export interface MochiFeel {
  softness: number;
  bounce: number;
  gravity: number;
  stickiness: number;
  flour: number;
  seed: number;
}
/** What the score says at one moment. */
export interface MochiCue {
  /** 1 = still held above the stage, per arrival rank. */
  held(rank: number): number;
  guide: number;
  breath: number;
  /** Radians, positive = the right side goes down. */
  tilt: number;
}
export interface MochiState {
  /** Set apart so a renderer can extrapolate inside a step. */
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  /** Floor board: height and speed. */
  h: Float64Array;
  hv: Float64Array;
  /** Where each skin disc is stuck to the floor, NaN = nowhere. */
  stuck: Float64Array;
  /** Per body: seconds since it first touched something (-1 = not yet), seconds since a finger let go. */
  landed: Float64Array;
  free: Float64Array;
  /** Finger: down, body, smoothed position, then the nodes it holds. */
  down: boolean;
  grip: number;
  fx: number;
  fy: number;
  held: number;
  patch: Int32Array;
  patchW: Float64Array;
  patchX: Float64Array;
  patchY: Float64Array;
  /** Flour in the air: x y z, velocity x y z, age, size. */
  dust: Float64Array;
  next: number;
  step: number;
}

export interface MochiWorld {
  nodes: number;
  /** First node of every body, plus the end. */
  from: Int32Array;
  restX: Float64Array;
  restY: Float64Array;
  init(): MochiState;
  clone(s: MochiState): MochiState;
  advance(s: MochiState, t: number, input: InputTrack): void;
}

export function mochiWorld(
  places: readonly MochiPlace[],
  feel: MochiFeel,
  room: { half: number; top: number },
  cue: (t: number) => MochiCue,
  pick: (x: number, y: number, t: number) => [number, number],
): MochiWorld {
  const dt = MOCHI_DT;
  const B = places.length;
  const from = new Int32Array(B + 1);
  const discFrom = new Int32Array(B + 1);
  const springFrom = new Int32Array(B + 1);
  const cellFrom = new Int32Array(B + 1);
  places.forEach(({ body }, b) => {
    from[b + 1] = from[b] + body.mass.length;
    discFrom[b + 1] = discFrom[b] + body.discRadius.length;
    springFrom[b + 1] = springFrom[b] + body.length.length;
    cellFrom[b + 1] = cellFrom[b] + body.area.length;
  });
  const N = from[B];
  const D = discFrom[B];
  const mass = new Float64Array(N);
  const im = new Float64Array(N);
  const qx = new Float64Array(N); // rest shape around its own centre of mass
  const qy = new Float64Array(N);
  const restX = new Float64Array(N);
  const restY = new Float64Array(N);
  const heft = new Float64Array(B);
  const goalX = new Float64Array(B);
  const goalY = new Float64Array(B);
  const inertia = new Float64Array(B);
  const sa = new Int32Array(springFrom[B]);
  const sb = new Int32Array(springFrom[B]);
  const sl = new Float64Array(springFrom[B]);
  const sk = new Float64Array(springFrom[B]);
  const cell = new Int32Array(cellFrom[B] * 4);
  const cellArea = new Float64Array(cellFrom[B]);
  const dn = new Int32Array(D * 4);
  const dw = new Float64Array(D * 4);
  const dr = new Float64Array(D);
  const di = new Float64Array(D); // how easily the disc moves: Σ w² / m
  const stiffness = 17000 * 0.11 ** feel.softness;
  places.forEach(({ body, size, x, y, heavy }, b) => {
    const o = from[b];
    let m = 0, cx = 0, cy = 0;
    for (let i = 0; i < body.mass.length; i++) {
      const n = o + i;
      mass[n] = body.mass[i] * heavy;
      im[n] = 1 / mass[n];
      restX[n] = body.nodes[i * 2] * size;
      restY[n] = body.nodes[i * 2 + 1] * size;
      m += mass[n]; cx += restX[n] * mass[n]; cy += restY[n] * mass[n];
    }
    cx /= m; cy /= m;
    heft[b] = m;
    goalX[b] = x + cx;
    goalY[b] = y + cy;
    for (let n = o; n < from[b + 1]; n++) { qx[n] = restX[n] - cx; qy[n] = restY[n] - cy; inertia[b] += mass[n] * (qx[n] ** 2 + qy[n] ** 2); }
    for (let i = 0; i < body.length.length; i++) {
      const k = springFrom[b] + i;
      sa[k] = o + body.springs[i * 2];
      sb[k] = o + body.springs[i * 2 + 1];
      sl[k] = body.length[i] * size;
      sk[k] = 1 / (stiffness * body.stiff[i] * heavy * dt * dt);
    }
    for (let i = 0; i < body.area.length; i++) {
      const k = cellFrom[b] + i;
      for (let e = 0; e < 4; e++) cell[k * 4 + e] = o + body.cells[i * 4 + e];
      cellArea[k] = body.area[i] * size * size;
    }
    for (let i = 0; i < body.discRadius.length; i++) {
      const k = discFrom[b] + i;
      dr[k] = body.discRadius[i] * size;
      for (let e = 0; e < 4; e++) {
        dn[k * 4 + e] = o + body.discNode[i * 4 + e];
        dw[k * 4 + e] = body.discWeight[i * 4 + e];
        di[k] += dw[k * 4 + e] ** 2 * im[dn[k * 4 + e]];
      }
    }
  });
  // The softer the dough and the stronger gravity, the more of its weight the guide takes, or it could not stand.
  const support = Math.max(0.35, 1 - (0.5 * stiffness * 20) / (5600 * feel.gravity));
  const px = new Float64Array(N);
  const py = new Float64Array(N);
  const X = new Float64Array(D);
  const Y = new Float64Array(D);
  const box = new Float64Array(B * 4);
  const active = new Uint8Array(B);
  const midX = new Float64Array(B);
  const midY = new Float64Array(B);
  const lost = new Uint8Array(B);
  const listA = new Int32Array(96);
  const listB = new Int32Array(96);

  const g = feel.gravity;
  const calm = 1.6 + 15 * (1 - feel.bounce) ** 1.5;
  const viscous = 0.9 + 2.6 * (1 - feel.bounce);
  const span = room.half + 1.5;
  const cellW = (span * 2) / (BOARD - 1);
  const boardMass = 34 - 22 * feel.bounce;
  const tack = feel.stickiness;

  /** Where a disc is right now. Discs share nodes, so moving one moves others: always look again. */
  const locate = (d: number) => {
    const e = d * 4;
    X[d] = px[dn[e]] * dw[e] + px[dn[e + 1]] * dw[e + 1] + px[dn[e + 2]] * dw[e + 2] + px[dn[e + 3]] * dw[e + 3];
    Y[d] = py[dn[e]] * dw[e] + py[dn[e + 1]] * dw[e + 1] + py[dn[e + 2]] * dw[e + 2] + py[dn[e + 3]] * dw[e + 3];
  };
  const spread = (d: number, dx: number, dy: number) => {
    const o = d * 4;
    const k = 1 / di[d];
    for (let e = 0; e < 4; e++) {
      const n = dn[o + e];
      const s = dw[o + e] * im[n] * k;
      px[n] += dx * s;
      py[n] += dy * s;
    }
    X[d] += dx;
    Y[d] += dy;
  };

  const puff = (s: MochiState, x: number, y: number, speed: number, key: number) => {
    const amount = Math.min(5, Math.round(speed * 0.5 * feel.flour));
    for (let k = 0; k < amount; k++) {
      const o = s.next * 8;
      s.next = (s.next + 1) % MOCHI_DUST;
      const a = hash(s.step, key, k) * 2 - 1;
      const c = hash(s.step, key, k + 40);
      const z = hash(s.step, key, k + 80) * 2 - 1;
      s.dust[o] = x + a * 0.06;
      s.dust[o + 1] = y + 0.015;
      s.dust[o + 2] = z * 0.12;
      s.dust[o + 3] = a * speed * 0.42;
      s.dust[o + 4] = (0.1 + 0.34 * c * c) * speed * (1 - 0.6 * Math.abs(a));
      s.dust[o + 5] = z * speed * 0.3;
      s.dust[o + 6] = 0;
      s.dust[o + 7] = 0.5 + hash(s.step, key, k + 120);
    }
  };

  function init(): MochiState {
    const s: MochiState = {
      x: new Float64Array(N), y: new Float64Array(N), vx: new Float64Array(N), vy: new Float64Array(N),
      h: new Float64Array(BOARD), hv: new Float64Array(BOARD),
      stuck: new Float64Array(D).fill(NaN), landed: new Float64Array(B).fill(-1), free: new Float64Array(B).fill(9),
      down: false, grip: -1, fx: 0, fy: 0, held: 0,
      patch: new Int32Array(PATCH), patchW: new Float64Array(PATCH), patchX: new Float64Array(PATCH), patchY: new Float64Array(PATCH),
      dust: new Float64Array(MOCHI_DUST * 8).fill(9), next: 0, step: 0,
    };
    places.forEach((p, b) => {
      // Each letter waits above the frame, a little askew, already on its way down.
      const last = p.rank === B - 1 && B > 1;
      const turn = (hash(b, feel.seed, 1) - 0.5) * (last ? 0.35 : 1.1);
      const c = Math.cos(turn), q = Math.sin(turn);
      const cx = goalX[b] + (hash(b, feel.seed, 2) - 0.5) * 0.18;
      const cy = room.top + p.body.height * p.size * 0.75 + 0.25 + p.row * 2.6;
      const w = (hash(b, feel.seed, 4) - 0.5) * 2.4;
      const fall = (last ? 4.2 : 2.6 + 1.4 * hash(b, feel.seed, 5)) * Math.sqrt(g / 20);
      for (let n = from[b]; n < from[b + 1]; n++) {
        const X0 = qx[n] * c - qy[n] * q, Y0 = qx[n] * q + qy[n] * c;
        s.x[n] = cx + X0;
        s.y[n] = cy + Y0;
        s.vx[n] = -w * Y0;
        s.vy[n] = -fall + w * X0;
      }
    });
    return s;
  }

  const clone = (s: MochiState): MochiState => ({
    ...s, x: s.x.slice(), y: s.y.slice(), vx: s.vx.slice(), vy: s.vy.slice(), h: s.h.slice(), hv: s.hv.slice(),
    stuck: s.stuck.slice(), landed: s.landed.slice(), free: s.free.slice(),
    patch: s.patch.slice(), patchW: s.patchW.slice(), patchX: s.patchX.slice(), patchY: s.patchY.slice(), dust: s.dust.slice(),
  });

  /** Take hold of the dough nearest to the finger. */
  function grab(s: MochiState) {
    let best = 0.34, who = -1;
    for (let b = 0; b < B; b++) {
      if (!active[b]) continue;
      for (let d = discFrom[b]; d < discFrom[b + 1]; d++) {
        let x = 0, y = 0;
        for (let e = d * 4; e < d * 4 + 4; e++) { x += s.x[dn[e]] * dw[e]; y += s.y[dn[e]] * dw[e]; }
        const q = Math.hypot(x - s.fx, y - s.fy) - dr[d];
        if (q < best) { best = q; who = b; }
      }
    }
    s.grip = who;
    s.held = 0;
    if (who < 0) {
      // Nothing there: tap the board instead, and everybody standing on it feels it.
      const k = clamp((s.fx + span) / cellW, 1, BOARD - 2);
      for (let i = 0; i < BOARD; i++) s.hv[i] -= 5.5 * Math.exp(-((i - k) ** 2) / 4);
      return;
    }
    const near: [number, number][] = [];
    for (let n = from[who]; n < from[who + 1]; n++) near.push([Math.hypot(s.x[n] - s.fx, s.y[n] - s.fy), n]);
    near.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const reach = Math.max(0.3 * places[who].size, near[Math.min(2, near.length - 1)][0] * 1.4);
    for (const [r, n] of near) {
      if (r >= reach || s.held >= PATCH) break;
      const w = (1 - (r / reach) ** 2) ** 2;
      s.patch[s.held] = n;
      s.patchW[s.held] = w;
      // Fingers pinch: what they hold gathers a little.
      s.patchX[s.held] = (s.x[n] - s.fx) * 0.78;
      s.patchY[s.held] = (s.y[n] - s.fy) * 0.78;
      s.held++;
    }
  }

  function advance(s: MochiState, t: number, input: InputTrack) {
    const c = cue(t);
    const gx = Math.sin(c.tilt) * g;
    const gy = -Math.cos(c.tilt) * g;
    const level = 1 - smooth(0.03, 0.2, Math.abs(c.tilt));
    s.step++;

    /* ---- finger ---- */
    const q = input.at(t);
    if (q.down || s.down) {
      const [tx, ty] = pick(q.x, q.y, t);
      if (q.down && !s.down) { s.fx = tx; s.fy = Math.max(0.03, ty); s.down = true; grab(s); }
      // Pointer events come 60 times a second at best; glide between them.
      const k = 1 - Math.exp(-dt * 70);
      s.fx += (tx - s.fx) * k;
      s.fy += (Math.max(0.03, ty) - s.fy) * k;
      if (!q.down) { if (s.grip >= 0) s.free[s.grip] = 0; s.down = false; s.grip = -1; s.held = 0; }
    }

    /* ---- each body as a whole: gravity, guidance, inner friction ---- */
    for (let b = 0; b < B; b++) {
      const p = places[b];
      active[b] = c.held(p.rank) > 0.5 && s.landed[b] < 0 ? 0 : 1;
      if (!active[b]) continue;
      const a0 = from[b], a1 = from[b + 1];
      if (s.landed[b] >= 0) s.landed[b] += dt;
      if (s.grip !== b) s.free[b] += dt;
      let cx = 0, cy = 0, vx = 0, vy = 0;
      for (let n = a0; n < a1; n++) { const m = mass[n]; cx += s.x[n] * m; cy += s.y[n] * m; vx += s.vx[n] * m; vy += s.vy[n] * m; }
      const im0 = 1 / heft[b];
      cx *= im0; cy *= im0; vx *= im0; vy *= im0;
      midX[b] = cx;
      midY[b] = cy;
      let cs = 0, sn = 0, spin = 0, wide = 0;
      for (let n = a0; n < a1; n++) {
        const m = mass[n], X0 = s.x[n] - cx, Y0 = s.y[n] - cy;
        cs += m * (qx[n] * X0 + qy[n] * Y0);
        sn += m * (qx[n] * Y0 - qy[n] * X0);
        spin += m * (X0 * s.vy[n] - Y0 * s.vx[n]);
        wide += m * (X0 * X0 + Y0 * Y0);
      }
      const angle = Math.atan2(sn, cs);
      spin /= wide || 1;
      const cos = Math.cos(angle), sin = Math.sin(angle);

      // The guide: a hand that is never strong, but never gives up.
      const awake = s.landed[b] < 0 ? 0 : smooth(0.02, 0.7, s.landed[b]);
      const mine = s.grip === b ? 0.35 : 0.15 + 0.85 * smooth(0.1, 0.9, s.free[b]);
      const will = c.guide * awake * mine;
      const dx = goalX[b] - cx;
      // Too far from home with neighbours in between: go over them, not through them.
      const over = s.grip === b ? 0 : smooth(0.3, 0.75, Math.abs(dx)) * 1.15;
      const dy = goalY[b] + over - cy;
      // Still blocked after a while (thrown under the others): slip past behind them, there is depth to spare.
      lost[b] = +(c.guide > 0.6 && s.landed[b] > 1 && s.free[b] > 1.6 && s.grip !== b && Math.hypot(dx, goalY[b] - cy) > 0.42);
      const carried = Math.max(p.floats ? 1 : 0, over > 0.05 ? 1 : 0, support, p.y > 0.05 ? 0.75 : 0);
      let ax = will * (clamp(dx * 150, -60, 60) - vx * 12);
      let ay = will * (clamp(dy * (over || p.floats ? 80 : 34), -30, 34) - vy * (over || p.floats ? 11 : 3.5) + g * carried);
      const turn = will * (clamp(-angle * 300, -330, 330) - spin * 17);
      ax += gx;
      ay += gy;
      const keep = Math.exp(-calm * (s.grip === b ? 1.7 : p.heavy > 2 ? 2 : 1) * dt);
      // The whole letter remembers its shape: faintly, but more and more the further it is crushed.
      const crushed = Math.max(0, 0.78 - Math.sqrt(cs * cs + sn * sn) / inertia[b]);
      const memory = 170 * (1.25 - feel.softness) * (1 + 14 * crushed + (s.grip === b ? 0 : 3 * will)) * dt;
      const astray = s.grip === b ? 0 : 60 * will; // a foot folded under itself finds its way out
      for (let n = a0; n < a1; n++) {
        const X0 = s.x[n] - cx, Y0 = s.y[n] - cy;
        const rx = vx - spin * Y0, ry = vy + spin * X0;
        const mx = qx[n] * cos - qy[n] * sin - X0, my = qx[n] * sin + qy[n] * cos - Y0;
        const back = memory * (1 + astray * (mx * mx + my * my));
        s.vx[n] = rx + (s.vx[n] - rx) * keep + (ax - turn * Y0) * dt + mx * back;
        s.vy[n] = ry + (s.vy[n] - ry) * keep + (ay + turn * X0) * dt + my * back;
      }
    }

    /* ---- predict ---- */
    for (let b = 0; b < B; b++) {
      const go = active[b] ? dt : 0;
      for (let n = from[b]; n < from[b + 1]; n++) { px[n] = s.x[n] + s.vx[n] * go; py[n] = s.y[n] + s.vy[n] * go; }
    }

    /* ---- dough ---- */
    for (let b = 0; b < B; b++) {
      if (!active[b]) continue;
      const thick = places[b].heavy > 2 ? viscous * 2.5 : viscous; // the heavy one lands with a thud, not a bounce
      const swell = 1 + c.breath * 0.011 * Math.sin(t * 2.1 + b * 1.7);
      for (let k = springFrom[b]; k < springFrom[b + 1]; k++) {
        const i = sa[k], j = sb[k];
        const dx = px[j] - px[i], dy = py[j] - py[i];
        const len = Math.sqrt(dx * dx + dy * dy) + 1e-9;
        const rest = sl[k] * swell;
        const w = im[i] + im[j];
        // Beyond these limits dough stops being elastic and simply will not go further.
        const hard = len > rest * 2.7 || len < rest * 0.4;
        const want = len > rest * 2.7 ? rest * 2.7 : len < rest * 0.4 ? rest * 0.4 : rest;
        // Dough is viscous: neighbours resist moving relative to each other, which also keeps contacts quiet.
        const flow = ((dx - s.x[j] + s.x[i]) * dx + (dy - s.y[j] + s.y[i]) * dy) / len;
        const f = hard ? (len - want) / (len * w) : (len - want + thick * flow) / (len * ((1 + thick) * w + (len > want ? sk[k] * 2.6 : sk[k]))); // gives more when pulled than when pressed
        const mx = dx * f, my = dy * f;
        px[i] += mx * im[i]; py[i] += my * im[i];
        px[j] -= mx * im[j]; py[j] -= my * im[j];
      }
      const puffed = swell * swell;
      for (let k = cellFrom[b]; k < cellFrom[b + 1]; k++) {
        const o = k * 4;
        const n0 = cell[o], n1 = cell[o + 1], n2 = cell[o + 2], n3 = cell[o + 3];
        // Shoelace over the diagonals; its gradient is the opposite diagonal turned a quarter.
        const ex = px[n2] - px[n0], ey = py[n2] - py[n0], fx = px[n3] - px[n1], fy = py[n3] - py[n1];
        const miss = 0.5 * (ex * fy - ey * fx) - cellArea[k] * puffed;
        const e2 = (ex * ex + ey * ey) * 0.25, f2 = (fx * fx + fy * fy) * 0.25;
        const w = f2 * (im[n0] + im[n2]) + e2 * (im[n1] + im[n3]);
        const l = (0.5 * miss) / (w + cellArea[k] * 0.02);
        const lim = clamp(l, -0.2, 0.2) * 0.8;
        px[n0] += lim * fy * im[n0]; py[n0] -= lim * fx * im[n0];
        px[n2] -= lim * fy * im[n2]; py[n2] += lim * fx * im[n2];
        px[n1] -= lim * ey * im[n1]; py[n1] += lim * ex * im[n1];
        px[n3] += lim * ey * im[n3]; py[n3] -= lim * ex * im[n3];
      }
    }

    /* ---- finger holds its patch ---- */
    for (let k = 0; k < s.held; k++) {
      const n = s.patch[k];
      const w = s.patchW[k] * 0.55;
      px[n] += (s.fx + s.patchX[k] - px[n]) * w;
      py[n] += (s.fy + s.patchY[k] - py[n]) * w;
    }

    /* ---- skin ---- */
    const glue = (s.grip < 0 ? 0.05 : 0.09) * tack;
    for (let b = 0; b < B; b++) {
      const o = b * 4;
      box[o] = box[o + 1] = 1e9;
      box[o + 2] = box[o + 3] = -1e9;
      if (!active[b]) continue;
      for (let d = discFrom[b]; d < discFrom[b + 1]; d++) {
        locate(d);
        const x = X[d], y = Y[d];
        const r = dr[d] + glue;
        if (x - r < box[o]) box[o] = x - r;
        if (y - r < box[o + 1]) box[o + 1] = y - r;
        if (x + r > box[o + 2]) box[o + 2] = x + r;
        if (y + r > box[o + 3]) box[o + 3] = y + r;
      }
    }
    for (let a = 0; a < B; a++) {
      for (let b = a + 1; b < B; b++) {
        if (lost[a] || lost[b]) continue;
        const x0 = Math.max(box[a * 4], box[b * 4]), x1 = Math.min(box[a * 4 + 2], box[b * 4 + 2]);
        if (x0 >= x1) continue;
        const y0 = Math.max(box[a * 4 + 1], box[b * 4 + 1]), y1 = Math.min(box[a * 4 + 3], box[b * 4 + 3]);
        if (y0 >= y1) continue;
        // Only discs inside the shared box can meet; usually a handful of each.
        let na = 0, nb = 0;
        for (let d = discFrom[a]; d < discFrom[a + 1] && na < 96; d++) { const r = dr[d] + glue; if (X[d] + r > x0 && X[d] - r < x1 && Y[d] + r > y0 && Y[d] - r < y1) listA[na++] = d; }
        for (let d = discFrom[b]; d < discFrom[b + 1] && nb < 96; d++) { const r = dr[d] + glue; if (X[d] + r > x0 && X[d] - r < x1 && Y[d] + r > y0 && Y[d] - r < y1) listB[nb++] = d; }
        let met = false;
        // Tangled letters push apart along the line between them, not disc by disc, or they would lock.
        let deep = 0;
        for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) { const r = (dr[listA[i]] + dr[listB[j]]) * 0.55; if ((X[listB[j]] - X[listA[i]]) ** 2 + (Y[listB[j]] - Y[listA[i]]) ** 2 < r * r) deep++; }
        for (let i = 0; i < na; i++) {
          const d = listA[i];
          for (let j = 0; j < nb; j++) {
            const e = listB[j];
            const r = dr[d] + dr[e];
            let dx = X[e] - X[d], dy = Y[e] - Y[d];
            if (dx * dx + dy * dy >= (r + glue) * (r + glue)) continue;
            locate(d);
            locate(e);
            dx = X[e] - X[d];
            dy = Y[e] - Y[d];
            const l2 = dx * dx + dy * dy;
            if (l2 >= (r + glue) * (r + glue)) continue;
            const l = Math.sqrt(l2) + 1e-9;
            let nxv = dx / l, nyv = dy / l;
            const gap = l - r;
            if (deep > 1 || l < r * 0.45) {
              const ox = midX[b] - midX[a], oy = midY[b] - midY[a], ol = Math.hypot(ox, oy) + 1e-9;
              nxv = ox / ol;
              nyv = oy / ol;
            }
            const share = di[d] / (di[d] + di[e]);
            if (gap < 0) {
              met = true;
              const push = -gap * 0.75;
              spread(d, -nxv * push * share, -nyv * push * share);
              spread(e, nxv * push * (1 - share), nyv * push * (1 - share));
              // Sideways: skin drags skin.
              let ux = 0, uy = 0;
              for (let k = 0; k < 4; k++) {
                const n = dn[d * 4 + k], m = dn[e * 4 + k];
                ux += (px[m] - s.x[m]) * dw[e * 4 + k] - (px[n] - s.x[n]) * dw[d * 4 + k];
                uy += (py[m] - s.y[m]) * dw[e * 4 + k] - (py[n] - s.y[n]) * dw[d * 4 + k];
              }
              const slip = ux * -nyv + uy * nxv;
              const most = push * (0.25 + 0.8 * tack) * level + 1e-5;
              const f = clamp(slip, -most, most) * 0.6;
              spread(d, -nyv * f * share, nxv * f * share);
              spread(e, nyv * f * (1 - share), -nxv * f * (1 - share));
            } else {
              const pull = gap * 0.012 * tack * level * (s.grip === a || s.grip === b ? 12 : 1);
              spread(d, nxv * pull * share, nyv * pull * share);
              spread(e, -nxv * pull * (1 - share), -nyv * pull * (1 - share));
            }
          }
        }
        if (met) {
          if (s.landed[a] < 0 && s.landed[b] >= 0) s.landed[a] = 0;
          else if (s.landed[b] < 0 && s.landed[a] >= 0) s.landed[b] = 0;
        }
      }
    }

    /* ---- floor and side walls ---- */
    const open = Math.abs(c.tilt) > 0.02;
    for (let b = 0; b < B; b++) {
      if (!active[b]) continue;
      // Dough that has been sitting for a while does not want to leave when somebody pulls.
      const rested = s.grip === b ? smooth(0.2, 1.2, s.landed[b]) : 0;
      const tear = (0.001 + 0.004 * tack) * (1 + 28 * tack * rested * level);
      if (!open && (box[b * 4] < -room.half || box[b * 4 + 2] > room.half)) {
        for (let d = discFrom[b]; d < discFrom[b + 1]; d++) {
          const l = -room.half + dr[d] - X[d], r = X[d] - room.half + dr[d];
          if (l > 0 && l < 0.6) spread(d, l * 0.8, 0);
          else if (r > 0 && r < 0.6) spread(d, -r * 0.8, 0);
        }
      }
      if (box[b * 4 + 1] > 0.4) { for (let d = discFrom[b]; d < discFrom[b + 1]; d++) s.stuck[d] = NaN; continue; }
      for (let d = discFrom[b]; d < discFrom[b + 1]; d++) {
        if (Y[d] > 0.45 && s.stuck[d] !== s.stuck[d]) continue;
        locate(d);
        if (open && X[d] > room.half + 0.35) { s.stuck[d] = NaN; continue; } // a tipped floor has an edge, just out of sight
        const at = clamp((X[d] + span) / cellW, 0, BOARD - 1.001);
        const k = at | 0, f = at - k;
        const h = s.h[k] * (1 - f) + s.h[k + 1] * f;
        const gap = Y[d] - dr[d] - h;
        if (gap < -0.7) continue; // fell off the edge earlier
        if (gap <= 0) {
          const m = 1 / di[d];
          const hit = -gap / dt;
          spread(d, 0, -gap);
          const kick = hit > 0.25 ? (m * hit) / (boardMass * 1.1) : 0;
          s.hv[k] -= kick * (1 - f);
          s.hv[k + 1] -= kick * f;
          if (hit > 2.2 && feel.flour > 0 && s.stuck[d] !== s.stuck[d] && hash(s.step, d, 7) < 0.8) puff(s, X[d], h, hit, d);
          if (s.landed[b] < 0) s.landed[b] = 0;
          if (s.stuck[d] !== s.stuck[d]) s.stuck[d] = X[d];
        } else if (s.stuck[d] === s.stuck[d]) {
          // Peeling: the skin stays down until it is pulled hard enough.
          if (gap > tear * level) { s.stuck[d] = NaN; continue; }
          spread(d, 0, -gap * 0.96);
        }
        if (s.stuck[d] === s.stuck[d]) {
          s.stuck[d] += (X[d] - s.stuck[d]) * c.guide * 14 * dt; // feet shuffle home, slowly
          const slide = X[d] - s.stuck[d];
          const most = 0.002 + 0.02 * level * (0.4 + tack);
          if (Math.abs(slide) > most) s.stuck[d] = X[d] - Math.sign(slide) * most;
          spread(d, -slide * (0.08 + 0.5 * level * (0.4 + 0.6 * tack)), 0);
        }
      }
    }

    /* ---- the board: a stretched string on springs ---- */
    const kb = 700, cb = 9, wave = 34000;
    let left = s.h[0];
    for (let i = 0; i < BOARD; i++) {
      const here = s.h[i];
      const right = i < BOARD - 1 ? s.h[i + 1] : 0;
      s.hv[i] += (wave * (left - 2 * here + right) - kb * here - cb * s.hv[i]) * dt;
      left = here;
    }
    for (let i = 0; i < BOARD; i++) { s.hv[i] = clamp(s.hv[i], -4.5, 4.5); s.h[i] = clamp(s.h[i] + s.hv[i] * dt, -0.14, 0.12); }

    /* ---- velocities ---- */
    const top = 15 * dt;
    for (let b = 0; b < B; b++) {
      if (!active[b]) continue;
      for (let n = from[b]; n < from[b + 1]; n++) {
        let dx = px[n] - s.x[n], dy = py[n] - s.y[n];
        const l = Math.sqrt(dx * dx + dy * dy);
        if (l > top) { dx *= top / l; dy *= top / l; }
        s.vx[n] = dx / dt;
        s.vy[n] = dy / dt;
        s.x[n] += dx;
        s.y[n] += dy;
      }
    }

    /* ---- flour ---- */
    const drag = Math.exp(-6.5 * dt);
    for (let o = 0; o < s.dust.length; o += 8) {
      if (s.dust[o + 6] > 1.6) continue;
      s.dust[o + 6] += dt;
      for (let e = 0; e < 3; e++) { s.dust[o + 3 + e] *= drag; s.dust[o + e] += s.dust[o + 3 + e] * dt; }
      s.dust[o + 4] -= 0.35 * dt;
      if (s.dust[o + 1] < 0.004) s.dust[o + 1] = 0.004;
    }
  }

  return { nodes: N, from, restX, restY, init, clone, advance };
}
