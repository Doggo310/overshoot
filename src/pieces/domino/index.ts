import {
  GL, Sim, at, clamp, color, curves, define, font, linear, mix, num, quadVert, text,
  type Host, type Mesh, type Program, type Renderer, type Score, type Values,
} from '../../core';
import { DOMINO_LANE, DOMINO_LOOK, DOMINO_WIDE, dominoField, type DominoField } from './field';
import { DOMINO_DT, dominoFall, type DominoState } from './fall';
import { dominoFloorFrag, dominoFloorVert, dominoFrag, dominoOutFrag, dominoShadeFrag, dominoShadeVert, dominoTileFrag, dominoVert } from './shaders';

/**
 * Domino: about a thousand slabs, one push. Each one is a body on its own hinge and falls because the one behind it hit
 * it; the speed of the front is what comes out of that. The slabs under the word stand on springs: they pass the blow on,
 * lie down with the rest, and get up again.
 */
const params = {
  text: text('STILL', '文字', { max: 40, multiline: true, hint: '可換行；留空就全部倒下' }),
  font: font('700 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  size: num(1, '骨牌大小', { min: 0.8, max: 1.6, step: 0.05, unit: '×', hint: '越大片數越少，筆畫越粗' }),
  gap: num(0.46, '間距', { min: 0.38, max: 0.54, hint: '相對骨牌高度；越密走得越穩，倒下後疊得越高' }),
  thick: num(0.14, '厚度', { min: 0.08, max: 0.19, hint: '厚的站得穩，要推得更過去才會倒' }),
  weight: num(1, '份量', { min: 0.7, max: 1.6, step: 0.05, unit: '×', hint: '越重倒得越慢，整段也跟著變長' }),
  spring: num(1, '起身力道', { min: 0.6, max: 2, step: 0.05, unit: '×', hint: '字底下的彈簧' }),
  body: color('#0a0a0a', '骨牌顏色'),
  face: color('#f4f4f2', '背面顏色', { hint: '倒下後朝上的那一面' }),
  floor: color('#f0240a', '地板顏色'),
  polish: num(0.7, '拋光', { min: 0, max: 1 }),
  shade: num(1, '影子長度', { min: 0.5, max: 1.6, step: 0.05, unit: '×' }),
  lens: num(1, '景深', { min: 0, max: 2, step: 0.05, unit: '×', hint: '鏡頭貼近時前後景有多糊' }),
};
type DominoOptions = Values<typeof params>;

/** Seconds from the push until the last one lies, for weight 1. */
const RUN = 3;

function score(o: DominoOptions): Score {
  const k = o.weight, go = 0.02, down = go + RUN * k, rise = down + 0.36, up = rise + 0.8 / Math.sqrt(o.spring), hold = up + 1.9, end = hold + 1.62;
  return {
    tracks: {
      push: { label: '推第一片', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: go, v: 1 }] },
      rise: { label: '字起身', count: 1, keys: [{ t: rise, v: 0, e: 'linear' }, { t: rise + 0.46, v: 1 }] },
      lift: { label: '全部扶起', count: 1, keys: [{ t: hold + 0.06, v: 0, e: [0.45, 0.2, 0.75, 0.9] }, { t: end - 0.5, v: 1 }] },
      camera: { label: '鏡頭升降', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: go + 0.6 * k, v: 0.02, e: [0.5, 0, 0.46, 1] }, { t: down - 0.12 * k, v: 1, e: 'hold' }, { t: hold + 0.04, v: 1, e: [0.55, 0, 0.25, 1] }, { t: end, v: 0 },
      ] },
      orbit: { label: '鏡頭繞行', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: go + 0.6 * k, v: 0.04, e: [0.45, 0, 0.48, 1] }, { t: down - 0.3 * k, v: 0.93, e: 'linear' }, { t: hold, v: 1.05, e: [0.6, 0, 0.3, 1] }, { t: end, v: 0 },
      ] },
      follow: { label: '跟焦', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: go + 0.6 * k, v: 0.025, e: [0.42, 0.1, 0.66, 0.95] }, { t: down - 0.25 * k, v: 1, e: 'hold' }, { t: hold + 0.04, v: 1, e: [0.5, 0, 0.3, 1] }, { t: end, v: 0 },
      ] },
      lamp: { label: '燈的高度', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: go + 0.8 * k, v: 0, e: curves.swing }, { t: down, v: 0.7, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 },
      ] },
    },
    marks: [{ t: go + 0.45 * k, label: '過了重心' }, { t: down, label: '全倒' }, { t: rise, label: '起身' }, { t: up, label: '站定' }, { t: hold + 0.06, label: '扶起' }],
    hold,
    end,
  };
}

