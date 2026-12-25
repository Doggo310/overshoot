/**
 * 磁流體  Ferro
 * 磁鐵在白板底下走，黑色液體立起尖刺追過去，留下一個字。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { ferro } from './ferro';
 *   const piece = ferro('#stage', { text: 'FIELD' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 ferro.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={ferro} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.48:1。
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
 * 軌道　travel 磁鐵走位、field 磁場、poles 字的磁場、cut 斷電、gather 回流、calm 歸位、camera 鏡頭、lamp 燈位
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 筆畫夠粗的字才站得住兩排尖刺；細字會自動換成一排小的。
 * · 「停留時的磁場」決定字停住時是一片平滑的液面，還是整個立著尖刺。
 * · 底板可以設成透明，陰影和底下的磁鐵會留著，疊在別的畫面上用。
 * · 液體是逐格模擬的，第一次跳到後段要補算不到一秒，之後就有存檔。
 *
 * 選項
 *   text         'FIELD'               文字，最多 40 字          文字：可換行；留空會變成一個環
 *   font         字重與字體名稱                                  字體
 *                '800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   liquid       '#0a0a0a'             顏色                      液體顏色
 *   finish       'ferro'               ferro | chrome | lacquer  材質
 *   ground       '#f4f4f2'             顏色或 'transparent'      底板
 *   magnet       '#f0240a'             顏色                      磁鐵顏色
 *   field        1                     0.4–1.5 ×                 磁場：太弱就立不起來；越強越高、追得越緊
 *   rest         0                     0–1                       停留時的磁場：0 = 尖刺全部收平；1 = 一直立著
 *   height       1                     0.3–1.6 ×                 尖刺高度
 *   spacing      1                     0.8–2 ×                   尖刺間距
 *   swell        1                     0.5–1.4 ×                 飽滿：液面鼓起多高
 *   thick        0.3                   0–1                       黏稠：低：像水；高：像蜜
 *   light        -12                   -60–60 °                  燈箱方向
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

/* ======================================================================== pieces/ferro/shaders */

/* The surface is kept as height squared: z * z = q(x, y). Where q crosses nought the liquid ends with an upright wall. */

/** Pool: the free liquid between its grid points, and the resting shape wherever the liquid has settled into it. */
const ferroPoolFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D grid;                // height squared of the free liquid, how firmly it is held, flow
uniform sampler2D shapes;
uniform vec2 size, cells;
uniform vec3 levels;                   // of the free liquid; how much of the pool has gone into the cones; largest value of a shape
uniform vec2 crests;
uniform float peak;                    // heights are written down from here
uniform float which, settle;           // 0 = the word, 1 = the drop; 1 = everything has come to rest in it
uniform vec4 magnet, hand;             // place, how far it lifts the pool
uniform vec4 ripple;                   // middle, height, phase
uniform vec2 breath;                   // height, phase
out vec4 o;
/* cubic B-spline from four bilinear samples */
vec4 soft(vec2 at) {
  vec2 p = at * cells - 0.5, i = floor(p), f = p - i, g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0, w1 = (3.0 * f * f * f - 6.0 * f * f + 4.0) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3, s = (i - 0.5 + w1 / a) / cells, t = (i + 1.5 + w3 / b) / cells;
  return (textureLod(grid, vec2(s.x, s.y), 0.0) * a.x + textureLod(grid, vec2(t.x, s.y), 0.0) * b.x) * a.y
       + (textureLod(grid, vec2(s.x, t.y), 0.0) * a.x + textureLod(grid, vec2(t.x, t.y), 0.0) * b.x) * b.y;
}
float swell(vec2 pos, vec4 m) { if (m.z < 1e-6) return 0.0; vec2 d = pos - m.xy; return m.z * exp(-dot(d, d) / (m.w * m.w)); }
void main() {
  vec4 g = soft(uv);
  vec2 pos = (uv - 0.5) * size;
  vec2 rest = textureLod(shapes, uv, 0.0).xy;
  float top = levels.z, own = mix(rest.x + crests.x, rest.y + crests.y, which);
  own = own < 0.0 ? own / (1.0 - own / (0.4 * top)) : own;
  /* where the liquid has settled the resting shape takes over; between the two the outline slides from one to the other */
  float q = mix(max(g.x * levels.x, -0.4 * top), own, max(smoothstep(0.25, 1.0, g.y), settle));
  float in_ = smoothstep(-0.05, 0.35, q / top);
  q *= 1.0 - levels.y * in_;
  q += (swell(pos, magnet) + swell(pos, hand)) * in_;
  if (ripple.z > 0.0001) { float r = length(pos - ripple.xy); q += in_ * ripple.z * top * cos(r * 58.0 - ripple.w) * exp(-r * 3.0); }
  if (breath.x > 0.0) q += in_ * breath.x * top * sin(pos.x * 15.0 + pos.y * 9.0 + breath.y);
  o = vec4(max(q, -top) - peak, 0.0, g.zw);      // counted down from the top: 16 bits are finest near nought
}`;

/** One cone: a slanted one, whose axis runs along the field, with hollow flanks and a round tip. */
const ferroConeVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 at;       // place, height, radius
layout(location = 2) in vec2 lean;     // how far the tip stands from the foot
uniform vec2 size;
out vec2 p;
out vec2 tip;
out vec2 made;                         // height, radius
void main() {
  p = corner * at.w * 1.02;
  tip = lean;
  made = at.zw;
  gl_Position = vec4((at.xy + p) / size * 2.0, 0.0, at.z > 0.0005 ? 1.0 : -1.0);
}`;
const ferroConeFrag = `#version 300 es
precision highp float;
in vec2 p;
in vec2 tip;
in vec2 made;
uniform float blunt;
out vec4 o;
void main() {
  /* the height at which the slanted circle of this cone passes through here */
  float tall = made.x, foot = made.y, a = foot * foot - dot(tip, tip), b = foot * foot - dot(p, tip), c = foot * foot - dot(p, p);
  if (c <= 0.0) discard;
  float s = (b - sqrt(max(b * b - a * c, 0.0))) / a;
  float r = 1.0 - s, e = blunt;
  s = clamp(1.0 - (sqrt(r * r + e * e) - e) / (sqrt(1.0 + e * e) - e), 0.0, 1.0);
  float h = tall * (0.55 * s * s + 0.45 * s * s * s);
  o = vec4(0.0, h * h, 0.0, 0.0);
}`;

/** The tallest point near every place: tells a ray where it need not look. */
const ferroCapFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D skin;
uniform vec2 texel;
uniform float peak;
out vec4 o;
void main() {
  float m = -1.0;
  for (int j = 0; j < 5; j++) for (int i = 0; i < 5; i++) {
    vec4 s = textureLod(skin, uv + texel * vec2(float(i) - 2.0, float(j) - 2.0) * 2.1, 0.0);
    m = max(m, s.x + s.y + peak);
  }
  o = vec4(m > 0.0 ? sqrt(m) : 0.0, 0.0, 0.0, 1.0);
}`;

/** The same along every line of sight that ends here: one look tells a pixel whether there is anything to see. */
const ferroSightFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D cap;
uniform vec2 size;
uniform vec3 eye;
uniform float tops;
out vec4 o;
void main() {
  vec2 foot = (uv - 0.5) * size, run = (foot - eye.xy) / -eye.z, e = 0.5 / vec2(textureSize(cap, 0));
  float high = 0.0;
  for (int i = 0; i < 9; i++) {
    vec2 c = (foot + run * tops * float(i) / 8.0) / size + 0.5;
    for (int j = 0; j < 4; j++) high = max(high, textureLod(cap, c + e * vec2(j == 0 || j == 2 ? -1.0 : 1.0, j < 2 ? -1.0 : 1.0), 0.0).x);
  }
  o = vec4(high, 0.0, 0.0, 1.0);
}`;

/** Takes the grain out of the shadow. */
const ferroSmoothFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D shade;
uniform vec2 texel;
out vec4 o;
void main() {
  vec4 s = vec4(0.0);
  for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) s += textureLod(shade, uv + texel * vec2(float(i) - 1.0, float(j) - 1.0) * 1.4, 0.0) * (i == 1 ? 0.5 : 0.25) * (j == 1 ? 0.5 : 0.25);
  o = s;
}`;

/** Mean height of four by four places. */
const ferroLowFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D skin;
uniform vec2 texel;
uniform float peak;
out vec4 o;
void main() {
  float h = 0.0;
  for (int i = 0; i < 4; i++) { vec4 s = textureLod(skin, uv + texel * vec2(i == 0 || i == 2 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0), 0.0); h += sqrt(max(s.x + s.y + peak, 0.0)); }
  o = vec4(h * 0.25, 0.0, 0.0, 1.0);
}`;

