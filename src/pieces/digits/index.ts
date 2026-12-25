import {
  GL, Shutter, Sim, at, clamp, color, control, controlParams, define, flag, font, gesture, linear, num, pick, quadVert, rgba, text,
  type CommonOptions, type Host, type Renderer, type Target, type Tex, type Values,
} from '../../core';
import { DIGITS_FACES, DIGITS_HALF, DIGITS_LIGHT, figureStrip, lightTable } from './figures';
import { DIGITS_MAX, DIGITS_PART, DIGITS_PITCH, digitsFrag, digitsLens } from './shader';
import { digitsCalm, digitsCopy, digitsRest, digitsSet, digitsStep, type DigitsRig, type DigitsState } from './works';
import { digitsAxes, digitsPick, digitsPlan, digitsScore, digitsView, filmCode, filmView, frameWhole, liveView, type DigitsFrame, type DigitsPlan } from './staging';

/**
 * Digits: a code field made of steel wheels. Type, paste, or turn a wheel with a finger.
 *
 * `value` is the code as far as it is set, '' to `length` figures. When it is complete, check it and answer:
 *   const code = digits(el, { live: true, length: 6 });
 *   code.on('value', async () => {
 *     if (!code.value) return; // a refusal has emptied it
 *     code.set({ state: 'open' });
 *     if (code.value.length === 6) code.set({ state: await check(code.value) ? 'right' : 'wrong' });
 *   });
 * After 'wrong' the row stands out of line until somebody begins again; with `clear` it goes back to blank, and `value` with it.
 */
const params = {
  value: text('407318', '號碼', { max: 8, hint: '只收數字；還沒填的位數是空白面' }),
  length: num(6, '位數', { min: 4, max: 8, step: 1, unit: '位' }),
  state: pick('open', '驗證結果', { open: '輸入中', wrong: '錯誤', right: '正確' }, { hint: '由網頁設定；錯誤時整排錯位，正確時插銷穿過' }),
  clear: flag(true, '錯誤後清空', { hint: '關閉時保留原本的號碼，讓人只改一位' }),
  ...controlParams,
  label: text('驗證碼', '名稱', { max: 24, hint: '螢幕報讀器唸的名稱' }),
  font: font('700 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  metal: color('#dcdee0', '字輪', { hint: '數字自動取黑或白' }),
  accent: color('#f0240a', '插銷與游標'),
  ground: color('#0a0a0a', '面板', { clear: true, hint: '透明時只留下字輪' }),
  scale: num(1, '字輪大小', { min: 0.8, max: 1.3, step: 0.05, unit: '×', hint: '越大，數字越大，露出的上下鄰面越少' }),
  click: num(0.7, '定位力道', { min: 0, max: 1, hint: '每一格卡住和回彈的程度' }),
};
type Options = Values<typeof params> & CommonOptions;
const ANSWERS = { open: 0, wrong: 1, right: 2 } as const;
const onlyDigits = (s: string, length: number) =>
  s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\D/g, '').slice(0, length);
const lengthOf = (o: { length: number }) => clamp(Math.round(o.length), 4, DIGITS_MAX);

