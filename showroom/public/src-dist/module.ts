/**
 * 模組  Module
 * 一張方格、幾種形狀，只靠轉、推、翻；拍子一到，全部歸位成字。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { module } from './module';
 *   const piece = module('#stage', { text: 'SORT' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 module.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={module} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 2.5:1。
 * 字體　`font` 只寫字重與字體名稱，不寫字級。字體要由頁面載入，沒載入就用系統字體。
 * 環境　只用 Canvas 2D 與 DOM，不需要 WebGL。
 * 手勢　拖曳與輕點會錄進時間軸，循環時回到示範動作；手指直向滑動仍是捲動頁面。不要互動就設 interactive: false。
 * 無障礙　系統開了「減少動態效果」時不自動播放，停在代表畫面；程式呼叫 play() 仍然會播。
 *
 * 方法　play() pause() replay() seek(秒) set({ 選項 }) destroy()　seek(秒, true) 會立刻畫完才返回
 * 讀取　time duration playing score failed why　rate 可寫　await piece.ready 等到字體與第一格就緒
 * 事件　piece.on('end', fn) 會傳回取消用的函式：ready play pause tick loop end take change fail recover
 * 輸出　ghost(秒) 取一格，capture({ width, height, fps }, 每格呼叫) 逐格輸出
 * 時間　傳 score: { tracks: { 軌道: { keys: [{ t: 秒, v: 值, e: 曲線 }] } } } 改節奏；曲線是 [x1, y1, x2, y2]、{ spring: [次數, 阻尼] }、'linear' 或 'hold'
 * 軌道　shunt 推一格、turn 轉向、flip 翻面、slide 成字、last 最後一格、try 試轉、drop 讀欄
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 內建 A–Z、0–9 與常用標點，每個字母 3 到 5 格寬，5 到 9 格高；拉高時只加長直的部分。一到六個字最有份量。
 * · 中文、表情符號和其他文字會把整張方格切細，再用同一套元素逐格拼出來，兩到四個字最清楚。
 * · 沒有任何一格被偷換：每一橫列是一條長帶，前段是圖案，中段是實色，後段是那一列的字；退場改成直行，讀的是同一個字。
 * · 純 Canvas 2D，格線對齊實際像素，放多大都銳利。開啟循環與退場，結尾就是開頭那一格。
 *
 * 選項
 *   text         'SORT'                文字，最多 30 字          文字：A–Z、0–9 與標點用內建字母；其他字自動換成細格
 *   set          'all'                 all | round | cut | square  元素：圖案用哪些形狀，字母的轉角也跟著換
 *   mix          0.5                   0–1                       混合：主要元素以外的形狀佔多寬
 *   cols         0                     0–48 格                   橫向格數：0 = 依文字排到最大；加到兩倍以上，字用更細的格子重拼
 *   tall         0                     0–9 格                    字高：0 = 依畫面撐到最高，最低 5 格
 *   order        'diagonal'            diagonal | across | centre | rows  波的走向：轉向從哪裡開始傳，翻面從另一頭回來
 *   bpm          132                   70–200 BPM                節拍：每一步都落在拍點上
 *   bounce       0.5                   0–1                       重量：起步前往後坐多少、到位時衝過頭多少
 *   cool         0.22                  0–0.8 秒                  餘溫：停下來以後紅色多久才退
 *   font         字重與字體名稱                                  細格字體：內建字母沒有的字，照這個字體用元素拼出來
 *                '700 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   paper        '#0a0a0a'             顏色或 'transparent'      底色
 *   ink          '#f4f4f2'             顏色                      圖形顏色
 *   hot          '#f0240a'             顏色                      移動色：只給正在動的格子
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

/* ========================================================================= pieces/module/shape */

/**
 * The few elements a cell can hold, and how they are drawn. A cell is one small number:
 * element * 8 + quarter turns * 2 + inverted. Inverted means light ground, dark element.
 */
const MODULE_VOID = 0, MODULE_QUARTER = 1, MODULE_HALF = 2, MODULE_WEDGE = 3, MODULE_BAR = 4, MODULE_BELT = 5;

const moduleCell = (kind: number, turn = 0, inverted: number | boolean = 0) =>
  kind * 8 + ((((kind === MODULE_BELT ? turn % 2 : turn) % 4) + 4) % 4) * 2 + (inverted ? 1 : 0);
const moduleKind = (cell: number) => cell >> 3;
const moduleTurn = (cell: number) => (cell >> 1) & 3;
const moduleTurned = (cell: number, by: number) => (cell < 8 ? cell : moduleCell(cell >> 3, moduleTurn(cell) + by, cell & 1));

/** Outlines in the unit square, y down, clockwise, as x, y, x, y… All of them are convex. */
const moduleOutlines = new Map<number, Float64Array>();
function moduleOutline(kind: number, turn: number, fine: number): Float64Array {
  const key = kind * 1000 + turn * 100 + fine;
  let out = moduleOutlines.get(key);
  if (out) return out;
  const p: number[] = [];
  const arc = (x: number, y: number, r: number, from: number, sweep: number, n: number) => {
    for (let i = 0; i <= n; i++) { const a = ((from + (sweep * i) / n) * Math.PI) / 180; p.push(x + r * Math.cos(a), y + r * Math.sin(a)); }
  };
  if (kind === MODULE_QUARTER) { p.push(0, 1); arc(0, 1, 1, -90, 90, fine); }
  else if (kind === MODULE_HALF) arc(0, 0.5, 0.5, -90, 180, fine * 2);
  else if (kind === MODULE_WEDGE) p.push(0, 0, 1, 1, 0, 1);
  else if (kind === MODULE_BAR) p.push(0, 0, 0.5, 0, 0.5, 1, 0, 1);
  else if (kind === MODULE_BELT) p.push(0.25, 0, 0.75, 0, 0.75, 1, 0.25, 1);
  else p.push(0, 0, 1, 0, 1, 1, 0, 1);
  for (let k = 0; k < turn; k++) for (let i = 0; i < p.length; i += 2) { const x = p[i]; p[i] = 1 - p[i + 1]; p[i + 1] = x; }
  // Exact on the cell's own edges, so that neighbours share them to the last bit.
  for (let i = 0; i < p.length; i++) p[i] = Math.abs(p[i] - Math.round(p[i] * 2) / 2) < 1e-9 ? Math.round(p[i] * 2) / 2 : p[i];
  moduleOutlines.set(key, (out = Float64Array.from(p)));
  return out;
}
/** Arc segments per quarter circle that keep a curve true at this cell size, in device pixels. */
const moduleFine = (px: number) => [4, 6, 9, 14, 20, 30, 44][Math.min(6, Math.max(0, Math.ceil(Math.log2(Math.max(px, 1) / 8))))];

/** Is a point of the unit square light? For fitting, not for drawing. */
function moduleLight(cell: number, x: number, y: number): number {
  let u = x, v = y;
  for (let k = moduleTurn(cell); k > 0; k--) { const s = u; u = v; v = 1 - s; }
  const kind = moduleKind(cell);
  const inside = kind === MODULE_QUARTER ? u * u + (1 - v) ** 2 < 1
    : kind === MODULE_HALF ? u * u + (v - 0.5) ** 2 < 0.25
      : kind === MODULE_WEDGE ? v > u
        : kind === MODULE_BAR ? u < 0.5
          : kind === MODULE_BELT ? Math.abs(u - 0.5) < 0.25 : false;
  return inside === !(cell & 1) ? 1 : 0;
}

/** Adds shapes to the current path of a canvas. Everything of one colour goes into one path, so neighbours leave no seam. */
class ModulePen {
  fine = 12;
  private readonly ctx: CanvasRenderingContext2D;
  constructor(ctx: CanvasRenderingContext2D) { this.ctx = ctx; }

