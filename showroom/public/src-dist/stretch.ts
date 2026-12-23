/**
 * Stretch  伸縮
 * 格線跟著拍子推擠，字被拉長壓扁，筆畫粗細不變。
 *
 * Overshoot, MIT licence. One file, no dependencies.
 *
 *   import { stretch } from './stretch';
 *   const piece = stretch('#stage', { text: '寸土\nINCH●\n必爭' });   // a selector or an element
 *
 * piece.play() pause() replay() seek(seconds) set({ option: value }) on('end', fn) destroy()
 * piece.score lists every keyframe; pass { score: { tracks: { … } } } to retime it.
 * It fills its container. A container without a height gets 1.6:1.
 *
 * Options
 *   text      '寸土\nINCH●\n必爭'     text, up to 30            文字：每行一列；●、■ 會變成填滿格子的色塊
 *   font      CSS font without a size   字體
 *             '900 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   perRow    0                       0–8 字                    每列字數：0 = 依換行，只有一行時自動排成方塊
 *   lock      1                       0–1                       筆畫鎖定：1 = 只拉開筆畫之間的空間，0 = 一般的縮放變形
 *   weight    1.35                    0.4–2.2 ×                 筆畫粗細：與格子大小無關，整張海報同一個粗細
 *   contrast  0.7                     0–1                       長短差：主角的格子比鄰居大多少，0 = 平均分配
 *   gap       0.9                     0–2.5 ×                   字距：以筆畫粗細為單位
 *   bpm       126                     60–180 BPM                節拍：每一次推擠都落在拍點上
 *   swing     0.2                     0–1                       搖擺：半拍往後拖多少
 *   bounce    0.5                     0–1                       彈性：接縫到位後晃幾下，拖曳放開時也一樣
 *   paper     '#bfe6d3'               color or 'transparent'    底色
 *   ink       '#2b0f2c'               color                     文字顏色
 *   hot       '#ff4a2e'               color or 'transparent'    色塊顏色
 *
 * Options every piece has
 *   speed     1                       0.1–3                     playback rate
 *   loop      false                   true | false              start again at the end
 *   rest      0.6                     0–4 s                     pause between loops
 *   exit      false                   true | false              play the exit instead of resting on the finished frame
 *   trigger   'visible'               visible | hover | click | manual  what starts it
 *   seed      1                       1–99                      same number, same motion
 *   quality   0                       0–1                       0 = adapt to the device, 1 = always full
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

/* ========================================================================= pieces/stretch/plan */

/** The poster as numbers: which cells exist, how big they want to be after every hit, and when the hits fall. */
interface StretchPlan {
  /** Characters, row by row. An empty string is a blank cell. */
  rows: string[][];
  /** Index of each row's first cell. */
  first: number[];
  cells: string[];
  /** Cell widths after 0, 1, 2… moves of the upright seams (one number per cell, relative within its row). */
  cols: number[][];
  /** Row heights after 0, 1, 2… moves of the level seams. */
  bands: number[][];
  /** The cell that carries the second colour after 0, 1, 2… hits. */
  stars: number[];
  /** When each of those moves lands, in beats. */
  colBeats: number[];
  bandBeats: number[];
  starBeats: number[];
  /** Beat of the final lock-up. */
  lock: number;
  /** The widest cell of each row and the tallest row in the lock-up: they keep creeping while it holds. */
  wide: number[];
  tall: number;
}
interface StretchPlanSpec { text: string; perRow: number; contrast: number; seed: number }

const START = 1; // beats of line before the first cell opens

/** Lines as typed, or a near-square block when there is only one. */
function stretchRows(text: string, perRow: number): string[][] {
  const chars = (l: string) => graphemes(l).filter((c) => !/^\s*$/.test(c));
  const typed = text.split('\n').filter((l) => l.trim());
  // Words get a row each when they were typed on one line, or when their line is too long.
  const lines = typed.flatMap((l) => (typed.length === 1 || chars(l).length > 8 ? l.trim().split(/\s+/) : [l])).map(chars);
  const split = (line: string[], count: number) => {
    const out: string[][] = [];
    for (let k = 0, at = 0; k < count; k++) {
      const size = Math.ceil((line.length - at) / (count - k));
      out.push(line.slice(at, at + size));
      at += size;
    }
    return out;
  };
  if (!lines.length) return [['', '']];
  if (perRow > 0) return lines.flatMap((l) => split(l, Math.ceil(l.length / perRow)));
  if (lines.length === 1) {
    const line = lines[0];
    if (line.length === 1) return [[line[0], '']]; // a lone character gets an empty cell to push against
    return split(line, Math.max(1, Math.round(Math.sqrt(line.length / 1.3))));
  }
  return lines.flatMap((l) => split(l, Math.ceil(l.length / 8)));
}

