import type { Session } from '../session';
import { h, spring } from '../lib/dom';
import { choice, key, lamp, notches, repeats } from './controls';
import { icons, playIcon } from './icons';
import { createJog } from './jog';
import { openPage, usable } from './page';
import type { View } from './stage';
import { versusKey } from './versus';
import { FPS, audition, bag, buzz, clock, halt, onTime, openSegment, seek, toFrame } from './util';

const RATES = [0.1, 0.25, 0.5, 1];
const rateText = (r: number) => `${String(r).replace(/^0/, '')}×`;

export interface Commands {
  toggle(): void;
  step(frames: number): void;
  jump(dir: 1 | -1): void;
  seek(t: number): void;
  shuttle(dir: 1 | 0 | -1): void;
}

/** Everything that moves time. The buttons and the keyboard share these. */
export function createCommands(session: Session) {
  const { piece } = session;
  let rate = 1;
  let gear = 0; // J and L presses in a row; negative runs backwards
  let raf = 0;
  const stopBack = () => { cancelAnimationFrame(raf); raf = 0; };
  const replay = audition(session);
  /** Any deliberate move ends the replay of an edit. Looping a segment goes on until it is switched off. */
  const neutral = () => { stopBack(); gear = 0; piece.rate = rate; if (!replay.loop()) replay.cancel(); };
  const cmd: Commands = {
    toggle() {
      const back = !!raf;
      neutral();
      if (piece.playing || back) halt(session);
      else piece.play();
    },
    step(n) {
      neutral();
      if (piece.playing) piece.pause();
      seek(session, (toFrame(piece.time) + n) / FPS);
    },
    jump(dir) {
      neutral();
      const s = piece.score;
      const open = openSegment(session);
      const stops = [0, s.hold, piece.duration, ...(s.marks ?? []).map((m) => m.t), ...(open ? open.keys.map((k) => k.t) : [])]
        .map(toFrame)
        .filter((f) => f >= 0 && f <= toFrame(piece.duration))
        .sort((a, b) => a - b);
      const now = toFrame(piece.time);
      const f = dir > 0 ? stops.find((x) => x > now) : stops.findLast((x) => x < now);
      if (f !== undefined) { seek(session, f / FPS); buzz(12); }
    },
    seek(t) { neutral(); seek(session, t); },
    shuttle(dir) {
      if (!dir) { neutral(); return halt(session); }
      gear = Math.sign(gear) === dir ? dir * Math.min(3, Math.abs(gear) + 1) : dir;
      const speed = 2 ** (Math.abs(gear) - 1);
      stopBack();
      if (dir > 0) { piece.rate = speed; piece.play(); return; }
      // Pieces only run forwards, so backwards is a hand on the wheel.
      piece.pause();
      let t = piece.time;
      let last = performance.now();
      const back = (now: number) => {
        t -= (Math.min(60, now - last) / 1000) * speed;
        last = now;
        seek(session, Math.round(Math.max(0, t) * FPS) / FPS);
        raf = t > 0 ? requestAnimationFrame(back) : 0;
        if (!raf) gear = 0;
      };
      raf = requestAnimationFrame(back);
    },
  };
  return {
    cmd,
    setRate(r: number) { rate = r; gear = 0; piece.rate = r; },
    destroy: stopBack,
  };
}

