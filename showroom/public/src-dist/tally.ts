/**
 * 點數  Tally
 * 同一批點把一張表說完：長條、圓、段落，主角離群，最後排成總數。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { tally } from './tally';
 *   const piece = tally('#stage', {
 *     data: 'Sleep 56 h\nWork 40 h\nScreens 21 h\nMeals 14 h\nHome 14 h\nTravel 7 h\nYours 16 h',
 *   });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 tally.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={tally} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.6:1。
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
 * 軌道　pour 收成圓、turn 圓盤轉動、lay 排成段落、leave 離群、pull 退後、lie 排成大字、swell 掃過大字、fall 落回長條
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 資料一行一項，名稱加數字就好；逗號、冒號、Tab、金額、百分比和單位都讀得懂，最多九行。
 * · 一點代表多少會自動取整數，右上角會寫出來；畫面上的數字就是已經到位的點數，全程不增不減。
 * · 最後的大字可以是總和，也可以換成一個短字；從左讀到右還是同一份比例。
 * · 第一格和最後一格相同，開啟循環與退場、循環間隔設 0 就接得起來。
 * · ONE WEEK 是一份編出來的時間表，加起來剛好 168 小時；ETAOIN 是英文字母的常見頻率表。
 *
 * 選項
 *   data         文字，最多 400 字                               資料：一行一項：名稱加數字，可帶單位；最多九行
 *                'Sleep 56 h\nWork 40 h\nScreens 21 h\nMeals 14 h\nHome 14 h\nTravel 7 h\nYours 16 h'
 *   row          7                     1–9 行                    主角：第幾行用強調色，中段會放大這一行
 *   title        'One week'            文字，最多 60 字          標題
 *   word         ''                    文字，最多 16 字          最後排成：留空 = 總和
 *   font         字重與字體名稱                                  字體：大字用這個粗細，小字自動用中等粗細
 *                '900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   dots         700                   300–1200 點               點數：大約幾點；一點代表多少會自動取整數
 *   size         0.84                  0.45–1                    點的大小：1 = 點和點相切
 *   format       'comma'               comma | space | point | short | plain  數字格式
 *   weight       0.4                   0–1                       重量：起步前退多少，到位時衝過頭多少
 *   rest         0.5                   0.1–2 秒                  停留：每一種排法站多久
 *   ground       '#0a0a0a'             顏色或 'transparent'      底色
 *   ink          '#f4f4f2'             顏色                      點的顏色
 *   hot          '#f0240a'             顏色                      強調色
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

/* =================================================================================== core/rand */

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

/* =========================================================================== pieces/tally/word */

interface TallyWord { x: Float32Array; y: Float32Array; pitch: number; width: number; height: number }

/**
 * Spread exactly n points over some pixels, evenly: every point sits in the middle of the pixels that are nearest to it
 * (Lloyd's relaxation). The outer rows follow the outline and the inner ones keep their distance.
 */
function tallyRelax(cells: readonly number[], W: number, H: number, n: number, depth: Float32Array): { x: Float64Array; y: Float64Array; pitch: number } {
  const area = cells.length / 2, pitch = Math.sqrt((area * 1.1547) / n);
  const px = new Float64Array(n), py = new Float64Array(n);
  /* Start from a lattice: as many of its points as are wanted, the rest dealt out along the pixels. */
  const solid = new Uint8Array(W * H);
  for (let k = 0; k < cells.length; k += 2) solid[cells[k + 1] * W + cells[k]] = 1;
  const seeds: number[] = [];
  for (let row = 0, y = pitch * 0.4; y < H - 1; y += pitch * 0.866, row++) {
    for (let x = pitch * (row & 1 ? 0.95 : 0.45); x < W - 1; x += pitch) if (solid[Math.round(y) * W + Math.round(x)]) seeds.push(x, y);
  }
  const have = seeds.length / 2;
  for (let i = 0; i < n; i++) {
    if (have >= n) { const k = Math.floor((i * have) / n) * 2; px[i] = seeds[k]; py[i] = seeds[k + 1]; }
    else if (i < have) { px[i] = seeds[i * 2]; py[i] = seeds[i * 2 + 1]; }
    else { const k = Math.floor(((i - have + 0.5) / (n - have)) * area) * 2; px[i] = cells[k] + 0.31; py[i] = cells[k + 1] + 0.17; }
  }
  const sx = new Float64Array(n), sy = new Float64Array(n), sn = new Float64Array(n);
  const near = new Float32Array(W * H), owner = new Int32Array(W * H), reach = pitch * 1.2, passes = 34;
  for (let pass = 0; pass < passes; pass++) {
    near.fill(reach * reach); owner.fill(-1); sx.fill(0); sy.fill(0); sn.fill(0);
    for (let i = 0; i < n; i++) {
      const x = px[i], y = py[i], x0 = Math.max(0, Math.ceil(x - reach)), x1 = Math.min(W - 1, Math.floor(x + reach)), y1 = Math.min(H - 1, Math.floor(y + reach));
      for (let v = Math.max(0, Math.ceil(y - reach)); v <= y1; v++) for (let u = x0, k = v * W + x0, dy = (v - y) * (v - y); u <= x1; u++, k++) {
        const d = (u - x) * (u - x) + dy;
        if (d < near[k]) { near[k] = d; owner[k] = i; }
      }
    }
    for (let k = 0; k < cells.length; k += 2) {
      const i = owner[cells[k + 1] * W + cells[k]];
      if (i >= 0) { sx[i] += cells[k]; sy[i] += cells[k + 1]; sn[i]++; }
    }
    // A little further than the middle: the same rest, sooner.
    const push = pass < passes - 8 ? 1.6 : 1;
    for (let i = 0; i < n; i++) if (sn[i]) {
      const x = px[i] + (sx[i] / sn[i] - px[i]) * push, y = py[i] + (sy[i] / sn[i] - py[i]) * push;
      px[i] = Math.min(W - 1, Math.max(0, x));
      py[i] = Math.min(H - 1, Math.max(0, y));
    }
  }
  /* Then they shoulder one another apart, and against the outline: the front row closes up into a clean edge. */
  const cell = pitch * 1.1, gw = Math.ceil(W / cell) + 1, gh = Math.ceil(H / cell) + 1, head = new Int32Array(gw * gh), next = new Int32Array(n);
  const deep = (x: number, y: number) => {
    const u = Math.min(W - 1.001, Math.max(0, x)), v = Math.min(H - 1.001, Math.max(0, y)), i = Math.floor(u), j = Math.floor(v), k = j * W + i, a = u - i, b = v - j;
    return (depth[k] * (1 - a) + depth[k + 1] * a) * (1 - b) + (depth[k + W] * (1 - a) + depth[k + W + 1] * a) * b;
  };
  const rounds = 64;
  let tight = pitch;
  for (let round = 0; round < rounds; round++) {
    head.fill(-1);
    for (let i = 0; i < n; i++) { const c = Math.floor(py[i] / cell) * gw + Math.floor(px[i] / cell); next[i] = head[c]; head[c] = i; }
    sx.fill(0); sy.fill(0);
    const gaps: number[] = [];
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(px[i] / cell), cy = Math.floor(py[i] / cell);
      let least = cell;
      for (let v = Math.max(0, cy - 1); v <= Math.min(gh - 1, cy + 1); v++) for (let u = Math.max(0, cx - 1); u <= Math.min(gw - 1, cx + 1); u++) {
        for (let j = head[v * gw + u]; j >= 0; j = next[j]) {
          if (j === i) continue;
          const dx = px[i] - px[j], dy = py[i] - py[j], d = Math.hypot(dx, dy) || 1e-3;
          if (d < least) least = d;
          if (d < cell) { const k = ((cell - d) / d) * 0.22; sx[i] += dx * k; sy[i] += dy * k; }
        }
      }
      gaps.push(least);
    }
    if (round === rounds - 1) { tight = gaps.sort((a, b) => a - b)[Math.floor(n * 0.1)]; break; }
    const calm = 1 - (round / rounds) * 0.6;
    for (let i = 0; i < n; i++) {
      let x = px[i] + sx[i] * calm, y = py[i] + sy[i] * calm;
      for (let again = 0; again < 2; again++) {
        const over = deep(x, y) + pitch * 0.43;
        if (over <= 0) break;
        const gx = deep(x + 1, y) - deep(x - 1, y), gy = deep(x, y + 1) - deep(x, y - 1), g = Math.hypot(gx, gy);
        // In a stroke too thin for two rows there is no slope in the middle, and nowhere to go.
        if (g < 0.5) break;
        x -= (gx / g) * over * 0.9; y -= (gy / g) * over * 0.9;
      }
      px[i] = Math.min(W - 1, Math.max(0, x)); py[i] = Math.min(H - 1, Math.max(0, y));
    }
  }
  return { x: px, y: py, pitch: Math.min(pitch, tight * 1.04) };
}

/** Smallest rings: so many points, at this radius, are exactly one step apart. */
const TALLY_HEARTS = [[1, 0], [2, 0.5], [3, 0.577], [4, 0.707], [5, 0.851]] as const;

/**
 * Exactly n points in a circle of radius 1, on rings one step apart. Which small ring sits in the middle, and how many go
 * round it, is chosen so that the points on every ring come out one step apart as well.
 */
function tallyDisc(n: number): { x: Float32Array; y: Float32Array; pitch: number } {
  let count: number[] = [1], inner = 0, miss = Infinity;
  for (const [heart, radius] of TALLY_HEARTS) for (let rings = 1; rings < 40; rings++) {
    const wish = Array.from({ length: rings - 1 }, (_, k) => Math.PI / Math.asin(0.5 / (radius + k + 1)));
    const sum = wish.reduce((a, b) => a + b, 0), rest = n - heart;
    if (rest < 0 || (rings === 1) !== (rest === 0)) continue;
    const tight = rings === 1 ? 1 : rest / sum, off = tight > 1 ? (tight - 1) * 2.5 : 1 - tight;
    if (off >= miss) continue;
    miss = off; inner = radius;
    // Whole points, the remainder handed out from the outside in.
    count = [heart, ...wish.map((v) => Math.floor(v * tight))];
    for (let k = rings - 1, left = n - count.reduce((a, b) => a + b, 0); left > 0; left--, k = k > 1 ? k - 1 : rings - 1) count[k]++;
  }
  const step = 1 / (inner + count.length - 0.5), x = new Float32Array(n), y = new Float32Array(n);
  let i = 0, pitch = n === 1 ? 1.4 : step;
  count.forEach((c, k) => {
    const r = (inner + k) * step;
    if (c > 1) pitch = Math.min(pitch, 2 * r * Math.sin(Math.PI / c));
    for (let q = 0; q < c; q++, i++) { const a = (q / c) * Math.PI * 2 + k * 2.4; x[i] = Math.cos(a) * r; y[i] = Math.sin(a) * r; }
  });
  return { x, y, pitch };
}

/** A word filled once stays filled: only its scale depends on the stage. */
const tallyWords = new Map<string, TallyWord>();
/** Its font has arrived: what was measured with a stand-in is worth nothing. */
const tallyForget = () => tallyWords.clear();

/** Fill a word with exactly n points. Coordinates run from the top left of the ink; the word is fitted into width × height. */
function tallyWord(said: string, font: string, n: number, width: number, height: number): TallyWord | null {
  if (!said.trim() || !n) return null;
  const key = `${said}|${font}|${n}`;
  let word = tallyWords.get(key);
  if (!word) {
    const made = tallyFill(said, font, n);
    if (!made) return null;
    if (tallyWords.size > 30) tallyWords.clear();
    tallyWords.set(key, (word = made));
  }
  const s = Math.min(width / word.width, height / word.height);
  return { x: word.x.map((v) => v * s), y: word.y.map((v) => v * s), pitch: word.pitch * s, width: word.width * s, height: word.height * s };
}

