import {
  GL, Sim, at, clamp, color, curves, define, font, fontAt, graphemes, isCjk, linear, mix, num, quadVert, text,
  type Host, type Mesh, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { causticApply, causticHull, causticLens, causticTurn, type CausticPose, type V3 } from './optics';
import { CAUSTIC_POSES, causticFloorFrag, causticPlasterFrag, causticSceneFrag, causticSheetFrag, causticSheetVert } from './shaders';
import { causticTransport } from './transport';

/**
 * Caustic: a word polished into a slab of clear acrylic. The lamp shines through it onto the floor, and only
 * when the slab hangs in one position do the folds of light fall together and can be read. Nothing is drawn
 * on the floor: `transport.ts` works out where light must go, `optics.ts` turns that into the slope of the
 * surface, and the shaders send the light through that surface and add up what lands.
 */
const causticParams = {
  text: text('LIGHT', '文字', { max: 30, multiline: true, hint: '一到六個粗體字最清楚；可換行，直幅會把字拉長' }),
  font: font('800 "Avenir Next", "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  ground: color('#e9e8e4', '地面顏色', { hint: '霧面石膏，只有被照到的地方看得到' }),
  edge: color('#f0240a', '側邊顏色', { hint: '壓克力在動的時候從側邊亮起來' }),
  light: color('#ffffff', '燈光顏色'),
  focus: num(1, '焦距', { min: 0.8, max: 1.8, unit: '×', hint: '壓克力離地面多遠；越遠，偏一點就越亂' }),
  turn: num(13, '扭轉幅度', { min: -40, max: 40, step: 1, unit: '°', hint: '對焦前後轉開多少，負值反向' }),
  lampSize: num(0.25, '燈的大小', { min: 0, max: 1, hint: '小燈的光紋銳利，大燈的邊緣變軟' }),
  threads: num(1, '光絲', { min: 0, max: 1.6, unit: '×', hint: '字裡面的亮紋和亮邊，像泳池底；0 = 平光' }),
  spill: num(0.035, '漏光', { min: 0.02, max: 0.4, hint: '字與字之間留下多少光' }),
  thickness: num(1, '壓克力厚度', { min: 0.3, max: 2, unit: '×' }),
  exposure: num(1, '曝光', { min: 0.4, max: 2, unit: '×' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};
type CausticOptions = Values<typeof causticParams>;

function causticScore(): Score {
  const pass = 0.85, far = 1.6, go = 2.15, hit = 2.62, hold = 4.95, down = hold + 0.62, up = down + 0.62, end = hold + 2.4;
  return {
    tracks: {
      // Through the one right position and out of it again; then back, and there it stays.
      swing: { label: '前後擺', count: 1, unit: '°', keys: [
        { t: 0, v: -19, e: [0.4, 0, 0.8, 0.7] }, { t: pass - 0.3, v: -15, e: [0.4, 0.3, 0.5, 1] }, { t: pass, v: 0.5, e: [0.5, 0, 0.6, 0.7] }, { t: pass + 0.3, v: -14, e: [0.35, 0.3, 0.6, 1] }, { t: far, v: -18, e: [0.4, 0, 0.6, 1] }, { t: go, v: -21, e: [0.5, 0, 0.25, 1] }, { t: hit, v: 1.4, e: curves.swing }, { t: hit + 0.32, v: -0.5, e: [0.4, 0, 0.6, 1] }, { t: hit + 1.15, v: 0.85, e: [0.4, 0, 0.6, 1] },
        { t: hold, v: -0.7, e: curves.swing }, { t: down, v: 2.5, e: [0.5, 0, 0.6, 1] }, { t: up, v: -7, e: curves.swing }, { t: end, v: -19 },
      ] },
      yaw: { label: '扭轉', count: 1, keys: [
        { t: 0, v: -1, e: [0.4, 0, 0.8, 0.8] }, { t: pass - 0.3, v: -0.86, e: [0.5, 0.3, 0.6, 0.7] }, { t: pass, v: 0, e: [0.4, 0.4, 0.4, 0.9] }, { t: pass + 0.35, v: 0.8, e: [0.3, 0.5, 0.6, 1] }, { t: go - 0.1, v: 1, e: [0.5, 0, 0.2, 1] }, { t: hit + 0.04, v: -0.05, e: curves.swing }, { t: hit + 0.4, v: 0.03, e: curves.swing }, { t: hit + 1.4, v: -0.07, e: curves.swing }, { t: hold, v: 0.06, e: curves.swing },
        { t: down, v: 0, e: curves.swing }, { t: end, v: -1 },
      ] },
      back: { label: '離地距離', count: 1, keys: [
        { t: 0, v: 0.36, e: [0.4, 0, 0.8, 0.7] }, { t: pass - 0.3, v: 0.3, e: [0.4, 0.3, 0.5, 1] }, { t: pass, v: 0, e: curves.swing }, { t: go, v: 0.42, e: [0.5, 0, 0.2, 1] }, { t: hit + 0.1, v: 0, e: 'linear' },
        { t: hold, v: 0, e: [0.5, 0, 0.4, 1] }, { t: down, v: -0.7, e: [0.6, 0, 0.25, 1] }, { t: up, v: 0.45, e: curves.swing }, { t: end, v: 0.36 },
      ] },
      lamp: { label: '燈的位置', count: 1, keys: [
        { t: 0, v: 0.3, e: [0.45, 0.1, 0.75, 0.7] }, { t: pass, v: 0, e: [0.3, 0.3, 0.6, 1] }, { t: go, v: -0.55, e: [0.5, 0, 0.15, 1] }, { t: hit + 0.12, v: 0, e: [0.3, 0.1, 0.7, 0.9] }, { t: hold, v: 0.05, e: curves.swing }, { t: end, v: 0.3 },
      ] },
      camera: { label: '鏡頭距離', count: 1, keys: [{ t: 0, v: 1.09, e: 'linear' }, { t: go, v: 1.12, e: [0.6, 0, 0.2, 1] }, { t: hit + 0.2, v: 1, e: 'linear' }, { t: hold, v: 0.98, e: curves.swing }, { t: up, v: 1.08, e: curves.swing }, { t: end, v: 1.09 }] },
    },
    marks: [{ t: pass, label: '閃過' }, { t: go, label: '拉回' }, { t: hit, label: '對焦' }, { t: down, label: '放下' }],
    hold,
    end,
  };
}

const CAUSTIC_LONG = 256, CAUSTIC_SHORT = 128; // cells of the plan along the longer and the shorter side of the word
const CAUSTIC_DT = 1 / 240;
/** Direction, frequency, phase. */
const CAUSTIC_WAVES = [[0.3, 0.8, 0.4], [1.25, 1, 2.1], [2.2, 0.7, 4.4], [2.75, 1.15, 1.2], [0.85, 1.25, 5.5], [1.8, 1.2, 3.3]] as const;

/** How deep inside a stroke each cell lies, 0 outside. Two sweeps, each cell asks its neighbours. */
function causticInside(ink: Float32Array, nx: number, ny: number, dx: number, dy: number): Float32Array {
  const d = new Float32Array(ink.length), slant = Math.hypot(dx, dy);
  const ask = (i: number, x: number, y: number, s: number) => {
    if (ink[i] < 0.5) { d[i] = 0; return; }
    let v = Math.min(x ? d[i - s] + dx : 0, y ? d[i - s * nx] + dy : 0);
    if (x && y) v = Math.min(v, d[i - s * nx - s] + slant);
    if (x < nx - 1 && y) v = Math.min(v, d[i - s * nx + s] + slant);
    d[i] = s > 0 ? v : Math.min(d[i], v);
  };
  for (let y = 0, i = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) ask(i, x, y, 1);
  for (let y = 0, i = nx * ny - 1; y < ny; y++) for (let x = 0; x < nx; x++, i--) ask(i, x, y, -1);
  return d;
}

/** A binomial blur, `passes` times. */
function causticBlur(src: Float32Array, nx: number, ny: number, passes: number): Float32Array {
  const a = src.slice(), b = new Float32Array(src.length);
  for (let k = 0; k < passes; k++) {
    for (let j = 0, i = 0; j < ny; j++) for (let x = 0; x < nx; x++, i++) b[i] = a[i] * 0.375 + (a[x ? i - 1 : i] + a[x < nx - 1 ? i + 1 : i]) * 0.25 + (a[x > 1 ? i - 2 : i] + a[x < nx - 2 ? i + 2 : i]) * 0.0625;
    for (let j = 0, i = 0; j < ny; j++) for (let x = 0; x < nx; x++, i++) a[i] = b[i] * 0.375 + (b[j ? i - nx : i] + b[j < ny - 1 ? i + nx : i]) * 0.25 + (b[j > 1 ? i - 2 * nx : i] + b[j < ny - 2 ? i + 2 * nx : i]) * 0.0625;
  }
  return a;
}

/** What a hand adds to the score: twist and swing of the slab, the lamp to the side and up; their speeds; and the grip. */
interface CausticHand { q: number[]; v: number[]; live: boolean; grip: 0 | 1 | 2; gx: number; gy: number; from: number[] }
const CAUSTIC_FREE = [[5.2, 0.12], [6.1, 0.12], [4.2, 0.6], [4.2, 0.6]] as const; // how each of them comes home: rad/s, damping

/** Every way of breaking the text over one to four lines; words stay whole. */
function causticBreaks(said: string): string[][] {
  const lines = said.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 4);
  if (lines.length !== 1) return [lines];
  const chars = graphemes(lines[0]), dense = chars.some(isCjk) && !lines[0].includes(' ');
  const units = dense ? chars : lines[0].split(/\s+/), glue = dense ? '' : ' ';
  const out: string[][] = [];
  for (let rows = 1; rows <= Math.min(4, units.length); rows++) {
    const row: string[] = [];
    let left = units.reduce((a, u) => a + u.length, 0), i = 0;
    for (let r = 0; r < rows; r++) {
      const line = [units[i++]];
      while (i < units.length && units.length - i > rows - r - 1 && line.join(glue).length + units[i].length / 2 <= left / (rows - r)) line.push(units[i++]);
      left -= line.join('').length;
      row.push(line.join(glue));
    }
    if (i < units.length) row[rows - 1] += glue + units.slice(i).join(glue);
    out.push(row);
  }
  return out;
}

function causticMount(host: Host<CausticOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const sheet = g.program(causticSheetVert, causticSheetFrag);
  const paving = g.program(quadVert, causticFloorFrag);
  const scene = g.program(quadVert, causticSceneFrag);
  const light = g.target(8, 8, { float: true });
  const paved = g.target(8, 8, { float: true });
  let nx = 0, ny = 0;
  const plaster = g.target(512, 512);
  g.begin(plaster);
  g.program(quadVert, causticPlasterFrag).use();
  g.draw();
  gl.bindTexture(gl.TEXTURE_2D, plaster.tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);

  /* multisampled: a fold can be thinner than a pixel */
  const stage = gl.createFramebuffer()!, stageColor = gl.createRenderbuffer()!;
  const format = g.half ? gl.RGBA16F : gl.RGBA8;
  const offered = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
  const finest = Math.min(4, offered?.[0] ?? 0);
  let stageKey = '';
  const sizeStage = (w: number, h: number) => {
    const key = `${w} ${h}`;
    if (key === stageKey) return;
    stageKey = key;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, finest, format, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
  };

  /* the sheet of light: one corner of the mesh to a corner of the plan */
  let mesh: Mesh | null = null;
  const weave = (x: number, y: number) => {
    if (mesh && nx === x) return;
    nx = x; ny = y;
    mesh?.dispose();
    const w = nx + 1, spots = new Float32Array(w * (ny + 1) * 2), index = new Uint32Array(nx * ny * 6);
    let n = 0;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { spots[(j * w + i) * 2] = i; spots[(j * w + i) * 2 + 1] = j; }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = j * w + i;
      // Diagonals alternate, so that no direction is favoured.
      index.set((i + j) & 1 ? [a, a + 1, a + w, a + 1, a + w + 1, a + w] : [a, a + 1, a + w + 1, a, a + w + 1, a + w], n);
      n += 6;
    }
    mesh = g.mesh({ spot: { size: 2, data: spots } }, ['spot'], index);
  };
  let relief: Tex | null = null;

  /* ---- the set: word around the origin, half as wide as 1; the slab between it and the lamp ---- */
  let half: [number, number] = [1, 0.45];
  let body: V3 = [0.8, 0.3, 0.05];
  let home: V3 = [0, 0.6, -0.8], lampHome: V3 = [0, 3, -4];
  let away = 1;
  let aim: V3 = [0, 0, 0];
  const REACH = 7;
  let tilt = 0.82; // how steeply the camera looks down
  let zoom = 1;

  /** `lead`: seconds that the hand's part is carried on from its last step. */
  const pose = (t: number, hand: CausticHand | null = null, lead = 0): CausticPose => {
    const s = host.score, o = host.opts;
    const back = at(s, 'back', t), lamp = at(s, 'lamp', t);
    const add = (i: number) => (hand?.live ? hand.q[i] + hand.v[i] * lead : 0);
    const pitch = (at(s, 'swing', t) * Math.PI) / 180 + add(1);
    const yaw = (o.turn * Math.PI / 180) * at(s, 'yaw', t) + add(0);
    const m = causticTurn(yaw, pitch), up = causticApply(m, 0, -body[1], 0);
    // Nearer to the lamp or down to the floor, always on the line between lamp and word, so the shadow stays where it is.
    const low = Math.max(0.05, (body[1] + 0.03) / home[1]), k = back < 0 ? 1 + back * (1 - low) : 1 + back;
    return {
      yaw, pitch,
      at: [home[0] * k + up[0], home[1] * k + body[1] + up[1], home[2] * k + up[2]],
      lamp: [lampHome[0] + lamp * 1.6 + add(2), lampHome[1] + add(3), lampHome[2]],
    };
  };

  function camera(t: number) {
    const far = REACH * at(host.score, 'camera', t);
    const f: V3 = [0, -Math.sin(tilt), -Math.cos(tilt)], u: V3 = [0, Math.cos(tilt), -Math.sin(tilt)], r: V3 = [1, 0, 0];
    const eye: V3 = [aim[0] - f[0] * far, aim[1] - f[1] * far, aim[2] - f[2] * far];
    const lx = zoom / REACH, ly = (lx * host.height) / host.width;
    const row = (a: V3, k: number) => [a[0] / k, a[1] / k, a[2] / k, -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]) / k];
    const X = row(r, lx), Y = row(u, ly), W = row(f, 1);
    const view = [0, 1, 2, 3].flatMap((i) => [X[i], Y[i], 0, W[i]]);
    const see = (p: V3): [number, number] => {
      const w = W[0] * p[0] + W[1] * p[1] + W[2] * p[2] + W[3];
      return [(X[0] * p[0] + X[1] * p[1] + X[2] * p[2] + X[3]) / w, (Y[0] * p[0] + Y[1] * p[1] + Y[2] * p[2] + Y[3]) / w];
    };
    return { eye, f, u, r, lx, ly, view, see };
  }

  /* ---- text to a picture on the floor ---- */
  let block = { rows: [''], across: 1, depth: 0.45 };
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const inkOf = (line: string, px: number) => {
    pen.font = fontAt(host.opts.font, px);
    const m = pen.measureText(line);
    return { l: m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight, a: m.actualBoundingBoxAscent, d: m.actualBoundingBoxDescent };
  };
  /**
   * Rows, and how wide and deep the word lies on the floor. Light that comes in low draws letters long, so
   * they may be stretched, on a tall stage more than on a wide one; whatever ends up largest in the picture wins.
   */
  function choose() {
    const flat = host.width / host.height, reach = mix(1.9, 3.3, clamp((1 / flat - 0.7) / 0.9));
    const like = mix(1.4, 2.3, clamp((1 / flat - 0.9) / 0.7)); // on a tall stage the letters stand up
    let best = -1;
    for (const rows of causticBreaks(host.opts.text)) {
      const inks = rows.map((r) => inkOf(r, 100));
      const wide = Math.max(1, ...inks.map((q) => q.l + q.r)), high = Math.max(1, inks.reduce((a, q) => a + q.a + q.d, 0) + (rows.length - 1) * 14);
      const natural = high / wide;
      for (const room of [0.3, 0.38, 0.45, 0.55, 0.7, 0.9, 1.15]) {
        const stretch = clamp(room / natural, 0.95, reach), depth = Math.min(room, natural * stretch), across = depth / (natural * stretch);
        // The slab above the word takes its share of the height.
        const frame = Math.max(across * 1.12, (1.15 * depth + 0.2) * flat);
        const size = ((across * depth) / frame ** 2) * (1 - 0.22 * Math.abs(stretch - like));
        if (size > best) { best = size; block = { rows, across, depth }; }
      }
    }
  }
  const margin = 0.085;
  function paint(): Float32Array {
    const k = 4, W = nx * k, H = ny * k, c = pen.canvas;
    c.width = W; c.height = H;
    const mx = (margin / half[0]) * W * 0.5 / (1 + margin / half[0]), my = (margin / half[1]) * H * 0.5 / (1 + margin / half[1]);
    const inks = block.rows.map((r) => inkOf(r, 400));
    const wide = Math.max(1, ...inks.map((q) => q.l + q.r));
    const gap = 56, high = Math.max(1, inks.reduce((a, q) => a + q.a + q.d, 0) + (inks.length - 1) * gap);
    // The canvas has the proportions of the grid, not of the floor.
    const sx = (W - 2 * mx) / wide, sy = (H - 2 * my) / high;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, W, H);
    pen.fillStyle = '#fff';
    let y = H / 2 - (high * sy) / 2;
    block.rows.forEach((r, i) => {
      const q = inks[i], w = (q.l + q.r) * sx;
      pen.font = fontAt(host.opts.font, 400);
      pen.setTransform(sx, 0, 0, sy, W / 2 - w / 2 + q.l * sx, y + q.a * sy);
      pen.fillText(r, 0, 0);
      y += (q.a + q.d + gap) * sy;
    });
    const px = pen.getImageData(0, 0, W, H).data, out = new Float32Array(nx * ny), base = host.opts.spill;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const o = (j * W + i) * 4;
      out[((j / k) | 0) * nx + ((i / k) | 0)] += (px[o] * 0.3 + px[o + 1] * 0.6 + px[o + 2] * 0.1) / 255 / (k * k);
    }
    /* light piles up along the rim of a stroke, as it does along the rim of anything polished */
    const cellX = (2 * (half[0] + margin)) / nx, cellZ = (2 * (half[1] + margin)) / ny;
    const near = causticBlur(out, nx, ny, 2), rim = Math.min(1, host.opts.threads);
    inside = causticInside(out, nx, ny, cellX, cellZ);
    halo = near;
    let deep = 0, count = 1;
    for (const d of inside) if (d > 0) { deep += d; count++; }
    stroke = (deep / count) * 4;
    for (let i = 0; i < out.length; i++) out[i] = base + (1 - base) * out[i] * (1 + rim * (3.2 * Math.max(0, out[i] - near[i]) - 0.12));
    return out;
  }
  let halo: Float32Array = new Float32Array(0), inside = halo, stroke = 0.1;

  /** Slow waves in the polish: inside the strokes they gather the light into threads, near an edge they die away. */
  function wave(to: Float32Array): Float32Array {
    const out = to.slice(), k = host.opts.threads, L = Math.max(0.05, Math.min(0.2, stroke * 1.2));
    if (!k) return out;
    const X = (half[0] + margin) * 2, Z = (half[1] + margin) * 2;
    for (let i = 0; i < out.length; i += 2) {
      const u = to[i], v = to[i + 1];
      const deep = inside[Math.min(ny - 1, (v * ny) | 0) * nx + Math.min(nx - 1, (u * nx) | 0)];
      if (!deep) continue;
      const x = u * X, z = v * Z;
      let gx = 0, gz = 0;
      for (const [a, f, p] of CAUSTIC_WAVES) {
        const kx = (Math.cos(a) * f * 6.2832) / L, kz = (Math.sin(a) * f * 6.2832) / L / 1.35, s = Math.sin(kx * x + kz * z + p) / (kx * kx + kz * kz);
        gx += kx * s; gz += kz * s;
      }
      // Never further than halfway to the edge: the letter keeps its shape.
      const g = (0.42 * k) / (1 + (0.42 * k * Math.hypot(gx, gz)) / (0.5 * deep));
      out[i] += (gx * g) / X; out[i + 1] += (gz * g) / Z;
    }
    return out;
  }

  let plan: Float32Array | null = null;
  /** Hang the slab so that its shadow covers the word, and find the shape that turns the shadow into it. */
  function build(redraw: boolean) {
    const o = host.opts, tall = host.height / host.width;
    const E = (33 * Math.PI) / 180, S = 5.2;
    choose();
    tilt = mix(0.82, 1.0, clamp((tall - 1) / 0.6));
    half = [block.across, block.depth];
    if (half[0] < half[1]) weave(CAUSTIC_SHORT, CAUSTIC_LONG); else weave(CAUSTIC_LONG, CAUSTIC_SHORT);
    away = 0.85 * o.focus * (0.75 + 0.5 * clamp(tall, 0.5, 1.8));
    lampHome = [0, Math.sin(E) * S, -Math.cos(E) * S];
    if (redraw || !plan) plan = causticTransport(paint(), nx, ny, (half[0] + margin) / (half[1] + margin)).to;
    const goal = wave(plan);
    /* Exactly the window in this upright plane through which the lamp sees the word, and a little more, to gather from. */
    const more = 1.16;
    let lens: ReturnType<typeof causticLens> | null = null;
    for (let i = 0; i < 24; i++) {
      const plane = -Math.cos(E) * away;
      const through = (z: number) => lampHome[1] * (1 - (plane - lampHome[2]) / (z - lampHome[2]));
      const top = through((half[1] + margin) * more), low = through(-(half[1] + margin) * more);
      // The shadow is narrower at the far end, and the word has to lie inside it there too.
      const across = (z: number, x: number) => (x * (plane - lampHome[2])) / (z - lampHome[2]);
      body = [Math.max(across(0, (half[0] + margin) * more), across(-half[1], half[0] + margin * 0.5)), (top - low) / 2, 0.045 * o.thickness * Math.sqrt(half[0])];
      home = [0, (top + low) / 2, plane];
      // Seen from the camera it must not hang in front of the word, and it must not have to bend light too hard.
      if (low * Math.cos(tilt) - (plane + body[2]) * Math.sin(tilt) > (half[1] + 0.12) * Math.sin(tilt) || away > 2.6) {
        lens = causticLens(goal, nx, ny, body, { yaw: 0, pitch: 0, at: home, lamp: lampHome }, (u, v) => [(u * 2 - 1) * (half[0] + margin), (v * 2 - 1) * (half[1] + margin)]);
        if (lens.strain < 0.004 || away > 2.6) break;
      }
      away *= 1.07;
    }
    // Where the light has nothing to draw, the polish is left a little dull.
    const ink = new Float32Array(goal.length / 2), w = nx + 1;
    for (let i = 0; i < ink.length; i++) ink[i] = clamp(halo[Math.min(ny - 1, (goal[i * 2 + 1] * ny) | 0) * nx + Math.min(nx - 1, (goal[i * 2] * nx) | 0)] * 4);
    for (let j = 0, i = 0; j <= ny; j++) for (let k = 0; k <= nx; k++, i++) {
      const least = Math.min(ink[i], ink[k ? i - 1 : i], ink[k < nx ? i + 1 : i], ink[j ? i - w : i], ink[j < ny ? i + w : i]);
      lens!.relief[i * 4 + 2] = Math.max(clamp(least * 1.5 - 0.5), lens!.relief[i * 4 + 2] * (0.15 + 0.85 * least));
    }
    const fresh = g.texture({ data: lens!.relief, width: nx + 1, height: ny + 1, channels: 4 });
    if (relief) gl.deleteTexture(relief.tex);
    relief = fresh;
    /* frame it: the word fills the width, the slab stands above it */
    zoom = 1.2;
    aim = [0, 0, 0];
    const hold = host.score.hold;
    for (let i = 0; i < 8; i++) {
      const cam = camera(hold * 0.7);
      const low = cam.see([half[0], 0, half[1]]), top = cam.see([0, home[1] + body[1] * 0.95, home[2]]);
      zoom *= Math.max(Math.abs(low[0]) / 0.85, (top[1] - low[1]) / 1.86);
      const mid = (low[1] + top[1]) / 2;
      aim = [0, aim[1] + (mid * cam.ly * REACH) * Math.cos(tilt), aim[2] - (mid * cam.ly * REACH) * Math.sin(tilt)];
    }
  }

  /* ---- the hand ---- */
  const corner = (q: CausticPose, m: readonly number[], c: number): V3 => {
    const v = causticApply(m, c & 1 ? body[0] : -body[0], c & 2 ? body[1] : -body[1], c & 4 ? body[2] : -body[2]);
    return [v[0] + q.at[0], v[1] + q.at[1], v[2] + q.at[2]];
  };
  const outline = new Float32Array(18);
  const onSlab = (x: number, y: number, t: number, hand: CausticHand) => {
    const q = pose(t, hand), m = causticTurn(q.yaw, q.pitch), cam = camera(t);
    causticHull([0, 1, 2, 3, 4, 5, 6, 7].map((c) => cam.see(corner(q, m, c))), outline, 0);
    let d = -1e9;
    for (let i = 0; i < 18; i += 3) d = Math.max(d, outline[i] * (x * 2 - 1) + outline[i + 1] * (1 - y * 2) - outline[i + 2]);
    return d < 0.09;
  };
  const sim = new Sim<CausticHand>({
    dt: CAUSTIC_DT, every: 60,
    init: () => ({ q: [0, 0, 0, 0], v: [0, 0, 0, 0], live: false, grip: 0, gx: 0, gy: 0, from: [0, 0, 0, 0] }),
    clone: (s) => ({ ...s, q: s.q.slice(), v: s.v.slice(), from: s.from.slice() }),
    advance: (s, clock, input) => {
      const f = input.at(clock + CAUSTIC_DT), t = Math.min(clock, host.score.hold);
      if (!f.down) s.grip = 0;
      else if (!s.grip) {
        s.grip = onSlab(f.x, f.y, t, s) ? 1 : 2;
        s.live = true;
        s.gx = f.x; s.gy = f.y;
        s.from = s.q.slice();
      }
      if (!s.live) return;
      const dx = f.x - s.gx, dy = ((f.y - s.gy) * host.height) / host.width;
      const bend = (v: number, far: number) => far * Math.tanh(v / far);   // the end of the way is soft
      const want = s.grip === 1 ? [bend(s.from[0] + dx * 2, 0.75), bend(s.from[1] - dy * 2.2, 0.6)] : s.grip === 2 ? [0, 0, bend(s.from[2] - dx * 4.5, 2.4), bend(s.from[3] - dy * 4, 1.3)] : [];
      const base = [(host.opts.turn * Math.PI / 180) * at(host.score, 'yaw', t), (at(host.score, 'swing', t) * Math.PI) / 180];
      for (let i = 0; i < 4; i++) {
        const [w, z] = CAUSTIC_FREE[i], held = want[i] !== undefined && (s.grip === 1) === i < 2;
        const k = held ? 26 : w;
        let a = (held ? want[i] - s.q[i] : -s.q[i]) * k * k - 2 * (held ? 0.85 : z) * k * s.v[i];
        if (i < 2) {
          // Close to the one right position the slab falls into it, like a lens that snaps into focus.
          const off = base[i] + s.q[i], near = Math.exp(-((off / 0.055) ** 2));
          // At speed it swings straight through.
          a -= near * (off * (held ? 1500 : 500) + s.v[i] * (held ? 30 : 1.5 + 26 * Math.exp(-((s.v[i] / 0.55) ** 2))));
        }
        s.v[i] += a * CAUSTIC_DT;
        s.q[i] += s.v[i] * CAUSTIC_DT;
      }
    },
  }, host.input);

  const turns = new Float32Array(9 * CAUSTIC_POSES), ats = new Float32Array(3 * CAUSTIC_POSES);
  const seen = new Float32Array(18 * CAUSTIC_POSES), fall = new Float32Array(18 * CAUSTIC_POSES);

  return {
    layout(changed) {
      host.needFont(host.opts.font, host.opts.text);
      const redraw = ['*', 'size', 'font', 'text', 'spill', 'threads'].some((k) => changed.has(k));
      if (redraw || changed.has('focus') || changed.has('thickness')) build(redraw);
      return 1;
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock, still, quality }) {
      const o = host.opts;
      const w = g.canvas.width, h = g.canvas.height;
      const cam = camera(t);
      const hand = sim.at(clock), lead = clock - Math.floor(clock / CAUSTIC_DT + 1e-6) * CAUSTIC_DT;
      const open = o.shutter / 360 / 24, beat = Math.max(open, 1 / 200);
      const p0 = pose(t - beat / 2, hand, lead - beat / 2), p1 = pose(t + beat / 2, hand, lead + beat / 2), mid = pose(t, hand, lead);
      const shift = Math.hypot(p1.yaw - p0.yaw, p1.pitch - p0.pitch, p1.at[1] - p0.at[1], p1.at[2] - p0.at[2], p1.lamp[0] - p0.lamp[0], p1.lamp[1] - p0.lamp[1]);
      const moving = open > 0 && shift > 0.004;
      for (let k = 0; k < CAUSTIC_POSES; k++) {
        const ahead = ((k + 0.5) / CAUSTIC_POSES - 0.5) * open, q = moving ? pose(t + ahead, hand, lead + ahead) : mid;
        const m = causticTurn(q.yaw, q.pitch);
        turns.set(m, k * 9);
        ats.set(q.at, k * 3);
        const flat: [number, number][] = [], onFloor: [number, number][] = [];
        for (let c = 0; c < 8; c++) {
          const p = corner(q, m, c);
          const s = cam.see(p);
          flat.push([(s[0] * 0.5 + 0.5) * w, (s[1] * 0.5 + 0.5) * h]);
          const f = q.lamp[1] / Math.max(0.05, q.lamp[1] - p[1]);
          onFloor.push([q.lamp[0] + (p[0] - q.lamp[0]) * f, q.lamp[2] + (p[2] - q.lamp[2]) * f]);
        }
        causticHull(flat, seen, k * 18);
        causticHull(onFloor, fall, k * 18);
      }
      const middle = (q: CausticPose) => {
        const f = q.lamp[1] / Math.max(0.05, q.lamp[1] - q.at[1]);
        return cam.see([q.lamp[0] + (q.at[0] - q.lamp[0]) * f, 0, q.lamp[2] + (q.at[2] - q.lamp[2]) * f]);
      };
      const m0 = middle(p0), m1 = middle(p1);
      const mm = causticTurn(mid.yaw, mid.pitch);
      const wire: number[] = [], wireShade: number[] = [];
      for (const s of [-0.62, 0.62]) {
        const l = causticApply(mm, s * body[0], body[1], 0);
        const a: V3 = [mid.at[0] + l[0], mid.at[1] + l[1], mid.at[2] + l[2]];
        const b: V3 = [s * body[0] * 0.9, a[1] + 4, home[2]];
        const A = cam.see(a), B = cam.see([mix(a[0], b[0], 0.4), mix(a[1], b[1], 0.4), mix(a[2], b[2], 0.4)]);
        const x = (B[0] - A[0]) * w, y = (B[1] - A[1]) * h, n = Math.hypot(x, y);
        wire.push((A[0] * 0.5 + 0.5) * w, (A[1] * 0.5 + 0.5) * h, x / n, y / n);
        const drop = (p: V3) => { const f = mid.lamp[1] / (mid.lamp[1] - p[1]); return [mid.lamp[0] + (p[0] - mid.lamp[0]) * f, mid.lamp[2] + (p[2] - mid.lamp[2]) * f]; };
        const P = drop(a), Q = drop([mix(a[0], b[0], 0.1), mix(a[1], b[1], 0.1), mix(a[2], b[2], 0.1)]);
        const d = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1;
        wireShade.push(P[0], P[1], (Q[0] - P[0]) / d, (Q[1] - P[1]) / d);
      }

      const { eye, f, u, r, lx, ly } = cam;
      // Playing on a slow card, a large picture goes without the finer sampling, and the light lands on a slightly coarser floor.
      const fine = finest > 0 && (still ? quality > 0.5 : quality > 0.9 || w * h < 140000);
      const coarse = still || fine ? 1 : 0.78, fw = Math.round(w * coarse), fh = Math.round(h * coarse);
      const floorRow = (i: number) => {
        // x (or z) of the place under a pixel, times ray.y; a linear function of the pixel
        const num1 = (a: V3) => (i < 0 ? a[1] : eye[i] * a[1] - a[i] * eye[1]);
        const X = num1(r) * lx, Y = num1(u) * ly, F = num1(f);
        return [(X * 2) / fw, (Y * 2) / fh, F - X - Y];
      };

      /* 1. the light */
      const power = (0.4 * o.exposure * Math.hypot(...lampHome) ** 3) / lampHome[1];
      gl.disable(gl.DEPTH_TEST);
      g.resize(light, fw, fh);
      if (fine) sizeStage(fw, fh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fine ? stage : light.fbo);
      gl.viewport(0, 0, fw, fh);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      g.blend('add');
      sheet.use({
        grid: [nx, ny], moving: moving ? 1 : 0, relief: relief!, body, turn: mm, turnB: causticTurn(p1.yaw, p1.pitch),
        at: mid.at, atB: p1.at, lamp: mid.lamp, lampB: p1.lamp, view: cam.view,
        floorX: floorRow(0), floorZ: floorRow(2), floorW: floorRow(-1), cell: (4 * body[0] * body[1]) / (nx * ny), most: (fine ? 6 : 1.5) / power,
      });
      g.draw(mesh!);
      g.blend('off');
      if (fine) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, light.fbo);
        gl.blitFramebuffer(0, 0, fw, fh, 0, 0, fw, fh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }

      /* 2. the floor */
      const set = {
        eye, camR: r, camU: u, camF: f, lamp: mid.lamp, lens: [lx, ly, (w / 2) / lx], size: [w, h], pool: [0, 0.12, 0.45 + 1.1 * Math.max(half[0], half[1]), clamp((0.98 * Math.sqrt(Math.max(half[0], half[1]))) / Math.sqrt(half[1]), 0.8, 1.7)],
        ground: linear(o.ground).slice(0, 3), tint: linear(o.light).slice(0, 3),
        power, fill: 0.012,
        moving: moving ? 1 : 0, looks: still && quality > 0.5 ? 8 : 1,
      };
      g.resize(paved, fw, fh);
      g.begin(paved, null);
      paving.use({ ...set, size: [fw, fh], lens: [lx, ly, (fw / 2) / lx], caustic: light, plaster, fall, wireShade, lampSize: 0.02 * o.lampSize, soft: 0.004 + 0.02 * o.lampSize, taps: still ? 24 : 9, drift: [(m1[0] - m0[0]) / 2, (m1[1] - m0[1]) / 2], least: fine ? 0 : 0.6 });
      g.draw();

      /* 3. wires and slab */
      // Red is for the slab on its way: out of place, or passing through its place at speed.
      const stray = Math.hypot(mid.yaw, mid.pitch, (mid.at[1] - home[1]) * 0.6), pace = Math.hypot(p1.yaw - p0.yaw, p1.pitch - p0.pitch, (p1.at[1] - p0.at[1]) * 0.6) / beat;
      g.begin(null, null);
      scene.use({ ...set, paved, relief: relief!, body, turns, ats, seen, wire, view: cam.view, edge: linear(o.edge).slice(0, 3), heat: clamp(stray * 10 + pace * 0.9 - 0.3) });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

export const caustic = define({
  id: 'caustic',
  params: causticParams,
  score: causticScore,
  mount: causticMount,
  poster: 0.62,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 4.2,
  say: (o) => o.text.replace(/\n/g, ' '),
});
