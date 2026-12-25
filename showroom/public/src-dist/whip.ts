/**
 * 甩鏡  Whip
 * 兩張圖掛在同一個展場，鏡頭從一張甩到另一張；回程拉開看見全場，再急推回去。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { whip } from './whip';
 *   const piece = whip('#stage', { from: './before.jpg', to: './after.jpg' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 whip.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={whip} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.67:1。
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
 * 軌道　pan 搖鏡、tilt 俯仰、roll 側傾、focus 失焦、zoom 焦距、hand 手持
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 開頭是「前」、停格是「後」，都和原圖逐像素相同；中間才有展場、鏡頭變形和暗角。
 * · 用在點擊換頁時把「開始前停留」設為 0，第一格就會往反方向蓄力。
 * · 兩張圖的距離、雲台重量和快門角度一起決定拖影：距離 3 以上加快門 300°，中段幾乎只剩拖影。
 * · 拖曳就是掌鏡：慢慢拉可以看展場，甩出去會停在下一張，兩個方向都能一直甩下去。
 * · 展場是清水混凝土和天光，只有一根上漆的鋼柱；鋼柱顏色換成品牌色，甩過去的那道顏色就是它。
 *
 * 選項
 *   from         ''                    網址、<img>、<canvas>、<video>  前
 *   to           ''                    網址、<img>、<canvas>、<video>  後
 *   wait         0.9                   0–4 秒                    開始前停留
 *   way          'right'               right | left              甩的方向
 *   gap          2.4                   1.6–4 幅                  兩張圖的距離：以畫面寬度計；越遠，拖影越長
 *   weight       0.45                  0–1                       雲台重量：輕：起步快、停得脆；重：蓄力久、收得慢
 *   over         0.035                 0–0.1                     甩過頭：衝過目標多少才拉回來，以整段行程計
 *   roll         1                     0–2.5                     側傾：甩動時肩膀帶出的歪斜與弧線
 *   shutter      180                   0–360 °                   快門角度：拖影的長度，0 = 每格都清楚
 *   rolling      12                    0–30 毫秒                 捲簾快門：由上往下讀完一格的時間；越久，直線甩得越斜
 *   focus        0.6                   0–1.5                     追焦：停下時失焦多少，再來回找到焦點
 *   lights       1                     0–2                       天光：展場有多亮；兩張圖不受影響
 *   lamp         '#f4f8fb'             顏色                      天光顏色
 *   red          '#f0240a'             顏色                      鋼柱顏色：立在兩張圖之間，甩過去的那道顏色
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

/* ============================================================================ pieces/whip/hall */

/**
 * The hall is a ring of identical bays seen from its middle: raw concrete, daylight falling down the walls from a slot
 * in the roof. A picture hangs under every rib, where two bays meet; every second bay is mirrored, so the picture on
 * its left is always the first one. All lengths are in half picture heights.
 */
interface WhipPlan {
  aspect: number;
  /** Radians between pictures. */
  pitch: number;
  /** From the operator's shoulder to a picture. */
  radius: number;
  /** Half the clear width between two pictures, as seen at their distance. */
  gap: number;
  wall: number;
  /** The smaller print leaning on the wall: x, z of its foot, half width, height. */
  extra: readonly [number, number, number, number];
  /** The steel column: x, z, its turn, half of its width. */
  steel: readonly [number, number, number, number];
  /** A bench: x, z, half width, half depth. */
  seat: readonly [number, number, number, number];
  door: { x: number; half: number; top: number };
  /** Where the roof opens: the slot along the wall and the lantern over the middle. */
  slot: number;
  lantern: number;
}
const WHIP_FLOOR = -1.24;
const WHIP_ROOF = 3.1;
/** Kinds of surface, as the shader knows them. */
const WHIP_KIND = { floor: 1, roof: 2, wall: 3, dark: 4, metal: 5, room: 6, paint: 7, sky: 8, blind: 9 } as const;
/** World units that one repeat of the concrete covers. */
const WHIP_TILE = 4.8;

function whipPlan(aspect: number, pitch: number, radius: number, halfX: number): WhipPlan {
  const gap = radius * Math.max(0.12, Math.sin(Math.max(0.05, pitch / 2 - halfX)));
  const wall = radius * 1.3 + 0.6;
  return {
    aspect, pitch, radius, gap, wall, slot: 1.15, lantern: Math.min(2.7, wall * 0.25),
    extra: [-gap * 0.62, wall - 0.5, Math.min(0.95, gap * 0.3), Math.min(2.1, gap * 0.3 * 2.5)],
    steel: [gap * 0.13, radius * 0.64, 0.62, Math.min(0.3, gap * 0.15)],
    seat: [gap * 0.5, radius * 0.86, Math.min(0.62, gap * 0.26), 0.15],
    door: { x: gap * 0.86, half: Math.min(0.46, gap * 0.2), top: 0.36 },
  };
}

type WhipPoint = readonly [number, number, number];
const whipMix = (a: WhipPoint, b: WhipPoint, k: number): WhipPoint => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/** Every surface owns a rectangle of one small light map; this deals them out, row by row. */
const WHIP_MAP_W = 256;
class WhipAtlas {
  x = 0;
  y = 0;
  row = 0;
  pos: number[] = [];
  normal: number[] = [];
  spot: number[] = [];
  take(w: number, h: number) {
    if (this.x + w > WHIP_MAP_W) { this.x = 0; this.y += this.row; this.row = 0; }
    const r = { x: this.x, y: this.y, w, h };
    this.x += w;
    this.row = Math.max(this.row, h);
    return r;
  }
  /** Light the parallelogram a, a + (b - a), a + (d - a) into a rectangle whose outermost texel centres lie on its edges. */
  light(r: { x: number; y: number; w: number; h: number }, a: WhipPoint, b: WhipPoint, d: WhipPoint, n: WhipPoint) {
    const pu = 0.5 / (r.w - 1), pv = 0.5 / (r.h - 1);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const s = u ? 1 + pu : -pu, t = v ? 1 + pv : -pv;
      this.pos.push(...[0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * s + (d[i] - a[i]) * t));
      this.normal.push(...n);
      this.spot.push(r.x + u * r.w, r.y + v * r.h);
    }
  }
}

class WhipMesh {
  pos: number[] = [];
  data: number[] = []; // u, v of the concrete, kind
  lit: number[] = [];  // place in the light map, texels
  readonly atlas: WhipAtlas;
  /** From the coordinates of this mesh to those of the bay. */
  readonly place: (p: WhipPoint) => WhipPoint;
  constructor(atlas: WhipAtlas, place: (p: WhipPoint) => WhipPoint = (p) => p) {
    this.atlas = atlas;
    this.place = place;
  }
  /** `behind` is a point on the solid side. `fine` is texels of light per unit. */
  quad(a: WhipPoint, b: WhipPoint, c: WhipPoint, d: WhipPoint, kind: number, uv: readonly number[], behind: WhipPoint, fine = 4) {
    const long = (p: WhipPoint, q: WhipPoint) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
    const size = (l: number) => Math.min(96, Math.max(3, Math.round(l * fine) + 1));
    const r = this.atlas.take(size(long(a, b)), size(long(a, d)));
    this.atlas.light(r, this.place(a), this.place(b), this.place(d), this.facing(a, b, d, behind));
    const L = r.x + 0.5, R = r.x + r.w - 0.5, B = r.y + 0.5, T = r.y + r.h - 0.5;
    this.piece([a, b, c, d], kind, uv, [L, B, R, B, R, T, L, T]);
    return r;
  }
  facing(a: WhipPoint, b: WhipPoint, d: WhipPoint, behind: WhipPoint): WhipPoint {
    const [A, B, D, S] = [a, b, d, behind].map(this.place);
    const e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [D[0] - A[0], D[1] - A[1], D[2] - A[2]];
    const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
    const away = n[0] * (A[0] - S[0]) + n[1] * (A[1] - S[1]) + n[2] * (A[2] - S[2]);
    const l = (Math.hypot(n[0], n[1], n[2]) || 1) * (away < 0 ? -1 : 1);
    return [n[0] / l, n[1] / l, n[2] / l];
  }
  piece(at: readonly WhipPoint[], kind: number, uv: readonly number[], lit: readonly number[]) {
    for (const q of [0, 1, 2, 0, 2, 3]) {
      this.pos.push(...at[q]);
      this.data.push(uv[q * 2], uv[q * 2 + 1], kind);
      this.lit.push(lit[q * 2] / WHIP_MAP_W, lit[q * 2 + 1]);
    }
  }
  /** An upright box at (x, z), turned by `turn`, from `front` nearer to `back` farther than that line. */
  box(x: number, z: number, turn: number, hw: number, y0: number, y1: number, front: number, back: number, kind: number, faces = 'flrtb', fine = 4) {
    const c = Math.cos(turn), s = Math.sin(turn);
    const at = (u: number, y: number, d: number): WhipPoint => [x + u * c + d * s, y, z - u * s + d * c];
    const f = -front, b = back, mid = at(0, (y0 + y1) / 2, (b + f) / 2);
    const T = WHIP_TILE, H = T / 2;
    const side = (p: number, q: number) => [p / T, y0 / H, q / T, y0 / H, q / T, y1 / H, p / T, y1 / H];
    const flat = [-hw / T, f / H, hw / T, f / H, hw / T, b / H, -hw / T, b / H];
    if (faces.includes('f')) this.quad(at(-hw, y0, f), at(hw, y0, f), at(hw, y1, f), at(-hw, y1, f), kind, side(-hw, hw), mid, fine);
    if (faces.includes('l')) this.quad(at(-hw, y0, b), at(-hw, y0, f), at(-hw, y1, f), at(-hw, y1, b), kind, side(b, f), mid, fine);
    if (faces.includes('r')) this.quad(at(hw, y0, f), at(hw, y0, b), at(hw, y1, b), at(hw, y1, f), kind, side(f, b), mid, fine);
    if (faces.includes('t')) this.quad(at(-hw, y1, f), at(hw, y1, f), at(hw, y1, b), at(-hw, y1, b), kind, flat, mid, fine);
    if (faces.includes('b')) this.quad(at(-hw, y0, f), at(hw, y0, f), at(hw, y0, b), at(-hw, y0, b), kind, flat, mid, fine);
  }
  attributes(rows: number): Record<string, Attribute> {
    return {
      pos: { size: 3, data: new Float32Array(this.pos) },
      data: { size: 3, data: new Float32Array(this.data) },
      lit: { size: 2, data: Float32Array.from(this.lit, (v, i) => (i % 2 ? v / rows : v)) },
    };
  }
}
const whipSlots = ['pos', 'data', 'lit'] as const;
const whipBakeSlots = ['pos', 'normal', 'spot'] as const;

