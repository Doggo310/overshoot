/**
 * 繩  Rope
 * 一條繩鬆鬆繞在地上的釘子間，兩頭一拉，繃緊就是字。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { rope } from './rope';
 *   const piece = rope('#stage', { text: 'hold' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 rope.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={rope} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.18:1。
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
 * 軌道　left 左端拉力、right 右端拉力、creep 繃緊滑動、throw_ 甩出、camera 鏡頭、lamp 燈位
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 字是拉出來的：繩子繞過每根釘子最短的走法，剛好就是這個字。
 * · 英文小寫是連筆草寫，大寫和數字是印刷體，都是專門畫的一筆字，三到六個字母最好認；中文沿筆畫中線走，六畫以內的字比較清楚。
 * · 繩子逐格模擬，直接跳到後段要補算一下，之後就有存檔。
 * · 地面可以設成透明，只留繩子、釘子和影子，疊在別的畫面上。
 *
 * 選項
 *   text         'hold'                文字，最多 40 字          文字：英文和數字有專屬的一筆字；其他字沿中線走
 *   font         字重與字體名稱                                  字體（中文與符號）
 *                '900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   rope         '#f0240a'             顏色                      繩子顏色
 *   mark         '#0a0a0a'             顏色                      標線顏色：編在裡面的一股；繩子滑動和滾動時看得出來
 *   ground       '#8b8b88'             顏色或 'transparent'      水泥顏色
 *   peg          '#0a0a0a'             顏色                      釘子顏色
 *   thick        1                     0.6–1.35 ×                粗細
 *   slack        1.5                   1.15–1.75 ×               鬆的長度：拉緊前，畫面裡的繩子是字的幾倍長
 *   pull         1                     0.4–1.6 ×                 拉力：越大收得越快，拉緊時抖得越急
 *   braid        1                     0.6–1.8 ×                 編紋大小
 *   tall         1                     0.6–1.15 ×                字高
 *   grit         0.6                   0–1                       砂塵
 *   light        0                     -60–60 °                  燈的方向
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

/* ========================================================================= pieces/rope/shaders */

const ropeNoise = `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = p - i, u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

/** Cast concrete, made once: how pale it is, how it slopes, how deep the holes are. */
const ropeConcreteFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec2 span;                     // the floor this covers, in units
uniform vec2 shift;
uniform float px, joint;               // one texel, in units; where the saw went through
out vec4 o;
${ropeNoise}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.1; a *= 0.5; } return s; }
/* air that was caught in the mould */
float holes(vec2 p, float size, float chance) {
  vec2 c = floor(p / size);
  float deep = 0.0;
  for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) {
    vec2 k = c + vec2(float(i) - 1.0, float(j) - 1.0);
    float h = hash(k + 3.7);
    if (h > chance) continue;
    vec2 m = (k + 0.2 + 0.6 * vec2(hash(k + 11.0), hash(k + 23.0))) * size;
    float r = size * (0.035 + 0.11 * pow(hash(k + 41.0), 5.0)), d = length((p - m) * vec2(1.0, 0.8 + 0.5 * hash(k + 5.0))) + 0.25 * r * (noise(p / r * 1.4) - 0.5);
    deep = max(deep, 1.0 - smoothstep(r * 0.74, r + px * 0.6, d));
  }
  return deep;
}
float height(vec2 p) {
  float h = 0.020 * fbm(p * 2.3) + 0.0075 * fbm(p * 11.0 + 3.0);
  /* the float left long flat arcs */
  vec2 q = p - vec2(-6.0, -9.0);
  float ring = length(q);
  h += 0.0016 * noise(vec2(ring * 26.0, atan(q.y, q.x) * 2.0)) * smoothstep(0.3, 0.7, noise(p * 0.9 + 4.0));
  h += 0.0013 * noise(p / (px * 2.0 + 0.004)) * (0.4 + 1.2 * noise(p * 1.7));
  h -= 0.030 * holes(p, 0.75, 0.34) + 0.014 * holes(p + 5.3, 0.21, 0.24);
  float cut = abs(p.y - joint - 0.004 * noise(vec2(p.x * 9.0, 1.0)));
  h -= 0.05 * smoothstep(0.018 + px * 0.5, 0.010, cut);
  return h;
}
void main() {
  vec2 p = (uv - 0.5) * span + shift;
  float e = px * 0.9, h = height(p), a = height(p + vec2(e, 0.0)), b = height(p + vec2(0.0, e));
  vec2 g = vec2(a - h, b - h) / e;
  float pale = 0.5 + 0.62 * (fbm(p * 0.6 + 9.0) - 0.48) + 0.26 * (fbm(p * 3.4 + 21.0) - 0.48) + 0.09 * (noise(p / (px * 1.6 + 0.003)) - 0.5);
  /* a dark rim where water stood, a pale bloom of lime */
  float w = fbm(p * 0.55 + 31.0);
  pale -= 0.045 * smoothstep(0.03, 0.0, abs(w - 0.52) - 0.004);
  pale += 0.10 * smoothstep(0.56, 0.72, fbm(p * vec2(0.8, 1.3) + 50.0));
  float cut = smoothstep(0.018 + px * 0.6, 0.010, abs(p.y - joint - 0.004 * noise(vec2(p.x * 9.0, 1.0))));
  pale += 0.05 * (noise(vec2(p.x * 0.7, step(joint, p.y) * 9.0)) - 0.5) + 0.05 * step(joint, p.y) - 0.03;
  float pit = max(cut, max(holes(p, 0.75, 0.34), 0.8 * holes(p + 5.3, 0.21, 0.24)));
  o = vec4(clamp(pale, 0.0, 1.0), clamp(g * 0.42 + 0.5, 0.0, 1.0), 1.0 - pit);
}`;

/**
 * What stands between the floor and the light. A round bar keeps its shadow outline from any side, so every piece of
 * rope is simply drawn again where its shadow falls.
 */
const ropeCastVert = `#version 300 es
layout(location = 0) in vec4 a;        // place, side
layout(location = 1) in vec4 b;        // direction, length along the rope
layout(location = 2) in vec4 c;        // speed, turn
uniform vec2 span;
uniform vec3 lamp;                     // towards the light, divided by its height
uniform float r, open, wide, flat_;    // flat_ = 1: straight down instead of along the light
out vec3 v;                            // across, height, half width of the smear
void main() {
  vec3 lean = vec3(lamp.xy * (1.0 - flat_), 0.0);
  vec2 q = a.xy - lean.xy * a.z, t = b.xy - lean.xy * b.z;
  float l = length(t);
  t = l > 1e-4 ? t / l : vec2(1.0, 0.0);
  vec2 n = vec2(-t.y, t.x);
  /* the round bar seen along the light: r from the middle at right angles to the ray, more across the floor */
  float tilt = dot(n, lean.xy), grow = sqrt(1.0 + tilt * tilt);
  float smear = abs(dot(c.xy - lean.xy * c.z, n)) * open * 0.5, half_ = r * grow;
  float reach = flat_ > 0.5 ? half_ * wide : half_ + 0.012 + a.z * 0.36 + smear;
  gl_Position = vec4((q + n * a.w * reach) / span * 2.0, 0.0, 1.0);
  v = vec3(a.w * reach / half_, a.z, smear / half_);
}`;
const ropeCastFrag = `#version 300 es
precision highp float;
in vec3 v;
uniform float r, flat_;
out vec4 o;
void main() {
  float x = abs(v.x);
  if (flat_ > 0.5) {
    /* how much of the sky the bar takes from the floor beside it, and how high its back is */
    float lift = max(v.y / r - 1.0, 0.0), d = x * x + (lift + 1.0) * (lift + 1.0);
    float shut = 1.0 / d * smoothstep(3.4, 1.0, x);
    o = vec4(0.0, 0.0, shut * 0.98, x < 1.0 ? (v.y + r * sqrt(1.0 - x * x)) / (r * 10.0) : 0.0);
    return;
  }
  float soft = 0.10 + 0.30 * max(v.y / r - 1.0, 0.0) * 0.55 + v.z;
  float dark = smoothstep(1.0 + soft, 1.0 - soft, x) * (1.0 / (1.0 + v.z * 1.2));
  o = vec4(dark, x < 1.0 ? (v.y + r * sqrt(1.0 - x * x)) / (r * 10.0) : 0.0, 0.0, 0.0);
}`;

const ropeLight = `
uniform sampler2D veil;                // shadow of the lamp, height that casts it, closed sky, height
uniform vec2 span;
uniform vec3 lamp, key, sky;           // towards the light over its height; colours
uniform vec3 toLight;
uniform float r;
uniform vec4 pool;                     // where the light falls: middle, size, how dark it gets outside
/* film: what is too bright bends over and keeps its colour */
vec3 film(vec3 c) { float m = max(c.r, max(c.g, c.b)); return m < 0.62 ? c : c * ((0.62 + 0.34 * (1.0 - exp(-(m - 0.62) / 0.34))) / m); }
float fall(vec2 p) { vec2 d = (p - pool.xy) / pool.z; return mix(pool.w, 1.0, exp(-dot(d, d))); }
`;

const ropeFloorFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D stone;
uniform vec2 stoneSpan;
uniform vec3 eye, camR, camU, camF, ground, glow;
uniform vec2 lens;
uniform float bare;
out vec4 o;
${glslKit}
${ropeLight}
void main() {
  vec2 s = uv * 2.0 - 1.0;
  vec3 D = camF + camR * (s.x * lens.x) + camU * (s.y * lens.y);
  vec2 p = eye.xy - D.xy / D.z * eye.z;
  vec2 q = p / span + 0.5;
  vec4 c = textureLod(veil, q, 0.0);
  /* soften what the coarse map leaves hard */
  vec2 e = 0.75 / vec2(textureSize(veil, 0));
  c = 0.5 * c + 0.125 * (textureLod(veil, q + e, 0.0) + textureLod(veil, q - e, 0.0) + textureLod(veil, q + vec2(e.x, -e.y), 0.0) + textureLod(veil, q + vec2(-e.x, e.y), 0.0));
  float shut = c.z, lit = 1.0 - c.x;
  vec4 t = texture(stone, p / stoneSpan + 0.5);
  vec3 N = normalize(vec3(-(t.yz - 0.5) / 0.42, 1.0));
  float nl = max(dot(N, toLight), 0.0), f = fall(p);
  vec3 alb = ground * (0.42 + 1.16 * t.x) * mix(0.45, 1.0, t.w);
  float open_ = 1.0 - 0.93 * shut;
  vec3 col = alb * (key * nl * lit * f * (1.0 - 0.35 * shut * shut) + sky * open_ * open_ * (0.35 + 0.65 * f) * mix(0.5, 1.0, t.w));
  /* red light off the rope, on the side that sees the lamp */
  vec2 g = vec2(textureLod(veil, q + vec2(r * 0.9 / span.x, 0.0), 0.0).z - textureLod(veil, q - vec2(r * 0.9 / span.x, 0.0), 0.0).z, textureLod(veil, q + vec2(0.0, r * 0.9 / span.y), 0.0).z - textureLod(veil, q - vec2(0.0, r * 0.9 / span.y), 0.0).z);
  float toward = max(-dot(g, normalize(toLight.xy)), 0.0);
  col += alb * glow * f * lit * min(toward * 0.55, 0.4);
  col = film(col);
  if (bare > 0.5) { float a = 1.0 - (1.0 - 0.72 * c.x * f) * open_; o = vec4(vec3(0.0), a); return; }
  o = vec4(toSrgb(col) + dither(gl_FragCoord.xy), 1.0);
}`;

/* ---- pegs: round bars of blackened steel ---- */
const ropePegVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec2 at;
uniform vec3 eye, camR, camU, camF;
uniform vec2 lens;
uniform float rp, tall;
out vec3 w;
out vec2 foot;
void main() {
  /* a board that faces the lens and holds the whole bar */
  vec3 m = vec3(at, tall * 0.5), V = normalize(eye - m);
  vec3 side_ = normalize(cross(vec3(0.0, 0.0, 1.0), V)), up = cross(V, side_);
  w = m + side_ * corner.x * rp * 1.5 + up * corner.y * (rp * 1.6 + tall * 0.5 * abs(up.z) ) + V * (rp + tall * 0.6);
  foot = at;
  vec3 d = w - eye;
  float z = dot(d, camF);
  gl_Position = vec4(dot(d, camR) / lens.x, dot(d, camU) / lens.y, 0.0, z);
}`;
const ropePegFrag = `#version 300 es
precision highp float;
in vec3 w;
in vec2 foot;
uniform vec3 eye, steel, paint;
uniform float rp, tall, pixel;
out vec4 o;
${glslKit}
${ropeLight}
/* the room as polished black steel gives it back: a long soft box on the side of the lamp, a thin edge on the other */
vec3 room(vec3 R) {
  vec2 l = normalize(toLight.xy);
  float a = dot(R.xy, l), b = dot(R.xy, vec2(-l.y, l.x));
  float box = smoothstep(0.30, 0.55, a) * smoothstep(0.75, 0.35, abs(b)) * smoothstep(-0.05, 0.12, R.z);
  float edge = smoothstep(0.80, 0.92, -a) * smoothstep(0.0, 0.2, R.z);
  return vec3(box * 2.6 + edge * 0.9 + 0.10 + 0.25 * smoothstep(0.5, 1.0, R.z));
}
void main() {
  vec3 D = normalize(w - eye);
  vec2 e = eye.xy - foot;
  float soft = pixel;
  /* top disc */
  float t = (tall - eye.z) / D.z;
  vec2 top = e + D.xy * t;
  float dt = length(top), onTop = clamp((rp - dt) / soft + 0.5, 0.0, 1.0);
  /* wall */
  float A = dot(D.xy, D.xy), B = dot(e, D.xy), near_ = sqrt(max(dot(e, e) - B * B / A, 0.0));
  float C = dot(e, e) - rp * rp, disc = max(B * B - A * C, 0.0), tw = (-B - sqrt(disc)) / A;
  float z = eye.z + D.z * tw;
  float wall = clamp((rp - near_) / soft + 0.5, 0.0, 1.0) * step(z, tall) ;
  vec2 low = e + D.xy * (-eye.z / D.z);
  float ends = z < 0.0 ? clamp((rp - length(low)) / soft + 0.5, 0.0, 1.0) : 1.0;
  wall *= ends;
  float cover = max(onTop, wall);
  if (cover <= 0.002) discard;
  float f = fall(foot);
  vec3 col = vec3(0.0), lid = vec3(0.0);
  if (onTop > 0.0) {
    /* turned face with a broken edge */
    float bevel = smoothstep(rp * 0.72, rp * 0.98, dt);
    vec3 N = normalize(vec3(top / max(dt, 1e-4) * bevel * 0.9, 1.0));
    vec3 R = reflect(D, N);
    float ring = 0.5 + 0.5 * sin(dt / rp * 26.0);
    float nl = max(dot(N, toLight), 0.0);
    lid = steel * (key * nl * 0.6 + sky) + room(R) * (0.05 + 0.03 * ring) * f + bevel * pow(max(dot(N, normalize(toLight - D)), 0.0), 24.0) * key * 0.5 * f;
  }
  if (onTop < 1.0) {
    vec3 P = vec3(e + D.xy * tw, max(z, 0.0)), N = normalize(vec3(P.xy, 0.0));
    vec3 R = reflect(D, N);
    float nl = max(dot(N, toLight), 0.0), fr = 0.06 + 0.7 * pow(1.0 - max(dot(N, -D), 0.0), 4.0);
    vec2 q = (foot + N.xy * rp - lamp.xy * P.z) / span + 0.5;
    float lit = 1.0 - smoothstep(0.0, 0.05, textureLod(veil, q + N.xy * 0.02 / span, 0.0).y * r * 10.0 - P.z - 0.04);
    float shut = textureLod(veil, (foot + N.xy * (rp + r)) / span + 0.5, 0.0).z;
    col = steel * (key * 0.7 * nl * lit + sky * (0.4 + 0.6 * clamp(P.z / (r * 2.0), 0.0, 1.0)));
    /* the rope that lies against it shows in it */
    vec3 seen = mix(room(R) * f * (0.35 + 0.65 * lit), paint * 0.55 * f, clamp(shut * 1.4, 0.0, 0.9) * smoothstep(r * 3.0, r * 1.2, P.z));
    col += seen * fr;
    col *= mix(0.45, 1.0, clamp(P.z / r, 0.0, 1.0));
  }
  col = mix(col, lid, onTop);
  o = vec4((toSrgb(film(col)) + dither(gl_FragCoord.xy)) * cover, cover);
}`;

