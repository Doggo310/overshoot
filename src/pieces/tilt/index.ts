import {
  GL, Sim, at, clamp, color, curves, define, font, linear, num, quadVert, text,
  type Host, type Mesh, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { TILT_DT, TILT_GONE, TILT_LIES, TILT_STRIDE, tiltWorld, type TiltState } from './balls';
import { TILT_RED, tiltPlate, type TiltPlate } from './plate';
import { tiltBallFrag, tiltBallVert, tiltPlateFrag, tiltShadeFrag, tiltShadeVert } from './shaders';

/**
 * Tilt: a plate with a word milled into it, and more loose steel balls than the word can hold. The plate tips, they
 * roll across, drop in, lie row beside row; the rest runs over the edge. One place stays empty until the red one comes.
 */
const tiltParams = {
  text: text('FULL', '文字', { max: 40, multiline: true, hint: '可換行；留空就只銑一個圓' }),
  font: font('900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  size: num(1, '鋼珠大小', { min: 0.7, max: 2.5, step: 0.05, unit: '×', hint: '筆畫裡會排進整數排：1 是四排，2 是兩排' }),
  spare: num(0.45, '多出來的鋼珠', { min: 0.05, max: 0.9, hint: '裝滿字之後，還有多少會滾出板外' }),
  steel: color('#d6d7d8', '鋼珠顏色'),
  last: color('#f0240a', '最後一顆的顏色'),
  ground: color('#f4f4f2', '底板', { clear: true }),
  depth: num(0.9, '刻槽深度', { min: 0.6, max: 1.3, unit: '珠', hint: '越淺，鋼珠露出越多，也越容易被搖出來' }),
  weight: num(1, '重力', { min: 0.5, max: 1.6, unit: '×' }),
  bounce: num(0.4, '回彈', { min: 0, max: 0.8, hint: '0 像鉛，0.8 會跳很久' }),
  strike: num(7, '退場敲擊', { min: 2, max: 20, step: 0.5, hint: '從底下敲那一下，鋼珠跳多高' }),
  polish: num(0.95, '拋光', { min: 0, max: 1, hint: '1 是鏡面，0 是噴砂' }),
  light: num(-35, '燈的方向', { min: -90, max: 90, step: 1, unit: '°' }),
};

function tiltScore(): Score {
  const go = 0.5, back = 1.72, red = 3.66, home = 5.02, hold = 6.6, hit = hold + 0.3, end = 8.5;
  return {
    tracks: {
      along: { label: '順向傾斜', count: 1, unit: '°', keys: [
        { t: 0, v: -6, e: curves.swing }, { t: go - 0.05, v: -9, e: [0.5, 0, 0.3, 1] }, { t: go + 0.35, v: 10.5, e: 'linear' }, { t: back, v: 11.5, e: curves.swing }, { t: back + 0.5, v: -4, e: [0.5, 0, 0.4, 1] }, { t: back + 1.2, v: 0.9, e: curves.swing }, { t: red, v: 0, e: 'linear' },
        { t: hold, v: 0, e: curves.swing }, { t: hit - 0.02, v: 4.5, e: [0.2, 0.6, 0.3, 1] }, { t: hit + 0.22, v: -13, e: 'linear' }, { t: end - 0.6, v: -13, e: curves.swing }, { t: end, v: -6 },
      ] },
      across: { label: '側向傾斜', count: 1, unit: '°', keys: [{ t: 0, v: 0, e: curves.swing }, { t: go + 0.5, v: -1.2, e: curves.swing }, { t: back, v: 1.8, e: curves.swing }, { t: back + 0.9, v: 0, e: 'linear' }, { t: hit + 0.2, v: 0, e: curves.swing }, { t: hit + 0.8, v: 3, e: curves.swing }, { t: end, v: 0 }] },
      last: { label: '紅珠走位', count: 1, keys: [{ t: red, v: 0, e: [0.3, 0.2, 0.5, 0.96] }, { t: home - 0.36, v: 0.98, e: curves.swing }, { t: home - 0.2, v: 0.973, e: [0.5, 0, 0.8, 0.6] }, { t: home, v: 1 }] },
      knock: { label: '敲擊', count: 1, keys: [{ t: hit - 0.01, v: 0, e: 'linear' }, { t: hit, v: 1 }] },
      rate: { label: '時間快慢', count: 1, unit: '×', keys: [{ t: hit + 0.02, v: 1, e: [0.2, 0.6, 0.3, 1] }, { t: hit + 0.12, v: 0.28, e: 'linear' }, { t: hit + 0.42, v: 0.3, e: curves.swing }, { t: hit + 0.66, v: 1 }] },
      gather: { label: '滾回原位', count: 1, keys: [{ t: hit + 0.5, v: 0, e: [0.35, 0, 0.6, 0.9] }, { t: end - 0.03, v: 1 }] },
      camera: { label: '鏡頭', count: 1, keys: [{ t: 0, v: 0, e: curves.swing }, { t: red, v: 0.55, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 }] },
      lamp: { label: '燈位', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: red, v: 0.2, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 }] },
    },
    marks: [{ t: go, label: '傾倒' }, { t: back, label: '回正' }, { t: home, label: '補滿' }, { t: hit, label: '敲擊' }],
    hold,
    end,
  };
}

