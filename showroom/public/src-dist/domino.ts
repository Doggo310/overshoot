/**
 * 骨牌  Domino
 * 推倒第一片，兩三千片沿著筆畫倒過去；字是最後倒下的那幾片寫出來的。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { domino } from './domino';
 *   const piece = domino('#stage', { text: 'STILL' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 domino.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={domino} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.56:1。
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
 * 軌道　push 推第一片、pace 快慢、write 寫字、lift 全部扶起、camera 鏡頭升降、orbit 鏡頭繞行、follow 跟焦、lamp 燈的高度
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 場地的骨牌一圈圈繞著字排，字的骨牌順著筆畫排；換字、換字體都會重排。
 * · 片數跟著畫面和字數走，大約一千五到四千片。
 * · 筆畫粗細平均的字體最清楚；髮絲般的細線會自動加粗。直式畫面用窄一點的字體，字會比較大。
 * · 「字的背面」和「場地的背面」對比越大，越容易讀。
 * · 改「份量」會連整段時間一起拉長或縮短，自己排過關鍵格的話要再對一次。
 *
 * 選項
 *   text         'STILL'               文字，最多 40 字          文字：可換行；留空就只剩一圈圈的場地
 *   font         字重與字體名稱                                  字體
 *                '700 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   size         1                     0.8–1.6 ×                 骨牌大小：越小片數越多
 *   gap          0.46                  0.38–0.54                 間距：相對骨牌高度；越密，倒下後疊得越高
 *   air          1                     0–2 ×                     留白：場地一圈圈之間露出多少地板
 *   thick        0.14                  0.08–0.19                 厚度：厚的站得穩，要推得更過去才會倒
 *   weight       1                     0.7–1.6 ×                 份量：越重倒得越慢，整段也跟著變長
 *   body         '#0a0a0a'             顏色                      骨牌顏色
 *   face         '#f4f4f2'             顏色                      字的背面：字倒下後朝上的那一面
 *   back         '#0a0a0a'             顏色                      場地的背面：其他骨牌倒下後朝上的那一面
 *   floor        '#f0240a'             顏色                      地板顏色
 *   polish       0.7                   0–1                       拋光
 *   shade        1                     0.5–1.6 ×                 影子長度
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

/** Coverage of one string drawn at a size, cropped to its ink plus padding. */
interface Raster {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  /** Where the glyph's origin (left edge, baseline) sits inside the bitmap. */
  ox: number;
  oy: number;
}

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

/* ======================================================================= pieces/domino/shaders */

/** Where a point of a slab is: hinge on the floor, lean about the lower front edge (or the back one when it tips backwards). */
const stand = `
uniform vec3 body;                 // half width, thickness, height, all in heights
vec3 leaned(vec3 p, vec4 seat, float a, float size) {
  float back = a < 0.0 ? body.y : 0.0, c = cos(a), s = sin(a), y = p.y + back;
  vec2 q = vec2(y * c + p.z * s - back, -y * s + p.z * c) * size;
  p.x *= size;
  float cy = cos(seat.w), sy = sin(seat.w);
  return vec3(seat.x + p.x * cy - q.x * sy, seat.y + p.x * sy + q.x * cy, q.y);
}`;

const eye = `
uniform vec3 eye, camR, camU, camF;
uniform vec4 lens;                 // scale x, y; near, far
vec4 seen(vec3 p, vec3 e, vec3 r, vec3 u, vec3 f) {
  vec3 d = p - e;
  float w = dot(d, f), n = lens.z, k = lens.w;
  return vec4(dot(d, r) * lens.x, dot(d, u) * lens.y, (w * (k + n) - 2.0 * k * n) / (k - n), w);
}`;

const dominoVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 corner;   // -1..1, 0..1, 0..1 of the slab
layout(location = 1) in vec3 face;
layout(location = 2) in vec4 seat;     // x, y, lean, yaw
layout(location = 3) in vec4 more;     // turning speed, where the one behind rests on it, how upright its neighbours are, tint
layout(location = 4) in vec3 kind;     // height, 1 = part of the word, how wide
uniform float open;                    // seconds the shutter is open
uniform vec3 eye2, camR2, camU2, camF2;
${stand}${eye}
out vec3 at, local, normal;
out vec3 now, then;
out vec4 extra;
void main() {
  vec3 p = vec3(corner.x * body.x * kind.z, corner.y * body.y, corner.z * body.z);
  at = leaned(p, seat, seat.z, kind.x);
  float c = cos(seat.z), n = sin(seat.z), cy = cos(seat.w), sy = sin(seat.w);
  vec2 q = vec2(face.y * c + face.z * n, -face.y * n + face.z * c);
  normal = vec3(face.x * cy - q.x * sy, face.x * sy + q.x * cy, q.y);
  local = p;
  extra = vec4(more.yzw, kind.y);
  vec4 clip = seen(at, eye, camR, camU, camF);
  float turned = more.x * open;
  vec4 was = seen(leaned(p, seat, seat.z - turned, kind.x), eye2, camR2, camU2, camF2);
  now = clip.xyw;
  then = was.xyw;
  gl_Position = clip;
}`;

/** The studio, the light on every surface, the shadow. */
const studio = `
uniform vec3 toLight, red;
uniform float key;                 // how strong the lamp is
uniform vec4 pool;                 // middle of the light on the floor, its reach, how strong
uniform vec4 blur;                 // focus distance, how fast things go soft, most of it, pixels per unit of clip
uniform vec4 shadeX, shadeY, shadeZ; // world to shadow map
uniform float soft;                // how wide the lamp is
uniform highp sampler2DShadow shadow;
uniform highp sampler2D depths;
uniform sampler2D crowd;           // the floor from above: how much of it is taken
uniform vec4 block;                // its corner, and one over its size
uniform vec3 white, rake;
/* x = how much of the floor is taken, y = by slabs of the field that lie there with their back up, z = by those of the word */
vec3 held(vec2 p) { return textureLod(crowd, (p - block.xy) * block.zw, 0.0).rgb; }
float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float lit(vec3 p, vec3 n) {
  vec3 q = p + n * 0.012;
  // A surface that the lamp only grazes drops away under a wide circle: allow for that, or it shades itself.
  float nl = max(dot(n, toLight), 0.05), tilt = min(sqrt(1.0 - nl * nl) / nl, 4.0) * length(shadeZ.xyz);
  vec3 s = vec3(dot(shadeX, vec4(q, 1.0)), dot(shadeY, vec4(q, 1.0)), min(dot(shadeZ, vec4(q, 1.0)), 0.9995));
  vec2 per = vec2(length(shadeX.xyz), length(shadeY.xyz));
  float turn = 6.2832 * noise(gl_FragCoord.xy), sum = 0.0, deep = 0.0;
  mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  for (int i = 0; i < LOOKS; i++) {
    float a = 6.2832 / float(LOOKS) * float(i);
    float z = textureLod(depths, s.xy + spin * vec2(cos(a), sin(a)) * soft * 0.7 * per, 0.0).r;
    float hit = step(z, s.z - 0.0012 - soft * 0.7 * tilt);
    sum += hit; deep += hit * (s.z - z);
  }
  float far = sum > 0.0 ? deep / sum / length(shadeZ.xyz) : 0.3;
  float r = clamp(far * soft, 0.012, 0.3);
  float got = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float k = (float(i) + 0.5) / float(TAPS), a = float(i) * 2.39996;
    got += textureLod(shadow, vec3(s.xy + spin * vec2(cos(a), sin(a)) * sqrt(k) * r * per, s.z - 0.0010 - min(sqrt(k) * r, 0.12) * tilt), 0.0);
  }
  return got / float(TAPS);
}
float falloff(vec2 p) { vec2 d = (p - pool.xy) / pool.z; float k = 1.0 / (1.0 + dot(d, d)); return 0.16 + 0.84 * k * k; }
float edge(float x, float a, float w) { return smoothstep(a - w, a + w, x); }
/* What a polished face sees: the lamp behind, a long box above, a paler wall in front, the red floor below. */
/* crowded = how much of the way down is closed by the next one standing. */
vec3 room(vec3 p, vec3 r, float rough, float crowded) {
  // The boxes hang at a finite height: what a face sees of them depends on where it lies.
  r = normalize(r + vec3((p.xy - pool.xy) / pool.z * 0.55, 0.0));
  vec3 side = normalize(vec3(toLight.y, -toLight.x, 0.0));
  float w = 0.05 + rough;
  vec2 k = vec2(dot(r, side), r.z);
  float ahead = dot(r, toLight);
  float lamp = edge(k.x, -0.42, w) * edge(-k.x, -0.42, w) * edge(k.y, 0.10, 0.06 + 0.5 * rough) * edge(-k.y, -0.80, w) * step(0.0, ahead);
  float top = edge(r.z, 0.72, w) * edge(-r.x, -0.30, w) * edge(r.x, -0.62, w);
  float front = edge(r.y, 0.25, 0.3 + w) * edge(r.z, 0.05, w) * edge(-r.z, -0.55, 0.2 + w);
  float window = edge(-r.y, 0.50, 0.12) * edge(r.z, 0.16, 0.05 + 0.3 * rough) * edge(-r.z, -0.62, 0.05 + 0.3 * rough) * edge(-r.x, -0.16, 0.12 + rough) * edge(r.x, -0.46, 0.12 + rough);
  vec3 up = vec3(lamp * 3.7 + top * 1.5 + window * 1.6 + front * 0.16 + 0.018);
  float down = clamp(-r.z / 0.08, 0.0, 1.0);
  if (r.z < -0.02) {
    vec2 q = p.xy + r.xy * (p.z / max(-r.z, 0.05));
    vec3 who = held(q);
    // Whoever stands close by is in the way: then only the floor right at the foot is seen.
    float run = length(r.xy) * p.z / max(-r.z, 0.05);
    float free = mix(1.0, exp(-4.5 * run), crowded);
    vec3 below = red * (1.0 - 0.96 * min(who.x, 1.0)) + (white * who.z + rake * who.y) * 0.9;
    up = mix(up, below * falloff(q) * pool.w * 0.7 * free, down);
  }
  return up;
}`;

const finishOut = `
layout(location = 0) out vec4 colour;
layout(location = 1) out vec4 moved;
void leave(vec3 c, float dist, vec3 now, vec3 then) {
  float coc = clamp((dist - blur.x) / dist * blur.y, -blur.z, blur.z);
  vec2 v = (now.xy / now.z - then.xy / max(then.z, 0.05)) * blur.w * vec2(aspect, 1.0);
  float l = length(v);
  v *= min(1.0, 40.0 / max(l, 0.001));
  colour = vec4(sqrt(clamp(c, 0.0, 1.0)), 0.5 + 0.5 * coc / max(blur.z, 0.001));
  moved = vec4(v / 80.0 + 0.50196, 0.0, 1.0);
}`;

const shoulder = `vec3 shoulder(vec3 c) { return mix(c, 0.76 + 0.24 * (1.0 - exp(-(c - 0.76) / 0.24)), step(0.76, c)); }`;

const dominoFrag = (taps: number) => `#version 300 es
precision highp float;
#define TAPS ${taps}
#define LOOKS ${taps > 6 ? 5 : 3}
in vec3 at, local, normal;
in vec3 now, then;
in vec4 extra;
uniform vec3 eye, camF, black, body;
uniform float aspect, polish;
${studio}${finishOut}${shoulder}
void main() {
  vec3 n = normalize(normal), v = normalize(eye - at);
  /* the lacquer is only on the back, up to the edge */
  float wide = fwidth(local.y) + 0.0005;
  float paint = smoothstep(-wide, wide, -body.y + 0.006 - local.y);
  float nl = max(dot(n, toLight), 0.0), high = clamp(at.z / 0.95, 0.0, 1.0);
  float sun = nl > 0.0 ? lit(at, n) : 0.0;
  float glow = falloff(at.xy) * pool.w;
  /* light that finds its way down between the rows */
  float open_ = mix(1.0, 0.16 + 0.84 * high * high, clamp(extra.y, 0.0, 1.0));
  float tucked = 1.0 - 0.62 * paint * exp(-max(local.z - extra.x, 0.0) * 9.0) * step(-0.5, extra.x);
  float sky = (0.30 + 0.70 * clamp(n.z * 0.7 + 0.3, 0.0, 1.0) + 0.7 * max(n.y, 0.0)) * open_ * tucked;
  vec3 base = mix(black, mix(rake, white, extra.w), paint) * (1.0 + extra.z);
  vec3 bounce = red * (0.34 * clamp(0.5 - 0.5 * n.z, 0.0, 1.0) * (1.0 - 0.7 * extra.y));
  vec3 c = base * (vec3(sun * nl * key * glow) + (vec3(0.30 * sky) + bounce * open_) * glow);
  /* polish */
  float rough = mix(0.34, 0.05, polish) + 0.08 * paint;
  vec3 r = reflect(-v, n);
  float f = 0.045 + 0.955 * pow(clamp(1.0 - dot(n, v), 0.0, 1.0), 5.0) * (1.0 - 0.6 * rough);
  c += room(at, r, rough, extra.y) * f * glow * mix(0.35, 1.0, open_) * tucked * (0.45 + 0.55 * polish);
  /* the lamp's own highlight, kept off by whatever stands before it */
  vec3 h = normalize(v + toLight);
  float a2 = rough * rough * rough * rough + 0.004, d = max(dot(n, h), 0.0), q = d * d * (a2 - 1.0) + 1.0;
  c += vec3(sun * nl * glow * f * 0.5 * min(a2 / (3.1416 * q * q), 40.0) * 0.35);
  leave(shoulder(c), dot(at - eye, camF), now, then);
}`;

const dominoFloorVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;
uniform vec3 eye2, camR2, camU2, camF2;
uniform vec4 reach;                // middle and half size of the piece of floor that is drawn
${eye}
out vec3 at, now, then;
void main() {
  at = vec3(reach.xy + corner * reach.zw, 0.0);
  vec4 clip = seen(at, eye, camR, camU, camF);
  now = clip.xyw;
  then = seen(at, eye2, camR2, camU2, camF2).xyw;
  gl_Position = clip;
}`;

