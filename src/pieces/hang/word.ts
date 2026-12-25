import { clamp, distanceField, fontAt, graphemes, isCjk, layoutText, measurer, stream, trace } from '../../core';

export interface HangSet { text: string; font: string; count: number; depth: number; seed: number }

/** Everything that depends on the word and the stage, in metres. The floor is y = 0, the word stands at z = 0. */
export interface HangRig {
  count: number;
  /** Radius of a steel sphere and of the red one, which is always number 0. */
  r: number;
  lead: number;
  /** Place on the ceiling grid, and the rail every sphere travels on. */
  gx: Float32Array;
  gz: Float32Array;
  /** Place in the word: only seen as a word from one point. */
  wx: Float32Array;
  wy: Float32Array;
  /** Who hangs next to whom on the grid: left, right, before, behind; itself where nobody does. */
  near: Uint16Array;
  /** Columns of the grid, and in which of them everybody hangs. */
  columns: number;
  column: Float32Array;
  /** Grid from middle to edge. */
  halfX: number;
  halfZ: number;
  /** The piece of the world the frame shows at z = 0. */
  frame: { wide: number; tall: number; foot: number };
  /** Upper edge of the word. */
  top: number;
  /** The one point from which it reads. */
  eye: [number, number, number];
}

/** Ways of breaking a text into lines: between words and between Chinese characters; a single word only on a tall stage. */
function hangBreaks(said: string, tall: boolean): string[][] {
  const given = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (given.length !== 1) return [given];
  const parts: string[] = [], letters = tall && !/\s/.test(given[0]);
  let open = false;
  for (const ch of graphemes(given[0])) {
    const cjk = isCjk(ch), stop = /^[、。，．！？：；）」』,.!?:;)\]}…·]$/.test(ch);
    if (/^\s$/.test(ch)) { parts.push(' '); open = false; }
    else if (parts.length && (stop || (open && !cjk && !letters))) parts[parts.length - 1] += ch;
    else { parts.push(ch); open = !cjk; }
  }
  /* a space belongs to the end of what stands before it */
  const units = parts.reduce<string[]>((u, p) => { if (p === ' ') u[u.length - 1] += ' '; else u.push(p); return u; }, []);
  const size = (u: string) => [...u].reduce((n, c) => n + (isCjk(c) ? 1.7 : 1), 0), out: string[][] = [];
  for (let rows = 1; rows <= Math.min(7, units.length); rows++) {
    const lines: string[] = [];
    let i = 0, left = units.reduce((n, u) => n + size(u), 0);
    for (let r = 0; r < rows; r++) {
      let line = units[i++], n = size(line);
      while (i < units.length && units.length - i > rows - r - 1 && (r === rows - 1 || n + size(units[i]) * 0.5 <= left / (rows - r))) { n += size(units[i]); line += units[i++]; }
      left -= n;
      lines.push(line.trim());
    }
    out.push(lines);
  }
  return out;
}

interface HangLine { text: string; x: number; y: number }
interface HangPress { lines: HangLine[]; wide: number; tall: number; dot: { x: number; y: number }; stem: number }

/** Lines set tight on their own ink, flush left, at 100 px. The red sphere needs a place after the last letter. */
function hangCompose(lines: string[], font: string): HangPress {
  const ctx = measurer(font, 100), cap = ctx.measureText(lines.some((l) => [...l].some(isCjk)) ? '國' : 'H').actualBoundingBoxAscent;
  const out: HangLine[] = [];
  let y = 0, wide = 0, dot = { x: 0, y: 0 };
  const stem = 0.2 * cap;
  lines.forEach((text, k) => {
    const m = ctx.measureText(text), up = m.actualBoundingBoxAscent, down = m.actualBoundingBoxDescent;
    y += (k ? cap * 0.17 : 0) + up;
    out.push({ text, x: m.actualBoundingBoxLeft, y });
    const right = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    if (k === lines.length - 1) { dot = { x: right + stem * 0.95, y: y - stem * 0.5 }; wide = Math.max(wide, right + stem * 1.5); }
    wide = Math.max(wide, right);
    y += Math.max(0, down);
  });
  return { lines: out, wide, tall: y, dot, stem };
}

