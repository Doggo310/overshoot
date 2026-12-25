/**
 * 碎裂  Shatter
 * 畫面是一塊釉板：先裂一道，停一下，整片垮下來；回程時碎塊繞著落點吸回去，縫一道道合上。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { shatter } from './shatter';
 *   const piece = shatter('#stage', { from: './before.jpg', to: './after.jpg' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 shatter.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={shatter} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.6:1。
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
 * 軌道　crack 裂紋、pace 時間流速、push 鏡頭推近、focus 對焦、mend 歸位、seam 縫裡的光
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 開頭是「前」、停格是「後」，和原圖逐像素相同，可以直接接在影片或截圖之間。
 * · 用在點擊換頁時把「開始前停留」設為 0，落點設成點擊的位置。
 * · 按哪裡就從哪裡裂。按著不放會撐住，放開才垮，按得越久炸得越開；放開時手在移動，碎塊就往那個方向飛。
 * · 碎塊落下時按住會慢下來，可以撥開；掉光之後再按一下，它們會繞著手指吸回來。
 * · 兩張圖都很白或很黑時，靠斷面顏色和影子分開。手機上碎塊數量留在 120 以下。
 *
 * 選項
 *   from         ''                    網址、<img>、<canvas>、<video>  前
 *   to           ''                    網址、<img>、<canvas>、<video>  後
 *   wait         0.9                   0–4 秒                    開始前停留
 *   hitX         0.36                  0.02–0.98                 落點左右：裂紋從這裡開始，放射狀跑到邊緣
 *   hitY         0.4                   0.02–0.98                 落點上下
 *   force        1                     0.2–2                     力道：低：原地垮下來；高：碎塊往鏡頭飛
 *   chunks       110                   24–240                    碎塊數量
 *   thickness    0.044                 0.012–0.08                厚度：以畫面大小為 1
 *   material     'enamel'              enamel | glass            材質
 *   core         '#f0240a'             顏色                      斷面顏色：只有裂開之後才看得到
 *   slow         0.8                   0–1                       慢動作：剛鬆開時慢下來多少、停多久
 *   gravity      1                     0.35–2 g                  重力
 *   dust         0.6                   0–1.5                     粉塵
 *   light        -38                   -70–70 °                  主燈方向：負值從左邊來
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

/* ====================================================================== pieces/shatter/shaders */