function tallyFill(said: string, font: string, n: number): TallyWord | null {
  const probe = rasterize(said, font, 100, 1);
  // About forty bitmap pixels for each dot: enough to weigh, quick to count.
  let ink = 0;
  for (let i = 0; i < probe.data.length; i++) ink += probe.data[i] > 127 ? 1 : 0;
  if (!ink) return null;
  const px = Math.min(100 * Math.sqrt((n * 40) / ink), 160000 / probe.width);
  const r = rasterize(said, font, px, 1);
  const W = r.width, H = r.height, cells: number[] = [];
  let x0 = W, x1 = 0, y0 = H, y1 = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (r.data[y * W + x] > 127) {
    cells.push(x, y);
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const spread = tallyRelax(cells, W, H, n, distanceField(r));
  return {
    x: Float32Array.from(spread.x, (v) => v + 0.5 - x0), y: Float32Array.from(spread.y, (v) => v + 0.5 - y0),
    pitch: spread.pitch, width: x1 - x0 + 1, height: y1 - y0 + 1,
  };
}

/* =========================================================================== pieces/tally/plan */

/** The poses, in the order in which the dots take them. The last one is the first again, reached by falling. */
const TALLY_BARS = 0, TALLY_DISCS = 1, TALLY_FIELD = 2, TALLY_COINS = 3, TALLY_WORD = 4, TALLY_BACK = 5;
/** Longest fall, and the time over which the falls land one after another, in seconds. */
const TALLY_FALL = 0.46, TALLY_FILL = 0.44;
/** Delays run from 0 to this many steps; the score says how long a step is. */
const TALLY_STEPS = 100;
/** So many rows at most. */
const TALLY_ROWS = 9;

interface TallyGroup {
  label: string;
  value: number;
  count: number;
  /** Index of its first dot. */
  from: number;
  hot: boolean;
  bar: { x: number; w: number };
  /** foot: the shelf that it stands on, on a wide stage. */
  disc: { x: number; y: number; r: number; foot: number };
  /** Its name in the field: left end, baseline, size, and the block cut out for it. */
  head: { x: number; y: number; size: number; w: number; h: number };
}
interface TallyPlan {
  n: number;
  groups: TallyGroup[];
  hot: number;
  /** Which group a dot counts for. */
  of: Uint8Array;
  /** Where every dot stands in each pose. In the discs: relative to the centre of its disc. */
  x: Float32Array[];
  y: Float32Array[];
  /** Radius of the dots in each pose. */
  r: number[];
  /** When a dot leaves for a pose, in steps. */
  lag: Float32Array[];
  /**
   * The wall: the enlarged row stands on a grid, and the crowd continues that grid on both sides, out of the picture.
   * Stepping back brings it into view. x and y are where a dot stands in the wall; ax, ay the middle of the row there, bx, by
   * its middle in the word, and p, q the distance between dots before and after.
   */
  wall: { x: Float32Array; y: Float32Array; ax: number; ay: number; bx: number; by: number; p: number; q: number };
  /** Share of the longest fall that a dot has to go. */
  drop: Float32Array;
  margin: number;
  /** Baseline of the header, size of small print and of the figures over the bars. */
  head: number;
  small: number;
  /** Size of the line over the coins and under the word. */
  mid: number;
  /** Sizes of names and figures under and over the bars, and with the discs. */
  type: { barName: number; barFigure: number; discName: number; discFigure: number };
  bars: { base: number; pitch: number; columns: number };
  wide: boolean;
  /** On a tall stage: left edge of the names beside the discs. */
  rail: number;
  /** How far the names reach below their baseline, as a share of their size. */
  deepest: number;
  coins: { x: number; y: number; w: number; h: number };
  word: { x: number; y: number; w: number; h: number; hotX: number; hotW: number };
  /** Room under the word for the whole table, on a tall stage. */
  table: { y: number; line: number } | null;
}

interface TallyBrief {
  rows: readonly TallyRow[];
  counts: readonly number[];
  hot: number;
  width: number;
  height: number;
  /** Dot diameter as a share of the distance between dots. */
  size: number;
  /** Font of the word, font of the labels. */
  font: string;
  plain: string;
  said: string;
  /** A row as the field sets it: name and figure. */
  heads: readonly string[];
  figures: readonly string[];
}

function tallyPlan(b: TallyBrief): TallyPlan {
  const { width: W, height: H, size } = b;
  const n = b.counts.reduce((a, c) => a + c, 0);
  const margin = clamp(Math.min(W, H) * 0.056, 12, 72);
  const small = clamp(Math.sqrt(W * H) * 0.029, 11, 48), large = small * 1.9, mid = small * 1.5;
  const wide = W >= H * 0.95;
  const head = margin + small * 0.74, top = head + margin * 0.85;
  const groups: TallyGroup[] = [];
  const of = new Uint8Array(n);
  let from = 0;
  b.rows.forEach((row, g) => {
    of.fill(g, from, from + b.counts[g]);
    groups.push({ label: row.label, value: row.value, count: b.counts[g], from, hot: g === b.hot, bar: { x: 0, w: 0 }, disc: { x: 0, y: 0, r: 0, foot: 0 }, head: { x: 0, y: 0, size: 0, w: 0, h: 0 } });
    from += b.counts[g];
  });
  const make = () => Array.from({ length: 6 }, () => new Float32Array(n));
  const x = make(), y = make(), lag = make(), drop = new Float32Array(n), r = [1, 1, 1, 1, 1, 1];
  const G = groups.length, most = Math.max(1, ...b.counts), inner = W - margin * 2;

  /* ---- bars: as many columns as make the dots largest ---- */
  const base = H - margin - small * 1.55, room = base - top - large * 1.05;
  let columns = 1, pitch = 0, worthy = 0;
  for (let k = 1; k <= 60; k++) {
    const p = Math.min(inner / (G * k + (G - 1) * Math.max(0.9, k * 0.13)), room / Math.ceil(most / k));
    // Whole rows look better than a few larger dots, above all in the bar that matters.
    let even = 0;
    groups.forEach((g) => { const over = g.count % k; even += (over ? (over === 1 ? -1 : 0) : 1) * (g.hot ? 3 : 1); });
    const worth = p * (1 + (0.35 * even) / (G + 2));
    if (worth > worthy) { worthy = worth; pitch = p; columns = k; }
  }
  const step = G > 1 ? (inner - columns * pitch) / (G - 1) : 0;
  groups.forEach((g, i) => {
    g.bar = { x: margin + step * i, w: columns * pitch };
    for (let k = 0; k < g.count; k++) {
      const row = Math.floor(k / columns);
      x[0][g.from + k] = g.bar.x + ((k % columns) + 0.5) * pitch;
      y[0][g.from + k] = base - (row + 0.5) * pitch;
    }
  });
  r[0] = r[5] = (pitch * size) / 2;

  const ink = (said: string, size: number) => (measurer(b.plain, 100).measureText(said).width * size) / 100;
  const type = { barName: small, barFigure: large, discName: small, discFigure: large };
  const fit = (said: readonly string[], widths: readonly number[], size: number, least: number) => {
    let s = size;
    said.forEach((w, i) => { if (w) s = Math.min(s, (widths[i] * size) / Math.max(1e-6, ink(w, size))); });
    return Math.max(least, s);
  };
  const names = groups.map((g) => g.label), slot = groups.map((g, i) => (i < G - 1 ? step - small * 0.5 : G > 1 ? g.bar.w : inner));
  type.barName = fit(names, slot, small, small * 0.72);
  type.barFigure = fit(b.figures, slot, large, small * 0.72);

  /* ---- discs: area is the figure. They stand on one shelf or two, whichever lets them grow largest ---- */
  const live = groups.filter((g) => g.count), roots = live.map((g) => 2 * Math.sqrt(g.count));
  const seen = groups.map((_, i) => i).filter((i) => groups[i].count);
  type.discName = fit(seen.map((i) => names[i]), seen.map(() => inner * (wide ? 0.3 : 0.4)), wide ? small : large * 0.8, small * 0.72);
  type.discFigure = fit(seen.map((i) => b.figures[i]), seen.map(() => inner * (wide ? 0.3 : 0.25)), wide ? large : large * 0.8, small * 0.72);
  if (wide && live.length) {
    const said = seen.map((i) => Math.min(inner * 0.3, Math.max(ink(names[i], type.discName), ink(b.figures[i], type.discFigure))));
    const under = type.discFigure * 1.1 + type.discName * 1.35, aside = small * 0.8, apart = small * 1.2, room = H - margin - top;
    const cell = (k: number, c: number) => Math.max(roots[k] * c, said[k]);
    const row = (from: number, to: number, c: number) => { let w = 0; for (let k = from; k < to; k++) w += cell(k, c) + (k > from ? aside : 0); return w; };
    const tallest = (from: number, to: number) => Math.max(...roots.slice(from, to));
    // A layout: how many stand alone at the left, as high as the picture (none or one), and where the second shelf begins.
    let best = { c: 0, alone: 0, cut: live.length }, worth = 0;
    for (const alone of live.length > 2 && roots[0] >= tallest(0, live.length) ? [0, 1] : [0]) for (let cut = alone + 1; cut <= live.length; cut++) {
      if (alone && cut === live.length) continue;
      const two = cut < live.length, left = (c: number) => (alone ? cell(0, c) + aside : 0);
      const fits = (c: number) => left(c) + Math.max(row(alone, cut, c), two ? row(cut, live.length, c) : 0) <= inner
        && (alone ? roots[0] * c + under : 0) <= room && tallest(alone, cut) * c + under + (two ? tallest(cut, live.length) * c + under + apart : 0) <= room;
      let c = 0;
      for (let half = Math.max(W, H); half > 0.01; half /= 2) if (fits(c + half)) c += half;
      // One line reads best: two have to earn it, and a giant beside them even more.
      const merit = c * (alone ? 0.8 : two ? 0.9 : 1);
      if (merit > worth) { worth = merit; best = { c, alone, cut }; }
    }
    const { c, alone, cut } = best, two = cut < live.length;
    const stand = (from: number, to: number, x0: number, foot: number) => {
      const free = margin + inner - x0 - row(from, to, c), gap = aside + (to - from > 1 ? Math.min(free / (to - from - 1), small * 6) : 0);
      for (let k = from, x = x0; k < to; x += cell(k, c) + gap, k++) live[k].disc = { x: x + (roots[k] * c) / 2, y: foot - (roots[k] * c) / 2, r: (roots[k] * c) / 2, foot };
    };
    const upper = tallest(alone, cut) * c, high = two ? upper + under + apart + tallest(cut, live.length) * c : upper;
    const all = Math.max(high, alone ? roots[0] * c : 0) + under, foot = top + (room + all) / 2 - under;
    const x0 = margin + (alone ? cell(0, c) + aside : 0);
    if (alone) stand(0, 1, margin, foot);
    stand(alone, cut, x0, two ? foot - high + upper : foot);
    if (two) stand(cut, live.length, x0, foot);
  } else if (live.length) {
    const sum = roots.reduce((a, b) => a + b, 0), across = H - margin - top, few = live.length - 1;
    const c = Math.min((across - few * small * 0.35) / sum, (inner * 0.56) / Math.max(...roots)), between = few ? (across - c * sum) / few : 0;
    const axis = margin + (c * Math.max(...roots)) / 2;
    let along = top;
    live.forEach((g, k) => {
      const R = (roots[k] * c) / 2;
      g.disc = { x: axis, y: few ? along + R : (top + H - margin) / 2, r: R, foot: 0 };
      along += R * 2 + between;
    });
  }
  const rail = margin + Math.max(0, ...groups.map((g) => g.disc.r)) * 2 + small * 1.2;

  /* ---- field: set like a page. The largest comes first, each on a new line; its name is an initial, cut into the block as
     many lines deep as the row is heavy. ---- */
  const rank = groups.map((_, i) => i).sort((p, q) => groups[q].count - groups[p].count || p - q).filter((i) => groups[i].count);
  const inks = b.heads.map((w) => measurer(b.plain, 100).measureText(w)), wides = inks.map((m) => m.width / 100);
  const deepest = Math.max(0, ...rank.map((i) => inks[i].actualBoundingBoxDescent / 100)), tall = Math.max(0.6, ...rank.map((i) => inks[i].actualBoundingBoxAscent / 100)) + deepest;
  const floor = H - margin;
  const set = (cols: number): number => {
    const p = inner / cols, dot = p * size, air = (p - dot) / 2;
    let line = 0;
    const starts: number[] = [];
    for (const i of rank) {
      const g = groups[i];
      let deep = g.count > cols * 4 ? 3 : 2, type = 0, cells = 0;
      for (; deep > 0; deep--) {
        type = ((deep - 1) * p + dot * 0.8) / tall;
        cells = Math.ceil((wides[i] * type + dot * 0.75) / p);
        if (cells <= cols * 0.7) break;
      }
      if (deep < 1) {
        deep = 1;
        type = Math.min(type, (inner * 0.8) / wides[i]);
        cells = Math.min(cols, Math.ceil((wides[i] * type + dot * 0.75) / p));
      }
      starts.push(line);
      g.head = { x: margin + air, y: line + deep, size: type, w: wides[i] * type, h: (deep - 1) * p + dot };
      let row = 0, col = cells;
      for (let q = 0; q < g.count; q++) {
        if (col >= cols) { row++; col = row < deep ? cells : 0; }
        if (col >= cols) { row = deep; col = 0; }
        x[2][g.from + q] = margin + (col + 0.5) * p;
        y[2][g.from + q] = line + row + 0.5;
        col++;
      }
      line += Math.max(deep, row + 1);
    }
    // What is left over goes between the rows, as between paragraphs.
    const spare = floor - top - line * p, gap = Math.min(p * 0.8, spare / Math.max(1, rank.length - 1));
    if (spare < 0 || gap < p * 0.3) return 0;
    const over = top + (spare - gap * (rank.length - 1)) / 2;
    rank.forEach((i, k) => {
      const g = groups[i], down = over + gap * k;
      for (let q = g.from; q < g.from + g.count; q++) y[2][q] = down + y[2][q] * p;
      g.head.y = down + g.head.y * p - air - dot * 0.2 - deepest * g.head.size;
    });
    return p;
  };
  if (n) for (let cols = 5; cols < 260; cols++) { const p = set(cols); if (p) { r[2] = (p * size) / 2; break; } }

  /* ---- coins: the camera goes in on one row until its dots are as large as the frame allows ---- */
  const file = new Int32Array(groups[b.hot]?.count ?? 0); // column of each coin
  const star = groups[b.hot], coins = { x: margin, y: top, w: inner, h: 0 };
  let grid = 1, files = 1; // of the coins: distance, columns
  if (star?.count) {
    const over = head + mid * 0.9, tall = floor - over;
    let best = 0, cols = 1;
    for (let k = 1; k <= star.count; k++) {
      const lines = Math.ceil(star.count / k), p = Math.min(inner / k, tall / lines) * (1 - 0.16 * (lines * k - star.count) / k);
      if (p > best) { best = p; cols = k; }
    }
    const lines = Math.ceil(star.count / cols), p = Math.min(inner / cols, tall / lines), was = r[2];
    r[3] = (p * size) / 2;
    grid = p; files = cols;
    coins.w = cols * p; coins.h = lines * p;
    coins.x = margin; coins.y = floor - coins.h;
    if (coins.h < tall * 0.7) coins.y -= (tall - coins.h) * 0.5;
    let first = Infinity, last = -Infinity, cx = 0;
    for (let i = star.from; i < star.from + star.count; i++) { first = Math.min(first, y[2][i]); last = Math.max(last, y[2][i]); cx += x[2][i] / star.count; }
    const zoom = r[3] / was, place = rank.indexOf(b.hot);
    for (let i = 0; i < n; i++) {
      const g = of[i];
      if (g === b.hot) {
        const k = i - star.from;
        x[3][i] = coins.x + ((k % cols) + 0.5) * p;
        y[3][i] = coins.y + (Math.floor(k / cols) + 0.5) * p;
        file[k] = k % cols;
        lag[3][i] = 10 * (k / star.count);
        continue;
      }
      // The crowd is as large as the coins now, and just out of the picture: what was above lies above, the rest below.
      const up = rank.indexOf(g) < place;
      x[3][i] = W / 2 + (x[2][i] - cx) * zoom;
      y[3][i] = up ? -r[3] * 1.3 - (first - y[2][i]) * zoom - r[3] : H + r[3] * 1.3 + (y[2][i] - last) * zoom + r[3];
      lag[3][i] = 6 + clamp((up ? first - y[2][i] : y[2][i] - last) / H, 0, 1) * 14;
    }
  }

  /* ---- the word: read from left to right it is still the whole, divided ---- */
  const table = !wide && H > W * 1.2 ? { y: 0, line: small * 1.62 } : null;
  const under = table ? table.line * (G + 1) + margin : mid * 2;
  const word = tallyWord(b.said, b.font, n, inner, H - margin - top - under);
  const box = { x: margin, y: top, w: 0, h: 0, hotX: margin, hotW: 0 };
  if (word) {
    box.w = word.width; box.h = word.height;
    box.x = margin + (inner - word.width) / 2;
    box.y = top + (H - margin - top - under - word.height) * 0.5;
    r[4] = (word.pitch * size) / 2;
    const order = Array.from({ length: n }, (_, i) => i).sort((p, q) => word.x[p] - word.x[q]);
    let hot0 = Infinity, hot1 = -Infinity;
    for (const g of groups) {
      const slots = order.slice(g.from, g.from + g.count);
      const dots = Array.from({ length: g.count }, (_, k) => g.from + k).sort((p, q) => x[3][p] - x[3][q] || y[3][p] - y[3][q]);
      // The wall of coins folds up like a blind: each of its columns stays a column.
      if (g.hot) for (let k = 0; k < g.count;) {
        let e = k;
        while (e < g.count && file[dots[e] - g.from] === file[dots[k] - g.from]) e++;
        slots.splice(k, e - k, ...slots.slice(k, e).sort((p, q) => word.y[p] - word.y[q]));
        k = e;
      }
      dots.forEach((i, k) => {
        x[4][i] = box.x + word.x[slots[k]];
        y[4][i] = box.y + word.y[slots[k]];
        if (g.hot) { hot0 = Math.min(hot0, x[4][i] - r[4]); hot1 = Math.max(hot1, x[4][i] + r[4]); }
      });
    }
    if (hot1 > hot0) { box.hotX = hot0; box.hotW = hot1 - hot0; }
    // The row itself turns first; the rest follows, the nearest to it before the farthest.
    const middle = (hot0 + hot1) / 2, far = Math.max(middle - box.x, box.x + box.w - middle, 1);
    for (let i = 0; i < n; i++) lag[4][i] = of[i] === b.hot ? 0 : 100 * clamp((Math.abs(x[4][i] - middle) - (hot1 - hot0) / 2) / far);
  }
  const wall = {
    x: x[3].slice(), y: y[3].slice(), ax: coins.x + coins.w / 2, ay: coins.y + coins.h / 2,
    bx: box.hotX + box.hotW / 2, by: box.y + box.h / 2, p: grid, q: r[4] / (size / 2),
  };
  if (word && star?.count) {
    // As many lines as the word is high, on the lines of the coins; read from left to right the dots keep their order.
    const lines = Math.round(coins.h / grid), high = Math.max(lines, Math.round(box.h / wall.q)), over = Math.round((lines - high) / 2);
    for (const side of [-1, 1]) {
      // The first column waits just outside the frame, however wide the margin is.
      const out = (side < 0 ? coins.x : W - coins.x - coins.w) + grid * 0.12;
      const line = Array.from({ length: n }, (_, i) => i).filter((i) => (side < 0 ? of[i] < b.hot : of[i] > b.hot)).sort((p, q) => (x[4][p] - x[4][q]) * side);
      for (let c = 0; c * high < line.length; c++) {
        const file = line.slice(c * high, (c + 1) * high).sort((p, q) => y[4][p] - y[4][q]), short = Math.floor((high - file.length) / 2);
        file.forEach((i, k) => {
          wall.x[i] = coins.x + (side < 0 ? -c - 0.5 : files + c + 0.5) * grid + side * out;
          wall.y[i] = coins.y + (over + short + k + 0.5) * grid;
        });
      }
    }
  }
  if (table) table.y = floor - table.line * G + table.line * 0.7;

  /* ---- who goes where, and when ---- */
  groups.forEach((g, gi) => {
    if (!g.count) return;
    const dots = Array.from({ length: g.count }, (_, k) => g.from + k);
    // Bar to disc: whatever is nearest to the centre goes there first, row by row, alternately from the left and the right.
    const key = (i: number) => {
      const row = Math.floor((i - g.from) / columns), col = (i - g.from) % columns;
      return Math.abs(base - (row + 0.5) * pitch - g.disc.y) / pitch + 0.9 * ((row & 1 ? columns - 1 - col : col) / columns);
    };
    const near = dots.slice().sort((p, q) => key(p) - key(q));
    const rows = Math.ceil(most / columns);
    const disc = tallyDisc(g.count);
    r[1] = Math.min(gi ? r[1] || 1e9 : 1e9, (disc.pitch * g.disc.r * size) / 2);
    near.forEach((i, k) => {
      x[1][i] = disc.x[k] * g.disc.r; y[1][i] = disc.y[k] * g.disc.r;
      lag[1][i] = Math.min(100, gi * (24 / G) + (g.hot ? 10 : 0) + 66 * (Math.floor(k / columns) + (k % columns) / columns) / rows);
      // Disc to field: the outermost seed leaves first and becomes the first of its run.
      lag[2][i] = rank.indexOf(gi) * (18 / G) + 82 * ((g.count - 1 - k) / most) ** 0.85;
    });
    const spots = dots.map((i) => [x[2][i], y[2][i], x[3][i], y[3][i], lag[3][i], x[4][i], y[4][i], lag[4][i], wall.x[i], wall.y[i]]);
    near.forEach((i, k) => {
      const s = spots[g.count - 1 - k];
      [x[2][i], y[2][i], x[3][i], y[3][i], lag[3][i], x[4][i], y[4][i], lag[4][i], wall.x[i], wall.y[i]] = s;
    });
    // Word to bars: the lowest dot falls to the lowest place.
    const low = dots.slice().sort((p, q) => y[4][q] - y[4][p]);
    for (let row = 0; row * columns < g.count; row++) {
      low.slice(row * columns, (row + 1) * columns).sort((p, q) => x[4][p] - x[4][q]).forEach((i, k) => {
        x[5][i] = g.bar.x + (k + 0.5) * pitch;
        y[5][i] = base - (row + 0.5) * pitch;
        lag[5][i] = (row + 0.8 * (row & 1 ? columns - 1 - k : k) / columns) / rows; // landing order, made a delay below
      });
    }
  });
  let deep = 1;
  for (let i = 0; i < n; i++) deep = Math.max(deep, y[5][i] - y[4][i]);
  for (let i = 0; i < n; i++) {
    drop[i] = Math.sqrt(Math.max(0.06, (y[5][i] - y[4][i]) / deep));
    lag[5][i] = lag[5][i] * TALLY_STEPS + ((1 - drop[i]) * TALLY_FALL * TALLY_STEPS) / TALLY_FILL;
  }
  return { n, groups, hot: b.hot, deepest, of, x, y, r, lag, wall, drop, margin, head, small, mid, type, bars: { base, pitch, columns }, wide, rail, coins, word: box, table };
}

/** Make a line of type fit: smaller first, then shorter. */
function tallyFit(ctx: CanvasRenderingContext2D, said: string, font: string, size: number, width: number): [string, number] {
  ctx.font = fontAt(font, size);
  const w = ctx.measureText(said).width;
  if (w <= width || !said) return [said, size];
  const least = size * 0.72;
  if (w * 0.72 <= width) return [said, (size * width) / w];
  ctx.font = fontAt(font, least);
  let cut = said;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1).trimEnd();
  return [`${cut}…`, least];
}