  /**
   * The light part of a cell lying in the box x0..x1, y0..y1, smeared along dx or dy: everything it covered
   * while it came from there. What was dark all the way stays dark.
   */
  light(cell: number, x0: number, y0: number, x1: number, y1: number, dx = 0, dy = 0) {
    const kind = moduleKind(cell), ctx = this.ctx;
    if (cell & 1 && kind && (dx || dy)) return this.around(cell, x0, y0, x1 - x0, y1 - y0, dx, dy);
    if (cell & 1) {
      const l = x0 + Math.min(0, dx), t = y0 + Math.min(0, dy), r = x1 + Math.max(0, dx), b = y1 + Math.max(0, dy);
      ctx.moveTo(l, t); ctx.lineTo(r, t); ctx.lineTo(r, b); ctx.lineTo(l, b); ctx.closePath();
    }
    if (!kind) return;
    const p = moduleOutline(kind, moduleTurn(cell), this.fine), w = x1 - x0, h = y1 - y0, n = p.length;
    if (cell & 1) {
      // The dark element is a hole, wound the other way round.
      ctx.moveTo(x0 + p[n - 2] * w, y0 + p[n - 1] * h);
      for (let i = n - 4; i >= 0; i -= 2) ctx.lineTo(x0 + p[i] * w, y0 + p[i + 1] * h);
      ctx.closePath();
      return;
    }
    if (!dx && !dy) {
      ctx.moveTo(x0 + p[0] * w, y0 + p[1] * h);
      for (let i = 2; i < n; i += 2) ctx.lineTo(x0 + p[i] * w, y0 + p[i + 1] * h);
      ctx.closePath();
      return;
    }
    // A convex outline swept along a line: edges facing that way are carried along, the others stay.
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n, far = (p[j + 1] - p[i + 1]) * h * dx - (p[j] - p[i]) * w * dy > 0 ? 1 : 0;
      const ax = x0 + p[i] * w + far * dx, ay = y0 + p[i + 1] * h + far * dy;
      if (i) ctx.lineTo(ax, ay); else ctx.moveTo(ax, ay);
      ctx.lineTo(x0 + p[j] * w + far * dx, y0 + p[j + 1] * h + far * dy);
    }
    ctx.closePath();
  }

  /**
   * What surrounds the dark element, swept: the light in front of it and behind it, each on its own. Where the
   * dark reaches the side of the cell there is nothing to sweep, so an arch over two cells stays one arch.
   */
  private around(cell: number, x0: number, y0: number, w: number, h: number, dx: number, dy: number) {
    const ctx = this.ctx, p = moduleOutline(moduleKind(cell), moduleTurn(cell), this.fine), n = p.length;
    const level = dx !== 0, d = level ? dx / w : dy / h, A = level ? 0 : 1, C = 1 - A; // A along the way, C across it
    let top = 1, end = 0;
    for (let i = 0; i < n; i += 2) { top = Math.min(top, p[i + C]); end = Math.max(end, p[i + C]); }
    /** A piece between a straight side and a chain of points, always clockwise. */
    const piece = (side: number, chain: number[], near: boolean) => {
      const s = side + (near ? Math.min(0, d) : Math.max(0, d)), o = near ? Math.max(0, d) : Math.min(0, d), m = chain.length;
      const pts = [s, chain[1], ...chain.flatMap((v, k) => (k % 2 ? [] : [v + o, chain[k + 1]])), s, chain[m - 1]];
      let area = 0;
      for (let k = 0; k < pts.length; k += 2) { const q = (k + 2) % pts.length; area += pts[k] * pts[q + 1] - pts[q] * pts[k + 1]; }
      const turn = area > 0 === level ? 1 : -1;
      for (let k = 0; k < pts.length; k += 2) {
        const q = turn > 0 ? k : pts.length - 2 - k;
        const x = x0 + (level ? pts[q] : pts[q + 1]) * w, y = y0 + (level ? pts[q + 1] : pts[q]) * h;
        if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y);
      }
      ctx.closePath();
    };
    if (top > 0) piece(0, [1, 0, 1, top], true);
    if (end < 1) piece(0, [1, end, 1, 1], true);
    const chains: [number[], number[]] = [[], []];
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n, step = (p[j + C] - p[i + C]) * (level ? 1 : -1);
      if (Math.abs(step) < 1e-9) continue;
      chains[step > 0 ? 1 : 0].push(p[i + A], p[i + C], p[j + A], p[j + C]);
    }
    for (const k of [0, 1] as const) {
      const pts: [number, number][] = [];
      for (let i = 0; i < chains[k].length; i += 2) pts.push([chains[k][i], chains[k][i + 1]]);
      if (!pts.some(([a]) => Math.abs(a - k) > 1e-6)) continue;
      pts.sort((a, b) => a[1] - b[1]);
      piece(k, pts.flat(), k === 0);
    }
  }

  /** The element alone, turned by an angle about the middle of its cell. A full cell is a square. */
  turned(cell: number, x: number, y: number, size: number, angle: number) {
    const p = moduleOutline(moduleKind(cell), moduleTurn(cell), this.fine), ctx = this.ctx;
    const c = Math.cos(angle) * size, s = Math.sin(angle) * size;
    for (let i = 0; i < p.length; i += 2) {
      const u = p[i] - 0.5, v = p[i + 1] - 0.5, px = x + u * c - v * s, py = y + u * s + v * c;
      if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
    }
    ctx.closePath();
  }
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

/* ====================================================================== pieces/module/alphabet */

/**
 * An alphabet built from single cells. Upright strokes are one cell wide, level strokes half a cell, and
 * counters end in half discs: heavy, with the contrast of a poster face. Five cells high; taller letters
 * repeat the straight rows only, so curves and diagonals keep their shape.
 *
 *   # solid   . empty        r 7 L J  round corner (top left, top right, bottom left, bottom right)
 *   ^ _ [ ]   half cell      a b c d  diagonal, solid towards bottom right, bottom left, top left, top right
 *   - |       centred bar    n u ( )  solid with a half disc cut out: arch, bowl, bite from the right, from the left
 *                            v m      half disc alone: hanging, standing
 */
const moduleCodes: Record<string, number> = {
  '.': moduleCell(MODULE_VOID), '#': moduleCell(MODULE_VOID, 0, 1),
  '7': moduleCell(MODULE_QUARTER, 0), J: moduleCell(MODULE_QUARTER, 1), L: moduleCell(MODULE_QUARTER, 2), r: moduleCell(MODULE_QUARTER, 3),
  b: moduleCell(MODULE_WEDGE, 0), c: moduleCell(MODULE_WEDGE, 1), d: moduleCell(MODULE_WEDGE, 2), a: moduleCell(MODULE_WEDGE, 3),
  '[': moduleCell(MODULE_BAR, 0), '^': moduleCell(MODULE_BAR, 1), ']': moduleCell(MODULE_BAR, 2), _: moduleCell(MODULE_BAR, 3),
  '|': moduleCell(MODULE_BELT, 0), '-': moduleCell(MODULE_BELT, 1),
  ')': moduleCell(MODULE_HALF, 0, 1), u: moduleCell(MODULE_HALF, 1, 1), '(': moduleCell(MODULE_HALF, 2, 1), n: moduleCell(MODULE_HALF, 3, 1),
  v: moduleCell(MODULE_HALF, 1), m: moduleCell(MODULE_HALF, 3),
};

/** Five rows, then where and what to insert when the letter gets taller: "row index:cells", first the upper, then the lower. */
const moduleLetters: Record<string, string> = {
  A: 'rn7 #.# #-# #.# #.#',
  B: '#n7 #.# #-( #.# #uJ',
  C: 'rn7 #.. #.. #.. LuJ',
  D: '#n7 #.# #.# #.# #uJ',
  E: '#^^ #.. #-- #.. #__',
  F: '#^^ #.. #-- #.. #..',
  G: 'rn7 #.. #]# #.# LuJ',
  H: '#.# #.# #-# #.# #.#',
  I: '# # # # #',
  J: '..# ..# ..# ..# LuJ',
  K: '#.# #ac ##. #db #.# 1:#.# 4:#.#',
  L: '#.. #.. #.. #.. #__',
  M: '#b.a# #duc# #.v.# #...# #...# 3:#...# 4:#...#',
  N: '#..# #b.# #db# #.d# #..# 1:#..# 4:#..#',
  O: 'rn7 #.# #.# #.# LuJ',
  P: '#n7 #.# #uJ #.. #..',
  Q: 'rn7. #.#. #.#. #.#. Lu#_',
  R: '#n7 #.# #uJ #db #.# 1:#.# 4:#.#',
  S: 'rn7 #.. L#7 ..# LuJ',
  T: '^#^ .#. .#. .#. .#.',
  U: '#.# #.# #.# #.# LuJ',
  V: '#.# #.# #.# #.# d#c',
  W: '#...# #...# #.m.# #anb# #c.d# 1:#...# 2:#...#',
  X: '#.# d#c .#. a#b #.# 1:#.# 4:#.#',
  Y: '#.# #.# d#c .#. .#.',
  Z: '^^# .ac ac. #.. #__ 1:..#',
  0: 'rn7 #.# #.# #.# LuJ',
  1: 'a# .# .# .# .#',
  2: 'rn7 ..# .ac ac. #__ 1:..# 4:#..',
  3: 'rn7 ..# .-( ..# LuJ',
  4: '#.# #.# L## ..# ..#',
  5: '#^^ #.. ##7 ..# LuJ',
  6: 'rn7 #.. #n7 #.# LuJ',
  7: '^^# ..# .ac .#. .#.',
  8: 'rn7 #.# )-( #.# LuJ',
  9: 'rn7 #.# Lu# ..# LuJ',
  '.': '. . . . #', ',': '. . . . J', ':': '. # . # . 0:. 2:.', ';': '. # . # J 0:. 2:.',
  '!': '# # # . # 1:# 1:#', '?': 'rn7 ..# .rJ ... .#. 1:..# 1:..#',
  "'": 'J . . . .', '"': 'J.J ... ... ... ...',
  '-': '.. .. -- .. ..', '–': '... ... --- ... ...', '—': '.... .... ---- .... ....', _: '... ... ... ... ___',
  '+': '... .#. ### .#. ... 0:... 5:...', '=': '.. -- .. -- .. 0:.. 5:..',
  '/': '..# .ac .#. ac. #.. 1:..# 4:#..',
  '%': 'r7..# LJ.ac ..ac. .acr7 ac.LJ 0:..... 5:.....',
  '(': 'r^ #. #. #. L_', ')': '^7 .# .# .# _J', '&': 'rn7.. LuJ.. r#b.# #.d#c Lu#db 1:#.#.. 3:#.#.#',
  '×': '... b.a d#c a#b ... 0:... 5:...', '•': '.. r7 LJ .. ..', '·': '. . # . .',
};
const moduleTwins: Record<string, string> = { '’': "'", '‘': "'", '“': '"', '”': '"', '−': '-', '！': '!', '？': '?', '，': ',', '：': ':' };

