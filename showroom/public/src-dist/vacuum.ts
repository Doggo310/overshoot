/**
 * 真空  Vacuum
 * 一口氣把空氣抽光，紅色乳膠貼死底下的字；放氣就鼓回來。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { vacuum } from './vacuum';
 *   const piece = vacuum('#stage', { text: 'PULL' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 vacuum.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={vacuum} style={{ height: 480 }} />，選項寫成屬性。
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
 * 軌道　air 氣壓、sweep 進氣、calm 歸位、lamp 燈位、camera 鏡頭推近
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 粗體、筆畫之間有空隙的字最好看：抽氣輕時膜會跨過去，抽到底才陷進每個字縫。
 * · 「拉扯皺褶」調高，膜會在字與字之間、字與框角之間拉出幾道長皺褶；位置由字形決定，空間不夠就不出現。
 * · 按住膜會把空氣擠走；封死之後再按，手指底下會跑出一顆氣泡，拖著走，放手就被吸平。
 * · 矽膠適合低吸力、大圓角；金屬箔不會回彈，請把「彈性」調低。
 * · 膜是逐格模擬的。第一次跳到後段要補算，約需 0.1–0.4 秒，之後就有存檔。
 *
 * 選項
 *   text         'PULL'                文字，最多 40 字          文字：可換行；直幅會自動疊成幾行
 *   font         字重與字體名稱                                  字體
 *                '900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   skin         '#f0240a'             顏色                      皮膜顏色
 *   finish       'latex'               latex | silicone | foil   材質
 *   suction      1                     0.25–1.6 ×                吸力：低：跨過字縫；高：貼進每個轉角
 *   swell        1                     0–1.6 ×                   鼓起：退場時空氣把膜頂多高
 *   bounce       0.55                  0–1                       彈性：膜抖多久才停
 *   depth        1                     0.3–1.3 ×                 字的厚度
 *   round        0.4                   0–1                       字的圓角
 *   folds        0.5                   0–1                       拉扯皺褶：低：只留最長的幾道；高：短的字縫也拉起來
 *   gloss        0.92                  0–1                       光澤：低：燈影化開；高：看得見燈箱的邊
 *   light        -24                   -90–90 °                  燈箱方向
 *   shutter      180                   0–360 °                   快門角度：動態模糊的長度，0 = 關閉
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

/* ======================================================================= pieces/vacuum/shaders */

/* Heights travel in two halves, a coarse step and the rest, so that 16-bit targets lose nothing. */
const vacuumPack = `
vec2 pack(float h) { float a = floor(h * 128.0) / 128.0; return vec2(a, h - a); }
float unpack(vec4 c) { return c.x + c.y; }
`;

/** The simulated skin between its nodes: a cubic B-spline, height with its slope, and the way it is moving. */
const vacuumCoarse = `
uniform sampler2D nodes;               // height, speed, wanted curvature
uniform vec2 grid;
vec4 cubic(float f) { float g = 1.0 - f; return vec4(g * g * g, 3.0 * f * f * f - 6.0 * f * f + 4.0, 3.0 * g * g * g - 6.0 * g * g + 4.0, f * f * f) / 6.0; }
vec3 nodesAt(vec2 uv) {
  vec2 p = uv * grid - 0.5, c = floor(p), f = p - c;
  vec4 wx = cubic(f.x), wy = cubic(f.y);
  vec3 s = vec3(0.0);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    ivec2 k = clamp(ivec2(c) + ivec2(i - 1, j - 1), ivec2(0), ivec2(grid) - 1);
    s += texelFetch(nodes, k, 0).xyz * (wx[i] * wy[j]);
  }
  return s;
}
`;

/** From the simulation's grid to the fine one. */
const vacuumRiseFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D bed;
uniform float moment;                  // seconds since the simulated state
out vec4 o;
${vacuumPack}${vacuumCoarse}
void main() {
  vec3 s = nodesAt(uv);
  vec2 under = texelFetch(bed, ivec2(gl_FragCoord.xy), 0).xy;
  o = vec4(pack(mix(max(s.x + s.y * moment, under.x), under.x, max(-under.y, 0.0))), s.z, s.y);
}`;

/** One round of relaxation against the letters as they really are: what the coarse grid could not know. */
const vacuumEaseFrag = `#version 300 es
precision highp float;
uniform sampler2D skin, bed;
uniform float cell;                    // width of a texel, squared, over four
uniform float reach;                   // how far away the neighbours are: wide steps first, they carry further
uniform float loose;                   // 1 = the letters no longer push back
out vec4 o;
${vacuumPack}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), top = textureSize(skin, 0) - 1;
  int k = int(reach);
  ivec4 q = clamp(p.xxyy + ivec4(-k, k, -k, k), ivec4(0), top.xxyy);
  vec4 c = texelFetch(skin, p, 0);
  float a = unpack(texelFetch(skin, ivec2(q.x, p.y), 0) + texelFetch(skin, ivec2(q.y, p.y), 0) + texelFetch(skin, ivec2(p.x, q.z), 0) + texelFetch(skin, ivec2(p.x, q.w), 0));
  vec2 under = texelFetch(bed, p, 0).xy;
  // Going only four fifths of the way keeps neighbours from taking turns.
  float want = mix(unpack(c), a * 0.25 - c.z * cell * reach * reach, 0.8);
  float h = mix(max(want, under.x - loose), under.x, max(-under.y, 0.0));   // glued to the frame where that is below nought
  o = vec4(pack(h), c.zw);
}`;

/** Foil does not stretch, it creases: planes that meet in sharp lines, folded into one another. Worked out once. */
const vacuumCreaseFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec2 size;
uniform float seed;
out vec4 o;
void main() {
  vec2 p = uv * size * 3.2 + seed * 3.7;
  float h = 0.0, k = 1.0;
  for (int i = 0; i < 7; i++) {
    float a = 1.1 + float(i) * 2.39996 + seed;
    vec2 d = vec2(cos(a), sin(a));
    float x = dot(p, d) + 0.37 * float(i), tri = abs(fract(x) - 0.5);
    h += tri * k;
    p += d.yx * vec2(-1.0, 1.0) * tri * 0.62;     // the next fold bends at this one
    p *= 1.22;
    k *= 0.80;
  }
  o = vec4(h * 0.25, 0.0, 0.0, 1.0);
}`;

/** Slopes of the finished skin, folds included. */
const vacuumSlopeFrag = `#version 300 es
precision highp float;
uniform sampler2D skin, folds, bed;
uniform vec2 texel;                    // of the maps, in stage units
uniform float crease, flat_;           // depth of the creases, and the height at which there are none
out vec4 o;
${vacuumPack}
float at(ivec2 p) { p = clamp(p, ivec2(0), textureSize(skin, 0) - 1); return unpack(texelFetch(skin, p, 0)); }
float fold(ivec2 p) { return textureLod(folds, (vec2(p) + 0.5) / vec2(textureSize(skin, 0)), 0.0).x * (0.12 + 0.88 * smoothstep(0.03, 0.14, abs(flat_ - at(p)))); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float h = at(p);
  /* measured over three rows at a time, so that no single texel can catch the light */
  float a = at(p + ivec2(-1, 1)), b = at(p + ivec2(1, 1)), c = at(p + ivec2(-1, -1)), d = at(p + ivec2(1, -1));
  vec2 g = vec2((at(p + ivec2(1, 0)) - at(p - ivec2(1, 0))) * 2.0 + b - a + d - c, (at(p + ivec2(0, 1)) - at(p - ivec2(0, 1))) * 2.0 + a - c + b - d) / (8.0 * texel);
  vec2 under = texelFetch(bed, p, 0).xy;
  float touch = exp(-60.0 * max(h - under.x, 0.0)) * max(under.y, 0.0);   // how closely it lies on a letter
  // Pressed onto a letter, foil is ironed flat.
  if (crease > 0.0) g += vec2(fold(p + ivec2(1, 0)) - fold(p - ivec2(1, 0)), fold(p + ivec2(0, 1)) - fold(p - ivec2(0, 1))) / (2.0 * texel) * crease * (1.0 - 0.72 * touch);
  o = vec4(g, h, touch);
}`;

