import {
  GL, Sim, at, clamp, color, define, font, linear, media, mediaKit, mix, num, scrollKit, scrollParams, smooth, text,
  type CommonOptions, type Host, type Mesh, type Renderer, type Tex, type Values,
} from '../../core';
import { AccordFilm } from './film';
import { accordHand, type AccordPull } from './hand';
import { ACCORD_ACROSS, accordFrag, accordGroundFrag, accordGroundVert, accordShadeFrag, accordShadeVert, accordSlots, accordVert } from './paint';
import { ACCORD_MOST, accordChapters, accordEye, accordPace, accordPose, planAccord, scoreAccord, type AccordCue, type AccordPlan, type AccordView } from './plan';
import { accordCover, accordPrint, accordSetting, accordWeight, accordWord, type AccordSetting } from './print';

/**
 * Accord: chapters printed on one folded strip of heavy card that stands on the ground. It is pulled open spread
 * by spread and the camera stops in front of each. Then the whole strip turns round, folds deep, and what was only
 * black shapes on the backs of the panels lines up, from this one point of view, into a word.
 *
 * plan.ts: folds, camera, timing. print.ts: the pages. paint.ts: light. film.ts: shutter. hand.ts: pulling at it.
 */
const params = {
  ...scrollParams,
  text: text('HORIZON | How far away is it?', '大字與封面', { max: 90, hint: '直線前是最後跨頁拼成的字，直線後是封面上的一句' }),
  items: text(
    '4.5 km | On a flat road, seen from a height of 1.6 metres, that is where the Earth begins to fall away.\n36 km | Climb a dune one hundred metres high and the edge of the world moves back eight times as far.\n2.4 km | The Moon is smaller and curves away sooner. The same eyes see about half as far.\nEye level | Indoors it hides. Follow floor and ceiling to where they would meet: at the height of your eyes.',
    '各章', { multiline: true, max: 1600, hint: '一行一章：標題 | 內文，1 到 8 章' },
  ),
  picture1: media('', '圖一', { hint: '第一章的圖；留空時標題跨頁放大' }),
  picture2: media('', '圖二'),
  picture3: media('', '圖三'),
  picture4: media('', '圖四'),
  font: font('800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  paper: color('#f4f4f2', '紙色'),
  ink: color('#0a0a0a', '墨色'),
  ground: color('#f0240a', '地面顏色', { clear: true }),
  fold: num(0.5, '成字時的折深', { min: 0, max: 1, hint: '低：攤得平，字小而完整；高：折得深，光影對比強' }),
  stay: num(0.55, '每章停留', { min: 0.2, max: 4, step: 0.1, unit: '秒', hint: '播放時用；捲動時由捲動長度決定' }),
};
type Options = Values<typeof params> & CommonOptions;

const PICTURES = ['picture1', 'picture2', 'picture3', 'picture4'] as const;
const halves = (s: string): [string, string] => { const [a, ...b] = s.split('|'); return [a.trim(), b.join('|').trim()]; };
/** Pixels either side of an edge that the distance field knows about. */
const REACH = 24;
const SHUTTER = 1 / 60;

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = new AccordFilm(g);
  const card = g.program(accordVert, accordFrag);
  const floor = g.program(accordGroundVert, accordGroundFrag);
  const shade = g.program(accordShadeVert, accordShadeFrag);
  const shadow = g.target(400, 256);
  const sharp = gl.getExtension('EXT_texture_filter_anisotropic');
  const empty = gl.createVertexArray();

  /* One card: front, back, two ends, head and foot. */
  const corners: number[] = [], index: number[] = [];
  const quad = (a: number[], b: number[], c: number[], d: number[]) => { const n = corners.length / 4; corners.push(...a, ...b, ...c, ...d); index.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  for (let k = 0; k < ACCORD_ACROSS; k++) {
    const a = k / ACCORD_ACROSS, b = (k + 1) / ACCORD_ACROSS;
    for (const s of [1, -1]) quad([a, 0, s, 0], [b, 0, s, 0], [b, 1, s, 0], [a, 1, s, 0]);
    for (const y of [0, 1]) quad([a, y, -1, 2], [b, y, -1, 2], [b, y, 1, 2], [a, y, 1, 2]);
  }
  for (const s of [0, 1]) quad([s, 0, -1, 1], [s, 0, 1, 1], [s, 1, 1, 1], [s, 1, -1, 1]);
  const mesh: Mesh = g.mesh({ corner: { size: 4, data: new Float32Array(corners) } }, accordSlots, new Uint16Array(index));

  let plan!: AccordPlan;
  let setting!: AccordSetting;
  let pages: { tex: WebGLTexture; width: number; height: number; layers: number } | null = null;
  let letters: Tex | null = null;
  const goal = new Float32Array(ACCORD_MOST * 4), viewGoal = new Float32Array(16), band = new Float32Array(4);
  let sim: Sim<AccordPull> | null = null;
  let shown: number[] = []; // versions of the pictures that are printed
  const sheet = document.createElement('canvas'), pen = sheet.getContext('2d', { willReadFrequently: true })!;

  const has = (k: number) => k < 4 && !!host.opts[PICTURES[k]];
  /** Pixels per panel width in print: as large as a page is ever seen at rest, and a little more. */
  const grain = () => {
    const s = Math.min(3, Math.max(host.dpr, Math.min(2, window.devicePixelRatio || 1)));
    const most = Math.sqrt(36e6 / ((plan.n + 1) * plan.tall));
    return Math.round(Math.min(plan.scale * s * 1.2, most, 2000));
  };
  /** The picture of a chapter in the shape its page has room for. */
  const plate = (k: number, w = shapes[k][0], h = shapes[k][1]) => { shapes[k] = [w, h]; return host.plate(PICTURES[k], plan.scale * w, plan.scale * h); };
  const shapes: [number, number][] = PICTURES.map(() => [1, 1]);

  function print(only?: (k: number) => boolean) {
    const o = host.opts, P = grain(), H = Math.round(P * plan.tall), layers = plan.n + 1;
    if (!pages || pages.width !== P || pages.height !== H || pages.layers !== layers) {
      if (pages) gl.deleteTexture(pages.tex);
      pages = { tex: gl.createTexture()!, width: P, height: H, layers };
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, pages.tex);
      gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(Math.max(P, H))) + 1, gl.RGBA8, P, H, layers);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, gl.CLAMP_TO_EDGE);
      if (sharp) gl.texParameterf(gl.TEXTURE_2D_ARRAY, sharp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
      only = undefined;
    }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const wide = plan.pair ? 2 : 1, spreads = plan.n / wide;
    sheet.width = P * wide;
    sheet.height = H;
    const load = (layer: number, x: number) => {
      const { data } = pen.getImageData(x, 0, P, H);
      gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, P, H, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(data.buffer));
    };
    for (let k = 0; k < spreads; k++) {
      if (only && !only(k)) continue;
      pen.setTransform(P, 0, 0, P, 0, 0);
      accordPrint(pen, plan, k, o, setting, has(k) && k < plan.chapters.length ? (c, x, y, w, h) => c.drawImage(plate(k, w, h).canvas, x, y, w, h) : null);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, pages.tex);
      for (let q = 0; q < wide; q++) load(k * wide + q, q * P);
    }
    if (!only) {
      pen.setTransform(P, 0, 0, P, 0, 0);
      accordCover(pen, plan, halves(o.text)[1], o, setting);
      load(plan.n, 0);
    }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, pages.tex);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }

  const cue = (t: number, pulled: AccordPull | null): AccordCue => {
    const { score } = host, turn = at(score, 'turn', t), n = plan.n;
    return {
      pull: at(score, 'pull', t), walk: at(score, 'walk', t), lift: at(score, 'lift', t), turn, zig: at(score, 'zig', t),
      shut: (i) => at(score, 'shut', t, i),
      // The hand works from left to right on the stage; turned round, the strip runs the other way.
      hand: pulled ? (i) => pulled.q[Math.round(((turn > 90 ? n - 1 - i : i) / Math.max(1, n - 1)) * (pulled.q.length - 1))] : () => 0,
    };
  };
  const view = (lift: number, near: number): AccordView => {
    const { read: a, whole: b } = plan;
    return { far: Math.exp(mix(Math.log(a.far * (1 + 0.09 * near)), Math.log(b.far), lift)), rise: mix(a.rise, b.rise, lift), look: mix(a.look, b.look, lift), x: mix(a.x, b.x, lift), y: mix(a.y, b.y, lift) };
  };

  const pose = new Float32Array(ACCORD_MOST * 4), was = new Float32Array(ACCORD_MOST * 4), joint = new Float32Array(ACCORD_MOST * 4);
  const early = new Float32Array(ACCORD_MOST * 4), late = new Float32Array(ACCORD_MOST * 4);
  const eye = new Float32Array(16), eyeWas = new Float32Array(16);
  const lamp = new Float32Array(3), patch = new Float32Array(4);

  /** Everything that stands on the ground at time t. */
  function stand(t: number, pulled: AccordPull | null, out: Float32Array, m: Float32Array) {
    const c = cue(t, pulled), aspect = host.width / host.height;
    accordPose(plan, c, out);
    // Card that is swung round lags behind its fold: bent as much as it is being thrown.
    const h = 1 / 80;
    accordPose(plan, cue(t - h, pulled), early);
    accordPose(plan, cue(t + h, pulled), late);
    for (let i = 0; i < plan.n; i++) {
      const push = (late[i * 4 + 2] + early[i * 4 + 2] - 2 * out[i * 4 + 2]) / (h * h);
      // Cards that lie in a stack hold each other straight.
      const gap = (k: number) => (k < 0 || k + 1 >= plan.n ? 1 : clamp((Math.PI - Math.abs(out[k * 4 + 6] - out[k * 4 + 2]) - 0.05) / 0.7));
      out[i * 4 + 3] = clamp(push * -0.0034, -0.34, 0.34) * Math.min(gap(i - 1), gap(i));
    }
    // Bent, a panel is a little shorter: the next one starts where it really ends.
    for (let i = 0; i + 1 < plan.n; i++) {
      const b = out[i * 4 + 3], s = 1 - (b * b) / 24;
      out[i * 4 + 4] = out[i * 4] + s * Math.cos(out[i * 4 + 2]);
      out[i * 4 + 5] = out[i * 4 + 1] + s * Math.sin(out[i * 4 + 2]);
    }
    const v = view(c.lift, at(host.score, 'near', t));
    accordEye(v, plan.tall, aspect, m);
    // The lamp stands to the left of the camera; for the word it goes round to the side, so that every second panel is lit.
    const a = mix(2.28, 2.72, c.lift);
    lamp[0] = Math.cos(a);
    lamp[1] = Math.sin(a);
    lamp[2] = mix(1.15, 1.35, c.lift);
    const half = ((v.far + 1.5) * aspect) / 4.51 + 0.4, back = mix(2.6, 3.4, c.lift);
    patch[0] = -half - v.x * half; patch[1] = -back; patch[2] = half * 2; patch[3] = back + mix(1.9, 2.6, c.lift);
    return c;
  }
  function joints(n: number) {
    for (let i = 0; i < n; i++) {
      const cut = (k: number) => (k < 0 || k + 1 >= n ? 0 : clamp(Math.tan(clamp((pose[k * 4 + 6] - pose[k * 4 + 2]) / 2, -1.5, 1.5)), -1, 1));
      joint[i * 4] = cut(i - 1);
      joint[i * 4 + 1] = -cut(i);
      joint[i * 4 + 2] = i === n - 1 ? n : -1;
      joint[i * 4 + 3] = i === n - 1 ? 1 : 0;
    }
  }

  return {
    layout(changed) {
      const o = host.opts, [word] = halves(o.text);
      const any = (...keys: string[]) => changed.has('*') || keys.some((k) => changed.has(k));
      host.needFont(o.font, `${o.text}${o.items}`);
      host.needFont(accordWeight(o.font, 450), o.items);
      host.needFont(accordWeight(o.font, 600), o.text);
      if (any('size', 'items', 'fold')) {
        plan = planAccord(o.items, o.fold, host.width, host.height);
        sim = null;
      }
      if (any('size', 'items', 'fold', 'text', 'font')) {
        if (letters) gl.deleteTexture(letters.tex);
        const [x, y, w, h] = plan.band;
        const drawn = accordWord(word, o.font, (w * host.width) / (h * host.height), REACH);
        letters = g.texture({ data: drawn.data, width: drawn.width, height: drawn.height, channels: 1 });
        band.set([x, y, 1 / w, 1 / h]);
        accordPose(plan, { pull: plan.n / 2, walk: 0, lift: 1, turn: 180, zig: 1, shut: () => 0, hand: () => 0 }, goal);
        accordEye(plan.whole, plan.tall, host.width / host.height, viewGoal);
      }
      if (any('size', 'items', 'text', 'font', 'paper', 'ink', 'media', ...PICTURES)) {
        setting = accordSetting(plan, o.font, plan.chapters.map((_, k) => has(k)));
        print();
        shown = PICTURES.map((_, k) => (has(k) && k < plan.chapters.length ? plate(k).version : 0));
      }
      return plan.pair ? plan.chapters.length : plan.n / 2;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      // A film in place of a picture changes with every frame.
      const now = PICTURES.map((_, k) => (has(k) && k < plan.chapters.length ? plate(k).version : 0));
      if (now.some((v, k) => v !== shown[k])) { print((k) => k < 4 && now[k] !== shown[k]); shown = now; }

      const { opts: o, width: W } = host, { n } = plan;
      mesh.instances = n;
      sim ??= new Sim(accordHand(n), host.input);
      const pulled = host.input.touches.length ? sim.at(clock) : null;
      const span = SHUTTER;
      const scale = g.canvas.width / W;

      /* How far does anything come while the shutter is open? */
      const reachOf = (a: Float32Array, m: Float32Array, i: number, end: number): [number, number] => {
        const x = a[i * 4] + end * Math.cos(a[i * 4 + 2]), z = a[i * 4 + 1] + end * Math.sin(a[i * 4 + 2]), y = plan.tall;
        const w = Math.max(0.3, m[3] * x + m[7] * y + m[11] * z + m[15]);
        return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * 0.5 * g.canvas.width, ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5 * g.canvas.height];
      };
      stand(t - span / 2, pulled, was, eyeWas);
      stand(t + span / 2, pulled, pose, eye);
      let way = 0;
      for (let i = 0; i < n; i++) for (const e of [0, 1]) {
        const a = reachOf(was, eyeWas, i, e), b = reachOf(pose, eye, i, e);
        if (Math.min(Math.abs(a[0]), Math.abs(b[0])) < g.canvas.width) way = Math.max(way, Math.hypot(a[0] - b[0], a[1] - b[1]));
      }
      const open = still && host.scrolled ? 0 : smooth(0.6 * scale, 2.5 * scale, way);
      const looks = open ? (still ? 16 : 8) : 0;
      const shots = still ? (open ? 14 : 9) : open ? Math.round(clamp(2 + way / (26 * scale), 3, 5) * Math.max(0.6, quality)) : 3;

      const earth = linear(o.ground), ink = linear(o.ink);
      let first = true;
      const before = (i: number) => {
        const at0 = t + (open ? ((i + 0.5) / shots - 0.5) * span * open : 0);
        if (open) {
          if (first) stand(at0 - (span * open) / shots, pulled, was, eyeWas);
          else { was.set(pose); eyeWas.set(eye); }
        }
        if (open || first) {
          stand(at0, pulled, pose, eye);
          joints(n);
          g.begin(shadow, [0, 0, 0, 0]);
          g.blend('add');
          shade.use({ pose, patch_: patch, lamp, tall: plan.tall });
          gl.bindVertexArray(empty);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
          if (!open) { was.set(pose); eyeWas.set(eye); }
        }
        first = false;
      };
      const jog = new Float32Array(16);
      const pageTex = { tex: pages!.tex, width: pages!.width, height: pages!.height };
      film.expose(shots, looks, shots > 1 && open ? (way * open) / shots / 2 : 0, [earth[0], earth[1], earth[2], earth[3]], before, (i) => {
        // Each exposure is shifted within the pixel: that is what smooths the edges.
        const jx = (((i + 0.5) * 0.7548777) % 1 - 0.5) * (2 / g.canvas.width) * 1.1, jy = (((i + 0.5) * 0.5698403) % 1 - 0.5) * (2 / g.canvas.height) * 1.1;
        jog.set(eye);
        for (let k = 0; k < 4; k++) { jog[k * 4] += jx * eye[k * 4 + 3]; jog[k * 4 + 1] += jy * eye[k * 4 + 3]; }
        gl.disable(gl.DEPTH_TEST);
        g.blend('off');
        floor.use({ view: jog, patch_: patch, shade: shadow, ground: earth });
        gl.bindVertexArray(empty);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        card.use({
          pose, was, goal, joint, view: jog, viewWas: eyeWas, viewGoal, tall: plan.tall, frame: open ? [g.canvas.width, g.canvas.height] : [0, 0], band,
          pages: pageTex, letters: letters!, ink: ink.slice(0, 3), plain: linear(o.paper).slice(0, 3), ground: [earth[0], earth[1], earth[2]], lights: [1.2, 0.28, 0.06, 0.1], reach: REACH, lamp,
        });
        g.draw(mesh);
      });
    },
    dispose() {
      film.dispose();
      if (pages) gl.deleteTexture(pages.tex);
      if (letters) gl.deleteTexture(letters.tex);
      gl.deleteVertexArray(empty);
      g.dispose();
    },
  };
}

const spoken = (o: Options) => {
  const [word, line] = halves(o.text);
  return [line, ...accordChapters(o.items).map((c) => [c.title, c.body].filter(Boolean).join('\n')), word].filter(Boolean).join('\n\n');
};

export const accord = define({
  id: 'accord',
  params,
  score: scoreAccord,
  mount,
  media: mediaKit,
  scroll: scrollKit,
  pace: accordPace,
  poster: 0.97,
  ratio: 0.675,
  interactive: 'press',
  touch: 'pan-y',
  settle: 2.6,
  say: spoken,
});
