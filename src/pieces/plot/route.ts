import { isCjk, graphemes, measurer, mix } from '../../core';
import { plotRead, type PlotNet, type PlotRib, type PlotRow } from './spine';

/** The whole drawing as one line. `k` counts turns of the pen: everything in the machine is geared to it. */
export interface PlotLine {
  count: number;
  /** Where the pen is. */
  x: Float32Array;
  y: Float32Array;
  /** Where the middle of its loop is. */
  cx: Float32Array;
  cy: Float32Array;
  k: Float32Array;
  /** Angle of the loop in turns. Runs on between letters too, only slower than k. */
  a: Float32Array;
  turns: number;
  /** Ink box of the words. */
  box: [number, number, number, number];
}

/** Break a text that has no line breaks of its own so that it fills the box best. */
export function plotBreak(text: string, font: string, wide: number, high: number): string[] {
  const own = text.split('\n').map((s) => s.trim()).filter(Boolean);
  if (own.length !== 1) return own;
  const parts: string[] = [];
  for (const word of own[0].split(/\s+/)) {
    let run = '';
    for (const g of graphemes(word)) {
      if (!isCjk(g)) { run += g; continue; }
      if (run) parts.push(run);
      run = '';
      parts.push(/[、。，．：；？！）」』]/.test(g) && parts.length ? parts.pop()! + g : g);
    }
    if (run) parts.push(run);
    parts.push(' ');
  }
  parts.pop();
  const ctx = measurer(font, 100), size = (s: string) => ctx.measureText(s).width;
  const all = size(own[0]);
  let best = own, score = 0;
  for (let n = 1; n <= Math.min(7, parts.length); n++) {
    const rows: string[] = [''];
    let used = 0;
    for (const p of parts) {
      const w = size(p);
      if (rows[rows.length - 1].trim() && rows.length < n && used + w / 2 > (all * rows.length) / n) rows.push('');
      rows[rows.length - 1] += p;
      used += w;
    }
    const tidy = rows.map((r) => r.trim()).filter(Boolean);
    const s = Math.min(wide / Math.max(...tidy.map(size)), high / (tidy.length * 84));
    if (s > score * 1.04) { score = s; best = tidy; }
  }
  return best;
}

export interface PlotBlock { nets: PlotNet[]; box: [number, number, number, number] }

/** Put the lines into the box, each as wide as it may get, and in the order a pen would take: there and back again. */
export function plotBlock(rows: PlotRow[], area: [number, number, number, number], lean: number): PlotBlock | null {
  if (!rows.length) return null;
  const W = area[2] - area[0], H = area[3] - area[1];
  const broad = rows.map((r) => r.box[2] - r.box[0]), tall = rows.map((r) => r.box[3] - r.box[1]);
  const least = W / Math.max(...broad);
  // Short lines grow to the full width, unless that would make them giants.
  const scale = broad.map((b) => Math.min(W / b, least * 1.7));
  const gap = 0.085;
  const sum = () => rows.reduce((s, _, i) => s + tall[i] * scale[i] + (i ? gap * Math.min(tall[i] * scale[i], tall[i - 1] * scale[i - 1]) : 0), 0);
  const fit = Math.min(1, H / sum());
  for (let i = 0; i < scale.length; i++) scale[i] *= fit;
  const wide = Math.max(...broad.map((b, i) => b * scale[i])), high = sum();
  const left = area[0] + (W - wide) * lean;
  let y = area[1] + (H - high) / 2;
  const top = y;
  const nets: PlotNet[] = [];
  rows.forEach((row, i) => {
    const s = scale[i];
    if (i) y += gap * Math.min(tall[i] * s, tall[i - 1] * scale[i - 1]);
    const X = (v: number) => left + (v - row.box[0]) * s, Y = (v: number) => y + (v - row.box[1]) * s;
    const mine = row.nets.map((n): PlotNet => ({
      joints: n.joints.map((v, k) => (k % 2 ? Y(v) : X(v))),
      ribs: n.ribs.map((r) => ({ a: r.a, b: r.b, length: r.length * s, path: r.path.map((v, k) => (k % 3 === 0 ? X(v) : k % 3 === 1 ? Y(v) : v * s)) })),
    }));
    nets.push(...(i % 2 ? mine.reverse() : mine));
    y += tall[i] * s;
  });
  return { nets, box: [left, top, left + wide, top + high] };
}

/** The point of a net nearest to (x, y), as a joint. A rib is split where there is none. */
function plotJoint(net: PlotNet, x: number, y: number, late = false): number {
  let best = Infinity, rib = 0, at = 0;
  net.ribs.forEach((r, i) => {
    for (let k = 0; k < r.path.length; k += 3) {
      const d = Math.hypot(r.path[k] - x, r.path[k + 1] - y);
      if (d < best || (late && d === best)) { best = d; rib = i; at = k; }
    }
  });
  const r = net.ribs[rib];
  if (at === 0) return r.a;
  if (at === r.path.length - 3) return r.b;
  const id = net.joints.length / 2;
  net.joints.push(r.path[at], r.path[at + 1]);
  const long = (p: number[]) => { let s = 0; for (let k = 3; k < p.length; k += 3) s += Math.hypot(p[k] - p[k - 3], p[k + 1] - p[k - 2]); return s; };
  const one = r.path.slice(0, at + 3), two = r.path.slice(at);
  net.ribs.splice(rib, 1, { path: one, a: r.a, b: id, length: long(one) }, { path: two, a: id, b: r.b, length: long(two) });
  return id;
}

