import { clamp } from '../../core';

/**
 * A typeface with no fixed proportions: A to Z, the figures and a few marks, each a recipe that takes a
 * box and two stroke weights and draws the letter that belongs in it, from sliver to billboard.
 *
 * Every recipe obeys the same rules, which is what makes them one face at any width:
 *   Terminals are cut level. Rounds have flat sides as soon as there is room for them.
 *   Uprights weigh `v`, levels weigh `b`. A slope weighs whatever a broad nib would give at its angle.
 *   Inner curves are rounder than concentric ones would be, so that a bend is never thinner than its ends.
 */
type StretchRecipe = (q: StretchQuill, w: number, h: number, v: number, b: number) => void;

/** Horizontal width of a slope that runs `dx` over `dy`, drawn with a nib of v by b. */
const stretchNib = (v: number, b: number, dx: number, dy: number) => Math.hypot(v, (b * dx) / Math.max(1e-6, dy));
/** The smaller of the two, with a soft shoulder: weights must not jump while a letter is being stretched. */
const stretchSoftMin = (a: number, b: number) => (a * b) / (a ** 5 + b ** 5) ** 0.2;

/** Writes a path in the letter's own coordinates. `turned` draws it upside down: 9 is a 6. */
export class StretchQuill {
  private ctx!: CanvasRenderingContext2D;
  private x = 0;
  private y = 0;
  private d = 1;
  /** Tension of the curves: 0.55 is a circle, 1 a square. */
  k = 0.6;
  /** Longest a corner may be, against its other side. Shorter ones leave longer flats. */
  reach = 1.3;

  to(ctx: CanvasRenderingContext2D, x: number, y: number, square: number) {
    this.ctx = ctx; this.x = x; this.y = y; this.d = 1;
    this.k = 0.59 + square * 0.2;
    this.reach = 1.45 - square * 0.75;
  }
  turned(w: number, h: number) { this.x += w; this.y += h; this.d = -1; }
  move(x: number, y: number) { this.ctx.moveTo(this.x + x * this.d, this.y + y * this.d); }
  line(x: number, y: number) { this.ctx.lineTo(this.x + x * this.d, this.y + y * this.d); }
  curve(a: number, b: number, c: number, d: number, e: number, f: number) {
    const { x, y, d: s } = this;
    this.ctx.bezierCurveTo(x + a * s, y + b * s, x + c * s, y + d * s, x + e * s, y + f * s);
  }
  shut() { this.ctx.closePath(); }
  /** Clockwise, like everything that is ink. */
  poly(...p: number[]) {
    this.move(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) this.line(p[i], p[i + 1]);
    this.shut();
  }
  box(x: number, y: number, w: number, h: number) { this.poly(x, y, x + w, y, x + w, y + h, x, y + h); }

