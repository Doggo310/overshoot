/**
 * 熾鐵  Temper
 * 鋼字由內燒到近白，一道水線劈過，黑色鐵皮崩落，露出亮鋼。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { temper } from './temper';
 *   const piece = temper('#stage', { text: 'HOT' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 temper.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={temper} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.78:1。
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
 * 軌道　heat 加熱、jet 水線、front 熱鋒、lamp 主燈、sweep 柔光箱、orbit 鏡頭側移、camera 鏡頭距離、bath 水面起伏
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 三到五個粗體大寫字最好：筆畫越厚，中心和邊緣的溫差越明顯。細字燒得均勻，但涼得快。
 * · 溫度是真的在鋼上擴散，顏色照黑體輻射換算；改最高溫度，整段的顏色和周圍受光都會跟著變。
 * · 關閉退場時停在亮鋼。之後用手加熱，燒過的地方會留下草黃到藍的回火色。
 * · 背景是鋼板和水面，不能去背；要換底色請改鐵皮顏色。
 *
 * 選項
 *   text         'HOT'                 文字，最多 40 字          文字：可換行；直幅會自動疊成幾行
 *   font         字重與字體名稱                                  字體
 *                '800 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   ground       '#0a0a0a'             顏色                      鐵皮顏色：字與鋼板表面氧化皮的底色
 *   heat         1180                  780–1320 °C               最高溫度：780 暗紅，1000 橙，1200 以上接近白
 *   conduct      0.55                  0–1                       導熱：低：熱留在原地；高：很快散到整個字
 *   relief       0.11                  0.02–0.24 em              字的高度
 *   flake        0.11                  0.05–0.4 em               鱗片大小
 *   quench       -97                   -180–180 °                水線方向：水掃過去的方向：-90 由上往下，0 由左往右
 *   temper       0.65                  0–1                       回火色：裸鋼重新受熱時由草黃轉藍的彩度
 *   glow         1                     0–2                       輻射光：熱字照在鋼板上的光
 *   shimmer      0.6                   0–1.5                     熱浪：熱空氣讓後方晃動的程度
 *   light        152                   -180–180 °                主燈方向：貼著鋼板打過來的方向：90 = 上，180 = 左
 *   shutter      180                   0–360 °                   快門角度：水線和鱗片的動態模糊，0 = 關閉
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

const nobody: Touch = { t: 0, x: 0.5, y: 0.5, down: false, over: false };

class InputTrack {
  touches: Touch[] = [];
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
  get last(): number {
    return this.touches.length ? this.touches[this.touches.length - 1].t : 0;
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
  /** The picture in a `media` option, cropped to the stage. For pieces defined with `media: mediaKit`. */
  plate(key: string): Plate;
  /** Ask for a redraw while paused. */
  invalidate(): void;
}

interface Renderer {
  /** Size, options or fonts changed. Rebuild what depends on them; return the number of staggered units. */
  layout(changed: ReadonlySet<string>): number;
  draw(f: Frame): void;
  /** Is there something to grab at this point (fractions of the stage)? Without it the whole stage reacts. */
  grab?(x: number, y: number): boolean;
  /** Input changed from this moment on: forget whatever was simulated after it. */
  onInput?(t: number): void;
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
  /** What a screen reader hears. */
  say(o: Values<P> & CommonOptions): string;
}

type OptionsOf<P extends Params> = Partial<Values<P>> & Partial<CommonOptions> & { score?: ScoreEdit };
type PieceEvent = 'play' | 'pause' | 'end' | 'loop' | 'tick' | 'change' | 'take' | 'ready' | 'fail' | 'recover';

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
    let held = false; // paused or seeked on purpose: autoplay keeps its hands off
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
    const length = () => (score ? Math.max(opts.exit && !takeEnd ? score.end : score.hold, takeEnd) : 0);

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
      plate(key) {
        const p = plates!.get(key, (opts as Record<string, unknown>)[key] as Media, width, height, sharp());
        if (p.wait) fonts.push(p.wait);
        return p;
      },
      invalidate: () => wake(),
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
      if (!takeEnd) input.touches = def.demo ? def.demo(opts, score) : [];
      voice.textContent = def.say(opts);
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
        if (plates) extra?.swap(plates, host.plate('from').canvas, host.plate('to').canvas, width, height, baseDpr(), t, score.hold * (def.poster ?? 0.5), score.hold, score.end);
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
      try { renderer.draw({ t: opts.exit && !takeEnd ? t : Math.min(t, score.hold), clock: t, still, quality: asked }); }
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
        const end = length();
        if (time >= end) {
          time = end;
          if (opts.loop) {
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
      held = false;
      if (posing || (score && time >= length() - 1e-3)) { time = 0; resting = 0; }
      posing = false;
      playing = true;
      before = 0;
      if (visible) start(frame);
      emit('play');
    };
    const pause = () => {
      begun = held = true;
      if (!playing) return;
      playing = false;
      wake();
      emit('pause');
    };
    const seek = (t: number, at = false) => {
      begun = held = true;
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
    const dropTake = () => {
      takeEnd = 0;
      loaded = false;
      pending.add('take'); // brings the demo pass back
      renderer?.onInput?.(0);
      wake();
    };

    /* ---- gestures become recordings ---- */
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
        if (!at || !renderer || !opts.interactive) return;
        const first = !takeEnd;
        if (first) {
          // First contact: the demo pass is kept up to now, the visitor owns the rest.
          if (score) time = Math.min(time, score.hold);
          input.touches = input.touches.filter((q) => q.t < time);
        }
        loaded = false;
        resting = 0;
        posing = false;
        takeEnd = time + (def.settle ?? 2);
        if (first) emit('take');
        input.record({ t: time + 1e-4, ...at, down, over });
        renderer.onInput?.(time);
        if (!playing) { playing = true; before = 0; begun = true; held = false; emit('play'); }
        wake();
      };
      const press = (e: PointerEvent) => {
        maybe = null;
        finger = e.pointerId;
        fresh = takeEnd ? null : { playing, time };
        try { root.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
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
        record(e, false, e.pointerType === 'mouse');
      });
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
    const poster = () => (score ? score.hold : 0) * (def.media ? Number(opts.trigger === 'visible') : def.poster ?? 1);
    const pose = () => { time = poster(); posing = true; wake(); };
    const wantStart = () => {
      if (begun || !visible || !roomy()) return;
      relayout();
      if (reduced.matches || opts.trigger !== 'visible') return pose();
      // Do not start on a fallback font: give web fonts a moment.
      begun = true;
      const go = () => { if (!dead && !playing && !held && opts.trigger === 'visible' && (posing || time === 0)) play(); };
      if (fonts.length) void within(patience, ...fonts).then(go);
      else go();
    };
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
      if (!begun && (opts.trigger !== 'visible' || reduced.matches)) { time = poster(); posing = true; }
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
        for (const [k, v] of Object.entries(tidy(rest))) {
          if (opts[k as keyof O] === v) continue;
          opts = { ...opts, [k]: v };
          if (clockOnly.has(k)) { emit('change'); continue; }
          pending.add(k);
        }
        if ('trigger' in next) wantStart();
        if (!pending.size) return;
        relayoutIfSized();
        pending.size || (dirty = true);
        time = Math.min(time, score ? length() : time);
        if (posing) time = poster();
        wake();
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

/* ========================================================================= pieces/temper/paint */

/* Tiles below repeat once per world unit (the short side of the stage). */
const temperTileKit = `
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p, vec2 cells) {
  p *= cells;
  vec2 i = floor(p), f = fract(p), j = mod(i + 1.0, cells); i = mod(i, cells); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i + cells), h21(vec2(j.x, i.y) + cells), f.x), mix(h21(vec2(i.x, j.y) + cells), h21(j + cells), f.x), f.y);
}
float n(vec2 p, float cells) { return n2(p, vec2(cells)); }
float fbm(vec2 p, float cells) { return n(p, cells) * 0.5 + n(p + 0.37, cells * 2.0) * 0.27 + n(p + 0.71, cells * 4.0) * 0.15 + n(p + 0.13, cells * 8.0) * 0.08; }
`;

/** The skin of hot-rolled steel: slope (xy), tone (z), how loose the scale sits (w). */
const temperScaleFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;${temperTileKit}
float grit(vec2 p) { return n(p, 420.0) * 0.6 + n(p + 0.4, 210.0) * 0.4; }
/* Old scale came off in places and grew back: thin steps with torn edges, drawn out along the rolling direction. */
float layer(vec2 p) {
  p += 0.010 * vec2(n(p, 47.0), n(p + 0.5, 47.0)) + 0.004 * vec2(n(p, 160.0), n(p + 0.5, 160.0));
  float f = n2(p, vec2(9.0, 17.0)) * 0.5 + n2(p + 0.3, vec2(21.0, 39.0)) * 0.3 + n(p + 0.6, 71.0) * 0.2;
  return smoothstep(0.60, 0.612, f) - 0.8 * smoothstep(0.34, 0.328, f);
}
float high(vec2 p) {
  float pits = smoothstep(0.80, 0.90, n(p, 97.0)) * smoothstep(0.45, 0.60, fbm(p + 0.2, 5.0));
  float roll = n2(p, vec2(3.0, 90.0)) * 0.10 + n2(p + 0.2, vec2(5.0, 260.0)) * 0.07;
  return fbm(p, 3.0) * 0.7 + fbm(p + 0.4, 21.0) * 0.07 + grit(p) * 0.055 + layer(p) * 0.030 - pits * 0.05 + roll;
}
void main() {
  vec2 e = vec2(0.0011, 0.0);
  float c = high(uv);
  vec2 s = vec2(high(uv + e.xy), high(uv + e.yx)) - c;
  float streak = n2(uv, vec2(2.0, 46.0)) * 0.5 + n2(uv + 0.4, vec2(5.0, 190.0)) * 0.5;
  float tone = 0.34 * fbm(uv + 0.83, 4.0) + 0.34 * streak + 0.07 * layer(uv) + 0.32 * grit(uv + 0.7);
  // Scale that has lost its grip: islands with torn edges, each a little different, and a fine crazing.
  vec2 q = uv + 0.012 * vec2(n(uv, 60.0), n(uv + 0.5, 60.0)) + 0.005 * vec2(n(uv, 190.0), n(uv + 0.5, 190.0));
  float f1 = fbm(q + 0.19, 12.0), f2 = fbm(q + 0.67, 29.0);
  float isle = 0.45 * smoothstep(0.50, 0.53, f1) + 0.30 * smoothstep(0.54, 0.57, f2) + 0.18 * smoothstep(0.62, 0.65, f1);
  float craze = smoothstep(0.030, 0.0, abs(n(q, 37.0) - 0.5)) * 0.10;
  float loose = clamp(isle + 0.22 * grit(uv) - craze + 0.10 * (fbm(uv, 90.0) - 0.5), 0.0, 1.0);
  o = vec4(0.5 + s * 3.2, tone, loose);
}`;

/** Steel under the scale: ground once, etched by the oxide. Slope (xy), tone (z), pits with scale rolled into them (w). */
const temperSteelFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;${temperTileKit}
float high(vec2 p) {
  return n2(p, vec2(9.0, 420.0)) * 0.30 + n2(p + 0.3, vec2(17.0, 260.0)) * 0.20 + n2(p + 0.6, vec2(3.0, 95.0)) * 0.16 + fbm(p, 60.0) * 0.55 + fbm(p + 0.4, 6.0) * 2.4;
}
void main() {
  vec2 e = vec2(0.0011, 0.0);
  float c = high(uv);
  vec2 s = vec2(high(uv + e.xy), high(uv + e.yx)) - c;
  float pit = smoothstep(0.80, 0.90, n(uv, 131.0)) + smoothstep(0.80, 0.90, n(uv + 0.23, 260.0)) * 0.8;
  o = vec4(0.5 + s * 1.6, 0.5 * n2(uv, vec2(7.0, 300.0)) + 0.5 * fbm(uv, 14.0), clamp(pit, 0.0, 1.0) * smoothstep(0.42, 0.62, fbm(uv + 0.5, 6.0)));
}`;

/** The plan along which scale breaks: distance to the nearest crack, number of the flake, and where its neighbour lies. */
const temperCellFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform highp sampler2D seeds;
uniform vec4 box, cells;               // cells: columns, rows, size of one
${temperTileKit}
vec2 seed(vec2 c) { return texelFetch(seeds, ivec2(clamp(c, vec2(0.0), cells.xy - 1.0)), 0).xy; }
void main() {
  vec2 p = uv * box.zw / cells.z;
  p += (vec2(n(uv * box.zw * 0.5, 11.0 * 2.0), n(uv * box.zw * 0.5 + 0.37, 11.0 * 2.0)) - 0.5) * 0.42;
  p += (vec2(n(uv * box.zw * 0.5, 90.0), n(uv * box.zw * 0.5 + 0.37, 90.0)) - 0.5) * 0.12;
  vec2 c = floor(p), best = c, toBest = vec2(0.0);
  float near = 1e6;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 q = c + vec2(float(x), float(y)), d = q + seed(q) - p;
    float l = dot(d, d);
    if (l < near) { near = l; best = q; toBest = d; }
  }
  float edge = 1e6; vec2 other = vec2(0.0);
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 g = vec2(float(x), float(y)), q = best + g;
    if (x == 0 && y == 0) continue;
    vec2 d = q + seed(q) - p, m = d - toBest;
    float l = dot(0.5 * (toBest + d), m / max(length(m), 1e-4));
    if (l < edge) { edge = l; other = g; }
  }
  o = vec4(edge * cells.z, clamp(best, vec2(0.0), cells.xy - 1.0), (other.x + 2.0) * 5.0 + other.y + 2.0);
}`;

/** The coarse grid of temperatures, drawn through its points with a cubic spline: skin, core, oxide, plate. */
const temperFieldFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D letters, plate;
uniform vec2 grid;
void main() {
  vec2 p = uv * grid - 0.5, i = floor(p), f = p - i, g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3, ua = (i - 0.5 + w1 / a) / grid, ub = (i + 1.5 + w3 / b) / grid;
  vec4 l = (textureLod(letters, vec2(ua.x, ua.y), 0.0) * a.x + textureLod(letters, vec2(ub.x, ua.y), 0.0) * b.x) * a.y
         + (textureLod(letters, vec2(ua.x, ub.y), 0.0) * a.x + textureLod(letters, vec2(ub.x, ub.y), 0.0) * b.x) * b.y;
  float s = (textureLod(plate, vec2(ua.x, ua.y), 0.0).x * a.x + textureLod(plate, vec2(ub.x, ua.y), 0.0).x * b.x) * a.y
          + (textureLod(plate, vec2(ua.x, ub.y), 0.0).x * a.x + textureLod(plate, vec2(ub.x, ub.y), 0.0).x * b.x) * b.y;
  o = l.w > 0.002 ? vec4(l.xyz / l.w, s) : vec4(0.38, 0.38, 0.0, s);
}`;

