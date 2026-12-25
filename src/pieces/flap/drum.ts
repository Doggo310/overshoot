import { clamp, hash, smooth, type InputTrack } from '../../core';

export const FLAP_DT = 1 / 240;

/** One drum. `path` is the row of leaves that will pass the window, `code` = character * 2 + (1 when the leaf is red). */
export interface FlapDrum {
  path: readonly number[];
  /** Leaves turned so far, counted along the path. Whole numbers are where a drum can rest. */
  at: number;
  /** Leaves per second. */
  v: number;
  /** Leaves let go so far; when the last three were, and how long each of them takes to fall. */
  gone: number;
  a: number; b: number; c: number;
  da: number; db: number; dc: number;
  /** The front leaf held away from its stop by a finger, in radians, and how fast it moves. */
  lift: number; dl: number;
}
export interface FlapState {
  drums: FlapDrum[];
  hand: { on: boolean; cell: number; from: number; y: number; x: number; pull: boolean; fast: number };
  text: string;
  /** Everything in more of a hurry than usual. */
  rush: number;
}
export const flapClone = (s: FlapState): FlapState => ({ drums: s.drums.map((d) => ({ ...d })), hand: { ...s.hand }, text: s.text, rush: s.rush });
export const flapDrum = (code: number): FlapDrum => ({ path: [code], at: 0, v: 0, gone: 0, a: -9, b: -9, c: -9, da: 0.1, db: 0.1, dc: 0.1, lift: 0, dl: 0 });

/** A leaf leaves its stop when the drum has gone this far. */
const FLAP_LET = 0.1;

/**
 * The fall of one leaf, worked out once: gravity on a plate that hangs on its edge, the push of the drum, the air
 * it has to move aside, the stop, one small bounce. Angle by time, where time 1 is the slap.
 */
const flapFall = (() => {
  const n = 400, out = new Float32Array(n + 1), dt = 1 / 4000;
  const run = (put?: (t: number, a: number) => void) => {
    let a = 0.02, v = 2.6, hits = 0, first = 0;
    for (let i = 0; i < 4000; i++) {
      v += (420 * Math.sin(a) - 0.115 * v * Math.abs(v)) * dt;
      a += v * dt;
      if (a >= Math.PI) { a = Math.PI; v *= hits++ ? 0 : -0.115; first ||= i * dt; if (hits > 1) v = 0; }
      put?.(i * dt, a);
    }
    return first;
  };
  const slap = run();
  run((t, a) => { const k = Math.round((t / slap) * (n / 2)); if (k <= n) out[k] = a; });
  out[0] = 0;
  return out;
})();
export const flapAngle = (p: number) => {
  if (p <= 0) return 0;
  const k = p * 200;
  if (k >= 400) return Math.PI;
  const i = Math.floor(k);
  return flapFall[i] + (flapFall[i + 1] - flapFall[i]) * (k - i);
};
/** The time at which a falling leaf passes an angle. */
const flapWhen = (a: number) => { let i = 0; while (i < 200 && flapFall[i] < a) i++; return i / 200; };

export interface FlapWorks {
  count: number;
  /** Leaves per second of a sound motor. */
  speed: number;
  /** Seconds from letting go to the slap. */
  fall: number;
  seed: number;
  start: () => string;
  /** Seconds the drums are ahead of the score: a film begins with leaves in the air. */
  lead: number;
  /** What a cell should show for a text, or nothing if it is not concerned. */
  aim(text: string): Int32Array;
  /** The leaves from one to another in the order they hang on the drum. */
  run(from: number, to: number, text: string, cell: number, round: boolean): number[];
  /** Orders without a hand: from the page, or from the score. */
  told(t: number, s: FlapState, set: (text: string) => void, home: (cell: number) => void): void;
  /** The finger of the film: a pull on one cell, 0 = away, 1 = over the top. */
  finger(t: number): { cell: number; pull: number } | null;
  /** Where a point of the stage lies on the board: cell, and height above its hinge in leaves. */
  spot(x: number, y: number, t: number): { cell: number; y: number; x: number };
}

