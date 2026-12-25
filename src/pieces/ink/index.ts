import {
  GL, at, clamp, color, curves, define, flag, font, hash, linear, mix, num, quadVert, text,
  type Host, type Renderer, type Score, type Target, type Tex, type Values,
} from '../../core';
import { inkWord, type InkWord } from './word';
import { inkLook, inkWide, inkTank, inkWork, type InkFilm, type InkReel, type InkTank } from './films';
import { INK_DABS, inkHand, inkLeft } from './hand';
import { INK_ROUND, inkBakeFrag, inkBlurFrag, inkCloudFrag, inkDeepFrag, inkDuskFrag, inkFrag, inkMapFrag, inkMistFrag, inkTraceFrag, inkVeilFrag } from './shaders';
import type { InkGrid } from './water';

const inkParams = {
  text: text('SINK', '文字', { max: 40, multiline: true, hint: '可換行；留空會變成一個環' }),
  font: font('800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  ink: color('#0a0a0a', '墨色'),
  tint: color('#f0240a', '第二滴的顏色', { hint: '也是手指放進去的顏色' }),
  ground: color('#f4f4f2', '底色', { clear: true }),
  heavy: num(1, '墨的重量', { min: 0.5, max: 1.8, unit: '×', hint: '越重，字底下的墨落得越快' }),
  roll: num(1, '翻騰', { min: 0, max: 1.6, unit: '×', hint: '水本來就有多亂' }),
  fine: num(0.25, '墨指寬度', { min: 0, max: 1, hint: '字底垂下來的墨有多粗' }),
  drop: num(1, '墨滴大小', { min: 0.6, max: 1.3, unit: '×' }),
  current: num(1, '水流', { min: -1.5, max: 1.5, unit: '×', hint: '退場時把墨帶走；負值往左，0 原地散掉' }),
  dense: num(1, '濃度', { min: 0.4, max: 2, unit: '×' }),
  veil: num(1, '薄紗', { min: 0, max: 1.6, unit: '×', hint: '後面那幾層淡墨；0 只剩一層' }),
  surface: flag(true, '水面線'),
};
type InkOptions = Values<typeof inkParams>;

function inkScore(): Score {
  const wet = 0.2, hit = 1.3, join = 1.98, word = 3.25, hold = 5.5, end = 7.6;
  return {
    tracks: {
      drop: { label: '墨滴', count: 1, keys: [{ t: wet, v: 0, e: [0.2, 0.5, 0.5, 0.96] }, { t: hit, v: 0.8, e: [0.12, 0.5, 0.6, 0.9] }, { t: join, v: 1.3 }] },
      form: { label: '凝成字', count: 1, keys: [{ t: join, v: 0.8, e: [0.36, 0.08, 0.55, 1] }, { t: word, v: 0 }] },
      gather: { label: '墨量', count: 1, keys: [{ t: join + 0.36, v: 0, e: [0.35, 0, 0.5, 1] }, { t: join + 1.25, v: 1 }] },
      loose: { label: '散開', count: 1, keys: [{ t: word, v: 0, e: 'linear' }, { t: hold, v: 0.62, e: [0.4, 0.15, 0.6, 0.92] }, { t: end, v: 2.4 }] },
      left: { label: '稀釋', count: 1, keys: [{ t: hold + 0.6, v: 1, e: [0.4, 0, 0.5, 1] }, { t: end, v: 0.24 }] },
      dive: { label: '下潛', count: 1, keys: [{ t: 0, v: 1, e: [0.5, 0, 0.65, 1] }, { t: hit + 0.45, v: 0, e: 'linear' }, { t: end - 1.3, v: 0, e: [0.5, 0, 0.35, 1] }, { t: end, v: 1 }] },
      camera: { label: '鏡頭', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: join, v: 0.3, e: curves.swing }, { t: word + 0.3, v: 0.75, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 }] },
    },
    marks: [{ t: wet - INK_DIP, label: '入水' }, { t: hit, label: '第二滴' }, { t: word, label: '成字' }, { t: hold, label: '散開' }],
    hold,
    end,
  };
}
/** How high a drop is above the water, so many seconds before it goes in. */
const inkDrop = (ahead: number) => ahead * (1 - 1.1 * ahead);
/** How far the camera looks up before it follows the ink down. */
const INK_UP = 0.13;
/** It takes a drop this long to go under; only then does it open. */
const INK_DIP = 0.03;
/** The veil behind the front sheet is the same ink, this much later. */
const INK_LAG = 0.07;