function planStretch({ text, perRow, contrast, seed }: StretchPlanSpec): StretchPlan {
  const rows = stretchRows(text, perRow);
  const R = rows.length;
  const cells = rows.flat();
  const first = rows.map((_, r) => rows.slice(0, r).reduce((n, row) => n + row.length, 0));
  const swell = 1 + contrast * 10; // the cell on stage against its neighbours
  const lift = 1 + contrast * 7; // the row on stage against the others

  const star = rows.map(() => 0); // the widest cell of each row
  const open = rows.map(() => 1); // how many cells of each row have opened
  let band = 0; // the tallest row
  let seen = 1; // rows opened
  const colsNow = () => rows.flatMap((row, r) => row.map((_, i) => (i >= open[r] ? 0 : i === star[r] ? swell : 1)));
  const bandsNow = () => rows.map((_, r) => (r >= seen ? 0 : r === band ? lift : 1));

  const cols = [colsNow()], bands = [bandsNow()], stars = [0];
  const colBeats: number[] = [], bandBeats: number[] = [], starBeats: number[] = [];
  const hit = (beat: number, what: 'cols' | 'bands' | 'both') => {
    if (what !== 'bands') { cols.push(colsNow()); colBeats.push(beat); }
    if (what !== 'cols') { bands.push(bandsNow()); bandBeats.push(beat); }
    const next = first[band] + star[band];
    if (next !== stars[stars.length - 1]) { stars.push(next); starBeats.push(beat); }
  };

  // Act one: every cell is opened from nothing by its own hit and takes the stage.
  let at = START;
  rows.forEach((row, r) => {
    const quick = R > 4;
    const groups = Math.min(row.length, quick ? 4 : 8);
    const phrase = quick ? row.map((_, k) => (k * 0.5) / groups) : groups === 5 ? [0, 0.25, 0.5, 0.75, 1.5] : groups > 3 ? row.map((_, k) => k * 0.25) : [0, 0.5, 1.5];
    for (let k = 0; k < groups; k++) {
      open[r] = Math.ceil((row.length * (k + 1)) / groups);
      star[r] = open[r] - 1;
      if (r > 0 && k === 0) { band = r; seen = r + 1; cols[cols.length - 1] = colsNow(); hit(at, 'bands'); } else if (k > 0) hit(at + phrase[k], 'cols');
    }
    at += quick ? 0.5 : groups === 1 ? 1.5 : 2;
  });
  // Act two: the seams of all rows, then the rows, then both; a stop; and everything slams into place.
  at = Math.ceil(at - (rows[R - 1].length < 3 ? 1 : 0));
  rows.forEach((row, r) => { star[r] = r % 2 ? 0 : row.length - 1; });
  if (star[band] === stars[stars.length - 1] - first[band]) star[band] = rows[band].length - 1 - star[band];
  hit(at, 'cols');
  if (R > 1) { band = (band + 1) % R; hit(at + 0.5, 'bands'); }
  rows.forEach((row, r) => { star[r] = (star[r] + 1) % row.length; });
  if (R > 2) band = (band + 1) % R;
  hit(at + 1.5, R > 2 ? 'both' : 'cols');
  const lock = at + 3;

  // The lock-up: long rows lie flat, one row stands tall, one cell in each row runs wide.
  const long = Math.max(...rows.map((r) => r.length));
  const even = rows.every((r) => r.length === long);
  const tall = even ? seed % R : rows.reduce((best, r, k) => (r.length < rows[best].length || (r.length === rows[best].length && hash(seed, k, 5) > hash(seed, best, 5)) ? k : best), 0);
  const wide = rows.map((r, k) => (k + seed) % r.length);
  const slim = /^[iIjl1.,:;!|'’、。，．・：；！]$/;
  cols.push(rows.flatMap((row, r) => row.map((ch, i) => (ch === '' ? 0.5 : (i === wide[r] ? 1 + contrast * 2.4 : 1 + contrast * 0.6 * hash(seed, r, i)) * (slim.test(ch) ? 0.6 : 1)))));
  bands.push(rows.map((row, r) => (r === tall ? 1 + contrast * 1.1 : (1 + contrast * 0.4 * hash(seed, r, 9)) * (!even && row.length === long ? 1 - contrast * 0.55 : 1))));
  colBeats.push(lock);
  bandBeats.push(lock);
  stars.push(first[tall] + wide[tall]);
  starBeats.push(lock);
  return { rows, first, cells, cols, bands, stars, colBeats, bandBeats, starBeats, lock, wide, tall };
}

function scoreStretch(p: StretchPlan, bpm: number, swing: number): Score {
  const beat = 60 / bpm;
  // Swing leans on every half beat; quarters move along with it.
  const time = (b: number) => {
    const whole = Math.floor(b), f = b - whole, mid = 0.5 + swing / 6;
    return (whole + (f < 0.5 ? f * 2 * mid : mid + (f - 0.5) * 2 * (1 - mid))) * beat;
  };
  /** A staircase: each move sets off just before its beat and lands on it. */
  const steps = (beats: number[]): Key[] => {
    const keys: Key[] = [];
    beats.forEach((b, k) => {
      const t = time(b), from = Math.max(t - 0.1, k ? time(beats[k - 1]) + 0.005 : 0);
      keys.push({ t: from, v: k, e: [0.7, -0.35, 0.8, 0.5] }, { t, v: k + 1, e: 'hold' });
    });
    if (!keys.length) keys.push({ t: 0, v: 0 });
    return keys;
  };
  const go = time(START);
  const slam = time(p.lock);
  const hold = slam + Math.max(1.9, beat * 4);
  return {
    tracks: {
      wide: { label: '線長', keys: [{ t: 0, v: 1, e: [0.8, -0.12, 0.7, 1] }, { t: go * 0.66, v: 0.04, e: [0.5, 0, 0.6, 0.4] }, { t: go - 0.05, v: 0.03, e: [0.5, 0, 0.3, 1] }, { t: go + 0.07, v: 1 }] },
      tall: { label: '開口高', keys: [{ t: go - 0.03, v: 0, e: [0.5, 0, 0.6, 0.7] }, { t: go + 0.08, v: 1, e: [0.2, 0.7, 0.6, 1] }, { t: go + 0.15, v: 0.93, e: [0.4, 0, 0.5, 1] }, { t: go + 0.26, v: 1, e: 'hold' }, { t: hold, v: 1, e: [0.7, -0.05, 0.85, 0.5] }, { t: hold + beat * 0.5, v: 0.24, e: [0.15, 0.8, 0.3, 1] }, { t: hold + beat * 0.75, v: 0.3, e: [0.7, 0, 0.9, 0.5] }, { t: hold + beat * 1.5, v: 0 }] },
      cols: { label: '直縫', unit: '拍', keys: steps(p.colBeats) },
      bands: { label: '橫縫', unit: '拍', keys: steps(p.bandBeats) },
      field: { label: '色塊', unit: '格', keys: steps(p.starBeats) },
      drift: { label: '呼吸', keys: [{ t: slam + 0.3, v: 0, e: 'linear' }, { t: hold + beat, v: 1 }] },
    },
    marks: [{ t: go, label: '打開' }, { t: time(p.colBeats[p.colBeats.length - 2] ?? p.lock), label: '急停' }, { t: slam, label: '定版' }, { t: hold + beat * 0.5, label: '壓扁' }],
    hold,
    end: hold + beat * 1.5 + 0.12,
  };
}

/* ================================================================================ core/contour */

/** A closed outline as [x0, y0, x1, y1, …] in bitmap pixels. `hole` is true for counters. */
interface Outline {
  points: number[];
  hole: boolean;
  area: number;
}

/**
 * Trace a coverage bitmap into sub-pixel outlines (marching squares at 50%).
 * This is how pieces get real vector shapes out of any font the browser can draw, no font parser needed.
 */
function trace(r: Pick<Raster, 'data' | 'width' | 'height'>, tolerance = 0.25): Outline[] {
  const { data, width: w, height: h } = r;
  const v = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : data[y * w + x]);
  const iso = 127.5;
  const cut = (a: number, b: number) => (iso - a) / (b - a);
  // Each cell edge that crosses the iso level gets an id; segments link edge to edge, ink on the right.
  const next = new Map<number, number>();
  const pos = new Map<number, [number, number]>();
  const W = w + 2;
  const H = (x: number, y: number) => ((y + 1) * W + x + 1) * 2; // horizontal edge from (x,y) to (x+1,y)
  const V = (x: number, y: number) => ((y + 1) * W + x + 1) * 2 + 1; // vertical edge from (x,y) to (x,y+1)
  for (let y = -1; y < h; y++) {
    for (let x = -1; x < w; x++) {
      const a = v(x, y), b = v(x + 1, y), c = v(x + 1, y + 1), d = v(x, y + 1);
      const code = (a > iso ? 8 : 0) | (b > iso ? 4 : 0) | (c > iso ? 2 : 0) | (d > iso ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const T = () => { const e = H(x, y); pos.set(e, [x + cut(a, b), y]); return e; };
      const B = () => { const e = H(x, y + 1); pos.set(e, [x + cut(d, c), y + 1]); return e; };
      const L = () => { const e = V(x, y); pos.set(e, [x, y + cut(a, d)]); return e; };
      const R = () => { const e = V(x + 1, y); pos.set(e, [x + 1, y + cut(b, c)]); return e; };
      const link = (p: number, q: number) => next.set(p, q);
      switch (code) {
        case 1: link(L(), B()); break;
        case 2: link(B(), R()); break;
        case 3: link(L(), R()); break;
        case 4: link(R(), T()); break;
        case 6: link(B(), T()); break;
        case 7: link(L(), T()); break;
        case 8: link(T(), L()); break;
        case 9: link(T(), B()); break;
        case 11: link(T(), R()); break;
        case 12: link(R(), L()); break;
        case 13: link(R(), B()); break;
        case 14: link(B(), L()); break;
        case 5: if ((a + b + c + d) / 4 > iso) { link(L(), T()); link(R(), B()); } else { link(L(), B()); link(R(), T()); } break;
        case 10: if ((a + b + c + d) / 4 > iso) { link(T(), R()); link(B(), L()); } else { link(T(), L()); link(B(), R()); } break;
      }
    }
  }
  const out: Outline[] = [];
  while (next.size) {
    const first = next.keys().next().value as number;
    let e = first;
    const pts: number[] = [];
    while (next.has(e)) {
      const [x, y] = pos.get(e)!;
      pts.push(x + 0.5, y + 0.5); // pixel centres to bitmap coordinates
      const to = next.get(e)!;
      next.delete(e);
      e = to;
    }
    const points = tolerance > 0 ? simplify(pts, tolerance) : pts;
    const area = signedArea(points);
    if (points.length >= 6 && Math.abs(area) > 0.5) out.push({ points, area: Math.abs(area), hole: area < 0 });
  }
  return out;
}

/** Shoelace area; positive when the outline runs clockwise on screen (y down). */
function signedArea(p: readonly number[]): number {
  let s = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) s += p[j] * p[i + 1] - p[i] * p[j + 1];
  return s / 2;
}