/** A tile of fracture surface: broad scallops, grain, and the slope of both. */
const shatterRockFrag = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
float seat(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.547); }
float soft(vec2 p, float n) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  float a = seat(mod(i, n)), b = seat(mod(i + vec2(1.0, 0.0), n)), c = seat(mod(i + vec2(0.0, 1.0), n)), d = seat(mod(i + 1.0, n));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
/* Fractured mineral: little cups with sharp ridges between them. */
float cups(vec2 p, float n) {
  vec2 i = floor(p);
  float best = 9.0, second = 9.0;
  for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) {
    vec2 c = i + vec2(float(x), float(y));
    vec2 q = mod(c, n);
    vec2 d = c + vec2(seat(q), seat(q + 17.0)) - p;
    float e = dot(d, d);
    if (e < best) { second = best; best = e; } else if (e < second) second = e;
  }
  return sqrt(best) - 0.35 * sqrt(second);
}
float high(vec2 p) {
  return cups(p * 9.0, 9.0) * 0.55 + cups(p * 23.0 + 5.0, 23.0) * 0.24 + soft(p * 61.0, 61.0) * 0.16 + soft(p * 128.0, 128.0) * 0.12;
}
void main() {
  float e = 1.0 / 256.0, h = high(uv);
  o = vec4(h * 0.9 + 0.2, soft(uv * 5.0, 5.0) * 0.6 + soft(uv * 13.0, 13.0) * 0.4, 0.5 + (high(uv + vec2(e, 0.0)) - h) * 2.2, 0.5 + (high(uv + vec2(0.0, e)) - h) * 2.2);
}`;

/** Where a point lands on the film. The lens may sit off its axis: that is depth of field. */
const shatterView = `
uniform vec3 eye;        // x, y and the distance from the slab's face
uniform vec4 lens;       // one over half the picture, at the slab; offset of this sample on the aperture
uniform float focus;     // the plane that is sharp
uniform vec2 jitter;     // of this sample, in clip space
vec4 film(vec3 p) {
  float w = eye.z - p.z;
  vec2 at = ((p.xy - eye.xy - lens.zw) / w + lens.zw / (eye.z - focus)) * lens.xy + jitter;
  return vec4(at * w, (w * 1.02 - 0.08), w);
}
`;

/** Chunks: where every point is, from the pose of its chunk. */
const shatterVert = `#version 300 es
precision highp float;
precision highp sampler2D;
layout(location = 0) in vec4 shape;  // place in the chunk, depth 0..1, chunk
layout(location = 1) in vec4 face;   // outward normal, 0 front 1 chip 2 break 3 back, set in by the chip
layout(location = 2) in vec4 more;   // place in the slab, when the crack gets here, width of the chip
uniform sampler2D poses;
uniform float thick, hair;
uniform vec2 slot;       // which two moments of the exposure this sample lies between
uniform int pass;        // 0 picture, 1 light's view, 2 shadow on the wall
uniform vec2 only;       // which layer of depth this pass draws
uniform vec3 toLight, lightU, lightV;
uniform vec4 wall;       // half the size of the shadow map, gap
${shatterView}
out vec3 place, normal;
out vec4 info;           // place in the slab, depth 0..1, part
out vec4 state;          // sheen, open, glow, crack
out float shy;
vec3 turn(vec4 q, vec3 v) { vec3 t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
void main() {
  int k = int(shape.w + 0.5);
  int s0 = int(slot.x + 0.5) * 3, s1 = int(slot.y + 0.5) * 3;
  vec4 at = texelFetch(poses, ivec2(s0, k), 0), q = texelFetch(poses, ivec2(s0 + 1, k), 0);
  state = vec4(texelFetch(poses, ivec2(s0 + 2, k), 0).xyz, more.z);
  // Near the hit the cracks gape, far away they are hairs.
  float chip = mix(min(hair * (0.42 + 1.3 * exp(-4.0 * more.z)), more.w * 1.4), more.w, state.y);
  float part = face.z;
  vec2 flatPlace = shape.xy - face.xy * chip * face.w;
  float drop = part > 0.5 && part < 2.5 && face.w < 0.5 && shape.z < 0.01 ? chip * 0.8 : 0.0;
  vec3 local = vec3(flatPlace, thick * (0.5 - shape.z) - drop);
  vec3 n = part < 0.5 ? vec3(0.0, 0.0, 1.0) : part < 1.5 ? vec3(face.xy * 0.72, 0.69) : part < 2.5 ? vec3(face.xy, 0.0) : vec3(0.0, 0.0, -1.0);
  place = at.xyz + turn(q, local);
  normal = turn(q, n);
  if (s1 != s0) {
    // Between two samples the chunk covers everything it passes: its leading side is drawn where it will be.
    vec3 next = texelFetch(poses, ivec2(s1, k), 0).xyz + turn(texelFetch(poses, ivec2(s1 + 1, k), 0), local);
    if (dot(turn(q, vec3(face.xy, 0.0)), next - place) > 0.0) place = next;
  }
  info = vec4(more.xy - face.xy * chip * face.w, shape.z, part);
  shy = smoothstep(0.1, 0.34, eye.z - place.z);
  if (at.w < only.x || at.w >= only.y) { gl_Position = vec4(0.0, 0.0, 4.0, 1.0); return; }
  if (pass == 0) gl_Position = film(place);
  else if (pass == 1) gl_Position = vec4(dot(place, lightU) * 0.86, dot(place, lightV) * 0.86, 0.0 - dot(place, toLight) * 0.35, 1.0);
  else {
    float h = place.z + wall.z;
    gl_Position = vec4((place.xy - toLight.xy / toLight.z * h) / wall.xy, 0.0, 1.0);
    shy = h;
  }
}`;

const shatterLight = `
uniform sampler2D rock, shade;
uniform float loose, spin;
uniform vec3 toLight, lightU, lightV;
uniform vec3 core;
uniform float glass;
/* The key light blocked by other chunks. */
float lit(vec3 p) {
  if (loose < 0.5) return 1.0;
  vec2 at = vec2(dot(p, lightU), dot(p, lightV)) * 0.43 + 0.5;
  float d = dot(p, toLight), e = 1.0 / float(textureSize(shade, 0).x), s = 0.0;
  if (at.x < 0.01 || at.y < 0.01 || at.x > 0.99 || at.y > 0.99) return 1.0;
  // Every sample of the exposure looks in other directions; together they make a soft edge.
  vec2 a = vec2(cos(spin), sin(spin)) * e * 2.6, b = vec2(-a.y, a.x);
  s += step(textureLod(shade, at + a, 0.0).r, d + 0.014);
  s += step(textureLod(shade, at + b * 0.7, 0.0).r, d + 0.014);
  s += step(textureLod(shade, at - a * 0.4, 0.0).r, d + 0.014);
  s += step(textureLod(shade, at - b, 0.0).r, d + 0.014);
  return s * 0.25;
}
/* The studio: a large soft box beside the key light, a narrow strip on the other side, dark behind the camera. */
float studio(vec3 r, float rough) {
  vec2 q = vec2(dot(r, lightU), dot(r, lightV));
  float front = step(0.0, dot(r, toLight));
  vec2 b = smoothstep(vec2(0.5 + rough, 0.34 + rough), vec2(0.5 - rough, 0.34 - rough), abs(q - vec2(0.0, 0.1)));
  float strip = smoothstep(0.11 + rough, 0.11 - rough, abs(dot(r, normalize(vec3(-toLight.x, 0.12, -0.15))) - 0.93)) * 0.8;
  return b.x * b.y * front + strip + 0.05 * (r.y * 0.5 + 0.5);
}
`;

const shatterFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec3 place, normal;
in vec4 info, state;
in float shy;
uniform sampler2D picture;
uniform vec3 eye;
uniform vec4 frame;      // size of the slab's picture; this sample's nudge, taken back so the picture stays sharp
uniform float crack;     // how far the cracks have run
uniform float glowAt;
out vec4 o;
${glslKit}${shatterLight}
void main() {
  float part = floor(info.w + 0.5);
  vec2 uv = (info.xy - frame.zw * (part < 0.5 ? 1.0 : 0.0)) / frame.xy + 0.5;
  // Beyond the picture the slab repeats it backwards.
  uv = 1.0 - abs(1.0 - abs(uv));
  vec3 print = toLinear(textureLod(picture, vec2(uv.x, 1.0 - uv.y), 0.0).rgb);
  vec3 N = normalize(normal), V = normalize(vec3(eye.xy, eye.z) - place);
  float open = state.y;
  if (loose < 0.5 && part < 0.5) {
    // Nothing has moved yet: the picture, and the sheen of a cracked plate.
    o = vec4(print * (1.0 + state.x) + max(state.x, 0.0) * 0.045, 1.0);
    return;
  }
  float shadow = lit(place + N * 0.01);
  float reach = 0.28 + 0.72 * toLight.z;
  vec3 c;
  float cracked = smoothstep(0.0, 0.012, crack - state.w);
  // The face: at rest it is the picture itself, whatever the light. Only a turn away from rest changes it.
  float facing = max(dot(N, toLight), 0.0);
  vec3 rest = normalize(vec3(info.xy - eye.xy, eye.z));
  float gloss = max(0.0, studio(reflect(-V, mix(N, normalize(N + vec3(texture(rock, info.xy * 0.9).gg - 0.5, 0.0) * 0.05), open)), 0.1) - studio(rest, 0.1));
  // A clear coat, so that a black plate shows which way it leans.
  float coat = max(0.0, pow(max(dot(reflect(-V, N), toLight), 0.0), 5.0) - pow(max(dot(rest, toLight), 0.0), 5.0)) * 0.075 + 0.05 * (1.0 - max(N.z, 0.0));
  // A narrow light from behind, opposite the key: it draws the edge of a dark plate that has turned away from rest.
  vec3 behind = normalize(vec3(-toLight.x * 1.3, 0.55, -0.35)), bounce = reflect(-V, N);
  float edge = open * (0.55 * pow(max(dot(bounce, behind), 0.0), 6.0) + 0.5 * pow(1.0 - abs(dot(N, V)), 4.0));
  float graze = 0.085 + 0.6 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  if (part < 1.5) {
    vec3 M = part < 0.5 ? N : normalize(N);
    c = print * (0.28 + 0.72 * facing * shadow) / reach;
    c = c * (1.0 + state.x) + max(state.x, 0.0) * 0.045 + (gloss * graze + coat * shadow) * (1.0 + glass * 1.2) + edge * 0.16;
    if (part > 0.5) {
      // The chip along the crack: glaze broken at a slant, bright towards the light, dark away from it.
      vec3 grit = texture(rock, info.xy * 6.0).rgb;
      vec3 raw = mix(vec3(0.72), core * 1.1, 0.92 * open) * (0.6 + 0.8 * grit.g);
      vec3 own = raw * (0.03 + 1.3 * mix(smoothstep(0.5, 0.98, facing), smoothstep(0.3, 1.05, facing) * 0.8 * shadow, open)) + studio(reflect(-V, N), 0.3) * 0.12 + open * vec3(0.3, 0.29, 0.28) * smoothstep(0.1, 0.8, dot(N, normalize(behind + V * 0.8))) + edge * 0.5;
      c = mix(print, own, cracked);
      // Closing: light runs along the seam just ahead of the point where it is whole again.
      float line = (state.z + glowAt * smoothstep(crack - 0.3, crack, state.w)) * cracked;
      c += vec3(1.0, 0.97, 0.92) * line;
    }
  } else if (part < 2.5) {
    // The break: rough all through, with the thin glaze along its front edge.
    vec3 along = normalize(cross(N, vec3(0.0, 0.0, 1.0)) + 1e-5);
    vec2 st = vec2(info.x * 0.8 + info.y, info.z * 0.06 + info.x * 0.3) * 4.6;
    vec4 g = texture(rock, st);
    vec3 bump = normalize(N + (g.b - 0.5) * 3.0 * along + (g.a - 0.5) * 3.0 * cross(N, along));
    float turnTo = max(dot(bump, toLight), 0.0);
    float deep = mix(0.12 + 0.3 * (1.0 - info.z), 1.0, open);
    vec3 stuff = core * (0.38 + 1.05 * g.r) * mix(1.12, 0.62, info.z);
    c = stuff * (0.2 * deep + 1.25 * turnTo * shadow * mix(0.35, 1.0, open)) + studio(reflect(-V, bump), 0.4) * 0.03 * deep;
    c = mix(print * (0.3 + 0.7 * facing * shadow) + 0.06 * facing + edge * 0.5 + open * 0.1, c, smoothstep(0.05, 0.075, info.z + (g.g - 0.5) * 0.03));
    if (glass > 0.5) {
      // Glass: the edge carries light along inside and lets it out where it broke.
      float inner = studio(reflect(-V, bump), 0.18) + studio(refract(-V, bump, 0.7), 0.25) * 0.7;
      c = core * (0.16 + 0.5 * turnTo * shadow + 0.55 * g.r * g.r) * deep + vec3(0.93, 1.0, 0.98) * inner * (0.35 + 0.5 * g.r) * deep;
    }
    c = mix(c, vec3(1.0), clamp(state.z * 0.4, 0.0, 1.0));
  } else {
    vec4 g = texture(rock, info.xy * 2.3);
    vec3 bump = normalize(N + vec3(g.ba - 0.5, 0.0) * 0.35);
    vec3 dull = vec3(0.055) * (0.75 + 0.5 * g.g);
    c = dull * (0.3 + 1.2 * max(dot(bump, toLight), 0.0) * shadow) + studio(reflect(-V, bump), 0.35) * 0.035;
  }
  o = vec4(c, 1.0) * shy;
}`;

/** The light's view of the chunks, as a distance. */
const shatterDepthFrag = `#version 300 es
precision highp float;
in vec3 place, normal;
in vec4 info, state;
in float shy;
uniform vec3 toLight;
out vec4 o;
void main() { o = vec4(dot(place, toLight), 0.0, 0.0, 1.0); }`;

/** Shadows on the wall, sorted by how high above it the chunk flies: the higher, the softer. */
const shatterCastFrag = `#version 300 es
precision highp float;
in vec3 place, normal;
in vec4 info, state;
in float shy;
out vec4 o;
void main() {
  float h = clamp(log2(max(shy, 0.03) / 0.09) / 1.7, 0.0, 2.0);
  float far = 1.0 - smoothstep(0.7, 1.5, shy);
  o = vec4(max(0.0, 1.0 - h), max(0.0, 1.0 - abs(h - 1.0)), max(0.0, h - 1.0) * far, 1.0 - smoothstep(0.15, 0.8, shy));
}`;

const shatterBlurFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform vec2 dir;        // one slab unit, in this map, along one axis
out vec4 o;
const vec3 width = vec3(0.012, 0.036, 0.11);
void main() {
  vec4 sum = vec4(0.0);
  float all = 0.0;
  for (int i = -4; i <= 4; i++) {
    float x = float(i) * 0.55, w = exp(-0.5 * x * x);
    // Wide steps read from a smaller copy, or they would leave a weave.
    sum.r += textureLod(src, uv + dir * x * width.r, 0.0).r * w;
    sum.g += textureLod(src, uv + dir * x * width.g, 1.5).g * w;
    sum.ba += textureLod(src, uv + dir * x * width.b, 3.2).ba * w;
    all += w;
  }
  o = sum / all;
}`;

/** A flat picture standing in the scene: the slab before it breaks, or the wall behind it. */
const shatterPlaneVert = `#version 300 es
precision highp float;
uniform vec4 plane;      // half its size, how far forward it stands, margin
${shatterView}
out vec2 at;
out vec2 spot;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  q *= plane.w;
  at = q * 0.5 + 0.5;
  spot = q * plane.xy;
  gl_Position = film(vec3(spot, plane.z));
}`;
const shatterPlaneFrag = `#version 300 es
precision highp float;
in vec2 at;
in vec2 spot;
uniform sampler2D picture, fallen;
uniform vec4 frame, wall;
uniform float dark;      // how much of the shadow counts
out vec4 o;
${glslKit}
void main() {
  vec2 uv = at - frame.zw / frame.xy;
  vec3 c = toLinear(textureLod(picture, vec2(uv.x, 1.0 - uv.y), 0.0).rgb);
  if (dark > 0.0) {
    vec4 s = textureLod(fallen, spot / wall.xy * 0.5 + 0.5, 0.0);
    float key = (1.0 - 0.94 * s.r) * (1.0 - 0.9 * s.g) * (1.0 - 0.75 * s.b), sky = 1.0 - 0.85 * s.a;
    c *= mix(1.0, key * 0.74 * (0.35 + 0.65 * sky) + 0.26 * sky, dark);
  }
  o = vec4(c, 1.0);
}`;

/** Crumbs: every one falls by formula, so any moment can be drawn without the ones before it. */
const shatterCrumbVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 corner;
layout(location = 1) in vec3 side;
layout(location = 2) in vec4 from;   // place, size
layout(location = 3) in vec4 way;    // speed, when it starts
layout(location = 4) in vec4 look;   // spin axis (two angles), spin, colour
uniform vec2 clocks;     // falling time since the slab let go, seconds since the cracks ran
uniform float fall;      // gravity
uniform float drawIn;    // 0 falling .. 1 all back in the cracks
uniform float iris;      // radius of the aperture
uniform float early;     // the same for crumbs on the second clock
uniform float shut;      // how long this sample's share of the exposure lasts
${shatterView}
out vec3 normal, place;
out float hue;
out float thin;
vec3 flight(float t) {
  float drag = 1.6 + 0.02 / from.w;
  float slow = (1.0 - exp(-drag * max(t, 0.0))) / drag;
  vec3 p = from.xyz + way.xyz * slow;
  p.y -= fall * (max(t, 0.0) - slow) / drag;
  return p;
}
/* The way back: wound in towards the crack it came from. */
vec3 home(float m, out float left) {
  float u = clamp((m - look.w * 0.75) * 4.0, 0.0, 1.0);
  left = u <= 0.0 ? 2.0 : 1.0 - u * u * u;
  float a = left * 2.2, c = cos(a), z = sin(a);
  vec2 r = from.xy + (way.xy * 0.5 + vec2(look.x - 3.0, look.y - 3.0) * 0.16) * left;
  return vec3(r.x * c - r.y * z, r.x * z + r.y * c, left * (0.25 + abs(way.z) * 0.3));
}
void main() {
  // Negative start: thrown out by the first shock, on its own clock.
  float t = way.w < 0.0 ? clocks.y + way.w + 1.0 : clocks.x - way.w;
  float s = from.w;
  vec3 p, next;
  if (drawIn >= 0.0) {
    float left, then;
    p = home(drawIn, left);
    next = home(drawIn + shut, then);
    if (left > 1.0 || left <= 0.0) s = 0.0;
    t = left * 2.0;
  } else {
    p = flight(t);
    next = flight(t + (way.w < 0.0 ? early : shut));
    if (t < 0.0) s = 0.0;
  }
  // Out of focus a crumb grows and thins out by itself; the few samples of the lens would show as dots.
  float soft = iris * 0.75 * abs(p.z - focus) / (eye.z - focus), grown = s > 0.0 ? sqrt(s * s + soft * soft) : 0.0;
  thin = min(1.0, pow(s / max(grown, 0.00001), 1.5));
  s = grown;
  vec3 axis = normalize(vec3(cos(look.x), sin(look.x) * cos(look.y), sin(look.x) * sin(look.y) + 0.01));
  float angle = look.z * t, co = cos(angle), si = sin(angle);
  // No two alike: squeezed along one axis and sheared along another.
  vec3 q = corner * s * vec3(0.55 + 0.9 * fract(look.w * 17.0), 0.5 + 0.9 * fract(look.w * 31.0), 0.45 + 0.8 * fract(look.w * 47.0));
  q.x += q.y * (fract(look.w * 71.0) - 0.5) * 1.6;
  q.y += q.z * (fract(look.w * 97.0) - 0.5) * 1.4;
  q = q * co + cross(axis, q) * si + axis * dot(axis, q) * (1.0 - co);
  normal = side * co + cross(axis, side) * si + axis * dot(axis, side) * (1.0 - co);
  place = p + q;
  if (dot(q, next - p) > 0.0) place += next - p;
  hue = look.w;
  gl_Position = s <= 0.0 ? vec4(0.0, 0.0, 4.0, 1.0) : film(place);
}`;
const shatterCrumbFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec3 normal, place;
in float hue;
in float thin;
uniform vec3 eye;
out vec4 o;
${shatterLight}
void main() {
  vec3 N = normalize(normal), V = normalize(eye - place);
  vec3 stuff = hue < 0.55 ? core : hue < 0.8 ? vec3(0.62) : vec3(0.06);
  float d = max(dot(N, toLight), 0.0);
  vec3 c = stuff * (0.22 + 1.2 * d * lit(place + toLight * 0.02)) + studio(reflect(-V, N), 0.25) * 0.1;
  if (glass > 0.5) c = mix(core, vec3(0.9), 0.75) * (0.1 + 0.5 * d) + studio(reflect(-V, N), 0.1) * 0.8;
  o = vec4(c, 1.0) * thin;
}`;

/** Dust: thin sheets blown out of the cracks, drawn out along the way they fly. */
const shatterDustVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 from;   // place, size
layout(location = 2) in vec4 way;    // speed, when it starts
layout(location = 3) in vec4 look;   // turn, strength, offset in the tile
uniform vec2 clocks;
uniform float fall;
${shatterView}
out vec2 at;
out vec4 tone;       // offset in the tile, strength, how far it is drawn out
out vec4 frame;      // the two directions of the sheet on the film
void main() {
  float t = way.w < 0.0 ? (clocks.y + way.w + 1.0) * 0.6 : clocks.x - way.w;
  float u = max(t, 0.0), slow = (1.0 - exp(-4.0 * u)) / 4.0;
  vec3 p = from.xyz + way.xyz * slow * 1.5;
  p.y -= fall * 0.16 * u * u;
  vec2 go = way.xy * exp(-4.0 * u) * 1.5 - vec2(0.0, fall * 0.32 * u);
  go = normalize(go + vec2(cos(look.x), sin(look.x)) * 0.05);
  float broad = from.w * (0.3 + 1.5 * slow + 0.25 * u), reach = broad + from.w * (0.8 + 9.0 * slow);
  at = corner;
  frame = vec4(go, -go.y, go.x);
  tone = vec4(look.zw, look.y * smoothstep(0.0, 0.03, t) * exp(-3.0 * u), reach / broad);
  // It trails behind: the head is where the grains are, the tail still hangs at the crack.
  gl_Position = tone.z < 0.004 ? vec4(0.0, 0.0, 4.0, 1.0) : film(p + vec3(go * (corner.x - 0.55) * reach + frame.zw * corner.y * broad, 0.0));
}`;
const shatterDustFrag = `#version 300 es
precision highp float;
in vec2 at;
in vec4 tone, frame;
uniform sampler2D rock;
uniform vec3 core, toLight;
uniform float amount;
out vec4 o;
float thick(vec2 p) {
  vec2 q = vec2(p.x * 0.16, p.y * 0.3);
  float broad = textureLod(rock, q * vec2(tone.w * 0.35, 1.0) + tone.xy, 0.0).g, fine = textureLod(rock, q * vec2(tone.w * 0.4, 3.4) + tone.yx, 0.0).r;
  float head = smoothstep(1.0, 0.45, p.x) * smoothstep(-1.0, 0.5, p.x), side = 1.0 - p.y * p.y;
  return smoothstep(0.36, 0.95, broad * 0.75 + fine * 0.5) * head * side * side;
}
void main() {
  float d = thick(at);
  if (d < 0.003) discard;
  // The light comes in from one side: grains on that side are bright, the ones behind them stand in their shade.
  vec2 L = vec2(dot(frame.xy, toLight.xy) / tone.w, dot(frame.zw, toLight.xy)) * 0.34;
  float before = thick(at + L) + thick(at + L * 2.2) * 0.6, lit = exp(-2.6 * before) * (0.75 + 0.5 * d);
  float a = 1.0 - exp(-d * tone.z * amount * 3.0);
  o = vec4(mix(vec3(0.84, 0.82, 0.8), core, 0.08) * (0.1 + 0.95 * lit) * a, a);
}`;

/** How far every place of the picture moves while the shutter is open: small. */
const shatterFlowVert = `#version 300 es
precision highp float;
precision highp sampler2D;
layout(location = 0) in vec4 shape;
uniform sampler2D poses;
uniform float thick;
uniform vec3 slots;      // first and last moment of the exposure, and the one this stamp is drawn at
${shatterView}
uniform float iris;      // radius of the aperture
out vec3 rush;           // half the way across the film, and how far out of focus
vec3 turn(vec4 q, vec3 v) { vec3 t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
vec3 put(float slot, int k, vec3 v) { int s = int(slot + 0.5) * 3; return texelFetch(poses, ivec2(s, k), 0).xyz + turn(texelFetch(poses, ivec2(s + 1, k), 0), v); }
void main() {
  int k = int(shape.w + 0.5);
  vec3 v = vec3(shape.xy, thick * (0.5 - shape.z));
  vec4 a = film(put(slots.x, k, v)), b = film(put(slots.y, k, v)), c = film(put(slots.z, k, v));
  rush = vec3((b.xy / max(b.w, 0.05) - a.xy / max(a.w, 0.05)) * 0.5, iris * abs(1.0 / max(c.w, 0.2) - 1.0 / (eye.z - focus)) * 0.5);
  float show = texelFetch(poses, ivec2(0, k), 0).w;
  gl_Position = show < 0.0 ? vec4(0.0, 0.0, 4.0, 1.0) : c;
}`;
const shatterFlowFrag = `#version 300 es
precision highp float;
in vec3 rush;
out vec4 o;
void main() { float w = 0.004 + min(length(rush.xy), 0.5) + rush.z; o = vec4(clamp(rush.xy, -0.5, 0.5) * w, rush.z * w, w); }`;

