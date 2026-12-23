/**
 * Slitscan  時差
 * 畫面每一列看到的是不同時刻的同一塊字，轉動時成了彩帶。
 *
 * Overshoot, MIT licence. One file, no dependencies.
 *
 *   import { slitscan } from './slitscan';
 *   const piece = slitscan('#stage', { front: '過去' });   // a selector or an element
 *
 * piece.play() pause() replay() seek(seconds) set({ option: value }) on('end', fn) destroy()
 * piece.score lists every keyframe; pass { score: { tracks: { … } } } to retime it.
 * It fills its container. A container without a height gets 1.6:1.
 *
 * Options
 *   front    '過去'                  text, up to 30            正面的字：先出現的一面
 *   back     '現在'                  text, up to 30            背面的字：甩過去之後留下的一面，留空時兩面相同
 *   font     CSS font without a size   字體
 *            '900 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   ground   '#1733d6'               color or 'transparent'    底色：可設為透明
 *   ink      '#f3ead9'               color                     字色
 *   edge     '#ff4a1c'               color                     側面：字的厚度，只在轉動時露出
 *   lag      0.7                     0–1.6 秒                  時間差：畫面最早與最晚處相差的時間，0 = 剛體
 *   map      'fall'                  fall | core | slant | ring | weave  時間分布：哪裡先、哪裡後
 *   steps    0                       0–40 段                   分段：把時間切成整段，0 = 連續
 *   depth    0.34                    0–0.6                     厚度
 *   size     1                       0.5–1.5 ×                 字級：1 = 剛好填滿畫面，超過會出血
 *   lens     0.5                     0–1                       透視：越高越像貼近的廣角
 *   shutter  20                      0–360 °                   快門角度：動態模糊的長度，0 = 關閉
 *
 * Options every piece has
 *   speed    1                       0.1–3                     playback rate
 *   loop     false                   true | false              start again at the end
 *   rest     0.6                     0–4 s                     pause between loops
 *   exit     false                   true | false              play the exit instead of resting on the finished frame
 *   trigger  'visible'               visible | hover | click | manual  what starts it
 *   seed     1                       1–99                      same number, same motion
 *   quality  0                       0–1                       0 = adapt to the device, 1 = always full
 */

/* ================================================================================= core/params */

/**
 * Parameters describe themselves: one declaration gives the default value, the TypeScript type,
 * the documentation, and enough range information to build a control panel from.
 */
interface ParamBase<T> {
  readonly default: T;
  readonly label: string;
  readonly hint?: string;
  /** Leave out of generated control panels; still a valid option. */
  readonly hidden?: boolean;
}
interface NumParam extends ParamBase<number> {
  readonly kind: 'num';
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly unit?: string;
}
interface TextParam extends ParamBase<string> {
  readonly kind: 'text';
  readonly max?: number;
  readonly multiline?: boolean;
}
interface ColorParam extends ParamBase<string> {
  readonly kind: 'color';
  /** May be set to 'transparent'. */
  readonly clear?: boolean;
}
interface ColorsParam extends ParamBase<readonly string[]> {
  readonly kind: 'colors';
}
interface FlagParam extends ParamBase<boolean> {
  readonly kind: 'flag';
}
interface PickParam<T extends string = string> extends ParamBase<T> {
  readonly kind: 'pick';
  readonly of: Readonly<Record<T, string>>;
}
interface FontParam extends ParamBase<string> {
  readonly kind: 'font';
}
type Param = NumParam | TextParam | ColorParam | ColorsParam | FlagParam | PickParam<any> | FontParam;
type Params = Record<string, Param>;
type Values<P extends Params> = { [K in keyof P]: P[K]['default'] };

type Extra = { hint?: string; hidden?: boolean };
type NumSpec = Extra & { min: number; max: number; step?: number; unit?: string };

const num = (value: number, label: string, s: NumSpec): NumParam => ({ kind: 'num', default: value, label, step: 0.01, ...s });
const text = (value: string, label: string, s: Extra & { max?: number; multiline?: boolean } = {}): TextParam => ({ kind: 'text', default: value, label, ...s });
const color = (value: string, label: string, s: Extra & { clear?: boolean } = {}): ColorParam => ({ kind: 'color', default: value, label, ...s });
const flag = (value: boolean, label: string, s: Extra = {}): FlagParam => ({ kind: 'flag', default: value, label, ...s });
const pick = <T extends string>(value: NoInfer<T>, label: string, of: Record<T, string>, s: Extra = {}): PickParam<T> => ({ kind: 'pick', default: value, label, of, ...s });
/** A CSS font shorthand without the size, e.g. '900 "Noto Sans TC", sans-serif'. */
const font = (value: string, label = '字體', s: Extra = {}): FontParam => ({ kind: 'font', default: value, label, ...s });

/** Options every piece understands. */
const commonParams = {
  speed: num(1, '速度', { min: 0.1, max: 3, step: 0.05, unit: '×', hint: '播放速率，不影響曲線形狀' }),
  loop: flag(false, '循環', { hint: '播完後從頭再來' }),
  rest: num(0.6, '循環間隔', { min: 0, max: 4, step: 0.1, unit: '秒', hint: '每次循環之間停多久' }),
  exit: flag(false, '含退場', { hint: '關閉時停在完成畫面，適合標題；開啟時會演完退場' }),
  trigger: pick('visible', '觸發方式', { visible: '進入畫面', hover: '滑過', click: '點擊', manual: '手動' }),
  seed: num(1, '隨機種子', { min: 1, max: 99, step: 1, hint: '同一個數字永遠得到同一段動作' }),
  quality: num(0, '畫質', { min: 0, max: 1, step: 0.05, hidden: true, hint: '0 = 依裝置自動調整，1 = 固定最高' }),
} satisfies Params;
type CommonOptions = Values<typeof commonParams>;

/* ================================================================================== core/input */

/**
 * Pointer input as a recording. Pieces never read the live pointer: they ask what the pointer was
 * doing at time t. A built-in demo pass, a live gesture and a replayed gesture are the same thing,
 * so anything you do with your finger can be scrubbed afterwards.
 */
interface Touch {
  /** Seconds on the piece's own clock. */
  t: number;
  /** Position as a fraction of the stage, 0..1. May leave that range while dragging. */
  x: number;
  y: number;
  /** Pressed. */
  down: boolean;
  /** Over the stage at all. */
  over: boolean;
}

const nobody: Touch = { t: 0, x: 0.5, y: 0.5, down: false, over: false };