/** A flat print with its edge. `data` runs -1..1 over the printed area and a little past the edge, so the shader can soften it. */
const WHIP_RIM = 0.02;
const WHIP_PAST = 0.06;

/** What blocks light, as upright boxes: x, z, turn, half width, near, far, foot, head; 1 where it is painted. */
type WhipBlock = readonly [number, number, number, number, number, number, number, number, number];
const WHIP_BLOCKS = 13;

function whipHall(p: WhipPlan) {
  const { aspect, pitch, radius, wall: W, slot, lantern } = p;
  const h = pitch / 2, t = Math.tan(h), e = W * t;
  const atlas = new WhipAtlas();
  const blocks: WhipBlock[] = [];

  /* ---- one bay ---- */
  const m = new WhipMesh(atlas);
  const F = WHIP_FLOOR, R = WHIP_ROOF, T = WHIP_TILE, H = T / 2;
  // Floor and roof: the slice of the ring that belongs to this bay, over a rectangle of light.
  for (const [y, z0, z1, kind, scale, fine] of [[F, 0.3, W, WHIP_KIND.floor, 1.7, 96], [R, lantern * 0.8, W - slot, WHIP_KIND.roof, 1, 72]] as const) {
    const rect = atlas.take(fine, Math.round(fine * 0.72));
    atlas.light(rect, [-e, y, 0], [e, y, 0], [-e, y, W], [0, y < 0 ? 1 : -1, 0]);
    const n = 6;
    for (let i = 0; i < n; i++) {
      const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n;
      const at = [[-a * t, a], [a * t, a], [b * t, b], [-b * t, b]] as const;
      m.piece(at.map(([x, z]) => [x, y, z] as const), kind, at.flatMap(([x, z]) => [x / T / scale, z / H / scale]),
        at.flatMap(([x, z]) => [rect.x + 0.5 + (x / e * 0.5 + 0.5) * (rect.w - 1), rect.y + 0.5 + (z / W) * (rect.h - 1)]));
    }
  }
  // The wall, one light map around a doorway. It goes on behind the slot, up into the light well.
  const { x, half, top } = p.door, l = x - half, r = x + half, up = R + 0.5;
  {
    const rect = atlas.take(96, 48);
    atlas.light(rect, [-e, F, W], [e, F, W], [-e, up, W], [0, 0, -1]);
    for (const [x0, y0, x1, y1] of [[-e, F, l, up], [r, F, e, up], [l, top, r, up]]) {
      const at = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const;
      m.piece(at.map(([X, Y]) => [X, Y, W] as const), WHIP_KIND.wall, at.flatMap(([X, Y]) => [X / T, (Y - F) / H]),
        at.flatMap(([X, Y]) => [rect.x + 0.5 + (X / e * 0.5 + 0.5) * (rect.w - 1), rect.y + 0.5 + ((Y - F) / (up - F)) * (rect.h - 1)]));
    }
  }
  const none = [0, 0, 0, 0, 0, 0, 0, 0];
  m.piece([[-e, up, W], [e, up, W], [e - slot * t, up, W - slot], [slot * t - e, up, W - slot]], WHIP_KIND.sky, [0, 1, 0, 1, 0, 0, 0, 0], none);
  // The next room is lit by its own roof; the shader knows that light by height alone.
  const deep = W + 2.6, far = half + 1.8;
  const room = (a: WhipPoint, b: WhipPoint, c: WhipPoint, d: WhipPoint, shade: number) => m.piece([a, b, c, d], WHIP_KIND.room, [a, b, c, d].flatMap((q) => [shade, q[1]]), none);
  room([x - far, F, deep], [x + far, F, deep], [x + far, 1.6, deep], [x - far, 1.6, deep], 1);
  room([x - far, F, W], [x + far, F, W], [x + far, F, deep], [x - far, F, deep], 0.42);
  for (const s of [-1, 1]) {
    room([x + s * half, F, W], [x + s * half, F, W + 0.3], [x + s * half, top, W + 0.3], [x + s * half, top, W], s < 0 ? 0.5 : 0.75);
    room([x + s * far, F, W], [x + s * far, F, deep], [x + s * far, 1.6, deep], [x + s * far, 1.6, W], 0.8);
  }
  room([l, top, W], [r, top, W], [r, top, W + 0.3], [l, top, W + 0.3], 0.2);
  // Beams across the bay; half a rib on either side, on its pilaster.
  for (const k of [0.4, 0.62, 0.84]) {
    const z = (W - slot) * k;
    m.box(0, z, 0, z * t, R - 0.42, R + 0.01, 0.13, 0.13, WHIP_KIND.roof, 'fb', 3);
    blocks.push([0, z, 0, z * t, 0.13, 0.13, R - 0.42, R, 0]);
  }
  for (const s of [-1, 1]) {
    const z = (W - 1) / 2 + 1, a = h * s;
    m.box(Math.sin(a) * z / Math.cos(h), Math.cos(a) * z / Math.cos(h), a, 0.17, R - 0.6, up, (W - 1) / 2 / Math.cos(h), (W - 1) / 2 / Math.cos(h), WHIP_KIND.roof, 'flrb', 3);
    blocks.push([Math.sin(a) * z / Math.cos(h), Math.cos(a) * z / Math.cos(h), a, 0.17, (W - 1) / 2 / Math.cos(h), (W - 1) / 2 / Math.cos(h), R - 0.6, R + 0.5, 0]);
    const q = W / Math.cos(h) - 0.2;
    m.box(Math.sin(a) * q, Math.cos(a) * q, a, 0.3, F, R, 0.2, 0.2, WHIP_KIND.wall, 'flr', 4);
  }
  // The column: an H section, painted. The one thing in the room that is.
  const [cx, cz, turn, cw] = p.steel, cs = Math.cos(turn), sn = Math.sin(turn);
  for (const s of [-1, 1]) {
    const X = cx + sn * cw * 0.9 * s, Z = cz + cs * cw * 0.9 * s;
    m.box(X, Z, turn, cw, F, R, 0.018, 0.018, WHIP_KIND.paint, 'flr', 5);
    blocks.push([X, Z, turn, cw, 0.018, 0.018, F, R, 1]);
  }
  m.box(cx, cz, turn, 0.014, F, R, cw * 0.88, cw * 0.88, WHIP_KIND.paint, 'lr', 5);
  blocks.push([cx, cz, turn, 0.014, cw * 0.88, cw * 0.88, F, R, 1]);
  m.box(cx, cz, turn, cw * 1.35, F, F + 0.03, cw * 1.35, cw * 1.35, WHIP_KIND.paint, 'flrt', 5);
  // A bench, for scale.
  const [bx, bz, bw, bd] = p.seat;
  m.box(bx, bz, 0, bw, F + 0.2, F + 0.3, bd, bd, WHIP_KIND.dark, 'flrtb', 6);
  for (const k of [-0.78, 0.78]) m.box(bx + bw * k, bz, 0, 0.03, F, F + 0.2, bd * 0.8, bd * 0.8, WHIP_KIND.dark, 'flr', 6);
  blocks.push([bx, bz, 0, bw, bd, bd, F + 0.14, F + 0.3, 0]);

  /* ---- prints ---- */
  const prints = new WhipMesh(atlas);
  /** Corners of the printed area; what is drawn reaches a little past them. */
  const sheet = (mesh: WhipMesh, a: WhipPoint, b: WhipPoint, d: WhipPoint, hw: number, hh: number, behind: WhipPoint) => {
    const at = (u: number, v: number): WhipPoint => { const q = whipMix(a, b, u); return [q[0] + (d[0] - a[0]) * v, q[1] + (d[1] - a[1]) * v, q[2] + (d[2] - a[2]) * v]; };
    const pu = WHIP_PAST / hw / 2, pv = WHIP_PAST / hh / 2;
    const rect = atlas.take(24, 16);
    atlas.light(rect, mesh.place(a), mesh.place(b), mesh.place(d), mesh.facing(a, b, d, behind));
    const lit = (u: number, v: number) => [rect.x + 0.5 + Math.min(1, Math.max(0, u)) * (rect.w - 1), rect.y + 0.5 + Math.min(1, Math.max(0, v)) * (rect.h - 1)];
    const [u0, u1, v0, v1] = [-pu, 1 + pu, -pv, 1 + pv];
    mesh.piece([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], 0, [u0, v0, u1, v0, u1, v1, u0, v1], [lit(u0, v0), lit(u1, v0), lit(u1, v1), lit(u0, v1)].flat());
  };
  const [ex, ez, ew, eh] = p.extra, foot = F + 0.05, lean = 0.13 * eh;
  sheet(prints, [ex - ew, foot, ez], [ex + ew, foot, ez], [ex - ew, foot + eh, ez + lean], ew, eh / 2, [ex, foot, ez + 5]);
  // Its back and sides, and the two blocks it stands on.
  for (const s of [-1, 1]) {
    const X = ex + (ew + WHIP_RIM) * s;
    m.quad([X, foot, ez], [X, foot, ez + 0.06], [X, foot + eh, ez + lean + 0.06], [X, foot + eh, ez + lean], WHIP_KIND.metal, none, [ex, 0, ez], 4);
    m.box(ex + ew * 0.7 * s, ez + 0.05, 0, 0.07, F, foot - 0.01, 0.09, 0.09, WHIP_KIND.dark, 'flrt', 6);
  }
  blocks.push([ex, ez + lean * 0.6, 0, ew, 0.05, 0.05, foot, foot + eh, 0]);

  /* ---- the picture under a rib, drawn facing the middle and turned into place ---- */
  const cos = Math.cos(h), sin = Math.sin(h);
  const box = new WhipMesh(atlas, ([X, Y, Z]) => [X * cos + Z * sin, Y, -X * sin + Z * cos]);
  const w = aspect, rim = WHIP_RIM;
  for (const s of [-1, 1]) {
    box.box(w * 0.72 * s, radius + 0.06, 0, 0.011, 1, R - 0.55, 0.011, 0.011, WHIP_KIND.dark, 'flr', 2);
    blocks.push([sin * radius * s, cos * radius, h * s, w + rim, 0, 0.1, -1 - rim, 1 + rim, 0]);
  }
  box.box(0, radius, 0, w + rim, -1 - rim, 1 + rim, -0.002, 0.1, WHIP_KIND.metal, 'lrtb', 3);
  box.piece([[-w, -1, radius + 0.002], [w, -1, radius + 0.002], [w, 1, radius + 0.002], [-w, 1, radius + 0.002]], WHIP_KIND.blind, none, none);
  const front = new WhipMesh(atlas, box.place);
  sheet(front, [-w, -1, radius], [w, -1, radius], [-w, 1, radius], w, 1, [0, 0, radius + 5]);

  const rows = atlas.y + atlas.row;
  return {
    bay: m.attributes(rows), box: box.attributes(rows), front: front.attributes(rows), leaning: prints.attributes(rows),
    map: { width: WHIP_MAP_W, height: rows },
    bake: {
      pos: { size: 3, data: new Float32Array(atlas.pos) }, normal: { size: 3, data: new Float32Array(atlas.normal) },
      spot: { size: 2, data: Float32Array.from(atlas.spot, (v, i) => (v / (i % 2 ? rows : WHIP_MAP_W)) * 2 - 1) },
    } satisfies Record<string, Attribute>,
    blocks,
  };
}

