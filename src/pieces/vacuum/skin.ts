import { clamp, distanceField, graphemes, hash, isCjk, measurer, mix, rasterize, smooth, type InputTrack } from '../../core';

/** One step of the simulation, and the smaller ones it is made of. */
export const VACUUM_DT = 1 / 120;
const VACUUM_SUBSTEPS = 6;
/** Height of the frame the skin is stretched over, in stage units; the floor is at 0. */
export const VACUUM_FRAME = 0.17;
/** How far the maps reach beyond the stage, and how far inside it the frame stands. */
const VACUUM_MARGIN = 0.17;
const VACUUM_INSET = 0.03;
/** Radius of a fingertip. */
const VACUUM_TIP = 0.075;
/** And of the air it moves about under a sealed skin. */
const VACUUM_BUBBLE = 0.34;

/** What lies under the skin: a height map, fine for the picture and coarse for the simulation. */
export interface VacuumBed {
  /** Stage in units (its area is always 1.6), and the area the maps cover. */
  wide: number;
  tall: number;
  sx: number;
  sy: number;
  /** Fine map: height of letters, floor and frame; whether it is a letter. */
  fx: number;
  fy: number;
  fine: Float32Array;
  /** Simulation grid: nodes, spacing, height underneath, where the skin is clamped. */
  nx: number;
  ny: number;
  dx: number;
  low: Float32Array;
  held: Uint8Array;
  /** 0 at the valve, 1 in the farthest corner: the order in which returning air arrives. */
  reach: Float32Array;
  /** Height of the letters. */
  thick: number;
  glyphs: number;
}

export interface VacuumSet { text: string; font: string; depth: number; round: number; folds: number; seed: number }

/** Ways of breaking a text into lines. On a tall stage a single word may be stacked. */
function vacuumBreaks(said: string, tall: boolean): string[][] {
  const given = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (given.length !== 1) return [given];
  const dense = isCjk(given[0].replace(/\s/g, '')[0]) || !/\s/.test(given[0]);
  const free = dense && ([...given[0]].some(isCjk) || tall);
  const parts = free ? graphemes(given[0]).filter((c) => c.trim()) : given[0].split(/\s+/);
  const out: string[][] = [];
  const glue = free ? '' : ' ';
  for (let rows = 1; rows <= Math.min(8, parts.length); rows++) {
    const lines: string[] = [];
    let i = 0, left = parts.join(glue).length;
    for (let r = 0; r < rows; r++) {
      let line = parts[i++];
      while (i < parts.length && parts.length - i > rows - r - 1 && line.length + glue.length + parts[i].length * 0.5 <= left / (rows - r)) line += glue + parts[i++];
      left -= line.length + glue.length;
      lines.push(line);
    }
    if (i < parts.length) lines[rows - 1] += glue + parts.slice(i).join(glue);
    out.push(lines);
  }
  return out;
}