class InputTrack {
  touches: Touch[] = [];
  constructor(touches: Touch[] = []) {
    this.touches = touches.slice();
  }
  /** Sample and hold: the latest touch at or before t. Never interpolates towards the future. */
  at(t: number): Touch {
    const a = this.touches;
    let lo = 0;
    let hi = a.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (a[mid].t <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo ? a[lo - 1] : nobody;
  }
  /** Append a touch, dropping anything recorded after it. */
  record(touch: Touch) {
    const a = this.touches;
    while (a.length && a[a.length - 1].t >= touch.t) a.pop();
    a.push(touch);
  }
  get last(): number {
    return this.touches.length ? this.touches[this.touches.length - 1].t : 0;
  }
}

/* =================================================================================== core/font */

/** Put a size into a font given as '900 "Noto Sans TC", sans-serif'. */
const fontAt = (spec: string, px: number): string => {
  const head = /^((?:(?:normal|italic|oblique|bold|[1-9]\d\d)\s+)*)/.exec(spec)![1];
  return `${head}${px}px ${spec.slice(head.length)}`;
};

/* =================================================================================== core/ease */

/**
 * Easing. Three shapes cover everything a motion designer reaches for:
 *   [x1, y1, x2, y2]        cubic bezier, y may leave 0..1 for anticipation / overshoot
 *   { spring: [n, damp] }   n = oscillations inside the segment, damp = 0..1 how fast they die
 *   'linear' | 'hold'       constant speed | wait, then jump at the next key
 */
type Bezier = readonly [number, number, number, number];
type Spring = { readonly spring: readonly [number, number] };
type Ease = 'linear' | 'hold' | Bezier | Spring;

/** Named curves worth remembering. All are plain data, so they survive JSON and the graph editor. */
const curves = {
  /** Leaves fast, lands long. The default for anything entering. */
  settle: [0.12, 0.82, 0.18, 1],
  /** Harder version of settle: most of the distance in the first fifth. */
  snap: [0.05, 0.9, 0.1, 1],
  /** Slow in, slow out, with a steep middle. */
  swing: [0.76, 0, 0.18, 1],
  /** Gathers weight before it goes. For exits. */
  gather: [0.7, 0, 0.84, 0],
  /** Pulls back first, then passes the target. */
  windup: [0.6, -0.42, 0.2, 1.28],
  /** Passes the target once and returns. */
  overshoot: [0.2, 1.42, 0.36, 1],
  /** Gravity: constant acceleration. */
  fall: [0.33, 0, 0.67, 0.33],
  /** Gravity in reverse. */
  toss: [0.33, 0.67, 0.67, 1],
} as const satisfies Record<string, Bezier>;

const bezierAxis = (a: number, b: number, u: number) => {
  const v = 1 - u;
  return 3 * v * v * u * a + 3 * v * u * u * b + u * u * u;
};

function solveBezier([x1, y1, x2, y2]: Bezier, x: number): number {
  // Newton first, bisection when the slope is too flat to trust.
  let u = x;
  for (let i = 0; i < 6; i++) {
    const err = bezierAxis(x1, x2, u) - x;
    if (Math.abs(err) < 1e-6) return bezierAxis(y1, y2, u);
    const v = 1 - u;
    const slope = 3 * v * v * x1 + 6 * v * u * (x2 - x1) + 3 * u * u * (1 - x2);
    if (Math.abs(slope) < 1e-4) break;
    u -= err / slope;
  }
  let lo = 0;
  let hi = 1;
  u = x;
  for (let i = 0; i < 40 && hi - lo > 1e-7; i++) {
    if (bezierAxis(x1, x2, u) < x) lo = u;
    else hi = u;
    u = (lo + hi) / 2;
  }
  return bezierAxis(y1, y2, u);
}

function solveSpring([n, damp]: readonly [number, number], x: number): number {
  // A damped cosine, corrected so it is exactly 0 at x=0 and exactly 1 at x=1.
  const k = 2 + damp * 10;
  const w = (n + 0.25) * 2 * Math.PI;
  const f = (p: number) => 1 - Math.exp(-k * p) * (Math.cos(w * p) + (k / w) * Math.sin(w * p));
  return f(x) + (1 - f(1)) * x * x * x;
}

/** Evaluate an ease at progress p. p is clamped, the result is not. */
function ease(e: Ease | undefined, p: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  if (!e || e === 'linear') return p;
  if (e === 'hold') return 0;
  if ('spring' in e) return solveSpring(e.spring, p);
  return solveBezier(e, p);
}

/* ================================================================================== core/score */

/** One keyframe. `e` shapes the way from this key to the next one. */
interface Key {
  t: number;
  v: number;
  e?: Ease;
}

/**
 * One animated property. `each` staggers it across the piece's units (glyphs, rows, stitches…):
 * unit i runs the same keys, `each * i` seconds later.
 */
interface Track {
  label: string;
  keys: Key[];
  each?: number;
  /** Shown in the graph editor, e.g. 'px', '°', '×'. */
  unit?: string;
  /** Number of staggered units, when it differs from the piece's own count. */
  count?: number;
}

interface Mark {
  t: number;
  label: string;
}

/** Everything about a piece's timing, as plain data: readable, editable, serialisable. */
interface Score {
  tracks: Record<string, Track>;
  /** Where the entrance is over and the piece can rest. With `exit: false` the piece ends here. */
  hold: number;
  /** Full length, exit included. */
  end: number;
  marks?: Mark[];
}

/** What a caller may override: any track's keys or stagger, plus hold/end. */
interface ScoreEdit {
  tracks?: Record<string, { keys?: Key[]; each?: number }>;
  hold?: number;
  end?: number;
}

function mergeScore(base: Score, edit?: ScoreEdit): Score {
  if (!edit) return base;
  const tracks: Record<string, Track> = {};
  for (const id in base.tracks) {
    const e = edit.tracks?.[id];
    tracks[id] = e ? { ...base.tracks[id], ...e } : base.tracks[id];
  }
  return { ...base, tracks, hold: edit.hold ?? base.hold, end: edit.end ?? base.end };
}

/** Value of a key list at time t. Constant before the first key and after the last. */
function sampleKeys(keys: readonly Key[], t: number): number {
  const n = keys.length;
  if (!n) return 0;
  if (t <= keys[0].t) return keys[0].v;
  if (t >= keys[n - 1].t) return keys[n - 1].v;
  let i = 1;
  while (keys[i].t <= t) i++;
  const a = keys[i - 1];
  const b = keys[i];
  return a.v + (b.v - a.v) * ease(a.e, (t - a.t) / (b.t - a.t));
}

/** Sample one track of a score, for staggered unit i (fractions allowed). */
function at(score: Score, id: string, t: number, i = 0): number {
  const track = score.tracks[id];
  if (!track) throw new Error(`overshoot: no track "${id}"`);
  return sampleKeys(track.keys, t - (track.each ?? 0) * i);
}

/* ================================================================================== core/piece */

/** What a renderer is told about the frame it has to draw. */
interface Frame {
  /** Seconds to read the score at. Same t, same pixels. Stops at `score.hold` when there is no exit to play. */
  t: number;
  /** Seconds since the start, never clamped: a recorded gesture may run past the score. For simulations. */
  clock: number;
  /** True for a paused, exported or poster frame: take the time to draw it at full quality. */
  still: boolean;
  /** 0..1, falls when the device cannot keep up. Use it to pick sample counts, never timing. */
  quality: number;
}

/** What a piece gets to work with. */
interface Host<O> {
  /** Draw inside this. Fills the stage. */
  readonly root: HTMLElement;
  readonly opts: Readonly<O & CommonOptions>;
  /** Timing after the caller's edits. Refreshed whenever options or layout change. */
  readonly score: Score;
  /** Stage size in CSS pixels. */
  readonly width: number;
  readonly height: number;
  /** Device pixels per CSS pixel for the next draw (already includes quality). */
  readonly dpr: number;
  readonly input: InputTrack;
  /** A canvas that fills the stage. Its backing store is kept at width*dpr by height*dpr. */
  canvas(): HTMLCanvasElement;
  /** Make sure a font is there for this text; layout() runs again when it arrives. */
  needFont(font: string, text: string): void;
  /** Ask for a redraw while paused. */
  invalidate(): void;
}

interface Renderer {
  /** Size, options or fonts changed. Rebuild what depends on them; return the number of staggered units. */
  layout(changed: ReadonlySet<string>): number;
  draw(f: Frame): void;
  /** Input changed from this moment on: forget whatever was simulated after it. */
  onInput?(t: number): void;
  dispose?(): void;
}

interface Definition<P extends Params> {
  id: string;
  /** Options, their defaults, ranges and documentation. */
  params: P;
  score(o: Values<P> & CommonOptions, units: number): Score;
  mount(host: Host<Values<P>>): Renderer;
  /** The most telling moment, as a fraction of the hold time. Used for posters and reduced motion. */
  poster?: number;
  /** Height / width when the container has no height of its own. */
  ratio?: number;
  /** 'press': dragging records a take. 'hover': moving over it is enough. */
  interactive?: 'press' | 'hover';
  /** What the browser may still do with a finger on the stage. Default 'pan-y': the page can scroll. */
  touch?: 'none' | 'pan-y' | 'pan-x';
  /** Seconds a take keeps running after the last touch. */
  settle?: number;
  /** The built-in demo pass, played when nobody touches the piece. */
  demo?: (o: Values<P> & CommonOptions, score: Score) => Touch[];
  /** What a screen reader hears. */
  say(o: Values<P> & CommonOptions): string;
}

type OptionsOf<P extends Params> = Partial<Values<P>> & Partial<CommonOptions> & { score?: ScoreEdit };
type PieceEvent = 'play' | 'pause' | 'end' | 'loop' | 'tick' | 'change' | 'take' | 'ready';

interface Piece<P extends Params = Params> {
  readonly el: HTMLElement;
  readonly root: HTMLElement;
  readonly duration: number;
  readonly time: number;
  readonly playing: boolean;
  /** A recorded gesture is in charge instead of the demo pass. */
  readonly taken: boolean;
  readonly score: Score;
  readonly units: number;
  readonly options: Readonly<Values<P> & CommonOptions> & { score?: ScoreEdit };
  readonly input: InputTrack;
  play(): void;
  pause(): void;
  /** From the top. */
  replay(): void;
  /** Jump to t seconds and stay there. */
  seek(t: number): void;
  /** Playback rate on top of the `speed` option. */
  rate: number;
  set(options: OptionsOf<P>): void;
  /** Drop a recorded gesture and go back to the demo pass. */
  clearTake(): void;
  /** Put a recorded gesture in charge, e.g. one saved earlier from `input.touches`. */
  loadTake(touches: readonly Touch[]): void;
  on(event: PieceEvent, fn: () => void): () => void;
  /** Resolves once fonts are in and the first frame is on screen. */
  readonly ready: Promise<void>;
  /** A detached copy of the frame at time t. For onion skins, posters and transitions. */
  ghost(t: number): HTMLElement;
  /** Draw a run of frames at an exact size, one by one, for export. */
  capture(
    o: { width: number; height: number; fps: number; from?: number; to?: number; scale?: number },
    each: (root: HTMLElement, index: number, t: number) => void | Promise<void>,
  ): Promise<void>;
  destroy(): void;
}

type Create<P extends Params> = ((target: string | HTMLElement, options?: OptionsOf<P>) => Piece<P>) & { def: Definition<P> };

/* One requestAnimationFrame for the whole page. It stops when nothing is moving. */
const running = new Set<(now: number) => void>();
let raf = 0;
const beat = (now: number) => {
  raf = 0;
  for (const fn of [...running]) fn(now);
  if (running.size && !raf) raf = requestAnimationFrame(beat);
};
const start = (fn: (now: number) => void) => {
  running.add(fn);
  if (!raf) raf = requestAnimationFrame(beat);
};

const steps = [1, 0.7, 0.48, 0.3, 0.18];

/** Turn a definition into something you call with an element. */
function define<P extends Params>(def: Definition<P>): Create<P> {
  type O = Values<P> & CommonOptions;
  const defaults = {} as Record<string, unknown>;
  for (const [k, p] of Object.entries({ ...commonParams, ...def.params })) defaults[k] = p.default;

  const create = (target: string | HTMLElement, options: OptionsOf<P> = {}): Piece<P> => {
    const el = typeof target === 'string' ? document.querySelector<HTMLElement>(target)! : target;
    if (!el) throw new Error(`overshoot: nothing matches "${target}"`);

    let { score: edit, ...given } = options;
    let opts = { ...defaults, ...clean(given) } as O;

    /* ---- stage ---- */
    const root = document.createElement('div');
    root.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden;';
    root.dataset.overshoot = def.id;
    const voice = document.createElement('span');
    voice.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:pre-wrap;';
    const art = document.createElement('div');
    art.setAttribute('aria-hidden', 'true');
    art.style.cssText = 'position:absolute;inset:0;';
    root.append(voice, art);
    el.append(root);
    if (el.clientHeight < 2) root.style.aspectRatio = String(1 / (def.ratio ?? 0.5625));

    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const canvases: HTMLCanvasElement[] = [];
    const listeners = new Map<PieceEvent, Set<() => void>>();
    const emit = (e: PieceEvent) => listeners.get(e)?.forEach((fn) => fn());

    let width = 0;
    let height = 0;
    let fixed: { width: number; height: number; scale: number } | null = null; // set while capturing
    let tier = matchMedia('(pointer: coarse)').matches ? 1 : 0; // phones start one step down and climb if they can
    let still = true;
    let units = 1;
    let score!: Score;
    let time = 0;
    let rate = 1;
    let playing = false;
    let visible = false;
    let begun = false;
    let dirty = true;
    let dead = false;
    let resting = 0;
    let lastSeek = -1e9;
    let draft = false; // scrubbing fast: draw at playing quality, refine when the hand stops
    let refine = 0;
    let takeEnd = 0; // > 0 while a recorded gesture is in charge
    let pending = new Set<string>(['*']);

    const input = new InputTrack();
    const quality = () => opts.quality || (still ? 1 : steps[tier]);
    const baseDpr = () => (fixed ? fixed.scale : Math.min(2, window.devicePixelRatio || 1));
    const length = () => Math.max(opts.exit && !takeEnd ? score.end : score.hold, takeEnd);

    const host: Host<Values<P>> = {
      root: art,
      get opts() { return opts; },
      get score() { return score; },
      get width() { return width; },
      get height() { return height; },
      get dpr() { return baseDpr() * Math.max(0.42, Math.sqrt(quality())); },
      input,
      canvas() {
        const c = document.createElement('canvas');
        c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
        art.append(c);
        c.addEventListener('webglcontextlost', (e) => e.preventDefault());
        c.addEventListener('webglcontextrestored', () => { if (!dead) remount(); });
        canvases.push(c);
        return c;
      },
      needFont(spec, sample) {
        const css = fontAt(spec, 64);
        // check() is true when the fonts are loaded or are not web fonts at all.
        let have = true;
        try { have = document.fonts.check(css, sample); } catch { return; }
        if (have) return;
        fonts.push(document.fonts.load(css, sample).then(() => { if (!dead) { mark('font'); } }, () => {}));
      },
      invalidate: () => wake(),
    };
    const fonts: Promise<unknown>[] = [];

    let renderer = def.mount(host);
    const remount = () => {
      renderer.dispose?.();
      canvases.length = 0;
      art.replaceChildren();
      renderer = def.mount(host);
      mark('*');
    };

    /* ---- drawing ---- */
    function mark(what: string) {
      pending.add(what);
      wake();
    }
    function relayout() {
      if (!pending.size) return;
      const what = pending;
      pending = new Set();
      score ??= def.score(opts, 1);
      units = Math.max(1, renderer.layout(what));
      score = mergeScore(def.score(opts, units), edit);
      if (!takeEnd) input.touches = def.demo ? def.demo(opts, score) : [];
      voice.textContent = def.say(opts);
      emit('change');
    }
    function paint(t: number) {
      relayout();
      const w = Math.max(1, Math.round(width * host.dpr));
      const h = Math.max(1, Math.round(height * host.dpr));
      for (const c of canvases) {
        if (c.width !== w) c.width = w;
        if (c.height !== h) c.height = h;
      }
      renderer.draw({ t: opts.exit && !takeEnd ? t : Math.min(t, score.hold), clock: t, still, quality: quality() });
    }

    /** Below a few pixels there is nothing to lay out. */
    const roomy = () => width >= 8 && height >= 8;

    /* ---- clock ---- */
    let before = 0;
    let slow = 0;
    let quick = 0;
    function frame(now: number) {
      const gap = before ? now - before : 0;
      before = now;
      if (fixed) return; // a capture owns the stage
      if (!visible || !roomy()) return sleep();
      const moving = playing && !fixed;
      if (moving) {
        govern(gap);
        const dt = (Math.min(gap, 50) / 1000) * rate * opts.speed;
        time += dt;
        // A finger that holds still sends no events; keep the take open for it.
        if (takeEnd && input.at(time).down) takeEnd = Math.max(takeEnd, time + (def.settle ?? 2));
        const end = length();
        if (time >= end) {
          time = end;
          if (opts.loop && !takeEnd) {
            resting += dt;
            if (resting >= opts.rest) {
              resting = 0;
              time = 0;
              emit('loop');
            }
          } else {
            playing = false;
            dirty = true;
            emit('end');
          }
        }
      }
      const wasStill = still;
      still = !playing && !draft;
      if ((moving && !resting) || dirty || wasStill !== still || pending.size) {
        dirty = false;
        paint(time);
        emit('tick');
      }
      if (!playing && !dirty && !pending.size) sleep();
    }
    function govern(gap: number) {
      if (opts.quality || !gap || gap > 250) return;
      if (gap > 24) { slow++; quick = 0; } else { quick++; if (slow) slow -= 0.25; }
      if (slow > 14 && tier < steps.length - 1) { tier++; slow = 0; quick = 0; }
      if (quick > 600 && tier > 0) { tier--; quick = -3000; slow = 0; }
    }
    const wake = () => {
      dirty = true;
      if (!dead && visible) start(frame);
    };
    const sleep = () => {
      running.delete(frame);
      before = 0;
    };

    /* ---- transport ---- */
    const play = () => {
      if (dead || playing) return;
      begun = true;
      if (score && time >= length() - 1e-3) { time = 0; resting = 0; }
      playing = true;
      before = 0;
      if (visible) start(frame);
      emit('play');
    };
    const pause = () => {
      if (!playing) return;
      playing = false;
      wake();
      emit('pause');
    };
    const seek = (t: number) => {
      begun = true;
      const was = playing;
      playing = false;
      relayoutIfSized();
      time = Math.max(0, Math.min(score ? length() : t, t));
      resting = 0;
      const now = performance.now();
      draft = now - lastSeek < 90;
      lastSeek = now;
      clearTimeout(refine);
      if (draft) refine = setTimeout(() => { draft = false; wake(); }, 130) as unknown as number;
      wake();
      if (was) emit('pause');
    };
    const relayoutIfSized = () => { if (roomy()) relayout(); };
    const replay = () => { time = 0; resting = 0; playing = false; play(); };

    /* ---- gestures become recordings ---- */
    const off: (() => void)[] = [];
    const listen = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      root.addEventListener(type, fn, o);
      off.push(() => root.removeEventListener(type, fn, o));
    };
    if (def.interactive) {
      root.style.touchAction = def.touch ?? 'pan-y';
      let held = -1;
      const record = (e: PointerEvent, down: boolean, over: boolean) => {
        const r = root.getBoundingClientRect();
        if (!r.width) return;
        const first = !takeEnd;
        if (first) {
          // First contact: the demo pass is kept up to now, the visitor owns the rest.
          if (score) time = Math.min(time, score.hold);
          input.touches = input.touches.filter((q) => q.t < time);
        }
        takeEnd = time + (def.settle ?? 2);
        if (first) emit('take');
        input.record({ t: time + 1e-4, x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, down, over });
        renderer.onInput?.(time);
        if (!playing) { playing = true; before = 0; begun = true; emit('play'); }
        wake();
      };
      listen('pointerdown', (e) => {
        if (e.button || held >= 0) return;
        held = e.pointerId;
        root.setPointerCapture(e.pointerId);
        record(e, true, true);
      });
      listen('pointermove', (e) => {
        if (held === e.pointerId) record(e, true, true);
        else if (held < 0 && def.interactive === 'hover' && e.pointerType === 'mouse') record(e, false, true);
      });
      const up = (e: PointerEvent) => {
        if (held !== e.pointerId) return;
        held = -1;
        record(e, false, e.pointerType === 'mouse');
      };
      listen('pointerup', up);
      listen('pointercancel', up);
      if (def.interactive === 'hover') listen('pointerleave', (e) => { if (held < 0 && takeEnd) record(e, false, false); });
    }
    listen('pointerenter', (e) => { if (opts.trigger === 'hover' && e.pointerType === 'mouse' && !playing) replay(); });
    listen('click', () => { if (opts.trigger === 'click' || (opts.trigger === 'hover' && matchMedia('(hover: none)').matches)) replay(); });

    /* ---- the outside world ---- */
    const poster = () => (score ? score.hold : 0) * (def.poster ?? 1);
    const wantStart = () => {
      if (begun || !visible || !roomy() || opts.trigger === 'manual') return;
      relayout();
      if (reduced.matches) { begun = true; time = poster(); wake(); return; }
      if (opts.trigger !== 'visible') { time = poster(); wake(); return; }
      // Do not start on a fallback font: give web fonts a moment.
      begun = true;
      const go = () => { if (!dead && !playing && time === 0) play(); };
      if (fonts.length) void Promise.race([Promise.all(fonts), new Promise((r) => setTimeout(r, 2500))]).then(go);
      else go();
    };
    const sizes = new ResizeObserver(() => {
      if (fixed || !measure()) return;
      mark('size');
      wantStart();
    });
    function measure() {
      const w = root.clientWidth;
      const h = root.clientHeight;
      if (w === width && h === height) return false;
      width = w;
      height = h;
      return true;
    }
    const seen = new IntersectionObserver((list) => {
      visible = list[list.length - 1].isIntersecting;
      if (!visible) return sleep();
      before = 0;
      wake();
      wantStart();
    }, { rootMargin: '64px' });
    measure();
    sizes.observe(root);
    seen.observe(root);

    const ready = (async () => {
      while (!dead && !roomy()) await new Promise((r) => setTimeout(r, 30));
      if (dead) return;
      relayout();
      for (let i = 0; i < fonts.length; i++) await fonts[i]; // the list may grow while waiting
      if (dead) return;
      if (!begun && opts.trigger !== 'visible') time = poster();
      paint(time);
      emit('ready');
    })();

    const piece: Piece<P> = {
      el,
      root,
      get duration() { relayoutIfSized(); return score ? length() : 0; },
      get time() { return time; },
      get playing() { return playing; },
      get taken() { return takeEnd > 0; },
      get score() { relayoutIfSized(); return score ?? def.score(opts, 1); },
      get units() { return units; },
      get options() { return { ...opts, score: edit } as Piece<P>['options']; },
      input,
      get rate() { return rate; },
      set rate(r) { rate = r; },
      play,
      pause,
      replay,
      seek,
      ready,
      set(next) {
        const { score: s, ...rest } = next;
        if ('score' in next) { edit = s; pending.add('score'); }
        for (const [k, v] of Object.entries(clean(rest))) {
          if (opts[k as keyof O] === v) continue;
          opts = { ...opts, [k]: v };
          pending.add(k);
        }
        if (!pending.size) return;
        relayoutIfSized();
        pending.size || (dirty = true);
        time = Math.min(time, score ? length() : time);
        wake();
      },
      clearTake() {
        if (!takeEnd) return;
        takeEnd = 0;
        mark('take');
        renderer.onInput?.(0);
        replay();
      },
      loadTake(touches) {
        if (!touches.length) return;
        input.touches = touches.slice();
        takeEnd = input.last + (def.settle ?? 2);
        renderer.onInput?.(0);
        emit('take');
        wake();
      },
      on(event, fn) {
        if (!listeners.has(event)) listeners.set(event, new Set());
        listeners.get(event)!.add(fn);
        return () => listeners.get(event)?.delete(fn);
      },
      ghost(t) {
        const was = still;
        still = true;
        paint(t);
        const copy = art.cloneNode(true) as HTMLElement;
        const from = art.querySelectorAll('canvas');
        copy.querySelectorAll('canvas').forEach((c, i) => {
          c.width = from[i].width;
          c.height = from[i].height;
          if (c.width && c.height) c.getContext('2d')!.drawImage(from[i], 0, 0);
        });
        still = was;
        dirty = true;
        wake();
        return copy;
      },
      async capture(o, each) {
        await ready;
        const css = root.style.cssText;
        const [w, h] = [width, height];
        fixed = { width: o.width, height: o.height, scale: o.scale ?? 1 };
        width = o.width;
        height = o.height;
        root.style.cssText = `position:absolute;left:0;top:0;width:${width}px;height:${height}px;overflow:hidden;visibility:hidden;`;
        const was = still;
        still = true;
        pending.add('size');
        try {
          relayout();
          for (let i = 0; i < fonts.length; i++) await fonts[i];
          const from = o.from ?? 0;
          const n = Math.max(1, Math.round(((o.to ?? length()) - from) * o.fps));
          for (let i = 0; i < n && !dead; i++) {
            const t = from + i / o.fps;
            paint(t);
            await each(art, i, t);
          }
        } finally {
          fixed = null;
          still = was;
          root.style.cssText = css;
          width = w;
          height = h;
          measure();
          mark('size');
        }
      },
      destroy() {
        if (dead) return;
        dead = true;
        clearTimeout(refine);
        sleep();
        off.forEach((fn) => fn());
        sizes.disconnect();
        seen.disconnect();
        listeners.clear();
        renderer.dispose?.();
        root.remove();
      },
    };
    return piece;
  };
  return Object.assign(create, { def });
}

