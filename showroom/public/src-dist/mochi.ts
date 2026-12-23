/**
 * Mochi  麻糬
 * 每個字都是真的會壓扁、黏住、彈回來的麻糬，可以捏著拉長再丟出去。
 *
 * Overshoot, MIT licence. One file, no dependencies.
 *
 *   import { mochi } from './mochi';
 *   const piece = mochi('#stage', { text: '軟Q麻糬' });   // a selector or an element
 *
 * piece.play() pause() replay() seek(seconds) set({ option: value }) on('end', fn) destroy()
 * piece.score lists every keyframe; pass { score: { tracks: { … } } } to retime it.
 * It fills its container. A container without a height gets 1.6:1.
 *
 * Options
 *   text        '軟Q麻糬'               text, up to 32            文字：可換行；太長會自動分行疊起來
 *   font        CSS font without a size   字體
 *               '900 "Yuanti TC", "Hiragino Maru Gothic ProN", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   palette     list of colors            麻糬顏色：依序分給每個字
 *               ['#ee6f3c', '#f9cf63', '#f4a3b4', '#fbf3e2', '#9dbb68']
 *   ground      '#bcdcf0'               color or 'transparent'    背景：選透明時只留字和影子
 *   size        1                       0.5–1.25 ×                大小
 *   inflate     1                       0.35–1.6                  蓬度：字鼓起來的厚度
 *   softness    0.5                     0–1                       柔軟：落地壓扁和拉長的程度
 *   bounce      0.5                     0–1                       彈性：低：悶，一下就停；高：晃比較久
 *   gravity     20                      6–40                      重力
 *   stickiness  0.5                     0–1                       黏性：黏住地板和旁邊的字，要用力才拔得開
 *   flour       0.6                     0–1                       手粉：字上、地上和落地揚起的粉
 *   sheen       0.7                     0–1.5                     光澤：柔光箱映在表面的亮度
 *   shadow      1                       0–1                       陰影
 *   shutter     180                     0–360 °                   快門角度：動態模糊的長度，0 = 關閉
 *
 * Options every piece has
 *   speed       1                       0.1–3                     playback rate
 *   loop        false                   true | false              start again at the end
 *   rest        0.6                     0–4 s                     pause between loops
 *   exit        false                   true | false              play the exit instead of resting on the finished frame
 *   trigger     'visible'               visible | hover | click | manual  what starts it
 *   seed        1                       1–99                      same number, same motion
 *   quality     0                       0–1                       0 = adapt to the device, 1 = always full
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
const colors = (value: readonly string[], label: string, s: Extra = {}): ColorsParam => ({ kind: 'colors', default: value, label, ...s });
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

/* ========================================================================== pieces/mochi/paint */

/** Most letters one mesh carries. */
const MOCHI_MAX = 32;

/* Shared by every pass that draws the dough: smooth skinning by position and deformation gradient. */
const skin = `
uniform highp sampler2D nodes;
uniform float lag, puff;
layout(location = 0) in vec4 rest;     // x, y, swell, body
layout(location = 1) in vec2 pixel;
layout(location = 2) in vec4 n0;
layout(location = 3) in vec4 n1;
layout(location = 4) in vec4 w0;
layout(location = 5) in vec4 w1;
layout(location = 6) in float side;
vec4 cellAt(int i) { return texelFetch(nodes, ivec2(i & 511, i >> 9), 0); }
void bend(float n, float w, inout vec2 p, inout vec4 f) {
  if (w <= 0.0) return;
  int i = int(n) * 2;
  vec4 a = cellAt(i), b = cellAt(i + 1);
  p += w * (a.xy + a.zw * lag);
  f += w * b;
}
/* World position of this vertex; f = deformation gradient (row major), thick = how much it bulges. */
vec3 dough(out vec4 f, out float thick) {
  vec2 p = vec2(0); f = vec4(0);
  for (int k = 0; k < 4; k++) bend(n0[k], w0[k], p, f);
  for (int k = 0; k < 4; k++) bend(n1[k], w1[k], p, f);
  p += vec2(dot(f.xy, rest.xy), dot(f.zw, rest.xy));
  thick = pow(clamp(f.x * f.w - f.y * f.z, 0.3, 2.6), -0.7);
  return vec3(p, side * puff * thick * sqrt(rest.z));
}`;

const mochiDepthVert = `#version 300 es
precision highp float;${skin}
uniform vec4 lx, ly, lz;   // light space rows
void main() {
  vec4 f; float t;
  vec4 p = vec4(dough(f, t), 1.0);
  gl_Position = vec4(dot(lx, p), dot(ly, p), dot(lz, p), 1.0);
}`;
const mochiDepthFrag = `#version 300 es
precision mediump float;
void main() {}`;

/** Straight-on map of the letters: colour and height. Blurred, it answers "what is near this point?" */
const mochiFrontVert = `#version 300 es
precision highp float;${skin}
uniform vec4 frame;        // x0, y0, width, height
uniform vec3 tint[${MOCHI_MAX}];
out vec4 v;
void main() {
  vec4 f; float t;
  vec3 p = dough(f, t);
  v = vec4(tint[int(rest.w)], p.z);
  gl_Position = vec4((p.xy - frame.xy) / frame.zw * 2.0 - 1.0, 0.0, 1.0);
}`;
const mochiFrontFrag = `#version 300 es
precision highp float;
in vec4 v; out vec4 o;
void main() { o = vec4(v.rgb, 0.25 + v.a); }`;

const mochiBlurFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src;
uniform vec2 dir;
void main() {
  vec4 c = vec4(0); float s = 0.0;
  for (int i = -6; i <= 6; i++) { float x = float(i) / 3.0, w = exp(-0.5 * x * x); c += w * texture(src, uv + dir * float(i)); s += w; }
  o = c / s;
}`;

/* Everything that both the dough and the ground need to know about light. */
const light = `
uniform sampler2D shadowMap, near1, near2;
uniform vec4 lx, ly, lz, frame;
uniform vec3 toLight, eye;
uniform vec3 ground;
uniform float shade, turnBy, flour, taps, span;
${glslKit}
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
/* Loose grains: one per cell, some missing. */
float grains(vec2 p, float some) {
  vec2 i = floor(p), f = fract(p) - 0.5;
  vec2 o = vec2(h21(i + 3.1), h21(i + 7.7)) - 0.5;
  float r = 0.08 + 0.2 * h21(i + 1.3);
  return step(h21(i + 9.2), some) * smoothstep(r, r * 0.35, length(f - o * 0.5));
}
vec4 close1(vec2 p) { return texture(near1, (p - frame.xy) / frame.zw); }
vec4 close2(vec2 p) { return texture(near2, (p - frame.xy) / frame.zw); }
/* Shadow of a wide softbox: sharp where things touch, wide where they do not. */
float keyShadow(vec3 p) {
  vec4 q = vec4(p, 1.0);
  vec3 s = vec3(dot(lx, q), dot(ly, q), dot(lz, q)) * 0.5 + 0.5;
  if (s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0 || s.z > 1.0) return 1.0;
  vec2 unit = vec2(length(lx.xyz), length(ly.xyz)) * 0.5;   // em to map
  float depth = 2.0 / length(lz.xyz);                       // map to em
  float a = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) + turnBy) * 6.2831853;
  float found = 0.0, sum = 0.0;
  for (float i = 0.5; i < 8.0; i++) {
    float r = sqrt(i / 8.0) * 0.26, t = i * 2.3999632 + a;
    float z = textureLod(shadowMap, s.xy + vec2(cos(t), sin(t)) * r * unit, 0.0).r;
    if (z < s.z - 0.006) { found++; sum += z; }
  }
  if (found < 0.5) return 1.0;
  float wide = clamp((s.z - sum / found) * depth * 0.42, 0.012, 0.5);
  float lit = 0.0;
  for (float i = 0.5; i < taps; i++) {
    float r = sqrt(i / taps) * wide, t = i * 2.3999632 + a;
    lit += step(s.z - 0.004 - r * 0.02, textureLod(shadowMap, s.xy + vec2(cos(t), sin(t)) * r * unit, 0.0).r);
  }
  return lit / taps;
}
vec3 shoulder(vec3 c) { return mix(c, 0.78 + 0.22 * (1.0 - exp(-(c - 0.78) / 0.22)), step(0.78, c)); }
`;

const view = `
uniform vec3 eye0, camR, camU, camF;
uniform vec3 lens;         // focal / aspect, focal, -
uniform vec2 jitter;
vec4 project(vec3 p) {
  vec3 q = p - eye0;
  float w = dot(q, camF);
  return vec4(vec2(dot(q, camR) * lens.x, dot(q, camU) * lens.y) + jitter * w, (w - 1.0) / 60.0 * 2.0 * w - w, w);
}`;

const mochiGroundFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
${light}
uniform vec3 camR, camU, camF, lens;
uniform vec2 jitter;
uniform float solid;
void main() {
  vec2 q = (uv * 2.0 - 1.0 - jitter) / lens.xy;
  vec3 rd = normalize(camF + camR * q.x + camU * q.y);
  float t = rd.y < -0.001 ? -eye.y / rd.y : 1e3;
  t = min(t, 1e3);
  vec3 p = eye + rd * t;
  // The sweep: the floor curves up into the backdrop without a line.
  float back = smoothstep(0.34, 0.02, -rd.y);
  float pooled = exp(-dot(vec2(p.x, p.z * 1.3) / span, vec2(p.x, p.z * 1.3) / span) * 0.45);
  vec3 base = ground * (0.90 + 0.17 * pooled);
  base = mix(base, mix(ground, vec3(1.0), 0.55), back * 0.85);
  float fall = 1.0;
  vec3 tone = vec3(1.0), glow = vec3(0.0);
  if (-p.z < 6.0) {
    float z = abs(p.z);
    // What stands close by takes light from the dome and gives some of its own colour back.
    vec4 a = close1(vec2(p.x, 0.05)), b = close2(vec2(p.x, 0.22));
    float touch = smoothstep(0.0, 0.3, a.a) * exp(-z * z / 0.022);
    float stand = smoothstep(0.0, 0.42, b.a) * exp(-z / 0.42);
    float ao = (1.0 - 0.72 * touch * shade) * (1.0 - 0.5 * stand * shade);
    float key = mix(1.0, keyShadow(p + vec3(0.0, 0.004, 0.0)), shade * smoothstep(6.0, 4.0, -p.z));
    vec3 dim = ground * vec3(0.46, 0.55, 0.72) * 0.9;
    tone = mix(dim + 0.06, vec3(1.0), key) * mix(ground * 0.6, vec3(1.0), ao);
    fall = key * ao;
    glow = b.rgb * exp(-z / 0.42) * 0.17 * ground;
    // A dusting of flour where the letters come down.
    float zone = exp(-z * z / 0.10) * smoothstep(span + 0.9, span - 0.4, abs(p.x));
    float drift = smoothstep(0.35, 0.85, vnoise(p.xz * vec2(3.0, 6.0) + 3.0));
    float grain = grains(p.xz * 38.0, 0.12 + 0.5 * drift) * 0.8 + grains(p.xz * 71.0 + 5.0, 0.2 + 0.6 * drift) * 0.6 + 0.35 * drift * vnoise(p.xz * 24.0);
    base = mix(base, vec3(0.97), clamp(grain * zone * flour * 0.62, 0.0, 0.8));
  }
  if (solid > 0.5) o = vec4(shoulder(base * tone + glow), 1.0);
  else o = vec4(0.0, 0.0, 0.0, clamp((1.0 - fall) * 0.62, 0.0, 1.0));
}`;

const mochiVert = `#version 300 es
precision highp float;${skin}
${view}
uniform vec3 tint[${MOCHI_MAX}];
out vec3 at;
out vec2 tex;
out vec4 grad;
out float bulge;
flat out vec3 own;
flat out vec2 who;
void main() {
  vec4 f; float t;
  at = dough(f, t);
  // Inverse transpose of the deformation carries gradients from the rest shape to the present.
  float d = max(f.x * f.w - f.y * f.z, 0.15);
  grad = vec4(f.w, -f.z, -f.y, f.x) / d;
  bulge = t;
  tex = pixel;
  own = tint[int(rest.w)];
  who = vec2(rest.w, side);
  gl_Position = project(at);
}`;