export function createTransport(session: Session, view: View) {
  const b = bag();
  const { piece } = session;
  const { cmd, setRate, destroy } = createCommands(session);
  b.add(destroy);

  /* ---- keys ---- */
  const glyph = playIcon();
  const morph = spring(0, glyph.set, { stiffness: 520, damping: 27 });
  b.add(morph.stop);
  const play = key(b, '播放', glyph.el, cmd.toggle, 'bn-play');
  const playing = () => {
    const on = piece.playing;
    morph.to(on ? 1 : 0);
    play.setAttribute('aria-label', on ? '暫停' : '播放');
    play.title = on ? '暫停（空白鍵）' : '播放（空白鍵）';
  };
  for (const e of ['play', 'pause', 'end', 'loop'] as const) b.add(piece.on(e, playing));
  playing();

  const undo = key(b, '復原', icons.undo(), () => session.undo());
  const redo = key(b, '重做', icons.redo(), () => session.redo());
  b.add(session.canUndo.watch((v) => { undo.disabled = !v; }), session.canRedo.watch((v) => { redo.disabled = !v; }));

  const forget = key(b, '清除手勢', icons.forget(), () => { piece.clearTake(); taken(); }, 'bn-forget');
  const taken = () => { forget.hidden = !piece.taken; };
  // 'take' is announced a moment before `taken` turns true.
  b.add(piece.on('take', () => queueMicrotask(taken)), piece.on('change', taken));
  taken();

  const onion = key(b, '洋蔥皮', icons.onion(), () => view.onion.set((v) => !v));

  /* ---- time: seconds large, the frame and the full length small beside it ---- */
  const now = h('b');
  const frame = h('span');
  const all = h('span.bn-all');
  const code = h('div.bn-code', { title: `每秒 ${FPS} 格` }, h('div.bn-now', null, now, h('small', null, '秒')), h('div.bn-count', null, frame, all));
  let last = -1;
  const tick = () => {
    const f = toFrame(piece.time);
    if (f === last) return;
    last = f;
    now.textContent = clock(piece.time);
    frame.textContent = `第 ${f} 格`;
  };
  const total = () => { all.textContent = `共 ${clock(piece.duration)} 秒`; };
  b.add(onTime(session, tick), session.version.watch(total));
  tick();

  /* ---- the slot: playback rate, or onion settings while they are what you look at ---- */
  const rate = choice(b, { label: '播放速度', value: 1, items: RATES.map((r) => ({ value: r, face: rateText(r), name: `${r} 倍速` })), change: setRate });
  const turn = key(b, '播放速度', '1×', () => {
    const i = (RATES.indexOf(current) + RATES.length - 1) % RATES.length;
    rate.set(RATES[i]);
    setRate((current = RATES[i]));
    turn.textContent = rateText(current);
  }, 'bn-turn');
  let current = 1;
  const count = notches(b, { label: '前後張數', max: 4, value: view.count(), say: (v) => `${v} 張`, change: (v) => view.count.set(v) });
  const gap = notches(b, { label: '每張間隔', max: 8, value: view.step(), say: (v) => `隔 ${v} 格`, change: (v) => view.step.set(v) });
  const skins = h('div.bn-skins', null, count.el, gap.el);

  const jog = createJog(session, { pitch: 8 });
  b.add(jog.destroy);

  const side = h('div.bn-side', null, rate.el, turn, skins);
  const el = h('div.bn-transport', { role: 'group', 'aria-label': '播放控制' },
    h('div.bn-moves', null,
      key(b, '上一個標記或關鍵影格', icons.backKey(), () => cmd.jump(-1), 'bn-hop'),
      repeats(b, key(b, '退一格', icons.back(), () => cmd.step(-1)), () => cmd.step(-1)),
      play,
      repeats(b, key(b, '進一格', icons.next(), () => cmd.step(1)), () => cmd.step(1)),
      key(b, '下一個標記或關鍵影格', icons.nextKey(), () => cmd.jump(1), 'bn-hop')),
    code, jog.el, side, h('div.bn-looks', null,
    usable(session) ? key(b, session.entry.create.def.scroll ? '放進會捲動的網頁裡看' : '用實際大小操作', session.entry.create.def.scroll ? '捲捲看' : '用用看', () => openPage(session), 'bn-try') : null,
      view.ratioKey, view.guideKey, onion, versusKey(b, session), forget),
    h('div.bn-undo', null, undo, redo));
  b.add(view.onion.watch((on) => { lamp(onion, on); el.classList.toggle('skins', on); }));

  /* ---- keyboard ---- */
  b.on<KeyboardEvent>(window, 'keydown', (e) => {
    const t = e.target as HTMLElement;
    if (e.defaultPrevented || e.altKey || t.closest?.('input, textarea, select, [contenteditable=""], [contenteditable=true]')) return;
    const k = e.key.toLowerCase();
    if (e.metaKey || e.ctrlKey) {
      if (k !== 'z' && k !== 'y') return;
      e.preventDefault();
      if (k === 'y' || e.shiftKey) session.redo(); else session.undo();
      return;
    }
    const n = e.shiftKey ? 10 : 1;
    const acts: Record<string, () => void> = {
      arrowleft: () => cmd.step(-n),
      arrowright: () => cmd.step(n),
      home: () => cmd.seek(0),
      end: () => cmd.seek(piece.duration),
      j: () => { if (!e.repeat) cmd.shuttle(-1); },
      k: () => cmd.shuttle(0),
      l: () => { if (!e.repeat) cmd.shuttle(1); },
      o: () => { if (!e.repeat) view.onion.set((v) => !v); },
      ' ': () => { if (!e.repeat) cmd.toggle(); },
    };
    if (!acts[k]) return;
    // Someone walking the page by keyboard still presses buttons with the space bar.
    if (k === ' ' && t.closest?.('button, a, [role=button]') && t.matches(':focus-visible')) return;
    e.preventDefault();
    acts[k]();
  });
  return { el, destroy: b.empty };
}