function clean<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}

/* ===================================================================================== core/gl */

/** Just enough WebGL2: programs with uniforms by name, textures, targets, meshes, one-call clean-up. */
type Uniform = number | readonly number[] | Float32Array | Tex;
interface Tex {
  readonly tex: WebGLTexture;
  width: number;
  height: number;
}
interface Target extends Tex {
  readonly fbo: WebGLFramebuffer;
}
interface Attribute {
  /** Numbers per vertex. */
  size: number;
  data: Float32Array;
  /** Advance once per instance instead of once per vertex. */
  instanced?: boolean;
}
interface Mesh {
  vao: WebGLVertexArrayObject;
  count: number;
  instances: number;
  indexed: boolean;
  /** Overwrite an attribute's data from the start. */
  update(name: string, data: Float32Array): void;
  dispose(): void;
}
interface Program {
  use(uniforms?: Record<string, Uniform>): void;
}

/** Fullscreen triangle. `uv` runs 0..1 with y up. */
const quadVert = `#version 300 es
out vec2 uv;
void main() {
  uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Paste into fragment shaders: colour-space helpers and a dither that hides 8-bit banding. */
const glslKit = `
vec3 toLinear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
float dither(vec2 p) { return (fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; }
`;

class GL {
  readonly gl: WebGL2RenderingContext;
  /** Render targets may hold half floats (nearly everywhere). */
  readonly half: boolean;
  private trash: (() => void)[] = [];

  constructor(readonly canvas: HTMLCanvasElement, opts: WebGLContextAttributes = {}) {
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance', ...opts });
    if (!gl) throw new Error('overshoot: WebGL2 is not available');
    this.gl = gl;
    this.half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    gl.getExtension('OES_texture_float_linear');
  }

  program(vert: string, frag: string): Program {
    const { gl } = this;
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src.trim());
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`overshoot shader: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`overshoot link: ${gl.getProgramInfoLog(p)}`);
    this.trash.push(() => gl.deleteProgram(p));
    const slots = new Map<string, { loc: WebGLUniformLocation; type: number; size: number; unit: number }>();
    let unit = 0;
    const n = (gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number) || 0;
    for (let i = 0; i < n; i++) {
      const u = gl.getActiveUniform(p, i)!;
      const loc = gl.getUniformLocation(p, u.name);
      if (!loc) continue;
      const isTex = u.type === gl.SAMPLER_2D || u.type === gl.SAMPLER_2D_ARRAY;
      slots.set(u.name.replace(/\[0\]$/, ''), { loc, type: u.type, size: u.size, unit: isTex ? unit++ : -1 });
    }
    return {
      use: (uniforms = {}) => {
        gl.useProgram(p);
        for (const name in uniforms) {
          const s = slots.get(name);
          if (!s) continue; // optimised away
          const v = uniforms[name];
          if (typeof v === 'object' && 'tex' in v) {
            gl.activeTexture(gl.TEXTURE0 + s.unit);
            gl.bindTexture(s.type === gl.SAMPLER_2D_ARRAY ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, v.tex);
            gl.uniform1i(s.loc, s.unit);
          } else if (typeof v === 'number') {
            if (s.type === gl.INT || s.type === gl.BOOL) gl.uniform1i(s.loc, v);
            else gl.uniform1f(s.loc, v);
          } else {
            const a = v as Float32List;
            switch (s.type) {
              case gl.FLOAT: gl.uniform1fv(s.loc, a); break;
              case gl.FLOAT_VEC2: gl.uniform2fv(s.loc, a); break;
              case gl.FLOAT_VEC3: gl.uniform3fv(s.loc, a); break;
              case gl.FLOAT_VEC4: gl.uniform4fv(s.loc, a); break;
              case gl.FLOAT_MAT3: gl.uniformMatrix3fv(s.loc, false, a); break;
              case gl.FLOAT_MAT4: gl.uniformMatrix4fv(s.loc, false, a); break;
              default: throw new Error(`overshoot: uniform ${name} has an unsupported type`);
            }
          }
        }
      },
    };
  }

  /** Upload a canvas (premultiplied) or raw numbers. */
  texture(
    src: TexImageSource | { data: Float32Array | Uint8Array | null; width: number; height: number; channels: 1 | 2 | 4 },
    o: { linear?: boolean; repeat?: boolean; mipmap?: boolean; flip?: boolean } = {},
  ): Tex {
    const { gl } = this;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    let width: number;
    let height: number;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, !!o.flip);
    if ('channels' in src) {
      ({ width, height } = src);
      const k = src.channels === 1 ? 0 : src.channels === 2 ? 1 : 2;
      const float = src.data instanceof Float32Array;
      const format = [gl.RED, gl.RG, gl.RGBA][k];
      // Half floats filter linearly on every device; 32-bit ones do not.
      const internal = float ? [gl.R16F, gl.RG16F, gl.RGBA16F][k] : [gl.R8, gl.RG8, gl.RGBA8][k];
      gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, float ? gl.FLOAT : gl.UNSIGNED_BYTE, src.data);
    } else {
      width = (src as HTMLCanvasElement).width;
      height = (src as HTMLCanvasElement).height;
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    const lin = o.linear !== false;
    if (o.mipmap) gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mipmap ? gl.LINEAR_MIPMAP_LINEAR : lin ? gl.LINEAR : gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, lin ? gl.LINEAR : gl.NEAREST);
    const wrap = o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    this.trash.push(() => gl.deleteTexture(tex));
    return { tex, width, height };
  }

  /** An offscreen target. `float` asks for RGBA16F and quietly falls back to 8 bits. */
  target(width: number, height: number, o: { float?: boolean; depth?: boolean; linear?: boolean } = {}): Target {
    const { gl } = this;
    const tex = gl.createTexture()!;
    const fbo = gl.createFramebuffer()!;
    const rb = o.depth ? gl.createRenderbuffer()! : null;
    const t: Target = { tex, fbo, width: 0, height: 0 };
    const f = o.float && this.half;
    const allocate = (w: number, h: number) => {
      t.width = w;
      t.height = h;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, f ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, f ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
      const m = o.linear === false ? gl.NEAREST : gl.LINEAR;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, m);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, m);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (rb) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      if (rb) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    };
    resizers.set(t, allocate);
    allocate(Math.max(1, width), Math.max(1, height));
    this.trash.push(() => { gl.deleteTexture(tex); gl.deleteFramebuffer(fbo); if (rb) gl.deleteRenderbuffer(rb); });
    return t;
  }

  /** Reallocate a target only when its size really changed. */
  resize(t: Target, width: number, height: number) {
    if (t.width !== width || t.height !== height) resizers.get(t)!(width, height);
  }

  mesh(attributes: Record<string, Attribute>, locations: readonly string[], index?: Uint16Array | Uint32Array): Mesh {
    const { gl } = this;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buffers = new Map<string, WebGLBuffer>();
    let count = 0;
    let instances = 0;
    locations.forEach((name, loc) => {
      const a = attributes[name];
      const buf = gl.createBuffer()!;
      buffers.set(name, buf);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, a.data, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, a.size, gl.FLOAT, false, 0, 0);
      if (a.instanced) { gl.vertexAttribDivisor(loc, 1); instances = a.data.length / a.size; }
      else count = a.data.length / a.size;
    });
    let ib: WebGLBuffer | null = null;
    if (index) {
      ib = gl.createBuffer()!;
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
      count = index.length;
    }
    gl.bindVertexArray(null);
    const long = index instanceof Uint32Array;
    const dispose = () => { gl.deleteVertexArray(vao); buffers.forEach((b) => gl.deleteBuffer(b)); if (ib) gl.deleteBuffer(ib); };
    this.trash.push(dispose);
    const forget = () => { dispose(); this.trash = this.trash.filter((fn) => fn !== dispose); };
    const mesh: Mesh = {
      vao, count, instances, indexed: !!index, dispose: forget,
      update: (name, data) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers.get(name)!);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      },
    };
    longIndex.set(mesh, long);
    return mesh;
  }

  /** Draw a mesh, or a fullscreen triangle when none is given. */
  draw(mesh?: Mesh, mode?: number, instances?: number) {
    const { gl } = this;
    if (!mesh) {
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return;
    }
    gl.bindVertexArray(mesh.vao);
    const m = mode ?? gl.TRIANGLES;
    const k = instances ?? mesh.instances;
    const type = longIndex.get(mesh) ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    if (mesh.instances) mesh.indexed ? gl.drawElementsInstanced(m, mesh.count, type, 0, k) : gl.drawArraysInstanced(m, 0, mesh.count, k);
    else mesh.indexed ? gl.drawElements(m, mesh.count, type, 0) : gl.drawArrays(m, 0, mesh.count);
    gl.bindVertexArray(null);
  }

  /** Aim at a target, or at the canvas when null, and clear it. */
  begin(t: Target | null, clear: readonly number[] | null = [0, 0, 0, 0]) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    gl.viewport(0, 0, t ? t.width : this.canvas.width, t ? t.height : this.canvas.height);
    if (clear) {
      gl.clearColor(clear[0], clear[1], clear[2], clear[3]);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    }
  }

  blend(mode: 'off' | 'over' | 'add') {
    const { gl } = this;
    if (mode === 'off') return gl.disable(gl.BLEND);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, mode === 'over' ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
  }

  dispose() {
    this.trash.forEach((fn) => fn());
    this.trash = [];
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
const resizers = new WeakMap<Target, (w: number, h: number) => void>();
const longIndex = new WeakMap<Mesh, boolean>();

/* ==================================================================================== core/sim */

/**
 * A simulation you can scrub. Steps are a fixed length and snapshots are kept along the way, so
 * asking for any time gives the same state whether you played there, jumped there or went back.
 */
class Sim<S> {
  private state: S;
  private step = 0;
  private saved: S[] = [];
  constructor(
    private readonly cfg: {
      /** Seconds per step, e.g. 1/240. */
      dt: number;
      /** Snapshot every n steps. */
      every?: number;
      init: () => S;
      /** Advance `s` in place from time t to t + dt. */
      advance: (s: S, t: number, input: InputTrack) => void;
      clone: (s: S) => S;
    },
    private input: InputTrack,
  ) {
    this.state = cfg.init();
    this.saved[0] = cfg.clone(this.state);
  }
  private get every() {
    return this.cfg.every ?? 30;
  }
  /** The state at time t, quantised down to a whole step. Treat it as read-only. */
  at(t: number): S {
    const want = Math.max(0, Math.floor(t / this.cfg.dt + 1e-6));
    if (want < this.step || want - this.step > this.every * 2) {
      const slot = Math.min(Math.floor(want / this.every), this.saved.length - 1);
      if (want < this.step || slot * this.every > this.step) {
        this.state = this.cfg.clone(this.saved[slot]);
        this.step = slot * this.every;
      }
    }
    while (this.step < want) {
      this.cfg.advance(this.state, this.step * this.cfg.dt, this.input);
      this.step++;
      if (this.step % this.every === 0) this.saved[this.step / this.every] ??= this.cfg.clone(this.state);
    }
    return this.state;
  }
  /** Forget everything computed after time t (new input arrived there). */
  forget(t: number) {
    const step = Math.max(0, Math.floor(t / this.cfg.dt));
    this.saved.length = Math.min(this.saved.length, Math.floor(step / this.every) + 1);
    if (this.step > step) {
      const slot = this.saved.length - 1;
      this.state = this.cfg.clone(this.saved[slot]);
      this.step = slot * this.every;
    }
  }
}

/* ================================================================================== core/color */

/** Any CSS colour to [r, g, b, a], 0..1, still gamma-encoded. */
function rgba(css: string): [number, number, number, number] {
  let hit = colorCache.get(css);
  if (!hit) {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    hit = [r / 255, g / 255, b / 255, a / 255];
    colorCache.set(css, hit);
  }
  return hit;
}
const colorCache = new Map<string, [number, number, number, number]>();

/** The same, in linear light and premultiplied: what shaders should do their sums in. */
function linear(css: string): [number, number, number, number] {
  const [r, g, b, a] = rgba(css);
  const f = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * a;
  return [f(r), f(g), f(b), a];
}

/* ==================================================================================== core/sdf */

/**
 * Signed distance field of a coverage bitmap, in pixels, negative inside.
 * Exact Euclidean transform (Felzenszwalb & Huttenlocher), with antialiased edges kept to sub-pixel.
 */
function distanceField(r: Pick<Raster, 'data' | 'width' | 'height'>): Float32Array {
  const { data, width: w, height: h } = r;
  const n = w * h;
  const far = 1e20;
  const out = new Float64Array(n);
  const inn = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = data[i] / 255;
    if (a <= 0) { out[i] = far; }
    else if (a >= 1) { inn[i] = far; }
    else {
      const d = 0.5 - a;
      out[i] = d > 0 ? d * d : 0;
      inn[i] = d < 0 ? d * d : 0;
    }
  }
  transform(out, w, h);
  transform(inn, w, h);
  const sd = new Float32Array(n);
  for (let i = 0; i < n; i++) sd[i] = Math.sqrt(out[i]) - Math.sqrt(inn[i]);
  return sd;
}

