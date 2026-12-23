/**
 * Stitch  繡字
 * 一條線把字繡完，再抓住線頭把整個字拆掉。
 *
 * Overshoot, MIT licence. One file, no dependencies.
 *
 *   import { stitch } from './stitch';
 *   const piece = stitch('#stage', { text: '慢慢來' });   // a selector or an element
 *
 * piece.play() pause() replay() seek(seconds) set({ option: value }) on('end', fn) destroy()
 * piece.score lists every keyframe; pass { score: { tracks: { … } } } to retime it.
 * It fills its container. A container without a height gets 1.6:1.
 *
 * Options
 *   text      '慢慢來'                text, up to 30            文字：中文、英文、混排都可以，可換行
 *   font      CSS font without a size   字體
 *             '800 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   cloth     '#1f4a38'               color or 'transparent'    羊毛氈顏色：設為透明時只留下繡線、影子和針孔
 *   yarn      '#f4e4c1'               color                     主線顏色
 *   accents   ['#ec6a4c', '#e2a52e']  list of colors            配色線
 *   accentOn  'outline'               outline | glyphs | dip    配色線用在
 *   thread    9.5                     7–24 ‰                    線粗：相對於字高；越細針數越多
 *   longest   22                      4–30 線寬                 最長針：筆畫比這更寬時，改用磚形接針
 *   outline   0.085                   0–0.2 em                  外框距離：0 = 不要外框
 *   hand      0.5                     0–1                       手工感：針腳長短與間距的不規則
 *   rake      24                      10–60 °                   斜光角度：越低，線的影子越長
 *   gloss     1                       0–2                       線的光澤：0 像棉線，2 像人造絲
 *   nap       1                       0–1.6                     毛氈絨感
 *   depth     1                       0–2                       景深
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

/* ======================================================================= pieces/stitch/shaders */

/** Light, thread and felt. Shared by the deferred pass and the loose thread drawn on top of it. */
const stitchLight = `
uniform vec3 lamp;        // where the light hangs, world units
uniform vec3 lampCol, sky, ground;
uniform float gloss, lampRef; // lampRef: distance at which the lamp has its nominal strength
/* Thread is a bundle of fibres: it is brightest where the light crosses it at a right angle. */
vec3 threadLight(vec3 own, vec3 N, vec3 T, vec3 V, vec3 L, float lit, float open) {
  vec3 H = normalize(L + V);
  float tl = dot(T, L), th = dot(T, H), nl = dot(N, L);
  float wrap = max((nl + 0.18) / 1.18, 0.0);
  float body = wrap * mix(1.0, sqrt(max(1.0 - tl * tl, 0.0)), 0.75);
  float s = sqrt(max(1.0 - th * th, 0.0));
  float tight = pow(s, 240.0) * 0.9, wide = pow(s, 34.0) * 1.15;
  float face = smoothstep(-0.15, 0.6, nl);
  vec3 c = own * lampCol * body * lit * mix(0.86, 0.46, min(gloss, 1.0));
  c += (own * 0.75 + 0.25) * lampCol * (tight + wide) * face * lit * gloss * 0.8;
  c += own * (sky * (0.55 + 0.45 * N.z) + ground * (1.0 - N.z) * 0.9) * open;
  c += own * own * lampCol * 0.07 * open;        // light that has been inside the thread comes out warmer
  return c;
}
`;
const stitchNoise = `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
/* Surface of a plied thread. q.x runs across (-1..1), q.y along in thread widths. Returns bump across, bump along, shade. */
const float TWIST = 5.2, PLIES = 3.0;
vec3 plied(vec2 q, float seed, float fine) {
  float turn = asin(clamp(q.x, -0.999, 0.999)) / 6.2832;
  float ph = (turn + q.y / TWIST + seed) * PLIES;
  float c = fract(ph) * 2.0 - 1.0;
  float groove = 1.0 - 0.42 * fine * smoothstep(0.55, 1.0, abs(c));
  float f = vnoise(vec2(ph * 9.0 + seed * 31.0, q.y * 0.55)) - 0.5;
  float f2 = vnoise(vec2(ph * 21.0, q.y * 1.3 + seed * 17.0)) - 0.5;
  return vec3(c * 0.52 * fine + f2 * 0.5 * fine, -c * 0.16 * fine, groove * (1.0 + (f * 0.34 + f2 * 0.26) * fine));
}
`;

/** Every stitch is one instance; where it stands in its life follows from its number alone. */
const stitchVert = `#version 300 es
layout(location = 0) in vec2 corner;   // along 0..1, across -1..1
layout(location = 1) in vec4 ends;
layout(location = 2) in vec4 bed;      // layers under start, middle, end; thread width
layout(location = 3) in vec4 tag;      // slot, random, loft, glyph
uniform mat4 vp;
uniform float ages[10];                // stitch number the needle had reached, k steps ago
uniform float loosen[6];               // stitch number the pull will have reached, k steps ahead
uniform float hand;
out vec2 q;
out float slot, seed, high;
out vec3 fwd, side;
float rise(float s, float len, float slack) {
  float d = min(s, 1.0 - s) * len / bed.w;
  float up = 1.0 - exp(-d * 1.9);
  float lay = mix(mix(bed.x, bed.y, smoothstep(0.1, 0.5, s)), bed.z, smoothstep(0.5, 0.9, s));
  float dome = 4.0 * s * (1.0 - s);
  float dig = tag.z > 0.9 || tag.z < 0.35 ? 0.42 : -0.3;   // joints inside a broad fill stay on the surface
  return bed.w * (up * (0.5 + min(lay, 5.0) * 0.5 + tag.y * 0.12) - dig * (1.0 - up)) + len * dome * (0.14 * tag.z + slack);
}
void main() {
  float id = float(gl_InstanceID);
  // Just sewn: still a loose loop, tightening. About to be pulled: lifting off.
  float age = 9.0;
  for (int k = 0; k < 9; k++) if (ages[k] >= id && ages[k + 1] < id) { age = float(k) + clamp((ages[k] - id) / max(ages[k] - ages[k + 1], 1e-4), 0.0, 1.0); break; }
  float ahead = 5.0;
  for (int k = 0; k < 5; k++) if (loosen[k] >= id && loosen[k + 1] < id) { ahead = float(k) + clamp((loosen[k] - id) / max(loosen[k] - loosen[k + 1], 1e-4), 0.0, 1.0); break; }
  float slack = 0.42 * exp(-age * 0.75) * step(age, 8.9) + 0.5 * exp(-ahead * 1.1) * step(ahead, 4.9);
  vec2 a = ends.xy, b = ends.zw;
  float len = max(length(b - a), 1e-3);
  vec2 dir = (b - a) / len, nrm = vec2(-dir.y, dir.x);
  float s = corner.x;
  float bow = (tag.y - 0.5) * hand * bed.w * 0.5 + slack * len * (fract(tag.y * 7.0) - 0.5) * 0.8;
  float arc = 4.0 * s * (1.0 - s);
  float z = rise(s, len, slack);
  float e = 0.02;
  float s0 = max(s - e, 0.0), s1 = min(s + e, 1.0);
  float slope = (rise(s1, len, slack) - rise(s0, len, slack)) / ((s1 - s0) * len);
  float veer = bow * 4.0 * (1.0 - 2.0 * s) / len;
  vec3 T = normalize(vec3(dir + nrm * veer, slope));
  side = vec3(-T.y, T.x, 0.0) / max(length(T.xy), 1e-3);
  fwd = T;
  float half_ = bed.w * 0.5 * (0.72 + 0.28 * smoothstep(0.0, 1.2, min(s, 1.0 - s) * len / bed.w));
  vec3 p = vec3(mix(a, b, s) + nrm * bow * arc, z);
  p += side * corner.y * half_;
  p.z -= abs(corner.y) * half_ * 0.85;
  q = vec2(corner.y, s * len / bed.w);
  slot = tag.x; seed = tag.y; high = p.z;
  gl_Position = vp * vec4(p, 1.0);
}`;

/** Writes what the light will need: normal, height, fibre direction, colour slot. */
const stitchFrag = `#version 300 es
precision highp float;
in vec2 q;
in float slot, seed, high;
in vec3 fwd, side;
layout(location = 0) out vec4 g0;      // normal xy, height, coverage
layout(location = 1) out vec4 g1;      // fibre xy, slot, shade
${stitchNoise}
void main() {
  if (high < -0.6) discard;
  float across = clamp(q.x, -1.0, 1.0);
  float px = fwidth(q.y) + fwidth(q.x) * 0.5;       // thread widths per pixel
  float fine = 1.0 - smoothstep(0.12, 0.42, px);
  vec3 T = normalize(fwd), S = normalize(side), U = cross(T, S);
  if (U.z < 0.0) U = -U;
  vec3 ply = plied(vec2(across, q.y), seed, fine);
  float bend = clamp(across * abs(across) * 0.78 + across * 0.1 + ply.x * 0.5, -0.95, 0.95); // floss lies flat, only its flanks turn away
  vec3 N = normalize(S * bend + U * sqrt(1.0 - bend * bend) + T * ply.y);
  float tw = 0.5 * (1.0 - 0.6 * across * across);
  vec3 F = normalize(T + S * tw * 0.62 * sqrt(1.0 - across * across));
  if (F.z < 0.0) F = -F;
  float crease = 1.0 - 0.42 * pow(abs(across), 4.0);
  g0 = vec4(N.xy, high, 1.0);
  g1 = vec4(F.xy, slot, ply.z * crease * (0.93 + 0.14 * fract(seed * 13.0)));
}`;