const dominoFloorFrag = (taps: number) => `#version 300 es
precision highp float;
#define TAPS ${taps}
#define LOOKS ${taps > 6 ? 5 : 3}
in vec3 at, now, then;
uniform vec3 eye, camF;
uniform float aspect, sheen;
uniform vec3 haze;
uniform float hazy;
${studio}${finishOut}${shoulder}
void main() {
  vec3 n = vec3(0.0, 0.0, 1.0), v = normalize(eye - at);
  float glow = falloff(at.xy) * pool.w;
  float near = held(at.xy).x;
  float sun = lit(at, n);
  vec3 c = red * glow * (sun * toLight.z * key * 1.07 + 0.34 * (1.0 - 0.6 * near));
  vec3 r = reflect(-v, n);
  float f = 0.03 + 0.10 * pow(clamp(1.0 - v.z, 0.0, 1.0), 4.0);
  c += room(at, r, 0.42, 0.0) * f * glow * sheen * (1.0 - 0.8 * near) * 0.4;
  float dist = dot(at - eye, camF);
  c = mix(c, haze, smoothstep(hazy, hazy * 3.5, dist));
  leave(shoulder(c), dist, now, then);
}`;

const dominoShadeVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 corner;
layout(location = 2) in vec4 seat;
layout(location = 4) in vec3 kind;
uniform vec4 shadeX, shadeY, shadeZ;
${stand}
void main() {
  vec4 p = vec4(leaned(vec3(corner.x * body.x * kind.z, corner.y * body.y, corner.z * body.z), seat, seat.z, kind.x), 1.0);
  gl_Position = vec4(vec3(dot(shadeX, p), dot(shadeY, p), dot(shadeZ, p)) * 2.0 - 1.0, 1.0);
}`;
const dominoShadeFrag = `#version 300 es
precision highp float;
void main() {}`;

/** The longest way and the widest blur in every 8 x 8 pixels, so that a sharp pixel knows who smears over it. */
const dominoTileFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D plain, moves;
uniform vec2 texel;
void main() {
  vec2 v = vec2(0.0);
  float near = 0.0, most = 0.0;
  for (int j = 0; j < 5; j++) for (int i = 0; i < 5; i++) {
    vec2 p = uv + (vec2(float(i), float(j)) - 2.0) * 3.0 * texel;
    vec2 m = textureLod(moves, p, 0.0).rg - 0.50196;
    float c = textureLod(plain, p, 0.0).a * 2.0 - 1.0;
    if (dot(m, m) > dot(v, v)) v = m;
    near = max(near, -c);
    most = max(most, abs(c));
  }
  o = vec4(v + 0.50196, near, most);
}`;

/** Lens and shutter in one: every pixel gathers along its own way and across its own circle. */
const dominoOutFrag = (taps: number) => `#version 300 es
precision highp float;
#define TAPS ${taps}
#define CAREFUL ${taps > 20}
#define SOFTER ${taps > 20 ? '0.0' : '0.6'}
#define JITTER ${taps > 20 ? '0.0' : '0.5'}
in vec2 uv; out vec4 o;
uniform sampler2D plain, moves, tiles;
uniform vec4 frame;                // texel size, widest circle in px, 0..1 how much of it all
uniform float hard;                // 1 = drawn without multisampling
${glslKit}
float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec4 me = textureLod(plain, uv, 0.0), tile = textureLod(tiles, uv, 0.0);
  vec2 way = (tile.xy - 0.50196) * 80.0 * frame.w;
  if (dot(way, way) < 0.36) way = vec2(0.0);
  float mine = abs(me.a * 2.0 - 1.0) * frame.z, near = tile.z * frame.z, r = max(mine, near);
  vec3 c = me.rgb * me.rgb;
  if (r > 0.6 || dot(way, way) > 1.0) {
    float total = 0.4, jit = (noise(gl_FragCoord.xy) - 0.5) * JITTER, run = length(way);
    vec2 own = (textureLod(moves, uv, 0.0).rg - 0.50196) * 80.0 * frame.w;
    // Few taps on coarser copies of the picture: no grain, no gaps.
    float lod = SOFTER + log2(max(1.0, max(3.6 * r / sqrt(float(TAPS)), 0.7 * run / float(TAPS))));
    me = textureLod(plain, uv, lod * clamp(r - 0.6, 0.0, 1.0));
    c = me.rgb * me.rgb * total;
    for (int i = 0; i < TAPS; i++) {
      // Evenly along the way, all over the circle.
      float along = (float(i) + 0.5 + jit) / float(TAPS) - 0.5, a = float(i) * 2.39996, ring = sqrt(fract(float(i) * 0.618034 + 0.31)) * r;
      vec2 d = vec2(cos(a), sin(a)) * ring + way * along, p = uv + d * frame.xy;
      vec4 s = textureLod(plain, p, lod);
      vec2 m = CAREFUL ? (textureLod(moves, p, 0.0).rg - 0.50196) * 80.0 * frame.w : own;
      float theirs = s.a * 2.0 - 1.0, wide = abs(theirs) * frame.z;
      // Somebody else's light reaches this far only if their circle does, or their way; what is behind and sharp stays out.
      float reach = clamp((theirs < 0.0 ? wide : min(wide, mine)) - ring + 1.0, 0.0, 1.0);
      float walk = !CAREFUL ? 1.0 : clamp(max(length(m), length(own)) - abs(along) * run + 0.5, 0.0, 1.0);
      float w = reach * (run > 0.0 ? walk : 1.0);
      c += s.rgb * s.rgb * w;
      total += w;
    }
    c /= total;
  } else if (hard > 0.5) {
    // No multisampling on this device: soften the stairs along whatever edge runs through here.
    vec3 lum = vec3(0.35, 0.55, 0.10);
    float nw = dot(textureLod(plain, uv + vec2(-1.0, 1.0) * frame.xy, 0.0).rgb, lum), ne = dot(textureLod(plain, uv + frame.xy, 0.0).rgb, lum);
    float sw = dot(textureLod(plain, uv - frame.xy, 0.0).rgb, lum), se = dot(textureLod(plain, uv + vec2(1.0, -1.0) * frame.xy, 0.0).rgb, lum), here = dot(me.rgb, lum);
    float lo = min(here, min(min(nw, ne), min(sw, se))), hi = max(here, max(max(nw, ne), max(sw, se)));
    if (hi - lo > 0.05) {
      vec2 d = vec2((nw + ne) - (sw + se), (ne + se) - (nw + sw));
      d.x = -d.x;
      float ease = 1.0 / (min(abs(d.x), abs(d.y)) + max((nw + ne + sw + se) * 0.03, 0.008));
      d = clamp(d * ease, -6.0, 6.0) * frame.xy;
      vec3 a = 0.5 * (textureLod(plain, uv - d / 6.0, 0.0).rgb + textureLod(plain, uv + d / 6.0, 0.0).rgb);
      vec3 b = 0.5 * a + 0.25 * (textureLod(plain, uv - d * 0.5, 0.0).rgb + textureLod(plain, uv + d * 0.5, 0.0).rgb);
      float l = dot(b, lum);
      a = l < lo || l > hi ? a : b;
      c = a * a;
    }
  }
  o = vec4(toSrgb(c) + dither(gl_FragCoord.xy), 1.0);
}`;

/* =================================================================================== core/rand */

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

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, p: number) => a + (b - a) * p;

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

/* ========================================================================= pieces/domino/field */

/** One slab of the field is 1 high and this wide. Those of the word have the same shape, smaller. */
const DOMINO_WIDE = 0.5;
const LANE = 0.545;
/** How steeply the camera looks down in the end, in radians. */
const DOMINO_LOOK = 1.13;

/** Where every slab stands, which way it falls, and whom it can hit. All lengths in heights of a field slab. */
interface DominoField {
  count: number;
  /** Middle of the lower front edge. */
  x: Float32Array;
  y: Float32Array;
  /** Which way it falls: 0 = towards the camera (+y). */
  yaw: Float32Array;
  /** Height. */
  size: Float32Array;
  /** How wide, 1 = like those of the field. */
  wide: Float32Array;
  /** 1 = part of the word. */
  word: Uint8Array;
  /** Which letter it belongs to, counted without spaces; the field has 0. */
  glyph: Uint16Array;
  /** The ones a finger pushes: the very first (1), and where a letter is begun (2). */
  start: Uint8Array;
  /** Two slabs each one may hit, -1 = nobody, and how far away they stand, in its own heights. */
  next: Int32Array;
  dist: Float32Array;
  /** Order of being set up again, 0 = first. */
  rank: Float32Array;
  /** How long the ways through the field are, but for the few that go into every bay, and the longest stroke. */
  way: number;
  stroke: number;
  glyphs: number;
  /** Outline of the word on the floor, and of everything. */
  box: number[];
  all: number[];
  /** The first slab. */
  home: [number, number];
}

