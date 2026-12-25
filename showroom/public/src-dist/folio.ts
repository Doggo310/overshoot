/**
 * 索引  Folio
 * 一抽屜的厚卡片，選哪一張，前面那疊就一起倒下，把它的正面讓出來。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { folio } from './folio';
 *   const piece = folio('#stage', { name: '' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 folio.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={folio} style={{ height: 480 }} />，選項寫成屬性。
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
 * 軌道　finger 指尖位置、press 指尖（1 輕觸，2 按下）、card 選到第幾張、pitch 鏡頭俯角、near 鏡頭距離、frame 取景高低、side 鏡頭側移、lamp 主燈移動
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 適合 3 到 12 個各自需要一點說明的選項；只有兩個時用開關，超過 12 個改用清單。
 * · 值是第幾張，從 0 算起。放進產品時打開「操作模式」，寬 320 px 以上、高 120 px 以上；高 200 px 時說明最好讀。
 * · 標籤正反兩面都印字，背面上下顛倒：卡片倒下以後，名稱仍然是正的。
 * · 整組名稱用同一個字級，最長的那個決定大小；名稱短，字就大。
 * · 方向鍵一次一張；用程式跳很多張時，前面的卡片會互相推著一起倒。
 *
 * 選項
 *   live         false                 true | false              操作模式：關掉示範，靜止等人操作；放進產品時打開
 *   disabled     false                 true | false              停用：顯示目前的值，但不能操作
 *   name         ''                    文字                      表單名稱：填了之後，外層 <form> 送出時會帶上目前的值
 *   value        4                     0–23                      目前選項：第幾張，從 0 算起
 *   items        文字，最多 900 字                               選項：一行一張：名稱 | 說明。3 到 12 張
 *                'A0 | 841 × 1189 mm\nA1 | 594 × 841 mm\nA2 | 420 × 594 mm\nA3 | 297 × 420 mm\nA4 | 210 × 297 mm\nA5 | 148 × 210 mm\nA6 | 105 × 148 mm\nA7 | 74 × 105 mm'
 *   label        'Paper size'          文字，最多 40 字          欄位名稱：印在抽屜底，選第一張時看得到；螢幕報讀也用它
 *   font         字重與字體名稱                                  字體
 *                '700 "Helvetica Neue", Helvetica, Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   card         '#f4f4f2'             顏色                      卡紙顏色
 *   ink          '#0a0a0a'             顏色                      文字顏色
 *   accent       '#f0240a'             顏色                      標籤顏色：只有選到的那一張
 *   ground       '#191a1b'             顏色或 'transparent'      抽屜顏色
 *   view         32                    22–44 °                   俯角：越大越像從正上方看，倒下的標籤越好讀
 *   tab          1                     0.7–1.5 ×                 標籤高度
 *   stiff        0.5                   0–1                       紙板硬度：0 是名片紙，推的時候會彎；1 是厚紙板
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

let pen: CanvasRenderingContext2D | undefined;
/** A shared 2D context for measuring. */
function measurer(spec: string, px: number): CanvasRenderingContext2D {
  pen ??= document.createElement('canvas').getContext('2d')!;
  pen.font = fontAt(spec, px);
  return pen;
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

/* ========================================================================== pieces/folio/board */

/* What does not move: the cut of every board, and what is printed on it. A board is 1 high up to its shoulder,
   the tab stands on top of that. */

interface FolioItem { name: string; detail: string }
const folioItems = (source: string): FolioItem[] => {
  const rows = source.split('\n').map((r) => r.trim()).filter(Boolean).slice(0, FOLIO_MOST);
  return (rows.length ? rows : ['']).map((r) => { const [name, ...rest] = r.split('|'); return { name: name.trim(), detail: rest.join('|').trim() }; });
};
const FOLIO_MOST = 24;

interface FolioCut {
  /** Width of a board, height of a tab. */
  wide: number; tab: number;
  /** Left and right edge of every tab. */
  tabs: [number, number][];
}

/** Outline of a board, walked by height: at every level one left and one right edge. */
function folioLevels(cut: FolioCut, i: number): [s: number, l: number, r: number][] {
  const { wide, tab } = cut, [tl, tr] = cut.tabs[i], h = wide / 2, out: [number, number, number][] = [];
  const corner = Math.min(0.035, wide * 0.03), round = Math.min(tab * 0.26, (tr - tl) * 0.2), slope = Math.min(tab * 0.1, (tr - tl) * 0.06);
  const first = tl <= -h + corner * 1.5, last = tr >= h - corner * 1.5;
  for (let k = 0; k <= 8; k++) out.push([(k / 8) * (1 - corner), -h, h]);
  for (let k = 1; k <= 4; k++) {
    const p = (k / 4) * (Math.PI / 2), c = corner * (1 - Math.cos(p));
    out.push([1 - corner + corner * Math.sin(p), first ? -h : -h + c, last ? h : h - c]);
  }
  out.push([1.0001, tl, tr]);
  for (let k = 1; k <= 3; k++) { const p = k / 3; out.push([1 + (tab - round) * p, tl + slope * p, tr - slope * p]); }
  for (let k = 1; k <= 5; k++) {
    const p = (k / 5) * (Math.PI / 2), c = round * (1 - Math.cos(p));
    out.push([1 + tab - round + round * Math.sin(p), tl + slope + c, tr - slope - c]);
  }
  return out;
}

/** All boards in one mesh. `spot` = across, up the board, 0 front … 1 back, which board; `turn` = across, up, along the outline; `from` = where each board begins, and
    where the middle of it begins, which nobody sees while the next board stands close in front. */
function folioMesh(cut: FolioCut, n: number) {
  const spot: number[] = [], turn: number[] = [], index: number[] = [], from: number[] = [];
  const add = (x: number, s: number, side: number, i: number, nx: number, ns: number, rim: number) => { spot.push(x, s, side, i); turn.push(nx, ns, rim); return spot.length / 4 - 1; };
  for (let i = 0; i < n; i++) {
    const rows = folioLevels(cut, i);
    from.push(index.length);
    const inner: number[] = [];
    for (const side of [0, 1]) {
      let was: number[] = [];
      rows.forEach(([s, l, r], k) => {
        const now = [l, l + (r - l) * 0.05, r - (r - l) * 0.05, r].map((x) => add(x, s, side, i, 0, 0, 0));
        for (let c = 0; k && c < 3; c++) {
          const [p, q, u, v] = [was[c], was[c + 1], now[c], now[c + 1]];
          (c === 1 && k > 1 && k < 8 ? inner : index).push(...(side ? [p, u, q, q, u, v] : [p, q, u, q, v, u]));
        }
        was = now;
      });
    }
    const way = [...rows.map(([s, , r]) => [r, s]), ...rows.map(([s, l]) => [l, s]).reverse()];
    for (let k = 0; k < way.length; k++) {
      const [x0, s0] = way[k], [x1, s1] = way[(k + 1) % way.length], d = Math.hypot(x1 - x0, s1 - s0);
      if (d < 1e-5) continue;
      const nx = (s1 - s0) / d, ns = -(x1 - x0) / d;
      const a = add(x0, s0, 0, i, nx, ns, 1), b = add(x1, s1, 0, i, nx, ns, 1), c = add(x0, s0, 1, i, nx, ns, 1), e = add(x1, s1, 1, i, nx, ns, 1);
      index.push(a, c, b, b, c, e);
    }
    from.push(index.length);
    index.push(...inner);
  }
  return { spot: new Float32Array(spot), turn: new Float32Array(turn), index: new Uint16Array(index), from: [...from, index.length] };
}

/** Shorten until it fits, the way a printer would. */
const folioTrim = (words: string, font: string, px: number, room: number) => {
  const pen = measurer(font, px), all = graphemes(words);
  if (pen.measureText(words).width <= room) return words;
  let k = all.length;
  while (k > 0 && pen.measureText(all.slice(0, k).join('').trimEnd() + '…').width > room) k--;
  return k > 0 ? all.slice(0, k).join('').trimEnd() + '…' : '';
};
/** Ink of a line at 100 px. */
const folioInk = (words: string, font: string) => {
  const m = measurer(font, 100).measureText(words || ' ');
  return { l: m.actualBoundingBoxLeft / 100, r: m.actualBoundingBoxRight / 100, up: m.actualBoundingBoxAscent / 100, down: m.actualBoundingBoxDescent / 100, w: m.width / 100 };
};

/**
 * Every face on a canvas of its own size, white on black: how much ink. `px` = pixels in a height of a board, `see` = how
 * many of them make one CSS pixel on the stage, so that small print never falls below what an eye can read there.
 */
function folioFaces(o: { items: FolioItem[]; label: string; font: string; cut: FolioCut; px: number; see: number }, page: (canvas: HTMLCanvasElement, i: number) => void) {
  const { items, font, cut, px, see } = o;
  const W = Math.round(cut.wide * px), H = Math.round((1 + cut.tab) * px), top = cut.tab * px;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const m = Math.min(0.105 * px, W * 0.06), bw = W - 2 * m, bh = px - 2 * m;
  const small = font.replace(/^((?:(?:normal|italic|oblique)\s+)?)(?:bold|[7-9]00)/, '$1600'); // small print a step lighter, never heavier

  /* one size for the whole set, unless one name is so long that it would make all the others small */
  const inks = items.map((it) => folioInk(it.name, font));
  const up = Math.max(0.3, ...inks.map((k) => k.up)), down = Math.max(0, ...inks.map((k) => k.down));
  const note = clamp(0.098 * px, 11.5 * see, 22 * see), some = items.some((it) => it.detail);
  const notes = items.map((it) => (it.detail ? measurer(small, note).measureText(it.detail).width : 0)), widest = Math.max(0, ...notes);
  const fit = (room: number, tall: number) => {
    const own = inks.map((k) => Math.min(tall / (up + down * 0.55), room / Math.max(k.l + k.r, 0.05))), most = Math.max(...own), least = Math.min(...own);
    return own.map((v) => Math.min(v, Math.max(least, most * 0.5)));
  };
  const beside = fit(bw - (some ? widest + 1.5 * note : 0), bh), below = fit(bw, bh - (some ? note * 1.75 : 0));
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0), stack = some && sum(below) > sum(beside) * 1.05, sizes = stack ? below : beside;

  /* tabs: one size again */
  const roomy = Math.min(...cut.tabs.map(([l, r]) => (r - l) * px)) * 0.86 - 3 * see;
  const head = Math.min(cut.tab * px * 0.58, 17 * see + 0.04 * px), tabInk = items.map((it) => folioInk(it.name, small).w);
  const tabSize = clamp(Math.min(...tabInk.map((w) => roomy / Math.max(w, 0.1))), Math.min(head, 10.5 * see), head);
  const cap = folioInk('H', small).up;

  for (let i = 0; i <= items.length; i++) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'alphabetic';
    const it = items[i];
    if (it) {
      const k = inks[i], size = sizes[i];
      ctx.textAlign = 'left';
      ctx.font = fontAt(font, size);
      ctx.fillText(it.name, m + k.l * size, stack ? top + m + up * size : top + px - m - down * size * 0.55);
      ctx.font = fontAt(small, note);
      const words = folioTrim(it.detail, small, note, stack ? bw : Math.max(0, bw - (k.l + k.r) * size - note));
      ctx.textAlign = stack ? 'left' : 'right';
      ctx.fillText(words, stack ? m : W - m, top + px - m - (stack ? 0 : down * size * 0.55));
      const [l, r] = cut.tabs[i];
      ctx.font = fontAt(small, tabSize);
      ctx.textAlign = 'center';
      ctx.fillText(folioTrim(it.name, small, tabSize, roomy), ((l + r) / 2 + cut.wide / 2) * px, top * 0.44 + (cap * tabSize) / 2);
    } else {
      ctx.textAlign = 'left';
      const size = clamp(0.13 * px, 12 * see, 26 * see);
      ctx.font = fontAt(small, size);
      ctx.fillText(folioTrim(o.label, small, size, bw), m, size);
    }
    page(canvas, i);
  }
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

