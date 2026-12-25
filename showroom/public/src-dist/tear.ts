/**
 * 撕開  Tear
 * 海報從邊緣一頓一頓撕成兩半，捲起來被抽走；回程時一張新的拍回桌上。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { tear } from './tear';
 *   const piece = tear('#stage', { from: './before.jpg', to: './after.jpg' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 tear.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={tear} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.78:1。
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
 * 軌道　tip 裂口、lift 掀起、strain 繃緊、left 左半離場、right 右半離場、drop 新紙落下、contact 貼合、air 擠氣、camera 鏡頭
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 開頭是「前」、停格是「後」，和原圖逐像素相同，可以直接接在影片或截圖之間。
 * · 用在點擊換頁時把「開始前停留」設為 0，第一格就會裂開。
 * · 拖一下就能自己撕：從手後方最近的邊裂進來，跟著手走。撕不遠就放手，紙會躺回去；甩出去，剩下的自己裂完。撕掉後下面那張也能再撕。
 * · 兩張圖都很白或很黑時，靠紙芯顏色、紙背和陰影分開；紙芯寬度設 0 就只剩裂縫。
 *
 * 選項
 *   from         ''                    網址、<img>、<canvas>、<video>  前
 *   to           ''                    網址、<img>、<canvas>、<video>  後
 *   wait         0.9                   0–4 秒                    開始前停留
 *   direction    14                    -180–180 °                撕的方向：0 = 從上往下，90 = 從左往右
 *   rough        0.55                  0–1                       撕痕：低：順著紙紋走；高：歪斜、毛躁
 *   lip          3.4                   0–9 %                     紙芯寬度：撕開後露出的紙芯，以短邊計
 *   core         '#f0240a'             顏色                      紙芯顏色
 *   back         '#f4f4f2'             顏色                      紙背顏色
 *   curl         0.62                  0–1                       捲曲：低：硬挺地掀開；高：捲向鏡頭
 *   weight       0.5                   0–1                       紙重：重的紙彎得大、走得慢
 *   gloss        0.5                   0–1                       光澤：0 = 霧面
 *   light        -38                   -180–180 °                主燈方向：0 = 從上方來，負值從左邊來
 *   shadow       0.8                   0–1                       陰影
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

/** Smooth 1-D value noise in -1..1. Good for hand-held drift and paper wobble. */
function noise1(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return (hash(i, seed) * (1 - u) + hash(i + 1, seed) * u) * 2 - 1;
}

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

/* =========================================================================== pieces/tear/smear */

/**
 * Motion blur without countable copies. The open shutter is cut into a few moments; each is drawn once, and
 * every pixel then looks at a slightly different instant between that moment and the next, along the way things
 * travel there. What is left of the steps is fine grain, and a single moment is enough while playing.
 */

/** For the fragment shader of the motion pass: where a point goes from one moment to the next. */
const tearSmearGlsl = `
uniform vec2 smearScale;
vec4 smearOf(vec4 a, vec4 b) {
  vec2 v = (b.xy / b.w - a.xy / a.w) * smearScale;
  return vec4(v / max(1.0, length(v)) * 0.5 + 0.5, 0.0, 1.0);
}`;

const tearSmearTile = 8; // texels of the motion map in one tile

/** The fastest thing in every tile, then in the tiles around it. */
const tearSmearMost = (n: number, from: string) => `#version 300 es
precision highp float;
uniform sampler2D src; out vec4 o;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), last = textureSize(src, 0) - 1;
  vec4 most = vec4(0.5, 0.5, 0.0, 1.0); float far = 0.0;
  for (int j = 0; j < ${n}; j++) for (int i = 0; i < ${n}; i++) {
    vec4 c = texelFetch(src, clamp(${from} + ivec2(i, j), ivec2(0), last), 0);
    vec2 v = c.xy - 0.5; float l = dot(v, v);
    if (l > far) { far = l; most = c; }
  }
  o = most;
}`;

const tearSmearGather = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src, own, near;
uniform vec2 size, tile; uniform float reach, taps, seed, count, share;
vec2 way(sampler2D m, vec2 q) { return (textureLod(m, q, 0.0).xy * 2.0 - 1.0) * reach; }
/** The shutter opens and closes softly: hard ends would make a smear look like a solid side of the thing. */
float open(float d) { float x = (seed + 0.5 + d) / count * 2.0 - 1.0; return 1.0 - 0.92 * x * x; }
void main() {
  vec2 p = gl_FragCoord.xy + 5.588238 * seed;
  float noise = fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  float other = fract(52.9829189 * fract(dot(p.yx + 17.0, vec2(0.06711056, 0.00583715))));
  vec4 here = textureLod(src, uv, 0.0);
  here.a = 1.0 - here.a;
  // Borders between tiles are blurred by looking a little aside.
  vec2 big = way(near, uv * tile + (vec2(noise, other) - 0.5) * 0.5 / vec2(textureSize(near, 0)));
  if (dot(big, big) < 0.3) { o = here * share; return; }
  // The map is coarse: at an outline the pixel belongs to whatever moves most around it.
  vec2 cell = 0.7 / vec2(textureSize(own, 0)), mine = way(own, uv);
  float far = length(mine);
  for (int i = 0; i < 4; i++) {
    vec2 v = way(own, uv + cell * vec2(float(i & 1), float(i >> 1)) * 2.0 - cell);
    if (length(v) > far) { far = length(v); mine = v; }
  }
  vec4 sum = vec4(0.0); float all = 0.0;
  // Alpha tells the last pass how far things were spread here.
  for (int i = 0; i < 16; i++) {
    if (float(i) >= taps) break;
    // Every other look follows the pixel's own way, if it has one.
    vec2 step1 = (i & 1) == 1 && far > 0.5 ? mine : big;
    float when = (float(i) + noise) / taps - 0.5, w = open(when);
    vec2 d = step1 * when, q = uv + d / size;
    // What is seen there passes over this pixel, or this pixel moves off and lets it be seen. Otherwise both stand still.
    float need = max(length(d) - 0.75, 0.2);
    vec4 there = here;
    if (far * 0.5 >= need || length(way(own, q)) * 0.5 >= need) {
      there = textureLod(src, q, 0.0);
      there.a = max(1.0 - there.a, clamp(length(step1) * 0.2 - 0.3, 0.0, 1.0));
    }
    sum += there * w;
    all += w;
  }
  o = sum / all * share;
}`;

class TearSmear {
  private scene: Target;
  private sum: Target;
  private own: Target;
  private tiles: Target;
  private near: Target;
  private most: Program[];
  private gather: Program;
  private out: Program;
  private g: GL;
  constructor(g: GL) {
    this.g = g;
    this.scene = g.target(4, 4, { float: true });
    this.sum = g.target(4, 4, { float: true });
    this.own = g.target(4, 4, { float: true, depth: true, linear: false });
    this.tiles = g.target(4, 4, { float: true, linear: false });
    this.near = g.target(4, 4, { float: true, linear: false });
    this.most = [g.program(quadVert, tearSmearMost(tearSmearTile, `at * ${tearSmearTile}`)), g.program(quadVert, tearSmearMost(3, 'at - 1'))];
    this.gather = g.program(quadVert, tearSmearGather);
    this.out = g.program(quadVert, `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; uniform float mend, raw; out vec4 o;${glslKit}