/* ========================================================================= pieces/whip/shaders */

/** Bay to world to the wide view that everything is first drawn into. */
const whipCamera = `
uniform vec4 turn;            // cos, sin of the bay, mirrored or not
uniform vec3 eye;
uniform mat3 axes;
uniform vec4 window;          // the view: lowest and highest tangent, x and y
vec3 seen(vec3 p) {
  p.x *= turn.z;
  vec3 w = vec3(p.x * turn.x + p.z * turn.y, p.y, -p.x * turn.y + p.z * turn.x) - eye;
  return w * axes;
}
vec4 project(vec3 v) {
  vec2 k = 2.0 / (window.zw - window.xy);
  return vec4((v.xy - window.xy * v.z) * k - v.z, v.z * 1.002 - 0.1, v.z);
}`;

const whipHallVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 pos;
layout(location = 1) in vec3 data;
layout(location = 2) in vec2 lit;
out vec3 what;
out vec2 spot;
out vec3 at;                  // in the bay
out vec3 ray;                 // from the lens, across the hall
${whipCamera}
void main() {
  at = pos;
  what = data;
  spot = lit;
  // The floor was poured in one go: its cuts take no notice of the bays.
  if (abs(data.z - 1.0) < 0.5) { vec2 q = vec2(pos.x * turn.z, pos.z); q = vec2(q.x * turn.x + q.y * turn.y, q.y * turn.x - q.x * turn.y); what.xy = vec2(q.x * 0.921 - q.y * 0.389, q.x * 0.389 + q.y * 0.921) / vec2(8.2, 4.1) + 0.31; }
  vec3 v = seen(pos);
  ray = axes * v;
  gl_Position = project(v);
}`;

/** Raw concrete under daylight. The soft light is in the map; the sun, whose edges are hard, is worked out here. */
const whipHallFrag = `#version 300 es
precision highp float;
in vec3 what;
in vec2 spot;
in vec3 at;
in vec3 ray;
uniform vec4 turn;
uniform sampler2D stone;      // reflectance: wall, floor, roof
uniform sampler2D light;      // daylight, and light that has touched the paint
uniform vec3 lamp;            // colour and strength of the day
uniform vec3 beam;            // the same of the sun
uniform vec3 red;
uniform vec4 sun;             // the way its light goes, across the bay (x, z); height lost per unit; half the opening it comes through
uniform vec4 gate;            // that opening: middle, and the way one of its sides runs
uniform vec4 steel;           // the column: x, z, turn, half width
uniform vec4 seat;            // the bench: x, z, half width, half depth
uniform float wall;           // its distance
out vec4 o;
const float FLOOR = ${WHIP_FLOOR.toFixed(2)}, ROOF = ${WHIP_ROOF.toFixed(2)};
float inside(float d, float w) { return clamp(0.5 - d / w, 0.0, 1.0); }
void main() {
  vec2 dx = dFdx(what.xy), dy = dFdy(what.xy);
  vec3 across = dFdx(ray), up = dFdy(ray);
  if (what.z > 8.5) { o = vec4(0.0, 0.0, 0.0, 1.0); return; } // behind a print: only there to hide the wall
  vec3 s = textureLod(stone, what.xy, max(0.0, log2(max(length(dx * vec2(1024.0, 512.0)), length(dy * vec2(1024.0, 512.0)))) - 0.6)).rgb;
  vec2 e = textureLod(light, spot, 0.0).rg;
  int kind = int(what.z + 0.5);
  vec3 n = normalize(cross(across, up));
  if (dot(n, ray) > 0.0) n = -n;
  float size = max(length(abs(across) + abs(up)), 1e-4), glance = clamp(1.0 + ray.y / length(ray), 0.0, 1.0);

  /* Follow the light back to the opening in the roof: a square of three by three panes. */
  float fall = ROOF - at.y, away = fall / sun.z;
  vec2 q = at.xz - sun.xy * away - gate.xy;
  q = vec2(dot(q, gate.zw), dot(q, vec2(gate.w, -gate.z)));
  float w = 0.012 + 0.012 * length(vec2(fall, away)) + size;
  vec2 pane = abs(fract(q / sun.w * 1.5 + 0.5) - 0.5) * sun.w / 1.5;
  vec2 bar = sun.w / 3.0 - pane;
  float hit = inside(max(abs(q.x), abs(q.y)) - sun.w, w) * inside(0.055 - bar.x, w) * inside(0.055 - bar.y, w);
  if (hit > 0.0) {
    vec2 local = vec2(sun.x * turn.z, sun.y);
    vec3 to = -normalize(vec3(local.x * turn.x + local.y * turn.y, -sun.z, local.y * turn.x - local.x * turn.y));
    hit *= max(0.0, dot(n, to));
    vec2 d = at.xz - steel.xy, u = vec2(cos(steel.z), -sin(steel.z)), v = vec2(-u.y, u.x);
    vec2 dl = vec2(dot(sun.xy, u), dot(sun.xy, v)), pl = vec2(dot(d, u), dot(d, v));
    float along = dot(d, sun.xy);
    // Both flanges stand in the way; on the column itself only the nearer one does.
    for (int i = 0; i < 2; i++) {
      float side = float(i) * 1.8 - 0.9, k = (pl.y - side * steel.w) / dl.y;
      if (k > 0.03) hit *= 1.0 - inside(abs(pl.x - dl.x * k) - steel.w, 0.012 + 0.012 * k + size);
    }
    float over = (FLOOR + 0.25 - at.y) / sun.z;
    if (over > 0.0) { vec2 b = abs(at.xz - sun.xy * over - seat.xy) - seat.zw - 0.03; hit *= 1.0 - inside(max(b.x, b.y), 0.03 + size); }
  }
  vec3 day = lamp * e.x + red * e.y + beam * hit;
  vec3 c;
  if (kind == 1) {
    // Floated, sealed, walked on: seen edge on it gives back a soft copy of the bright wall.
    float g = glance * glance, up_ = (wall - at.z) * max(-ray.y, 0.02) / max(length(ray.xz), 0.1);
    float seen = 0.10 + 0.8 * exp(min((FLOOR + up_ - ROOF) * 0.7, 0.0));
    c = day * s.g + lamp * seen * (0.02 + 0.40 * g * g * g) * smoothstep(0.10, 0.34, s.g);
  }
  else if (kind == 2) c = day * s.b;
  else if (kind == 3) c = day * s.r;
  else if (kind == 4) c = day * 0.035;
  else if (kind == 5) c = day * 0.42;
  else if (kind == 7) c = red * (lamp * e.x * 1.25 + beam * hit * 0.34) * (0.62 + 1.6 * textureLod(stone, what.xy * vec2(1.7, 0.6), 4.5).g) + day * 0.018;
  else if (kind == 8) c = lamp * (0.9 + 0.3 * what.y);
  else c = lamp * what.x * (0.42 + 0.34 * smoothstep(FLOOR, 1.2, what.y));
  o = vec4(c, 1.0);
}`;

/** A print: the picture, its aluminium edge, and coverage of its own, because long edges a hair off level step. */
const whipPrintFrag = `#version 300 es
precision highp float;
in vec3 what;
in vec2 spot;
uniform sampler2D pic;
uniform sampler2D light;
uniform vec4 crop;            // part of the picture: offset, size; a negative width reads it mirrored
uniform float hollow;
uniform vec4 edge;            // width of the rim in print widths and heights; how much of the room's light it takes; stretch of a pixel sideways
uniform vec3 lamp;
out vec4 o;
void main() {
  vec2 uv = what.xy;
  vec2 dx = dFdx(uv), dy = dFdy(uv), w = max(fwidth(uv), 1e-6);
  vec2 past = abs(uv - 0.5) - 0.5;
  vec2 in_ = clamp(0.5 - past / w, 0.0, 1.0), on = clamp(0.5 - (past - edge.xy) / w, 0.0, 1.0);
  vec2 at = crop.xy + vec2(crop.z < 0.0 ? 1.0 - uv.x : uv.x, 1.0 - uv.y) * abs(crop.zw);
  dx *= abs(crop.zw); dy *= abs(crop.zw);
  if (hollow > 0.5 && max(past.x, past.y) < -0.02) { o = vec4(0.0, 0.0, 0.0, 1.0); return; } // the exposure reads this part from the plate
  vec3 c;
  // Sideways the view may be several times coarser than upwards: average across the width of a pixel.
  vec2 full = vec2(textureSize(pic, 0));
  float lod = log2(max(length(dy * full), 0.5 * length(dx * full)));
  if (edge.w < 1.6) c = textureLod(pic, at, lod).rgb;
  else c = (textureLod(pic, at - dx * 0.25, lod).rgb + textureLod(pic, at + dx * 0.25, lod).rgb) * 0.5;
  float e = textureLod(light, spot, 0.0).r;
  c *= mix(vec3(1.0), lamp * min(1.0, 0.45 + e * 0.8), edge.z);
  o = vec4(mix(lamp * e * 0.42, c, in_.x * in_.y), on.x * on.y);
}`;

/** The concrete, once: r = walls cast in panels, g = floated floor, b = board-marked roof. One tile, twice as wide as high. */
const whipStoneFrag = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
float h(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n(vec2 p, vec2 k) { // value noise that repeats after k cells
  p *= k;
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  vec2 a = mod(i, k), b = mod(i + 1.0, k);
  vec2 s = k.yx * 7.13;
  return mix(mix(h(a + s), h(vec2(b.x, a.y) + s), f.x), mix(h(vec2(a.x, b.y) + s), h(b + s), f.x), f.y);
}
float cloud(vec2 p, vec2 k) { return n(p, k) * 0.5 + n(p, k * 2.0) * 0.26 + n(p, k * 4.0) * 0.14 + n(p, k * 8.0) * 0.1; }
void main() {
  // Walls: panels of 2.4 by 1.2, four tie holes each, every panel from another pour.
  vec2 q = uv * vec2(2.0, 2.0), id = floor(q), f = fract(q);
  vec2 d = min(f, 1.0 - f) * vec2(2.4, 1.2);
  float tone = (h(id + 3.0) - 0.5) * 0.10;
  float blot = cloud(uv, vec2(6.0, 3.0)), run = n(uv, vec2(90.0, 3.0)), fine = n(uv, vec2(512.0, 256.0));
  float wall = 0.47 + tone + (blot - 0.5) * 0.30 + (run - 0.5) * 0.05 * smoothstep(0.2, 0.9, blot) + (fine - 0.5) * 0.05;
  wall *= 1.0 - 0.10 * smoothstep(0.62, 0.72, n(uv + 0.3, vec2(9.0, 7.0))) * n(uv, vec2(40.0, 20.0));
  float joint = min(d.x, d.y);
  wall *= 1.0 - 0.62 * smoothstep(0.012, 0.004, joint);
  wall *= 1.0 + 0.12 * smoothstep(0.05, 0.015, joint) * n(uv, vec2(30.0, 16.0));
  vec2 tie = abs(f - 0.5) * vec2(2.4, 1.2) - vec2(0.78, 0.33);
  float t = length(tie);
  wall *= 1.0 - 0.72 * smoothstep(0.032, 0.022, t) * (0.65 + 0.35 * smoothstep(0.02, -0.02, (f.y - 0.5) * 1.2 - sign(f.y - 0.5) * 0.33));
  float bubble = n(uv + 0.17, vec2(300.0, 150.0));
  wall *= 1.0 - 0.35 * smoothstep(0.90, 0.97, bubble) * smoothstep(0.45, 0.65, n(uv, vec2(12.0, 6.0)));
  // Floor: clouds left by the trowel, wear, a saw cut every half tile.
  float sweep = cloud(uv + 0.02 * n(uv, vec2(8.0, 4.0)), vec2(5.0, 3.0)), wear = cloud(uv + 0.5, vec2(20.0, 10.0));
  float floor_ = 0.235 + (sweep - 0.5) * 0.17 + (wear - 0.5) * 0.10 + (fine - 0.5) * 0.03;
  float cut = min(abs(fract(uv.x * 2.0) - 0.5) * 4.08, abs(uv.y - 0.5) * 4.08);
  floor_ *= 1.0 - 0.75 * smoothstep(0.014, 0.006, cut);
  // Roof: boards.
  float row = uv.y * 16.0, board = floor(row), seam = min(fract(row), 1.0 - fract(row));
  float roof = 0.40 + (h(vec2(board, 5.0)) - 0.5) * 0.12 + (n(uv, vec2(24.0, 256.0)) - 0.5) * 0.10 + (blot - 0.5) * 0.14;
  roof *= 1.0 - 0.4 * smoothstep(0.08, 0.02, seam);
  o = vec4(wall, floor_, roof, 1.0);
}`;

const whipBakeVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 pos;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec2 spot;
out vec3 at;
out vec3 facing;
void main() { at = pos; facing = normal; gl_Position = vec4(spot, 0.0, 1.0); }`;

/**
 * The light of the hall, gathered once per layout: straight from the slot along the wall and from the lantern over the
 * middle, with real shadows, then once more from whatever those two light up. r = daylight, g = light off the paint.
 */
const whipBakeFrag = `#version 300 es
precision highp float;
in vec3 at;
in vec3 facing;
uniform vec4 where[${WHIP_BLOCKS}];   // blocks: x, z, cos and sin of the turn
uniform vec4 size[${WHIP_BLOCKS}];    // near, far, foot, head
uniform vec2 more[${WHIP_BLOCKS}];    // half width, painted or not
uniform vec4 room;            // distance of the wall, depth of the slot, size of the lantern, tangent of half a bay
uniform vec3 door;            // x, half width, top
uniform vec4 steel;           // the column
out vec4 o;
const float FLOOR = ${WHIP_FLOOR.toFixed(3)}, ROOF = ${WHIP_ROOF.toFixed(3)}, PI = 3.14159265;
/* The nearest block along a ray, or 1e4. */
float strike(vec3 p, vec3 d, out float red) {
  float near = 1e4;
  red = 0.0;
  for (int i = 0; i < ${WHIP_BLOCKS}; i++) {
    vec4 a = where[i], b = size[i];
    vec2 u = vec2(a.z, -a.w), v = vec2(-u.y, u.x), r = p.xz - a.xy;
    vec3 q = vec3(dot(r, u), p.y, dot(r, v)), e = vec3(dot(d.xz, u), d.y, dot(d.xz, v));
    e += vec3(lessThan(abs(e), vec3(1e-5))) * 2e-5;
    vec3 k0 = (vec3(-more[i].x, b.z, -b.x) - q) / e, k1 = (vec3(more[i].x, b.w, b.y) - q) / e;
    vec3 lo = min(k0, k1), hi = max(k0, k1);
    float s = max(lo.x, max(lo.y, lo.z)), f = min(hi.x, min(hi.y, hi.z));
    if (f > max(s, 0.0) && f > 0.004 && s < near) { near = max(s, 0.0); red = more[i].y; }
  }
  return near;
}
/* The neighbouring bays are mirror images: fold a point or a direction over the seam between them. */
vec3 fold(vec3 p, float side) {
  vec2 n = normalize(vec2(side, -room.w));
  p.xz -= 2.0 * dot(p.xz, n) * n;
  return p;
}
/* Every ray goes through one loop, written out once: compilers that unroll have little to chew on. */
const int SLOT = 60, LANTERN = 28, ROUND = 40;
void main() {
  vec3 n = normalize(facing), p = at + n * 0.012;
  if (abs(p.x) > p.z * room.w) { float s = p.x < 0.0 ? -1.0 : 1.0; p = fold(p, s); n = fold(n, s); }
  vec3 t = normalize(abs(n.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)), b = normalize(cross(n, t));
  t = cross(b, n);
  float day = 0.0, hue = 0.0, W = room.x, across = (W - room.y * 0.5) * room.w;
  for (int i = 0; i < SLOT + LANTERN + ROUND; i++) {
    vec3 d;
    float give, far = 1e4;
    if (i < SLOT + LANTERN) {
      vec3 l;
      float much;
      if (i < SLOT) { // the slot, in this bay and in both neighbours
        float bay = floor(float(i) / 20.0) - 1.0, k = float(i) - (bay + 1.0) * 20.0;
        l = vec3(((k + 0.5) / 10.0 - 1.0) * across, ROOF + 0.2, W - room.y * (0.15 + 0.7 * fract(k * 0.618034)));
        if (abs(bay) > 0.5) l = fold(l, bay);
        much = 1.35 * across * 2.0 * room.y / 20.0;
      } else {
        float k = float(i - SLOT), a = k * 2.39996, r = sqrt((k + 0.5) / 28.0) * room.z;
        l = vec3(cos(a) * r, ROOF, sin(a) * r);
        much = 0.46 * PI * room.z * room.z / 28.0;
      }
      d = l - p;
      float r2 = dot(d, d);
      give = d.y > 0.0 ? dot(n, d) * d.y / (r2 * r2 + 0.1) * much : 0.0;
      far = sqrt(r2);
      d /= far;
    } else { // second bounce, from surfaces whose own light is known well enough
      float k = float(i - SLOT - LANTERN), a = k * 2.39996, r = sqrt((k + 0.5) / 40.0);
      d = t * cos(a) * r + b * sin(a) * r + n * sqrt(1.0 - r * r);
      give = 0.85 / 40.0;
    }
    if (give <= 0.0) continue;
    vec3 q = p;
    float red = 0.0, s = 1e4;
    for (int k = 0; k < 2; k++) {
      s = strike(q, d, red);
      float side = d.x < 0.0 ? -1.0 : 1.0, rate = abs(d.x) - room.w * d.z;
      if (rate < 1e-4 || k == 1) break;
      if (min(s, far) < (room.w * q.z - side * q.x) / rate) break;
      q = fold(q, side);
      d = fold(d, side);
    }
    if (i < SLOT + LANTERN) { day += s < far - 0.01 ? 0.0 : give; continue; }
    float down = d.y < 0.0 ? (FLOOR - q.y) / d.y : 1e4, high = d.y > 0.0 ? (ROOF - q.y) / d.y : 1e4, wall = d.z > 0.0 ? (W - q.z) / d.z : 1e4;
    float next = min(min(down, high), wall);
    vec3 h = q + d * min(next, 100.0);
    float seen;
    if (s < next) seen = red > 0.5 ? 0.06 : 0.14;
    else if (next > 9e3) seen = 0.2;
    else if (next == wall) seen = abs(h.x - door.x) < door.y && h.y < door.z ? 0.75 : 0.11 + 0.62 * exp((h.y - ROOF) * 0.55);
    else if (next == down) seen = 0.17;
    else seen = h.z > W - room.y || dot(h.xz, h.xz) < room.z * room.z ? 0.0 : 0.10;
    day += seen * give;
  }
  // The paint, as a tall strip: the nearest stretch of it does most of the work.
  vec3 post = vec3(steel.x, clamp(p.y, FLOOR, ROOF), steel.y) - p;
  post.y *= 0.5;
  float q2 = dot(post, post) + 0.03;
  hue = max(0.0, dot(post / sqrt(q2), n) + 0.1) * steel.w * 0.34 / (sqrt(q2) * (0.5 + sqrt(q2)));
  o = vec4(day, hue, 0.0, 1.0);
}`;

/** Between two samples of the exposure the view is averaged along its own way, so that no step shows in a streak. */
const whipCombFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D view;
uniform vec4 window;          // lowest tangent, size
uniform vec2 tangent;         // half the frame at this moment
uniform mat3 v1;
uniform float stride;         // half the time between two samples
out vec4 o;
void main() {
  vec2 e = window.xy + uv * window.zw;
  vec3 d = v1 * vec3(e / tangent, 1.0);
  vec2 way = (d.xy - e * d.z) * stride / window.zw;
  // A tent, two steps wide: neighbours overlap, so a turn that speeds up leaves no gaps between them.
  vec3 c = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float k = (float(i) + 0.5) / 4.0 - 1.0;
    c += textureLod(view, uv + way * k * 2.0, 0.0).rgb * (1.0 - abs(k));
  }
  o = vec4(c / 4.0, 1.0);
}`;