/** Adds one sample of the open shutter to the sum. */
const shatterAddFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform float weight;
out vec4 o;
void main() { o = textureLod(src, uv, 0.0) * weight; }`;

/** The sharp part, and the dust in front of it. */
const shatterFilmFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D sharp, dust;
uniform sampler2D flow;
uniform vec2 round;      // what is out of focus, in widths and heights of the film
uniform vec2 gap;        // share of the exposure between two of the moments that were drawn, and how many readings fill it; 0 = nothing moves
uniform float veil;
out vec4 o;
${glslKit}
void main() {
  vec3 c = textureLod(sharp, uv, 0.0).rgb;
  if (gap.x > 0.0) {
    // The few moments of the exposure are drawn into one another along their way; every point of the film starts elsewhere, so no copy can be counted.
    vec4 v = textureLod(flow, uv, 1.0) + textureLod(flow, uv, 2.5) * 0.3;
    float sure = smoothstep(0.0, 0.08, v.a) / max(v.a, 1e-4); // fades out at the rim of the small map
    vec2 way = v.xy * sure * gap.x, blurred = v.z * sure * round, size = vec2(textureSize(sharp, 0));
    if (length(way * size) + length(blurred * size) > 0.7) {
      float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      c = vec3(0.0);
      for (int i = 0; i < 12; i++) {
        if (float(i) >= gap.y) break;
        float a = float(i) * 2.399963 + jit * 6.283;
        c += textureLod(sharp, uv + way * ((float(i) + jit) / gap.y - 0.5) + blurred * sqrt((float(i) + 0.5) / gap.y) * vec2(cos(a), sin(a)), 0.0).rgb;
      }
      c /= gap.y;
    }
  }
  if (veil > 0.5) { vec4 d = textureLod(dust, uv, 0.0); c = c * (1.0 - d.a) + d.rgb; }
  o = vec4(toSrgb(min(c, 1.0)) + dither(gl_FragCoord.xy) * 0.9, 1.0);
}`;

/** A layer that passes the lens, with the gaps between its samples closed. */
const shatterSmearFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform vec2 round;      // how far the samples lie apart
out vec4 o;
void main() {
  vec4 c = vec4(0.0);
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.283;
  for (int i = 0; i < 10; i++) {
    float k = (float(i) + 0.5) / 10.0, a = float(i) * 2.399963 + turn;
    c += textureLod(src, uv + vec2(cos(a), sin(a)) * sqrt(k) * round, 0.0);
  }
  c /= 10.0;
  if (c.a < 0.002) discard;
  o = c;
}`;

/** One picture, exactly as it was given. */
const shatterPlainFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D picture;
out vec4 o;
void main() { o = textureLod(picture, vec2(uv.x, 1.0 - uv.y), 0.0); }`;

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
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

/* ===================================================================== pieces/shatter/fracture */

/**
 * How a brittle slab breaks: cracks run out from the hit, fork when they have room, and are joined by
 * short crosswise cracks that never line up. Everything here is geometry at rest, in slab units
 * (one unit is the square root of the slab's area, y up, the origin in the middle).
 */
interface ShatterChunk {
  /** x, y around the centre of mass, counter-clockwise. */
  outline: Float64Array;
  /** Per outline point: when the crack gets there, 0 = at the hit, 1 = the last corner. */
  when: Float64Array;
  /** Per outline point: unit normal pointing out. */
  normal: Float64Array;
  /** Triangles of the front face, as outline indices. */
  tris: number[];
  x: number;
  y: number;
  area: number;
  /** Second moments of area divided by the area: x², y², xy. */
  xx: number;
  yy: number;
  xy: number;
  /** Radius of the circle around it, and width of the chip along its edge. */
  radius: number;
  chip: number;
  /** Distance to the hit. */
  far: number;
}
/** Two chunks that share a crack. */
interface ShatterBond { a: number; b: number; p: [number, number, number, number]; nx: number; ny: number; length: number }
interface ShatterPattern { key: string; hit: [number, number]; reach: number; chunks: ShatterChunk[]; bonds: ShatterBond[] }

interface Point { x: number; y: number; v: number }
type Side = (r: number) => number;
/** A piece of the web that still grows outwards: between two radial cracks, from an inner edge on. */
interface Cell { left: Side; right: Side; inner: Point[]; pace: number }

const STEP = 0.016; // spacing of outline points
const OVER = 0.045;  // the slab goes on a little outside the picture

/** Value noise without rounding: a brittle crack turns in kinks, not in curves. */
function shatterNoise(x: number, y: number, seed: number): number {
  const i = Math.floor(x), j = Math.floor(y);
  const u = x - i, v = y - j;
  return mix(mix(hash(i, j, seed), hash(i + 1, j, seed), u), mix(hash(i, j + 1, seed), hash(i + 1, j + 1, seed), u), v) * 2 - 1;
}

/** The raw web for one size of chunk, before it is bent and roughened. */
function shatterWeb(hx: number, hy: number, halfW: number, halfH: number, size: number, seed: number): Point[][] {
  const rnd = stream(seed * 31 + 7);
  const reach = Math.hypot(Math.abs(hx) + halfW, Math.abs(hy) + halfH);
  const out: Point[][] = [];
  const polar = (a: number, r: number, v: number): Point => ({ x: hx + Math.cos(a) * r, y: hy + Math.sin(a) * r, v });
  const inside = (p: Point) => Math.abs(p.x) < halfW + 0.05 && Math.abs(p.y) < halfH + 0.05;

  const n = Math.round(8 + rnd() * 3);
  const gaps = Array.from({ length: n }, () => 0.45 + rnd() * 1.2);
  const sum = gaps.reduce((a, b) => a + b, 0);
  let angle = rnd() * 6.283;
  const rays: Side[] = [];
  gaps.forEach((g) => {
    const a = angle, k = rnd() * 99, room = Math.min(g, 1) / sum;
    // A crack wanders a little, never so much that it would meet its neighbour.
    rays.push((r) => a + room * 0.7 * shatterNoise(r * 4.5, k, seed) * smooth(0, 0.12, r));
    angle += (g / sum) * Math.PI * 2;
  });
  const first = rays[0];
  rays.push((r) => first(r) + Math.PI * 2);
  // The plug under the hit.
  const core = 0.016 * (0.7 + size * 0.5);
  const plug: Point[] = [];
  const cells: Cell[] = [];
  for (let i = 0; i < n; i++) {
    const a = rays[i](core), b = rays[i + 1](core), r0 = core * (0.7 + hash(i, seed, 3) * 0.8), r1 = core * (0.7 + hash((i + 1) % n, seed, 3) * 0.8);
    const edge = [polar(a, r0, 0), polar((a + b) / 2, (r0 + r1) * 0.5, 0), polar(b, r1, 0)];
    plug.push(edge[0], edge[1]);
    cells.push({ left: rays[i], right: rays[i + 1], inner: edge, pace: 0.85 + rnd() * 0.45 });
  }
  out.push(plug);

  while (cells.length && out.length < 900) {
    const { left, right, inner, pace } = cells.shift()!;
    if (!inner.some(inside)) {
      const mid = inner[inner.length >> 1];
      const back = polar(Math.atan2(mid.y - hy, mid.x - hx), Math.hypot(mid.x - hx, mid.y - hy) + 0.02, 0);
      if (!inside(back)) continue;
    }
    const rOf = (p: Point) => Math.hypot(p.x - hx, p.y - hy);
    const r0 = rOf(inner[0]), r1 = rOf(inner[inner.length - 1]), r = (r0 + r1) / 2;
    const wide = (right(r) - left(r)) * r;
    const want = size * (0.034 + 0.27 * r ** 0.75);
    // Most chunks are about as long as wide; now and then one is a blade that runs a long way.
    const long = want * (rnd() < 0.22 ? 2.2 + rnd() * 1.6 : 0.65 + rnd() ** 1.6 * 1.1);
    const tilt = (rnd() - 0.5) * 1.1 * Math.min(long, wide), sagged = (rnd() - 0.5) * 0.14;
    let z0 = 0, z1 = 0;
    let end0 = inner[0], end1 = inner[0];
    // Crosswise cracks run straight from one radial crack to the next.
    const top = (u: number): Point => {
      const s = sagged * (u < 0.4 ? u / 0.4 : (1 - u) / 0.6);
      return { x: mix(end0.x, end1.x, u) + (end1.y - end0.y) * s, y: mix(end0.y, end1.y, u) - (end1.x - end0.x) * s, v: 0 };
    };
    // A straight crack cuts the corner of a wide sector: move it out until it clears the one before.
    for (let i = 0, more = long; i < 6; i++, more *= 1.35) {
      z0 = Math.max(r0, r1) + more + tilt / 2;
      z1 = z0 - tilt;
      end0 = polar(left(z0), z0, 0);
      end1 = polar(right(z1), z1, 0);
      if (inner.every((_, k) => rOf(top(k / (inner.length - 1))) > rOf(inner[k]) + long * 0.3)) break;
    }
    const across = Math.hypot(end0.x - end1.x, end0.y - end1.y);
    const fork = across > want * 1.1;
    const cut = fork ? 0.32 + rnd() * 0.36 : -1;
    const spots = Math.max(2, Math.ceil(across / STEP));
    const us = Array.from({ length: spots + 1 }, (_, i) => i / spots);
    if (fork) us.push(cut);
    us.sort((a, b) => a - b);
    const delay = 0.05 + rnd() * 0.1;
    const outer = us.map((u) => { const q = top(u); q.v = (rOf(q) / reach) * 0.82 * pace + delay; return q; });
    const along = (side: Side, from: number, to: number) => {
      const list: Point[] = [];
      for (let j = Math.floor(from / STEP) + 1; j * STEP < to; j++) list.push(polar(side(j * STEP), j * STEP, ((j * STEP) / reach) * 0.82));
      return list;
    };
    // Inner edge backwards, out along one crack, across, and back along the other: counter-clockwise.
    const ring = [...inner.slice().reverse(), ...along(left, r0, z0), ...outer, ...along(right, r1, z1).reverse()];
    // One in three is cracked across as well, corner to corner.
    const m = inner.length, count = ring.length;
    if (rnd() < 0.42 && long * wide > want * want * 0.4 && count > 12) {
      const i = Math.floor(m * rnd() * 0.5), j = Math.min(count - 2, Math.floor(count * (0.42 + rnd() * 0.2)));
      const a = ring[i], b = ring[j], steps = Math.max(2, Math.round(Math.hypot(a.x - b.x, a.y - b.y) / STEP));
      const sag = (rnd() - 0.5) * 0.07, chord: Point[] = [];
      for (let k = 1; k < steps; k++) {
        const u = k / steps, s = sag * 4 * u * (1 - u);
        chord.push({ x: mix(a.x, b.x, u) - (b.y - a.y) * s, y: mix(a.y, b.y, u) + (b.x - a.x) * s, v: Math.max(a.v, b.v) + 0.06 });
      }
      // Only if the new crack stays inside.
      if (chord.every((p) => shatterHolds(ring, p))) out.push([...ring.slice(i, j + 1), ...chord.slice().reverse()], [...ring.slice(j), ...ring.slice(0, i + 1), ...chord]);
      else out.push(ring);
    } else out.push(ring);
    if (fork) {
      const at = us.indexOf(cut), root = outer[at], start = rOf(root), k = rnd() * 99, l = left, q = right;
      const turn = Math.atan2(root.y - hy, root.x - hx) - l(start), share = (turn - Math.floor(turn / (Math.PI * 2)) * Math.PI * 2) / (q(start) - l(start));
      const middle: Side = (x) => mix(l(x), q(x), clamp(share + 0.2 * shatterNoise(x * 5, k, seed) * smooth(start, start + 0.15, x), Math.min(share, 0.12), Math.max(share, 0.88)));
      cells.push({ left, right: middle, inner: outer.slice(0, at + 1), pace }, { left: middle, right, inner: outer.slice(at), pace: 0.85 + rnd() * 0.45 });
    } else cells.push({ left, right, inner: outer, pace });
  }
  return out;
}

/** Is the point inside the outline? */
function shatterHolds(ring: Point[], p: Point): boolean {
  let odd = false;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    if (a.y > p.y !== b.y > p.y && p.x < a.x + ((p.y - a.y) / (b.y - a.y)) * (b.x - a.x)) odd = !odd;
  });
  return odd;
}

/** Cut a polygon to one side of a line: keep where x·nx + y·ny < d. */
function shatterClip(ring: Point[], nx: number, ny: number, d: number): Point[] {
  const out: Point[] = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], p = a.x * nx + a.y * ny - d, q = b.x * nx + b.y * ny - d;
    if (p <= 0) out.push(a);
    if (p * q < 0) { const u = p / (p - q); out.push({ x: mix(a.x, b.x, u), y: mix(a.y, b.y, u), v: mix(a.v, b.v, u) }); }
  });
  return out;
}

