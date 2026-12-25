import {
  GL, at, clamp, color, curves, define, flag, font, hash, linear, mix, num, quadVert, text,
  type Host, type Renderer, type Score, type Target, type Tex, type Values,
} from '../../core';
import { inkWord, type InkWord } from './word';
import { inkLook, inkTank, type InkFilm, type InkTank } from './films';
import { INK_DABS, inkHand, inkLeft } from './hand';
import { INK_ROUND, inkBakeFrag, inkBlurFrag, inkCloudFrag, inkDuskFrag, inkFrag, inkMapFrag, inkTraceFrag, inkVeilFrag } from './shaders';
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
  const hit = 1.3, join = 2.15, word = 3.35, hold = 5.5, end = 7.6;
  return {
    tracks: {
      drop: { label: '墨滴', count: 1, keys: [{ t: 0, v: 0.36, e: [0.2, 0.5, 0.5, 0.96] }, { t: hit, v: 0.85, e: [0.12, 0.6, 0.4, 0.96] }, { t: join, v: 1.3 }] },
      form: { label: '凝成字', count: 1, keys: [{ t: join, v: 0.8, e: [0.32, 0.08, 0.45, 1] }, { t: word, v: 0 }] },
      gather: { label: '墨量', count: 1, keys: [{ t: join, v: 0, e: [0.4, 0, 0.6, 1] }, { t: join + 0.75, v: 1 }] },
      loose: { label: '散開', count: 1, keys: [{ t: word, v: 0, e: 'linear' }, { t: hold, v: 0.62, e: [0.4, 0.15, 0.7, 0.8] }, { t: end, v: 2.4 }] },
      left: { label: '稀釋', count: 1, keys: [{ t: end - 0.9, v: 1, e: [0.4, 0, 0.6, 1] }, { t: end - 0.05, v: 0 }] },
      next: { label: '下一滴', count: 1, keys: [{ t: end - 0.42, v: 0, e: 'linear' }, { t: end, v: 0.36 }] },
      camera: { label: '鏡頭', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: join, v: 0.3, e: curves.swing }, { t: word + 0.3, v: 0.75, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 }] },
    },
    marks: [{ t: hit, label: '第二滴' }, { t: word, label: '成字' }, { t: hold, label: '散開' }],
    hold,
    end,
  };
}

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
  const carry = g.program(quadVert, inkMapFrag), trace = g.program(quadVert, inkTraceFrag), settle = g.program(quadVert, inkCloudFrag), bake = g.program(quadVert, inkBakeFrag), show = g.program(quadVert, inkFrag), veil = g.program(quadVert, inkVeilFrag), dim = g.program(quadVert, inkDuskFrag), blur = g.program(quadVert, inkBlurFrag);
  const dusk = g.target(8, 8), dusk2 = g.target(8, 8);
  const grain = g.texture({ data: inkGrain(256), width: 256, height: 256, channels: 1 }, { repeat: true, mipmap: true });
  const maps = [0, 1, 2, 3].map(() => g.target(8, 8, { float: true })), touched = g.target(8, 8, { float: true }), veils = g.target(8, 8, { float: true }), cloud = g.target(8, 8, { float: true }), still = g.target(8, 8, { float: true }), traced = g.target(8, 8, { float: true });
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
  let work: ReturnType<typeof inkTank> | null = null, baked = false, idle: ReturnType<typeof setTimeout> | undefined;
  /** The water is worked out a few milliseconds at a time beside the picture; a frame that cannot wait asks for what it needs. */
  const slice = () => {
    const from = performance.now();
    while (work && performance.now() - from < 6) if (work.next().done) work = null;
    if (tank!.formed && !baked) press();
    if (work) idle = setTimeout(slice, 4);
  };
  const until = (ready: () => boolean) => { while (work && !ready()) if (work.next().done) work = null; };
  const reaches = (film: InkFilm, s: number) => film.times[film.times.length - 1] >= s - 1e-6;
  /** What the cloud leaves in the word: once, as soon as both are known. */
  function press() {
    until(() => tank!.formed);
    if (baked) return;
    baked = true;
    const tk = tank!, w = word!, F = tk.form.g, B = tk.bloom.g, half = [w.wide / 2, w.tall / 2], round = half.map((v) => v * INK_ROUND), dim = [1 / w.w, 1 / w.h];
    put(far[0], tk.bloom, tk.plan.bloom, 0); put(near[0], tk.bloom, tk.plan.bloom, 1);
    for (const t of [cloud, still]) g.resize(t, w.w, w.h);
    g.resize(traced, w.w >> 1, w.h >> 1);
    g.blend('off');
    g.begin(traced, null); trace.use({ black: far[0], red: near[0], at: place(B), size: [B.nx, B.ny], stage: round }); g.draw();
    g.begin(still, null); settle.use({ trace: traced, grain, stage: round, dim, ...forms(tk) }); g.draw();
    put(far[0], tk.form, 0, 1);
    g.begin(traced, null); trace.use({ black: far[0], red: far[0], at: place(F), size: [F.nx, F.ny], stage: half }); g.draw();
    g.begin(cloud, null); bake.use({ trace: traced, word: letters, still, stage: half, dim }); g.draw();
  }
  const forms = (tk: InkTank) => ({ drops: tk.plan.drops.flat(), second: tk.plan.second.slice(0, 3) });

  return {
    layout() {
      const o = host.opts;
      host.needFont(o.font, o.text);
      word = inkWord(host.width, host.height, o.text, o.font);
      fill(letters, word.w, word.h, gl.R16F, gl.RED, word.sd);
      work = inkTank({ word, heavy: o.heavy, roll: o.roll, fine: o.fine, drop: o.drop, current: o.current, seed: o.seed });
      tank = work.next().value as InkTank;
      baked = false;
      clearTimeout(idle);
      idle = setTimeout(slice, 0);
      hand = null;
      return Math.max(1, word.glyphs);
    },
    onInput: (t) => hand?.sim.forget(t),
    draw({ t, clock, quality }) {
      const { opts: o, score: s } = host, tk = tank!, w = word!, W = g.canvas.width, H = g.canvas.height, half = [w.wide / 2, w.tall / 2];
      const formAt = s.tracks.form.keys[0].t, forming = t >= formAt, [next0] = s.tracks.next.keys, coming = forming && t > next0.t;
      const open = 0.5 / 24;
      /** Which film runs at a time, and where in it. */
      const reel = (t: number) => { const v = at(s, 'form', t); return !forming ? at(s, 'drop', Math.min(t, formAt)) : v > 0 ? -v : at(s, 'loose', t); };
      const now = reel(t);
      if (forming) { press(); if (now >= 0) until(() => reaches(tk.loose, Math.min(tk.plan.loose, now + 0.25))); }
      else until(() => reaches(tk.bloom, Math.min(tk.plan.bloom, now + 0.1)));
      const film = !forming ? tk.bloom : now < 0 ? tk.form : tk.loose, when = Math.abs(now), span = !forming ? tk.plan.bloom : now < 0 ? tk.plan.form : tk.plan.loose;
      const from = reel(t - open / 2), to = reel(t + open / 2), same = !forming || (from < 0) === (now < 0) && (to < 0) === (now < 0);
      const t0 = same ? Math.abs(from) : when, t1 = same ? Math.abs(to) : when, sweep = Math.abs(t1 - t0) > 0.004;
      const gather = at(s, 'gather', t), left = at(s, 'left', t);
      const solid = clamp(1 - Math.max(now < 0 ? when * 9 : 0, forming && now >= 0 ? (when - 0.6) * 1.1 : 0)) * (forming ? gather : 0);
      const mode = [forming ? 1 : 0, coming || (!forming && t1 > tk.plan.enter) ? 1 : 0, gather, solid];
      const cam = at(s, 'camera', t), eye = [0.012 * cam, 0.006 * cam, 1 - 0.035 * cam];

      /* what the hand has done */
      const stirred = host.input.touches.some((q) => q.down);
      let dabs = new Float32Array(INK_DABS * 4);
      if (stirred) {
        hand ??= inkHand(w.wide, w.tall, host.input, (x, y, t) => { const c = at(host.score, 'camera', Math.min(t, host.score.hold)); return [0.012 * c + (x * 2 - 1) * half[0] * (1 - 0.035 * c), 0.006 * c + (1 - y * 2) * half[1] * (1 - 0.035 * c)]; });
        const q = hand.sim.at(clock);
        fill(pushed, hand.g.nx, hand.g.ny, gl.RG16F, gl.RG, q.map);
        q.dabs.forEach((d, i) => { const age = clock - d.born; dabs.set([d.x, d.y, d.r * clamp(0.35 + age / 0.15), inkLeft(age)], i * 4); });
      }
      g.blend('off');
      const coarse = Math.max(W, H) < 480 ? 1.4 : 2, mw = Math.ceil(W / coarse), mh = Math.ceil(H / coarse), first = film === tk.bloom;
      const flow = (k: number, target: Target, when: number, fresh: number, flip: boolean) => {
        put(far[k], film, clamp(when, 0, span), 0);
        const link = film === tk.form, over = link ? film : tk.bloom;
        if (link || (first && mode[1])) put(near[k], film, clamp(when, 0, span), 1);
        else if (coming) put(near[k], tk.bloom, Math.max(0, fresh), 0);
        g.resize(target, mw, mh);
        g.begin(target, null);
        carry.use({
          far: far[k], near: near[k], hand: pushed, farAt: place(film.g), farSize: [film.g.nx, film.g.ny], nearAt: place(over.g), nearSize: [over.g.nx, over.g.ny],
          handAt: hand ? place(hand.g) : [0, 0, 1, 1], handSize: hand ? [hand.g.nx, hand.g.ny] : [1, 1], stirred: stirred ? 1 : 0,
          stage: half, eye, sway: [0.0012 * at(s, 'camera', t), clock * 1.3, clock * 0.9, 0], flip: flip && (first || coming) ? tk.plan.drops[0][0] + 0.04 : 9,
        });
        g.draw();
      };
      /* The front sheet over the open shutter; behind it two veils: water that is a little further on, and, while the drop opens, the same water mirrored. */
      const nx0 = at(s, 'next', t - open / 2), nx1 = at(s, 'next', t + open / 2), nx = at(s, 'next', t);
      const lead = first ? -0.035 : Math.min(0.14 * when, 0.1), apart = first ? clamp((formAt - t) / 0.5) : now < 0 ? clamp((tk.plan.form - when) * 6) : clamp((when - 0.3) * 2.2);
      const thin = [0.4 * o.veil * apart, 0.32 * o.veil * apart, left];
      flow(0, maps[0], t0, nx0, false);
      if (sweep) flow(1, maps[1], t1, nx1, false);
      if (thin[0] > 0) flow(2, maps[2], when + lead, nx - 0.035, false);
      if (thin[1] > 0) flow(3, maps[3], when + lead * 1.9, nx - 0.0665, true);
      if (stirred) {
        g.resize(touched, mw, mh);
        g.begin(touched, null);
        carry.use({ hand: pushed, handAt: place(hand!.g), handSize: [hand!.g.nx, hand!.g.ny], stirred: 2, stage: half, eye, sway: [0, 0, 0, 0] });
        g.draw();
      }
      const blobs = forms(tk), lw = Math.ceil(W / 8), lh = Math.ceil(H / 8);
      for (const m of [dusk, dusk2]) g.resize(m, lw, lh);
      g.begin(dusk, null);
      dim.use({ map0: maps[0], cloud, stage: half, mode, eye, reach: (w.tall / lh) * 1.5, left, ...blobs });
      g.draw();
      const wide = (0.012 / w.tall) * lh;
      for (const k of [1, 2.2]) {
        g.begin(dusk2, null); blur.use({ src: dusk, way: [(wide * k) / lw, 0] }); g.draw();
        g.begin(dusk, null); blur.use({ src: dusk2, way: [0, (wide * k) / lh] }); g.draw();
      }
      const look = {
        map0: maps[0], map1: maps[1], map2: maps[2], map3: maps[3], eye, touched, cloud, still, chain: film === tk.form ? 1 : 0, grain, dusk, stage: half, pixel: w.tall / H, dim: [1 / W, 1 / H], mode, dense: o.dense, thin, bare: linear(o.ground)[3] < 0.5 ? 1 : 0,
        sweep: sweep ? 1 : 0, seep: stirred ? 1 : 0, dabs, line: [o.surface ? half[1] - 0.05 : -9, 0.0016, t],
        ink: linear(o.ink).slice(0, 3), tint: linear(o.tint).slice(0, 3), ground: linear(o.ground).slice(0, 3), ...blobs,
      };
      const part = quality > 0.9 ? 1.35 : 2, vw = Math.ceil(W / part), vh = Math.ceil(H / part);
      g.resize(veils, vw, vh);
      g.begin(veils, [1, 0, 0, 1]);
      if (thin[0] > 0 || thin[1] > 0) { veil.use({ ...look, pixel: w.tall / vh, dim: [1 / vw, 1 / vh] }); g.draw(); }
      g.begin(null);
      show.use({ ...look, veils });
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
