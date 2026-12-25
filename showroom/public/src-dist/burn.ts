/**
 * 燒片  Burn
 * 放映機卡片，燈泡把畫面燒穿；膠卷一拖，下一張在片門裡對正。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { burn } from './burn';
 *   const piece = burn('#stage', { from: './before.jpg', to: './after.jpg' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 burn.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={burn} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.78:1。
 * 字體　`font` 只寫字重與字體名稱，不寫字級。字體要由頁面載入，沒載入就用系統字體。
 * 環境　需要 WebGL2。沒有、或顯示卡中途斷線時，同樣的字改用 Canvas 2D 繼續動，piece.failed 是 true，piece.why 寫原因；接得回來就自動接回。一頁最好不超過八件。
 * 手勢　拖曳與輕點會錄進時間軸，循環時回到示範動作；手指直向滑動仍是捲動頁面。不要互動就設 interactive: false。
 * 無障礙　系統開了「減少動態效果」時不自動播放，停在代表畫面；程式呼叫 play() 仍然會播。
 *
 * 方法　play() pause() replay() seek(秒) set({ 選項 }) destroy()　seek(秒, true) 會立刻畫完才返回
 * 讀取　time duration playing score failed why　rate 可寫　await piece.ready 等到字體與第一格就緒
 * 事件　piece.on('end', fn) 會傳回取消用的函式：ready play pause tick loop end take change fail recover
 * 輸出　ghost(秒) 取一格，capture({ width, height, fps }, 每格呼叫) 逐格輸出
 * 時間　傳 score: { tracks: { 軌道: { keys: [{ t: 秒, v: 值, e: 曲線 }] } } } 改節奏；曲線是 [x1, y1, x2, y2]、{ spring: [次數, 阻尼] }、'linear' 或 'hold'
 * 軌道　strip 膠卷位置、burn 燒穿、focus 失焦、zoom 畫面大小、shake 機身抖動、cue 換片記號
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 畫面必須停得住：前一張燒的時候是靜止的，影片會繼續播。
 * · 用在點擊換頁時把開始前停留設為 0，按下就卡片。到下一張對正約 2.5 秒，火勢調高會更快。
 * · 停著的時候沒有任何調色或顆粒，看到的就是原圖。
 * · 片頭文字只有換回前一張時讀得到，用兩到五個字母最清楚；清空就是素面色格。
 *
 * 選項
 *   from         ''                    網址、<img>、<canvas>、<video>  前
 *   to           ''                    網址、<img>、<canvas>、<video>  後
 *   wait         0.9                   0–4 秒                    開始前停留
 *   x            0.4                   0.1–0.9                   熱點左右：燈泡最燙的位置，從這裡燒起
 *   y            0.46                  0.1–0.9                   熱點上下
 *   heat         1                     0.5–2 ×                   火勢：燒穿整格的速度
 *   bubble       0.6                   0–1                       氣泡大小：小 = 細密的泡沫，大 = 少數幾個大水泡
 *   slip         -0.4                  -1.5–1.5 齒孔             卡片滑動：卡住時膠卷滑開多少；正 = 往上，會切到畫面上緣的字
 *   scratches    0.5                   0–1                       刮痕：只在機器出狀況時看得到
 *   emulsion     '#e8861c'             顏色                      燒焦的顏色：乳劑受熱後透出的顏色
 *   lamp         '#fff0d8'             顏色                      燈光顏色
 *   leader       '#f0240a'             顏色                      片頭色格：兩張圖之間的那一格
 *   word         'CUT'                 文字，最多 12 字          片頭文字：印在色格上，換回前一張時停在這裡
 *   font         字重與字體名稱                                  字體
 *                '900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *
 * 每件作品都有的選項
 *   speed        1                     0.1–3 ×                   速度：播放速率，不影響曲線形狀
 *   loop         false                 true | false              循環：播完後從頭再來
 *   rest         0.6                   0–4 秒                    循環間隔：每次循環之間停多久
 *   exit         false                 true | false              含退場：關閉時停在完成畫面，適合標題；開啟時會演完退場
 *   trigger      'visible'             visible | hover | click | manual  觸發方式
 *   interactive  true                  true | false              可以拖曳：關閉後不理會滑鼠和手指
 *   keepTake     false                 true | false              保留手勢：循環時重播剛才的手勢，而不是回到示範
 *   seed         1                     1–99                      隨機種子：同一個數字永遠得到同一段動作
 *   quality      0                     0–1                       畫質：0 = 依裝置自動調整，1 = 固定最高
 */

/* ================================================================================ core/control */

/** What a component can hold: a number, on or off, one of a list, or words. */
type Held = number | boolean | string;
type ControlOptions = CommonOptions & { value: any; live: boolean; disabled: boolean; name: string };

interface ControlHooks<O> {
  root: HTMLElement;
  opts(): O;
  /** A key, a screen reader or a phone keyboard asked for this value. */
  send(value: Held): void;
  /** The focus came or went. */
  focus(): void;
}
interface ControlHandle {
  /** True while the focus should be visible. */
  readonly focused: boolean;
  /** Bring a value into range. */
  clean(value: Held): Held;
  /** Options changed, or the value did. `told`: a hand did it, let the page know. */
  show(value: Held, told: boolean): void;
  take(): void;
  dispose(): void;
}
type ControlKit<O> = (hooks: ControlHooks<O>) => ControlHandle;

/* ================================================================================= core/scroll */

type ScrollOptions = { scroll: boolean; screens: number };

interface ScrollHooks {
  root: HTMLElement;
  opts(): ScrollOptions;
  /** How far the reader has come, 0..1. Called on every frame in which it changes. */
  moved(share: number): void;
}
interface ScrollHandle {
  /** Options changed. */
  update(): void;
  dispose(): void;
}
type ScrollKit = (hooks: ScrollHooks) => ScrollHandle;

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
/** A picture or a film the piece shows. */
interface MediaParam extends ParamBase<Media> {
  readonly kind: 'media';
}
type Param = MediaParam | NumParam | TextParam | ColorParam | ColorsParam | FlagParam | PickParam<any> | FontParam;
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
/** An address, an element that is already loaded, or nothing: then a plain card stands in. */
const media = (value: Media, label: string, s: Extra = {}): MediaParam => ({ kind: 'media', default: value, label, ...s });

/** Options every piece understands. */
const commonParams = {
  speed: num(1, '速度', { min: 0.1, max: 3, step: 0.05, unit: '×', hint: '播放速率，不影響曲線形狀' }),
  loop: flag(false, '循環', { hint: '播完後從頭再來' }),
  rest: num(0.6, '循環間隔', { min: 0, max: 4, step: 0.1, unit: '秒', hint: '每次循環之間停多久' }),
  exit: flag(false, '含退場', { hint: '關閉時停在完成畫面，適合標題；開啟時會演完退場' }),
  trigger: pick('visible', '觸發方式', { visible: '進入畫面', hover: '滑過', click: '點擊', manual: '手動' }),
  interactive: flag(true, '可以拖曳', { hidden: true, hint: '關閉後不理會滑鼠和手指' }),
  keepTake: flag(false, '保留手勢', { hidden: true, hint: '循環時重播剛才的手勢，而不是回到示範' }),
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

/** A value that arrived without a hand on the stage: from the page, a key, a screen reader. */
interface Signal {
  t: number;
  value: number | boolean | string;
  /** It came from `set({ value })`, not from a key. */
  page?: boolean;
}

const nobody: Touch = { t: 0, x: 0.5, y: 0.5, down: false, over: false };

class InputTrack {
  touches: Touch[] = [];
  /** Only components have these. */
  signals: Signal[] = [];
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
  /** The signals after `from`, up to and including `to`. */
  sent(from: number, to: number): Signal[] {
    return this.signals.length ? this.signals.filter((s) => s.t > from && s.t <= to) : this.signals;
  }
  get last(): number {
    const [a, b] = [this.touches, this.signals];
    return Math.max(a.length ? a[a.length - 1].t : 0, b.length ? b[b.length - 1].t : 0);
  }
}

/* =================================================================================== core/font */

/** Put a size into a font given as '900 "Noto Sans TC", sans-serif'. */
const fontAt = (spec: string, px: number): string => {
  const head = /^((?:(?:normal|italic|oblique|bold|[1-9]\d\d)\s+)*)/.exec(spec)![1];
  return `${head}${px}px ${spec.slice(head.length)}`;
};

/* ==================================================================================== core/gpu */

/**
 * What the graphics card has been through, for every piece on the page. A copy you can read or hand
 * to someone is `gpuReport()`; the pieces themselves use the rest to notice trouble and get over it.
 */
interface GpuNote {
  /** Milliseconds since the page opened. */
  at: number;
  id: string;
  what: 'refused' | 'compile' | 'draw' | 'lost' | 'back' | 'slow' | 'gave up';
  detail: string;
}
const gpuNotes: GpuNote[] = [];
const watchers = new Set<() => void>();
function gpuNote(id: string, what: GpuNote['what'], detail = '') {
  const last = gpuNotes[gpuNotes.length - 1];
  if (last && last.id === id && last.what === what && last.detail === detail) return;
  gpuNotes.push({ at: Math.round(performance.now()), id, what, detail });
  if (gpuNotes.length > 200) gpuNotes.splice(20, 1); // the first troubles say the most
  watchers.forEach((fn) => fn());
}

/** What a canvas with a graphics context can tell the piece that owns it. */
interface Backend {
  /** Shaders are still being compiled in the background. */
  busy(): boolean;
  lost(): boolean;
  /** The first thing that went wrong since the last call, or ''. Waits for the graphics card: ask rarely. */
  fault(): string;
  /** Start a stopwatch behind everything drawn so far; the answer says whether the card has got that far. */
  mark(): () => boolean;
}
const backends = new WeakMap<HTMLCanvasElement, Backend>();

/* ================================================================================== core/glyph */

let seg: Intl.Segmenter | null | undefined;
function graphemes(s: string): string[] {
  seg ??= typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('zh-Hant', { granularity: 'grapheme' }) : null;
  return seg ? Array.from(seg.segment(s), (p) => p.segment) : Array.from(s);
}

const isCjk = (ch: string) => /[\u2e80-\u303f\u3040-\u30ff\u3100-\u312f\u31a0-\u31ef\u3400-\u9fff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef]|[\ud840-\ud888]/.test(ch);

/* ============================================================================= core/understudy */

/**
 * Goes on stage when a piece cannot use the graphics card: the same words in the same type and
 * colours, moving on the same clock, drawn with nothing but a 2D canvas. Pure in t, like the piece.
 */
function understudy(root: HTMLElement) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  root.append(canvas);
  const ctx = canvas.getContext('2d')!;
  const pick = (o: Record<string, unknown>, names: string[]) => names.map((n) => o[n]).find((v): v is string => typeof v === 'string' && !!v) ?? '';
  const swing = (x: number) => 1 - Math.exp(-6.5 * x) * Math.cos(9 * x); // over the mark, back, still
  return {
    canvas,
    /** For a transition: the two pictures change places around `mid`, and back again on the way out. */
    swap(plates: Plates, from: HTMLCanvasElement, to: HTMLCanvasElement, w: number, h: number, dpr: number, t: number, mid: number, hold: number, end: number) {
      const [W, H] = [Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr))];
      if (canvas.width !== W) canvas.width = W;
      if (canvas.height !== H) canvas.height = H;
      const ease = (x: number) => { const u = Math.min(1, Math.max(0, x)); return u * u * u * (u * (u * 6 - 15) + 10); };
      const back = ease((t - hold) / Math.max(0.3, (end - hold) * 0.8));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (back > 0) plates.standin(ctx, to, from, w, h, back);
      else plates.standin(ctx, from, to, w, h, ease((t - mid) / 0.9 + 0.5));
    },
    draw(o: Record<string, unknown>, say: string, w: number, h: number, dpr: number, t: number, hold: number, end: number) {
      const [W, H] = [Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr))];
      if (canvas.width !== W) canvas.width = W;
      if (canvas.height !== H) canvas.height = H;
      const ground = pick(o, ['ground', 'paint', 'cloth', 'night', 'paper']);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#808080';
      ctx.fillStyle = ground || 'transparent';
      const [r, g, b] = /^#[\da-f]{6}$/.test(String(ctx.fillStyle)) ? [1, 3, 5].map((i) => parseInt(String(ctx.fillStyle).slice(i, i + 2), 16)) : [128, 128, 128];
      if (ground) ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = pick(o, ['ink', 'stone', 'bulb', 'yarn', 'drum']) || (r * 0.3 + g * 0.6 + b * 0.1 > 140 ? '#151514' : '#f4f2ec');

      // As large as fits: long Latin words stay whole, anything else may break anywhere.
      const font = String(o.font ?? 'sans-serif');
      const words = say.split('\n').flatMap((l) => (l.length > 8 && l.includes(' ') ? l.split(' ') : l.length > 8 && isCjk(l) ? l.match(/.{1,5}/gu) ?? [l] : [l])).filter(Boolean);
      ctx.font = fontAt(font, 100);
      const widest = Math.max(1, ...words.map((l) => ctx.measureText(l).width));
      const size = Math.min((w * 78) / widest, (h * 0.72) / (words.length * 1.12));
      ctx.font = fontAt(font, size);
      ctx.textBaseline = 'alphabetic';
      ctx.textAlign = 'left';
      let i = 0;
      const n = Math.max(1, words.reduce((s, l) => s + graphemes(l).length, 0));
      words.forEach((line, row) => {
        const base = h / 2 + (row - (words.length - 1) / 2) * size * 1.12 + size * 0.36;
        let x = (w - ctx.measureText(line).width) / 2;
        for (const ch of graphemes(line)) {
          const wide = ctx.measureText(ch).width;
          const u = (t - 0.1 - (i / n) * 0.55) / 0.9;
          const inn = u <= 0 ? 0 : swing(u);
          const out = Math.min(1, Math.max(0, (t - hold - (i / n) * 0.3) / Math.max(0.2, (end - hold) * 0.6)));
          const idle = Math.sin(t * 2.2 - i * 0.7) * 0.02 * Math.min(1, Math.max(0, u));
          const y = (1 - inn + out * out * 1.4 + idle) * size;
          ctx.save();
          ctx.beginPath();
          ctx.rect(x - size, base - size * 1.02, wide + size * 2, size * 1.3); // rises out of its own line
          ctx.clip();
          const lean = 1 + (inn - 1) * 0.35;
          ctx.translate(x + wide / 2, base + y);
          ctx.scale(1 / Math.max(0.6, lean), Math.max(0.6, lean));
          if (u > 0 && out < 1) ctx.fillText(ch, -wide / 2, 0);
          ctx.restore();
          x += wide;
          i++;
        }
      });
    },
  };
}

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
  /** The picture in a `media` option, cropped to the stage or to a size of your own (CSS pixels). For pieces defined with `media: mediaKit`. */
  plate(key: string, width?: number, height?: number): Plate;
  /** Ask for a redraw while paused. */
  invalidate(): void;
  /** For layouts: the page's scrolling moves `t`; `clock` runs only while a hand's doing settles. */
  readonly scrolled: boolean;
  /** For components: in somebody's product, no demo and no score. `t` stands at `hold`, `clock` runs while something moves. */
  readonly live: boolean;
  /** For components: the keyboard is here, show it. */
  readonly focused: boolean;
}

