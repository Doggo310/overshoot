/**
 * 網點  Halftone
 * 鏡頭衝進印刷品，穿過一顆墨點，再退出來已是另一張。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { halftone } from './halftone';
 *   const piece = halftone('#stage', { from: './before.jpg', to: './after.jpg' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 halftone.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={halftone} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.56:1。
 *
 * 環境　需要 WebGL2。沒有、或顯示卡中途斷線時，同樣的字改用 Canvas 2D 繼續動，piece.failed 是 true，piece.why 寫原因；接得回來就自動接回。一頁最好不超過八件。
 * 手勢　拖曳與輕點會錄進時間軸，循環時回到示範動作；手指直向滑動仍是捲動頁面。不要互動就設 interactive: false。
 * 無障礙　系統開了「減少動態效果」時不自動播放，停在代表畫面；程式呼叫 play() 仍然會播。
 *
 * 方法　play() pause() replay() seek(秒) set({ 選項 }) destroy()　seek(秒, true) 會立刻畫完才返回
 * 讀取　time duration playing score failed why　rate 可寫　await piece.ready 等到字體與第一格就緒
 * 事件　piece.on('end', fn) 會傳回取消用的函式：ready play pause tick loop end take change fail recover
 * 輸出　ghost(秒) 取一格，capture({ width, height, fps }, 每格呼叫) 逐格輸出
 * 時間　傳 score: { tracks: { 軌道: { keys: [{ t: 秒, v: 值, e: 曲線 }] } } } 改節奏；曲線是 [x1, y1, x2, y2]、{ spring: [次數, 阻尼] }、'linear' 或 'hold'
 * 軌道　depth 深度、turn 旋轉、tilt 鏡頭俯仰、settle 煞車回彈、wave 墨面波紋、screen 網點浮現、slip 兩片夾角、swap 換片
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 兩張圖停住時都是原圖，不加紙紋、不調色；只有移動的那段才是印刷品。
 * · 落點選在主體上最有力，鏡頭會衝向那裡；手指按哪裡，就從哪裡進去。
 * · 四色會照圖的顏色分版，黑白圖自動只用黑版。單色會把整張圖換成落點的顏色。
 * · 網點越粗，途中越看得懂是印刷；50 以下接近海報，100 以上接近雜誌。
 * · 回程不移動鏡頭，兩片網點互轉、對準後換回第一張；只要單程就關掉退場。
 *
 * 選項
 *   from         ''                    網址、<img>、<canvas>、<video>  前
 *   to           ''                    網址、<img>、<canvas>、<video>  後
 *   wait         0.9                   0–4 秒                    開始前停留
 *   x            0.6                   0–1                       落點橫向：鏡頭衝向畫面的哪裡；0 = 左緣
 *   y            0.42                  0–1                       落點縱向：0 = 上緣
 *   dots         74                    30–150                    網點密度：畫面一邊排幾顆網點；越少越粗
 *   shape        'round'               round | square | line     網點形狀
 *   angle        45                    0–90 °                    網屏角度
 *   inks         'process'             process | black | core    油墨
 *   core         '#f0240a'             顏色                      落點顏色：鏡頭穿過的那一顆
 *   paper        '#f4f4f2'             顏色                      紙色
 *   gloss        0.7                   0–1                       墨膜光澤：0 = 粉面，1 = 未乾
 *   focus        0.6                   0–1                       景深：0 = 全部清楚
 *   twist        70                    -180–180 °                旋轉：往下衝的一路轉多少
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
const color = (value: string, label: string, s: Extra & { clear?: boolean } = {}): ColorParam => ({ kind: 'color', default: value, label, ...s });
const flag = (value: boolean, label: string, s: Extra = {}): FlagParam => ({ kind: 'flag', default: value, label, ...s });
const pick = <T extends string>(value: NoInfer<T>, label: string, of: Record<T, string>, s: Extra = {}): PickParam<T> => ({ kind: 'pick', default: value, label, of, ...s });
/** An address, an element that is already loaded, or nothing: then a plain card stands in. */
const media = (value: Media, label: string, s: Extra = {}): MediaParam => ({ kind: 'media', default: value, label, ...s });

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

/* ================================================================================== core/media */

/**
 * Pictures from outside. A transition is given two of them, and gets each back as a plate: a canvas of
 * exactly the stage's size, already cropped to fill it. One texture upload, and 0..1 is the whole stage.
 */
type Picture = HTMLImageElement | HTMLCanvasElement | HTMLVideoElement | ImageBitmap | OffscreenCanvas;
/** The address of an image or a film, something already loaded, or a name given to provide(). Empty: a plain card. */
type Media = string | Picture;
/** Paints a picture at the size it is needed in, so it can be composed for a wide or a tall stage. */
type Scene = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;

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

interface Known { paint: Scene; /** Fetches what the scene is made of; asked once, when it is first shown. */ fetch?: () => Promise<unknown>; wait?: Promise<unknown>; here: boolean }
const scenes = new Map<string, Known>();