/** Needle holes: small dents the thread leaves behind. */
const stitchHoleVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 ends;
layout(location = 2) in vec4 bed;
layout(location = 3) in vec4 tag;
uniform mat4 vp;
out vec2 q;
void main() {
  q = corner;
  float r = bed.w * (0.62 + 0.2 * tag.y);
  gl_Position = vp * vec4(ends.zw + corner * r, 0.0, 1.0);
}`;
const stitchHoleFrag = `#version 300 es
precision highp float;
in vec2 q;
uniform float heal;
layout(location = 0) out vec4 g0;
layout(location = 1) out vec4 g1;
void main() {
  float d = length(q);
  if (d > 1.0) discard;
  g0 = vec4(0.0);
  g1 = vec4(0.0, 0.0, 0.0, (1.0 - smoothstep(0.25, 1.0, d)) * heal);
}`;

/** Lights the G-buffer: thread where there is thread, wool felt everywhere else. Few steps are enough: stills average eight jittered passes. */
const stitchShade = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D g0, g1, wool, field, brush, shadows;
uniform vec2 res, jitter, stage;
uniform mat4 vp;
uniform vec3 eye, camR, camU, camF;
uniform float fov, thread, head, sewn, total, nap, clear, press, tile;
uniform vec3 cloth, poke;              // poke: where the needle goes through, and how hard
uniform vec3 palette[6];
${stitchNoise}${stitchLight}
vec3 yarn(float s) { int i = int(floor(s)); return mix(palette[min(i, 5)], palette[min(i + 1, 5)], fract(s)); }
float field2(vec2 p) { return texture(field, p / stage + 0.5).b; }
void main() {
  vec4 a = texture(g0, uv), b = texture(g1, uv);
  vec2 s = (gl_FragCoord.xy + jitter) / res * 2.0 - 1.0;
  s.x *= res.x / res.y;
  vec3 rd = normalize(camF + (camR * s.x + camU * s.y) * fov);
  bool isThread = a.w > 0.5;
  float z = isThread ? a.z : 0.0;
  vec3 P = eye + rd * ((z - eye.z) / rd.z);
  vec3 V = -rd;
  vec3 toL = lamp - P;
  float far = length(toL);
  vec3 L = toL / far;

  // How far the word has been sewn at this spot, and what is still there.
  vec4 f = texture(field, P.xy / stage + 0.5);
  float was = smoothstep(f.g * total - total * 0.012 - 2.0, f.g * total + total * 0.012 + 2.0, head);
  float now = smoothstep(f.g * total - total * 0.012 - 2.0, f.g * total + total * 0.012 + 2.0, sewn);
  float held = max(now, was * press);

  // Felt gives way under the needle.
  vec2 dp = P.xy - poke.xy;
  float rr = thread * 5.5;
  float dent = exp(-dot(dp, dp) / (rr * rr)) * poke.z;
  vec2 tiltP = -dp / rr * dent * 1.5;

  // Shadows thrown by stitches on stitches and on the cloth: walk towards the light over the height map.
  float h1 = h21(gl_FragCoord.xy + jitter * 91.0);
  float lit = 1.0, block = 0.0;
  vec2 run = L.xy / max(L.z, 0.12);
  float reach = thread * 3.4;
  for (int i = 0; i < 8; i++) {
    float k = (float(i) + h1) / 8.0;
    float up = reach * k * k + thread * (isThread ? 0.3 : 0.05);
    vec4 c = vp * vec4(P.xy + run * up, z + up, 1.0);
    vec4 g = textureLod(g0, c.xy / c.w * 0.5 + 0.5, 0.0);
    block = max(block, g.w * smoothstep(0.0, thread * (0.22 + 0.5 * k), g.z - z - up));
  }
  lit = 1.0 - block * (isThread ? 0.72 : 0.94);
  float loose = texture(shadows, uv).r;
  lit *= 1.0 - clamp(loose, 0.0, 1.0) * 0.86;
  // Light that never reaches down between threads.
  float occ = 0.0;
  vec2 pxw = vec2(res.y / res.x, 1.0) * thread / (length(eye - P) * fov) * 0.5;
  for (int i = 0; i < 6; i++) {
    float an = (float(i) + h1) * 1.0472;
    vec4 g = textureLod(g0, uv + vec2(cos(an), sin(an)) * pxw * (i % 2 == 0 ? 1.1 : 2.4), 0.0);
    occ += g.w * clamp((g.z - z) / thread * 1.3, 0.0, 1.0);
  }
  float open = 1.0 - occ / 6.0 * 0.85;
  float fall = min(pow(lampRef / far, 1.5), 1.65);
  vec3 col;
  float alpha = 1.0;
  if (isThread) {
    vec3 N = vec3(a.xy, sqrt(max(1.0 - dot(a.xy, a.xy), 0.0)));
    vec3 T = vec3(b.xy, sqrt(max(1.0 - dot(b.xy, b.xy), 0.0)));
    N = normalize(N + vec3(tiltP, 0.0));
    col = threadLight(yarn(b.z) * b.w, N, T, V, L, lit * fall, open * mix(0.55, 1.0, b.w));
  } else {
    // Wool: matted fibres, read at three scales so the tile never shows and a close-up still has hairs in it.
    vec2 w = P.xy / tile;
    vec2 w1 = mat2(0.80, 0.60, -0.60, 0.80) * w * 0.39 + 0.37, w3 = mat2(0.28, -0.96, 0.96, 0.28) * w * 2.7 + 0.11;
    float px = max(length(dFdx(w)), length(dFdy(w)));
    float micro = 1.0 - smoothstep(0.0006, 0.0016, px);
    vec4 t0 = texture(wool, w, -0.6), t1 = texture(wool, w1, -0.6), t3 = texture(wool, w3, -0.5);
    vec2 e = vec2(max(1.0 / 1024.0, px * 0.7), 0.0);
    vec2 g = vec2(texture(wool, w + e.xy).r - texture(wool, w - e.xy).r, texture(wool, w + e.yx).r - texture(wool, w - e.yx).r);
    vec2 g1n = vec2(texture(wool, w1 + e.xy).r - texture(wool, w1 - e.xy).r, texture(wool, w1 + e.yx).r - texture(wool, w1 - e.yx).r);
    vec2 g3 = vec2(texture(wool, w3 + e.xy).r - texture(wool, w3 - e.xy).r, texture(wool, w3 + e.yx).r - texture(wool, w3 - e.yx).r) * micro;
    // The cloth is drawn in around dense sewing, with small tucks running away from the edge.
    vec2 tx = vec2(2.2 / 160.0) * vec2(1.0, stage.x / stage.y) * stage;
    vec2 slope = vec2(field2(P.xy + vec2(tx.x, 0.0)) - field2(P.xy - vec2(tx.x, 0.0)), field2(P.xy + vec2(0.0, tx.y)) - field2(P.xy - vec2(0.0, tx.y)));
    float edge = 1.0 - exp(-length(slope) * 3.0);
    vec2 dirE = slope / max(length(slope), 1e-4);
    float lane = dot(P.xy, vec2(-dirE.y, dirE.x)) / thread;
    float tuck = (vnoise(vec2(lane * 0.22, f.b * 2.0 + 3.0)) - 0.5) * edge;
    float tuck2 = (vnoise(vec2(lane * 0.22 + 0.35, f.b * 2.0 + 3.0)) - 0.5) * edge;
    vec2 pull = (dirE * edge * 0.20 + vec2(-dirE.y, dirE.x) * (tuck - tuck2) * 1.3) * held;
    float flatT = clamp(f.r * 1.4, 0.0, 1.0) * was * press;    // pressed flat where thread lay
    vec2 br = texture(brush, P.xy / stage + 0.5).rg * 2.0 - 1.0;
    float rough = nap * (1.0 - 0.55 * flatT);
    vec3 N = normalize(vec3(-(g * 0.62 + g1n * 0.34 + g3 * 0.8) * rough + pull + tiltP + br * 0.5, 1.0));
    float hgt = mix(t0.r * 0.55 + t1.r * 0.45, t0.r * 0.4 + t1.r * 0.15 + t3.r * 0.45, micro);
    float cloud = vnoise(w * 1.3) * 0.5 + vnoise(w * 3.7) * 0.3 + vnoise(w * 9.1) * 0.2 - 0.5;
    float hole = b.w;
    vec3 own = cloth * (0.86 + (hgt - 0.46) * 2.5 * nap) * (1.0 + cloud * 0.3 * nap);
    own = mix(own, own * vec3(1.22, 1.16, 0.80), ((t0.g + t1.g) * 0.5 - 0.5) * 1.3 * nap);
    own *= (1.0 - flatT * 0.16) * (1.0 + clamp(dot(br, normalize(L.xy)), -1.0, 1.0) * 0.65);   // nap leaning into the light looks pale, away from it dark
    float nl = dot(N, L);
    float diff = max((nl + 0.12) / 1.12, 0.0);
    // Fibre ends standing up catch the light at grazing angles.
    float fuzz = pow(1.0 - max(dot(N, V), 0.0), 2.5) * 0.7 + pow(max(1.0 - L.z, 0.0), 2.0) * smoothstep(0.52, 0.82, hgt) * 0.5;
    col = own * lampCol * lit * fall * (diff * 1.12 + fuzz * nap * 0.7 * diff);
    col += own * sky * open * (0.8 + 0.5 * hgt);
    col += own * dent * -0.35 * min(1.0, dot(col, vec3(1.0)) + 0.2);
    col *= 1.0 - 0.62 * hole;
    if (clear > 0.5) { alpha = clamp((1.0 - lit) * 0.42 + (1.0 - open) * 0.3 + hole * 0.5, 0.0, 1.0); col = cloth * 0.0; }
  }
  o = vec4(max(col, 0.0) * (clear > 0.5 && !isThread ? 0.0 : 1.0), alpha);
}`;

/** Depth of field. The cloth is a plane, so its blur follows from geometry and needs no depth buffer. */
const stitchLens = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D src, over;          // the lit cloth; needle and loose thread, already soft
uniform vec2 res;
uniform vec3 eye, camR, camU, camF;
uniform float fov, focus, aperture, vignette, turn, clear;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float blurAt(vec2 at) {
  vec2 s = at * 2.0 - 1.0; s.x *= res.x / res.y;
  vec3 rd = camF + (camR * s.x + camU * s.y) * fov;
  float d = -eye.z / min(rd.z, -0.05);
  return min(aperture * abs(d - focus) / d, res.y * 0.045);
}
void main() {
  float r = blurAt(uv);
  vec4 c = texture(src, uv);
  if (r > 0.6) {
    float w = 1.0, a = h21(gl_FragCoord.xy) * 6.28 + turn;
    vec4 sum = c;
    for (int i = 1; i <= 18; i++) {
      float k = sqrt(float(i) / 18.0);
      a += 2.39996;
      vec4 q = texture(src, uv + vec2(cos(a), sin(a)) * k * r / res);
      float g = 1.0 + 1.6 * smoothstep(0.55, 1.4, max(q.r, q.g));   // bright points hold their disc
      sum += q * g; w += g;
    }
    c = sum / w;
  }
  vec2 v = (uv - 0.5) * vec2(res.x / max(res.x, res.y), res.y / max(res.x, res.y)) * 2.0;
  c.rgb *= 1.0 - vignette * smoothstep(0.25, 1.35, length(v)) * (1.0 - clear);
  vec4 t = texture(over, uv);
  if (t.a > 1.0) t /= t.a;
  c = c * (1.0 - t.a) + t;
  // A soft shoulder keeps the colour in bright thread.
  float top = max(max(c.r, c.g), c.b);
  c.rgb *= (1.0 + top * 0.06) / (1.0 + top * 0.24);
  o = c;
}`;

/** Needle and loose thread: ribbons that always face the lens. */
const stitchRibbonVert = `#version 300 es
layout(location = 0) in vec4 pos;      // point, radius
layout(location = 1) in vec4 way;      // direction, side -1/1
layout(location = 2) in vec4 info;     // length so far in thread widths, slot, share along, weight
uniform mat4 vp;
uniform vec3 eye, camF, lamp;
uniform float focus, aperture, resY, fov, shadow, smear;
out vec2 q;
out vec3 P, T, S;
out float slot, part, soft, weight;
void main() {
  vec3 p = pos.xyz;
  float r = pos.w;
  T = normalize(way.xyz + vec3(0.0, 0.0, 1e-5));
  slot = info.y; part = info.z; weight = info.w;
  P = p;
  float depth = max(dot(p - eye, camF), 1.0);
  float unit = depth * fov * 2.0 / resY;                              // world units per pixel here
  if (shadow > 0.5) {
    vec3 g = p + (p - lamp) * max(p.z, 0.0) / max(lamp.z - p.z, 1.0);
    vec3 g2 = p + T; g2 += (g2 - lamp) * max(g2.z, 0.0) / max(lamp.z - g2.z, 1.0);
    vec2 d = normalize(g2.xy - g.xy + 1e-5);
    S = vec3(-d.y, d.x, 0.0);
    float blur = r * 0.35 + max(p.z, 0.0) * 0.10;                     // the lamp is not a point
    soft = blur / (r + blur);
    weight *= min(1.0, r / (r * 0.35 + blur) * 1.1);
    r += blur;
    p = vec3(g.xy, 0.0);
  } else {
    S = normalize(cross(T, normalize(eye - p)));
    float coc = aperture * abs(depth - focus) / depth * unit + smear;
    float edge = coc + unit * 0.75;
    soft = min(edge / (r + edge * 0.5), 1.0);
    weight *= r / (r + coc * 0.5);
    r += edge * 0.5;
  }
  q = vec2(way.w, info.x);
  gl_Position = vp * vec4(p + S * way.w * r, 1.0);
}`;
const stitchRibbonFrag = `#version 300 es
precision highp float;
in vec2 q;
in vec3 P, T, S;
in float slot, part, soft, weight;
out vec4 o;
uniform vec3 eye, palette[6];
uniform float thread, steel, shadow;
${stitchNoise}${stitchLight}
vec3 yarn(float s) { int i = int(floor(s)); return mix(palette[min(i, 5)], palette[min(i + 1, 5)], fract(s)); }
void main() {
  if (P.z < -thread * 0.3) discard;
  float e = 1.0 - smoothstep(1.0 - soft * 1.0, 1.0, abs(q.x));
  float w = e * weight;
  if (shadow > 0.5) { o = vec4(w); return; }
  float x = clamp(q.x, -0.98, 0.98);
  vec3 V = normalize(eye - P), t = normalize(T), s = normalize(S), U = normalize(cross(s, t));
  if (dot(U, V) < 0.0) U = -U;
  vec3 L = normalize(lamp - P);
  float fall = min(pow(lampRef / length(lamp - P), 1.5), 1.65);
  vec3 col;
  if (steel > 0.5) {
    // Polished steel mirrors a simple room: warm window, green table, dark ceiling.
    vec3 N = normalize(s * x + U * sqrt(1.0 - x * x));
    vec3 R = reflect(-V, N);
    float up = R.z;
    vec3 room = mix(ground * 0.9, sky * 1.3, smoothstep(-0.25, 0.25, up));
    room += lampCol * (smoothstep(0.55, 0.98, dot(R, L)) * 2.2 + 0.32 * smoothstep(-0.1, 0.9, dot(R.xy, normalize(L.xy))));
    room *= 0.75 + 0.25 * vnoise(vec2(q.x * 7.0, part * 3.0));
    float groove = smoothstep(0.34, 0.12, abs(x + 0.05)) * smoothstep(0.13, 0.2, part) * (1.0 - smoothstep(0.72, 0.8, part));
    float eyeHole = 1.0 - smoothstep(0.75, 1.0, length(vec2(x * 1.9, (part - 0.105) / 0.022)));
    col = room * (1.0 - 0.45 * groove) * (1.0 - 0.8 * eyeHole);
  } else {
    float px = fwidth(q.y) + fwidth(q.x) * 0.5;
    float fine = 1.0 - smoothstep(0.12, 0.42, px);
    vec3 ply = plied(vec2(x, q.y), 0.3, fine);
    float bend = clamp(x * 0.94 + ply.x * 0.6, -0.97, 0.97);
    vec3 N = normalize(s * bend + U * sqrt(1.0 - bend * bend) + t * ply.y);
    vec3 F = normalize(t + s * 0.25 * sqrt(1.0 - x * x));
    col = threadLight(yarn(slot) * ply.z * (1.0 - 0.45 * pow(abs(x), 3.0)), N, F, V, L, fall, 1.0);
  }
  o = vec4(max(col, 0.0) * w, w);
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

/** A small seeded stream (mulberry32), for set-up code that draws many numbers in order. */
function stream(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let r = Math.imul(a ^ (a >>> 15), 1 | a);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth 1-D value noise in -1..1. Good for hand-held drift and paper wobble. */
function noise1(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return (hash(i, seed) * (1 - u) + hash(i + 1, seed) * u) * 2 - 1;
}

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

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

/* ======================================================================= pieces/stitch/strokes */

/**
 * From a glyph bitmap to the strokes a digitiser would see in it.
 * Skeleton → graph → straight-through pairs at every crossing → split at sharp corners.
 * Works on any font, because it only looks at the shape.
 */
interface StitchStroke {
  /** Centre line, evenly spaced: [x0, y0, x1, y1, …], whole numbers are pixel centres. */
  mid: number[];
  /** Unit normals along it. */
  nor: number[];
  /** Distance to the edge on either side of the centre line. */
  left: number[];
  right: number[];
  closed: boolean;
}
interface StitchArm { a: number; b: number; pts: number[] }
interface StitchNode { x: number; y: number; r: number; arms: StitchArm[] }
type StitchEnd = { kind: 'tip' | 'butt' | 'cut'; node: number };

const STEP = 1; // spacing of centre-line samples, bitmap pixels

function findStrokes(data: Uint8ClampedArray, w: number, h: number): { strokes: StitchStroke[]; sd: Float32Array } {
  const sd = distanceField({ data, width: w, height: h });
  const depth = (x: number, y: number) => {
    const i = clamp(Math.floor(x), 0, w - 2), j = clamp(Math.floor(y), 0, h - 2);
    const u = clamp(x - i), v = clamp(y - j);
    const k = j * w + i;
    return -((sd[k] * (1 - u) + sd[k + 1] * u) * (1 - v) + (sd[k + w] * (1 - u) + sd[k + w + 1] * u) * v);
  };
  const thin = thinShape(data, w, h);
  const { nodes, arms, loops, dots } = readGraph(thin, w, h, depth);
  tidyGraph(nodes, arms);

  const strokes: StitchStroke[] = [];
  const add = (pts: number[], from: StitchEnd, to: StitchEnd) => {
    for (const piece of splitCorners(pts, from, to, depth)) {
      const s = shapeStroke(piece.pts, piece.from, piece.to, nodes, depth);
      if (s) strokes.push(s);
    }
  };
  for (const c of chains(nodes, arms)) add(c.pts, c.from, c.to);
  for (const pts of loops) {
    const s = shapeLoop(pts, depth);
    if (s) strokes.push(s);
  }
  // A lone dot has no direction of its own: give it a short slanted one.
  for (const [x, y] of dots) {
    const r = Math.max(1, depth(x, y));
    strokes.push(...[shapeStroke([x - r * 0.3, y - r * 0.4, x + r * 0.3, y + r * 0.4], { kind: 'tip', node: -1 }, { kind: 'tip', node: -1 }, nodes, depth)].filter((s) => s !== null));
  }
  return { strokes, sd };
}

/** Zhang–Suen thinning, then the redundant corner pixels are dropped so every line is one pixel wide. */
function thinShape(data: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) m[y * w + x] = data[y * w + x] > 127 ? 1 : 0;
  let live: number[] = [];
  for (let i = 0; i < m.length; i++) if (m[i]) live.push(i);
  const drop: number[] = [];
  for (let changed = true; changed;) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      drop.length = 0;
      for (const i of live) {
        const n = m[i - w], ne = m[i - w + 1], e = m[i + 1], se = m[i + w + 1], s = m[i + w], sw = m[i + w - 1], we = m[i - 1], nw = m[i - w - 1];
        const count = n + ne + e + se + s + sw + we + nw;
        if (count < 2 || count > 6) continue;
        const turns = +(!n && ne) + +(!ne && e) + +(!e && se) + +(!se && s) + +(!s && sw) + +(!sw && we) + +(!we && nw) + +(!nw && n);
        if (turns !== 1) continue;
        if (pass ? n * e * we || n * s * we : n * e * s || e * s * we) continue;
        drop.push(i);
      }
      if (drop.length) { changed = true; for (const i of drop) m[i] = 0; live = live.filter((i) => m[i]); }
    }
  }
  for (const i of live) {
    const n = m[i - w], e = m[i + 1], s = m[i + w], we = m[i - 1];
    if ((n && e && !s && !we && !m[i + w - 1]) || (e && s && !n && !we && !m[i - w - 1]) || (s && we && !n && !e && !m[i - w + 1]) || (we && n && !s && !e && !m[i + w + 1])) m[i] = 0;
  }
  return m;
}