interface Renderer {
  /** Size, options or fonts changed. Rebuild what depends on them; return the number of staggered units. */
  layout(changed: ReadonlySet<string>): number;
  draw(f: Frame): void;
  /** Is there something to grab at this point (fractions of the stage)? Without it the whole stage reacts. */
  grab?(x: number, y: number): boolean;
  /** Input changed from this moment on: forget whatever was simulated after it. */
  onInput?(t: number): void;
  /** For components: the value at this moment on the clock. A drag moves it as it goes; a signal has it at once, however long the picture takes. */
  value?(t: number): Held;
  /** For components: true while something still goes on by itself, like a record that plays. Keeps a live clock running. */
  running?(t: number): boolean;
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
  /** Pixels per CSS pixel this stage never goes below, however slow the device. For pieces with hairlines or small print. */
  least?: (width: number, height: number) => number;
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
  /** For pieces with `media` options called `from` and `to`: pass `mediaKit`. */
  media?: MediaKit;
  /** For layouts driven by scrolling: spread `scrollParams` into `params` and pass `scrollKit`. */
  scroll?: ScrollKit;
  /** Share of the way scrolled (0..1) to share of the score. Without it they are the same. */
  pace?: (share: number, score: Score) => number;
  /** For components, which have a `value` option: pass `control({ … })`. */
  control?: ControlKit<Values<P> & CommonOptions>;
  /** For components: the values the demo pass sets without a hand. */
  script?: (o: Values<P> & CommonOptions, score: Score) => Signal[];
  /** What a screen reader hears. */
  say(o: Values<P> & CommonOptions): string;
}

type OptionsOf<P extends Params> = Partial<Values<P>> & Partial<CommonOptions> & { score?: ScoreEdit };
type PieceEvent = 'play' | 'pause' | 'end' | 'loop' | 'tick' | 'change' | 'take' | 'ready' | 'fail' | 'recover' | 'value';

interface Piece<P extends Params = Params> {
  readonly el: HTMLElement;
  readonly root: HTMLElement;
  readonly duration: number;
  readonly time: number;
  readonly playing: boolean;
  /** The graphics card is out of reach right now. The same words keep moving, drawn without it; see `why`. */
  readonly failed: boolean;
  /** What went wrong, in the browser's own words. Empty while all is well. */
  readonly why: string;
  /** Try the graphics card again, now. A lost one is retried without asking. */
  retry(): void;
  /** A recorded gesture is in charge instead of the demo pass. */
  readonly taken: boolean;
  readonly score: Score;
  readonly units: number;
  readonly options: Readonly<Values<P> & CommonOptions> & { score?: ScoreEdit };
  readonly input: InputTrack;
  /** For components: what it is set to. `on('value')` fires when a hand or a key changes it, not when `set({ value })` does. */
  readonly value: Held | undefined;
  play(): void;
  pause(): void;
  /** From the top. */
  replay(): void;
  /** Jump to t seconds and stay there. With `now` the frame is drawn, at full quality, before this returns. */
  seek(t: number, now?: boolean): void;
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
    o: { width: number; height: number; fps: number; from?: number; to?: number; scale?: number; /** As it looks while playing: fewer samples, several times faster. */ draft?: boolean },
    each: (root: HTMLElement, index: number, t: number) => void | Promise<void>,
  ): Promise<void>;
  destroy(): void;
}

type Create<P extends Params> = ((target: string | HTMLElement, options?: OptionsOf<P>) => Piece<P>) & { def: Definition<P> };

/* One requestAnimationFrame for every piece made from this file. It stops when nothing is moving. */
const running = new Set<(now: number) => void>();
let raf = 0;
const beat = (now: number) => {
  raf = running.size ? requestAnimationFrame(beat) : 0;
  for (const fn of [...running]) fn(now);
};
const start = (fn: (now: number) => void) => {
  running.add(fn);
  if (!raf) raf = requestAnimationFrame(beat);
};

const steps = [1, 0.7, 0.48, 0.3, 0.18];
/** Options that never change a picture: no layout needed. */
const clockOnly = new Set(['speed', 'loop', 'rest', 'trigger', 'quality', 'interactive', 'keepTake']);
/** How long autoplay and `ready` wait for web fonts before going on without them. */
const patience = 2500;
const within = (ms: number, ...all: Promise<unknown>[]) => Promise.race([Promise.all(all), new Promise((r) => setTimeout(r, ms))]);