type Loaded = { el: HTMLImageElement | HTMLVideoElement; state: 'loading' | 'here' | 'broken'; wait: Promise<void> };
const loads = new Map<string, Loaded>();
const isFilm = (src: string) => /\.(mp4|webm|mov|m4v)([?#]|$)|#video$/i.test(src);

function load(src: string): Loaded {
  const known = loads.get(src);
  if (known) return known;
  const el = isFilm(src) ? document.createElement('video') : new Image();
  // Without this a picture from another address could be shown but never drawn by the graphics card.
  if (!/^(blob|data):/.test(src)) el.crossOrigin = 'anonymous';
  const entry: Loaded = { el, state: 'loading', wait: Promise.resolve() };
  entry.wait = new Promise<void>((done) => {
    const end = (state: Loaded['state']) => () => {
      if (entry.state === 'loading') entry.state = state;
      if (state === 'broken') console.warn(`overshoot: cannot use the picture "${src.slice(0, 120)}". Check the address; a picture from another site needs its permission (CORS).`);
      done();
    };
    el.addEventListener(el instanceof HTMLImageElement ? 'load' : 'loadeddata', end('here'), { once: true });
    el.addEventListener('error', end('broken'), { once: true });
  });
  if (el instanceof HTMLVideoElement) {
    el.muted = el.loop = el.playsInline = el.autoplay = true;
    el.preload = 'auto';
  }
  el.src = src.replace(/#video$/, '');
  if (el instanceof HTMLVideoElement) el.play().catch(() => { /* not allowed to play by itself: its first frame will do */ });
  loads.set(src, entry);
  return entry;
}

/** What is shown until there is a picture: a poster with one letter, light or dark. */
function card(ctx: CanvasRenderingContext2D, w: number, h: number, second: boolean) {
  const s = Math.min(w, h);
  ctx.fillStyle = second ? '#f4f4f2' : '#0a0a0a';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = second ? '#0a0a0a' : '#f4f4f2';
  ctx.font = `900 ${s * 1.18}px "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(second ? 'B' : 'A', w * (second ? 0.62 : 0.38), h / 2 + s * 0.42);
}

const sizeOf = (p: Picture): [number, number] => (p instanceof HTMLImageElement ? [p.naturalWidth, p.naturalHeight] : p instanceof HTMLVideoElement ? [p.videoWidth, p.videoHeight] : [p.width, p.height]);
const usable = (p: Picture) => (p instanceof HTMLImageElement ? p.complete && p.naturalWidth > 0 : p instanceof HTMLVideoElement ? p.readyState >= 2 : p.width > 0);

const mediaKit: MediaKit = (changed) => {
  type Kept = { canvas: HTMLCanvasElement; version: number; sign: string; src: Media | null; wait?: Promise<unknown> };
  const kept = new Map<string, Kept>();
  return {
    get(key, src, width, height, scale) {
      let k = kept.get(key);
      if (!k) kept.set(key, (k = { canvas: document.createElement('canvas'), version: 0, sign: '', src: null }));
      k.wait = undefined;
      const scene = typeof src === 'string' ? scenes.get(src) : undefined;
      let picture: Picture | null = typeof src === 'string' ? null : src;
      if (typeof src === 'string' && src && !scene) {
        const got = load(src);
        if (got.state === 'here') picture = got.el;
        else if (got.state === 'loading') k.wait = got.wait;
      } else if (scene && !scene.here) {
        scene.wait ??= scene.fetch!().then(() => {}, (e) => console.warn(`overshoot: ${String(src)} is not complete`, e)).then(() => { scene.here = true; });
        k.wait = scene.wait;
      } else if (picture && !usable(picture)) {
        const el = picture as HTMLImageElement | HTMLVideoElement;
        k.wait = new Promise<void>((r) => { for (const e of ['load', 'loadeddata', 'error']) el.addEventListener(e, () => r(), { once: true }); });
        picture = null;
      }
      const [w, h] = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
      const when = picture instanceof HTMLVideoElement ? picture.currentTime : 0;
      const sign = `${w}x${h} ${picture || scene?.here ? 1 : 0} ${when}`;
      if (sign === k.sign && src === k.src) return k;
      if (k.wait) void k.wait.then(changed);
      k.sign = sign;
      k.src = src;
      k.canvas.width = w;
      k.canvas.height = h;
      const ctx = k.canvas.getContext('2d')!;
      if (picture) {
        const [pw, ph] = sizeOf(picture);
        const fill = Math.max(w / pw, h / ph);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(picture, (w - pw * fill) / 2, (h - ph * fill) / 2, pw * fill, ph * fill);
      } else {
        ctx.scale(scale, scale);
        if (scene?.here) scene.paint(ctx, width, height);
        else card(ctx, width, height, key === 'to');
      }
      k.version++;
      return k;
    },
    standin(ctx, from, to, w, h, share) {
      ctx.drawImage(to, 0, 0, w, h);
      if (share >= 1) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w * (1 - share), h);
      ctx.clip();
      ctx.drawImage(from, -w * share * 0.35, 0, w, h);
      ctx.restore();
    },
  };
};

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

/* ===================================================================== pieces/halftone/shaders */

/** Moments of the open shutter a frame may be made of. */
const HALFTONE_MOMENTS = 8;
/** Looks at the picture along the way it goes in one of them. */
const HALFTONE_LOOKS = 12;

/** The picture as it is, for the moments when nothing is happening to it. */
const halftoneRestFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D pic;
out vec4 o;
void main() { o = vec4(textureLod(pic, vec2(uv.x, 1.0 - uv.y), 0.0).rgb, 1.0); }`;

/**
 * Colour separation: how much of each ink the neighbourhood of a dot needs. Everything grey goes into the
 * black plate, so a black-and-white picture prints in one ink. The square root is the light that gets lost
 * between the dots: on paper a 50 % dot looks darker than half.
 */
const halftoneSplitFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D pic;
uniform vec2 reach;
uniform float lod, single;
out vec4 o;
${glslKit}
void main() {
  vec3 sum = vec3(0.0);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    vec2 at = uv + (vec2(float(x), float(y)) - 1.5) * reach;   // the sheet of inks reads from the top, like the picture
    sum += toLinear(textureLod(pic, at, lod).rgb);
  }
  vec3 c = sqrt(clamp(sum / 16.0, 0.0, 1.0));
  if (single > 0.5) c = vec3(sqrt(dot(c * c, vec3(0.2126, 0.7152, 0.0722))));
  float white = max(c.r, max(c.g, c.b));
  o = vec4(white > 0.004 ? 1.0 - c / white : vec3(0.0), 1.0 - white);
}`;

/** Paper: height and slope of the fibres, and how unevenly ink sinks into them. Baked once, repeats. */
const halftonePaperFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D felt;
uniform float texel;
out vec4 o;
float h(vec2 p) { return textureLod(felt, p, 1.0).r * 0.3 + textureLod(felt, p, 2.2).r * 0.4 + textureLod(felt, p, 4.0).r * 0.5 - 0.1; }
void main() {
  float l = h(uv - vec2(texel, 0.0)), r = h(uv + vec2(texel, 0.0)), d = h(uv - vec2(0.0, texel)), u = h(uv + vec2(0.0, texel));
  o = vec4(clamp(vec2(r - l, u - d) * 1.6 + 0.5, 0.0, 1.0), h(uv), textureLod(felt, uv, 5.0).r);
}`;

/** One dot of a screen: shared by the dive and by the two films of the way back. */
const halftoneDot = `
const vec3 CYAN = vec3(0.0, 0.42, 0.74), MAGENTA = vec3(0.79, 0.0, 0.22), YELLOW = vec3(1.0, 0.78, 0.0);
// Three shapes, three programs: middle() is the middle of the dot a place belongs to, in cells; sizeOf() half
// the size of a dot that covers this much of its cell; reachOf() how far out a place lies, and which way out is.
#if SHAPE == 0
vec2 middle(vec2 c) { return floor(c + 0.5); }
float sizeOf(float a) {
  // Beyond 78 % round dots run into each other.
  float over = clamp((a - 0.7854) / 0.2146, 0.0, 1.0);
  return sqrt(min(a, 0.7854) / 3.14159265) + 0.2071 * over * over * (1.0 - 0.18 * (1.0 - over));
}
float reachOf(vec2 e, out vec2 dir) { float l = length(e); dir = l < 1e-4 ? vec2(1.0, 0.0) : e / l; return l; }
#elif SHAPE == 1
vec2 middle(vec2 c) { return floor(c + 0.5); }
float sizeOf(float a) { return 0.5 * sqrt(a); }
float reachOf(vec2 e, out vec2 dir) {
  // A square with the corners a press leaves: a little round.
  vec2 q = abs(e), q2 = q * q, q4 = q2 * q2;
  float l = pow(dot(q4, q4) + 1e-12, 0.125);
  vec2 k = q / l, k2 = k * k;
  dir = normalize(k2 * k2 * k2 * k * vec2(e.x < 0.0 ? -1.0 : 1.0, e.y < 0.0 ? -1.0 : 1.0) + vec2(1e-6, 0.0));
  return l;
}
#else
vec2 middle(vec2 c) { return vec2(floor(c.x + 0.5), c.y); }
float sizeOf(float a) { return 0.5 * a; }
float reachOf(vec2 e, out vec2 dir) { dir = vec2(e.x < 0.0 ? -1.0 : 1.0, 0.0); return abs(e.x); }
#endif
/** How much of a pixel the dot covers, seen sharply: 'blur' is the half width of the edge in cells. */
float cover(float inside, float size, float blur) {
  float c = smoothstep(-blur, blur, inside);
#if SHAPE != 2
  c *= size * size / (size * size + 0.16 * blur * blur + 1e-6);
#endif
  return c;
}
`;

const halftoneDiveFrag = (shape: number) => `#version 300 es
#define SHAPE ${shape}
precision highp float;
precision highp int;
#define MOMENTS ${HALFTONE_MOMENTS}
#define LOOKS ${HALFTONE_LOOKS}
in vec2 uv;
uniform sampler2D picA, picB, sepA, sepB, felt;
uniform int moments, looks;
uniform mat3 lens[MOMENTS + 1]; // stage pixel to paper, seen by the tilted camera: the borders of the moments
uniform vec2 home[MOMENTS + 1]; // where the dot is on the stage, at the same borders
uniform vec2 seen[MOMENTS];     // print, closeness
uniform vec4 world[MOMENTS];    // which picture, pitch, size of the red dot, how much the cells near it are evened out
uniform float lie[MOMENTS];     // turn of the paper texture
uniform vec4 plane[MOMENTS];    // facing of the paper, age of the ripple
uniform vec2 stage, spot;       // in CSS pixels
uniform float pixel, angle, pitch0, focus, gloss, rough, single;
uniform vec3 core, paper;
out vec4 o;
${glslKit}
${halftoneDot}
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
vec4 inksAt(bool second, vec2 q) { vec2 at = (spot + q) / stage; return second ? textureLod(sepB, at, 0.0) : textureLod(sepA, at, 0.0); }
float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

/*
 * The open shutter draws every place on the paper out into a short line. How much of that line is ink can be
 * worked out exactly: walk from cell to cell and add up the chords. Nothing is sampled, so nothing can be counted.
 */
/** A soft step, summed up to x. */
float ramp(float x, float b) { float y = clamp((x + b) / (2.0 * b), 0.0, 1.0); return x > b ? x : 2.0 * b * y * y * y * (1.0 - 0.5 * y); }
/** Where a line enters a dot and where it leaves: place and softness of either edge. 'full' is how dark it gets between them. */
vec4 chord(vec2 p, vec2 u, float size, float b, out float full) {
#if SHAPE == 0
  float mid = -dot(p, u), d2 = max(dot(p, p) - mid * mid, 0.0);
  float wide = sqrt(max((size + b) * (size + b) - d2, 0.0));
  float core = size > b ? sqrt(max((size - b) * (size - b) - d2, 0.0)) : 0.0;
  float h = 0.5 * (wide + core), s = max(0.5 * (wide - core), 1e-4);
  full = smoothstep(-b, b, size - sqrt(d2)) * size * size / (size * size + 0.16 * b * b + 1e-6);
  return vec4(mid - h, s, mid + h, s);
#else
  vec2 way = vec2(u.x < 0.0 ? -1.0 : 1.0, u.y < 0.0 ? -1.0 : 1.0), k = 1.0 / max(abs(u), vec2(1e-4)), at = -p * way * k;
  vec2 wide = (size + b) * k, core = (size - b) * k;
#if SHAPE == 1
  float o0 = max(at.x - wide.x, at.y - wide.y), o1 = min(at.x + wide.x, at.y + wide.y);
  float i0 = max(at.x - core.x, at.y - core.y), i1 = min(at.x + core.x, at.y + core.y);
#else
  float o0 = at.x - wide.x, o1 = at.x + wide.x, i0 = at.x - core.x, i1 = at.x + core.x;
#endif
  if (o1 <= o0) { full = 0.0; return vec4(0.0, 1.0, 0.0, 1.0); }
  float mid = clamp(0.5 * (i0 + i1), o0, o1);
  vec2 e = abs(p + u * mid);
#if SHAPE == 1
  full = smoothstep(-b, b, size - max(e.x, e.y)) * size * size / (size * size + 0.16 * b * b + 1e-6);
#else
  full = smoothstep(-b, b, size - e.x);
#endif
  i0 = min(i0, mid);
  i1 = max(i1, mid);
  return vec4(0.5 * (o0 + i0), max(0.5 * (i0 - o0), 1e-4), 0.5 * (o1 + i1), max(0.5 * (o1 - i1), 1e-4));
#endif
}
/** Ink on the stretch from t0 to t1 of such a line. */
float inked(vec4 e, float t0, float t1) { return ramp(t1 - e.x, e.y) - ramp(t0 - e.x, e.y) - ramp(t1 - e.z, e.w) + ramp(t0 - e.z, e.w); }
float wave(float x) { x = abs(x) * 3.14159265; return x < 1e-3 ? 1.0 : sin(x) / x; }
/**
 * The same screen once a dot is as small as the blur, or the line runs over many of them: its lowest waves,
 * each weakened by lens and shutter in its own direction. What stays when they are gone is the plain average.
 */
float haze(vec2 c, float a, vec2 w, float b) {
  float near = exp(-7.0 * b * b);
#if SHAPE == 2
  return clamp(a + 2.5 * a * (1.0 - a) * cos(6.2831853 * c.x) * wave(w.x) * near, 0.0, 1.0);
#else
  float one = 1.6 * a * (1.0 - a) * near;
  float two = one * (1.22 - 2.1 * a) * near;
  return clamp(a + one * (cos(6.2831853 * c.x) * wave(w.x) + cos(6.2831853 * c.y) * wave(w.y))
    + two * (cos(6.2831853 * (c.x + c.y)) * wave(w.x + w.y) + cos(6.2831853 * (c.x - c.y)) * wave(w.x - w.y)), 0.0, 1.0);
#endif
}
/** The tone a dot is given. Around the red one the cells are evened out, whatever is printed there. */
float toneAt(vec2 m, vec2 shift, float pitch, mat2 r, vec4 one, bool second, float close, float even) {
  vec4 k = inksAt(second, (m - shift) * pitch * r);
  if (one.x < 0.5) return dot(k.xyz, one.yzw);
  float a = mix(clamp(k.w, 0.035 * close, 0.94 + 0.06 * (1.0 - close)), 0.34 + 0.16 * rnd(m + 3.0), even);
  // Close up the red dot stands on bare paper; from afar it is one of many.
  return a * (max(abs(m.x), SHAPE == 2 ? 0.0 : abs(m.y)) < 0.5 ? 1.0 - close : 1.0);
}
/** One ink of the screen, along the way a place on the paper goes while the shutter is open. */
float plate(vec2 q, float ang, float pitch, vec2 shift, vec4 one, bool second, vec2 way, float b, float rag, float mean, float close, float even) {
  if (mean < 0.012 && one.x < 0.5) return 0.0;
  mat2 r = turn(-ang);
  vec2 c = r * q / pitch + shift, w = r * way / pitch;
#if SHAPE == 2
  w.y = 0.0;   // along a line nothing changes
#endif
  float len = length(w);
  float far = max(smoothstep(0.15, 0.32, b), smoothstep(1.7, 2.6, len));
  float soft = far > 0.0 ? haze(c, mean, w, b) : 0.0;
  if (far >= 1.0) return soft;
  float sum = 0.0;
  float full;
  if (len < 0.25 * b) {
    vec2 m = middle(c), dir;
    float size = sizeOf(toneAt(m, shift, pitch, r, one, second, close, even)) + rag;
    sum = cover(size - reachOf(c - m, dir), size, b);
  } else {
    vec2 u = w / len, p = c - 0.5 * w, m = middle(p);
    vec2 go = vec2(u.x < 0.0 ? -1.0 : 1.0, u.y < 0.0 ? -1.0 : 1.0);
    vec2 pace = 1.0 / max(abs(u), vec2(1e-5));
    vec2 next = (0.5 - (p - m) * go) * pace;
#if SHAPE == 2
    next.y = 1e6;
#endif
    float t = 0.0;
    for (int i = 0; i < 5; i++) {
      float stop = min(len, min(next.x, next.y));
      float size = sizeOf(toneAt(m, shift, pitch, r, one, second, close, even)) + rag;
      vec4 e = chord(p - m, u, size, b, full);
      sum += full * inked(e, t, stop);
      t = stop;
      if (t >= len) break;
      if (next.x < next.y) { m.x += go.x; next.x += pace.x; } else { m.y += go.y; next.y += pace.y; }
    }
    sum = clamp(sum / max(t, 1e-5), 0.0, 1.0);
  }
  return mix(sum, soft, far);
}

void main() {
  vec2 px = vec2(uv.x, 1.0 - uv.y) * stage;
  vec3 sum = vec3(0.0);
  float n = float(moments);
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  for (int i = 0; i < MOMENTS && i < moments; i++) {
    vec4 K = world[i], F = plane[i];
    vec2 p = px - 0.5 * (home[i] + home[i + 1]);
    /* Where this pixel is on the paper when the moment begins and when it ends. The next one goes on from there. */
    vec3 h0 = lens[i] * vec3(px - home[i], 1.0), h1 = lens[i + 1] * vec3(px - home[i + 1], 1.0), h = 0.5 * (h0 + h1);
    vec2 q0 = h0.xy / h0.z, q1 = h1.xy / h1.z, q = 0.5 * (q0 + q1), way = q1 - q0;
    vec2 jx = 0.5 * (lens[i][0].xy + lens[i + 1][0].xy) - q * 0.5 * (lens[i][0].z + lens[i + 1][0].z);
    vec2 jy = 0.5 * (lens[i][1].xy + lens[i + 1][1].xy) - q * 0.5 * (lens[i][1].z + lens[i + 1][1].z);
    jx /= h.z;
    jy /= h.z;
    float scale = 1.0 / max(1e-6, sqrt(abs(jx.x * jy.y - jx.y * jy.x)));   // stage pixels per paper unit here
    bool second = K.x > 0.5;
    float print = seen[i].x, near = seen[i].y;

    /* What the picture shows along the way the place goes: a few looks, scattered, each as wide as the gap to the next. */
    vec3 photo = vec3(0.0);
    vec4 here = vec4(0.0);
    vec2 size = vec2(textureSize(picA, 0));
    float path = length(way / stage * size);
    float n1 = clamp(ceil(path * 0.35), 1.0, float(looks));
    float wide = log2(max(max(length(jx / stage * size), length(jy / stage * size)) / pixel, max(1.0, path / n1)));
    for (int k = 0; k < LOOKS && k < int(n1); k++) {
      float s = (float(k) + 0.5 + grain * step(1.5, n1)) / n1 - 0.5;
      vec2 v = q + way * s, at = (spot + v) / stage;
      if (print < 1.0) photo += toLinear(second ? textureLod(picB, at, wide).rgb : textureLod(picA, at, wide).rgb);
      here += inksAt(second, v);
    }
    photo /= n1;
    here /= n1;
    if (print <= 0.0) { sum += photo; continue; }

    jx /= pixel;
    jy /= pixel;
    /* paper: the same felt twice, the finer one arrives when the coarser is magnified beyond its detail */
    mat2 lay = turn(lie[i]);
    // Between two moments the grain of the paper is scattered, so that it runs into streaks and not into steps.
    vec2 f = lay * (q + way * grain) / pitch0;
    float lod = log2(1024.0 / (5.0 * pitch0 * scale * pixel)) + 0.8 * log2(1.0 + length(way) * scale * pixel * 0.4);
    float deep = smoothstep(1.0, -2.6, log2(1024.0 / (5.0 * pitch0 * scale * pixel)));
    float close = near;
    vec4 big = close > 0.0 ? textureLod(felt, f / 5.0, max(lod, 0.0)) : vec4(0.5);

    /* the dots */
    float coc = focus * abs(1.0 - h.z) * stage.y * 0.62 * close;
    float soft = coc / scale + (1.0 - print) * 0.12 * K.y;
    float rag = ((big.z - 0.5) * 0.09 + (big.w - 0.5) * 0.24) * smoothstep(0.0, 0.5, close);
    float even = K.w * exp(-dot(q, q) / (K.y * K.y * 14.0));

    mat2 r = turn(-angle);
    vec2 c = r * q / K.y;
    vec2 m = middle(c);
    float b = (0.375 * (length(jx) + length(jy)) + soft) / K.y;
    // The red dot may be larger than its cell: it lies on top of its neighbours.
    vec2 dirR;
    float dR = K.z + rag - reachOf(c, dirR);
    vec2 gR = dirR * r / K.y;
    vec2 w = r * way / K.y * (SHAPE == 2 ? vec2(1.0, 0.0) : vec2(1.0));
    float len = length(w), full;
    // An edge that is drawn out loses its roughness.
    float still = smoothstep(0.14, 0.02, length(way) * n / K.y), calm = rag * still;
    // It also shrinks to its size as it leaves: the steps of that run into each other.
    float bR = b + 0.7 * abs(world[i > 0 ? i : 1].z - world[i > 0 ? i - 1 : 0].z) * step(1.5, n);
    float inkR = cover(dR, K.z, bR);
    if (len > 0.25 * b) {
      vec4 e = chord(c - 0.5 * w, w / len, K.z + calm, bR, full);
      inkR = clamp(full * inked(e, 0.0, len) / len, 0.0, 1.0);
    }

    float d = -1.0, black = 0.0, wet = 0.0;
    vec2 g = gR;
    vec3 through = vec3(1.0);
    if (inkR < 0.996) {   // nothing shows through the red
      /* Four plates, each at its own angle: black, cyan, magenta, yellow. */
      vec3 left = vec3(0.0);
      int plates = here.x + here.y + here.z > 0.02 && even < 0.99 ? 4 : 1;
      for (int k = 0; k < 4; k++) {
        if (k >= plates) break;
        vec4 one = vec4(k == 0, k == 1, k == 2, k == 3);
        float ang = angle + dot(one, vec4(0.0, -0.5236, 0.5236, -0.7854));
        vec2 shift = one.y * vec2(0.31, 0.17) + one.z * vec2(0.13, 0.43) + one.w * vec2(0.47, 0.29);
        float ink = plate(q, ang, K.y, shift, one, second, way, b, calm, k == 0 ? mix(here.w, 0.42, even) : dot(here.xyz, one.yzw), close, k == 0 ? even : 0.0);
        if (k == 0) black = ink;
        left += ink * one.yzw * (1.0 - even);
      }
      wet = max(black, max(left.x, max(left.y, left.z)) * 0.8);
      through = mix(vec3(1.0), CYAN, left.x) * mix(vec3(1.0), MAGENTA, left.y) * mix(vec3(1.0), YELLOW, left.z);
      if (close > 0.0) {
        vec2 dir;
        d = sizeOf(toneAt(m, vec2(0.0), K.y, r, vec4(1.0, 0.0, 0.0, 0.0), second, close, even)) - reachOf(c - m, dir) + rag;
        g = dir * r / K.y;
      }
    }
    wet = max(wet, inkR);
    /* Ink is a film: it fills the fine felt and lies over the coarse one like water. */
    vec4 fine = vec4(0.5);
    if (deep > 0.0) fine = textureLod(felt, f.yx * 1.27 + 0.37, max(lod + 2.67, 0.0) + 2.6 * wet);
    vec2 slope = ((big.xy - 0.5) * (1.0 - 0.6 * deep) + (fine.yx - 0.5) * deep) * lay;
    float rise = (big.z - 0.5) * (1.0 - 0.5 * deep) + (fine.z - 0.5) * 0.6 * deep;
    /* it soaks in unevenly: fibres that stand up stay thin */
    float thin = smoothstep(0.10, 0.34, rise + (fine.w - 0.5) * 0.3) * close;
    vec3 K0 = single > 1.5 ? core : vec3(0.0032);
    // While the dots are small the paper between them stays in their shade; it clears as they come apart.
    float shade = mix(1.0 - here.w * (1.0 - even), 1.0, smoothstep(7.0, 30.0, K.y * scale));
    vec3 sheet = paper * shade * (1.0 + (big.w - 0.5) * 0.10 * close);
    vec3 albedo = sheet * through * mix(vec3(1.0), K0 + 0.05 * thin, black);
    vec3 pigment = core * (0.72 + 0.36 * smoothstep(-0.2, 0.25, rise)) + vec3(0.10, 0.03, 0.02) * thin;
    // ink is pushed to the rim of the dot when the plate lifts off
    float rim = exp(-pow(max(dR, 0.0) / 0.035, 2.0)) * close * still;
    pigment *= 1.0 - 0.28 * rim;
    albedo = mix(albedo, pigment, inkR);
    vec3 col = albedo;
    if (close > 0.0) {
    /* one lamp, low, from the upper left: fibres throw relief, the far corner falls into the dark */
    vec2 edge = -(gR / max(length(gR), 1e-6)) * rim * inkR - (g / max(length(g), 1e-6)) * exp(-pow(max(d, 0.0) / 0.05, 2.0)) * black * (1.0 - inkR) * still;
    vec2 bump = slope * mix(1.15, 0.95, wet) * close + edge * 0.36 * close;
    float ring = length(p) / stage.y;
    float crest = ring - F.w * 1.5;
    float wave = F.w > 0.0 && F.w < 1.0 ? sin(crest * 46.0) * exp(-crest * crest * 34.0) * (1.0 - F.w) * (1.0 - F.w) : 0.0;
    vec3 N = normalize(vec3(-bump + (ring > 1e-4 ? p / (ring * stage.y) : vec2(0.0)) * wave * 0.10 * wet, 1.0));
    vec3 lamp = normalize(vec3(-0.80, -0.52, 0.46));
    float key = max(0.0, dot(N, lamp)) / lamp.z;
    float away = max(0.0, dot(p / stage, vec2(0.78, 0.62)) + 0.42);
    float fall = 0.97 / (1.0 + (1.3 + 2.4 * deep) * away * away);
    float light = mix(1.0, (0.24 + 0.76 * key) * fall, close);
    col = albedo * light;
    /* a long soft box, seen in the wet ink */
    vec3 Nc = normalize(vec3(N.xy + F.xy, N.z));
    vec3 view = normalize(vec3(p / (stage.y * 2.1), -1.0));
    vec3 R = reflect(view, Nc);
    vec2 b = turn(0.42) * (R.xy / max(R.z, 0.05) - vec2(-0.52, -0.50));
    float haze = 0.035 + 0.16 * (1.0 - gloss);
    float box = smoothstep(0.66 + haze, 0.66 - haze, abs(b.x)) * smoothstep(0.13 + haze, 0.13 - haze, abs(b.y)) * smoothstep(0.75, -0.7, b.x);
    float fres = 0.05 + 0.95 * pow(1.0 - max(0.0, dot(Nc, -view)), 5.0);
    col += vec3(1.0, 0.97, 0.94) * box * wet * gloss * close * (0.85 + 3.0 * fres) * (1.0 - 0.75 * thin);
    }

    // Coming up out of a picture the dots bite first; only then does the paper between them clear.
    float bite = max(wet, 0.0);
    sum += mix(photo, col, mix(smoothstep(0.45, 1.0, print), smoothstep(0.0, 0.6, print), bite));
  }
  vec3 c = toSrgb(sum / n);
  o = vec4(c + dither(gl_FragCoord.xy), 1.0);
}`;

/**
 * The way back happens on the spot. The dots of the picture turn out to be two films lying exactly on top of
 * each other; they turn against each other, the beat between them opens, and closes on the other picture.
 */
const halftoneFilmsFrag = (shape: number) => `#version 300 es
#define SHAPE ${shape}
precision highp float;
precision highp int;
in vec2 uv;
uniform sampler2D picA, picB, sepA, sepB;
uniform vec2 stage, spot;
uniform float pixel, angle, pitch, print, slip, sweep, swap, single;
uniform vec3 core, paper;
out vec4 o;
${glslKit}
${halftoneDot}
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
void main() {
  vec2 at = vec2(uv.x, 1.0 - uv.y);
  vec2 q = at * stage - spot;
  mat2 rb = turn(-(angle - slip * 0.35)), ra = turn(-(angle + slip * 0.65));
  vec2 cb = rb * q / pitch, ca = ra * q / pitch;
  vec2 mb = middle(cb), ma = middle(ca);
  /* where the films meet dot on dot, the new picture comes through first */
  vec2 beat = cos(6.2831853 * (ca - cb));
  float meet = SHAPE == 2 ? beat.x : 0.5 * (beat.x + beat.y);
  float gone = smoothstep(-0.25, 0.25, swap * 2.6 - 1.3 + meet * (1.0 - abs(swap * 2.0 - 1.0)) * 0.95);
  vec4 hereB = textureLod(sepB, at, 0.0), hereA = textureLod(sepA, at, 0.0);
  float mid = print * (1.0 - abs(swap * 2.0 - 1.0));
  float aB = mix(textureLod(sepB, (mb * pitch * rb + spot) / stage, 0.0).w, 0.30, 0.45 * mid) * (1.0 - gone);
  float aA = mix(textureLod(sepA, (ma * pitch * ra + spot) / stage, 0.0).w, 0.34, 0.45 * mid) * gone;
  // The film that is under way shows as a thin red edge before its picture arrives.
  float open = smoothstep(0.0, 0.05, abs(slip)) * (1.0 - swap);
  float far = length(q) * sweep / pitch;
  vec2 dir, dirA;
  float bite = smoothstep(0.0, 0.75, print);
  float edge = 0.75 / (pixel * pitch);
  float sB = sizeOf(aB) * bite, sA = sizeOf(max(aA, open * 0.16)) * bite;
  vec2 eb = cb - mb, ea = ca - ma;
  float lb = reachOf(eb, dir), la = reachOf(ea, dirA);
  float blurA = edge + abs(dot(normalize(vec2(-ca.y, ca.x) + 1e-5), dirA)) * far * 0.5;
  float kB = cover(sB - lb, sB, edge);
  float kA = cover(sA - la, sA, blurA);
  vec3 K0 = single > 1.5 ? core : vec3(0.0032);
  // Red is what is out of register: a dot turns black when it has come home to its place.
  float hot = smoothstep(0.187, 0.195, abs(slip) * length(ma));
  vec3 tint = mix(hereB.rgb, hereA.rgb, gone);
  vec3 wash = mix(vec3(1.0), CYAN, tint.x) * mix(vec3(1.0), MAGENTA, tint.y) * mix(vec3(1.0), YELLOW, tint.z);
  vec3 col = paper * wash;
  col = mix(col, mix(K0, single > 1.5 ? vec3(0.0032) : core, hot), kA);
  col = mix(col, K0, kB);
  vec3 photo = toLinear(swap < 0.5 ? textureLod(picB, at, 0.0).rgb : textureLod(picA, at, 0.0).rgb);
  o = vec4(toSrgb(mix(photo, col, max(max(kA, kB) * min(1.0, print * 6.0), smoothstep(0.35, 1.0, print)))) + dither(gl_FragCoord.xy) * min(1.0, print * 20.0), 1.0);
}`;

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
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

/* ======================================================================== pieces/halftone/felt */

/** A sheet of paper from very close: a few thousand fibres pressed flat, drawn so that the tile repeats. */
function halftoneFelt(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const next = stream(41);
  ctx.fillStyle = '#6c6c6c';
  ctx.fillRect(0, 0, size, size);
  const unit = size / 1024;
  // Where the pulp lies thicker.
  for (let i = 0; i < 90; i++) {
    const [x, y, r] = [next() * size, next() * size, (50 + next() * 150) * unit];
    const v = next() < 0.5 ? 0 : 255;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      if (x + ox < -r || y + oy < -r || x + ox > size + r || y + oy > size + r) continue;
      const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      g.addColorStop(0, `rgba(${v},${v},${v},0.13)`);
      g.addColorStop(1, `rgba(${v},${v},${v},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
    }
  }
  // Broken bits of pulp between the fibres.
  for (let i = 0; i < 5200; i++) {
    const [x, y, r] = [next() * size, next() * size, (3 + next() * next() * 16) * unit];
    const v = next() < 0.5 ? 20 : 225;
    ctx.fillStyle = `rgba(${v},${v},${v},${(0.05 + next() * 0.13).toFixed(3)})`;
    const [flat, lie] = [0.35 + next() * 0.65, next() * 3.1416];
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      if (x + ox < -r || y + oy < -r || x + ox > size + r || y + oy > size + r) continue;
      ctx.beginPath();
      ctx.ellipse(x + ox, y + oy, r, r * flat, lie, 0, 6.2832);
      ctx.fill();
    }
  }
  ctx.lineCap = 'round';
  for (let i = 0; i < 1050; i++) {
    // Most fibres follow the paper machine.
    const lie = (next() + next() + next() - 1.5) * 1.9;
    const long = (60 + next() * next() * 330) * unit;
    const bend = (next() - 0.5) * long * 0.7;
    const [x, y] = [next() * size, next() * size];
    const [dx, dy] = [Math.cos(lie) * long, Math.sin(lie) * long];
    const wide = (2.5 + next() ** 3 * 26) * unit;
    const lift = 0.35 + next() * 0.65;
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      const [X, Y] = [x + ox, y + oy];
      if (Math.max(X, X + dx) + 90 < 0 || Math.max(Y, Y + dy) + 90 < 0 || Math.min(X, X + dx) - 90 > size || Math.min(Y, Y + dy) - 90 > size) continue;
      const path = new Path2D();
      path.moveTo(X, Y);
      path.quadraticCurveTo(X + dx / 2 - dy * (bend / long), Y + dy / 2 + dx * (bend / long), X + dx, Y + dy);
      // The gap beside it first, then the fibre, round on top.
      ctx.strokeStyle = 'rgba(40,40,40,0.10)';
      ctx.lineWidth = wide * 1.9;
      ctx.stroke(path);
      const v = Math.round(105 + 110 * lift);
      ctx.strokeStyle = `rgba(${v},${v},${v},0.34)`;
      ctx.lineWidth = wide;
      ctx.stroke(path);
      ctx.strokeStyle = `rgba(${v + 35},${v + 35},${v + 35},0.42)`;
      ctx.lineWidth = wide * 0.5;
      ctx.stroke(path);
    }
  }
  return canvas;
}

/* ======================================================================== pieces/halftone/hand */

/** The visitor's hand on the lens. `s` is a place in the score: the hand only decides how it is travelled. */
interface HalftoneHand {
  s: number;
  /** Seconds of the score per second. Negative on the way back out. */
  rate: number;
  /** Where it heads when nobody holds it. */
  way: 1 | -1;
  held: boolean;
  depth: number;
  speed: number;
  from: number;
  x: number;
  y: number;
  /** Direction of the drag that counts as forward; zero until the hand has made up its mind. */
  dx: number;
  dy: number;
  /** The dot that is dived into, fractions of the stage. */
  tx: number;
  ty: number;
  moved: boolean;
}

const HALFTONE_DT = 1 / 120;
/** Depth runs from 0 (first picture) through 1 (inside the dot) to 2 (second picture). */
function halftoneMoments(score: Score): { start: number; land: number } {
  const k = score.tracks.depth.keys;
  let start = k[0].t;
  let land = k[k.length - 1].t;
  for (const q of k) if (q.v <= 0.001) start = q.t;
  for (let i = k.length - 1; i >= 0; i--) if (k[i].v >= 1.999) land = k[i].t;
  return { start, land };
}

function halftoneHand(score: Score, stage: () => [number, number], goesOn: () => boolean) {
  const { start, land } = halftoneMoments(score);
  /** When the score is at this depth. */
  const when = (depth: number) => {
    if (depth <= 0) return start;
    if (depth >= 2) return land;
    let [a, b] = [start, land];
    for (let i = 0; i < 22; i++) { const m = (a + b) / 2; if (at(score, 'depth', m) < depth) a = m; else b = m; }
    return (a + b) / 2;
  };
  const last = () => (goesOn() ? score.end : score.hold);
  return {
    init: (x: number, y: number): HalftoneHand => ({ s: 0, rate: 1, way: 1, held: false, depth: 0, speed: 0, from: 0, x: 0, y: 0, dx: 0, dy: 0, tx: x, ty: y, moved: false }),
    advance(h: HalftoneHand, t: number, input: InputTrack) {
      const p = input.at(t);
      const dt = HALFTONE_DT;
      const [w, tall] = stage();
      const less = Math.min(w, tall);
      if (p.down && !h.held) {
        h.held = true;
        h.moved = false;
        h.depth = h.from = clamp(at(score, 'depth', Math.min(h.s, score.hold)), 0, 2);
        h.speed = 0;
        [h.x, h.y, h.dx, h.dy] = [p.x, p.y, 0, 0];
        // Nothing shows yet, so the dive may still go anywhere: it goes where the finger is.
        if (h.from < 0.02 || h.from > 1.99) [h.tx, h.ty] = [clamp(p.x, 0.02, 0.98), clamp(p.y, 0.02, 0.98)];
      }
      if (h.held) {
        const mx = ((p.x - h.x) * w) / less;
        const my = ((p.y - h.y) * tall) / less;
        const far = Math.hypot(mx, my);
        if (!h.dx && !h.dy && far > 0.012) {
          h.moved = true;
          // Resting on a picture there is only one way to go; in between, down and right go deeper into the film.
          const sign = h.from < 0.02 ? 1 : h.from > 1.99 ? -1 : Math.abs(my) > Math.abs(mx) ? Math.sign(my) : Math.sign(mx);
          h.dx = (mx / far) * sign;
          h.dy = (my / far) * sign;
        }
        const want = clamp(h.from + (mx * h.dx + my * h.dy) * 1.7, 0, 2);
        // The lens has some weight: it follows the hand, it is not glued to it.
        const k = 26;
        h.speed += (k * k * (want - h.depth) - 2 * k * h.speed) * dt;
        h.depth = clamp(h.depth + h.speed * dt, 0, 2);
        const was = h.s;
        h.s = when(h.depth);
        // Only for the shutter: how fast the hand pulls the film along.
        h.rate = clamp((h.s - was) / dt, -4, 4);
        if (!p.down) {
          h.held = false;
          if (!h.moved) h.way = h.depth >= 1.99 ? -1 : 1;
          else h.way = Math.abs(h.speed) > 0.25 ? (h.speed > 0 ? 1 : -1) : h.depth > 1 ? 1 : h.depth > 0.12 && h.from < 0.02 ? 1 : -1;
          const slope = (at(score, 'depth', h.s + 0.02) - at(score, 'depth', h.s - 0.02)) / 0.04;
          h.rate = h.way * clamp(Math.abs(h.speed) / Math.max(slope, 0.4), 0.3, 2.4);
        }
        return;
      }
      h.rate += (h.way - h.rate) * (1 - Math.exp(-dt / 0.22));
      h.s += h.rate * dt;
      if (h.way < 0 && h.s <= start) { h.s = start; h.rate = 0; }
      if (h.way > 0) h.s = Math.min(h.s, last());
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

/* ============================================================================= pieces/halftone */

/**
 * Halftone: the lens falls into a printed picture until one dot of ink fills the stage, and comes back out of
 * that dot in another print. The way back happens on the spot: two films of dots turn against each other.
 */
const params = {
  from: media('', '前'),
  to: media('', '後'),
  wait: num(0.9, '開始前停留', { min: 0, max: 4, unit: '秒' }),
  x: num(0.6, '落點橫向', { min: 0, max: 1, hint: '鏡頭衝向畫面的哪裡；0 = 左緣' }),
  y: num(0.42, '落點縱向', { min: 0, max: 1, hint: '0 = 上緣' }),
  dots: num(74, '網點密度', { min: 30, max: 150, step: 1, hint: '畫面一邊排幾顆網點；越少越粗' }),
  shape: pick('round', '網點形狀', { round: '圓點', square: '方點', line: '平行線' }),
  angle: num(45, '網屏角度', { min: 0, max: 90, step: 1, unit: '°' }),
  inks: pick('process', '油墨', { process: '四色', black: '單黑', core: '單色，同紅點' }),
  core: color('#f0240a', '落點顏色', { hint: '鏡頭穿過的那一顆' }),
  paper: color('#f4f4f2', '紙色'),
  gloss: num(0.7, '墨膜光澤', { min: 0, max: 1, hint: '0 = 粉面，1 = 未乾' }),
  focus: num(0.6, '景深', { min: 0, max: 1, hint: '0 = 全部清楚' }),
  twist: num(70, '旋轉', { min: -180, max: 180, step: 5, unit: '°', hint: '往下衝的一路轉多少' }),
};

function score(o: { wait: number }): Score {
  const w = o.wait, hit = w + 1.12, land = w + 2.3, hold = w + 4.1, end = hold + 1.6;
  return {
    tracks: {
      depth: { label: '深度', count: 1, keys: [
        { t: w, v: 0, e: [0.45, 0.1, 0.55, 0.9] }, { t: w + 0.52, v: 0.15, e: [0.62, 0.06, 0.5, 0.92] },
        { t: hit, v: 1, e: [0.5, 0.05, 0.6, 0.9] }, { t: hit + 0.58, v: 1.91, e: [0.16, 0.56, 0.4, 1] }, { t: land, v: 2 },
      ] },
      turn: { label: '旋轉', count: 1, keys: [
        { t: w + 0.05, v: 0, e: [0.6, 0, 0.7, 0.72] }, { t: hit, v: 1, e: [0.3, 0.3, 0.2, 1] }, { t: land, v: 2 },
      ] },
      tilt: { label: '鏡頭俯仰', unit: '°', count: 1, keys: [
        { t: w + 0.12, v: 0, e: [0.5, 0, 0.4, 1] }, { t: w + 0.78, v: 36, e: curves.swing }, { t: hit + 0.04, v: 14, e: curves.swing },
        { t: hit + 0.42, v: -30, e: [0.4, 0, 0.3, 1] }, { t: land, v: 0 },
      ] },
      settle: { label: '煞車回彈', unit: '%', count: 1, keys: [
        { t: land, v: 0, e: [0.2, 0.6, 0.5, 1] }, { t: land + 0.15, v: 2.4, e: [0.45, 0, 0.35, 1] }, { t: land + 0.56, v: 0 },
      ] },
      wave: { label: '墨面波紋', count: 1, keys: [{ t: hit - 0.05, v: 0, e: 'linear' }, { t: hit + 0.7, v: 1 }] },
      screen: { label: '網點浮現', count: 1, keys: [
        { t: hold, v: 0, e: [0.3, 0, 0.4, 1] }, { t: hold + 0.34, v: 1, e: 'linear' }, { t: end - 0.42, v: 1, e: [0.5, 0, 0.6, 1] }, { t: end, v: 0 },
      ] },
      slip: { label: '兩片夾角', unit: '°', count: 1, keys: [
        { t: hold + 0.16, v: 0, e: [0.5, 0, 0.5, 1] }, { t: hold + 0.6, v: 14, e: [0.42, 0, 0.4, 0.98] }, { t: end - 0.42, v: -0.7, e: curves.swing }, { t: end - 0.2, v: 0 },
      ] },
      swap: { label: '換片', count: 1, keys: [{ t: hold + 0.4, v: 0, e: [0.4, 0.2, 0.6, 0.8] }, { t: end - 0.44, v: 1 }] },
    },
    marks: [{ t: w, label: '靠近' }, { t: hit, label: '觸墨' }, { t: land, label: '煞住' }, { t: end - 0.4, label: '對準' }],
    hold,
    end,
  };
}

const HALFTONE_SHAPES = { round: 0, square: 1, line: 2 } as const;
const HALFTONE_CORE = 0.44;       // radius of the dot that is dived into, in cells of the first picture
const HALFTONE_FINER = 0.82;     // the second print has the finer screen
const HALFTONE_FAR = 2.1;        // distance of the lens in stage heights, about 75 mm

interface HalftonePicture { tex: Tex; version: number; split: string; seps: Target }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const rest = g.program(quadVert, halftoneRestFrag);
  const split = g.program(quadVert, halftoneSplitFrag);
  /* One pair of programs for each shape of dot, made when it is first asked for. */
  const shapes = new Map<number, { dive: Program; films: Program }>();
  const screen = () => {
    const k = HALFTONE_SHAPES[host.opts.shape as keyof typeof HALFTONE_SHAPES];
    if (!shapes.has(k)) shapes.set(k, { dive: g.program(quadVert, halftoneDiveFrag(k)), films: g.program(quadVert, halftoneFilmsFrag(k)) });
    return shapes.get(k)!;
  };
  screen();
  const bake = g.program(quadVert, halftonePaperFrag);
  const raw = g.texture(halftoneFelt(1024), { mipmap: true, repeat: true });
  const felt = g.target(1024, 1024);
  let baked = false;
  const shown = new Map<string, HalftonePicture>();

  /* The camera at the borders between the moments of one exposure, everything else in the middle of each. */
  const lens = new Float32Array(9 * (HALFTONE_MOMENTS + 1)), home = new Float32Array(2 * (HALFTONE_MOMENTS + 1));
  const seen = new Float32Array(2 * HALFTONE_MOMENTS), lie = new Float32Array(HALFTONE_MOMENTS);
  const [world, plane] = [0, 1].map(() => new Float32Array(4 * HALFTONE_MOMENTS));

  let hand: ReturnType<typeof halftoneHand> | null = null;
  let sim: Sim<HalftoneHand> | null = null;
  let simFor = '';
  let exiting = false;

  const pitch = () => Math.max(3, Math.sqrt(host.width * host.height) / host.opts.dots);

  /** The picture as a texture, and separated into inks at two readings per dot. */
  function picture(key: 'from' | 'to', cell: number): HalftonePicture {
    const plate = host.plate(key);
    let s = shown.get(key);
    if (!s) {
      s = { tex: g.texture(plate.canvas, { mipmap: true }), version: plate.version, split: '', seps: g.target(8, 8) };
      shown.set(key, s);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT);
    } else if (s.version !== plate.version) {
      gl.bindTexture(gl.TEXTURE_2D, s.tex.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, plate.canvas);
      gl.generateMipmap(gl.TEXTURE_2D);
      s.version = plate.version;
      s.tex.width = plate.canvas.width;
      s.tex.height = plate.canvas.height;
    }
    const sign = `${s.version} ${cell} ${host.opts.inks}`;
    if (s.split !== sign) {
      s.split = sign;
      g.resize(s.seps, Math.max(4, Math.ceil((host.width / cell) * 2)), Math.max(4, Math.ceil((host.height / cell) * 2)));
      g.begin(s.seps);
      const reach = [(cell / host.width) * 0.3, (cell / host.height) * 0.3];
      split.use({ pic: s.tex, reach, lod: Math.max(0, Math.log2(reach[0] * s.tex.width)), single: host.opts.inks === 'process' ? 0 : 1 });
      g.draw();
    }
    return s;
  }

  /** The hand, or the plain clock while nobody has touched it. */
  function moment(t: number, clock: number): { s: number; rate: number; x: number; y: number; exit: boolean } {
    const o = host.opts;
    if (!host.input.touches.length) return { s: t, rate: 1, x: o.x, y: o.y, exit: true };
    const sign = JSON.stringify([host.score, o.x, o.y, o.exit, host.width / host.height]);
    if (!sim || sign !== simFor) {
      simFor = sign;
      hand = halftoneHand(host.score, () => [host.width, host.height], () => host.opts.exit);
      const h = hand;
      sim = new Sim<HalftoneHand>({ dt: HALFTONE_DT, every: 60, init: () => h.init(o.x, o.y), advance: h.advance, clone: (s) => ({ ...s }) }, host.input);
    }
    const h = sim.at(clock);
    const lead = clock - Math.floor(clock / HALFTONE_DT + 1e-6) * HALFTONE_DT;
    return { s: h.held ? h.s : Math.max(0, h.s + h.rate * lead * Number(h.s < host.score.hold)), rate: h.rate, x: h.tx, y: h.ty, exit: h.s > host.score.hold };
  }

  /** One instant of the dive, written into the uniform arrays at slot i: the camera at a border, or what the paper is like. */
  function instant(i: number, s: number, x: number, y: number, border: boolean) {
    const o = host.opts, k = host.score, W = host.width, H = host.height;
    const depth = clamp(at(k, 'depth', s), 0, 2);
    const near = 1 - Math.abs(1 - depth);
    const second = depth > 1;
    const p = pitch(), cell = second ? p * HALFTONE_FINER : p;
    const deepest = Math.log((Math.hypot(W, H) * 0.5 * 1.36) / (HALFTONE_CORE * p));
    const log = deepest * near + Math.log(1 + at(k, 'settle', s) / 100);
    const scale = Math.exp(log);
    const twist = (o.twist * Math.PI) / 180;
    const turn = at(k, 'turn', s);
    const th = twist * (second ? turn - 2 : turn);
    const ph = (at(k, 'tilt', s) * Math.PI) / 180 * smooth(0, 0.16, near);
    // The dot drifts to the middle once the picture is large enough to be moved.
    const middle = smooth(0.16, 0.8, near);
    const ax = W * (x + (0.5 - x) * middle), ay = H * (y + (0.5 - y) * middle);
    /* Paper to lens: turn, tilt about an axis across the stage, move away; then the inverse of that projection. */
    const lean = 0.42;
    const [ct, st, cp, sp, cl, sl] = [Math.cos(th), Math.sin(th), Math.cos(ph), Math.sin(ph), Math.cos(lean), Math.sin(lean)];
    const tiltM = [cl * cl + sl * sl * cp, cl * sl * (1 - cp), cl * sl * (1 - cp), sl * sl + cl * cl * cp, -sl * sp, cl * sp];
    const r11 = tiltM[0] * ct + tiltM[1] * st, r12 = -tiltM[0] * st + tiltM[1] * ct;
    const r21 = tiltM[2] * ct + tiltM[3] * st, r22 = -tiltM[2] * st + tiltM[3] * ct;
    const r31 = tiltM[4] * ct + tiltM[5] * st, r32 = -tiltM[4] * st + tiltM[5] * ct;
    const f = H * HALFTONE_FAR;
    const a = scale * r11, b = scale * r12, c = scale * r21, d = scale * r22, e = (scale * r31) / f, h = (scale * r32) / f;
    const det = a * d - b * c;
    if (border) {
      // [a b 0; c d 0; e h 1] inverted, stored by columns
      lens.set([d / det, -c / det, (c * h - d * e) / det, -b / det, a / det, (b * e - a * h) / det, 0, 0, 1], i * 9);
      home.set([ax, ay], i * 2);
      return { log, th };
    }
    seen.set([smooth(0.015, 0.75, log), smooth(1.2, 3.6, log)], i * 2);
    const red = second ? HALFTONE_CORE / HALFTONE_FINER + (0.40 - HALFTONE_CORE / HALFTONE_FINER) * smooth(0.96, 0.7, near) : 0.30 + (HALFTONE_CORE - 0.30) * smooth(0.02, 0.3, near);
    world.set([second ? 1 : 0, cell, red, smooth(1.0, 2.6, log)], i * 4);
    lie[i] = second ? -2 * twist : 0;
    const normal = [sl * sp, -cl * sp];
    plane.set([normal[0], normal[1], 0, at(k, 'wave', s)], i * 4);
    return { log, th };
  }

  return {
    layout: () => (screen(), 1),
    onInput: (t) => sim?.forget(t),
    grab: () => !exiting,
    draw({ t, clock, still }) {
      const { opts: o, score: s } = host;
      const now = moment(t, clock);
      exiting = now.exit && now.s > s.hold;
      g.blend('off');
      if (!baked) {
        baked = true;
        g.begin(felt);
        bake.use({ felt: raw, texel: 1.5 / 1024 });
        g.draw();
        gl.bindTexture(gl.TEXTURE_2D, felt.tex);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);
      }
      const p = pitch();
      const A = picture('from', p), B = picture('to', p * HALFTONE_FINER);
      const shared = {
        picA: A.tex, picB: B.tex, sepA: A.seps, sepB: B.seps, stage: [host.width, host.height], spot: [now.x * host.width, now.y * host.height],
        pixel: g.canvas.width / host.width, angle: (o.angle * Math.PI) / 180,
        core: linear(o.core).slice(0, 3), paper: linear(o.paper).slice(0, 3), single: o.inks === 'process' ? 0 : o.inks === 'black' ? 1 : 2,
      };
      if (now.exit && now.s > s.hold) {
        const print = at(s, 'screen', now.s);
        g.begin(null);
        if (print <= 0) { rest.use({ pic: at(s, 'swap', now.s) < 0.5 ? B.tex : A.tex }); return g.draw(); }
        screen().films.use({
          ...shared, pitch: Math.max(p * 1.5, 9), print, slip: (at(s, 'slip', now.s) * Math.PI) / 180, swap: at(s, 'swap', now.s),
          sweep: ((Math.abs(at(s, 'slip', now.s + 0.01) - at(s, 'slip', now.s - 0.01)) / 0.02) * Math.PI) / 180 / 48,
        });
        return g.draw();
      }
      const { log } = instant(0, now.s, now.x, now.y, false);
      const second = world[0] > 0.5;
      g.begin(null);
      if (Math.abs(log) < 1e-5 && Math.abs(at(s, 'turn', now.s) - (second ? 2 : 0)) < 1e-5) { rest.use({ pic: second ? B.tex : A.tex }); return g.draw(); }
      /* A 180° film shutter. The shader draws every place out along its way; only a way that bends asks for more than one moment. */
      const open = (now.rate || 0) / 48;
      // Behind the red dot the other picture begins: an exposure stays on its own side.
      const side = (t: number) => { const d = at(s, 'depth', t); return second === d > 1 ? t : now.s; };
      const from = side(now.s - open / 2), to = side(now.s + open / 2);
      const a = instant(0, from, now.x, now.y, true), b = instant(1, to, now.x, now.y, true);
      const bend = Math.hypot(b.log - a.log, b.th - a.th) * Math.sqrt(Math.hypot(host.width, host.height));
      const n = Math.round(clamp(bend / (still ? 1.5 : 14) + 0.6, 1, still ? HALFTONE_MOMENTS : 2));
      for (let i = 0; i <= n; i++) {
        instant(i, from + ((to - from) * i) / n, now.x, now.y, true);
        if (i < n) instant(i, from + ((to - from) * (i + 0.5)) / n, now.x, now.y, false);
      }
      screen().dive.use({ ...shared, felt, moments: n, looks: still ? HALFTONE_LOOKS : 3, lens, home, seen, lie, world, plane, pitch0: p, focus: o.focus, gloss: o.gloss, rough: 1 });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

const halftone = define({
  id: 'halftone',
  params,
  media: mediaKit,
  score,
  mount,
  poster: 0.22,
  ratio: 0.64,
  interactive: 'press',
  settle: 5.6,
  say: () => '',
});

export type HalftoneOptions = NonNullable<Parameters<typeof halftone>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { halftone };