/** How much of the lamp and of the room each place can see: a walk towards the light, and a look around.
    And how much its slope changes while the shutter is open. */
const vacuumShadeFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D slopes, nodes;
uniform vec2 size, grid;
uniform vec3 toLight;
uniform float open;                    // seconds the shutter is open
out vec4 o;
float speed(vec2 p) {
  p = clamp(p * grid - 0.5, vec2(0.0), grid - 1.001);
  ivec2 c = ivec2(p);
  vec2 f = p - vec2(c);
  return mix(mix(texelFetch(nodes, c, 0).y, texelFetch(nodes, c + ivec2(1, 0), 0).y, f.x), mix(texelFetch(nodes, c + ivec2(0, 1), 0).y, texelFetch(nodes, c + ivec2(1, 1), 0).y, f.x), f.y);
}
void main() {
  float h = textureLod(slopes, uv, 0.0).z, lit = 1.0;
  float rise = toLight.z / length(toLight.xy);
  vec2 way = normalize(toLight.xy);
  for (int i = 0; i < 16; i++) {
    float far = 0.008 + 0.0148 * float(i);
    float over = textureLod(slopes, uv + way * far / size, 0.0).z - h - rise * far;
    lit = min(lit, 0.5 - over / (far * 0.55 + 0.004));
  }
  vec2 e = 1.0 / grid;
  float shut = 0.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.39996, r = 0.018 + 0.0085 * float(i);
    shut += clamp((textureLod(slopes, uv + vec2(cos(a), sin(a)) * r / size, 0.0).z - h) / r - 0.06, 0.0, 1.4);
  }
  o = vec4(clamp(lit, 0.0, 1.0), exp(-shut / 12.0 * 2.6),
    vec2(speed(uv + vec2(e.x, 0.0)) - speed(uv - vec2(e.x, 0.0)), speed(uv + vec2(0.0, e.y)) - speed(uv - vec2(0.0, e.y))) / (2.0 * e * size) * open);
}`;

const vacuumVert = `#version 300 es
layout(location = 0) in vec2 at;       // 0..1 over the maps
uniform sampler2D slopes;
uniform vec2 size;
uniform vec3 eye, camR, camU, camF;
uniform vec2 lens;
out vec2 uv;
out vec3 pos;
void main() {
  // The sheet goes on beyond the maps, for a camera that looks past them.
  vec2 far = (at - 0.5) * 1.2;
  uv = clamp(far + 0.5, 0.002, 0.998);
  pos = vec3(far * size, textureLod(slopes, uv, 0.0).z);
  vec3 d = pos - eye;
  float w = dot(d, camF);
  gl_Position = vec4(dot(d, camR) * lens.x, dot(d, camU) * lens.y, (w - length(eye)) * 0.4, w);
}`;

/** Thin rubber under studio light. */
const vacuumFrag = `#version 300 es
precision highp float;
in vec2 uv;
in vec3 pos;
uniform sampler2D slopes, shade;
uniform vec3 eye, toLight, tint;
uniform vec4 box, strip;               // lamps, as rectangles above the stage: middle, half size
uniform vec4 fill;                     // a second, dim lamp: middle, half width, strength
uniform vec4 lamp;                     // their turn (cos, sin), their height, strength of the light
uniform vec3 stuff;                    // roughness, metal, how much light passes through
out vec4 o;
${glslKit}
float side(float x, float half_, float w) { return clamp((x + half_) / w + 0.5, 0.0, 1.0) - clamp((x - half_) / w + 0.5, 0.0, 1.0); }
float pane(vec2 q, vec4 r, vec2 w) { q -= r.xy; return side(q.x, r.z, w.x) * side(q.y, r.w, w.y); }
vec2 turned(vec2 q) { return vec2(q.x * lamp.x + q.y * lamp.y, q.y * lamp.x - q.x * lamp.y); }
void main() {
  vec4 s = textureLod(slopes, uv, 0.0);
  vec3 V = normalize(eye - pos);
  vec3 N = normalize(vec3(-s.xy, 1.0));
  float nv = max(dot(N, V), 0.02);
  vec4 sh = textureLod(shade, uv, 0.0);
  vec3 R = reflect(-V, N), Rb = R;
  if (dot(sh.zw, sh.zw) > 1e-6) Rb = reflect(-V, normalize(vec3(-s.xy - sh.zw, 1.0)));

  /* where the reflected ray crosses the plane the lamps hang in; the whole path of an open shutter in one go */
  float up = max(R.z, 0.03), upB = max(Rb.z, 0.03), rise = lamp.z - pos.z;
  vec2 q = turned(pos.xy + R.xy / up * rise), qb = turned(pos.xy + Rb.xy / upB * rise);
  /* How far the reflection runs within one pixel. Taken from the slopes on either side: where the skin leaves the floor
     it turns so fast that the difference between two pixels of a pair says something else in every pair. */
  vec2 along = dFdx(uv), upon = dFdy(uv);
  vec2 d1 = textureLod(slopes, uv + along + upon * 0.8, 0.0).xy - s.xy, d2 = textureLod(slopes, uv + along * 0.8 - upon, 0.0).xy - s.xy;
  vec2 spread = (abs(turned(d1)) + abs(turned(d2))) * 1.5 * rise / up + fwidth(pos.x) * 2.4 + stuff.x * rise / up * 1.3 + 0.012;
  vec2 w = spread + abs(qb - q);
  vec2 mid = (q + qb) * 0.5;
  float hot = pane(mid, box, w) * (0.42 + 0.58 * smoothstep(-1.3, 1.1, (mid.y - box.y) / box.w));
  float line = pane(mid, strip, w);
  // Across from the key hangs a large silk that only fades in: it gives a face something to reflect where the key ends.
  vec2 far_ = (mid - fill.xy) / fill.z;
  float silk = fill.w * smoothstep(1.0, 0.0, length(far_)) * (0.55 + 0.45 * smoothstep(-0.9, 0.7, far_.y));
  float seen = smoothstep(0.03, 0.14, R.z);
  /* the room: a dark studio, a pale wall on one side that ends in a horizon */
  float tall = R.z, soft = fwidth(tall) + 0.02 + stuff.x;
  float wall = smoothstep(0.06 - soft, 0.06 + soft, tall) * (1.0 - smoothstep(0.10, 0.62, tall));
  float turn_ = dot(normalize(R.xy + 1e-5), vec2(0.55, -0.83));
  float room = 0.035 + wall * (0.10 + 0.55 * smoothstep(-0.2, 0.9, turn_)) + 0.05 * smoothstep(0.5, 1.0, tall);
  room += stuff.y * (0.05 + 0.42 * smoothstep(-1.6, 2.6, mid.y - mid.x * 0.6)) * seen;   // bare metal shows everything there is: hang a silk for it
  float light = (hot * 25.0 + line * 17.0 + silk) * seen * mix(1.0, 0.055, stuff.y);

  /* skin */
  float stretch = sqrt(1.0 + dot(s.xy, s.xy));
  vec3 own = tint;
  float thin = 1.0 - 1.0 / stretch;
  float nl = dot(N, toLight);
  float key = max((nl + 0.18) / 1.18, 0.0) * mix(0.06, 1.0, sh.x);
  vec2 far = pos.xy - vec2(box.x * lamp.x - box.y * lamp.y, box.y * lamp.x + box.x * lamp.y);
  float fall = 1.0 / (1.0 + 0.62 * dot(far, far));
  float touch = s.w;
  vec3 through = (own * 0.9 + 0.03) * stuff.z * (0.30 * touch + 0.5 * thin);
  vec3 body = own * (key * fall * 0.80 + 0.045 * sh.y * (0.5 + 0.5 * N.z)) + through * (0.35 + 0.65 * key) * fall;
  float g1 = 1.0 - nv, g5 = g1 * g1 * g1 * g1 * g1, F = 0.043 + 0.957 * g5;
  float block = mix(0.1, 1.0, sh.y);
  vec3 mirror = mix(vec3(F), tint + (1.0 - tint) * g5, stuff.y);
  vec3 c = body * (1.0 - stuff.y) + mirror * ((light * mix(0.35, 1.0, block) + room * block) * lamp.w + own * 0.12 * (1.0 - sh.y));

  float m = max(c.r, max(c.g, c.b)), t = m < 0.7 ? m : 0.7 + 0.3 * (1.0 - exp(-(m - 0.7) / 0.3));
  c = mix(c * (t / max(m, 1e-4)), vec3(t), smoothstep(0.75, 1.7, m) * 0.9);
  o = vec4(toSrgb(c) + dither(gl_FragCoord.xy), 1.0);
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
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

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

/* ========================================================================== pieces/vacuum/skin */

/** One step of the simulation, and the smaller ones it is made of. */
const VACUUM_DT = 1 / 120;
const VACUUM_SUBSTEPS = 6;
/** Height of the frame the skin is stretched over, in stage units; the floor is at 0. */
const VACUUM_FRAME = 0.17;
/** How far the maps reach beyond the stage, and how far inside it the frame stands. */
const VACUUM_MARGIN = 0.17;
const VACUUM_INSET = 0.03;
/** Suction before the pump starts, whatever the pump can do. */
const VACUUM_SAG = 66;
/** Radius of a fingertip. */
const VACUUM_TIP = 0.075;
/** And of the air it moves about under a sealed skin. */
const VACUUM_BUBBLE = 0.34;

/** What lies under the skin: a height map, fine for the picture and coarse for the simulation. */
interface VacuumBed {
  /** Stage in units (its area is always 1.6), and the area the maps cover. */
  wide: number;
  tall: number;
  sx: number;
  sy: number;
  /** Fine map: height of letters, floor and frame; whether it is a letter. */
  fx: number;
  fy: number;
  fine: Float32Array;
  /** Simulation grid: nodes, spacing, height underneath, where the skin is clamped. */
  nx: number;
  ny: number;
  dx: number;
  low: Float32Array;
  held: Uint8Array;
  /** 0 at the valve, 1 in the farthest corner: the order in which returning air arrives. */
  reach: Float32Array;
  /** Height of the letters. */
  thick: number;
  glyphs: number;
}

interface VacuumSet { text: string; font: string; depth: number; round: number; folds: number; seed: number }

/** Ways of breaking a text into lines. On a tall stage a single word may be stacked. */
function vacuumBreaks(said: string, tall: boolean): string[][] {
  const given = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (given.length !== 1) return [given];
  const dense = isCjk(given[0].replace(/\s/g, '')[0]) || !/\s/.test(given[0]);
  const free = dense && ([...given[0]].some(isCjk) || tall);
  const parts = free ? graphemes(given[0]).filter((c) => c.trim()) : given[0].split(/\s+/);
  const out: string[][] = [];
  const glue = free ? '' : ' ';
  for (let rows = 1; rows <= Math.min(8, parts.length); rows++) {
    const lines: string[] = [];
    let i = 0, left = parts.join(glue).length;
    for (let r = 0; r < rows; r++) {
      let line = parts[i++];
      while (i < parts.length && parts.length - i > rows - r - 1 && line.length + glue.length + parts[i].length * 0.5 <= left / (rows - r)) line += glue + parts[i++];
      left -= line.length + glue.length;
      lines.push(line);
    }
    if (i < parts.length) lines[rows - 1] += glue + parts.slice(i).join(glue);
    out.push(lines);
  }
  return out;
}

/** Set the letters on the floor of the box and measure what the skin will find when it comes down. */
function vacuumBed(width: number, height: number, o: VacuumSet): VacuumBed {
  const unit = Math.sqrt((width * height) / 1.6);
  const wide = width / unit, tall = height / unit;
  const sx = wide + VACUUM_MARGIN * 2, sy = tall + VACUUM_MARGIN * 2;
  const texels = clamp((width * height) / 4, 70000, 230000);
  const step = Math.sqrt((sx * sy) / texels);
  const fx = Math.round(sx / step), fy = Math.round(sy / step);
  const px = 1 / step;                               // texels per unit
  const fine = new Float32Array(fx * fy * 2);

  /* ---- lines ---- */
  const ref = 100, gap = 0.035;
  const pen = measurer(o.font, ref);
  const inner = VACUUM_INSET + 0.085;
  const boxW = wide - inner * 2, boxH = tall - inner * 2;
  interface Item { ch: string; x: number; y: number }
  let best = 0, items: Item[] = [], midY = 0;
  for (const lines of vacuumBreaks(o.text, height > width * 1.02)) {
    const set: Item[] = [];
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, below = 0;
    lines.forEach((line, row) => {
      pen.font = measurer(o.font, ref).font;
      const chars = graphemes(line);
      let x = 0, up = 0, down = 0, a = 1e9, b = -1e9;
      const at = chars.map((c, i) => {
        const m = pen.measureText(c), here = x;
        if (c.trim()) {
          up = Math.max(up, m.actualBoundingBoxAscent);
          down = Math.max(down, m.actualBoundingBoxDescent);
          a = Math.min(a, x - m.actualBoundingBoxLeft);
          b = Math.max(b, x + m.actualBoundingBoxRight);
        }
        x += (i + 1 < chars.length ? pen.measureText(c + chars[i + 1]).width - pen.measureText(chars[i + 1]).width : m.width) + gap * ref;
        return here;
      });
      const base = row ? below + 0.13 * ref + up : up;
      chars.forEach((ch, i) => { if (ch.trim()) set.push({ ch, x: at[i] - (a + b) / 2, y: base }); });
      below = base + down;
      x0 = Math.min(x0, (a - b) / 2); x1 = Math.max(x1, (b - a) / 2); y0 = Math.min(y0, base - up); y1 = Math.max(y1, below);
    });
    if (!set.length) continue;
    const size = Math.min(boxW / (x1 - x0), boxH / (y1 - y0), 0.0105);
    if (size > best * 1.12) { best = size; items = set; midY = (y0 + y1) / 2; }
  }

  /* ---- each letter is a slab with rounded shoulders that lies a hair unevenly, as heavy things do ---- */
  const em = best * ref * px;
  const lean = 0.26 * 0.115 * o.depth, skirt = Math.ceil(lean * px);   // cast letters have sloping sides, or they would never leave the mould
  const cuts = new Map<string, { sd: Float32Array; w: number; h: number; ox: number; oy: number }>();
  let stout = 0;                                      // half the width of the widest stroke, in units
  for (const { ch } of items) if (!cuts.has(ch)) {
    // Few letters are measured at twice the size: their faces are mirrors, and a mirror shows every step.
    const k = items.length > 8 ? 1 : 2, r = rasterize(ch, o.font, em * k, (skirt + 3) * k), raw = distanceField(r);
    const w = Math.floor(r.width / k), h = Math.floor(r.height / k), sd = k === 1 ? raw : new Float32Array(w * h);
    if (k === 2) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const n = j * 2 * r.width + i * 2; sd[j * w + i] = (raw[n] + raw[n + 1] + raw[n + r.width] + raw[n + r.width + 1]) / 8; }
    let m = 0;
    for (const v of sd) m = Math.min(m, v);
    stout = Math.max(stout, -m / px);
    cuts.set(ch, { sd, w, h, ox: Math.round(r.ox / k), oy: Math.round(r.oy / k) });
  }
  const thick = 0.115 * o.depth * clamp(stout / 0.055, 0.25, 1.1);
  const shoulder = Math.min(thick * 0.95, Math.max(stout * 0.95, 0.004)) * mix(0.06, 0.9, o.round);
  const whose = new Uint8Array(fx * fy);
  items.forEach((it, n) => {
    const { sd, w, h, ox, oy } = cuts.get(it.ch)!;
    const X = Math.round(fx / 2 + (it.x * best) * px) - ox, Y = Math.round(fy / 2 + (it.y - midY) * best * px) - oy;
    const tx = (hash(n, 3, o.seed) - 0.5) * 0.022, ty = (hash(n, 7, o.seed) - 0.5) * 0.022, lift = 1 - 0.07 * hash(n, 11, o.seed);
    for (let j = 0; j < h; j++) {
      const row = Y + j;
      if (row < 0 || row >= fy) continue;
      for (let i = 0; i < w; i++) {
        const col = X + i, d = -sd[j * w + i];
        if (d < -skirt - 1 || col < 0 || col >= fx) continue;
        const deep = Math.max(0, d) / px;
        const q = clamp(1 - deep / shoulder);
        const crown = 0.03 * stout * (1 - (1 - clamp(deep / stout)) ** 2);
        const z = (thick * lift - shoulder * (1 - Math.sqrt(1 - q * q)) + crown + ((i - w / 2) * tx + (j - h / 2) * ty) / px) * clamp(1 + (d + 0.5) / skirt);
        const at = ((fy - 1 - row) * fx + col) * 2;   // the maps have y up
        if (z > fine[at]) fine[at] = z;
        fine[at + 1] = Math.max(fine[at + 1], clamp(d + 0.5));
        if (d > -1) whose[at / 2] = n + 1;
      }
    }
  });

  webs(fine, whose, fx, fy, px, thick, o);

  /* nothing that was cast has a mathematical edge */
  for (let pass = 0; pass < 3; pass++) for (const [step, across, along] of [[2, fx, fy], [fx * 2, fy, fx]]) for (let j = 0; j < along; j++) {
    const line = j * (step === 2 ? fx * 2 : 2);
    let before = fine[line];
    for (let i = 1; i < across - 1; i++) { const n = line + i * step, here = fine[n]; fine[n] = here * 0.5 + (before + fine[n + step]) * 0.25; before = here; }
  }

  /* ---- the frame: a round bar all the way round, over which the skin leaves the picture ---- */
  const bar = 0.034, corner = 0.075;
  const rim = (x: number, y: number) => {             // signed distance to the middle of the bar, positive outside
    const qx = Math.abs(x) - (wide / 2 - VACUUM_INSET - corner), qy = Math.abs(y) - (tall / 2 - VACUUM_INSET - corner);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - corner;
  };
  const over = (d: number) => (d < -bar ? 0 : d < 0 ? VACUUM_FRAME - bar + Math.sqrt(Math.max(0, bar * bar - d * d)) : VACUUM_FRAME - ((d * d) / (d + bar)) * 1.5);
  for (let j = 0; j < fy; j++) for (let i = 0; i < fx; i++) {
    const r = rim(((i + 0.5) / fx - 0.5) * sx, ((j + 0.5) / fy - 0.5) * sy), z = over(r), at = (j * fx + i) * 2;
    if (r > -1.5 / px) { fine[at] = z; fine[at + 1] = -clamp((r * px + 1.5) / 3, 0.02, 1); }   // from the top of the bar outwards the skin is glued down
    else fine[at] = Math.max(fine[at], z);
  }

  /* ---- the same, for the simulation ---- */
  const dx = Math.sqrt((sx * sy) / 12000);
  const nx = Math.round(sx / dx), ny = Math.round(sy / dx);
  const low = new Float32Array(nx * ny), reach = new Float32Array(nx * ny), held = new Uint8Array(nx * ny);
  let far = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const n = j * nx + i;
    const a = Math.floor((i * fx) / nx), b = Math.max(a + 1, Math.floor(((i + 1) * fx) / nx)), c = Math.floor((j * fy) / ny), d = Math.max(c + 1, Math.floor(((j + 1) * fy) / ny));
    let sum = 0;
    for (let y = c; y < d; y++) for (let x = a; x < b; x++) sum += fine[(y * fx + x) * 2];
    low[n] = sum / ((b - a) * (d - c));
    const x = ((i + 0.5) / nx - 0.5) * sx, y = ((j + 0.5) / ny - 0.5) * sy, r = rim(x, y);
    held[n] = r > 0 || i < 1 || j < 1 || i > nx - 2 || j > ny - 2 ? 1 : 0;
    if (held[n]) low[n] = over(r);
    reach[n] = Math.hypot(x + wide / 2, y + tall / 2);
    if (!held[n]) far = Math.max(far, reach[n]);
  }
  for (let n = 0; n < reach.length; n++) reach[n] = clamp(reach[n] / far);
  return { wide, tall, sx, sy, fx, fy, fine, nx, ny, dx, low, held, reach, thick, glyphs: items.length };
}

