/**
 * 瓷影  Litho
 * 照片只存在瓷片的厚薄裡：正面是一片白色起伏，燈移到背後才透出影像。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { litho } from './litho';
 *   const piece = litho('#stage', { picture: './photo.jpg' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 litho.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={litho} style={{ height: 480 }} />，選項寫成屬性。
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
 * 軌道　sun 側光、heat 燈絲、stow 收燈、x 燈左右、y 燈高低、back 燈的距離、camera 鏡頭
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 瓷的厚度由明暗取對數算出，光穿過去再照同一條規則減弱，所以正面的起伏和背後的影像是同一個模型。
 * · 反差大、主體清楚的照片最好看；整片很暗的圖正面會幾乎全平。圖上的字也會變成浮雕，從正面就讀得到。
 * · 圓盤取圖片正中央的正方形；方板保留整張圖，比例跟著畫面走。
 * · 拖曳就是拿著燈：靠近時只照亮一小塊，放手後燈退開、整片亮起。影片也能當圖片用，每格重算一次厚薄，比較吃效能。
 *
 * 選項
 *   picture      ''                    網址、<img>、<canvas>、<video>  圖片：明暗會換算成瓷的厚薄，彩色圖以亮度計
 *   shape        'plate'               plate | disc              瓷片形狀
 *   pieces       1                     1–12                      裂成幾片：1 = 完整；5 片以上會缺一塊，直接看見燈
 *   depth        0.5                   0–1                       浮雕深度：只影響正面的起伏和影子，透光的明暗不變
 *   soft         0.24                  0–1                       透光擴散：光在瓷裡往旁邊散開多少；高 = 糯、低 = 銳利
 *   grain        0.5                   0–1                       素坯粗細：沒上釉的表面有多粗
 *   side         -68                   -180–180 °                側光方向：0 = 從上方來，負值從左邊來
 *   rake         12                    5–35 °                    側光高度：越低，影子越長、起伏越明顯
 *   kelvin       3150                  2000–4500 K               燈絲溫度：低 = 偏橘，3400 = 中性白
 *   spot         0.3                   0.15–1                    光圈大小：尋找時燈離瓷片多近；越小，一次只看見一小塊
 *   hunt         2.1                   0.6–5 秒                  尋找多久：燈在背後摸索的時間，之後才整片亮起
 *   turn         17                    -35–35 °                  擺放角度：0 = 正對鏡頭
 *   cord         '#f0240a'             顏色                      電線與燈座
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

/* =========================================================================== pieces/litho/lamp */

/** Everything that moves, whether the score or a hand moves it. World units; the plate stands in z = 0. */
interface LithoPose {
  x: number; y: number;
  /** How far behind the plate the filament is. */
  z: number;
  /** 0 = cold, 1 = burning at its full temperature. */
  heat: number;
  /** Slope the key light stands at, and whether it is on. */
  sun: number;
  /** How the cord hangs. */
  tilt: number;
  /** -1..1, the camera's walk around the plate. */
  orbit: number;
}

const LITHO_DT = 1 / 240;
interface LithoHand extends LithoPose {
  /** 0 = the score still has the lamp, 1 = a hand has it, 2 = let go. */
  mode: number;
  vx: number; vy: number; vz: number; vt: number;
  since: number;
}
interface LithoReach {
  hw: number; hh: number;
  /** No lower than this: there is a table. */
  low: number;
  /** Distances behind the plate while searching, and where the whole plate lights up. */
  near: number; far: number;
  /** World point behind a point of the stage, at distance z. */
  aim(x: number, y: number, z: number): [number, number];
  pose(t: number, out: LithoPose): LithoPose;
  home: [number, number, number];
  /** The front light comes back at the end. */
  exit: boolean;
  sun: number;
}
const lithoHand = (): LithoHand => ({ x: 0, y: 0, z: 1, heat: 0, sun: 0, tilt: 0, orbit: 0, mode: 0, vx: 0, vy: 0, vz: 0, vt: 0, since: 0 });

/** Seconds after letting go: the lamp is drawn back, the plate stands lit, the front light returns. */
const LITHO_LET = { pull: 0.28, stand: 2.7, over: 4.3 };

/** One step of a lamp on a cord. The finger pulls it like a weight on a rubber band, never like a cursor. */
function lithoHandle(s: LithoHand, t: number, input: InputTrack, r: LithoReach) {
  const dt = LITHO_DT, touch = input.at(t + dt);
  if (s.mode === 0) {
    if (!touch.down) return;
    r.pose(t, s);
    const p = r.pose(Math.max(0, t - 0.02), { ...s }), x = s.x, y = s.y, z = s.z;
    s.vx = (x - p.x) / 0.02; s.vy = (y - p.y) / 0.02; s.vz = (z - p.z) / 0.02; s.vt = 0;
    r.pose(t, s);
    s.mode = 1;
    s.since = 0;
  }
  if (touch.down && s.mode !== 1) { s.mode = 1; s.since = 0; }
  if (!touch.down && s.mode === 1) { s.mode = 2; s.since = 0; }
  s.since += dt;

  let wx: number, wy: number, wz: number, stiff: number, damp: number, heat = 1, sun = 0;
  if (s.mode === 1) {
    [wx, wy] = r.aim(touch.x, touch.y, s.z);
    wy = Math.max(r.low, wy);
    // It comes close at once, and backs off a little while it is held still: the pool of light widens.
    wz = r.near * (1 + 0.5 * smooth(1, 4, s.since));
    stiff = 420; damp = 32;
  } else {
    const back = smooth(LITHO_LET.pull, LITHO_LET.pull + 0.1, s.since);
    const leave = r.exit ? smooth(LITHO_LET.stand, LITHO_LET.stand + 0.45, s.since) : 0;
    [wx, wy, wz] = [0, 0.04 * r.hh, r.near + (r.far - r.near) * back];
    wx += (r.home[0] - wx) * leave; wy += (r.home[1] - wy) * leave; wz += (r.home[2] - wz) * leave;
    // Free for a moment: it carries the speed of the hand.
    stiff = 6 + 64 * back; damp = 1.6 + 12 * back;
    heat = r.exit ? 1 - 0.86 * smooth(LITHO_LET.stand, LITHO_LET.stand + 0.8, s.since) : 1;
    sun = r.exit ? r.sun * smooth(LITHO_LET.stand + 0.25, LITHO_LET.over - 0.1, s.since) : 0;
  }
  const ax = stiff * (wx - s.x) - damp * s.vx, ay = stiff * (wy - s.y) - damp * s.vy;
  s.vx += ax * dt; s.vy += ay * dt;
  s.vz += (170 * (wz - s.z) - 22 * s.vz) * dt;
  s.x += s.vx * dt; s.y += s.vy * dt;
  if (s.y < r.low) { s.y = r.low; s.vy = Math.abs(s.vy) * 0.2; }
  s.z = Math.max(r.near * 0.7, s.z + s.vz * dt);
  // The cord leans against what pulls the lamp, and swings out.
  s.vt += (-60 * (s.tilt - clamp(-ax * 0.004, -0.35, 0.35)) - 5 * s.vt) * dt;
  s.tilt += s.vt * dt;
  s.heat += (heat - s.heat) * (1 - Math.exp(-dt / (heat > s.heat ? 0.07 : 0.16)));
  s.sun += (sun - s.sun) * (1 - Math.exp(-dt / 0.12));
  s.orbit += (0 - s.orbit) * (1 - Math.exp(-dt / 0.9));
}