/* ---- the rope ---- */
const ropeVert = `#version 300 es
layout(location = 0) in vec4 a;        // place, side
layout(location = 1) in vec4 b;        // direction, length along the rope
layout(location = 2) in vec4 c;        // speed, turn
layout(location = 3) in vec3 d;        // nearest peg: where from here, how sure
uniform vec3 eye, camR, camU, camF;
uniform vec2 lens;
uniform float r, open, pixel;
out vec4 body;                         // across, along, turn, pixels per radius
out vec3 P, T, S;                      // place on the middle line, direction, across
out vec3 peg;
out vec2 go;                           // how far it goes while the shutter is open: across, along
void main() {
  P = a.xyz;
  T = normalize(b.xyz);
  vec3 V = normalize(eye - P);
  S = cross(T, V);
  float l = length(S);
  S = l > 1e-3 ? S / l : camR;
  vec3 N = cross(S, T);
  go = vec2(dot(c.xyz, S), dot(c.xyz, T) * 0.45) * open / r;      // sliding along itself it keeps its flecks, as short streaks
  go.x *= smoothstep(0.08, 0.4, abs(go.x));      // a tremble stays sharp
  float z = dot(P - eye, camF), px = pixel * z / dot(-eye, camF) / r;
  float reach = 1.14 + px + 0.75 * abs(go.x);
  vec3 w = P + S * a.w * reach * r;
  vec3 e = w - eye;
  gl_Position = vec4(dot(e, camR) / lens.x, dot(e, camU) / lens.y, 0.0, dot(e, camF));
  body = vec4(a.w * reach, b.w, c.w - atan(S.z, max(N.z, 0.02)), 1.0 / px);
  peg = d;
}`;

const ropeFrag = `#version 300 es
precision highp float;
in vec4 body;
in vec3 P, T, S;
in vec3 peg;
in vec2 go;
uniform vec3 eye, paint, mark;
uniform vec4 braid;                    // strands round the rope, lengths of lay, relief, fuzz
uniform float rp, tall, pixel, samples;
out vec4 o;
${glslKit}
${ropeNoise}
${ropeLight}
const float TAU = 6.2831853;
/** Colour of the sheath where the rope shows x (across) and s (along). */
vec4 sheath(float x, float s, vec3 t, vec3 b, vec3 n, vec3 V, float fine) {
  float q = clamp(x, -0.9995, 0.9995), up = sqrt(1.0 - q * q);
  vec3 N = b * q + n * up, E = b * up - n * q;      // outward, and round the rope
  float th = asin(q) + body.z;
  float u = th / TAU * braid.x, v = s * braid.y;
  vec2 g = vec2(u + v, u - v), cell = floor(g), f = g - cell - 0.5;
  /* over two, under two, as a sheath is woven */
  float m = mod(cell.x - cell.y, 4.0);
  bool first = m < 1.5;
  vec2 w = first ? f : f.yx;                         // across the strand that lies on top, along it
  vec2 k = vec2(braid.x / TAU, braid.y);             // slope of a strand
  vec3 across = normalize(first ? E * k.x + t * k.y : E * k.x - t * k.y), run = normalize(first ? E * k.y - t * k.x : E * k.y + t * k.x);
  float c = w.x * 2.0, bulge = sqrt(max(1.0 - c * c * 0.92, 0.0));
  /* where it dives under the next one */
  float e = first ? (m < 0.5 ? w.y : -w.y) : (m < 2.5 ? -w.y : w.y), dive = smoothstep(0.1, 0.5, e);
  float relief = braid.z * fine, id = first ? cell.x : cell.y, lot = mod(id, braid.x), own = first && lot < 0.5 ? 1.0 : 0.0;
  vec3 M = normalize(N + across * c * 0.95 * relief);
  /* threads of a strand */
  float lace = w.x + 0.035 * sin(w.y * 5.0 + id * 2.0), yarn = sin(lace * 5.0 * TAU), thin_ = clamp(body.w * 0.55 / braid.x - 0.55, 0.0, 1.0);
  float hairs = noise(vec2(lace * 34.0 + id * 7.0, w.y * 1.6 + (cell.x + cell.y) * 3.1)) - 0.5;
  M = normalize(M + across * (yarn * 0.24 + hairs * 0.5) * thin_ * fine);
  float streak = 1.0 + (1.0 - fine) * 0.5 * (noise(vec2(th * 5.0, 7.0)) + 0.6 * noise(vec2(th * 13.0, 3.0)) - 0.8);
  float gap = streak * mix(1.0, smoothstep(0.0, 0.62, bulge) * (1.0 - 0.45 * dive), fine * 0.85);
  /* one strand in each family is of another colour */
  float tone = (0.90 + 0.16 * hash(vec2(lot, first ? 1.0 : 2.0)) + 0.05 * hash(cell)) * (1.0 + 0.30 * hairs * thin_ * fine) * (1.0 + 0.10 * yarn * thin_ * fine);
  vec3 dye = mix(paint * tone, mark, own * mix(0.5, 1.0, fine));

  vec3 W = P + N * r;
  vec2 at = (W.xy - lamp.xy * W.z) / span + 0.5;
  vec2 tx = 1.3 / vec2(textureSize(veil, 0));
  float over = 0.0;
  for (int i = 0; i < 4; i++) {
    float z = textureLod(veil, at + tx * vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0), 0.0).y * r * 10.0;
    over += smoothstep(r * 0.35, r * 0.95, z - W.z);
  }
  float lit = 1.0 - over * 0.25;
  /* a wide lamp reaches a little round the edge */
  float nl = max((dot(M, toLight) + 0.16) / 1.16, 0.0), round_ = max((dot(N, toLight) + 0.16) / 1.16, 0.0);
  nl = mix(nl, round_, 0.25);
  vec4 above = textureLod(veil, W.xy / span + 0.5, 0.0);
  float hid = smoothstep(r * 0.2, r * 1.7, above.w * r * 10.0 - W.z);
  float side_ = textureLod(veil, (P.xy + N.xy * r * 1.6) / span + 0.5, 0.0).w * r * 10.0;
  hid = max(hid, 0.65 * smoothstep(-0.4 * r, 1.4 * r, side_ - W.z) * (1.0 - max(N.z, 0.0)));
  float low = clamp((W.z) / (r * 1.6), 0.0, 1.0);          // the floor closes the lower half
  float sky_ = (0.30 + 0.70 * clamp(N.z * 0.6 + 0.4, 0.0, 1.0)) * (0.35 + 0.65 * low) * (1.0 - 0.85 * hid);
  float fa = fall(P.xy);
  vec3 H = normalize(toLight + V);
  /* nylon: a broad shine drawn out across the threads */
  float th1 = dot(run, H), shine = pow(max(1.0 - th1 * th1, 0.0), 40.0) * pow(max(dot(M, H), 0.0), 14.0);
  float sheen = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 col = dye * gap * (key * 0.54 * nl * lit * fa + sky * sky_ * (0.4 + 0.6 * fa));
  col += key * fa * lit * shine * gap * 0.10 * step(0.0, nl) * (0.35 + 0.65 * fine);
  col += dye * key * fa * lit * sheen * 0.2 * max(dot(N, toLight) + 0.35, 0.0);
  /* the pale floor throws some light back up */
  col += dye * vec3(0.24) * key * fa * max(-N.z + 0.25, 0.0) * (1.0 - hid) * 0.55 * low;
  return vec4(film(col), bulge);
}
void main() {
  vec3 t = normalize(T), b = normalize(S), n = cross(b, t), V = normalize(eye - P);
  float px = body.w, cells = px * TAU / braid.x * 0.5;                  // width of a strand in pixels
  float fine = smoothstep(1.0, 2.6, cells) * (1.0 - 0.6 * smoothstep(0.3, 1.6, abs(go.y) * braid.y));
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float take = clamp(ceil(max(abs(go.x) * px * 0.4, abs(go.y) * px * 0.12)), 1.0, samples);
  vec4 sum = vec4(0.0);
  float soft = 1.0 / (1.0 / px + (take > 1.5 ? abs(go.x) / take : 0.0));      // between two looks the edge goes on
  /* loose fibres stand off the edge */
  float s0 = body.y, hair = braid.w;
  for (int i = 0; i < 14; i++) {
    if (float(i) >= take) break;
    /* the outline is smeared evenly, only the weave inside it is jittered */
    float tau = (float(i) + 0.5) / take - 0.5, shake = take < 1.5 ? 0.0 : (jit - 0.5) / take;
    float x = body.x - go.x * tau, s = s0 - go.y * tau, ax = abs(x);
    /* the edge follows the strands */
    float th = (x < 0.0 ? -1.5708 : 1.5708) + body.z, ripple = 0.5 + 0.5 * cos((th / TAU * braid.x + s * braid.y) * TAU);
    float edge = 1.0 - 0.055 * (1.0 - ripple) * fine;
    float cover = clamp((edge - ax) * soft + 0.5, 0.0, 1.0);
    if (hair > 0.0 && ax > edge - 1.5 / px && ax < 1.13) {
      float strand = noise(vec2(s * 9.0 + (x < 0.0 ? 40.0 : 0.0) + (ax - 1.0) * 16.0 * sin(s * 2.3), 3.0)) * noise(vec2(s * 2.1, x < 0.0 ? 8.0 : 1.0));
      cover = max(cover, hair * smoothstep(0.24, 0.62, strand - (ax - edge) * 2.6) * 0.8 / (1.0 + 2.0 * abs(go.x)));
    }
    if (cover <= 0.0) continue;
    sum += vec4(sheath(x - go.x * shake, s - go.y * shake, t, b, n, V, fine).rgb * cover, cover);
  }
  sum /= take;
  if (sum.a < 0.003) discard;
  /* the pegs stand in front of whatever lies behind them */
  if (peg.z > 0.5) {
    float q = clamp(body.x, -1.0, 1.0);
    vec3 W = P + (b * q + n * sqrt(1.0 - q * q)) * r;
    vec2 e = W.xy - P.xy - peg.xy, d = V.xy / V.z;
    float far = max(tall - W.z, 0.0), k = clamp(-dot(e, d) / max(dot(d, d), 1e-5), 0.0, far);
    float gone = clamp((rp - length(e + d * k)) / pixel, 0.0, 1.0) * step(W.z, tall);
    sum *= 1.0 - gone;
  }
  vec3 col = sum.rgb / max(sum.a, 1e-4);
  o = vec4((toSrgb(col) + dither(gl_FragCoord.xy)) * sum.a, sum.a);
}`;