/* ======================================================================== pieces/folio/shaders */

const folioPose = `
const int MOST = ${FOLIO_MOST};
uniform vec4 pose[MOST];               // foot, tip, how far it stands out, how far its tab is bent
uniform vec4 body;                     // thickness, distance between feet, height of a tab, height of the rise
/** Place of a point up the board: across the run, up. The board is an arc between its foot and its tip. */
vec2 along(vec4 p, float s) {
  float half_ = (p.y - p.x) * s, m = p.x + half_;
  return s * (1.0 - half_ * half_ / 6.0) * vec2(cos(m), sin(m)) + p.z * body.w * vec2(cos(p.x), sin(p.x));
}
float leans(vec4 p, float s) { return p.x + 2.0 * (p.y - p.x) * s; }
`;

/** Where a point is for the lamp, how far behind the flag in front of it, and the way halfway between lamp and eye. */
const folioSun = `
uniform mat4 shade;
uniform vec3 lamp, eye;
uniform vec4 beam;                     // size of a texel in the world, width of the lamp, depth of the map in the world, texels across
uniform vec4 flag;
out vec4 sun;
out vec3 H;
void shine(vec3 P, vec3 N) {
  sun = vec4((shade * vec4(P + N * beam.x * (1.8 + 1.8 * (1.0 - max(dot(N, lamp), 0.0))), 1.0)).xyz, dot(P, flag.xyz) - flag.w);
  sun.z -= 2.2 * beam.x / beam.z;
  H = lamp + normalize(eye - P);
}
`;

/** Boards. Every point knows its board; the board's pose does the rest. */
const folioVert = `#version 300 es
precision highp float;
layout(location = 0) in vec4 spot;
layout(location = 1) in vec3 turn;
${folioPose}
uniform vec4 rush[MOST];               // how the pose changes while the shutter is open
uniform mat4 view;
uniform float count, high;
${folioSun}
out vec3 N;
out vec4 at;                           // across, up, board, 0 front 1 back 2 edge
out vec4 around;                       // sky on this side, how far it stands out, speed on the screen in pixels, height on the tab
vec3 stand(vec4 p, out float lean) {
  float e = max(spot.y - 1.0, 0.0) / body.z;
  vec2 a = along(p, spot.y);
  lean = leans(p, spot.y);
  vec2 n = vec2(-sin(lean), cos(lean));
  a -= n * (p.w * e * e * 0.5 * body.z + body.x * spot.z);
  lean -= p.w * e;
  return vec3(spot.x, a.x, a.y - spot.w * body.y);
}
void main() {
  int i = int(spot.w + 0.5);
  vec4 p = pose[i];
  float lean, other;
  vec3 P = stand(p, lean);
  vec2 T = vec2(cos(lean), sin(lean)), F = vec2(-T.y, T.x);
  float back = spot.z;
  N = turn.z > 0.5 ? vec3(turn.x, T * turn.y) : vec3(0.0, F * (1.0 - 2.0 * back));
  /* what the neighbour on this side leaves of the sky, and the floor */
  float shut = back > 0.5 ? -T.y : T.y;
  int j = i + (back > 0.5 ? 1 : -1);
  if (j >= 0 && float(j) < count - 0.5) {
    vec2 q = along(pose[j], 1.0) + vec2(0.0, float(i - j) * body.y);
    vec2 d = q - (P.yz + vec2(0.0, spot.w * body.y));
    float len = max(length(d), 1e-4);
    shut = max(shut, dot(d, T) / len * smoothstep(0.0, 0.02, len));
  }
  around = vec4(0.5 - 0.5 * shut, p.z, 0.0, max(spot.y - 1.0, 0.0) / body.z);
  at = vec4(spot.xyw, turn.z > 0.5 ? 2.0 : back);
  gl_Position = view * vec4(P, 1.0);
  shine(P, N);
  vec4 q = rush[i];
  if (dot(q, q) > 0.0) {
    vec4 A = view * vec4(stand(p - q * 0.5, other), 1.0), B = view * vec4(stand(p + q * 0.5, other), 1.0);
    around.z = abs(B.y / B.w - A.y / A.w) * 0.5 * high;
  }
}`;

/** The same boards as the lamp sees them. */
const folioCastFrag = `#version 300 es
precision highp float;
out vec4 o;
void main() { o = vec4(1.0); }`;

/** How fast every place on the screen moves, small. */
const folioRushFrag = `#version 300 es
precision highp float;
in vec4 around;
uniform float most;
out vec4 o;
void main() { o = vec4(clamp(around.z / most, 0.0, 1.0), 0.0, 0.0, 1.0); }`;

