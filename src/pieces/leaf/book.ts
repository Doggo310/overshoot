import { clamp, mix, smooth, type InputTrack } from '../../core';

/*
 * The book as bodies. Lengths are in page widths, measured from the spine: u runs from the spine to the
 * fore-edge, v along the spine, z towards the reader. A leaf is a curve in the (u, z) plane, described by
 * the angle at its root and the angle at its tip. As long as both stay in order from leaf to leaf, no
 * leaf can pass through another, however hard they are thrown.
 */
export const LEAF_ACROSS = 33; // points from the spine to the fore-edge
export const LEAF_ROWS = 9;    // curves along the spine: the corner that is held leads the others
export const LEAF_DT = 1 / 240;

export interface LeafState {
  /** How many leaves the thumb has let go, and how fast. */
  u: number; vu: number;
  /** The thumb: 0 = away, 1 = the block is bowed. */
  press: number; vPress: number;
  /** The camera: 0 = square and exact, 1 = standing back. */
  out: number; vOut: number;
  /** A hand has taken over from the score. */
  hand: boolean; down: boolean; from: number; base: number; aim: number; pace: number;
  /** Where along the spine it holds. */
  grip: number;
  /** The slap of the last leaf, and the time since. */
  slap: number; since: number;
  root: Float32Array; tip: Float32Array; vRoot: Float32Array; vTip: Float32Array; go: Float32Array;
}

export interface LeafCue { riffle: number; press: number; camera: number }
export interface LeafMake { count: number; stiff: number; cue: (t: number) => LeafCue; along: (x: number, y: number) => [number, number] }

const BOW = 0.52;
/** How far from the spine a page has come to lie flat. */
const GUTTER = 0.24;

/** Angles of a leaf that the thumb still holds. `d` is how far its turn has come: 0 = next, 1 = let go. */
const held = (d: number) => 0.55 * Math.exp(Math.min(d, 0) * 0.75) + clamp(d) * 0.95;

