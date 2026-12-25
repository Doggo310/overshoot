import { at, clamp, hash, sampleKeys, smooth, type InputTrack, type Key, type Score } from '../../core';
import type { HangRig } from './word';

const HANG_G = 9.81;
export const HANG_CEILING = 13;
/** Height above the floor at which the brakes catch a sphere, from its underside. */
const HANG_GAP = 0.3;
const HANG_FINE = 240;

export interface HangTune {
  /** Swell, stretch of the wires, head start of the red one in seconds. */
  swell: number;
  stretch: number;
  ahead: number;
  seed: number;
}

/** A command as the machine carries it out: a mass on a spring follows the curve, and its acceleration is known too. */
interface HangServo { from: number; pos: Float32Array; acc: Float32Array }
function hangServo(keys: readonly Key[], omega: number, damp: number): HangServo {
  const from = keys[0].t, n = Math.ceil((keys[keys.length - 1].t - from + 2.4) * HANG_FINE), sub = 4, dt = 1 / HANG_FINE / sub;
  const pos = new Float32Array(n), acc = new Float32Array(n);
  let x = keys[0].v, v = 0, a = 0;
  for (let i = 0; i < n; i++) {
    pos[i] = x; acc[i] = a;
    const c0 = sampleKeys(keys, from + i / HANG_FINE), c1 = sampleKeys(keys, from + (i + 1) / HANG_FINE);
    for (let k = 0; k < sub; k++) { a = omega * omega * (c0 + ((c1 - c0) * (k + 1)) / sub - x) - 2 * damp * omega * v; v += a * dt; x += v * dt; }
  }
  return { from, pos, acc };
}
const hangRead = (s: HangServo, d: Float32Array, t: number) => {
  const f = clamp((t - s.from) * HANG_FINE, 0, d.length - 1.001), i = Math.floor(f);
  return d[i] + (d[i + 1] - d[i]) * (f - i);
};

/** Where everything is. Four numbers each: x, y, z and how far the trolley up in the ceiling is ahead of its sphere. */
export interface HangPose { at: Float32Array; lean: Float32Array; pulse: Float32Array; hit: Float32Array }
export const hangPose = (n: number): HangPose => ({ at: new Float32Array(n * 3), lean: new Float32Array(n), pulse: new Float32Array(n), hit: new Float32Array(n) });

export interface HangDrive {
  pose(t: number, into: HangPose): HangPose;
  /** Middle height of the swell. */
  mean: number;
}