/** Douglas–Peucker on a closed outline. */
function simplify(p: number[], tol: number): number[] {
  const n = p.length / 2;
  if (n < 4) return p;
  // Split at the two points farthest apart from point 0, so the ring has stable anchors.
  let far = 0;
  let best = -1;
  for (let i = 1; i < n; i++) {
    const d = (p[i * 2] - p[0]) ** 2 + (p[i * 2 + 1] - p[1]) ** 2;
    if (d > best) { best = d; far = i; }
  }
  const keep = new Uint8Array(n + 1);
  keep[0] = keep[far] = keep[n] = 1;
  const X = (i: number) => p[(i % n) * 2];
  const Y = (i: number) => p[(i % n) * 2 + 1];
  const stack = [0, far, far, n];
  while (stack.length) {
    const b = stack.pop()!;
    const a = stack.pop()!;
    const dx = X(b) - X(a);
    const dy = Y(b) - Y(a);
    const len = Math.hypot(dx, dy) || 1e-9;
    let worst = tol;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((X(i) - X(a)) * dy - (Y(i) - Y(a)) * dx) / len;
      if (d > worst) { worst = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; stack.push(a, at, at, b); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(p[i * 2], p[i * 2 + 1]);
  return out;
}

/* ======================================================================== pieces/stretch/glyph */

/**
 * Turns one glyph of any font into a shape that can be made wider or taller without its strokes
 * getting fatter.
 *
 * 1. Trace the glyph. From every outline point look straight across the stroke; halfway is the
 *    middle line. What is left are short runs without an opposite side: caps, joints and bends.
 * 2. Mark which slices of the x axis hold upright strokes and which slices of the y axis hold level
 *    ones. Those slices are rigid, everything between them is rubber: nine-slice scaling with as
 *    many slices as the character has strokes.
 * 3. To reach a new size only the middle line is stretched, mostly in the rubber. The outline is
 *    then put back around it at its old distance, turned with the stroke, and the runs in between are
 *    rebuilt from the strokes they join. So stems, diagonals and curves all keep their weight, and
 *    thin only when there is no space left between them.
 */
interface StretchGlyph {
  /** Ink size in raster pixels. */
  width: number;
  height: number;
  /** Mean stroke thickness in raster pixels. */
  stroke: number;
  /** A colour emoji: no outline, only a picture. */
  picture?: HTMLCanvasElement;
  /** Outline points, relative to the ink's top left. */
  n: number;
  x: Float32Array;
  y: Float32Array;
  corner: Uint8Array;
  /** Unit normal into the ink. */
  nx: Float32Array;
  ny: Float32Array;
  /** Index where each contour starts, plus one past the end. */
  starts: number[];
  /** Points that have an opposite side, and the runs of points between them that have none. */
  sure: Uint8Array;
  runs: StretchRun[];
  ax: StretchAxis;
  ay: StretchAxis;
}
/** One axis: how much of it is rigid, and where things are on it. */
interface StretchAxis {
  size: number;
  rigid: number;
  /** The point of the middle line each outline point belongs to, and a little further along both ways. */
  core: StretchSpots;
  fore: StretchSpots;
  back: StretchSpots;
  /** Rigid length before a position. */
  read: (u: number) => number;
  /** From that point to the outline. */
  arm: Float32Array;
}
/** Points between two sure ones, a and b, that have no opposite side of their own. */
interface StretchRun {
  /**
   * bend: a joint or corner, rebuilt where its two sides now meet; p and q = distances from there.
   * flat: the end of an upright or level stroke, or a level cut; p = position between its two sides.
   * cap: anything else. It moves with the middle line, p of the way from a to b.
   */
  kind: 'bend' | 'flat' | 'cap';
  a: number;
  b: number;
  /** Where the directions at a and b are read. */
  fromA: number;
  fromB: number;
  /** flat: 1 = the stroke runs along y. */
  axis: 0 | 1;
  /** bend: distance from a and b to the corner. flat: reachA = least thickness. */
  reachA: number;
  reachB: number;
  /** Which way it turns. round: bend: tan(half the turn), as a wider corner needs a shorter fillet. flat: how upright its sides must stay. */
  side: number;
  round: number;
  /** bend: for a notch, the outline point behind it and how much ink has to stay in between. */
  wall: number;
  depth: number;
  points: number[];
  p: number[];
  /** flat: the height each point hangs from, and the rigid length before it. */
  q: number[];
  firm: number[];
  /** Position along the outline from a to b. */
  way: number[];
}
interface StretchSpots { at: Float32Array; firm: Float32Array }

const GRAIN = 380; // font size the outline is traced at
const pictureLike = /\p{Emoji_Presentation}|\ufe0f|\u200d/u;

function readStretchGlyph(ch: string, font: string): StretchGlyph | null {
  if (!ch) return null;
  const r = rasterize(ch, font, GRAIN);
  const loops = trace(r, 0.12).map((o) => stretchSharpen(o.points)).filter((p) => p.length >= 6);
  if (!loops.length) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of loops) for (let i = 0; i < p.length; i += 2) {
    x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]);
    y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]);
  }
  const width = Math.max(1, x1 - x0);
  const height = Math.max(1, y1 - y0);

  // The largest outline is certainly ink; those running the other way round are holes.
  const areas = loops.map(signedArea);
  const main = areas.reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
  const hollow = areas.map((a) => a * main < 0);

  // Short edges everywhere: a long straight line has to be able to bend when its two ends move apart.
  const inkArea = Math.abs(areas.reduce((a, b) => a + b, 0));
  const inkEdge = loops.reduce((sum, p) => { for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; sum += Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1]); } return sum; }, 0);
  const stroke = (2 * inkArea) / inkEdge;
  const step = clamp(stroke * 0.2, 4, 12);
  const px: number[] = [];
  const py: number[] = [];
  const corner: number[] = [];
  const starts: number[] = [];
  for (const p of loops) {
    starts.push(px.length);
    const n = p.length / 2;
    for (let i = 0; i < n; i++) {
      const a = (i + n - 1) % n, b = (i + 1) % n;
      const ax = p[i * 2] - p[a * 2], ay = p[i * 2 + 1] - p[a * 2 + 1];
      const bx = p[b * 2] - p[i * 2], by = p[b * 2 + 1] - p[i * 2 + 1];
      const cos = (ax * bx + ay * by) / ((Math.hypot(ax, ay) * Math.hypot(bx, by)) || 1);
      const long = Math.hypot(bx, by);
      const sharp = cos < 0.8 ? 1 : 0;
      // Even a short side gets points of its own: it may be all there is of a stem between two counters.
      const square = long > 2.5 && Math.min(Math.abs(bx), Math.abs(by)) < long * 0.04;
      const cuts = Math.max(long > 6 && sharp ? 4 : square ? 3 : 1, Math.ceil(long / step));
      for (let k = 0; k < cuts; k++) {
        px.push(p[i * 2] - x0 + (bx * k) / cuts);
        py.push(p[i * 2 + 1] - y0 + (by * k) / cuts);
        corner.push(k === 0 ? sharp : 0);
      }
    }
  }
  const n = px.length;
  starts.push(n);
  const x = Float32Array.from(px), y = Float32Array.from(py);

  const prev = new Int32Array(n), next = new Int32Array(n), nx = new Float32Array(n), ny = new Float32Array(n);
  for (let c = 0; c + 1 < starts.length; c++) {
    const from = starts[c], end = starts[c + 1];
    for (let i = from; i < end; i++) {
      prev[i] = i > from ? i - 1 : end - 1;
      next[i] = i + 1 < end ? i + 1 : from;
    }
  }
  /** Follow the outline for a while, but not round a corner. */
  const walk = (i: number, to: Int32Array, far: number) => {
    let k = i;
    for (let w = 0; w < far && !(corner[k] && k !== i); k = to[k]) w += Math.hypot(x[to[k]] - x[k], y[to[k]] - y[k]);
    return k;
  };
  // Normals into the ink. trace() keeps the ink on the right of travel (y points down).
  const chord = (a: number, b: number) => {
    const l = Math.hypot(x[b] - x[a], y[b] - y[a]) || 1;
    return [-(y[b] - y[a]) / l, (x[b] - x[a]) / l];
  };
  for (let i = 0; i < n; i++) [nx[i], ny[i]] = chord(prev[i], next[i]);
  // Traced slopes wobble a little. Where the outline is straight, read its direction from further apart.
  const calm = Array.from({ length: n }, (_, i) => {
    const near = [nx[i], ny[i]];
    if (corner[i] || Math.max(Math.abs(nx[i]), Math.abs(ny[i])) > 0.9999) return near;
    const a = walk(i, prev, stroke * 0.3), b = walk(i, next, stroke * 0.3), c = chord(a, b);
    for (let k = next[a]; k !== b; k = next[k]) if (nx[k] * c[0] + ny[k] * c[1] < 0.994) return near;
    return c;
  });
  // Level means level: half a degree of tracing noise would show once a stroke is ten times as wide.
  calm.forEach((c, i) => {
    nx[i] = Math.abs(c[0]) < 0.03 ? 0 : Math.abs(c[1]) < 0.03 ? Math.sign(c[0]) : c[0];
    ny[i] = Math.abs(c[1]) < 0.03 ? 0 : Math.abs(c[0]) < 0.03 ? Math.sign(c[1]) : c[1];
  });
  // Dots and blocks have no strokes to protect: they simply fill the space.
  const solid = stroke > Math.min(width, height) * 0.42 && Math.max(width, height) < 3 * Math.min(width, height);

  // Look across the stroke from every point.
  const sure = new Uint8Array(n);
  const far = new Float32Array(n);
  const mate = new Int32Array(n);
  const reach = stroke * 2;
  if (!solid) for (let i = 0; i < n; i++) {
    if (corner[i]) continue;
    const dx = nx[i], dy = ny[i];
    let near = reach, facing = 0;
    for (let k = 0; k < n; k++) {
      const ex = x[next[k]] - x[k], ey = y[next[k]] - y[k];
      const l = Math.hypot(ex, ey) || 1e-6;
      const cos = (dy * ex - dx * ey) / l; // our normal against theirs
      if (cos > -0.05) continue;
      const wx = x[k] - x[i], wy = y[k] - y[i];
      const t = (wy * ex - wx * ey) / (l * cos);
      if (t < 0.5 || t >= near) continue;
      const along = ((dx * t - wx) * ex + (dy * t - wy) * ey) / l;
      if (along < -0.01 || along > l + 0.01) continue;
      near = t;
      facing = -cos;
      mate[i] = k;
    }
    far[i] = near;
    if (near < reach && facing > 0.95) sure[i] = 1;
  }

  // A lucky hit inside a joint is not a stroke, and neither is a tight bend or the short slope of a
  // cut corner. Doubt those: if the bend can be rebuilt between the two strokes it joins, it will be.
  const doubt = new Uint8Array(n);
  const tight = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const a = walk(i, prev, stroke * 0.5), b = walk(i, next, stroke * 0.5);
    tight[i] = !sure[i] || (!corner[a] && !corner[b] && nx[a] * nx[b] + ny[a] * ny[b] < 0.82) ? 1 : 0;
  }
  const lone: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!sure[i]) continue;
    const agree = (k: number) => sure[k] && Math.abs(far[i] - far[k]) < stroke * 0.15 && nx[i] * nx[k] + ny[i] * ny[k] > 0.9;
    if (!agree(prev[i]) && !agree(next[i]) && Math.max(Math.abs(nx[i]), Math.abs(ny[i])) < 0.9995) lone.push(i);
    else if (tight[i] && tight[mate[i]]) doubt[i] = 1;
  }
  for (const i of lone) sure[i] = 0;
  for (let i = 0; i < n; i++) {
    if (!sure[i] || sure[prev[i]]) continue;
    const run = [i];
    let w = 0;
    for (let k = i; sure[next[k]] && next[k] !== i; k = next[k]) { run.push(next[k]); w += Math.hypot(x[next[k]] - x[k], y[next[k]] - y[k]); }
    const m = run[run.length >> 1];
    if (w < stroke * 0.9 && Math.max(Math.abs(nx[m]), Math.abs(ny[m])) < 0.97) for (const k of run) doubt[k] = 1;
  }

  // Where a straight side runs into a fillet, its last point already leans. Leave that one to the bend.
  for (const [to, from] of [[next, prev], [prev, next]]) {
    for (let i = 0; i < n; i++) {
      const a = from[i], b = from[a];
      if (!sure[i] || sure[to[i]] || !sure[a]) continue;
      if (nx[a] * ny[a] === 0 && nx[i] * ny[i] !== 0 && nx[a] * nx[i] + ny[a] * ny[i] > 0.9) sure[i] = doubt[i] = 0;
      if (!sure[b]) continue;
      if (nx[a] * nx[b] + ny[a] * ny[b] > 0.9999 && nx[a] * nx[i] + ny[a] * ny[i] < 0.9995) sure[i] = doubt[i] = 0;
    }
  }

  // A dot is one blob, not a stroke; and an outline that is mostly guesswork is better left alone.
  const blobs: number[] = [];
  for (let c = 0; c + 1 < starts.length; c++) {
    let l = Infinity, r2 = -Infinity, t = Infinity, b = -Infinity, all = 0, lean = 0, sides = 0, turns = 0;
    for (let i = starts[c]; i < starts[c + 1]; i++) {
      l = Math.min(l, x[i]); r2 = Math.max(r2, x[i]); t = Math.min(t, y[i]); b = Math.max(b, y[i]);
      const len = Math.hypot(x[next[i]] - x[i], y[next[i]] - y[i]);
      all += len;
      turns += corner[i];
      if (sure[i] && !doubt[i]) sides |= Math.abs(nx[i]) > Math.abs(ny[i]) ? (nx[i] > 0 ? 1 : 2) : ny[i] > 0 ? 4 : 8;
      if (Math.min(Math.abs(nx[i]), Math.abs(ny[i])) > 0.15 && nx[prev[i]] * nx[next[i]] + ny[prev[i]] * ny[next[i]] > 0.99) lean += len;
    }
    const dot = Math.max(r2 - l, b - t) < stroke * 2.6 && !hollow[c];
    if (dot) blobs.push(c);
    // A hole is safe when at least three of its sides belong to a stroke. Small slanted ones hardly ever are.
    const guess = hollow[c] && ([7, 11, 13, 14, 15].indexOf(sides) < 0 || (turns > 3 && lean > all * 0.35 && Math.min(r2 - l, b - t) < stroke * 1.4));
    if (dot || guess) for (let i = starts[c]; i < starts[c + 1]; i++) sure[i] = doubt[i] = 0;
  }

  const cx = x.slice(), cy = y.slice();
  for (const c of blobs) {
    let l = Infinity, r2 = -Infinity, t = Infinity, b = -Infinity;
    for (let i = starts[c]; i < starts[c + 1]; i++) { l = Math.min(l, x[i]); r2 = Math.max(r2, x[i]); t = Math.min(t, y[i]); b = Math.max(b, y[i]); }
    if (!solid) for (let i = starts[c]; i < starts[c + 1]; i++) { cx[i] = (l + r2) / 2; cy[i] = (t + b) / 2; }
  }
  for (let i = 0; i < n; i++) if (sure[i]) { cx[i] += (nx[i] * far[i]) / 2; cy[i] += (ny[i] * far[i]) / 2; }
  let runs: StretchRun[] = [];
  const known = sure.slice();
  for (let i = 0; i < n; i++) if (doubt[i]) sure[i] = 0;
  // The last stretch before a joint is a poor place to read a direction from: step back into the stroke.
  const inside = (i: number, to: Int32Array) => {
    let k = i;
    for (let w = 0; w < stroke * 1.3; k = to[k]) {
      const m = to[k];
      if (m === i || !sure[m] || nx[m] * nx[i] + ny[m] * ny[i] < 0.985) break;
      w += Math.hypot(x[m] - x[k], y[m] - y[k]);
    }
    return k;
  };
  const connect = () => {
    runs = [];
    for (let a = 0; a < n; a++) {
      if (!sure[a] || sure[next[a]]) continue;
      const points: number[] = [];
      const way = [Math.hypot(x[next[a]] - x[a], y[next[a]] - y[a])];
      let b = next[a];
      for (; !sure[b]; b = next[b]) { points.push(b); way.push(way[way.length - 1] + Math.hypot(x[next[b]] - x[b], y[next[b]] - y[b])); }
      // Direction of travel on both sides.
      const fromA = inside(a, prev), fromB = inside(b, next);
      const ax = ny[fromA], ay = -nx[fromA], bx = ny[fromB], by = -nx[fromB];
      const cross = ax * by - ay * bx, dot = ax * bx + ay * by;
      const run: StretchRun = { kind: 'cap', a, b, fromA, fromB, axis: 0, reachA: 0, reachB: 0, side: Math.sign(cross), round: 1, wall: -1, depth: 0, points, p: [], q: [], way: [], firm: [] };
      runs.push(run);
      const wx = x[b] - x[a], wy = y[b] - y[a];
      const total = way[way.length - 1];
      const outward = nx[a] * wx + ny[a] * wy > 0; // round the end of a stroke, not into a notch
      const ends = points.filter((i) => corner[i]);
      for (const axis of [0, 1] as const) {
        const [u, v] = axis ? [x, y] : [y, x]; // v = the axis the stroke runs along
        const [au, av, bu, bv] = axis ? [ax, ay, bx, by] : [ay, ax, by, bx];
        const level = ends.length === 2 && Math.abs(v[ends[0]] - v[ends[1]]) < stroke * 0.05 && Math.abs(u[ends[0]] - u[ends[1]]) > stroke * 0.35;
        const upright = Math.max(Math.abs(av), Math.abs(bv)) > 0.996;
        if (!(level || upright) || !outward || dot > -0.3 || av * bv > 0 || Math.min(Math.abs(av), Math.abs(bv)) < 0.4 || total > stroke * 12) continue;
        const tip = av < 0 ? Math.min(...points.map((i) => v[i])) : Math.max(...points.map((i) => v[i]));
        const line = (at: number) => [u[a] + (au / av) * (at - v[a]), u[b] + (bu / bv) * (at - v[b])];
        const [ta, tb] = line(tip);
        const side = Math.sign(u[b] - u[a]);
        const least = clamp((tb - ta) * side, stroke * 0.7, stroke);
        const across = points.map((i) => { const [la, lb] = line(v[i]); return ((u[i] - la) * side) / Math.max((lb - la) * side, least); });
        if (across.some((m) => !(m > -0.12 && m < 1.12))) continue;
        run.kind = 'flat';
        run.axis = axis;
        run.side = side;
        run.reachA = least;
        run.round = upright ? 0.06 : 0.6;
        const hang = tip - Math.sign(av) * stroke * 0.5;
        run.p = across.map((m) => clamp(m));
        run.q = points.map((i) => ((v[i] - hang) * av > 0 ? hang : v[i]));
        run.way = way.map((w) => w / total);
        break;
      }
      if (run.kind === 'cap' && Math.abs(cross) > 0.2 && dot > (outward ? -0.5 : -0.98)) {
        const alpha = (wx * by - wy * bx) / cross, beta = (ax * wy - ay * wx) / cross;
        const vx = x[a] + ax * alpha, vy = y[a] + ay * alpha;
        const pq = points.map((i) => {
          // point = corner - p * (direction at a) + q * (direction at b)
          const dx = x[i] - vx, dy = y[i] - vy;
          return [-(dx * by - dy * bx) / cross, (ax * dy - ay * dx) / cross];
        });
        const fits = alpha > -2 && beta > -2 && alpha + beta < total * 6 + 4 && total < stroke * 7;
        const curve = points.some((i) => known[i]); // a wide curve is a stroke of its own, however tight
        if (fits && !(curve && dot < -0.35) && pq.every(([p, q]) => p > -stroke * 0.12 && q > -stroke * 0.12 && p < alpha + 2 && q < beta + 2)) {
          run.kind = 'bend';
          run.reachA = Math.max(alpha, 0.1);
          run.reachB = Math.max(beta, 0.1);
          run.round = Math.abs(cross) / (1 + dot);
          for (const [p, q] of pq) { run.p.push(p); run.q.push(q); }
          if (!outward) {
            // A notch may move, but not break through the other side: remember what is behind it.
            const ux = ax - bx, uy = ay - by, l = Math.hypot(ux, uy) || 1;
            let near = stroke * 5;
            for (let k = 0; k < n; k++) {
              const dx = x[k] - vx, dy = y[k] - vy, d = (dx * ux + dy * uy) / l;
              if (d > stroke * 0.2 && d < near && Math.abs(dx * uy - dy * ux) / l < step && (nx[k] * ux + ny[k] * uy) / l < -0.9) { near = d; run.wall = k; }
            }
            run.depth = Math.min(near, stroke) * 0.95;
          }
        }
      }
      if (run.kind === 'cap') run.p = run.way = way.map((w) => w / total);
    }
  };
  connect();
  let back = 0;
  for (const run of runs) if (run.kind === 'cap') for (const i of run.points) if (known[i]) { sure[i] = 1; back++; }
  if (back) connect();
  for (const { kind, a, b, points, way: along } of runs) {
    if (kind === 'bend') continue;
    let total = Math.hypot(x[b] - x[prev[b]], y[b] - y[prev[b]]);
    const way = points.map((i) => (total += Math.hypot(x[i] - x[prev[i]], y[i] - y[prev[i]])) - Math.hypot(x[b] - x[prev[b]], y[b] - y[prev[b]]));
    points.forEach((i, k) => {
      const m = along[k];
      // Far from any stroke this is a solid area, which stretches like one.
      const hold = 1 - smooth(stroke * 2.5, stroke * 4, Math.min(way[k], total - way[k]));
      cx[i] = x[i] + (cx[a] + (cx[b] - cx[a]) * m - x[i]) * hold;
      cy[i] = y[i] + (cy[a] + (cy[b] - cy[a]) * m - y[i]) * hold;
    });
  }

  const axis = (size: number, across: number, p: Float32Array, c: Float32Array, nn: Float32Array, tt: Float32Array, sign: number): StretchAxis => {
    const N = Math.ceil(size) + 1;
    const raw = new Float32Array(N + 1);
    // Under a slanted stroke a rigid slice would put a kink in it, so those slices stay elastic.
    const slant = new Float32Array(N + 1);
    for (let i = 0; i < n; i++) {
      if (!sure[i]) continue;
      const len = Math.hypot(x[next[i]] - x[prev[i]], y[next[i]] - y[prev[i]]) / 2;
      const upright = smooth(0.97, 0.995, Math.abs(nn[i])) * len;
      const leaning = smooth(0.12, 0.25, Math.min(Math.abs(nn[i]), Math.abs(tt[i]))) * len;
      const q = p[i] + nn[i] * far[i];
      for (let k = Math.max(0, Math.floor(Math.min(p[i], q))), end = Math.min(N, Math.max(p[i], q)); k < end; k++) { raw[k] += upright; slant[k] += leaning; }
    }
    for (const c of blobs) {
      let lo = Infinity, hi = -Infinity, wlo = Infinity, whi = -Infinity;
      const w = p === x ? y : x;
      for (let i = starts[c]; i < starts[c + 1]; i++) { lo = Math.min(lo, p[i]); hi = Math.max(hi, p[i]); wlo = Math.min(wlo, w[i]); whi = Math.max(whi, w[i]); }
      for (let k = Math.max(0, Math.floor(lo)); k < Math.min(N, hi); k++) raw[k] += whi - wlo;
    }
    const sum = new Float32Array(N + 1);
    const soft = Math.max(1, Math.round(stroke * 0.12));
    // From "how much of an upright stroke is here" to rigid or not. Both ends are always rigid, so ink touches the box.
    const full = across * 0.17;
    const firm = Float32Array.from(raw, (w, k) => (k < stroke / 2 || k > size - stroke / 2 ? 1 : smooth(full * 0.3, full, w) * (1 - smooth(0.05, 0.3, slant[k] / (slant[k] + w + 1)))));
    for (let k = 0; k < N; k++) {
      let s = 0;
      for (let d = -soft; d <= soft; d++) s += firm[clamp(k + d, 0, N - 1)];
      const edge = k < stroke / 2 + 1 || k > size - stroke / 2 - 2;
      sum[k + 1] = sum[k] + (edge ? 1 : s / (soft * 2 + 1)) * clamp(size - k);
    }
    if (solid) sum.fill(0);
    else if (size < stroke * 1.7) for (let k = 0; k <= N; k++) sum[k] = Math.min(k, size); // 一, l: nothing but stroke
    const read = (u: number) => { const v = clamp(u, 0, N); const k = Math.min(Math.floor(v), N - 1); return sum[k] + (sum[k + 1] - sum[k]) * (v - k); };
    const spots = (at: Float32Array): StretchSpots => ({ at, firm: at.map((u) => read(u)) });
    const ahead = (d: number) => spots(c.map((v, i) => v + tt[i] * sign * d));
    return { size, rigid: sum[N], core: spots(c), fore: ahead(stroke * 0.5), back: ahead(stroke * -0.5), read, arm: p.map((v, i) => v - c[i]) };
  };
  runs.sort((r, q) => (r.wall < 0 ? 0 : 1) - (q.wall < 0 ? 0 : 1)); // notches last: they look at the outline behind them
  const g: StretchGlyph = {
    width, height, stroke, n, x, y, corner: Uint8Array.from(corner), starts, sure, runs, nx, ny,
    ax: axis(width, height, x, cx, nx, ny, 1),
    ay: axis(height, width, y, cy, ny, nx, -1),
  };
  for (const r of runs) if (r.kind === 'flat') r.firm = r.q.map((r.axis ? g.ay : g.ax).read);
  if (pictureLike.test(ch)) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(width);
    c.height = Math.ceil(height);
    const pen = c.getContext('2d')!;
    pen.font = fontAt(font, GRAIN);
    pen.fillText(ch, r.ox - x0, r.oy - y0);
    g.picture = c;
  }
  return g;
}

