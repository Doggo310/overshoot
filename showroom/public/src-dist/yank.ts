/**
 * 抽布  Yank
 * 前一張印在緞面上，捏起、收緊、一把抽走；底下那張一動也不動。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { yank } from './yank';
 *   const piece = yank('#stage', { from: './before.jpg', to: './after.jpg' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 yank.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={yank} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.6:1。
 *
 * 環境　需要 WebGL2。沒有、或顯示卡中途斷線時，同樣的字改用 Canvas 2D 繼續動，piece.failed 是 true，piece.why 寫原因；接得回來就自動接回。一頁最好不超過八件。
 * 手勢　拖曳與輕點會錄進時間軸，循環時回到示範動作；手指直向滑動仍是捲動頁面。不要互動就設 interactive: false。
 * 無障礙　系統開了「減少動態效果」時不自動播放，停在代表畫面；程式呼叫 play() 仍然會播。
 *
 * 方法　play() pause() replay() seek(秒) set({ 選項 }) destroy()　seek(秒, true) 會立刻畫完才返回
 * 讀取　time duration playing score failed why　rate 可寫　await piece.ready 等到字體與第一格就緒
 * 事件　piece.on('end', fn) 會傳回取消用的函式：ready play pause tick loop end take change fail recover
 * 輸出　ghost(秒) 取一格，capture({ width, height, fps }, 每格呼叫) 逐格輸出
 * 時間　傳 score: { tracks: { 軌道: { keys: [{ t: 秒, v: 值, e: 曲線 }] } } } 改節奏；曲線是 [x1, y1, x2, y2]、{ spring: [次數, 阻尼] }、'linear' 或 'hold'
 * 軌道　grip 捏緊、pull 抽、lift 提起、fly 拋回、high 拋高、calm 貼平
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 開頭是「前」、停格是「後」，和原圖逐像素相同，可以直接接在影片或截圖之間。
 * · 用在點擊換頁時把「開始前停留」設為 0，第一格就會捏起來。
 * · 自己抽：抓住布的任何一處甩出去，布帶著手的速度離場；放慢再鬆手，布會躺平，稍後照原定時間表抽走。
 * · 布是逐格模擬的，會摺、會疊、會翻面。跳到還沒算過的時間點要先補算，約需 0.1–0.5 秒，之後就有存檔。
 * · 捏遠端會翻出裡布，裡布顏色這時最明顯；捏近端則整塊滑出去。
 *
 * 選項
 *   from         ''                    網址、<img>、<canvas>、<video>  前
 *   to           ''                    網址、<img>、<canvas>、<video>  後
 *   wait         0.9                   0–4 秒                    開始前停留
 *   angle        -35                   -180–180 °                抽走方向：0 = 往右，90 = 往上
 *   pinch        -0.7                  -1–1                      捏起位置：-1 捏遠端，整塊布翻面抽走；1 捏近端，平平滑出去
 *   offset       0.2                   -1–1                      捏點偏移：偏離中線多少，偏得越多布轉得越厲害
 *   force        1                     0.5–1.6 ×                 抽的力道：只改抽走那一下的快慢
 *   weight       0.45                  0–1                       布的重量：0 = 薄絲，吃風、飄；1 = 厚緞，垂、快
 *   stiff        0.3                   0–1                       布的硬度：低：細碎的皺褶；高：寬大的摺
 *   sheen        0.8                   0–1.6                     緞面光澤：0 = 棉布
 *   lining       '#f0240a'             顏色                      裡布顏色
 *   shadow       0.8                   0–1                       影子
 *   shutter      200                   0–360 °                   快門角度：動態模糊的長度，0 = 關閉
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
const color = (value: string, label: string, s: Extra & { clear?: boolean } = {}): ColorParam => ({ kind: 'color', default: value, label, ...s });
const flag = (value: boolean, label: string, s: Extra = {}): FlagParam => ({ kind: 'flag', default: value, label, ...s });
const pick = <T extends string>(value: NoInfer<T>, label: string, of: Record<T, string>, s: Extra = {}): PickParam<T> => ({ kind: 'pick', default: value, label, of, ...s });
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

/* ========================================================================= pieces/yank/shaders */

/** The sheet between the simulated points: a cubic B-spline, so folds are round however few points carry them. Flat stays exactly flat. */
const yankSurface = `
uniform sampler2D nodes;               // positions, and under them the speeds; one point of margin all round
uniform vec2 grid;                     // points across, up
uniform float moment;                  // seconds away from the simulated state
uniform int span;                      // 4 points wide; 3 are enough where a corner of the mesh sits on a simulated point
vec4 cubic(float f) {
  float g = 1.0 - f;
  return vec4(g * g * g, 3.0 * f * f * f - 6.0 * f * f + 4.0, 3.0 * g * g * g - 6.0 * g * g + 4.0, f * f * f) / 6.0;
}
vec4 slope(float f) {
  float g = 1.0 - f;
  return vec4(-g * g, 3.0 * f * f - 4.0 * f, -(3.0 * g * g - 4.0 * g), f * f) * 0.5;
}
vec4 arch(float f) { return vec4(1.0 - f, 3.0 * f - 2.0, 1.0 - 3.0 * f, f); }
void surface(vec2 at, out vec3 p, out vec3 du, out vec3 dv, out vec3 speed, out vec3 bend) {
  vec2 cell = span < 4 ? floor(at + 0.01) : min(floor(at), grid - 2.0), f = at - cell;
  ivec2 c = ivec2(cell);
  int down = int(grid.y) + 2;
  vec4 wx = cubic(f.x), wy = cubic(f.y), sx = slope(f.x), sy = slope(f.y), ax = arch(f.x), ay = arch(f.y);
  p = du = dv = bend = vec3(0.0);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    if (i >= span || j >= span) continue;
    vec3 q = texelFetch(nodes, c + ivec2(i, j), 0).xyz;
    p += q * (wx[i] * wy[j]);
    du += q * (sx[i] * wy[j]);
    dv += q * (wx[i] * sy[j]);
    bend += q * (ax[i] * wy[j] + wx[i] * ay[j]);
  }
  speed = mix(mix(texelFetch(nodes, c + ivec2(1, 1 + down), 0).xyz, texelFetch(nodes, c + ivec2(2, 1 + down), 0).xyz, f.x),
              mix(texelFetch(nodes, c + ivec2(1, 2 + down), 0).xyz, texelFetch(nodes, c + ivec2(2, 2 + down), 0).xyz, f.x), f.y);
  p += speed * moment;
}
`;

/* Satin: long floats of yarn lie side by side, so a highlight is stretched across them. Two lobes in one go. */
const yankSatin = `
vec2 satin(vec3 N, vec3 T, vec3 V, vec3 L, vec2 tight) {
  vec3 H = normalize(L + V);
  float th = dot(T, H), nh = dot(N, H);
  if (nh <= 0.0) return vec2(0.0);
  return exp2(tight * (log2(max(1.0 - th * th, 1e-5)) + 0.16 * log2(nh))) * smoothstep(-0.02, 0.35, dot(N, L));
}
`;

const yankVert = `#version 300 es
layout(location = 0) in vec2 at;
uniform vec3 lens;                     // half width and height of the table, distance of the camera
uniform vec3 toLight;
out vec3 pos, nrm, warp;
out vec2 uv;
out float bow;
out float still;                       // the highlight a flat sheet would have here: it is part of the print
${yankSurface}${yankSatin}
void main() {
  vec3 p, du, dv, speed, bend;
  surface(at, p, du, dv, speed, bend);
  nrm = normalize(cross(du, dv) + vec3(0.0, 0.0, 1e-9));
  warp = du;
  bow = 0.62 * dot(bend, nrm) / length(du);    // how hollow the cloth is here
  pos = p;
  uv = at / (grid - 1.0);
  vec2 lie = satin(vec3(0.0, 0.0, 1.0), vec3(1.0, 0.0, 0.0), normalize(vec3(0.0, 0.0, lens.z) - p), toLight, vec2(90.0, 12.0));
  still = lie.x * 0.75 + lie.y * 0.26;
  float far = lens.z - p.z;
  gl_Position = vec4(p.xy / lens.xy * lens.z, (far - 0.4) * 0.5 , far);
}`;