const folioLight = `
uniform highp sampler2D dark;          // depth from the lamp
uniform vec3 lamp;                     // where the light comes from
uniform vec4 beam;
uniform float wide, film;
uniform int taps, feelers;
in vec4 sun;
in vec3 H;
float noise_(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float eighth(float x) { x *= x; x *= x; return x * x; }
/** 1 = the lamp is in full view. Near what covers it the edge is hard, far from it soft. */
float lit(float face) {
  float got = 0.0;
  if (face > 0.0) {
    vec3 q = sun.xyz;
    float turn_ = noise_(gl_FragCoord.xy) * 6.2831853, z = q.z;
    /* the wider a sample lies, the more it may stand out before it counts: a slanted board must not shade itself */
    float far = 0.0, hits = 0.0, texel = 1.0 / beam.w, slack = 0.55 * beam.w * beam.x / beam.z;
    vec2 way = vec2(cos(turn_), sin(turn_));
    const mat2 gold = mat2(-0.7373688, 0.6754903, -0.6754903, -0.7373688);       // one golden angle further each time
    for (int i = 0; i < 6; i++) {
      if (i >= feelers) break;
      float rad = sqrt((float(i) + 0.5) / float(feelers)) * 0.026, d = textureLod(dark, q.xy + way * rad, 0.0).r;
      way = gold * way;
      if (d < z - rad * slack) { far += z - d; hits += 1.0; }
    }
    got = 1.0 - step(float(feelers) - 0.5, hits);
    if (hits > 0.5 && hits < float(feelers) - 0.5) {
      float size_ = clamp(far / hits * beam.z * beam.y / beam.x, 0.8, 0.03 * beam.w) * texel, sum = 0.0;
      for (int i = 0; i < 14; i++) {
        if (i >= taps) break;
        float rad = sqrt((float(i) + 0.5) / float(taps)) * size_;
        sum += step(z - rad * slack, textureLod(dark, q.xy + way * rad, 0.0).r);
        way = gold * way;
      }
      got = sum / float(taps);
    }
  }
  return got;
}
/** One big soft box at the left: it falls off across the picture. */
float reach(float x) {
  float far = max(x / wide + 0.55, 0.0);
  return mix(1.0, 1.25 / (1.0 + far * sqrt(far) * 0.5) * mix(0.10, 1.0, smoothstep(0.045, -0.045, sun.w)), film);
}
`;

