/**
 * 柱鏡  Mirror
 * 紙上是一片拖開的色塊，只有一個位置能在鋼柱裡讀到字。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { mirror } from './mirror';
 *   const piece = mirror('#stage', { text: 'ONLY HERE' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 mirror.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={mirror} style={{ height: 480 }} />，選項寫成屬性。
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
 * 軌道　drop 鋼柱高度、orbit 繞行、fall 鏡頭下降、near 推近、sway 晃動
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 兩到三個短詞、粗體大寫最好；太長會分行，字就小了。直式畫面會改用較高的鋼柱。
 * · 紙上的圖是逐點反算出來的：從閱讀位置看，經過圓柱反射，剛好落回原本的字。鏡頭以外沒有任何東西在變形。
 * · 不含退場時停在對準的那一刻，鏡頭仍會微微飄移；含退場時鋼柱被抽走，繞滿一圈接回開頭。
 * · 深色紙配淺色字也成立，把「紙色」和「第一色」對調即可。
 * · 桌面與光影是同一個場景，沒有透明底。
 *
 * 選項
 *   text         'ONLY HERE'           文字，最多 30 字          文字：一到三個短詞最好，會自動分行；可自己換行
 *   font         字重與字體名稱                                  字體
 *                '900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   first        '#f0240a'             顏色                      第一色
 *   second       '#0a0a0a'             顏色                      第二色
 *   split        'last'                last | first | all | none  第二色印在
 *   paper        '#f4f4f2'             顏色                      紙色
 *   angle        26                    22–52 °                   閱讀俯角：字在這個高度才會正；越低，紙上拖得越長
 *   spread       0.88                  0.5–0.93                  繞柱寬度：字佔柱面多寬；越寬，紙上的扇形張得越開
 *   way          'right'               right | left              繞行方向
 *   sway         2                     0–4 °                     停留晃動：對準之後鏡頭左右飄多少，字會跟著彎
 *   brush        0.12                  0–1                       拉絲：0 = 鏡面；越高，倒影越糊，直向的光帶越寬
 *   lamp         -60                   -180–180 °                主燈方位：0 = 鏡頭這邊，負值在左，±180 在柱子後面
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

/* ======================================================================= pieces/mirror/shaders */

/** Paper fibre: a slope along the light and a density, tiling. Baked once. */
const mirrorToothFrag = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cell(vec2 p, float n) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(mod(i, n)), h1(mod(i + vec2(1.0, 0.0), n)), f.x), mix(h1(mod(i + vec2(0.0, 1.0), n)), h1(mod(i + 1.0, n)), f.x), f.y);
}
float tooth(vec2 p) {
  float a = cell(p * 24.0, 24.0) * 0.30 + cell(p * 61.0 + 7.0, 61.0) * 0.30 + cell(p * vec2(128.0, 97.0) + 3.0, 128.0 * 97.0) * 0.40;
  return a + 0.18 * cell(p * 7.0, 7.0);
}
void main() {
  float e = 1.0 / 512.0, a = tooth(uv);
  o = vec4(0.5 + (tooth(uv + vec2(e, 0.0)) - a) * 1.6, 0.5 + (tooth(uv + vec2(0.0, e)) - a) * 1.6, a / 1.18, 1.0);
}`;

/**
 * Light on the paper around the cylinder, in polar coordinates (angle; 0..1 inside its foot, then the logarithm of the
 * distance). x: how much of the key light arrives, y: how much of the room, z: key light thrown back by the steel.
 */
const MIRROR_FIELD = 10; // farthest distance in the map
const mirrorPolar = `
const float PI = 3.14159265;
const float FIELD = ${MIRROR_FIELD.toFixed(1)};
vec2 toMap(vec2 p) { float r = length(p); return vec2(atan(p.y, p.x) / (2.0 * PI), r < 1.0 ? 0.2 * r : 0.2 + max(0.8 * log(r) / log(FIELD), 0.0032)); }
vec2 fromMap(vec2 m) { float a = m.x * 2.0 * PI, r = m.y < 0.2 ? m.y / 0.2 : exp((m.y - 0.2) / 0.8 * log(FIELD)); return vec2(cos(a), sin(a)) * r; }
`;
const mirrorFieldFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec3 key;              // where the lamp stands
uniform vec2 pane;             // half its width and height
uniform vec2 body;             // foot and top of the cylinder
uniform float steel;
out vec4 o;
${mirrorPolar}
/* Along one direction, the stretch of the way that runs under the cylinder. */
vec2 chord(float m, float turn) {
  float s = m * sin(turn), k = sqrt(max(1.0 - s * s, 0.0));
  return max(m * cos(turn) + vec2(-k, k), 0.0);
}
void main() {
  vec2 p = fromMap(uv);
  float m = length(p), round_ = m < 1.0 ? PI : asin(1.0 / m);
  vec2 l = key.xy - p, to = -p / max(m, 1e-4);
  float far = length(l), wide = atan(pane.x / far);
  l /= far;
  float turn = m < 0.02 ? 0.0 : atan(l.x * to.y - l.y * to.x, dot(l, to));
  /* The lamp, sliced by height; across, the overlap of two arcs is known exactly. */
  float a = max(turn - round_, -wide), b = min(turn + round_, wide), over = clamp((b - a) / (2.0 * wide), 0.0, 1.0);
  if (m < 1.0) over = 1.0;
  vec2 run = chord(m, m < 1.0 ? turn : clamp(turn, -round_, round_) * 0.8);
  float lost = 0.0;
  for (int i = 0; i < 24; i++) {
    float h = key.z + pane.y * ((float(i) + 0.5) / 12.0 - 1.0), rise = h / far, w = pane.y / 12.0 / far * max(run.y, 0.2) + 0.002;
    lost += smoothstep(-w, w, run.y * rise - body.x) * smoothstep(-w, w, body.y - run.x * rise);
  }
  float lamp = 1.0 - over * lost / 24.0;
  /* The rest of the room is a dome: count what the cylinder takes out of it. */
  float gone = 0.0;
  float arc = m < 1.0 ? PI : round_;
  for (int i = 0; i < 12; i++) {
    float d = ((float(i) + 0.5) / 6.0 - 1.0) * arc;
    vec2 c = chord(m, m < 1.0 ? d : d * 0.99);
    vec2 e = vec2(body.x / max(c.y, 1e-3), body.y / max(c.x, 1e-3));
    e = e * e / (1.0 + e * e);
    gone += max(e.y - e.x, 0.0);
  }
  float dome = 1.0 - gone / 12.0 * arc / PI;
  /* What the steel throws back: the same reflection as the print's, with the lamp for an eye. */
  float back = 0.0;
  if (m > 1.0) for (int k = 0; k < 7; k++) {
    float s = (float(k) - 3.0) / 3.5;
    vec2 L = key.xy + vec2(-l.y, l.x) * pane.x * s;
    float dist = length(L);
    L /= dist;
    vec2 q0 = vec2(dot(p, vec2(-L.y, L.x)), dot(p, L));  // turned so that the lamp is straight ahead
    float phi = atan(q0.x, q0.y), t = phi * m / (2.0 * m - 1.0);
    for (int i = 0; i < 5; i++) {
      float sn = sin(t), cs = cos(t), w = q0.x * cs - q0.y * sn, v = q0.x * sn + q0.y * cs, lp = sqrt(max(1.0 + m * m - 2.0 * v, 1e-6));
      float g = sn - w / lp, dg = cs + v / lp - w * w / (lp * lp * lp);
      t -= clamp(g / max(dg, 0.05), -0.5, 0.5);
    }
    float cs = cos(t), v = q0.x * sin(t) + q0.y * cs, lp = sqrt(max(1.0 + m * m - 2.0 * v, 1e-6));
    float z = lp * key.z / dist, w = 0.02 + 0.14 * lp;
    if (cs > 0.0 && v > 1.0) back += cs / (cs + 2.0 * lp) * smoothstep(-w, w, z - body.x) * smoothstep(-w, w, body.y - z);
  }
  o = vec4(lamp, dome, steel * back / 7.0, 1.0);
}`;

const mirrorFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D word, tooth, field;
uniform vec3 eye0, eye1, right0, right1, up0, up1, front0, front1;  // now, and when the shutter closes
uniform vec4 lens0, lens1;     // shift, and half the frame
uniform vec4 body0, body1;     // middle of the cylinder, foot and top
uniform vec2 px;               // one pixel, in frames
uniform vec4 stand;            // where the word is read from: distance on the ground, height, cos and sin of the way down
uniform vec4 plate;            // the word there: left, bottom, one over width and height
uniform vec4 look;             // blank edge of the plate, texels, roughness, outer radius of the print
uniform vec3 paper, first, second, steel;
uniform vec3 key, keyRight, keyUp;
uniform vec4 pane;             // half width and height of the lamp, its radiance, strength on paper
uniform vec2 room;             // light from everywhere; tooth
uniform vec2 rim;              // the line on the paper where the cylinder belongs; where the paper ends
uniform float mirrored;        // the studio is set up the other way round when the camera comes from the left
uniform int taps;
uniform float loose;           // farther than this from the cylinder no edge of it can matter
out vec4 o;
${glslKit}${mirrorPolar}

/** One ray and the upright cylinder. x: inside its outline, y and z: height where the ray enters and leaves, w: how far away. */
vec4 meet(vec3 e, vec3 d, vec2 mid) {
  vec2 h = e.xy - mid;
  float a = max(dot(d.xy, d.xy), 1e-7), b = dot(h, d.xy), c = h.x * d.y - h.y * d.x, k = sqrt(max(a - c * c, 0.0));
  vec2 t = (-b + vec2(-k, k)) / a;
  return vec4(1.0 - abs(c) / sqrt(a), e.z + d.z * t, t.x);
}
/** Its outline, in parts that all change evenly across the frame: the straight sides, the discs at the top and at the foot, and where the middle of the ray is. */
vec4 outline(vec3 e, vec3 d, vec4 b) {
  vec2 h = e.xy - b.xy;
  float a = max(dot(d.xy, d.xy), 1e-7);
  vec2 t = min((b.wz - e.z) / d.z, 200.0);
  return vec4(1.0 - abs(h.x * d.y - h.y * d.x) / sqrt(a), t.x > 0.0 ? 1.0 - length(h + d.xy * t.x) : -1.0, t.y > 0.0 ? 1.0 - length(h + d.xy * t.y) : -1.0, e.z - d.z * dot(h, d.xy) / a);
}
const vec3 TUBE_A = vec3(0.032, -0.7314, -0.6820), TUBE_B = vec3(0.03, -0.9135, 0.4067);  // half width, and the way square to it
vec2 table(vec3 e, vec3 d) { return e.xy - d.xy * (e.z / d.z); }
/** Off the steel and down to the table. */
vec2 bounce(vec3 e, vec3 d, vec2 mid) {
  vec4 m = meet(e, d, mid);
  vec2 q = e.xy - mid + d.xy * m.w;
  q /= max(length(q), 1e-4);
  return mid + q - (d.xy - 2.0 * dot(d.xy, q) * q) * (m.y / d.z);
}
/** From a place on the steel, at angle t, to the picture that the reader sees. */
vec2 seen(float t, vec2 p) {
  float s = sin(t), c = cos(t);
  vec2 q = vec2(s, -c);
  float le = length(vec2(s, stand.x - c)), lp = length(p - q), z = stand.y * lp / (le + lp);
  float y = stand.x - c, h = z - stand.y, den = y * stand.z - h * stand.w;
  return (vec2(s, y * stand.w + h * stand.z) / den - plate.xy) * plate.zw;
}
/**
 * The print. For a place on the table: where on the steel must light turn to reach the reader (Alhazen's problem),
 * and which part of the word lies on that ray? Newton finds it; the slope of the answer gives the footprint.
 */
