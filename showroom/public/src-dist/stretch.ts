/**
 * 伸縮  Stretch
 * 一個字要空間，其他字就得讓；壓到只剩一條縫，筆畫還是完整的。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@900&display=swap">
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { stretch } from './stretch';
 *   const piece = stretch('#stage', { text: 'MAKE\nROOM', font: '900 "Inter Tight", sans-serif' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 stretch.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={stretch} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.6:1。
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
 * 軌道　count 第幾下、push 推擠、field 紅格、flip 翻底、heft 筆畫、creep 呼吸
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · A–Z、0–9 和 ! ? / - + 是專為伸縮畫的字，任何長寬比都成立，粗細和方圓都能調。小寫會排成大寫。
 * · 中文和其他符號讀自指定字體，拆成筆畫後再拉開；門、日、山這類橫豎為主的字伸得最遠，筆畫密的字範圍會自動縮小。
 * · 第一格和最後一格是同一個畫面，開啟循環與退場就能無縫接起來；循環間隔設 0 最緊湊。
 * · 純 Canvas 2D 向量，放多大邊緣都銳利。接縫和整格都可以拖，放開會彈回。
 *
 * 選項
 *   text         'MAKE\nROOM'          文字，最多 30 字          文字：每行一列；●、■ 會變成填滿格子的色塊
 *   face         'drawn'               drawn | font              拉丁字形：內建的 A–Z 與數字會依格子重畫，小寫排成大寫
 *   font         字重與字體名稱                                  字體：用在中文與內建字形沒有的字
 *                '800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   perRow       0                     0–10 字                   每列字數：0 = 依換行，只有一行時自動排成方塊
 *   weight       1                     0.3–2 ×                   筆畫粗細：格子太擠時會自動變細
 *   lock         0.3                   0–1                       筆畫鎖定：1 = 整張海報同一個粗細，0 = 筆畫跟著字的大小走
 *   square       0.3                   0–1                       方圓：內建字形的轉角：0 = 圓，1 = 方
 *   contrast     0.85                  0–1                       長短差：推的那一格佔多少，0 = 平均分配
 *   gap          0.14                  0–1.5 ×                   縫隙：以筆畫粗細為單位，字與字、字與邊都相同
 *   bpm          132                   60–180 BPM                節拍：每一次推擠都落在拍點上
 *   bounce       0.4                   0–1                       彈性：接縫到位時衝過頭多少，拖曳放開時也一樣
 *   paper        '#f4f4f2'             顏色或 'transparent'      底色
 *   ink          '#0a0a0a'             顏色                      文字顏色：翻底時與底色互換
 *   hot          '#f0240a'             顏色或 'transparent'      推擠色：只給正在推的那一格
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

/* ========================================================================= pieces/stretch/plan */

/** The choreography as data: which cells exist, how big they want to be after every hit, and when the hits fall. */
interface StretchPlan {
  /** Characters, row by row. An empty string is a blank cell. */
  rows: string[][];
  /** Index of each row's first cell. */
  first: number[];
  cells: string[];
  /** What the grid wants after 0, 1, 2… hits. 0 = not there. The last state is the first one again. */
  states: StretchState[];
  /** When each hit lands, in beats. */
  beats: number[];
  /** Named hits: the one that turns the ground over, the slam, its aftershock, and the first of the way out. */
  flip: number;
  lock: number;
  after: number;
  leave: number;
}
interface StretchState {
  /** One number per cell, relative within its row. */
  cols: number[];
  /** One number per row. */
  bands: number[];
  /** The cell that pushes. It owns the colour. */
  star: number;
  /** To be read at leisure: characters of a font stay away from their limits. */
  calm?: boolean;
}
interface StretchPlanSpec { text: string; perRow: number; contrast: number; seed: number }

const START = 1; // beats the first letter has the stage to itself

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
    // A closing mark never starts a row.
    for (let k = 1; k < out.length; k++) while (out[k].length > 1 && /^[、。，．・：；？！）」』!,.:;?)%]$/.test(out[k][0])) out[k - 1].push(out[k].shift()!);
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

/** Give one of `n` shares `part` of the whole, and the others the same each. */
const favour = (n: number, star: number, part: number) => Array.from({ length: n }, (_, i) => (i === star ? (n > 1 ? (part / (1 - part)) * (n - 1) : 1) : 1));

function planStretch({ text, perRow, contrast, seed }: StretchPlanSpec): StretchPlan {
  const rows = stretchRows(text, perRow);
  const R = rows.length;
  const cells = rows.flat();
  const first = rows.map((_, r) => rows.slice(0, r).reduce((n, row) => n + row.length, 0));
  /** What the favourite of `n` gets: an even share, or nearly everything. */
  const part = (n: number, most: number, greed = 1) => 1 / n + (most - 1 / n) * contrast * greed;

  const star = rows.map(() => 0); // the widest cell of each row
  const open = rows.map(() => 1); // how many cells of each row are on stage
  let band = 0; // the tallest row
  let seen = 1; // rows on stage
  const now = (greed = 1): StretchState => ({
    cols: rows.flatMap((row, r) => [...favour(open[r], star[r], part(open[r], 0.9, greed)), ...row.slice(open[r]).map(() => 0)]),
    bands: rows.map((_, r) => (r < seen ? favour(seen, band, part(seen, 0.9, greed))[r] : 0)),
    star: first[band] + star[band],
  });
  const alone = now();
  const states = [alone];
  const beats: number[] = [];
  const hit = (beat: number, s = now()) => { states.push(s); beats.push(beat); };

  // First bar: the row fills up. Every newcomer takes nearly all of it. A long row arrives in threes.
  let at = START;
  const n0 = rows[0].length, runs = Math.min(3, n0 - 1);
  for (let k = 1; k <= runs; k++) {
    open[0] = 1 + Math.round(((n0 - 1) * k) / runs);
    star[0] = open[0] - 1;
    hit(at);
    at += 0.5;
  }
  if (runs) at = Math.floor(at) + 1;
  // Second bar: the other rows push up from below, and the weight runs along them.
  rows.forEach((row, r) => {
    if (!r) return;
    const n = row.length;
    band = r;
    seen = r + 1;
    open[r] = n;
    states[states.length - 1].cols = now().cols; // still shut: let it come in with the right cells
    hit(at);
    const more = R === 2 ? (n > 2 ? [n >> 1, n - 1] : [n - 1]) : R === 3 && n > 1 ? [n - 1] : [];
    for (const [k, i] of more.entries()) { star[r] = i; hit((at += k ? 0.75 : 0.5), now(k ? 0.42 : 1)); } // the last one leaves the others some room: a breath
    at = R > 3 ? at + 0.5 : Math.floor(at) + 1;
  });
  // Third bar: back to the top row, and the ground turns over. A breath, not a rest: this pose is the hardest to read.
  band = 0;
  star[0] = Math.max(0, n0 - 2);
  hit((at = Math.ceil(at)));
  const flip = beats.length - 1;

  // The accent: the lock-up. One row stands tall, one cell in each row runs wide.
  const long = Math.max(...rows.map((r) => r.length));
  const even = rows.every((r) => r.length === long);
  const tall = even ? seed % R : rows.reduce((best, r, k) => (r.length < rows[best].length || (r.length === rows[best].length && hash(seed, k, 5) > hash(seed, best, 5)) ? k : best), 0);
  const wide = rows.map((r, k) => (k + seed) % r.length);
  const lead = Math.min(0.76, 1 - (R - 1) * 0.12); // many rows: each keeps enough height to be read
  const settle = (more: number, calm = true): StretchState => ({
    cols: rows.flatMap((row, r) => favour(row.length, wide[r], Math.min(0.9, part(row.length, r === tall ? 0.62 : 0.48) * more)).map((w, i) => (row[i] === '' ? 0.6 : w * (i === wide[r] ? 1 : 1 + contrast * 0.35 * (hash(seed, r, i) - 0.5))))),
    bands: favour(R, tall, Math.min(0.9, part(R, lead) * more)),
    star: first[tall] + wide[tall],
    calm,
  });
  hit((at += 1.5), settle(1.22, false)); // too far
  const lock = beats.length - 1;
  hit((at += 0.75), settle(1)); // and back into the pose that stays
  const after = beats.length - 1;

  // The way out: the first letter wants the stage back, asks once, and gets it.
  rows.forEach((_, r) => { star[r] = r ? wide[r] : 0; });
  hit((at += 4.75));
  const leave = beats.length - 1;
  hit(at + 0.75, { ...alone, cols: cells.map((_, i) => (i ? 0 : 1)) });
  return { rows, first, cells, states, beats, flip, lock, after, leave };
}

/** Longest time any seam lags behind the first one, in steps. */
const STRETCH_LAGS = 4;

function scoreStretch(p: StretchPlan, bpm: number, bounce: number): Score {
  const beat = 60 / bpm;
  const over = 0.02 + bounce * 0.12;
  const each = 0.026;
  const last = p.beats.length - 1;
  const time = (k: number) => p.beats[k] * beat;
  // A hit has to be over before the next one draws breath: whatever the pace, each takes its times from the rests around it.
  const rest = (k: number) => (k < 0 ? 1 : k > last ? 1 : k ? time(k) - time(k - 1) : time(0));
  const soft = (k: number) => k === p.after; // the aftershock is a recoil, not a blow
  /** Travel into hit k, the breath before it, and the way home after it. */
  const go = (k: number) => Math.min(soft(k) ? 0.16 : 0.07, rest(k) * 0.38);
  const wind = (k: number) => Math.min(0.09, rest(k) * 0.16);
  const start = (k: number) => time(k) - go(k) - wind(k);
  const home = (k: number) => Math.min(soft(k) ? 0.3 : 0.19, k < last ? start(k + 1) - time(k) : 1);
  // Every hit: a hint of the other way, four frames of travel, past the mark on the beat, home.
  const push: Key[] = [{ t: 0, v: 0, e: 'hold' }];
  const count: Key[] = [{ t: 0, v: 0, e: 'hold' }];
  const field: Key[] = [{ t: 0, v: 0, e: 'hold' }];
  const creep: Key[] = [{ t: 0, v: 0, e: 'linear' }];
  p.beats.forEach((_, k) => {
    const t = time(k), from = start(k), off = t - go(k), back = t + home(k);
    // The slam goes too far as a whole, and the aftershock brings it back: no second overshoot on top.
    const past = soft(k) || k === last || k === p.lock ? 0 : over;
    if (k) count.push({ t: from, v: k, e: 'hold' });
    push.push(
      { t: from, v: 0, e: [0.4, 0, 0.6, 1] },
      { t: off, v: soft(k) ? 0 : -0.035, e: soft(k) ? [0.4, 0, 0.3, 1] : [0.5, 0, 0.6, 1] },
      { t, v: 1 + past, e: [0.35, 0, 0.3, 1] },
      { t: back, v: 1, e: 'hold' },
    );
    if (k === p.lock || p.states[k + 1].star !== p.states[k].star) field.push({ t: t - go(k) * 0.65, v: k + 1, e: 'hold' });
    // Between hits nothing stands quite still.
    creep.push({ t: off - wind(k) / 2, v: k === p.leave ? 1 : k ? Math.min(1, rest(k) * 0.7) : 0, e: [0.4, 0, 0.6, 1] }, { t, v: 0, e: 'hold' }, { t: back, v: 0, e: soft(k) ? [0.3, 0, 0.6, 1] : 'linear' });
  });
  // Red is for pushing. During the rest nobody does.
  field.push({ t: time(p.flip) + beat * 0.75, v: -1, e: 'hold' });
  field.sort((a, b) => a.t - b.t);
  const slam = time(p.lock), hold = time(p.leave) - 0.2, flood = time(last), flip = time(p.flip);
  const end = flood + beat * 0.75;
  const heavy = 1.5;
  return {
    tracks: {
      count: { label: '第幾下', unit: '下', each, count: STRETCH_LAGS, keys: count },
      push: { label: '推擠', each, count: STRETCH_LAGS, keys: push },
      field: { label: '紅格', unit: '下', keys: field },
      flip: { label: '翻底', keys: [{ t: 0, v: 0, e: 'hold' }, { t: flip - 0.034, v: 1, e: 'hold' }, { t: slam - 0.034, v: 0 }] },
      heft: { label: '筆畫', unit: '×', keys: [
        { t: 0, v: heavy, e: [0.5, 0, 0.2, 1] }, { t: time(0) - 0.05, v: 1, e: 'hold' },
        { t: flip + 0.1, v: 1, e: [0.4, 0, 0.8, 1] }, { t: slam - 0.08, v: 0.82, e: [0.4, 0, 0.6, 1] }, { t: slam, v: 1.16, e: [0.3, 0, 0.3, 1] }, { t: time(p.after) + 0.2, v: 1, e: 'hold' },
        { t: flood - 0.075, v: 1, e: [0.5, 0, 0.2, 1] }, { t: flood + beat * 0.5, v: heavy },
      ] },
      creep: { label: '呼吸', keys: creep },
    },
    marks: [{ t: time(0), label: '進場' }, { t: flip, label: '翻底' }, { t: slam, label: '定版' }, { t: flood, label: '滿版' }],
    hold,
    end,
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

/* ====================================================================== pieces/stretch/outline */

/**
 * A traced glyph written down the way a type designer would draw it: as few points as possible,
 * on corners, on extremes and where a straight side runs into a curve, with cubic curves between them.
 * Moving those points instead of every pixel of the edge is what keeps straight sides straight and
 * curves round when the letter changes its proportions.
 */
interface StretchOutline {
  /** Points, contour after contour. Segment i runs from point i to point next[i], ink on its right. */
  n: number;
  x: number[];
  y: number[];
  next: number[];
  /** First point of every contour, plus one past the end. */
  starts: number[];
  /** The two sides of this point meet at an angle. */
  corner: boolean[];
  kind: StretchKind[];
  /** Curve handles, relative to the point they belong to: leaving point i, and arriving at next[i]. */
  ax: number[];
  ay: number[];
  bx: number[];
  by: number[];
  /** Mean stroke thickness. */
  stroke: number;
  /** The contours as they were traced, for shapes that are better left alone. */
  traced: number[][];
}
/**
 * 'seam' is a straight piece of no length at the extreme of a curve. A round letter grows by opening
 * its seams, the way a condensed or a wide face gets its shape: the arcs stay, a straight is put in.
 */
type StretchKind = 'line' | 'curve' | 'seam';

type Spot = [number, number];
/** One side of the outline while it is being read. */
interface Side { kind: 'line' | 'curve'; a: Spot; b: Spot; ta: Spot; tb: Spot; h1?: Spot; h2?: Spot }

const minus = (p: Spot, q: Spot): Spot => [p[0] - q[0], p[1] - q[1]];
const dotOf = (p: Spot, q: Spot) => p[0] * q[0] + p[1] * q[1];
const crossOf = (p: Spot, q: Spot) => p[0] * q[1] - p[1] * q[0];
const unitOf = (p: Spot): Spot => { const l = Math.hypot(p[0], p[1]) || 1; return [p[0] / l, p[1] / l]; };
const turnOf = (p: Spot, q: Spot) => Math.atan2(crossOf(p, q), dotOf(p, q));
/** Nearly level or upright is level or upright. */
const squared = (d: Spot, slack: number): Spot => (Math.abs(d[0]) < slack ? [0, Math.sign(d[1])] : Math.abs(d[1]) < slack ? [Math.sign(d[0]), 0] : d);

/** Where two lines, each a point and a direction, cross. */
const stretchMeet = ([o, d]: [Spot, Spot], [o2, d2]: [Spot, Spot]): Spot | null => {
  const c = crossOf(d, d2);
  if (Math.abs(c) < 0.1) return null;
  const s = crossOf(minus(o2, o), d2) / c;
  return [o[0] + d[0] * s, o[1] + d[1] * s];
};

function readStretchOutline(r: Raster): StretchOutline | null {
  const loops = trace(r, 0).filter((l) => l.area > 12).map((l) => l.points);
  if (!loops.length) return null;
  let edge = 0;
  let area = 0;
  for (const p of loops) {
    area += signedArea(p);
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) edge += Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1]);
  }
  const out: StretchOutline = { n: 0, x: [], y: [], next: [], starts: [], corner: [], kind: [], ax: [], ay: [], bx: [], by: [], traced: trace(r, 0.12).filter((l) => l.area > 12).map((l) => l.points), stroke: (2 * Math.abs(area)) / (edge * 0.96) };
  for (const p of loops) {
    const sides = stretchSides(stretchEven(p), out.stroke);
    if (sides.length < 2) continue;
    out.starts.push(out.n);
    const from = out.n;
    const add = (at: Spot, corner: boolean, kind: StretchKind, h1: Spot, h2: Spot) => {
      out.x.push(at[0]); out.y.push(at[1]);
      out.corner.push(corner); out.kind.push(kind);
      out.ax.push(h1[0]); out.ay.push(h1[1]); out.bx.push(h2[0]); out.by.push(h2[1]);
      out.next.push(++out.n);
    };
    sides.forEach((s, i) => {
      const before = sides[(i + sides.length - 1) % sides.length];
      const corner = Math.abs(turnOf(before.tb, s.ta)) > 0.12;
      const extreme = !corner && before.kind === 'curve' && s.kind === 'curve' && s.ta[0] * s.ta[1] === 0;
      if (extreme) add(s.a, false, 'seam', s.ta, s.ta);
      const long = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) / 3;
      add(s.a, corner, s.kind, s.h1 ?? [s.ta[0] * long, s.ta[1] * long], s.h2 ?? [-s.tb[0] * long, -s.tb[1] * long]);
    });
    out.next[out.n - 1] = from;
  }
  out.starts.push(out.n);
  return out.n ? out : null;
}

