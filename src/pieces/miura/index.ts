import {
  GL, Sim, at, clamp, color, curves, define, linear, media, mediaKit, num, quadVert, smooth,
  type Host, type Mesh, type Program, type Renderer, type Score, type Target, type Tex, type Values,
} from '../../core';
import { MIURA_DT, MIURA_RINGS, miuraHand, type MiuraState } from './hand';
import { MIURA_FULL, miuraGrid, miuraPose, type MiuraGrid } from './sheet';
import {
  miuraBlurFrag, miuraFootFrag, miuraFootVert, miuraFrag, miuraGroundFrag, miuraGroundVert, miuraLampVert, miuraNoneFrag, miuraRestFrag, miuraSlots,
  miuraMoveFrag, miuraMoveVert, miuraMoveGroundFrag, miuraToothFrag, miuraVert,
} from './paint';
import { MiuraSmear } from './smear';

/**
 * Miura: the picture is a stiff sheet with one mechanism in it. Two corners are pushed, every crease closes at
 * once, the pack turns over in the air, lands, and one pull opens it as the other picture.
 * The way back is the same sheet opened like a map: panel after panel swings over from a corner.
 */
const params = {
  from: media('', '前'),
  to: media('', '後'),
  wait: num(0.9, '開始前停留', { min: 0, max: 4, unit: '秒' }),
  cols: num(12, '長邊摺數', { min: 4, max: 20, step: 1, hint: '沿長邊的格數，收合後幾乎沒有寬度' }),
  rows: num(7, '短邊摺數', { min: 3, max: 12, step: 1, hint: '格數越少，收成的紙塊越高' }),
  slant: num(24, '斜角', { min: 8, max: 40, step: 1, unit: '°', hint: '摺線歪多少；越歪，短邊收得越少' }),
  travel: num(0.5, '先後差', { min: 0, max: 1, hint: '兩個角比中間早多少動；0 = 整張同時' }),
  ripple: num(0.6, '餘波', { min: 0, max: 1, hint: '攤平後紙面回彈的幅度' }),
  lining: color('#f0240a', '背面顏色'),
  sheen: num(0.45, '紙面光澤', { min: 0, max: 1, hint: '0 = 粗面紙，1 = 上光紙' }),
  tilt: num(44, '鏡頭傾角', { min: 0, max: 62, step: 1, unit: '°', hint: '紙塊收緊時鏡頭壓低多少；0 = 始終俯視' }),
  ground: color('#c4c4c2', '桌面顏色'),
  light: num(-108, '主燈方向', { min: -180, max: 180, step: 1, unit: '°', hint: '0 = 從上方來，負值偏左' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};

function score(o: Values<typeof params>, units: number): Score {
  const s = o.wait;
  const shut = s + 1.14, slap = s + 1.66, pull = s + 1.9, flat = pull + 1.6;
  const lag = (0.26 * o.travel) / Math.max(1, units - 1);
  const hold = flat + 0.26 * o.travel + 1.28;
  const flip = 0.62, wave = 1.5 - flip;
  return {
    tracks: {
      fold: { label: '摺合', each: lag, keys: [
        { t: s, v: 0, e: [0.2, 0.6, 0.5, 1] }, { t: s + 0.36, v: 0.13, e: [0.5, 0, 0.35, 1] }, { t: shut - 0.02, v: 1, e: 'linear' },
        // It lands on its folds: they give way, carry the weight for a moment, and are pressed shut before the pull.
        { t: slap, v: 1, e: curves.toss }, { t: slap + 0.045, v: 0.978, e: 'linear' }, { t: slap + 0.15, v: 0.981, e: curves.swing }, { t: pull, v: 1, e: { spring: [2.2, 1 - 0.62 * o.ripple] } }, { t: flat, v: 0 },
      ] },
      lift: { label: '離地', count: 1, keys: [
        { t: shut - 0.02, v: 0, e: curves.toss }, { t: shut + 0.25, v: 0.34, e: curves.fall }, { t: slap, v: 0 },
      ] },
      turn: { label: '翻身', unit: '°', count: 1, keys: [{ t: shut, v: 0, e: [0.35, 0.2, 0.6, 0.85] }, { t: slap, v: 360 }] },
      camera: { label: '鏡頭', count: 1, keys: [
        { t: s + 0.2, v: 0, e: [0.6, 0, 0.3, 1] }, { t: shut + 0.05, v: 0.9, e: 'linear' }, { t: pull, v: 1, e: [0.4, 0, 0.1, 1] }, { t: pull + 0.7, v: 0 },
      ] },
      jolt: { label: '落地重量', count: 1, keys: [{ t: slap, v: 0, e: curves.toss }, { t: slap + 0.045, v: 1, e: 'linear' }, { t: slap + 0.13, v: 0.82, e: curves.swing }, { t: slap + 0.3, v: 0 }] },
      flip: { label: '翻頁', each: wave / Math.max(1, units - 1), keys: [
        { t: hold, v: 0, e: [0.45, 0.05, 0.75, 0.6] }, { t: hold + flip * 0.72, v: 1, e: curves.toss }, { t: hold + flip * 0.85, v: 0.965, e: curves.fall }, { t: hold + flip, v: 1 },
      ] },
      lean: { label: '回程側傾', count: 1, keys: [{ t: hold, v: 0, e: curves.swing }, { t: hold + 0.7, v: 1, e: curves.swing }, { t: hold + 1.5, v: 0 }] },
    },
    marks: [{ t: shut, label: '收緊' }, { t: slap, label: '落地' }, { t: pull, label: '拉開' }, { t: hold + 0.1, label: '翻頁' }],
    hold,
    end: hold + 1.5,
  };
}

const AREA = 1.6;       // the stage, whatever its shape, covers this much of the world
const LENS = 0.3;       // half the long side over the distance of the camera
const THICK = 0.0055;
const SPREAD = 1.7;     // half the side of the floor that knows about contact
const FOOT = 144;
const STRIDE = { place: 3, flat2: 2, normal: 3, along: 3, across: 3, gaps: 4, folds: 4, kind: 1, next: 3 } as const;

interface View { eye: number[]; r: number[]; u: number[]; f: number[]; lens: [number, number] }
/** Everything that decides one moment of the picture. */
interface Moment {
  resting: boolean;
  /** 0 = the picture itself, 1 = paper under a lamp. */
  live: number;
  /** How far the lamp is cut down to a lane. */
  doors: number;
  view: View;
  /** The panels are the exit's: single leaves above a flat picture. */
  leaves: boolean;
  /** The folded sheet stands with the printed side on top. */
  up: boolean;
  /** How far the lamp has gone up. */
  high: number;
  /** The sheet shows the second picture. */
  second: boolean;
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = new MiuraSmear(g);
  const move = g.program(miuraMoveVert, miuraMoveFrag);
  const moveFloor = g.program(miuraGroundVert, miuraMoveGroundFrag);
  const paper = [8, 20].map((n) => g.program(miuraVert, miuraFrag(n)));
  const floor = [8, 20].map((n) => g.program(miuraGroundVert, miuraGroundFrag(n)));
  const lampPass = g.program(miuraLampVert, miuraNoneFrag);
  const footPass = g.program(miuraFootVert, miuraFootFrag);
  const blur = g.program(quadVert, miuraBlurFrag);
  const rest = g.program(quadVert, miuraRestFrag);

  const tooth = g.target(512, 512);
  g.begin(tooth);
  g.program(quadVert, miuraToothFrag).use();
  g.draw();
  gl.bindTexture(gl.TEXTURE_2D, tooth.tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);

  const foot = g.target(FOOT, FOOT);
  const footSpare = g.target(FOOT, FOOT);

  /* What the lamp sees. */
  const lampTex: Tex = { tex: gl.createTexture()!, width: 0, height: 0 };
  const lampFbo = gl.createFramebuffer()!;
  const sizeLamp = (n: number) => {
    if (lampTex.width === n) return;
    lampTex.width = lampTex.height = n;
    gl.bindTexture(gl.TEXTURE_2D, lampTex.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, n, n, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lampFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, lampTex.tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
  };

  /* Multisampled stage: paper has clean edges. */
  const stage = gl.createFramebuffer()!;
  const stageColor = gl.createRenderbuffer()!;
  const stageDepth = gl.createRenderbuffer()!;
  const format = g.half ? gl.RGBA16F : gl.RGBA8;
  const finest = Math.min(4, (gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null)?.[0] ?? 0);
  let stageSize = '';
  const sizeStage = (w: number, h: number, n: number) => {
    if (stageSize === `${w}x${h}x${n}`) return;
    stageSize = `${w}x${h}x${n}`;
    for (const [rb, kind, slot] of [[stageColor, format, gl.COLOR_ATTACHMENT0], [stageDepth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]] as const) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, kind, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, rb);
    }
  };

  /* The two pictures, with smaller copies for panels seen at an angle. */
  const fine = gl.getExtension('EXT_texture_filter_anisotropic');
  const prints: Record<string, { version: number; tex: Tex }> = {};
  const print = (key: 'from' | 'to'): Tex => {
    const plate = host.plate(key);
    const kept = (prints[key] ??= { version: -1, tex: { tex: gl.createTexture()!, width: 0, height: 0 } });
    if (kept.version !== plate.version) {
      kept.version = plate.version;
      kept.tex.width = plate.canvas.width;
      kept.tex.height = plate.canvas.height;
      gl.bindTexture(gl.TEXTURE_2D, kept.tex.tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, plate.canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
      if (fine) gl.texParameterf(gl.TEXTURE_2D, fine.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    }
    return kept.tex;
  };

  let W = 1, H = 1;                    // the stage in the world
  let wide = true;                     // p runs along x; on a tall stage it runs down
  let grid: MiuraGrid = miuraGrid(1.6, 1, 4, 3, 20);
  let steps = 1;                       // staggered units
  let lag = new Float64Array(0);       // per vertex: how late it moves in the score, in units
  let turnAt = new Float64Array(0);    // per panel: when it swings over in the exit, in units
  let angle = new Float64Array(0);
  let pos = new Float64Array(0);
  let mesh: Mesh | null = null;
  const data = {} as Record<(typeof miuraSlots)[number], Float32Array>;
  let quads = 0;
  let names = new Int32Array(0);       // per quad: which part of the paper it is, the same at any time
  let after = new Float32Array(0);     // places by that name, a moment later

  let sim: Sim<MiuraState> | null = null;
  let simKey = '';
  let shown: MiuraState | null = null;
  let shownAt = 0;

  /** Camera: straight above the middle at rest, where the sheet fills the picture exactly. */
  const camera = (view: number, lean: number, jolt = 0, rise = 0): View => {
    const long = Math.max(W, H);
    const tilt = ((host.opts.tilt * view + 14 * lean) * Math.PI) / 180;
    const yaw = 0.42 * view * (wide ? 1 : 0.6);
    const tall = grid.q * Math.sin(grid.gamma); // of the pack
    const dist = (long / 2 / LENS) * (1 + Math.max(0, tall - 0.14) * 1.1 * view - (wide ? 0.34 : 0.4) * view - 0.085 * lean + 0.25 * rise);
    const ct = Math.cos(tilt), st = Math.sin(tilt), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const f = [-sy * st, cy * st, -ct];
    const r = [cy, sy, 0];
    const u = [r[1] * f[2], -r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const lookAt = [0, 0, 0.42 * tall * view + rise];
    const shake = -jolt * 0.022;
    return { eye: [0, 1, 2].map((i) => lookAt[i] - f[i] * dist + u[i] * shake), r, u, f, lens: [(long / 2 / LENS / W) * 2, (long / 2 / LENS / H) * 2] };
  };
  /** The spot on the floor under a point of the stage, along p and q of the sheet. */
  const pick = (x: number, y: number, view: number): [number, number] => {
    const c = camera(view, 0);
    const d = [0, 1, 2].map((i) => c.f[i] + (c.r[i] * (x * 2 - 1)) / c.lens[0] + (c.u[i] * (1 - y * 2)) / c.lens[1]);
    const k = -c.eye[2] / d[2];
    const X = c.eye[0] + d[0] * k, Y = c.eye[1] + d[1] * k;
    return wide ? [X, -Y] : [-Y, X];
  };

  function build() {
    const o = host.opts;
    const k = Math.sqrt(AREA / (host.width * host.height));
    W = host.width * k;
    H = host.height * k;
    wide = W >= H;
    const cols = Math.round(o.cols), rows = Math.round(o.rows);
    grid = miuraGrid(Math.max(W, H), Math.min(W, H), cols, rows, o.slant);
    steps = cols + rows;
    lag = new Float64Array((cols + 1) * (rows + 1));
    angle = new Float64Array(lag.length);
    pos = new Float64Array(lag.length * 3);
    for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
      // The two corners that are pulled lead; the diagonal between them comes last.
      const s = i / cols + j / rows - 1;
      lag[i * (rows + 1) + j] = (1 - (Math.sqrt(s * s + 0.05) - Math.sqrt(0.05)) / (Math.sqrt(1.05) - Math.sqrt(0.05))) * (steps - 1);
    }
    turnAt = new Float64Array(cols * rows);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      // It starts with one leaf and gathers pace: the last ones slap down together.
      const d = (i + j * 0.75) / (cols - 1 + (rows - 1) * 0.75);
      turnAt[i * rows + j] = (1 - (1 - d) ** 1.45) * (steps - 1);
    }
    // Panels, plus the cut edge of the sheet; in the exit every leaf has edges of its own.
    const room = cols * rows * 4 + 1;
    mesh?.dispose();
    for (const s of miuraSlots) data[s] = new Float32Array(room * 4 * STRIDE[s]);
    names = new Int32Array(room);
    after = new Float32Array(room * 12);
    const index = new Uint32Array(room * 6);
    for (let n = 0; n < room; n++) [0, 1, 2, 2, 1, 3].forEach((v, e) => { index[n * 6 + e] = n * 4 + v; });
    mesh = g.mesh(Object.fromEntries(miuraSlots.map((s) => [s, { size: STRIDE[s], data: data[s] }])), miuraSlots, index);
  }

  /* ---- vertices to buffers ---- */
  const put = (slot: (typeof miuraSlots)[number], v: number, a: number, b = 0, c = 0, d = 0) => {
    const n = STRIDE[slot], to = data[slot], i = v * n;
    to[i] = a;
    if (n > 1) to[i + 1] = b;
    if (n > 2) to[i + 2] = c;
    if (n > 3) to[i + 3] = d;
  };
  const cross = (a: readonly number[], b: readonly number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a: number[]) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const minus = (a: readonly number[], b: readonly number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** Sheet to world: p, q, z with the front of the paper towards +z. */
  const world = (p: number, q: number, z: number): number[] => (wide ? [p, -q, z] : [q, -p, z]);
  const uv = (p: number, q: number): [number, number] => (wide ? [p / grid.P, q / grid.Q] : [q / grid.Q, p / grid.P]);

  let name = 0;
  /** One panel from its corners (p0q0, p0q1, p1q0, p1q1) in world space. */
  function panel(i: number, j: number, c: number[][], folds: number[]) {
    const s = grid.rows + 1;
    name = 1 + (i * grid.rows + j) * 4;
    names[quads] = name;
    const v = quads++ * 4;
    const f = [grid.flatQ[i * s + j], grid.flatQ[i * s + j + 1], grid.flatQ[(i + 1) * s + j], grid.flatQ[(i + 1) * s + j + 1]];
    const n = face(c);
    const along = unit([0, 1, 2].map((e) => c[1][e] - c[0][e] + c[3][e] - c[2][e]));
    const across = unit([0, 1, 2].map((e) => c[2][e] - c[0][e] + c[3][e] - c[1][e]));
    const lean = [(f[2] - f[0]) / grid.p, (f[3] - f[1]) / grid.p];
    for (let e = 0; e < 4; e++) {
      const right = e >> 1, p = right * grid.p;
      const [a, b] = uv((i + right) * grid.p, f[e]);
      put('place', v + e, c[e][0], c[e][1], c[e][2]);
      put('flat2', v + e, a, b);
      put('normal', v + e, n[0], n[1], n[2]);
      put('along', v + e, along[0], along[1], along[2]);
      put('across', v + e, across[0], across[1], across[2]);
      put('gaps', v + e, p, grid.p - p, (f[e] - (f[0] + lean[0] * p)) / Math.hypot(1, lean[0]), (f[1] + lean[1] * p - f[e]) / Math.hypot(1, lean[1]));
      put('folds', v + e, folds[0], folds[1], folds[2], folds[3]);
      put('kind', v + e, 0);
    }
  }
  /** The thickness of the sheet along one cut side. */
  function edge(a: number[], b: number[], n: number[]) {
    names[quads] = ++name;
    const v = quads++ * 4;
    const out = unit(cross(minus(b, a), n));
    const along = unit(minus(b, a));
    for (let e = 0; e < 4; e++) {
      const p = e & 1 ? b : a, deep = e >> 1;
      put('place', v + e, p[0] - n[0] * THICK * deep, p[1] - n[1] * THICK * deep, p[2] - n[2] * THICK * deep);
      put('flat2', v + e, (e & 1) * 0.1, 0);
      put('normal', v + e, out[0], out[1], out[2]);
      put('along', v + e, along[0], along[1], along[2]);
      put('across', v + e, n[0], n[1], n[2]);
      put('gaps', v + e, deep, 1, 1, 1);
      put('folds', v + e, 0, 0, 0, 0);
      put('kind', v + e, 1);
    }
  }
  /** Front normal of a panel. */
  const face = (c: number[][]) => { const n = unit(cross(minus(c[3], c[0]), minus(c[2], c[1]))); return wide ? n : [-n[0], -n[1], -n[2]]; };

  /** The folded sheet, turned over in the air by `turn` and lifted off the ground. */
  function sheet(turn: number, lift: number, press: number) {
    const { cols, rows } = grid, s = rows + 1;
    const pts: number[][] = [];
    let mid = 0;
    for (let v = 0; v < angle.length; v++) mid = Math.max(mid, pos[v * 3 + 2]);
    mid /= 2;
    // About its long axis, lowest point always `lift` above the ground.
    const c = Math.cos(turn), n = Math.sin(turn);
    let low = 1e9;
    for (let v = 0; v < angle.length; v++) {
      const p = pos[v * 3], z = pos[v * 3 + 2] - mid;
      const q = world(p * c + z * n, pos[v * 3 + 1], z * c - p * n);
      low = Math.min(low, q[2]);
      pts.push(q);
    }
    // The weight of the landing: lower and wider for a moment.
    for (const q of pts) { q[0] *= 1 + 0.045 * press; q[1] *= 1 + 0.045 * press; q[2] = (q[2] - low) * (1 - 0.17 * press) + lift; }
    const corners = (i: number, j: number) => [pts[i * s + j], pts[i * s + j + 1], pts[(i + 1) * s + j], pts[(i + 1) * s + j + 1]];
    const normals: number[][] = [];
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) normals.push(face(corners(i, j)));
    /** Angle between two neighbours, positive where the front has a valley. */
    const fold = (i: number, j: number, i2: number, j2: number, p: number[]) => {
      if (i2 < 0 || j2 < 0 || i2 >= cols || j2 >= rows) return 0;
      const a = normals[i * rows + j], b = normals[i2 * rows + j2], k = corners(i2, j2);
      const middle = [0, 1, 2].map((e) => (k[0][e] + k[1][e] + k[2][e] + k[3][e]) / 4 - p[e]);
      return Math.acos(clamp(dot(a, b), -1, 1)) * (dot(middle, a) > 0 ? 1 : -1);
    };
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const k = corners(i, j), m = normals[i * rows + j];
      panel(i, j, k, [fold(i, j, i - 1, j, k[0]), fold(i, j, i + 1, j, k[2]), fold(i, j, i, j - 1, k[0]), fold(i, j, i, j + 1, k[1])]);
      if (i === 0) edge(k[0], k[1], m);
      if (i === cols - 1) edge(k[2], k[3], m);
      if (j === 0) edge(k[0], k[2], m);
      if (j === rows - 1) edge(k[1], k[3], m);
    }
  }

  /** The exit: the first picture swings open over the second, leaf by leaf, each hinged on the one before. */
  function leaves(t: number): number {
    const { cols, rows, p, flatQ, P, Q } = grid, s = rows + 1;
    let up = 0;
    // Quad 0 is the second picture, lying flat.
    for (let e = 0; e < 4; e++) {
      const a = (e >> 1) * P, b = (e & 1) * Q, q = world(a - P / 2, b - Q / 2, 0), m = uv(a, b), x = world(1, 0, 0), y = world(0, 1, 0);
      put('place', e, q[0], q[1], 0); put('flat2', e, m[0], m[1]); put('normal', e, 0, 0, 1); put('along', e, y[0], y[1]); put('across', e, x[0], x[1]);
      put('gaps', e, 1, 1, 1, 1); put('folds', e, 0); put('kind', e, 0);
    }
    names[0] = 0;
    quads = 1;
    for (let j = 0; j < rows; j++) {
      let X = -P / 2, Z = 0, heading = 0, before = 1;
      for (let i = 0; i < cols; i++) {
        const open = at(host.score, 'flip', t, turnAt[i * rows + j]);
        const next = i + 1 < cols ? at(host.score, 'flip', t, turnAt[(i + 1) * rows + j]) : 1;
        if (open <= 0 && (before <= 0 || i === 0)) break;
        const rel = Math.PI * (1 - open);
        const old = heading;
        heading += rel;
        const x = Math.cos(heading), z = Math.sin(heading);
        // Folded back, it lies on the leaf before it, not in it.
        const off = (0.004 * rel) / Math.PI, ox = -Math.sin(old) * off, oz = Math.cos(old) * off;
        const point = (right: number, down: number) => world(X + ox + right * p * x, flatQ[(i + right) * s + j + down] - Q / 2, Z + oz + right * p * z);
        const k = [point(0, 0), point(0, 1), point(1, 0), point(1, 1)];
        panel(i, j, k, [rel, next > 0 || open > 0 ? Math.PI * (1 - next) : 0, 0, 0]);
        if (heading > 1e-4) {
          const m = face(k);
          edge(k[0], k[2], m); edge(k[1], k[3], m); edge(k[2], k[3], m);
          up = Math.max(up, Math.min(1, heading));
        }
        X += x * p;
        Z += z * p;
        before = open;
        if (heading > Math.PI * 1.02) break;
      }
    }
    return up;
  }

  /** Fill the buffers for time t and say how it is seen. */
  function compose(t: number, clock: number): Moment {
    const s = host.score;
    quads = 0;
    const state = sim!.at(clock);
    const hand = state.taken;
    if (!hand && t > s.hold) {
      const lean = at(s, 'lean', t);
      const up = leaves(t);
      return { resting: t >= s.end, live: Math.min(1, up * 1.4) * smooth(0, 0.16, at(s, 'flip', t)), doors: 0, view: camera(0, lean), leaves: true, second: false, up: false, high: 0 };
    }
    const cue = hand ? (state.running ? state.cue : s.tracks.fold.keys[0].t) : t;
    let most = 0, sum = 0;
    const lead = hand ? clock - Math.floor(clock / MIURA_DT + 1e-6) * MIURA_DT : 0;
    for (let v = 0; v < angle.length; v++) {
      let f: number;
      if (hand) {
        const i = Math.floor(v / (grid.rows + 1)), j = v % (grid.rows + 1);
        const far = Math.hypot((i / grid.cols - 0.5 - state.p) * grid.P, (j / grid.rows - 0.5 - state.q) * grid.Q);
        const ring = Math.min(MIURA_RINGS - 1.001, (far / Math.hypot(grid.P, grid.Q)) * (MIURA_RINGS - 1) * (0.3 + 0.7 * host.opts.travel));
        const a = Math.floor(ring), k = ring - a;
        f = (state.fold[a] + state.speed[a] * lead) * (1 - k) + (state.fold[a + 1] + state.speed[a + 1] * lead) * k;
      } else f = at(s, 'fold', cue, lag[v]);
      angle[v] = clamp(f, -0.5, 1.02) * MIURA_FULL;
      sum += angle[v];
      most = Math.max(most, Math.abs(angle[v]));
    }
    // One mechanism: neighbours may only differ as far as rigid panels allow, which is less the tighter it is folded.
    const mean = sum / angle.length, room = 0.15 / Math.max(0.05, Math.tan(Math.min(Math.abs(mean), 1.56)));
    for (let v = 0; v < angle.length; v++) angle[v] = mean + room * Math.tanh((angle[v] - mean) / room);
    const view = hand ? state.view : at(s, 'camera', cue);
    // The lamp stays on until the last wave has gone through the paper, or nobody would see it on a white sheet.
    const { pull, flat } = cueOf(), lamp = cue > pull ? 1 - smooth(pull + 0.62, Math.min(flat, pull + 1.35), cue) : 0;
    const second = hand ? state.turns % 2 === 1 : false;
    const turn = (at(s, 'turn', cue) * Math.PI) / 180;
    // The pictures change places while the back of the paper is up.
    const over = turn >= Math.PI && !(hand && cue >= cueOf().pull);
    miuraPose(grid, angle, pos);
    const press = at(s, 'jolt', cue);
    sheet(turn, at(s, 'lift', cue), press);
    return { resting: most < 1e-6 && Math.abs(view) < 1e-6, live: Math.max(smooth(0, 0.3, most), lamp), doors: smooth(0.3, 1, view) * 0.85, view: camera(view, 0, press, at(s, 'lift', cue)), leaves: false, second: second !== over, up: Math.cos(turn) > 0.7, high: smooth(0.2, 1, view) };
  }
  const cueOf = () => {
    const s = host.score, k = s.tracks.fold.keys, n = k.length;
    return { start: k[0].t, shut: k[2]?.t ?? k[0].t, pull: k[n - 2].t, flat: k[n - 1].t + 0.26 * host.opts.travel, hold: s.hold };
  };

  function wake() {
    const s = host.score, o = host.opts;
    const key = JSON.stringify([W, H, o.cols, o.rows, o.slant, o.ripple, o.tilt, s.hold, s.tracks]);
    if (sim && key === simKey) return;
    simKey = key;
    const middle = (steps - 1) / 2;
    const rules = miuraHand(grid, { ...cueOf(), fold: (t) => at(s, 'fold', t, middle * 0.4), view: (t) => at(s, 'camera', t) }, o.ripple, pick);
    sim = new Sim<MiuraState>({ dt: MIURA_DT, every: 60, ...rules }, host.input);
  }

  /** Lay the paper out at `t`, and put where each of its points will be `gap` later beside it. Returns both cameras. */
  function pair(t: number, clock: number, gap: number): [Moment, Moment] {
    const then = compose(Math.max(0, t + gap), Math.max(0, clock + gap));
    after.fill(NaN);
    for (let i = 0; i < quads; i++) after.set(data.place.subarray(i * 12, i * 12 + 12), names[i] * 12);
    const now = compose(Math.max(0, t), Math.max(0, clock));
    for (let i = 0; i < quads; i++) {
      const from = Number.isNaN(after[names[i] * 12]) ? data.place.subarray(i * 12, i * 12 + 12) : after.subarray(names[i] * 12, names[i] * 12 + 12);
      data.next.set(from, i * 12);
    }
    return [now, then];
  }
  const project = (v: View, d: Float32Array, i: number): [number, number] => {
    const x = d[i] - v.eye[0], y = d[i + 1] - v.eye[1], z = d[i + 2] - v.eye[2];
    const w = x * v.f[0] + y * v.f[1] + z * v.f[2];
    return [((x * v.r[0] + y * v.r[1] + z * v.r[2]) * v.lens[0] * g.canvas.width) / 2 / w, ((x * v.u[0] + y * v.u[1] + z * v.u[2]) * v.lens[1] * g.canvas.height) / 2 / w];
  };
  /** How far the fastest corner travels across the screen while the shutter is open. */
  function travelled(t: number, clock: number, open: number): number {
    const [a, b] = pair(t - open / 2, clock - open / 2, open);
    let far = 0;
    for (let i = 0; i < quads * 12; i += 3) {
      const p = project(a.view, data.place, i), q = project(b.view, data.next, i);
      far = Math.max(far, Math.hypot(p[0] - q[0], p[1] - q[1]));
    }
    return far;
  }
  /** Draw how everything moves during `gap`: paper first, then the table behind it. */
  function motion(t: number, clock: number, gap: number, scale: Record<string, number[]>) {
    const [a, b] = pair(t, clock, gap);
    for (const k of ['place', 'next'] as const) mesh!.update(k, data[k].subarray(0, quads * 12));
    const both = {
      ...scale, eye: a.view.eye, camR: a.view.r, camU: a.view.u, camF: a.view.f, lens: a.view.lens, aside: [0, 0], thick: THICK,
      eye2: b.view.eye, camR2: b.view.r, camU2: b.view.u, camF2: b.view.f,
    };
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    move.use(both);
    gl.bindVertexArray(mesh!.vao);
    const base = a.leaves ? 6 : 0;
    gl.drawElements(gl.TRIANGLES, quads * 6 - base, gl.UNSIGNED_INT, base * 4);
    if (base) {
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(2, 8);
      gl.drawElements(gl.TRIANGLES, base, gl.UNSIGNED_INT, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    gl.bindVertexArray(null);
    moveFloor.use(both);
    g.draw();
    gl.disable(gl.DEPTH_TEST);
  }

  const lampOf = (view: number) => {
    // About 36° above the table; higher while the pack is in the air, so that its shadow stays under it.
    const a = (host.opts.light * Math.PI) / 180, e = 0.63 + 0.33 * view;
    const to = [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e)];
    const r = unit(cross([0, 0, 1], to));
    return { to, r, u: cross(to, r), f: to.map((v) => -v) };
  };

  function render(m: Moment, target: Target, index: number, samples: number, still: boolean, quality: number, pictures: Record<'from' | 'to', Tex>) {
    const o = host.opts;
    const cw = g.canvas.width, ch = g.canvas.height;
    const M = mesh!;
    const many = samples > 5 && !m.leaves;
    for (const s of miuraSlots) {
      const n = quads * 4 * STRIDE[s];
      if (n && s !== 'next') M.update(s, data[s].subarray(0, n));
    }
    const count = quads * 6;
    /** The picture lying under the leaves casts nothing and never competes with them for depth. */
    const base = m.leaves ? 6 : 0;
    const paint = (first = base, n = count - base) => { gl.bindVertexArray(M.vao); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, first * 4); gl.bindVertexArray(null); };

    /* the lamp's view, framed on the paper */
    const lamp = lampOf(m.high);
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    const d = data.place;
    for (let i = 0; i < quads * 12; i += 3) [lamp.r, lamp.u, lamp.f].forEach((a, e) => {
      const v = d[i] * a[0] + d[i + 1] * a[1] + d[i + 2] * a[2];
      lo[e] = Math.min(lo[e], v); hi[e] = Math.max(hi[e], v);
    });
    const pad = 0.08;
    const shared = {
      toLamp: lamp.to, lampR: lamp.r, lampU: lamp.u, lampF: lamp.f, lampMap: lampTex, box: [lo[0] - pad, lo[1] - pad, hi[0] - lo[0] + pad * 2, hi[1] - lo[1] + pad * 2],
      deep: [lo[2] - 0.05, hi[2] - lo[2] + 0.1], turn: (index * 0.381966) % 1, live: m.live, doors: m.doors, eye: m.view.eye, camR: m.view.r, camU: m.view.u, camF: m.view.f, lens: m.view.lens, tooth,
      aside: many ? [(((index + 0.5) * 0.7548777) % 1 - 0.5) * 2 / cw, (((index + 0.5) * 0.5698403) % 1 - 0.5) * 2 / ch] : [0, 0],
    };
    sizeLamp(still && !many ? 1024 : quality > 0.6 ? 768 : 512);
    g.blend('off');
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lampFbo);
    gl.viewport(0, 0, lampTex.width, lampTex.height);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    lampPass.use(shared);
    paint();
    gl.disable(gl.DEPTH_TEST);

    /* contact on the floor */
    if (!m.leaves) {
      g.begin(foot);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      footPass.use({ spread: SPREAD });
      paint();
      gl.blendEquation(gl.FUNC_ADD);
      gl.disable(gl.BLEND);
      g.begin(footSpare); blur.use({ src: foot, dir: [1.1 / FOOT, 0] }); g.draw();
      g.begin(foot); blur.use({ src: footSpare, dir: [0, 1.1 / FOOT] }); g.draw();
    } else g.begin(foot);

    // Many moments, each a fraction of a pixel aside, smooth the edges by themselves; few need several samples per pixel.
    sizeStage(cw, ch, many ? 0 : finest);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.viewport(0, 0, cw, ch);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const best = still && !many ? 1 : 0;
    const tier: Program[] = [paper[best], floor[best]];
    const sheetUniforms = {
      ...shared, print: m.second ? pictures.to : pictures.from, lining: linear(o.lining).slice(0, 3), cell: [grid.p, grid.q], paper: [W * 1.7, H * 1.7], sheen: o.sheen, wear: 1, hands: wide ? 1 : -1,
    };
    gl.enable(gl.DEPTH_TEST);
    const table = () => { tier[1].use({ ...shared, foot, ground: linear(o.ground).slice(0, 3), spread: SPREAD, thick: THICK }); g.draw(); };
    tier[0].use(sheetUniforms);
    if (!m.up) paint();
    else {
      // Where two panels meet at a fold, the side that is turned away must not shine through as a hairline.
      const print = wide ? gl.BACK : gl.FRONT, lining = wide ? gl.FRONT : gl.BACK;
      gl.enable(gl.CULL_FACE);
      gl.cullFace(print);
      paint();
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 60);
      gl.cullFace(lining);
      paint();
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.disable(gl.CULL_FACE);
    }
    if (base) {
      // The picture underneath gives way to every leaf that lies on it.
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(2, 8);
      tier[0].use({ ...sheetUniforms, print: pictures.to });
      paint(0, base);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    table();
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.fbo);
    gl.blitFramebuffer(0, 0, cw, ch, 0, 0, cw, ch, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }

  return {
    layout(changed) {
      if (['*', 'size', 'cols', 'rows', 'slant'].some((k) => changed.has(k))) build();
      return steps;
    },
    onInput: (t) => sim?.forget(t),
    grab(x, y) {
      if (!shown || !shown.taken) {
        const c = cueOf();
        return shownAt <= c.shut || shownAt >= c.pull;
      }
      return Math.abs(pick(x, y, shown.view)[0]) < grid.P;
    },
    draw({ t, clock, still, quality }) {
      wake();
      const pictures = { from: print('from'), to: print('to') };
      const m = compose(t, clock);
      shown = sim!.at(clock);
      shownAt = t;
      if (m.resting) {
        g.begin(null);
        rest.use({ src: m.second ? pictures.to : pictures.from });
        g.draw();
        return;
      }
      const open = host.opts.shutter / 360 / 24;
      const far = open > 0 ? travelled(t, clock, open) : 0;
      const samples = far < 1 ? 1 : still ? Math.round(clamp(far / 3.5, 6, m.leaves ? 14 : 24) * (quality > 0.8 ? 1 : 0.5)) : far > 110 && quality > 0.6 && !m.leaves ? 2 : 1;
      let index = 0;
      film.expose(clock, open, samples, far, still, (now, target) => {
        render(compose(Math.max(0, t + now - clock), Math.max(0, now)), target, index++, samples, still, quality, pictures);
      }, (now, gap, scale) => motion(t + now - clock, now, gap, scale));
    },
    dispose() {
      gl.deleteTexture(lampTex.tex);
      gl.deleteFramebuffer(lampFbo);
      gl.deleteFramebuffer(stage);
      gl.deleteRenderbuffer(stageColor);
      gl.deleteRenderbuffer(stageDepth);
      for (const k in prints) gl.deleteTexture(prints[k].tex.tex);
      g.dispose();
    },
  };
}

export const miura = define({
  id: 'miura',
  params,
  score,
  mount,
  media: mediaKit,
  poster: 0.31,
  ratio: 0.625,
  interactive: 'press',
  settle: 4.6,
  say: () => '',
});
