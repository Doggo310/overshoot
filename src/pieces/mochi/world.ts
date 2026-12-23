import { clamp, hash, smooth, type InputTrack, type Touch } from '../../core';
import type { MochiBody } from './body';

/**
 * Soft bodies in a plane. Every lattice cell is pulled towards the nearest rotation of its rest shape,
 * so a cell that was turned inside out always finds its way back, and none stretches past a limit.
 * One Gauss-Seidel sweep per 1/240 s. Bodies touch through skin discs and stick to the floor; a guide
 * brings each letter back to its place, on its feet if it can, with a hop if it cannot.
 *
 * Units: em and seconds, angles counter-clockwise. Nothing here knows how large the canvas is, so the
 * same word always falls the same way.
 */
export const MOCHI_DT = 1 / 240;
export const MOCHI_DUST = 220;
const PATCH = 28;
/** Seconds from letting go to the height where the physics takes over. */
const LEAD = 0.1;
/** Seconds a letter crouches before it hops. */
const CROUCH = 0.12;

export interface MochiPlace {
  body: MochiBody;
  size: number;
  /** Where the middle of its underside belongs. */
  x: number;
  y: number;
  heavy: number;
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
  /** How far the demo finger has pulled, 0..1. */
  pull: number;
}
/** What the frame happens to show. Only matters for what goes beyond its edges. */
export interface MochiRoom {
  half: number;
  top: number;
  /** Where the tipped floor ends, out of sight. */
  edge: number;
}
/** The demo finger: which letter it takes, where, and how far it goes. */
export interface MochiPinch { who: number; x: number; y: number; dx: number; dy: number }

export interface MochiState {
  /** Set apart so a renderer can extrapolate inside a step. */
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  /** Where each skin disc is stuck to the floor, NaN = nowhere. */
  stuck: Float64Array;
  /** Per body, in seconds: since it was let go, since it first landed (-1 = not yet), since a finger let go. */
  air: Float64Array;
  landed: Float64Array;
  free: Float64Array;
  /** Since the last hop began (9 = long ago), and how long that hop flies. */
  hop: Float64Array;
  fly: Float64Array;
  /** A bump travelling through the floor: seconds until it arrives (9 = none), and its speed. */
  bump: Float64Array;
  lift: Float64Array;
  /** Since the heavy one hit the floor, -1 = not yet. */
  thud: number;
  /** Seconds the floor has been tipped. */
  slide: number;
  /** Standing in its place; and how long it has been tangled up with a letter below it. */
  home: Uint8Array;
  knot: Float64Array;
  /** Standing on something. */
  foot: Uint8Array;
  /** Slid off the tipped floor. */
  gone: Uint8Array;
  /** Finger: down, body, smoothed position and speed, then the nodes it holds. */
  down: boolean;
  demo: boolean;
  grip: number;
  fx: number;
  fy: number;
  fvx: number;
  fvy: number;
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
  /** Distance from a point to the nearest dough. */
  reach(s: MochiState, x: number, y: number): number;
  init(): MochiState;
  clone(s: MochiState): MochiState;
  advance(s: MochiState, t: number, input: InputTrack): void;
}