/** The same outline in steps of one pixel, with the grain of the tracing smoothed off. */
function stretchEven(p: number[]): number[] {
  const n = p.length / 2;
  let total = 0;
  const way = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; total += Math.hypot(p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1]); way[i + 1] = total; }
  const m = Math.max(8, Math.round(total));
  const q = new Array<number>(m * 2);
  for (let k = 0, i = 0; k < m; k++) {
    const s = (k * total) / m;
    while (way[i + 1] < s) i++;
    const f = (s - way[i]) / (way[i + 1] - way[i] || 1), j = (i + 1) % n;
    q[k * 2] = p[i * 2] + (p[j * 2] - p[i * 2]) * f;
    q[k * 2 + 1] = p[i * 2 + 1] + (p[j * 2 + 1] - p[i * 2 + 1]) * f;
  }
  const at = (k: number) => q[(k + m * 2) % (m * 2)];
  return q.map((v, k) => v * 0.375 + (at(k - 2) + at(k + 2)) * 0.25 + (at(k - 4) + at(k + 4)) * 0.0625);
}

/** Cut one dense closed outline into straight sides and curves. */
function stretchSides(p: number[], stroke: number): Side[] {
  const n = p.length / 2;
  const P = (i: number): Spot => { const k = ((i % n) + n) % n; return [p[k * 2], p[k * 2 + 1]]; };
  const len = Float64Array.from({ length: n }, (_, i) => Math.hypot(...minus(P(i + 1), P(i))));
  /** The point at least `far` along the outline from i, in direction d. */
  const step = (i: number, d: 1 | -1, far: number) => {
    let k = i;
    for (let w = 0, c = 0; w < far && c < n; c++) { w += len[(((d > 0 ? k : k - 1) % n) + n) % n]; k += d; }
    return k;
  };
  const bend = (i: number, near: number, far: number) => turnOf(minus(P(step(i, -1, near)), P(step(i, -1, far))), minus(P(step(i, 1, far)), P(step(i, 1, near))));

  // A corner turns at once, whatever length it is looked at from; an arc turns more the further one looks.
  const sharp = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const close = bend(i, 2, 5);
    if (Math.abs(close) < 0.32) continue;
    const wide = bend(i, 2, 10), tight = Math.abs(bend(i, 1, 3));
    if ((close * wide > 0 && Math.abs(close) > Math.abs(wide) * 0.8 && tight > Math.abs(close) * 0.72) || tight > 0.75) sharp[i] = tight + Math.abs(close);
  }
  const corners: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!sharp[i]) continue;
    let best = true;
    for (let k = step(i, -1, 3); k <= step(i, 1, 3); k++) { const s = sharp[((k % n) + n) % n]; if (s > sharp[i] || (s === sharp[i] && k < i)) best = false; }
    if (best) corners.push(i);
  }

  /** Least-squares line through points a..b: a point on it and its direction. */
  const lineThrough = (a: number, b: number): [Spot, Spot] => {
    let mx = 0, my = 0, xx = 0, xy = 0, yy = 0;
    const c = b - a + 1;
    for (let k = a; k <= b; k++) { const q = P(k); mx += q[0]; my += q[1]; }
    mx /= c; my /= c;
    for (let k = a; k <= b; k++) { const q = P(k), dx = q[0] - mx, dy = q[1] - my; xx += dx * dx; xy += dx * dy; yy += dy * dy; }
    const t = Math.atan2(2 * xy, xx - yy) / 2;
    const d: Spot = [Math.cos(t), Math.sin(t)];
    return [[mx, my], dotOf(d, minus(P(b), P(a))) < 0 ? [-d[0], -d[1]] : d];
  };
  const off = (q: Spot, [o, d]: [Spot, Spot]) => Math.abs(crossOf(d, minus(q, o)));

  // Runs between corners. Without any corner the run starts at the leftmost point and comes back to it.
  let first = 0;
  for (let i = 1; i < n; i++) if (p[i * 2] < p[first * 2]) first = i;
  const cuts = corners.length ? corners : [first];
  type Piece = { from: number; to: number; line?: [Spot, Spot] };
  const pieces: (Piece & { open: boolean; shut: boolean })[] = [];
  cuts.forEach((from, c) => {
    const to = c + 1 < cuts.length ? cuts[c + 1] : cuts[0] + n;
    const angular = corners.length > 0;
    const a = angular ? from + 2 : from, b = angular ? to - 2 : to;
    const run: Piece[] = [];
    const total = (() => { let w = 0; for (let k = from; k < to; k++) w += len[k % n]; return w; })();
    const trim = b - a > 30 ? 5 : 0; // next to a sharp corner the tracing is soft
    const whole = b - a >= 2 ? lineThrough(a + trim, b - trim) : ([P(from), unitOf(minus(P(to), P(from)))] as [Spot, Spot]);
    let worst = 0;
    for (let k = a + trim; k <= b - trim; k++) worst = Math.max(worst, off(P(k), whole));
    const turn = b - a < 2 ? 0 : Math.abs(turnOf(minus(P(step(a, 1, 5)), P(a)), minus(P(b), P(step(b, -1, 5)))));
    const q1 = Math.round(a + (b - a) / 4), q3 = Math.round(b - (b - a) / 4);
    const middle = b - a < 24 ? 1 : Math.abs(turnOf(minus(P(q1 + 5), P(q1)), minus(P(q3), P(q3 - 5))));
    if (angular && (b - a < 2 || worst < Math.min(0.95, 0.12 + total * 0.01, 0.38 + total * 0.0035))) run.push({ from, to, line: whole });
    else if (angular && turn > 0.07 && turn < 0.75 && middle > turn * 0.3 && total < Math.hypot(...minus(P(to), P(from))) * 1.12) run.push({ from, to }); // one gentle sweep: a curve all the way
    else {
      // Straight stretches inside a run: grow each one as far as it stays straight, take the longest first.
      const found: Piece[] = [];
      const seek = (lo: number, hi: number) => {
        const least = Math.max(9, stroke * 0.42);
        let best: Piece | null = null, bestLen = least;
        for (let i = lo; i < hi; i = step(i, 1, 4)) {
          let j = Math.min(hi, step(i, 1, bestLen + 0.5));
          if (j >= hi && Math.hypot(...minus(P(hi), P(i))) < bestLen) break;
          let line: [Spot, Spot] | null = null, good = -1;
          for (; j <= hi; j = Math.min(hi, step(j, 1, 5)) + (j === hi ? 1 : 0)) {
            const q = lineThrough(i, j);
            let bad = 0;
            for (let k = i; k <= j && bad < 0.16; k++) bad = Math.max(bad, off(P(k), q));
            const third = Math.max(1, Math.round((j - i) / 3));
            if (bad >= 0.16 || (Math.abs(q[1][0] * q[1][1]) > 0.02 && j < hi && Math.hypot(...minus(P(j), P(i))) < stroke * 0.8 && Math.hypot(...minus(P(hi), P(i))) < stroke * 0.8) || Math.abs(turnOf(lineThrough(i, i + third)[1], lineThrough(j - third, j)[1])) > 0.018 + 0.12 / Math.hypot(...minus(P(j), P(i)))) break;
            line = q; good = j;
          }
          if (line) { const l = Math.hypot(...minus(P(good), P(i))); if (l > bestLen) { bestLen = l; best = { from: i, to: good, line }; } }
        }
        if (!best) return;
        const hit: Piece = best;
        for (let round = 0; round < 3; round++) {
          while (hit.from > lo && off(P(hit.from - 1), hit.line!) < 0.22) hit.from--;
          while (hit.to < hi && off(P(hit.to + 1), hit.line!) < 0.22) hit.to++;
          hit.line = lineThrough(hit.from + 2, hit.to - 2); // the longer it is, the better its direction is known
        }
        if (hit.from - lo > 8) seek(lo, hit.from);
        found.push(hit);
        if (hi - hit.to > 8) seek(hit.to, hi);
      };
      seek(a, b);

      let at = from;
      for (const f of found) {
        // What is left between a straight and a corner is the tracing going soft, unless it really bends away.
        const straight = (lo: number, hi: number, slack: number) => { for (let k = lo; k <= hi; k++) if (off(P(k), f.line!) > slack) return false; return true; };
        if (angular && (straight(a + 5, f.from, 0.4) || (f.from - a < 42 && straight(a, f.from, 2)))) f.from = from;
        if (angular && (straight(f.to, b - 5, 0.4) || (b - f.to < 42 && straight(f.to, b, 2)))) f.to = to;
        if (f.from > at) run.push({ from: at, to: f.from });
        run.push(f);
        at = f.to;
      }
      if (at < to) run.push({ from: at, to });
    }
    run.forEach((q, i) => pieces.push({ ...q, open: angular && i === 0, shut: angular && i === run.length - 1 }));
  });
  for (const q of pieces) if (q.line) {
    const d = squared(q.line[1], Math.min(0.03, 0.4 / Math.max(8, Math.hypot(...minus(P(q.to), P(q.from))))));
    q.line[1] = d;
  }
  // Two straights with next to nothing between them meet in a corner. Tracing blunts needle-sharp ones most.
  for (let i = 0; i < pieces.length && pieces.length > 3; i++) {
    const q = pieces[i], a = pieces[(i + pieces.length - 1) % pieces.length], b = pieces[(i + 1) % pieces.length];
    if (!a.line || !b.line || a === b) continue;
    const l = Math.hypot(...minus(P(q.to), P(q.from))), t = Math.abs(turnOf(a.line[1], b.line[1]));
    if (l > (t > 2.1 ? 5 : 3.2) || t < 0.12) continue;
    const meet = stretchMeet(a.line, b.line);
    if (meet && Math.hypot(...minus(meet, P(q.from))) < (t > 2.6 ? 10 : 5)) pieces.splice(i--, 1);
  }

  // Where two pieces meet: on the crossing of two lines, or on the line a curve runs into.
  const joints = pieces.map((q, i): Spot => {
    const before = pieces[(i + pieces.length - 1) % pieces.length];
    const at = P(q.from);
    if (before.line && q.line && before !== q) {
      const x = stretchMeet(before.line, q.line);
      if (x && Math.hypot(...minus(x, at)) < (Math.abs(turnOf(before.line[1], q.line[1])) > 2.6 ? 12 : 6)) return x;
    }
    const l = q.line ?? before.line;
    if (l) { const s = dotOf(minus(at, l[0]), l[1]); return [l[0][0] + l[1][0] * s, l[0][1] + l[1][1] * s]; }
    if (!q.open) return at;
    // Tracing nibbles the tip off a corner between two curves: carry both sides on until they meet.
    const lead = (d: 1 | -1): [Spot, Spot] => { const u = P(step(q.from, d, 2)), v = P(step(q.from, d, 6)); return [u, unitOf(minus(u, v))]; };
    const x = stretchMeet(lead(-1), lead(1));
    return x && Math.hypot(...minus(x, at)) < 3 ? x : at;
  });

  const sides: Side[] = [];
  pieces.forEach((q, i) => {
    const m = pieces.length, before = pieces[(i + m - 1) % m], after = pieces[(i + 1) % m];
    const a = joints[i], b = joints[(i + 1) % m];
    if (Math.hypot(...minus(b, a)) < 0.3 && m > 2 && q.to - q.from < 4) return;
    if (q.line) {
      const d = q.line[1][0] * q.line[1][1] === 0 ? q.line[1] : unitOf(minus(b, a));
      sides.push({ kind: 'line', a, b, ta: d, tb: d });
      return;
    }
    const pts: Spot[] = [a];
    for (let k = step(q.from, 1, 2); k <= step(q.to, -1, 2); k++) pts.push(P(k));
    pts.push(b);
    /** Direction at the end of a curve, corrected for how much it bends on the way. */
    const lean = (from: Spot, list: Spot[]): Spot => {
      const near = list.find((s) => Math.hypot(...minus(s, from)) > 5) ?? list[list.length - 1];
      const far = list.find((s) => Math.hypot(...minus(s, from)) > 10) ?? near;
      const u = unitOf(minus(near, from)), t = far === near ? 0 : -turnOf(u, unitOf(minus(far, from)));
      return squared([u[0] * Math.cos(t) - u[1] * Math.sin(t), u[0] * Math.sin(t) + u[1] * Math.cos(t)], 0.05);
    };
    const loop = m === 1;
    const flip = (d: Spot): Spot => [-d[0], -d[1]];
    const ta: Spot = loop ? [0, Math.sign(P(first + 3)[1] - P(first - 3)[1])] : before.line && !q.open ? before.line[1] : lean(a, pts.slice(1));
    const tb: Spot = loop ? ta : after.line && !q.shut ? after.line[1] : flip(lean(b, pts.slice(0, -1).reverse()));
    stretchCurves(pts, ta, tb, sides);
  });
  return sides;
}

/** Fit curves through a smooth run of points: one per quarter turn, more only where that is not close enough. */
function stretchCurves(pts: Spot[], ta: Spot, tb: Spot, out: Side[]) {
  const m = pts.length;
  const way = [0];
  for (let i = 1; i < m; i++) way.push(way[i - 1] + Math.hypot(...minus(pts[i], pts[i - 1])));
  const heading = (i: number): Spot => {
    let a = i, b = i;
    while (a > 0 && way[i] - way[a] < 4) a--;
    while (b < m - 1 && way[b] - way[i] < 4) b++;
    return unitOf(minus(pts[b], pts[a]));
  };
  // Extremes: a designer always has a point there, and its handles lie exactly level or upright.
  const cuts: { i: number; t: Spot }[] = [{ i: 0, t: ta }];
  for (const axis of [0, 1] as const) {
    let sign = Math.sign(ta[axis]);
    for (let i = 1; i < m - 1; i++) {
      const h = heading(i)[axis];
      if (Math.abs(h) < 0.02 || Math.sign(h) === sign) continue;
      if (sign) {
        // The turning point itself: the outermost of the points around here.
        let best = i;
        for (let k = i; k > 0 && way[i] - way[k] < 7; k--) if ((pts[k][axis] - pts[best][axis]) * sign > 0) best = k;
        for (let k = i; k < m - 1 && way[k] - way[i] < 7; k++) if ((pts[k][axis] - pts[best][axis]) * sign > 0) best = k;
        const o = pts[best][axis];
        let lo = best, hi = best; // the top is flat to within a hair: take the middle of that
        while (lo > 1 && Math.abs(pts[lo - 1][axis] - o) < 0.12) lo--;
        while (hi < m - 2 && Math.abs(pts[hi + 1][axis] - o) < 0.12) hi++;
        const mid = Math.round((lo + hi) / 2);
        if (way[mid] > 2.5 && way[m - 1] - way[mid] > 2.5) {
          const g = heading(mid);
          cuts.push({ i: mid, t: axis ? [Math.sign(g[0]) || 1, 0] : [0, Math.sign(g[1]) || 1] });
        }
      }
      sign = Math.sign(h);
    }
  }
  cuts.push({ i: m - 1, t: tb });
  cuts.sort((p, q) => p.i - q.i);
  const kept = cuts.filter((c, i) => i === 0 || i === cuts.length - 1 || (way[c.i] - way[cuts[i - 1].i] > 2 && c.i !== cuts[i + 1].i));

  const fit = (a: number, b: number, t0: Spot, t1: Spot, depth: number) => {
    const p = pts[a], q = pts[b], span = way[b] - way[a];
    const d = minus(q, p);
    if (span < 0.4) return;
    let best: { h1: Spot; h2: Spot; err: number; at: number } | null = null;
    let u = Array.from({ length: b - a + 1 }, (_, k) => (way[a + k] - way[a]) / span);
    for (let round = 0; round < 4; round++) {
      let c00 = 0, c01 = 0, c11 = 0, r0 = 0, r1 = 0;
      for (let k = 0; k < u.length; k++) {
        const s = u[k], v = 1 - s, b1 = 3 * v * v * s, b2 = 3 * v * s * s, b0 = v * v * v + b1, b3 = s * s * s + b2;
        const e: Spot = [pts[a + k][0] - p[0] * b0 - q[0] * b3, pts[a + k][1] - p[1] * b0 - q[1] * b3];
        c00 += b1 * b1; c11 += b2 * b2; c01 -= b1 * b2 * dotOf(t0, t1);
        r0 += b1 * dotOf(e, t0); r1 -= b2 * dotOf(e, t1);
      }
      const det = c00 * c11 - c01 * c01;
      const chord = Math.hypot(...d);
      let l0 = det > 1e-9 ? (r0 * c11 - r1 * c01) / det : 0, l1 = det > 1e-9 ? (r1 * c00 - r0 * c01) / det : 0;
      if (!(l0 > chord * 0.05) || !(l1 > chord * 0.05)) l0 = l1 = chord / 3;
      l0 = Math.min(l0, chord * 1.4); l1 = Math.min(l1, chord * 1.4);
      const h1: Spot = [t0[0] * l0, t0[1] * l0], h2: Spot = [-t1[0] * l1, -t1[1] * l1];
      let err = 0, at = 0;
      const p1: Spot = [p[0] + h1[0], p[1] + h1[1]], p2: Spot = [q[0] + h2[0], q[1] + h2[1]];
      const better: number[] = [];
      for (let k = 0; k < u.length; k++) {
        const s = u[k], v = 1 - s;
        const X = (j: 0 | 1) => v * v * v * p[j] + 3 * v * v * s * p1[j] + 3 * v * s * s * p2[j] + s * s * s * q[j];
        const D = (j: 0 | 1) => 3 * (v * v * (p1[j] - p[j]) + 2 * v * s * (p2[j] - p1[j]) + s * s * (q[j] - p2[j]));
        const ex = X(0) - pts[a + k][0], ey = X(1) - pts[a + k][1], e = Math.hypot(ex, ey);
        if (e > err) { err = e; at = k; }
        const dx = D(0), dy = D(1), dd = dx * dx + dy * dy;
        better.push(k === 0 ? 0 : k === u.length - 1 ? 1 : Math.min(1, Math.max(0, s - (dd > 1e-6 ? (ex * dx + ey * dy) / dd : 0))));
      }
      if (!best || err < best.err) best = { h1, h2, err, at: a + at };
      u = better;
    }
    if (best!.err > 0.8 + span * 0.004 && depth < 3 && span > 14) {
      const lo = a + 1, hi = b - 1;
      let k = Math.min(hi, Math.max(lo, best!.at));
      while (k < hi && way[k] - way[a] < 5) k++;
      while (k > lo && way[b] - way[k] < 5) k--;
      const t = heading(k);
      fit(a, k, t0, t, depth + 1);
      fit(k, b, t, t1, depth + 1);
      return;
    }
    out.push({ kind: 'curve', a: p, b: q, ta: t0, tb: t1, h1: best!.h1, h2: best!.h2 });
  };
  for (let i = 0; i + 1 < kept.length; i++) fit(kept[i].i, kept[i + 1].i, kept[i].t, kept[i + 1].t, 0);
}

