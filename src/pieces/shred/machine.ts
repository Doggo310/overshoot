import { clamp, hash, smooth, type InputTrack } from '../../core';

/**
 * The physics. Lengths are in sheet heights, the slit is y = 0, up is positive, z comes towards the eye.
 * Paper that has not reached the slit is one stiff sheet; what has passed it is a row of thin springs.
 */
export const SHRED_DT = 1 / 240;
/** Links per strip. Link 0 is the end that came out first. */
export const SHRED_LINKS = 20;
const N1 = SHRED_LINKS + 1;
const SEG = 1 / SHRED_LINKS;
/** How far the sheet gives under a finger, before the motor has it. */
const DIP = 0.014;
/** From here on the rollers have nothing left to hold, and the rest is snatched. */
const TAIL = 0.945;
/** Gravity, slower than life: the sheet should look large. */
const G = 13;
/** What bending eats of its own spring. */
const LOSS = 0.6;
/** How hard the motor shakes what it holds. */
const SHAKE = 0.5;
/** The bar falls a little slower than the strips it has let go. */
const DROP = 6;
/** Seconds until the last strip has clicked back into place. */
export const SHRED_HEAL = 0.62;
/** The wall behind the strips. */
const BACK = -0.042;

export interface ShredBuild {
  strips: number;
  /** Width of the sheet. */
  wide: number;
  /** Seconds from the press to the last cut. */
  hold: number;
  /** Seconds the sheet waits where it was let go. */
  wait: number;
  curl: number;
  seed: number;
  /** Share of the feed that the bar climbs, and free room beside the sheet. */
  climb: number;
  room: number;
  /** How far below the slit nobody sees anything any more. */
  floor: number;
  /** How high above the slit a new sheet starts to fall. */
  roof: number;
  /** Start with the sheet gone. */
  done: boolean;
}

/** One row of strips. Arrays run strip by strip, link by link. */
export interface ShredStrips {
  y: Float32Array; z: Float32Array; py: Float32Array; pz: Float32Array;
  /** Per strip: sideways lean and twist at the end of a full strip, and their speeds. */
  lean: Float32Array; leanV: Float32Array; turn: Float32Array; turnV: Float32Array;
  /** Loose strips only: sideways drift, and seconds until the end leaves the slit (then below zero). */
  x: Float32Array; pin: Float32Array;
}
export interface ShredState {
  /** Fed through, 0..1, and its speed. */
  fed: number; speed: number;
  /** Motor, 0..1, and the give of the paper. */
  motor: number; dip: number; dipV: number;
  /** Height above the slit while a new sheet falls in. */
  high: number; highV: number;
  /** The sheet above the slit bends (top over), twists and buckles. */
  bend: number; bendV: number; warp: number; warpV: number; bow: number; bowV: number;
  sheet: boolean;
  /** How far up the bar is, as a share of its way, and where it was at the last cut. */
  ride: number; rideV: number; top: number;
  /** How far the sheet has been cut, and seconds since the strips came back (0 while they are on the way, < 0 when it is whole). */
  cut: number; healed: number;
  done: boolean;
  key: boolean; auto: boolean; spent: boolean;
  /** Seconds left before the motor turns back. */
  rest: number;
  /** Seconds before the next sheet starts to fall, < 0 when none is coming. */
  next: number;
  hung: ShredStrips;
  loose: ShredStrips;
  /** Seconds since the last cut, < 0 when nothing is falling. */
  gone: number;
}

/** Many times faster than Math.hypot, and there is nothing here to overflow. */
const span = (a: number, b: number) => Math.sqrt(a * a + b * b);

const strips = (n: number): ShredStrips => ({
  y: new Float32Array(n * N1), z: new Float32Array(n * N1), py: new Float32Array(n * N1), pz: new Float32Array(n * N1),
  lean: new Float32Array(n), leanV: new Float32Array(n), turn: new Float32Array(n), turnV: new Float32Array(n), x: new Float32Array(n), pin: new Float32Array(n),
});
const copyStrips = (s: ShredStrips): ShredStrips => ({
  y: s.y.slice(), z: s.z.slice(), py: s.py.slice(), pz: s.pz.slice(), lean: s.lean.slice(), leanV: s.leanV.slice(),
  turn: s.turn.slice(), turnV: s.turnV.slice(), x: s.x.slice(), pin: s.pin.slice(),
});

