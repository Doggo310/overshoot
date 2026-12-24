import {
  GL, InputTrack, Sim, at, clamp, color, curves, define, font, hash, linear, num, pick, quadVert, text,
  type CommonOptions, type Host, type Mesh, type Renderer, type Score, type Target, type Values,
} from '../../core';
import { hangBokehWord, type BokehCurtain } from './lamps';
import { bokehDownFrag, bokehLampFrag, bokehLampVert, bokehPrintFrag, bokehRaiseFrag, bokehWireFrag, bokehWireVert } from './shaders';

/**
 * Bokeh: one focus pull between two words made of lamps, hung in the dark at two distances.
 *
 * No lamp ever moves or changes. The lens does everything: the focus travels from the near word to
 * the far one, and the way back is the iris, stopped down until both are sharp and opened again.
 */
const params = {
  near: text('NEAR', '前面的字', { max: 30, multiline: true }),
  far: text('FAR', '後面的字', { max: 30, multiline: true }),
  font: font('800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  bulb: color('#ffd9b4', '燈光顏色'),
  mark: color('#f0240a', '中間那盞燈', { clear: true, hint: '掛在兩個字的正中間，焦點經過時才清楚' }),
  ground: color('#050505', '暗處'),
  pitch: num(1.9, '燈距', { min: 1.3, max: 4, step: 0.1, unit: '%', hint: '兩條燈串的間隔，相對於畫面' }),
  loose: num(0.16, '錯落', { min: 0, max: 1, hint: '0 是整齊的格子' }),
  aperture: num(1.8, '光圈', { min: 1.2, max: 8, step: 0.1, unit: 'f/', hint: '越小，光斑越大' }),
  gap: num(1.6, '前後距離', { min: 0.3, max: 6, step: 0.1, unit: 'm', hint: '後面的字離前面的字多遠' }),
  blades: pick('0', '光圈形狀', { '0': '圓形', '7': '七片葉片', '9': '九片葉片' }),
  drift: num(0.5, '機位移動', { min: 0, max: 1, hint: '兩個字因為距離不同而錯開' }),
};
type Options = Values<typeof params> & CommonOptions;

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
      breath: { label: '曝光', unit: '×', keys: [{ t: go, v: 1, e: curves.swing }, { t: go + 1.1, v: 1.12, e: curves.swing }, { t: land + 0.3, v: 1 }, { t: rest, v: 1, e: curves.settle }, { t: rest + 0.45, v: 0.8, e: curves.swing }, { t: shut + 0.2, v: 1.5, e: 'linear' }, { t: shut + 0.75, v: 1.5, e: curves.swing }, { t: shut + 1.6, v: 1 }] },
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
  const wire = g.program(bokehWireVert, bokehWireFrag);
  const raise = g.program(quadVert, bokehRaiseFrag);
  const down = g.program(quadVert, bokehDownFrag);
  const print = g.program(quadVert, bokehPrintFrag);

  const hdr = () => g.target(4, 4, { float: true });
  const scene = hdr();
  // Large discs are soft by nature, and a crowd of them softer still: they are drawn at half, quarter or eighth size.
  const sizes = [scene, hdr(), hdr(), hdr()];
  const small = hdr();
  const glow = [hdr(), hdr(), hdr()];

  const corner = { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) };
  const lampMesh = (lamps: Float32Array, warm: Float32Array) => g.mesh({ corner, lamp: { size: 4, data: lamps, instanced: true }, warm: { size: 1, data: warm, instanced: true } }, ['corner', 'lamp', 'warm']);
  interface Word { hung: BokehCurtain; bright: Mesh; dim: Mesh; wires: Mesh }
  const words: (Word | null)[] = [null, null];
  const one = new Float32Array(4);
  const mark = lampMesh(one, new Float32Array(1));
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

  const hang = (i: 0 | 1) => {
    const o = host.opts;
    const S = unit();
    const upright = H > W;
    const x = W / 2;
    const y = H / 2;
    const box = upright
      ? [[-x * 0.93, -y * 0.9, x * 0.93, -y * 0.2], [-x * 0.93, -y * 0.66, x * 0.93, y * 0.9]][i]
      : [[-x * 0.95, -y * 0.92, x * 0.95, y * 0.35], [-x * 0.95, -y * 0.5, x * 0.95, y * 0.92]][i];
    const hung = hangBokehWord(i ? o.far : o.near, o.font, box, i ? 1 : -1, i && !upright ? 1 : -1, (o.pitch / 100) * S, S * 0.011, o.loose, o.seed + i * 50);
    const old = words[i];
    if (old) for (const m of [old.bright, old.dim, old.wires]) m.dispose();
    const n = hung.bright;
    words[i] = { hung, bright: lampMesh(hung.lamps.subarray(0, n * 4), hung.warm.subarray(0, n)), dim: lampMesh(hung.lamps.subarray(n * 4), hung.warm.subarray(n)), wires: g.mesh({ corner, wire: { size: 4, data: hung.wires, instanced: true } }, ['corner', 'wire']) };
  };

  return {
    layout(changed) {
      size();
      const o = host.opts;
      host.needFont(o.font, o.near);
      host.needFont(o.font, o.far);
      const has = (...k: string[]) => k.some((n) => changed.has(n));
      const both = has('*', 'size', 'font', 'pitch', 'loose', 'seed');
      if (both || has('near')) hang(0);
      if (both || has('far')) hang(1);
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
      const upright = H > W;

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
      // A deep red or blue lamp burns as bright to the eye as a white one would.
      const tint = linear(o.bulb).slice(0, 3);
      const lift = Math.cbrt(clamp(0.7 / (tint[0] * 0.21 + tint[1] * 0.72 + tint[2] * 0.07 + 1e-4), 1, 4));
      const hue = tint.map((c) => c * lift);
      const radius = Math.max(S * 0.0027, 0.8 * grain);
      const power = 1.5 * (S * 0.0027) ** 2;
      const planes = [0, 1].map((i) => ({
        blur: (i - focus) * reach,
        shift: [mx * (i ? -1 : 1), my * (i ? -1 : 1)],
        zoom: breathe * (1 + dolly * (i ? -0.5 : 1)),
      }));
      /** Which size a disc of this blur is drawn at: 0 is full. */
      const tierOf = (blur: number, crowd: boolean) => {
        const c = Math.abs(blur) / S;
        if (c < 0.014) return 0;
        if (crowd) return c < 0.028 ? 1 : c < 0.06 ? 2 : 3;
        return still || c < 0.035 + 0.02 * quality ? 1 : 2;
      };
      const red = linear(o.mark);
      const between = (0.5 - focus) * reach;
      const sheer = 0.012 * reach;
      const into = (tier: number) => {
        const common = { view, blades: Number(o.blades), res: grain * (1 << tier) };
        for (const i of [1, 0]) {
          const { blur, shift, zoom } = planes[i];
          const { hung, bright, dim, wires } = words[i]!;
          const lens = [blur, sheer, radius, zoom];
          lamp.use({ ...common, shift, lens, hue: hue.map((c) => c * power), depth: 0.04, core: 1 });
          if (hung.bright && tierOf(blur, false) === tier) g.draw(bright, gl.TRIANGLE_STRIP, hung.bright);
          if (hung.count > hung.bright && tierOf(blur, true) === tier) g.draw(dim, gl.TRIANGLE_STRIP, hung.count - hung.bright);
          if (hung.strands && !tier && tierOf(blur, true) === 0) {
            wire.use({ ...common, shift, lens, hue: hue.map((c) => c * 0.05), thick: Math.max(0.35 * grain, S * 0.0006) });
            g.draw(wires, gl.TRIANGLE_STRIP, hung.strands);
          }
        }
        if (red[3] > 0 && tierOf(between, false) === tier) {
          one.set([upright ? W * 0.22 : -W * 0.285, upright ? H * 0.2 : H * 0.252, 0, 56]);
          mark.update('lamp', one);
          lamp.use({ ...common, shift: [0, 0], lens: [between, 0, radius * 3, breathe], hue: red.slice(0, 3).map((v) => v * power), depth: 0, core: 0 });
          g.draw(mark, gl.TRIANGLE_STRIP, 1);
        }
      };
      const up = (src: Target, to: Target) => { g.blend('add'); g.begin(to, null); raise.use({ src, weight: 1 }); g.draw(); };
      const q = [Math.ceil(cw / 4), Math.ceil(ch / 4)];
      const eighth = [Math.ceil(q[0] / 2), Math.ceil(q[1] / 2)];
      const used = [0, 1, 2, 3].map((n) => [...planes.flatMap((p) => [tierOf(p.blur, false), tierOf(p.blur, true)]), tierOf(between, false)].includes(n));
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
        down.use({ src: from, texel: [step / from.width, step / from.height], cap: i ? 60 : 5 });
        g.draw();
        from = to;
      });
      // Fold the wide halos into the tight one, so the print reads a single small picture.
      for (let i = 1; i >= 0; i--) up(glow[i + 1], glow[i]);
      g.blend('off');
      g.begin(null);
      print.use({ scene, glow: glow[0], view: [cw / 2, ch / 2], gain: at(s, 'breath', t), haze: 0.045 * (1 - 0.4 * clamp(iris)), iso: 0.03 * (1 + 0.8 * clamp(iris)), unit: S / grain, reel: Math.floor(clock * 24) % 97, ground: linear(o.ground).slice(0, 3) });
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