function readGraph(m: Uint8Array, w: number, h: number, depth: (x: number, y: number) => number) {
  const ring = [-w, 1, w, -1, -w + 1, w + 1, w - 1, -w - 1]; // straight neighbours first
  const degree = (i: number) => { let d = 0; for (const o of ring) d += m[i + o]; return d; };
  const owner = new Int32Array(w * h).fill(-1);
  const nodes: StitchNode[] = [];
  const dots: [number, number][] = [];
  const cells: number[][] = [];
  for (let i = w; i < w * (h - 1); i++) {
    if (!m[i] || owner[i] >= 0) continue;
    const d = degree(i);
    if (d === 0) dots.push([i % w, (i / w) | 0]);
    if (d === 2 || d === 0) continue;
    const mine = [i];
    owner[i] = nodes.length;
    if (d > 2) for (let k = 0; k < mine.length; k++) for (const o of ring) { const j = mine[k] + o; if (m[j] && owner[j] < 0 && degree(j) > 2) { owner[j] = nodes.length; mine.push(j); } }
    let x = 0, y = 0;
    for (const j of mine) { x += j % w; y += (j / w) | 0; }
    x = x / mine.length; y = y / mine.length;
    nodes.push({ x, y, r: Math.max(1, depth(x, y)), arms: [] });
    cells.push(mine);
  }
  const seen = new Uint8Array(w * h);
  const arms: StitchArm[] = [];
  const walk = (from: number, start: number, home: number) => {
    const pts: number[] = [];
    let prev = from, at = start, end = -1;
    for (;;) {
      seen[at] = 1;
      pts.push(at % w, (at / w) | 0);
      let go = -1;
      for (const o of ring) {
        const j = at + o;
        if (!m[j] || j === prev) continue;
        if (owner[j] >= 0) { if (owner[j] !== home || pts.length > 6) { end = owner[j]; break; } }
        else if (!seen[j] && go < 0) go = j;
      }
      if (end >= 0 || go < 0) break;
      prev = at;
      at = go;
    }
    return { pts, end };
  };
  cells.forEach((mine, id) => {
    for (const c of mine) for (const o of ring) {
      const j = c + o;
      if (!m[j] || owner[j] >= 0 || seen[j]) continue;
      const { pts, end } = walk(c, j, id);
      if (end < 0) continue;
      const arm = { a: id, b: end, pts: [nodes[id].x, nodes[id].y, ...pts, nodes[end].x, nodes[end].y] };
      arms.push(arm);
      nodes[id].arms.push(arm);
      nodes[end].arms.push(arm);
    }
  });
  const loops: number[][] = [];
  for (let i = w; i < w * (h - 1); i++) {
    if (!m[i] || seen[i] || owner[i] >= 0 || degree(i) !== 2) continue;
    const { pts } = walk(-1, i, -1);
    if (pts.length > 12) loops.push(pts);
  }
  return { nodes, arms, loops, dots };
}

const armLength = (p: number[]) => { let s = 0; for (let i = 2; i < p.length; i += 2) s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return s; };
const backwards = (p: number[]) => { const o: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; };

/** Remove the little forks thinning leaves at stroke ends, and pull split crossings back into one point. */
function tidyGraph(nodes: StitchNode[], arms: StitchArm[]) {
  const detach = (arm: StitchArm) => {
    arms.splice(arms.indexOf(arm), 1);
    for (const n of [arm.a, arm.b]) nodes[n].arms = nodes[n].arms.filter((q) => q !== arm);
  };
  const joinTwo = (id: number) => {
    const n = nodes[id];
    if (n.arms.length !== 2 || n.arms[0] === n.arms[1]) return;
    const [p, q] = n.arms;
    const head = p.b === id ? p.pts : backwards(p.pts);
    const tail = q.a === id ? q.pts : backwards(q.pts);
    const arm = { a: p.b === id ? p.a : p.b, b: q.a === id ? q.b : q.a, pts: [...head, ...tail.slice(2)] };
    detach(p);
    detach(q);
    arms.push(arm);
    nodes[arm.a].arms.push(arm);
    nodes[arm.b].arms.push(arm);
  };
  for (let round = 0; round < 3; round++) {
    const spurs = arms.filter((s) => {
      const tip = nodes[s.a].arms.length === 1 ? s.a : nodes[s.b].arms.length === 1 ? s.b : -1;
      if (tip < 0) return false;
      const root = nodes[tip === s.a ? s.b : s.a];
      return root.arms.length > 1 && armLength(s.pts) < root.r * 1.12 + 1;
    });
    spurs.forEach(detach);
    nodes.forEach((_, i) => joinTwo(i));
    for (const s of arms.slice()) {
      const a = nodes[s.a], b = nodes[s.b];
      if (s.a === s.b || a.arms.length < 3 || b.arms.length < 3 || armLength(s.pts) > Math.max(a.r, b.r) * 1.15) continue;
      detach(s);
      a.x = (a.x + b.x) / 2;
      a.y = (a.y + b.y) / 2;
      a.r = Math.max(a.r, b.r);
      for (const q of b.arms.slice()) { if (q.a === s.b) q.a = s.a; if (q.b === s.b) q.b = s.a; a.arms.push(q); }
      b.arms = [];
      for (const q of a.arms) {
        if (q.a === s.a) { q.pts[0] = a.x; q.pts[1] = a.y; }
        if (q.b === s.a) { q.pts[q.pts.length - 2] = a.x; q.pts[q.pts.length - 1] = a.y; }
      }
    }
    if (!spurs.length) break;
  }
}

/** Follow each stroke straight through the crossings it passes. */
function chains(nodes: StitchNode[], arms: StitchArm[]) {
  // Which arm continues which, at which node.
  const through = new Map<StitchArm, { a?: StitchArm; b?: StitchArm }>();
  arms.forEach((s) => through.set(s, {}));
  nodes.forEach((n, id) => {
    if (n.arms.length < 3) return;
    const ways = n.arms.flatMap((arm) => (arm.a === id && arm.b === id ? [] : [arm])).map((arm) => {
      const p = arm.a === id ? arm.pts : backwards(arm.pts);
      // Far enough out to be clear of the bend at the crossing, not so far that the next corner gets in.
      const near = pointAlong(p, n.r * 0.8), far = pointAlong(p, n.r * 0.8 + Math.max(4, n.r * 1.1));
      const d = Math.hypot(far[0] - near[0], far[1] - near[1]);
      return { arm, x: d > 0.5 ? (far[0] - near[0]) / d : 0, y: d > 0.5 ? (far[1] - near[1]) / d : 0 };
    });
    const pairs: [number, number, number][] = [];
    for (let i = 0; i < ways.length; i++) for (let j = i + 1; j < ways.length; j++) pairs.push([-(ways[i].x * ways[j].x + ways[i].y * ways[j].y), i, j]);
    pairs.sort((p, q) => q[0] - p[0]);
    const used = new Set<number>();
    for (const [straight, i, j] of pairs) {
      if (straight < 0.78 || used.has(i) || used.has(j)) continue;
      used.add(i).add(j);
      const p = ways[i].arm, q = ways[j].arm;
      through.get(p)![p.a === id ? 'a' : 'b'] = q;
      through.get(q)![q.a === id ? 'a' : 'b'] = p;
    }
  });
  const done = new Set<StitchArm>();
  const out: { pts: number[]; from: StitchEnd; to: StitchEnd }[] = [];
  const endAt = (id: number): StitchEnd => ({ kind: nodes[id].arms.length < 2 ? 'tip' : 'butt', node: id });
  const run = (first: StitchArm, startNode: number) => {
    let arm = first, from = startNode;
    let pts: number[] = [];
    for (;;) {
      done.add(arm);
      const p = arm.a === from ? arm.pts : backwards(arm.pts);
      const to = arm.a === from ? arm.b : arm.a;
      const next = through.get(arm)![to === arm.b && arm.a === from ? 'b' : 'a'];
      // Skeletons bend towards the crossing: leave those points out and bridge the gap straight.
      const len = armLength(p);
      const cutIn = pts.length ? Math.min(nodes[from].r * 1.15, len * 0.42) : 0;
      const cutOut = next && !done.has(next) ? Math.min(nodes[to].r * 1.15, len * 0.42) : 0;
      pts = pts.concat(slicePath(p, cutIn, len - cutOut));
      if (!next || done.has(next)) return { pts, from: endAt(startNode), to: endAt(to) };
      arm = next;
      from = to;
    }
  };
  for (const s of arms) {
    if (done.has(s)) continue;
    const t = through.get(s)!;
    if (!t.a) out.push(run(s, s.a));
    else if (!t.b) out.push(run(s, s.b));
  }
  for (const s of arms) if (!done.has(s)) out.push(run(s, s.a)); // rings made of crossings only
  return out;
}

function pointAlong(p: number[], s: number): [number, number] {
  for (let i = 2; i < p.length; i += 2) {
    const d = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    if (s <= d && d > 0) return [p[i - 2] + ((p[i] - p[i - 2]) * s) / d, p[i - 1] + ((p[i + 1] - p[i - 1]) * s) / d];
    s -= d;
  }
  return [p[p.length - 2], p[p.length - 1]];
}
function slicePath(p: number[], from: number, to: number): number[] {
  const out: number[] = [...pointAlong(p, Math.max(0, from))];
  let s = 0;
  for (let i = 2; i < p.length; i += 2) {
    s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    if (s > from + 0.01 && s < to - 0.01) out.push(p[i], p[i + 1]);
  }
  out.push(...pointAlong(p, Math.max(from, to)));
  return out;
}
function resamplePath(p: number[], step: number): number[] {
  const len = armLength(p);
  const n = Math.max(1, Math.round(len / step));
  const out: number[] = [p[0], p[1]];
  let i = 2, s = 0;
  for (let k = 1; k <= n; k++) {
    const want = (len * k) / n;
    for (;;) {
      const d = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      if (s + d >= want - 1e-6 || i >= p.length - 2) {
        const u = d ? clamp((want - s) / d) : 1;
        out.push(p[i - 2] + (p[i] - p[i - 2]) * u, p[i - 1] + (p[i + 1] - p[i - 1]) * u);
        break;
      }
      s += d;
      i += 2;
    }
  }
  return out;
}
/** Gaussian smoothing of interleaved values. Open ends are mirrored through the end point, so they stay put. */
function smoothPath(p: number[], size: number, sigma: number, closed = false): number[] {
  const n = p.length / size;
  if (sigma < 0.3 || n < 3) return p.slice();
  const R = Math.min(Math.ceil(sigma * 2.5), closed ? 1e9 : n - 1);
  const k = Array.from({ length: R + 1 }, (_, i) => Math.exp((-i * i) / (2 * sigma * sigma)));
  const out = new Array<number>(p.length);
  for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) {
    let sum = 0, w = 0;
    for (let q = -R; q <= R; q++) {
      let j = i + q, v: number;
      if (closed) v = p[(((j % n) + n) % n) * size + c];
      else if (j < 0) v = 2 * p[c] - p[-j * size + c];
      else if (j >= n) v = 2 * p[(n - 1) * size + c] - p[(2 * (n - 1) - j) * size + c];
      else v = p[j * size + c];
      const g = k[Math.abs(q)];
      sum += v * g;
      w += g;
    }
    out[i * size + c] = sum / w;
  }
  return out;
}