/**
 * Webs. A sheet drawn down between two high points keeps a line of tension from one to the other; vacuum formers call
 * the fold that stands there webbing. Few, long and soft: each is laid into the height map as a sagging crest, and the
 * skin has to find its own way over it. Loose, it does not even touch them; tight, they stand out.
 */
function webs(fine: Float32Array, whose: Uint8Array, fx: number, fy: number, px: number, thick: number, o: VacuumSet) {
  if (o.folds <= 0 || thick <= 0) return;
  const w = fx >> 1, h = fy >> 1, q = px / 2, cover = new Uint8ClampedArray(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const n = (j * 2 * fx + i * 2) * 2 + 1; cover[j * w + i] = (fine[n] + fine[n + 2] + fine[n + fx * 2] + fine[n + fx * 2 + 2]) * 63.75; }
  const away = distanceField({ data: cover, width: w, height: h });
  /* A corner is a point that is the nearest one for a whole fan of places around it. */
  const near = Math.max(4, 0.3 * thick * q), far = near + 3;
  interface Fan { x: number; y: number; dx: number; dy: number; n: number }
  const cells = new Map<number, Fan>(), size = 1.5;
  for (let j = 2; j < h - 2; j++) for (let i = 2; i < w - 2; i++) {
    const n = j * w + i, d = away[n];
    if (d < near || d > far) continue;
    let gx = away[n + 1] - away[n - 1], gy = away[n + w] - away[n - w];
    const l = Math.hypot(gx, gy);
    if (l < 1.7) continue;
    gx /= l; gy /= l;
    const x = i - gx * d, y = j - gy * d, id = Math.round(y / size) * 4096 + Math.round(x / size);
    const f = cells.get(id) ?? { x: 0, y: 0, dx: 0, dy: 0, n: 0 };
    f.x += x; f.y += y; f.dx += gx; f.dy += gy; f.n++;
    cells.set(id, f);
  }
  /** Which letter is nearest to a place. */
  const owner = (i: number, j: number) => {
    const n = j * w + i, gx = away[n + 1] - away[n - 1], gy = away[n + w] - away[n - w], l = Math.hypot(gx, gy) || 1, d = away[n] + 0.7;
    const x = Math.round((i - (gx / l) * d) * 2), y = Math.round((j - (gy / l) * d) * 2);
    let who = 0;
    for (let b = -2; b <= 2 && !who; b++) for (let a = -2; a <= 2 && !who; a++) if (x + a >= 0 && y + b >= 0 && x + a < fx && y + b < fy) who = whose[(y + b) * fx + x + a];
    return who;
  };
  const full = (far * far - near * near) / 2;           // texels per radian of fan
  const fans = [...cells.values()].sort((a, b) => b.n - a.n), used = new Set<Fan>();
  interface Corner { x: number; y: number; turn: number; wide: number; own: number }
  const corners: Corner[] = [];
  for (const f of fans) {
    if (used.has(f)) continue;
    const x = f.x / f.n, y = f.y / f.n, all = { ...f };
    for (const e of fans) if (e !== f && !used.has(e) && Math.hypot(e.x / e.n - x, e.y / e.n - y) < 3) { used.add(e); all.x += e.x; all.y += e.y; all.dx += e.dx; all.dy += e.dy; all.n += e.n; }
    // Along a straight edge or a wide curve the lines run side by side; only a corner sends them all ways.
    const wide = all.n / full;
    if (wide < 1.2 || Math.hypot(all.dx, all.dy) / all.n > 0.95) continue;
    const cx = all.x / all.n, cy = all.y / all.n, turn = Math.atan2(all.dy, all.dx);
    corners.push({ x: cx, y: cy, turn, wide, own: owner(Math.round(cx + Math.cos(turn) * near), Math.round(cy + Math.sin(turn) * near)) });
  }
  /* Lines of tension: from one letter to its neighbour across a gap, and from the outermost letters to the corners of the tray. */
  interface Line { x: number; y: number; ux: number; uy: number; run: number; own: number; to: number; tray: boolean; worth: number }
  const T = thick * q, lines: Line[] = [];
  /** Is there nothing but floor between two places? Close to its ends a line may pass near the letter it starts from. */
  const clear = (x: number, y: number, ux: number, uy: number, run: number, both: boolean) => {
    for (let d = 3; d < run - (both ? 3 : 0); d++) {
      const n = Math.round(y + uy * d) * w + Math.round(x + ux * d), end = both ? Math.min(d, run - d) : d;
      if (!(away[n] > Math.min(end * 0.45, T * 0.45))) return false;
    }
    return true;
  };
  corners.forEach((c, i) => {
    const leaves = (ux: number, uy: number) => Math.cos(c.turn) * ux + Math.sin(c.turn) * uy;
    corners.forEach((e, j) => {
      if (j <= i || e.own === c.own) return;
      const run = Math.hypot(e.x - c.x, e.y - c.y), ux = (e.x - c.x) / run, uy = (e.y - c.y) / run;
      const fit = Math.min(leaves(ux, uy), -Math.cos(e.turn) * ux - Math.sin(e.turn) * uy);
      // A short one would only choke the gap it spans.
      if (run < T * mix(3.6, 1.1, o.folds) || run > T * 5.5 || fit < 0.35 || !clear(c.x, c.y, ux, uy, run, true)) return;
      lines.push({ x: c.x, y: c.y, ux, uy, run, own: i, to: j, tray: false, worth: fit * 2 + 1.2 - Math.abs(run / T - 2.6) / 3 });
    });
    for (const [X, Y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      // The foot of the wall: from here on the skin climbs, and a fold has no business there.
      const foot = VACUUM_MARGIN + VACUUM_INSET + 0.13;
      const ex = X < 0 ? foot * q : w - foot * q, ey = Y < 0 ? foot * q : h - foot * q;
      const run = Math.hypot(ex - c.x, ey - c.y), ux = (ex - c.x) / run, uy = (ey - c.y) / run, fit = leaves(ux, uy);
      // Only the corner that stands nearest to it: a fold from further inside would sit on the word like an accent.
      if (corners.some((e) => Math.hypot(ex - e.x, ey - e.y) < run - 1)) continue;
      if (run < T * mix(4.8, 1.1, o.folds) || run > T * 6 || fit < 0.8 || ux * X < 0.4 || uy * Y < 0.4 || !clear(c.x, c.y, ux, uy, run, false)) continue;
      lines.push({ x: c.x, y: c.y, ux, uy, run, own: i, to: -1 - (X + 1) - (Y + 1) / 2, tray: true, worth: fit * 2 + 0.9 - run / T / 6 });
    }
  });
  lines.sort((a, b) => b.worth - a.worth);
  const taken = new Set<number>(), kept: Line[] = [], most = Math.round(1 + o.folds * 1.5 * Math.max(3, new Set(corners.map((c) => c.own)).size));
  for (const l of lines) {
    if (kept.length >= most || taken.has(l.own) || taken.has(l.to)) continue;
    // Two folds that cross would tie a knot.
    if (kept.some((k) => {
      const cross = l.ux * k.uy - l.uy * k.ux;
      if (Math.abs(cross) < 1e-3) return false;
      const a = ((k.x - l.x) * k.uy - (k.y - l.y) * k.ux) / cross, b = ((k.x - l.x) * l.uy - (k.y - l.y) * l.ux) / cross;
      return a > -4 && a < l.run + 4 && b > -4 && b < k.run + 4;
    })) continue;
    taken.add(l.own); taken.add(l.to); kept.push(l);
  }
  for (const l of kept) {
    const X = l.x * 2 + 0.5, Y = l.y * 2 + 0.5, R = l.run * 2, broad = Math.max(5, (l.tray ? 0.5 : 0.95) * thick * px), lift = 0.55 + 0.45 * Math.min(1, o.folds * 1.6);
    const sag = Math.min(0.68, 0.42 + (0.1 * l.run) / T), pad = broad + 2;
    for (let j = Math.max(1, Math.floor(Math.min(Y, Y + l.uy * R) - pad)); j <= Math.min(fy - 2, Math.max(Y, Y + l.uy * R) + pad); j++) {
      for (let i = Math.max(1, Math.floor(Math.min(X, X + l.ux * R) - pad)); i <= Math.min(fx - 2, Math.max(X, X + l.ux * R) + pad); i++) {
        const a = ((i - X) * l.ux + (j - Y) * l.uy) / R, b = (j - Y) * l.ux - (i - X) * l.uy;
        if (a < 0 || a > 1) continue;
        const arch = 4 * a * (1 - a);
        // Narrow where it hangs on a corner, wider and lower as it leaves it.
        const wide = broad * (l.tray ? 0.3 + 0.7 * Math.sqrt(a) : 0.3 + 0.7 * arch);
        const crest = l.tray ? 0.8 * (1 - a) ** 2 : 0.8 - sag * Math.sqrt(arch);
        const u = Math.sqrt((b / wide) ** 2 + 0.16) - 0.4, z = thick * lift * crest * (1 - u / 0.677), n = (j * fx + i) * 2;
        if (z > fine[n]) fine[n] = z;
      }
    }
  }
}

/** What the timeline asks for at a moment. */
interface VacuumCue {
  /** Air under the skin: above 0 it swells, below 0 it is being pumped out; -1 is all the pump can do. */
  air: number;
  /** How far returning air has come, 0..1, and what is still ahead of it. */
  sweep: number;
  before: number;
  /** 1 = the skin has come to rest where it began. */
  calm: number;
}
interface VacuumState {
  h: Float32Array;
  v: Float32Array;
  /** Fingertip: where, how low, and whether it touches. */
  x: number;
  y: number;
  z: number;
  on: number;
  /** Seconds since the finger came down; air it has let in; air it has pumped out. */
  since: number;
  leak: number;
  pump: number;
  /** Tension relative to rest: rubber pulls harder the more it is stretched. */
  pull: number;
}
interface VacuumSpec {
  bed: VacuumBed;
  /** Suction at -1, as curvature the skin takes on when free (1 / unit); the same for +1. */
  suck: number;
  swell: number;
  /** 0 = dies at once, 1 = rings on. */
  bounce: number;
  cue: (t: number) => VacuumCue;
  pick: (x: number, y: number, t: number) => [number, number];
}

/**
 * An elastic membrane under pressure over an obstacle. Tension pulls every point towards the mean of its
 * neighbours, air pushes it, and nothing may pass through what lies below: with little suction the skin spans
 * the gaps, with much it creeps into them. Explicit steps on a square grid; the same input gives the same film.
 */
function vacuumWorld(o: VacuumSpec) {
  const { nx, ny, dx, low, held, reach } = o.bed;
  const N = nx * ny, dt = VACUUM_DT / VACUUM_SUBSTEPS;
  const speed2 = 13;                                  // tension over mass
  const tau = mix(0.0007, 0.0003, o.bounce), drag = mix(15, 2.6, o.bounce), smear = mix(0.24, 0.1, o.bounce);
  const q = new Float32Array(N), load = new Float32Array(N);
  const open: number[] = [];                          // runs of free nodes, [first, last)
  for (let j = 1; j < ny - 1; j++) for (let i = 1, from = -1; i < nx; i++) {
    const free = i < nx - 1 && !held[j * nx + i];
    if (free && from < 0) from = j * nx + i;
    if (!free && from >= 0) { open.push(from, j * nx + i); from = -1; }
  }
  // A leaking valve lets every skin sag alike: the letters show through before the pump has done anything.
  const pressure = (air: number) => (air < 0 ? air * mix(VACUUM_SAG, o.suck, smooth(0.03, 0.15, -air)) : air * o.swell);

  /** Where the skin comes to rest under even pressure when it touches nothing. */
  const rest = (() => {
    const h = new Float32Array(N);
    for (let n = 0; n < N; n++) h[n] = held[n] ? low[n] : VACUUM_FRAME;
    const push = pressure(o.cue(0).air) * dx * dx, w = 2 / (1 + Math.PI / Math.max(nx, ny) * 1.6);
    for (let k = 0; k < 260; k++) for (let r = 0; r < open.length; r += 2) for (let n = open[r]; n < open[r + 1]; n++) {
      h[n] = Math.max(low[n], h[n] + w * ((h[n - 1] + h[n + 1] + h[n - nx] + h[n + nx] + push) * 0.25 - h[n]));
    }
    return h;
  })();

  const init = (): VacuumState => ({ h: rest.slice(), v: new Float32Array(N), x: 0, y: 0, z: 1, on: 0, since: 9, leak: 0, pump: 0, pull: 1 });
  const clone = (s: VacuumState): VacuumState => ({ ...s, h: s.h.slice(), v: s.v.slice() });

  /** The push of the air on every node, for the state the skin is in. Returns what it is away from fronts and bubbles. */
  function blow(s: VacuumState, cue: VacuumCue) {
    const ease = (air: number) => pressure(air) * (air < 0 ? 1 - 0.4 * s.leak : 1) - s.pump * o.suck * 0.35;
    const now = ease(cue.air), was = ease(cue.before);
    const wave = cue.sweep > 0 && cue.sweep < 1;
    if (wave) {
      const at = cue.sweep * 1.35;
      for (let n = 0; n < N; n++) { const k = clamp((at - reach[n]) / 0.35); load[n] = was + (now - was) * k * k * (3 - 2 * k); }
    } else load.fill(now);
    const bubble = s.leak * clamp(-cue.air * 5);
    if (bubble > 0.01) for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) {
      const x = ((i + 0.5) / nx - 0.5) * o.bed.sx - s.x, y = ((j + 0.5) / ny - 0.5) * o.bed.sy - s.y, r = (x * x + y * y) / (VACUUM_BUBBLE * VACUUM_BUBBLE);
      if (r < 1) { const k = bubble * (1 - r) * (1 - r) * (3 - 2 * (1 - r)); load[n] += (22 - load[n]) * Math.min(1, k * 1.6); }
    }
    return now;
  }

  function advance(s: VacuumState, t: number, input: InputTrack) {
    const { h, v } = s;
    const cue = o.cue(t), touch = input.at(t);
    /* ---- the hand ---- */
    let cap = 0, rub = 0;
    if (touch.down) {
      const [x, y] = o.pick(touch.x, touch.y, t);
      if (!s.on) { s.on = 1; s.since = 0; s.x = x; s.y = y; s.z = heightAt(h, x, y) + 0.004; }
      const mx = (x - s.x) * 0.45, my = (y - s.y) * 0.45;
      s.x += mx;
      s.y += my;
      rub = smooth(0.15, 1.2, Math.hypot(mx, my) / VACUUM_DT);
      // It goes down until it meets a letter or the floor, however much the skin objects.
      let floor = 0;
      around(s.x, s.y, (n, up) => { floor = Math.max(floor, low[n] - up); });
      s.z += (Math.max(floor + 0.002, VACUUM_FRAME - 0.16 * smooth(0, 0.22, s.since)) - s.z) * 0.4;
      cap = 1;
    } else if (s.on) { s.on = 0; s.since = 0; }
    s.since += VACUUM_DT;
    // A finger lets a bubble of air in under itself and takes it along. Held still, it squeezes the air out again;
    // letting go ends the same way.
    const puff = touch.down ? Math.max(s.since < 0.25 ? 1 : 0, rub) : s.since < 0.12 && s.leak > 0.05 ? s.leak : 0;
    s.leak += (puff - s.leak) * (puff > s.leak ? 0.16 : touch.down ? 0.011 : 0.04);
    s.pump += ((touch.down && s.since > 0.3 ? 1 - rub : 0) - s.pump) * (touch.down ? 0.009 : 0.02);

    /* ---- tension grows with stretch ---- */
    let sum = 0;
    for (let r = 0; r < open.length; r += 2) for (let n = open[r]; n < open[r + 1]; n += 2) { const a = h[n + 1] - h[n], b = h[n + nx] - h[n]; sum += a * a + b * b; }
    s.pull = Math.min(1.5, 1 + (1.6 * sum * 2) / (dx * dx * N));

    const now = blow(s, cue);

    /* ---- skin ---- */
    const stiff = (speed2 * s.pull) / (dx * dx), keep = 1 - drag * dt * (1 + 2 * clamp(-now / o.suck));
    for (let k = 0; k < VACUUM_SUBSTEPS; k++) {
      for (let n = 0; n < N; n++) q[n] = h[n] + tau * v[n];
      for (let r = 0; r < open.length; r += 2) {
        for (let n = open[r], z = open[r + 1]; n < z; n++) {
          let w = (v[n] + (stiff * (q[n - 1] + q[n + 1] + q[n - nx] + q[n + nx] - 4 * q[n]) + speed2 * load[n]) * dt) * keep;
          let y = h[n] + w * dt;
          if (y < low[n]) { y = low[n]; w = 0; }
          h[n] = y;
          v[n] = w;
        }
      }
      if (cap) around(s.x, s.y, (n, up) => { const c = s.z + up; if (h[n] > c) { h[n] = Math.max(c, low[n]); v[n] = Math.min(v[n], 0); } });
    }
    /* rubber is no bell: ripples as fine as the grid die within a few frames */
    q.set(v);
    for (let r = 0; r < open.length; r += 2) for (let n = open[r], z = open[r + 1]; n < z; n++) v[n] += (q[n - 1] + q[n + 1] + q[n - nx] + q[n + nx] - 4 * q[n]) * smear;
    if (cue.calm > 0) {
      const k = clamp(cue.calm) ** 3;
      for (let n = 0; n < N; n++) { h[n] += (rest[n] - h[n]) * k; v[n] *= 1 - k; }
    }
  }

  /** Every node under the fingertip, with the height of its surface above its lowest point. */
  function around(x: number, y: number, fn: (n: number, up: number) => void) {
    const R = VACUUM_TIP, cx = (x / o.bed.sx + 0.5) * nx - 0.5, cy = (y / o.bed.sy + 0.5) * ny - 0.5, r = R / dx;
    for (let j = Math.max(1, Math.ceil(cy - r)); j <= Math.min(ny - 2, cy + r); j++) for (let i = Math.max(1, Math.ceil(cx - r)); i <= Math.min(nx - 2, cx + r); i++) {
      const d2 = ((i - cx) ** 2 + (j - cy) ** 2) / (r * r), n = j * nx + i;
      if (d2 < 1 && !held[n]) fn(n, R * (1 - Math.sqrt(1 - d2)) * 1.25);
    }
  }
  function heightAt(h: Float32Array, x: number, y: number) {
    const i = clamp(Math.round((x / o.bed.sx + 0.5) * nx - 0.5), 0, nx - 1), j = clamp(Math.round((y / o.bed.sy + 0.5) * ny - 0.5), 0, ny - 1);
    return h[j * nx + i];
  }

  /** Height, speed and the curvature wanted by whatever acts on the skin, node by node, for the graphics card. */
  function pose(s: VacuumState, t: number, out: Float32Array) {
    blow(s, o.cue(t));
    const { h, v } = s, k = 1 / (dx * dx);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const n = j * nx + i, e = n * 4;
      out[e] = h[n];
      out[e + 1] = v[n];
      const inside = i > 0 && j > 0 && i < nx - 1 && j < ny - 1 && !held[n];
      const lap = inside ? (h[n - 1] + h[n + 1] + h[n - nx] + h[n + nx] - 4 * h[n]) * k : 0;
      // Where the skin lies on something, what bends it is the suction alone.
      out[e + 2] = !inside ? 0 : h[n] - low[n] < 0.002 ? -load[n] / s.pull : lap;
      out[e + 3] = 0;
    }
  }
  return { init, clone, advance, pose };
}
type VacuumWorld = ReturnType<typeof vacuumWorld>;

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