/** How fast the picture of the sheet moves, for the blur between two moments: stage widths and heights per second. */
const yankRushVert = `#version 300 es
layout(location = 0) in vec2 at;
uniform vec3 lens;
out vec2 rush;
${yankSurface}
void main() {
  vec3 p, du, dv, speed, bend;
  surface(at, p, du, dv, speed, bend);
  float far = lens.z - p.z;
  rush = (speed.xy + p.xy * speed.z / far) / lens.xy * lens.z / far * 0.5;
  gl_Position = vec4(p.xy / lens.xy * lens.z, (far - 0.4) * 0.5, far);
}`;
const yankRushFrag = `#version 300 es
precision highp float;
in vec2 rush;
out vec4 o;
void main() { o = vec4(clamp(rush, -40.0, 40.0), 0.0, 1.0); }`;

/** The same sheet seen from the light: where on the table its shadow falls, and from how high. */
const yankCastVert = `#version 300 es
layout(location = 0) in vec2 at;
uniform vec3 toLight;
uniform vec4 field;                    // half size of the map
out float high;
${yankSurface}
void main() {
  vec3 p, du, dv, speed, bend;
  surface(at, p, du, dv, speed, bend);
  high = p.z;
  gl_Position = vec4((p.xy - toLight.xy / toLight.z * p.z) / field.xy, clamp(-p.z * 0.4, -1.0, 1.0), 1.0);
}`;
const yankCastFrag = `#version 300 es
precision highp float;
in float high;
out vec4 o;
void main() { float h = max(high, 0.0); o = vec4(1.0, h, h * h, 1.0); }`;

const yankBlurFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform vec2 dir;
out vec4 o;
void main() {
  vec4 c = texture(src, uv) * 0.2;
  c += (texture(src, uv + dir) + texture(src, uv - dir)) * 0.18;
  c += (texture(src, uv + dir * 2.0) + texture(src, uv - dir * 2.0)) * 0.12;
  c += (texture(src, uv + dir * 3.0) + texture(src, uv - dir * 3.0)) * 0.07;
  c += (texture(src, uv + dir * 4.0) + texture(src, uv - dir * 4.0)) * 0.03;
  o = c;
}`;

const yankFrag = `#version 300 es
precision highp float;
in vec3 pos, nrm, warp;
in vec2 uv;
in float bow, still;
uniform sampler2D print, near1, near2, near3;
uniform vec3 toLight, lining, lens;
uniform vec4 field;
uniform float sheen, shade, threads;
uniform vec3 fingers;                  // the pinched place on the cloth, and how tight it is held
uniform vec2 size;
out vec4 o;
${glslKit}
float grain(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec4 a = fract(vec4(i.x, i.x + 1.0, i.x, i.x + 1.0) * 0.1031), b = fract(vec4(i.y, i.y, i.y + 1.0, i.y + 1.0) * 0.1031);
  vec4 d = a * (b + 33.33) + b * (a + 33.33) + a * (a + 33.33);
  vec4 h = fract((a + b + d * 2.0) * (a + d));
  return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}
${yankSatin}void main() {
  bool back = !gl_FrontFacing;
  vec3 N = normalize(nrm);
  if (back) N = -N;
  /* Close to the fingers the folds are finer than the simulation can carry: they run straight to the pinch. */
  vec2 ray = (uv - 0.5) * size - fingers.xy;
  float r = length(ray), pleat = fingers.z > 0.0 && r < 0.6 ? max(fingers.z * smoothstep(0.012, 0.07, r) * exp(-r * 6.0) - 0.03, 0.0) : 0.0;
  if (pleat > 0.0) {
    float a = atan(ray.y, ray.x) * 9.0, e = 0.05, far = log(r + 0.03) * 1.3;
    float h0 = grain(vec2(a - e, far) + 40.0) + 0.5 * grain(vec2((a - e) * 2.3, far) + 9.0), h1 = grain(vec2(a + e, far) + 40.0) + 0.5 * grain(vec2((a + e) * 2.3, far) + 9.0);
    vec2 round = vec2(-ray.y, ray.x) / r;
    vec3 tu = normalize(warp), tv = cross(N, tu) * (back ? -1.0 : 1.0);
    N = normalize(N - (tu * round.x + tv * round.y) * (h1 - h0) / (2.0 * e) * pleat * 0.6 * (back ? -1.0 : 1.0));
  }
  /* a hem, turned over once and sewn down; at rest it lies outside what anybody looks at */
  vec2 rest = (uv - 0.5) * size, rim = 0.5 * size - abs(rest);
  float stray = smoothstep(0.0, 0.03, length(pos.xy - rest) + pos.z), edge = min(rim.x, rim.y);
  float thin = max(0.0024, 1.5 * fwidth(edge)), seam = 1.0 - 0.42 * stray * 0.0024 / thin * (1.0 - smoothstep(0.0, thin, abs(edge - 0.0115)));
  N = normalize(N + (rim.x < rim.y ? normalize(warp) * sign(rest.x) : cross(N, normalize(warp)) * sign(rest.y)) * (1.0 - smoothstep(0.0, 0.0035, edge)) * 0.7 * stray);
  vec3 V = normalize(vec3(0.0, 0.0, lens.z) - pos);
  vec3 T = normalize(warp - N * dot(warp, N));
  vec3 L = toLight, R = normalize(vec3(-toLight.x * 1.6, -toLight.y * 0.5, 0.42));

  /* what stands between this place and the light: the cloth itself */
  vec2 m = (pos.xy - L.xy / L.z * pos.z) / field.xy * 0.5 + 0.5;
  vec3 s = mix(texture(near1, m).xyz, texture(near2, m).xyz, 0.35);
  float mean = s.y / max(s.x, 1e-3), gap = mean - pos.z - 0.012, lit = 1.0;
  if (gap > 0.0) {
    // The further away what is in the way, the softer its edge.
    s = mix(s, texture(near3, m).xyz, smoothstep(0.02, 0.30, gap));
    mean = s.y / max(s.x, 1e-3);
    gap = max(mean - pos.z - 0.012, 0.0);
    float var = max(s.z / max(s.x, 1e-3) - mean * mean, 1.5e-4);
    lit = mix(1.0, smoothstep(0.08, 1.0, var / (var + gap * gap)), shade);
  }

  float hollow = bow * (back ? -1.0 : 1.0);
  float open = clamp(1.0 - 3.6 * max(hollow, 0.0) + 0.5 * min(-hollow, 0.12), 0.25, 1.06);
  float key = max(dot(N, L) + 0.16, 0.0) / 1.16, key0 = (L.z + 0.16) / 1.16;
  float sky = 0.55 + 0.45 * N.z;
  float body = (key * lit * 0.8 + sky * open * 0.2) / (key0 * 0.8 + 0.2);
  body *= mix(0.72, 1.0, open);
  body = min(body, 1.0) + max(body - 1.0, 0.0) * 0.4;       // a white print has no room above white

  /* yarn: only the highlight shows it */
  float px = fwidth(uv.y) * threads;
  float fine = 1.0 - smoothstep(0.25, 0.9, px);
  float yarn = fine > 0.0 ? mix(0.5, grain(vec2(uv.x * threads * 0.05, uv.y * threads)), fine) : 0.5;
  float tilt = smoothstep(0.0, 0.12, 1.0 - N.z), wide = tilt > 0.02 ? grain(vec2(uv.x * 7.0, uv.y * threads * 0.16)) : 0.5;
  vec3 F = normalize(T + N * ((yarn - 0.5) * 0.22 + (wide - 0.5) * 0.08) * tilt);
  vec2 two = satin(N, F, V, L, vec2(90.0, 12.0));
  float shine = max(two.x * 0.75 + two.y * 0.26 - still, 0.0) * lit;
  if (N.z < 0.999) shine += satin(N, F, V, R, vec2(34.0)).x * 0.5 * open * (1.0 - smoothstep(0.9, 0.999, N.z));

  vec3 own = back ? lining : toLinear(texture(print, vec2(uv.x, 1.0 - uv.y)).rgb);
  body *= seam;
  if (back) body *= 0.92;
  vec3 c = own * body + (own * 0.95 + 0.11) * (1.0 - 0.62 * dot(own, vec3(0.2126, 0.7152, 0.0722))) * shine * sheen;
  o = vec4(c, 1.0);
}`;

const yankCopyFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform float weight;
out vec4 o;
void main() { o = texture(src, uv) * weight; }`;