/** All motion in closed form: any moment can be asked for at once, in any order. */
export function hangDrive(rig: HangRig, s: Score, o: HangTune): HangDrive {
  const { count, gx, gz, wx, wy, column } = rig;
  const omega = 15 / Math.sqrt(0.25 + 0.75 * o.stretch), damp = 0.42;
  const hoist = hangServo(s.tracks.hoist.keys, omega, damp), rise = hangServo(s.tracks.rise.keys, omega * 1.25, 0.6);
  const trim = hangServo(s.tracks.trim.keys, omega * 1.5, 0.5);
  const solo = hangServo(s.tracks.solo.keys, 9, 1), slide = hangServo(s.tracks.slide.keys, 14, 1), back = hangServo(s.tracks.back.keys, 14, 1);
  const drop = s.tracks.drop.keys[0].t, end = s.end;
  const each = (id: string) => s.tracks[id].each ?? 0;
  const eh = each('hoist'), es = each('slide'), eb = each('back'), er = each('rise'), ed = each('drop');

  const wide = rig.halfX * 2, tall = rig.frame.tall > rig.frame.wide * 1.08, mean = clamp(rig.frame.foot + rig.frame.tall * 0.42, 1.5, 3.2) + (tall ? 0.5 : 0);
  const crest = (tall ? 0.92 : 0.62) * o.swell * Math.min(1, mean / 2.2), k1 = (2 * Math.PI) / (wide * 0.92), k2 = (2 * Math.PI) / (wide * 0.62);
  /** The slow swell: one long wave with a crest sharper than its trough, and rings running outwards from the red one, which is where they come from. */
  const swell = (x: number, z: number, t: number) => {
    const a = k1 * (x * 0.86 + z * 0.51) - 2.1 * t + 0.6, d = Math.hypot(x - gx[0], z - gz[0]);
    return crest * (Math.sin(a) + 0.2 * Math.sin(2 * a + 1.4) + 0.5 * Math.exp(-d / (0.5 * wide)) * Math.sin(k2 * d - 2.6 * t - 0.3));
  };

  /** Height in the swell, never lower than a hand above the floor. */
  const ride = (i: number, z: number, t: number, big: number) => {
    const least = i ? rig.r + 0.12 : rig.lead + (tall ? 0.6 : 0.86), h = mean + big * swell(gx[i], z, t) - least;
    return least + 0.5 * (h + Math.sqrt(h * h + 0.04));
  };

  /* Who goes when: a front runs outwards from the red one; nobody is quite as quick as the next. */
  const wait = new Float32Array(count), odd = new Float32Array(count);
  let far = 0;
  for (let i = 0; i < count; i++) { wait[i] = Math.hypot(gx[i] - gx[0], (gz[i] - gz[0]) * 1.3); far = Math.max(far, wait[i]); }
  for (let i = 0; i < count; i++) { odd[i] = i ? hash(i, 3, o.seed) : 0; wait[i] = i ? (wait[i] / far) * (rig.columns - 1) : 0; }

  const ring = 40 / Math.sqrt(0.4 + 0.6 * o.stretch), dull = 0.17;
  function pose(time: number, into: HangPose) {
    const { at: p, lean, pulse, hit } = into, final = smooth(end - 0.14, end, time);
    for (let i = 0; i < count; i++) {
      const t = i ? time : time + o.ahead, z = gz[i], r = i ? rig.r : rig.lead, j = i * 3;
      let x: number, y: number, a: number, age = 9, bang = 0;
      if (t < drop) {
        const u = hangRead(hoist, hoist.pos, t - (wait[i] * eh + odd[i] * 0.09)), q = t - wait[i] * es - odd[i] * 0.05;
        const way = i ? slide : solo;
        x = gx[i] + (wx[i] - gx[i]) * hangRead(way, way.pos, q);
        a = (wx[i] - gx[i]) * hangRead(way, way.acc, q);
        const low = ride(i, z, t, at(s, 'swell', t));
        /* the last half metre is trimmed by each winch on its own, all of them at once */
        const loose = i ? (hash(i, 5, o.seed) + hash(i, 6, o.seed) - 1) * 0.55 * (1 - hangRead(trim, trim.pos, t - odd[i] * 0.07)) : 0;
        y = low + (Math.max(wy[i] + loose, r * 1.5) - low) * u;
      } else {
        const gone = t - drop - odd[i] * ed, stop = r + HANG_GAP + (odd[i] - 0.5) * 0.02;
        const high = Math.max(wy[i], stop), last = Math.sqrt((2 * (high - stop)) / HANG_G);
        if (gone < last) y = gone > 0 ? high - 0.5 * HANG_G * gone * gone : high;
        else {
          age = gone - last;
          const v = HANG_G * last, deep = v / ring, room = HANG_GAP - 0.03;
          bang = v;
          y = stop - ((deep * room) / (deep + room)) * 1.25 * Math.exp(-dull * ring * age) * Math.sin(ring * age);
        }
        const front = column[i], q = t - front * eb - odd[i] * 0.05;
        x = wx[i] + (gx[i] - wx[i]) * hangRead(back, back.pos, q);
        a = (gx[i] - wx[i]) * hangRead(back, back.acc, q);
        const u = hangRead(rise, rise.pos, t - front * er - odd[i] * 0.05), full = u + (1 - u) * (i ? final : smooth(end - 0.14, end, time));
        y += (ride(i, z, t - end, 1) - y) * full;
        x += (gx[i] - x) * final;
      }
      p[j] = x; p[j + 1] = y; p[j + 2] = z;
      /* A load on a long wire goes where it should only if the trolley runs ahead of it and brakes behind it. */
      const len = HANG_CEILING - y, b = (a / HANG_G) * len;
      lean[i] = (b / (1 + Math.abs(b) / (0.22 * len))) * (1 - final);
      pulse[i] = age; hit[i] = bang;
    }
    return into;
  }
  return { pose, mean };
}

/** What a hand has done to the wires: how far every sphere is from where the machine wants it, and the visitor's step aside. */
export interface HangHand { u: Float32Array; v: Float32Array; awake: boolean; down: boolean; fromX: number; x: number; y: number; vx: number; vy: number; step: number; pace: number }
export const HANG_DT = 1 / 120;

export interface HangRay { eye: number[]; f: number[]; r: number[]; d: number[] }

