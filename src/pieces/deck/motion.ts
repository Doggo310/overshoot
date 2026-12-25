import { clamp, type InputTrack, type SimSpec } from '../../core';
import { deckNeedle, deckPivot, deckReach, deckSize, type DeckRecord } from './record';

export const DECK_DT = 1 / 240;
const TURN = Math.PI * 2;

export interface DeckState {
  /** Record: angle and speed. Platter under it: speed. The record only rests on the platter and can slip. */
  turn: number; spin: number; platter: number;
  /** Where the music is, in seconds, and what is still to be made good. */
  value: number; owed: number;
  /** Needle: distance from the middle; how high the arm is (0 = in the groove, 1 = up). */
  r: number; rv: number; up: number; uv: number;
  /** The arm is on its way to another groove. */
  flight: boolean;
  /** Who holds what: nobody, the record, the arm. */
  hand: 0 | 1 | 2;
  down: boolean;
  /** Finger: its angle, the angle it has gathered, a smoothed copy with a speed, and the grip. */
  fa: number; fsum: number; fs: number; fv: number; grip: number;
  /** Motor off: the angle the record is brought to, label upright, and how much of the way counts as music. */
  park: number; counts: number;
  /** Seconds since the needle last landed. */
  landed: number;
  /** Was the motor on a moment ago? */
  on: boolean;
  /** Does it play? In a product a tap on the record changes that. */
  play: boolean;
  /** How long the finger has been down, how far it has turned, and whether it came down on the button. */
  held: number; travel: number; knob: boolean;
  /** The button: how far in, and its sign from play (0) to pause (1). */
  press: number; sign: number;
}

export interface DeckWorld {
  record: DeckRecord;
  duration: number;
  /** Radians per second at speed. */
  speed: number;
  weight: number;
  /** Seconds of music in one turn by hand. */
  gear: number;
  live: boolean;
  /** Shown as a film, the score says when the motor runs and when the arm is up. In a product both follow from `play`. */
  motor(t: number): boolean;
  raised(t: number): boolean;
  /** A point of the stage on the plate, at this moment's camera. */
  pick(x: number, y: number, t: number): [number, number];
  /** Radius of the smallest target, of the button, and size of the head, 1 = as built. */
  thumb: number; cap: number; grip: number;
  /** The angle at which the record is brought to rest; 0 = label upright. */
  upright: number;
  start(): DeckState;
}

export function deckRest(record: DeckRecord, value: number, running: boolean, speed: number): DeckState {
  return {
    turn: 0, spin: running ? speed : 0, platter: running ? speed : 0, value, owed: 0,
    r: record.radius(value), rv: 0, up: running ? 0 : 1, uv: 0, flight: false, hand: 0, down: false,
    fa: 0, fsum: 0, fs: 0, fv: 0, grip: 0, park: 0, counts: 0, landed: 99, on: running,
    play: running, held: 0, travel: 0, knob: false, press: 0, sign: running ? 1 : 0,
  };
}

/** What is under the finger? 2 = the head of the arm, 1 = the record, 0 = nothing. */
export function deckHit(x: number, y: number, r: number, thumb: number, grip: number): 0 | 1 | 2 {
  const n = deckNeedle(r);
  // The head reaches back from the needle towards the pivot.
  const ax = Math.cos(n.turn), ay = Math.sin(n.turn), dx = x - n.x, dy = y - n.y;
  const along = clamp(dx * ax + dy * ay, -0.15 * grip, 0.02);
  if (Math.hypot(dx - ax * along, dy - ay * along) < Math.max(0.07 * grip, thumb)) return 2;
  return Math.hypot(x, y) < 1 ? 1 : 0;
}

/** Longer ways are made by the arm; shorter ones by turning the record. */
export const deckFar = (duration: number) => Math.max(5, duration * 0.012);

/** A finger that comes and goes this fast, without turning anything, has pressed and not held. */
const deckTap = { time: 0.28, turn: 0.07 };

