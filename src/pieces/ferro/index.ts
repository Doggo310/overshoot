import {
  GL, Sim, at, clamp, color, curves, define, font, linear, mix, num, pick, quadVert, text,
  type Host, type Mesh, type Renderer, type Score, type Target, type Tex, type Values,
} from '../../core';
import { ferroPlate, type FerroPlate } from './setting';
import { FERRO_DT, ferroWorld, type FerroState, type FerroWorld } from './fluid';
import { ferroCapFrag, ferroConeFrag, ferroConeVert, ferroFrag, ferroLowFrag, ferroPoolFrag, ferroShadeFrag, ferroSightFrag, ferroSmearFrag, ferroSmoothFrag } from './shaders';

/**
 * Ferro: magnetic liquid on a white opal plate, and a magnet under it. The liquid stands up in cones where the field
 * is strong enough, runs after the magnet and stays behind wherever it finds the poles of a word.
 */
const ferroParams = {
  text: text('FIELD', '文字', { max: 40, multiline: true, hint: '可換行；留空會變成一個環' }),
  font: font('800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  liquid: color('#0a0a0a', '液體顏色'),
  finish: pick('ferro', '材質', { ferro: '磁流體', chrome: '液態金屬', lacquer: '漆' }),
  ground: color('#f4f4f2', '底板', { clear: true }),
  magnet: color('#f0240a', '磁鐵顏色'),
  field: num(1, '磁場', { min: 0.4, max: 1.5, unit: '×', hint: '太弱就立不起來；越強越高、追得越緊' }),
  rest: num(0, '停留時的磁場', { min: 0, max: 1, hint: '0 = 尖刺全部收平；1 = 一直立著' }),
  height: num(1, '尖刺高度', { min: 0.3, max: 1.6, unit: '×' }),
  spacing: num(1, '尖刺間距', { min: 0.8, max: 2, unit: '×' }),
  swell: num(1, '飽滿', { min: 0.5, max: 1.4, unit: '×', hint: '液面鼓起多高' }),
  thick: num(0.3, '黏稠', { min: 0, max: 1, hint: '低：像水；高：像蜜' }),
  light: num(-12, '燈箱方向', { min: -60, max: 60, step: 1, unit: '°' }),
};
type FerroOptions = Values<typeof ferroParams>;

function ferroScore(): Score {
  const under = 0.56, burst = 0.7, off = 1.3, write = 2.15, done = 3.3, hold = 6.05, end = 8.2;
  return {
    tracks: {
      travel: { label: '磁鐵走位', count: 1, keys: [
        { t: 0, v: 0, e: [0.25, 0.3, 0.3, 1] }, { t: under, v: 1, e: 'hold' }, { t: off, v: 1, e: [0.5, 0, 0.5, 0.95] }, { t: write, v: 2, e: [0.3, 0.12, 0.7, 0.9] },
        { t: done, v: 3, e: [0.3, 0.3, 0.7, 1] }, { t: done + 0.42, v: 4, e: 'hold' }, { t: end - 0.55, v: 4, e: [0.2, 0, 0.6, 0.9] }, { t: end, v: 5 },
      ] },
      field: { label: '磁場', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: 0.25, v: 0, e: curves.swing }, { t: burst - 0.08, v: 0.8, e: [0.6, 0, 0.5, 1] }, { t: burst + 0.12, v: 1.05, e: 'linear' }, { t: off, v: 1.12, e: 'linear' }, { t: done, v: 1.15, e: curves.swing }, { t: done + 0.35, v: 0 },
      ] },
      poles: { label: '字的磁場', count: 1, keys: [
        { t: write - 0.05, v: 0.9, e: 'linear' }, { t: done, v: 1.2, e: 'linear' }, { t: done + 0.22, v: 1.2, e: [0.4, 0, 0.7, 1] }, { t: done + 0.95, v: 0.3, e: 'linear' }, { t: hold, v: 0.3 },
      ] },
      cut: { label: '斷電', count: 1, keys: [{ t: hold, v: 0, e: 'hold' }, { t: hold + 0.02, v: 1 }] },
      gather: { label: '回流', count: 1, keys: [{ t: hold + 0.22, v: 0, e: [0.5, 0, 0.8, 0.7] }, { t: hold + 1.2, v: 1, e: 'linear' }, { t: end, v: 1 }] },
      calm: { label: '歸位', count: 1, keys: [{ t: 0, v: 1, e: curves.swing }, { t: 0.36, v: 0, e: 'hold' }, { t: end - 0.8, v: 0, e: [0.4, 0, 0.3, 1] }, { t: end - 0.08, v: 1 }] },
      camera: { label: '鏡頭', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: off, v: 0.12, e: curves.swing }, { t: done + 0.6, v: 0.84, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 },
      ] },
      lamp: { label: '燈位', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: done, v: 0.3, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 }] },
    },
    marks: [{ t: burst, label: '立起' }, { t: write, label: '寫字' }, { t: done, label: '離開' }, { t: hold, label: '斷電' }],
    hold,
    end,
  };
}