/**
 * Spheres side by side inside a shape: a row along the contour with one in every corner, then row by row inwards,
 * then a little shaking until they sit. `p` is the distance from one to the next, in pixels.
 */
function hangPack(sd: Float32Array, w: number, h: number, p: number): { dots: number[]; voids: number[] } {
  const inset = 0.47 * p, data = new Uint8ClampedArray(w * h);
  for (let i = 0; i < data.length; i++) data[i] = 127.5 + (-sd[i] - inset) * 30;
  const xs: number[] = [], ys: number[] = [], edge: number[] = [];
  const near = new Float32Array(w * h).fill(9 * p);
  const reach = Math.ceil(p * 1.6);
  const spread = (x: number, y: number) => {
    const i0 = Math.max(0, Math.floor(x) - reach), i1 = Math.min(w - 1, Math.floor(x) + reach), j0 = Math.max(0, Math.floor(y) - reach), j1 = Math.min(h - 1, Math.floor(y) + reach);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i + 0.5 - x, dy = j + 0.5 - y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < near[j * w + i]) near[j * w + i] = d;
    }
  };
  const take = (x: number, y: number, rim: number) => { xs.push(x); ys.push(y); edge.push(rim); spread(x, y); };
  const gap = (x: number, y: number) => {
    let best = 9 * p;
    for (let k = xs.length - 1; k >= 0; k--) { const dx = xs[k] - x, dy = ys[k] - y, d = dx * dx + dy * dy; if (d < best * best) best = Math.sqrt(d); }
    return best;
  };
  for (const { points: q, area } of trace({ data, width: w, height: h }, 0.3)) {
    if (area < 0.02 * p * p) continue;
    const n = q.length / 2, at = (i: number) => [q[((i + n) % n) * 2], q[((i + n) % n) * 2 + 1]];
    const run = [0];
    for (let i = 1; i <= n; i++) { const [a, b] = at(i - 1), [c, d] = at(i); run.push(run[i - 1] + Math.hypot(c - a, d - b)); }
    const whole = run[n];
    const along = (s: number): [number, number] => {
      s = ((s % whole) + whole) % whole;
      let lo = 0, hi = n;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (run[m] <= s) lo = m; else hi = m; }
      const k = (s - run[lo]) / (run[lo + 1] - run[lo] || 1), [a, b] = at(lo), [c, d] = at(lo + 1);
      return [a + (c - a) * k, b + (d - b) * k];
    };
    /* corners: where the outline turns by a third of a right angle or more within half a sphere */
    const corners: number[] = [], ell = p * 0.45, turn: number[] = [];
    for (let i = 0; i < n; i++) {
      const [x, y] = at(i), [a, b] = along(run[i] - ell), [c, d] = along(run[i] + ell);
      turn.push(Math.abs(Math.atan2((x - a) * (d - y) - (y - b) * (c - x), (x - a) * (c - x) + (y - b) * (d - y))));
    }
    for (let i = 0; i < n; i++) {
      if (turn[i] < 0.75) continue;
      let top = true;
      for (let j = 1; j < n && top; j++) {
        for (const s of [1, -1]) {
          const m = (i + s * j + n * 4) % n, far = Math.min(Math.abs(run[m] - run[i]), whole - Math.abs(run[m] - run[i]));
          if (far < p * 0.6 && (turn[m] > turn[i] || (turn[m] === turn[i] && m < i))) top = false;
        }
        if (j > 12) break;
      }
      if (top) corners.push(run[i]);
    }
    if (!corners.length) corners.push(0);
    corners.forEach((from, k) => {
      const to = k + 1 < corners.length ? corners[k + 1] : corners[0] + whole, len = to - from, m = Math.max(1, Math.round(len / p));
      for (let i = 0; i < m; i++) { const [x, y] = along(from + (len * i) / m); if (gap(x, y) > 0.7 * p) take(x, y, 1); }
    });
  }
  /* inwards, nearest to the contour first */
  const inner: number[] = [], thin: number[] = [];
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
    const n = j * w + i, d = -sd[n];
    if (d > inset + 0.55 * p) inner.push(n);
    else if (d > 0.045 * p && d >= -sd[n - 1] - 0.05 && d >= -sd[n + 1] - 0.05 || (d > 0.045 * p && d >= -sd[n - w] - 0.05 && d >= -sd[n + w] - 0.05)) thin.push(n);
  }
  inner.sort((a, b) => sd[b] - sd[a]);
  for (let round = 0; round < 6; round++) {
    let got = 0;
    for (const n of inner) if (near[n] >= 0.9 * p && (near[n] <= 1.12 * p || round > 3)) { take((n % w) + 0.5, Math.floor(n / w) + 0.5, 0); got++; }
    if (!got && round > 3) break;
  }
  /* strokes too thin for a contour of their own get one row along their middle */
  thin.sort((a, b) => near[a] - near[b]);
  for (let round = 0; round < 3; round++) for (const n of thin) if (near[n] >= 0.92 * p && (near[n] < 1.3 * p || round > 1)) take((n % w) + 0.5, Math.floor(n / w) + 0.5, 2);

  const N = xs.length, cw = Math.ceil(w / p) + 1, ch = Math.ceil(h / p) + 1, head = new Int32Array(cw * ch), next = new Int32Array(N);
  const field = (x: number, y: number) => {
    const a = clamp(x - 0.5, 0, w - 1.001), b = clamp(y - 0.5, 0, h - 1.001), i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, n = j * w + i;
    return (sd[n] * (1 - s) + sd[n + 1] * s) * (1 - t) + (sd[n + w] * (1 - s) + sd[n + w + 1] * s) * t;
  };
  for (let round = 0; round < 40; round++) {
    head.fill(-1);
    for (let i = 0; i < N; i++) { const c = Math.floor(ys[i] / p) * cw + Math.floor(xs[i] / p); next[i] = head[c]; head[c] = i; }
    for (let i = 0; i < N; i++) {
      if (edge[i]) continue;
      let fx = 0, fy = 0;
      const cx = Math.floor(xs[i] / p), cy = Math.floor(ys[i] / p);
      for (let b = Math.max(0, cy - 1); b <= Math.min(ch - 1, cy + 1); b++) for (let a = Math.max(0, cx - 1); a <= Math.min(cw - 1, cx + 1); a++) {
        for (let k = head[b * cw + a]; k >= 0; k = next[k]) {
          const dx = xs[i] - xs[k], dy = ys[i] - ys[k], d = Math.sqrt(dx * dx + dy * dy);
          if (k === i || d > 1.12 * p || d < 1e-6) continue;
          const push = ((1.12 * p - d) / d) * 0.22;
          fx += dx * push; fy += dy * push;
        }
      }
      xs[i] += fx; ys[i] += fy;
      const over = field(xs[i], ys[i]) + inset;
      if (over > 0) { const e = 0.7, gx = field(xs[i] + e, ys[i]) - field(xs[i] - e, ys[i]), gy = field(xs[i], ys[i] + e) - field(xs[i], ys[i] - e), l = Math.hypot(gx, gy) || 1; xs[i] -= (gx / l) * over; ys[i] -= (gy / l) * over; }
    }
  }
  const out: number[] = [];
  for (let i = 0; i < N; i++) out.push(xs[i], ys[i]);
  /* what is still open, widest first: places for spheres to look out from behind the others */
  near.fill(9 * p);
  for (let i = 0; i < N; i++) spread(xs[i], ys[i]);
  const open: number[] = [], voids: number[] = [];
  for (let n = 0; n < sd.length; n++) if (-sd[n] > 0.4 * p && near[n] > 0.6 * p) open.push(n);
  for (let k = 0; k < 60; k++) {
    let best = -1, wide = 0.6 * p;
    for (const n of open) if (near[n] > wide) { wide = near[n]; best = n; }
    if (best < 0) break;
    voids.push((best % w) + 0.5, Math.floor(best / w) + 0.5);
    spread((best % w) + 0.5, Math.floor(best / w) + 0.5);
  }
  return { dots: out, voids };
}

