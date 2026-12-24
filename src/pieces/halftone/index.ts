import {
  GL, Sim, at, clamp, color, curves, define, linear, media, mediaKit, num, pick, quadVert, smooth,
  type Host, type Program, type Renderer, type Score, type Target, type Tex, type Values,
} from '../../core';
import { halftoneFelt } from './felt';
import { HALFTONE_DT, halftoneHand, type HalftoneHand } from './hand';
import { HALFTONE_LOOKS, HALFTONE_MOMENTS, halftoneDiveFrag, halftoneFilmsFrag, halftonePaperFrag, halftoneRestFrag, halftoneSplitFrag } from './shaders';

/**
 * Halftone: the lens falls into a printed picture until one dot of ink fills the stage, and comes back out of
 * that dot in another print. The way back happens on the spot: two films of dots turn against each other.
 */
const params = {
  from: media('', '前'),
  to: media('', '後'),
  wait: num(0.9, '開始前停留', { min: 0, max: 4, unit: '秒' }),
  x: num(0.6, '落點橫向', { min: 0, max: 1, hint: '鏡頭衝向畫面的哪裡；0 = 左緣' }),
  y: num(0.42, '落點縱向', { min: 0, max: 1, hint: '0 = 上緣' }),
  dots: num(74, '網點密度', { min: 30, max: 150, step: 1, hint: '畫面一邊排幾顆網點；越少越粗' }),
  shape: pick('round', '網點形狀', { round: '圓點', square: '方點', line: '平行線' }),
  angle: num(45, '網屏角度', { min: 0, max: 90, step: 1, unit: '°' }),
  inks: pick('process', '油墨', { process: '四色', black: '單黑', core: '單色，同紅點' }),
  core: color('#f0240a', '落點顏色', { hint: '鏡頭穿過的那一顆' }),
  paper: color('#f4f4f2', '紙色'),
  gloss: num(0.7, '墨膜光澤', { min: 0, max: 1, hint: '0 = 粉面，1 = 未乾' }),
  focus: num(0.6, '景深', { min: 0, max: 1, hint: '0 = 全部清楚' }),
  twist: num(70, '旋轉', { min: -180, max: 180, step: 5, unit: '°', hint: '往下衝的一路轉多少' }),
};

function score(o: { wait: number }): Score {
  const w = o.wait, hit = w + 1.12, land = w + 2.3, hold = w + 4.1, end = hold + 1.6;
  return {
    tracks: {
      depth: { label: '深度', count: 1, keys: [
        { t: w, v: 0, e: [0.45, 0.1, 0.55, 0.9] }, { t: w + 0.52, v: 0.15, e: [0.62, 0.06, 0.5, 0.92] },
        { t: hit, v: 1, e: [0.5, 0.05, 0.6, 0.9] }, { t: hit + 0.58, v: 1.91, e: [0.16, 0.56, 0.4, 1] }, { t: land, v: 2 },
      ] },
      turn: { label: '旋轉', count: 1, keys: [
        { t: w + 0.05, v: 0, e: [0.6, 0, 0.7, 0.72] }, { t: hit, v: 1, e: [0.3, 0.3, 0.2, 1] }, { t: land, v: 2 },
      ] },
      tilt: { label: '鏡頭俯仰', unit: '°', count: 1, keys: [
        { t: w + 0.12, v: 0, e: [0.5, 0, 0.4, 1] }, { t: w + 0.78, v: 36, e: curves.swing }, { t: hit + 0.04, v: 14, e: curves.swing },
        { t: hit + 0.42, v: -30, e: [0.4, 0, 0.3, 1] }, { t: land, v: 0 },
      ] },
      settle: { label: '煞車回彈', unit: '%', count: 1, keys: [
        { t: land, v: 0, e: [0.2, 0.6, 0.5, 1] }, { t: land + 0.15, v: 2.4, e: [0.45, 0, 0.35, 1] }, { t: land + 0.56, v: 0 },
      ] },
      wave: { label: '墨面波紋', count: 1, keys: [{ t: hit - 0.05, v: 0, e: 'linear' }, { t: hit + 0.7, v: 1 }] },
      screen: { label: '網點浮現', count: 1, keys: [
        { t: hold, v: 0, e: [0.3, 0, 0.4, 1] }, { t: hold + 0.34, v: 1, e: 'linear' }, { t: end - 0.42, v: 1, e: [0.5, 0, 0.6, 1] }, { t: end, v: 0 },
      ] },
      slip: { label: '兩片夾角', unit: '°', count: 1, keys: [
        { t: hold + 0.16, v: 0, e: [0.5, 0, 0.5, 1] }, { t: hold + 0.6, v: 14, e: [0.42, 0, 0.4, 0.98] }, { t: end - 0.42, v: -0.7, e: curves.swing }, { t: end - 0.2, v: 0 },
      ] },
      swap: { label: '換片', count: 1, keys: [{ t: hold + 0.4, v: 0, e: [0.4, 0.2, 0.6, 0.8] }, { t: end - 0.44, v: 1 }] },
    },
    marks: [{ t: w, label: '靠近' }, { t: hit, label: '觸墨' }, { t: land, label: '煞住' }, { t: end - 0.4, label: '對準' }],
    hold,
    end,
  };
}