/** Set the letters on the floor of the box and measure what the skin will find when it comes down. */
export function vacuumBed(width: number, height: number, o: VacuumSet): VacuumBed {
  const unit = Math.sqrt((width * height) / 1.6);
  const wide = width / unit, tall = height / unit;
  const sx = wide + VACUUM_MARGIN * 2, sy = tall + VACUUM_MARGIN * 2;
  const texels = clamp((width * height) / 4, 70000, 230000);
  const step = Math.sqrt((sx * sy) / texels);
  const fx = Math.round(sx / step), fy = Math.round(sy / step);
  const px = 1 / step;                               // texels per unit
  const fine = new Float32Array(fx * fy * 2);

  /* ---- lines ---- */
  const ref = 100, gap = 0.035;
  const pen = measurer(o.font, ref);
  const inner = VACUUM_INSET + 0.085;
  const boxW = wide - inner * 2, boxH = tall - inner * 2;
  interface Item { ch: string; x: number; y: number }
  let best = 0, items: Item[] = [], midY = 0;
  for (const lines of vacuumBreaks(o.text, height > width * 1.02)) {
    const set: Item[] = [];
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, below = 0;
    lines.forEach((line, row) => {
      pen.font = measurer(o.font, ref).font;
      const chars = graphemes(line);
      let x = 0, up = 0, down = 0, a = 1e9, b = -1e9;
      const at = chars.map((c, i) => {
        const m = pen.measureText(c), here = x;
        if (c.trim()) {
          up = Math.max(up, m.actualBoundingBoxAscent);
          down = Math.max(down, m.actualBoundingBoxDescent);
          a = Math.min(a, x - m.actualBoundingBoxLeft);
          b = Math.max(b, x + m.actualBoundingBoxRight);
        }
        x += (i + 1 < chars.length ? pen.measureText(c + chars[i + 1]).width - pen.measureText(chars[i + 1]).width : m.width) + gap * ref;
        return here;
      });
      const base = row ? below + 0.13 * ref + up : up;
      chars.forEach((ch, i) => { if (ch.trim()) set.push({ ch, x: at[i] - (a + b) / 2, y: base }); });
      below = base + down;
      x0 = Math.min(x0, (a - b) / 2); x1 = Math.max(x1, (b - a) / 2); y0 = Math.min(y0, base - up); y1 = Math.max(y1, below);
    });
    if (!set.length) continue;
    const size = Math.min(boxW / (x1 - x0), boxH / (y1 - y0), 0.0105);
    if (size > best * 1.12) { best = size; items = set; midY = (y0 + y1) / 2; }
  }

  /* ---- each letter is a slab with rounded shoulders that lies a hair unevenly, as heavy things do ---- */
  const em = best * ref * px;
  const lean = 0.26 * 0.115 * o.depth, skirt = Math.ceil(lean * px);   // cast letters have sloping sides, or they would never leave the mould
  const cuts = new Map<string, { sd: Float32Array; w: number; h: number; ox: number; oy: number }>();
  let stout = 0;                                      // half the width of the widest stroke, in units
  for (const { ch } of items) if (!cuts.has(ch)) {
    // Few letters are measured at twice the size: their faces are mirrors, and a mirror shows every step.
    const k = items.length > 8 ? 1 : 2, r = rasterize(ch, o.font, em * k, (skirt + 3) * k), raw = distanceField(r);
    const w = Math.floor(r.width / k), h = Math.floor(r.height / k), sd = k === 1 ? raw : new Float32Array(w * h);
    if (k === 2) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const n = j * 2 * r.width + i * 2; sd[j * w + i] = (raw[n] + raw[n + 1] + raw[n + r.width] + raw[n + r.width + 1]) / 8; }
    let m = 0;
    for (const v of sd) m = Math.min(m, v);
    stout = Math.max(stout, -m / px);
    cuts.set(ch, { sd, w, h, ox: Math.round(r.ox / k), oy: Math.round(r.oy / k) });
  }
  const thick = 0.115 * o.depth * clamp(stout / 0.055, 0.25, 1.1);
  const shoulder = Math.min(thick * 0.95, Math.max(stout * 0.95, 0.004)) * mix(0.06, 0.9, o.round);
  const whose = new Uint8Array(fx * fy);
  items.forEach((it, n) => {
    const { sd, w, h, ox, oy } = cuts.get(it.ch)!;
    const X = Math.round(fx / 2 + (it.x * best) * px) - ox, Y = Math.round(fy / 2 + (it.y - midY) * best * px) - oy;
    const tx = (hash(n, 3, o.seed) - 0.5) * 0.034, ty = (hash(n, 7, o.seed) - 0.5) * 0.034, lift = 1 - 0.07 * hash(n, 11, o.seed);
    for (let j = 0; j < h; j++) {
      const row = Y + j;
      if (row < 0 || row >= fy) continue;
      for (let i = 0; i < w; i++) {
        const col = X + i, d = -sd[j * w + i];
        if (d < -skirt - 1 || col < 0 || col >= fx) continue;
        const deep = Math.max(0, d) / px;
        const q = clamp(1 - deep / shoulder);
        const crown = 0.03 * stout * (1 - (1 - clamp(deep / stout)) ** 2);
        const z = (thick * lift - shoulder * (1 - Math.sqrt(1 - q * q)) + crown + ((i - w / 2) * tx + (j - h / 2) * ty) / px) * clamp(1 + (d + 0.5) / skirt);
        const at = ((fy - 1 - row) * fx + col) * 2;   // the maps have y up
        if (z > fine[at]) fine[at] = z;
        fine[at + 1] = Math.max(fine[at + 1], clamp(d + 0.5));
        if (d > -1) whose[at / 2] = n + 1;
      }
    }
  });

  webs(fine, whose, fx, fy, px, thick, o);

  /* nothing that was cast has a mathematical edge */
  for (let pass = 0; pass < 3; pass++) for (const [step, across, along] of [[2, fx, fy], [fx * 2, fy, fx]]) for (let j = 0; j < along; j++) {
    const line = j * (step === 2 ? fx * 2 : 2);
    let before = fine[line];
    for (let i = 1; i < across - 1; i++) { const n = line + i * step, here = fine[n]; fine[n] = here * 0.5 + (before + fine[n + step]) * 0.25; before = here; }
  }

  /* ---- the frame: a round bar all the way round, over which the skin leaves the picture ---- */
  const bar = 0.034, corner = 0.075;
  const rim = (x: number, y: number) => {             // signed distance to the middle of the bar, positive outside
    const qx = Math.abs(x) - (wide / 2 - VACUUM_INSET - corner), qy = Math.abs(y) - (tall / 2 - VACUUM_INSET - corner);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - corner;
  };
  const over = (d: number) => (d < -bar ? 0 : d < 0 ? VACUUM_FRAME - bar + Math.sqrt(Math.max(0, bar * bar - d * d)) : VACUUM_FRAME - ((d * d) / (d + bar)) * 1.5);
  for (let j = 0; j < fy; j++) for (let i = 0; i < fx; i++) {
    const r = rim(((i + 0.5) / fx - 0.5) * sx, ((j + 0.5) / fy - 0.5) * sy), z = over(r), at = (j * fx + i) * 2;
    if (r > -1.5 / px) { fine[at] = z; fine[at + 1] = -clamp((r * px + 1.5) / 3, 0.02, 1); }   // from the top of the bar outwards the skin is glued down
    else fine[at] = Math.max(fine[at], z);
  }

  /* ---- the same, for the simulation ---- */
  const dx = Math.sqrt((sx * sy) / 12000);
  const nx = Math.round(sx / dx), ny = Math.round(sy / dx);
  const low = new Float32Array(nx * ny), reach = new Float32Array(nx * ny), held = new Uint8Array(nx * ny);
  let far = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const n = j * nx + i;
    const a = Math.floor((i * fx) / nx), b = Math.max(a + 1, Math.floor(((i + 1) * fx) / nx)), c = Math.floor((j * fy) / ny), d = Math.max(c + 1, Math.floor(((j + 1) * fy) / ny));
    let sum = 0;
    for (let y = c; y < d; y++) for (let x = a; x < b; x++) sum += fine[(y * fx + x) * 2];
    low[n] = sum / ((b - a) * (d - c));
    const x = ((i + 0.5) / nx - 0.5) * sx, y = ((j + 0.5) / ny - 0.5) * sy, r = rim(x, y);
    held[n] = r > 0 || i < 1 || j < 1 || i > nx - 2 || j > ny - 2 ? 1 : 0;
    if (held[n]) low[n] = over(r);
    reach[n] = Math.hypot(x + wide / 2, y + tall / 2);
    if (!held[n]) far = Math.max(far, reach[n]);
  }
  for (let n = 0; n < reach.length; n++) reach[n] = clamp(reach[n] / far);
  return { wide, tall, sx, sy, fx, fy, fine, nx, ny, dx, low, held, reach, thick, glyphs: items.length };
}