/* ---- grit ---- */
const ropeGritVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 at;       // place, size
layout(location = 2) in vec3 speed;
uniform vec3 eye, camR, camU, camF, lamp;
uniform vec2 lens;
uniform float pixel, shade, open;
uniform vec2 layer;                    // only grains between these heights
out vec4 v;
out float pale;
void main() {
  pale = (0.30 + 0.45 * fract(at.w * 9173.0)) * mix(1.0, 1.9, smoothstep(0.0, 0.05, at.z));      // up in the air it catches the lamp
  vec3 p = at.xyz, m = speed * open;
  if (shade > 0.5) { p = vec3(p.xy - lamp.xy * p.z, 0.0); m = vec3(m.xy - lamp.xy * m.z, 0.0); }
  vec3 d = p - eye;
  vec2 way = vec2(dot(m, camR), dot(m, camU));
  float l = length(way), size = max(at.w * (shade > 0.5 ? 1.0 + p.z * 2.0 : 1.0), pixel * 0.7), z = dot(d, camF);
  way = l > 1e-6 ? way / l : vec2(1.0, 0.0);
  vec2 q = way * corner.x * (size + pixel + l * 0.5) + vec2(-way.y, way.x) * corner.y * (size + pixel);
  gl_Position = vec4((dot(d, camR) + q.x) / lens.x, (dot(d, camU) + q.y) / lens.y, 0.0, z);
  if (at.z < layer.x || at.z >= layer.y) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  float thin_ = min(at.w / size, 1.0);
  v = vec4(corner.x * (size + pixel + l * 0.5) / size, corner.y * (size + pixel) / size, l * 0.5 / size, thin_ * thin_ / (1.0 + l / size));
}`;
const ropeGritFrag = `#version 300 es
precision highp float;
in vec4 v;
in float pale;
uniform vec3 tone;
uniform float shade;
out vec4 o;
void main() {
  float d = length(vec2(max(abs(v.x) - v.z, 0.0), v.y)), a = smoothstep(1.25, 0.6, d) * v.w * (shade > 0.5 ? 0.5 : 0.95);
  o = vec4(tone * a * pale * (0.75 + 0.35 * clamp((v.y - v.x) * 0.6 + 0.3, 0.0, 1.0)), a);
}`;

/* ========================================================================== pieces/rope/script */

/**
 * Alphabets for one line. Every letter is a walk over its own strokes, back over a stroke where there is no other way,
 * and comes in and goes out at the foot, as in handwriting: a link up there or half way would pass for a crossbar.
 * Capitals: columns 0..6, rows 0 (foot) to 8 (cap).
 */
const ropeCaps: Record<string, string> = {
  A: '0,0 .8,2.4 5.7,2.4 .8,2.4 3,8 6,0',
  B: '0,0 4,0 5.4,1.1 5.4,3.3 4.2,4.3 .2,4.3 4,4.3 5,5.2 5,7 4,8 0,8 0,0 5.6,0',
  C: '1.3,0 0,1.5 0,6.5 1.3,8 5.2,8 1.3,8 0,6.5 0,1.5 1.3,0 5.2,0',
  D: '0,0 3.6,0 5.4,1.8 5.4,6.2 3.6,8 0,8 0,0 5.4,0',
  E: '0,0 0,4.2 4.2,4.2 0,4.2 0,8 4.8,8 0,8 0,0 4.8,0',
  F: '0,0 0,4.2 4.2,4.2 0,4.2 0,8 4.8,8 0,8 0,-1.6 4.6,-1.6',
  G: '1.3,0 0,1.5 0,6.5 1.3,8 5.4,8 1.3,8 0,6.5 0,1.5 1.3,0 5.6,0 5.6,3.8 3,3.8 5.6,3.8 5.6,0',
  H: '0,0 0,8 0,4.2 5.2,4.2 5.2,8 5.2,0',
  I: '0,0 0,8 0,0',
  J: '1.2,0 0,1.4 0,2.8 0,1.4 1.2,0 3.4,0 4.6,1.4 4.6,8 4.6,0',
  K: '0,0 0,8 0,3.8 5,8 0,3.8 5.2,0',
  L: '0,0 0,8 0,0 4.8,0',
  M: '0,0 0,8 3.4,2.6 6.8,8 6.8,0',
  N: '0,0 0,8 5.4,0 5.4,8 5.4,0',
  O: '0,0 4,0 5.6,1.8 5.6,6.2 4,8 1.6,8 0,6.2 0,1.8 1.6,0 5.6,0',
  P: '0,0 0,8 4,8 5.2,7 5.2,4.7 4,3.7 0,3.7 0,0',
  Q: '0,0 4,0 5.6,1.8 5.6,6.2 4,8 1.6,8 0,6.2 0,1.8 1.6,0 4,0 3.2,2.2 6.4,0',
  R: '0,0 0,8 4,8 5.2,7 5.2,5 4,4 0,4 5.4,0',
  S: '0,0 4,0 5.2,1.2 5.2,3.2 4.2,4.2 1,4.2 0,5.2 0,7 1,8 4.8,8 1,8 0,7 0,5.2 1,4.2 4.2,4.2 5.2,3.2 5.2,0',
  T: '3,0 3,8 0,8 6,8 3,8 3,0',
  U: '0,0 0,8 0,1.4 1.4,0 4,0 5.4,1.4 5.4,8 5.4,0',
  V: '3,0 0,8 3,0 6,8 3,0',
  W: '1.8,0 0,8 1.8,0 4,6 6.2,0 8,8 6.2,0',
  X: '0,0 5.8,8 2.9,4 0,8 5.8,0',
  Y: '3,0 3,3.8 0,8 3,3.8 6,8 3,3.8 3,0',
  Z: '0,0 5.2,8 0,8 5.2,8 0,0 5.2,0',
  0: '0,0 3.2,0 4.6,1.8 4.6,6.2 3.2,8 1.4,8 0,6.2 0,1.8 1.4,0 4.6,0',
  1: '2.8,0 2.8,8 0,6.2 2.8,8 2.8,0',
  2: '0,0 4.8,4.8 4.8,7 3.8,8 1,8 0,6.8 1,8 3.8,8 4.8,7 4.8,4.8 0,0 5,0',
  3: '0,0 3.8,0 5,1.1 5,3.3 3.8,4.3 1.6,4.3 3.8,4.3 4.8,5.3 4.8,7 3.8,8 0,8 3.8,8 4.8,7 4.8,5.3 3.8,4.3 5,3.3 5,0',
  4: '4,0 4,8 0,2.6 6.2,2.6 4,2.6 4,0',
  5: '0,0 3.8,0 5,1.2 5,3.6 3.8,4.8 0,4.8 0,8 4.6,8 0,8 0,4.8 3.8,4.8 5,3.6 5,0',
  6: '0,0 3.8,0 5,1.2 5,3.6 3.8,4.7 0,4.7 0,6.4 1.4,8 4.6,8 1.4,8 0,6.4 0,1.4 1.2,0 5,0',
  7: '1.8,0 5.2,8 0,8 5.2,8 1.8,0',
  8: '1.2,0 3.8,0 5,1.2 5,3 .3,5.2 .3,7 1.3,8 3.7,8 4.7,7 4.7,5.2 0,3 0,1.2 1.2,0 5,0',
  9: '.4,0 3.8,0 5,1.4 5,6.8 3.8,8 1.2,8 0,6.8 0,4.7 1.2,3.6 5,3.6 5,0',
  '.': '.4,0 .4,1 .4,0',
  ',': '.8,0 .2,-1.4 .8,0',
  '-': '0,0 0,3.8 3,3.8 0,3.8 0,0',
  '!': '0,0 0,8 0,0',
};
/**
 * Small letters: script, which has always been one line. The foot of a letter runs on into the next; bowls are full
 * turns round their pegs, so a ring lies on itself at the foot. A colon marks the dot: a peg that carries nothing.
 */
const ropeScript: Record<string, string> = {
  a: '0,0 5,0 5,4.8 1.4,4.8 0,3.4 0,1.4 1.4,0 6.4,0',
  b: '0,0 3.2,8 1,8 1,0 3.8,0 5,1.4 5,3.4 3.8,4.8 1,4.8 1,0 6.2,0',
  c: '0,0 1.4,0 0,1.4 0,3.4 1.4,4.8 4.4,4.8 1.4,4.8 0,3.4 0,1.4 1.4,0 5.6,0',
  d: '0,0 5.6,0 5.6,8 5.6,4.1 1.8,4.8 .2,3.4 .2,1.4 1.6,0 7,0',
  e: '0,0 4.4,2.6 4.4,3.8 3.4,4.8 1.6,4.8 .4,3.6 .4,1.4 1.8,0 5.4,0',
  f: '0,0 3.4,8 1.2,8 1.2,-3.3 4,-3.3 2,0 4.8,0',
  g: '0,0 5,0 5,4.8 1.4,4.8 0,3.4 0,1.4 1.4,0 5,0 5,-3.3 1.8,-3.3 6.6,0',
  h: '0,0 3.2,8 1,8 1,0 2.6,4.8 4.8,4.8 4.8,0 6.4,0',
  i: '0,0 1.6,4.8 1.6,0 3.8,0 :1.6,7.4',
  j: '0,0 2.6,4.8 2.6,-3.3 -.4,-3.3 4.4,0 :2.6,7.4',
  k: '0,0 3.2,8 1,8 1,0 1,2.2 4.6,4.8 1,2.2 4.8,0 6.2,0',
  l: '0,0 3.2,8 1,8 1,0 3.4,0',
  m: '0,0 1.4,4.8 1.4,0 3,4.8 5,4.8 5,0 6.6,4.8 8.6,4.8 8.6,0 10,0',
  n: '0,0 1.4,4.8 1.4,0 3,4.8 5.2,4.8 5.2,0 6.6,0',
  o: '0,0 3.8,0 5.2,1.4 5.2,3.4 3.8,4.8 1.6,4.8 .2,3.4 .2,1.4 1.6,0 6.6,0',
  p: '0,0 3.8,0 5,1.4 5,3.4 3.8,4.8 1.2,4.8 1.2,-3 1.2,0 6.4,0',
  q: '0,0 5,0 5,4.8 1.4,4.8 0,3.4 0,1.4 1.4,0 5,0 5,-3 5,0 6.6,0',
  r: '0,0 1.2,0 1.2,4.8 4,4.8 1.2,4.8 1.2,0 4.2,0',
  s: '0,0 2.4,5.4 2.6,3.7 5,2.3 5,.6 .8,.6 4.4,.6 6.4,0',
  t: '0,0 2,0 2,7.4 2,4.8 0,4.8 4.4,4.8 2,4.8 2,0 4.4,0',
  u: '0,0 1,4.8 1,0 4.6,0 4.6,4.8 4.6,0 6.4,0',
  v: '0,0 1,4.8 3,0 5.4,4.8 3,0 6.4,0',
  w: '0,0 1,4.8 1,0 4.4,0 4.4,4.8 4.4,0 7.8,0 7.8,4.8 7.8,0 9.4,0',
  x: '0,0 4.4,4.8 2.2,2.4 .2,4.8 4.4,0 6,0',
  y: '0,0 1,4.8 1,0 4.6,0 4.6,4.8 4.6,-3.3 1.4,-3.3 6.2,0',
  z: '0,0 4.4,4.8 .2,4.8 4.4,4.8 .2,0 5.8,0',
};
/** How wide a column is. */
const ropeColumn = 1.3 / 8;

interface RopePoint { x: number; y: number }
interface RopeForm {
  from: string; to: string; cost: number; at: RopePoint[]; wide: number;
  /** As tall as it is wide: not a letter of these alphabets. */
  square?: boolean;
  /** Script: runs on into the next letter without a gap. */
  joined?: boolean;
  /** Pegs that carry nothing: the dot of an i. */
  dots?: RopePoint[];
}
const ropeForms = new Map<string, RopeForm[]>();
/** The way of laying a letter; undefined when the alphabets do not have it. */
function ropeFormsOf(ch: string): RopeForm[] | undefined {
  const joined = ch in ropeScript, walk = joined ? ropeScript[ch] : ropeCaps[ch.toUpperCase()];
  if (!walk) return undefined;
  let got = ropeForms.get(ch);
  if (!got) {
    const spot = (p: string): RopePoint => { const [x, y] = p.split(',').map(Number); return { x: x * ropeColumn, y: y / 8 }; };
    const all = walk.split(' '), at = all.filter((p) => p[0] !== ':').map(spot), dots = all.filter((p) => p[0] === ':').map((p) => spot(p.slice(1)));
    ropeForms.set(ch, (got = [{ from: 'B', to: 'B', cost: 0, at, dots, joined, wide: Math.max(...at.map((p) => p.x)) }]));
  }
  return got;
}

/** Pick one form for every letter so that the line between them stays level and little is laid twice. */
function ropeSpell(letters: RopeForm[][]): RopeForm[] {
  let best: Record<string, { cost: number; way: RopeForm[] }> = { '': { cost: 0, way: [] } };
  for (const forms of letters) {
    const next: typeof best = {};
    for (const f of forms) for (const end in best) {
      const cost = best[end].cost + f.cost + (end && end !== f.from ? 6 : 0);
      if (!next[f.to] || cost < next[f.to].cost) next[f.to] = { cost, way: [...best[end].way, f] };
    }
    best = next;
  }
  return Object.values(best).sort((a, b) => a.cost - b.cost)[0].way;
}

/** A place where the rope turns: a peg's middle, and which way the rope goes round it (1 = anticlockwise). */
interface RopeTurn { x: number; y: number; way: number; r: number }

/** Pegs that hold a walk. Where a stroke is laid twice the two strands keep to the right of each other. */
function ropePegs(walk: readonly RopePoint[], R: number): RopeTurn[] {
  const at: RopePoint[] = [];
  for (const p of walk) { const q = at[at.length - 1]; if (!q || Math.hypot(p.x - q.x, p.y - q.y) > 1e-4) at.push(p); }
  /* cut every leg where another leg ends on it, so that "twice" can be told piece by piece */
  const cut: RopePoint[] = [at[0]];
  for (let i = 1; i < at.length; i++) {
    const a = at[i - 1], b = at[i], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
    const on = at.map((p) => ({ p, k: ((p.x - a.x) * dx + (p.y - a.y) * dy) / l, d: Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) / l }))
      .filter((q) => q.d < 1e-3 && q.k > 1e-3 && q.k < l - 1e-3).sort((p, q) => p.k - q.k);
    for (const q of on) { const last = cut[cut.length - 1]; if (Math.hypot(q.p.x - last.x, q.p.y - last.y) > 1e-3) cut.push(q.p); }
    cut.push(b);
  }
  const n = cut.length, name = (p: RopePoint) => `${Math.round(p.x * 1e3)},${Math.round(p.y * 1e3)}`;
  /* only where it runs back: a ring that closes lies on top of itself */
  const legs = new Set<string>(), twice = (i: number) => legs.has(`${name(cut[i + 1])} ${name(cut[i])}`);
  for (let i = 0; i + 1 < n; i++) legs.add(`${name(cut[i])} ${name(cut[i + 1])}`);
  let out: RopeTurn[] = [];
  const meant: number[] = [];
  for (let i = 1; i + 1 < n; i++) {
    const p = cut[i], a = cut[i - 1], b = cut[i + 1];
    const la = Math.hypot(p.x - a.x, p.y - a.y), lb = Math.hypot(b.x - p.x, b.y - p.y);
    const ux = (p.x - a.x) / la, uy = (p.y - a.y) / la, vx = (b.x - p.x) / lb, vy = (b.y - p.y) / lb;
    const cross = ux * vy - uy * vx, dot = ux * vx + uy * vy;
    if (Math.abs(cross) < 1e-3 && dot > 0) continue;
    const oa = twice(i - 1) ? R : 0, ob = twice(i) ? R : 0;
    if (dot < -0.9999) { out.push({ x: p.x - ux * R, y: p.y - uy * R, way: 1, r: R }); meant.push(Math.PI); continue; }
    /* the middle of the peg lies R to the inside of both strands */
    const way = Math.sign(cross), da = way * R - oa, db = way * R - ob;
    let x = p.x + (da * vx - db * ux) / cross, y = p.y + (da * vy - db * uy) / cross;
    /* all but turning back: between the legs that point is miles away, so put the peg just inside the tip */
    if (dot < -0.9 && Math.hypot(x - p.x, y - p.y) > 2.4 * R) { const w = Math.hypot(vx - ux, vy - uy); x = p.x + ((vx - ux) / w) * R; y = p.y + ((vy - uy) / w) * R; }
    /* sharp corners would come out short: up to the line with them */
    if (a.y < p.y - 0.02 && b.y < p.y - 0.02) y = p.y - R;
    if (a.y > p.y + 0.02 && b.y > p.y + 0.02) y = p.y + R;
    out.push({ x, y, way, r: R });
    meant.push(Math.atan2(Math.abs(cross), dot));
  }
  /* two pegs that would all but touch are one */
  for (let i = out.length - 1; i > 0; i--) {
    const a = out[i - 1], b = out[i];
    if (a.way === b.way && Math.hypot(a.x - b.x, a.y - b.y) < R * 0.75 && meant[i] + meant[i - 1] < 5) {
      const y0 = out[i - 2]?.y ?? 0, y1 = out[i + 1]?.y ?? 0, y = (a.y + b.y) / 2;
      out[i - 1] = { x: (a.x + b.x) / 2, y: y > y0 && y > y1 ? Math.max(a.y, b.y) : y < y0 && y < y1 ? Math.min(a.y, b.y) : y, way: a.way, r: R };
      meant[i - 1] += meant[i];
      out.splice(i, 1); meant.splice(i, 1);
    }
  }
  /* strokes shorter than a turn leave pegs in each other's way: a line that would have to run a full circle round one does without it */
  for (let again = true; again && out.length > 1;) {
    again = false;
    const all = [{ ...walk[0], way: 0, r: 0 }, ...out, { ...walk[walk.length - 1], way: 0, r: 0 }], dir = ropeRuns(all);
    for (let i = 0; i < out.length; i++) {
      const turn = ropeTurned(dir[i], dir[i + 1], out[i].way);
      if (turn > meant[i] + 1.9) { out = out.filter((_, k) => k !== i); meant.splice(i, 1); again = true; break; }
    }
  }
  return out;
}

interface RopeWay { x: number[]; y: number[]; /** arc length */ s: number[]; /** which turn a point lies on, or -1 */ on: number[] }

/** Which way each straight run between two turns goes. */
function ropeRuns(turns: readonly RopeTurn[]): number[] {
  const dir: number[] = [];
  for (let i = 0; i + 1 < turns.length; i++) {
    const a = turns[i], b = turns[i + 1], dx = b.x - a.x, dy = b.y - a.y, k = (a.r * a.way - b.r * b.way) / (Math.hypot(dx, dy) || 1e-6);
    dir.push(Math.atan2(dy, dx) + Math.asin(Math.max(-1, Math.min(1, k))));
  }
  return dir;
}
/** How far a line turns on its way round a peg, 0 to a full circle; a hair the wrong way counts as not at all. */
const ropeTurned = (from: number, to: number, way: number) => { const t = ((((to - from) * way) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); return t > 6.1 ? 0 : t; };

/** The shortest line that passes every turn on its proper side: straight runs and arcs, sampled every `step`. */
function ropeTaut(turns: readonly RopeTurn[], step: number): RopeWay {
  const n = turns.length, dir = ropeRuns(turns), out: RopeWay = { x: [], y: [], s: [], on: [] };
  let total = 0;
  const put = (x: number, y: number, on: number) => {
    const m = out.x.length;
    if (m) total += Math.hypot(x - out.x[m - 1], y - out.y[m - 1]);
    if (m && total === out.s[m - 1]) return;
    out.x.push(x); out.y.push(y); out.s.push(total); out.on.push(on);
  };
  for (let i = 0; i < n; i++) {
    const { x, y, way, r } = turns[i], from = dir[Math.max(0, i - 1)], to = dir[Math.min(n - 2, i)];
    const spot = (d: number) => [x + r * way * Math.sin(d), y - r * way * Math.cos(d)];
    const turn = ropeTurned(from, to, way);
    const [ax, ay] = spot(from);
    const m = out.x.length;
    if (m) {
      const bx = out.x[m - 1], by = out.y[m - 1], c = Math.max(1, Math.ceil(Math.hypot(ax - bx, ay - by) / step));
      for (let k = 1; k <= c; k++) put(bx + ((ax - bx) * k) / c, by + ((ay - by) * k) / c, -1);
    } else put(ax, ay, -1);
    const c = Math.ceil((turn * r) / step);
    for (let k = 1; k <= c; k++) { const [px, py] = spot(from + way * turn * (k / c)); put(px, py, i); }
  }
  return out;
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

/* =========================================================================== pieces/rope/trail */

const ropeTrails = new Map<string, RopeForm[]>();

/**
 * A letter the alphabet does not have (Chinese, signs, emoji): thin its ink down to a centre line, straighten that,
 * and walk along all of it without lifting the rope.
 */
function ropeGlyph(ch: string, font: string): RopeForm[] {
  const key = `${font}|${ch}`;
  let got = ropeTrails.get(key);
  if (!got) ropeTrails.set(key, (got = trailOf(ch, font)));
  return got;
}

function trailOf(ch: string, font: string): RopeForm[] {
  const px = 72, ras = rasterize(ch, font, px, 3), w = ras.width, h = ras.height, on = new Uint8Array(w * h);
  let ink = 0;
  for (let i = 0; i < on.length; i++) if (ras.data[i] > 110) { on[i] = 1; ink++; }
  const wide = 1.4;
  const plain = (at: RopePoint[]): RopeForm[] => [{ from: 'B', to: 'B', cost: 4, square: true, at, wide }, { from: 'T', to: 'T', cost: 4, square: true, at, wide }];
  if (ink < 6) return plain([{ x: 0, y: 0.4 }, { x: wide * 0.5, y: 0.6 }, { x: wide, y: 0.4 }]);
  thin(on, w, h);
  /* ---- nodes and edges of the centre line ---- */
  const around = (p: number) => [p - w, p - w + 1, p + 1, p + w + 1, p + w, p + w - 1, p - 1, p - w - 1].filter((q) => on[q]);
  const knot = (p: number) => {
    const ring = [p - w, p - w + 1, p + 1, p + w + 1, p + w, p + w - 1, p - 1, p - w - 1].map((q) => on[q]);
    let runs = 0;
    for (let k = 0; k < 8; k++) if (ring[k] && !ring[(k + 7) % 8]) runs++;
    return runs !== 2;
  };
  let nodes: { x: number; y: number }[] = [];
  const owner = new Int32Array(w * h).fill(-1);
  for (let p = 0; p < on.length; p++) if (on[p] && owner[p] < 0 && knot(p)) {
    const id = nodes.length, blob = [p];
    owner[p] = id;
    for (let k = 0; k < blob.length; k++) for (const q of around(blob[k])) if (owner[q] < 0 && knot(q)) { owner[q] = id; blob.push(q); }
    nodes.push({ x: blob.reduce((a, q) => a + (q % w), 0) / blob.length, y: blob.reduce((a, q) => a + Math.floor(q / w), 0) / blob.length });
  }
  let edges: { a: number; b: number; path: { x: number; y: number }[] }[] = [];
  const seen = new Uint8Array(w * h);
  const follow = (from: number, first: number) => {
    const path = [nodes[from]];
    let p = first, prev = -1;
    for (let guard = 0; guard < 4000; guard++) {
      seen[p] = 1;
      path.push({ x: p % w, y: Math.floor(p / w) });
      const next = around(p).filter((q) => q !== prev && !seen[q]), end = next.find((q) => owner[q] >= 0 && (owner[q] !== from || path.length > 4));
      if (end !== undefined) { path.push(nodes[owner[end]]); edges.push({ a: from, b: owner[end], path }); return; }
      const go = next.filter((q) => owner[q] < 0)[0];
      if (go === undefined) { nodes.push(path[path.length - 1]); edges.push({ a: from, b: nodes.length - 1, path }); return; }
      prev = p; p = go;
    }
  };
  for (let p = 0; p < on.length; p++) if (on[p] && owner[p] >= 0) for (const q of around(p)) if (owner[q] < 0 && !seen[q]) follow(owner[p], q);
  for (let p = 0; p < on.length; p++) if (on[p] && owner[p] < 0 && !seen[p]) { nodes.push({ x: p % w, y: Math.floor(p / w) }); owner[p] = nodes.length - 1; const q = around(p)[0]; if (q !== undefined) follow(nodes.length - 1, q); }
  /* spurs left by the thinning */
  const span = (e: { path: { x: number; y: number }[] }) => { let l = 0; for (let k = 1; k < e.path.length; k++) l += Math.hypot(e.path[k].x - e.path[k - 1].x, e.path[k].y - e.path[k - 1].y); return l; };
  const deg = () => { const d = new Array(nodes.length).fill(0); for (const e of edges) { d[e.a]++; d[e.b]++; } return d; };
  let d = deg();
  edges = edges.filter((e) => !(span(e) < 7 && (d[e.a] === 1) !== (d[e.b] === 1)));
  /* nodes that lie close together become one: ropes are thick */
  const root = nodes.map((_, i) => i), find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])));
  for (const e of edges) if (e.a !== e.b && span(e) < 8) root[find(e.a)] = find(e.b);
  const sum = nodes.map(() => [0, 0, 0]);
  nodes.forEach((p, i) => { const s = sum[find(i)]; s[0] += p.x; s[1] += p.y; s[2]++; });
  nodes = nodes.map((_, i) => { const s = sum[find(i)]; return { x: s[0] / s[2], y: s[1] / s[2] }; });
  edges = edges.map((e) => ({ a: find(e.a), b: find(e.b), path: straighten([nodes[find(e.a)], ...e.path.slice(1, -1), nodes[find(e.b)]], 2.6) })).filter((e) => e.a !== e.b || span(e) > 14);
  if (!edges.length) { const p = nodes[0] ?? { x: w / 2, y: h / 2 }; edges = [{ a: 0, b: 0, path: [p, { x: p.x + 4, y: p.y }] }]; }

  /* a solid shape has no centre line worth the name: lay the rope along its edge */
  let laid = 0;
  for (const e of edges) laid += span(e);
  if (ink / laid > px * 0.24) {
    const edge = trace(ras, 1.4).sort((a, b) => b.area - a.area)[0];
    if (edge) {
      const ring = Array.from({ length: edge.points.length / 2 }, (_, i) => ({ x: edge.points[i * 2], y: edge.points[i * 2 + 1] }));
      const low = ring.reduce((a, p, i) => (p.y > ring[a].y ? i : a), 0), path = [...ring.slice(low), ...ring.slice(0, low + 1)];
      nodes = [path[0]];
      edges = [{ a: 0, b: 0, path }];
    }
  }

  /* ---- one walk over everything: strokes first, back over a stroke only when stuck, a leap between parts ---- */
  const used = edges.map(() => false), out: RopePoint[] = [];
  const links = (i: number) => edges.map((e, k) => ({ e, k })).filter(({ e }) => e.a === i || e.b === i);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const e of edges) for (const p of e.path) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
  const alive = [...new Set(edges.flatMap((e) => [e.a, e.b]))];
  let at = alive.reduce((a, b) => (nodes[a].x * 1.2 - nodes[a].y < nodes[b].x * 1.2 - nodes[b].y ? a : b));
  const put = (list: { x: number; y: number }[]) => { for (const p of list) out.push({ x: p.x, y: p.y }); };
  put([nodes[at]]);
  for (let left = edges.length; left > 0;) {
    const here = links(at).filter(({ k }) => !used[k]);
    if (here.length) {
      /* dead ends first, so that the way back is short */
      d = nodes.map(() => 0);
      edges.forEach((e, k) => { if (!used[k]) { d[e.a]++; d[e.b]++; } });
      here.sort((p, q) => { const f = (z: typeof p) => (d[z.e.a === at ? z.e.b : z.e.a] === 1 ? 0 : 1) * 1000 + span(z.e); return f(p) - f(q); });
      const { e, k } = here[0], ahead = e.a === at;
      put(ahead ? e.path.slice(1) : e.path.slice(0, -1).reverse());
      used[k] = true; left--;
      at = ahead ? e.b : e.a;
      continue;
    }
    /* the nearest place with something left to lay, along the strokes if there is a way, straight across otherwise */
    const cost = nodes.map(() => 1e9), from = nodes.map(() => -1), open = new Set(alive);
    cost[at] = 0;
    let goal = -1;
    while (open.size) {
      let i = -1;
      for (const q of open) if (i < 0 || cost[q] < cost[i]) i = q;
      if (cost[i] >= 1e9) break;
      open.delete(i);
      if (links(i).some(({ k }) => !used[k])) { goal = i; break; }
      for (const { e, k } of links(i)) { const j = e.a === i ? e.b : e.a, c = cost[i] + span(e); if (c < cost[j]) { cost[j] = c; from[j] = k; } }
    }
    if (goal >= 0) {
      const legs: { x: number; y: number }[][] = [];
      for (let i = goal; i !== at;) { const e = edges[from[i]], ahead = e.b === i; legs.unshift(ahead ? e.path.slice(1) : e.path.slice(0, -1).reverse()); i = ahead ? e.a : e.b; }
      legs.forEach(put);
      at = goal;
    } else {
      const rest = alive.filter((i) => links(i).some(({ k }) => !used[k]));
      at = rest.reduce((a, b) => (Math.hypot(nodes[a].x - nodes[at].x, nodes[a].y - nodes[at].y) < Math.hypot(nodes[b].x - nodes[at].x, nodes[b].y - nodes[at].y) ? a : b));
      put([nodes[at]]);
    }
  }
  const k = Math.max(x1 - x0, (y1 - y0) * 0.92, 20), W = Math.max(0.25, ((x1 - x0) / k) * 2.5);
  const walk = out.map((p) => ({ x: ((p.x - x0) / k) * 2.5, y: 1 - (p.y - y0 + (k - (y1 - y0)) * 0.2) / k }));
  return [{ from: 'B', to: 'B', cost: 4, square: true, at: walk, wide: W }, { from: 'T', to: 'T', cost: 4, square: true, at: walk, wide: W }];
}

/** Zhang and Suen's thinning. */
function thin(on: Uint8Array, w: number, h: number) {
  for (let again = true; again;) {
    again = false;
    for (let pass = 0; pass < 2; pass++) {
      const drop: number[] = [];
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (!on[p]) continue;
        const a = [on[p - w], on[p - w + 1], on[p + 1], on[p + w + 1], on[p + w], on[p + w - 1], on[p - 1], on[p - w - 1]];
        let b = 0, c = 0;
        for (let k = 0; k < 8; k++) { b += a[k]; if (!a[k] && a[(k + 1) % 8]) c++; }
        if (b < 2 || b > 6 || c !== 1) continue;
        if (pass ? a[0] * a[2] * a[6] === 0 && a[0] * a[4] * a[6] === 0 : a[0] * a[2] * a[4] === 0 && a[2] * a[4] * a[6] === 0) drop.push(p);
      }
      for (const p of drop) on[p] = 0;
      again ||= drop.length > 0;
    }
  }
}

function straighten(p: { x: number; y: number }[], tol: number): { x: number; y: number }[] {
  if (p.length < 3) return p;
  const a = p[0], b = p[p.length - 1], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy);
  let worst = tol, at = -1;
  for (let i = 1; i < p.length - 1; i++) {
    const e = l > 1e-6 ? Math.abs((p[i].x - a.x) * dy - (p[i].y - a.y) * dx) / l : Math.hypot(p[i].x - a.x, p[i].y - a.y);
    if (e > worst) { worst = e; at = i; }
  }
  return at < 0 ? [a, b] : [...straighten(p.slice(0, at + 1), tol).slice(0, -1), ...straighten(p.slice(at), tol)];
}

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

/* ========================================================================= pieces/rope/setting */

interface RopeSet {
  /** Stage in units; one unit is as tall as a letter is wide and a bit. */
  hx: number; hy: number;
  r: number; rp: number;
  lines: RopeTurn[][];
  /** Pegs that carry nothing. */
  dots: RopePoint[];
  letters: number;
}

/** Ways of breaking a text into lines. A single long word may be cut when nothing else fits. */
function ropeBreaks(said: string): string[][] {
  const given = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (given.length !== 1) return [given];
  const words = given[0].split(/\s+/), solid = words.length === 1, parts = solid ? graphemes(given[0]) : words, glue = solid ? '' : ' ';
  const out: string[][] = [];
  for (let rows = 1; rows <= Math.min(6, solid ? Math.ceil(parts.length / 2) : parts.length); rows++) {
    const lines: string[] = [];
    let i = 0, left = parts.join(glue).length;
    for (let k = 0; k < rows; k++) {
      let line = parts[i++];
      while (i < parts.length && parts.length - i > rows - k - 1 && line.length + glue.length + parts[i].length * 0.5 <= left / (rows - k)) line += glue + parts[i++];
      left -= line.length + glue.length;
      lines.push(line);
    }
    if (i < parts.length) lines[rows - 1] += glue + parts.slice(i).join(glue);
    out.push(lines);
  }
  return out;
}

/**
 * Find the largest lettering for this stage. Letters keep their width and their rope; only their height gives, so a
 * tall stage gets tall letters.
 */
function ropeSetting(width: number, height: number, o: { text: string; font: string; thick: number; tall: number }): RopeSet {
  const lines = ropeBreaks(o.text), fine = lines[0].some((l) => graphemes(l).some((c) => c.trim() && !ropeFormsOf(c)));
  const r = 0.085 * o.thick * (fine ? 0.55 : 1), print = lines[0].some((l) => graphemes(l).some((c) => c.trim() && !ropeFormsOf(c)?.[0].joined)),
    /* capitals stand on doubled strokes: thin pegs keep the two strands together */
    rp = r * (print && !fine ? 0.36 : 0.6), R = r + rp, gap = 0.3 + R, space = 0.62;
  let best = { k: 0, score: 0, rows: [''], H: 1, full: 1 };
  const forms = new Map<string, RopeForm[]>();
  const formsFor = (ch: string) => {
    let f = forms.get(ch);
    if (!f) forms.set(ch, (f = ropeFormsOf(ch) ?? ropeGlyph(ch, o.font)));
    return f;
  };
  const measure = (row: string) => {
    let w = 0;
    const list = graphemes(row);
    list.forEach((ch, i) => { w += ch.trim() ? formsFor(ch)[0].wide + (i < list.length - 1 ? after(list, i) : 0) : space; });
    return Math.max(0.3, w);
  };
  /* script runs on by itself; anything else keeps a gap */
  const after = (list: string[], i: number) => (formsFor(list[i])[0].joined && !(list[i + 1]?.trim() && !formsFor(list[i + 1])[0].joined) ? 0 : gap);
  /* how far a row reaches above and below the line, in letter heights */
  const reach = (row: string) => {
    let up = 0.3, down = 0;
    for (const ch of graphemes(row)) if (ch.trim()) { const f = formsFor(ch)[0]; for (const p of f.at) { up = Math.max(up, p.y); down = Math.max(down, -p.y); } for (const p of f.dots ?? []) up = Math.max(up, p.y); }
    return { up, down };
  };
  const room = [width * 0.77, height * (width < height ? 0.62 : 0.68)];
  for (const rows of lines) {
    if (!rows.length) continue;
    const wide = Math.max(...rows.map(measure)), n = rows.length, square = rows.some((l) => graphemes(l).some((c) => c.trim() && formsFor(c)[0].square)), script = !rows.some((l) => graphemes(l).some((c) => c.trim() && !formsFor(c)[0].joined)), low = square ? 2.2 : script ? 1.5 : 1.25, high = !script ? 2.7 : height > width ? 3.2 : 2.3, apart = 0.62, full = rows.reduce((a, l) => { const q = reach(l); return a + q.up + q.down; }, 0);
    /* as large as the width allows, unless the lines would then not fit in height */
    let k = Math.min(room[0] / wide, room[1] / (full * low + (n - 1) * apart));
    const H = clamp((room[1] / k - (n - 1) * apart) / full, low, high);
    k = Math.min(k, 0.36 * Math.min(width, height));
    /* a word cut in two has to be a good deal larger to be worth it */
    const score = k * (0.6 + 0.4 * Math.min(1, H / 1.7)) * (n > 1 && !/\s/.test(o.text.trim()) ? (rows.some((l) => l.length < 2) ? 0.4 : 0.62) : 1);
    if (score > best.score) best = { k, score, rows, H, full };
  }
  const H = clamp(best.H * o.tall, 0.8, 3.2), n = best.rows.length, k = Math.min(best.k || Math.min(width, height) * 0.3, (room[1] * 1.12) / (best.full * H + (n - 1) * 0.62));
  const hx = width / 2 / k, hy = height / 2 / k, out: RopeTurn[][] = [], dots: RopePoint[] = [];
  let letters = 0, floor = (best.full * H + (n - 1) * 0.62) / 2;
  best.rows.forEach((row) => {
    const list = graphemes(row), told = list.filter((c) => c.trim()), { up, down } = reach(row), foot = floor - up * H;
    floor = foot - down * H - 0.62;
    if (!told.length) { out.push([{ x: -hx * 4, y: foot + H * 0.5, way: 0, r: 0 }, { x: hx * 4, y: foot + H * 0.5, way: 0, r: 0 }]); return; }
    letters += told.length;
    const way = ropeSpell(told.map(formsFor)), level = (e: string) => foot + (e === 'T' ? H : 0);
    const walk: RopePoint[] = [];
    let x = -measure(row) / 2, i = 0;
    list.forEach((ch, k) => {
      if (!ch.trim()) { x += space; return; }
      const f = way[i++];
      for (const p of f.at) walk.push({ x: x + p.x, y: foot + p.y * H });
      for (const p of f.dots ?? []) dots.push({ x: x + p.x, y: foot + p.y * H });
      x += f.wide + after(list, k);
    });
    const y0 = level(way[0].from), y1 = level(way[way.length - 1].to), first = { x: -hx * 4, y: y0 }, last = { x: hx * 4, y: y1 };
    out.push([{ ...first, way: 0, r: 0 }, ...ropePegs([first, ...walk, last], R), { ...last, way: 0, r: 0 }]);
  });
  /* what the pegs really take up decides about the frame: doubled strokes stand out on one side */
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const l of out) for (const t of l) if (t.way) { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); y0 = Math.min(y0, t.y); y1 = Math.max(y1, t.y); }
  for (const p of dots) y1 = Math.max(y1, p.y);
  if (x1 < x0) return { hx, hy, r, rp, lines: out, dots, letters };
  const edge = R + r, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, need = Math.max(1, (x1 - x0 + 2 * edge) / (2 * hx * 0.8), (y1 - y0 + 2 * edge) / (2 * hy * 0.76));
  for (const l of out) for (const t of l) { t.x -= cx; t.y -= cy; }
  for (const p of dots) { p.x -= cx; p.y -= cy; }
  return { hx: hx * need, hy: hy * need, r, rp, lines: out, dots, letters };
}

/* ============================================================================ pieces/rope/body */

/** What the simulation has to know about the stage: one rope per line of text, and the pegs in the floor. */
interface RopePlan {
  /** Radius of the rope, of a peg, height of a peg. */
  r: number; rp: number; tall: number;
  /** Half of the floor that can be seen. */
  hx: number; hy: number;
  lines: RopeTurn[][];
  /** Pegs that carry nothing. */
  dots: { x: number; y: number }[];
  /** Bits of grit on the floor. */
  grit: number;
  /** How much more rope lies in the picture before the pull than after it. */
  slack: number;
  /** Pegs stand too close for a rope to find its way alone: help it home once it is tight. */
  dense: boolean;
  /** What a pull of 1 is: an acceleration times a length, for a stage of usual size. */
  force: number;
  seed: number;
  /** Distance between two points of the rope, in its own radius. */
  step: number;
}
interface RopeState {
  /** Place, velocity (x, y, z), turn about its own axis and the speed of it. */
  p: Float64Array; v: Float64Array; a: Float64Array; w: Float64Array;
  /** Where a node was when a throw took it off the floor. */
  o: Float64Array;
  /** Grit: place, speed. */
  g: Float64Array; gv: Float64Array;
  /** Hand: node it holds (-1 = none), where on the rope it took hold (x, y), since when it holds, when it let go, whether it tore the rope off a peg, node it let go, how fast the ends ran, how long it has lain still, the pull it lies still under, where the node was when it was taken, how long all has been tight, since when it is being helped home, how far it has crept, the greatest speed, whether grit is in the air, whether it is home. */
  h: Float64Array;
}
interface RopeHand { x: number; y: number; down: boolean }
interface RopeCue {
  /** Pull at the left and at the right end; at 1 the rope is as tight as it gets. */
  left: number; right: number;
  /** Seconds since the left end was thrown; below nought it has not been. */
  thrown: number;
  /** How far the taut rope has crept round its pegs, 0 to 1: slowly while it creaks, all at once when it slips. */
  creep: number;
  hand: RopeHand;
}
interface RopeStrand { from: number; to: number; way: RopeWay; y0: number; y1: number; start: number }

const ROPE_DT = 1 / 180;
const G = 34;
/** Share of the slack that is taken out to the left, and how long the wave of a throw needs to run through and to fly. */
const LEFT = 0.8, RUN = 0.75, FLY = 0.46, SLIDE = 0.16, HOP = 0.12;
/** How far the taut rope creeps in all, in units. */
const CREEP = 0.24;
const ROPE_THROW = RUN + FLY + SLIDE + HOP;

function ropeBody(plan: RopePlan) {
  const { r, rp, tall, hx, hy } = plan, R = r + rp, ds = r * plan.step, tail = 1.2, far = hx + tail;
  const strands: RopeStrand[] = [];
  let n = 0;
  for (const turns of plan.lines) {
    const way = ropeTaut(turns, r * 0.25), len = way.s.length;
    /* arc length where the line comes into the picture, and where it leaves */
    let i0 = 0, i1 = len - 1;
    while (i0 < len && way.x[i0] < -far) i0++;
    while (i1 > 0 && way.x[i1] > far) i1--;
    const seen = way.s[i1] - way.s[i0], extra = seen * (plan.slack - 1), count = Math.ceil((seen + extra) / ds) + 1;
    strands.push({ from: n, to: n + count, way, y0: way.y[0], y1: way.y[len - 1], start: way.s[i0] - extra * LEFT });
    n += count;
  }
  /* a long rope is heavy: pull harder, and it moves no slower */
  const thin_ = (0.102 * 0.136) / (ds * R), force = Math.min(4200, plan.force * clamp((n * ds) / plan.lines.length / 46, 0.35, 2.6) * Math.max(1, (plan.slack - 1) / 0.5)) * Math.min(1, thin_ ** -0.15);
  /* and the harder the pull on a thin one, the finer the steps, or it would go through a peg */
  const SUB = Math.max(2, Math.ceil(2 * Math.sqrt((force * thin_) / 940) - 0.02));
  const pegs: { x: number; y: number }[] = [...plan.lines.flatMap((l) => l.filter((t) => t.way)), ...plan.dots];
  /** The rope pulled straight: where every node belongs. */
  const home = new Float64Array(n * 3);
  const along = (way: RopeWay, s: number, out: Float64Array, o: number) => {
    const S = way.s, m = S.length;
    if (s <= 0) { out[o] = way.x[0] + s; out[o + 1] = way.y[0]; return; }
    if (s >= S[m - 1]) { out[o] = way.x[m - 1] + s - S[m - 1]; out[o + 1] = way.y[m - 1]; return; }
    let lo = 0, hi = m - 1;
    while (hi - lo > 1) { const k = (lo + hi) >> 1; if (S[k] <= s) lo = k; else hi = k; }
    const k = (s - S[lo]) / (S[hi] - S[lo]);
    out[o] = way.x[lo] + (way.x[hi] - way.x[lo]) * k; out[o + 1] = way.y[lo] + (way.y[hi] - way.y[lo]) * k;
  };
  for (const s of strands) for (let i = s.from; i < s.to; i++) { along(s.way, s.start + (i - s.from) * ds, home, i * 3); home[i * 3 + 2] = r; }

  /* what the rope remembers from lying on a coil: how it likes to bend */
  const curl = new Float64Array(n), next = stream(plan.seed * 131 + 7);
  for (const s of strands) {
    let value = 0, aim = 0, left = 0, sign = next() > 0.5 ? 1 : -1;
    for (let i = s.from; i < s.to; i++) {
      if (left-- <= 0) { sign = next() > 0.25 ? -sign : sign; aim = sign * (0.9 + next() * 1.5); left = (0.5 + next() * 1.3) / ds; }
      value += (aim - value) * 0.12;
      curl[i] = value;
    }
  }

  /* ---- pegs by cell ---- */
  const cell = 0.5, gx = Math.ceil((2 * far + 8) / cell), gy = Math.ceil((2 * hy + 8) / cell), shelf: number[][] = Array.from({ length: gx * gy }, () => []);
  const cx = (x: number) => clamp(Math.floor((x + far + 4) / cell), 0, gx - 1), cy = (y: number) => clamp(Math.floor((y + hy + 4) / cell), 0, gy - 1);
  pegs.forEach((q, k) => { for (let j = cy(q.y - R * 1.3); j <= cy(q.y + R * 1.3); j++) for (let i = cx(q.x - R * 1.3); i <= cx(q.x + R * 1.3); i++) shelf[j * gx + i].push(k); });

  /* ---- strands that touch each other ---- */
  const fine = 2 * r * 1.35, bx = Math.ceil((2 * far + 2) / fine), by = Math.ceil((2 * hy + 2) / fine);
  const head = new Int32Array(bx * by), link = new Int32Array(n);
  let pairs = new Int32Array(4096), pairCount = 0;
  function meet(p: Float64Array) {
    head.fill(-1);
    pairCount = 0;
    const lim = fine * fine;
    for (let j = 0; j < n; j++) {
      const x = p[j * 3], y = p[j * 3 + 1], c = Math.floor((x + far + 1) / fine), d = Math.floor((y + hy + 1) / fine);
      if (c < 1 || d < 1 || c >= bx - 1 || d >= by - 1) { link[j] = -1; continue; }
      for (let e = d - 1; e <= d + 1; e++) for (let f = c - 1; f <= c + 1; f++) for (let i = head[e * bx + f]; i >= 0; i = link[i]) {
        if (j - i < 5) continue;
        const dx = p[i * 3] - x, dy = p[i * 3 + 1] - y;
        if (dx * dx + dy * dy < lim) {
          if (pairCount * 2 + 2 > pairs.length) { const more = new Int32Array(pairs.length * 2); more.set(pairs); pairs = more; }
          pairs[pairCount * 2] = i; pairs[pairCount * 2 + 1] = j; pairCount++;
        }
      }
      const at = d * bx + c;
      link[j] = head[at]; head[at] = j;
    }
  }

  const nx = new Float64Array(n), ny = new Float64Array(n), nz = new Float64Array(n), low = new Float64Array(n), long = new Float64Array(n), rhs = new Float64Array(n), q = new Float64Array(n * 3);
  /** 1 = moves as it must; 0 = held at an end, or thrown: its way through the air was settled when it left the floor. */
  const free = new Uint8Array(n).fill(1);
  /** 0 = lifted by the hand, clear of the pegs. */
  let air = false;
  const steer = (p: Float64Array, h: number) => {
    for (let i = 0; i < n; i++) if (flight[i] > 0) { const f = 1 - Math.pow(1 - Math.min(flight[i], 0.999), h * 60); for (let k = i * 3; k < i * 3 + 3; k++) p[k] += (aim[k] - p[k]) * f; }
  };
  const held_ = new Uint8Array(n).fill(1);
  /** For a thrown node: how firmly it already follows the way that ends in its place, and where on that way it should be. */
  const flight = new Float64Array(n), aim = new Float64Array(n * 3), ease_ = new Float64Array(n);
  /** Outward direction at a peg for a node that is pressed against it, else nought. */
  const cu = new Float64Array(n), cv = new Float64Array(n);
  function lean(p: Float64Array) {
    const reach = R * R * 1.02;
    for (let i = 1; i < n - 1; i++) {
      cu[i] = cv[i] = 0;
      if (!free[i] || !held_[i] || flight[i] > 0) continue;
      const k = i * 3, at = shelf[cy(p[k + 1]) * gx + cx(p[k])];
      for (let m = 0; m < at.length; m++) {
        const g = pegs[at[m]], x = p[k] - g.x, y = p[k + 1] - g.y, d2 = x * x + y * y;
        if (d2 > reach) continue;
        if (x * (p[k + 3] + p[k - 3] - 2 * p[k]) + y * (p[k + 4] + p[k - 2] - 2 * p[k + 1]) < 0) { const l = Math.sqrt(d2) || 1; cu[i] = x / l; cv[i] = y / l; }
      }
    }
  }
  /**
   * All lengths at once: the links of a chain form a system with three diagonals, so a pull at the end is felt
   * everywhere. A node pressed against a peg can only slide round it, which takes nothing but its own direction out.
   */
  function hold(p: Float64Array, len: number, push: number) {
    lean(p);
    for (const s of strands) {
      const a = s.from, b = s.to - 1;
      for (let i = a; i < b; i++) {
        const k = i * 3, x = p[k + 3] - p[k], y = p[k + 4] - p[k + 1], z = p[k + 5] - p[k + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-9;
        nx[i] = x / l; ny[i] = y / l; nz[i] = z / l; long[i] = l;
      }
      let c = 0;
      for (let i = a; i < b; i++) {
        const m = free[i], m1 = free[i + 1], X = nx[i], Y = ny[i], Z = nz[i], l = long[i];
        const in0 = X * cu[i] + Y * cv[i], in1 = X * cu[i + 1] + Y * cv[i + 1];
        const cross = i > a ? -m * (X * nx[i - 1] + Y * ny[i - 1] + Z * nz[i - 1] - in0 * (nx[i - 1] * cu[i] + ny[i - 1] * cv[i])) : 0;
        const loose = flight[i] > 0 || flight[i + 1] > 0, d = m * (1 - in0 * in0) + m1 * (1 - in1 * in1) + (loose ? 1.2 : 0.02) - cross * c;
        rhs[i] = ((m + m1 && !(loose && l < len) ? (l < len ? push : 1) * (l - len) : 0) - (i > a ? cross * rhs[i - 1] : 0)) / d;
        c = i < b - 1 ? (-m1 * (X * nx[i + 1] + Y * ny[i + 1] + Z * nz[i + 1] - in1 * (nx[i + 1] * cu[i + 1] + ny[i + 1] * cv[i + 1]))) / d : 0;
        low[i] = c;
      }
      for (let i = b - 2; i >= a; i--) rhs[i] -= low[i] * rhs[i + 1];
      for (let i = a; i < b; i++) {
        const l = rhs[i], u = free[i] * l, w = free[i + 1] * l, k = i * 3, X = nx[i], Y = ny[i];
        const in0 = X * cu[i] + Y * cv[i], in1 = X * cu[i + 1] + Y * cv[i + 1];
        p[k] += u * (X - in0 * cu[i]); p[k + 1] += u * (Y - in0 * cv[i]); p[k + 2] += u * nz[i];
        p[k + 3] -= w * (X - in1 * cu[i + 1]); p[k + 4] -= w * (Y - in1 * cv[i + 1]); p[k + 5] -= w * nz[i];
      }
    }
  }
  function touch(p: Float64Array, pass: boolean) {
    for (let m = 0; m < pairCount; m++) {
      const i = pairs[m * 2] * 3, j = pairs[m * 2 + 1] * 3, x = p[j] - p[i], y = p[j + 1] - p[i + 1], d2 = x * x + y * y, need = 2 * r;
      if (d2 >= need * need || flight[pairs[m * 2]] > 0 || flight[pairs[m * 2 + 1]] > 0) continue;
      const z = p[j + 2] - p[i + 2], l = Math.sqrt(d2 + z * z);
      if (z > 0.35 * r && !pass) {
        if (l >= need) continue;
        const k = (0.5 * (need - l)) / l, a = free[pairs[m * 2]], b = free[pairs[m * 2 + 1]];
        if (b) { p[j] += x * k; p[j + 1] += y * k; p[j + 2] += z * k; }
        if (a) { p[i] -= x * k; p[i + 1] -= y * k; p[i + 2] -= z * k; }
      } else {
        /* what was laid later lies on top: that is why a rope pulled off the floor never ties a knot */
        const lack = Math.sqrt(need * need - d2) - z, k = lack * 0.25, a = free[pairs[m * 2]], b = free[pairs[m * 2 + 1]];
        if (lack > 0) { p[j + 2] += k * b; p[i + 2] -= k * a; }
        if (!pass && l < need && d2 > 1e-8) { const e = (0.15 * (need - l)) / Math.sqrt(d2); p[j] += x * e * b; p[j + 1] += y * e * b; p[i] -= x * e * a; p[i + 1] -= y * e * a; }
      }
    }
  }
  function stand(p: Float64Array) {
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      if (p[k + 2] < r) p[k + 2] = r;
      if (!free[i] || !held_[i] || flight[i] > 0) continue;
      const at = shelf[cy(p[k + 1]) * gx + cx(p[k])];
      for (let m = 0; m < at.length; m++) {
        const g = pegs[at[m]];
        let x = p[k] - g.x, y = p[k + 1] - g.y;
        const d2 = x * x + y * y;
        if (d2 >= R * R) continue;
        /* pressed hard: what goes inward is taken away, what goes round the peg stays, so it can slide but never pass through */
        const ox = q[k] - g.x, oy = q[k + 1] - g.y, ol = Math.sqrt(ox * ox + oy * oy) || 1e-9, in_ = ((x - ox) * ox + (y - oy) * oy) / ol;
        if (d2 < 0.8 * R * R && in_ < 0) { x -= (in_ * ox) / ol; y -= (in_ * oy) / ol; }
        const f = R / Math.sqrt(x * x + y * y || 1e-9);
        p[k] = g.x + x * f; p[k + 1] = g.y + y * f;
      }
    }
  }

  const work = { draw: 1, push: 1, slip: 5, inner: 0.12, stiff: 0.12, curl: 0, drag: 0.8, rub: 0.3, len: ds, pass: false, fixed: false, walls: false };
  function substep(s: RopeState, h: number, cue: RopeCue) {
    const { p, v } = s, keep = Math.exp(-work.drag * h), most = (0.85 * R) / h;
    q.set(p);
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      if (!free[i]) continue;
      v[k + 2] -= G * h;
      if (p[k + 2] < r * 1.3) { const sp = Math.sqrt(v[k] * v[k] + v[k + 1] * v[k + 1]), f = sp > 1e-9 ? Math.max(0, 1 - (work.rub * G * h) / sp) : 0; v[k] *= f; v[k + 1] *= f; }
      v[k] *= keep; v[k + 1] *= keep;
      p[k] += v[k] * h; p[k + 1] += v[k + 1] * h; p[k + 2] += v[k + 2] * h;
    }
    for (const st of strands) {
      const a = st.from * 3, b = (st.to - 1) * 3;
      if (!work.fixed) {
        p[a] -= ((cue.left * force * work.draw) / ds) * h * h; p[b] += ((cue.right * force * work.draw) / ds) * h * h;
        /* whoever pulls does not let the line run back through their hands */
        const slip = work.slip * h;
        p[a] = Math.min(p[a], q[a] + slip, -hx - 0.4); p[b] = Math.max(p[b], q[b] - slip, hx + 0.4);
        p[a + 1] = st.y0; p[b + 1] = st.y1; p[a + 2] = p[b + 2] = r;
      }
      /* bending: every node wants to sit where its neighbours' curve would have it */
      const bend = air ? 0.8 : work.stiff;
      for (let i = st.from + 1; i < st.to - 1; i++) {
        const k = i * 3, tx = p[k + 3] - p[k - 3], ty = p[k + 4] - p[k - 2], c = curl[i] * work.curl * ds * 0.25;
        const ex = (p[k - 3] + p[k + 3]) * 0.5 + ty * c - p[k], ey = (p[k - 2] + p[k + 4]) * 0.5 - tx * c - p[k + 1], ez = (p[k - 1] + p[k + 5]) * 0.5 - p[k + 2];
        const f = bend * 0.5;
        if (!free[i]) continue;
        p[k] += ex * f; p[k + 1] += ey * f; p[k + 2] += ez * f;
        const a = f * 0.5 * free[i - 1], b = f * 0.5 * free[i + 1];
        p[k - 3] -= ex * a; p[k - 2] -= ey * a; p[k - 1] -= ez * a;
        p[k + 3] -= ex * b; p[k + 4] -= ey * b; p[k + 5] -= ez * b;
      }
    }
    if (work.walls) for (let i = 0; i < n; i++) { const k = i * 3 + 1, y = clamp(p[k], -0.72 * hy, 0.78 * hy); p[k] += (y - p[k]) * 0.1; }
    for (let m = 0; m < 2; m++) { hold(p, work.len, work.push); touch(p, work.pass); stand(p); }
    if (!work.fixed) for (const st of strands) { const a = st.from * 3, b = (st.to - 1) * 3; p[a] = Math.min(p[a], q[a] + work.slip * h); p[b] = Math.max(p[b], q[b] - work.slip * h); }
    if (air) steer(p, h);
    for (let i = 0; i < n; i++) {
      const k = i * 3;
      if (!free[i]) continue;
      let x = p[k] - q[k], y = p[k + 1] - q[k + 1];
      /* never so fast that it could jump over a peg */
      const l = Math.sqrt(x * x + y * y);
      if (l > most * h && !(flight[i] > 0)) { x *= (most * h) / l; y *= (most * h) / l; p[k] = q[k] + x; p[k + 1] = q[k + 1] + y; }
      v[k] = x / h; v[k + 1] = y / h; v[k + 2] = (p[k + 2] - q[k + 2]) / h;
      /* being pushed up by the strand below is no throw */
      if (v[k + 2] > 2.5 && !(flight[i] > 0)) v[k + 2] = 2.5;
    }
    /* strands rub against each other: a short wave dies at once, a long one hardly */
    for (const st of strands) for (let c = 0; c < 3; c++) {
      let was = v[st.from * 3 + c];
      for (let i = st.from + 1, k = i * 3 + c; i < st.to - 1; i++, k += 3) { const own = v[k]; if (free[i]) v[k] = own + work.inner * (was + v[k + 3] - 2 * own); was = own; }
    }
  }

  /** How it lies before anything happens: the same line round the same pegs, with too much rope in it. */
  const clone = (s: RopeState): RopeState => ({ p: s.p.slice(), v: s.v.slice(), a: s.a.slice(), w: s.w.slice(), o: s.o.slice(), g: s.g.slice(), gv: s.gv.slice(), h: s.h.slice() });
  /* grit lies anywhere, thicker near the lines the rope will take */
  const M = plan.grit, grit = new Float64Array(M * 3), fate = new Float64Array(M);
  for (let i = 0; i < M; i++) {
    fate[i] = next();
    if (next() < 0.22) { grit[i * 3] = (next() - 0.5) * 2.1 * hx; grit[i * 3 + 1] = (next() - 0.5) * 2.1 * hy; }
    else { const k = Math.floor(next() * n) * 3, a = next() * 6.283, d = r * 1.2 + 0.4 * next() * next(); grit[i * 3] = home[k] + Math.cos(a) * d; grit[i * 3 + 1] = home[k + 1] + Math.sin(a) * d; }
  }
  let rest: RopeState | null = null;
  function lie(): RopeState {
    const s: RopeState = { p: new Float64Array(n * 3), v: new Float64Array(n * 3), a: new Float64Array(n), w: new Float64Array(n), o: new Float64Array(n * 3), g: grit.slice(), gv: new Float64Array(grit.length), h: new Float64Array([-1, 0, 0, 0, -9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9, 0, 0]) };
    for (const st of strands) {
      const c = st.to - st.from - 1, squeeze = 1 / plan.slack, s0 = st.start + c * ds * (1 - squeeze) * LEFT;
      for (let i = 0; i <= c; i++) { along(st.way, s0 + i * ds * squeeze, s.p, (st.from + i) * 3); s.p[(st.from + i) * 3 + 2] = r; }
    }
    Object.assign(work, { fixed: true, pass: true, walls: true, drag: 5, rub: 0.02, curl: 1, stiff: 0.5 });
    for (const st of strands) free[st.from] = free[st.to - 1] = 0;
    const steps = 420;
    for (let k = 0; k < steps; k++) {
      work.len = ds * Math.min(1, 1 / plan.slack + (1 - 1 / plan.slack) * (k / (steps * 0.7)));
      if (k % 2 === 0) meet(s.p);
      substep(s, 1 / 200, { left: 0, right: 0, thrown: -1, creep: 0, hand: { x: 0, y: 0, down: false } });
    }
    s.v.fill(0);
    rest = clone(s);
    return s;
  }
  /** One step. */
  function advance(s: RopeState, t: number, cue: RopeCue) {
    const { p, v, h } = s, held = cue.hand, both = cue.left + cue.right;
    /* nothing moves and nobody asks for anything: leave it lying */
    if (held.down || cue.thrown >= 0 || h[5] || h[0] >= 0 || both !== h[9] || cue.creep !== h[14] || h[16]) h[8] = 0;
    h[9] = both;
    if (h[8] > 20) return;
    /* a rope under tension hangs between its pegs and hardly touches the floor */
    const tight = clamp((Math.min(cue.left, cue.right) - 0.45) / 0.3);
    work.fixed = work.walls = false;
    /* pulled hard, strands that cross slide over one another and never jam */
    work.pass = tight > 0.9; work.draw = 1; work.slip = 5 - 4.4 * tight; work.inner = 0.12 + 0.08 * tight;
    work.drag = 0.8 + 0.4 * tight; work.rub = 0.32 * (1 - tight); work.curl = 1 - clamp(both / 0.4); work.stiff = 0.2 - 0.12 * tight; work.len = ds; work.push = 1 - 0.96 * tight;
    air = false;
    flight.fill(0);
    meet(p);
    free.fill(1);
    held_.fill(1);
    /* ---- the hand ---- */
    if (held.down && cue.thrown < 0) {
      if (h[0] < 0) {
        let best = 1e9;
        for (let i = 0; i < n; i++) { const d = (p[i * 3] - held.x) ** 2 + (p[i * 3 + 1] - held.y) ** 2 - i * 1e-9; if (d < best) { best = d; h[0] = i; } }
        h[10] = p[h[0] * 3]; h[11] = p[h[0] * 3 + 1]; h[1] = h[10] - held.x; h[2] = h[11] - held.y; h[3] = t;
      }
      grip(s, held.x + h[1], held.y + h[2], tight);
    } else if (h[0] >= 0) { h[4] = t; h[6] = h[0]; h[0] = -1; }
    /* a hand can pull a loop over the end or round the wrong side; once all is tight, see whether the word still stands */
    if (h[0] < 0 && h[4] > 0 && !h[5] && tight === 1 && cue.thrown < 0 && t - h[4] > 0.7 && h[7] < 1.2) { if (astray(p)) { h[5] = 1; h[6] = 0; h[4] = t - 0.3; } else h[4] = -9; }
    const back = h[5] && h[0] < 0 ? t - h[4] - 0.38 : -1;
    if (tight === 1 && h[0] < 0 && cue.thrown < 0 && back < 0) {
      h[12] += ROPE_DT;
      if (plan.dense) { if (!h[13] && h[12] > 0.12) h[13] = h[12]; }
      /* now and then, once it hardly moves: is it home, or has a loop caught on a peg? */
      else if (!h[13] && !h[17] && h[12] > 0.3 && (h[15] < 1.5 || h[12] > 1.9) && Math.round(h[12] / ROPE_DT) % 9 === 0) { if (!astray(p)) h[17] = 1; else if (h[12] > 0.6) h[13] = h[12]; }
    } else h[12] = h[13] = h[17] = 0;
    if (cue.thrown >= 0) { work.fixed = true; work.curl = 1; work.stiff = 0.3; work.rub = 0.5; fly(s, cue.thrown, rest!.p, -1); }
    /* torn off its pegs, the rope is flicked back over them */
    else if (back >= 0) { work.fixed = true; work.stiff = 0.3; work.rub = 0.5; if (fly(s, back, home, h[6])) h[5] = 0; }
    if (h[13]) {
      const near = clamp((h[12] - h[13]) / 0.5), f = 0.3 * near * near;
      work.draw = 1 - near;
      if (near > 0.15) held_.fill(0);
      for (let k = 0; k < n * 3; k++) if (k % 3 < 2) p[k] += (home[k] - p[k]) * f;
    }
    /* taut and at rest it sticks to its pegs; the pull creeps on, it creaks and trembles, then it slips a little and rings */
    const rate = (cue.creep - h[14]) / ROPE_DT;
    let slipped = 0;
    if (tight === 1 && h[0] < 0 && cue.thrown < 0 && back < 0 && h[17] && h[15] < 6) {
      const go = -rate * CREEP, quick = rate > 1.5, beat = quick ? 0 : Math.min(1, rate * 6) * Math.sin(t * 74) * 0.16;
      if (quick) slipped = 0.3;
      work.slip += Math.abs(go) * 1.2;
      for (const st of strands) for (let i = st.from + 1; i < st.to - 1; i++) {
        const k = i * 3, x = p[k + 3] - p[k - 3], y = p[k + 4] - p[k - 2], l = Math.sqrt(x * x + y * y) || 1, tx = x / l, ty = y / l;
        const f = (go - (v[k] * tx + v[k + 1] * ty)) * (quick ? 0.5 : 0.2), a = (i - st.from) * ds, side = (Math.sin(a * 2.3 + 1) + Math.sin(a * 3.7)) * (beat + (quick ? 0.2 : 0));
        v[k] += tx * f - ty * side; v[k + 1] += ty * f + tx * side;
      }
    }
    h[14] = cue.creep;
    for (let k = 0; k < SUB; k++) substep(s, ROPE_DT / SUB, cue);
    if (h[13] && h[12] > h[13] + 0.4) for (let k = 0; k < n * 3; k++) v[k] *= 0.3;
    /* ---- it rolls where it is dragged sideways, and passes the turn on along itself ---- */
    const { a, w } = s;
    for (const st of strands) for (let i = st.from + 1; i < st.to - 1; i++) {
      const k = i * 3, tx = p[k + 3] - p[k - 3], ty = p[k + 4] - p[k - 2], l = Math.sqrt(tx * tx + ty * ty) || 1;
      const side = (v[k + 1] * tx - v[k] * ty) / l, flying = cue.thrown >= 0 && (!free[i] || flight[i] > 0);
      w[i] += ((side / r) * 0.45 - w[i]) * 0.2;
      a[i] += (w[i] * (flying ? 0.5 : 1) + (flying ? -a[i] * (free[i] ? 10 : 45) : 0)) * ROPE_DT;
      if (cue.thrown >= 0 && !free[i]) w[i] *= 0.8;
      a[i] += (a[i - 1] + a[i + 1] - 2 * a[i]) * 0.2;
    }
    /* ---- a jerk goes through the pegs into the floor ---- */
    let now = 0;
    for (const st of strands) now = Math.max(now, Math.abs(v[st.from * 3]), Math.abs(v[st.to * 3 - 3]));
    let jolt = 0;
    if (now > h[7]) h[7] = now;
    else if (now < h[7] * 0.4 && h[7] > 2.5) { jolt = clamp((h[7] - now) / 9); h[7] = now; }
    else h[7] += (now - h[7]) * 0.05;
    let most = 0;
    for (let k = 0; k < n * 3; k++) { const q2 = v[k] < 0 ? -v[k] : v[k]; if (q2 > most) most = q2; }
    h[8] = most < 0.12 ? h[8] + 1 : 0;
    h[15] = most;
    h[16] = hop(s, cue.thrown < 0 && back < 0 && both > 0.2 ? Math.max(jolt, slipped) : 0, cue.thrown, Math.round(t / ROPE_DT) & 3);
  }
  function astray(p: Float64Array): boolean {
    for (const st of strands) for (let i = st.from; i < st.to; i += 2) {
      const x = p[i * 3], y = p[i * 3 + 1], w = st.way;
      if (Math.abs(x) > hx) continue;
      let near = 1e9;
      for (let k = 0; k < w.x.length; k += 2) { const d = (w.x[k] - x) ** 2 + (w.y[k] - y) ** 2; if (d < near) near = d; }
      if (near > (2.1 * r) ** 2) return true;
    }
    return false;
  }
  /** Lead the rope. Pulled far against its pegs it is lifted, and slips over those beside the hand. */
  function grip(s: RopeState, x: number, y: number, tight: number) {
    const { p, v, h } = s, i = h[0], k = i * 3, dx = x - p[k], dy = y - p[k + 1], l = Math.sqrt(dx * dx + dy * dy), step = Math.min(1, (22 * ROPE_DT) / (l || 1));
    const tug = tight * clamp((Math.sqrt((x - h[10]) ** 2 + (y - h[11]) ** 2) - 0.62) / 0.3), z = r + tug * (tall + r * 2);
    v[k] = (dx * step) / ROPE_DT; v[k + 1] = (dy * step) / ROPE_DT; v[k + 2] = (z - p[k + 2]) * 0.2 / ROPE_DT;
    p[k] += dx * step; p[k + 1] += dy * step; p[k + 2] += (z - p[k + 2]) * 0.2;
    free[i] = 0;
    work.slip = 16;
    /* what the hand has lifted takes its neighbours along, and none of that minds the pegs */
    if (tug > 0.5) { h[5] = 1; for (let j = Math.max(1, i - 24); j <= Math.min(n - 2, i + 24); j++) { const f = Math.exp(-((j - i) ** 2) / 130); held_[j] = 0; p[j * 3 + 2] = Math.max(p[j * 3 + 2], p[k + 2] * f); } }
  }
  const nearHome = (() => {
    const out = new Float64Array(M).fill(9);
    for (let i = 0; i < M; i++) { let b = 1e9; for (let k = 0; k < n; k++) b = Math.min(b, (home[k * 3] - grit[i * 3]) ** 2 + (home[k * 3 + 1] - grit[i * 3 + 1]) ** 2); out[i] = Math.sqrt(b); }
    return out;
  })();
  /** Every third grain is so fine that it hangs in the air. */
  const dust = (i: number) => i % 3 === 0;
  function hop(s: RopeState, jolt: number, thrown: number, turn: number): number {
    const { g, gv, p, v } = s, h = ROPE_DT;
    let up_ = 0;
    for (let i = 0; i < M; i++) {
      const k = i * 3;
      if (jolt > 0.02) {
        const f = jolt * Math.exp(-nearHome[i] / 0.45) * (0.35 + 1.1 * fate[i]);
        if (f > 0.05) { gv[k + 2] = Math.max(gv[k + 2], f * (dust(i) ? 3 + 7 * fate[(i + 4) % M] : 5.2)); gv[k] += (fate[(i + 1) % M] - 0.5) * f * 1.5; gv[k + 1] += (fate[(i + 2) % M] - 0.5) * f * 1.5; }
      }
      if (g[k + 2] <= 0 && gv[k + 2] <= 0) {
        /* swept along by whatever comes past low enough */
        const c = Math.floor((g[k] + far + 1) / fine), d = Math.floor((g[k + 1] + hy + 1) / fine);
        if ((i & 3) === turn && c > 0 && d > 0 && c < bx - 1 && d < by - 1) for (let e = d - 1; e <= d + 1; e++) for (let f = c - 1; f <= c + 1; f++) for (let j = head[e * bx + f]; j >= 0; j = link[j]) {
          const x = g[k] - p[j * 3], y = g[k + 1] - p[j * 3 + 1], q2 = x * x + y * y;
          if (q2 > r * r || p[j * 3 + 2] > r * 1.6) continue;
          const l = Math.sqrt(q2) || 1e-6, push = (r - l) / l, sp = Math.sqrt(v[j * 3] ** 2 + v[j * 3 + 1] ** 2);
          g[k] += x * push; g[k + 1] += y * push;
          if (thrown < 0 && sp > 1.5) { gv[k] = v[j * 3] * 0.5; gv[k + 1] = v[j * 3 + 1] * 0.5; gv[k + 2] = Math.min(2.6, sp * 0.3 * fate[i]); }
        }
        if (thrown >= 0) {
          /* the rope comes down: everything jumps once more, and this time back to where it lay */
          const due = RUN * clamp((grit[k] + hx) / (2 * hx)) + FLY + fate[i] * 0.05, left = thrown - due;
          if (left >= 0 && left < h) { const up = 1.6 + 2.4 * fate[(i + 3) % M], air = (2 * up) / G; gv[k + 2] = up; gv[k] = (grit[k] - g[k]) / air; gv[k + 1] = (grit[k + 1] - g[k + 1]) / air; }
          else if (left > 0.26) { for (let c2 = 0; c2 < 2; c2++) g[k + c2] += (grit[k + c2] - g[k + c2]) * 0.2; }
        }
        if (g[k + 2] <= 0 && gv[k + 2] <= 0) continue;
      }
      up_ = 1;
      if (dust(i)) {
        /* fine dust: the air stops it, then it sinks */
        const f = 7 * h, a = i * 2.4;
        gv[k] += (0.05 * Math.cos(a) - gv[k]) * f; gv[k + 1] += (0.05 * Math.sin(a) - gv[k + 1]) * f; gv[k + 2] += ((thrown < 0 ? -0.24 - 0.3 * fate[i] : -2) - gv[k + 2]) * f;
      } else gv[k + 2] -= G * h;
      g[k] += gv[k] * h; g[k + 1] += gv[k + 1] * h; g[k + 2] += gv[k + 2] * h;
      if (g[k + 2] <= 0 && gv[k + 2] < 0) { g[k + 2] = 0; const b = -gv[k + 2] * 0.34; gv[k + 2] = b > 0.35 && thrown < 0 ? b : 0; gv[k] *= gv[k + 2] ? 0.5 : 0; gv[k + 1] *= gv[k + 2] ? 0.5 : 0; }
    }
    return up_;
  }
  /** The wave of a throw: node after node leaves the floor, and comes down where it belongs. True when all have. */
  function fly(s: RopeState, t: number, goal: Float64Array, from: number): boolean {
    const { p, v, o } = s;
    let last = 0, lo = n, hi = 0;
    air = true;
    flight.fill(0);
    for (const st of strands) {
      if (from >= 0 && (from < st.from || from >= st.to)) continue;
      for (let i = st.from; i < st.to; i++) {
        const k = i * 3, on = from < 0 ? (RUN * (i - st.from)) / (st.to - st.from) : Math.min(0.5, Math.abs(i - from) * ds * 0.05), e = t - on;
        last = Math.max(last, on);
        if (e < 0) { if (i === st.to - 1 || i === st.from) free[i] = 0; continue; }
        if (e < ROPE_DT) for (let c = 0; c < 3; c++) o[k + c] = p[k + c];
        /* it flies most of the way, touches down, slides out and hops once more */
        const u = Math.min(1, e / FLY), d = Math.max(0, e - FLY), sl = Math.min(1, d / SLIDE), way = 0.86 * u + 0.14 * (1 - (1 - sl) ** 2);
        const again = d > 0 && d < HOP ? 0.5 * G * d * (HOP - d) : 0;
        for (let c = 0; c < 2; c++) aim[k + c] = o[k + c] + (goal[k + c] - o[k + c]) * way;
        aim[k + 2] = o[k + 2] + (goal[k + 2] - o[k + 2]) * u + 0.5 * G * e * Math.max(0, FLY - e) * (1 + (from < 0 ? 0.35 * Math.sin((Math.PI * on) / RUN) ** 2 : 0)) + again;
        if (u < 1 && i > st.from && i < st.to - 1) {
          /* on its way its neighbours still have a say, less and less */
          flight[i] = 0.12 + 0.88 * u * u * u;
          lo = Math.min(lo, i); hi = Math.max(hi, i);
          ease_[i] = 0.5 * Math.min(1, 5 * u * (1 - u));
          if (e < ROPE_DT) { v[k] = (goal[k] - o[k]) * 0.86 / FLY; v[k + 1] = (goal[k + 1] - o[k + 1]) * 0.86 / FLY; v[k + 2] = G * FLY * 0.5; }
          continue;
        }
        free[i] = 0;
        for (let c = 0; c < 3; c++) { v[k + c] = (aim[k + c] - p[k + c]) / ROPE_DT; p[k + c] = aim[k + c]; }
      }
    }
    /* two shapes halfway into each other have corners that no rope has */
    for (let m = 0; m < 14; m++) for (let i = lo + 1; i < hi; i++) if (flight[i] > 0 && flight[i - 1] > 0 && flight[i + 1] > 0) for (let k = i * 3; k < i * 3 + 3; k++) aim[k] += ((aim[k - 3] + aim[k + 3]) * 0.5 - aim[k]) * ease_[i];
    return t > last + FLY + SLIDE + HOP;
  }
  return { n, pegs, strands, home, lie, advance, clone, ds, R, grit, fate };
}
type RopeBody = ReturnType<typeof ropeBody>;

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

/* ================================================================================= pieces/rope */

/**
 * Rope: one line, laid in slack loops round the pegs of a word. Pulled at both ends it runs out of its loops, finds
 * the pegs and stands as the word, because the shortest way past all of them is the word. Then it is let go, and a
 * throw from the left takes letter after letter off its pegs.
 */
const ropeParams = {
  text: text('hold', '文字', { max: 40, multiline: true, hint: '英文和數字有專屬的一筆字；其他字沿中線走' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '字體（中文與符號）'),
  rope: color('#f0240a', '繩子顏色'),
  mark: color('#0a0a0a', '標線顏色', { hint: '編在裡面的一股；繩子滑動和滾動時看得出來' }),
  ground: color('#8b8b88', '水泥顏色', { clear: true }),
  peg: color('#0a0a0a', '釘子顏色'),
  thick: num(1, '粗細', { min: 0.6, max: 1.35, step: 0.05, unit: '×' }),
  slack: num(1.5, '鬆的長度', { min: 1.15, max: 1.75, step: 0.05, unit: '×', hint: '拉緊前，畫面裡的繩子是字的幾倍長' }),
  pull: num(1, '拉力', { min: 0.4, max: 1.6, step: 0.05, unit: '×', hint: '越大收得越快，拉緊時抖得越急' }),
  braid: num(1, '編紋大小', { min: 0.6, max: 1.8, step: 0.05, unit: '×' }),
  tall: num(1, '字高', { min: 0.6, max: 1.15, step: 0.05, unit: '×' }),
  grit: num(0.6, '砂塵', { min: 0, max: 1 }),
  light: num(0, '燈的方向', { min: -60, max: 60, step: 1, unit: '°' }),
};
type RopeOptions = Values<typeof ropeParams>;

function ropeScore(): Score {
  const tug = 0.26, go = 0.62, right = 1.0, rest = 1.42, yank = 1.62, hold = 4.6, off = hold + 0.34, end = off + ROPE_THROW + 0.12;
  return {
    tracks: {
      left: { label: '左端拉力', count: 1, keys: [
        { t: 0, v: 0, e: 'hold' }, { t: tug, v: 0.05, e: 'hold' }, { t: tug + 0.12, v: 0, e: 'hold' }, { t: go, v: 0.08, e: [0.5, 0, 0.6, 1] }, { t: go + 0.3, v: 0.36, e: 'linear' },
        { t: rest, v: 0.3, e: 'hold' }, { t: rest + 0.02, v: 0.05, e: 'hold' }, { t: yank, v: 1.1, e: 'linear' }, { t: hold, v: 1, e: [0.3, 0, 0.6, 1] }, { t: hold + 0.12, v: 0 },
      ] },
      right: { label: '右端拉力', count: 1, keys: [
        { t: 0, v: 0, e: 'hold' }, { t: right, v: 0.1, e: 'linear' }, { t: rest, v: 0.22, e: 'hold' }, { t: rest + 0.02, v: 0.04, e: 'hold' }, { t: yank + 0.05, v: 1.1, e: 'linear' }, { t: hold, v: 1, e: [0.3, 0, 0.6, 1] }, { t: hold + 0.12, v: 0 },
      ] },
      creep: { label: '繃緊滑動', count: 1, keys: [
        { t: 2.5, v: 0, e: 'linear' }, { t: 2.98, v: 0.1, e: curves.settle }, { t: 3.08, v: 0.55, e: 'hold' }, { t: 3.4, v: 0.55, e: 'linear' }, { t: 3.82, v: 0.64, e: curves.settle }, { t: 3.9, v: 1 },
      ] },
      throw_: { label: '甩出', count: 1, keys: [{ t: off, v: 0, e: 'linear' }, { t: off + ROPE_THROW, v: 1 }] },
      camera: { label: '鏡頭', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: go, v: 0.1, e: curves.swing }, { t: yank + 0.1, v: 0.7, e: curves.settle }, { t: yank + 0.5, v: 0.86, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 },
      ] },
      lamp: { label: '燈位', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 }] },
    },
    marks: [{ t: go, label: '開始拉' }, { t: yank, label: '拉緊' }, { t: hold, label: '放鬆' }, { t: off, label: '甩出' }],
    hold,
    end,
  };
}

const ROPE_TAN = Math.tan((13 * Math.PI) / 180), ROPE_SUB = 3, ROPE_WIDE = 1.16;

/** Above the floor and a little in front of it. */
function ropeCamera(hy: number, v: number) {
  const tip = 0.36 + 0.03 * v, yaw = -0.035 + 0.05 * v, far = (hy / ROPE_TAN) * (1.02 - 0.045 * v);
  const s = Math.sin(tip), c = Math.cos(tip), sy = Math.sin(yaw), cy = Math.cos(yaw);
  const f = [-sy * s, cy * s, -c], r = [cy, sy, 0], u = [-sy * c, cy * c, s];
  return { eye: f.map((q) => -q * far), f, r, u, far };
}

function ropeMount(host: Host<RopeOptions>): Renderer {
  const g = new GL(host.canvas()), { gl } = g;
  const pour = g.program(quadVert, ropeConcreteFrag), casting = g.program(ropeCastVert, ropeCastFrag), floor = g.program(quadVert, ropeFloorFrag);
  const pegs = g.program(ropePegVert, ropePegFrag), strand = g.program(ropeVert, ropeFrag), dust = g.program(ropeGritVert, ropeGritFrag);
  const veil = g.target(8, 8);
  let stone = g.target(8, 8), stoneKey = '';
  let set: RopeSet, body: RopeBody | null = null, sim: Sim<RopeState> | null = null, built = 0, simKey = '', leaving = true, shown: RopeState | null = null, seenAt = 0;
  let ribbon: Mesh | null = null, posts: Mesh | null = null, bars: Mesh | null = null, specks: Mesh | null = null;
  let A = new Float32Array(0), B = A, C = A, D = A, F = A, E = A, smooth_ = new Float64Array(0), beside = new Int16Array(0);
  const tallness = () => set.r * 3.9;
  const slots = ['a', 'b', 'c'], fullSlots = ['a', 'b', 'c', 'd'];

  function lay() {
    const o = host.opts;
    set = ropeSetting(host.width, host.height, { text: o.text, font: o.font, thick: o.thick, tall: o.tall });
    /* a lot of rope: less of it to spare, and points further apart */
    const dense = set.r < 0.052 * o.thick, big = dense || set.letters > 14;
    body = ropeBody({ r: set.r, rp: set.rp, tall: tallness(), hx: set.hx * ROPE_WIDE, hy: set.hy * ROPE_WIDE, lines: set.lines, dots: set.dots, force: 1000 * o.pull, dense, slack: big ? Math.min(o.slack, 1.3) : o.slack, step: big ? 1.55 : 1.2, seed: o.seed, grit: Math.round(o.grit * 1900) });
    built++;
    const { n, strands } = body, rings = strands.reduce((a, s) => a + (s.to - s.from - 1) * ROPE_SUB + 1, 0), V = rings * 2;
    A = new Float32Array(V * 4); B = new Float32Array(V * 4); C = new Float32Array(V * 4); D = new Float32Array(V * 3);
    smooth_ = new Float64Array(n * 3); beside = new Int16Array(n);
    const index = new Uint32Array((rings - strands.length) * 6);
    let q = 0, base = 0;
    for (const s of strands) {
      const m = (s.to - s.from - 1) * ROPE_SUB;
      for (let i = 0; i < m; i++) { const k = (base + i) * 2; index.set([k, k + 1, k + 2, k + 2, k + 1, k + 3], q); q += 6; }
      base += m + 1;
    }
    for (const m of [ribbon, posts, bars, specks]) m?.dispose();
    ribbon = g.mesh({ a: { size: 4, data: A }, b: { size: 4, data: B }, c: { size: 4, data: C }, d: { size: 3, data: D } }, fullSlots, index);
    const P = body.pegs, corner = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    posts = P.length ? g.mesh({ corner: { size: 2, data: corner }, at: { size: 2, data: new Float32Array(P.flatMap((p) => [p.x, p.y])), instanced: true } }, ['corner', 'at']) : null;
    /* pegs veil shadows the way the rope does: a bar from the floor to their top */
    const pa: number[] = [], pb: number[] = [], pc: number[] = [], pi: number[] = [];
    P.forEach((p, i) => {
      for (const z of [0, tallness()]) for (const side of [-1, 1]) { pa.push(p.x, p.y, z, side); pb.push(1e-3, 0, 1, 0); pc.push(0, 0, 0, 0); }
      const k = i * 4; pi.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    });
    bars = P.length ? g.mesh({ a: { size: 4, data: new Float32Array(pa) }, b: { size: 4, data: new Float32Array(pb) }, c: { size: 4, data: new Float32Array(pc) } }, slots, new Uint16Array(pi)) : null;
    const M = body.fate.length;
    F = new Float32Array(M * 4); E = new Float32Array(M * 3);
    specks = M ? g.mesh({ corner: { size: 2, data: corner }, at: { size: 4, data: F, instanced: true }, speed: { size: 3, data: E, instanced: true } }, ['corner', 'at', 'speed']) : null;
    stoneKey = '';
  }

  const spot = (x: number, y: number, t: number): [number, number] => {
    const c = ropeCamera(set.hy, at(host.score, 'camera', t)), a = (x * 2 - 1) * ROPE_TAN * (set.hx / set.hy), b = (1 - y * 2) * ROPE_TAN;
    const d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b), k = (set.r - c.eye[2]) / d[2];
    return [c.eye[0] + d[0] * k, c.eye[1] + d[1] * k];
  };

  function wake() {
    const s = host.score, key = JSON.stringify([built, s.hold, s.end, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    const b = body!, first = b.lie();
    sim = new Sim<RopeState>({
      dt: ROPE_DT, every: 24, init: () => b.clone(first), clone: b.clone,
      advance: (state, time, input) => {
        const t = leaving ? time : Math.min(time, s.hold - 1e-3), thrown = at(s, 'throw_', t), hand = input.at(time);
        const [x, y] = hand.down ? spot(hand.x, hand.y, t) : [0, 0];
        b.advance(state, time, { left: at(s, 'left', t), right: at(s, 'right', t), thrown: thrown > 0 ? thrown * ROPE_THROW : -1, creep: at(s, 'creep', t), hand: { x, y, down: hand.down } });
      },
    }, host.input);
  }

  /** The simulated points as a round line: a cubic through softened points, with speed, turn and the peg next to it. */
  function draw_(s: RopeState, lead: number) {
    const b = body!, { p, v, a } = s, { n, ds, R } = b, P = b.pegs, q = smooth_;
    q.set(p);
    for (const st of b.strands) for (let i = st.from + 1; i < st.to - 1; i++) for (let c = 0; c < 3; c++) { const k = i * 3 + c; q[k] = p[k] + (p[k - 3] + p[k + 3] - 2 * p[k]) * 0.1; }
    for (let k = 0; k < n * 3; k++) q[k] += clamp(v[k], -40, 40) * lead;
    for (let i = 0; i < n; i++) {
      let near = (R + 0.3) ** 2;
      beside[i] = -1;
      for (let m = 0; m < P.length; m++) { const x = P[m].x - q[i * 3], y = P[m].y - q[i * 3 + 1], d = x * x + y * y; if (d < near) { near = d; beside[i] = m; } }
    }
    let o = 0;
    for (const st of b.strands) for (let i = st.from; i < st.to; i++) {
      const last = i === st.to - 1;
      const i0 = Math.max(st.from, i - 1) * 3, i1 = i * 3, i2 = Math.min(st.to - 1, i + 1) * 3, i3 = Math.min(st.to - 1, i + 2) * 3;
      /* the peg beside this point; where one hands over to the next there is none for a moment */
      const peg = beside[i], sure = peg >= 0 && (last || beside[i + 1] === peg) ? 1 : 0, wx = peg < 0 ? 0 : P[peg].x, wy = peg < 0 ? 0 : P[peg].y;
      for (let k = 0; k < (last ? 1 : ROPE_SUB); k++) {
        const u = k / ROPE_SUB, u2 = u * u, u3 = u2 * u;
        const c0 = -0.5 * u + u2 - 0.5 * u3, c1 = 1 - 2.5 * u2 + 1.5 * u3, c2 = 0.5 * u + 2 * u2 - 1.5 * u3, c3 = -0.5 * u2 + 0.5 * u3;
        const e0 = -0.5 + 2 * u - 1.5 * u2, e1 = -5 * u + 4.5 * u2, e2 = 0.5 + 4 * u - 4.5 * u2, e3 = -u + 1.5 * u2;
        const x = q[i0] * c0 + q[i1] * c1 + q[i2] * c2 + q[i3] * c3, y = q[i0 + 1] * c0 + q[i1 + 1] * c1 + q[i2 + 1] * c2 + q[i3 + 1] * c3, z = q[i0 + 2] * c0 + q[i1 + 2] * c1 + q[i2 + 2] * c2 + q[i3 + 2] * c3;
        const tx = q[i0] * e0 + q[i1] * e1 + q[i2] * e2 + q[i3] * e3, ty = q[i0 + 1] * e0 + q[i1 + 1] * e1 + q[i2 + 1] * e2 + q[i3 + 1] * e3, tz = q[i0 + 2] * e0 + q[i1 + 2] * e1 + q[i2 + 2] * e2 + q[i3 + 2] * e3;
        const l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1, f = 1 - u, j = i2;
        const vx = v[i1] * f + v[j] * u, vy = v[i1 + 1] * f + v[j + 1] * u, vz = v[i1 + 2] * f + v[j + 2] * u, turn = a[i] * f + a[last ? i : i + 1] * u, along = ((i - st.from + u) * ds) / set.r;
        for (let side = -1; side < 2; side += 2) {
          const o4 = o * 4, o3 = o * 3;
          A[o4] = x; A[o4 + 1] = y; A[o4 + 2] = z; A[o4 + 3] = side;
          B[o4] = tx / l; B[o4 + 1] = ty / l; B[o4 + 2] = tz / l; B[o4 + 3] = along;
          C[o4] = vx; C[o4 + 1] = vy; C[o4 + 2] = vz; C[o4 + 3] = turn;
          D[o3] = wx - x; D[o3 + 1] = wy - y; D[o3 + 2] = k || (i > st.from && beside[i - 1] === peg) ? sure : 0;
          o++;
        }
      }
    }
    ribbon!.update('a', A); ribbon!.update('b', B); ribbon!.update('c', C); ribbon!.update('d', D);
    if (specks) {
      const { fate } = b;
      for (let i = 0; i < fate.length; i++) {
        const k = i * 3, c = fate[i];
        F[i * 4] = s.g[k] + s.gv[k] * lead; F[i * 4 + 1] = s.g[k + 1] + s.gv[k + 1] * lead; F[i * 4 + 2] = Math.max(0, s.g[k + 2] + s.gv[k + 2] * lead); F[i * 4 + 3] = 0.0034 + 0.0095 * c * c * c;
        E[k] = s.gv[k]; E[k + 1] = s.gv[k + 1]; E[k + 2] = s.gv[k + 2];
      }
      specks.update('at', F); specks.update('speed', E);
    }
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!body || ['*', 'size', 'font', 'text', 'seed', 'thick', 'slack', 'pull', 'tall', 'grit'].some((k) => changed.has(k))) lay();
      return Math.max(1, set.letters);
    },
    /* only the rope can be taken hold of; next to it the page scrolls */
    grab(x, y) {
      if (!shown) return false;
      const [a, b] = spot(x, y, seenAt), { p } = shown, near = Math.max(set.r * 3, (26 / host.width) * 2 * set.hx);
      for (let k = 0; k < p.length; k += 3) if ((p[k] - a) ** 2 + (p[k + 1] - b) ** 2 < near * near) return true;
      return false;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, quality }) {
      const { opts: o, score: s } = host;
      wake();
      /* Past the hold either the way out is played or a visitor's take goes on: two different futures. */
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold); }
      const state = sim!.at(clock), lead = clock - Math.floor(clock / ROPE_DT + 1e-6) * ROPE_DT;
      draw_(state, lead);
      shown = state;
      seenAt = t;

      const W = g.canvas.width, H = g.canvas.height, cam = ropeCamera(set.hy, at(s, 'camera', t)), pixel = (2 * set.hy * (cam.far / (set.hy / ROPE_TAN))) / H;
      const lens = [ROPE_TAN * (set.hx / set.hy), ROPE_TAN], span = [set.hx * 2.4, set.hy * 2.5];
      /* the floor is poured once for a size */
      const sw = Math.min(1400, Math.round(W * 1.2)), sh = Math.round((sw * span[1]) / span[0]), key = `${sw} ${sh} ${built}`;
      if (key !== stoneKey) {
        stoneKey = key;
        gl.deleteTexture(stone.tex); gl.deleteFramebuffer(stone.fbo);
        stone = g.target(sw, sh);
        g.blend('off');
        g.begin(stone);
        pour.use({ span, shift: [o.seed * 13.7, o.seed * 5.1], px: span[0] / sw, joint: o.seed * 5.1 - set.hy * 0.8 });
        g.draw();
        gl.bindTexture(gl.TEXTURE_2D, stone.tex);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      }

      const drift = at(s, 'lamp', t), turn = ((o.light + 143 - 8 * drift) * Math.PI) / 180, high = 0.55, out = Math.sqrt(1 - high * high);
      const toLight = [Math.cos(turn) * out, Math.sin(turn) * out, high], lamp = [toLight[0] / high, toLight[1] / high, 1];
      const open = 0.5 / 24;
      const light = {
        veil, span, lamp, toLight, r: set.r, key: [2.9, 2.78, 2.62], sky: [0.30, 0.32, 0.35],
        pool: [toLight[0] * set.hx * (0.55 - 0.3 * drift), toLight[1] * set.hy * 0.45, Math.max(set.hx, set.hy) * 1.05, 0.16],
        eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens, pixel, open, rp: set.rp, tall: tallness(), paint: linear(o.rope).slice(0, 3),
      };

      /* ---- what keeps light from what ---- */
      const mw = Math.round(clamp(W * (quality > 0.6 ? 1 : 0.7), 200, 1100)), mh = Math.round((mw * span[1]) / span[0]);
      g.resize(veil, mw, mh);
      g.begin(veil);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      for (const flat_ of [0, 1]) {
        const u = { span, lamp, open, wide: 3.4, flat_ };
        gl.colorMask(!flat_, !flat_, !!flat_, !!flat_);
        casting.use({ ...u, r: set.r });
        g.draw(ribbon!);
        if (bars && !flat_) { casting.use({ ...u, r: set.rp }); g.draw(bars); }
      }
      gl.colorMask(true, true, true, true);
      gl.blendEquation(gl.FUNC_ADD);

      const [gr, gg, gb, ga] = linear(o.ground);
      g.blend('off');
      g.begin(null);
      floor.use({ ...light, stone, stoneSpan: span, ground: [gr, gg, gb], glow: linear(o.rope).slice(0, 3).map((c) => c * 1.6), bare: ga < 0.5 ? 1 : 0 });
      g.draw();
      g.blend('over');
      const sand = [0.8, 0.79, 0.77];
      if (specks) {
        dust.use({ ...light, shade: 1, tone: [0, 0, 0], layer: [-1, 99] }); g.draw(specks, gl.TRIANGLE_STRIP);
        dust.use({ ...light, shade: 0, tone: sand, layer: [-1, set.r * 1.5] }); g.draw(specks, gl.TRIANGLE_STRIP);
      }
      if (posts) { pegs.use({ ...light, steel: linear(o.peg).slice(0, 3).map((c) => c + 0.004) }); g.draw(posts, gl.TRIANGLE_STRIP); }
      strand.use({ ...light, mark: linear(o.mark).slice(0, 3), braid: [Math.max(4, Math.round(10 / o.braid)), 0.86 / o.braid, 1, 0.55], samples: quality > 0.8 ? 12 : 6 });
      g.draw(ribbon!);
      if (specks) { dust.use({ ...light, shade: 0, tone: sand, layer: [set.r * 1.5, 99] }); g.draw(specks, gl.TRIANGLE_STRIP); }
      g.blend('off');
    },
    dispose: () => { gl.deleteTexture(stone.tex); gl.deleteFramebuffer(stone.fbo); g.dispose(); },
  };
}

const rope = define({
  id: 'rope',
  params: ropeParams,
  score: ropeScore,
  mount: ropeMount,
  poster: 0.62,
  ratio: 0.85,
  interactive: 'press',
  touch: 'pan-y',
  settle: 2.8,
  say: (o) => o.text.replace(/\s+/g, ' ').trim(),
});

export type { Piece, ScoreEdit, Key, Ease };
export { rope };
