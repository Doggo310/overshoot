import { clamp, type InputTrack } from '../../core';

/** Steps per second: the way over the middle takes thirty milliseconds, so they are short. */
export const LEVER_DT = 1 / 720;

/** `x` runs from -1 (one stop) to 1 (the other); 0 is dead centre. */
export interface LeverState {
  x: number; v: number;
  /** What rings after the blow: the lever itself, and the plate that took it. */
  ring: number; ringV: number;
  flex: number; flexV: number;
  /** The lamp on its cable. */
  sway: number; swayV: number;
  /** Light of the lamp, and what the eye has got used to. */
  light: number; used: number;
  on: boolean;
  /** A finger that flicks it over: the side it goes to, or 0. */
  push: number;
  /** The stop it touched last, and whether it has run away from the film's finger since. */
  last: number; away: boolean;
  down: boolean; held: boolean; moved: boolean;
  gx: number; gy: number; from: number;
}

export interface LeverSetup {
  on: boolean;
  /** Stiffness of the spring, 1 = as designed. */
  force: number;
  /** Size of the stage in px, and how far across it the tip travels from stop to stop. */
  stage: [number, number];
  travel: number;
  /** The hand of the film: where it wants the lever, how firmly it holds it. Nobody in live mode. */
  hand: ((t: number) => [where: number, grip: number]) | null;
}

const LEVER_HUMP = 0.3; // where the spring resists most

/** Over-centre spring: pushes to the nearer stop, hardest just before the middle, and not at all in the middle. */
const leverSpring = (x: number) => (2 * LEVER_HUMP * x) / (x * x + LEVER_HUMP * LEVER_HUMP);

export const leverClone = (s: LeverState): LeverState => ({ ...s });

export function leverRest(on: boolean): LeverState {
  return {
    x: on ? 1 : -1, v: 0, ring: 0, ringV: 0, flex: 0, flexV: 0, sway: 0, swayV: 0, light: on ? 1 : 0, used: on ? 1 : 0,
    on, push: 0, last: on ? 1 : -1, away: false, down: false, held: false, moved: false, gx: 0, gy: 0, from: 0,
  };
}

export function leverAdvance(s: LeverState, t: number, input: InputTrack, o: LeverSetup) {
  const dt = LEVER_DT, spring = 760 * o.force;
  for (const m of input.sent(t - dt, t)) {
    s.on = !!m.value;
    s.push = s.on ? 1 : -1;
    s.held = false;
  }

  /* ---- the hand ---- */
  const touch = input.at(t);
  let want = 0, grip = 0, firm = 4.2, only = 0;
  if (touch.down && !s.down) { s.held = true; s.moved = false; s.gx = touch.x; s.gy = touch.y; s.from = s.x; s.push = 0; }
  if (s.held) {
    const dx = (touch.x - s.gx) * o.stage[0], dy = (touch.y - s.gy) * o.stage[1];
    if (Math.abs(dx) > 4 || Math.abs(dy) > 9) s.moved = true;
    // A finger that only rests on it already leans on the spring.
    want = s.moved ? s.from + (2 * dx) / o.travel : s.on ? 0.62 : -0.62;
    grip = 1;
    if (!touch.down) {
      s.held = false;
      grip = 0;
      if (!s.moved) { s.on = !s.on; s.push = s.on ? 1 : -1; }
    }
  } else if (o.hand && !touch.down && t < (input.touches[0]?.t ?? 1e9) && t < (input.signals[0]?.t ?? 1e9)) {
    [want, grip] = o.hand(t);
    // One fingertip against the lever: it can push, not hold, so past the middle the lever leaves it behind.
    firm = 9.5; only = -s.last;
    if (!grip) s.away = false;
    else if (s.away || s.x * only > 0.05) { s.away = true; grip = 0; }
  }
  s.down = touch.down;

  /* ---- the lever ---- */
  let pull = grip * spring * firm * clamp(want - s.x, -0.9, 0.9);
  if (only && pull * only < 0) pull = grip = 0;
  let force = spring * leverSpring(s.x) + pull - s.v * (2.5 + grip * 70);
  if (s.push) {
    if (s.x * s.push > 0.14) s.push = 0;
    else force += s.push * spring * 2.3;
  } else if (!grip && Math.abs(s.x) < 0.02 && Math.abs(s.v) < 0.5) force += s.on ? 60 : -60; // nothing stays on the edge
  s.v += force * dt;
  s.x += s.v * dt;
  if (Math.abs(s.x) >= 1) {
    const side = Math.sign(s.x);
    s.x = s.last = side;
    if (s.v * side > 0) {
      const hit = s.v;
      s.v = Math.abs(hit) > 3 ? -0.17 * hit : 0;
      if (Math.abs(hit) > 3) {
        s.ringV += hit * 0.16;
        s.flexV += hit * 0.05;
        s.swayV += hit * 0.008;
      }
    }
  }
  if (!s.push && (s.x > 0.02 || s.x < -0.02)) s.on = s.x > 0;

  /* ---- what answers ---- */
  const wr = 6.2832 * 21, wf = 6.2832 * 8.5, ws = 6.2832 * 0.42;
  s.ringV += (-wr * wr * s.ring - 2 * 0.13 * wr * s.ringV) * dt; s.ring += s.ringV * dt;
  s.flexV += (-wf * wf * (s.flex - pull * 0.0000045) - 2 * 0.3 * wf * s.flexV) * dt; s.flex += s.flexV * dt;
  s.swayV += (-ws * ws * s.sway - 2 * 0.11 * ws * s.swayV) * dt; s.sway += s.swayV * dt;

  /* ---- the light: the contact closes just past the middle; before it does, it spits ---- */
  const spit = s.x > -0.2 && s.x <= 0.04 && grip ? 0.05 * clamp((s.x + 0.2) / 0.2) * Math.max(0, Math.sin(t * 211) * Math.sin(t * 87 + 1)) : 0;
  const want_ = s.x > 0.04 ? 1 : spit;
  s.light += (want_ - s.light) * Math.min(1, dt / (want_ > s.light ? 0.013 : 0.026));
  s.used += (s.light - s.used) * Math.min(1, dt / (s.light > s.used ? 0.15 : 0.13));
}