/** What a glowing wire of this temperature gives off at three wavelengths, seen by a camera balanced for `white` kelvin. */
function lithoGlow(kelvin: number, white: number): [number, number, number] {
  const at = (um: number, k: number) => 1 / (Math.exp(14388 / (um * k)) - 1);
  const c = [0.612, 0.549, 0.465].map((um) => at(um, kelvin) / at(um, white));
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return [c[0] / l, c[1] / l, c[2] / l];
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

/* ======================================================================== pieces/litho/shaders */

const lithoHead = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

/** Steps of every search and every sum below. */
const LITHO_LOOKS = 16;

/**
 * Thickness from tone. Light that crosses a slab of thickness T is weakened by exp(-mu T), so the slab that
 * lets through exactly the tone L is ln(1/L) / mu thick. Dark is thick, thick stands out: a negative landscape.
 */
const lithoThickFrag = `${lithoHead}
in vec2 uv; uniform sampler2D picture; uniform vec2 crop, texel; uniform float floorTone, lod, gain; out vec4 o;
void main() {
  vec2 p = 0.5 + (uv - 0.5) * crop;
  p.y = 1.0 - p.y;
  float sum = 0.0;
  // A cutter has a width: a small bell takes the pixel steps off.
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 c = textureLod(picture, p + vec2(float(i), float(j)) * texel, lod).rgb;
    float w = (i == 0 ? 2.0 : 1.0) * (j == 0 ? 2.0 : 1.0);
    sum += w * log(floorTone + (1.0 - floorTone) * clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)) * gain, 0.0, 1.0));
  }
  float t = clamp(sum / 16.0 / log(floorTone), 0.0, 1.0);
  o = vec4(t, exp(t * log(floorTone)), t, 1.0);
}`;

const lithoBlurFrag = `${lithoHead}
in vec2 uv; uniform sampler2D src; uniform vec2 dir; out vec4 o;
void main() {
  vec4 s = vec4(0.0);
  float n = 0.0;
  for (int i = -8; i <= 8; i++) {
    float x = float(i) / 3.4;
    float w = exp(-0.5 * x * x);
    s += w * textureLod(src, uv + dir * float(i), 0.0);
    n += w;
  }
  o = s / n;
}`;

/** Sanding: takes the noise of the photograph off the clay and leaves its edges. Runs across, then up. */
const lithoSandFrag = `${lithoHead}
in vec2 uv; uniform sampler2D src; uniform vec2 dir; out vec4 o;
void main() {
  vec4 c = textureLod(src, uv, 0.0), s = c;
  float n = 1.0;
  for (int i = 1; i <= 5; i++) for (int k = -1; k <= 1; k += 2) {
    vec4 q = textureLod(src, uv + dir * float(i * k), 0.0);
    float a = (q.r - c.r) * 13.0;
    float w = exp(-0.07 * float(i * i) - a * a);
    s += q * w;
    n += w;
  }
  o = s / n;
}`;

/** How high the lamp has to stand before it reaches a point: the steepest slope to anything between the two. */
const lithoHorizonFrag = `${lithoHead}
in vec2 uv; uniform sampler2D thick; uniform vec2 toward, size; uniform float relief, texels; out vec4 o;
void main() {
  float here = textureLod(thick, uv, 0.0).r, best = 0.0, d = 0.012;
  for (int i = 0; i < 30; i++) {
    vec2 q = uv + toward * d / size * 0.5;
    if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) break;
    best = max(best, (textureLod(thick, q, log2(max(1.0, d * 0.13 * texels))).r - here - 0.03) * relief / d); // the tooth of the clay casts no shadow worth drawing
    d = d * 1.13 + 0.002;
  }
  o = vec4(best, best, best, 1.0);
}`;

/** Slopes of the front, with the tooth of unglazed clay added, and the horizon next to them. */
const lithoSlopeFrag = `${lithoHead}
in vec2 uv; uniform sampler2D thick, horizon; uniform vec2 size, texel; uniform float relief, grain; out vec4 o;
float lithoHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float lithoNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lithoHash(i), lithoHash(i + vec2(1.0, 0.0)), f.x), mix(lithoHash(i + vec2(0.0, 1.0)), lithoHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float clay(vec2 p) { return lithoNoise(p * 210.0) * 0.34 + lithoNoise(p * 97.0 + 7.0) * 0.4 + lithoNoise(p * 23.0 + 3.0) * 0.9 + lithoNoise(p * 6.0) * 3.0; }
void main() {
  float l = textureLod(thick, uv - vec2(texel.x, 0.0), 0.0).r, r = textureLod(thick, uv + vec2(texel.x, 0.0), 0.0).r;
  float b = textureLod(thick, uv - vec2(0.0, texel.y), 0.0).r, t = textureLod(thick, uv + vec2(0.0, texel.y), 0.0).r;
  vec2 slope = vec2(r - l, t - b) * relief / (4.0 * texel * size);
  vec2 p = uv * size;
  float e = 0.003;
  slope += vec2(clay(p + vec2(e, 0.0)) - clay(p - vec2(e, 0.0)), clay(p + vec2(0.0, e)) - clay(p - vec2(0.0, e))) * grain * 0.0009 / (2.0 * e);
  // Steeper than this no cutter goes, and it keeps eight-bit targets usable.
  slope *= 1.0 / sqrt(1.0 + dot(slope, slope) / 4.0);
  o = vec4(0.5 + slope * 0.25, clamp(textureLod(horizon, uv, 0.0).r * 0.8, 0.0, 1.0), lithoNoise(p * 60.0 + 11.0));
}`;

/** Distance to the nearest crack, drawn as a band around every piece of it; the closest one wins. */
const lithoCrackVert = `#version 300 es
layout(location = 0) in vec2 at; layout(location = 1) in vec4 ends; uniform vec2 size; out vec2 p; out vec4 line;
void main() { p = at; line = ends; gl_Position = vec4(at / size, 0.0, 1.0); }`;
const lithoCrackFrag = `${lithoHead}
in vec2 p; in vec4 line; out vec4 o;
void main() {
  vec2 a = p - line.xy, b = line.zw - line.xy;
  float d = length(a - b * clamp(dot(a, b) / max(dot(b, b), 1e-8), 0.0, 1.0));
  o = vec4(min(1.0, d * 16.0), 0.0, 0.0, 1.0);
}`;

/** The room: plate, table, wall and lamp, in linear light, one pass. World units: the plate stands in z = 0, its back at 0. */
const lithoRoomFrag = `${lithoHead}
in vec2 uv; out vec4 o;
uniform sampler2D relief, slope, cracks, shards;
uniform vec3 eye, right, up, ahead;
uniform vec2 lens;          // half the picture at distance one
uniform vec4 plate;         // half size, corner radius (or, for a disc, its radius), 1 = disc
uniform vec4 body;          // thinnest, relief height, absorption, share of scattered light
uniform vec4 broken;        // half the width of a crack, tilt of the pieces, 1 = there are cracks, px per picture height
uniform vec4 lampA, lampB;  // place and tilt when the shutter opens and closes
uniform vec4 flame;         // colour of the filament times its power, size of the lamp
uniform vec4 key;           // direction it shines from in the plane, slope it stands at, power
uniform vec4 cord;
uniform float texels, pixel, bodies;
${glslKit}
float lithoGrain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float sdPlate(vec2 p) {
  if (plate.w > 0.5) return length(p) - plate.z;
  vec2 q = abs(p) - plate.xy + plate.z;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - plate.z;
}
/** Outline, cracks and the missing piece. Negative is clay. */
float sdClay(vec2 p) {
  float d = sdPlate(p);
  if (broken.z < 0.5) return d;
  vec2 q = p / plate.xy * 0.5 + 0.5;
  float c = textureLod(cracks, q, 0.0).r / 16.0;
  float hole = step(0.5, textureLod(shards, vec2(q.x, 1.0 - q.y), 0.0).b);
  // Some pieces fit, some have lost their edge.
  float fit = 0.5 + 0.5 * sin(p.x * 7.0 + 2.6 * sin(p.y * 9.0)) * sin(p.y * 6.0 + 1.3);
  return max(d, broken.x * (0.25 + 1.5 * fit * fit) + mix(-c, c, hole));
}
/** The key light stands on one side, so it falls off across the plate. */
float closeness(vec2 p) { float d = 1.0 - 0.42 * dot(key.xy, p) / max(plate.x, plate.y); return 1.0 / (d * d); }
/** What reaches the back of the plate, 1 straight behind the lamp. The iris follows the lamp, so only the shape changes. */
float reach(vec2 p, vec3 l) { float k = l.z * l.z / (l.z * l.z + dot(p - l.xy, p - l.xy)); return k * sqrt(k); }
float reached(vec2 p) { return (reach(p, lampA.xyz) + reach(p, mix(lampA.xyz, lampB.xyz, 0.5)) + reach(p, lampB.xyz)) / 3.0; }

/** The lamp on its cord, around its filament. Returns what covers the room (premultiplied) and adds what shines. */
vec4 lampBody(vec2 l, float px, inout vec3 shine) {
  float aa = px;
  vec4 c = vec4(0.0);
  // Cord.
  float cd = 0.5 - (abs(l.x) - 0.1) / aa;
  cd = clamp(cd, 0.0, 1.0) * min(1.0, 0.2 / aa + 0.35) * step(2.9, l.y);
  float cn = clamp(l.x / 0.1, -1.0, 1.0);
  float lit = max(0.0, 0.35 - 0.75 * cn) * key.w * 0.9;
  vec3 red = cord.rgb;
  c = mix(c, vec4(red * (lit + 0.015) + red * flame.rgb * 1.6 / (1.0 + l.y * l.y * 0.1), 1.0), cd); // the lamp lights its own cord
  // Socket: a turned cylinder in the same red, a dark ring where the glass goes in.
  vec2 s = abs(l - vec2(0.0, 2.15)) - vec2(0.62, 0.95) + 0.16;
  float sd = length(max(s, 0.0)) + min(max(s.x, s.y), 0.0) - 0.16;
  float n = clamp(l.x / 0.62, -1.0, 1.0);
  float soft = smoothstep(-0.86, -0.7, n) * (1.0 - smoothstep(-0.36, -0.12, n));
  vec3 sock = red * (key.w * (0.2 + 0.55 * max(0.0, 0.2 - n)) + 0.012) + vec3(0.5) * soft * key.w * 0.75;
  sock += red * flame.rgb * (0.1 + 0.25 * smoothstep(2.6, 1.1, l.y)) * (1.0 - 0.6 * n * n);
  sock *= mix(0.12, 1.0, smoothstep(1.32, 1.4, l.y)) * mix(1.0, 0.45, smoothstep(0.8, 1.0, abs(n)));
  // Glass: a tube with a round end. You see it by what it bends away, not by itself.
  vec2 g = l - vec2(0.0, clamp(l.y, -0.72, 1.4));
  float gd = length(g) - 0.86;
  float inside = clamp(0.5 - gd / aa, 0.0, 1.0);
  float nx = g.x / 0.86, rim = clamp(length(g) / 0.86, 0.0, 1.0);
  float edge = pow(rim, 7.0);
  vec3 glass = vec3(0.5) * key.w * (smoothstep(-0.78, -0.66, nx) * (1.0 - smoothstep(-0.52, -0.38, nx)) * smoothstep(1.3, 1.0, l.y) * smoothstep(-1.1, -0.7, l.y) * 0.55 + edge * 0.16);
  glass += flame.rgb * (0.05 * edge + 0.05 * exp(-49.0 * (nx - 0.55) * (nx - 0.55)) * smoothstep(1.2, 0.3, abs(l.y)));
  c.rgb = mix(c.rgb, c.rgb * 0.86 + glass, inside);
  c.a = mix(c.a, max(c.a, 0.18 + 0.7 * edge), inside);
  // Two wires hold the coil.
  float ax = abs(l.x) - 0.44 - 0.03 * l.y;
  float wire = clamp(0.5 - (abs(ax) - 0.028) / aa, 0.0, 1.0) * min(1.0, 0.056 / aa) * step(0.0, l.y) * step(l.y, 1.4);
  c = mix(c, vec4(vec3(0.05) * key.w + flame.rgb * 0.12, 1.0), wire * 0.8);
  float sc = clamp(0.5 - sd / aa, 0.0, 1.0);
  c = mix(c, vec4(sock, 1.0), sc);
  // The coil itself: a helix seen from the side.
  float k = 38.0, amp = 0.115;
  float wave = l.y - amp * sin(l.x * k);
  float steep = amp * k * cos(l.x * k);
  float dist = abs(wave) / sqrt(1.0 + steep * steep);
  float thin = mix(clamp(0.5 - (dist - 0.022) / aa, 0.0, 1.0), smoothstep(amp + aa, amp - aa * 0.5, abs(l.y)) * 0.55, smoothstep(0.05, 0.12, aa));
  shine += flame.rgb * 9.0 * thin * smoothstep(0.47 + aa, 0.47, abs(l.x)) * (1.0 - sc);
  return c;
}

vec3 roll(vec3 c) { return mix(c, 0.72 + 0.28 * (1.0 - exp(-(c - 0.72) / 0.28)), step(0.72, c)); }

void main() {
  vec2 ndc = uv * 2.0 - 1.0;
  vec3 ray = normalize(ahead + right * ndc.x * lens.x + up * ndc.y * lens.y);
  float grain = lithoGrain(gl_FragCoord.xy);
  vec3 lamp = mix(lampA.xyz, lampB.xyz, 0.5);          // z counts away from the viewer
  vec3 lampAt = vec3(lamp.xy, -lamp.z);
  float lum = lamp.z * lamp.z;                         // power that gives 1 on the plate at this distance

  /* ---- the plate ---- */
  float tall = body.x + body.y;
  float s0 = (tall - eye.z) / ray.z, s1 = -eye.z / ray.z;
  vec2 front = eye.xy + ray.xy * s0, back = eye.xy + ray.xy * s1;
  float px = pixel * s0;
  float d0 = sdPlate(front), d1 = sdPlate(back);
  vec3 col = vec3(0.0);
  float solid = 0.0;
  if (min(d0, d1) < px * 2.0) {
    float lod = max(0.0, log2(px * texels));
    // Where the ray meets the relief.
    float s = (body.x + body.y * 0.6 - eye.z) / ray.z;
    for (int i = 0; i < 2; i++) {
      vec2 q = eye.xy + ray.xy * s;
      s = (body.x + body.y * textureLod(relief, q / plate.xy * 0.5 + 0.5, lod).r - eye.z) / ray.z;
    }
    vec2 p = eye.xy + ray.xy * s;
    float dp = sdClay(p), db = sdClay(back);
    float face = clamp(0.5 - dp / px, 0.0, 1.0);
    solid = clamp(0.5 - min(dp, db) / px, 0.0, 1.0);
    vec2 q = p / plate.xy * 0.5 + 0.5;
    vec4 a = textureLod(relief, q, lod);
    vec4 b = textureLod(slope, q, lod);
    vec2 g = (b.rg - 0.5) * 4.0;
    if (broken.z > 0.5) {
      vec4 id = textureLod(shards, vec2(q.x, 1.0 - q.y), 0.0);
      g += (id.rg - 0.5) * broken.y;
    }
    vec3 n = normalize(vec3(-g, 1.0));

    /* Light from behind: Beer-Lambert along the way it really takes, plus what has been scattered sideways. */
    float e = reached(p);
    vec2 aside = p - lamp.xy;
    float sine = dot(aside, aside) / (dot(aside, aside) + lamp.z * lamp.z);
    float longer = 1.0 / sqrt(1.0 - sine / 2.4);         // bent towards the normal on the way in
    float straight = exp(-body.z * a.r);
    float through = mix(straight, a.g, body.w * (0.55 + 0.45 * a.r));
    through += a.a * 0.16 * body.w;                       // and what has wandered a long way
    vec3 tone = pow(vec3(max(through, 1e-4)), vec3(1.26, 1.3, 1.355) * mix(1.0, longer, 0.6));
    // Slopes that face away from the lamp let more of it out.
    vec2 away = aside / sqrt(dot(aside, aside) + lamp.z * lamp.z);
    float lean = 1.0 + clamp(dot(n.xy, away), -0.6, 0.6) * 0.7;
    // Some light comes straight on: a hot core on the line between eye and filament, washed out when the lamp is far.
    vec2 line = mix(eye.xy, lamp.xy, eye.z / (eye.z + lamp.z));
    vec2 c = (p - line) / (0.05 + lamp.z * 0.24);
    float core = 0.85 * exp(-dot(c, c)) / (1.0 + lamp.z * lamp.z * 2.0);
    vec3 glow = flame.rgb * tone * e * lean * (1.0 + core);

    /* Light from the front: a long soft box, low over the clay. */
    float high = key.z;
    vec3 lit = vec3(0.0);
    if (key.w > 0.0) {
      float close = closeness(p);
      vec3 kd = normalize(vec3(key.xy, high));
      float edge = 0.02 + high * 0.24;
      float seen = smoothstep(-edge, edge, high - b.b * 1.25);
      float lambert = max(0.0, dot(n, kd));
      // Clay is a little translucent: light creeps past the terminator.
      lambert = mix(lambert, max(0.0, (dot(n, kd) + 0.4) / 1.4), 0.24);
      float hollow = clamp(0.55 + (a.r - a.b) * 1.5, 0.1, 1.2);
      lit = vec3(0.86) * key.w * close * (lambert * mix(0.06, 1.0, seen) * 1.7 + (0.02 + 0.42 * high) * hollow);
      lit *= 0.955 + 0.09 * b.a;
    }
    col = lit + glow;

    /* The cut edge: short ways out, so it glows; seen from the side, so it catches the lamp. */
    float edgeE = reached(back) + 0.25 * lum / (lum + dot(back - lamp.xy, back - lamp.xy)) ;
    vec3 wall = flame.rgb * vec3(1.0, 0.92, 0.8) * edgeE * 1.1 + vec3(0.8) * key.w * high * (0.35 + 1.2 * max(0.0, key.x));
    // Near the rim light also leaves through the side.
    col *= 1.0 - 0.25 * smoothstep(-0.012, 0.0, dp);
    col += flame.rgb * 0.1 * edgeE * exp(dp * 90.0);
    col = mix(wall, col, face);
  }

  if (solid < 1.0) {
    /* ---- behind everything: wall and table ---- */
    float floorY = -(plate.w > 0.5 ? plate.z : plate.y) - 0.004;
    float far = (-3.4 - eye.z) / ray.z;
    float down = ray.y < -1e-4 ? (floorY - eye.y) / ray.y : 1e5;
    vec3 room;
    if (down < far) {
      vec3 p = eye + ray * down;
      vec3 l = lampAt - p;
      float r2 = dot(l, l);
      // In front of the plate the lamp only gets past it, not through.
      float cut = p.z / (p.z + lamp.z);
      vec2 through = mix(p.xy, lamp.xy, clamp(cut, 0.0, 1.0));
      float free = p.z > 0.0 ? smoothstep(-0.03, 0.09, sdPlate(through)) : 1.0;
      room = flame.rgb * lum * max(l.y, 0.0) / (r2 * sqrt(r2)) * free * 0.012;
      // Polished stone: the lamp and the plate stand on their heads in it, and blur with their height.
      vec3 m = vec3(ray.x, -ray.y, ray.z);
      float fres = 0.05 + 0.6 * pow(1.0 - m.y, 5.0);
      vec3 a = p - lampAt;
      float near = max(0.0, -dot(a, m));
      float miss = length(a + m * near);
      float wide = 0.035 + 0.05 * near;
      room += flame.rgb * 0.05 * fres * lum / (0.05 + lum) * wide / (wide * wide + miss * miss) * free * smoothstep(0.0, 0.1, near);
      if (p.z > 0.0) {
        float s = p.z / max(-m.z, 1e-3);
        vec2 q = p.xy + m.xy * s;
        float blur = 0.01 + s * 0.12;
        float on = clamp(0.5 - sdPlate(q) / blur, 0.0, 1.0);
        vec4 t = textureLod(relief, q / plate.xy * 0.5 + 0.5, log2(1.0 + blur * texels * 0.5));
        // The clay throws its light every way, so little of it is left this far down.
        vec3 front = flame.rgb * 1.5 * t.g * reached(q) + vec3(key.w * key.z * closeness(q) * (1.5 - 0.9 * t.r));
        room += front * on * fres * 0.9 * exp(-1.1 * s);
      }
      // The key light grazes the stone too.
      room += vec3(0.0045) * key.w * key.z * 4.0 * exp(-0.5 * dot(p.xz, p.xz));
    } else {
      vec3 p = eye + ray * far;
      vec3 l = lampAt - p;
      float r2 = dot(l, l);
      room = flame.rgb * lum * max(l.z, 0.0) / (r2 * sqrt(r2)) * 0.0085;
      room += vec3(0.0055) * key.w * key.z * 4.0 * exp(-0.22 * dot(p.xy - vec2(0.8, 0.4), p.xy - vec2(0.8, 0.4)));
    }

    /* ---- the lamp ---- */
    {
      float s = (-lamp.z - eye.z) / ray.z;
      vec2 at = eye.xy + ray.xy * s;
      float px = pixel * s / flame.w;
      vec2 mid = at - lamp.xy;
      float reachOf = flame.w * 4.0 + length(lampA.xy - lampB.xy);
      if (abs(mid.x) < reachOf + abs(mid.y) * 0.6 && mid.y > -reachOf) {
        vec4 sum = vec4(0.0);
        vec3 shine = vec3(0.0);
        float n = 0.0;
        for (int i = 0; i < ${LITHO_LOOKS}; i++) {
          if (float(i) >= bodies) break;
          vec4 l = mix(lampA, lampB, (float(i) + grain) / bodies);
          vec2 q = (at - l.xy) / flame.w;
          float c = cos(l.w), k = sin(l.w);
          q = vec2(c * q.x - k * q.y, k * q.x + c * q.y);
          sum += lampBody(q, px, shine);
          n += 1.0;
        }
        sum /= n;
        room = room * (1.0 - sum.a) + sum.rgb + shine / n;
      }
    }
    col = mix(room, col, solid);
  }

  /* Glare of the naked filament in the lens, only while the plate does not hide it. */
  vec2 cross2 = mix(eye.xy, lamp.xy, eye.z / (eye.z + lamp.z));
  float bare = smoothstep(-0.02, 0.05, sdClay(cross2));
  vec3 toLamp = normalize(lampAt - eye);
  float ang = length(ray - toLamp) * length(lampAt - eye) / flame.w;
  col += flame.rgb * bare * (0.10 / (0.35 + ang * ang) + 0.012 / (1.0 + ang));

  o = vec4(toSrgb(roll(max(col, 0.0))) + dither(gl_FragCoord.xy), 1.0);
}`;

/** One texture for the room: thickness, scattered light, thickness and light of the neighbourhood. */
const lithoMergeFrag = `${lithoHead}
in vec2 uv; uniform sampler2D thick, near, wide; out vec4 o;
void main() { vec4 w = textureLod(wide, uv, 0.0); o = vec4(textureLod(thick, uv, 0.0).r, textureLod(near, uv, 0.0).g, w.r, w.g); }`;

/* ========================================================================= pieces/litho/shards */

type LithoPoint = [number, number];
interface LithoShards {
  /** Two triangles around every bit of crack, for the distance pass. */
  at: Float32Array;
  ends: Float32Array;
  /** One colour per piece: which way it leans in red and green, blue = it is gone. */
  map: HTMLCanvasElement;
}

/** Half the width of the band around a crack in which its distance is known. */
const BAND = 1 / 16;

/**
 * Breaks a plate of half size w x h. Three cracks run from the blow to the rim, every later one runs across the
 * largest piece and stops at the cracks that were there before it, which is how one reads the order of a break.
 */
function lithoShards(w: number, h: number, pieces: number, seed: number, round: boolean): LithoShards {
  const next = stream(seed * 13 + 5);
  const lines: LithoPoint[][] = [];
  const area = (p: LithoPoint[]) => Math.abs(p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y; }, 0) / 2);
  /** A crack from a to b that wanders, and straightens out where it arrives. */
  const wander = (a: LithoPoint, b: LithoPoint): LithoPoint[] => {
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy), n = Math.max(3, Math.round(len / 0.06));
    const bow = (next() - 0.5) * 0.16, f1 = next() * 6.3, f2 = next() * 6.3, k = 0.018;
    return Array.from({ length: n + 1 }, (_, i): LithoPoint => {
      const u = i / n, calm = Math.sin(Math.PI * u);
      const off = len * (bow * calm + calm * k * (Math.sin(u * 7 + f1) + 0.6 * Math.sin(u * 17 + f2))) + (i && i < n ? (next() - 0.5) * 0.012 : 0);
      return [a[0] + dx * u - (dy / len) * off, a[1] + dy * u + (dx / len) * off];
    });
  };
  const rim: LithoPoint[] = round
    ? Array.from({ length: 48 }, (_, i): LithoPoint => [w * 1.01 * Math.cos((i / 48) * 2 * Math.PI), h * 1.01 * Math.sin((i / 48) * 2 * Math.PI)])
    : [[-w, -h], [0, -h], [w, -h], [w, 0], [w, h], [0, h], [-w, h], [-w, 0]];
  /** Where a ray first leaves a polygon: which side, and the point. */
  const leave = (poly: LithoPoint[], o: LithoPoint, dx: number, dy: number): { side: number; p: LithoPoint } | null => {
    let best = Infinity, side = -1;
    for (let i = 0; i < poly.length; i++) {
      const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
      const ex = bx - ax, ey = by - ay, det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-9) continue;
      const s = ((ax - o[0]) * ey - (ay - o[1]) * ex) / det, u = ((ax - o[0]) * dy - (ay - o[1]) * dx) / det;
      if (s > 1e-5 && u >= 0 && u <= 1 && s < best) { best = s; side = i; }
    }
    return side < 0 ? null : { side, p: [o[0] + dx * best, o[1] + dy * best] };
  };
  /** The corners passed on the way round from one side to another. */
  const walk = (poly: LithoPoint[], from: number, to: number) => {
    const out: LithoPoint[] = [];
    for (let i = from; i !== to; i = (i + 1) % poly.length) out.push(poly[(i + 1) % poly.length]);
    return out;
  };

  let parts: LithoPoint[][] = [rim];
  if (pieces >= 2) {
    const blow: LithoPoint = [w * (0.12 + 0.3 * next()) * (next() < 0.5 ? -1 : 1), h * (0.1 + 0.25 * next())];
    const rays = pieces === 2 ? 2 : 3, turn = next() * 6.3;
    const hits = Array.from({ length: rays }, (_, i) => {
      const a = turn + ((i + (next() - 0.5) * 0.4) / rays) * 2 * Math.PI;
      return leave(rim, blow, Math.cos(a), Math.sin(a))!;
    });
    const arms = hits.map((q) => wander(blow, q.p));
    lines.push(...arms);
    parts = hits.map((q, i) => {
      const j = (i + 1) % rays, r = hits[j];
      // From the blow along one arm, round the rim, back along the next one.
      const wrap = q.side === r.side && Math.hypot(q.p[0] - r.p[0], q.p[1] - r.p[1]) > w ? walk(rim, q.side, (r.side + rim.length - 1) % rim.length).concat([rim[r.side]]) : walk(rim, q.side, r.side);
      return [...arms[i], ...wrap, ...arms[j].slice(1).reverse()];
    });
  }
  for (let guard = 0; parts.length < pieces && guard < 60; guard++) {
    parts.sort((a, b) => area(b) - area(a));
    const poly = parts[0];
    const c: LithoPoint = poly.reduce((s, p) => [s[0] + p[0] / poly.length, s[1] + p[1] / poly.length] as LithoPoint, [0, 0] as LithoPoint);
    // Across the narrow way, more or less.
    let long = 0;
    for (const p of poly) if (Math.hypot(p[0] - c[0], p[1] - c[1]) > Math.hypot(poly[long][0] - c[0], poly[long][1] - c[1])) long = poly.indexOf(p);
    const f = Math.atan2(poly[long][1] - c[1], poly[long][0] - c[0]) + Math.PI / 2 + (next() - 0.5) * 0.9;
    const a = leave(poly, c, Math.cos(f), Math.sin(f)), b = leave(poly, c, -Math.cos(f), -Math.sin(f));
    if (!a || !b || a.side === b.side) continue;
    const cut = wander(a.p, b.p);
    const one = [...cut, ...walk(poly, b.side, a.side)], two = [...cut.slice().reverse(), ...walk(poly, a.side, b.side)];
    if (Math.min(area(one), area(two)) < area(poly) * 0.12) continue;
    lines.push(cut);
    parts.splice(0, 1, one, two);
  }

  const map = document.createElement('canvas');
  const px = 700 / Math.max(w, h) / 2;
  map.width = Math.round(w * 2 * px);
  map.height = Math.round(h * 2 * px);
  const ctx = map.getContext('2d')!;
  ctx.fillStyle = 'rgb(128,128,0)';
  ctx.fillRect(0, 0, map.width, map.height);
  parts.sort((a, b) => area(a) - area(b));
  // One piece never turned up. Not the smallest: that would look like a mistake.
  const lost = pieces >= 5 ? 1 : -1;
  parts.forEach((poly, i) => {
    ctx.fillStyle = ctx.strokeStyle = `rgb(${Math.round(255 * next())},${Math.round(255 * next())},${i === lost ? 255 : 0})`;
    ctx.beginPath();
    poly.forEach(([x, y]) => ctx.lineTo((x + w) * px, (h - y) * px));
    ctx.closePath();
    ctx.fill();
  });

  const at: number[] = [], ends: number[] = [];
  for (const line of lines) for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = ((b[0] - a[0]) / l) * BAND, uy = ((b[1] - a[1]) / l) * BAND;
    const q: LithoPoint[] = [[a[0] - ux - uy, a[1] - uy + ux], [a[0] - ux + uy, a[1] - uy - ux], [b[0] + ux - uy, b[1] + uy + ux], [b[0] + ux + uy, b[1] + uy - ux]];
    for (const k of [0, 1, 2, 2, 1, 3]) { at.push(...q[k]); ends.push(...a, ...b); }
  }
  return { at: new Float32Array(at), ends: new Float32Array(ends), map };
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