/** Turn a definition into something you call with an element. */
function define<P extends Params>(def: Definition<P>): Create<P> {
  type O = Values<P> & CommonOptions;
  const defaults = {} as Record<string, unknown>;
  for (const [k, p] of Object.entries({ ...commonParams, ...def.params })) defaults[k] = p.default;

  /** Drop undefined, turn '500' into 500, and say so when a name is wrong. */
  const tidy = (o: object) => {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(o)) {
      if (v === undefined) continue;
      if (!(k in defaults)) { console.warn(`overshoot: ${def.id} has no option "${k}". It knows: ${Object.keys(defaults).join(', ')}`); continue; }
      out[k] = typeof defaults[k] === 'number' ? (Number.isFinite(Number(v)) ? Number(v) : defaults[k]) : v;
    }
    return out as Partial<O>;
  };

  const create = (target: string | HTMLElement, options: OptionsOf<P> = {}): Piece<P> => {
    const el = typeof target === 'string' ? document.querySelector<HTMLElement>(target)! : target;
    if (!el) throw new Error(`overshoot: nothing matches "${target}"`);

    let { score: edit, ...given } = options;
    let opts = { ...defaults, ...tidy(given) } as O;

    /* ---- stage ---- */
    const root = document.createElement('div');
    // inline-size containment: the picture fills its column and never widens it.
    root.style.cssText = 'position:relative;width:100%;height:100%;overflow:hidden;contain:inline-size;';
    root.dataset.overshoot = def.id;
    const voice = document.createElement('span');
    voice.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:pre-wrap;';
    const art = document.createElement('div');
    art.setAttribute('aria-hidden', 'true');
    // Text styles of the page around it must not reach what the piece measured for itself.
    art.style.cssText = 'position:absolute;inset:0;text-transform:none;text-indent:0;letter-spacing:normal;word-spacing:normal;direction:ltr;';
    root.append(voice, art);
    el.append(root);

    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const canvases: HTMLCanvasElement[] = [];
    const listeners = new Map<PieceEvent, Set<() => void>>();
    const emit = (e: PieceEvent) => listeners.get(e)?.forEach((fn) => {
      // A mistake in somebody's callback must not stop the clock.
      try { fn(); } catch (err) { reportError(err); }
    });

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
    let stopped = false; // paused or seeked on purpose: autoplay keeps its hands off
    let posing = false; // `time` is the poster frame, not a place to continue from
    let failed = false;
    let why = '';
    let tries = 0; // how often the graphics card was asked again
    let again = 0;
    let fallen = 0; // when it was last lost
    let falls = 0;
    let extra: ReturnType<typeof understudy> | null = null;
    let loaded = false; // the take came from loadTake()
    let dirty = true;
    let dead = false;
    let resting = 0;
    let lastSeek = -1e9;
    let draft = false; // scrubbing fast: draw at playing quality, refine when the hand stops
    let refine = 0;
    let takeEnd = 0; // > 0 while a recorded gesture is in charge
    let pending = new Set<string>(['*']);

    const input = new InputTrack();
    /**
     * How much this graphics card may be asked for in one go, 0..1. Nobody knows the card in advance, and
     * one frame that takes seconds makes Windows reset it, so the first frame is a modest one with a stopwatch on it.
     */
    let allow = 0.3;
    let proven = false;
    let watch: { done: () => boolean; from: number; asked: number } | null = null;
    let checks = 3; // frames that are still examined for errors after a change
    const quality = () => opts.quality || (fixed ? 1 : Math.min(still ? 1 : steps[tier], renderer && !failed && onCard() ? allow : 1));
    const baseDpr = () => (fixed ? fixed.scale : Math.min(2, window.devicePixelRatio || 1));
    const live = () => !!def.control && (opts as unknown as ControlOptions).live;
    const scrolled = () => !!def.scroll && (opts as unknown as ScrollOptions).scroll;
    /** Nobody plays the score: time only passes while something moves by itself. */
    const free = () => live() || scrolled();
    let share = 0; // how far the page has been scrolled past the piece
    /** Two pictures, one becoming the other. */
    const pair = !!def.media && 'from' in def.params;
    const length = () => (free() ? takeEnd : score ? Math.max(opts.exit && !takeEnd ? score.end : score.hold, takeEnd) : 0);

    const host: Host<Values<P>> = {
      root: art,
      get opts() { return opts; },
      get score() { return score; },
      get width() { return width; },
      get height() { return height; },
      get dpr() { return Math.max(baseDpr() * Math.max(0.42, Math.sqrt(quality())), fixed ? 0 : Math.min(baseDpr(), def.least?.(width, height) ?? 0)); },
      input,
      canvas() {
        const c = document.createElement('canvas');
        c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
        art.append(c);
        c.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          if (canvases.includes(c)) lose();
        });
        canvases.push(c);
        return c;
      },
      needFont(spec, sample) {
        const css = fontAt(spec, 64);
        wanted.add(spec);
        // check() is true when the fonts are loaded or are not web fonts at all.
        let have = true;
        try { have = document.fonts.check(css, sample); } catch { return; }
        if (have) return;
        fonts.push(document.fonts.load(css, sample).then(() => { if (!dead) { mark('font'); } }, () => {}));
      },
      plate(key, w = width, h = height) {
        const p = plates!.get(key, (opts as Record<string, unknown>)[key] as Media, w, h, sharp());
        if (p.wait) fonts.push(p.wait);
        return p;
      },
      invalidate: () => wake(),
      get live() { return live(); },
      get scrolled() { return scrolled(); },
      get focused() { return hands?.focused ?? false; },
    };
    const fonts: Promise<unknown>[] = [];
    const plates = def.media?.(() => { if (!dead) mark('media'); });
    /** Pictures are made once, for the full resolution, whatever the quality of the moment. */
    const sharp = () => Math.min(baseDpr(), 2400 / Math.max(width, height, 1));
    const wanted = new Set<string>();
    // A stylesheet may bring the font after the piece exists.
    const lateFont = (e: Event) => {
      const names = (e as FontFaceSetLoadEvent).fontfaces.map((f) => f.family.replace(/["']/g, ''));
      if (names.some((n) => [...wanted].some((w) => w.includes(n)))) mark('font');
    };
    document.fonts?.addEventListener('loadingdone', lateFont);

    /* The renderer is made when the piece first gets near the screen, or when someone asks for it. */
    let renderer: Renderer | null = null;
    const onCard = () => canvases.some((c) => backends.has(c));
    const strip = () => {
      const old = renderer;
      renderer = null;
      canvases.length = 0; // first: letting go of a context reports it as lost
      try { old?.dispose?.(); } catch { /* it is gone already */ }
      art.replaceChildren();
      watch = null;
      proven = false;
      extra = null;
    };
    const mount = () => {
      try {
        renderer = def.mount(host);
        checks = 3;
        const was = failed;
        failed = false;
        why = '';
        if (was) { gpuNote(def.id, 'back'); emit('recover'); }
      } catch (err) {
        const said = String((err as Error)?.message ?? err);
        fail(said, /^shader/.test(said) ? 'compile' : 'refused', !/^shader/.test(said));
      }
    };
    /** Without the graphics card the show goes on with a stand-in, on the same clock. */
    const fail = (reason: string, what: 'compile' | 'draw' | 'lost' | 'refused', hope: boolean) => {
      strip();
      const first = !failed;
      failed = true;
      why = reason;
      gpuNote(def.id, what, reason);
      if (first) console.warn(`overshoot: ${def.id} runs without the graphics card for now. ${reason}`);
      extra = understudy(art);
      pending.add('*');
      dirty = true;
      wake();
      clearTimeout(again);
      // A context may come back: the driver restarts, another page lets go of one. A broken shader stays broken.
      const wait = [900, 2500, 6000, 15000, 40000][tries];
      if (hope && wait) { tries++; again = setTimeout(retry, wait) as unknown as number; }
      else gpuNote(def.id, 'gave up', reason);
      emit('fail');
    };
    const lose = () => {
      if (dead) return;
      const now = performance.now();
      if (now - fallen > 60000) { falls = 0; tries = 0; }
      fallen = now;
      falls++;
      // Whatever this piece was drawing, it now draws less of it.
      tier = Math.min(steps.length - 1, Math.max(tier + 1, 2));
      fail('the graphics card was reset', 'lost', falls < 4);
      allow = 0.18;
    };
    const retry = () => {
      if (dead || !failed) return;
      if (fixed || document.hidden) { again = setTimeout(retry, 1500) as unknown as number; return; }
      strip();
      mount();
      mark('*');
    };
    /** Compiling goes on beside the page. Nothing that needs the shaders may be asked before it is over. */
    const busy = () => canvases.some((c) => backends.get(c)?.busy());

    /* ---- drawing ---- */
    function mark(what: string) {
      touchUps = 2;
      pending.add(what);
      wake();
    }
    function relayout(must = false) {
      if (!renderer && !failed) mount();
      if (!pending.size) return;
      if (!must && !failed && busy()) { score ??= mergeScore(def.score(opts, 1), edit); return; }
      const what = pending;
      pending = new Set();
      score ??= def.score(opts, 1);
      units = 1;
      if (renderer) {
        try { units = Math.max(1, renderer.layout(what)); }
        catch (err) { stumble(err); }
        checks = Math.max(checks, 2);
      }
      if (failed) units = Math.max(1, graphemes(def.say(opts).replace(/\s/g, '')).length);
      score = mergeScore(def.score(opts, units), edit);
      if (!takeEnd) {
        input.touches = def.demo && !free() ? def.demo(opts, score) : [];
        input.signals = def.script && !live() ? def.script(opts, score) : [];
      }
      // A live component speaks through the control behind it.
      voice.textContent = live() ? '' : def.say(opts);
      if (def.control) { held = now(); hands?.show(held as Held, false); }
      emit('change');
    }
    /** An error out of a renderer: the card's fault is survived, anything else is a mistake that must be seen. */
    function stumble(err: unknown) {
      const said = String((err as Error)?.message ?? err);
      if (canvases.some((c) => backends.get(c)?.lost())) return lose();
      const mute = /^the driver would not link/.test(said); // on its way down: worth another try
      if (!(mute || /^shader/.test(said)) || !onCard()) throw err;
      fail(said, mute ? 'draw' : 'compile', mute);
    }
    function paint(t: number, must = false) {
      relayout(must || !!fixed);
      if (failed) {
        if (pair && plates) extra?.swap(plates, host.plate('from').canvas, host.plate('to').canvas, width, height, baseDpr(), t, score.hold * (def.poster ?? 0.5), score.hold, score.end);
        else extra?.draw(opts, def.say(opts), width, height, baseDpr(), t, score.hold, score.end);
        return;
      }
      if (!renderer || (pending.size && busy())) return;
      const w = Math.max(1, Math.round(width * host.dpr));
      const h = Math.max(1, Math.round(height * host.dpr));
      for (const c of canvases) {
        if (c.width !== w) c.width = w;
        if (c.height !== h) c.height = h;
      }
      const asked = quality();
      const from = performance.now();
      try { renderer.draw({ t: live() ? score.hold : scrolled() ? (def.pace?.(share, score) ?? share) * (opts.exit ? score.end : score.hold) : opts.exit && !takeEnd ? t : Math.min(t, score.hold), clock: t, still, quality: asked }); }
      catch (err) { stumble(err); return paint(t, must); }
      examine(asked, from);
    }
    /** The driver may accept a program and still refuse to draw with it: look at the first frames, then trust it. */
    function examine(asked: number, from: number) {
      const cards = canvases.map((c) => backends.get(c)).filter((b) => !!b);
      if (!cards.length) return;
      if (checks > 0) {
        checks--;
        const bad = cards.map((b) => b.fault()).find(Boolean);
        if (bad && !cards.some((b) => b.lost())) return fail(`the driver refuses to draw: ${bad}`, 'draw', false);
      }
      if (watch || opts.quality || fixed || (proven && !still && ++since < 40)) return;
      since = 0;
      const done = cards.map((b) => b.mark());
      watch = { done: () => done.every((fn) => fn()), from, asked };
      const look = () => {
        if (dead || !watch) return;
        const took = performance.now() - watch.from;
        if (!watch.done() && took < 6000) { setTimeout(look, took < 60 ? 4 : 30); return; }
        // Pixels and samples both follow quality, so the cost climbs faster than quality itself.
        const full = took / watch.asked ** 1.5;
        watch = null;
        const before = allow;
        allow = Math.max(0.08, Math.min(1, (450 / Math.max(full, 1)) ** (1 / 1.5)));
        if (proven) allow = Math.min(allow, before * 1.6);
        if (took > Math.max(700, worst * 1.5)) gpuNote(def.id, 'slow', `one frame took ${Math.round(took)} ms at quality ${asked.toFixed(2)}`);
        worst = Math.max(worst, took);
        const first = !proven;
        proven = true;
        // Draw a standing picture again, properly; twice at most, or a card on the edge would never rest.
        if ((first || (allow > before * 1.2 && touchUps > 0)) && !playing) { touchUps--; wake(); }
        if (first) proofs.splice(0).forEach((fn) => fn());
      };
      setTimeout(look, 0);
    }
    const proofs: (() => void)[] = [];
    let worst = 0;
    let touchUps = 2;
    let since = 0; // frames since the stopwatch last ran

    /** Below a few pixels there is nothing to lay out. */
    const roomy = () => width >= 24 && height >= 24;

    /* ---- clock ---- */
    let before = 0;
    function frame(now: number) {
      const gap = before ? now - before : 0;
      before = now;
      if (fixed) return; // a capture owns the stage
      if (!visible || !roomy()) return sleep();
      if (!failed && pending.size && busy()) { relayout(); return; } // the clock waits for the shaders too
      const moving = playing && !fixed;
      if (moving) {
        govern(gap);
        const dt = (Math.min(gap, 50) / 1000) * rate * opts.speed;
        time += dt;
        // A finger that holds still sends no events; keep the take open for it.
        if (takeEnd && input.at(time).down) takeEnd = Math.max(takeEnd, time + (def.settle ?? 2));
        if (live() && time >= takeEnd && renderer?.running?.(time)) { begin(); takeEnd = Math.max(takeEnd, time + (def.settle ?? 2)); }
        const end = length();
        if (time >= end) {
          time = end;
          if (free() && time > 90) { settleDown(); playing = false; } // a long life must not become a long record
          else if (opts.loop && !free()) {
            resting += dt;
            if (resting >= opts.rest) {
              resting = 0;
              time = 0;
              if (takeEnd && !opts.keepTake && !loaded) dropTake();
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
        report();
        emit('tick');
      }
      if (!playing && !dirty && !pending.size) sleep();
    }
    /**
     * Fewer pixels when frames come late. Judged by effect: a browser that caps itself at 30 fps does not
     * get faster by drawing less, so a step that did not help is taken back and not tried again.
     */
    let sum = 0;
    let count = 0;
    let prior = 0; // average gap before the last step down
    let calmRuns = 0;
    let climbs = 1; // every climb waits longer, so quality does not flicker
    let capped = 0; // the gap that turned out to be the browser's own pace
    function govern(gap: number) {
      if (opts.quality || !gap || gap > 250) return;
      sum += gap;
      if (++count < 24) return;
      const avg = sum / count;
      sum = count = 0;
      if (prior) {
        if (avg > prior * 0.88) { capped = avg; tier = Math.max(0, tier - 1); }
        prior = 0;
        return;
      }
      if (capped && avg < capped * 1.25) {
        // At the browser's own pace. A step taken during a rough start is worth taking back here too.
        if (tier > 0 && ++calmRuns > 3 * climbs) { tier--; climbs *= 3; calmRuns = 0; }
        return;
      }
      if (avg > 23 && tier < steps.length - 1) { prior = avg; tier++; calmRuns = 0; capped = 0; }
      else if (avg < 18.5 && tier > 0 && ++calmRuns > 12 * climbs) { tier--; climbs *= 3; calmRuns = 0; }
      else if (avg >= 18.5) calmRuns = 0;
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
      stopped = false;
      if (posing || (score && time >= length() - 1e-3)) { time = 0; resting = 0; }
      posing = false;
      playing = true;
      before = 0;
      if (visible) start(frame);
      emit('play');
    };
    const pause = () => {
      begun = stopped = true;
      if (!playing) return;
      playing = false;
      wake();
      emit('pause');
    };
    const seek = (t: number, at = false) => {
      begun = stopped = true;
      posing = false;
      const was = playing;
      playing = false;
      relayoutIfSized();
      time = Math.max(0, Math.min(score ? length() : t, t));
      resting = 0;
      const now = performance.now();
      draft = !at && now - lastSeek < 90;
      lastSeek = now;
      touchUps = 2;
      clearTimeout(refine);
      if (at && roomy() && !fixed) { still = true; paint(time, true); }
      if (draft) refine = setTimeout(() => { draft = false; wake(); }, 130) as unknown as number;
      wake();
      if (was) emit('pause');
    };
    const relayoutIfSized = (must = false) => { if (roomy()) relayout(must); };
    const replay = () => {
      if (takeEnd && !opts.keepTake && !loaded) dropTake();
      time = 0;
      resting = 0;
      playing = false;
      play();
    };
    /* ---- components ---- */
    let held: Held | undefined;
    /** A signal counts from the moment it is sent, not from the next frame on. */
    const heard = () => (input.signals.length && takeEnd ? Math.max(time, input.signals[input.signals.length - 1].t + 0.01) : time);
    const now = () => (def.control ? renderer?.value?.(heard()) ?? held ?? (opts as unknown as ControlOptions).value as Held : undefined);
    /** Tell the page when a hand or a key has changed the value. */
    const report = () => {
      const v = now();
      if (v === undefined || v === held) return;
      const first = held === undefined;
      held = v;
      hands?.show(v, !first);
      if (!first && takeEnd) emit('value');
    };
    /** A value from outside the stage goes on the record like a gesture. */
    const send = (value: Held, page?: boolean) => {
      if (dead || (live() && !roomy())) return;
      begin();
      input.signals.push(page ? { t: time + 1e-4, value, page } : { t: time + 1e-4, value });
      extend();
      // Without motion the change has already happened.
      if (live() && reduced.matches) { time = takeEnd; dirty = true; }
      report();
    };
    /** At rest the picture depends on the value alone, so the record can start again from here. */
    const settleDown = () => {
      if (!free() || !takeEnd) return;
      if (live()) opts = { ...opts, value: now() };
      takeEnd = time = 0;
      input.touches = [];
      input.signals = [];
      pending.add('value');
    };
    const hands = def.control?.({ root, opts: () => opts, send, focus: () => wake() });

    const dropTake = () => {
      takeEnd = 0;
      loaded = false;
      pending.add('take'); // brings the demo pass back
      renderer?.onInput?.(0);
      wake();
    };

    /* ---- gestures become recordings ---- */
    /** First contact: the demo pass is kept up to now, the visitor owns the rest. */
    const begin = () => {
      const first = !takeEnd;
      if (first) {
        if (score && !free()) time = Math.min(time, score.hold);
        input.touches = input.touches.filter((q) => q.t < time);
      }
      input.signals = input.signals.filter((q) => q.t <= time);
      loaded = false;
      resting = 0;
      posing = false;
      takeEnd = time + (def.settle ?? 2);
      if (first) emit('take');
    };
    const extend = () => {
      renderer?.onInput?.(time);
      if (!playing) { playing = true; before = 0; begun = true; stopped = false; emit('play'); }
      wake();
    };
    const off: (() => void)[] = [];
    const listen = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => {
      root.addEventListener(type, fn, o);
      off.push(() => root.removeEventListener(type, fn, o));
    };
    if (def.interactive && opts.interactive) {
      const touch = def.touch ?? 'pan-y';
      root.style.touchAction = touch;
      let finger = -1;
      let fresh: { playing: boolean; time: number } | null = null; // how things were before this finger began a take
      let maybe: { e: PointerEvent; timer: number } | null = null; // a touch that may still turn out to be a scroll
      const spot = (e: PointerEvent) => {
        const r = root.getBoundingClientRect();
        return r.width ? { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height } : null;
      };
      const record = (e: PointerEvent, down: boolean, over: boolean) => {
        const at = spot(e);
        if (!at || !renderer || !opts.interactive || (opts as unknown as ControlOptions).disabled) return;
        begin();
        // When frames come slowly the clock may stand between press and release: both must stay on the record.
        const last = input.touches[input.touches.length - 1];
        const t = !down && last?.down && last.t >= time ? last.t + 0.03 : time + 1e-4;
        input.record({ t, ...at, down, over });
        extend();
      };
      let since = 0;
      let lift = 0;
      const press = (e: PointerEvent) => {
        maybe = null;
        clearTimeout(lift);
        finger = e.pointerId;
        since = performance.now();
        fresh = takeEnd ? null : { playing, time };
        try { root.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
        if (live()) hands?.take();
        record(e, true, true);
      };
      const drop = () => { if (maybe) clearTimeout(maybe.timer); maybe = null; };
      listen('pointerdown', (e) => {
        const at = spot(e);
        if (e.button || finger >= 0 || !at || !renderer || (renderer.grab && !renderer.grab(at.x, at.y))) return;
        if (e.pointerType === 'mouse' || touch === 'none') return press(e);
        drop();
        maybe = { e, timer: setTimeout(() => press(e), 160) as unknown as number };
      });
      listen('pointermove', (e) => {
        if (maybe && maybe.e.pointerId === e.pointerId) {
          const dx = Math.abs(e.clientX - maybe.e.clientX);
          const dy = Math.abs(e.clientY - maybe.e.clientY);
          if (Math.max(dx, dy) < 5) return;
          const scrolls = touch === 'pan-y' ? dy > dx : dx > dy;
          const from = maybe.e;
          drop();
          if (!scrolls) press(from);
        }
        if (finger === e.pointerId) record(e, true, true);
        else if (finger < 0 && def.interactive === 'hover' && e.pointerType === 'mouse') record(e, false, true);
      });
      listen('pointerup', (e) => {
        if (maybe && maybe.e.pointerId === e.pointerId) { const from = maybe.e; drop(); press(from); } // a tap
        if (finger !== e.pointerId) return;
        finger = -1;
        // A tap can be over before the next frame: stretch it, or nobody would ever see it on the record.
        const up = () => record(e, false, e.pointerType === 'mouse');
        const short = 60 - (performance.now() - since);
        clearTimeout(lift);
        if (short > 0) lift = setTimeout(up, short) as unknown as number;
        else up();
      });
      off.push(() => clearTimeout(lift));
      if (def.control) listen('mousedown', (e) => { if (live()) e.preventDefault(); }); // or the click would take the focus away again
      listen('pointercancel', (e) => {
        drop();
        if (finger !== e.pointerId) return;
        finger = -1;
        if (!fresh) return record(e, false, false);
        // The browser took the finger away to scroll the page: as if it had never touched the piece.
        dropTake();
        time = fresh.time;
        if (!fresh.playing) pause();
      });
      off.push(drop);
      if (def.interactive === 'hover') listen('pointerleave', (e) => { if (finger < 0 && takeEnd && e.pointerType === 'mouse') record(e, false, false); });
    }
    listen('pointerenter', (e) => { if (opts.trigger === 'hover' && e.pointerType === 'mouse' && !playing && !reduced.matches) replay(); });
    listen('click', () => { if (opts.trigger === 'click' || (opts.trigger === 'hover' && matchMedia('(hover: none)').matches)) replay(); });

    /* ---- the outside world ---- */
    // A transition waits on its first picture; for someone who wants no motion it has already happened.
    const poster = () => (free() ? time : (score ? score.hold : 0) * (pair ? Number(opts.trigger === 'visible') : def.poster ?? 1));
    const pose = () => { time = poster(); posing = true; wake(); };
    const wantStart = () => {
      if (begun || !visible || !roomy()) return;
      relayout();
      if (free() || reduced.matches || opts.trigger !== 'visible') return pose();
      // Do not start on a fallback font: give web fonts a moment.
      begun = true;
      const go = () => { if (!dead && !playing && !stopped && opts.trigger === 'visible' && (posing || time === 0)) play(); };
      if (fonts.length) void within(patience, ...fonts).then(go);
      else go();
    };
    const paper = def.scroll?.({ root, opts: () => opts as unknown as ScrollOptions, moved(to) {
      if (!scrolled() || to === share) return;
      share = to;
      draft = true;
      clearTimeout(refine);
      refine = setTimeout(() => { draft = false; wake(); }, 130) as unknown as number;
      wake();
    } });
    const sizes = new ResizeObserver(() => {
      if (fixed || !measure()) return;
      mark('size');
      wantStart();
    });
    function measure() {
      const w = root.clientWidth;
      // The container gives no height of its own (min-height does not count): take one from the width.
      if (w >= 24 && root.clientHeight < 24) root.style.aspectRatio = String(1 / (def.ratio ?? 0.5625));
      const h = root.clientHeight;
      if (w === width && h === height) return false;
      width = w;
      height = h;
      if (roomy()) { sized.forEach((fn) => fn()); sized.length = 0; }
      return true;
    }
    const sized: (() => void)[] = [];
    let warned = false;
    const near = new IntersectionObserver((list) => { if (list[list.length - 1].isIntersecting) { near.disconnect(); void boot(); } }, { rootMargin: '600px' });
    const seen = new IntersectionObserver((list) => {
      visible = list[list.length - 1].isIntersecting;
      if (visible && !roomy() && !warned) {
        warned = true;
        console.warn(`overshoot: ${def.id} has no room (${root.clientWidth}×${root.clientHeight} px). Give its container a width and a height.`, el);
      }
      if (!visible) return sleep();
      before = 0;
      wake();
      wantStart();
    }, { rootMargin: '64px' });
    measure();
    sizes.observe(root);
    seen.observe(root);
    near.observe(root);

    let booting: Promise<void> | null = null;
    const boot = () => (booting ??= (async () => {
      if (!roomy()) await new Promise<void>((r) => sized.push(r));
      if (dead) return;
      if (!renderer && !failed) mount();
      for (let i = 0; i < 1200 && !dead && !failed && busy(); i++) await new Promise((f) => setTimeout(f, 12));
      if (dead) return;
      relayout(true);
      // The list may grow while waiting: new text can need another slice of the font.
      const all = async () => { for (let i = 0; i < fonts.length; i++) await fonts[i]; };
      await within(patience, all());
      if (dead) return;
      if (!begun && (free() || opts.trigger !== 'visible' || reduced.matches)) { time = poster(); posing = true; }
      if (!fixed) paint(time);
      if (!proven && watch) await within(3000, new Promise<void>((f) => proofs.push(f)));
      if (dead) return;
      if (!fixed && !playing) { still = true; paint(time); }
      emit('ready');
    })());
    let queue: Promise<unknown> = Promise.resolve();

    const piece: Piece<P> = {
      el,
      root,
      get duration() { relayoutIfSized(true); return length(); },
      get time() { return time; },
      get playing() { return playing; },
      get taken() { return takeEnd > 0; },
      get score() { relayoutIfSized(true); return score ?? def.score(opts, 1); },
      get units() { return units; },
      get options() { return { ...opts, score: edit } as Piece<P>['options']; },
      input,
      get value() { return now(); },
      get rate() { return rate; },
      set rate(r) { rate = Math.max(0, r); },
      play,
      pause,
      replay,
      seek,
      get ready() { return boot(); },
      get failed() { return failed; },
      get why() { return why; },
      retry() { clearTimeout(again); tries = 0; falls = 0; retry(); },
      set(next) {
        const { score: s, ...rest } = next;
        if ('score' in next) { edit = s; pending.add('score'); }
        const entries = Object.entries(tidy(rest));
        // The page sets a value: the component goes there by its own means, as if a key had asked for it.
        const asked = live() && renderer && hands && !next.live ? entries.find(([k]) => k === 'value') : undefined;
        if (asked) entries.splice(entries.indexOf(asked), 1);
        // Anything else rebuilds the component where it stands.
        if (entries.some(([k, v]) => opts[k as keyof O] !== v && !clockOnly.has(k))) settleDown();
        const wound = 'scroll' in next || 'screens' in next;
        for (const [k, v] of entries) {
          if (opts[k as keyof O] === v) continue;
          opts = { ...opts, [k]: v };
          if (clockOnly.has(k)) { emit('change'); continue; }
          pending.add(k);
        }
        if (wound) { paper?.update(); time = 0; takeEnd = 0; }
        if ('trigger' in next) wantStart();
        if (pending.size) {
          relayoutIfSized();
          pending.size || (dirty = true);
          time = Math.min(time, score ? length() : time);
          if (posing) time = poster();
          wake();
        }
        // After the other options: a new range must be in force before the value is held against it.
        if (asked) {
          const v = hands!.clean(asked[1] as Held);
          if (v !== now()) { held = v; hands!.show(v, false); send(v, true); }
        }
        if (live() && !playing && renderer?.running?.(time)) { begin(); extend(); }
      },
      clearTake() {
        if (!takeEnd) return;
        dropTake();
        replay();
      },
      loadTake(touches) {
        if (!touches.length) return;
        input.touches = touches.slice();
        takeEnd = input.last + (def.settle ?? 2);
        loaded = true;
        renderer?.onInput?.(0);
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
        paint(t, true);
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
      capture(o, each) {
        const run = async () => {
        await boot();
        if (dead) return;
        const hold = el.style.minHeight;
        el.style.minHeight = `${el.offsetHeight}px`; // the stage leaves the flow for a while
        const css = root.style.cssText;
        const [w, h] = [width, height];
        fixed = { width: o.width, height: o.height, scale: o.scale ?? 1 };
        width = o.width;
        height = o.height;
        root.style.cssText = `position:absolute;left:0;top:0;width:${width}px;height:${height}px;overflow:hidden;visibility:hidden;`;
        const was = still;
        still = !o.draft;
        pending.add('size');
        try {
          relayout();
          await within(patience, ...fonts);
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
          el.style.minHeight = hold;
          width = w;
          height = h;
          measure();
          mark('size');
        }
        };
        // One at a time: two exports would fight over the same stage.
        const job = queue.then(run);
        queue = job.catch(() => {});
        return job;
      },
      destroy() {
        if (dead) return;
        dead = true;
        clearTimeout(refine);
        clearTimeout(again);
        sleep();
        canvases.length = 0;
        off.forEach((fn) => fn());
        sizes.disconnect();
        seen.disconnect();
        near.disconnect();
        document.fonts?.removeEventListener('loadingdone', lateFont);
        listeners.clear();
        hands?.dispose();
        paper?.dispose();
        renderer?.dispose?.();
        root.remove();
      },
    };
    return piece;
  };
  return Object.assign(create, { def });
}

/* ================================================================================== core/media */

/**
 * Pictures from outside. A transition is given two of them, and gets each back as a plate: a canvas of
 * exactly the stage's size, already cropped to fill it. One texture upload, and 0..1 is the whole stage.
 */
type Picture = HTMLImageElement | HTMLCanvasElement | HTMLVideoElement | ImageBitmap | OffscreenCanvas;
/** The address of an image or a film, something already loaded, or a name given to provide(). Empty: a plain card. */
type Media = string | Picture;
/** Paints a picture at the size it is needed in, so it can be composed for a wide or a tall stage. */
type Scene = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

interface Plate {
  readonly canvas: HTMLCanvasElement;
  /** Goes up whenever the picture changed: upload it again. */
  readonly version: number;
}
/** Handed to define() by pieces that show pictures; the others do not carry this file along. */
type MediaKit = (changed: () => void) => Plates;
interface Plates {
  /** The plate for one option. `wait` is set while something is still on its way. */
  get(key: string, src: Media, width: number, height: number, scale: number): Plate & { wait?: Promise<unknown> };
  /** The whole transition without a graphics card: one picture slides away from the other. */
  standin(ctx: CanvasRenderingContext2D, from: HTMLCanvasElement, to: HTMLCanvasElement, w: number, h: number, share: number): void;
}

interface Known { paint: Scene; /** Fetches what the scene is made of; asked once, when it is first shown. */ fetch?: () => Promise<unknown>; wait?: Promise<unknown>; here: boolean }
const scenes = new Map<string, Known>();

type Loaded = { el: HTMLImageElement | HTMLVideoElement; state: 'loading' | 'here' | 'broken'; wait: Promise<void> };
const loads = new Map<string, Loaded>();
const isFilm = (src: string) => /\.(mp4|webm|mov|m4v)([?#]|$)|#video$/i.test(src);

function load(src: string): Loaded {
  const known = loads.get(src);
  if (known) return known;
  const el = isFilm(src) ? document.createElement('video') : new Image();
  // Without this a picture from another address could be shown but never drawn by the graphics card.
  if (!/^(blob|data):/.test(src)) el.crossOrigin = 'anonymous';
  const entry: Loaded = { el, state: 'loading', wait: Promise.resolve() };
  entry.wait = new Promise<void>((done) => {
    const end = (state: Loaded['state']) => () => {
      if (entry.state === 'loading') entry.state = state;
      if (state === 'broken') console.warn(`overshoot: cannot use the picture "${src.slice(0, 120)}". Check the address; a picture from another site needs its permission (CORS).`);
      done();
    };
    el.addEventListener(el instanceof HTMLImageElement ? 'load' : 'loadeddata', end('here'), { once: true });
    el.addEventListener('error', end('broken'), { once: true });
  });
  if (el instanceof HTMLVideoElement) {
    el.muted = el.loop = el.playsInline = el.autoplay = true;
    el.preload = 'auto';
  }
  el.src = src.replace(/#video$/, '');
  if (el instanceof HTMLVideoElement) el.play().catch(() => { /* not allowed to play by itself: its first frame will do */ });
  loads.set(src, entry);
  return entry;
}

/** What is shown until there is a picture: a poster with one letter, light or dark. */
function card(ctx: CanvasRenderingContext2D, w: number, h: number, second: boolean) {
  const s = Math.min(w, h);
  ctx.fillStyle = second ? '#f4f4f2' : '#0a0a0a';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = second ? '#0a0a0a' : '#f4f4f2';
  ctx.font = `900 ${s * 1.18}px "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(second ? 'B' : 'A', w * (second ? 0.62 : 0.38), h / 2 + s * 0.42);
}

const sizeOf = (p: Picture): [number, number] => (p instanceof HTMLImageElement ? [p.naturalWidth, p.naturalHeight] : p instanceof HTMLVideoElement ? [p.videoWidth, p.videoHeight] : [p.width, p.height]);
const usable = (p: Picture) => (p instanceof HTMLImageElement ? p.complete && p.naturalWidth > 0 : p instanceof HTMLVideoElement ? p.readyState >= 2 : p.width > 0);

const mediaKit: MediaKit = (changed) => {
  type Kept = { canvas: HTMLCanvasElement; version: number; sign: string; src: Media | null; wait?: Promise<unknown> };
  const kept = new Map<string, Kept>();
  return {
    get(key, src, width, height, scale) {
      let k = kept.get(key);
      if (!k) kept.set(key, (k = { canvas: document.createElement('canvas'), version: 0, sign: '', src: null }));
      k.wait = undefined;
      const scene = typeof src === 'string' ? scenes.get(src) : undefined;
      let picture: Picture | null = typeof src === 'string' ? null : src;
      if (typeof src === 'string' && src && !scene) {
        const got = load(src);
        if (got.state === 'here') picture = got.el;
        else if (got.state === 'loading') k.wait = got.wait;
      } else if (scene && !scene.here) {
        scene.wait ??= scene.fetch!().then(() => {}, (e) => console.warn(`overshoot: ${String(src)} is not complete`, e)).then(() => { scene.here = true; });
        k.wait = scene.wait;
      } else if (picture && !usable(picture)) {
        const el = picture as HTMLImageElement | HTMLVideoElement;
        k.wait = new Promise<void>((r) => { for (const e of ['load', 'loadeddata', 'error']) el.addEventListener(e, () => r(), { once: true }); });
        picture = null;
      }
      const [w, h] = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
      const when = picture instanceof HTMLVideoElement ? picture.currentTime : 0;
      const sign = `${w}x${h} ${picture || scene?.here ? 1 : 0} ${when}`;
      if (sign === k.sign && src === k.src) return k;
      if (k.wait) void k.wait.then(changed);
      k.sign = sign;
      k.src = src;
      k.canvas.width = w;
      k.canvas.height = h;
      const ctx = k.canvas.getContext('2d')!;
      if (picture) {
        const [pw, ph] = sizeOf(picture);
        const fill = Math.max(w / pw, h / ph);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(picture, (w - pw * fill) / 2, (h - ph * fill) / 2, pw * fill, ph * fill);
      } else {
        ctx.scale(scale, scale);
        if (scene?.here) scene.paint(ctx, width, height);
        else card(ctx, width, height, key === 'to');
      }
      k.version++;
      return k;
    },
    standin(ctx, from, to, w, h, share) {
      ctx.drawImage(to, 0, 0, w, h);
      if (share >= 1) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w * (1 - share), h);
      ctx.clip();
      ctx.drawImage(from, -w * share * 0.35, 0, w, h);
      ctx.restore();
    },
  };
};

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
  /** Programs nobody has asked about yet: the browser may still be compiling them on other threads. */
  private waiting = new Set<WebGLProgram>();
  private parallel: { COMPLETION_STATUS_KHR: number } | null;

  readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, opts: WebGLContextAttributes = {}) {
    this.canvas = canvas;
    let why = '';
    const hear = (e: Event) => { why = (e as WebGLContextEvent).statusMessage; };
    canvas.addEventListener('webglcontextcreationerror', hear);
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, ...opts });
    canvas.removeEventListener('webglcontextcreationerror', hear);
    if (!gl) throw new Error(why || 'WebGL2 is not available');
    this.gl = gl;
    this.parallel = gl.getExtension('KHR_parallel_shader_compile');
    backends.set(canvas, {
      busy: () => !gl.isContextLost() && [...this.waiting].some((p) => !gl.getProgramParameter(p, this.parallel!.COMPLETION_STATUS_KHR)),
      lost: () => gl.isContextLost(),
      fault: () => {
        const e = gl.getError();
        if (!e || e === gl.CONTEXT_LOST_WEBGL) return '';
        while (gl.getError() && !gl.isContextLost());
        return { 1280: 'INVALID_ENUM', 1281: 'INVALID_VALUE', 1282: 'INVALID_OPERATION', 1285: 'OUT_OF_MEMORY', 1286: 'INVALID_FRAMEBUFFER' }[e] ?? `error ${e}`;
      },
      mark: () => {
        const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        return () => {
          if (!f || gl.isContextLost()) return true;
          if (gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
          gl.deleteSync(f);
          return true;
        };
      },
    });
    this.half = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    gl.getExtension('OES_texture_float_linear');
  }

  program(vert: string, frag: string): Program {
    const { gl } = this;
    const p = gl.createProgram()!;
    const shaders = ([[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]] as const).map(([type, src]) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src.trim());
      gl.compileShader(s);
      gl.attachShader(p, s);
      return s;
    });
    gl.linkProgram(p);
    if (this.parallel) this.waiting.add(p);
    this.trash.push(() => gl.deleteProgram(p));
    type Slot = { loc: WebGLUniformLocation; type: number; size: number; unit: number };
    let slots: Map<string, Slot> | null = null;
    /** Asking how it went makes the browser wait for the compiler, so nobody asks before the first use. */
    const settle = () => {
      const out = new Map<string, Slot>();
      this.waiting.delete(p);
      if (gl.isContextLost()) return out;
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
        const said = shaders.map((s) => (gl.getShaderParameter(s, gl.COMPILE_STATUS) ? '' : gl.getShaderInfoLog(s))).join('') || gl.getProgramInfoLog(p) || '';
        if (!gl.isContextLost()) throw new Error(said.trim() ? `shader: ${said.trim().slice(0, 600)}` : 'the driver would not link, and gave no reason'); // no reason: it was on its way down
        return out;
      }
      shaders.forEach((s) => gl.deleteShader(s));
      let unit = 0;
      const n = (gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) as number) || 0;
      for (let i = 0; i < n; i++) {
        const u = gl.getActiveUniform(p, i);
        const loc = u && gl.getUniformLocation(p, u.name);
        if (!loc) continue;
        const isTex = u.type === gl.SAMPLER_2D || u.type === gl.SAMPLER_2D_ARRAY;
        out.set(u.name.replace(/\[0\]$/, ''), { loc, type: u.type, size: u.size, unit: isTex ? unit++ : -1 });
      }
      return (slots = out);
    };
    return {
      use: (uniforms = {}) => {
        const known = slots ?? settle();
        gl.useProgram(p);
        for (const name in uniforms) {
          const s = known.get(name);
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

/* =========================================================================== pieces/burn/paint */

/** Smooth noise that repeats: r and g are soft clouds, b is finer, a is grain. */
const burnNoiseFrag = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
float h(vec2 p, float s) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + s * 0.137); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n(vec2 p, float k, float s) {
  p *= k; vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(h(mod(i, k), s), h(mod(i + vec2(1.0, 0.0), k), s), f.x), mix(h(mod(i + vec2(0.0, 1.0), k), s), h(mod(i + vec2(1.0, 1.0), k), s), f.x), f.y);
}
float cloud(float k, float s) { return n(uv, k, s) * 0.5 + n(uv, k * 2.0, s + 1.0) * 0.27 + n(uv, k * 4.0, s + 2.0) * 0.15 + n(uv, k * 8.0, s + 3.0) * 0.08; }
void main() { o = vec4(cloud(4.0, 1.0), cloud(5.0, 11.0), cloud(24.0, 21.0), n(uv, 256.0, 31.0)); }`;

/**
 * Blisters. Every pixel learns which one it belongs to: the way to its middle (in stage heights), how far the
 * wall is (0 at the wall, about 1 in the middle) and a number of its own.
 */
const burnCellFrag = `#version 300 es
precision highp float; in vec2 uv; uniform float size, seed, aspect; out vec4 o;
vec3 h(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973) + seed * 0.0917); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
void main() {
  vec2 p = vec2(uv.x * aspect, uv.y) / size;
  p += 0.2 * vec2(sin(p.y * 1.7 + seed), sin(p.x * 1.3 + seed * 2.0)) + 0.045 * vec2(sin(p.y * 7.1 + p.x * 3.0), sin(p.x * 6.3 - p.y * 4.0));
  vec2 i = floor(p), f = p - i, near = vec2(0.0), cell = vec2(0.0);
  float best = 1e3, id = 0.0, wall = 1e3, w0 = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)); vec3 r = h(i + g);
    vec2 d = g + 0.08 + 0.84 * r.xy - f; float w = r.z * r.z * 0.34, k = dot(d, d) - w;
    if (k < best) { best = k; near = d; cell = g; id = r.z; w0 = w; }
  }
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 g = cell + vec2(float(x), float(y)); if (x == 0 && y == 0) continue;
    vec3 r = h(i + g); vec2 d = g + 0.08 + 0.84 * r.xy - f; vec2 a = d - near; float l = length(a);
    float k = dot(d, d) - r.z * r.z * 0.34;
    float e = (k - best) / (2.0 * max(l, 0.05)), m = max(0.24 - abs(wall - e), 0.0) / 0.24; // round corners: soap, not crystal
    wall = min(wall, e) - m * m * 0.06;
  }
  o = vec4(near * size, clamp(wall * 2.0, 0.0, 1.0), id);
}`;

/** The coarse grid of arrival times made smooth, together with its slope: r = time, gb = slope per stage height. */
const burnLevelFrag = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; uniform vec2 cells; uniform float unit; out vec4 o;
void main() {
  vec2 p = uv * cells - 0.5, i = floor(p), f = p - i;
  vec4 wx = vec4(pow(1.0 - f.x, 3.0), 3.0 * f.x * f.x * f.x - 6.0 * f.x * f.x + 4.0, 0.0, f.x * f.x * f.x) / 6.0; wx.z = 1.0 - wx.x - wx.y - wx.w;
  vec4 wy = vec4(pow(1.0 - f.y, 3.0), 3.0 * f.y * f.y * f.y - 6.0 * f.y * f.y + 4.0, 0.0, f.y * f.y * f.y) / 6.0; wy.z = 1.0 - wy.x - wy.y - wy.w;
  vec4 sx = vec4(-0.5 * (1.0 - f.x) * (1.0 - f.x), 1.5 * f.x * f.x - 2.0 * f.x, 0.0, 0.5 * f.x * f.x); sx.z = -sx.x - sx.y - sx.w;
  vec4 sy = vec4(-0.5 * (1.0 - f.y) * (1.0 - f.y), 1.5 * f.y * f.y - 2.0 * f.y, 0.0, 0.5 * f.y * f.y); sy.z = -sy.x - sy.y - sy.w;
  vec3 s = vec3(0.0);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    vec2 q = clamp(i + vec2(float(x), float(y)) - 1.0, vec2(0.0), cells - 1.0);
    float v = texelFetch(src, ivec2(q), 0).r;
    s += v * vec3(wx[x] * wy[y], sx[x] * wy[y], wx[x] * sy[y]);
  }
  o = vec4(s.x, s.yz / unit, 1.0);
}`;

/** Where a point of the screen lies on the strip, and what the strip holds beside the pictures. */
const burnStripKit = `
uniform sampler2D sheet, noise;
uniform vec4 view;    // strip position in frames, zoom, sideways, tilt
uniform float aspect, edge, scratch, clock;
uniform vec2 px;
uniform vec3 lamp;
const float PITCH = 1.055;
vec2 onStrip(vec2 uv) { // x: 0..1 across the picture, y: stage heights along the strip
  vec2 q = vec2((uv.x - 0.5) * aspect, 0.5 - uv.y);
  float c = cos(view.w), s = sin(view.w);
  q = vec2(q.x * c - q.y * s, q.x * s + q.y * c) / view.y;
  return vec2(q.x / aspect + 0.5 + view.z, q.y + 0.5 + view.x * PITCH);
}
/* The bare lamp on the screen: more than white in the middle, its own colour towards the corners. */
vec3 bulb(vec2 uv) {
  vec2 m = (uv - 0.5) * vec2(min(aspect, 1.5), 1.0);
  return mix(vec3(1.9), lamp * 1.02, smoothstep(0.2, 1.25, length(m)));
}
/* The black border with its holes. a = 1 where there is border. */
vec4 border(vec2 p, float soft, vec2 uv) {
  float l = -p.x, r = p.x - 1.0;
  float side = max(l, r);
  if (side < 0.0) return vec4(0.0);
  float x = r > 0.0 ? 0.5 + 0.5 * r / edge : 0.5 * (1.0 - l / edge);
  float y = p.y / PITCH;
  // Past the edge of the strip nothing stops the light.
  float past = smoothstep(1.0, 1.0 + max(0.012, 2.4 / (px.x * edge)) / view.y + soft * 0.3, side / edge);
  past *= past; // the lamp is brighter than white: in equal parts it would eat the soft edge
  vec3 t = textureLod(sheet, vec2(x, y), max(soft * 5.0, -log2(view.y))).rgb;
  return vec4(mix((t * t * 3.0 + 0.004) * lamp, bulb(uv), past), 1.0);
}
/* Long scratches: light where the emulsion is gone, dark where dirt is caught. */
float lines(vec2 p) {
  float n = textureLod(noise, vec2(p.x * 0.83 + 0.11, p.y * 0.012), 0.0).a;
  float m = textureLod(noise, vec2(p.x * 1.31 + 0.47, p.y * 0.02 + 0.3), 0.0).a;
  return smoothstep(0.93, 1.0, n) - 0.6 * smoothstep(0.95, 1.0, m);
}
`;

/** One picture, jammed in front of the lamp. */
const burnFilmFrag = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D pic, level, big, small;
uniform float reach, focus, flick, on, fine, held;
uniform vec3 amber;
uniform int taps;
${glslKit}${burnStripKit}
vec3 soft(vec2 p, float r) {
  if (r < 0.0004) return toLinear(textureLod(pic, p, 0.0).rgb);
  float n = float(taps), lod = max(0.0, log2(r * px.y * 3.4 / sqrt(n)));
  vec3 s = toLinear(textureLod(pic, p, lod).rgb);
  for (int i = 0; i < 24; i++) {
    if (i >= taps) break;
    float a = float(i) * 2.39996 + 0.4, k = sqrt((float(i) + 0.7) / n) * r;
    s += toLinear(textureLod(pic, p + vec2(cos(a) / aspect, sin(a)) * k, lod).rgb);
  }
  return s / (n + 1.0);
}
void main() {
  vec2 p = onStrip(uv);
  vec4 rim = border(p, focus * 0.1, uv);
  float at = p.y / PITCH + (PITCH - 1.0) * 0.5 / PITCH;
  float frame = floor(at);
  vec2 q = vec2(p.x, p.y - frame * PITCH); // inside this frame
  /* The lamp heats what stands in the gate: a little of the next frame too, if the strip slipped. */
  vec2 b = vec2(p.x, p.y - held * PITCH);
  vec4 lv = textureLod(level, b, 0.0);
  float s = reach - lv.r;
  vec2 out1 = lv.gb / max(length(lv.gb), 0.3);          // away from the fire
  float warm = smoothstep(-0.5, -0.02, s);
  vec4 fog = textureLod(noise, b * vec2(aspect, 1.0) * 0.6 + vec2(0.0, clock * 0.05), 0.0);

  /* The heated film sags: it buckles in slow waves and is pulled away from every opening. */
  vec2 sag = (fog.rg - 0.5) * 0.09 * warm * warm + out1 * -0.05 * warm * warm;
  vec2 g = b + sag * vec2(1.0 / aspect, 1.0);

  /* Blisters: round while they are alone, walls against each other once they are crowded. */
  float inA = 0.0, inB = 0.0, onA = 0.0, onB = 0.0, thin = 0.0, e = -1.0;
  vec2 n = vec2(0.0);
  if (s > -0.6) {
    vec4 A = textureLod(big, g, 0.0), B = textureLod(small, g, 0.0);
    float sA = reach - textureLod(level, g + vec2(A.x / aspect, A.y) * 0.8, 0.0).r + (A.a - 0.5) * 0.1;
    float sB = reach - textureLod(level, g + vec2(B.x / aspect, B.y), 0.0).r + (B.a - 0.5) * 0.08;
    float upA = smoothstep(-0.3, -0.06, sA), upB = smoothstep(-0.17, -0.03, sB);
    vec2 toA = A.xy / fine, toB = B.xy / (fine * 0.3);
    inA = min(A.b * 1.2, (upA * 0.95 - length(toA)) * 2.2); inB = min(B.b * 1.2, (upB - length(toB)) * 2.2);
    float domeA = clamp(inA, 0.0, 1.0), domeB = clamp(inB, 0.0, 1.0);
    onA = smoothstep(0.0, 0.05, inA) * upA; onB = smoothstep(0.0, 0.12, inB) * upB;
    n = toA * (domeA - 1.0) * onA * 1.5 + toB * (domeB - 1.0) * onB * 0.7;
    thin = onA * domeA * 0.55 + onB * domeB * 0.3;
    // Openings start in the middle of a blister, where it is thinnest; the walls go last.
    e = mix(s, sA, smoothstep(0.0, 0.4, A.b)) + 0.11 * (A.b - 0.62) + 0.045 * (B.b - 0.6) + (fog.b - 0.5) * 0.05;
  }
  // The edge is as wide as a pixel is here, never less: on a small canvas a fixed width would step.
  float w = clamp(fwidth(e) * (0.75 + 0.7 * focus), (length(lv.gb) + 0.22 / fine) / (px.y * view.y) * 0.5, 0.12);
  if (rim.a > 0.0) { o = vec4(rim.rgb * flick, 1.0); return; }
  float open = smoothstep(-w, w, e);
  open *= open; // the lamp outshines the film: equal parts would look like all lamp, and step

  /* The bare lamp, with a little smoke in front of it. */
  float smoke = textureLod(noise, b * vec2(aspect, 0.7) * 0.3 + vec2(fog.g * 0.1, clock * 0.22), 2.0).r;
  vec3 bare = bulb(uv) * (1.0 - 0.3 * smoothstep(0.35, 0.8, smoke));
  if (open >= 1.0) { o = vec4(bare * flick, 1.0); return; }

  /* What the lens throws on the screen: the picture, bent by every blister, softer the hotter it is. */
  vec2 seen = q + g - b + n * fine * vec2(1.0 / aspect, 1.0) * 1.1;
  float line = on > 0.0 ? smoothstep(0.0, 0.004 + focus * 0.02, min(seen.y, 1.0 - seen.y)) : 1.0;
  vec3 c = soft(seen, focus * (0.006 + 0.022 * warm));
  c *= line;
  float bright = dot(c, vec3(0.2126, 0.7152, 0.0722));

  /* Emulsion: dyes go first, then the gelatine browns, then it is char. */
  float cook = smoothstep(-0.27, -0.05, s + (fog.b - 0.5) * 0.05 + (fog.r - 0.5) * 0.2);
  vec3 melted = amber * (0.10 + 0.75 * bright + 0.55 * thin);
  c = mix(c, melted, smoothstep(0.25, 0.85, cook));
  float dens = cook * (1.2 + 2.6 * cook) * (1.0 - 0.6 * thin);
  c *= exp(-dens * (1.0 - mix(vec3(0.97, 0.86, 0.62), sqrt(amber) * 0.9, smoothstep(0.1, 0.6, cook)))); // straw, amber, brown
  // The walls of a blister bend the light out of the lens: dark ring, and a bright crescent on the far side.
  float wallA = onA * (1.0 - smoothstep(0.0, 0.34, inA)), wallB = onB * (1.0 - smoothstep(0.0, 0.5, inB));
  c *= 1.0 - 0.8 * wallA - 0.6 * wallB * (1.0 - wallA);
  float cres = pow(max(0.0, dot(n, -out1) * 1.1 + 0.05), 3.0);
  c += lamp * mix(vec3(1.0), amber, 0.5) * cres * 2.2 * (onA + onB * 0.5) * (1.0 - 0.5 * cook);

  float chr = smoothstep(-0.13 - w, -0.02, e);
  c *= 1.0 - 0.97 * chr;
  // The very edge is thin enough to glow through.
  float ember = smoothstep(-0.02 - w, -0.004, e) * (1.0 - open);
  c += amber * lamp * ember * 1.3;
  c = mix(c, c * (1.0 + 0.22 * warm), 1.0 - cook);

  c += lamp * lines(p) * scratch * on * 0.35 * (0.2 + bright) * (1.0 - open);
  c = mix(max(c, 0.0), bare, open);
  o = vec4(c * flick, 1.0);
}`;

/** The strip on the move: leader, frame lines, holes, pictures, smeared along the strip while the shutter is open. */
const burnRunFrag = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D one, two, word;
uniform float smear, focus, flick, on, burnt, cue, held;
uniform int taps;
uniform vec3 mark, char1;
${glslKit}${burnStripKit}
/* A line as thick as 2a, already smeared by 2s: what is left between two samples of the exposure. */
float drawn(float d, float a, float s) {
  float lo = min(a, s), hi = max(a, s);
  return clamp((a + s - abs(d)) / (2.0 * lo), 0.0, 1.0) * min(1.0, a / hi);
}
vec3 at(vec2 p, float lod, float gap) {
  vec4 rim = border(p, focus * 0.1, uv);
  if (rim.a > 0.0) return rim.rgb;
  float f = floor(p.y / PITCH + (PITCH - 1.0) * 0.5 / PITCH);
  vec2 q = vec2(p.x, p.y - f * PITCH);
  float line = on > 0.0 ? smoothstep(-0.001, 0.004, min(q.y, 1.0 - q.y)) : 1.0;
  vec3 c;
  vec2 m = (q - 0.5) * vec2(aspect, 1.0);
  if (burnt > 0.5) { // what the gate has left of the burnt piece: a charred fringe
    vec4 n = textureLod(noise, p * vec2(aspect, 1.0) * 0.8, 0.0);
    float d = min(min(p.x, 1.0 - p.x) * aspect, held * PITCH + 1.0 - p.y) + 0.10 * (n.b - 0.56) + 0.06 * (n.r - 0.5);
    float hole = smoothstep(0.0, 0.006, d);
    vec3 bare = bulb(uv);
    if (d > 0.006) return bare;
    if (d > -0.05) return bare * hole + (1.0 - hole) * char1 * smoothstep(-0.012, 0.0, d);
  }
  if (f < 0.5) c = toLinear(textureLod(one, q, lod).rgb);
  else if (f > 4.5) c = toLinear(textureLod(two, q, lod).rgb);
  else if (f < 1.5) c = lamp * 1.5 * (0.55 + 0.5 * textureLod(noise, q * 0.7, 0.0).g);
  else if (f > 2.5 && f < 3.5) c = mark * 1.25 * (1.0 - textureLod(word, q, lod * 0.6).r);
  else { // framing chart
    float r = length(m), short1 = min(aspect, 1.0);
    float thin = 0.75 / (px.y * view.y);
    float ring = drawn(r - short1 * 0.4, 0.0035, max(thin, gap * abs(m.y) / max(r, 0.01)));
    float cross1 = max(drawn(m.x, 0.0028, thin), drawn(m.y, 0.0028, max(thin, gap)));
    c = f > 3.5 ? lamp * max(ring, cross1) : vec3(0.0);
  }
  c += lamp * lines(p) * scratch * on * (0.12 + 0.3 * c);
  return max(c, 0.0) * line;
}
void main() {
  vec2 p = onStrip(uv);
  float n = float(taps), lod = max(0.0, -log2(view.y) - 0.4) + focus * 2.5 + (smear > 0.0 ? max(0.0, log2(smear * PITCH * px.y / n) * 0.7) : 0.0);
  vec3 c = vec3(0.0);
  float gap = smear * PITCH / n * 0.5;
  for (int i = 0; i < 16; i++) {
    if (i >= taps) break;
    c += at(p + vec2(0.0, ((float(i) + 0.5) / n - 0.5) * smear * PITCH), lod, gap);
  }
  c /= n;
  /* Cue mark: a hole punched in the corner of the picture. */
  if (cue > 0.0) {
    vec2 d = (vec2(p.x, fract(p.y / PITCH) * PITCH) - vec2(1.0 - 0.075 * min(1.0, 1.0 / aspect) - 0.01, 0.09)) * vec2(aspect, 1.0) / (0.026 * vec2(1.25, 1.0));
    float r = length(d) + (textureLod(noise, d * 0.03, 0.0).b - 0.5) * 0.3, w = 1.2 / (0.026 * px.y);
    c = mix(c, vec3(0.0), (1.0 - smoothstep(1.35 - w, 1.35 + w, r)) * cue);
    c = mix(c, lamp * 2.4, (1.0 - smoothstep(1.0 - w, 1.0 + w, r)) * cue);
  }
  o = vec4(c * flick, 1.0);
}`;

/** Second half of the smear: fills the gaps the first one left. */
const burnFillFrag = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; uniform vec2 dir; uniform int taps; out vec4 o;
void main() {
  vec4 s = vec4(0.0); float n = float(taps);
  for (int i = 0; i < 12; i++) { if (i >= taps) break; s += textureLod(src, uv + dir * ((float(i) + 0.5) / n - 0.5), 0.0); }
  o = s / n;
}`;

/** Light that spills: first only what is brighter than the picture may be, then ever wider. */
const burnSpillFrag = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; uniform vec2 dir; uniform float pick; out vec4 o;
void main() {
  vec3 s = vec3(0.0); float t = 0.0;
  for (int i = -4; i <= 4; i++) {
    float k = float(i), w = exp(-k * k * 0.16);
    vec3 c = textureLod(src, uv + dir * k, 0.0).rgb;
    s += w * mix(c, max(c - 0.9, 0.0), pick); t += w;
  }
  o = vec4(s / t, 1.0);
}`;

const burnOutFrag = `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src, spill1, spill2; uniform float spill; uniform vec3 tint; out vec4 o;${glslKit}
void main() {
  vec3 c = textureLod(src, uv, 0.0).rgb;
  if (spill > 0.0) c += (textureLod(spill1, uv, 0.0).rgb * 0.2 + textureLod(spill2, uv, 0.0).rgb * 0.36 * tint) * spill;
  o = vec4(min(toSrgb(c) + dither(gl_FragCoord.xy) * min(1.0, spill * 4.0), 1.0), 1.0);
}`;

/** Nothing is happening: the picture, untouched. */
const burnPlainFrag = `#version 300 es
precision highp float; uniform sampler2D src; uniform vec2 full; out vec4 o;
void main() { o = vec4(textureLod(src, vec2(gl_FragCoord.x, full.y - gl_FragCoord.y) / full, 0.0).rgb, 1.0); }`;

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
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

/* =========================================================================== pieces/burn/sheet */

/** What is on the strip beside and between the pictures, as light that gets through. One frame high, repeating. */
interface BurnSheet {
  canvas: HTMLCanvasElement;
  /** Width of one edge of the strip, in stage widths. */
  edge: number;
}
/** Height of one frame with its frame line, in stage heights. */
const BURN_PITCH = 1.055;
const SIDE = 160; // px of the sheet for one edge

/** Both edges side by side: perforations, edge print, and the sound track of a married print. */
function burnSheet(width: number, height: number): BurnSheet {
  const edge = clamp((0.15 * Math.min(width, height)) / width, 0.08, 0.17);
  const canvas = document.createElement('canvas');
  const scale = SIDE / (edge * width);
  const h = Math.round(BURN_PITCH * height * scale);
  canvas.width = SIDE * 2;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, h);
  // Four holes to a frame is 35 mm; a tall frame simply has more of them.
  const n = Math.max(4, Math.round(h / (SIDE * 1.36)));
  const pitch = h / n, w = SIDE * 0.56, tall = Math.min(pitch * 0.46, w * 0.72);
  ctx.fillStyle = '#fff';
  for (const x of [SIDE * 0.3, SIDE * 1.14]) {
    for (let i = 0; i < n; i++) {
      ctx.beginPath();
      ctx.roundRect(x, (i + 0.5) * pitch - tall / 2, w, tall, tall * 0.24);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#c9c9c9';
  ctx.font = `600 ${SIDE * 0.15}px ui-monospace, Menlo, Consolas, monospace`;
  ctx.textBaseline = 'middle';
  const print = (x: number, y: number, s: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(s, 0, 0);
    ctx.restore();
  };
  print(SIDE * 0.14, h * 0.94, 'SAFETY FILM');
  print(SIDE * 0.14, h * 0.4, '24  ▸ 24A');
  print(SIDE * 1.86, h * 0.72, 'OS 5 0 2 4');
  return { canvas, edge };
}

/** The word on the leader, as tall and as wide as the frame allows. White where the ink is. */
function burnWord(canvas: HTMLCanvasElement, width: number, height: number, said: string, font: string) {
  const k = 720 / Math.max(width, height);
  const w = (canvas.width = Math.round(width * k)), h = (canvas.height = Math.round(height * k));
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  const line = said.trim();
  if (!line) return;
  ctx.fillStyle = '#fff';
  ctx.textBaseline = 'alphabetic';
  ctx.font = fontAt(font, 200);
  ctx.letterSpacing = '-3px';
  const m = ctx.measureText(line);
  const wide = m.actualBoundingBoxLeft + m.actualBoundingBoxRight, tall = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
  if (!(wide > 0 && tall > 0)) return;
  // A word on an upright frame is turned, as on the can it came in.
  const turn = h > w * 1.1 && wide > tall * 1.2;
  const [W, H] = turn ? [h, w] : [w, h];
  const size = Math.min((W * 0.94) / wide, (H * 0.9) / tall);
  ctx.translate(w / 2, h / 2);
  if (turn) ctx.rotate(-Math.PI / 2);
  ctx.scale(size, size);
  ctx.fillText(line, m.actualBoundingBoxLeft - wide / 2, m.actualBoundingBoxAscent - tall / 2);
}

/* ============================================================================ pieces/burn/fire */

/**
 * Where the fire is going to be, and when. A front leaves the hot spot and runs through a film that is not equally
 * thick everywhere; every cell of a coarse grid gets the moment it is reached. Computed once, so any frame can ask.
 */
interface BurnGrid {
  cols: number;
  rows: number;
  /** Centre of a cell, in stage heights. */
  step: number;
  aspect: number;
  /** How willingly each cell burns; around 1. */
  speed: Float32Array;
}

const burnBump = (x: number, y: number, seed: number) => {
  const i = Math.floor(x), j = Math.floor(y), a = smooth(0, 1, x - i), b = smooth(0, 1, y - j);
  const at = (p: number, q: number) => hash(i + p, j + q, seed);
  return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
};

function burnGrid(width: number, height: number, seed: number): BurnGrid {
  const px = Math.max(width, height) / 144;
  const cols = Math.max(8, Math.ceil(width / px)), rows = Math.max(8, Math.ceil(height / px));
  const speed = new Float32Array(cols * rows);
  // Noise is measured against the short side, so a portrait burns in the same handwriting.
  const k = px / Math.min(width, height);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const u = x * k, v = y * k;
      const n = burnBump(u * 3.1, v * 3.1, seed) * 0.55 + burnBump(u * 7.3, v * 7.3, seed + 31) * 0.3 + burnBump(u * 15, v * 15, seed + 77) * 0.15;
      speed[y * cols + x] = Math.exp((n - 0.5) * 3.6);
    }
  }
  return { cols, rows, step: px / height, aspect: width / height, speed };
}

/** Times of arrival from the cells in `from` (with their head start), in stage heights of average film. `wind` hurries the front along a direction. */
function burnArrival(g: BurnGrid, from: readonly { cell: number; t: number }[], wind: readonly [number, number] = [0, 0]) {
  const { cols, rows, step, speed } = g;
  const T = new Float32Array(cols * rows).fill(1e6);
  const heap: number[] = [], due: number[] = [];
  const push = (cell: number, t: number) => {
    let i = heap.length;
    heap.push(cell); due.push(t);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (due[up] <= t) break;
      heap[i] = heap[up]; due[i] = due[up];
      i = up;
    }
    heap[i] = cell; due[i] = t;
  };
  const pop = () => {
    const cell = heap.pop()!, t = due.pop()!;
    if (!heap.length) return;
    let i = 0;
    for (;;) {
      let k = i * 2 + 1;
      if (k >= heap.length) break;
      if (k + 1 < heap.length && due[k + 1] < due[k]) k++;
      if (due[k] >= t) break;
      heap[i] = heap[k]; due[i] = due[k];
      i = k;
    }
    heap[i] = cell; due[i] = t;
  };
  for (const s of from) if (s.t < T[s.cell]) { T[s.cell] = s.t; push(s.cell, T[s.cell]); }
  while (heap.length) {
    const c = heap[0], t = due[0];
    pop();
    if (t > T[c]) continue;
    const x = c % cols, y = (c / cols) | 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy;
        if ((!dx && !dy) || X < 0 || Y < 0 || X >= cols || Y >= rows) continue;
        const n = Y * cols + X, far = dx && dy ? Math.SQRT2 : 1;
        const push1 = clamp(1 + (dx * wind[0] + dy * wind[1]) / far, 0.45, 3);
        const next = Math.fround(t + (far * step) / (speed[n] * push1)); // as the grid will remember it
        if (next < T[n]) { T[n] = next; push(n, next); }
      }
    }
  }
  return T;
}

/** The whole burn on its own: one hot spot, and a few weak places that blister open before the front gets there. 0..2. */
function burnSpread(g: BurnGrid, x: number, y: number, seed: number) {
  const { cols, rows } = g;
  const cell = (u: number, v: number) => clamp(Math.floor(v * rows), 0, rows - 1) * cols + clamp(Math.floor(u * cols), 0, cols - 1);
  const alone = burnArrival(g, [{ cell: cell(x, y), t: 0 }]);
  const rnd = stream(seed * 13 + 5);
  const from = [{ cell: cell(x, y), t: 0 }];
  const short = Math.min(1, g.aspect);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5 + rnd() * 0.16) * Math.PI * 2, r = short * (0.24 + 0.34 * rnd());
    const u = x + (Math.cos(a) * r) / g.aspect, v = y + Math.sin(a) * r;
    if (u < 0.04 || u > 0.96 || v < 0.05 || v > 0.95) continue;
    const c = cell(u, v);
    from.push({ cell: c, t: alone[c] * (0.52 + 0.3 * rnd()) });
  }
  const T = burnArrival(g, from);
  let last = 0;
  for (const t of T) last = Math.max(last, t);
  // The heat has been in the film for a while when it gives way: the first stretch goes nearly at once.
  const lag = (t: number) => (t * t) / (t + 0.22);
  return T.map((t) => (2 * lag(t / last)) / lag(1));
}

/* ==================================================================================== core/sim */

interface SimSpec<S> {
  /** Seconds per step, e.g. 1/240. */
  dt: number;
  /** Snapshot every n steps. */
  every?: number;
  init: () => S;
  /** Advance `s` in place from time t to t + dt. */
  advance: (s: S, t: number, input: InputTrack) => void;
  clone: (s: S) => S;
}
/**
 * A simulation you can scrub. Steps are a fixed length and snapshots are kept along the way, so
 * asking for any time gives the same state whether you played there, jumped there or went back.
 */
class Sim<S> {
  private readonly cfg: SimSpec<S>;
  private readonly input: InputTrack;
  private state: S;
  private step = 0;
  private saved: S[] = [];
  constructor(cfg: SimSpec<S>, input: InputTrack) {
    this.cfg = cfg;
    this.input = input;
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

/* ================================================================================= pieces/burn */

/**
 * Burn: the projector jams, the picture stands still in front of the lamp and the lamp burns through it. Then the
 * strip is dragged on and the next picture locks into the gate.
 *
 * fire.ts knows when the front reaches which place, paint.ts what heated film looks like, sheet.ts draws the
 * edges of the strip. A finger is the hot spot: heat stays where it was held.
 */
const params = {
  from: media('', '前'),
  to: media('', '後'),
  wait: num(0.9, '開始前停留', { min: 0, max: 4, unit: '秒' }),
  x: num(0.4, '熱點左右', { min: 0.1, max: 0.9, hint: '燈泡最燙的位置，從這裡燒起' }),
  y: num(0.46, '熱點上下', { min: 0.1, max: 0.9 }),
  heat: num(1, '火勢', { min: 0.5, max: 2, step: 0.05, unit: '×', hint: '燒穿整格的速度' }),
  bubble: num(0.6, '氣泡大小', { min: 0, max: 1, hint: '小 = 細密的泡沫，大 = 少數幾個大水泡' }),
  slip: num(-0.4, '卡片滑動', { min: -1.5, max: 1.5, step: 0.05, unit: '齒孔', hint: '卡住時膠卷滑開多少；正 = 往上，會切到畫面上緣的字' }),
  scratches: num(0.5, '刮痕', { min: 0, max: 1, hint: '只在機器出狀況時看得到' }),
  emulsion: color('#e8861c', '燒焦的顏色', { hint: '乳劑受熱後透出的顏色' }),
  lamp: color('#fff0d8', '燈光顏色'),
  leader: color('#f0240a', '片頭色格', { hint: '兩張圖之間的那一格' }),
  word: text('CUT', '片頭文字', { max: 12, hint: '印在色格上，換回前一張時停在這裡' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
};
type Options = Values<typeof params> & CommonOptions;

/** Frames of leader between the two pictures, and where the second one lies on the strip. */
const NEXT = 7;
const COLD = -0.62;
const GONE = 2.35;

/** The moments everything else hangs on. */
const moments = (o: Options) => {
  const jam = o.wait, open = jam + 0.72, white = open + 1.3 / o.heat, run = white - 0.16, lock = run + 0.62;
  return { jam, open, white, run, lock, hold: lock + 2.05 };
};

function score(o: Options): Score {
  const { jam, open, white, run, lock, hold } = moments(o);
  const slip = o.slip / 4, k = (white - open) / 1.3;
  const pull = hold + 0.34, red = hold + 0.8, home = hold + 1.32, end = hold + 1.74;
  return {
    tracks: {
      strip: { label: '膠卷位置', unit: '格', count: 1, keys: [
        { t: jam, v: 0, e: curves.snap }, { t: jam + 0.07, v: slip * 1.25, e: 'hold' }, { t: jam + 0.12, v: slip * 0.55, e: curves.snap },
        { t: jam + 0.19, v: slip, e: 'linear' }, { t: run, v: slip * 1.1, e: [0.6, 0, 0.55, 1] },
        { t: lock - 0.14, v: NEXT - 0.78, e: 'hold' }, { t: lock - 0.1, v: NEXT - 0.66, e: 'hold' }, { t: lock - 0.055, v: NEXT - 0.28, e: [0.3, 0, 0.3, 1] },
        { t: lock + 0.05, v: NEXT + 0.045, e: [0.4, 0, 0.3, 1] }, { t: lock + 0.2, v: NEXT - 0.008, e: curves.swing }, { t: lock + 0.36, v: NEXT, e: 'linear' },
        { t: hold + 0.22, v: NEXT, e: curves.snap }, { t: hold + 0.27, v: NEXT + slip * 0.5, e: 'linear' }, { t: pull, v: NEXT + slip * 0.6, e: [0.6, 0, 0.3, 1] },
        // Back past the leader, a moment on the coloured frame, then home.
        { t: red, v: 3, e: 'linear' }, { t: red + 0.07, v: 2.96, e: [0.55, 0, 0.35, 1] },
        { t: home, v: -0.05, e: [0.4, 0, 0.3, 1] }, { t: home + 0.12, v: 0.01, e: curves.swing }, { t: home + 0.24, v: 0 },
      ] },
      burn: { label: '燒穿', count: 1, keys: [
        { t: jam, v: COLD, e: [0.2, 0.3, 0.6, 1] }, { t: open - 0.12, v: -0.09, e: 'linear' }, { t: open + 0.06, v: 0.0, e: [0.1, 0.7, 0.5, 1] },
        { t: open + 0.36 * k, v: 0.24, e: [0.5, 0, 0.5, 1] }, { t: open + 0.56 * k, v: 0.72, e: [0.2, 0.5, 0.6, 1] },
        { t: open + 0.8 * k, v: 0.9, e: [0.5, 0, 0.7, 0.8] }, { t: white - 0.1, v: 1.9, e: 'linear' }, { t: white + 0.1, v: GONE, e: 'hold' }, { t: hold, v: COLD },
      ] },
      focus: { label: '失焦', count: 1, keys: [
        { t: jam + 0.2, v: 0, e: curves.swing }, { t: open - 0.05, v: 1, e: 'linear' }, { t: run, v: 1, e: 'linear' }, { t: run + 0.2, v: 0.5, e: 'linear' },
        { t: lock + 0.05, v: 0.5, e: curves.swing }, { t: lock + 0.34, v: 0, e: 'linear' }, { t: home - 0.3, v: 0, e: 'linear' }, { t: home, v: 0.2, e: curves.swing }, { t: home + 0.24, v: 0 },
      ] },
      zoom: { label: '畫面大小', unit: '×', count: 1, keys: [
        { t: jam, v: 1, e: curves.snap }, { t: jam + 0.1, v: 1.012, e: 'linear' }, { t: run - 0.22, v: 1.06, e: [0.5, 0, 0.4, 1] }, { t: run + 0.2, v: 0.77, e: 'linear' },
        { t: lock - 0.04, v: 0.8, e: [0.5, 0, 0.1, 1] }, { t: lock + 0.24, v: 1.008, e: curves.swing }, { t: lock + 0.5, v: 1, e: 'linear' }, { t: hold + 0.24, v: 1, e: [0.5, 0, 0.15, 1] }, { t: red - 0.04, v: 0.44, e: 'linear' },
        { t: red + 0.12, v: 0.45, e: [0.6, 0, 0.2, 1] }, { t: home + 0.12, v: 1.012, e: curves.swing }, { t: end - 0.02, v: 1 },
      ] },
      shake: { label: '機身抖動', count: 1, keys: [
        { t: jam, v: 0, e: 'hold' }, { t: jam + 0.001, v: 1, e: 'linear' }, { t: jam + 0.3, v: 0.25, e: 'linear' }, { t: run - 0.05, v: 0.3, e: 'linear' }, { t: run + 0.05, v: 1, e: 'linear' },
        { t: lock, v: 1, e: curves.settle }, { t: lock + 0.5, v: 0, e: 'linear' }, { t: hold + 0.2, v: 0, e: 'linear' }, { t: pull, v: 0.5, e: 'linear' },
        { t: home, v: 0.5, e: curves.settle }, { t: home + 0.36, v: 0 },
      ] },
      cue: { label: '換片記號', count: 1, keys: [
        { t: hold, v: 0, e: 'hold' }, { t: hold + 0.01, v: 1, e: 'hold' }, { t: hold + 0.13, v: 0 },
      ] },
    },
    marks: [{ t: jam, label: '卡片' }, { t: open, label: '燒穿' }, { t: white, label: '全白' }, { t: lock, label: '對格' }, { t: hold, label: '換片記號' }],
    hold,
    end,
  };
}

/** What a hand has done to the film. */
interface Hand {
  /** How long ago each cell was reached, as in the `burn` track; null while nobody has touched it. */
  heat: Float32Array | null;
  /** Once let go: when the fire gets to the rest, and how far it has come. */
  rest: Float32Array | null;
  last: number;
  front: number;
  rate: number;
  /** Place in the score. Waits while the film is held. */
  tau: number;
  tauRate: number;
  mode: 'free' | 'hold' | 'fire' | 'pull';
  /** The strip dragged by hand, in frames. */
  pull: number;
  pullV: number;
  grabY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  down: boolean;
}
const STEP = 1 / 120;

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const make = (frag: string) => g.program(quadVert, frag);
  const [film, run, fill, spill, out, plain, level, cell] = [burnFilmFrag, burnRunFrag, burnFillFrag, burnSpillFrag, burnOutFrag, burnPlainFrag, burnLevelFrag, burnCellFrag].map(make);
  const noise = g.target(512, 512);
  g.begin(noise);
  make(burnNoiseFrag).use();
  g.draw();
  gl.bindTexture(gl.TEXTURE_2D, noise.tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);

  const float = { float: true };
  const big = g.target(8, 8, float), small = g.target(8, 8, float);
  const slope = g.target(8, 8, float), touched = g.target(8, 8, float);
  const frame = g.target(8, 8, float), second = g.target(8, 8, float);
  const glow = [0, 1, 2, 3].map(() => g.target(8, 8, float));

  const plates: Record<string, { version: number; tex: Tex }> = {};
  const plate = (key: string) => {
    const p = host.plate(key);
    const known = plates[key];
    if (known?.version === p.version) return known.tex;
    if (known && known.tex.width === p.canvas.width && known.tex.height === p.canvas.height) {
      // A film changes every frame: same texture, new picture.
      gl.bindTexture(gl.TEXTURE_2D, known.tex.tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, p.canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      known.version = p.version;
      return known.tex;
    }
    if (known) gl.deleteTexture(known.tex.tex);
    plates[key] = { version: p.version, tex: g.texture(p.canvas, { mipmap: true }) };
    return plates[key].tex;
  };

  const printed = document.createElement('canvas');
  let word: Tex | null = null;
  let sheet: Tex | null = null;
  let edge = 0.1;
  let grid: BurnGrid | null = null;
  let spread = new Float32Array(0);
  let coarse: Tex | null = null;
  let fine = 0.1;                 // size of a large blister, in stage heights
  let sim: Sim<Hand> | null = null;
  let simKey = '';

  /** Turn a coarse grid into the smooth map the film shader reads. */
  const raise = (data: Float32Array, to: Target) => {
    const { cols, rows, step } = grid!;
    if (coarse?.width !== cols || coarse.height !== rows) {
      if (coarse) gl.deleteTexture(coarse.tex);
      coarse = g.texture({ data, width: cols, height: rows, channels: 1 }, { linear: false });
    } else {
      gl.bindTexture(gl.TEXTURE_2D, coarse.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RED, gl.FLOAT, data);
    }
    g.resize(to, cols * 4, rows * 4);
    g.blend('off');
    g.begin(to);
    level.use({ src: coarse, cells: [cols, rows], unit: step });
    g.draw();
  };

  /* ---- the hand ---- */
  let cool = new Float32Array(0);     // the grid as it was one step ago
  let reached = new Float32Array(0);  // the grid as it goes to the graphics card
  const fresh = (): Hand => ({
    heat: null, rest: null, last: 1, front: 0, rate: 0, tau: 0, tauRate: 1, mode: 'free', pull: 0, pullV: 0, grabY: 0, x: 0, y: 0, vx: 0, vy: 0, down: false,
  });
  const advance = (s: Hand, t: number) => {
    const o = host.opts, q = host.input.at(t), m = moments(o), G = grid!;
    const pressed = q.down && !s.down, freed = !q.down && s.down;
    const nx = q.x, ny = q.y;
    if (q.down && s.down) {
      const k = 1 - Math.exp(-STEP / 0.05);
      s.vx += (((nx - s.x) * G.aspect) / STEP - s.vx) * k;
      s.vy += ((ny - s.y) / STEP - s.vy) * k;
    } else if (pressed) s.vx = s.vy = 0;
    s.x = nx; s.y = ny; s.down = q.down;

    if (pressed && s.mode !== 'fire') {
      if (s.tau < m.run - 0.1) {
        s.tau = Math.max(s.tau, m.jam);
        s.mode = 'hold';
        const reach = at(host.score, 'burn', s.tau);
        s.heat = spread.map((v) => Math.max(reach - v, COLD));
      } else if (s.tau > m.lock) { s.mode = 'pull'; s.grabY = ny - s.pull * BURN_PITCH; }
    }
    if (s.mode === 'hold') {
      const heat = s.heat!, r = 0.13 * Math.min(1, G.aspect) * (0.7 + 0.3 * o.heat);
      // The jam plays out, then the film stands and only gets hotter where the lamp is.
      const stay = m.open - 0.02;
      s.tauRate = s.tau < stay ? 1 : 0;
      let top = 0, hot = -1e9;
      cool.set(heat);
      for (let j = 0, i = 0; j < G.rows; j++) {
        const dy = (j + 0.5) * G.step - ny, up = j ? -G.cols : 0, dn = j < G.rows - 1 ? G.cols : 0;
        for (let c = 0; c < G.cols; c++, i++) {
          const dx = (c + 0.5) * G.step - nx * G.aspect, d = (dx * dx + dy * dy) / (r * r), was = cool[i];
          // Heat creeps through the film; where there is no film left there is nothing to heat.
          const own = Math.min(was, 0.3);
          const creep = Math.min(cool[i + up], 0.3) + Math.min(cool[i + dn], 0.3) + Math.min(cool[c ? i - 1 : i], 0.3) + Math.min(cool[c < G.cols - 1 ? i + 1 : i], 0.3) - 4 * own;
          let more = creep * 0.12;
          if (d < 16 && was < 0.25) more += (Math.exp(-d) + 0.5 * Math.exp(-d / 4)) * STEP * 1.05 * o.heat * (0.45 + 0.55 * G.speed[i]);
          if (was > -0.2) more += STEP * 0.09 * G.speed[i];
          heat[i] = Math.max(was, was + more);
          if (heat[i] > hot) { hot = heat[i]; top = i; }
        }
      }
      if (freed) {
        // Let go: the fire takes the rest, first of all the way the hand was going.
        const from: { cell: number; t: number }[] = [];
        heat.forEach((v, i) => { if (v > -0.03) from.push({ cell: i, t: 0 }); });
        if (!from.length) from.push({ cell: top, t: 0 });
        const v = Math.hypot(s.vx, s.vy), wind = clamp(v / 1.5, 0, 1.6);
        const rest = burnArrival(G, from, v > 0.05 ? [(s.vx / v) * wind, (s.vy / v) * wind] : [0, 0]);
        let last = 0;
        for (const r1 of rest) last = Math.max(last, r1);
        const scale = 2 / Math.max(last, 0.35);
        s.rest = rest.map((r1) => r1 * scale);
        s.last = last * scale + 0.35;
        s.front = COLD;
        s.rate = 0.35 + wind * 0.6;
        s.mode = 'fire';
      }
    } else if (s.mode === 'fire') {
      if (s.front > 0) s.rate = Math.min(3.6, s.rate + STEP * 3.2 * o.heat);
      const left = Math.max(STEP, (s.last - s.front) / s.rate);
      s.tauRate = Math.min(4, Math.max(0, (m.run - s.tau) / left));
      s.front += (s.front < 0 ? 2.2 : s.rate) * STEP; // catching up with what is hot already, then through the rest
      if (s.front >= s.last) { s.tau = Math.max(s.tau, m.run); s.tauRate = 1; s.mode = 'free'; }
    } else s.tauRate = 1;

    if (s.mode === 'pull' && s.down) {
      // The claw holds on to every perforation a little before it lets go.
      const want = (s.grabY - ny) / -BURN_PITCH, tooth = Math.round(want * 4) / 4;
      const to = -(tooth + (want - tooth) * 0.25);
      s.pullV += ((to - s.pull) * 2600 - s.pullV * 70) * STEP;
      s.pull += s.pullV * STEP;
    } else if (s.pull || s.pullV) {
      if (s.mode === 'pull') s.mode = 'free';
      const home = clamp(Math.round(s.pull + clamp(s.pullV * 0.06, -0.5, 0.5)), -1, 3);
      s.pullV += ((home - s.pull) * 900 - s.pullV * 30) * STEP;
      s.pull += s.pullV * STEP;
      if (Math.abs(home - s.pull) < 2e-4 && Math.abs(s.pullV) < 2e-3) { s.pull = home === 0 ? 0 : home; s.pullV = 0; }
      if (!s.pullV && home) s.pull = 0; // one picture further is the same picture
    }
    s.tau += s.tauRate * STEP;
  };
  const clone = (s: Hand): Hand => ({ ...s, heat: s.heat && s.heat.slice() });
  const wake = () => {
    const o = host.opts;
    const key = JSON.stringify([host.width, host.height, o.seed, o.x, o.y, o.heat, host.score.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    sim = new Sim<Hand>({ dt: STEP, every: 30, init: fresh, advance, clone }, host.input);
  };

  return {
    layout(changed) {
      const all = changed.has('*'), o = host.opts;
      if (all || changed.has('size')) {
        const s = burnSheet(host.width, host.height);
        if (sheet) gl.deleteTexture(sheet.tex);
        sheet = g.texture(s.canvas, { mipmap: true });
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
        edge = s.edge;
      }
      if (all || ['size', 'word', 'font'].some((k) => changed.has(k))) {
        host.needFont(o.font, o.word);
        burnWord(printed, host.width, host.height, o.word, o.font);
        if (word) gl.deleteTexture(word.tex);
        word = g.texture(printed, { mipmap: true });
      }
      if (all || ['size', 'x', 'y', 'seed'].some((k) => changed.has(k))) {
        grid = burnGrid(host.width, host.height, o.seed);
        cool = new Float32Array(grid.speed.length);
        reached = new Float32Array(grid.speed.length);
        spread = burnSpread(grid, o.x, o.y, o.seed);
        raise(spread, slope);
      }
      if (all || ['size', 'bubble', 'seed'].some((k) => changed.has(k))) {
        const aspect = host.width / host.height;
        fine = (0.05 + 0.13 * o.bubble) * Math.min(1, aspect) ** 0.8;
        const k = Math.min(host.dpr, 1000 / Math.max(host.width, host.height));
        for (const [t, size, seed] of [[big, fine, 0], [small, fine * 0.3, 40]] as const) {
          g.resize(t, Math.round(host.width * k), Math.round(host.height * k));
          g.begin(t);
          cell.use({ size, seed: o.seed + seed, aspect });
          g.draw();
        }
      }
      plate('from');
      plate('to');
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const o = host.opts, s = host.score, m = moments(o);
      const one = plate('from'), two = plate('to');
      const W = g.canvas.width, H = g.canvas.height, aspect = host.width / host.height;
      let tau = t, hand: Hand | null = null;
      if (host.input.touches.length) {
        wake();
        hand = sim!.at(clock);
        tau = Math.min(s.hold, hand.tau + hand.tauRate * (clock - Math.floor(clock / STEP + 1e-6) * STEP));
      }
      const pull = hand?.pull ?? 0;
      const pos = (x: number) => at(s, 'strip', x);
      const strip = pos(tau) + pull;
      const off = Math.min(1, Math.abs(pull - Math.round(pull)) * 4);
      const focus = at(s, 'focus', tau), zoom = at(s, 'zoom', tau) * (1 - 0.14 * off), shake = at(s, 'shake', tau), cue = at(s, 'cue', tau);
      const back = tau >= s.hold;
      const burnt = tau > m.jam && !back;
      const whole = Math.abs(strip - Math.round(strip)) < 1e-5 && (strip < 0.5 || strip > 4.5);
      g.blend('off');
      if (whole && !focus && zoom === 1 && !shake && cue < 0.5 && (!burnt || strip > 4.5)) {
        g.begin(null);
        plain.use({ src: strip < 2 ? one : two, full: [W, H] });
        g.draw();
        return;
      }

      /* A projector lives in 24ths of a second. */
      const tick = Math.floor((tau - m.jam) * 24 + 1e-6);
      const dip = hash(tick, o.seed, 3);
      const flick = 1 + shake * ((dip < 0.3 ? -0.45 : dip > 0.82 ? 0.3 : -0.08) + 0.06 * noise1(tau * 40, 5));
      const sway = shake * 0.012 * noise1(tau * 11, 2 + o.seed), tilt = shake * 0.011 * noise1(tau * 7, 9 + o.seed);
      const moving = strip > 0.6 || back;
      const on = Math.min(1, shake * 3 + off * 4);
      const lamp = linear(o.lamp).slice(0, 3), amber = linear(o.emulsion).slice(0, 3);
      const shared = {
        sheet: sheet!, noise, view: [strip, zoom, sway, moving ? tilt + (back ? 0.14 * Math.max(0, 1 - zoom) : 0) : tilt * 0.3], aspect, edge, scratch: o.scratches, clock: tau - m.jam, lamp,
        focus, flick, on, px: [W, H], held: o.slip / 4,
      };
      for (const f of [frame, second]) g.resize(f, W, H);
      let shown: Target = frame;
      g.begin(frame);
      if (!moving) {
        let reach = at(s, 'burn', tau), map = slope;
        if (hand?.heat) {
          const { heat, rest, front } = hand;
          for (let i = 0; i < heat.length; i++) reached[i] = -Math.max(heat[i], rest ? front - rest[i] : -9);
          raise(reached, touched);
          g.blend('off');
          g.begin(frame);
          reach = 0;
          map = touched;
          if (tau >= m.run) reach = GONE;
        }
        film.use({ ...shared, pic: one, level: map, big, small, reach, fine, amber, taps: still ? 14 : 6 });
        g.draw();
      } else {
        const open = 1 / 48; // half of a 24th
        const smear = Math.abs(pos(tau + open / 2) - pos(tau - open / 2)) + Math.abs((hand?.pullV ?? 0) * open);
        const long = smear * BURN_PITCH * zoom;
        const taps = long * H < 1.5 ? 1 : Math.round(clamp((long * H) / 14, 4, still ? 16 : 5 + 5 * quality));
        run.use({ ...shared, one, two, word: word!, smear: taps > 1 ? smear : 0, taps, burnt: burnt ? 1 : 0, cue: cue > 0.5 ? 1 : 0, char1: amber, mark: linear(o.leader).slice(0, 3) });
        g.draw();
        if (taps > 1) {
          g.begin(second);
          fill.use({ src: frame, dir: [(Math.sin(shared.view[3]) * long) / taps / aspect, (-Math.cos(shared.view[3]) * long) / taps], taps: Math.round(clamp((long * H) / taps / 1.5, 2, still ? 12 : 6)) });
          g.draw();
          shown = second;
        }
      }

      /* Light spills around everything brighter than a picture can be. */
      const amount = Math.min(1, Math.max(shake * 4, focus * 2, off));
      const k = Math.min(1, 180 / Math.max(W, H));
      glow.forEach((q, i) => g.resize(q, Math.max(4, Math.round(W * k * (i > 1 ? 0.4 : 1))), Math.max(4, Math.round(H * k * (i > 1 ? 0.4 : 1)))));
      const pass = (src: Tex, to: Target, x: number, y: number, pick = 0) => { g.begin(to); spill.use({ src, dir: [x, y], pick }); g.draw(); };
      if (amount > 0) {
        pass(shown, glow[0], 1.2 / glow[0].width, 0, 1);
        pass(glow[0], glow[1], 0, 1.2 / glow[0].height);
        pass(glow[1], glow[2], 1.7 / glow[2].width, 0);
        pass(glow[2], glow[3], 0, 1.7 / glow[2].height);
      }
      g.begin(null);
      out.use({ src: shown, spill1: glow[1], spill2: glow[3], spill: moving ? amount * 0.55 : amount, tint: amber.map((v, i) => 0.5 * lamp[i] + 0.8 * v) });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

const burn = define({
  id: 'burn',
  params,
  score,
  mount,
  media: mediaKit,
  poster: 0.36,
  ratio: 0.5625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 5,
  say: () => '',
});

export type BurnOptions = NonNullable<Parameters<typeof burn>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { burn };
