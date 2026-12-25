import {
  Sim, at, clamp, color, define, font, linear, mix, num, sampleKeys, text,
  type Host, type Key, type Renderer, type Score, type Values,
} from '../../core';
import { RING_BELL, RING_DT, ringHands, type RingHands } from './hand';
import { RingPress, type RingFace, type RingPicture } from './paint';
import { RING_MAX, RING_TURN, ringCuts, ringGlyph, ringSteps, type RingCut } from './plan';

/**
 * Ring: one enormous letter, cut into concentric rings around a point that is not its middle, the rings turned out of
 * phase. They are worked like the wheels of a safe: turn, stop, turn back, almost, and home one after the other.
 * The last one is the red one, and it leaves a line where it was cut. Then all rings run at once, in simple ratios, so
 * fast that ink and paper close into full circles: for a moment the letter is a target, and stands perfectly still.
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
  trace: num(0.35, '紅線粗細', { min: 0, max: 1, step: 0.05, hint: '紅環歸位後，沿著切口留下的那條線；0 = 不留' }),
  shutter: num(200, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '拖影的長度，0 = 關閉' }),
};

const RING_STEP = 8.4;   // seconds from one scrambled picture to the next
const RING_REST = 6;      // when the rings pull back to run
const RING_SWAP = 7.38;  // all circles are closed: nobody sees the next word come in
const RING_VOICES = ['heavy', 'middle', 'light', 'red'] as const;

function score(o: Values<typeof params>): Score {
  const n = ringSteps(o.text).length, m = o.mass;
  /** The same phrase for every word, one after the other. */
  const phrase = (keys: Key[]): Key[] => {
    const out: Key[] = [];
    for (let k = 0; k < n; k++) for (const q of keys) if (!k || q.t > 0) out.push({ ...q, t: q.t + k * RING_STEP });
    return out;
  };
  /** Ends at home, stays there, and is out again behind the closed circles. */
  const voice = (keys: Key[]) => phrase([...keys.map((q, i) => (i === keys.length - 1 ? { ...q, e: 'hold' as const } : q)), { t: RING_SWAP, v: 1, e: 'hold' }]);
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
      drain: { label: '紅色退去', count: 1, keys: phrase([{ t: 0, v: 0, e: 'hold' }, { t: 4.66, v: 0, e: [0.7, 0, 0.15, 1] }, { t: 5.3, v: 1, e: 'hold' }, { t: RING_REST + 0.25, v: 1, e: [0.6, 0, 0.3, 1] }, { t: RING_REST + 0.62, v: 0, e: 'hold' }]) },
      late: { label: '慢半拍', unit: '°', count: 1, keys: phrase([{ t: 0, v: 0, e: 'hold' }, { t: 4.42, v: 0, e: [0, 0.6, 0.2, 1] }, { t: 4.54, v: 3, e: 'linear' }, { t: 5.14, v: 2.7, e: [0.7, 0, 0.9, 0.6] }, { t: 5.26, v: 0, e: 'hold' }]) },
      whole: { label: '整體轉動', unit: '°', count: 1, keys: phrase([{ t: 0, v: -1.5, e: 'hold' }, { t: 3.2, v: -1.5, e: [0.4, 0, 0.55, 1] }, { t: RING_REST - 0.1, v: 0, e: 'hold' }, { t: RING_SWAP, v: -1.5, e: 'hold' }]) },
      run: { label: '一起跑', unit: '圈', count: 1, keys: [{ t: 0, v: 0, e: 'hold' }, ...Array.from({ length: n }, (_, k): Key[] => [
        { t: k * RING_STEP + RING_REST, v: k, e: [0.45, 0, 0.35, 1] }, { t: k * RING_STEP + RING_REST + 0.5, v: k - 0.045, e: [0.7, 0, 0.45, 1] }, { t: (k + 1) * RING_STEP - 0.06, v: k + 1, e: 'hold' },
      ]).flat()] },
      close: { label: '拉成圓', each: 0.3, count: 2, keys: phrase([{ t: 0, v: 0, e: 'hold' }, { t: RING_REST + 0.48, v: 0, e: [0.7, 0, 0.5, 1] }, { t: RING_REST + 0.84, v: 1, e: 'hold' }, { t: RING_STEP, v: 0, e: 'hold' }]) },
      thud: { label: '關上的震動', each: 0.035, keys: phrase([{ t: 0, v: 0, e: 'hold' }, { t: RING_REST + 0.98, v: 0, e: [0, 0.5, 0.3, 1] }, { t: RING_REST + 1.05, v: 1, e: [0.4, 0, 0.4, 1] }, { t: RING_REST + 1.18, v: -0.3, e: [0.4, 0, 0.4, 1] }, { t: RING_REST + 1.36, v: 0, e: 'hold' }]) },
      next: { label: '換字', count: 1, keys: [{ t: RING_SWAP - 0.24, v: 0, e: [0.6, 0, 0.2, 1] }, ...Array.from({ length: n }, (_, k): Key[] => [{ t: k * RING_STEP + RING_SWAP + 0.24, v: k + 1, e: 'hold' }, ...(k + 1 < n ? [{ t: (k + 1) * RING_STEP + RING_SWAP - 0.24, v: k + 1, e: [0.6, 0, 0.2, 1] as Key['e'] }] : [])]).flat()] },
      open: { label: '收回來', each: 0.26, count: 2, keys: phrase([{ t: 0, v: 0, e: 'hold' }, { t: RING_STEP - 0.78, v: 0, e: [0.3, 0, 0.2, 1] }, { t: RING_STEP - 0.36, v: 1, e: 'hold' }, { t: RING_STEP, v: 0, e: 'hold' }]) },
    },
    marks: Array.from({ length: n }, (_, k) => k * RING_STEP).flatMap((T) => [{ t: T + 1.6, label: '差一點' }, { t: T + 2.5, label: '第一環到位' }, { t: T + 4.42, label: '紅環到位' }, { t: T + 5.26, label: '慢半拍的那環' }, { t: T + RING_REST + 0.98, label: '變成靶' }]),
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
  const drop = (f: RingFace | null | undefined, all: boolean) => { if (f) { gl.deleteTexture(f.sums.tex); if (all) gl.deleteTexture(f.field.tex); } };

  /* ---- the score, read for one ring ---- */
  interface Click { t: number; ring: number; push: number }
  let clicks: Click[][] = [];
  let starts: number[] = [0];
  let scoreKey = '';
  const readScore = () => {
    const s = host.score;
    const key = JSON.stringify([s.tracks, faces.map((f) => f && [f.cut.away, f.cut.voice, f.cut.turn, f.cut.late, f.cut.red, [...f.cut.edge]]), host.opts.mass, host.opts.kick]);
    if (key === scoreKey) return;
    scoreKey = key;
    sim.forget(0);
    starts = [0];
    for (const k of s.tracks.heavy.keys) if (k.e === 'hold' && k.v === 1 && k.t > 0) starts.push(k.t);
    clicks = faces.map((f, n) => {
      const out: Click[] = [];
      f?.cut.away.forEach((away, ring) => {
        const { keys, each = 0 } = s.tracks[RING_VOICES[f.cut.voice[ring]]];
        keys.forEach((k, i) => {
          if (!i || k.v !== 0 || keys[i - 1].v === 0) return;
          const t = k.t + each * f.cut.turn[ring];
          if (t > starts[n] + 1e-3 && t < (starts[n + 1] ?? 1e9)) out.push({ t, ring, push: -Math.sign(keys[i - 1].v * away) });
        });
      });
      if (f) s.tracks.late.keys.forEach((k, i, keys) => {
        if (i && k.v === 0 && keys[i - 1].v !== 0 && k.t > starts[n] && k.t < (starts[n + 1] ?? 1e9)) out.push({ t: k.t, ring: f.cut.late, push: Math.sign(keys[i - 1].v * (f.cut.away[f.cut.red] || 1)) * 0.7 });
      });
      return out;
    });
  };
  /** Which word is up: they change places behind the closed circles. */
  const stepAt = (t: number) => { let k = 0; while (k + 1 < starts.length && t >= starts[k + 1] - 1e-6) k++; return k; };

  /** Simple ratios, neighbours against each other: after one round of `run` every ring is back where it was. */
  const ratio = (cut: RingCut, ring: number) => (ring % 2 ? 1 : -1) * [1, 2, 3, 2][cut.voice[ring]];
  /** Angle of one ring: the score, plus what the clicks around it do to it. */
  const angle = (step: number, ring: number, t: number) => {
    const f = faces[step % faces.length];
    if (!f) return 0;
    const { cut } = f;
    const { keys, each = 0 } = host.score.tracks[RING_VOICES[cut.voice[ring]]];
    let a = sampleKeys(keys, Math.max(starts[step], t - each * cut.turn[ring])) * cut.away[ring];
    a += at(host.score, 'run', t) * ratio(cut, ring) * Math.PI * 2;
    // The same step at the cut, whatever the size of the ring.
    if (ring === cut.late) a += at(host.score, 'late', t) * Math.min(1, 0.66 / cut.edge[ring + 1]) * RING_RAD * -Math.sign(cut.away[cut.red] || 1);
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
    red: (t) => ({ ring: faces[wordAt(t) % faces.length]?.cut.red ?? 0, drain: at(host.score, 'drain', Math.min(t, last())) }),
    open: (t) => { const q = Math.min(t, last()); return at(host.score, 'close', q, 0) <= 0 && at(host.score, 'close', q, 1) <= 0; },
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

  const now: RingPicture = {
    face: null, centre: [0, 0], edge: new Float32Array(RING_MAX + 1), angle: new Float64Array(RING_MAX), sweep: new Float64Array(RING_MAX),
    run: new Float64Array(RING_MAX), trail: new Float64Array(RING_MAX), red: 0, hot: 1,
  };
  let shown = 0;

  return {
    layout(changed) {
      const o = host.opts, steps = ringSteps(o.text);
      host.needFont(o.font, o.text);
      const short = Math.min(host.width, host.height);
      half = [host.width / short, host.height / short];
      const fresh = ['*', 'size', 'font', 'text', 'cx', 'cy'].some((k) => changed.has(k));
      if (fresh || ['rings', 'uneven', 'seed'].some((k) => changed.has(k))) {
        const was = faces;
        const glyphs = steps.map((said, k) => (fresh ? null : was[k]?.glyph) ?? ringGlyph(said, o.font, half, [o.cx, o.cy], short * 0.85));
        const cuts = ringCuts(glyphs, { rings: o.rings, uneven: o.uneven, cx: o.cx, cy: o.cy, seed: o.seed, half });
        faces = glyphs.map((glyph, k) => {
          const cut = cuts[k];
          if (!glyph || !cut) return null;
          return { glyph, cut, field: (fresh ? null : was[k]?.field) ?? g.texture({ data: glyph.field, width: glyph.width, height: glyph.height, channels: 4 }), sums: press.table(cut.sums, RING_TURN + 1, cut.rows) };
        });
        was.forEach((f) => drop(f, fresh));
      }
      return Math.max(1, faces[0]?.cut.count ?? 1);
    },
    onInput: (t) => sim.forget(t),
    grab: (x, y) => ringUnder(x, y, shown)[0] >= 0,
    draw({ t, clock }) {
      const { opts: o, score: s } = host;
      readScore();
      const open = o.shutter / 360 / 24;
      const hand = host.input.touches.length ? sim.at(clock) : null;
      const mine = hand?.owned ? hand : null;
      const lead = clock - Math.floor(clock / RING_DT + 1e-6) * RING_DT;
      const step = (shown = mine ? wordAt(mine.when) : stepAt(t));
      // In a hand the word stays up, so its slow turn ends where it always ends.
      const whole = at(s, 'whole', mine ? Math.min(clock, last(), (starts[step + 1] ?? 1e9) - 0.02) : t) * RING_RAD;
      now.face = faces[step % faces.length];
      const cut = now.face?.cut;
      if (cut) {
        // While all circles are closed, the cuts of one word glide over to those of the next.
        const glide = mine ? step : at(s, 'next', t), k = Math.floor(glide), from = faces[k % faces.length]?.cut ?? cut, to = faces[(k + 1) % faces.length]?.cut ?? cut, f = glide - k;
        for (const a of [0, 1]) now.centre[a] = mix(from.centre[a], to.centre[a], f);
        for (let i = 0; i <= cut.count; i++) {
          // The last circle shuts and pushes its neighbours outwards, then theirs.
          const push = mine || !i ? 0 : at(s, 'thud', t, Math.abs(i - 0.5 - cut.red) - 0.5) * 0.035 * o.kick * 0.7 ** Math.abs(i - 0.5 - cut.red);
          now.edge[i] = mix(from.edge[i], to.edge[i], f) + push;
        }
        for (let i = 0; i < cut.count; i++) {
          now.trail[i] = -Math.sign(ratio(cut, i));
          now.run[i] = 0;
          if (mine) { now.angle[i] = mine.a[i] + mine.v[i] * lead + whole; now.sweep[i] = Math.abs(mine.v[i]) * open; continue; }
          const b = angle(step, i, Math.max(starts[step], t - open / 2)), c = angle(step, i, t + open / 2);
          const run = clamp(at(s, 'close', t, cut.join[i]) - at(s, 'open', t, cut.join[i]));
          now.run[i] = run;
          now.angle[i] = (open ? (b + c) / 2 : b) + whole;
          // Ink that runs out keeps a sharp edge.
          now.sweep[i] = run > 0 ? Math.min(Math.abs(c - b), 0.05) : Math.abs(c - b);
        }
        now.red = mine ? mine.red : cut.red;
        const line = Math.min(1, (0.03 * o.trace) / (now.edge[now.red + 1] - now.edge[now.red]));
        now.hot = mix(1, line, mine ? mine.drain : at(s, 'drain', t));
      }
      press.draw(now, half, { ink: linear(o.ink), paper: linear(o.paper), accent: linear(o.accent) });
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