/* What a body of this temperature sends out, looked up in a table made from Planck's law. */
const temperHot = `
uniform sampler2D ramp;                // 0.6 to 1.7 thousand kelvin; upper row as the film sees it, lower row as light for others
vec3 seen(float k) { return textureLod(ramp, vec2((k - 0.6) / 1.1, 0.75), 0.0).rgb; }
vec3 sent(float k) { return textureLod(ramp, vec2((k - 0.6) / 1.1, 0.25), 0.0).rgb * 8.0; }
`;

/** Everything that glows, small, as light for what is around it. */
const temperGlowFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D letters, plate;
${temperHot}
void main() {
  vec4 l = textureLod(letters, uv, 0.0);
  float s = textureLod(plate, uv, 0.0).x;
  vec3 c = l.w > 0.01 ? sent(l.x / l.w) * l.w : vec3(0.0);
  o = vec4(c + sent(s) * (1.0 - l.w) * 0.8, l.w);
}`;

/** Both softened copies together, and the side the light comes from: scale lies so flat that it is seen from there only. */
const temperShedFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D glowNear, glowFar;
uniform vec2 pace;                     // a step of 0.022 in texture units
uniform float side;
void main() {
  vec4 a = textureLod(glowNear, uv, 0.0), b = textureLod(glowFar, uv, 0.0);
  if (side < 0.5) { o = vec4(a.rgb * 0.55 + b.rgb * 0.75, 1.0); return; }
  float ax = textureLod(glowNear, uv + vec2(pace.x, 0.0), 0.0).r, ay = textureLod(glowNear, uv + vec2(0.0, pace.y), 0.0).r;
  float bx = textureLod(glowFar, uv + vec2(pace.x * 2.0, 0.0), 0.0).r, by = textureLod(glowFar, uv + vec2(0.0, pace.y * 2.0), 0.0).r;
  vec2 g = vec2(ax - a.r, ay - a.r) + 1.5 * vec2(bx - b.r, by - b.r);
  o = vec4(g / (length(g) + 0.10 * a.r + 0.05 * b.r + 1e-3), 0.0, 1.0);
}`;

const temperBlurFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src;
uniform vec2 dir;
void main() {
  vec4 c = vec4(0.0); float s = 0.0;
  for (int i = -4; i <= 4; i++) { float x = float(i) / 1.9, w = exp(-0.5 * x * x); c += w * textureLod(src, uv + dir * float(i), 0.0); s += w; }
  o = c / s;
}`;

/** One pixel of the picture: plate, letters, and the quench bath they stand in. */
const temperFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform vec3 eye, camR, camU, camF;
uniform vec4 lens;                     // half width, half height at distance 1; world size of a pixel; height of the bath
uniform vec4 box, gridBox;             // left, bottom, 1 / width, 1 / height
uniform sampler2D word, cell, field, plateMap, shed, shedFrom, glowFar, scaleTile, steelTile;
uniform highp sampler2D state;
uniform vec4 lamp;                     // direction, strength
uniform vec4 card;                     // where the soft box hangs, as seen in the steel; strength; softness
uniform vec4 jet;                      // direction, place along it, how far it goes while the shutter is open
uniform vec4 bath;                     // drift of the two ripple layers
uniform vec4 heatwave;                 // drift of the hot air, strength
uniform vec3 tint;
uniform float now, rise, bevel, swell, radiate, tempered, lens0, spray, stage;
${temperHot}
${glslKit}
vec3 shoulder(vec3 c) { return mix(c, 0.76 + 0.24 * (1.0 - exp(-(c - 0.76) / 0.24)), step(0.76, c)); }
vec2 onBox(vec2 p) { return (p - box.xy) * box.zw; }
vec2 onGrid(vec2 p) { return (p - gridBox.xy) * gridBox.zw; }
vec4 wordAt(vec2 p) {
  vec2 q = onBox(p), r = clamp(q, 0.0, 1.0);
  vec4 f = textureLod(word, r, 0.0);
  f.x += length((q - r) / box.zw);
  return f;
}
/* The studio in the steel: one large soft box with a flagged edge, a low strip of light, and the dark of the shop. */
float room(vec2 r, float rough) {
  vec2 d = r - card.xy;
  float edge = smoothstep(-rough, rough, 0.66 - d.x * 0.92 - d.y * 0.38);
  float fall = exp(-dot(d * vec2(0.85, 1.15), d * vec2(0.85, 1.15)) * 1.5);
  float strip = exp(-pow((r.y + 0.62 + r.x * 0.10) / (0.10 + rough), 2.0)) * 0.22;
  return edge * fall * 1.05 + strip + 0.055;
}
/* The same studio as polished steel sees it: the big box cut off by a black flag, a gap, and a narrow strip light behind it. */
float studio(vec2 r, float rough) {
  vec2 d = r - card.xy;
  float u = d.x * 0.90 + d.y * 0.44;
  float box = (1.0 - smoothstep(-rough, rough, u - 0.40)) * (0.30 + 0.80 * exp(-(u + 0.06) * (u + 0.06) * 9.0));
  float strip = smoothstep(-rough, rough, u - 0.52) * (1.0 - smoothstep(-rough, rough, u - 0.66)) * 0.85;
  return (box + strip) * (0.86 + 0.5 * clamp(d.y + 0.2, -0.5, 0.6)) + 0.20;
}
vec3 film(float ox) {
  // Interference in the growing oxide: blue goes first (straw), then green (purple), then red (blue).
  vec3 phase = 12.566 * 2.4 * 190.0 * ox / vec3(610.0, 545.0, 455.0);
  vec3 c = 1.0 - 0.94 * pow(0.5 - 0.5 * cos(min(phase, vec3(6.283))), vec3(0.8)) * exp(-ox * 0.8);
  return mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, tempered);
}
/* Light that falls on a place from the lamp and from everything that glows nearby. */
struct Lit { vec3 glow; vec3 from; };
Lit around(vec2 q, float lift) {
  Lit l;
  l.glow = textureLod(shed, q, 0.0).rgb * radiate;
  // Between two letters the light comes in from both sides, low: neither side wins, and none of it comes from the front.
  l.from = vec3(textureLod(shedFrom, q, 0.0).xy, 0.34 + lift) / (1.06 + lift * 0.4);
  return l;
}
/* Black scale. Little comes back from it, and nearly all of that is sheen. */
vec3 scaly(vec2 p, vec4 s, vec2 lean, float sun, Lit l, float wet, vec3 v) {
  vec3 n = normalize(vec3(-(s.xy - 0.5) * mix(1.5, 0.6, wet) - lean, 1.0));
  vec3 h = normalize(lamp.xyz + v);
  float nl = max(dot(n, lamp.xyz), 0.0), nh = max(dot(n, h), 0.0);
  float tone = 0.55 + 0.9 * s.z;
  vec3 r = reflect(-v, n);
  float key = nl * 0.07 * tone + (pow(nh, mix(9.0, 40.0, wet)) * 0.24 + pow(nh, mix(40.0, 160.0, wet)) * mix(0.30, 0.9, wet)) * smoothstep(0.0, 0.25, nl) * (0.25 + 1.5 * s.z * s.z);
  // The lamp stands close by the edge of the plate: the far side gets a fraction of it.
  float fall = 1.0 / (1.0 + 1.5 * dot(p - lamp.xy * lens0, p - lamp.xy * lens0));
  vec3 c = (tint * 3.0 + 0.030) * key * sun * fall * lamp.w * 13.0;
  c += (tint * 2.0 + 0.022) * room(r.xy / max(r.z, 0.2), mix(0.40, 0.12, wet)) * card.z * mix(0.8, 2.2, wet) * (0.2 + 1.8 * s.z * s.z);
  // The glow comes in low over the surface: every grain facing it lights up.
  float g = max(dot(n, l.from), 0.0);
  vec3 h2 = normalize(l.from + v);
  float even = max(1.0 - 1.08 * length(l.from.xy), 0.0); // from all sides at once
  c += l.glow * ((0.085 * g + 0.062 * even) * tone + 0.26 * pow(max(dot(n, h2), 0.0), mix(7.0, 30.0, wet)) * g * smoothstep(0.25, 0.9, length(l.from.xy)));
  return c;
}
void main() {
  vec2 q = (uv * 2.0 - 1.0) * lens.xy;
  vec3 d = camF + camR * q.x + camU * q.y, at = eye;
  float px = lens.z;
  vec2 pb = at.xy - d.xy * (at.z / d.z);
  vec3 veil = vec3(0.0); float through = 1.0;
  /* the bath: black water, a mirror at this angle */
  float shore = (pb.y - lens.w) / px;
  bool mirrored = shore < 0.0;
  if (mirrored) {
    float s = (lens.w - at.y) / d.y;
    vec3 w = at + d * s;
    vec2 a = textureLod(scaleTile, w.xz * vec2(0.55, 0.9) + bath.xy, 4.6).xy + textureLod(scaleTile, w.zx * vec2(1.3, 0.8) + bath.zw, 3.8).yx - 1.0;
    vec3 n = normalize(vec3(a.x * swell, 1.0, a.y * swell * 0.7));
    vec3 v = normalize(d);
    float f = 0.03 + 0.97 * pow(1.0 - clamp(-dot(v, n), 0.0, 1.0), 5.0);
    through = min(f * 1.6, 0.9) * smoothstep(0.0, 0.03, w.z) * exp(shore * px * 1.3);
    veil = vec3(0.010) * card.z * room(vec2(n.x * 6.0 + v.x, 0.3), 0.3);
    d = reflect(v, n); at = w;
    d.z = min(d.z, -0.05);
    px *= 1.6;
    pb = at.xy - d.xy * (at.z / d.z);
    pb.y = max(pb.y, lens.w);
  } else if (heatwave.w > 0.0) {
    // Hot air rises off the letters and bends what is behind it.
    float hot = textureLod(glowFar, onGrid(pb - vec2(0.0, 0.07)), 0.0).r;
    vec2 a = textureLod(scaleTile, pb * vec2(1.6, 0.9) + heatwave.xy, 3.5).xy - 0.5, b = textureLod(scaleTile, pb * vec2(3.1, 1.7) + heatwave.xz, 2.5).yx - 0.5;
    pb += (a * 1.3 + b) * min(hot, 5.0) * heatwave.w * 0.0034;
  }
  vec2 step1 = d.xy / -d.z;
  vec2 pt = pb - step1 * rise;
  vec3 v = normalize(vec3(-step1, 1.0));
  vec4 ft = wordAt(pt), fb = wordAt(pb);
  float lod = log2(max(px * 1024.0, 1.0));
  float least = min(ft.x, fb.x);
  float solid = clamp(0.5 - least / px, 0.0, 1.0), top = clamp(0.5 - ft.x / px, 0.0, 1.0);
  vec2 gp = onGrid(pb);
  vec4 fieldB = textureLod(field, gp, 0.0);
  float wetB = textureLod(plateMap, gp, 0.0).y;
  vec3 c = vec3(0.0);

  if (solid < 1.0) {
    /* the plate */
    vec4 s = textureLod(scaleTile, pb, lod);
    Lit l = around(gp, 0.0);
    float sun = 1.0;
    float reach = rise / lamp.z;
    if (fb.x < reach) {
      // Letters stand between the plate and the lamp.
      float way = 0.002 + max(fb.x, 0.0) * 0.6;
      for (int i = 0; i < 7; i++) {
        if (way > reach) break;
        float sd = wordAt(pb + lamp.xy / length(lamp.xy) * way).x;
        sun = min(sun, clamp(0.5 + sd / (0.004 + 0.30 * way), 0.0, 1.0));
        way += max(sd * 0.9, reach * 0.11);
      }
      sun = sun * sun * (3.0 - 2.0 * sun);
    }
    float foot = 1.0 - 0.55 * exp(-max(fb.x, 0.0) / (rise * 0.45));
    c = scaly(pb, s, vec2(0.0), sun, l, wetB, v) * mix(1.0, foot, 0.8) * (1.0 - 0.65 * smoothstep(0.70, 0.95, fieldB.w));
    c += seen(fieldB.w - (s.w - 0.4) * 0.06 * smoothstep(0.7, 1.1, fieldB.w)) * (0.7 + 0.3 * s.z);
  }
  if (solid > 0.0) {
    vec2 gt = onGrid(pt);
    vec3 body = vec3(0.0);
    if (top < 1.0) {
      /* side wall */
      float f = clamp(ft.x / max(ft.x - fb.x, 1e-4), 0.0, 1.0);
      vec2 pw = mix(pt, pb, f);
      vec4 k = textureLod(field, onGrid(pw - ft.yz * 0.012), 0.0);
      vec4 s = textureLod(scaleTile, vec2(dot(pw, vec2(-ft.z, ft.y)), f * rise * 1.4 + 0.37), lod + 0.3);
      vec3 n = normalize(vec3(ft.yz + (s.xy - 0.5) * 0.9, 0.12));
      float wall = max(dot(n, lamp.xyz), 0.0);
      float loose = smoothstep(0.35, 0.75, s.w);
      body = vec3(0.16) * mix(0.35, 1.0, 1.0 - loose) * wall * lamp.w * (1.0 - f * 0.6) * (1.0 - 0.8 * smoothstep(0.7, 0.95, k.x)) + vec3(0.012);
      body += seen(k.x - (0.07 + 0.06 * f + 0.16 * s.w) * clamp((k.x - 0.6) * 2.0, 0.0, 1.0)) * (1.0 - 0.45 * f) * (0.6 + 0.6 * s.z);
    }
    if (top > 0.0) {
      vec4 k = textureLod(field, gt, 0.0);
      float wet = textureLod(plateMap, gt, 0.0).y;
      vec4 s = textureLod(scaleTile, pt * 1.15 + 0.31, lod + 0.2), m = textureLod(steelTile, pt * 1.05, lod + 0.05);
      /* rounded shoulder */
      float b = clamp((ft.x + bevel) / bevel, 0.0, 1.0);
      vec2 lean = ft.yz * b * b * 1.1;
      Lit l = around(gt, 0.5);
      l.glow *= 0.35;
      // The rim radiates two ways and is always a step behind.
      float rimmed = exp(ft.x / (bevel * 0.9)) * 0.55 + exp(ft.x / (bevel * 3.0)) * 0.35;

      /* which flake, and is it still there? Before the first crack all of them are, in the end none. */
      float kept = stage < 1.5 ? 1.0 : 0.0, gap = 1.0, lift = 0.0, open = 0.0, here = kept, there = kept, some = 0.0, age = 9.0;
      vec2 toGap = vec2(0.0), curl = vec2(0.0);
      if (stage > 0.5 && stage < 1.5) {
        vec2 cu = onBox(pt);
        ivec2 cs = textureSize(cell, 0), most = textureSize(state, 0) - 1;
        vec4 id = texelFetch(cell, clamp(ivec2(cu * vec2(cs)), ivec2(0), cs - 1), 0);
        vec2 nb = vec2(floor(id.w / 5.0 + 0.01), mod(id.w + 0.01, 5.0)) - 2.0;
        vec4 me = texelFetch(state, clamp(ivec2(id.yz + 0.5), ivec2(0), most), 0), you = texelFetch(state, clamp(ivec2(floor(id.yz + nb + 0.5)), ivec2(0), most), 0);
        here = step(now, me.y); there = step(now, you.y);
        // Distances to the crack, taken with a sign: between four neighbours the torn edge is then a straight line at any size.
        vec2 cq = cu * vec2(cs) - 0.5, cf = fract(cq);
        float votes = 0.0, sum = 0.0;
        gap = 0.0;
        for (int i = 0; i < 4; i++) {
          ivec2 e = ivec2(i & 1, i >> 1);
          vec4 w = texelFetch(cell, clamp(ivec2(floor(cq)) + e, ivec2(0), cs - 1), 0);
          float d = (e.x == 1 ? cf.x : 1.0 - cf.x) * (e.y == 1 ? cf.y : 1.0 - cf.y) * w.x;
          float vote = texelFetch(state, clamp(ivec2(w.yz + 0.5), ivec2(0), most), 0).y > now ? 1.0 : -1.0;
          sum += d * vote;
          votes += vote;
          gap += d * (abs(w.y - id.y) + abs(w.z - id.z) < 0.5 ? 1.0 : -1.0);
        }
        kept = abs(votes) > 3.5 ? step(0.0, votes) : clamp(0.5 + sum / px, 0.0, 1.0);
        gap = abs(gap);
        open = smoothstep(0.0, 0.30, now - me.x) * here;
        lift = open * smoothstep(me.y - 0.30, me.y, now);
        toGap = nb / max(length(nb), 0.5);
        curl = vec2(cos(me.z), sin(me.z)) * lift * 0.55 * me.w - toGap * exp(-gap / 0.011) * open * (0.15 + 0.5 * lift);
        some = fract(me.w + you.w);
        age = max(now - me.y, 0.0);
      }
      float ox = stage < 1.5 ? 0.0 : clamp(k.z + (s.w - 0.5) * 0.12 * step(0.02, k.z), 0.0, 1.0);
      float black = smoothstep(0.30, 0.85, ox);
      // Scale has poor contact with the steel under it, which makes it darker.
      float poor = mix(0.17, 0.08, smoothstep(1.05, 1.4, k.x)) * (0.75 * s.w + 0.12 * open);
      vec3 crust = vec3(0.0), steel = vec3(0.0);
      if (kept + black > 0.0) {
        crust = scaly(pt, s, -lean - curl * 0.8, 1.0, l, wet * 0.8, v);
        crust *= 1.0 - 0.65 * smoothstep(0.72, 1.0, k.x);
      }
      if (kept < 1.0) {
        vec3 n = normalize(vec3((m.xy - 0.5) * vec2(0.42, 0.34) * (1.0 - 0.7 * b) + lean, 1.0));
        vec3 r = reflect(-v, n);
        float spec = pow(max(dot(n, normalize(lamp.xyz + v)), 0.0), 26.0);
        float side = max(dot(n, lamp.xyz) - 0.42, 0.0);
        float shine = side * side * 2.6 * lamp.w + studio(r.xy / max(r.z, 0.15), mix(0.075, 0.04, wet) + b * 5.0 * px / bevel) * card.w + spec * lamp.w * 0.4;
        steel = vec3(0.60, 0.605, 0.61) * (0.76 + 0.36 * m.z) * shine * (1.0 - 0.32 * m.w) * film(ox);
        steel += vec3(0.60) * l.glow * 0.05;
        steel = mix(steel, crust, black);
        // Where a flake has only just come away, the steel is still as hot as its core.
        float fresh = mix(k.x, k.y + 0.12, exp(-age * 4.2));
        steel *= 1.0 - 0.97 * smoothstep(0.58, 0.80, fresh);
        float grown = smoothstep(0.1, 0.8, ox);
        steel += seen(fresh + 0.02 - 0.06 * rimmed - (0.03 + 0.8 * poor) * grown * clamp((fresh - 0.6) * 2.0, 0.0, 1.0)) * mix(0.5 + 0.8 * m.z, 0.62 + 0.62 * s.z, grown);
        // What is left of the scale has a thickness: it throws a small shadow on the steel beside it.
        steel *= 1.0 - 0.62 * (1.0 - here) * there * exp(-gap / 0.0032);
      }
      if (kept > 0.0) crust += seen(k.x - (0.02 + 0.13 * rimmed + poor + 0.22 * lift) * max(k.x - 0.6, 0.0) * 2.0) * (0.62 + 0.62 * s.z);
      vec3 face = mix(steel, crust, kept);
      if (open > 0.0) {
        /* cracks: the core shows between two flakes */
        float w = (0.0014 * smoothstep(0.25, 1.0, some) * open + 0.0016 * lift) * (0.35 + 1.3 * m.z);
        float line = there * (1.0 - smoothstep(w - px * 0.6, w + px * 0.9, gap)) * min(1.0, w * 2.2 / px);
        face = mix(face, seen(mix(k.x, k.y, 0.92) + 0.05 - 0.12 * s.w) + vec3(0.004), line);
        // The broken edge of a flake catches the lamp.
        face += vec3(0.30) * (1.0 - there) * exp(-gap / 0.0022) * max(dot(toGap, lamp.xy), 0.0) * lamp.w;
      }
      body = mix(body, face, top);
    }
    c = mix(c, body, solid);
  }
  /* the water line */
  if (spray > 0.0) {
    vec2 p = (pt + pb) * 0.5;
    float along = dot(p, jet.xy), side = dot(p, vec2(-jet.y, jet.x));
    vec4 a = textureLod(steelTile, vec2(side * 0.9, along * 0.4 - now * 2.3), 2.0), b = textureLod(steelTile, vec2(side * 3.1, along * 0.6 - now * 3.1), 2.0);
    float far = jet.z - along + (a.z - 0.5) * 0.05;
    // A flat fan of water, seen on edge: the line where it strikes, and what bounces off it.
    float w = 0.0030 + jet.w * 0.15, core = exp(-pow(far / w, 2.0));
    float mist = exp(-abs(far) / (0.018 + 0.05 * step(0.0, far) + jet.w * 0.3)) * (0.25 + 0.75 * b.z);
    Lit l = around(onGrid(p), 0.6);
    vec3 water = vec3(0.95) * (0.55 + 0.45 * lamp.w) + l.glow * vec3(0.015, 0.03, 0.03);
    c = mix(c, water, clamp(core * 1.1 + mist * 0.22, 0.0, 0.97) * spray);
  }
  /* vapour off wet hot steel, thin, lit by what is behind it */
  c = veil + c * through;
  c += vec3(0.05, 0.05, 0.051) * lamp.w * exp(-shore * shore * 0.55);
  o = vec4(toSrgb(shoulder(c)) + dither(gl_FragCoord.xy), 1.0);
}`;