/* ======================================================================== pieces/stretch/glyph */

/**
 * Makes one glyph of any font wider or taller the way a type designer would.
 *
 * outline.ts gives the letter as a handful of points and curves. Here every point gets a place on two
 * rulers, one per axis. Slices of a ruler that hold a stem are stiff, the space between stems gives:
 * nine-slice scaling with as many slices as the character has strokes. Curves open at their extremes.
 * After that each side is moved in or out until its stroke is as thick as it was, which is what keeps
 * the diagonals right; and when space runs out, all strokes get thinner before any gap closes.
 */
interface StretchGlyph {
  /** Ink size in raster pixels, and the mean thickness of a stroke. */
  width: number;
  height: number;
  stroke: number;
  /** Bottom edge of the ink relative to the baseline, in raster pixels. Positive is below. */
  drop: number;
  /** Smallest size, against the natural one, at which the strokes can keep their weight. Below it everything shrinks. */
  small: number;
  /** How far sides may be moved to correct their stroke, 0..1. Below 1 for outlines too dense or odd for it. */
  trust: number;
  /** The outline cannot be taken apart safely: scale it as a whole, and only a little. */
  plain: boolean;
  /** Allowed width / height. */
  ratio: [number, number];
  /** Never stretched, only scaled: pictures and punctuation. */
  still: boolean;
  /** Its width is given by its strokes: I, l, ！. It may only get taller. */
  narrow: boolean;
  /** The same the other way round: 一. */
  flat: boolean;
  /** A colour emoji: no outline, only a picture. */
  picture?: HTMLCanvasElement;

  n: number;
  x: Float64Array;
  y: Float64Array;
  prev: Int32Array;
  next: Int32Array;
  starts: number[];
  kind: StretchKind[];
  corner: Uint8Array;
  ax: Float64Array;
  ay: Float64Array;
  bx: Float64Array;
  by: Float64Array;
  rulers: [StretchRuler, StretchRuler];
  /** Places where a stroke is measured, and places where the white between strokes is. */
  ink: StretchProbe[];
  white: StretchProbe[];
  /** How freely a side may move to correct its stroke. Sides that make the outer shape stay put, the inner ones move. */
  free: Float64Array;
  /** Dots: contours that move but never change size. */
  dots: { from: number; to: number; x: number; y: number }[];
}
interface StretchRuler {
  /** Natural length of every slice. */
  slice: Float64Array;
  /** 1 = belongs to a stem. */
  stiff: Float64Array;
  /** Share of the extra length it takes. */
  give: Float64Array;
  /** Every point sits halfway between two marks, which are mostly the same one. */
  lo: Int32Array;
  hi: Int32Array;
  /** White between two parallel strokes: from mark, to mark, how much of it is needed (in strokes). */
  gaps: { a: number; b: number; need: number }[];
  /** For slices outside any gap: the run of soft slices they belong to. */
  runs: { a: number; b: number }[];
}
/** From a spot on side `a` straight across to a spot on side `b`. */
interface StretchProbe {
  a: number; u: number; b: number; v: number;
  far: number;
  /** Direction it looks in. */
  nx: number; ny: number;
  /** Length of outline it speaks for. */
  share: number;
}

const GRAIN = 300; // font size the outline is traced at
const THIN = 0.4; // strokes never get thinner than this share of their weight
const AIR = 0.8; // white between strokes, in strokes
/** How much white a gap needs, given what it had. Where parts nearly touch by design they may go on doing so. */
const airFor = (own: number) => (own < 0.35 ? own : clamp(own, 0.45, AIR));
/** Strokes are never thinner than this against the size of their letter: boxes up to this many times the natural size are verified. */
const STRETCH_BIG = 1.6;
const pictureLike = /\p{Emoji_Presentation}|\ufe0f|\u200d/u;
const smallMark = /^[.,:;'"`´^~*°·…‥、。，．・：；’‘“”〝〞﹑﹐﹒-]$/;
const tallMark = /^[!?！？%％&＆@#＃/／()（）[\]「」『』《》〈〉【】$€¥£+=＋＝]$/;

function readStretchGlyph(ch: string, font: string): StretchGlyph | null {
  if (!ch) return null;
  const r = rasterize(ch, font, GRAIN);
  const o = readStretchOutline(r);
  if (!o) return null;
  const { n, stroke } = o;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) { x0 = Math.min(x0, o.x[i]); x1 = Math.max(x1, o.x[i]); y0 = Math.min(y0, o.y[i]); y1 = Math.max(y1, o.y[i]); }
  const prev = new Int32Array(n);
  o.next.forEach((j, i) => { prev[j] = i; });
  const g: StretchGlyph = {
    width: Math.max(1, x1 - x0), height: Math.max(1, y1 - y0), stroke, drop: y1 - r.oy, small: 1, ratio: [0.2, 5], trust: 1, plain: false, still: false, narrow: false, flat: false,
    n, x: Float64Array.from(o.x, (v) => v - x0), y: Float64Array.from(o.y, (v) => v - y0), prev, next: Int32Array.from(o.next), starts: o.starts,
    kind: o.kind, corner: Uint8Array.from(o.corner, Number), ax: Float64Array.from(o.ax), ay: Float64Array.from(o.ay), bx: Float64Array.from(o.bx), by: Float64Array.from(o.by),
    rulers: [] as unknown as StretchGlyph['rulers'], ink: [], white: [], dots: [], free: new Float64Array(n).fill(1),
  };
  const own = g.width / g.height;
  if (pictureLike.test(ch)) {
    const c = document.createElement('canvas');
    c.width = Math.ceil(g.width);
    c.height = Math.ceil(g.height);
    const pen = c.getContext('2d')!;
    pen.font = fontAt(font, GRAIN);
    pen.fillText(ch, r.ox - x0, r.oy - y0);
    g.picture = c;
  }
  if (/^[■□●○◆▲▼★♥]$/.test(ch)) { // a block fills its cell
    g.plain = true;
    g.ratio = [own / 8, own * 8];
    g.small = 0.02;
    return g;
  }
  if (g.picture || smallMark.test(ch)) {
    g.still = true;
    g.ratio = [own, own];
    return g;
  }
  stretchMeasure(g);
  g.rulers = [stretchRuler(g, 0), stretchRuler(g, 1)];
  stretchLimits(g, tallMark.test(ch), o.traced.map((l) => l.map((v, i) => v - (i % 2 ? y0 : x0))));
  return g;
}

/* ---- reading the strokes ------------------------------------------------------------------------ */

const spotOn = (g: StretchGlyph, X: ArrayLike<number>, Y: ArrayLike<number>, H: ArrayLike<number>[], i: number, u: number, out: number[]) => {
  const j = g.next[i];
  if (g.kind[i] !== 'curve') { out[0] = X[i] + (X[j] - X[i]) * u; out[1] = Y[i] + (Y[j] - Y[i]) * u; return; }
  const v = 1 - u, b1 = 3 * v * v * u, b2 = 3 * v * u * u, b0 = v * v * v + b1, b3 = u * u * u + b2;
  out[0] = X[i] * b0 + X[j] * b3 + H[0][i] * b1 + H[2][i] * b2;
  out[1] = Y[i] * b0 + Y[j] * b3 + H[1][i] * b1 + H[3][i] * b2;
};

/** Look across the ink, and across the white, from the middle of every side. */
function stretchMeasure(g: StretchGlyph) {
  const { n, x, y, next, stroke } = g;
  const H = [g.ax, g.ay, g.bx, g.by];
  const sx: number[] = [], sy: number[] = [], ex: number[] = [], ey: number[] = [], of: number[] = [], u0: number[] = [], u1: number[] = [];
  const p = [0, 0], q = [0, 0];
  for (let i = 0; i < n; i++) {
    if (g.kind[i] === 'seam') continue;
    const cuts = g.kind[i] === 'line' ? 1 : 6;
    for (let k = 0; k < cuts; k++) {
      spotOn(g, x, y, H, i, k / cuts, p); spotOn(g, x, y, H, i, (k + 1) / cuts, q);
      sx.push(p[0]); sy.push(p[1]); ex.push(q[0]); ey.push(q[1]); of.push(i); u0.push(k / cuts); u1.push((k + 1) / cuts);
    }
  }
  const cast = (from: number, u: number, px: number, py: number, dx: number, dy: number, reach: number, facing: number): StretchProbe | null => {
    let near = reach, hit = -1, at = 0, face = 0;
    for (let k = 0; k < of.length; k++) {
      if (of[k] === from) continue;
      const vx = ex[k] - sx[k], vy = ey[k] - sy[k], det = dx * vy - dy * vx;
      if (Math.abs(det) < 1e-9) continue;
      const wx = sx[k] - px, wy = sy[k] - py;
      const t = (wx * vy - wy * vx) / det, s = (wx * dy - wy * dx) / det;
      if (t < 0.5 || t >= near || s < -1e-6 || s > 1 + 1e-6) continue;
      near = t; hit = k; at = s; face = Math.abs(det) / Math.hypot(vx, vy);
    }
    if (hit < 0 || face < facing) return null;
    let b = of[hit], v = u0[hit] + (u1[hit] - u0[hit]) * at;
    // Landing next to the tip of a curve means landing on its seam: that is where the stroke will be straight.
    const hx = px + dx * near, hy = py + dy * near;
    for (const k of [g.prev[b], next[b]]) if (g.kind[b] === 'curve' && g.kind[k] === 'seam' && Math.hypot(x[k] - hx, y[k] - hy) < stroke * (g.kind[from] === 'seam' ? 0.5 : 0.12)) { b = k; v = 0.5; break; }
    return { a: from, u, b, v, far: near, nx: dx, ny: dy, share: 0 };
  };
  /** Does the outline turn round the ink at point i, rather than into it? */
  const convex = (i: number) => {
    const a = g.prev[i], ux = g.kind[a] === 'curve' ? -g.bx[a] : g.ax[a], uy = g.kind[a] === 'curve' ? -g.by[a] : g.ay[a];
    return g.corner[i] && ux * g.ay[i] - uy * g.ax[i] > 0.3 * Math.hypot(ux, uy) * Math.hypot(g.ax[i], g.ay[i]);
  };
  for (let i = 0; i < n; i++) {
    const long = Math.hypot(x[next[i]] - x[i], y[next[i]] - y[i]);
    if (g.kind[i] !== 'seam' && long < 1.5) continue;
    // A seam has no length yet, but it speaks for the arcs on both sides.
    const weight = g.kind[i] === 'seam' ? (Math.hypot(x[g.prev[i]] - x[i], y[g.prev[i]] - y[i]) + Math.hypot(x[next[next[i]]] - x[i], y[next[next[i]]] - y[i])) * 0.25 : long;
    const cap = g.kind[i] !== 'seam' && convex(i) && convex(next[i]); // the end of a stroke: looking in from here is looking along it
    const spots = g.kind[i] === 'line' ? Math.round(clamp(long / stroke / 0.5, 1, 11)) : g.kind[i] === 'curve' && long > stroke * 0.7 ? 3 : 1;
    for (let c = 0; c < spots; c++) {
      const u = spots === 3 && g.kind[i] === 'curve' ? [0.5, 0.1, 0.9][c] : (c + 0.5) / spots;
      spotOn(g, x, y, H, i, u, p);
      let tx = g.ax[i], ty = g.ay[i];
      if (g.kind[i] === 'curve') {
        spotOn(g, x, y, H, i, u - 0.04, p); spotOn(g, x, y, H, i, u + 0.04, q);
        tx = q[0] - p[0]; ty = q[1] - p[1];
        spotOn(g, x, y, H, i, u, p);
      }
      const l = Math.hypot(tx, ty) || 1, nx = -ty / l, ny = tx / l;
      const inside = cast(i, u, p[0], p[1], nx, ny, stroke * 2.1, 0.9);
      if (inside && !(cap && long < inside.far * 1.1)) g.ink.push({ ...inside, share: weight / spots });
      const outside = cast(i, u, p[0], p[1], -nx, -ny, stroke * 3, 0.7);
      if (outside && outside.far > stroke * 0.15) g.white.push({ ...outside, share: weight / spots });
    }
  }
  const rim = (i: number) => Math.min(x[i], y[i], g.width - x[i], g.height - y[i]) < stroke * 0.1;
  for (let i = 0; i < n; i++) if (rim(i) && rim(next[i])) g.free[i] = 0.08;
  // Small loose parts are one thing each.
  for (let c = 0; c + 1 < g.starts.length; c++) {
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity, area = 0;
    for (let i = g.starts[c]; i < g.starts[c + 1]; i++) { l = Math.min(l, x[i]); r = Math.max(r, x[i]); t = Math.min(t, y[i]); b = Math.max(b, y[i]); area += x[i] * y[next[i]] - x[next[i]] * y[i]; }
    const size = Math.max(r - l, b - t);
    if (area > 0 && size < stroke * 1.9 && size < Math.max(g.width, g.height) * 0.4) g.dots.push({ from: g.starts[c], to: g.starts[c + 1], x: (l + r) / 2, y: (t + b) / 2 });
  }
}

/** Put the points on one ruler and find out which slices of it are stems. */
function stretchRuler(g: StretchGlyph, axis: 0 | 1): StretchRuler {
  const { n, next, prev, kind, stroke } = g;
  const p = axis ? g.y : g.x, w = axis ? g.x : g.y;
  const across = axis ? g.width : g.height;
  const along = axis ? [g.ay, g.by] : [g.ax, g.bx]; // handles in this direction
  const isSeam = (i: number) => kind[i] === 'seam' && Math.abs(axis ? g.ay[i] : g.ax[i]) > 0.5;

  // The inside and the outside of a round letter have their tips near one another: open them at the same place.
  const tips: number[] = [];
  for (let i = 0; i < n; i++) if (isSeam(i)) tips.push(i);
  tips.sort((a, b) => p[a] - p[b]);
  for (let a = 0; a < tips.length; ) {
    let b = a, sum = 0;
    while (b < tips.length && p[tips[b]] - p[tips[a]] < stroke * 0.4) sum += p[tips[b++]];
    const at = sum / (b - a);
    for (const i of tips.slice(a, b)) {
      const j = next[i], before = prev[i], shift = at - p[i];
      const la = p[i] - p[before], lb = p[next[j]] - p[j];
      if (Math.min(Math.abs(la), Math.abs(lb)) <= Math.abs(shift) * 2.5) continue;
      for (const [s, k] of [[before, (la + shift) / la], [j, (lb - shift) / lb]]) { along[0][s] *= k; along[1][s] *= k; }
      p[i] = p[j] = at;
    }
    a = b;
  }

  // Marks: one for every place where a point is, two where a curve can open.
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => p[a] - p[b]);
  const marks: number[] = [];
  const lo = new Int32Array(n), hi = new Int32Array(n);
  const open: number[] = []; // slices of no length
  for (let a = 0; a < n; ) {
    let b = a;
    while (b < n && p[order[b]] - p[order[a]] < 1.1) b++;
    const group = order.slice(a, b);
    const at = group.reduce((s, i) => s + p[i], 0) / group.length;
    const m = marks.push(at) - 1;
    const wide = group.some((i) => isSeam(i));
    if (wide) { marks.push(at); open.push(m); }
    for (const i of group) {
      lo[i] = m; hi[i] = wide ? m + 1 : m;
      p[i] = at;
    }
    for (const i of group) if (isSeam(i)) { const right = along[0][i] > 0; lo[i] = hi[i] = right ? m : m + 1; lo[next[i]] = hi[next[i]] = right ? m + 1 : m; }
    a = b;
  }
  const K = marks.length - 1;
  const slice = Float64Array.from({ length: K }, (_, k) => marks[k + 1] - marks[k]);
  const stem = new Float64Array(K), flat = new Float64Array(K), all = new Float64Array(K);
  const markAt = (v: number, up: boolean) => { let k = up ? 0 : K; if (up) while (k < K && marks[k] < v - 1.5) k++; else while (k > 0 && marks[k] > v + 1.5) k--; return k; };
  const where = (s: StretchProbe, end: 'a' | 'b') => { const i = s[end], u = end === 'a' ? s.u : s.v; return p[i] + (p[next[i]] - p[i]) * u; };

  for (const s of g.ink) {
    const i = s.a, up = Math.abs(axis ? s.ny : s.nx);
    if (up < 0.985 && !(up > 0.9 && (kind[i] === 'curve' || Math.abs(w[next[i]] - w[i]) < stroke * 0.6))) continue;
    const long = kind[i] === 'seam' ? s.share * 1.5 : s.share;
    const a = where(s, 'a'), b = a + (axis ? s.ny : s.nx) * s.far;
    for (let k = 0; k < K; k++) { const m = (marks[k] + marks[k + 1]) / 2; if (m > Math.min(a, b) && m < Math.max(a, b)) stem[k] += long / 2; }
  }
  for (let i = 0; i < n; i++) {
    if (kind[i] === 'seam') continue;
    const a = Math.min(lo[i], lo[next[i]]), b = Math.max(hi[i], hi[next[i]]);
    const dx = Math.abs(p[next[i]] - p[i]), dy = Math.abs(w[next[i]] - w[i]);
    if (dx < 0.5) continue;
    const level = kind[i] === 'line' ? clamp(1 - (dy / dx) * 3) : 0;
    for (let k = a; k < b; k++) { all[k]++; flat[k] += level; }
  }
  const tip = new Float64Array(K);
  for (const i of tips) { const k = Math.min(lo[i], lo[next[i]]); all[k]++; flat[k]++; tip[k] = Math.max(tip[k], Math.min(Math.abs(p[i] - p[prev[i]]), Math.abs(p[next[next[i]]] - p[i]))); }

  const stems = Float64Array.from(stem, (v) => smooth(across * 0.01, across * 0.05, v));
  const stiff = stems.slice();
  // Rounded ends, small fillets and slanted cuts keep their shape too.
  for (let i = 0; i < n; i++) {
    const du = Math.abs(p[next[i]] - p[i]), dw = Math.abs(w[next[i]] - w[i]);
    if (kind[i] === 'seam' || du > stroke * (kind[i] === 'curve' ? 1 : 0.8) || dw > stroke * (kind[i] === 'curve' ? 0.8 : 1.3) || (kind[i] === 'line' && (du < 1 || dw < 1))) continue;
    for (let k = Math.min(lo[i], lo[next[i]]), b = Math.max(hi[i], hi[next[i]]); k < b; k++) if (slice[k] > 0) stiff[k] = Math.max(stiff[k], 0.85);
  }
  for (const d of g.dots) {
    let a = K, b = 0;
    for (let i = d.from; i < d.to; i++) { a = Math.min(a, lo[i]); b = Math.max(b, hi[i]); }
    for (let k = a; k < b; k++) if (slice[k] > 0) stiff[k] = Math.max(stiff[k], 0.8);
  }

  const gaps = new Map<string, StretchRuler['gaps'][number]>();
  for (const s of g.white) {
    if (Math.abs(axis ? s.ny : s.nx) < 0.92) continue;
    const a = where(s, 'a'), b = a + (axis ? s.ny : s.nx) * s.far;
    const from = markAt(Math.min(a, b), true), to = markAt(Math.max(a, b), false);
    if (to <= from) continue;
    // White is never stiff, whatever small thing sticks into it.
    const slack = () => { let l = 0; for (let k = from; k < to; k++) l += slice[k] * (1 - stiff[k]); return l; };
    if (slack() < s.far * 0.45) for (let k = from; k < to; k++) stiff[k] = Math.min(stiff[k], Math.max(stems[k], 0.3));
    const loose = slack();
    if (loose > s.far * 0.3) gaps.set(`${from},${to}`, { a: from, b: to, need: airFor(s.far / stroke) });
  }
  // The blunt tip of an A or V is as wide as its strokes need it, not as wide as the letter.
  /** The next side along that is more than a rounded corner. */
  const beyond = (i: number, to: Int32Array) => { let k = to[i]; for (let c = 0; c < 2 && kind[k] === 'curve' && Math.hypot(p[next[k]] - p[k], w[next[k]] - w[k]) < stroke * 0.9; c++) k = to[k]; return k; };
  const leans = (i: number) => { const j = next[i], u = Math.abs(p[j] - p[i]) / (Math.hypot(p[j] - p[i], w[j] - w[i]) || 1); return u > 0.12 && u < 0.97 && Math.abs(w[j] - w[i]) > stroke; };
  for (let i = 0; i < n; i++) {
    const j = next[i];
    if (kind[i] !== 'line' || Math.abs(w[j] - w[i]) > 1 || Math.abs(p[j] - p[i]) > stroke * 3) continue;
    if (leans(beyond(i, prev)) && leans(beyond(i, next))) for (let k = Math.min(lo[i], lo[j]), b = Math.max(hi[i], hi[j]); k < b; k++) if (slice[k] > 0) stiff[k] = Math.max(stiff[k], 0.97);
  }
  // Only a single stem may have nothing that gives. Anything wider has a weakest place: its slopes.
  if (slice.reduce((s, l, k) => s + l * (1 - stiff[k]) ** 2, 0) < stroke * 0.1 && (axis ? g.height : g.width) > stroke * 3) for (let k = 0; k < K; k++) if (stem[k] < across * 0.35) stiff[k] = Math.min(stiff[k], 0.4);
  const give = Float64Array.from(slice, (l, k) => {
    const level = all[k] ? 0.35 + 0.65 * (flat[k] / all[k]) : 0.3; // empty between two loose parts: they should stay together
    // A rounded end does not open: that would make its stroke wider.
    return l > 0 ? l * (1 - stiff[k]) ** 2 * level : tip[k] > stroke * 0.8 ? tip[k] * level * 0.8 : 0;
  });
  const runs: StretchRuler['runs'] = [];
  for (let k = 0; k < K; ) {
    if (stiff[k] > 0.5) { k++; continue; }
    let b = k;
    while (b < K && stiff[b] <= 0.5) b++;
    runs.push({ a: k, b });
    k = b;
  }
  return { slice, stiff, give, lo, hi, gaps: [...gaps.values()], runs };
}