/** Rows of cells, top to bottom. */
type ModuleSign = number[][];

/** One letter, `tall` cells high, or nothing when it is not in the alphabet. */
function moduleSign(ch: string, tall: number): ModuleSign | null {
  const key = moduleTwins[ch] ?? ch.toUpperCase();
  const spec = Object.prototype.hasOwnProperty.call(moduleLetters, key) ? moduleLetters[key] : '';
  if (!spec) return null;
  const parts = spec.split(' ');
  const rows = parts.slice(0, 5);
  const more = parts.slice(5).map((s) => { const k = s.indexOf(':'); return { at: Number(s.slice(0, k)), row: s.slice(k + 1) }; });
  const [up, low] = [more[0] ?? { at: 1, row: rows[1] }, more[1] ?? { at: 4, row: rows[3] }];
  const extra = Math.max(0, tall - 5);
  // The waist sits a little above the middle.
  const lower = Math.ceil(extra / 2), upper = extra - lower;
  rows.splice(low.at, 0, ...Array<string>(lower).fill(low.row));
  rows.splice(up.at, 0, ...Array<string>(upper).fill(up.row));
  return rows.map((r) => [...r].map((c) => moduleCodes[c]));
}
/** Is every character of this text in the alphabet? */
const moduleSpells = (text: string) => graphemes(text).every((ch) => /^\s$/.test(ch) || !!moduleSign(ch, 5));

/** Every element in every position, with its light sampled on a small raster. */
const MODULE_GRAIN = 6;
let moduleMasks: { cell: number; light: Uint8Array }[] | undefined;
function moduleAll() {
  if (moduleMasks) return moduleMasks;
  const cells = [0, 1];
  for (const kind of [MODULE_QUARTER, MODULE_HALF, MODULE_WEDGE, MODULE_BAR, MODULE_BELT])
    for (let turn = 0; turn < (kind === MODULE_BELT ? 2 : 4); turn++) for (const inv of [0, 1]) cells.push(moduleCell(kind, turn, inv));
  return (moduleMasks = [...new Set(cells)].map((cell) => ({
    cell,
    light: Uint8Array.from({ length: MODULE_GRAIN * MODULE_GRAIN }, (_, i) => moduleLight(cell, ((i % MODULE_GRAIN) + 0.5) / MODULE_GRAIN, (Math.floor(i / MODULE_GRAIN) + 0.5) / MODULE_GRAIN)),
  })));
}

/** The cell that comes closest to a sampled patch, and how far off it is. */
function moduleNearest(seen: Uint8Array): [cell: number, miss: number] {
  let best = 0, least = Infinity;
  for (const m of moduleAll()) {
    // Plain cells first, half discs last: a quiet edge reads better than a scalloped one.
    const kind = moduleKind(m.cell);
    let miss = kind === MODULE_VOID ? 0 : kind === MODULE_HALF ? 9 : kind === MODULE_QUARTER ? 5.5 : kind === MODULE_WEDGE ? 4 : 2;
    for (let i = 0; i < seen.length && miss < least; i++) if (seen[i] !== m.light[i]) miss++;
    if (miss < least) { least = miss; best = m.cell; }
  }
  return [best, least];
}

/** The same letter on a grid `by` times finer: every element is built again from smaller ones. */
function moduleRefine(sign: ModuleSign, by: number): ModuleSign {
  if (by < 2) return sign;
  const G = MODULE_GRAIN, seen = new Uint8Array(G * G);
  return Array.from({ length: sign.length * by }, (_, row) => Array.from({ length: sign[0].length * by }, (_, col) => {
    const cell = sign[Math.floor(row / by)][Math.floor(col / by)];
    if (cell < 2) return cell;
    let lit = 0;
    for (let i = 0; i < seen.length; i++) lit += seen[i] = moduleLight(cell, ((col % by) + ((i % G) + 0.5) / G) / by, ((row % by) + (Math.floor(i / G) + 0.5) / G) / by);
    // A corner stays round, never hollow.
    if (moduleKind(cell) === MODULE_QUARTER && !(cell & 1)) return lit > seen.length * 0.85 ? 1 : lit > seen.length * 0.15 ? cell : 0;
    return moduleNearest(seen)[0];
  }));
}

/** Any other glyph: drawn from a font and rebuilt, cell by cell, from whichever element comes closest. */
function moduleTrace(ch: string, font: string, tall: number): ModuleSign {
  const G = MODULE_GRAIN;
  const r = rasterize(ch, font, 240, 1), square = rasterize('國', font, 240, 1);
  // Chinese fills its square; everything else hangs from the same top and baseline.
  const unit = (square.height - 2) / tall, y0 = r.oy - square.oy + 1;
  let left = r.width, right = 0;
  for (let y = 0; y < r.height; y++) for (let x = 0; x < r.width; x++) if (r.data[y * r.width + x] > 127) { left = Math.min(left, x); right = Math.max(right, x); }
  if (right < left) return Array.from({ length: tall }, () => [0, 0]);
  const wide = Math.max(1, Math.ceil((right - left + 1) / unit - 0.35)), x0 = (left + right + 1 - wide * unit) / 2;
  const seen = new Uint8Array(G * G);
  let sign: ModuleSign = [], total = Infinity;
  // Strokes look best when their edges fall on the grid: try a few positions and keep the closest.
  for (const dy of [0, -0.3, 0.3]) for (const dx of [0, -0.3, 0.3]) {
    let sum = 0;
    const rows = Array.from({ length: tall }, (_, row) => Array.from({ length: wide }, (_, col) => {
      for (let i = 0; i < seen.length; i++) {
        const x = Math.floor(x0 + (col + dx + ((i % G) + 0.5) / G) * unit), y = Math.floor(y0 + (row + dy + (Math.floor(i / G) + 0.5) / G) * unit);
        seen[i] = x >= 0 && y >= 0 && x < r.width && y < r.height && r.data[y * r.width + x] > 127 ? 1 : 0;
      }
      const [best, least] = moduleNearest(seen);
      sum += least;
      return best;
    }));
    if (sum < total) { total = sum; sign = rows; }
  }
  return sign;
}

type ModuleSet = 'all' | 'round' | 'cut' | 'square';
/** The same letter with other corners: cut instead of round, or square. */
function moduleDress(cell: number, set: ModuleSet): number {
  const kind = moduleKind(cell), turn = moduleTurn(cell), inv = cell & 1;
  if (set === 'cut') {
    if (kind === MODULE_QUARTER) return moduleCell(MODULE_WEDGE, turn, inv);
    if (kind === MODULE_HALF) return inv ? moduleCell(MODULE_BAR, turn + 2) : moduleCell(MODULE_BAR, turn);
  }
  if (set === 'square') {
    if (kind === MODULE_QUARTER) return moduleCell(MODULE_VOID, 0, !inv);
    if (kind === MODULE_HALF) return inv ? moduleCell(MODULE_BAR, turn + 2) : moduleCell(MODULE_BAR, turn);
  }
  return cell;
}

/* ========================================================================== pieces/module/plan */

type ModuleOrder = 'diagonal' | 'across' | 'centre' | 'rows';
interface ModuleWish {
  text: string; set: ModuleSet; mix: number; cols: number; tall: number; order: ModuleOrder;
  font: string; bpm: number; bounce: number; cool: number; seed: number;
}
/** How many steps the staggered tracks are drawn with. The grid may have any number of cells. */
const MODULE_STEPS = 12;
const MODULE_LANES = 6;
const MODULE_TRY_STEPS = 4;
/** Cells of pattern a strip keeps beyond the stage before its solid bar begins. */
const MODULE_LEAD = 3;

