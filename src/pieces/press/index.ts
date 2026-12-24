import {
  GL, Shutter, Sim, at, clamp, color, curves, define, font, graphemes, linear, num, quadVert, rgba, text,
  type Host, type Mesh, type Renderer, type Score, type Target, type Tex, type Values,
} from '../../core';
import { PRESS_ROLL, pressBody, pressNest, pressStand, type PressBody } from './body';
import { PRESS_CATCH, PRESS_DT, pressWorld, type PressPlace, type PressRoom, type PressState, type PressWorld } from './world';
import {
  PRESS_MAX, pressBlurFrag, pressCopyFrag, pressFrag, pressFrontFrag, pressFoldFrag, pressFrontVert, pressNoiseFrag, pressSlabFrag, pressSlotFrag, pressSmearFrag, pressVert,
} from './paint';

/**
 * Press: foam letters packed into a slot, and a slab that comes down on them until the word is one block.
 * Then it lets go. Every letter is a soft body that keeps its volume; the slab never negotiates.
 * The simulation is two-dimensional; the bulge, the light and the machine are three-dimensional.
 */
const params = {
  text: text('HOLD', '文字', { max: PRESS_MAX, multiline: true, hint: '可換行，每行都會撐滿模槽；直幅會自動疊成幾行' }),
  font: font('900 "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  letter: color('#f4f4f2', '字的顏色'),
  slab: color('#f0240a', '壓板顏色', { hint: '也會映在靠近它的字上' }),
  ground: color('#b8b8b8', '模槽顏色', { clear: true, hint: '選透明時只留字和壓板' }),
  pressure: num(0.8, '壓力', { min: 0.2, max: 1, hint: '壓板走到底時剩下多少空隙；1 = 幾乎全部填滿' }),
  softness: num(0.5, '柔軟', { min: 0, max: 1, hint: '低：硬，鬆開時彈得猛；高：軟，回得慢' }),
  bounce: num(0.6, '回彈', { min: 0, max: 1, hint: '鬆開後餘震的長短' }),
  plump: num(0.6, '鼓起', { min: 0, max: 1.5, hint: '受壓時正面往鏡頭凸出的程度' }),
  thickness: num(0.34, '厚度', { min: 0.08, max: 0.7, unit: 'em' }),
  grain: num(0.5, '孔隙', { min: 0, max: 1, hint: '0 = 緻密矽膠，1 = 粗孔泡棉' }),
  light: num(-35, '主燈方向', { min: -70, max: 70, step: 1, unit: '°', hint: '負值從左邊來' }),
  shadow: num(1, '陰影', { min: 0, max: 1 }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};

function score(): Score {
  const down = 0.85, touch = 1.62, full = 4.02, free = 5.0, hold = 7.1;
  const strike = hold + 0.62, end = hold + 1.45;
  return {
    tracks: {
      // The foam resists, gives, resists again: three times, a little less room each time.
      slab: { label: '壓板行程', count: 1, keys: [
        { t: 0, v: -1, e: 'linear' }, { t: down, v: -1, e: [0.5, 0, 0.8, 0.75] }, { t: touch, v: 0, e: [0.2, 0.7, 0.5, 1] },
        { t: touch + 0.5, v: 0.09, e: [0.7, 0, 0.3, 1] }, { t: touch + 0.86, v: 0.42, e: [0.2, 0.5, 0.6, 1] },
        { t: touch + 1.42, v: 0.5, e: [0.75, 0, 0.3, 1] }, { t: touch + 1.68, v: 0.8, e: [0.2, 0.5, 0.6, 1] },
        { t: full, v: 0.97, e: [0.2, 0.6, 0.5, 1] }, { t: free, v: 1, e: [0.5, 0, 0.7, 0.4] },
        { t: free + 0.16, v: -1.25, e: [0.2, 0.7, 0.3, 1] }, { t: free + 1.1, v: -1, e: 'linear' },
        { t: hold, v: -1, e: [0.6, 0.1, 0.9, 0.6] }, { t: strike, v: 0, e: [0.3, 0.6, 0.5, 1] }, { t: strike + 0.3, v: 0.85 },
      ] },
      tilt: { label: '壓板傾斜', unit: '°', count: 1, keys: [
        { t: touch, v: 0, e: curves.swing }, { t: touch + 0.7, v: 1.1, e: curves.swing }, { t: touch + 1.5, v: -0.7, e: curves.swing }, { t: full, v: 0 },
      ] },
      crane: { label: '開合模', count: 1, keys: [
        { t: 0, v: 1, e: [0.3, 0, 0.12, 1] }, { t: 0.95, v: 0, e: 'linear' }, { t: strike, v: 0, e: [0.6, 0, 0.25, 1] }, { t: end, v: 1 },
      ] },
      guide: { label: '引導歸位', keys: [{ t: touch - 0.1, v: 1, e: 'linear' }, { t: touch, v: 0, e: 'hold' }, { t: free + 0.25, v: 0, e: curves.swing }, { t: free + 0.95, v: 1 }], count: 1 },
      camera: { label: '鏡頭距離', count: 1, keys: [
        { t: 0, v: 1.03, e: curves.settle }, { t: touch, v: 1, e: 'linear' }, { t: free, v: 0.955, e: curves.snap }, { t: free + 0.5, v: 1, e: 'linear' }, { t: hold, v: 0.985, e: curves.swing }, { t: end, v: 1.03 },
      ] },
      orbit: { label: '鏡頭側移', count: 1, keys: [{ t: 0, v: -1, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: -1 }] },
    },
    marks: [{ t: touch, label: '接觸' }, { t: full, label: '壓到底' }, { t: free, label: '鬆開' }, { t: strike, label: '撞擊' }],
    hold,
    end,
  };
}

const surfaceSlots = ['rest', 'pixel', 'n0', 'n1', 'w0', 'w1'] as const;
const PITCH = 0.045;
const TAN = Math.tan((12.5 * Math.PI) / 180);
const GAP = 0.012;    // em between two letters at their closest: shoulder to shoulder
const NOISE = 1024;
const PROUD = 0.075;   // how far the machine's front stands in front of the letters' edge
const SILL = 0.048;   // share of the frame below the floor

interface Camera { eye: number[]; r: number[]; u: number[]; f: number[]; low: number }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = new Shutter(g);
  const front = g.program(pressFrontVert, pressFrontFrag);
  const blur = g.program(quadVert, pressBlurFrag);
  const slot = g.program(quadVert, pressSlotFrag);
  const foam = g.program(pressVert, pressFrag);
  const plate = g.program(quadVert, pressSlabFrag);
  const copy = g.program(quadVert, pressCopyFrag);
  const smear = g.program(quadVert, pressSmearFrag);
  /* Straight-on maps of the letters, ever softer: creases, contact and shadows all come from them. */
  const near = [0, 1, 2, 3].map(() => g.target(8, 8, { float: true }));
  const spare = [0, 1, 2, 3].map(() => g.target(8, 8, { float: true }));
  /* The letters alone, and the sum of their moments while the shutter is open. */
  const layer = g.target(8, 8, { float: true });
  const sum = g.target(8, 8, { float: true });

  /* Pores, dents and tooth, and the lines along which foam buckles, are baked once into tiles that repeat every em. */
  const [noise, folds] = [pressNoiseFrag, pressFoldFrag].map((frag) => {
    const tile = g.target(NOISE, NOISE);
    g.begin(tile);
    g.program(quadVert, frag).use();
    g.draw();
    gl.bindTexture(gl.TEXTURE_2D, tile.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);
    return tile;
  });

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

  const bodies = new Map<string, PressBody | null>();
  let bodiesFor = '';
  let em = 160;                       // pixels per em of the height maps
  let places: PressPlace[] = [];
  let mesh: Mesh | null = null;
  let tiles: Tex | null = null;
  let faces = 0;                      // indices of the front faces; the side walls come after them
  let wide = 1, tall = 1;             // stage in em
  let room: PressRoom = { half: 1, hover: 2, top: 1, low: 0.5 };
  let placed = '';                    // what the simulation depends on

  let world: PressWorld | null = null;
  let sim: Sim<PressState> | null = null;
  let simKey = '';
  let leaving = true;                 // the exit is being played, not a visitor's take
  let shown: PressState | null = null; // what is on screen, for grab()
  let shownAt = 0;

  const nodeTex: Tex = { tex: gl.createTexture()!, width: 512, height: 1 };
  let nodeData = new Float32Array(0);
  let share = new Float32Array(0);    // one over the number of cells around each node

  /* ---- camera: also turns the pointer into a place in the world, so it must depend on time only ---- */
  const camera = (t: number): Camera => {
    const s = host.score;
    const far = (tall / 2 / TAN) * at(s, 'camera', t) + PROUD;
    const yaw = 0.05 * at(s, 'orbit', t);
    // Opened and closed like a press: the whole word travels up into view, and is driven out of it.
    const low = tall * (0.5 - SILL) + at(s, 'crane', t) * (room.hover + tall * (SILL + 0.12));
    const cp = Math.cos(PITCH), sp = Math.sin(PITCH), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const f = [-sy * cp, -sp, -cy * cp];
    return { eye: [-f[0] * far, low - f[1] * far, PROUD - f[2] * far], f, r: [cy, 0, -sy], u: [-sy * sp, cp, -cy * sp], low };
  };
  const pick = (x: number, y: number, t: number): [number, number] => {
    const cam = camera(t);
    const a = (x * 2 - 1) * TAN * (wide / tall);
    const b = (1 - y * 2) * TAN;
    const d = [0, 1, 2].map((i) => cam.f[i] + cam.r[i] * a + cam.u[i] * b);
    const k = (PRESS_ROLL - cam.eye[2]) / d[2];
    return [cam.eye[0] + d[0] * k, cam.eye[1] + d[1] * k];
  };

  /** Every way of breaking the text that respects words and punctuation, one to six lines. On a tall stage a single word may be stacked too. */
  function breaks(said: string): string[][][] {
    const lines = said.split('\n').map((l) => graphemes(l.trim())).filter((l) => l.length);
    if (lines.length !== 1) return [lines.slice(0, 8)];
    const all = lines[0];
    const wide = all.some((c) => /[\u2e80-\uffef]/.test(c));
    const loose = wide || (!all.includes(' ') && host.height > host.width && all.length > 3);
    const units: string[][] = [[]];
    for (const c of all) {
      const last = units[units.length - 1];
      if (c === ' ') units.push([]);
      else if (last.length && loose && !/[\p{P}]/u.test(c) && !(wide && /[a-z0-9]/i.test(c) && /[a-z0-9]/i.test(last[last.length - 1]))) units.push([c]);
      else last.push(c);
    }
    const parts = units.filter((q) => q.length);
    const spaced = !wide && all.includes(' ');
    const out: string[][][] = [];
    for (let rows = 1; rows <= Math.min(6, parts.length); rows++) {
      const rowsOut: string[][] = [];
      let left = parts.reduce((a, q) => a + q.length, 0), i = 0;
      for (let row = 0; row < rows; row++) {
        const want = left / (rows - row);
        const line: string[] = [];
        while (i < parts.length && (!line.length || (line.length + parts[i].length / 2 <= want && parts.length - i > rows - row - 1))) { if (line.length && spaced) line.push(' '); line.push(...parts[i++]); }
        left -= line.filter((c) => c !== ' ').length;
        rowsOut.push(line);
      }
      if (i < parts.length) rowsOut[rows - 1].push(...parts.slice(i).flat());
      out.push(rowsOut);
    }
    return out.length ? out : [[]];
  }

  /* ---- text to bodies: rows set to the full width of the slot, standing on each other ---- */
  function arrange() {
    const o = host.opts;
    let budget = PRESS_MAX;
    const ways = breaks(o.text).map((way) => { budget = PRESS_MAX; return way.map((l) => l.filter((c) => c === ' ' || budget-- > 0)); });
    const n = ways[0].flat().filter((c) => c !== ' ').length;
    const px = n > 14 ? 88 : n > 7 ? 128 : 200;
    const cell = n > 14 ? 0.2 : n > 7 ? 0.15 : 0.1;
    const key = `${o.font}|${px}`;
    if (key !== bodiesFor) { bodies.clear(); bodiesFor = key; em = px; }
    const body = (ch: string) => {
      if (!bodies.has(ch)) bodies.set(ch, pressBody(ch, o.font, px, cell, n > 14 ? 0.09 : n > 7 ? 0.06 : 0.04, px * (n > 7 ? 0.03 : 0.022)));
      return bodies.get(ch)!;
    };
    interface Item { body: PressBody; x: number; y: number; k: number }
    const boxW = host.width * (host.width > host.height ? 0.962 : 0.95), boxH = host.height * (host.width > host.height ? 0.8 : 0.84);
    let best = 0;
    let items: Item[] = [];
    let half = 0.5, high = 0.5;
    for (const way of ways) {
      const rows = way.map((line) => {
        const row: Item[] = [];
        let x = 0, blank = 0;
        for (const ch of line) {
          const b = ch.trim() ? body(ch) : null;
          if (!b) { blank = 0.2; continue; }
          const prev = row[row.length - 1];
          if (prev) x = prev.x + pressNest(prev.body, 1, b, 1) + GAP + blank;
          blank = 0;
          row.push({ body: b, x, y: 0, k: 1 });
        }
        const a = Math.min(...row.map((q) => q.x - q.body.width / 2)), z = Math.max(...row.map((q) => q.x + q.body.width / 2));
        for (const q of row) q.x -= (a + z) / 2;
        return { row, width: z - a };
      }).filter((r) => r.row.length);
      if (!rows.length) continue;
      // Short lines are set larger, within reason, so that every line pushes against both walls.
      const mean = Math.exp(rows.reduce((a, r) => a + Math.log(r.width), 0) / rows.length);
      const width = Math.max(...rows.map((r) => r.width * clamp(mean / r.width, 0.6, 1.7)));
      const all: Item[] = [];
      for (const r of rows.reverse()) {
        const k = Math.min(clamp(width / r.width, 0.6, 1.9), width / r.width);
        const below = all.slice();
        for (const q of r.row) { q.k = k; q.x *= k; }
        // From the bottom row up, every line keeps its baseline and stands on whatever is underneath.
        const sunk = Math.min(...r.row.map((q) => q.body.rise));
        for (const q of r.row) q.y = q.body.rise - sunk < 0.03 ? 0 : (q.body.rise - sunk) * k;
        const y = Math.max(0, ...r.row.flatMap((q) => below.map((b) => b.y + pressStand(b.body, b.k, q.body, q.k, q.x - b.x) + 0.006 - q.y)));
        for (const q of r.row) q.y += y;
        all.push(...r.row);
      }
      const h = Math.max(...all.map((q) => q.y + q.body.height * q.k));
      const size = Math.min(boxW / width, boxH / h);
      if (size > best * 1.04) { best = size; items = all; half = width / 2; high = h; }
    }
    places = items.map((q) => ({ body: q.body, size: q.k, x: q.x, y: q.y }));
    const scale = best || Math.min(host.width, host.height) * 0.6;
    wide = host.width / scale;
    tall = host.height / scale;
    // Solid is where every opening is closed; the last bit goes towards the camera.
    const solid = Math.min(high * 0.95, items.reduce((a, q) => a + q.body.area * q.k * q.k, 0) / (half * 2 + 0.02));
    room = {
      half: half + 0.01, top: high, hover: Math.max(high + 0.12, tall * (1 - SILL) - tall * 0.045),
      low: solid,
    };
    placed = JSON.stringify([places.map((p, i) => [items[i].body.width, p.body.mass.length, p.size, p.x, p.y]), room]);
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
    const spot = new Map<PressBody, [number, number]>();
    let x = 0, y = 0, row = 0;
    for (const b of unique) {
      const h = b.tileHeight / 2;
      if (x + b.tileWidth > width) { x = 0; y += row; row = 0; }
      spot.set(b, [x, y]);
      x += b.tileWidth;
      row = Math.max(row, h);
    }
    // Edges in the upper half of the sheet, domes in the lower.
    const height = (y + row) * 2;
    const data = new Float32Array(width * height * 4);
    for (const b of unique) {
      const [X, Y] = spot.get(b)!, h = b.tileHeight / 2;
      for (let j = 0; j < h * 2; j++) {
        const to = j < h ? Y + j : height / 2 + Y + j - h;
        data.set(b.tile.subarray(j * b.tileWidth * 4, (j + 1) * b.tileWidth * 4), (to * width + X) * 4);
      }
    }
    tiles = g.texture({ data, width, height, channels: 4 });
    const total = places.reduce((a, p) => a + p.body.surface.length / 4, 0);
    const rest = new Float32Array(total * 4);
    const pixel = new Float32Array(total * 2);
    const slots = [0, 1, 2, 3].map(() => new Float32Array(total * 4));
    const index = new Uint32Array(places.reduce((a, p) => a + p.body.index.length, 0));
    let v = 0, n = 0, i0 = 0, i1 = places.reduce((a, p) => a + p.body.face, 0);
    faces = i1;
    for (const { body, size } of places) {
      const [X, Y] = spot.get(body)!;
      const m = body.surface.length / 4;
      for (let i = 0; i < m; i++) {
        const e0 = body.surface[i * 4 + 2];
        rest.set([body.surface[i * 4] * size, body.surface[i * 4 + 1] * size, e0 < 0 ? e0 : e0 * size * size, body.surface[i * 4 + 3] * size * size], (v + i) * 4);
        pixel.set([body.pixel[i * 2] + X, body.pixel[i * 2 + 1] + Y], (v + i) * 2);
        for (let e = 0; e < 4; e++) {
          slots[0][(v + i) * 4 + e] = body.node8[i * 8 + e] + n;
          slots[1][(v + i) * 4 + e] = body.node8[i * 8 + 4 + e] + n;
          slots[2][(v + i) * 4 + e] = body.weight8[i * 8 + e];
          slots[3][(v + i) * 4 + e] = body.weight8[i * 8 + 4 + e];
        }
      }
      body.index.forEach((k, i) => { index[i < body.face ? i0++ : i1++] = k + v; });
      v += m;
      n += body.mass.length;
    }
    mesh = g.mesh({
      rest: { size: 4, data: rest }, pixel: { size: 2, data: pixel },
      n0: { size: 4, data: slots[0] }, n1: { size: 4, data: slots[1] }, w0: { size: 4, data: slots[2] }, w1: { size: 4, data: slots[3] },
    }, surfaceSlots, index);
  }

  /* ---- simulation: rebuilt only when something it depends on really changed ---- */
  function wakeWorld() {
    const o = host.opts;
    const s = host.score;
    const key = JSON.stringify([placed, wide, tall, o.softness, o.bounce, o.pressure, o.seed, s.hold, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    const clip = (t: number) => (leaving ? t : Math.min(t, s.hold));
    const cue = (t: number) => {
      const q = clip(t);
      return { slab: at(s, 'slab', q), tilt: (at(s, 'tilt', q) * Math.PI) / 180, guide: at(s, 'guide', q) };
    };
    // Full stroke at full pressure is a little below solid: foam has some air in it.
    const low = room.top + (room.low * 0.6 - room.top) * (0.25 + 0.75 * o.pressure);
    world = pressWorld(places, o, { ...room, low }, cue, (x, y, t) => pick(x, y, clip(t)));
    sim = new Sim<PressState>({ dt: PRESS_DT, every: 60, init: world.init, clone: world.clone, advance: world.advance }, host.input);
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
  function pose(s: PressState, W: PressWorld): number {
    const d = nodeData;
    d.fill(0);
    extent[0] = extent[1] = 1e9;
    extent[2] = extent[3] = -1e9;
    let fast = 0;
    places.forEach((p, b) => {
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
        fast = Math.max(fast, s.vx[n] * s.vx[n] + s.vy[n] * s.vy[n]);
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
      return Y > shown.slab + shown.slope * X - 0.05 || world.reach(shown, X, Y) < PRESS_CATCH;
    },
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      wakeWorld();
      // Past the hold, either the exit plays or a visitor's take goes on; they are different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold); }
      const state = sim!.at(clock);
      shown = state;
      shownAt = t;
      const lead = clock - Math.floor(clock / PRESS_DT + 1e-6) * PRESS_DT;
      const speed = pose(state, world!);

      const cam = camera(t);
      // The moment the load goes, whoever holds the camera feels it.
      if (state.load > 0 && state.since < 1) cam.eye[1] += 0.02 * state.load * Math.exp(-state.since * 9) * Math.sin(state.since * 46);
      const lamp = (o.light * Math.PI) / 180;
      let L = [Math.sin(lamp) * 1.1, 0.84, 0.6 * Math.cos(lamp) + 0.12];
      const size = Math.hypot(...L);
      L = L.map((v) => v / size);

      const clear = rgba(o.ground)[3] < 0.5;
      const open = o.shutter / 360 / 24;
      const W = g.canvas.width, H = g.canvas.height;
      const slabAt = state.slab + state.slabV * lead;

      /* near-by maps */
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      const frame = [-room.half - 0.3, -0.3, room.half * 2 + 0.6, Math.max(room.top, extent[3]) + 0.6];
      const fine = Math.min(110, (still ? 420 : 216) / Math.max(frame[2], frame[3]));
      near.forEach((m, i) => {
        const w = Math.max(4, Math.round((frame[2] * fine) / (i > 1 ? 2 ** (i - 1) : 1))), h = Math.max(4, Math.round((frame[3] * fine) / (i > 1 ? 2 ** (i - 1) : 1)));
        g.resize(m, w, h);
        if (i) g.resize(spare[i], w, h);
      });
      g.begin(near[0]);
      if (mesh) {
        front.use({ nodes: nodeTex, lag: lead, thick: o.thickness, plump: o.plump, frame });
        gl.bindVertexArray(mesh.vao);
        gl.drawElements(gl.TRIANGLES, faces, gl.UNSIGNED_INT, 0);
        gl.bindVertexArray(null);
      }
      [0.022, 0.07, 0.2].forEach((sigma, i) => {
        const k = sigma / 1.9;
        g.begin(spare[i + 1]); blur.use({ src: near[i], dir: [k / frame[2], 0] }); g.draw();
        g.begin(near[i + 1]); blur.use({ src: spare[i + 1], dir: [0, k / frame[3]] }); g.draw();
      });

      const blurEm = speed * open;
      const blurPx = blurEm * (H / tall);
      const moving = o.shutter >= 1 && blurPx >= 1.5;
      const samples = moving && still ? (quality > 0.8 ? Math.round(clamp(blurPx / 2, 6, 14)) : 4) : 1;
      const smeared = moving && !still && g.half;
      const lens = [tall / wide / TAN, 1 / TAN, tall / H];

      /* where on screen there is any foam at all */
      const pad = 0.12 + blurEm * 0.6;
      let x0 = 1, y0 = 1, x1 = -1, y1 = -1;
      if (extent[2] > extent[0]) {
        for (const X of [extent[0] - pad, extent[2] + pad]) for (const Y of [extent[1] - pad, extent[3] + pad]) for (const Z of [-o.thickness, 0.25]) {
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
          near1: near[1], near2: near[2], near3: near[3], noise, folds, frame, steel: [room.half, PROUD, slabAt, state.slope], toLight: L, eye: cam.eye,
          camR: cam.r, camU: cam.u, camF: cam.f, lens, ground: clear ? [0.45, 0.45, 0.45] : linear(o.ground).slice(0, 3), slab: linear(o.slab).slice(0, 3), white: linear(o.letter).slice(0, 3),
          span: Math.max(room.half, room.top * 0.62), shade: o.shadow, back: o.thickness + 0.03,
        };
        // Behind the slab nobody sees the slot, and below it there is no slab: each is drawn only where it shows.
        const onGlass = (x: number, y: number) => {
          const q = [x - cam.eye[0], y - cam.eye[1], PROUD - cam.eye[2]];
          const dot = (a: number[]) => a[0] * q[0] + a[1] * q[1] + a[2] * q[2];
          const w = dot(cam.f);
          return [((dot(cam.r) * lens[0]) / w * 0.5 + 0.5) * W, ((dot(cam.u) * lens[1]) / w * 0.5 + 0.5) * H];
        };
        const spill = Math.abs(state.slabV) * open;
        const edges = [-room.half, room.half].map((x) => onGlass(x, slabAt + state.slope * x)), lifted = [-room.half, room.half].map((x) => onGlass(x, slabAt + spill + 4));
        const slabLow = clamp(Math.floor(Math.min(edges[0][1], edges[1][1]) - 2 - (spill * H) / tall), 0, H);
        const slabHigh = clamp(Math.ceil(Math.max(edges[0][1], edges[1][1]) + 2 + (spill * H) / tall), 0, H);
        const slabLeft = clamp(Math.ceil(Math.max(edges[0][0], lifted[0][0]) + (0.03 * H) / tall), 0, W), slabRight = clamp(Math.floor(Math.min(edges[1][0], lifted[1][0]) - (0.03 * H) / tall), 0, W);
        gl.enable(gl.SCISSOR_TEST);
        slot.use({ ...shared, solid: clear ? 0 : 1 });
        for (const [x, y, w, h] of [[0, 0, W, slabHigh], [0, slabHigh, slabLeft, H - slabHigh], [slabRight, slabHigh, W - slabRight, H - slabHigh]]) if (w > 0 && h > 0) { gl.scissor(x, y, w, h); g.draw(); }
        gl.disable(gl.SCISSOR_TEST);
        if (mesh && tiles && bw > 0 && bh > 0) {
          g.resize(layer, W, H);
          if (samples > 1) { g.resize(sum, W, H); g.begin(sum); }
          if (finest) sizeStage(W, H, finest);
          gl.enable(gl.SCISSOR_TEST);
          gl.scissor(bx, by, bw, bh);
          for (let i = 0; i < samples; i++) {
            const moment = samples > 1 ? ((i + 0.5) / samples - 0.5) * open : 0;
            gl.bindFramebuffer(gl.FRAMEBUFFER, finest ? stage : layer.fbo);
            gl.viewport(0, 0, W, H);
            gl.clearColor(0, 0, 0, 0);
            gl.clearDepth(1);
            gl.depthMask(true);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            if (finest) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); }
            foam.use({
              ...shared, nodes: nodeTex, lag: lead + moment, thick: o.thickness, plump: o.plump, grain: o.grain, gloss: 0.9 - Math.min(1, o.grain * 3), tiles, tilesSize: [tiles.width, tiles.height, 1 / em],
            });
            gl.bindVertexArray(mesh.vao);
            gl.drawElements(gl.TRIANGLES, faces, gl.UNSIGNED_INT, 0);
            // Side walls that face away would only fight with the rim of the front for the same pixels.
            gl.enable(gl.CULL_FACE);
            gl.cullFace(gl.FRONT);
            gl.drawElements(gl.TRIANGLES, mesh.count - faces, gl.UNSIGNED_INT, faces * 4);
            gl.disable(gl.CULL_FACE);
            gl.bindVertexArray(null);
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
          // The slot does not move, so it is drawn once and the blurred letters are laid over it.
          g.begin(target as Target, null);
          g.blend('over');
          if (smeared) smear.use({ ...shared, src: layer, open, taps: quality > 0.8 ? 12 : quality > 0.4 ? 8 : 5 });
          else copy.use({ src: samples > 1 ? sum : layer, weight: 1 });
          g.draw();
          gl.disable(gl.SCISSOR_TEST);
        }
        g.begin(target as Target, null);
        g.blend('over');
        gl.enable(gl.SCISSOR_TEST);
        // The working edge has all the detail and is a narrow strip; the sheet above it is cheap.
        const bandTop = Math.min(H, slabHigh + Math.ceil(((0.06 + spill) * H * 1.2) / tall));
        plate.use({ ...shared, travel: spill, band: 1 });
        gl.scissor(0, slabLow, W, Math.max(0, bandTop - slabLow));
        g.draw();
        plate.use({ band: 0 });
        gl.scissor(0, bandTop, W, H - bandTop);
        g.draw();
        gl.disable(gl.SCISSOR_TEST);
        g.blend('off');
      });
    },
    dispose: () => g.dispose(),
  };
}

export const press = define({
  id: 'press',
  params,
  score,
  mount,
  poster: 0.48,
  ratio: 0.5625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3,
  say: (o) => o.text,
});
