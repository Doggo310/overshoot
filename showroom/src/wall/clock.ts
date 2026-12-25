import { signal } from '../lib/signal';

/**
 * The one clock the whole wall runs on. It behaves like a reel, not like a variable: it spins up,
 * it coasts when flicked, and it brakes when stopped. Everything on the wall only ever reads `t`.
 */
export class Clock {
  t = 0;
  /** Seconds of time per second of real time. 1 while playing. */
  v = 0;
  readonly playing = signal(true);
  /** A hand is on the reel. */
  held = false;
  /** Called after every step, with the mode the pieces should be in. */
  onstep: (mode: 'run' | 'scrub' | 'rest') => void = () => {};
  /** Someone has moved or started it. Until then a calm wall keeps its poster frames. */
  touched = false;
  private raf = 0;
  private last = 0;
  private resting = false;

  start() {
    if (this.raf) return;
    this.last = performance.now();
    this.resting = false;
    this.raf = requestAnimationFrame(this.step);
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
  get running() { return this.raf !== 0; }

  toggle() {
    this.touched = true;
    this.playing.set((p) => !p);
    this.wake();
  }
  grab() {
    this.touched = this.held = true;
    this.v = 0;
    this.wake();
  }
  /** Move the reel by hand. */
  move(dt: number) {
    this.t += dt;
    this.wake();
  }
  /** Let go with a speed; the clock finds its own pace again from there. */
  release(v: number) {
    this.held = false;
    this.v = Math.max(-24, Math.min(24, v));
    this.wake();
  }
  /** One frame at a time, paused. */
  nudge(dt: number) {
    this.touched = true;
    this.playing.set(false);
    this.v = 0;
    this.t = Math.round((this.t + dt) * 60) / 60;
    this.wake();
  }
  wake() { this.resting = false; }

  private step = (now: number) => {
    this.raf = requestAnimationFrame(this.step);
    const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000)); // a frame's own time may lie before start() was called
    this.last = now;
    if (this.resting) return;
    if (this.held) return this.onstep('scrub');
    const goal = this.playing() ? 1 : 0;
    // Braking is quicker than spinning up; a hard flick coasts longest.
    const grip = goal ? 4.2 : 7;
    this.v += (goal - this.v) * (1 - Math.exp(-grip * dt));
    if (Math.abs(goal - this.v) < 0.02) this.v = goal;
    this.t += this.v * dt;
    if (this.v === 1) return this.onstep('run');
    if (this.v !== 0 || goal) return this.onstep('scrub'); // a first frame that took no time is not a stop
    this.resting = true;
    this.onstep('rest');
  };
}
