/**
 * Ambiform  雙面
 * 同一座立體字，正面讀是一個詞，轉過去是另一個。
 *
 * Overshoot, MIT licence. One file, no dependencies.
 *
 *   import { ambiform } from './ambiform';
 *   const piece = ambiform('#stage', { front: '光陰' });   // a selector or an element
 *
 * piece.play() pause() replay() seek(seconds) set({ option: value }) on('end', fn) destroy()
 * piece.score lists every keyframe; pass { score: { tracks: { … } } } to retime it.
 * It fills its container. A container without a height gets 1.6:1.
 *
 * Options
 *   front    '光陰'                  text, up to 5             正面的字：直排，由上而下
 *   side     '似箭'                  text, up to 5             側面的字：字數不同時，短的一邊會重複補滿
 *   font     CSS font without a size   字體
 *            '900 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   paint    '#c9405f'               color                     空間顏色：牆與地板同一個顏色，層次全部來自光
 *   stone    '#f6e7da'               color                     立體字顏色
 *   sunA     '#ffdcb0'               color                     正面的光
 *   sunB     '#a9b4ff'               color                     側面的光
 *   sun      15                      6–40 °                    日照角度：越低，牆上的影子越長越清楚
 *   soft     0.35                    0–1                       影子柔邊
 *   grain    0.5                     0–1                       灰泥顆粒
 *   zoom     1                       0.6–1.6 ×                 取景
 *   shutter  180                     0–360 °                   快門角度：動態模糊的長度，0 = 關閉
 *   room     true                    true | false              牆與地板：關閉時只留下立體字，背景透明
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

/**
 * True motion blur: draw the scene several times across the open shutter and average in linear light.
 * `degrees` is a film shutter angle at 24 fps (180 = 1/48 s).
 */
class Shutter {
  private sum: Target;
  private scene: Target;
  private add: Program;
  private out: Program;
  constructor(private g: GL, o: { depth?: boolean } = {}) {
    this.scene = g.target(4, 4, { float: true, depth: o.depth });
    this.sum = g.target(4, 4, { float: true });
    this.add = g.program(quadVert, `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; uniform float weight; out vec4 o;
void main() { o = texture(src, uv) * weight; }`);
    this.out = g.program(quadVert, `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; out vec4 o;${glslKit}
void main() { vec4 c = texture(src, uv); vec3 s = c.a > 0.0 ? toSrgb(c.rgb / c.a) : vec3(0.0); o = vec4((s + dither(gl_FragCoord.xy)) * c.a, c.a); }`);
  }
  /**
   * Call `scene(t)` for each sub-frame. It must draw linear, premultiplied colour into the bound target.
   * Sub-frames are centred on t, so a paused frame does not lean into the past.
   */
  expose(t: number, degrees: number, samples: number, scene: (t: number, target: Target) => void) {
    const { g } = this;
    const w = g.canvas.width;
    const h = g.canvas.height;
    g.resize(this.scene, w, h);
    const n = degrees <= 0 ? 1 : Math.max(1, Math.round(samples));
    if (n > 1) {
      g.resize(this.sum, w, h);
      g.begin(this.sum);
    }
    const open = degrees / 360 / 24;
    for (let i = 0; i < n; i++) {
      g.blend('off');
      g.begin(this.scene);
      scene(n > 1 ? t + ((i + 0.5) / n - 0.5) * open : t, this.scene);
      if (n > 1) {
        g.gl.disable(g.gl.DEPTH_TEST);
        g.blend('add');
        g.begin(this.sum, null);
        this.add.use({ src: this.scene, weight: 1 / n });
        g.draw();
      }
    }
    g.gl.disable(g.gl.DEPTH_TEST);
    g.blend('off');
    g.begin(null);
    this.out.use({ src: n > 1 ? this.sum : this.scene });
    g.draw();
  }
}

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

/* =================================================================================== core/rand */

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

/* ================================================================================== core/glyph */

let seg: Intl.Segmenter | null | undefined;
function graphemes(s: string): string[] {
  seg ??= typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('zh-Hant', { granularity: 'grapheme' }) : null;
  return seg ? Array.from(seg.segment(s), (p) => p.segment) : Array.from(s);
}