/** On the ground: how much of the sky the liquid takes away, and how much of the lamp. */
const ferroShadeFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D low;
uniform vec2 size;
uniform vec3 toLight;
uniform float level;
out vec4 o;
float tall(vec2 p) { return textureLod(low, p, 0.0).x; }
void main() {
  float shut = 0.0;
  for (int i = 0; i < 20; i++) {
    float a = float(i) * 2.39996, r = 0.006 + 0.0062 * float(i);
    float h = tall(uv + vec2(cos(a), sin(a)) * r / size);
    shut += h * h / (h * h + r * r) * (1.0 - float(i) / 26.0);
  }
  float rise = toLight.z / length(toLight.xy), lost = 0.0;
  vec2 way = normalize(toLight.xy), side_ = vec2(-way.y, way.x);
  for (int i = 0; i < 14; i++) {
    float far = 0.004 + 0.0105 * float(i), w = (fract(float(i) * 0.618) - 0.5) * far * 0.9;
    float over = tall(uv + (way * far + side_ * w) / size) - rise * far;
    lost = max(lost, smoothstep(-0.45 * far, 0.7 * far + 0.012, over) * (1.0 - float(i) / 15.0));
  }
  o = vec4(shut / 20.0, lost, 0.0, 1.0);
}`;

const ferroFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D skin, sight, shade;
uniform vec2 size, texel, lens;
uniform float peak, pixel, fine, tops;
uniform vec3 eye, camR, camU, camF;
uniform vec4 box, strip;               // lamps: a soft box overhead, a strip standing behind the plate; middle, half size
uniform vec4 silk;                     // a large panel far back, that only the level parts see
uniform vec4 side_;                    // a tall narrow light on the left: x, y, half length, top
uniform vec3 lamp;                     // turn of the box (cos, sin), height
uniform vec4 puck, hand;               // magnets under the plate: place, radius, how close to it
uniform vec2 dash;                     // the way the magnet goes while the shutter is open
uniform vec3 paint, ground, body, pale; // the last one is the plate raised to 1 / 2.4: most pixels need nothing else      // colour of a magnet, of the plate, of the liquid
uniform vec4 stuff;                    // metal, roughness, reflectance, colour seen in the liquid itself
uniform float bare;                    // 1 = the plate is not drawn
uniform vec3 toLight;
out vec4 o;
${glslKit}
const int STEPS = 26;
float q(vec2 xy) { vec4 s = textureLod(skin, xy / size + 0.5, 0.0); return s.x + s.y + peak; }
float side(float x, float h, float w) { return clamp((x + h) / w + 0.5, 0.0, 1.0) - clamp((x - h) / w + 0.5, 0.0, 1.0); }
float pane(vec2 p, vec4 r, vec2 w) { p -= r.xy; return side(p.x, r.z, w.x) * side(p.y, r.w, w.y); }

/** A magnet seen through opal: the closer it is, the sharper. */
float disc(vec2 p, vec4 m) {
  if (m.w <= 0.0) return 0.0;
  float d = length(p - m.xy) - m.z, soft = 0.006 + (1.0 - m.w) * 0.16;
  return smoothstep(soft, -soft, d) * m.w;
}
/** The same while it rushes past: for how much of the open shutter does it cover this place? */
float dashed(vec2 p) {
  float a = dot(dash, dash);
  if (a < 1e-5) return disc(p, puck);
  vec2 e = p - puck.xy;
  float s = 0.0, b = dot(e, dash), l = dot(e, e);
  for (int i = 0; i < 3; i++) {
    float r = puck.z + (float(i) - 1.0) * 0.005, h = b * b - a * (l - r * r);
    if (h > 0.0) { h = sqrt(h); s += max(0.0, min((b + h) / a, 0.5) - max((b - h) / a, -0.5)); }
  }
  return s / 3.0;
}
float lightAt(vec2 p) { return 1.0 - 0.10 * smoothstep(0.2, 1.5, length(p * vec2(0.8, 1.0) - vec2(-0.1, 0.1))); }
vec3 floorAt(vec2 p) {
  float lit = lightAt(p);
  vec3 c = ground * lit;
  c = mix(c, paint * lit, max(dashed(p), disc(p, hand)));
  return c;
}

/** Height squared, its slope and its bend, measured over a few texels so that a mirror stays smooth. */
void bend(vec2 xy, out float h, out vec2 g, out vec3 k) {
  vec2 e = texel * 1.15;
  if (fine < 0.9) {
    e *= 1.2;
    float b = q(xy + vec2(0.0, e.y)), d = q(xy - vec2(e.x, 0.0)), m = q(xy), f = q(xy + vec2(e.x, 0.0)), n = q(xy - vec2(0.0, e.y));
    h = m * 0.6 + (b + d + f + n) * 0.1;
    g = vec2(f - d, b - n) / (2.0 * e);
    k = vec3((f + d - 2.0 * m) / (e.x * e.x), (b + n - 2.0 * m) / (e.y * e.y), 0.0);
    return;
  }
  float a = q(xy + vec2(-e.x, e.y)), b = q(xy + vec2(0.0, e.y)), c = q(xy + e), d = q(xy - vec2(e.x, 0.0)), m = q(xy), f = q(xy + vec2(e.x, 0.0)), l = q(xy - e), n = q(xy - vec2(0.0, e.y)), r = q(xy + vec2(e.x, -e.y));
  h = m * 0.5 + (b + d + f + n) * 0.1 + (a + c + l + r) * 0.025;
  g = vec2((c + r - a - l) + 2.0 * (f - d), (a + c - l - r) + 2.0 * (b - n)) / (8.0 * e);
  k = vec3(((a + c + l + r) + 2.0 * (d + f) - 2.0 * (b + n) - 4.0 * m) / (4.0 * e.x * e.x), ((a + c + l + r) + 2.0 * (b + n) - 2.0 * (d + f) - 4.0 * m) / (4.0 * e.y * e.y), (c + l - a - r) / (4.0 * e.x * e.y));
}

/** The studio, as a ray from the surface finds it. */
vec3 room(vec3 P, vec3 R, vec2 blur) {
  float c = 0.0, power = mix(1.0, 0.058, stuff.x);      // metal gives back twenty times as much: expose for it
  float up = max(R.z, 0.02), rise = lamp.z - P.z;
  vec2 at = P.xy + R.xy / up * rise;
  at = vec2(at.x * lamp.x + at.y * lamp.y, at.y * lamp.x - at.x * lamp.y);
  vec2 w = (blur + stuff.y) * rise / (up * up) + 0.02;
  float key = pane(at, box, w) * smoothstep(0.02, 0.12, R.z);
  c += key * 26.0 * (0.55 + 0.45 * smoothstep(box.x - box.z, box.x + box.z, at.x));
  vec2 sp = at - silk.xy;
  c += pane(at, silk, w) * smoothstep(0.02, 0.12, R.z) * (0.5 + 3.4 * smoothstep(-silk.w, silk.w, sp.y + sp.x * 0.5));
  /* the strip stands upright behind the plate */
  float back = max(R.y, 0.02), t = (strip.z - P.y) / back;
  vec2 st = vec2(P.x + R.x * t, P.z + R.z * t);
  vec2 v = (blur + stuff.y) * t / back + 0.02;
  c += side(st.x - strip.x, strip.w, v.x) * side(st.y - strip.y, 0.085, v.y) * 15.0 * smoothstep(0.02, 0.1, R.y);
  /* the light on the left draws one line down every flank */
  float left = max(-R.x, 0.02), u = (P.x - side_.x) / left;
  vec2 sq = vec2(P.y + R.y * u, P.z + R.z * u), y = (blur + stuff.y) * u / left + 0.02;
  c += side(sq.x - side_.y, side_.z, y.x) * side(sq.y - (side_.w + 0.22) * 0.5, (side_.w - 0.22) * 0.5, y.y) * 9.0 * smoothstep(0.02, 0.1, -R.x);
  /* walls: dark, a little paler low down */
  float hz = clamp(R.z, 0.0, 1.0), s = blur.y + stuff.y + 0.015;
  vec3 wall = vec3(0.02 + 0.10 * smoothstep(0.55, 0.0, hz) + 0.05 * smoothstep(0.6, 1.0, hz) + stuff.x * 0.42 * smoothstep(-0.7, 0.9, R.x + 0.5 * R.y) * smoothstep(0.95, 0.2, hz));
  /* the plate itself, as far as it goes */
  float down = smoothstep(s, -s, R.z);
  vec2 f = P.xy + R.xy / max(-R.z, 0.03) * P.z;
  vec4 near_ = textureLod(shade, f / size + 0.5, 0.0);
  vec3 low = mix(floorAt(f), ground, smoothstep(0.3, 0.7, length(f - P.xy))) * smoothstep(1.9, 0.9, length(f)) * clamp(1.0 - near_.x * 2.6, 0.0, 1.0);
  low += stuff.x * 0.30 * smoothstep(-0.95, 0.05, R.z) * (1.0 - 0.6 * near_.x);   // the plate is polished: seen from metal it gives back some of the room
  return vec3(c * power) + mix(wall, low, down);
}

/** What the liquid looks like where the ray meets it. */
vec3 surface(vec3 P, vec3 V, vec2 g, vec3 k, float shut, float high) {
  vec3 n = vec3(-0.5 * g, P.z);
  float len = max(length(n), 1e-4);
  vec3 N = n / len;
  /* how far the normal turns from one pixel to the next: an edge thinner than that must not flash */
  vec2 turns = vec2(abs(k.x) + abs(k.z), abs(k.y) + abs(k.z)) * 0.5 * pixel / len;
  float nv = max(dot(N, V), 0.05 + min(0.4, (turns.x + turns.y) * 1.2));
  vec2 blur = min(turns * 2.0, vec2(0.6));
  vec3 R = reflect(-V, N);
  /* does it look at another part of itself? */
  float clear_ = 1.0;
  for (int i = 0; i < 5; i++) {
    if (fine < 0.9 && i > 2) break;
    float far = 0.011 + (fine > 0.9 ? 0.015 : 0.024) * float(i) * (1.0 + 0.14 * float(i));
    vec3 A = P + R * far;
    if (A.z < 0.0 || A.z > high) break;
    float over = sqrt(max(q(A.xy), 0.0)) - A.z;
    clear_ = min(clear_, 1.0 - smoothstep(0.0, 0.34, over / far));
  }
  float f1 = 1.0 - nv, f5 = f1 * f1 * f1 * f1 * f1;
  vec3 F = mix(vec3(stuff.z + (1.0 - stuff.z) * f5 * 0.8), body + (1.0 - body) * f5, stuff.x);
  vec3 seen = room(P, R, blur);
  vec3 inner = vec3(0.012);
  /* bare metal shows itself: what the other flank reflects, one bounce further on */
  if (stuff.x > 0.5) inner = body * (0.02 + 0.62 * room(P, normalize(vec3(-R.xy, abs(R.z) + 0.35)), blur + 0.12));
  vec3 c = F * mix(inner, seen, clear_);
  /* a lacquer has a colour of its own under the gloss */
  float nl = max(dot(N, toLight) * 0.75 + 0.25, 0.0);
  c += body * (1.0 - stuff.x) * (stuff.w * (nl * 0.95 + 0.14) * mix(0.35, 1.0, clear_ * 0.4 + 0.6 * shut) + 0.6 * (1.0 - stuff.w));
  /* what a camera makes of it, before edges are blended: a lamp behind one tenth of a pixel is not a white pixel */
  float m = max(c.r, max(c.g, c.b)), t = m < 0.8 ? m : 0.8 + 0.2 * (1.0 - exp(-(m - 0.8) / 0.2));
  return mix(c * (t / max(m, 1e-4)), vec3(t), smoothstep(1.0, 2.4, m) * 0.9);
}

void main() {
  vec2 s = uv * 2.0 - 1.0;
  vec3 D = normalize(camF + camR * (s.x / lens.x) + camU * (s.y / lens.y));
  vec2 foot = eye.xy - D.xy / D.z * eye.z, run = D.xy / D.z;       // where the ray ends, and how it leans
  float px = pixel;

  vec2 fuv = foot / size + 0.5;
  vec4 sh = textureLod(shade, fuv, 0.0);
  float high = textureLod(sight, fuv, 0.0).x;                 // how tall the liquid is along the last stretch of this ray
  if (pale.x > 0.5 && high < 0.0005 && sh.x + sh.y < 0.0004 && length(foot - puck.xy) > puck.z + 0.04 + length(dash) && (hand.w <= 0.0 || length(foot - hand.xy) > hand.z + 0.17)) {
    o = vec4(1.055 * pale * pow(lightAt(foot), 1.0 / 2.4) - 0.055 + dither(gl_FragCoord.xy), 1.0);
    return;
  }
  vec3 col = floorAt(foot);
  float dim = clamp(1.0 - sh.x * 1.5, 0.0, 1.0) * (1.0 - 0.34 * sh.y);
  float alpha = 1.0;
  if (bare > 0.5) { float red = max(dashed(foot), disc(foot, hand)); alpha = 1.0 - (1.0 - red) * dim; col = paint * red * dim; }
  else col *= dim;

  if (high > 0.0005) {
    high = min(high * 1.03 + 0.002, tops);
    float n = clamp(ceil(high * (fine > 0.9 ? 170.0 : 84.0)) + 3.0, 6.0, float(STEPS)), dz = high / n, z = high, was = 1.0, zWas = high, hit = -1.0, low = 1e9, zLow = -1.0, before = 1e9, older = 1e9;
    for (int i = 0; i <= STEPS; i++) {
      if (float(i) > n) break;
      z = max(high - dz * float(i), 0.0);
      float G = z * z - q(foot + run * z);
      if (G <= 0.0) {
        /* between the last two: close in on it */
        float a = zWas, b = z, Ga = was, Gb = G;
        for (int j = 0; j < 3; j++) {
          if (fine < 0.9 && j > 1) break;
          float m = j == 1 ? 0.5 * (a + b) : mix(a, b, clamp(Ga / (Ga - Gb), 0.05, 0.95)), Gm = m * m - q(foot + run * m);
          if (Gm > 0.0) { a = m; Ga = Gm; } else { b = m; Gb = Gm; }
        }
        hit = mix(a, b, clamp(Ga / max(Ga - Gb, 1e-9), 0.0, 1.0));
        break;
      }
      /* the nearest miss so far, wherever the ray came close and went away again */
      float d = G / (2.0 * z + 0.05);
      if (before < older && before <= d && before < low) {
        low = before; zLow = zWas;
        /* a thin tip may stand between two steps: look closer */
        if (fine > 0.9 && before < 0.03) {
          float in_ = -1.0;
          for (int j = 0; j < 4; j++) {
            float m = zWas + dz * (j == 0 ? 0.35 : j == 1 ? -0.35 : j == 2 ? 0.68 : -0.68), Gm = m * m - q(foot + run * m), e = Gm / (2.0 * m + 0.05);
            if (Gm < 0.0) { in_ = max(in_, m); }
            else if (e < low) { low = e; zLow = m; }
          }
          if (in_ >= 0.0) { hit = in_ + dz * 0.1; break; }
        }
      }
      older = before; before = d;
      was = G; zWas = z;
    }
    if (hit < 0.0 && before < low) { low = before; zLow = 0.0; }

    /* the plate is glossy too: faintly, it shows what stands on it */
    vec2 out_ = vec2(D.x, D.y) / -D.z;
    float block = 0.0;
    if (hit < 0.0 && sh.x > 0.02 && bare < 0.5) {
      for (int i = 0; i < 5; i++) { float z = high * (float(i) + 0.4) / 5.0; block = max(block, smoothstep(-0.0004, 0.0012, q(foot + out_ * z) - z * z) * (1.0 - 0.5 * float(i) / 5.0)); }
      col *= 1.0 - 0.13 * block;
    }

    vec3 V = -D;
    for (int layer = 0; layer < 2; layer++) {
      float zz = layer == 0 ? hit : zLow, cover = 1.0;
      if (zz < 0.0 || (layer == 1 && low > px * 3.0)) continue;
      vec2 xy = foot + run * zz;
      float h; vec2 g; vec3 k;
      bend(xy, h, g, k);
      if (layer == 0) {
        /* onto the smooth surface: on a wall a hair sideways is a long way up */
        float down = 2.0 * zz - dot(g, run), go = clamp((h - zz * zz) / (abs(down) > 1e-3 ? down : 1e-3), -0.012, 0.012);
        zz = max(zz + go, 0.0);
        vec2 slip = run * go;
        xy += slip;
        g += vec2((k.x) * slip.x + k.z * slip.y, k.z * slip.x + k.y * slip.y);
      } else {
        float slope = sqrt(4.0 * zz * zz + dot(g, g));
        cover = clamp(1.0 - (zz * zz - h) / max(slope * px * 1.25, 1e-7), 0.0, 1.0);
      }
      if (cover <= 0.0) continue;
      vec3 c = surface(vec3(xy, max(zz, 0.0)), V, g, k, dim, high);
      col = mix(col, c, cover);
      alpha = mix(alpha, 1.0, cover);
    }
  }
  o = vec4((toSrgb(col / max(alpha, 1e-3)) + dither(gl_FragCoord.xy)) * alpha, alpha);
}`;