/** The red one lies in its place. */
const tiltFallen = (s: Score) => { const k = s.tracks.last.keys; return k[k.length - 1].t + 0.1; };
/** The moment the plate is struck. */
const tiltHit = (s: Score) => { const k = s.tracks.knock.keys; return k[k.length - 1].t; };
/** Height of the camera above the plate: sine of its angle. 70 mm on full frame. */
const TILT_LIFT = 0.9, TILT_FAR = 1.94;
const tiltSlots = ['corner', 'ball', 'go', 'turned', 'n0', 'n1', 'n2', 'n3', 'n4'] as const;
type V3 = [number, number, number];
const tiltDot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const tiltCross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const tiltUnit = (a: V3): V3 => { const l = Math.sqrt(tiltDot(a, a)); return [a[0] / l, a[1] / l, a[2] / l]; };

function tiltMount(host: Host<Values<typeof tiltParams>>): Renderer {
  const g = new GL(host.canvas()), { gl } = g;
  const dusk = g.program(tiltShadeVert, tiltShadeFrag), board = g.program(quadVert, tiltPlateFrag), steel = g.program(tiltBallVert, tiltBallFrag);
  const shade = g.target(8, 8);
  const relief: Tex = { tex: gl.createTexture()!, width: 1, height: 1 };
  let plate: TiltPlate, world: ReturnType<typeof tiltWorld> | null = null, sim: Sim<TiltState> | null = null, key = '', built = 0, leaving = true, reach = 0;
  let balls: Mesh | null = null, shadows: Mesh | null = null, order = new Float64Array(0), data: Record<string, Float32Array> = {}, low = new Float32Array(0), beside = new Float32Array(0);

  function lay() {
    const o = host.opts;
    plate = tiltPlate(host.width, host.height, { text: o.text, font: o.font, size: o.size, spare: o.spare, seed: o.seed, lift: TILT_LIFT });
    built++;
    /* struck, the word flies higher than the picture is: how far does the camera have to look up? */
    let top = -1e9, side = 0;
    for (let i = 0; i < plate.count; i++) { top = Math.max(top, plate.slots[i * 2 + 1]); side = Math.max(side, plate.slots[i * 2]); }
    reach = TILT_LIFT * top + (plate.way[0] ? side * 0.22 : 0) + 1.5 - (plate.tall * TILT_LIFT) / 2;
    gl.bindTexture(gl.TEXTURE_2D, relief.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, plate.gw, plate.gh, 0, gl.RED, gl.FLOAT, plate.depth);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    const N = plate.total, corner = { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) };
    data = {};
    for (const s of tiltSlots.slice(1)) data[s] = new Float32Array(N * 4);
    low = new Float32Array(N * 4); order = new Float64Array(N); beside = new Float32Array(N * 20);
    balls?.dispose();
    shadows?.dispose();
    balls = g.mesh(Object.fromEntries([['corner', corner], ...tiltSlots.slice(1).map((s) => [s, { size: 4, data: data[s], instanced: true }])]), tiltSlots);
    shadows = g.mesh({ corner, ball: { size: 4, data: low, instanced: true }, go: { size: 4, data: data.go, instanced: true } }, ['corner', 'ball', 'go']);
  }

  function wake() {
    const o = host.opts, s = host.score, rad = Math.PI / 180;
    const k = JSON.stringify([built, o.depth, o.bounce, o.weight, o.strike, o.seed, s.hold, s.end, s.tracks]);
    if (k === key && sim) return;
    key = k;
    const back = s.marks?.[1]?.t ?? 1.72, clip = (t: number) => (leaving ? t : Math.min(t, s.hold - 1e-3));
    /* The score, read off once 120 times a second: the simulation asks for it at every step. */
    const names = ['along', 'across', 'last', 'rate', 'gather'] as const, rows = Math.ceil(s.end * 120) + 2, hit = tiltHit(s);
    const table = names.map((name) => Float32Array.from({ length: rows }, (_, k2) => at(s, name, k2 / 120)));
    world = tiltWorld({
      plate, depth: o.depth, bounce: o.bounce, weight: o.weight, strike: o.strike, seed: o.seed,
      cue: (time) => {
        const t = clip(time), f = clamp(t * 120, 0, rows - 1.001), n = Math.floor(f), m = f - n, v = (q: number) => table[q][n] * (1 - m) + table[q][n + 1] * m;
        return { along: v(0) * rad, across: v(1) * rad, last: v(2), rate: v(3), gather: v(4), knock: t >= hit ? 1 : 0, left: s.end - 0.17 - t, close: t > back + 0.32 };
      },
    });
    sim = new Sim<TiltState>({ dt: TILT_DT, every: 40, init: world.init, clone: world.clone, advance: world.advance }, host.input);
  }

  const smooth = (x: number) => { x = clamp(x); return x * x * (3 - 2 * x); };
  /** The camera and the lamps as the plate finds them: it is the plate that tilts, they stay where they are. */
  /** The last ball has dropped in, x seconds ago: the plate gives by a hair and comes back. */
  const answer = (x: number) => (x > 0 && x < 1.1 ? Math.exp(-x * 5.5) * Math.sin(x * 24) : 0);
  function pose(st: TiltState, t: number) {
    const s = host.score, v = at(s, 'camera', t), hit = tiltHit(s), since = t - hit;
    const thud = (x: number, size: number) => (x > 0 && x < 0.8 ? size * Math.exp(-x * 9) * Math.sin(x * 46) : 0), fallen = tiltFallen(s);
    const jolt = thud(since, 1) + thud(t - fallen, 0.4);
    const g = plate.count - 1, nod = 0.024 * answer(t - fallen), tx = st.tx + (nod * plate.slots[g * 2] * 2) / plate.wide, ty = st.ty + (nod * plate.slots[g * 2 + 1] * 2) / plate.tall;
    const rise = smooth(since / 0.3) * (1 - smooth((t - hit - 0.55) / (s.end - hit - 0.75)));
    const room = clamp(reach + host.opts.strike * 0.62, 0, plate.tall * 0.3);
    const cx = Math.cos(tx), sx = Math.sin(tx), cy = Math.cos(ty), sy = Math.sin(ty);
    const ex: V3 = [cx, 0, -sx], ey = tiltUnit([-sx * sy * 0, cy, -sy]), ez = tiltUnit(tiltCross(ex, ey)), ey2 = tiltCross(ez, ex);
    const into = (a: V3): V3 => [tiltDot(a, ex), tiltDot(a, ey2), tiltDot(a, ez)];
    const far = TILT_FAR * Math.max(plate.wide, plate.tall * TILT_LIFT), el = Math.asin(TILT_LIFT) + 0.05 * (v - 0.5) - (rise * room * 0.55) / far, yaw = 0.05 - 0.10 * v, ce = Math.cos(el), se = Math.sin(el);
    const e0 = el + (rise * room * 0.55) / far, f0: V3 = [-Math.sin(yaw) * Math.cos(e0), Math.cos(yaw) * Math.cos(e0), -Math.sin(e0)];
    const f: V3 = [-Math.sin(yaw) * ce, Math.cos(yaw) * ce, -se], r: V3 = [Math.cos(yaw), Math.sin(yaw), 0], u = tiltCross(r, f);
    const eye: V3 = [-f0[0] * far, -f0[1] * far, -f0[2] * far - jolt * far * 0.014];
    const zoom = (far / (plate.tall * TILT_LIFT * 0.5)) * ((1.0 + 0.012 * v) / (1.0 + (rise * room) / (plate.tall * TILT_LIFT)));
    return { eye: into(eye), camF: into(f), camR: into(r), camU: into(u), lens: [zoom * (plate.tall * TILT_LIFT) / plate.wide, zoom], toWorld: [ex[0], ex[1], ex[2], ey2[0], ey2[1], ey2[2], ez[0], ez[1], ez[2]], into, far };
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!world || ['*', 'size', 'font', 'text', 'seed', 'spare'].some((k) => changed.has(k))) lay();
      return plate.glyphs;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, quality }) {
      const { opts: o, score: s } = host;
      wake();
      // Past the hold either the way out is played or a visitor's take goes on: two different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold); }
      const st = sim!.at(clock), show = Math.min(t, leaving ? s.end : s.hold), H = g.canvas.height;
      const rate = at(s, 'rate', show), lead = (clock - Math.floor(clock / TILT_DT + 1e-6) * TILT_DT) * rate, open = rate / 150;
      const cam = pose(st, show), a = (o.light * Math.PI) / 180, drift = at(s, 'lamp', show);
      const L0 = tiltUnit([Math.sin(a) * 0.95, Math.cos(a) * 0.72, 1.25]), toLight = cam.into(L0);
      const px = (plate.tall * TILT_LIFT) / H, { floor, RED } = world!, N = plate.total, p = st.p, S = TILT_STRIDE;

      /* furthest away first, so that nearer ones lie over them */
      let n = 0;
      for (let i = 0; i < N; i++) {
        if (st.mode[i] === TILT_GONE) continue;
        const b = i * S, x = p[b] - cam.eye[0], y = p[b + 1] - cam.eye[1], z = p[b + 2] - cam.eye[2];
        const far = x * cam.camF[0] + y * cam.camF[1] + z * cam.camF[2], u = (x * cam.camR[0] + y * cam.camR[1] + z * cam.camR[2]) / far * cam.lens[0];
        if (Math.abs(u) > 1.12) continue;
        order[n++] = Math.round((4 * cam.far - far) * 4096) * 4096 + i;
      }
      const seen = order.subarray(0, n).sort();
      world!.around(st, beside);
      const { ball, go, turned } = data;
      let red = [0, 0, -99], shown = 0;
      const fallen = st.mode[RED] === TILT_LIES ? tiltFallen(s) : 1e9;
      for (let k = 0; k < n; k++) {
        const i = seen[k] % 4096, b = i * S, e = k * 4;
        ball[e] = p[b] + p[b + 3] * lead; ball[e + 1] = p[b + 1] + p[b + 4] * lead; ball[e + 2] = p[b + 2] + p[b + 5] * lead + (i === RED ? TILT_RED - 1 : 0); ball[e + 3] = i === RED ? TILT_RED : 0;
        const v = Math.sqrt(p[b + 3] ** 2 + p[b + 4] ** 2 + p[b + 5] ** 2) * open, f = v > 3.6 ? (open * 3.6) / v : open;
        go[e] = p[b + 3] * f; go[e + 1] = p[b + 4] * f; go[e + 2] = p[b + 5] * f;
        for (let q = 0; q < 4; q++) turned[e + q] = p[b + 6 + q];
        for (let j = 0; j < 5; j++) { const to = data[`n${j}`]; for (let q = 0; q < 4; q++) to[e + q] = beside[i * 20 + j * 4 + q]; }
        if (st.mode[i] === TILT_LIES && show > fallen && show < fallen + 1.4) {
          /* and the knock runs through all the others */
          const d = Math.hypot(p[b] - p[RED * S], p[b + 1] - p[RED * S + 1]) / plate.wide, x = show - fallen - d * 0.42;
          if (x > 0 && i !== RED) ball[e + 2] += (0.85 / (1 + d * 1.5)) * Math.exp(-x * 9) * Math.abs(Math.sin(x * 17));
        }
        const z = ball[e + 2];
        low[e] = ball[e]; low[e + 1] = ball[e + 1]; low[e + 2] = z; low[e + 3] = z < floor + 0.45 || world!.pocket(p[b], p[b + 1]) ? o.depth : 0;
        if (i === RED) { red = [ball[e], ball[e + 1], z]; shown = z > -2 ? 1 : 0; }
      }
      for (const name of tiltSlots.slice(1)) balls!.update(name, data[name]);
      shadows!.update('ball', low);
      shadows!.update('go', go);

      /* ---- what the balls take from the plate ---- */
      const x0 = -plate.wide * 0.55 - 6, x1 = plate.right + 1, y0 = plate.near - 1, y1 = plate.tall * 0.6 + 6;   // at the far side the camera sees further
      const field = [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2], fine = clamp(0.62 / px, 1.6, 5) * (quality > 0.6 ? 1 : 0.8);
      g.resize(shade, Math.round(field[2] * 2 * fine), Math.round(field[3] * 2 * fine));
      gl.disable(gl.DEPTH_TEST);
      g.begin(shade, [1, 1, 1, 1]);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
      dusk.use({ field, toLight });
      g.draw(shadows!, gl.TRIANGLE_STRIP, n);
      g.blend('off');

      /* ---- the plate, then the balls ---- */
      const [gr, gg, gb, ga] = linear(o.ground), paint = linear(o.last).slice(0, 3), metal = linear(o.steel).slice(0, 3), bare = ga < 0.5;
      const ground = bare ? [0.9, 0.9, 0.89] : [gr, gg, gb], dark = Math.max(...ground) < 0.2;
      const look = {
        shade, relief, field, map: [0, 0, plate.gw / plate.fine / 2, plate.gh / plate.fine / 2], slab: [plate.right, plate.near, 3.4, 17],
        eye: cam.eye, camR: cam.camR, camU: cam.camU, camF: cam.camF, lens: cam.lens, px, toLight, ground, floorColor: ground.map((c) => c * (dark ? 0.6 : 0.93)),
        deepest: o.depth, bare: bare ? 1 : 0, flat_: (toLight[2] / L0[2]) ** 0.8, rouge: [...red, shown], paint, metal, polish: o.polish, seat: [plate.slots[plate.count * 2 - 2], plate.slots[plate.count * 2 - 1]],
        toWorld: cam.toWorld, reachUp: 0.55 / Math.max(plate.wide, plate.tall),
        keyBox: [Math.sin(a) * 1.0 + 0.22 * drift, 0.62 * Math.cos(a) + 0.02, 0.74, 0.58], strip: [1.45 - 0.3 * drift, 0.1, 0.10, 1.1], front: [0.2, -2.6, 1.6, 0.5], power: [2.6, 0.95, 0.5],
        many: quality > 0.75 ? 7 : quality > 0.45 ? 3 : 2,
      };
      g.begin(null);
      board.use(look);
      g.draw();
      g.blend('over');
      steel.use(look);
      g.draw(balls!, gl.TRIANGLE_STRIP, n);
      g.blend('off');
    },
    dispose() { gl.deleteTexture(relief.tex); g.dispose(); },
  };
}

export const tilt = define({
  id: 'tilt',
  params: tiltParams,
  score: tiltScore,
  mount: tiltMount,
  poster: 0.8,
  ratio: 0.5,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3.2,
  say: (o) => o.text.replace(/\s+/g, ' ').trim(),
});
