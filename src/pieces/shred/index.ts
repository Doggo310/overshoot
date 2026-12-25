import {
  GL, Sim, at, clamp, color, control, controlParams, define, flag, font, linear, mix, num, quadVert, text,
  type Host, type Mesh, type Renderer, type Score, type Signal, type Tex, type Touch, type Values,
} from '../../core';
import { SHRED_DT, SHRED_HEAL, SHRED_LINKS, shredMachine, type ShredState, type ShredStrips } from './machine';
import { shredPlan, shredPrint, type ShredPlan } from './plan';
import { shredBlurFrag, shredSheetFrag, shredSheetVert, shredStripFrag, shredStripSlots, shredStripVert, shredWallFrag } from './shaders';

/**
 * Shred: a button for things that cannot be undone. Its label is printed on a sheet of heavy paper that stands on a bar with
 * a slit. While it is held, the sheet goes in and the bar climbs to meet it, and the strips hang where the sheet was. Let go
 * and every strip runs back up and clicks into its place: the sheet is whole. Hold to the end and it is gone.
 */
const shredParams = {
  ...controlParams,
  value: flag(false, '已確認', { hint: '整張紙切完才會變成是；設回否，會落下一張新的紙' }),
  text: text('DELETE', '紙上的字', { max: 40 }),
  item: text('2,481 PHOTOS', '要刪的東西', { max: 60, hint: '印在同一張紙上，讓人按之前知道會刪掉什麼；可以留空' }),
  cue: text('HOLD', '按住的提示', { max: 24, hint: '印在箭頭旁邊；留空就不印' }),
  done: text('GONE', '切完後的字', { max: 40, hint: '印在紙後面，紙條落下就露出來' }),
  font: font('900 Impact, "Arial Narrow", "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  hold: num(1.8, '要按多久', { min: 0.6, max: 3, step: 0.1, unit: '秒', hint: '從按下到最後一刀' }),
  wait: num(0, '放手後停多久', { min: 0, max: 1.5, step: 0.1, unit: '秒', hint: '這段時間內再按會接著切；之後紙條退回去' }),
  strips: num(40, '紙條數', { min: 8, max: 72, step: 1, unit: '條' }),
  curl: num(0.6, '捲曲', { min: 0, max: 1, hint: '低：直直垂下；高：往外捲、互相翻轉' }),
  paper: color('#f0240a', '紙的顏色'),
  ink: color('#f4f4f2', '印字顏色'),
  mark: color('#0a0a0a', '切刀與完成字的顏色'),
  ground: color('#f4f4f2', '底色', { clear: true, hint: '設成透明時影子會留著' }),
};
type ShredOptions = Values<typeof shredParams>;

/** Seconds of open shutter. */
const SHUTTER = 0.5 / 24;
const ROWS = SHRED_LINKS + 2;

/** Low-discrepancy offsets inside a pixel, so that samples add up to smooth edges. */
const shredDrift = (i: number): [number, number] => [((i * 0.7548776662) % 1) - 0.5, ((i * 0.569840291 + 0.5) % 1) - 0.5];

function shredMount(host: Host<ShredOptions>): Renderer {
  const g = new GL(host.canvas(), { antialias: false });
  const { gl } = g;
  const sheet = g.program(shredSheetVert, shredSheetFrag);
  const strip = g.program(shredStripVert, shredStripFrag);
  const blur = g.program(quadVert, shredBlurFrag);
  const wall = g.program(quadVert, shredWallFrag);
  const scene = g.target(4, 4, { float: true, depth: true });
  const dark = g.target(4, 4), dark2 = g.target(4, 4);

  /* a fine grid: the sheet above the slit */
  const cols = 16, rows = 20, grid = new Float32Array((cols + 1) * (rows + 1) * 2), cells = new Uint16Array(cols * rows * 6);
  for (let j = 0, q = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { grid[q++] = i / cols; grid[q++] = j / rows; }
  for (let j = 0, q = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + cols + 1;
    cells.set([a, a + 1, b, b, a + 1, b + 1], q); q += 6;
  }
  const plate = g.mesh({ corner: { size: 2, data: grid } }, ['corner'], cells);

  let plan: ShredPlan | null = null;
  let sim: Sim<ShredState> | null = null;
  let print: Tex | null = null, after: Tex | null = null;
  let count = 0;
  let band: Mesh | null = null;
  let pos = new Float32Array(0), vel = pos, along = pos, mat = pos, way = pos;
  const sheetOf = document.createElement('canvas');

  /* A long press must not mark text or open a menu. */
  const outer = host.root.parentElement ?? host.root;
  const quiet = (e: Event) => { if (host.live) e.preventDefault(); };
  outer.addEventListener('contextmenu', quiet);
  for (const name of ['-webkit-user-select', 'user-select', '-webkit-touch-callout']) outer.style.setProperty(name, 'none');

  const strips = (n: number) => {
    if (n === count && band) return;
    count = n;
    band?.dispose();
    const verts = n * ROWS * 2;
    pos = new Float32Array(verts * 3); vel = new Float32Array(verts * 3); along = new Float32Array(verts * 3); mat = new Float32Array(verts * 4); way = new Float32Array(verts * 3);
    const index = new Uint16Array(n * (ROWS - 1) * 6);
    for (let i = 0, q = 0; i < n; i++) for (let k = 0; k < ROWS - 1; k++) {
      const a = (i * ROWS + k) * 2;
      index.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], q); q += 6;
    }
    band = g.mesh({ pos: { size: 3, data: pos }, vel: { size: 3, data: vel }, along: { size: 3, data: along }, mat: { size: 4, data: mat }, way: { size: 3, data: way } }, shredStripSlots, index);
  };

  /** One strip on its way: place, speed, how far along the sheet and how fast, twist and its speed. */
  const spine = new Float32Array(ROWS * 10);
  /** Turn a row of strips into ribbons. `fed` of each is out, coming at `speed`. */
  function weave(s: ShredStrips, fed: number, speed: number, free: boolean) {
    const n = count, wide = plan!.wide / plan!.high, half = wide / n / 2, L = SHRED_LINKS + 1;
    let v = 0;
    for (let i = 0; i < n; i++) {
      const o = i * L, x0 = (i + 0.5) * half * 2 - wide / 2;
      const pinned = !free || s.pin[i] > 0;
      let top = SHRED_LINKS;
      if (pinned) while (top >= 0 && fed - top / SHRED_LINKS <= 1e-6) top--;
      // From the slit down to the end; links that are still inside collapse into the end.
      for (let r = 0; r < ROWS; r++) {
        const k = Math.max(0, r === 0 ? top : top + 1 - r);
        const root = r === 0 && pinned;
        const j = o + k, m = root ? Math.min(1, fed) : k / SHRED_LINKS, d = Math.max(0, fed - m);
        const e = d ** 1.25;
        const c = r * 10;
        spine[c] = x0 + s.lean[i] * e + s.x[i];
        spine[c + 1] = root ? 0 : s.y[j];
        spine[c + 2] = root ? 0 : s.z[j];
        spine[c + 3] = s.leanV[i] * e;
        spine[c + 4] = root ? 0 : (s.y[j] - s.py[j]) / SHRED_DT;
        spine[c + 5] = root ? 0 : (s.z[j] - s.pz[j]) / SHRED_DT;
        spine[c + 6] = m;
        spine[c + 7] = root ? speed : 0;
        spine[c + 8] = s.turn[i] * e;
        spine[c + 9] = s.turnV[i] * e;
      }
      for (let r = 0; r < ROWS; r++) {
        const a = Math.max(0, r - 1) * 10, b = Math.min(ROWS - 1, r + 1) * 10, c = r * 10;
        let tx = spine[a] - spine[b], ty = spine[a + 1] - spine[b + 1], tz = spine[a + 2] - spine[b + 2];
        const l = Math.hypot(tx, ty, tz);
        if (l < 1e-5) { tx = 0; ty = 1; tz = 0; if (r) { tx = along[(v - 1) * 3]; ty = along[(v - 1) * 3 + 1]; tz = along[(v - 1) * 3 + 2]; } } else { tx /= l; ty /= l; tz /= l; }
        for (let side = -1; side <= 1; side += 2) {
          for (let q = 0; q < 3; q++) { pos[v * 3 + q] = spine[c + q]; vel[v * 3 + q] = spine[c + 3 + q]; }
          along[v * 3] = tx; along[v * 3 + 1] = ty; along[v * 3 + 2] = tz;
          mat[v * 4] = (i + 0.5 + side * 0.5) / n; mat[v * 4 + 1] = spine[c + 6]; mat[v * 4 + 2] = spine[c + 7]; mat[v * 4 + 3] = side;
          way[v * 3] = spine[c + 8]; way[v * 3 + 1] = spine[c + 9]; way[v * 3 + 2] = half * 0.985;
          v++;
        }
      }
    }
    band!.update('pos', pos); band!.update('vel', vel); band!.update('along', along); band!.update('mat', mat); band!.update('way', way);
  }

  return {
    layout(changed) {
      const o = host.opts;
      const has = (...k: string[]) => changed.has('*') || k.some((x) => changed.has(x));
      if (o.text || o.done || o.item || o.cue) host.needFont(o.font, o.text + o.item + o.cue + o.done);
      if (has('size', 'font', 'text', 'item', 'cue', 'done', 'live')) { plan = shredPlan(host.width, host.height, host.live, o); print = null; }
      if (!print || has('ink', 'mark', 'disabled')) {
        const p = plan!, scale = Math.min(3, 4096 / Math.max(p.wide, p.high), Math.max(1.5, Math.min(2, window.devicePixelRatio || 1) * 1.5));
        const [, ink, mark] = shredColours(o);
        for (const first of [true, false]) {
          if (first) shredPrint(sheetOf, p, p.print, p.arrow, o.font, ink, scale);
          else shredPrint(sheetOf, p, p.after, null, o.font, mark, scale);
          const old = first ? print : after;
          if (old) gl.deleteTexture(old.tex);
          const made = g.texture(sheetOf, { mipmap: true });
          if (first) print = made; else after = made;
        }
      }
      const p = plan!;
      strips(Math.round(clamp(o.strips, 4, 120)));
      sim = new Sim<ShredState>({
        dt: SHRED_DT, every: 60,
        ...shredMachine({
          strips: count, wide: p.wide / p.high, hold: o.hold, wait: o.wait, curl: o.curl, seed: o.seed, climb: p.climb, room: p.rim / p.high,
          floor: (host.height - p.base) / p.high + p.climb, roof: p.base / p.high + 0.25, done: host.live && o.value,
        }),
      }, host.input);
      outer.style.cursor = host.live && !o.disabled ? 'pointer' : '';
      return count;
    },
    onInput(t) { sim?.forget(t); },
    value(t) {
      if (!sim) return host.opts.value;
      const s = sim.at(t);
      return s.done || s.auto;
    },
    running(t) {
      const s = sim?.at(t);
      return !!s && (s.auto || s.next >= 0 || s.gone >= 0 || s.ride > 0 || s.healed >= 0 || s.fed > 0);
    },
    grab(x, y) {
      if (!plan) return false;
      if (host.live) return true;
      const p = plan, px = x * host.width, py = y * host.height;
      return Math.abs(px - p.x) < p.wide / 2 + 10 && py > p.base - p.high - 10 && py < p.base + 30;
    },
    draw({ t, clock, still, quality }) {
      if (!plan || !sim || !print || !after || !band) return;
      const o = host.opts, p = plan, W = g.canvas.width, H = g.canvas.height, k = W / host.width, live = host.live;
      const s = sim.at(clock);
      const crane = live ? 0 : at(host.score, 'crane', t), push = live ? 1 : at(host.score, 'push', t);
      // The wall keeps still but for the camera; on it the bar climbs as the sheet goes in.
      const mid = host.height / 2, home = (mid + (p.base - crane * p.look - mid) * push) * k, px = p.high * push * k;
      const at0 = (ride: number) => [mix(host.width / 2, p.x, push) * k, home - p.climb * ride * px, px];
      const eye = at0(s.ride);
      const rise = s.sheet ? s.speed : s.rideV;
      const wide = p.wide / p.high;
      const [paper, , mark, ground] = shredColours(o);
      const stock = linear(paper).slice(0, 3), black = linear(mark).slice(0, 3);
      const fed = s.fed + s.dip, speed = s.speed + s.dipV;
      const hum = 0.0011 * Math.min(1, Math.abs(s.speed) * o.hold) * Math.sin(clock * 171);
      const stage = [W, H];

      /* what hangs, what falls */
      const bundles: { s: ShredStrips; fed: number; speed: number; free: boolean }[] = [];
      if (s.sheet && fed > 1e-3) bundles.push({ s: s.hung, fed, speed, free: false });
      if (s.gone >= 0) bundles.push({ s: s.loose, fed: 1, speed: 0, free: true });

      /* one shadow on the wall, small and soft */
      const cut = clamp(70 / (p.high * k), 0.2, 0.5);
      const dw = Math.max(8, Math.round(W * cut)), dh = Math.max(8, Math.round(H * cut));
      for (const d of [dark, dark2]) g.resize(d, dw, dh);
      const drawSheet = (dt: number, eye: number[], nudge: number[], shade: number, weight: number, smear: number) => {
        sheet.use({
          stage, eye, nudge, shade, wide, stock, weight, smear, print: print!, flatness: live ? 0.35 : 1, rest: live ? 0.008 : 0.035,
          pose: [fed + speed * dt, s.high + s.highV * dt, hum], bends: [s.bend + s.bendV * dt, s.warp + s.warpV * dt, s.bow + s.bowV * dt],
          heal: [s.cut, s.healed >= 0 ? 1 : 0, Math.min(s.healed, SHRED_HEAL), count],
        });
        g.draw(plate);
      };
      const drawStrips = (dt: number, eye: number[], nudge: number[], shade: number, weight: number, smear: number, free: boolean) => {
        strip.use({ stage, eye, nudge, shade, stock, weight, smear, print: print!, free: free ? 1 : 0, dt });
        g.draw(band!);
      };
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      g.blend('off');
      g.begin(dark);
      if (s.sheet) drawSheet(0, eye, [0, 0], 1, 1, 0);
      for (const b of bundles) { weave(b.s, b.fed, b.speed, b.free); drawStrips(0, b.free ? at0(s.top) : eye, [0, 0], 1, 1, 0, b.free); }
      const soft = (p.high * k * cut * 0.030) / 2.2;
      for (let i = 0; i < (s.sheet || bundles.length ? 2 : 0); i++) {
        g.begin(dark2); blur.use({ src: dark, hop: [(soft * (1 + i)) / dw, 0] }); g.draw();
        g.begin(dark); blur.use({ src: dark2, hop: [0, (soft * (1 + i)) / dh] }); g.draw();
      }

      /* the paper, several times while the shutter is open */
      const rush = Math.max(Math.abs(speed), Math.abs(s.highV), s.gone >= 0 ? 3 : 0) * SHUTTER * p.high * push * k;
      const n = still ? 16 : Math.round(clamp(rush / 2.4, 4, s.gone >= 0 ? 5.5 : fed > 0.1 ? 9 : 14) * (0.55 + 0.45 * quality));
      g.resize(scene, W, H);
      g.begin(scene);
      gl.enable(gl.DEPTH_TEST);
      const pass = (draw: () => void) => {
        // First who is in front, then their colour: every pixel is counted once per sample.
        gl.depthMask(true); gl.depthFunc(gl.LESS); gl.colorMask(false, false, false, false); g.blend('off');
        draw();
        gl.depthMask(false); gl.depthFunc(gl.EQUAL); gl.colorMask(true, true, true, true); g.blend('add');
        draw();
      };
      for (let i = 0; i < n; i++) {
        const dt = n > 1 ? ((i + 0.5) / n - 0.5) * SHUTTER : 0, nudge = shredDrift(i + 1), now = at0(s.ride + rise * dt);
        gl.depthMask(true);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        if (s.sheet) {
          gl.depthFunc(gl.LESS); g.blend('add'); // never in front of itself: once is enough
          drawSheet(dt, now, nudge, 0, 1 / n, Math.abs(speed - p.climb * rise - s.highV) * SHUTTER / n);
        }
        // A curl may rise higher than the slit it came from, but never comes back over the bar.
        if (bundles.length) gl.enable(gl.SCISSOR_TEST);
        for (const b of bundles) {
          const from = b.free ? at0(s.top) : now;
          gl.scissor(0, 0, W, Math.max(0, Math.round(H - from[1])));
          if (bundles.length > 1) weave(b.s, b.fed, b.speed, b.free);
          pass(() => drawStrips(dt, from, nudge, 0, 1 / n, (b.free ? Math.min(4, s.gone * 9) : Math.abs(b.speed) * (1 - p.climb)) * SHUTTER / n, b.free));
        }
        gl.disable(gl.SCISSOR_TEST);
      }
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');

      g.begin(null);
      wall.use({
        scene, dark, word: after, stage, eye, home, ground: linear(ground), mark: black, wide, bar: [p.bar * push * k, k], lip: p.lip * k,
        rush: Math.abs(rise) * p.climb * px * SHUTTER,
        ring: [Math.max(0.5, p.rim - 5) * k, Math.max(0.5, p.base - p.high - 5) * k, 2.5 * k, live && host.focused ? 1 : 0], staged: live ? 0 : 1,
      });
      g.draw();
    },
    dispose() {
      outer.removeEventListener('contextmenu', quiet);
      g.dispose();
    },
  };
}