export function hangRig(width: number, height: number, o: HangSet): HangRig {
  const aspect = width / height, tall = aspect < 0.92;
  /* The frame at the word, in metres: always the same amount of hall. */
  const area = 5.6, wide = area * Math.sqrt(aspect), high = area / Math.sqrt(aspect);
  const foot = -0.16 * high - (tall ? 0.45 : 0);
  const low = tall ? 0.6 : 0.34, room = { wide: wide * (tall ? 0.91 : 0.92), tall: Math.min(high * 0.69, foot + high * 0.94 - low) };

  /* The last full stop is the red sphere, so the text gives up its own. */
  const said = o.text.trim().replace(/[.。．·]+$/, ''), ring = !said.replace(/\s/g, '');
  let press: HangPress | null = null, best = 0;
  if (!ring) for (const lines of hangBreaks(said, tall)) {
    const c = hangCompose(lines, o.font), s = Math.min(room.wide / c.wide, room.tall / c.tall);
    if (s > best * (lines.length > 1 && !/\s/.test(said) && ![...said].some(isCjk) ? 1.5 : 1.04)) { best = s; press = c; }
  }
  const block = press ?? { lines: [], wide: 100, tall: 100, dot: { x: 50, y: 50 }, stem: 20 };
  if (!press) best = Math.min(room.wide, room.tall) / 100;
  best = Math.min(best, (room.tall * 0.9) / 60);

  const scale = Math.sqrt(190000 / (block.wide * block.tall)), pad = 6;
  const w = Math.ceil(block.wide * scale) + pad * 2, h = Math.ceil(block.tall * scale) + pad * 2;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.font = fontAt(o.font, 100 * scale);
  ctx.fillStyle = ctx.strokeStyle = '#fff';
  for (const l of block.lines) {
    const set = layoutText(l.text, { font: o.font, size: 100 * scale });
    for (const g of set.glyphs) ctx.fillText(g.ch, pad + l.x * scale + g.x, pad + l.y * scale);
  }
  if (ring) { ctx.lineWidth = 17 * scale; ctx.beginPath(); ctx.arc(w / 2, h / 2, 41 * scale, 0, 7); ctx.stroke(); }
  const rgba = ctx.getImageData(0, 0, w, h).data, ink = new Uint8ClampedArray(w * h);
  let inked = 0; // px²
  for (let i = 0; i < ink.length; i++) { ink[i] = rgba[i * 4 + 3]; inked += ink[i] / 255; }
  const sd = distanceField({ data: ink, width: w, height: h });

  let p = Math.sqrt(inked / o.count / 0.93), dots: number[] = [], voids: number[] = [];
  for (let k = 0; k < 3; k++) {
    p = clamp(p, 4, Math.max(w, h) / 6);
    ({ dots, voids } = hangPack(sd, w, h, p));
    const n = dots.length / 2;
    if (!n || Math.abs(n / o.count - 1) < 0.06) break;
    p *= Math.sqrt(n / o.count);
  }
  if (!dots.length) dots = [w / 2, h / 2];

  /* pixels to metres */
  const m = best / scale, step = p * m, r = 0.475 * step;
  const blockW = w * m, D = (high / 2) / (tall ? 0.33 : 0.235);
  const eye: [number, number, number] = [0, 1.75, D];
  const X = (x: number) => x * m - blockW / 2, Y = (y: number) => low + (h - pad - y) * m;
  const lead = clamp(block.stem * best * 0.5, 1.15 * step, 2.3 * step);
  const dot = ring ? { x: 0, y: Y(h / 2) } : { x: X(pad + block.dot.x * scale), y: Y(pad + block.dot.y * scale) - block.stem * best * 0.5 + lead };

  const next = stream(o.seed * 131 + 7), N = dots.length / 2;
  const span = Math.max(blockW, 1.2), half = span / 2;
  /* a grid as wide as the word, and one rail for the red sphere alone, in front of all the others */
  const C = Math.max(3, Math.round(Math.sqrt(N / (0.5 * o.depth)))), g = span / (C - 1), R = Math.max(3, Math.ceil(N / C)), total = C * R, count = total + 1;

  /* Every rail place needs a sphere: those left over fill the gaps, and the last few hide exactly behind another one. */
  const list = Array.from({ length: N }, (_, i) => [X(dots[i * 2]), Y(dots[i * 2 + 1])]);
  for (let k = 0; k < voids.length && list.length < total; k += 2) list.push([X(voids[k]), Y(voids[k + 1])]);
  while (list.length < total) list.push(list[Math.floor(next() * N)].slice());
  list.sort((a, b) => a[0] - b[0]);

  const rig: HangRig = {
    count, r, lead, columns: C, halfX: half, halfZ: ((R - 1) / 2) * g,
    gx: new Float32Array(count), gz: new Float32Array(count), wx: new Float32Array(count), wy: new Float32Array(count),
    near: new Uint16Array(count * 4), column: new Float32Array(count),
    frame: { wide, tall: high, foot }, eye, top: Y(pad),
  };
  /** Where a sphere on rail z has to hang to be seen at (x, y) on the word. */
  const place = (i: number, x: number, y: number, z: number) => {
    const k = (D - z) / D;
    rig.wx[i] = x * k;
    rig.wy[i] = Math.max(r * 1.5, eye[1] + (y - eye[1]) * k);
  };
  const Z = (k: number) => (k - (R - 1) / 2) * g;
  const site = new Int32Array(C * R).fill(-1);
  const solo = Z(R - 1) + lead + r + g * 0.8;
  rig.gx[0] = -half * 0.5; rig.gz[0] = solo;
  place(0, dot.x, dot.y, solo);
  /* Rail by rail nobody overtakes anybody, so no wire ever crosses another. Who gets which rail is dealt out so that neighbours in the word are far apart in depth, and no wire runs through a sphere of its own rail. */
  const lastX = new Float32Array(R * 2).fill(-99), lastY = new Float32Array(R * 2);
  let used = 0, made = 1;
  for (let c = 0; c < C; c++) {
    const rails = Array.from({ length: R }, (_, k) => k), group = list.slice(used, used + R);
    used += R;
    group.sort((a, b) => a[1] - b[1]);
    const shift = Math.floor(next() * rails.length);
    let free = rails.slice();
    group.forEach(([x, y], i) => {
      const wish = rails[(Math.floor(((i * 0.6180339887) % 1) * rails.length) + shift) % rails.length];
      let pickK = free[0], cost = 1e9;
      for (const k of free) {
        let c1 = Math.abs(k - wish) / R + next() * 0.15;
        for (const s of [0, 1]) {
          const dx = Math.abs(x - lastX[k * 2 + s]), dy = Math.abs(y - lastY[k * 2 + s]);
          if (dx < 2.1 * r && dy < 2.1 * r) c1 += 20; else if (dx < 1.15 * r) c1 += 4;
        }
        if (c1 < cost) { cost = c1; pickK = k; }
      }
      free = free.filter((k) => k !== pickK);
      lastX[pickK * 2 + 1] = lastX[pickK * 2]; lastY[pickK * 2 + 1] = lastY[pickK * 2];
      lastX[pickK * 2] = x; lastY[pickK * 2] = y;
      rig.gx[made] = c * g - half; rig.gz[made] = Z(pickK); rig.column[made] = c;
      place(made, x, y, Z(pickK));
      site[c * R + pickK] = made++;
    });
  }
  const nearest = clamp(Math.round((rig.gx[0] + half) / g), 0, C - 1);
  rig.near.set([0, 0, site[nearest * R + R - 1], 0], 0);
  for (let c = 0; c < C; c++) for (let k = 0; k < R; k++) {
    const i = site[c * R + k], to = (a: number, b: number) => (a < 0 || b < 0 || a >= C || b >= R ? i : site[a * R + b]);
    rig.near.set([to(c - 1, k), to(c + 1, k), to(c, k - 1), k === R - 1 && c === nearest ? 0 : to(c, k + 1)], i * 4);
  }
  return rig;
}