/** Ear clipping. Outlines are short, so the simple way is quick enough. */
function shatterEars(x: Float64Array): number[] {
  const n = x.length / 2, left = Array.from({ length: n }, (_, i) => i), out: number[] = [];
  const turn = (a: number, b: number, c: number) => (x[b * 2] - x[a * 2]) * (x[c * 2 + 1] - x[a * 2 + 1]) - (x[b * 2 + 1] - x[a * 2 + 1]) * (x[c * 2] - x[a * 2]);
  let guard = 0;
  let i = 0;
  while (left.length > 3) {
    if (guard >= left.length) {
      // The outline touches itself: give up the sharpest corner and carry on, a hole would show.
      let best = 0, most = -Infinity;
      left.forEach((b, k) => { const t = turn(left[(k + left.length - 1) % left.length], b, left[(k + 1) % left.length]); if (t > most) { most = t; best = k; } });
      const z = left.length;
      out.push(left[(best + z - 1) % z], left[best], left[(best + 1) % z]);
      left.splice(best, 1);
      guard = 0;
      i %= left.length;
      continue;
    }
    const m = left.length, a = left[(i + m - 1) % m], b = left[i % m], c = left[(i + 1) % m];
    let ear = turn(a, b, c) > 1e-10;
    if (ear) for (const p of left) if (p !== a && p !== b && p !== c && turn(a, b, p) >= 0 && turn(b, c, p) >= 0 && turn(c, a, p) >= 0) { ear = false; break; }
    if (ear) { out.push(a, b, c); left.splice(i % m, 1); guard = 0; i++; } // step on, so that no fan of needles grows from one corner
    else { i++; guard++; }
    if (i >= left.length) i %= left.length;
  }
  if (left.length === 3) out.push(left[0], left[1], left[2]);
  return out;
}

function shatterPattern(o: { hit: [number, number]; wide: number; tall: number; chunks: number; seed: number }): ShatterPattern {
  const { seed } = o;
  const halfW = o.wide / 2 + OVER, halfH = o.tall / 2 + OVER;
  const [hx, hy] = o.hit;
  const reach = Math.hypot(Math.abs(hx) + halfW, Math.abs(hy) + halfH);
  const trim = (ring: Point[]) => [[1, 0, halfW], [-1, 0, halfW], [0, 1, halfH], [0, -1, halfH]].reduce((r, [a, b, d]) => (r.length > 2 ? shatterClip(r, a, b, d) : r), ring);
  const areaOf = (r: Point[]) => r.reduce((s, a, i) => { const b = r[(i + 1) % r.length]; return s + a.x * b.y - b.x * a.y; }, 0) / 2;

  // The number asked for is met by trying sizes.
  let size = Math.sqrt(70 / o.chunks) * 1.4;
  let best: Point[][] = [];
  let miss = Infinity;
  for (let i = 0; i < 7; i++) {
    const rings = shatterWeb(hx, hy, halfW, halfH, size, seed).map(trim).filter((r) => r.length > 2 && areaOf(r) > 2e-5);
    const off = Math.abs(Math.log(rings.length / o.chunks));
    if (off < miss) { miss = off; best = rings; }
    if (off < 0.05) break;
    size *= clamp((rings.length / o.chunks) ** 0.55, 0.5, 2);
  }

  /** A few kinks first, then the tooth of the break. The same for both sides of a crack, so they still fit. */
  const bend = (p: Point): Point => {
    const near = smooth(0, 0.3, Math.hypot(p.x - hx, p.y - hy)), edge = Math.min(halfW - Math.abs(p.x), halfH - Math.abs(p.y));
    const k = 0.007 * near * smooth(0, 0.03, edge), j = 0.0036 * (0.35 + 0.65 * near), f = 0.0022;
    return {
      x: p.x + k * shatterNoise(p.x * 3, p.y * 3, seed) + j * shatterNoise(p.x * 26, p.y * 26, seed + 1) + f * shatterNoise(p.x * 80, p.y * 80, seed + 2),
      y: p.y + k * shatterNoise(p.x * 3, p.y * 3, seed + 3) + j * shatterNoise(p.x * 26, p.y * 26, seed + 4) + f * shatterNoise(p.x * 80, p.y * 80, seed + 5),
      v: p.v,
    };
  };
  const chunks = best.map((raw): ShatterChunk => {
    const ring = raw.filter((p, i) => { const q = raw[(i + 1) % raw.length]; return Math.hypot(p.x - q.x, p.y - q.y) > 0.0012; }).map(bend);
    const area = Math.max(areaOf(ring), 1e-6);
    let x = 0, y = 0;
    ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], c = a.x * b.y - b.x * a.y; x += (a.x + b.x) * c; y += (a.y + b.y) * c; });
    x /= 6 * area;
    y /= 6 * area;
    const n = ring.length, outline = new Float64Array(n * 2), when = new Float64Array(n), normal = new Float64Array(n * 2);
    let xx = 0, yy = 0, xy = 0, radius = 0, round = 0;
    ring.forEach((p, i) => { outline[i * 2] = p.x - x; outline[i * 2 + 1] = p.y - y; when[i] = p.v; radius = Math.max(radius, Math.hypot(p.x - x, p.y - y)); });
    for (let i = 0; i < n; i++) {
      const j = ((i + 1) % n) * 2, h = ((i + n - 1) % n) * 2, k = i * 2;
      const [ax, ay, bx, by] = [outline[k], outline[k + 1], outline[j], outline[j + 1]];
      const c = ax * by - bx * ay;
      xx += c * (ax * ax + ax * bx + bx * bx) / 12;
      yy += c * (ay * ay + ay * by + by * by) / 12;
      xy += c * (ax * by + 2 * ax * ay + 2 * bx * by + bx * ay) / 24;
      round += Math.hypot(bx - ax, by - ay);
      const tx = bx - outline[h], ty = by - outline[h + 1], l = Math.hypot(tx, ty) || 1;
      normal[k] = ty / l;
      normal[k + 1] = -tx / l;
    }
    return {
      outline, when, normal, tris: shatterEars(outline), x, y, area, radius,
      xx: Math.max(xx / area, 1e-7), yy: Math.max(yy / area, 1e-7), xy: xy / area, chip: Math.min(0.0062, (area / round) * 0.35), far: Math.hypot(x - hx, y - hy),
    };
  });

  /* Who touches whom: outlines were sampled at the same places, so neighbours have points in common. */
  const grid = new Map<number, number[]>();
  const slot = (x: number, y: number) => Math.floor(x / STEP + 500) * 1024 + Math.floor(y / STEP + 500);
  chunks.forEach((c, k) => { for (let i = 0; i < c.when.length; i++) { const s = slot(c.x + c.outline[i * 2], c.y + c.outline[i * 2 + 1]); const l = grid.get(s); l ? l.push(k, i) : grid.set(s, [k, i]); } });
  const shared = new Map<number, number[]>();
  chunks.forEach((c, k) => {
    for (let i = 0; i < c.when.length; i++) {
      const x = c.x + c.outline[i * 2], y = c.y + c.outline[i * 2 + 1];
      for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) {
        const l = grid.get(slot(x + a * STEP, y + b * STEP));
        if (l) for (let q = 0; q < l.length; q += 2) {
          if (l[q] <= k) continue;
          const d = chunks[l[q]], w = l[q + 1];
          if (Math.hypot(d.x + d.outline[w * 2] - x, d.y + d.outline[w * 2 + 1] - y) > STEP * 0.35) continue;
          const id = k * 2048 + l[q], list = shared.get(id);
          list ? list.push(x, y) : shared.set(id, [x, y]);
        }
      }
    }
  });
  const bonds: ShatterBond[] = [];
  shared.forEach((pts, id) => {
    const a = id >> 11, b = id & 2047;
    let far = 0;
    let p: ShatterBond['p'] = [0, 0, 0, 0];
    for (let i = 0; i < pts.length; i += 2) for (let j = i + 2; j < pts.length; j += 2) {
      const d = Math.hypot(pts[i] - pts[j], pts[i + 1] - pts[j + 1]);
      if (d > far) { far = d; p = [pts[i], pts[i + 1], pts[j], pts[j + 1]]; }
    }
    if (far < STEP * 1.2) return;
    let nx = -(p[3] - p[1]) / far, ny = (p[2] - p[0]) / far;
    if (nx * (chunks[b].x - chunks[a].x) + ny * (chunks[b].y - chunks[a].y) < 0) { nx = -nx; ny = -ny; }
    bonds.push({ a, b, p, nx, ny, length: far });
  });
  return { key: '', hit: o.hit, reach, chunks, bonds };
}

/* ========================================================================= pieces/shatter/body */

/**
 * The chunks as rigid bodies. They start in contact along every crack, so what lets go first pushes and
 * wedges the rest; angular momentum is kept as such, which is why long plates tumble the way they do.
 */
interface ShatterBodies {
  /** Position, turn (x, y, z, w), speed, angular momentum. */
  x: Float64Array;
  q: Float64Array;
  v: Float64Array;
  l: Float64Array;
  /** Angular velocity, kept for drawing between two steps. */
  w: Float64Array;
  /** 1 once it has let go of the wall. */
  free: Uint8Array;
  /** Bonds that can never touch again. */
  gone: Uint8Array;
  /** Seconds of falling time since the slab let go. */
  tau: number;
}
/** Gravity in slab units: the slab is about two metres wide, so it falls with some weight. */
const SHATTER_G = 5.4;
interface ShatterLaw {
  pattern: ShatterPattern;
  thick: number;
  /** Air between the back of the slab and the picture behind it. */
  gap: number;
  gravity: number;
  force: number;
  tall: number;
  seed: number;
  /** When each chunk lets go, in falling time. */
  release: Float64Array;
}

function shatterLaw(pattern: ShatterPattern, o: { thick: number; gap: number; gravity: number; force: number; tall: number; seed: number }): ShatterLaw {
  const release = Float64Array.from(pattern.chunks, (c, k) => {
    const up = (c.y - pattern.hit[1]) / o.tall;
    return Math.max(0, (c.far - 0.1) / 3.1) + Math.max(0, up) * 0.06 + hash(k, o.seed, 5) * 0.07 * Math.min(1, c.far * 3);
  });
  // One large plate high up hangs on for a moment longer than anybody expects.
  let last = -1, most = 0;
  pattern.chunks.forEach((c, k) => {
    const score = c.area * clamp((c.y / o.tall + 0.1) * 3) * clamp((c.far - 0.25) * 5) * clamp((o.tall / 2 - c.y) * 12, 0.2, 1);
    if (score > most) { most = score; last = k; }
  });
  if (last >= 0) release[last] += 0.17;
  return { pattern, release, ...o };
}

function shatterStart(law: ShatterLaw): ShatterBodies {
  const n = law.pattern.chunks.length;
  const s: ShatterBodies = {
    x: new Float64Array(n * 3), q: new Float64Array(n * 4), v: new Float64Array(n * 3), l: new Float64Array(n * 3), w: new Float64Array(n * 3),
    free: new Uint8Array(n), gone: new Uint8Array(law.pattern.bonds.length), tau: 0,
  };
  law.pattern.chunks.forEach((c, k) => { s.x[k * 3] = c.x; s.x[k * 3 + 1] = c.y; s.x[k * 3 + 2] = -law.thick / 2; s.q[k * 4 + 3] = 1; });
  return s;
}
const shatterClone = (s: ShatterBodies): ShatterBodies => ({
  x: s.x.slice(), q: s.q.slice(), v: s.v.slice(), l: s.l.slice(), w: s.w.slice(), free: s.free.slice(), gone: s.gone.slice(), tau: s.tau,
});

/** Turn a vector by the quaternion at q[i]. */
function shatterTurn(q: ArrayLike<number>, i: number, x: number, y: number, z: number, out: Float64Array) {
  const a = q[i], b = q[i + 1], c = q[i + 2], w = q[i + 3];
  const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x);
  out[0] = x + w * tx + b * tz - c * ty;
  out[1] = y + w * ty + c * tx - a * tz;
  out[2] = z + w * tz + a * ty - b * tx;
}

const ROOM = 512;
/* Scratch, so that nothing is allocated while stepping: inverse mass and inverse inertia in the world. */
const shatterInv = new Float64Array(ROOM);
const shatterIn = new Float64Array(ROOM * 9);
const shatterA = new Float64Array(3);
const shatterB = new Float64Array(3);
const shatterN = new Float64Array(3);

/** One push at a place on a body: changes speed, angular momentum and angular velocity together. */
function shatterPush(s: ShatterBodies, k: number, rx: number, ry: number, rz: number, jx: number, jy: number, jz: number) {
  const i = k * 3, m = shatterInv[k];
  if (!m) return;
  s.v[i] += jx * m; s.v[i + 1] += jy * m; s.v[i + 2] += jz * m;
  const tx = ry * jz - rz * jy, ty = rz * jx - rx * jz, tz = rx * jy - ry * jx;
  s.l[i] += tx; s.l[i + 1] += ty; s.l[i + 2] += tz;
  const I = shatterIn, o = k * 9;
  s.w[i] += I[o] * tx + I[o + 1] * ty + I[o + 2] * tz;
  s.w[i + 1] += I[o + 3] * tx + I[o + 4] * ty + I[o + 5] * tz;
  s.w[i + 2] += I[o + 6] * tx + I[o + 7] * ty + I[o + 8] * tz;
}
/** How easily a point moves along a direction: the denominator of every contact. */
function shatterEase(k: number, rx: number, ry: number, rz: number, nx: number, ny: number, nz: number) {
  if (!shatterInv[k]) return 0;
  const cx = ry * nz - rz * ny, cy = rz * nx - rx * nz, cz = rx * ny - ry * nx, I = shatterIn, o = k * 9;
  return shatterInv[k] + cx * (I[o] * cx + I[o + 1] * cy + I[o + 2] * cz) + cy * (I[o + 3] * cx + I[o + 4] * cy + I[o + 5] * cz) + cz * (I[o + 6] * cx + I[o + 7] * cy + I[o + 8] * cz);
}

