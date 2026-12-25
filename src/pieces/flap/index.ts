import {
  GL, Sim, at, clamp, color, control, controlParams, curves, define, font, graphemes, linear, mix, num, pick, quadVert, smooth, text,
  type CommonOptions, type Host, type Renderer, type Score, type Values,
} from '../../core';
import { FLAP_BLANK, FLAP_BREAK, flapAccept, flapDrums, flapLetters, flapPlace, flapSize, type FlapPlace } from './plan';
import { FLAP_DT, flapAngle, flapWorld, type FlapState } from './drum';
import { FlapType } from './type';
import { flapForm, flapFrag } from './shaders';

/**
 * Flap: a split-flap board. Every cell is a drum with all its leaves; to get from one letter to another it has to turn
 * through the letters between, so near ones arrive early and far ones late: the rhythm is the alphabet's own.
 * Set the value, type on it, or drag a finger across it.
 */
const params = {
  ...controlParams,
  value: text('ALL WAIT\nFOR Z', '文字', { max: 160, multiline: true, hint: '換行或 | 換到下一列；字母表沒有的字會自動加一片' }),
  rows: num(0, '列數', { min: 0, max: 8, step: 1, hint: '0 = 依文字；放進產品時請固定' }),
  cols: num(0, '每列格數', { min: 0, max: 28, step: 1, hint: '0 = 依文字；放不下的字會換列' }),
  align: pick('left', '對齊', { left: '靠左', center: '置中', right: '靠右' }),
  alphabet: text('A–Z 0–9 .:/-', '字母表', { max: 90, hint: '翻牌的順序，也決定誰先到；A–Z 表示範圍' }),
  pace: num(26, '翻動速度', { min: 12, max: 40, step: 1, unit: '片/秒' }),
  mark: pick('auto', '紅色翻牌', { auto: '自動：操作時只在翻動時', cell: '字母表上最遠的一格', row: '最後一列', run: '只在翻動時', none: '不用' }),
  font: font('700 "Helvetica Neue", Helvetica, Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  ink: color('#f4f4f2', '字的顏色'),
  leaf: color('#0c0c0c', '翻牌顏色', { hint: '外框的鋼板跟著它深淺' }),
  accent: color('#f0240a', '強調色', { hint: '紅色翻牌和鍵盤所在的格子' }),
};
type FlapOptions = Values<typeof params>;

/** A film begins with leaves in the air: the drums run this many seconds ahead of the score. */
const FLAP_LEAD = 0.13;

/** How far along the drum a character hangs. Decides who arrives last. */
const flapFar = (o: FlapOptions) => {
  const { latin, han } = flapDrums(flapLetters(o.alphabet), o.value);
  return { size: latin.length, of: (ch: string) => Math.max(latin.indexOf(ch), han.indexOf(ch), 0) };
};

function score(o: FlapOptions & CommonOptions, units: number): Score {
  const far = flapFar(o), all = graphemes(flapAccept(o.value, { ...o, live: false })).map(far.of);
  const run = (n: number) => 0.2 + n / Math.max(o.pace, n / 3.1);
  const top = Math.max(1, ...all), rest = [...all].sort((a, b) => b - a)[1] ?? 0;
  const each = Math.min(0.44, 1.2 / Math.max(1, units)), first = 0.02, quiet = first + each * (Math.max(1, units) - 1) + run(rest) - FLAP_LEAD;
  const last = Math.max(first + 0.3, quiet - run(top) * 0.42), land = Math.max(quiet, last + run(top));
  const slip = land + 0.8, flick = land + 1.8, home = flick + 0.26 + 0.62 * run(far.size), hold = home + 0.2, end = hold + 1.5;
  const out = Math.min(quiet, land - 0.5);
  return {
    tracks: {
      call: { label: '逐列送出', each, keys: [{ t: 0, v: 0, e: 'hold' }, { t: first, v: 1 }] },
      last: { label: '最遠的一格', count: 1, keys: [{ t: 0, v: 0, e: 'hold' }, { t: last, v: 1 }] },
      slip: { label: '少翻一片，補上', count: 1, keys: [{ t: 0, v: 0, e: 'hold' }, { t: slip, v: 1 }] },
      pull: { label: '鏡頭後退', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: first + 0.42, v: 0.035, e: [0.62, 0.02, 0.16, 1] }, { t: out + 0.2, v: 0.985, e: 'linear' }, { t: hold, v: 1.02, e: [0.7, 0, 0.2, 1] }, { t: end - 0.12, v: 0 },
      ] },
      near: { label: '鏡頭靠近那一格', count: 1, keys: [
        { t: flick - 0.3, v: 0, e: [0.6, 0, 0.15, 1] }, { t: flick + 0.75, v: 1, e: 'linear' }, { t: hold, v: 1.05, e: [0.7, 0, 0.2, 1] }, { t: end - 0.12, v: 0 },
      ] },
      lamp: { label: '燈從側光到正光', count: 1, keys: [
        { t: 0, v: 0, e: [0.6, 0, 0.3, 1] }, { t: out, v: 1, e: 'linear' }, { t: hold + 0.1, v: 1, e: [0.6, 0, 0.3, 1] }, { t: end - 0.1, v: 0 },
      ] },
      finger: { label: '撥一下', count: 1, keys: [{ t: flick, v: 0, e: [0.5, 0, 0.7, 0.6] }, { t: flick + 0.26, v: 1, e: 'hold' }, { t: flick + 0.3, v: 0 }] },
      wave: { label: '全部歸零', count: 1, keys: [{ t: hold, v: 0, e: 'linear' }, { t: hold + 0.36, v: 1 }] },
      orbit: { label: '鏡頭側移', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end - 0.1, v: 0 }] },
    },
    marks: [{ t: last, label: '只剩一格' }, { t: land, label: '到齊' }, { t: slip, label: '補一片' }, { t: flick, label: '撥一下' }, { t: hold, label: '歸零' }],
    hold,
    end,
  };
}