/** Try the letter at ever more extreme sizes and note where it stops holding together. */
function stretchLimits(g: StretchGlyph, mark: boolean, rough: number[][]) {
  const pen = new StretchPen();
  const { width: W, height: H, stroke } = g, own = W / H;
  /** 0 = broken, 1 = whole. `thin`, `lumps`: how much of that is allowed. */
  const holds = (w: number, h: number, thin: number, lumps: number) => {
    const s = pen.shape(g, w, h, 1, 1);
    if (s.thin < thin || s.air < 0.5 || s.lumps > lumps) return false;
    for (let i = 0; i < g.n; i++) if (Math.max(-pen.X[i], pen.X[i] - w, -pen.Y[i], pen.Y[i] - h) > stroke * 0.2) return false;
    return !pen.crossed(g);
  };
  const [rx, ry] = g.rulers;
  const soft = (r: StretchRuler) => r.give.reduce((a, b) => a + b, 0);
  // How much of the letter leans or bends: that part looks odd first.
  let lean = 0, all = 0;
  for (let i = 0; i < g.n; i++) {
    if (g.kind[i] === 'seam') continue;
    const dx = Math.abs(g.x[g.next[i]] - g.x[i]), dy = Math.abs(g.y[g.next[i]] - g.y[i]), l = Math.hypot(dx, dy);
    all += l;
    if (l > stroke * 0.8) lean += l * smooth(0.06, 0.3, Math.min(dx, dy) / (l || 1)) * (g.kind[i] === 'curve' && g.ax[i] * g.ay[i] === 0 && g.bx[i] * g.by[i] === 0 ? 0.15 : 1); // a quarter round is fine
  }
  const most = 4.6 - 2 * smooth(0.02, 0.5, lean / (all || 1));
  const rigid = [mark || soft(rx) < stroke * 0.05, soft(ry) < stroke * 0.05];

  g.narrow = rigid[0];
  g.flat = rigid[1] && !rigid[0];

  /** Walk away from the natural size along one axis for as long as the letter holds. */
  const reach = (axis: 0 | 1) => {
    let best = 1;
    if (rigid[axis]) return best;
    for (const k of [1.25, 1.6, 2, 2.6, 3.4, 4.6]) {
      const q = Math.min(k, most);
      if (!holds(axis ? W : W * q, axis ? H * q : H, 0, 0.09) || !holds(axis ? W * STRETCH_BIG : W * q * STRETCH_BIG, axis ? H * q * STRETCH_BIG : H * STRETCH_BIG, 0, 0.09)) break;
      best = q;
      if (q < k) break;
    }
    return best;
  };
  // Correct the strokes fully if the outline can take it, less if not. Without any correction points only
  // slide along the rulers, which cannot turn anything inside out.
  let score = 0;
  const { ratio } = g;
  const range = [1, 1];
  let best = -1;
  for (const trust of [1, 0.6, 0.25, 0]) {
    g.trust = trust;
    if (!holds(W, H, 0, 0.12) || !holds(W * STRETCH_BIG, H * STRETCH_BIG, 0, 0.12)) continue;
    const wide = reach(0), tall = reach(1);
    const now = Math.min(wide, most * 0.7) * Math.min(tall, most * 0.7) * (0.5 + trust / 2);
    if (now > score * 1.15) { score = now; best = trust; range[0] = wide; range[1] = tall; }
    if (wide > most * 0.6 && tall > most * 0.6) break;
  }
  g.trust = Math.max(0, best);
  if (best >= 0) {
    // What held along the way has to hold in between as well, at any size.
    const sound = (q: number, axis: 0 | 1, big: number) => holds((axis ? W : W * q) * big, (axis ? H * q : H) * big, big < 1 ? 0.42 : 0, 0.12);
    for (const axis of [0, 1] as const) {
      while (range[axis] > 1.05 && ![0.15, 0.35, 0.6, 0.8, 1].every((f) => sound(range[axis] ** f, axis, 1) && sound(range[axis] ** f, axis, 1.3) && sound(range[axis] ** f, axis, STRETCH_BIG))) range[axis] **= 0.8;
      if (range[axis] <= 1.05) range[axis] = 1;
    }
    // And once more at five steps from the narrowest to the widest.
    const steps = () => [0, 0.25, 0.5, 0.75, 1].every((f) => {
      const q = range[1] ** (f - 1) * range[0] ** f;
      return [1, STRETCH_BIG].every((big) => sound(Math.max(q, 1 / q), q < 1 ? 1 : 0, big));
    });
    for (let i = 0; i < 6 && !steps(); i++) { range[0] **= 0.85; range[1] **= 0.85; }
    ratio[0] = own / range[1]; ratio[1] = own * range[0];
    for (const size of [0.85, 0.72, 0.6, 0.5]) {
      if (![0, 0.25, 0.5, 0.75, 1].every((f) => sound(range[0] ** f, 0, size) && sound(range[1] ** f, 1, size))) break;
      g.small = size;
    }
  }
  // A letter that hardly moves is better scaled as a whole: a quarter either way goes unnoticed.
  if (!mark && !rigid[0] && range[0] * range[1] < 1.5) {
    g.plain = true;
    ratio[0] = own / 1.35; ratio[1] = own * 1.35;
    g.small = 1;
    // Reading it as curves may have let two parts touch. Then keep the traced outline as it is.
    pen.shape(g, W, H, 1, 0);
    if (pen.crossed(g, stroke * 0.005) && rough.length) stretchAsTraced(g, rough);
  }
}

/** Straight from the tracing: many short lines. Only good for scaling, but exactly what the font draws. */
function stretchAsTraced(g: StretchGlyph, loops: number[][]) {
  const n = loops.reduce((s, l) => s + l.length / 2, 0);
  const x: number[] = [], y: number[] = [], next: number[] = [];
  g.starts = [];
  for (const l of loops) {
    const from = x.length;
    g.starts.push(from);
    for (let i = 0; i < l.length; i += 2) { x.push(l[i]); y.push(l[i + 1]); next.push(x.length); }
    next[next.length - 1] = from;
  }
  g.starts.push(n);
  g.n = n;
  g.x = Float64Array.from(x); g.y = Float64Array.from(y); g.next = Int32Array.from(next);
  g.kind = x.map(() => 'line');
  g.ax = new Float64Array(n); g.ay = new Float64Array(n); g.bx = new Float64Array(n); g.by = new Float64Array(n);
  g.ink = []; g.white = []; g.dots = [];
}

/* ---- drawing ------------------------------------------------------------------------------------ */

/** Draws stretched glyphs. Holds the scratch space they share. */
class StretchPen {
  X = new Float64Array(0);
  Y = new Float64Array(0);
  private H = [new Float64Array(0), new Float64Array(0), new Float64Array(0), new Float64Array(0)];
  private inset = new Float64Array(0);
  private seen = new Float64Array(0);
  private fit = new Float64Array(0);
  private marks = [new Float64Array(0), new Float64Array(0)];
  private len = new Float64Array(0);
  private p = [0, 0];
  private q = [0, 0];