/** The table with the shadow on it, and the cloth over it. Where neither is, the picture comes back as it was given. */
const yankSceneFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D under, cloth, near1, near2, near3, rush;
uniform int taps;
uniform float gap;                     // seconds between two of the moments that were drawn; 0 = nothing to fill
uniform vec3 toLight, lens;
uniform vec4 field;
uniform float shade;
out vec4 o;
${glslKit}
void main() {
  vec4 c = texture(cloth, uv);
  if (gap > 0.0) {
    vec4 v = texture(rush, uv);
    vec2 way = v.a > 0.0008 ? v.xy / v.a * gap : vec2(0.0);
    vec2 px = way * vec2(textureSize(cloth, 0));
    float far = length(px);
    if (far > 0.7) {
      way *= min(1.0, 90.0 / far);
      float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
      c = vec4(0.0);
      for (int i = 0; i < 12; i++) {
        if (i >= taps) break;
        c += texture(cloth, uv + way * ((float(i) + 0.5 + jit) / float(taps) - 0.5));
      }
      c /= float(taps);
    }
  }
  vec4 b = texture(under, vec2(uv.x, 1.0 - uv.y));
  vec2 m = (uv * 2.0 - 1.0) * lens.xy / field.xy * 0.5 + 0.5;
  vec4 s1 = texture(near1, m), s2 = texture(near2, m), s3 = texture(near3, m);
  float high = s2.x > 0.004 ? s2.y / s2.x : s3.y / max(s3.x, 1e-3);
  float cover = mix(mix(s1.x, s2.x, smoothstep(0.01, 0.10, high)), s3.x, smoothstep(0.10, 0.45, high));
  float dark = cover * mix(0.80, 0.42, smoothstep(0.0, 0.7, high)) * shade;
  dark = 1.0 - (1.0 - dark) * (1.0 - 0.35 * shade * s2.x * exp(-high * 14.0));
  if (c.a < 0.002 && dark < 0.0015) { o = vec4(b.rgb, 1.0); return; }
  vec3 table = toLinear(b.rgb) * (1.0 - dark);
  o = vec4(toSrgb(c.rgb + table * (1.0 - c.a)) + dither(gl_FragCoord.xy), 1.0);
}`;

const yankPlateFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
out vec4 o;
void main() { o = vec4(texture(src, vec2(uv.x, 1.0 - uv.y)).rgb, 1.0); }`;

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
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

/* =========================================================================== pieces/yank/cloth */

/**
 * The cloth: a sheet of points held together by lengths, lying on a table that is the picture plane.
 * Units: the short side of the stage is 1; x to the right, y up, z towards the camera.
 */
const YANK_DT = 1 / 120;
/** From the camera to the table. The lens is chosen so that the table fills the stage exactly. */
const YANK_FAR = 1.95;

interface YankState {
  /** Where every point is, and how fast it goes. */
  p: Float32Array;
  v: Float32Array;
  /** 0 lying flat and untouched, 1 moving, 2 out of the picture. */
  mode: number;
  /** Who holds it: 0 nobody, 1 the score, 2 a finger, 3 a throw that carries on after the finger. */
  held: number;
  /** The place on the cloth (at rest) that is pinched, and how closed the fingers are. */
  gx: number; gy: number; grip: number;
  hx: number; hy: number; hz: number;
  ux: number; uy: number; uz: number;
  /** Seconds since the cloth was let go to lie down again, or -1. */
  back: number;
  /** The score's yank is put off by this much after a hand has played with the cloth. */
  late: number;
  /** 1 while the cloth is being thrown back. */
  thrown: number;
}

/** What the score asks for at a moment. */
interface YankCue { grip: number; pull: number; lift: number; fly: number; high: number; calm: number }
interface YankPlan {
  wide: number; tall: number;
  /** Direction of the pull, and the place that is pinched. */
  dx: number; dy: number; px: number; py: number;
  /** Distance the hand travels. */
  travel: number;
  weight: number; stiff: number; seed: number;
  /** When the yank begins, when the picture has changed, when the way back is over. */
  start: number; hold: number; end: number;
  cue: (t: number) => YankCue;
}
type YankWorld = ReturnType<typeof yankWorld>;