const mochiFrag = `#version 300 es
precision highp float;
in vec3 at; in vec2 tex; in vec4 grad; in float bulge;
flat in vec3 own; flat in vec2 who;
out vec4 o;
${light}
uniform sampler2D tiles;
uniform vec2 tilesSize;
uniform float puff, sheen;
void main() {
  if (at.y < -0.012 && abs(at.x) < span + 1.5) discard;   // pressed into the floor
  vec4 q = texture(tiles, tex / tilesSize);
  float swell = max(q.x, 0.0);
  vec2 g = vec2(dot(grad.xy, q.yz), dot(grad.zw, q.yz));
  // height = puff * sqrt(swell): written this way the normal stays finite right up to the edge.
  vec3 n = normalize(vec3(-0.5 * puff * bulge * g, sqrt(swell) + 1e-4));
  n.z *= who.y;
  // Hand-made: slow dents and a powdery tooth, fixed to the dough.
  vec2 s = tex / 160.0 + who.x * 7.3;
  vec2 e = vec2(0.02, 0.0);
  float d0 = vnoise(s * 7.0);
  n.xy += (vec2(vnoise((s + e) * 7.0), vnoise((s + e.yx) * 7.0)) - d0) * -0.42;
  float t0 = vnoise(s * 120.0);
  n.xy += (vec2(vnoise((s + e * 0.2) * 120.0), vnoise((s + e.yx * 0.2) * 120.0)) - t0) * 0.075 * (0.3 + flour);
  n = normalize(n);
  vec3 v = normalize(eye - at);
  float nv = clamp(dot(n, v), 0.0, 1.0);

  /* flour clings in patches, more on top */
  float patchy = smoothstep(0.42, 0.85, vnoise(s * 4.5 + 2.0) * 0.6 + vnoise(s * 11.0) * 0.4);
  float speck = grains(s * 46.0, 0.10 + 0.5 * patchy) + 0.7 * grains(s * 83.0 + 4.0, 0.12 + 0.6 * patchy);
  float dusted = clamp((patchy * 0.30 + speck * 0.30) * (0.8 + 0.35 * n.y) * flour, 0.0, 0.7);
  vec3 skinTone = mix(own, vec3(0.98, 0.955, 0.925), dusted);

  /* key: a wide softbox; red travels furthest inside the dough, so the terminator is warm */
  float ndl = dot(n, toLight);
  vec3 wrap = vec3(0.58, 0.36, 0.26);
  vec3 lam = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
  lam *= lam * (0.35 / (lam + 0.35)) * 1.35;
  float key = mix(1.0, keyShadow(at + n * 0.03), shade * smoothstep(-0.35, 0.15, ndl));
  vec3 lit = pow(vec3(key), vec3(0.62, 0.88, 1.0));

  /* the rest of the room, and what neighbours take away from it */
  vec4 a = close1(at.xy + n.xy * 0.085), b = close2(at.xy + n.xy * 0.27);
  float occ = smoothstep(0.02, 0.30, a.a - 0.17 - max(at.z, 0.0) * 0.8) * 0.55 * (1.0 - n.z * 0.6);
  occ += smoothstep(0.05, 0.40, b.a - 0.06 - max(at.z, 0.0) * 0.7) * 0.34 * (1.0 - n.z * 0.5);
  float down = exp(-max(at.y, 0.0) / 0.10) * clamp(0.45 - n.y, 0.0, 1.0);
  float ao = clamp(1.0 - (occ + down * 0.7) * shade, 0.08, 1.0);
  // Light trapped between coloured walls picks up their colour instead of going grey.
  vec3 ao3 = max(vec3(ao), ((skinTone * 2.0404 - 0.3324) * -ao + (skinTone * 4.7951 - 0.6417)) * -ao * ao + ao * (skinTone * 2.7552 + 0.6903));
  ao3 = mix(vec3(ao), clamp(ao3, 0.0, 1.0), 0.8);
  vec3 sky = mix(ground, vec3(1.0), 0.62);
  vec3 dome = mix(ground * 0.52, sky, 0.5 + 0.5 * n.y) * 0.50 + vec3(0.13) * clamp(n.z, 0.0, 1.0);
  vec3 kin = b.rgb * clamp(length(n.xy), 0.0, 1.0) * 0.30 * smoothstep(0.05, 0.3, b.a);

  vec3 light = vec3(1.03, 0.99, 0.94) * lam * lit * 0.92 + dome * ao3 + kin * ao;
  // Where little light arrives it has travelled through more dough: deeper colour, not greyer.
  float dimness = 1.0 - clamp(dot(light, vec3(0.34)), 0.0, 1.0);
  vec3 c = pow(skinTone, vec3(1.0 + 0.55 * dimness)) * light * (1.0 + 0.12 * dimness);

  /* thin edges let light through */
  float thin = exp(-swell * 170.0);
  c += own * own * vec3(1.0, 0.72, 0.55) * thin * (0.10 + 0.16 * clamp(dot(-v, toLight) + 0.6, 0.0, 1.0)) * ao;

  /* reflections: the softbox itself, a strip behind, and the dusty rim that only powder has */
  vec3 r = reflect(-v, n);
  vec3 side = normalize(cross(vec3(0, 1, 0), toLight)), up = cross(toLight, side);
  float rl = dot(r, toLight);
  vec2 box = abs(vec2(dot(r, side), dot(r, up)) / max(rl, 1e-3)) - vec2(0.62, 0.40);
  float edge = 0.17 + 0.5 * dusted;
  float soft = rl > 0.0 ? smoothstep(edge, -edge, box.x) * smoothstep(edge, -edge, box.y) : 0.0;
  float fres = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
  float tooth = 0.75 + 0.5 * t0;
  c += soft * (0.13 + fres * 0.5) * sheen * lit * (1.0 - dusted * 0.8) * tooth;
  c += smoothstep(0.35, 0.95, dot(r, normalize(vec3(0.75, 0.55, -0.6)))) * 0.10 * ao * sheen;
  c += mix(own, vec3(1.0), 0.6) * pow(1.0 - nv, 3.0) * 0.16 * (0.4 + 0.6 * ao) * (0.5 + 0.5 * n.y) * ao;
  o = vec4(shoulder(c), 1.0);
}`;

const mochiDustVert = `#version 300 es
precision highp float;
${view}
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 grain;    // x, y, z, radius
layout(location = 2) in float veil;
out vec2 c; out float a;
void main() {
  c = corner; a = veil;
  gl_Position = project(grain.xyz + (camR * corner.x + camU * corner.y) * grain.w);
}`;
const mochiDustFrag = `#version 300 es
precision highp float;
in vec2 c; in float a; out vec4 o;
void main() {
  float d = dot(c, c);
  float f = d < 1.0 ? (1.0 - d) * (1.0 - d) * a : 0.0;
  o = vec4(vec3(0.97, 0.965, 0.95) * f, f);
}`;

/* =================================================================================== core/rand */

/** Deterministic randomness. Nothing in Overshoot calls Math.random: same seed, same film. */