/**
 * Webs. A sheet drawn down around an outward corner has more width than there is room for, and the surplus stands up
 * in a fold that runs away from the corner; vacuum formers call it webbing. Each is laid into the height map as a thin
 * spine, and the skin has to find its own way over it. Loose, it does not even touch them; tight, they stand out.
 */
function webs(fine: Float32Array, whose: Uint8Array, fx: number, fy: number, px: number, thick: number, o: VacuumSet) {
  if (o.folds <= 0 || thick <= 0) return;
  const w = fx >> 1, h = fy >> 1, q = px / 2, cover = new Uint8ClampedArray(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const n = (j * 2 * fx + i * 2) * 2 + 1; cover[j * w + i] = (fine[n] + fine[n + 2] + fine[n + fx * 2] + fine[n + fx * 2 + 2]) * 63.75; }
  const away = distanceField({ data: cover, width: w, height: h });
  /* A corner is a point that is the nearest one for a whole fan of places around it. */
  const near = Math.max(4, 0.3 * thick * q), far = near + 3;
  interface Fan { x: number; y: number; dx: number; dy: number; n: number }
  const cells = new Map<number, Fan>(), size = 1.5;
  for (let j = 2; j < h - 2; j++) for (let i = 2; i < w - 2; i++) {
    const n = j * w + i, d = away[n];
    if (d < near || d > far) continue;
    let gx = away[n + 1] - away[n - 1], gy = away[n + w] - away[n - w];
    const l = Math.hypot(gx, gy);
    if (l < 1.7) continue;
    gx /= l; gy /= l;
    const x = i - gx * d, y = j - gy * d, id = Math.round(y / size) * 4096 + Math.round(x / size);
    const f = cells.get(id) ?? { x: 0, y: 0, dx: 0, dy: 0, n: 0 };
    f.x += x; f.y += y; f.dx += gx; f.dy += gy; f.n++;
    cells.set(id, f);
  }
  /** Which letter is nearest to a place. */
  const owner = (i: number, j: number) => {
    const n = j * w + i, gx = away[n + 1] - away[n - 1], gy = away[n + w] - away[n - w], l = Math.hypot(gx, gy) || 1, d = away[n] + 0.7;
    const x = Math.round((i - (gx / l) * d) * 2), y = Math.round((j - (gy / l) * d) * 2);
    let who = 0;
    for (let b = -2; b <= 2 && !who; b++) for (let a = -2; a <= 2 && !who; a++) if (x + a >= 0 && y + b >= 0 && x + a < fx && y + b < fy) who = whose[(y + b) * fx + x + a];
    return who;
  };
  const full = (far * far - near * near) / 2;           // texels per radian of fan
  const fans = [...cells.values()].sort((a, b) => b.n - a.n), used = new Set<Fan>();
  interface Corner { x: number; y: number; turn: number; wide: number; own: number }
  const corners: Corner[] = [];
  for (const f of fans) {
    if (used.has(f)) continue;
    const x = f.x / f.n, y = f.y / f.n, all = { ...f };
    for (const e of fans) if (e !== f && !used.has(e) && Math.hypot(e.x / e.n - x, e.y / e.n - y) < 3) { used.add(e); all.x += e.x; all.y += e.y; all.dx += e.dx; all.dy += e.dy; all.n += e.n; }
    // Along a straight edge or a wide curve the lines run side by side; only a corner sends them all ways.
    const wide = all.n / full;
    if (wide < 1.2 || Math.hypot(all.dx, all.dy) / all.n > 0.95) continue;
    const cx = all.x / all.n, cy = all.y / all.n, turn = Math.atan2(all.dy, all.dx);
    corners.push({ x: cx, y: cy, turn, wide, own: owner(Math.round(cx + Math.cos(turn) * near), Math.round(cy + Math.sin(turn) * near)) });
  }
  /* Two corners of one letter with air between them are the mouth of a U or an E. A web there would read as an accent. */
  const mouth = (a: Corner) => corners.some((b) => b !== a && b.own === a.own && Math.hypot(a.x - b.x, a.y - b.y) < 2.6 * thick * q
    && away[Math.round((a.y + b.y) / 2) * w + Math.round((a.x + b.x) / 2)] > 1.5);
  corners.forEach((c, k) => {
    if (mouth(c)) return;
    const cx = c.x, cy = c.y, mid = c.turn, wide = c.wide;
    for (let side = 0; side < 3; side++) {
      const r = hash(k, side, o.seed + 44), r1 = hash(k, side + 5, o.seed + 44);
      if (side && r > 0.5 * o.folds + 0.45) continue;
      const turn = mid + (r1 - 0.5) * 0.3 + (side ? (side * 2 - 3) * Math.min(0.6, wide * 0.2) : 0), ux = Math.cos(turn), uy = Math.sin(turn);
      let run = thick * (side ? 0.95 + 0.8 * r : 1.3 + 1.0 * r1) * (0.5 + 0.9 * o.folds) * q;
      // It ends where another letter is as near, for there the skin belongs to both.
      for (let d = 2; d < run; d++) {
        const a = Math.round(cx + ux * d), b = Math.round(cy + uy * d);
        if (a < 2 || b < 2 || a > w - 3 || b > h - 3) { run = d; break; }
        if (away[b * w + a] > d * 0.92 - 1) continue;
        run = d * 0.85;
        break;
      }
      if (run < thick * 0.45 * q) continue;
      const tall = thick * (side ? 0.62 : 0.82) * Math.min(1, 0.55 + o.folds);
      const X = cx * 2 + 0.5, Y = cy * 2 + 0.5, R = run * 2, bulk = 3.1;
      for (let j = Math.max(1, Math.floor(Math.min(Y, Y + uy * R) - 5)); j <= Math.min(fy - 2, Math.max(Y, Y + uy * R) + 5); j++) {
        for (let i = Math.max(1, Math.floor(Math.min(X, X + ux * R) - 5)); i <= Math.min(fx - 2, Math.max(X, X + ux * R) + 5); i++) {
          const a = (i - X) * ux + (j - Y) * uy, b = Math.abs((j - Y) * ux - (i - X) * uy + Math.sin((a / R) * 3.1) * R * 0.05 * (r - 0.5));
          if (a < 0 || a > R || b > bulk) continue;
          const z = tall * (1 - a / R) ** 1.7 * (1 - (b / bulk) ** 4), n = (j * fx + i) * 2;
          if (z > fine[n]) fine[n] = z;
        }
      }
    }
  });
}