/** 橫折 and the like: two columns that meet, not one that fans around the corner. */
function splitCorners(raw: number[], from: StitchEnd, to: StitchEnd, depth: (x: number, y: number) => number) {
  const p = smoothPath(resamplePath(raw, STEP), 2, 1.5);
  const n = p.length / 2;
  const radii: number[] = [];
  for (let i = 0; i < n; i++) radii.push(depth(p[i * 2], p[i * 2 + 1]));
  const r = radii.slice().sort((a, b) => a - b)[n >> 1];
  const a0 = Math.max(1, Math.round(r * 0.35)), a1 = Math.max(4, Math.round(r * 1.7));
  const turnAt = (i: number, near: number, far: number) => {
    const ux = p[(i - near) * 2] - p[(i - far) * 2], uy = p[(i - near) * 2 + 1] - p[(i - far) * 2 + 1];
    const vx = p[(i + far) * 2] - p[(i + near) * 2], vy = p[(i + far) * 2 + 1] - p[(i + near) * 2 + 1];
    return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
  };
  const bend = new Array<number>(n).fill(0);
  for (let i = a1; i < n - a1; i++) {
    const wide = turnAt(i, a0, a1);
    // A corner turns as much over a short distance as over a long one; a curve does not, unless it doubles back.
    if (wide > 1.7 || (wide > 0.9 && turnAt(i, a0 >> 1, Math.max(3, a1 >> 1)) > wide * 0.68)) bend[i] = wide;
  }
  const cuts = [0];
  for (let i = a1; i < n - a1; i++) {
    if (!bend[i]) continue;
    let top = true;
    for (let q = -a1; q <= a1; q++) if ((bend[i + q] ?? 0) > bend[i] || (q < 0 && bend[i + q] === bend[i])) top = false;
    if (top && i - cuts[cuts.length - 1] > r * 1.1) cuts.push(i);
  }
  cuts.push(n - 1);
  const out: { pts: number[]; from: StitchEnd; to: StitchEnd }[] = [];
  for (let k = 1; k < cuts.length; k++) {
    const pts = p.slice(cuts[k - 1] * 2, cuts[k] * 2 + 2);
    out.push({ pts, from: k === 1 ? from : { kind: 'cut', node: -1 }, to: k === cuts.length - 1 ? to : { kind: 'cut', node: -1 } });
  }
  return out;
}

/** Square off both ends, smooth the line and measure how wide the stroke is along it. */
function shapeStroke(raw: number[], from: StitchEnd, to: StitchEnd, nodes: StitchNode[], depth: (x: number, y: number) => number): StitchStroke | null {
  let p = raw;
  const half = p.length >> 2;
  const r = Math.max(1, depth(p[half * 2], p[half * 2 + 1]));
  const finish = (q: number[], end: StitchEnd): number[] => {
    // q runs towards the end that is being finished.
    const len = armLength(q);
    const local = end.kind === 'butt' ? nodes[end.node].r : r;
    const trim = Math.min(len * 0.4, local * (end.kind === 'butt' ? 1.05 : end.kind === 'cut' ? 0.9 : 0.75));
    q = slicePath(q, 0, len - trim);
    const rest = len - trim;
    const a = pointAlong(q, Math.max(0, rest - Math.max(5, r * 2.2)));
    const x = q[q.length - 2], y = q[q.length - 1];
    let dx = x - a[0], dy = y - a[1];
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    let go = 0;
    if (end.kind === 'butt') {
      const node = nodes[end.node];
      go = Math.max(0, (node.x - x) * dx + (node.y - y) * dy - node.r * 0.35);
    } else while (go < trim + r * 2.6 && depth(x + dx * (go + 0.5), y + dy * (go + 0.5)) > 0.35) go += 0.5;
    return go > 0.2 ? [...q, x + dx * go, y + dy * go] : q;
  };
  p = finish(p, to);
  p = backwards(finish(backwards(p), from));
  if (armLength(p) < 1.5) return null;
  p = smoothPath(resamplePath(p, STEP), 2, r * 0.55);
  return measure(p, false, depth);
}

function shapeLoop(raw: number[], depth: (x: number, y: number) => number): StitchStroke | null {
  let p = resamplePath([...raw, raw[0], raw[1]], STEP).slice(0, -2);
  const r = Math.max(1, depth(p[0], p[1]));
  // Hide the seam on the straightest stretch.
  const n = p.length / 2, k = Math.min(n >> 2, Math.ceil(r * 1.5));
  let from = 0, best = -1;
  for (let i = 0; i < n; i++) {
    const a = ((i + n - k) % n) * 2, b = ((i + k) % n) * 2, chord = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]);
    if (chord > best + 0.01) { best = chord; from = i * 2; }
  }
  p = [...p.slice(from), ...p.slice(0, from)];
  return measure(smoothPath(p, 2, r * 0.5, true), true, depth);
}

function measure(p: number[], closed: boolean, depth: (x: number, y: number) => number): StitchStroke | null {
  const n = p.length / 2;
  if (n < 3) return null;
  const get = (i: number) => (closed ? ((i % n) + n) % n : clamp(i, 0, n - 1));
  const r: number[] = [];
  for (let i = 0; i < n; i++) r.push(Math.max(0.6, depth(p[i * 2], p[i * 2 + 1])));
  const typical = r.slice().sort((a, b) => a - b)[n >> 1];
  let nor: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = get(i - 1), b = get(i + 1);
    const dx = p[b * 2] - p[a * 2], dy = p[b * 2 + 1] - p[a * 2 + 1];
    const d = Math.hypot(dx, dy) || 1;
    nor.push(-dy / d, dx / d);
  }
  nor = smoothPath(nor, 2, typical * 0.8, closed);
  // The stroke's own width, blind to the bulges where others cross it.
  const span = Math.max(3, Math.round(typical * 2.4));
  const own: number[] = [];
  for (let i = 0; i < n; i++) {
    const near: number[] = [];
    for (let q = -span; q <= span; q++) if (closed || (i + q >= 0 && i + q < n)) near.push(r[get(i + q)]);
    near.sort((a, b) => a - b);
    own.push(near[(near.length * 0.45) | 0]);
  }
  const cast = (i: number, side: number) => {
    const x = p[i * 2], y = p[i * 2 + 1], nx = nor[i * 2] * side, ny = nor[i * 2 + 1] * side;
    const limit = own[i] * 1.55 + 1;
    let s = 0;
    while (s < limit && depth(x + nx * (s + 0.4), y + ny * (s + 0.4)) > 0) s += 0.4;
    return s >= limit ? own[i] : Math.max(0.5, s);
  };
  const left: number[] = [], right: number[] = [];
  for (let i = 0; i < n; i++) { left.push(cast(i, 1)); right.push(cast(i, -1)); }
  return { mid: p, nor, left: smoothPath(left, 1, 1.4, closed), right: smoothPath(right, 1, 1.4, closed), closed };
}

/* ========================================================================== pieces/stitch/plan */

/**
 * The digitiser: decides where every stitch goes and in which order one thread can sew them all.
 * World units are CSS pixels, origin at the centre of the stage, y up.
 */
interface StitchPlan {
  count: number;
  /** Start and end of each stitch: ax, ay, bx, by. */
  ends: Float32Array;
  /** Bed height under start, middle, end (in threads), and thread width. */
  bed: Float32Array;
  /** Thread slot (0 main, 1.. accents, fractions blend), random, loft (0 flat … 1 domed), glyph index. */
  tag: Float32Array;
  /** Thread width. */
  thread: number;
  /** Everything sewn, in world units. */
  box: { x0: number; y0: number; x1: number; y1: number };
  /** Slowly varying ground data: r how densely sewn, g when (0..1 of the order), b distance to the letters. */
  field: { data: Float32Array; width: number; height: number };
}
interface StitchBrief {
  text: string; font: string; width: number; height: number;
  /** Thread width in em. */
  thread: number;
  /** Longest stitch, in thread widths. */
  longest: number;
  /** Gap between letters and running-stitch outline in em; 0 for none. */
  outline: number;
  /** Unevenness of the hand, 0..1. */
  hand: number;
  accentOn: string; accents: number; seed: number;
}

const RASTER = 210; // em of the bitmap a glyph is analysed at
const MOST = 14000; // stitches; thicker thread is used beyond this

/** Stitches in bitmap pixels, five numbers each: ax, ay, bx, by, loft. */
interface Draft { runs: number[][]; w: number; h: number; ox: number; oy: number }

function planStitches(b: StitchBrief): StitchPlan {
  const portrait = b.height > b.width * 1.15;
  const room = 1 - Math.min(0.12, b.outline) * 0.9;
  const wide = b.width * (portrait ? 0.8 : 0.84) * room, tall = b.height * (portrait ? 0.82 : 0.7) * room;
  const spec = { font: b.font, leading: 1.14, tracking: 0.02, align: 'center' as const };
  let block = fitText(b.text, spec, { width: wide, height: tall, max: b.height * 0.8 });
  // Lines are fitted by their boxes; letters without tall or deep parts leave room, so grow until the ink fills it.
  const ink = inkBox(block, b.font);
  if (ink) {
    const grow = Math.min(wide / (ink.x1 - ink.x0), tall / (ink.y1 - ink.y0), 1.5);
    block = layoutText(b.text, { ...spec, size: block.size * grow, width: wide * grow });
  }
  let pitch = Math.max(b.thread, 1.7 / block.size);
  let sewn = sew(block, b, pitch);
  if (sewn.length / 8 > MOST) { pitch *= (sewn.length / 8 / MOST) * 1.05; sewn = sew(block, b, pitch); }
  return pack(sewn, b, block, pitch * block.size);
}

function inkBox(block: TextBlock, font: string) {
  const pen = measurer(font, block.size);
  const o = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const g of block.glyphs) {
    const m = pen.measureText(g.ch);
    o.x0 = Math.min(o.x0, g.x - m.actualBoundingBoxLeft); o.x1 = Math.max(o.x1, g.x + m.actualBoundingBoxRight);
    o.y0 = Math.min(o.y0, g.y - m.actualBoundingBoxAscent); o.y1 = Math.max(o.y1, g.y + m.actualBoundingBoxDescent);
  }
  return o.x1 - o.x0 > 1 && o.y1 - o.y0 > 1 ? o : null;
}

/** Every stitch of the text in sewing order: ax, ay, bx, by, loft, slot, glyph, column. */
function sew(block: TextBlock, b: StitchBrief, pitch: number): number[] {
  const out: number[] = [];
  const cache = new Map<string, Draft>();
  const drafts = block.glyphs.map((g, i) => {
    if (i === 0) return digitise(g.ch, b, pitch * RASTER, true);
    if (!cache.has(g.ch)) cache.set(g.ch, digitise(g.ch, b, pitch * RASTER, false));
    return cache.get(g.ch)!;
  });
  const k = block.size / RASTER;
  // The ink, not the advance box, sits in the middle of the stage.
  const ink = inkBox(block, b.font);
  const cx = ink ? (ink.x0 + ink.x1) / 2 : 0, cy = ink ? (ink.y0 + ink.y1) / 2 : 0;
  let column = 0;
  block.glyphs.forEach((g, i) => {
    const d = drafts[i];
    const slot = b.accentOn === 'glyphs' && b.accents ? i % (b.accents + 1) : 0;
    for (const run of d.runs) {
      column++;
      for (let q = 0; q < run.length; q += 5) {
        out.push(g.x + (run[q] - d.ox) * k - cx, cy - g.y - (run[q + 1] - d.oy) * k, g.x + (run[q + 2] - d.ox) * k - cx, cy - g.y - (run[q + 3] - d.oy) * k, run[q + 4], slot, i, column);
      }
    }
  });
  if (b.outline > 0 && block.glyphs.length) outline(block, b, pitch, cx, cy, out);
  return out;
}

/**
 * One glyph: fills for whatever no stroke covers, then stroke by stroke, nearest next.
 * The opening glyph starts with a long column of bare satin instead, because the film begins on it in close-up.
 */
function digitise(ch: string, b: StitchBrief, pitch: number, opening: boolean): Draft {
  const r = rasterize(ch, b.font, RASTER, 4);
  const { strokes, sd } = findStrokes(r.data, r.width, r.height);
  const rand = stream(b.seed * 131 + ch.codePointAt(0)!);
  const covered = new Uint8Array(r.width * r.height);
  for (const s of strokes) cover(s, covered, r.width, r.height, pitch);
  const runs: number[][] = [];
  const W = r.width;
  let x = 0, y = 0; // where the needle is
  const patches = bare(covered, sd, W, r.height, pitch * (opening ? 1.35 : 1)).map((patch) => tatami(patch, W, pitch, b, rand));
  if (!strokes.length || !opening) runs.push(...patches);
  const left = strokes.slice();
  const done = new Uint8Array(W * r.height);
  let first = opening;
  while (left.length) {
    let best = 0, flip = false, near = Infinity;
    left.forEach((s, i) => {
      const n = s.mid.length;
      // Nearest end next; a column worth a close-up may lie further away.
      const worth = first ? n * 0.8 : 0;
      const a = Math.hypot(s.mid[0] - x, s.mid[1] - y) - worth, z = Math.hypot(s.mid[n - 2] - x, s.mid[n - 1] - y) - worth;
      if (a < near) { near = a; best = i; flip = false; }
      if (z < near && !s.closed) { near = z; best = i; flip = true; }
    });
    const picked = left.splice(best, 1)[0];
    // The underlay runs out and the satin comes back, so the spine is handed over far end first.
    const s = flip === first ? reverseStroke(picked) : picked;
    const m = s.mid.length;
    const run = first ? [] : travel(x, y, s.mid[m - 2], s.mid[m - 1], (i) => sd[i] < -pitch && !done[i], W, pitch);
    run.push(...satin(s, pitch, b, rand, !first));
    cover(s, done, W, r.height, 0);
    runs.push(run);
    if (first) runs.push(...patches);
    first = false;
    x = run[run.length - 3];
    y = run[run.length - 2];
  }
  return { runs: runs.filter((q) => q.length), w: r.width, h: r.height, ox: r.ox, oy: r.oy };
}