/** Hash up to three numbers to 0..1. Stateless, so any frame can ask in any order. */
function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul((a * 1000) | 0, 0x9e3779b1) ^ Math.imul((b * 1000) | 0, 0x85ebca6b) ^ Math.imul((c * 1000) | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

/* ========================================================================== pieces/mochi/world */

/**
 * Soft bodies in a plane: springs and area-keeping cells solved with small-step XPBD, one pass per
 * 1/240 s. Bodies touch through skin discs, stick to each other and to a floor that is itself a
 * springy board, so a heavy landing travels sideways and makes the neighbours hop.
 * Units: em and seconds. Angles are counter-clockwise.
 */
const MOCHI_DT = 1 / 240;
const MOCHI_DUST = 220;
const BOARD = 28;
const PATCH = 20;

interface MochiPlace {
  body: MochiBody;
  size: number;
  /** Where the middle of its underside belongs once it can be read. */
  x: number;
  y: number;
  /** Nothing underneath it there: the guide has to carry it (一, 、, quotes). */
  floats: boolean;
  heavy: number;
  /** Rows beneath it. Upper rows start higher up, so there is something to land on when they arrive. */
  row: number;
  /** Arrival order, 0 first. */
  rank: number;
}
interface MochiFeel {
  softness: number;
  bounce: number;
  gravity: number;
  stickiness: number;
  flour: number;
  seed: number;
}
/** What the score says at one moment. */
interface MochiCue {
  /** 1 = still held above the stage, per arrival rank. */
  held(rank: number): number;
  guide: number;
  breath: number;
  /** Radians, positive = the right side goes down. */
  tilt: number;
}
interface MochiState {
  /** Set apart so a renderer can extrapolate inside a step. */
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  /** Floor board: height and speed. */
  h: Float64Array;
  hv: Float64Array;
  /** Where each skin disc is stuck to the floor, NaN = nowhere. */
  stuck: Float64Array;
  /** Per body: seconds since it first touched something (-1 = not yet), seconds since a finger let go. */
  landed: Float64Array;
  free: Float64Array;
  /** Finger: down, body, smoothed position, then the nodes it holds. */
  down: boolean;
  grip: number;
  fx: number;
  fy: number;
  held: number;
  patch: Int32Array;
  patchW: Float64Array;
  patchX: Float64Array;
  patchY: Float64Array;
  /** Flour in the air: x y z, velocity x y z, age, size. */
  dust: Float64Array;
  next: number;
  step: number;
}

interface MochiWorld {
  nodes: number;
  /** First node of every body, plus the end. */
  from: Int32Array;
  restX: Float64Array;
  restY: Float64Array;
  init(): MochiState;
  clone(s: MochiState): MochiState;
  advance(s: MochiState, t: number, input: InputTrack): void;
}

function mochiWorld(
  places: readonly MochiPlace[],
  feel: MochiFeel,
  room: { half: number; top: number },
  cue: (t: number) => MochiCue,
  pick: (x: number, y: number, t: number) => [number, number],
): MochiWorld {
  const dt = MOCHI_DT;
  const B = places.length;
  const from = new Int32Array(B + 1);
  const discFrom = new Int32Array(B + 1);
  const springFrom = new Int32Array(B + 1);
  const cellFrom = new Int32Array(B + 1);
  places.forEach(({ body }, b) => {
    from[b + 1] = from[b] + body.mass.length;
    discFrom[b + 1] = discFrom[b] + body.discRadius.length;
    springFrom[b + 1] = springFrom[b] + body.length.length;
    cellFrom[b + 1] = cellFrom[b] + body.area.length;
  });
  const N = from[B];
  const D = discFrom[B];
  const mass = new Float64Array(N);
  const im = new Float64Array(N);
  const qx = new Float64Array(N); // rest shape around its own centre of mass
  const qy = new Float64Array(N);
  const restX = new Float64Array(N);
  const restY = new Float64Array(N);
  const heft = new Float64Array(B);
  const goalX = new Float64Array(B);
  const goalY = new Float64Array(B);
  const inertia = new Float64Array(B);
  const sa = new Int32Array(springFrom[B]);
  const sb = new Int32Array(springFrom[B]);
  const sl = new Float64Array(springFrom[B]);
  const sk = new Float64Array(springFrom[B]);
  const cell = new Int32Array(cellFrom[B] * 4);
  const cellArea = new Float64Array(cellFrom[B]);
  const dn = new Int32Array(D * 4);
  const dw = new Float64Array(D * 4);
  const dr = new Float64Array(D);
  const di = new Float64Array(D); // how easily the disc moves: Σ w² / m
  const stiffness = 17000 * 0.11 ** feel.softness;
  places.forEach(({ body, size, x, y, heavy }, b) => {
    const o = from[b];
    let m = 0, cx = 0, cy = 0;
    for (let i = 0; i < body.mass.length; i++) {
      const n = o + i;
      mass[n] = body.mass[i] * heavy;
      im[n] = 1 / mass[n];
      restX[n] = body.nodes[i * 2] * size;
      restY[n] = body.nodes[i * 2 + 1] * size;
      m += mass[n]; cx += restX[n] * mass[n]; cy += restY[n] * mass[n];
    }
    cx /= m; cy /= m;
    heft[b] = m;
    goalX[b] = x + cx;
    goalY[b] = y + cy;
    for (let n = o; n < from[b + 1]; n++) { qx[n] = restX[n] - cx; qy[n] = restY[n] - cy; inertia[b] += mass[n] * (qx[n] ** 2 + qy[n] ** 2); }
    for (let i = 0; i < body.length.length; i++) {
      const k = springFrom[b] + i;
      sa[k] = o + body.springs[i * 2];
      sb[k] = o + body.springs[i * 2 + 1];
      sl[k] = body.length[i] * size;
      sk[k] = 1 / (stiffness * body.stiff[i] * heavy * dt * dt);
    }
    for (let i = 0; i < body.area.length; i++) {
      const k = cellFrom[b] + i;
      for (let e = 0; e < 4; e++) cell[k * 4 + e] = o + body.cells[i * 4 + e];
      cellArea[k] = body.area[i] * size * size;
    }
    for (let i = 0; i < body.discRadius.length; i++) {
      const k = discFrom[b] + i;
      dr[k] = body.discRadius[i] * size;
      for (let e = 0; e < 4; e++) {
        dn[k * 4 + e] = o + body.discNode[i * 4 + e];
        dw[k * 4 + e] = body.discWeight[i * 4 + e];
        di[k] += dw[k * 4 + e] ** 2 * im[dn[k * 4 + e]];
      }
    }
  });
  // The softer the dough and the stronger gravity, the more of its weight the guide takes, or it could not stand.
  const support = Math.max(0.35, 1 - (0.5 * stiffness * 20) / (5600 * feel.gravity));
  const px = new Float64Array(N);
  const py = new Float64Array(N);
  const X = new Float64Array(D);
  const Y = new Float64Array(D);
  const box = new Float64Array(B * 4);
  const active = new Uint8Array(B);
  const midX = new Float64Array(B);
  const midY = new Float64Array(B);
  const lost = new Uint8Array(B);
  const listA = new Int32Array(96);
  const listB = new Int32Array(96);

  const g = feel.gravity;
  const calm = 1.6 + 15 * (1 - feel.bounce) ** 1.5;
  const viscous = 0.9 + 2.6 * (1 - feel.bounce);
  const span = room.half + 1.5;
  const cellW = (span * 2) / (BOARD - 1);
  const boardMass = 34 - 22 * feel.bounce;
  const tack = feel.stickiness;

  /** Where a disc is right now. Discs share nodes, so moving one moves others: always look again. */
  const locate = (d: number) => {
    const e = d * 4;
    X[d] = px[dn[e]] * dw[e] + px[dn[e + 1]] * dw[e + 1] + px[dn[e + 2]] * dw[e + 2] + px[dn[e + 3]] * dw[e + 3];
    Y[d] = py[dn[e]] * dw[e] + py[dn[e + 1]] * dw[e + 1] + py[dn[e + 2]] * dw[e + 2] + py[dn[e + 3]] * dw[e + 3];
  };
  const spread = (d: number, dx: number, dy: number) => {
    const o = d * 4;
    const k = 1 / di[d];
    for (let e = 0; e < 4; e++) {
      const n = dn[o + e];
      const s = dw[o + e] * im[n] * k;
      px[n] += dx * s;
      py[n] += dy * s;
    }
    X[d] += dx;
    Y[d] += dy;
  };

  const puff = (s: MochiState, x: number, y: number, speed: number, key: number) => {
    const amount = Math.min(5, Math.round(speed * 0.5 * feel.flour));
    for (let k = 0; k < amount; k++) {
      const o = s.next * 8;
      s.next = (s.next + 1) % MOCHI_DUST;
      const a = hash(s.step, key, k) * 2 - 1;
      const c = hash(s.step, key, k + 40);
      const z = hash(s.step, key, k + 80) * 2 - 1;
      s.dust[o] = x + a * 0.06;
      s.dust[o + 1] = y + 0.015;
      s.dust[o + 2] = z * 0.12;
      s.dust[o + 3] = a * speed * 0.42;
      s.dust[o + 4] = (0.1 + 0.34 * c * c) * speed * (1 - 0.6 * Math.abs(a));
      s.dust[o + 5] = z * speed * 0.3;
      s.dust[o + 6] = 0;
      s.dust[o + 7] = 0.5 + hash(s.step, key, k + 120);
    }
  };

  function init(): MochiState {
    const s: MochiState = {
      x: new Float64Array(N), y: new Float64Array(N), vx: new Float64Array(N), vy: new Float64Array(N),
      h: new Float64Array(BOARD), hv: new Float64Array(BOARD),
      stuck: new Float64Array(D).fill(NaN), landed: new Float64Array(B).fill(-1), free: new Float64Array(B).fill(9),
      down: false, grip: -1, fx: 0, fy: 0, held: 0,
      patch: new Int32Array(PATCH), patchW: new Float64Array(PATCH), patchX: new Float64Array(PATCH), patchY: new Float64Array(PATCH),
      dust: new Float64Array(MOCHI_DUST * 8).fill(9), next: 0, step: 0,
    };
    places.forEach((p, b) => {
      // Each letter waits above the frame, a little askew, already on its way down.
      const last = p.rank === B - 1 && B > 1;
      const turn = (hash(b, feel.seed, 1) - 0.5) * (last ? 0.35 : 1.1);
      const c = Math.cos(turn), q = Math.sin(turn);
      const cx = goalX[b] + (hash(b, feel.seed, 2) - 0.5) * 0.18;
      const cy = room.top + p.body.height * p.size * 0.75 + 0.25 + p.row * 2.6;
      const w = (hash(b, feel.seed, 4) - 0.5) * 2.4;
      const fall = (last ? 4.2 : 2.6 + 1.4 * hash(b, feel.seed, 5)) * Math.sqrt(g / 20);
      for (let n = from[b]; n < from[b + 1]; n++) {
        const X0 = qx[n] * c - qy[n] * q, Y0 = qx[n] * q + qy[n] * c;
        s.x[n] = cx + X0;
        s.y[n] = cy + Y0;
        s.vx[n] = -w * Y0;
        s.vy[n] = -fall + w * X0;
      }
    });
    return s;
  }

  const clone = (s: MochiState): MochiState => ({
    ...s, x: s.x.slice(), y: s.y.slice(), vx: s.vx.slice(), vy: s.vy.slice(), h: s.h.slice(), hv: s.hv.slice(),
    stuck: s.stuck.slice(), landed: s.landed.slice(), free: s.free.slice(),
    patch: s.patch.slice(), patchW: s.patchW.slice(), patchX: s.patchX.slice(), patchY: s.patchY.slice(), dust: s.dust.slice(),
  });

  /** Take hold of the dough nearest to the finger. */
  function grab(s: MochiState) {
    let best = 0.34, who = -1;
    for (let b = 0; b < B; b++) {
      if (!active[b]) continue;
      for (let d = discFrom[b]; d < discFrom[b + 1]; d++) {
        let x = 0, y = 0;
        for (let e = d * 4; e < d * 4 + 4; e++) { x += s.x[dn[e]] * dw[e]; y += s.y[dn[e]] * dw[e]; }
        const q = Math.hypot(x - s.fx, y - s.fy) - dr[d];
        if (q < best) { best = q; who = b; }
      }
    }
    s.grip = who;
    s.held = 0;
    if (who < 0) {
      // Nothing there: tap the board instead, and everybody standing on it feels it.
      const k = clamp((s.fx + span) / cellW, 1, BOARD - 2);
      for (let i = 0; i < BOARD; i++) s.hv[i] -= 5.5 * Math.exp(-((i - k) ** 2) / 4);
      return;
    }
    const near: [number, number][] = [];
    for (let n = from[who]; n < from[who + 1]; n++) near.push([Math.hypot(s.x[n] - s.fx, s.y[n] - s.fy), n]);
    near.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const reach = Math.max(0.3 * places[who].size, near[Math.min(2, near.length - 1)][0] * 1.4);
    for (const [r, n] of near) {
      if (r >= reach || s.held >= PATCH) break;
      const w = (1 - (r / reach) ** 2) ** 2;
      s.patch[s.held] = n;
      s.patchW[s.held] = w;
      // Fingers pinch: what they hold gathers a little.
      s.patchX[s.held] = (s.x[n] - s.fx) * 0.78;
      s.patchY[s.held] = (s.y[n] - s.fy) * 0.78;
      s.held++;
    }
  }

  function advance(s: MochiState, t: number, input: InputTrack) {
    const c = cue(t);
    const gx = Math.sin(c.tilt) * g;
    const gy = -Math.cos(c.tilt) * g;
    const level = 1 - smooth(0.03, 0.2, Math.abs(c.tilt));
    s.step++;

    /* ---- finger ---- */
    const q = input.at(t);
    if (q.down || s.down) {
      const [tx, ty] = pick(q.x, q.y, t);
      if (q.down && !s.down) { s.fx = tx; s.fy = Math.max(0.03, ty); s.down = true; grab(s); }
      // Pointer events come 60 times a second at best; glide between them.
      const k = 1 - Math.exp(-dt * 70);
      s.fx += (tx - s.fx) * k;
      s.fy += (Math.max(0.03, ty) - s.fy) * k;
      if (!q.down) { if (s.grip >= 0) s.free[s.grip] = 0; s.down = false; s.grip = -1; s.held = 0; }
    }

    /* ---- each body as a whole: gravity, guidance, inner friction ---- */
    for (let b = 0; b < B; b++) {
      const p = places[b];
      active[b] = c.held(p.rank) > 0.5 && s.landed[b] < 0 ? 0 : 1;
      if (!active[b]) continue;
      const a0 = from[b], a1 = from[b + 1];
      if (s.landed[b] >= 0) s.landed[b] += dt;
      if (s.grip !== b) s.free[b] += dt;
      let cx = 0, cy = 0, vx = 0, vy = 0;
      for (let n = a0; n < a1; n++) { const m = mass[n]; cx += s.x[n] * m; cy += s.y[n] * m; vx += s.vx[n] * m; vy += s.vy[n] * m; }
      const im0 = 1 / heft[b];
      cx *= im0; cy *= im0; vx *= im0; vy *= im0;
      midX[b] = cx;
      midY[b] = cy;
      let cs = 0, sn = 0, spin = 0, wide = 0;
      for (let n = a0; n < a1; n++) {
        const m = mass[n], X0 = s.x[n] - cx, Y0 = s.y[n] - cy;
        cs += m * (qx[n] * X0 + qy[n] * Y0);
        sn += m * (qx[n] * Y0 - qy[n] * X0);
        spin += m * (X0 * s.vy[n] - Y0 * s.vx[n]);
        wide += m * (X0 * X0 + Y0 * Y0);
      }
      const angle = Math.atan2(sn, cs);
      spin /= wide || 1;
      const cos = Math.cos(angle), sin = Math.sin(angle);

      // The guide: a hand that is never strong, but never gives up.
      const awake = s.landed[b] < 0 ? 0 : smooth(0.02, 0.7, s.landed[b]);
      const mine = s.grip === b ? 0.35 : 0.15 + 0.85 * smooth(0.1, 0.9, s.free[b]);
      const will = c.guide * awake * mine;
      const dx = goalX[b] - cx;
      // Too far from home with neighbours in between: go over them, not through them.
      const over = s.grip === b ? 0 : smooth(0.3, 0.75, Math.abs(dx)) * 1.15;
      const dy = goalY[b] + over - cy;
      // Still blocked after a while (thrown under the others): slip past behind them, there is depth to spare.
      lost[b] = +(c.guide > 0.6 && s.landed[b] > 1 && s.free[b] > 1.6 && s.grip !== b && Math.hypot(dx, goalY[b] - cy) > 0.42);
      const carried = Math.max(p.floats ? 1 : 0, over > 0.05 ? 1 : 0, support, p.y > 0.05 ? 0.75 : 0);
      let ax = will * (clamp(dx * 150, -60, 60) - vx * 12);
      let ay = will * (clamp(dy * (over || p.floats ? 80 : 34), -30, 34) - vy * (over || p.floats ? 11 : 3.5) + g * carried);
      const turn = will * (clamp(-angle * 300, -330, 330) - spin * 17);
      ax += gx;
      ay += gy;
      const keep = Math.exp(-calm * (s.grip === b ? 1.7 : p.heavy > 2 ? 2 : 1) * dt);
      // The whole letter remembers its shape: faintly, but more and more the further it is crushed.
      const crushed = Math.max(0, 0.78 - Math.sqrt(cs * cs + sn * sn) / inertia[b]);
      const memory = 170 * (1.25 - feel.softness) * (1 + 14 * crushed + (s.grip === b ? 0 : 3 * will)) * dt;
      const astray = s.grip === b ? 0 : 60 * will; // a foot folded under itself finds its way out
      for (let n = a0; n < a1; n++) {
        const X0 = s.x[n] - cx, Y0 = s.y[n] - cy;
        const rx = vx - spin * Y0, ry = vy + spin * X0;
        const mx = qx[n] * cos - qy[n] * sin - X0, my = qx[n] * sin + qy[n] * cos - Y0;
        const back = memory * (1 + astray * (mx * mx + my * my));
        s.vx[n] = rx + (s.vx[n] - rx) * keep + (ax - turn * Y0) * dt + mx * back;
        s.vy[n] = ry + (s.vy[n] - ry) * keep + (ay + turn * X0) * dt + my * back;
      }
    }

    /* ---- predict ---- */
    for (let b = 0; b < B; b++) {
      const go = active[b] ? dt : 0;
      for (let n = from[b]; n < from[b + 1]; n++) { px[n] = s.x[n] + s.vx[n] * go; py[n] = s.y[n] + s.vy[n] * go; }
    }

    /* ---- dough ---- */
    for (let b = 0; b < B; b++) {
      if (!active[b]) continue;
      const thick = places[b].heavy > 2 ? viscous * 2.5 : viscous; // the heavy one lands with a thud, not a bounce
      const swell = 1 + c.breath * 0.011 * Math.sin(t * 2.1 + b * 1.7);
      for (let k = springFrom[b]; k < springFrom[b + 1]; k++) {
        const i = sa[k], j = sb[k];
        const dx = px[j] - px[i], dy = py[j] - py[i];
        const len = Math.sqrt(dx * dx + dy * dy) + 1e-9;
        const rest = sl[k] * swell;
        const w = im[i] + im[j];
        // Beyond these limits dough stops being elastic and simply will not go further.
        const hard = len > rest * 2.7 || len < rest * 0.4;
        const want = len > rest * 2.7 ? rest * 2.7 : len < rest * 0.4 ? rest * 0.4 : rest;
        // Dough is viscous: neighbours resist moving relative to each other, which also keeps contacts quiet.
        const flow = ((dx - s.x[j] + s.x[i]) * dx + (dy - s.y[j] + s.y[i]) * dy) / len;
        const f = hard ? (len - want) / (len * w) : (len - want + thick * flow) / (len * ((1 + thick) * w + (len > want ? sk[k] * 2.6 : sk[k]))); // gives more when pulled than when pressed
        const mx = dx * f, my = dy * f;
        px[i] += mx * im[i]; py[i] += my * im[i];
        px[j] -= mx * im[j]; py[j] -= my * im[j];
      }
      const puffed = swell * swell;
      for (let k = cellFrom[b]; k < cellFrom[b + 1]; k++) {
        const o = k * 4;
        const n0 = cell[o], n1 = cell[o + 1], n2 = cell[o + 2], n3 = cell[o + 3];
        // Shoelace over the diagonals; its gradient is the opposite diagonal turned a quarter.
        const ex = px[n2] - px[n0], ey = py[n2] - py[n0], fx = px[n3] - px[n1], fy = py[n3] - py[n1];
        const miss = 0.5 * (ex * fy - ey * fx) - cellArea[k] * puffed;
        const e2 = (ex * ex + ey * ey) * 0.25, f2 = (fx * fx + fy * fy) * 0.25;
        const w = f2 * (im[n0] + im[n2]) + e2 * (im[n1] + im[n3]);
        const l = (0.5 * miss) / (w + cellArea[k] * 0.02);
        const lim = clamp(l, -0.2, 0.2) * 0.8;
        px[n0] += lim * fy * im[n0]; py[n0] -= lim * fx * im[n0];
        px[n2] -= lim * fy * im[n2]; py[n2] += lim * fx * im[n2];
        px[n1] -= lim * ey * im[n1]; py[n1] += lim * ex * im[n1];
        px[n3] += lim * ey * im[n3]; py[n3] -= lim * ex * im[n3];
      }
    }

    /* ---- finger holds its patch ---- */
    for (let k = 0; k < s.held; k++) {
      const n = s.patch[k];
      const w = s.patchW[k] * 0.55;
      px[n] += (s.fx + s.patchX[k] - px[n]) * w;
      py[n] += (s.fy + s.patchY[k] - py[n]) * w;
    }

    /* ---- skin ---- */
    const glue = (s.grip < 0 ? 0.05 : 0.09) * tack;
    for (let b = 0; b < B; b++) {
      const o = b * 4;
      box[o] = box[o + 1] = 1e9;
      box[o + 2] = box[o + 3] = -1e9;
      if (!active[b]) continue;
      for (let d = discFrom[b]; d < discFrom[b + 1]; d++) {
        locate(d);
        const x = X[d], y = Y[d];
        const r = dr[d] + glue;
        if (x - r < box[o]) box[o] = x - r;
        if (y - r < box[o + 1]) box[o + 1] = y - r;
        if (x + r > box[o + 2]) box[o + 2] = x + r;
        if (y + r > box[o + 3]) box[o + 3] = y + r;
      }
    }
    for (let a = 0; a < B; a++) {
      for (let b = a + 1; b < B; b++) {
        if (lost[a] || lost[b]) continue;
        const x0 = Math.max(box[a * 4], box[b * 4]), x1 = Math.min(box[a * 4 + 2], box[b * 4 + 2]);
        if (x0 >= x1) continue;
        const y0 = Math.max(box[a * 4 + 1], box[b * 4 + 1]), y1 = Math.min(box[a * 4 + 3], box[b * 4 + 3]);
        if (y0 >= y1) continue;
        // Only discs inside the shared box can meet; usually a handful of each.
        let na = 0, nb = 0;
        for (let d = discFrom[a]; d < discFrom[a + 1] && na < 96; d++) { const r = dr[d] + glue; if (X[d] + r > x0 && X[d] - r < x1 && Y[d] + r > y0 && Y[d] - r < y1) listA[na++] = d; }
        for (let d = discFrom[b]; d < discFrom[b + 1] && nb < 96; d++) { const r = dr[d] + glue; if (X[d] + r > x0 && X[d] - r < x1 && Y[d] + r > y0 && Y[d] - r < y1) listB[nb++] = d; }
        let met = false;
        // Tangled letters push apart along the line between them, not disc by disc, or they would lock.
        let deep = 0;
        for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) { const r = (dr[listA[i]] + dr[listB[j]]) * 0.55; if ((X[listB[j]] - X[listA[i]]) ** 2 + (Y[listB[j]] - Y[listA[i]]) ** 2 < r * r) deep++; }
        for (let i = 0; i < na; i++) {
          const d = listA[i];
          for (let j = 0; j < nb; j++) {
            const e = listB[j];
            const r = dr[d] + dr[e];
            let dx = X[e] - X[d], dy = Y[e] - Y[d];
            if (dx * dx + dy * dy >= (r + glue) * (r + glue)) continue;
            locate(d);
            locate(e);
            dx = X[e] - X[d];
            dy = Y[e] - Y[d];
            const l2 = dx * dx + dy * dy;
            if (l2 >= (r + glue) * (r + glue)) continue;
            const l = Math.sqrt(l2) + 1e-9;
            let nxv = dx / l, nyv = dy / l;
            const gap = l - r;
            if (deep > 1 || l < r * 0.45) {
              const ox = midX[b] - midX[a], oy = midY[b] - midY[a], ol = Math.hypot(ox, oy) + 1e-9;
              nxv = ox / ol;
              nyv = oy / ol;
            }
            const share = di[d] / (di[d] + di[e]);
            if (gap < 0) {
              met = true;
              const push = -gap * 0.75;
              spread(d, -nxv * push * share, -nyv * push * share);
              spread(e, nxv * push * (1 - share), nyv * push * (1 - share));
              // Sideways: skin drags skin.
              let ux = 0, uy = 0;
              for (let k = 0; k < 4; k++) {
                const n = dn[d * 4 + k], m = dn[e * 4 + k];
                ux += (px[m] - s.x[m]) * dw[e * 4 + k] - (px[n] - s.x[n]) * dw[d * 4 + k];
                uy += (py[m] - s.y[m]) * dw[e * 4 + k] - (py[n] - s.y[n]) * dw[d * 4 + k];
              }
              const slip = ux * -nyv + uy * nxv;
              const most = push * (0.25 + 0.8 * tack) * level + 1e-5;
              const f = clamp(slip, -most, most) * 0.6;
              spread(d, -nyv * f * share, nxv * f * share);
              spread(e, nyv * f * (1 - share), -nxv * f * (1 - share));
            } else {
              const pull = gap * 0.012 * tack * level * (s.grip === a || s.grip === b ? 12 : 1);
              spread(d, nxv * pull * share, nyv * pull * share);
              spread(e, -nxv * pull * (1 - share), -nyv * pull * (1 - share));
            }
          }
        }
        if (met) {
          if (s.landed[a] < 0 && s.landed[b] >= 0) s.landed[a] = 0;
          else if (s.landed[b] < 0 && s.landed[a] >= 0) s.landed[b] = 0;
        }
      }
    }

    /* ---- floor and side walls ---- */
    const open = Math.abs(c.tilt) > 0.02;
    for (let b = 0; b < B; b++) {
      if (!active[b]) continue;
      // Dough that has been sitting for a while does not want to leave when somebody pulls.
      const rested = s.grip === b ? smooth(0.2, 1.2, s.landed[b]) : 0;
      const tear = (0.001 + 0.004 * tack) * (1 + 28 * tack * rested * level);
      if (!open && (box[b * 4] < -room.half || box[b * 4 + 2] > room.half)) {
        for (let d = discFrom[b]; d < discFrom[b + 1]; d++) {
          const l = -room.half + dr[d] - X[d], r = X[d] - room.half + dr[d];
          if (l > 0 && l < 0.6) spread(d, l * 0.8, 0);
          else if (r > 0 && r < 0.6) spread(d, -r * 0.8, 0);
        }
      }
      if (box[b * 4 + 1] > 0.4) { for (let d = discFrom[b]; d < discFrom[b + 1]; d++) s.stuck[d] = NaN; continue; }
      for (let d = discFrom[b]; d < discFrom[b + 1]; d++) {
        if (Y[d] > 0.45 && s.stuck[d] !== s.stuck[d]) continue;
        locate(d);
        if (open && X[d] > room.half + 0.35) { s.stuck[d] = NaN; continue; } // a tipped floor has an edge, just out of sight
        const at = clamp((X[d] + span) / cellW, 0, BOARD - 1.001);
        const k = at | 0, f = at - k;
        const h = s.h[k] * (1 - f) + s.h[k + 1] * f;
        const gap = Y[d] - dr[d] - h;
        if (gap < -0.7) continue; // fell off the edge earlier
        if (gap <= 0) {
          const m = 1 / di[d];
          const hit = -gap / dt;
          spread(d, 0, -gap);
          const kick = hit > 0.25 ? (m * hit) / (boardMass * 1.1) : 0;
          s.hv[k] -= kick * (1 - f);
          s.hv[k + 1] -= kick * f;
          if (hit > 2.2 && feel.flour > 0 && s.stuck[d] !== s.stuck[d] && hash(s.step, d, 7) < 0.8) puff(s, X[d], h, hit, d);
          if (s.landed[b] < 0) s.landed[b] = 0;
          if (s.stuck[d] !== s.stuck[d]) s.stuck[d] = X[d];
        } else if (s.stuck[d] === s.stuck[d]) {
          // Peeling: the skin stays down until it is pulled hard enough.
          if (gap > tear * level) { s.stuck[d] = NaN; continue; }
          spread(d, 0, -gap * 0.96);
        }
        if (s.stuck[d] === s.stuck[d]) {
          s.stuck[d] += (X[d] - s.stuck[d]) * c.guide * 14 * dt; // feet shuffle home, slowly
          const slide = X[d] - s.stuck[d];
          const most = 0.002 + 0.02 * level * (0.4 + tack);
          if (Math.abs(slide) > most) s.stuck[d] = X[d] - Math.sign(slide) * most;
          spread(d, -slide * (0.08 + 0.5 * level * (0.4 + 0.6 * tack)), 0);
        }
      }
    }

    /* ---- the board: a stretched string on springs ---- */
    const kb = 700, cb = 9, wave = 34000;
    let left = s.h[0];
    for (let i = 0; i < BOARD; i++) {
      const here = s.h[i];
      const right = i < BOARD - 1 ? s.h[i + 1] : 0;
      s.hv[i] += (wave * (left - 2 * here + right) - kb * here - cb * s.hv[i]) * dt;
      left = here;
    }
    for (let i = 0; i < BOARD; i++) { s.hv[i] = clamp(s.hv[i], -4.5, 4.5); s.h[i] = clamp(s.h[i] + s.hv[i] * dt, -0.14, 0.12); }

    /* ---- velocities ---- */
    const top = 15 * dt;
    for (let b = 0; b < B; b++) {
      if (!active[b]) continue;
      for (let n = from[b]; n < from[b + 1]; n++) {
        let dx = px[n] - s.x[n], dy = py[n] - s.y[n];
        const l = Math.sqrt(dx * dx + dy * dy);
        if (l > top) { dx *= top / l; dy *= top / l; }
        s.vx[n] = dx / dt;
        s.vy[n] = dy / dt;
        s.x[n] += dx;
        s.y[n] += dy;
      }
    }

    /* ---- flour ---- */
    const drag = Math.exp(-6.5 * dt);
    for (let o = 0; o < s.dust.length; o += 8) {
      if (s.dust[o + 6] > 1.6) continue;
      s.dust[o + 6] += dt;
      for (let e = 0; e < 3; e++) { s.dust[o + 3 + e] *= drag; s.dust[o + e] += s.dust[o + 3 + e] * dt; }
      s.dust[o + 4] -= 0.35 * dt;
      if (s.dust[o + 1] < 0.004) s.dust[o + 1] = 0.004;
    }
  }

  return { nodes: N, from, restX, restY, init, clone, advance };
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

/* =========================================================================== pieces/mochi/body */

/**
 * One glyph turned into dough. Everything here is measured in em, y up, origin at the middle of
 * the ink's underside, and never changes afterwards: the simulation only moves the nodes.
 */
interface MochiBody {
  /** Ink box. */
  width: number;
  height: number;
  /** Ink bottom above the baseline (negative for descenders). */
  rise: number;
  /** Ink centre relative to the glyph's own origin. */
  shift: number;
  /** Lattice nodes, x y pairs, with their masses. */
  nodes: Float64Array;
  mass: Float64Array;
  /** Springs: node, node. Then their rest length and relative stiffness. */
  springs: Uint16Array;
  length: Float64Array;
  stiff: Float64Array;
  /** Lattice cells, four corners counter-clockwise, and the area each one keeps. */
  cells: Uint16Array;
  area: Float64Array;
  /** Discs that stand for the outer skin when bodies touch: four nodes, four weights, a radius. */
  discNode: Uint16Array;
  discWeight: Float64Array;
  discRadius: Float64Array;
  /** Surface: x, y, swell, per vertex; atlas pixel; up to eight nodes and weights. */
  surface: Float32Array;
  pixel: Float32Array;
  node8: Float32Array;
  weight8: Float32Array;
  index: Uint32Array;
  /** swell, its gradient x and y, distance to the edge. `tileWidth` by `tileHeight` pixels. */
  tile: Float32Array;
  tileWidth: number;
  tileHeight: number;
}

/** Solve ∇²u = -2 inside the ink, u = 0 on its outline. √u is then a round, crease-free puff. */
function swellField(sd: Float32Array, w: number, h: number): Float32Array {
  const u = new Float32Array(w * h);
  const inside = new Int32Array(w * h);
  let n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (sd[y * w + x] < 0) inside[n++] = y * w + x;
  const step = [1, -1, w, -w];
  const diag = new Float32Array(n);
  let deep = 0;
  for (let k = 0; k < n; k++) {
    const i = inside[k];
    let d = 4;
    // The outline runs between pixels. Where a neighbour is outside, extrapolate to the exact crossing.
    for (const s of step) if (sd[i + s] >= 0) { const p = Math.max(0.12, sd[i] / (sd[i] - sd[i + s])); d += (1 - p) / p; }
    diag[k] = 1 / d;
    deep = Math.max(deep, -sd[i]);
    u[i] = sd[i] * sd[i];
  }
  const omega = 2 / (1 + Math.PI / Math.max(8, deep * 2.6));
  const rounds = Math.min(160, 14 + deep * 2);
  for (let r = 0; r < rounds; r++) {
    for (let k = 0; k < n; k++) {
      const i = inside[k];
      u[i] += omega * ((u[i + 1] + u[i - 1] + u[i + w] + u[i - w] + 2) * diag[k] - u[i]); // u is still 0 outside
    }
  }
  // Carry the slope two pixels past the outline, so filtering never sees a cliff.
  for (let ring = 0; ring < 3; ring++) {
    const add: [number, number][] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (sd[i] < 0 || sd[i] > 4 || u[i] !== 0) continue;
        let sum = 0;
        let count = 0;
        for (const s of step) {
          const j = i + s;
          if (u[j] === 0 || (sd[j] >= 0 && ring === 0)) continue;
          const steep = Math.min(Math.abs(u[j]) / Math.max(0.35, Math.abs(sd[j])), deep * 1.6);
          sum += -steep * sd[i];
          count++;
        }
        if (count) add.push([i, sum / count]);
      }
    }
    for (const [i, v] of add) u[i] = v;
  }
  return u;
}

