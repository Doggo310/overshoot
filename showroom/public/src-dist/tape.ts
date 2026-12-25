/**
 * 捲尺  Tape
 * 從黑色外殼拉出來的鋼捲尺；紅線壓在哪一格，數字就是多少。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { tape } from './tape';
 *   const piece = tape('#stage', { name: '' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 tape.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={tape} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 3.33:1。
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
 * 軌道　pull 拉出、creep 最後幾格、grip 手、let 放開、close 鏡頭遠近、tilt 鏡頭俯角、yaw 鏡頭側轉
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 適合一個範圍大、又要調得準的數字：尺寸、金額、溫度。拖曳粗調，方向鍵一格一格走，點尺面上的刻度會直接過去。
 * · 放進頁面時寬 320 px、高 96 px 以上；高度決定字的大小，寬度決定看得到幾格。
 * · 值是紅線壓住的那一格，已經貼齊「一格多少」，不會超出最小值與最大值。
 * · 關掉「放手後鎖住」，一放手就捲回最小值，適合按住才算數的操作。
 *
 * 選項
 *   live         false                 true | false              操作模式：關掉示範，靜止等人操作；放進產品時打開
 *   disabled     false                 true | false              停用：顯示目前的值，但不能操作
 *   name         ''                    文字                      表單名稱：填了之後，外層 <form> 送出時會帶上目前的值
 *   value        21.3                  -100000–100000            數值：會自動貼齊刻度
 *   min          0                     -100000–100000            最小值
 *   max          90                    -100000–100000            最大值
 *   step         0.1                   0.001–1000                一格多少：拖曳、方向鍵都以一格為單位
 *   major        10                    2–20                      幾格標一個數字
 *   unit         'cm'                  文字，最多 8 字           單位：印在外殼的數字後面，可留空
 *   label        '長度'                文字，最多 40 字          欄位名稱：給螢幕報讀，畫面上不出現
 *   pitch        7                     4–14 px                   刻度疏密：放進頁面時一格的寬度；手指操作建議 6 以上
 *   glide        1                     0.3–1.5 ×                 滑行：甩出去以後滑多久
 *   lock         true                  true | false              放手後鎖住：關掉的話，一放手就捲回最小值
 *   font         字重與字體名稱                                  字體
 *                '600 "Helvetica Neue", Helvetica, Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   ground       '#f4f4f2'             顏色或 'transparent'      底色：設成透明時影子會留著
 *   shell        '#0a0a0a'             顏色                      外殼顏色：外殼上的數字自動用黑或白
 *   blade        '#f4f4f2'             顏色                      尺面顏色：刻度自動用黑或白
 *   mark         '#f0240a'             顏色                      標記色：基準線、整數刻度與鍵盤焦點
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

/* =========================================================================== pieces/tape/score */

/** Pulled out in one go, three careful ticks, a click. Read. Let go. */
function tapeScore(): Score {
  const hold = 5.15, off = hold + 0.44, end = hold + 1.8;
  return {
    tracks: {
      pull: { label: '拉出', count: 1, keys: [{ t: 0.62, v: 0, e: [0.62, 0, 0.14, 1] }, { t: 1.95, v: 1 }] },
      creep: {
        label: '最後幾格', count: 1, unit: '格', keys: [
          { t: 0.3, v: 0, e: curves.snap }, { t: 0.42, v: 1.4, e: 'hold' },
          { t: 0.62, v: 1.4, e: [0.5, 0, 0.3, 1] }, { t: 1.3, v: -3, e: 'hold' },
          { t: 2.1, v: -3, e: [0.7, 0, 0.2, 1] }, { t: 2.2, v: -2, e: 'hold' },
          { t: 2.36, v: -2, e: [0.7, 0, 0.2, 1] }, { t: 2.46, v: -1, e: 'hold' },
          { t: 2.84, v: -1, e: [0.8, 0, 0.2, 1] }, { t: 2.96, v: 0 },
        ],
      },
      grip: { label: '手', count: 1, keys: [{ t: 0.25, v: 1, e: 'hold' }, { t: 3.12, v: 0 }] },
      let: { label: '放開', count: 1, keys: [{ t: off - 0.001, v: 0, e: 'hold' }, { t: off, v: 1 }] },
      close: {
        label: '鏡頭遠近', count: 1, keys: [
          { t: 0, v: 1.6, e: [0.3, 0, 0.6, 1] }, { t: 0.62, v: 1.48, e: [0.5, 0, 0.2, 1] }, { t: 1.45, v: 0.4, e: [0.45, 0, 0.12, 1] }, { t: 2.75, v: 0.95, e: 'linear' },
          { t: hold, v: 1.08, e: [0.6, 0, 0.25, 1] }, { t: off + 0.08, v: 0.5, e: 'linear' }, { t: off + 0.42, v: 0.54, e: [0.5, 0, 0.12, 1] }, { t: end, v: 1.6 },
        ],
      },
      tilt: {
        label: '鏡頭俯角', count: 1, unit: '°', keys: [
          { t: 0, v: 37, e: 'linear' }, { t: 0.62, v: 38, e: [0.5, 0, 0.2, 1] }, { t: 1.45, v: 50, e: [0.45, 0, 0.12, 1] }, { t: 2.75, v: 18, e: 'linear' },
          { t: hold, v: 10, e: [0.6, 0, 0.25, 1] }, { t: off + 0.08, v: 47, e: 'linear' }, { t: off + 0.42, v: 46, e: [0.5, 0, 0.12, 1] }, { t: end, v: 37 },
        ],
      },
      yaw: {
        label: '鏡頭側轉', count: 1, unit: '°', keys: [
          { t: 0, v: -27, e: 'linear' }, { t: 0.62, v: -26, e: [0.5, 0, 0.2, 1] }, { t: 1.45, v: -16, e: [0.45, 0, 0.12, 1] }, { t: 2.75, v: -9, e: 'linear' },
          { t: hold, v: -2, e: [0.6, 0, 0.25, 1] }, { t: off + 0.08, v: -14, e: 'linear' }, { t: off + 0.42, v: -15, e: [0.5, 0, 0.12, 1] }, { t: end, v: -27 },
        ],
      },
    },
    marks: [{ t: 0.3, label: '拉緊' }, { t: 0.7, label: '拉出' }, { t: 2.96, label: '對準' }, { t: 3.12, label: '鎖住' }, { t: off, label: '放開' }, { t: off + 0.4, label: '撞回' }],
    hold,
    end,
  };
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

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, p: number) => a + (b - a) * p;

/* =========================================================================== pieces/tape/scale */

interface TapeScaleOptions { value: number; min: number; max: number; step: number; major: number }

/** What the numbers mean: how many steps there are, which of them carry a figure, how a value is written. */
interface TapeScale {
  /** Steps from one end to the other. */
  total: number;
  min: number;
  max: number;
  step: number;
  /** Steps per figure, and per red figure. */
  major: number;
  red: number;
  /** Which step the first figure at or below zero sits on. */
  origin: number;
  value(steps: number): number;
  steps(value: number): number;
  /** As the case shows it. */
  read(steps: number): string;
  /** As it is printed on the blade. */
  figure(steps: number): string;
}

const tapePlaces = (n: number) => { const s = String(Number(n.toFixed(6))), dot = s.indexOf('.'); return dot < 0 ? 0 : s.length - dot - 1; };