export function leafWorld(o: LeafMake) {
  const n = o.count;
  const arrays = ['root', 'tip', 'vRoot', 'vTip', 'go'] as const;
  const init = (): LeafState => ({
    u: 0, vu: 0, press: 0, vPress: 0, out: 0, vOut: 0, hand: false, down: false, from: 0, base: 0, aim: 1, pace: 0, grip: 0.2, slap: 0, since: 9,
    root: new Float32Array(n + 1), tip: new Float32Array(n + 1), vRoot: new Float32Array(n + 1), vTip: new Float32Array(n + 1), go: new Float32Array(n + 1),
  });
  const clone = (s: LeafState): LeafState => {
    const c = { ...s };
    for (const k of arrays) c[k] = s[k].slice();
    return c;
  };
  const busy = (s: LeafState) => {
    for (let i = 0; i <= n; i++) if (Math.abs(s.vTip[i]) > 0.05 || (s.tip[i] > 0.004 && s.tip[i] < Math.PI - 0.02)) return true;
    return false;
  };

  function lead(s: LeafState, t: number, input: InputTrack) {
    const dt = LEAF_DT;
    const touch = input.at(t);
    if (touch.down) {
      const [c, v] = o.along(touch.x, touch.y);
      if (!s.down) Object.assign(s, { down: true, hand: true, from: c, base: s.u, grip: clamp(v) });
      const pull = s.from - c;
      const slack = Math.sign(pull) * Math.max(0, Math.abs(pull) - 0.035);
      const want = clamp(s.base + (slack / 0.6) * n, 0, n);
      s.vu = clamp((want - s.u) * 26, -110, 110);
      const press = 0.45 + 0.55 * smooth(0, 0.05, Math.abs(pull));
      s.vPress += ((press - s.press) * 420 - s.vPress * 38) * dt;
    } else if (s.hand) {
      if (s.down) {
        s.down = false;
        // Which way it goes on: where the hand was throwing, else on to the end, unless next to nothing was turned.
        const tap = Math.abs(s.u - s.base) < 0.4;
        s.aim = s.vu < -5 ? 0 : s.vu > 2 || s.u > 1 || (tap && s.u < 0.5) ? 1 : 0;
        s.pace = clamp(Math.abs(s.vu), n * 0.85, 120);
      }
      const left = s.aim ? n - s.u : s.u;
      // The last few always take their time.
      const want = (s.aim ? 1 : -1) * Math.min(s.pace, 5 + left * 6);
      s.vu = left > 1e-3 ? s.vu + (want - s.vu) * 14 * dt : 0;
      const press = left > 0.02 ? 1 : 0;
      s.vPress += ((press - s.press) * (press ? 420 : 900) - s.vPress * (press ? 38 : 56)) * dt;
    } else {
      const q = o.cue(t + dt);
      const u = clamp(q.riffle) * n;
      s.vu = (u - s.u) / dt;
      s.u = u;
      s.vPress = (q.press - s.press) / dt;
      s.press = q.press;
      s.vOut = (q.camera - s.out) / dt;
      s.out = q.camera;
      return;
    }
    s.u = clamp(s.u + s.vu * dt, 0, n);
    s.press = clamp(s.press + s.vPress * dt, 0, 1.2);
    if (s.press < 1e-4 && !s.down) s.press = 0;
    const away = s.down || s.press > 0.02 || (s.u > 0.001 && s.u < n - 0.001) || busy(s) ? 1 : 0;
    const k = away ? 7 : 11;
    s.vOut += ((away - s.out) * k * k - s.vOut * 2 * k) * dt;
    s.out += s.vOut * dt;
    if (!away && s.out < 2e-4) s.out = s.vOut = 0;
  }

  function advance(s: LeafState, t: number, input: InputTrack) {
    const dt = LEAF_DT;
    lead(s, t, input);
    s.since += dt;
    const { root, tip, vRoot, vTip, go } = s;
    const bend = mix(110, 620, o.stiff);   // how firmly the tip follows the root
    const loss = 2 * Math.sqrt(bend) * 0.34;
    const drag = mix(0.34, 0.12, o.stiff);
    const rate = Math.abs(s.vu);
    for (let i = 0; i <= n; i++) {
      const d = i === n ? Math.min(0, s.u - n) : s.u - i;
      const lying = tip[i] === 0 && root[i] === 0;
      if (d < -9 && lying) continue;
      if (d >= 1 && root[i] === Math.PI && tip[i] === Math.PI) continue;
      let a = root[i], b = tip[i], va = vRoot[i], vb = vTip[i];
      const flying = d >= 1 || a > 1.2;
      if (flying) {
        const way = d >= 1 ? 1 : -1;
        if (!go[i]) go[i] = clamp(10 + rate * 0.17, 10, 22);
        const gone = way > 0 ? a : Math.PI - a;
        // The spring that was bent into the leaf throws it past the top; from there it falls on its own air.
        if (gone < 1.75) va += (way * go[i] - va) * 46 * dt;
        else {
          const gap = Math.PI - gone;
          va += way * (60 * smooth(1.5, 2.2, gone)) * dt - va * (1 + 0.55 / (gap + 0.07)) * dt;
        }
        vb += (30 * -Math.cos(b) * 0.55 - drag * vb * Math.abs(vb)) * dt;
        vb += (bend * (a - b) - loss * (vb - va)) * dt;
        if (d < 1 && a < 1.6) go[i] = 0;
      } else {
        go[i] = 0;
        const grip = Math.min(1, s.press);
        if (grip > 0.02 && d > -9) {
          const want = held(d) * grip;
          // A thumb that is taken away lets go; it does not push the page down.
          const hold = want < b && s.vPress < -0.5 ? 0 : 1;
          vb += (2300 * (want - b) - 84 * vb) * grip * hold * dt;
          va += (1500 * (want * 0.3 - a) - 70 * va) * hold * dt;
        }
        // Nobody holds it: it sinks, and has to press the air out from under itself.
        const free = 1 - Math.min(1, grip * 3);
        if (free > 0) {
          vb += free * (-17 * Math.cos(b) - vb * (2.4 + 0.3 / (b + 0.05))) * dt;
          va += free * (-24 * Math.cos(a) + 40 * (b * 0.45 - a) - va * 5) * dt;
        }
      }
      a += va * dt;
      b += vb * dt;
      if (a > Math.PI) { a = Math.PI; va = 0; }
      if (a < 0) { a = 0; va = 0; }
      const most = Math.PI + (Math.PI - a) * 0.8;
      if (b > most) { b = most; vb *= -0.18; if (Math.abs(vb) < 0.25) vb = 0; }
      if (b < -a * 0.8) {
        if (i === n && vb < -0.6 && s.press < 0.3) { s.slap = Math.min(1, -vb / 3); s.since = 0; }
        b = -a * 0.8;
        vb *= -0.2;
        if (Math.abs(vb) < 0.25) vb = 0;
      }
      if (d < 0 && s.press === 0 && a < 0.002 && b < 0.002 && Math.abs(vb) < 0.3) a = b = va = vb = 0;
      if (d >= 1 && Math.PI - a < 0.002 && Math.abs(b - Math.PI) < 0.002) { a = b = Math.PI; va = vb = 0; }
      root[i] = a; tip[i] = b; vRoot[i] = va; vTip[i] = vb;
    }
    // Leaves push each other but never change places.
    for (let i = 1; i <= n; i++) {
      if (root[i] > root[i - 1]) {
        root[i] = root[i - 1];
        const v = (vRoot[i] + vRoot[i - 1]) / 2;
        vRoot[i] = Math.min(vRoot[i], v);
        if (root[i - 1] < Math.PI) vRoot[i - 1] = Math.max(vRoot[i - 1], v);
      }
      if (tip[i] > tip[i - 1] && tip[i - 1] < Math.PI) {
        tip[i] = tip[i - 1];
        const v = (vTip[i] + vTip[i - 1]) / 2;
        vTip[i] = Math.min(vTip[i], v);
        vTip[i - 1] = Math.max(vTip[i - 1], v);
      }
    }
  }
  return { init, clone, advance };
}