function sampleField(f: Float32Array, w: number, h: number, x: number, y: number): number {
  const fx = Math.min(w - 1.001, Math.max(0, x));
  const fy = Math.min(h - 1.001, Math.max(0, y));
  const ix = fx | 0, iy = fy | 0, a = fx - ix, b = fy - iy, i = iy * w + ix;
  return (f[i] * (1 - a) + f[i + 1] * a) * (1 - b) + (f[i + w] * (1 - a) + f[i + w + 1] * a) * b;
}

/** Repeated 3x3 binomial blur. */
function soften(sd: Float32Array, w: number, h: number, passes: number): Float32Array {
  let from: Float32Array = sd;
  let to: Float32Array = new Float32Array(sd);
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 1; y < h - 1; y++) {
      for (let i = y * w + 1; i < y * w + w - 1; i++) {
        to[i] = (4 * from[i] + 2 * (from[i - 1] + from[i + 1] + from[i - w] + from[i + w]) + from[i - w - 1] + from[i - w + 1] + from[i + w - 1] + from[i + w + 1]) / 16;
      }
    }
    [from, to] = [to, from === sd ? new Float32Array(from) : from];
  }
  return from;
}

/** Fatten strokes by `grow` pixels, and keep every gap about `2 * keep` wide: narrower ones are opened a little. */
function plump(sd: Float32Array, w: number, h: number, grow: number, keep: number): Float32Array {
  // Middle lines of narrow gaps: outside, close to ink, and the distance stops rising there.
  const ridge = new Uint8ClampedArray(w * h);
  let any = false;
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      if (sd[i] <= -0.35 || sd[i] > grow + keep + 1) continue;
      const gx = (sd[i + 2] - sd[i - 2]) / 4, gy = (sd[i + w * 2] - sd[i - w * 2]) / 4;
      if (gx * gx + gy * gy < 0.17) { ridge[i] = 255; any = true; }
    }
  }
  const away = any ? distanceField({ data: ridge, width: w, height: h }) : null;
  const out = new Float32Array(sd.length);
  for (let i = 0; i < out.length; i++) {
    const a = sd[i] - grow;
    const b = away ? Math.min(keep - away[i] + 0.3, sd[i] + keep) : -1e9;
    // Smooth maximum, or the fattened outline would crease where the two meet.
    const k = keep, m = Math.max(0, 1 - Math.abs(a - b) / k);
    out[i] = Math.max(a, b) + m * m * k * 0.25;
  }
  return out;
}