/* =========================================================================== pieces/tally/data */

/** One row of the visitor's data. */
interface TallyRow { label: string; value: number }
interface TallyData {
  rows: TallyRow[];
  /** What stands before or after every figure: '$', 'h', '%'. */
  before: string;
  after: string;
}
type TallyFormat = 'comma' | 'space' | 'point' | 'short' | 'plain';

const TALLY_MONEY = '(?:NT\\$|US\\$|HK\\$|[$€£¥₩])';
const TALLY_NUMBER = '(?<![\\d.])(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?|\\.\\d+)';
const tallyLast = new RegExp(`(${TALLY_MONEY})?\\s?${TALLY_NUMBER}\\s*([^\\d\\s]{0,8})\\s*$`, 'u');
const tallyFirst = new RegExp(`^\\s*(${TALLY_MONEY})?\\s?${TALLY_NUMBER}([%°]?)[\\s,:;=|]+(.*)$`, 'u');

/** "Label 340", "Label, 1,340", "Label: 34 %", "$12.5 Label", tabs, full-width figures: whatever has a name and a number. */
function tallyRead(source: string): TallyData {
  const rows: TallyRow[] = [];
  const marks = new Map<string, number>();
  let before = '';
  for (const raw of source.normalize('NFKC').split('\n')) {
    if (rows.length === TALLY_ROWS) break;
    const line = raw.trim();
    let label = '', figure = '', sign = '', unit = '';
    const end = tallyLast.exec(line);
    if (end) { label = line.slice(0, end.index); sign = end[1] ?? ''; figure = end[2]; unit = end[3]; }
    else {
      const head = tallyFirst.exec(line);
      if (!head) continue;
      [, sign = '', figure, unit, label] = head;
    }
    label = label.replace(/[\s,:;=|\-–—、]+$/u, '').trim();
    if (!label && unit.length > 1) { label = unit; unit = ''; }
    const value = Number(figure.replace(/,/g, ''));
    if (!Number.isFinite(value)) continue;
    rows.push({ label, value });
    if (sign) before = sign;
    if (unit) marks.set(unit, (marks.get(unit) ?? 0) + 1);
  }
  const after = [...marks].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
  return { rows, before, after };
}