function transform(grid: Float64Array, w: number, h: number) {
  const m = Math.max(w, h);
  const f = new Float64Array(m);
  const v = new Uint32Array(m);
  const z = new Float64Array(m + 1);
  const pass = (offset: number, stride: number, len: number) => {
    v[0] = 0;
    z[0] = -1e20;
    z[1] = 1e20;
    f[0] = grid[offset];
    for (let q = 1, k = 0; q < len; q++) {
      f[q] = grid[offset + q * stride];
      let s: number;
      do {
        const p = v[k];
        s = (f[q] - f[p] + q * q - p * p) / (2 * (q - p));
      } while (s <= z[k] && --k > -1);
      k++;
      v[k] = q;
      z[k] = s;
      z[k + 1] = 1e20;
    }
    for (let q = 0, k = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      const p = v[k];
      grid[offset + q * stride] = f[p] + (q - p) * (q - p);
    }
  };
  for (let x = 0; x < w; x++) pass(x, w, h);
  for (let y = 0; y < h; y++) pass(y * w, 1, w);
}

/* ================================================================================== core/glyph */

/** Text measured the way typesetters see it: grapheme by grapheme, Chinese and Latin alike. */
interface Glyph {
  /** One grapheme: 字, A, é, 👨‍👩‍👧. */
  ch: string;
  /** Left edge of the advance box and the baseline, in px, relative to the block's top left. */
  x: number;
  y: number;
  /** Advance width, tracking excluded. */
  w: number;
  line: number;
  /** Order within the text, spaces not counted. This is what stagger uses. */
  i: number;
  cjk: boolean;
}
interface TextBlock {
  glyphs: Glyph[];
  lines: { x: number; y: number; w: number; from: number; to: number }[];
  /** Size of the block and of the em. */
  width: number;
  height: number;
  size: number;
  /** Distance from baseline to the top and bottom of the ink that this font can produce. */
  ascent: number;
  descent: number;
}
interface TextSpec {
  font: string;
  size: number;
  /** Extra space between glyphs, in em. */
  tracking?: number;
  /** Baseline to baseline, in em. */
  leading?: number;
  /** Wrap at this width in px. */
  width?: number;
  align?: 'left' | 'center' | 'right';
}