const DT = 1 / 300;

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const film = new Shutter(g);
  const program = g.program(quadVert, digitsFrag);
  const lens = g.program(quadVert, digitsLens);
  const { wide, rows: soft } = DIGITS_LIGHT;
  const lights = g.texture({ data: lightTable(), width: wide, height: soft, channels: 2 }, { repeat: true });
  let scene: Target | null = null;
  let edges: Tex | null = null;
  let sums: Tex | null = null;
  let plan!: DigitsPlan;
  let whole: DigitsFrame | null = null;
  const view = digitsView();
  const from = digitsView();
  const to = digitsView();

  // `touch: 'none'` lets a wheel answer at once; the page still scrolls from anywhere beside the wheels.
  const patch = document.createElement('div');
  patch.style.cssText = 'position:absolute;touch-action:none;cursor:ns-resize;';
  host.root.append(patch);

  const stage = (v: ReturnType<typeof digitsView>, t: number) => {
    const { width: w, height: h, opts: o } = host;
    if (host.live) return liveView(v, plan, w, h);
    const key = [w, h, o.scale, plan.length].join();
    if (whole?.key !== key) whole = frameWhole(plan, w / h, key);
    return filmView(v, plan, whole, host.score, t, w, h);
  };
  const scoreTime = (clock: number) => Math.min(clock, host.opts.exit && !host.input.touches.some((q) => q.x >= -0.5) ? host.score.end : host.score.hold);

  /** The wheel under a point of the stage, or -1. A finger may miss the slot by a little. */
  function wheelAt(x: number, y: number, t: number) {
    stage(view, t);
    const [wx, wy] = digitsPick(view, x, y, host.width / host.height);
    let best = -1;
    for (let i = 0; i < plan.length; i++) {
      const row = plan.rows[plan.row[i]];
      if (Math.abs(wy - row[0]) > plan.slot + 0.12) continue;
      if (wx > plan.x[i] - DIGITS_PART.gap / 2 && wx <= plan.x[i] + DIGITS_PITCH - DIGITS_PART.gap / 2) best = i;
    }
    return best;
  }

  let answerFrom = 0; // the answer before the page changed it
  const rig: DigitsRig = {
    length: 6, way: 1, park: 0, click: 0.7, clear: true, locked: false, seed: 1,
    answer: (t) => (host.live ? ANSWERS[host.opts.state] : Math.round(at(host.score, 'answer', t))),
    thrown: (t, i) => (host.live || t <= host.score.hold ? 0 : at(host.score, 'throw', t, i)),
    astray(t) {
      const { finger } = host.score.tracks;
      return !host.live && t < finger.keys[0].t ? filmCode(onlyDigits(host.opts.value, rig.length), rig.length).wrong : -1;
    },
    hand(t) {
      const q = host.input.at(t);
      // The demo names its wheel instead of pointing at it, so that it finds it at every size: x = -1 - wheel, y in faces.
      if (q.x < -0.5) return { wheel: Math.round(-1 - q.x), at: q.y, down: q.down };
      if (!q.down) return { wheel: -1, at: 0, down: false };
      const s = scoreTime(t);
      const wheel = wheelAt(q.x, q.y, s);
      const faces = digitsPick(view, q.x, q.y, host.width / host.height)[1] / (2 * DIGITS_HALF);
      return { wheel, at: faces, down: true };
    },
    place: (i) => [plan.x[i] + DIGITS_PART.face / 2, plan.rows[plan.row[i]][0] - plan.slot - 0.105],
  };

  /** What the simulation starts from: standing still, or where the last one was when the page changed something. */
  let start: () => DigitsState = () => digitsRest(rig, '', 0);
  let sim: Sim<DigitsState> | null = null;
  let seen = 0;
  const build = () => new Sim<DigitsState>({
    dt: DT, every: 40, init: () => digitsCopy(start()), clone: digitsCopy,
    advance(s, t, input) {
      for (const m of input.sent(t - DT, t)) digitsSet(s, rig, onlyDigits(String(m.value), rig.length));
      digitsStep(s, rig, t, DT);
    },
  }, host.input);

  const u: Record<string, any> = {
    lights, res: [0, 0], jitter: [0, 0], strip: [1, 1], eye: [0, 0, 0],
    wheels: new Float32Array(DIGITS_MAX * 4), rows: new Float32Array(8), bolts: new Float32Array(8), caret: [0, 0, 0, 0], key: [0, 1, 0, 1],
  };
  const glass: Record<string, any> = { res: [0, 0], eye: u.eye, eye0: from.eye, eye1: to.eye, band: [0, 0, 0, 0] };
  const rgb = (css: string) => linear(css).slice(0, 3);
  const luma = (css: string) => { const [r, gr, b] = linear(css); return r * 0.2126 + gr * 0.7152 + b * 0.0722; };

  return {
    layout(changed) {
      const o = host.opts as Options;
      const all = changed.has('*');
      const has = (...k: string[]) => all || k.some((x) => changed.has(x));
      host.needFont(o.font, '0123456789');
      const length = lengthOf(o);
      if (has('font')) {
        const s = figureStrip(o.font, DIGITS_PART.face);
        const { gl } = g;
        if (edges) gl.deleteTexture(edges.tex);
        if (sums) gl.deleteTexture(sums.tex);
        edges = g.texture({ data: s.edge, width: s.width, height: s.height, channels: 1 });
        sums = g.texture({ data: null, width: 1, height: 1, channels: 1 }, { linear: false });
        // Full 32-bit floats, read texel by texel: small differences of large sums.
        gl.bindTexture(gl.TEXTURE_2D, sums.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, s.width, s.height + 1, 0, gl.RED, gl.FLOAT, s.sum);
        u.strip = [s.width, s.height];
        u.edgeMap = edges;
        u.sumMap = sums;
      }
      const was = plan;
      plan = digitsPlan(length, o.scale, host.height > host.width * 1.05);
      rig.length = length;
      rig.way = plan.rows.reduce((w, r) => w + r[2] - r[1] + 0.21, 0);
      rig.park = host.live ? 0.035 : -0.12;
      rig.click = o.click;
      rig.clear = host.live ? o.clear : false;
      rig.locked = o.disabled;
      rig.seed = o.seed;
      if (!has('value', 'state', 'length', 'size', 'scale', 'live', 'click', 'seed', 'exit', 'score', 'take') && sim) return length;
      const value = onlyDigits(o.value, length);
      if (host.live) {
        // Something changed while the wheels were still turning: they go on from where they are.
        const moving = sim && !all && was.length === length && was.lines === plan.lines && !changed.has('live') ? digitsCopy(sim.at(seen)) : null;
        const now = ANSWERS[o.state];
        const rest = digitsRest(rig, value, now);
        if (moving && changed.has('state')) moving.answer = answerFrom;
        if (moving && !changed.has('size')) {
          moving.held = -1;
          digitsSet(moving, rig, value);
          start = () => moving;
        } else start = () => rest;
        answerFrom = now;
        seen = 0;
        sim = build();
        // Phones offer the code from a text message to a field that says what it is for. The core makes the field right after this.
        queueMicrotask(() => { const f = host.root.parentElement?.querySelector('input'); if (f) f.autocomplete = 'one-time-code'; });
      } else {
        const blank = digitsRest(rig, '', 0);
        start = () => blank;
        sim = build();
        if (o.exit && !host.input.touches.some((q) => q.x >= -0.5)) {
          // The film opens on wheels still turning from the end of the last one: find out how they turn there.
          const last = sim.at(host.score.end);
          const open = digitsRest(rig, '', 0);
          for (let i = 0; i < length; i++) {
            const v = last.v[i] || (i % 2 ? 80 : -80);
            const lap = 14 + 3.2 * i + 6 * ((i * 0.618) % 1);
            open.p[i] = last.p[i] - Math.floor(last.p[i] / DIGITS_FACES) * DIGITS_FACES;
            open.v[i] = v;
            let goal = DIGITS_FACES - 1;
            while ((goal - open.p[i]) * Math.sign(v) < lap) goal += DIGITS_FACES * Math.sign(v);
            open.goal[i] = goal;
            open.cap[i] = Math.abs(v);
            open.brake[i] = (v * v) / 2 / Math.max(4, Math.abs(goal - open.p[i]) - 1.5);
          }
          start = () => open;
          sim = build();
        }
      }
      return length;
    },
    onInput: (t) => sim?.forget(t),
    value: (t) => sim!.at(Math.max(0, t)).text,
    running: (t) => { const s = sim!.at(Math.max(0, t)); return s.answer !== ANSWERS[host.opts.state] || !digitsCalm(s, rig); },
    grab(x, y) {
      if (host.opts.disabled) return false;
      return host.live ? wheelAt(x, y, 0) >= 0 : seen < host.score.hold && wheelAt(x, y, Math.min(seen, host.score.hold)) >= 0;
    },
    draw({ t, clock, still, quality }) {
      const o = host.opts as Options;
      const { score, live } = host;
      seen = clock;
      const s = sim!.at(Math.max(0, clock));
      const rest = clock - Math.floor(clock / DT + 1e-6) * DT;
      const open = 1 / 48;
      const n = plan.length;
      for (let i = 0; i < n; i++) {
        const p = s.p[i] + s.v[i] * rest;
        u.wheels.set([plan.x[i], p - Math.floor(p / DIGITS_FACES) * DIGITS_FACES, Math.min(14, Math.abs(s.v[i]) * open), s.ball[i]], i * 4);
      }
      let before = 0;
      plan.rows.forEach((r, k) => {
        u.rows.set([r[0], r[1], r[2], k ? plan.first : 0], k * 4);
        const reach = r[2] - r[1] + 0.21;
        const tip = clamp(s.bolt + s.boltV * rest - before, k ? -0.1 : -9, reach);
        u.bolts.set([r[1] - 0.105 + tip, tip < reach ? s.boltV * open : 0, 0, 0], k * 4);
        before += reach;
      });
      const w = g.canvas.width, h = g.canvas.height;
      const clear = rgba(o.ground)[3] < 0.01;
      const off = o.disabled;
      glass.res[0] = w; glass.res[1] = h;
      u.lines = plan.lines; u.slot = plan.slot; u.plateZ = plan.plateZ;
      u.jog = s.row + s.rowV * rest;
      glass.band = [plan.rows[0][0], plan.rows[plan.lines - 1][0], plan.slot, s.rowV * open];
      u.metal = rgb(o.metal); u.accent = rgb(o.accent); u.ground = clear ? [0, 0, 0] : rgb(o.ground);
      u.inkTint = rgb(luma(o.metal) > 0.16 ? '#050505' : '#f4f4f2');
      u.pale = clear ? 0 : clamp((luma(o.ground) - 0.25) / 0.4);
      u.clearGround = clear ? 1 : 0;
      u.power = off ? 0.36 : 1;
      u.caret = [s.caret + s.caretV * rest, s.caretY, off ? 0 : (host.focused || !live ? 0.27 : 0.12), (host.focused || !live) && !(s.answer === 2 && s.act >= 5) ? 1 : 0];
      u.key[0] = live ? 0 : (at(score, 'light', t) * Math.PI) / 180;
      u.key[1] = live ? 1.05 : 1.3;
      stage(from, Math.max(0, t - open / 2));
      stage(to, t + open / 2);
      const samples = still ? 6 : quality > 0.9 && live ? 3 : 1;
      const depth = live ? 0 : 1;
      glass.sharp = depth ? 0 : 1;
      glass.taps = still ? 14 : quality > 0.85 ? 10 : 5;
      glass.most = still ? 40 : quality > 0.85 ? 24 : 12;
      // A slow machine traces fewer rays while the lens softens the picture anyway.
      const share = still || live || quality > 0.85 ? 1 : 0.8;
      const sw = Math.round(w * share), sh = Math.round(h * share);
      u.res = [sw, sh];
      scene ??= g.target(sw, sh, { float: true });
      g.resize(scene, sw, sh);
      let pass = 0;
      for (let k = 0; k < 3; k++) {
        u.eye[k] = (from.eye[k] + to.eye[k]) / 2;
        view.eye[k] = u.eye[k]; view.look[k] = (from.look[k] + to.look[k]) / 2; view.top[k] = from.top[k];
      }
      u.view3 = glass.view = digitsAxes(view);
      glass.view0 = digitsAxes(from);
      glass.view1 = digitsAxes(to);
      u.fov = glass.fov = from.fov;
      u.focus = (from.focus + to.focus) / 2;
      u.lens = depth * (0.16 - 0.125 * clamp(at(score, 'zoom', t)));
      u.key[2] = live ? 0 : view.look[0] - 0.45 * from.half;
      u.key[3] = live ? plan.wide * 1.6 : from.half * (w / h) * 1.2;
      glass.last = samples > 1 ? 0 : 1;
      const expose = (target: Target | null) => {
        pass++;
        u.jitter[0] = samples > 1 ? ((pass * 0.754877) % 1) - 0.5 : 0;
        u.jitter[1] = samples > 1 ? ((pass * 0.56984) % 1) - 0.5 : 0;
        glass.shift = (pass * 0.618034) % 1;
        g.begin(scene);
        program.use(u);
        g.draw();
        if (depth || s.rowV) {
          const { gl } = g;
          gl.bindTexture(gl.TEXTURE_2D, scene!.tex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
          gl.generateMipmap(gl.TEXTURE_2D);
        }
        g.begin(target);
        glass.scene = scene;
        lens.use(glass);
        g.draw();
      };
      // The blur of motion is in the picture already; several exposures only smooth the edges.
      if (samples > 1) film.expose(t, 180, samples, (_t, target) => expose(target));
      else expose(null);
      patch.style.display = o.interactive && !off ? 'block' : 'none';
      if (live) {
        // Only the wheels swallow a finger.
        const px = host.height / from.half / 2;
        const y = host.height / 2 - (-plan.tall / 2 - from.look[1]) * px;
        patch.style.cssText += `left:${host.width / 2 - (plan.wide / 2) * px}px;top:${y - plan.tall * px}px;width:${plan.wide * px}px;height:${plan.tall * px}px;`;
      } else patch.style.cssText += 'inset:0;';
    },
    dispose: () => g.dispose(),
  };
}

export const digits = define({
  id: 'digits',
  params,
  score: (o) => digitsScore(lengthOf(o)),
  mount,
  poster: 0.93,
  ratio: 1 / 3,
  interactive: 'press',
  touch: 'none',
  settle: 2.6,
  demo(o, score) {
    const { wrong, turn } = filmCode(onlyDigits(o.value, lengthOf(o)), lengthOf(o));
    const [a, b] = score.tracks.finger.keys;
    const x = -1 - wrong;
    return gesture([[a.t, x, 0, true], [b.t, x, turn * b.v, true], [b.t + 0.02, x, turn * b.v, false]]);
  },
  script(o, score) {
    const { slip } = filmCode(onlyDigits(o.value, lengthOf(o)), lengthOf(o));
    return score.tracks.typed.keys.filter((k) => k.v > 0).map((k) => ({ t: k.t, value: slip.slice(0, Math.round(k.v)) }));
  },
  control: control<Options>({
    kind: 'text',
    keys: 'numeric',
    label: (o) => o.label,
    accept: (typed, o) => onlyDigits(typed, lengthOf(o)),
  }),
  say: (o) => `${o.label} ${onlyDigits(o.value, lengthOf(o))}`.trim(),
});
