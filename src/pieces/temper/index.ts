import {
  GL, Sim, at, clamp, color, curves, define, font, hash, linear, mix, num, quadVert, smooth, text,
  type Host, type Renderer, type Score, type Target, type Tex, type Values,
} from '../../core';
import { temperHeat, temperPatch, type TemperState } from './heat';
import { temperBlurFrag, temperCellFrag, temperFieldFrag, temperFlakeFrag, temperFlakeVert, temperForgeFrag, temperFrag, temperGlowFrag, temperReliefFrag, temperScaleFrag, temperShedFrag, temperSteelFrag } from './paint';
import { TEMPER_PAD, temperWord, type TemperGrid, type TemperWord } from './setting';

/**
 * Temper: a word forged into a slab of iron is heated from inside, a line of water strikes it, and the black
 * scale cracks and falls off the metal. The heat is a diffusion on a grid, its colour is Planck's law;
 * scale grows back when a last heat runs through the bare steel, through straw and blue to black.
 */
const temperParams = {
  text: text('HOT', '文字', { max: 40, multiline: true, hint: '可換行；直幅會自動疊成幾行' }),
  font: font('800 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  ground: color('#0a0a0a', '鐵皮顏色', { hint: '整塊鐵表面氧化皮的底色' }),
  heat: num(1130, '最高溫度', { min: 780, max: 1320, step: 10, unit: '°C', hint: '780 暗紅，1000 橙，1200 以上接近白' }),
  conduct: num(0.55, '導熱', { min: 0, max: 1, hint: '低：熱留在原地；高：很快散到整個字' }),
  relief: num(0.07, '字的高度', { min: 0.015, max: 0.12, unit: 'em' }),
  forge: num(0.5, '鎚痕', { min: 0, max: 1, hint: '鐵板上每一鎚留下的凹面有多深' }),
  flake: num(0.075, '鱗片大小', { min: 0.05, max: 0.4, unit: 'em' }),
  quench: num(-97, '水線方向', { min: -180, max: 180, step: 1, unit: '°', hint: '水掃過去的方向：-90 由上往下，0 由左往右' }),
  temper: num(0.65, '回火色', { min: 0, max: 1, hint: '裸鋼重新受熱時由草黃轉藍的彩度' }),
  glow: num(1, '輻射光', { min: 0, max: 2, hint: '熱字照在周圍鐵皮上的光' }),
  light: num(152, '主燈方向', { min: -180, max: 180, step: 1, unit: '°', hint: '貼著鐵板打過來的方向：90 = 上，180 = 左' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '水線和鱗片的動態模糊，0 = 關閉' }),
};
type TemperOptions = Values<typeof temperParams>;

function temperScore(): Score {
  const strike = 2.86, struck = strike + 0.3, clean = strike + 1.45, hold = 6.35, out = hold + 1.45, end = hold + 2.05;
  return {
    tracks: {
      heat: { label: '加熱', each: 0.09, keys: [
        { t: 0, v: 0.72, e: 'linear' }, { t: 0.12, v: 0.72, e: [0.4, 0, 0.3, 1] }, { t: 0.75, v: 0.84, e: 'linear' }, { t: 1.2, v: 0.86, e: [0.7, 0, 0.3, 1] },
        { t: 1.95, v: 1.03, e: 'linear' }, { t: strike - 0.3, v: 1.03, e: 'hold' }, { t: strike, v: 0 },
      ] },
      jet: { label: '水線', count: 1, keys: [{ t: strike, v: 0, e: [0.3, 0.1, 0.7, 0.9] }, { t: struck, v: 1 }] },
      front: { label: '熱鋒', count: 1, keys: [{ t: hold, v: 0, e: [0.3, 0.12, 0.7, 0.9] }, { t: out, v: 1 }] },
      lamp: { label: '主燈', count: 1, keys: [
        { t: 0, v: 2.6, e: 'linear' }, { t: 0.5, v: 2.4, e: [0.4, 0, 0.4, 1] }, { t: 2, v: 0.75, e: 'linear' }, { t: strike, v: 0.7, e: [0.3, 0, 0.3, 1] }, { t: strike + 0.55, v: 1.45, e: 'linear' }, { t: clean, v: 1.5, e: 'linear' }, { t: hold - 0.15, v: 1.5, e: curves.swing }, { t: hold + 0.9, v: 1.2, e: 'linear' }, { t: out - 0.4, v: 1.2, e: curves.swing }, { t: end, v: 2.6 },
      ] },
      sweep: { label: '柔光箱', count: 1, keys: [{ t: 0, v: 0.2, e: 'linear' }, { t: strike, v: 0.5, e: [0.3, 0, 0.2, 1] }, { t: clean + 0.2, v: 0.1, e: 'linear' }, { t: hold, v: -0.3, e: 'linear' }, { t: end, v: 0.2 }] },
      orbit: { label: '鏡頭側移', count: 1, keys: [{ t: 0, v: -1, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: -1 }] },
      camera: { label: '鏡頭距離', count: 1, keys: [{ t: 0, v: 1, e: 'linear' }, { t: strike, v: 0.965, e: [0.05, 0.9, 0.2, 1] }, { t: strike + 0.5, v: 0.99, e: 'linear' }, { t: hold, v: 0.965, e: curves.swing }, { t: end, v: 1 }] },
    },
    marks: [{ t: strike, label: '水線' }, { t: strike + 0.75, label: '剝落' }, { t: hold, label: '熱鋒' }],
    hold,
    end,
  };
}

const TEMPER_TILE = 1024;
const TEMPER_TAN = 0.27;
/** The camera leans over the slab from one side. */
const TEMPER_PITCH = 0.34;
const TEMPER_YAW = 0.30;
const TEMPER_ROLL = 0.045;
const TEMPER_AIR = 640;                      // most flakes in the air at once
const temperTurn = (deg: number): [number, number] => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];