/** An open shutter: every place is drawn out along the way its liquid flows. */
const ferroSmearFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D plain, grid;
uniform vec2 size, lens, view;
uniform float open;
uniform vec3 eye, camR, camU, camF;
out vec4 o;
void main() {
  vec2 s = uv * 2.0 - 1.0;
  vec3 D = camF + camR * (s.x / lens.x) + camU * (s.y / lens.y);
  vec2 foot = eye.xy + D.xy / D.z * (0.05 - eye.z);
  vec2 v = vec2(0.0);
  float most = 1e-6;
  for (int i = 0; i < 5; i++) {
    vec2 e = i == 0 ? vec2(0.0) : i == 1 ? vec2(0.02, 0.0) : i == 2 ? vec2(-0.02, 0.0) : i == 3 ? vec2(0.0, 0.025) : vec2(0.0, -0.025);
    vec2 w = textureLod(grid, (foot + e) / size + 0.5, 0.0).zw;
    float l = dot(w, w);
    most += l;
    v += w * l;
  }
  v /= most;
  vec3 A = vec3(foot + v * open, 0.05) - eye;
  vec2 way = (vec2(dot(A, camR) * lens.x, dot(A, camU) * lens.y) / dot(A, camF) - s) * 0.5;
  float far = length(way * view);
  if (far < 0.8) { o = textureLod(plain, uv, 0.0); return; }
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 9; i++) { vec4 c = textureLod(plain, uv + way * ((float(i) + n) / 9.0 - 0.5), 0.0); sum += vec4(c.rgb * c.rgb, c.a); }
  o = vec4(sqrt(sum.rgb / 9.0), sum.a / 9.0);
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

/* ========================================================================== pieces/ferro/fluid */

/** One step of the simulation. */
const FERRO_DT = 1 / 90;
/** Numbers kept per particle of liquid and per cone. */
const P = 6, C = 11;

/** Math.hypot guards against overflow and is ten times slower. */
const ferroLong = (x: number, y: number) => Math.sqrt(x * x + y * y);

/** What the timeline asks for at a moment. */
interface FerroCue {
  /** The magnet under the plate: where, and how strong its field is where the liquid lies. */
  x: number;
  y: number;
  pull: number;
  /** How far along the lines it has come, 0..1; the liquid it passes stays where the poles of the word hold it. */
  write: number;
  /** Strength of those poles. */
  poles: number;
  /** 1 = every field is cut. */
  cut: number;
  /** How hard the liquid runs back to the lowest place of the plate. */
  gather: number;
}
interface FerroState {
  /** Liquid: x, y, vx, vy, how firmly its place in the word holds it, how nearly it has got there. */
  p: Float32Array;
  /** Cones: x, y, vx, vy, amplitude, lean x, lean y, speed of the lean x, y, hold, field. */
  c: Float32Array;
  /** Which place belongs to whom, handed out when the magnet begins to write. */
  own: Int16Array;
  coneOwn: Int16Array;
  dealt: number;
  /** The visitor's magnet: where, how fast, how close to the plate. */
  hx: number;
  hy: number;
  hand: number;
  /** The liquid lies still in the word: nothing to work out until something pulls at it again. */
  lies: boolean;
  /** Mean height of the cones: what stands up is missing from the pool. */
  risen: number;
}
interface FerroSpec {
  plate: FerroPlate;
  /** Thickness of the liquid, 0 = runs like water, 1 = like honey. */
  thick: number;
  /** Strength of all magnets. */
  field: number;
  cue: (t: number) => FerroCue;
  pick: (x: number, y: number, t: number) => [number, number];
}

/**
 * Liquid as particles: each keeps its distance from its neighbours, clings to them when it is drawn away, and is
 * pulled by the magnet under the plate. The cones are a second crowd that floats on it. They repel each other, which
 * is what sets them out in a hexagonal field, and each decides for itself when to stand up: a cone appears suddenly
 * above a critical field, and only falls again well below it.
 */
