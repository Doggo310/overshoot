import {
  GL, Sim, at, clamp, color, curves, define, font, linear, mix, num, pick, quadVert, text,
  type Host, type Mesh, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { VACUUM_DT, VACUUM_FRAME, vacuumBed, vacuumWorld, type VacuumBed, type VacuumState, type VacuumWorld } from './skin';
import { vacuumCreaseFrag, vacuumEaseFrag, vacuumFrag, vacuumRiseFrag, vacuumShadeFrag, vacuumSlopeFrag, vacuumVert } from './shaders';

/**
 * Vacuum: a sheet of latex over a frame, heavy letters on the floor below it. The air is pumped out and the
 * skin takes their shape. Then the air is let back in.
 */
const vacuumParams = {
  text: text('PULL', '文字', { max: 40, multiline: true, hint: '可換行；直幅會自動疊成幾行' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  skin: color('#f0240a', '皮膜顏色'),
  finish: pick('latex', '材質', { latex: '乳膠', silicone: '矽膠', foil: '金屬箔' }),
  suction: num(1, '吸力', { min: 0.25, max: 1.6, unit: '×', hint: '低：跨過字縫；高：貼進每個轉角' }),
  swell: num(1, '鼓起', { min: 0, max: 1.6, unit: '×', hint: '退場時空氣把膜頂多高' }),
  bounce: num(0.55, '彈性', { min: 0, max: 1, hint: '膜抖多久才停' }),
  depth: num(1, '字的厚度', { min: 0.3, max: 1.3, unit: '×' }),
  round: num(0.4, '字的圓角', { min: 0, max: 1 }),
  folds: num(0.5, '拉扯皺褶', { min: 0, max: 1, hint: '低：只留最長的幾道；高：短的字縫也拉起來' }),
  gloss: num(0.92, '光澤', { min: 0, max: 1, hint: '低：燈影化開；高：看得見燈箱的邊' }),
  light: num(-24, '燈箱方向', { min: -90, max: 90, step: 1, unit: '°' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};
type VacuumOptions = Values<typeof vacuumParams>;

function vacuumScore(): Score {
  const gulp = 0.98, two = 1.78, three = 2.62, hold = 5.1, end = 7.5;
  return {
    tracks: {
      air: { label: '氣壓', count: 1, keys: [
        { t: 0, v: -0.02, e: curves.swing }, { t: 0.4, v: -0.03, e: curves.swing }, { t: gulp - 0.06, v: 0.3, e: [0.5, 0, 0.9, 0.5] },
        { t: gulp + 0.15, v: -0.2, e: 'linear' }, { t: two, v: -0.17, e: [0.4, 0, 0.6, 1] }, { t: two + 0.12, v: -0.46, e: 'linear' },
        { t: three, v: -0.4, e: [0.4, 0, 0.6, 1] }, { t: three + 0.14, v: -1, e: 'linear' }, { t: three + 1.2, v: -0.72, e: [0.4, 0, 0.6, 1] }, { t: three + 1.32, v: -1, e: 'linear' }, { t: hold, v: -0.8, e: [0.3, 0, 0.5, 1] },
        { t: hold + 0.3, v: 1, e: 'linear' }, { t: hold + 0.8, v: 0.9, e: curves.swing }, { t: hold + 1.55, v: -0.02 },
      ] },
      sweep: { label: '進氣', count: 1, keys: [{ t: hold, v: 0, e: [0.35, 0.1, 0.7, 0.9] }, { t: hold + 0.42, v: 1 }] },
      calm: { label: '歸位', count: 1, keys: [{ t: end - 0.6, v: 0, e: 'linear' }, { t: end - 0.02, v: 1 }] },
      lamp: { label: '燈位', count: 1, keys: [
        { t: 0, v: 0, e: [0.3, 0.3, 0.6, 1] }, { t: gulp, v: 0.22, e: 'linear' }, { t: three, v: 0.45, e: [0.2, 0.5, 0.6, 0.9] }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 },
      ] },
      camera: { label: '鏡頭推近', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: gulp, v: 0.1, e: curves.snap }, { t: gulp + 0.5, v: 0.5, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 },
      ] },
    },
    marks: [{ t: gulp, label: '抽氣' }, { t: two, label: '收緊' }, { t: three, label: '封死' }, { t: hold, label: '進氣' }],
    hold,
    end,
  };
}

/** Relaxation on the fine map: how far apart the neighbours are, round by round. */
const VACUUM_ROUNDS = [4, 3, 2, 3, 2, 1, 2, 1, 1, 1];
/** The last two rounds let the skin leave the letters by a hair: rubber cannot follow a contour from texel to texel. */
const VACUUM_LOOSE = 2;
const VACUUM_FAR = 3.1;                // distance of the camera

function vacuumMount(host: Host<VacuumOptions>): Renderer {
  const g = new GL(host.canvas(), { depth: true });
  const { gl } = g;
  const rise = g.program(quadVert, vacuumRiseFrag);
  const relax = g.program(quadVert, vacuumEaseFrag);
  const crimp = g.program(quadVert, vacuumCreaseFrag);
  const slope = g.program(quadVert, vacuumSlopeFrag);
  const look = g.program(quadVert, vacuumShadeFrag);
  const paint = g.program(vacuumVert, vacuumFrag);
  const pair = [0, 1].map(() => g.target(8, 8, { float: true }));
  const folds = g.target(8, 8, { float: true });
  const slopes = g.target(8, 8, { float: true });
  const shade = g.target(8, 8, { float: true });

  /* ---- multisampled stage for clean edges ---- */
  const stage = gl.createFramebuffer()!, stageColor = gl.createRenderbuffer()!, stageDepth = gl.createRenderbuffer()!;
  const offered = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES) as Int32Array | null;
  const finest = Math.min(4, offered?.[0] ?? 0);
  let stageKey = '';
  const sizeStage = (w: number, h: number) => {
    if (stageKey === `${w} ${h}`) return;
    stageKey = `${w} ${h}`;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, finest, gl.RGBA8, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, finest, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, stageDepth);
  };

  let bed: VacuumBed | null = null;
  let mesh: Mesh | null = null;
  let world: VacuumWorld | null = null;
  let sim: Sim<VacuumState> | null = null;
  let simKey = '', bedCount = 0, foldsFor = -1;
  let leaving = true;                  // the way out is being played, not a visitor's take
  const raw = (): Tex => ({ tex: gl.createTexture()!, width: 1, height: 1 });
  const bedTex = raw(), nodes = raw();
  let data = new Float32Array(0);
  const fill = (t: Tex, w: number, h: number, inner: number, format: number, type: number, d: ArrayBufferView | null, filter: number) => {
    t.width = w;
    t.height = h;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, d);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, filter);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  };

  function camera(t: number) {
    const { wide, tall } = bed!, s = host.score, push = at(s, 'camera', t);
    const tip = 0.21, yaw = 0.05 - 0.06 * push;
    const ct = Math.cos(tip), st = Math.sin(tip), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const back = [sy * ct, -st, cy * ct];
    const eye = [back[0] * VACUUM_FAR, back[1] * VACUUM_FAR, back[2] * VACUUM_FAR + VACUUM_FRAME * 0.6];
    const f = back.map((v) => -v), r = [cy, 0, -sy];
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const zoom = (VACUUM_FAR / (tall / 2)) * (1.0 + 0.025 * push);
    return { eye, f, r, u, lens: [(zoom * tall) / wide, zoom] };
  }
  const spot = (x: number, y: number, t: number): [number, number] => {
    const c = camera(t), a = (x * 2 - 1) / c.lens[0], b = (1 - y * 2) / c.lens[1];
    const d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b), k = (VACUUM_FRAME * 0.75 - c.eye[2]) / d[2];
    return [c.eye[0] + d[0] * k, c.eye[1] + d[1] * k];
  };

  function wake() {
    const o = host.opts, s = host.score;
    const key = JSON.stringify([bedCount, o.suction, o.swell, o.bounce, s.hold, s.end, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    const clip = (t: number) => (leaving ? t : Math.min(t, s.hold - 1e-3));
    world = vacuumWorld({
      bed: bed!, suck: 66 * o.suction, swell: 1.9 * o.swell, bounce: o.bounce,
      cue: (time) => {
        const t = clip(time);
        return { air: at(s, 'air', t), sweep: at(s, 'sweep', t), before: at(s, 'air', Math.min(t, s.hold)), calm: at(s, 'calm', t) };
      },
      pick: (x, y, t) => spot(x, y, clip(t)),
    });
    sim = new Sim<VacuumState>({ dt: VACUUM_DT, every: 15, init: world.init, clone: world.clone, advance: world.advance }, host.input);
    data = new Float32Array(bed!.nx * bed!.ny * 4);
  }

  function lay() {
    const o = host.opts;
    bed = vacuumBed(host.width, host.height, { text: o.text, font: o.font, depth: o.depth, round: o.round, folds: o.folds, seed: o.seed });
    bedCount++;
    const { fx, fy } = bed;
    fill(bedTex, fx, fy, gl.RG32F, gl.RG, gl.FLOAT, bed.fine, gl.NEAREST);
    for (const t of [...pair, slopes, folds]) g.resize(t, fx, fy);
    g.resize(shade, Math.ceil(fx / 1.5), Math.ceil(fy / 1.5));
    /* one square of the mesh to two and a half texels */
    const w = Math.round(fx / 2.5), h = Math.round(fy / 2.5);
    const spots = new Float32Array((w + 1) * (h + 1) * 2), index = new Uint32Array(w * h * 6);
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) { const k = (j * (w + 1) + i) * 2; spots[k] = i / w; spots[k + 1] = j / h; }
    let n = 0;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const a = j * (w + 1) + i, b = a + w + 1;
      index[n++] = a; index[n++] = a + 1; index[n++] = b; index[n++] = a + 1; index[n++] = b + 1; index[n++] = b;
    }
    mesh?.dispose();
    mesh = g.mesh({ at: { size: 2, data: spots } }, ['at'], index);
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!bed || ['*', 'size', 'font', 'text', 'seed', 'depth', 'round', 'folds'].some((k) => changed.has(k))) lay();
      return Math.max(1, bed!.glyphs);
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      wake();
      // Past the hold either the way out is played or a visitor's take goes on: two different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold); }
      const b = bed!, W = g.canvas.width, H = g.canvas.height;
      const state = sim!.at(clock), moment = clock - Math.floor(clock / VACUUM_DT + 1e-6) * VACUUM_DT;
      world!.pose(state, clock - moment, data);
      if (nodes.width !== b.nx || nodes.height !== b.ny) fill(nodes, b.nx, b.ny, gl.RGBA32F, gl.RGBA, gl.FLOAT, data, gl.NEAREST);
      else { gl.bindTexture(gl.TEXTURE_2D, nodes.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, b.nx, b.ny, gl.RGBA, gl.FLOAT, data); }

      const size = [b.sx, b.sy], cam = camera(t), foil = o.finish === 'foil', dull = o.finish === 'silicone';
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      if (foil && foldsFor !== bedCount) {
        foldsFor = bedCount;
        g.begin(folds, null); crimp.use({ size, seed: o.seed }); g.draw();
      }
      g.begin(pair[0], null);
      rise.use({ nodes, bed: bedTex, grid: [b.nx, b.ny], moment });
      g.draw();
      const cell = ((b.sx / b.fx) * (b.sy / b.fy)) / 4;
      let now = 0;
      for (let r = 0; r < VACUUM_ROUNDS.length; r++) {
        g.begin(pair[1 - now], null);
        relax.use({ skin: pair[now], bed: bedTex, cell, reach: VACUUM_ROUNDS[r], loose: r < VACUUM_ROUNDS.length - VACUUM_LOOSE ? 0 : 1 });
        g.draw();
        now = 1 - now;
      }
      g.begin(slopes, null);
      slope.use({ skin: pair[now], folds, bed: bedTex, texel: [b.sx / b.fx, b.sy / b.fy], crease: foil ? o.folds * 0.034 : 0, flat_: VACUUM_FRAME });
      g.draw();

      const a = (o.light * Math.PI) / 180, drift = at(s, 'lamp', t);
      const box = [-0.72 + drift * 0.4, 0.62 - drift * 0.06, 0.74, 0.4], c = Math.cos(a), n = Math.sin(a);
      let L = [box[0] * c - box[1] * n, box[1] * c + box[0] * n, 1.25];
      const l = Math.hypot(...L);
      L = L.map((v) => v / l);
      const tint = linear(o.skin).slice(0, 3);
      g.begin(shade, null);
      look.use({ slopes, nodes, size, grid: [b.nx, b.ny], toLight: L, open: o.shutter / 360 / 24 });
      g.draw();

      const smooth = finest > 0 && (still || quality > 0.75);
      if (smooth) sizeStage(W, H);
      gl.bindFramebuffer(gl.FRAMEBUFFER, smooth ? stage : null);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 1);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      paint.use({
        slopes, shade, size, eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens: cam.lens,
        toLight: L, tint, box, fill: [0.95 - drift * 0.25, -0.1, 1.7, mix(7.5, 0.5, clamp(tint[0] + tint[1] + tint[2]))], strip: [1.25 - drift * 0.5, -0.3, 0.035, 1.5], lamp: [c, n, 2.0, 1],
        stuff: [(1 - o.gloss) ** 2 * 0.5 + (dull ? 0.08 : 0), foil ? 1 : 0, dull ? 1 : 0.45],
      });
      g.draw(mesh!);
      gl.disable(gl.DEPTH_TEST);
      if (smooth) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }
    },
    dispose: () => g.dispose(),
  };
}

export const vacuum = define({
  id: 'vacuum',
  params: vacuumParams,
  score: vacuumScore,
  mount: vacuumMount,
  poster: 0.8,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 2.6,
  say: (o) => o.text,
});