/** Tracing nibbles a pixel off every corner. Put the point back where the two long sides meet. */
function stretchSharpen(p: number[]): number[] {
  const n = p.length / 2;
  const X = (i: number) => p[(((i % n) + n) % n) * 2], Y = (i: number) => p[(((i % n) + n) % n) * 2 + 1];
  const len = (i: number) => Math.hypot(X(i + 1) - X(i), Y(i + 1) - Y(i));
  let first = 0;
  while (first < n && len(first) < 5) first++;
  if (first === n) return p;
  const out: number[] = [];
  for (let i = first; i < first + n; ) {
    // Side i ends at point i + 1; look for the next long side a few crumbs further on.
    let j = i + 1, crumbs = 0;
    while (j < first + n && len(j) < 2.6 && crumbs + len(j) < 4 && len(i) >= 5) { crumbs += len(j); j++; }
    const ux = X(i + 1) - X(i), uy = Y(i + 1) - Y(i), vx = X(j + 1) - X(j), vy = Y(j + 1) - Y(j);
    const det = ux * vy - uy * vx;
    if (j > i + 1 && len(j) >= 5 && Math.abs(det) > len(i) * len(j) * 0.4) {
      const s = ((X(j) - X(i)) * vy - (Y(j) - Y(i)) * vx) / det;
      const cx = X(i) + ux * s, cy = Y(i) + uy * s;
      if (Math.hypot(cx - X(i + 1), cy - Y(i + 1)) < 4) { out.push(cx, cy); i = j; continue; }
    }
    out.push(X(i + 1), Y(i + 1));
    i++;
  }
  return out;
}

