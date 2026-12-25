import { clamp, type InputTrack, type SimSpec } from '../../core';
import { TALLY_BARS, TALLY_FALL, TALLY_FILL, type TallyPlan } from './plan';

/** A hand among the dots. From its first touch on, the story stands still in the pose it was going to. */
export interface TallyTouch {
  on: boolean;
  pose: number;
  /** The story's own clock stops here. */
  stop: number;
  down: boolean;
  /** When the hand let go; when everything falls back into the bars. */
  up: number;
  fell: number;
  hx: number; hy: number; hvx: number; hvy: number;
  /** In px and px/s. While falling, x and y are where the fall began. */
  x: Float32Array; y: Float32Array; vx: Float32Array; vy: Float32Array; r: Float32Array;
  /** Where each dot belongs. */
  ax: Float32Array; ay: Float32Array;
  /** Bars: the column a dot stands in, counted over all bars, and how high up. -1: in the hand. */
  column: Int16Array; level: Int16Array; grip: Int16Array;
  /** The same, before the fall. */
  oldColumn: Int16Array; oldLevel: Int16Array;
  gripped: number;
  /** The bar that the hand is taking from. */
  source: number;
  wait: Float32Array; long: Float32Array;
}

export const TALLY_DT = 1 / 120;
const TALLY_HANDFUL = 48;
/** Seconds the dots stay as the hand left them. */
const TALLY_PATIENCE = 1.35;

export interface TallyRoom {
  plan: () => TallyPlan;
  size: () => readonly [number, number];
  /** The story's pose and clock for a hand that comes down at t. */
  halt: (t: number) => { pose: number; stop: number };
  /** The story's own places at time t. */
  story: (t: number, x: Float32Array, y: Float32Array, r: Float32Array) => void;
  weight: () => number;
  /** In a loop everything goes back to the first frame; otherwise it stays as it is. */
  home: () => boolean;
}

/** Which bar stands nearest to this x. */
const tallyBar = (p: TallyPlan, x: number) => {
  let best = 0, near = Infinity;
  p.groups.forEach((g, i) => { const d = Math.abs(g.bar.x + g.bar.w / 2 - x); if (d < near) { near = d; best = i; } });
  return best;
};
const tallyColumn = (p: TallyPlan, c: number) => p.groups[Math.floor(c / p.bars.columns)].bar.x + ((c % p.bars.columns) + 0.5) * p.bars.pitch;

/** A falling dot at time t: where it is, and how much of its fall is over. */
export function tallyFalling(s: TallyTouch, p: TallyPlan, i: number, t: number, out: { x: number; y: number; r: number }): number {
  const u = clamp((t - s.fell - s.wait[i]) / s.long[i]), down = s.ay[i] > s.y[i];
  out.x = s.x[i] + (s.ax[i] - s.x[i]) * u * u * (3 - 2 * u);
  out.y = s.y[i] + (s.ay[i] - s.y[i]) * (down ? u * u : u * (2 - u));
  out.r = s.r[i] + (p.r[0] - s.r[i]) * u;
  return u;
}

