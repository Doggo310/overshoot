import { clamp, mix, type InputTrack, type SimSpec } from '../../core';
import { RING_MAX } from './plan';

/** A visitor at the rings. Each has its own mass; near home there is a notch it falls into. */
export interface RingHands {
  /** Nobody has touched anything yet: the score still turns the rings. */
  owned: boolean;
  /** When a hand first reached in: the word that was up then stays up. */
  when: number;
  a: Float64Array;
  v: Float64Array;
  /** 0 free, 1 home, 2 finding its own way. */
  state: Uint8Array;
  aim: Float64Array;
  held: number;
  down: boolean;
  /** Angle of the finger, and where it wants the ring. */
  px: number;
  want: number;
  idle: number;
  next: number;
  /** The ring touched last is the red one; once home it turns black, from here on, this far. */
  red: number;
  drain: number;
  from: number;
  wait: number;
}
export const RING_DT = 1 / 240;
export const RING_BELL = 8.5; // how fast a stopped ring rings, per second
const RING_TAU = Math.PI * 2;
const RING_IDLE = 1.5;

interface RingRoom {
  count: (when: number) => number;
  /** Which ring lies under this point, and at what angle. -1 = none. */
  at: (x: number, y: number, when: number) => [ring: number, angle: number];
  script: (t: number, out: Float64Array) => void;
  red: (t: number) => { ring: number; drain: number; from: number };
  /** May a hand reach in now? Not while the drawers run. */
  open: (t: number) => boolean;
  mass: () => number;
  kick: () => number;
}
const ringNear = (a: number) => a - Math.round(a / RING_TAU) * RING_TAU;