export function hangHand(rig: HangRig, drive: HangDrive, ray: (x: number, y: number, t: number, step: number) => HangRay, clip: (t: number) => number) {
  const n = rig.count, base = hangPose(n), { near } = rig;
  let known = -1;
  return {
    init: (): HangHand => ({ u: new Float32Array(n * 3), v: new Float32Array(n * 3), awake: false, down: false, fromX: 0, x: 0, y: 0, vx: 0, vy: 0, step: 0, pace: 0 }),
    clone: (s: HangHand): HangHand => ({ ...s, u: s.u.slice(), v: s.v.slice() }),
    advance(s: HangHand, time: number, input: InputTrack) {
      const touch = input.at(time + HANG_DT * 0.5), dt = HANG_DT;
      if (touch.down && !s.down) { s.fromX = touch.x + s.step / 0.42; s.x = touch.x; s.y = touch.y; s.vx = s.vy = 0; }
      s.down = touch.down;
      if (touch.down) s.awake = true;
      if (!s.awake) return;
      /* the visitor walks a little with the hand */
      const goal = touch.down ? clamp((s.fromX - touch.x) * 0.42, -0.3, 0.3) : 0, w = touch.down ? 9 : 5.2;
      s.pace += (w * w * (goal - s.step) - 2 * (touch.down ? 1 : 0.62) * w * s.pace) * dt;
      s.step += s.pace * dt;

      const t = clip(time);
      if (t !== known) { drive.pose(t, base); known = t; }
      const p = base.at, { u, v } = s;
      let eye = [0, 0, 0], d = [0, 0, -1], push = [0, 0, 0], live = false;
      if (touch.down) {
        const nx = (touch.x - s.x) * 14 * dt + s.x, ny = (touch.y - s.y) * 14 * dt + s.y; // a hand has mass too
        const now = ray(nx, ny, t, s.step), was = ray(s.x, s.y, t, s.step), far = rig.eye[2];
        s.x = nx; s.y = ny;
        eye = now.eye; d = now.d;
        push = [0, 1, 2].map((k) => clamp(((now.d[k] - was.d[k]) * far) / dt, -9, 9));
        live = true;
      }
      const reach = Math.max(0.3, rig.halfX * 0.13);
      let most = 0;
      for (let i = 0; i < n; i++) {
        const j = i * 3, q = i * 4, a = near[q] * 3, b = near[q + 1] * 3, c = near[q + 2] * 3, e = near[q + 3] * 3;
        let fx = 620 * (u[a] + u[b] + u[c] + u[e] - 4 * u[j]) - 8 * u[j] - 1.9 * v[j];
        let fy = 420 * (u[a + 1] + u[b + 1] + u[c + 1] + u[e + 1] - 4 * u[j + 1]) - 46 * u[j + 1] - 3.4 * v[j + 1];
        let fz = 620 * (u[a + 2] + u[b + 2] + u[c + 2] + u[e + 2] - 4 * u[j + 2]) - 8 * u[j + 2] - 1.9 * v[j + 2];
        if (live) {
          const x = p[j] + u[j] - eye[0], y = p[j + 1] + u[j + 1] - eye[1], z = p[j + 2] + u[j + 2] - eye[2], along = x * d[0] + y * d[1] + z * d[2];
          const ox = x - d[0] * along, oy = y - d[1] * along, oz = z - d[2] * along, off = Math.sqrt(ox * ox + oy * oy + oz * oz);
          if (off < reach * 2.4) {
            const near1 = Math.exp((-off * off) / (reach * reach)), out = (360 * reach * near1) / (off + 0.05), grip = 26 * near1;
            fx += ox * out + grip * (push[0] - v[j]);
            fy += (oy * out + grip * (push[1] - v[j + 1])) * 0.5;
            fz += oz * out + grip * (push[2] - v[j + 2]);
          }
        }
        v[j] += fx * dt; v[j + 1] += fy * dt; v[j + 2] += fz * dt;
      }
      for (let j = 0; j < n * 3; j++) { u[j] += v[j] * dt; const m = Math.abs(u[j]) + Math.abs(v[j]) * 0.1; if (m > most) most = m; }
      if (!touch.down && most < 0.0006 && Math.abs(s.step) + Math.abs(s.pace) < 0.0004) { u.fill(0); v.fill(0); s.step = s.pace = 0; s.awake = false; }
    },
  };
}