const HALFTONE_SHAPES = { round: 0, square: 1, line: 2 } as const;
const HALFTONE_CORE = 0.44;       // radius of the dot that is dived into, in cells of the first picture
const HALFTONE_FINER = 0.82;     // the second print has the finer screen
const HALFTONE_FAR = 2.1;        // distance of the lens in stage heights, about 75 mm

interface HalftonePicture { tex: Tex; version: number; split: string; seps: Target }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const rest = g.program(quadVert, halftoneRestFrag);
  const split = g.program(quadVert, halftoneSplitFrag);
  /* One pair of programs for each shape of dot, made when it is first asked for. */
  const shapes = new Map<number, { dive: Program; films: Program }>();
  const screen = () => {
    const k = HALFTONE_SHAPES[host.opts.shape as keyof typeof HALFTONE_SHAPES];
    if (!shapes.has(k)) shapes.set(k, { dive: g.program(quadVert, halftoneDiveFrag(k)), films: g.program(quadVert, halftoneFilmsFrag(k)) });
    return shapes.get(k)!;
  };
  screen();
  const bake = g.program(quadVert, halftonePaperFrag);
  const raw = g.texture(halftoneFelt(1024), { mipmap: true, repeat: true });
  const felt = g.target(1024, 1024);
  let baked = false;
  const shown = new Map<string, HalftonePicture>();

  /* The camera at the borders between the moments of one exposure, everything else in the middle of each. */
  const lens = new Float32Array(9 * (HALFTONE_MOMENTS + 1)), home = new Float32Array(2 * (HALFTONE_MOMENTS + 1));
  const seen = new Float32Array(2 * HALFTONE_MOMENTS), lie = new Float32Array(HALFTONE_MOMENTS);
  const [world, plane] = [0, 1].map(() => new Float32Array(4 * HALFTONE_MOMENTS));

  let hand: ReturnType<typeof halftoneHand> | null = null;
  let sim: Sim<HalftoneHand> | null = null;
  let simFor = '';
  let exiting = false;

  const pitch = () => Math.max(3, Math.sqrt(host.width * host.height) / host.opts.dots);

  /** The picture as a texture, and separated into inks at two readings per dot. */
  function picture(key: 'from' | 'to', cell: number): HalftonePicture {
    const plate = host.plate(key);
    let s = shown.get(key);
    if (!s) {
      s = { tex: g.texture(plate.canvas, { mipmap: true }), version: plate.version, split: '', seps: g.target(8, 8) };
      shown.set(key, s);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    } else if (s.version !== plate.version) {
      gl.bindTexture(gl.TEXTURE_2D, s.tex.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, plate.canvas);
      gl.generateMipmap(gl.TEXTURE_2D);
      s.version = plate.version;
      s.tex.width = plate.canvas.width;
      s.tex.height = plate.canvas.height;
    }
    const sign = `${s.version} ${cell} ${host.opts.inks}`;
    if (s.split !== sign) {
      s.split = sign;
      g.resize(s.seps, Math.max(4, Math.ceil((host.width / cell) * 2)), Math.max(4, Math.ceil((host.height / cell) * 2)));
      g.begin(s.seps);
      const reach = [(cell / host.width) * 0.3, (cell / host.height) * 0.3];
      split.use({ pic: s.tex, reach, lod: Math.max(0, Math.log2(reach[0] * s.tex.width)), single: host.opts.inks === 'process' ? 0 : 1 });
      g.draw();
    }
    return s;
  }

  /** The hand, or the plain clock while nobody has touched it. */
  function moment(t: number, clock: number): { s: number; rate: number; x: number; y: number; exit: boolean } {
    const o = host.opts;
    if (!host.input.touches.length) return { s: t, rate: 1, x: o.x, y: o.y, exit: true };
    const sign = JSON.stringify([host.score, o.x, o.y, o.exit, host.width / host.height]);
    if (!sim || sign !== simFor) {
      simFor = sign;
      hand = halftoneHand(host.score, () => [host.width, host.height], () => host.opts.exit);
      const h = hand;
      sim = new Sim<HalftoneHand>({ dt: HALFTONE_DT, every: 60, init: () => h.init(o.x, o.y), advance: h.advance, clone: (s) => ({ ...s }) }, host.input);
    }
    const h = sim.at(clock);
    const lead = clock - Math.floor(clock / HALFTONE_DT + 1e-6) * HALFTONE_DT;
    return { s: h.held ? h.s : Math.max(0, h.s + h.rate * lead * Number(h.s < host.score.hold)), rate: h.rate, x: h.tx, y: h.ty, exit: h.s > host.score.hold };
  }

  /** One instant of the dive, written into the uniform arrays at slot i: the camera at a border, or what the paper is like. */
  function instant(i: number, s: number, x: number, y: number, border: boolean) {
    const o = host.opts, k = host.score, W = host.width, H = host.height;
    const depth = clamp(at(k, 'depth', s), 0, 2);
    const near = 1 - Math.abs(1 - depth);
    const second = depth > 1;
    const p = pitch(), cell = second ? p * HALFTONE_FINER : p;
    const deepest = Math.log((Math.hypot(W, H) * 0.5 * 1.36) / (HALFTONE_CORE * p));
    const log = deepest * near + Math.log(1 + at(k, 'settle', s) / 100);
    const scale = Math.exp(log);
    const twist = (o.twist * Math.PI) / 180;
    const turn = at(k, 'turn', s);
    const th = twist * (second ? turn - 2 : turn);
    const ph = (at(k, 'tilt', s) * Math.PI) / 180 * smooth(0, 0.16, near);
    // The dot drifts to the middle once the picture is large enough to be moved.
    const middle = smooth(0.16, 0.8, near);
    const ax = W * (x + (0.5 - x) * middle), ay = H * (y + (0.5 - y) * middle);
    /* Paper to lens: turn, tilt about an axis across the stage, move away; then the inverse of that projection. */
    const lean = 0.42;
    const [ct, st, cp, sp, cl, sl] = [Math.cos(th), Math.sin(th), Math.cos(ph), Math.sin(ph), Math.cos(lean), Math.sin(lean)];
    const tiltM = [cl * cl + sl * sl * cp, cl * sl * (1 - cp), cl * sl * (1 - cp), sl * sl + cl * cl * cp, -sl * sp, cl * sp];
    const r11 = tiltM[0] * ct + tiltM[1] * st, r12 = -tiltM[0] * st + tiltM[1] * ct;
    const r21 = tiltM[2] * ct + tiltM[3] * st, r22 = -tiltM[2] * st + tiltM[3] * ct;
    const r31 = tiltM[4] * ct + tiltM[5] * st, r32 = -tiltM[4] * st + tiltM[5] * ct;
    const f = H * HALFTONE_FAR;
    const a = scale * r11, b = scale * r12, c = scale * r21, d = scale * r22, e = (scale * r31) / f, h = (scale * r32) / f;
    const det = a * d - b * c;
    if (border) {
      // [a b 0; c d 0; e h 1] inverted, stored by columns
      lens.set([d / det, -c / det, (c * h - d * e) / det, -b / det, a / det, (b * e - a * h) / det, 0, 0, 1], i * 9);
      home.set([ax, ay], i * 2);
      return { log, th };
    }
    seen.set([smooth(0.015, 0.75, log), smooth(1.2, 3.6, log)], i * 2);
    const red = second ? HALFTONE_CORE / HALFTONE_FINER + (0.40 - HALFTONE_CORE / HALFTONE_FINER) * smooth(0.96, 0.7, near) : 0.30 + (HALFTONE_CORE - 0.30) * smooth(0.02, 0.3, near);
    world.set([second ? 1 : 0, cell, red, smooth(1.0, 2.6, log)], i * 4);
    lie[i] = second ? -2 * twist : 0;
    const normal = [sl * sp, -cl * sp];
    plane.set([normal[0], normal[1], 0, at(k, 'wave', s)], i * 4);
    return { log, th };
  }

  return {
    layout: () => (screen(), 1),
    onInput: (t) => sim?.forget(t),
    grab: () => !exiting,
    draw({ t, clock, still }) {
      const { opts: o, score: s } = host;
      const now = moment(t, clock);
      exiting = now.exit && now.s > s.hold;
      g.blend('off');
      if (!baked) {
        baked = true;
        g.begin(felt);
        bake.use({ felt: raw, texel: 1.5 / 1024 });
        g.draw();
        gl.bindTexture(gl.TEXTURE_2D, felt.tex);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);
      }
      const p = pitch();
      const A = picture('from', p), B = picture('to', p * HALFTONE_FINER);
      const shared = {
        picA: A.tex, picB: B.tex, sepA: A.seps, sepB: B.seps, stage: [host.width, host.height], spot: [now.x * host.width, now.y * host.height],
        pixel: g.canvas.width / host.width, angle: (o.angle * Math.PI) / 180,
        core: linear(o.core).slice(0, 3), paper: linear(o.paper).slice(0, 3), single: o.inks === 'process' ? 0 : o.inks === 'black' ? 1 : 2,
      };
      if (now.exit && now.s > s.hold) {
        const print = at(s, 'screen', now.s);
        g.begin(null);
        if (print <= 0) { rest.use({ pic: at(s, 'swap', now.s) < 0.5 ? B.tex : A.tex }); return g.draw(); }
        screen().films.use({
          ...shared, pitch: Math.max(p * 1.5, 9), print, slip: (at(s, 'slip', now.s) * Math.PI) / 180, swap: at(s, 'swap', now.s),
          sweep: ((Math.abs(at(s, 'slip', now.s + 0.01) - at(s, 'slip', now.s - 0.01)) / 0.02) * Math.PI) / 180 / 48,
        });
        return g.draw();
      }
      const { log } = instant(0, now.s, now.x, now.y, false);
      const second = world[0] > 0.5;
      g.begin(null);
      if (Math.abs(log) < 1e-5 && Math.abs(at(s, 'turn', now.s) - (second ? 2 : 0)) < 1e-5) { rest.use({ pic: second ? B.tex : A.tex }); return g.draw(); }
      /* A 180° film shutter. The shader draws every place out along its way; only a way that bends asks for more than one moment. */
      const open = (now.rate || 0) / 48;
      // Behind the red dot the other picture begins: an exposure stays on its own side.
      const side = (t: number) => { const d = at(s, 'depth', t); return second === d > 1 ? t : now.s; };
      const from = side(now.s - open / 2), to = side(now.s + open / 2);
      const a = instant(0, from, now.x, now.y, true), b = instant(1, to, now.x, now.y, true);
      const bend = Math.hypot(b.log - a.log, b.th - a.th) * Math.sqrt(Math.hypot(host.width, host.height));
      const n = Math.round(clamp(bend / (still ? 1.5 : 14) + 0.6, 1, still ? HALFTONE_MOMENTS : 2));
      for (let i = 0; i <= n; i++) {
        instant(i, from + ((to - from) * i) / n, now.x, now.y, true);
        if (i < n) instant(i, from + ((to - from) * (i + 0.5)) / n, now.x, now.y, false);
      }
      screen().dive.use({ ...shared, felt, moments: n, looks: still ? HALFTONE_LOOKS : 3, lens, home, seen, lie, world, plane, pitch0: p, focus: o.focus, gloss: o.gloss, rough: 1 });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

export const halftone = define({
  id: 'halftone',
  params,
  media: mediaKit,
  score,
  mount,
  poster: 0.22,
  ratio: 0.64,
  interactive: 'press',
  settle: 5.6,
  say: () => '畫面放大成一顆顆網點，穿過其中一顆，換成另一張畫面。',
});