/** Inverse inertia and angular velocity from the present turn. Mass is area: thickness cancels out. */
function shatterMass(s: ShatterBodies, law: ShatterLaw, k: number) {
  const o = k * 9, i = k * 3, I = shatterIn;
  if (!s.free[k]) { shatterInv[k] = 0; I.fill(0, o, o + 9); s.w[i] = s.w[i + 1] = s.w[i + 2] = 0; return; }
  const c = law.pattern.chunks[k], m = c.area, t = law.thick * law.thick / 12;
  shatterInv[k] = 1 / m;
  // In the chunk's own frame: about x it is y² + t²/12, about y x² + t²/12, and they are coupled.
  const a = m * (c.yy + t), b = m * (c.xx + t), d = -m * c.xy, det = a * b - d * d, zz = 1 / (m * (c.xx + c.yy));
  const ia = b / det, ib = a / det, id = -d / det;
  const q = s.q, j = k * 4, x = q[j], y = q[j + 1], z = q[j + 2], w = q[j + 3];
  const r00 = 1 - 2 * (y * y + z * z), r01 = 2 * (x * y - z * w), r02 = 2 * (x * z + y * w);
  const r10 = 2 * (x * y + z * w), r11 = 1 - 2 * (x * x + z * z), r12 = 2 * (y * z - x * w);
  const r20 = 2 * (x * z - y * w), r21 = 2 * (y * z + x * w), r22 = 1 - 2 * (x * x + y * y);
  const p0 = r00 * ia + r01 * id, p1 = r00 * id + r01 * ib, p2 = r02 * zz;
  const u0 = r10 * ia + r11 * id, u1 = r10 * id + r11 * ib, u2 = r12 * zz;
  const e0 = r20 * ia + r21 * id, e1 = r20 * id + r21 * ib, e2 = r22 * zz;
  I[o] = p0 * r00 + p1 * r01 + p2 * r02; I[o + 1] = p0 * r10 + p1 * r11 + p2 * r12; I[o + 2] = p0 * r20 + p1 * r21 + p2 * r22;
  I[o + 3] = I[o + 1]; I[o + 4] = u0 * r10 + u1 * r11 + u2 * r12; I[o + 5] = u0 * r20 + u1 * r21 + u2 * r22;
  I[o + 6] = I[o + 2]; I[o + 7] = I[o + 5]; I[o + 8] = e0 * r20 + e1 * r21 + e2 * r22;
  const l = s.l;
  s.w[i] = I[o] * l[i] + I[o + 1] * l[i + 1] + I[o + 2] * l[i + 2];
  s.w[i + 1] = I[o + 3] * l[i] + I[o + 4] * l[i + 1] + I[o + 5] * l[i + 2];
  s.w[i + 2] = I[o + 6] * l[i] + I[o + 7] * l[i + 1] + I[o + 8] * l[i + 2];
}

/** What a chunk is given when it lets go: the shock lifts the edge that is nearest to the hit. */
function shatterKick(s: ShatterBodies, law: ShatterLaw, k: number, hand: readonly [number, number]) {
  const c = law.pattern.chunks[k], rnd = stream(k * 7 + law.seed * 101);
  const dx = c.x - law.pattern.hit[0], dy = c.y - law.pattern.hit[1], d = Math.hypot(dx, dy) || 1;
  const near = Math.exp(-d * 3.4), small = clamp(0.055 / c.radius, 0.25, 1.15);
  const out = law.force * (0.1 + 1.25 * near) * (0.75 + rnd() * 0.5);
  // Splinters thicker than they are wide stay behind; what comes at the lens should be a plate.
  const front = clamp(c.radius / law.thick - 0.3, 0.3, 1) * law.force * (0.2 + 2.9 * near ** 1.2 + 0.9 * rnd() ** 3) * (0.55 + rnd() * 0.8) * (0.75 + 0.35 * small);
  const i = k * 3, m = c.area;
  s.v[i] = (dx / d) * out + hand[0] * (0.15 + near) * 0.7;
  s.v[i + 1] = (dy / d) * out * 0.8 + 0.1 * law.force * near + hand[1] * (0.15 + near) * 0.7;
  s.v[i + 2] = front;
  // The turn that opens it like a petal, and a little of its own.
  const spin = law.force * (0.8 + 2.6 * near) * small * (0.6 + rnd() * 0.9);
  // Far from the hit they mostly topple: the foot is held by its neighbours, the head comes forward.
  const topple = (1 - near) * (1.2 + 4.2 * rnd()) * (rnd() < 0.78 ? 1 : -0.7) * Math.sqrt(small);
  const wx = (-dy / d) * spin + topple + (rnd() - 0.5) * 1.6 * small, wy = (dx / d) * spin + (rnd() - 0.5) * (2.4 * small + 1.6), wz = (rnd() - 0.5) * (2.6 * small + 1);
  const t = law.thick * law.thick / 12;
  s.l[i] = m * ((c.yy + t) * wx - c.xy * wy);
  s.l[i + 1] = m * ((c.xx + t) * wy - c.xy * wx);
  s.l[i + 2] = m * (c.xx + c.yy) * wz;
}

function shatterStep(s: ShatterBodies, law: ShatterLaw, dt: number, hand: readonly [number, number]) {
  const { chunks, bonds } = law.pattern, n = chunks.length;
  const [a, b, nrm] = [shatterA, shatterB, shatterN];
  for (let k = 0; k < n; k++) {
    if (!s.free[k] && s.tau >= law.release[k]) { s.free[k] = 1; shatterKick(s, law, k, hand); }
    if (s.free[k]) s.v[k * 3 + 1] -= SHATTER_G * law.gravity * dt;
    shatterMass(s, law, k);
  }
  /* Crack faces against each other: four corners of the surface they share. */
  for (let pass = 0; pass < 2; pass++) for (let e = 0; e < bonds.length; e++) {
    if (s.gone[e]) continue;
    const bond = bonds[e], A = bond.a, B = bond.b;
    if (!s.free[A] && !s.free[B]) continue;
    shatterTurn(s.q, A * 4, bond.nx, bond.ny, 0, nrm);
    const nx = nrm[0], ny = nrm[1], nz = nrm[2], i = A * 3, j = B * 3;
    let apart = 0;
    for (let c = 0; c < 4; c++) {
      const px = bond.p[c & 1 ? 2 : 0], py = bond.p[c & 1 ? 3 : 1], pz = c & 2 ? law.thick / 2 : -law.thick / 2;
      shatterTurn(s.q, A * 4, px - chunks[A].x, py - chunks[A].y, pz, a);
      shatterTurn(s.q, B * 4, px - chunks[B].x, py - chunks[B].y, pz, b);
      const gx = s.x[j] + b[0] - s.x[i] - a[0], gy = s.x[j + 1] + b[1] - s.x[i + 1] - a[1], gz = s.x[j + 2] + b[2] - s.x[i + 2] - a[2];
      const d = gx * nx + gy * ny + gz * nz, side = Math.hypot(gx - d * nx, gy - d * ny, gz - d * nz);
      if (side > law.thick * 1.6 + bond.length * 0.25 || d > 0.08) { apart++; continue; }
      if (d > 0.0004) continue;
      const w = s.w, v = s.v;
      const vx = v[j] + w[j + 1] * b[2] - w[j + 2] * b[1] - v[i] - w[i + 1] * a[2] + w[i + 2] * a[1];
      const vy = v[j + 1] + w[j + 2] * b[0] - w[j] * b[2] - v[i + 1] - w[i + 2] * a[0] + w[i] * a[2];
      const vz = v[j + 2] + w[j] * b[1] - w[j + 1] * b[0] - v[i + 2] - w[i] * a[1] + w[i + 1] * a[0];
      const vn = vx * nx + vy * ny + vz * nz;
      const want = Math.min(0.35, -d * 12) + 0.02;
      if (vn >= want) continue;
      const give = shatterEase(A, a[0], a[1], a[2], nx, ny, nz) + shatterEase(B, b[0], b[1], b[2], nx, ny, nz);
      const jn = (want - vn) / give;
      // Rough faces drag on each other while they slide.
      const tx = vx - vn * nx, ty = vy - vn * ny, tz = vz - vn * nz, slip = Math.hypot(tx, ty, tz);
      const jt = slip > 1e-6 ? Math.min(0.4 * jn, (slip / give) * 0.5) / slip : 0;
      const Jx = jn * nx - jt * tx, Jy = jn * ny - jt * ty, Jz = jn * nz - jt * tz;
      shatterPush(s, B, b[0], b[1], b[2], Jx, Jy, Jz);
      shatterPush(s, A, a[0], a[1], a[2], -Jx, -Jy, -Jz);
    }
    if (apart === 4) s.gone[e] = 1;
  }
  for (let k = 0; k < n; k++) {
    if (!s.free[k]) continue;
    const i = k * 3, j = k * 4, c = chunks[k];
    /* The picture behind is a wall. */
    if (s.x[i + 2] - c.radius < -law.gap) {
      const m = c.when.length, by = Math.max(1, m >> 3);
      for (let p = 0; p < m; p += by) {
        shatterTurn(s.q, j, c.outline[p * 2], c.outline[p * 2 + 1], -law.thick / 2, a);
        if (s.x[i + 2] + a[2] > -law.gap) continue;
        const vz = s.v[i + 2] + s.w[i] * a[1] - s.w[i + 1] * a[0];
        if (vz < 0) shatterPush(s, k, a[0], a[1], a[2], 0, 0, (-vz * 1.35) / shatterEase(k, a[0], a[1], a[2], 0, 0, 1));
      }
      if (s.x[i + 2] < -law.gap + law.thick / 2) s.x[i + 2] = -law.gap + law.thick / 2;
    }
    s.x[i] += s.v[i] * dt; s.x[i + 1] += s.v[i + 1] * dt; s.x[i + 2] += s.v[i + 2] * dt;
    shatterSpin(s.q, j, s.w[i] * dt, s.w[i + 1] * dt, s.w[i + 2] * dt, s.q);
  }
  s.tau += dt;
}