/* ================================================================================ pieces/litho */

/**
 * Litho: a photograph kept in nothing but the thickness of an unglazed porcelain plate. From the front it is
 * a white landscape; the picture only exists while a lamp stands behind it. Both looks come from one height
 * field: thickness is the logarithm of the tone, and the light from behind is weakened by that thickness again.
 */
const params = {
  picture: media('', '圖片', { hint: '明暗會換算成瓷的厚薄，彩色圖以亮度計' }),
  shape: pick('plate', '瓷片形狀', { plate: '方板', disc: '圓盤' }),
  pieces: num(1, '裂成幾片', { min: 1, max: 12, step: 1, hint: '1 = 完整；5 片以上會缺一塊，直接看見燈' }),
  depth: num(0.5, '浮雕深度', { min: 0, max: 1, hint: '只影響正面的起伏和影子，透光的明暗不變' }),
  soft: num(0.24, '透光擴散', { min: 0, max: 1, hint: '光在瓷裡往旁邊散開多少；高 = 糯、低 = 銳利' }),
  grain: num(0.5, '素坯粗細', { min: 0, max: 1, hint: '沒上釉的表面有多粗' }),
  side: num(-68, '側光方向', { min: -180, max: 180, step: 1, unit: '°', hint: '0 = 從上方來，負值從左邊來' }),
  rake: num(12, '側光高度', { min: 5, max: 35, step: 1, unit: '°', hint: '越低，影子越長、起伏越明顯' }),
  kelvin: num(3150, '燈絲溫度', { min: 2000, max: 4500, step: 50, unit: 'K', hint: '低 = 偏橘，3400 = 中性白' }),
  spot: num(0.3, '光圈大小', { min: 0.15, max: 1, hint: '尋找時燈離瓷片多近；越小，一次只看見一小塊' }),
  hunt: num(2.1, '尋找多久', { min: 0.6, max: 5, step: 0.1, unit: '秒', hint: '燈在背後摸索的時間，之後才整片亮起' }),
  turn: num(17, '擺放角度', { min: -35, max: 35, step: 1, unit: '°', hint: '0 = 正對鏡頭' }),
  cord: color('#f0240a', '電線與燈座'),
};
type LithoOptions = Values<typeof params>;