  /**
   * A corner between the upright x = sx and the level y = ey, whose inside lies towards (dx, dy).
   * `rise`: from the upright to the level, otherwise back. `cut`: the stroke ends at this height,
   * on the upright or, in a low wide letter, part of the way round the bend.
   */
  turn(sx: number, ey: number, dx: number, dy: number, rx: number, ry: number, rise: boolean, cut?: number, start = false) {
    const { k } = this;
    const y0 = ey + dy * ry, y1 = ey + dy * ry * (1 - k), x2 = sx + dx * rx * (1 - k), x3 = sx + dx * rx;
    // From the upright (u = 0) to the level (u = 1).
    let u = 0;
    if (cut !== undefined && (cut - y0) * dy < 0) {
      let lo = 0, hi = 1;
      for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2, n = 1 - m; if ((n * n * n * y0 + 3 * n * n * m * y1 + (3 * n * m * m + m * m * m) * ey - cut) * dy > 0) lo = m; else hi = m; }
      u = lo;
    }
    // The part of the curve from u to 1.
    const n = 1 - u;
    const ax = n * sx + u * sx, ay = n * y0 + u * y1, bx = n * sx + u * x2, by = n * y1 + u * ey, cx = n * x2 + u * x3;
    const px = n * ax + u * bx, py = n * ay + u * by, qx = n * bx + u * cx, qy = n * by + u * ey;
    const sX = n * px + u * qx, sY = n * py + u * qy;
    const go = start ? 'move' : 'line';
    if (rise) {
      if (cut !== undefined && !u) { this[go](sx, cut); this.line(sx, y0); } else this[go](sX, sY);
      this.curve(qx, qy, cx, ey, x3, ey);
    } else {
      this[go](x3, ey);
      this.curve(cx, ey, qx, qy, sX, sY);
      if (cut !== undefined && !u) this.line(sx, cut);
    }
  }

  /** Corner radii of a round part that fills w × h, outside and inside. */
  round(w: number, h: number, v: number, b: number, half = false) {
    const full = half ? w : w / 2;
    const rx = Math.min(full, (h / 2) * this.reach), ry = Math.min(h / 2, full * this.reach);
    const iw = Math.max(0, half ? w - v : w / 2 - v), ih = Math.max(0, h / 2 - b);
    const a = Math.max(0, rx - v), c = Math.max(0, ry - b);
    return { rx, ry, ix: Math.min(iw, Math.max(a, c * 0.75)), iy: Math.min(ih, Math.max(c, a * 0.75)) };
  }
  ring(x: number, y: number, w: number, h: number, v: number, b: number) {
    const { rx, ry, ix, iy } = this.round(w, h, v, b), r = x + w, d = y + h;
    this.turn(x, y, 1, 1, rx, ry, true, undefined, true);
    this.turn(r, y, -1, 1, rx, ry, false);
    this.turn(r, d, -1, -1, rx, ry, true);
    this.turn(x, d, 1, -1, rx, ry, false);
    this.shut();
    this.turn(x + v, d - b, 1, -1, ix, iy, true, undefined, true);
    this.turn(r - v, d - b, -1, -1, ix, iy, false);
    this.turn(r - v, y + b, -1, 1, ix, iy, true);
    this.turn(x + v, y + b, 1, 1, ix, iy, false);
    this.shut();
  }
  /** The bowl of a D: square on the left, where its stem is. */
  bowl(x: number, y: number, w: number, h: number, v: number, b: number, stem = v) {
    const { rx, ry, ix, iy } = this.round(w - stem, h, v, b, true), r = x + w, d = y + h;
    this.move(x, y);
    this.turn(r, y, -1, 1, rx, ry, false);
    this.turn(r, d, -1, -1, rx, ry, true);
    this.line(x, d);
    this.shut();
    const inner = Math.min(ix, w - stem - v);
    this.move(x + stem, d - b);
    this.turn(r - v, d - b, -1, -1, inner, iy, false);
    this.turn(r - v, y + b, -1, 1, inner, iy, true);
    this.line(x + stem, y + b);
    this.shut();
  }
  /** Open on the right between two heights: C, G. */
  open(w: number, h: number, v: number, b: number, top: number, low: number, flat = 0) {
    const { rx, ry, ix, iy } = this.round(w, h, v, b);
    // `flat`: this much of the lower side is upright, where a bar meets it.
    const oy = Math.min(ry, h - low - flat), jy = Math.max(0, Math.min(iy, h - low - flat - b));
    this.turn(w - v, b, -1, 1, ix, iy, true, top, true);
    this.turn(v, b, 1, 1, ix, iy, false);
    this.turn(v, h - b, 1, -1, ix, iy, true);
    this.turn(w - v, h - b, -1, -1, ix, jy, false, low);
    this.turn(w, h, -1, -1, rx, oy, true, low);
    this.turn(0, h, 1, -1, rx, ry, false);
    this.turn(0, 0, 1, 1, rx, ry, true);
    this.turn(w, 0, -1, 1, rx, ry, false, top);
    this.shut();
  }
  /** The lower half of a 3, and of a 5: a level that starts at x, a bowl on the right, a terminal on the left. */
  hook(x: number, y: number, w: number, h: number, v: number, b: number, cut: number) {
    const { rx, ry, ix, iy } = this.round(w, h, v, b), d = y + h;
    this.move(x, y);
    this.turn(w, y, -1, 1, rx, ry, false);
    this.turn(w, d, -1, -1, rx, ry, true);
    this.turn(0, d, 1, -1, rx, ry, false, cut);
    this.turn(v, d - b, 1, -1, ix, iy, true, cut);
    this.turn(w - v, d - b, -1, -1, ix, iy, false);
    this.turn(w - v, y + b, -1, 1, ix, iy, true);
    this.line(x, y + b);
    this.shut();
  }
  /** One side of the spine of an S: upright at both ends, straight with this `slope` for `flat` either side of (mx, my). */
  spine(x0: number, y0: number, mx: number, my: number, x1: number, y1: number, slope: number, flat: number) {
    const f = Math.sign(x1 - x0) * flat, ax = mx - f, ay = my - f * slope, bx = mx + f, by = my + f * slope;
    const a = (ax - x0) * 0.58, c = (x1 - bx) * 0.58;
    this.line(x0, y0);
    this.curve(x0, y0 + (ay - y0) * 0.62, ax - a, ay - a * slope, ax, ay);
    this.line(bx, by);
    this.curve(bx + c, by + c * slope, x1, y1 + (by - y1) * 0.62, x1, y1);
  }
}

