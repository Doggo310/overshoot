import {
  GL, Sim, at, clamp, color, curves, define, font, hash, linear, media, mediaKit, noise1, num, quadVert, text,
  type CommonOptions, type Host, type Renderer, type Score, type Target, type Tex, type Values,
} from '../../core';
import { burnArrival, burnGrid, burnSpread, type BurnGrid } from './fire';
import { burnCellFrag, burnFillFrag, burnFilmFrag, burnLevelFrag, burnNoiseFrag, burnOutFrag, burnPlainFrag, burnRunFrag, burnSpillFrag } from './paint';
import { BURN_PITCH, burnSheet, burnWord } from './sheet';

/**
 * Burn: the projector jams, the picture stands still in front of the lamp and the lamp burns through it. Then the
 * strip is dragged on and the next picture locks into the gate.
 *
 * fire.ts knows when the front reaches which place, paint.ts what heated film looks like, sheet.ts draws the
 * edges of the strip. A finger is the hot spot: heat stays where it was held.
 */
const params = {
  from: media('', '前'),
  to: media('', '後'),
  wait: num(0.9, '開始前停留', { min: 0, max: 4, unit: '秒' }),
  x: num(0.4, '熱點左右', { min: 0.1, max: 0.9, hint: '燈泡最燙的位置，從這裡燒起' }),
  y: num(0.46, '熱點上下', { min: 0.1, max: 0.9 }),
  heat: num(1, '火勢', { min: 0.5, max: 2, step: 0.05, unit: '×', hint: '燒穿整格的速度' }),
  bubble: num(0.6, '氣泡大小', { min: 0, max: 1, hint: '小 = 細密的泡沫，大 = 少數幾個大水泡' }),
  slip: num(-0.4, '卡片滑動', { min: -1.5, max: 1.5, step: 0.05, unit: '齒孔', hint: '卡住時膠卷滑開多少；正 = 往上，會切到畫面上緣的字' }),
  scratches: num(0.5, '刮痕', { min: 0, max: 1, hint: '只在機器出狀況時看得到' }),
  emulsion: color('#e8861c', '燒焦的顏色', { hint: '乳劑受熱後透出的顏色' }),
  lamp: color('#fff0d8', '燈光顏色'),
  leader: color('#f0240a', '片頭色格', { hint: '兩張圖之間的那一格' }),
  word: text('CUT', '片頭文字', { max: 12, hint: '印在色格上，換回前一張時停在這裡' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
};
type Options = Values<typeof params> & CommonOptions;

/** Frames of leader between the two pictures, and where the second one lies on the strip. */
const NEXT = 7;
const COLD = -0.62;
const GONE = 2.35;

/** The moments everything else hangs on. */
const moments = (o: Options) => {
  const jam = o.wait, open = jam + 0.72, white = open + 1.3 / o.heat, run = white - 0.16, lock = run + 0.62;
  return { jam, open, white, run, lock, hold: lock + 2.05 };
};

function score(o: Options): Score {
  const { jam, open, white, run, lock, hold } = moments(o);
  const slip = o.slip / 4, k = (white - open) / 1.3;
  const pull = hold + 0.34, red = hold + 0.8, home = hold + 1.32, end = hold + 1.74;
  return {
    tracks: {
      strip: { label: '膠卷位置', unit: '格', count: 1, keys: [
        { t: jam, v: 0, e: curves.snap }, { t: jam + 0.07, v: slip * 1.25, e: 'hold' }, { t: jam + 0.12, v: slip * 0.55, e: curves.snap },
        { t: jam + 0.19, v: slip, e: 'linear' }, { t: run, v: slip * 1.1, e: [0.6, 0, 0.55, 1] },
        { t: lock - 0.14, v: NEXT - 0.78, e: 'hold' }, { t: lock - 0.1, v: NEXT - 0.66, e: 'hold' }, { t: lock - 0.055, v: NEXT - 0.28, e: [0.3, 0, 0.3, 1] },
        { t: lock + 0.05, v: NEXT + 0.045, e: [0.4, 0, 0.3, 1] }, { t: lock + 0.2, v: NEXT - 0.008, e: curves.swing }, { t: lock + 0.36, v: NEXT, e: 'linear' },
        { t: hold + 0.22, v: NEXT, e: curves.snap }, { t: hold + 0.27, v: NEXT + slip * 0.5, e: 'linear' }, { t: pull, v: NEXT + slip * 0.6, e: [0.6, 0, 0.3, 1] },
        // Back past the leader, a moment on the coloured frame, then home.
        { t: red, v: 3, e: 'linear' }, { t: red + 0.07, v: 2.96, e: [0.55, 0, 0.35, 1] },
        { t: home, v: -0.05, e: [0.4, 0, 0.3, 1] }, { t: home + 0.12, v: 0.01, e: curves.swing }, { t: home + 0.24, v: 0 },
      ] },
      burn: { label: '燒穿', count: 1, keys: [
        { t: jam, v: COLD, e: [0.2, 0.3, 0.6, 1] }, { t: open - 0.12, v: -0.09, e: 'linear' }, { t: open + 0.06, v: 0.0, e: [0.1, 0.7, 0.5, 1] },
        { t: open + 0.36 * k, v: 0.24, e: [0.5, 0, 0.5, 1] }, { t: open + 0.56 * k, v: 0.72, e: [0.2, 0.5, 0.6, 1] },
        { t: open + 0.8 * k, v: 0.9, e: [0.5, 0, 0.7, 0.8] }, { t: white - 0.1, v: 1.9, e: 'linear' }, { t: white + 0.1, v: GONE, e: 'hold' }, { t: hold, v: COLD },
      ] },
      focus: { label: '失焦', count: 1, keys: [
        { t: jam + 0.2, v: 0, e: curves.swing }, { t: open - 0.05, v: 1, e: 'linear' }, { t: run, v: 1, e: 'linear' }, { t: run + 0.2, v: 0.5, e: 'linear' },
        { t: lock + 0.05, v: 0.5, e: curves.swing }, { t: lock + 0.34, v: 0, e: 'linear' }, { t: home - 0.3, v: 0, e: 'linear' }, { t: home, v: 0.2, e: curves.swing }, { t: home + 0.24, v: 0 },
      ] },
      zoom: { label: '畫面大小', unit: '×', count: 1, keys: [
        { t: jam, v: 1, e: curves.snap }, { t: jam + 0.1, v: 1.012, e: 'linear' }, { t: run - 0.22, v: 1.06, e: [0.5, 0, 0.4, 1] }, { t: run + 0.2, v: 0.77, e: 'linear' },
        { t: lock - 0.04, v: 0.8, e: [0.5, 0, 0.1, 1] }, { t: lock + 0.24, v: 1.008, e: curves.swing }, { t: lock + 0.5, v: 1, e: 'linear' }, { t: hold + 0.24, v: 1, e: [0.5, 0, 0.15, 1] }, { t: red - 0.04, v: 0.44, e: 'linear' },
        { t: red + 0.12, v: 0.45, e: [0.6, 0, 0.2, 1] }, { t: home + 0.12, v: 1.012, e: curves.swing }, { t: end - 0.02, v: 1 },
      ] },
      shake: { label: '機身抖動', count: 1, keys: [
        { t: jam, v: 0, e: 'hold' }, { t: jam + 0.001, v: 1, e: 'linear' }, { t: jam + 0.3, v: 0.25, e: 'linear' }, { t: run - 0.05, v: 0.3, e: 'linear' }, { t: run + 0.05, v: 1, e: 'linear' },
        { t: lock, v: 1, e: curves.settle }, { t: lock + 0.5, v: 0, e: 'linear' }, { t: hold + 0.2, v: 0, e: 'linear' }, { t: pull, v: 0.5, e: 'linear' },
        { t: home, v: 0.5, e: curves.settle }, { t: home + 0.36, v: 0 },
      ] },
      cue: { label: '換片記號', count: 1, keys: [
        { t: hold, v: 0, e: 'hold' }, { t: hold + 0.01, v: 1, e: 'hold' }, { t: hold + 0.13, v: 0 },
      ] },
    },
    marks: [{ t: jam, label: '卡片' }, { t: open, label: '燒穿' }, { t: white, label: '全白' }, { t: lock, label: '對格' }, { t: hold, label: '換片記號' }],
    hold,
    end,
  };
}

/** What a hand has done to the film. */
interface Hand {
  /** How long ago each cell was reached, as in the `burn` track; null while nobody has touched it. */
  heat: Float32Array | null;
  /** Once let go: when the fire gets to the rest, and how far it has come. */
  rest: Float32Array | null;
  last: number;
  front: number;
  rate: number;
  /** Place in the score. Waits while the film is held. */
  tau: number;
  tauRate: number;
  mode: 'free' | 'hold' | 'fire' | 'pull';
  /** The strip dragged by hand, in frames. */
  pull: number;
  pullV: number;
  grabY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  down: boolean;
}
const STEP = 1 / 120;

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const make = (frag: string) => g.program(quadVert, frag);
  const [film, run, fill, spill, out, plain, level, cell] = [burnFilmFrag, burnRunFrag, burnFillFrag, burnSpillFrag, burnOutFrag, burnPlainFrag, burnLevelFrag, burnCellFrag].map(make);
  const noise = g.target(512, 512);
  g.begin(noise);
  make(burnNoiseFrag).use();
  g.draw();
  gl.bindTexture(gl.TEXTURE_2D, noise.tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);

  const float = { float: true };
  const big = g.target(8, 8, float), small = g.target(8, 8, float);
  const slope = g.target(8, 8, float), touched = g.target(8, 8, float);
  const frame = g.target(8, 8, float), second = g.target(8, 8, float);
  const glow = [0, 1, 2, 3].map(() => g.target(8, 8, float));

  const plates: Record<string, { version: number; tex: Tex }> = {};
  const plate = (key: string) => {
    const p = host.plate(key);
    const known = plates[key];
    if (known?.version === p.version) return known.tex;
    if (known && known.tex.width === p.canvas.width && known.tex.height === p.canvas.height) {
      // A film changes every frame: same texture, new picture.
      gl.bindTexture(gl.TEXTURE_2D, known.tex.tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, p.canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      known.version = p.version;
      return known.tex;
    }
    if (known) gl.deleteTexture(known.tex.tex);
    plates[key] = { version: p.version, tex: g.texture(p.canvas, { mipmap: true }) };
    return plates[key].tex;
  };

  const printed = document.createElement('canvas');
  let word: Tex | null = null;
  let sheet: Tex | null = null;
  let edge = 0.1;
  let grid: BurnGrid | null = null;
  let spread = new Float32Array(0);
  let coarse: Tex | null = null;
  let fine = 0.1;                 // size of a large blister, in stage heights
  let sim: Sim<Hand> | null = null;
  let simKey = '';

  /** Turn a coarse grid into the smooth map the film shader reads. */
  const raise = (data: Float32Array, to: Target) => {
    const { cols, rows, step } = grid!;
    if (coarse?.width !== cols || coarse.height !== rows) {
      if (coarse) gl.deleteTexture(coarse.tex);
      coarse = g.texture({ data, width: cols, height: rows, channels: 1 }, { linear: false });
    } else {
      gl.bindTexture(gl.TEXTURE_2D, coarse.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RED, gl.FLOAT, data);
    }
    g.resize(to, cols * 4, rows * 4);
    g.blend('off');
    g.begin(to);
    level.use({ src: coarse, cells: [cols, rows], unit: step });
    g.draw();
  };

  /* ---- the hand ---- */
  let cool = new Float32Array(0);     // the grid as it was one step ago
  let reached = new Float32Array(0);  // the grid as it goes to the graphics card
  const fresh = (): Hand => ({
    heat: null, rest: null, last: 1, front: 0, rate: 0, tau: 0, tauRate: 1, mode: 'free', pull: 0, pullV: 0, grabY: 0, x: 0, y: 0, vx: 0, vy: 0, down: false,
  });
  const advance = (s: Hand, t: number) => {
    const o = host.opts, q = host.input.at(t), m = moments(o), G = grid!;
    const pressed = q.down && !s.down, freed = !q.down && s.down;
    const nx = q.x, ny = q.y;
    if (q.down && s.down) {
      const k = 1 - Math.exp(-STEP / 0.05);
      s.vx += (((nx - s.x) * G.aspect) / STEP - s.vx) * k;
      s.vy += ((ny - s.y) / STEP - s.vy) * k;
    } else if (pressed) s.vx = s.vy = 0;
    s.x = nx; s.y = ny; s.down = q.down;

    if (pressed && s.mode !== 'fire') {
      if (s.tau < m.run - 0.1) {
        s.tau = Math.max(s.tau, m.jam);
        s.mode = 'hold';
        const reach = at(host.score, 'burn', s.tau);
        s.heat = spread.map((v) => Math.max(reach - v, COLD));
      } else if (s.tau > m.lock) { s.mode = 'pull'; s.grabY = ny - s.pull * BURN_PITCH; }
    }
    if (s.mode === 'hold') {
      const heat = s.heat!, r = 0.13 * Math.min(1, G.aspect) * (0.7 + 0.3 * o.heat);
      // The jam plays out, then the film stands and only gets hotter where the lamp is.
      const stay = m.open - 0.02;
      s.tauRate = s.tau < stay ? 1 : 0;
      let top = 0, hot = -1e9;
      cool.set(heat);
      for (let j = 0, i = 0; j < G.rows; j++) {
        const dy = (j + 0.5) * G.step - ny, up = j ? -G.cols : 0, dn = j < G.rows - 1 ? G.cols : 0;
        for (let c = 0; c < G.cols; c++, i++) {
          const dx = (c + 0.5) * G.step - nx * G.aspect, d = (dx * dx + dy * dy) / (r * r), was = cool[i];
          // Heat creeps through the film; where there is no film left there is nothing to heat.
          const own = Math.min(was, 0.3);
          const creep = Math.min(cool[i + up], 0.3) + Math.min(cool[i + dn], 0.3) + Math.min(cool[c ? i - 1 : i], 0.3) + Math.min(cool[c < G.cols - 1 ? i + 1 : i], 0.3) - 4 * own;
          let more = creep * 0.12;
          if (d < 16 && was < 0.25) more += (Math.exp(-d) + 0.5 * Math.exp(-d / 4)) * STEP * 1.05 * o.heat * (0.45 + 0.55 * G.speed[i]);
          if (was > -0.2) more += STEP * 0.09 * G.speed[i];
          heat[i] = Math.max(was, was + more);
          if (heat[i] > hot) { hot = heat[i]; top = i; }
        }
      }
      if (freed) {
        // Let go: the fire takes the rest, first of all the way the hand was going.
        const from: { cell: number; t: number }[] = [];
        heat.forEach((v, i) => { if (v > -0.03) from.push({ cell: i, t: 0 }); });
        if (!from.length) from.push({ cell: top, t: 0 });
        const v = Math.hypot(s.vx, s.vy), wind = clamp(v / 1.5, 0, 1.6);
        const rest = burnArrival(G, from, v > 0.05 ? [(s.vx / v) * wind, (s.vy / v) * wind] : [0, 0]);
        let last = 0;
        for (const r1 of rest) last = Math.max(last, r1);
        const scale = 2 / Math.max(last, 0.35);
        s.rest = rest.map((r1) => r1 * scale);
        s.last = last * scale + 0.35;
        s.front = COLD;
        s.rate = 0.35 + wind * 0.6;
        s.mode = 'fire';
      }
    } else if (s.mode === 'fire') {
      if (s.front > 0) s.rate = Math.min(3.6, s.rate + STEP * 3.2 * o.heat);
      const left = Math.max(STEP, (s.last - s.front) / s.rate);
      s.tauRate = Math.min(4, Math.max(0, (m.run - s.tau) / left));
      s.front += (s.front < 0 ? 2.2 : s.rate) * STEP; // catching up with what is hot already, then through the rest
      if (s.front >= s.last) { s.tau = Math.max(s.tau, m.run); s.tauRate = 1; s.mode = 'free'; }
    } else s.tauRate = 1;

    if (s.mode === 'pull' && s.down) {
      // The claw holds on to every perforation a little before it lets go.
      const want = (s.grabY - ny) / -BURN_PITCH, tooth = Math.round(want * 4) / 4;
      const to = -(tooth + (want - tooth) * 0.25);
      s.pullV += ((to - s.pull) * 2600 - s.pullV * 70) * STEP;
      s.pull += s.pullV * STEP;
    } else if (s.pull || s.pullV) {
      if (s.mode === 'pull') s.mode = 'free';
      const home = clamp(Math.round(s.pull + clamp(s.pullV * 0.06, -0.5, 0.5)), -1, 3);
      s.pullV += ((home - s.pull) * 900 - s.pullV * 30) * STEP;
      s.pull += s.pullV * STEP;
      if (Math.abs(home - s.pull) < 2e-4 && Math.abs(s.pullV) < 2e-3) { s.pull = home === 0 ? 0 : home; s.pullV = 0; }
      if (!s.pullV && home) s.pull = 0; // one picture further is the same picture
    }
    s.tau += s.tauRate * STEP;
  };
  const clone = (s: Hand): Hand => ({ ...s, heat: s.heat && s.heat.slice() });
  const wake = () => {
    const o = host.opts;
    const key = JSON.stringify([host.width, host.height, o.seed, o.x, o.y, o.heat, host.score.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    sim = new Sim<Hand>({ dt: STEP, every: 30, init: fresh, advance, clone }, host.input);
  };

  return {
    layout(changed) {
      const all = changed.has('*'), o = host.opts;
      if (all || changed.has('size')) {
        const s = burnSheet(host.width, host.height);
        if (sheet) gl.deleteTexture(sheet.tex);
        sheet = g.texture(s.canvas, { mipmap: true });
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        edge = s.edge;
      }
      if (all || ['size', 'word', 'font'].some((k) => changed.has(k))) {
        host.needFont(o.font, o.word);
        burnWord(printed, host.width, host.height, o.word, o.font);
        if (word) gl.deleteTexture(word.tex);
        word = g.texture(printed, { mipmap: true });
      }
      if (all || ['size', 'x', 'y', 'seed'].some((k) => changed.has(k))) {
        grid = burnGrid(host.width, host.height, o.seed);
        cool = new Float32Array(grid.speed.length);
        reached = new Float32Array(grid.speed.length);
        spread = burnSpread(grid, o.x, o.y, o.seed);
        raise(spread, slope);
      }
      if (all || ['size', 'bubble', 'seed'].some((k) => changed.has(k))) {
        const aspect = host.width / host.height;
        fine = (0.05 + 0.13 * o.bubble) * Math.min(1, aspect) ** 0.8;
        const k = Math.min(host.dpr, 1000 / Math.max(host.width, host.height));
        for (const [t, size, seed] of [[big, fine, 0], [small, fine * 0.3, 40]] as const) {
          g.resize(t, Math.round(host.width * k), Math.round(host.height * k));
          g.begin(t);
          cell.use({ size, seed: o.seed + seed, aspect });
          g.draw();
        }
      }
      plate('from');
      plate('to');
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const o = host.opts, s = host.score, m = moments(o);
      const one = plate('from'), two = plate('to');
      const W = g.canvas.width, H = g.canvas.height, aspect = host.width / host.height;
      let tau = t, hand: Hand | null = null;
      if (host.input.touches.length) {
        wake();
        hand = sim!.at(clock);
        tau = Math.min(s.hold, hand.tau + hand.tauRate * (clock - Math.floor(clock / STEP + 1e-6) * STEP));
      }
      const pull = hand?.pull ?? 0;
      const pos = (x: number) => at(s, 'strip', x);
      const strip = pos(tau) + pull;
      const off = Math.min(1, Math.abs(pull - Math.round(pull)) * 4);
      const focus = at(s, 'focus', tau), zoom = at(s, 'zoom', tau) * (1 - 0.14 * off), shake = at(s, 'shake', tau), cue = at(s, 'cue', tau);
      const back = tau >= s.hold;
      const burnt = tau > m.jam && !back;
      const whole = Math.abs(strip - Math.round(strip)) < 1e-5 && (strip < 0.5 || strip > 4.5);
      g.blend('off');
      if (whole && !focus && zoom === 1 && !shake && cue < 0.5 && (!burnt || strip > 4.5)) {
        g.begin(null);
        plain.use({ src: strip < 2 ? one : two, full: [W, H] });
        g.draw();
        return;
      }

      /* A projector lives in 24ths of a second. */
      const tick = Math.floor((tau - m.jam) * 24 + 1e-6);
      const dip = hash(tick, o.seed, 3);
      const flick = 1 + shake * ((dip < 0.3 ? -0.45 : dip > 0.82 ? 0.3 : -0.08) + 0.06 * noise1(tau * 40, 5));
      const sway = shake * 0.012 * noise1(tau * 11, 2 + o.seed), tilt = shake * 0.011 * noise1(tau * 7, 9 + o.seed);
      const moving = strip > 0.6 || back;
      const on = Math.min(1, shake * 3 + off * 4);
      const lamp = linear(o.lamp).slice(0, 3), amber = linear(o.emulsion).slice(0, 3);
      const shared = {
        sheet: sheet!, noise, view: [strip, zoom, sway, moving ? tilt + (back ? 0.14 * Math.max(0, 1 - zoom) : 0) : tilt * 0.3], aspect, edge, scratch: o.scratches, clock: tau - m.jam, lamp,
        focus, flick, on, px: [W, H], held: o.slip / 4,
      };
      for (const f of [frame, second]) g.resize(f, W, H);
      let shown: Target = frame;
      g.begin(frame);
      if (!moving) {
        let reach = at(s, 'burn', tau), map = slope;
        if (hand?.heat) {
          const { heat, rest, front } = hand;
          for (let i = 0; i < heat.length; i++) reached[i] = -Math.max(heat[i], rest ? front - rest[i] : -9);
          raise(reached, touched);
          g.blend('off');
          g.begin(frame);
          reach = 0;
          map = touched;
          if (tau >= m.run) reach = GONE;
        }
        film.use({ ...shared, pic: one, level: map, big, small, reach, fine, amber, taps: still ? 14 : 6 });
        g.draw();
      } else {
        const open = 1 / 48; // half of a 24th
        const smear = Math.abs(pos(tau + open / 2) - pos(tau - open / 2)) + Math.abs((hand?.pullV ?? 0) * open);
        const long = smear * BURN_PITCH * zoom;
        const taps = long * H < 1.5 ? 1 : Math.round(clamp((long * H) / 14, 4, still ? 16 : 5 + 5 * quality));
        run.use({ ...shared, one, two, word: word!, smear: taps > 1 ? smear : 0, taps, burnt: burnt ? 1 : 0, cue: cue > 0.5 ? 1 : 0, char1: amber, mark: linear(o.leader).slice(0, 3) });
        g.draw();
        if (taps > 1) {
          g.begin(second);
          fill.use({ src: frame, dir: [(Math.sin(shared.view[3]) * long) / taps / aspect, (-Math.cos(shared.view[3]) * long) / taps], taps: Math.round(clamp((long * H) / taps / 1.5, 2, still ? 12 : 6)) });
          g.draw();
          shown = second;
        }
      }

      /* Light spills around everything brighter than a picture can be. */
      const amount = Math.min(1, Math.max(shake * 4, focus * 2, off));
      const k = Math.min(1, 180 / Math.max(W, H));
      glow.forEach((q, i) => g.resize(q, Math.max(4, Math.round(W * k * (i > 1 ? 0.4 : 1))), Math.max(4, Math.round(H * k * (i > 1 ? 0.4 : 1)))));
      const pass = (src: Tex, to: Target, x: number, y: number, pick = 0) => { g.begin(to); spill.use({ src, dir: [x, y], pick }); g.draw(); };
      if (amount > 0) {
        pass(shown, glow[0], 1.2 / glow[0].width, 0, 1);
        pass(glow[0], glow[1], 0, 1.2 / glow[0].height);
        pass(glow[1], glow[2], 1.7 / glow[2].width, 0);
        pass(glow[2], glow[3], 0, 1.7 / glow[2].height);
      }
      g.begin(null);
      out.use({ src: shown, spill1: glow[1], spill2: glow[3], spill: moving ? amount * 0.55 : amount, tint: amber.map((v, i) => 0.5 * lamp[i] + 0.8 * v) });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

export const burn = define({
  id: 'burn',
  params,
  score,
  mount,
  media: mediaKit,
  poster: 0.36,
  ratio: 0.5625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 5,
  say: () => '',
});
