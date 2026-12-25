import {
  GL, Sim, at, clamp, color, define, font, linear, media, mediaKit, mix, num, pick, scrollKit, scrollParams, stream, text,
  quadVert, type Host, type Key, type Renderer, type Score, type Target, type Tex, type Values,
} from '../../core';
import { walkNote } from './note';
import { WALK_DEEP, WALK_FRAME, WALK_ROOF, WALK_SKY, walkItems, walkLines, walkPaint, walkPlan, walkStops, type WalkPlan, type WalkPose } from './plan';
import { WALK_WORKS, walkFilmFrag, walkRoomFrag } from './shaders';

/**
 * Walk: an exhibition one walks along. A title painted on a long wall, prints with their labels, and round the corner a
 * word that lies in pieces on two walls and a pier until one stands in the only place it can be read from. The way out
 * is a doorway into the next room, which is the first one again.
 *
 * plan.ts measures the building out of the stage and the copy, note.ts sets the labels, shaders.ts follows the light.
 */
const params = {
  ...scrollParams,
  screens: num(8, '捲動長度', { min: 1.5, max: 12, step: 0.5, unit: '個視窗高', hint: '從頭走到轉角要捲多遠；每多一件作品加 1.5 到 2' }),
  title: text('On foot', '牆上標題', { max: 40, multiline: true, hint: '漆在牆上的大字，開場時沿著牆看過去' }),
  items: text(
    'Road | 1 hour | From eye level the horizon is 4.5 kilometres away, an hour on foot. When you get there it is 4.5 kilometres away.\n'
    + 'Moon | 9 years | 384,400 kilometres at five an hour, day and night, without sitting down once.\n'
    + 'Dune | 20 minutes | Dry sand comes to rest at 34 degrees. For every two steps up, it takes one back.\n'
    + 'Colonnade | 40 seconds | Eighteen columns, three metres apart. The shadows are walking too, fifteen degrees an hour.',
    '作品', { multiline: true, hint: '一行一件：標題 | 年份或一個數字 | 說明。沒有說明的只經過，不停下來' }),
  word: text('HERE', '轉角的字', { max: 16, hint: '橫跨兩面牆和一根柱子，只有走到定點才拼得起來；留空就不畫' }),
  picture1: media('', '圖一'), picture2: media('', '圖二'), picture3: media('', '圖三'),
  picture4: media('', '圖四'), picture5: media('', '圖五'), picture6: media('', '圖六'),
  hang: pick('mixed', '畫幅', { mixed: '錯落', wide: '橫幅', tall: '直幅', square: '方形' }, { hint: '圖片依這個比例裁切' }),
  display: font('800 Impact, "Arial Narrow", "PingFang TC", "Microsoft JhengHei", sans-serif', '牆面字體'),
  font: font('400 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '說明字體'),
  wall: color('#e6e6e3', '牆色', { hint: '深色的牆自動改用淺色字' }),
  accent: color('#f0240a', '轉角牆色'),
  lens: num(74, '鏡頭', { min: 50, max: 92, step: 1, unit: '°', hint: '視角越廣，牆邊的字越大、盡頭越遠' }),
  polish: num(0.7, '地面反光', { min: 0, max: 1 }),
  stay: num(1.15, '每件停留', { min: 0.4, max: 5, step: 0.05, unit: '秒', hint: '播放時用；由捲動推進時，停留固定占六成捲動' }),
};

function score(o: { items: string; stay: number }): Score {
  const items = walkItems(o.items), stops = walkStops(items), n = stops.length;
  const walk: Key[] = [{ t: 0, v: 0 }], head: Key[] = [{ t: 0, v: 0 }], ahead: Key[] = [{ t: 0, v: 0 }], hug: Key[] = [{ t: 0, v: 0 }];
  const marks: Score['marks'] = [];
  let t = 0.4;
  /** One stretch of the way: the body sets off, the head turns when it wants to. */
  const go = (to: number, take: number, look: number, close: number, turn: readonly [number, number], label: string) => {
    walk.push({ t, v: to - 1, e: to === n + 1 ? [0.4, 0, 0.36, 1] : [0.46, 0, 0.16, 1] }, { t: t + take, v: to });
    head.push({ t: t + take * turn[0], v: to - 1, e: [0.5, 0, 0.2, 1] }, { t: t + take * turn[1], v: to });
    if (look) ahead.push({ t: Math.max(0, t - 0.06), v: 0, e: [0.4, 0, 0.3, 1] }, { t: t + take * 0.42, v: look, e: [0.6, 0, 0.25, 1] }, { t: t + take * 0.95, v: 0 });
    if (close) hug.push({ t, v: 0, e: [0.5, 0, 0.4, 1] }, { t: t + take * 0.45, v: close, e: [0.6, 0, 0.2, 1] }, { t: t + take, v: 0 });
    t += take;
    marks.push({ t, label });
  };
  stops.forEach((w, i) => {
    const passed = w - (stops[i - 1] ?? -1) - 1;
    go(i + 1, (i ? 0.95 : 1.15) + passed * 0.4, i ? 1 : 0, i ? 0.55 : 0.35, i ? [0, 1] : [0.3, 1], `第 ${i + 1} 站`);
    t += o.stay;
  });
  go(n + 1, 1.5 + (items.length - 1 - (stops[n - 1] ?? -1)) * 0.35, 0, 0.7, [-0.04, 0.7], '字拼起來');
  const hold = t + 1.55;
  t = hold;
  go(n + 2, 1.3, 1, 0, [0.1, 1], '走進下一間');
  return {
    tracks: {
      walk: { label: '走到第幾站', count: 1, keys: walk },
      head: { label: '看向第幾站', count: 1, keys: head },
      ahead: { label: '往前看', count: 1, keys: ahead },
      hug: { label: '貼近牆', count: 1, keys: hug },
    },
    marks, hold, end: t,
  };
}

/** Scrolled: the stops get three fifths of the way, however short they are when played. */
function pace(share: number, s: Score): number {
  const keys = s.tracks.walk.keys, length = s.hold;
  const cuts: { t: number; rest: boolean }[] = [];
  for (let i = 1; i < keys.length && keys[i - 1].t < s.hold - 1e-6; i++) cuts.push({ t: Math.min(keys[i].t, s.hold), rest: keys[i].v === keys[i - 1].v });
  if (!cuts.length) return share;
  const rests = cuts.filter((c) => c.rest).length;
  let before = 0, moving = 0;
  for (const c of cuts) { if (!c.rest) moving += c.t - before; before = c.t; }
  let from = 0, at_ = 0;
  for (const c of cuts) {
    const way = c.rest ? 0.6 / rests : (0.4 * (c.t - from)) / moving;
    if (share <= at_ + way) return (from + ((share - at_) / way) * (c.t - from)) / length;
    at_ += way;
    from = c.t;
  }
  return 1;
}

interface WalkHead { yaw: number; pitch: number; vy: number; vp: number; down: boolean; x: number; y: number; fromYaw: number; fromPitch: number }

/** Columns right, up, ahead. */
function walkAxes(yaw: number, pitch: number): number[] {
  const c = Math.cos(yaw), s = Math.sin(yaw), q = Math.cos(pitch), p = Math.sin(pitch);
  return [c, 0, s, -s * p, q, c * p, s * q, p, -c * q];
}
const walkLum = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas(), { alpha: false });
  const { gl } = g;
  const roomShader = g.program(quadVert, walkRoomFrag), film = g.program(quadVert, walkFilmFrag);
  const finer = gl.getExtension('EXT_texture_filter_anisotropic');
  const most = finer ? (gl.getParameter(finer.MAX_TEXTURE_MAX_ANISOTROPY_EXT) as number) : 1;
  const scene: Target = g.target(4, 4, { float: true });

  /* Clouds for the floor and the plaster: r coarse, g fine, one tile. */
  const N = 256, grain = new Uint8Array(N * N * 2);
  {
    const next = stream(7);
    const field = (cells: number) => { const v = Float32Array.from({ length: cells * cells }, next); return (x: number, y: number) => {
      const X = (x / N) * cells, Y = (y / N) * cells, i = Math.floor(X), j = Math.floor(Y), u = X - i, w = Y - j;
      const a = u * u * (3 - 2 * u), b = w * w * (3 - 2 * w), q = (p: number, r: number) => v[(p % cells) + (r % cells) * cells];
      return mix(mix(q(i, j), q(i + 1, j), a), mix(q(i, j + 1), q(i + 1, j + 1), a), b);
    }; };
    const [a, b, c, d, e] = [4, 9, 21, 64, 128].map(field);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const k = (y * N + x) * 2;
      grain[k] = 255 * clamp((a(x, y) * 0.45 + b(x, y) * 0.3 + c(x, y) * 0.17 + d(x, y) * 0.08 - 0.5) * 1.7 + 0.5);
      grain[k + 1] = 255 * clamp(d(x, y) * 0.5 + e(x, y) * 0.5);
    }
  }
  const stone = g.texture({ data: grain, width: N, height: N, channels: 2 }, { mipmap: true, repeat: true });

  const empty = (): Tex => ({ tex: gl.createTexture()!, width: 0, height: 0 });
  const titleInk = empty(), wordInk = empty(), pictures = empty(), notes = empty();
  const filter = (kind: number) => {
    gl.generateMipmap(kind);
    gl.texParameteri(kind, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(kind, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(kind, p, gl.CLAMP_TO_EDGE);
  };
  const load = (t: Tex, canvas: HTMLCanvasElement) => {
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, canvas);
    Object.assign(t, { width: canvas.width, height: canvas.height });
    filter(gl.TEXTURE_2D);
  };
  /** Several canvases of different sizes as layers of one texture; every layer starts at its top left corner. */
  const stack = (t: Tex, all: HTMLCanvasElement[], one: boolean) => {
    const w = Math.max(4, ...all.map((c) => c.width)), h = Math.max(4, ...all.map((c) => c.height));
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, t.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, one ? gl.R8 : gl.RGBA8, w, h, WALK_WORKS, 0, one ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, null);
    all.forEach((c, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, c.width, c.height, 1, one ? gl.RED : gl.RGBA, gl.UNSIGNED_BYTE, c));
    Object.assign(t, { width: w, height: h });
    filter(gl.TEXTURE_2D_ARRAY);
    return all.flatMap((c) => [c.width / w, c.height / h]);
  };
  const fill = (a: number[]) => { const out = new Float32Array(WALK_WORKS * (a.length / Math.max(1, all.length) || 1)); out.set(a.slice(0, out.length)); return out; };

  let all = walkItems(host.opts.items);
  let plan!: WalkPlan;
  let sim: Sim<WalkHead> | null = null;
  let fixed: Record<string, number | number[] | Float32Array | Tex> = {};

  return {
    layout(changed) {
      const { width: W, height: H, opts } = host;
      const has = (...k: string[]) => changed.has('*') || k.some((q) => changed.has(q));
      const px = Math.min(2, host.dpr);
      all = walkItems(opts.items);
      const stops = walkStops(all);
      host.needFont(opts.display, opts.title + opts.word);
      for (const w of [450, 700]) host.needFont(opts.font.replace(/^\s*(normal\s+)?(\d{3}|bold)?\s*/, `${w} `), opts.items);
      const aspect = W / H;
      const lines = walkLines(opts.title, opts.display, 2.3, aspect < 0.9 ? 3.2 : 6.4, 4);
      const painted = lines && walkPaint(lines.lines, opts.display, 2048, 1400);
      const word = opts.word.trim() ? walkPaint([opts.word.trim()], opts.display, 2048, 1024) : null;
      plan = walkPlan(W, H, {
        fov: opts.lens, hang: opts.hang, items: all, stops,
        title: lines && { width: lines.width * lines.em, height: lines.height * lines.em }, word,
      });
      if (has('title', 'word', 'display', 'font', 'size')) {
        if (painted) load(titleInk, painted.canvas);
        if (word) load(wordInk, word.canvas);
      }
      const { scale, works, lens } = plan;
      const place = (b: { x: number; y: number; w: number; h: number }, left: number) => [left + b.x * scale, 1.5 + (lens.hor - b.y) * scale, b.w * scale, b.h * scale];
      const pad = 10;
      const labels = works.map((w, i) => {
        const c = document.createElement('canvas');
        c.width = Math.ceil((w.note.w + pad * 2) * px);
        c.height = Math.ceil((w.note.h + pad * 2) * px);
        const ctx = c.getContext('2d')!;
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.scale(px, px);
        ctx.translate(pad, pad);
        const least = H > 700 ? 14 : 11.5;
        walkNote(ctx, all[i], { ...w.note, x: 0, y: 0 }, opts.font, plan.stacked, Math.max(least, Math.min(W / 82, H / 50)));
        return c;
      });
      const noteUse = labels.length ? stack(notes, labels, true) : [];
      const given = [1, 2, 3, 4, 5, 6].map((i) => `picture${i}`).filter((k) => (opts as unknown as Record<string, unknown>)[k]);
      const prints = works.map((w, i) => {
        const p = host.plate(given.length ? given[i % given.length] : `picture${i + 1}`, w.print.w, w.print.h).canvas;
        if (given.length >= works.length || !given.length) return p;
        const c = document.createElement('canvas'); // one option at two sizes shares one canvas
        c.width = p.width; c.height = p.height;
        c.getContext('2d')!.drawImage(p, 0, 0);
        return c;
      });
      const picUse = prints.length ? stack(pictures, prints, false) : [];
      const paint = linear(opts.wall).slice(0, 3), accent = linear(opts.accent).slice(0, 3), light = walkLum(paint) > 0.18;
      const ink = linear(light ? '#0a0a0a' : '#f4f4f2').slice(0, 3), tone = mix(0.05, 0.30, clamp(walkLum(paint) / 0.75));
      const s = plan.stations[plan.stations.length - 2], h = WALK_ROOF - 1.5;
      const eyeLight = 0.5 * h * (1 / Math.hypot(h, WALK_SKY[0]) - 1 / Math.hypot(h, WALK_SKY[1]));
      /** The box of some ink, with the border its picture has; y runs upwards. */
      const grow = (b: { x: number; y: number; w: number; h: number }, k: { padX: number; padY: number } | null) => (k ? [b.x - b.w * k.padX, b.y + b.h * k.padY, b.w * (1 + 2 * k.padX), b.h * (1 + 2 * k.padY)] : [-1e3, -1e3, 1e-3, 1e-3]);
      const four = (a: number[][]) => fill(a.flat());
      fixed = {
        room: [plan.left, plan.corner, plan.depth, WALK_ROOF], sky: [...WALK_SKY, 0.5, 1 / eyeLight],
        door: plan.door, next: plan.next, pier: plan.pier,
        title: grow(plan.title, painted), titleInk,
        stand: [s.x, s.y, s.z], standAxes: new Float32Array(walkAxes(s.yaw, 0)), word: grow(plan.word, word), wordInk,
        pics: four(works.map((w) => { const [x, y, a, b] = place(w.print, w.left); return [x + a / 2, y - b / 2, a / 2, b / 2]; })),
        notes: four(works.map((w) => place({ x: w.note.x - pad, y: w.note.y - pad, w: w.note.w + pad * 2, h: w.note.h + pad * 2 }, w.left))),
        picUse: fill(picUse), noteUse: fill(noteUse), cuts: Array.from({ length: WALK_WORKS }, (_, i) => plan.cuts[i] ?? 1e6), count: works.length,
        picture: pictures, note: notes, stone, paint, accent, ink, ground: [tone, tone, tone * 0.99],
      };
      if (!sim) sim = new Sim<WalkHead>({
        dt: 1 / 120, every: 60,
        init: () => ({ yaw: 0, pitch: 0, vy: 0, vp: 0, down: false, x: 0, y: 0, fromYaw: 0, fromPitch: 0 }),
        clone: (q) => ({ ...q }),
        advance(q, t, input) {
          const touch = input.at(t), dt = 1 / 120;
          if (touch.down && !q.down) Object.assign(q, { down: true, x: touch.x, y: touch.y, fromYaw: q.yaw, fromPitch: q.pitch });
          if (!touch.down) q.down = false;
          // The wall is taken along by the hand; the neck gives way less and less.
          const bend = (v: number, most: number) => most * Math.tanh(v / most);
          const yaw = q.down ? bend(q.fromYaw - (touch.x - q.x) * 1.5, 0.8) : 0, pitch = q.down ? bend(q.fromPitch + (touch.y - q.y) * 0.6, 0.2) : 0;
          const k = q.down ? 26 : 6.5;
          q.vy += ((yaw - q.yaw) * k * k - 2 * k * q.vy) * dt;
          q.vp += ((pitch - q.pitch) * k * k - 2 * k * q.vp) * dt;
          q.yaw += q.vy * dt;
          q.pitch += q.vp * dt;
          if (!q.down && Math.abs(q.yaw) < 2e-5 && Math.abs(q.vy) < 1e-3) q.yaw = q.vy = 0;
          if (!q.down && Math.abs(q.pitch) < 2e-5 && Math.abs(q.vp) < 1e-3) q.pitch = q.vp = 0;
        },
      }, host.input);
      return stops.length;
    },

    onInput(t) { sim?.forget(t); },

    draw({ t, clock, still, quality }) {
      const { score: s, opts } = host, { stations } = plan, last = stations.length - 1;
      const lerp = (v: number, get: (p: WalkPose) => number) => { const i = clamp(Math.floor(v), 0, last - 1); return mix(get(stations[i]), get(stations[i + 1]), v - i); };
      const body = (u: number) => { const v = clamp(at(s, 'walk', u), 0, last), hug = at(s, 'hug', u), z = lerp(v, (p) => p.z); return { x: lerp(v, (p) => p.x), z: mix(z, 1.15, hug) }; };
      const pose = (u: number, neck: number) => {
        const p = body(u), q = body(u + 0.01), o = body(u - 0.01);
        const pace_ = Math.hypot(q.x - o.x, q.z - o.z) / 0.02, step = p.x / 0.74;
        // Every step lifts the eye a little and carries it from one foot to the other.
        const swing = 0.004 * Math.min(1, pace_ / 1.2);
        const ahead = at(s, 'ahead', u), base = lerp(clamp(at(s, 'head', u), 0, last), (r) => r.yaw);
        const h = sim!.at(neck);
        return {
          eye: [p.x + swing * 0.5 * Math.sin(step * Math.PI), 1.5 - swing * Math.abs(Math.sin(step * Math.PI)), p.z],
          axes: walkAxes(base + ahead * 0.72 + h.yaw, h.pitch),
        };
      };
      const open = 1 / 48 / 2;
      const now = pose(t, clock);
      // Beyond the doorway this is the first room again.
      if (now.eye[0] > plan.corner + plan.door[3]) for (let i = 0; i < 3; i++) now.eye[i] -= plan.next[i];
      const k = g.canvas.width / host.width, lens = [plan.lens.cx * k, plan.lens.hor * k, plan.lens.f * k, g.canvas.height];
      const sharp = host.scrolled;
      const shift = (p: { eye: number[] }, c: { eye: number[] }, raw: number[]) => p.eye.map((v, i) => v - raw[i] + c.eye[i]);
      let moving = false, a = now, b = now;
      if (!sharp) {
        const raw = pose(t, clock).eye;
        a = pose(Math.max(0, t - open), Math.max(0, clock - open));
        b = pose(t + open, clock + open);
        a.eye = shift(a, now, raw);
        b.eye = shift(b, now, raw);
        moving = Math.hypot(...a.eye.map((v, i) => v - b.eye[i])) > 4e-4 || Math.max(...a.axes.map((v, i) => Math.abs(v - b.axes[i]))) > 3e-4;
      }
      // Slanted looks at the prints and the letters: worth many reads in a still, two while playing.
      if (finer) for (const [kind, all_] of [[gl.TEXTURE_2D, [titleInk, wordInk]], [gl.TEXTURE_2D_ARRAY, [pictures, notes]]] as const) for (const x of all_) {
        gl.bindTexture(kind, x.tex);
        gl.texParameterf(kind, finer.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(most, quality > 0.9 ? 8 : 2));
      }
      g.blend('off');
      if (moving) { g.resize(scene, g.canvas.width, g.canvas.height); g.begin(scene, null); } else g.begin(null, null);
      roomShader.use({ ...fixed, eye: now.eye, axes: now.axes, lens, look: [opts.polish, WALK_FRAME, WALK_DEEP, moving ? 0 : 1] });
      g.draw();
      if (!moving) return;
      g.begin(null, null);
      film.use({ scene, eye: now.eye, axes: now.axes, eye0: a.eye, axes0: a.axes, eye1: b.eye, axes1: b.axes, lens, size: [g.canvas.width, g.canvas.height], taps: still ? 48 : Math.round(mix(8, 14, quality)) });
      g.draw();
    },

    dispose() {
      for (const x of [titleInk, wordInk, pictures, notes]) gl.deleteTexture(x.tex);
      g.dispose();
    },
  };
}

export const walk = define({
  id: 'walk',
  params,
  score,
  mount,
  pace,
  media: mediaKit,
  scroll: scrollKit,
  poster: 0,
  ratio: 0.5625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 1.4,
  say: (o) => [o.title.replace(/\n/g, ' '), ...walkItems(o.items).map((i) => [i.title, i.fact, i.text].filter(Boolean).join('. ')), o.word].filter(Boolean).join('\n'),
});