/** The width of a slope that has to leave room for itself: `run` says how far it travels, given its width. */
const stretchSlant = (v: number, b: number, dy: number, most: number, run: (s: number) => number) => {
  let s = Math.min(v, most);
  for (let i = 0; i < 5; i++) s = Math.min(most, stretchNib(v, b, run(s), dy));
  return s;
};

const stretchFace: Record<string, StretchRecipe> = {
  A(q, w, h, v, b) {
    const s = stretchSlant(v, b, h, w * 0.42, (s) => (w - s) / 2);
    const tip = s * 1.04, x = (w - tip) / 2; // x: the run of one leg
    const inner = (y: number) => s + x * (1 - y / h);
    const apex = h * (1 - (w / 2 - s) / x), t = b * 0.88;
    const bar = Math.min(h - t * 1.5, Math.max(h * 0.62, apex + (h - apex) * 0.4)), foot = bar + t;
    q.poly(0, h, x, 0, x + tip, 0, w, h, w - s, h, w - inner(foot), foot, inner(foot), foot, s, h);
    q.poly(w / 2, apex, inner(bar), bar, w - inner(bar), bar); // the other way round: a hole
  },
  B(q, w, h, v, b) {
    const m = h * 0.485;
    q.bowl(0, 0, w - v * 0.14, m + b / 2, v, b);
    q.bowl(0, m - b / 2, w, h - m + b / 2, v, b);
  },
  C(q, w, h, v, b) { q.open(w, h, v, b, h * 0.36, h * 0.64); },
  D(q, w, h, v, b) { q.bowl(0, 0, w, h, v, b); },
  E(q, w, h, v, b) {
    const m = h * 0.49 - b / 2, r = w - v * 0.18;
    q.poly(0, 0, w, 0, w, b, v, b, v, m, r, m, r, m + b, v, m + b, v, h - b, w, h - b, w, h, 0, h);
  },
  F(q, w, h, v, b) {
    const m = h * 0.53 - b / 2, r = w - v * 0.25;
    q.poly(0, 0, w, 0, w, b, v, b, v, m, r, m, r, m + b, v, m + b, v, h, 0, h);
  },
  G(q, w, h, v, b) {
    const m = h * 0.49;
    q.open(w, h, v, b, h * 0.33, m, b);
    const x = Math.min(w * 0.54, w - v * 1.4);
    q.box(x, m, w - x, b);
  },
  H(q, w, h, v, b) { q.box(0, 0, v, h); q.box(w - v, 0, v, h); q.box(v * 0.5, h * 0.49 - b / 2, w - v, b); },
  /** As wide as its stem, until there is room for serifs. */
  I(q, w, h, v, b) {
    const s = Math.min(w, v * 1.06);
    q.box((w - s) / 2, 0, s, h);
    if (w - s > 0.5) { q.box(0, 0, w, b); q.box(0, h - b, w, b); }
  },
  J(q, w, h, v, b) {
    const { rx, ry, ix, iy } = q.round(w, h, v, b), cut = h * 0.62;
    q.move(w - v, 0);
    q.line(w, 0);
    q.turn(w, h, -1, -1, rx, ry, true);
    q.turn(0, h, 1, -1, rx, ry, false, cut);
    q.turn(v, h - b, 1, -1, ix, iy, true, cut);
    q.turn(w - v, h - b, -1, -1, ix, iy, false);
    q.shut();
  },
  K(q, w, h, v, b) {
    q.box(0, 0, v, h);
    const m = h * 0.67, run = w - v, s = stretchSlant(v, b, m, run * 0.8, () => run);
    q.poly(w - s, 0, w, 0, v, m, v, (m * (run - s)) / run);
    // The leg starts from the underside of the arm.
    const x = v + run * 0.1, y = m * 0.9, l = stretchSlant(v, b, h - y, run * 0.8, (l) => w - l - x);
    const dx = w - l - x, dy = h - y, t = (h / (dy + (dx * m) / run)) * 1.02;
    q.poly(x - dx * 0.02, y - dy * 0.02, w - dx * t, h - dy * t, w, h, w - l, h);
  },
  L(q, w, h, v, b) { q.poly(0, 0, v, 0, v, h - b, w, h - b, w, h, 0, h); },
  M(q, w, h, v, b) {
    const s = stretchSlant(v * 0.92, b * 0.92, h, w * 0.3, (s) => w / 2 - s);
    const top = Math.max(v, s) * 1.03, tip = s * 0.5, run = w / 2 - tip - (top - s);
    const vee = (h * (w / 2 - top)) / run, at = (h * (v - top + s)) / run;
    q.poly(0, 0, top, 0, w / 2, vee, w - top, 0, w, 0, w, h, w - v, h, w - v, at, w / 2 + tip, h, w / 2 - tip, h, v, at, v, h, 0, h);
  },
  N(q, w, h, v, b) {
    const s = stretchSlant(v, b, h, w * 0.46, (s) => w - s);
    const top = Math.max(s, v) * 1.02, run = w - top * 2 + s, at = (h * (v - top + s)) / run;
    q.poly(0, 0, top, 0, w - v, h - at, w - v, 0, w, 0, w, h, w - top, h, v, at, v, h, 0, h);
  },
  O(q, w, h, v, b) { q.ring(0, 0, w, h, v, b); },
  P(q, w, h, v, b) { q.bowl(0, 0, w, h * 0.58, v, b); q.box(0, 0, v, h); },
  Q(q, w, h, v, b) {
    q.ring(0, 0, w, h, v, b);
    const y = h * 0.66, run = Math.min(w * 0.24, (h - y) * 0.8), s = stretchSlant(v, b, h - y, w * 0.4, () => run), x = w - s - run;
    q.poly(x, y, x + s, y, w, h, w - s, h);
  },
  R(q, w, h, v, b) {
    const m = h * 0.55, low = m - b, from = v * 0.5;
    q.bowl(0, 0, w - v * 0.12, m, v, b);
    q.box(0, 0, v, h);
    // The leg comes out of the bar and goes straight down.
    const { rx, ry, ix, iy } = q.round(w, (h - low) * 1.3, v, b), c = Math.min(rx, w - from), d = Math.min(ix, w - v - from);
    q.move(from, low);
    q.turn(w, low, -1, 1, c, ry, false);
    q.line(w, h);
    q.line(w - v, h);
    q.turn(w - v, m, -1, 1, Math.max(0, d), iy, true);
    q.line(from, m);
    q.shut();
  },
  S(q, w, h, v, b) {
    const { rx, ry, ix, iy } = q.round(w, (h + b) / 2, v, b), cut = h * 0.32, c = h / 2;
    const slope = clamp((Math.min(c - b * 1.5 - iy, iy * 1.5) / Math.max(1, w / 2 - v)) * 0.36, 0, 0.8);
    const t = Math.hypot(b, v * slope) * 1.03; // height of the spine in the middle
    const short = Math.min(c - t / 2 - b - iy, iy * 1.6), long = Math.min(c + t / 2 - ry, ry * 1.5), flat = Math.max(0, w / 2 - v - rx * 1.1);
    q.turn(w - v, b, -1, 1, ix, iy, true, cut, true);
    q.turn(v, b, 1, 1, ix, iy, false);
    q.spine(v, c - t / 2 - short, w / 2, c - t / 2, w, c - t / 2 + long, slope, flat);
    q.turn(w, h, -1, -1, rx, ry, true);
    q.turn(0, h, 1, -1, rx, ry, false, h - cut);
    q.turn(v, h - b, 1, -1, ix, iy, true, h - cut);
    q.turn(w - v, h - b, -1, -1, ix, iy, false);
    q.spine(w - v, c + t / 2 + short, w / 2, c + t / 2, 0, c + t / 2 - long, slope, flat);
    q.turn(0, 0, 1, 1, rx, ry, true);
    q.turn(w, 0, -1, 1, rx, ry, false, cut);
    q.shut();
  },
  T(q, w, h, v, b) { q.box(0, 0, w, b); q.box((w - v) / 2, 0, v, h); },
  U(q, w, h, v, b) {
    const { rx, ry, ix, iy } = q.round(w, h, v, b);
    q.move(w - v, 0);
    q.line(w, 0);
    q.turn(w, h, -1, -1, rx, ry, true);
    q.turn(0, h, 1, -1, rx, ry, false);
    q.line(0, 0);
    q.line(v, 0);
    q.turn(v, h - b, 1, -1, ix, iy, true);
    q.turn(w - v, h - b, -1, -1, ix, iy, false);
    q.shut();
  },
  V(q, w, h, v, b) {
    const s = stretchSlant(v, b, h, w * 0.42, (s) => (w - s) / 2), tip = s * 1.04, x = (w - tip) / 2;
    q.poly(0, 0, s, 0, w / 2, (h * (w / 2 - s)) / x, w - s, 0, w, 0, x + tip, h, x, h);
  },
  W(q, w, h, v, b) {
    const s = stretchSlant(v * 0.94, b * 0.94, h, w * 0.23, (s) => (w - s) / 4), run = (w - s) / 4, vee = h * (1 - s / 2 / run);
    q.poly(0, 0, s, 0, run + s / 2, vee, w / 2 - s / 2, 0, w / 2 + s / 2, 0, w - run - s / 2, vee, w - s, 0, w, 0, w - run, h, w - run - s, h, w / 2, h - vee, run + s, h, run, h);
  },
  X(q, w, h, v, b) {
    const s = stretchSlant(v, b, h, w * 0.46, (s) => w - s), k = (h * s) / (w - s) / 2, c = h * 0.49;
    q.poly(0, 0, s, 0, w / 2, c - k, w - s, 0, w, 0, (w + s) / 2, c, w, h, w - s, h, w / 2, c + k, s, h, 0, h, (w - s) / 2, c);
  },
  Y(q, w, h, v, b) {
    const m = h * 0.6, s = stretchSlant(v, b, m, w * 0.44, () => (w - v) / 2), l = (w - v) / 2;
    q.poly(0, 0, s, 0, w / 2, (m * (w / 2 - s)) / l, w - s, 0, w, 0, l + v, m, l + v, h, l, h, l, m);
  },
  Z(q, w, h, v, b) {
    const s = stretchSlant(v, b, h - b * 2, w * 0.6, (s) => w - s);
    q.poly(0, 0, w, 0, w, b, s, h - b, w, h - b, w, h, 0, h, 0, h - b, w - s, b, 0, b);
  },
  0(q, w, h, v, b) { q.ring(0, 0, w, h, v, b); },
  1(q, w, h, v, b) {
    const s = Math.min(w, v * 1.06);
    q.box((w - s) / 2, 0, s, h);
    if (w - s > 0.5) { q.box(0, 0, w / 2, b); q.box(0, h - b, w, b); }
  },
  2(q, w, h, v, b) {
    const { rx, ry, ix, iy } = q.round(w, h * clamp(0.42 + (h / w) * 0.2, 0.5, 0.62), v, b), cut = h * 0.33, low = h - b;
    // The neck: a bend out of the bowl, then straight to the corner. Its middle is a curve, its sides follow at half a stroke.
    const y = Math.max(ry, b + iy), xm = w - v / 2, ky = y + (low - y) * 0.36;
    let s = v;
    for (let i = 0; i < 4; i++) s = Math.min(w * 0.6, stretchNib(v, b, xm - s / 2, low - ky));
    const dx = s / 2 - xm, dy = low - ky, far = Math.hypot(dx, dy), f = Math.min(0.62, ((ky - y) * 1.7) / far);
    const side = (u: number, way: number) => {
      const n = 1 - u, jx = xm + dx * f, jy = ky + dy * f;
      const px = n * n * n * xm + 3 * n * n * u * xm + 3 * n * u * u * (xm + dx * f * 0.42) + u * u * u * jx;
      const py = n * n * n * y + 3 * n * n * u * (y + (ky - y) * 0.6) + 3 * n * u * u * (ky + dy * f * 0.42) + u * u * u * jy;
      const tx = 6 * n * u * dx * f * 0.42 + 3 * u * u * dx * f * 0.58;
      const ty = 3 * n * n * (ky - y) * 0.6 + 6 * n * u * (ky + dy * f * 0.42 - y - (ky - y) * 0.6) + 3 * u * u * dy * f * 0.58;
      const l = Math.hypot(tx, ty), half = (Math.hypot(v * ty, b * tx) / l / 2) * way;
      q.line(px + (ty / l) * half, clamp(py - (tx / l) * half, way < 0 ? y : 0, low)); // a tight bend must not fold over
    };
    q.turn(0, 0, 1, 1, rx, ry, true, cut, true);
    q.turn(w, 0, -1, 1, rx, ry, false);
    for (let i = 0; i <= 20; i++) side(i / 20, 1);
    q.line(s, low);
    q.line(w, low);
    q.line(w, h);
    q.line(0, h);
    q.line(0, low);
    for (let i = 20; i >= 0; i--) side(i / 20, -1);
    q.turn(w - v, b, -1, 1, ix, iy, true);
    q.turn(v, b, 1, 1, ix, iy, false, cut);
    q.shut();
  },
  3(q, w, h, v, b) {
    const m = h * 0.485, u = w - v * 0.12, x = w * 0.32, a = m + b / 2, cut = h * 0.31;
    const { rx, ry, ix, iy } = q.round(u, a, v, b);
    q.turn(0, 0, 1, 1, rx, ry, true, cut, true);
    q.turn(u, 0, -1, 1, rx, ry, false);
    q.turn(u, a, -1, -1, rx, ry, true);
    q.line(x, a);
    q.line(x, a - b);
    q.turn(u - v, a - b, -1, -1, ix, iy, false);
    q.turn(u - v, b, -1, 1, ix, iy, true);
    q.turn(v, b, 1, 1, ix, iy, false, cut);
    q.shut();
    q.hook(x, a - b, w, h - a + b, v, b, h - cut);
  },
  4(q, w, h, v, b) {
    const over = w * 0.1, x = w - over - v, y = h * 0.8 - b, s = stretchSlant(v, b, y, w * 0.4, (s) => x - s * 0.3), top = x - s * 0.3;
    q.poly(0, y, top, 0, x + v, 0, x + v, y, w, y, w, y + b, x + v, y + b, x + v, h, x, h, x, y + b, 0, y + b);
    q.poly(x, y * (1 - (x - s) / top), s, y, x, y);
  },
  5(q, w, h, v, b) {
    const y = h * 0.37;
    q.poly(0, 0, w * 0.97, 0, w * 0.97, b, v, b, v, y + b, 0, y + b);
    q.hook(0, y, w, h - y, v, b, h * 0.7);
  },
  6(q, w, h, v, b) {
    const y = h * 0.39, { rx, ry, ix, iy } = q.round(w, h, v, b), cut = h * 0.31, low = y + q.round(w, h - y, v, b).ry;
    q.turn(w - v, b, -1, 1, ix, iy, true, cut, true);
    q.turn(v, b, 1, 1, ix, iy, false);
    q.line(v, low);
    q.line(0, low);
    q.turn(0, 0, 1, 1, rx, ry, true);
    q.turn(w, 0, -1, 1, rx, ry, false, cut);
    q.shut();
    q.ring(0, y, w, h - y, v, b);
  },
  7(q, w, h, v, b) {
    const x = w * 0.2, s = stretchSlant(v, b, h - b, w * 0.6, (s) => w - s - x);
    q.poly(0, 0, w, 0, w, b, x + s, h, x, h, w - s, b, 0, b);
  },
  8(q, w, h, v, b) {
    const m = h * 0.485, x = v * 0.1;
    q.ring(x, 0, w - x * 2, m + b / 2, v, b);
    q.ring(0, m - b / 2, w, h - m + b / 2, v, b);
  },
  9(q, w, h, v, b) { q.turned(w, h); stretchFace[6](q, w, h, v, b); },
  '!'(q, w, h, v, b) {
    const s = Math.min(w, v * 1.06), x = (w - s) / 2, d = Math.min(h * 0.2, Math.max(b, s * 0.8));
    q.box(x, 0, s, h - d * 1.5);
    q.box(x, h - d, s, d);
  },
  '?'(q, w, h, v, b) {
    const d = Math.min(h * 0.2, Math.max(b, v * 0.8)), low = h - d * 1.5, m = Math.min(low - b * 0.6, h * 0.56);
    const { rx, ry, ix, iy } = q.round(w, m, v, b), x = (w - v) / 2, cut = h * 0.33;
    q.turn(0, 0, 1, 1, rx, ry, true, cut, true);
    q.turn(w, 0, -1, 1, rx, ry, false);
    q.turn(w, m, -1, -1, rx, ry, true);
    q.line(x + v, m);
    q.line(x + v, low);
    q.line(x, low);
    q.line(x, m - b);
    q.turn(w - v, m - b, -1, -1, ix, iy, false);
    q.turn(w - v, b, -1, 1, ix, iy, true);
    q.turn(v, b, 1, 1, ix, iy, false, cut);
    q.shut();
    q.box(x, h - d, v, d);
  },
  '/'(q, w, h, v, b) { const s = stretchSlant(v, b, h, w * 0.6, (s) => w - s); q.poly(w - s, 0, w, 0, s, h, 0, h); },
  '-'(q, w, h, _v, b) { q.box(0, (h - b) / 2, w, b); },
  '+'(q, w, h, v, b) { q.box(0, (h - b) / 2, w, b); q.box((w - v) / 2, 0, v, h); },
};