interface DominoLook { text: string; font: string; size: number; gap: number; air: number; seed: number }

type Way = [x: number, y: number][];
interface Ink { w: number; h: number; inside: Float32Array; left: number; right: number; top: number; bottom: number; base: number; halves: number[] }

/** A letter as depth below its own outline, in pixels. Drawn a little too tall: the camera looks down at a slant. */
function dominoInk(ch: string, font: string, px: number): Ink | null {
  const c = document.createElement('canvas'), pen = c.getContext('2d', { willReadFrequently: true })!, tall = 1 / Math.sin(DOMINO_LOOK);
  const face = fontAt(isCjk(ch) ? font.replace(/^\s*(bold|[6-9]00)\b/, '500') : font, px), pad = Math.ceil(px * 0.1);
  pen.font = face;
  const m = pen.measureText(ch), ox = Math.ceil(m.actualBoundingBoxLeft) + pad, oy = Math.ceil(m.actualBoundingBoxAscent * tall) + pad;
  const w = c.width = Math.max(1, ox + Math.ceil(m.actualBoundingBoxRight) + pad), h = c.height = Math.max(1, oy + Math.ceil(m.actualBoundingBoxDescent * tall) + pad);
  pen.font = face;
  pen.setTransform(1, 0, 0, tall, ox, oy);
  pen.fillText(ch, 0, 0);
  const rgba = pen.getImageData(0, 0, w, h).data, data = new Uint8ClampedArray(w * h);
  let left = w, right = 0, top = h, bottom = 0;
  for (let i = 0; i < data.length; i++) if ((data[i] = rgba[i * 4 + 3]) > 127) {
    const x = i % w, y = Math.floor(i / w);
    left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
  }
  if (right <= left) return null;
  const inside = distanceField({ data, width: w, height: h }).map((d) => -d), halves: number[] = [];
  spine(inside, w, h, (i) => halves.push(inside[i]));
  return { w, h, inside, left, right, top, bottom, base: oy, halves };
}
/** Pixels in the middle of a stroke: as far from one side as from the other. Spurs into corners do not count. */
function spine(inside: Float32Array, w: number, h: number, hit: (i: number) => void) {
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
    const i = y * w + x, d = inside[i];
    if (d > 0.4 && Math.hypot(inside[i + 2] - inside[i - 2], inside[i + 2 * w] - inside[i - 2 * w]) < 1.4) hit(i);
  }
}
/** Half the thickness of the stroke that every pixel belongs to. */
function thickness({ inside, w, h }: Ink, usual: number) {
  let ring: number[] = [], out = new Float32Array(w * h);
  spine(inside, w, h, (i) => { out[i] = inside[i]; ring.push(i); });
  if (!ring.length) return out.fill(usual);
  while (ring.length) {
    const more: number[] = [];
    for (const i of ring) for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < out.length && !out[j]) { out[j] = out[i]; more.push(j); }
    ring = more;
  }
  // Even out, along both axes, so that lanes do not jump.
  for (const d of [1, w, 1, w]) {
    const soft = new Float32Array(w * h);
    for (let i = 0; i < soft.length; i++) { let sum = 0, n = 0; for (let q = -4; q <= 4; q++) { const v = out[i + q * d]; if (v !== undefined) { sum += v; n++; } } soft[i] = sum / n; }
    out = soft;
  }
  return out;
}
/** How far every pixel is from the places where f is above a level. */
function mask(f: Float32Array, w: number, h: number, level: number) {
  const data = new Uint8ClampedArray(w * h);
  for (let i = 0; i < data.length; i++) if (f[i] > level) data[i] = 255;
  return distanceField({ data, width: w, height: h });
}
/** Outlines of the places where sign * f is above a level. */
function lines(f: Float32Array, w: number, h: number, sign: number, level: number) {
  const data = new Uint8ClampedArray(w * h);
  for (let i = 0; i < data.length; i++) data[i] = 127.5 + (sign * f[i] - level) * 50;
  return trace({ data, width: w, height: h }, 0.1)
  .map(({ points, area, hole }) => { const p: Way = []; for (let i = 0; i < points.length; i += 2) p.push([points[i], points[i + 1]]); return { p, area, hole }; });
}

/** A line with even steps, and its corners taken round. */
class DominoLane {
  p: Way = [];
  length = 0;
  private step = 1;
  constructor(way: Way, closed: boolean, step: number, soft: number) {
    const src = closed ? [...way, way[0]] : way, sum = [0];
    for (let i = 1; i < src.length; i++) sum.push(sum[i - 1] + Math.hypot(src[i][0] - src[i - 1][0], src[i][1] - src[i - 1][1]));
    const total = sum[sum.length - 1], n = Math.max(3, Math.round(total / step)), even: Way = [];
    for (let i = 0, k = 0; i <= n; i++) {
      const s = (total * i) / n;
      while (k < sum.length - 2 && sum[k + 1] < s) k++;
      const f = (s - sum[k]) / (sum[k + 1] - sum[k] || 1);
      even.push([mix(src[k][0], src[k + 1][0], f), mix(src[k][1], src[k + 1][1], f)]);
    }
    if (closed) even.pop();
    const m = even.length, reach = Math.ceil((soft * 2.5) / step);
    this.p = even.map((_, i) => {
      let x = 0, y = 0, all = 0;
      const r = closed ? Math.min(reach, m >> 1) : Math.min(reach, i, m - 1 - i);
      for (let q = -r; q <= r; q++) { const g = Math.exp(-((q * step) ** 2) / (2 * soft * soft + 1e-9)), [a, b] = even[(i + q + m) % m]; x += a * g; y += b * g; all += g; }
      return [x / all, y / all];
    });
    // Rounding shortens the way: measure again.
    for (let i = 1; i < this.p.length + (closed ? 1 : 0); i++) { const a = this.p[i - 1], b = this.p[i % m]; this.length += Math.hypot(a[0] - b[0], a[1] - b[1]); }
    this.step = this.length / (closed ? m : m - 1);
    this.closed = closed;
  }
  private closed: boolean;
  at(s: number): [number, number] {
    const m = this.p.length, f = this.closed ? s / this.step : clamp(s / this.step, 0, m - 1.0001), i = Math.floor(f), a = this.p[((i % m) + m) % m], b = this.p[(((i + 1) % m) + m) % m];
    return [mix(a[0], b[0], f - i), mix(a[1], b[1], f - i)];
  }
}

/** All the ways to break a text into n lines are too many: fill lines evenly instead. */
function broken(words: string[][], n: number): string[][] {
  const len = (w: string[]) => w.reduce((s, c) => s + (isCjk(c) ? 1.7 : 1), 0);
  const total = words.reduce((s, w) => s + len(w), 0);
  const out: string[][] = [];
  let line: string[] = [], done = 0;
  words.forEach((w, k) => {
    const glue = line.length && !(isCjk(line[line.length - 1]) && isCjk(w[0]));
    if (line.length && out.length < n - 1 && done + len(w) / 2 > (total * (out.length + 1)) / n) { out.push(line); line = [...w]; }
    else line = [...line, ...(glue ? [' '] : []), ...w];
    done += len(w);
    if (k === words.length - 1) out.push(line);
  });
  return out;
}

