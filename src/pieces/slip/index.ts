import {
  GL, Sim, at, clamp, color, control, controlParams, define, flag, font, linear, mix, num, quadVert, smooth, text,
  type ControlOptions, type Host, type Mesh, type Renderer, type Score, type Signal, type Tex, type Values,
} from '../../core';
import { slipOrder, slipScore, slipScript, type SlipOrder } from './score';
import { slipSheet, type SlipSheet } from './type';
import { SLIP_DT, SLIP_OUT, slipRun, slipSeen, slipWorld, type SlipEye, type SlipState, type SlipStrip, type SlipWorld } from './paper';
import { SLIP_RIP } from './score';
import { slipBlurFrag, slipCastFrag, slipCastVert, slipCopyFrag, slipFrag, slipRushFrag, slipRushVert, slipSceneFrag, slipVert } from './shaders';

/**
 * Slip: an order summary or a notice, printed line by line, read, and torn off. The paper is simulated as a
 * strip that bends and twists; the tear runs along the cutter's teeth from the edge that carries the pull.
 */
const slipParams = {
  ...controlParams,
  value: flag(false, '已撕下', { hint: '操作模式用：關 = 印好掛著，開 = 撕掉了；從開改成關會印下一張' }),
  lines: text('Oak | 3 kg | 18.00\nSteel | 4 m | 9.50\nHands | 6 h | 132.00\nRoad | 410 km | 21.00\nUs | 1 | 39.50', '明細', { multiline: true, max: 900, hint: '每行「名稱 | 數量 | 金額」，後兩格可以不填' }),
  title: text('One chair\nNo. 0412', '標題', { multiline: true, max: 160, hint: '第一行大，其餘小' }),
  total: text('Total', '合計', { max: 40, hint: '金額自動加總；寫成「Total | 99.00」就用你給的；留空不印' }),
  currency: text('EUR', '幣別', { max: 12 }),
  columns: num(28, '紙寬', { min: 20, max: 44, step: 1, unit: '字', hint: '一行排幾個小字；字多，紙就寬、字就小' }),
  curl: num(0.8, '捲度', { min: -1.4, max: 1.6, hint: '紙捲留下的彎：正的往前翹，負的往後捲' }),
  pull: num(1, '撕開力道', { min: 0.5, max: 2, unit: '×', hint: '要拉多遠才會撕開' }),
  paper: color('#f4f4f2', '紙色'),
  ink: color('#0a0a0a', '字色'),
  accent: color('#f0240a', '合計顏色', { hint: '鍵盤停在上面時，出紙口也用這個顏色' }),
  ground: color('#0a0a0a', '底色', { clear: true }),
  font: font('700 "Helvetica Neue", Helvetica, Arial, "Noto Sans TC", sans-serif', '大字字體'),
  mono: font('400 ui-monospace, "SF Mono", Menlo, Consolas, "Noto Sans TC", monospace', '小字字體'),
};
type SlipOptions = Values<typeof slipParams>;

const SLIP_LIP = 0.035;                       // how far the cutter stands in front of the paper