export function ringHands(room: RingRoom): SimSpec<RingHands> {
  const dt = RING_DT;
  const before = new Float64Array(RING_MAX);
  /** Weight of a ring, 0.4 to about 2: the rim is the heavy one. */
  const load = (i: number, n: number) => mix(1, 0.4 + (1.6 * i) / Math.max(1, n - 1), room.mass());
  const land = (s: RingHands, i: number) => {
    const n = room.count(s.when), hit = clamp(s.v[i], -7, 7) * room.kick();
    s.state[i] = 1;
    s.a[i] = 0;
    s.v[i] = clamp(hit, -1.5, 1.5);
    for (const k of [i - 1, i + 1, i - 2, i + 2]) if (k >= 0 && k < n && s.state[k] === 1) s.v[k] += (s.v[i] * 0.55 * load(i, n)) / load(k, n) / Math.abs(k - i) ** 1.5;
  };
  return {
    dt, every: 60,
    init: () => ({ owned: false, when: 0, a: new Float64Array(RING_MAX), v: new Float64Array(RING_MAX), state: new Uint8Array(RING_MAX), aim: new Float64Array(RING_MAX), held: -1, down: false, px: 0, want: 0, idle: 0, next: 0, red: 0, drain: 0, from: 0, wait: 0 }),
    clone: (s) => ({ ...s, a: s.a.slice(), v: s.v.slice(), state: s.state.slice(), aim: s.aim.slice() }),
    advance(s, t, input: InputTrack) {
      const touch = input.at(t), press = touch.down && !s.down && (s.owned || room.open(t));
      if (!s.owned) s.when = t;
      const n = room.count(s.when);
      const [ring, angle] = room.at(touch.x, touch.y, s.when);
      if (press && ring >= 0) {
        if (!s.owned) {
          room.script(Math.max(0, t - dt), before);
          room.script(t, s.a);
          for (let i = 0; i < n; i++) {
            s.v[i] = (s.a[i] - before[i]) / dt;
            s.state[i] = Math.abs(s.a[i]) < 0.05 && Math.abs(s.v[i]) < 1.5 ? 1 : 0;
          }
          Object.assign(s, { owned: true, red: room.red(t).ring, drain: room.red(t).drain, from: room.red(t).from });
        }
        s.held = ring;
        s.px = angle;
        s.want = s.a[ring];
        s.red = ring;
        s.drain = 0;
        s.from = angle;
        s.state[ring] = s.state[ring] === 1 ? 1 : 0;
      }
      if (touch.down === false || press || s.held >= 0) s.down = touch.down;
      if (!touch.down) s.held = -1;
      if (!s.owned) return;
      s.idle = touch.down ? 0 : s.idle + dt;

      // Left alone, it solves itself: one ring after another, the one touched last at the end.
      s.next -= dt;
      if (s.idle > RING_IDLE && s.next <= 0) {
        let pick = -1;
        for (let i = 0; i < n; i++) if (s.state[i] === 0 && i !== s.red && (pick < 0 || Math.abs(ringNear(s.a[i])) < Math.abs(ringNear(s.a[pick])))) pick = i;
        if (pick < 0 && s.state[s.red] === 0 && !s.state.some((k, i) => k === 2 && i < n)) pick = s.red;
        if (pick >= 0) {
          s.a[pick] = ringNear(s.a[pick]);
          s.state[pick] = 2;
          s.aim[pick] = pick === s.red && Math.abs(s.a[pick]) > 0.12 ? -Math.sign(s.a[pick]) * 0.42 : 0;
          s.next = Math.min(0.24, 1.7 / n);
        }
      }

      for (let i = 0; i < n; i++) {
        const m = load(i, n);
        if (i === s.held) {
          const step = ringNear(angle - s.px);
          s.want += step;
          s.px = angle;
          // The notch: within a few degrees of home the ring sits still and the finger slides over it.
          const w = ringNear(s.want), turns = s.want - w, d = Math.abs(w);
          const goal = d < 0.075 ? 0 : d < 0.21 ? Math.sign(w) * 0.21 * ((d - 0.075) / 0.135) ** 0.8 : w;
          if (s.state[i] === 1 && goal !== 0) { s.state[i] = 0; s.a[i] += turns; }
          if (s.state[i] !== 1) {
            const k = 120 * 120, c = 2 * 120;
            const was = ringNear(s.a[i]);
            s.v[i] = (s.v[i] + (turns + goal - s.a[i]) * k * dt) / (1 + c * dt);
            s.a[i] += s.v[i] * dt;
            if (goal === 0 && (Math.abs(ringNear(s.a[i])) < 0.012 || was * ringNear(s.a[i]) < 0)) land(s, i);
            // Its neighbours feel it go by.
            for (const q of [i - 1, i + 1]) if (q >= 0 && q < n && s.state[q] === 1) s.v[q] += ((clamp(s.v[i], -9, 9) * 1.6 * m) / load(q, n)) * dt;
          }
        } else if (s.state[i] === 0) {
          const w = ringNear(s.a[i]);
          s.v[i] -= s.v[i] * (1.5 / m) * dt;
          const stop = (0.9 / m) * dt;
          s.v[i] -= clamp(s.v[i], -stop, stop);
          if (Math.abs(w) < 0.2 && Math.abs(s.v[i]) < 2.4) s.v[i] -= (w * 90 + s.v[i] * 3) * dt;
          s.a[i] += s.v[i] * dt;
          if (Math.abs(w) < 0.2 && Math.abs(s.v[i]) < 2.6 && w * ringNear(s.a[i]) <= 0) land(s, i);
        } else if (s.state[i] === 2) {
          const off = s.aim[i] - s.a[i];
          if (s.aim[i] !== 0) {
            s.v[i] += (off * 95 - s.v[i] * 17) * dt;
            if (Math.abs(off) < 0.02 && Math.abs(s.v[i]) < 0.4) { s.aim[i] = 0; s.v[i] = 0; s.wait = 0.12; }
          } else if (s.wait > 0 && i === s.red) s.wait -= dt;
          else s.v[i] += (Math.sign(off) * Math.min(8, 2.6 + 9 * Math.abs(off)) - s.v[i]) * (16 / m) * dt;
          const was = s.a[i];
          s.a[i] += s.v[i] * dt;
          if (s.aim[i] === 0 && was * s.a[i] <= 0 && !(s.wait > 0 && i === s.red)) land(s, i);
        }
        if (s.state[i] === 1) {
          const k = (RING_TAU * RING_BELL) ** 2;
          s.v[i] = (s.v[i] - s.a[i] * k * dt) / (1 + 40 * dt);
          s.a[i] += s.v[i] * dt;
        }
      }
      if (s.state[s.red] === 1 && s.held !== s.red) s.drain = Math.min(1, s.drain + dt / 0.38);
    },
  };
}