function dominoField(o: DominoLook, width: number, height: number): DominoField {
  const rnd = stream(o.seed + 11), aspect = width / height;
  const x: number[] = [], y: number[] = [], yaw: number[] = [], size: number[] = [], wide: number[] = [], word: number[] = [], glyph: number[] = [], start: number[] = [], next: number[] = [], dist: number[] = [], depth: number[] = [];
  const add = (px: number, py: number, turn: number, h: number, w: number, g: number, s: number, broad = 1) => {
    const wild = rnd() - 0.5, across = (rnd() - 0.5) * 0.03 * h;
    turn += (rnd() - 0.5) * 0.07;
    x.push(px + Math.cos(turn) * across - Math.sin(turn) * wild * 0.05 * h); y.push(py + Math.sin(turn) * across + Math.cos(turn) * wild * 0.05 * h);
    yaw.push(turn); size.push(h); wide.push(broad); word.push(w); glyph.push(g); start.push(0); next.push(-1, -1); dist.push(0, 0); depth.push(s);
    return x.length - 1;
  };
  const link = (i: number, j: number) => {
    const q = next[i * 2] < 0 ? i * 2 : i * 2 + 1, turn = (yaw[i] + yaw[j]) / 2 + (Math.abs(yaw[i] - yaw[j]) > Math.PI ? Math.PI : 0);
    next[q] = j;
    dist[q] = clamp(((y[j] - y[i]) * Math.cos(turn) - (x[j] - x[i]) * Math.sin(turn)) / size[i], o.gap * 0.72, Math.max(o.gap * 1.25, 0.72));
  };
  /** Sets slabs along a line from one place to another; the last one has just room to lie down. Each looks where its own head will land, not where the line points: so they lie in the curve, not across it. */
  const row = (lane: DominoLane, from: number, to: number, h: number, w: number, g: number, before: number, begun: number, broad?: (x: number, y: number) => number) => {
    const sign = Math.sign(to - from) || 1, room = Math.abs(to - from) - h * 0.99, n = Math.max(1, Math.round(room / (o.gap * h)) + 1), pitch = n > 1 ? room / (n - 1) : 0;
    let last = before, first = -1;
    for (let k = 0; k < n; k++) {
      const s = from + sign * pitch * k, a = lane.at(s), b = lane.at(s + sign * h * 0.85), i = add(a[0], a[1], Math.atan2(-(b[0] - a[0]), b[1] - a[1]), h, w, g, begun + pitch * k, broad?.(a[0], a[1]));
      if (last >= 0) link(last, i); else first = i;
      last = i;
    }
    return first;
  };

  /* ---- the word ---- */
  const paras = o.text.split('\n').map((p) => {
    const words: string[][] = [];
    for (const w of p.trim().split(/\s+/)) {
      let run: string[] = [];
      for (const c of graphemes(w)) {
        if (isCjk(c)) { if (run.length) words.push(run); run = []; words.push([c]); }
        else { run.push(c); if (run.length >= 12) { words.push(run); run = []; } }
      }
      if (run.length) words.push(run);
    }
    return words;
  }).filter((p) => p.length);
  const signs = paras.flat(2), PX = signs.length > 14 ? 90 : signs.some(isCjk) ? 160 : 130;
  const inks = new Map(signs.map((c) => [c, null as Ink | null]));
  for (const c of inks.keys()) inks.set(c, dominoInk(c, o.font, PX));

  /** Lines set tight by eye: every pair stands equally far apart where it is closest. */
  type Seat = { ink: Ink; x: number; y: number };
  const set = (rows: string[][]) => {
    const seats: Seat[] = [], apart = PX * (rows.flat().some(isCjk) ? 0.11 : 0.078);
    let down = 0, wide = 0;
    for (const r of rows) {
      const line: Seat[] = [];
      let pen = 0, space = 0, high = 0, low = 0;
      for (const c of r) {
        const ink = inks.get(c);
        if (!ink) { space += PX * 0.24; continue; }
        let at = line.length ? -1e9 : 0;
        const prev = line[line.length - 1];
        if (prev) {
          // The closest any two edges come, a little above and below as well.
          for (let v = -ink.base; v < ink.h - ink.base; v += 3) {
            let l = 1e9, e = -1e9;
            for (let u = 0; u < ink.w; u++) if ((ink.inside[(v + ink.base) * ink.w + u] ?? -1) > 0) { l = u; break; }
            for (let z = -9; z <= 9; z += 9) for (let u = prev.ink.w - 1, q = (v + z + prev.ink.base) * prev.ink.w; u >= 0 && u > e && q >= 0; u--) if ((prev.ink.inside[q + u] ?? -1) > 0) { e = u; break; }
            if (l < 1e9 && e > -1e9) at = Math.max(at, prev.x + e - l + apart);
          }
          at = Math.max(at, prev.x + mix(prev.ink.left, prev.ink.right, 0.6) - ink.left) + space;
        }
        line.push({ ink, x: at - (prev ? 0 : ink.left), y: 0 });
        pen = Math.max(pen, line[line.length - 1].x + ink.right);
        high = Math.max(high, ink.base - ink.top); low = Math.max(low, ink.bottom - ink.base);
        space = 0;
      }
      if (!line.length) continue;
      const shift = -pen / 2, base = down + high;
      for (const s of line) { s.x += shift; s.y = base - s.ink.base; }
      seats.push(...line);
      down = base + low + apart * 2.1; wide = Math.max(wide, pen);
    }
    return { seats, wide, tall: Math.max(1, down - apart * 2.1) };
  };
  const frame = (wide: number, tall: number) => { const w = Math.max(wide / 0.92, (tall * Math.sin(DOMINO_LOOK) * aspect) / 0.7); return [w, w / aspect / Math.sin(DOMINO_LOOK)]; };
  let best: ReturnType<typeof set> | null = null;
  const count = paras.reduce((a, p) => a + p.length, 0);
  for (let extra = 0; extra < Math.min(7, Math.max(1, count)); extra++) {
    const it = set(paras.flatMap((p) => broken(p, Math.min(p.length, 1 + Math.round((extra * p.length) / Math.max(1, count - paras.length + 1))))));
    if (it.seats.length && (!best || frame(it.wide, it.tall)[0] < frame(best.wide, best.tall)[0] * 0.98)) best = it;
  }
  /* How large a slab is: so many to a picture, and a whole number of lanes to a stroke. */
  const seen = best ? frame(best.wide, best.tall) : [1, 1 / aspect / Math.sin(DOMINO_LOOK)];
  const unit = best ? Math.sqrt((seen[0] * seen[1]) / 640) * o.size : 1;
  const Z = 1 / unit, W = best ? best.wide * Z : 0, H = best ? best.tall * Z : 0;
  let glyphs = 0, stroke = 0;
  const body: Seat[] = [];
  if (best) {
    const halves = best.seats.flatMap((s) => s.ink.halves).sort((a, b) => a - b), half = halves[Math.floor(halves.length * 0.45)] ?? PX * 0.08;
    const pairs = Math.max(1, Math.round((half * Z) / (LANE * 0.52 * Math.sqrt(o.size)))), lane = (half / pairs), h = (lane * Z) / LANE;
    const made = new Map<Ink, { girth: Float32Array; loops: { lane: DominoLane; from: number }[] }>();
    for (const seat of best.seats) {
      const { ink } = seat, { w, h: tall } = ink;
      let it = made.get(ink);
      if (!it) {
        /* A hairline too fine for two slabs is drawn fuller. */
        const fine = new Float32Array(w * tall), least = 0.45 * half;
        let some = false;
        spine(ink.inside, w, tall, (i) => { if (ink.inside[i] < least) { fine[i] = 1; some = true; } });
        if (some) { const near = mask(fine, w, tall, 0); for (let i = 0; i < near.length; i++) ink.inside[i] = Math.max(ink.inside[i], least - near[i]); }
        /* A stroke that swells keeps its lanes: they only grow wider. */
        const girth = thickness(ink, half), inside = new Float32Array(w * tall);
        for (let i = 0; i < inside.length; i++) inside[i] = (ink.inside[i] / girth[i]) * half;
        /* Lanes run along the outline, one inside the other. */
        const loops: { lane: DominoLane; from: number }[] = [], order = reading(inside, w, tall, lane);
        for (let k = 0; k < pairs; k++) {
          const level = (k + 0.5) * lane, r = 0.34 * lane, deep = mask(inside, w, tall, level + r);
          for (const { p, area } of lines(deep, w, tall, -1, -r)) {
            if (area < lane * lane * 0.3) continue;
            const l = new DominoLane(p.map(([a, b]) => [a * Z, b * Z]), true, 0.05, 0.28 * lane * Z);
            let from = 0, least = 1e9;
            for (let s = 0; s < l.length; s += 0.1) { const [a, b] = l.at(s), v = order[clamp(Math.floor(b / Z), 0, tall - 1) * w + clamp(Math.floor(a / Z), 0, w - 1)]; if (v < least) { least = v; from = s; } }
            loops.push({ lane: l, from });
          }
        }
        made.set(ink, (it = { girth, loops }));
      }
      body.push(seat);
      const ax = seat.x * Z, ay = seat.y * Z - H / 2;
      const { girth } = it, broad = (px: number, py: number) => 1.09 * clamp(girth[clamp(Math.floor((py - ay) / Z), 0, ink.h - 1) * ink.w + clamp(Math.floor((px - ax) / Z), 0, ink.w - 1)] / half, 0.5, 1.5);
      for (const { lane: l, from } of it.loops) {
        const moved = Object.assign(Object.create(DominoLane.prototype), l, { p: l.p.map(([a, b]) => [a + ax, b + ay]) }) as DominoLane;
        /* At the end of a stroke one slab stands for both sides and takes them down together. On a ring there is no end: two begin back to back. */
        const d = 0.8 * h, ends: number[] = [];
        if (l.length > 5 * h) for (let s = -1.6 * h; s < 1.6 * h; s += 0.03) {
          const [p, q, u, v] = [d - 0.08, d + 0.08, -d + 0.08, -d - 0.08].map((e) => moved.at(from + s + e));
          if ((q[0] - p[0]) * (v[0] - u[0]) + (q[1] - p[1]) * (v[1] - u[1]) > 0.7 * Math.hypot(q[0] - p[0], q[1] - p[1]) * Math.hypot(v[0] - u[0], v[1] - u[1])) ends.push(s);
        }
        let one = -1, s0 = from, off = Math.min(0.04, l.length * 0.01);
        if (ends.length) {
          s0 = from + ends[ends.length >> 1]; off = d;
          const p = moved.at(s0), a = moved.at(s0 + d), b = moved.at(s0 - d), ix = (a[0] + b[0]) / 2 - p[0], iy = (a[1] + b[1]) / 2 - p[1], far = Math.hypot(ix, iy) || 1, back = 0.35 * h;
          one = add(p[0] - (ix / far) * back, p[1] - (iy / far) * back, Math.atan2(-ix, iy), h, 1, glyphs, 0, broad(p[0], p[1]));
          start[one] = 2;
        }
        for (const s of [1, -1]) { const i = row(moved, s0 + s * off, s0 + (s * l.length) / 2, h, 1, glyphs, one, one < 0 ? 0 : o.gap * h, broad); if (one < 0) start[i] = 2; }
        stroke = Math.max(stroke, l.length / 2);
      }
      glyphs++;
    }
  }

  /* ---- the garden: lines around the word, each one a little further from the last ---- */
  const c = [0.36 + LANE / 2 + 0.1 * o.air], roomY = best ? (seen[1] * Z - H) / 2 : 11;
  while (c.length < 13 && (c[c.length - 1] < roomY - 0.6 || c.length < 4)) c.push(c[c.length - 1] + LANE + 0.03 + o.air * (0.15 + 0.055 * c.length));
  const K = c.length, far = c[K - 1] + 1.6, q = 5.5;
  const gx = -W / 2 - far, gy = -H / 2 - far, gw = Math.ceil((W + 2 * far) * q), gh = Math.ceil((H + 2 * far) * q), ground = new Uint8ClampedArray(gw * gh);
  for (const seat of body) {
    const { w, h, inside } = seat.ink, ax = (seat.x * Z - gx) * q, ay = (seat.y * Z - H / 2 - gy) * q, s = Z * q;
    for (let v = Math.max(0, Math.floor(ay)); v < Math.min(gh, ay + h * s); v++) for (let u = Math.max(0, Math.floor(ax)); u < Math.min(gw, ax + w * s); u++) {
      const d = inside[Math.min(h - 1, Math.max(0, Math.floor((v + 0.5 - ay) / s))) * w + Math.min(w - 1, Math.max(0, Math.floor((u + 0.5 - ax) / s)))] ?? -9;
      ground[v * gw + u] = Math.max(ground[v * gw + u], 127.5 + d * s * 255);
    }
  }
  if (!best) for (let v = 0; v < gh; v++) for (let u = 0; u < gw; u++) ground[v * gw + u] = 127.5 + 255 * (0.5 * q - Math.hypot(u + 0.5 - gw / 2, v + 0.5 - gh / 2));
  const away = distanceField({ data: ground, width: gw, height: gh });
  const rings = c.map((level, k) => {
    let f = away, sign = -1, at = -level * q;
    if (k < 4) {
      // Too tight a bay is left out: opposite sides of a line never come closer than two lanes.
      const r = 0.44 * q * (1 + k * 0.5), open = new Float32Array(gw * gh), todo = [0];
      open[0] = 1;
      while (todo.length) { const i = todo.pop()!, u = i % gw; for (const j of [u ? i - 1 : -1, u < gw - 1 ? i + 1 : -1, i - gw, i + gw]) if (j >= 0 && j < open.length && !open[j] && away[j] > r - at) { open[j] = 1; todo.push(j); } }
      f = mask(open, gw, gh, 0); sign = 1; at = r;
    }
    const loop = lines(f, gw, gh, sign, at).sort((a, b) => b.area - a.area)[0];
    return loop.p.map(([a, b]) => [a / q + gx, b / q + gy] as [number, number]);
  });

  /* ---- one slab, two, three …: a wedge, and out of it one lane for each side of each line ---- */
  const rowsIn = 2 * K, side = -W * 0.13, foot = -H / 2 - c[K - 1] - 2.6, back = foot - (rowsIn - 1) * o.gap, wedge: number[][] = [];
  for (let r = 0; r < rowsIn; r++) {
    wedge.push([]);
    for (let k = 0; k <= r; k++) wedge[r].push(add(side + (k - r / 2) * LANE, back + r * o.gap, 0, 1, 0, 0, r * o.gap));
  }
  for (let r = 0; r < rowsIn - 1; r++) wedge[r].forEach((i, k) => { link(i, wedge[r + 1][k]); link(i, wedge[r + 1][k + 1]); });
  start[wedge[0][0]] = 1;
  const ways: number[] = [];
  rings.forEach((ring, k) => {
    const n = ring.length, top = (px: number) => {
      let hit = 0, high = 1e9, f = 0;
      for (let i = 0; i < n; i++) { const a = ring[i], b = ring[(i + 1) % n]; if ((a[0] - px) * (b[0] - px) <= 0 && Math.min(a[1], b[1]) < high && a[0] !== b[0]) { high = Math.min(a[1], b[1]); hit = i; f = (px - a[0]) / (b[0] - a[0]); } }
      return { hit, p: [px, mix(ring[hit][1], ring[(hit + 1) % n][1], f)] as [number, number] };
    };
    const spread = LANE / 2 + 0.06 + (c[k] - c[0]), ends = [-1, 1].map((s) => top(side + s * spread));
    // Which way round is it to the left?
    const turn = ring[(ends[0].hit + 1) % n][0] < ring[ends[0].hit][0] ? 1 : -1;
    const walk = (from: number, d: number, to: number) => { const out: Way = []; for (let i = d > 0 ? from + 1 : from, z = 0; z < n; z++, i += d) { const j = ((i % n) + n) % n; out.push(ring[j]); if (j === ((d > 0 ? to : to + 1) + n) % n) break; } return out; };
    const round: Way = [ends[0].p, ...walk(ends[0].hit, turn, ends[1].hit), ends[1].p];
    const lane = [-1, 1].map((_, e) => wedge[rowsIn - 1][e ? K + k : K - 1 - k]);
    const head: Way = [[x[lane[0]], y[lane[0]]]], tail: Way = [[x[lane[1]], y[lane[1]]]];
    const whole = new DominoLane([...head, ...round, ...tail], false, 0.08, 0.62);
    const begun = (rowsIn - 1) * o.gap, mid = whole.length / 2 + (rnd() - 0.5) * 13;
    row(whole, o.gap, mid, 1, 0, 0, lane[0], begun + o.gap);
    row(whole, whole.length - o.gap, mid, 1, 0, 0, lane[1], begun + o.gap);
    ways.push(begun + mid);
  });

  ways.sort((a, b) => a - b);
  const longest = Math.max(0.01, stroke), way = ways[K - 1], n = x.length;
  const all = [Math.min(...x) - 1, Math.min(...y) - 1, Math.max(...x) + 1, Math.max(...y) + 1];
  return {
    count: n, x: Float32Array.from(x), y: Float32Array.from(y), yaw: Float32Array.from(yaw), size: Float32Array.from(size), wide: Float32Array.from(wide), word: Uint8Array.from(word), glyph: Uint16Array.from(glyph), start: Uint8Array.from(start),
    next: Int32Array.from(next), dist: Float32Array.from(dist),
    rank: Float32Array.from(depth, (d, i) => (word[i] ? 0.3 * (1 - d / longest) : 1 - d / way)),
    way: ways[Math.floor(K * 0.75)], stroke, glyphs, box: best ? [-W / 2, -H / 2, W / 2, H / 2] : [-7, -7, 7, 7], all, home: [side, back],
  };
}