function ferroWorld(o: FerroSpec) {
  const { plate } = o, { home, turn, cone, coneTurn, coneField, grain, pitch, drop } = plate;
  const N = turn.length, K = coneTurn.length, dt = FERRO_DT;
  const H = grain * 2.75, H2 = H * H;
  const drag = 6 + 16 * o.thick;

  /* how crowded a particle is at rest (a little more than on the lattice: that much its neighbours push back) */
  let rest = 0;
  for (let j = -4; j <= 4; j++) for (let i = -4; i <= 4; i++) { const r = ferroLong((i + (j & 1) * 0.5) * grain, j * 0.866 * grain); if (r > 0 && r < H) rest += (1 - r / H) ** 2; }

  /* ---- neighbours ---- */
  const gw = Math.ceil((plate.sx * 1.4) / H), gh = Math.ceil((plate.sy * 1.4) / H);
  const start = new Int32Array(gw * gh + 1), order = new Int32Array(N), where = new Int32Array(N);
  let pairs = new Int32Array(N * 60), dist = new Float32Array(N * 30), count = 0;
  const rho = new Float32Array(N), near = new Float32Array(N), shift = new Float32Array(N * 2), lx = new Float32Array(N), ly = new Float32Array(N);
  const beside = [0, 1, gw - 1, gw, gw + 1];         // each pair of cells is visited once
  function meet(p: Float32Array) {
    const X = plate.sx * 0.7, Y = plate.sy * 0.7, first = start, who = order, xs = lx, ys = ly, h2 = H2;
    let out = pairs, far = dist, c = 0;
    first.fill(0);
    for (let i = 0; i < N; i++) {
      const a = Math.min(gw - 2, Math.max(1, Math.floor((p[i * P] + X) / H))), b = Math.min(gh - 2, Math.max(1, Math.floor((p[i * P + 1] + Y) / H)));
      first[(where[i] = b * gw + a) + 1]++;
    }
    for (let k = 0; k < gw * gh; k++) first[k + 1] += first[k];
    for (let i = N - 1; i >= 0; i--) { const m = --first[where[i] + 1]; who[m] = i; xs[m] = p[i * P]; ys[m] = p[i * P + 1]; }
    // Now each cell k begins at first[k + 1] and ends where the next one begins.
    for (let k = gw; k < gw * gh - gw - 1; k++) {
      const from = first[k + 1], to = first[k + 2];
      if (from === to) continue;
      if (out.length < (c + (to - from) * 200) * 2) {
        const more = new Int32Array(out.length * 2), wide = new Float32Array(far.length * 2);
        more.set(out); wide.set(far); out = more; far = wide;
      }
      for (let q = 0; q < 5; q++) {
        const n0 = first[k + beside[q] + 1], n1 = first[k + beside[q] + 2];
        for (let m = from; m < to; m++) {
          const x = xs[m], y = ys[m], i = who[m];
          for (let n = q ? n0 : m + 1; n < n1; n++) {
            const dx = xs[n] - x, dy = ys[n] - y, d2 = dx * dx + dy * dy;
            if (d2 < h2) { out[c * 2] = i; out[c * 2 + 1] = who[n]; far[c++] = Math.sqrt(d2); }
          }
        }
      }
    }
    pairs = out; dist = far; count = c;
  }

  /** Incompressible, and in love with itself. */
  function relax(p: Float32Array, cling: number) {
    meet(p);
    const two = pairs, far = dist, all = count, crowd = rho, tight = near, move = shift;
    crowd.fill(0); tight.fill(0);
    for (let k = 0; k < all; k++) { const q = 1 - far[k] / H, i = two[k * 2], j = two[k * 2 + 1], a = q * q, b = a * q; crowd[i] += a; crowd[j] += a; tight[i] += b; tight[j] += b; }
    for (let i = 0; i < N; i++) { const e = rho[i] / (rest * 1.29) - 1; rho[i] = e < 0 ? Math.max(e, -0.6) * cling : Math.min(e * 1.6, 4); near[i] = Math.min(near[i] / rest, 3); }
    shift.fill(0);
    for (let k = 0; k < all; k++) {
      const a = two[k * 2], b = two[k * 2 + 1], i = a * P, j = b * P, d = Math.max(far[k], 1e-6), q = 1 - d / H;
      const f = (((crowd[a] + crowd[b]) * 0.055 + (tight[a] + tight[b]) * 0.05 * q) * q * H * 0.5) / d;
      const dx = (p[j] - p[i]) * f, dy = (p[j + 1] - p[i + 1]) * f;
      move[a * 2] -= dx; move[a * 2 + 1] -= dy; move[b * 2] += dx; move[b * 2 + 1] += dy;
      // Neighbours drag each other along.
      const u = (p[j + 2] - p[i + 2]) * q * 0.045, v = (p[j + 3] - p[i + 3]) * q * 0.045;
      p[i + 2] += u; p[i + 3] += v; p[j + 2] -= u; p[j + 3] -= v;
    }
    /* however crowded it gets, nobody is thrown out */
    const most = grain * 0.3;
    for (let i = 0; i < N; i++) {
      const x = shift[i * 2], y = shift[i * 2 + 1], l = ferroLong(x, y), f = l > most ? most / l : 1;
      p[i * P] += x * f; p[i * P + 1] += y * f;
    }
  }

  const disc = (n: number, gap: number) => {
    const all: [number, number][] = [], R = Math.ceil(Math.sqrt(n)) + 2;
    for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) all.push([(i + (j & 1) * 0.5 + 0.21) * gap, (j * 0.866 + 0.13) * gap]);
    return all.sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2).slice(0, n);
  };
  const init = (): FerroState => {
    const p = new Float32Array(N * P), c = new Float32Array(K * C);
    disc(N, grain).forEach(([x, y], i) => { p[i * P] = drop[0] + x; p[i * P + 1] = drop[1] + y; });
    disc(K, pitch).forEach(([x, y], i) => { c[i * C] = drop[0] + x; c[i * C + 1] = drop[1] + y; c[i * C + 4] = 0.015 + 0.02 * hash(i, 9); });
    return { p, c, own: new Int16Array(N).fill(-1), coneOwn: new Int16Array(K).fill(-1), dealt: 0, hx: 0, hy: 0, hand: 0, lies: false, risen: 0 };
  };
  const clone = (s: FerroState): FerroState => ({ ...s, p: s.p.slice(), c: s.c.slice(), own: s.own.slice(), coneOwn: s.coneOwn.slice() });

  /** Hand out the places in the word: what trails behind the magnet is left behind first. */
  function deal(a: Float32Array, stride: number, n: number, places: Float32Array, own: Int16Array) {
    const [x0, y0] = plate.path[0], [x1, y1] = plate.path[1], l = ferroLong(x1 - x0, y1 - y0) || 1, ux = (x1 - x0) / l, uy = (y1 - y0) / l;
    const who = Array.from({ length: n }, (_, i) => i).sort((i, j) => (a[i * stride] - a[j * stride]) * ux + (a[i * stride + 1] - a[j * stride + 1]) * uy || i - j);
    const block = Math.max(4, Math.round(n / 40));
    for (let k = 0; k < n; k += block) {
      const m = Math.min(n, k + block);
      const some = who.slice(k, m).sort((i, j) => a[i * stride + 1] - a[j * stride + 1] || i - j);
      const to = Array.from({ length: m - k }, (_, i) => k + i).sort((i, j) => places[i * 2 + 1] - places[j * 2 + 1] || i - j);
      some.forEach((i, q) => { own[i] = to[q]; });
    }
  }

  /** Force of a magnet at a distance: none right above it, most at its rim, fading slowly. */
  const tug = (r: number) => 1 / ((0.07 + r) * (1 + 0.9 * r));
  const depth2 = 0.34 * 0.34;
  const field = (x: number, y: number) => 1 / (1 + (x * x + y * y) / depth2);

  /* what pulls during this step, for both crowds */
  let cue: FerroCue = o.cue(0), pull = 0, hand = 0, hx = 0, hy = 0, free = 1, keep = 1, still = 1, slow = 1;
  /** One crowd's share of the forces: the same for liquid and cones. */
  function push(a: Float32Array, stride: number, n: number, places: Float32Array, own: Int16Array, turns: Float32Array, grip: number, share: number) {
    for (let i = 0; i < n; i++) {
      const e = i * stride, at = own[i], x = a[e], y = a[e + 1];
      const hold = a[e + grip] += ((at >= 0 && cue.write >= turns[at] && cue.cut < 0.5 ? 1 : 0) - a[e + grip]) * (cue.cut < 0.5 ? 0.16 : 0.3);
      let ax = 0, ay = 0, taken = 0;
      if (hand > 0.01) {
        const dx = hx - x, dy = hy - y, r = ferroLong(dx, dy) + 1e-6;
        taken = hand * smooth(0.3, 0.1, r);
        const f = (hand * 5 * tug(r) * smooth(0.55, 0.12, r)) / r;
        ax += dx * f * Math.min(1, r / 0.03); ay += dy * f * Math.min(1, r / 0.03);
      }
      if (hold < 0.995 && pull > 0.001) {
        const dx = cue.x - x, dy = cue.y - y, r = ferroLong(dx, dy) + 1e-6, f = ((1 - hold) * pull * share * tug(r) * free * Math.min(1, r / 0.06)) / r;
        ax += dx * f; ay += dy * f;
      }
      if (hold > 0.005) {
        const dx = places[at * 2] - x, dy = places[at * 2 + 1] - y, r = ferroLong(dx, dy) + 1e-6;
        const f = (Math.min(330 * r, 46) * hold * Math.max(0, 1 - 0.93 * taken)) / r;
        ax += dx * f; ay += dy * f;
      }
      if (cue.gather > 0) {
        const dx = drop[0] - x, dy = drop[1] - y, r = ferroLong(dx, dy) + 1e-6, f = (cue.gather * 11 * Math.min(1, r / 0.1)) / r;
        ax += dx * f; ay += dy * f;
      }
      const k = cue.gather > 0 || cue.cut > 0.5 ? slow : keep + (still - keep) * hold;
      a[e + 2] = (a[e + 2] + ax * dt) * k;
      a[e + 3] = (a[e + 3] + ay * dt) * k;
    }
  }

  function advance(s: FerroState, t: number, input: InputTrack) {
    const { p, c } = s, touch = input.at(t);
    cue = o.cue(t);
    /* ---- the visitor's magnet ---- */
    if (touch.down) {
      const [x, y] = o.pick(touch.x, touch.y, t);
      if (s.hand < 0.02) { s.hx = x; s.hy = y; }
      s.hx += (x - s.hx) * 0.35;
      s.hy += (y - s.hy) * 0.35;
    }
    s.hand += ((touch.down ? 1 : 0) - s.hand) * (touch.down ? 0.12 : 0.06);
    if (!s.dealt && cue.write > 0) { s.dealt = 1; deal(p, P, N, home, s.own); deal(c, C, K, cone, s.coneOwn); }

    pull = cue.pull * o.field; hand = s.hand * 1.15 * o.field; free = 1 - cue.cut; hx = s.hx; hy = s.hy;
    keep = Math.exp(-drag * dt); still = Math.exp(-(13 + 14 * o.thick) * dt); slow = Math.exp(-(3.2 + 9 * o.thick) * dt);
    s.lies &&= hand < 0.01 && cue.cut < 0.5;
    if (!s.lies) flow(s);
    push(c, C, K, cone, s.coneOwn, coneTurn, 9, 0.9);

    /* ---- cones ---- */
    for (let i = 0; i < K * C; i += C) { c[i] += c[i + 2] * dt; c[i + 1] += c[i + 3] * dt; }
    const far = pitch * 1.42;
    for (let i = 0; i < K; i++) for (let j = i + 1; j < K; j++) {
      const a = i * C, b = j * C, dx = c[b] - c[a], dy = c[b + 1] - c[a + 1];
      if (dx > far || dx < -far || dy > far || dy < -far) continue;
      const d = ferroLong(dx, dy), gap = pitch * (1.42 - 0.19 * (c[a + 9] + c[b + 9]));
      if (d >= gap || d < 1e-6) continue;
      const f = ((gap - d) / d) * 0.3, fx = dx * f, fy = dy * f, w = 10;
      c[a] -= fx; c[a + 1] -= fy; c[b] += fx; c[b + 1] += fy;
      c[a + 2] -= fx * w; c[a + 3] -= fy * w; c[b + 2] += fx * w; c[b + 3] += fy * w;
    }
    let up = 0;
    for (let i = 0; i < K; i++) {
      const e = i * C, at = s.coneOwn[i], hold = c[e + 9], x = c[e], y = c[e + 1];
      const mx = x - cue.x, my = y - cue.y, ux = x - hx, uy = y - hy;
      const m = pull * free * field(mx, my) * 2.05, h = hand * field(ux, uy) * 1.7;
      const B = m * (1 - 0.6 * hold) + h + (at >= 0 ? cue.poles * hold * coneField[at] * o.field * free : 0);
      /* the instability itself: nothing below the critical field, a jump above it, and a memory of having stood */
      const eps = B * B - 1, a = c[e + 4], rate = eps > 0 || cue.cut > 0.5 ? 26 : 11;
      const grow = 1 + dt * rate * (Math.max(eps, 0) + 1.6 * a * a), fall = 1 + dt * rate * (a ** 4 + Math.max(-eps, 0));
      c[e + 4] = Math.max(0.015, (a * grow) / fall);
      c[e + 10] += (Math.min(B, 2.2) - c[e + 10]) * 0.1;
      up += Math.min(1.5, c[e + 4]);
      /* they point along the field, which fans out from every magnet, and bend when they are dragged */
      const L = 2.1, tx = L * (mx * m * (1 - hold) + ux * h) / Math.max(0.6, B) - c[e + 2] * 0.13, ty = L * (my * m * (1 - hold) + uy * h) / Math.max(0.6, B) - c[e + 3] * 0.13;
      c[e + 7] += ((tx - c[e + 5]) * 900 - c[e + 7] * 26) * dt;
      c[e + 8] += ((ty - c[e + 6]) * 900 - c[e + 8] * 26) * dt;
      c[e + 5] += c[e + 7] * dt; c[e + 6] += c[e + 8] * dt;
    }
    s.risen = up / Math.max(1, K);
  }
  function flow(s: FerroState) {
    const { p } = s;
    push(p, P, N, home, s.own, turn, 4, 7);
    for (let i = 0; i < N * P; i += P) {
      const v = ferroLong(p[i + 2], p[i + 3]), f = v > 4.5 ? 4.5 / v : 1;
      p[i] += p[i + 2] * f * dt; p[i + 1] += p[i + 3] * f * dt;
      rho[i / P] = 0;
    }
    const was = scratch;
    was.set(p);
    relax(p, 0.8);
    let calm = s.dealt === 1;
    for (let i = 0; i < N; i++) {
      const e = i * P, vx = (p[e] - was[e]) / dt, vy = (p[e + 1] - was[e + 1]) / dt;
      p[e + 2] += clamp(vx, -1, 1) * 0.35; p[e + 3] += clamp(vy, -1, 1) * 0.35;
      const at = s.own[i], hold = p[e + 4];
      let got = 0;
      if (hold > 0.01) got = hold * smooth(4.5, 2, ferroLong(home[at * 2] - p[e], home[at * 2 + 1] - p[e + 1]) / grain);
      p[e + 5] += (got - p[e + 5]) * (got > p[e + 5] ? 0.1 : cue.cut > 0.5 ? 0.055 : 0.2);
      calm &&= p[e + 5] > 0.995 && p[e + 2] ** 2 + p[e + 3] ** 2 < 0.004;
    }
    s.lies = calm;
    if (calm) for (let i = 0; i < N; i++) p[i * P + 2] = p[i * P + 3] = 0;
  }
  const scratch = new Float32Array(N * P);

  /* ---- what the picture needs: thickness, how firmly the shape is held, and the flow, on a grid ---- */
  const { nx, ny, cell } = plate, sum = new Float32Array(nx * ny), firm = new Float32Array(nx * ny), vx = new Float32Array(nx * ny), vy = new Float32Array(nx * ny), wide = new Float32Array(nx * ny), line = new Float32Array(Math.max(nx, ny));
  const reach = Math.max(grain * 3.1, cell * 2.6), unit = (0.866 * grain * grain * 3) / (Math.PI * reach * reach);
  const box: [number, number, number, number] = [0, 0, 1, 1];
  function pose(s: FerroState, moment: number, out: Float32Array) {
    sum.fill(0); firm.fill(0); vx.fill(0); vy.fill(0);
    const { p } = s, r2 = reach * reach;
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (let i = 0; i < N; i++) {
      const e = i * P, x = p[e] + p[e + 2] * moment, y = p[e + 1] + p[e + 3] * moment;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      const cx = (x + plate.sx / 2) / cell - 0.5, cy = (y + plate.sy / 2) / cell - 0.5, r = reach / cell;
      for (let j = Math.max(0, Math.ceil(cy - r)); j <= Math.min(ny - 1, cy + r); j++) for (let k = Math.max(0, Math.ceil(cx - r)); k <= Math.min(nx - 1, cx + r); k++) {
        const d = 1 - (((k - cx) ** 2 + (j - cy) ** 2) * cell * cell) / r2;
        if (d <= 0) continue;
        const w = d * d * unit, n = j * nx + k;
        sum[n] += w; firm[n] += w * p[e + 5]; vx[n] += w * p[e + 2]; vy[n] += w * p[e + 3];
      }
    }
    for (let n = 0; n < sum.length; n++) wide[n] = Math.min(sum[n], 1.25);
    soften(wide, Math.max(1, Math.round(0.022 / cell)));
    for (let n = 0; n < sum.length; n++) {
      const w = sum[n], q = 1 / Math.max(w, 0.05);
      out[n * 4] = (Math.min(w, 1.12) - 0.5) * (0.2 + 0.9 * Math.min(1, wide[n]) ** 2);
      out[n * 4 + 1] = clamp(firm[n] * q * 1.12) * smooth(0.008, 0.05, w);
      out[n * 4 + 2] = vx[n] * q; out[n * 4 + 3] = vy[n] * q;
    }
    box[0] = x0; box[1] = y0; box[2] = x1; box[3] = y1;
    return box;
  }
  function soften(a: Float32Array, r: number) {
    for (let pass = 0; pass < 2; pass++) for (const [step, across, along] of [[1, nx, ny], [nx, ny, nx]]) for (let j = 0; j < along; j++) {
      const from = j * (step === 1 ? nx : 1);
      let t = 0;
      for (let i = -r; i <= r; i++) t += a[from + clamp(i, 0, across - 1) * step];
      for (let i = 0; i < across; i++) { line[i] = t / (2 * r + 1); t += a[from + Math.min(across - 1, i + r + 1) * step] - a[from + Math.max(0, i - r) * step]; }
      for (let i = 0; i < across; i++) a[from + i * step] = line[i];
    }
  }
  /** Is there liquid under a place? 0..1 */
  const wet = (x: number, y: number) => sum[clamp(Math.round((y + plate.sy / 2) / cell - 0.5), 0, ny - 1) * nx + clamp(Math.round((x + plate.sx / 2) / cell - 0.5), 0, nx - 1)];
  /** A brisk particle: only one in twenty is faster. */
  function speed(s: FerroState) {
    for (let i = 0; i < N; i++) rho[i] = ferroLong(s.p[i * P + 2], s.p[i * P + 3]);
    return rho.slice().sort()[Math.floor(N * 0.95)];
  }
  /** The cones for the graphics card: where, how tall, lean. After pose(). Returns the tallest. */
  function stand(s: FerroState, moment: number, tall: number, at: Float32Array, lean: Float32Array) {
    let top = 0;
    for (let i = 0; i < K; i++) {
      const e = i * C, c = s.c, x = c[e] + c[e + 2] * moment, y = c[e + 1] + c[e + 3] * moment;
      const a = Math.max(0, c[e + 4] - 0.03) * (0.62 + 0.38 * Math.max(0.6, c[e + 10])) * tall * smooth(0.35, 0.95, wet(x, y));
      const l = ferroLong(c[e + 5], c[e + 6]), foot = pitch * (1.3 - 0.38 * c[e + 9]), f = foot * 0.8 * (l > 1e-5 ? Math.tanh(l * 1.1) / l : 1.1);
      at[i * 4] = x; at[i * 4 + 1] = y; at[i * 4 + 2] = a; at[i * 4 + 3] = foot; lean[i * 2] = c[e + 5] * f; lean[i * 2 + 1] = c[e + 6] * f;
      if (a > top) top = a;
    }
    return top;
  }
  return { init, clone, advance, pose, stand, speed, cones: K };
}
type FerroWorld = ReturnType<typeof ferroWorld>;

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