void main() {
  vec4 c = textureLod(src, uv, 0.0);
  if (raw > 0.5) c.a = 1.0 - c.a;
  float k = mend * smoothstep(0.05, 0.3, c.a);
  if (k > 0.0) {
    // The grain of a few looks, spread over its neighbours; what stands still is not touched.
    vec2 e = 1.0 / vec2(textureSize(src, 0));
    vec4 s = textureLod(src, uv + e * vec2(1.5, 0.5), 0.0) + textureLod(src, uv + e * vec2(-0.5, 1.5), 0.0) + textureLod(src, uv + e * vec2(-1.5, -0.5), 0.0) + textureLod(src, uv + e * vec2(0.5, -1.5), 0.0);
    c = mix(c, c * 0.12 + s * 0.22, k);
  }
  o = vec4(toSrgb(c.rgb) + dither(gl_FragCoord.xy), 1.0);
}`);
  }
  /**
   * `scene(t, target)` draws one moment in linear light; an alpha below 1 is no transparency
   * but asks for the grain there to be smoothed while playing. `motion(t, gap, uniforms)` draws the same shapes into
   * a small map, each point with its place at t and at t + gap. `far` is how many pixels anything travels in all.
   */
  expose(t: number, open: number, samples: number, far: number, still: boolean,
    scene: (t: number, target: Target, gap: number) => void, motion: (t: number, gap: number, uniforms: { smearScale: number[] }) => void) {
    const { g } = this;
    const { gl } = g;
    const w = g.canvas.width, h = g.canvas.height;
    const n = Math.max(1, Math.round(samples));
    const gap = open / n;
    const reach = Math.max(2, (far / n) * 1.15);
    const smear = far / n > 1.2;
    g.resize(this.scene, w, h);
    if (n > 1 || smear) { g.resize(this.sum, w, h); g.begin(this.sum); }
    if (smear) {
      const cell = Math.max(still ? 2 : 3, Math.ceil(reach / 2 / (tearSmearTile * 0.7)));
      const mw = Math.ceil(w / cell), mh = Math.ceil(h / cell);
      g.resize(this.own, mw, mh);
      for (const m of [this.tiles, this.near]) g.resize(m, Math.ceil(mw / tearSmearTile), Math.ceil(mh / tearSmearTile));
    }
    const taps = clamp(Math.ceil((far / n) / (still ? 1.6 : 2.5)), 2, still ? 12 : 16);
    // How long each moment counts: see open() in the shader.
    const shares = Array.from({ length: n }, (_, i) => { const x = ((i + 0.5) / n) * 2 - 1; return 1 - 0.92 * (x * x + 1 / (3 * n * n)); });
    const all = shares.reduce((a, b) => a + b, 0);
    for (let i = 0; i < n; i++) {
      const at = t + ((i + 0.5) / n - 0.5) * open;
      g.blend('off');
      g.begin(this.scene);
      scene(at, this.scene, gap);
      if (n < 2 && !smear) break;
      g.blend('off');
      if (smear) {
        g.begin(this.own, [0.5, 0.5, 0, 1]);
        motion(at, gap, { smearScale: [(w * 0.5) / reach, (h * 0.5) / reach] });
        gl.disable(gl.DEPTH_TEST);
        g.begin(this.tiles, null);
        this.most[0].use({ src: this.own });
        g.draw();
        g.begin(this.near, null);
        this.most[1].use({ src: this.tiles });
        g.draw();
      }
      gl.disable(gl.DEPTH_TEST);
      g.blend('add');
      g.begin(this.sum, null);
      this.gather.use({ src: this.scene, own: this.own, near: this.near, size: [w, h], tile: [this.own.width / tearSmearTile / this.near.width, this.own.height / tearSmearTile / this.near.height], reach: smear ? reach : 0, taps, seed: i, count: n, share: smear || n > 1 ? shares[i] / all : 1 });
      g.draw();
    }
    gl.disable(gl.DEPTH_TEST);
    g.blend('off');
    g.begin(null);
    this.out.use({ src: n > 1 || smear ? this.sum : this.scene, mend: still ? 0 : 1, raw: n > 1 || smear ? 0 : 1 });
    g.draw();
  }
}

/* ========================================================================= pieces/tear/shaders */

/** The table and the sheet's outline: shared by the paper and by its shadow. */
const tearCutGlsl = `
uniform sampler2D path;
uniform vec4 cut;    // where the tear enters, which way it runs
uniform vec4 span;   // table length, tip, side (-1 0 1), 1 = nothing is torn yet beyond the tip
uniform vec4 sheet;  // half width, half height, pixel size
// x: distance to the fracture, y: bevel, z: way along the tear
vec3 tearAt(vec2 p) {
  vec2 r = p - cut.xy;
  float s = dot(r, cut.zw), c = r.x * cut.w - r.y * cut.z;
  vec4 k = texture(path, vec2(clamp(s / span.x, 0.0, 1.0) * (1023.0 / 1024.0) + 0.5 / 1024.0, 0.5));
  return vec3((c - k.x - k.y) * k.w, k.z * smoothstep(0.0, 0.05, span.y - s), s);
}`;

const tearLightGlsl = `
uniform sampler2D shade0, shade1, shade2;
uniform vec2 area;     // half size of the shadow maps
uniform vec4 lamp;     // direction, strength of the shadows
float litAt(vec2 q, float z) {
  vec2 at = q / area * 0.5 + 0.5;
  vec2 far = texture(shade2, at).xy;
  vec2 mid = texture(shade1, at).xy;
  float h = max(far.y / max(far.x, 0.004), mid.y / max(mid.x, 0.004));
  // The higher the paper, the wider its penumbra.
  float k = smoothstep(0.02, 0.3, h);
  float near = mix(texture(shade0, at).x, mid.x, smoothstep(0.0, 0.5, k));
  float cover = mix(near, far.x, smoothstep(0.35, 1.0, k) * 0.8);
  float under = smoothstep(0.0, 0.05, h - z) ;
  return clamp(cover * mix(1.0, 0.62, k) * (z > 0.001 ? under : 1.0), 0.0, 1.0);
}`;

const tearBlurFrag = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D src; uniform vec2 dir; out vec4 o;
void main() {
  vec4 c = texture(src, uv) * 0.1964;
  c += (texture(src, uv + dir * 1.411) + texture(src, uv - dir * 1.411)) * 0.2969;
  c += (texture(src, uv + dir * 3.294) + texture(src, uv - dir * 3.294)) * 0.0945;
  c += (texture(src, uv + dir * 5.176) + texture(src, uv - dir * 5.176)) * 0.0104;
  o = c;
}`;

const tearCastVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 rest; layout(location = 1) in vec4 pos;
uniform vec2 area; uniform vec3 fall;
out vec2 p; out float z;
void main() {
  p = rest; z = pos.z;
  gl_Position = vec4((pos.xy - fall.xy * pos.z) / area, 0.0, 1.0);
}`;
const tearCastFrag = `#version 300 es
precision highp float;
in vec2 p; in float z; out vec4 o;
${tearCutGlsl}
void main() {
  if (abs(p.x) > sheet.x || abs(p.y) > sheet.y) discard;
  if (span.z != 0.0) {
    vec3 t = tearAt(p);
    if (t.z > span.y || t.x * span.z < 0.0) discard;
  }
  float c = smoothstep(0.003, 0.05, z);
  o = vec4(c, c * z, 0.0, c);
}`;

const tearPaperVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 rest; layout(location = 1) in vec4 pos;
uniform mat4 view;
out vec2 p; out vec4 w;
void main() { p = rest; w = pos; gl_Position = view * vec4(pos.xyz, 1.0); }`;

