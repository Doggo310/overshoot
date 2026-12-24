import {
  GL, Sim, at, clamp, color, curves, define, font, linear, num, quadVert, text,
  type Host, type Mesh, type Renderer, type Score, type Values,
} from '../../core';
import { SEQUIN_ARM, SEQUIN_DT, SEQUIN_R, sequinField, sequinWorld, type SequinField, type SequinState } from './field';
import { sequinAddFrag, sequinFrag, sequinOutFrag, sequinPanelFrag, sequinPanelVert, sequinVert } from './shaders';

/**
 * Sequin: thousands of discs on rods in front of a red panel, black on one side, polished on the other. One stroke
 * turns the whole wall over; the stroke back leaves a word, because its discs are hung tighter. Then a draught from below.
 * Every disc is a hinge with its own weight; every reflection is looked up in the same studio.
 */
const params = {
  text: text('FLIP', '文字', { max: 40, multiline: true, hint: '可換行；直幅時拉丁字會轉成直排' }),
  font: font('900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  size: num(1, '亮片大小', { min: 0.6, max: 2, step: 0.05, unit: '×', hint: '筆畫太細時會自動縮小，字才認得出來' }),
  face: color('#e9e9e6', '亮面顏色'),
  back: color('#0a0a0a', '暗面顏色'),
  panel: color('#f0240a', '底板顏色', { hint: '只在亮片掀起時看得到' }),
  polish: num(0.85, '拋光', { min: 0, max: 1, hint: '1 = 鏡面，0 = 霧面' }),
  disorder: num(0.7, '參差', { min: 0, max: 1, hint: '每片歪斜的程度；越高越閃，越低越像一整面鏡子' }),
  weight: num(1, '重量', { min: 0.4, max: 2.5, step: 0.05, unit: '×', hint: '輕的翻得快，重的慢' }),
  bounce: num(0.45, '碰撞回彈', { min: 0, max: 0.8, hint: '翻到底之後還會跳幾下' }),
  nap: num(60, '鱗片方向', { min: 30, max: 150, step: 1, unit: '°', hint: '翻面時朝哪邊；90 = 由下往上' }),
  light: num(0, '燈位', { min: -1, max: 1, hint: '左右移動棚燈，反射跟著走' }),
  breath: num(0.5, '布面起伏', { min: 0, max: 1.5 }),
};

function score(): Score {
  const go = 0.78, up = go + 0.46, back = 1.92, word = back + 0.44, hold = 5.05, rise = hold + 0.1, fall = rise + 0.62, end = hold + 1.6;
  return {
    tracks: {
      up: { label: '第一撫', count: 1, keys: [
        { t: 0, v: 0.34, e: [0.4, 0, 0.6, 1] }, { t: 0.48, v: 0.385, e: [0.4, 0, 0.6, 1] }, { t: go, v: 0.30, e: [0.5, 0.05, 0.6, 0.9] }, { t: up, v: 1.16 },
      ] },
      down: { label: '第二撫', count: 1, keys: [{ t: back, v: -0.12, e: [0.45, 0.1, 0.55, 0.9] }, { t: word, v: 1.16 }] },
      gust: { label: '下方來風', count: 1, keys: [
        { t: rise, v: 0, e: [0.2, 0.6, 0.4, 1] }, { t: rise + 0.16, v: 1, e: 'linear' }, { t: fall - 0.12, v: 0.8, e: curves.swing }, { t: fall, v: 0 },
      ] },
      home: { label: '歸位', count: 1, keys: [{ t: fall - 0.1, v: 0, e: 'linear' }, { t: end - 0.12, v: 0.9, e: 'linear' }, { t: end - 0.03, v: 1 }] },
      lamp: { label: '主燈移動', count: 1, keys: [
        { t: 0, v: 0.2, e: curves.swing }, { t: go + 0.3, v: -0.4, e: curves.swing }, { t: word + 0.1, v: 1, e: [0.3, 0.1, 0.6, 1] }, { t: hold, v: -0.75, e: curves.swing }, { t: end, v: 0.2 },
      ] },
      strip: { label: '條燈掃過', count: 1, keys: [
        { t: 0, v: -0.8, e: [0.3, 0.3, 0.6, 1] }, { t: up + 0.1, v: 1.7, e: curves.swing }, { t: back + 0.2, v: 3.2, e: 'hold' }, { t: rise + 0.36, v: -3, e: [0.2, 0.5, 0.6, 0.75] }, { t: end, v: -0.8 },
      ] },
      camera: { label: '鏡頭距離', count: 1, keys: [
        { t: 0, v: 0.955, e: curves.swing }, { t: up + 0.25, v: 0.985, e: 'linear' }, { t: back, v: 0.985, e: curves.snap }, { t: word + 0.5, v: 1, e: 'linear' }, { t: hold, v: 0.985, e: curves.swing }, { t: end, v: 0.955 },
      ] },
      orbit: { label: '鏡頭側移', count: 1, keys: [{ t: 0, v: -0.6, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: -0.6 }] },
    },
    marks: [{ t: go, label: '翻亮' }, { t: back, label: '撫回' }, { t: word + 0.12, label: '成字' }, { t: rise, label: '起風' }, { t: fall, label: '落下' }],
    hold,
    end,
  };
}

const SEQUIN_TAN = Math.tan((13 * Math.PI) / 180);
const SEQUIN_THICK = 0.055;
const sequinSlots = ['ring', 'seat'] as const;

interface SequinCamera { eye: number[]; r: number[]; u: number[]; f: number[]; far: number }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const discs = g.program(sequinVert, sequinFrag);
  const panel = g.program(sequinPanelVert, sequinPanelFrag);
  const add = g.program(quadVert, sequinAddFrag);
  const out = g.program(quadVert, sequinOutFrag);
  const frame = g.target(4, 4), sum = g.target(4, 4, { float: true });
  const grid = { tex: gl.createTexture()!, width: 1, height: 1 };

  /* Multisampled stage. */
  const stage = gl.createFramebuffer()!, stageColor = gl.createRenderbuffer()!, stageDepth = gl.createRenderbuffer()!;
  const most = Math.min(4, (gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES) as Int32Array | null)?.[0] ?? 0);
  let stageKey = '';
  const sizeStage = (w: number, h: number, samples: number) => {
    const key = `${w} ${h} ${samples}`;
    if (key === stageKey) return;
    stageKey = key;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, stageDepth);
  };


  let field!: SequinField;
  let mesh: Mesh | null = null;
  let cells = new Float32Array(0);
  let world: ReturnType<typeof sequinWorld> | null = null;
  let sim: Sim<SequinState> | null = null;
  let simKey = '', built = 0;

  const camera = (t: number): SequinCamera => {
    const s = host.score;
    const far = (field.tall / 2 / SEQUIN_TAN) * at(s, 'camera', t);
    const yaw = 0.075 * at(s, 'orbit', t), pitch = 0.05;
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const f = [-sy * cp, sp, -cy * cp];
    return { eye: [-f[0] * far, -f[1] * far, -f[2] * far], f, r: [cy, 0, -sy], u: [sy * sp, cp, cy * sp], far };
  };
  const pick = (x: number, y: number, t: number): [number, number] => {
    const c = camera(t);
    const a = (x * 2 - 1) * SEQUIN_TAN * (field.wide / field.tall), b = (1 - y * 2) * SEQUIN_TAN;
    const d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b), k = -c.eye[2] / d[2];
    return [c.eye[0] + d[0] * k, c.eye[1] + d[1] * k];
  };

  function build() {
    const o = host.opts;
    field = sequinField(o.text, o.font, host.width, host.height, o.size, o.nap);
    built++;
    const n = field.count;
    let q = o.seed * 7919;
    const next = () => { q = (Math.imul(q, 1103515245) + 12345) & 0x7fffffff; return q / 0x7fffffff; };
    tilt = Float32Array.from({ length: n * 2 }, (_, i) => (i & 1 ? next() : (next() + next() + next() - 1.5) / 1.5));
    // Three corners of its own for every disc, around its circle: instancing is slow when the instances are this small.
    const ring = new Float32Array(n * 12), index = new Uint16Array(n * 3);
    for (let i = 0; i < n; i++) {
      const c = field.cell[i] % field.cols, r = Math.floor(field.cell[i] / field.cols);
      ring.set([-1.7321, -1, c, r, 1.7321, -1, c, r, 0, 2, c, r], i * 12);
      index.set([0, 1, 2].map((k) => k + i * 3), i * 3);
    }
    mesh?.dispose();
    mesh = g.mesh({ ring: { size: 4, data: ring }, seat: { size: 4, data: seats() } }, sequinSlots, index);
    cells = new Float32Array(field.cols * field.rows * 4).map((_, i) => (i % 4 ? 0 : 1));
    grid.width = field.cols; grid.height = field.rows;
    gl.bindTexture(gl.TEXTURE_2D, grid.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, field.cols, field.rows, 0, gl.RGBA, gl.FLOAT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  }
  let tilt = new Float32Array(0);
  /** Hinge of every disc, and how crooked it hangs there. */
  const seats = () => {
    const out = new Float32Array(field.count * 12);
    for (let i = 0; i < field.count; i++) for (let k = 0; k < 3; k++) out.set([field.x[i], field.y[i], tilt[i * 2] * 0.2 * host.opts.disorder, tilt[i * 2 + 1]], (i * 3 + k) * 4);
    return out;
  };

  function wake() {
    const o = host.opts, s = host.score;
    const key = JSON.stringify([built, o.weight, o.bounce, o.disorder, o.seed, s.hold, s.tracks]);
    if (key === simKey) return;
    simKey = key;
    world = sequinWorld(field, o, (t) => ({ up: at(s, 'up', t), down: at(s, 'down', t), gust: leaving || t <= s.hold ? at(s, 'gust', t) : 0, home: leaving ? at(s, 'home', t) : 0 }), (x, y, t) => pick(x, y, leaving ? t : Math.min(t, s.hold)));
    sim = new Sim<SequinState>({ dt: SEQUIN_DT, every: 60, ...world }, host.input);
  }
  let leaving = true; // the exit plays, not a visitor's take

  /** Angles to buffers. Returns the longest way a disc travels while the shutter is open, in units. */
  function pose(s: SequinState, lead: number, open: number) {
    const { count, near, cell } = field;
    let fast = 0;
    for (let i = 0; i < count; i++) {
      let a = clamp(s.a[i] + s.v[i] * lead, 0.03, 3.1116);
      // Along the upper edge of a letter two rows lie on the same spot: the turned one comes to rest on top of the other.
      const up = i * 4, away = Math.cos(a);
      if (away > 0) a -= 0.3 * away * away * Math.max(0, -Math.cos(Math.max(s.a[near[up + 2]], s.a[near[up + 3]])));
      else a -= 0.13 * away * away * Math.max(0, Math.cos(Math.min(s.a[near[up]], s.a[near[up + 1]])));
      const sine = Math.sin(a), run = Math.abs(s.v[i]) * open * (SEQUIN_ARM + SEQUIN_R * 0.6) * (0.35 + 0.65 * sine);
      if (run > fast) fast = run;
      const c = cell[i] * 4;
      cells[c] = Math.cos(a); cells[c + 1] = sine; cells[c + 2] = run; cells[c + 3] = s.v[i];
    }
    gl.bindTexture(gl.TEXTURE_2D, grid.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, field.cols, field.rows, gl.RGBA, gl.FLOAT, cells);
    return fast;
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (['*', 'size', 'font', 'text', 'nap', 'seed'].some((k) => changed.has(k))) build();
      else if (changed.has('disorder')) mesh!.update('seat', seats());
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; simKey = ''; }
      wake();
      const state = sim!.at(clock);
      const lead = clock - Math.floor(clock / SEQUIN_DT + 1e-6) * SEQUIN_DT;
      const open = 0.5 / 24;
      const fast = pose(state, lead, open);
      const cam = camera(t);
      const W = g.canvas.width, H = g.canvas.height;
      const hx = field.wide / 2, hy = field.tall / 2;
      const px = field.tall / H;
      const lens = [hy / hx / SEQUIN_TAN, 1 / SEQUIN_TAN, Math.max(SEQUIN_THICK, 0.7 * px)];
      const { nap, axis } = field;

      /* The studio: a large cloth lamp low in front for the bright side, a strip above for the dark side, a narrow one beside. */
      const slide = at(s, 'lamp', t), side = o.light;
      const wx = Math.min(1.35, hy / hx + 0.35); // on a tall stage the lamps are wide compared to the wall
      const turnPhase = (2 * Math.PI * clock) / s.end;
      const K = [-0.36, 0.42, 0.83];
      const shared = {
        eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens, nap, axis, half_: [hx, hy],
        sway: [turnPhase + 0.6, 2.1 - turnPhase, 2 * turnPhase + 4, o.breath],
        dent: [state.hx, state.hy, 0.5 * state.press, Math.min(hx, hy) * 0.3],
        lampA: [(-0.82 + 0.5 * side + 0.45 * slide) * wx, -0.86, 1.95 * wx, 1.95],
        lampB: [(at(s, 'strip', t) + 0.4 * side + 0.35 * Math.max(0, hy / hx - 0.5)) * wx, 1.9, 0.2 * wx, 1.7],
        lampC: [(1.62 + 0.5 * side + 0.1 * slide) * wx, -1.0, 0.16 * wx, 3.0],
        bulb: [(-0.1 + 0.5 * side + 0.9 * slide) * wx, -0.35, 0.10, 45],
        power: [1.32, 6.5, 1.5, 3.0],
        panel: linear(o.panel).slice(0, 3), metal: linear(o.face).slice(0, 3), dark: linear(o.back).slice(0, 3),
        toLight: [K[0] * axis[0] + K[1] * axis[1], K[0] * nap[0] + K[1] * nap[1], K[2]],
        finish: [0.11, 0.012 + 0.30 * (1 - o.polish) * (1 - o.polish), px, 0.55],
        grid, where: [field.cols, field.rows, field.col0, field.row0], texel: [1 / W, 1 / H], depth: [cam.far * 0.8, cam.far * 1.25], lag: 0, hard: 0,
      };
      const n = still && fast / px > 0.8 ? Math.round(clamp((fast / px) * 0.9, 3, quality > 0.8 ? 8 : 4)) : 1;
      g.resize(frame, W, H);
      if (n > 1) { g.resize(sum, W, H); g.begin(sum); }
      // A machine that has fallen behind gets softened edges in place of multisampled ones.
      const samples = still || quality > 0.75 ? most : 0;
      sizeStage(W, H, samples);
      for (let i = 0; i < n; i++) {
        g.blend('off');
        gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
        gl.viewport(0, 0, W, H);
        gl.clearColor(0, 0, 0, 1);
        gl.clearDepth(1);
        gl.depthMask(true);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        shared.lag = n > 1 ? ((i + 0.5) / n - 0.5) * open : 0;
        shared.hard = samples ? 0 : 0.5;
        if (samples) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        discs.use(shared);
        g.draw(mesh!);
        gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        panel.use(shared);
        g.draw(mesh!);
        gl.disable(gl.DEPTH_TEST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, frame.fbo);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        if (n > 1) { g.begin(sum, null); g.blend('add'); add.use({ src: frame, weight: 1 / n }); g.draw(); g.blend('off'); }
      }
      g.begin(null);
      out.use({ ...shared, src: n > 1 ? sum : frame, coded: n > 1 ? 0 : 1, ease: n > 1 || samples ? 0 : 1, smear: n > 1 || fast / px < 0.8 ? 0 : 1 / px });
      g.draw();
    },
    dispose() {
      gl.deleteFramebuffer(stage);
      gl.deleteRenderbuffer(stageColor);
      gl.deleteRenderbuffer(stageDepth);
      gl.deleteTexture(grid.tex);
      g.dispose();
    },
  };
}

export const sequin = define({
  id: 'sequin',
  params,
  score,
  mount,
  poster: 0.72,
  ratio: 0.6,
  interactive: 'press',
  settle: 2.2,
  say: (o) => o.text.replace(/\s+/g, ' ').trim(),
});
