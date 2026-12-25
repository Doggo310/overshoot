/**
 * Pointer input as a recording. Pieces never read the live pointer: they ask what the pointer was
 * doing at time t. A built-in demo pass, a live gesture and a replayed gesture are the same thing,
 * so anything you do with your finger can be scrubbed afterwards.
 */
export interface Touch {
  /** Seconds on the piece's own clock. */
  t: number;
  /** Position as a fraction of the stage, 0..1. May leave that range while dragging. */
  x: number;
  y: number;
  /** Pressed. */
  down: boolean;
  /** Over the stage at all. */
  over: boolean;
}

/** A value that arrived without a hand on the stage: from the page, a key, a screen reader. */
export interface Signal {
  t: number;
  value: number | boolean | string;
  /** It came from `set({ value })`, not from a key. */
  page?: boolean;
}

const nobody: Touch = { t: 0, x: 0.5, y: 0.5, down: false, over: false };

export class InputTrack {
  touches: Touch[] = [];
  /** Only components have these. */
  signals: Signal[] = [];
  constructor(touches: Touch[] = []) {
    this.touches = touches.slice();
  }
  /** Sample and hold: the latest touch at or before t. Never interpolates towards the future. */
  at(t: number): Touch {
    const a = this.touches;
    let lo = 0;
    let hi = a.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (a[mid].t <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo ? a[lo - 1] : nobody;
  }
  /** Append a touch, dropping anything recorded after it. */
  record(touch: Touch) {
    const a = this.touches;
    while (a.length && a[a.length - 1].t >= touch.t) a.pop();
    a.push(touch);
  }
  /** The signals after `from`, up to and including `to`. */
  sent(from: number, to: number): Signal[] {
    return this.signals.length ? this.signals.filter((s) => s.t > from && s.t <= to) : this.signals;
  }
  get last(): number {
    const [a, b] = [this.touches, this.signals];
    return Math.max(a.length ? a[a.length - 1].t : 0, b.length ? b[b.length - 1].t : 0);
  }
}

/** Build a demo pass from a few poses: [time, x, y, down]. Fills in eased motion at 60 samples/s. */
export function gesture(poses: readonly (readonly [number, number, number, boolean])[]): Touch[] {
  const out: Touch[] = [];
  for (let i = 0; i < poses.length; i++) {
    const [t0, x0, y0, d0] = poses[i];
    const next = poses[i + 1];
    if (!next) {
      out.push({ t: t0, x: x0, y: y0, down: d0, over: d0 });
      break;
    }
    const [t1, x1, y1] = next;
    for (let t = t0; t < t1 - 1e-4; t += 1 / 60) {
      const p = (t - t0) / (t1 - t0);
      const s = p * p * p * (p * (p * 6 - 15) + 10); // minimum-jerk: how a hand actually moves
      out.push({ t, x: x0 + (x1 - x0) * s, y: y0 + (y1 - y0) * s, down: d0, over: true });
    }
  }
  return out;
}