  /** Lay one ruler out at length `want`. Returns how much of the needed white there is (1 = enough). */
  private lay(r: StretchRuler, want: number, scale: number, stroke: number, thin: number, out: Float64Array): number {
    const K = r.slice.length, { len } = this;
    let firm = 0, soft = 0, give = 0;
    for (let k = 0; k < K; k++) { len[k] = r.slice[k] * (1 - r.stiff[k]) * scale; firm += r.slice[k] * r.stiff[k] * scale * thin; give += r.give[k]; }
    const stem = (k: number) => r.slice[k] * r.stiff[k] * scale * thin;
    // Gaps that are too tight from the start open up first.
    for (const gap of r.gaps) {
      let rigid = 0, loose = 0;
      for (let k = gap.a; k < gap.b; k++) { rigid += stem(k); loose += len[k]; }
      const need = gap.need * stroke * scale * thin - rigid;
      if (loose < need && loose > 0) for (let k = gap.a; k < gap.b; k++) len[k] *= need / loose;
    }
    for (let k = 0; k < K; k++) soft += len[k];
    const space = want - firm;
    let off = 0;
    if (space >= soft) {
      const extra = space - soft;
      if (give > stroke * 0.05) for (let k = 0; k < K; k++) len[k] += (extra * r.give[k]) / give;
      else off = extra / 2; // nothing here can grow: a single stem keeps its width and stands in the middle
    } else {
      // Not enough room: all gaps shrink alike, except those already as tight as they may be.
      const width = this.width;
      if (width.length < K) this.width = new Float64Array(K * 2);
      this.width.fill(0, 0, K);
      const note = (a: number, b: number) => { let l = 0; for (let k = a; k < b; k++) l += len[k]; for (let k = a; k < b; k++) this.width[k] = this.width[k] ? Math.min(this.width[k], l) : l; };
      for (const gap of r.gaps) note(gap.a, gap.b);
      for (const run of r.runs) { let l = 0; for (let k = run.a; k < run.b; k++) l += len[k]; for (let k = run.a; k < run.b; k++) this.width[k] ||= l; }
      const tight = AIR * stroke * scale * thin;
      const part = (k: number, m: number) => Math.min(1, Math.max(tight / (this.width[k] || 1), m));
      let lo = 0, hi = 1;
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        let sum = 0;
        for (let k = 0; k < K; k++) sum += len[k] * part(k, mid);
        if (sum > space) hi = mid; else lo = mid;
      }
      let sum = 0;
      for (let k = 0; k < K; k++) { len[k] *= part(k, lo); sum += len[k]; }
      const left = Math.max(0, space) / (sum || 1);
      for (let k = 0; k < K; k++) len[k] *= Math.min(1.5, left);
    }
    let at = off;
    out[0] = at;
    for (let k = 0; k < K; k++) out[k + 1] = at += len[k] + stem(k);
    // Even without any soft part the ink never leaves its box.
    if (at > want + 0.01) for (let k = 0; k <= K; k++) out[k] *= want / at;
    let air = 1;
    for (const gap of r.gaps) air = Math.min(air, (out[gap.b] - out[gap.a]) / (gap.need * stroke * scale * thin));
    return air;
  }
  private width = new Float64Array(64);

  /** Fit the glyph to a w × h box at the origin. `scale` = size of its strokes against the traced ones. */
  shape(g: StretchGlyph, w: number, h: number, scale: number, lock: number): { thin: number; air: number; lumps: number } {
    const { n } = g;
    if (this.X.length < n) {
      this.X = new Float64Array(n); this.Y = new Float64Array(n);
      this.H = this.H.map(() => new Float64Array(n));
      this.inset = new Float64Array(n * 2); this.seen = new Float64Array(n * 2); this.fit = new Float64Array(n * 5);
    }
    if (g.plain || lock <= 0) {
      const { X, Y, H } = this, sx = w / g.width, sy = h / g.height;
      for (let i = 0; i < n; i++) { X[i] = g.x[i] * sx; Y[i] = g.y[i] * sy; H[0][i] = g.ax[i] * sx; H[1][i] = g.ay[i] * sy; H[2][i] = g.bx[i] * sx; H[3][i] = g.by[i] * sy; }
      return { thin: 1, air: 1, lumps: 0 };
    }
    const [rx, ry] = g.rulers;
    const K = Math.max(rx.slice.length, ry.slice.length);
    if (this.len.length < K) { this.len = new Float64Array(K); this.marks = [new Float64Array(K + 1), new Float64Array(K + 1)]; }
    const [mx, my] = this.marks;
    const lay = (t: number) => Math.min(this.lay(rx, w, scale, g.stroke, t, mx), this.lay(ry, h, scale, g.stroke, t, my));
    let thin = 1;
    if (lay(1) < 1) {
      let lo = THIN, hi = 1;
      for (let i = 0; i < 6; i++) { const mid = (lo + hi) / 2; if (lay(mid) < 1) hi = mid; else lo = mid; }
      thin = lo;
      lay(thin);
    }
    let air = this.place(g, scale, thin);
    if (air < 1 && thin > THIN) {
      // A slanted gap is still too tight: the same rule, once more for the whole letter.
      thin = Math.max(THIN, thin * Math.max(0.55, (air * AIR + 1) / (AIR + 1)));
      lay(thin);
      air = this.place(g, scale, thin);
    }
    if (lock < 1) {
      const { X, Y, H } = this, sx = w / g.width, sy = h / g.height;
      for (let i = 0; i < n; i++) {
        X[i] = g.x[i] * sx + (X[i] - g.x[i] * sx) * lock; Y[i] = g.y[i] * sy + (Y[i] - g.y[i] * sy) * lock;
        H[0][i] = g.ax[i] * sx + (H[0][i] - g.ax[i] * sx) * lock; H[1][i] = g.ay[i] * sy + (H[1][i] - g.ay[i] * sy) * lock;
        H[2][i] = g.bx[i] * sx + (H[2][i] - g.bx[i] * sx) * lock; H[3][i] = g.by[i] * sy + (H[3][i] - g.by[i] * sy) * lock;
      }
    }
    // How much of the outline belongs to a stroke of the wrong weight.
    let wrong = 0, all = 1e-9;
    for (const s of g.ink) {
      const k = this.span(g, s, 1) / (s.far * scale * thin);
      wrong += s.share * clamp(Math.max(k - 1.2, (0.8 - k) * 1.5));
      all += s.share;
    }
    return { thin, air, lumps: wrong / all };
  }

  /** Direction of a side as it lies now. */
  private dir(g: StretchGlyph, i: number, u: number, out: number[]) {
    const { X, Y, H } = this, j = g.next[i];
    if (g.kind[i] === 'seam') { out[0] = g.ax[i]; out[1] = g.ay[i]; return; }
    let dx = X[j] - X[i], dy = Y[j] - Y[i];
    if (g.kind[i] === 'curve') {
      if (u === 0) { if (H[0][i] || H[1][i]) { dx = H[0][i]; dy = H[1][i]; } }
      else if (u === 1) { if (H[2][i] || H[3][i]) { dx = -H[2][i]; dy = -H[3][i]; } }
      else {
        const v = 1 - u, a = v * v - 2 * v * u, b = 2 * v * u - u * u, c = 2 * v * u;
        dx = c * dx + a * H[0][i] + b * H[2][i]; dy = c * dy + a * H[1][i] + b * H[3][i];
      }
    }
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) { out[0] = g.ax[i] || 1; out[1] = g.ay[i]; } else { out[0] = dx / l; out[1] = dy / l; }
  }

  /** How far apart the two ends of a probe are now, seen from its first side: across the ink (1) or across the white (-1). */
  private span(g: StretchGlyph, s: StretchProbe, outward: number): number {
    const { X, Y, H, p, q } = this;
    this.dir(g, s.a, s.u, p);
    const nx = -p[1] * outward, ny = p[0] * outward;
    spotOn(g, X, Y, H, s.a, s.u, p); spotOn(g, X, Y, H, s.b, s.v, q);
    return (q[0] - p[0]) * nx + (q[1] - p[1]) * ny;
  }

  /** Points from the rulers, then every side moved until its stroke measures right. Returns the tightest gap against what it should be. */
  private place(g: StretchGlyph, scale: number, thin: number): number {
    const { n, kind, next, prev } = g;
    const { X, Y, H, inset, seen, p, q } = this;
    const [mx, my] = this.marks;
    const [rx, ry] = g.rulers;
    for (let i = 0; i < n; i++) { X[i] = (mx[rx.lo[i]] + mx[rx.hi[i]]) / 2; Y[i] = (my[ry.lo[i]] + my[ry.hi[i]]) / 2; }
    this.bend(g, scale * thin);
    const want = scale * thin;

    inset.fill(0, 0, n * 2); seen.fill(0, 0, n * 2); this.fit.fill(0, 0, n * 5); // two per side: where it starts and where it ends
    const dir = (i: number, u: number, out: number[]) => this.dir(g, i, u, out);
    const span = (s: StretchProbe, outward: number) => this.span(g, s, outward);
    const ends = (s: StretchProbe) => (kind[s.a] === 'curve' ? (s.u < 0.3 ? 1 : s.u > 0.7 ? 2 : 0) : 3);
    for (const s of g.ink) {
      const e = ends(s), free = g.free[s.a] / (g.free[s.a] + g.free[s.b]);
      const d = (span(s, 1) - s.far * want) * free, k = s.a * 2;
      if (e === 3) { const f = this.fit, i = s.a * 5; f[i] += s.share; f[i + 1] += s.share * s.u; f[i + 2] += s.share * s.u * s.u; f[i + 3] += s.share * d; f[i + 4] += s.share * d * s.u; continue; }
      if (e & 1) { inset[k] += d * s.share; seen[k] += s.share; }
      if (e & 2) { inset[k + 1] += d * s.share; seen[k + 1] += s.share; }
    }
    for (let k = 0; k < n * 2; k++) if (seen[k]) inset[k] /= seen[k];
    // A straight side may need more at one end than at the other; it turns a little then, and stays straight.
    for (let i = 0; i < n; i++) {
      const f = this.fit, m = f[i * 5];
      if (kind[i] === 'curve' || !m) continue;
      const mu = f[i * 5 + 1] / m, md = f[i * 5 + 3] / m, vu = f[i * 5 + 2] / m - mu * mu;
      const j = next[i], level = g.x[i] === g.x[j] || g.y[i] === g.y[j]; // upright stays upright
      const slope = vu > 0.02 && !level ? (f[i * 5 + 4] / m - mu * md) / vu : 0;
      inset[i * 2] = md - slope * mu; inset[i * 2 + 1] = md + slope * (1 - mu);
      seen[i * 2] = seen[i * 2 + 1] = 1;
    }
    for (let i = 0; i < n; i++) if (kind[i] === 'curve') { if (!seen[i * 2] && seen[i * 2 + 1]) inset[i * 2] = inset[i * 2 + 1] / 2; else if (!seen[i * 2 + 1] && seen[i * 2]) inset[i * 2 + 1] = inset[i * 2] / 2; }
    // Never grow a stroke into the white next to it.
    const limit = g.stroke * want;
    for (const s of g.white) {
      const ka = s.a * 2 + (s.u > 0.5 ? 1 : 0), kb = s.b * 2 + (s.v > 0.5 ? 1 : 0);
      if (inset[ka] >= 0 && inset[kb] >= 0) continue;
      const short = airFor(s.far / g.stroke) * limit - (span(s, -1) + inset[ka] + inset[kb]);
      if (short <= 0) continue;
      const a = Math.max(0, -inset[ka]), b = Math.max(0, -inset[kb]), k = Math.min(1, short / (a + b));
      for (const [i, d] of [[s.a, a * k], [s.b, b * k]]) { if (kind[i] === 'curve') inset[i === s.a ? ka : kb] += d; else { inset[i * 2] += d; inset[i * 2 + 1] += d; } }
    }

    // Move the points to where the moved sides meet.
    const { mX, mY } = this.room(n);
    for (let i = 0; i < n; i++) {
      const a = prev[i];
      let da = inset[a * 2 + 1], db = inset[i * 2];
      mX[i] = mY[i] = 0;
      if (!da && !db) continue;
      dir(a, 1, p); dir(i, 0, q);
      const ax = -p[1], ay = p[0], bx = -q[1], by = q[0];
      const det = ax * by - ay * bx;
      if (g.corner[i] && Math.abs(det) > 0.1) {
        // Both sides as they will lie, and the point where they cross.
        const turned = (k: number) => {
          if (kind[k] !== 'line') return;
          const j = next[k], d = inset[k * 2 + 1] - inset[k * 2], l = Math.hypot(X[j] - X[k], Y[j] - Y[k]) || 1;
          const s = d / l, c = Math.hypot(1, s), tx = p[0], ty = p[1];
          p[0] = (tx - ty * s) / c; p[1] = (ty + tx * s) / c;
        };
        const ox = ax * da, oy = ay * da, ux = bx * db, uy = by * db;
        turned(a);
        const cx = p[0], cy = p[1];
        p[0] = q[0]; p[1] = q[1];
        turned(i);
        const cross = cx * p[1] - cy * p[0];
        if (Math.abs(cross) > 0.08) {
          const s = ((ux - ox) * p[1] - (uy - oy) * p[0]) / cross;
          const vx = ox + cx * s, vy = oy + cy * s, l = Math.hypot(vx, vy), most = 3.2 * Math.max(Math.abs(da), Math.abs(db));
          const k = l > most ? most / l : 1;
          mX[i] = vx * k; mY[i] = vy * k;
          continue;
        }
      }
      if (g.corner[i] && ax * bx + ay * by < 0) continue; // a needle: leave its tip
      if (kind[a] !== 'curve' && kind[i] === 'curve') db = da; else if (kind[i] !== 'curve' && kind[a] === 'curve') da = db;
      else if (!seen[a * 2 + 1]) da = db; else if (!seen[i * 2]) db = da;
      const d = (da + db) / 2, l = Math.hypot(ax + bx, ay + by) || 1;
      mX[i] = ((ax + bx) / l) * d; mY[i] = ((ay + by) / l) * d;
    }
    // Moving points may shorten a side, but never turn it round.
    for (let round = 0; round < 2; round++) for (let i = 0; i < n; i++) {
      if (kind[i] === 'seam') continue;
      const j = next[i], ox = X[j] - X[i], oy = Y[j] - Y[i], l = Math.hypot(ox, oy);
      const less = -((mX[j] - mX[i]) * ox + (mY[j] - mY[i]) * oy) / (l || 1);
      if (less <= l * 0.8) continue;
      const k = (l * 0.8) / less;
      mX[i] *= k; mY[i] *= k; mX[j] *= k; mY[j] *= k;
    }
    for (let i = 0; i < n; i++) { X[i] += mX[i] * g.trust; Y[i] += mY[i] * g.trust; }
    for (const d of g.dots) {
      let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
      for (let i = d.from; i < d.to; i++) { l = Math.min(l, X[i]); r = Math.max(r, X[i]); t = Math.min(t, Y[i]); b = Math.max(b, Y[i]); }
      for (let i = d.from; i < d.to; i++) { X[i] = (l + r) / 2 + (g.x[i] - d.x) * want; Y[i] = (t + b) / 2 + (g.y[i] - d.y) * want; }
    }
    this.bend(g, want);
    // The middle of a curve: longer or shorter handles bring it to the right distance.
    for (const s of g.ink) {
      const i = s.a;
      if (kind[i] !== 'curve' || s.u !== 0.5) continue;
      const rest = (span(s, 1) - s.far * want) / 2;
      dir(i, 0.5, p);
      const lift = (H[0][i] + H[2][i]) * -p[1] + (H[1][i] + H[3][i]) * p[0];
      if (Math.abs(lift) < limit * 0.15) continue;
      const k = 1 + clamp((rest * 8) / 3 / lift, -0.22, 0.22);
      for (const v of H) v[i] *= k;
    }
    let air = 1;
    for (const s of g.white) {
      let room = span(s, -1);
      if (room < 0) room = Math.hypot(q[0] - p[0], q[1] - p[1]); // the sides turned past one another: no longer opposite, but still apart
      air = Math.min(air, room / (airFor(s.far / g.stroke) * limit));
    }
    return air;
  }

  /** Handles follow their curve: each is scaled with the box its curve spans, and both sides of a smooth point stay in line. */
  private bend(g: StretchGlyph, scale: number) {
    const { n, kind, next, prev } = g;
    const { X, Y, H } = this;
    for (let i = 0; i < n; i++) {
      if (kind[i] !== 'curve') { H[0][i] = H[1][i] = H[2][i] = H[3][i] = 0; continue; }
      const j = next[i], dx = g.x[j] - g.x[i], dy = g.y[j] - g.y[i];
      const sx = Math.abs(dx) > 0.8 ? Math.max(0, (X[j] - X[i]) / dx) : scale, sy = Math.abs(dy) > 0.8 ? Math.max(0, (Y[j] - Y[i]) / dy) : scale;
      H[0][i] = g.ax[i] * sx; H[1][i] = g.ay[i] * sy; H[2][i] = g.bx[i] * sx; H[3][i] = g.by[i] * sy;
    }
    for (let i = 0; i < n; i++) {
      const a = prev[i];
      if (g.corner[i] || (kind[a] !== 'curve' && kind[i] !== 'curve')) continue;
      let ux = -H[2][a], uy = -H[3][a], vx = H[0][i], vy = H[1][i];
      const la = Math.hypot(ux, uy), lb = Math.hypot(vx, vy);
      if (kind[a] === 'line') { ux = X[i] - X[a]; uy = Y[i] - Y[a]; } else if (kind[a] === 'seam') { ux = g.ax[a]; uy = g.ay[a]; }
      if (kind[i] === 'line') { vx = X[next[i]] - X[i]; vy = Y[next[i]] - Y[i]; } else if (kind[i] === 'seam') { vx = g.ax[i]; vy = g.ay[i]; }
      const lu = Math.hypot(ux, uy) || 1, lv = Math.hypot(vx, vy) || 1;
      const ka = kind[a] !== 'curve' ? 1 : kind[i] !== 'curve' ? 0 : lu, kb = kind[i] !== 'curve' ? 1 : kind[a] !== 'curve' ? 0 : lv;
      const tx = (ux / lu) * ka + (vx / lv) * kb, ty = (uy / lu) * ka + (vy / lv) * kb, l = Math.hypot(tx, ty);
      if (l < 1e-6) continue;
      if (kind[a] === 'curve') { H[2][a] = (-tx / l) * la; H[3][a] = (-ty / l) * la; }
      if (kind[i] === 'curve') { H[0][i] = (tx / l) * lb; H[1][i] = (ty / l) * lb; }
    }
    // A handle never reaches past the far end of its own curve: that would put a bulge there.
    for (let i = 0; i < n; i++) {
      if (kind[i] !== 'curve') continue;
      const w = Math.abs(X[next[i]] - X[i]) + scale, h = Math.abs(Y[next[i]] - Y[i]) + scale;
      for (const e of [0, 2]) {
        const k = Math.min(1, w / (Math.abs(H[e][i]) || 1e-6), h / (Math.abs(H[e + 1][i]) || 1e-6));
        H[e][i] *= k; H[e + 1][i] *= k;
      }
    }
  }

  private moveX = new Float64Array(0);
  private moveY = new Float64Array(0);
  private room(n: number) {
    if (this.moveX.length < n) { this.moveX = new Float64Array(n); this.moveY = new Float64Array(n); }
    return { mX: this.moveX, mY: this.moveY };
  }

  /** Does the outline, as shaped last, run through itself anywhere? */
  crossed(g: StretchGlyph, slack = g.stroke * 0.035): boolean {
    const { X, Y, H, p } = this;
    const px: number[] = [], py: number[] = [], loop: number[] = [], ends: number[] = [];
    for (let c = 0; c + 1 < g.starts.length; c++) {
      for (let i = g.starts[c]; i < g.starts[c + 1]; i++) {
        const cuts = g.kind[i] === 'curve' ? 5 : 1;
        for (let k = 0; k < cuts; k++) {
          spotOn(g, X, Y, H, i, k / cuts, p);
          const m = px.length - 1;
          if (m >= 0 && loop[m] === c && Math.hypot(p[0] - px[m], p[1] - py[m]) < 0.05) continue;
          px.push(p[0]); py.push(p[1]); loop.push(c);
        }
      }
      ends.push(px.length);
    }
    const m = px.length;
    const after = (i: number) => (ends.indexOf(i + 1) >= 0 ? (loop[i] ? ends[loop[i] - 1] : 0) : i + 1);
    const to = Int32Array.from({ length: m }, (_, i) => after(i));
    for (let i = 0; i < m; i++) {
      const a = to[i], l = Math.min(px[i], px[a]), r = Math.max(px[i], px[a]), t = Math.min(py[i], py[a]), b = Math.max(py[i], py[a]);
      for (let j = i + 1; j < m; j++) {
        const c = to[j];
        if (c === i || a === j || Math.max(px[j], px[c]) < l || Math.min(px[j], px[c]) > r || Math.max(py[j], py[c]) < t || Math.min(py[j], py[c]) > b) continue;
        const side = (k: number, u: number, v: number) => (px[v] - px[u]) * (py[k] - py[u]) - (py[v] - py[u]) * (px[k] - px[u]);
        const s1 = side(j, i, a), s2 = side(c, i, a), s3 = side(i, j, c), s4 = side(a, j, c);
        // Parts that touch by design graze each other by a hair. Only count what the eye could see.
        const e1 = slack * Math.hypot(px[a] - px[i], py[a] - py[i]), e2 = slack * Math.hypot(px[c] - px[j], py[c] - py[j]);
        if (((s1 > e1 && s2 < -e1) || (s1 < -e1 && s2 > e1)) && ((s3 > e2 && s4 < -e2) || (s3 < -e2 && s4 > e2))) return true;
      }
    }
    return false;
  }

  /** Add the glyph, fitted to a box, to the current path. `lock` = 1 keeps the weight of its strokes, 0 scales them along. */
  draw(ctx: CanvasRenderingContext2D, g: StretchGlyph, x: number, y: number, w: number, h: number, scale: number, lock: number) {
    this.shape(g, w, h, scale, lock);
    const { X, Y, H } = this;
    for (let c = 0; c + 1 < g.starts.length; c++) {
      const from = g.starts[c], end = g.starts[c + 1];
      ctx.moveTo(x + X[from], y + Y[from]);
      for (let i = from; i < end; i++) {
        const j = g.next[i];
        if (g.kind[i] === 'curve') ctx.bezierCurveTo(x + X[i] + H[0][i], y + Y[i] + H[1][i], x + X[j] + H[2][i], y + Y[j] + H[3][i], x + X[j], y + Y[j]);
        else ctx.lineTo(x + X[j], y + Y[j]);
      }
      ctx.closePath();
    }
  }
}

/* ========================================================================= pieces/stretch/face */