/** `px`: pixels per em of the height field. `cell`: lattice spacing in em. `fine`: surface grid step in pixels. */
function mochiBody(ch: string, font: string, px: number, cell: number, fine: number): MochiBody | null {
  const pad = 13;
  const r = rasterize(ch, font, px, pad);
  const w = r.width;
  const h = r.height;
  // Dough has no sharp corners, whatever the typeface says.
  let sd = soften(distanceField(r), w, h, 2);
  // Thin typefaces are fattened, heavy ones hardly at all.
  const depths = sd.filter((v) => v < 0).sort();
  const heavy = depths.length ? -depths[(depths.length * 0.12) | 0] / px : 0;
  sd = plump(sd, w, h, Math.min(0.032, Math.max(0.004, 0.078 - heavy)) * px, 0.016 * px);
  sd = soften(sd, w, h, 3);
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (sd[y * w + x] < 0) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < x0) return null;
  // Pixel centre (x, y) sits at em position ((x + .5 - cx) / px, (base - y - .5) / px).
  const cx = (x0 + x1 + 1) / 2;
  const base = y1 + 1;
  const W = (x1 - x0 + 1) / px;
  const H = (y1 - y0 + 1) / px;
  const dist = (x: number, y: number) => sampleField(sd, w, h, x * px + cx - 0.5, base - y * px - 0.5) / px;

  /* ---- lattice ---- */
  const nx = Math.max(1, Math.round(W / cell));
  const ny = Math.max(1, Math.round(H / cell));
  const sx = W / nx;
  const sy = H / ny;
  const ink = new Float64Array(nx * ny);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (sd[y * w + x] >= 0) continue;
      const i = Math.min(nx - 1, (((x + 0.5 - x0) / px / sx) | 0));
      const j = Math.min(ny - 1, (((base - y - 0.5) / px / sy) | 0));
      ink[j * nx + i]++;
    }
  }
  const full = sx * sy * px * px;
  for (let i = 0; i < ink.length; i++) ink[i] = Math.min(1, ink[i] / full);
  const live = Float64Array.from(ink, (v) => (v > 0 ? 1 : 0));
  // 心, 三, i: parts that do not touch are joined by cells you never see, or they would drift apart.
  for (;;) {
    const group = new Int32Array(live.length).fill(-1);
    const from = new Int32Array(live.length).fill(-1);
    const first = live.findIndex((v) => v > 0);
    let queue = [first];
    group[first] = 0;
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      for (const d of around(c, nx, ny)) if (group[d] < 0 && live[d]) { group[d] = 0; queue.push(d); }
    }
    if (live.every((v, i) => !v || group[i] === 0)) break;
    let hit = -1;
    for (let q = 0; q < queue.length && hit < 0; q++) {
      for (const d of around(queue[q], nx, ny)) {
        if (group[d] >= 0) continue;
        group[d] = 1;
        from[d] = queue[q];
        if (live[d]) { hit = d; break; }
        queue.push(d);
      }
    }
    for (let c = from[hit]; c >= 0 && !live[c]; c = from[c]) live[c] = 0.4;
  }
  const id = new Int32Array((nx + 1) * (ny + 1)).fill(-1);
  const nodes: number[] = [];
  const mass: number[] = [];
  const cells: number[] = [];
  const area: number[] = [];
  const spring = new Map<number, number>();
  const link = (a: number, b: number, k: number) => {
    const key = Math.min(a, b) * 65536 + Math.max(a, b);
    spring.set(key, Math.max(spring.get(key) ?? 0, k));
  };
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = live[j * nx + i];
      if (!k) continue;
      const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => {
        const s = b * (nx + 1) + a;
        if (id[s] < 0) { id[s] = mass.length; nodes.push(a * sx - W / 2, b * sy); mass.push(0); }
        mass[id[s]] += 0.12 + 0.5 * ink[j * nx + i];
        return id[s];
      });
      cells.push(...q);
      area.push(sx * sy);
      const s = k * (0.55 + 0.45 * Math.min(1, ink[j * nx + i] * 1.6));
      for (let e = 0; e < 4; e++) link(q[e], q[(e + 1) % 4], s);
      link(q[0], q[2], s * 0.8);
      link(q[1], q[3], s * 0.8);
    }
  }
  const springs: number[] = [];
  const length: number[] = [];
  const stiff: number[] = [];
  for (const [key, k] of spring) {
    const a = Math.floor(key / 65536);
    const b = key % 65536;
    springs.push(a, b);
    length.push(Math.hypot(nodes[a * 2] - nodes[b * 2], nodes[a * 2 + 1] - nodes[b * 2 + 1]));
    stiff.push(k);
  }

  /* ---- skin discs: big ones first, then whatever they leave uncovered ---- */
  const seen = new Uint8Array(w * h);
  const open = 0.03 * px;
  const flood = [0];
  seen[0] = 1;
  while (flood.length) {
    const i = flood.pop()!;
    const x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j] && sd[j] > open) { seen[j] = 1; flood.push(j); }
  }
  const spots: [number, number, number][] = [];
  for (let y = y0; y <= y1; y += 3) for (let x = x0; x <= x1; x += 3) { const d = -sd[y * w + x] / px; if (d > 0.012) spots.push([Math.min(0.16, d), (x + 0.5 - cx) / px, (base - y - 0.5) / px]); }
  spots.sort((a, b) => Math.round(b[0] * 200) - Math.round(a[0] * 200));
  const taken: [number, number, number][] = [];
  for (const [d, x, y] of spots) {
    let ok = true;
    for (const [e, X, Y] of taken) { const g = 0.62 * Math.max(0.05, Math.min(d, e) * 0.5 + e * 0.5); if ((X - x) ** 2 + (Y - y) ** 2 < g * g) { ok = false; break; } }
    if (ok) taken.push([d, x, y]);
  }
  const reach = (d: number, x: number, y: number) => {
    for (let a = 0; a < 20; a++) {
      const X = Math.round((x + Math.cos((a * Math.PI) / 10) * (d + 0.045)) * px + cx - 0.5);
      const Y = Math.round(base - (y + Math.sin((a * Math.PI) / 10) * (d + 0.045)) * px - 0.5);
      if (X < 0 || Y < 0 || X >= w || Y >= h || seen[Y * w + X]) return true;
    }
    return false;
  };
  const discs = taken.filter(([d, x, y]) => reach(d, x, y));
  const discNode: number[] = [];
  const discWeight: number[] = [];
  const discRadius: number[] = [];
  for (const [d, x, y] of discs) {
    const i = Math.min(nx - 1, Math.max(0, ((x + W / 2) / sx) | 0));
    const j = Math.min(ny - 1, Math.max(0, (y / sy) | 0));
    const a = (x + W / 2) / sx - i;
    const b = y / sy - j;
    discNode.push(id[j * (nx + 1) + i], id[j * (nx + 1) + i + 1], id[(j + 1) * (nx + 1) + i + 1], id[(j + 1) * (nx + 1) + i]);
    discWeight.push((1 - a) * (1 - b), a * (1 - b), a * b, (1 - a) * b);
    discRadius.push(d);
  }

  /* ---- surface: a clipped grid, exact on the outline ---- */
  const u = swellField(sd, w, h);
  const tile = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const l = Math.max(0, x - 1), q = Math.min(w - 1, x + 1), t = Math.max(0, y - 1), b = Math.min(h - 1, y + 1);
      tile[i * 4] = u[i] / px / px;
      tile[i * 4 + 1] = (u[y * w + q] - u[y * w + l]) / (q - l) / px;
      tile[i * 4 + 2] = -(u[b * w + x] - u[t * w + x]) / (b - t) / px;
      tile[i * 4 + 3] = sd[i] / px;
    }
  }
  const surface: number[] = [];
  const pixel: number[] = [];
  const index: number[] = [];
  const made = new Map<number, number>();
  const step = fine / px;
  const gx = Math.ceil(W / step) + 2;
  const gy = Math.ceil(H / step) + 2;
  const ox = (-gx / 2) * step;
  const oy = -step * 0.5;
  const grid = new Float32Array((gx + 1) * (gy + 1));
  for (let j = 0; j <= gy; j++) for (let i = 0; i <= gx; i++) grid[j * (gx + 1) + i] = dist(ox + i * step, oy + j * step);
  const vertex = (key: number, x: number, y: number, edge: boolean) => {
    let v = made.get(key);
    if (v === undefined) {
      v = surface.length / 3;
      made.set(key, v);
      const X = x * px + cx, Y = base - y * px;
      surface.push(x, y, edge ? 0 : Math.max(0, sampleField(u, w, h, X - 0.5, Y - 0.5)) / px / px);
      pixel.push(X, Y);
    }
    return v;
  };
  // The puff rises steeply at the rim, so the surface gets two extra rings there. Every grid cell is cut
  // into bands by distance to the outline; new vertices always sit on grid edges, shared by both sides.
  const rings = [0, -0.0022, -0.0085];
  interface Spot { sd: number; v: number; side: number }
  const spotAt = (key: number, x: number, y: number, sdHere: number, side: number): Spot => ({ sd: sdHere, side, v: vertex(key, x, y, sdHere === 0) });
  const cross = (c: number[][], e: number, value: number[], level: number): Spot => {
    const [i, j] = c[e], [k, l] = c[(e + 1) % 4];
    const p = (level - value[e]) / (value[(e + 1) % 4] - value[e]);
    const key = (Math.min(j, l) * (gx + 1) + Math.min(i, k)) * 8 + (j === l ? 1 : 4) + rings.indexOf(level);
    return spotAt(key, ox + (i + (k - i) * p) * step, oy + (j + (l - j) * p) * step, level, e);
  };
  const fan = (ring: Spot[]) => { for (let k = 2; k < ring.length; k++) index.push(ring[0].v, ring[k - 1].v, ring[k].v); };
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) {
      const o = j * (gx + 1) + i;
      if (grid[o] >= 0 && grid[o + 1] >= 0 && grid[o + gx + 1] >= 0 && grid[o + gx + 2] >= 0) continue;
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      const value = c.map(([a, b]) => grid[b * (gx + 1) + a]);
      const corner = (e: number) => spotAt((c[e][1] * (gx + 1) + c[e][0]) * 8, ox + c[e][0] * step, oy + c[e][1] * step, value[e], e);
      // Two opposite corners: cut into two separate tips, so thin gaps stay gaps.
      if (value[0] < 0 === value[2] < 0 && value[1] < 0 === value[3] < 0 && value[0] < 0 !== value[1] < 0) {
        for (let e = 0; e < 4; e++) if (value[e] < 0) fan([corner(e), cross(c, e, value, 0), cross(c, (e + 3) % 4, value, 0)]);
        continue;
      }
      let ring: Spot[] = [];
      for (let e = 0; e < 4; e++) {
        if (value[e] < 0) ring.push(corner(e));
        if (value[e] < 0 !== value[(e + 1) % 4] < 0) ring.push(cross(c, e, value, 0));
      }
      for (let q = 1; q < rings.length && ring.length > 2; q++) {
        const level = rings[q];
        const outer: Spot[] = [];
        const inner: Spot[] = [];
        for (let k = 0; k < ring.length; k++) {
          const a = ring[k], b = ring[(k + 1) % ring.length];
          if (a.sd >= level) outer.push(a);
          if (a.sd <= level) inner.push(a);
          if ((a.sd - level) * (b.sd - level) < 0) { const x = cross(c, a.side, value, level); outer.push(x); inner.push(x); }
        }
        fan(outer);
        ring = inner;
      }
      fan(ring);
    }
  }

  /* ---- skinning: smooth weights, so shading never shows the lattice ---- */
  const count = surface.length / 3;
  const node8 = new Float32Array(count * 8);
  const weight8 = new Float32Array(count * 8);
  const reachable = 1.41; // never more than eight nodes
  for (let v = 0; v < count; v++) {
    const X = (surface[v * 3] + W / 2) / sx;
    const Y = surface[v * 3 + 1] / sy;
    let n = 0;
    let sum = 0;
    for (let j = Math.max(0, Math.ceil(Y - reachable)); j <= Math.min(ny, Y + reachable) && n < 8; j++) {
      for (let i = Math.max(0, Math.ceil(X - reachable)); i <= Math.min(nx, X + reachable) && n < 8; i++) {
        const k = id[j * (nx + 1) + i];
        const d = ((X - i) ** 2 + (Y - j) ** 2) / (reachable * reachable);
        if (k < 0 || d >= 1) continue;
        const q = (1 - d) ** 3 + 1e-9;
        node8[v * 8 + n] = k;
        weight8[v * 8 + n++] = q;
        sum += q;
      }
    }
    for (let e = 0; e < n; e++) weight8[v * 8 + e] /= sum;
  }

  return {
    width: W, height: H, rise: (r.oy - base) / px, shift: (cx - r.ox) / px,
    nodes: Float64Array.from(nodes), mass: Float64Array.from(mass),
    springs: Uint16Array.from(springs), length: Float64Array.from(length), stiff: Float64Array.from(stiff),
    cells: Uint16Array.from(cells), area: Float64Array.from(area),
    discNode: Uint16Array.from(discNode), discWeight: Float64Array.from(discWeight), discRadius: Float64Array.from(discRadius),
    surface: Float32Array.from(surface), pixel: Float32Array.from(pixel), node8, weight8, index: Uint32Array.from(index),
    tile, tileWidth: w, tileHeight: h,
  };
}