/** The grid on this stage and everything that will ever be in it. */
interface ModulePlan {
  /** Side of a cell and the top left corner of cell 0, 0, in px. The outer cells may be cut by the edge of the stage. */
  cell: number; x: number; y: number;
  cols: number; rows: number;
  word: Uint8Array;
  /** The one cell that comes last, or -1. */
  last: number;
  /** Cells that try another turn while the word stands: when, and which way first. */
  tries: { cell: number; unit: number; way: number; keeps: boolean }[];
  /** For every row: when it moves first (0 or 1, -1 = stays), how far, then how far it runs for the word, and its turn. */
  shunts: { unit: number; by: number }[];
  slides: { unit: number; by: number }[];
  /** For every column: how it leaves the word. */
  drops: { unit: number; by: number }[];
  element: (i: number) => number;
}

const moduleTraces = new Map<string, ModuleSign>();
const moduleForget = () => moduleTraces.clear();
const moduleTraced = (ch: string, font: string, tall: number) => {
  const key = `${tall} ${font} ${ch}`;
  let sign = moduleTraces.get(key);
  if (!sign) { if (moduleTraces.size > 300) moduleTraces.clear(); moduleTraces.set(key, (sign = moduleTrace(ch, font, tall))); }
  return sign;
};

/** Break the text into lines and choose the largest cell at which all of it is on the stage. */
function moduleSet(o: ModuleWish, W: number, H: number) {
  const plain = moduleSpells(o.text);
  const base = plain ? 5 : 18, gap = plain ? 1 : 2, side = plain ? 1 : 2, head = plain ? 0.8 : 1.6;
  const blank = plain ? 1 : 4;
  const sign = (ch: string, tall: number) => (/^\s$/.test(ch) ? null : plain ? moduleSign(ch, tall) : moduleTraced(ch, o.font, tall));
  const wide = (ch: string) => { const s = sign(ch, base); return s ? s[0].length : blank; };
  const measure = (line: string[]) => line.reduce((w, ch, k) => w + wide(ch) + (k ? 1 : 0), 0);
  /** May a word break before character n? Chinese nearly anywhere, a Latin word only when it stands alone. */
  const parts = (line: string[], n: number) => (plain ? lone : isCjk(line[n - 1]) || isCjk(line[n])) && !/[、。，．・：；？！）」』】》〉…—,.!?:;)]/.test(line[n]) && !/[（「『【《〈(]/.test(line[n - 1]);
  const paras = o.text.split('\n').map((p) => p.trim()).filter(Boolean).map((p) => p.split(/\s+/).map(graphemes));
  const lone = paras.length === 1 && paras[0].length === 1;
  const size = (lines: string[][]) => {
    const w = Math.max(5, ...lines.map(measure)), n = Math.max(1, lines.length);
    return { w, n, cell: Math.min(W / (w + side * 2), H / (n * base + (n - 1) * gap + head * 2)) };
  };
  /** Greedy lines no wider than `max` cells. */
  const wrap = (max: number, split: boolean) => paras.flatMap((words) => {
    const lines: string[][] = [];
    let line: string[] = [];
    for (const word of words) {
      const next = line.length ? [...line, ' ', ...word] : word;
      if (measure(next) <= max) { line = next; continue; }
      if (line.length) lines.push(line);
      line = word;
      if (split) while (measure(line) > max && line.length > 1) {
        let n = line.length - 1;
        while (n > 0 && (measure(line.slice(0, n)) > max || !parts(line, n))) n--;
        if (!n) break;
        lines.push(line.slice(0, n));
        line = line.slice(n);
      }
    }
    if (line.length) lines.push(line);
    return lines;
  });
  let lines = wrap(1e9, false), best = size(lines);
  const whole = best.w;
  for (let max = whole - 1; max >= 5; max--) for (const split of [false, true]) {
    // A word is only taken apart when that makes it a good deal larger, and never down to a single letter.
    const tried = wrap(max, split);
    if (split && plain && tried.some((l, k) => k > 0 && l.length < 2)) continue;
    const s = size(tried), broken = split && tried.length > wrap(max, false).length;
    if (s.cell > best.cell * (broken && plain ? 1.45 : 1.04)) { lines = tried; best = s; }
  }
  let cell = best.cell;
  if (o.cols > 0) cell = Math.min(cell, W / o.cols);
  // On a grid twice or three times as fine the letters keep their size and are built from more cells.
  const by = plain ? Math.max(1, Math.floor(best.cell / cell + 0.02)) : 1, unit = cell * by;
  const free = H / unit - head * 2 - (best.n - 1) * gap;
  const most = plain ? 8 : Math.round(18 * clamp(best.cell / cell, 1, 1.6));
  const tall = clamp(o.tall && plain ? o.tall : most, base, Math.max(base, Math.floor(free / best.n + 1e-6)));
  const letters = lines.map((l) => l.map((ch) => { const s = sign(ch, tall); return s && moduleRefine(s.map((r) => r.map((v) => moduleDress(v, o.set))), by); }));
  return { letters, cell, tall: tall * by, gap: gap * by, blank: blank * by, space: by };
}

/** Which element lives in which column: long runs of one, broken by short runs of the others. */
function moduleElements(o: ModuleWish, cols: number): (i: number) => number {
  const lead = { all: MODULE_QUARTER, round: MODULE_QUARTER, cut: MODULE_WEDGE, square: MODULE_BAR }[o.set];
  const others = { all: [MODULE_WEDGE, MODULE_BAR, MODULE_HALF], round: [MODULE_HALF], cut: [MODULE_BAR, MODULE_VOID], square: [MODULE_VOID] }[o.set];
  const next = stream(o.seed + 10), unit = 2 * Math.max(1, Math.round(cols / 36));
  const run: number[] = [];
  for (let k = 0; run.length < cols * 6 + 24; k++) {
    const long = unit * Math.max(1, Math.round((cols < 14 ? 2 - (k % 2) : 3 - (k % 3)) * (1.5 - o.mix))), short = unit * Math.round(o.mix * (k % 2 || cols < 14 ? 2 : 4) * (0.8 + 0.4 * next()));
    for (let i = 0; i < long; i++) run.push(lead);
    for (let i = 0; i < short; i++) run.push(others[k % others.length]);
  }
  return (i) => run[((i % run.length) + run.length) % run.length];
}

/** Where in the word (0..1 across, 0..1 down) and when, in steps of the track: two close together, a rest, one alone. */
const MODULE_TRIES = [{ x: 0.4, y: 0.95, unit: 0 }, { x: 0.93, y: 0.05, unit: 1.4 }, { x: 0.05, y: 0.3, unit: 3.4 }];
/** Corners that show when they are turned the wrong way, far from each other. Fine grids send several at once. */
function moduleTries(word: Uint8Array, cols: number, box: { left: number; top: number; w: number; h: number }, last: number) {
  const free = Array.from(word.keys()).filter((k) => word[k] && !(word[k] & 1) && moduleKind(word[k]) !== MODULE_BELT && k !== last);
  const crew = Math.max(1, Math.min(9, Math.round(word.reduce((n, v) => n + (v ? 1 : 0), 0) / 50))), taken: number[] = last < 0 ? [] : [last];
  const place = (k: number) => [(k % cols - box.left + 0.5) / box.w, (Math.floor(k / cols) - box.top + 0.5) / box.h];
  const out: ModulePlan['tries'] = [];
  for (let n = 0; n < crew; n++) for (const aim of MODULE_TRIES) {
    const x = (aim.x + n * 0.382) % 1, y = (aim.y + n * 0.618) % 1;
    let best = -1, least = 1e9;
    for (const k of free) {
      const [u, v] = place(k);
      if (taken.some((q) => Math.abs(q % cols - k % cols) < 2 && Math.abs(Math.floor(q / cols) - Math.floor(k / cols)) < 2)) continue;
      const off = Math.abs(u - x) + Math.abs(v - y) * 0.5 + (moduleKind(word[k]) === MODULE_BAR ? 0.12 : 0);
      if (off < least) { least = off; best = k; }
    }
    if (best < 0) break;
    taken.push(best);
    out.push({ cell: best, unit: aim.unit + (n / crew) * 0.4, way: (out.length + n) % 2 ? -1 : 1, keeps: aim === MODULE_TRIES[MODULE_TRIES.length - 1] });
  }
  return out;
}