function yankWorld(plan: YankPlan) {
  const { wide, tall, dx, dy } = plan;
  const cell = Math.sqrt((wide * tall) / 2700);
  const nx = Math.round(wide / cell) + 1, ny = Math.round(tall / cell) + 1;
  const n = nx * ny;
  const lx = wide / (nx - 1), ly = tall / (ny - 1);
  const rx = new Float32Array(n), ry = new Float32Array(n), rough = new Float32Array(n);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i;
    rx[k] = (i / (nx - 1) - 0.5) * wide;
    ry[k] = (j / (ny - 1) - 0.5) * tall;
    rough[k] = hash(i, j, plan.seed) - 0.5;
  }
  const q = new Float32Array(n * 3);      // positions being solved for
  const w = new Float32Array(n);          // 0 = between the fingers
  const push = new Float32Array(n * 3);   // what evens out the folds of the thrown sheet
  const reach = new Float32Array(n);      // length of cloth between a point and the fingers

  const init = (): YankState => {
    const p = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) { p[k * 3] = rx[k]; p[k * 3 + 1] = ry[k]; }
    return { p, v: new Float32Array(n * 3), mode: 0, held: 0, gx: 0, gy: 0, grip: 0, hx: 0, hy: 0, hz: 0, ux: 0, uy: 0, uz: 0, back: -1, late: 0, thrown: 0 };
  };
  const clone = (s: YankState): YankState => ({ ...s, p: s.p.slice(), v: s.v.slice() });
  const flat = (s: YankState) => {
    for (let k = 0; k < n; k++) { s.p[k * 3] = rx[k]; s.p[k * 3 + 1] = ry[k]; s.p[k * 3 + 2] = 0; }
    s.v.fill(0);
    s.mode = 0; s.held = 0; s.back = -1; s.thrown = 0; s.grip = 0;
  };

  /** The highest point of cloth under a place on the stage (fractions, y down), or -1. */
  const under = (s: YankState, x: number, y: number): number => {
    if (s.mode === 2) return -1;
    const X = (x - 0.5) * wide, Y = (0.5 - y) * tall;
    let best = -1, top = -1;
    const near = cell * cell * 0.9;
    for (let k = 0; k < n; k++) {
      const z = s.p[k * 3 + 2], e = YANK_FAR / Math.max(0.2, YANK_FAR - z);
      const a = s.p[k * 3] * e - X, b = s.p[k * 3 + 1] * e - Y, d = a * a + b * b;
      if (d < near * e * e && z - d * 2 > top) { top = z - d * 2; best = k; }
    }
    return best;
  };

  /* ---- one length of thread between two points ---- */
  const run = (from: number, step: number, count: number, off: number, L: number, push: number, pull: number) => {
    const most = L * L;
    for (let c = 0, a = from | 0; c < count; c++, a = (a + step) | 0) {
      const b = (a + off) | 0, a3 = (a * 3) | 0, b3 = (b * 3) | 0;
      const X = q[b3] - q[a3], Y = q[b3 + 1] - q[a3 + 1], Z = q[b3 + 2] - q[a3 + 2];
      const dd = X * X + Y * Y + Z * Z, k = dd > most ? pull : push;
      if (k === 0 || dd < 1e-16) continue;
      const wa = w[a], wb = w[b], sum = wa + wb;
      if (sum === 0) continue;
      const e = ((1 - L / Math.sqrt(dd)) * k) / sum, ea = e * wa, eb = e * wb;
      q[a3] += X * ea; q[a3 + 1] += Y * ea; q[a3 + 2] += Z * ea;
      q[b3] -= X * eb; q[b3 + 1] -= Y * eb; q[b3 + 2] -= Z * eb;
    }
  };
  const diag = Math.hypot(lx, ly);
  const threads = (odd: boolean, bend: number, shear: number) => {
    // Alternate the order, or the sheet would creep towards one corner.
    if (odd) for (let j = 0; j < ny; j++) run(j * nx, 1, nx - 1, 1, lx, 1, 1);
    else for (let j = ny - 1; j >= 0; j--) run(j * nx + nx - 2, -1, nx - 1, 1, lx, 1, 1);
    if (odd) for (let j = 0; j < ny - 1; j++) run(j * nx, 1, nx, nx, ly, 1, 1);
    else for (let j = ny - 2; j >= 0; j--) run(j * nx, 1, nx, nx, ly, 1, 1);
    for (let j = 0; j < ny - 1; j++) {
      run(j * nx, 1, nx - 1, nx + 1, diag, shear, shear);
      run(j * nx + 1, 1, nx - 1, nx - 1, diag, shear, shear);
    }
    if (!bend) return;
    for (let j = 0; j < ny; j++) run(j * nx, 1, nx - 2, 2, lx * 2, bend, 0);
    for (let j = 0; j < ny - 2; j++) run(j * nx, 1, nx, nx * 2, ly * 2, bend, 0);
  };

  /* ---- cloth on cloth: layers keep a little distance, so a fold lies on the sheet and not in it ---- */
  const MASK = 8191, THICK = cell * 0.62, ROOM = THICK * 2;
  const from = new Int32Array(MASK + 2), who = new Int32Array(n), slotOf = new Int32Array(n);
  const slot = (x: number, y: number, z: number) => (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & MASK;
  const layers = () => {
    from.fill(0);
    for (let k = 0, o = 0; k < n; k++, o += 3) {
      const h = slot(Math.floor(q[o] / ROOM), Math.floor(q[o + 1] / ROOM), Math.floor(q[o + 2] / ROOM));
      slotOf[k] = h;
      from[h + 1]++;
    }
    for (let h = 0; h <= MASK; h++) from[h + 1] += from[h];
    for (let k = n - 1; k >= 0; k--) who[--from[slotOf[k] + 1]] = k;
    // from[h + 1] is now where slot h begins; it ends where the next one begins.
    for (let a = 0, o = 0; a < n; a++, o += 3) {
      if (q[o + 2] < THICK * 0.3) continue;
      const cx = Math.floor(q[o] / ROOM - 0.5), cy = Math.floor(q[o + 1] / ROOM - 0.5), cz = Math.floor(q[o + 2] / ROOM - 0.5);
      const ai = a % nx, aj = (a / nx) | 0;
      for (let e = 0; e < 8; e++) {
        const h = slot(cx + (e & 1), cy + ((e >> 1) & 1), cz + (e >> 2)), end = h < MASK ? from[h + 2] : n;
        for (let i = from[h + 1]; i < end; i++) {
          const b = who[i];
          if (b === a) continue;
          const r = b * 3, X = q[r] - q[o], Y = q[r + 1] - q[o + 1], Z = q[r + 2] - q[o + 2], dd = X * X + Y * Y + Z * Z;
          if (dd >= THICK * THICK || dd < 1e-14) continue;
          if (Math.abs((b % nx) - ai) < 3 && Math.abs(((b / nx) | 0) - aj) < 3) continue;
          const sum = w[a] + w[b];
          if (!sum) continue;
          const d = Math.sqrt(dd), m = ((d - THICK) / d / sum) * 0.7, ma = m * w[a], mb = m * w[b];
          q[o] += X * ma; q[o + 1] += Y * ma; q[o + 2] += Z * ma;
          q[r] -= X * mb; q[r + 1] -= Y * mb; q[r + 2] -= Z * mb;
        }
      }
    }
  };

  const pinch = (s: YankState, x: number, y: number) => {
    s.gx = x; s.gy = y; s.grip = 0;
    s.back = -1;
  };

  const PATCH = 0.12;
  function advance(s: YankState, t: number, input: InputTrack) {
    const dt = YANK_DT;
    /* ---- who has the cloth ---- */
    const touch: Touch = input.at(t);
    const played = input.touches.length > 0 && t >= input.touches[0].t;
    if (touch.down && s.held !== 2) {
      const k = under(s, touch.x, touch.y);
      if (k >= 0) {
        s.mode = 1; s.held = 2; s.thrown = 0;
        pinch(s, rx[k], ry[k]);
        s.hx = s.p[k * 3]; s.hy = s.p[k * 3 + 1]; s.hz = s.p[k * 3 + 2];
        s.ux = s.uy = s.uz = 0;
      }
    } else if (!touch.down && s.held === 2) {
      const fast = Math.hypot(s.ux, s.uy);
      const out = Math.abs(s.hx) > wide * 0.5 || Math.abs(s.hy) > tall * 0.5;
      if (fast > 1.1 || out) {
        s.held = 3;
        if (fast < 0.4) { s.ux = Math.abs(s.hx) * tall > Math.abs(s.hy) * wide ? Math.sign(s.hx) * 0.5 : 0; s.uy = s.ux ? 0 : Math.sign(s.hy) * 0.5; }
      } else { s.held = 0; s.back = 0; }
    }
    if (!played && t >= plan.hold - 1e-6 && !s.thrown) toss(s);
    const cue = plan.cue(s.thrown ? t : t - s.late);
    if (s.mode === 2) return;
    if (s.mode === 0) {
      if (t - s.late < plan.start - 1e-6 || s.thrown) return;
      s.mode = 1; s.held = 1;
      pinch(s, plan.px, plan.py);
      s.hx = plan.px; s.hy = plan.py; s.hz = 0;
    }
    const { p, v } = s;
    if (s.thrown && t >= plan.end - 0.03) return flat(s);

    /* ---- the hand ---- */
    let X = s.hx, Y = s.hy, Z = s.hz;
    if (s.held === 1) {
      X = plan.px + dx * cue.pull * plan.travel; Y = plan.py + dy * cue.pull * plan.travel; Z = cue.lift;
      s.grip = cue.grip;
    } else if (s.held === 2) {
      s.grip = Math.min(1, s.grip + dt / 0.16);
      const far = Math.hypot(X - s.gx, Y - s.gy);
      const lift = 0.05 + 0.24 * smooth(0, 0.7, far);
      const e = (YANK_FAR - s.hz) / YANK_FAR;
      const tx = (touch.x - 0.5) * wide * e, ty = (0.5 - touch.y) * tall * e;
      // Fingers reach the pointer smoothly although it only reports now and then.
      const k = 1 - Math.exp(-dt * 38);
      X += (tx - X) * k; Y += (ty - Y) * k; Z += (lift - Z) * (1 - Math.exp(-dt * 9));
    } else if (s.held === 3) {
      s.grip = 1;
      const fast = Math.max(1e-6, Math.hypot(s.ux, s.uy)), go = Math.min(9, fast + 26 * dt);
      X += (s.ux / fast) * go * dt; Y += (s.uy / fast) * go * dt; Z += (0.34 - Z) * (1 - Math.exp(-dt * 7));
    }
    if (s.held) {
      const soft = s.held === 2 ? 1 - Math.exp(-dt * 45) : 1;
      s.ux += ((X - s.hx) / dt - s.ux) * soft; s.uy += ((Y - s.hy) / dt - s.uy) * soft; s.uz = (Z - s.hz) / dt;
      s.hx = X; s.hy = Y; s.hz = Z;
    }

    /* ---- weight and air ---- */
    const airy = mix(2.6, 0.55, plan.weight), fall = 9.8 * mix(0.75, 1.05, plan.weight) * dt;
    const drag = Math.exp(-dt * mix(0.9, 0.35, plan.weight));
    // Thrown, the sheet is full of air: only broad folds live in it, small ones are gone before they are seen.
    const calm = s.thrown ? 0.12 : 0.06, even = s.thrown ? 0.03 + 0.05 * smooth(0.3, 0.7, cue.calm) : 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, o = k * 3;
      const a = (i ? k - 1 : k) * 3, b = (i < nx - 1 ? k + 1 : k) * 3, c = (j ? k - nx : k) * 3, d = (j < ny - 1 ? k + nx : k) * 3;
      const ax = p[b] - p[a], ay = p[b + 1] - p[a + 1], az = p[b + 2] - p[a + 2];
      const bx = p[d] - p[c], by = p[d + 1] - p[c + 1], bz = p[d + 2] - p[c + 2];
      let mx = ay * bz - az * by, my = az * bx - ax * bz, mz = ax * by - ay * bx;
      const m = Math.sqrt(mx * mx + my * my + mz * mz) || 1;
      mx /= m; my /= m; mz /= m;
      // Neighbours rub on each other: what trembles from thread to thread dies at once, what moves together does not.
      v[o] += (v[a] + v[b] + v[c] + v[d] - 4 * v[o]) * calm; v[o + 1] += (v[a + 1] + v[b + 1] + v[c + 1] + v[d + 1] - 4 * v[o + 1]) * calm; v[o + 2] += (v[a + 2] + v[b + 2] + v[c + 2] + v[d + 2] - 4 * v[o + 2]) * calm;
      if (even) for (let e = 0; e < 3; e++) push[o + e] = (p[a + e] + p[b + e] + p[c + e] + p[d + e] - 4 * p[o + e] - (e === 0 ? rx[a / 3] + rx[b / 3] - 2 * rx[k] : e === 1 ? ry[c / 3] + ry[d / 3] - 2 * ry[k] : 0)) * even;
      const vn = v[o] * mx + v[o + 1] * my + v[o + 2] * mz;
      const e = -vn * Math.min(0.5, airy * (0.6 + Math.abs(vn)) * dt * 1.6);
      v[o] = (v[o] + mx * e) * drag; v[o + 1] = (v[o + 1] + my * e) * drag; v[o + 2] = (v[o + 2] + mz * e) * drag - fall;
      w[k] = 1;
    }

    /* ---- lying down again: by hand, or after the throw ---- */
    if (s.back >= 0) {
      s.back += dt;
      if (s.back >= 0.95) { flat(s); s.late = t + 0.55 - plan.start; return; }
      const c = smooth(0, 0.7, s.back), rate = 3 + 17 * c, spring = rate * rate * dt * c, brake = Math.exp(-2 * rate * dt * c);
      for (let k = 0, o = 0; k < n; k++, o += 3) {
        const X = rx[k] - p[o], Y = ry[k] - p[o + 1];
        v[o] = (v[o] + X * spring) * brake; v[o + 1] = (v[o + 1] + Y * spring) * brake;
        v[o + 2] = (v[o + 2] + (Math.min(0.3, Math.sqrt(X * X + Y * Y) * 0.5) - p[o + 2]) * spring) * brake + fall * c;
      }
    } else if (s.thrown) {
      /* Air is caught under the sheet. It is pressed out from the hands towards the free edge, lifts that edge last, and is gone. */
      const c = smooth(0.7, 1, cue.fly), front = cue.calm * 1.45 - 0.15, last = smooth(0.72, 0.98, cue.calm), full = c * (1 - 0.3 * cue.calm), run = cue.calm * 5, slack = 1 - smooth(0.25, 0.85, cue.calm), deep = 0.085 * Math.sqrt(slack);
      // The sheet goes with the hands: it neither shoots past them nor springs back when they stop.
      const go = (side * (plan.cue(t - dt).fly - cue.fly) * long * 1.12) / dt, along = (1 - Math.exp(-dt * 7)) * (1 - smooth(0.0, 0.3, cue.calm));
      for (let k = 0, o = 0; k < n; k++, o += 3) {
        const u = 0.5 - (A[k] / long) * side, b = (B[k] / broad) * 2;
        v[o + ia] += (go - v[o + ia]) * along;
        const down = Math.max(last, 1 - smooth(-0.12, 0.3, u - front + 0.1 * b * Math.sin(plan.seed * 2.4))), up = 1 - down;
        const rate = 5 * c + 17 * down, spring = rate * rate * dt, brake = Math.exp(-(1.0 + 0.9 * down) * rate * dt);
        // What is still in the air has not opened quite as far yet: a few broad folds, and the edge a little short of its place.
        const X = A[k] + side * long * 0.05 * u * up * slack, Y = B[k] * (1 - 0.09 * up * slack), folds = Math.sin(B[k] * 13.5 + u * 5.2 + plan.seed - run) * 0.6 + Math.sin(B[k] * 5.3 - u * 12.5 + plan.seed * 2.7 + run) * 0.6;
        v[o + ia] = (v[o + ia] + (X - p[o + ia]) * spring) * brake; v[o + ib] = (v[o + ib] + (Y - p[o + ib]) * spring) * brake;
        // Highest in the middle; at the free edge some of it already gets away.
        const sail = (0.2 * (1 - 0.7 * b * b) * (1 - 0.45 * smooth(0.6, 1, u)) + deep * folds) * full * up, hold = c * up * 240;
        v[o + 2] = (v[o + 2] + (sail - p[o + 2]) * hold * dt) * Math.exp(-c * up * 17 * dt) + fall * c * up * 0.9;
        const most = -0.5 - 1.1 * u;
        if (v[o + 2] < most) v[o + 2] += (most - v[o + 2]) * 0.25;
        const press = (8 + 14 * down) * down;
        v[o + 2] = (v[o + 2] - p[o + 2] * press * press * dt) * Math.exp(-1.6 * press * dt) + fall * down;
      }
    }

    if (s.thrown) for (let k = 0; k < n * 3; k++) q[k] = p[k] + v[k] * dt + push[k];
    else for (let k = 0; k < n * 3; k++) q[k] = p[k] + v[k] * dt;

    /* ---- the fingers ---- */
    if (s.held) {
      const tight = 1 - 0.85 * s.grip;
      for (let k = 0; k < n; k++) {
        const o = k * 3, ax = rx[k] - s.gx, ay = ry[k] - s.gy, r = Math.sqrt(ax * ax + ay * ay);
        reach[k] = r;
        if (r < PATCH) {
          w[k] = 0;
          q[o] = s.hx + ax * tight; q[o + 1] = s.hy + ay * tight; q[o + 2] = Math.max(0, s.hz - r * 0.55 * s.grip);
        } else if (r < 0.6) q[o + 2] += rough[k] * 0.005 * s.grip * (1.08 - s.grip) * (1 - r / 0.6);
      }
    }
    if (s.thrown) hands(cue);

    /* ---- lengths ---- */
    const bend = s.thrown ? mix(0.3, 0.7, plan.stiff) : mix(0.0, 0.6, plan.stiff ** 1.5), shear = mix(0.08, 0.6, plan.stiff);
    for (let it = s.thrown ? 1 : 0; it < 3; it++) {
      threads((it & 1) === 0, it === 1 && !s.thrown ? 0 : bend, shear);
      if (s.thrown) lip(t - plan.hold);
      if (s.held) for (let k = 0; k < n; k++) {
        if (!w[k]) continue;
        // A yarn runs from the fingers to every point: nothing can lag further behind than it is long.
        const o = k * 3, ax = q[o] - s.hx, ay = q[o + 1] - s.hy, az = q[o + 2] - s.hz, d = Math.sqrt(ax * ax + ay * ay + az * az), most = reach[k] * 1.015;
        if (d > most) { const e = most / d; q[o] = s.hx + ax * e; q[o + 1] = s.hy + ay * e; q[o + 2] = s.hz + az * e; }
      }
      for (let o = 2; o < n * 3; o += 3) if (q[o] < 0) q[o] = 0;
    }

    // The thrown sheet never lies on itself; the pulled one is looked at every other step.
    if (!s.thrown && Math.round(t / dt) & 1) {
      layers();
      for (let o = 2; o < n * 3; o += 3) if (q[o] < 0) q[o] = 0;
    }

    /* The last fraction of a millimetre, where a real sheet would be stopped by friction, is walked home. */
    const left = s.thrown ? plan.end - 0.03 - t : s.back >= 0 ? 0.95 - s.back : 1;
    if (left < 0.25) {
      const e = Math.min(1, (1.6 * dt) / Math.max(left, dt));
      for (let k = 0, o = 0; k < n; k++, o += 3) { q[o] += (rx[k] - q[o]) * e; q[o + 1] += (ry[k] - q[o + 1]) * e; q[o + 2] -= q[o + 2] * e; }
    }

    /* ---- new speeds; the table rubs ---- */
    const rub = mix(1.2, 3.2, plan.weight) * dt;
    let seen = false;
    for (let k = 0; k < n; k++) {
      const o = k * 3;
      let a = (q[o] - p[o]) / dt, b = (q[o + 1] - p[o + 1]) / dt, c = (q[o + 2] - p[o + 2]) / dt;
      if (q[o + 2] < 0.0015 && left >= 0.25) {
        const fast = Math.sqrt(a * a + b * b), keep = fast > rub ? 1 - rub / fast : 0;
        a *= keep; b *= keep;
        q[o] = p[o] + a * dt; q[o + 1] = p[o + 1] + b * dt;
      }
      p[o] = q[o]; p[o + 1] = q[o + 1]; p[o + 2] = q[o + 2];
      v[o] = a; v[o + 1] = b; v[o + 2] = c;
      const e = YANK_FAR / Math.max(0.1, YANK_FAR - p[o + 2]);
      seen ||= (Math.abs(p[o]) * e < wide * 0.5 + 0.12 && Math.abs(p[o + 1]) * e < tall * 0.5 + 0.12) || (Math.abs(p[o]) < wide * 0.5 + 0.5 && Math.abs(p[o + 1]) < tall * 0.5 + 0.5);
    }
    if (!seen && !s.thrown) { s.mode = 2; s.held = 0; }
  }

  /* ---- the way back: two hands keep the near edge and send the far one over the table ---- */
  const across = Math.abs(dx) * tall >= Math.abs(dy) * wide * 0.8;
  const side = across ? Math.sign(dx || 1) : Math.sign(dy || 1);        // where it comes from
  const long = across ? wide : tall, broad = across ? tall : wide;
  const A = across ? rx : ry, B = across ? ry : rx, ia = across ? 0 : 1, ib = across ? 1 : 0;
  function toss(s: YankState) {
    flat(s);
    s.thrown = 1; s.mode = 1;
    const c = plan.cue(plan.hold), d = plan.cue(plan.hold + 0.02);
    const speed = (side * (c.fly - d.fly) * long * 1.12) / 0.02, up = (d.high - c.high) / 0.02;
    for (let k = 0; k < n; k++) {
      // u runs from the hands (0) to the free edge (1). It arrives bunched up in a few broad folds and opens in flight.
      const o = k * 3, u = 0.5 - (A[k] / long) * side, b = B[k];
      const wave = (Math.sin(b * 12.5 + u * 1.6 + plan.seed) * 0.03 + Math.sin(b * 7.1 - u * 2.3 + plan.seed * 2.7) * 0.03) * (1 - 0.6 * u);
      s.p[o + ia] = A[k] + side * ((1 - c.fly) * long * 1.12 + u * long * 0.03); s.p[o + ib] = B[k] * (0.86 - 0.04 * u);
      s.p[o + 2] = c.high + wave + Math.sin(u * 5.5) * 0.07;
      s.v[o + ia] = speed * (1 + 0.12 * u); s.v[o + ib] = B[k] * 0.35; s.v[o + 2] = up + Math.cos(u * 5.5) * 0.4;
    }
    for (let k = 0; k < n * 3; k++) q[k] = s.p[k];
    lip(0, 1);
    for (let k = 0; k < n * 3; k++) s.p[k] = q[k];
  }
  /* The free edge comes in turned up and over, lining outside. It rolls open on the way: the middle first, the corners last. */
  const na = across ? nx : ny, nb = across ? ny : nx, la = across ? lx : ly;
  const lead = Math.min(0.48, long * 0.4), rows = Math.max(3, Math.round(lead / la)), root = na - 1 - rows;
  const place = (m: number, c: number) => { const a = side > 0 ? na - 1 - m : m; return (across ? c * nx + a : a * nx + c) * 3; };
  const slopeA = new Float32Array(nb), slopeZ = new Float32Array(nb);
  function lip(age: number, firm = 0.55) {
    if (age > 0.75) return;
    for (let c = 0; c < nb; c++) { const o = place(root, c), h = place(root - 3, c); slopeA[c] = q[o + ia] - q[h + ia]; slopeZ[c] = q[o + 2] - q[h + 2]; }
    for (let pass = 0; pass < 4; pass++) for (const s of [slopeA, slopeZ]) {
      let before = s[0];
      for (let c = 1; c < nb - 1; c++) { const now = s[c]; s[c] = now * 0.5 + (before + s[c + 1]) * 0.25; before = now; }
    }
    for (let c = 0; c < nb; c++) {
      const b = (c / (nb - 1)) * 2 - 1, late = 0.1 * b * b + 0.05 * Math.sin(b * 2.2 + plan.seed);
      const turn = 3.7 * (1 - smooth(0.07, 0.46, age - late));
      // Once open it is kept from curling under until it lies down.
      const hold = firm * Math.max(smooth(0.0, 0.9, turn), 0.4 * (1 - smooth(0.55, 0.75, age)));
      const rise = clamp(slopeZ[c] / Math.max(1e-6, -slopeA[c] * side), -0.7, 0.7), l = Math.hypot(1, rise), ta = -side / l, tz = rise / l, back = side;
      const o = place(root, c);
      let x = q[o + ia], z = q[o + 2];
      for (let m = 1; m <= rows; m++) {
        const e = (m - 0.5) / rows, a = turn * e * e * (3 - 2 * e) * back, co = Math.cos(a) * la, si = Math.sin(a) * la;
        x += ta * co + tz * si; z += tz * co - ta * si;
        const i = place(root + m, c), k = hold * Math.min(1, m / rows * 3);
        q[i + ia] += (x - q[i + ia]) * k; q[i + 2] += (Math.max(0, z) - q[i + 2]) * k;
      }
    }
  }
  function hands(c: YankCue) {
    if (c.fly > 0.995) return;
    for (let k = 0; k < n; k++) {
      if (A[k] * side < long / 2 - 1e-4) continue;
      const u = Math.abs(B[k]) / broad * 2;
      if (u < 0.5 || u > 0.72) continue;
      const o = k * 3;
      w[k] = 0;
      q[o + ia] = A[k] + side * (1 - c.fly) * long * 1.12; q[o + ib] = B[k] * (0.8 + 0.2 * c.fly); q[o + 2] = Math.max(0, c.high);
    }
  }

  return { nx, ny, n, init, clone, advance, under, rx, ry };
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