/** One leaf ready to be drawn: rows of points, x z angle. */
export interface LeafCurve { /** Every row is the same: only the first one was worked out. */ flat: boolean; /** The light was worked out for each row. */ lit: boolean; x: Float32Array; z: Float32Array; a: Float32Array; near: Float32Array; far: Float32Array }
export const leafCurve = (): LeafCurve => {
  const f = () => new Float32Array(LEAF_ACROSS * LEAF_ROWS);
  return { flat: false, lit: false, x: f(), z: f(), a: f(), near: f(), far: f() };
};

/**
 * Lay out one row of a leaf. The curve grows from the root angle to the tip angle; a bow adds an arch between
 * two fixed ends. `rise` is how far above its own root the leaf comes to lie: all roots meet in the spine.
 * `steep` is the slope it leaves the spine with, downwards: the page opposite goes up with the same one, so that
 * paper runs through the fold in one line.
 */
const spine = Array.from({ length: LEAF_ACROSS }, (_, k) => k / (LEAF_ACROSS - 1));
const cosines = spine.map((s) => Math.cos(Math.PI * s)), nears = spine.map((s) => Math.exp(-((s / GUTTER) ** 2)));
let curls: number[] = [], curled = NaN;

export function leafShape(c: LeafCurve, row: number, root: number, tip: number, bow: number, z0: number, curl: number, rise: number, steep = 0) {
  let x = 0, z = z0, before = root + bow;
  if (curl !== curled) { curled = curl; curls = spine.map((s) => s ** curl); }
  const lies = rise !== 0 || steep !== 0, less = (1 - Math.cos(root)) / 2, straight = tip === root && !bow;
  const cx = Math.cos(root), cz = Math.sin(root);
  const at = row * LEAF_ACROSS;
  const ds = 1 / (LEAF_ACROSS - 1);
  for (let k = 0; k < LEAF_ACROSS; k++) {
    const s = spine[k];
    const a = root + (tip - root) * curls[k] + bow * cosines[k];
    if (straight) {
      x = cx * s;
      z = z0 + cz * s;
    } else if (k) {
      const m = (a + before) / 2;
      x += Math.cos(m) * ds;
      z += Math.sin(m) * ds;
    }
    before = a;
    const near = lies ? nears[k] : 1;
    c.x[at + k] = x;
    c.z[at + k] = z + rise * (1 - near) - steep * s * near;
    c.a[at + k] = a - (lies ? Math.atan((rise * 2 * s * near) / GUTTER ** 2 - steep * near * (1 - 2 * (s / GUTTER) ** 2)) * less : 0);
  }
}

/** The arch of leaf number i in the bowed block: strongest on top, gone at the bottom, and it straightens as the leaf
 * turns: slower than the turn itself, so that no leaf dips under the next. */
export const leafBow = (s: LeafState, i: number, n: number, root: number) =>
  s.press * BOW * Math.exp(-Math.max(0, i - s.u) / (n * 0.42)) * (1 - smooth(0.05, 1.45, root));
/** Slope of the topmost page where it leaves the spine. */
export const leafSteep = (s: LeafState) => Math.tan(s.press * BOW);

/*
 * Light. Across the spine the world is flat, so what a point sees of the lamps is a slice of angle between
 * its own leaf and the neighbour's silhouette. Shadows, their soft edges, and the dark between two leaves
 * all come out of that one slice.
 */