const FERRO_FAR = 3.0;                 // distance of the camera
const ferroTip = (v: number) => mix(0.72, 0.93, v);    // its height above the plate, in radians

/** The camera, looking at the middle of the plate from the front. */
function ferroCamera(wide: number, tall: number, v: number, yaw: number) {
  const a = ferroTip(v), ce = Math.cos(a), se = Math.sin(a), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const f = [-sy * ce, cy * ce, -se], r = [cy, sy, 0];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const eye = f.map((c, i) => -c * FERRO_FAR + (i === 2 ? 0.02 : 0));
  const zoom = FERRO_FAR / (tall / 2);
  return { eye, f, r, u, lens: [(zoom * tall) / wide, zoom] };
}

function ferroMount(host: Host<FerroOptions>): Renderer {
  const g = new GL(host.canvas(), {});
  const { gl } = g;
  const pour = g.program(quadVert, ferroPoolFrag);
  const cone = g.program(ferroConeVert, ferroConeFrag);
  const crown = g.program(quadVert, ferroCapFrag);
  const flat = g.program(quadVert, ferroLowFrag);
  const dusk = g.program(quadVert, ferroShadeFrag);
  const along = g.program(quadVert, ferroSightFrag);
  const calmer = g.program(quadVert, ferroSmoothFrag);
  const smear = g.program(quadVert, ferroSmearFrag);
  const show = g.program(quadVert, ferroFrag);
  const skin = g.target(8, 8, { float: true }), cap = g.target(8, 8, { float: true }), low = g.target(8, 8, { float: true });
  const shade = g.target(8, 8, { float: true }), sight = g.target(8, 8, { float: true }), soft = g.target(8, 8, { float: true }), plain = g.target(8, 8);
  const tex = (): Tex => ({ tex: gl.createTexture()!, width: 1, height: 1 });
  const shapes = tex(), grid = tex();
  const fill = (t: Tex, w: number, h: number, inner: number, format: number, d: Float32Array) => {
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (t.width === w && t.height === h) { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, format, gl.FLOAT, d); return; }
    t.width = w;
    t.height = h;
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, gl.FLOAT, d);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  };

  let plate: FerroPlate | null = null, world: FerroWorld | null = null, sim: Sim<FerroState> | null = null, mesh: Mesh | null = null;
  let plates = 0, simKey = '', leaving = true;
  let data = new Float32Array(0), feet = new Float32Array(0), leans = new Float32Array(0);

  const view = (t: number) => { const v = at(host.score, 'camera', t); return ferroCamera(plate!.wide, plate!.tall, v, 0.05 - 0.09 * v); };
  /** The place on the plate under a point of the stage. */
  const spot = (x: number, y: number, t: number): [number, number] => {
    const c = view(t), a = (x * 2 - 1) / c.lens[0], b = (1 - y * 2) / c.lens[1];
    const d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b), k = -c.eye[2] / d[2];
    return [c.eye[0] + d[0] * k, c.eye[1] + d[1] * k];
  };

  /** Where the magnet is: in from the right, under the drop, once around, along the lines, and out. */
  function puck(v: number): [number, number] {
    const p = plate!, [dx, dy] = p.drop, path = p.path, w = p.wide / 2, h = p.tall / 2, tall = p.tall > p.wide;
    const from: [number, number] = tall ? [w * 0.5, -h * 0.95] : [w * 0.74, -h * 0.55];
    const curve = (a: number[], b: number[], c: number[], d: number[], k: number): [number, number] => {
      const q = 1 - k, e = [q * q * q, 3 * q * q * k, 3 * q * k * k, k * k * k];
      return [0, 1].map((i) => a[i] * e[0] + b[i] * e[1] + c[i] * e[2] + d[i] * e[3]) as [number, number];
    };
    const first = path[0], last = path[path.length - 1];
    if (v <= 1) return curve(from, [w * 0.45, -h * 0.75], [dx + w * 0.5, dy - h * 0.1], [dx, dy], clamp(v));
    if (v <= 2) return curve([dx, dy], tall ? [dx + w * 1.0, dy - h * 0.25] : [dx + w * 1.5, dy + h * 0.75], tall ? [first[0] + w * 0.9, first[1] - h * 0.55] : [dx + w * 0.75, dy - h * 1.75], first, v - 1);
    if (v <= 3) {
      const run = [0];
      for (let k = 1; k < path.length; k++) run.push(run[k - 1] + Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]));
      const s = (v - 2) * run[run.length - 1];
      let k = 1;
      while (k < path.length - 1 && run[k] < s) k++;
      const m = clamp((s - run[k - 1]) / (run[k] - run[k - 1] || 1));
      return [mix(path[k - 1][0], path[k][0], m), mix(path[k - 1][1], path[k][1], m)];
    }
    const way = last[0] >= 0 ? 1 : -1, gone: [number, number] = [way * (w + 0.45), last[1] - h * 0.1];
    if (v <= 4) return [mix(last[0], gone[0], v - 3), mix(last[1], gone[1], v - 3)];
    const start: [number, number] = tall ? [from[0] + 0.1, from[1] - 0.5] : [w + 0.35, from[1] + 0.2], k = v - 4;
    return [mix(start[0], from[0], k), mix(start[1], from[1], k)];
  }

  function wake() {
    const o = host.opts, s = host.score;
    const key = JSON.stringify([plates, o.thick, o.field, o.rest, s.hold, s.end, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    const clip = (t: number) => (leaving ? t : Math.min(t, s.hold - 1e-3));
    world = ferroWorld({
      plate: plate!, thick: o.thick, field: o.field,
      cue: (time) => {
        const t = clip(time), v = at(s, 'travel', t), [x, y] = puck(v), poles = at(s, 'poles', t);
        return { x, y, pull: at(s, 'field', t), write: clamp(v - 2) * 1.0001, poles: Math.max(poles, o.rest * 1.15 * (v > 2 ? 1 : 0)), cut: at(s, 'cut', t), gather: at(s, 'gather', t) };
      },
      pick: (x, y, t) => spot(x, y, clip(t)),
    });
    sim = new Sim<FerroState>({ dt: FERRO_DT, every: 24, init: world.init, clone: world.clone, advance: world.advance }, host.input);
  }

  function lay() {
    const o = host.opts;
    const end = (x: number, y: number, z: number, wide: number, tall: number): [number, number] => {
      const c = ferroCamera(wide, tall, 1, -0.04), d = [x - c.eye[0], y - c.eye[1], z - c.eye[2]], dot = (a: number[]) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2], w = dot(c.f);
      return [(dot(c.r) / w) * c.lens[0], (dot(c.u) / w) * c.lens[1]];
    };
    const p = plate = ferroPlate(host.width, host.height, { text: o.text, font: o.font, spacing: o.spacing, swell: o.swell, seed: o.seed, lift: Math.sin(ferroTip(0)) }, end);
    plates++;
    fill(shapes, p.fx, p.fy, gl.RG16F, gl.RG, p.shapes);
    const K = p.coneTurn.length;
    data = new Float32Array(p.nx * p.ny * 4); feet = new Float32Array(K * 4); leans = new Float32Array(K * 2);
    mesh?.dispose();
    mesh = g.mesh({ corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) }, at: { size: 4, data: feet, instanced: true }, lean: { size: 2, data: leans, instanced: true } }, ['corner', 'at', 'lean']);
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!plate || ['*', 'size', 'font', 'text', 'seed', 'spacing', 'swell'].some((k) => changed.has(k))) lay();
      return Math.max(1, plate!.glyphs);
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, quality }) {
      const { opts: o, score: s } = host;
      wake();
      // Past the hold either the way out is played or a visitor's take goes on: two different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold); }
      const p = plate!, H = g.canvas.height;
      const state = sim!.at(clock), moment = clock - Math.floor(clock / FERRO_DT + 1e-6) * FERRO_DT;
      const settle = at(s, 'calm', t);
      let [x0, y0, x1, y1] = world!.pose(state, moment, data);
      if (settle > 0) { x0 = Math.min(x0, p.drop[0] - p.radius); x1 = Math.max(x1, p.drop[0] + p.radius); y0 = Math.min(y0, p.drop[1] - p.radius); y1 = Math.max(y1, p.drop[1] + p.radius); }
      /* only where there is liquid, and a little around it */
      const only = (t: Target, by: number) => {
        const u = (x: number) => clamp(Math.round((x / p.sx + 0.5) * t.width), 0, t.width), v = (y: number) => clamp(Math.round((y / p.sy + 0.5) * t.height), 0, t.height);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(u(x0 - by), v(y0 - by), Math.max(1, u(x1 + by) - u(x0 - by)), Math.max(1, v(y1 + by) - v(y0 - by)));
      };
      const tallest = world!.stand(state, moment, p.pitch * 1.45 * o.height, feet, leans);
      mesh!.update('at', feet);
      mesh!.update('lean', leans);
      fill(grid, p.nx, p.ny, gl.RGBA16F, gl.RGBA, data);

      /* the working maps: a little coarser on a slow device */
      const fine = quality > 0.75 ? 1 : quality > 0.4 ? 0.7 : 0.62, mw = Math.round((p.fx * fine) / 8) * 8, mh = Math.round((p.fy * fine) / 8) * 8;
      if (skin.width !== mw || skin.height !== mh) {
        g.resize(skin, mw, mh);
        /* two numbers are enough here, and half as much to fetch */
        if (g.half) { gl.bindTexture(gl.TEXTURE_2D, skin.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, mw, mh, 0, gl.RG, gl.HALF_FLOAT, null); }
      }
      for (const t of [cap, sight]) g.resize(t, mw / 8, mh / 8);
      for (const t of [low, shade, soft]) g.resize(t, mw / 4, mh / 4);
      const open = 0.5 / 24, [mx1, my1] = puck(at(s, 'travel', t - open / 2)), [mx2, my2] = puck(at(s, 'travel', t + open / 2));
      const size = [p.sx, p.sy], v = at(s, 'travel', t), [mx, my] = puck(v), pull = at(s, 'field', t) * o.field, cut = at(s, 'cut', t);
      const lift = p.peak * 0.9 * pull * (1 - 0.6 * clamp(state.risen)), exit = t > s.hold + 0.6 || v < 1.5, base = p.crests[exit ? 1 : 0];
      const shiver = clamp((t - 0.12) / 0.3) * clamp((0.95 - t) / 0.25);
      g.blend('off');
      g.begin(skin, [-0.4 * p.peak - base, 0, 0, 0]); only(skin, 0.1);
      pour.use({
        grid, shapes, size, cells: [p.nx, p.ny], crests: p.crests, peak: base, which: exit ? 1 : 0, settle,
        levels: [p.peak * 1.6, 0.42 * clamp(state.risen), p.peak],
        magnet: [mx, my, lift, 0.17], hand: [state.hx, state.hy, p.peak * 0.8 * state.hand * o.field, 0.13],
        ripple: [mx, my, 0.05 * shiver, t * 46], breath: [0.012 * (1 - cut) * (1 - settle), clock * 1.7],
      });
      g.draw();
      g.blend('add');
      cone.use({ size, blunt: 0.09 });
      g.draw(mesh!, gl.TRIANGLE_STRIP);
      g.blend('off');
      gl.disable(gl.SCISSOR_TEST);
      g.begin(cap); only(cap, 0.16); crown.use({ skin, peak: base, texel: [1 / mw, 1 / mh] }); g.draw();
      gl.disable(gl.SCISSOR_TEST);
      g.begin(low); only(low, 0.14); flat.use({ skin, peak: base, texel: [1 / mw, 1 / mh] }); g.draw();

      const cam = view(t), a = (o.light * Math.PI) / 180, drift = at(s, 'lamp', t);
      const L = [-0.55 + 0.2 * drift + Math.sin(a) * 0.6, 0.75, 1.25], l = Math.hypot(...L), toLight = L.map((c) => c / l);
      gl.disable(gl.SCISSOR_TEST);
      g.begin(shade); only(shade, 0.27); dusk.use({ low, size, toLight }); g.draw();
      gl.disable(gl.SCISSOR_TEST);
      g.begin(soft, null); calmer.use({ shade, texel: [4 / mw, 4 / mh] }); g.draw();
      const tops = Math.sqrt(p.peak * 1.6 + lift + tallest * tallest * 1.6) + 0.004;
      g.begin(sight, null); along.use({ cap, size, eye: cam.eye, tops }); g.draw();

      const [gr, gg, gb, ga] = linear(o.ground), metal = o.finish === 'chrome', lacquer = o.finish === 'lacquer';
      const own = linear(o.liquid).slice(0, 3);
      gl.disable(gl.SCISSOR_TEST);
      const look = {
        skin, sight, shade: soft, size, peak: base, fine, texel: [p.sx / mw, p.sy / mh], lens: cam.lens, pixel: p.tall / H, tops,
        eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f,
        box: [-0.12 + 0.35 * drift, -1.15, 0.95, 0.42], 
        side_: [-2.0 + 0.2 * drift, 0.1, 1.5, 0.85], strip: [0.25 - 0.3 * drift, 0.62, 1.9, 0.9], silk: [0.12 + 0.62 * drift, 1.25, 0.66, 0.62], lamp: [Math.cos(a), Math.sin(a), 1.7],
        puck: [mx, my, 0.062, 1], dash: Math.hypot(mx2 - mx1, my2 - my1) < 0.6 ? [mx2 - mx1, my2 - my1] : [0, 0],   // off stage it changes sides
        hand: [state.hx, state.hy, 0.062, state.hand > 0.02 ? state.hand : 0],
        paint: linear(o.magnet).slice(0, 3), ground: [gr, gg, gb], body: metal ? [0.86, 0.87, 0.88] : own,
        stuff: [metal ? 1 : 0, metal ? 0.004 : 0.003, 0.048, lacquer ? 1 : 0], bare: ga < 0.5 ? 1 : 0, pale: ga > 0.5 && Math.min(gr, gg, gb) > 0.25 ? [gr, gg, gb].map((c) => c ** (1 / 2.4)) : [0, 0, 0], toLight,
      };
      /* the fastest liquid decides whether the shutter matters at all */
      const rush = world!.speed(state) * open * (H / p.tall);
      if (rush < (fine < 1 ? 2.2 : 1.2)) { g.begin(null); show.use(look); g.draw(); return; }
      g.resize(plain, g.canvas.width, H);
      g.begin(plain, null); show.use(look); g.draw();
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, plain.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.blitFramebuffer(0, 0, plain.width, H, 0, 0, plain.width, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      g.begin(null, null);
      /* nothing but the liquid is drawn out: leave the rest alone */
      let left = 1, right = -1, foot = 1, head = -1;
      for (const x of [x0 - 0.1, x1 + 0.1]) for (const y of [y0 - 0.1, y1 + 0.1]) for (const z of [0, tops]) {
        const e = [x - cam.eye[0], y - cam.eye[1], z - cam.eye[2]], dot = (a: number[]) => a[0] * e[0] + a[1] * e[1] + a[2] * e[2], w = dot(cam.f), sx = (dot(cam.r) / w) * cam.lens[0], sy = (dot(cam.u) / w) * cam.lens[1];
        left = Math.min(left, sx); right = Math.max(right, sx); foot = Math.min(foot, sy); head = Math.max(head, sy);
      }
      const px = (v: number, of: number) => Math.round(clamp(v * 0.5 + 0.5) * of);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(px(left, plain.width), px(foot, H), Math.max(1, px(right, plain.width) - px(left, plain.width)), Math.max(1, px(head, H) - px(foot, H)));
      smear.use({ plain, grid, size, open, eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens: cam.lens, view: [g.canvas.width, H] });
      g.draw();
      gl.disable(gl.SCISSOR_TEST);
    },
    dispose: () => g.dispose(),
  };
}

export const ferro = define({
  id: 'ferro',
  params: ferroParams,
  score: ferroScore,
  mount: ferroMount,
  poster: 0.6,
  ratio: 0.675,
  interactive: 'press',
  touch: 'pan-y',
  settle: 2.6,
  say: (o) => o.text,
});
