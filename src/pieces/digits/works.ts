import { clamp, hash } from '../../core';
import { DIGITS_FACES } from './figures';
import { DIGITS_MAX, DIGITS_PITCH } from './shader';

const N = DIGITS_FACES;
const BLANK = N - 1;

/** Everything that moves. Positions of the wheels are counted in faces, lengths in wheel radii. */
export interface DigitsState {
  /** The code as far as it is set. This is the value; the wheels follow it. */
  text: string;
  /** Face at the front, its speed, the face it is going to (NaN: nobody drives it), how it is driven there. */
  p: Float64Array; v: Float64Array; goal: Float64Array; cap: Float64Array; brake: Float64Array;
  /** Height of the detent balls over their seat, and speed. */
  ball: Float64Array; ballV: Float64Array;
  /** Play of the whole row along the shaft. */
  row: number; rowV: number;
  /** Tip of the bolt, from its parked place. */
  bolt: number; boltV: number;
  /** 0 nothing to do, 1 waits for the wheels, 2 first blow, 3 second blow, 4 lets go, 5 goes through, 6 is through. */
  act: number; since: number; blows: number; answer: number;
  /** The second blow has knocked the row out of line, and how long ago it was put right again. */
  hit: boolean; righted: number;
  held: number; gripY: number; gripP: number; wasDown: boolean;
  caret: number; caretV: number; caretY: number; caretYV: number;
}

/** What the mechanism needs to know from outside. */
export interface DigitsRig {
  length: number;
  /** Play between the parked bolt and the first wheel, and its whole way over both shafts. */
  way: number;
  /** Where the tip waits: 0 is the edge of the slot. */
  park: number;
  click: number;
  /** After a refusal: back to blank. */
  clear: boolean;
  locked: boolean;
  seed: number;
  /** 0 open, 1 wrong, 2 right, at a moment of the clock. */
  answer(t: number): number;
  /** The exit: how far wheel i has been let go, 0..1. */
  thrown(t: number, i: number): number;
  /** The film: the one wheel that does not find back into line by itself, or -1. */
  astray(t: number): number;
  /** Which wheel is under the hand, and its place on the way of the drag in faces (up is more). */
  hand(t: number): { wheel: number; at: number; down: boolean };
  /** Where the caret stands for wheel i. */
  place(i: number): [x: number, y: number];
}

export const faceOf = (ch: string | undefined) => (ch === undefined || ch === '' ? BLANK : Number(ch));
/** How far wheel i stands off its seat after a refusal: never two neighbours the same way. */
const lean = (rig: DigitsRig, i: number) => (i % 2 ? 1 : -1) * (0.17 + 0.07 * hash(rig.seed, i, 7));
/** A refused code stands out of line for as long as the page says wrong and nobody has begun a new one. */
const refused = (answer: number, text: string, length: number) => answer === 1 && (text === '' || text.length === length);
const wrap = (n: number) => ((n % N) + N) % N;
/** The turn of the wheel nearest to p that shows this face. */
const near = (p: number, face: number) => face + N * Math.round((p - face) / N);

/** How high a channel edge lifts the ball: 0 in its seat, up on the lip, a little lower on the flat. */
function profile(p: number) {
  const d = Math.abs(p - Math.round(p)); // the seats stand half a face above the figures, so in step with them
  if (d < 0.11) { const s = d / 0.11; return 0.03 * s * s * (3 - 2 * s); }
  return 0.03 - 0.028 * Math.sin(((d - 0.11) / 0.78) * Math.PI);
}

export function digitsRest(rig: DigitsRig, value: string, answer: number): DigitsState {
  const arr = () => new Float64Array(DIGITS_MAX);
  const s: DigitsState = {
    text: value, p: arr(), v: arr(), goal: arr(), cap: arr(), brake: arr(), ball: arr(), ballV: arr(),
    row: 0, rowV: 0, bolt: answer === 2 ? rig.way : rig.park, boltV: 0, act: answer === 2 ? 6 : 0, since: 0, blows: 0, answer, hit: answer === 1, righted: 9,
    held: -1, gripY: 0, gripP: 0, wasDown: false, caret: 0, caretV: 0, caretY: 0, caretYV: 0,
  };
  for (let i = 0; i < DIGITS_MAX; i++) {
    s.goal[i] = faceOf(value[i]);
    s.p[i] = s.goal[i] + (refused(answer, value, rig.length) ? lean(rig, i) : 0);
    s.cap[i] = 46;
    s.brake[i] = 520;
  }
  [s.caret, s.caretY] = rig.place(Math.min(value.length, rig.length - 1));
  return s;
}
export const digitsCopy = (s: DigitsState): DigitsState => ({
  ...s, p: s.p.slice(), v: s.v.slice(), goal: s.goal.slice(), cap: s.cap.slice(), brake: s.brake.slice(), ball: s.ball.slice(), ballV: s.ballV.slice(),
});

