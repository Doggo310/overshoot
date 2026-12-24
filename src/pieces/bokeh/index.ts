import {
  GL, InputTrack, Sim, at, clamp, color, curves, define, font, hash, linear, num, pick, quadVert, smooth, text,
  type CommonOptions, type Host, type Mesh, type Renderer, type Score, type Target, type Values,
} from '../../core';
import { BOKEH_DEEP, buildBokehSign, type BokehSign } from './lamps';
import { bokehDownFrag, bokehLampFrag, bokehLampVert, bokehPoolFrag, bokehPoolVert, bokehPrintFrag, bokehRaiseFrag, bokehSheetFrag, bokehSheetVert, bokehStarFrag, bokehStarVert, bokehTrayFrag } from './shaders';

/**
 * Bokeh: one focus pull between two signs, hung in the dark at two distances.
 *
 * Nothing in the scene moves or changes. The lens does everything: the focus travels from the near word
 * to the far one along a row of street lamps, passes the one red lamp exactly halfway, and the way back
 * is the iris, stopped down until everything is sharp and opened again. Every bulb is drawn at every
 * moment with all of its light, so a word never fades: it spreads.
 */
const params = {
  near: text('NEAR', '前面的字', { max: 30, multiline: true }),
  far: text('FAR', '後面的字', { max: 30, multiline: true }),
  font: font('800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  bulb: color('#ffeeda', '燈光顏色'),
  mark: color('#f0240a', '中間那盞燈', { clear: true, hint: '在兩個字的正中間，焦點走到一半時最清楚' }),
  ground: color('#050505', '暗處'),
  pitch: num(2.7, '燈距', { min: 1.6, max: 5, step: 0.1, unit: '%', hint: '燈泡與燈泡的間隔，相對於畫面' }),
  wear: num(0.5, '老舊', { min: 0, max: 1, hint: '不亮和偏暗的燈泡有多少' }),
  air: num(5, '路燈', { min: 0, max: 12, step: 1, hint: '從鏡頭前一路排到遠處的那一列燈' }),
  floor: num(0.5, '地面反光', { min: 0, max: 1 }),
  aperture: num(2.2, '光圈', { min: 1.2, max: 8, step: 0.1, unit: 'f/', hint: '越小，光斑越大' }),
  gap: num(1.6, '前後距離', { min: 0.3, max: 6, step: 0.1, unit: 'm', hint: '後面的字離前面的字多遠' }),
  blades: pick('0', '光圈形狀', { '0': '圓形', '7': '七片葉片', '9': '九片葉片' }),
  drift: num(0.5, '機位移動', { min: 0, max: 1, hint: '兩個字因為距離不同而錯開' }),
};
type Options = Values<typeof params> & CommonOptions;

const BRIGHT = 2.2; // a bulb in focus, in units of what the film takes for white
const NEAR = 0.9; // metres from the lens to the near word
const SMALLEST = 90; // f-number the iris closes to on the way back

function score(_: Options): Score {
  const go = 2;
  const land = go + 2.15;
  const rest = 6;
  const shut = rest + 1.1;
  return {
    tracks: {
      focus: { label: '對焦環', keys: [
        { t: 1.2, v: 0, e: [0.4, 0, 0.5, 1] }, { t: 1.42, v: -0.08, e: [0.4, 0, 0.4, 1] }, { t: 1.7, v: 0.06, e: [0.4, 0, 0.3, 1] }, { t: go, v: 0.02, e: [0.45, 0, 0.6, 0.72] },
        { t: go + 0.9, v: 0.42, e: 'linear' }, { t: go + 1.35, v: 0.58, e: [0.4, 0.2, 0.35, 1] }, { t: land, v: 1.04, e: [0.45, 0, 0.35, 1] }, { t: land + 0.35, v: 1, e: 'linear' },
        { t: rest + 0.2, v: 1, e: curves.swing }, { t: shut, v: 0.5, e: 'linear' }, { t: shut + 0.5, v: 0.5, e: [0.4, 0, 0.2, 1] }, { t: shut + 1.1, v: 0 },
      ] },
      iris: { label: '光圈葉片', keys: [{ t: rest, v: 0, e: [0.5, 0, 0.2, 1] }, { t: shut, v: 1, e: 'linear' }, { t: shut + 0.75, v: 1, e: [0.6, 0, 0.3, 1] }, { t: shut + 2, v: 0 }] },
      camera: { label: '機位', keys: [{ t: 0, v: -1, e: [0.3, 0.2, 0.7, 0.85] }, { t: rest, v: 1, e: [0.45, 0, 0.45, 1] }, { t: shut + 2.05, v: -1 }] },
      breath: { label: '曝光', unit: '×', keys: [{ t: go, v: 1, e: curves.swing }, { t: go + 1.1, v: 1.12, e: curves.swing }, { t: land + 0.3, v: 1 }, { t: rest, v: 1, e: curves.settle }, { t: rest + 0.45, v: 0.8, e: curves.swing }, { t: shut + 0.2, v: 1.2, e: 'linear' }, { t: shut + 0.75, v: 1.2, e: curves.swing }, { t: shut + 1.6, v: 1 }] },
    },
    marks: [{ t: 1.42, label: '找焦點' }, { t: go + 1.12, label: '正中間' }, { t: land + 0.35, label: '合焦' }, { t: shut + 0.35, label: '全部清楚' }],
    hold: rest,
    end: shut + 2.05,
  };
}

interface Ring { mine: boolean; v: number; w: number }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const lamp = g.program(bokehLampVert, bokehLampFrag);
  const star = g.program(bokehStarVert, bokehStarFrag);
  const raise = g.program(quadVert, bokehRaiseFrag);
  const down = g.program(quadVert, bokehDownFrag);
  const print = g.program(quadVert, bokehPrintFrag);

  const hdr = () => g.target(4, 4, { float: true });
  const scene = hdr();
  // Large discs are soft by nature: they are drawn at half, quarter or eighth size.
  const sizes = [scene, hdr(), hdr(), hdr()];
  const small = hdr();
  const glow = [hdr(), hdr(), hdr()];
  const pool = hdr();
  const edge = g.texture({ data: new Float32Array(1), width: 1, height: 1, channels: 1 }); // the letters' field, while a tray is baked
  const pools = g.program(bokehPoolVert, bokehPoolFrag);
  const press = g.program(quadVert, bokehTrayFrag);
  const sheet = g.program(bokehSheetVert, bokehSheetFrag);

  const corner = { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) };
  const lampMesh = (lamps: Float32Array, kind: Float32Array) => g.mesh({ corner, lamp: { size: 4, data: lamps, instanced: true }, kind: { size: 2, data: kind, instanced: true } }, ['corner', 'lamp', 'kind']);
  const card = g.mesh({ corner }, ['corner']);
  interface Word { sign: BokehSign; strong: Mesh; weak: Mesh; all: Mesh }
  const words: (Word | null)[] = [null, null];
  const trays = [hdr(), hdr()];
  // The street lamps, each at its own distance: x, y, distance (0 near word, 1 far word), brightness.
  const ROW = 13;
  const row = new Float32Array(ROW * 4);
  const some = new Float32Array(ROW * 4);
  const rowKind = new Float32Array(ROW * 2);
  const someKind = new Float32Array(ROW * 2);
  const rowMesh = lampMesh(some, someKind);
  let red = -1; // which of them is the red one
  const one = new Float32Array(4);
  const oneKind = new Float32Array(2);
  const mark = lampMesh(one, oneKind);
  let W = 0;
  let H = 0;

  /** Where the focus ring is without a hand on it: 0 on the near word, 1 on the far one. */
  const written = (t: number) => at(host.score, 'focus', Math.min(t, host.opts.exit ? t : host.score.hold));
  // The ring has weight and grease: it follows a finger late, and overshoots a little when it stops.
  const ring = new Sim<Ring>({
    dt: 1 / 240,
    init: () => ({ mine: false, v: 0, w: 0 }),
    clone: (s) => ({ ...s }),
    advance(s, t, input: InputTrack) {
      const q = input.at(t);
      if (q.down && !s.mine) { s.mine = true; s.v = written(t); s.w = 0; }
      if (!s.mine) return;
      const want = q.down ? clamp(q.x) * 1.4 - 0.2 : written(t);
      s.w += ((q.down ? 95 : 42) * (want - s.v) - (q.down ? 13 : 7) * s.w) / 240;
      s.v += s.w / 240;
    },
  }, host.input);

  const size = () => {
    // Laid out in device pixels; every shader works in these units, whatever its target's resolution.
    W = Math.max(2, Math.round(host.width * host.dpr));
    H = Math.max(2, Math.round(host.height * host.dpr));
  };
  const unit = () => Math.sqrt(W * H) * 0.79; // frame height of an equally large 8:5 picture

  const FLOOR = 0.075; // where the floor meets the near word, in heights of the frame from the bottom
  /** The near word stands on the floor, the far one hangs in the opposite corner. They never overlap. */
  const build = (i: 0 | 1) => {
    const o = host.opts;
    const S = unit();
    const x = W / 2;
    const y = H / 2;
    const base = -y * (1 - 2 * FLOOR);
    const tall = H > W;
    const box = i
      ? [tall ? -x * 0.88 : -x * 0.28, y * 0.16, x * 0.9, y * (tall ? 0.88 : 0.86)]
      : [-x * 0.9, base, x * 0.9, -y * 0.1];
    const sign = buildBokehSign(i ? o.far : o.near, o.font, box, i ? 1 : -1, i ? 1 : -1, (o.pitch / 100) * S, S * 0.011, o.wear, S * 0.14, o.seed + i * 50);
    const old = words[i];
    if (old) for (const m of [old.strong, old.weak, old.all]) m.dispose();
    const { lamps, kind, strong: n, rect, across, down: rows } = sign;
    words[i] = { sign, strong: lampMesh(lamps.subarray(0, n * 4), kind.subarray(0, n * 2)), weak: lampMesh(lamps.subarray(n * 4), kind.subarray(n * 2)), all: lampMesh(lamps, kind) };
    /* Bake the tray: the light of the bulbs on it does not change, only the lens does. */
    const fine = Math.min(1, 2048 / (rect[2] - rect[0]), 2048 / (rect[3] - rect[1]));
    const w = Math.max(2, Math.round((rect[2] - rect[0]) * fine));
    const h = Math.max(2, Math.round((rect[3] - rect[1]) * fine));
    g.resize(pool, Math.ceil(w / 4), Math.ceil(h / 4));
    g.begin(pool);
    g.blend('add');
    pools.use({ rect, pitch: sign.pitch });
    if (sign.count) g.draw(words[i]!.all, gl.TRIANGLE_STRIP, sign.count);
    g.blend('off');
    gl.bindTexture(gl.TEXTURE_2D, edge.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, across, rows, 0, gl.RED, gl.FLOAT, sign.field);
    g.resize(trays[i], w, h);
    g.begin(trays[i]);
    press.use({ edge, pool, rect, deep: BOKEH_DEEP, line: Math.max(0.8, S * 0.0022) });
    g.draw();
    gl.bindTexture(gl.TEXTURE_2D, trays[i].tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  };
  /**
   * A straight street of lamps at equal steps, from in front of the near word to beyond the far one.
   * On screen it runs through the space the words leave open. A straight line in depth is also straight
   * in 1 / distance, the unit a focus ring turns in, so the lamp halfway is sharp when the pull is halfway.
   */
  const street = () => {
    const o = host.opts;
    const S = unit();
    const [near, far] = words.map((w) => w!.sign.ink);
    const x = W / 2;
    const y = H / 2;
    const low = words[0]!.sign.count ? near[3] : -y * 0.4;
    const high = words[1]!.sign.count ? far[1] : y * 0.4;
    const wall = words[1]!.sign.count ? far[0] : x * 0.2;
    const from = H > W ? [x * 0.72, low + (high - low) * 0.2] : [-x * 0.91, y * 0.82];
    const to = H > W ? [-x * 0.5, low + (high - low) * 0.74] : [wall - (wall + x) * 0.2, Math.max(low + S * 0.17, y * 0.12)];
    const span = 1 / NEAR - 1 / (NEAR + o.gap);
    const middle = 1 / (1 / NEAR - span * 0.5);
    const first = 1 / (1 / NEAR + span * 0.4);
    const last = 1 / (1 / NEAR - span * 1.08);
    const n = Math.round(o.air);
    const step = (last - first) / Math.max(1, n);
    red = Math.min(ROW - 1, Math.floor((middle - first) / step));
    for (let i = 0; i < ROW; i++) {
      const z = middle + (i - red) * step;
      const u = (1 / NEAR - 1 / z) / span;
      row.set([from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u, u, 18], i * 4);
      rowKind.set([hash(i, 23, o.seed), middle / z], i * 2);
    }
  };

  return {
    layout(changed) {
      size();
      const o = host.opts;
      host.needFont(o.font, o.near);
      host.needFont(o.font, o.far);
      const has = (...k: string[]) => k.some((n) => changed.has(n));
      const both = has('*', 'size', 'font', 'pitch', 'wear', 'seed');
      if (both || has('near')) build(0);
      if (both || has('far')) build(1);
      if (both || has('near', 'far', 'air', 'gap')) street();
      return 1;
    },
    onInput: (t) => ring.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      // The canvas may be coarser than the layout when the device cannot keep up. Only the targets shrink.
      const cw = g.canvas.width;
      const ch = g.canvas.height;
      const grain = W / cw;
      const S = unit();

      /* ---- the lens ---- */
      const hands = ring.at(Math.max(0, clock));
      const focus = hands.mine ? hands.v : at(s, 'focus', t);
      const iris = at(s, 'iris', t);
      const stop = o.aperture * (SMALLEST / o.aperture) ** iris;
      // A 135 mm lens on a 24 mm high frame. In dioptres (1 / metres) a focus ring turns evenly.
      const span = 1 / NEAR - 1 / (NEAR + o.gap);
      const reach = ((((0.135 / stop) * 0.135) / (1 - 0.135 / NEAR)) * span * (S / 0.024)) / 2;

      /* ---- the camera ---- */
      const turn = (Math.PI * 2 * clock) / s.end;
      const sway = (k: number) => Math.sin(turn + hash(k, 1, o.seed) * 6.28) + 0.4 * Math.sin(turn * 2 + hash(k, 2, o.seed) * 6.28);
      const travel = at(s, 'camera', t);
      const mx = (travel * 0.03 + sway(1) * 0.002) * o.drift * S;
      const my = (sway(2) * 0.003 + travel * 0.004) * o.drift * S;
      const dolly = travel * 0.02 * o.drift;
      // Focusing closer moves the glass outwards: the picture grows a little.
      const breathe = 1 + (0.5 - focus) * 0.022;

      /* ---- draw ---- */
      const view = [W / 2, H / 2];
      // A deep red or blue lamp is drawn a little brighter, or it would look weaker than a white one.
      const tint = linear(o.bulb).slice(0, 3);
      const lift = clamp(0.7 / (tint[0] * 0.21 + tint[1] * 0.72 + tint[2] * 0.07 + 1e-4), 1, 4) ** 0.12;
      const hue = tint.map((c) => c * lift);
      const most = Math.max(...tint, 1e-4);
      const filament = tint.map((c) => 0.8 + (0.2 * c) / most);
      const globe = S * 0.0068;
      const planes = [0, 1].map((i) => ({
        blur: (i - focus) * reach,
        shift: [mx * (i ? -1 : 1), my * (i ? -1 : 1)],
        zoom: breathe * (1 + dolly * (i ? -0.5 : 1)),
      }));
      const rays = Number(o.blades) * 2 || 8;
      /**
       * How much of a disc is drawn at which size: 0 is full, 3 an eighth. Between two sizes it is drawn at
       * both, one fading into the other, so nothing jumps when the focus moves.
       */
      const limits = { strong: still ? [0.014, 0.05, 9] : [0.012, 0.034 + 0.016 * quality, 9], weak: [0.01, 0.022, 0.05] };
      const share = (blur: number, tier: number, crowd: keyof typeof limits) => {
        const c = Math.abs(blur) / S;
        const past = (n: number) => (n < 0 ? 1 : n > 2 ? 0 : smooth(limits[crowd][n] * 0.85, limits[crowd][n] * 1.15, c));
        return past(tier - 1) - past(tier);
      };
      const ember = linear(o.mark);
      const between = (0.5 - focus) * reach;
      const lit = BRIGHT;
      // By the book the widest discs would be too thin to read as light: the strong ones are lifted a little.
      const open = 6.5 / S;
      const flare = S * (0.04 + 0.03 * iris);
      const burst = { rays, size: flare, thin: Math.max(0.45 * grain, S * 0.0007) / flare };
      const into = (tier: number) => {
        const common = { view, filament, blades: Number(o.blades), res: grain * (1 << tier), depth: 0 };
        for (const i of [1, 0]) {
          const { blur, shift, zoom } = planes[i];
          const { sign, strong, weak } = words[i]!;
          if (!sign.count) continue;
          const lens = [blur, 0, Math.max(sign.globe, 0.8 * grain), zoom];
          const crowd = share(blur, tier, 'weak');
          if (crowd > 0.002) {
            sheet.use({ view, shift, lens, rect: sign.rect, tray: trays[i], hue: hue.map((c) => c * lit * crowd), res: common.res });
            g.draw(card, gl.TRIANGLE_STRIP);
            lamp.use({ ...common, shift, lens, open: 0, hue: hue.map((c) => c * lit * crowd), core: 1 });
            g.draw(weak, gl.TRIANGLE_STRIP, sign.count - sign.strong);
          }
          const few = share(blur, tier, 'strong');
          if (few > 0.002) {
            lamp.use({ ...common, shift, lens, open, hue: hue.map((c) => c * lit * few), core: 1 });
            g.draw(strong, gl.TRIANGLE_STRIP, sign.strong);
          }
          // A star is made by the edges of a closed iris. Wide open there is none.
          if (!tier && iris > 0.02 && Math.abs(blur) < S * 0.02) {
            star.use({ view, shift, lens, hue: hue.map((c) => c * iris), depth: 0, ...burst, size: flare * Math.min(1, (sign.globe / globe) ** 1.4) });
            g.draw(strong, gl.TRIANGLE_STRIP, sign.strong);
          }
        }
        let n = 0;
        for (let i = 0; i < Math.min(ROW, o.air); i++) {
          const part = share((row[i * 4 + 2] - focus) * reach, tier, 'strong');
          if (part <= 0.002 || (i === red && ember[3] > 0)) continue;
          some.set(row.subarray(i * 4, i * 4 + 4), n * 4);
          some[n * 4 + 3] *= part;
          someKind.set(rowKind.subarray(i * 2, i * 2 + 2), n * 2);
          n++;
        }
        const own = { shift: [mx, my], lens: [-focus * reach, reach, globe, breathe], depth: -2 };
        if (n) {
          rowMesh.update('lamp', some);
          rowMesh.update('kind', someKind);
          lamp.use({ ...common, ...own, open, hue: hue.map((c) => c * lit), core: 1 });
          g.draw(rowMesh, gl.TRIANGLE_STRIP, n);
          if (!tier && iris > 0.02) { star.use({ view, ...own, hue: hue.map((c) => c * iris), ...burst }); g.draw(rowMesh, gl.TRIANGLE_STRIP, n); }
        }
        const part = share(between, tier, 'strong');
        if (ember[3] > 0 && red >= 0 && part > 0.002) {
          one.set(row.subarray(red * 4, red * 4 + 4));
          one[3] *= part * 0.55;
          oneKind[1] = 1.35;
          mark.update('lamp', one);
          mark.update('kind', oneKind);
          lamp.use({ ...common, ...own, open, hue: ember.slice(0, 3).map((v) => v * lit), core: 0 });
          g.draw(mark, gl.TRIANGLE_STRIP, 1);
        }
      };
      const up = (src: Target, to: Target) => { g.blend('add'); g.begin(to, null); raise.use({ src, weight: 1 }); g.draw(); };
      const q = [Math.ceil(cw / 4), Math.ceil(ch / 4)];
      const eighth = [Math.ceil(q[0] / 2), Math.ceil(q[1] / 2)];
      const spread = [...planes.map((p) => p.blur), between, ...Array.from({ length: Math.min(ROW, o.air) }, (_, i) => (row[i * 4 + 2] - focus) * reach)];
      const used = [0, 1, 2, 3].map((n) => spread.some((c, i) => share(c, n, 'strong') > 0.002 || (i < 2 && share(c, n, 'weak') > 0.002)));
      let below: Target | null = null;
      for (let n = 3; n >= 0; n--) {
        if (n && !used[n]) continue;
        const to = sizes[n];
        const [w, h] = [[cw, ch], [q[0] * 2, q[1] * 2], q, eighth][n];
        g.resize(to, w, h);
        g.begin(to);
        if (below) up(below, to);
        g.blend('add');
        g.begin(to, null);
        into(n);
        below = to;
      }

      /* ---- print ---- */
      g.blend('off');
      let from: Target = scene;
      [small, ...glow].forEach((to, i) => {
        g.resize(to, Math.max(2, i ? cw >> (i + 2) : q[0]), Math.max(2, i ? ch >> (i + 2) : q[1]));
        g.begin(to);
        const step = i ? 1 : 1.5;
        down.use({ src: from, texel: [step / from.width, step / from.height], cap: i ? 60 : 3 });
        g.draw();
        from = to;
      });
      // Fold the wide halos into the tight one, so the print reads a single small picture.
      for (let i = 1; i >= 0; i--) up(glow[i + 1], glow[i]);
      g.blend('off');
      g.begin(null);
      print.use({ scene, soft: small, glow: glow[0], line: FLOOR, mirror: o.floor, view: [cw / 2, ch / 2], gain: at(s, 'breath', t), haze: 0.045 * (1 - 0.4 * clamp(iris)), iso: 0.03 * (1 + 0.8 * clamp(iris)), unit: S / grain, reel: Math.floor(clock * 24) % 97, ground: linear(o.ground).slice(0, 3), spill: tint.map((c) => (0.72 * c) / most) });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

export const bokeh = define({
  id: 'bokeh',
  params,
  score,
  mount,
  poster: 0.1,
  ratio: 0.625,
  interactive: 'press',
  settle: 3,
  say: (o) => `${o.near}\n${o.far}`,
});