export function shredMachine(b: ShredBuild) {
  const n = b.strips;
  /** What the paper remembers: every strip its own curl, its own twist. */
  const curl = new Float32Array(n * N1), cosine = new Float32Array(n * N1), sine = new Float32Array(n * N1);
  /** Ten throws of the dice for every strip. */
  const dice = Array.from({ length: 10 }, (_, k) => Float32Array.from({ length: n }, (_, i) => hash(i, b.seed, k)));
  const turn0 = new Float32Array(n);
  const lean0 = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = dice[1][i], q = dice[2][i], s = dice[3][i];
    // The roll it was cut from bends all of them the same way; the blades add their own opinion.
    const all = b.curl * (1.1 + 5.2 * r * r) * (q < 0.2 ? -0.8 : 1);
    for (let k = 0; k < N1; k++) curl[i * N1 + k] = all * SEG * (0.25 + 2.6 * (1 - k * SEG) ** 2.2);
    for (let k = i * N1; k < (i + 1) * N1; k++) { cosine[k] = Math.cos(curl[k]); sine[k] = Math.sin(curl[k]); }
    turn0[i] = (s - 0.5) * (0.5 + 3.4 * b.curl);
    const out = ((i + 0.5) / n) * 2 - 1;
    // Nobody holds the outer ones back, but they stay in the picture.
    const reach = (1 - Math.abs(out)) * b.wide / 2 + b.room * 0.7;
    lean0[i] = clamp(((dice[4][i] - 0.5) * 0.11 + out ** 5 * 0.05) * (0.4 + b.curl), out < 0 ? -reach : -1, out > 0 ? reach : 1);
  }
  const lag = Math.min(0.2, b.hold * 0.16);
  /** Constant speed that brings the last cut to exactly `hold` seconds after the press. */
  const pace = (TAIL - DIP) / (b.hold - lag - 0.05);

  const init = (): ShredState => ({
    fed: 0, speed: 0, motor: 0, dip: 0, dipV: 0, high: 0, highV: 0, bend: 0, bendV: 0, warp: 0, warpV: 0, bow: 0, bowV: 0,
    ride: 0, rideV: 0, top: 0, cut: 0, healed: -1, sheet: !b.done, done: b.done, key: false, auto: false, spent: b.done, rest: 0, next: -1, hung: strips(n), loose: strips(n), gone: -1,
  });
  const clone = (s: ShredState): ShredState => ({ ...s, hung: copyStrips(s.hung), loose: copyStrips(s.loose) });

  /** One step for a row of strips. `fed` is how much of them is out; `speed` how fast more comes. */
  function swing(s: ShredStrips, fed: number, speed: number, jolt: number, t: number, free: boolean) {
    const dt = SHRED_DT, { y, z, py, pz } = s;
    const hum = SHAKE * 0.0035 * Math.min(1, Math.abs(speed) * b.hold);
    const stiff = free ? 0.026 : 0.072;
    for (let i = 0; i < n; i++) {
      const o = i * N1;
      const own = dice[5][i];
      const pinned = !free || s.pin[i] > 0;
      const stir = SHAKE * Math.min(1, Math.abs(speed) * b.hold) * Math.sin(t * (13 + own * 16) + own * 90) * 9 * dt * dt;
      const az = pinned ? hum * Math.sin(t * (150 + own * 40) + own * 40) : 0;
      let top = -1; // the highest link that is out
      let wasY = 0, wasZ = 0;
      for (let k = N1 - 1; k >= 0; k--) {
        const j = o + k, d = fed - k * SEG;
        if (pinned && d <= 1e-6) { y[j] = -d; py[j] = -d + speed * dt; z[j] = pz[j] = 0; wasY = -speed * dt; wasZ = 0; continue; }
        if (top < 0) { top = k; if (!pinned) { wasY = y[j] - py[j]; wasZ = z[j] - pz[j]; } }
        let vy = y[j] - py[j], vz = z[j] - pz[j];
        // Friction inside the paper: a link gives way to the ones beside it, so a strip swings but never rattles.
        if (k) { const d1 = j - 1; vy += (y[d1] - py[d1] - vy) * 0.3; vz += (z[d1] - pz[d1] - vz) * 0.3; }
        if (k < SHRED_LINKS) { vy += (wasY - vy) * 0.3; vz += (wasZ - vz) * 0.3; }
        // Air: a ribbon this light stops almost as soon as nothing pushes it.
        if (pinned) { vy += (-speed * dt - vy) * 0.03; vz *= 0.965; } else { vy *= 0.9985; vz *= 0.98; }
        wasY = vy; wasZ = vz;
        py[j] = y[j]; pz[j] = z[j];
        y[j] += vy - (pinned ? G : G * 0.72) * dt * dt;
        z[j] += vz + stir * (fed - k * SEG);
        if (!pinned && y[j] > -0.012) y[j] = -0.012; // nothing comes back through the slit
      }
      if (top < 0) { s.lean[i] = s.leanV[i] = s.turn[i] = s.turnV[i] = 0; continue; }
      for (let it = 0; it < 3; it++) {
        // From the slit down: every link hangs from the one above it and wants its own small angle to it.
        let ay = pinned ? 0 : y[o + top], aZ = pinned ? az : z[o + top];
        let dy = -1, dz = 0;
        if (!pinned) { const u = o + top; const l = span(y[u] - y[u - 1], z[u] - z[u - 1]) || 1; dy = (y[u - 1] - y[u]) / l; dz = (z[u - 1] - z[u]) / l; }
        for (let k = pinned ? top : top - 1; k >= 0; k--) {
          const j = o + k, up = j + 1;
          const long = pinned && k === top ? Math.max(1e-4, fed - k * SEG) : SEG;
          const held = pinned && k === top;
          let ex = y[j] - ay, ez = z[j] - aZ;
          const l = span(ex, ez) || 1e-6;
          // length
          const f = (l - long) / l;
          if (held) { y[j] -= ex * f; z[j] -= ez * f; }
          else { y[j] -= ex * f * 0.62; z[j] -= ez * f * 0.62; y[up] += ex * f * 0.38; z[up] += ez * f * 0.38; }
          // bending
          const a = curl[j] * (long / SEG), ca = held ? Math.cos(a) : cosine[j], sa = held ? Math.sin(a) : sine[j];
          const wy = dy * ca + dz * sa, wz = dz * ca - dy * sa; // towards the eye for a > 0
          const by = held ? 0 : y[up], bz = held ? az : z[up];
          
          const cy = (by + wy * long - y[j]) * stiff, cz = (bz + wz * long - z[j]) * stiff;
          // Paper loses most of what it springs back with: only a part of the correction becomes speed.
          y[j] += cy; z[j] += cz; py[j] += cy * LOSS; pz[j] += cz * LOSS;
          if (!held) { y[up] -= cy * 0.5; z[up] -= cz * 0.5; py[up] -= cy * 0.5 * LOSS; pz[up] -= cz * 0.5 * LOSS; }
          ex = y[j] - by; ez = z[j] - bz;
          if (z[j] < BACK) { z[j] = BACK; pz[j] = BACK + (pz[j] - BACK) * 0.5; }
          const m = span(ex, ez) || 1e-6;
          dy = ex / m; dz = ez / m;
          if (held) { // a link that is only just out has no direction of its own yet
            const p = long / SEG;
            dy = -1 + (dy + 1) * p; dz *= p;
            const u = span(dy, dz) || 1;
            dy /= u; dz /= u;
          }
          ay = y[j]; aZ = z[j];
        }
      }
      const out = clamp(fed);
      const left = i ? s.lean[i - 1] : s.lean[i], right = i < n - 1 ? s.lean[i + 1] : s.lean[i];
      const noise = Math.sin(t * (23 + own * 17) + own * 50) * SHAKE * Math.min(1, Math.abs(speed) * 1.4);
      const w = 7.5;
      s.leanV[i] += (w * w * (lean0[i] * out - s.lean[i]) - 3.2 * s.leanV[i] + 22 * ((left + right) / 2 - s.lean[i]) + jolt * (own - 0.5) * 0.5 + noise * 1.1) * dt;
      s.lean[i] += s.leanV[i] * dt;
      const loose = free && !pinned;
      const q = loose ? 0 : 11;
      s.turnV[i] += (q * q * (turn0[i] * out - s.turn[i]) - (loose ? 0.6 : 3.4) * s.turnV[i] + jolt * (own - 0.5) * 9 + noise * 26) * dt;
      s.turn[i] += s.turnV[i] * dt;
      if (free) {
        s.x[i] += (loose ? (dice[6][i] - 0.5) * 0.5 : 0) * dt;
        if (s.pin[i] > 0 && s.pin[i] - dt <= 0) {
          // The last fibre lets go: the end whips.
          const j = o + SHRED_LINKS;
          pz[j] += (dice[7][i] - 0.35) * 0.02;
          s.turnV[i] += (dice[8][i] - 0.5) * 30;
        }
        s.pin[i] -= dt;
      }
    }
  }

  /** The sheet that stands above the slit answers a knock. */
  const knock = (s: ShredState, v: number) => {
    s.bendV += v * 0.62;
    s.warpV += v * 0.2;
    s.bowV += v * 0.3;
  };

  function advance(s: ShredState, t: number, input: InputTrack) {
    const dt = SHRED_DT;
    for (const q of input.sent(t - dt, t)) {
      if (!q.page) s.key = !!q.value; // a key, held or let go
      else if (q.value) { if (!s.done) s.auto = true; }
      else if (s.done || s.auto) {
        if (s.done) { s.next = 0; s.done = false; }
        s.auto = false;
      }
    }
    const hand = input.at(t).down || s.key;
    if (!hand) s.spent = false; // one press, one sheet
    if (s.next >= 0 && s.ride === 0) { // not before the bar is down
      s.next -= dt;
      if (s.next < 0) {
        Object.assign(s, { sheet: true, fed: 0, speed: 0, motor: 0, dip: 0, dipV: 0, high: b.roof, highV: -1.2, bend: 0.03, bendV: 0, warp: 0.05, warpV: 0, bow: 0, bowV: 0, cut: 0, healed: -1 });
      }
    }

    if (!s.sheet && (s.ride > 0 || s.rideV !== 0)) {
      // Nothing left to hold it up: the bar goes over the top and comes down after the strips.
      s.rideV -= (DROP / b.climb) * dt;
      s.ride += s.rideV * dt;
      if (s.ride <= 0) { s.ride = 0; s.rideV = -s.rideV > 0.8 ? -s.rideV * 0.2 : 0; }
    }

    const was = s.speed;
    let jolt = 0;
    if (s.sheet) {
      const falls = s.high > 0 || s.highV !== 0;
      if (falls) {
        s.highV -= G * dt;
        s.high += s.highV * dt;
        if (s.high <= 0) {
          const hit = -s.highV;
          s.high = 0;
          s.highV = hit > 0.7 ? hit * 0.17 : 0;
          s.bowV += hit * 0.26;
          s.bendV += hit * 0.16;
        }
      }
      const run = (s.auto || (hand && !s.spent)) && s.high < 0.02;
      // The finger's own push, felt at once.
      s.dipV += (5200 * ((run ? DIP : 0) - s.dip) - (run ? 130 : 34) * s.dipV) * dt;
      s.dip += s.dipV * dt;
      if (run) {
        s.motor += (1 - s.motor) * (1 - Math.exp(-dt / lag));
        s.rest = b.wait;
        const load = 1 + 0.05 * Math.sin(t * 19) + 0.03 * Math.sin(t * 47);
        const tail = smooth(TAIL - 0.02, 1, s.fed + s.dip);
        s.speed = pace * s.motor * load * (1 + 5 * tail);
      } else if (s.rest > 0 && s.fed > 0) {
        s.rest -= dt;
        s.motor *= Math.exp(-dt / 0.03);
        s.speed = pace * s.motor;
      } else if (s.fed > 0) {
        s.motor = 0;
        const back = -(1.0 + 1.3 * s.fed);
        s.speed += (back - s.speed) * (1 - Math.exp(-dt / 0.06));
        if (s.speed < 0) s.healed = 0;
      } else { s.speed = 0; s.motor = 0; }
      s.fed += s.speed * dt;
      s.cut = Math.max(s.cut, s.fed + s.dip);
      if (s.healed >= 0 && s.fed <= 0) s.healed += dt;
      if (s.healed > SHRED_HEAL) { s.healed = -1; s.cut = 0; }
      if (s.fed <= 0 && s.speed < 0) {
        // Home: the sheet hops, and shivers from the foot up.
        const hit = -s.speed;
        s.fed = 0; s.speed = 0;
        s.dipV -= hit * 0.55;
        knock(s, hit);
      }
      s.ride = Math.max(0, s.fed);
      jolt = (s.speed - was) / dt;
      s.bendV += clamp(jolt, -60, 60) * 0.006 * dt * 60;
      const up = Math.max(0.15, 1 - s.fed); // short paper is stiff paper
      const f = 26 / up;
      s.bendV += (-f * f * s.bend - 5.2 * s.bendV) * dt; s.bend += s.bendV * dt;
      s.warpV += (-f * f * 2.4 * s.warp - 5.8 * s.warpV) * dt; s.warp += s.warpV * dt;
      s.bowV += (-f * f * 5.2 * s.bow - 8 * s.bowV) * dt; s.bow += s.bowV * dt;
      if (s.speed === 0 && s.high === 0) {
        if (Math.abs(s.bend) + Math.abs(s.warp) + Math.abs(s.bow) < 2e-4 && Math.abs(s.bendV) + Math.abs(s.warpV) + Math.abs(s.bowV) < 4e-3) s.bend = s.bendV = s.warp = s.warpV = s.bow = s.bowV = 0;
        if (Math.abs(s.dip) < 1e-5 && Math.abs(s.dipV) < 1e-4) s.dip = s.dipV = 0;
      }
      if (s.fed + s.dip >= 1) {
        // Seen from the wall most of the strips stood still while the bar ran up them.
        for (let j = 0; j < s.hung.py.length; j++) s.hung.py[j] -= b.climb * 0.6 * s.speed * dt;
        s.top = s.ride;
        s.rideV = 0.8;
        s.loose = s.hung;
        s.hung = strips(n);
        for (let i = 0; i < n; i++) { s.loose.x[i] = 0; s.loose.pin[i] = 0.02 + 0.13 * dice[9][i]; }
        Object.assign(s, { sheet: false, done: true, spent: true, auto: false, gone: 0, cut: 0, healed: -1, fed: 0, dip: 0, dipV: 0, speed: 0, motor: 0 });
      }
    }
    const out = s.fed + s.dip;
    if (s.sheet && out > 1e-4) swing(s.hung, out, s.speed + s.dipV, clamp(jolt, -40, 40), t, false);
    else for (const a of [s.hung.lean, s.hung.leanV, s.hung.turn, s.hung.turnV]) a.fill(0);
    if (s.gone >= 0) {
      swing(s.loose, 1, 0, 0, t, true);
      s.gone += dt;
      let high = -99;
      for (let i = 0; i < n; i++) high = Math.max(high, s.loose.y[i * N1 + SHRED_LINKS], s.loose.y[i * N1]);
      if (high < -b.floor - 0.1 || s.gone > 3) s.gone = -1;
    }
  }
  return { init, clone, advance };
}