/** What one dot stands for: a round amount that brings the number of dots near the wanted one. */
function tallyUnit(total: number, wanted: number): number {
  if (!(total > 0)) return 1;
  let best = 1, off = Infinity;
  const ten = Math.floor(Math.log10(total / wanted));
  for (let k = ten - 1; k <= ten + 1; k++) for (const m of [1, 2, 2.5, 5]) {
    const unit = m * 10 ** k, miss = Math.abs(Math.log(total / unit / wanted));
    if (miss < off && total / unit <= 1250) { off = miss; best = unit; }
  }
  return Number(best.toPrecision(3));
}

/** Share out whole dots so that they add up to the total: the largest remainders get the last ones. */
function tallyShare(values: readonly number[], unit: number): number[] {
  const exact = values.map((v) => v / unit), out = exact.map(Math.floor);
  let left = Math.round(exact.reduce((a, b) => a + b, 0)) - out.reduce((a, b) => a + b, 0);
  for (const i of exact.map((_, k) => k).sort((a, b) => (exact[b] % 1) - (exact[a] % 1))) if (left > 0 && exact[i] % 1 > 0) { out[i]++; left--; }
  return out;
}

/** As many decimals as the figures themselves have, three at most. */
function tallyPlaces(values: readonly number[]): number {
  for (let d = 0; d < 3; d++) if (values.every((v) => Math.abs(v * 10 ** d - Math.round(v * 10 ** d)) < 1e-6)) return d;
  return 3;
}

function tallySet(value: number, places: number, format: TallyFormat): string {
  let tail = '';
  if (format === 'short') for (const [size, letter] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']] as const) {
    if (value >= size) { value /= size; tail = letter; places = value < 100 ? 1 : 0; break; }
  }
  let [whole, part = ''] = value.toFixed(places).split('.');
  if (tail) part = part.replace(/0+$/, '');
  const gap = { comma: ',', space: '\u2009', point: '.', short: ',', plain: '' }[format];
  whole = whole.replace(/\B(?=(\d{3})+$)/g, gap);
  return whole + (part ? (format === 'point' ? ',' : '.') + part : '') + tail;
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

/* ========================================================================== pieces/tally/paint */

/**
 * The dots, drawn as what a shutter sees of them: a disc that travels in a straight line while it is open covers every point
 * for as long as the chord through that point is long. Coverage of the plain and of the highlighted dots goes into two
 * channels, the greater one winning, so that a crowd in motion shows no seams; colour comes afterwards, in one go.
 */
const tallyVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 run;    // where the dot is when the shutter opens and when it closes, px
layout(location = 2) in vec2 kind;   // radius in px, 1 for the highlighted ones
uniform vec2 size;
out vec2 at;
out vec3 dot_;
void main() {
  vec2 d = run.zw - run.xy;
  float l = length(d);
  vec2 u = l > 0.001 ? d / l : vec2(1.0, 0.0);
  at = corner * vec2(l * 0.5 + kind.x + 1.5, kind.x + 1.5);
  dot_ = vec3(kind.x, l, kind.y);
  vec2 p = (run.xy + run.zw) * 0.5 + u * at.x + vec2(-u.y, u.x) * at.y;
  gl_Position = vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 0.0, 1.0);
}`;
const tallyFrag = `#version 300 es
precision highp float;
in vec2 at;
in vec3 dot_;
out vec4 o;
void main() {
  float r = dot_.x, l = dot_.y, d = abs(at.y);
  float still = clamp(0.5 - (length(at) - r), 0.0, 1.0);
  float h = sqrt(max(r * r - d * d, 0.0)), half_ = max(l, 0.5) * 0.5;
  float seen = clamp((min(at.x + h, half_) - max(at.x - h, -half_)) / (half_ * 2.0), 0.0, 1.0) * clamp(0.5 - (d - r), 0.0, 1.0);
  // Light adds up faster than paint: a smear is brighter than its share of the time.
  float c = mix(still, pow(seen, 0.62), smoothstep(0.6, 1.8, l));
  o = dot_.z > 0.5 ? vec4(0.0, c, 0.0, 1.0) : vec4(c, 0.0, 0.0, 1.0);
}`;
const tallyMix = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D dots, words;
uniform vec4 ground, ink, hot;       // premultiplied
void main() {
  vec4 c = texture(dots, uv), w = texture(words, vec2(uv.x, 1.0 - uv.y));
  vec4 k = mix(mix(ground, ink, c.r), hot, c.g);
  o = k * (1.0 - w.a) + w;
}`;

interface TallyLine { font: string; paint: string; said: string; x: number; y: number; size: number; shown: number; align: CanvasTextAlign }

class TallyPaint {
  private g: GL;
  private dots;
  private mix;
  private crowd: Target;
  private mesh: Mesh | null = null;
  private room = 0;
  private words: Tex | null = null;
  private wrote = '';
  /** Small print is set by the browser, on a sheet that lies over the dots. */
  private sheet = document.createElement('canvas');
  readonly pen = this.sheet.getContext('2d')!;
  /** x0, y0, x1, y1 of every dot in device pixels; radius and kind. */
  run = new Float32Array(0);
  kind = new Float32Array(0);

  constructor(canvas: HTMLCanvasElement) {
    this.g = new GL(canvas);
    this.dots = this.g.program(tallyVert, tallyFrag);
    this.mix = this.g.program(quadVert, tallyMix);
    this.crowd = this.g.target(4, 4, { linear: false });
  }