/** Paper, print, blade, ground. Out of service means: no colour, less contrast, same words. */
function shredColours(o: ShredOptions): [string, string, string, string] {
  if (!o.disabled) return [o.paper, o.ink, o.mark, o.ground];
  const base = o.ground === 'transparent' ? '#f4f4f2' : o.ground;
  const blend = (part: number) => {
    const [a, b] = [shredRgb(base), shredRgb(o.mark)];
    return `rgb(${a.map((v, i) => Math.round(mix(v, b[i], part))).join(',')})`;
  };
  return [blend(0.13), blend(0.58), blend(0.42), o.ground];
}
const shredRgb = (css: string) => {
  const f = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255;
  return linear(css).slice(0, 3).map(f);
};

function shredScore(o: ShredOptions): Score {
  const t1 = 0.7, t1b = t1 + 0.12 + o.hold * 0.55, t2 = t1b + o.wait + 1.5, cut = t2 + o.hold, hold = cut + 2.3;
  return {
    hold, end: hold + 1.15,
    tracks: {
      hand: { label: '按住', keys: [{ t: 0, v: 0, e: 'hold' }, { t: t1, v: 1, e: 'hold' }, { t: t1b, v: 0, e: 'hold' }, { t: t2, v: 1, e: 'hold' }, { t: cut + 0.2, v: 0, e: 'hold' }] },
      next: { label: '換新紙', keys: [{ t: 0, v: 0, e: 'hold' }, { t: hold, v: 1, e: 'hold' }] },
      crane: {
        label: '鏡頭下移',
        keys: [
          { t: t1 + 0.1, v: 0, e: [0.5, 0, 0.5, 1] }, { t: t1b + 0.1, v: 0.7, e: [0.4, 0, 0.2, 1] }, { t: t1b + o.wait + 1.0, v: 0, e: 'linear' },
          { t: t2 + 0.1, v: 0, e: [0.42, 0, 0.5, 1] }, { t: cut, v: 1, e: [0.5, 0, 0.15, 1] }, { t: cut + 1.2, v: 0 },
        ],
      },
      push: {
        label: '推近', unit: '×',
        keys: [{ t: 0, v: 1, e: [0.4, 0, 0.6, 1] }, { t: t1b, v: 0.975, e: [0.4, 0, 0.3, 1] }, { t: t2, v: 1.012, e: [0.42, 0, 0.5, 1] }, { t: cut, v: 0.955, e: [0.5, 0, 0.15, 1] }, { t: cut + 1.15, v: 1, e: [0.3, 0, 0.7, 1] }, { t: hold, v: 1.015, e: [0.4, 0, 0.3, 1] }, { t: hold + 1.1, v: 1 }],
      },
    },
    marks: [{ t: t1, label: '按下' }, { t: t1b, label: '放手' }, { t: t2, label: '再按' }, { t: cut, label: '最後一刀' }],
  };
}

function shredDemo(_: ShredOptions, score: Score): Touch[] {
  const out: Touch[] = [];
  let down = false;
  for (const key of score.tracks.hand.keys) {
    if (key.v > 0.5 === down) continue;
    down = !down;
    out.push({ t: key.t, x: 0.5, y: 0.5, down, over: down });
  }
  return out;
}
function shredScript(_: ShredOptions, score: Score): Signal[] {
  const key = score.tracks.next.keys.find((q) => q.v > 0.5);
  return key ? [{ t: key.t, value: false, page: true }] : [];
}

export const shred = define({
  id: 'shred',
  params: shredParams,
  score: shredScore,
  mount: shredMount,
  demo: shredDemo,
  script: shredScript,
  control: control<ShredOptions>({
    kind: 'button',
    label: (o) => [o.text, o.item].filter(Boolean).join(' ') || '確認',
    spoken: (v, o) => (v ? o.done || '完成' : `按住 ${o.hold} 秒`),
  }),
  poster: 0.62,
  ratio: 0.5,
  interactive: 'press',
  touch: 'none',
  settle: 2,
  say: (o) => `${[o.text, o.item].filter(Boolean).join(' ')}：${o.value ? o.done || '完成' : `按住 ${o.hold} 秒`}`,
});