let pen: CanvasRenderingContext2D | undefined;
/** A shared 2D context for measuring. */
function measurer(spec: string, px: number): CanvasRenderingContext2D {
  pen ??= document.createElement('canvas').getContext('2d')!;
  pen.font = fontAt(spec, px);
  return pen;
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
function rasterize(ch: string, font: string, px: number, pad = 2): Raster {
  const m = measurer(font, px).measureText(ch);
  const ox = Math.ceil(m.actualBoundingBoxLeft) + pad;
  const oy = Math.ceil(m.actualBoundingBoxAscent) + pad;
  const width = Math.max(1, ox + Math.ceil(m.actualBoundingBoxRight) + pad);
  const height = Math.max(1, oy + Math.ceil(m.actualBoundingBoxDescent) + pad);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.font = fontAt(font, px);
  ctx.fillText(ch, ox, oy);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const data = new Uint8ClampedArray(width * height);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
  return { data, width, height, ox, oy };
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

/* ============================================================================= pieces/ambiform */

/**
 * Ambiform: a tower of solids that reads one word from the front and another from the side.
 *
 * Every block is the intersection of two glyphs, one pushed through it along z and one along x.
 * The intersection is ray-marched from two distance fields, so any two words in any font work.
 * Two suns throw both readings onto the walls at the same time.
 */
const params = {
  front: text('光陰', '正面的字', { max: 5, hint: '直排，由上而下' }),
  side: text('似箭', '側面的字', { max: 5, hint: '字數不同時，短的一邊會重複補滿' }),
  font: font('900 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  paint: color('#c9405f', '空間顏色', { hint: '牆與地板同一個顏色，層次全部來自光' }),
  stone: color('#f6e7da', '立體字顏色'),
  sunA: color('#ffdcb0', '正面的光'),
  sunB: color('#a9b4ff', '側面的光'),
  sun: num(15, '日照角度', { min: 6, max: 40, step: 1, unit: '°', hint: '越低，牆上的影子越長越清楚' }),
  soft: num(0.35, '影子柔邊', { min: 0, max: 1 }),
  grain: num(0.5, '灰泥顆粒', { min: 0, max: 1 }),
  zoom: num(1, '取景', { min: 0.6, max: 1.6, unit: '×' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
  room: flag(true, '牆與地板', { hint: '關閉時只留下立體字，背景透明' }),
};
type Options = Values<typeof params> & CommonOptions;

const MAX = 5; // blocks the shader can hold
const CELL = 208; // distance-field pixels per block

function score(_: Options, n: number): Score {
  const land = 0.62;
  const last = (n - 1) * 0.13;
  const a = land + last; // the top block has landed
  return {
    tracks: {
      drop: { label: '落下', unit: '塊', each: 0.13, keys: [{ t: 0.1, v: 1, e: [0.4, 0, 0.75, 0.4] }, { t: land, v: 0, e: [0.3, 0.7, 0.6, 1] }, { t: land + 0.11, v: 0.035, e: [0.4, 0, 0.7, 0.4] }, { t: land + 0.22, v: 0 }] },
      sun: { label: '日照', keys: [{ t: 0.2, v: 0, e: curves.settle }, { t: a + 1.0, v: 1 }] },
      orbit: { label: '鏡頭繞行', unit: '°', keys: [{ t: 0, v: 60, e: 'linear' }, { t: a + 1.05, v: 44, e: [0.72, 0, 0.12, 1] }, { t: a + 2.1, v: 4, e: 'linear' }, { t: a + 5, v: -5 }] },
      rise: { label: '鏡頭高度', keys: [{ t: 0, v: 0.62, e: curves.settle }, { t: a + 1.05, v: 0.3, e: curves.swing }, { t: a + 2.15, v: 0.05 }] },
      dolly: { label: '鏡頭推近', keys: [{ t: 0, v: 1.18, e: curves.settle }, { t: a + 1.05, v: 1.06, e: [0.72, 0, 0.12, 1] }, { t: a + 2.15, v: 0.86 }] },
      twist: { label: '轉身', unit: '°', each: 0.09, keys: [{ t: a + 2.75, v: 0, e: [0.5, 0, 0.6, 0.2] }, { t: a + 2.95, v: -9, e: [0.3, 0, 0.1, 1] }, { t: a + 3.5, v: 99, e: curves.swing }, { t: a + 3.85, v: 90 }] },
      dusk: { label: '日落', keys: [{ t: a + 4.8 + last, v: 0, e: [0.5, 0, 0.9, 0.6] }, { t: a + 5.9 + last, v: 1 }] },
    },
    marks: [{ t: land, label: '落地' }, { t: a + 1.0, label: '兩面影子' }, { t: a + 2.15, label: '正面' }, { t: a + 3.85 + last, label: '側面' }],
    hold: a + 4.6 + last,
    end: a + 6 + last,
  };
}

const frag = `#version 300 es
precision highp float;
#define MAX ${MAX}
in vec2 uv;
out vec4 o;
uniform sampler2D glyphs;      // r: front word, g: side word, distances in block units
uniform vec2 res, jitter;
uniform float count, room, soft, grain, still;
uniform vec4 blocks[MAX * 4];  // per sub-moment: lift, cos, sin, -
uniform vec3 eye, look;
uniform float fov;
uniform vec3 paint, stone, dirA, dirB, sunA, sunB, sky;
${glslKit}
const float WALL = 1.95;

float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}

int moment = 0;
/* One block: the front glyph pushed along z, the side glyph along x, intersected. */
float block(vec3 p, int k) {
  vec4 b = blocks[k + moment * MAX];
  p.y -= count - 0.5 - float(k) + b.x;
  p.xz = vec2(b.y * p.x - b.z * p.z, b.z * p.x + b.y * p.z);
  vec3 a = abs(p) - 0.5;
  float hull = length(max(a, 0.0)) + min(max(a.x, max(a.y, a.z)), 0.0);
  if (hull > 0.12) return hull;
  vec3 q = clamp(p, -0.496, 0.496);
  float row = (float(k) + 0.5 - q.y) / count;
  float A = textureLod(glyphs, vec2(q.x + 0.5, row), 0.0).r;
  float B = textureLod(glyphs, vec2(0.5 - q.z, row), 0.0).g;
  // Rounded maximum: a small worn edge that catches the light.
  float hi = max(A, B), lo = min(A, B);
  float e = max(0.014 - (hi - lo), 0.0) / 0.014;
  return max(hi + e * e * 0.0035, hull);
}
float solid(vec3 p) {
  float d = 1e3;
  int n = int(count);
  for (int k = 0; k < MAX; k++) { if (k >= n) break; d = min(d, block(p, k)); }
  return d;
}
/* Everything solid lives in one upright cylinder. Returns entry and exit, or x > y. */
vec2 bound(vec3 ro, vec3 rd) {
  float a = dot(rd.xz, rd.xz), b = dot(ro.xz, rd.xz), c = dot(ro.xz, ro.xz) - 0.53;
  float h = b * b - a * c;
  if (h < 0.0) return vec2(1.0, -1.0);
  h = sqrt(h);
  return vec2(max((-b - h) / a, 0.0), (-b + h) / a);
}
float shade(vec3 p, vec3 l) {
  vec2 seg = bound(p, l);
  if (seg.x > seg.y) return 1.0;
  float t = max(seg.x, 0.012), lit = 1.0;
  float k = mix(120.0, 9.0, soft);
  for (int i = 0; i < 44; i++) {
    float d = solid(p + l * t);
    lit = min(lit, 0.5 + 0.5 * k * d / max(t, 0.35));
    if (lit < 0.0) break;
    t += clamp(d, 0.012, 0.35);
    if (t > seg.y) break;
  }
  lit = clamp(lit, 0.0, 1.0);
  return lit * lit * (3.0 - 2.0 * lit);
}
vec3 normalAt(vec3 p) {
  vec2 e = vec2(0.006, -0.006);
  return normalize(e.xyy * solid(p + e.xyy) + e.yyx * solid(p + e.yyx) + e.yxy * solid(p + e.yxy) + e.xxx * solid(p + e.xxx));
}
/* What light is left in the corners where planes meet, and under the tower. */
float corner(vec3 p) {
  float a = 1.0;
  a *= 1.0 - 0.38 * exp(-max(p.y, 0.0) * 1.7) * step(0.01, p.y);
  a *= 1.0 - 0.34 * exp(-(p.x + WALL) * 1.5) * step(0.01, p.x + WALL);
  a *= 1.0 - 0.34 * exp(-(p.z + WALL) * 1.5) * step(0.01, p.z + WALL);
  return a;
}

void main() {
  vec2 px = gl_FragCoord.xy + jitter;
  // Each pixel looks at its own moment inside the open shutter: motion blur with a film-like grain.
  moment = int(floor(fract(h21(gl_FragCoord.xy * 0.731) + jitter.x * 1.7 + jitter.y * 2.3) * 4.0)) & 3;
  vec2 p = (px * 2.0 - res) / res.y;
  vec3 f = normalize(look - eye), r = normalize(cross(f, vec3(0, 1, 0))), u = cross(r, f);
  vec3 rd = normalize(f * fov + r * p.x + u * p.y);

  float far = 60.0;
  vec3 n = vec3(0);
  vec2 skin = vec2(0);
  if (room > 0.5) {
    if (rd.y < 0.0) { float t = -eye.y / rd.y; if (t < far) { far = t; n = vec3(0, 1, 0); skin = (eye + rd * t).xz; } }
    if (rd.x < 0.0) { float t = (-WALL - eye.x) / rd.x; if (t < far) { far = t; n = vec3(1, 0, 0); skin = (eye + rd * t).zy + 7.0; } }
    if (rd.z < 0.0) { float t = (-WALL - eye.z) / rd.z; if (t < far) { far = t; n = vec3(0, 0, 1); skin = (eye + rd * t).xy + 13.0; } }
  }

  bool hit = false;
  vec2 seg = bound(eye, rd);
  float t = seg.x;
  if (seg.x < seg.y) {
    for (int i = 0; i < 96; i++) {
      float d = solid(eye + rd * t);
      if (d < 0.0012) { hit = t < far; break; }
      t += max(d * 0.96, 0.002);
      if (t > seg.y || t > far) break;
    }
  }
  if (!hit && far > 59.0) { o = vec4(0); return; }

  vec3 pos = eye + rd * (hit ? t : far);
  float ao = 1.0;
  if (hit) {
    n = normalAt(pos);
    vec3 an = abs(n);
    skin = an.x > an.y && an.x > an.z ? pos.zy : an.y > an.z ? pos.xz : pos.xy;
    skin += 3.7;
    float occ = 0.0;
    for (int i = 1; i <= 4; i++) { float s = 0.05 * float(i * i) * 0.6; occ += (s - solid(pos + n * s)) / s * 0.28; }
    ao = clamp(1.0 - occ, 0.12, 1.0);
  } else {
    // Contact shadow of the lowest block.
    float d = solid(pos + n * 0.02);
    ao = corner(pos) * (1.0 - 0.45 * exp(-max(d, 0.0) * 5.0));
  }
  // Plaster: a soft trowelled unevenness and a fine tooth.
  float big = vnoise(skin * 2.1) * 0.6 + vnoise(skin * 5.3) * 0.4;
  float fine = vnoise(skin * 150.0) * 0.5 + vnoise(skin * 310.0) * 0.5;
  vec2 g = vec2(vnoise(skin * 90.0 + vec2(0.35, 0)) - vnoise(skin * 90.0), vnoise(skin * 90.0 + vec2(0, 0.35)) - vnoise(skin * 90.0));
  vec3 tan1 = normalize(abs(n.y) > 0.9 ? cross(n, vec3(0, 0, 1)) : cross(n, vec3(0, 1, 0)));
  vec3 bump = normalize(n + (tan1 * g.x + cross(n, tan1) * g.y) * 0.22 * grain);

  vec3 base = pos + n * 0.006;
  // Each sun arrives as a broad beam, brightest around the tower.
  vec3 c0 = pos - vec3(0.0, count * 0.5, 0.0);
  float beamA = 1.0 - 0.6 * smoothstep(0.9, 4.2, length(c0 - dirA * dot(c0, dirA)));
  float beamB = 1.0 - 0.6 * smoothstep(0.9, 4.2, length(c0 - dirB * dot(c0, dirB)));
  float la = max(dot(bump, dirA), 0.0), lb = max(dot(bump, dirB), 0.0);
  if (dot(n, dirA) > 0.0 && la > 0.0) la *= shade(base, dirA); else la = 0.0;
  if (dot(n, dirB) > 0.0 && lb > 0.0) lb *= shade(base, dirB); else lb = 0.0;

  vec3 own = hit ? stone : paint;
  vec3 tint = own * (1.0 + (big - 0.5) * 0.16 * grain + (fine - 0.5) * 0.2 * grain);
  // Light that has already bounced off painted walls comes back more saturated.
  vec3 bounce = own * paint * (0.42 + 0.5 * max(0.0, n.y * 0.4 + 0.5)) * dot(sunA + sunB, vec3(0.16));
  vec3 lit = tint * (la * beamA * sunA + lb * beamB * sunB + sky * ao * (0.7 + 0.3 * n.y)) + bounce * ao;
  // Gentle shoulder so sunlit planes keep their hue instead of clipping.
  lit = lit / (1.0 + max(max(lit.r, lit.g), lit.b) * 0.18);
  o = vec4(lit, 1.0);
}`;

/** Stack two words into one two-channel distance field, and mend rows where they cannot intersect. */
function carve(o: Options) {
  const a = graphemes(o.front.replace(/\s/g, '')).slice(0, MAX);
  const b = graphemes(o.side.replace(/\s/g, '')).slice(0, MAX);
  const n = Math.max(a.length, b.length, 1);
  const S = CELL;
  const data = new Float32Array(S * S * n * 2).fill(1);
  const mask = (ch: string | undefined): Uint8ClampedArray => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    if (ch) {
      const r = rasterize(ch, o.font, S * 1.5, 0);
      const src = document.createElement('canvas');
      src.width = r.width;
      src.height = r.height;
      const img = new ImageData(r.width, r.height);
      let x0 = r.width, x1 = 0, y0 = r.height, y1 = 0;
      for (let i = 0; i < r.data.length; i++) {
        img.data[i * 4 + 3] = r.data[i];
        if (r.data[i] > 127) { const x = i % r.width, y = (i / r.width) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
      }
      src.getContext('2d')!.putImageData(img, 0, 0);
      if (x1 > x0 && y1 > y0) {
        // Both glyphs must fill the block's height, or strokes of one would be cut by gaps in the other.
        const pad = S * 0.02;
        const h = S - pad * 2;
        const w = Math.min(S - pad * 2, ((x1 - x0) / (y1 - y0)) * h * 1.08);
        ctx.drawImage(src, x0, y0, x1 - x0, y1 - y0, (S - w) / 2, pad, w, h);
      }
    }
    const d = ctx.getImageData(0, 0, S, S).data;
    const out = new Uint8ClampedArray(S * S);
    for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3];
    return out;
  };
  for (let k = 0; k < n; k++) {
    const A = mask(a.length ? a[k % a.length] : undefined);
    const B = mask(b.length ? b[k % b.length] : undefined);
    // Where one glyph has a gap and the other has ink, nothing would be left standing.
    // Give the empty one a thin spine there, unless the gap is too small to notice.
    const inked = (m: Uint8ClampedArray) => Array.from({ length: S }, (_, y) => { for (let x = 0; x < S; x++) if (m[y * S + x] > 127) return true; return false; });
    const ia = inked(A);
    const ib = inked(B);
    const mend = (m: Uint8ClampedArray, own: boolean[], other: boolean[]) => {
      for (let y = 0; y < S; y++) {
        let to = y;
        while (to < S && !own[to] && other[to]) to++;
        if (to - y > S * 0.03) for (let r = Math.max(0, y - 1); r < Math.min(S, to + 1); r++) for (let x = (S * 0.46) | 0; x < S * 0.54; x++) m[r * S + x] = 255;
        y = Math.max(y, to);
      }
    };
    mend(A, ia, ib);
    mend(B, ib, ia);
    [A, B].forEach((m, c) => {
      const d = distanceField({ data: m, width: S, height: S });
      // A light blur takes the pixel staircase out of slanted strokes without moving their edges.
      for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
          let sum = 0;
          for (let q = -1; q <= 1; q++) {
            const r = clamp(y + q, 0, S - 1) * S;
            const w = q ? 1 : 2;
            sum += w * (d[r + Math.max(0, x - 1)] + 2 * d[r + x] + d[r + Math.min(S - 1, x + 1)]);
          }
          data[((k * S + y) * S + x) * 2 + c] = sum / 16 / S;
        }
      }
    });
  }
  return { data, n };
}

interface Spin { yaw: number; hand: number; grabX: number; grabYaw: number; held: boolean; a: Float64Array; v: Float64Array }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const film = new Shutter(g);
  const program = g.program(quadVert, frag);
  let glyphs: Tex | null = null;
  let n = 1;

  // Dragging turns the lowest block; each block above follows the one below, a little late.
  const sim = new Sim<Spin>({
    dt: 1 / 240,
    init: () => ({ yaw: 0, hand: 0, grabX: 0, grabYaw: 0, held: false, a: new Float64Array(MAX), v: new Float64Array(MAX) }),
    clone: (s) => ({ ...s, a: s.a.slice(), v: s.v.slice() }),
    advance(s, t, input: InputTrack) {
      const q = input.at(t);
      if (q.down && !s.held) { s.grabX = q.x; s.grabYaw = s.yaw; }
      if (q.down) s.yaw = s.grabYaw + (q.x - s.grabX) * Math.PI * 1.6;
      else if (s.held) s.yaw = Math.round((s.yaw + s.v[0] * 0.12) / (Math.PI / 2)) * (Math.PI / 2);
      s.held = q.down;
      let lead = s.yaw;
      for (let k = 0; k < MAX; k++) {
        const stiff = q.down ? 420 : 150;
        const drag = q.down ? 34 : 11;
        s.v[k] += (stiff * (lead - s.a[k]) - drag * s.v[k]) / 240;
        s.a[k] += s.v[k] / 240;
        lead = s.a[k];
      }
    },
  }, host.input);

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.front + o.side);
      if (changed.has('*') || changed.has('font') || changed.has('front') || changed.has('side')) {
        const c = carve(o);
        n = c.n;
        if (glyphs) g.gl.deleteTexture(glyphs.tex);
        glyphs = g.texture({ data: g.half ? c.data : c.data, width: CELL, height: CELL * n, channels: 2 });
      }
      return n;
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s, width, height } = host;
      const rad = Math.PI / 180;
      const open = o.shutter / 360 / 24;
      const blocks = new Float32Array(MAX * 4 * 4);
      for (let m = 0; m < 4; m++) {
        const tm = t + (m / 3 - 0.5) * open;
        const spin = sim.at(Math.max(0, clock));
        for (let k = 0; k < n; k++) {
          const up = n - 1 - k; // 0 = lowest block
          const lift = at(s, 'drop', tm, up) * (n + 2.2);
          const yaw = at(s, 'twist', tm, up) * rad + spin.a[up] + spin.v[up] * (m / 3 - 0.5) * open;
          blocks.set([lift, Math.cos(yaw), Math.sin(yaw), 0], (m * MAX + k) * 4);
        }
      }
      const sun = at(s, 'sun', t);
      const dusk = at(s, 'dusk', t);
      const el = (o.sun + (1 - sun) * 52 - dusk * (o.sun - 1)) * rad;
      const swing = (1 - sun) * 0.5;
      const dir = (az: number) => [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
      const power = (0.35 + 0.65 * sun) * (1 - dusk);
      const yaw = at(s, 'orbit', t) * rad;
      const thud = Math.max(...Array.from({ length: n }, (_, k) => {
        const q = t - (0.62 + k * (s.tracks.drop.each ?? 0));
        return q > 0 ? Math.exp(-q * 16) * Math.sin(q * 85) : 0;
      }));
      // Keep the tower at the same share of the frame on wide and tall stages alike.
      const aspect = width / height;
      const fov = 2.6;
      const tall = n * 0.5 + 0.3;
      const need = Math.max(tall, (0.85 + 0.9 * Math.sin(Math.abs(yaw))) / aspect);
      const dist = ((need * fov) / o.zoom) * at(s, 'dolly', t) * 1.12;
      const mid = n * 0.5 + 0.02;
      const pitch = at(s, 'rise', t);
      const look = [0, mid + thud * 0.02, 0];
      const eye = [Math.sin(yaw) * Math.cos(pitch) * dist, mid + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist];
      const scale = (c: readonly number[], k: number) => [c[0] * k, c[1] * k, c[2] * k];
      const samples = still ? 6 : quality > 0.8 ? 2 : 1;
      let pass = 0;
      film.expose(t, samples > 1 ? 1e-6 : 0, samples, () => {
        // The shutter is handled per pixel in the shader; these passes only average edges and grain.
        pass++;
        const jitter = samples > 1 ? [((pass * 0.754877) % 1) - 0.5, ((pass * 0.56984) % 1) - 0.5] : [0, 0];
        program.use({
          glyphs: glyphs!, res: [g.canvas.width, g.canvas.height], jitter, count: n, room: o.room ? 1 : 0,
          soft: o.soft, grain: o.grain, blocks, eye, look, fov,
          paint: linear(o.paint).slice(0, 3), stone: linear(o.stone).slice(0, 3), dirA: dir(swing * -1), dirB: dir(Math.PI / 2 + swing),
          sunA: scale(linear(o.sunA), 1.55 * power), sunB: scale(linear(o.sunB), 1.35 * power),
          sky: scale([1, 0.86, 0.95], 0.2 * (1 - 0.82 * clamp(dusk))),
        });
        g.draw();
      });
    },
    dispose: () => g.dispose(),
  };
}

const ambiform = define({
  id: 'ambiform',
  params,
  score,
  mount,
  poster: 0.42,
  ratio: 0.625,
  interactive: 'press',
  settle: 2.2,
  say: (o) => `${o.front}，${o.side}`,
});

export type AmbiformOptions = NonNullable<Parameters<typeof ambiform>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { ambiform };
