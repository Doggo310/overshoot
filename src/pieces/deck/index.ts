import {
  GL, InputTrack, Sim, at, clamp, color, control, controlParams, curves, define, flag, font, gesture, linear, mix, num, quadVert, text,
  type Host, type Mesh, type Renderer, type Score, type Tex, type Touch, type Uniform, type Values,
} from '../../core';
import { DECK_DT, deckFar, deckHit, deckMotion, deckRest, type DeckState } from './motion';
import { deckClock, deckFigures, deckLabel, deckReadout, deckWide, type DeckRow } from './print';
import { deckCols, deckCut, deckNeedle, deckRows, deckSize, type DeckRecord } from './record';
import { deckArmFrag, deckCopyFrag, deckLabelFrag, deckPlinthFrag, deckSpeckFrag, deckVert, deckVinylFrag } from './shaders';
import { deckCamera, deckLow, deckPick, deckSet, deckStage, type DeckStage } from './stage';

/**
 * Deck: a playback control. The needle's place is the progress, the grooves are the waveform, and the record can be
 * held, turned back and let go. Record and platter are two bodies with a slipping mat between them.
 *
 * With `playing` the deck counts by itself and fires `value` once a second. A tap on the record, or on the button in
 * its middle, starts and stops it: `options.playing` follows, and the element fires `playing`. With real sound the sound leads:
 *   deck.el.addEventListener('playing', (e) => (e.detail ? audio.play() : audio.pause()));
 *   audio.ontimeupdate = () => deck.set({ value: audio.currentTime });
 *   deck.on('value', () => { if (Math.abs(audio.currentTime - deck.value) > 1.5) audio.currentTime = deck.value; });
 */
const params = {
  ...controlParams,
  value: num(444, '播放位置', { min: 0, max: 7200, step: 1, unit: '秒', hint: '從頭算起的秒數，也就是唱針的位置' }),
  duration: num(1090, '總長度', { min: 10, max: 7200, step: 1, unit: '秒' }),
  playing: flag(false, '播放中', { hint: '只在操作模式有作用；點唱片也能切換。關閉時唱臂抬起，圓標轉正停下' }),
  chapters: text('3:42, 7:05, 10:50, 14:31', '曲目起點', { max: 200, hint: '以逗號分隔；每個起點在盤面上是一圈空白' }),
  title: text('SECOND HAND', '標題', { max: 60 }),
  artist: text('Slow Motors', '演出者', { max: 40 }),
  font: font('800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  rpm: num(33.3, '轉速', { min: 16, max: 78, step: 0.1, unit: '轉/分', hint: '播放時轉多快' }),
  gear: num(20, '手轉一圈', { min: 1, max: 120, step: 1, unit: '秒', hint: '用手把唱片轉一圈，前進或倒退幾秒' }),
  weight: num(1, '重量', { min: 0.4, max: 3, step: 0.05, unit: '×', hint: '重的起步慢，放手後滑得遠' }),
  ground: color('#f0240a', '底座顏色'),
  paper: color('#f4f4f2', '圓標顏色'),
  head: color('#f0240a', '唱頭顏色', { hint: '標示目前位置，和黑色盤面要有對比' }),
  peaks: text('', '波形', { hidden: true, max: 20000, hint: '以逗號分隔的音量，從頭到尾；留空時由隨機種子產生' }),
  step: num(1, '刻度', { min: 0.1, max: 60, step: 0.1, unit: '秒', hidden: true, hint: '值與方向鍵每次移動的秒數' }),
};
type DeckOptions = Values<typeof params>;

function score(): Score {
  const land = 0.86, top = 2.45, hold = 5.05, free = 5.72, lift = 6.55, end = 8.1;
  return {
    tracks: {
      crane: { label: '鏡頭升起', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: 1.22, v: 0.02, e: [0.62, 0, 0.12, 1] }, { t: top, v: 1, e: 'hold' }, { t: lift + 0.22, v: 1, e: [0.7, 0, 0.3, 1] }, { t: end, v: 0 },
      ] },
      drift: { label: '鏡頭緩移', count: 1, keys: [{ t: 0, v: -1, e: [0.6, 0, 0.3, 1] }, { t: land + 0.06, v: -0.1, e: 'linear' }, { t: top, v: 0, e: 'linear' }, { t: lift, v: 1, e: curves.swing }, { t: end, v: -1 }] },
      motor: { label: '馬達', count: 1, keys: [{ t: 0, v: 0, e: 'hold' }, { t: 0.12, v: 1, e: 'hold' }, { t: lift + 0.1, v: 0 }] },
      arm: { label: '唱臂抬起', count: 1, keys: [{ t: 0, v: 1, e: 'hold' }, { t: land - 0.38, v: 0, e: 'hold' }, { t: lift, v: 1 }] },
      rake: { label: '低角度燈', count: 1, keys: [{ t: 0, v: 1, e: 'linear' }, { t: 1.2, v: 1, e: 'linear' }, { t: 1.55, v: 0, e: 'hold' }, { t: end - 0.42, v: 0, e: 'linear' }, { t: end, v: 1 }] },
      hand: { label: '手按住', count: 1, keys: [{ t: 3.2, v: 0, e: 'hold' }, { t: 3.2, v: 1, e: 'hold' }, { t: free, v: 0 }] },
    },
    marks: [{ t: land, label: '落針' }, { t: 3.2, label: '按住' }, { t: hold + 0.12, label: '倒轉' }, { t: free, label: '放手' }, { t: lift, label: '抬臂' }],
    hold,
    end,
  };
}
/** A hand that is not seen: it stops the record, holds it, takes it back a quarter turn and lets go. */
function demo(_o: unknown, s: Score): Touch[] {
  const keys = s.tracks.hand.keys, on = keys.find((k) => k.v > 0)?.t ?? 3.2, off = Math.max(s.hold + 0.4, keys[keys.length - 1].t);
  const back = s.hold + 0.12;
  return gesture([
    [on, 0.27, 0.2, true], [back, 0.272, 0.202, true], [Math.min(back + 0.3, off - 0.16), 0.1, 0.5, true], [off - 0.13, 0.1, 0.49, true], [off, 0.15, 0.3, true], [off + 0.001, 0.15, 0.3, false],
  ]);
}