const folioFrag = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec3 N;
in vec4 at;
in vec4 around;
uniform sampler2DArray print_;
uniform sampler2D grain;
uniform vec3 card, ink, red, onRed, onBack;
uniform vec4 body;
uniform vec3 frame_;                   // focus: 1 on, inset, width
uniform float chosen, out_, near_, fine_, airy, drawn;  // drawn: how much taller the print on the back is, to be read at a slant
out vec4 o;
${glslKit}
${folioLight}
void main() {
  float s = at.y, tall = 1.0 + body.z, side = at.w;
  bool edge = side > 1.5, back = !edge && side > 0.5;
  vec3 n = N;
  float hot = step(0.002, around.w) * step(around.w, around.y * 1.12);                         // red climbs the tab as the board comes up
  vec3 own = mix(back ? ink : card, red, hot), word = mix(back ? onBack : ink, onRed, hot);
  float mid = 1.0 + body.z * 0.56, up = back ? mid - (s - mid) / drawn : s, has = 0.0;
  if (!edge && (!back || s > 1.0)) has = textureLod(print_, vec3(at.x / wide + 0.5, (tall - up) / tall, floor(at.z + 0.5)), 0.0).r;
  /* the tooth of the board: only a raking light finds it */
  vec2 g = textureLod(grain, vec2(at.x, s) * 2.3 + at.z * 0.37, 0.0).rg - 0.5;
  if (fine_ > 0.5) g += (textureLod(grain, vec2(at.x, s) * 7.1 + at.z * 0.61, 0.0).rg - 0.5) * 0.7;
  vec3 up_ = vec3(0.0, n.z, -n.y);
  vec3 m = edge ? n : n + (vec3(g.x, 0.0, 0.0) + up_ * g.y) * 0.15 * near_;
  float fall = reach(at.x);
  float key = max(dot(m, lamp), 0.0) * lit(dot(n, lamp)) * fall * (edge ? 1.0 : smoothstep(0.004, 0.16, around.x));
  float sky = mix(mix(0.30, 0.05, film * (1.0 - airy)), 1.0, around.x);
  if (edge) sky = 0.35 + 0.65 * around.x;
  sky *= 0.62 + 0.38 * n.y;
  vec3 alb = mix(own, word, has);
  if (frame_.x > 0.5 && !back && !edge && abs(chosen - at.z) < 0.5) {
    vec2 q = vec2(wide * 0.5 - abs(at.x), 0.5 - abs(s - 0.5)) - frame_.y;
    float d = min(q.x, q.y), e = fwidth(d);
    alb = mix(alb, red, smoothstep(-e, e, d) * (1.0 - smoothstep(-e, e, d - frame_.z)));
  }
  /* boards light each other in the gaps */
  vec3 c = alb * (key * 1.30 + sky * vec3(0.40, 0.41, 0.42) + card * card * (0.10 + 0.09 * fall) * (1.0 - around.x) * smoothstep(0.02, 0.4, around.x));
  float shine = max(dot(m, H) * inversesqrt(dot(H, H)), 0.0), s8 = eighth(shine);
  /* the black side has been rolled: it holds a long, dull image of the lamp */
  c += key * s8 * (back ? 0.062 * (1.0 - has) : 0.045 * shine * shine * (1.0 - 0.6 * has));
  if (out_ > 0.5) c = mix(c, vec3(dot(c, vec3(0.3333))), 1.0) * 0.8;
  c = c / (1.0 + max(max(c.r, max(c.g, c.b)) - 0.86, 0.0) * 0.8);
  o = vec4(sqrt(max(c, 0.0)) + dither(gl_FragCoord.xy), 1.0);
}`;

/** Floor and rails of the drawer. */
const folioRoomVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 spot;
layout(location = 1) in vec3 turn;
uniform mat4 view;
${folioSun}
out vec3 P;
out vec3 N;
void main() { P = spot; N = turn; shine(P, N); gl_Position = view * vec4(spot, 1.0); }`;
const folioRoomFrag = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec3 P;
in vec3 N;
uniform vec2 over;                     // where the tip of the first board is: height, depth
uniform vec4 body;
uniform sampler2DArray print_;
uniform sampler2D grain;
uniform vec3 ground, card, pale, void_;  // void_: what the floor fades to, far behind
uniform float bare, page, drawn, airy;     // airy: a light ground stands in a light room
out vec4 o;
${glslKit}
${folioLight}
void main() {
  vec3 n = N;
  bool floor_ = n.y > 0.5 && P.y < 0.001;
  float open_ = 1.0, near_ = 0.0;
  if (floor_) {
    /* under the first board there is less and less sky as it comes down */
    vec2 q = over - vec2(0.0, P.z);
    float over_ = smoothstep(wide * 0.5 + 0.10, wide * 0.5 - 0.05, abs(P.x)), len = max(length(q), 1e-4);
    near_ = clamp(0.5 - 0.5 * q.y / len, 0.0, 1.0);
    open_ = mix(1.0, P.z > 0.0 ? near_ : mix(1.0, 0.12, film * (1.0 - airy)), over_);
  }
  float seen = mix(1.0, lit(dot(n, lamp)), max(film, smoothstep(-0.12, 0.0, P.z)));
  vec2 g = (textureLod(grain, P.xz * 3.1, 0.0).rg - 0.5) * 0.22 * film;
  vec3 m = n + vec3(g.x, 0.0, g.y);
  if (floor_) seen = mix(seen, 1.0, airy * film * (0.35 + 0.65 * smoothstep(-0.4, -1.6, P.z)));
  float key = max(dot(n, lamp), 0.0) * seen * reach(P.x);
  float full = max(dot(n, lamp), 0.0) * 1.30 + 0.41;
  float light_ = (key * 1.30 + open_ * 0.41 * (0.62 + 0.38 * n.y)) / mix(full, 1.0, film);
  vec3 c = (floor_ ? ground : vec3(0.34)) * light_;
  /* powder-coated steel: it holds a broad, weak image of the lamp and of the white boards */
  float s8 = eighth(max(dot(m, H) * inversesqrt(dot(H, H)), 0.0)), sheen = (floor_ ? s8 * s8 * s8 * 0.16 : s8 * 0.5) * key;
  c += sheen * film;
  if (floor_) c = mix(void_, c, mix(1.0, exp(min(P.z + 0.6, 0.0) * 0.9), film));
  if (floor_) c += card * 0.020 * film * exp(-max(P.z, 0.0) * 2.6) * step(0.0, P.z) * smoothstep(wide * 0.5 + 0.1, wide * 0.5 - 0.1, abs(P.x)) * open_;
  if (floor_) {
    vec2 q = vec2(P.x / wide + 0.5, (P.z - 0.22) / (1.0 + body.z) / drawn);
    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) c = mix(c, pale * light_, textureLod(print_, vec3(q, page), 0.0).r * 0.8);
  }
  float dim = clamp(1.0 - light_, 0.0, 1.0) * (1.0 - film);
  o = bare > 0.5 ? vec4(0.0, 0.0, 0.0, floor_ ? dim : 0.0) : vec4(sqrt(max(c, 0.0)) + dither(gl_FragCoord.xy), 1.0);
}`;

/** Smear what moves along its way, up and down, and leave the rest alone. */
const folioBlurFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src, rush;
uniform float most, high, weight, coded;
uniform vec2 soft;
uniform int taps;
out vec4 o;
${glslKit}
float noise_(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec4 mine = (textureLod(src, uv + soft, 0.0) + textureLod(src, uv - soft, 0.0)) * 0.5;
  mine.rgb *= mine.rgb;                                                             // it was stored as its square root
  vec4 c = mine;
  /* how fast is it around here? Slow things need their samples close together */
  float peak = 0.0;
  if (most > 0.8) for (int i = 0; i < 7; i++) peak = max(peak, textureLod(rush, uv + vec2(0.0, (float(i) - 3.0) * 0.1667 * most / high), 0.0).r * most);
  if (peak > 0.8) {
    float step_ = peak / float(taps), jit = (noise_(gl_FragCoord.xy) - 0.5) * 0.8, got = 0.0, still_ = 0.0;
    vec4 sum = vec4(0.0), calm = vec4(0.0);
    for (int i = 0; i < 24; i++) {
      if (i >= taps) break;
      float off = (float(i) + 0.5 + jit) * step_ - peak * 0.5;
      vec2 q = uv + vec2(0.0, off / high);
      float v = textureLod(rush, q, 0.0).r * most, w = v > 0.8 && abs(off) <= v * 0.5 + step_ * 0.5 ? step_ / max(v, step_) : 0.0;
      vec4 t = textureLod(src, q, 0.0);
      t.rgb *= t.rgb;
      sum += t * w; got += w;
      if (v <= 0.8) { float k = 1.0 / (1.0 + abs(off)); calm += t * k; still_ += k; }
    }
    float own = textureLod(rush, uv, 0.0).r * most;
    vec4 rest = own > 0.8 && still_ > 0.0 ? calm / still_ : mine;
    c = got >= 1.0 ? sum / got : sum + rest * (1.0 - got);
  }
  o = coded > 0.5 ? vec4(toSrgb(c.rgb) + dither(gl_FragCoord.xy) * c.a, c.a) : c * weight;
}`;
const folioOutFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
out vec4 o;
${glslKit}
void main() { vec4 c = textureLod(src, uv, 0.0); o = vec4(toSrgb(c.rgb) + dither(gl_FragCoord.xy) * c.a, c.a); }`;

/* ========================================================================== pieces/folio/world */

/* A run of boards on their lower edges. Each is two masses, foot and tip, with the bend of the board between them;
   neighbours touch, and the air between them has to go somewhere. One thumb pushes one board at a time: whatever
   stands in the way goes along because it is hit, not because it was told to. Angles: 0 upright, + towards the viewer. */

const FOLIO_DT = 1 / 1200;

interface FolioState {
  /** Foot and tip, with their speeds. */
  a: Float64Array; u: Float64Array;
  q: Float64Array; w: Float64Array;
  /** How far a tab is bent back by a finger, and how far a board stands out of the run. */
  f: Float64Array; g: Float64Array;
  l: Float64Array; m: Float64Array;
  value: number;
  /** The hand: 0 away, 1 on the tabs, 2 on the face; where it came down and what was chosen then. */
  hand: number; from: number; was: number;
  /** Where the finger is, in tabs, and which way it goes. */
  x: number; way: number;
}

interface FolioBuild {
  n: number;
  /** Distance between two feet, thickness, both in heights of a board. */
  gap: number; thick: number;
  /** How far a board leans back at rest. */
  lean: number;
  /** 0 soft card … 1 stiff board. */
  stiff: number;
  seed: number;
  /** What the run stands at when nothing has happened yet. */
  value: number;
}
/** What a finger on the stage means: `x` counted in tabs, `band` = on the tabs and not on the face, `graze` = it may brush over them without pressing. */
type FolioTouch = (x: number, y: number, t: number) => { x: number; band: boolean; graze: boolean };

function folioWorld(o: FolioBuild, feel: FolioTouch) {
  const { n, gap, thick } = o;
  const pull = 62;                               // gravity on a board that lies flat, rad/s²
  const foot = 0.68, tip = 1 - foot;             // how the mass is shared
  const bend = 700 * 6 ** o.stiff, creak = 5.5;  // spring and loss inside the board
  const hit = 26000, soft = 46;                  // boards against each other
  const flat = Math.PI / 2 - thick;
  const drag = Array.from({ length: n }, (_, i) => 1.1 + 1.5 * hash(i, o.seed, 5));
  const stop = Array.from({ length: n }, (_, i) => -o.lean - 0.012 * (hash(i, o.seed, 9) - 0.5));
  const fa = new Float64Array(n), fq = new Float64Array(n);
  /** The air that has to leave, or come in: hardly there far apart, thick just before they touch. */
  const air = (open: number) => 1.5 + 62 / (1 + (Math.max(open, 0) / 0.035) ** 1.5);

  function push(s: FolioState) {
    const { a, u, q, w } = s, k = s.value;
    for (let i = 0; i < n; i++) {
      const b = bend * (q[i] - a[i]) + creak * (w[i] - u[i]);
      fa[i] = foot * (pull * Math.sin(a[i]) - drag[i] * u[i]) + b;
      fq[i] = tip * (pull * Math.sin(q[i]) - drag[i] * w[i] - 0.12 * w[i] * Math.abs(w[i])) - b;
      const back = stop[i] - q[i], low = stop[i] - a[i];
      if (back > 0) fq[i] += Math.max(0, 9000 * back - 70 * w[i]);
      if (low > 0) fa[i] += Math.max(0, 14000 * low - 130 * u[i]);
    }
    // The floor, and the cushion of air on it.
    const deep = q[0] - flat, under = a[0] - flat;
    if (deep > 0) fq[0] -= Math.max(0, hit * deep + soft * w[0]);
    if (under > 0) fa[0] -= Math.max(0, hit * under + 170 * u[0]);
    fq[0] -= tip * air(-deep) * 0.7 * w[0];
    for (let i = 1; i < n; i++) {
      const room = (gap * Math.cos(q[i - 1]) - thick), shut = q[i] - q[i - 1] - room, rush = w[i] - w[i - 1];
      let c = tip * air(-shut) * rush;
      if (shut > 0) c += Math.max(0, hit * shut + soft * rush);
      fq[i] -= c; fq[i - 1] += c;
      const base = a[i] - a[i - 1] - room;
      if (base > 0) { const d = Math.max(0, hit * base + 120 * (u[i] - u[i - 1])); fa[i] -= d; fa[i - 1] += d; }
    }
    // A thumb behind the packet in front, a thumb under the packet that has to come back. Strong enough for all of it.
    if (k > 0 && q[k - 1] < 0.62) {
      let load = 1;
      while (load < k && q[k - 1 - load] < 0.5) load++;
      fq[k - 1] += clamp((9.5 - w[k - 1]) * 60, 0, 130 + 105 * load);
    }
    if (q[k] > stop[k] + 0.02) {
      let load = 1;
      while (k + load < n && q[k + load] > 0.3) load++;
      // It brings them past upright and lets them down gently.
      fq[k] -= clamp((2.2 + 7.3 * clamp((q[k] + 0.05) / 0.4) + w[k]) * 60, 0, 130 + 140 * load);
    }
  }

  function advance(s: FolioState, t: number, input: InputTrack) {
    const dt = FOLIO_DT;
    for (const c of input.sent(t - dt, t)) { s.value = clamp(Math.round(Number(c.value) || 0), 0, n - 1); s.hand = 0; }
    const touch = input.at(t), on = feel(touch.x, touch.y, t);
    if (touch.down) {
      if (!s.hand) {
        s.hand = on.band ? 1 : 2;
        s.from = on.x;
        if (on.band) s.value = clamp(Math.floor(on.x), 0, n - 1);
        s.was = s.value;
      } else if (s.hand === 1) {
        // A finger on the line between two tabs must not make them flutter.
        if (Math.abs(on.x - s.value - 0.5) > 0.62) s.value = clamp(Math.floor(on.x), 0, n - 1);
      } else {
        const d = on.x - s.from;
        if (Math.abs(d - (s.value - s.was)) > 0.62) s.value = clamp(s.was + Math.round(d), 0, n - 1);
      }
    } else s.hand = 0;
    if (Math.abs(on.x - s.x) > 1e-6) s.way = on.x > s.x ? 1 : -1;
    s.x = on.x;

    push(s);
    const { a, u, q, w, f, g, l, m } = s;
    const feeler = (s.hand === 1 || (on.graze && touch.over)) ? Math.floor(on.x) : -1;
    for (let i = 0; i < n; i++) {
      u[i] += (fa[i] / foot) * dt; w[i] += (fq[i] / tip) * dt;
      a[i] += u[i] * dt; q[i] += w[i] * dt;
      if (i === feeler) {
        // The finger loads the tab on its way across; at the far edge it slips off.
        const p = on.x - i, go = s.way > 0 ? p : 1 - p, want = (0.14 + (s.hand ? 0.45 : 0.72) * clamp(go) ** 1.4) * (q[i] > 0.8 ? 0.3 : 1);
        const was = f[i];
        f[i] += (want - f[i]) * Math.min(1, 95 * dt);
        g[i] = (f[i] - was) / dt * 0.3;
      } else {
        g[i] += (-9200 * f[i] - 17 * g[i]) * dt;
        f[i] += g[i] * dt;
      }
      const free = i === s.value && q[i] < 0.25 && (i === 0 || q[i - 1] > 0.75) ? 1 : 0;
      // A finger that only brushes past hooks a board and lets go again: it comes up halfway.
      const hooked = !free && i === feeler && !s.hand && q[i] < 0.25, up = free || (hooked ? 0.5 : 0);
      m[i] += ((hooked ? 1500 : 640) * (up - l[i]) - (free ? 27 : 44) * m[i]) * dt;
      l[i] += m[i] * dt;
    }
  }

  const copy = (s: FolioState): FolioState => ({ ...s, a: s.a.slice(), u: s.u.slice(), q: s.q.slice(), w: s.w.slice(), f: s.f.slice(), g: s.g.slice(), l: s.l.slice(), m: s.m.slice() });
  const nobody = { touches: [], signals: [], sent: () => [], at: () => ({ t: 0, x: 0, y: 0, down: false, over: false }) } as unknown as InputTrack;
  /** Lay the boards about where they belong and let them come to rest: the same rest every movement ends in. */
  function init(): FolioState {
    const of = (fn: (i: number) => number) => Float64Array.from({ length: n }, (_, i) => fn(i));
    const k = clamp(o.value, 0, n - 1), pose = (i: number) => (i < k ? flat - 0.02 - i * (thick + 0.012) : stop[i]);
    const s: FolioState = {
      a: of(pose), u: of(() => 0), q: of(pose), w: of(() => 0), f: of(() => 0), g: of(() => 0), l: of((i) => (i === k ? 1 : 0)), m: of(() => 0),
      value: k, hand: 0, from: 0, was: k, x: 0, way: 1,
    };
    for (let i = 0; i < 3000; i++) advance(s, 0, nobody);
    s.u.fill(0); s.w.fill(0); s.g.fill(0); s.m.fill(0);
    return s;
  }
  return { init, clone: copy, advance };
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

/* ================================================================================ pieces/folio */

/**
 * Folio: a drawer of cut boards, one for every choice. Picking one throws the packet in front of it over, all of it at once,
 * because the boards push each other; the chosen one is left standing and shows its face. The tabs are printed on both
 * sides, the back head to foot, so a name can be read whichever way its board lies.
 */
const params = {
  ...controlParams,
  value: num(4, '目前選項', { min: 0, max: FOLIO_MOST - 1, step: 1, hint: '第幾張，從 0 算起' }),
  items: text('A0 | 841 × 1189 mm\nA1 | 594 × 841 mm\nA2 | 420 × 594 mm\nA3 | 297 × 420 mm\nA4 | 210 × 297 mm\nA5 | 148 × 210 mm\nA6 | 105 × 148 mm\nA7 | 74 × 105 mm', '選項', { max: 900, multiline: true, hint: '一行一張：名稱 | 說明。3 到 12 張' }),
  label: text('Paper size', '欄位名稱', { max: 40, hint: '印在抽屜底，選第一張時看得到；螢幕報讀也用它' }),
  font: font('700 "Helvetica Neue", Helvetica, Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  card: color('#f4f4f2', '卡紙顏色'),
  ink: color('#0a0a0a', '文字顏色'),
  accent: color('#f0240a', '標籤顏色', { hint: '只有選到的那一張' }),
  ground: color('#191a1b', '抽屜顏色', { clear: true }),
  view: num(32, '俯角', { min: 22, max: 44, step: 1, unit: '°', hint: '越大越像從正上方看，倒下的標籤越好讀' }),
  tab: num(1, '標籤高度', { min: 0.7, max: 1.5, step: 0.05, unit: '×' }),
  stiff: num(0.5, '紙板硬度', { min: 0, max: 1, hint: '0 是名片紙，推的時候會彎；1 是厚紙板' }),
};
type FolioOptions = Values<typeof params> & CommonOptions;

const folioCount = (o: FolioOptions) => folioItems(o.items).length;
/** The film sets out from the far end when the first board is the one to be shown. */
const folioHome = (o: FolioOptions) => (Math.min(o.value, folioCount(o) - 1) > 0 ? 0 : folioCount(o) - 1);

function score(o: FolioOptions): Score {
  const n = folioCount(o), k = Math.min(o.value, n - 1), home = folioHome(o);
  const there = (x: number) => (home ? n - x : x), p = home ? n - 1 - k : k;
  const pick = 2.1, hold = 4.7, back = hold + 0.04, run = back + 0.46;
  const cards: Key[] = [{ t: 0, v: home, e: 'hold' }, { t: pick, v: k, e: 'hold' }, { t: back, v: home, e: 'hold' }];
  const pace = Math.min(0.076, 0.8 / Math.max(1, n - 1));
  let t = run;
  for (let i = 1; i < n; i++) { cards.push({ t, v: home ? n - 1 - i : i, e: 'hold' }); t += pace * mix(1.45, 0.8, i / n); }
  const home_ = t + 0.2, end = home_ + 0.95;
  if (n > 1) cards.push({ t: home_, v: home, e: 'hold' });
  return {
    tracks: {
      finger: { label: '指尖位置', count: 1, unit: '張', keys: [
        { t: 0.3, v: there(-0.5), e: [0.3, 0.1, 0.35, 1] }, { t: 1.22, v: there(Math.min(p + 1.75, n + 0.1)), e: curves.swing },
        { t: 1.5, v: there(p + 0.62), e: 'linear' }, { t: 1.6, v: there(p + 0.66), e: curves.swing }, { t: 1.82, v: there(p + 1.2), e: curves.swing }, { t: 2.04, v: there(p + 0.5) },
      ] },
      press: { label: '指尖（1 輕觸，2 按下）', count: 1, keys: [{ t: 0, v: 0, e: 'hold' }, { t: 0.3, v: 1, e: 'hold' }, { t: pick, v: 2, e: 'hold' }, { t: pick + 0.2, v: 0, e: 'hold' }] },
      card: { label: '選到第幾張', count: 1, keys: cards },
      pitch: { label: '鏡頭俯角', count: 1, unit: '°', keys: [
        { t: 0, v: -7, e: [0.4, 0, 0.6, 1] }, { t: pick - 0.1, v: -5, e: curves.swing }, { t: pick + 0.75, v: 0, e: 'linear' }, { t: hold, v: 1.2, e: curves.swing }, { t: run + 0.3, v: -1.5, e: 'linear' }, { t: home_, v: -1, e: curves.swing }, { t: end, v: -7 },
      ] },
      near: { label: '鏡頭距離', count: 1, unit: '×', keys: [
        { t: 0, v: 0.9, e: [0.4, 0, 0.6, 1] }, { t: pick - 0.1, v: 0.87, e: curves.swing }, { t: pick + 0.8, v: 1, e: 'linear' }, { t: hold, v: 0.985, e: 'linear' }, { t: home_, v: 0.97, e: curves.swing }, { t: end, v: 0.9 },
      ] },
      frame: { label: '取景高低', count: 1, keys: [{ t: 0, v: 0.24, e: [0.4, 0, 0.6, 1] }, { t: pick - 0.1, v: 0.27, e: curves.swing }, { t: pick + 0.6, v: 0, e: 'linear' }, { t: hold, v: 0, e: curves.swing }, { t: run, v: 0.07, e: curves.swing }, { t: home_, v: 0, e: curves.swing }, { t: end, v: 0.24 }] },
      side: { label: '鏡頭側移', count: 1, unit: '°', keys: [{ t: 0, v: -5, e: [0.4, 0, 0.5, 1] }, { t: pick + 0.6, v: 2, e: 'linear' }, { t: hold, v: 3.2, e: curves.swing }, { t: end, v: -5 }] },
      lamp: { label: '主燈移動', count: 1, keys: [{ t: 0, v: -0.5, e: 'linear' }, { t: pick, v: 0, e: curves.settle }, { t: hold, v: 0.35, e: curves.swing }, { t: end, v: -0.5 }] },
    },
    marks: [{ t: 0.3, label: '指尖劃過' }, { t: 1.4, label: '猶豫' }, { t: pick, label: '選定' }, { t: pick + 0.28, label: '落下' }, { t: run, label: '翻過整疊' }, { t: home_, label: '收回' }],
    hold,
    end,
  };
}

/** The demo's finger lives on the run of tabs, not on the stage: a height no real touch can have says so. */
const FOLIO_DEMO = -9;
function demo(o: FolioOptions, s: Score): Touch[] {
  const n = folioCount(o), out: Touch[] = [], last = s.tracks.press.keys[s.tracks.press.keys.length - 1].t;
  for (let t = 0; t < last + 0.02; t += 1 / 120) {
    const p = at(s, 'press', t);
    out.push({ t, x: at(s, 'finger', t) / n, y: FOLIO_DEMO, down: p > 1.5, over: p > 0.5 });
  }
  return out;
}
const script = (_: FolioOptions, s: Score): Signal[] => s.tracks.card.keys.slice(1).map((k) => ({ t: k.t, value: k.v }));

type Mat = Float32Array;
interface FolioLens { eye: number[]; r: number[]; u: number[]; f: number[]; m: Mat; tan: number }
interface FolioPlan extends FolioCut {
  n: number; gap: number; thick: number; lean: number; rise: number;
  pitch: number; tan: number; far: number; shift: number;
  /** Pixels on the stage to one height of a board, at the standing ones and at the ends of the fallen ones. */
  scale: number; close: number;
  /** Where the tabs end and the face begins, and where the fallen tabs begin, in fractions of the stage. */
  upper: number; lower: number;
}
const FOLIO_SHUTTER = 0.5 / 24;
const rad = Math.PI / 180;

function folioLens(p: { gap: number; n: number; tan: number }, pitch: number, yaw: number, far: number, aspect: number, shift: number): FolioLens {
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const f = [-sy * cp, -sp, -cy * cp], r = [cy, 0, -sy], u = [-sy * sp, cp, -cy * sp], aim = [0, 0.3, 0.2];
  const eye = aim.map((v, i) => v - f[i] * far), d = (a: number[]) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
  const X = 1 / (p.tan * aspect), Y = 1 / p.tan, n = far * 0.4, z = far * 2.2, A = (z + n) / (z - n), B = (-2 * z * n) / (z - n);
  const m = new Float32Array(16);
  for (let i = 0; i < 3; i++) { m[i * 4] = r[i] * X; m[i * 4 + 1] = u[i] * Y - f[i] * shift; m[i * 4 + 2] = f[i] * A; m[i * 4 + 3] = f[i]; }
  m[12] = d(r) * X; m[13] = d(u) * Y - d(f) * shift; m[14] = d(f) * A + B; m[15] = d(f);
  return { eye, r, u, f, m, tan: p.tan };
}

/** Everything that follows from the shape of the stage: how wide the boards are, how far they lean, where the camera stands. */
function folioPlan(o: FolioOptions, n: number, width: number, height: number, live: boolean): FolioPlan {
  const aspect = width / height, tan = Math.tan((live ? 3.5 : 8.5) * rad);
  const pitch = (o.view + (live ? 9 : 0)) * rad, lean = clamp(pitch - 20 * rad, 0.14, 0.5);
  const gap = live ? Math.min(0.034, 0.2 / n) : Math.min(0.06, 0.42 / n), thick = Math.min(live ? 0.019 : 0.014, gap * 0.6);
  const p: FolioPlan = { n, gap, thick, lean, rise: 0.05, pitch, tan, far: 1, shift: 0, wide: 1, tab: live ? 0.4 : Math.min(0.2, 1.9 * aspect / n) * o.tab, tabs: [], scale: 1, close: 1, upper: 0, lower: 1 };
  const [over, under] = live ? [6 / height, 6 / height] : [0.075, 0.06];
  const seen = (y: number, z: number, l: FolioLens) => { const v = [0 - l.eye[0], y - l.eye[1], z - l.eye[2]], dot = (a: number[]) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2]; return { v: dot(l.u) / dot(l.f) / tan, deep: dot(l.f) }; };
  for (let pass = 0; pass < (live ? 5 : 1); pass++) {
    p.rise = Math.min(0.26 * p.tab, 0.055);      // less than the margins of the print, or the neighbour's would show or be cut
    const long = 1 + p.tab, top = [long * Math.cos(lean) + p.rise, -(n - 1) * gap - long * Math.sin(lean)], low = [0, long + thick];
    let a = 1, b = 200;
    for (let i = 0; i < 40; i++) {
      const m = Math.sqrt(a * b), l = folioLens(p, pitch, 0, m, aspect, 0);
      if (seen(top[0], top[1], l).v - seen(low[0], low[1], l).v > 2 * (1 - over - under)) a = m; else b = m;
    }
    p.far = b;
    const l = folioLens(p, pitch, 0, b, aspect, 0), hi = seen(top[0], top[1], l), lo = seen(low[0], low[1], l), mid = seen(Math.cos(lean) * 0.5, -((n - 1) * gap) / 2 - 0.5 * Math.sin(lean), l);
    p.shift = (hi.v + lo.v) / 2 - (under - over);
    p.scale = height / (2 * tan * mid.deep); p.close = height / (2 * tan * lo.deep);
    p.upper = 0.5 - (seen(Math.cos(lean), -Math.sin(lean), l).v - p.shift) / 2;
    p.lower = 0.5 - (seen(0, 1, l).v - p.shift) / 2;
    p.wide = (width - 2 * (live ? 8 : Math.max(10, width * 0.03))) / p.close;
    if (live) p.tab = (clamp(0.12 * height + 11, 22, 38) * o.tab) / p.scale;
  }
  const slot = p.wide / n, w = Math.min(slot - Math.min(0.02, slot * 0.06), Math.max(p.tab * 5.5, slot * 0.4)), step = n > 1 ? (p.wide - w) / (n - 1) : 0;
  p.tabs = Array.from({ length: n }, (_, i) => [-p.wide / 2 + i * step, -p.wide / 2 + i * step + w]);
  // A finger needs its 44 pixels, whatever the picture leaves for the tabs.
  p.upper = Math.max(p.upper, Math.min(44 / height, 0.4)); p.lower = Math.min(p.lower, 1 - Math.min(44 / height, 0.4));
  return p;
}

const folioSlots = ['spot', 'turn'] as const;

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const boards = g.program(folioVert, folioFrag), shadow = g.program(folioVert, folioCastFrag), speed = g.program(folioVert, folioRushFrag);
  const room = g.program(folioRoomVert, folioRoomFrag), blur = g.program(quadVert, folioBlurFrag), out = g.program(quadVert, folioOutFrag);
  const frame = g.target(4, 4), sum = g.target(4, 4, { float: true }), rushes = g.target(4, 4, { depth: true });

  /* the lamp's own picture: depth only */
  const dark = { tex: gl.createTexture()!, width: 0, height: 0 }, darkBox = gl.createFramebuffer()!;
  const sizeDark = (n: number) => {
    if (dark.width === n) return;
    dark.width = dark.height = n;
    gl.bindTexture(gl.TEXTURE_2D, dark.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, n, n, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST);
    for (const f of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, f, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, darkBox);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dark.tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
  };
  /* multisampled stage */
  const stage = gl.createFramebuffer()!, stageColor = gl.createRenderbuffer()!, stageDepth = gl.createRenderbuffer()!;
  const most = Math.min(4, (gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES) as Int32Array | null)?.[0] ?? 0);
  let stageKey = '';
  const sizeStage = (w: number, h: number, samples: number) => {
    if (stageKey === `${w} ${h} ${samples}`) return;
    stageKey = `${w} ${h} ${samples}`;
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    for (const [rb, kind, slot] of [[stageColor, gl.RGBA8, gl.COLOR_ATTACHMENT0], [stageDepth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]] as const) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, kind, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, rb);
    }
  };
  /* the tooth of the board: slopes of a fine felt of short fibres */
  const grain = (() => {
    const n = 128, tall = new Float32Array(n * n), data = new Uint8Array(n * n * 2);
    let q = 77;
    const next = () => (q = (Math.imul(q, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let k = 0; k < 2600; k++) {
      let x = next() * n, y = next() * n;
      const a = next() * 6.283, v = next() - 0.5, long = 3 + next() * 7;
      for (let s = 0; s < long; s++) { tall[(Math.floor(y + n) % n) * n + (Math.floor(x + n) % n)] += v; x += Math.cos(a); y += Math.sin(a); }
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (const [c, d] of [[0, y * n + ((x + 1) % n)], [1, ((y + 1) % n) * n + x]]) data[(y * n + x) * 2 + c] = clamp(128 + (tall[d] - tall[y * n + x]) * 62, 0, 255);
    return g.texture({ data, width: n, height: n, channels: 2 }, { repeat: true });
  })();
  const print = { tex: gl.createTexture()!, width: 1, height: 1 };

  let plan!: FolioPlan, mesh: Mesh | null = null, shell: Mesh | null = null, sim: Sim<FolioState> | null = null;
  let starts: number[] = [], printed = '', cutKey = '', stale = true;
  const pose = new Float32Array(FOLIO_MOST * 4), rush = new Float32Array(FOLIO_MOST * 4);

  /** Floor, two rails and a front lip. In a page there is only the floor. */
  function build() {
    const p = plan, spot: number[] = [], turn: number[] = [], index: number[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[], n: number[]) => { const k = spot.length / 3; spot.push(...a, ...b, ...c, ...d); turn.push(...n, ...n, ...n, ...n); index.push(k, k + 1, k + 2, k, k + 2, k + 3); };
    const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
      quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]);
      quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]);
      quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]);
      quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]);
    };
    const X = p.wide * 6 + 20, y = -0.006;
    const lap = 0.006, floor = (x0: number, x1: number, z0: number, z1: number) => quad([x0 - lap, y, z1 + lap], [x1 + lap, y, z1 + lap], [x1 + lap, y, z0 - lap], [x0 - lap, y, z0 - lap], [0, 1, 0]);
    /* The last board always stands and the first one often lies: the floor behind the one and under the other is left out. */
    const h1 = p.wide / 2 - 0.17, a0 = -(p.n - 1) * p.gap - 0.1, a1 = a0 - 0.82 * (Math.sin(p.lean) + Math.cos(p.lean) / Math.tan(p.pitch + 0.06)), h2 = p.wide / 2 - 0.04, b0 = 0.06, b1 = 0.92;
    floor(-h2, h2, b0, b1);
    floor(-X, X, b1, 12); floor(-X, -h2, b0, b1); floor(h2, X, b0, b1); floor(-X, X, a0, b0);
    floor(-X, -h1, a1, a0); floor(h1, X, a1, a0); floor(-X, X, -14, a1);
    if (!host.live) {
      const h = p.wide / 2 + 0.035, back = -(p.n - 1) * p.gap - 0.5, front = 1 + p.tab + 0.09;
      box(-h - 0.022, -h, 0, 0.13, back, front); box(h, h + 0.022, 0, 0.13, back, front); box(-h - 0.022, h + 0.022, 0, 0.06, front, front + 0.022);
    }
    shell?.dispose();
    shell = g.mesh({ spot: { size: 3, data: new Float32Array(spot) }, turn: { size: 3, data: new Float32Array(turn) } }, folioSlots, new Uint16Array(index));
  }

  function paint(items: ReturnType<typeof folioItems>) {
    const o = host.opts, dense = Math.min(host.dpr, 2) * (host.live ? 1 : 1.12), see = clamp(dense, 0.6, 1500 / Math.max(plan.scale * plan.wide, 1));
    const px = plan.scale * see, W = Math.round(plan.wide * px), H = Math.round((1 + plan.tab) * px);
    const key = JSON.stringify([o.items, o.label, o.font, W, H, plan.tabs[0], document.fonts?.check?.(`16px ${o.font.replace(/^[\d\s]+/, '')}`) ?? 1, epoch]);
    if (key === printed) return;
    printed = key;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, print.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.R8, W, H, items.length + 1, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    folioFaces({ items, label: o.label, font: o.font, cut: plan, px, see }, (canvas, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, W, H, 1, gl.RED, gl.UNSIGNED_BYTE, canvas));
    // Printed at the size it is seen at: no smaller copies are needed.
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, f, gl.LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, w, gl.CLAMP_TO_EDGE);
  }
  let epoch = 0;

  const feel = (x: number, y: number) => {
    if (y === FOLIO_DEMO) return { x: x * plan.n, band: true, graze: true };
    const low = y > (plan.upper + plan.lower) / 2, across = ((x - 0.5) * host.width) / (low ? plan.close : plan.scale);
    const [[l0, r0]] = plan.tabs, step = plan.n > 1 ? plan.tabs[1][0] - l0 : r0 - l0;
    return { x: (across - (l0 + r0) / 2) / step + 0.5, band: y < plan.upper || y > plan.lower, graze: false };
  };
  /** The run as it is asked for, from the first touch on. */
  function ready() {
    if (sim && !stale) return sim;
    stale = false;
    const o = host.opts, w = folioWorld({ ...plan, stiff: o.stiff, seed: o.seed, value: host.live ? Math.min(o.value, plan.n - 1) : folioHome(o) }, feel);
    return (sim = new Sim<FolioState>({ dt: FOLIO_DT, every: 60, ...w }, host.input));
  }

  /** Read a moment into the uniforms. Returns the longest way anything travels while the shutter is open, roughly, in pixels. */
  function take(s: FolioState, open: number) {
    let fast = 0;
    for (let i = 0; i < plan.n; i++) {
      // Where a board slaps down it gives a little; the picture must not show it going through what it lands on.
      pose.set([Math.min(s.a[i], Math.PI / 2 - plan.thick * (0.3 + 0.8 * i)), s.q[i], s.l[i], s.f[i]], i * 4);
      const way = Math.abs(s.w[i]) * open * (1 + plan.tab) + Math.abs(s.m[i]) * open * plan.rise + Math.abs(s.g[i]) * open * plan.tab * 0.5;
      const on = way * plan.close * host.dpr > 0.7;
      rush.set(on ? [s.u[i] * open, s.w[i] * open, s.m[i] * open, s.g[i] * open] : [0, 0, 0, 0], i * 4);
      if (on) fast = Math.max(fast, way * plan.close * host.dpr);
    }
    return fast;
  }

  /** Is the middle of this board behind its neighbour? Asked of the poses in the uniforms. */
  function hidden(i: number, l: FolioLens) {
    const turn = pose[i * 4 + 1] - Math.asin(l.f[1]) - Math.PI / 2, j = i + (turn < 0 ? -1 : 1);
    if (Math.abs(turn) < 0.2 || j < 0 || j >= plan.n) return false;
    return Math.abs(pose[i * 4] - pose[j * 4]) < 0.09 && Math.abs(pose[i * 4 + 1] - pose[j * 4 + 1]) < 0.09;
  }

  return {
    layout(changed) {
      const o = host.opts, items = folioItems(o.items);
      host.needFont(o.font, o.items + o.label);
      if (changed.has('font') || changed.has('*')) epoch++;
      plan = folioPlan(o, items.length, host.width, host.height, host.live);
      const key = JSON.stringify([plan, host.live]);
      if (key !== cutKey) {
        cutKey = key;
        const m = folioMesh(plan, plan.n);
        starts = m.from;
        mesh?.dispose();
        mesh = g.mesh({ spot: { size: 4, data: m.spot }, turn: { size: 3, data: m.turn } }, folioSlots, m.index);
        build();
      }
      paint(items);
      stale = true;
      return plan.n;
    },
    onInput: (t) => sim?.forget(t),
    value: (t) => ready().at(t).value,
    grab(x, y) {
      const f = feel(x, y);
      return f.x > -0.3 && f.x < plan.n + 0.3;
    },
    draw({ t, clock, still, quality }) {
      const o = host.opts, s = host.score, live = host.live, W = g.canvas.width, H = g.canvas.height, p = plan;
      const run = ready(), film = live ? 0 : 1, upright = clamp((W / H - 0.5) / 0.6); // a narrow stage has no room for a camera that comes close
      const lens = live ? folioLens(p, p.pitch, 0, p.far, W / H, p.shift)
        : folioLens(p, p.pitch + at(s, 'pitch', t) * rad, at(s, 'side', t) * rad * mix(0.5, 1, upright), p.far * mix(1, at(s, 'near', t), upright), W / H, p.shift + at(s, 'frame', t));
      const open = FOLIO_SHUTTER, fast = take(run.at(clock), open);

      /* the lamp: low from the left in the film, higher and more from the front in a page */
      const L = (live ? [-0.5, 0.95, 0.62] : [-1.15 + 0.3 * at(s, 'lamp', t), 0.95, 0.62]), len = Math.hypot(L[0], L[1], L[2]), lamp = L.map((v) => v / len);
      const lr = [lamp[2], 0, -lamp[0]].map((v) => v / Math.hypot(lamp[0], lamp[2])), lu = [lamp[1] * lr[2], lamp[2] * lr[0] - lamp[0] * lr[2], -lamp[1] * lr[0]];
      const lo = [9, 9, 9], hi = [-9, -9, -9], long = 1 + p.tab, back = -(p.n - 1) * p.gap - 0.5;
      for (const x of [-p.wide / 2 - 0.06, p.wide / 2 + 0.06]) for (const [y, z] of [[0, back], [long + 0.05, back], [long + 0.05, 0.3], [long * 0.75, long * 0.8], [0, long + 0.12]]) {
        [lr, lu, lamp].forEach((a, i) => { const v = a[0] * x + a[1] * y + a[2] * z; lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); });
      }
      const shade = new Float32Array(16), cast = new Float32Array(16), deep = hi[2] - lo[2];
      [lr, lu, lamp].forEach((a, i) => {
        const k = 1 / (hi[i] - lo[i]), sign = i === 2 ? -1 : 1, off = i === 2 ? hi[2] * k : -lo[i] * k;
        for (let j = 0; j < 3; j++) { shade[j * 4 + i] = sign * a[j] * k; cast[j * 4 + i] = 2 * sign * a[j] * k; }
        shade[12 + i] = off; cast[12 + i] = 2 * off - 1;
      });
      shade[15] = cast[15] = 1;
      const texels = still && !live ? 1024 : quality > 0.75 ? 640 : 512;
      sizeDark(texels);

      const bare = linear(o.ground)[3] < 0.5, out_ = o.disabled ? 1 : 0;
      const card = linear(o.card).slice(0, 3), ink0 = linear(o.ink).slice(0, 3), hue = linear(o.accent).slice(0, 3), ground = linear(bare ? '#000' : o.ground).slice(0, 3);
      const bright = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], apart = (a: number[], b: number[]) => { const [x, y] = [bright(a) + 0.05, bright(b) + 0.05]; return Math.max(x / y, y / x); };
      const ink = out_ ? ink0.map((v, i) => mix(v, card[i], 0.22)) : ink0, red = out_ ? ink.map((v, i) => mix(v, card[i], 0.62)) : hue;
      const chosen = run.at(clock).value, airy = clamp((bright(ground) - 0.3) / 0.35), back_ = ground.map((v) => v * (live ? 1 : airy * 0.8));
      const shared = {
        pose, rush, view: lens.m, count: p.n, high: H, body: [p.thick, p.gap, p.tab, p.rise], shade, lamp, film,
        beam: [Math.max(hi[0] - lo[0], hi[1] - lo[1]) / texels, live ? 0.10 : 0.075, deep, texels], wide: p.wide, taps: still ? 14 : live || quality > 0.8 ? 10 : 7,
        dark, print_: print, grain, card, ink, red, onRed: apart(ink, red) >= apart(card, red) ? ink : card,
        flag: [...lr.map((v, i) => v * 0.94 + lu[i] * 0.34), p.wide * (0.17 + 0.05 * at(s, 'lamp', t))], onBack: card, drawn: clamp(0.85 / Math.sin(p.pitch), 1, 1.5),
        eye: lens.eye, over: [Math.cos(pose[1]), Math.sin(pose[1])], chosen, fine_: still ? 1 : 0, feelers: still ? 6 : 4, out_, near_: clamp((p.scale * host.dpr) / 260),
        frame_: [live && host.focused ? 1 : 0, 0.028, Math.max(0.018, 2.6 / p.scale)],
        ground, pale: apart(card, ground) > apart(ink0, ground) ? card : ink0, bare: bare ? 1 : 0, page: p.n, airy, void_: back_,
      };

      const n = fast > 1.5 ? (still ? Math.round(clamp(fast / 7, 2, quality > 0.8 ? 14 : 4)) : 1) : 1;
      g.resize(frame, W, H);
      if (n > 1) { g.resize(sum, W, H); g.begin(sum); }
      // A machine that has fallen behind gets softened edges in place of multisampled ones.
      const samples = still || quality > 0.75 ? most : 0;
      sizeStage(W, H, samples);
      for (let i = 0; i < n; i++) {
        const way = n > 1 ? take(run.at(Math.max(0, clock + ((i + 0.5) / n - 0.5) * open)), open / n) : fast;
        g.blend('off');
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(true);
        gl.clearDepth(1);
        gl.bindFramebuffer(gl.FRAMEBUFFER, darkBox);
        gl.viewport(0, 0, texels, texels);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.CULL_FACE);
        shadow.use({ ...shared, view: cast });
        g.draw(mesh!);

        gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
        gl.viewport(0, 0, W, H);
        const veil = bare ? 0 : 1;
        gl.clearColor(Math.sqrt(back_[0]) * veil, Math.sqrt(back_[1]) * veil, Math.sqrt(back_[2]) * veil, veil);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        boards.use(shared);
        // What lies in front goes first, so that nothing is painted that nobody will see: the chosen one, those behind it, the fallen from the top down.
        gl.bindVertexArray(mesh!.vao);
        for (let q = 0; q < p.n; q++) {
          const b = q < p.n - chosen ? chosen + q : p.n - 1 - q, from = starts[b * 2], to = starts[b * 2 + (hidden(b, lens) ? 1 : 2)];
          gl.drawElements(gl.TRIANGLES, to - from, gl.UNSIGNED_SHORT, from * 2);
        }
        gl.bindVertexArray(null);
        gl.disable(gl.CULL_FACE);
        room.use(shared);
        const lies = pose[1] > 1.47 && pose[0] > 1.47 ? 6 : 0;
        gl.bindVertexArray(shell!.vao);
        gl.drawElements(gl.TRIANGLES, shell!.count - lies, gl.UNSIGNED_SHORT, lies * 2);
        gl.bindVertexArray(null);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, frame.fbo);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        const smear = way > 1.6 ? Math.min(way * (n > 1 ? 1.8 : 1.4), H * 0.5) : 0;
        if (smear) {
          g.resize(rushes, Math.ceil(W / 3), Math.ceil(H / 3));
          g.begin(rushes);
          speed.use({ ...shared, most: smear });
          g.draw(mesh!);
        }
        gl.disable(gl.DEPTH_TEST);
        g.begin(n > 1 ? sum : null, n > 1 ? null : [0, 0, 0, 0]);
        if (n > 1) g.blend('add');
        blur.use({ src: frame, rush: rushes, most: smear, high: H, weight: 1 / n, coded: n > 1 ? 0 : 1, soft: samples ? [0, 0] : [0.36 / W, 0.36 / H], taps: still ? 16 : quality > 0.6 ? (live ? 20 : quality > 0.75 ? 14 : 10) : 9 });
        g.draw();
        g.blend('off');
      }
      if (n > 1) { g.begin(null); out.use({ src: sum }); g.draw(); }
    },
    dispose() {
      gl.deleteFramebuffer(stage); gl.deleteFramebuffer(darkBox);
      gl.deleteRenderbuffer(stageColor); gl.deleteRenderbuffer(stageDepth);
      gl.deleteTexture(dark.tex); gl.deleteTexture(print.tex);
      g.dispose();
    },
  };
}

const folio = define({
  id: 'folio',
  params,
  score,
  mount,
  demo,
  script,
  control: control<FolioOptions>({
    kind: 'choice',
    label: (o) => o.label,
    choices: (o) => folioItems(o.items).map((i) => [i.name, i.detail].filter(Boolean).join('，')),
  }),
  poster: 0.72,
  ratio: 0.643,
  interactive: 'press',
  settle: 1.5,
  say: (o) => { const all = folioItems(o.items), it = all[clamp(Math.round(o.value), 0, all.length - 1)]; return `${o.label}：${[it.name, it.detail].filter(Boolean).join('，')}`; },
});

export type { Piece, ScoreEdit, Key, Ease };
export { folio };
