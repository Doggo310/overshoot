/**
 * 翻牌  Flap
 * 每格都照字母順序一片片翻過去，近的先到，最遠的讓全場等它。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { flap } from './flap';
 *   const piece = flap('#stage', { name: '' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 flap.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={flap} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 2.5:1。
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
 * 軌道　call 逐列送出、last 最遠的一格、pull 鏡頭後退、lamp 燈從側光到正光、finger 撥一下、wave 全部歸零、orbit 鏡頭側移
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 用在會變的短句：時刻、狀態、倒數、頁首的一行字。值就是板上的整串文字，換列寫成 |。
 * · 放進產品請固定列數和每列格數。12 格一列至少要 360 px 寬，再窄就減少格數。
 * · 新的值馬上生效，畫面隨後翻到；字母表上隔得越遠翻得越久，最長約三秒。
 * · 點一格就從那裡打字，會蓋掉原本的字。小寫會變大寫，字母表有小寫才會保留。
 * · 中文有自己的一組牌，照部首筆畫排。整塊板子連影子都在一張畫布裡，格子多也不會變慢。
 *
 * 選項
 *   live         false                 true | false              操作模式：關掉示範，靜止等人操作；放進產品時打開
 *   disabled     false                 true | false              停用：顯示目前的值，但不能操作
 *   name         ''                    文字                      表單名稱：填了之後，外層 <form> 送出時會帶上目前的值
 *   value        'A FIRST\nM LATER\nZ LAST'  文字，最多 160 字         文字：換行或 | 換到下一列；字母表沒有的字會自動加一片
 *   rows         0                     0–8                       列數：0 = 依文字；放進產品時請固定
 *   cols         0                     0–28                      每列格數：0 = 依文字；放不下的字會換列
 *   align        'left'                left | center | right     對齊
 *   alphabet     'A–Z 0–9 .:/-'        文字，最多 90 字          字母表：翻牌的順序，也決定誰先到；A–Z 表示範圍
 *   pace         26                    12–40 片/秒               翻動速度
 *   mark         'cell'                cell | row | run | none   紅色翻牌
 *   font         字重與字體名稱                                  字體
 *                '700 "Helvetica Neue", Helvetica, Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   ink          '#f4f4f2'             顏色                      字的顏色
 *   leaf         '#0c0c0c'             顏色                      翻牌顏色：外框的鋼板跟著它深淺
 *   accent       '#f0240a'             顏色                      強調色：紅色翻牌和鍵盤所在的格子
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

/* ============================================================================ pieces/flap/plan */

/** What the caller decides about the board. */
interface FlapSetting {
  value: string; rows: number; cols: number; alphabet: string; align: 'left' | 'center' | 'right'; mark: 'cell' | 'row' | 'run' | 'none'; live: boolean;
}
/** Lines inside one string. A text field cannot hold a line break, so the board writes a bar. */
const FLAP_BREAK = '|';
const FLAP_BLANK = ' ';
const FLAP_ROWS = 8, FLAP_COLS = 28;

const flapLines = (s: string) => s.replace(/\r\n?|\n/g, FLAP_BREAK).split(FLAP_BREAK);
const flapDigits = 'A–Z 0–9 .:/-';

/** 'A–Z 0–9 .:/-' spelled out: a dash between two characters is a range, blanks only separate. */
function flapLetters(spec: string): string[] {
  const out: string[] = [];
  const put = (c: string) => { if (c.trim() && c !== FLAP_BREAK && !out.includes(c)) out.push(c); };
  for (const part of (spec.trim() || flapDigits).split(/\s+/)) {
    const g = graphemes(part);
    for (let i = 0; i < g.length; i++) {
      if (/[-–]/.test(g[i + 1] ?? '') && g[i + 2] && g[i + 2].codePointAt(0)! > g[i].codePointAt(0)!) {
        const a = g[i].codePointAt(0)!, b = Math.min(g[i + 2].codePointAt(0)!, a + 60);
        for (let c = a; c <= b; c++) put(String.fromCodePoint(c));
        i += 2;
      } else put(g[i]);
    }
  }
  return out.slice(0, 90);
}

/** Leaves that fill a Chinese drum up, so that it has somewhere to come from. */
const flapHan = '上下中北南口土大小山左右日月木東水火西金';

/** The two drums a board is fitted with: the alphabet, and one for Chinese. Leaf 0 is blank on both. */
function flapDrums(letters: string[], text: string): { latin: string[]; han: string[] } {
  const latin = [FLAP_BLANK, ...letters], han = new Set<string>();
  for (const ch of graphemes(text)) {
    if (!ch.trim() || ch === FLAP_BREAK || latin.includes(ch)) continue;
    if (isCjk(ch)) { han.add(ch); continue; }
    // An accented letter hangs right behind its plain one, anything else at the end.
    const at = latin.indexOf(ch.normalize('NFD')[0]);
    if (at > 0) latin.splice(at + 1, 0, ch);
    else latin.push(ch);
  }
  if (han.size) for (const ch of flapHan) if (!latin.includes(ch)) han.add(ch);
  return { latin, han: [FLAP_BLANK, ...[...han].sort((a, b) => a.codePointAt(0)! - b.codePointAt(0)!)] };
}

/** Write a line the way the drums can show it: capitals where there are no small letters. */
const flapCase = (s: string, letters: string[]) => graphemes(s.replace(/[\t\u3000]/g, ' ')).map((c) => {
  if (letters.includes(c)) return c;
  const up = c.toUpperCase();
  return graphemes(up).length === 1 && (letters.includes(up) || letters.includes(up.normalize('NFD')[0])) ? up : c;
});

/** One place on the board and the piece of the string that stands there. */
interface FlapSeat { row: number; col: number; from: number; to: number }
interface FlapPlace { cells: string[]; seats: FlapSeat[]; lines: string[][]; fits: boolean }

/** Break a text into rows of at most `cols`: words stay whole where they can, Chinese breaks anywhere. */
function flapWrap(text: string, cols: number): { ch: string; from: number }[][] {
  const rows: { ch: string; from: number }[][] = [];
  let at = 0;
  for (const line of text.split(FLAP_BREAK)) {
    let row: { ch: string; from: number }[] = [];
    const g = graphemes(line);
    const unit = (i: number) => { let n = i; if (isCjk(g[i])) return i + 1; while (n < g.length && g[n] !== ' ' && !isCjk(g[n])) n++; return n; };
    for (let i = 0; i < g.length;) {
      const end = g[i] === ' ' ? i + 1 : unit(i);
      if (row.length + end - i > cols && row.some((c) => c.ch !== ' ') && g[i] !== ' ') { rows.push(row); row = []; }
      for (; i < end; i++) {
        if (row.length >= cols) { rows.push(row); row = []; if (g[i] === ' ') { at += g[i].length; continue; } }
        row.push({ ch: g[i], from: at });
        at += g[i].length;
      }
    }
    rows.push(row);
    at += 1;
  }
  return rows;
}

function flapPlace(text: string, cols: number, rows: number, align: string): FlapPlace {
  const cells = new Array<string>(cols * rows).fill(FLAP_BLANK), seats: FlapSeat[] = [];
  const all = flapWrap(text, cols);
  all.slice(0, rows).forEach((line, row) => {
    const free = cols - line.length, dx = align === 'left' ? 0 : align === 'right' ? free : free >> 1;
    line.forEach((c, i) => { cells[row * cols + dx + i] = c.ch; seats.push({ row, col: dx + i, from: c.from, to: c.from + c.ch.length }); });
  });
  return { cells, seats, lines: all.map((l) => l.map((c) => c.ch)), fits: all.length <= rows };
}

/** How many cells the text gets. `shape` = width / height of the stage counted in cells, for a board that chooses by itself. */
function flapSize(o: FlapSetting, text: string, shape = 0): { cols: number; rows: number } {
  const lines = text.split(FLAP_BREAK).map((l) => graphemes(l).length);
  let cols = Math.round(o.cols);
  if (cols < 1) {
    const long = Math.min(FLAP_COLS, Math.max(1, ...lines));
    cols = o.live ? Math.max(12, long) : long;
    if (!o.live && shape) {
      // The wrapping that leaves the largest letters; the caller's own lines win a tie.
      const word = Math.min(long, Math.max(1, ...text.split(/[ |]/).map((w) => (graphemes(w).some(isCjk) ? 1 : graphemes(w).length))));
      let best = 0;
      for (let c = long; c >= word; c--) {
        const n = flapWrap(text, c).length, size = Math.min(shape / (c + 0.6), 1 / (n + 0.3)) * (c === long ? 1.25 : 1);
        if (size > best * 1.02 && (n <= FLAP_ROWS || c === long)) { best = size; cols = c; }
      }
    }
  }
  const rows = Math.round(o.rows) || Math.min(FLAP_ROWS, Math.max(1, flapWrap(text, cols).length));
  return { cols, rows };
}

