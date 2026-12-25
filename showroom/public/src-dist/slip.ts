/**
 * 收據  Slip
 * 訂單一行一行印出來，合計最後到；看完，從一邊撕掉。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { slip } from './slip';
 *   const piece = slip('#stage', { name: '' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 slip.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={slip} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 0.77:1。
 * 字體　`font` 和 `mono` 只寫字重與字體名稱，不寫字級。字體要由頁面載入，沒載入就用系統字體。
 * 環境　需要 WebGL2。沒有、或顯示卡中途斷線時，同樣的字改用 Canvas 2D 繼續動，piece.failed 是 true，piece.why 寫原因；接得回來就自動接回。一頁最好不超過八件。
 * 手勢　拖曳與輕點會錄進時間軸，循環時回到示範動作；不要互動就設 interactive: false。
 * 無障礙　系統開了「減少動態效果」時不自動播放，停在代表畫面；程式呼叫 play() 仍然會播。
 *
 * 方法　play() pause() replay() seek(秒) set({ 選項 }) destroy()　seek(秒, true) 會立刻畫完才返回
 * 讀取　time duration playing score failed why　rate 可寫　await piece.ready 等到字體與第一格就緒
 * 事件　piece.on('end', fn) 會傳回取消用的函式：ready play pause tick loop end take change fail recover
 * 輸出　ghost(秒) 取一格，capture({ width, height, fps }, 每格呼叫) 逐格輸出
 * 時間　傳 score: { tracks: { 軌道: { keys: [{ t: 秒, v: 值, e: 曲線 }] } } } 改節奏；曲線是 [x1, y1, x2, y2]、{ spring: [次數, 阻尼] }、'linear' 或 'hold'
 * 軌道　feed 出紙、camera 鏡頭、light 掃光、pull 撕、next 下一張
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 用在結帳後的訂單摘要或一則通知；看完撕掉，就等於關閉。
 * · 操作模式寬 300 px 以上，320×420 放五行明細最舒服；高度只有 240 時，標題和合計會自動併成一行。
 * · 值是「撕掉了沒」：變成 true 時就把元件移走。留著的話，先換好內容，再 set({ value: false }) 印下一張。
 * · 想在出現時才印：用 value: true 建立，接著 set({ value: false })。手機上要橫著拉，直著滑是捲動頁面。
 *
 * 選項
 *   live         false                 true | false              操作模式：關掉示範，靜止等人操作；放進產品時打開
 *   disabled     false                 true | false              停用：顯示目前的值，但不能操作
 *   name         ''                    文字                      表單名稱：填了之後，外層 <form> 送出時會帶上目前的值
 *   value        false                 true | false              已撕下：操作模式用：關 = 印好掛著，開 = 撕掉了；從開改成關會印下一張
 *   lines        文字，最多 900 字                               明細：每行「名稱 | 數量 | 金額」，後兩格可以不填
 *                'Oak | 3 kg | 18.00\nSteel | 4 m | 9.50\nHands | 6 h | 132.00\nRoad | 410 km | 21.00\nUs | 1 | 39.50'
 *   title        'One chair\nNo. 0412'  文字，最多 160 字         標題：第一行大，其餘小
 *   total        'Total'               文字，最多 40 字          合計：金額自動加總；寫成「Total | 99.00」就用你給的；留空不印
 *   currency     'EUR'                 文字，最多 12 字          幣別
 *   columns      28                    20–44 字                  紙寬：一行排幾個小字；字多，紙就寬、字就小
 *   curl         0.8                   -1.4–1.6                  捲度：紙捲留下的彎：正的往前翹，負的往後捲
 *   pull         1                     0.5–2 ×                   撕開力道：要拉多遠才會撕開
 *   paper        '#f4f4f2'             顏色                      紙色
 *   ink          '#0a0a0a'             顏色                      字色
 *   accent       '#f0240a'             顏色                      合計顏色：鍵盤停在上面時，出紙口也用這個顏色
 *   ground       '#0a0a0a'             顏色或 'transparent'      底色
 *   font         字重與字體名稱                                  大字字體
 *                '700 "Helvetica Neue", Helvetica, Arial, "Noto Sans TC", sans-serif'
 *   mono         字重與字體名稱                                  小字字體
 *                '400 ui-monospace, "SF Mono", Menlo, Consolas, "Noto Sans TC", monospace'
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

/* ================================================================================== core/media */

/**
 * Pictures from outside. A transition is given two of them, and gets each back as a plate: a canvas of
 * exactly the stage's size, already cropped to fill it. One texture upload, and 0..1 is the whole stage.
 */
type Picture = HTMLImageElement | HTMLCanvasElement | HTMLVideoElement | ImageBitmap | OffscreenCanvas;
/** The address of an image or a film, something already loaded, or a name given to provide(). Empty: a plain card. */
type Media = string | Picture;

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

/* =========================================================================== pieces/slip/score */

/** One line of the order: what, how much of it, for how much. */
interface SlipItem { name: string; count: string; price: string }
interface SlipOrder { items: SlipItem[]; title: string[]; label: string; sum: string; unit: string }

