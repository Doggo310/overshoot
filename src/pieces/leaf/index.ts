import {
  GL, Sim, at, clamp, color, define, hash, linear, media, mediaKit, mix, num, pick, smooth,
  type Host, type Mesh, type Renderer, type Score, type Tex, type Values,
} from '../../core';
import { LEAF_ACROSS, LEAF_DT, LEAF_ROWS, leafBow, leafCurve, leafLight, leafOpen, leafShape, leafSteep, leafWorld, type LeafCurve, type LeafLamp, type LeafState } from './book';
import { LeafFilm } from './film';
import { leafDepthFrag, leafDeskFrag, leafDeskVert, leafFrag, leafRimFrag, leafRimVert, leafSlots, leafVert } from './paint';

/**
 * Leaf: the picture is the open page of a thick book. A thumb bows the block, the leaves slip off it one by
 * one, and what is printed on them runs like a flip-book from one picture to the next. On the way back one
 * heavy leaf is turned, with the lamp behind it.
 */
const params = {
  from: media('', '前'),
  to: media('', '後'),
  wait: num(0.9, '開始前停留', { min: 0, max: 4, unit: '秒' }),
  leaves: num(40, '張數', { min: 8, max: 64, step: 1, hint: '翻過去的張數；時間不變，張數越多翻得越密' }),
  binding: pick('left', '裝訂邊', { left: '左', right: '右', top: '上' }),
  style: pick('magazine', '內頁', { magazine: '雜誌', dots: '網點', zoom: '連續變焦', blank: '空白' }, { hint: '中間那些頁印什麼，全部取自前後兩張圖' }),
  stiffness: num(0.45, '挺度', { min: 0, max: 1, hint: '低：薄軟，翻起來會甩；高：像卡紙，整張一起走' }),
  sheer: num(0.5, '透光', { min: 0, max: 1, hint: '光穿過單張紙的程度' }),
  gloss: num(0.5, '光澤', { min: 0, max: 1, hint: '0 = 模造紙，1 = 銅版紙' }),
  edge: color('#f0240a', '書口顏色'),
  desk: color('#121212', '桌面顏色'),
  light: num(-38, '主燈方向', { min: -60, max: 60, step: 1, unit: '°', hint: '負值從書脊那側來，影子往書口掃' }),
  shadow: num(0.85, '陰影', { min: 0, max: 1 }),
  camera: num(1, '鏡頭後退', { min: 0, max: 1.5, hint: '0 = 一直正對頁面，看不到書口和桌面' }),
  shutter: num(20, '快門角度', { min: 0, max: 360, step: 5, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};
type LeafOptions = Values<typeof params>;

function score(o: { wait: number }): Score {
  const w = o.wait, slip = w + 0.34, last = w + 1.8, drop = w + 1.9, land = w + 2.28;
  const hold = land + 2.12, end = hold + 1.85;
  return {
    tracks: {
      press: { label: '拇指下壓', count: 1, keys: [{ t: w, v: 0, e: [0.3, 0, 0.2, 1] }, { t: w + 0.44, v: 1, e: 'linear' }, { t: drop - 0.1, v: 1, e: [0.45, 0, 0.6, 1] }, { t: drop + 0.2, v: 0 }] },
      riffle: { label: '放頁', count: 1, keys: [{ t: slip, v: 0, e: [0.62, 0.02, 0.4, 1] }, { t: last, v: 1 }] },
      turn: { label: '翻回一張', count: 1, keys: [{ t: hold + 0.05, v: 0, e: [0.5, 0, 0.38, 1] }, { t: end - 0.22, v: 1 }] },
      camera: { label: '鏡頭後退', count: 1, keys: [
        { t: w, v: 0, e: [0.55, 0, 0.2, 1] }, { t: w + 0.85, v: 1, e: 'linear' }, { t: drop - 0.08, v: 1, e: [0.55, 0, 0.2, 1] }, { t: land + 0.42, v: 0, e: 'linear' },
        { t: hold, v: 0, e: [0.5, 0, 0.2, 1] }, { t: hold + 0.7, v: 1, e: 'linear' }, { t: hold + 0.92, v: 1, e: [0.6, 0, 0.12, 1] }, { t: end, v: 0 },
      ] },
      orbit: { label: '鏡頭側移', count: 1, keys: [{ t: w, v: -1, e: 'linear' }, { t: land, v: 1, e: 'linear' }, { t: hold, v: -1, e: 'linear' }, { t: end, v: 1 }] },
    },
    marks: [{ t: slip, label: '第一張滑開' }, { t: last, label: '最後一張' }, { t: land, label: '落頁' }, { t: hold + 0.05, label: '掀起' }],
    hold,
    end,
  };
}

/** Kinds of printing; the shader knows them by number. */
const LEAF_INK = { whole: 0, crop: 1, black: 2, negative: 3, dots: 4, inset: 5, bare: 6, solid: 7 } as const;
type LeafPrint = [kind: number, scale: number, x: number, y: number];

function mount(host: Host<LeafOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = new LeafFilm(g);
  const paper = g.program(leafVert, leafFrag(false));
  const thin = g.program(leafVert, leafFrag(true));
  const veil = g.program(leafVert, leafDepthFrag);
  const rim = g.program(leafRimVert, leafRimFrag);
  const desk = g.program(leafDeskVert, leafDeskFrag);
  const copy = g.program(leafDeskVert, `#version 300 es
precision highp float; in vec2 at; uniform highp sampler2DArray plates; uniform float which; out vec4 colour;
void main() { colour = vec4(textureLod(plates, vec3(at.x * 0.5 + 0.5, 0.5 - at.y * 0.5, which), 0.0).rgb, 1.0); }`);

  /* Both pictures in one texture, so that a leaf can carry either without the shader looking at both. */
  const pictures: Tex = { tex: gl.createTexture()!, width: 0, height: 0 };
  let shownPictures = '';
  function develop() {
    const both = [host.plate('from'), host.plate('to')];
    const [{ width, height }] = both.map((p) => p.canvas);
    const sign = `${width}x${height} ${both.map((p) => p.version)}`;
    if (sign === shownPictures) return;
    shownPictures = sign;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, pictures.tex);
    if (pictures.width !== width || pictures.height !== height) {
      Object.assign(pictures, { width, height });
      gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, width, height, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, gl.CLAMP_TO_EDGE);
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    both.forEach((p, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, width, height, 1, gl.RGBA, gl.UNSIGNED_BYTE, p.canvas));
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }

  let count = 0;                 // leaves that turn; one more, number `count`, carries the second picture
  let sheets: LeafCurve[] = [];  // the leaves, the two blocks they lie on, and the heavy one
  let table: Tex = { tex: gl.createTexture()!, width: LEAF_ACROSS * 2, height: 1 };
  let before = gl.createTexture()!; // the table of the exposure before
  let numbers = new Float32Array(0);
  let lists: { mesh: Mesh; room: Float32Array; used: number }[] = []; // fronts and backs in full light, fronts and backs with light behind them, rims
  let prints: { front: LeafPrint; back: LeafPrint; inks: [number, number, number, number] }[] = [];
  let printKey = '';
  let sim: Sim<LeafState> | null = null;
  let simKey = '';
  const steps = new Map<number, LeafState>(); // the last few steps of the simulation, for the moments between them
  const HEAVY = 3;               // place after the leaves: right block, foot of the left block, heavy leaf, top of the left block
  const EXTRA = HEAVY + 1;

  /* ---- the stage, measured in page widths ---- */
  const size = () => {
    const { width: w, height: h, opts: { binding } } = host;
    const u = binding === 'top' ? h : w;
    return { W: w / u, H: h / u, spine: (binding === 'top' ? w : h) / u };
  };
  const basis = () => {
    const { H, spine } = size();
    const b = host.opts.binding;
    return b === 'left' ? { page: [0, 1, 0, 0], along: [0, 1, spine, 0] } : b === 'right' ? { page: [1, -1, 0, 0], along: [0, 1, spine, 0] } : { page: [0, 0, H, -1], along: [1, 0, spine, 0] };
  };
  const alongBook = (x: number, y: number): [number, number] => {
    const b = host.opts.binding;
    return b === 'top' ? [y, x] : [b === 'left' ? x : 1 - x, 1 - y];
  };

  /* ---- meshes: the front of a sheet, its back, and the rim that closes it ---- */
  function build(n: number) {
    lists.forEach((l) => l.mesh.dispose());
    const K = LEAF_ACROSS, J = LEAF_ROWS;
    const many = n + 1 + EXTRA;
    const make = (draw: (sheet: (side: number, ks: number[], js: number[]) => void, strip: (spots: [number, number][], part: number) => void) => void) => {
      const corner: number[] = [], index: number[] = [];
      draw((side, ks, js) => {
        const first = corner.length / 4, w = ks.length;
        for (const j of js) for (const k of ks) corner.push(k, j, side, 0);
        for (let j = 0; j < js.length - 1; j++) for (let k = 0; k < w - 1; k++) {
          const a = first + j * w + k, b = a + 1, c = a + w, d = c + 1;
          if (side) index.push(a, c, b, b, c, d);
          else index.push(a, b, c, b, d, c);
        }
      }, (spots, part) => {
        const first = corner.length / 4;
        for (const [k, j] of spots) corner.push(k, j, 0, part, k, j, 1, part);
        for (let i = 0; i < spots.length - 1; i++) { const a = first + i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      });
      const mesh = g.mesh({
        corner: { size: 4, data: new Float32Array(corner) },
        ...Object.fromEntries(leafSlots.slice(1).map((s) => [s, { size: 4, data: new Float32Array(many * 4), instanced: true }])),
      }, leafSlots, new Uint16Array(index));
      return { mesh, room: new Float32Array(many * 4), used: 0 };
    };
    const ks = Array.from({ length: K }, (_, k) => k), js = Array.from({ length: J }, (_, j) => j);
    lists = [0, 1, 0, 1].map((side) => make((sheet) => sheet(side, ks, js)));
    lists.push(make((_, strip) => {
      strip(js.map((j) => [K - 1, j]), 1);
      strip(ks.map((k) => [k, 0]), 2);
      strip(ks.map((k) => [k, J - 1]), 3);
    }));
    sheets = Array.from({ length: many }, leafCurve);
    table = { ...table, height: many * LEAF_ROWS };
    numbers = new Float32Array(table.width * table.height * 4);
    for (const t of [table.tex, before]) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, table.width, table.height, 0, gl.RGBA, gl.FLOAT, null);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    }
  }

  /** What is printed on every leaf. The crops move in on the first picture and out of the second, so the riffle has a direction of its own. */
  function compose() {
    const { style, seed } = host.opts;
    const n = count;
    const K = LEAF_INK;
    const eye = [0, 1].map((p) => [0.3 + 0.4 * hash(seed, p, 1), 0.3 + 0.4 * hash(seed, p, 2)]);
    const issue = [K.crop, K.crop, K.inset, K.crop, K.dots, K.crop, K.black, K.negative, K.crop, K.inset, K.solid, K.crop, K.dots];
    prints = Array.from({ length: n + 1 + EXTRA }, (_, i) => {
      const q = clamp(i / n);
      const second = i > n / 2 ? 1 : 0;
      const near = second ? (1 - q) * 2 : q * 2;            // 0 at either picture, 1 half way
      const scale = Math.exp(near * 1.15);
      const [x, y] = eye[second];
      const crop = (kind: number, more = 1): LeafPrint => [kind, scale * more, x, y];
      let front: LeafPrint = crop(K.crop), back: LeafPrint = [K.bare, 1, 0.5, 0.5];
      const step = second ? n - i : i;
      if (style === 'magazine') {
        const kind = step < 3 ? K.crop : issue[(step + (second ? 5 : 0) + seed) % issue.length];
        front = crop(kind, kind === K.dots ? 1.5 : kind === K.inset ? 0.8 : 1);
        back = i % 3 === 0 ? crop(K.inset, 1.2) : i % 7 === 4 ? crop(K.black, 1.6) : back;
      } else if (style === 'dots') {
        front = crop(K.dots, 1);
        back = i % 2 ? back : crop(K.dots, 2);
      } else if (style === 'blank') front = [K.bare, 1, 0.5, 0.5];
      // The two pictures themselves, untouched; everything that is not a turning leaf is bare paper.
      if (i === 0 || i === n || i === n + HEAVY) front = [K.whole, 1, 0.5, 0.5];
      else if (i > n) front = [K.bare, 1, 0.5, 0.5];
      if (i > n) back = [K.bare, 1, 0.5, 0.5];
      const which = i === n + HEAVY ? 0 : i >= n ? 1 : second;
      return { front, back, inks: [which, which, hash(i, seed), 0] };
    });
  }

  function wake() {
    const o = host.opts, s = host.score;
    const key = JSON.stringify([o.leaves, o.stiffness, o.binding, host.width, host.height, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    steps.clear();
    const cue = (t: number) => ({ riffle: at(s, 'riffle', t), press: at(s, 'press', t), camera: at(s, 'camera', Math.min(t, s.hold)) });
    sim = new Sim<LeafState>({ dt: LEAF_DT, every: 40, ...leafWorld({ count, stiff: o.stiffness, cue, along: alongBook }) }, host.input);
  }

  /* ---- one moment of the book ---- */
  interface Pose { out: number; way: number; frame: number; shake: number; life: number; shown: number[]; fast: number; still: boolean; whole: string }
  const still = (key: string): Pose => ({ out: 0, way: 0, frame: 0, shake: 0, life: 0, shown: [], fast: 0, still: true, whole: key });

  const heights = () => {
    const h = 0.0022 * (40 / count) ** 0.55;               // one leaf
    const under = 0.12, left = 0.1;                         // blocks that stay where they are
    const floor = -(h * (count + 1) + under);
    return { h, under, left, floor, heavy: 0.0075 };
  };

  function lay(i: number, a: number, b: number, bow: number, right: number, left: number, spine: number, steep: number, spread: (v: number) => [number, number]) {
    const curl = mix(1.6, 0.9, host.opts.stiffness);
    const c = sheets[i];
    // Lying leaves are most of the book, and the same from head to tail.
    c.flat = !bow && ((a <= 0 && b <= 0) || (a >= Math.PI && b >= Math.PI));
    for (let r = 0; r < (c.flat ? 1 : LEAF_ROWS); r++) {
      const [da, db] = spread(r / (LEAF_ROWS - 1));
      const root = clamp(a + da, 0, Math.PI);
      const over = (1 - Math.cos(root)) / 2;
      leafShape(sheets[i], r, root, b + db, bow, mix(right, spine, over), curl, (left - spine) * over, steep * over);
    }
    if (c.flat) for (const q of [c.x, c.z, c.a]) for (let r = 1; r < LEAF_ROWS; r++) q.copyWithin(r * LEAF_ACROSS, 0, LEAF_ACROSS);
  }

  /** The book at any time: an exposure is shorter than a step, and a leaf must not jump in the middle of it. */
  function between(clock: number): LeafState {
    const k = Math.floor(clock / LEAF_DT + 1e-6), f = clamp(clock / LEAF_DT - k);
    const step = (i: number) => {
      let s = steps.get(i);
      if (!s) {
        s = { ...sim!.at((i + 0.01) * LEAF_DT) };
        for (const q of ['root', 'tip', 'vRoot', 'vTip'] as const) s[q] = s[q].slice();
        if (steps.size > 24) steps.clear();
        steps.set(i, s);
      }
      return s;
    };
    const a = step(k), b = step(k + 1), c = { ...b, slap: a.slap, since: a.since + f * LEAF_DT };
    for (const q of ['u', 'vu', 'press', 'vPress', 'out', 'vOut', 'grip'] as const) c[q] = mix(a[q], b[q], f);
    for (const q of ['root', 'tip', 'vRoot', 'vTip'] as const) c[q] = a[q].map((v, i) => mix(v, b[q][i], f));
    return c;
  }

  /** `bare`: only how the book stands, without laying out its leaves. */
  function riffle(t: number, clock: number, bare = false): Pose {
    const s = between(clock);
    const n = count;
    let quiet = s.out < 1e-4 && s.press < 1e-3;
    if (quiet) for (let i = 0; i <= n; i++) if (Math.sin(s.root[i]) > 1e-3 || Math.abs(Math.sin(s.tip[i])) > 1e-3) quiet = false;
    if (quiet && (s.u < 0.01 || s.u > n - 0.01)) return still(s.u < 0.01 ? 'from' : 'to');
    const { h, left, floor } = heights();
    const frame = -h * n * smooth(0, 1, s.u / n), spine = frame - 0.0008;
    const steep = leafSteep(s);
    if (!bare) blocks(spine, steep);
    for (let i = 0; !bare && i <= n; i++) {
      const a = clamp(s.root[i], 0, Math.PI), b = s.tip[i];
      // The thumb lets go of a corner, not all at once: the page straightens over the time of one leaf.
      const held = (1 - smooth(0.1, 1.1, s.u - i)) * (1 - smooth(0.9, 1.5, a));
      lay(i, a, b, leafBow(s, i, n, a), -h * i, floor + left + h * i, spine, steep, (v) => {
        const off = (v - s.grip) ** 2 * 1.3;
        if (a <= 0 && b <= 0) return [0, 0];
        if (a >= Math.PI && b >= Math.PI) return [0, 0];
        return [-s.vRoot[i] * 0.009 * off * (1 - held), -s.vTip[i] * mix(0.014, 0.004, held) * off - b * 0.42 * off * held];
      });
    }
    const shown: number[] = [];
    const free = (i: number) => i <= 0 || i > n || Math.abs(s.root[i] - s.root[i - 1]) + Math.abs(s.tip[i] - s.tip[i - 1]) > 0.07;
    for (let i = 0; i <= n; i++) if (free(i) || free(i + 1)) shown.push(i);
    if (s.tip[n] > 0.004 || s.press > 0.01) shown.push(n + 1);
    const out = s.out * host.opts.camera;
    const fast = shown.reduce((v, i) => Math.max(v, i <= n ? Math.abs(s.vTip[i]) : 0), 0) + Math.abs(s.vOut) * 0.6 + Math.abs(s.vPress) * 0.25;
    const shake = s.slap * Math.exp(-s.since * 16) * Math.sin(s.since * 42) * smooth(0, 0.3, s.out);
    return { out, way: at(host.score, 'orbit', Math.min(t, host.score.hold)), frame, shake, life: smooth(0, 0.6, Math.max(s.out, s.press * 0.7)), shown, fast, still: false, whole: '' };
  }

  function turnBack(t: number): Pose {
    const sc = host.score, n = count;
    const camera = at(sc, 'camera', t);
    const p = at(sc, 'turn', t);
    if (camera < 1e-4 && (p <= 0 || at(sc, 'turn', t - 0.2) >= 1)) return still(p <= 0 ? 'to' : 'from');
    const { h, left, floor, heavy } = heights();
    const flat = () => [0, 0] as [number, number];
    const spine = -h * n - 0.002;
    blocks(spine, 0);
    for (let i = 0; i < n; i++) lay(i, Math.PI, Math.PI, 0, 0, floor + left + h * i, spine, 0, flat);
    lay(n, 0, 0, 0, -h * n, 0, 0, 0, flat);
    // The fingers lift the free edge first; coming down, the air holds it back.
    const angle = (d: number) => Math.PI * (1 - at(sc, 'turn', t + d));
    const loose = mix(1.4, 0.6, host.opts.stiffness);
    const a = angle(0), b = angle(mix(0.12, -0.13, smooth(0.15, 0.7, p)) * loose);
    lay(n + HEAVY, a, b, 0, -h * n + heavy, floor + left + h * n, spine, 0, (v) => {
      const later = angle(-0.05 * v) - angle(0);
      return [later * 0.5, later];
    });
    return { out: camera * host.opts.camera, way: at(sc, 'orbit', t), frame: mix(-h * n, -h * n + heavy, smooth(0.2, 0.9, p)), shake: 0, life: smooth(0, 0.6, Math.max(camera, Math.sin(a))), shown: [n - 1, n + HEAVY, n], fast: Math.abs(angle(0.01) - angle(-0.01)) * 50 + Math.abs(at(sc, 'camera', t + 0.01) - at(sc, 'camera', t - 0.01)) * 40, still: false, whole: '' };
  }

  function blocks(spine: number, steep: number) {
    const { h, left, floor } = heights();
    const flat = () => [0, 0] as [number, number];
    lay(count + 1, 0, 0, 0, -h * (count + 1), 0, 0, 0, flat);
    lay(count + 2, Math.PI, Math.PI, 0, 0, floor, floor, 0, flat);
    lay(count + EXTRA, Math.PI, Math.PI, 0, 0, floor + left, spine, steep, flat);
  }

  /* ---- camera ---- */
  function shoot(pose: Pose, back: boolean) {
    const { W, H, spine } = size();
    const { page, along } = basis();
    const far = 2.3 * Math.max(W, H * 0.9);
    const lens = [W / 2 / far, H / 2 / far];
    const k = pose.out;
    const world = (u: number, v: number, z: number) => [page[0] + page[1] * u + along[0] * v, page[2] + page[3] * u + along[1] * v, z];
    const vec = (u: number, v: number, z: number) => [page[1] * u + along[0] * v, page[3] * u + along[1] * v, z];
    // Out to the side of the fore-edge and down towards the tail, looking a little past the spine.
    const yaw = k * (back ? 0.8 + 0.06 * pose.way : 0.52 + 0.06 * pose.way), pitch = k * (back ? 0.36 : 0.42 - 0.03 * pose.way);
    const target = world(0.5 - k * (back ? 0.4 : 0.02), spine * (0.5 - k * 0.02), pose.frame + k * (back ? 0.3 : 0.1));
    const d = far * (1 + k * (back ? 0.62 : 0.34)) * (1 + pose.shake * 0.012);
    const dir = vec(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const eye = target.map((v, i) => v + dir[i] * d);
    const ahead = dir.map((v) => -v);
    const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const unit = (a: number[]) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
    const right = unit(cross(ahead, [0, 1, 0]));
    const up = cross(right, ahead);
    const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const n = 0.1, f = 12;
    const rows = [right.map((v) => v / lens[0]), up.map((v) => v / lens[1]), ahead];
    const view = new Float32Array(16);
    for (let c = 0; c < 3; c++) { view[c * 4] = rows[0][c]; view[c * 4 + 1] = rows[1][c]; view[c * 4 + 2] = ahead[c] * ((f + n) / (f - n)); view[c * 4 + 3] = ahead[c]; }
    view[12] = -dot(rows[0], eye);
    view[13] = -dot(rows[1], eye);
    view[14] = -dot(ahead, eye) * ((f + n) / (f - n)) - (2 * f * n) / (f - n);
    view[15] = -dot(ahead, eye);
    return { view, eye, right, up, ahead, lens, vec, unit, page, along, W, H };
  }

  /** The leaves as they stand now, for the vertex shader. What was there before is kept as the place they came from. */
  function write() {
    const last = table.tex;
    table = { ...table, tex: before };
    before = last;
    const across = LEAF_ACROSS * 2 * 4;
    for (let i = 0; i < count + 1 + EXTRA; i++) {
      const c = sheets[i];
      const alike = c.flat && !c.lit;
      for (let r = 0; r < (alike ? 1 : LEAF_ROWS); r++) for (let k = 0; k < LEAF_ACROSS; k++) {
        const p = (i * LEAF_ROWS + r) * across + k * 8, q = r * LEAF_ACROSS + k;
        const lo = r ? q - LEAF_ACROSS : q, hi = r < LEAF_ROWS - 1 ? q + LEAF_ACROSS : q, per = (LEAF_ROWS - 1) / (hi === lo ? 1 : (hi - lo) / LEAF_ACROSS);
        numbers[p] = c.x[q]; numbers[p + 1] = c.z[q]; numbers[p + 2] = (c.x[hi] - c.x[lo]) * per; numbers[p + 3] = (c.z[hi] - c.z[lo]) * per;
        numbers[p + 4] = c.near[q]; numbers[p + 5] = c.far[q]; numbers[p + 6] = Math.cos(c.a[q]); numbers[p + 7] = Math.sin(c.a[q]);
      }
      if (alike) for (let r = 1; r < LEAF_ROWS; r++) numbers.copyWithin((i * LEAF_ROWS + r) * across, i * LEAF_ROWS * across, (i * LEAF_ROWS + 1) * across);
    }
    gl.bindTexture(gl.TEXTURE_2D, table.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, table.width, table.height, gl.RGBA, gl.FLOAT, numbers);
  }

  /** Put numbers in the table and in the lists of what to draw. `kept`: the light of the exposure before will do. */
  function pack(pose: Pose, lamp: LeafLamp, back: boolean, kept: boolean) {
    const n = count;
    const { h, under, left, heavy } = heights();
    const line = back ? [...Array(n).keys(), n + HEAVY, n, n + 1] : [...Array(n + 2).keys()];
    const seen = new Set(pose.shown);
    line.forEach((i, q) => {
      if (kept && seen.has(i) && sheets[i].lit) return;
      sheets[i].lit = seen.has(i);
      if (seen.has(i)) leafLight(sheets[i], q ? sheets[line[q - 1]] : sheets[n + EXTRA], q < line.length - 1 ? sheets[line[q + 1]] : null, lamp);
      else { sheets[i].near.fill(0.25); sheets[i].far.fill(0.25); }
    });
    const shaded = !back && sheets[0].a[LEAF_ACROSS - 1] < 3, base = sheets[n + EXTRA];
    if (!shaded) { base.near.fill(0.3); base.far.fill(0.3); }
    const again = !(kept && base.lit);
    base.lit = shaded;
    if (shaded && again) leafLight(sheets[n + EXTRA], null, sheets[0], lamp);
    write();
    /** A leaf by itself, or a run of leaves that lie close enough to be drawn as one block. */
    interface Piece { first: number; last: number; thick: number; lines: number }
    const list = (l: (typeof lists)[number], pieces: Piece[]) => {
      const fill = (name: string, of: (p: Piece) => number[]) => { pieces.forEach((p, q) => l.room.set(of(p), q * 4)); l.mesh.update(name, l.room.subarray(0, pieces.length * 4)); };
      fill('leaf', (p) => [p.first * LEAF_ROWS, p.last * LEAF_ROWS, p.thick, p.lines]);
      fill('front', (p) => prints[p.first].front);
      fill('back', (p) => prints[p.last].back);
      fill('inks', (p) => prints[p.first].inks);
      l.used = pieces.length;
    };
    const one = (i: number): Piece => (i === n + 2 ? { first: i, last: n + EXTRA, thick: 0, lines: Math.round(left / h) } : { first: i, last: i, thick: i === n + 1 ? under : i === n + HEAVY ? heavy : h, lines: i === n + 1 ? Math.round(under / h) : 1 });
    const whole = [...pose.shown];
    if (!back && sheets[0].a[LEAF_ACROSS - 1] < 3.1) whole.push(n + 2);
    // Nearest first: that is the leaf standing edge-on to the camera, then away from it on both sides.
    const angle = (i: number) => sheets[i].a[LEAF_ACROSS * 3 + (LEAF_ACROSS >> 1)];
    whole.sort((p, q) => Math.abs(angle(p) - 1) - Math.abs(angle(q) - 1) || p - q);
    // A leaf that lies flat shows one side only, so only one is drawn.
    const fronts = whole.filter((i) => Math.min(...sheets[i].a) < 1.75), backs = whole.filter((i) => Math.max(...sheets[i].a) > 0.6);
    const lit = (side: 'near' | 'far') => (i: number) => i !== n + 1 && i !== n + 2 && Math.max(...sheets[i][side]) > 0.08 * leafOpen(lamp);
    list(lists[0], fronts.filter((i) => !lit('far')(i)).map(one));
    list(lists[1], backs.filter((i) => !lit('near')(i)).map(one));
    list(lists[2], fronts.filter(lit('far')).map(one));
    list(lists[3], backs.filter(lit('near')).map(one));
    const rims = [...new Set([...whole, n + 1, n + 2])].map(one);
    for (let i = 0; i <= n; i++) {
      if (seen.has(i)) continue;
      const first = i;
      while (i < n && !seen.has(i + 1)) i++;
      rims.push({ first, last: i, thick: h, lines: i - first + 1 });
    }
    list(lists[4], rims);
  }

  return {
    layout() {
      const o = host.opts;
      host.plate('from'); // asked for early, so that the piece waits for them
      host.plate('to');
      if (count !== Math.round(o.leaves)) { count = Math.round(o.leaves); build(count); printKey = ''; }
      const key = `${count} ${o.style} ${o.seed}`;
      if (key !== printKey) { printKey = key; compose(); }
      return count;
    },
    onInput: (t) => (steps.clear(), sim?.forget(t)),
    draw({ t, clock, still: paused, quality }) {
      const o = host.opts, s = host.score;
      develop();
      wake();
      const W = g.canvas.width, H = g.canvas.height;
      const back = t > s.hold && t === clock;
      const moment = (d: number, bare = false) => (back ? turnBack(Math.max(s.hold, t + d)) : riffle(clamp(t + d, 0, s.hold), Math.max(0, clock + d), bare));
      // In order of time, because a simulation that has to go back starts from its last snapshot.
      if (!back) moment(-o.shutter / 360 / 24, true);
      const now = moment(0, true);
      if (now.still) {
        g.begin(null);
        copy.use({ plates: pictures, which: now.whole === 'from' ? 0 : 1 });
        g.draw();
        return;
      }
      const lamp: LeafLamp = { key: Math.PI / 2 - (o.light * Math.PI) / 180, soft: 0.34, shade: o.shadow, sheer: o.sheer, sky: back ? 0.17 : 0.3 };
      const open = leafOpen(lamp);
      const { h, floor, under } = heights();
      // The exposure never outruns the samples: what lies between two of them is closed by the film, and that only goes so far.
      const streak = (now.fast * (o.shutter / 360 / 24) * Math.max(W, H)) / 1.4;
      const samples = paused ? Math.round(clamp(streak / 3, 6, quality > 0.8 ? 20 : 10)) : quality > 0.8 ? 4 : 3;
      const shutter = o.shutter * Math.min(1, (samples * (paused ? 6 : 12)) / Math.max(streak, 1));
      const when = (i: number) => (((i + 0.5) / samples - 0.5) * shutter) / 360 / 24;
      /** The camera for this moment. Every exposure is shifted by part of a pixel, which smooths the edges. */
      const stand = (pose: Pose, i: number) => {
        const cam = shoot(pose.still ? { ...now, out: 0 } : pose, back);
        const jog = [(((i + 1) * 0.7549) % 1) - 0.5, (((i + 1) * 0.5698) % 1) - 0.5];
        for (let c = 0; c < 4; c++) for (const e of [0, 1]) cam.view[c * 4 + e] += ((jog[e] * 2) / (e ? H : W)) * cam.view[c * 4 + 3];
        return cam;
      };
      // The first exposure needs to know where the leaves came from, too.
      let last = moment(when(-1));
      if (!last.still) write();
      film.expose(samples, paused ? 12 : quality > 0.4 ? 5 : 4, clamp((streak * shutter) / Math.max(o.shutter, 1) / samples / 2 + 0.5, 1, 6), (i) => {
        const pose = moment(when(i));
        const cam = stand(pose, i), was = stand(last, i);
        const trail = pose.still || last.still ? 0 : 1;
        last = pose;
        if (pose.still) moment(0);
        pack(pose.still ? now : pose, lamp, back, !paused && i > 0);
        const toKey = cam.unit(cam.vec(Math.cos(lamp.key), 0.3, Math.sin(lamp.key))), toSide = cam.unit(cam.vec(0.8, -0.28, 0.5));
        const exposure = mix(1, 0.92, pose.life);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        const { page, along } = cam;
        const lit = { curves: table, before: { ...table, tex: before }, view: cam.view, viewBefore: was.view, frame: [W, H, trail], heavy: g.half ? 10 : 0, page, along, eye: cam.eye, toKey, toSide, edge: linear(o.edge).slice(0, 3), paper: [0.93, 0.93, 0.93], gloss: o.gloss, exposure };
        const show = (...which: number[]) => { for (const i of which) if (lists[i].used) g.draw(lists[i].mesh, undefined, lists[i].used); };
        const face = { ...lit, plates: pictures, life: pose.life, open, sheer: o.sheer * (back ? 1.5 : 0.9), stage: [cam.W, cam.H], cells: 44 / Math.max(cam.W, cam.H * 0.8) };
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        gl.frontFace(o.binding === 'right' ? gl.CW : gl.CCW);
        veil.use(lit);
        gl.colorMask(false, false, false, false);
        show(0, 1, 2, 3);
        gl.colorMask(true, true, true, true);
        thin.use(face);
        show(2, 3);
        paper.use(face);
        show(0, 1);
        gl.disable(gl.CULL_FACE);
        rim.use(lit);
        show(4);
        desk.use({ eye: cam.eye, right: cam.right, up: cam.up, ahead: cam.ahead, lens: cam.lens, toKey, desk: linear(o.desk).slice(0, 3), page, along, level: floor, exposure, shade: o.shadow, bulk: h * count + under });
        g.draw();
        gl.disable(gl.DEPTH_TEST);
      });
    },
    dispose() {
      gl.deleteTexture(table.tex);
      gl.deleteTexture(before);
      gl.deleteTexture(pictures.tex);
      g.dispose();
    },
  };
}

export const leaf = define({
  id: 'leaf',
  params,
  score,
  mount,
  media: mediaKit,
  poster: 0.295,
  ratio: 10 / 16,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3,
  say: () => '',
});