function mount(host: Host<DeckOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const [plinth, grooves, plain, tag, metal, dust] = [deckPlinthFrag, deckVinylFrag(true), deckVinylFrag(false), deckLabelFrag, deckArmFrag, deckSpeckFrag].map((f) => g.program(deckVert, f));
  const copy = g.program(quadVert, deckCopyFrag);
  const small = g.target(4, 4);
  /** A ring on the plate, wide enough for whatever the layer paints there. */
  const ring = (...radii: number[]) => {
    const n = 48, out: number[] = [];
    for (let k = 1; k < radii.length; k++) for (let q = 0; q < n; q++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const w = ((q + b) / n) * Math.PI * 2, r = radii[k - 1 + a];
      out.push(Math.cos(w) * r, Math.sin(w) * r, 0);
    }
    return g.mesh({ place: { size: 3, data: new Float32Array(out) } }, ['place']);
  };
  const tight = [ring(0.98, 1.5, 4, 12), ring(0.325, 1.025), ring(0, 0.352)];
  const loose = [ring(0.8, 1.6, 5, 40), ring(0.27, 1.25), ring(0, 0.46)];
  const everything = g.mesh({ place: { size: 3, data: new Float32Array([-1, -1, 9, 3, -1, 9, -1, 3, 9]) } }, ['place']);
  const sleeve = g.mesh({ place: { size: 3, data: new Float32Array(18 * 3) } }, ['place']);
  /** Around the arm: narrow along the tube, wider at the pivot. */
  const wrap = (n: ReturnType<typeof deckNeedle>, spare: number) => {
    const [x, y] = [-Math.cos(n.turn), -Math.sin(n.turn)], out: number[] = [];
    const at = [[-0.05 * grip, 0.05 * grip], [1.07, 0.05 * grip], [1.08, 0.12], [1.43, 0.12]].map(([a, w]) => [a - (a < 0 ? spare : 0), w + spare]);
    for (let k = 1; k < 4; k++) for (const [e, q] of [[k - 1, -1], [k, -1], [k, 1], [k - 1, -1], [k, 1], [k - 1, 1]]) {
      const [a, w] = at[e];
      out.push(n.x + x * a - y * w * q, n.y + y * a + x * w * q, 0.05);
    }
    sleeve.update('place', new Float32Array(out));
    return sleeve;
  };
  const canvas = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const labelArt = canvas(768, 768);
  let timeArt = canvas(512, 256);
  const make = (repeat: boolean): Tex => {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { tex, width: 1, height: 1 };
  };
  const [groove, label, time] = [make(true), make(false), make(false)];
  const upload = (t: Tex, src: HTMLCanvasElement | Uint8Array) => {
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    if (src instanceof Uint8Array) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, deckCols, deckRows, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
  };

  let record: DeckRecord;
  let stage: DeckStage;
  let sim: Sim<DeckState>;
  let rows: DeckRow[] = [];
  let printed = ['', ''];
  let cap = deckSize.cap, grip = 1; // the parts a finger takes grow where the record is small

  const speed = () => (host.opts.rpm * Math.PI * 2) / 60;
  const fine = () => host.opts.step < 1;
  const view = (t: number, needle: number) => (host.live ? deckCamera(stage, needle, 1, 0) : deckCamera(stage, needle, at(host.score, 'crane', t), at(host.score, 'drift', t)));

  const world = (start: () => DeckState, upright = 0) => {
    const o = host.opts, live = host.live;
    const low = record.radius(o.value);
    const when = (t: number) => (leaving ? t : Math.min(t, host.score.hold)); // a visitor's take stays in the pose
    return deckMotion({
      record, duration: o.duration, speed: speed(), weight: o.weight, gear: o.gear, live, start, upright,
      motor: (t) => at(host.score, 'motor', when(t)) > 0.5,
      raised: (t) => at(host.score, 'arm', when(t)) > 0.5,
      pick: (x, y, t) => deckPick(view(when(t), low), x, y),
      thumb: 23 / stage.scale, cap, grip,
    });
  };
  let upright = 0;
  let leaving = true; // the exit plays, not a visitor's take

  /** The film is wound back from its pose: hand on the record, label upright, the time equal to `value`. */
  function opening(): DeckState {
    const { opts: o, score: s } = host;
    const rest = { ...deckRest(record, o.value, false, speed()), r: record.radius(o.value) };
    const test = new Sim<DeckState>({ ...world(() => ({ ...rest })), every: 600 }, new InputTrack(demo(o, s)));
    const pose = test.at(s.hold);
    const value = o.value - (pose.value - o.value) + 0.3; // in the middle of its second
    upright = -pose.turn;
    return { ...rest, value, r: record.radius(value), turn: upright, park: upright };
  }
  function build(changed: ReadonlySet<string>) {
    const o = host.opts;
    const live = host.live;
    let from: DeckState | null = null;
    if (live && !changed.has('*') && !changed.has('live') && !changed.has('size') && sim) from = carried;
    const start = live ? () => {
      if (!from) return deckRest(record, o.value, o.playing, speed());
      // The same record goes on turning: only what was changed changes.
      const s = { ...from, hand: 0 as const, down: false, owed: 0 };
      if (Math.floor(s.value / o.step + 1e-3) * o.step !== o.value) s.value = o.value;
      s.turn -= Math.PI * 2 * Math.round(s.turn / (Math.PI * 2));
      return { ...s, play: o.playing, park: 0, counts: 0, flight: o.playing && Math.abs(record.radius(s.value) - s.r) > 0.004 };
    } : opening;
    const at0 = start(); // also finds out which angle the film rests at
    sim = new Sim<DeckState>({ ...world(() => ({ ...at0 }), live ? 0 : upright), every: 30 }, host.input);
  }
  let carried: DeckState | null = null;

  /** A tap has started or stopped it: `playing` follows, as `value` does, and the page is told after this frame. */
  const tell = (playing: boolean) => {
    (host.opts as { playing: boolean }).playing = playing;
    queueMicrotask(() => host.root.dispatchEvent(new CustomEvent('playing', { bubbles: true, detail: playing })));
  };
  const lighter = (font: string) => font.replace(/^(?:(?:normal|bold|[1-9]\d\d)\s+)+/, '600 ');

  /** A mouse is told beforehand what can be taken and what is pressed. */
  const hint = (e: PointerEvent) => {
    if (!host.live || !stage || !record || e.buttons) return;
    const r = host.root.getBoundingClientRect(), [x, y] = deckPick(view(0, 0.9), (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    const on = host.opts.disabled ? 0 : deckHit(x, y, carried?.r ?? record.radius(host.opts.value), 12 / stage.scale, grip);
    host.root.style.cursor = !on ? '' : on === 1 && Math.hypot(x, y) < cap * 1.2 ? 'pointer' : 'grab';
  };
  host.root.addEventListener('pointermove', hint);

  return {
    layout(changed) {
      const o = host.opts, any = (...keys: string[]) => changed.has('*') || keys.some((k) => changed.has(k));
      host.needFont(o.font, `${o.title}0123456789:`);
      host.needFont(lighter(o.font), `${o.artist}0123456789:−`);
      if (any('duration', 'chapters', 'peaks', 'seed')) {
        record = deckCut(o.duration, o.chapters, o.peaks, o.seed);
        upload(groove, record.groove());
      }
      if (any('size', 'live', 'font', 'duration', 'step')) {
        stage = deckStage(host.width, host.height, host.live);
        cap = host.live ? clamp(12 / stage.scale, deckSize.cap, 0.12) : deckSize.cap;
        grip = host.live ? clamp(16 / (0.068 * stage.scale), 1, 1.75) : 1;
        const zeros = (text: string) => text.replace(/\d/g, '0');
        const widest = [zeros(deckClock(o.duration, fine(), o.duration)), `−${zeros(deckClock(o.duration, false, o.duration))}`];
        const fonts = [o.font, lighter(o.font)];
        deckSet(stage, deckWide(fonts[0], widest[0]), deckWide(fonts[1], widest[1]), deckFigures(o.font));
        const { box, rest, left, apart } = stage;
        const w = Math.round(clamp(Math.max(box.w, rest.w) * stage.scale * 2, 200, 900));
        const tall = [box, rest].map((b) => Math.round((w * b.h) / b.w) + 4);
        rows = fonts.map((face, k) => ({ font: face, widest: widest[k], left: apart ? !k : left, top: k * (tall[0] + 8), tall: tall[k] }));
        timeArt = canvas(w, tall[0] + tall[1] + 8);
        printed = ['', ''];
      }
      if (any('font', 'title', 'artist', 'duration', 'size', 'live')) {
        // On a small record the length would be too small to read, and the plinth says what is left.
        const small = stage.scale * deckSize.label < 62;
        deckLabel(labelArt, o, small ? '' : deckClock(o.duration, false, o.duration), '#000', cap / deckSize.label);
        upload(label, labelArt);
      }
      if (any('value', 'size', 'live', 'playing', 'score', 'duration', 'chapters', 'peaks', 'rpm', 'weight', 'gear', 'seed')) build(changed);
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    grab(x, y) {
      const c = view(host.live ? 0 : host.score.hold, record.radius(host.opts.value));
      const [px, py] = deckPick(c, x, y);
      return deckHit(px, py, host.live && carried ? carried.r : record.radius(host.opts.value), 23 / stage.scale, grip) > 0;
    },
    value(t) {
      if (!sim || !host.live) return host.opts.value;
      const { step, duration } = host.opts, s = sim.at(t);
      return Number(clamp(Math.floor((s.value + s.owed) / step + 1e-3) * step, 0, duration).toFixed(3));
    },
    running(t) {
      if (!sim || !host.live) return false;
      const s = sim.at(t);
      return s.play || s.flight || Math.abs(s.spin) > 0.03 || Math.abs(s.up - 1) > 0.03;
    },
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s, live } = host;
      if (!live && clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; build(new Set(['value'])); }
      const lead = clock - Math.floor(clock / DECK_DT + 1e-6) * DECK_DT;
      const now = { ...sim.at(clock) };
      if (live) {
        carried = now;
        if (now.play !== o.playing) tell(now.play);
      }
      const open = 0.5 / 24, W = g.canvas.width, H = g.canvas.height;

      /* The time where the needle is; short ways are read off at once. */
      const off = record.time(now.r) - now.value, far = deckFar(o.duration);
      const read = now.hand === 2 ? now.value : now.value + (now.flight || live ? Math.sign(off) * Math.max(0, Math.abs(off) - far) : 0);
      const shown = Math.max(0, live && now.hand !== 2 ? read + now.owed : read);
      const words = [deckClock(shown, fine(), o.duration), `−${deckClock(Math.max(0, Math.floor(o.duration) - Math.floor(shown + 1e-4)), false, o.duration)}`];
      if (words.some((s, k) => s !== printed[k])) {
        words.forEach((s, k) => { if (s !== printed[k]) deckReadout(timeArt, rows[k], s); });
        printed = words;
        upload(time, timeArt);
      }

      const crane = live ? 1 : clamp(at(s, 'crane', t));
      /* Shutter. */
      const [ta, tb] = [t - open / 2, t + open / 2];
      const camA = view(Math.max(0, ta), record.radius(o.value)), camB = view(Math.min(tb, s.end), record.radius(o.value));
      const pace = Math.abs(Math.log(camA.ty / camB.ty)) + Math.hypot(...camA.eye.map((v, i) => v - camB.eye[i])) / Math.max(0.3, camA.focus);
      const armPace = (Math.abs(now.rv) + Math.abs(now.uv) * 0.02) * open * stage.scale;
      const rushing = pace > (still ? 0.004 : 0.02);
      const takes = rushing ? (still ? 24 : quality > 0.75 ? 5 : 4) : 1;
      const armTakes = rushing ? takes : armPace > 1.2 ? Math.round(clamp(armPace, 3, still ? 12 : 6)) : 1;
      const arm = (dt: number) => {
        const r = clamp(now.r + now.rv * dt, 0.2, 1.08), n = deckNeedle(r);
        return [n.x, n.y, n.turn + Math.PI, Math.max(0, now.up + now.uv * dt) * deckSize.lift];
      };
      const spinning = now.spin * open, edge = Math.abs(spinning) * deckSize.label * stage.scale * (W / host.width);
      const taps = rushing ? 1 : Math.round(clamp(edge * 0.8, 1, still ? 12 : 8));

      /* A speck on the groove: thrown up when the needle lands, down again, gone with the record. */
      const speck = (dt: number) => {
        const a = now.landed + dt;
        if (live || clock > s.hold || (now.landed > 3 && clock > 2)) return [0, 0, 0, 0];
        const n = deckNeedle(now.r), flying = now.landed < 3 ? Math.max(0, a) : 0;
        const x = n.x + 0.012 + 0.09 * flying, y = n.y - 0.012 - flying * 0.16;
        return [x, y, 0.0015 + Math.max(0, 0.36 * flying - 0.9 * flying * flying), 0.0006];
      };

      /* Out of service: the colour is gone and the lamp is down. */
      const dull = (css: string, to: number) => { const c = linear(css), m = c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1; return c.slice(0, 3).map((v) => (o.disabled ? mix(m, to, 0.72) : v)); };
      const ground = dull(o.ground, 0.32);
      const light = (css: string) => (o.disabled ? 0.32 : linear(css).slice(0, 3).reduce((q, v, i) => q + v * [0.21, 0.72, 0.07][i], 0));
      const bright = light(o.ground), seat = deckNeedle(now.r);
      const ink = bright > 0.13 ? [0.0035, 0.0035, 0.0035] : [0.9, 0.9, 0.88];
      const mark = bright < 0.3 ? [0.9, 0.9, 0.88] : [0.0035, 0.0035, 0.0035]; // the focus: white wherever white shows
      const band = Math.max(0.018, 3 / stage.scale), gapRing = Math.max(0.022, 4 / stage.scale);
      const { box, rest } = stage, art = timeArt.height;
      // A frame that is all movement needs no fine pixels.
      const rough = rushing && !still, to = rough ? small : null;
      const [w, h] = rough ? [Math.ceil(W * 0.5), Math.ceil(H * 0.5)] : [W, H];
      if (rough) g.resize(small, w, h);
      const shared: Record<string, Uniform> = {
        eyeA: camA.eye, eyeB: camB.eye, rightA: camA.r, rightB: camB.r, upA: camA.u, upB: camB.u, aimA: camA.f, aimB: camB.f,
        lens: [(camA.tx + camB.tx) / 2, (camA.ty + camB.ty) / 2, (camA.ty * 2) / h, (camA.blur + camB.blur) / 2],
        focus: [(camA.focus + camB.focus) / 2, crane],
        disc: [now.turn + now.spin * lead, spinning, taps, 0],
        armA: arm(-open / 2), armB: arm(open / 2), size: [w, h], sink: 0,
        ground, paper: dull(o.paper, 0.5), head: dull(o.head, 0.5), ink, mark,
        box: [box.x, box.y, box.w, box.h], rest: [rest.x, rest.y, rest.w, rest.h],
        rows: [rows[0].top / art, rows[0].tall / art, rows[1].top / art, rows[1].tall / art],
        cap: [cap, clamp(now.press), clamp(now.sign), light(o.head) > 0.13 ? 0 : 1], grip, even: live ? 0.65 : 0, thread: [now.r, Math.atan2(seat.y, seat.x)],
        cue: host.focused ? [1 + gapRing, 1 + gapRing + band, 0, 1] : [1e4, 1e4, live ? 0 : at(s, 'rake', t), 1 - 0.5 * 4 * crane * (1 - crane)],
        speckA: speck(-open / 2), speckB: speck(open / 2),
        zone: [deckSize.inner, deckSize.outer, deckSize.label, 0.045],
        takes, taps: still ? 3 : 2, low: deckLow(record.radius(o.value)), groove, label, time,
      };
      const lay = (program: typeof tag, mesh: Mesh, own: Record<string, Uniform> = {}) => { program.use({ ...shared, ...own }); g.draw(rushing ? everything : mesh); };
      const close = crane < 0.999, hull = close ? loose : tight;
      /** Spare the layers with little in the picture everything outside a box around their corners. */
      const within = (corners: number[][], spare: number, paint: () => void) => {
        let [x0, y0, x1, y1] = [1, 1, -1, -1];
        for (const c of [camA, camB]) for (const p of corners) {
          const d = p.map((v, k) => v - c.eye[k]), dot3 = (a: number[]) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
          const z = dot3(c.f);
          if (z < 0.02) { [x0, y0, x1, y1] = [-1, -1, 1, 1]; break; }
          const x = dot3(c.r) / z / c.tx, y = dot3(c.u) / z / c.ty;
          [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
        }
        const [a, b, e, f] = [(clamp(x0 - spare, -1, 1) + 1) / 2 * w, (clamp(y0 - spare, -1, 1) + 1) / 2 * h, (clamp(x1 + spare, -1, 1) + 1) / 2 * w, (clamp(y1 + spare, -1, 1) + 1) / 2 * h];
        if (e <= a || f <= b) return;
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(Math.floor(a), Math.floor(b), Math.ceil(e - a) + 1, Math.ceil(f - b) + 1);
        paint();
        gl.disable(gl.SCISSOR_TEST);
      };
      g.begin(to, [0, 0, 0, 1]);
      g.blend('off');
      lay(plinth, hull[0], { sink: 0.045 });
      g.blend('over');
      lay(close ? grooves : plain, hull[1]);
      const L = deckSize.label * 1.42;
      within([[-L, -L, 0], [L, -L, 0], [L, L, 0], [-L, L, 0]], 0.06, () => lay(tag, hull[2]));
      const mote = speck(0);
      if (mote[3]) lay(dust, everything);
      const at0 = deckNeedle(clamp(now.r, 0.2, 1.08)), [ax, ay] = [-Math.cos(at0.turn), -Math.sin(at0.turn)];
      const corners = [[-0.04 * grip, 0.05 * grip], [0.16 * grip, 0.05 * grip], [1.05, 0.1], [1.45, 0.1]].flatMap(([a, q]) => [-q, q].flatMap((c) => [-0.05, 0.19].map((z) => [at0.x + ax * a - ay * c, at0.y + ay * a + ax * c, z])));
      within(corners, 0.05 + Math.abs(now.rv) * open, () => lay(metal, close ? everything : wrap(at0, 0.015 + (Math.abs(now.rv) * open) / 2), { takes: armTakes }));
      g.blend('off');
      if (rough) { g.begin(null, null); copy.use({ src: small }); g.draw(); }
    },
    dispose() {
      host.root.removeEventListener('pointermove', hint);
      for (const t of [groove, label, time]) gl.deleteTexture(t.tex);
      g.dispose();
    },
  };
}

const deckSpoken = (v: number) => { const h = Math.floor(v / 3600), m = Math.floor(v / 60) % 60, s = Math.floor(v % 60); return `${h ? `${h} 小時 ` : ''}${m} 分 ${s} 秒`; };

export const deck = define({
  id: 'deck',
  params,
  score,
  mount,
  demo,
  poster: 0.92,
  ratio: 0.82,
  interactive: 'press',
  touch: 'none',
  settle: 2.4,
  control: control<DeckOptions>({
    kind: 'range',
    label: (o) => `播放位置：${[o.title, o.artist].filter(Boolean).join('，')}`,
    range: (o) => ({ min: 0, max: o.duration, step: o.step }),
    spoken: (v, o) => `${deckSpoken(Number(v))}，共 ${deckSpoken(o.duration)}`,
  }),
  say: (o) => `${[o.title, o.artist].filter(Boolean).join('，')}：${deckSpoken(o.value)}，共 ${deckSpoken(o.duration)}`,
});