/** How much strokes (s) and the space between them (g) scale to make `size` measure `want`. */
function stretchShare(a: StretchAxis, scale: number, want: number): { s: number; g: number; off: number } {
  const firm = a.rigid * scale;
  const loose = (a.size - a.rigid) * scale;
  // All stroke in this direction: keep the thickness and centre it.
  if (loose < firm * 0.05) {
    const s = Math.min(1, want / (firm + loose));
    return { s, g: s, off: (want - (firm + loose) * s) / 2 };
  }
  const least = firm + loose * 0.3; // gaps never drop below 30 % of their natural share of the glyph
  const s = (1 + (least / Math.max(want, 1e-3)) ** 7) ** (-1 / 7);
  return { s, g: (want - firm * s) / loose, off: 0 };
}

/** Draws stretched glyphs. Holds the scratch space they share. */
class StretchPen {
  private X = new Float32Array(0);
  private Y = new Float32Array(0);
  private turn = new Float32Array(0);

  /** Fit the glyph's outline to a w × h box at the origin. */
  private shape(g: StretchGlyph, w: number, h: number, scale: number, lock: number) {
    const { n } = g;
    if (this.X.length < n) {
      this.X = new Float32Array(n);
      this.Y = new Float32Array(n);
      this.turn = new Float32Array(n);
    }
    const { X, Y, turn } = this;
    const a = stretchShare(g.ax, scale, w);
    const b = stretchShare(g.ay, scale, h);
    const sx = w / g.width, sy = h / g.height;
    const fx = (p: StretchSpots, i: number) => a.off + scale * (a.s * p.firm[i] + a.g * (p.at[i] - p.firm[i]));
    const fy = (p: StretchSpots, i: number) => b.off + scale * (b.s * p.firm[i] + b.g * (p.at[i] - p.firm[i]));
    // How far stretching turned each stroke.
    for (let i = 0; i < n; i++) {
      if (!g.sure[i]) continue;
      const ux = g.ax.fore.at[i] - g.ax.back.at[i], uy = g.ay.fore.at[i] - g.ay.back.at[i];
      const vx = fx(g.ax.fore, i) - fx(g.ax.back, i), vy = fy(g.ay.fore, i) - fy(g.ay.back, i);
      turn[i] = Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
    }
    const place = (i: number, r: number) => {
      const c = Math.cos(r), s = Math.sin(r);
      const dx = g.ax.arm[i] * scale * a.s, dy = g.ay.arm[i] * scale * b.s;
      X[i] = fx(g.ax.core, i) + dx * c - dy * s;
      Y[i] = fy(g.ay.core, i) + dx * s + dy * c;
    };
    for (let i = 0; i < n; i++) place(i, g.sure[i] ? turn[i] : 0);
    for (const run of g.runs) {
      const p = run.a, q = run.b, rp = turn[run.fromA], rq = turn[run.fromB];
      // Which way both sides travel now.
      const ia = run.fromA, ib = run.fromB;
      const px = g.ny[ia] * Math.cos(rp) + g.nx[ia] * Math.sin(rp), py = g.ny[ia] * Math.sin(rp) - g.nx[ia] * Math.cos(rp);
      const qx = g.ny[ib] * Math.cos(rq) + g.nx[ib] * Math.sin(rq), qy = g.ny[ib] * Math.sin(rq) - g.nx[ib] * Math.cos(rq);
      const wx = X[q] - X[p], wy = Y[q] - Y[p];
      if (run.kind === 'bend') {
        const cross = px * qy - py * qx;
        const alpha = (wx * qy - wy * qx) / cross, beta = (px * wy - py * wx) / cross;
        const span = Math.hypot(wx, wy);
        if (cross * run.side > 0.06 && alpha > 0 && beta > 0 && alpha + beta < span * 4) {
          let vx = X[p] + px * alpha, vy = Y[p] + py * alpha;
          if (run.wall >= 0) {
            const ux = px - qx, uy = py - qy, l = Math.hypot(ux, uy) || 1;
            const short = run.depth * scale * Math.min(a.s, b.s) - ((X[run.wall] - vx) * ux + (Y[run.wall] - vy) * uy) / l;
            if (short > 0) { vx -= (ux / l) * short; vy -= (uy / l) * short; }
          }
          const fillet = clamp(cross * run.side / (1 + px * qx + py * qy + 1e-6) / run.round, 0.05, 3);
          const ka = Math.min(scale * (a.s * px * px + b.s * py * py) * fillet, alpha / run.reachA);
          const kb = Math.min(scale * (a.s * qx * qx + b.s * qy * qy) * fillet, beta / run.reachB);
          for (let k = 0; k < run.points.length; k++) {
            const i = run.points[k], u = run.p[k] * ka, v = run.q[k] * kb;
            X[i] = vx - px * u + qx * v;
            Y[i] = vy - py * u + qy * v;
          }
          continue;
        }
      }
      const calm = Math.abs(rp) < Math.abs(rq) ? rp : rq;
      if (run.kind === 'flat' && Math.min(Math.abs(run.axis ? py : px), Math.abs(run.axis ? qy : qx)) > run.round) {
        const c = run.axis ? b : a, v = run.axis ? g.y : g.x;
        for (let k = 0; k < run.points.length; k++) {
          const i = run.points[k], m = run.p[k], hang = run.q[k];
          const z = c.off + scale * (c.s * (run.firm[k] + v[i] - hang) + c.g * (hang - run.firm[k]));
          if (run.axis) {
            const l = X[p] + (px / py) * (z - Y[p]), r = X[q] + (qx / qy) * (z - Y[q]);
            X[i] = l + run.side * Math.max((r - l) * run.side, run.reachA * scale * a.s) * m;
            Y[i] = z;
          } else {
            const l = Y[p] + (py / px) * (z - X[p]), r = Y[q] + (qy / qx) * (z - X[q]);
            Y[i] = l + run.side * Math.max((r - l) * run.side, run.reachA * scale * b.s) * m;
            X[i] = z;
          }
        }
        continue;
      }
      for (let k = 0; k < run.points.length; k++) place(run.points[k], px * qx + py * qy > 0 ? rp + (rq - rp) * run.way[k] : calm);
    }
    for (let i = 0; i < n; i++) {
      X[i] = clamp(X[i], 0, w); // a rebuilt joint may reach a little too far; ink never leaves its cell
      Y[i] = clamp(Y[i], 0, h);
      X[i] = g.x[i] * sx + (X[i] - g.x[i] * sx) * lock;
      Y[i] = g.y[i] * sy + (Y[i] - g.y[i] * sy) * lock;
    }
  }