/* ======================================================================== pieces/ferro/setting */

/** Slope of a drop's side: height squared grows by this much per unit of width squared. */
const FERRO_ROUND = 1.7;
/** How far gravity lets a drop stand up before it flattens into a puddle, in stage units. */
const FERRO_PUDDLE = 0.092;

const ferroSpan = (x: number, y: number) => Math.sqrt(x * x + y * y);

interface FerroSet { text: string; font: string; spacing: number; swell: number; seed: number; lift: number }

/** Everything that depends on the word and the stage: shapes, and the places where liquid and cones belong. */
interface FerroPlate {
  /** Stage in units (its area is always 1.6), and the ground the maps cover. */
  wide: number;
  tall: number;
  sx: number;
  sy: number;
  /** Fine maps: height squared of the resting word and of the resting drop, each counted down from its own largest value, so that 16 bits are finest where the liquid is a level mirror. */
  fx: number;
  fy: number;
  shapes: Float32Array;
  /** Largest value in each, and in both. */
  crests: [number, number];
  peak: number;
  /** Grid the liquid is gathered on. */
  nx: number;
  ny: number;
  cell: number;
  /** Middle of the drop. */
  drop: [number, number];
  radius: number;
  /** Distance between two particles of liquid; where each belongs in the word, and when the magnet passes there. */
  grain: number;
  home: Float32Array;
  turn: Float32Array;
  /** The same for the cones, with the strength of the field at each place. */
  pitch: number;
  cone: Float32Array;
  coneTurn: Float32Array;
  coneField: Float32Array;
  /** The way the magnet takes while it writes. */
  path: [number, number][];
  glyphs: number;
}

/** Ways of breaking a text into lines. On a tall stage a single word may be stacked. */
function ferroBreaks(said: string, tall: boolean): string[][] {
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

/**
 * The shape liquid takes on a contour it may not leave: surface tension against gravity, solved on the grid.
 * The result is height squared, which crosses the contour as a straight line, so the wall of the drop can stand upright.
 */
function ferroSwell(sd: Float32Array, w: number, h: number, texel: number, load: number, puddle: number): Float32Array {
  const levels: { sd: Float32Array; w: number; h: number; e: number }[] = [{ sd, w, h, e: texel }];
  while (levels.length < 4) {
    const a = levels[levels.length - 1], W = a.w >> 1, H = a.h >> 1, d = new Float32Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const n = j * 2 * a.w + i * 2; d[j * W + i] = (a.sd[n] + a.sd[n + 1] + a.sd[n + a.w] + a.sd[n + a.w + 1]) / 8; }
    levels.push({ sd: d, w: W, h: H, e: a.e * 2 });
  }
  let u = new Float32Array(0), pw = 0, ph = 0;
  for (let l = levels.length - 1; l >= 0; l--) {
    const { sd: d, w: W, h: H, e } = levels[l], next = new Float32Array(W * H);
    if (pw) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      if (d[j * W + i] >= 0) continue;
      const x = clamp(i / 2 - 0.25, 0, pw - 1.01), y = clamp(j / 2 - 0.25, 0, ph - 1.01), a = Math.floor(x), b = Math.floor(y), s = x - a, t = y - b, n = b * pw + a;
      next[j * W + i] = (u[n] * (1 - s) + u[n + 1] * s) * (1 - t) + (u[n + pw] * (1 - s) + u[n + pw + 1] * s) * t;
    }
    const open: number[] = [];
    for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) if (d[j * W + i] < 0) open.push(j * W + i);
    /* The contour runs between the nodes. Those just outside it hold what a straight slope through nought would give them. */
    const outside: number[] = [], inside: number[] = [];
    if (l < 2) for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
      const n = j * W + i;
      if (d[n] < 0 || d[n] > 1.5) continue;
      let deep = n;
      for (const m of [n - 1, n + 1, n - W, n + W]) if (d[m] < d[deep]) deep = m;
      if (d[deep] < 0) { outside.push(n); inside.push(deep); }
    }
    const push = load * e * e, keep = 1 / (4 + (e * e) / (puddle * puddle));
    const rounds = l === 3 ? 90 : l === 2 ? 30 : l === 1 ? 16 : 9;
    for (let k = 0; k < rounds; k++) {
      const over = k < rounds - 2 ? 1.6 : 1;
      for (let m = 0; m < open.length; m++) { const n = open[m]; next[n] += over * ((next[n - 1] + next[n + 1] + next[n - W] + next[n + W] + push) * keep - next[n]); }
      for (let m = 0; m < outside.length; m++) next[outside[m]] = (-d[outside[m]] * next[inside[m]]) / Math.max(0.6, -d[inside[m]]);
    }
    u = next; pw = W; ph = H;
  }
  /* Near the contour the grid knows only steps; there the slope is carried out from a little further in. */
  const slope = new Float32Array(w * h).fill(-1), band = 3;
  let front: number[] = [];
  for (let n = 0; n < sd.length; n++) if (sd[n] < -band) slope[n] = u[n] / -sd[n];
  for (let n = w; n < sd.length - w; n++) if (slope[n] < 0 && (slope[n - 1] >= 0 || slope[n + 1] >= 0 || slope[n - w] >= 0 || slope[n + w] >= 0)) front.push(n);
  for (let k = 0; k < 16 && front.length; k++) {
    const next: number[] = [], got: number[] = [];
    for (const n of front) {
      let s = 0, c = 0;
      for (const m of [n - 1, n + 1, n - w, n + w, n - w - 1, n - w + 1, n + w - 1, n + w + 1]) if (slope[m] >= 0) { s += slope[m]; c++; }
      got.push(c ? s / c : 0);
    }
    front.forEach((n, i) => { slope[n] = got[i]; });
    for (const n of front) for (const m of [n - 1, n + 1, n - w, n + w]) if (m > w && m < sd.length - w && slope[m] < 0) { slope[m] = -2; next.push(m); }
    front = [...new Set(next)];
    for (const n of front) slope[n] = -1;
  }
  /* a slope read off a staircase has steps of its own: iron them out along the edge */
  const some = new Float32Array(w * h), sum = new Float32Array(w * h);
  for (let n = 0; n < sd.length; n++) if (slope[n] >= 0 && sd[n] > -9) { some[n] = 1; sum[n] = slope[n]; }
  blurFerro(some, w, h, 4);
  blurFerro(sum, w, h, 4);
  for (let n = 0; n < sd.length; n++) if (slope[n] >= 0 && sd[n] > -9 && some[n] > 0) slope[n] = sum[n] / some[n];
  let top = 0;
  for (let n = 0; n < sd.length; n++) if (u[n] > top) top = u[n];
  for (let n = 0; n < sd.length; n++) {
    const edge = slope[n] >= 0 ? -sd[n] * slope[n] : -top;
    const k = smooth(2, 8, -sd[n]);
    u[n] = Math.max(-top, edge * (1 - k) + u[n] * k);
  }
  /* strokes so thin that nothing lies further in */
  for (let n = 0; n < sd.length; n++) if (sd[n] < 0 && sd[n] >= -band && u[n] < 1e-7) u[n] = -sd[n] * texel * texel * load;
  return u;
}