/** What the timeline asks for at a moment. */
export interface VacuumCue {
  /** Air under the skin: above 0 it swells, below 0 it is being pumped out; -1 is all the pump can do. */
  air: number;
  /** How far returning air has come, 0..1, and what is still ahead of it. */
  sweep: number;
  before: number;
  /** 1 = the skin has come to rest where it began. */
  calm: number;
}
export interface VacuumState {
  h: Float32Array;
  v: Float32Array;
  /** Fingertip: where, how low, and whether it touches. */
  x: number;
  y: number;
  z: number;
  on: number;
  /** Seconds since the finger came down; air it has let in; air it has pumped out. */
  since: number;
  leak: number;
  pump: number;
  /** Tension relative to rest: rubber pulls harder the more it is stretched. */
  pull: number;
}
export interface VacuumSpec {
  bed: VacuumBed;
  /** Suction at -1, as curvature the skin takes on when free (1 / unit); the same for +1. */
  suck: number;
  swell: number;
  /** 0 = dies at once, 1 = rings on. */
  bounce: number;
  cue: (t: number) => VacuumCue;
  pick: (x: number, y: number, t: number) => [number, number];
}

/**
 * An elastic membrane under pressure over an obstacle. Tension pulls every point towards the mean of its
 * neighbours, air pushes it, and nothing may pass through what lies below: with little suction the skin spans
 * the gaps, with much it creeps into them. Explicit steps on a square grid; the same input gives the same film.
 */
