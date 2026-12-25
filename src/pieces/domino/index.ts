import {
  GL, Sim, at, clamp, color, curves, define, font, graphemes, linear, mix, num, quadVert, text,
  type Host, type Mesh, type Program, type Renderer, type Score, type Values,
} from '../../core';
import { DOMINO_LOOK, DOMINO_WIDE, dominoField, type DominoField } from './field';
import { DOMINO_DT, dominoFall, type DominoState } from './fall';
import { dominoFloorFrag, dominoFloorVert, dominoFrag, dominoOutFrag, dominoShadeFrag, dominoShadeVert, dominoTileFrag, dominoVert } from './shaders';

/**
 * Domino: some two thousand slabs, one push. Each one is a body on its own hinge and falls because the one behind it hit
 * it; the speed of the front is what comes out of that. The field stands in lines around the word, like a raked garden;
 * the word stands along its own strokes, falls last, and is written by falling: only its slabs are white on the back.
 */
const params = {
  text: text('STILL', '文字', { max: 40, multiline: true, hint: '可換行；留空就只剩一圈圈的場地' }),
  font: font('700 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  size: num(1, '骨牌大小', { min: 0.8, max: 1.6, step: 0.05, unit: '×', hint: '越小片數越多' }),
  gap: num(0.46, '間距', { min: 0.38, max: 0.54, hint: '相對骨牌高度；越密，倒下後疊得越高' }),
  air: num(1, '留白', { min: 0, max: 2, step: 0.05, unit: '×', hint: '場地一圈圈之間露出多少地板' }),
  thick: num(0.14, '厚度', { min: 0.08, max: 0.19, hint: '厚的站得穩，要推得更過去才會倒' }),
  weight: num(1, '份量', { min: 0.7, max: 1.6, step: 0.05, unit: '×', hint: '越重倒得越慢，整段也跟著變長' }),
  body: color('#0a0a0a', '骨牌顏色'),
  face: color('#f4f4f2', '字的背面', { hint: '字倒下後朝上的那一面' }),
  back: color('#0a0a0a', '場地的背面', { hint: '其他骨牌倒下後朝上的那一面' }),
  floor: color('#f0240a', '地板顏色'),
  polish: num(0.7, '拋光', { min: 0, max: 1 }),
  shade: num(1, '影子長度', { min: 0.5, max: 1.6, step: 0.05, unit: '×' }),
};
type DominoOptions = Values<typeof params>;

/** Seconds from the push until the last one lies, for weight 1. */
const RUN = 3;
/** The same for the longest stroke of a letter: many small ones are written faster. */
const dominoStroke = (letters: number) => 1.15 * Math.min(1, Math.sqrt(6 / letters));
/** How fast time runs while the first ones tip. */
const SLOW = 0.48;

function score(o: DominoOptions): Score {
  const letters = Math.max(1, graphemes(o.text.replace(/\s+/g, '')).length), each = Math.min(0.13, 1.5 / letters) * o.weight;
  const k = o.weight, go = 0.02, down = go + RUN * k, write = down - 1.15 * k, done = write + each * (letters - 1) + dominoStroke(letters) * k, hold = Math.max(down, done) + 1.95, end = hold + 1.66;
  return {
    tracks: {
      push: { label: '推第一片', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: go, v: 1 }] },
      pace: { label: '快慢', count: 1, unit: '×', keys: [{ t: 0, v: SLOW, e: 'linear' }, { t: go + 0.55 * k, v: SLOW, e: [0.4, 0, 0.6, 1] }, { t: go + 1.15 * k, v: 1, e: 'hold' }, { t: hold, v: 0.6 }] },
      write: { label: '寫字', count: letters, each, keys: [{ t: write, v: 0, e: 'linear' }, { t: write + 0.04, v: 1 }] },
      lift: { label: '全部扶起', count: 1, keys: [{ t: hold + 0.04, v: 0, e: [0.4, 0.1, 0.75, 0.9] }, { t: end - 0.45, v: 1 }] },
      camera: { label: '鏡頭升降', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: go + 0.6 * k, v: 0.02, e: [0.5, 0, 0.36, 1] }, { t: down - 0.45 * k, v: 1, e: 'hold' }, { t: hold + 0.12, v: 1, e: [0.55, 0, 0.25, 1] }, { t: end, v: 0 },
      ] },
      orbit: { label: '鏡頭繞行', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: go + 0.6 * k, v: 0.04, e: [0.45, 0, 0.42, 1] }, { t: down - 0.5 * k, v: 0.93, e: 'linear' }, { t: hold, v: 1.05, e: [0.6, 0, 0.3, 1] }, { t: end, v: 0 },
      ] },
      follow: { label: '跟焦', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: go + 0.6 * k, v: 0.025, e: [0.42, 0.1, 0.6, 0.98] }, { t: down - 0.5 * k, v: 1, e: 'hold' }, { t: hold + 0.12, v: 1, e: [0.5, 0, 0.3, 1] }, { t: end, v: 0 },
      ] },
      lamp: { label: '燈的高度', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: go + 0.8 * k, v: 0, e: curves.swing }, { t: down, v: 0.8, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 },
      ] },
    },
    marks: [{ t: go + 0.45 * k, label: '過了重心' }, { t: write, label: '落筆' }, { t: Math.max(down, done), label: '全倒' }, { t: hold + 0.04, label: '扶起' }],
    hold,
    end,
  };
}