let seg: Intl.Segmenter | null | undefined;
function graphemes(s: string): string[] {
  seg ??= typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('zh-Hant', { granularity: 'grapheme' }) : null;
  return seg ? Array.from(seg.segment(s), (p) => p.segment) : Array.from(s);
}

const isCjk = (ch: string) => /[\u2e80-\u303f\u3040-\u30ff\u3100-\u312f\u31a0-\u31ef\u3400-\u9fff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef]|[\ud840-\ud888]/.test(ch);

/* Kinsoku: what may not begin a line, and what may not end one. */
const noStart = new Set('、。，．・：；？！）〕］｝〉》」』】〗〙〞’”…‥—～ー々!),.:;?]}%‰℃');
const noEnd = new Set('（〔［｛〈《「『【〖〘〝‘“([{$£¥#');

let pen: CanvasRenderingContext2D | undefined;
/** A shared 2D context for measuring. */
function measurer(spec: string, px: number): CanvasRenderingContext2D {
  pen ??= document.createElement('canvas').getContext('2d')!;
  pen.font = fontAt(spec, px);
  return pen;
}

/** Break, measure and place text. Newlines are honoured; Latin words stay whole. */
function layoutText(source: string, spec: TextSpec): TextBlock {
  const { font, size, tracking = 0, leading = 1.2, width = Infinity, align = 'left' } = spec;
  const ctx = measurer(font, size);
  const gap = tracking * size;
  type Atom = { chars: string[]; ws: number[]; w: number; space: boolean };
  const box = ctx.measureText('國Ågj');
  const ascent = box.actualBoundingBoxAscent;
  const descent = box.actualBoundingBoxDescent;

  const rows: Atom[][] = [];
  for (const para of source.split('\n')) {
    // 1. atoms: a CJK glyph, a Latin word, or a run of spaces
    const atoms: Atom[] = [];
    let word: string[] = [];
    const push = (chars: string[], space = false) => {
      if (!chars.length) return;
      const ws = chars.map((c, k) => {
        if (space || k === chars.length - 1) return ctx.measureText(c).width;
        return ctx.measureText(c + chars[k + 1]).width - ctx.measureText(chars[k + 1]).width; // keeps kerning
      });
      atoms.push({ chars, ws, w: ws.reduce((a, b) => a + b + gap, 0), space });
    };
    for (const ch of graphemes(para)) {
      if (/^\s$/.test(ch)) { push(word); word = []; push([ch], true); }
      else if (isCjk(ch)) { push(word); word = []; push([ch]); }
      else word.push(ch);
    }
    push(word);
    // 2. lines
    let row: Atom[] = [];
    let used = 0;
    const flush = () => {
      while (row.length && row[row.length - 1].space) row.pop();
      rows.push(row);
      row = [];
      used = 0;
    };
    for (const a of atoms) {
      if (used + a.w - gap > width + 0.01 && row.some((r) => !r.space) && !a.space) {
        const carry: Atom[] = [];
        const solid = () => row.filter((r) => !r.space).length;
        // Move atoms down until the break is legal on both sides.
        let head = a;
        while (solid() > 1) {
          const tail = row[row.length - 1];
          if (tail.space) break;
          if (!noStart.has(head.chars[0]) && !noEnd.has(tail.chars[tail.chars.length - 1])) break;
          carry.unshift(row.pop()!);
          head = tail;
        }
        flush();
        for (const c of carry) { row.push(c); used += c.w; }
      }
      if (!row.length && a.space) continue;
      row.push(a);
      used += a.w;
    }
    flush();
  }

  // 3. place
  const lineH = leading * size;
  const lines: TextBlock['lines'] = [];
  const glyphs: Glyph[] = [];
  const widths = rows.map((r) => r.reduce((w, a) => w + a.w, 0) - (r.length ? gap : 0));
  const full = Math.max(0, ...widths);
  const outer = width === Infinity ? full : Math.max(width, full);
  rows.forEach((r, k) => {
    let x = align === 'left' ? 0 : align === 'center' ? (outer - widths[k]) / 2 : outer - widths[k];
    const y = ascent + k * lineH;
    const from = glyphs.length;
    lines.push({ x, y, w: widths[k], from, to: from });
    for (const a of r) {
      a.chars.forEach((ch, q) => {
        if (!a.space) glyphs.push({ ch, x, y, w: a.ws[q], line: k, i: glyphs.length, cjk: isCjk(ch) });
        x += a.ws[q] + gap;
      });
    }
    lines[k].to = glyphs.length;
  });
  return { glyphs, lines, width: outer, height: ascent + descent + (rows.length - 1) * lineH, size, ascent, descent };
}