interface Leg { rib: PlotRib; back: boolean; /** Goes over this rib once instead of twice, so its loops lie twice as close. */ once: boolean }

/**
 * One stroke of the pen through a whole letter, from joint a to joint b. Every rib is walked twice, except those on
 * the straight way from a to b: that is all it takes for a line without a break (Euler, 1736).
 */
function plotTour(net: PlotNet, a: number, b: number): Leg[] {
  const { ribs } = net, J = net.joints.length / 2;
  const at: number[][] = Array.from({ length: J }, () => []);
  ribs.forEach((r, i) => { at[r.a].push(i); if (r.b !== r.a) at[r.b].push(i); });
  // The shortest way from a to b.
  const far = new Float64Array(J).fill(Infinity), via = new Int32Array(J).fill(-1), shut = new Uint8Array(J);
  far[a] = 0;
  for (;;) {
    let j = -1;
    for (let i = 0; i < J; i++) if (!shut[i] && far[i] < Infinity && (j < 0 || far[i] < far[j])) j = i;
    if (j < 0) break;
    shut[j] = 1;
    for (const e of at[j]) {
      const o = ribs[e].a === j ? ribs[e].b : ribs[e].a;
      if (far[j] + ribs[e].length < far[o]) { far[o] = far[j] + ribs[e].length; via[o] = e; }
    }
  }
  const times = ribs.map(() => 2), once = ribs.map(() => false);
  for (let j = b; j !== a && via[j] >= 0;) { const e = via[j]; times[e] = 1; once[e] = true; j = ribs[e].a === j ? ribs[e].b : ribs[e].a; }
  /* Hierholzer. */
  const stack: { j: number; leg: Leg | null }[] = [{ j: a, leg: null }], out: Leg[] = [];
  while (stack.length) {
    const { j } = stack[stack.length - 1];
    const e = at[j].find((i) => times[i] > 0 && !once[i]) ?? at[j].find((i) => times[i] > 0);
    if (e === undefined) { const s = stack.pop()!; if (s.leg) out.push(s.leg); continue; }
    // A ring is walked the same way round twice.
    const back = ribs[e].a !== j;
    times[e]--;
    stack.push({ j: back ? ribs[e].a : ribs[e].b, leg: { rib: ribs[e], back, once: once[e] } });
  }
  return out.reverse();
}

const PLOT_MOST = 38000; // points
const PLOT_CLOSE = 60; // turns that may be on screen in the close shot
const PLOT_HOP = 0.014; // the way between two letters counts as this share of all turns, or the pen would vanish there

