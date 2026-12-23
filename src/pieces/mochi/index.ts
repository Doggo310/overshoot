import {
  GL, Shutter, Sim, at, color, colors, curves, define, fitText, font, hash, linear, num, quadVert, rgba, smooth, text,
  type CommonOptions, type Host, type Mesh, type Renderer, type Score, type Target, type Tex, type Touch, type Values,
} from '../../core';
import { mochiBody, mochiNest, mochiOrder, mochiStand, type MochiBody } from './body';
import { MOCHI_CATCH, MOCHI_DT, MOCHI_DUST, mochiWorld, type MochiPinch, type MochiPlace, type MochiState, type MochiWorld } from './world';
import {
  MOCHI_MAX, mochiBlurFrag, mochiCopyFrag, mochiDriftFrag, mochiDriftVert, mochiDustFrag, mochiDustVert, mochiFrag, mochiFrontFrag, mochiFrontVert, mochiGroundFrag,
  mochiNoiseFrag, mochiSmearFrag, mochiVert,
} from './paint';

/**
 * Mochi: letters made of dough. Each glyph becomes a soft body (elastic cells, sticky skin)
 * that really falls, squashes, bumps into its neighbours and can be pinched, stretched and thrown.
 * The simulation is two-dimensional; the puff, the light and the shadows are three-dimensional.
 */