interface DominoView { eye: number[]; r: number[]; u: number[]; f: number[]; lens: number[]; target: number[]; far: number }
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

  /* How upright the slabs are, lane by row: the light that is missing between them. */
  const crowd = { tex: gl.createTexture()!, width: 1, height: 1 };
  let crowdData = new Uint8Array(4);

  let field!: DominoField, mesh: Mesh | null = null, block: Mesh | null = null, shape = '', built = 0, sim: Sim<DominoState> | null = null, simKey = '', warm: ReturnType<typeof setTimeout> | undefined, touched = false;
  let seats = new Float32Array(0), more = new Float32Array(0), tint = new Float32Array(0);
  let leaving = true, final = { y: 0, far: 20 };
  const plane = g.mesh({ corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) } }, ['corner']);

  /** The last pose: the whole word in the frame, a little below the middle, the wedge running out of the top. */
  function frame() {
    const aspect = host.width / host.height, [x0, y0, x1, y1] = field.box;
    let y = (y0 + y1) / 2, far = 20;
    const reach = (yy: number, d: number) => {
      const o = [9, -9, 9, -9];
      // From where the camera is when the word stands up to where it has drifted by the end.
      for (const turn of [-0.17, 0.01]) for (const px of [x0 - 0.1, x1 + 0.1]) for (const py of [y0, y1 + 0.1]) for (const z of [0, 1]) {
        const v = look([0, yy, 0], turn, DOMINO_LOOK, d, aspect), e = [px - v.eye[0], py - v.eye[1], z - v.eye[2]], w = dot3(v.f, e), a = (dot3(v.r, e) / w) * v.lens[0], b = (dot3(v.u, e) / w) * v.lens[1];
        o[0] = Math.min(o[0], a); o[1] = Math.max(o[1], a); o[2] = Math.min(o[2], b); o[3] = Math.max(o[3], b);
      }
      return o;
    };
    for (let i = 0; i < 24; i++) {
      const o = reach(y, far), wide = Math.max(-o[0], o[1]) / 0.95, tall = (o[3] - o[2]) / 2 / 0.76;
      far *= Math.max(wide, tall) ** 0.9;
      const spare = 0.95 - (o[3] - o[2]) / 2;
      y -= ((o[2] + o[3]) / 2 + Math.min(0.12, spare * 0.3)) * far * TAN * 0.9;
    }
    // On a tall stage the whole wedge fits: then its tip and its foot share the room that is left.
    const v = look([0, y, 0], -0.05, DOMINO_LOOK, far, aspect), high = (py: number) => { const e = [-v.eye[0], py - v.eye[1], -v.eye[2]]; return (dot3(v.u, e) / dot3(v.f, e)) * v.lens[1]; };
    const top = high(field.back - 0.3), foot = high(field.front + 0.9);
    const shift = top - foot < 1.9 ? (top + foot) / 2 : Math.max(0, foot + 0.94);
    y -= shift * far * TAN * 1.05;
    final = { y, far };
  }

  const view = (t: number): DominoView => {
    const s = host.score, v = at(s, 'camera', t), o = at(s, 'orbit', t), k = at(s, 'follow', t), aspect = host.width / host.height;
    const start = Math.min(1, aspect / 1.2) ** 0.5, close = 7.4 / start;
    const y = mix(field.back + 1.35 * start, final.y, k), z = mix(0.42, 0, v);
    const far = Math.exp(mix(Math.log(close), Math.log(final.far), v));
    return look([mix(0.1, 0, k), y, z], mix(-1.2, -0.05, o), mix(0.2, DOMINO_LOOK, v), far, aspect);
  };

  function build() {
    const o = host.opts;
    field = dominoField({ text: o.text, font: o.font, size: o.size, gap: o.gap, seed: o.seed }, host.width, host.height);
    built++;
    const n = field.count;
    seats = new Float32Array(n * 4); more = new Float32Array(n * 4);
    tint = Float32Array.from({ length: n }, (_, i) => ((((i * 7919 + o.seed * 104729) % 1009) / 1009) - 0.5) * 0.07);
    crowdData = new Uint8Array(field.lanes * field.rows * 4);
    crowd.width = field.lanes; crowd.height = field.rows;
    gl.bindTexture(gl.TEXTURE_2D, crowd.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, field.lanes, field.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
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
        corner: { size: 3, data: s.corner }, face: { size: 3, data: s.face }, seat: { size: 4, data: seats, instanced: true }, more: { size: 4, data: more, instanced: true },
      }, ['corner', 'face', 'seat', 'more'], s.index);
    };
    // Rounded for close up; a plain one for the shadow and for when a rounded edge is thinner than a pixel.
    mesh = make(0.016);
    block = make(0);
  }

  function wake() {
    const o = host.opts, s = host.score, key = JSON.stringify([built, depth(), o.weight, o.spring, s.hold, s.end, s.tracks.push, s.tracks.rise, s.tracks.lift]);
    if (key === simKey) return;
    simKey = key;
    // However many rows there are, one run takes the same time: more of them means smaller ones, and small things fall faster.
    const gravity = 57 * ((field.rows / 54) / o.weight) ** 2;
    const clip = (t: number) => (leaving ? t : Math.min(t, s.hold));
    const world = dominoFall({
      field, thick: depth(), gravity, spring: o.spring, teeter: 0.6 * o.weight, loose: RUN * o.weight + 0.5,
      cue: (t) => ({ push: at(s, 'push', t), rise: at(s, 'rise', t), lift: at(s, 'lift', clip(t)) * (field.rows + 2) }),
      pick: (x, y, t) => {
        const c = view(clip(t)), a = (x * 2 - 1) / c.lens[0], b = (1 - y * 2) / c.lens[1];
        const d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b), k = -c.eye[2] / Math.min(d[2], -0.02);
        return [c.eye[0] + d[0] * k, c.eye[1] + d[1] * k, Math.hypot(d[0], d[1]) / Math.max(-d[2], 0.02)];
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

  /** Leans to buffers. Returns the fastest tip, in heights per second. */
  function pose(s: DominoState, lead: number) {
    const { count, x, y, yaw, next, row, lanes } = field, thick = depth();
    let fast = 0;
    crowdData.fill(0);
    for (let i = 0; i < count; i++) more[i * 4 + 1] = -1;
    // The nearest are drawn first: whatever they hide costs nothing.
    for (let i = 0; i < count; i++) {
      const a = clamp(s.a[i] + s.v[i] * lead, -Math.PI / 2, Math.PI / 2), k = (count - 1 - i) * 4, up = Math.cos(a);
      seats[k] = x[i]; seats[k + 1] = y[i]; seats[k + 2] = a; seats[k + 3] = yaw[i];
      more[k] = s.v[i]; more[k + 2] = up; more[k + 3] = tint[i];
      fast = Math.max(fast, Math.abs(s.v[i]));
      const j = next[i * 2];
      if (j >= 0 && a > 0.4 && s.a[j] > 0.2) {
        const S = y[j] - y[i], room = S * Math.cos(s.a[j]) - thick - Math.sin(a - s.a[j]);
        if (room < 0.05) more[(count - 1 - j) * 4 + 1] = Math.cos(a - s.a[j]) - S * Math.sin(s.a[j]);
      }
      const c = (row[i] * lanes + Math.min(lanes - 1, Math.floor(x[i] / DOMINO_LANE + lanes / 2))) * 4;
      crowdData[c] = 175 + 80 * up; crowdData[c + 1] = 255 * clamp(Math.sin(a) * 1.6 - 0.6);
    }
    for (const m of [mesh!, block!]) { m.update('seat', seats); m.update('more', more); }
    gl.bindTexture(gl.TEXTURE_2D, crowd.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, crowd.width, crowd.height, gl.RGBA, gl.UNSIGNED_BYTE, crowdData);
    return fast;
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
    const w = field.wide / 2 + 0.6;
    x0 = clamp(x0 - 1, -w, w - 2); x1 = clamp(x1 + 1, x0 + 2, w);
    y0 = clamp(y0 - 2.2, field.back - 0.6, field.front); y1 = clamp(y1 + 1, y0 + 2, field.front + 1.4);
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
      if (['*', 'size', 'font', 'text', 'gap', 'seed'].some((k) => changed.has(k))) { build(); frame(); }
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
      pose(state, lead);
      const cam = view(t), was = view(t - open), v = at(s, 'camera', t), fine = still || quality > 0.8 ? 1 : 0;

      const high = mix(0.42, 0.72, at(s, 'lamp', t)) / o.shade, away = mix(0.62, 0.72, v);
      const toLight = [Math.sin(away) * Math.cos(high), -Math.cos(away) * Math.cos(high), Math.sin(high)];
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
      g.draw(block!);

      const samples = fine ? most : 0;
      sizeStage(W, H, samples);
      gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      gl.viewport(0, 0, W, H);
      const haze = linear(o.floor).slice(0, 3).map((c) => Math.min(1, c * 0.16 * (Math.sin(high) * 1.55 + 0.3)));
      gl.clearBufferfv(gl.COLOR, 0, [...haze.map(Math.sqrt), 1]);
      gl.clearBufferfv(gl.COLOR, 1, [0.50196, 0.50196, 0, 1]);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const at2 = [0, mix(field.back + 0.2, final.y, at(s, 'follow', t)), 0.5], focus = dot3(cam.f, at2.map((c, i) => c - cam.eye[i]));
      const circle = 0.017 * H * o.lens * (1 - v) ** 1.5;
      const look_ = {
        ...lamp, body, eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens: cam.lens, eye2: was.eye, camR2: was.r, camU2: was.u, camF2: was.f,
        open, aspect: W / H, toLight, red: linear(o.floor).slice(0, 3), white: linear(o.face).slice(0, 3), black: linear(o.body).slice(0, 3),
        pool: [cam.target[0] + 0.12 * cam.far * v, cam.target[1] - 0.1 * cam.far * v, cam.far * mix(1.1, 0.62, v), 1], blur: [focus, circle * 1.6, Math.max(0.001, 0.022 * H), H / 2],
        soft: 0.075, crowd, block: [field.lanes, field.rows, field.back, o.gap], polish: o.polish, haze, hazy: Math.max(16, cam.far * 1.7), sheen: 0.5 + 0.5 * o.polish,
        reach: [cam.target[0], cam.target[1], 90, 90],
      };
      const paint = (p: Program, m: Mesh, mode?: number, also = {}) => { p.use({ ...look_, ...also }); askNight(); g.draw(m, mode); };
      {
        const close = 0.016 * H / (2 * TAN * cam.far) > (fine ? 0.6 : 1), half = DOMINO_LANE / 2;
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.FRONT);
        paint(slabs[fine], close ? mesh! : block!, undefined, close ? { seam: 0 } : { seam: half - DOMINO_WIDE / 2, body: [half, depth(), 1] });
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
  settle: 2.8,
  say: (o) => o.text.replace(/\s+/g, ' ').trim(),
});