function score(o: { hunt: number }): Score {
  const a = 1.0, H = o.hunt, pull = a + H, hold = pull + 2.7, end = hold + 1.95;
  const cold = 0.14;
  return {
    tracks: {
      sun: { label: '側光', count: 1, keys: [
        { t: 0, v: 1, e: [0.5, 0.05, 0.6, 1] }, { t: a + 0.2, v: 0, e: 'hold' },
        { t: hold + 0.42, v: 0, e: [0.5, 0.12, 0.4, 1] }, { t: end - 0.03, v: 1 },
      ] },
      heat: { label: '燈絲', count: 1, keys: [
        { t: 0.3, v: cold, e: [0.4, 0, 0.3, 1] }, { t: 0.95, v: 0.92, e: 'linear' }, { t: pull - 0.36, v: 0.9, e: curves.swing }, { t: pull - 0.02, v: 0.44, e: [0.1, 0.8, 0.3, 1] },
        { t: pull + 0.17, v: 1.16, e: curves.swing }, { t: pull + 0.7, v: 1, e: 'hold' }, { t: hold + 0.02, v: 1, e: [0.25, 0.4, 0.4, 1] }, { t: hold + 0.8, v: cold },
      ] },
      stow: { label: '收燈', count: 1, keys: [
        { t: 0.22, v: 1, e: curves.swing }, { t: 0.5, v: 1.16, e: [0.55, 0, 0.2, 1] }, { t: a + 0.12, v: 0, e: 'hold' },
        { t: hold + 0.12, v: 0, e: [0.6, 0, 0.2, 1] }, { t: hold + 1.0, v: 1.08, e: curves.swing }, { t: end - 0.1, v: 1 },
      ] },
      x: { label: '燈左右', count: 1, keys: [
        { t: a, v: 0.66, e: [0.3, 0.3, 0.5, 1] }, { t: a + 0.22 * H, v: 0.44, e: [0.7, 0, 0.2, 1] }, { t: a + 0.48 * H, v: -0.66, e: [0.3, 0.2, 0.6, 1] }, { t: a + 0.66 * H, v: -0.5, e: [0.7, 0, 0.25, 1] },
        { t: a + 0.88 * H, v: 0.12, e: curves.swing }, { t: pull, v: 0.06, e: [0.2, 0.7, 0.3, 1] }, { t: pull + 0.42, v: -0.62, e: [0.45, 0, 0.55, 1] },
        { t: pull + 0.98, v: 0.46, e: [0.45, 0, 0.55, 1] }, { t: pull + 1.6, v: -0.3, e: [0.45, 0, 0.55, 1] }, { t: pull + 2.2, v: 0.16, e: [0.45, 0, 0.55, 1] }, { t: hold + 0.1, v: 0 },
      ] },
      y: { label: '燈高低', count: 1, keys: [
        { t: a, v: -0.3, e: [0.3, 0.3, 0.5, 1] }, { t: a + 0.24 * H, v: -0.5, e: [0.7, 0, 0.25, 1] }, { t: a + 0.44 * H, v: 0.3, e: [0.3, 0.2, 0.6, 1] }, { t: a + 0.66 * H, v: 0.12, e: [0.7, 0, 0.25, 1] },
        { t: a + 0.86 * H, v: -0.2, e: curves.swing }, { t: pull, v: -0.26, e: [0.2, 0.7, 0.3, 1] }, { t: pull + 0.5, v: 0.05, e: curves.swing }, { t: hold, v: 0 },
      ] },
      back: { label: '燈的距離', count: 1, keys: [
        { t: pull - 0.42, v: 0, e: curves.swing }, { t: pull - 0.03, v: -0.1, e: [0.3, 0, 0.2, 1] }, { t: pull + 0.36, v: 1.1, e: curves.swing }, { t: pull + 0.95, v: 1 },
      ] },
      camera: { label: '鏡頭', count: 1, keys: [
        { t: 0, v: 0, e: curves.swing }, { t: pull + 0.2, v: 1, e: [0.3, 0, 0.6, 1] }, { t: hold + 0.3, v: 0.35, e: curves.swing }, { t: end, v: 0 },
      ] },
    },
    marks: [{ t: a - 0.05, label: '進到背後' }, { t: pull, label: '拉開' }, { t: pull + 0.36, label: '整片亮起' }, { t: hold + 0.6, label: '側光升起' }],
    hold,
    end,
  };
}