  /** Make room for n dots. */
  seat(n: number) {
    if (n === this.room) return;
    this.mesh?.dispose();
    this.room = n;
    this.run = new Float32Array(n * 4);
    this.kind = new Float32Array(n * 2);
    this.mesh = n ? this.g.mesh({
      corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) },
      run: { size: 4, data: this.run, instanced: true },
      kind: { size: 2, data: this.kind, instanced: true },
    }, ['corner', 'run', 'kind']) : null;
  }

  private write(lines: readonly TallyLine[], bullet: readonly number[] | null, px: number, ink: string) {
    const { g, sheet, pen } = this, { width: W, height: H } = g.canvas;
    const key = JSON.stringify([W, H, px, bullet, ink, lines]);
    if (key === this.wrote && this.words) return;
    this.wrote = key;
    if (sheet.width !== W || sheet.height !== H) { sheet.width = W; sheet.height = H; }
    pen.setTransform(px, 0, 0, px, 0, 0);
    pen.clearRect(0, 0, W, H);
    pen.textBaseline = 'alphabetic';
    for (const l of lines) {
      pen.font = l.font; pen.fillStyle = l.paint; pen.textAlign = l.align;
      if (l.shown >= 1) { pen.fillText(l.said, l.x, l.y); continue; }
      // It comes up from behind its own baseline, and goes down behind it.
      pen.save();
      pen.beginPath();
      pen.rect(0, l.y - l.size * 1.05, W / px, l.size * 1.32);
      pen.clip();
      pen.fillText(l.said, l.x, l.y + (1 - l.shown) * l.size * 1.3);
      pen.restore();
    }
    if (bullet) { pen.fillStyle = ink; pen.beginPath(); pen.arc(bullet[0], bullet[1], bullet[2], 0, Math.PI * 2); pen.fill(); }
    const { gl } = g;
    if (!this.words) { this.words = g.texture(sheet, { linear: false }); return; }
    gl.bindTexture(gl.TEXTURE_2D, this.words.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }

  draw(n: number, windows: readonly (readonly number[])[], lines: readonly TallyLine[], bullet: readonly number[] | null, px: number, paints: { ground: string; ink: string; hot: string }) {
    const { g, crowd } = this, { gl } = g, { width: W, height: H } = g.canvas;
    this.write(lines, bullet, px, paints.ink);
    g.resize(crowd, W, H);
    g.blend('off');
    g.begin(crowd);
    if (n && this.mesh) {
      this.mesh.update('run', this.run);
      this.mesh.update('kind', this.kind);
      this.dots.use({ size: [W, H] });
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      g.draw(this.mesh, gl.TRIANGLE_STRIP, n);
      gl.blendEquation(gl.FUNC_ADD);
      g.blend('off');
    }
    // Windows in the crowd: what moves passes behind a name.
    gl.enable(gl.SCISSOR_TEST);
    for (const [x, y, w, h] of windows) {
      gl.scissor(Math.round(x * px), H - Math.round((y + h) * px), Math.max(0, Math.round(w * px)), Math.max(0, Math.round(h * px)));
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.disable(gl.SCISSOR_TEST);
    const paint = (css: string) => { const [r, gr, b, a] = rgba(css); return [r * a, gr * a, b * a, a]; };
    g.begin(null);
    this.mix.use({ dots: crowd, words: this.words!, ground: paint(paints.ground), ink: paint(paints.ink), hot: paint(paints.hot) });
    g.draw();
  }

  dispose() { this.g.dispose(); }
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

/* =========================================================================== pieces/tally/hand */

/** A hand among the dots. From its first touch on, the story stands still in the pose it was going to. */
interface TallyTouch {
  on: boolean;
  pose: number;
  /** The story's own clock stops here. */
  stop: number;
  down: boolean;
  /** When the hand let go; when everything falls back into the bars. */
  up: number;
  fell: number;
  hx: number; hy: number; hvx: number; hvy: number;
  /** In px and px/s. While falling, x and y are where the fall began. */
  x: Float32Array; y: Float32Array; vx: Float32Array; vy: Float32Array; r: Float32Array;
  /** Where each dot belongs. */
  ax: Float32Array; ay: Float32Array;
  /** Bars: the column a dot stands in, counted over all bars, and how high up. -1: in the hand. */
  column: Int16Array; level: Int16Array; grip: Int16Array;
  /** The same, before the fall. */
  oldColumn: Int16Array; oldLevel: Int16Array;
  gripped: number;
  /** The bar that the hand is taking from. */
  source: number;
  wait: Float32Array; long: Float32Array;
}

const TALLY_DT = 1 / 120;
const TALLY_HANDFUL = 48;
/** Seconds the dots stay as the hand left them. */
const TALLY_PATIENCE = 1.35;

interface TallyRoom {
  plan: () => TallyPlan;
  size: () => readonly [number, number];
  /** The story's pose and clock for a hand that comes down at t. */
  halt: (t: number) => { pose: number; stop: number };
  /** The story's own places at time t. */
  story: (t: number, x: Float32Array, y: Float32Array, r: Float32Array) => void;
  weight: () => number;
  /** In a loop everything goes back to the first frame; otherwise it stays as it is. */
  home: () => boolean;
}

/** Which bar stands nearest to this x. */
const tallyBar = (p: TallyPlan, x: number) => {
  let best = 0, near = Infinity;
  p.groups.forEach((g, i) => { const d = Math.abs(g.bar.x + g.bar.w / 2 - x); if (d < near) { near = d; best = i; } });
  return best;
};
const tallyColumn = (p: TallyPlan, c: number) => p.groups[Math.floor(c / p.bars.columns)].bar.x + ((c % p.bars.columns) + 0.5) * p.bars.pitch;

/** A falling dot at time t: where it is, and how much of its fall is over. */
function tallyFalling(s: TallyTouch, p: TallyPlan, i: number, t: number, out: { x: number; y: number; r: number }): number {
  const u = clamp((t - s.fell - s.wait[i]) / s.long[i]), down = s.ay[i] > s.y[i];
  out.x = s.x[i] + (s.ax[i] - s.x[i]) * u * u * (3 - 2 * u);
  out.y = s.y[i] + (s.ay[i] - s.y[i]) * (down ? u * u : u * (2 - u));
  out.r = s.r[i] + (p.r[0] - s.r[i]) * u;
  return u;
}

function tallyHand(room: TallyRoom): SimSpec<TallyTouch> {
  const dt = TALLY_DT;
  const spot = { x: 0, y: 0, r: 0 };
  let head = new Int32Array(0), next = new Int32Array(0), nx = new Float32Array(0), ny = nx, nr = nx;

  /** Give everybody a place in the bars: the lowest dot gets the lowest one, and lands first. */
  const drop = (s: TallyTouch, t: number) => {
    const p = room.plan(), { columns, base, pitch } = p.bars, [, H] = room.size();
    const rows = Math.max(1, ...p.groups.map((g) => Math.ceil(g.count / columns)));
    s.fell = t;
    s.oldColumn.set(s.column); s.oldLevel.set(s.level);
    let deep = H * 0.3;
    p.groups.forEach((g, gi) => {
      const dots = Array.from({ length: g.count }, (_, k) => g.from + k);
      const still = s.pose === TALLY_BARS;
      // In the bars whoever already stands in a place of his own keeps it.
      const taken = new Set<number>();
      const seat = (i: number, k: number) => {
        s.column[i] = gi * columns + (k % columns); s.level[i] = Math.floor(k / columns);
        s.ax[i] = tallyColumn(p, s.column[i]); s.ay[i] = base - (s.level[i] + 0.5) * pitch;
        taken.add(k);
      };
      const loose = dots.filter((i) => {
        if (!still || s.column[i] < 0 || Math.floor(s.column[i] / columns) !== gi) return true;
        const k = s.level[i] * columns + (s.column[i] % columns);
        if (k >= g.count) return true;
        seat(i, k);
        return false;
      });
      const free = dots.map((_, k) => k).filter((k) => !taken.has(k));
      loose.sort((a, b) => s.y[b] - s.y[a]);
      for (let q = 0; q < loose.length; q += columns) loose.slice(q, q + columns).sort((a, b) => s.x[a] - s.x[b]).forEach((i, k) => seat(i, free[q + k]));
      for (const i of dots) deep = Math.max(deep, s.ay[i] - s.y[i]);
    });
    for (let i = 0; i < p.n; i++) {
      const far = Math.hypot(s.ax[i] - s.x[i], s.ay[i] - s.y[i]);
      s.long[i] = far < 0.3 ? 1e-3 : TALLY_FALL * Math.sqrt(clamp(Math.abs(s.ay[i] - s.y[i]) / deep, 0.16, 1.4));
      const land = (s.level[i] + (s.column[i] % columns) / columns) / rows;
      s.wait[i] = far < 0.3 ? 0 : Math.max(0, land * TALLY_FILL + (s.oldColumn[i] < 0 ? TALLY_FALL - s.long[i] : 0));
    }
    s.pose = TALLY_BARS;
    s.vx.fill(0); s.vy.fill(0); s.grip.fill(0); s.gripped = 0;
  };

  /** Bars: the hand takes a handful out of one and lets it go over another. */
  const pour = (s: TallyTouch, x: number) => {
    const p = room.plan(), { columns, base, pitch } = p.bars, [, H] = room.size(), g = (2 * 0.68 * H) / TALLY_FALL ** 2;
    if (s.down && s.gripped < TALLY_HANDFUL) {
      const reach = Math.max(pitch * 1.7, 15);
      for (let i = 0; i < p.n && s.gripped < TALLY_HANDFUL; i++) {
        if (s.column[i] < 0 || Math.floor(s.column[i] / columns) !== s.source || (s.x[i] - s.hx) ** 2 + (s.y[i] - s.hy) ** 2 > reach * reach) continue;
        // What stood on top of it comes down by one.
        for (let q = 0; q < p.n; q++) if (s.column[q] === s.column[i] && s.level[q] > s.level[i]) s.level[q]--;
        s.column[i] = -1;
        s.grip[i] = ++s.gripped;
      }
    }
    if (!s.down && s.gripped) {
      const high = new Int16Array(columns), to = tallyBar(p, x);
      const count = (bar: number) => { high.fill(0); for (let i = 0; i < p.n; i++) if (Math.floor(s.column[i] / columns) === bar) high[s.column[i] % columns]++; };
      count(to);
      const most = Math.floor((base - p.head - p.type.barFigure * 1.6) / pitch);
      const held = Array.from({ length: p.n }, (_, i) => i).filter((i) => s.grip[i]).sort((a, b) => s.y[b] - s.y[a]);
      let bar = to;
      for (const i of held) {
        let c = 0;
        // The lowest column gets it; of several, the nearest.
        for (let k = 1; k < columns; k++) if (high[k] < high[c] || (high[k] === high[c] && Math.abs(tallyColumn(p, bar * columns + k) - s.x[i]) < Math.abs(tallyColumn(p, bar * columns + c) - s.x[i]))) c = k;
        if (high[c] >= most && bar !== s.source) { bar = s.source; count(bar); c = high.indexOf(Math.min(...high)); }
        s.column[i] = bar * columns + c;
        s.level[i] = high[c]++;
        s.grip[i] = 0;
        s.vx[i] += s.hvx * 0.3; s.vy[i] += s.hvy * 0.4;
      }
      s.gripped = 0;
    }
    const clump = p.r[0] * 1.12;
    for (let i = 0; i < p.n; i++) {
      if (s.grip[i]) {
        const k = s.grip[i], a = k * 2.399963, q = clump * 1.05 * Math.sqrt(k - 0.5), w = 95 - k * 1.1;
        const tx = s.hx + Math.cos(a) * q, ty = s.hy + Math.sin(a) * q;
        s.vx[i] = (s.vx[i] + (tx - s.x[i]) * w * w * dt) / (1 + 2 * w * dt + w * w * dt * dt);
        s.vy[i] = (s.vy[i] + (ty - s.y[i]) * w * w * dt) / (1 + 2 * w * dt + w * w * dt * dt);
        s.x[i] += s.vx[i] * dt; s.y[i] += s.vy[i] * dt;
        continue;
      }
      const tx = s.ax[i] = tallyColumn(p, s.column[i]), ty = s.ay[i] = base - (s.level[i] + 0.5) * pitch;
      if (s.x[i] !== tx) {
        const w = 26;
        s.vx[i] = (s.vx[i] + (tx - s.x[i]) * w * w * dt) / (1 + 2 * w * dt + w * w * dt * dt);
        s.x[i] += s.vx[i] * dt;
        if (Math.abs(s.x[i] - tx) < 0.02 && Math.abs(s.vx[i]) < 1) { s.x[i] = tx; s.vx[i] = 0; }
      }
      if (s.y[i] === ty && !s.vy[i]) continue;
      if (s.y[i] > ty + 0.01) { s.y[i] += (ty - s.y[i]) * Math.min(1, dt * 30); s.vy[i] = 0; continue; }
      s.vy[i] += g * dt;
      s.y[i] += s.vy[i] * dt;
      if (s.y[i] >= ty) { s.y[i] = ty; s.vy[i] = s.vy[i] > pitch * 14 ? -s.vy[i] * 0.16 : 0; }
    }
  };

  /** Everywhere else: the hand ploughs through, the dots shove one another and find their places again. */
  const plough = (s: TallyTouch, t: number) => {
    const p = room.plan(), n = p.n, [W, H] = room.size(), R = Math.max(26, Math.min(W, H) * 0.085), heavy = room.weight();
    let busy = s.down;
    for (let i = 0; !busy && i < n; i++) busy = Math.abs(s.x[i] - s.ax[i]) + Math.abs(s.y[i] - s.ay[i]) > 0.05 || Math.abs(s.vx[i]) + Math.abs(s.vy[i]) > 2;
    if (!busy) return;
    const w = 13 - 5 * heavy, c = 2 * w * (0.95 - 0.3 * heavy), speed = Math.hypot(s.hvx, s.hvy);
    for (let i = 0; i < n; i++) {
      s.vx[i] += ((s.ax[i] - s.x[i]) * w * w - s.vx[i] * c) * dt;
      s.vy[i] += ((s.ay[i] - s.y[i]) * w * w - s.vy[i] * c) * dt;
      s.x[i] += s.vx[i] * dt; s.y[i] += s.vy[i] * dt;
      if (!s.down) continue;
      let dx = s.x[i] - s.hx, dy = s.y[i] - s.hy;
      const reach = R + s.r[i], d2 = dx * dx + dy * dy;
      if (d2 >= reach * reach) continue;
      // Straight ahead of the hand there is no side to give way to: take the one it is on.
      if (d2 < 1) { dx = -s.hvy || 1; dy = s.hvx; }
      const d = Math.hypot(dx, dy), ux = dx / d, uy = dy / d, along = s.vx[i] * ux + s.vy[i] * uy, push = Math.max(0, s.hvx * ux + s.hvy * uy);
      s.x[i] = s.hx + ux * reach; s.y[i] = s.hy + uy * reach;
      if (along < push) { s.vx[i] += ux * (push - along); s.vy[i] += uy * (push - along); }
      // Skin drags a little of what it touches along.
      const drag = Math.min(1, speed / 900) * 0.08;
      s.vx[i] += (s.hvx - s.vx[i]) * drag; s.vy[i] += (s.hvy - s.vy[i]) * drag;
    }
    /* Neighbours may touch but not overlap. Left alone they get softer, so that none stays wedged on the wrong side of another. */
    const firm = s.down ? 1 : 1 - clamp((t - s.up - 0.3) / 0.35);
    if (firm <= 0) return;
    const cell = p.r[s.pose] * 2.2, gw = Math.ceil(W / cell) + 2, gh = Math.ceil(H / cell) + 2;
    if (head.length < gw * gh) head = new Int32Array(gw * gh);
    if (next.length < n) next = new Int32Array(n);
    head.fill(-1);
    const at = (v: number, most: number) => clamp(Math.floor(v / cell) + 1, 0, most - 1);
    for (let i = 0; i < n; i++) { const q = at(s.y[i], gh) * gw + at(s.x[i], gw); next[i] = head[q]; head[q] = i; }
    for (let i = 0; i < n; i++) {
      if (s.x[i] < -cell || s.x[i] > W + cell || s.y[i] < -cell || s.y[i] > H + cell) continue;
      const cx = at(s.x[i], gw), cy = at(s.y[i], gh);
      for (let v = Math.max(0, cy - 1); v <= Math.min(gh - 1, cy + 1); v++) for (let u = Math.max(0, cx - 1); u <= Math.min(gw - 1, cx + 1); u++) {
        for (let j = head[v * gw + u]; j >= 0; j = next[j]) {
          if (j <= i) continue;
          const dx = s.x[j] - s.x[i], dy = s.y[j] - s.y[i], least = (s.r[i] + s.r[j]) * 1.03, d2 = dx * dx + dy * dy;
          if (d2 >= least * least || d2 < 1e-6) continue;
          const d = Math.sqrt(d2), give = (least - d) * 0.42 * firm, ux = dx / d, uy = dy / d;
          s.x[i] -= ux * give; s.y[i] -= uy * give; s.x[j] += ux * give; s.y[j] += uy * give;
          const hit = (s.vx[j] - s.vx[i]) * ux + (s.vy[j] - s.vy[i]) * uy;
          if (hit < 0) { const k = hit * 0.46 * firm; s.vx[i] += ux * k; s.vy[i] += uy * k; s.vx[j] -= ux * k; s.vy[j] -= uy * k; }
        }
      }
    }
  };

  return {
    dt, every: 30,
    init: () => {
      const n = room.plan().n, f = () => new Float32Array(n), h = () => new Int16Array(n);
      return {
        on: false, pose: 0, stop: 0, down: false, up: 0, fell: -1, hx: 0, hy: 0, hvx: 0, hvy: 0,
        x: f(), y: f(), vx: f(), vy: f(), r: f(), ax: f(), ay: f(), column: h(), level: h(), grip: h(), oldColumn: h(), oldLevel: h(), gripped: 0, source: 0, wait: f(), long: f(),
      };
    },
    clone: (s) => {
      const out = { ...s };
      for (const k of ['x', 'y', 'vx', 'vy', 'r', 'ax', 'ay', 'wait', 'long'] as const) out[k] = s[k].slice();
      for (const k of ['column', 'level', 'grip', 'oldColumn', 'oldLevel'] as const) out[k] = s[k].slice();
      return out;
    },
    advance(s, t, input: InputTrack) {
      const touch = input.at(t), p = room.plan(), n = p.n, [W, H] = room.size();
      if (!s.on && !touch.down) return;
      const x = touch.x * W, y = touch.y * H;
      if (!s.on) {
        s.on = true;
        ({ pose: s.pose, stop: s.stop } = room.halt(t));
        if (nx.length !== n) { nx = new Float32Array(n); ny = new Float32Array(n); nr = new Float32Array(n); }
        room.story(Math.max(0, t - dt), nx, ny, nr);
        room.story(t, s.x, s.y, s.r);
        for (let i = 0; i < n; i++) { s.ax[i] = s.x[i]; s.ay[i] = s.y[i]; s.column[i] = -1; }
        if (s.pose === TALLY_BARS) p.groups.forEach((g, gi) => {
          for (let k = 0; k < g.count; k++) { s.column[g.from + k] = gi * p.bars.columns + (k % p.bars.columns); s.level[g.from + k] = Math.floor(k / p.bars.columns); }
        });
      }
      if (s.fell >= 0) {
        if (!touch.down) return;
        // Caught on the way down: the bars take them as they come.
        for (let i = 0; i < n; i++) { tallyFalling(s, p, i, t, spot); nx[i] = spot.x; ny[i] = spot.y; }
        s.x.set(nx); s.y.set(ny); s.r.fill(p.r[0]);
        s.fell = -1;
      }
      if (touch.down && !s.down) { s.hx = x; s.hy = y; s.hvx = s.hvy = 0; s.source = tallyBar(p, x); }
      if (!touch.down && s.down) s.up = t;
      s.down = touch.down;
      if (s.down) {
        // The pointer arrives in steps; a hand does not.
        const k = 1 - Math.exp(-85 * dt), px = s.hx, py = s.hy;
        s.hx += (x - s.hx) * k; s.hy += (y - s.hy) * k;
        s.hvx += ((s.hx - px) / dt - s.hvx) * 0.35; s.hvy += ((s.hy - py) / dt - s.hvy) * 0.35;
      } else if (t - s.up > TALLY_PATIENCE && room.home() && t >= s.stop) return drop(s, t);
      if (t < s.stop) {
        if (nx.length !== n) { nx = new Float32Array(n); ny = new Float32Array(n); nr = new Float32Array(n); }
        room.story(Math.min(t + dt, s.stop), nx, ny, nr);
        for (let i = 0; i < n; i++) { s.x[i] += nx[i] - s.ax[i]; s.y[i] += ny[i] - s.ay[i]; }
        s.ax.set(nx); s.ay.set(ny); s.r.set(nr);
      }
      if (s.pose === TALLY_BARS) pour(s, s.hx);
      else plough(s, t);
    },
  };
}

/* ================================================================================ pieces/tally */

/**
 * Tally: a small table, told by the same few hundred dots. They stand as bars, run together into circles, are set as a
 * page, come up to the lens one row at a time and lie down as the total. No dot is ever added or taken away, and
 * every figure on the stage is the number of dots that stand there. Names leave before the dots do, and land after them.
 *
 * hand.ts is what a visitor's fingers do to them.
 * paint.ts draws them. data.ts reads the table, plan.ts gives every dot its place in every pose, word.ts fills a word with an exact number of them.
 */
const params = {
  data: text('Sleep 56 h\nWork 40 h\nScreens 21 h\nMeals 14 h\nHome 14 h\nTravel 7 h\nYours 16 h', '資料', { max: 400, multiline: true, hint: '一行一項：名稱加數字，可帶單位；最多九行' }),
  row: num(7, '主角', { min: 1, max: 9, step: 1, unit: '行', hint: '第幾行用強調色，中段會放大這一行' }),
  title: text('One week', '標題', { max: 60 }),
  word: text('', '最後排成', { max: 16, hint: '留空 = 總和' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '字體', { hint: '大字用這個粗細，小字自動用中等粗細' }),
  dots: num(700, '點數', { min: 300, max: 1200, step: 50, unit: '點', hint: '大約幾點；一點代表多少會自動取整數' }),
  size: num(0.84, '點的大小', { min: 0.45, max: 1, hint: '1 = 點和點相切' }),
  format: pick('comma', '數字格式', { comma: '1,234.5', space: '1 234.5', point: '1.234,5', short: '1.2K', plain: '1234.5' }),
  weight: num(0.4, '重量', { min: 0, max: 1, hint: '起步前退多少，到位時衝過頭多少' }),
  rest: num(0.5, '停留', { min: 0.1, max: 2, step: 0.05, unit: '秒', hint: '每一種排法站多久' }),
  ground: color('#0a0a0a', '底色', { clear: true }),
  ink: color('#f4f4f2', '點的顏色'),
  hot: color('#f0240a', '強調色'),
};
type Options = Values<typeof params> & CommonOptions;

function score(o: Values<typeof params>): Score {
  const w = o.weight, s = o.rest;
  const pour = 0.36 + s * 0.6, pourFor = 0.54 + 0.14 * w, pourOver = 0.46;
  const lay = pour + pourFor + pourOver + 0.18 + s * 0.6, layFor = 0.54 + 0.1 * w, layOver = 0.46;
  const leave = lay + layFor + layOver + 0.34 + s * 0.8, leaveFor = 0.56, leaveOver = 0.12;
  const pull = leave + leaveFor + leaveOver + 0.1 + s * 1.7, pullFor = 0.92 + 0.1 * w, lie = pull + 0.2, lieFor = 0.66 + 0.1 * w, lieOver = 0.22;
  const whole = lie + lieFor + lieOver, hold = whole + 1.5;
  const fall = hold + 0.02, end = fall + TALLY_FALL + TALLY_FILL + 0.3;
  const each = (over: number) => over / TALLY_STEPS, count = TALLY_STEPS + 1;
  return {
    tracks: {
      pour: { label: '收成圓', count, each: each(pourOver), keys: [{ t: pour, v: 0, e: [0.62, -0.1 - 0.3 * w, 0.24, 1 + 0.14 * w] }, { t: pour + pourFor, v: 1 }] },
      turn: { label: '圓盤轉動', unit: '圈', count: 1, keys: [{ t: pour, v: -0.62, e: [0.2, 0.5, 0.3, 1] }, { t: pour + pourFor + pourOver, v: 0, e: [0.4, 0.1, 0.8, 0.4] }, { t: lay, v: 0.03, e: [0.5, 0.1, 0.7, 0.8] }, { t: lay + layFor + layOver, v: 0.8 }] },
      lay: { label: '排成段落', count, each: each(layOver), keys: [{ t: lay, v: 0, e: [0.5, 0, 0.16, 1 + 0.08 * w] }, { t: lay + layFor, v: 1 }] },
      leave: { label: '離群', count, each: leaveOver / 20, keys: [{ t: leave, v: 0, e: [0.66, -0.1 - 0.35 * w, 0.14, 1] }, { t: leave + leaveFor, v: 1 }] },
      pull: { label: '退後', count: 1, keys: [{ t: pull, v: 0, e: [0.4, -0.06 - 0.1 * w, 0.4, 1 + 0.06 * w] }, { t: pull + pullFor, v: 1 }] },
      lie: { label: '排成大字', count, each: each(lieOver), keys: [{ t: lie, v: 0, e: [0.45, 0, 0.25, 1 + 0.08 * w] }, { t: lie + lieFor, v: 1 }] },
      swell: { label: '掃過大字', count: 1, keys: [{ t: whole - 0.1, v: 0, e: [0.45, 0, 0.4, 1] }, { t: hold - 0.05, v: 1 }] },
      fall: { label: '落回長條', count, each: each(TALLY_FILL), keys: [{ t: fall, v: 0, e: 'linear' }, { t: fall + TALLY_FALL, v: 1 }] },
    },
    marks: [{ t: pour, label: '收成圓' }, { t: lay, label: '排開' }, { t: leave, label: '離群' }, { t: pull, label: '成字' }, { t: fall, label: '落下' }],
    hold,
    end,
  };
}

/** The track that brings the dots to each pose. */
const TALLY_WAYS = ['', 'pour', 'lay', 'leave', 'lie', 'fall'] as const;
/** Half the time that the shutter is open, in seconds. */
const TALLY_SHUTTER = 0.5 / 90;

interface TallyWay { from: number; to: number; each: number; keys: Score['tracks'][string]['keys'] }

function mount(host: Host<Values<typeof params>>): Renderer {
  const canvas = host.canvas();
  const paint = new TallyPaint(canvas);
  const ctx = paint.pen;
  let plan!: TallyPlan;
  let data!: TallyData;
  let unit = 1, places = 0, unitPlaces = 0, sum = 0, plain = '';
  let ways: TallyWay[] = [];
  let timed: Score | null = null;
  /** When a name can land in each pose without a dot in its way. */
  let come: number[][] = [];
  /** When the first dot sets out for a pose, and when the last one has reached it. */
  let first: number[] = [], last: number[] = [];
  /** The header leaves for the close-up, whose own line takes its place, and comes back over the word at this time. */
  let back = 0, header = 1;
  const spot = { x: 0, y: 0, r: 0 };
  let ax = new Float32Array(0), ay = ax, bx = ax, by = ax, rr = ax;
  /** What is written over this frame, in which colour, and the windows it needs in the crowd. */
  let lines: TallyLine[] = [], windows: number[][] = [], tint = '';

  const figure = (v: number, p = places) => data.before + tallySet(v, p, host.opts.format as TallyFormat);
  const withUnit = (said: string) => said + (data.after ? (data.after === '%' || data.after === '°' ? '' : '\u2009') + data.after : '');

  const time = () => {
    timed = host.score;
    ways = TALLY_WAYS.map((id) => {
      const track = id ? host.score.tracks[id] : { keys: [{ t: -1, v: 1 }], each: 0 };
      return { from: track.keys[0].t, to: track.keys[track.keys.length - 1].t, each: track.each ?? 0, keys: track.keys };
    });
    const pull = host.score.tracks.pull.keys;
    first = ways.map((w, k) => (k === TALLY_WORD ? Math.min(w.from, pull[0].t) : w.from));
    last = ways.map((w, k) => (k ? w.to + w.each * plan.lag[k].reduce((a, b) => Math.max(a, b), 0) : 0));
    last[TALLY_WORD] = Math.max(last[TALLY_WORD], pull[pull.length - 1].t);
    come = ways.map((_, k) => clearing(k));
  };

  /** Where the name of row g stands in pose k: left, top, right, bottom. */
  const plot = (k: number, g: TallyGroup): [number, number, number, number] => {
    const { small, mid, type, margin, bars, word, table, wide, rail, coins } = plan, right = host.width - margin;
    if (k === TALLY_DISCS) return wide
      ? [g.disc.x - g.disc.r, g.disc.foot + type.discFigure * 0.2, g.disc.x - g.disc.r + Math.max(g.disc.r * 2, small * 3), g.disc.foot + type.discFigure * 1.1 + type.discName * 1.6]
      : [rail, g.disc.y - type.discFigure * 0.4, right, g.disc.y + type.discFigure * 0.4];
    if (k === TALLY_FIELD) return [g.head.x, g.head.y + plan.deepest * g.head.size - g.head.h, g.head.x + g.head.w, g.head.y + plan.deepest * g.head.size];
    if (k === TALLY_COINS) return [coins.x, plan.head - mid * 0.8, right, plan.head + mid * 0.2];
    if (k === TALLY_WORD) {
      const y = table ? table.y + plan.groups.indexOf(g) * table.line : word.y + word.h + mid * 1.5;
      return [table ? margin : word.x, y - mid * 0.8, right, y + mid * 0.2];
    }
    const top = bars.base - Math.ceil(g.count / bars.columns) * bars.pitch;
    return [g.bar.x, top - type.barFigure, g.bar.x + g.bar.w, top - type.barFigure * 0.3];
  };

  /** For every row the moment when it stands complete in pose k and no dot crosses its name any more: found by going back from the end. */
  const clearing = (k: number): number[] => {
    const { groups, n } = plan;
    if (!k) return groups.map(() => -9);
    const w = ways[k], out = groups.map((g) => {
      if (!g.count) return last[k];
      let t = k === TALLY_WORD ? last[k] - 0.1 : 0;
      for (let i = g.from; i < g.from + g.count; i++) t = Math.max(t, w.from + plan.lag[k][i] * w.each + (w.to - w.from) * (k === TALLY_BACK ? plan.drop[i] : 0.86));
      return t;
    });
    const open: { i: number; at: number[] }[] = groups.map((g, i) => ({ i, at: plot(k, g) })).filter(({ i }) => groups[i].count);
    if (k === TALLY_WORD) { back = first[k] + 0.2; open.push({ i: -1, at: [0, 0, host.width, plan.head + plan.small * 0.3] }); }
    for (let t = last[k] - 0.03; t > first[k] && open.length; t -= 0.03) {
      wind(t, t);
      for (let i = 0; i < n && open.length; i++) {
        if (t >= ways[k].to + plan.lag[k][i] * ways[k].each && k !== TALLY_WORD) continue;
        place(i, t);
        for (let q = open.length - 1; q >= 0; q--) {
          const [x0, y0, x1, y1] = open[q].at;
          if (spot.x + spot.r < x0 || spot.x - spot.r > x1 || spot.y + spot.r < y0 || spot.y - spot.r > y1) continue;
          if (open[q].i < 0) back = t + 0.03;
          else out[open[q].i] = Math.max(out[open[q].i], t + 0.03);
          open.splice(q, 1);
        }
      }
    }
    return out;
  };

  /** Axes of a route: the one that leads, and the one that follows. They make the bend; the track makes the timing. */
  const lead = (e: number) => (e <= 0 ? e * 1.6 : e >= 1 ? 1 + (e - 1) * 0.5 : 1 - (1 - e) * (1 - e));
  const follow = (e: number) => (e <= 0 ? e * 0.4 : e >= 1 ? 1 + (e - 1) * 1.6 : e * e * (1.4 - 0.4 * e));

  let turned = 0; // of the largest disc, in turns, at the moment asked for
  const stand = (k: number, i: number) => {
    spot.r = plan.r[k];
    spot.x = plan.x[k][i];
    spot.y = plan.y[k][i];
    if (k === TALLY_COINS && hung) { spot.x = plan.wall.x[i]; spot.y = plan.wall.y[i]; }
    if (k !== TALLY_DISCS) return;
    // The discs run in one another like gears: neighbours turn against each other, small ones faster.
    const g = plan.groups[plan.of[i]].disc;
    const a = turned * Math.PI * 2 * (plan.of[i] & 1 ? -1 : 1) * Math.min(3, plan.r[1] > 0 ? discMost / g.r : 1);
    const c = Math.cos(a), s = Math.sin(a), px = spot.x;
    spot.x = g.x + c * px - s * spot.y;
    spot.y = g.y + s * px + c * spot.y;
  };
  let discMost = 1;
  /** The crowd has gone round to its place in the wall. It does so between two frames, while it is out of the picture. */
  let hung = false;
  /** Stepping back from the wall: its middle, and how large it is. Equal steps in time are equal ratios in size. */
  let wx = 0, wy = 0, scale = 1;
  const wind = (t: number, frame: number) => {
    turned = at(host.score, 'turn', t);
    hung = frame >= Math.min(first[TALLY_WORD], Math.max(last[TALLY_COINS], first[TALLY_WORD] - 0.05));
    const back = at(host.score, 'pull', t), w = plan.wall;
    wx = mix(w.ax, w.bx, back); wy = mix(w.ay, w.by, back); scale = (w.q / w.p) ** back;
  };

  /** Where dot i is at time t. */
  const place = (i: number, t: number) => {
    let k = TALLY_BACK, local = 0;
    for (; k > 0; k--) {
      local = t - plan.lag[k][i] * ways[k].each;
      if (k === TALLY_WORD ? t > first[k] : local > ways[k].from) break;
    }
    if (!k) return stand(0, i);
    const w = ways[k];
    if (k === TALLY_WORD && t < last[k]) {
      // The lens pulls back from the wall while its lines give way to the outline of the word.
      const e = local <= w.from ? 0 : local >= w.to ? 1 : sampleKeys(w.keys, local), { wall } = plan, grown = wall.p / wall.q;
      spot.x = wx + mix(wall.x[i] - wall.ax, (plan.x[k][i] - wall.bx) * grown, e) * scale;
      spot.y = wy + mix(wall.y[i] - wall.ay, (plan.y[k][i] - wall.by) * grown, e) * scale;
      spot.r = plan.r[TALLY_COINS] * scale * mix(1, (plan.r[k] / plan.r[TALLY_COINS]) * grown, clamp(e));
      return;
    }
    if (local >= w.to) return stand(k, i);
    const e = sampleKeys(w.keys, local);
    stand(k - 1, i);
    const { x, y, r } = spot;
    stand(k, i);
    if (k === TALLY_BACK) {
      const u = clamp(e / plan.drop[i]), down = spot.y > y;
      spot.x = mix(x, spot.x, u * u * (3 - 2 * u));
      spot.y = mix(y, spot.y, down ? u * u : u * (2 - u));
      spot.r = mix(r, spot.r, u);
      return;
    }
    spot.x = mix(x, spot.x, k === TALLY_COINS ? e : follow(e));
    spot.y = mix(y, spot.y, k === TALLY_COINS ? e : lead(e));
    spot.r = Math.max(0.1, mix(r, spot.r, clamp(e, -0.2, 1)));
  };

  const line = (said: string, x: number, y: number, size: number, shown: number, align: CanvasTextAlign = 'left') => {
    if (shown > 0 && said) lines.push({ font: ctx.font, paint: tint, said, x, y, size, shown, align });
  };
  const name = (said: string, x: number, y: number, size: number, width: number, shown: number) => {
    const [cut, fitted] = tallyFit(ctx, said, plain, size, width);
    ctx.font = fontAt(plain, fitted);
    line(cut, x, y, size, shown);
  };
  const show = (k: number, g: number, t: number, stays = false) => {
    if (k > TALLY_BARS && k < TALLY_BACK && !plan.groups[g].count) return 0;
    return ease(curves.settle, (t - come[k][g]) / 0.3) * (stays || k === TALLY_BACK ? 1 : 1 - ease(curves.gather, (t - first[k + 1] + 0.16) / 0.16));
  };

  /** The pose that the story is in, or on its way to. */
  const bound = (t: number) => {
    let pose = TALLY_BACK;
    while (pose > 0 && t <= first[pose]) pose--;
    return pose;
  };

  let sim: Sim<TallyTouch> | null = null;
  const hands = () => new Sim<TallyTouch>(tallyHand({
    plan: () => plan,
    size: () => [host.width, host.height],
    halt: (t) => {
      const pose = Math.min(TALLY_WORD, bound(t));
      return { pose, stop: Math.max(t, last[pose]) };
    },
    story: (t, x, y, r) => {
      wind(t, t);
      for (let i = 0; i < plan.n; i++) { place(i, t); x[i] = spot.x; y[i] = spot.y; r[i] = spot.r; }
    },
    weight: () => host.opts.weight,
    home: () => host.opts.loop,
  }), host.input);

  /** How far each name has come up in each pose, and how many dots stand there. */
  const seen = Array.from({ length: 6 }, () => new Float32Array(TALLY_ROWS));
  const here = Array.from({ length: 6 }, () => new Int32Array(TALLY_ROWS));
  /** Highest stack of every bar, in rows. */
  const tops = new Float32Array(TALLY_ROWS);

  const tell = (t: number, held = -1) => {
    const { n, groups, of } = plan;
    here.forEach((h) => h.fill(0));
    for (let i = 0; i < n; i++) {
      let k = held < 0 ? TALLY_BACK : held;
      while (held < 0 && k > 0 && t <= (k === TALLY_WORD ? first[k] : ways[k].from + plan.lag[k][i] * ways[k].each)) k--;
      const landed = k ? ways[k].from + plan.lag[k][i] * ways[k].each + (ways[k].to - ways[k].from) * (k === TALLY_BACK ? plan.drop[i] : 0.86) : -9;
      if (t >= landed) here[k][of[i]]++;
    }
    groups.forEach((g, i) => {
      for (let k = 0; k < 6; k++) seen[k][i] = held < 0 ? show(k, i, t) : k === held ? show(k, i, t, true) : 0;
      tops[i] = Math.ceil(g.count / plan.bars.columns);
    });
    const off = 1 - ease(curves.gather, (t - first[TALLY_COINS] + 0.16) / 0.16), on = ease(curves.settle, (t - back) / 0.3);
    header = !n || (held >= 0 && held < TALLY_COINS) ? 1 : held === TALLY_COINS ? off : Math.max(off, on);
  };

  /** The same, once a hand has been in it. */
  const tellTouch = (s: TallyTouch, t: number) => {
    const { n, groups, bars } = plan;
    const falling = s.fell >= 0;
    const pose = bound(s.stop);
    if (pose === TALLY_BACK) tell(s.stop);
    else tell(t, falling ? pose : s.pose);
    if (falling) {
      const since = t - s.fell, was = seen.map((v) => v.some((p) => p > 0));
      for (let k = 1; k < 5; k++) for (let i = 0; i < groups.length; i++) seen[k][i] *= 1 - ease(curves.gather, since / 0.18);
      if (!was[0]) groups.forEach((g, i) => {
        let down = g.count ? 0 : TALLY_FALL;
        for (let q = g.from; q < g.from + g.count; q++) down = Math.max(down, s.wait[q] + s.long[q]);
        seen[0][i] = ease(curves.settle, (since - down) / 0.3);
      });
      header = Math.max(header, ease(curves.settle, (since - TALLY_FALL - TALLY_FILL) / 0.3));
    }
    if (s.pose !== TALLY_BARS) return;
    here[0].fill(0); tops.fill(0);
    for (let i = 0; i < n; i++) {
      const gone = falling ? tallyFalling(s, plan, i, t, spot) : 1;
      const column = gone > 0 ? s.column[i] : s.oldColumn[i], level = gone > 0 ? s.level[i] : s.oldLevel[i];
      if (column < 0 || (falling ? gone > 0 && gone < 1 : s.y[i] < s.ay[i] - bars.pitch * 0.6)) continue;
      const bar = Math.floor(column / bars.columns);
      here[0][bar]++;
      tops[bar] = Math.max(tops[bar], level + 1);
    }
  };

  let touched = '';
  return {
    onInput: (t) => sim?.forget(t),
    grab(x, y) {
      const px = x * host.width, py = y * host.height;
      for (let i = 0; i < plan.n; i++) if (Math.hypot((ax[i] + bx[i]) / 2 - px, (ay[i] + by[i]) / 2 - py) < Math.max(24, rr[i] + 14)) return true;
      return false;
    },
    layout(changed) {
      const o = host.opts;
      const any = (...keys: string[]) => changed.has('*') || changed.has('size') || keys.some((k) => changed.has(k));
      plain = o.font.replace(/^((?:(?:normal|italic|oblique|bold|[1-9]\d\d)\s+)*)/, '600 ');
      host.needFont(o.font, `${o.word}0123456789,.`);
      host.needFont(plain, `${o.data}${o.title}0123456789`);
      if (changed.has('font')) tallyForget();
      if (any('data', 'dots', 'format', 'size', 'row', 'word', 'font')) {
        data = tallyRead(o.data);
        const values = data.rows.map((q) => q.value);
        sum = values.reduce((a, b) => a + b, 0);
        unit = tallyUnit(sum, o.dots);
        places = tallyPlaces(values);
        unitPlaces = tallyPlaces([unit]);
        const counts = tallyShare(values, unit);
        let hot = Math.min(Math.round(o.row), data.rows.length) - 1;
        if (!counts[hot]) hot = counts.findIndex((c) => c > 0);
        plan = tallyPlan({
          rows: data.rows, counts, hot, width: host.width, height: host.height, size: o.size, font: o.font, plain,
          said: o.word.trim() || figure(sum), heads: data.rows.map((q) => `${q.label} ${withUnit(figure(q.value))}`.trim()), figures: data.rows.map((q) => figure(q.value)),
        });
        discMost = Math.max(1, ...plan.groups.map((g) => g.disc.r));
        ax = new Float32Array(plan.n); ay = new Float32Array(plan.n); bx = new Float32Array(plan.n); by = new Float32Array(plan.n); rr = new Float32Array(plan.n);
        paint.seat(plan.n);
        timed = null;
      }
      return 1;
    },
    draw({ t, clock }) {
      if (timed !== host.score) time();
      const { opts: o, width: W, height: H, score: s } = host;
      const { n, groups, of } = plan;
      const G = groups.length;
      const px = canvas.width / W;
      let bullet: number[] | null = null;
      lines = []; windows = [];

      /* ---- where the dots are, and how far they go while the shutter is open ---- */
      const open = TALLY_SHUTTER;
      const key = JSON.stringify([W, H, o.data, o.dots, o.row, o.weight, o.loop, s.hold, s.end, plan.x[0][0]]);
      if (key !== touched) { touched = key; sim = null; }
      const hand = host.input.touches.length ? (sim ??= hands()).at(clock) : null, mine = hand?.on ? hand : null;
      if (mine) {
        const lead = clock - Math.floor(clock / TALLY_DT + 1e-6) * TALLY_DT;
        for (let i = 0; i < n; i++) {
          if (mine.fell >= 0) {
            tallyFalling(mine, plan, i, clock - open, spot); ax[i] = spot.x; ay[i] = spot.y;
            tallyFalling(mine, plan, i, clock + open, spot); bx[i] = spot.x; by[i] = spot.y; rr[i] = spot.r;
            continue;
          }
          ax[i] = mine.x[i] + mine.vx[i] * (lead - open); ay[i] = mine.y[i] + mine.vy[i] * (lead - open);
          bx[i] = mine.x[i] + mine.vx[i] * (lead + open); by[i] = mine.y[i] + mine.vy[i] * (lead + open); rr[i] = mine.r[i];
        }
        tellTouch(mine, clock);
      } else {
        wind(t - open, t);
        for (let i = 0; i < n; i++) { place(i, t - open); ax[i] = spot.x; ay[i] = spot.y; }
        wind(t + open, t);
        for (let i = 0; i < n; i++) { place(i, t + open); bx[i] = spot.x; by[i] = spot.y; rr[i] = spot.r; }
        tell(t);
      }
      // One wave runs through the word. It lifts what it passes; a hand that comes down stops it.
      const wave = at(s, 'swell', mine ? mine.stop : t), calm = !mine ? 1 : mine.pose === TALLY_WORD ? clamp(1 - (clock - mine.stop) / 0.2) : 0;
      if (wave > 0 && wave < 1 && calm > 0) {
        const { x, w } = plan.word, width = w * 0.12, middle = x - width * 2.4 + (w + width * 4.8) * wave, much = Math.min(0.96 / o.size - 1, 0.13) * calm, lift = plan.wall.q * 1.1 * calm;
        for (let i = 0; i < n; i++) {
          const up = Math.exp(-(((ax[i] - middle) / width) ** 2));
          rr[i] *= 1 + much * up;
          ay[i] -= lift * up; by[i] -= lift * up;
        }
      }

      for (let i = 0; i < n; i++) {
        // However fast it goes, a smear stays short enough to be told as one dot.
        const long = Math.hypot(bx[i] - ax[i], by[i] - ay[i]), over = long > rr[i] * 1.4 ? 0.5 - (rr[i] * 0.7) / long : 0;
        if (over > 0) {
          const dx = (bx[i] - ax[i]) * over, dy = (by[i] - ay[i]) * over;
          ax[i] += dx; ay[i] += dy; bx[i] -= dx; by[i] -= dy;
        }
        paint.run[i * 4] = ax[i] * px; paint.run[i * 4 + 1] = ay[i] * px; paint.run[i * 4 + 2] = bx[i] * px; paint.run[i * 4 + 3] = by[i] * px;
        paint.kind[i * 2] = rr[i] * px; paint.kind[i * 2 + 1] = of[i] === plan.hot ? 1 : 0;
      }

      /* ---- figures: so many dots have arrived ---- */
      const amount = (k: number, g: number) => (here[k][g] === groups[g].count ? groups[g].value : here[k][g] * unit);
      const { small, mid, type, margin } = plan;
      groups.forEach((g, i) => {
        tint = g.hot ? o.hot : o.ink;
        /* bars */
        for (const k of [TALLY_BARS, TALLY_BACK]) {
          const p = seen[k][i];
          if (p <= 0) continue;
          const pitch = plan.bars.pitch, x = g.bar.x + (pitch * (1 - o.size)) / 2;
          name(g.label, x, plan.bars.base + small * 1.45, type.barName, (i < G - 1 ? groups[i + 1].bar.x : W - margin * 0.4 + small * 0.4) - g.bar.x - small * 0.4, p);
          ctx.font = fontAt(plain, type.barFigure);
          line(figure(amount(k, i)), x, plan.bars.base - tops[i] * pitch - type.barFigure * 0.3, type.barFigure, p);
        }
        if (!g.count) return;
        /* discs */
        let p = seen[TALLY_DISCS][i];
        if (p > 0) {
          const said = figure(amount(1, i));
          ctx.font = fontAt(plain, type.discFigure);
          if (plan.wide) {
            const x = g.disc.x - g.disc.r;
            line(said, x, g.disc.foot + type.discFigure * 1.1, type.discFigure, p);
            name(g.label, x, g.disc.foot + type.discFigure * 1.1 + type.discName * 1.35, type.discName, W * 0.3, p);
          } else {
            const y = g.disc.y + type.discFigure * 0.36;
            line(said, W - margin, y, type.discFigure, p, 'right');
            name(g.label, plan.rail, y, type.discName, W - margin * 1.6 - plan.rail - ctx.measureText(said).width, p);
          }
        }
        /* field */
        p = seen[TALLY_FIELD][i];
        if (p > 0) {
          const { x, y, size, w, h } = g.head;
          ctx.font = fontAt(plain, size);
          // What a hand pushes about passes behind the name.
          windows.push([x - 1, y + plan.deepest * size - h * p, w + 2, h * p]);
          line(`${g.label} ${withUnit(figure(amount(2, i)))}`.trim(), x, y, size, p);
        }
        /* coins */
        p = g.hot ? seen[TALLY_COINS][i] : 0;
        if (p > 0) {
          const y = plan.head, gap = plan.r[3] * (1 / o.size - 1);
          ctx.font = fontAt(plain, mid);
          const share = `${Number(((here[3][i] / n) * 100).toFixed(1))}%`, wide = ctx.measureText(share).width;
          name(`${g.label} ${withUnit(figure(amount(3, i)))}`.trim(), plan.coins.x + gap, y, mid, plan.coins.w - gap * 2 - wide - mid, p);
          ctx.font = fontAt(plain, mid);
          line(share, plan.coins.x + plan.coins.w - gap, y, mid, p, 'right');
        }
        /* the word */
        p = seen[TALLY_WORD][i];
        if (p > 0 && plan.table) {
          const y = plan.table.y + i * plan.table.line;
          ctx.font = fontAt(plain, small);
          line(g.label, margin, y, small, p);
          line(withUnit(figure(amount(4, i))), W - margin, y, small, p, 'right');
        } else if (p > 0 && g.hot) {
          ctx.font = fontAt(plain, mid);
          const said = `${g.label} ${withUnit(figure(amount(4, i)))}`.trim(), wide = ctx.measureText(said).width;
          name(said, Math.max(margin, Math.min(plan.word.hotX, W - margin - wide)), plan.word.y + plan.word.h + mid * 1.5, mid, W - margin * 2, p);
        }
      });
      // A word instead of the total: then the total stands under it, unless the name of the red share is in its place.
      const p = n && o.word.trim() && !plan.table ? seen[TALLY_WORD][plan.hot] : 0;
      if (p > 0) {
        tint = o.ink;
        ctx.font = fontAt(plain, mid);
        const said = withUnit(figure(sum)), left = plan.word.hotX - plan.word.x > ctx.measureText(said).width + mid;
        line(said, left ? plan.word.x : plan.word.x + plan.word.w, plan.word.y + plan.word.h + mid * 1.5, mid, p, left ? 'left' : 'right');
      }

      if (mine?.gripped) {
        // What the hand holds, written beside it.
        ctx.font = fontAt(plain, plan.type.barFigure);
        const size = plan.type.barFigure, said = figure(mine.gripped * unit), wide = ctx.measureText(said).width;
        const over = mine.hy - plan.r[0] * 1.3 * Math.sqrt(mine.gripped) - size * 0.35, x = clamp(mine.hx, margin + wide / 2, W - margin - wide / 2);
        windows.push([x - wide / 2 - size * 0.16, over - size * 0.84, wide + size * 0.32, size * 0.96]);
        tint = o.ink;
        line(said, x, over, size, 1, 'center');
      }

      /* ---- header ---- */
      if (header > 0) {
        tint = o.ink;
        const legend = n ? `= ${withUnit(figure(unit, unitPlaces))}` : '';
        ctx.font = fontAt(plain, small);
        const wide = legend ? ctx.measureText(legend).width : 0;
        line(legend, W - margin, plan.head, small, header, 'right');
        if (legend) bullet = [W - margin - wide - small * 0.8, plan.head - small * 0.36, small * 0.36 * clamp(header * 1.5 - 0.5)];
        const [title, size] = tallyFit(ctx, o.title, plain, small, W - margin * 3 - wide);
        ctx.font = fontAt(plain, size);
        line(title, margin, plan.head, small, header);
      }
      paint.draw(n, windows, lines, bullet, px, o);
    },
    dispose: () => paint.dispose(),
  };
}

const tally = define({
  id: 'tally',
  params,
  score,
  mount,
  poster: 0.96,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 2.8,
  least: () => 1,
  say: (o: Options) => {
    const { rows, before, after } = tallyRead(o.data);
    const list = rows.map((q) => `${q.label} ${before}${q.value}${after}`).join(', ');
    return [o.title, list, o.word.trim() || String(Number(rows.reduce((a, q) => a + q.value, 0).toFixed(3)))].filter(Boolean).join('. ');
  },
});

export type TallyOptions = NonNullable<Parameters<typeof tally>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { tally };