/* =============================================================================== pieces/vacuum */

/**
 * Vacuum: a sheet of latex over a frame, heavy letters on the floor below it. The air is pumped out and the
 * skin takes their shape. Then the air is let back in.
 */
const vacuumParams = {
  text: text('PULL', '文字', { max: 40, multiline: true, hint: '可換行；直幅會自動疊成幾行' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  skin: color('#f0240a', '皮膜顏色'),
  finish: pick('latex', '材質', { latex: '乳膠', silicone: '矽膠', foil: '金屬箔' }),
  suction: num(1, '吸力', { min: 0.25, max: 1.6, unit: '×', hint: '低：跨過字縫；高：貼進每個轉角' }),
  swell: num(1, '鼓起', { min: 0, max: 1.6, unit: '×', hint: '退場時空氣把膜頂多高' }),
  bounce: num(0.55, '彈性', { min: 0, max: 1, hint: '膜抖多久才停' }),
  depth: num(1, '字的厚度', { min: 0.3, max: 1.3, unit: '×' }),
  round: num(0.4, '字的圓角', { min: 0, max: 1 }),
  folds: num(0.5, '拉扯皺褶', { min: 0, max: 1, hint: '低：只留最長的幾道；高：短的字縫也拉起來' }),
  gloss: num(0.92, '光澤', { min: 0, max: 1, hint: '低：燈影化開；高：看得見燈箱的邊' }),
  light: num(-24, '燈箱方向', { min: -90, max: 90, step: 1, unit: '°' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};
type VacuumOptions = Values<typeof vacuumParams>;

function vacuumScore(): Score {
  const gulp = 0.98, two = 1.78, three = 2.62, hold = 5.1, end = 7.5;
  return {
    tracks: {
      air: { label: '氣壓', count: 1, keys: [
        { t: 0, v: -0.02, e: curves.swing }, { t: 0.4, v: -0.03, e: curves.swing }, { t: gulp - 0.06, v: 0.3, e: [0.5, 0, 0.9, 0.5] },
        { t: gulp + 0.15, v: -0.2, e: 'linear' }, { t: two, v: -0.17, e: [0.4, 0, 0.6, 1] }, { t: two + 0.12, v: -0.46, e: 'linear' },
        { t: three, v: -0.4, e: [0.4, 0, 0.6, 1] }, { t: three + 0.14, v: -1, e: 'linear' }, { t: three + 1.2, v: -0.72, e: [0.4, 0, 0.6, 1] }, { t: three + 1.32, v: -1, e: 'linear' }, { t: hold, v: -0.8, e: [0.3, 0, 0.5, 1] },
        { t: hold + 0.3, v: 1, e: 'linear' }, { t: hold + 0.8, v: 0.9, e: curves.swing }, { t: hold + 1.55, v: -0.02 },
      ] },
      sweep: { label: '進氣', count: 1, keys: [{ t: hold, v: 0, e: [0.35, 0.1, 0.7, 0.9] }, { t: hold + 0.42, v: 1 }] },
      calm: { label: '歸位', count: 1, keys: [{ t: end - 0.6, v: 0, e: 'linear' }, { t: end - 0.02, v: 1 }] },
      lamp: { label: '燈位', count: 1, keys: [
        { t: 0, v: 0, e: [0.3, 0.3, 0.6, 1] }, { t: gulp, v: 0.22, e: 'linear' }, { t: three, v: 0.45, e: [0.2, 0.5, 0.6, 0.9] }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 },
      ] },
      camera: { label: '鏡頭推近', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: gulp, v: 0.1, e: curves.snap }, { t: gulp + 0.5, v: 0.5, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 },
      ] },
    },
    marks: [{ t: gulp, label: '抽氣' }, { t: two, label: '收緊' }, { t: three, label: '封死' }, { t: hold, label: '進氣' }],
    hold,
    end,
  };
}

/** Relaxation on the fine map: how far apart the neighbours are, round by round. */
const VACUUM_ROUNDS = [4, 3, 2, 3, 2, 1, 2, 1, 1, 1];
/** The last two rounds let the skin leave the letters by a hair: rubber cannot follow a contour from texel to texel. */
const VACUUM_LOOSE = 2;
const VACUUM_FAR = 3.1;                // distance of the camera

function vacuumMount(host: Host<VacuumOptions>): Renderer {
  const g = new GL(host.canvas(), { depth: true });
  const { gl } = g;
  const rise = g.program(quadVert, vacuumRiseFrag);
  const relax = g.program(quadVert, vacuumEaseFrag);
  const crimp = g.program(quadVert, vacuumCreaseFrag);
  const slope = g.program(quadVert, vacuumSlopeFrag);
  const look = g.program(quadVert, vacuumShadeFrag);
  const paint = g.program(vacuumVert, vacuumFrag);
  const pair = [0, 1].map(() => g.target(8, 8, { float: true }));
  const folds = g.target(8, 8, { float: true });
  const slopes = g.target(8, 8, { float: true });
  const shade = g.target(8, 8, { float: true });

  /* ---- multisampled stage for clean edges ---- */
  const stage = gl.createFramebuffer()!, stageColor = gl.createRenderbuffer()!, stageDepth = gl.createRenderbuffer()!;
  const offered = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES) as Int32Array | null;
  const finest = Math.min(4, offered?.[0] ?? 0);
  let stageKey = '';
  const sizeStage = (w: number, h: number) => {
    if (stageKey === `${w} ${h}`) return;
    stageKey = `${w} ${h}`;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, finest, gl.RGBA8, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, finest, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, stageDepth);
  };

  let bed: VacuumBed | null = null;
  let mesh: Mesh | null = null;
  let world: VacuumWorld | null = null;
  let sim: Sim<VacuumState> | null = null;
  let simKey = '', bedCount = 0, foldsFor = -1;
  let leaving = true;                  // the way out is being played, not a visitor's take
  const raw = (): Tex => ({ tex: gl.createTexture()!, width: 1, height: 1 });
  const bedTex = raw(), nodes = raw();
  let data = new Float32Array(0);
  const fill = (t: Tex, w: number, h: number, inner: number, format: number, type: number, d: ArrayBufferView | null, filter: number) => {
    t.width = w;
    t.height = h;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, type, d);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, filter);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  };

  function camera(t: number) {
    const { wide, tall } = bed!, s = host.score, push = at(s, 'camera', t);
    const tip = 0.21, yaw = 0.05 - 0.06 * push;
    const ct = Math.cos(tip), st = Math.sin(tip), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const back = [sy * ct, -st, cy * ct];
    const eye = [back[0] * VACUUM_FAR, back[1] * VACUUM_FAR, back[2] * VACUUM_FAR + VACUUM_FRAME * 0.6];
    const f = back.map((v) => -v), r = [cy, 0, -sy];
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const zoom = (VACUUM_FAR / (tall / 2)) * (1.0 + 0.025 * push);
    return { eye, f, r, u, lens: [(zoom * tall) / wide, zoom] };
  }
  const spot = (x: number, y: number, t: number): [number, number] => {
    const c = camera(t), a = (x * 2 - 1) / c.lens[0], b = (1 - y * 2) / c.lens[1];
    const d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b), k = (VACUUM_FRAME * 0.75 - c.eye[2]) / d[2];
    return [c.eye[0] + d[0] * k, c.eye[1] + d[1] * k];
  };

  function wake() {
    const o = host.opts, s = host.score;
    const key = JSON.stringify([bedCount, o.suction, o.swell, o.bounce, s.hold, s.end, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    const clip = (t: number) => (leaving ? t : Math.min(t, s.hold - 1e-3));
    world = vacuumWorld({
      bed: bed!, suck: 66 * o.suction, swell: 1.9 * o.swell, bounce: o.bounce,
      cue: (time) => {
        const t = clip(time);
        return { air: at(s, 'air', t), sweep: at(s, 'sweep', t), before: at(s, 'air', Math.min(t, s.hold)), calm: at(s, 'calm', t) };
      },
      pick: (x, y, t) => spot(x, y, clip(t)),
    });
    sim = new Sim<VacuumState>({ dt: VACUUM_DT, every: 15, init: world.init, clone: world.clone, advance: world.advance }, host.input);
    data = new Float32Array(bed!.nx * bed!.ny * 4);
  }

  function lay() {
    const o = host.opts;
    bed = vacuumBed(host.width, host.height, { text: o.text, font: o.font, depth: o.depth, round: o.round, folds: o.folds, seed: o.seed });
    bedCount++;
    const { fx, fy } = bed;
    fill(bedTex, fx, fy, gl.RG32F, gl.RG, gl.FLOAT, bed.fine, gl.NEAREST);
    for (const t of [...pair, slopes, folds]) g.resize(t, fx, fy);
    g.resize(shade, Math.ceil(fx / 1.5), Math.ceil(fy / 1.5));
    /* one square of the mesh to two and a half texels */
    const w = Math.round(fx / 2.5), h = Math.round(fy / 2.5);
    const spots = new Float32Array((w + 1) * (h + 1) * 2), index = new Uint32Array(w * h * 6);
    for (let j = 0; j <= h; j++) for (let i = 0; i <= w; i++) { const k = (j * (w + 1) + i) * 2; spots[k] = i / w; spots[k + 1] = j / h; }
    let n = 0;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const a = j * (w + 1) + i, b = a + w + 1;
      index[n++] = a; index[n++] = a + 1; index[n++] = b; index[n++] = a + 1; index[n++] = b + 1; index[n++] = b;
    }
    mesh?.dispose();
    mesh = g.mesh({ at: { size: 2, data: spots } }, ['at'], index);
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!bed || ['*', 'size', 'font', 'text', 'seed', 'depth', 'round', 'folds'].some((k) => changed.has(k))) lay();
      return Math.max(1, bed!.glyphs);
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      wake();
      // Past the hold either the way out is played or a visitor's take goes on: two different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold); }
      const b = bed!, W = g.canvas.width, H = g.canvas.height;
      const state = sim!.at(clock), moment = clock - Math.floor(clock / VACUUM_DT + 1e-6) * VACUUM_DT;
      world!.pose(state, clock - moment, data);
      if (nodes.width !== b.nx || nodes.height !== b.ny) fill(nodes, b.nx, b.ny, gl.RGBA32F, gl.RGBA, gl.FLOAT, data, gl.NEAREST);
      else { gl.bindTexture(gl.TEXTURE_2D, nodes.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, b.nx, b.ny, gl.RGBA, gl.FLOAT, data); }

      const size = [b.sx, b.sy], cam = camera(t), foil = o.finish === 'foil', dull = o.finish === 'silicone';
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      if (foil && foldsFor !== bedCount) {
        foldsFor = bedCount;
        g.begin(folds, null); crimp.use({ size, seed: o.seed }); g.draw();
      }
      g.begin(pair[0], null);
      rise.use({ nodes, bed: bedTex, grid: [b.nx, b.ny], moment });
      g.draw();
      const cell = ((b.sx / b.fx) * (b.sy / b.fy)) / 4;
      let now = 0;
      for (let r = 0; r < VACUUM_ROUNDS.length; r++) {
        g.begin(pair[1 - now], null);
        relax.use({ skin: pair[now], bed: bedTex, cell, reach: VACUUM_ROUNDS[r], loose: r < VACUUM_ROUNDS.length - VACUUM_LOOSE ? 0 : 1 });
        g.draw();
        now = 1 - now;
      }
      g.begin(slopes, null);
      slope.use({ skin: pair[now], folds, bed: bedTex, texel: [b.sx / b.fx, b.sy / b.fy], crease: foil ? o.folds * 0.034 : 0, flat_: VACUUM_FRAME });
      g.draw();

      const a = (o.light * Math.PI) / 180, drift = at(s, 'lamp', t);
      const box = [-0.72 + drift * 0.4, 0.62 - drift * 0.06, 0.74, 0.4], c = Math.cos(a), n = Math.sin(a);
      let L = [box[0] * c - box[1] * n, box[1] * c + box[0] * n, 1.25];
      const l = Math.hypot(...L);
      L = L.map((v) => v / l);
      const tint = linear(o.skin).slice(0, 3);
      g.begin(shade, null);
      look.use({ slopes, nodes, size, grid: [b.nx, b.ny], toLight: L, open: o.shutter / 360 / 24 });
      g.draw();

      const smooth = finest > 0 && (still || quality > 0.75);
      if (smooth) sizeStage(W, H);
      gl.bindFramebuffer(gl.FRAMEBUFFER, smooth ? stage : null);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 1);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      paint.use({
        slopes, shade, size, eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens: cam.lens,
        toLight: L, tint, box, fill: [0.95 - drift * 0.25, -0.1, 1.7, mix(7.5, 0.5, clamp(tint[0] + tint[1] + tint[2]))], strip: [1.25 - drift * 0.5, -0.3, 0.035, 1.5], lamp: [c, n, 2.0, 1],
        stuff: [(1 - o.gloss) ** 2 * 0.5 + (dull ? 0.08 : 0), foil ? 1 : 0, dull ? 1 : 0.45],
      });
      g.draw(mesh!);
      gl.disable(gl.DEPTH_TEST);
      if (smooth) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }
    },
    dispose: () => g.dispose(),
  };
}

const vacuum = define({
  id: 'vacuum',
  params: vacuumParams,
  score: vacuumScore,
  mount: vacuumMount,
  poster: 0.8,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 2.6,
  say: (o) => o.text,
});

export type { Piece, ScoreEdit, Key, Ease };
export { vacuum };