/** The largest size at which the text fits a box, wrapping allowed. */
function fitText(source: string, spec: Omit<TextSpec, 'size' | 'width'>, box: { width: number; height: number; max?: number; wrap?: boolean }): TextBlock {
  let lo = 4;
  let hi = box.max ?? Math.max(box.width, box.height) * 1.5;
  const tryAt = (size: number) => layoutText(source, { ...spec, size, width: box.wrap === false ? undefined : box.width });
  const words = (b: TextBlock) => b.lines.every((l) => l.w <= box.width + 0.5);
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const b = tryAt(mid);
    if (b.height <= box.height && words(b)) lo = mid;
    else hi = mid;
  }
  return tryAt(lo);
}

/** Coverage of one string drawn at a size, cropped to its ink plus padding. */
interface Raster {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  /** Where the glyph's origin (left edge, baseline) sits inside the bitmap. */
  ox: number;
  oy: number;
}

/* ============================================================================= pieces/slitscan */

/**
 * Slitscan: a rigid block of type, one word on each side, seen through a slit in time.
 *
 * Every pixel ray-casts the same solid object, but at its own moment: t minus the delay its place on
 * the screen is given by a time map. Nothing is bent. The ribbons are what a turning object looks like
 * when the top of the picture is newer than the bottom, and they vanish by themselves once it rests.
 * There is no frame history, so any moment can be asked for in any order.
 */