/**
 * A typeface with no fixed proportions: A to Z, the figures and a few marks, each a recipe that takes a
 * box and two stroke weights and draws the letter that belongs in it, from sliver to billboard.
 *
 * Every recipe obeys the same rules, which is what makes them one face at any width:
 *   Terminals are cut level. Rounds have flat sides as soon as there is room for them.
 *   Uprights weigh `v`, levels weigh `b`. A slope weighs whatever a broad nib would give at its angle.
 *   Inner curves are rounder than concentric ones would be, so that a bend is never thinner than its ends.
 */
type StretchRecipe = (q: StretchQuill, w: number, h: number, v: number, b: number) => void;

/** Horizontal width of a slope that runs `dx` over `dy`, drawn with a nib of v by b. */
const stretchNib = (v: number, b: number, dx: number, dy: number) => Math.hypot(v, (b * dx) / Math.max(1e-6, dy));
/** The smaller of the two, with a soft shoulder: weights must not jump while a letter is being stretched. */
const stretchSoftMin = (a: number, b: number) => (a * b) / (a ** 5 + b ** 5) ** 0.2;

/** Writes a path in the letter's own coordinates. `turned` draws it upside down: 9 is a 6. */
class StretchQuill {
  private ctx!: CanvasRenderingContext2D;
  private x = 0;
  private y = 0;
  private d = 1;
  /** Tension of the curves: 0.55 is a circle, 1 a square. */
  k = 0.6;
  /** Longest a corner may be, against its other side. Shorter ones leave longer flats. */
  reach = 1.3;

  to(ctx: CanvasRenderingContext2D, x: number, y: number, square: number) {
    this.ctx = ctx; this.x = x; this.y = y; this.d = 1;
    this.k = 0.59 + square * 0.2;
    this.reach = 1.45 - square * 0.75;
  }
  turned(w: number, h: number) { this.x += w; this.y += h; this.d = -1; }
  move(x: number, y: number) { this.ctx.moveTo(this.x + x * this.d, this.y + y * this.d); }
  line(x: number, y: number) { this.ctx.lineTo(this.x + x * this.d, this.y + y * this.d); }
  curve(a: number, b: number, c: number, d: number, e: number, f: number) {
    const { x, y, d: s } = this;
    this.ctx.bezierCurveTo(x + a * s, y + b * s, x + c * s, y + d * s, x + e * s, y + f * s);
  }
  shut() { this.ctx.closePath(); }
  /** Clockwise, like everything that is ink. */
  poly(...p: number[]) {
    this.move(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) this.line(p[i], p[i + 1]);
    this.shut();
  }
  box(x: number, y: number, w: number, h: number) { this.poly(x, y, x + w, y, x + w, y + h, x, y + h); }

  /**
   * A corner between the upright x = sx and the level y = ey, whose inside lies towards (dx, dy).
   * `rise`: from the upright to the level, otherwise back. `cut`: the stroke ends at this height,
   * on the upright or, in a low wide letter, part of the way round the bend.
   */
  turn(sx: number, ey: number, dx: number, dy: number, rx: number, ry: number, rise: boolean, cut?: number, start = false) {
    const { k } = this;
    const y0 = ey + dy * ry, y1 = ey + dy * ry * (1 - k), x2 = sx + dx * rx * (1 - k), x3 = sx + dx * rx;
    // From the upright (u = 0) to the level (u = 1).
    let u = 0;
    if (cut !== undefined && (cut - y0) * dy < 0) {
      let lo = 0, hi = 1;
      for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2, n = 1 - m; if ((n * n * n * y0 + 3 * n * n * m * y1 + (3 * n * m * m + m * m * m) * ey - cut) * dy > 0) lo = m; else hi = m; }
      u = lo;
    }
    // The part of the curve from u to 1.
    const n = 1 - u;
    const ax = n * sx + u * sx, ay = n * y0 + u * y1, bx = n * sx + u * x2, by = n * y1 + u * ey, cx = n * x2 + u * x3;
    const px = n * ax + u * bx, py = n * ay + u * by, qx = n * bx + u * cx, qy = n * by + u * ey;
    const sX = n * px + u * qx, sY = n * py + u * qy;
    const go = start ? 'move' : 'line';
    if (rise) {
      if (cut !== undefined && !u) { this[go](sx, cut); this.line(sx, y0); } else this[go](sX, sY);
      this.curve(qx, qy, cx, ey, x3, ey);
    } else {
      this[go](x3, ey);
      this.curve(cx, ey, qx, qy, sX, sY);
      if (cut !== undefined && !u) this.line(sx, cut);
    }
  }

  /** Corner radii of a round part that fills w × h, outside and inside. */
  round(w: number, h: number, v: number, b: number, half = false) {
    const full = half ? w : w / 2;
    const rx = Math.min(full, (h / 2) * this.reach), ry = Math.min(h / 2, full * this.reach);
    const iw = Math.max(0, half ? w - v : w / 2 - v), ih = Math.max(0, h / 2 - b);
    const a = Math.max(0, rx - v), c = Math.max(0, ry - b);
    return { rx, ry, ix: Math.min(iw, Math.max(a, c * 0.75)), iy: Math.min(ih, Math.max(c, a * 0.75)) };
  }
  ring(x: number, y: number, w: number, h: number, v: number, b: number) {
    const { rx, ry, ix, iy } = this.round(w, h, v, b), r = x + w, d = y + h;
    this.turn(x, y, 1, 1, rx, ry, true, undefined, true);
    this.turn(r, y, -1, 1, rx, ry, false);
    this.turn(r, d, -1, -1, rx, ry, true);
    this.turn(x, d, 1, -1, rx, ry, false);
    this.shut();
    this.turn(x + v, d - b, 1, -1, ix, iy, true, undefined, true);
    this.turn(r - v, d - b, -1, -1, ix, iy, false);
    this.turn(r - v, y + b, -1, 1, ix, iy, true);
    this.turn(x + v, y + b, 1, 1, ix, iy, false);
    this.shut();
  }
  /** The bowl of a D: square on the left, where its stem is. */
  bowl(x: number, y: number, w: number, h: number, v: number, b: number, stem = v) {
    const { rx, ry, ix, iy } = this.round(w - stem, h, v, b, true), r = x + w, d = y + h;
    this.move(x, y);
    this.turn(r, y, -1, 1, rx, ry, false);
    this.turn(r, d, -1, -1, rx, ry, true);
    this.line(x, d);
    this.shut();
    const inner = Math.min(ix, w - stem - v);
    this.move(x + stem, d - b);
    this.turn(r - v, d - b, -1, -1, inner, iy, false);
    this.turn(r - v, y + b, -1, 1, inner, iy, true);
    this.line(x + stem, y + b);
    this.shut();
  }
  /** Open on the right between two heights: C, G. */
  open(w: number, h: number, v: number, b: number, top: number, low: number, flat = 0) {
    const { rx, ry, ix, iy } = this.round(w, h, v, b);
    // `flat`: this much of the lower side is upright, where a bar meets it.
    const oy = Math.min(ry, h - low - flat), jy = Math.max(0, Math.min(iy, h - low - flat - b));
    this.turn(w - v, b, -1, 1, ix, iy, true, top, true);
    this.turn(v, b, 1, 1, ix, iy, false);
    this.turn(v, h - b, 1, -1, ix, iy, true);
    this.turn(w - v, h - b, -1, -1, ix, jy, false, low);
    this.turn(w, h, -1, -1, rx, oy, true, low);
    this.turn(0, h, 1, -1, rx, ry, false);
    this.turn(0, 0, 1, 1, rx, ry, true);
    this.turn(w, 0, -1, 1, rx, ry, false, top);
    this.shut();
  }
  /** The lower half of a 3, and of a 5: a level that starts at x, a bowl on the right, a terminal on the left. */
  hook(x: number, y: number, w: number, h: number, v: number, b: number, cut: number) {
    const { rx, ry, ix, iy } = this.round(w, h, v, b), d = y + h;
    this.move(x, y);
    this.turn(w, y, -1, 1, rx, ry, false);
    this.turn(w, d, -1, -1, rx, ry, true);
    this.turn(0, d, 1, -1, rx, ry, false, cut);
    this.turn(v, d - b, 1, -1, ix, iy, true, cut);
    this.turn(w - v, d - b, -1, -1, ix, iy, false);
    this.turn(w - v, y + b, -1, 1, ix, iy, true);
    this.line(x, y + b);
    this.shut();
  }
  /** One side of the spine of an S: upright at both ends, straight with this `slope` for `flat` either side of (mx, my). */
  spine(x0: number, y0: number, mx: number, my: number, x1: number, y1: number, slope: number, flat: number) {
    const f = Math.sign(x1 - x0) * flat, ax = mx - f, ay = my - f * slope, bx = mx + f, by = my + f * slope;
    const a = (ax - x0) * 0.58, c = (x1 - bx) * 0.58;
    this.line(x0, y0);
    this.curve(x0, y0 + (ay - y0) * 0.62, ax - a, ay - a * slope, ax, ay);
    this.line(bx, by);
    this.curve(bx + c, by + c * slope, x1, y1 + (by - y1) * 0.62, x1, y1);
  }
}

/** The width of a slope that has to leave room for itself: `run` says how far it travels, given its width. */
const stretchSlant = (v: number, b: number, dy: number, most: number, run: (s: number) => number) => {
  let s = Math.min(v, most);
  for (let i = 0; i < 5; i++) s = Math.min(most, stretchNib(v, b, run(s), dy));
  return s;
};