const reverseStroke = (s: StitchStroke): StitchStroke => {
  const pairs = (p: number[], sign: number) => { const o: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i] * sign, p[i + 1] * sign); return o; };
  return { mid: pairs(s.mid, 1), nor: pairs(s.nor, -1), left: s.right.slice().reverse(), right: s.left.slice().reverse(), closed: s.closed };
};

/** A satin column: running stitches out along the spine, then satin back over them. */
function satin(s: StitchStroke, pitch: number, b: StitchBrief, rand: () => number, underlay: boolean): number[] {
  const n = s.left.length;
  const out: number[] = [];
  const at = (a: number[], i: number, size = 1, c = 0) => {
    const j = Math.min(n - 2, Math.floor(i)), u = i - j;
    return a[j * size + c] * (1 - u) + a[(j + 1) * size + c] * u;
  };
  const last = n - 1.001;
  if (underlay && !s.closed) {
    const leg = Math.max(pitch * 3.6, 4);
    const legs = Math.max(1, Math.round((n - 1) / leg));
    for (let i = legs; i > 0; i--) {
      const p = (last * i) / legs, q = (last * (i - 1)) / legs;
      out.push(at(s.mid, p, 2), at(s.mid, p, 2, 1), at(s.mid, q, 2), at(s.mid, q, 2, 1), 0);
    }
  }
  const comp = pitch * 0.12; // thread pulls the cloth in; sew a touch wide
  const thinnest = pitch * 1.15;
  let row = 0;
  const wild = b.hand * pitch;
  for (let i = 0; i <= last;) {
    const l = Math.max(thinnest, at(s.left, i) + comp), r = Math.max(thinnest, at(s.right, i) + comp);
    const cx = at(s.mid, i, 2), cy = at(s.mid, i, 2, 1), nx = at(s.nor, i, 2), ny = at(s.nor, i, 2, 1);
    // Hand satin: every stitch crosses the same way and the thread returns behind the cloth, so the edges close.
    const [r1, r2, r3, r4] = [rand(), rand(), rand(), rand()];
    const from = -r - (r1 - 0.35) * wild * 0.7, to = l + (r2 - 0.35) * wild * 0.7;
    const s1 = (r3 - 0.5) * wild * 0.42, s2 = (r4 - 0.5) * wild * 0.42;
    split(cx + nx * from - ny * s1, cy + ny * from + nx * s1, cx + nx * to - ny * s2, cy + ny * to + nx * s2, row++, pitch, b.longest * pitch, 1, out);
    // Wide bends need closer stitches at the spine so the outer edge still closes.
    const j = Math.min(n - 2, Math.floor(i));
    const turn = Math.hypot(s.nor[(j + 1) * 2] - s.nor[j * 2], s.nor[(j + 1) * 2 + 1] - s.nor[j * 2 + 1]);
    i += Math.max(pitch * 0.45, (pitch * (1 + (rand() - 0.5) * 0.22 * b.hand)) / (1 + turn * Math.max(l, r) * 0.55));
  }
  return out;
}

/** Long stitches snag, so they are broken into a brick pattern. */
function split(ax: number, ay: number, bx: number, by: number, row: number, pitch: number, longest: number, loft: number, out: number[]) {
  const len = Math.hypot(bx - ax, by - ay);
  if (len < pitch * 0.4) return;
  const k = Math.ceil(len / longest);
  if (k === 1) { out.push(ax, ay, bx, by, loft); return; }
  let from = 0;
  const shift = ((row % 4) / 4 - 0.375) / k;
  for (let i = 1; i <= k; i++) {
    const to = i === k ? 1 : i / k + shift * 0.8;
    out.push(mix(ax, bx, from), mix(ay, by, from), mix(ax, bx, to), mix(ay, by, to), loft * 0.45);
    from = to;
  }
}

function cover(s: StitchStroke, m: Uint8Array, w: number, h: number, pitch: number) {
  for (let i = 0; i < s.left.length; i++) for (let q = -s.right[i] - pitch * 0.5; q <= s.left[i] + pitch * 0.5; q += 0.5) {
    const x = Math.round(s.mid[i * 2] + s.nor[i * 2] * q), y = Math.round(s.mid[i * 2 + 1] + s.nor[i * 2 + 1] * q);
    for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) if (x + u < w && y + v < h && x >= 0 && y >= 0) m[(y + v) * w + x + u] = 1;
  }
}

/** Get to the next stroke in running stitches, if the way there will be sewn over later. Otherwise the thread crosses behind the cloth. */
function travel(ax: number, ay: number, bx: number, by: number, hidden: (i: number) => boolean, w: number, pitch: number): number[] {
  const len = Math.hypot(bx - ax, by - ay);
  if (len < pitch * 4) return [];
  for (let s = pitch * 2; s < len; s += 1) if (!hidden(Math.round(mix(ay, by, s / len)) * w + Math.round(mix(ax, bx, s / len)))) return [];
  const legs = Math.max(1, Math.round(len / (pitch * 3.6)));
  const out: number[] = [];
  for (let i = 0; i < legs; i++) out.push(mix(ax, bx, i / legs), mix(ay, by, i / legs), mix(ax, bx, (i + 1) / legs), mix(ay, by, (i + 1) / legs), 0);
  return out;
}

/** Connected patches of ink that no stroke covers, big enough to notice. */
function bare(covered: Uint8Array, sd: Float32Array, w: number, h: number, pitch: number): number[][] {
  const open = (i: number) => !covered[i] && sd[i] < -0.5;
  const seen = new Uint8Array(w * h);
  const out: number[][] = [];
  for (let i = w; i < w * (h - 1); i++) {
    if (seen[i] || !open(i)) continue;
    const patch = [i];
    seen[i] = 1;
    for (let k = 0; k < patch.length; k++) for (const o of [1, -1, w, -w]) { const j = patch[k] + o; if (!seen[j] && open(j)) { seen[j] = 1; patch.push(j); } }
    if (patch.length > pitch * pitch * 7) out.push(patch);
  }
  return out;
}

/** Fill a patch with rows of brick-laid stitches, along its own long side. */
function tatami(patch: number[], w: number, pitch: number, b: StitchBrief, rand: () => number): number[] {
  let mx = 0, my = 0;
  for (const i of patch) { mx += i % w; my += (i / w) | 0; }
  mx /= patch.length; my /= patch.length;
  let xx = 0, xy = 0, yy = 0;
  for (const i of patch) { const x = (i % w) - mx, y = ((i / w) | 0) - my; xx += x * x; xy += x * y; yy += y * y; }
  const a = 0.5 * Math.atan2(2 * xy, xx - yy) + Math.PI / 2; // stitches run across
  const ux = Math.cos(a), uy = Math.sin(a);
  const rows = new Map<number, [number, number]>();
  for (const i of patch) {
    const x = (i % w) - mx, y = ((i / w) | 0) - my;
    const k = Math.round((y * ux - x * uy) / pitch), s = x * ux + y * uy;
    const row = rows.get(k);
    if (!row) rows.set(k, [s, s]);
    else { row[0] = Math.min(row[0], s); row[1] = Math.max(row[1], s); }
  }
  const out: number[] = [];
  let turn = 0;
  for (const k of [...rows.keys()].sort((p, q) => p - q)) {
    let [s0, s1] = rows.get(k)!;
    s0 -= pitch * (0.8 + rand() * 0.4 * b.hand); s1 += pitch * (0.8 + rand() * 0.4 * b.hand);
    if (turn++ & 1) [s0, s1] = [s1, s0];
    const ox = mx - uy * k * pitch, oy = my + ux * k * pitch;
    split(ox + ux * s0, oy + uy * s0, ox + ux * s1, oy + uy * s1, turn, pitch, b.longest * pitch, 0.4, out);
  }
  return out;
}

/** A line of running stitches around the whole word, at a constant distance from the ink. */
function outline(block: TextBlock, b: StitchBrief, pitch: number, cx: number, cy: number, out: number[]) {
  const q = Math.min(1, 520 / Math.max(block.width, block.height)); // bitmap pixels per world pixel
  const away = b.outline * block.size * q;
  const { sd, w, h, ox, oy } = blockField(block, b.font, q, away * 2.1 + block.size * q * 0.06 + 4);
  // Grow further than needed and shrink back: inner corners come out round, as a hand would sew them.
  const extra = away * 1.1;
  const data = new Uint8ClampedArray(w * h);
  for (let i = 0; i < data.length; i++) data[i] = 127.5 + (away + extra - sd[i]) * 255;
  const back = distanceField({ data, width: w, height: h });
  const em = block.size * q;
  // Two rows: long running stitches close to the word, short seed stitches further out.
  const rows = [{ out: 0, leg: 11, fill: 0.68, loft: 0.3 }];
  if (b.accents > 1 && pitch < 0.0145) rows.push({ out: 0.052 * em, leg: 6.2, fill: 0.4, loft: 0.31 });
  const lowest = (p: number[]) => { let v = -Infinity; for (let j = 0; j < p.length; j += 2) v = Math.max(v, p[j + 1] + p[j] * 0.3); return v; };
  rows.forEach((row, k) => {
    for (let i = 0; i < data.length; i++) data[i] = 127.5 - (back[i] + extra - row.out) * 64;
    const all = trace({ data, width: w, height: h }, 0);
    // The largest ring is certainly an outer one; counters turn the other way.
    const main = all.reduce((p, r) => (r.area > p.area ? r : p), { area: 0, hole: false });
    const rings = all.filter((o) => o.hole === main.hole && o.area > away * away * 4).sort((p, r) => lowest(p.points) - lowest(r.points));
    const slot = b.accents ? 1 + k : 0;
    rings.forEach((ring, i) => {
      let p = ring.points;
      // Start and finish below the last letters: there is room there for the thread end to lie.
      let from = 0, low = -Infinity;
      for (let j = 0; j < p.length; j += 2) { const v = p[j + 1] - Math.abs(p[j] - w * 0.72) * 0.8; if (v > low) { low = v; from = j; } }
      p = resamplePath([...p.slice(from), ...p.slice(0, from), p[from], p[from + 1]], 1);
      const n = p.length / 2 - 1;
      const soft = (j: number, c: number) => { let s = 0, m = 0; for (let d = -5; d <= 5; d++) { const g = 6 - Math.abs(d); s += p[((((Math.round(j) + d) % n) + n) % n) * 2 + c] * g; m += g; } return s / m; };
      const legs = Math.max(4, Math.round(n / (pitch * em * row.leg)));
      for (let j = 0; j < legs; j++) {
        const a = (n * j) / legs, z = a + (n / legs) * (row.fill + (hash(j, i, b.seed) - 0.5) * 0.16 * b.hand);
        const jig = (hash(j, i, b.seed + 7) - 0.5) * pitch * block.size * 0.5 * b.hand;
        out.push((soft(a, 0) - ox) / q - cx, cy - (soft(a, 1) - oy) / q + jig, (soft(z, 0) - ox) / q - cx, cy - (soft(z, 1) - oy) / q - jig, row.loft, slot, -1, -1 - i - k * 100);
      }
    });
  });
}

function blockField(block: TextBlock, font: string, q: number, pad: number) {
  const c = document.createElement('canvas');
  const p = Math.ceil(pad + block.size * q * 0.12);
  const w = (c.width = Math.ceil(block.width * q) + p * 2);
  const h = (c.height = Math.ceil(block.height * q) + p * 2);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.font = fontAt(font, block.size * q);
  for (const g of block.glyphs) ctx.fillText(g.ch, p + g.x * q, p + g.y * q);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const data = new Uint8ClampedArray(w * h);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
  return { sd: distanceField({ data, width: w, height: h }), w, h, ox: p, oy: p };
}

/** Turn the sewing list into GPU buffers, stacking stitches on whatever is already there. */
function pack(s: number[], b: StitchBrief, block: TextBlock, pitch: number): StitchPlan {
  const n = s.length / 8;
  const ends = new Float32Array(Math.max(1, n) * 4), bed = new Float32Array(Math.max(1, n) * 4), tag = new Float32Array(Math.max(1, n) * 4);
  const thread = pitch * 1.22;
  const box = { x0: -10, y0: -10, x1: 10, y1: 10 };
  // How many layers lie at each spot, on a grid as fine as the thread. A column only sees earlier columns.
  const cell = Math.max(1, thread * 0.7);
  const gw = Math.ceil(b.width / cell) + 2, gh = Math.ceil(b.height / cell) + 2;
  const pile = new Float32Array(gw * gh);
  const cellOf = (x: number, y: number) => {
    const i = Math.min(gw - 1, Math.max(0, Math.round((x + b.width / 2) / cell))), j = Math.min(gh - 1, Math.max(0, Math.round((y + b.height / 2) / cell)));
    return j * gw + i;
  };
  let open: number[] = [];
  const shut = () => { for (const i of new Set(open)) pile[i]++; open = []; };
  const fw = 160, fh = Math.max(8, Math.round((fw * b.height) / b.width));
  const mass = new Float32Array(fw * fh), when = new Float32Array(fw * fh);
  for (let i = 0; i < n; i++) {
    const [ax, ay, bx, by, loft, slot, glyph, column] = s.slice(i * 8, i * 8 + 8);
    if (i && column !== s[i * 8 - 1]) shut();
    const len = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(2, Math.ceil(len / cell));
    const probe = (u: number) => pile[cellOf(mix(ax, bx, u), mix(ay, by, u))];
    const h0 = Math.max(probe(0.05), probe(0.2)), h1 = Math.max(probe(0.35), probe(0.5), probe(0.65)), h2 = Math.max(probe(0.8), probe(0.95));
    for (let k = 0; k <= steps; k++) open.push(cellOf(mix(ax, bx, k / steps), mix(ay, by, k / steps)));
    ends.set([ax, ay, bx, by], i * 4);
    const rnd = hash(i, b.seed, 3);
    bed.set([h0, h1, h2, thread * (1 + (rnd - 0.5) * 0.2 * b.hand) * (loft === 0 ? 0.8 : loft === 0.3 || loft === 0.31 ? 1.7 : 1)], i * 4);
    tag.set([b.accentOn === 'dip' && b.accents ? dipSlot(i / n, b.accents) : slot, rnd, loft, glyph], i * 4);
    box.x0 = Math.min(box.x0, ax, bx); box.x1 = Math.max(box.x1, ax, bx); box.y0 = Math.min(box.y0, ay, by); box.y1 = Math.max(box.y1, ay, by);
    for (const [x, y] of [[ax, ay], [(ax + bx) / 2, (ay + by) / 2], [bx, by]]) {
      const fx = Math.round((x / b.width + 0.5) * fw - 0.5), fy = Math.round((y / b.height + 0.5) * fh - 0.5);
      if (fx < 0 || fy < 0 || fx >= fw || fy >= fh) continue;
      const g = (len + pitch) * (glyph < 0 ? 0.35 : 1);
      mass[fy * fw + fx] += g;
      when[fy * fw + fx] += (g * i) / n;
    }
  }
  const data = new Float32Array(fw * fh * 4);
  const px = b.width / fw;
  const near = Math.max(1, (thread * 2.5) / px), far = Math.max(2, (block.size * 0.05) / px);
  const [m1, w1] = [blurField(mass, fw, fh, near), blurField(when, fw, fh, near)];
  const [m2, w2] = [blurField(mass, fw, fh, far), blurField(when, fw, fh, far)];
  const full = (px * px) / pitch / 3; // what one cell of closed satin adds up to
  for (let i = 0; i < fw * fh; i++) {
    data[i * 4] = Math.min(1, m1[i] / full);
    data[i * 4 + 1] = m1[i] > full * 0.02 ? w1[i] / m1[i] : m2[i] > 1e-6 ? w2[i] / m2[i] : 0;
    data[i * 4 + 2] = Math.min(1, m2[i] / full);
    data[i * 4 + 3] = 1;
  }
  return { count: n, ends, bed, tag, thread, box, field: { data, width: fw, height: fh } };
}