function planModule(o: ModuleWish, W: number, H: number): ModulePlan {
  const { letters: lines, cell, tall, gap, blank, space } = moduleSet(o, W, H);
  const widths = lines.map((l) => l.reduce((w, s, k) => w + (s ? s[0].length : blank) + (k ? space : 0), 0));
  const w = Math.max(1, ...widths), h = Math.max(1, lines.length * tall + (lines.length - 1) * gap);
  // The word is exactly in the middle; the grid goes on from it to the edges and beyond.
  const left = Math.ceil((W / cell - w) / 2 - 0.02), top = Math.ceil((H / cell - h) / 2 - 0.02);
  const cols = Math.max(1, w + left * 2), rows = Math.max(1, h + top * 2);
  const word = new Uint8Array(cols * rows);
  lines.forEach((line, k) => {
    let c = left + ((w - widths[k]) >> 1);
    if (lines.length > 1) c = left; // several lines share a left edge
    for (const s of line) {
      s?.forEach((row, r) => row.forEach((v, i) => { word[(top + k * (tall + gap) + r) * cols + c + i] = v; }));
      c += (s ? s[0].length : blank) + space;
    }
  });

  // Last comes a cell that shows it is turned the wrong way, two thirds into the word.
  let last = -1, least = 1e9;
  word.forEach((v, k) => {
    if (!v) return;
    const c = k % cols - left, r = Math.floor(k / cols) - top;
    const off = Math.abs(c / w - 0.68) + Math.abs(r / h - 0.12) * 0.6 + (moduleKind(v) === MODULE_VOID ? 3 : v & 1 ? 1.5 : 0);
    if (off < least) { least = off; last = k; }
  });

  const tries = moduleTries(word, cols, { left, top, w, h }, last);

  const pick = (r: number, salt: number) => hash(r, o.seed, salt);
  const solo = Math.floor(rows / 2) | 1;
  const lane = (k: number, n: number) => (n > 1 ? (k / (n - 1)) * (MODULE_LANES - 1) : 0);
  const order = Array.from({ length: rows }, (_, r) => r).sort((a, b) => Math.abs(a - rows * 0.42) - Math.abs(b - rows * 0.42));
  return {
    cell, x: (W - cols * cell) / 2, y: (H - rows * cell) / 2, cols, rows, word, last, tries,
    shunts: Array.from({ length: rows }, (_, r) => (r % 2 ? { unit: r === solo ? 0 : 1, by: 1 } : { unit: -1, by: 0 })),
    slides: Array.from({ length: rows }, (_, r) => ({ unit: lane(order.indexOf(r), rows), by: (r % 2 ? 1 : -1) * (cols + MODULE_LEAD + Math.ceil(cols * (0.75 - 0.3 * order.indexOf(r) / rows + 0.08 * pick(r, 1)))) })),
    drops: Array.from({ length: cols }, (_, c) => ({ unit: lane(c, cols) * 0.72 + pick(c, 2) * 1.4, by: (c % 2 ? 1 : -1) * (rows + 1 + Math.floor(pick(c, 4) * 3)) })),
    element: moduleElements(o, cols),
  };
}

const moduleMod = (a: number, n: number) => ((a % n) + n) % n;
/**
 * The pattern: one rule, told in different elements. i counts along a row's own strip.
 * 0 arches, 2 the same after its turn; 3 diagonal bands, where a cell may have to flip as well.
 */
function modulePattern(p: ModulePlan, pose: 0 | 2 | 3, i: number, r: number): number {
  const kind = p.element(i);
  if (pose === 3) {
    const at = i + (p.shunts[r]?.by ?? 0) + r;
    return moduleCell(kind, moduleMod(at, 2) ? 1 : 3, moduleMod(Math.floor(at / 2), 2));
  }
  const arch = moduleCell(kind, moduleMod(i, 2) ? 0 : 3, kind ? moduleMod(r, 2) : moduleMod(i + r, 2));
  return pose ? moduleTurned(arch, moduleSpin(r)) : arch;
}
/** Neighbouring rows turn against each other, like wheels in mesh. */
const moduleSpin = (r: number) => (moduleMod(r, 2) ? 1 : -1);

/** When the wave reaches a cell, 0..MODULE_STEPS - 1. The second wave comes from the other side. */
function moduleStep(p: ModulePlan, order: ModuleOrder, wave: 0 | 1, c: number, r: number): number {
  const x = clamp((c + 0.5) / p.cols), y = clamp((r + 0.5) / p.rows), a = p.cols / (p.cols + p.rows);
  let d = order === 'diagonal' ? x * a + (wave ? 1 - y : y) * (1 - a)
    : order === 'across' ? x
      : order === 'rows' ? y
        : Math.hypot((x - 0.5) * a, (y - 0.5) * (1 - a)) * 2 / Math.hypot(a, 1 - a);
  // The front gathers, rushes across the middle and leaves the far corner for last.
  d = clamp(wave ? 1 - d : d);
  return (d * 0.35 + (0.5 - Math.sin(Math.asin(1 - 2 * d) / 3)) * 0.65) * (MODULE_STEPS - 1);
}