/** From letters to one line. `pitch` and `ink` in px. */
export function plotRoute(block: PlotBlock, pitch: number, ink: number): PlotLine {
  const nets = block.nets.map((n) => ({ joints: n.joints.slice(), ribs: n.ribs.slice() }));
  // Where to enter and leave each letter: as near to its neighbours as possible.
  const ends: [number, number][] = [];
  let [x, y] = [block.box[0], block.box[1]];
  nets.forEach((net, i) => {
    const a = plotJoint(net, x, y);
    const next = nets[i + 1];
    let b = a;
    if (next) {
      let best = Infinity, bx = 0, by = 0;
      for (const r of net.ribs) for (let k = 0; k < r.path.length; k += 3) for (const q of next.ribs) for (let m = 0; m < q.path.length; m += 6) {
        const d = (r.path[k] - q.path[m]) ** 2 + (r.path[k + 1] - q.path[m + 1]) ** 2;
        if (d <= best) { best = d; bx = r.path[k]; by = r.path[k + 1]; }
      }
      b = plotJoint(net, bx, by, true);
      x = bx; y = by;
    } else {
      // The last letter ends at its far corner, away from where it began.
      let best = -1;
      for (const r of net.ribs) for (let k = 0; k < r.path.length; k += 3) {
        const d = Math.hypot(r.path[k] - net.joints[a * 2], r.path[k + 1] - net.joints[a * 2 + 1]);
        if (d >= best) { best = d; x = r.path[k]; y = r.path[k + 1]; }
      }
      b = plotJoint(net, x, y, true);
    }
    ends.push([a, b]);
  });
  const tours = nets.map((net, i) => plotTour(net, ends[i][0], ends[i][1]));

  // How many points does a turn need, and how many can we afford?
  const inset = ink / 2;
  const cost = (fine: number) => {
    let points = 0;
    for (const tour of tours) for (const leg of tour) for (let k = 3; k < leg.rib.path.length; k += 3) {
      const p = leg.rib.path, d = Math.hypot(p[k] - p[k - 3], p[k + 1] - p[k - 2]);
      points += (d / (pitch * (leg.once ? 1 : 2))) * sides(p[k + 2], fine);
    }
    return points;
  };
  /** Points per turn, so that a loop never shows its corners. */
  const sides = (r: number, fine: number) => Math.min(110, Math.max(9, Math.PI / Math.sqrt((2 * fine) / Math.max(r, 0.5))));
  let fine = 0.035;
  while (cost(fine) > PLOT_MOST && fine < 0.3) fine *= 1.25;
  const over = cost(fine) / PLOT_MOST;
  if (over > 1) pitch *= over;

  let loops = 0;
  for (const tour of tours) for (const leg of tour) loops += leg.rib.length / (pitch * (leg.once ? 1 : 2));
  const hop = Math.max(3, loops * PLOT_HOP);
  const X: number[] = [], Y: number[] = [], CX: number[] = [], CY: number[] = [], K: number[] = [], A: number[] = [];
  let turn = 0.62, count = 0;
  const put = (cx: number, cy: number, r: number) => {
    X.push(cx + Math.cos(turn * 2 * Math.PI) * r); Y.push(cy + Math.sin(turn * 2 * Math.PI) * r);
    CX.push(cx); CY.push(cy); K.push(count); A.push(turn);
  };
  tours.forEach((tour, i) => {
    let last: number[] | null = null;
    for (const leg of tour) {
      const p = leg.rib.path, n = p.length / 3, step = pitch * (leg.once ? 1 : 2);
      const id = (k: number) => (leg.back ? n - 1 - k : k) * 3;
      if (!last && !X.length) put(p[id(0)], p[id(0) + 1], Math.max(0, p[id(0) + 2] - inset));
      let f = 0;
      for (let k = 0; k < n - 1;) {
        const a = id(k), b = id(k + 1);
        const d = Math.max(1e-6, Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]));
        // The first turns are seen close up.
        const dt = 1 / sides(mix(p[a + 2], p[b + 2], f), count < PLOT_CLOSE ? fine / 2 : fine);
        f += (dt * step) / d;
        let kk = k, ff = f;
        if (ff >= 1) { // on to the next piece, keeping what is left over
          let rest = (ff - 1) * d;
          kk++;
          while (kk < n - 1) {
            const e = id(kk), g = id(kk + 1), l = Math.max(1e-6, Math.hypot(p[g] - p[e], p[g + 1] - p[e + 1]));
            if (rest < l) { ff = rest / l; break; }
            rest -= l; kk++;
          }
          if (kk >= n - 1) break;
        }
        k = kk; f = ff;
        const e = id(k), g = id(k + 1);
        turn += dt; count += dt;
        put(mix(p[e], p[g], f), mix(p[e + 1], p[g + 1], f), Math.max(0, mix(p[e + 2], p[g + 2], f) - inset));
      }
      last = [p[id(n - 1)], p[id(n - 1) + 1], p[id(n - 1) + 2]];
    }
    const next = tours[i + 1]?.[0];
    if (!last || !next) return;
    const q = next.rib.path, s = next.back ? q.length - 3 : 0;
    // Off the loop on a tangent, over in one sweep, and onto the next loop on a tangent.
    const r1 = Math.max(0, q[s + 2] - inset), from = X.length - 1, a0 = turn, a1 = Math.round(turn + 0.5) + 0.62, k0 = count;
    const c0 = Math.cos(a0 * 2 * Math.PI), s0 = Math.sin(a0 * 2 * Math.PI), c1 = Math.cos(a1 * 2 * Math.PI), s1 = Math.sin(a1 * 2 * Math.PI);
    const x0 = X[from], y0 = Y[from], x1 = q[s] + c1 * r1, y1 = q[s + 1] + s1 * r1, pull = Math.hypot(x1 - x0, y1 - y0) * 0.8;
    for (let j = 1; j <= 28; j++) {
      const f = j / 28, h = f * f * (3 - 2 * f), g0 = f * (1 - f) * (1 - f) * pull, g1 = f * f * (f - 1) * pull;
      turn = mix(a0, a1, f); count = k0 + hop * f;
      put(mix(last[0], q[s], h), mix(last[1], q[s + 1], h), 0);
      X[X.length - 1] = mix(x0, x1, h) - s0 * g0 - s1 * g1;
      Y[Y.length - 1] = mix(y0, y1, h) + c0 * g0 + c1 * g1;
    }
  });
  const f32 = (v: number[]) => Float32Array.from(v);
  return { count: X.length, x: f32(X), y: f32(Y), cx: f32(CX), cy: f32(CY), k: f32(K), a: f32(A), turns: count, box: block.box };
}

/** No words, no line: the pen waits at one place. */
export function plotNothing([x, y]: [number, number]): PlotLine {
  const two = (v: number) => Float32Array.of(v, v);
  return { count: 2, x: two(x), y: two(y), cx: two(x), cy: two(y), k: two(0), a: two(0), turns: 0, box: [x, y, x, y] };
}

/** Read the rows of a text. */
export const plotRows = (lines: string[], font: string, fresh: boolean): PlotRow[] =>
  lines.map((l) => plotRead(l, font, fresh)).filter((r): r is PlotRow => !!r);