function blurFerro(a: Float32Array, w: number, h: number, r: number) {
  if (r < 1) return;
  const line = new Float32Array(Math.max(w, h));
  for (let pass = 0; pass < 2; pass++) for (const [step, across, along] of [[1, w, h], [w, h, w]]) for (let j = 0; j < along; j++) {
    const from = j * (step === 1 ? w : 1);
    let sum = 0;
    for (let i = -r; i <= r; i++) sum += a[from + clamp(i, 0, across - 1) * step];
    for (let i = 0; i < across; i++) {
      line[i] = sum / (2 * r + 1);
      sum += a[from + Math.min(across - 1, i + r + 1) * step] - a[from + Math.max(0, i - r) * step];
    }
    for (let i = 0; i < across; i++) a[from + i * step] = line[i];
  }
}

/** `see` says how a place on the ground (or above it) lands on the stage, -1..1 both ways, once everything rests. */
function ferroPlate(width: number, height: number, o: FerroSet, see: (x: number, y: number, z: number, wide: number, tall: number) => [number, number]): FerroPlate {
  const unit = Math.sqrt((width * height) / 1.6), wide = width / unit, tall = height / unit;
  const sx = wide * 1.2, sy = (tall / o.lift) * 1.16;
  const texels = clamp((width * height) * 0.65, 130000, 300000), step = Math.sqrt((sx * sy) / texels);
  const fx = Math.round(sx / step / 8) * 8, fy = Math.round(sy / step / 8) * 8, px = fx / sx;

  /* ---- lines, as large as the stage allows, seen from where the camera ends ---- */
  const ref = 100, gap = 0.02, tallen = 1.14;
  const pen = measurer(o.font, ref);
  interface Item { ch: string; x: number; y: number; row: number }
  let best = 0, items: Item[] = [], midY = 0, rows: { y: number; a: number; b: number }[] = [];
  for (const lines of ferroBreaks(o.text, height > width * 1.02)) {
    const set: Item[] = [], lie: typeof rows = [];
    let half = 0, y0 = 1e9, y1 = -1e9, below = 0;
    lines.forEach((line, row) => {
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
      const base = row ? below + 0.2 * ref + up : up;
      chars.forEach((ch, i) => { if (ch.trim()) set.push({ ch, x: at[i] - (a + b) / 2, y: base, row }); });
      below = base + down;
      lie.push({ y: base - up / 2, a: (a - b) / 2, b: (b - a) / 2 });
      half = Math.max(half, (b - a) / 2); y0 = Math.min(y0, base - up); y1 = Math.max(y1, below);
    });
    if (!set.length) continue;
    const mid = (y0 + y1) / 2, fits = (s: number) => {
      const X = half * s, Y = ((y1 - y0) / 2) * s * tallen;
      return [[-X, -Y], [X, -Y], [-X, Y], [X, Y]].every(([x, y]) => [0, 0.06].every((z) => { const [a, b] = see(x, y, z, wide, tall); return Math.abs(a) < 0.875 && Math.abs(b) < 0.8; }));
    };
    let lo = 0, hi = 0.0085;
    for (let k = 0; k < 14; k++) { const s = (lo + hi) / 2; if (fits(s)) lo = s; else hi = s; }
    if (lo > best * 1.1) { best = lo; items = set; midY = mid; rows = lie; }
  }

  /* ---- their outline, as soft as the skin of a liquid makes it ---- */
  const cover = new Float32Array(fx * fy);
  if (items.length) {
    const em = best * ref * px, cuts = new Map<string, ReturnType<typeof rasterize>>();
    for (const it of items) {
      const r = cuts.get(it.ch) ?? rasterize(it.ch, o.font, em, 2);
      cuts.set(it.ch, r);
      const X = fx / 2 + it.x * best * px - r.ox, Y = fy / 2 - (it.y - midY) * best * tallen * px;
      const from = Math.floor(Y - (r.height - r.oy) * tallen), to = Math.ceil(Y + r.oy * tallen);
      for (let j = Math.max(0, from); j < Math.min(fy, to); j++) {
        const v = r.oy - (j + 0.5 - Y) / tallen - 0.5, v0 = Math.floor(v), t = v - v0;
        if (v0 < 0 || v0 + 1 >= r.height) continue;
        for (let i = Math.max(0, Math.ceil(X)); i < Math.min(fx, X + r.width - 1); i++) {
          const u = i - X, u0 = Math.floor(u), s = u - u0, n = v0 * r.width + u0, d = r.data;
          const c = (d[n] * (1 - s) + d[n + 1] * s) * (1 - t) + (d[n + r.width] * (1 - s) + d[n + r.width + 1] * s) * t;
          const at = j * fx + i;
          if (c > cover[at]) cover[at] = c;
        }
      }
    }
  } else {
    /* nothing to say: a ring */
    const R = Math.min(wide, tall / o.lift) * 0.27, half = R * 0.27;
    for (let j = 0; j < fy; j++) for (let i = 0; i < fx; i++) {
      const d = Math.abs(ferroSpan((i + 0.5 - fx / 2) / px, (j + 0.5 - fy / 2) / px) - R) - half;
      cover[j * fx + i] = 255 * clamp(0.5 - d * px);
    }
    rows = [];
  }
  let ink = 0;
  for (const c of cover) ink += c;
  const area = ink / 255 / (px * px);
  blurFerro(cover, fx, fy, Math.round(Math.min(0.0042, 0.02 * Math.sqrt(area)) * px));
  const bytes = new Uint8ClampedArray(fx * fy);   // the blurred edge, one texel wide again
  for (let n = fx; n < cover.length - fx; n++) {
    const slope = ferroSpan(cover[n + 1] - cover[n - 1], cover[n + fx] - cover[n - fx]) / 2;
    bytes[n] = 255 * clamp(0.5 + (cover[n] - 127.5) / Math.max(slope, 0.5));
  }
  const sd = distanceField({ data: bytes, width: fx, height: fy });
  blurFerro(sd, fx, fy, 2);                         // straight edges stay where they are, their steps go

  /* ---- places for the liquid ---- */
  const grain = Math.sqrt(Math.max(area, 0.004) / 720 / 0.866);
  const at = (x: number, y: number) => { const i = Math.round((x + sx / 2) * px - 0.5), j = Math.round((y + sy / 2) * px - 0.5); return i < 1 || j < 1 || i > fx - 2 || j > fy - 2 ? 99 : sd[j * fx + i] / px; };
  const spread = (gap_: number, inset: number, reach: number) => {
    const out: [number, number][] = [], bins = new Map<number, [number, number][]>();
    const key = (x: number, y: number) => Math.floor((y + 9) / gap_) * 4096 + Math.floor((x + 9) / gap_);
    const add = (x: number, y: number) => { const p: [number, number] = [x, y], k = key(x, y); out.push(p); const b = bins.get(k); if (b) b.push(p); else bins.set(k, [p]); };
    const free = (x: number, y: number, r: number) => {
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) for (const p of bins.get(key(x + a * gap_, y + b * gap_)) ?? []) if ((p[0] - x) ** 2 + (p[1] - y) ** 2 < r * r) return false;
      return true;
    };
    for (let j = 0, y = -sy / 2; y < sy / 2; y += gap_ * 0.866, j++) for (let x = -sx / 2 + (j & 1) * gap_ * 0.5; x < sx / 2; x += gap_) if (at(x, y) < -inset) add(x, y);
    /* whatever the lattice missed, the middle of the strokes first */
    const left: [number, number, number][] = [], every = Math.max(1, Math.floor(gap_ * px * 0.2));
    for (let j = 1; j < fy - 1; j += every) for (let i = 1; i < fx - 1; i += every) if (sd[j * fx + i] < 0) left.push([sd[j * fx + i], (i + 0.5) / px - sx / 2, (j + 0.5) / px - sy / 2]);
    left.sort((a, b) => a[0] - b[0]);
    for (const [, x, y] of left) if (free(x, y, reach)) add(x, y);
    return out;
  };
  const homes = spread(grain, grain * 0.35, grain * 0.86).slice(0, 1500);

  /* ---- places for the cones: they keep their distance from each other and from the edge ---- */
  let deep = 0;
  for (const v of sd) deep = Math.min(deep, v);
  const pitch = Math.max(0.064 * o.spacing, Math.sqrt(area / 230)), cones = spread(pitch, pitch * 0.24, pitch * 0.8).slice(0, 300);
  const e = 1.5 / px;
  for (let k = 0; k < 40; k++) for (let a = 0; a < cones.length; a++) {
    const p = cones[a];
    let mx = 0, my = 0;
    for (let b = 0; b < cones.length; b++) if (b !== a) {
      const dx = p[0] - cones[b][0], dy = p[1] - cones[b][1], d = ferroSpan(dx, dy);
      if (d < pitch * 1.12 && d > 1e-6) { const f = ((pitch * 1.12 - d) / d) * 0.22; mx += dx * f; my += dy * f; }
    }
    const x = p[0] + mx, y = p[1] + my, d = at(x, y), want = -pitch * 0.3;
    p[0] = x; p[1] = y;
    if (d > want && d < 90) { const gx = at(x + e, y) - at(x - e, y), gy = at(x, y + e) - at(x, y - e), l = ferroSpan(gx, gy); if (l > e * 0.4) { const f = Math.min(d - want, pitch * 0.25) / l; p[0] -= gx * f; p[1] -= gy * f; } }
  }

  /* ---- the way of the magnet: along the lines, turning back at the end of each; round and round for a ring ---- */
  const path: [number, number][] = [], over = 0.05;
  if (rows.length) rows.forEach((r, k) => {
    const y = -(r.y - midY) * best * tallen, a = r.a * best - over, b = r.b * best + over;
    path.push(k & 1 ? [b, y] : [a, y], k & 1 ? [a, y] : [b, y]);
  });
  else { const R = Math.min(wide, tall / o.lift) * 0.27; for (let k = 0; k <= 24; k++) { const a = Math.PI * 1.1 - (k / 24) * Math.PI * 2.05; path.push([Math.cos(a) * R, Math.sin(a) * R]); } }
  const run = [0];
  for (let k = 1; k < path.length; k++) run.push(run[k - 1] + ferroSpan(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]));
  const total = run[run.length - 1] || 1;
  const when = (x: number, y: number) => {
    let near = 1e9, turn = 0;
    for (let k = 1; k < path.length; k++) {
      const [ax, ay] = path[k - 1], [bx, by] = path[k], l = run[k] - run[k - 1] || 1e-6;
      const s = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (l * l)), d = ferroSpan(ax + (bx - ax) * s - x, ay + (by - ay) * s - y);
      if (d < near && (rows.length ? k & 1 : true)) { near = d; turn = (run[k - 1] + l * s) / total; }
    }
    return turn;
  };
  const sorted = <T extends [number, number]>(list: T[]) => list.map((p) => ({ p, t: when(p[0], p[1]) })).sort((a, b) => a.t - b.t);
  const h = sorted(homes), c = sorted(cones);

  /* ---- the drop everything comes from: as much liquid as the word holds ---- */
  const radius = Math.sqrt((Math.max(1, homes.length) * 0.866 * grain * grain) / Math.PI) + grain * 0.2;
  const spare = Math.max(0, wide / 2 - radius);
  const drop: [number, number] = [-spare * 0.5, height > width ? tall * 0.1 : tall * 0.05];
  const load = FERRO_ROUND * o.swell * o.swell;
  const word = ferroSwell(sd, fx, fy, 1 / px, load, FERRO_PUDDLE);
  /* for a round drop the same equation has an answer on paper: a Bessel function of the distance */
  const bessel = (x: number) => { const y = (x * x) / 4; let t = 1, u = 1; for (let k = 1; k < 15; k++) { t *= y / (k * k); u += t; } return u; };
  const full = load * FERRO_PUDDLE * FERRO_PUDDLE, rim = bessel(radius / FERRO_PUDDLE);
  const wall = (full * (1 - bessel((radius * 0.998) / FERRO_PUDDLE) / rim)) / 0.002;      // slope at the rim, carried on outside
  const ball = (x: number, y: number) => {
    const r = ferroSpan(x - drop[0], y - drop[1]);
    return r < radius ? full * (1 - bessel(r / FERRO_PUDDLE) / rim) : Math.max(-full, (1 - r / radius) * wall);
  };
  const shapes = new Float32Array(fx * fy * 2);
  let high = 1e-6;
  for (let n = 0; n < word.length; n++) if (word[n] > high) high = word[n];
  const crown = ball(drop[0], drop[1]), peak = Math.max(high, crown);
  for (let j = 0, n = 0; j < fy; j++) for (let i = 0; i < fx; i++, n++) {
    shapes[n * 2] = word[n] - high;
    shapes[n * 2 + 1] = ball((i + 0.5) / px - sx / 2, (j + 0.5) / px - sy / 2) - crown;
  }

  const cell = Math.sqrt((sx * sy) / 12500);
  return {
    wide, tall, sx, sy, fx, fy, shapes, crests: [high, crown], peak, cell, nx: Math.round(sx / cell), ny: Math.round(sy / cell),
    drop, radius, grain, path, pitch, glyphs: items.length,
    home: new Float32Array(h.flatMap(({ p }) => p)), turn: new Float32Array(h.map(({ t }) => t)),
    cone: new Float32Array(c.flatMap(({ p }) => p)), coneTurn: new Float32Array(c.map(({ t }) => t)),
    // A pole is strongest along its edges, and no two places are quite alike.
    coneField: new Float32Array(c.map(({ p }, k) => (1 + 0.16 * clamp(1 + at(p[0], p[1]) / (pitch * 0.9))) * (0.9 + 0.22 * hash(k, 5, o.seed)))),
  };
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

