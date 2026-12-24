import {
  GL, Sim, at, clamp, color, define, linear, media, mediaKit, num, quadVert,
  type Host, type Mesh, type Renderer, type Score, type Target, type Tex, type Values,
} from '../../core';
import { YANK_DT, YANK_FAR, yankWorld, type YankState, type YankWorld } from './cloth';
import { yankBlurFrag, yankCastFrag, yankCastVert, yankCopyFrag, yankFrag, yankPlateFrag, yankRushFrag, yankRushVert, yankSceneFrag, yankVert } from './shaders';

/**
 * Yank: the first picture is printed on satin that lies on the second one. Somebody pinches it, gathers
 * it, and pulls it off the table. What lies under it does not move. Then it is thrown back.
 */
const yankParams = {
  from: media('', '前'),
  to: media('', '後'),
  wait: num(0.9, '開始前停留', { min: 0, max: 4, unit: '秒' }),
  angle: num(-35, '抽走方向', { min: -180, max: 180, step: 1, unit: '°', hint: '0 = 往右，90 = 往上' }),
  pinch: num(-0.7, '捏起位置', { min: -1, max: 1, hint: '-1 捏遠端，整塊布翻面抽走；1 捏近端，平平滑出去' }),
  offset: num(0.2, '捏點偏移', { min: -1, max: 1, hint: '偏離中線多少，偏得越多布轉得越厲害' }),
  force: num(1, '抽的力道', { min: 0.5, max: 1.6, unit: '×', hint: '只改抽走那一下的快慢' }),
  weight: num(0.45, '布的重量', { min: 0, max: 1, hint: '0 = 薄絲，吃風、飄；1 = 厚緞，垂、快' }),
  stiff: num(0.3, '布的硬度', { min: 0, max: 1, hint: '低：細碎的皺褶；高：寬大的摺' }),
  sheen: num(0.8, '緞面光澤', { min: 0, max: 1.6, hint: '0 = 棉布' }),
  lining: color('#f0240a', '裡布顏色'),
  shadow: num(0.8, '影子', { min: 0, max: 1 }),
  shutter: num(200, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};
type YankOptions = Values<typeof yankParams>;

function yankScore(o: YankOptions): Score {
  const a = o.wait, held = a + 0.27, go = a + 0.4, gone = go + 0.8 / o.force, hold = gone + 2.0, land = hold + 0.55, end = hold + 1.55;
  return {
    tracks: {
      grip: { label: '捏緊', count: 1, keys: [{ t: a, v: 0, e: [0.4, 0.12, 0.5, 1] }, { t: held, v: 1 }] },
      pull: { label: '抽', count: 1, keys: [{ t: a, v: 0, e: [0.5, 0, 0.6, 0.8] }, { t: held, v: 0.03, e: [0.4, 0.3, 0.8, 0.7] }, { t: go, v: 0.058, e: [0.5, 0.05, 0.8, 0.66] }, { t: gone, v: 1 }] },
      lift: { label: '提起', count: 1, keys: [{ t: a, v: 0, e: [0.4, 0, 0.5, 1] }, { t: go, v: 0.16, e: [0.3, 0, 0.5, 1] }, { t: gone, v: 0.42 }] },
      fly: { label: '拋回', count: 1, keys: [{ t: hold, v: 0, e: [0.2, 0.45, 0.4, 1] }, { t: land, v: 1 }] },
      high: { label: '拋高', count: 1, keys: [{ t: hold, v: 0.36, e: [0.3, 0.2, 0.6, 1] }, { t: hold + 0.34, v: 0.56, e: [0.5, 0, 0.7, 1] }, { t: land + 0.42, v: 0 }] },
      calm: { label: '貼平', count: 1, keys: [{ t: land - 0.05, v: 0, e: [0.3, 0.2, 0.7, 0.85] }, { t: end - 0.03, v: 1 }] },
    },
    marks: [{ t: go, label: '抽' }, { t: gone, label: '離場' }, { t: land, label: '落下' }],
    hold,
    end,
  };
}

const YANK_LAMP = (() => { const l = [-0.78, 0.82, 0.86], d = Math.hypot(...l); return l.map((v) => v / d); })();
const YANK_MARGIN = 0.6;                     // how far around the stage shadows are still followed

function yankMount(host: Host<YankOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const cloth = g.program(yankVert, yankFrag);
  const cast = g.program(yankCastVert, yankCastFrag);
  const rush = g.program(yankRushVert, yankRushFrag);
  const blur = g.program(quadVert, yankBlurFrag);
  const copy = g.program(quadVert, yankCopyFrag);
  const scene = g.program(quadVert, yankSceneFrag);
  const plain = g.program(quadVert, yankPlateFrag);
  const near = [0, 1, 2, 3].map((i) => g.target(8, 8, { float: true, depth: !i }));
  const spare = [0, 1, 2, 3].map(() => g.target(8, 8, { float: true }));
  const flow = [0, 1, 2].map((i) => g.target(8, 8, { float: true, depth: !i }));
  const layer = g.target(8, 8, { float: true });
  const sum = g.target(8, 8, { float: true });

  /* ---- pictures: one texture each, filled again when the picture changes ---- */
  const crisp = gl.getExtension('EXT_texture_filter_anisotropic');
  let sharp = 0;
  const seen: Record<string, { version: number; tex: Tex }> = {};
  const picture = (key: 'from' | 'to'): Tex => {
    const plate = host.plate(key);
    const known = (seen[key] ??= { version: -1, tex: { tex: gl.createTexture()!, width: 0, height: 0 } });
    if (known.version !== plate.version) {
      known.version = plate.version;
      known.tex.width = plate.canvas.width;
      known.tex.height = plate.canvas.height;
      gl.bindTexture(gl.TEXTURE_2D, known.tex.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, plate.canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      sharp = 0;
    }
    return known.tex;
  };

  /* ---- multisampled stage for clean edges ---- */
  const stage = gl.createFramebuffer()!, stageColor = gl.createRenderbuffer()!, stageDepth = gl.createRenderbuffer()!;
  const format = g.half ? gl.RGBA16F : gl.RGBA8;
  const offered = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
  const finest = Math.min(4, offered?.[0] ?? 0);
  let stageKey = '';
  const sizeStage = (w: number, h: number, n: number) => {
    const key = `${w} ${h} ${n}`;
    if (key === stageKey) return;
    stageKey = key;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, format, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, stageDepth);
  };

  let world: YankWorld | null = null;
  let sim: Sim<YankState> | null = null;
  let simKey = '';
  let meshes: Mesh[] = [];
  let wide = 1, tall = 1;
  let shown: YankState | null = null;
  let leaving = true;                   // the way back is being played, not a visitor's take
  const nodes: Tex = { tex: gl.createTexture()!, width: 1, height: 1 };
  let data = new Float32Array(0);

  function wake() {
    const o = host.opts, s = host.score;
    const short = Math.min(host.width, host.height);
    wide = host.width / short;
    tall = host.height / short;
    const key = JSON.stringify([wide, tall, o.angle, o.pinch, o.offset, o.weight, o.stiff, o.seed, s.hold, s.end, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    const turn = (o.angle * Math.PI) / 180, dx = Math.cos(turn), dy = Math.sin(turn);
    /* The pinch lies on a line across the table, along the pull; its ends are the edges. */
    const inset = 0.02, hw = wide / 2 - inset, hh = tall / 2 - inset;
    const sx = -dy * o.offset * Math.min(hw, hh), sy = dx * o.offset * Math.min(hw, hh);
    const away = (x: number, y: number, sign: number) => Math.min(
      Math.abs(dx) < 1e-6 ? 1e9 : ((dx * sign > 0 ? hw : -hw) - x) / (dx * sign), Math.abs(dy) < 1e-6 ? 1e9 : ((dy * sign > 0 ? hh : -hh) - y) / (dy * sign));
    const ahead = away(sx, sy, 1), behind = away(sx, sy, -1);
    const along = (o.pinch + 1) / 2 * (ahead + behind) - behind;
    const px = sx + dx * along, py = sy + dy * along;
    // Off the stage with everything that trails behind the hand.
    const longest = Math.max(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => Math.hypot(a * wide / 2 - px, b * tall / 2 - py)));
    const travel = ahead - along + longest + 0.55;
    world = yankWorld({
      wide, tall, dx, dy, px, py, travel, weight: o.weight, stiff: o.stiff, seed: o.seed,
      start: s.tracks.grip.keys[0].t, hold: s.hold, end: s.end,
      cue: (t) => ({ grip: at(s, 'grip', t), pull: at(s, 'pull', t), lift: at(s, 'lift', t), fly: at(s, 'fly', t), high: at(s, 'high', t), calm: at(s, 'calm', t) }),
    });
    sim = new Sim<YankState>({ dt: YANK_DT, every: 16, init: world.init, clone: world.clone, advance: world.advance }, host.input);
    shown = null;
    /* one square of the mesh to a square of the simulation while playing, four of them for a still */
    meshes.forEach((m) => m.dispose());
    meshes = [1, 2].map((fine) => {
      const w = (world!.nx - 1) * fine + 1, h = (world!.ny - 1) * fine + 1;
      const spots = new Float32Array(w * h * 2), index = new Uint32Array((w - 1) * (h - 1) * 6);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { spots[(j * w + i) * 2] = i / fine; spots[(j * w + i) * 2 + 1] = j / fine; }
      let n = 0;
      for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
        const a = j * w + i;
        index.set([a, a + 1, a + w, a + 1, a + w + 1, a + w], n);
        n += 6;
      }
      return g.mesh({ at: { size: 2, data: spots } }, ['at'], index);
    });
    nodes.width = world.nx + 2;
    nodes.height = (world.ny + 2) * 2;
    data = new Float32Array(nodes.width * nodes.height * 4);
    gl.bindTexture(gl.TEXTURE_2D, nodes.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, nodes.width, nodes.height, 0, gl.RGBA, gl.FLOAT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  }

  /** A little of the unevenness that comes from the squares of the simulation is ironed out before anyone sees it. */
  let even = new Float32Array(0), other = new Float32Array(0);
  function iron(src: Float32Array, W: YankWorld): Float32Array {
    const { nx, ny } = W;
    if (even.length !== src.length) { even = new Float32Array(src.length); other = new Float32Array(src.length); }
    even.set(src);
    for (let pass = 0; pass < 1; pass++) {
      other.set(even);
      for (let j = 0; j < ny; j++) for (let i = 1; i < nx - 1; i++) for (let e = 0, o = (j * nx + i) * 3; e < 3; e++, o++) other[o] = (even[o - 3] + even[o + 3]) * 0.25 + even[o] * 0.5;
      even.set(other);
      for (let j = 1; j < ny - 1; j++) for (let i = 0, o = j * nx * 3; i < nx * 3; i++, o++) even[o] = (other[o - nx * 3] + other[o + nx * 3]) * 0.25 + other[o] * 0.5;
    }
    // An edge has cloth on one side only and flutters more: it gets the iron three times again.
    const line = (first: number, step: number, count: number) => {
      for (let pass = 0; pass < 3; pass++) for (let e = 0; e < 3; e++) {
        let before = even[first * 3 + e];
        for (let c = 1; c < count - 1; c++) { const o = (first + c * step) * 3 + e, now = even[o]; even[o] = now * 0.5 + (before + even[o + step * 3]) * 0.25; before = now; }
      }
    };
    line(0, 1, nx); line((ny - 1) * nx, 1, nx); line(0, nx, ny); line(nx - 1, nx, ny);
    return even;
  }

  /** Points and speeds for the shaders, with a margin that carries on straight. Returns the top speed. */
  function pose(s: YankState, W: YankWorld): number {
    const { nx, ny } = W, w = nx + 2;
    let fast = 0;
    for (const [src, base] of [[iron(s.p, W), 0], [s.v, w * (ny + 2)]] as const) {
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const a = (j * nx + i) * 3, b = (base + (j + 1) * w + i + 1) * 4;
          data[b] = src[a]; data[b + 1] = src[a + 1]; data[b + 2] = src[a + 2];
          if (base) fast = Math.max(fast, src[a] * src[a] + src[a + 1] * src[a + 1] + src[a + 2] * src[a + 2]);
        }
        const l = (base + (j + 1) * w) * 4, r = l + (w - 1) * 4;
        for (let e = 0; e < 3; e++) { data[l + e] = 2 * data[l + 4 + e] - data[l + 8 + e]; data[r + e] = 2 * data[r - 4 + e] - data[r - 8 + e]; }
      }
      const low = base * 4, high = (base + (ny + 1) * w) * 4, row = w * 4;
      for (let e = 0; e < row; e++) { data[low + e] = 2 * data[low + row + e] - data[low + 2 * row + e]; data[high + e] = 2 * data[high - row + e] - data[high - 2 * row + e]; }
    }
    gl.bindTexture(gl.TEXTURE_2D, nodes.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, nodes.width, nodes.height, gl.RGBA, gl.FLOAT, data);
    return Math.sqrt(fast);
  }

  const sheet = (fine = false) => g.draw(meshes[fine ? 1 : 0]);

  return {
    // Both pictures are asked for at once, so the second one has arrived by the time it is uncovered.
    layout: () => { host.plate('from'); host.plate('to'); wake(); return 1; },
    onInput: (t) => sim?.forget(t),
    grab: (x, y) => !!world && !!shown && !shown.thrown && world.under(shown, x, y) >= 0,
    draw({ t, clock, still, quality }) {
      wake();
      const o = host.opts, s = host.score, W = world!;
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold - YANK_DT); }
      const state = sim!.at(clock);
      shown = state;
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      if (state.mode !== 1) {
        g.begin(null);
        plain.use({ src: picture(state.mode ? 'to' : 'from') });
        g.draw();
        return;
      }
      const print = picture('from'), under = picture('to');
      if (crisp && sharp !== (still ? 4 : 2)) { sharp = still ? 4 : 2; gl.bindTexture(gl.TEXTURE_2D, print.tex); gl.texParameterf(gl.TEXTURE_2D, crisp.TEXTURE_MAX_ANISOTROPY_EXT, sharp); }
      const lead = clock - Math.floor(clock / YANK_DT + 1e-6) * YANK_DT;
      const speed = pose(state, W);
      const w = g.canvas.width, h = g.canvas.height;
      const lens = [wide / 2, tall / 2, YANK_FAR];
      const field = [wide / 2 + YANK_MARGIN, tall / 2 + YANK_MARGIN, 0, 0];
      const grid = [W.nx, W.ny];

      /* the sheet seen from the light, and ever softer copies of that */
      const fine = still && quality > 0.5 ? 220 : 100, dense = still && quality > 0.5, span = dense ? 4 : 3;
      const soft = [1, still ? 1 : 2, still ? 2 : 3, 4];
      near.forEach((m, i) => {
        const k = soft[i], a = Math.max(8, Math.round((field[0] * 2 * fine) / k)), b = Math.max(8, Math.round((field[1] * 2 * fine) / k));
        g.resize(m, a, b);
        if (i) g.resize(spare[i], a, b);
      });
      g.begin(near[0]);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      cast.use({ nodes, grid, span: 3, moment: lead, toLight: YANK_LAMP, field });
      sheet();
      gl.disable(gl.DEPTH_TEST);
      [0.010, 0.035, 0.11].forEach((sigma, i) => {
        const k = sigma / 1.75;
        g.begin(spare[i + 1]); blur.use({ src: near[i], dir: [k / field[0] / 2, 0] }); g.draw();
        g.begin(near[i + 1]); blur.use({ src: spare[i + 1], dir: [0, k / field[1] / 2] }); g.draw();
      });

      /* the cloth, several times while the shutter is open */
      const open = o.shutter / 360 / 24, smear = speed * open * h / tall;
      const n = smear < 1.5 ? 1 : still ? Math.round(clamp(smear / 7, 2, 2 + 10 * quality)) : g.half ? 1 : Math.round(clamp(smear / 14, 2, 2 + 3 * quality));
      g.resize(layer, w, h);
      if (n > 1) { g.resize(sum, w, h); g.begin(sum); }
      sizeStage(w, h, finest);
      for (let i = 0; i < n; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
        gl.viewport(0, 0, w, h);
        gl.clearColor(0, 0, 0, 0);
        gl.depthMask(true);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        cloth.use({
          nodes, grid, span, moment: lead + (n > 1 ? ((i + 0.5) / n - 0.5) * open : 0), lens, print, near1: near[1], near2: near[2], near3: near[3], toLight: YANK_LAMP,
          lining: linear(o.lining).slice(0, 3), field, fingers: [state.gx, state.gy, state.thrown ? 0 : state.grip * (state.back < 0 ? 1 : clamp(1 - state.back * 3))], size: [wide, tall], sheen: o.sheen, shade: o.shadow, threads: 420 * tall,
        });
        sheet(dense);
        gl.disable(gl.DEPTH_TEST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, layer.fbo);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        if (n > 1) { g.begin(sum, null); g.blend('add'); copy.use({ src: layer, weight: 1 / n }); g.draw(); g.blend('off'); }
      }
      /* between two of those moments the picture is drawn out along its own movement */
      const gap = g.half && smear >= 1.5 ? open / n : 0;
      if (gap) {
        const flowing = still ? 90 : 56;
        const a = Math.max(8, Math.round((flowing * wide) / Math.min(wide, tall))), b = Math.max(8, Math.round((flowing * tall) / Math.min(wide, tall)));
        flow.forEach((m) => g.resize(m, a, b));
        g.begin(flow[0]);
        gl.enable(gl.DEPTH_TEST);
        rush.use({ nodes, grid, span: 3, moment: lead, lens });
        sheet();
        gl.disable(gl.DEPTH_TEST);
        const k = 0.03 / 1.75;
        g.begin(flow[1]); blur.use({ src: flow[0], dir: [k / wide, 0] }); g.draw();
        g.begin(flow[2]); blur.use({ src: flow[1], dir: [0, k / tall] }); g.draw();
      }
      g.begin(null);
      scene.use({ gap, taps: still ? 12 : 8, rush: flow[2], under, cloth: (n > 1 ? sum : layer) as Target, near1: near[1], near2: near[2], near3: near[3], toLight: YANK_LAMP, lens, field, shade: o.shadow });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

export const yank = define({
  id: 'yank',
  params: yankParams,
  media: mediaKit,
  score: yankScore,
  mount: yankMount,
  poster: 0.42,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 4,
  say: () => '',
});