vec2 ink(vec2 p, vec2 da, vec2 db, vec2 dm, vec2 dr) {
  float r = length(p);
  float cut = length(da) + length(db) + 2.0 * length(dr);
  if (r > look.w + cut || r < 1.0 || p.y > rim.y) return vec2(0.0);
  float phi = atan(p.x, -p.y), far = r / max(r - 1.0, 0.002), near = stand.x / (stand.x - 1.0);
  float t = phi * far / (far + near), g = 0.0, dg = 1.0, s = 0.0, c = 1.0, w = 0.0, v = 0.0, lp = 1.0, le = 1.0;
  for (int i = 0; i < 4; i++) {
    s = sin(t); c = cos(t);
    w = p.x * c + p.y * s; v = p.x * s - p.y * c;
    lp = 1.0 / sqrt(max(1.0 + r * r - 2.0 * v, 1e-8)); le = 1.0 / sqrt(1.0 + stand.x * stand.x - 2.0 * stand.x * c);
    g = stand.x * s * le - w * lp;
    dg = stand.x * c * le - stand.x * s * stand.x * s * le * le * le + v * lp - w * w * lp * lp * lp;
    if (i < 3) t = clamp(t - clamp(g / max(dg, 0.08), -0.5, 0.5), -1.55, 1.55);
  }
  if (v < 1.02 || c * stand.x < 1.02) return vec2(0.0);
  vec2 at = seen(t, p);
  if (abs(at.x - 0.5) > 1.0 || abs(at.y - 0.5) > 1.0 + 40.0 * look.z) return vec2(0.0);
  /* How the picture moves when the place on the table does. */
  vec2 q = vec2(s, -c), slope = (vec2(c, s) * lp - w * (p - q) * lp * lp * lp) / dg;
  const float E = 0.004;
  vec2 ax = (seen(t + slope.x * E, p + vec2(E, 0.0)) - at) / E, ay = (seen(t + slope.y * E, p + vec2(0.0, E)) - at) / E;
  mat2 J = mat2(ax, ay);
  vec2 span = look.y / plate.zw * min(plate.z, plate.w);
  vec2 a = J * da * span, b = J * db * span, m = J * dm * span, f = J * dr * span;
  /* Everything that smears one pixel, as one ellipse: the pixel, the shutter, the brushed steel. */
  float xx = 0.7 * (a.x * a.x + b.x * b.x) + m.x * m.x + f.x * f.x, yy = 0.7 * (a.y * a.y + b.y * b.y) + m.y * m.y + f.y * f.y, xy = 0.7 * (a.x * a.y + b.x * b.y) + m.x * m.y + f.x * f.y;
  float mean = 0.5 * (xx + yy), off = sqrt(max(0.25 * (xx - yy) * (xx - yy) + xy * xy, 0.0));
  float major = sqrt(mean + off), minor = sqrt(max(mean - off, 0.0));
  vec2 way = off < 1e-9 ? vec2(1.0, 0.0) : abs(xx - mean - off) > abs(yy - mean - off) ? vec2(xy, mean + off - xx) : vec2(mean + off - yy, xy);
  way /= max(length(way), 1e-9);
  major = min(major, look.y);
  float n = clamp(ceil(major / max(minor, 0.9) * 1.4), 1.0, float(taps)), level = log2(max(max(minor, 0.9 * major / n), 0.7));
  vec2 step_ = way * major / span / n * 1.5;                // tapered ends, so the outer taps reach further
  // Every pixel opens its shutter at a slightly different moment: no copies to count.
  float late = n > 2.5 ? fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5 : 0.0;
  vec2 sum = vec2(0.0);
  float all = 0.0;
  for (int i = 0; i < 14; i++) {
    if (float(i) >= n) break;
    float k = float(i) - 0.5 * (n - 1.0) + late;
    vec2 u = at + step_ * k;
    vec2 inside = step(vec2(-0.03), u) * step(u, vec2(1.03));
    float weight = max(1.0 - 0.9 * abs(k) / (0.5 * n), 0.0);
    sum += textureLod(word, look.x + u * (1.0 - 2.0 * look.x), level).rg * inside.x * inside.y * weight;
    all += weight;
  }
  return sum / all;
}
/** What stands in the dark end of the room, as the waxed table shows it: two upright tubes and a faint backdrop. */
float wax(vec3 from, float fine) {
  vec2 a = -from.xy * vec2(mirrored, 1.0) / max(length(from.xy), 1e-3), wide = vec2(TUBE_A.x, TUBE_B.x);
  float gloss = 0.04 + 0.96 * pow(1.0 - clamp(from.z, 0.0, 1.0), 5.0);
  vec2 off = abs(vec2(dot(a, TUBE_A.yz), dot(a, TUBE_B.yz))) , ahead = vec2(dot(a, vec2(TUBE_A.z, -TUBE_A.y)), dot(a, vec2(TUBE_B.z, -TUBE_B.y)));
  float soft = max(fine, 0.03);
  vec2 on = clamp((wide - off) / soft + 0.5, 0.0, 1.0) * min(vec2(1.0), 2.0 * wide / soft) * step(0.0, ahead);
  return gloss * (8.0 * on.x + 6.0 * on.y + 0.09 * exp(-2.0 * (1.0 - a.y)));
}
/** Paper with its print and its light. The four vectors are what one pixel covers there, fine is the angle it covers. */
vec3 ground(vec2 p, vec2 da, vec2 db, vec2 dm, vec2 dr, vec3 from, vec2 mid, float fine) {
  /* Behind the paper's edge the table goes on: black, waxed, with a broad reflection of the lamp. */
  float past = clamp(0.5 + (p.y - rim.y) / (abs(da.y) + abs(db.y) + abs(dm.y) + abs(dr.y) + 0.01), 0.0, 1.0);
  float size = length(da) + length(db) + length(dm) + length(dr);
  vec2 q = p - mid;
  float reach = length(q);
  vec3 lit = reach > FIELD - 0.2 ? vec3(1.0, 1.0, 0.0) : mix(textureLod(field, toMap(q), 0.0).xyz, vec3(1.0, 1.0, 0.0), smoothstep(FIELD * 0.6, FIELD - 0.3, reach));
  vec3 way = key - vec3(p, 0.0);
  float d2 = dot(way, way), d = sqrt(d2), fall = way.z * way.z / d2 * dot(key, key) / d2;   // a large lamp seen at a slant
  float strong = pane.w * fall;
  vec3 h = normalize(from) + way / d, table_ = vec3(0.0);
  if (past > 0.0) {
    table_ += 0.006 * (strong * (lit.x + lit.z) + room.x * lit.y) + 0.035 * exp(-2.2 * dot(h.xy, h.xy) / (h.z * h.z)) * lit.x + wax(from, fine);
    if (past >= 1.0) return table_;
  }
  vec3 fibre = textureLod(tooth, p * 0.55, log2(max(size * 0.55 * 512.0, 1.0))).xyz;
  float grain = dot(fibre.xy - 0.5, way.xy) / way.z;
  vec3 light = vec3(strong * (lit.x * (1.0 + room.y * grain) + lit.z) + room.x * lit.y);
  vec2 k = ink(p, da, db, dm, dr);
  float r = length(p), line = clamp((rim.x * 0.5 + size * 0.35 - abs(r - 1.0)) / max(size * 0.7, 1e-4), 0.0, 1.0) * min(1.0, rim.x / max(size * 0.7, 1e-4));
  k.x = max(k.x, rim.x > 0.0 ? line : 0.0);
  float dark = clamp(k.x + k.y, 0.0, 1.0);
  vec3 c = mix(paper * (1.0 - 0.05 * room.y * (fibre.z - 0.5)), (first * k.x + second * k.y) / max(k.x + k.y, 1e-3), dark);
  /* Ink lies on the paper as a film and has a soft shine of its own. */
  float shine = exp(-40.0 * dot(h.xy, h.xy) / (h.z * h.z)) * lit.x;
  c = c * light + dark * (0.012 * light + 0.022 * shine);
  return past > 0.0 ? mix(c, table_, past) : c;
}
float pane_(vec3 d, vec3 n, vec3 r, vec3 u, vec2 half_, float soft) {
  float k = dot(d, n);
  if (k < 0.02) return 0.0;
  vec2 q = abs(vec2(dot(d, r), dot(d, u)) / k) - half_;
  vec2 e = 1.0 - smoothstep(-soft, soft, q);
  vec2 m = (q + half_) / half_;
  return e.x * e.y / (1.0 + 0.7 * dot(m, m));      // a soft box is brightest in its middle
}
/** The studio, for what looks up: a dark room, the lamp, two strips, a window far behind, and a pale wall low down. */
vec3 studio(vec3 d, float soft) {
  float dist = length(key);
  vec3 w = vec3(d.x * mirrored, d.yz);
  float c = pane.z * pane_(d, key / dist, keyRight, keyUp, pane.xy / dist, 0.05 + soft);
  vec3 a = normalize(vec3(-keyRight.xy * 0.2 - key.xy / dist, 0.55));
  c += 1.5 * pane_(d, a, normalize(vec3(-a.y, a.x, 0.0)), normalize(vec3(-a.x * a.z, -a.y * a.z, dot(a.xy, a.xy))), vec2(1.1, 0.10), 0.05 + soft);
  c += 2.6 * pane_(d, vec3(0.0, -0.45, 0.893), vec3(1.0, 0.0, 0.0), vec3(0.0, 0.893, 0.45), vec2(0.75, 0.10), 0.04 + soft);
  c += 18.0 * pane_(w, vec3(0.37, 0.795, 0.48), vec3(0.907, -0.422, 0.0), vec3(-0.202, -0.435, 0.877), vec2(0.085, 0.42), 0.02 + soft);
  c += 0.30 * exp(-abs(d.z) * 3.0) + 0.045;
  return vec3(c);
}
/** Light that a turned surface scatters up and down but not sideways: a lamp becomes a vertical streak. */
float streak(vec2 d, float down, float spread, vec2 lamp, float half_, float low, float high) {
  float a = atan(d.x * lamp.y - d.y * lamp.x, dot(d, lamp));
  float across = smoothstep(-half_ - 0.16, -half_ + 0.16, a) * (1.0 - smoothstep(half_ - 0.16, half_ + 0.16, a));
  return across * (atan((high + down) / spread) - atan((low + down) / spread)) / PI;
}
void main() {
  vec2 f = uv * 2.0 - 1.0;
  vec2 g = f * lens0.zw + lens0.xy;
  vec3 d = front0 + right0 * g.x + up0 * g.y, dx = right0 * (2.0 * px.x * lens0.z), dy = up0 * (2.0 * px.y * lens0.w);
  vec2 g1 = f * lens1.zw + lens1.xy;
  vec3 d1 = front1 + right1 * g1.x + up1 * g1.y;
  d.z = min(d.z, -0.02); d1.z = min(d1.z, -0.02);
  vec4 m = meet(eye0, d, body0.xy);
  float hit = 0.0, lid = 0.0, slide = 0.0;
  if (m.w > 0.0 && body0.z < min(40.0, eye0.z - 0.05) && m.x > -loose && m.y > body0.z - loose * 4.0 && m.z < body0.w + loose * 4.0) {
    /* Edges: how far inside, against how much that changes over one pixel and over the open shutter. */
    vec4 in0 = outline(eye0, d, body0), run = 2.0 * (outline(eye1, d1, body1) - in0);
    vec4 wide = abs(outline(eye0, d + dx, body0) - in0) + abs(outline(eye0, d + dy, body0) - in0) + abs(run) + 1e-5;
    vec3 cov = clamp(0.5 + in0.xyz / wide.xyz, 0.0, 1.0);
    lid = cov.y;
    float up = step(body0.z, in0.w) * step(in0.w, body0.w);
    hit = max(max(cov.y, cov.z), cov.x * up);
    slide = abs(run.y);
  }
  vec3 c = vec3(0.0);
  vec3 toEye = -normalize(d);
  if (hit < 1.0) {
    vec2 p = table(eye0, d);
    c = (1.0 - hit) * ground(p, table(eye0, d + dx) - p, table(eye0, d + dy) - p, (table(eye1, d1) - p) * 2.0, vec2(0.0), toEye, body0.xy, 2.0 * px.x * lens0.z);
  }
  if (hit > 0.0) {
    vec2 h = eye0.xy - body0.xy + d.xy * m.w;
    vec2 n = h / max(length(h), 1e-4);
    vec3 v = -toEye;
    float top = body0.w - m.y;                        // below the upper edge
    float wt = min(abs(meet(eye0, d + dx, body0.xy).y - m.y) + abs(meet(eye0, d + dy, body0.xy).y - m.y) + slide * abs(d.z) + 1e-4, 1.0);
    float side = 1.0 - lid / hit, bevel = 0.028;
    vec3 s = vec3(0.0);
    float face = clamp(-dot(v.xy, n), 0.0, 1.0);
    if (side > 0.0) {
      vec2 p = bounce(eye0, d, body0.xy);
      vec2 out_ = (d.xy - 2.0 * dot(d.xy, n) * n), way = normalize(out_ + 1e-6);
      float level = max(length(v.xy), 1e-3), down = atan(-v.z / level), long_ = length(p - body0.xy - n);
      // Rings left by the lathe tip the reflection up and down, the more the farther it has to go.
      vec2 rough = way * long_ * look.z * 2.0 / max(sin(down) * cos(down), 0.15);
      vec3 sees = ground(p, bounce(eye0, d + dx, body0.xy) - p, bounce(eye0, d + dy, body0.xy) - p, (bounce(eye1, d1, body1.xy) - p) * 2.0, rough, vec3(-way * level, -v.z), body0.xy, 4.0 * px.x * lens0.z * m.w / max(face, 0.05));
      float fres = pow(1.0 - face * level, 5.0);
      vec3 F = steel + (1.0 - steel) * fres;
      float rings = textureLod(tooth, vec2(0.37, m.y * 0.9), log2(max(wt * 0.9 * 512.0, 1.0))).z - 0.42;
      float spread = 0.10 + look.z * 6.0, dist = length(key.xy), low = atan((key.z - pane.y) / dist), high = atan((key.z + pane.y) / dist);
      float haze = pane.z * streak(way, down, spread, key.xy / dist, pane.x / dist, low, high);
      haze += 2.0 * streak(way, down, spread, vec2(-0.77 * mirrored, 0.638), 0.2, -0.1, 0.9);
      haze *= 1.0 + 1.5 * rings;
      F *= 1.0 + (0.06 + 0.5 * look.z) * rings;
      float lost = min(0.5, look.z * 3.0);
      s = side * (F * (sees * (1.0 - lost) + vec3(haze + lost * 0.35)));
    }
    if (side < 1.0) {
      vec3 q = eye0 + d * ((body0.w - eye0.z) / d.z);
      vec2 rad = q.xy - body0.xy;
      float r = length(rad);
      rad /= max(r, 0.02);
      vec3 sum = vec3(0.0);
      float sig = 0.10 + look.z * 2.0, rings = textureLod(tooth, vec2(0.71, r * 0.8), log2(max(wt * 0.8 * 512.0, 1.0))).z - 0.42;
      for (int i = 0; i < 9; i++) {
        float a = (float(i) - 4.0) / 4.0 + rings * 0.3;
        a *= 0.3 + 0.7 * abs(a);                       // most facets lie almost flat, a few lean a lot
        vec3 nn = normalize(vec3(rad * a * sig * 4.0, 1.0));
        sum += studio(reflect(v, nn), 0.09) / 9.0;
      }
      // Facing the lamp squarely it burns, as steel does, but never so far that the turning marks are lost.
      s += (1.0 - side) * steel * 1.45 * (1.0 - exp(-sum / 1.45)) * (1.0 + 0.7 * rings);
    }
    /* The broken edge between side and top catches whatever stands above it. */
    float be = clamp((bevel - top) / wt + 0.5, 0.0, 1.0) * side * smoothstep(0.02, 0.2, face) * min(1.0, bevel / wt * 2.0);
    vec3 nb = normalize(vec3(n, 1.0));
    s = mix(s, (steel + 0.1) * studio(reflect(v, nb), 0.25), be);
    c += hit * s;
  }
  c = mix(c, 0.8 + 0.2 * (1.0 - exp(-(c - 0.8) / 0.2)), step(0.8, c));
  o = vec4(toSrgb(c) + dither(gl_FragCoord.xy), 1.0);
}`;

/* =================================================================================== core/rand */

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

/* ======================================================================== pieces/mirror/optics */

/**
 * Geometry of the piece. Lengths are in radii of the cylinder, z is up, and the place the word is meant
 * to be read from lies towards -y. The orbit is centred on the axis, `turn` above the table.
 */
interface MirrorView {
  eye: number[]; right: number[]; up: number[]; front: number[];
  /** Middle of the frame and half its size, as tangents. The lens is shifted, never tilted, to compose. */
  lens: number[];
}
interface MirrorPlan {
  /** Height of the cylinder, and of the point the camera turns round. */
  tall: number; turn: number;
  /** Where the word is read from: distance, elevation, and the same as a place. */
  away: number; angle: number; eye: number[];
  /** The word in the picture plane of that place: left, bottom, width, height (tangents). */
  word: number[];
  /** Outer radius of the print, and how far behind the cylinder the paper ends. */
  reach: number; edge: number;
  /** Camera at both ends: distance, and lens for each. */
  far: number; nearLens: number[]; farLens: number[];
  tan: number[];
  /** On a tall stage the flat figure is laid on its side, where it is larger: how far it is turned. */
  lie: number;
}
const MIRROR_TOP = (80 * Math.PI) / 180; // elevation of the first and the last frame
const MIRROR_FOOT = 0.13;                        // the word starts this far above the paper

const mirrorEye = (az: number, el: number, d: number, turn: number) => [Math.sin(az) * Math.cos(el) * d, -Math.cos(az) * Math.cos(el) * d, turn + Math.sin(el) * d];

/** Axes from two angles, so that nothing flips when the camera passes over the top. */
function mirrorLook(az: number, el: number, d: number, turn: number, lens: number[]): MirrorView {
  const ca = Math.cos(az), sa = Math.sin(az), ce = Math.cos(el), se = Math.sin(el);
  return { eye: mirrorEye(az, el, d, turn), right: [ca, sa, 0], up: [-sa * se, ca * se, ce], front: [-sa * ce, ca * ce, -se], lens };
}
const mirrorDot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
function mirrorProject(v: MirrorView, p: number[]): number[] {
  const q = [p[0] - v.eye[0], p[1] - v.eye[1], p[2] - v.eye[2]];
  const z = mirrorDot(q, v.front);
  return [mirrorDot(q, v.right) / z, mirrorDot(q, v.up) / z];
}

/** Size everything from the shape of the word: `aspect` is its width over its height. */
function mirrorPlan(aspect: number, stage: number, angle: number, spread: number, side = 1): MirrorPlan {
  const most = stage > 1 ? 2.3 : stage > 0.75 ? 2.7 : 4;      // the tallest word a cylinder may carry in this frame
  const ce = Math.cos(angle), se = Math.sin(angle);
  let tall = 1.6, away = 7, turn = 0.6;
  let word = [0, 0, 0, 0];
  let view = mirrorLook(0, angle, away, turn, []);
  for (let i = 0; i < 6; i++) { // the size of the word and the place of the eye depend on each other
    turn = tall * 0.42;
    away = 7 + Math.max(0, tall - 1.8) * 1.6;
    view = mirrorLook(0, angle, away, turn, []);
    // Straight lines converge downwards on a cylinder seen from above, so the lowest line is the narrowest.
    const limb = mirrorProject(view, [Math.sqrt(1 - spread * spread * 0.2), -Math.sqrt(spread * spread * 0.2), MIRROR_FOOT]);
    let half = Math.abs(limb[0]) * spread;
    const c = Math.sqrt(Math.max(0, 1 - spread * spread));
    const low = mirrorProject(view, [spread, -c, MIRROR_FOOT])[1];
    const high = Math.min((half * 2) / aspect, (most * ce) / away);
    half = Math.min(half, (high * aspect) / 2);
    word = [-half, low, half * 2, high];
    // Height at which the ray to the top line meets the front of the cylinder.
    const s = low + high, dy = ce + s * se, dz = -se + s * ce;
    tall = clamp(view.eye[2] + ((view.eye[1] * -1 - 1) * dz) / dy + 0.26, 0.7, 6);
  }
  const eye = view.eye;
  /** Where the ray through a place in the picture ends up on the table. */
  const lands = (x: number, y: number) => {
    const d = [view.front[0] + view.right[0] * x + view.up[0] * y, view.front[1] + view.right[1] * x + view.up[1] * y, view.front[2] + view.right[2] * x + view.up[2] * y];
    const a = d[0] * d[0] + d[1] * d[1], b = eye[0] * d[0] + eye[1] * d[1], cr = eye[0] * d[1] - eye[1] * d[0];
    const k = (-b - Math.sqrt(Math.max(0, a - cr * cr))) / a;
    const q = [eye[0] + d[0] * k, eye[1] + d[1] * k, eye[2] + d[2] * k], n = 2 * (d[0] * q[0] + d[1] * q[1]), m = -q[2] / d[2];
    return [q[0] + (d[0] - n * q[0]) * m, q[1] + (d[1] - n * q[1]) * m];
  };
  const outline: number[][] = [];
  for (let i = 0; i <= 12; i++) for (const y of [word[1], word[1] + word[3]]) outline.push(lands(word[0] + (word[2] * i) / 12, y));
  const reach = Math.max(1.5, ...outline.map((p) => Math.hypot(p[0], p[1])));

  const edge = Math.max(1.06, ...outline.map((p) => p[1])) + 0.14;

  /* The last pose: the whole cylinder, with some of the print in front of it. */
  let x1 = 0, y0 = 9, y1 = -9;
  for (let i = 0; i < 24; i++) for (const z of [0, tall]) {
    const [x, y] = mirrorProject(view, [Math.cos((i * Math.PI) / 12), Math.sin((i * Math.PI) / 12), z]);
    x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const tanY = Math.max((y1 - y0) / 2 / 0.77, x1 / 0.84 / stage), tan = [tanY * stage, tanY];
  const slack = 2 * tanY - (y1 - y0);
  const nearLens = [0, y1 + slack * (stage > 1 ? 0.25 : 0.34) - tanY];

  /* The first pose: the print as a flat figure. */
  const box = [9, 9, -9, -9];
  const lie = stage < 0.8 ? (side * Math.PI) / 2 : 0;
  const over = mirrorLook(Math.PI + lie, MIRROR_TOP, 1000, 0, []);
  for (const p of [...outline, [0, edge + reach * 0.1]]) {
    const q = mirrorProject(over, [p[0], p[1], 0]);
    for (const k of [0, 1]) { box[k] = Math.min(box[k], q[k] * 1000); box[k + 2] = Math.max(box[k + 2], q[k] * 1000); }
  }
  const far = Math.max((box[2] - box[0]) / 2 / tan[0] / (lie ? 0.9 : 0.94), (box[3] - box[1]) / 2 / tan[1] / 0.96);
  const farLens = [(box[0] + box[2]) / 2 / far, (box[1] + box[3]) / 2 / far];
  return { tall, turn, away, angle, eye, word, reach, edge, far, nearLens, farLens, tan, lie };
}

/* ---- the word ---- */
interface MirrorLine { chars: string; /** Size against the first line, and its ink at that size: width, top, bottom, left. */ size: number; width: number; rise: number; drop: number; left: number }
interface MirrorBlock { lines: MirrorLine[]; /** Width over height, gaps included. */ aspect: number; count: number }
const MIRROR_EM = 200;

/** Every way of breaking the text that keeps Latin words whole. */
function mirrorBreaks(said: string): string[][] {
  const given = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (given.length !== 1) return [given.slice(0, 5)];
  const units: string[] = [];
  let glue = '';
  for (const word of given[0].split(/(\s+)/)) {
    if (/^\s+$/.test(word)) { glue = ' '; continue; }
    let run = '';
    const push = (s: string) => { if (s) { units.push(glue + s); glue = ''; } };
    for (const ch of graphemes(word)) {
      const stop = /^[\p{P}]$/u.test(ch);
      if (isCjk(ch) && !stop) { push(run); push(ch); run = ''; }
      else if (stop && !run && units.length) units[units.length - 1] += ch;
      else run += ch;
    }
    push(run);
  }
  const out: string[][] = [];
  for (let rows = 1; rows <= Math.min(5, units.length); rows++) {
    const lines: string[] = [];
    let i = 0, left = units.reduce((a, u) => a + u.length, 0);
    for (let r = 0; r < rows; r++) {
      const want = left / (rows - r);
      let line = '';
      while (i < units.length && (!line || (line.length + units[i].length / 2 <= want && units.length - i > rows - r - 1))) line += units[i++];
      if (r === rows - 1) while (i < units.length) line += units[i++];
      left -= line.length;
      lines.push(line.trim());
    }
    out.push(lines);
  }
  return out;
}

/** Lines set to one width where they are close enough, on their ink and not on their boxes. */
function mirrorBlock(lines: string[], font: string): MirrorBlock {
  const set = lines.map((chars) => {
    const m = measurer(font, MIRROR_EM).measureText(chars);
    return { chars, size: 1, left: m.actualBoundingBoxLeft / MIRROR_EM, width: Math.max(0.05, (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / MIRROR_EM), rise: Math.max(0.1, m.actualBoundingBoxAscent / MIRROR_EM), drop: m.actualBoundingBoxDescent / MIRROR_EM };
  });
  if (!set.length) return { lines: [], aspect: 1.5, count: 0 };
  const mean = Math.exp(set.reduce((a, l) => a + Math.log(l.width), 0) / set.length);
  for (const l of set) l.size = clamp(mean / l.width, 0.68, 1.6);
  const width = Math.max(...set.map((l) => l.width * l.size));
  const height = set.reduce((a, l) => a + (l.rise + l.drop) * l.size, 0) + mirrorGap(set) * (set.length - 1);
  return { lines: set, aspect: width / height, count: set.length };
}
const mirrorGap = (set: MirrorLine[]) => (0.1 * set.reduce((a, l) => a + (l.rise + l.drop) * l.size, 0)) / set.length;

/** The plate that gets printed: first colour in red, second in green, and nothing else on it. `edge` is the blank margin, as a share. */
const MIRROR_EDGE = 0.04;
function mirrorPlate(block: MirrorBlock, font: string, second: (line: number, of: number) => boolean, canvas: HTMLCanvasElement) {
  const long = 1536;
  const inner = 1 - 2 * MIRROR_EDGE;
  const w = Math.round(block.aspect >= 1 ? long : long * block.aspect), h = Math.round(block.aspect >= 1 ? long / block.aspect : long);
  canvas.width = Math.max(64, w);
  canvas.height = Math.max(64, h);
  const pen = canvas.getContext('2d')!;
  const spare = document.createElement('canvas');
  spare.width = canvas.width;
  spare.height = canvas.height;
  const ink = spare.getContext('2d')!;
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.globalCompositeOperation = 'lighter';
  if (!block.lines.length) return;
  const width = Math.max(...block.lines.map((l) => l.width * l.size));
  const em = (canvas.width * inner) / width;
  let y = canvas.height * MIRROR_EDGE;
  block.lines.forEach((l, i) => {
    const px = em * l.size;
    ink.globalCompositeOperation = 'source-over';
    ink.clearRect(0, 0, spare.width, spare.height);
    ink.font = fontAt(font, px);
    y += l.rise * px;
    ink.fillText(l.chars, (canvas.width - l.width * px) / 2 + l.left * px, y);
    y += l.drop * px + mirrorGap(block.lines) * em;
    // Coloured emoji are printed as solid shapes, like everything else.
    ink.globalCompositeOperation = 'source-in';
    ink.fillStyle = second(i, block.count) ? '#0f0' : '#f00';
    ink.fillRect(0, 0, spare.width, spare.height);
    pen.drawImage(spare, 0, 0);
  });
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

/* =============================================================================== pieces/mirror */

/**
 * Mirror: a cylindrical anamorphosis. The smear on the paper is the word, sent backwards through a steel cylinder from
 * one point in space. Only a camera at that point sees it straight; nothing is ever morphed, the camera just gets there.
 */
const params = {
  text: text('ONLY HERE', '文字', { max: 30, multiline: true, hint: '一到三個短詞最好，會自動分行；可自己換行' }),
  font: font('900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  first: color('#f0240a', '第一色'),
  second: color('#0a0a0a', '第二色'),
  split: pick('last', '第二色印在', { last: '最後一行', first: '第一行', all: '整個詞', none: '不印' }),
  paper: color('#f4f4f2', '紙色'),
  angle: num(26, '閱讀俯角', { min: 22, max: 52, step: 1, unit: '°', hint: '字在這個高度才會正；越低，紙上拖得越長' }),
  spread: num(0.88, '繞柱寬度', { min: 0.5, max: 0.93, hint: '字佔柱面多寬；越寬，紙上的扇形張得越開' }),
  way: pick('right', '繞行方向', { right: '順時針', left: '逆時針' }),
  sway: num(2, '停留晃動', { min: 0, max: 4, step: 0.1, unit: '°', hint: '對準之後鏡頭左右飄多少，字會跟著彎' }),
  brush: num(0.12, '拉絲', { min: 0, max: 1, hint: '0 = 鏡面；越高，倒影越糊，直向的光帶越寬' }),
  lamp: num(-60, '主燈方位', { min: -180, max: 180, step: 5, unit: '°', hint: '0 = 鏡頭這邊，負值在左，±180 在柱子後面' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};

function score(): Score {
  const land = 0.86, almost = 2.86, push = 3.2, lock = 3.78, hold = 6.05;
  const lift = hold + 0.14, end = hold + 2;
  return {
    tracks: {
      drop: { label: '鋼柱高度', unit: 'R', count: 1, keys: [
        { t: 0, v: 30, e: curves.fall }, { t: land, v: 0, e: curves.toss }, { t: land + 0.07, v: 0.05, e: curves.fall }, { t: land + 0.14, v: 0, e: 'hold' },
        { t: hold, v: 0, e: curves.swing }, { t: lift, v: 0.05, e: [0.34, 0.03, 0.9, 0.5] }, { t: lift + 0.86, v: 24, e: 'linear' }, { t: lift + 0.94, v: 50 },
      ] },
      // Round the top quickly; then slower and slower while there is something to watch in the steel; a stop just short of it.
      orbit: { label: '繞行', unit: '°', count: 1, keys: [
        { t: 0, v: 188, e: 'linear' }, { t: 1.08, v: 180, e: [0.55, 0.04, 0.72, 0.74] }, { t: 1.86, v: 84, e: [0.28, 0.42, 0.42, 1] }, { t: almost, v: 27, e: 'linear' }, { t: push, v: 24.5, e: [0.68, 0, 0.22, 1] },
        { t: lock - 0.1, v: -1.6, e: curves.swing }, { t: lock + 0.12, v: 0, e: 'hold' },
        { t: hold + 0.24, v: 0, e: [0.56, 0, 0.35, 1] }, { t: end, v: -172 },
      ] },
      fall: { label: '鏡頭下降', count: 1, keys: [
        { t: 1.02, v: 0, e: [0.5, 0, 0.6, 0.72] }, { t: 1.96, v: 0.6, e: [0.25, 0.5, 0.4, 1] }, { t: almost + 0.12, v: 0.935, e: 'linear' }, { t: push + 0.05, v: 0.945, e: [0.68, 0, 0.22, 1] }, { t: lock + 0.04, v: 1, e: 'hold' },
        { t: hold + 0.2, v: 1, e: [0.5, 0, 0.2, 1] }, { t: end - 0.3, v: 0 },
      ] },
      near: { label: '推近', count: 1, keys: [
        { t: 0, v: 0.04, e: 'linear' }, { t: 1.1, v: 0, e: [0.6, 0, 0.3, 1] }, { t: almost + 0.2, v: 0.9, e: 'linear' }, { t: push, v: 0.91, e: [0.7, 0, 0.2, 1] }, { t: lock, v: 1, e: 'linear' },
        { t: hold + 0.16, v: 1.05, e: [0.4, 0, 0.25, 1] }, { t: end - 0.2, v: 0.04 },
      ] },
      sway: { label: '晃動', count: 1, keys: [{ t: lock + 0.3, v: 0, e: curves.swing }, { t: lock + 1.1, v: 1, e: 'linear' }, { t: hold - 0.3, v: 1, e: curves.swing }, { t: hold + 0.5, v: 0 }] },
    },
    marks: [{ t: land, label: '落下' }, { t: lock, label: '對準' }, { t: lift, label: '抽走' }],
    hold,
    end,
  };
}

const MIRROR_DT = 1 / 240;
interface MirrorHand { live: boolean; /** 0 nobody, 1 the camera, 2 the cylinder. */ held: number; x: number; y: number; az: number; el: number; daz: number; del: number; cx: number; cy: number; vx: number; vy: number; ox: number; oy: number; /** Height at which the cylinder was taken. */ grip: number }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = g.program(quadVert, mirrorFrag);
  const cast = g.program(quadVert, mirrorFieldFrag);
  const field = g.target(384, 160, { float: true });
  gl.bindTexture(gl.TEXTURE_2D, field.tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  const tooth = g.target(512, 512);
  g.begin(tooth);
  g.program(quadVert, mirrorToothFrag).use();
  g.draw();
  gl.bindTexture(gl.TEXTURE_2D, tooth.tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.REPEAT);
  const plate: Tex = { tex: gl.createTexture()!, width: 1, height: 1 };
  const sheet = document.createElement('canvas');

  let plan: MirrorPlan = mirrorPlan(1.4, 1.6, 0.6, 0.84);
  let cut: string[] = [];
  let lit = '';                       // what the light on the paper was last worked out for

  /** The scripted camera, plus whatever a hand has added. Everything the pointer means depends on this and on time only. */
  const camera = (t: number, az = 0, el = 0): MirrorView => {
    const { score: s, opts: o } = host;
    const p = plan;
    const lock = s.marks?.[1]?.t ?? 0, q = t - lock - 0.3, sway = at(s, 'sway', t) * o.sway;
    const turn = ((o.way === 'left' ? -1 : 1) * at(s, 'orbit', t) + sway * Math.sin(q * 2.1)) * (Math.PI / 180) + p.lie * (1 - smooth(0, 1, at(s, 'fall', t)));
    const low = at(s, 'fall', t), near = at(s, 'near', t);
    const rise = clamp(MIRROR_TOP + (p.angle - MIRROR_TOP) * low + sway * 0.35 * Math.sin(q * 1.3 + 0.4) * (Math.PI / 180) + el, 0.3, 1.5);
    const far = p.far * Math.exp(Math.log(p.away / p.far) * near);
    const lens = [0, 1].map((k) => p.farLens[k] + (p.nearLens[k] - p.farLens[k]) * near);
    // On the way down the frame follows the middle of the print, which turns with the camera.
    return mirrorLook(turn + az, rise, far, p.turn, [...lens, p.tan[0], p.tan[1]]);
  };
  const lifted = (t: number) => Math.max(0, at(host.score, 'drop', t));
  const clip = (t: number) => Math.min(t, host.score.hold);
  /** Where the pointer touches a level plane. */
  const touch = (v: MirrorView, x: number, y: number, z: number): [number, number] => {
    const a = (x * 2 - 1) * v.lens[2] + v.lens[0], b = (1 - y * 2) * v.lens[3] + v.lens[1];
    const d = [0, 1, 2].map((i) => v.front[i] + v.right[i] * a + v.up[i] * b);
    const k = (z - v.eye[2]) / Math.min(d[2], -0.05);
    return [v.eye[0] + d[0] * k, v.eye[1] + d[1] * k];
  };
  /** Does the pointer lie on the cylinder? Then it comes back with the height at which it was taken. */
  const caught = (v: MirrorView, x: number, y: number, cx: number, cy: number): number => {
    for (let i = 0; i <= 12; i++) {
      const z = (plan.tall * (12 - i)) / 12, [px, py] = touch(v, x, y, z);
      if (Math.hypot(px - cx, py - cy) < 1.04) return z;
    }
    return -1;
  };

  const hands = new Sim<MirrorHand>({
    dt: MIRROR_DT,
    every: 60,
    init: () => ({ live: false, held: 0, x: 0, y: 0, az: 0, el: 0, daz: 0, del: 0, cx: 0, cy: 0, vx: 0, vy: 0, ox: 0, oy: 0, grip: 0 }),
    clone: (s) => ({ ...s }),
    advance(s, t, input) {
      const finger: Touch = input.at(t);
      if (!s.live && !finger.down) return;
      s.live = true;
      const now = clip(t);
      if (finger.down && !s.held) {
        const v = camera(now, s.az, s.el), z = lifted(now) < 0.2 ? caught(v, finger.x, finger.y, s.cx, s.cy) : -1;
        s.held = z >= 0 ? 2 : 1;
        s.x = finger.x;
        s.y = finger.y;
        if (s.held === 2) { s.grip = z; const p = touch(v, finger.x, finger.y, z); s.ox = s.cx - p[0]; s.oy = s.cy - p[1]; }
        else { s.ox = s.az; s.oy = s.el; }
      } else if (!finger.down) s.held = 0;

      if (s.held === 1) {
        const k = 26;
        const az = s.ox - (finger.x - s.x) * 2.6, el = clamp(s.oy + (finger.y - s.y) * 1.3, -0.3, 0.8);
        s.daz += (k * k * (az - s.az) - 2 * k * s.daz) * MIRROR_DT;
        s.del += (k * k * (el - s.el) - 2 * k * s.del) * MIRROR_DT;
      } else {
        // Let go, the camera swings on and is drawn back to the one place that reads.
        const k = 4.6, d = 0.62;
        s.daz += (-k * k * s.az - 2 * d * k * s.daz) * MIRROR_DT;
        s.del += (-k * k * s.el - 2 * 0.8 * k * s.del) * MIRROR_DT;
      }
      s.az += s.daz * MIRROR_DT;
      s.el += s.del * MIRROR_DT;

      if (s.held === 2) {
        const p = touch(camera(now, s.az, s.el), finger.x, finger.y, s.grip);
        let x = p[0] + s.ox, y = p[1] + s.oy;
        const far = Math.hypot(x, y), most = 1.9;
        if (far > 0.001) { const k = (most * Math.tanh(far / most)) / far; x *= k; y *= k; }
        const k = 34;                                  // steel on paper: it follows, a little late
        s.vx += (k * k * (x - s.cx) - 2 * k * s.vx) * MIRROR_DT;
        s.vy += (k * k * (y - s.cy) - 2 * k * s.vy) * MIRROR_DT;
      } else {
        const k = 5.6, d = 0.7;
        s.vx += (-k * k * s.cx - 2 * d * k * s.vx) * MIRROR_DT;
        s.vy += (-k * k * s.cy - 2 * d * k * s.vy) * MIRROR_DT;
      }
      s.cx += s.vx * MIRROR_DT;
      s.cy += s.vy * MIRROR_DT;
      if (!s.held && Math.abs(s.az) + Math.abs(s.el) + Math.hypot(s.cx, s.cy) < 1e-5 && Math.abs(s.daz) + Math.hypot(s.vx, s.vy) < 1e-4) s.az = s.el = s.cx = s.cy = s.daz = s.del = s.vx = s.vy = 0;
    },
  }, host.input);

  function set() {
    const o = host.opts;
    const stage = clamp(host.width / Math.max(1, host.height), 0.3, 3.4), angle = (o.angle * Math.PI) / 180;
    let best = 0;
    let made = mirrorBlock([], o.font);
    for (const lines of mirrorBreaks(o.text)) {
      const block = mirrorBlock(lines, o.font);
      const p = mirrorPlan(block.aspect, stage, angle, o.spread, o.way === 'left' ? -1 : 1);
      // Prefer the setting whose smallest line ends up largest on screen.
      const wide = Math.max(1, ...block.lines.map((l) => l.width * l.size));
      const size = ((p.word[2] / wide) * Math.min(...block.lines.map((l) => l.size), 9)) / Math.max(p.tan[0], p.tan[1]);
      if (size > best * 1.05) { best = size; made = block; cut = lines; }
    }
    plan = mirrorPlan(made.aspect, stage, angle, o.spread, o.way === 'left' ? -1 : 1);
    mirrorPlate(made, o.font, (i, n) => o.split === 'all' || (o.split === 'last' && i === n - 1) || (o.split === 'first' && i === 0), sheet);
    gl.bindTexture(gl.TEXTURE_2D, plate.tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE);
    plate.width = sheet.width;
    plate.height = sheet.height;
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (['*', 'size', 'font', 'text', 'split', 'angle', 'spread', 'way'].some((k) => changed.has(k))) set();
      hands.forget(0);
      return Math.max(1, cut.length);
    },
    onInput: (t) => hands.forget(t),
    draw({ t, clock, still, quality }) {
      const o = host.opts;
      const p = plan;
      const half = o.shutter / 360 / 24 / 2;
      const h = host.input.touches.length ? hands.at(clock) : null;
      const lead = h ? clock - Math.floor(clock / MIRROR_DT + 1e-6) * MIRROR_DT : 0;
      const moment = (d: number) => {
        const q = h ? clip(t + d) : t + d, k = lead + d;
        return { v: camera(q, h ? h.az + h.daz * k : 0, h ? h.el + h.del * k : 0), z: lifted(q), x: h ? h.cx + h.vx * k : 0, y: h ? h.cy + h.vy * k : 0 };
      };
      const a = moment(0), b = moment(half);

      /* The lamp: a large pane, some way off, tipped towards the table. */
      const turn = (o.lamp * Math.PI) / 180, dir = [Math.sin(turn), -Math.cos(turn)];
      const key = [dir[0] * 12.5, dir[1] * 12.5, 14], long = Math.hypot(...key), pane = [4.2, 3.4];
      const right = [-dir[1], dir[0], 0], up = [(-dir[0] * key[2]) / long, (-dir[1] * key[2]) / long, 12.5 / long];
      const steel = 0.62;
      const need = `${o.lamp},${p.tall},${a.z}`;
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      if (need !== lit) {
        lit = need;
        g.begin(field);
        cast.use({ key, pane, body: [a.z, a.z + p.tall], steel });
        g.draw();
      }
      g.begin(null);
      film.use({
        word: plate, tooth, field,
        eye0: a.v.eye, right0: a.v.right, up0: a.v.up, front0: a.v.front, lens0: a.v.lens,
        eye1: b.v.eye, right1: b.v.right, up1: b.v.up, front1: b.v.front, lens1: b.v.lens,
        body0: [a.x, a.y, a.z, a.z + p.tall], body1: [b.x, b.y, b.z, b.z + p.tall],
        px: [1 / g.canvas.width, 1 / g.canvas.height],
        stand: [-p.eye[1], p.eye[2], Math.cos(p.angle), Math.sin(p.angle)],
        plate: [p.word[0], p.word[1], 1 / p.word[2], 1 / p.word[3]],
        look: [MIRROR_EDGE, Math.max(plate.width, plate.height) * (1 - 2 * MIRROR_EDGE), 0.0006 + o.brush * o.brush * 0.05, p.reach + 0.05],
        paper: linear(o.paper).slice(0, 3), first: linear(o.first).slice(0, 3), second: linear(o.second).slice(0, 3), steel: [steel, steel * 1.005, steel * 1.01],
        key, keyRight: right, keyUp: up, pane: [pane[0], pane[1], 5, 0.95], room: [0.29, 0.55], rim: [0.01, p.edge],
        loose: 0.06 + 2.5 * Math.hypot(b.v.eye[0] - a.v.eye[0], b.v.eye[1] - a.v.eye[1], b.v.eye[2] - a.v.eye[2], b.x - a.x, b.y - a.y) + 2 * Math.abs(b.z - a.z),
        mirrored: o.way === 'left' ? -1 : 1,
        taps: still ? 14 : Math.round(5 + 5 * quality),
      });
      g.draw();
    },
    dispose() {
      gl.deleteTexture(plate.tex);
      g.dispose();
    },
  };
}

const mirror = define({
  id: 'mirror',
  params,
  score,
  mount,
  poster: 0.66,
  ratio: 0.625,
  interactive: 'press',
  settle: 2.8,
  say: (o) => o.text,
});

export type MirrorOptions = NonNullable<Parameters<typeof mirror>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { mirror };
