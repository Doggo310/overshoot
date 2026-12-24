import { clamp, type InputTrack, type Score, at } from '../../core';

/** The visitor's hand on the lens. `s` is a place in the score: the hand only decides how it is travelled. */
export interface HalftoneHand {
  s: number;
  /** Seconds of the score per second. Negative on the way back out. */
  rate: number;
  /** Where it heads when nobody holds it. */
  way: 1 | -1;
  held: boolean;
  depth: number;
  speed: number;
  from: number;
  x: number;
  y: number;
  /** Direction of the drag that counts as forward; zero until the hand has made up its mind. */
  dx: number;
  dy: number;
  /** The dot that is dived into, fractions of the stage. */
  tx: number;
  ty: number;
  moved: boolean;
}

export const HALFTONE_DT = 1 / 120;
/** Depth runs from 0 (first picture) through 1 (inside the dot) to 2 (second picture). */
export function halftoneMoments(score: Score): { start: number; land: number } {
  const k = score.tracks.depth.keys;
  let start = k[0].t;
  let land = k[k.length - 1].t;
  for (const q of k) if (q.v <= 0.001) start = q.t;
  for (let i = k.length - 1; i >= 0; i--) if (k[i].v >= 1.999) land = k[i].t;
  return { start, land };
}

export function halftoneHand(score: Score, stage: () => [number, number], goesOn: () => boolean) {
  const { start, land } = halftoneMoments(score);
  /** When the score is at this depth. */
  const when = (depth: number) => {
    if (depth <= 0) return start;
    if (depth >= 2) return land;
    let [a, b] = [start, land];
    for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (at(score, 'depth', m) < depth) a = m; else b = m; }
    return (a + b) / 2;
  };
  const last = () => (goesOn() ? score.end : score.hold);
  return {
    init: (x: number, y: number): HalftoneHand => ({ s: 0, rate: 1, way: 1, held: false, depth: 0, speed: 0, from: 0, x: 0, y: 0, dx: 0, dy: 0, tx: x, ty: y, moved: false }),
    advance(h: HalftoneHand, t: number, input: InputTrack) {
      const p = input.at(t);
      const dt = HALFTONE_DT;
      const [w, tall] = stage();
      const less = Math.min(w, tall);
      if (p.down && !h.held) {
        h.held = true;
        h.moved = false;
        h.depth = h.from = clamp(at(score, 'depth', Math.min(h.s, score.hold)), 0, 2);
        h.speed = 0;
        [h.x, h.y, h.dx, h.dy] = [p.x, p.y, 0, 0];
        // Nothing shows yet, so the dive may still go anywhere: it goes where the finger is.
        if (h.from < 0.02 || h.from > 1.99) [h.tx, h.ty] = [clamp(p.x, 0.02, 0.98), clamp(p.y, 0.02, 0.98)];
      }
      if (h.held) {
        const mx = ((p.x - h.x) * w) / less;
        const my = ((p.y - h.y) * tall) / less;
        const far = Math.hypot(mx, my);
        if (!h.dx && !h.dy && far > 0.012) {
          h.moved = true;
          // Resting on a picture there is only one way to go; in between, down and right go deeper into the film.
          const sign = h.from < 0.02 ? 1 : h.from > 1.99 ? -1 : Math.abs(my) > Math.abs(mx) ? Math.sign(my) : Math.sign(mx);
          h.dx = (mx / far) * sign;
          h.dy = (my / far) * sign;
        }
        const want = clamp(h.from + (mx * h.dx + my * h.dy) * 1.7, 0, 2);
        // The lens has some weight: it follows the hand, it is not glued to it.
        const k = 26;
        h.speed += (k * k * (want - h.depth) - 2 * k * h.speed) * dt;
        h.depth = clamp(h.depth + h.speed * dt, 0, 2);
        const was = h.s;
        h.s = when(h.depth);
        // Only for the shutter: how fast the hand pulls the film along.
        h.rate = clamp((h.s - was) / dt, -4, 4);
        if (!p.down) {
          h.held = false;
          if (!h.moved) h.way = h.depth >= 1.99 ? -1 : 1;
          else h.way = Math.abs(h.speed) > 0.25 ? (h.speed > 0 ? 1 : -1) : h.depth > 1 ? 1 : h.depth > 0.12 && h.from < 0.02 ? 1 : -1;
          const slope = (at(score, 'depth', h.s + 0.02) - at(score, 'depth', h.s - 0.02)) / 0.04;
          h.rate = h.way * clamp(Math.abs(h.speed) / Math.max(slope, 0.4), 0.3, 2.4);
        }
        return;
      }
      h.rate += (h.way - h.rate) * (1 - Math.exp(-dt / 0.22));
      h.s += h.rate * dt;
      if (h.way < 0 && h.s <= start) { h.s = start; h.rate = 0; }
      if (h.way > 0) h.s = Math.min(h.s, last());
    },
  };
}