/** How far along its strokes every pixel of a letter lies, counted from where a hand would begin. */
function reading(inside: Float32Array, w: number, h: number, lane: number) {
  const far = new Float32Array(w * h).fill(1e9), done = new Uint8Array(w * h);
  const flood = (from: number, out: Float32Array) => {
    let ring = [from], step = 0, last = from;
    out[from] = 0;
    const seen: number[] = [from];
    while (ring.length) {
      const more: number[] = [];
      step++;
      for (const i of ring) for (const j of [i - 1, i + 1, i - w, i + w]) if (j >= 0 && j < out.length && inside[j] > lane * 0.35 && out[j] > step) { out[j] = step; more.push(j); seen.push(j); last = j; }
      ring = more;
    }
    return { last, seen };
  };
  for (let i = 0; i < inside.length; i++) if (!done[i] && inside[i] > lane * 0.35) {
    const any = new Float32Array(w * h).fill(1e9), one = flood(i, any);
    one.seen.forEach((j) => { done[j] = 1; });
    const a = one.last, two = flood(a, new Float32Array(w * h).fill(1e9)), b = two.last, worth = (j: number) => Math.floor(j / w) + 0.35 * (j % w);
    flood(worth(a) <= worth(b) ? a : b, far);
  }
  return far;
}

/* ========================================================================== pieces/domino/fall */

/**
 * Every slab is a rigid body on a hinge: it rocks on its foot, tips over its front edge once its weight is past it, and
 * whoever stands in the way takes the blow. Nothing says how fast the front runs; that is what comes out.
 */
const DOMINO_DT = 1 / 240;

interface DominoState {
  /** Lean from upright, forwards positive, and how fast it changes, per second of the slabs' own time. */
  a: Float32Array;
  v: Float32Array;
  /** Steps it has been lying still; past 24 it sleeps until somebody touches it. */
  z: Uint8Array;
  /** Steps for which one that a hand stood up still stands firm once the hand has gone. */
  w: Uint8Array;
  /** What a hand does: 0 = none, 1 = pushes over, -1 = stands them up; where it is, when it came and when it was last seen. */
  hand: number;
  came: number;
  hx: number;
  hy: number;
  last: number;
}

interface DominoCue {
  /** How far the first slab has been pushed, 0..1; the moment it crosses 0.5 is the push. */
  push: number;
  /** The same for the first slab of every stroke of letter i. */
  write: (i: number) => number;
  /** How far setting them all up again has come, 0..1. */
  lift: number;
  /** How fast time runs for the slabs, 1 = full speed. */
  pace: number;
}
interface DominoSpec {
  field: DominoField;
  /** Thickness of a slab; its height is 1. */
  thick: number;
  /** Heights per second squared at full speed. */
  gravity: number;
  /** The same in letters, for a slab of the same size. */
  brisk: number;
  /** Seconds the first slab takes to make up its mind, in slab time. */
  teeter: number;
  cue: (t: number) => DominoCue;
  /** From when on a slab that a hand has set up falls again. */
  loose: number;
  /** Where on the floor a point of the stage is. */
  pick: (x: number, y: number, t: number) => [number, number];
}

const HALF = Math.PI / 2, DOZE = 24;