function scoreModule(o: Pick<ModuleWish, 'bpm' | 'bounce' | 'cool'>): Score {
  const b = 60 / o.bpm, k = o.bounce, T = (n: number) => Math.round(n * b * 1000) / 1000;
  const lock = 9.75 + 0.5;
  const out = 15;
  const gone = T(out + 2.75) + 0.05;
  return {
    tracks: {
      shunt: {
        label: '推一格', unit: '格', count: 2, each: T(0.75),
        keys: [{ t: T(0.8), v: 0, e: [0.4, 0, 0.3, 1] }, { t: T(1.2), v: -0.3 * k, e: [0.62, 0, 0.24, 1] }, { t: T(1.62), v: 1 + 0.28 * k, e: [0.4, 0, 0.3, 1] }, { t: T(1.9), v: 1 }],
      },
      turn: {
        label: '轉向', unit: '×90°', count: MODULE_STEPS, each: T(1.95 / (MODULE_STEPS - 1)),
        keys: [{ t: T(2.85), v: 0, e: [0.62, 0, 0.3, 1] }, { t: T(3.22), v: 1 + 0.13 * k, e: [0.4, 0, 0.3, 1] }, { t: T(3.38), v: 1 }],
      },
      flip: {
        label: '翻面', count: MODULE_STEPS, each: T(1.4 / (MODULE_STEPS - 1)),
        keys: [{ t: T(5.6), v: 0, e: [0.5, 0, 0.55, 1] }, { t: T(6.05), v: 1 }],
      },
      slide: {
        label: '成字', count: MODULE_LANES, each: T(0.075),
        // Wound back by half a cell, neighbouring rows fit together again: a new pattern for the length of a breath.
        keys: [{ t: T(8.4), v: 0, e: [0.4, 0, 0.2, 1] }, { t: T(8.7), v: -k, e: 'linear' }, { t: T(9), v: -k, e: [0.55, 0, 0.56, 0.9] }, { t: T(9.75), v: 1, e: [0.1, 0.8, 0.5, 1] }, { t: T(9.87), v: 1 + 0.7 * k, e: [0.45, 0, 0.3, 1] }, { t: T(10.15), v: 1 }],
      },
      last: {
        label: '最後一格', unit: '×90°', count: 1,
        keys: [
          { t: T(lock + 0.75), v: -1, e: [0.5, 0, 0.2, 1] }, { t: T(lock + 1.05), v: 0.25 * k, e: [0.4, 0, 0.3, 1] }, { t: T(lock + 1.3), v: 0 },
        ],
      },
      try: {
        label: '試轉', unit: '×90°', count: MODULE_TRY_STEPS, each: T(0.5),
        keys: [
          { t: T(12), v: 0, e: [0.5, 0, 0.2, 1] }, { t: T(12.28), v: 1 + 0.2 * k, e: [0.4, 0, 0.3, 1] }, { t: T(12.42), v: 1, e: 'linear' },
          { t: T(12.7), v: 1, e: [0.5, 0, 0.2, 1] }, { t: T(12.96), v: -0.16 * k, e: [0.4, 0, 0.3, 1] }, { t: T(13.1), v: 0 },
        ],
      },
      drop: {
        label: '讀欄', count: MODULE_LANES, each: T(0.13),
        keys: [{ t: T(out), v: 0, e: [0.4, 0, 0.2, 1] }, { t: T(out + 0.34), v: -k, e: 'linear' }, { t: T(out + 0.52), v: -k, e: [0.55, 0, 0.56, 0.9] }, { t: T(out + 1.6), v: 1, e: [0.1, 0.8, 0.5, 1] }, { t: T(out + 1.7), v: 1 + 0.6 * k, e: [0.45, 0, 0.3, 1] }, { t: T(out + 1.95), v: 1 }],
      },
    },
    hold: T(lock + 1.7),
    end: Math.max(gone, T(out + 1.95 + 0.13 * (MODULE_LANES - 1)) + o.cool + 0.02),
    marks: [{ t: T(1.62), label: '推' }, { t: T(9.75 + 0.5), label: '到齊' }, { t: T(lock + 1.05), label: '轉正' }, { t: T(out + 0.34), label: '錯位' }],
  };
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

/* ========================================================================== pieces/module/hand */

const MODULE_LANE_REST = 0, MODULE_LANE_HELD = 1, MODULE_LANE_FREE = 2, MODULE_LANE_CLICK = 3, MODULE_LANE_HOME = 4;
interface ModuleTap { c: number; r: number; t: number }
/** Rows or columns pushed away from where the score has them. Only one of the two at a time: they share the cells. */
interface ModuleHands {
  down: boolean;
  /** 0 not decided yet, 1 rows, 2 columns. */
  grip: number; lane: number; from: number;
  px: number; py: number;
  axis: 1 | 2;
  off: Float64Array; vel: Float64Array; mode: Uint8Array;
  /** Per lane: when its present mode began, where it was then, when it last moved and which way. */
  since: Float64Array; start: Float64Array; moved: Float64Array; way: Float64Array;
  taps: ModuleTap[];
}
interface ModuleRoom {
  cols: number; rows: number;
  /** Stage size and origin in cells. */
  wide: number; high: number; x: number; y: number;
  /** Cells per second and pixels, for telling a tap from a push. */
  px: number;
  bounce: number;
  /** The word is in: a lane is a closed ring now. */
  ring: (t: number) => boolean;
}
const MODULE_DT = 1 / 240;
const MODULE_LINGER = 0.65; // a lane that was pushed stays for this long
const MODULE_RETURN = 0.46;

const moduleReach = 3.4;
const moduleTurnEase = (k: number): Ease => [0.5, -0.5 * k, 0.24, 1 + 0.75 * k];
/** Quarter turns a tap gives to a cell this far away, t seconds later: out as a ring, back from the rim. */
function moduleRipple(far: number, t: number, k: number): number {
  if (far > moduleReach) return 0;
  const a = (t - far * 0.06) / 0.26, b = (t - 0.95 - (moduleReach - far) * 0.06) / 0.3;
  return ease(moduleTurnEase(k), a) - ease(moduleTurnEase(k), b);
}
const MODULE_TAP = 1.6; // seconds until everything is back

function moduleHands(room: ModuleRoom): SimSpec<ModuleHands> {
  const n = Math.max(room.cols, room.rows), dt = MODULE_DT;
  const arr = (v = 0) => new Float64Array(n).fill(v);
  const enter = (s: ModuleHands, i: number, mode: number, t: number) => { s.mode[i] = mode; s.since[i] = t; s.start[i] = s.off[i]; };
  return {
    dt, every: 60,
    init: () => ({ down: false, grip: 0, lane: 0, from: 0, px: 0, py: 0, axis: 1, off: arr(), vel: arr(), mode: new Uint8Array(n), since: arr(), start: arr(), moved: arr(-9), way: arr(1), taps: [] }),
    clone: (s) => ({ ...s, off: s.off.slice(), vel: s.vel.slice(), mode: s.mode.slice(), since: s.since.slice(), start: s.start.slice(), moved: s.moved.slice(), way: s.way.slice(), taps: s.taps.slice() }),
    advance(s, t, input: InputTrack) {
      const q = input.at(t), x = q.x * room.wide - room.x, y = q.y * room.high - room.y;
      if (q.down && !s.down) { s.px = x; s.py = y; s.grip = 0; }
      if (q.down && !s.grip) {
        const dx = Math.abs(x - s.px), dy = Math.abs(y - s.py);
        if (Math.max(dx, dy) * room.px > 5) {
          const axis = dx >= dy ? 1 : 2;
          s.grip = axis;
          if (axis !== s.axis) { s.off.fill(0); s.vel.fill(0); s.mode.fill(0); s.moved.fill(-9); s.axis = axis; }
          s.lane = Math.max(0, Math.min((axis === 1 ? room.rows : room.cols) - 1, Math.floor(axis === 1 ? s.py : s.px)));
          s.from = s.off[s.lane];
          enter(s, s.lane, MODULE_LANE_HELD, t);
        }
      }
      if (!q.down && s.down) {
        if (!s.grip) {
          const c = Math.floor(s.px), r = Math.floor(s.py);
          if (c >= 0 && r >= 0 && c < room.cols && r < room.rows) s.taps = [...s.taps.filter((p) => t - p.t < MODULE_TAP), { c, r, t }].slice(-6);
        } else {
          enter(s, s.lane, MODULE_LANE_FREE, t);
          s.vel[s.lane] = Math.max(-70, Math.min(70, s.vel[s.lane]));
        }
        s.grip = 0;
      }
      s.down = q.down;
      const k = room.bounce, size = s.axis === 1 ? room.cols : room.rows;
      for (let i = 0; i < n; i++) {
        const mode = s.mode[i];
        if (!mode) continue;
        const was = s.off[i];
        if (mode === MODULE_LANE_HELD) {
          s.off[i] = s.from + (s.axis === 1 ? x - s.px : y - s.py);
          s.vel[i] += ((s.off[i] - was) / dt - s.vel[i]) * 0.09; // what the hand was doing over the last few hundredths
        } else if (mode === MODULE_LANE_FREE) {
          s.vel[i] *= Math.exp(-dt * 2.6);
          s.off[i] += s.vel[i] * dt;
          if (Math.abs(s.vel[i]) < 4.5) { enter(s, i, MODULE_LANE_CLICK, t); s.start[i] = Math.round(s.off[i] + s.vel[i] * 0.09); }
        } else if (mode === MODULE_LANE_CLICK) {
          s.vel[i] += ((s.start[i] - s.off[i]) * 900 - s.vel[i] * 60 * (1 - 0.62 * k)) * dt;
          s.off[i] += s.vel[i] * dt;
          if (Math.abs(s.vel[i]) < 0.04 && Math.abs(s.off[i] - s.start[i]) < 0.004) { s.off[i] = s.start[i]; s.vel[i] = 0; }
          if (t - s.since[i] > MODULE_LINGER) {
            // Round the ring the shorter way.
            s.off[i] = room.ring(t) ? s.start[i] - Math.round(s.start[i] / size) * size : s.start[i];
            enter(s, i, s.off[i] ? MODULE_LANE_HOME : MODULE_LANE_REST, t);
            continue;
          }
        } else {
          const p = (t + dt - s.since[i]) / MODULE_RETURN, far = Math.abs(s.start[i]);
          const over = 0.45 * k / Math.max(1, far);
          s.off[i] = s.start[i] * (1 - ease([0.62, -over * 1.4, 0.2, 1 + over * 2], p));
          if (p >= 1) { s.off[i] = 0; s.vel[i] = 0; enter(s, i, MODULE_LANE_REST, t); }
        }
        const step = s.off[i] - was;
        if (mode === MODULE_LANE_HELD || Math.abs(step) > 1e-4) { s.moved[i] = t; if (step) s.way[i] = Math.sign(step); }
        if (mode === MODULE_LANE_HOME) s.vel[i] = step / dt;
      }
    },
  };
}

/* =============================================================================== pieces/module */

/**
 * Module: one square grid from edge to edge, a handful of elements, and only three moves: a quarter turn, a push
 * along the row, a flip. They make a pattern, then a word.
 *
 * Nothing is ever swapped behind the scenes. Every row is a strip that carries the pattern, a solid bar and, further
 * along, its slice of the word; every column is another one that carries the word and the opening pattern. shape.ts draws the
 * elements, alphabet.ts builds letters from them, plan.ts lays out the strips and the timing.
 */
const params = {
  text: text('SORT', '文字', { max: 30, multiline: true, hint: 'A–Z、0–9 與標點用內建字母；其他字自動換成細格' }),
  set: pick('all', '元素', { all: '全部', round: '圓', cut: '斜', square: '方' }, { hint: '圖案用哪些形狀，字母的轉角也跟著換' }),
  mix: num(0.5, '混合', { min: 0, max: 1, hint: '主要元素以外的形狀佔多寬' }),
  cols: num(0, '橫向格數', { min: 0, max: 48, step: 1, unit: '格', hint: '0 = 依文字排到最大；加到兩倍以上，字用更細的格子重拼' }),
  tall: num(0, '字高', { min: 0, max: 9, step: 1, unit: '格', hint: '0 = 依畫面撐到最高，最低 5 格' }),
  order: pick('diagonal', '波的走向', { diagonal: '斜向', across: '橫向', centre: '由中央', rows: '由上而下' }, { hint: '轉向從哪裡開始傳，翻面從另一頭回來' }),
  bpm: num(132, '節拍', { min: 70, max: 200, step: 1, unit: 'BPM', hint: '每一步都落在拍點上' }),
  bounce: num(0.5, '重量', { min: 0, max: 1, hint: '起步前往後坐多少、到位時衝過頭多少' }),
  cool: num(0.22, '餘溫', { min: 0, max: 0.8, step: 0.02, unit: '秒', hint: '停下來以後紅色多久才退' }),
  font: font('700 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '細格字體', { hint: '內建字母沒有的字，照這個字體用元素拼出來' }),
  paper: color('#0a0a0a', '底色', { clear: true }),
  ink: color('#f4f4f2', '圖形顏色'),
  hot: color('#f0240a', '移動色', { hint: '只給正在動的格子' }),
};
type Options = Values<typeof params> & CommonOptions;

const MODULE_SHUTTER = 1 / 75;
/**
 * How far a strip smears. True to the shutter while the shapes can still be told apart; beyond half a cell it grows
 * fast, so that a strip is either a row of shapes or a bar, and never a bar with splinters in it.
 */
const moduleSmear = (d: number) => { const a = Math.abs(d); return Math.sign(d) * Math.min(5, a + 8 * Math.max(0, a - 0.5) ** 2); };

/** Where a staggered unit stands: before 0 it has not started, 0 it moves, up to 1 it cools, after that it is done. */
const moduleHeat = (score: Score, id: string, t: number, unit: number, cool: number) => {
  const track = score.tracks[id], keys = track.keys, local = t - (track.each ?? 0) * unit;
  if (!keys.length || local < keys[0].t) return -1;
  const rest = local - keys[keys.length - 1].t;
  return rest < 0 ? 0 : cool > 0 ? Math.min(2, Math.max(1e-6, rest / cool)) : 2;
};
/** A travel track runs from 0 to 1; what lies outside is counted in cells, so a long way and a short one bounce alike. */
const moduleTravel = (v: number, by: number) => Math.sign(by) * (Math.abs(by) * clamp(v) + Math.min(0, v) + Math.max(0, v - 1));

/** A cell caught in the act. */
interface ModuleAct { cell: number; c: number; r: number; angle: number }

function mount(host: Host<Values<typeof params>>): Renderer {
  const canvas = host.canvas();
  const ctx = canvas.getContext('2d')!;
  const pen = new ModulePen(ctx);
  let plan!: ModulePlan;
  let sim: Sim<ModuleHands> | null = null;
  let turns = new Float32Array(0), flips = new Float32Array(0); // when each wave gets to each cell
  let stale = true;
  const acts: ModuleAct[] = [], embers: ModuleAct[] = [], cards: { from: number; to: number; c: number; r: number; p: number }[] = [];

  const fit = () => {
    plan = planModule(host.opts, host.width, host.height);
    const { cols, rows } = plan, n = cols * rows, order = host.opts.order;
    turns = Float32Array.from({ length: n }, (_, k) => moduleStep(plan, order, 0, k % cols, Math.floor(k / cols)));
    flips = Float32Array.from({ length: n }, (_, k) => moduleStep(plan, order, 1, k % cols, Math.floor(k / cols)));
    sim = null;
  };
  const wordIn = (t: number) => t >= host.score.tracks.slide.keys.slice(-1)[0].t + (host.score.tracks.slide.each ?? 0) * (MODULE_LANES - 1);
  const hands = () => new Sim(moduleHands({
    cols: plan.cols, rows: plan.rows, wide: host.width / plan.cell, high: host.height / plan.cell, x: plan.x / plan.cell, y: plan.y / plan.cell,
    px: plan.cell, bounce: host.opts.bounce, ring: (t) => wordIn(Math.min(t, host.score.hold)),
  }), host.input);

  return {
    layout(changed) {
      const o = host.opts;
      if (changed.has('font')) moduleForget(); // letters may have been read from a stand-in
      host.needFont(o.font, `${o.text}國`);
      if (['*', 'size', 'text', 'set', 'mix', 'cols', 'tall', 'order', 'font', 'seed'].some((k) => changed.has(k))) stale = true;
      sim = null;
      return MODULE_STEPS;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock }) {
      if (stale) { fit(); stale = false; }
      const { opts: o, score, width: W } = host;
      const { cols, rows, word, last, tries, shunts, slides, drops } = plan;
      const s = canvas.width / W, size = plan.cell * s, clear = o.paper === 'transparent';
      const { cool } = o;
      pen.fine = moduleFine(size);

      // Grid lines lie on whole pixels; in between, positions run on smoothly from one line to the next.
      const line = (origin: number, u: number) => {
        const i = Math.floor(u), f = u - i, a = Math.round((origin + i * plan.cell) * s);
        return f < 1e-7 ? a : a + (Math.round((origin + (i + 1) * plan.cell) * s) - a) * f;
      };
      const X = (u: number) => line(plan.x, u), Y = (u: number) => line(plan.y, u);
      const wash = (x: number, y: number, w: number, h: number) => {
        if (clear) ctx.clearRect(x, y, w, h);
        else { ctx.fillStyle = o.paper; ctx.fillRect(x, y, w, h); }
      };
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      wash(0, 0, canvas.width, canvas.height);

      /* ---- what is where ---- */
      const hand = host.input.touches.length ? (sim ??= hands()).at(clock) : null;
      const drop = score.tracks.drop, reading = t >= drop.keys[0].t + Math.min(0, (drop.each ?? 0) * (MODULE_LANES - 1));
      const set = wordIn(t);
      const late = at(score, 'last', t);
      /**
       * The word stands, but one cell at a time tries another turn. Colour is handed on with the turn: the cell that
       * came last keeps it until the next one starts, the last to try keeps it until the columns leave.
       */
      const taken = tries.length > 0 && moduleHeat(score, 'try', t, tries[0].unit, 0) >= 0;
      const lone = (k: number) => {
        if (k === last) return taken ? null : { angle: late };
        const own = tries.find((u) => u.cell === k);
        if (!own) return null;
        const heat = moduleHeat(score, 'try', t, own.unit, cool);
        return heat < 0 || (heat >= 1 && !own.keeps) ? null : { angle: at(score, 'try', t, own.unit) * own.way };
      };
      const wordAt = (k: number) => { const own = lone(k); return own ? moduleTurned(word[k], Math.round(own.angle)) : word[k]; };

      /** Cell i on the strip of row r. Fills in what a turning or flipping cell is doing, if asked. */
      const act = { heat: -1, angle: 0, flip: -1, from: 0 };
      const rowCell = (i: number, r: number, full: boolean): number => {
        act.heat = act.flip = -1;
        act.angle = 0;
        const far = shunts[r].by + slides[r].by, c = i + far;
        const side = Math.sign(slides[r].by) * -c; // how far beyond the word, seen from the pattern
        if (set || side > -cols && (c >= 0 && c < cols || side > 0)) return wordAt(r * cols + (((c % cols) + cols) % cols));
        // Between the pattern and the word the strip is one solid bar.
        const out = slides[r].by > 0 ? -i : i - cols + 1;
        if (out > MODULE_LEAD && moduleHeat(score, 'slide', t, slides[r].unit, 0) >= 0) return 1;
        const here = clamp(i + shunts[r].by, 0, cols - 1), k = r * cols + here;
        const flipping = moduleHeat(score, 'flip', t, flips[k], 0);
        if (flipping >= 0) {
          const to = modulePattern(plan, 3, i, r);
          if (flipping >= 1 || !full) return to;
          const from = modulePattern(plan, 2, i, r);
          if (from !== to) { act.flip = clamp(at(score, 'flip', t, flips[k])); act.from = from; }
          return to;
        }
        const turning = moduleHeat(score, 'turn', t, turns[k], cool / 2);
        if (turning < 0) return modulePattern(plan, 0, i, r);
        const to = modulePattern(plan, 2, i, r);
        if (turning < 1) { act.heat = turning; act.angle = (at(score, 'turn', t, turns[k]) - 1) * moduleSpin(r); }
        return to;
      };
      const rowAt = (r: number, q: number) => {
        const { unit, by } = shunts[r];
        return (unit < 0 ? 0 : by * at(score, 'shunt', q, unit)) + moduleTravel(at(score, 'slide', q, slides[r].unit), slides[r].by);
      };
      /** Cell i on the strip of column c: the word, and as far away as the column travels, the opening pattern. */
      const colCell = (i: number, c: number): number => {
        if (i >= 0 && i < rows) return wordAt(i * cols + c);
        const r = i + drops[c].by;
        return r >= 0 && r < rows ? modulePattern(plan, 0, c, r) : 0;
      };
      const colAt = (c: number, q: number) => moduleTravel(at(score, 'drop', q, drops[c].unit), drops[c].by);

      /** One strip into the current path, off by some cells, smeared by d. */
      const strip = (across: boolean, lane: number, off: number, d: number, cellAt: (i: number) => number) => {
        const n = across ? cols : rows, U = across ? X : Y;
        const a = (across ? Y : X)(lane), b = (across ? Y : X)(lane + 1);
        const far = moduleSmear(d), smear = Math.abs(d) < 0.02 ? 0 : -far * size;
        for (let i = Math.floor(-off - 1 + Math.min(0, far)), end = Math.ceil(n - off + Math.max(0, far)); i <= end; i++) {
          const cell = cellAt(i);
          if (!cell) continue;
          const p = U(i + off), q = U(i + 1 + off);
          if (across) pen.light(cell, p, a, q, b, smear, 0); else pen.light(cell, a, p, b, q, 0, smear);
        }
      };
      const ring = (i: number, n: number) => ((i % n) + n) % n;

      /* ---- strips that move or have just stopped, and all the others ---- */
      interface Lane { across: boolean; lane: number; off: number; d: number; heat: number; way: number; cellAt: (i: number) => number }
      const hot: Lane[] = [];
      /** The colour leaves a strip in the direction it came, cell by cell. Has it left place c of n? */
      const left = (c: number, n: number, heat: number, way: number) => (way > 0 ? c < heat * (n + 1) - 1 : c > n - heat * (n + 1));
      const sorted = (l: Lane, cold: boolean) => (i: number) => (left(Math.round(i + l.off), l.across ? cols : rows, l.heat, l.way) === cold ? l.cellAt(i) : 0);
      acts.length = embers.length = cards.length = 0;
      const pushed = hand && !reading ? hand : null;
      const shove = (axis: 1 | 2, i: number) => (pushed && pushed.axis === axis ? pushed.off[i] : 0);
      const shoveHeat = (axis: 1 | 2, i: number) => {
        if (!pushed || pushed.axis !== axis) return 9;
        return pushed.mode[i] === 1 ? 0 : cool > 0 ? Math.max(0, clock - pushed.moved[i] - 0.01) / cool : clock - pushed.moved[i] > 0.01 ? 9 : 0;
      };
      const settled: Lane[] = [];
      ctx.beginPath();
      if (!reading) {
        for (let r = 0; r < rows; r++) {
          const own = rowAt(r, t), h = shove(1, r), off = own + h;
          const sh = shunts[r].unit < 0 ? 9 : moduleHeat(score, 'shunt', t, shunts[r].unit, cool), sl = moduleHeat(score, 'slide', t, slides[r].unit, cool), hh = shoveHeat(1, r);
          const heat = Math.min(sh < 0 ? 9 : sh, sl < 0 ? 9 : sl, hh);
          if (heat <= 0 || h) {
            const d = off - rowAt(r, t - MODULE_SHUTTER) - h + (h && hh < 1 ? pushed!.vel[r] * MODULE_SHUTTER : 0);
            const lane: Lane = { across: true, lane: r, off, d: heat > 0 ? 0 : d, heat, way: hh < 1 ? pushed!.way[r] : Math.sign(sl >= 0 ? slides[r].by : shunts[r].by), cellAt: (i) => rowCell(i, r, false) };
            (heat < 1 ? hot : settled).push(lane);
            continue;
          }
          const whole = Math.round(off), way = hh < 1 ? pushed!.way[r] : Math.sign(sl >= 0 ? slides[r].by : shunts[r].by);
          for (let c = 0; c < cols; c++) {
            const cell = rowCell(c - whole, r, true), k = r * cols + c;
            let { angle, heat: warm } = act;
            if (act.flip >= 0) { cards.push({ from: act.from, to: cell, c, r, p: act.flip }); continue; }
            if (pushed && pushed.down && !pushed.grip && Math.floor(pushed.px) === c && Math.floor(pushed.py) === r) warm = 0; // under the finger
            const own = set ? lone(k) : null;
            if (own) { warm = 0; angle += own.angle - Math.round(own.angle); }
            if (pushed) for (const tap of pushed.taps) {
              const far = Math.hypot(tap.c - c, tap.r - r), since = clock - tap.t;
              if (far > moduleReach || since > MODULE_TAP + 1) continue;
              const v = moduleRipple(far, since, o.bounce), v0 = moduleRipple(far, since - Math.max(cool, 0.02), o.bounce);
              angle += v;
              if (Math.abs(v - v0) > 1e-3 || Math.abs(v - Math.round(v)) > 1e-3) warm = 0;
            }
            if (!cell) continue;
            if (warm >= 0 && warm < 1) {
              acts.push({ cell, c, r, angle });
              if (cell & 1 && cell >> 3) pen.light(1, X(c), Y(r), X(c + 1), Y(r + 1));
            } else if (heat < 1 && !left(c, cols, heat, way)) embers.push({ cell, c, r, angle });
            else pen.light(angle ? moduleTurned(cell, Math.round(angle)) : cell, X(c), Y(r), X(c + 1), Y(r + 1));
          }
        }
        for (const l of settled) strip(l.across, l.lane, l.off, 0, l.cellAt);
      } else {
        for (let c = 0; c < cols; c++) {
          const heat = moduleHeat(score, 'drop', t, drops[c].unit, cool), off = colAt(c, t);
          if (heat >= 0 && heat < 1) { hot.push({ across: false, lane: c, off, d: heat > 0 ? 0 : off - colAt(c, t - MODULE_SHUTTER), heat, way: Math.sign(drops[c].by), cellAt: (i) => colCell(i, c) }); continue; }
          for (let r = 0; r < rows; r++) {
            const cell = colCell(r - Math.round(off), c), own = heat < 0 ? lone(r * cols + c) : null;
            if (own) {
              acts.push({ cell, c, r, angle: own.angle - Math.round(own.angle) });
              if (cell & 1 && cell >> 3) pen.light(1, X(c), Y(r), X(c + 1), Y(r + 1));
            } else if (cell) pen.light(cell, X(c), Y(r), X(c + 1), Y(r + 1));
          }
        }
      }
      for (const l of hot) if (l.heat > 0) strip(l.across, l.lane, l.off, 0, sorted(l, true));
      ctx.fillStyle = o.ink;
      ctx.fill();

      /* A hand on the columns: they are laid over what is there. */
      if (pushed && pushed.axis === 2) for (let c = 0; c < cols; c++) {
        const heat = shoveHeat(2, c), off = pushed.off[c];
        if (!off && heat >= 1) continue;
        const l: Lane = { across: false, lane: c, off, d: heat > 0 ? 0 : pushed.vel[c] * MODULE_SHUTTER, heat, way: pushed.way[c], cellAt: (i) => { const r = ring(i, rows); return rowCell(c - Math.round(rowAt(r, t)), r, false); } };
        wash(X(c), 0, X(c + 1) - X(c), canvas.height);
        for (const list of [acts, embers]) for (let k = list.length - 1; k >= 0; k--) if (list[k].c === c) list.splice(k, 1);
        for (let k = cards.length - 1; k >= 0; k--) if (cards[k].c === c) cards.splice(k, 1);
        if (heat < 1) hot.push(l);
        if (heat > 0) { ctx.beginPath(); strip(false, c, off, 0, heat < 1 ? sorted(l, true) : l.cellAt); ctx.fillStyle = o.ink; ctx.fill(); }
      }

      ctx.fillStyle = o.hot;
      ctx.beginPath();
      for (const l of hot) strip(l.across, l.lane, l.off, l.d, l.heat > 0 ? sorted(l, false) : l.cellAt);
      for (const a of embers) pen.light(moduleTurned(a.cell, Math.round(a.angle)), X(a.c), Y(a.r), X(a.c + 1), Y(a.r + 1));
      ctx.fill();

      /* ---- single cells ---- */
      // Nearly open is open and nearly shut is shut: a card shows no slivers.
      const leaf = (k: { c: number; p: number }) => {
        const l = X(k.c), r = X(k.c + 1), open = Math.abs(Math.cos(Math.PI * k.p)), half = Math.round(((r - l) / 2) * (open > 0.74 ? 1 : open < 0.2 ? 0 : open)), mid = Math.round((l + r) / 2);
        return [Math.max(l, mid - half), Math.min(r, mid + half)] as const;
      };
      // Behind a card that turns over there is colour; the card gets narrow and comes back as its other side.
      ctx.fillStyle = o.hot;
      ctx.beginPath();
      for (const k of cards) { const [l, r] = leaf(k); if (r - l < X(k.c + 1) - X(k.c)) pen.light(1, X(k.c), Y(k.r), X(k.c + 1), Y(k.r + 1)); }
      ctx.fill();
      ctx.beginPath();
      for (const k of cards) { const [l, r] = leaf(k); if (r > l) pen.light(1, l, Y(k.r), r, Y(k.r + 1)); }
      if (clear) { ctx.globalCompositeOperation = 'destination-out'; ctx.fill(); ctx.globalCompositeOperation = 'source-over'; }
      else { ctx.fillStyle = o.paper; ctx.fill(); }
      ctx.fillStyle = o.ink;
      ctx.beginPath();
      for (const k of cards) { const [l, r] = leaf(k); if (r > l) pen.light(k.p < 0.5 ? k.from : k.to, l, Y(k.r), r, Y(k.r + 1)); }
      ctx.fill();
      ctx.fillStyle = o.hot;
      ctx.beginPath();
      for (const a of acts) {
        const x0 = X(a.c), y0 = Y(a.r), x1 = X(a.c + 1), y1 = Y(a.r + 1);
        if (Math.abs(a.angle - Math.round(a.angle)) < 1e-4) {
          const cell = moduleTurned(a.cell, Math.round(a.angle));
          pen.light(cell >> 3 ? cell & ~1 : 1, x0, y0, x1, y1);
        } else pen.turned(a.cell, (x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0 + y1 - y0) / 2, (a.angle * Math.PI) / 2);
      }
      ctx.fill();
    },
  };
}

const module = define({
  id: 'module',
  params,
  score: scoreModule,
  mount,
  poster: 1,
  ratio: 0.4,
  interactive: 'press',
  settle: 2.8,
  say: (o: Options) => o.text.replace(/\s*\n\s*/g, ' ').trim(),
});

export type ModuleOptions = NonNullable<Parameters<typeof module>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { module };
