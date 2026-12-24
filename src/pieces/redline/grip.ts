import { clamp } from '../../core';
import { redlineProject, type RedlineCamera, type Vec3 } from './scene';

/** How the pencil is held: the way its barrel goes on the page (0 = to the right, π/2 = towards the reader), and how steeply. */
export interface RedlineGrip { turn: number; rise: number }

/**
 * An editor does not cover the sentence being corrected. Try a handful of grips and keep the one whose
 * barrel hides the fewest letters from the camera, all along the way the point has to go.
 */
export function redlineGrip(c: RedlineCamera, way: { x: number; y: number }[], letters: [number, number, number, number][], lamp: Vec3, girth: number, last?: RedlineGrip): RedlineGrip {
  let best: RedlineGrip = { turn: 0.5, rise: 0.5 };
  let least = Infinity;
  const stops = way.length > 7 ? Array.from({ length: 7 }, (_, i) => way[Math.round((i * (way.length - 1)) / 6)]) : way;
  const covered = (x: number, y: number, r: number) => letters.some((b) => x > b[0] - r && x < b[2] + r && y > b[1] - r && y < b[3] + r);
  for (const rise of [0.36, 0.5, 0.66]) {
    for (let k = -5; k <= 5; k++) {
      const turn = 0.2 + k * 0.24;
      const d: Vec3 = [Math.cos(rise) * Math.cos(turn), Math.cos(rise) * Math.sin(turn), Math.sin(rise)];
      const facing = clamp(-(d[0] * c.fwd[0] + d[1] * c.fwd[1] + d[2] * c.fwd[2]));
      let cost = facing ** 2 * 5 + Math.abs(turn - 0.1) * 1.2 + (last ? Math.abs(turn - last.turn) * 0.7 : 0);
      for (const q of stops) {
        let seen = 0;
        for (let far = girth * 3; far < 1600; far += girth * 1.5) {
          const p: Vec3 = [q.x + d[0] * far, q.y + d[1] * far, d[2] * far];
          const [x, y] = redlineProject(c, p);
          if (Math.abs(x) > 1 || Math.abs(y) > 1) break;
          seen++;
          // What the camera would see there, and where the shadow falls.
          const hide = c.eye[2] / (c.eye[2] - p[2]), dark = lamp[2] / Math.max(1, lamp[2] - p[2]);
          if (covered(c.eye[0] + (p[0] - c.eye[0]) * hide, c.eye[1] + (p[1] - c.eye[1]) * hide, girth)) cost += 1.6 / stops.length;
          if (covered(lamp[0] + (p[0] - lamp[0]) * dark, lamp[1] + (p[1] - lamp[1]) * dark, 0)) cost += 0.2 / stops.length;
        }
        cost += Math.max(0, 9 - seen) * 0.5 / stops.length; // a stub is no pencil
      }
      if (cost < least) { least = cost; best = { turn, rise }; }
    }
  }
  return best;
}