/** Darkest tone the clay can hold, as a share of the brightest: about what 3 mm of porcelain do. */
const LITHO_FLOOR = 1 / 50;
const LITHO_EYE = 5; // distance of the camera in half picture heights: 60 mm on full frame

function mount(host: Host<LithoOptions>): Renderer {
  host.plate('picture'); // so the stand-in has it even when there is no graphics card
  const g = new GL(host.canvas());
  const { gl } = g;
  const room = g.program(quadVert, lithoRoomFrag);
  const thick = g.program(quadVert, lithoThickFrag);
  const blur = g.program(quadVert, lithoBlurFrag);
  const sand = g.program(quadVert, lithoSandFrag);
  const merge = g.program(quadVert, lithoMergeFrag);
  const horizon = g.program(quadVert, lithoHorizonFrag);
  const slope = g.program(quadVert, lithoSlopeFrag);
  const crack = g.program(lithoCrackVert, lithoCrackFrag);

  const raw = g.target(4, 4, { float: true });
  const thickMap = g.target(4, 4, { float: true });
  const near = [0, 1].map(() => g.target(4, 4, { float: true }));
  const skin = [0, 1].map(() => g.target(4, 4, { float: true }));
  const wide = [0, 1].map(() => g.target(4, 4, { float: true }));
  const sky = [0, 1].map(() => g.target(4, 4, { float: true }));
  const skyMap = g.target(4, 4, { float: true });
  const reliefMap = g.target(4, 4, { float: true });
  const slopeMap = g.target(4, 4, { float: true });
  const crackMap = g.target(4, 4, { float: true });
  let shards: Tex = g.texture({ data: new Uint8Array([128, 128, 0, 255]), width: 1, height: 1, channels: 4 });

  /* The picture as an sRGB texture: the card turns it into linear light before it filters anything. */
  const pictureTex: Tex = { tex: gl.createTexture()!, width: 1, height: 1 };
  let version = -1;
  let gain = 1;
  const meter = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  /** Light metering: the brightest patch of the picture becomes the thinnest clay. A film keeps the level of its first frame. */
  function measure(c: HTMLCanvasElement) {
    const n = 32;
    meter.canvas.width = meter.canvas.height = n;
    meter.drawImage(c, 0, 0, n, n);
    const d = meter.getImageData(0, 0, n, n).data, tones: number[] = [];
    for (let i = 0; i < d.length; i += 4) tones.push(0.2126 * (d[i] / 255) ** 2.2 + 0.7152 * (d[i + 1] / 255) ** 2.2 + 0.0722 * (d[i + 2] / 255) ** 2.2);
    tones.sort((a, b) => a - b);
    gain = clamp(0.97 / Math.max(tones[Math.floor(tones.length * 0.98)], 1e-3), 1, 2.4);
  }

  let hw = 1, hh = 0.7, radius = 0.02, disc = false, relief = 0.05;
  let crop: [number, number] = [1, 1];
  const target: [number, number] = [0, 0];
  let home: [number, number, number] = [1.3, 0, 0.4];
  let size = 0.08;
  let sim: Sim<LithoHand> | null = null;

  const mips = (t: Target) => {
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  };

  /** Turns the picture into clay. Everything here depends on the picture and the plate, never on time. */
  function throwClay(p: Plate) {
    const o = host.opts;
    if (version !== p.version) {
      version = p.version;
      gl.bindTexture(gl.TEXTURE_2D, pictureTex.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); // nothing there = no light = thick
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, p.canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE);
    }
    const [pw, ph] = [p.canvas.width * crop[0], p.canvas.height * crop[1]];
    const k = Math.min(1, 1200 / Math.max(pw, ph));
    const W = Math.max(8, Math.round(pw * k)), H = Math.max(8, Math.round(ph * k));
    gl.disable(gl.DEPTH_TEST);
    g.blend('off');
    g.resize(thickMap, W, H);
    g.begin(thickMap, null);
    thick.use({ picture: pictureTex, crop, texel: [0.75 / (W / crop[0]), 0.75 / (H / crop[1])], floorTone: LITHO_FLOOR, gain, lod: Math.log2(1 / k) });
    g.draw();
    g.resize(raw, W, H);
    for (let i = 0; i < 2; i++) {
      g.begin(raw, null); sand.use({ src: thickMap, dir: [1.3 / W, 0] }); g.draw();
      g.begin(thickMap, null); sand.use({ src: raw, dir: [0, 1.3 / H] }); g.draw();
    }
    const spread = (pair: Target[], share: number, sigma: number, from = thickMap) => {
      const w = Math.max(4, Math.round(W * share)), h = Math.max(4, Math.round(H * share)), s = sigma / 3.4 / 2;
      pair.forEach((t) => g.resize(t, w, h));
      g.begin(pair[1], null); blur.use({ src: from, dir: [s / hw, 0] }); g.draw();
      g.begin(pair[0], null); blur.use({ src: pair[1], dir: [0, s / hh] }); g.draw();
    };
    spread(skin, 1, 0.0019); // firing rounds every edge
    mips(skin[0]);
    spread(near, 0.5, 0.004 + 0.022 * o.soft);
    spread(wide, 0.25, 0.05);
    g.resize(reliefMap, W, H);
    g.begin(reliefMap, null);
    merge.use({ thick: skin[0], near: near[0], wide: wide[0] });
    g.draw();
    mips(reliefMap);

    const az = (o.side * Math.PI) / 180;
    g.resize(skyMap, Math.round(W / 2), Math.round(H / 2));
    g.begin(skyMap, null);
    horizon.use({ thick: skin[0], toward: [Math.sin(az), Math.cos(az)], size: [hw, hh], relief, texels: W / (2 * hw) });
    g.draw();
    spread(sky, 0.5, 0.0055, skyMap); // a soft box throws no hard shadow
    g.resize(slopeMap, W, H);
    g.begin(slopeMap, null);
    slope.use({ thick: skin[0], horizon: sky[0], size: [hw, hh], texel: [1 / W, 1 / H], relief, grain: o.grain });
    g.draw();
    mips(slopeMap);
  }

  function breakPlate() {
    const o = host.opts;
    gl.deleteTexture(shards.tex);
    if (o.pieces < 2) {
      shards = g.texture({ data: new Uint8Array([128, 128, 0, 255]), width: 1, height: 1, channels: 4 });
      return;
    }
    const made = lithoShards(hw, hh, Math.round(o.pieces), o.seed, disc);
    shards = g.texture(made.map);
    const k = 1100 / Math.max(hw, hh);
    g.resize(crackMap, Math.round(hw * k), Math.round(hh * k));
    g.begin(crackMap, [1, 1, 1, 1]);
    const mesh = g.mesh({ at: { size: 2, data: made.at }, ends: { size: 4, data: made.ends } }, ['at', 'ends']);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.MIN);
    gl.blendFunc(gl.ONE, gl.ONE);
    crack.use({ size: [hw, hh] });
    g.draw(mesh);
    gl.blendEquation(gl.FUNC_ADD);
    g.blend('off');
    mesh.dispose();
  }

  /** Distances of the lamp, measured by the plate. */
  const span = () => {
    const s = Math.sqrt(hw * hh);
    return { near: s * mix(0.14, 1, host.opts.spot ** 1.3), far: Math.hypot(hw, hh) * 0.92 };
  };
  const scripted = (time: number, out: LithoPose): LithoPose => {
    const s = host.score, t = clamp(time, 0, s.end), { near: n, far: f } = span();
    const stow = at(s, 'stow', t);
    const spot = (u: number): [number, number] => {
      const k = at(s, 'stow', u);
      return [mix(at(s, 'x', u) * hw, home[0], k), mix(at(s, 'y', u) * hh, home[1], k)];
    };
    const [x, y] = spot(t), [px] = spot(t - 0.13), [qx] = spot(t - 0.3);
    out.x = x;
    out.y = y;
    out.z = Math.max(n * 0.6, mix(mix(n, f, at(s, 'back', t)), home[2], stow));
    out.heat = at(s, 'heat', t);
    out.sun = at(s, 'sun', t);
    out.tilt = clamp((px - x) * 0.55 - (qx - px) * 0.3, -0.4, 0.4);
    out.orbit = at(s, 'camera', t);
    return out;
  };

  /** Where the camera stands, and which way its picture runs. */
  const view = { eye: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0], ahead: [0, 0, -1] };
  function look(orbit: number, clock: number) {
    const sway = noise1(clock * 0.23, 3) * 0.012;
    const yaw = ((host.opts.turn * (1 - 0.42 * orbit)) * Math.PI) / 180 + sway, pitch = 0.085 - 0.02 * orbit;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const D = LITHO_EYE * (1 - 0.035 * orbit);
    view.ahead = [-sy * cp, -sp, -cy * cp];
    view.right = [cy, 0, -sy];
    view.up = [-sy * sp, cp, -cy * sp];
    view.eye = [target[0] - view.ahead[0] * D, target[1] - view.ahead[1] * D, -view.ahead[2] * D];
  }
  const aim = (x: number, y: number, z: number): [number, number] => {
    const a = host.width / host.height, u = ((x * 2 - 1) * a) / LITHO_EYE, v = (1 - y * 2) / LITHO_EYE;
    const d = [0, 1, 2].map((i) => view.ahead[i] + view.right[i] * u + view.up[i] * v);
    const s = (-z - view.eye[2]) / d[2];
    return [view.eye[0] + d[0] * s, view.eye[1] + d[1] * s];
  };

  const open: LithoPose = { x: 0, y: 0, z: 1, heat: 0, sun: 0, tilt: 0, orbit: 0 }, close = { ...open }, now = { ...open };

  return {
    layout(changed) {
      const o = host.opts, a = host.width / host.height;
      const any = (...k: string[]) => changed.has('*') || changed.has('size') || k.some((n) => changed.has(n));
      const tall = a < 1.12;
      let rest = home;
      disc = o.shape === 'disc';
      if (disc) {
        hw = hh = radius = tall ? Math.min(0.8 * a, 0.8) : Math.min(0.8, 0.7 * a);
        crop = a > 1 ? [1 / a, 1] : [1, a];
      } else {
        const f = tall ? 0.79 : 0.75;
        hw = f * a;
        hh = f;
        radius = 0.018;
        crop = [1, 1];
      }
      relief = 0.012 + 0.085 * o.depth;
      size = clamp(0.3 * Math.sqrt(hw * hh) * 0.3, 0.05, 0.085);
      if (tall) {
        // No room at the side: the lamp waits above the rim.
        target[0] = 0;
        target[1] = disc ? 0.06 : 0.09;
        rest = [hw * 0.42, hh + size * 2, 0.3];
      } else {
        const free = a - hw;
        target[0] = free * 0.52;
        target[1] = -0.03;
        rest = [hw + free * 0.72, hh * 0.1, 0.35];
      }
      // The lamp waits at the same place of the picture however the plate is turned.
      look(0, 0);
      home = [...aim(((rest[0] - target[0]) / a + 1) / 2, (1 - rest[1] + target[1]) / 2, rest[2]), rest[2]];
      if (any('shape', 'pieces', 'seed')) breakPlate();
      const p = host.plate('picture');
      if (any('picture', 'media')) measure(p.canvas);
      if (any('shape', 'depth', 'soft', 'grain', 'side', 'picture', 'media') || version !== p.version) throwClay(p);
      const reach: LithoReach = { hw, hh, low: size * 1.7 - hh, ...span(), aim, home, exit: o.exit, sun: 1, pose: scripted };
      look(0.4, 0);
      sim = new Sim<LithoHand>({ dt: LITHO_DT, every: 60, init: lithoHand, clone: (s) => ({ ...s }), advance: (s, t, input) => lithoHandle(s, t, input, reach) }, host.input);
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const o = host.opts;
      const p = host.plate('picture');
      if (p.version !== version) throwClay(p); // a film: new clay every frame
      const held = host.input.touches.length && sim ? sim.at(clock) : null;
      const shutter = 0.5 / 24;
      if (held && held.mode) {
        // The exposure of a hand ends now: nobody knows where it goes next.
        for (const k of ['x', 'y', 'z', 'heat', 'sun', 'tilt', 'orbit'] as const) now[k] = open[k] = close[k] = held[k];
        open.x -= held.vx * shutter; open.y -= held.vy * shutter; open.z -= held.vz * shutter; open.tilt -= held.vt * shutter;
      } else {
        const m = Math.min(t, o.exit ? host.score.end : host.score.hold);
        scripted(m, now);
        scripted(m - shutter / 2, open);
        scripted(m + shutter / 2, close);
      }
      look(now.orbit, clock);

      const heat = Math.max(0, now.heat), burn = 1 + 0.012 * noise1(clock * 7, 9) * smooth(0.5, 1, heat);
      const glow = lithoGlow(mix(980, o.kelvin, Math.min(1, heat) ** 1.6), 3400);
      // The iris closes for a lamp right behind the plate, but never quite far enough.
      const s = span(), power = 1.86 * heat ** 2.2 * burn * mix(1, 2.9, clamp((s.far - now.z) / (s.far - s.near)));
      const az = (o.side * Math.PI) / 180, slopeOf = Math.tan((o.rake * Math.PI) / 180);
      const sun = Math.max(0, now.sun);
      const aspect = host.width / host.height;
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      g.begin(null, null);
      room.use({
        relief: reliefMap, slope: slopeMap, cracks: crackMap, shards,
        eye: view.eye, right: view.right, up: view.up, ahead: view.ahead, lens: [aspect / LITHO_EYE, 1 / LITHO_EYE],
        plate: [hw, hh, radius, disc ? 1 : 0], body: [0.032, relief, -Math.log(LITHO_FLOOR), 0.25 + 0.6 * o.soft],
        broken: [0.0035, 0.09, o.pieces >= 2 ? 1 : 0, 0],
        lampA: [open.x, open.y, open.z, open.tilt], lampB: [close.x, close.y, close.z, close.tilt],
        flame: [glow[0] * power, glow[1] * power, glow[2] * power, size],
        key: [Math.sin(az), Math.cos(az), slopeOf * sun, 0.245 / Math.sin(Math.atan(slopeOf)) * smooth(0, 0.06, sun)],
        cord: linear(o.cord), texels: reliefMap.height / (2 * hh), pixel: 2 / (LITHO_EYE * host.height * (g.canvas.height / host.height)),
        bodies: still ? LITHO_LOOKS : Math.max(2, Math.round(5 * quality)),
      });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

/** Without a graphics card the plate shows its white side, then its picture. */
const lithoKit: MediaKit = (changed) => {
  const kit = mediaKit(changed);
  let shown: Parameters<typeof kit.get>[1] = '';
  let blank: HTMLCanvasElement | null = null;
  return {
    get(key, src, w, h, scale) {
      if (key === 'picture') shown = src;
      if (key !== 'from') return kit.get('picture', shown, w, h, scale);
      if (!blank) {
        blank = document.createElement('canvas');
        const c = blank.getContext('2d')!;
        c.fillStyle = '#d6d6d3';
        c.fillRect(0, 0, blank.width, blank.height);
      }
      return { canvas: blank, version: 1 };
    },
    standin: kit.standin,
  };
};

const litho = define({
  id: 'litho',
  params,
  score,
  mount,
  media: lithoKit,
  poster: 0.72,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: LITHO_LET.over,
  say: () => '',
});

export type { Piece, ScoreEdit, Key, Ease };
export { litho };
