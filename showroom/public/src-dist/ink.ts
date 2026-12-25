/**
 * 墨  Ink
 * 一滴墨在清水裡開花，聚成一個字，再從字底一指一指落下去。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { ink } from './ink';
 *   const piece = ink('#stage', { text: 'SINK' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 ink.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={ink} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.82:1。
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
 * 軌道　drop 墨滴、form 凝成字、gather 墨量、loose 散開、left 稀釋、dive 下潛、camera 鏡頭
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 水是逐格解出來的：不可壓縮，墨比水重。墨沒有存成圖，存的是每一處的水從哪裡來，所以放再大，邊都是利的。
 * · 字是反過來算的：先讓字在水裡散開，再倒著放，接上墨滴開花的那一段，所以停住時一定完整。
 * · 換文字、換尺寸要重算整段水流，大約半秒；換顏色和濃度不用。
 * · 粗體、一到兩行最好；筆畫越細，散開得越快。
 *
 * 選項
 *   text         'SINK'                文字，最多 40 字          文字：可換行；留空會變成一個環
 *   font         字重與字體名稱                                  字體
 *                '800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   ink          '#0a0a0a'             顏色                      墨色
 *   tint         '#f0240a'             顏色                      第二滴的顏色：也是手指放進去的顏色
 *   ground       '#f4f4f2'             顏色或 'transparent'      底色
 *   heavy        1                     0.5–1.8 ×                 墨的重量：越重，字底下的墨落得越快
 *   roll         1                     0–1.6 ×                   翻騰：水本來就有多亂
 *   fine         0.25                  0–1                       墨指寬度：字底垂下來的墨有多粗
 *   drop         1                     0.6–1.3 ×                 墨滴大小
 *   current      1                     -1.5–1.5 ×                水流：退場時把墨帶走；負值往左，0 原地散掉
 *   dense        1                     0.4–2 ×                   濃度
 *   veil         1                     0–1.6 ×                   薄紗：後面那幾層淡墨；0 只剩一層
 *   surface      true                  true | false              水面線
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

/* ========================================================================== pieces/ink/shaders */

const inkHead = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

const inkCubic = `vec2 soft(sampler2D t, vec4 at, vec2 n, vec2 p) {
  vec2 q = clamp((p - at.xy) * at.zw, vec2(0.0), vec2(1.0)) * (n - 1.0) + 0.5;
  vec2 i = floor(q - 0.5) + 0.5, f = q - i, g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0, w3 = f * f * f / 6.0, w1 = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3, p0 = (i - 1.0 + w1 / a) / n, p1 = (i + 1.0 + w3 / b) / n;
  return (textureLod(t, p0, 0.0).xy * a.x + textureLod(t, vec2(p1.x, p0.y), 0.0).xy * b.x) * a.y
       + (textureLod(t, vec2(p0.x, p1.y), 0.0).xy * a.x + textureLod(t, p1, 0.0).xy * b.x) * b.y;
}`;

/** Where the water at each point came from. Cubic between the nodes of the grid, so no edge ever shows a corner. */
const inkMapFrag = `${inkHead}
in vec2 uv;
uniform sampler2D far, near, hand;     // the maps of two films (or two maps of one), and what the hand has moved
uniform vec4 farAt, nearAt, handAt;    // first node, and one over the span
uniform vec2 farSize, nearSize, handSize;
uniform vec2 stage;                    // half of it, in units
uniform vec3 eye;                      // middle and size of what the camera sees
uniform vec4 sway;
uniform float stirred;
out vec4 o;
${inkCubic}
void main() {
  vec2 q = eye.xy + (uv * 2.0 - 1.0) * stage * eye.z, p = q;
  p += sway.x * vec2(sin(p.y * 5.1 + sway.y), sin(p.x * 3.7 + sway.z));
  if (stirred > 0.5) p += soft(hand, handAt, handSize, p);
  if (stirred > 1.5) { o = vec4(p - q, 0.0, 0.0); return; }
  o = vec4(p + soft(far, farAt, farSize, p) - q, p + soft(near, nearAt, nearSize, p) - q);   // as a difference: half floats are finest near nought
}`;

/**
 * Ink in water has thickness. A drop is a ball: most ink where the look through it is longest, thin skins that show as
 * fine dark lines, and a tinge in the water it brought along. All of that is told once, along the radius of the drop as
 * it fell; the water rolls it up. What a pixel sees is the mean over the radii that cross it while the shutter is open,
 * taken from the integral, so neither fine folds nor speed can flicker.
 */
const inkBrew = `
uniform vec4 drops[4];         // middle of the lower end, radius, length of the thread above it
uniform vec3 second;
uniform float wide;              // the same ink covers more water as it spreads
uniform sampler2D grain;
/* Along the radius of the nearest drop: 0 in its middle, 1 at its skin. */
float rho(vec2 p) {
  float x = 99.0;
  for (int i = 0; i < 4; i++) { vec2 q = p - drops[i].xy; x = min(x, length(vec2(q.x, q.y - clamp(q.y, 0.0, drops[i].w))) / drops[i].z); }
  return x;
}
float ramp(float x, float c, float w) { return -w * log(1.0 + exp((c - x) / w)); }
float skin(float x, float c, float w) { return w * tanh((x - c) / w); }
float drunk(float x) {
  return 10.0 * ramp(x, 0.36, 0.12) + 1.7 * ramp(x, 0.94, 0.12) + 0.8 * ramp(x, 1.45, 0.2)
    + 3.6 * skin(x, 1.0, 0.05) + 2.4 * skin(x, 0.7, 0.05) + 0.6 * skin(x, 1.3, 0.07);
}
float redAt(vec2 p) { return length(p - second.xy) - second.z; }
/* a: where this water was; bx, by: the water a pixel to the right and above; late: here, when the shutter closes. */
float brew(vec2 a, vec2 bx, vec2 by, vec2 late, float fat) {
  float x = rho(a), y = rho(late);
  float much = 0.0;
  if (min(x, y) * fat <= 2.6) {
  /* The finest folds have run into each other: ink creeps two pixels, or a little of its own depth. */
  float foot = min(2.2 * max(abs(rho(bx) - x), abs(rho(by) - x)) * fat, 0.8);
  float fold = textureLod(grain, a * 0.7, max(log2(length(vec4(bx - a, by - a)) * 180.0), 0.0)).x - 0.5;
  x = x * fat + 0.3 * fold; y = y * fat + 0.3 * fold;
  float lo = min(x, y) - 0.5 * foot, hi = max(max(x, y) + 0.5 * foot, lo + 0.05);
  much = max(drunk(hi) - drunk(lo), 0.0) / (hi - lo) * wide;
  }
  return much;
}
`;

/** How much further out than the stage the picture of the cloud reaches. */
const INK_ROUND = 1.14;
/** Two maps at once, as differences, smooth and at half the size. */
const inkTraceFrag = `${inkHead}
in vec2 uv;
uniform sampler2D black, red;
uniform vec4 at;
uniform vec2 size, stage;
out vec4 o;
${inkCubic}
void main() {
  vec2 p = (uv * 2.0 - 1.0) * stage;
  o = vec4(soft(black, at, size, p), soft(red, at, size, p));
}`;
/** The drops further back, for a small picture that is blurred afterwards. */
const inkDeepFrag = `${inkHead}
in vec2 uv;
uniform sampler2D black;
uniform vec4 at;
uniform vec2 size, stage, dim;
uniform vec3 eye;
${inkBrew}${inkCubic}
out vec4 o;
vec2 origin(vec2 at0) { vec2 p = eye.xy + (at0 * 2.0 - 1.0) * stage * eye.z; return p + soft(black, at, size, p); }
void main() {
  vec2 m = origin(uv);
  o = vec4(brew(m, origin(uv + vec2(dim.x, 0.0)), origin(uv + vec2(0.0, dim.y)), m, 0.9), 0.0, 0.0, 1.0);
}`;
/** The cloud when the drops have opened: how much black, how far to the red, how much in the veil, how much further back. */
const inkCloudFrag = `${inkHead}
in vec2 uv;
uniform sampler2D trace, trace2, deep;
uniform vec2 stage, dim;
${inkBrew}
out vec4 o;
vec4 origin(vec2 at) { return textureLod(trace, at, 0.0) + ((at * 2.0 - 1.0) * stage).xyxy; }
vec2 behind(vec2 at) { return textureLod(trace2, at, 0.0).xy + (at * 2.0 - 1.0) * stage; }
void main() {
  vec4 m = origin(uv), x = origin(uv + vec2(dim.x, 0.0)), y = origin(uv + vec2(0.0, dim.y));
  vec2 n = behind(uv);
  float e = dim.x * stage.x * 2.0, r = redAt(m.zw), drawn = max(length(vec4(x.zw - m.zw, y.zw - m.zw)) * 0.5, 0.35 * e);
  /* Water that was never near the red stays well outside, however close the two were folded: no specks. */
  float d = r / max(length(vec2(redAt(x.zw) - r, redAt(y.zw) - r)), drawn) * e;
  r = r > 0.0 ? max(d, 0.5 * r) : d;
  o = vec4(brew(m.xy, x.xy, y.xy, m.xy, 1.0), clamp(r, -60.0 * e, 45.0 * e), brew(n, behind(uv + vec2(dim.x, 0.0)), behind(uv + vec2(0.0, dim.y)), n, VEIL), textureLod(deep, uv, 0.0).x);
}`.replace('VEIL', '0.8');
/** The word, and what ink the cloud leaves in it: distance to the letters, the black, the distance to the red. */
const inkBakeFrag = `${inkHead}
in vec2 uv;
uniform sampler2D trace, word, still;
uniform vec2 stage, dim;
out vec4 o;
vec2 origin(vec2 at) { return textureLod(trace, at, 0.0).xy + (at * 2.0 - 1.0) * stage; }
vec2 seen(vec2 p, float lod) { return textureLod(still, p / (stage * ${INK_ROUND.toFixed(2)} * 2.0) + 0.5, lod).xy; }
void main() {
  vec2 m = origin(uv), x = origin(uv + vec2(dim.x, 0.0)), y = origin(uv + vec2(0.0, dim.y));
  float e = dim.x * stage.x * 2.0, drawn = length(vec4(x - m, y - m));
  vec2 s = seen(m, max(log2(drawn / e), 0.0));
  float r = seen(m, 0.0).y;
  float d = r / max(length(vec2(seen(x, 0.0).y - r, seen(y, 0.0).y - r)), 0.5 * drawn) * e;
  r = r > 0.0 ? max(d, 0.5 * r) : d;
  /* Red threads too fine for this picture would come back as specks. */
  r = clamp(r, -60.0 * e, 45.0 * e) + 3.0 * e * smoothstep(5.0, 12.0, drawn / (e * 1.414));
  o = vec4(textureLod(word, uv, 0.0).x, s.x, r, 1.0);
}`;

/** A soft copy of the ink for its shadow on the wall. */
const inkDuskFrag = `${inkHead}
in vec2 uv;
uniform sampler2D map0, cloud;
uniform vec2 stage;
uniform vec4 mode;
uniform float reach, left;
uniform vec3 eye;
${inkBrew}
out vec4 o;
void main() {
  vec4 m = textureLod(map0, uv, 0.0) + (eye.xy + (uv * 2.0 - 1.0) * stage * eye.z).xyxy;
  float k;
  if (mode.x > 0.5) {
    vec4 c = textureLod(cloud, m.xy / (stage * 2.0) + 0.5, 0.0);
    k = mix(1.0 - exp(-c.y), clamp(0.5 - c.x / reach, 0.0, 1.0), mode.z) * left;
  } else {
    k = 1.0 - exp(-0.35 * brew(m.xy, m.xy + vec2(reach, 0.0), m.xy + vec2(0.0, reach), m.xy, 1.0));
    if (mode.y > 0.5) k = max(k, clamp(0.5 - redAt(m.zw) / reach, 0.0, 1.0));
    k *= left;
  }
  o = vec4(k);
}`;
const inkBlurFrag = `${inkHead}
in vec2 uv;
uniform sampler2D src;
uniform vec2 way;
out vec4 o;
void main() {
  o = textureLod(src, uv, 0.0) * 0.227;
  o += (textureLod(src, uv + way * 1.385, 0.0) + textureLod(src, uv - way * 1.385, 0.0)) * 0.316;
  o += (textureLod(src, uv + way * 3.231, 0.0) + textureLod(src, uv - way * 3.231, 0.0)) * 0.0703;
}`;