const params = {
  text: text('軟Q麻糬', '文字', { max: MOCHI_MAX, multiline: true, hint: '可換行；太長會自動分行疊起來' }),
  font: font('900 "Yuanti TC", "Hiragino Maru Gothic ProN", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  palette: colors(['#ee6f3c', '#f9cf63', '#f4a3b4', '#fbf3e2', '#9dbb68'], '麻糬顏色', { hint: '依序分給每個字' }),
  ground: color('#9ccbe6', '背景', { clear: true, hint: '選透明時只留字和影子' }),
  size: num(1, '大小', { min: 0.5, max: 1.25, unit: '×' }),
  inflate: num(1, '蓬度', { min: 0.35, max: 1.6, hint: '字鼓起來的厚度' }),
  softness: num(0.5, '柔軟', { min: 0, max: 1, hint: '落地壓扁和拉長的程度' }),
  bounce: num(0.5, '彈性', { min: 0, max: 1, hint: '低：悶，一下就停；高：晃比較久' }),
  gravity: num(20, '重力', { min: 6, max: 40, step: 1 }),
  stickiness: num(0.5, '黏性', { min: 0, max: 1, hint: '黏住地板和旁邊的字，要用力才拔得開' }),
  flour: num(0.6, '手粉', { min: 0, max: 1, hint: '字上、地上和落地揚起的粉' }),
  sheen: num(0.6, '光澤', { min: 0, max: 1.5, hint: '柔光箱映在表面的亮度' }),
  shadow: num(1, '陰影', { min: 0, max: 1 }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};
type Options = Values<typeof params> & CommonOptions;

function score(_: Options, n: number): Score {
  const each = n > 8 ? 0.7 / n : 0.11;
  const last = 0.1 + each * (n - 1) + (n > 1 ? 0.56 : 0); // the heavy one keeps everybody waiting
  const down = last + 0.32;
  const pinch = down + 1.55;
  const free = pinch + 1.2;
  const hold = free + 1.95;
  return {
    tracks: {
      drop: { label: '放手', unit: '字', each, keys: [{ t: 0, v: 1, e: 'hold' }, { t: 0.1, v: 0 }] },
      heavy: { label: '最重的字', keys: [{ t: 0, v: 1, e: 'hold' }, { t: last, v: 0 }], count: 1 },
      guide: { label: '引導歸位', keys: [{ t: 0, v: 0.4, e: curves.swing }, { t: down + 0.6, v: 1, e: 'linear' }, { t: hold, v: 1, e: [0.4, 0, 0.6, 1] }, { t: hold + 0.2, v: 0 }] },
      breath: { label: '呼吸', keys: [{ t: down + 0.4, v: 0, e: curves.swing }, { t: down + 1.4, v: 1 }] },
      pull: { label: '手指拉扯', keys: [{ t: pinch, v: 0, e: 'hold' }, { t: pinch + 0.16, v: 0, e: [0.5, 0, 0.3, 1] }, { t: pinch + 0.92, v: 1, e: 'linear' }, { t: free, v: 1.06 }], count: 1 },
      tilt: { label: '地板傾斜', unit: '°', keys: [{ t: hold, v: 0, e: [0.4, 0, 0.5, 1] }, { t: hold + 0.24, v: -4, e: [0.6, 0, 0.35, 1] }, { t: hold + 0.66, v: 27, e: 'linear' }, { t: hold + 1.15, v: 31, e: [0.6, 0, 0.2, 1] }, { t: hold + 1.65, v: 0 }] },
      camera: { label: '鏡頭距離', keys: [{ t: 0, v: 1.05, e: curves.settle }, { t: down + 0.9, v: 1, e: 'linear' }, { t: hold, v: 0.97, e: curves.swing }, { t: hold + 1.65, v: 1.05 }] },
      light: { label: '柔光箱移動', keys: [{ t: 0, v: -0.5, e: 'linear' }, { t: hold, v: 0.5, e: curves.swing }, { t: hold + 1.65, v: -0.5 }] },
    },
    marks: [{ t: last + 0.32, label: '最後落地' }, { t: pinch, label: '捏住' }, { t: free, label: '放開' }, { t: hold + 0.5, label: '傾倒' }],
    hold,
    end: hold + 1.7,
  };
}

/**
 * When the demo finger is down. Where it is comes from the `pull` track and the letter it holds, not from a
 * place on the stage, or a different frame would make a different pull. `over: false` marks it as nobody's.
 */
function demo(_: Options, s: Score): Touch[] {
  const { keys } = s.tracks.pull;
  return [{ t: keys[0].t, x: 0.5, y: 0.5, down: true, over: false }, { t: keys[keys.length - 1].t, x: 0.5, y: 0.5, down: false, over: false }];
}

const surfaceSlots = ['rest', 'pixel', 'n0', 'n1', 'w0', 'w1', 'side'] as const;
const PITCH = 0.24;
const TAN = Math.tan((11 * Math.PI) / 180);
const GAP = 0.06; // em between two letters at their closest
const NOISE = 1024;
const RIM = 0.0034; // swell below this is close enough to the outline for its back to show

interface Camera { eye: number[]; r: number[]; u: number[]; f: number[] }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = new Shutter(g);
  const front = g.program(mochiFrontVert, mochiFrontFrag);
  const blur = g.program(quadVert, mochiBlurFrag);
  const floor = g.program(quadVert, mochiGroundFrag);
  const dough = g.program(mochiVert, mochiFrag);
  const powder = g.program(mochiDustVert, mochiDustFrag);
  const copy = g.program(quadVert, mochiCopyFrag);
  const drifting = g.program(mochiDriftVert, mochiDriftFrag);
  const smear = g.program(quadVert, mochiSmearFrag);
  const drift = [0, 1].map(() => g.target(8, 8, { float: true }));
  /* Straight-on maps of the letters, ever softer: neighbours, contact and the shadow on the floor all come from them. */
  const near = [0, 1, 2, 3].map(() => g.target(8, 8, { float: true }));
  const spare = [0, 1, 2, 3].map(() => g.target(8, 8, { float: true }));
  /* The dough alone, without the floor, and the sum of its moments while the shutter is open. */
  const layer = g.target(8, 8, { float: true });
  const sum = g.target(8, 8, { float: true });

  /* Powder, dents and tooth are baked once into a tile that repeats every two em. */
  const noise = g.target(NOISE, NOISE);
  g.begin(noise);
  g.program(quadVert, mochiNoiseFrag).use();
  g.draw();
  gl.bindTexture(gl.TEXTURE_2D, noise.tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);

  /* Multisampled stage for clean silhouettes. */
  const stage = gl.createFramebuffer()!;
  const stageColor = gl.createRenderbuffer()!;
  const stageDepth = gl.createRenderbuffer()!;
  const format = g.half ? gl.RGBA16F : gl.RGBA8;
  const samplesOf = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
  const finest = Math.min(4, samplesOf?.[0] ?? 0);
  let stageW = 0;
  let stageH = 0;
  let stageN = 0;
  const sizeStage = (w: number, h: number, n: number) => {
    if (w === stageW && h === stageH && n === stageN) return;
    stageN = n;
    stageW = w;
    stageH = h;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, format, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, stageDepth);
  };

  const GRAINS = MOCHI_DUST + 1; // and one for the demo finger
  const grains = new Float32Array(GRAINS * 4);
  const veils = new Float32Array(GRAINS);
  const dustMesh = g.mesh({
    corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1]) },
    grain: { size: 4, data: grains, instanced: true },
    veil: { size: 1, data: veils, instanced: true },
  }, ['corner', 'grain', 'veil']);

  const bodies = new Map<string, MochiBody | null>();
  let bodiesFor = '';
  let places: MochiPlace[] = [];
  let pinch: MochiPinch | null = null;
  let mesh: Mesh | null = null;
  let tiles: Tex | null = null;
  let rim = 0;                        // indices of the triangles that also have a visible back
  let wide = 1, tall = 1;             // stage in em
  let lookY = 1;
  let deepest = 1;                    // widest reach of the text from the middle, for the pool of light
  let placed = '';                    // what the simulation depends on

  let world: MochiWorld | null = null;
  let sim: Sim<MochiState> | null = null;
  let simKey = '';
  let leaving = true;                 // the exit is being played, not a visitor's take
  let shown: MochiState | null = null; // what is on screen, for grab()
  let shownAt = 0;

  const nodeTex: Tex = { tex: gl.createTexture()!, width: 512, height: 1 };
  let nodeData = new Float32Array(0);
  let share = new Float32Array(0);    // one over the number of cells around each node

  /* ---- camera: also turns the pointer into a place in the world, so it must depend on time only ---- */
  const camera = (t: number): Camera => {
    const s = host.score;
    const far = (tall / 2 / TAN) * at(s, 'camera', t);
    const yaw = 0.06 * at(s, 'light', t);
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
    const boxW = host.width * 0.92;
    const boxH = host.height * (portrait ? 0.62 : 0.64);
    const most = Math.min(host.width, host.height) * 0.66;
    // Only the line breaks are taken from the type: letters stand as close as their shapes allow.
    // A short word in capitals is stacked in two on a tall stage, instead of running across it as a thin strip.
    const said = o.text.trim();
    const words = portrait && /^[A-Z0-9]{4,6}$/.test(said) ? `${said.slice(0, said.length >> 1)}\n${said.slice(said.length >> 1)}` : said;
    const block = fitText(words, { font: o.font, tracking: 0, leading: 1 }, { width: boxW, height: boxH, max: most });
    const glyphs = block.glyphs.slice(0, MOCHI_MAX);
    const px = glyphs.length > 14 ? 96 : glyphs.length > 7 ? 128 : 160;
    const cell = glyphs.length > 14 ? 0.21 : glyphs.length > 7 ? 0.17 : 0.145;
    const key = `${o.font}|${px}`;
    if (key !== bodiesFor) { bodies.clear(); bodiesFor = key; }
    const body = (ch: string) => {
      if (!bodies.has(ch)) bodies.set(ch, mochiBody(ch, o.font, px, cell, px * 0.025));
      return bodies.get(ch)!;
    };
    interface Item { body: MochiBody; row: number; x: number; y: number; k: number }
    const items: Item[] = [];
    const rows = block.lines.length;
    for (let line = 0; line < rows; line++) {
      const mine: Item[] = [];
      let x = 0;
      let before: (typeof glyphs)[number] | null = null;
      for (const q of glyphs) {
        if (q.line !== line) continue;
        const b = body(q.ch);
        if (!b) continue;
        const k = 1 + (hash(q.i, o.seed, 9) - 0.5) * 0.08;
        const prev = mine[mine.length - 1];
        if (prev) {
          // A space in the text shows as advance width nobody drew.
          const blank = before ? Math.max(0, (q.x - before.x - before.w) / block.size) : 0;
          x = prev.x + mochiNest(prev.body, prev.k, b, k) + GAP + (blank > 0.1 ? blank * 0.9 : 0);
        }
        mine.push({ body: b, row: line, x, y: 0, k });
        before = q;
      }
      if (!mine.length) continue;
      const a = Math.min(...mine.map((q) => q.x - (q.body.width * q.k) / 2));
      const z = Math.max(...mine.map((q) => q.x + (q.body.width * q.k) / 2));
      for (const q of mine) q.x -= (a + z) / 2;
      items.push(...mine);
    }
    // From the bottom row up, everybody stands on whatever is underneath.
    for (let line = rows - 1; line >= 0; line--) {
      const below = items.filter((q) => q.row > line);
      for (const q of items) if (q.row === line) q.y = Math.max(0, ...below.map((b) => b.y + mochiStand(b.body, b.k, q.body, q.k, q.x - b.x) + 0.012));
    }
    const high = Math.max(0.3, ...items.map((q) => q.y + q.body.height * q.k));
    const weight = items.map((q) => q.body.width * q.body.height * q.k * q.k * (1 + 0.25 * hash(q.x, o.seed, 6)));
    const rank = mochiOrder(weight, items.map((q) => q.row), o.seed);
    places = items.map((q, i) => ({
      body: q.body, size: q.k, x: q.x, y: q.y, rank: rank[i],
      heavy: rank[i] === items.length - 1 && items.length > 1 ? 2.4 : 0.85 + 0.4 * hash(i, o.seed, 8),
    }));
    /* the demo takes the top of the letter right of the middle, in the top row, and pulls it up and aside */
    const row = Math.min(rows, ...items.map((q) => q.row));
    const top = places.filter((_, i) => items[i].row === row);
    const who = top.length ? places.indexOf(top[Math.min(top.length - 1, top.length >> 1)]) : -1;
    if (who >= 0) {
      const p = places[who];
      const tallest = p.body.height * p.size;
      pinch = { who, x: p.x + 0.04, y: p.y + tallest * 0.86, dx: 0.08, dy: tallest * (items.length > 2 ? 0.56 : 0.36) };
    } else pinch = null;

    const reach = Math.max(0.3, ...places.map((p) => Math.abs(p.x) + (p.body.width * p.size) / 2));
    deepest = reach;
    const em = Math.min(boxW / (reach * 2), boxH / Math.max(0.7, high), most) * o.size;
    wide = host.width / em;
    tall = host.height / em;
    // Leave more air above than below: that is where things happen.
    lookY = high / 2 + tall * (portrait ? 0.02 : 0.05);
    placed = JSON.stringify(places.map((p, i) => [items[i].body.width, p.body.mass.length, p.size, p.x, p.y, p.rank]));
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
    let v = 0, n = 0, inner = index.length;
    rim = 0;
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
      // Of the back only a rim ever shows, over the shoulder of the front: those triangles come first.
      for (let i = 0; i < body.index.length; i += 3) {
        const [a, c, e] = [body.index[i], body.index[i + 1], body.index[i + 2]];
        const thin = Math.min(body.surface[a * 3 + 2], body.surface[c * 3 + 2], body.surface[e * 3 + 2]) < RIM;
        const at = thin ? (rim += 3) - 3 : (inner -= 3);
        index[at] = a + v; index[at + 1] = c + v; index[at + 2] = e + v;
      }
      v += m;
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
    const key = JSON.stringify([placed, wide, tall, lookY, o.softness, o.bounce, o.gravity, o.stickiness, o.flour, o.seed, s.hold, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    const cue = (t: number) => {
      const q = leaving ? t : Math.min(t, s.hold);
      return {
        held: (rank: number) => held(rank, q),
        guide: at(s, 'guide', q), breath: at(s, 'breath', q), tilt: (at(s, 'tilt', q) * Math.PI) / 180, pull: at(s, 'pull', q),
      };
    };
    const room = { half: wide / 2 - 0.02, top: lookY + tall * 0.54, edge: wide * 0.45 + tall * 0.25 + 0.2 };
    world = mochiWorld(places, o, room, pinch, cue, (x, y, t) => pick(x, y, leaving ? t : Math.min(t, s.hold)));
    sim = new Sim<MochiState>({ dt: MOCHI_DT, every: 60, init: world.init, clone: world.clone, advance: world.advance }, host.input);
    shown = null;
    const W = world;
    share = new Float32Array(W.nodes);
    places.forEach((p, b) => { for (const n of p.body.cells) share[W.from[b] + n]++; });
    for (let n = 0; n < W.nodes; n++) share[n] = 1 / Math.max(1, share[n]);
    nodeTex.height = Math.max(1, Math.ceil((W.nodes * 2) / 512));
    nodeData = new Float32Array(512 * nodeTex.height * 4);
    gl.bindTexture(gl.TEXTURE_2D, nodeTex.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 512, nodeTex.height, 0, gl.RGBA, gl.FLOAT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  }

  /** Positions, speeds and local deformation of every node, ready for the vertex shader. Fills `extent`; returns the top speed. */
  const extent = [0, 0, 0, 0];
  function pose(s: MochiState, W: MochiWorld): number {
    const d = nodeData;
    d.fill(0);
    extent[0] = extent[1] = 1e9;
    extent[2] = extent[3] = -1e9;
    let fast = 0;
    places.forEach((p, b) => {
      // Letters still waiting above the frame are not there yet: no shadow may give them away.
      if (s.gone[b] || (s.landed[b] < 0 && s.air[b] === 0)) return;
      const o = W.from[b];
      const { cells, cellWidth, cellHeight } = p.body;
      const ex = 0.5 / (cellWidth * p.size), ey = 0.5 / (cellHeight * p.size);
      for (let k = 0; k < cells.length; k += 4) {
        const a = cells[k] + o, c = cells[k + 1] + o, e = cells[k + 2] + o, h = cells[k + 3] + o;
        const f0 = (s.x[c] + s.x[e] - s.x[a] - s.x[h]) * ex, f1 = (s.x[e] + s.x[h] - s.x[a] - s.x[c]) * ey;
        const f2 = (s.y[c] + s.y[e] - s.y[a] - s.y[h]) * ex, f3 = (s.y[e] + s.y[h] - s.y[a] - s.y[c]) * ey;
        for (let q = 0; q < 4; q++) {
          const n = cells[k + q] + o, w = share[n], i = n * 8 + 4;
          d[i] += f0 * w; d[i + 1] += f1 * w; d[i + 2] += f2 * w; d[i + 3] += f3 * w;
        }
      }
      for (let n = o; n < W.from[b + 1]; n++) {
        const i = n * 8;
        d[i] = s.x[n] - d[i + 4] * W.restX[n] - d[i + 5] * W.restY[n];
        d[i + 1] = s.y[n] - d[i + 6] * W.restX[n] - d[i + 7] * W.restY[n];
        d[i + 2] = s.vx[n];
        d[i + 3] = s.vy[n];
        extent[0] = Math.min(extent[0], s.x[n]); extent[1] = Math.min(extent[1], s.y[n]);
        extent[2] = Math.max(extent[2], s.x[n]); extent[3] = Math.max(extent[3], s.y[n]);
        if (s.y[n] < lookY + tall * 0.6 && Math.abs(s.x[n]) < wide) fast = Math.max(fast, s.vx[n] * s.vx[n] + s.vy[n] * s.vy[n]);
      }
    });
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
      }
      return Math.max(1, places.length);
    },
    onInput: (t) => sim?.forget(t),
    grab(x, y) {
      if (!world || !shown) return false;
      const [X, Y] = pick(x, y, shownAt);
      if (world.reach(shown, X, Y) < MOCHI_CATCH) return true;
      return Math.abs(Y + 0.12) < 0.3 && Math.abs(X) < deepest + 0.2; // the strip of floor they stand on is a drum
    },
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      wakeWorld();
      // Past the hold, either the exit plays or a visitor's take goes on; they are different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold); }
      const state = sim!.at(clock);
      shown = state;
      shownAt = t;
      const lead = clock - Math.floor(clock / MOCHI_DT + 1e-6) * MOCHI_DT;
      const speed = pose(state, world!);

      const cam = camera(t);
      // The heavy landing is felt by whoever holds the camera.
      if (state.thud >= 0) cam.eye[1] += 0.045 * Math.exp(-state.thud * 11) * Math.sin(state.thud * 44);
      const roll = (at(s, 'tilt', t) * Math.PI) / 180;
      const sway = at(s, 'light', t) * 0.35;
      let L = [-0.74 + sway * 0.6, 0.9, 0.6];
      L = [L[0] * Math.cos(roll) - L[1] * Math.sin(roll), L[0] * Math.sin(roll) + L[1] * Math.cos(roll), L[2]]; // the lamp does not tip with the floor
      const size = Math.hypot(...L);
      L = L.map((v) => v / size);

      const puff = 1.18 * o.inflate;
      const clear = rgba(o.ground)[3] < 0.5;
      const sea = clear ? [0.62, 0.7, 0.78] : linear(o.ground).slice(0, 3);
      const tint = new Float32Array(MOCHI_MAX * 3);
      const list = o.palette.length ? o.palette : ['#ffffff'];
      places.forEach((_, i) => tint.set(linear(list[i % list.length]).slice(0, 3), i * 3));

      /* near-by maps */
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      const frame = [-wide / 2 - 0.5, -0.4, wide + 1, tall + 0.8];
      const fine = Math.min(48, 900 / Math.max(frame[2], frame[3]));
      near.forEach((m, i) => {
        const w = Math.max(4, Math.round((frame[2] * fine) / 2 ** i)), h = Math.max(4, Math.round((frame[3] * fine) / 2 ** i));
        g.resize(m, w, h);
        if (i) g.resize(spare[i], w, h);
      });
      g.begin(near[0]);
      if (mesh) { front.use({ nodes: nodeTex, lag: lead, puff, frame, tint }); g.draw(mesh, undefined, 1); }
      [0.055, 0.17, 0.42].forEach((sigma, i) => {
        const k = sigma / 2.4;
        g.begin(spare[i + 1]); blur.use({ src: near[i], dir: [k / frame[2], 0] }); g.draw();
        g.begin(near[i + 1]); blur.use({ src: spare[i + 1], dir: [0, k / frame[3]] }); g.draw();
      });

      /* flour, and the fingertip that does the demo */
      let live = 0;
      const late = o.exit ? 1 - smooth(s.end - 0.3, s.end - 0.05, t) : 1;
      for (let i = 0; i < state.dust.length; i += 8) {
        const age = state.dust[i + 6];
        if (age > 1.3) continue;
        const X = state.dust[i], Y = state.dust[i + 1];
        const r = (0.02 + 0.085 * Math.sqrt(age)) * state.dust[i + 7];
        grains.set([X, Y, state.dust[i + 2], r], live * 4);
        veils[live++] = 0.42 * (1 - age / 1.3) ** 2 * Math.min(1, age * 40) * late;
        extent[0] = Math.min(extent[0], X - r); extent[1] = Math.min(extent[1], Y - r);
        extent[2] = Math.max(extent[2], X + r); extent[3] = Math.max(extent[3], Y + r);
      }
      const tip = pinch && fingertip(t, clock);
      if (tip) {
        grains.set([tip[0], tip[1], 0.42, 0.135 * tip[2]], live * 4);
        veils[live++] = 1 + tip[3];
        extent[3] = Math.max(extent[3], tip[1] + 0.3);
      }
      if (live) { dustMesh.update('grain', grains); dustMesh.update('veil', veils); }

      const W = g.canvas.width, H = g.canvas.height;
      const blurEm = speed * (o.shutter / 360 / 24);
      const blurPx = blurEm * (H / tall);
      const moving = o.shutter >= 1 && blurPx >= 2;
      const samples = moving && still ? (quality > 0.8 ? Math.round(Math.min(14, Math.max(6, blurPx / 2))) : 4) : 1;
      const smeared = moving && !still && g.half;
      if (smeared && mesh) {
        const dw = Math.max(4, near[2].width), dh = Math.max(4, near[2].height), spill = 0.075;
        for (const m of drift) g.resize(m, dw, dh);
        g.begin(drift[0]); drifting.use({ nodes: nodeTex, lag: lead, puff, frame }); g.draw(mesh, undefined, 1);
        g.begin(drift[1]); blur.use({ src: drift[0], dir: [spill / frame[2], 0] }); g.draw();
        g.begin(drift[0]); blur.use({ src: drift[1], dir: [0, spill / frame[3]] }); g.draw();
      }
      const lens = [tall / wide / TAN, 1 / TAN, 0];

      /* where on screen there is any dough at all */
      const pad = 0.22 + blurEm * 0.6;
      let x0 = 1, y0 = 1, x1 = -1, y1 = -1;
      if (extent[2] > extent[0]) {
        for (const X of [extent[0] - pad, extent[2] + pad]) for (const Y of [extent[1] - pad, extent[3] + pad]) for (const Z of [-0.35, 0.45]) {
          const q = [X - cam.eye[0], Y - cam.eye[1], Z - cam.eye[2]];
          const dot = (a: number[]) => a[0] * q[0] + a[1] * q[1] + a[2] * q[2];
          const w = dot(cam.f), u = (dot(cam.r) * lens[0]) / w, v = (dot(cam.u) * lens[1]) / w;
          x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
        }
      }
      const cut = (v: number, full: number, up: boolean) => Math.max(0, Math.min(full, (up ? Math.ceil : Math.floor)((v * 0.5 + 0.5) * full)));
      const bx = cut(x0, W, false), by = cut(y0, H, false), bw = cut(x1, W, true) - bx, bh = cut(y1, H, true) - by;

      film.expose(t, 0, 1, (_, target) => {
        const shared = {
          near1: near[1], near2: near[2], near3: near[3], noise, frame, toLight: L, eye: cam.eye, eye0: cam.eye,
          camR: cam.r, camU: cam.u, camF: cam.f, lens, ground: sea, shade: o.shadow, flour: o.flour, span: deepest,
        };
        floor.use({ ...shared, solid: clear ? 0 : 1 });
        g.draw();
        if (!mesh || !tiles || bw <= 0 || bh <= 0) return;

        g.resize(layer, W, H);
        if (samples > 1) { g.resize(sum, W, H); g.begin(sum); }
        if (finest) sizeStage(W, H, still || quality > 0.8 ? finest : Math.min(2, finest));
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(bx, by, bw, bh);
        for (let i = 0; i < samples; i++) {
          const moment = samples > 1 ? ((i + 0.5) / samples - 0.5) * (o.shutter / 360 / 24) : 0;
          gl.bindFramebuffer(gl.FRAMEBUFFER, finest ? stage : layer.fbo);
          gl.viewport(0, 0, W, H);
          gl.clearColor(0, 0, 0, 0);
          gl.clearDepth(1);
          gl.depthMask(true);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          if (finest) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); }
          dough.use({ ...shared, nodes: nodeTex, lag: lead + moment, puff, tint, tiles, tilesSize: [tiles.width, tiles.height], sheen: o.sheen });
          gl.bindVertexArray(mesh.vao);
          gl.drawElementsInstanced(gl.TRIANGLES, rim, gl.UNSIGNED_INT, 0, 2);
          gl.drawElementsInstanced(gl.TRIANGLES, mesh.count - rim, gl.UNSIGNED_INT, rim * 4, 1);
          gl.bindVertexArray(null);
          if (live && !smeared) {
            gl.depthMask(false);
            g.blend('over');
            powder.use(shared);
            g.draw(dustMesh, undefined, live);
            g.blend('off');
            gl.depthMask(true);
          }
          gl.disable(gl.DEPTH_TEST);
          if (finest) {
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
            gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, layer.fbo);
            gl.blitFramebuffer(bx, by, bx + bw, by + bh, bx, by, bx + bw, by + bh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
          }
          if (samples > 1) {
            g.begin(sum, null);
            g.blend('add');
            copy.use({ src: layer, weight: 1 / samples });
            g.draw();
            g.blend('off');
          }
        }
        // The floor does not move, so it is drawn once and the blurred letters are laid over it.
        g.begin(target as Target, null);
        g.blend('over');
        if (smeared) smear.use({ ...shared, src: layer, drift: drift[0], open: o.shutter / 360 / 24, taps: quality > 0.8 ? 12 : quality > 0.4 ? 8 : 5 });
        else copy.use({ src: samples > 1 ? sum : layer, weight: 1 });
        g.draw();
        // Flour and fingertip have speeds of their own.
        if (smeared && live) { powder.use(shared); g.draw(dustMesh, undefined, live); }
        g.blend('off');
        gl.disable(gl.SCISSOR_TEST);
      });
    },
    dispose: () => g.dispose(),
  };

  /** Demo finger: x, y, scale, opacity. Null when it is not there, or when somebody else plays. */
  function fingertip(t: number, clock: number): number[] | null {
    const { touches } = host.input;
    if (!pinch || !touches.length || touches.some((q) => q.over && q.t <= clock)) return null;
    const { keys } = host.score.tracks.pull;
    const a = keys[0].t, z = keys[keys.length - 1].t;
    const seen = smooth(a - 0.28, a - 0.08, t) * (1 - smooth(z + 0.05, z + 0.25, t));
    if (seen <= 0) return null;
    const p = at(host.score, 'pull', t);
    const down = smooth(a - 0.06, a + 0.06, t) * (1 - smooth(z - 0.02, z + 0.06, t));
    return [pinch.x + pinch.dx * p, pinch.y + pinch.dy * p, 1.35 - 0.35 * down, seen * (0.35 + 0.45 * down)];
  }
}

export const mochi = define({
  id: 'mochi',
  params,
  score,
  mount,
  demo,
  poster: 0.97,
  ratio: 0.5625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3,
  say: (o) => o.text,
});
