import { clamp, hash, smooth, type InputTrack } from '../../core';
import { TEAR_N, tearCut, tearEnd, tearPoint, tearReach, type TearCut } from './paper';

/** Where everything is at one moment, whether the score or a hand put it there. */
export interface TearPose {
  /** Which picture is on top: 0 = from, 1 = to. */
  top: number;
  cut: TearCut | null;
  /** How far the tear has run. */
  tip: number;
  /** How far each half stands up at the fold and at its free end, 0..1. */
  lift: number[];
  tail: number[];
  /** 0 on the table, 1 out of the picture. */
  go: number[];
  strain: number;
  /** Set by a hand, see TearGrip. */
  mode?: number;
}

export const TEAR_DT = 1 / 240;
export interface TearGrip extends TearPose {
  /** 0 nobody has touched it, 1 held but whole, 2 tearing, 3 both halves in the air, 4 lying still. */
  mode: number;
  speed: number;
  slope: number;
  stuck: boolean;
  /** Stops so far: every one holds on for a different time. */
  stops: number;
  /** It will finish by itself. */
  loose: boolean;
  held: boolean;
  gx: number; gy: number;
  vl: number[]; vt: number[]; vg: number[];
  since: number;
}

export const tearGrip = (): TearGrip => ({
  top: 0, cut: null, tip: 0, lift: [0, 0], tail: [0, 0], go: [0, 0], strain: 0,
  mode: 0, speed: 0, slope: 0, stuck: true, stops: 0, loose: false, held: false, gx: 0, gy: 0, vl: [0, 0], vt: [0, 0], vg: [0, 0], since: 0,
});
export const tearGripCopy = (s: TearGrip): TearGrip => ({
  ...s, cut: s.cut && { ...s.cut, path: s.cut.path.slice() }, lift: s.lift.slice(), tail: s.tail.slice(), go: s.go.slice(), vl: s.vl.slice(), vt: s.vt.slice(), vg: s.vg.slice(),
});

export interface TearDesk { hw: number; hh: number; seed: number; weight: number; pose: (t: number) => TearPose }

/** One step of a sheet in somebody's hand. */
export function tearHandle(s: TearGrip, t: number, input: InputTrack, desk: TearDesk) {
  const { hw, hh, seed, weight } = desk;
  const dt = TEAR_DT;
  const touch = input.at(t + dt), was = input.at(t - 0.05);
  const x = (touch.x - 0.5) * 2 * hw, y = (touch.y - 0.5) * 2 * hh;
  const vx = touch.down && was.down ? ((touch.x - was.x) * 2 * hw) / 0.05 : 0, vy = touch.down && was.down ? ((touch.y - was.y) * 2 * hh) / 0.05 : 0;

  if (s.mode === 0) {
    if (!touch.down) return;
    // The hand takes over from the score wherever that had got to.
    const p = desk.pose(t);
    s.top = p.top; s.tip = p.tip; s.lift = p.lift.slice(); s.tail = p.tail.slice(); s.go = p.go.slice(); s.strain = p.strain;
    s.cut = p.cut && p.tip > 0 ? { ...p.cut, path: p.cut.path.slice() } : null;
    s.mode = p.go[0] > 0 || p.go[1] > 0 ? 3 : s.cut ? 2 : 4;
    s.vg = [2, 1.4];
  }
  s.since += dt;

  const grabbed = touch.down && !s.held;
  if (grabbed) { s.held = true; s.gx = x; s.gy = y; s.stuck = true; }
  const pull = s.held ? Math.hypot(x - s.gx, y - s.gy) : 0;

  if (s.mode === 4 && s.held && pull > 0.012) begin(s, x - s.gx, y - s.gy, desk);
  if (s.mode === 4 && !touch.down) s.held = false;

  let want = 0;
  if (s.mode === 2 && s.cut) {
    const c = s.cut;
    const along = (x - c.ex) * c.ax + (y - c.ey) * c.ay, aside = (x - c.ex) * c.ay - (y - c.ey) * c.ax;
    const v = vx * c.ax + vy * c.ay;
    if (s.held && !touch.down) {
      s.held = false;
      // Far enough, or with enough swing, and the rest goes by itself. Otherwise the sheet lies back down.
      const swing = lastSpeed(input, t, c, hw, hh);
      s.loose = s.tip / c.end + 0.3 * Math.max(0, swing) > 0.62;
      s.speed = s.loose ? Math.max(s.speed, swing, 1.2) : 0;
    }
    let goal = s.tip;
    if (s.held) goal = Math.max(s.tip, 0.06 * smooth(0.005, 0.03, pull) + along * smooth(0.03, 0.13, pull));
    if (s.loose) goal = c.end + 0.3;
    const tension = goal - s.tip;
    const grip = s.stops ? 1 : 0.2; // the first nick takes no effort
    if (s.stuck && tension > grip * (0.03 + 0.075 * hash(s.stops, seed, 7) * (1 - 0.5 * clamp(v)) + 0.02 * weight)) s.stuck = false;
    if (s.stuck) s.speed = 0;
    else {
      const top = s.loose ? 3.4 : Math.min(6, 0.35 + tension * 17);
      s.speed += (top - s.speed) * (1 - Math.exp(-dt * (s.loose ? 5 : 34)));
      if (!s.loose && tension < 0.012) { s.stuck = true; s.stops++; }
    }
    // It creeps a little even while it holds.
    const step = (s.speed + (s.stuck && s.held ? 0.05 * clamp(tension * 14) : 0)) * dt;
    if (step > 0) steer(s, step, s.held ? aside : null, Math.max(0.05, along - s.tip), desk);
    s.strain += (clamp(tension * 9) * (s.stuck ? 1 : 0.4) - s.strain) * (1 - Math.exp(-dt * 24));
    want = s.held ? clamp(0.2 + s.tip / c.end * 0.75 + tension * (s.stuck ? 1.4 : 0.4)) * smooth(0, 0.05, Math.max(pull, s.tip)) : s.loose ? 1 : 0;
    if (s.tip >= c.end) {
      s.mode = 3; s.held = false; s.stuck = true;
      const f = clamp(s.speed / 4, 0.3, 1.4);
      // The half on the side the hand was going leaves first.
      const first = vx * c.ay - vy * c.ax > 0.3 ? 1 : 0;
      s.vg = first ? [0.2 * f, 1.2 * f] : [1.2 * f, 0.2 * f];
    }
  }
  if (s.mode === 3) {
    want = 1;
    for (const i of [0, 1]) {
      s.vg[i] += (s.vg[i] > s.vg[1 - i] ? 8.5 : 5) * (1.25 - 0.5 * weight) * dt;
      s.go[i] += s.vg[i] * dt;
    }
    s.strain *= 1 - dt * 12;
    if (Math.min(s.go[0], s.go[1]) >= 1) {
      s.mode = 4; s.top = 1 - s.top; s.cut = null; s.tip = 0; s.go = [0, 0]; s.lift = [0, 0]; s.tail = [0, 0]; s.vl = [0, 0]; s.vt = [0, 0]; s.vg = [0, 0];
      s.speed = 0; s.loose = false; s.strain = 0; s.slope = 0;
      // Still holding on? Then the hand has hold of the next sheet.
      if (touch.down) { s.held = true; s.gx = x; s.gy = y; }
    }
  }
  // Two springs a side: the fold answers the hand, the free end comes after it.
  const w = 26 - 9 * weight;
  for (const i of [0, 1]) {
    const falling = want < s.lift[i];
    const k = w * (i ? 0.86 : 1) * (falling ? 0.42 : 1);
    s.vl[i] += (k * k * (want * (i ? 0.88 : 1) - s.lift[i]) - 2 * 0.8 * k * s.vl[i]) * dt;
    s.lift[i] += s.vl[i] * dt;
    const e = k * 0.62;
    s.vt[i] += (e * e * (s.lift[i] - s.tail[i]) - 2 * 0.5 * e * s.vt[i]) * dt;
    s.tail[i] += s.vt[i] * dt;
    if (s.lift[i] < 0) { s.lift[i] = 0; s.vl[i] = Math.max(0, s.vl[i]); }
    if (s.tail[i] < 0) { s.tail[i] = 0; s.vt[i] = -0.25 * s.vt[i]; }
  }
}