const params = {
  front: text('過去', '正面的字', { max: 30, hint: '先出現的一面' }),
  back: text('現在', '背面的字', { max: 30, hint: '甩過去之後留下的一面，留空時兩面相同' }),
  font: font('900 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  ground: color('#1733d6', '底色', { clear: true, hint: '可設為透明' }),
  ink: color('#f3ead9', '字色'),
  edge: color('#ff4a1c', '側面', { hint: '字的厚度，只在轉動時露出' }),
  lag: num(0.7, '時間差', { min: 0, max: 1.6, step: 0.05, unit: '秒', hint: '畫面最早與最晚處相差的時間，0 = 剛體' }),
  map: pick('fall', '時間分布', { fall: '由上而下', core: '中央向外', slant: '斜向', ring: '放射', weave: '交錯橫帶' }, { hint: '哪裡先、哪裡後' }),
  steps: num(0, '分段', { min: 0, max: 40, step: 1, unit: '段', hint: '把時間切成整段，0 = 連續' }),
  depth: num(0.34, '厚度', { min: 0, max: 0.6, step: 0.01 }),
  size: num(1, '字級', { min: 0.5, max: 1.5, unit: '×', hint: '1 = 剛好填滿畫面，超過會出血' }),
  lens: num(0.5, '透視', { min: 0, max: 1, hint: '越高越像貼近的廣角' }),
  shutter: num(20, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};
type Options = Values<typeof params> & CommonOptions;

const maps = { fall: 0, core: 1, slant: 2, ring: 3, weave: 4 } as const;
/** Tracks as they are packed for the shader, two texels of four. */
const channels = ['turn', 'roll', 'nod', 'scale', 'slide', 'lift', 'dive'] as const;
const STRIP = 2048; // moments a track is sampled at
const PAST = 256; // steps of pointer history a pixel can look back on
const TICK = 1 / 120;
const SIDE = 1024; // longest side of the lettering's distance field

function score({ lag }: Options): Score {
  const a = 1.65; // the leading row reads the front word
  const go = a + lag + 0.7; // every row has arrived and has been read
  const b = go + 2.05;
  const hold = b + lag + 1.35;
  const out = 1;
  return {
    tracks: {
      turn: {
        label: '轉身', unit: '°',
        keys: [{ t: 0, v: -360, e: [0.5, 0.1, 0.3, 1] }, { t: 1.25, v: 14, e: curves.swing }, { t: a, v: 0, e: 'linear' }, { t: go, v: -5, e: [0.45, 0, 0.55, 1] },
          { t: go + 0.6, v: -38, e: [0.46, 0, 0.42, 1] }, { t: go + 1.7, v: 558, e: curves.swing }, { t: b, v: 540, e: 'linear' }, { t: hold + out, v: 548 }],
      },
      roll: { label: '傾斜', unit: '°', keys: [{ t: 0.1, v: 22, e: curves.settle }, { t: a - 0.1, v: 0 }, { t: go + 0.1, v: 0, e: curves.swing }, { t: go + 0.66, v: -8, e: curves.swing }, { t: go + 1.2, v: 12, e: curves.swing }, { t: b, v: 0 }] },
      nod: { label: '俯仰', unit: '°', keys: [{ t: go, v: 0, e: curves.swing }, { t: go + 0.6, v: 12, e: curves.swing }, { t: go + 1.2, v: -16, e: curves.settle }, { t: b, v: 0 }] },
      scale: { label: '大小', unit: '×', keys: [{ t: 0, v: 1.3, e: curves.settle }, { t: a, v: 1 }, { t: go + 0.1, v: 1, e: curves.swing }, { t: go + 0.65, v: 0.92, e: curves.swing }, { t: go + 1.2, v: 1.5, e: curves.swing }, { t: b, v: 0.985, e: 'linear' }, { t: hold, v: 1.01 }] },
      lift: { label: '升降', keys: [{ t: 0.1, v: -0.9, e: [0.4, 0, 0.35, 1] }, { t: 1.15, v: 0.1, e: curves.swing }, { t: a, v: 0 }, { t: go, v: 0, e: curves.swing }, { t: go + 0.7, v: -0.3, e: [0.5, 0, 0.5, 1] }, { t: go + 1.65, v: 0.34, e: [0.5, 0, 0.4, 1] }, { t: b, v: 0 }] },
      slide: { label: '橫移', keys: [{ t: go + 0.1, v: 0, e: curves.swing }, { t: go + 0.66, v: -0.06, e: curves.swing }, { t: go + 1.2, v: 0.1, e: curves.swing }, { t: b, v: 0 }] },
      dive: { label: '鑽進筆畫', keys: [{ t: 0, v: 1, e: [0.3, 0, 0.2, 1] }, { t: 1.1, v: 0 }, { t: hold, v: 0, e: [0.72, 0, 0.6, 1] }, { t: hold + out, v: 1 }] },
    },
    marks: [{ t: a, label: '正面' }, { t: a + lag, label: '末列到位' }, { t: go + 1.05, label: '甩動' }, { t: b, label: '背面' }, { t: b + lag, label: '末列到位' }],
    hold,
    end: hold + out + lag,
  };
}

const slitFrag = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D words;    // r: front word, g: back word; signed distance in stage units
uniform sampler2D strip;    // the score, sampled: row 0 and 1 hold four tracks each
uniform sampler2D past;     // yaw and nod added by the pointer, newest first
uniform vec2 res, extent;
uniform float now, rate, newest, live, lag, steps, open, thick, cam, size, samples, settle;
uniform int map, steady;   // steady: march steps
uniform vec4 ground, ink, edge;
uniform vec3 aimA, aimB;    // the roomiest spot in each word's strokes, and how far to zoom to fill the frame with it
${glslKit}
const float RAD = 0.017453292;

float slitIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

/* How late this place is, 0..1. */
float lateness(vec2 p) {
  float wide = res.x / res.y, v = 0.5 - 0.5 * p.y, d;
  if (map == 0) d = v;
  else if (map == 1) d = abs(p.y) * 0.62; // half the height to run through, so less delay for the same ribbon
  else if (map == 2) d = 0.62 * v + 0.38 * (0.5 + 0.5 * p.x / wide);
  else if (map == 3) d = length(p) / length(vec2(wide, 1.0));
  else { float band = floor(clamp(v, 0.0, 0.9999) * 10.0); d = mod(band, 2.0) < 0.5 ? band / 22.0 : 1.0 - (9.0 - band) / 22.0; }
  d = clamp(d, 0.0, 1.0);
  return steps > 0.5 ? floor(min(d, 0.9999) * steps) / max(steps - 1.0, 1.0) : d;
}
vec4 track(float t, int row) {
  float x = clamp(t * rate, 0.0, ${STRIP - 1}.0), i = min(floor(x), ${STRIP - 2}.0);
  return mix(texelFetch(strip, ivec2(i, row), 0), texelFetch(strip, ivec2(i + 1.0, row), 0), x - i);
}
vec2 hand(float t) {
  float x = clamp((newest - t) / ${TICK}, 0.0, ${PAST - 1}.0), i = min(floor(x), ${PAST - 2}.0);
  return mix(texelFetch(past, ivec2(i, 0), 0), texelFetch(past, ivec2(i + 1.0, 0), 0), x - i).xy;
}
float word(vec2 p, float side) {
  vec2 d = textureLod(words, vec2(side * p.x, -p.y) / extent * 0.5 + 0.5, 0.0).rg;
  return side > 0.0 ? d.r : d.g;
}

/* The object as it was at time t, seen through screen point p. */
vec4 look(vec2 p, float t) {
  vec4 a = track(t, 0), b = track(t, 1);
  vec2 h = live > 0.5 ? hand(t) : vec2(0);
  float yaw = a.x * RAD + h.x, roll = a.y * RAD, nod = a.z * RAD + h.y;
  float cy = cos(yaw), sy = sin(yaw), cx = cos(nod), sx = sin(nod), cz = cos(roll), sz = sin(roll);
  // Object to world: turn, then nod, then roll.
  mat3 R = mat3(cz, sz, 0, -sz, cz, 0, 0, 0, 1) * mat3(1, 0, 0, 0, cx, sx, 0, -sx, cx) * mat3(cy, 0, -sy, 0, 1, 0, sy, 0, cy);

  p = (p - vec2(b.x * res.x / res.y, b.y) * (1.0 - clamp(b.z, 0.0, 1.0))) / (a.w * size);
  // Diving scales the picture about a spot that lies inside a stroke, wherever that spot is right now.
  vec3 aim = mix(aimB, aimA, smoothstep(-0.35, 0.35, cy));
  vec3 spot = R * vec3(aim.xy, thick * clamp(cy * 4.0, -1.0, 1.0));
  float zoom = exp(-b.z * aim.z);
  p = p * zoom + spot.xy * (cam - thick) / (cam - spot.z) * (1.0 - zoom);
  float px = 2.0 / res.y / (a.w * size) * zoom;

  vec3 ro = vec3(0, 0, cam) * R, rd = vec3(p, thick - cam) * R;
  rd += vec3(1e-6);
  vec3 box = vec3(extent, thick), k = 1.0 / rd, m = -ro * k, w = abs(k) * box;
  vec3 e0 = m - w, e1 = m + w;
  float t0 = max(max(e0.x, e0.y), e0.z), t1 = min(min(e1.x, e1.y), e1.z);
  if (t0 >= t1) return ground;
  vec3 q = ro + rd * t0;
  float side = q.z >= 0.0 ? 1.0 : -1.0;
  // A sheet of ground colour lies between the two words, so neither shows through the other.
  // It has no edge, or slivers of the far word would peek out beside the near one.
  if (m.z > t0) t1 = min(t1, m.z);
  else if (m.z > 0.0) return ground;

  float d = word(q.xy, side), seen = 0.0;
  if (e0.z >= t0) seen = clamp(0.5 - d / px, 0.0, 1.0);
  if (seen >= 1.0) return ink;
  float run = 1.0 / length(rd.xy), s = t0, near = 9.0, before = d;
  bool hit = d < 0.0 && seen == 0.0;
  for (int i = 0; i < steady && !hit; i++) {
    s += max(d, px * 0.4) * run;
    if (s > t1) break;
    d = word(ro.xy + rd.xy * s, side);
    if (d < px * 0.15) hit = true;
    if (d < before) near = min(near, d / px);
    before = d;
  }
  float wall = hit ? 1.0 : clamp(0.5 - near, 0.0, 1.0);
  return mix(mix(ground, edge, wall), ink, seen);
}

void main() {
  vec4 sum = vec4(0), lo = vec4(9), hi = vec4(-9);
  float n = 0.0, seed = slitIgn(gl_FragCoord.xy);
  for (float i = 0.0; i < samples; i++) {
    // Flat ink: once the first few looks agree, the pixel is settled.
    if (i == settle && all(lessThan(hi - lo, vec4(0.002)))) break;
    vec2 j = samples > 1.0 ? fract(vec2(0.7548777, 0.5698403) * (i + 0.5)) - 0.5 : vec2(0);
    vec2 p = ((gl_FragCoord.xy + j) * 2.0 - res) / res.y;
    float when = samples > 1.0 ? fract(seed + i * 0.6180340) - 0.5 : 0.0;
    vec4 c = look(p, now + when * open - lateness(p) * lag);
    lo = min(lo, c); hi = max(hi, c); sum += c; n++;
  }
  sum /= n;
  o = vec4((toSrgb(sum.rgb / max(sum.a, 1e-4)) + dither(gl_FragCoord.xy)) * sum.a, sum.a);
}`;

interface Lettering { x: number; y: number; draw(ctx: CanvasRenderingContext2D, ppu: number): void }

/** Set a word as large as the stage allows, then centre it on its ink rather than on its metrics. */
function typeset(source: string, spec: string, aspect: number): Lettering {
  const U = 200;
  const block = fitText(source, { font: spec, leading: 1.02, tracking: -0.02, align: 'center' }, { width: aspect * U, height: U, max: U * 1.4 });
  const pen = document.createElement('canvas').getContext('2d')!;
  pen.font = fontAt(spec, block.size);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const g of block.glyphs) {
    const m = pen.measureText(g.ch);
    x0 = Math.min(x0, g.x - m.actualBoundingBoxLeft);
    x1 = Math.max(x1, g.x + m.actualBoundingBoxRight);
    y0 = Math.min(y0, g.y - m.actualBoundingBoxAscent);
    y1 = Math.max(y1, g.y + m.actualBoundingBoxDescent);
  }
  if (!(x1 > x0 && y1 > y0)) return { x: 0.1, y: 0.1, draw: () => {} };
  const fill = 0.94;
  const k = Math.min((2 * aspect * fill) / (x1 - x0), (2 * fill) / (y1 - y0)); // stage units per layout px
  return {
    x: ((x1 - x0) / 2) * k,
    y: ((y1 - y0) / 2) * k,
    draw(ctx, ppu) {
      const f = k * ppu;
      ctx.font = fontAt(spec, block.size * f);
      for (const g of block.glyphs) ctx.fillText(g.ch, ctx.canvas.width / 2 + (g.x - (x0 + x1) / 2) * f, ctx.canvas.height / 2 + (g.y - (y0 + y1) / 2) * f);
    },
  };
}

/** Both words as one two-channel distance field, plus the spot in each where a stroke is widest. */
function engrave(o: Options, aspect: number) {
  const both = [o.front.trim() || o.back, o.back.trim() || o.front].map((word) => typeset(word, o.font, aspect));
  const margin = 0.05;
  const extent = [Math.max(both[0].x, both[1].x) + margin, Math.max(both[0].y, both[1].y) + margin];
  const ppu = SIDE / 2 / Math.max(extent[0], extent[1]);
  const width = Math.ceil(extent[0] * 2 * ppu);
  const height = Math.ceil(extent[1] * 2 * ppu);
  const data = new Float32Array(width * height * 2);
  const reach = Math.hypot(aspect, 1);
  const aims = both.map((word, c) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    word.draw(ctx, ppu);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const ink = new Uint8ClampedArray(width * height);
    for (let i = 0; i < ink.length; i++) ink[i] = rgba[i * 4 + 3] * 1.04; // emoji are not quite opaque
    const d = distanceField({ data: ink, width, height });
    let best = -Infinity, spot = [0, 0], room = 0.02;
    for (let i = 0; i < d.length; i++) {
      const u = d[i] / ppu;
      data[i * 2 + c] = u;
      if (u >= 0) continue;
      const x = ((i % width) + 0.5) / ppu - extent[0];
      const y = extent[1] - (((i / width) | 0) + 0.5) / ppu;
      const worth = -u * (1 - 0.35 * (Math.hypot(x, y) / reach)); // wide, and not too far out
      if (worth > best) { best = worth; spot = [x, y]; room = -u; }
    }
    return [c ? -spot[0] : spot[0], spot[1], Math.log((reach * 1.3) / room)];
  });
  return { data, width, height, extent, aims };
}

/** A small table of 32-bit floats the shader reads texel by texel. Half floats would show as steps in a turn. */
function floatTable(g: GL, width: number, height: number) {
  const { gl } = g;
  const tex = gl.createTexture()!;
  const table: Tex & { data: Float32Array; send(): void } = {
    tex, width, height,
    data: new Float32Array(width * height * 4),
    send() {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.FLOAT, table.data);
    },
  };
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  return table;
}

/** What the finger has done to the object, with a short memory of where it was. */
interface Grip {
  yaw: number; nod: number; vYaw: number; vNod: number;
  held: boolean; x: number; y: number; fromYaw: number; fromNod: number; rest: number;
  /** Rings of the last PAST steps. */
  yaws: Float32Array; nods: Float32Array; head: number;
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const program = g.program(quadVert, slitFrag);
  const strip = floatTable(g, STRIP, 2);
  const past = floatTable(g, PAST, 1);
  let words: Tex | null = null;
  let extent = [1, 1];
  let aims = [[0, 0, 1], [0, 0, 1]];
  let shown: Score | null = null;

  const sim = new Sim<Grip>({
    dt: TICK,
    init: () => ({ yaw: 0, nod: 0, vYaw: 0, vNod: 0, held: false, x: 0, y: 0, fromYaw: 0, fromNod: 0, rest: 0, yaws: new Float32Array(PAST), nods: new Float32Array(PAST), head: 0 }),
    clone: (s) => ({ ...s, yaws: s.yaws.slice(), nods: s.nods.slice() }),
    advance(s, t, input: InputTrack) {
      const q = input.at(t);
      if (q.down && !s.held) { s.x = q.x; s.y = q.y; s.fromYaw = s.yaw; s.fromNod = s.nod; }
      // Let go: coast a little, then come to rest on whichever word is nearer.
      if (!q.down && s.held) s.rest = Math.round((s.yaw + s.vYaw * 0.16) / Math.PI) * Math.PI;
      s.held = q.down;
      const toYaw = q.down ? s.fromYaw + (q.x - s.x) * Math.PI * 1.7 : s.rest;
      const toNod = q.down ? s.fromNod + (q.y - s.y) * 1.5 : 0;
      const stiff = q.down ? 560 : 95;
      const drag = q.down ? 44 : 11;
      s.vYaw += (stiff * (toYaw - s.yaw) - drag * s.vYaw) * TICK;
      s.vNod += (stiff * (toNod - s.nod) - drag * s.vNod) * TICK;
      s.yaw += s.vYaw * TICK;
      s.nod += s.vNod * TICK;
      s.head = (s.head + 1) % PAST;
      s.yaws[s.head] = s.yaw;
      s.nods[s.head] = s.nod;
    },
  }, host.input);

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.front + o.back);
      if (['*', 'size', 'font', 'front', 'back'].some((k) => changed.has(k)) && host.width && host.height) {
        const e = engrave(o, host.width / host.height);
        if (words) g.gl.deleteTexture(words.tex);
        words = g.texture({ data: e.data, width: e.width, height: e.height, channels: 2 });
        ({ extent, aims } = e);
      }
      return 1;
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      if (!words) return;
      const rate = (STRIP - 1) / Math.max(s.end, 0.1);
      if (shown !== s) {
        // The easing has to be read at a different moment in every row, so the whole score goes to the GPU.
        shown = s;
        for (let i = 0; i < STRIP; i++) channels.forEach((id, c) => { strip.data[((c >> 2) * STRIP + i) * 4 + (c & 3)] = at(s, id, i / rate); });
        strip.send();
      }
      const open = o.shutter / 360 / 24;
      const live = host.input.touches.length > 0;
      const newest = Math.max(0, Math.floor((clock + open / 2) / TICK) + 1) * TICK;
      if (live) {
        const grip = sim.at(newest);
        for (let i = 0; i < PAST; i++) {
          const k = (grip.head - i + PAST) % PAST;
          past.data[i * 4] = grip.yaws[k];
          past.data[i * 4 + 1] = grip.nods[k];
        }
        past.send();
      }
      g.blend('off');
      g.begin(null);
      program.use({
        words, strip, past, res: [g.canvas.width, g.canvas.height], extent,
        now: t, rate, newest: newest + t - clock, live: live ? 1 : 0, lag: o.lag, steps: o.steps, open, map: maps[o.map as keyof typeof maps],
        thick: Math.max(o.depth / 2, 0.002), cam: Math.max(1.4, extent[0]) * (5.6 - 4 * o.lens), size: o.size, samples: still ? 24 : quality > 0.8 ? 7 : quality > 0.5 ? 5 : 4, settle: still ? 8 : 3, steady: still ? 64 : 28,
        ground: linear(o.ground), ink: linear(o.ink), edge: linear(o.edge), aimA: aims[0], aimB: aims[1],
      });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

const slitscan = define({
  id: 'slitscan',
  params,
  score,
  mount,
  poster: 0.7,
  ratio: 0.625,
  interactive: 'press',
  settle: 3.2,
  say: (o) => [o.front, o.back].filter(Boolean).join('，'),
});

export type SlitscanOptions = NonNullable<Parameters<typeof slitscan>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { slitscan };