/** Cloudy noise that repeats, for the density of the ink. */
function inkGrain(n: number) {
  const out = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = 0, a = 0.5;
    for (let f = 8; f <= 64; f *= 2, a /= 2) {
      const X = (x / n) * f, Y = (y / n) * f, i = Math.floor(X), j = Math.floor(Y), s = X - i, t = Y - j, p = s * s * (3 - 2 * s), q = t * t * (3 - 2 * t);
      const h = (a: number, b: number) => hash(a % f, b % f, f);
      v += a * mix(mix(h(i, j), h(i + 1, j), p), mix(h(i, j + 1), h(i + 1, j + 1), p), q);
    }
    out[y * n + x] = Math.round(clamp((v / 0.9375 - 0.5) * 1.9 + 0.5) * 255);
  }
  return out;
}

function inkMount(host: Host<InkOptions>): Renderer {
  const g = new GL(host.canvas(), {});
  const { gl } = g;
  const carry = g.program(quadVert, inkMapFrag), trace = g.program(quadVert, inkTraceFrag), settle = g.program(quadVert, inkCloudFrag), bake = g.program(quadVert, inkBakeFrag), show = g.program(quadVert, inkFrag), veil = g.program(quadVert, inkVeilFrag), dim = g.program(quadVert, inkDuskFrag), distant = g.program(quadVert, inkDeepFrag), keep = g.program(quadVert, inkMistFrag), blur = g.program(quadVert, inkBlurFrag);
  const dusk = g.target(8, 8), dusk2 = g.target(8, 8);
  const grain = g.texture({ data: inkGrain(256), width: 256, height: 256, channels: 1 }, { repeat: true, mipmap: true });
  const maps = [0, 1, 2, 3].map(() => g.target(8, 8, { float: true })), touched = g.target(8, 8, { float: true }), veils = g.target(8, 8, { float: true }), cloud = g.target(8, 8, { float: true }), still = g.target(8, 8, { float: true }), traced = g.target(8, 8, { float: true }), traced2 = g.target(8, 8, { float: true }), mist = g.target(8, 8, { float: true }), deep = g.target(8, 8, { float: true }), deep2 = g.target(8, 8, { float: true });
  const tex = (): Tex => ({ tex: gl.createTexture()!, width: 1, height: 1 });
  const far = [tex(), tex(), tex(), tex()], near = [tex(), tex(), tex(), tex()], letters = tex(), pushed = tex();
  const fill = (t: Tex, w: number, h: number, inner: number, format: number, d: Float32Array) => {
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (t.width === w && t.height === h) { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, format, gl.FLOAT, d); return; }
    t.width = w;
    t.height = h;
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, gl.FLOAT, d);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  };
  let hand: ReturnType<typeof inkHand> | null = null;
  let word: InkWord | null = null, tank: InkTank | null = null;
  const place = (q: InkGrid) => [q.x0, q.y0, 1 / ((q.nx - 1) * q.cell), 1 / ((q.ny - 1) * q.cell)];
  let buf = new Float32Array(0);
  const put = (t: Tex, film: InkFilm, s: number, which: number) => {
    const n = film.g.nx * film.g.ny * 2;
    if (buf.length !== n) buf = new Float32Array(n);
    inkLook(film, s, which, buf);
    fill(t, film.g.nx, film.g.ny, gl.RG16F, gl.RG, buf);
  };
  let baked = false, misty = false, idle: ReturnType<typeof setTimeout> | undefined;
  /** The water is worked out a few milliseconds at a time beside the picture; a frame that cannot wait asks for what it needs. */
  const slice = () => {
    const from = performance.now(), tk = tank!;
    const next = () => (['loose', 'bloom', 'deep', 'form'] as const).find((name) => tk.work[name]);
    for (let name = next(); name && performance.now() - from < 6; name = next()) inkWork(tk, name);
    if (next()) idle = setTimeout(slice, 4);
    else press();
  };
  const until = (name: InkReel, s = 99) => { const tk = tank!; while (tk.films[name].times[tk.films[name].times.length - 1] < s - 1e-6 && inkWork(tk, name)); };
  const forms = (tk: InkTank) => ({ drops: tk.plan.drops.flat(), second: tk.plan.second.slice(0, 3) });
  /** The drops at the back at a moment of their film, blurred. */
  function back(s: number, w: number, h: number, stage: number[], eye: number[]) {
    const tk = tank!, D = tk.films.deep.g;
    until('deep', s);
    put(far[3], tk.films.deep, s, 0);
    for (const t of [deep, deep2]) g.resize(t, w, h);
    g.begin(deep, null);
    distant.use({ black: far[3], grain, at: place(D), size: [D.nx, D.ny], stage, eye, dim: [1 / w, 1 / h], drops: tk.plan.distant.flat(), wide: inkWide(s) });
    g.draw();
    const wide = (0.0045 / (stage[1] * 2 * eye[2])) * h;
    for (const k of [1, 2]) {
      g.begin(deep2, null); blur.use({ src: deep, way: [(wide * k) / w, 0] }); g.draw();
      g.begin(deep, null); blur.use({ src: deep2, way: [0, (wide * k) / h] }); g.draw();
    }
  }
  /** What the cloud leaves in the word: once, as soon as both are known. */
  function press() {
    if (baked) return;
    baked = true;
    until('bloom'); until('form');
    const tk = tank!, w = word!, { bloom, form } = tk.films, F = form.g, B = bloom.g, half = [w.wide / 2, w.tall / 2], round = half.map((v) => v * INK_ROUND), dim = [1 / w.w, 1 / w.h], mw = w.w >> 1, mh = w.h >> 1;
    g.blend('off');
    back(tk.plan.bloom, mw >> 2, mh >> 2, round, [0, 0, 1]);
    for (const t of [cloud, still]) g.resize(t, w.w, w.h);
    for (const t of [traced, traced2]) g.resize(t, mw, mh);
    const over = { at: place(B), size: [B.nx, B.ny], stage: round };
    put(far[0], bloom, tk.plan.bloom, 0); put(near[0], bloom, tk.plan.bloom, 1); put(far[1], bloom, tk.plan.bloom - INK_LAG, 0);
    g.begin(traced, null); trace.use({ black: far[0], red: near[0], ...over }); g.draw();
    g.begin(traced2, null); trace.use({ black: far[1], red: far[1], ...over }); g.draw();
    g.begin(still, null); settle.use({ trace: traced, trace2: traced2, deep, grain, stage: round, dim, wide: inkWide(tk.plan.bloom), ...forms(tk) }); g.draw();
    gl.bindTexture(gl.TEXTURE_2D, still.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    put(far[0], form, 0, 1);
    g.begin(traced, null); trace.use({ black: far[0], red: far[0], at: place(F), size: [F.nx, F.ny], stage: half }); g.draw();
    g.begin(cloud, null); bake.use({ trace: traced, word: letters, still, stage: half, dim }); g.draw();
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      // A colour is only a colour: the water has been worked out already.
      if (word && !['*', 'size', 'font', 'text', 'heavy', 'roll', 'fine', 'drop', 'current', 'seed'].some((k) => changed.has(k))) {
        baked = misty = false;
        return Math.max(1, word.glyphs);
      }
      word = inkWord(host.width, host.height, o.text, o.font);
      fill(letters, word.w, word.h, gl.R16F, gl.RED, word.sd);
      tank = inkTank({ word, heavy: o.heavy, roll: o.roll, fine: o.fine, drop: o.drop, current: o.current, seed: o.seed });
      baked = misty = false;
      clearTimeout(idle);
      idle = setTimeout(slice, 0);
      hand = null;
      return Math.max(1, word.glyphs);
    },
    onInput: (t) => hand?.sim.forget(t),
    draw({ t, clock, quality }) {
      const { opts: o, score: s } = host, tk = tank!, w = word!, { plan, films } = tk, W = g.canvas.width, H = g.canvas.height, half = [w.wide / 2, w.tall / 2];
      const formAt = s.tracks.form.keys[0].t, forming = t >= formAt, open = 0.5 / 24;
      /** Which film runs at a time, and where in it. */
      const reel = (t: number) => { const v = at(s, 'form', t); return !forming ? at(s, 'drop', Math.min(t, formAt)) : v > 0 ? -v : at(s, 'loose', t); };
      const now = reel(t), name = !forming ? 'bloom' : now < 0 ? 'form' : 'loose', film = films[name], when = Math.abs(now), span = plan[name], first = !forming, link = name === 'form';
      if (forming) press();
      until(name, Math.min(span, when + 0.25));
      const from = reel(t - open / 2), to = reel(t + open / 2), same = !forming || (from < 0) === (now < 0) && (to < 0) === (now < 0);
      const t0 = same ? Math.abs(from) : when, t1 = same ? Math.abs(to) : when, sweep = Math.abs(t1 - t0) > 0.004;
      const gather = at(s, 'gather', t), left = at(s, 'left', t), end = s.end ?? s.hold, spent = at(s, 'left', end);
      const solid = clamp(1 - Math.max(now < 0 ? when * 9 : 0, forming && now >= 0 ? (when - 0.6) * 1.1 : 0)) * (forming ? gather : 0);
      const mode = [forming ? 1 : 0, link || (first && t1 > plan.enter) ? 1 : 0, gather, solid];
      const look = (t: number) => { const c = at(s, 'camera', t); return [0.012 * c, 0.006 * c + (o.surface ? INK_UP * at(s, 'dive', t) : 0), 1 - 0.035 * c]; }, eye = look(t), cam = at(s, 'camera', t);

      /* what the hand has done */
      const stirred = host.input.touches.some((q) => q.down);
      const dabs = new Float32Array(INK_DABS * 4);
      if (stirred) {
        hand ??= inkHand(w.wide, w.tall, host.input, (x, y, t) => { const e = look(Math.min(t, s.hold)); return [e[0] + (x * 2 - 1) * half[0] * e[2], e[1] + (1 - y * 2) * half[1] * e[2]]; });
        const q = hand.sim.at(clock);
        fill(pushed, hand.g.nx, hand.g.ny, gl.RG16F, gl.RG, q.map);
        q.dabs.forEach((d, i) => { const age = clock - d.born; dabs.set([d.x, d.y, d.r * clamp(0.35 + age / 0.15), inkLeft(age)], i * 4); });
      }
      g.blend('off');
      const coarse = Math.max(W, H) < 480 ? 1.4 : 2, mw = Math.ceil(W / coarse), mh = Math.ceil(H / coarse), common = { stage: half, pixel: w.tall / H, dim: [1 / W, 1 / H], grain, dense: o.dense, wide: first ? inkWide(when) : 1, ...forms(tk) };
      const flow = (k: number, target: Target, film: InkFilm, when: number, two: boolean, eye: number[], tw = mw, th = mh) => {
        put(far[k], film, when, 0);
        if (two) put(near[k], film, when, 1);
        g.resize(target, tw, th);
        g.begin(target, null);
        carry.use({
          far: far[k], near: two ? near[k] : far[k], hand: pushed, farAt: place(film.g), farSize: [film.g.nx, film.g.ny], nearAt: place(film.g), nearSize: [film.g.nx, film.g.ny],
          handAt: hand ? place(hand.g) : [0, 0, 1, 1], handSize: hand ? [hand.g.nx, hand.g.ny] : [1, 1], stirred: stirred ? 1 : 0,
          stage: half, eye, sway: [0.0012 * cam, clock * 1.3, clock * 0.9, 0],
        });
        g.draw();
      };
      /** Two veils of the word follow it at a distance: water of a little earlier. */
      const veiled = (when: number) => { const lead = Math.min(0.14 * when, 0.1), apart = clamp((when - 0.3) * 2.2); return { lead, thick: [0.4 * o.veil * apart, 0.32 * o.veil * apart] }; };
      const redLeft = (left: number) => clamp((left - spent - 0.02) / (0.98 - spent));

      /* What the last drop left: the end of the word, seen once and kept. */
      const fog = first ? clamp(1 - when / 1.1) ** 1.5 : 0;
      if (fog > 0 && !misty) {
        misty = true;
        until('loose');
        const last = plan.loose, { lead, thick } = veiled(last), around = [0, 0, INK_ROUND], n = Math.ceil(w.w * 0.75), high = Math.ceil((n * w.tall) / w.wide);
        const film = films.loose;
        flow(0, maps[0], film, last, false, around, n * 0.7 | 0, high * 0.7 | 0);
        flow(2, maps[2], film, last - lead, false, around, n * 0.7 | 0, high * 0.7 | 0);
        flow(3, maps[3], film, last - lead * 1.9, false, around, n * 0.7 | 0, high * 0.7 | 0);
        g.resize(mist, n, high);
        g.begin(mist, null);
        keep.use({ ...common, dim: [1 / n, 1 / high], pixel: w.tall / high, map0: maps[0], map1: maps[0], map2: maps[2], map3: maps[3], cloud: letters, still, deep, dusk, mist: traced, touched, veils, chain: 0, sweep: 0, mode: [1, 0, 1, 0], thin: [thick[0], thick[1], spent, 0], eye: around, fog: 0 });
        g.draw();
      }

      const { lead, thick } = first || link ? { lead: first ? -INK_LAG : Math.max(-INK_LAG, (when - span) * 0.5), thick: [0.55 * o.veil, 0.8 * o.veil] } : veiled(when);
      const thin = [thick[0], thick[1], left, redLeft(left)], place1 = (s: number) => clamp(s, 0, span);
      flow(0, maps[0], film, place1(t0), mode[1] > 0, eye);
      if (sweep) flow(1, maps[1], film, place1(t1), mode[1] > 0, eye);
      if (thin[0] > 0) flow(2, maps[2], film, place1(first ? when + lead : when - lead), link, eye);
      if (thin[1] > 0 && name === 'loose') flow(3, maps[3], film, place1(when - lead * 1.9), false, eye);
      if (first && thin[1] > 0) back(Math.min(plan.deep, when), Math.ceil(W / 5), Math.ceil(H / 5), half, eye);
      if (stirred) {
        g.resize(touched, mw, mh);
        g.begin(touched, null);
        carry.use({ hand: pushed, handAt: place(hand!.g), handSize: [hand!.g.nx, hand!.g.ny], stirred: 2, stage: half, eye, sway: [0, 0, 0, 0] });
        g.draw();
      }
      const lw = Math.ceil(W / 8), lh = Math.ceil(H / 8);
      for (const m of [dusk, dusk2]) g.resize(m, lw, lh);
      g.begin(dusk, null);
      dim.use({ ...common, map0: maps[0], cloud, mode, eye, reach: (w.tall / lh) * 1.5, left: first ? clamp(when / 0.05) : left });
      g.draw();
      const wide = (0.012 / w.tall) * lh;
      for (const k of [1, 2.2]) {
        g.begin(dusk2, null); blur.use({ src: dusk, way: [(wide * k) / lw, 0] }); g.draw();
        g.begin(dusk, null); blur.use({ src: dusk2, way: [0, (wide * k) / lh] }); g.draw();
      }

      /* The two drops in the air, and the rings they leave. When one goes in is read from the track of the ink. */
      const wet = s.tracks.drop.keys[0].t - INK_DIP;
      let a = wet, b = formAt;
      for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (at(s, 'drop', m) < plan.enter) a = m; else b = m; }
      b -= INK_DIP;
      const beads: number[] = [], rings: number[] = [];
      [[plan.drops[0][0], t > s.hold ? wet + end - t : wet - t, 0.03 * o.drop, 1], [plan.second[0], b - t, 0.024 * o.drop, 0.8]].forEach(([x, ahead, r, hard]) => {
        const seen = o.surface && ahead > -0.12 && ahead < 0.4;
        beads.push(x, plan.line + r + inkDrop(ahead), seen ? r : 0, (1 - 2.2 * ahead) * open);
        rings.push(x, Math.max(0, -ahead), ahead < 0 && t < s.hold ? 0.006 * hard * clamp(-ahead / 0.05) : 0, 0);
      });
      const all = {
        ...common, map0: maps[0], map1: maps[1], map2: maps[2], map3: maps[3], eye, touched, cloud, still, deep, mist, begun: first ? clamp(when / 0.05) : 1, chain: link ? 1 : 0, dusk, mode, thin, fog, bare: linear(o.ground)[3] < 0.5 ? 1 : 0,
        sweep: sweep ? 1 : 0, seep: stirred ? 1 : 0, dabs, line: o.surface ? plan.line : -9, beads, rings,
        ink: linear(o.ink).slice(0, 3), tint: linear(o.tint).slice(0, 3), ground: linear(o.ground).slice(0, 3),
      };
      const part = quality > 0.9 ? 1.35 : 2, vw = Math.ceil(W / part), vh = Math.ceil(H / part);
      g.resize(veils, vw, vh);
      g.begin(veils, [1, 0, 0, 1]);
      if (thin[0] > 0 || thin[1] > 0 || fog > 0) { veil.use({ ...all, pixel: w.tall / vh, dim: [1 / vw, 1 / vh] }); g.draw(); }
      g.begin(null);
      show.use({ ...all, veils });
      g.draw();
    },
    dispose: () => { clearTimeout(idle); g.dispose(); },
  };
}

export const ink = define({
  id: 'ink',
  params: inkParams,
  score: inkScore,
  mount: inkMount,
  poster: 0.8,
  ratio: 0.55,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3,
  say: (o) => o.text,
});