/** Speed of the finger along the tear just before it left. */
function lastSpeed(input: InputTrack, t: number, c: TearCut, hw: number, hh: number) {
  const a = input.at(t - 0.005), b = input.at(t - 0.07);
  if (!b.down) return 0;
  return ((a.x - b.x) * 2 * hw * c.ax + (a.y - b.y) * 2 * hh * c.ay) / 0.065;
}

/** The tear comes in from the nearest edge behind the pull and heads for the hand. */
function begin(s: TearGrip, dx: number, dy: number, desk: TearDesk) {
  const { hw, hh } = desk;
  const n = Math.hypot(dx, dy) || 1;
  const gx = clamp(s.gx, -hw + 0.01, hw - 0.01), gy = clamp(s.gy, -hh + 0.01, hh - 0.01);
  let best = 1e9, ax = dx / n, ay = dy / n, reach = 0;
  for (let i = -8; i <= 8; i++) {
    const f = i * 0.13, c = Math.cos(f), q = Math.sin(f);
    const X = (dx * c - dy * q) / n, Y = (dx * q + dy * c) / n;
    const far = tearReach(gx, gy, -X, -Y, hw, hh), cost = (far + 0.12) * (1 + 1.5 * f * f);
    if (cost < best) { best = cost; ax = X; ay = Y; reach = far; }
  }
  const ex = gx - ax * reach, ey = gy - ay * reach;
  // The axis leans towards where the hand is going; the path starts straight at the hand and bends into it.
  const mx = ax + dx / n, my = ay + dy / n, m = Math.hypot(mx, my) || 1;
  s.cut = tearCut(ex, ey, mx / m, my / m, hw, hh);
  s.slope = 0;
  s.tip = 0;
  s.stuck = true;
  s.mode = 2;
  s.cut.end = tearEnd(s.cut, hw, hh);
}

/** Lay the path down as the tip runs: it wants to go to the hand, the grain lets it turn only so fast. */
function steer(s: TearGrip, step: number, aside: number | null, room: number, desk: TearDesk) {
  const c = s.cut!;
  const ds = c.span / (TEAR_N - 1);
  const i0 = Math.min(TEAR_N - 1, Math.floor(s.tip / ds));
  const here = c.path[i0];
  const aim = aside === null ? 0 : clamp((aside - here) / Math.max(room, 0.06), -0.75, 0.75);
  s.slope += (aim - s.slope) * (1 - Math.exp(-step * 26));
  s.tip += step;
  const i1 = Math.min(TEAR_N - 1, Math.floor(s.tip / ds));
  if (i1 === i0) return;
  for (let i = i0 + 1; i < TEAR_N; i++) c.path[i] = i <= i1 ? c.path[i - 1] + s.slope * ds : c.path[i1];
  const [x, y] = tearPoint(c, s.tip);
  if (s.tip > 0.06 && (Math.abs(x) > desk.hw + 0.01 || Math.abs(y) > desk.hh + 0.01)) c.end = s.tip;
  else c.end = Math.max(s.tip + 0.02, tearEnd(c, desk.hw, desk.hh));
}

