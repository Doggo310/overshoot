import {
  GL, Sim, at, clamp, color, curves, define, font, linear, num, quadVert, text,
  type Host, type Mesh, type Renderer, type Score, type Values,
} from '../../core';
import { ROPE_DT, ROPE_THROW, ropeBody, type RopeBody, type RopeState } from './body';
import { ropeSetting, type RopeSet } from './setting';
import { ropeCastFrag, ropeCastVert, ropeConcreteFrag, ropeFloorFrag, ropeFrag, ropeGritFrag, ropeGritVert, ropePegFrag, ropePegVert, ropeVert } from './shaders';

/**
 * Rope: one line, laid in slack loops round the pegs of a word. Pulled at both ends it runs out of its loops, finds
 * the pegs and stands as the word, because the shortest way past all of them is the word. Then it is let go, and a
 * throw from the left takes letter after letter off its pegs.
 */
const ropeParams = {
  text: text('hold', '文字', { max: 40, multiline: true, hint: '英文和數字有專屬的一筆字；其他字沿中線走' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '字體（中文與符號）'),
  rope: color('#f0240a', '繩子顏色'),
  mark: color('#0a0a0a', '標線顏色', { hint: '編在裡面的一股；繩子滑動和滾動時看得出來' }),
  ground: color('#8b8b88', '水泥顏色', { clear: true }),
  peg: color('#0a0a0a', '釘子顏色'),
  thick: num(1, '粗細', { min: 0.6, max: 1.35, step: 0.05, unit: '×' }),
  slack: num(1.5, '鬆的長度', { min: 1.15, max: 1.75, step: 0.05, unit: '×', hint: '拉緊前，畫面裡的繩子是字的幾倍長' }),
  pull: num(1, '拉力', { min: 0.4, max: 1.6, step: 0.05, unit: '×', hint: '越大收得越快，拉緊時抖得越急' }),
  braid: num(1, '編紋大小', { min: 0.6, max: 1.8, step: 0.05, unit: '×' }),
  tall: num(1, '字高', { min: 0.6, max: 1.15, step: 0.05, unit: '×' }),
  grit: num(0.6, '砂塵', { min: 0, max: 1 }),
  light: num(0, '燈的方向', { min: -60, max: 60, step: 1, unit: '°' }),
};
type RopeOptions = Values<typeof ropeParams>;

function ropeScore(): Score {
  const tug = 0.26, go = 0.62, right = 1.0, rest = 1.42, yank = 1.62, hold = 4.6, off = hold + 0.34, end = off + ROPE_THROW + 0.12;
  return {
    tracks: {
      left: { label: '左端拉力', count: 1, keys: [
        { t: 0, v: 0, e: 'hold' }, { t: tug, v: 0.05, e: 'hold' }, { t: tug + 0.12, v: 0, e: 'hold' }, { t: go, v: 0.08, e: [0.5, 0, 0.6, 1] }, { t: go + 0.3, v: 0.36, e: 'linear' },
        { t: rest, v: 0.3, e: 'hold' }, { t: rest + 0.02, v: 0.05, e: 'hold' }, { t: yank, v: 1.1, e: 'linear' }, { t: hold, v: 1, e: [0.3, 0, 0.6, 1] }, { t: hold + 0.12, v: 0 },
      ] },
      right: { label: '右端拉力', count: 1, keys: [
        { t: 0, v: 0, e: 'hold' }, { t: right, v: 0.1, e: 'linear' }, { t: rest, v: 0.22, e: 'hold' }, { t: rest + 0.02, v: 0.04, e: 'hold' }, { t: yank + 0.05, v: 1.1, e: 'linear' }, { t: hold, v: 1, e: [0.3, 0, 0.6, 1] }, { t: hold + 0.12, v: 0 },
      ] },
      creep: { label: '繃緊滑動', count: 1, keys: [
        { t: 2.5, v: 0, e: 'linear' }, { t: 2.98, v: 0.1, e: curves.settle }, { t: 3.08, v: 0.55, e: 'hold' }, { t: 3.4, v: 0.55, e: 'linear' }, { t: 3.82, v: 0.64, e: curves.settle }, { t: 3.9, v: 1 },
      ] },
      throw_: { label: '甩出', count: 1, keys: [{ t: off, v: 0, e: 'linear' }, { t: off + ROPE_THROW, v: 1 }] },
      camera: { label: '鏡頭', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: go, v: 0.1, e: curves.swing }, { t: yank + 0.1, v: 0.7, e: curves.settle }, { t: yank + 0.5, v: 0.86, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 },
      ] },
      lamp: { label: '燈位', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 }] },
    },
    marks: [{ t: go, label: '開始拉' }, { t: yank, label: '拉緊' }, { t: hold, label: '放鬆' }, { t: off, label: '甩出' }],
    hold,
    end,
  };
}