function tapeScale(o: TapeScaleOptions): TapeScale {
  const step = Math.max(1e-6, Math.abs(o.step) || 1), min = Math.min(o.min, o.max), span = Math.abs(o.max - o.min);
  const total = Math.max(1, Math.floor(span / step + 1e-6)), major = Math.max(2, Math.round(o.major));
  // Figures sit on round numbers when the scale passes through zero in whole steps; otherwise they count from its beginning.
  const zero = -min / step, whole = Math.abs(zero - Math.round(zero)) < 1e-4, first = whole ? Math.round(zero) : 0;
  const red = major * (total / major < 13 ? 5 : 10), origin = first % red - (first % red > 0 ? red : 0);
  const places = Math.max(tapePlaces(step), tapePlaces(min)), coarse = Math.max(tapePlaces(step * major), whole ? 0 : tapePlaces(min));
  const value = (steps: number) => Number((min + clamp(Math.round(steps), 0, total) * step).toFixed(6));
  const write = (v: number, n: number) => (Number(v.toFixed(n)) || 0).toFixed(n).replace('-', '−');
  return {
    total, min, step, major, red, origin, value,
    max: value(total),
    steps: (v) => clamp(Math.round((v - min) / step), 0, total),
    read: (s) => write(value(s), places),
    figure: (s) => write(min + s * step, coarse),
  };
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

/* ========================================================================= pieces/tape/shaders */

/* Lengths in blade widths, the wire at x = 0, z away from the table. `east` and `north` are right and up in the picture. */
const tapeKit = `
uniform vec3 eye, R, U, F;
uniform vec2 mid;                 // pixels
uniform float far, scale;         // to the point looked at; device pixels per unit there
uniform vec2 east, north;
${glslKit}
/** toSrgb without powers: roots are cheap on every machine, and the eye does not see the difference. */
vec3 ink_(vec3 c) { vec3 a = sqrt(max(c, 0.0)), b = sqrt(a), d = sqrt(b); return max(0.662002687 * a + 0.684122060 * b - 0.323583601 * d - 0.0225411470 * c, 0.0); }
vec3 ray(vec2 pixel) { vec2 q = (pixel - mid) / scale; return R * q.x + U * q.y - F * far; }
vec3 meet(vec3 dir, float z) { return eye + dir * ((z - eye.z) / dir.z); }
float grit(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float near01(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
/** The studio in a reflection: a long soft box above, a narrow one on the right, dark between them. */
float studio(vec3 r, float rough) {
  float z = max(r.z, 0.08);
  vec2 q = vec2(dot(r.xy, east), dot(r.xy, north)) / z;
  float box_ = near01(1.5 + rough, 1.5 - rough, abs(q.x + 0.25)) * near01(0.34 + rough, 0.34 - rough, abs(q.y - 0.62));
  float side = near01(0.16 + rough, 0.16 - rough, abs(q.x - 1.55)) * near01(1.3 + rough, 1.3 - rough, abs(q.y));
  return (box_ + side * 0.7) * step(0.0, r.z);
}
`;

const tapeShape = `
uniform vec4 body_;               // left, right, half height, thickness
uniform vec4 notch;               // depth, half height, how far the case is pushed, focus
float slab(vec2 p, vec2 lo, vec2 hi, float r) { vec2 c = (lo + hi) * 0.5, q = abs(p - c) - (hi - lo) * 0.5 + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float outline(vec2 p) {
  float whole = slab(p, vec2(body_.x, -body_.z), vec2(body_.y, body_.z), 0.075);
  float cut = slab(p, vec2(body_.x - 1.0, -notch.y), vec2(notch.x, notch.y), 0.05);
  return max(whole, -cut);
}
`;
const tapeCaseKit = `${tapeShape}
uniform vec4 box;                 // of the number: x from, to; across from, to
uniform sampler2D number_;
uniform vec3 shell, digits, mark;
uniform float upright;
/** The case under this pixel: colour and coverage, and how high above the table it was met. */
vec4 case_(vec3 dir, out float height) {
  vec3 a = meet(dir, body_.w), b = meet(dir, 0.0);
  a.x -= notch.z; b.x -= notch.z;
  vec2 run = b.xy - a.xy;
  float long_ = length(run), px = length(a - eye) / (scale * far), d = outline(a.xy);
  vec3 col = vec3(0.0);
  float face = clamp(0.5 - d / px, 0.0, 1.0), wall = 0.0;
  height = body_.w;
  if (d < long_ + px) {
    vec2 e = vec2(0.004, 0.0);
    if (face < 1.0) {
      /* straight to the block the case was cut from, then feel the way to its rounded corners and into the notch */
      vec2 way = vec2(abs(run.x) < 1e-5 ? 1e-5 : run.x, abs(run.y) < 1e-5 ? 1e-5 : run.y), c = vec2(body_.x + body_.y, 0.0) * 0.5, h2 = vec2((body_.y - body_.x) * 0.5, body_.z);
      vec2 t0 = (c - sign(way) * h2 - a.xy) / way;
      float t = clamp(max(t0.x, t0.y), 0.0, 1.0), least = d, dd = d;
      for (int i = 0; i < 12; i++) {
        dd = outline(a.xy + run * min(t, 1.0));
        least = min(least, dd);
        if (dd < px * 0.3 || t >= 1.0) break;
        t += max(dd, px * 0.5) / max(long_, 1e-4);
      }
      wall = clamp(1.25 - least / px, 0.0, 1.0);
      t = min(t, 1.0);
      vec2 h = a.xy + run * t;
      vec2 n = vec2(outline(h + e.xy) - outline(h - e.xy), outline(h + e.yx) - outline(h - e.yx));
      n /= max(length(n), 1e-4);
      float up = 1.0 - t;
      vec3 r = reflect(normalize(dir), vec3(n, 0.0));
      // Walls look at the table and at the room, and stand in their own shade further down.
      float lit = 0.5 + 0.5 * dot(n, normalize(north * 0.4 - east));
      col = shell * (0.25 + 0.5 * lit * up) + vec3(0.030 * lit * (0.25 + 0.75 * up)) + vec3(0.035) * studio(vec3(r.xy, abs(r.z) + 0.25), 0.4) * up;
      height = mix(body_.w * up, body_.w, step(0.5, face));
    }
    if (face > 0.0) {
      vec2 cell = floor(a.xy * 170.0), q = vec2(dot(a.xy, east), dot(a.xy, north)) - vec2(-0.4, 1.3);
      float fine = (grit(cell) - 0.5) * clamp(0.5 / (px * 170.0), 0.0, 1.0), key = 1.0 / (1.0 + 0.10 * dot(q, q));
      vec3 top = shell * (0.45 + 0.65 * key) + vec3(0.030) * key * key * key * (1.0 + fine * 0.35);
      if (d > -0.040) {
        vec2 g = vec2(outline(a.xy + e.xy) - outline(a.xy - e.xy), outline(a.xy + e.yx) - outline(a.xy - e.yx));
        g /= max(length(g), 1e-4);
        float bevel = near01(-0.040, 0.0, d);
        top += vec3(0.55) * studio(reflect(normalize(dir), normalize(vec3(g * bevel * 0.5, 1.0))), 0.20) * bevel * (0.35 + 0.65 * key);
      }
      vec2 u = upright > 0.5 ? vec2((a.y - box.z) / (box.w - box.z), (a.x - box.x) / (box.y - box.x)) : vec2((a.x - box.x) / (box.y - box.x), (box.w - a.y) / (box.w - box.z));
      if (u.x > 0.0 && u.x < 1.0 && u.y > 0.0 && u.y < 1.0) {
        float ink = textureLod(number_, u, 0.0).r;
        top = mix(top, digits * (0.93 + 0.07 * key), sqrt(ink) * (0.35 + 0.65 * ink));
      }
      if (notch.w > 0.0) top = mix(top, mark, clamp((0.017 - abs(d + 0.066)) / px + 0.5, 0.0, 1.0));
      col = mix(col, top, face);
    }
  }
  return vec4(col, max(face, wall));
}
`;

const tapeHead = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

/** What case and blade keep from the table. All of it is soft, so a small picture is enough. */
const tapeShadeFrag = `${tapeHead}
in vec2 uv;
out vec4 o;
uniform sampler2D profile;        // height of the blade above its mouth
uniform vec4 blade;               // mouth, length out, blur of its end, nodes * gap
uniform float less;               // pixels of the picture for one here
${tapeKit}
${tapeShape}
float high(float q) { return blade.x + textureLod(profile, vec2(clamp(q / blade.w, 0.0, 1.0), 0.5), 0.0).r; }
void main() {
  vec2 p = meet(ray(gl_FragCoord.xy * less), 0.0).xy, k = east * 0.62 - north * 0.72;
  /* the blade: what of the sky it hides, exactly, for a strip that goes on and on; and one large lamp */
  float q = -p.x, h = max(high(q), 0.03);
  float end_ = clamp((blade.y - q) / (blade.z + 0.5 * h + 0.03) + 0.5, 0.0, 1.0);
  float a = p.y + 0.5, b = p.y - 0.5;
  float sky = 0.5 * (a / sqrt(a * a + h * h) - b / sqrt(b * b + h * h)) * end_;
  float q2 = q + k.x * h, h2 = max(high(q2), 0.03), y2 = p.y - k.y * h2, s = 0.34 * h2 + 0.012;
  float lamp = near01(-s, s, y2 + 0.5) * near01(s, -s, y2 - 0.5) * near01(-s - blade.z, s + blade.z, blade.y - q2);
  /* the case: a wall that hides half the sky at its foot */
  vec2 c = p - vec2(notch.z, 0.0);
  float d = max(outline(c), 0.0), T = body_.w;
  float wall = 0.5 * (1.0 - d / sqrt(d * d + T * T * 0.55)), thrown = 0.0;
  for (int i = 0; i < 6; i++) {
    float z = (float(i) + 0.5) / 6.0 * T, w = 0.36 * z + 0.02;
    thrown = max(thrown, near01(w, -w, outline(c - k * z)));
  }
  float dark = 1.0 - (1.0 - sky * 0.62) * (1.0 - wall * 0.72);
  /* the notch has walls on three sides */
  dark = max(dark, 1.6 * near01(body_.x - 0.05, body_.x + 0.22, c.x) * step(c.x, body_.y - 0.2) * near01(0.06, -0.02, abs(c.y) - notch.y));
  o = vec4(1.0 - (1.0 - dark * 0.60) * (1.0 - max(lamp, thrown) * 0.27));
}`;

/** Table and case. */
const tapeGroundFrag = `${tapeHead}
in vec2 uv;
out vec4 o;
uniform sampler2D shade;
uniform vec3 ground;              // as it is on the screen
uniform float bare, soft;
${tapeKit}
${tapeCaseKit}
void main() {
  vec3 dir = ray(gl_FragCoord.xy);
  float height = 0.0;
  vec4 c = case_(dir, height);
  vec3 col = vec3(0.0);
  float all = c.a;
  if (c.a < 1.0) {
    vec2 p = meet(dir, 0.0).xy, q = vec2(dot(p, east), dot(p, north)) - vec2(-1.2, 1.2);
    float dark = textureLod(shade, uv, 0.0).r, far_ = 1.0 - soft * 0.13 * near01(1.0, 7.0, length(q)), alpha = mix(1.0, dark, bare);
    col = ground * ink_(vec3(far_ * (1.0 - dark))).r * (1.0 - bare) * (1.0 - c.a);
    all = c.a + alpha * (1.0 - c.a);
  }
  col += ink_(c.rgb) * c.a;
  o = vec4(col + dither(gl_FragCoord.xy) * all, all);
}`;

/** What of the case stands in front of the blade. */
const tapeFrontFrag = `${tapeHead}
in vec2 uv;
out vec4 o;
uniform float mouth;
${tapeKit}
${tapeCaseKit}
void main() {
  float height = 0.0;
  vec4 c = case_(ray(gl_FragCoord.xy), height);
  c.a *= step(mouth, height);
  o = vec4(ink_(c.rgb) * c.a, c.a);
}`;

/** The blade as a strip of spring steel. */
const tapeBladeVert = `#version 300 es
precision highp float;
precision highp sampler2D;
layout(location = 0) in vec2 corner;
uniform sampler2D profile;
uniform mat4 view;
uniform vec4 span;                // from and to, outwards from the wire; mouth; gap between nodes
uniform vec4 make;                // hollow, lock, skirt, steps per blade width
uniform float out_, offset, nodes;
out vec3 P;
out vec4 S;                       // steps, across, distance from the hook, speed up and down
out vec2 lean;
vec2 node(int i) { return i < 0 ? vec2(0.0) : texelFetch(profile, ivec2(min(i, int(nodes) - 1), 0), 0).rg; }
void main() {
  float q = mix(span.x, span.y, corner.x), w = corner.y * (0.5 + make.z), at = max(q, 0.0) / span.w, k = floor(at), f = at - k;
  int i = int(k);
  vec2 a = node(i - 1), b = node(i), c = node(i + 1), d = node(i + 2);
  vec2 h = b + 0.5 * f * (c - a + f * (2.0 * a - 5.0 * b + 4.0 * c - d + f * (3.0 * (b - c) + d - a)));
  float slope = 0.5 * ((c.x - a.x) + 2.0 * f * (2.0 * a.x - 5.0 * b.x + 4.0 * c.x - d.x) + 3.0 * f * f * (3.0 * (b.x - c.x) + d.x - a.x)) / span.w;
  if (q <= 0.0) { h = vec2(0.0); slope = 0.0; }
  float bent = abs(a.x - 2.0 * b.x + c.x) / (span.w * span.w);
  // The roller in the mouth presses the hollow flat, and so does a sharp bend.
  float grip = exp(-q * q * 2.4) * (0.45 + 0.45 * make.y), hollow = make.x * (1.0 - grip) / (1.0 + bent * 0.5);
  float dip = 0.035 * make.y * exp(-q * q * 4.0);
  float z = span.z + h.x - dip + hollow * (4.0 * w * w - 0.3);
  P = vec3(-q, w, z);
  S = vec4(offset - q * make.w, w, out_ - q, h.y);
  lean = vec2(-slope, hollow * 8.0 * w);
  gl_Position = view * vec4(P, 1.0);
}`;

const tapeBladeFrag = `${tapeHead}
in vec3 P;
in vec4 S;
in vec2 lean;
out vec4 o;
uniform sampler2D figures;
uniform vec4 make;
uniform vec4 sheet;               // texels: length of a figure's stretch, height; blade widths it is high; its middle
uniform vec4 count;               // steps per figure, per red one; first and last step
uniform vec4 lines;               // half a short line, half a long one, in steps; the cell that is number zero; ticks up or down
uniform vec3 enamel, ink, mark;
uniform vec2 rush;                // half the way in steps while the shutter is open; seconds it is open
uniform float gloss, lock, faded, wireAt, dense;   // dense: texels per step
uniform int shots;
${tapeKit}
float comb(float s, float b, float every, float half_) {
  float lo = (s - b) / every, hi = (s + b) / every, k = half_ / every, i = floor(lo + 0.5), j = floor(hi + 0.5);
  float A = i * 2.0 * k + clamp(lo - i + k, 0.0, 2.0 * k), B = j * 2.0 * k + clamp(hi - j + k, 0.0, 2.0 * k);
  return (B - A) / (hi - lo);
}
float reach_(float long_, float e, float b) { return clamp((long_ - e) / (2.0 * b) + 0.5, 0.0, 1.0); }
/** The lines, averaged over a stretch along the blade and one across: black, red. */
vec2 ruled(float s, float w, float bs, float bw) {
  float e = 0.5 - w * lines.w, f = 0.5 + w * lines.w, M = count.x;
  float a = reach_(0.135, e, bw), b = reach_(0.195, e, bw), c = reach_(0.27, e, bw), d = reach_(0.10, f, bw), k = 0.0, r = 0.0;
  if (c + d > 0.0) {
    bool halves = mod(M, 2.0) < 0.5 && M > 3.5;
    float own = halves ? b : a;                                    // how far the thin line reaches that a thick one replaces
    k = (a > 0.0 ? comb(s, bs, 1.0, lines.x) * a : 0.0) + (halves && b > 0.0 ? comb(s, bs, M * 0.5, lines.x) * (b - a) : 0.0);
    k += comb(s, bs, M, lines.y) * (c + d) - (own > 0.0 ? comb(s, bs, M, lines.x) * own : 0.0);
    r = comb(s, bs, count.y, lines.y) * (c + d);
    k = max(k - r, 0.0);
  }
  return vec2(k, r) * clamp((s - count.z - 0.5) * 4.0, 0.0, 1.0) * clamp((count.w + 0.5 - s) * 4.0, 0.0, 1.0);
}
/** The figures at one moment while the shutter is open: \`level\` halves them that often along the blade. */
vec2 figure(float s, float w, float bs, float level) {
  float M = count.x, cell = floor(s / M + 0.5), local = (s - cell * M) * dense / sheet.x + 0.5, slot = mod(cell + lines.z, 32.0), wide = sheet.x * exp2(-level);
  float x = sheet.x * 2.0 * (1.0 - exp2(-level)) + clamp(local * wide, 0.5, wide - 0.5), y = (sheet.w - w) / sheet.z + 0.5;
  vec2 t = vec2(x + mod(slot, 2.0) * sheet.x * 2.0, clamp(y * sheet.y, 0.5, sheet.y - 0.5) + floor(slot * 0.5) * sheet.y) / vec2(sheet.x * 4.0, sheet.y * 16.0);
  return textureLod(figures, t, 0.0).rg * step(0.0, y) * step(y, 1.0) * mix(1.0, sheet.x / (M * dense), clamp(2.0 * bs / M, 0.0, 1.0));
}
void main() {
  vec3 dir = ray(gl_FragCoord.xy), v = -normalize(dir);
  float fs = fwidth(S.x) * 0.5, fw = fwidth(S.y) * 0.5, unit = fs / make.w;
  float sweep = S.w * rush.y * dir.y / dir.z * 0.5;               // half the way across while it is thrown up or down
  float bs = max(fs, abs(rush.x)), bw = max(fw, abs(sweep));
  float side = clamp((min(S.y + bw, 0.5) - max(S.y - bw, -0.5)) / (2.0 * bw), 0.0, 1.0);
  float ends = clamp((S.z + bs / make.w) / (2.0 * bs / make.w), 0.0, 1.0);
  float cover = side * ends;
  vec3 n = normalize(vec3(-lean.x, -lean.y, 1.0)), r = reflect(-v, n);
  vec3 K = normalize(vec3(north * 0.62 - east * 0.42, 1.0));
  vec2 inks = vec2(0.0);
  float m = float(shots), jit = m > 1.5 ? dither(gl_FragCoord.xy) * 255.0 : 0.0;
  float part = max(fs, abs(rush.x) / m), level = clamp(ceil(log2(max(2.0 * part * dense, 1.0))), 0.0, log2(sheet.x));
  for (int i = 0; i < 9; i++) {
    if (i >= shots) break;
    float tau = m > 1.5 ? (float(i) + 0.5 + jit * 0.9) / m * 2.0 - 1.0 : 0.0;
    inks += figure(S.x + rush.x * tau, S.y - sweep * tau, part, level);
  }
  inks = min(inks / m + ruled(S.x, S.y, bs, bw), 1.0);
  inks = mix(inks, inks * vec2(0.45, 0.45), faded);
  /* white enamel: a body that scatters, a clear skin that mirrors the soft box */
  float key = max(dot(n, K), 0.0) / K.z, sky = 0.5 + 0.5 * n.z;
  vec3 base = enamel * (1.0 - inks.x - inks.y) + ink * inks.x + mark * inks.y;
  float line = grit(vec2(floor((S.y + 0.5) * 210.0), 3.0)) - 0.5;
  vec3 col = base * (0.70 * key + 0.20 * sky);
  float skin = gloss + 0.35 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
  col += vec3(studio(r, 0.16) * skin * (1.0 + line * 0.25) * 2.2);
  /* the bare edge of the steel */
  float bare_ = clamp((abs(S.y) - 0.488) / fw + 0.5, 0.0, 1.0);
  col = mix(col, vec3(0.16 + 0.75 * studio(r, 0.4)), bare_ * 0.8);
  /* hook plate and rivets */
  float A = S.z, bA = bs / make.w;
  float plate = clamp((0.52 - A) / (2.0 * bA) + 0.5, 0.0, 1.0) * clamp((0.41 - abs(S.y)) / (2.0 * bw) + 0.5, 0.0, 1.0);
  float lip = near01(0.60, 0.52, A) * near01(0.50, 0.41, abs(S.y));
  col *= 1.0 - 0.45 * lip * (1.0 - plate);
  if (plate > 0.0) {
    float brush = grit(vec2(floor((S.y + 0.5) * 300.0), 11.0)) - 0.5;
    vec3 pn = normalize(vec3(n.x, n.y * 0.4 + brush * 0.10, 1.0)), pr = reflect(-v, pn);
    vec3 steel = vec3(0.20 + 0.10 * brush) + vec3(0.62) * studio(pr, 0.55) + vec3(0.16 * key);
    float rim = clamp(1.0 - (0.52 - A) / 0.02, 0.0, 1.0);
    steel += vec3(0.35) * rim * clamp(0.03 / bA, 0.0, 1.0);
    float shut = clamp(0.03 / bA, 0.0, 1.0);
    for (int i = 0; i < 2; i++) {
      float cy = i == 0 ? 0.2 : -0.2;
      vec2 rq = vec2(A - 0.195, S.y - cy);
      float rd = length(rq), on = clamp((0.056 - rd) / (2.0 * fw) + 0.5, 0.0, 1.0) * shut;
      steel *= 1.0 - 0.5 * near01(0.082, 0.052, rd) * shut;
      // A flat dome: light where it leans towards the lamp, a dark ring where it meets the plate.
      vec3 bn = normalize(vec3(rq / 0.056 * 0.6, 1.0));
      steel = mix(steel, vec3(0.05 + 0.50 * pow(max(dot(bn, normalize(vec3(north * 0.6 - east * 0.5, 0.9))), 0.0), 3.0)) + vec3(0.25) * studio(reflect(-v, bn), 0.3) + 0.03, on);
    }
    col = mix(col, steel, plate);
  }
  /* the rivet at the other end */
  float past = S.x - count.w;
  vec2 zq = vec2(past / make.w - 0.17, abs(S.y) - 0.365);
  float zd = length(zq), zo = clamp((0.055 - zd) / (2.0 * fw) + 0.5, 0.0, 1.0);
  col *= 1.0 - 0.5 * near01(0.085, 0.05, zd) * step(0.0, past);
  vec3 zn = normalize(vec3(zq.x, zq.y * sign(S.y), 0.04));
  col = mix(col, vec3(0.10) + vec3(0.9) * studio(reflect(-v, zn), 0.3), zo);
  /* in the mouth it is dark, and the wire lays a fine shadow */
  float x = P.x - wireAt;
  col *= 1.0 - 0.62 * near01(-0.10, 0.34, x) - 0.10 * near01(-0.55, 0.0, x);
  float wx = (x - 0.035) / (0.028 + 0.018 * (1.0 - lock));
  col *= 1.0 - 0.38 * exp(-wx * wx);
  o = vec4((ink_(col) + dither(gl_FragCoord.xy)) * cover, cover);
}`;

/** The lip of the hook: a bar of steel across the end of the blade. */
const tapeLipVert = `#version 300 es
layout(location = 0) in vec2 corner;
uniform vec4 rect;                // in clip space
void main() { gl_Position = vec4(mix(rect.xy, rect.zw, corner), 0.0, 1.0); }`;
const tapeLipFrag = `${tapeHead}
out vec4 o;
uniform vec4 lip;                 // x of its inner face, height of the blade there, slope, way during the shutter
uniform vec4 size;                // thickness, half width, above and below the blade
uniform float shades;
uniform int shots;
${tapeKit}
void main() {
  vec3 dir = ray(gl_FragCoord.xy), v = -normalize(dir);
  vec3 a = meet(dir, lip.y + size.z), b = meet(dir, lip.y - size.w);
  a.x += lip.z * size.z; b.x -= lip.z * size.w;
  vec2 run = b.xy - a.xy;
  float px = length(a - eye) / (scale * far), m = float(shots), jit = m > 1.5 ? dither(gl_FragCoord.xy) * 255.0 : 0.0, slot = abs(lip.w) / m;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 9; i++) {
    if (i >= shots) break;
    float tau = m > 1.5 ? (float(i) + 0.5 + jit * 0.9) / m - 0.5 : 0.0, x0 = lip.x + lip.w * tau;
    vec2 c = vec2(x0 - size.x * 0.5, 0.0), h = vec2(size.x * 0.5, size.y);
    vec2 q = abs(a.xy - c) - h;
    float bx = px + slot, face = clamp(0.5 - q.x / bx, 0.0, 1.0) * clamp(0.5 - q.y / px, 0.0, 1.0);
    /* the first wall the ray meets on its way down: a box needs no marching */
    vec2 way = vec2(abs(run.x) < 1e-5 ? 1e-5 : run.x, abs(run.y) < 1e-5 ? 1e-5 : run.y);
    vec2 t0 = (c - sign(way) * (h + vec2(slot * 0.5, 0.0)) - a.xy) / way, t1 = (c + sign(way) * (h + vec2(slot * 0.5, 0.0)) - a.xy) / way;
    float tn = max(t0.x, t0.y), tf = min(min(t1.x, t1.y), 1.0), len = max(length(run), 1e-4);
    float wall = clamp((tf - max(tn, 0.0)) * len / px, 0.0, 1.0) * step(0.0, tf) * clamp((size.x + slot) > 0.0 ? size.x / (size.x + slot) : 1.0, 0.0, 1.0);
    vec3 wn = t0.x > t0.y ? vec3(-sign(way.x), 0.0, 0.0) : vec3(0.0, -sign(way.y), 0.0);
    float depth = clamp(tn, 0.0, 1.0);
    vec3 wr = reflect(-v, wn);
    // Polished steel standing on end mirrors the table: bright below, a dark horizon, the room above.
    vec3 side = mix(vec3(0.045), vec3(0.42), near01(0.30, 1.0, depth)) + vec3(0.16) * near01(0.26, 0.0, depth) + vec3(0.10) * wn.y * wn.y;
    vec2 e = vec2(clamp((a.x - c.x) / h.x, -1.0, 1.0), clamp(a.y / h.y, -1.0, 1.0));
    vec3 tn3 = normalize(vec3(e.x * e.x * e.x * 0.55, pow(abs(e.y), 24.0) * sign(e.y), 1.0));
    float hair = grit(vec2(floor(a.y * 260.0), 5.0)) - 0.5;
    vec3 top = vec3(0.15 + 0.08 * hair) + vec3(0.42) * studio(reflect(-v, tn3), 0.35) + vec3(0.16) * max(dot(tn3, normalize(vec3(north * 0.6 - east * 0.4, 1.0))), 0.0);
    float all = max(face, wall);
    sum += vec4(mix(side, top, all > 0.0 ? face / all : 0.0), 1.0) * all;
  }
  sum /= m;
  vec3 col = sum.a > 0.0 ? sum.rgb / sum.a : vec3(0.0);
  col *= shades;
  o = vec4((ink_(col) + dither(gl_FragCoord.xy)) * sum.a, sum.a);
}`;

/** The wire over the blade. */
const tapeWireVert = `#version 300 es
layout(location = 0) in vec2 corner;
uniform vec4 line;                // from, to, in device pixels
uniform vec2 stage;
uniform float wide;
out float off;
out float along;
void main() {
  vec2 d = normalize(line.zw - line.xy), p = mix(line.xy, line.zw, corner.x);
  off = (corner.y * 2.0 - 1.0) * wide;
  along = corner.x;
  gl_Position = vec4((p + vec2(-d.y, d.x) * off) / stage * 2.0 - 1.0, 0.0, 1.0);
}`;
const tapeWireFrag = `${tapeHead}
in float off;
in float along;
out vec4 o;
uniform vec3 mark;
uniform float thick, swing, round_;
${glslKit}
void main() {
  // A plucked wire: widest in the middle, faint where it is fast.
  float s = swing * sin(3.14159 * clamp((along - round_) / (1.0 - 2.0 * round_), 0.0, 1.0));
  float reach = thick * 0.5 + s, all = clamp(reach + 0.5 - abs(off), 0.0, 1.0), thin = thick / (thick + 1.6 * s);
  float glint = 0.35 * clamp(1.0 - abs(off + thick * 0.18) / (thick * 0.3), 0.0, 1.0) * step(2.5, thick) * thin;
  float a = all * thin;
  o = vec4(toSrgb(mark * (1.0 + glint) + glint * 0.12) * a, a);
}`;

/* =========================================================================== pieces/tape/print */

const TAPE_SLOTS = 32;

/** Even widths for figures, so that a running number does not jump about. */
function tapeSet(ctx: CanvasRenderingContext2D, words: string, size: number) {
  let digit = 0;
  for (const d of '0123456789') digit = Math.max(digit, ctx.measureText(d).width);
  const list = [...words].map((c) => { const own = ctx.measureText(c).width; return { c, w: /\d/.test(c) ? digit : own, own }; });
  // Large figures want to stand closer than the font has them.
  const tight = size * -0.03;
  return { list, tight, width: list.reduce((a, g) => a + g.w + tight, -tight) };
}
function tapeWrite(ctx: CanvasRenderingContext2D, set: ReturnType<typeof tapeSet>, x: number, y: number) {
  for (const g of set.list) { ctx.fillText(g.c, x + (g.w - g.own) / 2, y); x += g.w + set.tight; }
}
const tapeCanvas = () => { const c = document.createElement('canvas'); return { c, x: c.getContext('2d', { willReadFrequently: true })! }; };

/**
 * The figures on the blade. Thirty-two places that are printed again whenever another figure comes by; next to
 * each its copies squeezed to a half, a quarter … of the length: what an open shutter sees while the blade runs.
 */
class TapeFigures {
  tex: Tex | null = null;
  long = 0;
  high = 0;
  private slots: string[] = [];
  private pad = tapeCanvas();
  private g: GL;
  constructor(g: GL) { this.g = g; }

  /** `long` texels for the length of one figure's stretch, `high` across the blade. */
  size(long: number, high: number) {
    this.slots = [];
    if (this.tex && long === this.long && high === this.high) return;
    if (this.tex) this.g.gl.deleteTexture(this.tex.tex);
    this.long = long;
    this.high = high;
    this.tex = this.g.texture({ data: null, width: long * 4, height: high * (TAPE_SLOTS / 2), channels: 4 });
    this.pad.c.width = long * 2;
    this.pad.c.height = high;
  }

  /** `texels` per blade width, `stretch` times as many along it; `room` in texels for the word; `tall` in blade widths; `upright`: the blade runs down the picture. */
  print(cell: number, k: TapeScale, face: string, texels: number, stretch: number, room: number, tall: number, upright: boolean) {
    const at = ((cell % TAPE_SLOTS) + TAPE_SLOTS) % TAPE_SLOTS, step = cell * k.major + k.origin;
    const words = step < 0 || step > k.total ? '' : k.figure(step), red = (((step - k.origin) % k.red) + k.red) % k.red === 0, key = `${words}/${red}`;
    if (this.slots[at] === key) return;
    this.slots[at] = key;
    const { c, x } = this.pad, { long: L, high: H } = this;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.globalCompositeOperation = 'source-over';
    x.fillStyle = '#000';
    x.fillRect(0, 0, c.width, H);
    if (words) {
      // Red ink in one channel, black in another.
      x.fillStyle = red ? '#0f0' : '#f00';
      // One size for all of them, or the scale would not read as one.
      let px = tall * texels / 0.72;
      x.font = fontAt(face, px);
      const longest = Math.max(...[k.figure(k.origin + k.major * (k.origin < 0 ? 1 : 0)), k.figure(k.total)].map((w) => tapeSet(x, w, px).width));
      px *= Math.min(1, (upright ? H * 0.98 : room) / longest);
      x.font = fontAt(face, px);
      const set = tapeSet(x, words, px);
      const m = x.measureText('0'), up = m.actualBoundingBoxAscent;
      x.save();
      x.beginPath(); x.rect(0, 0, L, H); x.clip();
      x.translate(L / 2, H / 2);
      x.scale(stretch, 1);
      if (upright) x.rotate(-Math.PI / 2);
      tapeWrite(x, set, -set.width / 2, up / 2);
      x.restore();
      x.imageSmoothingEnabled = true;
      for (let w = L, a = 0; w > 1; w /= 2) { x.drawImage(c, a, 0, w, H, a + w, 0, w / 2, H); a += w; }
    }
    const { gl } = this.g;
    gl.bindTexture(gl.TEXTURE_2D, this.tex!.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, (at % 2) * L * 2, (at >> 1) * H, gl.RGBA, gl.UNSIGNED_BYTE, c);
  }
}

/** The number on the case. While it runs, every figure the open shutter saw is there with its share of the light. */
class TapeReading {
  tex: Tex | null = null;
  private pad = tapeCanvas();
  private key = '';
  private g: GL;
  constructor(g: GL) { this.g = g; }
  forget() { this.key = ''; }

  draw(w: number, h: number, values: string[], widest: string[], unit: string, face: string, stack: boolean) {
    const key = JSON.stringify([w, h, values, widest, unit, face, stack]);
    if (key === this.key) return;
    this.key = key;
    const { c, x } = this.pad;
    if (c.width !== w || c.height !== h || !this.tex) {
      c.width = w; c.height = h;
      if (this.tex) this.g.gl.deleteTexture(this.tex.tex);
      this.tex = this.g.texture({ data: null, width: w, height: h, channels: 4 });
    }
    x.globalCompositeOperation = 'source-over';
    x.fillStyle = '#000';
    x.fillRect(0, 0, w, h);
    const small = 0.34, gap = 0.1;
    x.font = fontAt(face, 100);
    const figure = Math.max(...widest.map((s) => tapeSet(x, s, 100).width)), tail = unit ? x.measureText(unit).width * small : 0;
    const cap = x.measureText('0').actualBoundingBoxAscent || 72;
    // A short unit stands behind the number, a long one below it.
    const below = stack || tail > figure * 0.6, across = below ? Math.max(figure, tail) : figure + (tail ? tail + gap * 100 : 0), down = below ? cap * 1.6 : cap;
    const size = 100 * Math.min(w / across, h / down) * 0.995;
    x.font = fontAt(face, size);
    const top = (h - down * size / 100) / 2, line = top + cap * size / 100;
    const sets = values.map((v) => tapeSet(x, v, size)), left = 0;
    x.globalCompositeOperation = 'lighter';
    const part = 255 / values.length;
    sets.forEach((s) => { x.fillStyle = `rgb(${part},${part},${part})`; tapeWrite(x, s, left, line); });
    x.globalCompositeOperation = 'source-over';
    if (unit) {
      x.font = fontAt(face, size * small);
      x.fillStyle = '#fff';
      const shown = Math.max(...sets.map((s) => s.width));
      x.fillText(unit, below ? left : left + shown + gap * size, below ? line + size * small * 1.28 : line);
    }
    const { gl } = this.g;
    gl.bindTexture(gl.TEXTURE_2D, this.tex.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c);
  }
}

/* =========================================================================== pieces/tape/world */

const TAPE_DT = 1 / 480;
/** Points along the blade, from the wire outwards, and how far apart (in blade widths). */
const TAPE_NODES = 72;
const TAPE_GAP = 0.2;

/** Who is moving the blade: nobody (it is on its way to a step), a hand, its own speed, the spring in the case. */
type TapeMode = 'step' | 'hand' | 'coast' | 'home';

interface TapeState {
  /** Steps pulled out, and steps per second. */
  u: number;
  v: number;
  mode: TapeMode;
  target: number;
  /** What the spring in the case pulls with, in steps/s². */
  pull: number;
  /** Where hand and blade were when they met. */
  handAt: number;
  bladeAt: number;
  since: number;
  strayed: number;
  down: boolean;
  /** Where the finger presses, in blade widths from the wire; below zero: nowhere. */
  press: number;
  /** The case on the table: how far it is pushed. */
  c: number;
  cv: number;
  /** The lock on the blade, 0..1. */
  lock: number;
  /** The last thing that made the wire tremble. */
  hit: number;
  force: number;
  /** Height of the blade above its place in the mouth, and its speed. */
  z: Float64Array;
  w: Float64Array;
}

/** What the film does at time t: where its hand holds the blade (steps), or that it has let go of everything. */
interface TapeCue { hand: number; holds: boolean; home: boolean }

interface TapeWorld {
  scale: TapeScale;
  /** Blade widths per step. */
  pitch: number;
  /** Steps under one whole stage, along the blade. */
  reach: number;
  /** Where the wire is, as a fraction of the stage along the blade. */
  wire: number;
  upright: boolean;
  /** Seconds a throw lasts. */
  glide: number;
  /** Stays where it is let go. */
  locks: boolean;
  /** Height of the mouth above the table. */
  mouth: number;
  /** How firmly it is kept at that height: in the film it may hang and whip, on a page it comes to rest at once. */
  firm: number;
  start: number;
  cue: ((t: number) => TapeCue) | null;
}

/** The value a state stands for: a hand and a throw carry it along, everything else has already decided. */
const tapeValue = (s: TapeState, k: TapeScale) => k.value(s.mode === 'hand' || s.mode === 'coast' ? s.u : s.target);

function tapeWorld(w: TapeWorld): SimSpec<TapeState> {
  const { scale: k, pitch } = w, N = TAPE_NODES, dx = TAPE_GAP, dt = TAPE_DT;
  const bend = new Float64Array(N);

  /** One step of the blade as a beam: stiff, heavy, held in the mouth, free or in somebody's hand at the other end. */
  const beam = (s: TapeState, held: boolean, t: number, drag: number) => {
    const { z, w: v } = s, long = s.u * pitch / dx, last = Math.min(N - 1, Math.floor(long));
    if (last < 2) { z.fill(0); v.fill(0); return; }
    const far = last === N - 1, rush = clamp(Math.abs(s.v) * pitch / 60);
    const Z = (i: number) => (i < 0 ? 0 : z[i]);
    for (let i = 1; i <= last; i++) {
      // Beyond a free end the blade would simply go straight on.
      const a = Z(i - 2), b = Z(i - 1), c = z[i], e1 = 2 * z[last] - z[last - 1], e2 = 3 * z[last] - 2 * z[last - 1];
      const d = i + 1 > last ? e1 : z[i + 1], e = i + 2 > last ? (i + 2 === last + 1 ? e1 : e2) : z[i + 2];
      const curve = (b - 2 * c + d) / (dx * dx), stiff = (a - 4 * b + 6 * c - 4 * d + e) / (dx ** 4);
      let f = -60 * stiff + 60 * curve - w.firm * c - (w.firm > 100 ? 40 : 1.5) - drag * v[i];
      // Air and the hook's own flutter, stronger the faster it goes.
      f += rush * rush * (held ? 120 : 900) * Math.sin(i * dx * 1.05 + t * 52) * Math.min(1, i / 9);
      if (s.press >= 0) { const g = i * dx - s.press; f -= 260 * Math.exp(-g * g * 5) * clamp((c + 0.16) / 0.1); }
      // Steel gives short ripples back as heat long before the long ones.
      const wa = i > 0 ? v[i - 1] : 0, wb = i < last ? v[i + 1] : v[i];
      bend[i] = f + (2.2 / (dx * dx)) * (wa - 2 * v[i] + wb);
    }
    if (held && last > 3) { const n = far ? N - 1 : last; bend[n] += (0.12 - z[n]) * 2600 - v[n] * 70; }
    for (let i = 1; i <= last; i++) {
      v[i] += bend[i] * dt;
      z[i] += v[i] * dt;
      const floor = 0.05 - w.mouth;
      if (z[i] < floor) { z[i] = floor; if (v[i] < 0) v[i] *= -0.25; }
    }
    z[0] = v[0] = 0;
    for (let i = last + 1; i < N; i++) { z[i] = Math.max(0.05 - w.mouth, z[last] + (z[last] - z[last - 1]) * (i - last)); v[i] = v[last]; }
  };

  const init = (): TapeState => {
    const s: TapeState = {
      u: w.start, v: 0, mode: 'step', target: w.start, pull: 0, handAt: 0, bladeAt: 0, since: 0, strayed: 0, down: false, press: -1,
      c: 0, cv: 0, lock: 1, hit: -9, force: 0, z: new Float64Array(N), w: new Float64Array(N),
    };
    // Let it hang before anybody looks.
    for (let i = 0; i < 1500; i++) beam(s, false, 0, 26);
    s.w.fill(0);
    return s;
  };

  const advance = (s: TapeState, t: number, input: InputTrack) => {
    const touch = input.at(t), before = Math.round(s.u), along = (w.upright ? touch.y : touch.x), owned = input.touches.length > 0 && t >= input.touches[0].t;
    const cue = !owned && w.cue ? w.cue(t) : null;

    for (const q of input.sent(t - dt, t)) {
      s.target = k.steps(Number(q.value));
      // All the way back is the spring's business.
      s.mode = s.target === 0 && s.u * pitch > 3 ? 'home' : 'step';
      s.down = touch.down;
    }
    if (touch.down && !s.down) { s.mode = 'hand'; s.handAt = along; s.bladeAt = s.u; s.since = t; s.strayed = 0; }
    if (!touch.down && s.down && s.mode === 'hand') {
      const tap = s.strayed < 0.012 && t - s.since < 0.35;
      if (!w.locks) { s.mode = 'home'; s.target = 0; }
      else if (tap && along < w.wire) { s.mode = 'step'; s.target = clamp(Math.round(s.bladeAt + (along - w.wire) * w.reach), 0, k.total); }
      else s.mode = 'coast';
    }
    s.down = touch.down;
    s.press = touch.down && s.mode === 'hand' ? (w.wire - along) * w.reach * pitch : -1;
    if (s.press < 0) s.press = -1;

    let push = 0; // what a hand asks for beyond the ends
    if (cue && cue.holds) { s.mode = 'hand'; }
    else if (cue && s.mode === 'hand') { s.mode = 'step'; s.target = clamp(Math.round(s.u), 0, k.total); }
    if (cue?.home && s.mode !== 'home' && s.target !== 0) { s.mode = 'home'; s.target = 0; s.pull = 0; }

    if (s.mode === 'hand') {
      const raw = cue ? cue.hand : s.bladeAt - (along - s.handAt) * w.reach;
      s.strayed = Math.max(s.strayed, Math.abs(along - s.handAt));
      // The detent: near a step the blade holds back, between two it jumps.
      const want = raw - (cue ? 0 : 0.55 * Math.sin(raw * Math.PI * 2) / (Math.PI * 2)), was = s.u;
      s.u += (want - s.u) * (1 - Math.exp(-dt * (cue ? 400 : 130)));
      if (s.u < 0) { push = raw; s.u = 0; }
      if (s.u > k.total) { push = raw - k.total; s.u = k.total; }
      s.v += ((s.u - was) / dt - s.v) * (1 - Math.exp(-dt / 0.022));
      s.target = clamp(Math.round(s.u), 0, k.total);
    } else if (s.mode === 'coast') {
      s.v *= Math.exp(-dt * 3.4 / w.glide);
      s.v -= Math.sign(s.v) * Math.min(Math.abs(s.v), dt * 10 / w.glide);
      s.u += s.v * dt;
      if (Math.abs(s.v) * pitch < 1.7 || t - s.since > 9) { s.mode = 'step'; s.target = clamp(Math.round(s.u + s.v * 0.05), 0, k.total); }
    } else if (s.mode === 'home') {
      if (!s.pull) s.pull = Math.max(2 * s.u / 0.4 ** 2, 60 / pitch);
      s.v -= s.pull * dt;
      s.u += s.v * dt;
      if (s.u <= 0) { s.mode = 'step'; s.pull = 0; }
    } else {
      const ends = s.target === 0 || s.target === k.total, a = s.target - s.u;
      s.v += (a * 1500 - s.v * (ends ? 52 : 58)) * dt;
      s.u += s.v * dt;
      if (Math.abs(a) < 1e-4 && Math.abs(s.v) < 1e-3) { s.u = s.target; s.v = 0; }
    }
    if (s.mode !== 'home') s.pull = 0;

    /* The hook against the mouth, or the rivet at the other end of the blade. */
    const jar = (side: number) => {
      const speed = Math.abs(s.v) * pitch;
      if (speed > 0.8) {
        s.cv += side * Math.min(4.2, 0.35 + speed * 0.06);
        s.hit = t; s.force = clamp(speed / 14, 0.25, 1);
        for (let i = 1; i < N; i++) s.w[i] += Math.min(3, speed * 0.1) * Math.sin(i * 0.5);
      }
      s.v *= speed > 6 ? -0.035 : -0.12;
    };
    if (s.mode !== 'hand') {
      if (s.u < 0) { s.u = 0; jar(1); if (s.target !== 0) s.target = 0; }
      if (s.u > k.total) { s.u = k.total; jar(-1); if (s.target !== k.total) s.target = k.total; }
    }
    // Pulled past its end the blade takes the case along, which does not slide easily.
    const over = push * pitch, lean = -Math.sign(over) * 0.16 * (1 - Math.exp(-Math.abs(over) * 1.1));
    s.cv += ((lean - s.c) * 2600 - s.cv * 46) * dt;
    s.c += s.cv * dt;
    if (Math.abs(s.c) < 1e-5 && Math.abs(s.cv) < 1e-4 && !push) s.c = s.cv = 0;

    const now = Math.round(s.u), speed = Math.abs(s.v);
    if (now !== before && speed * pitch < 9) { s.hit = t; s.force = 0.34; }
    const shut = s.mode === 'step' && Math.abs(s.u - s.target) < 0.3 && speed < 30 ? 1 : 0, was = s.lock;
    s.lock += (shut - s.lock) * (1 - Math.exp(-dt * (shut ? 55 : 30)));
    if (shut && was < 0.5 && s.lock >= 0.5) { s.hit = t; s.force = Math.max(0.7, s.force * 0.5); for (let i = 1; i < 14; i++) s.w[i] -= 0.9 * Math.sin((i / 14) * Math.PI); }
    beam(s, !!cue && cue.holds, t, s.mode === 'home' ? 5 : 15);
  };

  return { dt, every: 48, init, advance, clone: (s) => ({ ...s, z: s.z.slice(), w: s.w.slice() }) };
}

/* =========================================================================== pieces/tape/stage */

/** Lengths are in blade widths. The wire is at x = 0, the blade runs out towards -x, z points away from the table. */
interface TapeStage {
  upright: boolean;
  /** Pixels per blade width when the value is read, and the closest the lens ever comes. */
  scale: number;
  near: number;
  /** Where the wire crosses the axis of the blade, in fractions of the stage. */
  at: [number, number];
  /** The case: right end, half height, thickness; the notch: half height, depth. */
  right: number;
  half: number;
  top: number;
  slot: number;
  deep: number;
  mouth: number;
  /** Where the number stands: x from, x to, half height (across the blade). */
  box: [number, number, number, number];
  /** Blade widths per step. */
  pitch: number;
  /** The unit under the number, not behind it. */
  stack: boolean;
  /** Half the width of a thin line of the scale, in blade widths. */
  line: number;
}

function tapeStage(W: number, H: number, live: boolean, pitch: number, dpr: number): TapeStage {
  const upright = !live && H > W * 1.12;
  const slot = 0.56, mouth = live ? 0.27 : 0.5, top = mouth + 0.22;
  if (live) {
    // Quiet proportions: the blade as high as the box allows, the case on the right with the number in it.
    const scale = Math.round(Math.min(H * 0.56, W * 0.19, 96)), half = Math.min(0.86, (H / 2 - 7) / scale);
    const px = Math.max(1, Math.round(0.018 * scale * dpr)), wide = Math.max(0.42 * W, Math.min(0.5 * W, scale * 2.7));
    // Lines fall on whole pixels when the blade rests.
    const x = Math.round(W - wide - 8 + scale * 0.12) + (px % 2 ? 0.5 / dpr : 0), right = (W - 8 - x) / scale, deep = 0.3;
    return { upright, scale, near: scale, at: [x / W, 0.5], right, half, top, slot, deep, mouth, box: [deep + 0.2, right - 0.2, -half + 0.2, half - 0.2], pitch: Math.max(2, Math.round(pitch * dpr) / dpr) / scale, stack: false, line: px / dpr / scale / 2 };
  }
  // In the film two figures and a half fit between the wire and the edge of the picture.
  if (upright) {
    const scale = Math.min(W * 0.5, H * 0.3), half = Math.min(1.1, (W / scale) * 0.46), deep = 0.3, right = 3.4;
    const y = 0.56, low = ((1 - y) * H) / scale;
    return { upright, scale, near: scale * 1.25, at: [0.5, y], right, half, top, slot, deep, mouth, box: [deep + 0.2, low - 0.28, -half + 0.12, half - 0.12], pitch: ((y * H) / scale / 17.2) * (pitch / 7), stack: true, line: 0.0085 };
  }
  const scale = Math.min(H * 0.41, W * 0.285), half = 0.88, deep = 0.3, x = 0.43;
  const room = ((1 - x) * W) / scale;
  return { upright, scale, near: scale * 1.3, at: [x, 0.53], right: Math.max(room + 2, 4), half, top, slot, deep, mouth, box: [deep + 0.16, Math.min(room - 0.2, 2.6), -0.62, 0.36], pitch: ((x * W) / scale / 18) * (pitch / 7), stack: true, line: 0.0085 };
}

interface TapeCamera {
  /** Unit vectors of the picture in the world, and where the lens is. */
  R: [number, number, number];
  U: [number, number, number];
  eye: [number, number, number];
  /** From the lens to the point it looks at, and pixels per unit there. */
  far: number;
  scale: number;
  /** The point it looks at, in pixels of the stage, y up. */
  mid: [number, number];
  /** 4×4, column by column. */
  view: Float32Array;
}

/** `close` 0 far off … 1 for reading … beyond that, closer. `tilt` and `yaw` in degrees off the vertical. */
function tapeCamera(st: TapeStage, W: number, H: number, close: number, tilt: number, yaw: number, roll: number, slide: number, live: boolean): TapeCamera {
  const rad = Math.PI / 180, a = tilt * rad, b = yaw * rad, c = roll * rad;
  const X = st.upright ? [0, 1, 0] : [1, 0, 0], Y = st.upright ? [-1, 0, 0] : [0, 1, 0];
  // Turn about the picture's own axes, starting straight above the table.
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c);
  const local = (x: number, y: number, z: number): [number, number, number] => [X[0] * x + Y[0] * y, X[1] * x + Y[1] * y, z];
  const r0 = [cb, 0, -sb], u0 = [sa * sb, ca, sa * cb], f = [ca * sb, -sa, ca * cb];
  const r1 = r0.map((v, i) => v * cc + u0[i] * sc), u1 = u0.map((v, i) => v * cc - r0[i] * sc);
  const R = local(r1[0], r1[1], r1[2]), U = local(u1[0], u1[1], u1[2]), F = local(f[0], f[1], f[2]);
  const far = live ? 60 : mix(15, 8.5, close), scale = st.scale * (close <= 1 ? mix(0.42, 1, close) : mix(1, st.near / st.scale, close - 1));
  const look = [slide, 0, st.mouth];
  const eye = [0, 1, 2].map((i) => look[i] + F[i] * far) as [number, number, number];
  const mid: [number, number] = [st.at[0] * W, (1 - st.at[1]) * H];
  const cx = (mid[0] / W) * 2 - 1, cy = (mid[1] / H) * 2 - 1, kx = (2 * scale * far) / W, ky = (2 * scale * far) / H;
  const dot = (p: readonly number[]) => p[0] * eye[0] + p[1] * eye[1] + p[2] * eye[2];
  const re = dot(R), ue = dot(U), fe = dot(F), view = new Float32Array(16);
  for (let i = 0; i < 3; i++) { view[i * 4] = kx * R[i] - cx * F[i]; view[i * 4 + 1] = ky * U[i] - cy * F[i]; view[i * 4 + 2] = 0; view[i * 4 + 3] = -F[i]; }
  view[12] = -kx * re + cx * fe; view[13] = -ky * ue + cy * fe; view[14] = 0; view[15] = fe;
  return { R, U, eye, far, scale, mid, view };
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

/* ================================================================================= pieces/tape */

/**
 * Tape: a steel measuring tape that is a number field. The blade runs out of a black case, the wire over its mouth
 * says how far, the case says it in large figures. A hand, a key and the page all move the same blade: it has mass,
 * clicks from step to step, coasts, hits its ends, and rushes home when nobody holds it.
 *
 * scale.ts knows what the numbers mean, world.ts moves things, stage.ts sets them up for the film or for a page,
 * print.ts prints the figures, shaders.ts lights it.
 */
const tapeParams = {
  ...controlParams,
  value: num(21.3, '數值', { min: -100000, max: 100000, step: 0.1, hint: '會自動貼齊刻度' }),
  min: num(0, '最小值', { min: -100000, max: 100000, step: 1 }),
  max: num(90, '最大值', { min: -100000, max: 100000, step: 1 }),
  step: num(0.1, '一格多少', { min: 0.001, max: 1000, step: 0.001, hint: '拖曳、方向鍵都以一格為單位' }),
  major: num(10, '幾格標一個數字', { min: 2, max: 20, step: 1 }),
  unit: text('cm', '單位', { max: 8, hint: '印在外殼的數字後面，可留空' }),
  label: text('長度', '欄位名稱', { max: 40, hint: '給螢幕報讀，畫面上不出現' }),
  pitch: num(7, '刻度疏密', { min: 4, max: 14, step: 0.5, unit: 'px', hint: '放進頁面時一格的寬度；手指操作建議 6 以上' }),
  glide: num(1, '滑行', { min: 0.3, max: 1.5, unit: '×', hint: '甩出去以後滑多久' }),
  lock: flag(true, '放手後鎖住', { hint: '關掉的話，一放手就捲回最小值' }),
  font: font('600 "Helvetica Neue", Helvetica, Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  ground: color('#f4f4f2', '底色', { clear: true, hint: '設成透明時影子會留著' }),
  shell: color('#0a0a0a', '外殼顏色', { hint: '外殼上的數字自動用黑或白' }),
  blade: color('#f4f4f2', '尺面顏色', { hint: '刻度自動用黑或白' }),
  mark: color('#f0240a', '標記色', { hint: '基準線、整數刻度與鍵盤焦點' }),
};
type TapeOptions = Values<typeof tapeParams> & CommonOptions;

const TAPE_BLACK = '#0a0a0a', TAPE_WHITE = '#f4f4f2', TAPE_FIGURE = 0.37;
const tapeLight = (css: string) => { const [r, g, b] = linear(css); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const tapeOn = (css: string) => (tapeLight(css) > 0.22 ? TAPE_BLACK : TAPE_WHITE);

function tapeMount(host: Host<Values<typeof tapeParams>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const table = g.program(quadVert, tapeGroundFrag), front = g.program(quadVert, tapeFrontFrag);
  const dusk = g.program(quadVert, tapeShadeFrag), shade = g.target(8, 8, { float: true });
  const steel = g.program(tapeBladeVert, tapeBladeFrag), hook = g.program(tapeLipVert, tapeLipFrag), string = g.program(tapeWireVert, tapeWireFrag);
  const figures = new TapeFigures(g), reading = new TapeReading(g);
  const nodes = new Float32Array(TAPE_NODES * 4);
  const profile = g.texture({ data: nodes, width: TAPE_NODES, height: 1, channels: 4 });
  const quad = g.mesh({ corner: { size: 2, data: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]) } }, ['corner']);

  const COLS = 144, ROWS = 8, grid = new Float32Array((COLS + 1) * (ROWS + 1) * 2), index: number[] = [];
  for (let i = 0, k = 0; i <= COLS; i++) for (let j = 0; j <= ROWS; j++) {
    grid[k++] = i / COLS; grid[k++] = (j / ROWS) * 2 - 1;
    if (i < COLS && j < ROWS) { const a = i * (ROWS + 1) + j, b = a + ROWS + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const strip: Mesh = g.mesh({ corner: { size: 2, data: grid } }, ['corner'], new Uint16Array(index));

  let scale!: TapeScale, stage!: TapeStage, sim!: Sim<TapeState>, texels = 100, dense = 1;

  const build = () => {
    const o = host.opts;
    scale = tapeScale(o);
    stage = tapeStage(host.width, host.height, host.live, o.pitch, host.live ? Math.max(1, Math.min(2, host.dpr)) : 1);
    const span = stage.upright ? host.height : host.width, goal = scale.steps(o.value);
    sim = new Sim<TapeState>(tapeWorld({
      scale, pitch: stage.pitch, upright: stage.upright, mouth: stage.mouth, firm: host.live ? 520 : 0, glide: o.glide, locks: o.lock,
      reach: span / (stage.scale * stage.pitch), wire: stage.at[stage.upright ? 1 : 0],
      start: host.live ? goal : 0,
      cue: host.live ? null : (t) => {
        const s = host.score, far = clamp(goal * clamp(at(s, 'pull', t)) + at(s, 'creep', t) * Math.min(1, scale.total / 20), 0, scale.total);
        return { hand: far, holds: at(s, 'grip', t) > 0.5, home: at(s, 'let', t) > 0.5 };
      },
    }), host.input);
  };

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, `0123456789−.${o.unit}`);
      if (['*', 'value', 'size', 'min', 'max', 'step', 'major', 'pitch', 'live', 'lock', 'glide', 'score', 'take'].some((k) => changed.has(k))) build();
      texels = stage.near * host.dpr;
      const stretch = scale.major * stage.pitch * texels, long = Math.max(16, Math.min(512, 2 ** Math.ceil(Math.log2(stretch))));
      dense = Math.min(stretch, long) / scale.major;
      figures.size(long, Math.ceil(texels * (stage.upright ? 0.66 : TAPE_FIGURE * 1.12)));
      reading.forget();
      return 1;
    },
    onInput: (t) => sim.forget(t),
    grab: () => true,
    value: (t) => tapeValue(sim.at(t), scale),
    draw({ t, clock, quality }) {
      const { opts: o, live, dpr, score } = host, W = g.canvas.width, H = g.canvas.height, st = stage;
      const s = sim.at(clock), dt = clock - Math.floor(clock / TAPE_DT + 1e-6) * TAPE_DT;
      const u = s.u + (s.mode === 'home' || s.mode === 'coast' ? s.v * dt : 0), length = Math.max(0, u) * st.pitch, open = live ? 1 / 110 : 0.5 / 24;
      const cam = tapeCamera(st, host.width, host.height, live ? 1 : at(score, 'close', t), live ? 0 : at(score, 'tilt', t), live ? 0 : at(score, 'yaw', t), 0, 0, live);

      for (let i = 0; i < TAPE_NODES; i++) { nodes[i * 4] = s.z[i] + s.w[i] * dt; nodes[i * 4 + 1] = s.w[i]; }
      gl.bindTexture(gl.TEXTURE_2D, profile.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, TAPE_NODES, 1, gl.RGBA, gl.FLOAT, nodes);

      /* a point of the world in pixels, y up */
      const spot = (x: number, y: number, z: number): [number, number, number] => {
        const v = cam.view, w = v[3] * x + v[7] * y + v[11] * z + v[15];
        return [((v[0] * x + v[4] * y + v[8] * z + v[12]) / w * 0.5 + 0.5) * W, ((v[1] * x + v[5] * y + v[9] * z + v[13]) / w * 0.5 + 0.5) * H, w];
      };
      const off = o.disabled, bare = o.ground === 'transparent', shell = off ? '#8f908e' : o.shell, shift = s.c;
      const rush = s.v * open / 2, far = Math.min(length + Math.abs(rush) * st.pitch + 0.06, (TAPE_NODES - 1) * TAPE_GAP);

      /* figures on the blade that can be seen */
      const first = Math.floor((u - scale.origin) / scale.red), base = scale.origin + first * scale.red, per = scale.red / scale.major;
      const from = Math.floor((u - (far + 0.2) / st.pitch - base) / scale.major) - 1, to = Math.ceil((u + (st.deep + 0.2) / st.pitch - base) / scale.major) + 1;
      const room = scale.major * dense * 0.86;
      for (let c = Math.max(from, to - TAPE_SLOTS + 1); c <= to; c++) figures.print(c + first * per, scale, o.font, texels, dense / (st.pitch * texels), room / (dense / (st.pitch * texels)), st.upright ? 0.34 : TAPE_FIGURE, st.upright);

      /* the number: all it was while the shutter was open */
      const many = Math.abs(rush) > 0.3 ? clamp(Math.round(Math.abs(rush) * 2) + 1, 2, 12) : 1, rests = s.mode === 'step' && Math.abs(u - s.target) < 1.5;
      const seen = Array.from({ length: many }, (_, i) => scale.read(many > 1 ? u + rush * (((i + 0.5) / many) * 2 - 1) : rests ? s.target : u));
      const across = st.upright, bx = across ? st.box[3] - st.box[2] : st.box[1] - st.box[0], by = across ? st.box[1] - st.box[0] : st.box[3] - st.box[2];
      reading.draw(Math.round(bx * texels), Math.round(by * texels), seen.every((w) => w === seen[0]) ? [seen[0]] : seen, [scale.read(0), scale.read(scale.total)], o.unit, o.font, st.stack);

      const lens = { eye: cam.eye, R: cam.R, U: cam.U, F: cam.R.map((_, i, r) => r[(i + 1) % 3] * cam.U[(i + 2) % 3] - r[(i + 2) % 3] * cam.U[(i + 1) % 3]), mid: [cam.mid[0] * dpr, cam.mid[1] * dpr], far: cam.far, scale: cam.scale * dpr, east: st.upright ? [0, 1] : [1, 0], north: st.upright ? [-1, 0] : [0, 1] };
      const mark = linear(off ? '#8f908e' : o.mark).slice(0, 3);
      const body = {
        body_: [-0.13, st.right, st.half, st.top], notch: [st.deep, st.slot, shift, live && host.focused && !off ? 1 : 0], box: st.box, number_: reading.tex!,
        shell: linear(shell).slice(0, 3), digits: linear(tapeOn(shell)).slice(0, 3), mark, upright: st.upright ? 1 : 0,
      };
      const less = clamp(Math.round(texels / 45), 1, 5);
      g.blend('off');
      g.resize(shade, Math.ceil(W / less), Math.ceil(H / less));
      g.begin(shade, null);
      dusk.use({ ...lens, ...body, profile, less: W / shade.width, blade: [st.mouth, length, Math.abs(rush) * st.pitch * 2, TAPE_NODES * TAPE_GAP] });
      g.draw();
      g.begin(null, null);
      table.use({ ...lens, ...body, shade, ground: rgba(bare ? '#ffffff' : o.ground).slice(0, 3), bare: bare ? 1 : 0, soft: live ? 0 : 1 });
      g.draw();

      g.blend('over');
      const ink = tapeOn(o.blade);
      steel.use({
        ...lens, profile, view: cam.view, figures: figures.tex!, nodes: TAPE_NODES,
        span: [-st.deep - 0.12, far, st.mouth, TAPE_GAP], make: [0.12, s.lock, 0.05, 1 / st.pitch], out_: length, offset: u - base,
        sheet: [figures.long, figures.high, figures.high / texels, (st.upright ? -1 : 1) * -0.055], count: [scale.major, scale.red, -base, scale.total - base],
        lines: [st.line / st.pitch, st.line * 1.35 / st.pitch, (((first * per) % TAPE_SLOTS) + TAPE_SLOTS) % TAPE_SLOTS, st.upright ? -1 : 1], dense,
        enamel: linear(o.blade).slice(0, 3), ink: linear(ink).slice(0, 3), mark, rush: [rush, open], gloss: live ? 0.01 : 0.014, lock: s.lock, faded: off ? 1 : 0, wireAt: shift,
        shots: Math.abs(rush) * st.pitch * texels > 0.7 || Math.max(...s.w.map(Math.abs)) * open * texels > 1 ? (quality > 0.75 ? 9 : 6) : 1,
      });
      g.draw(strip);

      /* the hook's lip, when it is in the picture */
      if (length < (TAPE_NODES - 1) * TAPE_GAP) {
        const e = length / TAPE_GAP, i = Math.min(TAPE_NODES - 2, Math.floor(e)), z = st.mouth + s.z[i] + (s.z[i + 1] - s.z[i]) * (e - i), slope = -(s.z[i + 1] - s.z[i]) / TAPE_GAP;
        const way = -s.v * open * st.pitch, thick = live ? 0.21 : 0.15, size = [thick, 0.47, 0.15, 0.27];
        let [x0, y0, x1, y1] = [1e9, 1e9, -1e9, -1e9];
        for (let k = 0; k < 8; k++) {
          const p = spot(-length + (k & 1 ? 0.06 + Math.abs(way) : -thick - 0.1 - Math.abs(way)), k & 2 ? 0.5 : -0.5, z + (k & 4 ? 0.2 : -0.37));
          x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
        }
        hook.use({ ...lens, rect: [x0 / W * 2 - 1, y0 / H * 2 - 1, x1 / W * 2 - 1, y1 / H * 2 - 1], lip: [-length, z, slope, way], size, shades: off ? 0.8 : 1, shots: Math.abs(way) * texels > 1 ? (quality > 0.75 ? 9 : 6) : 1 });
        g.draw(quad, gl.TRIANGLE_STRIP);
      }

      /* the case again, where it stands in front */
      {
        let [x0, y0, x1, y1] = [1e9, 1e9, -1e9, -1e9];
        for (let k = 0; k < 8; k++) {
          const p = spot(k & 1 ? st.deep + 0.35 : -0.2, k & 2 ? 0.72 : -0.72, k & 4 ? st.top : 0.2);
          x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]);
        }
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(Math.floor(x0), Math.floor(y0), Math.ceil(x1 - x0), Math.ceil(y1 - y0));
        front.use({ ...lens, ...body, mouth: st.mouth });
        g.draw();
        gl.disable(gl.SCISSOR_TEST);
      }

      /* the wire, from edge to edge; plucked by every click */
      const since = clock - s.hit, lift = st.top + 0.015, a = spot(shift, -st.half + 0.004, lift), b = spot(shift, st.half - 0.004, lift);
      const thick = Math.max(1.6 * dpr, 0.019 * cam.scale * dpr), swing = s.force * Math.exp(-since / 0.075) * 0.05 * cam.scale * dpr;
      string.use({ line: [a[0], a[1], b[0], b[1]], stage: [W, H], wide: thick / 2 + swing + 1.5, thick, swing: swing < 0.15 ? 0 : swing, round_: 0.5 - 0.56 / (2 * st.half), mark });
      g.draw(quad, gl.TRIANGLE_STRIP);
      g.blend('off');
    },
    dispose: () => g.dispose(),
  };
}

const tape = define({
  id: 'tape',
  params: tapeParams,
  score: tapeScore,
  mount: tapeMount,
  control: control<TapeOptions>({
    kind: 'range',
    label: (o) => o.label,
    range: (o) => { const k = tapeScale(o); return { min: k.min, max: k.max, step: k.step }; },
    spoken: (v, o) => { const k = tapeScale(o); return `${k.read(k.steps(Number(v)))} ${o.unit}`.trim(); },
  }),
  poster: 0.8,
  ratio: 0.3,
  interactive: 'press',
  touch: 'pan-y',
  settle: 2.6,
  say: (o) => { const k = tapeScale(o); return `${o.label} ${k.read(k.steps(o.value))} ${o.unit}`.trim(); },
});

export type { Piece, ScoreEdit, Key, Ease };
export { tape };