/** Space-dyed thread: long stretches of one colour that melt into the next. */
function dipSlot(u: number, accents: number): number {
  const p = u * (accents + 1) * 1.0 - 0.5;
  const k = Math.floor(p), f = p - k;
  const e = f < 0.3 ? 0 : f > 0.7 ? 1 : (f - 0.3) / 0.4;
  return Math.max(0, Math.min(accents, k + e * e * (3 - 2 * e)));
}

function blurField(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const R = Math.ceil(sigma * 2.5);
  const k = Array.from({ length: R * 2 + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * sigma * sigma)));
  const sum = k.reduce((a, q) => a + q, 0);
  const pass = (a: Float32Array, step: number, len: number, lines: number, jump: number) => {
    const o = new Float32Array(a.length);
    for (let l = 0; l < lines; l++) for (let i = 0; i < len; i++) {
      let v = 0;
      for (let q = -R; q <= R; q++) { const j = i + q; if (j >= 0 && j < len) v += a[l * jump + j * step] * k[q + R]; }
      o[l * jump + i * step] = v / sum;
    }
    return o;
  };
  return pass(pass(src, 1, w, h, w), w, h, w, 1);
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

/* =============================================================================== pieces/stitch */

/**
 * Stitch: a word embroidered on felt by one thread, then unravelled by pulling that thread.
 *
 * strokes.ts finds the strokes of any glyph, plan.ts digitises them the way an embroidery machine
 * wants them, and this file runs the needle, the camera, the light and the loose thread.
 */
const params = {
  text: text('慢慢來', '文字', { max: 30, multiline: true, hint: '中文、英文、混排都可以，可換行' }),
  font: font('800 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  cloth: color('#1f4a38', '羊毛氈顏色', { clear: true, hint: '設為透明時只留下繡線、影子和針孔' }),
  yarn: color('#f4e4c1', '主線顏色'),
  accents: colors(['#ec6a4c', '#e2a52e'], '配色線'),
  accentOn: pick('outline', '配色線用在', { outline: '外框', glyphs: '逐字換色', dip: '整條線漸層' }),
  thread: num(9.5, '線粗', { min: 7, max: 24, step: 0.5, unit: '‰', hint: '相對於字高；越細針數越多' }),
  longest: num(22, '最長針', { min: 4, max: 30, step: 1, unit: '線寬', hint: '筆畫比這更寬時，改用磚形接針' }),
  outline: num(0.085, '外框距離', { min: 0, max: 0.2, step: 0.005, unit: 'em', hint: '0 = 不要外框' }),
  hand: num(0.5, '手工感', { min: 0, max: 1, hint: '針腳長短與間距的不規則' }),
  rake: num(24, '斜光角度', { min: 10, max: 60, step: 1, unit: '°', hint: '越低，線的影子越長' }),
  gloss: num(1, '線的光澤', { min: 0, max: 2, hint: '0 像棉線，2 像人造絲' }),
  nap: num(1, '毛氈絨感', { min: 0, max: 1.6 }),
  depth: num(1, '景深', { min: 0, max: 2 }),
};
type Options = Values<typeof params> & CommonOptions;

function score(_: Options, n: number): Score {
  const slow = Math.min(18, n * 0.3);
  const last = Math.max(slow, n - 4);
  return {
    tracks: {
      feed: { label: '車縫', unit: '針', keys: [{ t: 0, v: -1, e: curves.settle }, { t: 0.42, v: 0, e: [0.5, 0.12, 0.8, 0.5] }, { t: 1.65, v: slow, e: [0.62, 0.004, 0.4, 1] }, { t: 3.65, v: last, e: [0.2, 0.55, 0.6, 0.85] }, { t: 4.35, v: n, e: [0.4, 0, 0.7, 0.4] }, { t: 4.95, v: n + 1 }] },
      zoom: { label: '鏡頭拉遠', keys: [{ t: 0, v: 0, e: 'linear' }, { t: 1.5, v: 0.07, e: [0.54, 0.03, 0.16, 1] }, { t: 3.85, v: 1, e: 'linear' }, { t: 6.95, v: 1.04, e: curves.swing }, { t: 8.3, v: 0 }] },
      tilt: { label: '鏡頭傾角', unit: '°', keys: [{ t: 0, v: 47, e: 'linear' }, { t: 1.5, v: 41, e: [0.6, 0, 0.2, 1] }, { t: 4, v: 13, e: 'linear' }, { t: 6.95, v: 8, e: curves.swing }, { t: 8.3, v: 47 }] },
      sun: { label: '燈的方位', unit: '°', keys: [{ t: 0, v: 128, e: 'linear' }, { t: 3.4, v: 146, e: [0.3, 0, 0.6, 1] }, { t: 6.4, v: 98, e: curves.swing }, { t: 8.3, v: 128 }] },
      tug: { label: '拉線頭', unit: '×', keys: [{ t: 5.75, v: 0, e: [0.5, 0, 0.2, 1] }, { t: 6.25, v: 1, e: 'linear' }, { t: 7.4, v: 1, e: [0.5, 0, 0.8, 0.5] }, { t: 7.95, v: 3 }] },
      pull: { label: '拆線', keys: [{ t: 6.12, v: 0, e: [0.62, 0, 0.62, 0.86] }, { t: 7.5, v: 1 }] },
      heal: { label: '針孔復原', keys: [{ t: 7.4, v: 0, e: [0.4, 0, 0.5, 1] }, { t: 8.25, v: 1 }] },
    },
    marks: [{ t: 0.42, label: '第一針' }, { t: 2.5, label: '全速' }, { t: 4.35, label: '收針' }, { t: 4.74, label: '剪線' }, { t: 6.12, label: '拆線' }, { t: 7.5, label: '線頭離開' }],
    hold: 5.75,
    end: 8.3,
  };
}

const LENS = Math.tan((13.5 * Math.PI) / 180); // half the vertical angle of view
const CUT = 0.38; // the thread is cut this far into the needle's way out
const NODES = 52; // points along any loose thread
const LOW = 26; // of the working thread's points, this many lie between cloth and needle eye
const FINER = 3; // drawn points per simulated one
const COPIES = 8; // most moments of needle and thread drawn into one frame
const BRUSH = [44, 28] as const;

interface Tail { live: boolean; loose: boolean; tugged: boolean; rest: number; home: [number, number, number]; p: Float64Array; q: Float64Array }
interface Hand { x: number; y: number; vx: number; vy: number; on: number; lean: Float32Array }
type Point = [number, number, number];

/** Ribbons rebuilt every frame: a few copies of one curve, each a triangle strip facing the lens. */
class StitchRibbon {
  readonly mesh: Mesh;
  private pos: Float32Array;
  private way: Float32Array;
  private info: Float32Array;
  constructor(g: GL, readonly points: number) {
    const v = points * COPIES * 2;
    this.pos = new Float32Array(v * 4);
    this.way = new Float32Array(v * 4);
    this.info = new Float32Array(v * 4);
    const index = new Uint16Array((points - 1) * COPIES * 6);
    let k = 0;
    for (let c = 0; c < COPIES; c++) for (let i = 0; i < points - 1; i++) {
      const a = (c * points + i) * 2;
      index.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], k);
      k += 6;
    }
    this.mesh = g.mesh({ pos: { size: 4, data: this.pos }, way: { size: 4, data: this.way }, info: { size: 4, data: this.info } }, ['pos', 'way', 'info'], index);
  }
  /** p: xyz per point. Weight 0 hides a copy. */
  put(copy: number, p: Float64Array, radius: (i: number) => number, slot: (i: number) => number, unit: number, weight: number) {
    const n = this.points;
    let run = 0;
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, c = i * 3;
      if (i) run += Math.hypot(p[c] - p[c - 3], p[c + 1] - p[c - 2], p[c + 2] - p[c - 1]);
      const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
      const d = Math.hypot(dx, dy, dz) || 1;
      for (let s = 0; s < 2; s++) {
        const v = ((copy * n + i) * 2 + s) * 4;
        this.pos[v] = p[c]; this.pos[v + 1] = p[c + 1]; this.pos[v + 2] = p[c + 2]; this.pos[v + 3] = radius(i);
        this.way[v] = dx / d; this.way[v + 1] = dy / d; this.way[v + 2] = dz / d; this.way[v + 3] = s ? 1 : -1;
        this.info[v] = run / unit; this.info[v + 1] = slot(i); this.info[v + 2] = i / (n - 1); this.info[v + 3] = weight;
      }
    }
  }
  send() {
    this.mesh.update('pos', this.pos);
    this.mesh.update('way', this.way);
    this.mesh.update('info', this.info);
  }
}

/** Catmull–Rom through the simulated points, so a coarse rope draws as a smooth thread. */
function finer(p: Float64Array, out: Float64Array) {
  const n = p.length / 3;
  for (let i = 0, k = 0; i < n - 1; i++) for (let q = 0; q < (i === n - 2 ? FINER + 1 : FINER); q++, k++) {
    const u = q / FINER, a = Math.max(0, i - 1) * 3, b = i * 3, c = b + 3, d = Math.min(n - 1, i + 2) * 3;
    for (let x = 0; x < 3; x++) {
      const A = p[a + x], B = p[b + x], C = p[c + x], D = p[d + x];
      out[k * 3 + x] = B + 0.5 * u * (C - A + u * (2 * A - 5 * B + 4 * C - D + u * (3 * (B - C) + D - A)));
    }
  }
}