/**
 * Colour of a black body between 600 and 1700 K. Its hue is Planck's; its brightness, which really spans
 * a factor of a million, is laid down the way negative film does it: compressed, then rolled off to white.
 */
function temperRamp(peak: number): Float32Array {
  // The photographer opens up for a dull red and stops down for a white heat, though never all the way.
  const ref = 1050 * Math.sqrt(peak / 1.4);
  const n = 256, out = new Float32Array(n * 2 * 4);
  const waves = [0.64, 0.55, 0.46];
  for (let i = 0; i < n; i++) {
    const k = (0.6 + ((i + 0.5) / n) * 1.1) * 1000;
    const red = Math.exp(22481 * (1 / ref - 1 / k)), level = red ** 0.56;
    const light = waves.map((w) => level * Math.exp((-14388 * (1 / w - 1 / 0.64)) / k) ** 0.92);
    // Film bleeds a little of the red record into the green one, and in the end into all three.
    const spill = [0, 0.085 * Math.max(0, level - 1.6) ** 1.1, 0.035 * Math.max(0, level - 4.5) ** 1.25];
    light.forEach((v, c) => {
      out[(n + i) * 4 + c] = clamp(1 - Math.exp(-(v * 0.86 + spill[c])));
      out[i * 4 + c] = clamp((v * 0.62 + spill[c] * 0.4) / 8);
    });
  }
  return out;
}