export function tallyHand(room: TallyRoom): SimSpec<TallyTouch> {
  const dt = TALLY_DT;
  const spot = { x: 0, y: 0, r: 0 };
  let head = new Int32Array(0), next = new Int32Array(0), nx = new Float32Array(0), ny = nx, nr = nx;

  /** Give everybody a place in the bars: the lowest dot gets the lowest one, and lands first. */
  const drop = (s: TallyTouch, t: number) => {
    const p = room.plan(), { columns, base, pitch } = p.bars, [, H] = room.size();
    const rows = Math.max(1, ...p.groups.map((g) => Math.ceil(g.count / columns)));
    s.fell = t;
    s.oldColumn.set(s.column); s.oldLevel.set(s.level);
    let deep = H * 0.3;
    p.groups.forEach((g, gi) => {
      const dots = Array.from({ length: g.count }, (_, k) => g.from + k);
      const still = s.pose === TALLY_BARS;
      // In the bars whoever already stands in a place of his own keeps it.
      const taken = new Set<number>();
      const seat = (i: number, k: number) => {
        s.column[i] = gi * columns + (k % columns); s.level[i] = Math.floor(k / columns);
        s.ax[i] = tallyColumn(p, s.column[i]); s.ay[i] = base - (s.level[i] + 0.5) * pitch;
        taken.add(k);
      };
      const loose = dots.filter((i) => {
        if (!still || s.column[i] < 0 || Math.floor(s.column[i] / columns) !== gi) return true;
        const k = s.level[i] * columns + (s.column[i] % columns);
        if (k >= g.count) return true;
        seat(i, k);
        return false;
      });
      const free = dots.map((_, k) => k).filter((k) => !taken.has(k));
      loose.sort((a, b) => s.y[b] - s.y[a]);
      for (let q = 0; q < loose.length; q += columns) loose.slice(q, q + columns).sort((a, b) => s.x[a] - s.x[b]).forEach((i, k) => seat(i, free[q + k]));
      for (const i of dots) deep = Math.max(deep, s.ay[i] - s.y[i]);
    });
    for (let i = 0; i < p.n; i++) {
      const far = Math.hypot(s.ax[i] - s.x[i], s.ay[i] - s.y[i]);
      s.long[i] = far < 0.3 ? 1e-3 : TALLY_FALL * Math.sqrt(clamp(Math.abs(s.ay[i] - s.y[i]) / deep, 0.16, 1.4));
      const land = (s.level[i] + (s.column[i] % columns) / columns) / rows;
      s.wait[i] = far < 0.3 ? 0 : Math.max(0, land * TALLY_FILL + (s.oldColumn[i] < 0 ? TALLY_FALL - s.long[i] : 0));
    }
    s.pose = TALLY_BARS;
    s.vx.fill(0); s.vy.fill(0); s.grip.fill(0); s.gripped = 0;
  };

  /** Bars: the hand takes a handful out of one and lets it go over another. */
  const pour = (s: TallyTouch, x: number) => {
    const p = room.plan(), { columns, base, pitch } = p.bars, [, H] = room.size(), g = (2 * 0.68 * H) / TALLY_FALL ** 2;
    if (s.down && s.gripped < TALLY_HANDFUL) {
      const reach = Math.max(pitch * 1.7, 15);
      for (let i = 0; i < p.n && s.gripped < TALLY_HANDFUL; i++) {
        if (s.column[i] < 0 || Math.floor(s.column[i] / columns) !== s.source || (s.x[i] - s.hx) ** 2 + (s.y[i] - s.hy) ** 2 > reach * reach) continue;
        // What stood on top of it comes down by one.
        for (let q = 0; q < p.n; q++) if (s.column[q] === s.column[i] && s.level[q] > s.level[i]) s.level[q]--;
        s.column[i] = -1;
        s.grip[i] = ++s.gripped;
      }
    }
    if (!s.down && s.gripped) {
      const high = new Int16Array(columns), to = tallyBar(p, x);
      const count = (bar: number) => { high.fill(0); for (let i = 0; i < p.n; i++) if (Math.floor(s.column[i] / columns) === bar) high[s.column[i] % columns]++; };
      count(to);
      const most = Math.floor((base - p.head - p.type.barFigure * 1.6) / pitch);
      const held = Array.from({ length: p.n }, (_, i) => i).filter((i) => s.grip[i]).sort((a, b) => s.y[b] - s.y[a]);
      let bar = to;
      for (const i of held) {
        let c = 0;
        // The lowest column gets it; of several, the nearest.
        for (let k = 1; k < columns; k++) if (high[k] < high[c] || (high[k] === high[c] && Math.abs(tallyColumn(p, bar * columns + k) - s.x[i]) < Math.abs(tallyColumn(p, bar * columns + c) - s.x[i]))) c = k;
        if (high[c] >= most && bar !== s.source) { bar = s.source; count(bar); c = high.indexOf(Math.min(...high)); }
        s.column[i] = bar * columns + c;
        s.level[i] = high[c]++;
        s.grip[i] = 0;
        s.vx[i] += s.hvx * 0.3; s.vy[i] += s.hvy * 0.4;
      }
      s.gripped = 0;
    }
    const clump = p.r[0] * 1.12;
    for (let i = 0; i < p.n; i++) {
      if (s.grip[i]) {
        const k = s.grip[i], a = k * 2.399963, q = clump * 1.05 * Math.sqrt(k - 0.5), w = 95 - k * 1.1;
        const tx = s.hx + Math.cos(a) * q, ty = s.hy + Math.sin(a) * q;
        s.vx[i] = (s.vx[i] + (tx - s.x[i]) * w * w * dt) / (1 + 2 * w * dt + w * w * dt * dt);
        s.vy[i] = (s.vy[i] + (ty - s.y[i]) * w * w * dt) / (1 + 2 * w * dt + w * w * dt * dt);
        s.x[i] += s.vx[i] * dt; s.y[i] += s.vy[i] * dt;
        continue;
      }
      const tx = s.ax[i] = tallyColumn(p, s.column[i]), ty = s.ay[i] = base - (s.level[i] + 0.5) * pitch;
      if (s.x[i] !== tx) {
        const w = 26;
        s.vx[i] = (s.vx[i] + (tx - s.x[i]) * w * w * dt) / (1 + 2 * w * dt + w * w * dt * dt);
        s.x[i] += s.vx[i] * dt;
        if (Math.abs(s.x[i] - tx) < 0.02 && Math.abs(s.vx[i]) < 1) { s.x[i] = tx; s.vx[i] = 0; }
      }
      if (s.y[i] === ty && !s.vy[i]) continue;
      if (s.y[i] > ty + 0.01) { s.y[i] += (ty - s.y[i]) * Math.min(1, dt * 30); s.vy[i] = 0; continue; }
      s.vy[i] += g * dt;
      s.y[i] += s.vy[i] * dt;
      if (s.y[i] >= ty) { s.y[i] = ty; s.vy[i] = s.vy[i] > pitch * 14 ? -s.vy[i] * 0.16 : 0; }
    }
  };

  /** Everywhere else: the hand ploughs through, the dots shove one another and find their places again. */
  const plough = (s: TallyTouch, t: number) => {
    const p = room.plan(), n = p.n, [W, H] = room.size(), R = Math.max(26, Math.min(W, H) * 0.085), heavy = room.weight();
    let busy = s.down;
    for (let i = 0; !busy && i < n; i++) busy = Math.abs(s.x[i] - s.ax[i]) + Math.abs(s.y[i] - s.ay[i]) > 0.05 || Math.abs(s.vx[i]) + Math.abs(s.vy[i]) > 2;
    if (!busy) return;
    const w = 13 - 5 * heavy, c = 2 * w * (0.95 - 0.3 * heavy), speed = Math.hypot(s.hvx, s.hvy);
    for (let i = 0; i < n; i++) {
      s.vx[i] += ((s.ax[i] - s.x[i]) * w * w - s.vx[i] * c) * dt;
      s.vy[i] += ((s.ay[i] - s.y[i]) * w * w - s.vy[i] * c) * dt;
      s.x[i] += s.vx[i] * dt; s.y[i] += s.vy[i] * dt;
      if (!s.down) continue;
      let dx = s.x[i] - s.hx, dy = s.y[i] - s.hy;
      const reach = R + s.r[i], d2 = dx * dx + dy * dy;
      if (d2 >= reach * reach) continue;
      // Straight ahead of the hand there is no side to give way to: take the one it is on.
      if (d2 < 1) { dx = -s.hvy || 1; dy = s.hvx; }
      const d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d, along = s.vx[i] * ux + s.vy[i] * uy, push = Math.max(0, s.hvx * ux + s.hvy * uy);
      s.x[i] = s.hx + ux * reach; s.y[i] = s.hy + uy * reach;
      if (along < push) { s.vx[i] += ux * (push - along); s.vy[i] += uy * (push - along); }
      // Skin drags a little of what it touches along.
      const drag = Math.min(1, speed / 900) * 0.08;
      s.vx[i] += (s.hvx - s.vx[i]) * drag; s.vy[i] += (s.hvy - s.vy[i]) * drag;
    }
    /* Neighbours may touch but not overlap. Left alone they get softer, so that none stays wedged on the wrong side of another. */
    const firm = s.down ? 1 : 1 - clamp((t - s.up - 0.3) / 0.35);
    if (firm <= 0) return;
    const cell = p.r[s.pose] * 2.2, gw = Math.ceil(W / cell) + 2, gh = Math.ceil(H / cell) + 2;
    if (head.length < gw * gh) head = new Int32Array(gw * gh);
    if (next.length < n) next = new Int32Array(n);
    head.fill(-1);
    const at = (v: number, most: number) => clamp(Math.floor(v / cell) + 1, 0, most - 1);
    for (let i = 0; i < n; i++) { const q = at(s.y[i], gh) * gw + at(s.x[i], gw); next[i] = head[q]; head[q] = i; }
    for (let i = 0; i < n; i++) {
      if (s.x[i] < -cell || s.x[i] > W + cell || s.y[i] < -cell || s.y[i] > H + cell) continue;
      const cx = at(s.x[i], gw), cy = at(s.y[i], gh);
      for (let v = Math.max(0, cy - 1); v <= Math.min(gh - 1, cy + 1); v++) for (let u = Math.max(0, cx - 1); u <= Math.min(gw - 1, cx + 1); u++) {
        for (let j = head[v * gw + u]; j >= 0; j = next[j]) {
          if (j <= i) continue;
          const dx = s.x[j] - s.x[i], dy = s.y[j] - s.y[i], least = (s.r[i] + s.r[j]) * 1.03, d2 = dx * dx + dy * dy;
          if (d2 >= least * least || d2 < 1e-6) continue;
          const d = Math.sqrt(d2), give = (least - d) * 0.42 * firm, ux = dx / d, uy = dy / d;
          s.x[i] -= ux * give; s.y[i] -= uy * give; s.x[j] += ux * give; s.y[j] += uy * give;
          const hit = (s.vx[j] - s.vx[i]) * ux + (s.vy[j] - s.vy[i]) * uy;
          if (hit < 0) { const k = hit * 0.46 * firm; s.vx[i] += ux * k; s.vy[i] += uy * k; s.vx[j] -= ux * k; s.vy[j] -= uy * k; }
        }
      }
    }
  };

  return {
    dt, every: 30,
    init: () => {
      const n = room.plan().n, f = () => new Float32Array(n), h = () => new Int16Array(n);
      return {
        on: false, pose: 0, stop: 0, down: false, up: 0, fell: -1, hx: 0, hy: 0, hvx: 0, hvy: 0,
        x: f(), y: f(), vx: f(), vy: f(), r: f(), ax: f(), ay: f(), column: h(), level: h(), grip: h(), oldColumn: h(), oldLevel: h(), gripped: 0, source: 0, wait: f(), long: f(),
      };
    },
    clone: (s) => {
      const out = { ...s };
      for (const k of ['x', 'y', 'vx', 'vy', 'r', 'ax', 'ay', 'wait', 'long'] as const) out[k] = s[k].slice();
      for (const k of ['column', 'level', 'grip', 'oldColumn', 'oldLevel'] as const) out[k] = s[k].slice();
      return out;
    },
    advance(s, t, input: InputTrack) {
      const touch = input.at(t), p = room.plan(), n = p.n, [W, H] = room.size();
      if (!s.on && !touch.down) return;
      const x = touch.x * W, y = touch.y * H;
      if (!s.on) {
        s.on = true;
        ({ pose: s.pose, stop: s.stop } = room.halt(t));
        if (nx.length !== n) { nx = new Float32Array(n); ny = new Float32Array(n); nr = new Float32Array(n); }
        room.story(Math.max(0, t - dt), nx, ny, nr);
        room.story(t, s.x, s.y, s.r);
        for (let i = 0; i < n; i++) { s.ax[i] = s.x[i]; s.ay[i] = s.y[i]; s.column[i] = -1; }
        if (s.pose === TALLY_BARS) p.groups.forEach((g, gi) => {
          for (let k = 0; k < g.count; k++) { s.column[g.from + k] = gi * p.bars.columns + (k % p.bars.columns); s.level[g.from + k] = Math.floor(k / p.bars.columns); }
        });
      }
      if (s.fell >= 0) {
        if (!touch.down) return;
        // Caught on the way down: the bars take them as they come.
        for (let i = 0; i < n; i++) { tallyFalling(s, p, i, t, spot); nx[i] = spot.x; ny[i] = spot.y; }
        s.x.set(nx); s.y.set(ny); s.r.fill(p.r[0]);
        s.fell = -1;
      }
      if (touch.down && !s.down) { s.hx = x; s.hy = y; s.hvx = s.hvy = 0; s.source = tallyBar(p, x); }
      if (!touch.down && s.down) s.up = t;
      s.down = touch.down;
      if (s.down) {
        // The pointer arrives in steps; a hand does not.
        const k = 1 - Math.exp(-85 * dt), px = s.hx, py = s.hy;
        s.hx += (x - s.hx) * k; s.hy += (y - s.hy) * k;
        s.hvx += ((s.hx - px) / dt - s.hvx) * 0.35; s.hvy += ((s.hy - py) / dt - s.hvy) * 0.35;
      } else if (t - s.up > TALLY_PATIENCE && room.home() && t >= s.stop) return drop(s, t);
      if (t < s.stop) {
        if (nx.length !== n) { nx = new Float32Array(n); ny = new Float32Array(n); nr = new Float32Array(n); }
        room.story(Math.min(t + dt, s.stop), nx, ny, nr);
        for (let i = 0; i < n; i++) { s.x[i] += nx[i] - s.ax[i]; s.y[i] += ny[i] - s.ay[i]; }
        s.ax.set(nx); s.ay.set(ny); s.r.set(nr);
      }
      if (s.pose === TALLY_BARS) pour(s, s.hx);
      else plough(s, t);
    },
  };
}