export interface LeafLamp { key: number; soft: number; shade: number; /** Share of the lamp that gets through the leaf in between. */ sheer: number; /** Light from everywhere else. */ sky: number }
const share = (x: number) => { const p = clamp(x * 0.5 + 0.5); return p * p * (3 - 2 * p); };

function gather(n: number, lo: number, hi: number, lamp: LeafLamp): number {
  const clear = Math.max(0, share((hi - lamp.key) / lamp.soft) - share((lo - lamp.key) / lamp.soft));
  const key = Math.max(0, Math.cos(lamp.key - n)) * mix(1, clear + (1 - clear) * lamp.sheer * 0.45, lamp.shade);
  const sky = Math.max(0, Math.sin(Math.min(hi, n + Math.PI / 2) - n) - Math.sin(Math.max(lo, n - Math.PI / 2) - n)) / 2;
  const side = Math.max(0, Math.cos(0.5 - n)) * Math.max(0, share((hi - 0.5) / 0.3) - share((lo - 0.5) / 0.3));
  return 1.0 * key + lamp.sky * mix(1, sky, 0.4 + 0.6 * lamp.shade) + 0.17 * side;
}
/** Light on a page that lies open under the lamps: what everything else is measured against. */
export const leafOpen = (lamp: LeafLamp) => gather(Math.PI / 2, 0, Math.PI, lamp);

/**
 * Fill `near` (light on the front of the leaf) and `far` (light on its back). `before` is the leaf already
 * turned, `after` the one still to come. Silhouettes are compared by cross products; only the two winners
 * are turned into angles.
 */
export function leafLight(c: LeafCurve, before: LeafCurve | null, after: LeafCurve | null, lamp: LeafLamp) {
  const K = LEAF_ACROSS;
  for (let r = 0; r < LEAF_ROWS; r += 2) {
    const at = r * K;
    for (let k = 0; k < K; k++) {
      const x = c.x[at + k], z = c.z[at + k], a = c.a[at + k];
      const tx = Math.cos(a), tz = Math.sin(a);
      // The open slice above the leaf runs from n to o, the one below it from u to f.
      let nx = tx, nz = tz, ox = -tx, oz = -tz, fx = tx, fz = tz, ux = -tx, uz = -tz;
      for (let q = K - 1; q >= 0; q -= 2) {
        if (q >= k - 1 && q <= k + 1) continue;
        const dx = c.x[at + q] - x, dz = c.z[at + q] - z;
        if (tx * dz - tz * dx > 0) {
          if (q > k) { if (nx * dz - nz * dx > 0) { nx = dx; nz = dz; } }
          else if (ox * dz - oz * dx < 0) { ox = dx; oz = dz; }
        } else if (q > k) { if (fx * dz - fz * dx < 0) { fx = dx; fz = dz; } }
        else if (ux * dz - uz * dx > 0) { ux = dx; uz = dz; }
      }
      for (let q = K - 1; q > 0; q--) {
        if (before) {
          const dx = before.x[at + q] - x, dz = before.z[at + q] - z;
          if (dx * dx + dz * dz > 4e-4 && tx * dz - tz * dx > 0 && ox * dz - oz * dx < 0) { ox = dx; oz = dz; }
        }
        if (after) {
          const dx = after.x[at + q] - x, dz = after.z[at + q] - z;
          if (dx * dx + dz * dz > 4e-4 && tx * dz - tz * dx < 0 && ux * dz - uz * dx > 0) { ux = dx; uz = dz; }
        }
      }
      const turn = (dx: number, dz: number) => Math.atan2(tx * dz - tz * dx, tx * dx + tz * dz);
      const near = a + Math.max(0, turn(nx, nz)), far = a + Math.min(0, turn(fx, fz));
      const over = ox === -tx && oz === -tz ? a + Math.PI : a + turn(ox, oz), under = ux === -tx && uz === -tz ? a - Math.PI : a + turn(ux, uz);
      c.near[at + k] = gather(a + Math.PI / 2, near, Math.max(near, over), lamp);
      c.far[at + k] = gather(a - Math.PI / 2, Math.min(far, under), far, lamp);
    }
  }
  for (let r = 1; r < LEAF_ROWS; r += 2) for (let q = r * K; q < (r + 1) * K; q++) {
    c.near[q] = (c.near[q - K] + c.near[q + K]) / 2;
    c.far[q] = (c.far[q - K] + c.far[q + K]) / 2;
  }
}