const stretchFace: Record<string, StretchRecipe> = {
  A(q, w, h, v, b) {
    const s = stretchSlant(v, b, h, w * 0.42, (s) => (w - s) / 2);
    const tip = s * 1.04, x = (w - tip) / 2; // x: the run of one leg
    const inner = (y: number) => s + x * (1 - y / h);
    const apex = h * (1 - (w / 2 - s) / x), t = b * 0.88;
    const bar = Math.min(h - t * 1.5, Math.max(h * 0.62, apex + (h - apex) * 0.4)), foot = bar + t;
    q.poly(0, h, x, 0, x + tip, 0, w, h, w - s, h, w - inner(foot), foot, inner(foot), foot, s, h);
    q.poly(w / 2, apex, inner(bar), bar, w - inner(bar), bar); // the other way round: a hole
  },
  B(q, w, h, v, b) {
    const m = h * 0.485;
    q.bowl(0, 0, w - v * 0.14, m + b / 2, v, b);
    q.bowl(0, m - b / 2, w, h - m + b / 2, v, b);
  },
  C(q, w, h, v, b) { q.open(w, h, v, b, h * 0.36, h * 0.64); },
  D(q, w, h, v, b) { q.bowl(0, 0, w, h, v, b); },
  E(q, w, h, v, b) {
    const m = h * 0.49 - b / 2, r = w - v * 0.18;
    q.poly(0, 0, w, 0, w, b, v, b, v, m, r, m, r, m + b, v, m + b, v, h - b, w, h - b, w, h, 0, h);
  },
  F(q, w, h, v, b) {
    const m = h * 0.53 - b / 2, r = w - v * 0.25;
    q.poly(0, 0, w, 0, w, b, v, b, v, m, r, m, r, m + b, v, m + b, v, h, 0, h);
  },
  G(q, w, h, v, b) {
    const m = h * 0.49;
    q.open(w, h, v, b, h * 0.33, m, b);
    const x = Math.min(w * 0.54, w - v * 1.4);
    q.box(x, m, w - x, b);
  },
  H(q, w, h, v, b) { q.box(0, 0, v, h); q.box(w - v, 0, v, h); q.box(v * 0.5, h * 0.49 - b / 2, w - v, b); },
  /** As wide as its stem, until there is room for serifs. */
  I(q, w, h, v, b) {
    const s = Math.min(w, v * 1.06);
    q.box((w - s) / 2, 0, s, h);
    if (w - s > 0.5) { q.box(0, 0, w, b); q.box(0, h - b, w, b); }
  },
  J(q, w, h, v, b) {
    const { rx, ry, ix, iy } = q.round(w, h, v, b), cut = h * 0.62;
    q.move(w - v, 0);
    q.line(w, 0);
    q.turn(w, h, -1, -1, rx, ry, true);
    q.turn(0, h, 1, -1, rx, ry, false, cut);
    q.turn(v, h - b, 1, -1, ix, iy, true, cut);
    q.turn(w - v, h - b, -1, -1, ix, iy, false);
    q.shut();
  },
  K(q, w, h, v, b) {
    q.box(0, 0, v, h);
    const m = h * 0.67, run = w - v, s = stretchSlant(v, b, m, run * 0.8, () => run);
    q.poly(w - s, 0, w, 0, v, m, v, (m * (run - s)) / run);
    // The leg starts from the underside of the arm.
    const x = v + run * 0.1, y = m * 0.9, l = stretchSlant(v, b, h - y, run * 0.8, (l) => w - l - x);
    const dx = w - l - x, dy = h - y, t = (h / (dy + (dx * m) / run)) * 1.02;
    q.poly(x - dx * 0.02, y - dy * 0.02, w - dx * t, h - dy * t, w, h, w - l, h);
  },
  L(q, w, h, v, b) { q.poly(0, 0, v, 0, v, h - b, w, h - b, w, h, 0, h); },
  M(q, w, h, v, b) {
    const s = stretchSlant(v * 0.92, b * 0.92, h, w * 0.3, (s) => w / 2 - s);
    const top = Math.max(v, s) * 1.03, tip = s * 0.5, run = w / 2 - tip - (top - s);
    const vee = (h * (w / 2 - top)) / run, at = (h * (v - top + s)) / run;
    q.poly(0, 0, top, 0, w / 2, vee, w - top, 0, w, 0, w, h, w - v, h, w - v, at, w / 2 + tip, h, w / 2 - tip, h, v, at, v, h, 0, h);
  },
  N(q, w, h, v, b) {
    const s = stretchSlant(v, b, h, w * 0.46, (s) => w - s);
    const top = Math.max(s, v) * 1.02, run = w - top * 2 + s, at = (h * (v - top + s)) / run;
    q.poly(0, 0, top, 0, w - v, h - at, w - v, 0, w, 0, w, h, w - top, h, v, at, v, h, 0, h);
  },
  O(q, w, h, v, b) { q.ring(0, 0, w, h, v, b); },
  P(q, w, h, v, b) { q.bowl(0, 0, w, h * 0.58, v, b); q.box(0, 0, v, h); },
  Q(q, w, h, v, b) {
    q.ring(0, 0, w, h, v, b);
    const y = h * 0.66, run = Math.min(w * 0.24, (h - y) * 0.8), s = stretchSlant(v, b, h - y, w * 0.4, () => run), x = w - s - run;
    q.poly(x, y, x + s, y, w, h, w - s, h);
  },
  R(q, w, h, v, b) {
    const m = h * 0.55, low = m - b, from = v * 0.5;
    q.bowl(0, 0, w - v * 0.12, m, v, b);
    q.box(0, 0, v, h);
    // The leg comes out of the bar and goes straight down.
    const { rx, ry, ix, iy } = q.round(w, (h - low) * 1.3, v, b), c = Math.min(rx, w - from), d = Math.min(ix, w - v - from);
    q.move(from, low);
    q.turn(w, low, -1, 1, c, ry, false);
    q.line(w, h);
    q.line(w - v, h);
    q.turn(w - v, m, -1, 1, Math.max(0, d), iy, true);
    q.line(from, m);
    q.shut();
  },
  S(q, w, h, v, b) {
    const { rx, ry, ix, iy } = q.round(w, (h + b) / 2, v, b), cut = h * 0.32, c = h / 2;
    const slope = clamp((Math.min(c - b * 1.5 - iy, iy * 1.5) / Math.max(1, w / 2 - v)) * 0.36, 0, 0.8);
    const t = Math.hypot(b, v * slope) * 1.03; // height of the spine in the middle
    const short = Math.min(c - t / 2 - b - iy, iy * 1.6), long = Math.min(c + t / 2 - ry, ry * 1.5), flat = Math.max(0, w / 2 - v - rx * 1.1);
    q.turn(w - v, b, -1, 1, ix, iy, true, cut, true);
    q.turn(v, b, 1, 1, ix, iy, false);
    q.spine(v, c - t / 2 - short, w / 2, c - t / 2, w, c - t / 2 + long, slope, flat);
    q.turn(w, h, -1, -1, rx, ry, true);
    q.turn(0, h, 1, -1, rx, ry, false, h - cut);
    q.turn(v, h - b, 1, -1, ix, iy, true, h - cut);
    q.turn(w - v, h - b, -1, -1, ix, iy, false);
    q.spine(w - v, c + t / 2 + short, w / 2, c + t / 2, 0, c + t / 2 - long, slope, flat);
    q.turn(0, 0, 1, 1, rx, ry, true);
    q.turn(w, 0, -1, 1, rx, ry, false, cut);
    q.shut();
  },
  T(q, w, h, v, b) { q.box(0, 0, w, b); q.box((w - v) / 2, 0, v, h); },
  U(q, w, h, v, b) {
    const { rx, ry, ix, iy } = q.round(w, h, v, b);
    q.move(w - v, 0);
    q.line(w, 0);
    q.turn(w, h, -1, -1, rx, ry, true);
    q.turn(0, h, 1, -1, rx, ry, false);
    q.line(0, 0);
    q.line(v, 0);
    q.turn(v, h - b, 1, -1, ix, iy, true);
    q.turn(w - v, h - b, -1, -1, ix, iy, false);
    q.shut();
  },
  V(q, w, h, v, b) {
    const s = stretchSlant(v, b, h, w * 0.42, (s) => (w - s) / 2), tip = s * 1.04, x = (w - tip) / 2;
    q.poly(0, 0, s, 0, w / 2, (h * (w / 2 - s)) / x, w - s, 0, w, 0, x + tip, h, x, h);
  },
  W(q, w, h, v, b) {
    const s = stretchSlant(v * 0.94, b * 0.94, h, w * 0.23, (s) => (w - s) / 4), run = (w - s) / 4, vee = h * (1 - s / 2 / run);
    q.poly(0, 0, s, 0, run + s / 2, vee, w / 2 - s / 2, 0, w / 2 + s / 2, 0, w - run - s / 2, vee, w - s, 0, w, 0, w - run, h, w - run - s, h, w / 2, h - vee, run + s, h, run, h);
  },
  X(q, w, h, v, b) {
    const s = stretchSlant(v, b, h, w * 0.46, (s) => w - s), k = (h * s) / (w - s) / 2, c = h * 0.49;
    q.poly(0, 0, s, 0, w / 2, c - k, w - s, 0, w, 0, (w + s) / 2, c, w, h, w - s, h, w / 2, c + k, s, h, 0, h, (w - s) / 2, c);
  },
  Y(q, w, h, v, b) {
    const m = h * 0.6, s = stretchSlant(v, b, m, w * 0.44, () => (w - v) / 2), l = (w - v) / 2;
    q.poly(0, 0, s, 0, w / 2, (m * (w / 2 - s)) / l, w - s, 0, w, 0, l + v, m, l + v, h, l, h, l, m);
  },
  Z(q, w, h, v, b) {
    const s = stretchSlant(v, b, h - b * 2, w * 0.6, (s) => w - s);
    q.poly(0, 0, w, 0, w, b, s, h - b, w, h - b, w, h, 0, h, 0, h - b, w - s, b, 0, b);
  },
  0(q, w, h, v, b) { q.ring(0, 0, w, h, v, b); },
  1(q, w, h, v, b) {
    const s = Math.min(w, v * 1.06);
    q.box((w - s) / 2, 0, s, h);
    if (w - s > 0.5) { q.box(0, 0, w / 2, b); q.box(0, h - b, w, b); }
  },
  2(q, w, h, v, b) {
    const { rx, ry, ix, iy } = q.round(w, h * clamp(0.42 + (h / w) * 0.2, 0.5, 0.62), v, b), cut = h * 0.33, low = h - b;
    // The neck: a bend out of the bowl, then straight to the corner. Its middle is a curve, its sides follow at half a stroke.
    const y = Math.max(ry, b + iy), xm = w - v / 2, ky = y + (low - y) * 0.36;
    let s = v;
    for (let i = 0; i < 4; i++) s = Math.min(w * 0.6, stretchNib(v, b, xm - s / 2, low - ky));
    const dx = s / 2 - xm, dy = low - ky, far = Math.hypot(dx, dy), f = Math.min(0.62, ((ky - y) * 1.7) / far);
    const side = (u: number, way: number) => {
      const n = 1 - u, jx = xm + dx * f, jy = ky + dy * f;
      const px = n * n * n * xm + 3 * n * n * u * xm + 3 * n * u * u * (xm + dx * f * 0.42) + u * u * u * jx;
      const py = n * n * n * y + 3 * n * n * u * (y + (ky - y) * 0.6) + 3 * n * u * u * (ky + dy * f * 0.42) + u * u * u * jy;
      const tx = 6 * n * u * dx * f * 0.42 + 3 * u * u * dx * f * 0.58;
      const ty = 3 * n * n * (ky - y) * 0.6 + 6 * n * u * (ky + dy * f * 0.42 - y - (ky - y) * 0.6) + 3 * u * u * dy * f * 0.58;
      const l = Math.hypot(tx, ty), half = (Math.hypot(v * ty, b * tx) / l / 2) * way;
      q.line(px + (ty / l) * half, clamp(py - (tx / l) * half, way < 0 ? y : 0, low)); // a tight bend must not fold over
    };
    q.turn(0, 0, 1, 1, rx, ry, true, cut, true);
    q.turn(w, 0, -1, 1, rx, ry, false);
    for (let i = 0; i <= 20; i++) side(i / 20, 1);
    q.line(s, low);
    q.line(w, low);
    q.line(w, h);
    q.line(0, h);
    q.line(0, low);
    for (let i = 20; i >= 0; i--) side(i / 20, -1);
    q.turn(w - v, b, -1, 1, ix, iy, true);
    q.turn(v, b, 1, 1, ix, iy, false, cut);
    q.shut();
  },
  3(q, w, h, v, b) {
    const m = h * 0.485, u = w - v * 0.12, x = w * 0.32, a = m + b / 2, cut = h * 0.31;
    const { rx, ry, ix, iy } = q.round(u, a, v, b);
    q.turn(0, 0, 1, 1, rx, ry, true, cut, true);
    q.turn(u, 0, -1, 1, rx, ry, false);
    q.turn(u, a, -1, -1, rx, ry, true);
    q.line(x, a);
    q.line(x, a - b);
    q.turn(u - v, a - b, -1, -1, ix, iy, false);
    q.turn(u - v, b, -1, 1, ix, iy, true);
    q.turn(v, b, 1, 1, ix, iy, false, cut);
    q.shut();
    q.hook(x, a - b, w, h - a + b, v, b, h - cut);
  },
  4(q, w, h, v, b) {
    const over = w * 0.1, x = w - over - v, y = h * 0.8 - b, s = stretchSlant(v, b, y, w * 0.4, (s) => x - s * 0.3), top = x - s * 0.3;
    q.poly(0, y, top, 0, x + v, 0, x + v, y, w, y, w, y + b, x + v, y + b, x + v, h, x, h, x, y + b, 0, y + b);
    q.poly(x, y * (1 - (x - s) / top), s, y, x, y);
  },
  5(q, w, h, v, b) {
    const y = h * 0.37;
    q.poly(0, 0, w * 0.97, 0, w * 0.97, b, v, b, v, y + b, 0, y + b);
    q.hook(0, y, w, h - y, v, b, h * 0.7);
  },
  6(q, w, h, v, b) {
    const y = h * 0.39, { rx, ry, ix, iy } = q.round(w, h, v, b), cut = h * 0.31, low = y + q.round(w, h - y, v, b).ry;
    q.turn(w - v, b, -1, 1, ix, iy, true, cut, true);
    q.turn(v, b, 1, 1, ix, iy, false);
    q.line(v, low);
    q.line(0, low);
    q.turn(0, 0, 1, 1, rx, ry, true);
    q.turn(w, 0, -1, 1, rx, ry, false, cut);
    q.shut();
    q.ring(0, y, w, h - y, v, b);
  },
  7(q, w, h, v, b) {
    const x = w * 0.2, s = stretchSlant(v, b, h - b, w * 0.6, (s) => w - s - x);
    q.poly(0, 0, w, 0, w, b, x + s, h, x, h, w - s, b, 0, b);
  },
  8(q, w, h, v, b) {
    const m = h * 0.485, x = v * 0.1;
    q.ring(x, 0, w - x * 2, m + b / 2, v, b);
    q.ring(0, m - b / 2, w, h - m + b / 2, v, b);
  },
  9(q, w, h, v, b) { q.turned(w, h); stretchFace[6](q, w, h, v, b); },
  '!'(q, w, h, v, b) {
    const s = Math.min(w, v * 1.06), x = (w - s) / 2, d = Math.min(h * 0.2, Math.max(b, s * 0.8));
    q.box(x, 0, s, h - d * 1.5);
    q.box(x, h - d, s, d);
  },
  '?'(q, w, h, v, b) {
    const d = Math.min(h * 0.2, Math.max(b, v * 0.8)), low = h - d * 1.5, m = Math.min(low - b * 0.6, h * 0.56);
    const { rx, ry, ix, iy } = q.round(w, m, v, b), x = (w - v) / 2, cut = h * 0.33;
    q.turn(0, 0, 1, 1, rx, ry, true, cut, true);
    q.turn(w, 0, -1, 1, rx, ry, false);
    q.turn(w, m, -1, -1, rx, ry, true);
    q.line(x + v, m);
    q.line(x + v, low);
    q.line(x, low);
    q.line(x, m - b);
    q.turn(w - v, m - b, -1, -1, ix, iy, false);
    q.turn(w - v, b, -1, 1, ix, iy, true);
    q.turn(v, b, 1, 1, ix, iy, false, cut);
    q.shut();
    q.box(x, h - d, v, d);
  },
  '/'(q, w, h, v, b) { const s = stretchSlant(v, b, h, w * 0.6, (s) => w - s); q.poly(w - s, 0, w, 0, s, h, 0, h); },
  '-'(q, w, h, _v, b) { q.box(0, (h - b) / 2, w, b); },
  '+'(q, w, h, v, b) { q.box(0, (h - b) / 2, w, b); q.box((w - v) / 2, 0, v, h); },
};

/** Share of a box its strokes may take: uprights of the width, levels of the height. */
const stretchPacked: Record<string, [number, number]> = {
  I: [0.42, 0.24], '!': [0.5, 0.24], '-': [1, 0.7], '+': [0.36, 0.36], '/': [0.5, 0.3],
  M: [0.262, 0.24], W: [0.22, 0.24], N: [0.33, 0.24], K: [0.36, 0.24], 4: [0.33, 0.21], 1: [0.42, 0.24],
};

/** Is this character drawn here? Small letters are set as capitals. */
const stretchDrawn = (ch: string) => { const c = ch.toUpperCase(); return c in stretchFace ? c : ''; };
/** Marks that are one stem and nothing else. */
const stretchThin = (ch: string) => ch === '!';

/**
 * Draw `ch` into a box. `stem` is the stroke of the whole poster; `lock` = 1 holds every letter to it,
 * 0 lets a big letter have big strokes. `weight` multiplies either. A letter never clogs.
 */