interface FlapView { eye: number[]; r: number[]; u: number[]; f: number[]; tan: number; far: number }

function mount(host: Host<FlapOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const board = g.program(quadVert, flapFrag);
  const type = new FlapType(g);
  const cells = { tex: gl.createTexture()!, width: 1, height: 1 };
  let data = new Float32Array(16);

  /* The board: `cols` x `rows` carry the text, the rest of the wall is blank cells around them. */
  let cols = 1, rows = 1, wide = 1, high = 1, left = 0, up = 0, half = 0.7, across = 1;
  const down = flapForm.top + flapForm.foot + flapForm.gapY;
  let macro = [0, 0], star = 0, late = -1, words = '';
  let sim: Sim<FlapState> | null = null, world: ReturnType<typeof flapWorld> | null = null;
  let simKey = '', leaving = true, skip = '';

  /** Red means that something moves. A board at work has nothing red at rest unless the caller wants it. */
  const red = () => (host.opts.mark === 'auto' ? (host.live ? 'run' : 'cell') : host.opts.mark);

  /** Everything a text asks of the board, kept for the last few texts. */
  interface FlapAsk { place: FlapPlace; aim: Int32Array; latin: string[]; han: string[]; far: number }
  const asked = new Map<string, FlapAsk>();
  const ask = (value: string): FlapAsk => {
    let hit = asked.get(value);
    if (hit) return hit;
    const o = host.opts, mark = red(), { latin, han } = flapDrums(flapLetters(o.alphabet), value);
    const place = flapPlace(value, cols, rows, o.align), aim = new Int32Array(wide * high);
    let far = -1, most = 0, foot = -1;
    place.cells.forEach((ch, i) => {
      const n = Math.max(latin.indexOf(ch), han.indexOf(ch));
      if (n > 0 && n >= most) { most = n; far = i; }
      if (n > 0) foot = Math.floor(i / cols);
    });
    place.cells.forEach((ch, i) => {
      const hot = ch !== FLAP_BLANK && ((mark === 'cell' && i === far) || (mark === 'row' && Math.floor(i / cols) === foot));
      aim[seat(i)] = type.id(ch) * 2 + (hot ? 1 : 0);
    });
    if (asked.size > 24) asked.clear();
    asked.set(value, (hit = { place, aim, latin, han, far: far < 0 ? seat(((rows - 1) >> 1) * cols + (cols >> 1)) : seat(far) }));
    return hit;
  };
  /** From a place in the text to a place on the wall. */
  const seat = (i: number) => (up + Math.floor(i / cols)) * wide + left + (i % cols);

  /** Middle of a cell on the wall. */
  const seatAt = (i: number) => [((i % wide) + 0.5 - wide / 2) * across, (high / 2 - Math.floor(i / wide) - 0.5) * down];
  const settings = () => ({ ...host.opts });
  const heard = (t: number): string => {
    const s = host.input.signals;
    for (let i = s.length - 1; i >= 0; i--) if (s[i].t <= t) return String(s[i].value);
    return words;
  };

  function build() {
    const o = host.opts, live = host.live, aspect = host.width / host.height;
    words = flapAccept(o.value, settings());
    half = 0.70;
    const step = () => 2 * (half + flapForm.side) + flapForm.gapX;
    ({ cols, rows } = flapSize(settings(), words, (aspect * down) / step()));
    if (live) half = clamp((((rows * down + 0.36) * aspect - 0.36) / cols - 2 * flapForm.side - flapForm.gapX) / 2, 0.47, 0.74);
    across = step();
    left = up = 0;
    if (!live) {
      // The wall goes on past every edge of the picture.
      const v = frameHeight(aspect);
      left = Math.max(1, Math.ceil(((v * aspect) / across - cols) / 2 + 0.6));
      up = Math.max(1, Math.ceil((v / down - rows) / 2 + 0.6));
    }
    wide = cols + 2 * left; high = rows + 2 * up;
    asked.clear();
    data = new Float32Array(wide * high * 16);
    cells.width = wide * 4; cells.height = high;
    gl.bindTexture(gl.TEXTURE_2D, cells.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, cells.width, high, 0, gl.RGBA, gl.FLOAT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    const a = ask(words);
    star = a.far;
    // The one before the last cell stops a leaf short, and is put right when everybody has arrived.
    late = -1;
    for (let i = (Math.floor(star / wide) - up) * cols + (star % wide) - left - 1; i >= 0 && late < 0; i--) if (a.place.cells[i] !== FLAP_BLANK) late = seat(i);
    // The camera begins in the first row, on the two neighbours that have the longest way to go.
    const n = (i: number) => Math.max(a.latin.indexOf(a.place.cells[i]), a.han.indexOf(a.place.cells[i]), 0);
    let best = -1, pair = Math.max(0, (cols >> 1) - 1);
    for (let i = 0; i < cols - 1; i++) { const way = Math.min(n(i), n(i + 1)) + 0.3 * Math.abs(n(i) - n(i + 1)); if (way > best) { best = way; pair = i; } }
    macro = [((pair % cols) + 1 - cols / 2) * across, (rows / 2 - Math.floor(pair / cols) - 0.5) * down];
    simKey = ''; skip = '';
  }
  const frameHeight = (aspect: number) => (host.live ? Math.max(rows * down + 0.36, (cols * across + 0.36) / aspect) : Math.max(rows * down + 1.15, (cols * across + 1.1) / aspect));

  /* ---- camera ---- */
  const view = (t: number): FlapView => {
    const aspect = host.width / host.height, whole = frameHeight(aspect);
    let cx = 0, cy = 0, tall = whole, yaw = 0, pitch = 0, tan = 0.07;
    if (!host.live) {
      const s = host.score, p = at(s, 'pull', t), k = 1 - clamp(p), w = at(s, 'orbit', t);
      const aim = seatAt(star), close = at(s, 'near', t);
      const near = Math.min(2.55, (3.3 * across) / aspect + 0.9);
      tall = whole * (near / whole) ** (1 - p);
      // Moving out along the line of sight: the place slides as the picture grows.
      const share = (tall - near) / Math.max(whole - near, 0.001);
      cx = mix(macro[0], 0, share); cy = mix(macro[1] + 0.02, 0, share);
      cx += (aim[0] - cx) * 0.62 * close; cy += (aim[1] - cy) * 0.75 * close; tall *= 1 - 0.36 * close * clamp(p);
      yaw = mix(-0.09 + 0.12 * w, 0.52 + 0.06 * w, k * k * (3 - 2 * k));
      pitch = mix(0.03, 0.42, k * k * (3 - 2 * k));
      tan = 0.2;
    }
    const far = tall / 2 / tan, cp = Math.cos(pitch), sp = Math.sin(pitch), cw = Math.cos(yaw), sw = Math.sin(yaw);
    const f = [-sw * cp, sp, -cw * cp];
    return { eye: [cx - f[0] * far, cy - f[1] * far, -f[2] * far], f, r: [cw, 0, -sw], u: [sw * sp, cp, cw * sp], tan, far };
  };
  const spot = (x: number, y: number, t: number) => {
    const v = view(host.live ? 0 : Math.min(t, host.score.hold)), a = (x * 2 - 1) * v.tan * (host.width / host.height), b = (1 - y * 2) * v.tan;
    const d = [0, 1, 2].map((i) => v.f[i] + v.r[i] * a + v.u[i] * b), k = (flapForm.mask - v.eye[2]) / d[2];
    const px = v.eye[0] + d[0] * k + (wide * across) / 2, py = (high * down) / 2 - v.eye[1] - d[1] * k;
    const c = Math.floor(px / across), r = Math.floor(py / down);
    return { cell: c >= 0 && r >= 0 && c < wide && r < high ? r * wide + c : -1, x: px, y: flapForm.top + flapForm.gapY / 2 - (py - r * down), row: r, col: c };
  };

  /* ---- the drums ---- */
  function wake() {
    const o = host.opts, s = host.score, live = host.live;
    const key = JSON.stringify([o.pace, o.seed, live, leaving, live ? 0 : s.tracks, s.hold]);
    if (key === simKey) return;
    simKey = key;
    /** In the film the text comes in portions: '#2' = two rows without the last cell, '#2!' with it, '#2!+' with every leaf in its place. */
    const real = (value: string) => (live ? value : words);
    /** The last wave runs inwards and closes where the film began. 0 = first, 1 = last. */
    const turn = Float32Array.from({ length: wide * high }, (_, i) => Math.hypot(seatAt(i)[0] - macro[0], seatAt(i)[1] - macro[1]));
    const rim = Math.max(...turn), core = Math.min(...turn), lead = live ? 0 : FLAP_LEAD;
    turn.forEach((v, i) => { turn[i] = (rim - v) / Math.max(rim - core, 1); });
    world = flapWorld({
      count: wide * high, speed: o.pace, fall: 0.086, seed: o.seed, spot, lead,
      start: () => (live ? words : '#0'),
      aim(value) {
        const full = ask(real(value)).aim;
        if (live) return full;
        const n = parseInt(value.slice(1), 10), last = value.includes('!');
        const { latin, han } = ask(words), short = (c: number) => {
          const ch = type.char(c >> 1), list = latin.includes(ch) ? latin : han, k = list.indexOf(ch);
          return k > 1 ? type.id(list[k - 1]) * 2 + (c & 1) : c;
        };
        return full.map((c, i) => (i === star ? (last ? c : 0) : Math.floor(i / wide) - up >= n ? 0 : i === late && !value.includes('+') ? short(c) : c));
      },
      run(from, to, value, cell, round) {
        const { latin, han, far } = ask(real(value)), a = type.char(from >> 1), b = type.char(to >> 1);
        if (from === to && !round) return [];
        if (a === b && !round) return [to]; // the same letter in the other colour hangs right beside it
        const list = b === FLAP_BLANK ? (han.includes(a) && a !== b ? han : latin) : latin.includes(b) ? latin : han;
        const n = list.length, i0 = Math.max(0, list.indexOf(a)), i1 = Math.max(0, list.indexOf(b));
        const steps = ((i1 - i0 + n - 1) % n) + 1, out: number[] = [];
        const hot = (to & 1) || (to === 0 && from & 1) || (red() === 'run' && (cell === far || (round && live))) ? 1 : 0;
        for (let k = 1; k <= steps; k++) out.push(k === steps ? to : type.id(list[(i0 + k) % n]) * 2 + hot);
        return out;
      },
      told(t, state, set, home) {
        if (live) { for (const q of host.input.sent(t - FLAP_DT, t)) set(String(q.value)); return; }
        let n = 0;
        while (n < rows && at(s, 'call', t, n) >= 0.5) n++;
        const now = t - lead, token = `#${n}${at(s, 'last', now) >= 0.5 ? '!' : ''}${at(s, 'slip', now) >= 0.5 ? '+' : ''}`;
        const wave = leaving ? at(s, 'wave', now) : 0;
        if (wave <= 0) { if (token !== state.text) set(token); return; }
        state.rush = 1.62;
        const was = at(s, 'wave', now - FLAP_DT);
        turn.forEach((v, i) => { if (v <= wave && (v > was || was <= 0)) home(i); });
      },
      finger: (t) => { const p = live ? 0 : at(s, 'finger', t); return p > 0 ? { cell: star, pull: p } : null; },
    });
    sim = new Sim<FlapState>({ dt: FLAP_DT, every: 60, ...world }, host.input);
  }

  /** Drums to numbers the shader understands: what stands, and up to three leaves on their way, youngest first. */
  let active = false;
  function pose(state: FlapState, t0: number, t1: number, open: number): string {
    active = false;
    let sign = '';
    state.drums.forEach((d, i) => {
      const k = i * 16, turn = d.at - Math.floor(d.at);
      let n = 0, under = d.gone;
      data.fill(-1, k + 4, k + 16);
      const leaf = (front: number, back: number, a0: number, a1: number) => { active = true; const p = k + 4 + 4 * n++; data[p] = front; data[p + 1] = back; data[p + 2] = a0; data[p + 3] = a1; };
      let top = d.path[d.gone];
      if (d.lift > 0.004) {
        const next = d.path[d.gone + 1] ?? world!.after(d.path[d.gone], state.text, i);
        const swing = d.dl * open * 0.5;
        leaf(top, next, clamp(d.lift - swing, 0.001, 1.6), clamp(d.lift + swing, 0.002, 1.6));
        top = next;
      }
      ([[d.a, d.da], [d.b, d.db], [d.c, d.dc]] as const).forEach(([at_, time], j) => {
        const from = d.gone - 1 - j;
        if (from < 0 || n > 2) return;
        const a0 = flapAngle((t0 - at_) / time), a1 = flapAngle((t1 - at_) / time);
        if (Math.min(a0, a1) >= Math.PI - 1e-4) return;
        under = from;
        leaf(d.path[from], d.path[from + 1], Math.min(a0, a1), Math.max(a0, a1));
      });
      data[k] = top; data[k + 1] = d.path[under]; data[k + 2] = turn; data[k + 3] = smooth(0.25, 0.8, d.v * open);
      if (host.live) sign += `${top} ${d.path[under]} ${turn.toFixed(3)} ${n ? data.slice(k + 4, k + 4 + 4 * n).join() : ''};`;
    });
    return sign;
  }

  /* ---- the keyboard ---- */
  const parent = host.root.parentElement!;
  const field = () => (host.live ? parent.querySelector('input') : null);
  /** The cell a position in the string belongs to. */
  const cellOf = (value: string, i: number): [number, number] => {
    const { seats } = ask(value).place, here = seats.find((q) => q.from <= i && i < q.to);
    if (here) return [here.col, here.row];
    const before = value[i - 1] === FLAP_BREAK ? undefined : [...seats].reverse().find((q) => q.to <= i);
    if (before) return [Math.min(cols - 1, before.col + 1), before.row];
    const row = Math.min(rows - 1, flapPlace(`${value.slice(0, i)}X`, cols, 99, 'left').seats.pop()!.row), a = host.opts.align;
    return [a === 'left' ? 0 : a === 'right' ? cols - 1 : cols >> 1, row];
  };
  /** On a board a letter takes the place of the one that is there. */
  const overtype = (e: Event) => {
    const f = field(), i = e as InputEvent;
    if (!f || e.target !== f || i.inputType !== 'insertText' || f.selectionStart !== f.selectionEnd) return;
    const c = f.selectionStart ?? 0, next = graphemes(f.value.slice(c))[0];
    if (next && next !== FLAP_BREAK) f.setSelectionRange(c, c + next.length);
  };
  let pressed = [0, 0];
  const down_ = (e: PointerEvent) => { pressed = [e.clientX, e.clientY]; };
  /** A tap puts the keyboard into the cell under the finger. */
  const tapped = (e: PointerEvent) => {
    if (!host.live || Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) > 8) return;
    const r = parent.getBoundingClientRect(), p = spot((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, 0);
    setTimeout(() => {
      const f = field();
      if (!f || document.activeElement !== f) return;
      const { seats } = ask(f.value).place, row = clamp(p.row, 0, rows - 1), line = seats.filter((q) => q.row === row);
      const hit = line.find((q) => q.col >= p.col), end = line.length ? line[line.length - 1].to : f.value.length;
      const c = hit ? hit.from : end;
      f.setSelectionRange(c, c);
      host.invalidate();
    }, 0);
  };
  const moved = () => { if (host.live && host.focused) host.invalidate(); };
  parent.addEventListener('beforeinput', overtype, true);
  parent.addEventListener('pointerdown', down_);
  parent.addEventListener('pointerup', tapped);
  document.addEventListener('selectionchange', moved);

  const print = (again: boolean) => {
    const o = host.opts, fresh = type.fresh;
    if (fresh.trim()) host.needFont(o.font, fresh);
    const near = host.live ? frameHeight(host.width / host.height) : 2.55;
    type.print(o.font, ((2 * host.height * Math.min(2, window.devicePixelRatio || 1)) / near) * (host.live ? 1.1 : 0.85), half, again);
  };

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, `H${o.value}${o.alphabet}`);
      if (['*', 'size', 'value', 'rows', 'cols', 'align', 'alphabet', 'mark', 'live'].some((k) => changed.has(k))) build();
      const { latin, han } = ask(words);
      latin.forEach((c) => type.id(c)); han.length > 1 && han.forEach((c) => type.id(c));
      print(changed.has('font') || changed.has('*'));
      skip = '';
      return rows;
    },
    onInput: (t) => sim?.forget(host.live ? t : t + FLAP_LEAD),
    grab: (x, y) => !host.live || spot(x, y, 0).cell >= 0,
    value: heard,
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s, live } = host;
      if (!live && clock > s.hold && leaving !== (t === clock)) leaving = t === clock;
      wake();
      const now = live ? clock : clock + FLAP_LEAD, state = sim!.at(now), open = 0.4 / 24;
      const sign = pose(state, now - open / 2, now + open / 2, open);
      const f = live && host.focused ? field() : null;
      let caret = [0, 0, -1, 0];
      if (f) {
        const v = heard(clock), a = f.selectionStart ?? v.length, b = f.selectionEnd ?? a;
        const [c0, r0] = cellOf(v, a), [c1, r1] = b > a ? cellOf(v, b - 1) : [c0, r0];
        caret = r1 === r0 ? [c0, r0, c1, 1] : [0, r0, cols - 1, r1 - r0 + 1];
      }
      print(false);
      const W = g.canvas.width, H = g.canvas.height;
      if (live && !still) {
        const same = `${sign}${caret}${W}${H}${o.disabled}`;
        if (same === skip) return; // the drums stand, only the clock is running
        skip = same;
      } else skip = '';
      gl.bindTexture(gl.TEXTURE_2D, cells.tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, wide * 4, high, gl.RGBA, gl.FLOAT, data);

      const cam = view(t), l = live ? 1 : at(s, 'lamp', t), k = 1 - clamp(live ? 1 : at(s, 'pull', t));
      const from = mix(0.10, 0.30, l), to = mix(0.72, 1.08, l), base = Math.cos(from) - Math.cos(to);
      const tone = linear(o.leaf).slice(0, 3), blackness = 1 - Math.max(...tone);
      const reach = Math.max(cols * across, 6);
      g.begin(null);
      g.blend('off');
      board.use({
        cells, type: type.tex, grid: [wide, high, (-wide * across) / 2, (high * down) / 2],
        room: [half, across, down, type.tex.height / 2],
        eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f,
        lens: [(cam.tan * W) / H, cam.tan, (2 * cam.tan) / H, 0.010 * k * k], focus: cam.far, samples: still ? 6 : 2, busy: active ? (still ? 3 : 2) : 0,
        lamp: [from, to, mix(0.80, 0.98, l) / base, mix(0.34, 0.42, l)],
        pool: live ? [0, 0, 0.02, 0.02] : [mix(macro[0] - 0.8, -0.12 * reach, l), mix(macro[1] + 0.9, 0.35 * down, l), mix(0.30, 0.86 / reach, l), mix(0.22, Math.min(0.13, 0.95 / (rows * down)), l)],
        flag: live ? [1, 0, 1e3, 1] : [0.94, -0.34, mix(-4 * k, 0, l) + (cols * across) / 2 + 0.55 * down + mix(0.9, -0.3, at(s, 'orbit', t)) + 12 * k, 0.55],
        ink: linear(o.ink).slice(0, 3), leaf: tone, accent: linear(o.accent).slice(0, 3),
        steel: tone.map((c) => c * 0.62 + 0.012 * blackness), off: o.disabled ? 1 : 0, look: [live ? 0.019 : mix(0.045, 0.028, l), mix(0.10, 0.07, l), 0.012],
        caret, ring: linear(caret[3] === 1 && state.drums[caret[1] * wide + caret[0]]?.path.slice(-1)[0] & 1 ? o.ink : o.accent).slice(0, 3),
      });
      g.draw();
    },
    dispose() {
      parent.removeEventListener('beforeinput', overtype, true);
      parent.removeEventListener('pointerdown', down_);
      parent.removeEventListener('pointerup', tapped);
      document.removeEventListener('selectionchange', moved);
      gl.deleteTexture(cells.tex);
      type.dispose();
      g.dispose();
    },
  };
}

export const flap = define({
  id: 'flap',
  params,
  score,
  mount,
  poster: 0.6,
  ratio: 0.4,
  interactive: 'press',
  touch: 'pan-y',
  settle: 4.2,
  control: control<FlapOptions & CommonOptions>({
    kind: 'text',
    label: () => '翻牌顯示器',
    accept: (typed, o) => flapAccept(typed, o),
  }),
  say: (o) => `翻牌顯示器：${o.value.replace(/\s*[\n|]\s*/g, '，').trim()}`,
});