function temperMount(host: Host<TemperOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const paint = g.program(quadVert, temperFrag);
  const flakes = g.program(temperFlakeVert, temperFlakeFrag);
  const fields = g.program(quadVert, temperFieldFrag);
  const glows = g.program(quadVert, temperGlowFrag);
  const sum = g.program(quadVert, temperShedFrag);
  const blur = g.program(quadVert, temperBlurFrag);
  const hammer = g.program(quadVert, temperForgeFrag);
  const reliefs = g.program(quadVert, temperReliefFrag);
  const breakUp = g.program(quadVert, temperCellFrag);
  const [scaleTile, steelTile] = [temperScaleFrag, temperSteelFrag].map((frag) => {
    const tile = g.target(TEMPER_TILE, TEMPER_TILE);
    g.begin(tile);
    g.program(quadVert, frag).use();
    g.draw();
    gl.bindTexture(gl.TEXTURE_2D, tile.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);
    return tile;
  });
  let exposed = 0;
  const field = g.target(8, 8, { float: true });
  const glow = g.target(8, 8, { float: true });
  const near = [0, 1].map(() => g.target(8, 8, { float: true })), far = [0, 1].map(() => g.target(8, 8, { float: true }));
  const light = [0, 1].map(() => g.target(8, 8, { float: true }));
  const cell = g.target(8, 8, { float: true });
  const forge = g.target(8, 8, { float: true }), relief = g.target(8, 8, { float: true }), skin = g.target(8, 8, { float: true });

  /* Textures that are filled again when the word or the grid changes. */
  const sheet = (linearly: boolean): Tex => {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, linearly ? gl.LINEAR : gl.NEAREST);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    return { tex, width: 0, height: 0 };
  };
  const fill = (t: Tex, width: number, height: number, data: Float32Array, exact = false) => {
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (t.width === width && t.height === height) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.FLOAT, data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, exact ? gl.RGBA32F : gl.RGBA16F, width, height, 0, gl.RGBA, gl.FLOAT, data);
    t.width = width;
    t.height = height;
  };
  const ramp = sheet(true), wordTex = sheet(true), letterTex = sheet(true), plateTex = sheet(true), stateTex = sheet(false), seedTex = sheet(false);
  const air = { place: new Float32Array(TEMPER_AIR * 4), turn: new Float32Array(TEMPER_AIR * 4), fly: new Float32Array(TEMPER_AIR * 4), who: new Float32Array(TEMPER_AIR * 4) };
  const cards = g.mesh({
    corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1]) },
    place: { size: 4, data: air.place, instanced: true }, turn: { size: 4, data: air.turn, instanced: true },
    fly: { size: 4, data: air.fly, instanced: true }, who: { size: 4, data: air.who, instanced: true },
  }, ['corner', 'place', 'turn', 'fly', 'who']);

  let wide = 1.6, tall = 1;                  // stage in world units
  let aim = [0, 0], away = 1;                // where the camera looks, and from how far
  let land = [-1, -1, 2, 2];                 // the part of the slab it can see: left, bottom, width, height
  let grid: TemperGrid = { nx: 8, ny: 8, cell: 0.1, x0: 0, y0: 0 };
  let word: TemperWord | null = null;
  let letters = new Float32Array(0), plates = new Float32Array(0);
  let jetSpan: [number, number] = [0, 1];
  interface Flake { x: number; y: number; i: number; j: number; size: number; free: number; r: number[] }
  let shed: Flake[] = [];
  let span = [0, 0];                         // from the first crack to the last flake
  let sim: Sim<TemperState> | null = null;
  let simKey = '', cellKey = '', wordKey = '', landKey = '';

  /* ---- camera: depends on time only, so it can also turn a finger into a place on the steel ---- */
  const view = (orbit: number, near1: number) => {
    const upright = tall > wide, D = away * near1;
    const yaw = (upright ? 0.6 : 1) * TEMPER_YAW + 0.055 * orbit, pitch = TEMPER_PITCH + 0.02 * orbit, roll = (upright ? 0.5 : 1) * TEMPER_ROLL;
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll);
    const f = [-sy * cp, sp, -cy * cp], a = [cy, 0, -sy], b = [sy * sp, cp, cy * sp];
    return { eye: [aim[0] - f[0] * D, aim[1] - f[1] * D, -f[2] * D], f, r: a.map((q, i) => q * cr + b[i] * sr), u: b.map((q, i) => q * cr - a[i] * sr) };
  };
  const camera = (t: number) => view(at(host.score, 'orbit', t), at(host.score, 'camera', t));
  const pick = (x: number, y: number, t: number): [number, number] => {
    const c = camera(t), a = (x * 2 - 1) * TEMPER_TAN * (wide / tall), b = (1 - y * 2) * TEMPER_TAN;
    const d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b);
    const k = (rise() - c.eye[2]) / d[2];
    return [c.eye[0] + d[0] * k, c.eye[1] + d[1] * k];
  };
  // A thin stroke cannot stand as high as a thick one: it would be all flank and no face.
  const flank = () => Math.min(rise() + 0.008, word!.stroke * 0.62);
  const rise = () => { const h = host.opts.relief * word!.em, most = word!.stroke * 0.62; return (h * most) / Math.hypot(h, most); };

  /** Camera distance and aim at which the word fills the frame and stays whole wherever the camera drifts to. */
  function frameWord() {
    const [bx, by, bw, bh] = word!.box, pad = TEMPER_PAD, tx = (TEMPER_TAN * wide) / tall, ty = TEMPER_TAN;
    aim = [0, 0];
    away = tall / 2 / TEMPER_TAN;
    for (let round = 0; round < 12; round++) {
      const seen = [1e9, -1e9, 1e9, -1e9];
      for (const orbit of [-1, 1]) {
        const c = view(orbit, 0.965);
        for (const x of [bx + pad, bx + bw - pad]) for (const y of [by + pad, by + bh - pad]) for (const z of [0, rise()]) {
          const d = [x - c.eye[0], y - c.eye[1], z - c.eye[2]], on = (a: number[]) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2], w = on(c.f);
          const sx = on(c.r) / w / tx, sy = on(c.u) / w / ty;
          seen[0] = Math.min(seen[0], sx); seen[1] = Math.max(seen[1], sx); seen[2] = Math.min(seen[2], sy); seen[3] = Math.max(seen[3], sy);
        }
      }
      aim[0] += ((seen[0] + seen[1]) / 2) * tx * away; aim[1] += ((seen[2] + seen[3]) / 2) * ty * away;
      away *= mix(1, Math.max((seen[1] - seen[0]) / 1.88, (seen[3] - seen[2]) / 1.84), 0.8);
    }
    const reach = [1e9, 1e9, -1e9, -1e9];
    for (const orbit of [-1, 1]) for (const a of [-1.03, 1.03]) for (const b of [-1.03, 1.03]) {
      const c = view(orbit, 1), d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a * tx + c.u[i] * b * ty), k = -c.eye[2] / Math.min(d[2], -0.2);
      const x = c.eye[0] + d[0] * k, y = c.eye[1] + d[1] * k;
      reach[0] = Math.min(reach[0], x); reach[1] = Math.min(reach[1], y); reach[2] = Math.max(reach[2], x); reach[3] = Math.max(reach[3], y);
    }
    land = [reach[0], reach[1], reach[2] - reach[0], reach[3] - reach[1]];
    landKey = '';
  }

  /** Hammer the slab: heights, slopes, scale and the lamp's shadows, worked out once. */
  function setLand() {
    const o = host.opts, W = word!, key = [o.light, o.forge, o.seed, g.canvas.height > 900].join();
    if (key === landKey) return;
    landKey = key;
    const fine = Math.min(1500 / Math.max(land[2], land[3]), (g.canvas.height > 900 ? 1.3 : 1.05) * Math.min(g.canvas.width, g.canvas.height));
    const w = Math.round(land[2] * fine), h = Math.round(land[3] * fine);
    [forge, relief, skin].forEach((q) => g.resize(q, w, h));
    gl.disable(gl.DEPTH_TEST);
    g.blend('off');
    g.begin(forge);
    hammer.use({ word: wordTex, box: [W.box[0], W.box[1], 1 / W.box[2], 1 / W.box[3]], land, make: [rise(), flank(), o.forge * 2, (o.seed % 97) + 1] });
    g.draw();
    [relief, skin].forEach((q, side) => {
      g.begin(q);
      reliefs.use({ forge, lamp: lampAt(1), pace: [1 / w, 1 / h, 1 / land[2], 1 / land[3]], side, reach: rise() * 1.6 + 0.012 });
      g.draw();
    });
  }
  const lampAt = (level: number) => {
    const [lx, ly] = temperTurn(host.opts.light), low = 0.34, len = Math.hypot(1, low);
    return [lx / len, ly / len, low / len, level];
  };

  function setWord() {
    const o = host.opts, short = Math.min(host.width, host.height);
    wide = host.width / short;
    tall = host.height / short;
    const cellSize = Math.max(1 / 76, Math.sqrt((wide * 1.2 * tall * 1.2) / 11500));
    const nx = Math.ceil((wide * 1.2) / cellSize), ny = Math.ceil((tall * 1.2) / cellSize);
    grid = { nx, ny, cell: cellSize, x0: (-nx * cellSize) / 2, y0: (-ny * cellSize) / 2 };
    word = temperWord(o.text, o.font, wide, tall, { width: wide * 0.96, height: tall * 0.96 }, grid);
    frameWord();
    fill(wordTex, word.field.width, word.field.height, word.field.data);
    letters = new Float32Array(nx * ny * 4);
    plates = new Float32Array(nx * ny * 4);
    wordKey = `${wordKey.length > 40 ? '' : wordKey}.${nx}${ny}`; // anything new: the plan of cracks and the heat depend on it
    simKey = cellKey = '';
  }

  /** How the scale will break: seeds, when each flake cracks, and when it lets go. */
  function setCells() {
    const o = host.opts, s = host.score, W = word!;
    const key = JSON.stringify([o.flake, o.seed, o.quench, s.tracks.jet, wordKey]);
    if (key === cellKey) return;
    cellKey = key;
    const way = temperTurn(o.quench);
    // The line comes from outside the frame and leaves it.
    const ends = [-1, 1].flatMap((a) => [-1, 1].map((b) => (a * wide * way[0] + b * tall * way[1]) / 2));
    jetSpan = [Math.min(...ends) - 0.12, Math.max(...ends) + 0.12];
    const size = Math.max(o.flake * W.em, 0.045, Math.sqrt((W.box[2] * W.box[3]) / 2600));
    const nx = Math.ceil(W.box[2] / size) + 1, ny = Math.ceil(W.box[3] / size) + 1;
    const seeds = new Float32Array(nx * ny * 4), state = new Float32Array(nx * ny * 4);
    const passes = (d: number) => {
      const keys = s.tracks.jet.keys;
      let a = keys[0].t, b = keys[keys.length - 1].t;
      for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (mix(jetSpan[0], jetSpan[1], at(s, 'jet', m)) < d) a = m; else b = m; }
      return b;
    };
    shed = [];
    span = [1e9, 0];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = (j * nx + i) * 4, r = [0, 1, 2, 3, 4, 5, 6].map((k) => hash(i + 1, j + 1, o.seed * 7 + k));
      // A third of them stay out: flakes come in all sizes.
      const out = r[6] < 0.32 ? 60 : 0;
      seeds[a] = 0.06 + 0.88 * r[0] + out;
      seeds[a + 1] = 0.06 + 0.88 * r[1];
      if (out) continue;
      const x = W.box[0] + (i + seeds[a]) * size, y = W.box[1] + (j + seeds[a + 1]) * size;
      const when = passes(x * way[0] + y * way[1]);
      // Neighbours go together: where the water took hold first, the strain is largest.
      const late = 1 - temperPatch(x * 0.55 + 3, y * 0.55, o.seed + 5);
      const crack = when + 0.05 + 0.20 * r[2], free = when + 0.20 + 0.62 * late + 0.34 * r[3] * r[3];
      state.set([crack, free, r[4] * 6.283, r[5]], a);
      const gx = Math.round((x - grid.x0) / grid.cell - 0.5), gy = Math.round((y - grid.y0) / grid.cell - 0.5);
      let on = 0;
      const reach = Math.ceil((size * 1.2) / grid.cell);
      for (let q = -reach; q <= reach; q++) for (let p = -reach; p <= reach; p++) on = Math.max(on, W.cover[(gy + q) * grid.nx + gx + p] ?? 0);
      if (on > 0.05) shed.push({ x, y, i, j, size, free, r });
      span = [Math.min(span[0], crack), Math.max(span[1], free)];
    }
    fill(seedTex, nx, ny, seeds, true);
    fill(stateTex, nx, ny, state, true);
    const W1 = Math.round(W.field.width * 0.9), H1 = Math.round(W.field.height * 0.9);
    g.resize(cell, W1, H1);
    gl.disable(gl.DEPTH_TEST);
    g.blend('off');
    g.begin(cell);
    breakUp.use({ seeds: seedTex, box: W.box, cells: [nx, ny, size, 0] });
    g.draw();
  }

  function setHeat() {
    const o = host.opts, s = host.score;
    const key = JSON.stringify([wordKey, o.heat, o.conduct, o.quench, o.seed, s.tracks, s.hold]);
    if (key === simKey && sim) return;
    simKey = key;
    const last = span[1];
    const start = word!.box[0] - 0.05, goes = word!.box[2] + 0.55;
    const none = s.tracks.front.keys[0].t;
    if (exposed !== o.heat) { exposed = o.heat; fill(ramp, 256, 2, temperRamp((o.heat + 273) / 1000)); }
    sim = new Sim(temperHeat({
      grid, word: word!, peak: (o.heat + 273) / 1000, conduct: o.conduct, seed: o.seed, way: temperTurn(o.quench), hand: pick,
      cue: (t) => ({
        heat: (i) => at(s, 'heat', t, i * Math.min(1, 6 / word!.units)),
        jet: at(s, 'jet', t) > 0 ? mix(jetSpan[0], jetSpan[1], at(s, 'jet', t)) + Math.max(0, t - s.tracks.jet.keys[s.tracks.jet.keys.length - 1].t) * 9 : -99,
        // A visitor's take goes on past the hold: then the front stays where it is.
        front: t > none && leaving ? start + goes * at(s, 'front', t) : -99,
        bank: s.tracks.heat.keys[0].v,
        bare: t > last + 0.3,
      }),
    }), host.input);
  }
  let leaving = true;

  function pose(q: TemperState) {
    const n = grid.nx * grid.ny, c = word!.cover;
    for (let i = 0, a = 0; i < n; i++, a += 4) {
      const w = c[i] < 0.02 ? 0 : c[i];
      letters[a] = q.skin[i] * w; letters[a + 1] = q.core[i] * w; letters[a + 2] = q.oxide[i] * w; letters[a + 3] = w;
      plates[a] = q.plate[i]; plates[a + 1] = q.wet[i];
    }
    fill(letterTex, grid.nx, grid.ny, letters);
    fill(plateTex, grid.nx, grid.ny, plates);
  }

  /** Flakes that have let go and have not left the picture yet. */
  function airborne(t: number): number {
    let n = 0;
    const up = rise();
    for (const f of shed) {
      const age = t - f.free;
      if (age <= 0 || age > 1.2 || n >= TEMPER_AIR) continue;
      const [, , , , , a, b] = f.r;
      const lift = 0.35 + 0.5 * a, vx = (f.r[0] - 0.5) * 0.35;
      const x = f.x + vx * age, y = f.y + 0.10 * a * age - 2.6 * age * age, z = up + 0.004 + lift * 0.45 * age * Math.exp(-age * 1.5);
      if (y < land[1] - f.size) continue;
      const vy = 0.10 * a - 5.2 * age;
      // It peels from one side, then tumbles about that same axis.
      const spin = (5 + 13 * b) * age * (0.35 + 0.65 * smooth(0, 0.25, age)), dir = f.r[4] * 6.283, ca = Math.cos(dir), sa = Math.sin(dir), cs = Math.cos(spin);
      const squeeze = 1 / (Math.abs(cs) < 0.09 ? 0.09 * Math.sign(cs || 1) : cs);
      const own = 1.5 * (f.r[3] - 0.5) * age, co = Math.cos(own), so = Math.sin(own);
      const m = [ca * ca * squeeze + sa * sa, ca * sa * (squeeze - 1), ca * sa * (squeeze - 1), sa * sa * squeeze + ca * ca];
      const k = n * 4;
      air.place.set([x, y, z, f.size * 1.5], k);
      air.turn.set([m[0] * co - m[1] * so, m[0] * so + m[1] * co, m[2] * co - m[3] * so, m[2] * so + m[3] * co], k);
      const face = Math.sin(spin) * Math.sign(cs || 1);
      air.fly.set([vx, vy, ca * face, sa * face], k);
      air.who.set([f.x, f.y, f.i, f.j], k);
      n++;
    }
    if (n) (['place', 'turn', 'fly', 'who'] as const).forEach((name) => cards.update(name, air[name]));
    return n;
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!word || ['*', 'size', 'font', 'text', 'relief'].some((k) => changed.has(k))) setWord();
      return word!.units;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host, W = word!;
      setLand();
      setCells();
      setHeat();
      // Past the hold either the exit plays or a visitor's take goes on; they are different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold - 0.1); }
      pose(sim!.at(clock));

      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      /* temperatures drawn finer than they were computed, and their light, soft and softer */
      const gridSize = [grid.nx, grid.ny], fine = still ? 4 : 3;
      g.resize(field, grid.nx * fine, grid.ny * fine);
      g.begin(field);
      fields.use({ letters: letterTex, plate: plateTex, grid: gridSize });
      g.draw();
      g.resize(glow, grid.nx, grid.ny);
      g.begin(glow);
      glows.use({ letters: letterTex, plate: plateTex, ramp });
      g.draw();
      const soften = (src: Target, to: Target[], sigma: number, part: number) => {
        const w = Math.round(grid.nx * part), h = Math.round(grid.ny * part), k = sigma / 1.9;
        to.forEach((m) => g.resize(m, w, h));
        g.begin(to[1]); blur.use({ src, dir: [k / (grid.nx * grid.cell), 0] }); g.draw();
        g.begin(to[0]); blur.use({ src: to[1], dir: [0, k / (grid.ny * grid.cell)] }); g.draw();
      };
      soften(glow, near, 0.028, 1);
      soften(near[0], far, 0.11, 0.5);
      light.forEach((m, side) => {
        g.resize(m, grid.nx, grid.ny);
        g.begin(m);
        sum.use({ glowNear: near[0], glowFar: far[0], pace: [0.022 / (grid.nx * grid.cell), 0.022 / (grid.ny * grid.cell)], side });
        g.draw();
      });

      const cam = camera(t), base = view(0, 1).eye;
      const h = g.canvas.height;
      const blow = clock - s.tracks.jet.keys[0].t - 0.12;
      if (blow > 0 && blow < 1.2) cam.eye[1] += 0.006 * Math.exp(-blow * 7) * Math.sin(blow * 44);
      const lens = [(TEMPER_TAN * wide) / tall, TEMPER_TAN, (TEMPER_TAN * 2) / h, 0];
      const level = at(s, 'lamp', t), lamp = lampAt(level);
      const far1 = Math.max(wide * Math.abs(lamp[0]), tall * Math.abs(lamp[1])) * 0.75;
      const toEye = Math.hypot(base[0] - aim[0], base[1] - aim[1], base[2]);
      const card = [-(base[0] - aim[0]) / toEye - Math.sign(lamp[0] || 1) * 0.5 * at(s, 'sweep', t), -(base[1] - aim[1]) / toEye, level, level * 0.85];
      const way = temperTurn(o.quench), open = o.shutter / 360 / 24;
      const jetT = (q: number) => mix(jetSpan[0], jetSpan[1], at(s, 'jet', q));
      const line = jetT(t), jetKeys = s.tracks.jet.keys;
      const raining = t > jetKeys[0].t && t < jetKeys[jetKeys.length - 1].t + 0.35 ? 1 : 0;
      const boxes = { box: [W.box[0], W.box[1], 1 / W.box[2], 1 / W.box[3]], gridBox: [grid.x0, grid.y0, 1 / (grid.nx * grid.cell), 1 / (grid.ny * grid.cell)], landBox: [land[0], land[1], 1 / land[2], 1 / land[3]] };
      const see = { eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens };
      // Scale is a dark thing: a light colour is taken as a lighter scale, never as white paint.
      const own = linear(o.ground), tint = own.slice(0, 3).map((c) => c / (1 + 2.6 * (0.3 * own[0] + 0.6 * own[1] + 0.1 * own[2])));
      g.begin(null);
      paint.use({
        ...see, ...boxes, word: wordTex, cell, field, plateMap: plateTex, shed: light[0], shedFrom: light[1], relief, skin, scaleTile, steelTile, state: stateTex, ramp,
        lamp, stand: [lamp[0] * far1, lamp[1] * far1, 0, 2.6], card, jet: [way[0], way[1], line + Math.max(0, t - jetKeys[jetKeys.length - 1].t) * 4, Math.abs(jetT(t + open / 2) - jetT(t - open / 2))],
        tint, now: t, rise: rise(), wall: flank() * 0.55, radiate: o.glow, tempered: o.temper, spray: raining, stage: t < span[0] ? 0 : t > span[1] ? 2 : 1, cold: 0.05,
      });
      g.draw();
      const n = airborne(t);
      if (n) {
        g.blend('over');
        flakes.use({ ...see, box: boxes.box, landBox: boxes.landBox, skin, open, taps: still ? 6 : 2, cell, word: wordTex, scaleTile, lamp, tint, fall: [1, -lamp[0] / lamp[2], -lamp[1] / lamp[2]] });
        g.draw(cards, gl.TRIANGLES, n);
        flakes.use({ fall: [0, 0, 0], taps: still ? 8 : quality > 0.75 ? 5 : 4 });
        g.draw(cards, gl.TRIANGLES, n);
        g.blend('off');
      }
    },
    dispose: () => {
      [ramp, wordTex, letterTex, plateTex, stateTex, seedTex].forEach((x) => gl.deleteTexture(x.tex));
      g.dispose();
    },
  };
}

export const temper = define({
  id: 'temper',
  params: temperParams,
  score: temperScore,
  mount: temperMount,
  poster: 0.42,
  ratio: 0.5625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3.5,
  say: (o) => o.text,
});

