import {
  GL, Shutter, Sim, at, color, colors, curves, define, fitText, font, graphemes, hash, linear, num, quadVert, rgba, sampleKeys, text,
  type CommonOptions, type Host, type Mesh, type Renderer, type Score, type Target, type Tex, type Touch, type Values,
} from '../../core';
import { mochiBody, mochiOrder, type MochiBody } from './body';
import { MOCHI_DT, MOCHI_DUST, mochiWorld, type MochiPlace, type MochiState, type MochiWorld } from './world';
import {
  MOCHI_MAX, mochiBlurFrag, mochiDepthFrag, mochiDepthVert, mochiDustFrag, mochiDustVert, mochiFrag, mochiFrontFrag, mochiFrontVert,
  mochiGroundFrag, mochiVert,
} from './paint';

/**
 * Mochi: letters made of dough. Each glyph becomes a soft body (springs, constant area, sticky skin)
 * that really falls, squashes, bumps into its neighbours and can be pinched, stretched and thrown.
 * The simulation is two-dimensional; the puff, the light and the shadows are three-dimensional.
 */
const params = {
  text: text('軟Q麻糬', '文字', { max: MOCHI_MAX, multiline: true, hint: '可換行；太長會自動分行疊起來' }),
  font: font('900 "Yuanti TC", "Hiragino Maru Gothic ProN", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  palette: colors(['#ee6f3c', '#f9cf63', '#f4a3b4', '#fbf3e2', '#9dbb68'], '麻糬顏色', { hint: '依序分給每個字' }),
  ground: color('#bcdcf0', '背景', { clear: true, hint: '選透明時只留字和影子' }),
  size: num(1, '大小', { min: 0.5, max: 1.25, unit: '×' }),
  inflate: num(1, '蓬度', { min: 0.35, max: 1.6, hint: '字鼓起來的厚度' }),
  softness: num(0.5, '柔軟', { min: 0, max: 1, hint: '落地壓扁和拉長的程度' }),
  bounce: num(0.5, '彈性', { min: 0, max: 1, hint: '低：悶，一下就停；高：晃比較久' }),
  gravity: num(20, '重力', { min: 6, max: 40, step: 1 }),
  stickiness: num(0.5, '黏性', { min: 0, max: 1, hint: '黏住地板和旁邊的字，要用力才拔得開' }),
  flour: num(0.6, '手粉', { min: 0, max: 1, hint: '字上、地上和落地揚起的粉' }),
  sheen: num(0.7, '光澤', { min: 0, max: 1.5, hint: '柔光箱映在表面的亮度' }),
  shadow: num(1, '陰影', { min: 0, max: 1 }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};
type Options = Values<typeof params> & CommonOptions;

function score(_: Options, n: number): Score {
  const each = n > 8 ? 0.7 / n : 0.115;
  const last = 0.12 + each * (n - 1) + (n > 1 ? 0.42 : 0); // the heavy one keeps everybody waiting
  const down = last + 0.42;
  const pinch = down + 2.1;
  const free = pinch + 1.02;
  const hold = free + 1.95;
  return {
    tracks: {
      drop: { label: '放手', unit: '字', each, keys: [{ t: 0, v: 1, e: 'hold' }, { t: 0.12, v: 0 }] },
      heavy: { label: '最重的字', keys: [{ t: 0, v: 1, e: 'hold' }, { t: last, v: 0 }], count: 1 },
      guide: { label: '引導歸位', keys: [{ t: 0, v: 0.35, e: curves.swing }, { t: down + 0.7, v: 1, e: 'linear' }, { t: hold, v: 1, e: [0.4, 0, 0.6, 1] }, { t: hold + 0.3, v: 0 }] },
      breath: { label: '呼吸', keys: [{ t: down + 0.4, v: 0, e: curves.swing }, { t: down + 1.5, v: 1 }] },
      pull: { label: '手指拉扯', keys: [{ t: pinch, v: 0, e: [0.45, 0, 0.35, 1] }, { t: pinch + 0.8, v: 1, e: 'linear' }, { t: free, v: 1.05 }], count: 1 },
      tilt: { label: '地板傾斜', unit: '°', keys: [{ t: hold, v: 0, e: [0.4, 0, 0.5, 1] }, { t: hold + 0.28, v: -4, e: [0.6, 0, 0.3, 1] }, { t: hold + 0.75, v: 28, e: 'linear' }, { t: hold + 2, v: 35, e: curves.swing }, { t: hold + 2.6, v: 0 }] },
      camera: { label: '鏡頭距離', keys: [{ t: 0, v: 1.05, e: curves.settle }, { t: down + 0.9, v: 1, e: 'linear' }, { t: hold, v: 0.97, e: curves.swing }, { t: hold + 2.6, v: 1.05 }] },
      light: { label: '柔光箱移動', keys: [{ t: 0, v: -0.5, e: 'linear' }, { t: hold, v: 0.5, e: curves.swing }, { t: hold + 2.6, v: -0.5 }] },
    },
    marks: [{ t: last + 0.36, label: '最後落地' }, { t: pinch, label: '捏住' }, { t: free, label: '放開' }, { t: hold + 0.6, label: '傾倒' }],
    hold,
    end: hold + 2.65,
  };
}

/** The invisible finger. Its timing comes from the `pull` track, so dragging those keys moves it. */
function demo(o: Options, s: Score): Touch[] {
  const keys = s.tracks.pull.keys;
  const t0 = keys[0].t;
  const t1 = keys[keys.length - 1].t;
  const x = graphemes(o.text.trim()).length === 1 ? 0.5 : 0.585; // the letter right of the middle
  const out: Touch[] = [];
  for (let t = t0; t < t1; t += 1 / 60) {
    const p = sampleKeys(keys, t);
    out.push({ t, x: x + 0.075 * p, y: 0.5 - 0.36 * p, down: true, over: true });
  }
  out.push({ t: t1, x: x + 0.075, y: 0.14, down: false, over: false });
  return out;
}

const surfaceSlots = ['rest', 'pixel', 'n0', 'n1', 'w0', 'w1', 'side'] as const;
const PITCH = 0.2;
const TAN = Math.tan((11 * Math.PI) / 180);

interface Camera { eye: number[]; r: number[]; u: number[]; f: number[] }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = new Shutter(g);
  const depthOnly = g.program(mochiDepthVert, mochiDepthFrag);
  const front = g.program(mochiFrontVert, mochiFrontFrag);
  const blur = g.program(quadVert, mochiBlurFrag);
  const floor = g.program(quadVert, mochiGroundFrag);
  const dough = g.program(mochiVert, mochiFrag);
  const powder = g.program(mochiDustVert, mochiDustFrag);
  const map0 = g.target(8, 8, { float: true });
  const map1 = g.target(8, 8, { float: true });
  const map1b = g.target(8, 8, { float: true });
  const map2 = g.target(8, 8, { float: true });
  const map2b = g.target(8, 8, { float: true });

  /* A depth map seen from the softbox. */
  const SHADOW = 1024;
  const shadowTex: Tex = { tex: gl.createTexture()!, width: SHADOW, height: SHADOW };
  const shadowBuffer = gl.createFramebuffer()!;
  gl.bindTexture(gl.TEXTURE_2D, shadowTex.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW, SHADOW, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowBuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex.tex, 0);

  /* Multisampled stage for clean silhouettes, resolved into the film's own target. */
  const stage = gl.createFramebuffer()!;
  const stageColor = gl.createRenderbuffer()!;
  const stageDepth = gl.createRenderbuffer()!;
  const format = g.half ? gl.RGBA16F : gl.RGBA8;
  const samplesOf = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
  const msaa = Math.min(4, samplesOf?.[0] ?? 0);
  let stageW = 0;
  let stageH = 0;
  const sizeStage = (w: number, h: number) => {
    if (w === stageW && h === stageH) return;
    stageW = w;
    stageH = h;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, msaa, format, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, msaa, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, stageDepth);
  };

  const dustMesh = g.mesh({
    corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1]) },
    grain: { size: 4, data: new Float32Array(MOCHI_DUST * 4), instanced: true },
    veil: { size: 1, data: new Float32Array(MOCHI_DUST), instanced: true },
  }, ['corner', 'grain', 'veil']);
  const grains = new Float32Array(MOCHI_DUST * 4);
  const veils = new Float32Array(MOCHI_DUST);

  const bodies = new Map<string, MochiBody | null>();
  let bodiesFor = '';
  let places: MochiPlace[] = [];
  let mesh: Mesh | null = null;
  let tiles: Tex | null = null;
  let em = 100;                       // CSS pixels per em
  let wide = 1, tall = 1;             // stage in em
  let lookY = 1;
  let deepest = 1;                    // widest reach of the text from the middle, for the pool of light
  let version = 0;

  let world: MochiWorld | null = null;
  let sim: Sim<MochiState> | null = null;
  let simKey = '';
  let leaving = true;                 // the exit is being played, not a visitor's take

  const nodeTex: Tex = { tex: gl.createTexture()!, width: 512, height: 1 };
  let nodeData = new Float32Array(0);
  let pairs = new Int32Array(0);      // neighbours used to measure how each node is deformed
  let inverse = new Float64Array(0);  // 2x2 per node

  /* ---- camera: also turns the pointer into a place in the world, so it must depend on time only ---- */
  const camera = (t: number): Camera => {
    const s = host.score;
    const far = (tall / 2 / TAN) * at(s, 'camera', t);
    const yaw = 0.035 * Math.sin(t * 0.45 - 0.9);
    const roll = (at(s, 'tilt', t) * Math.PI) / 180;
    const cp = Math.cos(PITCH), sp = Math.sin(PITCH), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const f = [-sy * cp, -sp, -cy * cp];
    const r0 = [cy, 0, -sy];
    const u0 = [-sy * sp, cp, -cy * sp];
    const c = Math.cos(roll), q = Math.sin(roll);
    return {
      eye: [-f[0] * far, lookY - f[1] * far, -f[2] * far],
      f, r: r0.map((v, i) => v * c + u0[i] * q), u: u0.map((v, i) => v * c - r0[i] * q),
    };
  };
  const pick = (x: number, y: number, t: number): [number, number] => {
    const cam = camera(t);
    const a = (x * 2 - 1) * TAN * (wide / tall);
    const b = (1 - y * 2) * TAN;
    const d = [0, 1, 2].map((i) => cam.f[i] + cam.r[i] * a + cam.u[i] * b);
    const k = (0.08 - cam.eye[2]) / d[2];
    return [cam.eye[0] + d[0] * k, cam.eye[1] + d[1] * k];
  };

  const held = (rank: number, t: number) => (rank === places.length - 1 && rank > 0 ? at(host.score, 'heavy', t) : at(host.score, 'drop', t, rank));

  /* ---- text to bodies ---- */
  function arrange() {
    const o = host.opts;
    const portrait = host.height > host.width;
    const boxW = host.width * 0.86;
    const boxH = host.height * (portrait ? 0.62 : 0.6);
    const block = fitText(o.text.trim(), { font: o.font, tracking: -0.01, leading: 0.98 }, { width: boxW, height: boxH, max: host.height * 0.52 });
    const glyphs = block.glyphs.slice(0, MOCHI_MAX);
    const px = glyphs.length > 14 ? 96 : glyphs.length > 7 ? 128 : 160;
    const cell = glyphs.length > 14 ? 0.21 : glyphs.length > 7 ? 0.17 : 0.145;
    const key = `${o.font}|${px}`;
    if (key !== bodiesFor) { bodies.clear(); bodiesFor = key; }
    const body = (ch: string) => {
      if (!bodies.has(ch)) bodies.set(ch, mochiBody(ch, o.font, px, cell, 2));
      return bodies.get(ch)!;
    };
    interface Item { body: MochiBody; row: number; x: number; k: number; low: number }
    const items: Item[] = [];
    const rows = block.lines.length;
    const count = glyphs.filter((q) => body(q.ch)).length;
    const rowTop: number[] = new Array(rows).fill(0);
    for (let line = 0; line < rows; line++) {
      let x = 0;
      const own = glyphs.filter((q) => q.line === line);
      for (const q of own) {
        const b = body(q.ch);
        const k = 1 + (hash(q.i, o.seed, 9) - 0.5) * 0.1;
        const next = own[own.indexOf(q) + 1];
        if (b) {
          items.push({ body: b, row: line, x: x + b.shift * k, k, low: b.rise });
          rowTop[line] = Math.max(rowTop[line], b.height * k);
        }
        x += (next ? (next.x - q.x) / block.size : q.w / block.size) * k;
      }
      const mine = items.filter((q) => q.row === line);
      if (mine.length) {
        const a = Math.min(...mine.map((q) => q.x - (q.body.width * q.k) / 2));
        const z = Math.max(...mine.map((q) => q.x + (q.body.width * q.k) / 2));
        for (const q of mine) q.x -= (a + z) / 2;
      }
    }
    let high = 0;
    const base = new Array<number>(rows).fill(0);
    for (let line = rows - 1; line >= 0; line--) { base[line] = high; high += rowTop[line] * 0.985; }
    const weight = items.map((q) => q.body.width * q.body.height * q.k * q.k * (1 + 0.25 * hash(q.x, o.seed, 6)));
    const rank = mochiOrder(weight, items.map((q) => q.row), o.seed);
    places = items.map((q, i) => {
      // Rows share a floor. Anything whose ink starts well above it (一, 、's opposite, quotes) hangs there.
      const lows = items.filter((e) => e.row === q.row).map((e) => e.low);
      const lift = q.low - Math.min(0, ...lows.filter((v) => v > -0.2));
      const floats = lift > 0.17;
      const last = rank[i] === count - 1 && count > 1;
      return { body: q.body, size: q.k, x: q.x, y: base[q.row] + (floats ? lift * q.k : 0), floats, row: rows - 1 - q.row, heavy: last ? 2.4 : 0.85 + 0.4 * hash(i, o.seed, 8), rank: rank[i] };
    });
    const reach = Math.max(0.5, ...places.map((p) => Math.abs(p.x) + (p.body.width * p.size) / 2));
    deepest = reach;
    em = Math.min(boxW / (reach * 2), boxH / Math.max(0.7, high), host.height * 0.52) * o.size;
    wide = host.width / em;
    tall = host.height / em;
    // Leave more air above than below: that is where things happen.
    lookY = high / 2 + tall * (portrait ? 0.03 : 0.045);
    return Math.max(1, places.length);
  }

  /* ---- bodies to buffers ---- */
  function upload() {
    mesh?.dispose();
    mesh = null;
    if (tiles) gl.deleteTexture(tiles.tex);
    tiles = null;
    if (!places.length) return;
    const unique = [...new Set(places.map((p) => p.body))];
    const width = Math.max(1024, ...unique.map((b) => b.tileWidth));
    const spot = new Map<MochiBody, [number, number]>();
    let x = 0, y = 0, row = 0;
    for (const b of unique) {
      if (x + b.tileWidth > width) { x = 0; y += row; row = 0; }
      spot.set(b, [x, y]);
      x += b.tileWidth;
      row = Math.max(row, b.tileHeight);
    }
    const data = new Float32Array(width * (y + row) * 4);
    for (const b of unique) {
      const [X, Y] = spot.get(b)!;
      for (let j = 0; j < b.tileHeight; j++) data.set(b.tile.subarray(j * b.tileWidth * 4, (j + 1) * b.tileWidth * 4), ((Y + j) * width + X) * 4);
    }
    tiles = g.texture({ data, width, height: y + row, channels: 4 });
    const total = places.reduce((a, p) => a + p.body.surface.length / 3, 0);
    const rest = new Float32Array(total * 4);
    const pixel = new Float32Array(total * 2);
    const slots = [0, 1, 2, 3].map(() => new Float32Array(total * 4));
    const index = new Uint32Array(places.reduce((a, p) => a + p.body.index.length, 0));
    let v = 0, q = 0, n = 0;
    places.forEach((p, b) => {
      const { body } = p;
      const [X, Y] = spot.get(body)!;
      const m = body.surface.length / 3;
      for (let i = 0; i < m; i++) {
        rest.set([body.surface[i * 3] * p.size, body.surface[i * 3 + 1] * p.size, body.surface[i * 3 + 2] * p.size * p.size, b], (v + i) * 4);
        pixel.set([body.pixel[i * 2] + X, body.pixel[i * 2 + 1] + Y], (v + i) * 2);
        for (let e = 0; e < 4; e++) {
          slots[0][(v + i) * 4 + e] = body.node8[i * 8 + e] + n;
          slots[1][(v + i) * 4 + e] = body.node8[i * 8 + 4 + e] + n;
          slots[2][(v + i) * 4 + e] = body.weight8[i * 8 + e];
          slots[3][(v + i) * 4 + e] = body.weight8[i * 8 + 4 + e];
        }
      }
      for (let i = 0; i < body.index.length; i++) index[q + i] = body.index[i] + v;
      v += m;
      q += body.index.length;
      n += body.mass.length;
    });
    mesh = g.mesh({
      rest: { size: 4, data: rest }, pixel: { size: 2, data: pixel },
      n0: { size: 4, data: slots[0] }, n1: { size: 4, data: slots[1] }, w0: { size: 4, data: slots[2] }, w1: { size: 4, data: slots[3] },
      side: { size: 1, data: new Float32Array([1, -1]), instanced: true },
    }, surfaceSlots, index);
  }

  /* ---- simulation: rebuilt only when something it depends on really changed ---- */
  function wakeWorld() {
    const o = host.opts;
    const s = host.score;
    const key = JSON.stringify([version, o.softness, o.bounce, o.gravity, o.stickiness, o.flour > 0 ? o.flour : 0, o.seed, s.hold, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    const cue = (t: number) => {
      const q = leaving ? t : Math.min(t, s.hold);
      return {
        held: (rank: number) => held(rank, q),
        guide: at(s, 'guide', q), breath: at(s, 'breath', q), tilt: (at(s, 'tilt', q) * Math.PI) / 180,
      };
    };
    world = mochiWorld(places, o, { half: wide / 2 - 0.02, top: lookY + tall * 0.56 }, cue, (x, y, t) => pick(x, y, leaving ? t : Math.min(t, s.hold)));
    sim = new Sim<MochiState>({ dt: MOCHI_DT, every: 60, init: world.init, clone: world.clone, advance: world.advance }, host.input);
    const near: number[] = [];
    const W = world;
    inverse = new Float64Array(W.nodes * 4);
    places.forEach((p, b) => {
      const { springs } = p.body;
      for (let i = 0; i < springs.length; i += 2) { const a = springs[i] + W.from[b], c = springs[i + 1] + W.from[b]; near.push(a, c, c, a); }
    });
    pairs = Int32Array.from(near);
    for (let i = 0; i < pairs.length; i += 2) {
      const a = pairs[i], c = pairs[i + 1];
      const X = W.restX[c] - W.restX[a], Y = W.restY[c] - W.restY[a];
      inverse[a * 4] += X * X; inverse[a * 4 + 1] += X * Y; inverse[a * 4 + 2] += Y * Y;
    }
    for (let n = 0; n < W.nodes; n++) {
      const a = inverse[n * 4], b = inverse[n * 4 + 1], c = inverse[n * 4 + 2], d = 1 / (a * c - b * b);
      inverse[n * 4] = c * d; inverse[n * 4 + 1] = -b * d; inverse[n * 4 + 2] = -b * d; inverse[n * 4 + 3] = a * d;
    }
    nodeTex.height = Math.max(1, Math.ceil((W.nodes * 2) / 512));
    nodeData = new Float32Array(512 * nodeTex.height * 4);
    gl.bindTexture(gl.TEXTURE_2D, nodeTex.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 512, nodeTex.height, 0, gl.RGBA, gl.FLOAT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  }

  /** Positions, speeds and local deformation of every node, ready for the vertex shader. Returns the top speed. */
  function pose(s: MochiState, W: MochiWorld, t: number): number {
    const d = nodeData;
    d.fill(0);
    for (let i = 0; i < pairs.length; i += 2) {
      const a = pairs[i], c = pairs[i + 1], o = a * 8 + 4, k = a * 4;
      const X = W.restX[c] - W.restX[a], Y = W.restY[c] - W.restY[a];
      const x = s.x[c] - s.x[a], y = s.y[c] - s.y[a];
      const U = X * inverse[k] + Y * inverse[k + 2], V = X * inverse[k + 1] + Y * inverse[k + 3];
      d[o] += x * U; d[o + 1] += x * V; d[o + 2] += y * U; d[o + 3] += y * V;
    }
    let fast = 0;
    for (let n = 0; n < W.nodes; n++) {
      const o = n * 8;
      d[o] = s.x[n] - d[o + 4] * W.restX[n] - d[o + 5] * W.restY[n];
      d[o + 1] = s.y[n] - d[o + 6] * W.restX[n] - d[o + 7] * W.restY[n];
      d[o + 2] = s.vx[n];
      d[o + 3] = s.vy[n];
      if (s.y[n] < tall * 1.1) fast = Math.max(fast, s.vx[n] * s.vx[n] + s.vy[n] * s.vy[n]);
    }
    // Letters still waiting above the frame are not there yet: no shadow may give them away.
    places.forEach((p, b) => { if (s.landed[b] < 0 && held(p.rank, t) > 0.5) d.fill(0, W.from[b] * 8, W.from[b + 1] * 8); });
    gl.bindTexture(gl.TEXTURE_2D, nodeTex.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, nodeTex.height, gl.RGBA, gl.FLOAT, d);
    return Math.sqrt(fast);
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (['*', 'size', 'font', 'text', 'seed'].some((k) => changed.has(k))) {
        if (changed.has('font')) bodies.clear(); // the web font has arrived: what we have was cut from a fallback
        arrange();
        upload();
        version++;
      }
      return Math.max(1, places.length);
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      wakeWorld();
      // Past the hold, either the exit plays or a visitor's take goes on; they are different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold); }
      const state = sim!.at(clock);
      const lead = clock - Math.floor(clock / MOCHI_DT + 1e-6) * MOCHI_DT;
      const speed = pose(state, world!, t);

      const cam = camera(t);
      const roll = (at(s, 'tilt', t) * Math.PI) / 180;
      const sway = at(s, 'light', t) * 0.35;
      let L = [-0.52 + sway * 0.6, 0.98, 0.62];
      L = [L[0] * Math.cos(roll) - L[1] * Math.sin(roll), L[0] * Math.sin(roll) + L[1] * Math.cos(roll), L[2]]; // the lamp does not tip with the floor
      const size = Math.hypot(...L);
      L = L.map((v) => v / size);

      /* light space: an upright box around everything that can cast a shadow on what is visible */
      const reach = Math.max(wide / 2, 1) + 0.6;
      const top = tall * 0.75 + 0.6;
      const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const len = Math.hypot(L[2], L[0]);
      const lr = [L[2] / len, 0, -L[0] / len];
      const lu = cross(L, lr);
      const mid = [0, top / 2, 0];
      const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const half = (a: number[]) => Math.abs(a[0]) * reach + (Math.abs(a[1]) * top) / 2 + Math.abs(a[2]) * 0.5;
      const row = (a: number[], sign: number) => { const k = sign / half(a); return [a[0] * k, a[1] * k, a[2] * k, -dot(a, mid) * k]; };
      const far = Math.max(half(L), top) * 1.6 / half(L);
      const lz = row(L, -1 / far);
      const lightSpace = { lx: row(lr, 1), ly: row(lu, 1), lz };

      const puff = 1.18 * o.inflate;
      const clear = rgba(o.ground)[3] < 0.5;
      const sea = clear ? [0.62, 0.7, 0.78] : linear(o.ground).slice(0, 3);
      const tint = new Float32Array(MOCHI_MAX * 3);
      const list = o.palette.length ? o.palette : ['#ffffff'];
      places.forEach((_, i) => tint.set(linear(list[i % list.length]).slice(0, 3), i * 3));

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowBuffer);
      gl.viewport(0, 0, SHADOW, SHADOW);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      g.blend('off');
      if (mesh) { depthOnly.use({ nodes: nodeTex, lag: lead, puff, ...lightSpace }); g.draw(mesh); }
      gl.disable(gl.DEPTH_TEST);

      /* near-by maps: 48 px per em, then two blurs */
      const frame = [-wide / 2 - 0.5, -0.4, wide + 1, tall + 0.8];
      const fine = Math.min(48, 900 / Math.max(frame[2], frame[3]));
      const fw = Math.round(frame[2] * fine), fh = Math.round(frame[3] * fine);
      g.resize(map0, fw, fh);
      for (const m of [map1, map1b]) g.resize(m, fw >> 1, fh >> 1);
      for (const m of [map2, map2b]) g.resize(m, fw >> 2, fh >> 2);
      g.begin(map0);
      if (mesh) { front.use({ nodes: nodeTex, lag: lead, puff, frame, tint }); g.draw(mesh, undefined, 1); }
      const soften = (src: Target, half1: Target, out: Target, sigma: number) => {
        const k = sigma / 3;
        g.begin(half1); blur.use({ src, dir: [k / frame[2], 0] }); g.draw();
        g.begin(out); blur.use({ src: half1, dir: [0, k / frame[3]] }); g.draw();
      };
      soften(map0, map1b, map1, 0.055);
      soften(map1, map2b, map2, 0.17);

      /* flour */
      let live = 0;
      for (let i = 0; i < state.dust.length; i += 8) {
        const age = state.dust[i + 6];
        if (age > 1.3) continue;
        const grow = 0.02 + 0.085 * Math.sqrt(age);
        grains.set([state.dust[i], state.dust[i + 1], state.dust[i + 2], grow * state.dust[i + 7]], live * 4);
        veils[live++] = 0.42 * (1 - age / 1.3) ** 2 * Math.min(1, age * 40);
      }
      if (live) { dustMesh.update('grain', grains); dustMesh.update('veil', veils); }

      const W = g.canvas.width, H = g.canvas.height;
      const blurPx = speed * (o.shutter / 360 / 24) * (H / tall);
      const samples = still ? (quality > 0.8 ? 10 : 3) : blurPx < 1.5 || quality < 0.5 ? 1 : quality > 0.8 ? 4 : 2;
      const lens = [tall / wide / TAN, 1 / TAN, 0];
      let pass = 0;
      film.expose(t, Math.max(o.shutter, 1e-4), samples, (tm, target) => {
        pass++;
        const jitter = samples > 1 ? [(((pass * 0.7548777) % 1) - 0.5) * 2 / W, (((pass * 0.5698403) % 1) - 0.5) * 2 / H] : [0, 0];
        const shared = {
          shadowMap: shadowTex, near1: map1, near2: map2, ...lightSpace, frame, toLight: L, eye: cam.eye, eye0: cam.eye,
          camR: cam.r, camU: cam.u, camF: cam.f, lens, jitter, ground: sea, shade: o.shadow, turnBy: samples > 1 ? (pass * 0.618) % 1 : 0,
          flour: o.flour, taps: still || quality > 0.8 ? 14 : 8, span: deepest,
        };
        if (msaa) { sizeStage(W, H); gl.bindFramebuffer(gl.FRAMEBUFFER, stage); gl.viewport(0, 0, W, H); }
        gl.clearDepth(1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.disable(gl.DEPTH_TEST);
        floor.use({ ...shared, solid: clear ? 0 : 1 });
        g.draw();
        if (mesh && tiles) {
          gl.enable(gl.DEPTH_TEST);
          dough.use({ ...shared, nodes: nodeTex, lag: lead + tm - t, puff, tint, tiles, tilesSize: [tiles.width, tiles.height], sheen: o.sheen });
          g.draw(mesh);
        }
        if (live) {
          gl.enable(gl.DEPTH_TEST);
          gl.depthMask(false);
          g.blend('over');
          powder.use(shared);
          g.draw(dustMesh, undefined, live);
          g.blend('off');
          gl.depthMask(true);
        }
        gl.disable(gl.DEPTH_TEST);
        if (msaa) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.fbo);
          gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        }
      });
    },
    dispose: () => g.dispose(),
  };
}

export const mochi = define({
  id: 'mochi',
  params,
  score,
  mount,
  demo,
  poster: 0.42,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3,
  say: (o) => o.text,
});