/* ================================================================================ pieces/ferro */

/**
 * Ferro: magnetic liquid on a white opal plate, and a magnet under it. The liquid stands up in cones where the field
 * is strong enough, runs after the magnet and stays behind wherever it finds the poles of a word.
 */
const ferroParams = {
  text: text('FIELD', '文字', { max: 40, multiline: true, hint: '可換行；留空會變成一個環' }),
  font: font('800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  liquid: color('#0a0a0a', '液體顏色'),
  finish: pick('ferro', '材質', { ferro: '磁流體', chrome: '液態金屬', lacquer: '漆' }),
  ground: color('#f4f4f2', '底板', { clear: true }),
  magnet: color('#f0240a', '磁鐵顏色'),
  field: num(1, '磁場', { min: 0.4, max: 1.5, unit: '×', hint: '太弱就立不起來；越強越高、追得越緊' }),
  rest: num(0, '停留時的磁場', { min: 0, max: 1, hint: '0 = 尖刺全部收平；1 = 一直立著' }),
  height: num(1, '尖刺高度', { min: 0.3, max: 1.6, unit: '×' }),
  spacing: num(1, '尖刺間距', { min: 0.8, max: 2, unit: '×' }),
  swell: num(1, '飽滿', { min: 0.5, max: 1.4, unit: '×', hint: '液面鼓起多高' }),
  thick: num(0.3, '黏稠', { min: 0, max: 1, hint: '低：像水；高：像蜜' }),
  light: num(-12, '燈箱方向', { min: -60, max: 60, step: 1, unit: '°' }),
};
type FerroOptions = Values<typeof ferroParams>;

function ferroScore(): Score {
  const under = 0.56, burst = 0.7, off = 1.3, write = 2.15, done = 3.3, hold = 6.05, end = 8.2;
  return {
    tracks: {
      travel: { label: '磁鐵走位', count: 1, keys: [
        { t: 0, v: 0, e: [0.25, 0.3, 0.3, 1] }, { t: under, v: 1, e: 'hold' }, { t: off, v: 1, e: [0.5, 0, 0.5, 0.95] }, { t: write, v: 2, e: [0.3, 0.12, 0.7, 0.9] },
        { t: done, v: 3, e: [0.3, 0.3, 0.7, 1] }, { t: done + 0.42, v: 4, e: 'hold' }, { t: end - 0.55, v: 4, e: [0.2, 0, 0.6, 0.9] }, { t: end, v: 5 },
      ] },
      field: { label: '磁場', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: 0.25, v: 0, e: curves.swing }, { t: burst - 0.08, v: 0.8, e: [0.6, 0, 0.5, 1] }, { t: burst + 0.12, v: 1.05, e: 'linear' }, { t: off, v: 1.12, e: 'linear' }, { t: done, v: 1.15, e: curves.swing }, { t: done + 0.35, v: 0 },
      ] },
      poles: { label: '字的磁場', count: 1, keys: [
        { t: write - 0.05, v: 0.9, e: 'linear' }, { t: done, v: 1.2, e: 'linear' }, { t: done + 0.22, v: 1.2, e: [0.4, 0, 0.7, 1] }, { t: done + 0.95, v: 0.3, e: 'linear' }, { t: hold, v: 0.3 },
      ] },
      cut: { label: '斷電', count: 1, keys: [{ t: hold, v: 0, e: 'hold' }, { t: hold + 0.02, v: 1 }] },
      gather: { label: '回流', count: 1, keys: [{ t: hold + 0.22, v: 0, e: [0.5, 0, 0.8, 0.7] }, { t: hold + 1.2, v: 1, e: 'linear' }, { t: end, v: 1 }] },
      calm: { label: '歸位', count: 1, keys: [{ t: 0, v: 1, e: curves.swing }, { t: 0.36, v: 0, e: 'hold' }, { t: end - 0.8, v: 0, e: [0.4, 0, 0.3, 1] }, { t: end - 0.08, v: 1 }] },
      camera: { label: '鏡頭', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: off, v: 0.12, e: curves.swing }, { t: done + 0.6, v: 0.84, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 },
      ] },
      lamp: { label: '燈位', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: done, v: 0.3, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 }] },
    },
    marks: [{ t: burst, label: '立起' }, { t: write, label: '寫字' }, { t: done, label: '離開' }, { t: hold, label: '斷電' }],
    hold,
    end,
  };
}

const FERRO_FAR = 3.0;                 // distance of the camera
const ferroTip = (v: number) => mix(0.72, 0.93, v);    // its height above the plate, in radians

/** The camera, looking at the middle of the plate from the front. */
function ferroCamera(wide: number, tall: number, v: number, yaw: number) {
  const a = ferroTip(v), ce = Math.cos(a), se = Math.sin(a), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const f = [-sy * ce, cy * ce, -se], r = [cy, sy, 0];
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const eye = f.map((c, i) => -c * FERRO_FAR + (i === 2 ? 0.02 : 0));
  const zoom = FERRO_FAR / (tall / 2);
  return { eye, f, r, u, lens: [(zoom * tall) / wide, zoom] };
}