/** The exposure: every pixel follows its own path through the drawn view while the shutter is open. */
const WHIP_MOST = 64;
const whipFilmFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D view;       // the hall, linear light, drawn once per frame, wider than the frame
uniform sampler2D plate;      // the picture in front of the lens, for frames sharp enough to need it
uniform mat3 v0, v1, v2;      // frame to view, as a quadratic in time
uniform mat3 p0, p1, p2;      // frame to picture
uniform vec4 window;          // the view: lowest tangent, one over its size
uniform vec2 px;              // one over the size of the frame in pixels
uniform vec4 time;            // shutter, read-out, both as shares of the window -1..1; samples; share of the plate
uniform vec4 lens;            // barrel, blur radius x, y, vignette
uniform vec2 loose;           // how far a sample may stray, along its way and across the lens: only where samples lie apart, or edges fray
uniform float crisp;          // slow enough to care about single pixels
uniform float level;          // out of focus, a coarser copy will do for each sample
out vec4 o;
${glslKit}
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
/* Catmull-Rom in five reads: a picture that drifts by less than a pixel keeps its small print. */
vec3 fine(vec2 at) {
  vec2 size = vec2(textureSize(plate, 0));
  vec2 q = at * size - 0.5;
  vec2 i = floor(q), f = q - i;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w = w1 + w2;
  vec2 a = (i - 0.5) / size, b = (i + 0.5 + w2 / w) / size, c = (i + 2.5) / size;
  vec4 sum = vec4(textureLod(plate, b, 0.0).rgb, 1.0) * w.x * w.y;
  sum += vec4(textureLod(plate, vec2(b.x, a.y), 0.0).rgb, 1.0) * w.x * w0.y;
  sum += vec4(textureLod(plate, vec2(b.x, c.y), 0.0).rgb, 1.0) * w.x * w3.y;
  sum += vec4(textureLod(plate, vec2(a.x, b.y), 0.0).rgb, 1.0) * w0.x * w.y;
  sum += vec4(textureLod(plate, vec2(c.x, b.y), 0.0).rgb, 1.0) * w3.x * w.y;
  return clamp(sum.rgb / sum.a, 0.0, 1.0);
}
void main() {
  vec2 p = uv * 2.0 - 1.0;
  float r2 = dot(p, p) * 0.5;
  p *= 1.0 + lens.x * (r2 - 0.25);
  float n = time.z;
  int count = int(n + 0.5);
  float j = count > 1 ? grain(gl_FragCoord.xy) : 0.5, l = 0.5 + (j - 0.5) * loose.y;
  float row = -p.y * time.y;
  vec3 sum = vec3(0.0);
  vec2 spin = vec2(cos(l * 6.2832), sin(l * 6.2832));
  for (int i = 0; i < ${WHIP_MOST}; i++) {
    if (i >= count) break;
    float s = float(i);
    float t = row + time.x * (2.0 * (s + 0.5 + (j - 0.5) * loose.x) / n - 1.0);
    // A golden-angle spiral over the lens, unrelated to the order in time.
    vec3 q = vec3(p, 1.0);
    if (lens.z > 0.0) {
      spin = vec2(spin.x * -0.737369 - spin.y * 0.675490, spin.x * 0.675490 + spin.y * -0.737369);
      q.xy += spin * sqrt(fract(s * 0.618034 + l)) * lens.yz;
    }
    // The picture itself comes straight from its plate while the camera is slow enough to read it; the room around it from the view.
    float w = 0.0;
    vec3 c = vec3(0.0);
    if (time.w > 0.0) {
      vec3 h = p0 * q + t * (p1 * q + t * (p2 * q));
      vec2 m = h.xy / h.z;
      vec2 in_ = clamp((1.0 - abs(m)) * 0.5 / px + 0.5, 0.0, 1.0);
      w = time.w * in_.x * in_.y;
      if (w > 0.0) {
        vec2 at = vec2(m.x, -m.y) * 0.5 + 0.5;
        vec3 print = crisp < 1.0 ? textureLod(plate, at, level).rgb : vec3(0.0);
        if (crisp > 0.0) print = mix(print, fine(at), crisp);
        c = print * w;
      }
    }
    if (w < 1.0) {
      vec3 e = v0 * q + t * (v1 * q + t * (v2 * q));
      c += textureLod(view, (e.xy / e.z - window.xy) * window.zw, level).rgb * (1.0 - w);
    }
    sum += c;
  }
  vec3 c = sum / n;
  c *= 1.0 - lens.w * r2 * r2;
  // More than white: the hue goes last, and slowly.
  float top = max(c.r, max(c.g, c.b));
  if (top > 1.0) c = mix(c / top, vec3(1.0), 1.0 - 1.0 / (1.0 + 0.12 * (top - 1.0)));
  o = vec4(toSrgb(c) + dither(gl_FragCoord.xy), 1.0);
}`;

const whipRestFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D plate;
out vec4 o;
${glslKit}
void main() { o = vec4(toSrgb(texture(plate, vec2(uv.x, 1.0 - uv.y)).rgb), 1.0); }`;

/* =================================================================================== core/rand */

/** Deterministic randomness. Nothing in Overshoot calls Math.random: same seed, same film. */

/** Hash up to three numbers to 0..1. Stateless, so any frame can ask in any order. */
function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul((a * 1000) | 0, 0x9e3779b1) ^ Math.imul((b * 1000) | 0, 0x85ebca6b) ^ Math.imul((c * 1000) | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Smooth 1-D value noise in -1..1. Good for hand-held drift and paper wobble. */
function noise1(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return (hash(i, seed) * (1 - u) + hash(i + 1, seed) * u) * 2 - 1;
}

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

/* ============================================================================= pieces/whip/rig */

/** Where the camera is and what its lens is doing. All zero (apart from yaw on a picture) means: exactly on the picture. */
interface WhipPose {
  /** Radians. Pictures hang at whole multiples of the pitch. */
  yaw: number;
  tilt: number;
  roll: number;
  /** 0 = the picture fills the frame, 1 = the whole hall, below 0 = too tight. */
  wide: number;
  /** Out of focus, signed: which side of the picture the focus is on does not show, but it makes the hunt honest. */
  focus: number;
  /** The operator's body: sideways and up, in half picture heights. */
  sway: number;
  lift: number;
}
const whipPose = (): WhipPose => ({ yaw: 0, tilt: 0, roll: 0, wide: 0, focus: 0, sway: 0, lift: 0 });

const WHIP_DEG = Math.PI / 180;

/** What the pose needs to know about the room. */
interface WhipFrame {
  /** Radians from one picture to the next, signed: negative when the camera goes left. */
  pitch: number;
  /** Half the angle of the frame, across and up. */
  halfX: number;
  halfY: number;
}

/** The camera as the score has it. */
function whipScript(s: Score, t: number, f: WhipFrame, seed: number, out: WhipPose): WhipPose {
  const hand = at(s, 'hand', t);
  const side = Math.sign(f.pitch) || 1;
  // A shoulder is never still: slow weight shifts, and a faint pulse on top.
  const drift = (k: number) => (hand ? hand * (noise1(t * 1.7 + 3.1, seed + k) * 0.75 + noise1(t * 5.3, seed + k + 9) * 0.25) : 0);
  out.yaw = f.pitch * at(s, 'pan', t) + drift(1) * f.halfX * 0.05;
  out.tilt = f.halfY * at(s, 'tilt', t) + drift(2) * f.halfY * 0.06;
  out.roll = WHIP_DEG * side * at(s, 'roll', t) + drift(3) * WHIP_DEG * 0.5;
  out.wide = at(s, 'zoom', t);
  out.focus = at(s, 'focus', t);
  out.sway = drift(4) * 0.03;
  out.lift = drift(5) * 0.02;
  return out;
}

/** The camera in somebody's hands. */
interface WhipHand {
  pose: WhipPose;
  live: boolean;
  held: boolean;
  /** Where the finger took hold: the finger, and the camera at that moment. */
  x: number; y: number; yaw: number; tilt: number;
  /** Speeds. */
  dy: number; dt: number; dr: number; dw: number; df: number;
  /** The picture it is going to, as a whole number of pitches. */
  goal: number;
}

const WHIP_DT = 1 / 240;
/** Ratio of damping to critical that passes the target by `over`. */
const whipDamp = (over: number) => { const l = Math.log(Math.max(over, 1e-4)); return -l / Math.hypot(Math.PI, l); };

function whipHands(
  script: (t: number, out: WhipPose) => WhipPose,
  frame: () => WhipFrame,
  o: () => { weight: number; over: number; roll: number; focus: number },
): SimSpec<WhipHand> {
  return {
    dt: WHIP_DT,
    every: 60,
    init: () => ({ pose: script(0, whipPose()), live: false, held: false, x: 0, y: 0, yaw: 0, tilt: 0, dy: 0, dt: 0, dr: 0, dw: 0, df: 0, goal: 0 }),
    clone: (s) => ({ ...s, pose: { ...s.pose } }),
    advance(s, t, input: InputTrack) {
      const p = s.pose;
      const f = frame();
      const pitch = Math.abs(f.pitch);
      const { weight, over, roll } = o();
      const finger = input.at(t);
      if (!s.live && !finger.down) { // nobody has touched it yet: the script is the operator
        const { yaw, tilt } = p;
        script(t + WHIP_DT, p);
        s.dy = (p.yaw - yaw) / WHIP_DT;
        s.dt = (p.tilt - tilt) / WHIP_DT;
        return;
      }
      if (finger.down && !s.held) Object.assign(s, { live: true, held: true, x: finger.x, y: finger.y, yaw: p.yaw, tilt: p.tilt });
      let aim: number, pull: number, damp: number;
      if (s.held && finger.down) {
        // The hand holds the picture, not the lens: pull it left and the camera turns right. A fluid head lags and drags.
        aim = s.yaw - (finger.x - s.x) * 2 * f.halfX * 1.25;
        pull = 30 - 16 * weight;
        damp = 0.9;
      } else {
        if (s.held) {
          s.held = false;
          // Where the throw would carry it. A decided flick always reaches at least the next picture.
          const from = Math.round(s.yaw / pitch);
          const far = Math.round((p.yaw + s.dy * (0.24 + 0.16 * weight)) / pitch);
          const flick = Math.abs(s.dy) > f.halfX * 2.2 ? Math.sign(s.dy) : 0;
          s.goal = far === from && flick && (p.yaw - from * pitch) * flick > -0.1 * pitch ? from + flick : clamp(far, from - 4, from + 4);
        }
        aim = s.goal * pitch;
        pull = 13.5 - 5.5 * weight;
        damp = whipDamp(over);
      }
      s.dy += (pull * pull * (aim - p.yaw) - 2 * damp * pull * s.dy) * WHIP_DT;
      p.yaw += s.dy * WHIP_DT;
      const speed = s.dy / (f.halfX * 2); // frames per second
      const lean = s.held ? s.tilt + Math.tanh((finger.y - s.y) * 1.1) * f.halfY * 1.3 : 0;
      // The shoulder dips while the weight is under way.
      const dip = -f.halfY * 0.05 * Math.min(6, Math.abs(speed));
      const kt = s.held ? 20 - 8 * weight : 12 - 4 * weight;
      s.dt += (kt * kt * (lean + dip - p.tilt) - 2 * 0.72 * kt * s.dt) * WHIP_DT;
      p.tilt += s.dt * WHIP_DT;
      s.dr += (15 * 15 * (clamp(speed, -8, 8) * 0.22 * roll * WHIP_DEG - p.roll) - 2 * 0.6 * 15 * s.dr) * WHIP_DT;
      p.roll += s.dr * WHIP_DT;
      s.dw += (14 * 14 * -p.wide - 2 * 14 * s.dw) * WHIP_DT;
      p.wide += s.dw * WHIP_DT;
      s.df += (13 * 13 * (Math.min(1, Math.abs(speed) / 5) - p.focus) - 2 * 0.38 * 13 * s.df) * WHIP_DT;
      p.focus += s.df * WHIP_DT;
      p.sway *= 0.985;
      p.lift *= 0.985;
      // Close enough that no pixel would tell: lock it.
      if (!s.held && Math.abs(p.yaw - aim) < f.halfX * 6e-5 && Math.abs(s.dy) < f.halfX * 2e-3 && Math.abs(p.tilt) < f.halfY * 6e-5 && Math.abs(p.focus) < 0.004) {
        Object.assign(p, whipPose(), { yaw: aim });
        s.dy = s.dt = s.dr = s.dw = s.df = 0;
      }
    },
  };
}

/* ---- projection ---- */
type WhipMat = Float32Array; // 3x3, column-major
const whipMul = (a: WhipMat, b: WhipMat, out: WhipMat) => {
  for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) out[c * 3 + r] = a[r] * b[c * 3] + a[3 + r] * b[c * 3 + 1] + a[6 + r] * b[c * 3 + 2];
  return out;
};
const whipInvert = (m: WhipMat, out: WhipMat) => {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g;
  const k = 1 / (a * A + b * B + c * C);
  out[0] = A * k; out[1] = (c * h - b * i) * k; out[2] = (b * f - c * e) * k;
  out[3] = B * k; out[4] = (a * i - c * g) * k; out[5] = (c * d - a * f) * k;
  out[6] = C * k; out[7] = (b * g - a * h) * k; out[8] = (a * e - b * d) * k;
  return out;
};