const inkSheet = `${inkHead}
in vec2 uv;
uniform sampler2D map0, map1, map2, map3, touched, cloud, still, dusk, veils, deep, mist;
uniform float chain;           // the second map leads on to the cloud
uniform vec2 stage, dim;
uniform float pixel, dense, bare, sweep, seep, fog, begun;
uniform vec4 mode;             // 1 the first map leads to the word, 0 to the drop; the second is in use; gather; solid
uniform vec4 thin;             // how dense the two veils are, what is left of the word on its way out, and of the red
uniform vec3 eye;
uniform vec3 ink, tint, ground;
uniform vec4 dabs[6];
${inkBrew}
${glslKit}
out vec4 o;

vec4 origin(sampler2D map, vec2 at) { return textureLod(map, at, 0.0) + (eye.xy + (at * 2.0 - 1.0) * stage * eye.z).xyxy; }
vec2 spot(vec2 p) { return p / (stage * ${INK_ROUND.toFixed(2)} * 2.0) + 0.5; }
/* Part of the exposure during which an edge that moved from a to b left this pixel inside. */
vec2 swept(vec2 a, vec2 b, vec2 soft) {
  vec2 lo = min(a, b) - soft, hi = max(a, b) + soft;
  return clamp(hi / (hi - lo), 0.0, 1.0);
}
/* Distances to the letters and to the red. */
vec2 edges(vec4 m) {
  vec2 c = vec2(1.0);
  if (mode.x < 0.5) { if (mode.y > 0.5) c.y = redAt(m.zw); }
  else {
    c = textureLod(cloud, m.xy / (stage * 2.0) + 0.5, 0.0).xz;
    if (chain > 0.5) c.y = textureLod(still, spot(m.zw), 0.0).y;
  }
  return c;
}
/* What the front sheet of water does to the light behind it. x: black, y: red, z: light from the side on both. */
vec3 sheet(sampler2D map, vec2 at, float strong, float blur, float shell, float sharp) {
  vec4 m = origin(map, at), mx = origin(map, at + vec2(dim.x, 0.0)), my = origin(map, at + vec2(0.0, dim.y)), end = sweep * sharp > 0.5 ? origin(map1, at) : m;
  /* One way out: Direct3D's compiler loses track of a value that is returned from four places. */
  vec3 seen = vec3(0.0);
  float e = pixel * eye.z, water = 0.0;
  if (mode.x < 0.5) water = brew(m.xy, mx.xy, my.xy, end.xy, 1.0) * strong * begun;
  seen.x = water;
  bool more = mode.x > 0.5 || mode.y > 0.5;
  vec2 s = more ? edges(m) : vec2(1.0);
  /* Letters: clear water and solid ink need no further look. */
  if (mode.w > 0.999 && sweep < 0.5 && s.y > 0.01) { if (s.x < -0.02) { seen = vec3(9.0, 0.0, 0.0); more = false; } else if (s.x > pixel * 12.0) { seen = vec3(0.0); more = false; } }
  if (more) {
  vec2 sx = edges(mx) - s, sy = edges(my) - s, late = edges(end);
  float drawn = length(vec4(mx.xy - m.xy, my.xy - m.xy)), other = length(vec4(mx.zw - m.zw, my.zw - m.zw));
  /* On the spine of a thread the distance has no slope to measure; there the drawing out of the water itself says how thin it is. */
  vec2 len = max(sqrt(sx * sx + sy * sy), max(0.5 * vec2(drawn, mode.x > 0.5 && chain < 0.5 ? drawn : other), vec2(pixel * 0.35)));
  if (chain > 0.5) len.y = max(other * 0.7071, pixel * 0.35);      // this one was measured already
  vec2 px = -s / len - vec2(0.0, 0.6 * mode.x * (1.0 - chain)), soft = max(vec2(0.6), (blur + (1.0 - thin.z) * vec2(0.012, 0.004) * mode.x) / pixel);
  vec2 on = sharp > 0.5 ? swept(px, sweep > 0.5 ? -late / len : px, soft) : smoothstep(-soft, soft, px), deep = max(px * pixel, 0.0);
  float black = water, g = 0.0, close = 0.5, pinch = clamp(pixel / len.x, 0.0, 1.0), stretch = drawn / (e * 1.414);
  if (mode.x > 0.5) {
    /* How far the water was drawn out here: past a point threads are finer than the picture, and only their average is left. */
    float mixed = smoothstep(2.5, 7.0, stretch) * mode.z, fold = textureLod(grain, m.xy * 2.3, 0.0).x;
    float body = (3.4 + 1.6 * fold) * (deep.x / (deep.x + 0.006) + shell * 0.4);   // no spine in a letter: it would look engraved
    /* solid: the edge is mixed, not multiplied, or it would come out jagged; where fingers draw it out the letter thins first */
    float whole = mode.w * (1.0 - 0.7 * smoothstep(1.15, 2.2, stretch));
    float letter = mix(on.x * body * strong * sqrt(pinch), -log(max(1.0 - on.x, 1.2e-4)), whole);
    letter = mix(letter, 0.5 * (1.0 - smoothstep(-0.004, 0.004, s.x)), mixed * (1.0 - mode.w));
    if (chain > 0.5) {
      vec2 w = dim * 3.0, gx = origin(map, at + vec2(w.x, 0.0)).zw - origin(map, at - vec2(w.x, 0.0)).zw, gy = origin(map, at + vec2(0.0, w.y)).zw - origin(map, at - vec2(0.0, w.y)).zw, hx = end.zw - m.zw;
      vec2 q = spot(m.zw), r = spot(end.zw);
      float lod = max(log2(max(other * 0.7071, length(hx) * 0.5) / (stage.x * ${(2 * INK_ROUND).toFixed(2)}) * float(textureSize(still, 0).x)), 0.0);
      /* Drawn together, the same ink stands closer; where the strokes have drawn it off hardly any is left. */
      close = 1.0 - exp(-textureLod(still, q, 5.0).x);
      water = textureLod(still, 0.5 * (q + r), lod).x * pow(clamp(abs(gx.x * gy.y - gx.y * gy.x) / (36.0 * e * e), 0.05, 3.0), 1.7);
    } else water = textureLod(cloud, m.xy / (stage * 2.0) + 0.5, 0.0).y;
    /* The letters fill from where the cloud is densest, in drifts, not all at once. */
    float drift = mix(1.0 - close, textureLod(grain, m.xy * 0.9 + 0.3, 0.0).x, 0.4);
    g = clamp(mode.z * 2.2 - drift * 1.2, 0.0, 1.0);
    g = g * g * (3.0 - 2.0 * g);
    black = mix(water * strong, letter, g) * thin.z;
  }
  float red = -log(1.0 - 0.9999 * (1.0 - exp(-3.5 * (1.0 + shell) * on.y * (mode.x > 0.5 ? thin.w : 1.0))) * (mode.x > 0.5 ? max((1.0 - g) * (1.0 - g), on.x) : 1.0));
  vec2 side = (sy * 0.8 - sx * 0.6) / len * exp(-deep / 0.016) * on * (1.0 - mode.w);
  seen = vec3(black, red, mix(side.x * g * clamp((stretch - 1.08) * 2.0, 0.0, 1.0), side.y, on.y));
  }
  return seen;
}`;
/** What lies behind the front sheet, out of focus and so drawn coarser. x and w: how much light the veil and the far drops let through. */
const inkVeilFrag = `${inkSheet}
void main() {
  vec3 b = vec3(0.0), c = vec3(0.0);
  float back = 0.0, fade = clamp(1.0 - mode.z * 1.2, 0.0, 1.0);
  if (mode.x < 0.5) {
    vec4 m = origin(map2, uv);
    if (thin.x > 0.0) b.x = brew(m.xy, origin(map2, uv + vec2(dim.x, 0.0)).xy, origin(map2, uv + vec2(0.0, dim.y)).xy, m.xy, VEIL) * dense * thin.x * begun;
    if (thin.y > 0.0) back = textureLod(deep, uv, 0.0).x * dense * thin.y * begun;
    if (fog > 0.0) b.x += fog * textureLod(mist, spot(origin(map0, uv).xy), 0.0).x;
  } else if (chain > 0.5) {
    /* further back it follows a little later */
    vec2 w = dim * 3.0, gx = origin(map2, uv + vec2(w.x, 0.0)).zw - origin(map2, uv - vec2(w.x, 0.0)).zw, gy = origin(map2, uv + vec2(0.0, w.y)).zw - origin(map2, uv - vec2(0.0, w.y)).zw;
    vec2 v = textureLod(still, spot(origin(map2, uv).zw), 1.0).zw * vec2(thin.x, thin.y) * dense * fade * clamp(abs(gx.x * gy.y - gx.y * gy.x) / (36.0 * pixel * pixel * eye.z * eye.z), 0.03, 2.6);
    b.x = v.x; back = v.y;
  } else {
    if (thin.x > 0.0) b = sheet(map2, uv, dense * thin.x, 0.003, 0.35, 0.0);
    if (thin.y > 0.0) c = sheet(map3, uv, dense * thin.y, 0.007, 0.35, 0.0);
  }
  o = vec4(exp(-b.x - c.x), 1.0 - exp(-b.y - c.y * exp(-3.0 * b.x)), max(b.z, 0.0), exp(-back));
}`.replace('VEIL', '0.8');
/** All the black there is in the last moment, kept: the next drop falls into what the last one left. */
const inkMistFrag = `${inkSheet}
void main() {
  float b = sheet(map0, uv, dense, 0.0, 0.7, 1.0).x;
  if (thin.x > 0.0) b += sheet(map2, uv, dense * thin.x, 0.003, 0.35, 0.0).x;
  if (thin.y > 0.0) b += sheet(map3, uv, dense * thin.y, 0.007, 0.35, 0.0).x;
  o = vec4(b, 0.0, 0.0, 1.0);
}`;
const inkFrag = `${inkSheet}
uniform vec4 beads[2];         // the drops in the air: middle, radius, how far they fall while the shutter is open
uniform vec4 rings[2];         // where one went in, how long ago, how hard; and the surface: its height
uniform float line;
/* The surface seen from the side: rings run outwards and die down. */
float wave(float x) {
  float h = 0.0;
  for (int i = 0; i < 2; i++) {
    float d = abs(x - rings[i].x), a = rings[i].y, front = a * 0.85;
    h += rings[i].z * exp(-a * 2.6 - d * 1.5) * cos(d * 58.0 - a * 34.0) * (1.0 - smoothstep(front - 0.05, front + 0.05, d));
  }
  return h;
}
void main() {
  vec2 p = eye.xy + (uv * 2.0 - 1.0) * stage * eye.z;
  float e = pixel * eye.z, wet = step(-8.0, line), top = line + wave(p.x), over = (p.y - top) / e, air = clamp(over + 0.5, 0.0, 1.0) * wet;
  vec3 a = sheet(map0, uv, dense, 0.0, 0.7, 1.0);
  a.xy *= 1.0 - air;
  float shade = textureLod(dusk, uv + vec2(-0.012, 0.03), 0.0).x * (1.0 - air);
  vec4 light = vec4(ground * (1.0 - 0.2 * shade), 1.0) * (1.0 - bare) + vec4(0.0, 0.0, 0.0, 0.16 * shade * bare);
  /* the meniscus: a dark hair, and the light it takes from the water just below */
  float under = max(-over * e, 0.0), hair = wet * (0.42 * exp(-abs(over) * e / 0.0017) + 0.08 * exp(-under / 0.014) * (1.0 - air));
  light = mix(vec4(light.rgb * (1.0 - hair), light.a), light + vec4(0.0, 0.0, 0.0, hair * (1.0 - light.a)), bare);
  /* The second colour stays itself: seen through thin black it would turn brown, so behind black it is simply hidden. */
  vec4 back = textureLod(veils, uv, 0.0);
  back = mix(back, vec4(1.0, 0.0, 0.0, 1.0), air);
  light = mix(vec4(mix(ink, ground, 0.3 * (1.0 - bare)), 1.0), light, back.w);
  light = mix(vec4(ink + 0.035 * back.z, 1.0), light, back.x);
  light = mix(light, vec4(tint, 1.0), back.y * exp(-3.0 * a.x));
  light = mix(vec4(ink + 0.035 * max(a.z, 0.0), 1.0), light, exp(-a.x));
  light = mix(vec4(tint * (1.0 + 0.25 * a.z), 1.0), light, exp(-a.y));
  for (int i = 0; i < 2; i++) {
    /* A round drop on its way down: the part of the exposure it covers this pixel for. */
    vec2 q = p - beads[i].xy;
    float r = beads[i].z, smear = max(beads[i].w, e), h = sqrt(max(r * r - q.x * q.x, 0.0)), k = clamp((min(q.y + 0.5 * smear, h) - max(q.y - 0.5 * smear, -h)) / smear, 0.0, 1.0) * (wet > 0.5 ? air : 1.0) * step(1e-5, r);
    vec3 c = i == 0 ? ink : tint;
    vec2 w = (q - vec2(-0.32, 0.36) * r) / (vec2(0.2, 0.26) * r + vec2(0.0, 0.3 * smear) + 1e-5);
    light = mix(light, vec4(c + (0.5 - 0.3 * c) * exp(-dot(w, w) * 1.6) * 0.5, 1.0), k);
    /* its rings on the surface, seen from hardly above it */
    float t = rings[i].y;
    for (int j = 0; j < 2; j++) {
      float R = 0.5 * t - 0.09 * float(j), far = length(vec2(p.x - rings[i].x, (p.y - line - 0.004) * 9.0)), slope = max(length(vec2(p.x - rings[i].x, (p.y - line - 0.004) * 81.0)) / max(far, 1e-3), 1.0);
      float s = (far - R) / slope, u = step(0.0, R) * step(1e-4, rings[i].z) * exp(-s * s / (0.0011 * 0.0011 + 0.16 * e * e)) * 0.42 * exp(-t * 3.2) * wet;
      light = mix(vec4(light.rgb * (1.0 - u), light.a), light + vec4(0.0, 0.0, 0.0, u * (1.0 - light.a)), bare);
    }
  }
  if (seep > 0.5) {
    vec2 m = origin(touched, uv).xy, mx = origin(touched, uv + vec2(dim.x, 0.0)).xy, my = origin(touched, uv + vec2(0.0, dim.y)).xy;
    for (int i = 0; i < 6; i++) {
      float d = length(m - dabs[i].xy) - dabs[i].z, f = max(length(vec2(length(mx - dabs[i].xy) - dabs[i].z - d, length(my - dabs[i].xy) - dabs[i].z - d)), pixel * 0.35);
      float n = -d / f, h = max(n * pixel, 0.0), k = smoothstep(-0.6, 0.6, n) * (0.6 + 2.6 * h / (h + 0.008) + 30.0 * h) * sqrt(min(1.0, pixel / f)) * dabs[i].w * (1.0 - air);
      light = mix(vec4(tint, 1.0), light, exp(-k * 1.5));
    }
  }
  o = vec4((toSrgb(light.rgb / max(light.a, 1e-4)) + dither(gl_FragCoord.xy)) * light.a, light.a);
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

/* ============================================================================ pieces/ink/water */

/**
 * Water in a tank: incompressible flow on a grid, in vorticity form. The stream function comes from an exact solve
 * (sine transform one way, a tridiagonal system the other), so nothing leaks and one step is one solve.
 *
 * Ink is never smeared over the grid. The water carries a map instead: for every place, where the water that is there
 * now used to be. A shape looked up through that map keeps a hard edge however long it has been stirred.
 */

/** Sine transform of rows with n - 1 values between two zeros, two rows for the price of one. n = 2^a 3^b. */
class InkSine {
  readonly n: number;
  private m: number;
  private c: Float64Array;
  private s: Float64Array;
  private radix: number[] = [];
  private a: Float64Array;
  private b: Float64Array;
  private p: Float64Array;
  private q: Float64Array;
  constructor(n: number) {
    this.n = n;
    const m = this.m = 2 * n;
    this.c = new Float64Array(m);
    this.s = new Float64Array(m);
    for (let i = 0; i < m; i++) { this.c[i] = Math.cos((2 * Math.PI * i) / m); this.s[i] = -Math.sin((2 * Math.PI * i) / m); }
    let left = m;
    for (const r of [4, 3, 2]) while (left % r === 0) { this.radix.push(r); left /= r; }
    this.a = new Float64Array(m); this.b = new Float64Array(m); this.p = new Float64Array(m); this.q = new Float64Array(m);
  }
  /** Stockham: every pass writes in order, so nothing has to be unscrambled. */
  private fft() {
    const { m, c, s } = this;
    let x = this.a, y = this.b, u = this.p, v = this.q, done = 1;
    for (const r of this.radix) {
      const span = m / r, turn = m / (done * r);
      for (let k = 0; k < done; k++) {
        const t1 = k * turn, c1 = c[t1], s1 = s[t1];
        for (let j = k, o = k; j < span; j += done, o += done * r) {
          if (r === 4) {
            const c2 = c[2 * t1], s2 = s[2 * t1], c3 = c[3 * t1], s3 = s[3 * t1];
            const x0 = x[j], y0 = y[j], j1 = j + span, j2 = j1 + span, j3 = j2 + span;
            const x1 = x[j1] * c1 - y[j1] * s1, y1 = x[j1] * s1 + y[j1] * c1, x2 = x[j2] * c2 - y[j2] * s2, y2 = x[j2] * s2 + y[j2] * c2, x3 = x[j3] * c3 - y[j3] * s3, y3 = x[j3] * s3 + y[j3] * c3;
            const ar = x0 + x2, ai = y0 + y2, br = x0 - x2, bi = y0 - y2, cr = x1 + x3, ci = y1 + y3, dr = x1 - x3, di = y1 - y3;
            u[o] = ar + cr; v[o] = ai + ci; u[o + done] = br + di; v[o + done] = bi - dr; u[o + 2 * done] = ar - cr; v[o + 2 * done] = ai - ci; u[o + 3 * done] = br - di; v[o + 3 * done] = bi + dr;
          } else if (r === 3) {
            const c2 = c[2 * t1], s2 = s[2 * t1], x0 = x[j], y0 = y[j], j1 = j + span, j2 = j1 + span;
            const x1 = x[j1] * c1 - y[j1] * s1, y1 = x[j1] * s1 + y[j1] * c1, x2 = x[j2] * c2 - y[j2] * s2, y2 = x[j2] * s2 + y[j2] * c2;
            const sr = x1 + x2, si = y1 + y2, hr = x0 - 0.5 * sr, hi = y0 - 0.5 * si, dr = 0.8660254037844386 * (y1 - y2), di = 0.8660254037844386 * (x1 - x2);
            u[o] = x0 + sr; v[o] = y0 + si; u[o + done] = hr + dr; v[o + done] = hi - di; u[o + 2 * done] = hr - dr; v[o + 2 * done] = hi + di;
          } else {
            const j1 = j + span, xr = x[j1] * c1 - y[j1] * s1, xi = x[j1] * s1 + y[j1] * c1;
            u[o] = x[j] + xr; v[o] = y[j] + xi; u[o + done] = x[j] - xr; v[o + done] = y[j] - xi;
          }
        }
      }
      done *= r;
      let w = x; x = u; u = w;
      w = y; y = v; v = w;
    }
    return [x, y];
  }
  /** In place, unscaled, on d[at0 + i step] and d[at1 + i step], i = 1..n-1. Its own inverse up to 2 / n. */
  run(d: Float64Array, at0: number, at1: number, step: number) {
    const { n, m, a, b } = this;
    a[0] = b[0] = a[n] = b[n] = 0;
    for (let i = 1; i < n; i++) { const p = d[at0 + i * step], q = d[at1 + i * step]; a[i] = p; b[i] = q; a[m - i] = -p; b[m - i] = -q; }
    const [x, y] = this.fft();
    for (let i = 1; i < n; i++) { d[at0 + i * step] = -0.5 * y[i]; d[at1 + i * step] = 0.5 * x[i]; }
  }
}

const inkSizes = [24, 32, 36, 48, 54, 64, 72, 81, 96, 108, 128, 144, 162, 192];

/** The place of a grid in the world: x0, y0 is node 0, 0. y points up. */
interface InkGrid { nx: number; ny: number; cell: number; x0: number; y0: number }

/** A grid that covers a rectangle, and a little more where the transform wants a round number. */
function inkGrid(left: number, right: number, foot: number, head: number, cell: number): InkGrid {
  const want = (head - foot) / cell, n = inkSizes.find((s) => s >= want - 0.01) ?? 192, e = Math.max(cell, (head - foot) / n);
  const nx = Math.ceil((right - left) / e / 2) * 2 + 1, spare = (n * e - (head - foot)) / 2;
  return { nx, ny: n + 1, cell: e, x0: (left + right) / 2 - ((nx - 1) / 2) * e, y0: foot - spare };
}

/** Solves for a field with a given curvature and nothing at the walls. */
class InkSolver {
  private g: InkGrid;
  private sine: InkSine;
  private up: Float64Array;
  private low: Float64Array;
  private d: Float64Array;
  constructor(g: InkGrid) {
    this.g = g;
    const { nx, ny } = g, n = ny - 1;
    this.sine = new InkSine(n);
    this.d = new Float64Array(nx * ny);
    this.up = new Float64Array(nx * ny);
    this.low = new Float64Array(nx * ny);
    for (let k = 1; k < n; k++) {
      const mid = -2 - (2 - 2 * Math.cos((Math.PI * k) / n));
      let c = 0;
      for (let i = 1; i < nx - 1; i++) { const m = 1 / (mid - c); this.low[k * nx + i] = m; this.up[k * nx + i] = c = m; }
    }
  }
  /** out: laplacian(out) = rhs * scale. */
  run(rhs: Float32Array, scale: number, out: Float32Array) {
    const { nx, ny, cell } = this.g, { d, up, low, sine } = this, k2 = (scale * cell * cell * 2) / (ny - 1);
    for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) d[n] = rhs[n] * k2;
    for (let i = 1; i < nx - 1; i += 2) sine.run(d, i, Math.min(i + 1, nx - 2), nx);
    for (let j = 1; j < ny - 1; j++) {
      const o = j * nx;
      let p = 0;
      for (let i = 1; i < nx - 1; i++) d[o + i] = p = (d[o + i] - p) * low[o + i];
      for (let i = nx - 3; i > 0; i--) d[o + i] = p = d[o + i] - up[o + i] * p;
    }
    for (let i = 1; i < nx - 1; i += 2) sine.run(d, i, Math.min(i + 1, nx - 2), nx);
    for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) out[n] = d[n];
  }
}

/** Water, its spin, and maps it carries: pairs of numbers that say how far each place is from where it came. */
class InkWater {
  readonly g: InkGrid;
  readonly spin: Float32Array;
  readonly u: Float32Array;
  readonly v: Float32Array;
  readonly maps: Float32Array[] = [];
  private solver: InkSolver;
  private flow: Float32Array;
  private sheet: Float32Array;
  private to: Float32Array;
  private next: Float32Array;
  private fresh: Float32Array;
  constructor(g: InkGrid, solver = new InkSolver(g)) {
    this.g = g;
    this.solver = solver;
    const n = g.nx * g.ny;
    this.spin = new Float32Array(n);
    this.u = new Float32Array(n);
    this.v = new Float32Array(n);
    this.flow = new Float32Array(n);
    this.sheet = new Float32Array(n);
    this.to = new Float32Array(n * 2);
    this.next = new Float32Array(n * 2);
    this.fresh = new Float32Array(n);
  }
  /** Velocity from spin. `swell` is how fast the water spreads here, per second: ink that opens towards the lens. */
  solve(swell?: Float32Array) {
    const { nx, ny, cell } = this.g, { u, v, flow } = this, k = 0.5 / cell;
    this.solver.run(this.spin, -1, flow);
    for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) { u[n] = (flow[n + nx] - flow[n - nx]) * k; v[n] = (flow[n - 1] - flow[n + 1]) * k; }
    if (swell) {
      const s = this.sheet;
      this.solver.run(swell, 1, s);
      for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) { u[n] += (s[n + 1] - s[n - 1]) * k; v[n] += (s[n + nx] - s[n - nx]) * k; }
    }
    this.wall();
  }
  /** At the glass the water slides along. */
  private wall() {
    const { nx, ny } = this.g;
    for (const a of [this.u, this.v]) {
      for (let i = 0; i < nx; i++) { a[i] = a[i + nx]; a[(ny - 1) * nx + i] = a[(ny - 2) * nx + i]; }
      for (let j = 0; j < ny; j++) { a[j * nx] = a[j * nx + 1]; a[j * nx + nx - 1] = a[j * nx + nx - 2]; }
    }
  }
  /** Carry spin and maps along for dt seconds. A drift (px, py) per second is added everywhere. */
  carry(dt: number, px = 0, py = 0) {
    const { nx, ny, cell } = this.g, { u, v, to } = this, k = dt / cell, top = nx - 1.001, high = ny - 1.001;
    for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) {
      let x = i - 0.5 * k * (u[n] + px), y = j - 0.5 * k * (v[n] + py);
      x = x < 0 ? 0 : x > top ? top : x; y = y < 0 ? 0 : y > high ? high : y;
      const a = x | 0, b = y | 0, s = x - a, t = y - b, m = b * nx + a, w0 = (1 - s) * (1 - t), w1 = s * (1 - t), w2 = (1 - s) * t, w3 = s * t;
      to[n * 2] = i - k * (u[m] * w0 + u[m + 1] * w1 + u[m + nx] * w2 + u[m + nx + 1] * w3 + px);
      to[n * 2 + 1] = j - k * (v[m] * w0 + v[m + 1] * w1 + v[m + nx] * w2 + v[m + nx + 1] * w3 + py);
    }
    this.pull(this.spin, this.maps[0]);
    if (this.maps[1]) this.pull(null, this.maps[1]);
  }
  /** Look the fields up where the water came from, with a cubic, so that fine curls survive hundreds of steps. */
  private pull(spin: Float32Array | null, map: Float32Array) {
    const { nx, ny, cell } = this.g, { to, next, fresh } = this, f = spin ?? fresh;
    for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) {
      const X = to[n * 2], Y = to[n * 2 + 1], x = X < 0 ? 0 : X > nx - 1.001 ? nx - 1.001 : X, y = Y < 0 ? 0 : Y > ny - 1.001 ? ny - 1.001 : Y;
      const a = x | 0, b = y | 0, s = x - a, t = y - b, o = 2 * n;
      let dx: number, dy: number;
      if (a > 0 && b > 0 && a < nx - 2 && b < ny - 2) {
        const s2 = s * s, s3 = s2 * s, t2 = t * t, t3 = t2 * t;
        const p0 = -0.5 * s3 + s2 - 0.5 * s, p1 = 1.5 * s3 - 2.5 * s2 + 1, p2 = -1.5 * s3 + 2 * s2 + 0.5 * s, p3 = 0.5 * s3 - 0.5 * s2;
        const q0 = -0.5 * t3 + t2 - 0.5 * t, q1 = 1.5 * t3 - 2.5 * t2 + 1, q2 = -1.5 * t3 + 2 * t2 + 0.5 * t, q3 = 0.5 * t3 - 0.5 * t2;
        const m1 = b * nx + a, m0 = m1 - nx, m2 = m1 + nx, m3 = m2 + nx, i0 = 2 * m0, i1 = 2 * m1, i2 = 2 * m2, i3 = 2 * m3;
        if (spin) fresh[n] = q0 * (p0 * f[m0 - 1] + p1 * f[m0] + p2 * f[m0 + 1] + p3 * f[m0 + 2]) + q1 * (p0 * f[m1 - 1] + p1 * f[m1] + p2 * f[m1 + 1] + p3 * f[m1 + 2])
          + q2 * (p0 * f[m2 - 1] + p1 * f[m2] + p2 * f[m2 + 1] + p3 * f[m2 + 2]) + q3 * (p0 * f[m3 - 1] + p1 * f[m3] + p2 * f[m3 + 1] + p3 * f[m3 + 2]);
        dx = q0 * (p0 * map[i0 - 2] + p1 * map[i0] + p2 * map[i0 + 2] + p3 * map[i0 + 4]) + q1 * (p0 * map[i1 - 2] + p1 * map[i1] + p2 * map[i1 + 2] + p3 * map[i1 + 4])
          + q2 * (p0 * map[i2 - 2] + p1 * map[i2] + p2 * map[i2 + 2] + p3 * map[i2 + 4]) + q3 * (p0 * map[i3 - 2] + p1 * map[i3] + p2 * map[i3 + 2] + p3 * map[i3 + 4]);
        dy = q0 * (p0 * map[i0 - 1] + p1 * map[i0 + 1] + p2 * map[i0 + 3] + p3 * map[i0 + 5]) + q1 * (p0 * map[i1 - 1] + p1 * map[i1 + 1] + p2 * map[i1 + 3] + p3 * map[i1 + 5])
          + q2 * (p0 * map[i2 - 1] + p1 * map[i2 + 1] + p2 * map[i2 + 3] + p3 * map[i2 + 5]) + q3 * (p0 * map[i3 - 1] + p1 * map[i3 + 1] + p2 * map[i3 + 3] + p3 * map[i3 + 5]);
      } else {
        const m = b * nx + a, k = 2 * m, w0 = (1 - s) * (1 - t), w1 = s * (1 - t), w2 = (1 - s) * t, w3 = s * t, up = 2 * nx;
        if (spin) fresh[n] = f[m] * w0 + f[m + 1] * w1 + f[m + nx] * w2 + f[m + nx + 1] * w3;
        dx = map[k] * w0 + map[k + 2] * w1 + map[k + up] * w2 + map[k + up + 2] * w3;
        dy = map[k + 1] * w0 + map[k + 3] * w1 + map[k + up + 1] * w2 + map[k + up + 3] * w3;
      }
      next[o] = dx + (X - i) * cell;
      next[o + 1] = dy + (Y - j) * cell;
    }
    map.set(next);
    if (spin) spin.set(fresh);
  }
}

/* ============================================================================ pieces/ink/films */

/** One run of the water, kept: the maps at moments that lie closer together where it moves fast. */
interface InkFilm {
  g: InkGrid;
  times: number[];
  /** For each moment, one or two maps. A map that did not exist yet is missing. */
  maps: Int16Array[][];
}
/** One step of 16 bits, in units. */
const INK_STEP = 1 / 12000;
/** A film's map at any moment, for the graphics card. Before the map began: where everything is. */
function inkLook(film: InkFilm, s: number, which: number, out: Float32Array) {
  const { times } = film;
  let lo = 0, hi = times.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (times[m] <= s) lo = m; else hi = m; }
  const k = clamp((s - times[lo]) / (times[hi] - times[lo] || 1)), a = film.maps[lo][which], b = film.maps[hi][which];
  if (!b) { out.fill(0); return; }
  const p = (1 - k) * INK_STEP, q = k * INK_STEP;
  if (a) for (let i = 0; i < out.length; i++) out[i] = a[i] * p + b[i] * q;
  else for (let i = 0; i < out.length; i++) out[i] = b[i] * INK_STEP;
}

/** A drop and the thread it hangs from: lower end, radius, length upwards. The first map of a film knows them at its start. */
type InkBlob = [x: number, y: number, r: number, long: number];
interface InkPlan {
  word: InkWord;
  /** Height of the surface. */
  line: number;
  /** The black drop with its followers, and others that fall further back, each at the first moment of its film. */
  drops: InkBlob[];
  distant: InkBlob[];
  /** The other drop, and the moment it comes in. */
  second: InkBlob;
  enter: number;
  /** Lengths of the films. */
  bloom: number;
  deep: number;
  form: number;
  loose: number;
}
interface InkTuning { word: InkWord; heavy: number; roll: number; fine: number; drop: number; current: number; seed: number }
/** The drop opening; the ones behind it; the word coming apart into a cloud, shown backwards, with a second map that leads on to the cloud; the word raining out. */
type InkReel = 'bloom' | 'deep' | 'form' | 'loose';
interface InkTank {
  plan: InkPlan;
  films: Record<InkReel, InkFilm>;
  /** What is left to work out for each. Whoever asks decides how long to work at a time, and in which order. */
  work: Record<InkReel, Generator<void, void> | null>;
}
/** One step of the work on a film. False when there is nothing left to do. */
function inkWork(tank: InkTank, name: InkReel) {
  if (tank.work[name]?.next().done) tank.work[name] = null;
  return !!tank.work[name];
}

/** How much thinner the ink of a drop is after so long: it has spread that much. */
const inkWide = (s: number, k = INK_OPEN) => { const q = Math.min(s, 1.1); return Math.exp(-0.5 * k * (q - (q * q) / 2.2)); };
/** How fast a drop opens at first, per second; it stops after 1.1. */
const INK_OPEN = 4.4;

const inkBlob = (x: number, y: number, blobs: readonly InkBlob[]) => {
  let near = 9;
  for (let i = 0; i < blobs.length; i++) {
    const b = blobs[i], p = x - b[0], q = y - b[1], k = q < 0 ? q : q > b[3] ? q - b[3] : 0, d = Math.sqrt(p * p + k * k) - b[2];
    if (d < near) near = d;
  }
  return near;
};
const inkSoft = (d: number, e: number) => { const k = clamp(0.5 - d / (2 * e)); return k * k * (3 - 2 * k); };

/** Eddies of about one size, as spin: a stream function made of a few waves, seeded. */
function inkEddies(g: InkGrid, size: number, seed: number, out: Float32Array, force: number) {
  const rnd = stream(seed), waves = Array.from({ length: 14 }, () => { const a = rnd() * 6.2832, k = (6.2832 / size) * (0.7 + 0.7 * rnd()); return [Math.cos(a) * k, Math.sin(a) * k, rnd() * 6.2832]; });
  for (let j = 0, n = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++, n++) {
    const x = g.x0 + i * g.cell, y = g.y0 + j * g.cell;
    let s = 0;
    for (const [a, b, c] of waves) s += Math.cos(a * x + b * y + c);
    out[n] += (force * s) / 2.65;
  }
}

/** Small unrest along the undersides (or the upper sides) of a shape: where heavy hangs over light it grows into fingers. */
function inkUnrest(g: InkGrid, shape: Float32Array, size: number, seed: number, out: Float32Array, force: number, side: 1 | -1) {
  const { nx, ny } = g, seedling = new Float32Array(out.length);
  inkEddies(g, size, seed, seedling, force);
  for (let j = 2; j < ny - 2; j++) for (let i = 2, n = j * nx + 2; i < nx - 2; i++, n++) {
    const edge = clamp((shape[n + nx * 2] - shape[n - nx * 2]) * side), flat = Math.abs(shape[n + 2] - shape[n - 2]);
    out[n] += seedling[n] * edge * clamp(1 - flat);
  }
}

/** Sets up the films. They do not need each other, so any of them can be asked for first. */
function inkTank(o: InkTuning): InkTank {
  const { word } = o, { wide, tall } = word, W = wide / 2, H = tall / 2, cell = 0.0116;
  const pack = (m: Float32Array) => { const a = new Int16Array(m.length), k = 1 / INK_STEP; for (let i = 0; i < m.length; i++) { const v = m[i] * k; a[i] = v > 32767 ? 32767 : v < -32767 ? -32767 : v; } return a; };
  /** One film: forces push, the water answers, a picture is kept after every step. */
  function* run(name: InkReel, g: InkGrid, water: InkWater, length: number, steps: number, force: (s: number, dt: number) => { swell?: Float32Array; add?: (u: Float32Array, v: Float32Array) => void; px?: number; py?: number }, watch?: (dt: number) => void): Generator<void, InkFilm> {
    const film = tank.films[name] = { g, times: [0], maps: [water.maps.map(pack)] }, even = length / steps;
    let s = 0, dt = even;
    while (s < length - 1e-6) {
      const f = force(s, dt), px = f.px ?? 0, py = f.py ?? 0;
      water.solve(f.swell);
      f.add?.(water.u, water.v);
      let fast = 0;
      for (let n = 0; n < water.u.length; n += 3) fast = Math.max(fast, Math.abs(water.u[n] + px) + Math.abs(water.v[n] + py));
      dt = Math.min(length - s, clamp((4.5 * g.cell) / (fast + 1e-6), even * 0.7, even * 1.5));
      watch?.(dt);
      water.carry(dt, px, py);
      s += dt;
      film.times.push(s);
      film.maps.push(water.maps.map(pack));
      yield;
    }
    return film;
  }
  /** Weight of the ink, as spin: heavy water beside light water starts to turn. */
  const sink = (g: InkGrid, spin: Float32Array, load: Float32Array, k: number) => {
    const { nx, ny } = g, q = (-k * 0.5) / g.cell;
    for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) spin[n] += (load[n + 1] - load[n - 1]) * q;
  };
  const calm = (spin: Float32Array, k: number) => { const q = Math.exp(-k); for (let n = 0; n < spin.length; n++) spin[n] *= q; };
  /** How much of a grid's cells a set of drops fills, seen through a map. */
  const soak = (g: InkGrid, m: Float32Array, blobs: readonly InkBlob[], out: Float32Array) => {
    for (let j = 0, n = 0; j < g.ny; j++) for (let i = 0; i < g.nx; i++, n++) out[n] = inkSoft(inkBlob(g.x0 + i * g.cell + m[2 * n], g.y0 + j * g.cell + m[2 * n + 1], blobs), g.cell * 1.5);
  };

  const fall = clamp(tall / 0.95, 1, 1.9);         // a tall stage is a deep tank
  const line = H - 0.05, room = clamp(wide / 1.1, 0.85, 1), r = 0.088 * o.drop * room, cx = -0.02 * W, plan: InkPlan = {
    word, line, drops: [[cx, line + r * 1.1, r, 0], [cx + r * 0.45, line + r * 1.6, r * 0.3, 0.6], [cx - r * 0.7, line + r * 2.4, r * 0.4, 0], [cx + r * 1.7, line + r * 2.5, r * 0.46, 0]],
    distant: [[-0.62 * W, line + 0.05, 0.05, 0], [0.56 * W, line + 0.09, 0.062, 0], [-0.6 * W, line + 0.1, 0.016, 0.4], [0.57 * W, line + 0.12, 0.018, 0.4]],
    second: [mix(0.02, -0.24, clamp((wide - 1) / 0.3)) * W, line + 0.065, 0.06 * o.drop, 0], enter: 0.8, bloom: 1.3, deep: 1.3, form: 0.8, loose: 2.4,
  };
  const at0 = (g: InkGrid): InkFilm => ({ g, times: [0], maps: [[]] });

  /* ---- the drop ---- */
  const g = inkGrid(-W - 0.085, W + 0.085, -H - 0.085, line + r * 3.6, 0.0142);
  function* bloom(): Generator<void, void> {
    const N = g.nx * g.ny, water = new InkWater(g), load = new Float32Array(N), swell = new Float32Array(N), red = new Float32Array(N);
    water.maps.push(new Float32Array(N * 2));
    inkEddies(g, 0.3, o.seed * 7 + 1, water.spin, 2.4 * o.roll);
    soak(g, water.maps[0], plan.drops, load);
    sink(g, water.spin, load, 2.6 * fall);
    yield* run('bloom', g, water, plan.bloom, 50, (s, dt) => {
      const open = INK_OPEN * clamp(1 - s / 1.1);
      soak(g, water.maps[0], plan.drops, load);
      for (let n = 0; n < N; n++) swell[n] = load[n] * open;
      if (s >= plan.enter && water.maps.length < 2) {
        water.maps.push(new Float32Array(N * 2));
        soak(g, water.maps[1], [plan.second], red);
        sink(g, water.spin, red, 3 * fall);
        /* and it comes in with a twist, or it would roll up into a pair of eyes */
        for (let n = 0; n < N; n++) water.spin[n] -= red[n] * 26;
      }
      if (water.maps[1]) {
        soak(g, water.maps[1], [plan.second], red);
        for (let n = 0; n < N; n++) { const k = red[n]; load[n] = Math.max(load[n] * (1 - k), k * 0.6); swell[n] = Math.max(swell[n] * (1 - k), k * 2.6); }
      }
      sink(g, water.spin, load, 3.2 * fall * o.heavy * dt);
      calm(water.spin, dt * (0.5 + 1.2 * clamp((s - 0.5) / 0.4)));
      return { swell, py: -0.45 * Math.max(0, tall - 0.95) };
    });
  }

  /* ---- drops further back: out of focus, so a coarse grid is enough ---- */
  const d = inkGrid(-W - 0.1, W + 0.1, -H - 0.1, line + 0.3, 0.0205);
  function* deep(): Generator<void, void> {
    const N = d.nx * d.ny, water = new InkWater(d), load = new Float32Array(N), swell = new Float32Array(N);
    water.maps.push(new Float32Array(N * 2));
    inkEddies(d, 0.24, o.seed * 11 + 3, water.spin, 1.6 * o.roll);
    soak(d, water.maps[0], plan.distant, load);
    sink(d, water.spin, load, 2 * fall);
    yield* run('deep', d, water, plan.deep, 30, (s, dt) => {
      soak(d, water.maps[0], plan.distant, load);
      for (let n = 0; n < N; n++) swell[n] = load[n] * INK_OPEN * 0.85 * clamp(1 - s / 1.1);
      sink(d, water.spin, load, 3.6 * fall * o.heavy * dt);
      calm(water.spin, dt * 0.6);
      return { swell };
    });
  }

  /* ---- the letters as the grid sees them ---- */
  const G = inkGrid(-W - 0.08, W + 0.08, -H - 0.08, H + 0.08, cell), M = G.nx * G.ny, solver = new InkSolver(G);
  const rest = new Float32Array(M), print = new Float32Array(M);
  for (let j = 0, n = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++, n++) {
    const a = Math.floor(((G.x0 + i * G.cell + W) / wide) * word.w), b = Math.floor(((G.y0 + j * G.cell + H) / tall) * word.h);
    print[n] = a < 0 || b < 0 || a >= word.w || b >= word.h ? 0.3 : word.sd[b * word.w + a];
  }
  /** How much of each cell is ink, seen through a map. */
  const weigh = (m: Float32Array, out: Float32Array) => {
    const { nx, ny, cell: e } = G, top = nx - 1.001, high = ny - 1.001;
    for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) {
      let x = i + m[2 * n] / e, y = j + m[2 * n + 1] / e;
      x = x < 0 ? 0 : x > top ? top : x; y = y < 0 ? 0 : y > high ? high : y;
      const a = x | 0, b = y | 0, p = x - a, q = y - b, k = b * nx + a;
      out[n] = inkSoft((print[k] * (1 - p) + print[k + 1] * p) * (1 - q) + (print[k + nx] * (1 - p) + print[k + nx + 1] * p) * q, e * 1.2);
    }
  };
  weigh(new Float32Array(M * 2), rest);

  /* ---- the word, towards the cloud ---- */
  function* form(): Generator<void, void> {
    /* The cloud has to be known first: how much ink stands where. */
    while (inkWork(tank, 'bloom') || inkWork(tank, 'deep')) yield;
    const cloud = new Float32Array(M), blur = (a: Float32Array, times: number) => {
      const b = new Float32Array(M), { nx, ny } = G;
      for (let k = 0; k < times; k++) for (const [from, to, step] of [[a, b, 1], [b, a, nx]] as const) for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) to[n] = (from[n - step] + 2 * from[n] + from[n + step]) / 4;
    };
    const { bloom, deep } = tank.films;
    for (const [film, blobs, k] of [[bloom, plan.drops, 1], [deep, plan.distant, 0.8]] as const) {
      const q = film.g, m = film.maps[film.maps.length - 1][0];
      for (let j = 0, n = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++, n++) {
        const x = G.x0 + i * G.cell, y = G.y0 + j * G.cell, c = clamp(Math.round((y - q.y0) / q.cell), 0, q.ny - 1) * q.nx + clamp(Math.round((x - q.x0) / q.cell), 0, q.nx - 1);
        if (y < line) cloud[n] = Math.max(cloud[n], k * inkSoft(inkBlob(x + m[2 * c] * INK_STEP, y + m[2 * c + 1] * INK_STEP, blobs), 0.03));
      }
    }
    yield;
    /* Then the shortest way from the one to the other: ink runs from where there is too much of it to where there is too little. */
    const full = rest.slice(), pile = new Float32Array(M), way = new Float32Array(M), { nx, ny } = G;
    blur(full, 1); blur(cloud, 4); yield; blur(cloud, 4);
    let a = 0, b = 0;
    for (let n = 0; n < M; n++) { a += full[n]; b += cloud[n]; }
    for (let n = 0; n < M; n++) { cloud[n] *= a / (b + 1); pile[n] = full[n] - cloud[n]; }
    yield;
    solver.run(pile, 1, way);
    const stir = new Float32Array(M), letters = new Float32Array(M), weight = new Float32Array(M), back = new InkWater(G, solver);
    back.maps.push(new Float32Array(M * 2));
    inkEddies(G, 0.42, o.seed * 13 + 5, stir, 15 * o.roll);
    for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) stir[n] *= clamp((Math.min(i, nx - 1 - i, j, ny - 1 - j) * G.cell - 0.04) / 0.22);
    yield;
    const flows: { dt: number; u: Float32Array; v: Float32Array }[] = [];
    const film = yield* run('form', G, back, plan.form, 24, (s, dt) => {
      weigh(back.maps[0], letters);
      const free = clamp((s - 0.15) / 0.4), k = dt * clamp((s - 0.08) / 0.2) * clamp(1 - s / (plan.form * 0.8));
      for (let n = 0; n < M; n++) weight[n] = letters[n] - rest[n] * (1 - free);
      sink(G, back.spin, weight, -3 * dt * clamp(1 - s / plan.form));
      for (let n = 0; n < M; n++) back.spin[n] += stir[n] * k;
      calm(back.spin, dt * 4 * clamp((s - plan.form * 0.6) / (plan.form * 0.4)));
      const long = plan.form - 0.14, done = clamp((s - 0.14) / long), rate = s < 0.14 ? 0 : (6 * done * (1 - done)) / long, part = done * done * (3 - 2 * done), e = rate / (2 * G.cell);
      return { add: (u, v) => {
        for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) {
          const q = e / (full[n] * (1 - part) + cloud[n] * part + 0.09);
          u[n] += (way[n + 1] - way[n - 1]) * q;
          v[n] += (way[n + nx] - way[n - nx]) * q;
        }
      } };
    }, (dt) => { flows.push({ dt, u: back.u.slice(), v: back.v.slice() }); });
    /* The same water once more, from the cloud to the word: where each place will be when the cloud is whole. */
    const fore = new InkWater(G, solver);
    fore.maps.push(new Float32Array(M * 2));
    film.maps[film.maps.length - 1].push(pack(fore.maps[0]));
    for (let i = flows.length - 1; i >= 0; i--) {
      for (let n = 0; n < M; n++) { fore.u[n] = -flows[i].u[n]; fore.v[n] = -flows[i].v[n]; }
      fore.carry(flows[i].dt);
      film.maps[i].push(pack(fore.maps[0]));
      yield;
    }
  }

  /* ---- the word, raining out ---- */
  function* loose(): Generator<void, void> {
    const letters = new Float32Array(M), weight = new Float32Array(M), rain = new InkWater(G, solver);
    rain.maps.push(new Float32Array(M * 2));
    const thin = clamp(word.stroke / 0.05, 0.3, 1);  // fine strokes would be gone before they were read
    let low = 0;
    while (low < M - 1 && rest[low] < 0.5) low++;
    const foot = G.y0 + Math.floor(low / G.nx) * G.cell;
    /** At first it only drips from its foot: an edge further up that lets go would close a counter while the word is still being read. */
    const above = new Float32Array(G.ny);
    for (let j = 0; j < G.ny; j++) above[j] = clamp((G.y0 + j * G.cell - foot - 0.035) / 0.06);
    inkUnrest(G, rest, mix(0.045, 0.13, o.fine), o.seed * 5 + 2, rain.spin, 9 * thin, 1);
    for (let j = 0, n = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++, n++) rain.spin[n] *= 1 - above[j];
    yield* run('loose', G, rain, plan.loose, 54, (s, dt) => {
      weigh(rain.maps[0], letters);
      /* Held up, the word weighs nothing; only what has left its shape does. */
      const free = clamp((s - 0.7) / 0.35), wake = clamp((s - 0.6) / 0.25);
      for (let j = 0, n = 0; j < G.ny; j++) { const k = mix(1 - above[j], 1, wake); for (let i = 0; i < G.nx; i++, n++) weight[n] = (letters[n] - rest[n] * (1 - free)) * k; }
      sink(G, rain.spin, weight, 2.6 * o.heavy * dt * mix(thin, 1, clamp((s - 0.6) / 0.4)) * (1 - 0.85 * clamp((s - 1.1) / 0.4)));
      calm(rain.spin, dt * 1.6 * clamp((s - 1.2) / 0.6));
      const c = clamp((s - 0.95) / 0.5) * clamp((plan.loose + 0.05 - s) / 0.8);
      return { px: o.current * 0.6 * c };
    });
  }
  const tank: InkTank = { plan, films: { bloom: at0(g), deep: at0(d), form: at0(G), loose: at0(G) }, work: { bloom: bloom(), deep: deep(), form: form(), loose: loose() } };
  for (const name of ['bloom', 'deep', 'form', 'loose'] as const) inkWork(tank, name);
  return tank;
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

/* ============================================================================= pieces/ink/word */

/** The word as a shape in the tank, in units in which every stage has the same area. */
interface InkWord {
  /** Stage in units; 0, 0 is its middle, y points up. */
  wide: number;
  tall: number;
  /** Signed distance to the letters, negative inside, in units. Row 0 is the foot of the stage. */
  w: number;
  h: number;
  sd: Float32Array;
  /** Half the width of a usual stroke. */
  stroke: number;
  glyphs: number;
}

/** Ways of breaking a text into lines. On a tall stage a single word may be stacked. */
function inkBreaks(said: string, tall: boolean): string[][] {
  const given = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (given.length !== 1) return [given];
  const dense = isCjk(given[0].replace(/\s/g, '')[0]) || !/\s/.test(given[0]);
  const free = dense && ([...given[0]].some(isCjk) || tall);
  const parts = free ? graphemes(given[0]).filter((c) => c.trim()) : given[0].split(/\s+/);
  const out: string[][] = [], glue = free ? '' : ' ';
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

function inkWord(width: number, height: number, text: string, font: string): InkWord {
  const tall = Math.sqrt((1.6 * height) / width), wide = 1.6 / tall, px = 100;
  const pen = measurer(font, px), said = text.trim();
  const boxW = wide * 0.9, boxH = tall * (tall > wide ? 0.74 : 0.7);
  type Row = { line: string; left: number; right: number; up: number; down: number };
  let best: { size: number; rows: Row[]; high: number; gap: number } | null = null;
  for (const lines of said ? inkBreaks(said, tall > wide * 1.05) : []) {
    const rows = lines.map((line) => {
      const m = pen.measureText(line);
      return { line, left: m.actualBoundingBoxLeft, right: m.actualBoundingBoxRight, up: m.actualBoundingBoxAscent, down: m.actualBoundingBoxDescent };
    });
    const gap = rows.length > 1 ? 13 : 0, w = Math.max(1, ...rows.map((r) => r.left + r.right));
    const high = Math.max(1, rows.reduce((s, r) => s + r.up + r.down, 0) + gap * (rows.length - 1)), size = Math.min(boxW / w, boxH / high);
    /* A Latin word is only broken when it would be tiny in one piece. */
    const torn = rows.length > 1 && !/\s/.test(said) && ![...said].some(isCjk) ? 2.15 : 1.04;
    if (!best || size > best.size * (best.rows.length > 1 ? 1.04 : torn)) best = { size, rows, high, gap };
  }
  const long = Math.min(1280, Math.max(1080, Math.round(Math.max(width, height) * 1.25)));
  const w = wide >= tall ? long : Math.round((long * wide) / tall), h = wide >= tall ? Math.round((long * tall) / wide) : long, k = w / wide;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const mid = tall * 0.015;                        // a little high: the fingers want room below
  if (best) {
    const s = best.size * k, head = h / 2 - mid * k - (best.high * s) / 2;
    ctx.font = fontAt(font, px * s);
    ctx.textBaseline = 'alphabetic';
    let y = head;
    for (const r of best.rows) {
      ctx.fillText(r.line, w / 2 - ((r.right - r.left) * s) / 2, y + r.up * s);
      y += (r.up + r.down + best.gap) * s;
    }
  } else {
    /* nothing written: a ring */
    const r = Math.min(boxW, boxH) / 2;
    ctx.lineWidth = r * 0.42 * k;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2 - mid * k, r * 0.79 * k, 0, 7);
    ctx.stroke();
  }
  const rgba = ctx.getImageData(0, 0, w, h).data, data = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[(h - 1 - y) * w + x] = rgba[(y * w + x) * 4 + 3];
  const sd = distanceField({ data, width: w, height: h });
  /* The distance is told from pixels and keeps their steps; drawn out by the water they would show as a comb. Hairlines keep their weight. */
  const own = sd.slice();
  for (const [step, row, run] of [[1, w, h], [w, 1, w]]) for (let b = 0; b < run; b++) for (let pass = 0; pass < 2; pass++) {
    let n = b * row, before = sd[n];
    for (let i = step === 1 ? w : h; i > 1; i--, n += step) { const here = sd[n]; sd[n] = (before + 2 * here + sd[n + step]) / 4; before = here; }
  }
  for (let i = 0; i < sd.length; i++) sd[i] = Math.max(own[i] - 0.2, Math.min(own[i] + 0.12, sd[i]));
  for (let i = 0; i < sd.length; i++) sd[i] = Math.max(-0.3, Math.min(0.3, sd[i] / k));
  /* In a stroke of half width s the mean depth is s / 2. */
  let deep = 0, inside = 0;
  for (let i = 0; i < sd.length; i += 7) if (sd[i] < 0) { deep -= sd[i]; inside++; }
  return { wide, tall, w, h, sd, stroke: inside ? (2 * deep) / inside : 0.05, glyphs: Math.max(1, graphemes(said.replace(/\s/g, '')).length) };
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

/* ============================================================================= pieces/ink/hand */

/** Ink a finger lets go of: where, in the water as it was before the hand, how big, and when. */
interface InkDab { x: number; y: number; r: number; born: number }
interface InkStirred {
  spin: Float32Array;
  map: Float32Array;
  dabs: InkDab[];
  x: number;
  y: number;
  /** Speed of the water where the hand is. */
  u: number;
  v: number;
  on: boolean;
  /** Seconds since the hand last did anything. */
  quiet: number;
}
const INK_DT = 1 / 60;
const INK_DABS = 6;
/** How much of a dab is left at an age. */
const inkLeft = (age: number) => clamp(age / 0.12) * clamp((2.3 - age) / 1.4);

/**
 * The hand in the water. It pushes a second body of water that lies over the film: the film goes on underneath,
 * seen through whatever the hand has displaced, and when the water has calmed down the displacement runs back.
 */
function inkHand(wide: number, tall: number, input: InputTrack, spot: (x: number, y: number, t: number) => [number, number]) {
  const g: InkGrid = inkGrid(-wide / 2 - 0.05, wide / 2 + 0.05, -tall / 2 - 0.05, tall / 2 + 0.05, 0.0135);
  const water = new InkWater(g), N = g.nx * g.ny, blot = new Float32Array(N);
  water.maps.push(new Float32Array(N * 2));
  const { nx, ny, cell, x0, y0 } = g, reach = 0.075;
  const near = (x: number, y: number) => { const i = clamp(Math.round((x - x0) / cell), 1, nx - 2), j = clamp(Math.round((y - y0) / cell), 1, ny - 2); return j * nx + i; };
  /** A push on a round patch of water, as spin. */
  const push = (x: number, y: number, r: number, fx: number, fy: number) => {
    const i0 = Math.max(1, Math.floor((x - 3 * r - x0) / cell)), i1 = Math.min(nx - 2, Math.ceil((x + 3 * r - x0) / cell)), j0 = Math.max(1, Math.floor((y - 3 * r - y0) / cell)), j1 = Math.min(ny - 2, Math.ceil((y + 3 * r - y0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const a = (x0 + i * cell - x) / r, b = (y0 + j * cell - y) / r, m = Math.exp(-a * a - b * b) * (2 / r);
      water.spin[j * nx + i] += (b * fx - a * fy) * m;
    }
  };
  const sim = new Sim<InkStirred>({
    dt: INK_DT,
    every: 30,
    init: () => ({ spin: new Float32Array(N), map: new Float32Array(N * 2), dabs: [], x: 0, y: 0, u: 0, v: 0, on: false, quiet: 9 }),
    clone: (s) => ({ ...s, spin: s.spin.slice(), map: s.map.slice(), dabs: s.dabs.slice() }),
    advance(s, t) {
      const touch = input.at(t + INK_DT), [x, y] = spot(touch.x, touch.y, t);
      if (!touch.down && !s.on && s.quiet > 6) return;
      const { u, v } = water, map = water.maps[0];
      water.spin.set(s.spin);
      map.set(s.map);
      s.quiet += INK_DT;
      if (touch.down) {
        if (!s.on) {
          const n = near(x, y);
          s.dabs = [...s.dabs.filter((d) => t - d.born < 3.1), { x: x + map[2 * n], y: y + map[2 * n + 1], r: 0.036, born: t }].slice(-INK_DABS);
          push(x, y, 0.045, 0, -0.55);
          s.quiet = 0;
        } else {
          const vx = clamp((x - s.x) / INK_DT, -6, 6), vy = clamp((y - s.y) / INK_DT, -6, 6);
          if (vx * vx + vy * vy > 1e-4) {
            push(s.x, s.y, reach, (vx - s.u) * 0.3, (vy - s.v) * 0.3);
            s.quiet = 0;
          }
        }
      }
      s.on = touch.down;
      s.x = x;
      s.y = y;
      /* its own ink is heavy too */
      blot.fill(0);
      let any = false;
      for (const d of s.dabs) {
        const age = t - d.born;
        if (age > 1.3) continue;
        any = true;
        const r2 = d.r * d.r;
        for (let j = 0, n = 0; j < ny; j++) for (let i = 0; i < nx; i++, n++) {
          const a = x0 + i * cell + map[2 * n] - d.x, b = y0 + j * cell + map[2 * n + 1] - d.y, q = a * a + b * b;
          if (q < r2 * 1.4) blot[n] += Math.min(1, 1.4 - q / r2);
        }
      }
      if (any) for (let j = 1; j < ny - 1; j++) for (let i = 1, n = j * nx + 1; i < nx - 1; i++, n++) water.spin[n] -= ((blot[n + 1] - blot[n - 1]) / (2 * cell)) * 1.6 * INK_DT;
      water.solve();
      const under = near(x, y);
      s.u = u[under];
      s.v = v[under];
      water.carry(INK_DT);
      /* the way back: quiet first, then all of it at once */
      const home = clamp((s.quiet - 0.3) / 0.7), back = Math.exp(-INK_DT * 5 * home * home), still = Math.exp(-INK_DT * (0.7 + 3 * home));
      for (let n = 0; n < N; n++) { s.spin[n] = water.spin[n] * still; s.map[2 * n] = map[2 * n] * back; s.map[2 * n + 1] = map[2 * n + 1] * back; }
      if (s.quiet > 6) { s.spin.fill(0); s.map.fill(0); }
    },
  }, input);
  return { g, sim };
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

/* ================================================================================== pieces/ink */

const inkParams = {
  text: text('SINK', '文字', { max: 40, multiline: true, hint: '可換行；留空會變成一個環' }),
  font: font('800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  ink: color('#0a0a0a', '墨色'),
  tint: color('#f0240a', '第二滴的顏色', { hint: '也是手指放進去的顏色' }),
  ground: color('#f4f4f2', '底色', { clear: true }),
  heavy: num(1, '墨的重量', { min: 0.5, max: 1.8, unit: '×', hint: '越重，字底下的墨落得越快' }),
  roll: num(1, '翻騰', { min: 0, max: 1.6, unit: '×', hint: '水本來就有多亂' }),
  fine: num(0.25, '墨指寬度', { min: 0, max: 1, hint: '字底垂下來的墨有多粗' }),
  drop: num(1, '墨滴大小', { min: 0.6, max: 1.3, unit: '×' }),
  current: num(1, '水流', { min: -1.5, max: 1.5, unit: '×', hint: '退場時把墨帶走；負值往左，0 原地散掉' }),
  dense: num(1, '濃度', { min: 0.4, max: 2, unit: '×' }),
  veil: num(1, '薄紗', { min: 0, max: 1.6, unit: '×', hint: '後面那幾層淡墨；0 只剩一層' }),
  surface: flag(true, '水面線'),
};
type InkOptions = Values<typeof inkParams>;

function inkScore(): Score {
  const wet = 0.2, hit = 1.3, join = 1.98, word = 3.25, hold = 5.5, end = 7.6;
  return {
    tracks: {
      drop: { label: '墨滴', count: 1, keys: [{ t: wet, v: 0, e: [0.2, 0.5, 0.5, 0.96] }, { t: hit, v: 0.8, e: [0.12, 0.5, 0.6, 0.9] }, { t: join, v: 1.3 }] },
      form: { label: '凝成字', count: 1, keys: [{ t: join, v: 0.8, e: [0.36, 0.08, 0.55, 1] }, { t: word, v: 0 }] },
      gather: { label: '墨量', count: 1, keys: [{ t: join + 0.36, v: 0, e: [0.35, 0, 0.5, 1] }, { t: join + 1.25, v: 1 }] },
      loose: { label: '散開', count: 1, keys: [{ t: word, v: 0, e: 'linear' }, { t: hold, v: 0.62, e: [0.4, 0.15, 0.6, 0.92] }, { t: end, v: 2.4 }] },
      left: { label: '稀釋', count: 1, keys: [{ t: hold + 0.6, v: 1, e: [0.4, 0, 0.5, 1] }, { t: end, v: 0.24 }] },
      dive: { label: '下潛', count: 1, keys: [{ t: 0, v: 1, e: [0.5, 0, 0.65, 1] }, { t: hit + 0.45, v: 0, e: 'linear' }, { t: end - 1.3, v: 0, e: [0.5, 0, 0.35, 1] }, { t: end, v: 1 }] },
      camera: { label: '鏡頭', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: join, v: 0.3, e: curves.swing }, { t: word + 0.3, v: 0.75, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 }] },
    },
    marks: [{ t: wet - INK_DIP, label: '入水' }, { t: hit, label: '第二滴' }, { t: word, label: '成字' }, { t: hold, label: '散開' }],
    hold,
    end,
  };
}
/** How high a drop is above the water, so many seconds before it goes in. */
const inkDrop = (ahead: number) => ahead * (1 - 1.1 * ahead);
/** How far the camera looks up before it follows the ink down. */
const INK_UP = 0.13;
/** It takes a drop this long to go under; only then does it open. */
const INK_DIP = 0.03;
/** The veil behind the front sheet is the same ink, this much later. */
const INK_LAG = 0.07;

/** Cloudy noise that repeats, for the density of the ink. */
function inkGrain(n: number) {
  const out = new Uint8Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let v = 0, a = 0.5;
    for (let f = 8; f <= 64; f *= 2, a /= 2) {
      const X = (x / n) * f, Y = (y / n) * f, i = Math.floor(X), j = Math.floor(Y), s = X - i, t = Y - j, p = s * s * (3 - 2 * s), q = t * t * (3 - 2 * t);
      const h = (a: number, b: number) => hash(a % f, b % f, f);
      v += a * mix(mix(h(i, j), h(i + 1, j), p), mix(h(i, j + 1), h(i + 1, j + 1), p), q);
    }
    out[y * n + x] = Math.round(clamp((v / 0.9375 - 0.5) * 1.9 + 0.5) * 255);
  }
  return out;
}

function inkMount(host: Host<InkOptions>): Renderer {
  const g = new GL(host.canvas(), {});
  const { gl } = g;
  const carry = g.program(quadVert, inkMapFrag), trace = g.program(quadVert, inkTraceFrag), settle = g.program(quadVert, inkCloudFrag), bake = g.program(quadVert, inkBakeFrag), show = g.program(quadVert, inkFrag), veil = g.program(quadVert, inkVeilFrag), dim = g.program(quadVert, inkDuskFrag), distant = g.program(quadVert, inkDeepFrag), keep = g.program(quadVert, inkMistFrag), blur = g.program(quadVert, inkBlurFrag);
  const dusk = g.target(8, 8), dusk2 = g.target(8, 8);
  const grain = g.texture({ data: inkGrain(256), width: 256, height: 256, channels: 1 }, { repeat: true, mipmap: true });
  const maps = [0, 1, 2, 3].map(() => g.target(8, 8, { float: true })), touched = g.target(8, 8, { float: true }), veils = g.target(8, 8, { float: true }), cloud = g.target(8, 8, { float: true }), still = g.target(8, 8, { float: true }), traced = g.target(8, 8, { float: true }), traced2 = g.target(8, 8, { float: true }), mist = g.target(8, 8, { float: true }), deep = g.target(8, 8, { float: true }), deep2 = g.target(8, 8, { float: true });
  const tex = (): Tex => ({ tex: gl.createTexture()!, width: 1, height: 1 });
  const far = [tex(), tex(), tex(), tex()], near = [tex(), tex(), tex(), tex()], letters = tex(), pushed = tex();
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
  let hand: ReturnType<typeof inkHand> | null = null;
  let word: InkWord | null = null, tank: InkTank | null = null;
  const place = (q: InkGrid) => [q.x0, q.y0, 1 / ((q.nx - 1) * q.cell), 1 / ((q.ny - 1) * q.cell)];
  let buf = new Float32Array(0);
  const put = (t: Tex, film: InkFilm, s: number, which: number) => {
    const n = film.g.nx * film.g.ny * 2;
    if (buf.length !== n) buf = new Float32Array(n);
    inkLook(film, s, which, buf);
    fill(t, film.g.nx, film.g.ny, gl.RG16F, gl.RG, buf);
  };
  let baked = false, misty = false, idle: ReturnType<typeof setTimeout> | undefined;
  /** The water is worked out a few milliseconds at a time beside the picture; a frame that cannot wait asks for what it needs. */
  const slice = () => {
    const from = performance.now(), tk = tank!;
    const next = () => (['loose', 'bloom', 'deep', 'form'] as const).find((name) => tk.work[name]);
    for (let name = next(); name && performance.now() - from < 6; name = next()) inkWork(tk, name);
    if (next()) idle = setTimeout(slice, 4);
    else press();
  };
  const until = (name: InkReel, s = 99) => { const tk = tank!; while (tk.films[name].times[tk.films[name].times.length - 1] < s - 1e-6 && inkWork(tk, name)); };
  const forms = (tk: InkTank) => ({ drops: tk.plan.drops.flat(), second: tk.plan.second.slice(0, 3) });
  /** The drops at the back at a moment of their film, blurred. */
  function back(s: number, w: number, h: number, stage: number[], eye: number[]) {
    const tk = tank!, D = tk.films.deep.g;
    until('deep', s);
    put(far[3], tk.films.deep, s, 0);
    for (const t of [deep, deep2]) g.resize(t, w, h);
    g.begin(deep, null);
    distant.use({ black: far[3], grain, at: place(D), size: [D.nx, D.ny], stage, eye, dim: [1 / w, 1 / h], drops: tk.plan.distant.flat(), wide: inkWide(s) });
    g.draw();
    const wide = (0.0045 / (stage[1] * 2 * eye[2])) * h;
    for (const k of [1, 2]) {
      g.begin(deep2, null); blur.use({ src: deep, way: [(wide * k) / w, 0] }); g.draw();
      g.begin(deep, null); blur.use({ src: deep2, way: [0, (wide * k) / h] }); g.draw();
    }
  }
  /** What the cloud leaves in the word: once, as soon as both are known. */
  function press() {
    if (baked) return;
    baked = true;
    until('bloom'); until('form');
    const tk = tank!, w = word!, { bloom, form } = tk.films, F = form.g, B = bloom.g, half = [w.wide / 2, w.tall / 2], round = half.map((v) => v * INK_ROUND), dim = [1 / w.w, 1 / w.h], mw = w.w >> 1, mh = w.h >> 1;
    g.blend('off');
    back(tk.plan.bloom, mw >> 2, mh >> 2, round, [0, 0, 1]);
    for (const t of [cloud, still]) g.resize(t, w.w, w.h);
    for (const t of [traced, traced2]) g.resize(t, mw, mh);
    const over = { at: place(B), size: [B.nx, B.ny], stage: round };
    put(far[0], bloom, tk.plan.bloom, 0); put(near[0], bloom, tk.plan.bloom, 1); put(far[1], bloom, tk.plan.bloom - INK_LAG, 0);
    g.begin(traced, null); trace.use({ black: far[0], red: near[0], ...over }); g.draw();
    g.begin(traced2, null); trace.use({ black: far[1], red: far[1], ...over }); g.draw();
    g.begin(still, null); settle.use({ trace: traced, trace2: traced2, deep, grain, stage: round, dim, wide: inkWide(tk.plan.bloom), ...forms(tk) }); g.draw();
    gl.bindTexture(gl.TEXTURE_2D, still.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    put(far[0], form, 0, 1);
    g.begin(traced, null); trace.use({ black: far[0], red: far[0], at: place(F), size: [F.nx, F.ny], stage: half }); g.draw();
    g.begin(cloud, null); bake.use({ trace: traced, word: letters, still, stage: half, dim }); g.draw();
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      // A colour is only a colour: the water has been worked out already.
      if (word && !['*', 'size', 'font', 'text', 'heavy', 'roll', 'fine', 'drop', 'current', 'seed'].some((k) => changed.has(k))) {
        baked = misty = false;
        return Math.max(1, word.glyphs);
      }
      word = inkWord(host.width, host.height, o.text, o.font);
      fill(letters, word.w, word.h, gl.R16F, gl.RED, word.sd);
      tank = inkTank({ word, heavy: o.heavy, roll: o.roll, fine: o.fine, drop: o.drop, current: o.current, seed: o.seed });
      baked = misty = false;
      clearTimeout(idle);
      idle = setTimeout(slice, 0);
      hand = null;
      return Math.max(1, word.glyphs);
    },
    onInput: (t) => hand?.sim.forget(t),
    draw({ t, clock, quality }) {
      const { opts: o, score: s } = host, tk = tank!, w = word!, { plan, films } = tk, W = g.canvas.width, H = g.canvas.height, half = [w.wide / 2, w.tall / 2];
      const formAt = s.tracks.form.keys[0].t, forming = t >= formAt, open = 0.5 / 24;
      /** Which film runs at a time, and where in it. */
      const reel = (t: number) => { const v = at(s, 'form', t); return !forming ? at(s, 'drop', Math.min(t, formAt)) : v > 0 ? -v : at(s, 'loose', t); };
      const now = reel(t), name = !forming ? 'bloom' : now < 0 ? 'form' : 'loose', film = films[name], when = Math.abs(now), span = plan[name], first = !forming, link = name === 'form';
      if (forming) press();
      until(name, Math.min(span, when + 0.25));
      const from = reel(t - open / 2), to = reel(t + open / 2), same = !forming || (from < 0) === (now < 0) && (to < 0) === (now < 0);
      const t0 = same ? Math.abs(from) : when, t1 = same ? Math.abs(to) : when, sweep = Math.abs(t1 - t0) > 0.004;
      const gather = at(s, 'gather', t), left = at(s, 'left', t), end = s.end ?? s.hold, spent = at(s, 'left', end);
      const solid = clamp(1 - Math.max(now < 0 ? when * 9 : 0, forming && now >= 0 ? (when - 0.6) * 1.1 : 0)) * (forming ? gather : 0);
      const mode = [forming ? 1 : 0, link || (first && t1 > plan.enter) ? 1 : 0, gather, solid];
      const look = (t: number) => { const c = at(s, 'camera', t); return [0.012 * c, 0.006 * c + (o.surface ? INK_UP * at(s, 'dive', t) : 0), 1 - 0.035 * c]; }, eye = look(t), cam = at(s, 'camera', t);

      /* what the hand has done */
      const stirred = host.input.touches.some((q) => q.down);
      const dabs = new Float32Array(INK_DABS * 4);
      if (stirred) {
        hand ??= inkHand(w.wide, w.tall, host.input, (x, y, t) => { const e = look(Math.min(t, s.hold)); return [e[0] + (x * 2 - 1) * half[0] * e[2], e[1] + (1 - y * 2) * half[1] * e[2]]; });
        const q = hand.sim.at(clock);
        fill(pushed, hand.g.nx, hand.g.ny, gl.RG16F, gl.RG, q.map);
        q.dabs.forEach((d, i) => { const age = clock - d.born; dabs.set([d.x, d.y, d.r * clamp(0.35 + age / 0.15), inkLeft(age)], i * 4); });
      }
      g.blend('off');
      const coarse = Math.max(W, H) < 480 ? 1.4 : 2, mw = Math.ceil(W / coarse), mh = Math.ceil(H / coarse), common = { stage: half, pixel: w.tall / H, dim: [1 / W, 1 / H], grain, dense: o.dense, wide: first ? inkWide(when) : 1, ...forms(tk) };
      const flow = (k: number, target: Target, film: InkFilm, when: number, two: boolean, eye: number[], tw = mw, th = mh) => {
        put(far[k], film, when, 0);
        if (two) put(near[k], film, when, 1);
        g.resize(target, tw, th);
        g.begin(target, null);
        carry.use({
          far: far[k], near: two ? near[k] : far[k], hand: pushed, farAt: place(film.g), farSize: [film.g.nx, film.g.ny], nearAt: place(film.g), nearSize: [film.g.nx, film.g.ny],
          handAt: hand ? place(hand.g) : [0, 0, 1, 1], handSize: hand ? [hand.g.nx, hand.g.ny] : [1, 1], stirred: stirred ? 1 : 0,
          stage: half, eye, sway: [0.0012 * cam, clock * 1.3, clock * 0.9, 0],
        });
        g.draw();
      };
      /** Two veils of the word follow it at a distance: water of a little earlier. */
      const veiled = (when: number) => { const lead = Math.min(0.14 * when, 0.1), apart = clamp((when - 0.3) * 2.2); return { lead, thick: [0.4 * o.veil * apart, 0.32 * o.veil * apart] }; };
      const redLeft = (left: number) => clamp((left - spent - 0.02) / (0.98 - spent));

      /* What the last drop left: the end of the word, seen once and kept. */
      const fog = first ? clamp(1 - when / 1.1) ** 1.5 : 0;
      if (fog > 0 && !misty) {
        misty = true;
        until('loose');
        const last = plan.loose, { lead, thick } = veiled(last), around = [0, 0, INK_ROUND], n = Math.ceil(w.w * 0.75), high = Math.ceil((n * w.tall) / w.wide);
        const film = films.loose;
        flow(0, maps[0], film, last, false, around, n * 0.7 | 0, high * 0.7 | 0);
        flow(2, maps[2], film, last - lead, false, around, n * 0.7 | 0, high * 0.7 | 0);
        flow(3, maps[3], film, last - lead * 1.9, false, around, n * 0.7 | 0, high * 0.7 | 0);
        g.resize(mist, n, high);
        g.begin(mist, null);
        keep.use({ ...common, dim: [1 / n, 1 / high], pixel: w.tall / high, map0: maps[0], map1: maps[0], map2: maps[2], map3: maps[3], cloud: letters, still, deep, dusk, mist: traced, touched, veils, chain: 0, sweep: 0, mode: [1, 0, 1, 0], thin: [thick[0], thick[1], spent, 0], eye: around, fog: 0 });
        g.draw();
      }

      const { lead, thick } = first || link ? { lead: first ? -INK_LAG : Math.max(-INK_LAG, (when - span) * 0.5), thick: [0.55 * o.veil, 0.8 * o.veil] } : veiled(when);
      const thin = [thick[0], thick[1], left, redLeft(left)], place1 = (s: number) => clamp(s, 0, span);
      flow(0, maps[0], film, place1(t0), mode[1] > 0, eye);
      if (sweep) flow(1, maps[1], film, place1(t1), mode[1] > 0, eye);
      if (thin[0] > 0) flow(2, maps[2], film, place1(first ? when + lead : when - lead), link, eye);
      if (thin[1] > 0 && name === 'loose') flow(3, maps[3], film, place1(when - lead * 1.9), false, eye);
      if (first && thin[1] > 0) back(Math.min(plan.deep, when), Math.ceil(W / 5), Math.ceil(H / 5), half, eye);
      if (stirred) {
        g.resize(touched, mw, mh);
        g.begin(touched, null);
        carry.use({ hand: pushed, handAt: place(hand!.g), handSize: [hand!.g.nx, hand!.g.ny], stirred: 2, stage: half, eye, sway: [0, 0, 0, 0] });
        g.draw();
      }
      const lw = Math.ceil(W / 8), lh = Math.ceil(H / 8);
      for (const m of [dusk, dusk2]) g.resize(m, lw, lh);
      g.begin(dusk, null);
      dim.use({ ...common, map0: maps[0], cloud, mode, eye, reach: (w.tall / lh) * 1.5, left: first ? clamp(when / 0.05) : left });
      g.draw();
      const wide = (0.012 / w.tall) * lh;
      for (const k of [1, 2.2]) {
        g.begin(dusk2, null); blur.use({ src: dusk, way: [(wide * k) / lw, 0] }); g.draw();
        g.begin(dusk, null); blur.use({ src: dusk2, way: [0, (wide * k) / lh] }); g.draw();
      }

      /* The two drops in the air, and the rings they leave. When one goes in is read from the track of the ink. */
      const wet = s.tracks.drop.keys[0].t - INK_DIP;
      let a = wet, b = formAt;
      for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (at(s, 'drop', m) < plan.enter) a = m; else b = m; }
      b -= INK_DIP;
      const beads: number[] = [], rings: number[] = [];
      [[plan.drops[0][0], t > s.hold ? wet + end - t : wet - t, 0.03 * o.drop, 1], [plan.second[0], b - t, 0.024 * o.drop, 0.8]].forEach(([x, ahead, r, hard]) => {
        const seen = o.surface && ahead > -0.12 && ahead < 0.4;
        beads.push(x, plan.line + r + inkDrop(ahead), seen ? r : 0, (1 - 2.2 * ahead) * open);
        rings.push(x, Math.max(0, -ahead), ahead < 0 && t < s.hold ? 0.006 * hard * clamp(-ahead / 0.05) : 0, 0);
      });
      const all = {
        ...common, map0: maps[0], map1: maps[1], map2: maps[2], map3: maps[3], eye, touched, cloud, still, deep, mist, begun: first ? clamp(when / 0.05) : 1, chain: link ? 1 : 0, dusk, mode, thin, fog, bare: linear(o.ground)[3] < 0.5 ? 1 : 0,
        sweep: sweep ? 1 : 0, seep: stirred ? 1 : 0, dabs, line: o.surface ? plan.line : -9, beads, rings,
        ink: linear(o.ink).slice(0, 3), tint: linear(o.tint).slice(0, 3), ground: linear(o.ground).slice(0, 3),
      };
      const part = quality > 0.9 ? 1.35 : 2, vw = Math.ceil(W / part), vh = Math.ceil(H / part);
      g.resize(veils, vw, vh);
      g.begin(veils, [1, 0, 0, 1]);
      if (thin[0] > 0 || thin[1] > 0 || fog > 0) { veil.use({ ...all, pixel: w.tall / vh, dim: [1 / vw, 1 / vh] }); g.draw(); }
      g.begin(null);
      show.use({ ...all, veils });
      g.draw();
    },
    dispose: () => { clearTimeout(idle); g.dispose(); },
  };
}

const ink = define({
  id: 'ink',
  params: inkParams,
  score: inkScore,
  mount: inkMount,
  poster: 0.8,
  ratio: 0.55,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3,
  say: (o) => o.text,
});

export type { Piece, ScoreEdit, Key, Ease };
export { ink };