function ferroMount(host: Host<FerroOptions>): Renderer {
  const g = new GL(host.canvas(), {});
  const { gl } = g;
  const pour = g.program(quadVert, ferroPoolFrag);
  const cone = g.program(ferroConeVert, ferroConeFrag);
  const crown = g.program(quadVert, ferroCapFrag);
  const flat = g.program(quadVert, ferroLowFrag);
  const dusk = g.program(quadVert, ferroShadeFrag);
  const along = g.program(quadVert, ferroSightFrag);
  const calmer = g.program(quadVert, ferroSmoothFrag);
  const smear = g.program(quadVert, ferroSmearFrag);
  const show = g.program(quadVert, ferroFrag);
  const skin = g.target(8, 8, { float: true }), cap = g.target(8, 8, { float: true }), low = g.target(8, 8, { float: true });
  const shade = g.target(8, 8, { float: true }), sight = g.target(8, 8, { float: true }), soft = g.target(8, 8, { float: true }), plain = g.target(8, 8);
  const tex = (): Tex => ({ tex: gl.createTexture()!, width: 1, height: 1 });
  const shapes = tex(), grid = tex();
  const fill = (t: Tex, w: number, h: number, inner: number, format: number, d: Float32Array) => {
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (t.width === w && t.height === h) { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, format, gl.FLOAT, d); return; }
    t.width = w;
    t.height = h;
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, format, gl.FLOAT, d);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  };

  let plate: FerroPlate | null = null, world: FerroWorld | null = null, sim: Sim<FerroState> | null = null, mesh: Mesh | null = null;
  let plates = 0, simKey = '', leaving = true;
  let data = new Float32Array(0), feet = new Float32Array(0), leans = new Float32Array(0);

  const view = (t: number) => { const v = at(host.score, 'camera', t); return ferroCamera(plate!.wide, plate!.tall, v, 0.05 - 0.09 * v); };
  /** The place on the plate under a point of the stage. */
  const spot = (x: number, y: number, t: number): [number, number] => {
    const c = view(t), a = (x * 2 - 1) / c.lens[0], b = (1 - y * 2) / c.lens[1];
    const d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b), k = -c.eye[2] / d[2];
    return [c.eye[0] + d[0] * k, c.eye[1] + d[1] * k];
  };

  /** Where the magnet is: in from the right, under the drop, once around, along the lines, and out. */
  function puck(v: number): [number, number] {
    const p = plate!, [dx, dy] = p.drop, path = p.path, w = p.wide / 2, h = p.tall / 2, tall = p.tall > p.wide;
    const from: [number, number] = tall ? [w * 0.5, -h * 0.95] : [w * 0.74, -h * 0.55];
    const curve = (a: number[], b: number[], c: number[], d: number[], k: number): [number, number] => {
      const q = 1 - k, e = [q * q * q, 3 * q * q * k, 3 * q * k * k, k * k * k];
      return [0, 1].map((i) => a[i] * e[0] + b[i] * e[1] + c[i] * e[2] + d[i] * e[3]) as [number, number];
    };
    const first = path[0], last = path[path.length - 1];
    if (v <= 1) return curve(from, [w * 0.45, -h * 0.75], [dx + w * 0.5, dy - h * 0.1], [dx, dy], clamp(v));
    if (v <= 2) return curve([dx, dy], tall ? [dx + w * 1.0, dy - h * 0.25] : [dx + w * 1.5, dy + h * 0.75], tall ? [first[0] + w * 0.9, first[1] - h * 0.55] : [dx + w * 0.75, dy - h * 1.75], first, v - 1);
    if (v <= 3) {
      const run = [0];
      for (let k = 1; k < path.length; k++) run.push(run[k - 1] + Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]));
      const s = (v - 2) * run[run.length - 1];
      let k = 1;
      while (k < path.length - 1 && run[k] < s) k++;
      const m = clamp((s - run[k - 1]) / (run[k] - run[k - 1] || 1));
      return [mix(path[k - 1][0], path[k][0], m), mix(path[k - 1][1], path[k][1], m)];
    }
    const way = last[0] >= 0 ? 1 : -1, gone: [number, number] = [way * (w + 0.45), last[1] - h * 0.1];
    if (v <= 4) return [mix(last[0], gone[0], v - 3), mix(last[1], gone[1], v - 3)];
    const start: [number, number] = tall ? [from[0] + 0.1, from[1] - 0.5] : [w + 0.35, from[1] + 0.2], k = v - 4;
    return [mix(start[0], from[0], k), mix(start[1], from[1], k)];
  }

  function wake() {
    const o = host.opts, s = host.score;
    const key = JSON.stringify([plates, o.thick, o.field, o.rest, s.hold, s.end, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    const clip = (t: number) => (leaving ? t : Math.min(t, s.hold - 1e-3));
    world = ferroWorld({
      plate: plate!, thick: o.thick, field: o.field,
      cue: (time) => {
        const t = clip(time), v = at(s, 'travel', t), [x, y] = puck(v), poles = at(s, 'poles', t);
        return { x, y, pull: at(s, 'field', t), write: clamp(v - 2) * 1.0001, poles: Math.max(poles, o.rest * 1.15 * (v > 2 ? 1 : 0)), cut: at(s, 'cut', t), gather: at(s, 'gather', t) };
      },
      pick: (x, y, t) => spot(x, y, clip(t)),
    });
    sim = new Sim<FerroState>({ dt: FERRO_DT, every: 24, init: world.init, clone: world.clone, advance: world.advance }, host.input);
  }

  function lay() {
    const o = host.opts;
    const end = (x: number, y: number, z: number, wide: number, tall: number): [number, number] => {
      const c = ferroCamera(wide, tall, 1, -0.04), d = [x - c.eye[0], y - c.eye[1], z - c.eye[2]], dot = (a: number[]) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2], w = dot(c.f);
      return [(dot(c.r) / w) * c.lens[0], (dot(c.u) / w) * c.lens[1]];
    };
    const p = plate = ferroPlate(host.width, host.height, { text: o.text, font: o.font, spacing: o.spacing, swell: o.swell, seed: o.seed, lift: Math.sin(ferroTip(0)) }, end);
    plates++;
    fill(shapes, p.fx, p.fy, gl.RG16F, gl.RG, p.shapes);
    const K = p.coneTurn.length;
    data = new Float32Array(p.nx * p.ny * 4); feet = new Float32Array(K * 4); leans = new Float32Array(K * 2);
    mesh?.dispose();
    mesh = g.mesh({ corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) }, at: { size: 4, data: feet, instanced: true }, lean: { size: 2, data: leans, instanced: true } }, ['corner', 'at', 'lean']);
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!plate || ['*', 'size', 'font', 'text', 'seed', 'spacing', 'swell'].some((k) => changed.has(k))) lay();
      return Math.max(1, plate!.glyphs);
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, quality }) {
      const { opts: o, score: s } = host;
      wake();
      // Past the hold either the way out is played or a visitor's take goes on: two different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold); }
      const p = plate!, H = g.canvas.height;
      const state = sim!.at(clock), moment = clock - Math.floor(clock / FERRO_DT + 1e-6) * FERRO_DT;
      const settle = at(s, 'calm', t);
      let [x0, y0, x1, y1] = world!.pose(state, moment, data);
      if (settle > 0) { x0 = Math.min(x0, p.drop[0] - p.radius); x1 = Math.max(x1, p.drop[0] + p.radius); y0 = Math.min(y0, p.drop[1] - p.radius); y1 = Math.max(y1, p.drop[1] + p.radius); }
      /* only where there is liquid, and a little around it */
      const only = (t: Target, by: number) => {
        const u = (x: number) => clamp(Math.round((x / p.sx + 0.5) * t.width), 0, t.width), v = (y: number) => clamp(Math.round((y / p.sy + 0.5) * t.height), 0, t.height);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(u(x0 - by), v(y0 - by), Math.max(1, u(x1 + by) - u(x0 - by)), Math.max(1, v(y1 + by) - v(y0 - by)));
      };
      const tallest = world!.stand(state, moment, p.pitch * 1.45 * o.height, feet, leans);
      mesh!.update('at', feet);
      mesh!.update('lean', leans);
      fill(grid, p.nx, p.ny, gl.RGBA16F, gl.RGBA, data);

      /* the working maps: a little coarser on a slow device */
      const fine = quality > 0.75 ? 1 : quality > 0.4 ? 0.7 : 0.62, mw = Math.round((p.fx * fine) / 8) * 8, mh = Math.round((p.fy * fine) / 8) * 8;
      if (skin.width !== mw || skin.height !== mh) {
        g.resize(skin, mw, mh);
        /* two numbers are enough here, and half as much to fetch */
        if (g.half) { gl.bindTexture(gl.TEXTURE_2D, skin.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, mw, mh, 0, gl.RG, gl.HALF_FLOAT, null); }
      }
      for (const t of [cap, sight]) g.resize(t, mw / 8, mh / 8);
      for (const t of [low, shade, soft]) g.resize(t, mw / 4, mh / 4);
      const open = 0.5 / 24, [mx1, my1] = puck(at(s, 'travel', t - open / 2)), [mx2, my2] = puck(at(s, 'travel', t + open / 2));
      const size = [p.sx, p.sy], v = at(s, 'travel', t), [mx, my] = puck(v), pull = at(s, 'field', t) * o.field, cut = at(s, 'cut', t);
      const lift = p.peak * 0.9 * pull * (1 - 0.6 * clamp(state.risen)), exit = t > s.hold + 0.6 || v < 1.5, base = p.crests[exit ? 1 : 0];
      const shiver = clamp((t - 0.12) / 0.3) * clamp((0.95 - t) / 0.25);
      g.blend('off');
      g.begin(skin, [-0.4 * p.peak - base, 0, 0, 0]); only(skin, 0.1);
      pour.use({
        grid, shapes, size, cells: [p.nx, p.ny], crests: p.crests, peak: base, which: exit ? 1 : 0, settle,
        levels: [p.peak * 1.6, 0.42 * clamp(state.risen), p.peak],
        magnet: [mx, my, lift, 0.17], hand: [state.hx, state.hy, p.peak * 0.8 * state.hand * o.field, 0.13],
        ripple: [mx, my, 0.05 * shiver, t * 46], breath: [0.012 * (1 - cut) * (1 - settle), clock * 1.7],
      });
      g.draw();
      g.blend('add');
      cone.use({ size, blunt: 0.09 });
      g.draw(mesh!, gl.TRIANGLE_STRIP);
      g.blend('off');
      gl.disable(gl.SCISSOR_TEST);
      g.begin(cap); only(cap, 0.16); crown.use({ skin, peak: base, texel: [1 / mw, 1 / mh] }); g.draw();
      gl.disable(gl.SCISSOR_TEST);
      g.begin(low); only(low, 0.14); flat.use({ skin, peak: base, texel: [1 / mw, 1 / mh] }); g.draw();

      const cam = view(t), a = (o.light * Math.PI) / 180, drift = at(s, 'lamp', t);
      const L = [-0.55 + 0.2 * drift + Math.sin(a) * 0.6, 0.75, 1.25], l = Math.hypot(...L), toLight = L.map((c) => c / l);
      gl.disable(gl.SCISSOR_TEST);
      g.begin(shade); only(shade, 0.27); dusk.use({ low, size, toLight }); g.draw();
      gl.disable(gl.SCISSOR_TEST);
      g.begin(soft, null); calmer.use({ shade, texel: [4 / mw, 4 / mh] }); g.draw();
      const tops = Math.sqrt(p.peak * 1.6 + lift + tallest * tallest * 1.6) + 0.004;
      g.begin(sight, null); along.use({ cap, size, eye: cam.eye, tops }); g.draw();

      const [gr, gg, gb, ga] = linear(o.ground), metal = o.finish === 'chrome', lacquer = o.finish === 'lacquer';
      const own = linear(o.liquid).slice(0, 3);
      gl.disable(gl.SCISSOR_TEST);
      const look = {
        skin, sight, shade: soft, size, peak: base, fine, texel: [p.sx / mw, p.sy / mh], lens: cam.lens, pixel: p.tall / H, tops,
        eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f,
        box: [-0.12 + 0.35 * drift, -1.15, 0.95, 0.42], 
        side_: [-2.0 + 0.2 * drift, 0.1, 1.5, 0.85], strip: [0.25 - 0.3 * drift, 0.62, 1.9, 0.9], silk: [0.12 + 0.62 * drift, 1.25, 0.66, 0.62], lamp: [Math.cos(a), Math.sin(a), 1.7],
        puck: [mx, my, 0.062, 1], dash: Math.hypot(mx2 - mx1, my2 - my1) < 0.6 ? [mx2 - mx1, my2 - my1] : [0, 0],   // off stage it changes sides
        hand: [state.hx, state.hy, 0.062, state.hand > 0.02 ? state.hand : 0],
        paint: linear(o.magnet).slice(0, 3), ground: [gr, gg, gb], body: metal ? [0.86, 0.87, 0.88] : own,
        stuff: [metal ? 1 : 0, metal ? 0.004 : 0.003, 0.048, lacquer ? 1 : 0], bare: ga < 0.5 ? 1 : 0, pale: ga > 0.5 && Math.min(gr, gg, gb) > 0.25 ? [gr, gg, gb].map((c) => c ** (1 / 2.4)) : [0, 0, 0], toLight,
      };
      /* the fastest liquid decides whether the shutter matters at all */
      const rush = world!.speed(state) * open * (H / p.tall);
      if (rush < (fine < 1 ? 2.2 : 1.2)) { g.begin(null); show.use(look); g.draw(); return; }
      g.resize(plain, g.canvas.width, H);
      g.begin(plain, null); show.use(look); g.draw();
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, plain.fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
      gl.blitFramebuffer(0, 0, plain.width, H, 0, 0, plain.width, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      g.begin(null, null);
      /* nothing but the liquid is drawn out: leave the rest alone */
      let left = 1, right = -1, foot = 1, head = -1;
      for (const x of [x0 - 0.1, x1 + 0.1]) for (const y of [y0 - 0.1, y1 + 0.1]) for (const z of [0, tops]) {
        const e = [x - cam.eye[0], y - cam.eye[1], z - cam.eye[2]], dot = (a: number[]) => a[0] * e[0] + a[1] * e[1] + a[2] * e[2], w = dot(cam.f), sx = (dot(cam.r) / w) * cam.lens[0], sy = (dot(cam.u) / w) * cam.lens[1];
        left = Math.min(left, sx); right = Math.max(right, sx); foot = Math.min(foot, sy); head = Math.max(head, sy);
      }
      const px = (v: number, of: number) => Math.round(clamp(v * 0.5 + 0.5) * of);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(px(left, plain.width), px(foot, H), Math.max(1, px(right, plain.width) - px(left, plain.width)), Math.max(1, px(head, H) - px(foot, H)));
      smear.use({ plain, grid, size, open, eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens: cam.lens, view: [g.canvas.width, H] });
      g.draw();
      gl.disable(gl.SCISSOR_TEST);
    },
    dispose: () => g.dispose(),
  };
}

const ferro = define({
  id: 'ferro',
  params: ferroParams,
  score: ferroScore,
  mount: ferroMount,
  poster: 0.6,
  ratio: 0.675,
  interactive: 'press',
  touch: 'pan-y',
  settle: 2.6,
  say: (o) => o.text,
});

export type { Piece, ScoreEdit, Key, Ease };
export { ferro };