export function vacuumWorld(o: VacuumSpec) {
  const { nx, ny, dx, low, held, reach } = o.bed;
  const N = nx * ny, dt = VACUUM_DT / VACUUM_SUBSTEPS;
  const speed2 = 13;                                  // tension over mass
  const tau = mix(0.0007, 0.0003, o.bounce), drag = mix(15, 2.6, o.bounce), smear = mix(0.24, 0.1, o.bounce);
  const q = new Float32Array(N), load = new Float32Array(N);
  const open: number[] = [];                          // runs of free nodes, [first, last)
  for (let j = 1; j < ny - 1; j++) for (let i = 1, from = -1; i < nx; i++) {
    const free = i < nx - 1 && !held[j * nx + i];
    if (free && from < 0) from = j * nx + i;
    if (!free && from >= 0) { open.push(from, j * nx + i); from = -1; }
  }
  const pressure = (air: number) => (air < 0 ? air * o.suck : air * o.swell);

  /** Where the skin comes to rest under even pressure when it touches nothing. */
  const rest = (() => {
    const h = new Float32Array(N);
    for (let n = 0; n < N; n++) h[n] = held[n] ? low[n] : VACUUM_FRAME;
    const push = pressure(o.cue(0).air) * dx * dx, w = 2 / (1 + Math.PI / Math.max(nx, ny) * 1.6);
    for (let k = 0; k < 260; k++) for (let r = 0; r < open.length; r += 2) for (let n = open[r]; n < open[r + 1]; n++) {
      h[n] = Math.max(low[n], h[n] + w * ((h[n - 1] + h[n + 1] + h[n - nx] + h[n + nx] + push) * 0.25 - h[n]));
    }
    return h;
  })();

  const init = (): VacuumState => ({ h: rest.slice(), v: new Float32Array(N), x: 0, y: 0, z: 1, on: 0, since: 9, leak: 0, pump: 0, pull: 1 });
  const clone = (s: VacuumState): VacuumState => ({ ...s, h: s.h.slice(), v: s.v.slice() });

  /** The push of the air on every node, for the state the skin is in. Returns what it is away from fronts and bubbles. */
  function blow(s: VacuumState, cue: VacuumCue) {
    const ease = (air: number) => pressure(air) * (air < 0 ? 1 - 0.4 * s.leak : 1) - s.pump * o.suck * 0.35;
    const now = ease(cue.air), was = ease(cue.before);
    const wave = cue.sweep > 0 && cue.sweep < 1;
    if (wave) {
      const at = cue.sweep * 1.35;
      for (let n = 0; n < N; n++) { const k = clamp((at - reach[n]) / 0.35); load[n] = was + (now - was) * k * k * (3 - 2 * k); }
    } else load.fill(now);
    const bubble = s.leak * clamp(-cue.air * 5);
    if (bubble > 0.01) for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) {
      const x = ((i + 0.5) / nx - 0.5) * o.bed.sx - s.x, y = ((j + 0.5) / ny - 0.5) * o.bed.sy - s.y, r = (x * x + y * y) / (VACUUM_BUBBLE * VACUUM_BUBBLE);
      if (r < 1) { const k = bubble * (1 - r) * (1 - r) * (3 - 2 * (1 - r)); load[n] += (22 - load[n]) * Math.min(1, k * 1.6); }
    }
    return now;
  }

  function advance(s: VacuumState, t: number, input: InputTrack) {
    const { h, v } = s;
    const cue = o.cue(t), touch = input.at(t);
    /* ---- the hand ---- */
    let cap = 0, rub = 0;
    if (touch.down) {
      const [x, y] = o.pick(touch.x, touch.y, t);
      if (!s.on) { s.on = 1; s.since = 0; s.x = x; s.y = y; s.z = heightAt(h, x, y) + 0.004; }
      const mx = (x - s.x) * 0.45, my = (y - s.y) * 0.45;
      s.x += mx;
      s.y += my;
      rub = smooth(0.15, 1.2, Math.hypot(mx, my) / VACUUM_DT);
      // It goes down until it meets a letter or the floor, however much the skin objects.
      let floor = 0;
      around(s.x, s.y, (n, up) => { floor = Math.max(floor, low[n] - up); });
      s.z += (Math.max(floor + 0.002, VACUUM_FRAME - 0.16 * smooth(0, 0.22, s.since)) - s.z) * 0.4;
      cap = 1;
    } else if (s.on) { s.on = 0; s.since = 0; }
    s.since += VACUUM_DT;
    // A finger lets a bubble of air in under itself and takes it along. Held still, it squeezes the air out again;
    // letting go ends the same way.
    const puff = touch.down ? Math.max(s.since < 0.25 ? 1 : 0, rub) : s.since < 0.12 && s.leak > 0.05 ? s.leak : 0;
    s.leak += (puff - s.leak) * (puff > s.leak ? 0.16 : touch.down ? 0.011 : 0.04);
    s.pump += ((touch.down && s.since > 0.3 ? 1 - rub : 0) - s.pump) * (touch.down ? 0.009 : 0.02);

    /* ---- tension grows with stretch ---- */
    let sum = 0;
    for (let r = 0; r < open.length; r += 2) for (let n = open[r]; n < open[r + 1]; n += 2) { const a = h[n + 1] - h[n], b = h[n + nx] - h[n]; sum += a * a + b * b; }
    s.pull = Math.min(1.5, 1 + (1.6 * sum * 2) / (dx * dx * N));

    const now = blow(s, cue);

    /* ---- skin ---- */
    const stiff = (speed2 * s.pull) / (dx * dx), keep = 1 - drag * dt * (1 + 2 * clamp(-now / o.suck));
    for (let k = 0; k < VACUUM_SUBSTEPS; k++) {
      for (let n = 0; n < N; n++) q[n] = h[n] + tau * v[n];
      for (let r = 0; r < open.length; r += 2) {
        for (let n = open[r], z = open[r + 1]; n < z; n++) {
          let w = (v[n] + (stiff * (q[n - 1] + q[n + 1] + q[n - nx] + q[n + nx] - 4 * q[n]) + speed2 * load[n]) * dt) * keep;
          let y = h[n] + w * dt;
          if (y < low[n]) { y = low[n]; w = 0; }
          h[n] = y;
          v[n] = w;
        }
      }
      if (cap) around(s.x, s.y, (n, up) => { const c = s.z + up; if (h[n] > c) { h[n] = Math.max(c, low[n]); v[n] = Math.min(v[n], 0); } });
    }
    /* rubber is no bell: ripples as fine as the grid die within a few frames */
    q.set(v);
    for (let r = 0; r < open.length; r += 2) for (let n = open[r], z = open[r + 1]; n < z; n++) v[n] += (q[n - 1] + q[n + 1] + q[n - nx] + q[n + nx] - 4 * q[n]) * smear;
    if (cue.calm > 0) {
      const k = clamp(cue.calm) ** 3;
      for (let n = 0; n < N; n++) { h[n] += (rest[n] - h[n]) * k; v[n] *= 1 - k; }
    }
  }

  /** Every node under the fingertip, with the height of its surface above its lowest point. */
  function around(x: number, y: number, fn: (n: number, up: number) => void) {
    const R = VACUUM_TIP, cx = (x / o.bed.sx + 0.5) * nx - 0.5, cy = (y / o.bed.sy + 0.5) * ny - 0.5, r = R / dx;
    for (let j = Math.max(1, Math.ceil(cy - r)); j <= Math.min(ny - 2, cy + r); j++) for (let i = Math.max(1, Math.ceil(cx - r)); i <= Math.min(nx - 2, cx + r); i++) {
      const d2 = ((i - cx) ** 2 + (j - cy) ** 2) / (r * r), n = j * nx + i;
      if (d2 < 1 && !held[n]) fn(n, R * (1 - Math.sqrt(1 - d2)) * 1.25);
    }
  }
  function heightAt(h: Float32Array, x: number, y: number) {
    const i = clamp(Math.round((x / o.bed.sx + 0.5) * nx - 0.5), 0, nx - 1), j = clamp(Math.round((y / o.bed.sy + 0.5) * ny - 0.5), 0, ny - 1);
    return h[j * nx + i];
  }

  /** Height, speed and the curvature wanted by whatever acts on the skin, node by node, for the graphics card. */
  function pose(s: VacuumState, t: number, out: Float32Array) {
    blow(s, o.cue(t));
    const { h, v } = s, k = 1 / (dx * dx);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const n = j * nx + i, e = n * 4;
      out[e] = h[n];
      out[e + 1] = v[n];
      const inside = i > 0 && j > 0 && i < nx - 1 && j < ny - 1 && !held[n];
      const lap = inside ? (h[n - 1] + h[n + 1] + h[n - nx] + h[n + nx] - 4 * h[n]) * k : 0;
      // Where the skin lies on something, what bends it is the suction alone.
      out[e + 2] = !inside ? 0 : h[n] - low[n] < 0.002 ? -load[n] / s.pull : lap;
      out[e + 3] = 0;
    }
  }
  return { init, clone, advance, pose };
}
export type VacuumWorld = ReturnType<typeof vacuumWorld>;