/** What the board can show of what was typed, in the letters it has. This is the value. */
function flapAccept(typed: string, o: FlapSetting): string {
  const letters = flapLetters(o.alphabet);
  const clean = flapLines(typed).map((l) => flapCase(l, letters).join('')).join(FLAP_BREAK);
  const { cols, rows } = flapSize({ ...o, rows: o.rows || (o.live ? Math.max(1, flapLines(o.value).length) : 0) }, flapLines(o.value).join(FLAP_BREAK));
  if (!o.live && !o.cols && !o.rows) return clean;
  const g = graphemes(clean);
  while (g.length && !flapPlace(g.join(''), cols, rows, 'left').fits) g.pop();
  return g.join('');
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

/* ========================================================================= pieces/flap/shaders */

/** Sizes of a cell with a leaf as the unit of length. Everything that has to agree on them reads them here. */
const flapForm = { hinge: 0.011, side: 0.05, top: 1.17, foot: 1.19, mask: 0.1, gapX: 0.10, gapY: 0.20, drum: 0.5, steps: 44 };
const F = flapForm;
const n = (v: number) => v.toFixed(5);

/**
 * The whole board in one pass. A ray meets the steel face, looks into one window, and is compared with at most three
 * falling leaves there. A leaf is a line in the plane across its hinge, and so is the lamp, which is long: how much
 * light arrives anywhere is a difference of two cosines, soft shadows included. The shutter is a sum over the way of
 * the leaf in which every part covers all the ground between it and the next, so no single leaf can be counted.
 */
const flapFrag = `#version 300 es
precision highp float;
precision highp sampler2DArray;
out vec4 o;
uniform highp sampler2D cells;       // four texels per cell: what stands, and three leaves on their way
uniform sampler2DArray type;
uniform vec4 grid;                   // columns, rows, left edge, top edge of the first cell
uniform vec4 room;                   // half a leaf's width, pitch across, pitch down, texels per leaf
uniform vec3 eye, camR, camU, camF;
uniform vec4 lens;                   // tangents of half the view across and up, size of a pixel at distance 1, blur of the lens
uniform float focus, samples, busy;    // busy: 0 while every drum stands
uniform vec4 lamp;                   // from this angle to that one, measured from straight up; power; softness of the sheen
uniform vec4 pool;                   // where its light is centred, and how far it reaches
uniform vec4 flag;                   // the edge of a board held into the light: its direction, where it runs, how soft
uniform vec3 ink, leaf, accent, steel;
uniform float off;                   // 1 = out of service
uniform vec3 look;                   // sheen of the plastic; how unevenly leaves hang; fill light
uniform vec4 caret;                  // first and last cell of the keyboard's place (column, row); 0 cells when it is elsewhere
const float HINGE = ${n(F.hinge)}, SIDE = ${n(F.side)}, TOP = ${n(F.top)}, FOOT = ${n(F.foot)}, MASK = ${n(F.mask)}, DRUM = ${n(F.drum)}, STEP = ${n((2 * Math.PI) / F.steps)};
const float PI = 3.14159265, HALF = 1.57079633;
${glslKit}
float over(float d, float px) { return clamp(d / px + 0.5, 0.0, 1.0); }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/* The fine tooth of sand-blasted plastic, -1 to 1. It belongs to the leaf, and is gone before it could shimmer. */
float tooth(vec2 p, float px) {
  float t = 0.0;
  if (px < 0.010) {
  p *= 110.0;
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  t = (a * 2.0 - 1.0) * (1.0 - smoothstep(0.004, 0.010, px));
  }
  return t;
}
/* Light on a surface that faces the angle a (from straight up, towards the viewer), from all of the lamp. */
float full(float a) { return sin(clamp(lamp.y - a, -HALF, HALF)) - sin(clamp(lamp.x - a, -HALF, HALF)); }
/* What a satin surface facing a shows of the lamp to somebody who looks from the angle v. */
float sheen(float a, float v) {
  float r = 2.0 * a - v, d = max(max(r - lamp.y, lamp.x - r), 0.0) / lamp.w;
  return exp(-d * d);
}
float firm(float v) { return abs(v) < 0.004 ? (v < 0.0 ? -0.004 : 0.004) : v; }
/* From when to when, 0 to 1, something on its way from a to b is between lo and hi. */
vec2 share(float a, float b, float lo, float hi) {
  float w = b - a; w = abs(w) < 0.00001 ? 0.00001 : w;
  vec2 k = clamp(vec2(lo - a, hi - a) / w, 0.0, 1.0);
  return vec2(min(k.x, k.y), max(k.x, k.y));
}
/* The printed plastic: x across the leaf, y from -1 to 1. */
vec3 printed(float code, vec2 p, float lod) {
  float id = floor(code * 0.5 + 0.01), red = code - 2.0 * id;
  float c = id > 0.5 ? textureLod(type, vec3(p.x / room.x * 0.5 + 0.5, 0.5 - p.y * 0.5, id), lod).r : 0.0;
  float crisp = clamp(-lod, 0.0, 2.0);
  c = mix(c, smoothstep(0.5 - 0.5 / (1.0 + crisp), 0.5 + 0.5 / (1.0 + crisp), c), min(crisp, 1.0));
  return mix(mix(leaf, accent, step(0.5, red)), ink, c);
}
/* Outline of a leaf: r from the hinge, notched at both ends of it. */
float outline(vec2 p, float px) {
  float x = abs(p.x), notch = 1.0 - over(x - (room.x - 0.055), px) * over(0.10 - p.y, px);
  vec2 q = vec2(x - room.x, p.y - 1.0) + 0.045;
  return over(0.045 - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0), px) * over(p.y - HINGE, px) * notch;
}
float pane(vec2 p) {
  vec2 q = abs(vec2(p.x, p.y - (TOP - FOOT) * 0.5)) - vec2(room.x + SIDE, (TOP + FOOT) * 0.5) + 0.05;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.05;
}
void main() {
  vec2 s = gl_FragCoord.xy * lens.z - lens.xy;
  vec3 D = normalize(camF + camR * s.x + camU * s.y);
  float hit = (MASK - eye.z) / D.z;
  vec3 P = eye + D * hit;
  float px = hit * lens.z + lens.w * abs(hit - focus);
  float falloff = exp(-dot((P.xy - pool.xy) * pool.zw, (P.xy - pool.xy) * pool.zw));
  falloff *= mix(0.30, 1.0, smoothstep(-flag.w, flag.w, flag.z - dot(P.xy, flag.xy)));
  float power = lamp.z * falloff, view = atan(-D.z, -D.y);
  float bright = cos(lamp.x), dim = cos(lamp.y), base = bright - dim;

  /* 1. what stands still, seen through the window the ray goes into */
  vec2 at = vec2((P.x - grid.z) / room.y, (grid.w - P.y) / room.z), cell = floor(at);
  vec2 mid = vec2(grid.z + (cell.x + 0.5) * room.y, grid.w - cell.y * room.z - TOP - ${n(F.gapY / 2)});
  float inside = step(0.0, cell.x) * step(0.0, cell.y) * step(cell.x, grid.x - 0.5) * step(cell.y, grid.y - 0.5);
  vec2 p = P.xy - mid, q = p - D.xy / D.z * MASK;       // on the steel, and behind it on the leaves
  float frame = inside > 0.5 ? pane(p) : 1.0, open = over(-frame, px);
  ivec2 slot = ivec2(clamp(cell, vec2(0.0), grid.xy - 1.0));
  vec4 still_ = inside > 0.5 ? texelFetch(cells, ivec2(slot.x * 4, slot.y), 0) : vec4(0.0);

  /* 2. leaves on their way: this window, and the ones whose leaves may lean into the ray */
  vec3 moved = vec3(0.0);
  float veil = 0.0, lit = base, litSteel = base;
  vec2 done = vec2(-9.0);
  float steps = samples, chance = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  for (int k = 0; k < 3; k++) {
    if (busy < float(k) + 0.5) break;
    float z = k == 0 ? MASK : (k == 1 ? 0.95 : 0.5);
    vec2 h = P.xy + D.xy / D.z * (z - MASK), c = floor(vec2((h.x - grid.z) / room.y, (grid.w - h.y) / room.z));
    bool good = c.x >= 0.0 && c.y >= 0.0 && c.x < grid.x && c.y < grid.y && (k == 0 || (c != cell && c != done));
    if (k == 1) done = c;
    if (good) {
      ivec2 here = ivec2(int(c.x) * 4, int(c.y));
      vec4 A = texelFetch(cells, here + ivec2(1, 0), 0);
      if (A.z < 0.0) { if (k == 0) lit = litSteel = base; continue; }
      vec4 B = texelFetch(cells, here + ivec2(2, 0), 0), C = texelFetch(cells, here + ivec2(3, 0), 0);
      vec2 m = vec2(grid.z + (c.x + 0.5) * room.y, grid.w - c.y * room.z - TOP - ${n(F.gapY / 2)});
      vec3 O = vec3(eye.xy - m, eye.z);
      vec2 mine = P.xy - m;
      float own = mine.y - D.y / D.z * MASK;           // height above this hinge, on the standing leaves
      float seen = k == 0 ? open : over(-pane(mine), px);
      float way = max(max(A.w - A.z, B.w - B.z), C.w - C.z);
      float count = way < 0.01 ? 1.0 : clamp(ceil(way * steps * 1.15), steps > 10.0 ? 6.0 : 2.0, steps);
      vec3 sum = vec3(0.0);
      float cover = 0.0, sumLit = 0.0, sumSteel = 0.0;
      // Directions of the three leaves when the shutter opens, and how far each turns from one part of it to the next.
      vec3 run3 = vec3(A.w - A.z, B.w - B.z, C.w - C.z) / count, now = vec3(A.z, B.z, C.z) + run3 * chance * 0.8 * step(1.5, count);
      vec3 cs = cos(now), sn = sin(now), dc = cos(run3), ds = sin(run3);
      for (int i = 0; i < 16; i++) {
        if (float(i) >= count) break;
        vec3 cs1 = cs * dc - sn * ds, sn1 = sn * dc + cs * ds, angle = now + run3 * (float(i) + 0.5);
        vec3 col = vec3(0.0);
        float a = 0.0, dark = own > 0.0 ? dim : bright, darkSteel = bright;
        for (int j = 0; j < 3; j++) {
          // Above the hinge the leaf that has fallen farther is in front, below it the other one.
          vec3 pick = j == 1 ? vec3(0.0, 1.0, 0.0) : ((j == 0) == (own > 0.0) ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0));
          vec4 L = A * pick.x + B * pick.y + C * pick.z;
          float turn = dot(angle, pick);
          if (L.w > 0.0) {
            // Where the ray meets the leaf at both ends of this part of the shutter.
            vec2 d0 = vec2(dot(cs, pick), dot(sn, pick)), d1 = vec2(dot(cs1, pick), dot(sn1, pick)), d = normalize(d0 + d1), f = vec2(-d.y, d.x);
            // Most rays pass above or below the whole sweep.
            float s0 = d0.x - d0.y * D.y / D.z, s1 = d1.x - d1.y * D.y / D.z;
            if (own > min(0.0, min(s0, s1)) - 0.04 && own < max(0.0, max(s0, s1)) + 0.04) {
            float l0 = firm(D.z * d0.x - D.y * d0.y), l1 = firm(D.z * d1.x - D.y * d1.y), low = firm(dot(D.yz, f));
            float f0 = (O.y * d0.y - O.z * d0.x) / l0, f1 = (O.y * d1.y - O.z * d1.x) / l1, far = -dot(O.yz, f) / low;
            vec3 H0 = O + D * f0, H1 = O + D * f1, H = O + D * far;
            float r0 = dot(H0.yz, d0), r1 = dot(H1.yz, d1), r = clamp(dot(H.yz, d), -4.0, 4.0);
            // The share of that time in which it is there: between its sides, and between hinge and tip.
            vec2 sx = share(H0.x, H1.x, -room.x, room.x), sr = share(r0, r1, HINGE, 1.0), sz = share(H0.z, H1.z, MASK, 9.0);
            float foot = px / abs(low), rush = step(px, abs(H1.x - H0.x) + abs(r1 - r0) * 0.5), swept = min(abs(r1 - r0), 0.7);
            float fast = max(min(sx.y, sr.y) - max(sx.x, sr.x), 0.0);
            float slow = over(room.x - abs(H.x), px) * over(1.0 - r, foot) * over(r - HINGE, foot);
            float cov = l0 * l1 > 0.0 ? mix(slow, fast, rush) : 0.0;
            cov *= 1.0 - over(abs(H.x) - (room.x - 0.055), px) * over(0.10 - r, foot);
            float before = clamp((H.z - MASK) / 0.02 + 0.5, 0.0, 1.0);
            before = mix(before, sz.y - sz.x, step(0.02, abs(H1.z - H0.z)));
            cov *= mix(seen, 1.0, before);
            if (cov > 0.002) {
            bool front = low < 0.0;
            float face = front ? turn + HALF : turn - HALF;
            float lod = log2(max(max(px, max(swept, min(abs(H1.x - H0.x), 0.7)) * 0.7) * room.w, 0.06));
            vec3 paint = printed(front ? L.x : L.y, vec2(H.x, front ? r : -r), lod);
            float e = max(full(face), 0.0) * power;
            paint = paint * (e + look.z) + sheen(face, view) * power * look.x * (1.0 + 0.16 * tooth(vec2(H.x, r) + L.x, max(px, swept)));
            col = mix(col, paint, cov); a = mix(a, 1.0, cov);
            }
            // Its cut edge: a hair wide, polished, and the first thing the lamp finds.
            float reach = length(D.yz), m0 = (d0.x - O.y) * D.z - (d0.y - O.z) * D.y, m1 = (d1.x - O.y) * D.z - (d1.y - O.z) * D.y;
            float thin = 0.011, wide = max(max(thin, px), abs(m1 - m0) / reach);
            float rim = over(0.5 * wide - abs(m0 + m1) * 0.5 / reach, px) * thin / wide * over(room.x - 0.03 - abs(H.x), px) * mix(seen, 1.0, smoothstep(MASK - 0.02, MASK + 0.02, d.y));
            if (rim > 0.002) {
              float glint = (max(full(turn), 0.0) * 0.8 + 0.04) * power;
              col = mix(col, vec3(glint), rim); a = mix(a, 1.0, rim);
            }
            }
            /* its shadow on what stands behind it */
            vec2 g = vec2(d.x - own, d.y);
            float cosTip = g.x / max(length(g), 0.0001);
            dark = own > 0.0 ? max(dark, cosTip) : min(dark, cosTip);
            vec2 w = vec2(d.x - mine.y, d.y - MASK);
            darkSteel = w.y > 0.0 && mine.y < 0.0 ? min(darkSteel, w.x / max(length(w), 0.0001)) : darkSteel;
          }
        }
        sum += col; cover += a;
        sumLit += own > 0.0 ? max(bright - dark, 0.0) : max(dark - dim, 0.0);
        sumSteel += max(darkSteel - dim, 0.0);
        cs = cs1; sn = sn1;
      }
      if (k == 0) { lit = sumLit / count; litSteel = sumSteel / count; }
      float ca = cover / count;
      moved = moved * (1.0 - ca) + sum / count;
      veil = veil * (1.0 - ca) + ca;
    }
  }

  /* 3. light on the standing leaves: the upper lip of the window takes its share */
  float lipY = TOP - q.y, lip = lipY / sqrt(lipY * lipY + MASK * MASK);
  float side = 0.62 + 0.38 * smoothstep(0.0, 0.16, room.x + SIDE - abs(q.x));
  vec3 back = vec3(0.0);
  if (open > 0.0) {
    float top = step(0.0, q.y), code = q.y > 0.0 ? still_.x : still_.y;
    float card = outline(vec2(q.x, abs(q.y)), px);
    float e = min(lit, max(lip - dim, 0.0)) * power * side;
    // No two leaves hang quite alike: each shows a little more or less of the lamp.
    float hang = (hash(vec2(cell) * 3.7 + vec2(code, top * 5.0)) - 0.5) * look.y;
    vec3 paint = vec3(0.0);
    if (card > 0.0) {
    paint = printed(code, q, log2(max(px * room.w, 0.06)));
    paint = (paint * (e + look.z) + sheen(HALF + hang, view) * power * look.x * clamp(lit / max(base, 0.001), 0.0, 1.0) * side * (1.0 + 0.16 * tooth(q + code, px)));
    }
    // The upper edge of the standing leaf is lit from above, the lower one of the hanging leaf is not.
    float brim = clamp(1.0 - abs(q.y - 1.0 + 0.004) / max(px, 0.008), 0.0, 1.0) * min(0.010 / max(px, 0.010), 1.0);

    if (card < 1.0) {
    /* behind it the rest of the drum: every leaf stands one step farther round */
    vec3 plastic = mix(leaf, accent, step(0.5, code - 2.0 * floor(code * 0.5 + 0.01)));
    float beyond = max(abs(q.y) - 1.0, 0.0), round_ = asin(min(beyond / DRUM, 1.0)) / STEP;
    float turn = top > 0.5 ? round_ + still_.z : round_ - still_.z, part = fract(turn), size = STEP * DRUM;
    float leafIn = over(room.x - abs(q.x), px);
    float deep = 0.25 + 0.75 * exp(-beyond * 5.0);
    vec3 pile;
    if (top > 0.5) {
      float line = clamp(1.0 - min(part, 1.0 - part) * size / max(px, 0.009), 0.0, 1.0) * min(0.012 / max(px, 0.012), 1.0);
      pile = plastic * (0.35 * e + look.z) + line * full(0.0) * power * 0.55 * smoothstep(0.0, 0.10, lipY);
    } else {
      float under = part * size, reach = under / sqrt(under * under + 0.0016);
      pile = plastic * (max(min(reach, lip) - dim, 0.0) * power * 1.5 + look.z) + 0.02 * power * smoothstep(1.0 - max(px / size, 0.18), 1.0, part);
    }
    pile = mix(pile, plastic * (0.3 * e + look.z) + 0.012 * power, still_.w) * deep;
    pile *= leafIn;
    // The axle shows at both ends of the hinge.
    float pin = over(0.052 - abs(q.y), px) * over(room.x + SIDE - abs(q.x), px);
    float turned = clamp(q.y / 0.052, -1.0, 1.0);
    vec3 rod = steel * (0.15 + 1.6 * power * max(0.0, 0.25 + 0.75 * turned) * base) * side;
    back = mix(mix(pile * step(0.001, beyond), rod * 0.55, pin * (1.0 - step(0.001, beyond))), paint, card);
    } else back = paint;
    back += brim * top * full(0.0) * power * 0.6 * over(room.x - abs(q.x), px);
    /* the cut of the window, where the steel is folded in */
    float wall = pane(q), cut = over(wall, px);
    float lean = q.y > 0.0 ? 0.0 : smoothstep(FOOT - 0.09, FOOT - 0.01, -q.y);
    back = mix(back, steel * (0.03 + lean * full(0.35) * power * 0.9), cut);
  }

  /* 4. the steel face */
  vec3 c = back;
  if (open < 1.0) {
  float bevel = 0.026, onBevel = 1.0 - over(frame - bevel, px);
  vec2 g = vec2(p.x, p.y - (TOP - FOOT) * 0.5) / vec2(room.x + SIDE, (TOP + FOOT) * 0.5);
  float upDown = step(abs(p.x) - (room.x + SIDE), abs(p.y - (TOP - FOOT) * 0.5) - (TOP + FOOT) * 0.5);
  float tilt = HALF + 0.85 * sign(g.y) * upDown;
  vec3 plate = steel * (litSteel * power + look.z) + sheen(HALF, view) * power * look.x * 0.8;
  vec3 fold = steel * (max(full(tilt), 0.0) * power * 1.6 + look.z) + sheen(tilt, view) * power * 0.10;
  c = mix(plate, fold, onBevel);
  // One seam between two rows of modules.
  float seam = abs(fract(at.y + 0.5) - 0.5) * room.z;
  c *= 1.0 - 0.75 * clamp(1.0 - seam / max(px, 0.008), 0.0, 1.0) * min(0.012 / px, 1.0) * inside;
  }

  /* 5. the place of the keyboard: the window it writes into next is framed in the signal colour */
  if (caret.z >= caret.x) {
    vec2 a = vec2(grid.z + caret.x * room.y, grid.w - caret.y * room.z), b = vec2(grid.z + (caret.z + 1.0) * room.y, a.y - room.z);
    vec2 h = abs(P.xy - 0.5 * (a + b)) - 0.5 * abs(b - a) + ${n(F.gapX / 2 - 0.04)};
    float d = max(h.x, h.y), t = max(0.055, 2.0 * px);
    float ring = over(d, px) * over(t - d, px) * caret.w;
    c = mix(c, accent, ring);
  }
  c = mix(c, back, open);
  c = c * (1.0 - veil) + moved;
  c *= 1.0 - 0.55 * off;
  c = mix(c, 0.80 + 0.20 * (1.0 - exp(-(c - 0.80) / 0.20)), step(0.80, c));
  o = vec4(toSrgb(c) + dither(gl_FragCoord.xy), 1.0);
}`;

/* ============================================================================ pieces/flap/type */

/** Every character is printed once on its own layer of a texture; a leaf shows the upper or the lower half of one. */
class FlapType {
  readonly tex: Tex;
  private ids = new Map<string, number>([[FLAP_BLANK, 0]]);
  private names = [FLAP_BLANK];
  private printed = 0;
  private room = 0;
  private g: GL;
  private key = '';
  private font = '';
  private w = 8;
  private h = 8;
  private pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  constructor(g: GL) {
    this.g = g;
    this.tex = { tex: g.gl.createTexture()!, width: 8, height: 8 };
  }
  /** Layer of a character; a new one gets the next free layer. */
  id(ch: string): number {
    let n = this.ids.get(ch);
    if (n === undefined) { n = this.ids.size; if (n > 250) return 0; this.ids.set(ch, n); this.names[n] = ch; }
    return n;
  }
  char(id: number): string { return this.names[id] ?? FLAP_BLANK; }
  get text() { return [...this.ids.keys()].join(''); }
  /** Which characters are waiting for their first print. */
  get fresh() { return [...this.ids.keys()].slice(this.printed).join(''); }

  /** `high` = height of both halves in texels, `wide` = width of a leaf for a height of 1. */
  print(font: string, high: number, wide: number, again: boolean) {
    const { gl } = this.g;
    const h = Math.max(48, Math.min(512, Math.ceil(high / 32) * 32)), w = Math.max(16, Math.round(h * wide));
    const key = `${font} ${w} ${h}`;
    if (key !== this.key || again || this.ids.size > this.room) {
      this.key = key; this.font = font; this.w = w; this.h = h;
      this.printed = 0;
      this.room = Math.min(256, Math.max(64, Math.ceil((this.ids.size + 16) / 32) * 32));
      // Storage is sized anew: some drivers dislike a texture that changes its shape.
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex.tex);
      gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.R8, w, h, this.room, 0, gl.RED, gl.UNSIGNED_BYTE, null);
      this.tex.width = w; this.tex.height = h;
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    if (this.printed === this.ids.size) return;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    [...this.ids].slice(this.printed).forEach(([ch, layer]) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, layer, this.w, this.h, 1, gl.RED, gl.UNSIGNED_BYTE, this.raster(ch)));
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
    this.printed = this.ids.size;
  }

  /** Capitals stand centred on the hinge; a letter too wide for the leaf is set a little narrower, as sign makers did. */
  private raster(ch: string): Uint8Array {
    const { w, h, pen } = this;
    if (pen.canvas.width !== w || pen.canvas.height !== h) { pen.canvas.width = w; pen.canvas.height = h; }
    const out = new Uint8Array(w * h);
    if (!ch.trim()) return out;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, w, h);
    pen.fillStyle = '#fff';
    const measure = (c: string, px: number) => { pen.font = fontAt(this.font, px); return pen.measureText(c); };
    const ink = (m: TextMetrics) => m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    const cap = measure('H', 200), round = measure('O', 200);
    const capHigh = Math.max(0.3, cap.actualBoundingBoxAscent / 200);
    let px = Math.min((0.74 * h) / capHigh, (200 * 0.96 * w) / Math.max(1, ink(cap), ink(round)));
    let base = h / 2 + (capHigh * px) / 2;
    const own = !/^[\x20-\u024f]$/.test(ch.normalize('NFC')[0]);
    if (own) {
      const m = measure(ch, 200), tall = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
      px = 200 * Math.min((isCjk(ch) ? 0.90 * w : 0.84 * w) / Math.max(1, ink(m)), (0.74 * h) / Math.max(1, tall), isCjk(ch) ? (0.94 * w) / 200 : 9);
      base = h / 2 + ((m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2) * (px / 200);
      if (isCjk(ch) && tall < 100) { const box = measure('國', px); base = h / 2 + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2; }
    }
    // An accent has to stay on the leaf: the letter gets a little smaller, its foot stays on the line.
    const high = measure(ch, px).actualBoundingBoxAscent;
    if (high > base - 0.03 * h) px *= (base - 0.03 * h) / high;
    const m = measure(ch, px), wide = ink(m), squeeze = Math.min(1, (0.86 * w) / Math.max(1, wide));
    const under = Math.max(0, base + m.actualBoundingBoxDescent - 0.95 * h);
    pen.setTransform(squeeze, 0, 0, 1, w / 2 - squeeze * ((m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2), base - under);
    pen.fillText(ch, 0, 0);
    const d = pen.getImageData(0, 0, w, h).data;
    // A leaf is printed in one ink: a coloured picture keeps its light and dark.
    let colour = false;
    for (let i = 0; i < d.length && !colour; i += 16) colour = d[i + 3] > 200 && Math.min(d[i], d[i + 1], d[i + 2]) < 200;
    for (let i = 0; i < out.length; i++) {
      const k = i * 4;
      out[i] = colour ? Math.min(1, Math.max(0, (0.3 * d[k] + 0.6 * d[k + 1] + 0.1 * d[k + 2]) / 210) ** 1.4) * d[k + 3] : d[k + 3];
    }
    return out;
  }
  dispose() { this.g.gl.deleteTexture(this.tex.tex); }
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
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

/* ============================================================================ pieces/flap/drum */

const FLAP_DT = 1 / 240;

/** One drum. `path` is the row of leaves that will pass the window, `code` = character * 2 + (1 when the leaf is red). */
interface FlapDrum {
  path: readonly number[];
  /** Leaves turned so far, counted along the path. Whole numbers are where a drum can rest. */
  at: number;
  /** Leaves per second. */
  v: number;
  /** Leaves let go so far; when the last three were, and how long each of them takes to fall. */
  gone: number;
  a: number; b: number; c: number;
  da: number; db: number; dc: number;
  /** The front leaf held away from its stop by a finger, in radians, and how fast it moves. */
  lift: number; dl: number;
}
interface FlapState {
  drums: FlapDrum[];
  hand: { on: boolean; cell: number; from: number; y: number; x: number; pull: boolean; fast: number };
  text: string;
  /** Everything in more of a hurry than usual. */
  rush: number;
}
const flapClone = (s: FlapState): FlapState => ({ drums: s.drums.map((d) => ({ ...d })), hand: { ...s.hand }, text: s.text, rush: s.rush });
const flapDrum = (code: number): FlapDrum => ({ path: [code], at: 0, v: 0, gone: 0, a: -9, b: -9, c: -9, da: 0.1, db: 0.1, dc: 0.1, lift: 0, dl: 0 });

/** A leaf leaves its stop when the drum has gone this far. */
const FLAP_LET = 0.1;

/**
 * The fall of one leaf, worked out once: gravity on a plate that hangs on its edge, the push of the drum, the air
 * it has to move aside, the stop, one small bounce. Angle by time, where time 1 is the slap.
 */
const flapFall = (() => {
  const n = 400, out = new Float32Array(n + 1), dt = 1 / 4000;
  const run = (put?: (t: number, a: number) => void) => {
    let a = 0.02, v = 2.6, hits = 0, first = 0;
    for (let i = 0; i < 4000; i++) {
      v += (420 * Math.sin(a) - 0.115 * v * Math.abs(v)) * dt;
      a += v * dt;
      if (a >= Math.PI) { a = Math.PI; v *= hits++ ? 0 : -0.115; first ||= i * dt; if (hits > 1) v = 0; }
      put?.(i * dt, a);
    }
    return first;
  };
  const slap = run();
  run((t, a) => { const k = Math.round((t / slap) * (n / 2)); if (k <= n) out[k] = a; });
  out[0] = 0;
  return out;
})();
const flapAngle = (p: number) => {
  if (p <= 0) return 0;
  const k = p * 200;
  if (k >= 400) return Math.PI;
  const i = Math.floor(k);
  return flapFall[i] + (flapFall[i + 1] - flapFall[i]) * (k - i);
};
/** The time at which a falling leaf passes an angle. */
const flapWhen = (a: number) => { let i = 0; while (i < 200 && flapFall[i] < a) i++; return i / 200; };

interface FlapWorks {
  count: number;
  /** Leaves per second of a sound motor. */
  speed: number;
  /** Seconds from letting go to the slap. */
  fall: number;
  seed: number;
  start: () => string;
  /** What a cell should show for a text, or nothing if it is not concerned. */
  aim(text: string): Int32Array;
  /** The leaves from one to another in the order they hang on the drum. */
  run(from: number, to: number, text: string, cell: number, round: boolean): number[];
  /** Orders without a hand: from the page, or from the score. */
  told(t: number, s: FlapState, set: (text: string) => void, home: (cell: number) => void): void;
  /** The finger of the film: a pull on one cell, 0 = away, 1 = over the top. */
  finger(t: number): { cell: number; pull: number } | null;
  /** Where a point of the stage lies on the board: cell, and height above its hinge in leaves. */
  spot(x: number, y: number, t: number): { cell: number; y: number; x: number };
}

function flapWorld(w: FlapWorks) {
  /** Motors out of the same box are not equally strong. */
  const motor = Float32Array.from({ length: w.count }, (_, i) => 0.92 + 0.16 * hash(i + 1, w.seed, 5));
  const init = (): FlapState => {
    const text = w.start();
    return { drums: Array.from(w.aim(text), (c) => flapDrum(Math.max(0, c))), hand: { on: false, cell: -1, from: 0, y: 0, x: 0, pull: false, fast: 0 }, text, rush: 1 };
  };
  /** Leaves that have been let go stay as they are; what follows them is hung anew. */
  const route = (d: FlapDrum, more: number[]) => {
    const keep = Math.max(0, d.gone - 3);
    d.path = [...d.path.slice(keep, d.gone + 1), ...more];
    d.at -= keep;
    d.gone -= keep;
  };
  const goal = (d: FlapDrum) => d.path[d.path.length - 1];
  const send = (s: FlapState, text: string) => {
    const aim = w.aim(text);
    let moved = false;
    for (let i = 0; i < w.count; i++) {
      const d = s.drums[i];
      if (aim[i] < 0 || aim[i] === goal(d)) continue;
      moved = true;
      route(d, w.run(d.path[d.gone], aim[i], text, i, false));
    }
    // Typed past the last cell: nothing to show for it but the last leaf, which shrugs.
    if (!moved && text === s.text) { const d = s.drums[w.count - 1]; if (d.at >= d.path.length - 1) d.dl = 9; }
    s.text = text;
  };
  const round = (s: FlapState, i: number, hurry: number) => {
    const d = s.drums[i], left = d.path.length - 1 - d.gone;
    if (left < 6) route(d, [...d.path.slice(d.gone + 1), ...w.run(goal(d), goal(d), s.text, i, true)]);
    d.v = Math.max(d.v, w.speed * hurry);
  };
  /** A fast drum throws its leaves; still, none lands before the one in front of it. `part` = how much of the way is behind it. */
  const letGo = (d: FlapDrum, t: number, part = 0) => {
    const slap = d.a + d.da;
    d.c = d.b; d.dc = d.db; d.b = d.a; d.db = d.da;
    d.da = Math.max(Math.min(w.fall, 2.5 / Math.max(d.v, 1)), slap - t + 0.004);
    d.a = t - part * d.da;
    d.gone++;
  };

  const advance = (s: FlapState, t: number, input: InputTrack) => {
    w.told(t, s, (text) => send(s, text), (i) => { route(s.drums[i], w.run(s.drums[i].path[s.drums[i].gone], 0, s.text, i, true)); });
    /* the finger */
    const q = input.at(t), h = s.hand;
    let held = -1, want = 0;
    const film = w.finger(t);
    if (q.down) {
      const p = w.spot(q.x, q.y, t);
      h.fast += (Math.hypot(p.x - h.x, p.y - h.y) / FLAP_DT - h.fast) * 0.05;
      if (!h.on) { h.on = true; h.cell = p.cell; h.from = p.y; h.pull = p.y > 0; h.fast = 0; }
      else if (p.cell !== h.cell) {
        // Across the cells: every leaf that is brushed goes over, and its drum goes round.
        if (p.cell >= 0) round(s, p.cell, clamp(0.5 + h.fast * 0.06, 0.6, 1.9));
        if (h.cell >= 0 && s.drums[h.cell].lift > 0.25) round(s, h.cell, 1);
        h.cell = p.cell; h.pull = false;
      }
      h.x = p.x; h.y = p.y;
      if (h.cell >= 0 && (h.pull || Math.abs(p.y - h.from) < 0.2)) {
        held = h.cell;
        want = h.pull ? 0.3 + Math.max(0, h.from - p.y) * (1.5 / Math.max(0.35, h.from)) : 0.16;
      }
    } else { h.on = false; h.cell = -1; }
    if (film && film.pull > 0) { held = film.cell; want = film.pull * 1.75; }

    /* the drums */
    for (let i = 0; i < w.count; i++) {
      const d = s.drums[i], end = d.path.length - 1, still = d.at >= end;
      if (held === i && still) {
        d.dl = (want - d.lift) * 45;
        d.lift += d.dl * FLAP_DT;
        if (d.lift > 1.45) {
          // Over the top: it falls on by itself and has pulled the drum along.
          round(s, i, 2.1);
          letGo(d, t, flapWhen(d.lift));
          d.at = d.gone - 1 + FLAP_LET;
          d.lift = d.dl = 0;
          h.pull = false; h.cell = -1;
        }
        continue;
      }
      if (d.lift > 0 || d.dl > 0) {
        d.dl -= (still ? 60 : 300) * FLAP_DT * 2.4;
        d.lift += d.dl * FLAP_DT;
        if (d.lift <= 0) { d.lift = 0; d.dl = d.dl < -2.2 ? -d.dl * 0.16 : 0; }
      }
      if (still) continue;
      const left = end - d.at;
      // However long the way, nobody waits longer than a few seconds; the last leaves come one by one.
      // A drum that was thrown by hand coasts until the brake takes it.
      const pace = Math.max(w.speed, end / 3.1) * s.rush * motor[i] * (0.34 + 0.66 * smooth(0.2, 3.4, left));
      d.v += (pace - d.v) * (1 - Math.exp(-FLAP_DT / (pace > d.v ? 0.05 : left > 6 ? 0.4 : 0.07)));
      d.at = Math.min(end, d.at + d.v * FLAP_DT);
      while (d.gone < end && d.at >= d.gone + FLAP_LET) { letGo(d, t); d.lift = d.dl = 0; }
      if (d.at >= end) { d.at = end; d.v = 0; }
    }
  };
  /** The leaf that stands behind a letter at rest. */
  const after = (code: number, text: string, cell: number) => w.run(code, code, text, cell, true)[0] ?? code;
  return { init, advance, clone: flapClone, after };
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

/* ================================================================================= pieces/flap */

/**
 * Flap: a split-flap board. Every cell is a drum with all its leaves; to get from one letter to another it has to turn
 * through the letters between, so near ones arrive early and far ones late: the rhythm is the alphabet's own.
 * Set the value, type on it, or drag a finger across it.
 */
const params = {
  ...controlParams,
  value: text('A FIRST\nM LATER\nZ LAST', '文字', { max: 160, multiline: true, hint: '換行或 | 換到下一列；字母表沒有的字會自動加一片' }),
  rows: num(0, '列數', { min: 0, max: 8, step: 1, hint: '0 = 依文字；放進產品時請固定' }),
  cols: num(0, '每列格數', { min: 0, max: 28, step: 1, hint: '0 = 依文字；放不下的字會換列' }),
  align: pick('left', '對齊', { left: '靠左', center: '置中', right: '靠右' }),
  alphabet: text('A–Z 0–9 .:/-', '字母表', { max: 90, hint: '翻牌的順序，也決定誰先到；A–Z 表示範圍' }),
  pace: num(26, '翻動速度', { min: 12, max: 40, step: 1, unit: '片/秒' }),
  mark: pick('cell', '紅色翻牌', { cell: '字母表上最遠的一格', row: '最後一列', run: '只在翻動時', none: '不用' }),
  font: font('700 "Helvetica Neue", Helvetica, Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  ink: color('#f4f4f2', '字的顏色'),
  leaf: color('#0c0c0c', '翻牌顏色', { hint: '外框的鋼板跟著它深淺' }),
  accent: color('#f0240a', '強調色', { hint: '紅色翻牌和鍵盤所在的格子' }),
};
type FlapOptions = Values<typeof params>;

/** How far along the drum a character hangs. Decides who arrives last. */
const flapFar = (o: FlapOptions) => {
  const { latin, han } = flapDrums(flapLetters(o.alphabet), o.value);
  return { size: latin.length, of: (ch: string) => Math.max(latin.indexOf(ch), han.indexOf(ch), 0) };
};

function score(o: FlapOptions & CommonOptions, units: number): Score {
  const far = flapFar(o), all = graphemes(flapAccept(o.value, { ...o, live: false })).map(far.of);
  const run = (n: number) => 0.2 + n / Math.max(o.pace, n / 3.1);
  const top = Math.max(1, ...all), rest = [...all].sort((a, b) => b - a)[1] ?? 0;
  const each = Math.min(0.44, 1.2 / Math.max(1, units)), first = 0.16, quiet = first + each * (Math.max(1, units) - 1) + run(rest);
  const last = Math.max(first + 0.3, quiet - run(top) * 0.42), land = Math.max(quiet, last + run(top));
  const flick = land + 1.65, home = flick + 0.24 + run(far.size) - 0.36, hold = home + 0.12, end = hold + 1.55;
  const out = Math.min(quiet, land - 0.5);
  return {
    tracks: {
      call: { label: '逐列送出', each, keys: [{ t: 0, v: 0, e: 'hold' }, { t: first, v: 1 }] },
      last: { label: '最遠的一格', count: 1, keys: [{ t: 0, v: 0, e: 'hold' }, { t: last, v: 1 }] },
      pull: { label: '鏡頭後退', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: first + 0.36, v: 0.035, e: [0.62, 0.02, 0.16, 1] }, { t: out + 0.2, v: 0.985, e: 'linear' }, { t: hold, v: 1.02, e: [0.7, 0, 0.2, 1] }, { t: end - 0.12, v: 0 },
      ] },
      lamp: { label: '燈從側光到正光', count: 1, keys: [
        { t: 0, v: 0, e: [0.6, 0, 0.3, 1] }, { t: out, v: 1, e: 'linear' }, { t: hold + 0.1, v: 1, e: [0.6, 0, 0.3, 1] }, { t: end - 0.1, v: 0 },
      ] },
      finger: { label: '撥一下', count: 1, keys: [{ t: flick, v: 0, e: [0.5, 0, 0.7, 0.6] }, { t: flick + 0.26, v: 1, e: 'hold' }, { t: flick + 0.3, v: 0 }] },
      wave: { label: '全部歸零', count: 1, keys: [{ t: hold, v: 0, e: 'linear' }, { t: hold + 0.36, v: 1 }] },
      orbit: { label: '鏡頭側移', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end - 0.1, v: 0 }] },
    },
    marks: [{ t: last, label: '只剩一格' }, { t: land, label: '到齊' }, { t: flick, label: '撥一下' }, { t: hold, label: '歸零' }],
    hold,
    end,
  };
}