/* ================================================================================= pieces/yank */

/**
 * Yank: the first picture is printed on satin that lies on the second one. Somebody pinches it, gathers
 * it, and pulls it off the table. What lies under it does not move. Then it is thrown back.
 */
const yankParams = {
  from: media('', '前'),
  to: media('', '後'),
  wait: num(0.9, '開始前停留', { min: 0, max: 4, unit: '秒' }),
  angle: num(-35, '抽走方向', { min: -180, max: 180, step: 1, unit: '°', hint: '0 = 往右，90 = 往上' }),
  pinch: num(-0.7, '捏起位置', { min: -1, max: 1, hint: '-1 捏遠端，整塊布翻面抽走；1 捏近端，平平滑出去' }),
  offset: num(0.2, '捏點偏移', { min: -1, max: 1, hint: '偏離中線多少，偏得越多布轉得越厲害' }),
  force: num(1, '抽的力道', { min: 0.5, max: 1.6, unit: '×', hint: '只改抽走那一下的快慢' }),
  weight: num(0.45, '布的重量', { min: 0, max: 1, hint: '0 = 薄絲，吃風、飄；1 = 厚緞，垂、快' }),
  stiff: num(0.3, '布的硬度', { min: 0, max: 1, hint: '低：細碎的皺褶；高：寬大的摺' }),
  sheen: num(0.8, '緞面光澤', { min: 0, max: 1.6, hint: '0 = 棉布' }),
  lining: color('#f0240a', '裡布顏色'),
  shadow: num(0.8, '影子', { min: 0, max: 1 }),
  shutter: num(200, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};
type YankOptions = Values<typeof yankParams>;

function yankScore(o: YankOptions): Score {
  const a = o.wait, held = a + 0.27, go = a + 0.4, gone = go + 0.8 / o.force, hold = gone + 2.0, land = hold + 0.55, end = hold + 1.55;
  return {
    tracks: {
      grip: { label: '捏緊', count: 1, keys: [{ t: a, v: 0, e: [0.4, 0.12, 0.5, 1] }, { t: held, v: 1 }] },
      pull: { label: '抽', count: 1, keys: [{ t: a, v: 0, e: [0.5, 0, 0.6, 0.8] }, { t: held, v: 0.03, e: [0.4, 0.3, 0.8, 0.7] }, { t: go, v: 0.058, e: [0.5, 0.05, 0.8, 0.66] }, { t: gone, v: 1 }] },
      lift: { label: '提起', count: 1, keys: [{ t: a, v: 0, e: [0.4, 0, 0.5, 1] }, { t: go, v: 0.16, e: [0.3, 0, 0.5, 1] }, { t: gone, v: 0.42 }] },
      fly: { label: '拋回', count: 1, keys: [{ t: hold, v: 0, e: [0.2, 0.45, 0.4, 1] }, { t: land, v: 1 }] },
      high: { label: '拋高', count: 1, keys: [{ t: hold, v: 0.36, e: [0.3, 0.2, 0.6, 1] }, { t: hold + 0.34, v: 0.56, e: [0.5, 0, 0.7, 1] }, { t: land + 0.42, v: 0 }] },
      calm: { label: '貼平', count: 1, keys: [{ t: land - 0.05, v: 0, e: [0.3, 0.2, 0.7, 0.85] }, { t: end - 0.03, v: 1 }] },
    },
    marks: [{ t: go, label: '抽' }, { t: gone, label: '離場' }, { t: land, label: '落下' }],
    hold,
    end,
  };
}

const YANK_LAMP = (() => { const l = [-0.78, 0.82, 0.86], d = Math.hypot(...l); return l.map((v) => v / d); })();
const YANK_MARGIN = 0.6;                     // how far around the stage shadows are still followed

function yankMount(host: Host<YankOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const cloth = g.program(yankVert, yankFrag);
  const cast = g.program(yankCastVert, yankCastFrag);
  const rush = g.program(yankRushVert, yankRushFrag);
  const blur = g.program(quadVert, yankBlurFrag);
  const copy = g.program(quadVert, yankCopyFrag);
  const scene = g.program(quadVert, yankSceneFrag);
  const plain = g.program(quadVert, yankPlateFrag);
  const near = [0, 1, 2, 3].map((i) => g.target(8, 8, { float: true, depth: !i }));
  const spare = [0, 1, 2, 3].map(() => g.target(8, 8, { float: true }));
  const flow = [0, 1, 2].map((i) => g.target(8, 8, { float: true, depth: !i }));
  const layer = g.target(8, 8, { float: true });
  const sum = g.target(8, 8, { float: true });

  /* ---- pictures: one texture each, filled again when the picture changes ---- */
  const crisp = gl.getExtension('EXT_texture_filter_anisotropic');
  let sharp = 0;
  const seen: Record<string, { version: number; tex: Tex }> = {};
  const picture = (key: 'from' | 'to'): Tex => {
    const plate = host.plate(key);
    const known = (seen[key] ??= { version: -1, tex: { tex: gl.createTexture()!, width: 0, height: 0 } });
    if (known.version !== plate.version) {
      known.version = plate.version;
      known.tex.width = plate.canvas.width;
      known.tex.height = plate.canvas.height;
      gl.bindTexture(gl.TEXTURE_2D, known.tex.tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, plate.canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      sharp = 0;
    }
    return known.tex;
  };

  /* ---- multisampled stage for clean edges ---- */
  const stage = gl.createFramebuffer()!, stageColor = gl.createRenderbuffer()!, stageDepth = gl.createRenderbuffer()!;
  const format = g.half ? gl.RGBA16F : gl.RGBA8;
  const offered = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
  const finest = Math.min(4, offered?.[0] ?? 0);
  let stageKey = '';
  const sizeStage = (w: number, h: number, n: number) => {
    const key = `${w} ${h} ${n}`;
    if (key === stageKey) return;
    stageKey = key;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, format, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, stageDepth);
  };

  let world: YankWorld | null = null;
  let sim: Sim<YankState> | null = null;
  let simKey = '';
  let meshes: Mesh[] = [];
  let wide = 1, tall = 1;
  let shown: YankState | null = null;
  let leaving = true;                   // the way back is being played, not a visitor's take
  const nodes: Tex = { tex: gl.createTexture()!, width: 1, height: 1 };
  let data = new Float32Array(0);

  function wake() {
    const o = host.opts, s = host.score;
    const short = Math.min(host.width, host.height);
    wide = host.width / short;
    tall = host.height / short;
    const key = JSON.stringify([wide, tall, o.angle, o.pinch, o.offset, o.weight, o.stiff, o.seed, s.hold, s.end, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    const turn = (o.angle * Math.PI) / 180, dx = Math.cos(turn), dy = Math.sin(turn);
    /* The pinch lies on a line across the table, along the pull; its ends are the edges. */
    const inset = 0.02, hw = wide / 2 - inset, hh = tall / 2 - inset;
    const sx = -dy * o.offset * Math.min(hw, hh), sy = dx * o.offset * Math.min(hw, hh);
    const away = (x: number, y: number, sign: number) => Math.min(
      Math.abs(dx) < 1e-6 ? 1e9 : ((dx * sign > 0 ? hw : -hw) - x) / (dx * sign), Math.abs(dy) < 1e-6 ? 1e9 : ((dy * sign > 0 ? hh : -hh) - y) / (dy * sign));
    const ahead = away(sx, sy, 1), behind = away(sx, sy, -1);
    const along = (o.pinch + 1) / 2 * (ahead + behind) - behind;
    const px = sx + dx * along, py = sy + dy * along;
    // Off the stage with everything that trails behind the hand.
    const longest = Math.max(...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) => Math.hypot(a * wide / 2 - px, b * tall / 2 - py)));
    const travel = ahead - along + longest + 0.55;
    world = yankWorld({
      wide, tall, dx, dy, px, py, travel, weight: o.weight, stiff: o.stiff, seed: o.seed,
      start: s.tracks.grip.keys[0].t, hold: s.hold, end: s.end,
      cue: (t) => ({ grip: at(s, 'grip', t), pull: at(s, 'pull', t), lift: at(s, 'lift', t), fly: at(s, 'fly', t), high: at(s, 'high', t), calm: at(s, 'calm', t) }),
    });
    sim = new Sim<YankState>({ dt: YANK_DT, every: 16, init: world.init, clone: world.clone, advance: world.advance }, host.input);
    shown = null;
    /* one square of the mesh to a square of the simulation while playing, four of them for a still */
    meshes.forEach((m) => m.dispose());
    meshes = [1, 2].map((fine) => {
      const w = (world!.nx - 1) * fine + 1, h = (world!.ny - 1) * fine + 1;
      const spots = new Float32Array(w * h * 2), index = new Uint32Array((w - 1) * (h - 1) * 6);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { spots[(j * w + i) * 2] = i / fine; spots[(j * w + i) * 2 + 1] = j / fine; }
      let n = 0;
      for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
        const a = j * w + i;
        index.set([a, a + 1, a + w, a + 1, a + w + 1, a + w], n);
        n += 6;
      }
      return g.mesh({ at: { size: 2, data: spots } }, ['at'], index);
    });
    nodes.width = world.nx + 2;
    nodes.height = (world.ny + 2) * 2;
    data = new Float32Array(nodes.width * nodes.height * 4);
    gl.bindTexture(gl.TEXTURE_2D, nodes.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, nodes.width, nodes.height, 0, gl.RGBA, gl.FLOAT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  }

  /** A little of the unevenness that comes from the squares of the simulation is ironed out before anyone sees it. */
  let even = new Float32Array(0), other = new Float32Array(0);
  function iron(src: Float32Array, W: YankWorld): Float32Array {
    const { nx, ny } = W;
    if (even.length !== src.length) { even = new Float32Array(src.length); other = new Float32Array(src.length); }
    even.set(src);
    for (let pass = 0; pass < 1; pass++) {
      other.set(even);
      for (let j = 0; j < ny; j++) for (let i = 1; i < nx - 1; i++) for (let e = 0, o = (j * nx + i) * 3; e < 3; e++, o++) other[o] = (even[o - 3] + even[o + 3]) * 0.25 + even[o] * 0.5;
      even.set(other);
      for (let j = 1; j < ny - 1; j++) for (let i = 0, o = j * nx * 3; i < nx * 3; i++, o++) even[o] = (other[o - nx * 3] + other[o + nx * 3]) * 0.25 + other[o] * 0.5;
    }
    // An edge has cloth on one side only and flutters more: it gets the iron three times again.
    const line = (first: number, step: number, count: number) => {
      for (let pass = 0; pass < 3; pass++) for (let e = 0; e < 3; e++) {
        let before = even[first * 3 + e];
        for (let c = 1; c < count - 1; c++) { const o = (first + c * step) * 3 + e, now = even[o]; even[o] = now * 0.5 + (before + even[o + step * 3]) * 0.25; before = now; }
      }
    };
    line(0, 1, nx); line((ny - 1) * nx, 1, nx); line(0, nx, ny); line(nx - 1, nx, ny);
    return even;
  }

  /** Points and speeds for the shaders, with a margin that carries on straight. Returns the top speed. */
  function pose(s: YankState, W: YankWorld): number {
    const { nx, ny } = W, w = nx + 2;
    let fast = 0;
    for (const [src, base] of [[iron(s.p, W), 0], [s.v, w * (ny + 2)]] as const) {
      for (let j = 0; j < ny; j++) {
        for (let i = 0; i < nx; i++) {
          const a = (j * nx + i) * 3, b = (base + (j + 1) * w + i + 1) * 4;
          data[b] = src[a]; data[b + 1] = src[a + 1]; data[b + 2] = src[a + 2];
          if (base) fast = Math.max(fast, src[a] * src[a] + src[a + 1] * src[a + 1] + src[a + 2] * src[a + 2]);
        }
        const l = (base + (j + 1) * w) * 4, r = l + (w - 1) * 4;
        for (let e = 0; e < 3; e++) { data[l + e] = 2 * data[l + 4 + e] - data[l + 8 + e]; data[r + e] = 2 * data[r - 4 + e] - data[r - 8 + e]; }
      }
      const low = base * 4, high = (base + (ny + 1) * w) * 4, row = w * 4;
      for (let e = 0; e < row; e++) { data[low + e] = 2 * data[low + row + e] - data[low + 2 * row + e]; data[high + e] = 2 * data[high - row + e] - data[high - 2 * row + e]; }
    }
    gl.bindTexture(gl.TEXTURE_2D, nodes.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, nodes.width, nodes.height, gl.RGBA, gl.FLOAT, data);
    return Math.sqrt(fast);
  }

  const sheet = (fine = false) => g.draw(meshes[fine ? 1 : 0]);

  return {
    // Both pictures are asked for at once, so the second one has arrived by the time it is uncovered.
    layout: () => { host.plate('from'); host.plate('to'); wake(); return 1; },
    onInput: (t) => sim?.forget(t),
    grab: (x, y) => !!world && !!shown && !shown.thrown && world.under(shown, x, y) >= 0,
    draw({ t, clock, still, quality }) {
      wake();
      const o = host.opts, s = host.score, W = world!;
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold - YANK_DT); }
      const state = sim!.at(clock);
      shown = state;
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      if (state.mode !== 1) {
        g.begin(null);
        plain.use({ src: picture(state.mode ? 'to' : 'from') });
        g.draw();
        return;
      }
      const print = picture('from'), under = picture('to');
      if (crisp && sharp !== (still ? 4 : 2)) { sharp = still ? 4 : 2; gl.bindTexture(gl.TEXTURE_2D, print.tex); gl.texParameterf(gl.TEXTURE_2D, crisp.TEXTURE_MAX_ANISOTROPY_EXT, sharp); }
      const lead = clock - Math.floor(clock / YANK_DT + 1e-6) * YANK_DT;
      const speed = pose(state, W);
      const w = g.canvas.width, h = g.canvas.height;
      const lens = [wide / 2, tall / 2, YANK_FAR];
      const field = [wide / 2 + YANK_MARGIN, tall / 2 + YANK_MARGIN, 0, 0];
      const grid = [W.nx, W.ny];

      /* the sheet seen from the light, and ever softer copies of that */
      const fine = still && quality > 0.5 ? 220 : 100, dense = still && quality > 0.5, span = dense ? 4 : 3;
      const soft = [1, still ? 1 : 2, still ? 2 : 3, 4];
      near.forEach((m, i) => {
        const k = soft[i], a = Math.max(8, Math.round((field[0] * 2 * fine) / k)), b = Math.max(8, Math.round((field[1] * 2 * fine) / k));
        g.resize(m, a, b);
        if (i) g.resize(spare[i], a, b);
      });
      g.begin(near[0]);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      cast.use({ nodes, grid, span: 3, moment: lead, toLight: YANK_LAMP, field });
      sheet();
      gl.disable(gl.DEPTH_TEST);
      [0.010, 0.035, 0.11].forEach((sigma, i) => {
        const k = sigma / 1.75;
        g.begin(spare[i + 1]); blur.use({ src: near[i], dir: [k / field[0] / 2, 0] }); g.draw();
        g.begin(near[i + 1]); blur.use({ src: spare[i + 1], dir: [0, k / field[1] / 2] }); g.draw();
      });

      /* the cloth, several times while the shutter is open */
      const open = o.shutter / 360 / 24, smear = speed * open * h / tall;
      const n = smear < 1.5 ? 1 : still ? Math.round(clamp(smear / 7, 2, 2 + 10 * quality)) : g.half ? 1 : Math.round(clamp(smear / 14, 2, 2 + 3 * quality));
      g.resize(layer, w, h);
      if (n > 1) { g.resize(sum, w, h); g.begin(sum); }
      sizeStage(w, h, finest);
      for (let i = 0; i < n; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
        gl.viewport(0, 0, w, h);
        gl.clearColor(0, 0, 0, 0);
        gl.depthMask(true);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        cloth.use({
          nodes, grid, span, moment: lead + (n > 1 ? ((i + 0.5) / n - 0.5) * open : 0), lens, print, near1: near[1], near2: near[2], near3: near[3], toLight: YANK_LAMP,
          lining: linear(o.lining).slice(0, 3), field, fingers: [state.gx, state.gy, state.thrown ? 0 : state.grip * (state.back < 0 ? 1 : clamp(1 - state.back * 3))], size: [wide, tall], sheen: o.sheen, shade: o.shadow, threads: 420 * tall,
        });
        sheet(dense);
        gl.disable(gl.DEPTH_TEST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, layer.fbo);
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        if (n > 1) { g.begin(sum, null); g.blend('add'); copy.use({ src: layer, weight: 1 / n }); g.draw(); g.blend('off'); }
      }
      /* between two of those moments the picture is drawn out along its own movement */
      const gap = g.half && smear >= 1.5 ? open / n : 0;
      if (gap) {
        const flowing = still ? 90 : 56;
        const a = Math.max(8, Math.round((flowing * wide) / Math.min(wide, tall))), b = Math.max(8, Math.round((flowing * tall) / Math.min(wide, tall)));
        flow.forEach((m) => g.resize(m, a, b));
        g.begin(flow[0]);
        gl.enable(gl.DEPTH_TEST);
        rush.use({ nodes, grid, span: 3, moment: lead, lens });
        sheet();
        gl.disable(gl.DEPTH_TEST);
        const k = 0.03 / 1.75;
        g.begin(flow[1]); blur.use({ src: flow[0], dir: [k / wide, 0] }); g.draw();
        g.begin(flow[2]); blur.use({ src: flow[1], dir: [0, k / tall] }); g.draw();
      }
      g.begin(null);
      scene.use({ gap, taps: still ? 12 : 8, rush: flow[2], under, cloth: (n > 1 ? sum : layer) as Target, near1: near[1], near2: near[2], near3: near[3], toLight: YANK_LAMP, lens, field, shade: o.shadow });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

const yank = define({
  id: 'yank',
  params: yankParams,
  media: mediaKit,
  score: yankScore,
  mount: yankMount,
  poster: 0.42,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 4,
  say: () => '',
});

export type { Piece, ScoreEdit, Key, Ease };
export { yank };