interface DominoView { eye: number[]; r: number[]; u: number[]; f: number[]; lens: number[]; target: number[]; far: number }
/** One cell of the picture of the floor. */
const CELL = 0.5;
const TAN = Math.tan((13.5 * Math.PI) / 180);

function look(target: number[], turn: number, tilt: number, far: number, aspect: number): DominoView {
  const ce = Math.cos(tilt), se = Math.sin(tilt), ca = Math.cos(turn), sa = Math.sin(turn);
  const f = [-sa * ce, -ca * ce, -se], r = [ca, -sa, 0], u = [-sa * se, -ca * se, ce];
  return { eye: target.map((c, i) => c - f[i] * far), f, r, u, lens: [1 / (TAN * aspect), 1 / TAN, Math.max(0.2, far * 0.12), far * 3 + 60], target, far };
}
const dot3 = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A slab with its edges taken off: 24 corners, every one belongs to one side, so the light runs around the edge. */
function dominoShape(thick: number, e: number) {
  const h = [e / (DOMINO_WIDE / 2), e / (thick / 2), e / 0.5];
  const corner: number[] = [], face: number[] = [], index: number[] = [];
  const at = (axis: number, side: number, a: number, b: number) => axis * 8 + (side > 0 ? 4 : 0) + (a > 0 ? 1 : 0) + (b > 0 ? 2 : 0);
  for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) for (const b of [-1, 1]) for (const a of [-1, 1]) {
    const p = [0, 0, 0], n = [0, 0, 0], u = (axis + 1) % 3, v = (axis + 2) % 3;
    p[axis] = side; p[u] = a * (1 - h[u]); p[v] = b * (1 - h[v]); n[axis] = side;
    corner.push(p[0], (p[1] - 1) / 2, (p[2] + 1) / 2);
    face.push(...n);
  }
  const quad = (a: number, b: number, c: number, d: number) => index.push(a, b, c, a, c, d);
  for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) quad(at(axis, s, -1, -1), at(axis, s, 1, -1), at(axis, s, 1, 1), at(axis, s, -1, 1));
  if (e > 0) for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3; // the edge between side `axis` and side `u`, running along the third
    for (const s of [-1, 1]) for (const q of [-1, 1]) quad(at(axis, s, q, -1), at(axis, s, q, 1), at(u, q, 1, s), at(u, q, -1, s));
  }
  if (e > 0) for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) index.push(at(0, x, y, z), at(1, y, z, x), at(2, z, x, y));
  // Every triangle the same way round, so that the far sides can be left out.
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => corner.slice(index[i + k] * 3, index[i + k] * 3 + 3)), p = b.map((v, k) => v - a[k]), q = c.map((v, k) => v - a[k]);
    const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], m = [a[0] + b[0] + c[0], a[1] + b[1] + c[1] + 1.5, a[2] + b[2] + c[2] - 1.5];
    if (dot3(n, m) < 0) [index[i], index[i + 1]] = [index[i + 1], index[i]];
  }
  return { corner: Float32Array.from(corner), face: Float32Array.from(face), index: Uint16Array.from(index) };
}