function dominoFall(spec: DominoSpec) {
  const { field, thick: d, cue } = spec, { count: n, next, dist, word, rank, start, glyph, size, x, y } = field;
  const arm = 0.5 * Math.hypot(1, d), tip = Math.atan(d);
  const pull = Float32Array.from(size, (h, i) => (word[i] ? spec.brisk : spec.gravity) / h);
  const swing = (G: number) => (3 * G) / (4 * arm);
  /** The push that just gets a slab over its own edge: it hangs there for a while before it goes. */
  const nudge = (G: number, wait: number) => {
    const k = swing(G), dt = DOMINO_DT / 2;
    let lo = Math.sqrt(2 * k * (1 - Math.cos(tip))) * 0.9, hi = lo * 3;
    for (let turn = 0; turn < 30; turn++) {
      const mid = (lo + hi) / 2;
      let q = 0, w = mid, t = 0;
      while (t < 3 && q >= 0 && q < tip * 1.8) { w += k * Math.sin(q - tip) * dt; q += w * dt; t += dt; }
      if (q < 0 || t > wait) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  };
  const first = nudge(spec.gravity, spec.teeter), small = word.indexOf(1), begin = small < 0 ? 0 : nudge(pull[small], 0.07);
  const prev = new Int32Array(n).fill(-1);
  for (let e = 0; e < n * 2; e++) if (next[e] >= 0) prev[next[e]] = e >> 1;
  const cos = new Float32Array(n).fill(1), sin = new Float32Array(n), from = new Float32Array(n), angle = new Float32Array(n), busy = new Int32Array(n);

  const init = (): DominoState => ({ a: new Float32Array(n), v: new Float32Array(n), z: new Uint8Array(n).fill(DOZE), w: new Uint8Array(n), hand: 0, came: 0, hx: 0, hy: 0, last: -9 });
  const clone = (s: DominoState): DominoState => ({ ...s, a: s.a.slice(), v: s.v.slice(), z: s.z.slice(), w: s.w.slice() });

  function step(s: DominoState, dt: number, lift: number, idle: boolean, reach: number, firm: number) {
    const { a, v, z } = s, G0 = spec.gravity;
    /* weight, springs, the hand */
    for (let i = 0; i < n; i++) {
      const q = a[i], w = v[i], up = lift > 0 ? Math.min(1, Math.max(0, (lift * 1.12 - rank[i]) * 12)) : 0;
      let near = 0;
      if (s.hand) { const dx = x[i] - s.hx, dy = y[i] - s.hy, e = dx * dx + dy * dy; if (e < reach * reach) near = 1 - e / (reach * reach); }
      if (near > 0 && s.hand < 0) s.w[i] = firm;
      if (s.w[i] && up === 0) {
        // Stood up from below, as if by a palm under the floor.
        z[i] = 0;
        v[i] = w + Math.max(-260 * dt, Math.min(260 * dt, -q * 18 - w));
        continue;
      }
      if (near > 0 && s.hand > 0 && q < 0.5) { z[i] = 0; v[i] = Math.max(w, 5 * near); }
      if (z[i] >= DOZE) { if ((up > 0 && q !== 0) || (idle && q > -0.3 && q < 0.3)) z[i] = 0; else continue; }
      if (q === 0 && w === 0 && !idle) continue;
      const G = up > 0 ? G0 : pull[i], k = swing(G);
      let f = q > 0 || (q === 0 && w > 0) ? k * Math.sin(q - tip) : q < 0 || w < 0 ? k * Math.sin(q + tip) : 0;
      if (up > 0) {
        f -= G * up * 1.15 * (q > 0 ? 2.2 + 0.4 * q + 6 * Math.max(0, 1 - q * 2.5) : q < 0 ? 0.4 * q - 2 : 0);
        v[i] = w * (1 - Math.min(1, 6 * up * dt));
      } else if (idle && q < tip + 0.06) {
        // Set up by a hand and left alone: whoever has nobody standing behind goes first, the rest is pushed.
        const p = prev[i];
        if (q < -0.01) f += G * 1.7; else if (p < 0 || a[p] > 0.9 || a[p] < -0.5) f += G * 0.3 + k * tip;
      }
      // The finger goes along until the first one leans on the next.
      if (start[i] && q > tip && q < 0.8 && !up) f += G * 0.45;
      v[i] += f * dt;
    }
    let m = 0;
    for (let i = 0; i < n; i++) {
      const p = next[i * 2], q = next[i * 2 + 1];
      // Whoever leaned on one that has moved away wakes up.
      if (z[i] >= DOZE && a[i] > 0.5 && a[i] < HALF - 0.05) for (let e = i * 2; e < i * 2 + 2; e++) {
        const j = next[e];
        if (j >= 0 && z[j] < DOZE && dist[e] * Math.cos(a[j]) - d - Math.sin(a[i] - a[j]) > 0.03) z[i] = 0;
      }
      if (z[i] >= DOZE && (p < 0 || z[p] >= DOZE) && (q < 0 || z[q] >= DOZE)) continue;
      busy[m++] = i;
    }
    if (m) for (let i = 0; i < n; i++) if (angle[i] !== a[i]) { angle[i] = a[i]; cos[i] = Math.cos(a[i]); sin[i] = Math.sin(a[i]); }

    /* blows: whoever would be entered within this step is pushed ahead, and the one behind pays for it */
    for (let turn = 0; turn < 5; turn++) for (let e = 0; e < m; e++) {
      const i = busy[turn & 1 ? m - 1 - e : e];
      for (let q = 0; q < 2; q++) {
        const j = next[i * 2 + q];
        if (j < 0) continue;
        const fore = a[j] >= 0, S = dist[i * 2 + q], rel = cos[i] * cos[j] + sin[i] * sin[j];
        const room = S * (fore ? cos[j] : cos[i]) - d - (sin[i] * cos[j] - cos[i] * sin[j]);
        if (room > 0.12) continue;
        const ji = fore ? -rel : -rel - S * sin[i], jj = fore ? rel - S * sin[j] : rel;
        const near = ji * v[i] + jj * v[j] + Math.max(0, room) / dt;
        if (near >= 0) continue;
        const l = (-near * 1.02) / (ji * ji + jj * jj + 1e-6);
        v[i] += ji * l;
        v[j] += jj * l;
        // One that lies is not woken by the mere weight of another.
        const calm = 0.03 + 2.4 * pull[i] * dt;
        if (z[j] >= DOZE && Math.abs(v[j]) > (a[j] > 0.9 ? calm : 0.03)) z[j] = 0;
        if (z[i] >= DOZE && Math.abs(v[i]) > (a[i] > 0.9 ? calm : 0.03)) z[i] = 0;
      }
    }

    /* move, and stop at the floor */
    for (let i = 0; i < n; i++) {
      if (z[i] >= DOZE) { v[i] = 0; continue; }
      const was = a[i], sprung = lift > 0;
      from[i] = was;
      let q = was + v[i] * dt;
      if ((was > 0 && q <= 0) || (was < 0 && q >= 0)) {
        // The foot slaps down flat and loses speed; one on a spring is pulled down and cannot rock over.
        v[i] *= sprung ? -0.22 : 0.62;
        q = v[i] * dt * 0.5;
        if (Math.abs(v[i]) < (sprung ? 1.2 : 0.35)) { q = 0; v[i] = 0; }
      } else if (q > HALF || q < -HALF) {
        // Weight alone adds this much in a step: slower than that is not a bounce.
        q = q > 0 ? HALF : -HALF;
        v[i] = Math.abs(v[i]) > 0.6 + 4.5 * pull[i] * dt ? -0.13 * v[i] : 0;
      }
      a[i] = q;
    }
    /* what is still inside another one is laid onto it */
    for (let e = m - 1; e >= 0; e--) for (let q = 0; q < 2; q++) {
      const i = busy[e], j = next[i * 2 + q];
      if (j < 0) continue;
      const S = dist[i * 2 + q];
      if (a[j] >= 0) {
        if (a[i] <= 0.2) continue;
        const most = a[j] + Math.asin(Math.max(-1, Math.min(1, S * Math.cos(a[j]) - d)));
        if (a[i] > most) { if (z[i] >= DOZE && a[i] - most > 0.002) z[i] = 0; a[i] = most; if (v[i] > 0 && Math.abs(v[j]) < 0.12 && v[i] < 0.6) v[i] = 0; }
      } else {
        const least = a[i] - Math.asin(Math.max(-1, Math.min(1, S * Math.cos(a[i]) - d)));
        if (a[j] < least) a[j] = least;
      }
    }
    /* whoever has not moved for a while falls asleep */
    for (let i = 0; i < n; i++) if (z[i] < DOZE) z[i] = Math.abs(a[i] - from[i]) < 0.0004 && (a[i] === 0 ? v[i] === 0 : Math.abs(a[i]) > 0.6) ? z[i] + 1 : 0;
  }

  function advance(s: DominoState, t: number, input: InputTrack) {
    const c0 = cue(t), c1 = cue(t + DOMINO_DT), { v, z } = s;
    if (c0.push < 0.5 && c1.push >= 0.5) for (let i = 0; i < n; i++) if (start[i] === 1) { v[i] += first; z[i] = 0; }
    for (let i = 0; i < n; i++) if (start[i] === 2 && c0.write(glyph[i]) < 0.5 && c1.write(glyph[i]) >= 0.5) { v[i] += begin; z[i] = 0; }
    const touch = input.at(t);
    if (touch.down) {
      [s.hx, s.hy] = spec.pick(touch.x, touch.y, t);
      if (!s.hand) {
        // Whatever it touches first tells what it is there for.
        let best = 1e9, up = true;
        for (let i = 0; i < n; i++) { const e = (x[i] - s.hx) ** 2 + (y[i] - s.hy) ** 2; if (e < best) { best = e; up = Math.abs(s.a[i]) < 0.5; } }
        s.hand = up ? 1 : -1;
        s.came = t;
      }
      s.last = t;
    } else {
      s.hand = 0;
      for (let i = 0; i < n; i++) if (s.w[i]) s.w[i]--;
    }
    const idle = t > spec.loose && !touch.down && t - s.last > 0.35 && c0.lift === 0, fine = Math.max(1, Math.ceil(c0.pace * 2 - 0.01));
    for (let q = 0; q < fine; q++) step(s, (DOMINO_DT * c0.pace) / fine, c0.lift, idle, s.hand > 0 ? 0.6 : 1.9, Math.min(250, 70 + (t - s.came) * 110));
  }
  return { init, clone, advance };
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

/* =============================================================================== pieces/domino */

/**
 * Domino: some two thousand slabs, one push. Each one is a body on its own hinge and falls because the one behind it hit
 * it; the speed of the front is what comes out of that. The field stands in lines around the word, like a raked garden;
 * the word stands along its own strokes, falls last, and is written by falling: only its slabs are white on the back.
 */
const params = {
  text: text('STILL', '文字', { max: 40, multiline: true, hint: '可換行；留空就只剩一圈圈的場地' }),
  font: font('700 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  size: num(1, '骨牌大小', { min: 0.8, max: 1.6, step: 0.05, unit: '×', hint: '越小片數越多' }),
  gap: num(0.46, '間距', { min: 0.38, max: 0.54, hint: '相對骨牌高度；越密，倒下後疊得越高' }),
  air: num(1, '留白', { min: 0, max: 2, step: 0.05, unit: '×', hint: '場地一圈圈之間露出多少地板' }),
  thick: num(0.14, '厚度', { min: 0.08, max: 0.19, hint: '厚的站得穩，要推得更過去才會倒' }),
  weight: num(1, '份量', { min: 0.7, max: 1.6, step: 0.05, unit: '×', hint: '越重倒得越慢，整段也跟著變長' }),
  body: color('#0a0a0a', '骨牌顏色'),
  face: color('#f4f4f2', '字的背面', { hint: '字倒下後朝上的那一面' }),
  back: color('#0a0a0a', '場地的背面', { hint: '其他骨牌倒下後朝上的那一面' }),
  floor: color('#f0240a', '地板顏色'),
  polish: num(0.7, '拋光', { min: 0, max: 1 }),
  shade: num(1, '影子長度', { min: 0.5, max: 1.6, step: 0.05, unit: '×' }),
};
type DominoOptions = Values<typeof params>;

/** Seconds from the push until the last one lies, for weight 1. */
const RUN = 3;
/** The same for the longest stroke of a letter: many small ones are written faster. */
const dominoStroke = (letters: number) => 1.15 * Math.min(1, Math.sqrt(6 / letters));
/** How fast time runs while the first ones tip. */
const SLOW = 0.48;

function score(o: DominoOptions): Score {
  const letters = Math.max(1, graphemes(o.text.replace(/\s+/g, '')).length), each = Math.min(0.13, 1.5 / letters) * o.weight;
  const k = o.weight, go = 0.02, down = go + RUN * k, write = down - 1.15 * k, done = write + each * (letters - 1) + dominoStroke(letters) * k, hold = Math.max(down, done) + 1.95, end = hold + 1.66;
  return {
    tracks: {
      push: { label: '推第一片', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: go, v: 1 }] },
      pace: { label: '快慢', count: 1, unit: '×', keys: [{ t: 0, v: SLOW, e: 'linear' }, { t: go + 0.55 * k, v: SLOW, e: [0.4, 0, 0.6, 1] }, { t: go + 1.15 * k, v: 1, e: 'hold' }, { t: hold, v: 0.6 }] },
      write: { label: '寫字', count: letters, each, keys: [{ t: write, v: 0, e: 'linear' }, { t: write + 0.04, v: 1 }] },
      lift: { label: '全部扶起', count: 1, keys: [{ t: hold + 0.04, v: 0, e: [0.4, 0.1, 0.75, 0.9] }, { t: end - 0.45, v: 1 }] },
      camera: { label: '鏡頭升降', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: go + 0.6 * k, v: 0.02, e: [0.5, 0, 0.36, 1] }, { t: down - 0.45 * k, v: 1, e: 'hold' }, { t: hold + 0.12, v: 1, e: [0.55, 0, 0.25, 1] }, { t: end, v: 0 },
      ] },
      orbit: { label: '鏡頭繞行', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: go + 0.6 * k, v: 0.04, e: [0.45, 0, 0.42, 1] }, { t: down - 0.5 * k, v: 0.93, e: 'linear' }, { t: hold, v: 1.05, e: [0.6, 0, 0.3, 1] }, { t: end, v: 0 },
      ] },
      follow: { label: '跟焦', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: go + 0.6 * k, v: 0.025, e: [0.42, 0.1, 0.6, 0.98] }, { t: down - 0.5 * k, v: 1, e: 'hold' }, { t: hold + 0.12, v: 1, e: [0.5, 0, 0.3, 1] }, { t: end, v: 0 },
      ] },
      lamp: { label: '燈的高度', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: go + 0.8 * k, v: 0, e: curves.swing }, { t: down, v: 0.8, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 },
      ] },
    },
    marks: [{ t: go + 0.45 * k, label: '過了重心' }, { t: write, label: '落筆' }, { t: Math.max(down, done), label: '全倒' }, { t: hold + 0.04, label: '扶起' }],
    hold,
    end,
  };
}

interface DominoView { eye: number[]; r: number[]; u: number[]; f: number[]; lens: number[]; target: number[]; far: number }
/** One cell of the picture of the floor. */
const CELL = 0.5;
const TAN = Math.tan((13.5 * Math.PI) / 180);