/** The same paper twice, now and a moment later: how far every point of it travels. */
const tearMoveVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 rest; layout(location = 1) in vec4 pos; layout(location = 2) in vec4 next;
uniform mat4 view, view2;
out vec2 p; out vec4 a, b;
void main() { p = rest; a = view * vec4(pos.xyz, 1.0); b = view2 * vec4(next.xyz, 1.0); gl_Position = a; }`;
const tearMoveFrag = `#version 300 es
precision highp float;
in vec2 p; in vec4 a, b; out vec4 o;
uniform float loose; // 0 = the table
${tearCutGlsl}${tearSmearGlsl}
void main() {
  if (loose > 0.5) {
    if (abs(p.x) > sheet.x || abs(p.y) > sheet.y) discard;
    if (span.z != 0.0) {
      vec3 t = tearAt(p);
      if (t.z <= span.y && t.x * span.z < -abs(t.y)) discard;
    }
  }
  o = smearOf(a, b);
}`;

/** The picture on the table. */
const tearTableFrag = `#version 300 es
precision highp float;
in vec2 p; in vec4 w; out vec4 o;
uniform sampler2D picture; uniform vec4 sheet;
uniform vec4 cut, veil0, veil1; // where flat paper still covers the table: before a line, on one side of the tear
uniform vec2 sides;
${glslKit}${tearLightGlsl}
void main() {
  vec2 r = p - cut.xy;
  float aside = r.x * cut.w - r.y * cut.z;
  if ((dot(p, veil0.xy) < veil0.z && aside < sides.x) || (dot(p, veil1.xy) < veil1.z && aside > sides.y)) discard;
  vec3 c = toLinear(texture(picture, p / sheet.xy * 0.5 + 0.5).rgb);
  o = vec4(c * (1.0 - lamp.w * litAt(p, 0.0)), 1.0);
}`;

const tearPaperFrag = `#version 300 es
precision highp float;
in vec2 p; in vec4 w; out vec4 o;
uniform sampler2D picture, grit;
uniform vec4 bend;   // the way across the rulings, the line where bending starts, gloss
uniform vec2 feel;   // roughness, tension
uniform vec2 nib;    // where the tear hangs
uniform vec4 creases[8]; // each: direction, start, length; width, depth, bow, how far aside
uniform vec3 core, back, eye, fall;
${glslKit}${tearCutGlsl}${tearLightGlsl}
void main() {
  // Slopes are taken once, out here: inside a branch a card may not know them.
  vec2 dx = dFdx(p), dy = dFdy(p);
  vec2 e = sheet.xy - abs(p), fe = max(abs(dx) + abs(dy), vec2(1e-5));
  // Lying flat, the sheet ends where the stage does, and nothing may peep in at the border.
  float cover = w.z < 0.0004 ? 1.0 : clamp(min(e.x / fe.x, e.y / fe.y) + 0.5, 0.0, 1.0);
  if (cover <= 0.0) discard;
  vec3 N = vec3(-bend.xy * sin(w.w), cos(w.w));
  vec3 V = normalize(eye - w.xyz);
  float facing = dot(N, V);
  bool front = facing > 0.0;
  // The outline of a fold is no edge of the sheet; it needs its own soft pixel.
  // A strip of the back thinner than that would only show as a dotted line.
  cover *= clamp(abs(facing) / max(fwidth(facing), 1e-4) + (front ? 0.3 : -0.6), 0.0, 1.0);
  float u = dot(p, bend.xy) - bend.z;
  float naked = 0.0, height = 0.0, along = 0.0;
  vec4 g = vec4(0.5);
  vec3 t = vec3(9.0);
  if (span.z != 0.0) {
    t = tearAt(p);
    float px = clamp(fwidth(t.x), 1e-5, 0.006);
    // Ahead of the tip the sheet is still one: the left half reaches a little under the right one, so no seam shows.
    bool whole = t.z > span.y;
    if (whole) {
      if (span.z > 0.0 || u > 0.0) { if (t.x * span.z < 0.0) discard; }
      else if (t.x > 0.03) discard;
    } else {
      if (t.x * span.z < -abs(t.y) - 0.02) discard;
      // Fibres matter next to the fracture only; the rest of the sheet is spared the work.
      if (abs(t.x) < abs(t.y) + 0.03) {
        g = textureGrad(grit, p * 2.7, dx * 2.7, dy * 2.7);
        float fine = textureGrad(grit, p * 7.3 + 0.37, dx * 7.3, dy * 7.3).x;
        // Fibres: the split follows bundles, single hairs stand out of it.
        float hair = (g.x - 0.42) * 0.01 + (fine - 0.42) * 0.0035;
        float open = smoothstep(0.0, 0.03, span.y - t.z);
        float d = t.x + hair * feel.x * open;
        float printEdge = t.y + ((g.z - 0.5) * 0.012 + (fine - 0.42) * 0.0035) * feel.x * open * step(0.0005, abs(t.y));
        float left = max(0.0, printEdge) - d, right = d - min(0.0, printEdge);
        float mine = span.z < 0.0 ? left : right;
        cover *= clamp(mine / px + 0.5, 0.0, 1.0);
        if (cover <= 0.0) discard;
        float seen = span.z < 0.0 ? (front ? d - printEdge : d) : (front ? printEdge - d : -d);
        naked = clamp(seen / px + 0.5, 0.0, 1.0) * step(0.0005, abs(t.y));
        // Bare core thins out into single hairs.
        cover *= mix(1.0, clamp(mine / clamp(abs(t.y) * 0.3, 0.0008, 0.005) + (g.x + fine - 0.7) * 1.5 + 0.4, 0.0, 1.0), naked);
        height = clamp(mine / max(abs(t.y), 0.002), 0.0, 1.0);
        along = clamp(seen / 0.006, 0.0, 1.0);
        g.w = fine;
        g.y = g.x - textureGrad(grit, p * 2.7 + lamp.xy * 0.011, dx * 2.7, dy * 2.7).x;
      }
    }
  }
  vec3 col = back * (0.72 + 0.105 * textureGrad(grit, p * 2.3, dx * 2.3, dy * 2.3).x + 0.3 * textureGrad(grit, p * 3.1, dx * 3.1, dy * 3.1).y);
  if (front) col = toLinear(textureGrad(picture, p / sheet.xy * 0.5 + 0.5, dx / sheet.xy * 0.5, dy / sheet.xy * 0.5).rgb);
  if (feel.y > 0.0 && span.z != 0.0) {
    // The sheet is under load where the tear hangs: a shallow dent ahead of it and a few creases of their own length.
    vec2 r = p - nib;
    float far = length(r);
    if (far < 0.42) {
      vec2 tilt = vec2(0.0);
      for (int i = 0; i < 4; i++) {
        vec4 way = creases[i * 2], form = creases[i * 2 + 1];
        float l = dot(r, way.xy) - way.z, k = l / way.w;
        // Never quite straight, and folded harder on one side than on the other.
        float c = (r.x * way.y - r.y * way.x + form.w + form.z * l * l) / (form.x * (0.55 + 0.9 * clamp(k, 0.0, 1.0)));
        c *= c > 0.0 ? 0.45 : 1.6;
        tilt += vec2(way.y, -way.x) * form.y * c * exp(1.0 - c * c * 1.6) * smoothstep(0.0, 0.22, k) * (1.0 - smoothstep(0.35, 1.0, k));
      }
      tilt += r / 0.09 * exp(-far * far / 0.009) * 0.016;
      N = normalize(N + vec3(tilt * feel.y * smoothstep(0.002, 0.02, far), 0.0));
    }
  }
  if (!front) N = -N;
  float shadow = litAt(w.xy - fall.xy * w.z, w.z);
  float sun = max(dot(N, lamp.xyz), 0.0) / lamp.z;
  float light = 0.44 * (0.7 + 0.3 * N.z) + 0.56 * sun;
  light *= 1.0 - lamp.w * shadow;
  // A long soft box: the sheen of a coated sheet, nothing at all where it lies flat.
  vec3 R = reflect(-V, N), F = reflect(-V, vec3(0.0, 0.0, 1.0));
  float box = smoothstep(0.8, 1.0, dot(R, lamp.xyz)), flatBox = smoothstep(0.8, 1.0, dot(F, lamp.xyz));
  // A tight lamp in a wide dim studio, so that black paper still shows its shape.
  box = box * box - flatBox * flatBox + 0.3 * (smoothstep(-0.3, 1.0, dot(R, lamp.xyz)) - smoothstep(-0.3, 1.0, dot(F, lamp.xyz)));
  float rim = pow(1.0 - clamp(abs(facing), 0.0, 1.0), 4.0);
  vec3 shine = vec3(max(box, 0.0) * 0.2 + rim * 0.1) * (front ? bend.w : bend.w * 0.25) * (1.0 - naked);
  if (naked > 0.0) {
    // The core came apart in two layers; hairs catch the light on one side and shade the other.
    float layer = height - 0.45 - (g.z - 0.5) * 1.3 + (g.w - 0.4) * 0.25;
    vec3 raw = core * (0.72 + 0.4 * g.x + 0.3 * g.w + 0.75 * g.y);
    raw *= mix(1.12, 0.86, smoothstep(-0.04, 0.05, layer)) * (1.0 - 0.3 * exp(-layer * layer * 160.0));
    raw += (vec3(0.5) + core) * 0.16 * smoothstep(0.35, 0.0, height) * (0.4 + g.x);
    raw *= mix(0.6, 1.0, along);        // the print's edge stands a little above the core
    col = mix(col, raw, naked);
  }
  o = vec4((col * light + shine) * cover, cover);
}`;

/* =========================================================================== pieces/tear/paper */

/**
 * The paper: where it breaks and how it bends. Lengths are fractions of the stage's short side, x to the
 * right, y down, z towards the camera, the middle of the stage at 0.
 */
const TEAR_N = 1024;

/** One fracture: it enters the sheet at `e`, runs along `a`, and wanders `path[s]` to its side. */
interface TearCut {
  ex: number; ey: number;
  ax: number; ay: number;
  /** Where it leaves the sheet again. */
  end: number;
  /** Length covered by the table. */
  span: number;
  path: Float32Array;
}

/** How far it is from p to the edge of the sheet, going along d. */
function tearReach(px: number, py: number, dx: number, dy: number, hw: number, hh: number) {
  const x = Math.abs(dx) < 1e-6 ? 1e9 : ((dx > 0 ? hw : -hw) - px) / dx;
  const y = Math.abs(dy) < 1e-6 ? 1e9 : ((dy > 0 ? hh : -hh) - py) / dy;
  return Math.max(0, Math.min(x, y));
}

function tearPoint(c: TearCut, s: number): [number, number] {
  const f = clamp((s / c.span) * (TEAR_N - 1), 0, TEAR_N - 1.001);
  const i = Math.floor(f);
  const o = mix(c.path[i], c.path[i + 1], f - i);
  return [c.ex + c.ax * s + c.ay * o, c.ey + c.ay * s - c.ax * o];
}

/** The first place where the path is outside the sheet for good. */
function tearEnd(c: TearCut, hw: number, hh: number) {
  for (let i = 1; i < TEAR_N; i++) {
    const s = (i / (TEAR_N - 1)) * c.span;
    const [x, y] = tearPoint(c, s);
    if (s > 0.12 && (Math.abs(x) > hw || Math.abs(y) > hh)) return s + 0.02;
  }
  return c.span;
}

function tearCut(ex: number, ey: number, ax: number, ay: number, hw: number, hh: number): TearCut {
  const span = Math.hypot(hw, hh) * 2 + 0.12;
  return { ex, ey, ax, ay, end: span, span, path: new Float32Array(TEAR_N) };
}

/** The path nobody holds: it follows the grain, loses it wherever the tear had stopped, and finds it again. */
function tearWander(angle: number, seed: number, rough: number, stalls: readonly number[], hw: number, hh: number): TearCut {
  const r = (angle * Math.PI) / 180;
  const ax = Math.sin(r), ay = Math.cos(r);
  // Never through the exact middle: a sheet does not tear into two equal halves.
  const off = (0.1 + 0.06 * noise1(seed * 1.7, 5)) * (hash(seed, 3) < 0.7 ? -1 : 1) * Math.min(1.3, hw * 2);
  const mx = off * ay, my = -off * ax;
  const back = tearReach(mx, my, -ax, -ay, hw, hh);
  const c = tearCut(mx - ax * back, my - ay * back, ax, ay, hw, hh);
  const length = back + tearReach(mx, my, ax, ay, hw, hh);
  const wild = 0.4 + rough * 1.2;
  let kink = 0;
  for (let i = 0; i < TEAR_N; i++) {
    const s = (i / (TEAR_N - 1)) * c.span;
    kink = 0;
    stalls.forEach((f, k) => {
      const x = s - f * length;
      const side = hash(k, seed, 9) < 0.5 ? -1 : 1;
      // A jog where it stood still, then a slow way back to the grain.
      kink += side * 0.028 * wild * smooth(-0.012, 0.045, x) * Math.exp(-Math.max(0, x) * 2.2);
    });
    c.path[i] = smooth(0, 0.3, s) * wild * (0.05 * noise1(s * 1.6 + 3, seed) + 0.02 * noise1(s * 4.6, seed + 20)) + kink;
  }
  c.end = tearEnd(c, hw, hh);
  return c;
}

/** Path, bevel and slope for the shader: the slow line above plus what the fibres make of it. */
function tearTable(out: Float32Array, c: TearCut, seed: number, rough: number, lip: number) {
  const ds = c.span / (TEAR_N - 1);
  let before = 0;
  for (let i = 0; i < TEAR_N; i++) {
    const s = i * ds;
    const o = c.path[i] + rough * (0.011 * noise1(s * 17, seed + 1) + 0.006 * noise1(s * 47, seed + 2) + 0.0035 * noise1(s * 120, seed + 3));
    // The sheet splits inside its thickness, so one side keeps the print and the other shows the core. Sometimes they swap.
    const w = lip * (0.62 + 0.8 * noise1(s * 2.9 + 1, seed + 4) + 0.34 * noise1(s * 9.7, seed + 5) + 0.1 * rough * noise1(s * 41, seed + 6));
    const high = Math.round(o * 64) / 64;
    out[i * 4] = high; // two halves of one number: half floats alone would show steps
    out[i * 4 + 1] = o - high;
    out[i * 4 + 2] = w;
    out[i * 4 + 3] = 1 / Math.hypot(1, i ? Math.max(-2, Math.min(2, (o - before) / ds)) * 0.8 : 0);
    before = o;
  }
}

/** The part of the sheet a half may cover, with some margin: a convex outline. */
function tearOutline(hw: number, hh: number, c: TearCut | null, side: number, margin: number): number[][] {
  let poly = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => [x + Math.sign(x) * 0.01, y + Math.sign(y) * 0.01]);
  if (!c) return poly;
  let far = -1e9;
  for (let i = 0; i < TEAR_N; i += 8) far = Math.max(far, -side * c.path[i]);
  const dist = ([x, y]: number[]) => far + margin + side * ((x - c.ex) * c.ay - (y - c.ey) * c.ax);
  const out: number[][] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length], a = dist(p), b = dist(q);
    if (a >= 0) out.push(p);
    if (a >= 0 !== b >= 0) out.push([mix(p[0], q[0], a / (a - b)), mix(p[1], q[1], a / (a - b))]);
  });
  return out.length > 2 ? out : [[0, 0], [0, 0], [0, 0]];
}

const TEAR_ROWS = 84;
interface TearStrip { u: Float32Array; rest: Float32Array; pos: Float32Array }
const tearStrip = (): TearStrip => ({ u: new Float32Array(TEAR_ROWS), rest: new Float32Array(TEAR_ROWS * 4), pos: new Float32Array(TEAR_ROWS * 8) });
const tearIndex = () => {
  const out = new Uint16Array((TEAR_ROWS - 1) * 6);
  for (let i = 0; i < TEAR_ROWS - 1; i++) out.set([0, 1, 2, 2, 1, 3].map((k) => k + i * 2), i * 6);
  return out;
};

interface TearBend {
  /** The paper lies flat up to the line dot(p, n) = q and bends after it. */
  nx: number; ny: number; q: number;
  /** How far beyond the line it is known to lie flat all the same. */
  flat?: number;
  /** Angle of the paper at a distance u behind that line. */
  angle: (u: number) => number;
  /** What the whole thing does as one body: turn about a point, shift, lift. */
  turn: number; px: number; py: number;
  dx: number; dy: number; dz: number;
}

/**
 * Bends a sheet without stretching it: rulings stay straight, and the way across them is integrated from the
 * angle. Rows run from the flat part to the free end, which is also from far to near: painted in that order
 * the paper covers itself correctly without a depth buffer, so every edge can be soft.
 * With `like`, the rows are those of another strip: the same points of the paper at another time.
 */
function tearBend(out: TearStrip, poly: number[][], b: TearBend, dense = 1.6, like?: TearStrip) {
  const { nx, ny } = b;
  const us = poly.map(([x, y]) => x * nx + y * ny), ws = poly.map(([x, y]) => y * nx - x * ny);
  const lo = Math.min(...us), hi = Math.max(...us);
  const from = Math.max(lo, Math.min(hi, b.q));
  const u = out.u;
  for (let i = 0; i < TEAR_ROWS; i++) u[i] = like ? like.u[i] : i === 0 ? lo : from + (hi - from) * ((i - 1) / (TEAR_ROWS - 2)) ** dense;
  /** The stretch of the ruling at u that is inside the outline. */
  const wide = (at: number): [number, number] => {
    let a = 1e9, z = -1e9;
    for (let i = 0; i < us.length; i++) {
      const j = (i + 1) % us.length;
      if ((us[i] - at) * (us[j] - at) > 0) continue;
      const k = Math.abs(us[i] - us[j]) < 1e-9 ? 0 : (at - us[i]) / (us[j] - us[i]);
      const w = mix(ws[i], ws[j], k);
      a = Math.min(a, w); z = Math.max(z, w);
      if (Math.abs(us[i] - us[j]) < 1e-9) { a = Math.min(a, ws[j]); z = Math.max(z, ws[j]); }
    }
    return a > z ? [0, 0] : [a, z];
  };
  const ranges = Array.from(u, wide);
  const cos = Math.cos(b.turn), sin = Math.sin(b.turn);
  let x = u[0], z = 0, last = 0;
  if (lo > b.q) { // the line has left the sheet: start where the paper would be by now
    const n = 24, h = (lo - b.q) / n;
    x = b.q;
    for (let i = 0; i < n; i++) { const f = b.angle((i + 0.5) * h); x += Math.cos(f) * h; z += Math.sin(f) * h; }
  }
  for (let i = 0; i < TEAR_ROWS; i++) {
    const f = u[i] > b.q ? b.angle(u[i] - b.q) : 0;
    if (i) {
      const h = u[i] - u[i - 1], m = u[i] > b.q ? b.angle(Math.max(0, (u[i] + u[i - 1]) / 2 - b.q)) : 0;
      x += h * (i === 1 ? 1 : Math.cos(m));
      z += h * (i === 1 ? 0 : Math.sin(m));
    }
    last = f;
    let [w0, w1] = ranges[i];
    // Corners of the sheet lie between two rows: give both rows enough length to cover them.
    for (const j of [i - 1, i + 1]) if (ranges[j]) { w0 = Math.min(w0, ranges[j][0]); w1 = Math.max(w1, ranges[j][1]); }
    if (i < 2) for (const w of ws) { w0 = Math.min(w0, w); w1 = Math.max(w1, w); }
    [w0, w1].forEach((w, k) => {
      const v = i * 2 + k;
      out.rest[v * 2] = u[i] * nx - w * ny;
      out.rest[v * 2 + 1] = u[i] * ny + w * nx;
      const X = x * nx - w * ny - b.px, Y = x * ny + w * nx - b.py;
      out.pos[v * 4] = b.px + b.dx + X * cos - Y * sin;
      out.pos[v * 4 + 1] = b.py + b.dy + X * sin + Y * cos;
      out.pos[v * 4 + 2] = z + b.dz;
      out.pos[v * 4 + 3] = last;
    });
  }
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

/* ============================================================================ pieces/tear/hand */

/** Where everything is at one moment, whether the score or a hand put it there. */
interface TearPose {
  /** Which picture is on top: 0 = from, 1 = to. */
  top: number;
  cut: TearCut | null;
  /** How far the tear has run. */
  tip: number;
  /** How far each half stands up at the fold and at its free end, 0..1. */
  lift: number[];
  tail: number[];
  /** 0 on the table, 1 out of the picture. */
  go: number[];
  strain: number;
  /** Set by a hand, see TearGrip. */
  mode?: number;
}

const TEAR_DT = 1 / 240;
interface TearGrip extends TearPose {
  /** 0 nobody has touched it, 1 held but whole, 2 tearing, 3 both halves in the air, 4 lying still. */
  mode: number;
  speed: number;
  slope: number;
  stuck: boolean;
  /** Stops so far: every one holds on for a different time. */
  stops: number;
  /** It will finish by itself. */
  loose: boolean;
  held: boolean;
  gx: number; gy: number;
  vl: number[]; vt: number[]; vg: number[];
  since: number;
}

const tearGrip = (): TearGrip => ({
  top: 0, cut: null, tip: 0, lift: [0, 0], tail: [0, 0], go: [0, 0], strain: 0,
  mode: 0, speed: 0, slope: 0, stuck: true, stops: 0, loose: false, held: false, gx: 0, gy: 0, vl: [0, 0], vt: [0, 0], vg: [0, 0], since: 0,
});
const tearGripCopy = (s: TearGrip): TearGrip => ({
  ...s, cut: s.cut && { ...s.cut, path: s.cut.path.slice() }, lift: s.lift.slice(), tail: s.tail.slice(), go: s.go.slice(), vl: s.vl.slice(), vt: s.vt.slice(), vg: s.vg.slice(),
});

interface TearDesk { hw: number; hh: number; seed: number; weight: number; pose: (t: number) => TearPose }

/** One step of a sheet in somebody's hand. */
function tearHandle(s: TearGrip, t: number, input: InputTrack, desk: TearDesk) {
  const { hw, hh, seed, weight } = desk;
  const dt = TEAR_DT;
  const touch = input.at(t + dt), was = input.at(t - 0.05);
  const x = (touch.x - 0.5) * 2 * hw, y = (touch.y - 0.5) * 2 * hh;
  const vx = touch.down && was.down ? ((touch.x - was.x) * 2 * hw) / 0.05 : 0, vy = touch.down && was.down ? ((touch.y - was.y) * 2 * hh) / 0.05 : 0;

  if (s.mode === 0) {
    if (!touch.down) return;
    // The hand takes over from the score wherever that had got to.
    const p = desk.pose(t);
    s.top = p.top; s.tip = p.tip; s.lift = p.lift.slice(); s.tail = p.tail.slice(); s.go = p.go.slice(); s.strain = p.strain;
    s.cut = p.cut && p.tip > 0 ? { ...p.cut, path: p.cut.path.slice() } : null;
    s.mode = p.go[0] > 0 || p.go[1] > 0 ? 3 : s.cut ? 2 : 4;
    s.vg = [2, 1.4];
  }
  s.since += dt;

  const grabbed = touch.down && !s.held;
  if (grabbed) { s.held = true; s.gx = x; s.gy = y; s.stuck = true; }
  const pull = s.held ? Math.hypot(x - s.gx, y - s.gy) : 0;

  if (s.mode === 4 && s.held && pull > 0.012) begin(s, x - s.gx, y - s.gy, desk);
  if (s.mode === 4 && !touch.down) s.held = false;

  let want = 0;
  if (s.mode === 2 && s.cut) {
    const c = s.cut;
    const along = (x - c.ex) * c.ax + (y - c.ey) * c.ay, aside = (x - c.ex) * c.ay - (y - c.ey) * c.ax;
    const v = vx * c.ax + vy * c.ay;
    if (s.held && !touch.down) {
      s.held = false;
      // Far enough, or with enough swing, and the rest goes by itself. Otherwise the sheet lies back down.
      const swing = lastSpeed(input, t, c, hw, hh);
      s.loose = s.tip / c.end + 0.3 * Math.max(0, swing) > 0.62;
      s.speed = s.loose ? Math.max(s.speed, swing, 1.2) : 0;
    }
    let goal = s.tip;
    if (s.held) goal = Math.max(s.tip, 0.06 * smooth(0.005, 0.03, pull) + along * smooth(0.03, 0.13, pull));
    if (s.loose) goal = c.end + 0.3;
    const tension = goal - s.tip;
    const grip = s.stops ? 1 : 0.2; // the first nick takes no effort
    if (s.stuck && tension > grip * (0.03 + 0.075 * hash(s.stops, seed, 7) * (1 - 0.5 * clamp(v)) + 0.02 * weight)) s.stuck = false;
    if (s.stuck) s.speed = 0;
    else {
      const top = s.loose ? 3.4 : Math.min(6, 0.35 + tension * 17);
      s.speed += (top - s.speed) * (1 - Math.exp(-dt * (s.loose ? 5 : 34)));
      if (!s.loose && tension < 0.012) { s.stuck = true; s.stops++; }
    }
    // It creeps a little even while it holds.
    const step = (s.speed + (s.stuck && s.held ? 0.05 * clamp(tension * 14) : 0)) * dt;
    if (step > 0) steer(s, step, s.held ? aside : null, Math.max(0.05, along - s.tip), desk);
    s.strain += (clamp(tension * 9) * (s.stuck ? 1 : 0.4) - s.strain) * (1 - Math.exp(-dt * 24));
    want = s.held ? clamp(0.2 + s.tip / c.end * 0.75 + tension * (s.stuck ? 1.4 : 0.4)) * smooth(0, 0.05, Math.max(pull, s.tip)) : s.loose ? 1 : 0;
    if (s.tip >= c.end) {
      s.mode = 3; s.held = false; s.stuck = true;
      const f = clamp(s.speed / 4, 0.3, 1.4);
      // The half on the side the hand was going leaves first.
      const first = vx * c.ay - vy * c.ax > 0.3 ? 1 : 0;
      s.vg = first ? [0.2 * f, 1.2 * f] : [1.2 * f, 0.2 * f];
    }
  }
  if (s.mode === 3) {
    want = 1;
    for (const i of [0, 1]) {
      s.vg[i] += (s.vg[i] > s.vg[1 - i] ? 8.5 : 5) * (1.25 - 0.5 * weight) * dt;
      s.go[i] += s.vg[i] * dt;
    }
    s.strain *= 1 - dt * 12;
    if (Math.min(s.go[0], s.go[1]) >= 1) {
      s.mode = 4; s.top = 1 - s.top; s.cut = null; s.tip = 0; s.go = [0, 0]; s.lift = [0, 0]; s.tail = [0, 0]; s.vl = [0, 0]; s.vt = [0, 0]; s.vg = [0, 0];
      s.speed = 0; s.loose = false; s.strain = 0; s.slope = 0;
      // Still holding on? Then the hand has hold of the next sheet.
      if (touch.down) { s.held = true; s.gx = x; s.gy = y; }
    }
  }
  // Two springs a side: the fold answers the hand, the free end comes after it.
  const w = 26 - 9 * weight;
  for (const i of [0, 1]) {
    const falling = want < s.lift[i];
    const k = w * (i ? 0.86 : 1) * (falling ? 0.42 : 1);
    s.vl[i] += (k * k * (want * (i ? 0.88 : 1) - s.lift[i]) - 2 * 0.8 * k * s.vl[i]) * dt;
    s.lift[i] += s.vl[i] * dt;
    const e = k * 0.62;
    s.vt[i] += (e * e * (s.lift[i] - s.tail[i]) - 2 * 0.5 * e * s.vt[i]) * dt;
    s.tail[i] += s.vt[i] * dt;
    if (s.lift[i] < 0) { s.lift[i] = 0; s.vl[i] = Math.max(0, s.vl[i]); }
    if (s.tail[i] < 0) { s.tail[i] = 0; s.vt[i] = -0.25 * s.vt[i]; }
  }
}

/** Speed of the finger along the tear just before it left. */
function lastSpeed(input: InputTrack, t: number, c: TearCut, hw: number, hh: number) {
  const a = input.at(t - 0.005), b = input.at(t - 0.07);
  if (!b.down) return 0;
  return ((a.x - b.x) * 2 * hw * c.ax + (a.y - b.y) * 2 * hh * c.ay) / 0.065;
}

/** The tear comes in from the nearest edge behind the pull and heads for the hand. */
function begin(s: TearGrip, dx: number, dy: number, desk: TearDesk) {
  const { hw, hh } = desk;
  const n = Math.hypot(dx, dy) || 1;
  const gx = clamp(s.gx, -hw + 0.01, hw - 0.01), gy = clamp(s.gy, -hh + 0.01, hh - 0.01);
  let best = 1e9, ax = dx / n, ay = dy / n, reach = 0;
  for (let i = -8; i <= 8; i++) {
    const f = i * 0.13, c = Math.cos(f), q = Math.sin(f);
    const X = (dx * c - dy * q) / n, Y = (dx * q + dy * c) / n;
    const far = tearReach(gx, gy, -X, -Y, hw, hh), cost = (far + 0.12) * (1 + 1.5 * f * f);
    if (cost < best) { best = cost; ax = X; ay = Y; reach = far; }
  }
  const ex = gx - ax * reach, ey = gy - ay * reach;
  // The axis leans towards where the hand is going; the path starts straight at the hand and bends into it.
  const mx = ax + dx / n, my = ay + dy / n, m = Math.hypot(mx, my) || 1;
  s.cut = tearCut(ex, ey, mx / m, my / m, hw, hh);
  s.slope = 0;
  s.tip = 0;
  s.stuck = true;
  s.mode = 2;
  s.cut.end = tearEnd(s.cut, hw, hh);
}

/** Lay the path down as the tip runs: it wants to go to the hand, the grain lets it turn only so fast. */
function steer(s: TearGrip, step: number, aside: number | null, room: number, desk: TearDesk) {
  const c = s.cut!;
  const ds = c.span / (TEAR_N - 1);
  const i0 = Math.min(TEAR_N - 1, Math.floor(s.tip / ds));
  const here = c.path[i0];
  const aim = aside === null ? 0 : clamp((aside - here) / Math.max(room, 0.06), -0.75, 0.75);
  s.slope += (aim - s.slope) * (1 - Math.exp(-step * 26));
  s.tip += step;
  const i1 = Math.min(TEAR_N - 1, Math.floor(s.tip / ds));
  if (i1 === i0) return;
  for (let i = i0 + 1; i < TEAR_N; i++) c.path[i] = i <= i1 ? c.path[i - 1] + s.slope * ds : c.path[i1];
  const [x, y] = tearPoint(c, s.tip);
  if (s.tip > 0.06 && (Math.abs(x) > desk.hw + 0.01 || Math.abs(y) > desk.hh + 0.01)) c.end = s.tip;
  else c.end = Math.max(s.tip + 0.02, tearEnd(c, desk.hw, desk.hh));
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

/* ================================================================================= pieces/tear */

/**
 * Tear: the picture is a poster lying on the next one. It rips in jerks, both halves roll up towards the
 * camera and are pulled away; later a fresh sheet is slapped down. The paper is a real surface that bends
 * without stretching, and only the fracture is drawn per pixel.
 */
const params = {
  from: media('', '前'),
  to: media('', '後'),
  wait: num(0.9, '開始前停留', { min: 0, max: 4, unit: '秒' }),
  direction: num(14, '撕的方向', { min: -180, max: 180, step: 1, unit: '°', hint: '0 = 從上往下，90 = 從左往右' }),
  rough: num(0.55, '撕痕', { min: 0, max: 1, hint: '低：順著紙紋走；高：歪斜、毛躁' }),
  lip: num(3.4, '紙芯寬度', { min: 0, max: 9, step: 0.1, unit: '%', hint: '撕開後露出的紙芯，以短邊計' }),
  core: color('#f0240a', '紙芯顏色'),
  back: color('#f4f4f2', '紙背顏色'),
  curl: num(0.62, '捲曲', { min: 0, max: 1, hint: '低：硬挺地掀開；高：捲向鏡頭' }),
  weight: num(0.5, '紙重', { min: 0, max: 1, hint: '重的紙彎得大、走得慢' }),
  gloss: num(0.5, '光澤', { min: 0, max: 1, hint: '0 = 霧面' }),
  light: num(-38, '主燈方向', { min: -180, max: 180, step: 1, unit: '°', hint: '0 = 從上方來，負值從左邊來' }),
  shadow: num(0.8, '陰影', { min: 0, max: 1 }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};

/** Shares of the way where the tear hangs for a moment. The path jogs there too. */
const TEAR_STALLS = [0.095, 0.3, 0.62];

function score(o: { wait: number; weight: number }): Score {
  const w = o.wait, slow = 0.8 + 0.4 * o.weight;
  const [s0, s1, s2] = TEAR_STALLS;
  const apart = w + 1.28;
  const gone = apart + 0.95 * slow;
  const hold = gone + 1.75;
  const touch = hold + 0.42;
  const strike = hold + 0.98;
  const end = hold + 1.6;
  return {
    tracks: {
      tip: { label: '裂口', count: 1, keys: [
        { t: w, v: 0, e: curves.snap }, { t: w + 0.08, v: s0 * 0.75, e: 'linear' }, { t: w + 0.44, v: s0, e: [0.5, 0, 0.6, 1] },
        { t: w + 0.57, v: s1 - 0.02, e: [0.2, 0.6, 0.5, 1] }, { t: w + 0.76, v: s1, e: [0.6, 0, 0.5, 1] },
        { t: w + 0.92, v: s2 - 0.015, e: [0.2, 0.6, 0.5, 1] }, { t: w + 1.03, v: s2, e: [0.6, 0, 0.7, 0.8] }, { t: apart, v: 1 },
      ] },
      lift: { label: '掀起', count: 1, keys: [
        { t: w, v: 0, e: curves.settle }, { t: w + 0.2, v: 0.62, e: curves.swing }, { t: w + 0.42, v: 0.54, e: curves.settle },
        { t: w + 0.66, v: 0.62, e: curves.swing }, { t: w + 0.78, v: 0.55, e: curves.settle }, { t: w + 1.02, v: 0.86, e: 'linear' }, { t: apart + 0.2, v: 1, e: 'hold' },
        { t: gone + 0.2, v: 0 },
      ] },
      strain: { label: '繃緊', count: 1, keys: [
        { t: w + 0.05, v: 0, e: curves.gather }, { t: w + 0.44, v: 1, e: curves.snap }, { t: w + 0.55, v: 0.15, e: curves.gather }, { t: w + 0.76, v: 0.8, e: curves.snap },
        { t: w + 0.86, v: 0.15, e: curves.gather }, { t: w + 1.03, v: 0.6, e: curves.snap }, { t: apart, v: 0 },
      ] },
      left: { label: '左半離場', count: 1, keys: [{ t: apart - 0.07, v: 0, e: [0.62, 0, 0.8, 0.55] }, { t: apart + 0.5 * slow, v: 1 }] },
      right: { label: '右半離場', count: 1, keys: [{ t: apart + 0.02, v: 0, e: [0.66, 0, 0.72, 0.55] }, { t: gone, v: 1 }] },
      drop: { label: '新紙落下', count: 1, keys: [{ t: hold, v: 1, e: [0.35, 0.3, 0.5, 1] }, { t: touch, v: 0 }] },
      contact: { label: '貼合', count: 1, keys: [{ t: touch - 0.14, v: 0, e: [0.6, 0.06, 0.8, 0.5] }, { t: strike, v: 1 }] },
      air: { label: '擠氣', count: 1, keys: [{ t: strike - 0.12, v: 1, e: [0.35, 0.2, 0.6, 0.9] }, { t: end - 0.1, v: 0 }] },
      camera: { label: '鏡頭', count: 1, keys: [
        { t: w, v: 0, e: curves.swing }, { t: w + 0.6, v: 0.55, e: 'linear' }, { t: apart, v: 1, e: curves.swing }, { t: gone + 0.35, v: 0, e: 'linear' },
        { t: hold, v: 0, e: [0.5, 0, 0.7, 0.6] }, { t: strike, v: 0.45, e: curves.snap }, { t: strike + 0.09, v: -0.1, e: curves.swing }, { t: end - 0.1, v: 0 },
      ] },
    },
    marks: [{ t: w + 0.44, label: '撕開' }, { t: apart, label: '斷開' }, { t: strike, label: '拍下' }],
    hold,
    end,
  };
}

/** Creases around a tear that hangs, against its direction: angle, start, length, width, depth, bow, how far aside. They do not meet in one point. */
const TEAR_CREASES = [[-0.7, 0.004, 0.19, 0.008, 0.085, 1.3, 0.004], [-0.98, 0.02, 0.1, 0.006, 0.06, 1.9, -0.032], [0.34, 0.045, 0.085, 0.005, 0.05, -2.4, 0.016], [1.32, 0.022, 0.13, 0.009, 0.07, 1.5, -0.012]];
/** Every stop has its own: turned over and stretched a little. */
function tearCreases(c: TearCut, stop: number): Float32Array {
  const out = new Float32Array(32), flip = stop % 2 ? -1 : 1;
  TEAR_CREASES.forEach(([a, start, length, width, depth, bow, aside], i) => {
    const f = (a + 0.35 * (hash(stop, i, 4) - 0.5)) * flip, k = 0.75 + 0.5 * hash(stop, i, 5);
    const cs = Math.cos(f), sn = Math.sin(f);
    out.set([c.ax * cs - c.ay * sn, c.ay * cs + c.ax * sn, start, length * k, width, depth * k, bow * flip, aside * flip], i * 8);
  });
  return out;
}

const TEAR_EYE = 2.45; // distance of the camera, in short sides: about 75 mm on full frame
const tearPosSlots = ['rest', 'pos', 'next'] as const;

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = new TearSmear(g);
  const move = g.program(tearMoveVert, tearMoveFrag);
  const paper = g.program(tearPaperVert, tearPaperFrag);
  const table = g.program(tearPaperVert, tearTableFrag);
  const cast = g.program(tearCastVert, tearCastFrag);
  const blur = g.program(quadVert, tearBlurFrag);
  const plain = g.program(quadVert, `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; out vec4 o; void main() { o = vec4(texture(src, vec2(uv.x, 1.0 - uv.y)).rgb, 1.0); }`);
  const shades = [0, 1, 2].map(() => g.target(8, 8, { float: true }));
  const spares = [0, 1, 2].map(() => g.target(8, 8, { float: true }));
  const grit = g.texture(tearGrit(), { repeat: true, mipmap: true });
  const strips = [tearStrip(), tearStrip()], later = [tearStrip(), tearStrip()];
  const meshes = strips.map((s) => g.mesh({ rest: { size: 2, data: s.rest }, pos: { size: 4, data: s.pos }, next: { size: 4, data: s.pos } }, tearPosSlots, tearIndex()));
  const plane = new Float32Array([-9, -9, 0, 0, 9, -9, 0, 0, -9, 9, 0, 0, 9, 9, 0, 0]);
  const flat = g.mesh({
    rest: { size: 2, data: new Float32Array([-9, -9, 9, -9, -9, 9, 9, 9]) }, pos: { size: 4, data: plane }, next: { size: 4, data: plane },
  }, tearPosSlots, new Uint16Array([0, 1, 2, 2, 1, 3]));

  const smoother = gl.getExtension('EXT_texture_filter_anisotropic');
  const seen: Record<string, { v: number; tex: Tex }> = {};
  const plate = (key: string) => {
    const p = host.plate(key);
    if (seen[key]?.v !== p.version) {
      if (seen[key]) gl.deleteTexture(seen[key].tex.tex);
      seen[key] = { v: p.version, tex: g.texture(p.canvas, { mipmap: true }) };
      if (smoother) gl.texParameteri(gl.TEXTURE_2D, smoother.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    }
    return seen[key].tex;
  };

  const rows = new Float32Array(TEAR_N * 4);
  const fracture = g.texture({ data: rows, width: TEAR_N, height: 1, channels: 4 });
  let drawn: unknown = null; // the cut the fracture texture holds

  let hw = 0.8, hh = 0.5;
  let own: TearCut;       // the path of the score
  let sim: Sim<TearGrip>;

  /** The score's own version of events. */
  const scripted = (t: number): TearPose => {
    const s = host.score;
    const lag = 0.05 + 0.07 * host.opts.weight;
    const go = [at(s, 'left', t), at(s, 'right', t)];
    return {
      top: 0, cut: own, tip: at(s, 'tip', t) * own.end, go,
      lift: [at(s, 'lift', t), at(s, 'lift', t - 0.035) * 0.9], tail: [at(s, 'lift', t - lag), at(s, 'lift', t - lag - 0.06) * 0.9],
      strain: at(s, 'strain', t),
    };
  };

  /** One half of a torn sheet. */
  function bendHalf(i: number, p: TearPose, cut: TearCut): TearBend | null {
    const { curl, weight } = host.opts;
    if (p.go[i] >= 1) return null;
    const side = i ? 1 : -1;
    // The fold runs through the tip; each hand pulls its corner back and away from the other.
    const lean = mix(0.86, 1.05, i ? 0.7 : 0.2);
    const cs = Math.cos(lean), sn = Math.sin(lean) * -side;
    const nx = -cut.ax * cs + cut.ay * sn, ny = -cut.ay * cs - cut.ax * sn;
    const [tx, ty] = tearPoint(cut, p.tip);
    const go = p.go[i];
    // A short flap bends tightly, a long one in a wide arc.
    const soft = Math.min(0.1 + 0.13 * weight + 0.05 * (1 - curl), 0.022 + p.tip * (0.2 + 0.12 * weight));
    const most = mix(1.35, 2.85, curl);
    const a = p.lift[i] * most, b = p.tail[i] * most;
    const out = [cut.ay * side - cut.ax * 0.35, -cut.ax * side - cut.ay * 0.35];
    const m = Math.hypot(out[0], out[1]);
    const far = hw + hh + 1.1;
    return {
      nx, ny, q: tx * nx + ty * ny + 0.004 - smooth(0, 0.7, go) * 0.55,
      angle: (u) => {
        const k = u / soft;
        const open = 1 - Math.exp(-k * Math.sqrt(k));
        return Math.min(2.8, mix(a, b, clamp(u / 0.9)) * open * (1 + 0.32 * curl * u));
      },
      turn: -side * 0.42 * go, px: tx, py: ty,
      dx: (out[0] / m) * far * go, dy: (out[1] / m) * far * go, dz: 0.4 * smooth(0, 0.8, go),
    };
  }

  /** The new sheet: one edge lands first, the rest still stands towards the camera and is thrown down after it. */
  function bendSheet(t: number): TearBend {
    const s = host.score, { weight, curl } = host.opts;
    const drop = at(s, 'drop', t), contact = at(s, 'contact', t);
    // Along the longer side, a little askew: a corner touches first.
    const r = hw > hh ? 1.36 : 0.17;
    const nx = Math.sin(r), ny = Math.cos(r);
    const reach = hw * Math.abs(nx) + hh * Math.abs(ny);
    const stand = mix(1.34, 1.16, weight) * smooth(0, 0.3, 1 - contact) + 0.12 * drop;
    const roll = 0.16 + 0.16 * weight;
    const q = -reach - 0.02, lies = contact * (reach * 2 + 0.05);
    const air = at(s, 'air', t), wide = 0.13 + 0.05 * weight;
    const bubble = reach * 2 * mix(1.22, 0.3, air), puff = 0.42 * air * (1 - 0.3 * weight) * smooth(0, 0.2, 1 - Math.abs(air - 0.5) * 2 + 0.05);
    return {
      nx, ny, q, flat: air > 0 ? 0 : lies,
      angle: (u) => {
        const k = Math.max(0, u - lies) / roll;
        // Air caught underneath travels ahead of the contact as one long swelling and leaves at the far edge.
        const x = (u - bubble) / wide;
        // The far end hangs back: air holds it up.
        return stand * (1 - Math.exp(-k * Math.sqrt(k))) * (1 - (0.2 + 0.3 * curl) * smooth(0.2, 1.7, u - lies)) - puff * x * Math.exp(-x * x);
      },
      turn: -0.12 * drop, px: 0, py: 0, dx: -nx * (reach * 1.5 + 0.7) * drop, dy: -ny * (reach * 1.5 + 0.7) * drop, dz: 0.3 * drop,
    };
  }

  return {
    layout(changed) {
      const o = host.opts;
      const u = Math.min(host.width, host.height);
      hw = host.width / u / 2;
      hh = host.height / u / 2;
      if (['*', 'size', 'direction', 'rough', 'seed'].some((k) => changed.has(k))) own = tearWander(o.direction, o.seed, o.rough, TEAR_STALLS, hw, hh);
      drawn = null;
      host.plate('from');
      host.plate('to');
      sim = new Sim<TearGrip>({
        dt: TEAR_DT, every: 60, init: tearGrip, clone: tearGripCopy,
        advance: (s, t, input) => tearHandle(s, t, input, { hw, hh, seed: o.seed, weight: o.weight, pose: scripted }),
      }, host.input);
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      const pictures = [plate('from'), plate('to')];
      const now = host.input.touches.length ? sim.at(clock) : null;
      const hand = !!now && now.mode > 0;
      const landing = !hand && t > s.hold;

      const first: TearPose = hand ? now! : scripted(t);
      const gone = first.go[0] >= 1 && first.go[1] >= 1;
      // Nothing is happening: give the picture back exactly as it came.
      const rest = hand ? (now!.mode === 4 ? now!.top : -1) : t <= o.wait || t >= s.end ? 0 : gone && !landing && at(s, 'camera', t) === 0 ? 1 : -1;
      if (rest >= 0) {
        gl.disable(gl.DEPTH_TEST);
        g.blend('off');
        g.begin(null);
        plain.use({ src: pictures[rest] });
        g.draw();
        return;
      }

      const cut = first.cut ?? own;
      if (hand || drawn !== cut) {
        tearTable(rows, cut, o.seed, o.rough, o.lip / 100);
        gl.bindTexture(gl.TEXTURE_2D, fracture.tex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TEAR_N, 1, gl.RGBA, gl.FLOAT, rows);
        drawn = hand ? null : cut;
      }
      const outlines = [-1, 1].map((side) => tearOutline(hw, hh, cut, side, 0.05 + o.lip * 0.025));
      let near = 0, far = 0;
      for (let i = 0; i < TEAR_N; i += 4) { near = Math.min(near, cut.path[i]); far = Math.max(far, cut.path[i]); }
      const sides = [near - 0.03 - o.lip / 50, far + 0.03 + o.lip / 50];
      const whole = tearOutline(hw, hh, null, 0, 0);

      const az = (o.light * Math.PI) / 180;
      const lamp = [Math.sin(az) * 0.63, -Math.cos(az) * 0.63, 0.777, o.shadow * 0.86];
      const fall = [(lamp[0] / lamp[2]) * 0.62, (lamp[1] / lamp[2]) * 0.62, 0];
      const area = [hw + 0.3, hh + 0.3];
      const sheet = [hw, hh, 1 / Math.min(host.width, host.height), 0];
      const res = still ? 300 : 200;
      shades.forEach((m, i) => {
        const k = res / Math.max(area[0], area[1]) / (i ? 2 : 1);
        g.resize(m, Math.round(area[0] * k), Math.round(area[1] * k));
        g.resize(spares[i], m.width, m.height);
      });

      const open = o.shutter / 360 / 24;
      // Nobody knows where a hand will be: its exposure ends now.
      let late = open / 2;
      const poseAt = (moment: number) => (hand ? sim.at(clock + Math.min(0, moment - t - late)) : scripted(clamp(moment, 0, s.end)));
      const bendsAt = (moment: number, pose: TearPose) => (landing ? [bendSheet(clamp(moment, 0, s.end))] : [0, 1].map((i) => (pose.mode === 4 ? null : bendHalf(i, pose, pose.cut ?? cut))));
      const lay = (to: typeof strips, bends: (TearBend | null)[], like?: typeof strips) =>
        bends.forEach((b, i) => { if (b) tearBend(to[i], landing ? whole : outlines[i], b, landing ? 1 : 1.6, like?.[i]); });
      // How far does anything travel while the shutter is open? That many moments are worth drawing.
      let sweep = 0;
      if (o.shutter >= 1) {
        const [a, b] = [t - open / 2, t + open / 2].map((m) => bendsAt(m, poseAt(m)));
        lay(strips, a);
        lay(later, b, strips);
        a.forEach((_, i) => {
          const p = strips[i].pos, q = later[i].pos;
          if (a[i] && b[i]) for (let k = 0; k < p.length; k += 4) sweep = Math.max(sweep, Math.min(1.2, Math.hypot(p[k] - q[k], p[k + 1] - q[k + 1])) * (1 + p[k + 2] / 2));
        });
      }
      const steps = (sweep * g.canvas.height) / (2 * hh);
      const samples = still ? clamp(Math.ceil(steps / 4), quality > 0.6 ? 5 : 1, 4 + 12 * quality) : steps > 90 && quality > 0.6 ? 2 : 1;
      late += open / samples / 2;
      let round = 0;

      const spanOf = (i: number, tip: number) => [cut.span, tip, landing ? 0 : i ? 1 : -1, 0];
      /** The camera at a moment, moved aside by a fraction of a pixel. */
      const look = (time: number, aside: number[]) => {
        const c = hand ? 0 : at(s, 'camera', clamp(time, 0, s.end));
        const zoom = 1 + 0.055 * Math.abs(c);
        const px = 0.045 * c, py = -0.03 * c;
        const cx = Math.cos(px), sx = Math.sin(px), cy = Math.cos(py), sy = Math.sin(py);
        // Rows of the camera's turn: first about x, then about y.
        const R = [[cy, sx * sy, cx * sy], [0, cx, -sx], [-sy, sx * cy, cx * cy]];
        const D = TEAR_EYE / zoom;
        const view = new Float32Array(16);
        for (let j = 0; j < 3; j++) { view[j * 4] = (R[0][j] * TEAR_EYE) / hw; view[j * 4 + 1] = (-R[1][j] * TEAR_EYE) / hh; view[j * 4 + 3] = -R[2][j]; }
        view[15] = D;
        for (let j = 0; j < 4; j++) { view[j * 4] += (view[j * 4 + 3] * aside[0] * 2) / g.canvas.width; view[j * 4 + 1] += (view[j * 4 + 3] * aside[1] * 2) / g.canvas.height; }
        return { view, eye: [R[2][0] * D, R[2][1] * D, R[2][2] * D] };
      };

      film.expose(t, open, samples, steps, still, (moment, target: Target) => {
        const pose = poseAt(moment), bends = bendsAt(moment, pose);
        lay(strips, bends);
        bends.forEach((b, i) => { if (b) { meshes[i].update('rest', strips[i].rest); meshes[i].update('pos', strips[i].pos); } });

        // Shadows are soft: one set serves several moments, while playing the whole exposure.
        if (round % (still ? Math.ceil(samples / 6) : samples) === 0) {
          g.blend('over');
          g.begin(shades[0]);
          bends.forEach((b, i) => { if (b) { cast.use({ area, fall, path: fracture, cut: [cut.ex, cut.ey, cut.ax, cut.ay], span: spanOf(i, pose.tip), sheet }); g.draw(meshes[i]); } });
          g.blend('off');
          [0.007, 0.03, 0.085].forEach((sigma, i) => {
            const k = sigma / 2.1 / 2;
            g.begin(spares[i]); blur.use({ src: shades[Math.max(0, i - 1)], dir: [k / area[0], 0] }); g.draw();
            g.begin(shades[i]); blur.use({ src: spares[i], dir: [0, k / area[1]] }); g.draw();
          });
          g.begin(target, null);
        }

        // Every moment looks from a fraction of a pixel further on: smooth outlines for free.
        // Only while there are outlines to smooth: flat paper must come to rest as sharp as the picture is.
        const soft = samples < 2 || !bends.some(Boolean) ? 0 : 0.7 * (landing ? smooth(0, 1.5, steps) : smooth(0, 0.25, Math.max(...pose.lift)));
        const shift = [soft * (((round * 0.7549) % 1) - 0.5), soft * (((round * 0.5698) % 1) - 0.5)];
        round++;
        const { view, eye } = look(moment, shift);

        const stop = hand ? 0 : Math.max(0, TEAR_STALLS.findIndex((k) => pose.tip <= k * cut.end + 0.004));
        const nib = tearPoint(cut, hand ? pose.tip : TEAR_STALLS[stop] * cut.end), creases = tearCreases(cut, stop);
        const under = landing ? 1 : pose.mode === 4 ? pose.top : 1 - pose.top;
        const lights = { shade0: shades[0], shade1: shades[1], shade2: shades[2], area, lamp };
        // Nobody sees the table under paper that lies flat: do not paint it there.
        const veil = [0, 1].map((i) => {
          const b = bends[i];
          return b && !b.dz && !b.turn ? [b.nx, b.ny, b.q + (landing ? b.flat ?? 0 : 0) - 0.02, 0] : [0, 0, -1, 0];
        });
        table.use({ ...lights, view, picture: pictures[under], sheet, cut: [cut.ex, cut.ey, cut.ax, cut.ay], veil0: veil[0], veil1: veil[1], sides: landing ? [99, 99] : sides });
        g.draw(flat);
        g.blend('over');
        bends.forEach((b, i) => {
          if (!b) return;
          const cs = Math.cos(b.turn), sn = Math.sin(b.turn);
          paper.use({
            ...lights, view, eye, fall, picture: pictures[1 - under], grit, sheet, path: fracture, cut: [cut.ex, cut.ey, cut.ax, cut.ay], span: spanOf(i, pose.tip),
            bend: [b.nx * cs - b.ny * sn, b.nx * sn + b.ny * cs, b.q, o.gloss * 2],
            feel: [0.3 + o.rough * 1.4, landing ? 0 : smooth(0.14, 1, pose.strain)], nib, creases,
            core: linear(o.core).slice(0, 3), back: linear(o.back).slice(0, 3),
          });
          g.draw(meshes[i]);
        });
        g.blend('off');
      }, (moment, gap, scale) => {
        const pose = poseAt(moment), bends = bendsAt(moment, pose), then = bendsAt(moment + gap, poseAt(moment + gap));
        const shared = { ...scale, view: look(moment, [0, 0]).view, view2: look(moment + gap, [0, 0]).view, path: fracture, sheet, cut: [cut.ex, cut.ey, cut.ax, cut.ay] };
        move.use({ ...shared, loose: 0, span: [1, 0, 0, 0] });
        g.draw(flat);
        lay(later, then, strips);
        bends.forEach((b, i) => {
          if (!b) return;
          meshes[i].update('next', then[i] ? later[i].pos : strips[i].pos);
          move.use({ ...shared, loose: 1, span: spanOf(i, pose.tip) });
          g.draw(meshes[i]);
        });
      });
    },
    dispose: () => g.dispose(),
  };
}

/** Paper from close by, in one tile: hairs in red, tooth in green, slow clouds in blue. */
function tearGrit(): HTMLCanvasElement {
  const n = 512, next = stream(7);
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, n, n);
  ctx.lineCap = 'round';
  for (let i = 0; i < 2600; i++) {
    const x = next() * n, y = next() * n, f = next() * Math.PI * 2, l = 14 + 46 * next() * next(), b = (next() - 0.5) * l * 0.7;
    const dx = Math.cos(f), dy = Math.sin(f), v = Math.round(70 + 185 * next());
    ctx.strokeStyle = `rgba(${v},0,0,0.75)`;
    ctx.lineWidth = 0.7 + 1.7 * next();
    // Once more on the other side of every border it may cross, so the tile repeats.
    for (const ox of x < 64 ? [0, n] : x > n - 64 ? [0, -n] : [0]) for (const oy of y < 64 ? [0, n] : y > n - 64 ? [0, -n] : [0]) {
      ctx.beginPath();
      ctx.moveTo(x + ox - dx * l / 2, y + oy - dy * l / 2);
      ctx.quadraticCurveTo(x + ox - dy * b, y + oy + dx * b, x + ox + dx * l / 2, y + oy + dy * l / 2);
      ctx.stroke();
    }
  }
  const lattice = [8, 16, 32].map((k) => ({ k, v: Array.from({ length: k * k }, next) }));
  const cloud = (x: number, y: number) => {
    let sum = 0;
    lattice.forEach(({ k, v }, i) => {
      const X = (x / n) * k, Y = (y / n) * k, a = Math.floor(X), b = Math.floor(Y);
      const p = smooth(0, 1, X - a), q = smooth(0, 1, Y - b), A = (a + 1) % k, B = ((b + 1) % k) * k;
      sum += mix(mix(v[b * k + a], v[b * k + A], p), mix(v[B + a], v[B + A], p), q) * [0.55, 0.3, 0.15][i];
    });
    return sum;
  };
  const image = ctx.getImageData(0, 0, n, n);
  for (let i = 0; i < n * n; i++) {
    image.data[i * 4 + 1] = Math.round(60 + 135 * ((next() + next()) / 2));
    image.data[i * 4 + 2] = Math.round(255 * clamp((cloud(i % n, Math.floor(i / n)) - 0.5) * 1.6 + 0.5));
  }
  ctx.putImageData(image, 0, 0);
  return c;
}

const tear = define({
  id: 'tear',
  params,
  score,
  mount,
  media: mediaKit,
  poster: 0.455,
  ratio: 0.5625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 2.6,
  say: () => '',
});

export type TearOptions = NonNullable<Parameters<typeof tear>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { tear };