export function flapWorld(w: FlapWorks) {
  /** Motors out of the same box are not equally strong. */
  const motor = Float32Array.from({ length: w.count }, (_, i) => 0.92 + 0.16 * hash(i + 1, w.seed, 5));
  const init = (): FlapState => {
    const text = w.start();
    return { drums: Array.from(w.aim(text), (c) => flapDrum(Math.max(0, c))), hand: { on: false, cell: -1, from: 0, y: 0, x: 0, pull: false, fast: 0 }, text, rush: 1 };
  };
  /** Leaves that have been let go stay as they are; what follows them is hung anew. */
  const route = (d: FlapDrum, more: number[]) => {
    const keep = Math.max(0, d.gone - 3);
    d.path = [...d.path.slice(keep, d.gone + 1), ...more];
    d.at -= keep;
    d.gone -= keep;
  };
  const goal = (d: FlapDrum) => d.path[d.path.length - 1];
  const send = (s: FlapState, text: string) => {
    const aim = w.aim(text);
    let moved = false;
    for (let i = 0; i < w.count; i++) {
      const d = s.drums[i];
      if (aim[i] < 0 || aim[i] === goal(d)) continue;
      moved = true;
      route(d, w.run(d.path[d.gone], aim[i], text, i, false));
    }
    // Typed past the last cell: nothing to show for it but the last leaf, which shrugs.
    if (!moved && text === s.text) { const d = s.drums[w.count - 1]; if (d.at >= d.path.length - 1) d.dl = 9; }
    s.text = text;
  };
  const round = (s: FlapState, i: number, hurry: number) => {
    const d = s.drums[i], left = d.path.length - 1 - d.gone;
    if (left < 6) route(d, [...d.path.slice(d.gone + 1), ...w.run(goal(d), goal(d), s.text, i, true)]);
    d.v = Math.max(d.v, w.speed * hurry);
  };
  /** A fast drum throws its leaves; still, none lands before the one in front of it. `part` = how much of the way is behind it. */
  const letGo = (d: FlapDrum, t: number, part = 0) => {
    const slap = d.a + d.da;
    d.c = d.b; d.dc = d.db; d.b = d.a; d.db = d.da;
    d.da = Math.max(Math.min(w.fall, 2.5 / Math.max(d.v, 1)), slap - t + 0.004);
    d.a = t - part * d.da;
    d.gone++;
  };

  const advance = (s: FlapState, t: number, input: InputTrack) => {
    w.told(t, s, (text) => send(s, text), (i) => { route(s.drums[i], w.run(s.drums[i].path[s.drums[i].gone], 0, s.text, i, true)); });
    /* the finger */
    const q = input.at(t - w.lead), h = s.hand;
    let held = -1, want = 0;
    const film = w.finger(t - w.lead);
    if (q.down) {
      const p = w.spot(q.x, q.y, t - w.lead);
      h.fast += (Math.hypot(p.x - h.x, p.y - h.y) / FLAP_DT - h.fast) * 0.05;
      if (!h.on) { h.on = true; h.cell = p.cell; h.from = p.y; h.pull = p.y > 0; h.fast = 0; }
      else if (p.cell !== h.cell) {
        // Across the cells: every leaf that is brushed goes over, and its drum goes round.
        if (p.cell >= 0) round(s, p.cell, clamp(0.5 + h.fast * 0.06, 0.6, 1.9));
        if (h.cell >= 0 && s.drums[h.cell].lift > 0.25) round(s, h.cell, 1);
        h.cell = p.cell; h.pull = false;
      }
      h.x = p.x; h.y = p.y;
      if (h.cell >= 0 && (h.pull || Math.abs(p.y - h.from) < 0.2)) {
        held = h.cell;
        want = h.pull ? 0.3 + Math.max(0, h.from - p.y) * (1.5 / Math.max(0.35, h.from)) : 0.16;
      }
    } else { h.on = false; h.cell = -1; }
    if (film && film.pull > 0) { held = film.cell; want = film.pull * 1.75; }

    /* the drums */
    for (let i = 0; i < w.count; i++) {
      const d = s.drums[i], end = d.path.length - 1, still = d.at >= end;
      if (held === i && still) {
        d.dl = (want - d.lift) * 45;
        d.lift += d.dl * FLAP_DT;
        if (d.lift > 1.45) {
          // Over the top: it falls on by itself and has pulled the drum along.
          round(s, i, 2.1);
          letGo(d, t, flapWhen(d.lift));
          d.at = d.gone - 1 + FLAP_LET;
          d.lift = d.dl = 0;
          h.pull = false; h.cell = -1;
        }
        continue;
      }
      if (d.lift > 0 || d.dl > 0) {
        d.dl -= (still ? 60 : 300) * FLAP_DT * 2.4;
        d.lift += d.dl * FLAP_DT;
        if (d.lift <= 0) { d.lift = 0; d.dl = d.dl < -2.2 ? -d.dl * 0.16 : 0; }
      }
      if (still) continue;
      const left = end - d.at;
      // However long the way, nobody waits longer than a few seconds; the last leaves come one by one.
      // A drum that was thrown by hand coasts until the brake takes it.
      const pace = Math.max(w.speed, end / 3.1) * s.rush * motor[i] * (0.34 + 0.66 * smooth(0.2, 3.4, left));
      d.v += (pace - d.v) * (1 - Math.exp(-FLAP_DT / (pace > d.v ? 0.05 : left > 6 ? 0.4 : 0.07)));
      d.at = Math.min(end, d.at + d.v * FLAP_DT);
      while (d.gone < end && d.at >= d.gone + FLAP_LET) { letGo(d, t); d.lift = d.dl = 0; }
      if (d.at >= end) { d.at = end; d.v = 0; }
    }
  };
  /** The leaf that stands behind a letter at rest. */
  const after = (code: number, text: string, cell: number) => w.run(code, code, text, cell, true)[0] ?? code;
  return { init, advance, clone: flapClone, after };
}