function look(target: number[], turn: number, tilt: number, far: number, aspect: number): DominoView {
  const ce = Math.cos(tilt), se = Math.sin(tilt), ca = Math.cos(turn), sa = Math.sin(turn);
  const f = [-sa * ce, -ca * ce, -se], r = [ca, -sa, 0], u = [-sa * se, -ca * se, ce];
  return { eye: target.map((c, i) => c - f[i] * far), f, r, u, lens: [1 / (TAN * aspect), 1 / TAN, Math.max(0.2, far * 0.12), far * 3 + 60], target, far };
}
const dot3 = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** A slab with its edges taken off: 24 corners, every one belongs to one side, so the light runs around the edge. */
function dominoShape(thick: number, e: number) {
  const h = [e / (DOMINO_WIDE / 2), e / (thick / 2), e / 0.5];
  const corner: number[] = [], face: number[] = [], index: number[] = [];
  const at = (axis: number, side: number, a: number, b: number) => axis * 8 + (side > 0 ? 4 : 0) + (a > 0 ? 1 : 0) + (b > 0 ? 2 : 0);
  for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) for (const b of [-1, 1]) for (const a of [-1, 1]) {
    const p = [0, 0, 0], n = [0, 0, 0], u = (axis + 1) % 3, v = (axis + 2) % 3;
    p[axis] = side; p[u] = a * (1 - h[u]); p[v] = b * (1 - h[v]); n[axis] = side;
    corner.push(p[0], (p[1] - 1) / 2, (p[2] + 1) / 2);
    face.push(...n);
  }
  const quad = (a: number, b: number, c: number, d: number) => index.push(a, b, c, a, c, d);
  for (let axis = 0; axis < 3; axis++) for (const s of [-1, 1]) quad(at(axis, s, -1, -1), at(axis, s, 1, -1), at(axis, s, 1, 1), at(axis, s, -1, 1));
  if (e > 0) for (let axis = 0; axis < 3; axis++) {
    const u = (axis + 1) % 3; // the edge between side `axis` and side `u`, running along the third
    for (const s of [-1, 1]) for (const q of [-1, 1]) quad(at(axis, s, q, -1), at(axis, s, q, 1), at(u, q, 1, s), at(u, q, -1, s));
  }
  if (e > 0) for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) index.push(at(0, x, y, z), at(1, y, z, x), at(2, z, x, y));
  // Every triangle the same way round, so that the far sides can be left out.
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => corner.slice(index[i + k] * 3, index[i + k] * 3 + 3)), p = b.map((v, k) => v - a[k]), q = c.map((v, k) => v - a[k]);
    const n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], m = [a[0] + b[0] + c[0], a[1] + b[1] + c[1] + 1.5, a[2] + b[2] + c[2] - 1.5];
    if (dot3(n, m) < 0) [index[i], index[i + 1]] = [index[i + 1], index[i]];
  }
  return { corner: Float32Array.from(corner), face: Float32Array.from(face), index: Uint16Array.from(index) };
}