/** A tile of matted wool: thousands of short curled fibres. Red is height, green is tint. Shared by every instance. */
let feltShared: HTMLCanvasElement | null = null;
function feltTile(): HTMLCanvasElement {
  if (feltShared) return feltShared;
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgb(70,128,0)';
  ctx.fillRect(0, 0, S, S);
  const rand = stream(56);
  const total = 15000;
  for (let i = 0; i < total; i++) {
    const u = i / total; // deeper fibres first
    const x = rand() * S, y = rand() * S, a = rand() * 6.2832, l = 14 + rand() * rand() * 74;
    const curl = (rand() - 0.5) * 3.2;
    const v = Math.round(clamp(30 + u * 120 + (rand() - 0.5) * 120, 0, 255));
    const tint = Math.round(clamp(128 + (rand() - 0.5) * 220, 0, 255));
    ctx.strokeStyle = `rgba(${v},${tint},0,${(0.4 + rand() * 0.5).toFixed(2)})`;
    ctx.lineWidth = 1 + rand() * rand() * 2.4;
    const mx = Math.cos(a + curl * 0.5) * l * 0.5, my = Math.sin(a + curl * 0.5) * l * 0.5;
    const ex = mx + Math.cos(a - curl * 0.5) * l * 0.5, ey = my + Math.sin(a - curl * 0.5) * l * 0.5;
    // A fibre that crosses the border is drawn again on the other side.
    const xs = x < l ? [0, S] : x > S - l ? [0, -S] : [0], ys = y < l ? [0, S] : y > S - l ? [0, -S] : [0];
    ctx.beginPath();
    for (const ox of xs) for (const oy of ys) {
      ctx.moveTo(x + ox, y + oy);
      ctx.quadraticCurveTo(x + ox + mx, y + oy + my, x + ox + ex, y + oy + ey);
    }
    ctx.stroke();
  }
  return (feltShared = c);
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = new Shutter(g);
  const sewing = g.program(stitchVert, stitchFrag);
  const holes = g.program(stitchHoleVert, stitchHoleFrag);
  const shade = g.program(quadVert, stitchShade);
  const lens = g.program(quadVert, stitchLens);
  const ribbon = g.program(stitchRibbonVert, stitchRibbonFrag);
  const cast = g.target(4, 4, { float: true });
  const lit = g.target(4, 4, { float: true });
  const over = g.target(4, 4, { float: true });
  const loose = new StitchRibbon(g, (NODES - 1) * FINER + 1);
  const needle = new StitchRibbon(g, 12);
  const lead = new StitchRibbon(g, NODES - LOW + 1); // what stays in the needle after the cut
  const wool = g.texture(feltTile(), { repeat: true, mipmap: true });
  const brushBytes = new Uint8Array(BRUSH[0] * BRUSH[1] * 2).fill(128);
  const brush = g.texture({ data: brushBytes, width: BRUSH[0], height: BRUSH[1], channels: 2 });

  // Two float layers and depth: what the light pass needs to know about every pixel.
  const layers = [0, 1].map(() => gl.createTexture()!);
  const frame = gl.createFramebuffer()!;
  const deep = gl.createRenderbuffer()!;
  let bw = 0, bh = 0;
  const g0: Tex = { tex: layers[0], width: 0, height: 0 }, g1: Tex = { tex: layers[1], width: 0, height: 0 };
  const sizeLayers = (w: number, h: number) => {
    if (w === bw && h === bh) return;
    bw = w; bh = h;
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    layers.forEach((tex, i) => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, tex, 0);
    });
    gl.bindRenderbuffer(gl.RENDERBUFFER, deep);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, deep);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  };

  let plan: StitchPlan | null = null;
  let stitches: Mesh | null = null;
  let pricks: Mesh | null = null;
  let field: Tex | null = null;

  /* One stitch, as seen from the sewing list. */
  const E = (i: number, c: number) => plan!.ends[clamp(i, 0, Math.max(0, plan!.count - 1)) * 4 + c];
  const axis: Point = [0.5, 0.5, Math.SQRT1_2];
  const needleLength = () => plan!.thread * 34;

  /** Needle tip at a feed value: over to the next hole, down through the cloth, back up. */
  const tipAt = (f: number, out: Point) => {
    const n = plan!.count, w = plan!.thread;
    if (f < 0 || f >= n) {
      const away = f < 0 ? -f : f - n;
      const i = f < 0 ? 0 : n - 1;
      const lift = w * 190 * away ** 1.7;
      for (let c = 0; c < 3; c++) out[c] = (c < 2 ? E(i, f < 0 ? c : c + 2) : 0) + axis[c] * lift;
      return;
    }
    const i = Math.floor(f), u = f - i;
    const go = smooth(0, 0.52, u), under = i + 1 < n ? smooth(0.74, 0.94, u) : 0;
    for (let c = 0; c < 2; c++) out[c] = mix(mix(E(i, c), E(i, c + 2), go), E(i + 1, c), under);
    const len = Math.hypot(E(i, 2) - E(i, 0), E(i, 3) - E(i, 1));
    out[2] = u < 0.6 ? (w * 3.2 + len * 0.55) * Math.sin((Math.PI * u) / 0.6) : -w * 9 * Math.sin((Math.PI * (u - 0.6)) / 0.4);
  };
  const tip: Point = [0, 0, 0];
  const work = new Float64Array(NODES * 3);
  const drawn3 = new Float64Array(((NODES - 1) * FINER + 1) * 3);
  const spool = new Float64Array((NODES - LOW + 1) * 3);
  const shaft = new Float64Array(12 * 3);

  /** The thread from the last hole, through the eye, up to the spool somewhere off frame. */
  const workingThread = (f: number, t: number, p: Float64Array) => {
    const n = plan!.count, w = plan!.thread, L = needleLength();
    tipAt(f, tip);
    const i = clamp(Math.floor(f), 0, n - 1);
    const eye: Point = [tip[0] + axis[0] * L * 0.105, tip[1] + axis[1] * L * 0.105, tip[2] + axis[2] * L * 0.105];
    // Until the needle has arrived there is no thread in the cloth, only the end it carries.
    const sunk = f < 0 ? smooth(-0.12, 0, f) : 1, c0 = f >= n ? 2 : 0;
    const from: Point = [mix(eye[0], E(i, c0), sunk), mix(eye[1], E(i, c0 + 1), sunk), mix(eye[2], 0, sunk)];
    const span = Math.hypot(eye[0] - from[0], eye[1] - from[1], eye[2] - from[2]);
    const u = f - Math.floor(f);
    const slack = f >= n ? 0.06 : f < 0 ? 0 : 0.3 * (1 - smooth(0.55, 1, u)) + 0.12;
    const sway = noise1(t * 2.1, 4) * 0.5;
    for (let k = 0; k < LOW; k++) {
      const s = k / (LOW - 1), arc = 4 * s * (1 - s) * span * slack;
      p[k * 3] = mix(from[0], eye[0], s) - arc * (0.5 + sway);
      p[k * 3 + 1] = mix(from[1], eye[1], s) + arc * 0.35;
      p[k * 3 + 2] = mix(from[2], eye[2], s) + arc * 0.8;
    }
    const top: Point = [tip[0] + axis[0] * L * 0.9 - w, tip[1] + axis[1] * L * 0.9 + w, tip[2] + axis[2] * L * 0.9 + w];
    const reach = Math.max(host.width, host.height) * 0.9;
    for (let k = LOW; k < NODES; k++) {
      const s = (k - LOW + 1) / (NODES - LOW);
      if (s < 0.4) {
        const q = s / 0.4;
        for (let c = 0; c < 3; c++) p[k * 3 + c] = mix(eye[c], top[c], q) + (c === 0 ? -w * 0.9 : c === 1 ? w * 0.9 : 0) * Math.sin(q * Math.PI);
      } else {
        const q = (s - 0.4) / 0.6, wave = Math.sin(q * 5 - t * 9) * w * 3 * q;
        p[k * 3] = top[0] + reach * (0.42 * q + 0.36 * q * q) + wave;
        p[k * 3 + 1] = top[1] + reach * (0.5 * q - 0.05 * q * q) - wave;
        p[k * 3 + 2] = top[2] + reach * 0.34 * q * (1 - q * 0.35);
      }
    }
  };

  /* ---- the thread once it is cut: a rope lying on felt, then pulled ---- */
  let cutAt = 0;
  let timed: Score | null = null;
  const tail = new Sim<Tail>({
    dt: 1 / 240,
    init: () => ({ live: false, loose: false, tugged: false, rest: 0, home: [0, 0, 0], p: new Float64Array(NODES * 3), q: new Float64Array(NODES * 3) }),
    clone: (s) => ({ ...s, home: [...s.home], p: s.p.slice(), q: s.q.slice() }),
    advance(s, t) {
      if (!plan || !plan.count || t < cutAt) return;
      const w = plan.thread, { p, q } = s;
      if (!s.live) {
        s.live = true;
        const full = new Float64Array(NODES * 3);
        workingThread(plan.count + CUT, cutAt, full);
        for (let k = 0; k < NODES; k++) {
          const u = (k / (NODES - 1)) * (LOW - 1), j = Math.min(LOW - 2, Math.floor(u));
          for (let c = 0; c < 3; c++) p[k * 3 + c] = mix(full[j * 3 + c], full[(j + 1) * 3 + c], u - j);
          // Springs back from the blade, with a twist left in it from the spool.
          const e = k / (NODES - 1);
          q[k * 3] = p[k * 3] - (Math.sin(e * 5) * 60 * e + 90 * e) * w * 0.003;
          q[k * 3 + 1] = p[k * 3 + 1] - (Math.cos(e * 5) * 50 * e - 190 * e) * w * 0.003;
          q[k * 3 + 2] = p[k * 3 + 2];
          if (k) s.rest += Math.hypot(p[k * 3] - p[k * 3 - 3], p[k * 3 + 1] - p[k * 3 - 2], p[k * 3 + 2] - p[k * 3 - 1]);
        }
        s.rest /= NODES - 1;
      }
      const tug = at(host.score, 'tug', t);
      const g1 = (1 - at(host.score, 'pull', t)) * plan.count;
      const z = (NODES - 1) * 3;
      if (tug > 0 && !s.tugged) { s.tugged = true; s.home = [p[z], p[z + 1], p[z + 2]]; }
      s.loose = s.tugged && g1 <= 0;
      const i = Math.floor(g1), u = g1 - i;
      const foot: Point = [mix(E(i, 0), E(i, 2), u), mix(E(i, 1), E(i, 3), u), g1 < plan.count ? w * 0.8 : 0];
      const out: Point = [host.width * 0.6 + w * 20, -host.height * 0.2, w * 46];
      const hand: Point = [mix(s.home[0], out[0], tug), mix(s.home[1], out[1], tug) + Math.sin(t * 23) * w * 5 * Math.min(1, tug), mix(s.home[2], out[2], Math.min(1.4, tug))];
      if (s.tugged && !s.loose) s.rest = Math.max(s.rest, (Math.hypot(hand[0] - foot[0], hand[1] - foot[1], hand[2] - foot[2]) * 1.035) / (NODES - 1));
      const fall = (w * 420) / 240 / 240, drag = s.tugged ? 0.988 : 0.982;
      for (let k = 0; k < NODES; k++) {
        const a = k * 3;
        for (let c = 0; c < 3; c++) {
          const v = (p[a + c] - q[a + c]) * drag;
          q[a + c] = p[a + c];
          p[a + c] += v - (c === 2 ? fall : 0);
        }
      }
      for (let it = 0; it < 14; it++) {
        if (!s.loose) p.set(foot, 0);
        if (s.tugged) p.set(hand, z);
        for (let k = 1; k < NODES; k++) {
          for (const [gap, stiff, hold] of [[1, 1, false], [2, 0.6, true], [6, 0.22, true]] as const) {
            if (k < gap) continue;
            const a = k * 3, b = (k - gap) * 3;
            const dx = p[a] - p[b], dy = p[a + 1] - p[b + 1], dz = p[a + 2] - p[b + 2];
            const d = Math.hypot(dx, dy, dz) || 1e-6, want = s.rest * gap * (hold ? 0.985 : 1);
            if (hold && d > want) continue;
            const f = ((d - want) / d) * 0.5 * stiff;
            p[a] -= dx * f; p[a + 1] -= dy * f; p[a + 2] -= dz * f;
            p[b] += dx * f; p[b + 1] += dy * f; p[b + 2] += dz * f;
          }
        }
      }
      for (let k = 0; k < NODES; k++) {
        const a = k * 3;
        if (p[a + 2] < w * 0.5 && (k || s.loose)) {
          p[a + 2] = w * 0.5;
          const grip = s.tugged ? 0.1 : 0.4; // wool holds on to thread
          q[a] = mix(q[a], p[a], grip);
          q[a + 1] = mix(q[a + 1], p[a + 1], grip);
        }
      }
    },
  }, host.input);

  /* ---- the visitor's hand: carries the lamp, and brushes the nap while pressed ---- */
  const hand = new Sim<Hand>({
    dt: 1 / 120,
    init: () => ({ x: 0.5, y: 0.3, vx: 0, vy: 0, on: 0, lean: new Float32Array(BRUSH[0] * BRUSH[1] * 2) }),
    clone: (s) => ({ ...s, lean: s.lean.slice() }),
    advance(s, t, input: InputTrack) {
      const m = input.at(t);
      if (m.over && s.on < 0.01) { s.x = m.x; s.y = m.y; }
      const here = m.over || m.down;
      s.on += ((here ? 1 : 0) - s.on) * (here ? 0.05 : 0.016);
      s.vx += (90 * (m.x - s.x) - 17 * s.vx) / 120;
      s.vy += (90 * (m.y - s.y) - 17 * s.vy) / 120;
      if (here) { s.x += s.vx / 120; s.y += s.vy / 120; }
      const speed = Math.hypot(s.vx, s.vy);
      if (!m.down || speed < 0.03) return;
      const aspect = host.width / host.height;
      const [bw_, bh_] = BRUSH;
      for (let j = 0; j < bh_; j++) for (let i = 0; i < bw_; i++) {
        const dx = ((i + 0.5) / bw_ - s.x) * aspect, dy = (j + 0.5) / bh_ - (1 - s.y);
        const k = Math.exp(-(dx * dx + dy * dy) / 0.007) * Math.min(1, speed * 0.22);
        if (k < 0.004) continue;
        const a = (j * bw_ + i) * 2;
        s.lean[a] += (s.vx / speed - s.lean[a]) * k;
        s.lean[a + 1] += (-s.vy / speed - s.lean[a + 1]) * k;
      }
    },
  }, host.input);

  const vp = new Float32Array(16);
  const ages = new Float32Array(10), loosen = new Float32Array(6);
  const palette = new Float32Array(18);
  const opening = [0, 0]; // where the first stitches go: the close-up is framed on them

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      const needs = ['*', 'size', 'font', 'text', 'thread', 'longest', 'outline', 'hand', 'accentOn', 'accents', 'seed'];
      if (needs.some((k) => changed.has(k)) && host.width && host.height) {
        plan = planStitches({
          text: o.text.trim(), font: o.font, width: host.width, height: host.height, thread: o.thread / 1000 / 1.22, longest: o.longest,
          outline: o.outline, hand: o.hand, accentOn: o.accentOn, accents: Math.min(5, o.accents.length), seed: o.seed,
        });
        stitches?.dispose();
        pricks?.dispose();
        if (field) gl.deleteTexture(field.tex);
        const list = { ends: { size: 4, data: plan.ends, instanced: true }, bed: { size: 4, data: plan.bed, instanced: true }, tag: { size: 4, data: plan.tag, instanced: true } };
        const stations = [0, 0.05, 0.14, 0.3, 0.5, 0.7, 0.86, 0.95, 1];
        const corner: number[] = [], index: number[] = [];
        stations.forEach((s, i) => {
          corner.push(s, -1, s, 0, s, 1);
          if (i) for (const c of [0, 1]) { const a = (i - 1) * 3 + c, b = a + 3; index.push(a, a + 1, b, b, a + 1, b + 1); }
        });
        const names = ['corner', 'ends', 'bed', 'tag'];
        stitches = g.mesh({ corner: { size: 2, data: new Float32Array(corner) }, ...list }, names, new Uint16Array(index));
        pricks = g.mesh({ corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) }, ...list }, names, new Uint16Array([0, 1, 2, 2, 1, 3]));
        field = g.texture({ ...plan.field, channels: 4 });
      }
      timed = null;
      hand.forget(0);
      return plan?.count ?? 0;
    },
    onInput: (t) => hand.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s, width: W, height: H } = host;
      if (!plan || !field || !stitches || !pricks) return;
      const N = plan.count, w = plan.thread;
      if (timed !== s) {
        // When does the feed pass the cut? Keys can be dragged, so look it up instead of assuming.
        timed = s;
        opening[0] = opening[1] = 0;
        for (let i = 0; i < 22; i++) for (let c = 0; c < 2; c++) opening[c] += (E(i, c) + E(i, c + 2)) / 44;
        cutAt = Infinity;
        for (let q = 0; q < s.end; q += 1 / 240) if (at(s, 'feed', q) >= N + CUT) { cutAt = q; break; }
        tail.forget(0);
      }
      const cols = [o.yarn, ...o.accents.slice(0, 5)];
      for (let i = 0; i < 6; i++) palette.set(linear(cols[Math.min(i, cols.length - 1)]).slice(0, 3), i * 3);
      const bare = linear(o.cloth);
      const clear = bare[3] < 0.5 ? 1 : 0;
      const cloth = clear ? [0.1, 0.1, 0.1] : bare.slice(0, 3);
      const cw = g.canvas.width, ch = g.canvas.height;
      sizeLayers(cw, ch);
      g.resize(lit, cw, ch);
      g.resize(over, cw, ch);
      g.resize(cast, cw >> 1, ch >> 1);

      const mine = hand.at(Math.max(0, clock));
      if (mine.on > 0.001) {
        for (let i = 0; i < brushBytes.length; i++) brushBytes[i] = Math.round(128 + mine.lean[i] * 127);
      } else if (!host.input.touches.length) brushBytes.fill(128);
      gl.bindTexture(gl.TEXTURE_2D, brush.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BRUSH[0], BRUSH[1], gl.RG, gl.UNSIGNED_BYTE, brushBytes);

      const lampOn = [1.0, 0.845, 0.63].map((c) => c * 2.35);
      const sky = [0.1, 0.125, 0.14];
      const ground = cloth.map((c) => c * 0.55);
      const samples = still ? 8 : host.dpr < 1.4 && quality > 0.8 ? 2 : 1;
      const copies = still ? COPIES : quality > 0.6 ? COPIES : 5;
      const small = Math.min(W, H);
      let pass = 0;

      film.expose(t, samples > 1 ? 150 : 0, samples, (now, target) => {
        const jx = samples > 1 ? ((pass * 0.7548777 + 0.5) % 1) - 0.5 : 0, jy = samples > 1 ? ((pass * 0.5698403 + 0.5) % 1) - 0.5 : 0;
        const turn = pass * 1.7;
        pass++;
        const feed = at(s, 'feed', now);
        const left = (1 - at(s, 'pull', now)) * N;
        const heal = 1 - at(s, 'heal', now);
        const head = clamp(feed, 0, N);
        const sewn = Math.min(head, left);

        /* camera: starts on the first stitches, follows the needle loosely, ends on the whole word */
        const zoom = at(s, 'zoom', now);
        const tilt = (at(s, 'tilt', now) * Math.PI) / 180;
        const near = w * (W > H ? 34 : 46);
        const drift = smooth(0, 1, now) * (1 - smooth(s.end - 1, s.end, now)); // the last frame has to meet the first
        const span = near * Math.pow((H * 0.94) / near, zoom);
        const keep = N ? 1 - zoom : 0;
        const lookX = (opening[0] + w * 3) * keep + noise1(now * 0.35, 8) * span * 0.008 * drift, lookY = (opening[1] + w * 2) * keep + noise1(now * 0.31, 9) * span * 0.008 * drift;
        const dist = span / 2 / LENS;
        const yaw = (1 - zoom) * 0.34 + noise1(now * 0.22, 5) * 0.02 * drift;
        const F = [Math.sin(yaw) * Math.cos(tilt) * -1, Math.sin(tilt), -Math.cos(tilt) * Math.cos(yaw)];
        const fl = Math.hypot(F[0], F[1], F[2]);
        for (let c = 0; c < 3; c++) F[c] /= fl;
        const rl = Math.hypot(F[2], F[0]);
        const R = [-F[2] / rl, 0, F[0] / rl];
        const U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
        const eye = [lookX - F[0] * dist, lookY - F[1] * dist, -F[2] * dist];
        const n = dist * 0.25, f = dist * 4, a = cw / ch;
        const row = (v: number[], k: number) => [v[0] * k, v[1] * k, v[2] * k, -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]) * k];
        const X = row(R, 1 / (LENS * a)), Y = row(U, 1 / LENS), Z = row(F, 1);
        for (let c = 0; c < 4; c++) {
          vp[c * 4] = X[c] - Z[c] * ((2 * jx) / cw);
          vp[c * 4 + 1] = Y[c] - Z[c] * ((2 * jy) / ch);
          vp[c * 4 + 2] = Z[c] * ((f + n) / (f - n)) - (c === 3 ? (2 * f * n) / (f - n) : 0);
          vp[c * 4 + 3] = Z[c];
        }
        // Focus rides on the needle during the close-up and rests on the cloth afterwards.
        const eyeOn = left < N ? 0 : clamp(feed, 0, Math.min(24, N - 1)), fi = Math.floor(eyeOn), close = N ? 1 - smooth(0.05, 0.6, zoom) : 0;
        const spot = [0, 1].map((c) => mix(lookX * (1 - c) + lookY * c, mix(E(fi, c) + E(fi, c + 2), E(fi + 1, c) + E(fi + 1, c + 2), eyeOn - fi) / 2, close));
        const focus = (spot[0] - eye[0]) * F[0] + (spot[1] - eye[1]) * F[1] + (w * 2 * close - eye[2]) * F[2];
        const aperture = (o.depth * 10 * ch) / span;

        /* lamp: low and far, or wherever the visitor carries it */
        const az = (at(s, 'sun', now) * Math.PI) / 180, el = (o.rake * Math.PI) / 180;
        const far = Math.max(W, H) * 1.25;
        const hx = (mine.x - 0.5) * W, hy = (0.5 - mine.y) * H, hz = small * (0.1 + 0.28 * Math.tan(el));
        const lamp = [mix(Math.cos(az) * Math.cos(el) * far, hx, mine.on), mix(Math.sin(az) * Math.cos(el) * far, hy, mine.on), mix(Math.sin(el) * far, hz, mine.on)];
        const lampRef = mix(far, small * 0.62, mine.on);

        /* 1. stitches into the layers */
        gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
        gl.viewport(0, 0, cw, ch);
        gl.clearColor(0, 0, 0, 0);
        gl.depthMask(true);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        const drawn = Math.min(N, Math.ceil(sewn));
        if (drawn > 0) {
          for (let k = 0; k < 10; k++) ages[k] = Math.min(at(s, 'feed', now - k * 0.02), N + 1) - 1;
          for (let k = 0; k < 6; k++) loosen[k] = left < N || at(s, 'pull', now + 0.1) > 0 ? (1 - at(s, 'pull', now + k * 0.012)) * N : 1e6 - k;
          sewing.use({ vp, ages, loosen, hand: o.hand });
          // A stitch exists once the needle has gone down at its far end.
          g.draw(stitches!, undefined, left < N ? Math.ceil(left) : Math.floor(sewn));
        }
        const pierced = Math.min(N, Math.floor(head));
        if (pierced > 0 && heal > 0.01) {
          gl.depthMask(false);
          gl.enable(gl.BLEND);
          gl.blendEquation(gl.MAX);
          gl.blendFunc(gl.ONE, gl.ONE);
          holes.use({ vp, heal });
          g.draw(pricks!, undefined, pierced);
          gl.blendEquation(gl.FUNC_ADD);
          gl.disable(gl.BLEND);
          gl.depthMask(true);
        }
        gl.disable(gl.DEPTH_TEST);

        /* 2. needle and loose thread, at several moments inside this one */
        const open = 1 / 24 / 2.4 / samples;
        const cut = now >= cutAt;
        // What still separates neighbouring moments is spread over the gap, or a fast needle would leave stripes.
        const f0 = clamp(at(s, 'feed', now - open / 2), -1, N + 1), f1 = clamp(at(s, 'feed', now + open / 2), -1, N + 1);
        tipAt(f0, tip);
        const [sx, sy] = tip;
        tipAt(f1, tip);
        const fi1 = Math.floor(clamp(f1, 0, Math.max(0, N - 1))), stride = Math.hypot(E(fi1, 2) - E(fi1, 0), E(fi1, 3) - E(fi1, 1));
        const smear = Math.max((Math.hypot(tip[0] - sx, tip[1] - sy) / copies) * 1.5, Math.min(((f1 - f0) * 2.5) / copies, 0.45) * stride);
        let flutter = smear;
        for (let m = 0; m < COPIES; m++) {
          const tm = m < copies ? now + (copies > 1 ? m / (copies - 1) - 0.5 : 0) * open : now;
          const weight = m < copies && N ? 1 / copies : 0;
          const fm = at(s, 'feed', tm);
          tipAt(clamp(fm, -1, N + 1), tip);
          const L = needleLength();
          for (let i = 0; i < 12; i++) for (let c = 0; c < 3; c++) shaft[i * 3 + c] = tip[c] + axis[c] * L * NEEDLE[i][0];
          const there = fm > -0.999 && fm < N + 0.999 ? weight : 0;
          needle.put(m, shaft, (i) => NEEDLE[i][1] * w, () => 0, w, there);
          if (tm < cutAt) {
            workingThread(clamp(fm, -1, N + 1), tm, work);
            const slot = plan!.tag[clamp(Math.floor(fm), 0, N - 1) * 4];
            finer(work, drawn3);
            loose.put(m, drawn3, () => w * 0.5, () => slot, w, there);
            lead.put(m, spool, () => w * 0.5, () => 0, w, 0);
          } else {
            workingThread(clamp(fm, -1, N + 1), tm, work);
            spool.set(work.subarray((LOW - 1) * 3));
            lead.put(m, spool, () => w * 0.5, () => plan!.tag[(N - 1) * 4], w, there);
            const rope = tail.at(tm);
            const g_ = (1 - at(s, 'pull', tm)) * N;
            // The rope moves in steps of 1/240 s; between two steps it is somewhere in between.
            const part = clamp(tm * 240 - Math.floor(tm * 240 + 1e-6));
            let moved = 0;
            for (let k = 0; k < work.length; k++) { work[k] = mix(rope.q[k], rope.p[k], part); moved += (rope.p[k] - rope.q[k]) ** 2; }
            flutter = (Math.sqrt(moved / NODES) * 240 * open * 1.2) / copies;
            // Freshly pulled thread keeps the zigzag it was sewn in for a while.
            if (g_ < N) for (let k = 1; k < NODES - 1; k++) {
              const d = k * rope.rest, bend = Math.sin((d / w) * 0.62 - g_ * 1.9) * w * 1.5 * Math.exp(-d / (small * 0.28)) * Math.min(1, k / 3);
              const dx = rope.p[k * 3 + 3] - rope.p[k * 3 - 3], dy = rope.p[k * 3 + 4] - rope.p[k * 3 - 2], dl = Math.hypot(dx, dy) || 1;
              work[k * 3] -= (dy / dl) * bend;
              work[k * 3 + 1] += (dx / dl) * bend;
              work[k * 3 + 2] += Math.abs(bend) * 0.6;
            }
            const off = at(s, 'tug', tm) >= 3 ? 0 : weight;
            finer(work, drawn3);
            loose.put(m, drawn3, () => w * 0.5, (k) => plan!.tag[clamp(Math.floor(g_ + k * 0.2), 0, N - 1) * 4], w, off);
          }
        }
        loose.send();
        lead.send();
        needle.send();
        const view = { vp, eye, camF: F, lamp, lampRef, lampCol: lampOn, sky, ground, gloss: o.gloss, thread: w, palette, focus, aperture, resY: ch, fov: LENS };
        const ribbons = (shadow: number) => {
          g.blend('add');
          ribbon.use({ ...view, shadow, steel: 0, smear: flutter });
          g.draw(loose.mesh);
          if (feed < N + 1) {
            if (cut) g.draw(lead.mesh);
            ribbon.use({ steel: 1, smear });
            g.draw(needle.mesh);
          }
          g.blend('off');
        };
        g.begin(cast);
        ribbons(1);
        g.begin(over);
        ribbons(0);

        /* 3. light */
        tipAt(clamp(feed, -1, N + 1), tip);
        const push = feed > 0 && feed < N ? smooth(w * 5, 0, Math.abs(tip[2] + w * 1.5)) * (feed % 1 < 0.8 ? 1 : -0.55) : 0;
        g.begin(lit);
        shade.use({
          g0, g1, wool, field: field!, brush, shadows: cast, res: [cw, ch], jitter: [jx, jy], stage: [W, H], vp, eye, camR: R, camU: U, camF: F, fov: LENS,
          thread: w, head, sewn, total: Math.max(N, 1), nap: o.nap, clear, press: heal, tile: small * 0.3, cloth, poke: [tip[0], tip[1], push],
          palette, lamp, lampRef, lampCol: lampOn, sky, ground, gloss: o.gloss,
        });
        g.draw();

        /* 4. lens */
        g.begin(target, null);
        lens.use({ src: lit, over, res: [cw, ch], eye, camR: R, camU: U, camF: F, fov: LENS, focus, aperture, vignette: 0.42, turn, clear });
        g.draw();
      });
    },
    dispose() {
      layers.forEach((q) => gl.deleteTexture(q));
      gl.deleteFramebuffer(frame);
      gl.deleteRenderbuffer(deep);
      g.dispose();
    },
  };
}

/** Needle profile: share of its length, radius in thread widths. */
const NEEDLE: readonly (readonly [number, number])[] = [[0, 0.02], [0.012, 0.13], [0.035, 0.27], [0.065, 0.39], [0.1, 0.48], [0.14, 0.48], [0.3, 0.5], [0.6, 0.53], [0.76, 0.56], [0.8, 0.9], [0.985, 0.9], [1, 0.75]];

const stitch = define({
  id: 'stitch',
  params,
  score,
  mount,
  poster: 0.94,
  ratio: 0.625,
  interactive: 'hover',
  settle: 2.4,
  say: (o) => o.text,
});

export type StitchOptions = NonNullable<Parameters<typeof stitch>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { stitch };