/** Eye and axes (right, up, forward as columns) of one moment. */
interface WhipView { eye: Float32Array; axes: WhipMat; /** Tangent of half the frame. */ tx: number; ty: number }
const whipView = (): WhipView => ({ eye: new Float32Array(3), axes: new Float32Array(9), tx: 1, ty: 1 });

interface WhipRig { nodal: number; tanX: number; tanY: number; /** How much wider the frame gets at `wide` = 1. */ open: number; /** How far the operator steps back for it. */ back: number }

function whipLook(p: WhipPose, r: WhipRig, v: WhipView): WhipView {
  const { eye: e, axes: m } = v;
  const sy = Math.sin(p.yaw), cy = Math.cos(p.yaw), sp = Math.sin(p.tilt), cp = Math.cos(p.tilt), sr = Math.sin(p.roll), cr = Math.cos(p.roll);
  const ux = -sy * sp, uy = cp, uz = -cy * sp;
  m[0] = cy * cr + ux * sr; m[1] = uy * sr; m[2] = -sy * cr + uz * sr;
  m[3] = ux * cr - cy * sr; m[4] = uy * cr; m[5] = uz * cr + sy * sr;
  m[6] = sy * cp; m[7] = sp; m[8] = cy * cp;
  // The lens sits in front of the shoulder it turns on, so near things slide past far ones.
  const out = r.nodal - r.back * Math.max(0, p.wide);
  e[0] = sy * out + cy * p.sway;
  e[1] = p.lift + sp * r.nodal;
  e[2] = cy * out - sy * p.sway;
  const k = Math.exp(p.wide * Math.log(r.open));
  v.tx = r.tanX * k;
  v.ty = r.tanY * k;
  return v;
}