function mount(host: Host<DominoOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const slabs = [4, 12].map((n) => g.program(dominoVert, dominoFrag(n))), ground = [4, 12].map((n) => g.program(dominoFloorVert, dominoFloorFrag(n)));
  const cast = g.program(dominoShadeVert, dominoShadeFrag), tile = g.program(quadVert, dominoTileFrag);
  const out = [11, 44].map((n) => g.program(quadVert, dominoOutFrag(n)));
  const plain = g.target(4, 4), moves = g.target(4, 4), tiles = g.target(4, 4, { linear: true });

  /* The stage: multisampled, colour and movement side by side. */
  const stage = gl.createFramebuffer()!;
  const keep = [0, 1, 2].map(() => gl.createRenderbuffer()!);
  const most = Math.min(4, (gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES) as Int32Array | null)?.[0] ?? 0);
  let stageKey = '';
  function sizeStage(w: number, h: number, samples: number) {
    const key = `${w} ${h} ${samples}`;
    if (key === stageKey) return;
    stageKey = key;
    g.resize(plain, w, h); g.resize(moves, w, h); g.resize(tiles, Math.ceil(w / 8), Math.ceil(h / 8));
    keep.forEach((b, i) => {
      gl.bindRenderbuffer(gl.RENDERBUFFER, b);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, i < 2 ? gl.RGBA8 : gl.DEPTH_COMPONENT24, samples || i === 2 ? w : 4, samples || i === 2 ? h : 4);
    });
    // Without multisampling the pictures are drawn into directly.
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    [plain, moves].forEach((t, i) => {
      if (samples) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.RENDERBUFFER, keep[i]);
      else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t.tex, 0);
    });
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, keep[2]);
  }

  /* The shadow map, read twice: compared, and as plain depth to find out how far away the caster is. */
  const night = gl.createTexture()!, dark = gl.createFramebuffer()!, compare = gl.createSampler()!, raw = gl.createSampler()!;
  let nightSize = 0;
  function sizeNight(n: number) {
    if (n === nightSize) return;
    nightSize = n;
    gl.bindTexture(gl.TEXTURE_2D, night);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, n, n, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, dark);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, night, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
  }
  for (const s of [compare, raw]) {
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.samplerParameteri(s, p, gl.CLAMP_TO_EDGE);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.samplerParameteri(s, p, s === compare ? gl.LINEAR : gl.NEAREST);
  }
  gl.samplerParameteri(compare, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.samplerParameteri(compare, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const askNight = () => {
    const p = gl.getParameter(gl.CURRENT_PROGRAM) as WebGLProgram;
    gl.uniform1i(gl.getUniformLocation(p, 'shadow'), 6);
    gl.uniform1i(gl.getUniformLocation(p, 'depths'), 7);
    for (const [unit, s] of [[6, compare], [7, raw]] as const) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, night);
      gl.bindSampler(unit, s);
    }
    gl.activeTexture(gl.TEXTURE0);
  };

  /* The floor from above, how much of it is taken: the light that is missing between the slabs. */
  const crowd = { tex: gl.createTexture()!, width: 1, height: 1 };
  let crowdData = new Uint8Array(4), taken = new Float32Array(4);

  let field!: DominoField, mesh: Mesh | null = null, block: Mesh | null = null, shape = '', built = 0, sim: Sim<DominoState> | null = null, simKey = '', warm: ReturnType<typeof setTimeout> | undefined, touched = false;
  let seats = new Float32Array(0), more = new Float32Array(0), kind = new Float32Array(0), tint = new Float32Array(0), rest = new Float32Array(0), order = new Int32Array(0), shown = 0;
  let leaving = true, final = { y: 0, far: 20 };
  const plane = g.mesh({ corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) } }, ['corner']);

  /** The last pose: the whole word in the frame, the garden running out of it on all sides. */
  function frame() {
    const aspect = host.width / host.height, [x0, y0, x1, y1] = field.box;
    let y = (y0 + y1) / 2, far = 20;
    for (let i = 0; i < 24; i++) {
      const o = [9, -9, 9, -9];
      // From where the camera is when the word is written to where it has drifted by the end.
      for (const turn of [-0.17, 0.01]) for (const px of [x0 - 0.15, x1 + 0.15]) for (const py of [y0, y1]) for (const z of [0, 0.4]) {
        const v = look([0, y, 0], turn, DOMINO_LOOK, far, aspect), e = [px - v.eye[0], py - v.eye[1], z - v.eye[2]], w = dot3(v.f, e), a = (dot3(v.r, e) / w) * v.lens[0], b = (dot3(v.u, e) / w) * v.lens[1];
        o[0] = Math.min(o[0], a); o[1] = Math.max(o[1], a); o[2] = Math.min(o[2], b); o[3] = Math.max(o[3], b);
      }
      far *= Math.max(Math.max(-o[0], o[1]) / 0.93, (o[3] - o[2]) / 2 / 0.72) ** 0.9;
      y -= ((o[2] + o[3]) / 2 + 0.03) * far * TAN * 0.9;
    }
    final = { y, far };
  }

  const view = (t: number): DominoView => {
    const s = host.score, v = at(s, 'camera', t), o = at(s, 'orbit', t), k = at(s, 'follow', t), aspect = host.width / host.height;
    const start = Math.min(1, aspect / 1.2) ** 0.5, close = 7.4 / start;
    const y = mix(field.home[1] + 1.35 * start, final.y, k), z = mix(0.42, 0, v);
    const far = Math.exp(mix(Math.log(close), Math.log(final.far), v));
    return look([mix(field.home[0] + 0.1, 0, k), y, z], mix(-1.2, -0.05, o), mix(0.2, DOMINO_LOOK, v), far, aspect);
  };

  function build() {
    const o = host.opts;
    field = dominoField({ text: o.text, font: o.font, size: o.size, gap: o.gap, air: o.air, seed: o.seed }, host.width, host.height);
    built++;
    const n = field.count;
    seats = new Float32Array(n * 4); more = new Float32Array(n * 4); kind = new Float32Array(n * 3);
    tint = Float32Array.from({ length: n }, (_, i) => ((((i * 7919 + o.seed * 104729) % 1009) / 1009) - 0.5) * 0.07);
    // The nearest are drawn first: whatever they hide costs nothing.
    order = Int32Array.from([...field.y.keys()].sort((a, b) => field.y[b] - field.y[a]));
    rest = new Float32Array(n);
    crowd.width = Math.ceil((field.all[2] - field.all[0]) / CELL); crowd.height = Math.ceil((field.all[3] - field.all[1]) / CELL);
    crowdData = new Uint8Array(crowd.width * crowd.height * 4); taken = new Float32Array(crowd.width * crowd.height * 4);
    gl.bindTexture(gl.TEXTURE_2D, crowd.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, crowd.width, crowd.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    shape = '';
  }
  function cut() {
    const key = `${built} ${depth()}`;
    if (key === shape) return;
    shape = key;
    mesh?.dispose(); block?.dispose();
    const make = (e: number) => {
      const s = dominoShape(depth(), e);
      return g.mesh({
        corner: { size: 3, data: s.corner }, face: { size: 3, data: s.face }, seat: { size: 4, data: seats, instanced: true }, more: { size: 4, data: more, instanced: true }, kind: { size: 3, data: kind, instanced: true },
      }, ['corner', 'face', 'seat', 'more', 'kind'], s.index);
    };
    // Rounded for close up; a plain one for the shadow and for when a rounded edge is thinner than a pixel.
    mesh = make(0.016);
    block = make(0);
  }

  function wake() {
    const o = host.opts, s = host.score, key = JSON.stringify([built, depth(), o.weight, s.hold, s.end, s.tracks.push, s.tracks.pace, s.tracks.write, s.tracks.lift]);
    if (key === simKey) return;
    simKey = key;
    /*
     * However long the way is, one run takes the same time: a longer one means smaller slabs, and small things fall faster.
     * A front runs at about 1.78 times the root of the pull (heights, seconds), whatever the gap.
     */
    const run = (RUN - 1.02) * o.weight, stroke = (dominoStroke(field.glyphs) - 0.12) * o.weight, small = field.word.indexOf(1);
    const gravity = (field.way / (1.78 * run)) ** 2, brisk = small < 0 ? gravity : (field.stroke / (1.78 * stroke)) ** 2 / field.size[small];
    const clip = (t: number) => (leaving ? t : Math.min(t, s.hold));
    const world = dominoFall({
      field, thick: depth(), gravity, brisk, teeter: 0.6 * o.weight * SLOW, loose: (s.marks?.[2].t ?? 0) + 0.3,
      cue: (t) => ({ push: at(s, 'push', t), write: (i) => at(s, 'write', t, i), lift: at(s, 'lift', clip(t)), pace: at(s, 'pace', t) }),
      pick: (x, y, t) => {
        const c = view(clip(t)), a = (x * 2 - 1) / c.lens[0], b = (1 - y * 2) / c.lens[1];
        const d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b), k = -c.eye[2] / Math.min(d[2], -0.02);
        return [c.eye[0] + d[0] * k, c.eye[1] + d[1] * k];
      },
    });
    sim = new Sim<DominoState>({ dt: DOMINO_DT, every: 48, init: world.init, clone: world.clone, advance: world.advance }, host.input);
    // Run ahead in small bites while the page is idle, so that jumping to the end finds its snapshots ready.
    const mine = sim, until = o.exit ? s.end : s.hold;
    let t = 0;
    const ahead = () => {
      if (sim !== mine || touched) return;
      const from = performance.now();
      while (t < until && performance.now() - from < 10) { t += 0.05; mine.at(Math.min(t, until)); }
      if (t < until) warm = setTimeout(ahead, 24);
    };
    clearTimeout(warm);
    touched = false;
    warm = setTimeout(ahead, 60);
  }

  /** Set very close, thick slabs would hold each other up: nothing would ever fall. */
  function depth() { return Math.min(host.opts.thick, host.opts.gap * 0.42); }

  /** Leans to buffers, for all that are in view or may throw a shadow into it. */
  function pose(s: DominoState, lead: number, pace: number, v: DominoView, reach: number) {
    const { count, x, y, yaw, next, dist, size, word, wide } = field, thick = depth(), w = crowd.width;
    taken.fill(0);
    rest.fill(-1);
    for (let i = 0; i < count; i++) {
      const a = clamp(s.a[i] + s.v[i] * pace * lead, -Math.PI / 2, Math.PI / 2), up = Math.cos(a), h = size[i];
      const j = next[i * 2];
      if (j >= 0 && a > 0.4 && s.a[j] > 0.2) {
        const S = dist[i * 2], room = S * Math.cos(s.a[j]) - thick - Math.sin(a - s.a[j]);
        if (room < 0.05) rest[j] = Math.cos(a - s.a[j]) - S * Math.sin(s.a[j]);
      }
      // Its share of the floor goes to the four cells around the middle of where it stands or lies.
      const out = 0.5 * h * Math.sin(a), u = (x[i] - Math.sin(yaw[i]) * out - field.all[0]) / CELL - 0.5, v = (y[i] + Math.cos(yaw[i]) * out - field.all[1]) / CELL - 0.5, u0 = Math.floor(u), v0 = Math.floor(v);
      const area = (h * h * 0.25) / (CELL * CELL), lies = clamp(Math.sin(a) * 1.6 - 0.6) * area, full = (0.7 + 0.3 * up) * area;
      for (let e = 0; e < 4; e++) {
        const uu = u0 + (e & 1), vv = v0 + (e >> 1), share = (e & 1 ? u - u0 : 1 - u + u0) * (e >> 1 ? v - v0 : 1 - v + v0), c = (vv * w + uu) * 4;
        taken[c] += full * share; taken[c + 1 + word[i]] += lies * share;
      }
    }
    for (let i = 0; i < taken.length; i++) crowdData[i] = Math.min(255, taken[i] * 255);
    shown = 0;
    const edge = [Math.hypot(1, v.lens[0]) * reach, Math.hypot(1, v.lens[1]) * reach];
    for (const i of order) {
      const e = [x[i] - v.eye[0], y[i] - v.eye[1], 0.4 - v.eye[2]], w = dot3(v.f, e);
      if (w < -reach || Math.abs(dot3(v.r, e)) * v.lens[0] > w + edge[0] || Math.abs(dot3(v.u, e)) * v.lens[1] > w + edge[1]) continue;
      const a = clamp(s.a[i] + s.v[i] * pace * lead, -Math.PI / 2, Math.PI / 2), k = shown * 4, q = shown * 3;
      seats[k] = x[i]; seats[k + 1] = y[i]; seats[k + 2] = a; seats[k + 3] = yaw[i];
      more[k] = s.v[i] * pace; more[k + 1] = rest[i]; more[k + 2] = Math.cos(a); more[k + 3] = tint[i];
      kind[q] = size[i]; kind[q + 1] = word[i]; kind[q + 2] = wide[i];
      shown++;
    }
    for (const m of [mesh!, block!]) { m.update('seat', seats); m.update('more', more); m.update('kind', kind); }
    gl.bindTexture(gl.TEXTURE_2D, crowd.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, crowd.width, crowd.height, gl.RGBA, gl.UNSIGNED_BYTE, crowdData);
  }

  /** The part of the floor in view, and the box around it as the lamp sees it. */
  function lampBox(v: DominoView, toLight: number[]) {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      const d = [0, 1, 2].map((i) => v.f[i] + (v.r[i] * a) / v.lens[0] + (v.u[i] * b) / v.lens[1]);
      const k = Math.min(d[2] < -1e-3 ? -v.eye[2] / d[2] : 1e9, v.far * 2.6);
      x0 = Math.min(x0, v.eye[0] + d[0] * k); x1 = Math.max(x1, v.eye[0] + d[0] * k);
      y0 = Math.min(y0, v.eye[1] + d[1] * k); y1 = Math.max(y1, v.eye[1] + d[1] * k);
    }
    const [ax, ay, bx, by] = field.all;
    x0 = clamp(x0 - 2, ax, bx - 2); x1 = clamp(x1 + 2, x0 + 2, bx);
    y0 = clamp(y0 - 3, ay, by - 2); y1 = clamp(y1 + 1, y0 + 2, by);
    const l = Math.hypot(toLight[0], toLight[1]), X = [toLight[1] / l, -toLight[0] / l, 0];
    const Y = [toLight[1] * X[2] - toLight[2] * X[1], toLight[2] * X[0] - toLight[0] * X[2], toLight[0] * X[1] - toLight[1] * X[0]], Z = toLight.map((c) => -c);
    const rows = [X, Y, Z].map((axis) => {
      let lo = 1e9, hi = -1e9;
      for (const x of [x0, x1]) for (const y of [y0, y1]) for (const z of [0, 1.02]) { const p = dot3(axis, [x, y, z]); lo = Math.min(lo, p); hi = Math.max(hi, p); }
      const m = 1 / (hi - lo + 0.02);
      return [axis[0] * m, axis[1] * m, axis[2] * m, (0.01 - lo) * m];
    });
    return rows;
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (['*', 'size', 'font', 'text', 'gap', 'air', 'seed'].some((k) => changed.has(k))) { build(); frame(); }
      cut();
      return 1;
    },
    onInput: (t) => { touched = true; sim?.forget(t); },
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host, W = g.canvas.width, H = g.canvas.height;
      // Past the hold either the way out is played or a visitor's take goes on: two different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim?.forget(s.hold); }
      wake();
      const state = sim!.at(clock), lead = clock - Math.floor(clock / DOMINO_DT + 1e-6) * DOMINO_DT, open = 0.5 / 24;
      const cam = view(t), was = view(t - open), v = at(s, 'camera', t), fine = still || quality > 0.8 ? 1 : 0;

      const high = mix(0.42, 0.55, at(s, 'lamp', t)) / o.shade, away = mix(0.62, 0.86, v);
      const toLight = [Math.sin(away) * Math.cos(high), -Math.cos(away) * Math.cos(high), Math.sin(high)];
      pose(state, lead, at(s, 'pace', clock), cam, 1.4 + 1 / Math.tan(high));
      const shade = lampBox(cam, toLight), body = [DOMINO_WIDE / 2, depth(), 1];

      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      g.blend('off');
      sizeNight(fine ? 1536 : quality > 0.5 ? 1024 : 768);
      gl.bindFramebuffer(gl.FRAMEBUFFER, dark);
      gl.viewport(0, 0, nightSize, nightSize);
      gl.clearDepth(1);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const lamp = { shadeX: shade[0], shadeY: shade[1], shadeZ: shade[2] };
      cast.use({ ...lamp, body });
      g.draw(block!, undefined, shown);

      const samples = fine ? most : 0;
      sizeStage(W, H, samples);
      gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      gl.viewport(0, 0, W, H);
      const haze = linear(o.floor).slice(0, 3).map((c) => Math.min(1, c * 0.16 * (Math.sin(high) * 1.55 + 0.3)));
      gl.clearBufferfv(gl.COLOR, 0, [...haze.map(Math.sqrt), 1]);
      gl.clearBufferfv(gl.COLOR, 1, [0.50196, 0.50196, 0, 1]);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      const at2 = [field.home[0], mix(field.home[1] + 0.2, final.y, at(s, 'follow', t)), 0.5], focus = dot3(cam.f, at2.map((c, i) => c - cam.eye[i]));
      const circle = 0.017 * H * (1 - v) ** 1.5;
      const look_ = {
        ...lamp, body, eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens: cam.lens, eye2: was.eye, camR2: was.r, camU2: was.u, camF2: was.f,
        open, aspect: W / H, toLight, red: linear(o.floor).slice(0, 3), white: linear(o.face).slice(0, 3), rake: linear(o.back).slice(0, 3), black: linear(o.body).slice(0, 3),
        pool: [cam.target[0] + 0.12 * cam.far * v, cam.target[1] - 0.1 * cam.far * v, cam.far * mix(1.1, 0.62, v), 1], blur: [focus, circle * 1.6, Math.max(0.001, 0.022 * H), H / 2],
        soft: 0.075, crowd, block: [field.all[0], field.all[1], 1 / (crowd.width * CELL), 1 / (crowd.height * CELL)], key: 1.45 * (0.66 / Math.sin(high)) ** 0.85, polish: o.polish, haze, hazy: Math.max(16, cam.far * 1.7), sheen: 0.5 + 0.5 * o.polish,
        reach: [cam.target[0], cam.target[1], 90, 90],
      };
      const paint = (p: Program, m: Mesh, mode?: number) => { p.use(look_); askNight(); g.draw(m, mode, m.instances ? shown : undefined); };
      {
        const close = 0.016 * H / (2 * TAN * cam.far) > (fine ? 0.6 : 1);
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.FRONT);
        paint(slabs[fine], close ? mesh! : block!);
        gl.disable(gl.CULL_FACE);
      }
      paint(ground[fine], plane, gl.TRIANGLE_STRIP);
      gl.bindSampler(6, null);
      gl.bindSampler(7, null);
      gl.disable(gl.DEPTH_TEST);

      if (samples) for (const [i, to] of [plain, moves].entries()) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
        gl.readBuffer(gl.COLOR_ATTACHMENT0 + i);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to.fbo);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }
      // Coarser copies for wide blurs, so that few looks are enough.
      gl.bindTexture(gl.TEXTURE_2D, plain.tex);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      const texel = [1 / W, 1 / H];
      g.begin(tiles, null);
      tile.use({ plain, moves, texel });
      g.draw();
      g.begin(null, null);
      out[fine].use({ plain, moves, tiles, frame: [...texel, 0.022 * H, 1], hard: samples ? 0 : 1 });
      g.draw();
    },
    dispose() {
      sim = null;
      clearTimeout(warm);
      gl.deleteFramebuffer(stage); gl.deleteFramebuffer(dark);
      keep.forEach((b) => gl.deleteRenderbuffer(b));
      gl.deleteTexture(night); gl.deleteTexture(crowd.tex);
      gl.deleteSampler(compare); gl.deleteSampler(raw);
      g.dispose();
    },
  };
}

const domino = define({
  id: 'domino',
  params,
  score,
  mount,
  poster: 0.8,
  ratio: 0.64,
  interactive: 'press',
  settle: 3.2,
  say: (o) => o.text.replace(/\s+/g, ' ').trim(),
});

export type { Piece, ScoreEdit, Key, Ease };
export { domino };
