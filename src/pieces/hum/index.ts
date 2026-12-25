import {
  GL, at, clamp, color, curves, define, font, linear, mix, num, pick, quadVert, smooth, text,
  type Host, type Renderer, type Score, type Values,
} from '../../core';
import { humPlate, type HumPlate } from './plate';
import { HUM_DT, HUM_G, HUM_N, HumReel, humWorld, type HumState } from './sand';
import { humBowFrag, humGrainFrag, humGrainVert, humHeapFrag, humLightFrag, humMapFrag, humMapVert, humPlateFrag, humTipFrag } from './shaders';

/**
 * Hum: a plate of black steel, strewn with sand and played with a bow. Every grain is thrown by the plate under it and
 * comes to rest where the plate is still, so each note draws its figure; the still places of the last one are a word.
 */
const humParams = {
  text: text('HOLD STILL', '文字', { max: 40, multiline: true, hint: '可換行；留空時最後一個圖形也是真的振型' }),
  font: font('900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  shape: pick('square', '板形', { square: '方板', round: '圓板' }),
  high: num(1, '音高', { min: 0, max: 4, step: 1, hint: '越高，前三個圖形的線越細密' }),
  grains: num(45000, '沙量', { min: 15000, max: 60000, step: 1000, unit: '粒' }),
  coarse: num(1, '沙粒粗細', { min: 0.8, max: 1.5, unit: '×' }),
  power: num(1, '力道', { min: 0.4, max: 1.8, unit: '×', hint: '板子抖得多大力；越大跳得越高、線越細' }),
  tidy: num(0.7, '收束', { min: 0, max: 1, hint: '低：沙到處亂竄；高：很快就排成線' }),
  sand: color('#f4f4f2', '沙的顏色'),
  plate: color('#0a0a0a', '板的顏色', { hint: '黑是氧化鋼板；淺色是琺瑯' }),
  bow: color('#f0240a', '琴弓顏色'),
  ground: color('#0a0a0a', '背景', { clear: true }),
  light: num(0, '燈的方向', { min: -90, max: 90, step: 1, unit: '°' }),
};
type HumOptions = Values<typeof humParams>;

function humScore(): Score {
  /* long, short, shorter, silence, word */
  const a = 0.38, b = 1.66, c = 2.42, w = 3.52, hold = 6.55, hit = hold + 0.42, end = hold + 1.95;
  return {
    tracks: {
      mode: { label: '振型', count: 1, keys: [{ t: b, v: 0, e: 'linear' }, { t: b + 0.2, v: 1, e: 'hold' }, { t: c, v: 1, e: 'linear' }, { t: c + 0.16, v: 2, e: 'hold' }, { t: w, v: 2, e: 'linear' }, { t: w + 0.15, v: 3 }] },
      drive: { label: '運弓力道', count: 1, keys: [
        { t: a, v: 0, e: curves.settle }, { t: a + 0.14, v: 1, e: 'linear' }, { t: a + 0.7, v: 0.85, e: curves.swing }, { t: a + 0.88, v: 0, e: 'hold' },
        { t: b, v: 0, e: curves.snap }, { t: b + 0.08, v: 1, e: 'linear' }, { t: b + 0.54, v: 0.9, e: curves.swing }, { t: b + 0.67, v: 0, e: 'hold' },
        { t: c, v: 0, e: curves.snap }, { t: c + 0.06, v: 1, e: 'linear' }, { t: c + 0.56, v: 0.9, e: curves.swing }, { t: c + 0.68, v: 0, e: 'hold' },
        { t: w, v: 0, e: curves.settle }, { t: w + 0.12, v: 1, e: 'linear' }, { t: w + 0.62, v: 0.92, e: [0.4, 0, 0.6, 1] }, { t: w + 0.92, v: 0.6, e: 'linear' }, { t: w + 1.3, v: 0.55, e: curves.swing }, { t: w + 1.52, v: 0 },
      ] },
      bow: { label: '琴弓', count: 1, unit: '×', keys: [
        { t: 0, v: 0.9, e: 'linear' }, { t: a, v: 0.86, e: [0.3, 0.1, 0.6, 1] }, { t: a + 1, v: -0.7, e: 'linear' }, { t: b, v: -0.74, e: [0.2, 0.2, 0.6, 1] }, { t: b + 0.6, v: 0.62, e: 'linear' },
        { t: c, v: 0.64, e: [0.2, 0.2, 0.6, 1] }, { t: c + 0.56, v: -0.4, e: 'linear' }, { t: c + 0.7, v: -0.44, e: curves.swing }, { t: w - 0.06, v: -0.95, e: [0.25, 0.1, 0.6, 1] }, { t: w + 1.25, v: 0.95, e: 'linear' }, { t: hold, v: 0.9 }, { t: end, v: 0.9 },
      ] },
      lift: { label: '弓離開板子', count: 1, keys: [
        { t: 0, v: 0.05, e: curves.swing }, { t: a - 0.04, v: 0, e: 'hold' }, { t: c + 0.7, v: 0, e: curves.swing }, { t: c + 0.88, v: 0.07, e: curves.swing }, { t: w, v: 0, e: 'hold' }, { t: w + 1.3, v: 0, e: [0.5, 0, 0.6, 1] }, { t: w + 2, v: 1, e: 'hold' }, { t: hold - 0.1, v: 1, e: [0.3, 0, 0.4, 1] }, { t: hit - 0.12, v: 0.3, e: curves.gather }, { t: hit, v: -0.02, e: curves.settle }, { t: hit + 0.3, v: 0.12, e: curves.swing }, { t: end, v: 0.05 },
      ] },
      ring: { label: '餘音', count: 1, keys: [{ t: w + 0.95, v: 0, e: 'linear' }, { t: w + 1.5, v: 1, e: 'linear' }, { t: hold, v: 0.7, e: 'linear' }, { t: hit, v: 0 }] },
      strike: { label: '敲擊', count: 1, keys: [{ t: hold, v: 0, e: 'hold' }, { t: hit, v: 1 }] },
      slow: { label: '沙的時間', count: 1, unit: '×', keys: [{ t: hit + 0.03, v: 1, e: [0.2, 0.6, 0.3, 1] }, { t: hit + 0.16, v: 0.2, e: 'linear' }, { t: hit + 0.62, v: 0.16, e: [0.6, 0, 0.7, 0.4] }, { t: hit + 0.95, v: 1 }] },
      pitch: { label: '鏡頭俯角', count: 1, unit: '°', keys: [
        { t: 0, v: 15, e: 'linear' }, { t: a, v: 17, e: curves.swing }, { t: a + 1.0, v: 42, e: 'linear' }, { t: b, v: 43, e: curves.swing }, { t: c, v: 54, e: curves.swing }, { t: w, v: 47, e: curves.swing }, { t: w + 1.15, v: 74, e: 'linear' }, { t: hold, v: 77, e: [0.7, 0, 0.3, 1] }, { t: hit + 0.12, v: 12, e: 'linear' }, { t: end, v: 15 },
      ] },
      near: { label: '鏡頭遠近', count: 1, unit: '×', keys: [
        { t: 0, v: 0.40, e: 'linear' }, { t: a, v: 0.42, e: curves.swing }, { t: a + 1.0, v: 0.93, e: 'linear' }, { t: b, v: 0.94, e: curves.swing }, { t: c, v: 0.98, e: curves.swing }, { t: w, v: 0.96, e: curves.swing }, { t: w + 1.15, v: 1, e: 'linear' }, { t: hold, v: 0.975, e: [0.7, 0, 0.3, 1] }, { t: hit + 0.12, v: 1.16, e: 'linear' }, { t: hit + 0.6, v: 1.12, e: [0.45, 0, 0.5, 1] }, { t: end, v: 0.40 },
      ] },
    },
    marks: [{ t: a, label: '起弓' }, { t: b, label: '換音' }, { t: c, label: '再高' }, { t: w, label: '成字' }, { t: hit, label: '敲板' }],
    hold,
    end,
  };
}

/** The lamp stands low: a ridge a few grains high throws a long shadow. */
const HUM_LAMP = (20 * Math.PI) / 180;
const HUM_TAN = Math.tan((13.5 * Math.PI) / 180);
/** When the last note starts, and how long the bow stays on it. */
const humLast = (s: Score): [number, number] => {
  const k = s.tracks.mode.keys, d = s.tracks.drive.keys, from = k[Math.max(0, k.length - 2)].t;
  return [from, Math.max(0.3, d[d.length - 1].t - from)];
};
const humDot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function humMount(host: Host<HumOptions>): Renderer {
  const g = new GL(host.canvas(), {});
  const { gl } = g;
  const plan = g.program(humMapVert, humMapFrag);
  const heaped = g.program(quadVert, humHeapFrag);
  const dusk = g.program(quadVert, humLightFrag);
  const slab = g.program(quadVert, humPlateFrag);
  const dots = g.program(humGrainVert, humGrainFrag);
  const wood = g.program(quadVert, humBowFrag);
  const tip = g.program(quadVert, humTipFrag);
  const map = g.target(8, 8), lit = g.target(8, 8), heap = g.target(8, 8, { float: true });
  const sand = { tex: gl.createTexture()!, width: 1, height: 1 };

  let plate!: HumPlate, sim: HumReel | null = null, ahead = 0;
  let plates = 0, simKey = '', leaving = true, fit = 4, sent: Float32Array | null = null, sentAt = -1;
  let sorted = new Float32Array(0), keys = new Uint16Array(0), slots = new Uint32Array(4097);
  /** The sand's own time against the film's: they part when the plate is struck. */
  let warp = new Float32Array(0);
  const WARP = 1 / 240;
  const own = (t: number) => {
    if (!leaving || t <= host.score.hold) return t;
    const x = (t - host.score.hold) / WARP, i = Math.min(warp.length - 2, Math.floor(x));
    return i < 0 ? t : warp[i] + (warp[i + 1] - warp[i]) * Math.min(1, x - i);
  };

  const camera = (t: number, far = fit) => {
    const s = host.score, tip = (at(s, 'pitch', t) * Math.PI) / 180, near = at(s, 'near', t), low = clamp((74 - (tip * 180) / Math.PI) / 58);
    const yaw = 0.06 + 0.2 * low, ce = Math.cos(tip), se = Math.sin(tip), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const f = [-sy * ce, cy * ce, -se], r = [cy, sy, 0], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const close = clamp((0.95 - near) / 0.5), up = at(s, 'strike', t) * (t > s.hold ? 1 : 0), look = [0.74 * close * plate.hx + 0.4 * low * (1 - low) * (1 - close), -0.30 * close * plate.hy, 0.1 * low + 0.3 * up * (1 - close)];
    const d = far * near;
    /* the blow goes through the stand and into the camera */
    const since = up ? t - s.tracks.strike.keys[s.tracks.strike.keys.length - 1].t : 0;
    if (since > 0) look[2] += 0.035 * Math.sin(since * 60) * Math.exp(-since * 13);
    return { eye: look.map((c, i) => c - f[i] * d), f, r, u, lens: [host.height / host.width / HUM_TAN, 1 / HUM_TAN], far: d };
  };
  type Cam = ReturnType<typeof camera>;
  const seen = (c: Cam, p: number[]) => { const d = [p[0] - c.eye[0], p[1] - c.eye[1], p[2] - c.eye[2]], w = Math.max(0.05, humDot(c.f, d)); return [(humDot(c.r, d) / w) * c.lens[0], (humDot(c.u, d) / w) * c.lens[1], w]; };
  const spot = (x: number, y: number, t: number): [number, number] => {
    const c = camera(t), a = (x * 2 - 1) / c.lens[0], b = (1 - y * 2) / c.lens[1], d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b), k = -c.eye[2] / d[2];
    return [clamp(c.eye[0] + d[0] * k, -plate.hx, plate.hx), clamp(c.eye[1] + d[1] * k, -plate.hy, plate.hy)];
  };

  function lay() {
    const o = host.opts;
    plate = humPlate(host.width, host.height, o);
    plates++;
    /* as near as the whole plate allows once the word stands */
    let lo = 1.5, hi = 14;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2, c = camera(host.score.hold, mid);
      const inside = [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([x, y]) => { const q = seen(c, [x * plate.hx * (plate.round ? 0.98 : 1), y * plate.hy * (plate.round ? 0.98 : 1), 0]); return Math.abs(q[0]) < (plate.round ? 0.97 : 0.95) && Math.abs(q[1]) < (plate.round ? 0.97 : 0.95); });
      if (inside) hi = mid; else lo = mid;
    }
    fit = hi;
    const n = plate.count, rows = Math.ceil(n / 256);
    sorted = new Float32Array(256 * rows * HUM_N); keys = new Uint16Array(n); sent = null;
    sand.width = 512; sand.height = rows;
    gl.bindTexture(gl.TEXTURE_2D, sand.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 512, rows, 0, gl.RGBA, gl.FLOAT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  }

  function wake() {
    const o = host.opts, s = host.score, key = JSON.stringify([plates, o.power, o.tidy, o.seed, s.hold, s.end, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    warp = new Float32Array(Math.ceil((s.end - s.hold) / WARP) + 2);
    warp[0] = s.hold;
    for (let i = 1; i < warp.length; i++) warp[i] = warp[i - 1] + WARP * at(s, 'slow', s.hold + (i - 0.5) * WARP);
    const blow = s.tracks.strike.keys.reduce((a, b) => (a.v > 0.5 ? a : b)).t, struck = own(blow);
    const world = humWorld({
      plate, power: o.power, tidy: o.tidy, seed: o.seed,
      cue: (t) => { const q = leaving ? t : Math.min(t, s.hold), note = at(s, 'mode', q); return { mode: Math.round(note), rattle: Math.min(1, Math.abs(note - Math.round(note)) * 6), drive: at(s, 'drive', q), struck: leaving && t >= struck - HUM_DT * 0.6 }; },
      last: humLast(s),
      pick: (x, y, t) => spot(x, y, leaving ? t : Math.min(t, s.hold)),
    });
    sim = new HumReel(world, host.input);
    sent = null;
    prepare();
  }

  /** While nothing else needs the page, the sand's film is worked out ahead, a few milliseconds at a time. */
  function prepare() {
    clearTimeout(ahead);
    const slice = () => { if (sim?.ahead(6, own(leaving ? host.score.end : host.score.hold))) ahead = window.setTimeout(slice, 24); };
    ahead = window.setTimeout(slice, 60);
  }

  /** The sand, furthest first, so that nearer grains cover it. */
  function send(st: HumState, cam: Cam, step: number) {
    const turn = Math.round(Math.atan2(cam.f[0], cam.f[1]) * 40) / 40, stamp = step * 1000 + turn;
    if (sent === st.g && sentAt === stamp) return;
    sent = st.g; sentAt = stamp;
    const { g: from } = st, n = plate.count, fx = Math.sin(turn), fy = Math.cos(turn), reach = Math.abs(fx) * plate.hx + Math.abs(fy) * plate.hy, per = 1023 / (2 * reach);
    slots.fill(0);
    for (let i = 0, q = 0; i < n; i++, q += HUM_N) {
      const k = 1 + (((reach - from[q + 2] * fx - from[q + 3] * fy) * per) | 0) * 4 + Math.min(3, from[q + 7]);
      keys[i] = k - 1; slots[k]++;
    }
    for (let i = 1; i < 4097; i++) slots[i] += slots[i - 1];
    for (let i = 0, q = 0; i < n; i++, q += HUM_N) {
      const to = slots[keys[i]]++ * HUM_N;
      for (let e = 0; e < HUM_N; e++) sorted[to + e] = from[q + e];
    }
    gl.bindTexture(gl.TEXTURE_2D, sand.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, sand.width, sand.height, gl.RGBA, gl.FLOAT, sorted);
  }

  /** The bow, leaning along the right-hand rim. */
  function drawBow(st: HumState, clock: number, t: number, cam: Cam, opens: Cam, shuts: Cam, focus: number, iris: number, side: number) {
    const s = host.score, W = g.canvas.width, H = g.canvas.height;
    /* a finger on the plate keeps the bow going to and fro; when it lets go the last note is played once more */
    const last = humLast(s), again = st.again >= 0 && st.again < last[1] + 0.6 ? last[0] + st.again : t, held = st.hand;
    const drive = mix(Math.max(at(s, 'drive', again), at(s, 'drive', again + 0.07)), 1, held), slide = mix(at(s, 'bow', again), 0.7 * Math.sin(clock * 5), held);
    /* far enough to be out of the picture, whatever its shape */
    const gone = Math.max(1.1, (fit * HUM_TAN * host.width) / host.height - plate.hx + 0.5);
    const off = (q: number) => 0.012 + 0.03 * (1 - clamp(drive * 6)) + gone * at(s, 'lift', again + q - t) * (1 - held), lift = off(t);
    const D = [-0.2, 0.62, 0.757], len = 2.6, at0 = [(plate.round ? 0.94 : plate.hx) + lift, plate.round ? -0.34 : -0.42 * plate.hy, 0], lead = slide * 0.9;
    const side0 = off(Math.max(0, t - 0.25 / 24)) - lift, side1 = off(Math.min(s.end, t + 0.25 / 24)) - lift;
    const px = (p: number[], r: number) => {
      const q = seen(cam, p), a = seen(opens, [p[0] + side0, p[1], p[2]]), b = seen(shuts, [p[0] + side1, p[1], p[2]]);
      const blur = (iris * Math.abs(q[2] - focus) / q[2]) * H + Math.abs(a[0] - b[0]) * W * 0.2;
      return [(q[0] * 0.5 + 0.5) * W, (q[1] * 0.5 + 0.5) * H, Math.max(0.6, (r * cam.lens[1] * 0.5 * H) / q[2]), 1 + blur * 2];
    };
    const along = (k: number, out: number) => [0, 1, 2].map((i) => at0[i] + D[i] * (k + lead) + (i === 0 ? out : 0));
    const stick: number[] = [];
    for (let i = 0; i < 9; i++) { const k = i === 8 ? 0.492 : (i / 8 - 0.5) * (i === 7 ? 1.25 : 1); stick.push(...px(along(k * len, i === 8 ? 0.012 : 0.042 + 0.03 * (k * 2) * (k * 2)), i === 8 ? 0.018 : 0.021 - 0.007 * (k + 0.5))); }
    const hair = [...px(along(-0.47 * len, 0), 0.009), ...px(along(0.485 * len, 0), 0.007)], frog = [...px(along(-0.47 * len, 0.05), 0.04), ...px(along(-0.41 * len, 0.05), 0.04)];
    wood.use({ view: [W, H], stick: new Float32Array(stick), hair: new Float32Array(hair), frog: new Float32Array(frog), paint: linear(host.opts.bow).slice(0, 3), lampSide: side, half_: [plate.hx, plate.hy], round_: plate.round ? 1 : 0, eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens: cam.lens, cut: [clamp((-lead / len + 0.5) * 8, 0, 8), clamp((-lead / len + 0.47) / 0.955)] });
    /* a bow is long and thin: draw it slice by slice, not with everything beside it */
    const all = [...stick, ...hair, ...frog], bones: number[][] = [];
    for (const [from, n] of [[0, 8], [9, 1], [11, 1]]) for (let i = from; i < from + n; i++) bones.push([...all.slice(i * 4, i * 4 + 4), ...all.slice(i * 4 + 4, i * 4 + 8)]);
    gl.enable(gl.SCISSOR_TEST);
    const slices = 10;
    for (let n = 0; n < slices; n++) {
      const y0 = Math.floor((n * H) / slices), y1 = Math.floor(((n + 1) * H) / slices);
      let x0 = W, x1 = 0;
      for (const [ax, ay, ar, as, bx, by, br, bs] of bones) {
        const fat = Math.max(ar + as, br + bs) + 1, k0 = ay === by ? 0 : clamp((y0 - fat - ay) / (by - ay)), k1 = ay === by ? 1 : clamp((y1 + fat - ay) / (by - ay));
        if (Math.max(ay, by) + fat < y0 || Math.min(ay, by) - fat > y1) continue;
        const u = mix(ax, bx, k0), v = mix(ax, bx, k1);
        x0 = Math.min(x0, u - fat, v - fat); x1 = Math.max(x1, u + fat, v + fat);
      }
      x0 = Math.max(0, Math.floor(x0)); x1 = Math.min(W, Math.ceil(x1));
      if (x1 <= x0) continue;
      gl.scissor(x0, y0, x1 - x0, y1 - y0);
      g.draw();
    }
    gl.disable(gl.SCISSOR_TEST);
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!plate || ['*', 'size', 'font', 'text', 'seed', 'shape', 'high', 'grains', 'coarse'].some((k) => changed.has(k))) lay();
      return 1;
    },
    onInput(t) { sim?.forget(t); clearTimeout(ahead); },
    draw({ t, clock, quality }) {
      const { opts: o, score: s } = host;
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; simKey = ''; }
      wake();
      const time = own(clock), step = Math.max(0, Math.floor(time / HUM_DT + 1e-6)), state = sim!.at(time);
      const W = g.canvas.width, H = g.canvas.height, cam = camera(t), open = 0.5 / 24;
      const opens = camera(Math.max(0, t - open / 5)), shuts = camera(Math.min(s.end, t + open / 5)); // the camera's own blur is kept short
      send(state, cam, step);

      const layer = plate.grain * 0.8, half_ = [plate.hx, plate.hy];
      /* the lamp goes round while the figures change, and comes to stand where every stroke has a bright side and a dark one */
      const said = humLast(s)[0], lamp = 40 * smooth(0, said, t) - 52 * smooth(said, said + 1.5, t) - 6 * smooth(said + 1, s.hold + 0.3, t) + 18 * smooth(s.hold, s.end, t);
      const turn = ((135 + o.light - lamp) * Math.PI) / 180, tilt = HUM_LAMP;
      const toLight = [Math.cos(turn) * Math.cos(tilt), Math.sin(turn) * Math.cos(tilt), Math.sin(tilt)];
      const flight = { sand, grav: HUM_G, layer, now: time };
      const fine = quality > 0.8 ? 1 : 0.7, mw = Math.round((plate.cx * fine) / 4) * 4, mh = Math.round((plate.cy * fine) / 4) * 4;
      g.resize(map, mw, mh); g.resize(lit, mw, mh);
      gl.disable(gl.DEPTH_TEST);
      g.blend('add');
      g.begin(map);
      const slant = [toLight[0] / toLight[2], toLight[1] / toLight[2]];
      gl.bindVertexArray(null);
      const cloud = state.struck && time < state.calm;
      for (const above of cloud ? [0, 1] : [0]) { plan.use({ ...flight, half_, slant, above }); gl.drawArrays(gl.POINTS, 0, plate.count); }
      if (cloud) {
        gl.bindTexture(gl.TEXTURE_2D, map.tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      g.blend('off');
      /* how many pixels a grain is wide decides whether light falls on grains or on the heap */
      const dense = (mw * mh) / (plate.cx * plate.cy), near_ = 0.2 + 0.8 * smooth(0.6, 3.0, (plate.grain * 0.56 * cam.lens[1] * 0.5 * H) / cam.far);
      g.resize(heap, mw >> 1, mh >> 1);
      g.begin(heap, null);
      heaped.use({ map, cell: [1 / plate.cx, 1 / plate.cy], dense });
      g.draw();
      g.begin(lit, null);
      dusk.use({ map, heap, dense, near_, texel: [1 / mw, 1 / mh], span: [2 * plate.hx, 2 * plate.hy], toLight, layer, cloud: cloud ? 1 : 0 });
      g.draw();

      const low = clamp((74 - at(s, 'pitch', t)) / 58), iris = 0.0025 + 0.022 * low * low, focus = cam.far * (1 - 0.05 * low);
      const view = [W, H], lens = { eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens: cam.lens, view, focus, iris };
      const [gr, gg, gb, ga] = linear(o.ground);
      let rush = 0;
      for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [c[0] * plate.hx, c[1] * plate.hy, 0], a = seen(opens, p), b = seen(shuts, p); rush = Math.max(rush, Math.hypot((a[0] - b[0]) * W, (a[1] - b[1]) * H) * 0.3); }
      g.begin(null);
      slab.use({
        ...lens, half_, corner_: plate.corner, round_: plate.round ? 1 : 0, thick: 0.05, bare: ga < 0.5 ? 1 : 0, rush, lit, heap, map, dense, near_1: near_, cloud: cloud ? 1 : 0, paint: linear(o.sand).slice(0, 3), steel: [0.276, 0.28, 0.287], coat: linear(o.plate).slice(0, 3), ground: [gr, gg, gb], toLight,
        lampA: [-1.1, 1.9, 1.5, 1.1],
      });
      g.draw();
      gl.bindTexture(gl.TEXTURE_2D, map.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      g.blend('over');
      const pace = leaving && t > s.hold ? at(s, 'slow', t) : 1;
      dots.use({ ...lens, ...flight, eye: opens.eye, camR: opens.r, camU: opens.u, camF: opens.f, eye2: shuts.eye, camR2: shuts.r, camU2: shuts.u, camF2: shuts.f, half_, open: open * pace * (state.struck ? 0.8 : 1), // a falling grain is fast enough as it is
        size: plate.grain * 0.56, lit, heap, toLight, near_, ring: at(s, 'ring', t), paint: linear(o.sand).slice(0, 3), key: 1.5, sunward: [humDot(toLight, cam.r), humDot(toLight, cam.u)] });
      gl.bindVertexArray(null);
      gl.drawArrays(gl.POINTS, 0, plate.count);
      drawBow(state, clock, t, cam, opens, shuts, focus, iris, -1);
      if (state.hand > 0) {
        const at0 = [state.hx, state.hy, 0.05], q = seen(cam, at0), r = (0.05 * cam.lens[1] * 0.5 * H) / q[2];
        const foot = seen(cam, [state.hx, state.hy, 0]), blur = iris * Math.abs(q[2] - focus) / q[2] * H;
        tip.use({ view, ball: [(q[0] * 0.5 + 0.5) * W, (q[1] * 0.5 + 0.5) * H, r, 1 + blur * 2], foot: [(foot[0] * 0.5 + 0.5) * W, (foot[1] * 0.5 + 0.5) * H], flat_: Math.max(0.2, -cam.f[2]), press: state.hand, paint: linear(o.bow).slice(0, 3), sunward: [humDot(toLight, cam.r), humDot(toLight, cam.u), -humDot(toLight, cam.f)] });
        const wide = Math.ceil(r * 2 + blur * 2 + 3);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(Math.floor((q[0] * 0.5 + 0.5) * W) - wide, Math.floor((q[1] * 0.5 + 0.5) * H) - wide, wide * 2, wide * 2);
        g.draw();
        gl.disable(gl.SCISSOR_TEST);
      }
      g.blend('off');
    },
    dispose() {
      clearTimeout(ahead);
      sim = null;
      gl.deleteTexture(sand.tex);
      g.dispose();
    },
  };
}

export const hum = define({
  id: 'hum',
  params: humParams,
  score: humScore,
  mount: humMount,
  poster: 0.86,
  ratio: 0.9,
  interactive: 'press',
  settle: 2.6,
  say: (o) => o.text.replace(/\s+/g, ' ').trim(),
});