/** The bolt holds wheel i once its tip has reached it. */
const caught = (s: DigitsState, i: number) => s.bolt > 0.12 + i * DIGITS_PITCH;

/** Set the row to a text: every wheel whose figure changes turns there by the short way. */
export function digitsSet(s: DigitsState, rig: DigitsRig, value: string) {
  if (value === s.text && s.act >= 2 && s.act <= 4) return; // a refusal is told to the end
  for (let i = 0; i < rig.length; i++) {
    const face = faceOf(value[i]);
    if (i === s.held) continue;
    if (s.goal[i] === s.goal[i] && wrap(s.goal[i]) === face) continue;
    s.goal[i] = near(s.p[i] + clamp(s.v[i] * 0.02, -2, 2), face);
    s.cap[i] = 46;
    s.brake[i] = 520;
  }
  // A new figure: the bolt has to come out first. While the page still says right, it goes in again.
  if (value !== s.text && s.act > 0) { s.act = s.answer === 2 ? 1 : 0; s.since = 0; }
  s.text = value;
}

/** Figure a wheel stands for while it is on its way under a hand. A wheel with set neighbours after it cannot be blank. */
function reading(p: number, mayBlank: boolean) {
  const f = wrap(Math.round(p));
  return f !== BLANK || mayBlank ? f : p - Math.floor(p / N) * N < BLANK || p === Math.round(p) ? 9 : 0;
}
function write(s: DigitsState, i: number, face: number) {
  const set = s.text.length;
  if (i > set) return;
  if (face === BLANK) { if (i === set - 1) s.text = s.text.slice(0, i); }
  else s.text = s.text.slice(0, i) + String(face) + s.text.slice(i + 1);
}