/** Flakes in the air: a card for each, as large as its way while the shutter is open. */
const temperFlakeVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 place;    // centre, height, radius
layout(location = 2) in vec4 turn;     // from the world back to the flake as it lay
layout(location = 3) in vec4 fly;      // speed, normal
layout(location = 4) in vec4 who;      // where it lay, which one
uniform vec3 eye, camR, camU, camF;
uniform vec4 lens;
uniform float open, mirror;           // mirror: 1 draws what the bath sees of them
out vec2 at; out vec4 mat; out vec4 go; out vec4 own;
void main() {
  vec2 half1 = vec2(place.w) + abs(fly.xy) * open * 0.5;
  at = corner * half1;
  vec3 p = vec3(place.xy + at, place.z);
  if (mirror > 0.5) p.y = 2.0 * lens.w - p.y;
  p -= eye;
  mat = turn; go = fly; own = who;
  float w = dot(p, camF);
  gl_Position = vec4(dot(p, camR) / lens.x, dot(p, camU) / lens.y, 0.0, w);
  if (place.y - place.w * 0.3 < lens.w) gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
}`;
const temperFlakeFrag = `#version 300 es
precision highp float;
in vec2 at; in vec4 mat; in vec4 go; in vec4 own;
out vec4 o;
uniform sampler2D cell, word, scaleTile;
uniform vec4 box, lamp;
uniform float open, taps, mirror;
uniform vec3 tint;
${glslKit}
void main() {
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  ivec2 cs = textureSize(cell, 0);
  float cover = 0.0; vec2 mid = vec2(0.0);
  for (float i = 0.0; i < 8.0; i++) {
    if (i >= taps) break;
    vec2 p = at - go.xy * open * ((i + a) / taps - 0.5);
    vec2 q = own.xy + vec2(dot(mat.xy, p), dot(mat.zw, p));
    vec2 u = (q - box.xy) * box.zw;
    vec4 id = texelFetch(cell, clamp(ivec2(u * vec2(cs)), ivec2(0), cs - 1), 0);
    float in1 = step(abs(id.y - own.z) + abs(id.z - own.w), 0.5) * step(textureLod(word, u, 0.0).x, 0.0);
    cover += in1; mid += q * in1;
  }
  if (cover < 0.5) discard;
  mid /= cover;
  cover /= taps;
  vec3 n = normalize(vec3(go.zw, sqrt(max(1.0 - dot(go.zw, go.zw), 0.02))));
  vec4 s = textureLod(scaleTile, mid * 1.15 + 0.31, 1.0);
  n = normalize(n + vec3((s.xy - 0.5) * 0.5, 0.0));
  float nh = max(dot(n, normalize(lamp.xyz + vec3(0.0, 0.0, 1.0))), 0.0), nl = max(dot(n, lamp.xyz), 0.0);
  vec3 c = (vec3(0.012) + vec3(0.05) * nl + vec3(0.20) * pow(nh, 14.0)) * (0.25 + 1.5 * s.z * s.z) * lamp.w * (tint * 3.0 + 0.030) / 0.039;
  o = vec4(toSrgb(min(c, vec3(0.9)) * (1.0 - 0.6 * mirror)), 1.0) * cover;
}`;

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

/* ======================================================================= pieces/temper/setting */

/** The word as steel: where it is, how far every place is from an edge, and how much of it lies in each cell of the heat grid. */
interface TemperWord {
  /** Distance to the outline (negative inside) and its direction, over `box`. World units: the short side of the stage is 1. */
  field: { data: Float32Array; width: number; height: number };
  /** Left, bottom, width, height. */
  box: [number, number, number, number];
  /** Share of each grid cell that is letter, how deep inside a stroke it is (0..1), and which letter it belongs to. */
  cover: Float32Array;
  deep: Float32Array;
  letter: Float32Array;
  units: number;
  /** Size of the type in world units. */
  em: number;
}
interface TemperGrid { nx: number; ny: number; cell: number; x0: number; y0: number }

/** Ways to set the text: as typed, by words, and on a tall stage letter under letter. */
function temperBreaks(said: string, tall: boolean): string[][] {
  const typed = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (typed.length !== 1) return [typed];
  const all = graphemes(typed[0]), loose = all.some(isCjk);
  const spaced = typed[0].includes(' ');
  const bits = spaced ? typed[0].split(/\s+/) : loose || (tall && all.length > 2 && all.length < 9) ? all : [typed[0]];
  // A word is only ever cut into equal parts.
  const whole = !spaced && !loose;
  const ways: string[][] = [];
  for (let rows = 1; rows <= Math.min(7, bits.length); rows++) {
    if (whole && bits.length % rows) continue;
    const total = bits.reduce((a, b) => a + graphemes(b).length, 0);
    const out: string[] = [];
    let i = 0, left = total;
    for (let r = 0; r < rows; r++) {
      const want = left / (rows - r), line: string[] = [];
      let n = 0;
      while (i < bits.length && (!line.length || (n + graphemes(bits[i]).length / 2 <= want && bits.length - i > rows - r - 1))) {
        n += graphemes(bits[i]).length;
        line.push(bits[i++]);
      }
      // Punctuation never begins a line.
      while (i < bits.length && /^[\p{P}]/u.test(bits[i])) { n++; line.push(bits[i++]); }
      left -= n;
      if (line.length) out.push(line.join(spaced ? ' ' : ''));
    }
    ways.push(out);
  }
  return ways;
}

function temperWord(said: string, font: string, wide: number, tall: number, area: { width: number; height: number; /** Height of its middle, once its own height is known. */ place: (height: number) => number }, grid: TemperGrid): TemperWord {
  const PX = 200, pen = measurer(font, PX), GAP = 0.07 * PX;
  interface Row { chars: { ch: string; x: number }[]; left: number; width: number; up: number; down: number }
  const row = (line: string): Row => {
    const chars: Row['chars'] = [], all = graphemes(line);
    let x = 0;
    all.forEach((ch, i) => {
      if (ch.trim()) chars.push({ ch, x });
      x += i + 1 < all.length ? pen.measureText(ch + all[i + 1]).width - pen.measureText(all[i + 1]).width : pen.measureText(ch).width;
    });
    let left = 1e9, right = -1e9, up = -1e9, down = -1e9;
    for (const c of chars) {
      const m = pen.measureText(c.ch);
      left = Math.min(left, c.x - m.actualBoundingBoxLeft); right = Math.max(right, c.x + m.actualBoundingBoxRight);
      up = Math.max(up, m.actualBoundingBoxAscent); down = Math.max(down, m.actualBoundingBoxDescent);
    }
    return { chars, left, width: right - left, up, down };
  };
  let best = 0, setting: { row: Row; k: number; y: number }[] = [], high = 0;
  for (const way of temperBreaks(said, tall > wide * 1.15)) {
    const rows = way.map(row).filter((r) => r.chars.length && r.width > 1);
    if (!rows.length) continue;
    // Short lines are set larger, within reason, so that lines share both edges.
    const mean = Math.exp(rows.reduce((a, r) => a + Math.log(r.width), 0) / rows.length);
    // One letter to a line: then they share their height instead.
    const single = rows.length > 1 && rows.every((r) => r.chars.length === 1);
    const width = single ? Math.max(...rows.map((r) => r.width)) : Math.max(...rows.map((r) => r.width * Math.min(1.6, Math.max(0.62, mean / r.width))));
    let y = 0;
    const out = rows.map((r) => {
      const k = single ? 1 : Math.min(1.6, width / r.width), at = y + r.up * k;
      y = at + r.down * k + GAP * (0.6 + 0.4 * k);
      return { row: r, k, y: at };
    });
    y -= GAP * (0.6 + 0.4 * out[out.length - 1].k);
    const size = Math.min(area.width / width, area.height / y);
    if (size > best * (tall > wide ? 0.9 : 1.06)) { best = size; setting = out; high = y; }
  }
  const em = best ? best * PX * (setting.reduce((a, r) => a + r.k, 0) / setting.length) : 0.3;
  const w = Math.max(0.1, ...setting.map((r) => r.row.width * r.k)) * (best || 0.001), h = Math.max(0.1, high * best);
  const pad = 0.12, mid = area.place(h);
  const box: TemperWord['box'] = [-w / 2 - pad, mid - h / 2 - pad, w + pad * 2, h + pad * 2];
  const fine = Math.min(560, 1150 / box[2], 1150 / box[3]);
  const W = Math.max(8, Math.round(box[2] * fine)), H = Math.max(8, Math.round(box[3] * fine));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const spots: { x: number; y: number }[] = [];
  for (const { row: r, k, y } of setting) {
    const s = best * k, px = PX * s * fine;
    ctx.font = fontAt(font, px);
    for (const q of r.chars) {
      const x = -((r.width * s) / 2) + (q.x - r.left) * s, base = mid + h / 2 - y * best;
      ctx.fillText(q.ch, (x - box[0]) * fine, (box[1] + box[3] - base) * fine);
      spots.push({ x: x + (pen.measureText(q.ch).width * s) / 2, y: base + r.up * s * 0.5 });
    }
  }
  const rgba = ctx.getImageData(0, 0, W, H).data, ink = new Uint8ClampedArray(W * H);
  // Rows run upwards from here on, like everything in the world.
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) ink[(H - 1 - j) * W + i] = rgba[(j * W + i) * 4 + 3];
  const sd = distanceField({ data: ink, width: W, height: H });
  // The direction of a chamfer must not tremble with the pixels of the drawing: it is read from a softened copy.
  let soft: Float32Array = sd, spare: Float32Array = new Float32Array(W * H);
  for (const step of [1, W, 1, W]) {
    const reach = step * 2, from = soft;
    for (let i = 0; i < reach; i++) { spare[i] = from[i]; spare[W * H - 1 - i] = from[W * H - 1 - i]; }
    for (let i = reach, e = W * H - reach; i < e; i++) spare[i] = (from[i - reach] + from[i - step] + from[i] + from[i + step] + from[i + reach]) * 0.2;
    soft = spare;
    spare = from === sd ? new Float32Array(W * H) : from;
  }
  const data = new Float32Array(W * H * 4);
  let deepest = 1e-3;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const a = j * W + i, l = Math.max(i - 2, 0), r = Math.min(i + 2, W - 1), d = Math.max(j - 2, 0), u = Math.min(j + 2, H - 1);
    data[a * 4] = sd[a] / fine;
    data[a * 4 + 1] = (soft[j * W + r] - soft[j * W + l]) / 4;
    data[a * 4 + 2] = (soft[u * W + i] - soft[d * W + i]) / 4;
    if (-sd[a] > deepest) deepest = -sd[a];
  }
  const cells = grid.nx * grid.ny;
  const cover = new Float32Array(cells), deep = new Float32Array(cells), letter = new Float32Array(cells), count = new Float32Array(cells);
  for (let j = 0; j < H; j++) {
    const gy = Math.floor((box[1] + (j + 0.5) / fine - grid.y0) / grid.cell);
    if (gy < 0 || gy >= grid.ny) continue;
    for (let i = 0; i < W; i++) {
      const gx = Math.floor((box[0] + (i + 0.5) / fine - grid.x0) / grid.cell);
      if (gx < 0 || gx >= grid.nx) continue;
      const g = gy * grid.nx + gx, a = j * W + i;
      count[g]++;
      cover[g] += ink[a] / 255;
      deep[g] += Math.max(0, -sd[a]) / deepest;
    }
  }
  for (let g = 0; g < cells; g++) {
    if (!count[g]) continue;
    cover[g] /= count[g];
    deep[g] /= count[g];
    if (cover[g] <= 0) continue;
    const x = grid.x0 + ((g % grid.nx) + 0.5) * grid.cell, y = grid.y0 + (Math.floor(g / grid.nx) + 0.5) * grid.cell;
    let near = 1e9;
    spots.forEach((s, i) => { const d = Math.abs(s.x - x) + Math.abs(s.y - y) * 0.6; if (d < near) { near = d; letter[g] = i; } });
  }
  return { field: { data, width: W, height: H }, box, cover, deep, letter, units: Math.max(1, spots.length), em };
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

/* ========================================================================== pieces/temper/heat */

const TEMPER_DT = 1 / 60;
/** Temperatures are in thousands of kelvin. The shop is warm. */
const TEMPER_COOL = 0.38;

/**
 * Three bodies on one grid: the skin of the letters, their core, and the plate they stand on.
 * Letters and plate share cells but not temperatures, so a letter keeps a sharp edge.
 */
interface TemperState {
  skin: Float32Array;
  core: Float32Array;
  plate: Float32Array;
  /** New oxide on bare steel: 1 is a full black scale. */
  oxide: Float32Array;
  wet: Float32Array;
  /** The torch: place, speed per step, how far open. */
  torch: [number, number, number, number, number];
}
interface TemperCue {
  /** Set point of each letter, 0..1. */
  heat: (letter: number) => number;
  /** Where the water line is along its way, in world units, and where the heat front is. */
  jet: number;
  front: number;
  /** Nothing grows on steel that is still under its old scale. */
  bare: boolean;
}
interface TemperSet {
  grid: TemperGrid;
  word: TemperWord;
  /** Kelvin / 1000 at full heat. */
  peak: number;
  conduct: number;
  seed: number;
  /** Direction in which the water line travels. */
  way: [number, number];
  cue: (t: number) => TemperCue;
  hand: (x: number, y: number, t: number) => [number, number];
}

/** Smooth noise over the plate, 0..1: where the water takes hold first. */
function temperPatch(x: number, y: number, seed: number): number {
  const n = (a: number, b: number, k: number) => {
    const i = Math.floor(a), j = Math.floor(b), f = a - i, g = b - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    const h = (p: number, q: number) => hash(p + 50, q + 50, seed + k);
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
  };
  return clamp((n(x * 11, y * 11, 0) * 0.62 + n(x * 27, y * 27, 9) * 0.38 - 0.5) * 1.7 + 0.5);
}

function temperHeat(s: TemperSet): SimSpec<TemperState> {
  const { grid: { nx, ny, cell, x0, y0 }, word: { cover, deep, letter, units } } = s;
  const n = nx * ny;
  const spread = Math.min(0.23, ((0.0004 + 0.0021 * s.conduct) * TEMPER_DT) / (cell * cell));
  const patch = new Float32Array(n), along = new Float32Array(n), rim = new Float32Array(n);
  for (let j = 0, i = 0; j < ny; j++) for (let k = 0; k < nx; k++, i++) {
    const x = x0 + (k + 0.5) * cell, y = y0 + (j + 0.5) * cell;
    patch[i] = temperPatch(x, y, s.seed);
    along[i] = x * s.way[0] + y * s.way[1];
    // Side walls: the share of its neighbours a cell has lost to the air.
    if (cover[i] > 0) for (const q of [i - 1, i + 1, i - nx, i + nx]) rim[i] += Math.max(0, cover[i] - (cover[q] ?? 0)) / Math.max(cover[i], 0.2) / 4;
  }
  const next = new Float32Array(n);
  const set = new Float32Array(units);
  const even = (f: Float32Array, solid: boolean) => {
    next.set(f);
    for (let j = 1; j < ny - 1; j++) for (let i = j * nx + 1, e = i + nx - 2; i < e; i++) {
      if (solid) {
        const c = cover[i];
        if (c < 0.02) continue;
        const v = f[i], a = Math.min(c, cover[i - 1]), b = Math.min(c, cover[i + 1]), d = Math.min(c, cover[i - nx]), u = Math.min(c, cover[i + nx]);
        next[i] = v + (spread * (a * (f[i - 1] - v) + b * (f[i + 1] - v) + d * (f[i - nx] - v) + u * (f[i + nx] - v))) / c;
      } else next[i] = f[i] + spread * (f[i - 1] + f[i + 1] + f[i - nx] + f[i + nx] - 4 * f[i]);
    }
    f.set(next);
  };
  const warm = () => new Float32Array(n).fill(TEMPER_COOL);
  return {
    dt: TEMPER_DT,
    every: 30,
    init: () => ({ skin: warm(), core: warm(), plate: warm(), oxide: new Float32Array(n), wet: new Float32Array(n), torch: [0, 0, 0, 0, 0] }),
    clone: (q) => ({ skin: q.skin.slice(), core: q.core.slice(), plate: q.plate.slice(), oxide: q.oxide.slice(), wet: q.wet.slice(), torch: [...q.torch] }),
    advance(q, t, input: InputTrack) {
      const { skin, core, plate, oxide, wet } = q;
      const now = s.cue(t + TEMPER_DT);
      for (let i = 0; i < units; i++) set[i] = now.heat(i);
      even(skin, true); even(core, true); even(plate, false);
      // The torch follows the hand closely. Let go, it swings on a little and goes out by itself.
      const touch = input.at(t + TEMPER_DT), flameAt = q.torch;
      let [ax, ay] = flameAt;
      if (touch.down) {
        const [hx, hy] = s.hand(touch.x, touch.y, t);
        if (flameAt[4] < 0.05) { flameAt[0] = ax = hx; flameAt[1] = ay = hy; flameAt[2] = flameAt[3] = 0; }
        const px = flameAt[0], py = flameAt[1];
        flameAt[0] += (hx - px) * 0.5; flameAt[1] += (hy - py) * 0.5;
        flameAt[2] += (flameAt[0] - px - flameAt[2]) * 0.6; flameAt[3] += (flameAt[1] - py - flameAt[3]) * 0.6;
        flameAt[4] = 1;
      } else if (flameAt[4] > 0) {
        flameAt[0] += flameAt[2]; flameAt[1] += flameAt[3];
        flameAt[2] *= 0.86; flameAt[3] *= 0.86;
        flameAt[4] = flameAt[4] < 0.02 ? 0 : flameAt[4] * 0.8;
      }
      const lit = flameAt[4], bx = flameAt[0], by = flameAt[1], len = (bx - ax) ** 2 + (by - ay) ** 2;
      // It draws a line between two steps, so its heat per place falls with its speed.
      const flame = 1 / (0.034 * 0.034), strength = (lit * 1.0) / (1 + Math.sqrt(len) / 0.045), dt = TEMPER_DT;
      for (let j = 0, i = 0; j < ny; j++) for (let k = 0; k < nx; k++, i++) {
        const c = cover[i], x = x0 + (k + 0.5) * cell, y = y0 + (j + 0.5) * cell;
        const past = now.jet - along[i];
        let gain = 0;
        if (lit > 0) {
          const p = len > 0 ? clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / len) : 0;
          const d = ((x - ax - (bx - ax) * p) ** 2 + (y - ay - (by - ay) * p) ** 2) * flame;
          if (d < 7) gain = 1 - Math.exp(-Math.exp(-d) * strength);
        }
        const roll = (x - now.front) / (x > now.front ? 0.045 : 0.085);
        const pass = roll * roll < 6 ? 1 - Math.exp(-Math.exp(-roll * roll) * 0.7) : 0;
        if (past > 0 && past < 0.6) wet[i] = Math.max(wet[i], Math.min(1, past * 14));
        if (c > 0.02) {
          let S = skin[i], C = core[i];
          const want = past > 0 ? 0 : set[letter[i]];
          if (want > 0) C += (TEMPER_COOL + (s.peak - TEMPER_COOL) * want * (0.79 + 0.23 * deep[i]) - C) * dt * 10;
          const flow = (C - S) * dt * (want > 0 ? 15 : 4.6);
          S += flow; C -= flow * (want > 0 ? 0.42 : 0.13);
          // Radiation, more of it where there is a side wall as well.
          const lost = (S * S * S * S - 0.021) * dt * (0.075 + 0.62 * rim[i]);
          S -= lost;
          if (want <= 0) C -= (C - TEMPER_COOL) * dt * 0.7;
          if (past > 0 && past < 0.42) S -= (S - TEMPER_COOL) * (1 - Math.exp(-dt * 34 * (0.12 + 0.88 * patch[i] * patch[i])));
          // Above some 700 degrees water floats on its own steam and takes little; below, it bites.
          if (wet[i] > 0) S -= (S - TEMPER_COOL) * wet[i] * dt * (S > 0.98 ? 1.2 : 6.5);
          S += (1.56 - S) * gain;
          C += (1.42 - C) * gain * 0.45;
          S += (1.40 - S) * pass;
          if (now.bare && S > 0.56) {
            const grow = (now.front > -9 ? 26000 : 620) * Math.exp(-8.56 / S) * dt * clamp((S - 0.56) * 3);
            oxide[i] = Math.min(1.2, Math.sqrt(oxide[i] * oxide[i] + grow));
          }
          skin[i] = S; core[i] = C;
        }
        let P = plate[i];
        const edge = c > 0 ? c : Math.max(cover[i - 1] ?? 0, cover[i + 1] ?? 0, cover[i - nx] ?? 0, cover[i + nx] ?? 0) * 0.5;
        if (edge > 0) P += ((c > 0.02 ? core[i] : core[cover[i - 1] > 0.02 ? i - 1 : cover[i + 1] > 0.02 ? i + 1 : cover[i - nx] > 0.02 ? i - nx : cover[i + nx] > 0.02 ? i + nx : i]) - P) * edge * dt * 0.75;
        P -= (P - TEMPER_COOL) * dt * (1.6 + wet[i] * 7);
        P += (1.5 - P) * gain * 0.92;
        P += (1.16 - P) * pass;
        plate[i] = P;
        wet[i] *= 1 - dt * (1.1 + 2.2 * Math.max(0, (c > 0.02 ? skin[i] : P) - 0.4));
      }
    },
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

/* =============================================================================== pieces/temper */

/**
 * Temper: a word in hot-rolled steel is heated from inside, a line of water strikes it, and the black
 * scale cracks and falls off the metal. The heat is a diffusion on a grid, its colour is Planck's law;
 * scale grows back when a heat front passes over the bare steel, through straw and blue to black.
 */
const temperParams = {
  text: text('HOT', '文字', { max: 40, multiline: true, hint: '可換行；直幅會自動疊成幾行' }),
  font: font('800 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  ground: color('#0a0a0a', '鐵皮顏色', { hint: '字與鋼板表面氧化皮的底色' }),
  heat: num(1180, '最高溫度', { min: 780, max: 1320, step: 10, unit: '°C', hint: '780 暗紅，1000 橙，1200 以上接近白' }),
  conduct: num(0.55, '導熱', { min: 0, max: 1, hint: '低：熱留在原地；高：很快散到整個字' }),
  relief: num(0.11, '字的高度', { min: 0.02, max: 0.24, unit: 'em' }),
  flake: num(0.11, '鱗片大小', { min: 0.05, max: 0.4, unit: 'em' }),
  quench: num(-97, '水線方向', { min: -180, max: 180, step: 1, unit: '°', hint: '水掃過去的方向：-90 由上往下，0 由左往右' }),
  temper: num(0.65, '回火色', { min: 0, max: 1, hint: '裸鋼重新受熱時由草黃轉藍的彩度' }),
  glow: num(1, '輻射光', { min: 0, max: 2, hint: '熱字照在鋼板上的光' }),
  shimmer: num(0.6, '熱浪', { min: 0, max: 1.5, hint: '熱空氣讓後方晃動的程度' }),
  light: num(152, '主燈方向', { min: -180, max: 180, step: 1, unit: '°', hint: '貼著鋼板打過來的方向：90 = 上，180 = 左' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '水線和鱗片的動態模糊，0 = 關閉' }),
};
type TemperOptions = Values<typeof temperParams>;

function temperScore(): Score {
  const strike = 2.86, struck = strike + 0.3, clean = strike + 1.45, hold = 6.35, out = hold + 1.45, end = hold + 2.05;
  return {
    tracks: {
      heat: { label: '加熱', each: 0.09, keys: [
        { t: 0, v: 0.84, e: [0.3, 0, 0.4, 1] }, { t: 0.45, v: 0.68, e: 'linear' }, { t: 0.95, v: 0.74, e: [0.7, 0, 0.3, 1] }, { t: 1.5, v: 0.90, e: [0.7, 0, 0.4, 1] },
        { t: 2.1, v: 1.03, e: 'linear' }, { t: strike - 0.3, v: 1.03, e: 'hold' }, { t: strike, v: 0 },
      ] },
      jet: { label: '水線', count: 1, keys: [{ t: strike, v: 0, e: [0.3, 0.1, 0.7, 0.9] }, { t: struck, v: 1 }] },
      front: { label: '熱鋒', count: 1, keys: [{ t: hold, v: 0, e: [0.3, 0.12, 0.7, 0.9] }, { t: out, v: 1 }] },
      lamp: { label: '主燈', count: 1, keys: [
        { t: 0, v: 1.65, e: [0.3, 0, 0.4, 1] }, { t: 0.75, v: 0.4, e: 'linear' }, { t: strike, v: 0.42, e: [0.3, 0, 0.3, 1] }, { t: clean, v: 1.1, e: 'linear' }, { t: hold - 0.15, v: 1.1, e: curves.swing }, { t: hold + 0.6, v: 0.45, e: 'linear' }, { t: out - 0.1, v: 0.45, e: curves.swing }, { t: end - 0.1, v: 1.65 },
      ] },
      sweep: { label: '柔光箱', count: 1, keys: [{ t: 0, v: 0.5, e: 'linear' }, { t: strike, v: -0.5, e: [0.3, 0, 0.2, 1] }, { t: clean + 0.2, v: 0.16, e: 'linear' }, { t: hold, v: -0.42, e: 'linear' }, { t: end, v: 0.5 }] },
      orbit: { label: '鏡頭側移', count: 1, keys: [{ t: 0, v: -1, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: -1 }] },
      camera: { label: '鏡頭距離', count: 1, keys: [{ t: 0, v: 1, e: 'linear' }, { t: strike, v: 0.965, e: [0.05, 0.9, 0.2, 1] }, { t: strike + 0.5, v: 0.99, e: 'linear' }, { t: hold, v: 0.965, e: curves.swing }, { t: end, v: 1 }] },
      bath: { label: '水面起伏', count: 1, keys: [{ t: 0, v: 0.12, e: 'linear' }, { t: strike + 0.1, v: 0.12, e: curves.snap }, { t: struck + 0.1, v: 1, e: [0.1, 0.6, 0.3, 1] }, { t: hold, v: 0.12 }] },
    },
    marks: [{ t: strike, label: '水線' }, { t: strike + 0.75, label: '剝落' }, { t: hold, label: '熱鋒' }],
    hold,
    end,
  };
}

const TEMPER_TILE = 1024;
const TEMPER_TAN = 0.27;
const TEMPER_PITCH = 0.17;
const TEMPER_AIR = 640;                      // most flakes in the air at once
const temperTurn = (deg: number): [number, number] => [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];

/**
 * Colour of a black body between 600 and 1700 K. Its hue is Planck's; its brightness, which really spans
 * a factor of a million, is laid down the way negative film does it: compressed, then rolled off to white.
 */
function temperRamp(): Float32Array {
  const n = 256, out = new Float32Array(n * 2 * 4);
  const waves = [0.64, 0.55, 0.46];
  for (let i = 0; i < n; i++) {
    const k = (0.6 + ((i + 0.5) / n) * 1.1) * 1000;
    const red = Math.exp(22481 * (1 / 1050 - 1 / k)), level = red ** 0.56;
    const light = waves.map((w) => level * Math.exp((-14388 * (1 / w - 1 / 0.64)) / k) ** 0.92);
    // Film bleeds a little of the red record into the green one, and in the end into all three.
    const spill = [0, 0.085 * Math.max(0, level - 1.6) ** 1.1, 0.035 * Math.max(0, level - 4.5) ** 1.25];
    light.forEach((v, c) => {
      out[(n + i) * 4 + c] = clamp(1 - Math.exp(-(v * 0.86 + spill[c])));
      out[i * 4 + c] = clamp((v * 0.62 + spill[c] * 0.4) / 8);
    });
  }
  return out;
}

function temperMount(host: Host<TemperOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const paint = g.program(quadVert, temperFrag);
  const flakes = g.program(temperFlakeVert, temperFlakeFrag);
  const fields = g.program(quadVert, temperFieldFrag);
  const glows = g.program(quadVert, temperGlowFrag);
  const sum = g.program(quadVert, temperShedFrag);
  const blur = g.program(quadVert, temperBlurFrag);
  const breakUp = g.program(quadVert, temperCellFrag);
  const [scaleTile, steelTile] = [temperScaleFrag, temperSteelFrag].map((frag) => {
    const tile = g.target(TEMPER_TILE, TEMPER_TILE);
    g.begin(tile);
    g.program(quadVert, frag).use();
    g.draw();
    gl.bindTexture(gl.TEXTURE_2D, tile.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);
    return tile;
  });
  const ramp = g.texture({ data: temperRamp(), width: 256, height: 2, channels: 4 });
  const field = g.target(8, 8, { float: true });
  const glow = g.target(8, 8, { float: true });
  const near = [0, 1].map(() => g.target(8, 8, { float: true })), far = [0, 1].map(() => g.target(8, 8, { float: true }));
  const light = [0, 1].map(() => g.target(8, 8, { float: true }));
  const cell = g.target(8, 8, { float: true });

  /* Textures that are filled again when the word or the grid changes. */
  const sheet = (linearly: boolean): Tex => {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, linearly ? gl.LINEAR : gl.NEAREST);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    return { tex, width: 0, height: 0 };
  };
  const fill = (t: Tex, width: number, height: number, data: Float32Array, exact = false) => {
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (t.width === width && t.height === height) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.FLOAT, data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, exact ? gl.RGBA32F : gl.RGBA16F, width, height, 0, gl.RGBA, gl.FLOAT, data);
    t.width = width;
    t.height = height;
  };
  const wordTex = sheet(true), letterTex = sheet(true), plateTex = sheet(true), stateTex = sheet(false), seedTex = sheet(false);
  const air = { place: new Float32Array(TEMPER_AIR * 4), turn: new Float32Array(TEMPER_AIR * 4), fly: new Float32Array(TEMPER_AIR * 4), who: new Float32Array(TEMPER_AIR * 4) };
  const cards = g.mesh({
    corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1]) },
    place: { size: 4, data: air.place, instanced: true }, turn: { size: 4, data: air.turn, instanced: true },
    fly: { size: 4, data: air.fly, instanced: true }, who: { size: 4, data: air.who, instanced: true },
  }, ['corner', 'place', 'turn', 'fly', 'who']);

  let wide = 1.6, tall = 1, bath = -0.33;    // stage in world units, height of the water
  let grid: TemperGrid = { nx: 8, ny: 8, cell: 0.1, x0: 0, y0: 0 };
  let word: TemperWord | null = null;
  let letters = new Float32Array(0), plates = new Float32Array(0);
  let jetSpan: [number, number] = [0, 1];
  interface Flake { x: number; y: number; i: number; j: number; size: number; free: number; r: number[] }
  let shed: Flake[] = [];
  let span = [0, 0];                         // from the first crack to the last flake
  let sim: Sim<TemperState> | null = null;
  let simKey = '', cellKey = '', wordKey = '';

  /* ---- camera: depends on time only, so it can also turn a finger into a place on the steel ---- */
  const camera = (t: number) => {
    const s = host.score, D = (tall / 2 / TEMPER_TAN) * at(s, 'camera', t);
    const yaw = 0.10 * at(s, 'orbit', t), cp = Math.cos(TEMPER_PITCH), sp = Math.sin(TEMPER_PITCH), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const f = [-sy * cp, -sp, -cy * cp];
    return { eye: [-f[0] * D, -f[1] * D, -f[2] * D], f, r: [cy, 0, -sy], u: [-sy * sp, cp, -cy * sp], D };
  };
  const pick = (x: number, y: number, t: number): [number, number] => {
    const c = camera(t), a = (x * 2 - 1) * TEMPER_TAN * (wide / tall), b = (1 - y * 2) * TEMPER_TAN;
    const d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b);
    const k = (rise() - c.eye[2]) / d[2];
    return [c.eye[0] + d[0] * k, c.eye[1] + d[1] * k];
  };
  const rise = () => host.opts.relief * (word?.em ?? 0.3);

  function setWord() {
    const o = host.opts, short = Math.min(host.width, host.height);
    wide = host.width / short;
    tall = host.height / short;
    const upright = tall > wide;
    const cellSize = Math.max(1 / 76, Math.sqrt((wide * 1.16 * tall * 1.1) / 11500));
    const nx = Math.ceil((wide * 1.16) / cellSize), ny = Math.ceil((tall * 1.1) / cellSize);
    grid = { nx, ny, cell: cellSize, x0: (-nx * cellSize) / 2, y0: (-ny * cellSize) / 2 };
    // The word stands just above the water, near enough to see itself; what is left over is shared between water and air.
    const shore = 0.045, least = tall * (upright ? 0.12 : 0.15), air = 0.075;
    word = temperWord(o.text, o.font, wide, tall, {
      width: wide * (0.885 - 0.36 * o.relief), height: tall - least - shore - air,
      place: (h) => {
        bath = -tall / 2 + Math.max(least, Math.min(tall * 0.32, (tall - h - shore) * 0.6));
        return bath + shore + h / 2;
      },
    }, grid);
    fill(wordTex, word.field.width, word.field.height, word.field.data);
    letters = new Float32Array(nx * ny * 4);
    plates = new Float32Array(nx * ny * 4);
    wordKey = `${wordKey.length > 40 ? '' : wordKey}.${nx}${ny}`; // anything new: the plan of cracks and the heat depend on it
    simKey = cellKey = '';
  }

  /** How the scale will break: seeds, when each flake cracks, and when it lets go. */
  function setCells() {
    const o = host.opts, s = host.score, W = word!;
    const key = JSON.stringify([o.flake, o.seed, o.quench, s.tracks.jet, wordKey]);
    if (key === cellKey) return;
    cellKey = key;
    const way = temperTurn(o.quench);
    // The line comes from outside the frame and leaves it.
    const ends = [-1, 1].flatMap((a) => [-1, 1].map((b) => (a * wide * way[0] + b * tall * way[1]) / 2));
    jetSpan = [Math.min(...ends) - 0.12, Math.max(...ends) + 0.12];
    const size = Math.max(o.flake * W.em, Math.sqrt((W.box[2] * W.box[3]) / 2600));
    const nx = Math.ceil(W.box[2] / size) + 1, ny = Math.ceil(W.box[3] / size) + 1;
    const seeds = new Float32Array(nx * ny * 4), state = new Float32Array(nx * ny * 4);
    const passes = (d: number) => {
      const keys = s.tracks.jet.keys;
      let a = keys[0].t, b = keys[keys.length - 1].t;
      for (let i = 0; i < 14; i++) { const m = (a + b) / 2; if (mix(jetSpan[0], jetSpan[1], at(s, 'jet', m)) < d) a = m; else b = m; }
      return b;
    };
    shed = [];
    span = [1e9, 0];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = (j * nx + i) * 4, r = [0, 1, 2, 3, 4, 5, 6].map((k) => hash(i + 1, j + 1, o.seed * 7 + k));
      // A third of them stay out: flakes come in all sizes.
      const out = r[6] < 0.32 ? 60 : 0;
      seeds[a] = 0.06 + 0.88 * r[0] + out;
      seeds[a + 1] = 0.06 + 0.88 * r[1];
      if (out) continue;
      const x = W.box[0] + (i + seeds[a]) * size, y = W.box[1] + (j + seeds[a + 1]) * size;
      const when = passes(x * way[0] + y * way[1]);
      // Neighbours go together: where the water took hold first, the strain is largest.
      const late = 1 - temperPatch(x * 0.55 + 3, y * 0.55, o.seed + 5);
      const crack = when + 0.05 + 0.20 * r[2], free = when + 0.20 + 0.62 * late + 0.34 * r[3] * r[3];
      state.set([crack, free, r[4] * 6.283, r[5]], a);
      const gx = Math.round((x - grid.x0) / grid.cell - 0.5), gy = Math.round((y - grid.y0) / grid.cell - 0.5);
      let on = 0;
      const reach = Math.ceil((size * 1.2) / grid.cell);
      for (let q = -reach; q <= reach; q++) for (let p = -reach; p <= reach; p++) on = Math.max(on, W.cover[(gy + q) * grid.nx + gx + p] ?? 0);
      if (on > 0.05) shed.push({ x, y, i, j, size, free, r });
      span = [Math.min(span[0], crack), Math.max(span[1], free)];
    }
    fill(seedTex, nx, ny, seeds, true);
    fill(stateTex, nx, ny, state, true);
    const W1 = Math.round(W.field.width * 0.9), H1 = Math.round(W.field.height * 0.9);
    g.resize(cell, W1, H1);
    gl.disable(gl.DEPTH_TEST);
    g.blend('off');
    g.begin(cell);
    breakUp.use({ seeds: seedTex, box: W.box, cells: [nx, ny, size, 0] });
    g.draw();
  }

  function setHeat() {
    const o = host.opts, s = host.score;
    const key = JSON.stringify([wordKey, o.heat, o.conduct, o.quench, o.seed, s.tracks, s.hold]);
    if (key === simKey && sim) return;
    simKey = key;
    const last = span[1];
    const start = -wide / 2 - 0.12, goes = wide + 0.55;
    const none = s.tracks.front.keys[0].t;
    sim = new Sim(temperHeat({
      grid, word: word!, peak: (o.heat + 273) / 1000, conduct: o.conduct, seed: o.seed, way: temperTurn(o.quench), hand: pick,
      cue: (t) => ({
        heat: (i) => at(s, 'heat', t, i * Math.min(1, 6 / word!.units)),
        jet: at(s, 'jet', t) > 0 ? mix(jetSpan[0], jetSpan[1], at(s, 'jet', t)) + Math.max(0, t - s.tracks.jet.keys[s.tracks.jet.keys.length - 1].t) * 9 : -99,
        // A visitor's take goes on past the hold: then the front stays where it is.
        front: t > none && leaving ? start + goes * at(s, 'front', t) : -99,
        bare: t > last + 0.3,
      }),
    }), host.input);
  }
  let leaving = true;

  function pose(q: TemperState) {
    const n = grid.nx * grid.ny, c = word!.cover;
    for (let i = 0, a = 0; i < n; i++, a += 4) {
      const w = c[i] < 0.02 ? 0 : c[i];
      letters[a] = q.skin[i] * w; letters[a + 1] = q.core[i] * w; letters[a + 2] = q.oxide[i] * w; letters[a + 3] = w;
      plates[a] = q.plate[i]; plates[a + 1] = q.wet[i];
    }
    fill(letterTex, grid.nx, grid.ny, letters);
    fill(plateTex, grid.nx, grid.ny, plates);
  }

  /** Flakes that have let go and have not reached the water yet. */
  function airborne(t: number): number {
    let n = 0;
    const up = rise();
    for (const f of shed) {
      const age = t - f.free;
      if (age <= 0 || age > 1.2 || n >= TEMPER_AIR) continue;
      const [, , , , , a, b] = f.r;
      const lift = 0.35 + 0.5 * a, vx = (f.r[0] - 0.5) * 0.35;
      const x = f.x + vx * age, y = f.y + 0.10 * a * age - 2.6 * age * age, z = up + 0.004 + lift * 0.45 * age * Math.exp(-age * 1.5);
      if (y < bath - f.size) continue;
      const vy = 0.10 * a - 5.2 * age;
      // It peels from one side, then tumbles about that same axis.
      const spin = (5 + 13 * b) * age * (0.35 + 0.65 * smooth(0, 0.25, age)), dir = f.r[4] * 6.283, ca = Math.cos(dir), sa = Math.sin(dir), cs = Math.cos(spin);
      const squeeze = 1 / (Math.abs(cs) < 0.09 ? 0.09 * Math.sign(cs || 1) : cs);
      const own = 1.5 * (f.r[3] - 0.5) * age, co = Math.cos(own), so = Math.sin(own);
      const m = [ca * ca * squeeze + sa * sa, ca * sa * (squeeze - 1), ca * sa * (squeeze - 1), sa * sa * squeeze + ca * ca];
      const k = n * 4;
      air.place.set([x, y, z, f.size * 1.7], k);
      air.turn.set([m[0] * co - m[1] * so, m[0] * so + m[1] * co, m[2] * co - m[3] * so, m[2] * so + m[3] * co], k);
      const face = Math.sin(spin) * Math.sign(cs || 1);
      air.fly.set([vx, vy, ca * face, sa * face], k);
      air.who.set([f.x, f.y, f.i, f.j], k);
      n++;
    }
    if (n) (['place', 'turn', 'fly', 'who'] as const).forEach((name) => cards.update(name, air[name]));
    return n;
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!word || ['*', 'size', 'font', 'text', 'relief'].some((k) => changed.has(k))) setWord();
      return word!.units;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host, W = word!;
      setCells();
      setHeat();
      // Past the hold either the exit plays or a visitor's take goes on; they are different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold - 0.1); }
      pose(sim!.at(clock));

      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      /* temperatures drawn finer than they were computed, and their light, soft and softer */
      const gridSize = [grid.nx, grid.ny], fine = still ? 4 : 3;
      g.resize(field, grid.nx * fine, grid.ny * fine);
      g.begin(field);
      fields.use({ letters: letterTex, plate: plateTex, grid: gridSize });
      g.draw();
      g.resize(glow, grid.nx, grid.ny);
      g.begin(glow);
      glows.use({ letters: letterTex, plate: plateTex, ramp });
      g.draw();
      const soften = (src: Target, to: Target[], sigma: number, part: number) => {
        const w = Math.round(grid.nx * part), h = Math.round(grid.ny * part), k = sigma / 1.9;
        to.forEach((m) => g.resize(m, w, h));
        g.begin(to[1]); blur.use({ src, dir: [k / (grid.nx * grid.cell), 0] }); g.draw();
        g.begin(to[0]); blur.use({ src: to[1], dir: [0, k / (grid.ny * grid.cell)] }); g.draw();
      };
      soften(glow, near, 0.028, 1);
      soften(near[0], far, 0.11, 0.5);
      light.forEach((m, side) => {
        g.resize(m, grid.nx, grid.ny);
        g.begin(m);
        sum.use({ glowNear: near[0], glowFar: far[0], pace: [0.022 / (grid.nx * grid.cell), 0.022 / (grid.ny * grid.cell)], side });
        g.draw();
      });

      const cam = camera(t);
      const h = g.canvas.height;
      const blow = clock - s.tracks.jet.keys[0].t - 0.12;
      if (blow > 0 && blow < 1.2) cam.eye[1] += 0.006 * Math.exp(-blow * 7) * Math.sin(blow * 44);
      const lens = [(TEMPER_TAN * wide) / tall, TEMPER_TAN, (cam.D * TEMPER_TAN * 2) / h, bath];
      const [lx, ly] = temperTurn(o.light), low = 0.36, level = at(s, 'lamp', t);
      const len = Math.hypot(1, low);
      const lamp = [lx / len, ly / len, low / len, level];
      const sweep = at(s, 'sweep', t);
      const card = [lx * 0.42 + 0.55 * sweep, 0.16 + ly * 0.18, level, level * 1.1];
      const way = temperTurn(o.quench), open = o.shutter / 360 / 24;
      const jetT = (q: number) => mix(jetSpan[0], jetSpan[1], at(s, 'jet', q));
      const line = jetT(t), jetKeys = s.tracks.jet.keys;
      const raining = t > jetKeys[0].t && t < jetKeys[jetKeys.length - 1].t + 0.35 ? 1 : 0;
      const wave = at(s, 'bath', t), round = t / s.end;
      const boxes = { box: [W.box[0], W.box[1], 1 / W.box[2], 1 / W.box[3]], gridBox: [grid.x0, grid.y0, 1 / (grid.nx * grid.cell), 1 / (grid.ny * grid.cell)] };
      const view = { eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens };
      // Scale is a dark thing: a light colour is taken as a lighter scale, never as white paint.
      const own = linear(o.ground), tint = own.slice(0, 3).map((c) => c / (1 + 2.6 * (0.3 * own[0] + 0.6 * own[1] + 0.1 * own[2])));
      g.begin(null);
      paint.use({
        ...view, ...boxes, word: wordTex, cell, field, plateMap: plateTex, shed: light[0], shedFrom: light[1], glowFar: far[0], scaleTile, steelTile, state: stateTex, ramp,
        lamp, card, jet: [way[0], way[1], line + Math.max(0, t - jetKeys[jetKeys.length - 1].t) * 4, Math.abs(jetT(t + open / 2) - jetT(t - open / 2))],
        bath: [round * 2, round, -round, round * 2], heatwave: [0, -round * 8, -round * 13, o.shimmer],
        tint, now: t, rise: rise(), bevel: 0.028 * W.em, swell: 0.03 + 0.30 * wave, radiate: o.glow, tempered: o.temper, spray: raining, stage: t < span[0] ? 0 : t > span[1] ? 2 : 1, lens0: Math.max(wide * Math.abs(lx), tall * Math.abs(ly)) * 0.62,
      });
      g.draw();
      const n = airborne(t);
      if (n) {
        g.blend('over');
        flakes.use({ ...view, box: boxes.box, open, taps: still ? 6 : 3, cell, word: wordTex, scaleTile, lamp, tint, mirror: 1 });
        g.draw(cards, gl.TRIANGLES, n);
        flakes.use({ mirror: 0, taps: still ? 8 : quality > 0.75 ? 5 : 4 });
        g.draw(cards, gl.TRIANGLES, n);
        g.blend('off');
      }
    },
    dispose: () => {
      [wordTex, letterTex, plateTex, stateTex, seedTex].forEach((x) => gl.deleteTexture(x.tex));
      g.dispose();
    },
  };
}

const temper = define({
  id: 'temper',
  params: temperParams,
  score: temperScore,
  mount: temperMount,
  poster: 0.42,
  ratio: 0.5625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3.5,
  say: (o) => o.text,
});

export type { Piece, ScoreEdit, Key, Ease };
export { temper };