interface FlapView { eye: number[]; r: number[]; u: number[]; f: number[]; tan: number; far: number }

function mount(host: Host<FlapOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const board = g.program(quadVert, flapFrag);
  const type = new FlapType(g);
  const cells = { tex: gl.createTexture()!, width: 1, height: 1 };
  let data = new Float32Array(16);

  /* The board: `cols` x `rows` carry the text, the rest of the wall is blank cells around them. */
  let cols = 1, rows = 1, wide = 1, high = 1, left = 0, up = 0, half = 0.7, across = 1;
  const down = flapForm.top + flapForm.foot + flapForm.gapY;
  let macro = [0, 0], star = 0, words = '';
  let sim: Sim<FlapState> | null = null, world: ReturnType<typeof flapWorld> | null = null;
  let simKey = '', leaving = true, skip = '';

  /** Everything a text asks of the board, kept for the last few texts. */
  interface FlapAsk { place: FlapPlace; aim: Int32Array; latin: string[]; han: string[]; far: number }
  const asked = new Map<string, FlapAsk>();
  const ask = (value: string): FlapAsk => {
    let hit = asked.get(value);
    if (hit) return hit;
    const o = host.opts, { latin, han } = flapDrums(flapLetters(o.alphabet), value);
    const place = flapPlace(value, cols, rows, o.align), aim = new Int32Array(wide * high);
    let far = -1, most = 0, foot = -1;
    place.cells.forEach((ch, i) => {
      const n = Math.max(latin.indexOf(ch), han.indexOf(ch));
      if (n > 0 && n >= most) { most = n; far = i; }
      if (n > 0) foot = Math.floor(i / cols);
    });
    place.cells.forEach((ch, i) => {
      const red = ch !== FLAP_BLANK && ((o.mark === 'cell' && i === far) || (o.mark === 'row' && Math.floor(i / cols) === foot));
      aim[seat(i)] = type.id(ch) * 2 + (red ? 1 : 0);
    });
    if (asked.size > 24) asked.clear();
    asked.set(value, (hit = { place, aim, latin, han, far: far < 0 ? seat(((rows - 1) >> 1) * cols + (cols >> 1)) : seat(far) }));
    return hit;
  };
  /** From a place in the text to a place on the wall. */
  const seat = (i: number) => (up + Math.floor(i / cols)) * wide + left + (i % cols);

  const settings = () => ({ ...host.opts });
  const heard = (t: number): string => {
    const s = host.input.signals;
    for (let i = s.length - 1; i >= 0; i--) if (s[i].t <= t) return String(s[i].value);
    return words;
  };

  function build() {
    const o = host.opts, live = host.live, aspect = host.width / host.height;
    words = flapAccept(o.value, settings());
    half = 0.70;
    const step = () => 2 * (half + flapForm.side) + flapForm.gapX;
    ({ cols, rows } = flapSize(settings(), words, (aspect * down) / step()));
    if (live) half = clamp((((rows * down + 0.36) * aspect - 0.36) / cols - 2 * flapForm.side - flapForm.gapX) / 2, 0.47, 0.74);
    across = step();
    left = up = 0;
    if (!live) {
      // The wall goes on past every edge of the picture.
      const v = frameHeight(aspect);
      left = Math.max(1, Math.ceil(((v * aspect) / across - cols) / 2 + 0.6));
      up = Math.max(1, Math.ceil((v / down - rows) / 2 + 0.6));
    }
    wide = cols + 2 * left; high = rows + 2 * up;
    asked.clear();
    data = new Float32Array(wide * high * 16);
    cells.width = wide * 4; cells.height = high;
    gl.bindTexture(gl.TEXTURE_2D, cells.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, cells.width, high, 0, gl.RGBA, gl.FLOAT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    const a = ask(words);
    star = a.far;
    // The camera begins on the two neighbours that have the longest way to go.
    const n = (i: number) => Math.max(a.latin.indexOf(a.place.cells[i]), a.han.indexOf(a.place.cells[i]), 0);
    let best = -1, pair = Math.max(0, (cols >> 1) - 1);
    for (let i = 0; i < cols * rows; i++) if (i % cols < cols - 1 && Math.min(n(i), n(i + 1)) > best) { best = Math.min(n(i), n(i + 1)); pair = i; }
    macro = [((pair % cols) + 1 - cols / 2) * across, (rows / 2 - Math.floor(pair / cols) - 0.5) * down];
    simKey = ''; skip = '';
  }
  const frameHeight = (aspect: number) => (host.live ? Math.max(rows * down + 0.36, (cols * across + 0.36) / aspect) : Math.max(rows * down + 1.15, (cols * across + 1.1) / aspect));

  /* ---- camera ---- */
  const view = (t: number): FlapView => {
    const aspect = host.width / host.height, whole = frameHeight(aspect);
    let cx = 0, cy = 0, tall = whole, yaw = 0, pitch = 0, tan = 0.07;
    if (!host.live) {
      const s = host.score, p = at(s, 'pull', t), k = 1 - clamp(p), w = at(s, 'orbit', t);
      const near = Math.min(2.55, (3.3 * across) / aspect + 0.9);
      tall = whole * (near / whole) ** (1 - p);
      // Moving out along the line of sight: the place slides as the picture grows.
      const share = (tall - near) / Math.max(whole - near, 0.001);
      cx = mix(macro[0], 0, share); cy = mix(macro[1] + 0.02, 0, share);
      yaw = mix(-0.09 + 0.12 * w, 0.52 + 0.06 * w, k * k * (3 - 2 * k));
      pitch = mix(0.03, 0.42, k * k * (3 - 2 * k));
      tan = 0.2;
    }
    const far = tall / 2 / tan, cp = Math.cos(pitch), sp = Math.sin(pitch), cw = Math.cos(yaw), sw = Math.sin(yaw);
    const f = [-sw * cp, sp, -cw * cp];
    return { eye: [cx - f[0] * far, cy - f[1] * far, -f[2] * far], f, r: [cw, 0, -sw], u: [sw * sp, cp, cw * sp], tan, far };
  };
  const spot = (x: number, y: number, t: number) => {
    const v = view(host.live ? 0 : Math.min(t, host.score.hold)), a = (x * 2 - 1) * v.tan * (host.width / host.height), b = (1 - y * 2) * v.tan;
    const d = [0, 1, 2].map((i) => v.f[i] + v.r[i] * a + v.u[i] * b), k = (flapForm.mask - v.eye[2]) / d[2];
    const px = v.eye[0] + d[0] * k + (wide * across) / 2, py = (high * down) / 2 - v.eye[1] - d[1] * k;
    const c = Math.floor(px / across), r = Math.floor(py / down);
    return { cell: c >= 0 && r >= 0 && c < wide && r < high ? r * wide + c : -1, x: px, y: flapForm.top + flapForm.gapY / 2 - (py - r * down), row: r, col: c };
  };

  /* ---- the drums ---- */
  function wake() {
    const o = host.opts, s = host.score, live = host.live;
    const key = JSON.stringify([o.pace, o.seed, live, leaving, live ? 0 : s.tracks, s.hold]);
    if (key === simKey) return;
    simKey = key;
    /** In the film the text comes in portions: '#2' = two rows without the last cell, '#2!' = all of it. */
    const real = (value: string) => (live ? value : words);
    /** The last wave runs inwards and closes where the film began. 0 = first, 1 = last. */
    const late = Float32Array.from({ length: wide * high }, (_, i) => Math.hypot(((i % wide) + 0.5 - wide / 2) * across - macro[0], (high / 2 - Math.floor(i / wide) - 0.5) * down - macro[1]));
    const rim = Math.max(...late), core = Math.min(...late);
    late.forEach((v, i) => { late[i] = (rim - v) / Math.max(rim - core, 1); });
    world = flapWorld({
      count: wide * high, speed: o.pace, fall: 0.1, seed: o.seed, spot,
      start: () => (live ? words : '#0'),
      aim(value) {
        const full = ask(real(value)).aim;
        if (live) return full;
        const n = parseInt(value.slice(1), 10), last = value.endsWith('!');
        return full.map((c, i) => (i === star ? (last ? c : 0) : Math.floor(i / wide) - up < n ? c : 0));
      },
      run(from, to, value, cell, round) {
        const { latin, han, far } = ask(real(value)), a = type.char(from >> 1), b = type.char(to >> 1);
        if (from === to && !round) return [];
        if (a === b && !round) return [to]; // the same letter in the other colour hangs right beside it
        const list = b === FLAP_BLANK ? (han.includes(a) && a !== b ? han : latin) : latin.includes(b) ? latin : han;
        const n = list.length, i0 = Math.max(0, list.indexOf(a)), i1 = Math.max(0, list.indexOf(b));
        const steps = ((i1 - i0 + n - 1) % n) + 1, out: number[] = [];
        const red = (to & 1) || (to === 0 && from & 1) || (o.mark === 'run' && (cell === far || (round && live))) ? 1 : 0;
        for (let k = 1; k <= steps; k++) out.push(k === steps ? to : type.id(list[(i0 + k) % n]) * 2 + red);
        return out;
      },
      told(t, state, set, home) {
        if (live) { for (const q of host.input.sent(t - FLAP_DT, t)) set(String(q.value)); return; }
        let n = 0;
        while (n < rows && at(s, 'call', t, n) >= 0.5) n++;
        const token = `#${n}${at(s, 'last', t) >= 0.5 ? '!' : ''}`;
        const wave = leaving ? at(s, 'wave', t) : 0;
        if (wave <= 0) { if (token !== state.text) set(token); return; }
        state.rush = 1.62;
        const was = at(s, 'wave', t - FLAP_DT);
        late.forEach((v, i) => { if (v <= wave && (v > was || was <= 0)) home(i); });
      },
      finger: (t) => { const p = live ? 0 : at(s, 'finger', t); return p > 0 ? { cell: star, pull: p } : null; },
    });
    sim = new Sim<FlapState>({ dt: FLAP_DT, every: 60, ...world }, host.input);
  }

  /** Drums to numbers the shader understands: what stands, and up to three leaves on their way, youngest first. */
  let active = false;
  function pose(state: FlapState, t0: number, t1: number, open: number): string {
    active = false;
    let sign = '';
    state.drums.forEach((d, i) => {
      const k = i * 16, turn = d.at - Math.floor(d.at);
      let n = 0, under = d.gone;
      data.fill(-1, k + 4, k + 16);
      const leaf = (front: number, back: number, a0: number, a1: number) => { active = true; const p = k + 4 + 4 * n++; data[p] = front; data[p + 1] = back; data[p + 2] = a0; data[p + 3] = a1; };
      let top = d.path[d.gone];
      if (d.lift > 0.004) {
        const next = d.path[d.gone + 1] ?? world!.after(d.path[d.gone], state.text, i);
        const swing = d.dl * open * 0.5;
        leaf(top, next, clamp(d.lift - swing, 0.001, 1.6), clamp(d.lift + swing, 0.002, 1.6));
        top = next;
      }
      ([[d.a, d.da], [d.b, d.db], [d.c, d.dc]] as const).forEach(([at_, time], j) => {
        const from = d.gone - 1 - j;
        if (from < 0 || n > 2) return;
        const a0 = flapAngle((t0 - at_) / time), a1 = flapAngle((t1 - at_) / time);
        if (Math.min(a0, a1) >= Math.PI - 1e-4) return;
        under = from;
        leaf(d.path[from], d.path[from + 1], Math.min(a0, a1), Math.max(a0, a1));
      });
      data[k] = top; data[k + 1] = d.path[under]; data[k + 2] = turn; data[k + 3] = smooth(0.25, 0.8, d.v * open);
      if (host.live) sign += `${top} ${d.path[under]} ${turn.toFixed(3)} ${n ? data.slice(k + 4, k + 4 + 4 * n).join() : ''};`;
    });
    return sign;
  }

  /* ---- the keyboard ---- */
  const parent = host.root.parentElement!;
  const field = () => (host.live ? parent.querySelector('input') : null);
  /** The cell a position in the string belongs to. */
  const cellOf = (value: string, i: number): [number, number] => {
    const { seats } = ask(value).place, here = seats.find((q) => q.from <= i && i < q.to);
    if (here) return [here.col, here.row];
    const before = value[i - 1] === FLAP_BREAK ? undefined : [...seats].reverse().find((q) => q.to <= i);
    if (before) return [Math.min(cols - 1, before.col + 1), before.row];
    const row = Math.min(rows - 1, flapPlace(`${value.slice(0, i)}X`, cols, 99, 'left').seats.pop()!.row), a = host.opts.align;
    return [a === 'left' ? 0 : a === 'right' ? cols - 1 : cols >> 1, row];
  };
  /** On a board a letter takes the place of the one that is there. */
  const overtype = (e: Event) => {
    const f = field(), i = e as InputEvent;
    if (!f || e.target !== f || i.inputType !== 'insertText' || f.selectionStart !== f.selectionEnd) return;
    const c = f.selectionStart ?? 0, next = graphemes(f.value.slice(c))[0];
    if (next && next !== FLAP_BREAK) f.setSelectionRange(c, c + next.length);
  };
  let pressed = [0, 0];
  const down_ = (e: PointerEvent) => { pressed = [e.clientX, e.clientY]; };
  /** A tap puts the keyboard into the cell under the finger. */
  const tapped = (e: PointerEvent) => {
    if (!host.live || Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) > 8) return;
    const r = parent.getBoundingClientRect(), p = spot((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, 0);
    setTimeout(() => {
      const f = field();
      if (!f || document.activeElement !== f) return;
      const { seats } = ask(f.value).place, row = clamp(p.row, 0, rows - 1), line = seats.filter((q) => q.row === row);
      const hit = line.find((q) => q.col >= p.col), end = line.length ? line[line.length - 1].to : f.value.length;
      const c = hit ? hit.from : end;
      f.setSelectionRange(c, c);
      host.invalidate();
    }, 0);
  };
  const moved = () => { if (host.live && host.focused) host.invalidate(); };
  parent.addEventListener('beforeinput', overtype, true);
  parent.addEventListener('pointerdown', down_);
  parent.addEventListener('pointerup', tapped);
  document.addEventListener('selectionchange', moved);

  const print = (again: boolean) => {
    const o = host.opts, fresh = type.fresh;
    if (fresh.trim()) host.needFont(o.font, fresh);
    const near = host.live ? frameHeight(host.width / host.height) : 2.55;
    type.print(o.font, ((2 * host.height * Math.min(2, window.devicePixelRatio || 1)) / near) * (host.live ? 1.1 : 0.85), half, again);
  };

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, `H${o.value}${o.alphabet}`);
      if (['*', 'size', 'value', 'rows', 'cols', 'align', 'alphabet', 'mark', 'live'].some((k) => changed.has(k))) build();
      const { latin, han } = ask(words);
      latin.forEach((c) => type.id(c)); han.length > 1 && han.forEach((c) => type.id(c));
      print(changed.has('font') || changed.has('*'));
      skip = '';
      return rows;
    },
    onInput: (t) => sim?.forget(t),
    grab: (x, y) => !host.live || spot(x, y, 0).cell >= 0,
    value: heard,
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s, live } = host;
      if (!live && clock > s.hold && leaving !== (t === clock)) leaving = t === clock;
      wake();
      const state = sim!.at(clock), open = 0.5 / 24;
      const sign = pose(state, clock - open / 2, clock + open / 2, open);
      const f = live && host.focused ? field() : null;
      let caret = [0, 0, -1, 0];
      if (f) {
        const v = heard(clock), a = f.selectionStart ?? v.length, b = f.selectionEnd ?? a;
        const [c0, r0] = cellOf(v, a), [c1, r1] = b > a ? cellOf(v, b - 1) : [c0, r0];
        caret = r1 === r0 ? [c0, r0, c1, 1] : [0, r0, cols - 1, r1 - r0 + 1];
      }
      print(false);
      const W = g.canvas.width, H = g.canvas.height;
      if (live && !still) {
        const now = `${sign}${caret}${W}${H}${o.disabled}`;
        if (now === skip) return; // the drums stand, only the clock is running
        skip = now;
      } else skip = '';
      gl.bindTexture(gl.TEXTURE_2D, cells.tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, wide * 4, high, gl.RGBA, gl.FLOAT, data);

      const cam = view(t), l = live ? 1 : at(s, 'lamp', t), k = 1 - clamp(live ? 1 : at(s, 'pull', t));
      const from = mix(0.10, 0.30, l), to = mix(0.72, 1.08, l), base = Math.cos(from) - Math.cos(to);
      const tone = linear(o.leaf).slice(0, 3), blackness = 1 - Math.max(...tone);
      const reach = Math.max(cols * across, 6);
      g.begin(null);
      g.blend('off');
      board.use({
        cells, type: type.tex, grid: [wide, high, (-wide * across) / 2, (high * down) / 2],
        room: [half, across, down, type.tex.height / 2],
        eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f,
        lens: [(cam.tan * W) / H, cam.tan, (2 * cam.tan) / H, 0.010 * k * k], focus: cam.far, samples: still ? 16 : quality > 0.8 ? 7 : quality > 0.4 ? 5 : 4, busy: active ? (still ? 3 : 2) : 0,
        lamp: [from, to, mix(0.80, 0.98, l) / base, mix(0.34, 0.42, l)],
        pool: live ? [0, 0, 0.02, 0.02] : [mix(macro[0] - 0.8, -0.12 * reach, l), mix(macro[1] + 0.9, 0.35 * down, l), mix(0.30, 0.86 / reach, l), mix(0.22, Math.min(0.13, 0.95 / (rows * down)), l)],
        flag: live ? [1, 0, 1e3, 1] : [0.94, -0.34, mix(-4 * k, 0, l) + (cols * across) / 2 + 0.55 * down + mix(0.9, -0.3, at(s, 'orbit', t)) + 12 * k, 0.55],
        ink: linear(o.ink).slice(0, 3), leaf: tone, accent: linear(o.accent).slice(0, 3),
        steel: tone.map((c) => c * 0.62 + 0.012 * blackness), off: o.disabled ? 1 : 0, look: [live ? 0.019 : mix(0.045, 0.028, l), mix(0.10, 0.07, l), 0.012],
        caret,
      });
      g.draw();
    },
    dispose() {
      parent.removeEventListener('beforeinput', overtype, true);
      parent.removeEventListener('pointerdown', down_);
      parent.removeEventListener('pointerup', tapped);
      document.removeEventListener('selectionchange', moved);
      gl.deleteTexture(cells.tex);
      type.dispose();
      g.dispose();
    },
  };
}

const flap = define({
  id: 'flap',
  params,
  score,
  mount,
  poster: 0.6,
  ratio: 0.4,
  interactive: 'press',
  touch: 'pan-y',
  settle: 4.2,
  control: control<FlapOptions & CommonOptions>({
    kind: 'text',
    label: () => '翻牌顯示器',
    accept: (typed, o) => flapAccept(typed, o),
  }),
  say: (o) => `翻牌顯示器：${o.value.replace(/\s*[\n|]\s*/g, '，').trim()}`,
});

export type { Piece, ScoreEdit, Key, Ease };
export { flap };