export function digitsStep(s: DigitsState, rig: DigitsRig, t: number, dt: number) {
  const n = rig.length;
  /* 1. The answer of the page */
  const a = rig.answer(t);
  if (a !== s.answer) {
    s.answer = a;
    if (a) { s.act = 1; s.hit = false; s.blows = 0; s.since = 0; }
    else if (s.act < 2 || s.act > 4) { s.act = 0; s.since = 0; }
  }
  s.since += dt;

  /* 2. The hand */
  const h = rig.hand(t);
  if (h.down && !s.wasDown && h.wheel >= 0 && h.wheel < n && !rig.locked) {
    s.held = h.wheel;
    s.gripY = h.at;
    s.gripP = s.p[h.wheel];
  }
  s.wasDown = h.down;
  const astray = rig.astray(t);
  const off = s.hit && (s.act === 4 || (s.act === 0 && refused(s.answer, s.text, n)));
  s.righted = off ? 0 : s.righted + dt;
  /** Where wheel i belongs at the moment. They fall back into line one after another. */
  const home = (i: number) => s.goal[i] + (off || s.righted < i * 0.018 || (s.hit && i === astray) ? lean(rig, i) : 0);
  const free = (i: number) => i <= s.text.length && !caught(s, i);
  if (!h.down && s.held >= 0) {
    // Let go: it keeps the speed of the hand.
    const i = s.held;
    s.held = -1;
    s.goal[i] = free(i) && Math.abs(s.v[i]) > 5 ? NaN : seat(s, i, s.p[i] + s.v[i] * 0.03);
  }

  /* 3. The wheels */
  let quietAll = s.held < 0;
  for (let i = 0; i < n; i++) {
    const loose = rig.thrown(t, i);
    if (loose > 0) {
      // Thrown: the detents have no say any more.
      const want = (i % 2 ? 1 : -1) * (74 + 22 * hash(rig.seed, i, 5));
      s.v[i] += (want * loose - s.v[i]) * Math.min(1, dt * 9);
      s.p[i] += s.v[i] * dt;
      s.goal[i] = NaN;
      quietAll = false;
      continue;
    }
    if (i === s.held) {
      let want = s.gripP + h.at - s.gripY;
      if (!free(i)) want = s.gripP + 0.13 * Math.tanh((want - s.gripP) * 1.4); // it gives a little, and that is all
      else want -= (0.05 + 0.10 * rig.click) * Math.sin(2 * Math.PI * want); // it clings to every seat
      const w = 2 * Math.PI * 15;
      s.v[i] += (w * w * (want - s.p[i]) - 2 * 0.8 * w * s.v[i]) * dt;
      s.p[i] += s.v[i] * dt;
      if (free(i)) write(s, i, reading(s.p[i], i >= s.text.length - 1));
    } else if (s.goal[i] !== s.goal[i]) {
      // Nobody holds it: bearing drag, and every detent takes a little.
      s.v[i] += (-1.6 * s.v[i] - (12 + 26 * rig.click) * Math.sign(s.v[i]) - 160 * rig.click * Math.sin(2 * Math.PI * s.p[i])) * dt;
      s.p[i] += s.v[i] * dt;
      if (Math.abs(s.v[i]) < 7) s.goal[i] = seat(s, i, s.p[i] + s.v[i] * 0.05);
      if (i <= s.text.length) write(s, i, reading(s.goal[i] === s.goal[i] ? s.goal[i] : s.p[i], i >= s.text.length - 1));
    } else {
      const to = home(i), d = to - s.p[i];
      if (caught(s, i)) {
        // The bolt lies in its channel: only the play is left.
        if (Math.abs(d) < 0.3) { s.v[i] += (-90000 * -d - 420 * s.v[i]) * dt; s.p[i] += s.v[i] * dt; }
        else s.v[i] = 0;
      } else if (Math.abs(d) > 0.52 || Math.abs(s.v[i]) > 14) {
        let want = Math.sign(d) * Math.min(s.cap[i], Math.sqrt(2 * s.brake[i] * Math.max(Math.abs(d) - 0.45, 0)) + 4.5);
        want *= 1 - 0.35 * rig.click * Math.cos(2 * Math.PI * s.p[i]) * Math.min(1, 14 / Math.abs(want));
        const go = want - s.v[i];
        // It is driven softly and caught hard.
        const most = (Math.sign(go) === Math.sign(s.v[i]) || Math.abs(s.v[i]) < 1 ? 1100 : 2600) * dt;
        s.v[i] += clamp(go, -most, most);
        s.p[i] += s.v[i] * dt;
      } else {
        // Home stretch: the ball drops into its seat and the wheel swings past by a degree or two.
        const w = 2 * Math.PI * (8.5 + 3 * rig.click), z = 0.8 - 0.36 * rig.click;
        s.v[i] += (w * w * d - 2 * z * w * s.v[i]) * dt;
        s.p[i] += s.v[i] * dt;
        if (Math.abs(d) < 2e-4 && Math.abs(s.v[i]) < 0.02) { s.p[i] = to; s.v[i] = 0; }
      }
      if (Math.abs(home(i) - s.p[i]) > 0.02 || Math.abs(s.v[i]) > 0.6) quietAll = false;
    }
  }
  if (s.goal.some((g, i) => i < n && g !== g)) quietAll = false;

  /* 4. The balls ride on the wheels */
  for (let i = 0; i < n; i++) {
    const lift = profile(s.p[i]);
    const was = s.ball[i];
    s.ballV[i] -= 42 * dt;
    s.ball[i] += s.ballV[i] * dt;
    if (s.ball[i] <= lift) {
      s.ballV[i] = Math.max(-0.2 * s.ballV[i], Math.min(1.1, (lift - was) / dt), 0);
      if (s.ballV[i] < 0.05) s.ballV[i] = 0;
      s.ball[i] = lift;
    }
    if (s.ball[i] > 0.05) { s.ball[i] = 0.05; s.ballV[i] = Math.min(0, s.ballV[i]); }
  }

  /* 5. The bolt */
  const strike = 0.1;
  if (s.act === 1) {
    if (!quietAll) s.since = 0;
    else if (s.since > 0.07) { s.act = s.answer === 2 ? 5 : 2; s.since = 0; s.boltV = 0; }
  }
  if (s.act === 2 || s.act === 3) {
    s.boltV += 260 * dt;
    s.bolt += s.boltV * dt;
    if (s.bolt > strike + s.row) {
      // Steel on steel: the row takes the blow, the bolt is thrown back.
      s.rowV += s.act === 2 ? 6.6 : 8.6;
      s.boltV = -2.4;
      s.blows++;
      if (s.act === 2) for (let i = 0; i < n; i++) s.v[i] += (hash(rig.seed, i, 1) - 0.5) * 6;
      else s.hit = true;
      // The field is empty from the first blow on: whoever types right away loses no figure. The wheels still show what was refused.
      if (rig.clear) s.text = '';
      s.act = s.act === 2 ? 2.5 : 4;
      s.since = 0;
    }
  } else if (s.act === 2.5) {
    s.bolt = Math.max(rig.park, s.bolt + s.boltV * dt);
    if (s.since > 0.13) { s.act = 3; s.boltV = 0; }
  } else if (s.act === 4 && s.since > (rig.clear ? 0.5 : 0.06)) {
    // Long enough to have been seen. Then they lose their setting, each at its own speed.
    if (rig.clear) for (let i = 0; i < n; i++) {
      if (wrap(s.goal[i]) === BLANK) continue;
      const dir = hash(rig.seed, i, 11) < 0.5 ? -1 : 1;
      s.cap[i] = 15 + 24 * hash(rig.seed, i, 3);
      s.brake[i] = 60 + 130 * hash(rig.seed, i, 4);
      s.v[i] += dir * 6;
      let g = near(s.p[i], BLANK);
      while ((g - s.p[i]) * dir < 3) g += dir * N;
      s.goal[i] = g;
    }
    s.act = 0;
  }
  if (s.act === 5) {
    // One clean stroke, and a stop at the end of it.
    s.boltV = Math.min(s.boltV + 85 * dt, rig.way / 0.27);
    const from = Math.floor((s.bolt - 0.12) / DIGITS_PITCH);
    s.bolt += s.boltV * dt;
    const to = Math.floor((s.bolt - 0.12) / DIGITS_PITCH);
    if (to > from && to >= 0 && to < n) { s.v[to] += to % 2 ? 3 : -3; s.ballV[to] += 0.5; }
    if (s.bolt >= rig.way) {
      s.bolt = rig.way;
      if (s.boltV > 3) { s.rowV += 2.4; s.boltV *= -0.1; } else { s.boltV = 0; s.act = 6; }
    }
  } else if (s.act === 0 || s.act === 4 || (s.act === 1 && s.bolt > rig.park)) {
    if (s.bolt > rig.park) {
      s.boltV = Math.max(s.boltV - 260 * dt, -rig.way / 0.16);
      s.bolt = Math.max(rig.park, s.bolt + s.boltV * dt);
      if (s.bolt === rig.park) s.boltV = 0;
    }
  }

  /* 6. The row on its shaft: stiff spring, little play */
  const wr = 2 * Math.PI * 10.5;
  s.rowV += (-wr * wr * s.row - 2 * 0.24 * wr * s.rowV) * dt;
  s.row += s.rowV * dt;
  if (Math.abs(s.row) < 1e-5 && Math.abs(s.rowV) < 1e-3) s.row = s.rowV = 0;

  /* 7. The caret runs to the next place, or to the wheel in hand */
  const [cx, cy] = rig.place(s.held >= 0 ? s.held : s.hit && !off && astray >= 0 ? astray : Math.min(s.text.length, n - 1));
  const wc = 2 * Math.PI * 6;
  s.caretV += (wc * wc * (cx - s.caret) - 2 * 0.78 * wc * s.caretV) * dt;
  s.caret += s.caretV * dt;
  s.caretYV += (wc * wc * (cy - s.caretY) - 2 * 0.9 * wc * s.caretYV) * dt;
  s.caretY += s.caretYV * dt;
}

/** Nothing goes on by itself any more. */
export const digitsCalm = (s: DigitsState, rig: DigitsRig) => (s.act === 0 || s.act === 6) && !s.row && !s.boltV && s.held < 0
  && Math.abs(s.caretV) + Math.abs(s.caretYV) < 0.02 && s.v.every((v, i) => i >= rig.length || v === 0);

/** Where a free wheel comes to rest. Not every wheel may stop at blank. */
function seat(s: DigitsState, i: number, p: number) {
  let g = Math.round(p);
  if (i > s.text.length || (i === s.text.length && s.v[i] === 0 && wrap(Math.round(s.p[i])) === BLANK)) return near(s.p[i], BLANK);
  if (wrap(g) === BLANK && i < s.text.length - 1) g += p < g ? -1 : 1;
  return g;
}