export function deckMotion(w: DeckWorld): SimSpec<DeckState> {
  const { record, duration, speed, weight, gear, live } = w;
  const far = deckFar(duration);
  const slip = speed / (0.3 * weight); // the mat pulls the record along: up to speed in 0.3 s
  const wrap = (a: number) => a - TURN * Math.round(a / TURN);
  const dt = DECK_DT;

  /** Motor off: choose the upright position nearest to where the record would run out. */
  const settle = (s: DeckState, counted: boolean) => {
    const glide = clamp(s.spin * 0.42, -14, 14);
    s.park = w.upright + TURN * Math.round((s.turn + glide - w.upright) / TURN);
    const way = s.park - s.turn;
    s.counts = counted && glide * way > 0 && Math.abs(glide) > 0.6 ? Math.min(1, glide / way) : 0;
  };
  const move = (s: DeckState, seconds: number) => {
    const to = s.value + seconds;
    s.value = live ? clamp(to, 0, duration) : Math.min(to, duration);
  };

  return {
    dt,
    every: live ? 120 : 30, // a record may play for hours: fewer snapshots
    init: w.start,
    clone: (s) => ({ ...s }),
    advance(s, t, input: InputTrack) {
      let on = live ? s.play : w.motor(t);
      const touch = input.at(t);
      if (s.on && !on && !s.hand) settle(s, false);
      s.on = on;

      /* What arrives from the page or the keyboard. */
      for (const signal of input.sent(t - dt, t)) {
        const to = clamp(Number(signal.value) || 0, 0, duration), way = to - (s.value + s.owed);
        if (s.hand) continue; // the hand has the last word
        if (Math.abs(way) > far) { s.value = to; s.owed = 0; s.flight = true; } else if (on) s.owed += way;
        else { s.value = to; s.owed = 0; }
        // Standing still, the record answers a key with one whole turn. A page that sends the time gets none.
        if (!on && way && !signal.page) { s.park = clamp(s.park + TURN * Math.sign(way), TURN * Math.round((s.turn - 9) / TURN), TURN * Math.round((s.turn + 9) / TURN)); s.counts = 0; }
      }

      /* The hand. */
      if (touch.down) {
        const [x, y] = w.pick(touch.x, touch.y, t);
        const a = -Math.atan2(y, x);
        const arm = Math.atan2(y - deckPivot[1], x - deckPivot[0]);
        if (!s.down) {
          s.hand = deckHit(x, y, s.r, w.thumb, w.grip);
          s.held = s.travel = 0;
          s.knob = s.hand === 1 && Math.hypot(x, y) < Math.max(w.cap * 1.2, w.thumb);
          s.value = clamp(s.value + s.owed, live ? 0 : -99, duration);
          s.owed = 0;
          s.fa = a;
          s.fsum = s.fs = s.turn;
          s.fv = 0;
          if (s.hand === 2) { s.flight = false; s.grip = wrap(deckNeedle(s.r).turn - arm); }
        }
        if (s.hand === 1) {
          const step = wrap(a - s.fa);
          // Close to the middle a finger only holds.
          if (Math.hypot(x, y) > Math.max(0.12, w.cap)) { s.fsum += step; s.travel += Math.abs(step); }
          s.fa = a;
        }
        s.held += dt;
        s.down = true;
        if (s.hand === 2) s.fa = arm;
      } else if (s.down) {
        s.down = false;
        const tap = live && s.hand === 1 && s.travel < deckTap.turn && (s.knob || s.held < deckTap.time);
        if (tap) s.on = on = s.play = !s.play;
        if (tap && on && s.value >= duration - 0.05) { s.value = 0; s.flight = true; } // once more from the top
        if (s.hand === 1 && !on) settle(s, !tap);
        s.knob = false;
        if (s.hand === 2) { s.flight = true; s.value = clamp(record.time(s.r), 0, duration); }
        s.hand = 0;
      }

      /* Platter: a heavy thing on a motor. */
      s.platter += clamp(((on ? speed : 0) - s.platter) * 14, -speed / (0.55 * weight), speed / (0.4 * weight)) * dt;

      /* Record. */
      const before = s.turn;
      if (s.hand === 1) {
        // The finger comes in samples; the record follows a smooth copy of it and brings its own mass.
        const fast = 90;
        s.fv += ((s.fsum - s.fs) * fast * fast - 2 * fast * s.fv) * dt;
        s.fs += s.fv * dt;
        const k = 55 / Math.sqrt(weight);
        let pull = (s.fs - s.turn) * k * k + 2 * k * (s.fv - s.spin);
        const edge = live && ((s.value <= 0 && s.fs < s.turn) || (s.value >= duration && s.fs > s.turn));
        if (edge) { pull = -s.spin * 40; s.fsum += (s.turn - s.fs) * 0.5; s.fs = s.turn; } // nothing left to play: the finger slips
        s.spin += clamp(pull, -900 / weight, 900 / weight) * dt;
      } else if (on) {
        const d = s.platter - s.spin;
        s.spin += clamp(d * 60, -slip, slip) * dt;
      } else {
        const k = 7.5 / Math.sqrt(weight);
        s.spin += ((s.park - s.turn) * k * k - 2 * k * s.spin) * dt;
      }
      s.spin = clamp(s.spin, -60, 60);
      s.turn += s.spin * dt;
      const counted = s.hand === 1 ? 1 : on ? (live || s.up < 0.02 ? 1 : 0) : s.hand ? 0 : s.counts;
      if (s.hand !== 2) move(s, (s.turn - before) * counted * (on && !s.hand ? 1 / speed : gear / TURN));
      if (s.owed) {
        const pay = s.owed * (1 - Math.exp(-dt / 0.09));
        s.value += pay;
        s.owed = Math.abs(s.owed) < 0.002 ? 0 : s.owed - pay;
      }

      if (live && s.play && !s.down && !s.flight && s.value + s.owed >= duration) s.play = false; // played out
      s.press += ((s.knob ? 1 : 0) - s.press) * (1 - Math.exp(-dt * 45));
      s.sign += ((on ? 1 : 0) - s.sign) * (1 - Math.exp(-dt * 20));

      /* Arm. */
      const raise = s.hand === 2 || s.flight || (live ? !s.play : w.raised(t));
      const home = record.radius(s.value);
      if (s.hand === 2) {
        const want = clamp(deckReach(s.fa + s.grip), deckSize.inner, deckSize.outer + 0.06);
        const k = 60;
        s.rv += ((want - s.r) * k * k - 2 * k * s.rv) * dt;
        s.r += s.rv * dt;
        s.value = clamp(record.time(s.r), 0, duration);
      } else if (raise) {
        if (s.up > 0.45 || !s.flight) {
          const k = 13;
          s.rv += ((home - s.r) * k * k - 2 * k * s.rv) * dt;
          s.r += s.rv * dt;
        }
        if (s.flight && s.up > 0.45 && Math.abs(home - s.r) < 0.0015 && Math.abs(s.rv) < 0.03) s.flight = false;
      } else {
        s.r = home;
        s.rv = 0;
      }
      // Up by a lever, down by its own weight, against oil.
      s.uv += (raise ? (1 - s.up) * 900 - 60 * s.uv : -26 - 7 * s.uv) * dt;
      s.up += s.uv * dt;
      s.landed += dt;
      if (s.up < 0) {
        if (s.uv < -0.8) s.landed = 0;
        s.up = 0;
        s.uv = s.uv < -0.8 ? -s.uv * 0.22 : 0;
      }
    },
  };
}
