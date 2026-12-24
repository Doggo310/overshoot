import {
  GL, InputTrack, Sim, at, clamp, color, curves, define, font, fontAt, hash, linear, mix, num, pick, quadVert, stream, text,
  type CommonOptions, type Host, type Mesh, type Renderer, type Score, type Target, type Tex, type Values,
} from '../../core';
import { BOKEH_WORDS, BokehBatch, buildBokehCity, emitBokehCity, emitBokehMasses, hushBokehCity, type BokehCity, type BokehView } from './city';
import { BOKEH_MARGIN, buildBokehSign, type BokehSign } from './sign';
import {
  bokehDownFrag, bokehDropFrag, bokehDropVert, bokehGatherFrag, bokehGroundFrag, bokehLightFrag, bokehLightVert,
  bokehPoolFrag, bokehPoolVert, bokehPrintFrag, bokehRaiseFrag, bokehTinFrag,
} from './shaders';

/**
 * Bokeh: a city at night through a long lens, and one rooftop sign standing in it.
 *
 * Nothing flies into place. Every lamp has a distance, the lens has a focal length and an aperture,
 * and the only thing that moves is the focus: from the rain on the window, past the sign to the far
 * end of the avenue, and back to the sign.
 */
const params = {
  text: text('深夜', '招牌文字', { max: 30, multiline: true }),
  font: font('700 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  lay: pick('spine', '燈泡排法', { spine: '沿筆畫', edge: '沿輪廓', fill: '鋪滿' }),
  pitch: num(0.05, '燈泡間距', { min: 0.03, max: 0.1, step: 0.002, unit: '字', hint: '相對於字的大小' }),
  bulb: color('#ffb45e', '燈泡顏色'),
  tin: color('#6e2415', '鐵皮顏色', { hint: '字身的烤漆，由燈泡照亮' }),
  street: color('#ff8a2b', '街燈顏色', { hint: '路燈、霧氣與路面的反光' }),
  night: color('#1b100a', '夜色'),
  aperture: num(1.8, '光圈', { min: 1.2, max: 8, step: 0.1, unit: 'f/', hint: '越小，光斑越大、景深越淺' }),
  focal: num(135, '焦距', { min: 85, max: 200, step: 5, unit: 'mm', hint: '越長，遠處的城市壓得越近' }),
  blades: pick('0', '光圈形狀', { '0': '圓形', '7': '七片葉片', '9': '九片葉片' }),
  traffic: num(0.8, '車流', { min: 0, max: 1 }),
  rain: num(0.6, '玻璃雨滴', { min: 0, max: 1, hint: '開頭與結尾對焦在窗上的水珠' }),
  hand: num(0.5, '手持晃動', { min: 0, max: 1 }),
};
type Options = Values<typeof params> & CommonOptions;

/* Distances in dioptres (1 / metres): on this scale a focus ring turns evenly. */
const SIGN = 0.1;
const GLASS = 0.5;
const PASSING = 0.75;

function score(_: Options, n: number): Score {
  const each = Math.min(0.16, 0.6 / n);
  const land = 3.7;
  const rest = 6.2;
  return {
    tracks: {
      focus: { label: '對焦環', keys: [
        { t: 0, v: 0.95, e: [0.35, 0.3, 0.5, 1] }, { t: 0.32, v: 1.01, e: [0.6, 0, 0.7, 0.45] }, { t: 1, v: 0.66, e: [0.32, 0.42, 0.24, 1] },
        { t: 1.9, v: -0.9, e: 'linear' }, { t: 2.2, v: -0.95, e: [0.62, 0, 0.22, 1] }, { t: 2.95, v: 0.2, e: [0.4, 0, 0.3, 1] },
        { t: 3.35, v: -0.09, e: [0.4, 0, 0.3, 1] }, { t: land, v: 0, e: 'linear' },
        { t: rest, v: 0, e: [0.5, 0, 0.5, 1] }, { t: rest + 0.3, v: -0.08, e: [0.62, 0, 0.16, 1] }, { t: rest + 1.7, v: 1.01, e: [0.4, 0, 0.6, 0.8] }, { t: rest + 2.1, v: 0.95 },
      ] },
      light: { label: '點燈', unit: '字', each, keys: [{ t: 2.45, v: 0, e: [0.3, 0.1, 0.6, 1] }, { t: 3.15, v: 1, e: 'hold' }, { t: rest + 0.22, v: 1, e: [0.2, 0.3, 0.6, 0.9] }, { t: rest + 0.95, v: 0 }] },
      surge: { label: '電壓', unit: '×', keys: [{ t: 3, v: 1, e: curves.settle }, { t: 3.4, v: 1.4, e: [0.4, 0, 0.3, 1] }, { t: 4.4, v: 1.1 }] },
      chase: { label: '跑馬燈', keys: [{ t: 3.7, v: -1, e: 'linear' }, { t: 4.45, v: 0, e: [0.3, 0.2, 0.6, 0.85] }, { t: rest - 0.1, v: 1 }] },
      push: { label: '推近', unit: '×', keys: [{ t: 2.2, v: 1, e: curves.swing }, { t: land, v: 1.006, e: [0.3, 0.3, 0.7, 0.8] }, { t: rest, v: 1.03, e: curves.swing }, { t: rest + 1.6, v: 1 }] },
      pass: { label: '前景車燈', keys: [{ t: 1.7, v: 0, e: 'linear' }, { t: 3, v: 1 }] },
      signal: { label: '紅綠燈', keys: [{ t: 0, v: 0, e: 'hold' }, { t: 3.55, v: 1, e: 'hold' }, { t: rest + 0.9, v: 2, e: 'hold' }, { t: rest + 1.6, v: 0 }] },
      grip: { label: '手的力道', keys: [{ t: 0, v: 0.7, e: curves.swing }, { t: 1.4, v: 1.6, e: curves.swing }, { t: 3, v: 1.5, e: curves.settle }, { t: 4.3, v: 0.6, e: curves.swing }, { t: rest + 1.9, v: 0.7 }] },
    },
    marks: [{ t: 1.36, label: '錯過' }, { t: 1.95, label: '遠景' }, { t: land, label: '合焦' }, { t: 4.45, label: '接上' }, { t: rest + 1.75, label: '雨滴' }],
    hold: rest,
    end: rest + 2.1,
  };
}

interface Ring { mine: boolean; v: number; w: number }
/** `fall`: 0 stays, 1 runs all through the film, 2 the one that lets go in the opening, 3 a bead it leaves behind. */
interface Drop { x: number; y: number; r: number; tall: number; wobble: number; fall: number }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const lights = g.program(bokehLightVert, bokehLightFrag);
  const ground = g.program(quadVert, bokehGroundFrag);
  const pool = g.program(bokehPoolVert, bokehPoolFrag);
  const tin = g.program(quadVert, bokehTinFrag);
  const gather = g.program(quadVert, bokehGatherFrag);
  const raise = g.program(quadVert, bokehRaiseFrag);
  const drop = g.program(bokehDropVert, bokehDropFrag);
  const down = g.program(quadVert, bokehDownFrag);
  const print = g.program(quadVert, bokehPrintFrag);

  const hdr = () => g.target(4, 4, { float: true });
  const scene = hdr();
  // Discs are drawn at a resolution that suits their size: full, half, quarter. Two sets: behind the sign, in front of it.
  const base = hdr();
  const mid = hdr();
  const quarter = hdr();
  const batch = [3600, 3600, 3600].map((n) => new BokehBatch(g, n));
  const front = [1400, 1400, 1400].map((n) => new BokehBatch(g, n));
  const masses = new BokehBatch(g, 160);
  const plates = [hdr(), hdr(), hdr()];
  const pools = hdr();
  const veil = hdr();
  const small = hdr();
  const thumb = hdr();
  const glow = [hdr(), hdr(), hdr()];

  const sodium = [1, 1, 1]; // shared with every street lamp, so a new colour rebuilds nothing
  let city: BokehCity | null = null;
  let sign: BokehSign = { bulbs: [], units: 1, radius: 1, pitch: 1, plots: [], stuff: null };
  let poolMesh: Mesh | null = null;
  let poolData = new Float32Array(0);
  let drops: Drop[] = [];
  let dropMesh: Mesh | null = null;
  let dropData = new Float32Array(0);
  let dropLook = new Float32Array(0);
  let words: Tex | null = null;
  let W = 0;
  let H = 0;

  /** Where the focus ring is without a hand on it. */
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
      const x = clamp(q.x) * 2 - 1;
      const want = q.down ? -Math.sign(x) * Math.abs(x) ** 1.5 * 1.05 : at(host.score, 'focus', Math.min(t, host.score.hold));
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

  /** Focal length in px, and blur radius in px per dioptre. */
  const optics = (o: Options, S: number) => {
    const f = o.focal / 1000;
    return { tele: (o.focal / 24) * S, cone: ((((o.focal / o.aperture) * f) / (1 - f * GLASS)) * (S / 24)) / 2 };
  };
  /** Where the avenue vanishes, from the middle of the frame. */
  const stand = (S: number, upright: boolean) => ({ vx: S * (upright ? 0.03 : 0.05), vy: H * (upright ? -0.17 : -0.155) });

  const build = (changed: ReadonlySet<string>) => {
    const { opts: o } = host;
    const has = (...k: string[]) => k.some((n) => changed.has(n));
    const S = unit();
    const upright = H > W;
    if (has('*', 'size', 'font', 'text', 'lay', 'pitch', 'seed')) {
      const box: [number, number] = upright ? [W * 0.8, H * 0.44] : [W * 0.74, H * 0.46];
      sign = buildBokehSign(g, o.text, o.font, o.lay, o.pitch, o.seed, { width: W, height: H, centre: H * (upright ? 0.12 : 0.115), box }, sign.stuff);
      poolMesh?.dispose();
      poolData = new Float32Array(Math.max(1, sign.bulbs.length) * 4);
      poolMesh = g.mesh({ corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) }, bulb: { size: 4, data: poolData, instanced: true } }, ['corner', 'bulb']);
    }
    if (has('*', 'size', 'seed', 'focal')) {
      const tele = (o.focal / 24) * S;
      city = buildBokehCity(o.seed, W / 2 / tele, H / tele, sodium);
    }
    if (has('*', 'size', 'font', 'text', 'lay', 'pitch', 'seed', 'focal', 'aperture')) {
      const lens = optics(o, S);
      hushBokehCity(city!, { tele: lens.tele, cone: lens.cone, ...stand(S, upright) }, sign.plots);
    }
    if (has('*', 'font')) {
      const c = document.createElement('canvas');
      c.width = BOKEH_WORDS.length * 64;
      c.height = 192;
      const ctx = c.getContext('2d')!;
      ctx.font = fontAt(o.font, 54);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      BOKEH_WORDS.forEach((w, i) => [...w].forEach((ch, k, all) => ctx.fillText(ch, i * 64 + 32, 192 * ((k + 0.5) / all.length) + 3)));
      if (words) gl.deleteTexture(words.tex);
      words = g.texture(c, { mipmap: true });
    }
    if (has('*', 'size', 'seed', 'rain')) {
      const next = stream(o.seed + 40);
      const n = Math.round(o.rain * 330 * (W * H) / (S * S * 1.6));
      drops = [];
      for (let i = 0; i < n; i++) {
        const p = next();
        drops.push({ x: (next() - 0.5) * W * 1.06, y: (next() - 0.5) * H * 1.06, r: S * (0.003 + 0.026 * p ** 4 + 0.004 * next()), tall: 1 + 0.35 * p ** 3 * next(), wobble: next() * 6.28, fall: 0 });
      }
      for (let i = 0; i < Math.round(o.rain * 9); i++) drops.push({ x: (next() - 0.5) * W, y: next(), r: S * (0.014 + 0.008 * next()), tall: 1.45, wobble: next() * 6.28, fall: 1 });
      if (o.rain > 0) {
        const x = -W * 0.17;
        const r = S * 0.03;
        // It takes the drops on its way along with it.
        drops = drops.filter((d) => d.fall || Math.abs(d.x - x) > r * 1.3 + d.r || d.y > H * 0.34);
        drops.push({ x, y: H * 0.3, r, tall: 1.5, wobble: 1, fall: 2 });
        for (let y = 0.25; y > -0.5; y -= 0.022 + 0.05 * next()) drops.push({ x: x + (next() - 0.5) * r * 0.9, y: y * H, r: r * (0.1 + 0.22 * next()), tall: 1.15, wobble: next() * 6.28, fall: 3 });
      }
      dropMesh?.dispose();
      dropData = new Float32Array(Math.max(1, drops.length) * 4);
      dropLook = new Float32Array(Math.max(1, drops.length) * 4);
      dropMesh = g.mesh({ corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) }, drop: { size: 4, data: dropData, instanced: true }, look: { size: 4, data: dropLook, instanced: true } }, ['corner', 'drop', 'look']);
    }
  };

  return {
    layout(changed) {
      size();
      host.needFont(host.opts.font, host.opts.text);
      host.needFont(host.opts.font, BOKEH_WORDS.join(''));
      ring.forget(0);
      build(changed);
      return sign.units;
    },
    onInput: (t) => ring.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      // The canvas may be coarser than the layout when the device cannot keep up. Only the targets shrink.
      const cw = g.canvas.width;
      const ch = g.canvas.height;
      const grain = W / cw;
      const S = unit();
      const half = [W / 2, H / 2];
      const upright = H > W;
      const period = s.end;
      const turn = (Math.PI * 2 * clock) / period;

      /* ---- the lens ---- */
      const hands = ring.at(Math.max(0, clock));
      const v = hands.mine ? hands.v : at(s, 'focus', t);
      const focus = Math.max(-0.02, SIGN + (v > 0 ? v * (GLASS - SIGN) : v * SIGN));
      const { tele, cone } = optics(o, S);
      // Breathing: the picture grows a little as the focus comes closer.
      // A dolly moves what is near more than what is far, so the sign comes forward out of its city.
      const push = at(s, 'push', t);
      const zoom = (1 + (focus - SIGN) * 0.11) * (1 + (push - 1) * 0.3);
      const close = (1 + (focus - SIGN) * 0.11) * push;
      const grip = at(s, 'grip', t) * o.hand;
      // Hand-held drift, built from whole turns per loop so the end meets the beginning.
      const sway = (k: number) => {
        let sum = 0;
        for (let i = 1; i <= 7; i++) sum += Math.sin(turn * (i < 5 ? i : i * 3 - 4) + hash(k, i, o.seed) * 6.28) / (i + 0.6) / (i < 5 ? 1 : 3.2);
        return sum;
      };
      const view: BokehView = {
        w: half[0], h: half[1], tele, cone, focus, zoom, ...stand(S, upright),
        sx: sway(1) * S * 0.011 * grip, sy: sway(2) * S * 0.008 * grip,
        mx: sway(3) * 0.05 * o.hand, my: sway(4) * 0.02 * o.hand,
      };
      const far = Math.abs(focus) * cone;
      // Someone rides the exposure: points of light would burn out what discs of light barely show.
      const start = GLASS * cone;
      const gain = 1.25 * ((far * far + 0.018 * start * start) / (1.018 * start * start)) ** 0.36;

      /* ---- the city ---- */
      // Air and asphalt fill the frame at any focus, so the exposure ride must not touch them.
      const air = (gain / 1.25) ** -0.8;
      const nightL = linear(o.night).map((c) => c * air * 1.5);
      const streetL = linear(o.street);
      for (let i = 0; i < 3; i++) sodium[i] = streetL[i];
      const hazeL = streetL.map((c) => c * air);
      const bulbL = linear(o.bulb);
      const limits = still ? [S * 0.05, 1e9] : [S * 0.02, S * (0.045 + 0.03 * quality)];
      const sort = (set: BokehBatch[]) => (x: number, y: number, hx: number, hy: number, ax: number, ay: number, blur: number, round: number, r: number, gr: number, b: number, kind: number) => {
        const c = Math.abs(blur);
        set[c < limits[0] ? 0 : c < limits[1] ? 1 : 2].add(x, y, hx, hy, ax, ay, blur, round, r, gr, b, kind);
      };
      for (const b of batch) b.count = 0;
      for (const b of front) b.count = 0;
      masses.count = 0;
      emitBokehMasses(city!, view, nightL, [hazeL[0] * 0.012 + nightL[0] * 0.3, hazeL[1] * 0.012 + nightL[1] * 0.3, hazeL[2] * 0.012 + nightL[2] * 0.3], masses.add.bind(masses));
      emitBokehCity(city!, view, { clock, period, open: 1 / 48, amount: o.traffic, signal: at(s, 'signal', t), hush: clamp(at(s, 'light', t) * 1.4) }, sort(batch));

      /* ---- the sign ---- */
      const signBlur = (focus - SIGN) * cone;
      const sx = view.sx - view.mx * tele * SIGN * close;
      const sy = view.sy - view.my * tele * SIGN * close;
      const volts = at(s, 'surge', t);
      const emitFront = sort(front);
      // The late lamp buzzes, catches, and that sets the chase off: one bright run down every stroke.
      const chase = at(s, 'chase', t);
      const buzz = Math.floor((chase + 1) * 17);
      const running = chase > 0 ? Math.sin(Math.PI * clamp(chase)) : 0;
      const area = Math.PI * sign.radius * sign.radius;
      sign.bulbs.forEach((b, i) => {
        // The switch reaches this lamp; the filament then takes a moment to heat up.
        // On it sweeps across the character; off, they go one by one, so the word thins out instead of switching.
        const wave = at(s, 'light', t, b.unit) * 1.35 - (t > s.hold ? hash(i, 21, o.seed) : b.order);
        let on = clamp(wave / 0.35);
        on = on * on * (3 - 2 * on);
        on = mix(hash(i, 3, o.seed) < 0.09 ? 0.5 : 0.005, 1, on); // a few were never switched off
        if (b.fault === 1) on = 0.004;
        if (b.fault === 2) on *= chase < 0 ? (hash(buzz, 5, o.seed) < 0.12 + 0.5 * (chase + 1) ? 0.55 : 0.02) : 1 + 1.6 * Math.exp(-chase * 14);
        const heat = clamp(on);
        const lead = chase * 1.35 - b.run;
        on *= 1 + running * (lead > 0 ? 2.2 * Math.exp(-lead * 6) - 0.45 : -0.45);
        const e = on * volts * (0.88 + 0.24 * hash(i, 9)) * 26;
        const x = b.x * close + sx;
        const y = b.y * close + sy;
        const r = sign.radius * close;
        const c = Math.abs(signBlur);
        poolData.set([b.x, b.y, sign.pitch * 2.6, e * 0.021], i * 4);
        if (Math.abs(x) - c - r > half[0] || Math.abs(y) - c - r > half[1]) return;
        // A cool filament is orange, a hot one the colour of its glass.
        emitFront(x, y, r, r, 1, 0, signBlur, 1, e * area * bulbL[0], e * area * bulbL[1] * (0.5 + 0.5 * heat), e * area * bulbL[2] * (0.2 + 0.8 * heat), 3);
      });

      // Something drives past just outside the window, far too close to be anything but light.
      const pass = at(s, 'pass', t);
      if (pass > 0 && pass < 1) {
        const speed = (at(s, 'pass', t + 1 / 96) - at(s, 'pass', t - 1 / 96)) * W * 1.9;
        const blur = (focus - PASSING) * cone;
        const lamps: [number, number, number, readonly number[]][] = [[0, -0.16, 0.009, [1, 0.74, 0.46]], [-0.17, -0.1, 0.007, [1, 0.4, 0.09]], [-0.78, -0.18, 0.008, [1, 0.06, 0.025]]];
        for (const [lag, y, r, tint] of lamps) {
          const reach = S * r + Math.abs(blur);
          const e = Math.PI * reach * reach * 0.46 / gain;
          emitFront((pass * 1.9 - 0.65) * W + lag * S - half[0] * 0.4, y * S + sy, S * r + Math.abs(speed) / 2, S * r, 1, 0, blur, 1, e * tint[0], e * tint[1], e * tint[2], 0);
        }
      }

      /* ---- draw ---- */
      const small4 = [Math.ceil(cw / 4), Math.ceil(ch / 4)];
      const lens = { view: half, fringe: cone * 0.0006, blades: Number(o.blades), horizon: [view.vx * zoom + view.sx, view.vy * zoom + view.sy], ground: 6 * view.tele * zoom, tele: view.tele * zoom, words: words!, solid: 0 };
      /** Add the soft discs of a set to a half-size target, the largest by way of a quarter-size one. */
      const discs = (set: BokehBatch[], target: Target) => {
        g.blend('add');
        if (set[2].count) {
          g.resize(quarter, small4[0], small4[1]);
          g.begin(quarter);
          lights.use({ ...lens, res: 4 * grain });
          set[2].draw();
          g.begin(target, null);
          raise.use({ src: quarter, weight: 1 });
          g.draw();
        }
        g.begin(target, null);
        lights.use({ ...lens, res: 2 * grain });
        set[1].draw();
      };

      const pw = Math.round(W * BOKEH_MARGIN);
      const ph = Math.round(H * BOKEH_MARGIN);
      const tw = Math.round(pw / grain);
      const th = Math.round(ph / grain);
      if (sign.stuff) {
        poolMesh!.update('bulb', poolData);
        g.resize(pools, tw >> 2, th >> 2);
        g.begin(pools);
        g.blend('add');
        pool.use({ view: [pw / 2, ph / 2] });
        g.draw(poolMesh!, gl.TRIANGLE_STRIP, sign.bulbs.length);
      }

      g.resize(base, small4[0] * 2, small4[1] * 2);
      g.blend('off');
      g.begin(base);
      const wet = sign.stuff ? 0.25 : 0;
      ground.use({
        view: half, vanish: lens.horizon, tele: lens.tele, eye: 6, blur: far, unit: S, night: nightL.slice(0, 3), street: hazeL.slice(0, 3),
        pools, sign: [pw / 2, ph / 2, sx, sy], lamp: [bulbL[0] * wet, bulbL[1] * wet * 0.72, bulbL[2] * wet * 0.5],
      });
      g.draw();
      g.blend('over');
      lights.use({ ...lens, blades: 0, res: 2 * grain, solid: 1 });
      masses.draw();
      discs(batch, base);

      // The sign's own plane, at a resolution that matches how sharp it will be.
      const tier = Math.abs(signBlur) < S * 0.012 ? 0 : Math.abs(signBlur) < S * 0.035 ? 1 : 2;
      const plate = plates[tier];
      if (sign.stuff) {
        g.resize(plate, tw >> tier, th >> tier);
        g.blend('off');
        g.begin(plate);
        tin.use({ stuff: sign.stuff, pools, texel: [1 / pw, 1 / ph], reach: S * 0.03, tin: linear(o.tin).slice(0, 3), lamp: [bulbL[0] * 2.5, bulbL[1] * 2.5, bulbL[2] * 2.5], ambient: [streetL[0] * 0.10 + 0.01, streetL[1] * 0.10 + 0.012, streetL[2] * 0.10 + 0.014] });
        g.draw();
      }

      const plane = { src: plate, view: half, plane: [pw / 2, ph / 2], shift: [sx, sy], zoom: close, blur: Math.abs(signBlur), taps: still ? 72 : 20 + 16 * quality };
      const veiled = tier > 0; // blurred enough to be gathered at half size
      if (sign.stuff && veiled) {
        g.resize(veil, base.width, base.height);
        g.blend('off');
        g.begin(veil);
        gather.use(plane);
        g.draw();
      }

      const ahead = front[1].count + front[2].count > 0;
      if (ahead) {
        g.resize(mid, base.width, base.height);
        g.begin(mid);
        discs(front, mid);
      }

      g.resize(scene, cw, ch);
      g.blend('off');
      g.begin(scene);
      raise.use({ src: base, weight: 1 });
      g.draw();
      g.blend('add');
      lights.use({ ...lens, res: grain });
      batch[0].draw();
      if (sign.stuff) {
        g.blend('over');
        veiled ? gather.use({ src: veil, view: half, plane: half, shift: [0, 0], zoom: 1, blur: 0 }) : gather.use(plane);
        g.draw();
      }
      g.blend('add');
      if (ahead) {
        raise.use({ src: mid, weight: 1 });
        g.draw();
      }
      lights.use({ ...lens, res: grain });
      front[0].draw();

      /* ---- rain on the window ---- */
      g.resize(small, small4[0], small4[1]);
      g.blend('off');
      g.begin(small);
      down.use({ src: scene, texel: [1.5 / cw, 1.5 / ch], knee: 0 });
      g.draw();
      const glassBlur = Math.abs(focus - GLASS) * cone;
      if (drops.length && glassBlur < S * 0.045) {
        // A drop shrinks the whole view into a few pixels, so it reads from a small copy.
        g.resize(thumb, Math.ceil(cw / 10), Math.ceil(ch / 10));
        g.begin(thumb);
        down.use({ src: small, texel: [2 / small.width, 2 / small.height], knee: 0 });
        g.draw();
        g.begin(scene, null);
        g.blend('over');
        const age = ((clock % period) + period) % period;
        // One drop has grown too heavy: it slips, catches, then runs, and a string of beads stays behind.
        const slip = clamp((age - 0.04) / 0.22) * 0.05 + Math.max(0, age - 0.42) ** 2 * 1.5;
        const swell = clamp((age - (period - 1.5)) / 1.3);
        drops.forEach((d, i) => {
          let { y, r } = d;
          if (d.fall === 2) {
            if (age > period / 2) r *= 0.35 + 0.65 * swell * swell * (3 - 2 * swell);
            else y -= slip * H;
          } else if (d.fall === 3) {
            if (age > period / 2 || y < H * (0.3 - slip) + S * 0.03) r = 0;
          } else if (d.fall) {
            // Runners cling, let go, cling again.
            const u = (((d.y + clock / period) % 1) + 1) % 1;
            y = (0.62 - 1.24 * (u + (Math.sin(u * Math.PI * 10 + d.wobble) * 0.85) / (Math.PI * 10))) * H;
          }
          dropData.set([r ? d.x * zoom + view.sx * 0.4 : 1e6, y * zoom + view.sy * 0.4, r, d.tall], i * 4);
          dropLook.set([glassBlur, d.wobble, 0, 0.94], i * 4);
        });
        dropMesh!.update('drop', dropData);
        dropMesh!.update('look', dropLook);
        drop.use({ view: half, scene: thumb });
        g.draw(dropMesh!, gl.TRIANGLE_STRIP, drops.length);
      }

      /* ---- print ---- */
      g.blend('off');
      let from = small;
      glow.forEach((q, i) => {
        g.resize(q, Math.max(2, cw >> (i + 3)), Math.max(2, ch >> (i + 3)));
        g.begin(q);
        down.use({ src: from, texel: [1 / from.width, 1 / from.height], knee: i ? 0 : 2.2 / gain });
        g.draw();
        from = q;
      });
      // Fold the wide halos into the tight one, so the print reads a single small picture.
      g.blend('add');
      for (let i = 1; i >= 0; i--) {
        g.begin(glow[i], null);
        raise.use({ src: glow[i + 1], weight: 1 });
        g.draw();
      }
      g.blend('off');
      g.begin(null);
      print.use({ scene, glow: glow[0], view: [cw / 2, ch / 2], gain, bloom: 1 + 0.4 * clamp(at(s, 'light', t) * 1.4), reel: Math.floor(clock * 24) % 97, night: linear(o.night).slice(0, 3) });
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
  poster: 0.8,
  ratio: 0.625,
  interactive: 'press',
  settle: 3,
  say: (o) => o.text,
});