  /**
   * Add the glyph, fitted to a box, to the current path.
   * `scale` = CSS px per raster px of the strokes; `lock` = 1 keeps their weight, 0 scales naively.
   */
  draw(ctx: CanvasRenderingContext2D, g: StretchGlyph, x: number, y: number, w: number, h: number, scale: number, lock: number) {
    this.shape(g, w, h, scale, lock);
    const { X, Y } = this;
    // Corners stay corners; everything between them is one smooth curve, sharp at any size.
    for (let c = 0; c + 1 < g.starts.length; c++) {
      const from = g.starts[c], end = g.starts[c + 1];
      ctx.moveTo(x + (X[end - 1] + X[from]) / 2, y + (Y[end - 1] + Y[from]) / 2);
      for (let i = from; i < end; i++) {
        const q = i + 1 < end ? i + 1 : from;
        const ex = x + (X[i] + X[q]) / 2, ey = y + (Y[i] + Y[q]) / 2;
        if (g.corner[i]) { ctx.lineTo(x + X[i], y + Y[i]); ctx.lineTo(ex, ey); } else ctx.quadraticCurveTo(x + X[i], y + Y[i], ex, ey);
      }
      ctx.closePath();
    }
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

/* ============================================================================== pieces/stretch */

/**
 * Stretch: a type poster whose seams move on the beat while every stroke keeps its weight.
 *
 * glyph.ts turns any glyph of any font into a variable-width, variable-height shape. plan.ts writes
 * the choreography. Here the seams are masses on springs, so a cell that swells really pushes its
 * neighbours, and a seam pulled by hand rings when it is let go.
 */
const params = {
  text: text('寸土\nINCH●\n必爭', '文字', { max: 30, multiline: true, hint: '每行一列；●、■ 會變成填滿格子的色塊' }),
  font: font('900 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  perRow: num(0, '每列字數', { min: 0, max: 8, step: 1, unit: '字', hint: '0 = 依換行，只有一行時自動排成方塊' }),
  lock: num(1, '筆畫鎖定', { min: 0, max: 1, hint: '1 = 只拉開筆畫之間的空間，0 = 一般的縮放變形' }),
  weight: num(1.35, '筆畫粗細', { min: 0.4, max: 2.2, step: 0.05, unit: '×', hint: '與格子大小無關，整張海報同一個粗細' }),
  contrast: num(0.7, '長短差', { min: 0, max: 1, hint: '主角的格子比鄰居大多少，0 = 平均分配' }),
  gap: num(0.9, '字距', { min: 0, max: 2.5, step: 0.05, unit: '×', hint: '以筆畫粗細為單位' }),
  bpm: num(126, '節拍', { min: 60, max: 180, step: 1, unit: 'BPM', hint: '每一次推擠都落在拍點上' }),
  swing: num(0.2, '搖擺', { min: 0, max: 1, hint: '半拍往後拖多少' }),
  bounce: num(0.5, '彈性', { min: 0, max: 1, hint: '接縫到位後晃幾下，拖曳放開時也一樣' }),
  paper: color('#bfe6d3', '底色', { clear: true }),
  ink: color('#2b0f2c', '文字顏色'),
  hot: color('#ff4a2e', '色塊顏色', { clear: true }),
};
type Options = Values<typeof params> & CommonOptions;

const planFor = (o: Options) => planStretch({ text: o.text, perRow: o.perRow, contrast: o.contrast, seed: o.seed });

const STEP = 1 / 240;

/** Seams are stored with both walls: a row of n cells has n + 1 of them. Positions are 0..1. */
interface Seams { x: Float64Array; vx: Float64Array; y: Float64Array; vy: Float64Array; grab: { cols: number[]; bands: number[]; cell: number; band: number; px: number; py: number; from: number[] } | null }

function mount(host: Host<Values<typeof params>>): Renderer {
  const canvas = host.canvas();
  const ctx = canvas.getContext('2d')!;
  const pen = new StretchPen();
  const known = new Map<string, StretchGlyph | null>();
  let plan!: StretchPlan;
  let glyphs: (StretchGlyph | null)[] = [];
  let sim!: Sim<Seams>;

  /** Mix two neighbouring states of the plan. Going past the last one, or before the first, carries on in the same direction. */
  const between = (states: number[][], v: number, i: number) => {
    const k = clamp(Math.floor(v), 0, Math.max(0, states.length - 2));
    const a = states[k][i], b = states[Math.min(k + 1, states.length - 1)][i];
    return Math.max(0, a + (b - a) * (v - k));
  };

  /** Pull a chain of seams towards its target widths. Each cell is a spring between two of them. */
  const relax = (x: Float64Array, v: Float64Array, from: number, want: Float64Array, n: number, soft: number, held: (s: number) => number | undefined) => {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += want[i];
    const push = 900 * soft, home = 700 * soft;
    const drag = 2 * Math.sqrt(push + home) * (0.86 - 0.66 * host.opts.bounce) * (soft < 1 ? 0.7 : 1);
    // Cells that have not opened yet stay shut, however hard the others bounce.
    let shut = n;
    while (shut > 1 && want[shut - 1] === 0) shut--;
    for (let i = shut; i < n; i++) { x[from + i] = 1; v[from + i] = 0; }
    let goal = 0;
    for (let i = 1; i < shut; i++) {
      goal += want[i - 1] / sum;
      const s = from + i;
      const left = x[s] - x[s - 1] - want[i - 1] / sum, right = x[s + 1] - x[s] - want[i] / sum;
      let force = push * (right - left) + home * (goal - x[s]) - drag * v[s];
      const hand = held(s);
      if (hand !== undefined) force += 26000 * (hand - x[s]) - 190 * v[s];
      v[s] += force * STEP;
    }
    for (let i = 1; i < shut; i++) x[from + i] += v[from + i] * STEP;
    // Cells can be squeezed shut but not turned inside out.
    for (let i = 1; i < n; i++) if (x[from + i] < x[from + i - 1]) { x[from + i] = x[from + i - 1]; v[from + i] = Math.max(0, v[from + i]); }
    for (let i = n - 1; i > 0; i--) if (x[from + i] > x[from + i + 1]) { x[from + i] = x[from + i + 1]; v[from + i] = Math.min(0, v[from + i]); }
  };

  const build = () => {
    const { rows, first, cells } = plan;
    const R = rows.length;
    const wantX = new Float64Array(Math.max(...rows.map((r) => r.length)));
    const wantY = new Float64Array(R);
    const seat = (r: number) => first[r] + r; // where row r starts in the seam list
    const aim = (t: number, grab: Seams['grab'], r: number) => {
      const { score } = host;
      const v = at(score, 'cols', t), d = at(score, 'drift', t);
      rows[r].forEach((_, i) => {
        wantX[i] = between(plan.cols, v, first[r] + i) * (i === plan.wide[r] ? 1 + d * 0.22 : 1);
        if (grab && grab.cell === first[r] + i) wantX[i] = wantX[i] * 1.5 + 0.3;
      });
    };
    const aimY = (t: number, grab: Seams['grab']) => {
      const v = at(host.score, 'bands', t), d = at(host.score, 'drift', t);
      for (let r = 0; r < R; r++) wantY[r] = between(plan.bands, v, r) * (r === plan.tall ? 1 : 1 + d * 0.1) * (grab && grab.band === r ? 1.25 : 1);
    };
    const settle = (x: Float64Array, from: number, want: Float64Array, n: number) => {
      let sum = 0, run = 0;
      for (let i = 0; i < n; i++) sum += want[i];
      for (let i = 0; i <= n; i++) { x[from + i] = run / sum; run += want[i] ?? 0; }
      x[from + n] = 1;
    };
    sim = new Sim<Seams>({
      dt: STEP,
      init: () => {
        const s: Seams = { x: new Float64Array(cells.length + R), vx: new Float64Array(cells.length + R), y: new Float64Array(R + 1), vy: new Float64Array(R + 1), grab: null };
        rows.forEach((row, r) => { aim(0, null, r); settle(s.x, seat(r), wantX, row.length); });
        aimY(0, null);
        settle(s.y, 0, wantY, R);
        return s;
      },
      clone: (s) => ({ x: s.x.slice(), vx: s.vx.slice(), y: s.y.slice(), vy: s.vy.slice(), grab: s.grab }),
      advance(s, clock, input: InputTrack) {
        const taken = input.touches.length > 0;
        const t = taken || !host.opts.exit ? Math.min(clock, host.score.hold) : clock;
        const q = input.at(clock);
        if (!q.down) s.grab = null;
        else if (!s.grab) s.grab = take(s, q.x, q.y);
        const g = s.grab;
        const soft = taken && !g && input.touches[0].t <= clock ? 0.4 : 1; // let go by hand, the seams ring slower than they do on the beat
        const hand = (list: number[] | undefined, at0: number, d: number) => (seam: number) => { const k = list ? list.indexOf(seam) : -1; return k < 0 ? undefined : clamp(g!.from[at0 + k] + d, 0.01, 0.99); };
        for (let r = 0; r < R; r++) { aim(t, g, r); relax(s.x, s.vx, seat(r), wantX, rows[r].length, soft, hand(g?.cols, 0, g ? q.x - g.px : 0)); }
        aimY(t, g);
        relax(s.y, s.vy, 0, wantY, R, soft, hand(g?.bands, g ? g.cols.length : 0, g ? q.y - g.py : 0));
      },
    }, host.input);
    /** What a finger at (px, py) has hold of: a seam if one is near, otherwise the whole cell. */
    const take = (s: Seams, px: number, py: number): Seams['grab'] => {
      let r = 0;
      while (r < R - 1 && py > s.y[r + 1]) r++;
      const n = rows[r].length, base = seat(r);
      let c = 0;
      while (c < n - 1 && px > s.x[base + c + 1]) c++;
      const near = (a: number, b: number, size: number) => Math.abs(a - b) * size < 16;
      const col = [c, c + 1].filter((k) => k > 0 && k < n);
      const row = [r, r + 1].filter((k) => k > 0 && k < R);
      const onCol = col.filter((k) => near(px, s.x[base + k], host.width));
      const onRow = row.filter((k) => near(py, s.y[k], host.height));
      const seam = onCol.length || onRow.length;
      const cols = (seam ? onCol : col).map((k) => base + k), bands = seam ? onRow : row;
      return { cols, bands, cell: seam ? -1 : first[r] + c, band: seam ? -1 : r, px, py, from: [...cols.map((k) => s.x[k]), ...bands.map((k) => s.y[k])] };
    };
  };

  // Edges of the coloured field at a (fractional) star: left, top, right, bottom.
  const a = [0, 0, 0, 0], b = [0, 0, 0, 0];
  const cellBox = (s: Seams, i: number, out: number[]) => {
    let r = 0;
    while (r < plan.rows.length - 1 && i >= plan.first[r + 1]) r++;
    out[0] = s.x[i + r];
    out[1] = s.y[r];
    out[2] = s.x[i + r + 1];
    out[3] = s.y[r + 1];
  };
  const fieldBox = (s: Seams, v: number, out: number[], other: number[]) => {
    const k = clamp(Math.floor(v), 0, Math.max(0, plan.stars.length - 2)), f = clamp(v - k);
    cellBox(s, plan.stars[k], out);
    cellBox(s, plan.stars[Math.min(k + 1, plan.stars.length - 1)], other);
    for (let e = 0; e < 4; e++) out[e] += (other[e] - out[e]) * f;
  };
  const now = [0, 0, 0, 0], ago = [0, 0, 0, 0];

  return {
    layout(changed) {
      const o = host.opts;
      const any = (...keys: string[]) => changed.has('*') || keys.some((k) => changed.has(k));
      host.needFont(o.font, o.text);
      if (any('font')) known.clear();
      if (any('text', 'perRow', 'contrast', 'seed')) plan = planFor(o);
      if (any('font', 'text', 'perRow')) {
        glyphs = plan.cells.map((ch) => {
          if (!known.has(ch)) known.set(ch, readStretchGlyph(ch, o.font));
          return known.get(ch)!;
        });
      }
      if (['*', 'text', 'perRow', 'contrast', 'seed', 'bpm', 'swing', 'bounce', 'exit', 'score'].some((k) => changed.has(k))) build();
      return plan.cells.length;
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock }) {
      const { opts: o, score, width: W, height: H } = host;
      const s = sim.at(clock);
      ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = o.paper;
      ctx.fillRect(0, 0, W, H);

      const wide = clamp(at(score, 'wide', t), 0.001, 1);
      const tall = clamp(at(score, 'tall', t));
      const em = Math.sqrt((W * H) / Math.max(4, plan.cells.length)) * 0.9 * o.weight;
      const unit = em * 0.1; // about one stroke
      const w = W * wide, h = H * tall;
      const ox = (W - w) / 2, oy = (H - h) / 2;

      // The line everything comes from and goes back to. Shorter means thicker: it is one lump of ink.
      const hair = Math.max(1.5, H * 0.005);
      const line = Math.min(hair / wide, W * wide) * (1 - clamp(tall * 14));
      ctx.fillStyle = o.ink;
      if (line > 0) ctx.fillRect(ox, (H - line) / 2, w, line);
      if (h < 0.5) return;

      // The field's leading edge goes first and its trailing edge follows: a smear drawn with a ruler.
      fieldBox(s, at(score, 'field', t), now, a);
      fieldBox(s, at(score, 'field', t - 0.06), ago, b);
      const l = Math.min(now[0], ago[0]), u = Math.min(now[1], ago[1]);
      ctx.fillStyle = o.hot;
      ctx.fillRect(ox + l * w, oy + u * h, (Math.max(now[2], ago[2]) - l) * w, (Math.max(now[3], ago[3]) - u) * h);

      ctx.fillStyle = o.ink;
      const pad = (unit * o.gap) / 2;
      const flat = unit * 0.45; // a cell thinner than this has no room for a drawing: it is a bar
      for (let r = 0; r < plan.rows.length; r++) {
        const top = oy + s.y[r] * h, high = (s.y[r + 1] - s.y[r]) * h;
        if (high < 0.4) continue;
        const py = Math.min(pad, high * 0.14);
        for (let i = 0; i < plan.rows[r].length; i++) {
          const k = plan.first[r] + i;
          const g = glyphs[k];
          const left = ox + s.x[k + r] * w, broad = (s.x[k + r + 1] - s.x[k + r]) * w;
          if (!g || broad < 0.4) continue;
          const px = Math.min(pad, broad * 0.14, high * 0.5);
          const cw = broad - px * 2, ch = high - py * 2;
          if (Math.min(cw, ch) < flat) { ctx.fillRect(left + px, top + py, cw, ch); continue; }
          if (g.picture) { ctx.drawImage(g.picture, left + px, top + py, cw, ch); continue; }
          ctx.beginPath();
          pen.draw(ctx, g, left + px, top + py, cw, ch, em / 380, o.lock);
          ctx.fill();
        }
      }
    },
  };
}

const stretch = define({
  id: 'stretch',
  params,
  score: (o) => scoreStretch(planFor(o), o.bpm, o.swing),
  mount,
  poster: 1,
  ratio: 0.625,
  interactive: 'press',
  settle: 1.6,
  say: (o) => o.text.replace(/\s*\n\s*/g, ' '),
});

export type StretchOptions = NonNullable<Parameters<typeof stretch>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { stretch };
