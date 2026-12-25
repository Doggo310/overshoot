import {
  GL, Sim, at, clamp, color, define, font, hash, mix, num, pick, quadVert, rgba, smooth, text,
  type Host, type Key, type Mesh, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { swarmWord, type SwarmWord } from './setting';
import { SWARM_DT, swarmWorld, type SwarmState, type SwarmWorld } from './flock';
import { swarmLand } from './land';
import { swarmBirdFrag, swarmBirdVert, swarmLoneFrag, swarmLoneVert, swarmSkyFrag } from './shaders';

/**
 * Swarm: some thousands of starlings over a flat horizon at dusk, and one falcon. It stoops, the flock tears open round it,
 * streams together behind it and for a while flies as a word; then it turns, and the word pours away.
 */
const swarmParams = {
  text: text('AS ONE', '文字', { max: 40, multiline: true, hint: '可換行；留空會排成一個環' }),
  font: font('900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  count: num(9000, '鳥的數量', { min: 1500, max: 10000, step: 100, unit: '隻', hint: '字太小時會自動減少' }),
  size: num(1, '鳥的大小', { min: 0.7, max: 1.8, step: 0.05, unit: '×' }),
  ink: color('#0a0a0a', '鳥和地面顏色'),
  sky: color('#e6e5e2', '天空顏色', { clear: true }),
  hunter: color('#f0240a', '獵隼顏色'),
  land: pick('pylon', '地平線', { pylon: '電塔', trees: '樹林', none: '只有天空' }),
  loose: num(1, '鬆散', { min: 0, max: 2, hint: '低：緊密成團；高：散成煙' }),
  fear: num(1, '驚嚇範圍', { min: 0.4, max: 1.8, unit: '×', hint: '獵隼經過時讓開多大' }),
  wave: num(1, '暗波', { min: 0, max: 1.5, unit: '×', hint: '一隻側身，旁邊跟著側身，一路傳過去' }),
  haze: num(0.55, '空氣感', { min: 0, max: 1, hint: '遠的鳥淡多少' }),
  near: num(1, '鏡頭前的鳥', { min: 0, max: 1, hint: '從鏡頭前掠過的失焦影子；0 = 沒有' }),
};
type SwarmOptions = Values<typeof swarmParams>;

/** Keys through given places, with one continuous speed; the last place is the first one, a round later. */
function swarmGlide(p: readonly (readonly [number, number])[]): Key[] {
  const n = p.length, first = p[0], last = p[n - 1], slope = p.map(([t, v], i) => {
    const a = i ? p[i - 1] : [first[0] - last[0] + p[n - 2][0], first[1] - last[1] + p[n - 2][1]], b = i < n - 1 ? p[i + 1] : [last[0] + p[1][0], last[1] + p[1][1]];
    return 2 / ((t - a[0]) / (v - a[1]) + (b[0] - t) / (b[1] - v));
  });
  return p.map(([t, v], i) => {
    if (i === n - 1) return { t, v };
    const [t1, v1] = p[i + 1], m = (v1 - v) / (t1 - t);
    return { t, v, e: [1 / 3, slope[i] / m / 3, 2 / 3, 1 - slope[i + 1] / m / 3] };
  });
}

function swarmScore(): Score {
  const fold = 1.02, strike = 1.52, hold = 5.5, back = hold + 0.42, end = 8;
  const beat = (...at: number[]): Key[] => [{ t: 0, v: 0, e: 'hold' }, ...at.flatMap((t): Key[] => [{ t, v: 1, e: 'hold' }, { t: t + 0.07, v: 0, e: 'hold' }])];
  return {
    tracks: {
      falcon: { label: '獵隼航線', count: 1, keys: swarmGlide([
        [0, 0], [fold, 1], [strike, 2], [strike + 0.24, 3], [strike + 0.5, 4], [strike + 0.78, 5], [strike + 1.12, 6], [strike + 1.5, 7], [strike + 1.95, 8], [4.6, 9], [hold - 0.1, 10], [hold + 0.18, 11], [back, 12], [back + 0.26, 13], [back + 0.62, 14], [back + 0.98, 15], [back + 1.34, 16], [end - 0.4, 17], [end, 18],
      ]) },
      write: { label: '成字', count: 1, keys: [{ t: strike + 0.5, v: 0, e: [0.4, 0, 0.6, 1] }, { t: strike + 1.62, v: 1 }] },
      pour: { label: '散開', count: 1, keys: [{ t: hold, v: 0, e: [0.3, 0.1, 0.7, 0.9] }, { t: hold + 0.85, v: 1 }] },
      ripple: { label: '暗波', count: 1, keys: beat(0.04, 0.4, 0.8, 1.2, 2.05, 4.05, 4.9, 7.42) },
      zoom: { label: '鏡頭距離', count: 1, keys: [{ t: 0, v: 1.0, e: [0.4, 0, 0.5, 1] }, { t: strike, v: 1.045, e: [0.4, 0, 0.3, 1] }, { t: strike + 1.7, v: 0.985, e: 'linear' }, { t: hold, v: 1.01, e: [0.4, 0, 0.6, 1] }, { t: end, v: 1.0 }] },
      pan: { label: '鏡頭跟隨', count: 1, keys: [{ t: 0, v: 0.1, e: [0.4, 0, 0.5, 1] }, { t: strike + 0.2, v: -0.55, e: [0.3, 0, 0.3, 1] }, { t: strike + 1.8, v: 0, e: 'linear' }, { t: hold, v: 0.1, e: [0.4, 0, 0.5, 1] }, { t: back + 0.4, v: -0.35, e: [0.4, 0, 0.5, 1] }, { t: end, v: 0.1 }] },
      lens: { label: '掠過鏡頭', count: 1, keys: [{ t: strike + 0.02, v: 0, e: 'linear' }, { t: strike + 0.95, v: 1, e: 'hold' }, { t: back + 0.05, v: 1, e: 'linear' }, { t: back + 1, v: 2 }] },
    },
    marks: [{ t: fold, label: '收翅' }, { t: strike, label: '穿過' }, { t: strike + 1.75, label: '成字' }, { t: hold, label: '折返' }, { t: back, label: '散開' }],
    hold, end,
  };
}

/** Starlings that flee past the lens: when and how long (on the track), from where (half widths, y) to where at the lens (half stage heights), tilt. */
const SWARM_CLOSE: readonly (readonly number[])[] = [
  [0.0, 0.52, 0.1, 0.1, 0.12, 0.035, -0.7], [0.1, 0.56, 0.05, 0.0, -0.11, -0.05, 0.5], [0.02, 0.66, 0.15, 0.2, -0.02, 0.085, 0.3],
  [1.0, 0.7, 0.3, 0.1, -0.1, 0.05, 0.6], [1.12, 0.74, 0.2, 0.05, 0.12, -0.045, -0.4],
];

/** Distance from the lens to the flock, in half stage heights: a long lens. */
const SWARM_EYE = 4.6;
const SWARM_ROW = 256;

function swarmMount(host: Host<SwarmOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const sky = g.program(quadVert, swarmSkyFrag), birds = g.program(swarmBirdVert, swarmBirdFrag), lone = g.program(swarmLoneVert, swarmLoneFrag);
  const data: Tex = { tex: gl.createTexture()!, width: 0, height: 0 };
  let land: Tex | null = null, mesh: Mesh | null = null;
  let word: SwarmWord | null = null, world: SwarmWorld | null = null, sim: Sim<SwarmState> | null = null;
  let words = 0, simKey = '', leaving = true;
  let pose = new Float32Array(0);

  const camera = (t: number) => {
    const s = host.score, wide = host.width / host.height, p = at(s, 'pan', t);
    return [p * 0.085 * Math.min(wide, 1.5), 0.012 * Math.sin((t / s.end) * 6.28319) + 0.02 * p, SWARM_EYE, at(s, 'zoom', t)];
  };
  const spot = (x: number, y: number, t: number): [number, number] => {
    const [cx, cy, , zoom] = camera(t);
    return [cx + ((x * 2 - 1) * host.width) / host.height / zoom, cy + (1 - y * 2) / zoom];
  };

  function wake() {
    const o = host.opts, s = host.score, key = JSON.stringify([words, o.loose, o.fear, o.wave, s.hold, s.end, s.tracks]);
    if (key === simKey) return;
    simKey = key;
    world = swarmWorld(word!, { loose: o.loose, fear: o.fear, wave: o.wave, seed: o.seed, end: s.end }, (time) => {
      const t = leaving ? time : Math.min(time, s.hold - 0.05), round = t > s.end ? t - s.end : t;
      return { round: at(s, 'falcon', round), write: at(s, 'write', t), pour: at(s, 'pour', t), ripple: at(s, 'ripple', round), body: t > s.hold - 0.02 ? t - s.end : t };
    }, (x, y, t) => spot(x, y, leaving ? t : Math.min(t, s.hold)), SWARM_EYE);
    sim = new Sim<SwarmState>({ dt: SWARM_DT, every: 16, init: world.init, clone: world.clone, advance: world.advance }, host.input);
  }

  function lay() {
    const o = host.opts;
    word = swarmWord(o.text, o.font, host.width, host.height, o.count, o.size, o.seed);
    words++;
    const N = word.count, rows = Math.ceil(N / SWARM_ROW);
    pose = new Float32Array(rows * SWARM_ROW * 12);
    const corners = new Float32Array(N * 12), index = new Uint16Array(N * 6);
    for (let i = 0; i < N; i++) {
      corners.set([0, 0, i, 1, 0, i, 0, 1, i, 1, 1, i], i * 12);
      index.set([0, 1, 2, 2, 1, 3].map((k) => k + i * 4), i * 6);
      pose[i * 12 + 3] = hash(i, 11, o.seed); pose[i * 12 + 7] = hash(i, 12, o.seed); pose[i * 12 + 11] = 0.86 + 0.28 * hash(i, 13, o.seed);
    }
    mesh?.dispose();
    mesh = g.mesh({ seat: { size: 3, data: corners } }, ['seat'], index);
    gl.bindTexture(gl.TEXTURE_2D, data.tex);
    data.width = SWARM_ROW * 3; data.height = rows;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, data.width, rows, 0, gl.RGBA, gl.FLOAT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  }

  type V3 = [number, number, number];
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  /** One large bird. `fold` 0 = wings spread, 1 = closed for the stoop. */
  function drawLone(mid: [number, number], f: V3, up: V3, s: number, flap: number, fold: number, trail: [number, number], ink: number[], soft: number, dark: number, broad: boolean, W: number, H: number) {
    const r = unit(cross(f, up)), u = cross(r, f), px = (a: number, b: number, c: number): [number, number] => [mid[0] + (f[0] * a + r[0] * b + u[0] * c) * s, mid[1] + (f[1] * a + r[1] * b + u[1] * c) * s];
    /* long hands, wrists well forward: a sickle. In the stoop they close along the body. */
    const wrist = (e: number) => px(mix(0.13, 0.1, fold), e * mix(0.21, 0.08, fold), Math.sin(flap) * 0.1 * (1 - fold)), tip = (e: number) => px(mix(-0.1, -0.34, fold), e * mix(0.52, 0.06, fold), (Math.sin(flap * 1.2) * 0.32 - 0.02) * (1 - fold));
    const joints = new Float32Array([...px(0.24, 0, 0), ...px(broad ? -0.27 : -0.34, 0, 0), ...px(0.06, -0.02, 0), ...px(0.06, 0.02, 0), ...wrist(-1), ...wrist(1), ...tip(-1), ...tip(1), ...px(0.06, 0, 0), ...px(broad ? -0.2 : -0.03, 0, 0)]);
    const seen = Math.abs(u[2]) * 0.8 + 0.2;   // the chord of the wing, seen from below or from the side
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < 16; i += 2) { x0 = Math.min(x0, joints[i]); x1 = Math.max(x1, joints[i]); y0 = Math.min(y0, joints[i + 1]); y1 = Math.max(y1, joints[i + 1]); }
    // So many looks through the open shutter, and so soft each of them, that nobody can count them.
    const run = Math.hypot(...trail), looks = Math.max(1, Math.min(24, Math.ceil(run / (1.2 + soft * 0.4)))), veil = Math.max(soft, looks > 1 ? (run / looks) * 3 : 0);
    const p = s * 0.07 + veil + 1, tx = Math.abs(trail[0]) / 2, ty = Math.abs(trail[1]) / 2;
    lone.use({ joints, girth: [0.037 * s, 0.04 * s * seen, 0.036 * s * seen, broad ? 0.022 * s : 0.009 * s], trail, ink, soft: veil, dark, looks, broad: broad ? 1 : 0, view: [W, H], box: [x0 - p - tx, y0 - p - ty, x1 + p + tx, y1 + p + ty] });
    gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  return {
    layout(changed) {
      const o = host.opts, any = (...k: string[]) => k.some((q) => changed.has(q));
      host.needFont(o.font, o.text);
      if (!word || any('*', 'size', 'font', 'text', 'seed', 'count')) lay();
      if (!land || any('*', 'size', 'land')) { if (land) gl.deleteTexture(land.tex); land = g.texture(swarmLand(o.land, host.width, host.height), { mipmap: true }); }
      return Math.max(1, word!.glyphs);
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, quality }) {
      const { opts: o, score: s } = host;
      // Past the hold either the way out is played or a visitor's take goes on: two different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim?.forget(s.hold - 0.1); }
      wake();
      const W = g.canvas.width, H = g.canvas.height, wide = host.width / host.height;
      // One step ahead of the clock: every frame lies between two steps.
      const state = sim!.at(clock + SWARM_DT), m = clamp(clock / SWARM_DT - Math.floor(clock / SWARM_DT + 1e-6));
      world!.pose(state, m, pose);
      gl.bindTexture(gl.TEXTURE_2D, data.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, data.width, data.height, gl.RGBA, gl.FLOAT, pose);

      const lens = camera(t), [r, gg, b, a] = rgba(o.sky), ink = rgba(o.ink).slice(0, 3), open = 0.5 / 24;
      g.blend('off');
      g.begin(null, null);
      sky.use({ land: land!, sky: [r, gg, b], ink, pan: [lens[0] * 0.45, lens[1] * 0.45, 1 / lens[3], 0.94 / lens[3]], wide, bare: a < 0.5 ? 1 : 0, drift: 0.02 * Math.sin((t / s.end) * 6.28319), foot: -0.78 });
      g.draw();
      g.blend('over');
      birds.use({ flock: data, lens, view: [W, H, 0, s.end], span: word!.span, open, clock: t === clock ? t : clock, haze: o.haze, beats: 9 * s.end, minimum: quality < 0.4 ? 0.02 : 0.0, ink });
      g.draw(mesh!);

      /* the falcon */
      const [fx, fy, fz, fu, fv, fw, ax, ay, az] = world!.falcon(state, m), k = (lens[2] / (lens[2] - fz)) * lens[3] * H * 0.5;
      const rush = Math.hypot(fu, fv, fw), fold = smooth(1.5, 2.9, rush) * (0.6 + 0.4 * smooth(0.1, -0.5, fv / (rush + 1e-6))), f = unit([fu + 1e-4, fv, fw * 0.35]);
      const paint = rgba(o.hunter).slice(0, 3), size = Math.max(word!.span * 4.6, 0.13 * Math.min(1, 0.45 + 0.45 * wide)) * k, beat = Math.sin((clock / s.end) * 27 * 6.28319) * 0.5 * smooth(-0.1, 0.5, f[1]);
      drawLone([(fx - lens[0]) * k, (fy - lens[1]) * k], f, unit([ax * 0.12, ay * 0.12 + 0.7, az * 0.12 + 1.0]), size, 0.1 + beat, fold, [fu * k * open * 0.6, fv * k * open * 0.6], paint, 1.0, 1.0, false, W, H);

      /* the ones that flee towards us: out of the flock, past the lens, out of focus, gone */
      const pass = at(s, 'lens', t);
      if (o.near > 0 && t === clock) for (const [i, [from, takes, x0, y0, x1, y1, tilt]] of SWARM_CLOSE.entries()) {
        const place = (q: number): [number, number, number] => { const z = SWARM_EYE * 0.96 * q, near = (SWARM_EYE / (SWARM_EYE - z)) * lens[3]; return [(mix(x0 * wide, x1, q) - lens[0]) * near, (mix(y0, y1, q) - 0.05 * Math.sin(q * 9) - lens[1]) * near, near]; };
        const q = (pass - from) / takes;
        if (q <= 0.3 || q >= 1) continue;
        const [x, y, near] = place(q), speed = (at(s, 'lens', t + 0.01) - at(s, 'lens', t - 0.01)) / 0.02 / takes, [xb, yb] = place(Math.min(0.999, q + 0.01)), dx = (xb - x) * 100, dy = (yb - y) * 100;
        const big = 0.05 * near * H * 0.5, soft = 1 + (near - 1) * 0.0045 * H;
        if (Math.abs(x) - (big * 2) / H > wide * 1.1 || Math.abs(y) - (big * 2) / H > 1.1) continue;
        drawLone([x * H * 0.5, y * H * 0.5], unit([x1 - x0 * wide + 0.15 * Math.sign(dx), y1 - y0, 0.75]), unit([tilt, 0.8, -1.1]), big, 0.2 + 0.8 * Math.sin(q * 22 + i * 2), 0, [dx * speed * open * H * 0.13, dy * speed * open * H * 0.13], ink, soft, o.near * smooth(0.3, 0.45, q) * 0.92, true, W, H);
      }
    },
    dispose: () => g.dispose(),
  };
}

export const swarm = define({
  id: 'swarm',
  params: swarmParams,
  score: swarmScore,
  mount: swarmMount,
  poster: 0.72,
  ratio: 0.675,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3,
  say: (o) => o.text,
});