/** Turn a quaternion further by a small rotation vector. */
function shatterSpin(q: Float64Array, j: number, x: number, y: number, z: number, out: Float64Array, o = j) {
  const angle = Math.hypot(x, y, z), f = angle > 1e-9 ? Math.sin(angle / 2) / angle : 0.5;
  const a = x * f, b = y * f, c = z * f, w = Math.cos(angle / 2);
  const [qx, qy, qz, qw] = [q[j], q[j + 1], q[j + 2], q[j + 3]];
  const X = w * qx + a * qw + b * qz - c * qy, Y = w * qy + b * qw + c * qx - a * qz, Z = w * qz + c * qw + a * qy - b * qx, W = w * qw - a * qx - b * qy - c * qz;
  const l = 1 / Math.hypot(X, Y, Z, W);
  out[o] = X * l; out[o + 1] = Y * l; out[o + 2] = Z * l; out[o + 3] = W * l;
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

/* ============================================================================== pieces/shatter */

/**
 * Shatter: the first picture is the glazed face of a slab, the second one hangs right behind it. A crack
 * starts, waits, runs; the slab stands for a breath and then lets go. Every chunk is a rigid body.
 * On the way back the chunks are drawn in along a spiral and pressed together until the seams close.
 */
const params = {
  from: media('', '前'),
  to: media('', '後'),
  wait: num(0.9, '開始前停留', { min: 0, max: 4, unit: '秒' }),
  hitX: num(0.36, '落點左右', { min: 0.02, max: 0.98, hint: '裂紋從這裡開始，放射狀跑到邊緣' }),
  hitY: num(0.4, '落點上下', { min: 0.02, max: 0.98 }),
  force: num(1, '力道', { min: 0.2, max: 2, hint: '低：原地垮下來；高：碎塊往鏡頭飛' }),
  chunks: num(110, '碎塊數量', { min: 24, max: 240, step: 1 }),
  thickness: num(0.044, '厚度', { min: 0.012, max: 0.08, step: 0.002, hint: '以畫面大小為 1' }),
  material: pick('enamel', '材質', { enamel: '釉板', glass: '玻璃' }),
  core: color('#f0240a', '斷面顏色', { hint: '只有裂開之後才看得到' }),
  slow: num(0.8, '慢動作', { min: 0, max: 1, hint: '剛鬆開時慢下來多少、停多久' }),
  gravity: num(1, '重力', { min: 0.35, max: 2, unit: 'g' }),
  dust: num(0.6, '粉塵', { min: 0, max: 1.5 }),
  light: num(-38, '主燈方向', { min: -70, max: 70, step: 1, unit: '°', hint: '負值從左邊來' }),
};
type Options = Values<typeof params>;

const GAP = 0.15;       // from the slab's face to the picture behind it
const FAR = 2.1;        // from the camera to the slab, in slab units
const TICK = 0.24;      // the first small crack, until the others run
const LET_GO = 0.72;    // … until the slab gives way
const POP = 0.21;       // the slab goes at full speed for an instant before time slows down
const MEND = 1.75;      // the way back
const CLOSE = 0.5;      // from the last chunk to a slab without a seam
const FULL = 1.4;       // every crack has run to its end
const SETTLE = 5.2;     // how long a take goes on: long enough to fall, stand and come back
const DT = 1 / 120;
const MOMENTS = 35;     // poses kept for one exposure: two for every sample's share, and the middle

/** Falling seconds until the last chunk has left the picture. */
const shatterFall = (gravity: number) => 0.48 + Math.sqrt((2 * 1.35) / (SHATTER_G * gravity));

function score(o: Options): Score {
  const hit = o.wait, bang = hit + TICK, free = hit + LET_GO;
  const floor = 0.13 + 0.87 * (1 - o.slow) ** 2, long = 0.04 + 0.11 * o.slow, ramp = 0.24;
  const go = free + POP + long;
  const clear = go + ramp + Math.max(0.1, shatterFall(o.gravity) - 0.15 - long * floor - ramp * 0.45);
  const hold = clear + 1.65, end = hold + MEND;
  return {
    tracks: {
      crack: { label: '裂紋', count: 1, keys: [
        { t: hit, v: 0, e: curves.snap }, { t: hit + 0.06, v: 0.15, e: 'linear' }, { t: bang, v: 0.17, e: [0.2, 0.5, 0.5, 1] },
        // Dead still, but for one late hairline.
        { t: bang + 0.1, v: 0.9, e: 'hold' }, { t: bang + 0.31, v: 0.9, e: curves.snap }, { t: bang + 0.36, v: FULL, e: 'hold' },
        { t: end - CLOSE, v: 1.08, e: [0.45, 0, 0.6, 1] }, { t: end - 0.03, v: -0.02 },
      ] },
      pace: { label: '時間流速', unit: '×', count: 1, keys: [
        { t: free, v: 1, e: [0.7, 0, 0.6, 0.9] }, { t: free + POP, v: floor, e: 'linear' }, { t: go, v: floor * 1.25, e: [0.6, 0, 0.75, 0.6] }, { t: go + ramp, v: 1 },
      ] },
      push: { label: '鏡頭推近', count: 1, keys: [
        { t: hit, v: 0, e: 'linear' }, { t: free, v: 0.02, e: curves.settle }, { t: go, v: 0.12, e: curves.swing }, { t: clear + 0.5, v: 0 },
      ] },
      focus: { label: '對焦', count: 1, keys: [{ t: go - 0.05, v: 0, e: curves.swing }, { t: go + 0.5, v: 1, e: 'hold' }, { t: hold, v: 1, e: curves.swing }, { t: hold + 0.7, v: 0 }] },
      mend: { label: '歸位', count: 1, keys: [{ t: hold, v: 0, e: 'linear' }, { t: end - CLOSE, v: 1 }] },
      seam: { label: '縫裡的光', count: 1, keys: [{ t: end - CLOSE, v: 0, e: curves.snap }, { t: end - CLOSE + 0.05, v: 1, e: 'linear' }, { t: end - 0.03, v: 0.8 }] },
    },
    marks: [{ t: hit, label: '受力' }, { t: bang, label: '裂開' }, { t: free, label: '鬆開' }, { t: hold, label: '吸回' }, { t: end - CLOSE, label: '合上' }],
    hold,
    end,
  };
}

/** The story so far. `s` is a place in the score: a hand can hold it still, send it on or start it again. */
interface Story {
  s: number;
  /** A hand has taken over from the script. */
  owned: boolean;
  /** The whole slab, waiting for the next hit. */
  whole: boolean;
  /** On the way back. */
  back: boolean;
  /** Seconds since the cracks ran. */
  since: number;
  hit: [number, number];
  force: number;
  /** The place the way back winds itself around. */
  eye: [number, number];
  bodies: ShatterBodies | null;
  /** 0..1: how firmly a hand is slowing the fall. */
  grip: number;
  down: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const shatterSlots = ['shape', 'face', 'more'] as const;

/** Seven rings of points per chunk: face, chip (two), break (three), back. */
function shatterSolid(p: ShatterPattern, thick: number) {
  const total = p.chunks.reduce((a, c) => a + c.when.length, 0) * 7;
  const shape = new Float32Array(total * 4), face = new Float32Array(total * 4), more = new Float32Array(total * 4);
  const index = new Uint32Array(p.chunks.reduce((a, c) => a + c.tris.length * 2 + c.when.length * 18, 0));
  // Faces first, then chips, then what only shows once the slab is open.
  const fronts = p.chunks.reduce((a, c) => a + c.tris.length, 0), sides = fronts + p.chunks.reduce((a, c) => a + c.when.length * 6, 0);
  let v = 0, i = 0, h = fronts, o = sides;
  const rough = thick * 0.34;
  // The glaze does not chip evenly: mostly a hair, here and there a real bite.
  const spall = (x: number, y: number) => 0.2 + 2.6 * Math.max(0, shatterNoise(x * 9, y * 9, 21)) ** 1.6 + 0.25 * (shatterNoise(x * 40, y * 40, 22) + 1);
  p.chunks.forEach((c, k) => {
    const n = c.when.length, base = v;
    // part, depth, set in by the chip, how far the break wanders
    [[0, 0, 1, 0], [1, 0, 1, 0], [1, 0, 0, 0], [2, 0, 0, 0], [2, 0.52, 0, 1], [2, 1, 0, 0.6], [3, 1, 0, 0.6]].forEach(([part, depth, inset, wander]) => {
      for (let j = 0; j < n; j++, v++) {
        const X = c.x + c.outline[j * 2], Y = c.y + c.outline[j * 2 + 1], w = wander * Math.min(rough, c.chip * 2.5);
        // Pushed aside by a field that depends on the place alone, so both sides of a crack still match.
        const dx = w * shatterNoise(X * 17, Y * 17, 11 + depth), dy = w * shatterNoise(X * 17, Y * 17, 12 + depth);
        shape.set([c.outline[j * 2] + dx, c.outline[j * 2 + 1] + dy, depth, k], v * 4);
        face.set([c.normal[j * 2], c.normal[j * 2 + 1], part, inset], v * 4);
        more.set([X, Y, c.when[j], c.chip * spall(X, Y)], v * 4);
      }
    });
    const band = (a: number, b: number, to: number) => {
      for (let j = 0; j < n; j++, to += 6) {
        const q = (j + 1) % n;
        index.set([base + a * n + j, base + b * n + j, base + a * n + q, base + a * n + q, base + b * n + j, base + b * n + q], to);
      }
      return to;
    };
    for (const t of c.tris) index[i++] = base + t;
    h = band(1, 2, h);
    for (let t = 0; t < c.tris.length; t += 3) { index[o++] = base + n * 6 + c.tris[t]; index[o++] = base + n * 6 + c.tris[t + 2]; index[o++] = base + n * 6 + c.tris[t + 1]; }
    o = band(4, 5, band(3, 4, o));
  });
  return { data: { shape: { size: 4, data: shape }, face: { size: 4, data: face }, more: { size: 4, data: more } }, index, fronts, sides };
}

/** Eight crooked faces: enough for something a few pixels wide. */
function shatterCrumb() {
  const p = [[1, 0.35, 0.1], [-0.8, -0.2, 0.3], [0.45, 0.8, -0.2], [-0.35, -0.9, -0.1], [-0.2, 0.3, 0.7], [0.1, -0.2, -0.75]];
  const corner: number[] = [], side: number[] = [];
  for (const [a, b, c] of [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]].map((f) => f.map((i) => p[i]))) {
    const u = [0, 1, 2].map((i) => b[i] - a[i]), w = [0, 1, 2].map((i) => c[i] - a[i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n);
    corner.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) side.push(n[0] / l, n[1] / l, n[2] / l);
  }
  return { corner: { size: 3, data: new Float32Array(corner) }, side: { size: 3, data: new Float32Array(side) } };
}

function mount(host: Host<Options>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const plain = g.program(quadVert, shatterPlainFrag);
  const plane = g.program(shatterPlaneVert, shatterPlaneFrag);
  const solid = g.program(shatterVert, shatterFrag);
  const depth = g.program(shatterVert, shatterDepthFrag);
  const cast = g.program(shatterVert, shatterCastFrag);
  const blur = g.program(quadVert, shatterBlurFrag);
  const crumb = g.program(shatterCrumbVert, shatterCrumbFrag);
  const puff = g.program(shatterDustVert, shatterDustFrag);
  const add = g.program(quadVert, shatterAddFrag);
  const film = g.program(quadVert, shatterFilmFrag);
  const smear = g.program(quadVert, shatterSmearFrag);
  const rush = g.program(shatterFlowVert, shatterFlowFrag);
  const scene = g.target(8, 8, { float: true, depth: true });
  const sum = g.target(8, 8, { float: true });
  const near = g.target(8, 8, { float: true, depth: true });
  const nears = [0, 1].map(() => g.target(8, 8, { float: true }));
  const veil = g.target(8, 8, { float: true });
  const flow = g.target(8, 8, { float: true });
  const shade = g.target(720, 720, { float: true, depth: true, linear: false });
  const casts = [0, 1].map(() => g.target(8, 8));
  const rock = g.target(256, 256);
  g.begin(rock);
  g.program(quadVert, shatterRockFrag).use();
  g.draw();
  gl.bindTexture(gl.TEXTURE_2D, rock.tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);

  const shots: Record<string, { version: number; tex: Tex }> = {};
  const shot = (key: string): Tex => {
    const p = host.plate(key);
    if (shots[key]?.version !== p.version) {
      if (shots[key]) gl.deleteTexture(shots[key].tex.tex);
      shots[key] = { version: p.version, tex: g.texture(p.canvas) };
    }
    return shots[key].tex;
  };

  let wide = 1, tall = 1;
  /** A pointer position on the slab's face. */
  const spot = (x: number, y: number): [number, number] => [(x - 0.5) * wide, (0.5 - y) * tall];

  /* Breaking the slab depends on the hit alone, so the same hit is only worked out once. */
  const patterns = new Map<string, ShatterPattern>();
  const patternOf = (hit: readonly [number, number]): ShatterPattern => {
    const { chunks, seed } = host.opts;
    const key = [hit[0].toFixed(3), hit[1].toFixed(3), wide.toFixed(3), chunks, seed].join();
    let p = patterns.get(key);
    if (!p) {
      if (patterns.size > 7) patterns.delete(patterns.keys().next().value!);
      patterns.set(key, (p = shatterPattern({ hit: [Number(hit[0].toFixed(3)), Number(hit[1].toFixed(3))], wide, tall, chunks: Math.min(chunks, 260), seed })));
      p.key = key;
    }
    return p;
  };
  const laws = new Map<string, ShatterLaw>();
  const lawOf = (s: Story): ShatterLaw => {
    const o = host.opts, p = patternOf(s.hit), key = [p.key, s.force.toFixed(3), o.thickness, o.gravity].join();
    let l = laws.get(key);
    if (!l) {
      if (laws.size > 7) laws.clear();
      laws.set(key, (l = shatterLaw(p, { thick: o.thickness, gap: GAP, gravity: o.gravity, force: s.force, tall, seed: o.seed })));
    }
    return l;
  };

  /** Is any part of the slab still in the picture? */
  const present = (s: Story): boolean => {
    const b = s.bodies;
    if (!b) return false;
    return patternOf(s.hit).chunks.some((c, k) => {
      const z = FAR - b.x[k * 3 + 2];
      return !b.free[k] || (z > 0.12 && b.x[k * 3 + 1] + c.radius > (-tall / 2) * 1.02 * (z / FAR) && Math.abs(b.x[k * 3]) - c.radius < (wide / 2) * (z / FAR));
    });
  };

  let sim: Sim<Story> | null = null;
  let simKey = '';
  const times = () => { const k = host.score.tracks; return { hit: k.crack.keys[0].t, free: k.pace.keys[0].t, hold: host.score.hold, end: host.score.end }; };

  function advance(s: Story, t: number, input: InputTrack) {
    const o = host.opts, { hit, free, hold, end } = times();
    const q = input.at(t), press = q.down && !s.down;
    const [x, y] = spot(q.x, q.y);
    if (press) { s.x = x; s.y = y; s.vx = s.vy = 0; }
    // The hand's speed, over about a twentieth of a second.
    if (q.down) { s.vx += ((x - s.x) / DT - s.vx) * 0.16; s.vy += ((y - s.y) / DT - s.vy) * 0.16; } else { s.vx *= 0.985; s.vy *= 0.985; }
    const [dx, dy] = [x - s.x, y - s.y];
    s.x = x;
    s.y = y;
    s.grip += ((q.down ? 1 : 0) - s.grip) * 0.14;

    if (press) {
      const falling = s.s >= free && !s.back && present(s);
      if (!s.owned && s.s < hit) s.whole = true;
      s.owned = true;
      if (s.whole) { s.s = hit; s.whole = false; s.hit = [x, y]; s.force = o.force; s.since = 0; }
      else if (falling) shatterBlast(s, lawOf(s), x, y, o.force);
      else if (s.s >= free && !s.back) { s.back = true; s.s = hold; s.eye = [x, y]; }
    }
    s.down = q.down;
    if (s.whole) return;
    if (s.owned && !s.back && !q.down && o.exit && t >= input.last + SETTLE - (end - hold) - 0.05 && s.s >= free) { s.back = true; s.s = hold; s.eye = s.hit; }

    let next = s.s + DT;
    if (!s.owned) {
      next = t + DT;
      if (s.s < hit && next >= hit) { s.hit = spot(o.hitX, o.hitY); s.eye = s.hit; s.force = o.force; }
      s.back = next > hold;
    } else if (s.s < free && q.down) {
      // Held down: the slab is under load. It cannot go yet, and it will go harder.
      next = Math.min(next, free - 0.002);
      s.force = Math.min(o.force * 1.9, s.force + o.force * 0.75 * DT);
    } else if (!s.back) next = Math.min(hold, s.s + DT * (s.s >= free ? 1 - 0.95 * s.grip : 1));
    if (next > hit + TICK) s.since += DT;
    if (!s.bodies && next >= free && next < hold) s.bodies = shatterStart(lawOf(s));
    if (s.bodies && !s.back && next < hold) {
      const law = lawOf(s), pace = mix(at(host.score, 'pace', next), 0.05, s.owned ? s.grip : 0);
      if (q.down && s.owned) shatterDrag(s, law, dx, dy);
      const steps = pace > 0.55 ? 2 : 1;
      for (let i = 0; i < steps; i++) shatterStep(s.bodies, law, (DT * pace) / steps, [clamp(s.vx, -4, 4), clamp(s.vy, -4, 4)]);
    }
    s.s = next;
    if (s.back && next >= end) { s.back = false; s.whole = true; s.s = 0; s.bodies = null; s.since = 0; }
  }

  /** A tap among falling chunks: they scatter from the finger. */
  function shatterBlast(s: Story, law: ShatterLaw, x: number, y: number, force: number) {
    const b = s.bodies!;
    law.pattern.chunks.forEach((c, k) => {
      if (!b.free[k]) return;
      const z = (FAR - b.x[k * 3 + 2]) / FAR, X = b.x[k * 3] / z - x, Y = b.x[k * 3 + 1] / z - y, d = Math.hypot(X, Y) || 1, f = clamp(1 - d / 0.42) ** 1.5 * force;
      b.v[k * 3] += (X / d) * 1.7 * f;
      b.v[k * 3 + 1] += (Y / d) * 1.7 * f + 0.8 * f;
      b.v[k * 3 + 2] += 0.9 * f;
      const m = c.area * c.radius * c.radius * 3 * f;
      b.l[k * 3] -= (Y / d) * m;
      b.l[k * 3 + 1] += (X / d) * m;
    });
  }
  /** Chunks under the finger go where it goes, and keep some of its speed. */
  function shatterDrag(s: Story, law: ShatterLaw, dx: number, dy: number) {
    const b = s.bodies!;
    law.pattern.chunks.forEach((c, k) => {
      if (!b.free[k]) return;
      const z = (FAR - b.x[k * 3 + 2]) / FAR, X = s.x - b.x[k * 3] / z, Y = s.y - b.x[k * 3 + 1] / z, f = clamp(1.25 - Math.hypot(X, Y) / (0.13 + c.radius)) ** 1.5;
      if (f <= 0) return;
      const g = Math.min(1, f);
      b.x[k * 3] += dx * g * z;
      b.x[k * 3 + 1] += dy * g * z;
      const [ax, ay] = [(clamp(s.vx, -5, 5) * 0.8 - b.v[k * 3]) * g * 0.12, (clamp(s.vy, -5, 5) * 0.8 - b.v[k * 3 + 1]) * g * 0.12];
      b.v[k * 3] += ax;
      b.v[k * 3 + 1] += ay;
      b.l[k * 3 + 2] += (X * ay - Y * ax) * c.area;
      b.l[k * 3] += Y * 0.012 * c.area * g;
      b.l[k * 3 + 1] -= X * 0.012 * c.area * g;
    });
  }

  const wake = (): Sim<Story> => {
    const o = host.opts, s = host.score;
    const key = JSON.stringify([wide.toFixed(4), o.hitX, o.hitY, o.force, o.chunks, o.thickness, o.gravity, o.seed, o.exit, s.hold, s.end, s.tracks.crack, s.tracks.pace]);
    if (sim && key === simKey) return sim;
    simKey = key;
    patterns.clear();
    laws.clear();
    return (sim = new Sim<Story>({
      dt: DT, every: 24, advance,
      init: () => ({ s: 0, owned: false, whole: false, back: false, since: 0, hit: spot(host.opts.hitX, host.opts.hitY), force: host.opts.force, eye: spot(host.opts.hitX, host.opts.hitY), bodies: null, grip: 0, down: false, x: 0, y: 0, vx: 0, vy: 0 }),
      clone: (a) => ({ ...a, hit: [...a.hit], eye: [...a.eye], bodies: a.bodies && shatterClone(a.bodies) }),
    }, host.input));
  };

  /* ---- what is on the card for the present pattern ---- */
  let mesh: Mesh | null = null;
  let crumbs: Mesh | null = null;
  let puffs: Mesh | null = null;
  let meshKey = '';
  let shown: ShatterPattern | null = null;
  let fronts = 0, sides = 0;
  const poses: Tex = { tex: gl.createTexture()!, width: MOMENTS * 3, height: 1 };
  let pose = new Float32Array(0);
  function upload(law: ShatterLaw) {
    const p = law.pattern, o = host.opts, key = [p.key, o.thickness, law.force].join('|');
    if (key === meshKey) return;
    meshKey = key;
    shown = p;
    for (const m of [mesh, crumbs, puffs]) m?.dispose();
    const made = shatterSolid(p, o.thickness);
    mesh = g.mesh(made.data, shatterSlots, made.index);
    fronts = made.fronts;
    sides = made.sides;
    if (poses.height !== p.chunks.length) {
      poses.height = p.chunks.length;
      pose = new Float32Array(12 * MOMENTS * poses.height);
      gl.bindTexture(gl.TEXTURE_2D, poses.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, poses.width, poses.height, 0, gl.RGBA, gl.FLOAT, null);
      for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.NEAREST);
    }
    // Crumbs and dust come out of the cracks themselves, most of them near the hit.
    const rnd = stream(o.seed * 13 + 5);
    const pickSpot = () => {
      for (let i = 0; ; i++) {
        const k = Math.floor(rnd() * p.chunks.length), c = p.chunks[k];
        if (i < 12 && rnd() > 0.12 + Math.exp(-c.far * 4.5)) continue;
        const j = Math.floor(rnd() * c.when.length);
        return { k, x: c.x + c.outline[j * 2], y: c.y + c.outline[j * 2 + 1] };
      }
    };
    const n = Math.round(260 + o.chunks * 3.2), from = new Float32Array(n * 4), way = new Float32Array(n * 4), look = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const early = i < n * 0.13, s = pickSpot(), e = early ? 0.03 * rnd() : 0;
      const [x, y] = early ? [p.hit[0] + (s.x - p.hit[0]) * e * 8, p.hit[1] + (s.y - p.hit[1]) * e * 8] : [s.x, s.y];
      const d = Math.hypot(x - p.hit[0], y - p.hit[1]) || 1, a = rnd() * 6.283, near = Math.exp(-d * 3), k = law.force * (0.25 + 1.7 * near) * (0.3 + rnd());
      from.set([x, y, -rnd() * o.thickness, 0.0016 + 0.011 * rnd() ** 5 * (early ? 0.6 : 1)], i * 4);
      way.set([Math.cos(a) * k * 0.5 + ((x - p.hit[0]) / d) * k * 0.9, Math.sin(a) * k * 0.5 + ((y - p.hit[1]) / d) * k * 0.7 + 0.25 * k, k * (0.5 + rnd() * 1.1), early ? -1 - rnd() * 0.035 : law.release[s.k] + rnd() ** 3 * 0.25], i * 4);
      look.set([rnd() * 6.283, rnd() * 6.283, (rnd() - 0.5) * 22, rnd()], i * 4);
    }
    crumbs = g.mesh({ ...shatterCrumb(), from: { size: 4, data: from, instanced: true }, way: { size: 4, data: way, instanced: true }, look: { size: 4, data: look, instanced: true } }, ['corner', 'side', 'from', 'way', 'look']);
    const m = 60, f = new Float32Array(m * 4), w = new Float32Array(m * 4), l = new Float32Array(m * 4);
    for (let i = 0; i < m; i++) {
      const early = i < 12, s = pickSpot(), [x, y] = early ? p.hit : [s.x, s.y], a = rnd() * 6.283, k = law.force * (early ? 0.5 : 0.3 + rnd() * 0.7), out = Math.atan2(y - p.hit[1], x - p.hit[0]) + (a - 3.14) * (early ? 1 : 0.28);
      f.set([x, y, early ? 0.01 : -0.02, early ? 0.012 + rnd() * 0.012 : 0.02 + rnd() * 0.035], i * 4);
      w.set([Math.cos(out) * k, Math.sin(out) * k * 0.9, k * (0.3 + rnd() * 0.5), early ? -1 - rnd() * 0.03 : law.release[s.k] + rnd() * 0.06], i * 4);
      l.set([rnd() * 6.283, (early ? 0.5 : 0.75) * (0.75 + rnd() * 0.6), rnd(), rnd()], i * 4);
    }
    puffs = g.mesh({ corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) }, from: { size: 4, data: f, instanced: true }, way: { size: 4, data: w, instanced: true }, look: { size: 4, data: l, instanced: true } }, ['corner', 'from', 'way', 'look']);
  }

  /* ---- the way back: who is due when ---- */
  let order: Float64Array = new Float64Array(0);
  let orderKey = '';
  const orderOf = (s: Story, p: ShatterPattern) => {
    const key = p.key + s.eye;
    if (key === orderKey) return order;
    orderKey = key;
    // Rings from the outside in, each one gone around: a spiral that ends under the eye.
    const rank = p.chunks.map((c, k) => {
      const dx = c.x - s.eye[0], dy = c.y - s.eye[1], turn = Math.atan2(dy, dx) / 6.2832 + 0.5;
      return { k, v: Math.hypot(dx, dy) / 0.17 + turn };
    }).sort((a, b) => b.v - a.v);
    order = new Float64Array(rank.length);
    rank.forEach((r, i) => { const u = (i + 1) / rank.length; order[r.k] = i === rank.length - 1 ? 1 : 0.28 + 0.62 * (1 - (1 - u) ** 1.35); });
    return order;
  };

  const turned = new Float64Array(4);
  /** Where every chunk is `lead` falling seconds after the simulated moment, or at one moment of the way back. Written to one slot of the exposure. */
  function place(s: Story, law: ShatterLaw, S: number, lead: number, eyeZ: number, aperture: number, slot: number) {
    const p = law.pattern, n = p.chunks.length, b = s.bodies, due = s.back ? orderOf(s, p) : null, thick = law.thick;
    const crack = at(host.score, 'crack', S), m = s.back ? at(host.score, 'mend', S) : 0;
    for (let k = 0; k < n; k++) {
      const c = p.chunks[k], i = (k * MOMENTS + slot) * 12;
      let show = 0, open = 0, glow = 0;
      let x = c.x, y = c.y, z = -thick / 2;
      let j = 0, quat: Float64Array = turned;
      turned[0] = turned[1] = turned[2] = 0;
      turned[3] = 1;
      if (due) {
        // Drawn in: slow to leave, fastest at the moment it hits its place.
        const span = 0.34, u = clamp((m - due[k] + span) / span), left = 1 - u ** 2.4, late = (m - due[k]) * (MEND - CLOSE);
        if (u <= 0) show = -1;
        if (left > 0) {
          const dx = c.x - s.eye[0], dy = c.y - s.eye[1], d = Math.hypot(dx, dy) || 1;
          const far = d + left * (1.25 + 0.5 * hash(k, 3)), a = Math.atan2(dy, dx) - left * (1.5 + 0.7 * hash(k, 4));
          x = s.eye[0] + Math.cos(a) * far;
          y = s.eye[1] + Math.sin(a) * far;
          z += left ** 0.8 * (0.35 + 0.55 * hash(k, 5));
          const w = left * (1.6 + 2.2 * hash(k, 6)), e = hash(k, 7) * 6.283;
          shatterSpin(turned, 0, Math.cos(e) * w, Math.sin(e) * w, -left * 1.2, turned);
          open = smooth(0, 0.05, left);
        } else {
          z -= 0.012 * Math.exp(-late * 34) * Math.cos(late * 60) * smooth(0, 0.004, late);
          glow = Math.exp(-late * 9) * 0.85 * smooth(0, 0.01, late);
        }
      } else if (b && S >= times().free) {
        x = b.x[k * 3]; y = b.x[k * 3 + 1]; z = b.x[k * 3 + 2];
        quat = b.q; j = k * 4;
        if (b.free[k]) {
          // What was right under the hit is powder now.
          if (c.far < 0.02) show = -1;
          x += b.v[k * 3] * lead; y += b.v[k * 3 + 1] * lead; z += b.v[k * 3 + 2] * lead;
          shatterSpin(b.q, j, b.w[k * 3] * lead, b.w[k * 3 + 1] * lead, b.w[k * 3 + 2] * lead, turned);
          quat = turned; j = 0;
        }
        open = smooth(0.0, 0.06, Math.hypot(x - c.x, y - c.y, z + thick / 2) + (Math.abs(quat[j]) + Math.abs(quat[j + 1])) * c.radius);
        if (y + c.radius < (-tall / 2 - 0.25) * Math.max(0.1, (eyeZ - z) / FAR)) show = -1;
      }
      if (z - c.radius > eyeZ - 0.1) show = -1;
      // Radius of the blur, in slab units on the film.
      if (show === 0) {
        const soft = (aperture * z * FAR) / Math.max(0.08, eyeZ - z);
        show = soft > 0.045 ? 2 : soft > 0.011 ? 1 : 0;
      }
      const passed = smooth(0, 0.09, crack - c.when[0] - 0.03);
      pose[i] = x; pose[i + 1] = y; pose[i + 2] = z; pose[i + 3] = show;
      for (let e = 0; e < 4; e++) pose[i + 4 + e] = quat[j + e];
      // Cracked plates no longer lie in one plane; each throws the room back a little differently.
      pose[i + 8] = passed * (1 - open) * (hash(k, 8) * 0.13 - 0.095) * (0.5 + Math.exp(-c.far * 3));
      pose[i + 9] = open; pose[i + 10] = glow; pose[i + 11] = 0;
    }
  }
  const send = () => {
    gl.bindTexture(gl.TEXTURE_2D, poses.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, poses.width, poses.height, gl.RGBA, gl.FLOAT, pose);
  };
  /** How far the quickest chunk travels between two slots, in slab units on the film. */
  const travel = (from: number, to: number, eyeZ: number) => {
    let most = 0;
    for (let k = 0; k < poses.height; k++) {
      const a = (k * MOMENTS + from) * 12, b = (k * MOMENTS + to) * 12;
      if (pose[a + 3] < 0) continue;
      const z = Math.max(0.3, eyeZ - pose[a + 2]);
      const dot = pose[a + 4] * pose[b + 4] + pose[a + 5] * pose[b + 5] + pose[a + 6] * pose[b + 6] + pose[a + 7] * pose[b + 7];
      const turn = 2 * Math.acos(Math.min(1, Math.abs(dot))) * shown!.chunks[k].radius;
      most = Math.max(most, (Math.hypot(pose[a] - pose[b], pose[a + 1] - pose[b + 1]) + Math.abs(pose[a + 2] - pose[b + 2]) * 0.3 + turn) * (FAR / z));
    }
    return most;
  };
  /** The part of the half-size picture that one layer of near chunks can touch while the shutter is open. */
  const boundsOf = (layer: number, samples: number, eyeZ: number, W: number, H: number): number[] | null => {
    const box = [1, 1, -1, -1], { chunks } = shown!;
    for (let k = 0; k < poses.height; k++) for (let m = 1; m <= samples + 1; m++) {
      const i = (k * MOMENTS + m) * 12;
      if (pose[i + 3] !== layer) continue;
      const z = Math.max(0.09, eyeZ - pose[i + 2]), near = Math.max(0.09, z - chunks[k].radius), R = chunks[k].radius + 0.05;
      for (const d of [z, near]) {
        const x = pose[i] * FAR * 2 / wide / d, y = pose[i + 1] * FAR * 2 / tall / d, rx = (R * FAR * 2) / wide / d, ry = (R * FAR * 2) / tall / d;
        box[0] = Math.min(box[0], x - rx); box[1] = Math.min(box[1], y - ry); box[2] = Math.max(box[2], x + rx); box[3] = Math.max(box[3], y + ry);
      }
    }
    const [x0, y0] = [Math.floor((clamp(box[0], -1, 1) * 0.5 + 0.5) * (W >> 1)), Math.floor((clamp(box[1], -1, 1) * 0.5 + 0.5) * (H >> 1))];
    const w = Math.ceil((clamp(box[2], -1, 1) * 0.5 + 0.5) * (W >> 1)) + 1 - x0, h = Math.ceil((clamp(box[3], -1, 1) * 0.5 + 0.5) * (H >> 1)) + 1 - y0;
    return w > 1 && h > 1 ? [x0, y0, w, h] : null;
  };
  /** Thin as they are, the faces alone cast the right shadow. */
  const paintFaces = () => {
    gl.bindVertexArray(mesh!.vao);
    gl.drawElements(gl.TRIANGLES, fronts, gl.UNSIGNED_INT, 0);
    gl.bindVertexArray(null);
  };
  /** Faces first, from both sides: a splinter's outline may cross itself. The rest shows its outside only. */
  const paintSolid = (flat: boolean) => {
    gl.bindVertexArray(mesh!.vao);
    gl.drawElements(gl.TRIANGLES, sides, gl.UNSIGNED_INT, 0);
    if (!flat) {
      gl.enable(gl.CULL_FACE);
      gl.drawElements(gl.TRIANGLES, mesh!.count - sides, gl.UNSIGNED_INT, sides * 4);
      gl.disable(gl.CULL_FACE);
    }
    gl.bindVertexArray(null);
  };

  const kick = (t: number, size: number, rate: number) => (t > 0 ? size * Math.exp(-t * 13) * Math.sin(t * rate) : 0);

  return {
    layout(changed) {
      host.plate('from'); // asked for at once, so that both have arrived before the first crack
      host.plate('to');
      const m = Math.sqrt(host.width * host.height);
      wide = host.width / m;
      tall = host.height / m;
      if (changed.has('size')) sim = null;
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    draw({ clock, still, quality }) {
      const { opts: o, score: sc } = host;
      const { hit, free, hold } = times();
      const a = shot('from'), b = shot('to');
      const s = wake().at(clock);
      const ahead = clock - Math.floor(clock / DT + 1e-6) * DT;
      const only = (tex: Tex) => { gl.disable(gl.DEPTH_TEST); g.blend('off'); g.begin(null); plain.use({ picture: tex }); g.draw(); };
      const S = s.whole ? 0 : s.owned && !s.back ? s.s : s.s + ahead;
      if (s.whole || S <= hit || (S >= sc.end - 1e-4 && s.back)) return only(a);
      if (!s.back && S >= hold - 1e-4) return only(b);
      const pushed = at(sc, 'push', S), focused = at(sc, 'focus', S);
      const falling = S >= free && !s.back;
      if (falling && s.bodies && s.bodies.tau > 0.7 && pushed < 1e-5 && focused > 0.99999 && !present(s) && s.bodies.tau > 1.3) return only(b);

      const law = lawOf(s);
      upload(law);
      const W = g.canvas.width, H = g.canvas.height;
      const eye = [
        kick(S - hit - TICK, 0.0035, 70) + (falling ? kick(s.bodies?.tau ?? 0, 0.004, 55) : 0),
        kick(S - hit - TICK, 0.003, 83) + (s.back ? kick(S - sc.tracks.mend.keys[1].t, 0.003, 80) : 0), FAR - pushed,
      ];
      const focus = -GAP * focused, aperture = 0.023;
      const half = [wide / 2, tall / 2];
      const lamp = (o.light * Math.PI) / 180;
      const L = [Math.sin(lamp) * 0.95, 0.56, 0.72], Ll = Math.hypot(...L);
      const toLight = L.map((v) => v / Ll);
      const lightU = [toLight[2], 0, -toLight[0]].map((v) => v / Math.hypot(toLight[0], toLight[2]));
      const lightV = [toLight[1] * lightU[2], toLight[2] * lightU[0] - toLight[0] * lightU[2], -toLight[1] * lightU[0]];
      const wall = [half[0] * 1.12, half[1] * 1.12, GAP, 0];
      const core = linear(o.core).slice(0, 3);
      const light = { rock, shade, toLight, lightU, lightV, core, glass: o.material === 'glass' ? 1 : 0, loose: S >= free ? 1 : 0 };
      const hair = (still ? 0.85 : 1.15) / Math.min(W / wide, 900);
      const rate = falling ? mix(at(sc, 'pace', S), 0.05, s.owned ? s.grip : 0) : 0;
      const tau = s.bodies?.tau ?? 0;
      const moment = (d: number) => (falling ? (ahead + d) * rate : 0);

      /* Shadows first, from the middle of the exposure. */
      gl.disable(gl.BLEND);
      const shared = { poses, thick: o.thickness, hair, toLight, lightU, lightV, wall, eye, lens: [FAR / half[0], FAR / half[1], 0, 0], focus, jitter: [0, 0], slot: [0, 0] };
      const allBack = s.back && S >= sc.tracks.mend.keys[1].t + 0.12;
      const loose = S >= free;
      const open = still ? 1 / 60 : 1 / 110; // a screen shows more pictures a second than film
      const put = (d: number, slot: number) => place(s, law, s.back ? S + d : S, moment(d), eye[2], aperture, slot);
      put(0, 0);
      put(-open / 2, 1);
      put(open / 2, 2);
      const blurred = loose ? travel(1, 2, eye[2]) * (W / wide) : 0;
      const samples = !loose ? (still ? 6 : 3) : still ? Math.round(clamp(blurred / 2, 7, MOMENTS - 3)) : Math.round(mix(3, clamp(blurred / 9, 3, 4), quality));
      for (let i = 0; i <= samples; i++) put((i / samples - 0.5) * open, i + 1);
      send();
      const flat = !loose || allBack; // nothing has moved: only faces and chips are in sight
      gl.cullFace(gl.BACK);
      if (loose) {
        const fine = still ? 720 : 420;
        g.resize(shade, fine, fine);
        gl.enable(gl.DEPTH_TEST);
        g.begin(shade, [-9, 0, 0, 1]);
        depth.use({ ...shared, pass: 1, only: [0, 9] });
        paintFaces();
        gl.disable(gl.DEPTH_TEST);
      }
      const cw = Math.round((still ? 230 : 150) * wide), ch = Math.round((still ? 230 : 150) * tall);
      casts.forEach((t) => g.resize(t, cw, ch));
      if (loose) {
        g.begin(casts[0]);
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.MAX);
        gl.blendFunc(gl.ONE, gl.ONE);
        cast.use({ ...shared, pass: 2, only: [0, 9] });
        paintFaces();
        gl.blendEquation(gl.FUNC_ADD);
        gl.disable(gl.BLEND);
        for (const [from, to, dir] of [[0, 1, [0.5 / wall[0], 0]], [1, 0, [0, 0.5 / wall[1]]]] as const) {
          gl.bindTexture(gl.TEXTURE_2D, casts[from].tex);
          gl.generateMipmap(gl.TEXTURE_2D);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          g.begin(casts[to]);
          blur.use({ src: casts[from], dir });
          g.draw();
        }
      }

      const nw = Math.max(4, W >> 1), nh = Math.max(4, H >> 1);
      g.resize(scene, W, H);
      g.resize(sum, W, H);
      g.resize(near, nw, nh);
      nears.forEach((t) => g.resize(t, nw, nh));
      g.begin(sum);
      const boxes = [1, 2].map((n) => boundsOf(n, samples, eye[2], W, H));
      const fall = SHATTER_G * o.gravity;
      for (let i = 0; i < samples; i++) {
        const d = ((i + 0.5) / samples - 0.5) * open, slot = [i + 1, loose ? i + 2 : i + 1];
        const r = Math.sqrt(((i * 5) % samples + 0.5) / samples) * aperture, turn = i * 2.399963;
        const jx = (((i * 0.754877 + 0.5) % 1) - 0.5) * 2 / W, jy = (((i * 0.56984 + 0.5) % 1) - 0.5) * 2 / H;
        const view = { eye, lens: [FAR / half[0], FAR / half[1], Math.cos(turn) * r, Math.sin(turn) * r], focus, jitter: [jx, jy] };
        const frame = [wide, tall, -jx * half[0], -jy * half[1]];
        gl.enable(gl.DEPTH_TEST);
        g.begin(scene, [0, 0, 0, 1]);
        const paint = { ...shared, ...light, ...view, slot, spin: i * 2.4 + 0.6, pass: 0, picture: a, frame, crack: at(sc, 'crack', S), glowAt: at(sc, 'seam', S) * (s.back ? 1.2 : 0) };
        solid.use({ ...paint, only: [0, 1] });
        paintSolid(flat);
        // Behind them: the wall, or before anything has moved the slab itself, so that no seam shows early.
        const k = flat ? 1 : (FAR + GAP) / FAR;
        plane.use({ ...view, plane: [half[0] * k, half[1] * k, flat ? -0.0006 : -GAP, 1.05], picture: flat ? a : b, fallen: casts[0], frame, wall, dark: flat ? 0 : 1 });
        gl.bindVertexArray(null);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        g.blend('over');
        crumb.use({ ...light, ...view, lens: shared.lens, iris: aperture, spin: i * 2.4, clocks: s.back ? [-1, -1] : [falling ? tau + moment(d) : -1, s.since > 0 ? s.since + d : -1], fall, early: open / samples, shut: (open / samples) * (s.back ? 1 / (MEND - CLOSE) : rate), drawIn: s.back ? at(sc, 'mend', S + d) : -1 });
        g.draw(crumbs!);
        g.blend('off');
        gl.disable(gl.DEPTH_TEST);
        g.blend('add');
        g.begin(sum, null);
        add.use({ src: scene, weight: 1 / samples });
        g.draw();
        boxes.forEach((box, n) => {
          if (!box) return;
          if (!i) g.begin(nears[n]);
          gl.enable(gl.SCISSOR_TEST);
          gl.scissor(box[0], box[1], box[2], box[3]);
          g.blend('off');
          gl.enable(gl.DEPTH_TEST);
          g.begin(near);
          solid.use({ ...paint, only: [n + 1, n + 2] });
          paintSolid(false);
          gl.disable(gl.DEPTH_TEST);
          g.blend('add');
          g.begin(nears[n], null);
          add.use({ src: near, weight: 1 / samples });
          g.draw();
          gl.disable(gl.SCISSOR_TEST);
        });
        g.blend('off');
      }
      const dusty = o.dust > 0.01 && !s.back && s.since > 0 && tau < 1.6;
      if (dusty) {
        g.resize(veil, Math.max(4, W >> (still ? 1 : 2)), Math.max(4, H >> (still ? 1 : 2)));
        g.begin(veil);
        g.blend('over');
        puff.use({ eye, lens: [FAR / half[0], FAR / half[1], 0, 0], focus, jitter: [0, 0], clocks: [falling ? tau + moment(0) : -1, s.since], fall, rock, core, toLight, amount: o.dust });
        g.draw(puffs!, gl.TRIANGLE_STRIP);
        g.blend('off');
      }
      // What passes the lens comes last. The gaps between its few samples are closed by one more blur.
      gl.enable(gl.SCISSOR_TEST);
      boxes.forEach((box, n) => {
        if (!box) return;
        const r = (n ? 0.062 : 0.02) / Math.sqrt(samples);
        gl.scissor(box[0] * 2, box[1] * 2, box[2] * 2, box[3] * 2);
        g.begin(sum, null);
        g.blend('over');
        smear.use({ src: nears[n], round: [r / wide, r / tall] });
        g.draw();
      });
      g.blend('off');
      gl.disable(gl.SCISSOR_TEST);
      const moving = loose && (blurred / samples > 0.7 || focused > 0);
      if (moving) {
        g.resize(flow, Math.round(120 * wide), Math.round(120 * tall));
        g.begin(flow);
        g.blend('add');
        const stamps = still ? 5 : 2;
        for (let j = 0; j < stamps; j++) {
          rush.use({ iris: aperture, poses, thick: o.thickness, eye, lens: shared.lens, focus, jitter: [0, 0], slots: [1, samples + 1, 1 + Math.round((j / (stamps - 1)) * samples)] });
          if (still) g.draw(mesh!); else paintFaces();
        }
        g.blend('off');
        gl.bindTexture(gl.TEXTURE_2D, flow.tex);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      }
      g.begin(null);
      film.use({ sharp: sum, dust: veil, veil: dusty ? 1 : 0, flow, round: [(FAR / half[0]) * 2.2 / Math.sqrt(samples), (FAR / half[1]) * 2.2 / Math.sqrt(samples)], gap: moving ? [still ? Math.min(0.4, 7 / samples) : 1.5 / samples, still ? 12 : 5] : [0, 0] });
      g.draw();
    },
    dispose() { gl.deleteTexture(poses.tex); g.dispose(); },
  };
}

const shatter = define({
  id: 'shatter',
  params,
  score,
  mount,
  media: mediaKit,
  poster: 0.465,
  ratio: 0.625,
  least: () => 0.7, // the cracks are hairlines
  interactive: 'press',
  settle: SETTLE,
  say: () => '',
});

export type ShatterOptions = NonNullable<Parameters<typeof shatter>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { shatter };