export function mochiWorld(
  places: readonly MochiPlace[],
  feel: MochiFeel,
  room: MochiRoom,
  pinch: MochiPinch | null,
  cue: (t: number) => MochiCue,
  pick: (x: number, y: number, t: number) => [number, number],
): MochiWorld {
  const dt = MOCHI_DT;
  const B = places.length;
  const from = new Int32Array(B + 1);
  const discFrom = new Int32Array(B + 1);
  const cellFrom = new Int32Array(B + 1);
  places.forEach(({ body }, b) => {
    from[b + 1] = from[b] + body.mass.length;
    discFrom[b + 1] = discFrom[b] + body.discRadius.length;
    cellFrom[b + 1] = cellFrom[b] + body.firm.length;
  });
  const N = from[B];
  const D = discFrom[B];
  const C = cellFrom[B];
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
  const cell = new Int32Array(C * 4);
  const cellK = new Float64Array(C);
  const cellX = new Float64Array(C); // offset of the cell's centre of mass from its middle
  const cellY = new Float64Array(C);
  const cellT = new Float64Array(C); // the same for the twist pattern + - + -
  const dn = new Int32Array(D * 4);
  const dw = new Float64Array(D * 4);
  const dr = new Float64Array(D);
  const discX = new Float64Array(D); // where the disc is once the word can be read
  const di = new Float64Array(D); // how easily the disc moves: Σ w² / m
  const elastic = 0.62 * 0.075 ** feel.softness; // share of the strain taken back per step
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
    const hx = (body.cellWidth * size) / 2, hy = (body.cellHeight * size) / 2;
    for (let i = 0; i < body.firm.length; i++) {
      const k = cellFrom[b] + i;
      const e = [0, 1, 2, 3].map((q) => (cell[k * 4 + q] = o + body.cells[i * 4 + q])).map((n) => mass[n]);
      const all = e[0] + e[1] + e[2] + e[3];
      cellK[k] = body.firm[i];
      cellX[k] = (hx * (e[1] + e[2] - e[0] - e[3])) / all;
      cellY[k] = (hy * (e[2] + e[3] - e[0] - e[1])) / all;
      cellT[k] = (e[0] - e[1] + e[2] - e[3]) / all;
    }
    for (let i = 0; i < body.discRadius.length; i++) {
      const k = discFrom[b] + i;
      dr[k] = body.discRadius[i] * size;
      discX[k] = x;
      for (let e = 0; e < 4; e++) {
        dn[k * 4 + e] = o + body.discNode[i * 4 + e];
        dw[k * 4 + e] = body.discWeight[i * 4 + e];
        discX[k] += restX[dn[k * 4 + e]] * dw[k * 4 + e];
        di[k] += dw[k * 4 + e] ** 2 * im[dn[k * 4 + e]];
      }
    }
  });
  const px = new Float64Array(N);
  const py = new Float64Array(N);
  const X = new Float64Array(D);
  const Y = new Float64Array(D);
  const box = new Float64Array(B * 4);
  const active = new Uint8Array(B);
  const ghost = new Uint8Array(B);
  const midX = new Float64Array(B);
  const midY = new Float64Array(B);
  const home = new Float64Array(B);
  const sinB = new Float64Array(B);
  const cosB = new Float64Array(B);
  const listA = new Int32Array(96);
  const listB = new Int32Array(96);

  const g = feel.gravity;
  const beat = Math.sqrt(20 / g); // everything ballistic keeps its shape and only changes pace
  const calm = 1.3 + 13 * (1 - feel.bounce) ** 1.6;
  const tack = feel.stickiness;
  // Soft dough under strong gravity could not stand: the guide takes part of its weight once it has a footing.
  const support = clamp(0.25 + 0.55 * feel.softness + (g - 20) * 0.012, 0.2, 0.92);
  const reachMax = Math.max(0, ...places.map((p) => Math.abs(p.x) + (p.body.width * p.size) / 2));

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

  /* ---- the way in: every letter passes the same height at the same speed, whatever the frame ---- */
  const last = (p: MochiPlace) => p.rank === B - 1 && B > 1;
  const entryY = (b: number) => goalY[b] + 1.3;
  const entryV = (b: number) => (last(places[b]) ? 5.2 : 3.2 + 1.2 * hash(b, feel.seed, 5)) / beat;
  /** Put a waiting letter `left` seconds before that height. */
  const hang = (s: MochiState, b: number, left: number) => {
    const p = places[b];
    const w = (hash(b, feel.seed, 4) - 0.5) * 2;
    const turn = (hash(b, feel.seed, 1) - 0.5) * (last(p) ? 0.3 : 1) - w * left;
    const c = Math.cos(turn), q = Math.sin(turn);
    const v = entryV(b);
    // A tall frame means a longer way to fall in the same time: fast at first, the right speed at the end.
    const extra = Math.max(0, room.top + p.body.height * p.size * 0.8 + 0.1 - entryY(b) - v * LEAD) / LEAD ** 2;
    const cx = goalX[b] + (hash(b, feel.seed, 2) - 0.5) * 0.16;
    const cy = entryY(b) + v * left + extra * left * left;
    for (let n = from[b]; n < from[b + 1]; n++) {
      const X0 = qx[n] * c - qy[n] * q, Y0 = qx[n] * q + qy[n] * c;
      s.x[n] = cx + X0;
      s.y[n] = cy + Y0;
      s.vx[n] = -w * Y0;
      s.vy[n] = -v - 2 * extra * left + w * X0;
    }
  };

  function init(): MochiState {
    const s: MochiState = {
      x: new Float64Array(N), y: new Float64Array(N), vx: new Float64Array(N), vy: new Float64Array(N),
      stuck: new Float64Array(D).fill(NaN), air: new Float64Array(B), landed: new Float64Array(B).fill(-1), free: new Float64Array(B).fill(9),
      hop: new Float64Array(B).fill(9), fly: new Float64Array(B), bump: new Float64Array(B).fill(9), lift: new Float64Array(B),
      home: new Uint8Array(B), knot: new Float64Array(B), thud: -1, slide: 0, foot: new Uint8Array(B), gone: new Uint8Array(B),
      down: false, demo: false, grip: -1, fx: 0, fy: 0, fvx: 0, fvy: 0, held: 0,
      patch: new Int32Array(PATCH), patchW: new Float64Array(PATCH), patchX: new Float64Array(PATCH), patchY: new Float64Array(PATCH),
      dust: new Float64Array(MOCHI_DUST * 8).fill(9), next: 0, step: 0,
    };
    places.forEach((_, b) => hang(s, b, LEAD));
    return s;
  }

  const clone = (s: MochiState): MochiState => {
    const c = { ...s } as unknown as Record<string, unknown>;
    for (const k in c) { const v = c[k]; if (ArrayBuffer.isView(v)) c[k] = (v as Float64Array).slice(); }
    return c as unknown as MochiState;
  };

  /** Distance from a point to the dough of one body. */
  const distance = (s: MochiState, b: number, x: number, y: number) => {
    let best = 1e3;
    for (let d = discFrom[b]; d < discFrom[b + 1]; d++) {
      let u = 0, v = 0;
      for (let e = d * 4; e < d * 4 + 4; e++) { u += s.x[dn[e]] * dw[e]; v += s.y[dn[e]] * dw[e]; }
      best = Math.min(best, Math.hypot(u - x, v - y) - dr[d]);
    }
    return best;
  };
  const there = (s: MochiState, b: number) => !s.gone[b] && (s.landed[b] >= 0 || s.air[b] >= LEAD);

  /** Take hold of the dough nearest to the finger. */
  function grab(s: MochiState, who: number) {
    if (who < 0) {
      let best = MOCHI_CATCH;
      for (let b = 0; b < B; b++) {
        if (!there(s, b)) continue;
        const q = distance(s, b, s.fx, s.fy);
        if (q < best) { best = q; who = b; }
      }
    }
    s.grip = who;
    s.held = 0;
    if (who < 0) return shake(s, s.fx, 3.4); // nothing there: a slap on the floor, and everybody hops
    s.hop[who] = 9;
    s.fly[who] = 0;
    s.bump[who] = 9;
    const near: [number, number][] = [];
    for (let n = from[who]; n < from[who + 1]; n++) near.push([Math.hypot(s.x[n] - s.fx, s.y[n] - s.fy), n]);
    near.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    // A handful, not a point: that is what keeps a pull from drawing a spike.
    const reach = Math.max(0.35 * places[who].size, near[Math.min(4, near.length - 1)][0] * 1.35);
    for (const [r, n] of near) {
      if (r >= reach || s.held >= PATCH) break;
      s.patch[s.held] = n;
      s.patchW[s.held] = 0.34 * (1 - (r / reach) ** 2) ** 4; // firm in the middle, barely there at the rim
      s.patchX[s.held] = (s.x[n] - s.fx) * 0.8; // fingers pinch
      s.patchY[s.held] = (s.y[n] - s.fy) * 0.8;
      s.held++;
    }
  }

  const middle = (s: MochiState, b: number) => {
    let x = 0;
    for (let n = from[b]; n < from[b + 1]; n++) x += s.x[n] * mass[n];
    return x / heft[b];
  };
  /** A jolt in the floor at x: it runs outwards and throws up whoever stands on it. */
  function shake(s: MochiState, x: number, speed: number, not = -1) {
    for (let b = 0; b < B; b++) {
      if (b === not || s.landed[b] < 0 || s.grip === b) continue;
      const far = Math.abs(middle(s, b) - x);
      s.bump[b] = 0.02 + far * 0.06;
      s.lift[b] = (speed * Math.exp(-far * 0.12)) / beat;
    }
  }

  /** The finger: where it is, and what happens when it closes and opens. */
  function hand(s: MochiState, q: Touch, c: MochiCue, t: number) {
    const demo = q.down && !q.over;
    let tx: number, ty: number;
    if (demo && pinch) {
      const shiver = smooth(0.75, 1, c.pull) * 0.012;
      tx = pinch.x + pinch.dx * c.pull + Math.sin(t * 61) * shiver;
      ty = pinch.y + pinch.dy * c.pull + Math.sin(t * 47) * shiver;
    } else [tx, ty] = pick(q.x, q.y, t);
    const onFloor = ty < -0.05; // in front of their feet: that is the floor, not a letter
    ty = Math.max(0.05, ty);
    // A visitor's hand takes over from the demo's, even in the middle of its pull.
    if (q.down && (!s.down || s.demo !== demo) && (!demo || pinch)) {
      s.down = true;
      s.demo = demo;
      s.fx = tx;
      s.fy = ty;
      s.fvx = s.fvy = 0;
      s.grip = -1;
      s.held = 0;
      if (onFloor) shake(s, tx, 3.4);
      else grab(s, demo ? pinch!.who : -1);
    }
    if (q.down) {
      // Pointer events come 60 times a second at best; glide between them.
      const k = 1 - Math.exp(-dt * 60);
      const mx = (tx - s.fx) * k, my = (ty - s.fy) * k;
      s.fx += mx;
      s.fy += my;
      const v = 1 - Math.exp(-dt * 28);
      s.fvx += (mx / dt - s.fvx) * v;
      s.fvy += (my / dt - s.fvy) * v;
    } else {
      if (s.grip >= 0) {
        const b = s.grip;
        s.free[b] = 0;
        // The swing of the hand goes into the whole letter, not only into the part that was held.
        const swing = Math.hypot(s.fvx, s.fvy);
        if (swing > 1.2) for (let n = from[b]; n < from[b + 1]; n++) { s.vx[n] += (s.fvx - s.vx[n]) * 0.65; s.vy[n] += (s.fvy - s.vy[n]) * 0.65; }
      }
      s.down = false;
      s.grip = -1;
      s.held = 0;
    }
  }

  /** One letter as a whole: gravity, guidance, hops, inner friction. */
  function lead(s: MochiState, b: number, c: MochiCue, gx: number, gy: number, level: number, rush: number) {
    const tipped = level <= 0;
    const p = places[b];
    if (s.gone[b]) { active[b] = 0; return; }
    if (s.landed[b] < 0) {
      if (s.air[b] === 0 && c.held(p.rank) > 0.5) { active[b] = 0; return; }
      s.air[b] += dt;
      if (s.air[b] <= LEAD + 1e-9) { hang(s, b, LEAD - s.air[b]); active[b] = 0; return; }
    } else s.landed[b] += dt;
    active[b] = 1;
    if (s.grip !== b && s.free[b] < 9) s.free[b] = Math.min(8.9, s.free[b] + dt); // 9 = never touched
    const mine = s.grip === b;
    const a0 = from[b], a1 = from[b + 1];
    let cx = 0, cy = 0, vx = 0, vy = 0;
    for (let n = a0; n < a1; n++) { const m = mass[n]; cx += s.x[n] * m; cy += s.y[n] * m; vx += s.vx[n] * m; vy += s.vy[n] * m; }
    const im0 = 1 / heft[b];
    cx *= im0; cy *= im0; vx *= im0; vy *= im0;
    midX[b] = cx;
    midY[b] = cy;
    let cs = 0, sn = 0, spin = 0, xx = 0, xy = 0, yy = 0;
    for (let n = a0; n < a1; n++) {
      const m = mass[n], X0 = s.x[n] - cx, Y0 = s.y[n] - cy;
      cs += m * (qx[n] * X0 + qy[n] * Y0);
      sn += m * (qx[n] * Y0 - qy[n] * X0);
      spin += m * (X0 * s.vy[n] - Y0 * s.vx[n]);
      xx += m * X0 * X0; xy += m * X0 * Y0; yy += m * Y0 * Y0;
    }
    const angle = Math.atan2(sn, cs);
    spin /= xx + yy || 1;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    sinB[b] = sin;
    cosB[b] = cos;

    if (c.guide < 0.5 && !mine && s.landed[b] > 1 && (cx > room.edge + 1.2 || cy < -3)) { s.gone[b] = 1; active[b] = 0; return; }

    const dx = goalX[b] - cx;
    const dy = goalY[b] - cy;
    s.hop[b] = Math.min(9, s.hop[b] + dt);
    const flight = s.hop[b] - CROUCH;
    const hopping = flight < s.fly[b];
    ghost[b] = +(hopping && flight > 0);

    /* a bump in the floor arrives */
    if (s.bump[b] < 9) {
      s.bump[b] -= dt;
      // Caught in the air, a letter gets it when it touches down.
      if (s.bump[b] <= 0 && (s.foot[b] || s.bump[b] < -0.2)) {
        const missed = s.bump[b] < -0.2;
        s.bump[b] = 9;
        if (!missed && !hopping && !mine) {
          const twist = (hash(b, s.step, 3) - 0.5) * 0.9 * s.lift[b];
          for (let n = a0; n < a1; n++) { s.vx[n] -= twist * (s.y[n] - cy); s.vy[n] += s.lift[b] + twist * (s.x[n] - cx); }
          for (let d = discFrom[b]; d < discFrom[b + 1]; d++) s.stuck[d] = NaN;
          vy += s.lift[b];
          spin += twist;
        }
      }
    }

    /* lost its place: crouch, then hop back to it */
    const settled = s.landed[b] > 0.75 && s.free[b] > 1.15 && !mine && s.hop[b] > s.fly[b] + 0.7;
    const arriving = s.free[b] >= 9 && s.landed[b] < 1;
    const adrift = Math.abs(dx) > 0.2 || Math.abs(dy) > 0.24 || Math.abs(angle) > 0.42;
    s.home[b] = adrift || hopping ? 0 : 1;
    let astray = adrift || s.knot[b] > 0.3;
    // A pile is rebuilt from the bottom up.
    if (astray && p.y > 0.05 && s.free[b] < 3) for (let e = 0; e < B; e++) if (places[e].y < p.y - 0.3 && !s.home[e] && s.landed[e] >= 0) { astray = false; break; }
    if (settled && astray && c.guide > 0.6 && s.foot[b] && level > 0.99 && Math.abs(vx) + Math.abs(vy) < 1.4) {
      s.hop[b] = 0;
      s.knot[b] = 0;
      s.fly[b] = 9;
    }
    if (hopping && s.fly[b] === 9 && flight >= 0) {
      const up = Math.max(0, dy);
      // High enough to clear whoever stands in between.
      const rise = up + 0.34 + 0.16 * Math.min(2, Math.abs(dx));
      const v = Math.sqrt(2 * g * rise);
      s.fly[b] = (v + Math.sqrt(Math.max(0, v * v - 2 * g * dy))) / g;
      const w = -angle / s.fly[b];
      for (let n = a0; n < a1; n++) {
        s.vx[n] = s.vx[n] * 0.3 + dx / s.fly[b] - w * (s.y[n] - cy);
        s.vy[n] = s.vy[n] * 0.3 + v + w * (s.x[n] - cx);
      }
      vx = dx / s.fly[b] + vx * 0.3;
      vy = v + vy * 0.3;
      spin = w + spin * 0.3;
      ghost[b] = 1;
      for (let d = discFrom[b]; d < discFrom[b + 1]; d++) s.stuck[d] = NaN;
    }
    const crouch = hopping && flight < 0 ? Math.sin((s.hop[b] / CROUCH) * Math.PI * 0.5) : 0;

    /* the guide: a hand that is never strong, but never gives up */
    const awake = s.landed[b] < 0 ? 0 : smooth(0.02, 0.5, s.landed[b]);
    // Thrown far away it may lie where it fell for a while; it will hop home by itself.
    const away = Math.abs(dx) > 0.35 && s.free[b] < 1.3;
    const will = hopping || mine || away ? 0 : c.guide * awake * smooth(0.05, 0.6, s.free[b]);
    const close = Math.abs(dx) < 0.3 ? 1 : 0.3;
    let ax = will * clamp(dx * 190 * close - vx * 20, -60, 60) + gx;
    home[b] = will;
    let steer = 0;
    let ay = gy;
    const standing = s.foot[b] > 0;
    if (s.foot[b]) ay += g * support * Math.max(will, mine ? 0 : 0.25) * level;
    if (p.y > 0.05 && (standing || arriving)) {
      // Upper rows: near its place a letter carries itself, or the whole pile would sag and slide apart.
      // On the way in it is caught there even if whoever belongs underneath is still bouncing.
      const near = c.guide * level * (mine ? 0 : 1) * smooth(0.4, 0.15, Math.abs(dx)) * (arriving ? +(dy > 0) : smooth(0.5, 0.3, Math.abs(dy)) * smooth(0, 0.12, s.landed[b]));
      if (arriving && near > 0 && s.landed[b] < 0) s.landed[b] = 0;
      ay += near * (g * Math.max(0, 0.96 - (standing ? support * will : 0)) + clamp(dy * 260 - vy * 22, -14, 140));
    }
    if (!level || c.tilt > 0.05) ax += rush * (1 + 9 * Math.max(0, s.slide - 0.3)) * (0.85 + 0.3 * hash(b, feel.seed, 8));
    if (hopping && flight > 0) {
      // Whatever it brushed against on the way, it comes down where it belongs.
      const rem = Math.max(0.05, s.fly[b] - flight);
      ax += clamp((dx / rem - vx) * 40, -90, 90);
      ay += clamp((dy / rem + (g * rem) / 2 - vy) * 40, -90, 90);
      steer = clamp((-angle / rem - spin) * 40, -260, 260);
    }
    const turn = steer + will * clamp(-angle * 900 - spin * 38, -260, 260) - (mine ? angle * 14 + spin * 3 : 0)
      - (tipped ? (3 + 9 * hash(b, feel.seed, 9)) * (spin > -7 ? 1 : 0) : 0);

    // Jelly: the slow, large wobble rings on, the fast, small one dies at once.
    let l0 = 0, l1 = 0, l2 = 0, l3 = 0;
    for (let n = a0; n < a1; n++) {
      const m = mass[n], X0 = s.x[n] - cx, Y0 = s.y[n] - cy;
      const u = s.vx[n] - vx + spin * Y0, w = s.vy[n] - vy - spin * X0;
      l0 += m * u * X0; l1 += m * u * Y0; l2 += m * w * X0; l3 += m * w * Y0;
    }
    const det = 1 / (xx * yy - xy * xy + 1e-12);
    const a = (l0 * yy - l1 * xy) * det, bb = (l1 * xx - l0 * xy) * det, cc = (l2 * yy - l3 * xy) * det, d = (l3 * xx - l2 * xy) * det;
    // On the floor most of a landing goes into the dough and stays there.
    const slow = calm * (mine ? 1.6 : (p.heavy > 2 ? (standing ? 3.2 : 1.8) : 1) * (standing ? 4.5 - 3 * feel.bounce : 1)) * (0.7 + 0.5 * will);
    const keep = Math.exp(-slow * dt), quick = Math.exp(-(slow * 2 + 16) * dt);
    const crushed = Math.max(0, 0.8 - Math.sqrt(cs * cs + sn * sn) / inertia[b]);
    const memory = 190 * (1.25 - feel.softness) * (mine ? 0.35 : 1 + 9 * crushed + 3 * will + (hopping ? 2 : 0)) * dt;
    const flat = 1 - 0.3 * crouch, broad = 1 + 0.2 * crouch;
    const force = crouch ? memory * 6 : memory;
    for (let n = a0; n < a1; n++) {
      const X0 = s.x[n] - cx, Y0 = s.y[n] - cy;
      const rx = vx - spin * Y0, ry = vy + spin * X0;
      const fx = a * X0 + bb * Y0, fy = cc * X0 + d * Y0;
      const ox = qx[n] * broad, oy = qy[n] * flat;
      s.vx[n] = rx + fx * keep + (s.vx[n] - rx - fx) * quick + (ax - turn * Y0) * dt + (ox * cos - oy * sin - X0) * force;
      s.vy[n] = ry + fy * keep + (s.vy[n] - ry - fy) * quick + (ay + turn * X0) * dt + (ox * sin + oy * cos - Y0) * force;
    }
    s.foot[b] = 0;
  }

  /** The dough itself: every cell towards its rest shape. */
  function knead(s: MochiState, b: number, c: MochiCue, t: number) {
    const { body, size } = places[b];
    const swell = 1 + c.breath * 0.012 * Math.sin(t * 2.1 + b * 1.7);
    const hx = (body.cellWidth * size) / 2, hy = (body.cellHeight * size) / 2;
    const ex = 0.25 / hx, ey = 0.25 / hy;
    const first = cellFrom[b], count = cellFrom[b + 1] - first;
    const give = elastic * (s.grip === b ? 0.3 : 1); // worked by hand, dough gives
    // A pull or a hard landing has to be felt at the far end at once.
    const sweeps = s.grip === b || (s.landed[b] >= 0 && s.landed[b] < 0.25) ? 2 : 1;
    for (let j = 0; j < count * sweeps; j++) {
      // Up, then down, so neither end is always last.
      const k = first + ((s.step + ((j / count) | 0)) & 1 ? j % count : count - 1 - (j % count));
      const o = k * 4;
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
      const e = give * cellK[k];
      sa += (swell - sa) * e; sb -= sb * e; sd += (swell - sd) * e;
      const area = sa * sd - sb * sb;
      if (area > 0.05) { const z = 1 + 0.4 * (swell / Math.sqrt(area) - 1); sa *= z; sb *= z; sd *= z; }
      // Limits: dough thins and thickens only so far.
      const mid = (sa + sd) / 2, dev = Math.sqrt(((sa - sd) / 2) ** 2 + sb * sb);
      const hi = Math.min(STRETCH, mid + dev), lo = Math.max(SQUEEZE, mid - dev);
      if (hi < mid + dev || lo > mid - dev) {
        const m2 = (hi + Math.min(lo, hi)) / 2, z = dev > 1e-9 ? Math.max(0, hi - lo) / 2 / dev : 0;
        sa = m2 + (sa - mid) * z; sd = m2 + (sd - mid) * z; sb *= z;
      }
      const ga = sa - wa, gb = sb - wb, gd = sd - wd;
      const m0 = co * ga - si * gb, m1 = co * gb - si * gd, m2 = si * ga + co * gb, m3 = si * gb + co * gd;
      // The pattern no stretch can describe (a trapezoid) is mostly noise.
      const tx = (x0 - x1 + x2 - x3) * 0.25 * 0.3, ty = (y0 - y1 + y2 - y3) * 0.25 * 0.3;
      const ux = -cellX[k], uy = -cellY[k];
      const bx = m0 * ux + m1 * uy + tx * cellT[k], by = m2 * ux + m3 * uy + ty * cellT[k];
      const ax = m0 * hx, ay = m2 * hx, vx = m1 * hy, vy = m3 * hy;
      px[n0] = x0 + bx - ax - vx - tx; py[n0] = y0 + by - ay - vy - ty;
      px[n1] = x1 + bx + ax - vx + tx; py[n1] = y1 + by + ay - vy + ty;
      px[n2] = x2 + bx + ax + vx - tx; py[n2] = y2 + by + ay + vy - ty;
      px[n3] = x3 + bx - ax + vx + tx; py[n3] = y3 + by - ay + vy + ty;
    }
  }

  /** Two letters touch. */
  function touch(s: MochiState, a: number, b: number, glue: number, level: number) {
    // Somebody hopping home passes in front of the others.
    if (ghost[a] || ghost[b]) return;
    const x0 = Math.max(box[a * 4], box[b * 4]), x1 = Math.min(box[a * 4 + 2], box[b * 4 + 2]);
    if (x0 >= x1) return;
    const y0 = Math.max(box[a * 4 + 1], box[b * 4 + 1]), y1 = Math.min(box[a * 4 + 3], box[b * 4 + 3]);
    if (y0 >= y1) return;
    // Only discs inside the shared box can meet; usually a handful of each.
    let na = 0, nb = 0;
    for (let d = discFrom[a]; d < discFrom[a + 1] && na < 96; d++) { const r = dr[d] + glue; if (X[d] + r > x0 && X[d] - r < x1 && Y[d] + r > y0 && Y[d] - r < y1) listA[na++] = d; }
    for (let d = discFrom[b]; d < discFrom[b + 1] && nb < 96; d++) { const r = dr[d] + glue; if (X[d] + r > x0 && X[d] - r < x1 && Y[d] + r > y0 && Y[d] - r < y1) listB[nb++] = d; }
    // Just back from a hop, or tangled: ease apart instead of bursting.
    const gentle = 0.75 * (0.12 + 0.88 * smooth(0, 0.35, Math.min(s.hop[a] - CROUCH - s.fly[a], s.hop[b] - CROUCH - s.fly[b])));
    let met = false;
    // Back in their places they let go of each other, or the gaps would never come out even.
    const cling = tack * level * (1 - 0.92 * Math.min(home[a], home[b]));
    // Tangled letters push apart along the line between them, not disc by disc, or they would lock.
    let deep = 0;
    for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) { const r = (dr[listA[i]] + dr[listB[j]]) * 0.55; if ((X[listB[j]] - X[listA[i]]) ** 2 + (Y[listB[j]] - Y[listA[i]]) ** 2 < r * r) deep++; }
    const over = places[b].y > places[a].y + 0.05 || (places[b].y > places[a].y - 0.05 && places[b].rank > places[a].rank) ? b : a;
    s.knot[over] = clamp(s.knot[over] + (deep > 3 ? dt : -dt * 0.5), 0, 1);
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
          const push = Math.min(0.05, -gap * gentle);
          spread(d, -nxv * push * share, -nyv * push * share);
          spread(e, nxv * push * (1 - share), nyv * push * (1 - share));
          if (nyv > 0.5) s.foot[b] = 1;
          else if (nyv < -0.5) s.foot[a] = 1;
          // Sideways: skin drags skin.
          let ux = 0, uy = 0;
          for (let k = 0; k < 4; k++) {
            const n = dn[d * 4 + k], m = dn[e * 4 + k];
            ux += (px[m] - s.x[m]) * dw[e * 4 + k] - (px[n] - s.x[n]) * dw[d * 4 + k];
            uy += (py[m] - s.y[m]) * dw[e * 4 + k] - (py[n] - s.y[n]) * dw[d * 4 + k];
          }
          const slip = ux * -nyv + uy * nxv;
          const most = push * (0.25 * level + 0.8 * cling);
          const f = clamp(slip, -most, most) * 0.6;
          spread(d, -nyv * f * share, nxv * f * share);
          spread(e, nyv * f * (1 - share), -nxv * f * (1 - share));
        } else {
          const pull = gap * 0.012 * cling * (s.grip === a || s.grip === b ? 5 : 1);
          spread(d, nxv * pull * share, nyv * pull * share);
          spread(e, -nxv * pull * (1 - share), -nyv * pull * (1 - share));
        }
      }
    }
    if (met) {
      if (s.landed[a] < 0 && s.landed[b] >= 0) s.landed[a] = 0;
      else if (s.landed[b] < 0 && s.landed[a] >= 0) s.landed[b] = 0;
      // On top of a pile the heavy one never meets the floor, but the camera still feels it.
      const c1 = last(places[a]) ? a : b;
      if (s.thud < 0 && last(places[c1]) && places[c1].y > 0.05 && s.landed[c1] === 0) s.thud = 0;
    }
  }

  /** The floor, and the sides of the frame for whatever was thrown. */
  function ground(s: MochiState, b: number, c: MochiCue, level: number) {
    const tipped = level <= 0;
    const o = b * 4;
    if (s.free[b] < 8.9 && s.grip !== b && level > 0) {
      const l = -room.half - box[o], r = box[o + 2] - room.half, u = box[o + 3] - room.top - 0.9;
      if (l > 0 || r > 0 || u > 0) {
        for (let d = discFrom[b]; d < discFrom[b + 1]; d++) {
          const p = -room.half + dr[d] - X[d], q = X[d] - room.half + dr[d], v = Y[d] + dr[d] - room.top - 0.9;
          if (p > 0) spread(d, Math.min(0.025, p * 0.4), 0);
          else if (q > 0) spread(d, -Math.min(0.025, q * 0.4), 0);
          if (v > 0) spread(d, 0, -Math.min(0.008, v * 0.1));
        }
      }
    }
    if (box[o + 1] > 0.4 || (hopsUp(s, b))) { for (let d = discFrom[b]; d < discFrom[b + 1]; d++) s.stuck[d] = NaN; return; }
    // Dough that has been sitting for a while does not want to leave when somebody pulls.
    const rested = s.grip === b ? smooth(0.2, 1.2, s.landed[b]) : 0;
    const tear = (0.0008 + 0.0045 * tack * (0.15 * (1 - home[b]) + 26 * rested)) * level;
    let hit = 0;
    for (let d = discFrom[b]; d < discFrom[b + 1]; d++) {
      const free = s.stuck[d] !== s.stuck[d];
      if (Y[d] - dr[d] > 0.25 && free) continue;
      locate(d);
      if (tipped && X[d] > room.edge) { s.stuck[d] = NaN; continue; } // a tipped floor has an edge
      const gap = Y[d] - dr[d];
      if (gap < -0.8) continue; // fell off that edge
      if (gap <= 0) {
        const speed = -gap / dt;
        spread(d, 0, -gap);
        s.foot[b] = 1;
        if (free && level > 0) {
          hit = Math.max(hit, speed);
          if (speed > 2.2 && feel.flour > 0 && hash(s.step, d, 7) < 0.8) puff(s, X[d], 0, speed, d);
          s.stuck[d] = X[d];
        }
      } else if (!free) {
        // Peeling: the skin stays down until it is pulled hard enough.
        if (gap > tear) { s.stuck[d] = NaN; continue; }
        spread(d, 0, -gap * 0.96);
        s.foot[b] = 1;
      }
      if (s.stuck[d] === s.stuck[d]) {
        s.stuck[d] += ((X[d] - s.stuck[d]) * c.guide * 16 + clamp(discX[d] - s.stuck[d], -0.3, 0.3) * home[b] * 7) * dt; // feet shuffle home, slowly
        const slide = X[d] - s.stuck[d];
        const most = 0.002 + 0.02 * level * (0.4 + tack);
        if (Math.abs(slide) > most) s.stuck[d] = X[d] - Math.sign(slide) * most;
        spread(d, -slide * 0.55 * level * (0.4 + 0.6 * tack), 0);
      }
    }
    if (s.landed[b] < 0 && s.foot[b]) s.landed[b] = 0;
    if (last(places[b]) && s.thud < 0 && hit > 0) {
      // The last one is the heavy one, and everybody finds out.
      s.thud = 0;
      shake(s, middle(s, b), 3.4 + 1.1 * feel.bounce, b);
    } else if (hit > 5 && s.free[b] < 2) shake(s, middle(s, b), Math.min(3.2, hit * 0.3), b); // dropped from high up by hand
  }

  function advance(s: MochiState, t: number, input: InputTrack) {
    const c = cue(t);
    const gx = Math.sin(c.tilt) * g;
    const gy = -Math.cos(c.tilt) * g;
    const level = 1 - smooth(0.05, 0.25, Math.abs(c.tilt));
    // On its way out nothing may stay behind: whatever gravity is, everybody is gone within a second.
    const rush = Math.max(0, 2.9 * (room.edge + reachMax + 1.4) - gx) * (1 - level);
    s.step++;
    if (level <= 0) s.slide += dt;
    if (s.thud >= 0) s.thud += dt;
    const q = input.at(t);
    if (q.down || s.down) hand(s, q, c, t);
    for (let b = 0; b < B; b++) lead(s, b, c, gx, gy, level, rush);
    for (let b = 0; b < B; b++) {
      const go = active[b] ? dt : 0;
      for (let n = from[b]; n < from[b + 1]; n++) { px[n] = s.x[n] + s.vx[n] * go; py[n] = s.y[n] + s.vy[n] * go; }
    }
    for (let b = 0; b < B; b++) if (active[b]) knead(s, b, c, t);
    for (let k = 0; k < s.held; k++) {
      const n = s.patch[k];
      const w = s.patchW[k];
      px[n] += (s.fx + s.patchX[k] - px[n]) * w;
      py[n] += (s.fy + s.patchY[k] - py[n]) * w;
    }

    const glue = 0.045 * tack * level;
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
    for (let a = 0; a < B; a++) for (let b = a + 1; b < B; b++) if (active[a] && active[b]) touch(s, a, b, glue, level);
    for (let b = 0; b < B; b++) if (active[b]) ground(s, b, c, level);

    const top = 17 * dt;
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

    const drag = Math.exp(-6.5 * dt);
    for (let o = 0; o < s.dust.length; o += 8) {
      if (s.dust[o + 6] > 1.6) continue;
      s.dust[o + 6] += dt;
      for (let e = 0; e < 3; e++) { s.dust[o + 3 + e] *= drag; s.dust[o + e] += s.dust[o + 3 + e] * dt; }
      s.dust[o + 4] -= 0.35 * dt;
      if (s.dust[o + 1] < 0.004) s.dust[o + 1] = 0.004;
    }
  }

  const reach = (s: MochiState, x: number, y: number) => {
    let best = 1e3;
    for (let b = 0; b < B; b++) if (there(s, b)) best = Math.min(best, distance(s, b, x, y));
    return best;
  };
  return { nodes: N, from, restX, restY, reach, init, clone, advance };
}

/** The first moment of a hop, when the feet must not catch the floor again. */
const hopsUp = (s: MochiState, b: number) => { const f = s.hop[b] - CROUCH; return f >= 0 && f < Math.min(0.08, s.fly[b]); };
/** How far beside the dough a finger may land and still take it. */
export const MOCHI_CATCH = 0.34;
const STRETCH = 2.2;
const SQUEEZE = 0.48;