function slipMount(host: Host<SlipOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const sheetPass = g.program(slipVert, slipFrag);
  const rushPass = g.program(slipRushVert, slipRushFrag);
  const castPass = g.program(slipCastVert, slipCastFrag);
  const blur = g.program(quadVert, slipBlurFrag);
  const copy = g.program(quadVert, slipCopyFrag);
  const scene = g.program(quadVert, slipSceneFrag);
  const float = { float: true };
  const cast = g.target(8, 8, { float: true, depth: true }), half = g.target(8, 8, float), near1 = g.target(8, 8, float), near2 = g.target(8, 8, float);
  const flow = g.target(8, 8, { float: true, depth: true }), flowHalf = g.target(8, 8, float), flowed = g.target(8, 8, float);
  const layer = g.target(8, 8, float), sum = g.target(8, 8, float);
  const crisp = gl.getExtension('EXT_texture_filter_anisotropic');

  /* ---- multisampled stage for clean edges ---- */
  const stage = gl.createFramebuffer()!, stageColor = gl.createRenderbuffer()!, stageDepth = gl.createRenderbuffer()!;
  const format = g.half ? gl.RGBA16F : gl.RGBA8;
  const offered = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
  const finest = Math.min(4, offered?.[0] ?? 0);
  let stageKey = '';
  const sizeStage = (w: number, h: number, samples: number) => {
    const key = `${w} ${h} ${samples}`;
    if (stageKey === key) return;
    stageKey = key;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, stageDepth);
  };

  /* ---- one flat sheet, bent in the vertex shader ---- */
  const cols = 10, rows = 120;
  const spots = new Float32Array((cols + 1) * (rows + 1) * 2), index = new Uint16Array(cols * rows * 6);
  for (let j = 0, k = 0, q = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    spots[k++] = i / cols; spots[k++] = j / rows;
    const a = j * (cols + 1) + i;
    if (i < cols && j < rows) { index.set([a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1], q); q += 6; }
  }
  const mesh: Mesh = g.mesh({ at: { size: 2, data: spots } }, ['at'], index);
  const nodes: Tex = { tex: gl.createTexture()!, width: 1, height: 8 };
  let data = new Float32Array(0);
  const print: Tex = { tex: gl.createTexture()!, width: 1, height: 1 };

  let order: SlipOrder;
  let sheet: SlipSheet;
  let world: SlipWorld | null = null;
  let sim: Sim<SlipState> | null = null;
  let scale = 100;                           // CSS pixels to one paper width, once the camera has come to rest
  let near = 1;                              // how much closer it starts
  let inked = '';
  let shown: SlipState | null = null, shownAt = 0;

  /* A pressed key also reports that it was let go, and so does a control that loses the focus. Only the page may ask for the next print. */
  const byKey = new WeakSet<Signal>(), idle = new WeakSet<Signal>();
  let source: '' | 'key' | 'blur' = '';
  const box = host.root.parentElement!;
  const on = (type: string, what: typeof source, capture: boolean) => {
    const fn = () => { source = what; };
    box.addEventListener(type, fn, capture);
    return () => box.removeEventListener(type, fn, capture);
  };
  const off = [on('keydown', 'key', true), on('keydown', '', false), on('keyup', 'key', true), on('keyup', '', false), on('blur', 'blur', true), on('focusout', '', false)];

  const room = () => {
    const { width: W, height: H, live } = host;
    if (live) {
      const lip = clamp(H * 0.045, 10, 18);
      return { wide: Math.min(W - 24, 460), high: H - lip - Math.max(6, H * 0.02), lip: lip / H, x: 0.5 };
    }
    const flat = W / H;
    return { wide: flat > 1.15 ? Math.min(W * 0.5, H * 0.82) : W * mix(0.74, 0.6, smooth(0.7, 1.15, flat)), high: H * 0.83, lip: 0.085, x: flat > 1.15 ? 0.45 : 0.49 };
  };
  /** The stage and the lens. In a product it looks straight at the paper and never moves. */
  function look(t: number): SlipEye {
    const { width: W, height: H, live } = host, r = room();
    const c = live ? 1 : at(host.score, 'camera', t), drift = live ? 0 : t / host.score.end;
    const yaw = live ? 0 : mix(0.34, 0.2, c) - 0.05 * drift, pitch = live ? 0 : mix(-0.16, 0.05, c), far = live ? 9 : 5.2;
    const size = scale * (live ? 1 : mix(near, 1, c));
    const back = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
    return {
      eye: back.map((v) => v * far), ahead: back.map((v) => -v), right,
      up: [back[1] * right[2] - back[2] * right[1], back[2] * right[0] - back[0] * right[2], back[0] * right[1] - back[1] * right[0]],
      mid: [r.x, live ? r.lip : mix(0.3, r.lip, c)], zoom: [(size * far) / W, (size * far) / H],
    };
  }
  const wall = () => (host.live ? -0.16 : -0.34);

  function lay(what: ReadonlySet<string>) {
    const o = host.opts;
    const has = (...k: string[]) => ['*', ...k].some((q) => what.has(q));
    if (has('size', 'font', 'lines', 'title', 'total', 'currency', 'columns', 'mono', 'live')) {
      order = slipOrder(o);
      const r = room();
      sheet = slipSheet(order, o, r.high / r.wide, host.live);
      scale = Math.min(r.wide, r.high / sheet.length);
      near = clamp((host.width * 0.84) / scale, 1, 1.42);
      inked = '';
      world = null;
    }
    if (!world || has('value', 'curl', 'pull', 'score', 'live')) {
      world = slipWorld({ stops: sheet.stops, length: sheet.length, curl: o.curl, pull: o.pull, live: host.live, score: host.score, wall: wall(), look, byKey, idle });
      nodes.width = world.n + 3;
      data = new Float32Array(nodes.width * nodes.height * 4);
      gl.bindTexture(gl.TEXTURE_2D, nodes.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, nodes.width, nodes.height, 0, gl.RGBA, gl.FLOAT, null);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    }
    sim = new Sim<SlipState>({ dt: SLIP_DT, every: 24, init: world.init(!!(o as unknown as ControlOptions).value), clone: world.clone, advance: world.advance }, host.input);
    shown = null;
  }

  /** The print is made a little finer than it is ever seen, so that small type stays sharp when the paper bends. */
  function ink() {
    const px = Math.min(2048, Math.round(scale * Math.max(host.dpr, Math.min(2, window.devicePixelRatio || 1)) * (host.live ? 1.25 : near * 1.15)));
    if (inked === String(px)) return;
    inked = String(px);
    const c = sheet.paint(px);
    gl.bindTexture(gl.TEXTURE_2D, print.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (crisp) gl.texParameterf(gl.TEXTURE_2D, crisp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    print.width = c.width;
    print.height = c.height;
  }

  /** Hand the rails to the shaders. Returns the top speed. */
  function pose(strips: SlipStrip[]): number {
    let fast = 0;
    strips.forEach((b, k) => {
      for (let e = 0; e < 4; e++) {
        const src = e < 2 ? b.p : b.m, start = (k * 4 + e) * nodes.width * 4;
        for (let i = 0; i < b.n; i++) for (let q = 0; q < 3; q++) {
          const x = src[(i * 2 + (e & 1)) * 3 + q];
          data[start + (i + 1) * 4 + q] = x;
          if (e > 1) fast = Math.max(fast, Math.abs(x));
        }
        const end = start + (b.n + 1) * 4;
        for (let q = 0; q < 3; q++) {
          data[start + q] = 2 * data[start + 4 + q] - data[start + 8 + q];
          data[end + q] = 2 * data[end - 4 + q] - data[end - 8 + q];
          data[end + 4 + q] = data[end + q];
        }
      }
    });
    gl.bindTexture(gl.TEXTURE_2D, nodes.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, nodes.width, nodes.height, gl.RGBA, gl.FLOAT, data);
    return fast;
  }

  /** The part of the canvas the strips cover: left, bottom, width, height in its own pixels. */
  function frameOf(strips: SlipStrip[], lens: SlipEye, w: number, h: number, margin: number): [number, number, number, number] {
    let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
    for (const b of strips) for (let o = 0, end = Math.min(b.n, Math.ceil(b.out / world!.ds) + 1) * 6; o < end; o += 3) {
      const [x, y] = slipSeen(lens, b.p[o], b.p[o + 1], b.p[o + 2]);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const pad = margin + 0.03 * scale * (w / host.width);
    const l = clamp(Math.floor(x0 * w - pad), 0, w), r = clamp(Math.ceil(x1 * w + pad), l, w);
    const low = clamp(Math.floor((1 - y1) * h - pad), 0, h), top = clamp(Math.ceil((1 - y0) * h + pad), low, h);
    return [l, low, r - l, top - low];
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, `${o.title}${o.lines}${o.total}0123456789.,國`);
      host.needFont(o.mono, `${o.title}${o.lines}${o.total}${o.currency}0123456789.,國`);
      lay(changed);
      return order.items.length;
    },
    onInput(t) {
      const s = host.input.signals[host.input.signals.length - 1];
      if (source && s) (source === 'key' ? byKey : idle).add(s);
      if (source === 'blur') source = '';
      sim?.forget(t);
    },
    value: (t) => sim!.at(t).value,
    grab: (x, y) => !!world && !!shown && !shown.torn && !(host.opts as unknown as ControlOptions).disabled && !!world.pick(shown.hung, shownAt, x, y, Math.max(0.05, 14 / host.height)),
    draw({ t, clock, still, quality }) {
      const o = host.opts as SlipOptions & ControlOptions, W = world!, { live } = host;
      ink();
      const s = sim!.at(clock);
      shown = s;
      shownAt = t;
      const lens = look(t), strips = s.loose ? [s.hung, s.loose] : [s.hung];
      const lead = clock - Math.floor(clock / SLIP_DT + 1e-6) * SLIP_DT;
      const speed = pose(strips);
      const w = g.canvas.width, h = g.canvas.height;

      /* ---- light: a large soft box, high on the left; in the film it travels a little ---- */
      const sweep = live ? 0 : at(host.score, 'light', t);
      const lamp = live ? [-3.4, 4.2, 7.5] : [mix(-3, -1.7, sweep), mix(3.2, 2.4, sweep), mix(1.9, 2.3, sweep)];
      const back = wall(), len = sheet.length;
      const to = [lamp[0], lamp[1] + len * 0.3, lamp[2]], d = Math.hypot(...to), nl = to[2] / d;
      const expo = (0.84 - 0.09) / (((nl + 0.12) / 1.12) * ((Math.hypot(...lamp) / d) ** 2));
      const field = [0.35, -len * 0.5 - 0.1, 2.2, len * 0.5 + 1.1];

      /* the flag's edge runs through the lamp and two places on the paper, so it is aimed at the paper itself */
      const e0 = [-0.9, mix(-0.4, -0.96, sweep) * len, 0], e1 = [0.9, mix(-0.12, -0.56, sweep) * len, 0];
      const a0 = e0.map((v, i) => v - lamp[i]), a1 = e1.map((v, i) => v - lamp[i]);
      const edge = [a1[1] * a0[2] - a1[2] * a0[1], a1[2] * a0[0] - a1[0] * a0[2], a1[0] * a0[1] - a1[1] * a0[0]].map((v) => v / (Math.hypot(...a0) * Math.hypot(...a1)));
      const el = Math.hypot(...edge), flagged = live ? [0, 0, 0, -1] : [...edge.map((v) => v / el), 0.43];

      const run = s.rip >= 0 ? slipRun((clock - s.rip) / SLIP_RIP) : 2;
      const common = (k: number, b: SlipStrip) => ({
        nodes, base: k * 4, step1: W.ds, reach: b.cut < 0 ? b.out + 0.14 : b.cut, right: lens.right, up: lens.up, ahead: lens.ahead, eye: lens.eye, mid: lens.mid, zoom: lens.zoom,
        rip: [run, s.side, b.cut < 0 ? b.out : b.cut], off: b.cut < 0 ? 0 : 1, outward: [Math.cos(SLIP_OUT), Math.sin(SLIP_OUT)],
        lamp, field, wall: back,
      });
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');

      /* ---- shadows ---- */
      const fine = still ? 90 : 42, a = Math.round(field[2] * 2 * fine), b = Math.round(field[3] * 2 * fine);
      g.resize(cast, a, b);
      for (const m of [half, near1, near2]) g.resize(m, m === near1 ? a : a >> 1, m === near1 ? b : b >> 1);
      g.begin(cast);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      strips.forEach((q, k) => { castPass.use({ ...common(k, q), moment: lead }); g.draw(mesh); });
      gl.disable(gl.DEPTH_TEST);
      const smear = (from: Tex, out: typeof near1, by: number) => {
        const k = by / 1.75 / 2;
        g.begin(half); blur.use({ src: from, dir: [k / field[2], 0] }); g.draw();
        g.begin(out); blur.use({ src: half, dir: [0, k / field[3]] }); g.draw();
      };
      smear(cast, near1, 0.022);
      smear(near1, near2, live ? 0.06 : 0.1);

      /* ---- paper ---- */
      const open = 200 / 360 / 24, long = speed * open * scale * (w / host.width);
      const n = long < 1.5 ? 1 : still ? Math.round(clamp(long / 4, 4, 4 + 10 * quality)) : g.half ? 1 : 3;
      g.resize(layer, w, h);
      g.resize(sum, w, h);
      g.begin(sum);
      sizeStage(w, h, still || quality > 0.8 ? finest : 0);     // the edges are soft without it; folds are not
      const box = frameOf(strips, lens, w, h, 8 + long);      // most of the picture has no paper in it
      const hand = s.hand.on && !s.hand.loose ? clamp(s.strain) : 0;
      for (let i = 0; i < n; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
        gl.viewport(0, 0, w, h);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(box[0], box[1], box[2], box[3]);
        gl.clearColor(0, 0, 0, 0);
        gl.depthMask(true);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        strips.forEach((q, k) => {
          sheetPass.use({
            ...common(k, q), moment: lead + (n > 1 ? ((i + 0.5) / n - 0.5) * open : 0), print, near1, near2,
            paper: linear(o.paper).slice(0, 3), ink: linear(o.ink).slice(0, 3), accent: linear(o.accent).slice(0, 3),
            hot: sheet.hot, tall: [len + 0.1, q.out], pinch: [s.hand.u, s.hand.s, q.cut < 0 ? hand : 0, s.side], seed: o.seed, lip: SLIP_LIP, dim: o.disabled ? 1 : 0, expo, flagged,
          });
          g.draw(mesh);
        });
        gl.disable(gl.DEPTH_TEST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, layer.fbo);
        const [bl, bb] = box, br = bl + box[2], bt = bb + box[3];
        if (box[2] && box[3]) gl.blitFramebuffer(bl, bb, br, bt, bl, bb, br, bt, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        // Only the part that was drawn is taken over: around it, `layer` may still hold an older picture.
        g.begin(sum, null);
        g.blend('add');
        copy.use({ src: layer, weight: 1 / n });
        g.draw();
        g.blend('off');
        gl.disable(gl.SCISSOR_TEST);
      }
      /* between two of those moments the picture is drawn out along its own way */
      const gap = g.half && long >= 1.5 ? open / n : 0;
      if (gap) {
        const fa = Math.max(8, Math.round(host.width / 7)), fb = Math.max(8, Math.round(host.height / 7));
        for (const m of [flow, flowHalf, flowed]) g.resize(m, fa, fb);
        g.begin(flow);
        gl.enable(gl.DEPTH_TEST);
        strips.forEach((q, k) => { rushPass.use({ ...common(k, q), moment: lead }); g.draw(mesh); });
        gl.disable(gl.DEPTH_TEST);
        g.begin(flowHalf); blur.use({ src: flow, dir: [1.4 / fa, 0] }); g.draw();
        g.begin(flowed); blur.use({ src: flowHalf, dir: [0, 1.4 / fb] }); g.draw();
      }

      const clear = o.ground === 'transparent';
      const strong = (c: string) => { const [r, q, z] = linear(c); return 0.2126 * r + 0.7152 * q + 0.0722 * z; };
      g.begin(null);
      scene.use({
        layer: sum, rush: flowed, near1, near2, eye: lens.eye, right: lens.right, up: lens.up, ahead: lens.ahead, mid: lens.mid, zoom: lens.zoom, lamp, field, wall: back, lip: SLIP_LIP, flagged,
        // The focus is drawn on the black body of the cutter: a dark accent would not be seen there.
        accent: strong(o.accent) > 0.12 ? linear(o.accent).slice(0, 3) : [0.9, 0.9, 0.9],
        ground: clear ? [0, 0, 0, 0] : [...linear(o.ground).slice(0, 3), 1], gap, live: live ? 1 : 0, focus: live && host.focused ? 1 : 0, dim: o.disabled ? 1 : 0,
      });
      g.draw();
    },
    dispose() { off.forEach((fn) => fn()); g.dispose(); },
  };
}

const slipSay = (o: SlipOptions) => {
  const { items, title, label, sum, unit } = slipOrder(o);
  return [title.join(' '), ...items.map((i) => [i.name, i.count, i.price].filter(Boolean).join(' ')), [label, sum, unit].filter(Boolean).join(' ')].filter(Boolean).join('，');
};

export const slip = define({
  id: 'slip',
  params: slipParams,
  score: (o: SlipOptions): Score => slipScore(o),
  script: slipScript,
  mount: slipMount,
  control: control<SlipOptions & ControlOptions>({ kind: 'button', label: (o) => `撕下 ${slipSay(o)}`, spoken: (v) => (v ? '已撕下' : '') }),
  poster: 0.93,
  ratio: 1.3,
  interactive: 'press',
  touch: 'pan-y',
  settle: 4.8,
  say: slipSay,
});