const whipA = new Float32Array(9);
const whipB = new Float32Array(9);
const whipC = new Float32Array(9);
/** From a place in the frame (-1..1, y up) at view `v` to a place on a plane given by its centre and two half axes (-1..1). */
function whipPlane(v: WhipView, c: ArrayLike<number>, right: ArrayLike<number>, up: ArrayLike<number>, out: WhipMat): WhipMat {
  for (let i = 0; i < 3; i++) {
    whipA[i] = right[i];
    whipA[3 + i] = up[i];
    whipA[6 + i] = c[i] - v.eye[i];
    whipC[i] = v.axes[i] * v.tx;
    whipC[3 + i] = v.axes[3 + i] * v.ty;
    whipC[6 + i] = v.axes[6 + i];
  }
  return whipMul(whipInvert(whipA, whipB), whipC, out);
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

/* ================================================================================= pieces/whip */

/**
 * Whip: two large prints hang in one concrete hall, and an operator throws the camera from one to the other. The way
 * back is the lens: it zooms out until both are in the room, then crashes into the first.
 * Every frame is exposed for real: the hall is drawn once, and each pixel walks its own curved path through it.
 */
const params = {
  from: media('', '前'),
  to: media('', '後'),
  wait: num(0.9, '開始前停留', { min: 0, max: 4, unit: '秒' }),
  way: pick('right', '甩的方向', { right: '往右', left: '往左' }),
  gap: num(2.4, '兩張圖的距離', { min: 1.6, max: 4, step: 0.1, unit: '幅', hint: '以畫面寬度計；越遠，拖影越長' }),
  weight: num(0.45, '雲台重量', { min: 0, max: 1, hint: '輕：起步快、停得脆；重：蓄力久、收得慢' }),
  over: num(0.035, '甩過頭', { min: 0, max: 0.1, step: 0.005, hint: '衝過目標多少才拉回來，以整段行程計' }),
  roll: num(1, '側傾', { min: 0, max: 2.5, step: 0.05, hint: '甩動時肩膀帶出的歪斜與弧線' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '拖影的長度，0 = 每格都清楚' }),
  rolling: num(12, '捲簾快門', { min: 0, max: 30, step: 1, unit: '毫秒', hint: '由上往下讀完一格的時間；越久，直線甩得越斜' }),
  focus: num(0.6, '追焦', { min: 0, max: 1.5, step: 0.05, hint: '停下時失焦多少，再來回找到焦點' }),
  lights: num(1, '天光', { min: 0, max: 2, step: 0.05, hint: '展場有多亮；兩張圖不受影響' }),
  lamp: color('#f4f8fb', '天光顏色'),
  red: color('#f0240a', '鋼柱顏色', { hint: '立在兩張圖之間，甩過去的那道顏色' }),
};

function score(o: Values<typeof params>): Score {
  const w = o.weight;
  const go = o.wait;
  const throwAt = go + 0.27 + 0.16 * w;            // the lean ends, the shoulder commits
  const reach = throwAt + 0.27 + 0.13 * w;         // farthest point past the picture
  const back = reach + 0.2 + 0.16 * w;
  const lock = back + 0.42 + 0.26 * w;
  const hold = lock + 1.8;
  const mid = throwAt + (reach - throwAt) * 0.45;
  const lean = 0.062 / o.gap;
  const wide = hold + 0.52, crash = hold + 1.0, tight = hold + 1.34, end = hold + 1.78;
  return {
    tracks: {
      pan: { label: '搖鏡', count: 1, keys: [
        { t: go, v: 0, e: [0.3, 0.3, 0.5, 0.94] }, { t: throwAt, v: -lean, e: [0.6, 0, 0.25, 1] },
        { t: reach, v: 1 + o.over, e: [0.45, 0, 0.35, 1] }, { t: back, v: 1 - o.over * 0.24, e: [0.45, 0, 0.4, 1] }, { t: lock, v: 1, e: 'hold' },
        { t: hold + 0.12, v: 1, e: [0.5, 0, 0.3, 0.86] }, { t: wide, v: 0.57, e: 'linear' }, { t: crash, v: 0.47, e: [0.55, 0.08, 0.35, 1] }, { t: tight, v: 0 },
      ] },
      tilt: { label: '俯仰', count: 1, unit: '半幅', keys: [
        { t: go, v: 0, e: curves.swing }, { t: throwAt + 0.02, v: 0.05 + 0.03 * w, e: [0.5, 0, 0.4, 1] }, { t: mid + 0.02, v: -0.3, e: [0.4, 0, 0.3, 1] },
        { t: reach + 0.05, v: 0.13, e: [0.45, 0, 0.35, 1] }, { t: back + 0.09, v: -0.035, e: [0.45, 0, 0.4, 1] }, { t: lock + 0.08, v: 0, e: 'hold' },
        { t: hold + 0.1, v: 0, e: curves.swing }, { t: wide + 0.2, v: -0.5, e: curves.swing }, { t: tight, v: 0 },
      ] },
      roll: { label: '側傾', count: 1, unit: '°', keys: [
        { t: go + 0.05, v: 0, e: curves.swing }, { t: throwAt + 0.04, v: -0.7 * o.roll, e: [0.5, 0, 0.4, 1] }, { t: mid + 0.03, v: 3.4 * o.roll, e: [0.4, 0, 0.3, 1] },
        { t: reach + 0.1, v: -1.1 * o.roll, e: [0.45, 0, 0.35, 1] }, { t: back + 0.14, v: 0.25 * o.roll, e: [0.45, 0, 0.4, 1] }, { t: lock + 0.1, v: 0, e: 'hold' },
        { t: hold + 0.25, v: 0, e: curves.swing }, { t: wide + 0.15, v: -1.2 * o.roll, e: curves.swing }, { t: tight + 0.06, v: 0 },
      ] },
      focus: { label: '失焦', count: 1, keys: [
        { t: throwAt, v: 0, e: curves.swing }, { t: mid + 0.04, v: 1, e: 'linear' }, { t: reach - 0.02, v: 1, e: [0.4, 0, 0.3, 1] },
        { t: reach + 0.24, v: -0.42, e: [0.5, 0, 0.4, 1] }, { t: reach + 0.42, v: 0.16, e: [0.5, 0, 0.4, 1] }, { t: lock, v: 0, e: 'hold' },
        { t: crash, v: 0, e: curves.swing }, { t: tight - 0.04, v: 0.75, e: [0.4, 0, 0.3, 1] }, { t: end - 0.06, v: 0 },
      ] },
      zoom: { label: '焦距', count: 1, keys: [
        { t: hold, v: 0, e: [0.25, 0.4, 0.4, 1] }, { t: hold + 0.15, v: -0.045, e: [0.6, 0, 0.2, 1] }, { t: wide, v: 0.97, e: [0.3, 0.3, 0.6, 1] },
        { t: crash, v: 1, e: [0.7, 0, 0.3, 1] }, { t: tight, v: -0.07, e: [0.4, 0, 0.3, 1] }, { t: end, v: 0 },
      ] },
      hand: { label: '手持', count: 1, keys: [
        { t: go, v: 0, e: curves.swing }, { t: throwAt, v: 0.5, e: 'linear' }, { t: reach + 0.1, v: 1, e: 'linear' }, { t: back + 0.1, v: 1, e: curves.swing }, { t: lock + 0.12, v: 0, e: 'hold' },
        { t: hold + 0.1, v: 0, e: curves.swing }, { t: wide, v: 0.8, e: 'linear' }, { t: crash, v: 0.8, e: curves.swing }, { t: end - 0.04, v: 0 },
      ] },
    },
    marks: [{ t: throwAt, label: '甩出' }, { t: reach, label: '衝過頭' }, { t: lock, label: '鎖定' }, { t: wide, label: '拉開' }, { t: crash, label: '急推' }],
    hold,
    end,
  };
}

const WHIP_NODAL = 0.5;

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const hall = g.program(whipHallVert, whipHallFrag);
  const print = g.program(whipHallVert, whipPrintFrag);
  const bake = g.program(whipBakeVert, whipBakeFrag);
  const film = g.program(quadVert, whipFilmFrag);
  const comb = g.program(quadVert, whipCombFrag);
  const rest = g.program(quadVert, whipRestFrag);
  const finest = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;

  /* The concrete is made once, the light in the hall once per layout. */
  const stone = g.target(1024, 512);
  g.begin(stone);
  g.program(quadVert, whipStoneFrag).use();
  g.draw();
  gl.bindTexture(gl.TEXTURE_2D, stone.tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.REPEAT);
  const light = g.target(4, 4, { float: true });

  /* The hall is drawn with multisampling and resolved into a texture that the exposure reads. */
  const view = g.target(4, 4, { float: true });
  const combed = g.target(4, 4, { float: true });
  const stage = gl.createFramebuffer()!;
  const stageColor = gl.createRenderbuffer()!;
  const stageDepth = gl.createRenderbuffer()!;
  const format = g.half ? gl.RGBA16F : gl.RGBA8;
  const most = (gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null)?.[0] ?? 0;
  let stageW = 0, stageH = 0, stageN = 0;
  const sizeStage = (w: number, h: number, n: number) => {
    if (w === stageW && h === stageH && n === stageN) return;
    stageW = w;
    stageH = h;
    stageN = n;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, format, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, stageDepth);
  };

  /* Plates are kept as sRGB textures: the card turns them into linear light before it filters anything. */
  const plates: Record<string, Tex & { version: number }> = {};
  const plate = (key: string): Tex => {
    const p = host.plate(key);
    const t = (plates[key] ??= { tex: gl.createTexture()!, width: 0, height: 0, version: -1 });
    if (t.version === p.version) return t;
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); // see-through pictures stand on black
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, p.canvas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE);
    return Object.assign(t, { width: p.canvas.width, height: p.canvas.height, version: p.version });
  };

  let plan: WhipPlan = whipPlan(1.6, 1, 8, 0.2);
  let built: Mesh[] = [];
  const frame: WhipFrame = { pitch: 1, halfX: 0.2, halfY: 0.13 };
  const rig: WhipRig = { nodal: WHIP_NODAL, tanX: 0.2, tanY: 0.13, open: 4, back: 1.5 };

  /** A long lens, so that a small turn moves the picture a long way. Every shape of frame sees about as much of the hall. */
  function build() {
    const { gap, way } = host.opts;
    const aspect = clamp(host.width / host.height, 0.3, 3.4);
    rig.tanY = Math.sqrt(0.0285 / aspect);
    rig.tanX = rig.tanY * aspect;
    frame.halfX = Math.atan(rig.tanX);
    frame.halfY = Math.atan(rig.tanY);
    const pitch = gap * 2 * frame.halfX;
    frame.pitch = way === 'left' ? -pitch : pitch;
    plan = whipPlan(aspect, pitch, 1 / rig.tanY + WHIP_NODAL, frame.halfX);
    // Zoomed out, both pictures fit; a frame that would get absurdly wide shows most of them.
    rig.open = Math.min(1.25, Math.tan(Math.min(1.3, pitch / 2 + frame.halfX * 1.2))) / rig.tanX;
    rig.back = plan.radius * 0.12;
    built.forEach((m) => m.dispose());
    const made = whipHall(plan);
    built = [made.bay, made.box, made.front, made.leaning].map((m) => g.mesh(m, whipSlots));
    const all = g.mesh(made.bake, whipBakeSlots);
    const b = made.blocks;
    g.resize(light, made.map.width, made.map.height);
    g.blend('off');
    gl.disable(gl.DEPTH_TEST);
    g.begin(light);
    bake.use({
      where: b.flatMap((q) => [q[0], q[1], Math.cos(q[2]), Math.sin(q[2])]), size: b.flatMap((q) => q.slice(4, 8)), more: b.flatMap((q) => [q[3], q[8]]),
      room: [plan.wall, plan.slot, plan.lantern, Math.tan(pitch / 2)], door: [plan.door.x, plan.door.half, plan.door.top], steel: plan.steel,
    });
    g.draw(all);
    all.dispose();
  }

  /* ---- the camera ---- */
  const script = (t: number, out: WhipPose) => whipScript(host.score, Math.min(t, host.score.end), frame, host.opts.seed, out);
  let sim: Sim<WhipHand> | null = null;
  let simKey = '';
  const pose = whipPose();
  let leaving = false;
  /** The pose at time t, and what is known about the moment around it when a hand is on the camera. */
  let held: WhipHand | null = null;
  const poseAt = (t: number, out: WhipPose): WhipPose => {
    if (!held) return script(leaving ? t : Math.min(t, host.score.hold), out);
    const d = t - heldAt;
    Object.assign(out, held.pose);
    out.yaw += held.dy * d;
    out.tilt += held.dt * d;
    out.roll += held.dr * d;
    out.wide += held.dw * d;
    return out;
  };
  let heldAt = 0;

  const views = [whipView(), whipView(), whipView()];
  const toView = [0, 1, 2].map(() => new Float32Array(9));
  const toPlate = [0, 1, 2].map(() => new Float32Array(9));
  /** Three moments to a quadratic in time over -1..1. */
  const fit = (m: Float32Array[]) => {
    for (let i = 0; i < 9; i++) {
      const a = m[0][i], b = m[1][i], c = m[2][i];
      m[0][i] = b;
      m[1][i] = (c - a) / 2;
      m[2][i] = (c + a) / 2 - b;
    }
    const k = 1 / m[0][8];
    for (const q of m) for (let i = 0; i < 9; i++) q[i] *= k;
  };
  const walk = (m: Float32Array[], x: number, y: number, t: number, out: number[]) => {
    const f = (i: number) => { const e = (k: number) => m[0][k] + t * (m[1][k] + t * m[2][k]); return e(i) * x + e(3 + i) * y + e(6 + i); };
    const z = Math.max(0.12, f(2));
    out[0] = f(0) / z;
    out[1] = f(1) / z;
    return out;
  };
  const spot = [0, 0], first = [0, 0];

  return {
    layout(changed) {
      if (['*', 'size', 'gap', 'way'].some((k) => changed.has(k))) build();
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      const key = JSON.stringify([o.gap, o.way, o.weight, o.over, o.roll, o.seed, host.width / host.height, s.hold, s.tracks]);
      if (key !== simKey || !sim) {
        simKey = key;
        sim = new Sim<WhipHand>(whipHands((q, out) => script(Math.min(q, host.score.hold), out), () => frame, () => host.opts), host.input);
      }
      leaving = t === clock && t > s.hold;
      const plan_ = plan;
      const side = plan_.pitch;
      const hand = host.input.touches.length ? sim.at(leaving ? 0 : clock) : null;
      held = hand?.live ? hand : null;
      heldAt = Math.floor(clock / (1 / 240) + 1e-6) / 240;
      const now = held ? clock : t;
      poseAt(now, pose);

      const pics = [plate('from'), plate('to')];
      const nearest = Math.round(pose.yaw / side);
      const front = pics[((nearest % 2) + 2) % 2];
      const off = Math.abs(pose.yaw - nearest * side) / (2 * frame.halfX);
      const W = g.canvas.width, H = g.canvas.height;
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      if (off < 1e-7 && !pose.tilt && !pose.roll && !pose.wide && !pose.focus && !pose.sway && !pose.lift) {
        g.begin(null);
        rest.use({ plate: front });
        g.draw();
        return;
      }

      /* Three moments: when the first row opens, now, and when the last row closes. */
      const open = o.shutter / 360 / 24, read = o.rolling / 1000;
      const half = Math.max(1e-4, (open + read) / 2);
      const lo = leaving ? s.hold : 0, hi = held ? 1e9 : leaving ? s.end : s.hold;
      [-1, 0, 1].forEach((k) => whipLook(poseAt(clamp(now + k * half, lo, hi), pose), rig, views[k + 1]));
      poseAt(now, pose);
      const mid = views[1];
      const A = mid.axes;
      const reach = plan_.radius - WHIP_NODAL;
      const c = [0, 1, 2].map((i) => mid.eye[i] + A[6 + i] * reach);
      const r = [0, 1, 2].map((i) => A[i] * reach), u = [0, 1, 2].map((i) => A[3 + i] * reach);
      views.forEach((v, i) => whipPlane(v, c, r, u, toView[i]));
      const a = nearest * side, sa = Math.sin(a), ca = Math.cos(a);
      const pc = [sa * plan_.radius, 0, ca * plan_.radius], pr = [ca * plan_.aspect, 0, -sa * plan_.aspect];
      views.forEach((v, i) => whipPlane(v, pc, pr, [0, 1, 0], toPlate[i]));
      fit(toView);
      fit(toPlate);

      /* How far does the picture travel while one row is open, and which part of the hall is seen meanwhile? */
      const share = open / 2 / half, late = read / 2 / half;
      const pixel = [(2 * mid.tx) / W, (2 * mid.ty) / H];
      let runX = 0, runY = 0, inside = 0;
      const box_ = [-mid.tx, -mid.ty, mid.tx, mid.ty];
      const blur = Math.abs(pose.focus) * o.focus * 0.034; // share of half the frame height
      const barrel = 0.07 * smooth(0, 1, pose.wide);
      const swift = Math.abs(toView[1][6]) / mid.tx / half / 2; // frames per second
      const bend = barrel + 0.11 * smooth(1, 7, swift);
      for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) {
        const k = 1 + bend * ((x * x + y * y) * 0.5 - 0.25);
        const X = x * (k + blur * 1.2), Y = y * (k + blur * 1.2);
        for (const e of [-1, -0.5, 0, 0.5, 1]) {
          walk(toView, X, Y, e, spot);
          box_[0] = Math.min(box_[0], spot[0]); box_[1] = Math.min(box_[1], spot[1]);
          box_[2] = Math.max(box_[2], spot[0]); box_[3] = Math.max(box_[3], spot[1]);
          walk(toPlate, X, Y, e, spot);
          inside = Math.max(inside, Math.abs(spot[0]), Math.abs(spot[1]));
        }
        walk(toView, X, Y, -share, first);
        walk(toView, X, Y, share, spot);
        runX = Math.max(runX, Math.abs(spot[0] - first[0]) / pixel[0]);
        runY = Math.max(runY, Math.abs(spot[1] - first[1]) / pixel[1]);
      }

      /* As many samples as the streak is long, up to what this frame may cost. Long streaks are smeared between samples as well. */
      const run = Math.hypot(runX, runY);
      const soft = blur * H * 0.5;
      const cap = still ? 48 : Math.round(3 + 5 * quality);
      const samples = Math.round(clamp(Math.max(run < 14 ? run * 0.8 : run / (still ? 5 : 16) + 5, Math.min(soft * soft * 0.8, cap * 0.75)) + (run + soft > 0.4 ? 2 : 1), 1, Math.min(cap, WHIP_MOST)));
      // Between two samples the view itself is averaged: along a fast turn it is drawn with fewer, wider pixels.
      const along = runX > 12 && runY < runX * 0.4 ? clamp(runX / samples / 1.8, 1, still ? 2.5 : 5) : 1;
      // Four samples per pixel in half floats add up: on a large screen the hall is drawn a little coarser.
      const area = ((box_[2] - box_[0]) / pixel[0] / along) * ((box_[3] - box_[1]) / pixel[1]);
      const coarse = Math.max(1, Math.sqrt(area / (still ? 5e6 : 1.2e6 + 1.6e6 * quality)));
      const across = Math.max(1, Math.round(W / along / coarse)), upwards = Math.max(1, Math.round(H / coarse));
      const wideX = (2 * mid.tx) / across, wideY = (2 * mid.ty) / upwards;
      const nl = Math.ceil((-mid.tx - box_[0]) / wideX + 1), nr = Math.ceil((box_[2] - mid.tx) / wideX + 1);
      const nb = Math.ceil((-mid.ty - box_[1]) / wideY + 1), nt = Math.ceil((box_[3] - mid.ty) / wideY + 1);
      const window = [-mid.tx - nl * wideX, -mid.ty - nb * wideY, 0, 0];
      const vw = Math.min(finest, 3072, across + nl + nr), vh = Math.min(finest, 3072, upwards + nb + nt);
      window[2] = window[0] + (across + nl + nr) * wideX;
      window[3] = window[1] + (upwards + nb + nt) * wideY;

      const sharp = (1 - smooth(0.5, 0.8, off)) * (1 - smooth(0.12, 0.25, Math.abs(pose.wide))) * (1 - smooth(8, 18, run));
      const only = sharp === 1 && inside < 0.995; // nothing but the picture in the frame: no need for the room
      let seen = view;
      if (!only) {
        g.resize(view, vw, vh);
        sizeStage(vw, vh, run > 40 && !still ? 0 : Math.min(4, most)); // a long smear hides every step
        gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
        gl.viewport(0, 0, vw, vh);
        gl.clearColor(0, 0, 0, 1);
        gl.depthMask(true);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        const day = 0.05 + 0.95 * o.lights;
        const lamp = linear(o.lamp).slice(0, 3).map((v) => v * day), red = linear(o.red).slice(0, 3).map((v) => v * (1 + 0.8 * smooth(1.5, 6, swift))); // paint in the sun, thinned out by the smear
        const look = { eye: mid.eye, axes: A, window, lamp, red, light, stone, hollow: 0, steel: plan_.steel, seat: plan_.seat, wall: plan_.wall, beam: [3.1, 2.95, 2.75].map((v, i) => v * lamp[i]) };
        // The sun stands still while the operator turns, so every bay sees it from another side. It falls on the first column.
        const [px, pz] = plan_.steel, lost = 0.78, long = (WHIP_ROOF - WHIP_FLOOR) / lost;
        const world = (x: number, z: number, a: number) => [x * Math.cos(a) + z * Math.sin(a), z * Math.cos(a) - x * Math.sin(a)];
        const [dx, dz] = world(Math.sin(0.72), Math.cos(0.72), side / 2), [cx, cz] = world(px + 0.55, pz + 0.35, side / 2), [ax, az] = world(1, 0, side / 2);
        const sun = (turn: number[]) => {
          const bay = (x: number, z: number) => [(x * turn[0] - z * turn[1]) * turn[2], x * turn[1] + z * turn[0]];
          return { sun: [...bay(dx, dz), lost, Math.min(1.9, plan_.gap * 0.85)], gate: [...bay(cx - dx * long, cz - dz * long), ...bay(ax, az)] };
        };
        const [bay, box, front_, leaning] = built;
        const full = Math.max(Math.abs(Math.atan(window[0])), Math.abs(Math.atan(window[2]))) + 0.12;
        /** Bays or pictures whose slice of the ring can be in view. */
        const each = (shift: number, width: number, fn: (k: number, turn: number[]) => void) => {
          const from = Math.ceil((pose.yaw - full - width) / side - shift), to = Math.floor((pose.yaw + full + width) / side - shift);
          for (let k = from; k <= to; k++) {
            const q = (k + shift) * side;
            fn(k, [Math.cos(q), Math.sin(q), shift && k % 2 ? -1 : 1, 0]);
          }
        };
        const lapse = Math.atan2(plan_.aspect + 0.1, plan_.radius) + 0.05;
        each(0, lapse, (_, turn) => { hall.use({ ...look, turn, ...sun(turn) }); g.draw(box); });
        each(0.5, side / 2, (_, turn) => { hall.use({ ...look, turn, ...sun(turn) }); g.draw(bay); });
        /* Prints last: they soften their own edges against what stands behind them. */
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        const [, , ew, eh] = plan_.extra, part = 0.5, tall = Math.min(1, (part * plan_.aspect * eh) / 2 / ew);
        each(0.5, side / 2, (_, turn) => {
          print.use({ ...look, turn, pic: pics[0], crop: [0.27, (1 - tall) / 2, turn[2] * (tall < 1 ? part : (2 * ew) / eh / plan_.aspect), tall], edge: [WHIP_RIM / ew / 2, WHIP_RIM / eh, 0.9, along] });
          g.draw(leaning);
        });
        const lit = 0.8 * smooth(0.15, 0.8, pose.wide);
        each(0, lapse, (k, turn) => {
          print.use({ ...look, turn, pic: pics[((k % 2) + 2) % 2], crop: [0, 0, 1, 1], edge: [WHIP_RIM / plan_.aspect / 2, WHIP_RIM / 2, lit, along], hollow: sharp === 1 && k === nearest ? 1 : 0 });
          g.draw(front_);
        });
        gl.disable(gl.DEPTH_TEST);
        g.blend('off');
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, view.fbo);
        gl.blitFramebuffer(0, 0, vw, vh, 0, 0, vw, vh, gl.COLOR_BUFFER_BIT, gl.NEAREST);

        if (run > samples * 0.8) {
          g.resize(combed, vw, vh);
          g.begin(combed);
          comb.use({ view, window: [window[0], window[1], window[2] - window[0], window[3] - window[1]], tangent: [mid.tx, mid.ty], v1: toView[1], stride: share / samples });
          g.draw();
          seen = combed;
        }
      }
      const level = Math.max(0, Math.log2(Math.max(1, (soft * 2) / Math.sqrt(samples))));
      gl.bindTexture(gl.TEXTURE_2D, seen.tex);
      if (level > 0) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, level > 0 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);

      gl.bindTexture(gl.TEXTURE_2D, front.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, level > 0 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);

      /* Expose. */
      g.begin(null);
      film.use({
        view: seen, plate: front, level, crisp: (1 - smooth(1.5, 4, run)) * (1 - smooth(0.4, 1.2, soft)), loose: [(seen === combed ? 0.2 : 1) * smooth(1.2, 2.5, run / samples), smooth(1.6, 4, (soft * 2) / Math.sqrt(samples) / 2 ** level)], v0: toView[0], v1: toView[1], v2: toView[2], p0: toPlate[0], p1: toPlate[1], p2: toPlate[2],
        window: [window[0], window[1], 1 / (window[2] - window[0]), 1 / (window[3] - window[1])], px: [1 / W, 1 / H],
        time: [share, late, samples, sharp],
        // A sample off its line would tear a long streak, and there nobody can tell one blur from the other.
        lens: [bend, ((blur * H) / W) * (1 - smooth(8, 30, run)), blur * (1 - smooth(24, 110, run)), 0.3 * smooth(1, 6, swift) + 0.12 * smooth(0, 1, pose.wide)],
      });
      g.draw();
      gl.bindTexture(gl.TEXTURE_2D, front.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    },
    dispose() {
      gl.deleteFramebuffer(stage);
      gl.deleteRenderbuffer(stageColor);
      gl.deleteRenderbuffer(stageDepth);
      for (const k in plates) gl.deleteTexture(plates[k].tex);
      g.dispose();
    },
  };
}

const whip = define({
  id: 'whip',
  params,
  score,
  mount,
  media: mediaKit,
  poster: 0.34,
  ratio: 0.6,
  interactive: 'press',
  settle: 2.4,
  say: () => '',
});

export type WhipOptions = NonNullable<Parameters<typeof whip>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { whip };