/** '1,250.00' → 1250, '—' → nothing. */
const slipAmount = (s: string) => {
  const bare = s.replace(/[\s,_']/g, '');
  const hit = /^[^\d+\-−.]*([+\-−]?)[^\d.]*(\d*\.?\d+)\D*$/.exec(bare);
  return hit ? (hit[1] && hit[1] !== '+' ? -1 : 1) * Number(hit[2]) : null;
};

/** 'Espresso | 2 | 6.00' per line; the sum is worked out unless it was written behind the word for it. */
function slipOrder(o: { lines: string; title: string; total: string; currency: string }): SlipOrder {
  const cells = (s: string) => s.split(/[|｜]/).map((c) => c.trim());
  const items = o.lines.split('\n').filter((l) => l.trim()).slice(0, 40).map((l) => {
    const [name, a = '', b] = cells(l);
    return b === undefined ? { name, count: '', price: a } : { name, count: a, price: b };
  });
  const [label, given = ''] = cells(o.total);
  let sum = given;
  if (!given && label) {
    let all = 0, places = 0, found = false;
    for (const { price } of items) {
      const v = slipAmount(price);
      if (v === null) continue;
      found = true;
      all += v;
      places = Math.max(places, (/\.(\d+)/.exec(price)?.[1] ?? '').length);
    }
    if (found) sum = `${all < 0 ? '−' : ''}${Math.abs(all).toFixed(places).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`;
  }
  return { items, title: o.title.split('\n').map((l) => l.trim()).filter(Boolean), label: sum ? label : '', sum, unit: sum ? o.currency.trim() : '' };
}

const SLIP_RIP = 0.17;        // seconds from one edge of the paper to the other
/** Stops after a line, as parts of the longest: short, none, long, none … */
const slipRests = [0.5, 0.12, 1, 0.12, 0.62, 0.12, 0.12, 1];

/**
 * The feed counts rows, not millimetres: 0 the blank tongue of an empty slot, 1 the title, where the film
 * starts and ends, then every line from the last to the first, then the total, then the blank that brings
 * the paper to the teeth. In `next`, -1 is the stub the tear has left.
 */
function slipScore(o: { lines: string; title: string; total: string; currency: string }): Score {
  const order = slipOrder(o), n = order.items.length;
  const feed: Score['tracks'][string]['keys'] = [{ t: 0, v: 1, e: 'hold' }];
  let t = 0.42, row = 1;
  const go = (by: number, takes: number, rest: number) => {
    feed.push({ t, v: row, e: [0.3, 0.1, 0.6, 1] });
    t += takes;
    row += by;
    feed.push({ t, v: row, e: 'hold' });
    t += rest;
  };
  if (n) {
    const rest = slipRests, sum = Array.from({ length: n - 1 }, (_, i) => rest[i % rest.length]).reduce((a, b) => a + b, 0);
    const step = Math.min(0.1, 1.5 / n), pause = Math.min(0.46, sum ? (2.35 - n * step) / sum : 0);
    for (let i = 0; i < n; i++) go(1, step, i < n - 1 ? Math.max(0, pause * rest[i % rest.length]) : 0);
  }
  if (order.sum) { t += 0.46; go(1, 0.44, 0.2); } else { t += 0.2; row++; }
  go(1, 0.1, 0);
  const done = t, hold = done + 2.05, tear = hold + 0.5, gone = tear + 0.75, end = hold + 2.4;
  return {
    tracks: {
      feed: { label: '出紙', count: 1, unit: '行', keys: feed },
      camera: { label: '鏡頭', count: 1, keys: [{ t: 0, v: 0, e: [0.45, 0, 0.35, 1] }, { t: done + 0.1, v: 0.94, e: [0.2, 0.4, 0.5, 1] }, { t: hold + 0.3, v: 1, e: [0.6, 0, 0.3, 1] }, { t: end, v: 0 }] },
      light: { label: '掃光', count: 1, keys: [{ t: 0, v: 0, e: [0.4, 0, 0.6, 1] }, { t: done, v: 0.35, e: [0.45, 0, 0.4, 1] }, { t: hold + 0.2, v: 1, e: [0.5, 0, 0.5, 1] }, { t: end - 0.1, v: 0 }] },
      pull: { label: '撕', count: 1, keys: [{ t: hold, v: 0, e: [0.5, 0, 0.75, 0.6] }, { t: tear, v: 1, e: [0.45, 0.1, 0.5, 0.85] }, { t: gone, v: 2 }] },
      next: { label: '下一張', count: 1, unit: '行', keys: [{ t: tear + 0.98, v: -1, e: [0.3, 0.1, 0.6, 1] }, { t: tear + 1.08, v: 0, e: 'hold' }, { t: tear + 1.26, v: 0, e: [0.3, 0.1, 0.6, 1] }, { t: tear + 1.48, v: 1 }] },
    },
    marks: [...(order.sum ? [{ t: done - 0.74, label: '合計' }] : []), { t: tear, label: '撕開' }],
    hold,
    end,
  };
}
/** When the film tears: `pull` has come as far as the paper goes. */
const slipTearAt = (s: Score) => s.tracks.pull.keys.find((k) => k.v >= 1)?.t ?? s.hold;
const slipScript = (_: unknown, s: Score): Signal[] => [{ t: s.hold, value: true }];

/* ================================================================================ core/control */

/** What a component can hold: a number, on or off, one of a list, or words. */
type Held = number | boolean | string;

/** Every component understands these on top of its own options. Spread them into `params`. */
const controlParams = {
  live: flag(false, '操作模式', { hint: '關掉示範，靜止等人操作；放進產品時打開' }),
  disabled: flag(false, '停用', { hint: '顯示目前的值，但不能操作' }),
  name: text('', '表單名稱', { hidden: true, hint: '填了之後，外層 <form> 送出時會帶上目前的值' }),
} satisfies Params;
type ControlOptions = CommonOptions & { value: any; live: boolean; disabled: boolean; name: string };

interface ControlSpec<O> {
  /**
   * Which native control stands behind the picture.
   * 'range' a number, 'switch' on or off, 'choice' a position in a list (0, 1, 2 …),
   * 'text' words, 'button' something held down: its signals say pressed or not, its value says whether it has gone off.
   */
  kind: 'range' | 'switch' | 'choice' | 'text' | 'button';
  /** Its name for someone who cannot see it. */
  label(o: O): string;
  range?(o: O): { min: number; max: number; step: number };
  choices?(o: O): string[];
  /** Clean up what was typed. */
  accept?(typed: string, o: O): string;
  /** Which keyboard a phone brings up. */
  keys?: 'numeric' | 'text';
  /** How a value is read out: '3 分 20 秒' instead of 200. */
  spoken?(value: Held, o: O): string;
}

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

/**
 * The picture is a canvas; the control behind it is a real <input> nobody sees. The browser brings the
 * keyboard, screen readers, phone keyboards, <form> and `input` events with it, and none of it is imitated here.
 */
function control<O>(spec: ControlSpec<O>): ControlKit<O> {
  return ({ root, opts, send, focus }) => {
    const box = document.createElement(spec.kind === 'choice' ? 'fieldset' : 'div');
    box.style.cssText = 'position:absolute;inset:0;margin:0;padding:0;border:0;min-width:0;opacity:0;pointer-events:none;overflow:hidden;';
    // 16px: below that iOS zooms the page when a field gets the focus.
    const hide = 'position:absolute;left:0;bottom:0;width:100%;height:100%;margin:0;font-size:16px;';
    const id = `overshoot-${Math.random().toString(36).slice(2, 9)}`;
    let quiet = false; // our own doing, not a hand's
    let last: Held = '';
    let made = '';
    let byHand = false; // focused by a click or a finger: no ring, until a key is pressed
    let fields: (HTMLInputElement | HTMLButtonElement)[] = [];
    const o = () => opts() as O & ControlOptions;

    const clean = (value: Held): Held => {
      const r = spec.range?.(opts());
      if (spec.kind === 'range' && r) {
        const v = Number(value) || 0;
        const n = Math.round((v - r.min) / r.step) * r.step + r.min;
        return Number(Math.max(r.min, Math.min(r.max, n)).toFixed(6));
      }
      if (spec.kind === 'choice') return Math.max(0, Math.min((spec.choices?.(opts()).length ?? 1) - 1, Math.round(Number(value) || 0)));
      if (spec.kind === 'text') return spec.accept ? spec.accept(String(value), opts()) : String(value);
      return !!value;
    };
    const build = () => {
      box.replaceChildren();
      const make = (type: string) => {
        const f = document.createElement('input');
        f.type = type;
        f.style.cssText = hide;
        box.append(f);
        return f;
      };
      if (spec.kind === 'button') {
        const b = document.createElement('button');
        b.type = 'button';
        b.style.cssText = hide;
        box.append(b);
        let pressed = false;
        const hold = (down: boolean) => { if (pressed !== down) { pressed = down; send(down); } };
        const press = (down: boolean) => (e: KeyboardEvent) => {
          if (e.key !== ' ' && e.key !== 'Enter') return;
          e.preventDefault();
          hold(down);
        };
        b.addEventListener('keydown', press(true));
        b.addEventListener('keyup', press(false));
        b.addEventListener('blur', () => hold(false));
        fields = [b];
      } else if (spec.kind === 'choice') {
        fields = (spec.choices?.(opts()) ?? []).map((name, i) => {
          const f = make('radio');
          f.name = o().name || id;
          f.value = String(i);
          f.setAttribute('aria-label', name);
          return f;
        });
      } else {
        const f = make({ range: 'range', switch: 'checkbox', text: 'text' }[spec.kind]);
        if (spec.kind === 'switch') f.setAttribute('role', 'switch');
        if (spec.kind === 'text') { f.autocomplete = 'off'; f.spellcheck = false; f.inputMode = spec.keys ?? 'text'; }
        fields = [f];
      }
      for (const f of fields) {
        f.addEventListener('focus', focus);
        f.addEventListener('blur', () => { byHand = false; focus(); });
        f.addEventListener('keydown', () => { if (byHand) { byHand = false; focus(); } });
      }
    };
    let composing = false; // Chinese, Japanese and Korean are typed in drafts: wait for the word
    const read = () => {
      if (quiet || composing) return;
      const f = fields[0] as HTMLInputElement;
      if (!f || spec.kind === 'button') return;
      const v = spec.kind === 'switch' ? f.checked : spec.kind === 'choice' ? (fields as HTMLInputElement[]).findIndex((x) => x.checked) : spec.kind === 'range' ? Number(f.value) : f.value;
      const ok = clean(v);
      if (spec.kind === 'text' && f.value !== ok) f.value = String(ok);
      last = ok;
      send(ok);
    };
    box.addEventListener('compositionstart', () => { composing = true; });
    box.addEventListener('compositionend', () => { composing = false; read(); });
    box.addEventListener('input', read);

    const show = (value: Held, told: boolean) => {
      const sign = JSON.stringify([o().live, o().name, spec.choices?.(opts())]);
      if (!o().live) { box.remove(); made = ''; return; }
      if (sign !== made) { made = sign; build(); if (!box.isConnected) root.prepend(box); }
      quiet = true;
      const words = spec.spoken?.(value, opts());
      if (spec.kind === 'choice') {
        box.setAttribute('role', 'radiogroup');
        box.setAttribute('aria-label', spec.label(opts()));
      }
      fields.forEach((f, i) => {
        f.disabled = o().disabled;
        if (spec.kind === 'button') { f.textContent = spec.label(opts()) + (words ? ` ${words}` : ''); return; }
        const x = f as HTMLInputElement;
        if (spec.kind !== 'choice') { x.setAttribute('aria-label', spec.label(opts())); x.name = o().name; }
        if (spec.kind === 'range') {
          const r = spec.range!(opts());
          x.min = String(r.min); x.max = String(r.max); x.step = String(r.step);
          if (words) x.setAttribute('aria-valuetext', words);
        }
        if (spec.kind === 'switch') x.checked = !!value;
        else if (spec.kind === 'choice') x.checked = i === value;
        else if (!composing && x.value !== String(value)) x.value = String(value);
      });
      if (told && value !== last && fields[0]) fields[spec.kind === 'choice' ? Number(value) : 0]?.dispatchEvent(new Event('input', { bubbles: true }));
      last = value;
      quiet = false;
    };
    const field = () => (spec.kind === 'choice' ? (fields as HTMLInputElement[]).find((f) => f.checked) : fields[0]);
    return {
      get focused() {
        const f = field();
        return !!f && document.activeElement === f && (spec.kind === 'text' || !byHand);
      },
      clean,
      show,
      take() { const f = field(); if (f && document.activeElement !== f) { byHand = true; f.focus({ preventScroll: true }); } },
      dispose() { box.remove(); },
    };
  };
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

/* ========================================================================= pieces/slip/shaders */

/** The paper between its rungs: a cubic B-spline along each rail, a straight line across. */
const slipSurface = `
layout(location = 0) in vec2 at;        // across 0..1, along 0..1
uniform sampler2D nodes;                // per strip four rows: left and right rail, their speeds
uniform float base, step1, reach, moment;
uniform vec3 eye, right, up, ahead;
uniform vec2 mid, zoom;
uniform vec3 rip;                       // how far the tear has come, from which side, where the paper was cut
uniform vec2 outward;                   // the way the slot points
vec3 rail(float r, float line, out vec3 dir, out vec3 speed) {
  float i = floor(r), f = r - i, g = 1.0 - f;
  int c = int(i) + 1, row = int(base + line + 0.5);
  vec3 a = texelFetch(nodes, ivec2(c - 1, row), 0).xyz, b = texelFetch(nodes, ivec2(c, row), 0).xyz;
  vec3 d = texelFetch(nodes, ivec2(c + 1, row), 0).xyz, e = texelFetch(nodes, ivec2(c + 2, row), 0).xyz;
  dir = (-g * g * a + (3.0 * f * f - 4.0 * f) * b + (1.0 + 2.0 * f - 3.0 * f * f) * d + f * f * e) * 0.5;
  speed = mix(texelFetch(nodes, ivec2(c, row + 2), 0).xyz, texelFetch(nodes, ivec2(c + 1, row + 2), 0).xyz, f);
  return (g * g * g * a + (3.0 * f * f * f - 6.0 * f * f + 4.0) * b + (1.0 + 3.0 * f + 3.0 * f * f - 3.0 * f * f * f) * d + f * f * f * e) / 6.0;
}
void sheet(out vec3 p, out vec3 along, out vec3 across, out vec3 speed, out vec2 su) {
  float s = at.y * reach, r = s / step1;
  vec3 d0, d1, v0, v1, l = rail(r, 0.0, d0, v0), q = rail(r, 1.0, d1, v1);
  p = mix(l, q, at.x); along = mix(d0, d1, at.x); across = q - l; speed = mix(v0, v1, at.x);
  // Paper that has just left the roll is a little hollow across.
  float bow = 0.018 * smoothstep(0.0, 0.5, rip.z - s), x = at.x * 2.0 - 1.0;
  vec3 n = normalize(cross(across, along));
  p += n * bow * (x * x - 0.33);
  across += n * bow * 4.0 * x;
  // While it tears, the part that still holds is held where it was.
  if (rip.x < 1.0) {
    float w = rip.y < 0.0 ? at.x : 1.0 - at.x, k = smoothstep(rip.x - 0.02, rip.x + 0.16, w) * exp(-(rip.z - s) * 6.0);
    vec3 was = vec3(at.x - 0.5, -(rip.z - s) * outward.x, (rip.z - s) * outward.y);
    p = mix(p, was, k);
    along = mix(along, vec3(0.0, outward.x, -outward.y) * step1, k);
    across = mix(across, vec3(1.0, 0.0, 0.0), k);
    speed *= 1.0 - k;
  }
  p += speed * moment;
  su = vec2(at.x, s);
}
vec4 seen(vec3 p) {
  vec3 q = p - eye;
  float far = dot(q, ahead), d = length(eye);
  return vec4((mid.x * 2.0 - 1.0) * far + 2.0 * zoom.x * dot(q, right), (1.0 - mid.y * 2.0) * far + 2.0 * zoom.y * dot(q, up), ((far - d) / 3.5) * far, far);
}
`;

/** Where the paper gives way: never along a line. Positive is below the teeth. */
const slipTorn = `
float slipHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float slipNoise(float x, float k) { float i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); return mix(slipHash(vec2(i, k)), slipHash(vec2(i + 1.0, k)), f); }
float slipEdge(float u, float seed) {
  float away = slipNoise(u * 3.1 + 0.3, seed) * 0.62 + slipNoise(u * 8.0, seed + 3.0) * 0.38;
  away = smoothstep(0.25, 0.85, away);
  float teeth = abs(fract(u * 46.0) - 0.5) * 2.0;
  float rough = slipNoise(u * 110.0, seed + 5.0) * 0.6 + slipNoise(u * 260.0, seed + 7.0) * 0.4;
  return 0.006 + away * 0.042 + teeth * 0.011 * (1.0 - 0.75 * away) + rough * (0.003 + 0.007 * away);
}
`;
const slipFlagged = `
/** A flag stands beside the lamp. Its edge is straight; what it falls on is not. */
float slipFlag(vec3 p, vec3 lamp, vec4 flag) {
  vec3 d = p - lamp;
  return flag.w < 0.0 ? 1.0 : mix(flag.w, 1.0, smoothstep(-0.006, 0.006, dot(d / length(d), flag.xyz)));
}
`;

const slipVert = `#version 300 es
precision highp float;
precision highp sampler2D;
${slipSurface}
out vec3 pos, nrm, cross0;
out vec2 su;
void main() {
  vec3 p, along, across, speed;
  sheet(p, along, across, speed, su);
  pos = p;
  nrm = normalize(cross(across, along));
  cross0 = normalize(across);
  gl_Position = seen(p);
}`;

const slipFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec3 pos, nrm, cross0;
in vec2 su;
uniform sampler2D print, near1, near2;
uniform vec3 eye, lamp, paper, ink, accent, rip;
uniform vec4 field;                     // the shadow map: centre and half size on the wall
uniform vec3 hot;                       // the coloured rows, and where they begin
uniform vec2 tall;                      // length of the print and of the visible paper
uniform vec4 flagged;                   // the edge of the flag, and how much light gets past it
uniform vec4 pinch;                     // where the hand holds it (across, along), how hard, which edge carries it
uniform float seed, lip, wall, dim, expo, off;     // off: this is the part that was torn away
out vec4 o;
${glslKit}${slipTorn}${slipFlagged}
void main() {
  float u = su.x, s = su.y;
  /* ---- both ends are torn ---- */
  float foot = 1.0, head = 1.0;
  if (s < 0.1) foot = s - 0.075 + slipEdge(u, seed);
  float behind = rip.x - (rip.y < 0.0 ? u : 1.0 - u);       // how far the tear is past this place
  if (off > 0.5 && rip.z - s < 0.1 && behind > 0.0) head = rip.z - s - slipEdge(u, seed) * smoothstep(0.0, 0.1, behind);
  if (off < 0.5 && behind < 0.0) foot = -1.0;               // still one sheet: the other part is drawn
  float px = max(fwidth(s), 1e-5);
  float rim = min(u, 1.0 - u) / max(fwidth(u), 1e-5);
  float cover = clamp(foot / px + 0.5, 0.0, 1.0) * clamp(rim + 0.35, 0.0, 1.0);
  cover *= clamp(head / px + 0.5, 0.0, 1.0);
  if (cover < 0.02) discard;

  vec3 V = normalize(eye - pos), N = normalize(nrm), A = normalize(cross0);
  bool back = dot(N, V) < 0.0;
  /* folds between the corner that carries the pull and the fingers */
  if (pinch.z > 0.01) {
    vec2 corner = vec2(pinch.w < 0.0 ? 0.03 : 0.97, tall.y), here = vec2(u, s), to = pinch.xy - corner;
    float len = max(length(to), 0.05);
    vec2 d = to / len, q = here - corner;
    float a = dot(q, d) / len, x = dot(q, vec2(-d.y, d.x)), w = 0.035 + 0.10 * clamp(a, 0.0, 1.0);
    float body = smoothstep(-0.05, 0.12, a) * (1.0 - smoothstep(0.75, 1.15, a)), k = x / w;
    float tilt = (sin(k * 2.6 + 0.6) * 0.75 + sin(k * 5.3 + 2.0) * 0.3) * exp(-k * k * 0.32) * body;
    // and a hard crease along the teeth, on the side that has no pull on it
    float slack = pinch.w < 0.0 ? u : 1.0 - u, e = (tall.y - s) - 0.05 - 0.09 * slack;
    vec3 B = normalize(cross(N, A));
    N = normalize(N + (A * -d.y + B * d.x) * tilt * 0.85 * pinch.z + B * exp(-e * e * 900.0) * sign(e) * 0.5 * pinch.z * smoothstep(0.1, 0.7, slack));
  }
  if (back) N = -N;

  vec3 L = lamp - pos;
  float far2 = dot(L, L);
  L /= sqrt(far2);
  float fall = dot(lamp, lamp) / far2;
  /* what stands between this place and the lamp: more paper, or the cutter */
  vec3 Lw = normalize(lamp - vec3(field.xy, wall));
  vec2 m = (pos.xy - Lw.xy / Lw.z * (pos.z - wall) - field.xy) / field.zw * 0.5 + 0.5;
  vec3 c = mix(texture(near1, m).xyz, texture(near2, m).xyz, 0.3);
  float mean = c.y / max(c.x, 1e-3), gap = max(mean - (pos.z - wall) - 0.03, 0.0);
  float vary = max(c.z / max(c.x, 1e-3) - mean * mean, 4e-4);
  float lit = gap > 0.0 ? smoothstep(0.1, 1.0, vary / (vary + gap * gap)) : 1.0;
  float under = -pos.y, reach = 0.6 * lip * L.y / max(L.z, 0.15);
  lit *= smoothstep(reach * 0.1, reach * 2.2 + 0.012, under + 0.004);
  lit *= slipFlag(pos, lamp, flagged);
  float ao = 1.0 - 0.45 * exp(-max(under, 0.0) * 26.0);

  float nl = dot(N, L), wrap = max(nl + 0.12, 0.0) / 1.12;
  vec3 side = normalize(vec3(-lamp.x, 0.1 * lamp.y, lamp.z * 0.9));
  float light = wrap * fall * lit * expo + (0.075 + 0.05 * N.y + 0.06 * max(dot(N, side), 0.0)) * ao;
  light += max(-nl, 0.0) * fall * 0.16 * lit * expo;                              // thin enough to let some through

  /* ---- print ---- */
  vec2 at = vec2(back ? u : u, 1.0 - s / tall.x);
  float bare = dot(texture(print, at).rgb, vec3(0.299, 0.587, 0.114)), black = 1.0 - bare * bare;
  // heat is never quite even along the rows of the print head
  black *= 0.994 + 0.006 * (0.5 + 0.5 * sin(s * 610.0 + 2.0 * sin(s * 97.0)));
  vec3 dye = s > hot.x && s < hot.y && u > hot.z && dim < 0.5 ? accent : ink;
  vec3 sheet = back ? paper * 0.93 : paper;
  vec3 col = mix(sheet, dye, back ? black * 0.055 : black) * light;

  /* the coated side has a soft sheen, the other has none */
  vec3 H = normalize(L + V);
  float nh = max(dot(N, H), 0.0), fres = 0.04 + 0.96 * pow(max(1.0 - dot(N, V), 0.0), 5.0);
  float shine = pow(nh, 38.0) * 0.9 + pow(nh, 9.0) * 0.05;
  col += vec3(shine * fres * fall * lit * expo * (back ? 0.15 : 1.0)) * max(nl, 0.0);
  float torn = min(foot, head);
  col *= 1.0 - 0.16 * (1.0 - smoothstep(0.0, 0.004, torn));                 // fibres
  col = mix(col, vec3(dot(col, vec3(0.3, 0.6, 0.1))) * 0.34, dim);
  // white paper stops short of white light
  float top = max(col.r, max(col.g, col.b));
  col *= top > 0.7 ? (0.7 + 0.28 * (1.0 - exp(-(top - 0.7) / 0.28))) / top : 1.0;
  o = vec4(col * cover, cover);
}`;

/** How fast every part of the picture moves, in stage fractions per second. */
const slipRushVert = `#version 300 es
precision highp float;
precision highp sampler2D;
${slipSurface}
out vec2 rush;
out vec2 su;
void main() {
  vec3 p, along, across, speed;
  sheet(p, along, across, speed, su);
  vec4 a = seen(p), b = seen(p + speed * 0.004);
  rush = (b.xy / b.w - a.xy / a.w) * 0.5 / 0.004;
  gl_Position = a;
}`;
const slipRushFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 rush;
in vec2 su;
uniform vec3 rip;
out vec4 o;
void main() { o = vec4(clamp(rush, -30.0, 30.0), 0.0, 1.0) * step(0.03, su.y); }`;

/** Seen from the lamp: where the shadow falls on the wall, and from how high. */
const slipCastVert = `#version 300 es
precision highp float;
precision highp sampler2D;
${slipSurface}
uniform vec3 lamp;
uniform vec4 field;
uniform float wall;
out float high;
out vec2 su;
void main() {
  vec3 p, along, across, speed;
  sheet(p, along, across, speed, su);
  high = p.z - wall;
  vec3 L = normalize(lamp - vec3(field.xy, wall));
  gl_Position = vec4((p.xy - L.xy / L.z * high - field.xy) / field.zw, clamp(-high * 0.3, -1.0, 1.0), 1.0);
}`;
const slipCastFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in float high;
in vec2 su;
out vec4 o;
void main() { float h = max(high, 0.0); o = vec4(1.0, h, h * h, 1.0) * step(0.05, su.y); }`;

const slipBlurFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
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
const slipCopyFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D src;
uniform float weight;
out vec4 o;
void main() { o = texture(src, uv) * weight; }`;

/** The wall, the paper on it, and the cutter in front of both. */
const slipSceneFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D layer, rush, near1, near2;
uniform vec3 eye, right, up, ahead, lamp, accent;
uniform vec2 mid, zoom;
uniform vec4 flagged, field, ground;             // ground: colour, and 0 when there is none
uniform float wall, lip, gap, live, focus, dim;
out vec4 o;
${glslKit}${slipTorn}${slipFlagged}
void main() {
  vec3 ray = ahead + right * (uv.x - mid.x) / zoom.x + up * (uv.y - 1.0 + mid.y) / zoom.y;

  /* ---- paper, drawn out along its own way while the shutter is open ---- */
  vec4 sheet = texture(layer, uv);
  if (gap > 0.0) {
    vec4 r = texture(rush, uv);
    vec2 way = r.w > 0.002 ? r.xy / r.w * gap : vec2(0.0);
    float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    if (dot(way, way) > 1e-7) {
      vec4 sum = vec4(0.0);
      for (int i = 0; i < 12; i++) sum += textureLod(layer, uv + way * ((float(i) + 0.5 + j) / 12.0 - 0.5), 0.0);
      sheet = sum / 12.0;
    }
  }

  /* ---- the cutter: black anodised body, a steel edge with teeth ---- */
  vec2 b = (eye + ray * (lip - eye.z) / ray.z).xy;
  float px = max(length(vec2(dFdx(b.y), dFdy(b.y))), 1e-5);
  float teeth = abs(fract((b.x + 0.5) * 46.0) - 0.5) * 2.0, y = b.y - 0.011 * (1.0 - teeth) * (1.0 - smoothstep(0.25, 0.8, px * 46.0)) - 0.0055 * smoothstep(0.25, 0.8, px * 46.0);
  float cover = clamp(y / px + 0.5, 0.0, 1.0);

  /* ---- the wall, where it can be seen ---- */
  vec4 c = vec4(0.0);
  if (sheet.a < 0.999 && cover < 0.999) {
    vec2 p = (eye + ray * (wall - eye.z) / ray.z).xy;
    vec3 L = lamp - vec3(p, wall);
    float d2 = dot(L, L), fall = dot(lamp, lamp) / d2 * L.z / sqrt(d2) / (lamp.z / length(lamp));
    vec2 m = (p - field.xy) / field.zw * 0.5 + 0.5;
    vec3 s1 = textureLod(near1, m, 0.0).xyz, s2 = textureLod(near2, m, 0.0).xyz;
    float high = s2.y / max(s2.x, 1e-3), shade = mix(s1.x, s2.x, smoothstep(0.02, 0.35, high)) * (1.0 - 0.45 * smoothstep(0.3, 1.6, high));
    float dark = 1.0 - max(max(ground.r, ground.g), ground.b);
    float beam = live > 0.5 ? 1.0 : slipFlag(vec3(p, wall), lamp, flagged), pool = clamp(fall, 0.0, 1.6) * beam;
    float even = live > 0.5 ? 1.0 : mix(0.62, 1.0, smoothstep(0.1, 1.0, fall)) * mix(1.0, beam, 0.7);
    vec3 bare = ground.rgb * even + (1.0 - live) * smoothstep(0.85, 1.0, dark) * 0.045 * pool * pool * (0.94 + 0.12 * slipHash(floor(gl_FragCoord.xy)));
    float hide = shade * (live > 0.5 ? 0.72 : 0.86);
    c = vec4(bare * (1.0 - hide), 1.0);
    if (ground.a < 0.5) c = vec4(0.0, 0.0, 0.0, hide * 0.62);
  }
  c = sheet + c * (1.0 - sheet.a);
  if (cover > 0.0) {
    vec3 K = lamp - vec3(b, lip);
    float k2 = dot(K, K), kf = dot(lamp, lamp) / k2;
    float e = 0.034, steel = 1.0 - smoothstep(e - px, e + px, b.y);
    float brush = steel > 0.0 ? slipNoise(b.y * 1400.0, 11.0) * 0.5 + slipNoise(b.y * 420.0, 5.0) * 0.5 : 0.5;
    float along = b.x - lamp.x * 0.42, soft = exp(-along * along * 0.55);
    vec3 metal = vec3(0.86, 0.88, 0.9) * (0.10 + 0.95 * soft) * mix(0.72, 1.0, smoothstep(0.0, e, b.y)) * (0.86 + 0.22 * brush);
    metal *= 1.0 - 0.5 * (1.0 - smoothstep(e * 0.36, e * 0.42, b.y)) * smoothstep(0.0, 0.004, b.y);
    float up1 = b.y - e;
    float g0 = (up1 - 0.16) / 0.17, g1 = (up1 - 0.006) / 0.0035;
    float glow = exp(-g0 * g0) * soft;
    vec3 body = vec3(0.0035) + vec3(0.02) * glow * kf;
    body += vec3(0.10) * exp(-g1 * g1) * soft;
    body *= smoothstep(0.0, 0.005, up1);
    metal = mix(metal, accent * (0.75 + 0.5 * soft), focus);
    metal *= mix(1.0, 0.22, dim);
    vec3 bar = mix(body, metal, steel);
    c = vec4(bar * cover + c.rgb * (1.0 - cover), cover + c.a * (1.0 - cover));
  }
  vec3 out3 = c.a > 0.0 ? toSrgb(c.rgb / c.a) : vec3(0.0);
  o = vec4((out3 + dither(gl_FragCoord.xy)) * c.a, c.a);
}`;

/* =================================================================================== core/rand */

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

/* ============================================================================ pieces/slip/type */

/** The printed paper, measured in paper widths from its lower end (`s` runs up towards the slot). */
interface SlipSheet {
  /** How much paper is out after row 0 (tongue), 1 (title), … see slipScore. */
  stops: number[];
  length: number;
  /** One line of small print. */
  em: number;
  /** Between these two heights, right of the third number, the ink is the accent colour. */
  hot: [number, number, number];
  paint(px: number): HTMLCanvasElement;
}

/** The torn edge wanders this far from the teeth. */
const SLIP_WANDER = 0.075;

interface SlipFace { font: string; mono: string; columns: number }
/**
 * `tall`: how long the paper may be, in widths; it closes up before it gets longer. Where every pixel of height
 * counts (`thrifty`) the sum then shares a line with its label, and the title with the number under it.
 */
function slipSheet(order: SlipOrder, face: SlipFace, tall: number, thrifty: boolean): SlipSheet {
  const pen = document.createElement('canvas').getContext('2d')!;
  const U = 1000;                                     // measure large: small sizes are rounded by some browsers
  const wide = (font: string, s: string, tight = 0) => { pen.font = fontAt(font, U); return pen.measureText(s).width / U + tight * Math.max(0, graphemes(s).length - 1); };
  const cell = Math.max(0.3, wide(face.mono, '0'));
  const em = 1 / (cell * face.columns), side = em * cell * 1.5, inner = 1 - side * 2;
  const room = inner / em;                             // the line, in em

  /** Break without cutting words where that can be helped. */
  const wrap = (s: string, font: string, max: number, tight = 0): string[] => {
    const out: string[] = [];
    let line = '';
    const parts = s.split(/(\s+)/).flatMap((w) => (/\s/.test(w) ? [w] : [...w].some(isCjk) || wide(font, w, tight) > max ? graphemes(w) : [w]));
    for (const p of parts) {
      if (line.trim() && wide(font, line + p.trimEnd(), tight) > max) { out.push(line.trimEnd()); line = /\s/.test(p) ? '' : p; } else line += p;
    }
    if (line.trim() || !out.length) out.push(line.trimEnd());
    return out;
  };

  /* columns: the figures on the right share their decimal point, the amounts stand in the middle */
  const cents = (p: string) => { const k = p.lastIndexOf('.'); return k < 0 || /[^\d]/.test(p.slice(k + 1)) ? 0 : p.length - k; };
  const after = Math.max(0, ...order.items.map((i) => cents(i.price)));
  const priced = Math.max(0, ...order.items.map((i) => wide(face.mono, i.price) + (after - cents(i.price)) * cell));
  const counted = Math.max(0, ...order.items.map((i) => wide(face.mono, i.count)));
  const longest = Math.max(0, ...order.items.map((i) => wide(face.mono, i.name)));
  const middle = counted ? Math.min(Math.max(room * 0.6, longest + counted + cell * 1.5), room - priced - cell * 2) : room - priced - (priced ? cell * 1.5 : 0);
  const names = order.items.map((i) => wrap(i.name, face.mono, Math.max(cell * 6, middle - (counted ? counted + cell * 1.2 : 0))));

  const headTight = -0.03, headEm = 2;
  const title = order.title.slice(0, 1).flatMap((l) => wrap(l, face.font, room / headEm, headTight));
  const small = order.title.slice(1).flatMap((l) => wrap(l, face.mono, room));
  const sumTight = -0.045;
  const sumWide = order.sum ? wide(face.font, order.sum, sumTight) : 1;
  pen.font = fontAt(face.font, U);
  const ink = pen.measureText(order.sum || '0');
  const sumUp = ink.actualBoundingBoxAscent / U, sumDown = Math.max(0, ink.actualBoundingBoxDescent / U);

  /* From generous to tight until it fits; after that the whole paper has to be shown smaller. */
  let plan = measure(1, false);
  for (let i = 1; i <= 24 && plan.length > tall; i++) plan = measure(1 - i / 24, false);
  if (thrifty && plan.length > tall) plan = measure(0, true);
  function measure(air: number, close: boolean) {
    const paired = close && small.length > 0 && title.length === 1 && wide(face.font, title[0], headTight) * headEm + wide(face.mono, small[0]) + 1.5 < room;
    const lead = 1.34 + 0.42 * air;
    const tail = em * (2.8 + 2.8 * air);
    let s = Math.max(tail, SLIP_WANDER + em * 1.6);
    const stops = [s];
    const base = { small: [] as number[], title: [] as number[], items: [] as number[], rule: 0, sum: 0, label: 0 };
    for (let i = small.length - 1; i >= (paired ? 1 : 0); i--) { base.small[i] = s + 0.24 * em; s += em * 1.36; }
    if (small.length && title.length) s += em * 0.3;
    for (let i = title.length - 1; i >= 0; i--) { base.title[i] = s + em * headEm * 0.22; s += em * headEm * 1.06; }
    if (paired) base.small[0] = base.title[0];
    s += em * (0.5 + 0.9 * air);
    stops.push(s);
    for (let i = order.items.length - 1; i >= 0; i--) {
      base.items[i] = s + em * (0.3 + (names[i].length - 1) * lead);   // of its first line
      s += em * lead * names[i].length;
      stops.push(s);
    }
    let size = 0, sideways = false;
    if (order.sum) {
      base.rule = s + em * (0.34 + 0.3 * air);
      s = base.rule + em * (0.75 + 0.55 * air);
      size = Math.min(inner / sumWide, (0.2 + 0.12 * air + (sumWide < 1.1 ? 0.14 * air : 0)) / Math.max(0.3, sumUp));
      const beside = inner - em * (wide(face.mono, `${order.label}${order.unit}`) + 2.5);
      const row = close && beside > sumWide * 0.1;
      sideways = row;
      if (row) size = Math.min(size, beside / sumWide, 0.13 / Math.max(0.3, sumUp));
      base.sum = s + sumDown * size;
      s = base.sum + sumUp * size + (row ? 0 : em * (0.62 + 0.3 * air));
      base.label = row ? base.sum : s;
      if (!row) s += em * 1.05;
    }
    stops.push(s);
    s += SLIP_WANDER + em * (0.35 + 0.4 * air);
    stops.push(s);
    return { stops, base, size, lead, paired, beside: sideways, length: s };
  }

  return {
    stops: plan.stops, em, length: plan.length,
    hot: order.sum ? [plan.base.sum - sumDown * plan.size - em * 0.3, plan.beside ? plan.base.sum + (sumUp + 0.02) * plan.size : plan.base.label - em * 0.32, plan.beside ? 1 - side - sumWide * plan.size - em * 0.2 : 0] : [-9, -9, 0],
    paint(px) {
      const c = document.createElement('canvas'), all = plan.length + 0.1, { base } = plan;
      c.width = Math.round(px);
      c.height = Math.round(px * all);
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      const X = (x: number) => x * c.width, Y = (s: number) => c.height * (1 - s / all);
      /** The head is cold after a stop: the foot of a line, which is burnt first, comes out a little lighter. */
      const burn = (s: number, high: number, cold: number) => {
        const g = ctx.createLinearGradient(0, Y(s), 0, Y(s + high)), k = Math.round(cold * 255);
        g.addColorStop(0, `rgb(${k},${k},${k})`);
        g.addColorStop(0.55, '#000');
        ctx.fillStyle = g;
      };
      const set = (s: string, font: string, size: number, x: number, y: number, align: 'left' | 'right', tight = 0) => {
        ctx.font = fontAt(font, X(size));
        ctx.textAlign = 'left';
        const chars = tight ? graphemes(s) : [s];
        let at = X(x) - (align === 'right' ? X(wide(font, s, tight) * size) : 0);
        for (let i = 0; i < chars.length; i++) {
          ctx.fillText(chars[i], at, Y(y));
          const both = ctx.measureText(chars[i] + (chars[i + 1] ?? '')).width;
          at += both - (chars[i + 1] ? ctx.measureText(chars[i + 1]).width : 0) + X(tight * size);
        }
      };
      small.forEach((l, i) => { burn(base.small[i], em * 0.72, 0.12); set(l, face.mono, em, i || !plan.paired ? side : 1 - side, base.small[i], i || !plan.paired ? 'left' : 'right'); });
      title.forEach((l, i) => { burn(base.title[i], em * headEm * 0.72, 0.1); set(l, face.font, em * headEm, side - em * 0.1, base.title[i], 'left', headTight); });
      order.items.forEach((it, i) => {
        const y = base.items[i];
        names[i].forEach((l, k) => { burn(y - k * plan.lead * em, em * 0.72, k ? 0 : 0.05 + 0.1 * ((i * 7) % 3) / 2); set(l, face.mono, em, side, y - k * plan.lead * em, 'left'); });
        burn(y, em * 0.72, 0.05 + 0.1 * ((i * 7) % 3) / 2);
        if (it.count) set(it.count, face.mono, em, side + middle * em, y, 'right');
        if (it.price) set(it.price, face.mono, em, 1 - side - (after - cents(it.price)) * cell * em, y, 'right');
      });
      if (order.sum) {
        ctx.fillStyle = '#000';
        const h = Math.max(1, Math.round(X(em * 0.13)));
        ctx.fillRect(Math.round(X(side)), Math.round(Y(base.rule)) - h, Math.round(X(inner)), h);
        burn(base.sum, plan.size * sumUp, 0.1);
        // Large figures carry their own white space: hang them out so that the ink meets the margin.
        ctx.font = fontAt(face.font, X(plan.size));
        const last = graphemes(order.sum).pop()!, m = ctx.measureText(last), spare = (m.width - m.actualBoundingBoxRight) / c.width;
        set(order.sum, face.font, plan.size, 1 - side + clamp(spare, 0, em), base.sum, 'right', sumTight);
        ctx.fillStyle = '#000';
        set(order.label, face.mono, em, side, base.label, 'left');
        if (order.unit) set(order.unit, face.mono, em, plan.beside ? side + em * (wide(face.mono, order.label) + 0.6) : 1 - side, base.label, plan.beside ? 'left' : 'right');
      }
      return c;
    },
  };
}

/* =========================================================================== pieces/slip/paper */

/**
 * The paper is a ladder: stiff rungs across, two rails along. It bends and twists the way a strip of paper
 * can, remembers the roll it comes from, and does not stretch. Everything is in paper widths; the middle of
 * the cutter's edge is 0, 0, 0, y points up and z towards the eye.
 */
interface SlipStrip {
  /** Rung i, side e (0 left, 1 right): x, y, z at (i * 2 + e) * 3. Rung 0 is the lower end. */
  p: Float64Array;
  v: Float64Array;
  /** The speed over the last moments: what a shutter sees of a jolt. */
  m: Float64Array;
  n: number;
  /** How much of it is below the teeth. */
  out: number;
  /** Where it was torn off; -1 while it hangs from the slot. */
  cut: number;
}
interface SlipState {
  hung: SlipStrip;
  loose: SlipStrip | null;
  torn: boolean;
  /** What the outside is told. */
  value: boolean;
  /** Since when it has been printing, or since when the slot has been empty. */
  since: number;
  printing: boolean;
  /** Another one was asked for while this one was tearing. */
  next: boolean;
  hand: { on: boolean; ghost: boolean; loose: boolean; s: number; u: number; x: number; y: number; z: number; at: number[]; from: number; radius: number; turn: number; /** How far the fingers were beyond the paper when it gave way. */ beyond: number[]; gave: number };
  /** 0 slack, 1 about to tear. */
  strain: number;
  /** The edge that gives first: -1 left, 1 right. */
  side: number;
  rip: number;
  give: number;
  freed: number;
  pressed: boolean;
}
interface SlipEye {
  eye: number[]; right: number[]; up: number[]; ahead: number[];
  /** Screen position of a point `far` away: (mid + zoom * x / far) in stage fractions. */
  mid: [number, number]; zoom: [number, number];
}
interface SlipSetup {
  stops: number[];
  length: number;
  curl: number;
  pull: number;
  live: boolean;
  score: Score;
  wall: number;
  look(t: number): SlipEye;
  /** Signals a key or the end of a press sent, not the page. */
  byKey: WeakSet<Signal>;
  idle: WeakSet<Signal>;
}

const SLIP_DT = 1 / 240;
const SLIP_OUT = 0.2;                 // the paper leaves the slot leaning towards the eye
const SLIP_PARTS = 4;
const SLIP_G = 44;                           // slower than the real thing, which would be gone before one saw it
const SLIP_STIFF = 0.44;                     // the length of paper that can carry itself
const slipExit = [0, -Math.cos(SLIP_OUT), Math.sin(SLIP_OUT)];

function slipSeen(e: SlipEye, x: number, y: number, z: number): [number, number, number] {
  const dx = x - e.eye[0], dy = y - e.eye[1], dz = z - e.eye[2];
  const far = dx * e.ahead[0] + dy * e.ahead[1] + dz * e.ahead[2];
  return [
    e.mid[0] + (e.zoom[0] * (dx * e.right[0] + dy * e.right[1] + dz * e.right[2])) / far,
    e.mid[1] - (e.zoom[1] * (dx * e.up[0] + dy * e.up[1] + dz * e.up[2])) / far,
    far,
  ];
}
/** The point under the finger at depth z. */
const slipReach = (e: SlipEye, sx: number, sy: number, z: number) => {
  const a = (sx - e.mid[0]) / e.zoom[0], b = -(sy - e.mid[1]) / e.zoom[1];
  const d = [0, 1, 2].map((k) => e.ahead[k] + e.right[k] * a + e.up[k] * b), far = (z - e.eye[2]) / d[2];
  return [e.eye[0] + d[0] * far, e.eye[1] + d[1] * far, z];
};

function slipWorld(c: SlipSetup) {
  const ds = c.length / Math.max(6, Math.round(c.length / 0.08)), n = Math.round(c.length / ds) + 3;
  const h = SLIP_DT / SLIP_PARTS, ih2 = 1 / (h * h);
  const bendy = ds ** 4 * ih2 / (4 * SLIP_G * SLIP_STIFF ** 3);
  const tearAt = slipTearAt(c.score);
  const last = c.stops.length - 1, tongue = c.stops[0];
  const row = (v: number) => { const i = clamp(Math.floor(v), 0, last - 1); return mix(c.stops[i], c.stops[i + 1], clamp(v - i)); };
  /** Behind a torn-off slip the head feeds a blank tongue; in the film also the next title. */
  const afterwards = (v: number) => (v < 0 ? mix(tongue, SLIP_WANDER, -v) : c.live ? tongue : row(v));
  const rate = c.live ? 1.35 : 1;

  /** Memory of the roll: the free end curls most. */
  const roll = tongue * 0.4;
  const rest = (s: number) => -c.curl * (1.5 + (3 / roll) * Math.exp(-s / roll));

  const strip = (out: number, size = n): SlipStrip => {
    const s: SlipStrip = { p: new Float64Array(size * 6), v: new Float64Array(size * 6), m: new Float64Array(size * 6), n: size, out, cut: -1 };
    for (let i = 0; i < size; i++) place(s, i, out);
    return s;
  };
  /** Rung i where the slot holds it. */
  function place(s: SlipStrip, i: number, out: number) {
    const far = out - i * ds;
    for (let e = 0; e < 2; e++) {
      const o = (i * 2 + e) * 3;
      s.p[o] = e - 0.5; s.p[o + 1] = slipExit[1] * far; s.p[o + 2] = slipExit[2] * far;
    }
  }

  const old = new Float64Array(n * 6);
  interface Tug { s: number; u: number; to: number[]; soft: number }
  const nrm = [0, 0, 0];
  /** One short step. `out` paper widths are below the teeth when it is over. */
  function push(b: SlipStrip, out: number, tugs: Tug[], loosen: number, calm: number) {
    const { p, v } = b, hung = b.cut < 0;
    const held = hung ? Math.min(b.n, Math.max(1, Math.ceil(out / ds - 1e-6))) : b.n;   // rungs from here up are in the slot
    const slow = Math.exp(-calm * h), move = out - b.out;
    b.out = out;
    old.set(p.subarray(0, b.n * 6));
    for (let i = 0; i < b.n; i++) {
      if (i >= held) { place(b, i, out); for (let k = 0; k < 6; k++) v[i * 6 + k] = (slipExit[k % 3] * move) / h; continue; }
      const a = i * 6, lo = Math.max(0, i - 1) * 6, hi = Math.min(b.n - 1, i + 1) * 6;
      // air: broadside it resists, edge on it hardly does
      const ax = p[a + 3] - p[a], ay = p[a + 4] - p[a + 1], az = p[a + 5] - p[a + 2];
      const tx = p[hi] - p[lo], ty = p[hi + 1] - p[lo + 1], tz = p[hi + 2] - p[lo + 2];
      let nx = ay * tz - az * ty, ny = az * tx - ax * tz, nz = ax * ty - ay * tx;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nx /= nl; ny /= nl; nz /= nl;
      for (let e = 0; e < 2; e++) {
        const o = a + e * 3;
        const vn = v[o] * nx + v[o + 1] * ny + v[o + 2] * nz, drag = Math.min(0.5, 2 * (Math.abs(vn) + 0.8) * h) * vn;
        v[o] = (v[o] - drag * nx) * slow;
        v[o + 1] = (v[o + 1] - drag * ny) * slow - SLIP_G * h;
        v[o + 2] = (v[o + 2] - drag * nz) * slow;
        p[o] += v[o] * h; p[o + 1] += v[o + 1] * h; p[o + 2] += v[o + 2] * h;
      }
    }
    const w = (i: number) => (i < held ? 1 : 0);
    const link = (i: number, j: number, wi: number, wj: number, len: number, give: number, slack: number) => {
      const x = p[j] - p[i], y = p[j + 1] - p[i + 1], z = p[j + 2] - p[i + 2], l = Math.hypot(x, y, z) || 1e-9, off = l - len;
      const sum = wi + wj + (off < 0 ? slack : give);
      if (!(wi + wj)) return;
      const k = off / l / sum;
      p[i] += x * k * wi; p[i + 1] += y * k * wi; p[i + 2] += z * k * wi;
      p[j] -= x * k * wj; p[j + 1] -= y * k * wj; p[j + 2] -= z * k * wj;
    };
    const skew = Math.hypot(1, ds);
    for (let sweep = 0; sweep < 2; sweep++) {
      for (let q = 0; q < b.n; q++) {
        const i = sweep ? b.n - 1 - q : q, a = i * 6, wi = w(i);
        if (wi) link(a, a + 3, 1, 1, 1, 0, 0);
        const near = hung ? loosen * Math.exp(-(out - i * ds) / 0.24) : 0;
        if (i < Math.min(held, b.n - 1)) {
          const wj = w(i + 1), up = a + 6;
          link(a, up, wi, wj, ds, 0, near * 14); link(a + 3, up + 3, wi, wj, ds, 0, near * 14);
          link(a, up + 3, wi, wj, skew, 0.05 + near * 14, 0.05 + near * 14); link(a + 3, up, wi, wj, skew, 0.05 + near * 14, 0.05 + near * 14);
          // twist
          for (let k = 0; k < 3; k++) {
            const d = (p[up + 3 + k] - p[up + k]) - (p[a + 3 + k] - p[a + k]), m = d / (2 * wi + 2 * wj + 6 + near * 20);
            p[a + 3 + k] += m * wi; p[a + k] -= m * wi; p[up + 3 + k] -= m * wj; p[up + k] += m * wj;
          }
        }
        if (i > 0 && i < b.n - 1 && i <= held) {
          const lo = a - 6, hi = a + 6, wl = w(i - 1), wh = w(i + 1), sum = 0.25 * (wl + wh) + wi;
          if (!sum) continue;
          const ax = p[a + 3] - p[a], ay = p[a + 4] - p[a + 1], az = p[a + 5] - p[a + 2];
          const tx = p[hi] + p[hi + 3] - p[lo] - p[lo + 3], ty = p[hi + 1] + p[hi + 4] - p[lo + 1] - p[lo + 4], tz = p[hi + 2] + p[hi + 5] - p[lo + 2] - p[lo + 5];
          nrm[0] = ay * tz - az * ty; nrm[1] = az * tx - ax * tz; nrm[2] = ax * ty - ay * tx;
          const nl = Math.hypot(nrm[0], nrm[1], nrm[2]) || 1;
          for (let k = 0; k < 3; k++) nrm[k] /= nl;
          const bow = (rest(i * ds) * ds * ds) / 2;
          for (let e = 0; e < 2; e++) {
            const o = e * 3, r = [0, 1, 2].map((k) => (p[lo + o + k] + p[hi + o + k]) / 2 - p[a + o + k]);
            const rn = r[0] * nrm[0] + r[1] * nrm[1] + r[2] * nrm[2];
            const kn = (rn + bow) / (sum + bendy), ki = 1 / (sum + 0.03 + near * 20);
            for (let k = 0; k < 3; k++) {
              const m = kn * nrm[k] + ki * (r[k] - rn * nrm[k]);
              p[lo + o + k] -= 0.5 * m * wl; p[hi + o + k] -= 0.5 * m * wh; p[a + o + k] += m * wi;
            }
          }
        }
      }
      for (const g of tugs) {
        const j = clamp(Math.floor(g.s / ds), 0, b.n - 2), f = clamp(g.s / ds - j, 0, 1.2), a = j * 6;
        const part = [(1 - f) * (1 - g.u), (1 - f) * g.u, f * (1 - g.u), f * g.u];
        let sum = g.soft;
        for (let k = 0; k < 4; k++) sum += part[k] * part[k] * w(j + (k >> 1));
        for (let k = 0; k < 3; k++) {
          let here = 0;
          for (let m = 0; m < 4; m++) here += part[m] * p[a + m * 3 + k];
          const d = (g.to[k] - here) / sum;
          for (let m = 0; m < 4; m++) p[a + m * 3 + k] += d * part[m] * w(j + (m >> 1));
        }
      }
    }
    for (let i = 0; i < held; i++) for (let k = 0; k < 6; k++) {
      const o = i * 6 + k;
      if (k % 3 === 2 && p[o] < c.wall + 0.01) p[o] = c.wall + 0.01;
      v[o] = (p[o] - old[o]) / h;
    }
    // a little of every wrinkle is lost inside the paper
    for (let i = 1; i < held; i++) for (let k = 0; k < 6; k++) {
      const o = i * 6 + k, d = (v[o] - v[o - 6]) * 0.012;
      v[o] -= d; v[o - 6] += d;
    }
  }

  const spot = (b: SlipStrip, s: number, u: number) => {
    const j = clamp(Math.floor(s / ds), 0, b.n - 2), f = s / ds - j, a = j * 6;
    return [0, 1, 2].map((k) => mix(mix(b.p[a + k], b.p[a + 3 + k], u), mix(b.p[a + 6 + k], b.p[a + 9 + k], u), f));
  };

  /** Which place on the hanging paper is under this point of the stage? */
  function pick(b: SlipStrip, t: number, x: number, y: number, slop = 0.06): [number, number] | null {
    const e = c.look(t), top = Math.min(b.n - 2, Math.floor(b.out / ds));
    const size = e.zoom[1] / e.zoom[0];                // stage fractions to equal units
    let best: [number, number] | null = null, miss = 1e9;
    for (let i = 0; i <= top; i++) {
      const at4 = [0, 1, 2, 3].map((k) => { const o = i * 6 + k * 3, q = slipSeen(e, b.p[o], b.p[o + 1], b.p[o + 2]); return [q[0] * size, q[1]]; });
      const lo = [(at4[0][0] + at4[1][0]) / 2, (at4[0][1] + at4[1][1]) / 2], hi = [(at4[2][0] + at4[3][0]) / 2, (at4[2][1] + at4[3][1]) / 2];
      const ax = at4[1][0] - at4[0][0], ay = at4[1][1] - at4[0][1], bx = hi[0] - lo[0], by = hi[1] - lo[1], det = ax * by - ay * bx;
      if (Math.abs(det) < 1e-9) continue;
      const dx = x * size - lo[0], dy = y - lo[1];
      const u = (dx * by - dy * bx) / det, f = (ax * dy - ay * dx) / det;
      const over = Math.max(0, Math.abs(u) - 0.5) + Math.max(0, -f, f - 1) * ds;
      if (over < miss - 1e-9) { miss = over; best = [clamp((i + f) * ds, 0.02, b.out), clamp(u + 0.5, 0.02, 0.98)]; }
    }
    return miss <= slop ? best : null;
  }

  /** Hangs still, after everything has died down. */
  const settled = (out: number) => {
    const b = strip(out);
    for (let k = 0; k < 1.6 / h; k++) push(b, out, [], 0, k * h < 1.1 ? 7 : 25);
    b.v.fill(0);
    b.m.fill(0);
    return b;
  };
  let full: SlipStrip | null = null, empty: SlipStrip | null = null;
  const copy = (b: SlipStrip): SlipStrip => ({ ...b, p: b.p.slice(), v: b.v.slice(), m: b.m.slice() });
  const clone = (s: SlipState): SlipState => ({ ...s, hung: copy(s.hung), loose: s.loose && copy(s.loose), hand: { ...s.hand, at: s.hand.at.slice(), beyond: s.hand.beyond.slice() } });

  const init = (value: boolean) => (): SlipState => {
    const stands = c.live && !value;
    const hung = stands ? (full ??= settled(c.length)) : (empty ??= settled(c.live ? tongue : row(at(c.score, 'feed', 0))));
    return {
      hung: copy(hung), loose: null, torn: c.live && value, value: c.live && value, since: stands ? -1e3 : c.live ? -1e3 : 0, printing: !(c.live && value), next: false,
      hand: { on: false, ghost: false, loose: false, s: 0, u: 0.5, x: 0, y: 0, z: 0, at: [0, 0, 0], from: 0, radius: 0, turn: 0, beyond: [0, 0, 0], gave: -9 },
      strain: 0, side: -1, rip: -1, give: 0, freed: -1, pressed: false,
    };
  };

  function advance(s: SlipState, t: number, input: InputTrack) {
    const { hand } = s, dt = SLIP_DT;
    const again = () => { s.torn = s.value = s.next = false; s.printing = true; s.since = t; };
    /* ---- what has been asked for ---- */
    for (const m of input.sent(t - dt, t)) {
      if (m.value && !s.torn && s.rip < 0) {
        if (!c.byKey.has(m)) s.value = true;
        if (!hand.on) {
          const u = 0.76, reach = clamp(s.hung.out * 0.2, 0.08, 0.3), g = spot(s.hung, reach, u);
          Object.assign(hand, { on: true, ghost: true, loose: false, s: reach, u, at: g, x: g[0], y: g[1], z: g[2], from: t, radius: Math.hypot(g[0], g[1]), turn: Math.atan2(g[0], -g[1]) });
        }
      } else if (!m.value && !c.byKey.has(m) && !c.idle.has(m) && s.value) {
        s.value = false;
        if (s.torn) again();
        else if (s.rip >= 0) s.next = true;                              // too late to keep this one
        else if (hand.ghost) { hand.on = false; hand.ghost = false; }    // let go before it tears
      }
    }
    const f = input.at(t);
    if (f.down && !s.pressed && !s.torn && s.rip < 0) {
      const hit = pick(s.hung, t, f.x, f.y);
      if (hit) {
        const g = spot(s.hung, hit[0], hit[1]);
        Object.assign(hand, { on: true, ghost: false, loose: false, s: hit[0], u: hit[1], at: g, x: g[0], y: g[1], z: g[2], from: t });
      }
    }
    s.pressed = f.down;
    let far = 0;
    if (hand.on && !hand.ghost) {
      if (!f.down) { hand.on = false; if (hand.loose) s.freed = t; }
      else {
        const flat = slipReach(c.look(t), f.x, f.y, hand.at[2]), away = Math.hypot(flat[0] - hand.at[0], flat[1] - hand.at[1]);
        const to = slipReach(c.look(t), f.x, f.y, hand.at[2] + 0.1 * smooth(0, 0.3, away));
        [hand.x, hand.y, hand.z] = to;
      }
    } else if (hand.on) {
      const hold = c.score.tracks.pull.keys[0].t;
      far = at(c.score, 'pull', hold + (t - hand.from) * (c.live ? 1.7 : 1));
      const p = Math.min(far, 1), q = Math.max(0, far - 1);
      const turn = hand.turn + p * 0.13, reach = hand.radius * (1 + 0.03 * p) + 0.2 * c.pull * p * p;
      hand.x = Math.sin(turn) * reach - 0.1 * smooth(0, 1, q);
      hand.y = -Math.cos(turn) * reach + 0.95 * q;
      hand.z = hand.at[2] + 0.2 * p + 0.3 * q;
      if (far > 1.96) { hand.on = false; s.freed = t; if (!hand.loose) s.strain = 0; }
    }

    /* ---- the motor ---- */
    let want = s.hung.out - s.give;
    if (s.rip < 0) {
      want = s.torn ? afterwards(at(c.score, 'next', tearAt + t - s.since)) : row(at(c.score, 'feed', (t - s.since) * rate));
    }
    const fed = s.hung.out - s.give, moved = fed + clamp(want - fed, 0, (s.torn ? 6 : 3.2) * dt);

    /* ---- the pull, and when it is too much ---- */
    const pulls = hand.on && !hand.loose && s.rip < 0;
    let strain = 0, down = 0;
    if (pulls) {
      // Paper does not stretch: the fingers come no further than its length, and what they want beyond that is pull.
      const bx = hand.u - 0.5, free = Math.max(0.04, s.hung.out - hand.s), dx = hand.x - bx, reach = Math.hypot(dx, hand.y, hand.z);
      const k = Math.min(1, free / reach), over = Math.max(0, reach - free) / 0.17, askew = (bx + dx * k - hand.at[0]) / 0.24;
      const held = [bx + dx * k, hand.y * k, hand.z * k];
      hand.beyond = [held[0] - hand.x, held[1] - hand.y, held[2] - hand.z];
      hand.gave = t;
      [hand.x, hand.y, hand.z] = held;
      strain = Math.hypot(over, askew) / c.pull;
      down = Math.min(1, over);
      const lever = askew - bx * over;                 // which edge carries it
      if (Math.abs(lever) > 0.05) s.side = lever > 0 ? -1 : 1;
    }
    s.strain += (strain - s.strain) * (1 - Math.exp(-dt / (strain > s.strain ? 0.02 : 0.05)));
    const givesTo = pulls ? 0.05 * down : 0;
    s.give += (givesTo - s.give) * (1 - Math.exp(-dt / 0.035));
    const out = moved + s.give;
    if (pulls && (s.strain >= 1 || (hand.ghost && far >= 1))) {
      const cut = out, size = Math.min(n, Math.floor(cut / ds) + 2);
      s.loose = { p: s.hung.p.slice(0, size * 6), v: s.hung.v.slice(0, size * 6), m: s.hung.m.slice(0, size * 6), n: size, out: cut, cut };
      s.hung = strip(SLIP_WANDER);
      hand.loose = true;
      s.rip = t;
      s.give = 0;
      s.freed = -1;
    }

    /* ---- the tear runs from one edge to the other; what still holds is a hinge ---- */
    if (hand.on && hand.loose) {                      // a hand that suddenly meets nothing still needs a moment
      const left = Math.exp(-(t - hand.gave) / 0.07);
      hand.x += hand.beyond[0] * left; hand.y += hand.beyond[1] * left; hand.z += hand.beyond[2] * left;
    }
    const tugs: Tug[] = [];
    if (hand.on) tugs.push({ s: hand.s, u: hand.u, to: [hand.x, hand.y, hand.z], soft: 2 });
    if (s.loose) {
      const run = s.rip >= 0 ? (t - s.rip) / SLIP_RIP : 2;
      if (run < 1) {
        const w = mix(slipRun(run), 1, 0.55), u = s.side < 0 ? w : 1 - w;
        tugs.push({ s: s.loose.cut, u, to: [u - 0.5, 0, 0], soft: 0.02 });
      } else if (s.rip >= 0) { s.rip = -1; s.torn = s.value = true; s.printing = false; s.since = t; s.strain = 0; if (s.next) again(); }
      for (let k = 0; k < SLIP_PARTS; k++) push(s.loose, s.loose.out, tugs, 0, 0.15);
      if (s.freed >= 0 && !hand.on) {
        let top = -1e9;
        for (let i = 1; i < s.loose.p.length; i += 3) top = Math.max(top, s.loose.p[i]);
        if (top < -4 || t - s.freed > 2.6) s.loose = null;
      }
    }
    for (const b of s.loose ? [s.hung, s.loose] : [s.hung]) for (let i = 0; i < b.v.length; i++) b.m[i] += (b.v[i] - b.m[i]) * 0.3;
    const from = s.hung.out, to = s.rip === t ? from : out;
    const mine = hand.on && !hand.loose ? tugs : [];
    for (let k = 1; k <= SLIP_PARTS; k++) push(s.hung, mix(from, to, k / SLIP_PARTS), mine, clamp(s.strain), 1.6);
  }
  return { ds, n, init, clone, advance, pick };
}
/** The tear starts with a jerk, sticks for a moment and runs through. */
const slipRun = (p: number) => clamp(p < 0.3 ? 0.16 * smooth(0, 0.3, p) : 0.16 + 0.84 * ((p - 0.3) / 0.7) ** 1.35);
type SlipWorld = ReturnType<typeof slipWorld>;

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

/* ================================================================================= pieces/slip */

/**
 * Slip: an order summary or a notice, printed line by line, read, and torn off. The paper is simulated as a
 * strip that bends and twists; the tear runs along the cutter's teeth from the edge that carries the pull.
 */
const slipParams = {
  ...controlParams,
  value: flag(false, '已撕下', { hint: '操作模式用：關 = 印好掛著，開 = 撕掉了；從開改成關會印下一張' }),
  lines: text('Oak | 3 kg | 18.00\nSteel | 4 m | 9.50\nHands | 6 h | 132.00\nRoad | 410 km | 21.00\nUs | 1 | 39.50', '明細', { multiline: true, max: 900, hint: '每行「名稱 | 數量 | 金額」，後兩格可以不填' }),
  title: text('One chair\nNo. 0412', '標題', { multiline: true, max: 160, hint: '第一行大，其餘小' }),
  total: text('Total', '合計', { max: 40, hint: '金額自動加總；寫成「Total | 99.00」就用你給的；留空不印' }),
  currency: text('EUR', '幣別', { max: 12 }),
  columns: num(28, '紙寬', { min: 20, max: 44, step: 1, unit: '字', hint: '一行排幾個小字；字多，紙就寬、字就小' }),
  curl: num(0.8, '捲度', { min: -1.4, max: 1.6, hint: '紙捲留下的彎：正的往前翹，負的往後捲' }),
  pull: num(1, '撕開力道', { min: 0.5, max: 2, unit: '×', hint: '要拉多遠才會撕開' }),
  paper: color('#f4f4f2', '紙色'),
  ink: color('#0a0a0a', '字色'),
  accent: color('#f0240a', '合計顏色', { hint: '鍵盤停在上面時，出紙口也用這個顏色' }),
  ground: color('#0a0a0a', '底色', { clear: true }),
  font: font('700 "Helvetica Neue", Helvetica, Arial, "Noto Sans TC", sans-serif', '大字字體'),
  mono: font('400 ui-monospace, "SF Mono", Menlo, Consolas, "Noto Sans TC", monospace', '小字字體'),
};
type SlipOptions = Values<typeof slipParams>;

const SLIP_LIP = 0.035;                       // how far the cutter stands in front of the paper

function slipMount(host: Host<SlipOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const sheetPass = g.program(slipVert, slipFrag);
  const rushPass = g.program(slipRushVert, slipRushFrag);
  const castPass = g.program(slipCastVert, slipCastFrag);
  const blur = g.program(quadVert, slipBlurFrag);
  const copy = g.program(quadVert, slipCopyFrag);
  const scene = g.program(quadVert, slipSceneFrag);
  const float = { float: true };
  const cast = g.target(8, 8, { float: true, depth: true }), half = g.target(8, 8, float), near1 = g.target(8, 8, float), near2 = g.target(8, 8, float);
  const flow = g.target(8, 8, { float: true, depth: true }), flowHalf = g.target(8, 8, float), flowed = g.target(8, 8, float);
  const layer = g.target(8, 8, float), sum = g.target(8, 8, float);
  const crisp = gl.getExtension('EXT_texture_filter_anisotropic');

  /* ---- multisampled stage for clean edges ---- */
  const stage = gl.createFramebuffer()!, stageColor = gl.createRenderbuffer()!, stageDepth = gl.createRenderbuffer()!;
  const format = g.half ? gl.RGBA16F : gl.RGBA8;
  const offered = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
  const finest = Math.min(4, offered?.[0] ?? 0);
  let stageKey = '';
  const sizeStage = (w: number, h: number, samples: number) => {
    const key = `${w} ${h} ${samples}`;
    if (stageKey === key) return;
    stageKey = key;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, stageDepth);
  };

  /* ---- one flat sheet, bent in the vertex shader ---- */
  const cols = 10, rows = 120;
  const spots = new Float32Array((cols + 1) * (rows + 1) * 2), index = new Uint16Array(cols * rows * 6);
  for (let j = 0, k = 0, q = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    spots[k++] = i / cols; spots[k++] = j / rows;
    const a = j * (cols + 1) + i;
    if (i < cols && j < rows) { index.set([a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1], q); q += 6; }
  }
  const mesh: Mesh = g.mesh({ at: { size: 2, data: spots } }, ['at'], index);
  const nodes: Tex = { tex: gl.createTexture()!, width: 1, height: 8 };
  let data = new Float32Array(0);
  const print: Tex = { tex: gl.createTexture()!, width: 1, height: 1 };

  let order: SlipOrder;
  let sheet: SlipSheet;
  let world: SlipWorld | null = null;
  let sim: Sim<SlipState> | null = null;
  let scale = 100;                           // CSS pixels to one paper width, once the camera has come to rest
  let near = 1;                              // how much closer it starts
  let inked = '';
  let shown: SlipState | null = null, shownAt = 0;

  /* A pressed key also reports that it was let go, and so does a control that loses the focus. Only the page may ask for the next print. */
  const byKey = new WeakSet<Signal>(), idle = new WeakSet<Signal>();
  let source: '' | 'key' | 'blur' = '';
  const box = host.root.parentElement!;
  const on = (type: string, what: typeof source, capture: boolean) => {
    const fn = () => { source = what; };
    box.addEventListener(type, fn, capture);
    return () => box.removeEventListener(type, fn, capture);
  };
  const off = [on('keydown', 'key', true), on('keydown', '', false), on('keyup', 'key', true), on('keyup', '', false), on('blur', 'blur', true), on('focusout', '', false)];

  const room = () => {
    const { width: W, height: H, live } = host;
    if (live) {
      const lip = clamp(H * 0.045, 10, 18);
      return { wide: Math.min(W - 24, 460), high: H - lip - Math.max(6, H * 0.02), lip: lip / H, x: 0.5 };
    }
    const flat = W / H;
    return { wide: flat > 1.15 ? Math.min(W * 0.5, H * 0.82) : W * mix(0.74, 0.6, smooth(0.7, 1.15, flat)), high: H * 0.83, lip: 0.085, x: flat > 1.15 ? 0.45 : 0.49 };
  };
  /** The stage and the lens. In a product it looks straight at the paper and never moves. */
  function look(t: number): SlipEye {
    const { width: W, height: H, live } = host, r = room();
    const c = live ? 1 : at(host.score, 'camera', t), drift = live ? 0 : t / host.score.end;
    const yaw = live ? 0 : mix(0.34, 0.2, c) - 0.05 * drift, pitch = live ? 0 : mix(-0.16, 0.05, c), far = live ? 9 : 5.2;
    const size = scale * (live ? 1 : mix(near, 1, c));
    const back = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
    return {
      eye: back.map((v) => v * far), ahead: back.map((v) => -v), right,
      up: [back[1] * right[2] - back[2] * right[1], back[2] * right[0] - back[0] * right[2], back[0] * right[1] - back[1] * right[0]],
      mid: [r.x, live ? r.lip : mix(0.3, r.lip, c)], zoom: [(size * far) / W, (size * far) / H],
    };
  }
  const wall = () => (host.live ? -0.16 : -0.34);

  function lay(what: ReadonlySet<string>) {
    const o = host.opts;
    const has = (...k: string[]) => ['*', ...k].some((q) => what.has(q));
    if (has('size', 'font', 'lines', 'title', 'total', 'currency', 'columns', 'mono', 'live')) {
      order = slipOrder(o);
      const r = room();
      sheet = slipSheet(order, o, r.high / r.wide, host.live);
      scale = Math.min(r.wide, r.high / sheet.length);
      near = clamp((host.width * 0.84) / scale, 1, 1.42);
      inked = '';
      world = null;
    }
    if (!world || has('value', 'curl', 'pull', 'score', 'live')) {
      world = slipWorld({ stops: sheet.stops, length: sheet.length, curl: o.curl, pull: o.pull, live: host.live, score: host.score, wall: wall(), look, byKey, idle });
      nodes.width = world.n + 3;
      data = new Float32Array(nodes.width * nodes.height * 4);
      gl.bindTexture(gl.TEXTURE_2D, nodes.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, nodes.width, nodes.height, 0, gl.RGBA, gl.FLOAT, null);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    }
    sim = new Sim<SlipState>({ dt: SLIP_DT, every: 24, init: world.init(!!(o as unknown as ControlOptions).value), clone: world.clone, advance: world.advance }, host.input);
    shown = null;
  }

  /** The print is made a little finer than it is ever seen, so that small type stays sharp when the paper bends. */
  function ink() {
    const px = Math.min(2048, Math.round(scale * Math.max(host.dpr, Math.min(2, window.devicePixelRatio || 1)) * (host.live ? 1.25 : near * 1.15)));
    if (inked === String(px)) return;
    inked = String(px);
    const c = sheet.paint(px);
    gl.bindTexture(gl.TEXTURE_2D, print.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (crisp) gl.texParameterf(gl.TEXTURE_2D, crisp.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    print.width = c.width;
    print.height = c.height;
  }

  /** Hand the rails to the shaders. Returns the top speed. */
  function pose(strips: SlipStrip[]): number {
    let fast = 0;
    strips.forEach((b, k) => {
      for (let e = 0; e < 4; e++) {
        const src = e < 2 ? b.p : b.m, start = (k * 4 + e) * nodes.width * 4;
        for (let i = 0; i < b.n; i++) for (let q = 0; q < 3; q++) {
          const x = src[(i * 2 + (e & 1)) * 3 + q];
          data[start + (i + 1) * 4 + q] = x;
          if (e > 1) fast = Math.max(fast, Math.abs(x));
        }
        const end = start + (b.n + 1) * 4;
        for (let q = 0; q < 3; q++) {
          data[start + q] = 2 * data[start + 4 + q] - data[start + 8 + q];
          data[end + q] = 2 * data[end - 4 + q] - data[end - 8 + q];
          data[end + 4 + q] = data[end + q];
        }
      }
    });
    gl.bindTexture(gl.TEXTURE_2D, nodes.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, nodes.width, nodes.height, gl.RGBA, gl.FLOAT, data);
    return fast;
  }

  /** The part of the canvas the strips cover: left, bottom, width, height in its own pixels. */
  function frameOf(strips: SlipStrip[], lens: SlipEye, w: number, h: number, margin: number): [number, number, number, number] {
    let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
    for (const b of strips) for (let o = 0, end = Math.min(b.n, Math.ceil(b.out / world!.ds) + 1) * 6; o < end; o += 3) {
      const [x, y] = slipSeen(lens, b.p[o], b.p[o + 1], b.p[o + 2]);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const pad = margin + 0.03 * scale * (w / host.width);
    const l = clamp(Math.floor(x0 * w - pad), 0, w), r = clamp(Math.ceil(x1 * w + pad), l, w);
    const low = clamp(Math.floor((1 - y1) * h - pad), 0, h), top = clamp(Math.ceil((1 - y0) * h + pad), low, h);
    return [l, low, r - l, top - low];
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, `${o.title}${o.lines}${o.total}0123456789.,國`);
      host.needFont(o.mono, `${o.title}${o.lines}${o.total}${o.currency}0123456789.,國`);
      lay(changed);
      return order.items.length;
    },
    onInput(t) {
      const s = host.input.signals[host.input.signals.length - 1];
      if (source && s) (source === 'key' ? byKey : idle).add(s);
      if (source === 'blur') source = '';
      sim?.forget(t);
    },
    value: (t) => sim!.at(t).value,
    grab: (x, y) => !!world && !!shown && !shown.torn && !(host.opts as unknown as ControlOptions).disabled && !!world.pick(shown.hung, shownAt, x, y, Math.max(0.05, 14 / host.height)),
    draw({ t, clock, still, quality }) {
      const o = host.opts as SlipOptions & ControlOptions, W = world!, { live } = host;
      ink();
      const s = sim!.at(clock);
      shown = s;
      shownAt = t;
      const lens = look(t), strips = s.loose ? [s.hung, s.loose] : [s.hung];
      const lead = clock - Math.floor(clock / SLIP_DT + 1e-6) * SLIP_DT;
      const speed = pose(strips);
      const w = g.canvas.width, h = g.canvas.height;

      /* ---- light: a large soft box, high on the left; in the film it travels a little ---- */
      const sweep = live ? 0 : at(host.score, 'light', t);
      const lamp = live ? [-3.4, 4.2, 7.5] : [mix(-3, -1.7, sweep), mix(3.2, 2.4, sweep), mix(1.9, 2.3, sweep)];
      const back = wall(), len = sheet.length;
      const to = [lamp[0], lamp[1] + len * 0.3, lamp[2]], d = Math.hypot(...to), nl = to[2] / d;
      const expo = (0.84 - 0.09) / (((nl + 0.12) / 1.12) * ((Math.hypot(...lamp) / d) ** 2));
      const field = [0.35, -len * 0.5 - 0.1, 2.2, len * 0.5 + 1.1];

      /* the flag's edge runs through the lamp and two places on the paper, so it is aimed at the paper itself */
      const e0 = [-0.9, mix(-0.4, -0.96, sweep) * len, 0], e1 = [0.9, mix(-0.12, -0.56, sweep) * len, 0];
      const a0 = e0.map((v, i) => v - lamp[i]), a1 = e1.map((v, i) => v - lamp[i]);
      const edge = [a1[1] * a0[2] - a1[2] * a0[1], a1[2] * a0[0] - a1[0] * a0[2], a1[0] * a0[1] - a1[1] * a0[0]].map((v) => v / (Math.hypot(...a0) * Math.hypot(...a1)));
      const el = Math.hypot(...edge), flagged = live ? [0, 0, 0, -1] : [...edge.map((v) => v / el), 0.43];

      const run = s.rip >= 0 ? slipRun((clock - s.rip) / SLIP_RIP) : 2;
      const common = (k: number, b: SlipStrip) => ({
        nodes, base: k * 4, step1: W.ds, reach: b.cut < 0 ? b.out + 0.14 : b.cut, right: lens.right, up: lens.up, ahead: lens.ahead, eye: lens.eye, mid: lens.mid, zoom: lens.zoom,
        rip: [run, s.side, b.cut < 0 ? b.out : b.cut], off: b.cut < 0 ? 0 : 1, outward: [Math.cos(SLIP_OUT), Math.sin(SLIP_OUT)],
        lamp, field, wall: back,
      });
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');

      /* ---- shadows ---- */
      const fine = still ? 90 : 42, a = Math.round(field[2] * 2 * fine), b = Math.round(field[3] * 2 * fine);
      g.resize(cast, a, b);
      for (const m of [half, near1, near2]) g.resize(m, m === near1 ? a : a >> 1, m === near1 ? b : b >> 1);
      g.begin(cast);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      strips.forEach((q, k) => { castPass.use({ ...common(k, q), moment: lead }); g.draw(mesh); });
      gl.disable(gl.DEPTH_TEST);
      const smear = (from: Tex, out: typeof near1, by: number) => {
        const k = by / 1.75 / 2;
        g.begin(half); blur.use({ src: from, dir: [k / field[2], 0] }); g.draw();
        g.begin(out); blur.use({ src: half, dir: [0, k / field[3]] }); g.draw();
      };
      smear(cast, near1, 0.022);
      smear(near1, near2, live ? 0.06 : 0.1);

      /* ---- paper ---- */
      const open = 200 / 360 / 24, long = speed * open * scale * (w / host.width);
      const n = long < 1.5 ? 1 : still ? Math.round(clamp(long / 4, 4, 4 + 10 * quality)) : g.half ? 1 : 3;
      g.resize(layer, w, h);
      g.resize(sum, w, h);
      g.begin(sum);
      sizeStage(w, h, still || quality > 0.8 ? finest : 0);     // the edges are soft without it; folds are not
      const box = frameOf(strips, lens, w, h, 8 + long);      // most of the picture has no paper in it
      const hand = s.hand.on && !s.hand.loose ? clamp(s.strain) : 0;
      for (let i = 0; i < n; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
        gl.viewport(0, 0, w, h);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(box[0], box[1], box[2], box[3]);
        gl.clearColor(0, 0, 0, 0);
        gl.depthMask(true);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        strips.forEach((q, k) => {
          sheetPass.use({
            ...common(k, q), moment: lead + (n > 1 ? ((i + 0.5) / n - 0.5) * open : 0), print, near1, near2,
            paper: linear(o.paper).slice(0, 3), ink: linear(o.ink).slice(0, 3), accent: linear(o.accent).slice(0, 3),
            hot: sheet.hot, tall: [len + 0.1, q.out], pinch: [s.hand.u, s.hand.s, q.cut < 0 ? hand : 0, s.side], seed: o.seed, lip: SLIP_LIP, dim: o.disabled ? 1 : 0, expo, flagged,
          });
          g.draw(mesh);
        });
        gl.disable(gl.DEPTH_TEST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, layer.fbo);
        const [bl, bb] = box, br = bl + box[2], bt = bb + box[3];
        if (box[2] && box[3]) gl.blitFramebuffer(bl, bb, br, bt, bl, bb, br, bt, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        // Only the part that was drawn is taken over: around it, `layer` may still hold an older picture.
        g.begin(sum, null);
        g.blend('add');
        copy.use({ src: layer, weight: 1 / n });
        g.draw();
        g.blend('off');
        gl.disable(gl.SCISSOR_TEST);
      }
      /* between two of those moments the picture is drawn out along its own way */
      const gap = g.half && long >= 1.5 ? open / n : 0;
      if (gap) {
        const fa = Math.max(8, Math.round(host.width / 7)), fb = Math.max(8, Math.round(host.height / 7));
        for (const m of [flow, flowHalf, flowed]) g.resize(m, fa, fb);
        g.begin(flow);
        gl.enable(gl.DEPTH_TEST);
        strips.forEach((q, k) => { rushPass.use({ ...common(k, q), moment: lead }); g.draw(mesh); });
        gl.disable(gl.DEPTH_TEST);
        g.begin(flowHalf); blur.use({ src: flow, dir: [1.4 / fa, 0] }); g.draw();
        g.begin(flowed); blur.use({ src: flowHalf, dir: [0, 1.4 / fb] }); g.draw();
      }

      const clear = o.ground === 'transparent';
      const strong = (c: string) => { const [r, q, z] = linear(c); return 0.2126 * r + 0.7152 * q + 0.0722 * z; };
      g.begin(null);
      scene.use({
        layer: sum, rush: flowed, near1, near2, eye: lens.eye, right: lens.right, up: lens.up, ahead: lens.ahead, mid: lens.mid, zoom: lens.zoom, lamp, field, wall: back, lip: SLIP_LIP, flagged,
        // The focus is drawn on the black body of the cutter: a dark accent would not be seen there.
        accent: strong(o.accent) > 0.12 ? linear(o.accent).slice(0, 3) : [0.9, 0.9, 0.9],
        ground: clear ? [0, 0, 0, 0] : [...linear(o.ground).slice(0, 3), 1], gap, live: live ? 1 : 0, focus: live && host.focused ? 1 : 0, dim: o.disabled ? 1 : 0,
      });
      g.draw();
    },
    dispose() { off.forEach((fn) => fn()); g.dispose(); },
  };
}

const slipSay = (o: SlipOptions) => {
  const { items, title, label, sum, unit } = slipOrder(o);
  return [title.join(' '), ...items.map((i) => [i.name, i.count, i.price].filter(Boolean).join(' ')), [label, sum, unit].filter(Boolean).join(' ')].filter(Boolean).join('，');
};

const slip = define({
  id: 'slip',
  params: slipParams,
  score: (o: SlipOptions): Score => slipScore(o),
  script: slipScript,
  mount: slipMount,
  control: control<SlipOptions & ControlOptions>({ kind: 'button', label: (o) => `撕下 ${slipSay(o)}`, spoken: (v) => (v ? '已撕下' : '') }),
  poster: 0.93,
  ratio: 1.3,
  interactive: 'press',
  touch: 'pan-y',
  settle: 4.8,
  say: slipSay,
});

export type { Piece, ScoreEdit, Key, Ease };
export { slip };
