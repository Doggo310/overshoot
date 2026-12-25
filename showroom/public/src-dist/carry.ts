/**
 * 進位  Carry
 * 只驅動紅色那一輪，其餘字輪由小齒輪從 9 帶到 0，一輪接一輪進位。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@700&display=swap">
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { carry } from './carry';
 *   const piece = carry('#stage', {
 *     from: 0, to: 2680000, decimals: 0, unit: '$',
 *     font: '700 "Inter Tight", sans-serif',
 *   });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 carry.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={carry} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.6:1。
 * 字體　`font` 只寫字重與字體名稱，不寫字級。字體要由頁面載入，沒載入就用系統字體。
 * 環境　需要 WebGL2。沒有、或顯示卡中途斷線時，同樣的字改用 Canvas 2D 繼續動，piece.failed 是 true，piece.why 寫原因；接得回來就自動接回。一頁最好不超過八件。
 * 手勢　拖曳與輕點會錄進時間軸，循環時回到示範動作；不要互動就設 interactive: false。
 * 無障礙　系統開了「減少動態效果」時不自動播放，停在代表畫面；程式呼叫 play() 仍然會播。
 *
 * 方法　play() pause() replay() seek(秒) set({ 選項 }) destroy()　seek(秒, true) 會立刻畫完才返回
 * 讀取　time duration playing score failed why　rate 可寫　await piece.ready 等到字體與第一格就緒
 * 事件　piece.on('end', fn) 會傳回取消用的函式：ready play pause tick loop end take change fail recover
 * 輸出　ghost(秒) 取一格，capture({ width, height, fps }, 每格呼叫) 逐格輸出
 * 時間　傳 score: { tracks: { 軌道: { keys: [{ t: 秒, v: 值, e: 曲線 }] } } } 改節奏；曲線是 [x1, y1, x2, y2]、{ spring: [次數, 阻尼] }、'linear' 或 'hold'
 * 軌道　count 計數、pull 景別、orbit 環繞、focus 對焦字輪、light 柔光箱、zero 倒回
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 目標值選 1000、10000 這類整數，最後一步會帶動整排字輪，效果最重。
 * · 每一輪比前一輪晚多少起動，由「計數」軌的間隔決定；設成 0 就整排同時翻過去。
 * · 停下後要換數字：set({ to: 12500 }) 再 replay()，會從眼前的數字接著數；想從頭數就加上 resume: false（循環或含退場時也一律從頭）。
 * · 位數會變多時，先把 digits 留夠，構圖才不會中途改變。整數最多 12 位，連小數共 13 輪，超過會停在上限並在主控台警告。
 * · 直式畫面會把軸立起來，數字由上往下讀；紅色那一輪橫式上下拖、直式左右拖就能手搖，其他地方照常捲動頁面。
 * · 數字顏色依字輪明暗自動取黑或白。背景越亮，攝影棚跟著越亮；設為 transparent 時字輪以外都是透明的。
 *
 * 選項
 *   from         0                     -999999999999–999999999999  起始值：任一端是負數時，最高位前多一輪正負號
 *   to           10000                 -999999999999–999999999999  目標值：小於起始值時倒著數，最多 12 位整數
 *   decimals     0                     0–3 位                    小數位：整數加小數最多 13 輪
 *   digits       5                     1–12 位                   最少位數：不足的位數補 0
 *   group        true                  true | false              千分位：逗號刻在字輪之間不轉的薄片上
 *   unit         ''                    文字，最多 8 字           單位：刻在不轉的一片上；$、€、+ 這類符號排在數字前
 *   font         字重與字體名稱                                  字體
 *                '750 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   drum         '#0a0a0a'             顏色                      字輪顏色：數字自動取黑或白
 *   accent       '#f0240a'             顏色                      主動輪顏色：唯一被驅動的那一輪
 *   ground       '#0a0a0a'             顏色或 'transparent'      背景：背景越亮，攝影棚越亮
 *   angle        13                    -40–40 °                  機位角度：停下時從哪一側看；0 = 正面
 *   crop         0.85                  0.6–1.6 ×                 裁切：1 = 數字撐滿，主動輪裁出畫面一些；0.85 以下每一輪都完整
 *   detent       0.8                   0–1                       頓點：慢速時每一格卡住與回彈的力道
 *   resume       true                  true | false              接著數：停下後只換目標值，就從目前的數字接著數；關閉、循環或含退場時一律從起始值開始
 *   shutter      180                   0–360 °                   快門角度：字輪拖影的長度，0 = 關閉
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

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

/* ========================================================================= pieces/carry/motion */

/** Digits before the decimal point, and digits in all. Beyond that a counter stops at its largest number. */
const WHOLE_DIGITS = 12;
const ALL_DIGITS = 13;

/** Set on a counter's options when it should go on from the number it is showing. */
const carriedOn = Symbol('number showing when the target changed');

interface CountOptions { from: number; to: number; decimals: number; digits: number; [carriedOn]?: number }

/** How the count is written down. Counting is done in whole steps of the lowest drum. */
interface Count {
  from: number;
  to: number;
  /** Steps per unit. */
  scale: number;
  /** Digits after and before the decimal point. */
  places: number;
  whole: number;
  /** There is a sign drum in front of the digits. */
  signed: boolean;
  /** Goes on from the number that was showing: no opening shot, it starts as it had come to rest. */
  going: boolean;
  /** Digits and sign drum together. */
  drums: number;
  /** The numbers asked for did not fit. */
  cut: boolean;
}

function readCount(o: CountOptions): Count {
  const going = o[carriedOn] !== undefined;
  const ends = [o[carriedOn] ?? o.from, o.to].map((v) => (Number.isFinite(v) ? v : 0));
  const top = 10 ** WHOLE_DIGITS - 1;
  const kept = ends.map((v) => clamp(v, -top, top));
  const asked = Math.round(clamp(o.decimals, 0, 3));
  const need = Math.max(...kept.map((v) => String(Math.floor(Math.abs(v) + 0.5 / 10 ** asked)).length));
  const places = Math.min(asked, ALL_DIGITS - need);
  const scale = 10 ** places;
  const [from, to] = kept.map((v) => Math.round(v * scale) || 0); // no minus zero
  const whole = Math.round(clamp(o.digits, need, Math.min(WHOLE_DIGITS, ALL_DIGITS - places)));
  const signed = from < 0 || to < 0;
  return { from, to, scale, places, whole, signed, going, drums: whole + places + +signed, cut: places < asked || ends.some((v) => Math.abs(v) > top) };
}

/** Turn positions and speeds into keys whose bezier handles match those speeds: no kinks at a key. */
function flow(points: readonly (readonly [t: number, p: number, speed: number])[], total: number): Key[] {
  return points.map(([t, p, v], i) => {
    const next = points[i + 1];
    if (!next) return { t, v: p / total };
    const dt = next[0] - t;
    const dp = next[1] - p;
    if (Math.abs(dp) < 1e-9) return { t, v: p / total, e: 'linear' };
    const y1 = clamp((v * dt) / (3 * dp), 0, 1);
    const y2 = clamp(1 - (next[2] * dt) / (3 * dp), 0, 1);
    return { t, v: p / total, e: [1 / 3, y1, 2 / 3, y2] };
  });
}

/** Exponential run-up and braking: at a middle point, the geometric mean of the speeds on either side. */
function cruise(points: [number, number, number][], first: number, last: number) {
  for (let i = first; i <= last; i++) {
    const [t0, p0] = points[i - 1];
    const [t1, p1] = points[i + 1];
    const s0 = (points[i][1] - p0) / (points[i][0] - t0);
    const s1 = (p1 - points[i][1]) / (t1 - points[i][0]);
    points[i][2] = Math.sqrt(Math.max(0, s0 * s1));
  }
}

/**
 * Three framings on one track: 0 = the driven drum in close-up, 1 = everything but the highest drum,
 * 2 = the whole number. The highest drum therefore enters the picture as the carry reaches it.
 */