function around(c: number, nx: number, ny: number): number[] {
  const x = c % nx;
  const y = (c / nx) | 0;
  const out: number[] = [];
  if (x > 0) out.push(c - 1);
  if (x < nx - 1) out.push(c + 1);
  if (y > 0) out.push(c - nx);
  if (y < ny - 1) out.push(c + nx);
  return out;
}

/** Order in which letters fall: shuffled, but the heaviest always comes last. */
function mochiOrder(weight: readonly number[], row: readonly number[], seed: number): number[] {
  const who = weight.map((_, i) => i);
  // Lower rows first, or there would be nothing to land on.
  who.sort((a, b) => row[b] - row[a] || hash(a, seed, 3) - hash(b, seed, 3));
  const top = who.filter((i) => row[i] === 0);
  const heavy = top.reduce((a, b) => (weight[b] > weight[a] ? b : a), top[0]);
  const order = who.filter((i) => i !== heavy);
  if (heavy !== undefined) order.push(heavy);
  const rank = new Array<number>(who.length);
  order.forEach((i, k) => { rank[i] = k; });
  return rank;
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

/* ================================================================================ pieces/mochi */

/**
 * Mochi: letters made of dough. Each glyph becomes a soft body (springs, constant area, sticky skin)
 * that really falls, squashes, bumps into its neighbours and can be pinched, stretched and thrown.
 * The simulation is two-dimensional; the puff, the light and the shadows are three-dimensional.
 */
const params = {
  text: text('軟Q麻糬', '文字', { max: MOCHI_MAX, multiline: true, hint: '可換行；太長會自動分行疊起來' }),
  font: font('900 "Yuanti TC", "Hiragino Maru Gothic ProN", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  palette: colors(['#ee6f3c', '#f9cf63', '#f4a3b4', '#fbf3e2', '#9dbb68'], '麻糬顏色', { hint: '依序分給每個字' }),
  ground: color('#bcdcf0', '背景', { clear: true, hint: '選透明時只留字和影子' }),
  size: num(1, '大小', { min: 0.5, max: 1.25, unit: '×' }),
  inflate: num(1, '蓬度', { min: 0.35, max: 1.6, hint: '字鼓起來的厚度' }),
  softness: num(0.5, '柔軟', { min: 0, max: 1, hint: '落地壓扁和拉長的程度' }),
  bounce: num(0.5, '彈性', { min: 0, max: 1, hint: '低：悶，一下就停；高：晃比較久' }),
  gravity: num(20, '重力', { min: 6, max: 40, step: 1 }),
  stickiness: num(0.5, '黏性', { min: 0, max: 1, hint: '黏住地板和旁邊的字，要用力才拔得開' }),
  flour: num(0.6, '手粉', { min: 0, max: 1, hint: '字上、地上和落地揚起的粉' }),
  sheen: num(0.7, '光澤', { min: 0, max: 1.5, hint: '柔光箱映在表面的亮度' }),
  shadow: num(1, '陰影', { min: 0, max: 1 }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};
type Options = Values<typeof params> & CommonOptions;

function score(_: Options, n: number): Score {
  const each = n > 8 ? 0.7 / n : 0.115;
  const last = 0.12 + each * (n - 1) + (n > 1 ? 0.42 : 0); // the heavy one keeps everybody waiting
  const down = last + 0.42;
  const pinch = down + 2.1;
  const free = pinch + 1.02;
  const hold = free + 1.95;
  return {
    tracks: {
      drop: { label: '放手', unit: '字', each, keys: [{ t: 0, v: 1, e: 'hold' }, { t: 0.12, v: 0 }] },
      heavy: { label: '最重的字', keys: [{ t: 0, v: 1, e: 'hold' }, { t: last, v: 0 }], count: 1 },
      guide: { label: '引導歸位', keys: [{ t: 0, v: 0.35, e: curves.swing }, { t: down + 0.7, v: 1, e: 'linear' }, { t: hold, v: 1, e: [0.4, 0, 0.6, 1] }, { t: hold + 0.3, v: 0 }] },
      breath: { label: '呼吸', keys: [{ t: down + 0.4, v: 0, e: curves.swing }, { t: down + 1.5, v: 1 }] },
      pull: { label: '手指拉扯', keys: [{ t: pinch, v: 0, e: [0.45, 0, 0.35, 1] }, { t: pinch + 0.8, v: 1, e: 'linear' }, { t: free, v: 1.05 }], count: 1 },
      tilt: { label: '地板傾斜', unit: '°', keys: [{ t: hold, v: 0, e: [0.4, 0, 0.5, 1] }, { t: hold + 0.28, v: -4, e: [0.6, 0, 0.3, 1] }, { t: hold + 0.75, v: 28, e: 'linear' }, { t: hold + 2, v: 35, e: curves.swing }, { t: hold + 2.6, v: 0 }] },
      camera: { label: '鏡頭距離', keys: [{ t: 0, v: 1.05, e: curves.settle }, { t: down + 0.9, v: 1, e: 'linear' }, { t: hold, v: 0.97, e: curves.swing }, { t: hold + 2.6, v: 1.05 }] },
      light: { label: '柔光箱移動', keys: [{ t: 0, v: -0.5, e: 'linear' }, { t: hold, v: 0.5, e: curves.swing }, { t: hold + 2.6, v: -0.5 }] },
    },
    marks: [{ t: last + 0.36, label: '最後落地' }, { t: pinch, label: '捏住' }, { t: free, label: '放開' }, { t: hold + 0.6, label: '傾倒' }],
    hold,
    end: hold + 2.65,
  };
}

/** The invisible finger. Its timing comes from the `pull` track, so dragging those keys moves it. */
function demo(o: Options, s: Score): Touch[] {
  const keys = s.tracks.pull.keys;
  const t0 = keys[0].t;
  const t1 = keys[keys.length - 1].t;
  const x = graphemes(o.text.trim()).length === 1 ? 0.5 : 0.585; // the letter right of the middle
  const out: Touch[] = [];
  for (let t = t0; t < t1; t += 1 / 60) {
    const p = sampleKeys(keys, t);
    out.push({ t, x: x + 0.075 * p, y: 0.5 - 0.36 * p, down: true, over: true });
  }
  out.push({ t: t1, x: x + 0.075, y: 0.14, down: false, over: false });
  return out;
}

const surfaceSlots = ['rest', 'pixel', 'n0', 'n1', 'w0', 'w1', 'side'] as const;
const PITCH = 0.2;
const TAN = Math.tan((11 * Math.PI) / 180);

interface Camera { eye: number[]; r: number[]; u: number[]; f: number[] }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = new Shutter(g);
  const depthOnly = g.program(mochiDepthVert, mochiDepthFrag);
  const front = g.program(mochiFrontVert, mochiFrontFrag);
  const blur = g.program(quadVert, mochiBlurFrag);
  const floor = g.program(quadVert, mochiGroundFrag);
  const dough = g.program(mochiVert, mochiFrag);
  const powder = g.program(mochiDustVert, mochiDustFrag);
  const map0 = g.target(8, 8, { float: true });
  const map1 = g.target(8, 8, { float: true });
  const map1b = g.target(8, 8, { float: true });
  const map2 = g.target(8, 8, { float: true });
  const map2b = g.target(8, 8, { float: true });

  /* A depth map seen from the softbox. */
  const SHADOW = 1024;
  const shadowTex: Tex = { tex: gl.createTexture()!, width: SHADOW, height: SHADOW };
  const shadowBuffer = gl.createFramebuffer()!;
  gl.bindTexture(gl.TEXTURE_2D, shadowTex.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW, SHADOW, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
  for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadowBuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadowTex.tex, 0);

  /* Multisampled stage for clean silhouettes, resolved into the film's own target. */
  const stage = gl.createFramebuffer()!;
  const stageColor = gl.createRenderbuffer()!;
  const stageDepth = gl.createRenderbuffer()!;
  const format = g.half ? gl.RGBA16F : gl.RGBA8;
  const samplesOf = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
  const msaa = Math.min(4, samplesOf?.[0] ?? 0);
  let stageW = 0;
  let stageH = 0;
  const sizeStage = (w: number, h: number) => {
    if (w === stageW && h === stageH) return;
    stageW = w;
    stageH = h;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, msaa, format, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, msaa, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, stageDepth);
  };

  const dustMesh = g.mesh({
    corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1]) },
    grain: { size: 4, data: new Float32Array(MOCHI_DUST * 4), instanced: true },
    veil: { size: 1, data: new Float32Array(MOCHI_DUST), instanced: true },
  }, ['corner', 'grain', 'veil']);
  const grains = new Float32Array(MOCHI_DUST * 4);
  const veils = new Float32Array(MOCHI_DUST);

  const bodies = new Map<string, MochiBody | null>();
  let bodiesFor = '';
  let places: MochiPlace[] = [];
  let mesh: Mesh | null = null;
  let tiles: Tex | null = null;
  let em = 100;                       // CSS pixels per em
  let wide = 1, tall = 1;             // stage in em
  let lookY = 1;
  let deepest = 1;                    // widest reach of the text from the middle, for the pool of light
  let version = 0;

  let world: MochiWorld | null = null;
  let sim: Sim<MochiState> | null = null;
  let simKey = '';
  let leaving = true;                 // the exit is being played, not a visitor's take

  const nodeTex: Tex = { tex: gl.createTexture()!, width: 512, height: 1 };
  let nodeData = new Float32Array(0);
  let pairs = new Int32Array(0);      // neighbours used to measure how each node is deformed
  let inverse = new Float64Array(0);  // 2x2 per node

  /* ---- camera: also turns the pointer into a place in the world, so it must depend on time only ---- */
  const camera = (t: number): Camera => {
    const s = host.score;
    const far = (tall / 2 / TAN) * at(s, 'camera', t);
    const yaw = 0.035 * Math.sin(t * 0.45 - 0.9);
    const roll = (at(s, 'tilt', t) * Math.PI) / 180;
    const cp = Math.cos(PITCH), sp = Math.sin(PITCH), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const f = [-sy * cp, -sp, -cy * cp];
    const r0 = [cy, 0, -sy];
    const u0 = [-sy * sp, cp, -cy * sp];
    const c = Math.cos(roll), q = Math.sin(roll);
    return {
      eye: [-f[0] * far, lookY - f[1] * far, -f[2] * far],
      f, r: r0.map((v, i) => v * c + u0[i] * q), u: u0.map((v, i) => v * c - r0[i] * q),
    };
  };
  const pick = (x: number, y: number, t: number): [number, number] => {
    const cam = camera(t);
    const a = (x * 2 - 1) * TAN * (wide / tall);
    const b = (1 - y * 2) * TAN;
    const d = [0, 1, 2].map((i) => cam.f[i] + cam.r[i] * a + cam.u[i] * b);
    const k = (0.08 - cam.eye[2]) / d[2];
    return [cam.eye[0] + d[0] * k, cam.eye[1] + d[1] * k];
  };

  const held = (rank: number, t: number) => (rank === places.length - 1 && rank > 0 ? at(host.score, 'heavy', t) : at(host.score, 'drop', t, rank));

  /* ---- text to bodies ---- */
  function arrange() {
    const o = host.opts;
    const portrait = host.height > host.width;
    const boxW = host.width * 0.86;
    const boxH = host.height * (portrait ? 0.62 : 0.6);
    const block = fitText(o.text.trim(), { font: o.font, tracking: -0.01, leading: 0.98 }, { width: boxW, height: boxH, max: host.height * 0.52 });
    const glyphs = block.glyphs.slice(0, MOCHI_MAX);
    const px = glyphs.length > 14 ? 96 : glyphs.length > 7 ? 128 : 160;
    const cell = glyphs.length > 14 ? 0.21 : glyphs.length > 7 ? 0.17 : 0.145;
    const key = `${o.font}|${px}`;
    if (key !== bodiesFor) { bodies.clear(); bodiesFor = key; }
    const body = (ch: string) => {
      if (!bodies.has(ch)) bodies.set(ch, mochiBody(ch, o.font, px, cell, 2));
      return bodies.get(ch)!;
    };
    interface Item { body: MochiBody; row: number; x: number; k: number; low: number }
    const items: Item[] = [];
    const rows = block.lines.length;
    const count = glyphs.filter((q) => body(q.ch)).length;
    const rowTop: number[] = new Array(rows).fill(0);
    for (let line = 0; line < rows; line++) {
      let x = 0;
      const own = glyphs.filter((q) => q.line === line);
      for (const q of own) {
        const b = body(q.ch);
        const k = 1 + (hash(q.i, o.seed, 9) - 0.5) * 0.1;
        const next = own[own.indexOf(q) + 1];
        if (b) {
          items.push({ body: b, row: line, x: x + b.shift * k, k, low: b.rise });
          rowTop[line] = Math.max(rowTop[line], b.height * k);
        }
        x += (next ? (next.x - q.x) / block.size : q.w / block.size) * k;
      }
      const mine = items.filter((q) => q.row === line);
      if (mine.length) {
        const a = Math.min(...mine.map((q) => q.x - (q.body.width * q.k) / 2));
        const z = Math.max(...mine.map((q) => q.x + (q.body.width * q.k) / 2));
        for (const q of mine) q.x -= (a + z) / 2;
      }
    }
    let high = 0;
    const base = new Array<number>(rows).fill(0);
    for (let line = rows - 1; line >= 0; line--) { base[line] = high; high += rowTop[line] * 0.985; }
    const weight = items.map((q) => q.body.width * q.body.height * q.k * q.k * (1 + 0.25 * hash(q.x, o.seed, 6)));
    const rank = mochiOrder(weight, items.map((q) => q.row), o.seed);
    places = items.map((q, i) => {
      // Rows share a floor. Anything whose ink starts well above it (一, 、's opposite, quotes) hangs there.
      const lows = items.filter((e) => e.row === q.row).map((e) => e.low);
      const lift = q.low - Math.min(0, ...lows.filter((v) => v > -0.2));
      const floats = lift > 0.17;
      const last = rank[i] === count - 1 && count > 1;
      return { body: q.body, size: q.k, x: q.x, y: base[q.row] + (floats ? lift * q.k : 0), floats, row: rows - 1 - q.row, heavy: last ? 2.4 : 0.85 + 0.4 * hash(i, o.seed, 8), rank: rank[i] };
    });
    const reach = Math.max(0.5, ...places.map((p) => Math.abs(p.x) + (p.body.width * p.size) / 2));
    deepest = reach;
    em = Math.min(boxW / (reach * 2), boxH / Math.max(0.7, high), host.height * 0.52) * o.size;
    wide = host.width / em;
    tall = host.height / em;
    // Leave more air above than below: that is where things happen.
    lookY = high / 2 + tall * (portrait ? 0.03 : 0.045);
    return Math.max(1, places.length);
  }

  /* ---- bodies to buffers ---- */
  function upload() {
    mesh?.dispose();
    mesh = null;
    if (tiles) gl.deleteTexture(tiles.tex);
    tiles = null;
    if (!places.length) return;
    const unique = [...new Set(places.map((p) => p.body))];
    const width = Math.max(1024, ...unique.map((b) => b.tileWidth));
    const spot = new Map<MochiBody, [number, number]>();
    let x = 0, y = 0, row = 0;
    for (const b of unique) {
      if (x + b.tileWidth > width) { x = 0; y += row; row = 0; }
      spot.set(b, [x, y]);
      x += b.tileWidth;
      row = Math.max(row, b.tileHeight);
    }
    const data = new Float32Array(width * (y + row) * 4);
    for (const b of unique) {
      const [X, Y] = spot.get(b)!;
      for (let j = 0; j < b.tileHeight; j++) data.set(b.tile.subarray(j * b.tileWidth * 4, (j + 1) * b.tileWidth * 4), ((Y + j) * width + X) * 4);
    }
    tiles = g.texture({ data, width, height: y + row, channels: 4 });
    const total = places.reduce((a, p) => a + p.body.surface.length / 3, 0);
    const rest = new Float32Array(total * 4);
    const pixel = new Float32Array(total * 2);
    const slots = [0, 1, 2, 3].map(() => new Float32Array(total * 4));
    const index = new Uint32Array(places.reduce((a, p) => a + p.body.index.length, 0));
    let v = 0, q = 0, n = 0;
    places.forEach((p, b) => {
      const { body } = p;
      const [X, Y] = spot.get(body)!;
      const m = body.surface.length / 3;
      for (let i = 0; i < m; i++) {
        rest.set([body.surface[i * 3] * p.size, body.surface[i * 3 + 1] * p.size, body.surface[i * 3 + 2] * p.size * p.size, b], (v + i) * 4);
        pixel.set([body.pixel[i * 2] + X, body.pixel[i * 2 + 1] + Y], (v + i) * 2);
        for (let e = 0; e < 4; e++) {
          slots[0][(v + i) * 4 + e] = body.node8[i * 8 + e] + n;
          slots[1][(v + i) * 4 + e] = body.node8[i * 8 + 4 + e] + n;
          slots[2][(v + i) * 4 + e] = body.weight8[i * 8 + e];
          slots[3][(v + i) * 4 + e] = body.weight8[i * 8 + 4 + e];
        }
      }
      for (let i = 0; i < body.index.length; i++) index[q + i] = body.index[i] + v;
      v += m;
      q += body.index.length;
      n += body.mass.length;
    });
    mesh = g.mesh({
      rest: { size: 4, data: rest }, pixel: { size: 2, data: pixel },
      n0: { size: 4, data: slots[0] }, n1: { size: 4, data: slots[1] }, w0: { size: 4, data: slots[2] }, w1: { size: 4, data: slots[3] },
      side: { size: 1, data: new Float32Array([1, -1]), instanced: true },
    }, surfaceSlots, index);
  }

  /* ---- simulation: rebuilt only when something it depends on really changed ---- */
  function wakeWorld() {
    const o = host.opts;
    const s = host.score;
    const key = JSON.stringify([version, o.softness, o.bounce, o.gravity, o.stickiness, o.flour > 0 ? o.flour : 0, o.seed, s.hold, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    const cue = (t: number) => {
      const q = leaving ? t : Math.min(t, s.hold);
      return {
        held: (rank: number) => held(rank, q),
        guide: at(s, 'guide', q), breath: at(s, 'breath', q), tilt: (at(s, 'tilt', q) * Math.PI) / 180,
      };
    };
    world = mochiWorld(places, o, { half: wide / 2 - 0.02, top: lookY + tall * 0.56 }, cue, (x, y, t) => pick(x, y, leaving ? t : Math.min(t, s.hold)));
    sim = new Sim<MochiState>({ dt: MOCHI_DT, every: 60, init: world.init, clone: world.clone, advance: world.advance }, host.input);
    const near: number[] = [];
    const W = world;
    inverse = new Float64Array(W.nodes * 4);
    places.forEach((p, b) => {
      const { springs } = p.body;
      for (let i = 0; i < springs.length; i += 2) { const a = springs[i] + W.from[b], c = springs[i + 1] + W.from[b]; near.push(a, c, c, a); }
    });
    pairs = Int32Array.from(near);
    for (let i = 0; i < pairs.length; i += 2) {
      const a = pairs[i], c = pairs[i + 1];
      const X = W.restX[c] - W.restX[a], Y = W.restY[c] - W.restY[a];
      inverse[a * 4] += X * X; inverse[a * 4 + 1] += X * Y; inverse[a * 4 + 2] += Y * Y;
    }
    for (let n = 0; n < W.nodes; n++) {
      const a = inverse[n * 4], b = inverse[n * 4 + 1], c = inverse[n * 4 + 2], d = 1 / (a * c - b * b);
      inverse[n * 4] = c * d; inverse[n * 4 + 1] = -b * d; inverse[n * 4 + 2] = -b * d; inverse[n * 4 + 3] = a * d;
    }
    nodeTex.height = Math.max(1, Math.ceil((W.nodes * 2) / 512));
    nodeData = new Float32Array(512 * nodeTex.height * 4);
    gl.bindTexture(gl.TEXTURE_2D, nodeTex.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 512, nodeTex.height, 0, gl.RGBA, gl.FLOAT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  }

  /** Positions, speeds and local deformation of every node, ready for the vertex shader. Returns the top speed. */
  function pose(s: MochiState, W: MochiWorld, t: number): number {
    const d = nodeData;
    d.fill(0);
    for (let i = 0; i < pairs.length; i += 2) {
      const a = pairs[i], c = pairs[i + 1], o = a * 8 + 4, k = a * 4;
      const X = W.restX[c] - W.restX[a], Y = W.restY[c] - W.restY[a];
      const x = s.x[c] - s.x[a], y = s.y[c] - s.y[a];
      const U = X * inverse[k] + Y * inverse[k + 2], V = X * inverse[k + 1] + Y * inverse[k + 3];
      d[o] += x * U; d[o + 1] += x * V; d[o + 2] += y * U; d[o + 3] += y * V;
    }
    let fast = 0;
    for (let n = 0; n < W.nodes; n++) {
      const o = n * 8;
      d[o] = s.x[n] - d[o + 4] * W.restX[n] - d[o + 5] * W.restY[n];
      d[o + 1] = s.y[n] - d[o + 6] * W.restX[n] - d[o + 7] * W.restY[n];
      d[o + 2] = s.vx[n];
      d[o + 3] = s.vy[n];
      if (s.y[n] < tall * 1.1) fast = Math.max(fast, s.vx[n] * s.vx[n] + s.vy[n] * s.vy[n]);
    }
    // Letters still waiting above the frame are not there yet: no shadow may give them away.
    places.forEach((p, b) => { if (s.landed[b] < 0 && held(p.rank, t) > 0.5) d.fill(0, W.from[b] * 8, W.from[b + 1] * 8); });
    gl.bindTexture(gl.TEXTURE_2D, nodeTex.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, nodeTex.height, gl.RGBA, gl.FLOAT, d);
    return Math.sqrt(fast);
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (['*', 'size', 'font', 'text', 'seed'].some((k) => changed.has(k))) {
        if (changed.has('font')) bodies.clear(); // the web font has arrived: what we have was cut from a fallback
        arrange();
        upload();
        version++;
      }
      return Math.max(1, places.length);
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      wakeWorld();
      // Past the hold, either the exit plays or a visitor's take goes on; they are different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold); }
      const state = sim!.at(clock);
      const lead = clock - Math.floor(clock / MOCHI_DT + 1e-6) * MOCHI_DT;
      const speed = pose(state, world!, t);

      const cam = camera(t);
      const roll = (at(s, 'tilt', t) * Math.PI) / 180;
      const sway = at(s, 'light', t) * 0.35;
      let L = [-0.52 + sway * 0.6, 0.98, 0.62];
      L = [L[0] * Math.cos(roll) - L[1] * Math.sin(roll), L[0] * Math.sin(roll) + L[1] * Math.cos(roll), L[2]]; // the lamp does not tip with the floor
      const size = Math.hypot(...L);
      L = L.map((v) => v / size);

      /* light space: an upright box around everything that can cast a shadow on what is visible */
      const reach = Math.max(wide / 2, 1) + 0.6;
      const top = tall * 0.75 + 0.6;
      const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const len = Math.hypot(L[2], L[0]);
      const lr = [L[2] / len, 0, -L[0] / len];
      const lu = cross(L, lr);
      const mid = [0, top / 2, 0];
      const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const half = (a: number[]) => Math.abs(a[0]) * reach + (Math.abs(a[1]) * top) / 2 + Math.abs(a[2]) * 0.5;
      const row = (a: number[], sign: number) => { const k = sign / half(a); return [a[0] * k, a[1] * k, a[2] * k, -dot(a, mid) * k]; };
      const far = Math.max(half(L), top) * 1.6 / half(L);
      const lz = row(L, -1 / far);
      const lightSpace = { lx: row(lr, 1), ly: row(lu, 1), lz };

      const puff = 1.18 * o.inflate;
      const clear = rgba(o.ground)[3] < 0.5;
      const sea = clear ? [0.62, 0.7, 0.78] : linear(o.ground).slice(0, 3);
      const tint = new Float32Array(MOCHI_MAX * 3);
      const list = o.palette.length ? o.palette : ['#ffffff'];
      places.forEach((_, i) => tint.set(linear(list[i % list.length]).slice(0, 3), i * 3));

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shadowBuffer);
      gl.viewport(0, 0, SHADOW, SHADOW);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      g.blend('off');
      if (mesh) { depthOnly.use({ nodes: nodeTex, lag: lead, puff, ...lightSpace }); g.draw(mesh); }
      gl.disable(gl.DEPTH_TEST);

      /* near-by maps: 48 px per em, then two blurs */
      const frame = [-wide / 2 - 0.5, -0.4, wide + 1, tall + 0.8];
      const fine = Math.min(48, 900 / Math.max(frame[2], frame[3]));
      const fw = Math.round(frame[2] * fine), fh = Math.round(frame[3] * fine);
      g.resize(map0, fw, fh);
      for (const m of [map1, map1b]) g.resize(m, fw >> 1, fh >> 1);
      for (const m of [map2, map2b]) g.resize(m, fw >> 2, fh >> 2);
      g.begin(map0);
      if (mesh) { front.use({ nodes: nodeTex, lag: lead, puff, frame, tint }); g.draw(mesh, undefined, 1); }
      const soften = (src: Target, half1: Target, out: Target, sigma: number) => {
        const k = sigma / 3;
        g.begin(half1); blur.use({ src, dir: [k / frame[2], 0] }); g.draw();
        g.begin(out); blur.use({ src: half1, dir: [0, k / frame[3]] }); g.draw();
      };
      soften(map0, map1b, map1, 0.055);
      soften(map1, map2b, map2, 0.17);

      /* flour */
      let live = 0;
      for (let i = 0; i < state.dust.length; i += 8) {
        const age = state.dust[i + 6];
        if (age > 1.3) continue;
        const grow = 0.02 + 0.085 * Math.sqrt(age);
        grains.set([state.dust[i], state.dust[i + 1], state.dust[i + 2], grow * state.dust[i + 7]], live * 4);
        veils[live++] = 0.42 * (1 - age / 1.3) ** 2 * Math.min(1, age * 40);
      }
      if (live) { dustMesh.update('grain', grains); dustMesh.update('veil', veils); }

      const W = g.canvas.width, H = g.canvas.height;
      const blurPx = speed * (o.shutter / 360 / 24) * (H / tall);
      const samples = still ? (quality > 0.8 ? 10 : 3) : blurPx < 1.5 || quality < 0.5 ? 1 : quality > 0.8 ? 4 : 2;
      const lens = [tall / wide / TAN, 1 / TAN, 0];
      let pass = 0;
      film.expose(t, Math.max(o.shutter, 1e-4), samples, (tm, target) => {
        pass++;
        const jitter = samples > 1 ? [(((pass * 0.7548777) % 1) - 0.5) * 2 / W, (((pass * 0.5698403) % 1) - 0.5) * 2 / H] : [0, 0];
        const shared = {
          shadowMap: shadowTex, near1: map1, near2: map2, ...lightSpace, frame, toLight: L, eye: cam.eye, eye0: cam.eye,
          camR: cam.r, camU: cam.u, camF: cam.f, lens, jitter, ground: sea, shade: o.shadow, turnBy: samples > 1 ? (pass * 0.618) % 1 : 0,
          flour: o.flour, taps: still || quality > 0.8 ? 14 : 8, span: deepest,
        };
        if (msaa) { sizeStage(W, H); gl.bindFramebuffer(gl.FRAMEBUFFER, stage); gl.viewport(0, 0, W, H); }
        gl.clearDepth(1);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.disable(gl.DEPTH_TEST);
        floor.use({ ...shared, solid: clear ? 0 : 1 });
        g.draw();
        if (mesh && tiles) {
          gl.enable(gl.DEPTH_TEST);
          dough.use({ ...shared, nodes: nodeTex, lag: lead + tm - t, puff, tint, tiles, tilesSize: [tiles.width, tiles.height], sheen: o.sheen });
          g.draw(mesh);
        }
        if (live) {
          gl.enable(gl.DEPTH_TEST);
          gl.depthMask(false);
          g.blend('over');
          powder.use(shared);
          g.draw(dustMesh, undefined, live);
          g.blend('off');
          gl.depthMask(true);
        }
        gl.disable(gl.DEPTH_TEST);
        if (msaa) {
          gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.fbo);
          gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        }
      });
    },
    dispose: () => g.dispose(),
  };
}

const mochi = define({
  id: 'mochi',
  params,
  score,
  mount,
  demo,
  poster: 0.42,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3,
  say: (o) => o.text,
});

export type MochiOptions = NonNullable<Parameters<typeof mochi>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { mochi };