const ROPE_TAN = Math.tan((13 * Math.PI) / 180), ROPE_SUB = 3, ROPE_WIDE = 1.16;

/** Above the floor and a little in front of it. */
function ropeCamera(hy: number, v: number) {
  const tip = 0.36 + 0.03 * v, yaw = -0.035 + 0.05 * v, far = (hy / ROPE_TAN) * (1.02 - 0.045 * v);
  const s = Math.sin(tip), c = Math.cos(tip), sy = Math.sin(yaw), cy = Math.cos(yaw);
  const f = [-sy * s, cy * s, -c], r = [cy, sy, 0], u = [-sy * c, cy * c, s];
  return { eye: f.map((q) => -q * far), f, r, u, far };
}

function ropeMount(host: Host<RopeOptions>): Renderer {
  const g = new GL(host.canvas()), { gl } = g;
  const pour = g.program(quadVert, ropeConcreteFrag), casting = g.program(ropeCastVert, ropeCastFrag), floor = g.program(quadVert, ropeFloorFrag);
  const pegs = g.program(ropePegVert, ropePegFrag), strand = g.program(ropeVert, ropeFrag), dust = g.program(ropeGritVert, ropeGritFrag);
  const veil = g.target(8, 8);
  let stone = g.target(8, 8), stoneKey = '';
  let set: RopeSet, body: RopeBody | null = null, sim: Sim<RopeState> | null = null, built = 0, simKey = '', leaving = true, shown: RopeState | null = null, seenAt = 0;
  let ribbon: Mesh | null = null, posts: Mesh | null = null, bars: Mesh | null = null, specks: Mesh | null = null;
  let A = new Float32Array(0), B = A, C = A, D = A, F = A, E = A, smooth_ = new Float64Array(0), beside = new Int16Array(0);
  const tallness = () => set.r * 3.9;
  const slots = ['a', 'b', 'c'], fullSlots = ['a', 'b', 'c', 'd'];

  function lay() {
    const o = host.opts;
    set = ropeSetting(host.width, host.height, { text: o.text, font: o.font, thick: o.thick, tall: o.tall });
    /* a lot of rope: less of it to spare, and points further apart */
    const dense = set.r < 0.052 * o.thick, big = dense || set.letters > 14;
    body = ropeBody({ r: set.r, rp: set.rp, tall: tallness(), hx: set.hx * ROPE_WIDE, hy: set.hy * ROPE_WIDE, lines: set.lines, dots: set.dots, force: 1000 * o.pull, dense, slack: big ? Math.min(o.slack, 1.3) : o.slack, step: big ? 1.55 : 1.2, seed: o.seed, grit: Math.round(o.grit * 1900) });
    built++;
    const { n, strands } = body, rings = strands.reduce((a, s) => a + (s.to - s.from - 1) * ROPE_SUB + 1, 0), V = rings * 2;
    A = new Float32Array(V * 4); B = new Float32Array(V * 4); C = new Float32Array(V * 4); D = new Float32Array(V * 3);
    smooth_ = new Float64Array(n * 3); beside = new Int16Array(n);
    const index = new Uint32Array((rings - strands.length) * 6);
    let q = 0, base = 0;
    for (const s of strands) {
      const m = (s.to - s.from - 1) * ROPE_SUB;
      for (let i = 0; i < m; i++) { const k = (base + i) * 2; index.set([k, k + 1, k + 2, k + 2, k + 1, k + 3], q); q += 6; }
      base += m + 1;
    }
    for (const m of [ribbon, posts, bars, specks]) m?.dispose();
    ribbon = g.mesh({ a: { size: 4, data: A }, b: { size: 4, data: B }, c: { size: 4, data: C }, d: { size: 3, data: D } }, fullSlots, index);
    const P = body.pegs, corner = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    posts = P.length ? g.mesh({ corner: { size: 2, data: corner }, at: { size: 2, data: new Float32Array(P.flatMap((p) => [p.x, p.y])), instanced: true } }, ['corner', 'at']) : null;
    /* pegs veil shadows the way the rope does: a bar from the floor to their top */
    const pa: number[] = [], pb: number[] = [], pc: number[] = [], pi: number[] = [];
    P.forEach((p, i) => {
      for (const z of [0, tallness()]) for (const side of [-1, 1]) { pa.push(p.x, p.y, z, side); pb.push(1e-3, 0, 1, 0); pc.push(0, 0, 0, 0); }
      const k = i * 4; pi.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    });
    bars = P.length ? g.mesh({ a: { size: 4, data: new Float32Array(pa) }, b: { size: 4, data: new Float32Array(pb) }, c: { size: 4, data: new Float32Array(pc) } }, slots, new Uint16Array(pi)) : null;
    const M = body.fate.length;
    F = new Float32Array(M * 4); E = new Float32Array(M * 3);
    specks = M ? g.mesh({ corner: { size: 2, data: corner }, at: { size: 4, data: F, instanced: true }, speed: { size: 3, data: E, instanced: true } }, ['corner', 'at', 'speed']) : null;
    stoneKey = '';
  }

  const spot = (x: number, y: number, t: number): [number, number] => {
    const c = ropeCamera(set.hy, at(host.score, 'camera', t)), a = (x * 2 - 1) * ROPE_TAN * (set.hx / set.hy), b = (1 - y * 2) * ROPE_TAN;
    const d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b), k = (set.r - c.eye[2]) / d[2];
    return [c.eye[0] + d[0] * k, c.eye[1] + d[1] * k];
  };

  function wake() {
    const s = host.score, key = JSON.stringify([built, s.hold, s.end, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    const b = body!, first = b.lie();
    sim = new Sim<RopeState>({
      dt: ROPE_DT, every: 24, init: () => b.clone(first), clone: b.clone,
      advance: (state, time, input) => {
        const t = leaving ? time : Math.min(time, s.hold - 1e-3), thrown = at(s, 'throw_', t), hand = input.at(time);
        const [x, y] = hand.down ? spot(hand.x, hand.y, t) : [0, 0];
        b.advance(state, time, { left: at(s, 'left', t), right: at(s, 'right', t), thrown: thrown > 0 ? thrown * ROPE_THROW : -1, creep: at(s, 'creep', t), hand: { x, y, down: hand.down } });
      },
    }, host.input);
  }

  /** The simulated points as a round line: a cubic through softened points, with speed, turn and the peg next to it. */
  function draw_(s: RopeState, lead: number) {
    const b = body!, { p, v, a } = s, { n, ds, R } = b, P = b.pegs, q = smooth_;
    q.set(p);
    for (const st of b.strands) for (let i = st.from + 1; i < st.to - 1; i++) for (let c = 0; c < 3; c++) { const k = i * 3 + c; q[k] = p[k] + (p[k - 3] + p[k + 3] - 2 * p[k]) * 0.1; }
    for (let k = 0; k < n * 3; k++) q[k] += clamp(v[k], -40, 40) * lead;
    for (let i = 0; i < n; i++) {
      let near = (R + 0.3) ** 2;
      beside[i] = -1;
      for (let m = 0; m < P.length; m++) { const x = P[m].x - q[i * 3], y = P[m].y - q[i * 3 + 1], d = x * x + y * y; if (d < near) { near = d; beside[i] = m; } }
    }
    let o = 0;
    for (const st of b.strands) for (let i = st.from; i < st.to; i++) {
      const last = i === st.to - 1;
      const i0 = Math.max(st.from, i - 1) * 3, i1 = i * 3, i2 = Math.min(st.to - 1, i + 1) * 3, i3 = Math.min(st.to - 1, i + 2) * 3;
      /* the peg beside this point; where one hands over to the next there is none for a moment */
      const peg = beside[i], sure = peg >= 0 && (last || beside[i + 1] === peg) ? 1 : 0, wx = peg < 0 ? 0 : P[peg].x, wy = peg < 0 ? 0 : P[peg].y;
      for (let k = 0; k < (last ? 1 : ROPE_SUB); k++) {
        const u = k / ROPE_SUB, u2 = u * u, u3 = u2 * u;
        const c0 = -0.5 * u + u2 - 0.5 * u3, c1 = 1 - 2.5 * u2 + 1.5 * u3, c2 = 0.5 * u + 2 * u2 - 1.5 * u3, c3 = -0.5 * u2 + 0.5 * u3;
        const e0 = -0.5 + 2 * u - 1.5 * u2, e1 = -5 * u + 4.5 * u2, e2 = 0.5 + 4 * u - 4.5 * u2, e3 = -u + 1.5 * u2;
        const x = q[i0] * c0 + q[i1] * c1 + q[i2] * c2 + q[i3] * c3, y = q[i0 + 1] * c0 + q[i1 + 1] * c1 + q[i2 + 1] * c2 + q[i3 + 1] * c3, z = q[i0 + 2] * c0 + q[i1 + 2] * c1 + q[i2 + 2] * c2 + q[i3 + 2] * c3;
        const tx = q[i0] * e0 + q[i1] * e1 + q[i2] * e2 + q[i3] * e3, ty = q[i0 + 1] * e0 + q[i1 + 1] * e1 + q[i2 + 1] * e2 + q[i3 + 1] * e3, tz = q[i0 + 2] * e0 + q[i1 + 2] * e1 + q[i2 + 2] * e2 + q[i3 + 2] * e3;
        const l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1, f = 1 - u, j = i2;
        const vx = v[i1] * f + v[j] * u, vy = v[i1 + 1] * f + v[j + 1] * u, vz = v[i1 + 2] * f + v[j + 2] * u, turn = a[i] * f + a[last ? i : i + 1] * u, along = ((i - st.from + u) * ds) / set.r;
        for (let side = -1; side < 2; side += 2) {
          const o4 = o * 4, o3 = o * 3;
          A[o4] = x; A[o4 + 1] = y; A[o4 + 2] = z; A[o4 + 3] = side;
          B[o4] = tx / l; B[o4 + 1] = ty / l; B[o4 + 2] = tz / l; B[o4 + 3] = along;
          C[o4] = vx; C[o4 + 1] = vy; C[o4 + 2] = vz; C[o4 + 3] = turn;
          D[o3] = wx - x; D[o3 + 1] = wy - y; D[o3 + 2] = k || (i > st.from && beside[i - 1] === peg) ? sure : 0;
          o++;
        }
      }
    }
    ribbon!.update('a', A); ribbon!.update('b', B); ribbon!.update('c', C); ribbon!.update('d', D);
    if (specks) {
      const { fate } = b;
      for (let i = 0; i < fate.length; i++) {
        const k = i * 3, c = fate[i];
        F[i * 4] = s.g[k] + s.gv[k] * lead; F[i * 4 + 1] = s.g[k + 1] + s.gv[k + 1] * lead; F[i * 4 + 2] = Math.max(0, s.g[k + 2] + s.gv[k + 2] * lead); F[i * 4 + 3] = 0.0034 + 0.0095 * c * c * c;
        E[k] = s.gv[k]; E[k + 1] = s.gv[k + 1]; E[k + 2] = s.gv[k + 2];
      }
      specks.update('at', F); specks.update('speed', E);
    }
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!body || ['*', 'size', 'font', 'text', 'seed', 'thick', 'slack', 'pull', 'tall', 'grit'].some((k) => changed.has(k))) lay();
      return Math.max(1, set.letters);
    },
    /* only the rope can be taken hold of; next to it the page scrolls */
    grab(x, y) {
      if (!shown) return false;
      const [a, b] = spot(x, y, seenAt), { p } = shown, near = Math.max(set.r * 3, (26 / host.width) * 2 * set.hx);
      for (let k = 0; k < p.length; k += 3) if ((p[k] - a) ** 2 + (p[k + 1] - b) ** 2 < near * near) return true;
      return false;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, quality }) {
      const { opts: o, score: s } = host;
      wake();
      /* Past the hold either the way out is played or a visitor's take goes on: two different futures. */
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold); }
      const state = sim!.at(clock), lead = clock - Math.floor(clock / ROPE_DT + 1e-6) * ROPE_DT;
      draw_(state, lead);
      shown = state;
      seenAt = t;

      const W = g.canvas.width, H = g.canvas.height, cam = ropeCamera(set.hy, at(s, 'camera', t)), pixel = (2 * set.hy * (cam.far / (set.hy / ROPE_TAN))) / H;
      const lens = [ROPE_TAN * (set.hx / set.hy), ROPE_TAN], span = [set.hx * 2.4, set.hy * 2.5];
      /* the floor is poured once for a size */
      const sw = Math.min(1400, Math.round(W * 1.2)), sh = Math.round((sw * span[1]) / span[0]), key = `${sw} ${sh} ${built}`;
      if (key !== stoneKey) {
        stoneKey = key;
        gl.deleteTexture(stone.tex); gl.deleteFramebuffer(stone.fbo);
        stone = g.target(sw, sh);
        g.blend('off');
        g.begin(stone);
        pour.use({ span, shift: [o.seed * 13.7, o.seed * 5.1], px: span[0] / sw, joint: o.seed * 5.1 - set.hy * 0.8 });
        g.draw();
        gl.bindTexture(gl.TEXTURE_2D, stone.tex);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      }

      const drift = at(s, 'lamp', t), turn = ((o.light + 143 - 8 * drift) * Math.PI) / 180, high = 0.55, out = Math.sqrt(1 - high * high);
      const toLight = [Math.cos(turn) * out, Math.sin(turn) * out, high], lamp = [toLight[0] / high, toLight[1] / high, 1];
      const open = 0.5 / 24;
      const light = {
        veil, span, lamp, toLight, r: set.r, key: [2.9, 2.78, 2.62], sky: [0.30, 0.32, 0.35],
        pool: [toLight[0] * set.hx * (0.55 - 0.3 * drift), toLight[1] * set.hy * 0.45, Math.max(set.hx, set.hy) * 1.05, 0.16],
        eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens, pixel, open, rp: set.rp, tall: tallness(), paint: linear(o.rope).slice(0, 3),
      };

      /* ---- what keeps light from what ---- */
      const mw = Math.round(clamp(W * (quality > 0.6 ? 1 : 0.7), 200, 1100)), mh = Math.round((mw * span[1]) / span[0]);
      g.resize(veil, mw, mh);
      g.begin(veil);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (const flat_ of [0, 1]) {
        const u = { span, lamp, open, wide: 3.4, flat_ };
        gl.colorMask(!flat_, !flat_, !!flat_, !!flat_);
        casting.use({ ...u, r: set.r });
        g.draw(ribbon!);
        if (bars && !flat_) { casting.use({ ...u, r: set.rp }); g.draw(bars); }
      }
      gl.colorMask(true, true, true, true);
      gl.blendEquation(gl.FUNC_ADD);

      const [gr, gg, gb, ga] = linear(o.ground);
      g.blend('off');
      g.begin(null);
      floor.use({ ...light, stone, stoneSpan: span, ground: [gr, gg, gb], glow: linear(o.rope).slice(0, 3).map((c) => c * 1.6), bare: ga < 0.5 ? 1 : 0 });
      g.draw();
      g.blend('over');
      const sand = [0.8, 0.79, 0.77];
      if (specks) {
        dust.use({ ...light, shade: 1, tone: [0, 0, 0], layer: [-1, 99] }); g.draw(specks, gl.TRIANGLE_STRIP);
        dust.use({ ...light, shade: 0, tone: sand, layer: [-1, set.r * 1.5] }); g.draw(specks, gl.TRIANGLE_STRIP);
      }
      if (posts) { pegs.use({ ...light, steel: linear(o.peg).slice(0, 3).map((c) => c + 0.004) }); g.draw(posts, gl.TRIANGLE_STRIP); }
      strand.use({ ...light, mark: linear(o.mark).slice(0, 3), braid: [Math.max(4, Math.round(10 / o.braid)), 0.86 / o.braid, 1, 0.55], samples: quality > 0.8 ? 12 : 6 });
      g.draw(ribbon!);
      if (specks) { dust.use({ ...light, shade: 0, tone: sand, layer: [set.r * 1.5, 99] }); g.draw(specks, gl.TRIANGLE_STRIP); }
      g.blend('off');
    },
    dispose: () => { gl.deleteTexture(stone.tex); gl.deleteFramebuffer(stone.fbo); g.dispose(); },
  };
}

export const rope = define({
  id: 'rope',
  params: ropeParams,
  score: ropeScore,
  mount: ropeMount,
  poster: 0.62,
  ratio: 0.85,
  interactive: 'press',
  touch: 'pan-y',
  settle: 2.8,
  say: (o) => o.text.replace(/\s+/g, ' ').trim(),
});