function countScore(c: Count): Score {
  const { drums, going } = c;
  const n = Math.max(1, Math.abs(c.to - c.from));
  const still = c.to === c.from;
  // Everything before the last step ends one step short: the last one is a scene of its own.
  // A handful of steps gets a shorter run; from 60 up the length no longer depends on the number.
  const a = going ? 0.75 + 1.7 * Math.min(1, Math.log(n) / Math.log(60)) : n > 60 ? 3.7 : 0.9 + 2.6 * (Math.log(n) / Math.log(60));
  const brake = n - Math.max(12, n * 0.012);
  let points: [number, number, number][];
  if (n <= 60) points = [[going ? 0.2 : 0.3, 0, 0], [a, n - 1, 0]];
  else if (going) {
    points = [[0.2, 0, 0], [0.62, n * 0.05, 0], [1.12, n * 0.7, 0], [1.62, brake, 0], [2.07, n - 3, 0], [a, n - 1, 0]];
    cruise(points, 1, 4);
  } else {
    // Three clicks, each with less rest than the one before, then it runs away.
    points = [
      [0.26, 0, 0], [0.54, 1, 0], [0.86, 1, 0], [1.08, 2, 0], [1.3, 2, 0], [1.48, 3, 0], [1.56, 3, 0],
      [1.92, Math.min(24, n * 0.1), 0], [2.3, n * 0.16, 0], [2.62, n * 0.74, 0], [2.98, brake, 0], [3.34, n - 3, 0], [a, n - 1, 0],
    ];
    cruise(points, 7, 11);
  }
  const keys = flow(points, n);
  // One step short: nothing moves. Then the slack is taken up, the load is felt, and the drum goes over.
  const go = a + (going ? 0.3 : 0.72);
  const each = Math.min(0.16, 0.85 / Math.max(1, drums - 1));
  keys.push({ t: go, v: (n - 1) / n, e: [0.45, 0.1, 0.75, 0.6] }, { t: go + 0.34, v: (n - 0.68) / n, e: [0.4, 0.2, 0.8, 0.8] }, { t: go + 0.6, v: 1 });
  const land = go + 0.6 + each * (drums - 1);
  const hold = land + 1.75;
  const back = Math.min(0.085, 0.5 / Math.max(1, drums - 1));
  const zero = hold + 0.1;
  const done = zero + 0.85 + back * (drums - 1);
  const end = done + 0.3;
  const top = drums - 1;
  return {
    tracks: {
      count: { label: '計數', each, count: drums, keys: still ? [{ t: 0, v: 1 }] : keys },
      pull: {
        label: '景別', count: 1, keys: going ? [{ t: 0, v: 2.03 }] : [
          { t: 0, v: 0, e: 'linear' }, { t: a * 0.36, v: 0.03, e: [0.6, 0, 0.14, 1] }, { t: a * 0.88, v: 1, e: 'linear' }, { t: go + 0.2, v: 1.05, e: [0.55, 0, 0.1, 1] },
          { t: land + 0.35, v: 2, e: 'linear' }, { t: hold, v: 2.03, e: [0.72, 0, 0.1, 1] }, { t: end, v: 0 },
        ],
      },
      orbit: {
        label: '環繞', unit: '°', count: 1, keys: going ? [{ t: 0, v: 5 }] : [
          { t: 0, v: 0, e: 'linear' }, { t: a * 0.36, v: -4, e: [0.5, 0, 0.3, 1] }, { t: a, v: 0, e: 'linear' }, { t: go, v: 1.5, e: [0.4, 0, 0.25, 1] },
          { t: land + 0.2, v: 0, e: 'linear' }, { t: hold, v: 5, e: [0.6, 0, 0.2, 1] }, { t: end, v: 0 },
        ],
      },
      focus: {
        label: '對焦字輪', count: 1, keys: going ? [{ t: 0, v: top * 0.5 }] : [
          { t: 0, v: 0, e: 'hold' }, { t: go + 0.25, v: 0, e: [0.35, 0, 0.4, 1] }, { t: land, v: top, e: [0.5, 0, 0.4, 1] }, { t: land + 0.9, v: top * 0.5, e: 'hold' },
          { t: hold, v: top * 0.5, e: [0.6, 0, 0.3, 1] }, { t: done, v: 0 },
        ],
      },
      light: {
        label: '柔光箱', unit: '°', count: 1, keys: going ? [{ t: 0, v: 66 }] : [
          { t: 0, v: 104, e: [0.2, 0.2, 0.5, 1] }, { t: a * 0.42, v: 38, e: [0.5, 0, 0.5, 1] }, { t: go, v: 58, e: [0.4, 0, 0.3, 1] }, { t: land + 0.3, v: 74, e: 'linear' },
          { t: hold, v: 66, e: [0.5, 0, 0.3, 1] }, { t: end, v: 104 },
        ],
      },
      zero: { label: '倒回', unit: '輪', each: back, count: drums, keys: [{ t: zero, v: 0, e: [0.5, 0, 0.5, 0.92] }, { t: zero + 0.85, v: 1 }] },
    },
    marks: [...(still ? [] : [{ t: a, label: '差一步' }, { t: go + 0.6, label: '進位' }, { t: land, label: '到頂' }]), { t: zero, label: '倒回' }, { t: done, label: '歸位' }],
    hold,
    end,
  };
}

/** Play between gear teeth: the part of a carry in which the lower drum turns and the higher one does not yet. */
const SLACK = 0.1;

/**
 * One input, many drums. Drum k+1 stands still while drum k goes from 0 to 9 and is dragged along
 * from 9 to 0. `p[k]` is the input as drum k feels it; the higher the drum, the later.
 */
function gearTrain(p: ArrayLike<number>, drums: number, out: Float64Array) {
  for (let k = 0; k < drums; k++) {
    let v = p[k];
    for (let j = 0; j < k; j++) {
      const turn = Math.floor(v / 10);
      const u = v - turn * 10 - 9;
      v = turn + (u > SLACK ? (u - SLACK) / (1 - SLACK) : 0);
    }
    out[k] = v;
  }
}

/**
 * A detent holds a slow drum back, then lets it fall into the next notch, so it arrives with speed
 * and has something to rattle with. A fast drum runs straight over the notches.
 */
function detented(p: number, speed: number, strength: number, forward: boolean): number {
  const w = strength * (1 - smooth(9, 55, speed));
  if (w <= 0) return p;
  const i = Math.floor(p);
  const f = p - i;
  const m = 1 + 1.25 * w;
  return i + (forward ? f ** m : 1 - (1 - f) ** m);
}

/**
 * The input of the train over time, before the hand is added. Every drum asks for it several times per
 * step of the simulation, so it is worked out once and looked up afterwards.
 */
function inputCurve(s: Score, c: Count, strength: number): (t: number) => number {
  const rate = 480;
  const keys = s.tracks.count.keys;
  const last = Math.ceil(keys[keys.length - 1].t * rate) + 2;
  const span = c.to - c.from;
  const raw = Float64Array.from({ length: last + 2 }, (_, i) => at(s, 'count', (i - 1) / rate));
  const curve = Float64Array.from({ length: last }, (_, i) => detented(c.from + span * raw[i + 1], (Math.abs(raw[i + 2] - raw[i]) * Math.abs(span) * rate) / 2, strength, span >= 0));
  return (t) => {
    const x = clamp(t * rate, 0, last - 1);
    const i = Math.min(last - 2, Math.floor(x));
    return curve[i] + (curve[i + 1] - curve[i]) * (x - i);
  };
}

/** Where the exit takes each drum back to: the digits of the starting value, so a loop joins up. */
const homeDigit = (c: Count, k: number) => (c.signed && k === c.drums - 1 ? +(c.from < 0) : Math.floor(Math.abs(c.from) / 10 ** k + 1e-9) % 10);

/* ======================================================================= pieces/carry/numerals */

/** Ten digits down a strip, as a summed-area table: table[y][x] = ink above and left of it. */
interface NumeralTable {
  data: Float32Array; width: number; height: number; mean: number;
  /** Font size and half the height of a digit, in drum radii: small type on the still discs follows it. */
  size: number; half: number;
}

const canvas2d = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', { willReadFrequently: true })!;
};

/**
 * Engrave 0–9 for a drum of a given width (in drum radii). All digits share one size and one baseline.
 * On an upright axle the digits lie on their side in the strip, so that they stand up in the picture.
 */
function printNumerals(font: string, drumWidth: number, upright: boolean): NumeralTable {
  const turn = (2 * Math.PI) / 10;
  // As fine as fits a 4096 px texture, which every WebGL2 device has.
  const W = Math.min(400, Math.floor((4080 / 10 / turn) * drumWidth));
  const cell = Math.round((turn / drumWidth) * W);
  const H = cell * 10;
  const ctx = canvas2d(W, H);
  const probe = 200;
  ctx.font = fontAt(font, probe);
  const boxes = Array.from({ length: 10 }, (_, d) => ctx.measureText(String(d)));
  const rise = Math.max(...boxes.map((m) => m.actualBoundingBoxAscent));
  const drop = Math.max(...boxes.map((m) => m.actualBoundingBoxDescent));
  const wide = Math.max(1, ...boxes.map((m) => m.actualBoundingBoxRight + m.actualBoundingBoxLeft));
  const [across, down] = upright ? [cell * 0.8, W * 0.86] : [W * 0.925, cell * 0.87];
  const k = Math.min(down / Math.max(1, rise + drop), across / wide);
  ctx.font = fontAt(font, probe * k);
  ctx.fillStyle = '#fff';
  boxes.forEach((m, d) => {
    ctx.setTransform(1, 0, 0, 1, W / 2, cell * (d + 0.5));
    if (upright) ctx.rotate(-Math.PI / 2);
    ctx.fillText(String(d), -((m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2) * k, ((rise - drop) / 2) * k);
  });
  const ink = ctx.getImageData(0, 0, W, H).data;
  let sum = 0;
  for (let i = 3; i < ink.length; i += 4) sum += ink[i];
  const mean = sum / 255 / (W * H);
  // Removing the mean keeps the running sums small, which is what 32-bit floats need to stay exact.
  const w = W + 1;
  const data = new Float32Array(w * (H + 1));
  const above = new Float64Array(w);
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      row += ink[(y * W + x) * 4 + 3] / 255 - mean;
      above[x + 1] += row;
      data[(y + 1) * w + x + 1] = above[x + 1];
    }
  }
  const unit = drumWidth / W;
  return { data, width: W, height: H, mean, size: probe * k * unit, half: ((rise + drop) / 2) * k * unit };
}

/** Ink width of a string in font sizes. */
function inkWidth(s: string, font: string): number {
  const ctx = canvas2d(1, 1);
  ctx.font = fontAt(font, 100);
  const m = ctx.measureText(s);
  return Math.max(0.05, (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) / 100);
}

/** Width of a full stop or the head of a comma in font sizes: a little more than the font's own, because it is round. */
const dotWidth = (font: string) => inkWidth('.', font) * 1.16;

/** A round full stop on the baseline, `r` its radius; with a tail it is a comma. Many grotesques only have a slanted block, which reads as dirt here. */
function point(ctx: CanvasRenderingContext2D, r: number, tail: boolean) {
  ctx.beginPath();
  ctx.arc(0, -r, r, 0, Math.PI * 2);
  if (tail) {
    ctx.moveTo(r, -r);
    ctx.bezierCurveTo(r, r * 0.7, r * 0.25, r * 1.75, -r * 0.72, r * 2.2);
    ctx.lineTo(-r * 1.02, r * 1.62);
    ctx.bezierCurveTo(-r * 0.35, r * 1.25, r * 0.02, r * 0.7, 0, -r * 0.1);
    ctx.closePath();
  }
  ctx.fill();
}

