import {
  Sim, at, clamp, color, define, font, linear, num, sampleKeys, text,
  type Host, type Key, type Renderer, type Score, type Values,
} from '../../core';
import { RING_BELL, RING_DT, ringHands, type RingHands } from './hand';
import { RingPress, type RingFace, type RingPicture } from './paint';
import { RING_MAX, RING_STRIPS, RING_TURN, ringCut, ringGlyph, ringSteps, ringStrips, type RingStrips } from './plan';

/**
 * Ring: one enormous letter, cut into concentric rings around a point that is not its middle, the rings turned out of
 * phase. They are worked like the wheels of a safe: turn, stop, turn back, almost, and home one after the other.
 * The last one is the red one. Then the letter is cut a second time, straight, and drawn out like drawers.
 */
const params = {
  text: text('R', '文字', { max: 40, hint: '一個字最有份量；空格分開的詞會一個接一個上場，最多四個' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  ink: color('#0a0a0a', '字色'),
  paper: color('#f4f4f2', '底色', { clear: true }),
  accent: color('#f0240a', '紅環顏色', { hint: '還沒歸位的最後一環' }),
  rings: num(8, '環數', { min: 4, max: 12, step: 1 }),
  uneven: num(0.8, '粗細差', { min: 0, max: 1.4, step: 0.05, hint: '0 = 每環一樣寬' }),
  cx: num(-0.45, '圓心左右', { min: -0.9, max: 0.9, step: 0.01, hint: '0 = 字的正中間，±1 = 字的邊' }),
  cy: num(0.35, '圓心上下', { min: -0.9, max: 0.9, step: 0.01 }),
  mass: num(0.6, '輕重差', { min: 0, max: 1, step: 0.05, hint: '大：外圈沉、內圈輕快；0：每環一樣' }),
  kick: num(0.6, '咬合力道', { min: 0, max: 1, step: 0.05, hint: '歸位那一下的震動，會傳到隔壁的環' }),
  strips: num(9, '退場條數', { min: 3, max: 14, step: 1, hint: '退場時切成幾條抽屜' }),
  shutter: num(200, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '拖影的長度，0 = 關閉' }),
};

const RING_STEP = 7.4;   // seconds from one scrambled picture to the next
const RING_REST = 6.25;  // when the drawers open
const RING_VOICES = ['heavy', 'middle', 'light', 'red'] as const;

function score(o: Values<typeof params>): Score {
  const n = ringSteps(o.text).length, m = o.mass;
  /** The same phrase for every word, one after the other. */
  const phrase = (keys: Key[]): Key[] => {
    const out: Key[] = [];
    for (let k = 0; k < n; k++) for (const q of keys) if (!k || q.t > 0) out.push({ ...q, t: q.t + k * RING_STEP });
    return out;
  };
  /** Ends at home, stays there, and is out again when the next picture has come in. */
  const voice = (keys: Key[]) => phrase([...keys.map((q, i) => (i === keys.length - 1 ? { ...q, e: 'hold' as const } : q)), { t: RING_STEP, v: 1, e: [0.5, 0, 0.5, 1] }]);
  const drawKeys: Key[] = [];
  for (let k = 0; k < n; k++) {
    const T = k * RING_STEP;
    drawKeys.push({ t: T + RING_REST + 0.42, v: k, e: [0.62, 0, 0.16, 1] }, { t: T + RING_STEP - 0.18, v: k + 1, e: 'hold' });
  }
  return {
    tracks: {
      heavy: { label: '外圈', each: 0.21, count: 3, keys: voice([
        { t: 0.03, v: 1, e: [0.5, 0, 0.6, 1] }, { t: 0.52, v: 1.06, e: [0.6, 0, 0.3, 1] }, { t: 1.42, v: 0.1, e: 'linear' }, { t: 1.62, v: 0.06, e: [0.5, 0, 0.45, 1] },
        { t: 2.06, v: -0.42 + 0.2 * m, e: 'linear' }, { t: 2.2, v: -0.43 + 0.2 * m, e: [0.5, 0, 0.8, 0.6] }, { t: 2.5, v: 0 },
      ]) },
      middle: { label: '中圈', each: 0.15, count: 3, keys: voice([
        { t: 0.03, v: 1, e: [0.4, 0, 0.5, 1] }, { t: 0.36, v: 1.1, e: [0.55, 0, 0.25, 1] }, { t: 1.36, v: -0.09, e: 'linear' }, { t: 1.6, v: -0.05, e: [0.6, 0, 0.3, 1] },
        { t: 2.3, v: 0.95, e: 'linear' }, { t: 2.72, v: 0.98, e: [0.55, 0, 0.8, 0.6] }, { t: 3.2, v: 0 },
      ]) },
      light: { label: '內圈', each: 0.085, count: 3, keys: voice([
        { t: 0.03, v: 1, e: [0.4, 0, 0.4, 1] }, { t: 0.2, v: 1.12, e: [0.6, 0, 0.25, 1] }, { t: 0.78, v: -0.6 - 2.2 * m, e: 'linear' }, { t: 0.88, v: -0.62 - 2.2 * m, e: [0.6, 0, 0.3, 1] },
        { t: 1.44, v: 0.09, e: 'linear' }, { t: 1.6, v: 0.05, e: [0.6, 0, 0.3, 1] }, { t: 2.14, v: 0.8 + 2.2 * m, e: 'linear' }, { t: 2.36, v: 0.84 + 2.2 * m, e: [0.6, 0, 0.8, 0.6] }, { t: 2.86, v: 0 },
      ]) },
      red: { label: '紅環', count: 1, keys: voice([
        { t: 0.03, v: 1, e: [0.4, 0, 0.6, 1] }, { t: 0.95, v: 1.05, e: [0.6, 0, 0.3, 1] }, { t: 1.75, v: 0.52, e: 'linear' }, { t: 2.9, v: 0.62, e: 'linear' }, { t: 3.42, v: 0.66, e: [0.6, 0, 0.25, 1] },
        { t: 3.98, v: -0.27, e: 'linear' }, { t: 4.16, v: -0.275, e: [0.55, 0, 0.8, 0.6] }, { t: 4.42, v: 0 },
      ]) },
      drain: { label: '紅色退去', count: 1, keys: phrase([{ t: 0, v: 0, e: 'hold' }, { t: 4.72, v: 0, e: [0.6, 0, 0.2, 1] }, { t: 5.2, v: 1, e: 'hold' }, { t: RING_STEP, v: 0, e: 'hold' }]) },
whole: { label: '整體轉動', unit: '°', count: 1, keys: phrase([{ t: 0, v: -1.5, e: 'hold' }, { t: 3.2, v: -1.5, e: [0.4, 0, 0.55, 1] }, { t: RING_REST, v: 0, e: 'hold' }, { t: RING_STEP, v: -1.5, e: 'hold' }]) },
      slip: { label: '抽屜鬆動', each: 0.05, count: 2, keys: phrase([
        { t: 0, v: 0, e: 'hold' }, { t: RING_REST, v: 0, e: [0.1, 0.9, 0.2, 1] }, { t: RING_REST + 0.16, v: 1, e: 'linear' }, { t: RING_REST + 0.42, v: 1.12, e: [0.6, 0, 0.2, 1] }, { t: RING_STEP - 0.1, v: 0, e: 'hold' },
      ]) },
      draw: { label: '抽屜抽出', each: 0.18, count: 2, keys: drawKeys },
    },
    marks: Array.from({ length: n }, (_, k) => k * RING_STEP).flatMap((T) => [{ t: T + 1.6, label: '差一點' }, { t: T + 2.5, label: '第一環到位' }, { t: T + 4.42, label: '紅環到位' }, { t: T + RING_REST, label: '切開' }]),
    hold: (n - 1) * RING_STEP + RING_REST - 0.05,
    end: n * RING_STEP,
  };
}

const RING_RAD = Math.PI / 180;

function mount(host: Host<Values<typeof params>>): Renderer {
  const press = new RingPress(host.canvas());
  const { g } = press, { gl } = g;
  let faces: (RingFace | null)[] = [];
  let half: [number, number] = [1, 1];
  let strips: RingStrips = ringStrips(half, 9, 1);
  const drop = (f: RingFace | null | undefined, all: boolean) => { if (f) { gl.deleteTexture(f.sums.tex); if (all) gl.deleteTexture(f.field.tex); } };

  /* ---- the score, read for one ring ---- */
  interface Click { t: number; ring: number; push: number }
  let clicks: Click[][] = [];
  let starts: number[] = [0];
  let scoreKey = '';
  const readScore = () => {
    const s = host.score;
    const key = JSON.stringify([s.tracks, faces.map((f) => f && [f.cut.away, f.cut.voice, f.cut.turn, [...f.cut.edge]]), host.opts.mass, host.opts.kick]);
    if (key === scoreKey) return;
    scoreKey = key;
    sim.forget(0);
    starts = [0];
    for (const k of s.tracks.draw.keys) if (k.v >= starts.length) starts.push(k.t + (s.tracks.draw.each ?? 0));
    clicks = faces.map((f, n) => {
      const out: Click[] = [];
      f?.cut.away.forEach((away, ring) => {
        const { keys, each = 0 } = s.tracks[RING_VOICES[f.cut.voice[ring]]];
        keys.forEach((k, i) => {
          if (!i || k.v !== 0 || keys[i - 1].v === 0) return;
          const t = k.t + each * f.cut.turn[ring];
          if (t > starts[n] && t < (starts[n + 1] ?? 1e9)) out.push({ t, ring, push: -Math.sign(keys[i - 1].v * away) });
        });
      });
      return out;
    });
  };
  /** Which word is up: it counts as up when its last drawer is shut. */
  const stepAt = (t: number) => { let k = 0; while (k + 1 < starts.length && t >= starts[k + 1] - 1e-6) k++; return k; };

  /** Angle of one ring: the score, plus what the clicks around it do to it. */
  const angle = (step: number, ring: number, t: number) => {
    const f = faces[step % faces.length];
    if (!f) return 0;
    const { cut } = f;
    const { keys, each = 0 } = host.score.tracks[RING_VOICES[cut.voice[ring]]];
    let a = sampleKeys(keys, Math.max(starts[step], t - each * cut.turn[ring])) * cut.away[ring];
    const kick = host.opts.kick * RING_RAD;
    for (const c of clicks[step % faces.length]) {
      const dt = t - c.t, far = Math.abs(c.ring - ring);
      if (dt <= 0 || dt > 0.6 || far > 2 || step >= faces.length) continue;
      const size = [3.4, 1.7, 0.6][far] * (1.35 - (0.7 * ring) / Math.max(1, cut.count - 1));
      a += c.push * kick * size * Math.exp(-dt * 17) * Math.sin(dt * RING_BELL * Math.PI * 2);
    }
    return a;
  };

  /* ---- the hand ---- */
  const last = () => host.score.hold;
  const wordAt = (t: number) => stepAt(Math.min(t, last()));
  const sim: Sim<RingHands> = new Sim<RingHands>(ringHands({
    count: (when) => faces[wordAt(when) % faces.length]?.cut.count ?? 0,
    at: (x, y, when) => ringUnder(x, y, wordAt(when)),
    script: (t, out) => {
      const k = wordAt(t), n = faces[k % faces.length]?.cut.count ?? 0;
      for (let i = 0; i < n; i++) out[i] = angle(k, i, Math.min(t, last()));
    },
    red: (t) => ({ ring: faces[wordAt(t) % faces.length]?.cut.red ?? 0, drain: at(host.score, 'drain', Math.min(t, last())), from: 0 }),
    open: (t) => {
      const q = Math.min(t, last()), run = (i: number) => at(host.score, 'draw', q, i) - wordAt(t);
      return run(0) <= 0 && run(1) <= 0;
    },
    mass: () => host.opts.mass,
    kick: () => host.opts.kick,
  }), host.input);
  const ringUnder = (x: number, y: number, step: number): [number, number] => {
    const cut = faces[step % faces.length]?.cut;
    if (!cut) return [-1, 0];
    const dx = (x * 2 - 1) * half[0] - cut.centre[0], dy = (y * 2 - 1) * half[1] - cut.centre[1], r = Math.hypot(dx, dy);
    let i = 0;
    while (i < cut.count - 1 && r > cut.edge[i + 1]) i++;
    return [r > cut.edge[cut.count] * 1.05 ? -1 : i, Math.atan2(dy, dx)];
  };

  const picture = (): RingPicture => ({ face: null, angle: new Float64Array(RING_MAX), sweep: new Float64Array(RING_MAX), red: 0, drain: 0, from: 0.1 });
  const now = picture(), next = picture();
  let shown = 0;
  const pull = new Float64Array(RING_STRIPS * 2);

  return {
    layout(changed) {
      const o = host.opts, steps = ringSteps(o.text);
      host.needFont(o.font, o.text);
      const short = Math.min(host.width, host.height);
      half = [host.width / short, host.height / short];
      const fresh = ['*', 'size', 'font', 'text', 'cx', 'cy'].some((k) => changed.has(k));
      if (fresh || ['rings', 'uneven', 'seed'].some((k) => changed.has(k))) {
        const was = faces;
        faces = steps.map((said, k) => {
          const old = fresh ? null : was[k];
          const glyph = old?.glyph ?? ringGlyph(said, o.font, half, [o.cx, o.cy], short * 0.85);
          if (!glyph) return null;
          const cut = ringCut(glyph, { rings: o.rings, uneven: o.uneven, cx: o.cx, cy: o.cy, seed: o.seed + 9 + k * 7, half });
          return { glyph, cut, field: old?.field ?? g.texture({ data: glyph.field, width: glyph.width, height: glyph.height, channels: 4 }), sums: press.table(cut.sums, RING_TURN + 1, cut.rows) };
        });
        was.forEach((f) => drop(f, fresh));
      }
      strips = ringStrips(half, o.strips, o.seed);
      press.stale();
      return Math.max(1, faces[0]?.cut.count ?? 1);
    },
    onInput: (t) => sim.forget(t),
    grab: (x, y) => ringUnder(x, y, shown)[0] >= 0,
    draw({ t, clock, quality }) {
      const { opts: o, score: s } = host;
      readScore();
      const open = o.shutter / 360 / 24;
      const hand = host.input.touches.length ? sim.at(clock) : null;
      const mine = hand?.owned ? hand : null;
      const lead = clock - Math.floor(clock / RING_DT + 1e-6) * RING_DT;
      const step = (shown = mine ? wordAt(mine.when) : stepAt(t));
      // In a hand the word stays up, so its slow turn ends where it always ends.
      const whole = at(s, 'whole', mine ? Math.min(clock, last(), (starts[step + 1] ?? 1e9) - 0.02) : t) * RING_RAD, first = at(s, 'whole', 0) * RING_RAD;

      now.face = faces[step % faces.length];
      next.face = faces[(step + 1) % faces.length];
      const cut = now.face?.cut, then = next.face?.cut;
      for (let i = 0; cut && i < cut.count; i++) {
        if (mine) { now.angle[i] = mine.a[i] + mine.v[i] * lead + whole; now.sweep[i] = Math.abs(mine.v[i]) * open; continue; }
        const b = angle(step, i, t - open / 2), c = angle(step, i, t + open / 2);
        now.angle[i] = (open ? (b + c) / 2 : b) + whole;
        now.sweep[i] = Math.abs(c - b);
      }
      for (let i = 0; then && i < then.count; i++) next.angle[i] = then.away[i] * sampleKeys(s.tracks[RING_VOICES[then.voice[i]]].keys, 0) + first;
      now.red = mine ? mine.red : cut?.red ?? 0;
      now.drain = mine ? mine.drain : at(s, 'drain', t);
      now.from = mine ? mine.from / (Math.PI * 2) : 0.1;
      next.red = then?.red ?? 0;

      let running = false;
      if (!mine) {
        const shift = (j: number, q: number) => {
          const d = clamp(at(s, 'draw', q, strips.turn[j]) - step, 0, 1);
          return strips.side[j] * (strips.reach * d + at(s, 'slip', q, strips.turn[j]) * strips.give[j] * 0.2);
        };
        for (let j = 0; j < strips.count; j++) {
          const b = shift(j, Math.max(starts[step], t - open / 2)), c = shift(j, t + open / 2);
          pull[j * 2] = (b + c) / 2;
          pull[j * 2 + 1] = Math.abs(c - b);
          if (b || c) running = true;
        }
      }
      press.draw(now, next, half, strips, running ? pull : null, { ink: linear(o.ink), paper: linear(o.paper), accent: linear(o.accent) }, quality, `${step}`);
    },
    dispose() {
      faces.forEach((f) => drop(f, true));
      press.dispose();
    },
  };
}

export const ring = define({
  id: 'ring',
  params,
  score,
  mount,
  poster: 0.66,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 5.2,
  say: (o) => o.text.trim(),
});