function mount(host: Host<DominoOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const slabs = [4, 12].map((n) => g.program(dominoVert, dominoFrag(n))), ground = [4, 12].map((n) => g.program(dominoFloorVert, dominoFloorFrag(n)));
  const cast = g.program(dominoShadeVert, dominoShadeFrag), tile = g.program(quadVert, dominoTileFrag);
  const out = [11, 44].map((n) => g.program(quadVert, dominoOutFrag(n)));
  const plain = g.target(4, 4), moves = g.target(4, 4), tiles = g.target(4, 4, { linear: true });

  /* The stage: multisampled, colour and movement side by side. */
  const stage = gl.createFramebuffer()!;
  const keep = [0, 1, 2].map(() => gl.createRenderbuffer()!);
  const most = Math.min(4, (gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES) as Int32Array | null)?.[0] ?? 0);
  let stageKey = '';
  function sizeStage(w: number, h: number, samples: number) {
    const key = `${w} ${h} ${samples}`;
    if (key === stageKey) return;
    stageKey = key;
    g.resize(plain, w, h); g.resize(moves, w, h); g.resize(tiles, Math.ceil(w / 8), Math.ceil(h / 8));
    keep.forEach((b, i) => {
      gl.bindRenderbuffer(gl.RENDERBUFFER, b);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, i < 2 ? gl.RGBA8 : gl.DEPTH_COMPONENT24, samples || i === 2 ? w : 4, samples || i === 2 ? h : 4);
    });
    // Without multisampling the pictures are drawn into directly.
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    [plain, moves].forEach((t, i) => {
      if (samples) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.RENDERBUFFER, keep[i]);
      else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t.tex, 0);
    });
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, keep[2]);
  }

  /* The shadow map, read twice: compared, and as plain depth to find out how far away the caster is. */
  const night = gl.createTexture()!, dark = gl.createFramebuffer()!, compare = gl.createSampler()!, raw = gl.createSampler()!;
  let nightSize = 0;
  function sizeNight(n: number) {
    if (n === nightSize) return;
    nightSize = n;
    gl.bindTexture(gl.TEXTURE_2D, night);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, n, n, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dark);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, night, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
  }
  for (const s of [compare, raw]) {
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.samplerParameteri(s, p, gl.CLAMP_TO_EDGE);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.samplerParameteri(s, p, s === compare ? gl.LINEAR : gl.NEAREST);
  }
  gl.samplerParameteri(compare, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.samplerParameteri(compare, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const askNight = () => {
    const p = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram;
    gl.uniform1i(gl.getUniformLocation(p, 'shadow'), 6);
    gl.uniform1i(gl.getUniformLocation(p, 'depths'), 7);
    for (const [unit, s] of [[6, compare], [7, raw]] as const) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, night);
      gl.bindSampler(unit, s);
    }
    gl.activeTexture(gl.TEXTURE0);
  };

  /* The floor from above, how much of it is taken: the light that is missing between the slabs. */
  const crowd = { tex: gl.createTexture()!, width: 1, height: 1 };
  let crowdData = new Uint8Array(4), taken = new Float32Array(4);

  let field!: DominoField, mesh: Mesh | null = null, block: Mesh | null = null, shape = '', built = 0, sim: Sim<DominoState> | null = null, simKey = '', warm: ReturnType<typeof setTimeout> | undefined, touched = false;
  let seats = new Float32Array(0), more = new Float32Array(0), kind = new Float32Array(0), tint = new Float32Array(0), rest = new Float32Array(0), order = new Int32Array(0), shown = 0;
  let leaving = true, final = { y: 0, far: 20 };
  const plane = g.mesh({ corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) } }, ['corner']);

  /** The last pose: the whole word in the frame, the garden running out of it on all sides. */
  function frame() {
    const aspect = host.width / host.height, [x0, y0, x1, y1] = field.box;
    let y = (y0 + y1) / 2, far = 20;
    for (let i = 0; i < 24; i++) {
      const o = [9, -9, 9, -9];
      // From where the camera is when the word is written to where it has drifted by the end.
      for (const turn of [-0.17, 0.01]) for (const px of [x0 - 0.15, x1 + 0.15]) for (const py of [y0, y1]) for (const z of [0, 0.4]) {
        const v = look([0, y, 0], turn, DOMINO_LOOK, far, aspect), e = [px - v.eye[0], py - v.eye[1], z - v.eye[2]], w = dot3(v.f, e), a = (dot3(v.r, e) / w) * v.lens[0], b = (dot3(v.u, e) / w) * v.lens[1];
        o[0] = Math.min(o[0], a); o[1] = Math.max(o[1], a); o[2] = Math.min(o[2], b); o[3] = Math.max(o[3], b);
      }
      far *= Math.max(Math.max(-o[0], o[1]) / 0.93, (o[3] - o[2]) / 2 / 0.72) ** 0.9;
      y -= ((o[2] + o[3]) / 2 + 0.03) * far * TAN * 0.9;
    }
    final = { y, far };
  }

  const view = (t: number): DominoView => {
    const s = host.score, v = at(s, 'camera', t), o = at(s, 'orbit', t), k = at(s, 'follow', t), aspect = host.width / host.height;
    const start = Math.min(1, aspect / 1.2) ** 0.5, close = 7.4 / start;
    const y = mix(field.home[1] + 1.35 * start, final.y, k), z = mix(0.42, 0, v);
    const far = Math.exp(mix(Math.log(close), Math.log(final.far), v));
    return look([mix(field.home[0] + 0.1, 0, k), y, z], mix(-1.2, -0.05, o), mix(0.2, DOMINO_LOOK, v), far, aspect);
  };

  function build() {
    const o = host.opts;
    field = dominoField({ text: o.text, font: o.font, size: o.size, gap: o.gap, air: o.air, seed: o.seed }, host.width, host.height);
    built++;
    const n = field.count;
    seats = new Float32Array(n * 4); more = new Float32Array(n * 4); kind = new Float32Array(n * 3);
    tint = Float32Array.from({ length: n }, (_, i) => ((((i * 7919 + o.seed * 104729) % 1009) / 1009) - 0.5) * 0.07);
    // The nearest are drawn first: whatever they hide costs nothing.
    order = Int32Array.from([...field.y.keys()].sort((a, b) => field.y[b] - field.y[a]));
    rest = new Float32Array(n);
    crowd.width = Math.ceil((field.all[2] - field.all[0]) / CELL); crowd.height = Math.ceil((field.all[3] - field.all[1]) / CELL);
    crowdData = new Uint8Array(crowd.width * crowd.height * 4); taken = new Float32Array(crowd.width * crowd.height * 4);
    gl.bindTexture(gl.TEXTURE_2D, crowd.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, crowd.width, crowd.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    shape = '';
  }
  function cut() {
    const key = `${built} ${depth()}`;
    if (key === shape) return;
    shape = key;
    mesh?.dispose(); block?.dispose();
    const make = (e: number) => {
      const s = dominoShape(depth(), e);
      return g.mesh({
        corner: { size: 3, data: s.corner }, face: { size: 3, data: s.face }, seat: { size: 4, data: seats, instanced: true }, more: { size: 4, data: more, instanced: true }, kind: { size: 3, data: kind, instanced: true },
      }, ['corner', 'face', 'seat', 'more', 'kind'], s.index);
    };
    // Rounded for close up; a plain one for the shadow and for when a rounded edge is thinner than a pixel.
    mesh = make(0.016);
    block = make(0);
  }

  function wake() {
    const o = host.opts, s = host.score, key = JSON.stringify([built, depth(), o.weight, s.hold, s.end, s.tracks.push, s.tracks.pace, s.tracks.write, s.tracks.lift]);
    if (key === simKey) return;
    simKey = key;
    /*
     * However long the way is, one run takes the same time: a longer one means smaller slabs, and small things fall faster.
     * A front runs at about 1.78 times the root of the pull (heights, seconds), whatever the gap.
     */
    const run = (RUN - 1.02) * o.weight, stroke = (dominoStroke(field.glyphs) - 0.12) * o.weight, small = field.word.indexOf(1);
    const gravity = (field.way / (1.78 * run)) ** 2, brisk = small < 0 ? gravity : (field.stroke / (1.78 * stroke)) ** 2 / field.size[small];
    const clip = (t: number) => (leaving ? t : Math.min(t, s.hold));
    const world = dominoFall({
      field, thick: depth(), gravity, brisk, teeter: 0.6 * o.weight * SLOW, loose: (s.marks?.[2].t ?? 0) + 0.3,
      cue: (t) => ({ push: at(s, 'push', t), write: (i) => at(s, 'write', t, i), lift: at(s, 'lift', clip(t)), pace: at(s, 'pace', t) }),
      pick: (x, y, t) => {
        const c = view(clip(t)), a = (x * 2 - 1) / c.lens[0], b = (1 - y * 2) / c.lens[1];
        const d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b), k = -c.eye[2] / Math.min(d[2], -0.02);
        return [c.eye[0] + d[0] * k, c.eye[1] + d[1] * k];
      },
    });
    sim = new Sim<DominoState>({ dt: DOMINO_DT, every: 48, init: world.init, clone: world.clone, advance: world.advance }, host.input);
    // Run ahead in small bites while the page is idle, so that jumping to the end finds its snapshots ready.
    const mine = sim, until = o.exit ? s.end : s.hold;
    let t = 0;
    const ahead = () => {
      if (sim !== mine || touched) return;
      const from = performance.now();
      while (t < until && performance.now() - from < 10) { t += 0.05; mine.at(Math.min(t, until)); }
      if (t < until) warm = setTimeout(ahead, 24);
    };
    clearTimeout(warm);
    touched = false;
    warm = setTimeout(ahead, 60);
  }

  /** Set very close, thick slabs would hold each other up: nothing would ever fall. */
  function depth() { return Math.min(host.opts.thick, host.opts.gap * 0.42); }

  /** Leans to buffers, for all that are in view or may throw a shadow into it. */
  function pose(s: DominoState, lead: number, pace: number, v: DominoView, reach: number) {
    const { count, x, y, yaw, next, dist, size, word, wide } = field, thick = depth(), w = crowd.width;
    taken.fill(0);
    rest.fill(-1);
    for (let i = 0; i < count; i++) {
      const a = clamp(s.a[i] + s.v[i] * pace * lead, -Math.PI / 2, Math.PI / 2), up = Math.cos(a), h = size[i];
      const j = next[i * 2];
      if (j >= 0 && a > 0.4 && s.a[j] > 0.2) {
        const S = dist[i * 2], room = S * Math.cos(s.a[j]) - thick - Math.sin(a - s.a[j]);
        if (room < 0.05) rest[j] = Math.cos(a - s.a[j]) - S * Math.sin(s.a[j]);
      }
      // Its share of the floor goes to the four cells around the middle of where it stands or lies.
      const out = 0.5 * h * Math.sin(a), u = (x[i] - Math.sin(yaw[i]) * out - field.all[0]) / CELL - 0.5, v = (y[i] + Math.cos(yaw[i]) * out - field.all[1]) / CELL - 0.5, u0 = Math.floor(u), v0 = Math.floor(v);
      const area = (h * h * 0.25) / (CELL * CELL), lies = clamp(Math.sin(a) * 1.6 - 0.6) * area, full = (0.7 + 0.3 * up) * area;
      for (let e = 0; e < 4; e++) {
        const uu = u0 + (e & 1), vv = v0 + (e >> 1), share = (e & 1 ? u - u0 : 1 - u + u0) * (e >> 1 ? v - v0 : 1 - v + v0), c = (vv * w + uu) * 4;
        taken[c] += full * share; taken[c + 1 + word[i]] += lies * share;
      }
    }
    for (let i = 0; i < taken.length; i++) crowdData[i] = Math.min(255, taken[i] * 255);
    shown = 0;
    const edge = [Math.hypot(1, v.lens[0]) * reach, Math.hypot(1, v.lens[1]) * reach];
    for (const i of order) {
      const e = [x[i] - v.eye[0], y[i] - v.eye[1], 0.4 - v.eye[2]], w = dot3(v.f, e);
      if (w < -reach || Math.abs(dot3(v.r, e)) * v.lens[0] > w + edge[0] || Math.abs(dot3(v.u, e)) * v.lens[1] > w + edge[1]) continue;
      const a = clamp(s.a[i] + s.v[i] * pace * lead, -Math.PI / 2, Math.PI / 2), k = shown * 4, q = shown * 3;
      seats[k] = x[i]; seats[k + 1] = y[i]; seats[k + 2] = a; seats[k + 3] = yaw[i];
      more[k] = s.v[i] * pace; more[k + 1] = rest[i]; more[k + 2] = Math.cos(a); more[k + 3] = tint[i];
      kind[q] = size[i]; kind[q + 1] = word[i]; kind[q + 2] = wide[i];
      shown++;
    }
    for (const m of [mesh!, block!]) { m.update('seat', seats); m.update('more', more); m.update('kind', kind); }
    gl.bindTexture(gl.TEXTURE_2D, crowd.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, crowd.width, crowd.height, gl.RGBA, gl.UNSIGNED_BYTE, crowdData);
  }

  /** The part of the floor in view, and the box around it as the lamp sees it. */
  function lampBox(v: DominoView, toLight: number[]) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const d = [0, 1, 2].map((i) => v.f[i] + (v.r[i] * a) / v.lens[0] + (v.u[i] * b) / v.lens[1]);
      const k = Math.min(d[2] < -1e-3 ? -v.eye[2] / d[2] : 1e9, v.far * 2.6);
      x0 = Math.min(x0, v.eye[0] + d[0] * k); x1 = Math.max(x1, v.eye[0] + d[0] * k);
      y0 = Math.min(y0, v.eye[1] + d[1] * k); y1 = Math.max(y1, v.eye[1] + d[1] * k);
    }
    const [ax, ay, bx, by] = field.all;
    x0 = clamp(x0 - 2, ax, bx - 2); x1 = clamp(x1 + 2, x0 + 2, bx);
    y0 = clamp(y0 - 3, ay, by - 2); y1 = clamp(y1 + 1, y0 + 2, by);
    const l = Math.hypot(toLight[0], toLight[1]), X = [toLight[1] / l, -toLight[0] / l, 0];
    const Y = [toLight[1] * X[2] - toLight[2] * X[1], toLight[2] * X[0] - toLight[0] * X[2], toLight[0] * X[1] - toLight[1] * X[0]], Z = toLight.map((c) => -c);
    const rows = [X, Y, Z].map((axis) => {
      let lo = 1e9, hi = -1e9;
      for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [0, 1.02]) { const p = dot3(axis, [x, y, z]); lo = Math.min(lo, p); hi = Math.max(hi, p); }
      const m = 1 / (hi - lo + 0.02);
      return [axis[0] * m, axis[1] * m, axis[2] * m, (0.01 - lo) * m];
    });
    return rows;
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (['*', 'size', 'font', 'text', 'gap', 'air', 'seed'].some((k) => changed.has(k))) { build(); frame(); }
      cut();
      return 1;
    },
    onInput: (t) => { touched = true; sim?.forget(t); },
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host, W = g.canvas.width, H = g.canvas.height;
      // Past the hold either the way out is played or a visitor's take goes on: two different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim?.forget(s.hold); }
      wake();
      const state = sim!.at(clock), lead = clock - Math.floor(clock / DOMINO_DT + 1e-6) * DOMINO_DT, open = 0.5 / 24;
      const cam = view(t), was = view(t - open), v = at(s, 'camera', t), fine = still || quality > 0.8 ? 1 : 0;

      const high = mix(0.42, 0.55, at(s, 'lamp', t)) / o.shade, away = mix(0.62, 0.86, v);
      const toLight = [Math.sin(away) * Math.cos(high), -Math.cos(away) * Math.cos(high), Math.sin(high)];
      pose(state, lead, at(s, 'pace', clock), cam, 1.4 + 1 / Math.tan(high));
      const shade = lampBox(cam, toLight), body = [DOMINO_WIDE / 2, depth(), 1];

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      g.blend('off');
      sizeNight(fine ? 1536 : quality > 0.5 ? 1024 : 768);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dark);
      gl.viewport(0, 0, nightSize, nightSize);
      gl.clearDepth(1);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const lamp = { shadeX: shade[0], shadeY: shade[1], shadeZ: shade[2] };
      cast.use({ ...lamp, body });
      g.draw(block!, undefined, shown);

      const samples = fine ? most : 0;
      sizeStage(W, H, samples);
      gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      gl.viewport(0, 0, W, H);
      const haze = linear(o.floor).slice(0, 3).map((c) => Math.min(1, c * 0.16 * (Math.sin(high) * 1.55 + 0.3)));
      gl.clearBufferfv(gl.COLOR, 0, [...haze.map(Math.sqrt), 1]);
      gl.clearBufferfv(gl.COLOR, 1, [0.50196, 0.50196, 0, 1]);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const at2 = [field.home[0], mix(field.home[1] + 0.2, final.y, at(s, 'follow', t)), 0.5], focus = dot3(cam.f, at2.map((c, i) => c - cam.eye[i]));
      const circle = 0.017 * H * (1 - v) ** 1.5;
      const look_ = {
        ...lamp, body, eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens: cam.lens, eye2: was.eye, camR2: was.r, camU2: was.u, camF2: was.f,
        open, aspect: W / H, toLight, red: linear(o.floor).slice(0, 3), white: linear(o.face).slice(0, 3), rake: linear(o.back).slice(0, 3), black: linear(o.body).slice(0, 3),
        pool: [cam.target[0] + 0.12 * cam.far * v, cam.target[1] - 0.1 * cam.far * v, cam.far * mix(1.1, 0.62, v), 1], blur: [focus, circle * 1.6, Math.max(0.001, 0.022 * H), H / 2],
        soft: 0.075, crowd, block: [field.all[0], field.all[1], 1 / (crowd.width * CELL), 1 / (crowd.height * CELL)], key: 1.45 * (0.66 / Math.sin(high)) ** 0.85, polish: o.polish, haze, hazy: Math.max(16, cam.far * 1.7), sheen: 0.5 + 0.5 * o.polish,
        reach: [cam.target[0], cam.target[1], 90, 90],
      };
      const paint = (p: Program, m: Mesh, mode?: number) => { p.use(look_); askNight(); g.draw(m, mode, m.instances ? shown : undefined); };
      {
        const close = 0.016 * H / (2 * TAN * cam.far) > (fine ? 0.6 : 1);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.FRONT);
        paint(slabs[fine], close ? mesh! : block!);
        gl.disable(gl.CULL_FACE);
      }
      paint(ground[fine], plane, gl.TRIANGLE_STRIP);
      gl.bindSampler(6, null);
      gl.bindSampler(7, null);
      gl.disable(gl.DEPTH_TEST);

      if (samples) for (const [i, to] of [plain, moves].entries()) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
        gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fbo);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }
      // Coarser copies for wide blurs, so that few looks are enough.
      gl.bindTexture(gl.TEXTURE_2D, plain.tex);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      const texel = [1 / W, 1 / H];
      g.begin(tiles, null);
      tile.use({ plain, moves, texel });
      g.draw();
      g.begin(null, null);
      out[fine].use({ plain, moves, tiles, frame: [...texel, 0.022 * H, 1], hard: samples ? 0 : 1 });
      g.draw();
    },
    dispose() {
      sim = null;
      clearTimeout(warm);
      gl.deleteFramebuffer(stage); gl.deleteFramebuffer(dark);
      keep.forEach((b) => gl.deleteRenderbuffer(b));
      gl.deleteTexture(night); gl.deleteTexture(crowd.tex);
      gl.deleteSampler(compare); gl.deleteSampler(raw);
      g.dispose();
    },
  };
}

export const domino = define({
  id: 'domino',
  params,
  score,
  mount,
  poster: 0.8,
  ratio: 0.64,
  interactive: 'press',
  settle: 3.2,
  say: (o) => o.text.replace(/\s+/g, ' ').trim(),
});