/** Share of a box its strokes may take: uprights of the width, levels of the height. */
const stretchPacked: Record<string, [number, number]> = {
  I: [0.42, 0.24], '!': [0.5, 0.24], '-': [1, 0.7], '+': [0.36, 0.36], '/': [0.5, 0.3],
  M: [0.262, 0.24], W: [0.22, 0.24], N: [0.33, 0.24], K: [0.36, 0.24], 4: [0.33, 0.21], 1: [0.42, 0.24],
};

/** Is this character drawn here? Small letters are set as capitals. */
export const stretchDrawn = (ch: string) => { const c = ch.toUpperCase(); return c in stretchFace ? c : ''; };
/** Marks that are one stem and nothing else. */
export const stretchThin = (ch: string) => ch === '!';

/**
 * Draw `ch` into a box. `stem` is the stroke of the whole poster; `lock` = 1 holds every letter to it,
 * 0 lets a big letter have big strokes. `weight` multiplies either. A letter never clogs.
 */
export function drawStretch(q: StretchQuill, ctx: CanvasRenderingContext2D, ch: string, x: number, y: number, w: number, h: number, stem: number, weight: number, lock: number, square: number) {
  const [across, down] = stretchPacked[ch] ?? [0.37, 0.24];
  const own = weight * stem ** lock * (Math.sqrt(w * h) * 0.22) ** (1 - lock);
  let v = stretchSoftMin(own, w * across), b = stretchSoftMin(own * 0.86, h * down);
  // Contrast between uprights and levels is what makes extreme widths look drawn, up to a point.
  v = stretchSoftMin(v, b * 2.7);
  b = stretchSoftMin(b, v * 1.6);
  q.to(ctx, x, y, square);
  stretchFace[ch](q, w, h, v, b);
}