/** Something engraved on a disc that never turns. x along the axle, y round it (up is positive), in drum radii. */
interface Engraving { text: string; x: number; y: number; size: number; /** The y given is a baseline; otherwise the ink is centred on it. */ baseline: boolean }

/** All of them on one sheet: `x0` and `span` along the axle, `half` the height to either side of the reading line. */
interface Sheet { canvas: HTMLCanvasElement; x0: number; span: number; half: number }
function engrave(list: readonly Engraving[], font: string, x0: number, x1: number, upright: boolean): Sheet {
  const half = 0.7;
  const span = Math.max(0.1, x1 - x0);
  const k = Math.min(3072 / span, 640);
  const ctx = canvas2d(Math.ceil(span * k), Math.ceil(half * 2 * k));
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.fillStyle = '#fff';
  for (const e of list) {
    // Canvas fonts below 10 px are unreliable: measure and draw at 100, scale the context instead.
    ctx.font = fontAt(font, 100);
    const m = ctx.measureText(e.text);
    const s = (e.size * k) / 100;
    ctx.setTransform(1, 0, 0, 1, (e.x - x0) * k, (half - e.y) * k);
    if (upright) ctx.rotate(-Math.PI / 2);
    ctx.scale(s, s);
    if (e.text === ',' || e.text === '.') { point(ctx, dotWidth(font) * 50, e.text === ','); continue; }
    ctx.fillText(e.text, -(m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, e.baseline ? 0 : (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  }
  return { canvas: ctx.canvas, x0, span, half };
}

/** Currency signs, plus and the like stand in front of a number; words and units come after it. */
const leads = (s: string) => /^[\p{Sc}+\-−±~≈#№<>≤≥]/u.test(s) && !isCjk(s[0]);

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

/**
 * True motion blur: draw the scene several times across the open shutter and average in linear light.
 * `degrees` is a film shutter angle at 24 fps (180 = 1/48 s).
 */
class Shutter {
  private sum: Target;
  private scene: Target;
  private add: Program;
  private out: Program;
  private g: GL;
  constructor(g: GL, o: { depth?: boolean } = {}) {
    this.g = g;
    this.scene = g.target(4, 4, { float: true, depth: o.depth });
    this.sum = g.target(4, 4, { float: true });
    this.add = g.program(quadVert, `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; uniform float weight; out vec4 o;
void main() { o = texture(src, uv) * weight; }`);
    this.out = g.program(quadVert, `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; out vec4 o;${glslKit}
void main() { vec4 c = texture(src, uv); vec3 s = c.a > 0.0 ? toSrgb(c.rgb / c.a) : vec3(0.0); o = vec4((s + dither(gl_FragCoord.xy)) * c.a, c.a); }`);
  }
  /**
   * Call `scene(t)` for each sub-frame. It must draw linear, premultiplied colour into the bound target.
   * Sub-frames are centred on t, so a paused frame does not lean into the past.
   */
  expose(t: number, degrees: number, samples: number, scene: (t: number, target: Target) => void) {
    const { g } = this;
    const w = g.canvas.width;
    const h = g.canvas.height;
    g.resize(this.scene, w, h);
    const n = degrees <= 0 ? 1 : Math.max(1, Math.round(samples));
    if (n > 1) {
      g.resize(this.sum, w, h);
      g.begin(this.sum);
    }
    const open = degrees / 360 / 24;
    for (let i = 0; i < n; i++) {
      g.blend('off');
      g.begin(this.scene);
      scene(n > 1 ? t + ((i + 0.5) / n - 0.5) * open : t, this.scene);
      if (n > 1) {
        g.gl.disable(g.gl.DEPTH_TEST);
        g.blend('add');
        g.begin(this.sum, null);
        this.add.use({ src: this.scene, weight: 1 / n });
        g.draw();
      }
    }
    g.gl.disable(g.gl.DEPTH_TEST);
    g.blend('off');
    g.begin(null);
    this.out.use({ src: n > 1 ? this.sum : this.scene });
    g.draw();
  }
}

/* ========================================================================= pieces/carry/shader */

/** Most drums one counter can hold: thirteen digits and one drum for the sign. */
const CARRY_MAX = 14;
/** Drums plus the still discs between and beside them: separators and the unit. */
const CARRY_DISCS = 20;
/** Widest blur in the picture, as a fraction of its height. */
const CARRY_BOKEH = 0.05;

/**
 * Turned discs on one axle, ray-traced. Lengths are in drum radii: cylinders of radius 1 round the
 * x axis, the viewer at +z. Almost every pixel meets a drum's skin and is solved in one step; only
 * the slots between the discs are marched.
 *
 * Numerals come from a summed-area table, so the average ink over any rectangle of the drum's skin
 * costs four look-ups. The rectangle is one pixel wide and as tall as the drum turned while the
 * shutter was open: that average IS the motion blur, not an approximation of it.
 */
const carryFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
#define DRUMS ${CARRY_MAX}
#define DISCS ${CARRY_DISCS}
in vec2 uv;
out vec4 o;                    // linear colour; alpha: 0..0.4 = size of the blur, 1 = nothing there
uniform sampler2D table;       // summed-area table of the numeral strip, mean removed
uniform vec2 strip;            // its size in texels
uniform float mean;            // the ink that was removed
uniform sampler2D sheet;       // engravings on the still discs
uniform vec4 sheetBox;         // left end, length, half height, texels per unit
uniform vec2 res, jitter;
uniform vec3 eye, look, eyeGo, lookGo, top; // *Go: camera travel while this sub-frame is exposed
uniform float shift;           // another noise pattern for every sub-frame
uniform float fov, count, gap, wide, focus, lens;
uniform vec4 discs[DISCS];     // left and right edge, kind (0 plain, 1 digits, 2 engraved, 3 sign), drum
uniform vec4 drums[DRUMS];     // position (turns) at shutter open, turns while open, axial play, 1 = driven
uniform vec4 gears[DISCS];     // slot right of a disc: angle of the higher drum, its blur, 1 = pinion here
uniform vec4 light;            // angle of the softbox round the axle, its strength, where the pool lies, how far it reaches
uniform vec2 doors;            // how tightly the lamp is closed down on the reading line
uniform float bright;          // 0 = black studio, 1 = white studio
uniform vec3 drumTint, inkTint, accentTint, accentInk, groundTint;
${glslKit}
const float PI = 3.14159265;
const float EDGE = 0.007;                    // bevel cut through the coating, down to bare metal
const float DEPTH = 0.02;                    // how deep the numerals are cut
const float SHAFT = 0.52, RING = 0.69, TOOTH = 0.026;
const float PINION = RING * 8.0 / 40.0;      // 40 teeth on the ring, 8 on the pinion
const float MESH = -0.45;                    // where round the drum the pinions sit: just below the reading line
const vec3 METAL = vec3(0.80, 0.81, 0.82);

float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
/* Smooth noise between 0 and 1. */
float soft21(vec2 p) {
  vec2 c = floor(p), w = p - c;
  w *= w * (3.0 - 2.0 * w);
  return mix(mix(h21(c), h21(c + vec2(1.0, 0.0)), w.x), mix(h21(c + vec2(0.0, 1.0)), h21(c + vec2(1.0, 1.0)), w.x), w.y);
}
/* Tool marks: fine rings left by the lathe, fading out where a pixel is wider than they are. */
float turned(float x, float px) {
  float s = 0.0;
  float f = 110.0;
  for (int i = 0; i < 2; i++) {
    float a = 1.0 - smoothstep(0.25, 0.9, px * f);
    if (a > 0.0) {
      float q = x * f + 31.7 * float(i), c = floor(q), w = q - c;
      s += a * (mix(h11(c), h11(c + 1.0), w * w * (3.0 - 2.0 * w)) - 0.5);
    }
    f *= 3.3;
  }
  return s;
}

/* ---- numerals ---- */
float corner(vec2 p) {
  float turn = floor(p.y / strip.y);
  p.y -= turn * strip.y;
  ivec2 i = ivec2(p);
  vec2 f = p - vec2(i);
  ivec2 j = min(i + 1, ivec2(strip));
  float a = mix(texelFetch(table, i, 0).r, texelFetch(table, ivec2(j.x, i.y), 0).r, f.x);
  float b = mix(texelFetch(table, ivec2(i.x, j.y), 0).r, texelFetch(table, j, 0).r, f.x);
  float s = mix(a, b, f.y);
  // The strip closes on itself: every full turn adds the bottom row once.
  if (turn != 0.0) s += turn * mix(texelFetch(table, ivec2(i.x, int(strip.y)), 0).r, texelFetch(table, ivec2(j.x, int(strip.y)), 0).r, f.x);
  return s;
}
/* Average ink between two corners given in texels. */
float inkIn(vec2 a, vec2 b) {
  a.x = clamp(a.x, 0.0, strip.x); b.x = clamp(b.x, 0.0, strip.x);
  if (b.x - a.x < 0.01) return 0.0;
  float s = corner(b) - corner(vec2(a.x, b.y)) - corner(vec2(b.x, a.y)) + corner(a);
  return clamp(s / ((b.x - a.x) * (b.y - a.y)) + mean, 0.0, 1.0);
}
/* The same without looking between the texels: a quarter of the reads, good enough for a soft shadow. */
float roughCorner(vec2 p) {
  float turn = floor(p.y / strip.y);
  ivec2 i = ivec2(p.x + 0.5, p.y - turn * strip.y + 0.5);
  float s = texelFetch(table, i, 0).r;
  if (turn != 0.0) s += turn * texelFetch(table, ivec2(i.x, int(strip.y)), 0).r;
  return s;
}
float roughInk(vec2 a, vec2 b) {
  a = floor(a + 0.5); b = floor(b + 0.5);
  a.x = clamp(a.x, 0.0, strip.x - 1.0); b.x = clamp(b.x, a.x + 1.0, strip.x);
  float s = roughCorner(b) - roughCorner(vec2(a.x, b.y)) - roughCorner(vec2(b.x, a.y)) + roughCorner(a);
  return clamp(s / ((b.x - a.x) * (b.y - a.y)) + mean, 0.0, 1.0);
}

/* ---- studio ---- */
/* What a mirror sees in direction r. All sources are long and lie along the axle, so on the drums they
   become bands: one big softbox with a feathered lower and a hard upper edge, a strip behind the top
   edge, a thin one below, and black in between. s softens round the axle, t along it. */
vec3 studio(vec3 r, float s, float t) {
  float a = atan(r.y, r.z);
  float d = a - light.x;
  float box = smoothstep(-0.95 - s, 0.42, d) * smoothstep(0.55 + s, 0.55 - s, d);
  box *= box * smoothstep(1.15 + t, 0.25, abs(r.x + 0.12));
  float rim = smoothstep(0.13 + s, 0.02, abs(a - 2.62)) * (0.06 / (0.06 + s * 0.5));
  float low = smoothstep(0.14 + s, 0.01, abs(a + 2.2)) * 0.22;
  // A narrow card to the right of the lens: it lives in the bevels only.
  float card = smoothstep(0.62, 0.9, r.x) * smoothstep(-0.9, 0.7, a) * smoothstep(2.4, 1.2, a);
  float dark = box * light.y + rim * 3.0 + low * 0.9 + card * 1.3 + 0.004;
  // White studio: the room itself is the light, and two black flags draw the edges of the metal.
  float flags = 1.0 - 0.9 * smoothstep(0.42 + s, 0.2, abs(a - 1.95)) - 0.85 * smoothstep(0.4 + s, 0.2, abs(a + 1.7));
  float white = flags * mix(0.75, 1.0, smoothstep(-0.6, 0.9, a)) + box * 1.0;
  return vec3(mix(dark, white, bright));
}
/* Light that lands on a matt surface. Barn doors keep it on the reading line. */
float lamp(vec3 n) {
  float a = atan(n.y, n.z);
  float key = max(0.0, cos(a - 0.42)) * exp(-a * a * mix(doors.x, doors.y, bright));
  return (key * 1.12 + 0.012 + 0.05 * bright);
}
/* Every lamp has an end: brightness falls off along the axle. */
float pool(float x) { float d = (x - light.z) / light.w; return mix(1.0 / (1.0 + d * d), 1.0, bright * 0.8); }

/* ---- what is in a slot ---- */
float slotMid;     // centre of the slot this ray went into
float tooth(float phase, float still) { return clamp(cos(phase) * 1.4 - 0.15, -1.0, 1.0) * still; }
int part;          // 0 disc, 1 gear, 2 shaft
float slotAt(vec3 p, vec4 w) {
  float a = p.x - slotMid, r = length(p.yz);
  vec2 q = vec2(gap * 0.5 - abs(a), r - 1.0);
  float d = max(max(q.x, q.y), (q.x + q.y + EDGE) * 0.7071);
  part = 0;
  float e = r - SHAFT;
  if (e < d) { d = e; part = 2; }
  if (w.z > 0.5) {
    float phi = atan(p.y, p.z);
    float ring = max(r - RING - TOOTH * tooth(40.0 * (phi - w.x), w.y), abs(a) - gap * 0.36);
    vec2 c = p.yz - (RING + PINION + 0.012) * vec2(sin(MESH), cos(MESH));
    float turn = 40.0 * (MESH - w.x) - PI;
    float l = length(c);
    float pin = max(l - PINION - 0.8 * TOOTH * tooth(8.0 * (atan(c.x, c.y) - MESH - PI) - turn, w.y), abs(a) - gap * 0.4);
    float m = min(ring * 0.6, pin * 0.5);
    if (m < d) { d = m; part = 1; }
  }
  return d;
}

/* Paint in the still discs, size: width of a pixel in texels. */
float printAt(float x, float phi, float size) {
  vec2 at = vec2((x - sheetBox.x) / sheetBox.y, 0.5 - phi / sheetBox.z * 0.5);
  if (abs(phi) >= sheetBox.z || at.x <= 0.0 || at.x >= 1.0) return 0.0;
  float ink = textureLod(sheet, at, max(0.0, log2(size))).r;
  return clamp((ink - 0.5) / clamp(size, 0.25, 1.0) + 0.5, 0.0, 1.0);
}

/* Dyed metal mirrors in its own colour; only a colourless coat has a neutral sheen. */
vec3 spec(vec3 tint) {
  float chroma = max(tint.r, max(tint.g, tint.b)) - min(tint.r, min(tint.g, tint.b));
  return vec3(0.11 * (1.0 - chroma * 0.93)) * (1.0 - 0.7 * bright) + tint * (0.42 - 0.40 * bright);
}

/* A drum's skin: satin anodised metal, turned on a lathe, numerals cut in and filled with paint. */
vec3 skin(vec3 p, vec3 rd, vec4 disc, float px) {
  vec3 n = vec3(0, p.yz);
  int k = int(disc.w);
  vec4 d = disc.z == 1.0 || disc.z == 3.0 ? drums[k] : vec4(0);
  bool driven = d.w > 0.5;
  vec3 coat = driven ? accentTint : drumTint;
  vec3 mark = driven ? accentInk : inkTint;
  float lx = p.x - disc.x - d.z, w = disc.y - disc.x;
  float phi = atan(p.y, p.z), turnAt = d.x + 0.05 - phi / (2.0 * PI);
  float facing = max(-dot(rd, n), 0.1), slant = px / facing;
  // The numerals are cut in and filled to just below the skin. ink: the mouth of the cut; deep: its floor, seen
  // past the lip; lit: the part of the floor that the lamp reaches.
  vec2 past = DEPTH / facing * vec2(rd.x, dot(rd.yz, vec2(p.z, -p.y)));
  const vec2 SHADE = vec2(-0.007, 0.017);    // where the lamp's side of the lip is, along the axle and round it
  float crisp = smoothstep(0.012, 0.004, slant);
  float ink = 0.0, deep = 0.0, lit = 1.0;
  if (disc.z == 1.0) {
    // One pixel on the skin, stretched by the slant, plus the turn made while the shutter was open.
    float foot = slant / (2.0 * PI);
    vec2 a = vec2(lx / w - px / w * 0.5, turnAt - foot * 0.5) * strip;
    vec2 b = vec2(lx / w + px / w * 0.5, turnAt + d.y + foot * 0.5) * strip;
    vec2 size = b - a, grow = max(1.0 - size, 0.0) * 0.5;
    a -= grow; b += grow;
    // Closer than the strip is fine: steepen the edge so that it is one pixel wide again.
    float sharp = 1.0 / clamp(max(size.x, size.y), 0.25, 1.0);
    ink = deep = clamp((inkIn(a, b) - 0.5) * sharp + 0.5, 0.0, 1.0);
    crisp *= clamp(1.0 - d.y * strip.y / 60.0, 0.0, 1.0);
    if (ink > 0.004 && crisp > 0.0) {
      vec2 unit = vec2(strip.x / w, -strip.y / (2.0 * PI));
      vec2 to = past * unit, up = SHADE * unit;
      deep = clamp((inkIn(a + to, b + to) - 0.5) * sharp + 0.5, 0.0, 1.0);
      vec2 pen = abs(up) * 0.6;              // the lamp is wide, so the shadow has a soft edge
      lit = roughInk(a + up - pen, b + up + pen);
    }
  } else if (disc.z == 3.0) {
    // Sign drum: a bar on every other face, averaged over the same rectangle as the numerals.
    float foot = slant / (2.0 * PI);
    vec2 y = vec2(turnAt - foot * 0.5, turnAt + d.y + foot * 0.5) * 10.0;
    vec2 run = floor(y * 0.5) * 0.16 + clamp(mod(y, 2.0) - 1.42, 0.0, 0.16);
    float x = smoothstep(px, 0.0, abs(lx - w * 0.5) - w * 0.32);
    ink = deep = clamp((run.y - run.x) / (y.y - y.x), 0.0, 1.0) * x;
  } else if (disc.z == 2.0) {
    float size = slant * sheetBox.w;
    ink = deep = printAt(p.x, phi, size);
    if (ink > 0.004) { deep = printAt(p.x + past.x, phi + past.y, size); lit = printAt(p.x + SHADE.x, phi + SHADE.y, size + 0.02 * sheetBox.w); }
  }
  float wall = ink * (1.0 - deep) * crisp;
  // No two rings are alike: bands of coarse and fine turning, and wear that comes and goes round the drum.
  float wear = 0.5, marks = 0.0;
  if (ink < 0.99) {
    float still = exp(-d.y * 30.0), grain = p.x + float(k) * 3.7;
    wear = mix(0.5, soft21(vec2(grain * 9.0, turnAt * 7.0 + float(k) * 5.3)), still);
    marks = turned(grain, px) * (h11(floor(grain * 23.0)) * 0.5 + 0.45 + 0.45 * sin(grain * 29.0 + 2.0 * sin(grain * 11.0))) * (0.35 + wear);
    if (px < 0.0035) marks += (soft21(vec2(grain * 260.0, turnAt * 22.0)) - 0.5) * wear * 0.8 * still * (1.0 - smoothstep(0.0012, 0.0035, px));
    marks *= (1.0 - ink) * smoothstep(0.05, 0.6, facing);
  }
  // The rings run round the drum, so they scatter light along the axle and leave its edges crisp round it.
  vec3 r = reflect(rd, n);
  r.x += marks * 0.35;
  float fres = pow(1.0 - clamp(facing, 0.0, 1.0), 5.0);
  float fall = pool(p.x);
  vec3 sheen = mix(spec(coat), vec3(0.02 - 0.014 * bright), ink);
  sheen += (1.0 - sheen) * fres * mix(0.6, 0.2, ink) * (1.0 - 0.5 * bright);
  vec3 col = mix(coat, mark * mix(1.0, 0.34 + 0.66 * lit, crisp), ink) * lamp(n);
  col += sheen * studio(r, mix(mix(0.05, 0.34, wear), 0.3, ink), 0.35) * (1.0 + marks * 0.55) * mix(1.25 - wear * 0.6, 1.0, ink);
  if (wall > 0.004) {
    // The wall of the cut is fresh metal, dyed where the coat is.
    vec2 q = past / max(length(past), 1e-4);
    vec3 nw = normalize(n * 0.6 - vec3(q.x, q.y * p.z, -q.y * p.y));
    float glint = smoothstep(-0.1, 1.0, dot(nw, vec3(-0.35, 0.66, 0.66)));
    col = mix(col, mix(METAL, coat, driven ? 0.75 : 0.4) * (glint * 1.3 + 0.03) * lamp(n), wall);
  }
  return col * fall;
}

vec3 bare(vec3 n, vec3 rd, float rough) {
  vec3 f = METAL + (1.0 - METAL) * pow(1.0 - clamp(-dot(rd, n), 0.0, 1.0), 5.0);
  return f * (studio(reflect(rd, n), rough, 0.6) * 0.8 + lamp(n) * 0.16);
}

vec3 slotShade(vec3 p, vec3 rd, vec4 w, int what, vec4 disc, float px) {
  float r = length(p.yz), a = p.x - slotMid;
  vec3 out1 = vec3(0.0, p.yz / r);
  // Light gets into a slot only as far as the slot is wide.
  float deep = exp(-max(1.0 - r, 0.0) * 0.55 / gap);
  float fall = pool(p.x);
  if (what == 0) {
    vec3 side = vec3(a < 0.0 ? 1.0 : -1.0, 0.0, 0.0);
    float bevel = gap * 0.5 - abs(a) + EDGE;
    if (r > 1.0 - EDGE * 1.02 && bevel > 0.0) return bare(normalize(side + out1), rd, 0.16) * fall;
    vec3 coat = disc.z == 1.0 && drums[int(disc.w)].w > 0.5 ? accentTint : drumTint;
    // A faced flank: rings again, so the light opens into a fan.
    vec3 n = normalize(side + out1 * (turned(r * 1.7, px) * 0.4 + 0.05));
    return (coat * 0.35 + spec(coat) * studio(reflect(rd, n), 0.4, 0.8) * 0.8) * deep * fall * mix(1.0, 0.5, bright);
  }
  vec2 e = vec2(0.0018, -0.0018);
  vec3 n = normalize(e.xyy * slotAt(p + e.xyy, w) + e.yyx * slotAt(p + e.yyx, w) + e.yxy * slotAt(p + e.yxy, w) + e.xxx * slotAt(p + e.xxx, w));
  if (what == 2) return bare(n, rd, 0.2) * deep * 0.7 * fall;
  vec2 c = p.yz - (RING + PINION + 0.012) * vec2(sin(MESH), cos(MESH));
  float l = length(c);
  float root = r > RING + TOOTH ? mix(0.22, 1.0, smoothstep(PINION - TOOTH, PINION + TOOTH, l)) : 0.6;
  return bare(n, rd, 0.14) * root * mix(deep, 1.0, 0.55) * fall;
}

void main() {
  vec2 q = (gl_FragCoord.xy + jitter) * 2.0 - res;
  q /= res.y;
  // Every pixel looks at its own moment of the camera move: fine grain instead of stacked copies of bright edges.
  float when = h21(fract(gl_FragCoord.xy * vec2(0.7548777, 0.5698403) + shift) * 91.7) - 0.5;
  vec3 ro = eye + eyeGo * when;
  vec3 f = normalize(look + lookGo * when - ro), rt = normalize(cross(f, top)), up = cross(rt, f);
  vec3 rd = normalize(f * fov + rt * q.x + up * q.y);
  float cone = 2.0 / res.y / fov;            // width of a pixel at distance 1

  // Skin of the stack
  float A = dot(rd.yz, rd.yz), B = dot(ro.yz, rd.yz), C = dot(ro.yz, ro.yz) - 1.0, H = B * B - A * C;
  if (H <= 0.0) { o = vec4(groundTint, 1.0); return; }
  float t = (-B - sqrt(H)) / A;
  vec3 p = ro + rd * t;

  // Which disc? Past either end of the number the stack goes on, plain and still, out of the picture.
  int last = int(count) - 1;
  vec4 disc = vec4(0.0);
  int slot = -1;
  float half1 = gap * 0.5;
  if (p.x < discs[0].x - half1 || p.x >= discs[last].y + half1) {
    bool before = p.x < discs[0].x;
    float from = before ? discs[0].x - gap : discs[last].y + gap;
    float k = floor(abs(p.x - from + (before ? half1 : -half1)) / (wide + gap));
    disc.x = before ? from - wide - k * (wide + gap) : from + k * (wide + gap);
    disc.y = disc.x + wide;
  } else {
    for (int i = 0; i < DISCS; i++) {
      if (float(i) >= count) break;
      if (p.x < discs[i].y + half1) { disc = discs[i]; slot = i; break; }
    }
  }
  // Across a slot lie five strips: skin, bevel, slot, bevel, skin. The bevels are thinner than a pixel is wide on a
  // small screen, so every strip counts for the share of the pixel it covers, and only what is there gets shaded.
  bool right = p.x > (disc.x + disc.y) * 0.5;
  slotMid = right ? disc.y + half1 : disc.x - half1;
  float px = t * cone, lean = clamp(rd.x / max(-dot(rd.yz, p.yz), 0.05), -0.9, 0.9) * EDGE;
  vec4 cover = clamp((p.x - slotMid - vec4(-half1 - EDGE, -half1 - lean, half1 - lean, half1 + EDGE)) / (px * 1.25) + 0.5, 0.0, 1.0);
  // One skin and one bevel per pixel: where two of either share it, the nearer one speaks for both.
  float skins = 1.0 - cover.x + cover.w;
  vec3 col = vec3(0.0);
  if (skins > 0.004) col = skin(p, rd, disc, px) * skins;
  if (skins < 0.996) {
    vec4 other = vec4(0.0);
    if (slot >= 0) { int m = right ? slot + 1 : slot - 1; if (m >= 0 && m <= last) other = discs[m]; }
    vec2 bevel = vec2(cover.x - cover.y, cover.z - cover.w);
    // Hardly two hairs wide, and turned by hand: the light breaks along them.
    float nick = 0.3 + 0.7 * soft21(vec2(slotMid * 37.0, atan(p.y, p.z) * 4.0));
    if (bevel.x + bevel.y > 0.004) col += bare(normalize(vec3(bevel.x > bevel.y ? 1.0 : -1.0, p.yz)), rd, 0.3) * pool(p.x) * (bevel.x + bevel.y) * nick;
    float open = cover.y - cover.z;
    if (open > 0.004) {
      // Into the slot. Between two walls there is only this one slot to look at.
      int g = right ? slot : slot - 1;
      vec4 w = slot < 0 || g < 0 ? vec4(0.0) : gears[g];
      float s = t;
      bool hit = false;
      for (int i = 0; i < 48; i++) {
        float d = slotAt(ro + rd * s, w);
        if (d < 0.0007) { hit = true; break; }
        s += d;
        if (s > t + 1.6) break;
      }
      int what = part;
      vec3 h = ro + rd * s;
      // The wall may belong to the neighbour. Whatever glints in there is small: held back, or it sparkles.
      if (hit) col += min(slotShade(h, rd, w, what, (h.x > slotMid) == right ? other : disc, s * cone), vec3(1.6)) * open;
      if (open > 0.5) t = s;
    }
  }
  // Circle of confusion of a real lens, as a share of the picture's height.
  float z = max(t * dot(rd, f), 0.01);
  float blur = lens * abs(z - focus) / z * fov / (4.0 * focus);
  o = vec4(min(col, vec3(24.0)), min(blur / ${CARRY_BOKEH.toFixed(3)}, 1.0) * 0.4);
}`;

/** The lens: gathers each pixel over its own circle of confusion, then rolls the highlights off. */
const carryLens = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 o;
uniform sampler2D scene;
uniform vec2 res;
uniform float taps, shift, opaque, limb; // limb: blur at the outline of the drums
uniform vec3 groundTint;
const float MAXR = ${CARRY_BOKEH.toFixed(3)};
void main() {
  vec4 c = texelFetch(scene, ivec2(gl_FragCoord.xy), 0);
  float mine = c.a > 0.7 ? limb * res.y : c.a / 0.4 * MAXR * res.y;
  vec3 sum = c.rgb;
  float there = c.a > 0.7 ? 0.0 : 1.0;
  if (mine > 0.8) {
    float n = min(taps, floor(mine * mine) + 5.0);
    float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy + shift * 57.0, vec2(0.06711056, 0.00583715)))) * 6.2831853;
    // Few taps over a large disc: read a coarser copy, so that thin bright edges do not break into dots.
    float level = max(0.0, log2(mine * 2.0 / sqrt(n)));
    vec4 all = vec4(0.0);
    float weight = 0.0;
    for (int i = 0; i < 64; i++) {
      float k = float(i);
      if (k >= n) break;
      float r = sqrt((k + 0.5) / n) * mine, a = k * 2.3999632 + spin;
      vec4 s = textureLod(scene, uv + vec2(cos(a), sin(a)) * r / res, level);
      // Something sharp must not smear into something soft.
      float w = s.a > 0.41 ? 1.0 : 0.12 + smoothstep(r * 0.35, r * 0.75, s.a / 0.4 * MAXR * res.y);
      all += vec4(s.rgb, clamp((1.0 - s.a) / 0.6, 0.0, 1.0)) * w;
      weight += w;
    }
    sum = all.rgb / weight;
    there = all.a / weight;
  }
  if (there < 0.004) { o = opaque > 0.5 ? vec4(groundTint, 1.0) : vec4(0.0); return; }
  // Shoulder: full tone stays what the palette says, only what is brighter is held back.
  float m = max(max(sum.r, sum.g), max(sum.b, 1e-4));
  float k = m < 0.92 ? m : 0.92 + 0.08 * (1.0 - exp(-(m - 0.92) / 0.2));
  sum = mix(sum * k / m, vec3(k), smoothstep(1.2, 9.0, m) * 0.7);
  // With a clear ground the colour is premultiplied already: outside the drums it was black.
  o = vec4(sum, opaque > 0.5 ? 1.0 : max(there, min(k, 1.0)));
}`;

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

/* ================================================================================ pieces/carry */

/**
 * Carry: a mechanical counter, seen from very close. Only the lowest drum is driven; every other drum
 * moves when the one below it goes from 9 to 0 and drags it along through a pinion.
 *
 * Holds 12 digits before the point and 13 in all; larger numbers stop at the limit with a warning.
 * On an upright stage the axle stands up and the number reads from top to bottom.
 * New number later: `piece.set({ to: 2500 }); piece.replay();` rolls on from the number showing.
 */
const params = {
  from: num(0, '起始值', { min: -999999999999, max: 999999999999, step: 1, hint: '任一端是負數時，最高位前多一輪正負號' }),
  to: num(10000, '目標值', { min: -999999999999, max: 999999999999, step: 1, hint: '小於起始值時倒著數，最多 12 位整數' }),
  decimals: num(0, '小數位', { min: 0, max: 3, step: 1, unit: '位', hint: '整數加小數最多 13 輪' }),
  digits: num(5, '最少位數', { min: 1, max: 12, step: 1, unit: '位', hint: '不足的位數補 0' }),
  group: flag(true, '千分位', { hint: '逗號刻在字輪之間不轉的薄片上' }),
  unit: text('', '單位', { max: 8, hint: '刻在不轉的一片上；$、€、+ 這類符號排在數字前' }),
  font: font('750 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  drum: color('#0a0a0a', '字輪顏色', { hint: '數字自動取黑或白' }),
  accent: color('#f0240a', '主動輪顏色', { hint: '唯一被驅動的那一輪' }),
  ground: color('#0a0a0a', '背景', { clear: true, hint: '背景越亮，攝影棚越亮' }),
  angle: num(13, '機位角度', { min: -40, max: 40, step: 1, unit: '°', hint: '停下時從哪一側看；0 = 正面' }),
  crop: num(0.85, '裁切', { min: 0.6, max: 1.6, step: 0.05, unit: '×', hint: '1 = 數字撐滿，主動輪裁出畫面一些；0.85 以下每一輪都完整' }),
  detent: num(0.8, '頓點', { min: 0, max: 1, hint: '慢速時每一格卡住與回彈的力道' }),
  resume: flag(true, '接著數', { hidden: true, hint: '停下後只換目標值，就從目前的數字接著數；關閉、循環或含退場時一律從起始值開始' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '字輪拖影的長度，0 = 關閉' }),
};
type Options = Values<typeof params> & CommonOptions & CountOptions;

const RAD = Math.PI / 180;
/** Focal length for a picture 2 high: a short telephoto. */
const FOV = 6;
/** Diameter of the lens opening in drum radii. */
const LENS = 0.26;

interface Works {
  /** Turn of the lowest drum by hand, in steps, and its speed. */
  hand: number; spin: number; held: boolean; grabAt: number; grab: number; grip: number;
  /** Moment at which a hand took over from the score. */
  taken: number;
  /** Where the gears had every drum a step ago; the springy part on top of that, its speed, and the gears' speed. */
  geared: Float64Array; sway: Float64Array; rate: Float64Array; speed: Float64Array;
  /** The whole axle gives a little under every blow. */
  jolt: number; joltV: number;
}

/** Where things are along the axle, in drum radii. */
interface Plan {
  drums: number; upright: boolean; wide: number; gap: number;
  /** Left edge, right edge, kind (0 plain, 1 digits, 2 engraved, 3 sign), drum counted from the left. */
  discs: [number, number, number, number][];
  /** Disc of every drum, counted from the left. */
  at: number[];
  engravings: Engraving[];
}

function draughtPlan(o: Options, c: Count, upright: boolean, half: number, size: number): Plan {
  const { drums } = c;
  // Lying: as narrow as the numerals allow. Standing: as thick as a numeral is high.
  const wide = upright ? 0.6 : 0.47;
  const gap = 0.042;
  const discs: Plan['discs'] = [];
  const at0: number[] = [];
  const engravings: Engraving[] = [];
  let x = 0;
  const add = (w: number, kind: number, k = 0) => { discs.push([x, x + w, kind, k]); x += w + gap; };
  const unit = o.unit.trim();
  const addUnit = () => {
    if (!unit) return;
    const em = inkWidth(unit, o.font);
    // Quiet type: a fifth of a numeral, smaller if it would run round the corner.
    const s = upright ? Math.min(0.26, 0.9 / em) : Math.min(0.2, 1.4 / em);
    const w = upright ? 0.4 : Math.max(0.34, em * s + 0.18);
    engravings.push({ text: unit, x: x + w / 2, y: 0, size: s, baseline: false });
    add(w, 2);
  };
  if (leads(unit)) addUnit();
  for (let i = 0; i < drums; i++) {
    at0.push(discs.length);
    add(wide, c.signed && !i ? 3 : 1, i);
    const rest = c.whole + +c.signed - 1 - i; // whole digits still to come
    const mark = i < +c.signed || i === drums - 1 ? '' : rest === 0 ? '.' : o.group && rest > 0 && rest % 3 === 0 ? ',' : '';
    if (!mark) continue;
    const w = upright ? 0.2 : dotWidth(o.font) * size + 0.045;
    engravings.push({ text: mark, x: x + w / 2, y: upright ? 0.24 : -half, size: upright ? size * 0.62 : size, baseline: !upright });
    add(w, 2);
  }
  if (!leads(unit)) addUnit();
  // The number sits round the origin.
  const mid = (discs[0][0] + discs[discs.length - 1][1]) / 2;
  for (const d of discs) { d[0] -= mid; d[1] -= mid; }
  for (const e of engravings) e.x -= mid;
  return { drums, upright, wide, gap, discs, at: at0, engravings };
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const film = new Shutter(g);
  const program = g.program(quadVert, carryFrag);
  const lens = g.program(quadVert, carryLens);
  let scene: Target | null = null;
  let table: Tex | null = null;
  let sums!: NumeralTable;
  let sheet: Tex | null = null;
  let plan!: Plan;
  let count!: Count;

  // Only this patch swallows drags; everywhere else on the stage a finger still scrolls the page.
  const crank = document.createElement('div');
  crank.style.cssText = 'position:absolute;left:0;top:0;touch-action:none;';
  host.root.append(crank);
  // `touch: 'none'` below lets a pull start at once; the page still scrolls from anywhere but the drum.
  if (host.opts.interactive && host.root.parentElement) host.root.parentElement.style.touchAction = 'pan-y';

  /* ---- camera ---- */
  const view = { eye: [0, 0, 0], look: [0, 0, 0], focus: 1 };
  /** Centre of drum k, counted from the lowest, fractions allowed. */
  const centre = (k: number) => {
    const i = clamp(plan.drums - 1 - k, 0, plan.drums - 1);
    const a = plan.discs[plan.at[Math.floor(i)]], b = plan.discs[plan.at[Math.ceil(i)]];
    return mix((a[0] + a[1]) / 2, (b[0] + b[1]) / 2, i - Math.floor(i));
  };
  /** Where to look and from how far, so that the stretch x0..x1 of the axle spans the picture seen from an angle. */
  function frame(x0: number, x1: number, yaw: number, share: number): [look: number, far: number] {
    const aspect = host.width / host.height;
    const w = (plan.upright ? 1 : aspect) * share;
    const c = Math.cos(yaw) * FOV, s = Math.sin(yaw);
    const need = plan.upright ? 0.56 / aspect : 0.6; // a single drum: never closer than its numeral
    const span = x1 - x0;
    const far = Math.max((span * (c * c - w * w * s * s)) / (2 * w * c), (need * FOV) / 2 / share);
    return [x0 + (w * far) / (c - w * s) + (span - (2 * w * far * c) / (c * c - w * w * s * s)) / 2, far];
  }
  /** How much of the outer drums the frame cuts off, left and right, in drum radii; below zero is air beside them. */
  const trim = [0.16, -0.07];
  function aim(t: number) {
    const { score: s, opts: o } = host;
    const p = at(s, 'pull', t);
    const drift = at(s, 'orbit', t) * RAD;
    const { discs, drums } = plan;
    const last = discs[discs.length - 1][1];
    const low = discs[plan.at[drums - 1]];
    const turn = o.angle * RAD;
    // 2: the whole number. 1: all but the highest drum. 0: the driven drum.
    const yaw2 = turn, yaw1 = turn * 0.6 + 0.3, yaw0 = plan.upright ? 0.42 : 0.62;
    // The barrel runs in from the left and ends in the picture, with the driven drum clear of its edge.
    const first = discs[plan.at[0]];
    const whole = frame(discs[0][0] + (discs[0] === first ? trim[0] : 0), last - (last === low[1] ? trim[1] : 0), yaw2, o.crop);
    const most = drums > 2 ? frame(discs[plan.at[1]][0], low[1], yaw1, Math.max(1, o.crop)) : [whole[0], whole[1] * 0.93];
    // Nearer than everything else, but with room for one whole numeral.
    const near = Math.max((plan.upright ? 1.1 : 0.72) * FOV / 2, Math.min(((plan.upright ? 1.25 : 0.92) * FOV) / 2, most[1] * 0.86));
    const a = clamp(p, 0, 1), b = p - a;
    const yaw = mix(yaw0, yaw1, a) + (yaw2 - yaw1) * b + drift;
    const pitch = mix(0.17, 0.09, a) - 0.05 * b;
    const x = mix(low[0] + (plan.upright ? 0.26 : -0.02), most[0], a) + (whole[0] - most[0]) * b;
    const z = near * (most[1] / near) ** a * (whole[1] / most[1]) ** b;
    const drop = plan.upright ? 0 : -0.075 * b; // off centre, so that the row above is cut by the frame
    view.look[0] = x; view.look[1] = drop; view.look[2] = 1;
    view.eye[0] = x + Math.sin(yaw) * Math.cos(pitch) * z;
    view.eye[1] = drop + Math.sin(pitch) * z;
    view.eye[2] = 1 + Math.cos(yaw) * Math.cos(pitch) * z;
    // Focus on the skin of one drum, on the reading line.
    const fx = centre(at(s, 'focus', t)) - view.eye[0];
    view.focus = -(fx * (view.eye[0] - x) + -view.eye[1] * (view.eye[1] - drop) + (1 - view.eye[2]) * (view.eye[2] - 1)) / z;
    return view;
  }
  /** Lowest drum's patch on the stage as fractions [x0, y0, x1, y1], and its radius as a share of the way a drag goes. */
  const patch = [0, 0, 0, 0, 1];
  function locate(t: number) {
    const v = aim(t);
    const f = [v.look[0] - v.eye[0], v.look[1] - v.eye[1], v.look[2] - v.eye[2]];
    const fl = Math.hypot(f[0], f[1], f[2]);
    f[0] /= fl; f[1] /= fl; f[2] /= fl;
    const top = plan.upright ? [-1, 0, 0] : [0, 1, 0];
    const r = [f[1] * top[2] - f[2] * top[1], f[2] * top[0] - f[0] * top[2], f[0] * top[1] - f[1] * top[0]];
    const rl = Math.hypot(r[0], r[1], r[2]);
    r[0] /= rl; r[1] /= rl; r[2] /= rl;
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const [x0, x1] = plan.discs[plan.at[plan.drums - 1]];
    const aspect = host.width / host.height;
    const box = [1, 1, 0, 0];
    for (const x of [x0, x1]) for (const y of [-0.75, 0.75]) {
      const d = [x - v.eye[0], y - v.eye[1], 0.8 - v.eye[2]];
      const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
      const sx = 0.5 + ((d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) * FOV) / z / 2 / aspect;
      const sy = 0.5 - ((d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) * FOV) / z / 2;
      box[0] = Math.min(box[0], sx); box[1] = Math.min(box[1], sy); box[2] = Math.max(box[2], sx); box[3] = Math.max(box[3], sy);
      patch[4] = FOV / z / 2 / (plan.upright ? aspect : 1);
    }
    // Easier to hit than it looks, and never outside the picture.
    for (let i = 0; i < 4; i++) patch[i] = clamp(box[i] + (i < 2 ? -0.015 : 0.015), 0, 1);
    return patch;
  }

  /* ---- mechanics ---- */
  const DT = 1 / 240;
  const feel = new Float64Array(CARRY_MAX);
  const soon = new Float64Array(CARRY_MAX);
  const scoreTime = (clock: number) => Math.min(clock, host.opts.exit && !host.input.touches.length ? host.score.end : host.score.hold);
  let input!: (t: number) => number;
  let inputOf: unknown[] = [];
  function input0(t: number) {
    const { score: s, opts: o } = host;
    const { keys } = s.tracks.count;
    if (inputOf[0] !== keys || inputOf[1] !== count || inputOf[2] !== o.detent) {
      input = inputCurve(s, count, o.detent);
      inputOf = [keys, count, o.detent];
    }
    return input(t);
  }
  /** Position of every drum in digits, springs left out. */
  function gearsAt(t: number, taken: number, hand: number, out: Float64Array) {
    const s = host.score;
    const n = plan.drums;
    const lag = s.tracks.count.each ?? 0;
    // The carry climbs the train: the higher a drum, the later the input reaches it.
    for (let k = 0; k < n; k++) feel[k] = input0(Math.min(t - lag * k, taken)) + hand;
    if (count.signed) {
      // Below zero the digits count up again, and the first step over the line turns the sign drum by one face.
      const sign = smooth(0, 0.7, -feel[n - 1]);
      for (let k = 0; k < n; k++) feel[k] = Math.abs(feel[k]);
      gearTrain(feel, n - 1, out);
      out[n - 1] = sign;
    } else gearTrain(feel, n, out);
    for (let k = 0; k < n; k++) {
      const z = at(s, 'zero', t, n - 1 - k);
      if (z === 0) continue;
      const digit = ((out[k] % 10) + 10) % 10;
      out[k] -= z * (20 + ((digit - homeDigit(count, k) + 10) % 10));
    }
  }
  const fresh = () => new Float64Array(CARRY_MAX);
  const sim = new Sim<Works>({
    dt: DT,
    init: () => ({ hand: 0, spin: 0, held: false, grabAt: 0, grab: 0, grip: 0, taken: 1e9, geared: fresh().fill(NaN), sway: fresh(), rate: fresh(), speed: fresh(), jolt: 0, joltV: 0 }),
    clone: (s) => ({ ...s, geared: s.geared.slice(), sway: s.sway.slice(), rate: s.rate.slice(), speed: s.speed.slice() }),
    advance(s, clock, touch: InputTrack) {
      const n = plan.drums;
      const t = scoreTime(clock);
      const next = scoreTime(clock + DT);
      const q = touch.at(clock);
      if (s.geared[0] !== s.geared[0]) gearsAt(t, s.taken, s.hand, s.geared);
      // 1. The hand
      const pull = plan.upright ? -q.x : q.y;
      if (q.down && !s.held) {
        const b = locate(t);
        if (q.x > b[0] && q.x < b[2] && q.y > b[1] && q.y < b[3]) {
          s.held = true;
          s.taken = Math.min(s.taken, t);
          s.grabAt = pull;
          s.grab = s.hand;
          s.grip = 1 / (b[4] * 0.2 * Math.PI); // digits per stage: the numeral stays under the finger
        }
      }
      if (!q.down) s.held = false;
      if (s.held) {
        const want = s.grab - (pull - s.grabAt) * s.grip;
        s.spin += ((want - s.hand) * 2600 - s.spin * 92) * DT;
      } else if (s.spin !== 0 || s.taken < 1e9) {
        // Bearing drag, friction, and the detent that decides which digit it stops on.
        const p = input0(Math.min(t, s.taken)) + s.hand;
        s.spin += (-1.1 * s.spin - 16 * Math.tanh(s.spin * 0.6) - 190 * Math.sin(2 * Math.PI * p)) * DT;
        if (Math.abs(s.spin) < 6) s.spin -= s.spin * 9 * DT;
      }
      s.spin = clamp(s.spin, -170, 170);
      s.hand += s.spin * DT;
      // 2. Every drum is a mass on the spring of its detent, shaken by what the gears do to it.
      gearsAt(next, s.taken, s.hand, soon);
      const loose = 0.2 + host.opts.detent * 0.95;
      let blow = 0;
      for (let k = 0; k < n; k++) {
        const speed = clamp((soon[k] - s.geared[k]) / DT, -24, 24);
        const jerk = speed - s.speed[k];
        s.geared[k] = soon[k];
        s.speed[k] = speed;
        const w = 2 * Math.PI * Math.max(6, 11 - 1.2 * k); // higher drums drag more gear, so they answer slower
        s.rate[k] += -jerk * 0.62 * loose - (w * w * s.sway[k] + 2 * 0.17 * w * s.rate[k]) * DT;
        s.sway[k] = clamp(s.sway[k] + s.rate[k] * DT, -0.3, 0.3);
        blow -= jerk;
      }
      // 3. The axle takes the reaction.
      const wj = 2 * Math.PI * 9;
      s.joltV += clamp(blow, -20, 20) * 0.006 * loose - (wj * wj * s.jolt + 2 * 0.2 * wj * s.joltV) * DT;
      s.jolt += s.joltV * DT;
    },
  }, host.input);

  const open = fresh();
  const shut = fresh();
  const drums = new Float32Array(CARRY_MAX * 4);
  const gears = new Float32Array(CARRY_DISCS * 4);
  const discs = new Float32Array(CARRY_DISCS * 4);
  const u: Record<string, any> = {
    res: [0, 0], jitter: [0, 0], strip: [0, 0], sheetBox: [0, 1, 1, 1], top: [0, 1, 0], light: [1, 3.4, 0, 1], fov: FOV, lens: LENS,
    drums, gears, discs, eye: [0, 0, 0], look: [0, 0, 0], eyeGo: [0, 0, 0], lookGo: [0, 0, 0],
  };
  const glass: Record<string, any> = { res: u.res };
  /** The number on show once the count has come to rest, in steps of the lowest drum; null while it runs. */
  let showing: number | null = null;
  let seen = 0; // time of the frame on screen
  const rgb = (css: string) => linear(css).slice(0, 3);
  const luma = (css: string) => { const [r, gr, b] = linear(css); return r * 0.2126 + gr * 0.7152 + b * 0.0722; };
  /** Black wherever it reads: white numerals would turn a fast red drum pink. */
  const inkOn = (css: string) => rgb(luma(css) > 0.12 ? '#0a0a0a' : '#f4f4f2');

  return {
    layout(changed) {
      const o = host.opts as Options;
      // A new target while the last number stands there: go on from that number. The note travels with the options,
      // so the score, which is written from the options alone, knows about it too.
      if (changed.has('from') || !o.resume || o.loop || o.exit) o[carriedOn] = undefined; // a loop needs its opening shot
      else if (changed.has('to') && changed.size === 1 && showing !== null) o[carriedOn] = Math.round(showing) / count.scale;
      showing = null;
      const all = changed.has('*');
      const has = (...k: string[]) => all || k.some((x) => changed.has(x));
      const { gl } = g;
      host.needFont(o.font, `0123456789,.${o.unit}`);
      count = readCount(o);
      if (count.cut && has('from', 'to', 'decimals')) {
        const say = (v: number) => (v / count.scale).toFixed(count.places);
        console.warn(`overshoot: carry has room for 12 digits before the point and 13 in all, so it counts from ${say(count.from)} to ${say(count.to)}`);
      }
      const upright = host.height > host.width * 1.15;
      const turned = !plan || plan.upright !== upright;
      if (has('font') || turned || !table) {
        sums = printNumerals(o.font, upright ? 0.6 : 0.47, upright);
        if (table) gl.deleteTexture(table.tex);
        table = g.texture({ data: null, width: 1, height: 1, channels: 1 }, { linear: false });
        // Full 32-bit floats, read texel by texel: half floats would lose the small differences between sums.
        gl.bindTexture(gl.TEXTURE_2D, table.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, sums.width + 1, sums.height + 1, 0, gl.RED, gl.FLOAT, sums.data);
      }
      if (turned || has('font', 'from', 'to', 'decimals', 'digits', 'group', 'unit')) {
        plan = draughtPlan(o, count, upright, sums.half, sums.size);
        const still = plan.discs.filter((d) => d[2] === 2);
        const from = still.length ? still[0][0] : 0, to = still.length ? still[still.length - 1][1] : 0.1;
        const print = engrave(plan.engravings, o.font, from, to, upright);
        if (sheet) gl.deleteTexture(sheet.tex);
        sheet = g.texture(print.canvas, { mipmap: true });
        u.sheetBox = [print.x0, print.span, print.half, print.canvas.width / print.span];
        discs.fill(0);
        plan.discs.forEach((d, i) => discs.set(d, i * 4));
        // Standing up, a numeral has neighbours to its left and right, and they must not read as one number.
        u.doors = upright ? [6.5, 2.8] : [3.4, 1.1]; // in the black studio, in the white one
        u.light[1] = upright ? 1.6 : 3.4;
        u.top = upright ? [-1, 0, 0] : [0, 1, 0];
      }
      if (!(changed.size === 1 && changed.has('size'))) sim.forget(0);
      return plan.drums;
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      const n = plan.drums;
      const st = sim.at(Math.max(0, clock));
      const rest = clock - Math.floor(clock / DT + 1e-6) * DT;
      const half = o.shutter / 360 / 24 / 2;
      gearsAt(t - half, st.taken, st.hand + st.spin * (rest - half), open);
      gearsAt(t + half, st.taken, st.hand + st.spin * (rest + half), shut);
      for (let i = 0; i < n; i++) {
        const k = n - 1 - i; // drawn left to right, counted right to left
        const seat = (hash(o.seed, k, 7) - 0.5) * 0.05; // no drum sits perfectly
        const sway = st.sway[k] + st.rate[k] * rest;
        const a = open[k] + sway - st.rate[k] * half + seat;
        const b = shut[k] + sway + st.rate[k] * half + seat;
        const lo = Math.min(a, b); // beyond nine turns within one exposure it is an even grey anyway
        drums.set([((lo / 10) % 1 + 1) % 1, Math.min(9, Math.abs(b - a) / 10), 0, k ? 0 : 1], i * 4);
      }
      const turn = (k: number) => { const m = (open[k] + shut[k]) / 2 + st.sway[k]; return (m - Math.floor(m / 10) * 10) * 36 * RAD; };
      const blur = (k: number, teeth: number) => { const x = Math.abs(shut[k] - open[k]) * 36 * RAD * teeth * 0.5; return x < 1e-3 ? 1 : Math.max(0, Math.sin(Math.min(x, Math.PI)) / x); };
      gears.fill(0);
      for (let i = +count.signed; i < n - 1; i++) {
        const hi = n - 1 - i;
        // Between two drums, a still disc for the separator included, runs one pinion.
        for (let d = plan.at[i]; d < plan.at[i + 1]; d++) gears.set([turn(hi), blur(hi, 40), 1, 0], d * 4);
      }
      const clear = rgba(o.ground)[3] < 0.01;
      u.table = table; u.sheet = sheet; u.strip = [sums.width, sums.height]; u.mean = sums.mean;
      u.count = plan.discs.length; u.gap = plan.gap; u.wide = plan.wide;
      u.drumTint = rgb(o.drum); u.inkTint = inkOn(o.drum); u.accentTint = rgb(o.accent); u.accentInk = inkOn(o.accent);
      u.groundTint = clear ? [0, 0, 0] : rgb(o.ground);
      u.bright = clear ? 0 : smooth(0.15, 0.7, luma(o.ground));
      glass.groundTint = u.groundTint; glass.opaque = clear ? 0 : 1;
      u.light[0] = at(s, 'light', t) * RAD;
      const w = g.canvas.width, h = g.canvas.height;
      u.res[0] = w; u.res[1] = h;
      // Numerals are already blurred exactly; these passes smooth edges and blur the camera move.
      const open24 = o.shutter / 360 / 24;
      const a = aim(Math.max(0, t - open24 / 2)), ax = a.eye[0], ay = a.eye[1], az = a.eye[2];
      const z = aim(t + open24 / 2);
      const travel = (Math.hypot(z.eye[0] - ax, z.eye[1] - ay, z.eye[2] - az) / z.focus) * w; // in px, roughly
      const samples = still ? clamp(Math.ceil(travel / 5), 6, 20) : quality > 0.8 ? 2 : 1;
      glass.taps = still ? 16 : samples > 1 ? 10 : 14;
      const jolt = st.jolt + st.joltV * rest;
      if (!scene) scene = g.target(w, h, { float: true });
      g.resize(scene, w, h);
      let pass = 0;
      film.expose(t, Math.max(o.shutter, 1e-6), samples, (tm, target) => {
        pass++;
        // Few exposures while playing: spread each over less than its share, or bright bevels turn to sand.
        const half = samples > 1 ? (open24 / samples / 2) * (still ? 1 : 0.35) : 0;
        u.jitter[0] = samples > 1 ? ((pass * 0.754877) % 1) - 0.5 : 0;
        u.jitter[1] = samples > 1 ? ((pass * 0.56984) % 1) - 0.5 : 0;
        glass.shift = u.shift = (pass * 0.618034) % 1;
        aim(Math.max(0, tm - half));
        for (let k = 0; k < 3; k++) { u.eye[k] = view.eye[k]; u.look[k] = view.look[k]; }
        aim(Math.max(0, tm + half));
        for (let k = 0; k < 3; k++) {
          u.eyeGo[k] = view.eye[k] - u.eye[k]; u.lookGo[k] = view.look[k] - u.look[k];
          u.eye[k] += u.eyeGo[k] / 2; u.look[k] += u.lookGo[k] / 2;
        }
        u.eye[1] += jolt; u.look[1] += jolt;
        u.focus = view.focus;
        u.lens = LENS * Math.min(1, view.focus / 2.6); // stopped down at the closest range, or nothing would be sharp
        // The light stays with whatever the lens is on.
        const far = Math.hypot(u.eye[0] - u.look[0], u.eye[1] - u.look[1], u.eye[2] - u.look[2]);
        u.light[2] = mix(centre(at(s, 'focus', tm)), u.look[0], 0.6);
        u.light[3] = (far / FOV) * (plan.upright ? 1 : w / h) * mix(1.3, 2.2, smooth(0.6, 2, at(s, 'pull', tm)));
        g.begin(scene);
        program.use(u);
        g.draw();
        const { gl } = g;
        gl.bindTexture(gl.TEXTURE_2D, scene!.tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST); // half the reads of a trilinear one
        gl.generateMipmap(gl.TEXTURE_2D);
        g.begin(target);
        glass.scene = scene;
        glass.limb = Math.min(CARRY_BOKEH, (u.lens * 0.95 * FOV) / (view.focus + 0.95) / (4 * view.focus));
        lens.use(glass);
        g.draw();
      });
      seen = t;
      const { keys, each = 0 } = s.tracks.count;
      const p = input0(Math.min(t, st.taken)) + st.hand;
      const landed = t >= keys[keys.length - 1].t + each * (n - 1) || st.taken < 1e9;
      // Only a number it was seen to roll to counts: after three quick set() calls it still goes on from the last of those.
      if (!landed || t > s.hold) showing = null;
      else if (!still) showing = p;
      const b = locate(t);
      crank.style.transform = `translate(${b[0] * host.width}px, ${b[1] * host.height}px)`;
      crank.style.width = `${(b[2] - b[0]) * host.width}px`;
      crank.style.height = `${(b[3] - b[1]) * host.height}px`;
      crank.style.cursor = plan.upright ? 'ew-resize' : 'ns-resize';
      crank.style.display = o.interactive ? 'block' : 'none';
    },
    // Only the lowest drum can be turned, and only while the camera is not on its way out.
    grab(x, y) {
      if (seen > host.score.hold) return false;
      const b = locate(seen);
      return x > b[0] && x < b[2] && y > b[1] && y < b[3];
    },
    dispose: () => g.dispose(),
  };
}

const carry = define({
  id: 'carry',
  params,
  score: (o): Score => countScore(readCount(o)),
  mount,
  poster: 0.94,
  ratio: 0.625,
  interactive: 'press',
  touch: 'none',
  settle: 3.4,
  say(o) {
    const c = readCount(o);
    const v = (c.to / c.scale).toLocaleString('en-US', { minimumFractionDigits: c.places, maximumFractionDigits: c.places, useGrouping: o.group });
    const unit = o.unit.trim();
    return leads(unit) ? `${unit}${v}` : `${v}${unit}`;
  },
});

export type CarryOptions = NonNullable<Parameters<typeof carry>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { carry };