function drawStretch(q: StretchQuill, ctx: CanvasRenderingContext2D, ch: string, x: number, y: number, w: number, h: number, stem: number, weight: number, lock: number, square: number) {
  const [across, down] = stretchPacked[ch] ?? [0.37, 0.24];
  const own = weight * stem ** lock * (Math.sqrt(w * h) * 0.22) ** (1 - lock);
  let v = stretchSoftMin(own, w * across), b = stretchSoftMin(own * 0.86, h * down);
  // Contrast between uprights and levels is what makes extreme widths look drawn, up to a point.
  v = stretchSoftMin(v, b * 2.7);
  b = stretchSoftMin(b, v * 1.6);
  q.to(ctx, x, y, square);
  stretchFace[ch](q, w, h, v, b);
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

/* ============================================================================== pieces/stretch */

/**
 * Stretch: letters that make room for each other. Whoever pushes gets the colour and nearly all of the space;
 * the others are squeezed to slivers, and stay letters.
 *
 * face.ts is a typeface without fixed proportions: A to Z and the figures, drawn for whatever box they get.
 * Everything else (Chinese, small print, a font of your own) is read from a font: outline.ts takes a character
 * apart into points and curves, glyph.ts re-proportions it. plan.ts writes the choreography.
 */
const params = {
  text: text('MAKE\nROOM', '文字', { max: 30, multiline: true, hint: '每行一列；●、■ 會變成填滿格子的色塊' }),
  face: pick('drawn', '拉丁字形', { drawn: '內建伸縮字', font: '指定字體' }, { hint: '內建的 A–Z 與數字會依格子重畫，小寫排成大寫' }),
  font: font('800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '字體', { hint: '用在中文與內建字形沒有的字' }),
  perRow: num(0, '每列字數', { min: 0, max: 10, step: 1, unit: '字', hint: '0 = 依換行，只有一行時自動排成方塊' }),
  weight: num(1, '筆畫粗細', { min: 0.3, max: 2, step: 0.05, unit: '×', hint: '格子太擠時會自動變細' }),
  lock: num(0.3, '筆畫鎖定', { min: 0, max: 1, hint: '1 = 整張海報同一個粗細，0 = 筆畫跟著字的大小走' }),
  square: num(0.3, '方圓', { min: 0, max: 1, hint: '內建字形的轉角：0 = 圓，1 = 方' }),
  contrast: num(0.85, '長短差', { min: 0, max: 1, hint: '推的那一格佔多少，0 = 平均分配' }),
  gap: num(0.14, '縫隙', { min: 0, max: 1.5, step: 0.02, unit: '×', hint: '以筆畫粗細為單位，字與字、字與邊都相同' }),
  bpm: num(132, '節拍', { min: 60, max: 180, step: 1, unit: 'BPM', hint: '每一次推擠都落在拍點上' }),
  bounce: num(0.4, '彈性', { min: 0, max: 1, hint: '接縫到位時衝過頭多少，拖曳放開時也一樣' }),
  paper: color('#f4f4f2', '底色', { clear: true }),
  ink: color('#0a0a0a', '文字顏色', { hint: '翻底時與底色互換' }),
  hot: color('#f0240a', '推擠色', { clear: true, hint: '只給正在推的那一格' }),
};
type Options = Values<typeof params> & CommonOptions;

const planFor = (o: Options) => planStretch({ text: o.text, perRow: o.perRow, contrast: o.contrast, seed: o.seed });

const STEP = 1 / 240;
const TRACED = 300; // glyphs are measured at this font size
const STEM = 64; // stroke of the drawn letters, on the same scale

/** Glyphs already read, by font. Shared by every poster on the page. */
const stretchCase = new Map<string, Map<string, StretchGlyph | null>>();
const stretchGlyphOf = (spec: string, ch: string) => {
  let known = stretchCase.get(spec);
  if (!known) stretchCase.set(spec, (known = new Map()));
  if (known.size > 400) known.clear();
  if (!known.has(ch)) known.set(ch, readStretchGlyph(ch, spec));
  return known.get(ch)!;
};

/** Black or white, whichever is further from the colour under it. */
const stretchOver = (ctx: CanvasRenderingContext2D, under: string, a: string, b: string) => {
  const light = (c: string) => {
    ctx.fillStyle = c;
    const hex = /^#(..)(..)(..)/.exec(ctx.fillStyle as string);
    return hex ? [0.2126, 0.7152, 0.0722].reduce((s, k, i) => s + k * (parseInt(hex[i + 1], 16) / 255) ** 2.2, 0.05) : 1.05;
  };
  const u = light(under), ratio = (c: string) => { const l = light(c); return Math.max(l, u) / Math.min(l, u); };
  return ratio(a) >= ratio(b) ? a : b;
};

/** Seam positions with both walls, 0..1: a row of n cells has n + 1 of them, one row after another. */
interface Grid { x: Float64Array; y: Float64Array }
/** How far a hand has pulled the seams away from the choreography. */
interface Pull extends Grid { vx: Float64Array; vy: Float64Array; grab: { cols: number[]; bands: number[]; cell: number; px: number; py: number; from: number[] } | null }

/** Divide `total` in proportion to `want`, keeping every share between its limits as far as that is possible. */
function stretchDivide(want: number[], lo: number[], hi: number[], total: number): number[] {
  const share = (k: number) => want.map((w, i) => (w <= 0 ? 0 : clamp(w * k, lo[i], Math.max(lo[i], hi[i]))));
  let a = 0, b = 1;
  const sum = (v: number[]) => v.reduce((p, q) => p + q, 0);
  while (sum(share(b)) < total && b < 1e7) b *= 2;
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (sum(share(m)) < total) a = m; else b = m; }
  const out = share(b);
  const rest = total / (sum(out) || 1);
  return out.map((v) => v * rest);
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const canvas = host.canvas();
  const ctx = canvas.getContext('2d')!;
  const pen = new StretchPen(), quill = new StretchQuill();
  let plan!: StretchPlan;
  let glyphs: (StretchGlyph | null)[] = [];
  let drawn: string[] = []; // the character in face.ts, or nothing
  let grids: Grid[] = []; // one per state of the plan
  let further: Grid[] = []; // where each of them creeps to
  let poses: Grid[] = []; // between the two, right now
  let done = new Float64Array(0), least = new Float64Array(0);
  let lags: { x: number[]; y: number[] }[] = [];
  let sim: Sim<Pull> | null = null;
  let scale = 1; // px per traced pixel: the same for the whole poster
  let pad = 0; // half the space between two characters
  let stem = 1; // stroke of the poster, in px
  let over = '';

  const seat = (r: number) => plan.first[r] + r; // where row r starts in the seam list

  /** Turn what the plan wants into seam positions on this stage. */
  const fit = () => {
    const { opts: o, width: W, height: H } = host;
    const { rows, first, cells } = plan;
    const R = rows.length;
    drawn = cells.map((ch) => (o.face === 'drawn' && ch ? stretchDrawn(ch) : ''));
    glyphs = cells.map((ch, i) => (drawn[i] ? null : stretchGlyphOf(o.font, ch)));
    scale = (Math.sqrt((W * H) / Math.max(4, cells.length)) * 0.9 * o.weight) / TRACED;
    const strokes = glyphs.filter((g): g is StretchGlyph => !!g && !g.still).map((g) => g.stroke).sort((a, b) => a - b);
    if (drawn.some(Boolean)) strokes.fill(STEM);
    stem = (strokes[strokes.length >> 1] ?? STEM) * scale;
    pad = (Math.min(stem, Math.min(W, H) * 0.09) * o.gap) / 2;
    const edge = pad; // the poster has the same margin as its gutters
    const limits = (i: number, h: number, calm = false): [number, number] => {
      const g = glyphs[i];
      if (drawn[i]) { const least = Math.max(W * 0.012, 5) + pad * 2; return [least, stretchThin(drawn[i]) ? stem * 1.6 + pad * 2 : 1e6]; }
      if (!g) return [0, 1e6];
      const free = Math.max(1, h - pad * 2);
      if (g.still) { const w = Math.min(g.width * scale, W * 0.5) + pad * 2; return [w, w]; }
      if (g.narrow) { const w = g.width * Math.min(scale, free / (g.height * g.small)) + pad * 2; return [w, w * 1.6]; }
      // A little inside its range: the overshoot needs room too.
      if (g.flat) return [g.width * scale * 0.35 + pad * 2, g.width * scale * (calm ? 1.6 : 3) + pad * 2];
      const own = g.width / g.height;
      const least = calm ? Math.max(g.ratio[0] * 1.2, own * 0.5) : g.ratio[0] * 1.2, most = calm ? Math.min(g.ratio[1] / 1.08, own * 2.1) : g.ratio[1] / 1.08;
      return [Math.max(least * free, g.width * scale * 0.2) + pad * 2, most * free + pad * 2];
    };
    const lay = ({ cols, bands, calm }: StretchState): Grid => {
      const wantsOf = (r: number) => cols.slice(first[r], first[r] + rows[r].length);
      // How tall may a row be, so that its characters can fill it?
      const rowLimit = rows.map((_, r) => {
        const wants = wantsOf(r);
        if (wants.every((w, i) => w <= 0 || drawn[first[r] + i])) return [H * 0.03, H * 4];
        const total = (h: number, side: 0 | 1) => wants.reduce((s, w, i) => s + (w > 0 ? limits(first[r] + i, h, calm)[side] : 0), 0);
        const solve = (side: 0 | 1) => { let a = 0, b = H * 4; for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (total(m, side) < W - edge * 2) a = m; else b = m; } return b; };
        // A row of marks cannot fill the width at any height.
        return [Math.max((H * 0.52) / R, total(H, 1) < W - edge * 2 ? 0 : solve(1)), solve(0)];
      });
      const high = stretchDivide(bands, rowLimit.map((l) => l[0]), rowLimit.map((l) => l[1]), H - edge * 2);
      const x = new Float64Array(cells.length + R), y = new Float64Array(R + 1);
      const lastRow = bands.reduce((m, b, r) => (b > 0 ? r : m), 0);
      let down = edge;
      for (let r = 0; r < R; r++) {
        y[r + 1] = r >= lastRow ? 1 : (down += high[r]) / H;
        const wants = wantsOf(r), room = wants.map((_, i) => limits(first[r] + i, high[r] || H / 2, calm));
        const broad = stretchDivide(wants, room.map((l) => l[0]), room.map((l) => l[1]), W - edge * 2);
        const lastCell = wants.reduce((m, w, i) => (w > 0 ? i : m), 0);
        let along = edge;
        for (let i = 0; i < broad.length; i++) x[seat(r) + i + 1] = i >= lastCell ? 1 : (along += broad[i]) / W;
      }
      return { x, y };
    };
    grids = plan.states.map(lay);
    // Whoever has the most goes on taking a little more.
    further = plan.states.map((s) => {
      const grow = (v: number[], k: number) => v.map((w, i) => (i === k ? w * 1.22 : w));
      const all = rows.map((_, r) => { const v = s.cols.slice(first[r], first[r] + rows[r].length); return grow(v, v.indexOf(Math.max(...v))); });
      return lay({ ...s, cols: all.flat(), bands: grow(s.bands, s.bands.indexOf(Math.max(...s.bands))) });
    });
    poses = grids.map(({ x, y }) => ({ x: x.slice(), y: y.slice() }));
    done = new Float64Array(plan.beats.length * STRETCH_LAGS);
    least = new Float64Array(Math.max(R, ...rows.map((row) => row.length)));
    // The seams next to the cell on stage go first, the others are pushed by them.
    lags = plan.states.slice(1).map(({ star }) => {
      let row = 0;
      while (row < R - 1 && star >= first[row + 1]) row++;
      const cell = star - first[row];
      return {
        x: rows.flatMap((cs, r) => Array.from({ length: cs.length + 1 }, (_, i) => Math.min(STRETCH_LAGS - 1, Math.min(Math.abs(i - cell), Math.abs(i - cell - 1)) + (r === row ? 0 : 1)))),
        y: Array.from({ length: R + 1 }, (_, i) => Math.min(STRETCH_LAGS - 1, Math.min(Math.abs(i - row), Math.abs(i - row - 1)))),
      };
    });
    sim = null;
  };

  /**
   * The choreography alone: where every seam is at time t. A seam adds up what each hit has done to it so far.
   * Hits may run into one another and seams may lag as they like: nothing is ever reset, so nothing can jump.
   */
  const place = (t: number, out: Grid) => {
    const { score } = host;
    const n = lags.length, creep = at(score, 'creep', t);
    for (let k = 0; k <= n; k++) for (const axis of ['x', 'y'] as const) {
      const a = grids[k][axis], b = further[k][axis], to = poses[k][axis];
      for (let s = 0; s < a.length; s++) to[s] = a[s] + (b[s] - a[s]) * creep;
    }
    // How much of hit j has reached a seam that answers `lag` steps late: 0 before, 1 after, past 1 on the overshoot.
    for (let lag = 0; lag < STRETCH_LAGS; lag++) {
      const k = Math.round(at(score, 'count', t, lag)), f = at(score, 'push', t, lag);
      for (let j = 0; j < n; j++) done[j * STRETCH_LAGS + lag] = k < j ? 0 : k > j ? 1 : f;
    }
    const row = (axis: 'x' | 'y', from: number, cells: number) => {
      const v = out[axis], end = from + cells;
      for (let s = from; s <= end; s++) {
        v[s] = poses[0][axis][s];
        for (let j = 0; j < n; j++) v[s] += (poses[j + 1][axis][s] - poses[j][axis][s]) * done[j * STRETCH_LAGS + lags[j][axis][s]];
      }
      // Seams arrive one after another. In between, no cell is squeezed below what it would have if they all kept
      // time: whichever lag gives it least. Those shares never add up to more than there is.
      least.fill(1, 0, cells);
      for (let lag = 0; lag < STRETCH_LAGS; lag++) {
        for (let i = 0, left = 0; i < cells; i++) {
          let right = poses[0][axis][from + i + 1];
          for (let j = 0; j < n; j++) right += (poses[j + 1][axis][from + i + 1] - poses[j][axis][from + i + 1]) * clamp(done[j * STRETCH_LAGS + lag]);
          least[i] = Math.min(least[i], Math.max(0, right - left) * 0.85);
          left = right;
        }
      }
      for (let i = 0; i < cells - 1; i++) v[from + i + 1] = Math.max(v[from + i + 1], (i ? v[from + i] : 0) + least[i]);
      for (let i = cells - 1; i > 0; i--) v[from + i] = Math.min(v[from + i], (i === cells - 1 ? 1 : v[from + i + 1]) - least[i]);
    };
    plan.rows.forEach((cells, r) => row('x', seat(r), cells.length));
    row('y', 0, plan.rows.length);
  };
  /** Seams push one another but never cross, and never leave the stage: no letter is cut by its edge. */
  const tidy = (v: Float64Array, from: number, n: number) => {
    v[from] = 0;
    v[from + n] = 1;
    for (let i = 1; i < n; i++) v[from + i] = clamp(v[from + i], v[from + i - 1], 1);
  };
  const tidyAll = (g: Grid) => {
    plan.rows.forEach((row, r) => tidy(g.x, seat(r), row.length));
    tidy(g.y, 0, plan.rows.length);
  };

  /** A hand on the seams. Without one there is nothing to simulate. */
  const hands = () => {
    const { rows, cells, first } = plan;
    const R = rows.length, S = cells.length + R;
    const base: Grid = { x: new Float64Array(S), y: new Float64Array(R + 1) };
    /** What a finger at (px, py) has hold of: a seam if one is near, otherwise the whole cell. */
    const take = (s: Pull, px: number, py: number): Pull['grab'] => {
      const X = (i: number) => base.x[i] + s.x[i], Y = (i: number) => base.y[i] + s.y[i];
      let r = 0;
      while (r < R - 1 && py > Y(r + 1)) r++;
      const n = rows[r].length, from = seat(r);
      let c = 0;
      while (c < n - 1 && px > X(from + c + 1)) c++;
      const near = (a: number, b: number, size: number) => Math.abs(a - b) * size < 18;
      const col = [c, c + 1].filter((k) => k > 0 && k < n).map((k) => from + k), row = [r, r + 1].filter((k) => k > 0 && k < R);
      const onCol = col.filter((k) => near(px, X(k), host.width)), onRow = row.filter((k) => near(py, Y(k), host.height));
      const seam = onCol.length + onRow.length > 0;
      const cols = seam ? onCol : col, bands = seam ? onRow : row;
      return { cols, bands, cell: seam ? -1 : first[r] + c, px, py, from: [...cols.map((k) => s.x[k]), ...bands.map((k) => s.y[k])] };
    };
    const swing = (p: Float64Array, v: Float64Array, home: Float64Array, from: number, n: number, held: (s: number) => number | undefined) => {
      const drag = 2 * Math.sqrt(620) * (0.62 - 0.5 * host.opts.bounce);
      for (let i = 1; i < n; i++) {
        const s = from + i, hand = held(s);
        const shut = home[s] > 0.999; // not opened yet
        const force = hand === undefined ? 400 * ((p[s - 1] + p[s + 1]) / 2 - p[s]) - 220 * p[s] - drag * v[s] : 26000 * (hand - p[s]) - 260 * v[s];
        v[s] = shut ? 0 : v[s] + force * STEP;
      }
      for (let i = 1; i < n; i++) p[from + i] += v[from + i] * STEP;
    };
    const pull = new Sim<Pull>({
      dt: STEP,
      init: () => ({ x: new Float64Array(S), vx: new Float64Array(S), y: new Float64Array(R + 1), vy: new Float64Array(R + 1), grab: null }),
      clone: (s) => ({ x: s.x.slice(), vx: s.vx.slice(), y: s.y.slice(), vy: s.vy.slice(), grab: s.grab }),
      advance(s, clock, input) {
        const q = input.at(clock);
        if (!q.down && !s.grab && s.x.every((v, i) => Math.abs(v) + Math.abs(s.vx[i]) < 1e-5) && s.y.every((v, i) => Math.abs(v) + Math.abs(s.vy[i]) < 1e-5)) return;
        if (q.down && !s.grab) { place(Math.min(clock, host.score.hold), base); tidyAll(base); s.grab = take(s, q.x, q.y); }
        if (!q.down) s.grab = null;
        const g = s.grab;
        // Holding a whole cell makes it swell under the finger.
        const hand = (list: number[] | undefined, offset: number, move: number) => (seam: number) => {
          const k = list ? list.indexOf(seam) : -1;
          return k < 0 ? undefined : g!.from[offset + k] + move + (g!.cell < 0 ? 0 : (k || list![0] !== list![list!.length - 1] ? 1 : 0) * (k ? 0.05 : -0.05));
        };
        for (let r = 0; r < R; r++) swing(s.x, s.vx, base.x, seat(r), rows[r].length, hand(g?.cols, 0, g ? q.x - g.px : 0));
        swing(s.y, s.vy, base.y, 0, R, hand(g?.bands, g ? g.cols.length : 0, g ? q.y - g.py : 0));
      },
    }, host.input);
    return pull;
  };

  const now: Grid = { x: new Float64Array(0), y: new Float64Array(0) };

  /** One character in its cell (x, y, w, h). `swap`: the cell is opening or closing, and may be thinner than its character likes. */
  const letter = (i: number, x: number, y: number, w: number, h: number, heft: number, swap: boolean) => {
    const g = glyphs[i], o = host.opts, W = host.width, H = host.height;
    if (!g && !drawn[i]) return;
    // Cells at the wall keep the same distance from it as from their neighbours.
    const wall = (d: number) => pad * clamp(1 - d / (pad * 3 + 1));
    const tight = Math.min(1, w / (pad * 6 + 1), h / (pad * 6 + 1)); // a cell that is hardly open has hardly any margin
    const bx = x + (pad + wall(x)) * tight, by = y + (pad + wall(y)) * tight;
    let cw = x + w - (pad + wall(W - x - w)) * tight - bx, ch = y + h - (pad + wall(H - y - h)) * tight - by;
    if (cw < 0.5 || ch < 0.5) return;
    if (drawn[i]) {
      ctx.beginPath();
      drawStretch(quill, ctx, drawn[i], bx, by, cw, ch, stem / o.weight, o.weight * heft, o.lock, o.square);
      ctx.fill();
      return;
    }
    if (!g) return;
    if (g.still) {
      const s = Math.min(scale, cw / g.width, ch / g.height), gw = g.width * s, gh = g.height * s;
      const hang = g.picture ? 0 : clamp(g.drop * s, 0, pad), rise = -g.drop * s;
      const top = g.picture ? by + (ch - gh) / 2 : rise > gh * 0.6 + TRACED * s * 0.4 ? by : rise > TRACED * s * 0.18 ? by + (ch - gh) / 2 : by + ch - gh + hang;
      stamp(g, bx + (cw - gw) / 2, top, gw, gh, s, 0);
      return;
    }
    if (g.flat) {
      const s = Math.min(scale, cw / (g.width * 0.35), ch / g.height);
      stamp(g, bx, by + (ch - g.height * s) / 2, cw, g.height * s, s, g.plain ? 0 : o.lock);
      return;
    }
    let ox = 0, oy = 0, fx = 1, fy = 1;
    const leastW = g.ratio[0] * ch, leastH = cw / g.ratio[1];
    if (cw < leastW) { if (swap) { fx = cw / leastW; cw = leastW; } else { const k = Math.min(ch, cw / g.ratio[0]); oy = (ch - k) / 2; ch = k; } }
    else if (ch < leastH) { if (swap) { fy = ch / leastH; ch = leastH; } else { const k = Math.min(cw, ch * g.ratio[1]); ox = (cw - k) / 2; cw = k; } }
    // Strokes keep one weight all over the poster, as long as the letter is neither tiny nor huge.
    const size = Math.min(cw / g.width, ch / g.height);
    const s = clamp(scale * heft, size / STRETCH_BIG, size / g.small);
    if (g.narrow && cw > g.width * s) { ox = (cw - g.width * s) / 2; cw = g.width * s; }
    const pressed = fx < 1 || fy < 1;
    if (pressed) { ctx.save(); ctx.translate(bx, by); ctx.scale(fx, fy); ctx.translate(-bx, -by); }
    stamp(g, bx + ox, by + oy, cw, ch, s, g.narrow && g.plain ? 0 : o.lock);
    if (pressed) ctx.restore();
  };
  const stamp = (g: StretchGlyph, x: number, y: number, w: number, h: number, s: number, lock: number) => {
    if (g.picture) { ctx.drawImage(g.picture, x, y, w, h); return; }
    ctx.beginPath();
    pen.draw(ctx, g, x, y, w, h, s, lock);
    ctx.fill();
  };

  let stale = true;
  return {
    layout(changed) {
      const o = host.opts;
      const any = (...keys: string[]) => changed.has('*') || keys.some((k) => changed.has(k));
      host.needFont(o.font, o.text);
      over = o.hot === 'transparent' ? o.ink : stretchOver(ctx, o.hot, o.ink, o.paper === 'transparent' ? '#ffffff' : o.paper);
      if (changed.has('font')) stretchCase.delete(o.font); // it may have been read from a stand-in
      if (any('text', 'perRow', 'contrast', 'seed')) plan = planFor(o);
      // Reading the glyphs waits for the first frame, which waits for the font.
      if (any('font', 'face', 'text', 'perRow', 'contrast', 'seed', 'weight', 'gap', 'size')) stale = true;
      sim = null;
      return plan.cells.length;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock }) {
      if (stale) { fit(); stale = false; }
      const { opts: o, score, width: W, height: H } = host;
      const { rows, first, cells } = plan;
      if (now.x.length !== cells.length + rows.length || now.y.length !== rows.length + 1) { now.x = new Float64Array(cells.length + rows.length); now.y = new Float64Array(rows.length + 1); }
      place(t, now);
      if (host.input.touches.length) {
        const s = (sim ??= hands()).at(clock);
        for (let i = 0; i < now.x.length; i++) now.x[i] += s.x[i];
        for (let i = 0; i < now.y.length; i++) now.y[i] += s.y[i];
      }
      tidyAll(now);

      ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const flip = at(score, 'flip', t) > 0.5 && o.paper !== 'transparent' && o.ink !== 'transparent';
      ctx.fillStyle = flip ? o.ink : o.paper;
      ctx.fillRect(0, 0, W, H);

      const last = plan.states.length - 1;
      const pushing = Math.round(at(score, 'field', t)), star = pushing < 0 ? -1 : plan.states[Math.min(pushing, last)].star;
      const k0 = clamp(Math.round(at(score, 'count', t)), 0, last - 1);
      /** Opening or closing, or only just done with it: some seams are late. */
      const swaps = (shut: (s: StretchState) => boolean) => shut(plan.states[Math.max(0, k0 - 1)]) || shut(plan.states[k0]) || shut(plan.states[k0 + 1]);
      const heft = Math.max(0.05, at(score, 'heft', t));
      for (let r = 0; r < rows.length; r++) {
        const top = now.y[r] * H, high = now.y[r + 1] * H - top;
        if (high < 0.4) continue;
        for (let i = 0; i < rows[r].length; i++) {
          const k = first[r] + i, left = now.x[k + r] * W, broad = now.x[k + r + 1] * W - left;
          if (broad < 0.4) continue;
          if (k === star) { ctx.fillStyle = o.hot; ctx.fillRect(left, top, broad, high); }
          ctx.fillStyle = flip ? o.paper : k === star ? over : o.ink;
          letter(k, left, top, broad, high, heft, swaps((s) => !s.cols[k] || !s.bands[r]));
        }
      }
    },
  };
}

const stretch = define({
  id: 'stretch',
  params,
  score: (o) => scoreStretch(planFor(o), o.bpm, o.bounce),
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
