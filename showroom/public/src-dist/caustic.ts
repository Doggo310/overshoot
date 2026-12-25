/**
 * 焦散  Caustic
 * 字磨在壓克力的起伏裡，只有掛到一個位置，折射的光才聚成字。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { caustic } from './caustic';
 *   const piece = caustic('#stage', { text: 'LIGHT' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 caustic.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={caustic} style={{ height: 480 }} />，選項寫成屬性。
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
 * 軌道　swing 前後擺、yaw 扭轉、back 離地距離、lamp 燈的位置、camera 鏡頭距離
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 字沒有畫在地上：先算出光該落在哪裡，再反推壓克力表面的起伏，每一格光照折射定律走。
 * · 拖壓克力會扭轉和擺動，拖地上的光等於移動燈；接近對的位置會自己吸進焦點，放手會晃幾下再停好。
 * · 字裡的亮紋不是貼圖，是表面再磨出的緩波；平光要乾淨的字，把光絲調到 0。
 * · 粗體、字少最清楚；細的橫線和超過二十個字會糊在光裡。
 * · 焦距加大，光紋散得更開；燈的大小設 0 最銳利，設 1 像陰天的窗。
 * · 換文字要重算一次表面，約 0.2 秒；換顏色、曝光、燈的大小不用重算。
 *
 * 選項
 *   text         'LIGHT'               文字，最多 30 字          文字：一到六個粗體字最清楚；可換行，直幅會把字拉長
 *   font         字重與字體名稱                                  字體
 *                '800 "Avenir Next", "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   ground       '#e9e8e4'             顏色                      地面顏色：霧面石膏，只有被照到的地方看得到
 *   edge         '#f0240a'             顏色                      側邊顏色：壓克力在動的時候從側邊亮起來
 *   light        '#ffffff'             顏色                      燈光顏色
 *   focus        1                     0.8–1.8 ×                 焦距：壓克力離地面多遠；越遠，偏一點就越亂
 *   turn         13                    -40–40 °                  扭轉幅度：對焦前後轉開多少，負值反向
 *   lampSize     0.25                  0–1                       燈的大小：小燈的光紋銳利，大燈的邊緣變軟
 *   threads      1                     0–1.6 ×                   光絲：字裡面的亮紋和亮邊，像泳池底；0 = 平光
 *   spill        0.035                 0.02–0.4                  漏光：字與字之間留下多少光
 *   thickness    1                     0.3–2 ×                   壓克力厚度
 *   exposure     1                     0.4–2 ×                   曝光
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

/* ====================================================================== pieces/caustic/shaders */

/** Acrylic. */
const CAUSTIC_N = 1.49;
/** Moments of an open shutter that are worked out in advance; every pixel picks its own. */
const CAUSTIC_POSES = 8;

/** Where the light that leaves one place of the slab lands on the floor. The lens is designed with the same sums (see `optics.ts`). */
const causticOptics = `
uniform vec3 body;                     // half width, half height, half thickness
uniform sampler2D relief;              // slope of the polished face; z: how clean the light is that leaves it
const float N1 = ${CAUSTIC_N.toFixed(2)};
/* xz: the place on the floor, y: light through a unit of slab, below zero if none of it gets down there */
vec3 land(vec2 q, vec2 slope, mat3 turn, vec3 at, vec3 lamp) {
  vec3 Q = at + turn * vec3(q, body.z), N = turn[2];
  vec3 from = Q - lamp - N * (2.0 * body.z * (1.0 - 1.0 / N1));      // a flat plate brings the lamp nearer
  float far2 = dot(from, from);
  vec3 d0 = from / sqrt(far2);
  float c0 = dot(d0, N);
  if (c0 < 0.02) return vec3(0.0, -1.0, 0.0);
  vec3 d1 = refract(d0, -N, 1.0 / N1);
  vec3 face = normalize(turn * vec3(-slope, 1.0)), d2 = refract(d1, -face, N1);
  if (dot(d2, d2) < 0.5 || d2.y > -0.02) return vec3(0.0, -1.0, 0.0);
  // Less and less gets out as a ray comes near to being turned back inside.
  float lost = 0.04 + 0.96 * pow(1.0 - c0, 5.0), kept = 0.04 + 0.96 * pow(1.0 - max(dot(d2, face), 0.0), 5.0);
  vec3 X = Q - d2 * (Q.y / d2.y);
  return vec3(X.x, c0 / far2 * (1.0 - lost) * (1.0 - kept), X.z);
}`;

/** The light behind the slab as a sheet: every corner of the grid goes where its ray lands, folds and all. */
const causticSheetVert = `#version 300 es
layout(location = 0) in vec2 spot;     // corner of the grid
uniform vec2 grid;
uniform int moving;
uniform mat3 turn, turnB;              // slab now, and when the shutter closes
uniform vec3 at, atB, lamp, lampB;
uniform mat4 view;
out vec3 from;
out vec2 move;
out float flux;
${causticOptics}
void main() {
  vec2 q = (spot / grid * 2.0 - 1.0) * body.xy;
  vec3 face = texelFetch(relief, ivec2(spot), 0).xyz;
  vec2 slope = face.xy;
  vec3 X = land(q, slope, turn, at, lamp), Y = X;
  if (moving == 1) Y = land(q, slope, turnB, atB, lampB);
  from = vec3(spot, X.y > 0.0 ? 1.0 : 0.0);
  flux = X.y * face.z;
  vec4 p = view * vec4(X.x, 0.0, X.z, 1.0), r = view * vec4(Y.x, 0.0, Y.z, 1.0);
  move = X.y > 0.0 && Y.y > 0.0 ? r.xy / r.w - p.xy / p.w : vec2(0.0);   // half the open time, half the screen
  gl_Position = X.y > 0.0 ? vec4(p.xy, 0.0, p.w) : vec4(0.0, 0.0, 2.0, 1.0);
}`;

/** Brightness is light let through over floor covered: the area a cell had on the slab over the area it has now. */
const causticSheetFrag = `#version 300 es
precision highp float;
in vec3 from;                          // corner of the grid; z falls below one where a corner has no light to give
in vec2 move;
in float flux;
uniform vec3 floorX, floorZ, floorW;   // from pixels back to the floor
uniform float cell;                    // area of one cell of the grid on the slab
uniform float most;                    // a cell that has shrunk to a point would shout louder than a pixel can show
out vec4 o;
void main() {
  vec2 a = dFdx(from.xy), b = dFdy(from.xy);
  if (from.z < 0.9999) discard;
  vec3 p = vec3(gl_FragCoord.xy, 1.0);
  float w = dot(floorW, p), ground = abs(determinant(mat3(floorX, floorZ, floorW)) / (w * w * w));
  float e = clamp(flux, 0.0, 10.0) * abs(a.x * b.y - a.y * b.x) * cell / ground;
  e = min(e, most);
  o = vec4(e, e * move, 1.0);
}`;

const causticFloor = `
uniform vec3 eye, camR, camU, camF, lamp, ground, tint;
uniform vec3 lens;                         // half width and height at distance 1, pixels per unit of that
uniform vec4 pool;                         // the lamp's beam on the floor: its middle, half its width, and how much flatter it is
uniform vec2 size;
uniform float power, fill;
uniform int moving, looks;
float beam(vec3 X) {
  vec3 l = lamp - X;
  float r2 = dot(l, l), away = length((X.xz - pool.xy) * vec2(1.0, pool.w));
  return power * l.y / (r2 * sqrt(r2)) * smoothstep(pool.z * 1.28, pool.z * 0.72, away);
}
vec3 matt(vec3 X, float light) {
  float amb = fill * (0.6 + 0.4 * smoothstep(2.6, -1.4, length(X.xz - vec2(0.0, 0.1))));
  return ground * (vec3(amb) + tint * light);
}
float scatter(vec2 px) { return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715)))); }
`;

/** The floor: what the lamp gives it directly, less the shadow, and what the slab sends down instead. Linear light. */
const causticFloorFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D caustic, plaster;
uniform vec3 fall[${CAUSTIC_POSES * 6}];   // outline of the slab's shadow on the floor, one line per edge
uniform vec4 wireShade[2];
uniform float lampSize, soft, least;           // least: pixels of blur that stand in for the finer sampling of a still
uniform int taps;
uniform vec2 drift;                            // how far the middle of the shadow moves while the shutter is open
out vec4 o;
${causticFloor}
float inShade(int k, vec2 p) {
  float d = -1e9;
  for (int i = 0; i < 6; i++) { vec3 l = fall[k * 6 + i]; d = max(d, dot(l.xy, p) - l.z); }
  return d;
}
float open(vec3 X, int k, float s) { return smoothstep(-s, s, inShade(k, X.xz)); }
void main() {
  vec2 px = gl_FragCoord.xy, ndc = px / size * 2.0 - 1.0;
  float jit = scatter(px);
  vec3 ray = normalize(camF + camR * ndc.x * lens.x + camU * ndc.y * lens.y);
  vec3 X = eye - ray * (eye.y / ray.y);
  float far = length(X - eye), grain = far / lens.z;

  /* the caustic, spread by the size of the lamp and by its own movement while the shutter is open */
  vec4 m = textureLod(caustic, uv, 0.0);
  float c = m.x;
  vec2 way = vec2(0.0);
  if (moving == 1) {
    // Light that is about to arrive here is still next door.
    vec4 v = m;
    for (int i = 0; i < 6; i++) {
      float a = float(i) * 1.047198 + jit * 1.047198, r = (i & 1) == 1 ? 0.012 : 0.03;
      v += textureLod(caustic, uv + vec2(cos(a), sin(a) * size.x / size.y) * r, 0.0) * 0.5;
    }
    // In the dark there is nobody to ask: there the shadow's own movement counts.
    float few = 0.25 / power;
    way = (v.yz + drift * few) / (v.x + few);
    float most = length(way);
    way *= min(1.0, 0.16 / max(most, 1e-5));
  }
  vec2 blur = lampSize * vec2(1.0 / lens.x, 1.0 / lens.y * -camF.y) / far * 0.5;
  blur = max(blur, least / size);
  float reach = max(length(way * size), blur.x * size.x * 2.0);
  if (reach > 0.7) {
    int n = min(taps, int(4.0 + reach * 0.8));
    c = 0.0;
    for (int i = 0; i < 24; i++) {
      if (i >= n) break;
      float q = (float(i) + jit) / float(n), a = float(i) * 2.399963 + jit * 6.283185;
      c += textureLod(caustic, uv + way * (q - 0.5) + blur * sqrt(q) * vec2(cos(a), sin(a)), 0.0).x;
    }
    c /= float(n);
  }
  float s = soft + grain, direct = 0.0;
  if (moving == 0) direct = open(X, 0, s);
  else if (looks > 1) for (int k = 0; k < ${CAUSTIC_POSES}; k++) direct += open(X, k, s) / ${CAUSTIC_POSES}.0;
  else direct = open(X, int(jit * ${(CAUSTIC_POSES - 0.01).toFixed(2)}), s);
  for (int i = 0; i < 2; i++) {
    vec4 w = wireShade[i]; vec2 a = X.xz - w.xy; float along = dot(a, w.zw);
    if (along > 0.0) direct *= 1.0 - 0.55 * smoothstep(0.011 + grain, 0.0, length(a - w.zw * along));
  }
  /* tooth: the plaster is not quite flat, and the lamp comes in low */
  float tooth = (texture(plaster, X.xz * 0.93).x - 0.5) * 0.16 + (texture(plaster, X.zx * 0.31 + 0.2).y - 0.5) * 0.12;
  o = vec4(matt(X, (direct * beam(X) + c * power) * (1.0 + tooth)), 1.0);
}`;

/** The picture: the floor, and hanging in front of it the wires and the slab. */
const causticSceneFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D paved;                   // the floor
uniform mat3 turns[${CAUSTIC_POSES}];
uniform vec3 ats[${CAUSTIC_POSES}];
uniform vec3 seen[${CAUSTIC_POSES * 6}];   // outline of the slab on screen, one line per edge
uniform vec4 wire[2];
uniform vec3 edge;
uniform mat4 view;
uniform float heat;
uniform vec3 body;                         // half width, half height, half thickness
uniform sampler2D relief;
const float N1 = ${CAUSTIC_N.toFixed(2)};
out vec4 o;
${causticFloor}
${glslKit}
/* a studio: black, a long soft box overhead, a strip on one side, and a window behind the camera that only a tilted slab can see */
vec3 studio(vec3 d) {
  float box = smoothstep(0.62, 0.70, d.y) * smoothstep(0.75, 0.55, abs(d.x + 0.12)) * smoothstep(-0.55, -0.35, -abs(d.z + 0.1));
  float strip = smoothstep(0.10, 0.0, abs(d.x - 0.78)) * smoothstep(-0.1, 0.1, d.y);
  vec2 w = (d.xy - vec2(-0.05, 0.17)) / vec2(0.75, 0.24);
  float pane = d.z > 0.0 ? pow(max(1.0 - dot(w, w), 0.0), 1.5) : 0.0;
  return vec3(0.012 + 0.03 * max(d.y, 0.0) + 1.5 * box + 0.9 * strip + 4.5 * pane);
}
float onSlab(int k, vec2 p) {
  float d = -1e9;
  for (int i = 0; i < 6; i++) { vec3 l = seen[k * 6 + i]; d = max(d, dot(l.xy, p) - l.z); }
  return d;
}
/* the floor as somebody sees it through the slab */
vec3 behind(vec3 p, vec3 d) {
  if (d.y > -0.02) return studio(d);
  vec3 X = p - d * (p.y / d.y);
  vec4 q = view * vec4(X, 1.0);
  vec2 s = q.xy / max(q.w, 0.1) * 0.5 + 0.5, in2 = smoothstep(vec2(0.0), vec2(0.02), s) * smoothstep(vec2(1.0), vec2(0.98), s);
  float on = in2.x * in2.y;
  vec3 c = on < 1.0 ? matt(X, beam(X)) : vec3(0.0);
  return on > 0.0 ? mix(c, min(textureLod(paved, s, 0.0).rgb, 1.5), on) : c;
}
/* a ray never runs exactly along a face */
vec3 firm(vec3 d) { return mix(d, vec3(1e-5), lessThan(abs(d), vec3(1e-5))); }
float gloss(float c) { return 0.039 + 0.961 * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
/* Look into the slab: in through one face, off the inside of others, out again */
vec3 slab(vec3 eyeAt, vec3 ray, int k) {
  mat3 T = turns[k];
  vec3 p = (eyeAt - ats[k]) * T, d = firm(ray * T);      // into the slab's own space
  vec3 inv = 1.0 / d, a = (-body - p) * inv, b = (body - p) * inv, lo = min(a, b);
  float t0 = max(max(lo.x, lo.y), lo.z);
  vec3 h = clamp(p + d * t0, -body, body), n = vec3(0.0);
  vec3 rim = body - abs(h);
  if (lo.z >= lo.x && lo.z >= lo.y) {
    n.z = -sign(d.z);
    if (n.z > 0.0) n = normalize(vec3(-textureLod(relief, h.xy / body.xy * 0.5 + 0.5, 0.0).xy, 1.0));
  } else if (lo.x >= lo.y) n.x = -sign(d.x); else n.y = -sign(d.y);
  vec3 c = vec3(0.0);
  float left = 1.0;
  /* the arris: a hair of polished bevel that always finds a lamp */
  float bevel = lens.z / length(eyeAt - ats[k]);
  vec2 r2 = abs(n.z) > 0.4 ? rim.xy : rim.xz;
  float hair = smoothstep(0.012 + 0.7 / bevel, 0.0, min(r2.x, r2.y)) * min(1.0, 0.010 * bevel);
  vec3 side = r2.x < r2.y ? vec3(sign(h.x), 0.0, 0.0) : abs(n.z) > 0.4 ? vec3(0.0, sign(h.y), 0.0) : vec3(0.0, 0.0, sign(h.z));
  float f = gloss(-dot(d, n));
  vec3 back = T * reflect(d, n);
  c += f * (abs(n.z) > 0.4 ? behind(ats[k] + T * h, back) : studio(back)) + hair * mix(vec3(0.05) + 0.42 * studio(T * reflect(d, normalize(n + side))), edge * 0.9, heat);
  if (abs(n.z) < 0.5) c += edge * heat * 0.62;
  left *= 1.0 - f;
  d = firm(refract(d, n, 1.0 / N1));
  // The slab is lit through its narrow sides as well: whoever looks at one from the inside looks into that light.
  vec3 glow = mix(vec3(0.05), edge * 0.8, heat);
  for (int i = 0; i < 5; i++) {
    if (i >= 3 && looks < 2) break;
    vec3 far = (sign(d) * body - h) / d;
    float t = min(min(far.x, far.y), far.z);
    h += d * t;
    left *= exp(-t * 0.10);
    vec3 m = vec3(0.0);
    if (t == far.x) {
      m.x = -sign(d.x);
      c += left * glow;
    }
    else if (t == far.y) { m.y = -sign(d.y); c += left * glow; }
    else {
      m.z = -sign(d.z);
      if (m.z < 0.0) m = -normalize(vec3(-textureLod(relief, h.xy / body.xy * 0.5 + 0.5, 0.0).xy, 1.0));
    }
    vec3 e = refract(d, m, N1);
    if (dot(e, e) > 0.5) {
      float g = gloss(dot(e, -m));
      c += left * (1.0 - g) * behind(ats[k] + T * h, T * e);
      left *= g;
      if (left < 0.05) break;
    }
    d = firm(reflect(d, m));
    h = clamp(h, -body, body);
  }
  return c + left * 0.03;
}
void main() {
  vec2 px = gl_FragCoord.xy;
  vec3 col = textureLod(paved, uv, 0.0).rgb;
  // The wires only go up from here.
  if (px.y > min(wire[0].y, wire[1].y) - 2.0) for (int i = 0; i < 2; i++) {
    vec4 w = wire[i]; vec2 a = px - w.xy; float along = dot(a, w.zw);
    float d = length(a - w.zw * along), half1 = max(0.0055 * lens.z / 4.2, 0.6);
    float on = along > 0.0 ? clamp(half1 + 0.5 - d, 0.0, 1.0) * min(1.0, 0.0055 * lens.z / 4.2 / 0.6) : 0.0;
    float side = dot(a, vec2(-w.w, w.z)) / half1;
    col = mix(col, vec3(0.03 + 0.5 * smoothstep(0.5, 0.0, abs(side - 0.35))), on);
  }

  vec3 glass = vec3(0.0);
  float cover = 0.0;
  int one = moving == 1 ? int(scatter(px) * ${(CAUSTIC_POSES - 0.01).toFixed(2)}) : 0;
  vec2 ndc = px / size * 2.0 - 1.0;
  vec3 ray = normalize(camF + camR * ndc.x * lens.x + camU * ndc.y * lens.y);
  if (moving == 1 && looks > 1) {
    for (int k = 0; k < ${CAUSTIC_POSES}; k++) {
      float on = clamp(0.5 - onSlab(k, px), 0.0, 1.0);
      if (on > 0.0) { glass += slab(eye, ray, k) * on; cover += on; }
    }
    glass /= ${CAUSTIC_POSES}.0; cover /= ${CAUSTIC_POSES}.0;
  } else {
    cover = clamp(0.5 - onSlab(one, px), 0.0, 1.0);
    if (cover > 0.0) glass = slab(eye, ray, one) * cover;
  }
  col = col * (1.0 - cover) + glass;
  /* film: straight in the dark, a long shoulder in the light */
  col = min(col * (1.0 + col * 0.9) / (1.0 + col * (0.55 + col * 0.9)), 1.0);
  o = vec4(toSrgb(col) + dither(px), 1.0);
}`;

/** Plaster: in x how much each place leans towards the lamp, in y larger clouds. Repeats seamlessly. */
const causticPlasterFrag = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p, float n) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 a = mod(i, n), b = mod(i + 1.0, n);
  return mix(mix(hash(a), hash(vec2(b.x, a.y)), f.x), mix(hash(vec2(a.x, b.y)), hash(b), f.x), f.y);
}
float rough(vec2 p) { return noise(p * 64.0, 64.0) + 0.55 * noise(p * 150.0 + 7.0, 150.0) + 0.7 * noise(p * 23.0 + 3.0, 23.0); }
void main() {
  float lean = rough(uv) - rough(uv + vec2(0.0, 0.006));
  float cloud = noise(uv * 4.0, 4.0) * 0.55 + noise(uv * 9.0, 9.0) * 0.3 + noise(uv * 19.0, 19.0) * 0.15;
  o = vec4(clamp(0.5 + lean * 0.5, 0.0, 1.0), cloud, 0.0, 1.0);
}`;

/* ======================================================================= pieces/caustic/optics */

type V3 = [number, number, number];
const causticSub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const causticDot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const causticUnit = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Where the slab hangs and where the lamp is. Angles in radians. */
interface CausticPose { yaw: number; pitch: number; at: V3; lamp: V3 }
/** Column-major, as the shaders want it: turn about the vertical, then swing about the top edge. */
function causticTurn(yaw: number, pitch: number): number[] {
  const c = Math.cos(yaw), s = Math.sin(yaw), a = Math.cos(pitch), b = Math.sin(pitch);
  return [c, 0, -s, s * b, a, c * b, s * a, -b, c * a];
}
const causticApply = (m: readonly number[], x: number, y: number, z: number): V3 => [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z];

function refract(d: V3, n: V3, eta: number): V3 {
  const c = causticDot(d, n), k = 1 - eta * eta * (1 - c * c), f = Math.sqrt(Math.max(0, k)) - eta * c;
  return [eta * d[0] + f * n[0], eta * d[1] + f * n[1], eta * d[2] + f * n[2]]; // n points the way the light goes
}

/**
 * The slope the polished face needs at every corner of the grid (and how well it is polished), so that in this one pose the light
 * leaving there lands where the plan wants it. Snell's law, solved for the surface. `strain` is the share of the
 * light that leaves at a grazing angle: a slab like that loses its picture at the slightest touch.
 */
function causticLens(goal: Float32Array, nx: number, ny: number, body: V3, pose: CausticPose, spot: (u: number, v: number) => [number, number]): { relief: Float32Array; strain: number } {
  const m = causticTurn(pose.yaw, pose.pitch), n: V3 = [m[6], m[7], m[8]];
  const near = 2 * body[2] * (1 - 1 / CAUSTIC_N);
  const lamp: V3 = [pose.lamp[0] + n[0] * near, pose.lamp[1] + n[1] * near, pose.lamp[2] + n[2] * near];
  const w4 = (nx + 1) * 4, out = new Float32Array(w4 * (ny + 1));
  let grazing = 0;
  for (let j = 0, i2 = 0, i4 = 0; j <= ny; j++) for (let i = 0; i <= nx; i++, i2 += 2, i4 += 4) {
    const l = causticApply(m, ((i / nx) * 2 - 1) * body[0], ((j / ny) * 2 - 1) * body[1], body[2]);
    const q: V3 = [l[0] + pose.at[0], l[1] + pose.at[1], l[2] + pose.at[2]];
    const d1 = refract(causticUnit(causticSub(q, lamp)), n, 1 / CAUSTIC_N);
    const [x, z] = spot(goal[i2], goal[i2 + 1]);
    const d2 = causticUnit([x - q[0], -q[1], z - q[2]]);
    const w: V3 = [CAUSTIC_N * d1[0] - d2[0], CAUSTIC_N * d1[1] - d2[1], CAUSTIC_N * d1[2] - d2[2]];
    if (causticDot(w, d2) < 0.5 * Math.hypot(...w)) grazing++;
    const a = m[0] * w[0] + m[1] * w[1] + m[2] * w[2], b = m[3] * w[0] + m[4] * w[1] + m[5] * w[2], c = Math.max(1e-3, causticDot(n, w));
    out[i4] = -a / c;
    out[i4 + 1] = -b / c;
  }
  // Nobody can polish the bottom of a crease: the thinner the light has to be drawn there, the less of it comes out clean.
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const c = j * (nx + 1) + i, l = (i ? c - 1 : c) * 2, r = (i < nx ? c + 1 : c) * 2, d = (j ? c - nx - 1 : c) * 2, u = (j < ny ? c + nx + 1 : c) * 2;
    const wide = Math.abs((goal[r] - goal[l]) * (goal[u + 1] - goal[d + 1]) - (goal[r + 1] - goal[l + 1]) * (goal[u] - goal[d])) * nx * ny / ((i && i < nx ? 2 : 1) * (j && j < ny ? 2 : 1));
    const thin = Math.min(1, Math.max(0, (wide - 0.9) / 2.4));
    out[c * 4 + 2] = 1 - 0.93 * thin * thin * (3 - 2 * thin);
  }
  return { relief: out, strain: grazing / ((nx + 1) * (ny + 1)) };
}

/** Lines around the convex outline of some points: six of (nx, ny, d), inside where dot(n, p) < d. */
function causticHull(p: readonly (readonly [number, number])[], out: Float32Array, o: number) {
  const s = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: typeof s) => {
    const h: (readonly [number, number])[] = [];
    for (const q of list) {
      while (h.length > 1) {
        const a = h[h.length - 2], b = h[h.length - 1];
        if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) > 0) break;
        h.pop();
      }
      h.push(q);
    }
    h.pop();
    return h;
  };
  const ring = [...half(s), ...half(s.reverse())];
  for (let i = 0; i < 6; i++) {
    const a = ring[i % ring.length], b = ring[(i + 1) % ring.length];
    const x = b[1] - a[1], y = a[0] - b[0], l = Math.hypot(x, y) || 1;
    out[o + i * 3] = x / l; out[o + i * 3 + 1] = y / l; out[o + i * 3 + 2] = (x * a[0] + y * a[1]) / l;
  }
}

/* =================================================================================== core/rand */

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, p: number) => a + (b - a) * p;

/* ==================================================================== pieces/caustic/transport */

/**
 * Optimal transport on a rectangle: how to rearrange an even sheet of light into a given picture with the
 * least movement. The answer is the gradient of a convex function, which is exactly what one polished
 * surface can do to light, so it can be read as a lens. Solved with the back-and-forth method
 * (Jacobs & Léger 2020): ascend the dual problem from both sides, jumping between them by c-transforms.
 */
interface CausticPlan {
  nx: number;
  ny: number;
  /** Where the light of each corner of the grid goes: (nx+1)(ny+1) pairs, 0..1 on both axes. */
  to: Float32Array;
}

/** Cosine transform of many rows at once, by way of a radix-2 complex FFT. */
class CausticCosine {
  readonly n: number;
  private rev: Uint16Array;
  private c: Float64Array;
  private s: Float64Array;
  private a: Float64Array;
  private b: Float64Array;
  constructor(n: number) {
    this.n = n;
    this.rev = new Uint16Array(n);
    this.c = new Float64Array(n);
    this.s = new Float64Array(n);
    this.a = new Float64Array(n);
    this.b = new Float64Array(n);
    for (let i = 0, bits = Math.log2(n); i < n; i++) {
      let r = 0;
      for (let k = 0; k < bits; k++) if (i & (1 << k)) r |= 1 << (bits - 1 - k);
      this.rev[i] = r;
      this.c[i] = Math.cos((Math.PI * i) / (2 * n));
      this.s[i] = Math.sin((Math.PI * i) / (2 * n));
    }
  }
  private fft(re: Float64Array, im: Float64Array) {
    const { n, rev, c, s } = this;
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) { const p = re[i]; re[i] = re[j]; re[j] = p; const q = im[i]; im[i] = im[j]; im[j] = q; }
    }
    for (let half = 1; half < n; half *= 2) {
      const step = (n * 2) / half; // angle pi k / half, in steps of pi / 2n
      for (let k = 0; k < half; k++) {
        // The table covers a quarter turn; the rest follows by symmetry.
        const q = k * step;
        const wr = q < n ? c[q] : q === n ? 0 : -c[2 * n - q], wi = q < n ? -s[q] : q === n ? -1 : -s[2 * n - q];
        for (let i = k; i < n; i += half * 2) {
          const j = i + half;
          const x = re[j] * wr - im[j] * wi, y = re[j] * wi + im[j] * wr;
          re[j] = re[i] - x; im[j] = im[i] - y;
          re[i] += x; im[i] += y;
        }
      }
    }
  }
  /** Two real rows for the price of one: they travel as the real and the imaginary part. */
  forward(d: Float64Array, o0: number, o1: number, step: number) {
    const { n, a, b, c, s } = this;
    for (let i = 0; i < n / 2; i++) {
      a[i] = d[o0 + 2 * i * step]; a[n - 1 - i] = d[o0 + (2 * i + 1) * step];
      b[i] = d[o1 + 2 * i * step]; b[n - 1 - i] = d[o1 + (2 * i + 1) * step];
    }
    this.fft(a, b);
    for (let k = 0; k < n; k++) {
      const m = (n - k) % n;
      const ar = (a[k] + a[m]) / 2, ai = (b[k] - b[m]) / 2, br = (b[k] + b[m]) / 2, bi = (a[m] - a[k]) / 2;
      d[o0 + k * step] = ar * c[k] + ai * s[k];
      d[o1 + k * step] = br * c[k] + bi * s[k];
    }
  }
  inverse(d: Float64Array, o0: number, o1: number, step: number) {
    const { n, a, b, c, s } = this;
    for (let k = 0; k < n; k++) {
      // Rebuild both spectra, add the second times i, and go back with a conjugated transform.
      const p = d[o0 + k * step], q = k ? d[o0 + (n - k) * step] : 0, u = d[o1 + k * step], v = k ? d[o1 + (n - k) * step] : 0;
      const pr = p * c[k] + q * s[k], pi = p * s[k] - q * c[k], ur = u * c[k] + v * s[k], ui = u * s[k] - v * c[k];
      a[k] = pr - ui;
      b[k] = -(pi + ur);
    }
    this.fft(a, b);
    for (let i = 0; i < n / 2; i++) {
      d[o0 + 2 * i * step] = a[i] / n; d[o0 + (2 * i + 1) * step] = a[n - 1 - i] / n;
      d[o1 + 2 * i * step] = -b[i] / n; d[o1 + (2 * i + 1) * step] = -b[n - 1 - i] / n;
    }
  }
}

class CausticLevel {
  readonly nx: number;
  readonly ny: number;
  readonly hx: number;
  readonly hy: number;
  private X: CausticCosine;
  private Y: CausticCosine;
  private lap: Float64Array;
  private tmp: Float64Array;
  private cx: Float64Array;
  private cy: Float64Array;
  private v: Int32Array;
  private z: Float64Array;
  private f: Float64Array;
  readonly work: Float64Array;
  constructor(nx: number, ny: number, aspect: number) {
    this.nx = nx; this.ny = ny;
    this.hx = aspect / nx; this.hy = 1 / ny;
    this.X = new CausticCosine(nx); this.Y = new CausticCosine(ny);
    const n = nx * ny, m = Math.max(nx, ny) + 2;
    this.lap = new Float64Array(n); this.tmp = new Float64Array(n); this.work = new Float64Array(n);
    this.cx = new Float64Array((nx + 1) * (ny + 1)); this.cy = new Float64Array((nx + 1) * (ny + 1));
    this.v = new Int32Array(m); this.z = new Float64Array(m); this.f = new Float64Array(m);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const e = (2 - 2 * Math.cos((Math.PI * i) / nx)) / this.hx ** 2 + (2 - 2 * Math.cos((Math.PI * j) / ny)) / this.hy ** 2;
      this.lap[j * nx + i] = e ? 1 / e : 0;
    }
  }
  /** phi += step * (-laplacian)^-1 (want - have). Returns the squared size of the gradient. */
  climb(phi: Float64Array, want: Float64Array, have: Float64Array, step: number): number {
    const { nx, ny, work: w, lap, X, Y } = this, n = nx * ny;
    for (let i = 0; i < n; i++) w[i] = want[i] - have[i];
    for (let j = 0; j < ny; j += 2) X.forward(w, j * nx, (j + 1) * nx, 1);
    for (let i = 0; i < nx; i += 2) Y.forward(w, i, i + 1, nx);
    let size = 0;
    for (let i = 0; i < n; i++) {
      const o = w[i] * lap[i];
      size += w[i] * o * (i % nx ? 2 : 1) * (i >= nx ? 2 : 1);
      w[i] = o;
    }
    for (let i = 0; i < nx; i += 2) Y.inverse(w, i, i + 1, nx);
    for (let j = 0; j < ny; j += 2) X.inverse(w, j * nx, (j + 1) * nx, 1);
    for (let i = 0; i < n; i++) phi[i] += w[i] * step;
    return size / (n * n);
  }
  /** out(y) = min over x of |x-y|^2 / 2 - src(x): lower envelopes of parabolas, one axis after the other. */
  turn(src: Float64Array, out: Float64Array) {
    const { nx, ny, tmp } = this;
    for (let i = 0; i < nx * ny; i++) tmp[i] = -src[i];
    for (let j = 0; j < ny; j++) this.envelope(tmp, out, j * nx, 1, nx, this.hx);
    tmp.set(out);
    for (let i = 0; i < nx; i++) this.envelope(tmp, out, i, nx, ny, this.hy);
  }
  private envelope(src: Float64Array, out: Float64Array, o: number, step: number, n: number, h: number) {
    const { v, z, f } = this, a = 2 / (h * h);
    for (let q = 0; q < n; q++) f[q] = src[o + q * step] * a;
    let k = 0;
    v[0] = 0; z[0] = -1e20; z[1] = 1e20;
    for (let q = 1; q < n; q++) {
      const e = f[q] + q * q;
      let s = (e - f[v[k]] - v[k] * v[k]) / (2 * (q - v[k]));
      while (s <= z[k]) { k--; s = (e - f[v[k]] - v[k] * v[k]) / (2 * (q - v[k])); }
      v[++k] = q; z[k] = s; z[k + 1] = 1e20;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
      while (z[k + 1] < q) k++;
      const d = q - v[k];
      out[o + q * step] = (d * d + f[v[k]]) / a;
    }
  }
  /** Gradient at the corners of the cells; the light at the border may only slide along it. */
  private corners(phi: Float64Array) {
    const { nx, ny, hx, hy, cx, cy } = this, w = nx + 1;
    for (let j = 0; j <= ny; j++) {
      const a = Math.max(0, j - 1) * nx, b = Math.min(ny - 1, j) * nx;
      for (let i = 0; i <= nx; i++) {
        const l = Math.max(0, i - 1), r = Math.min(nx - 1, i);
        cx[j * w + i] = ((phi[a + r] - phi[a + l] + phi[b + r] - phi[b + l]) * 0.5) / hx;
        cy[j * w + i] = ((phi[b + l] - phi[a + l] + phi[b + r] - phi[a + r]) * 0.5) / hy;
      }
    }
  }
  /** Carry a mass along x - grad phi and see what density arrives. */
  push(phi: Float64Array, mass: Float64Array, out: Float64Array) {
    this.corners(phi);
    const { nx, ny, hx, hy, cx, cy } = this, w = nx + 1;
    out.fill(0);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const c = j * w + i;
      const x0 = i - cx[c] / hx, x1 = i + 1 - cx[c + 1] / hx, x2 = i - cx[c + w] / hx, x3 = i + 1 - cx[c + w + 1] / hx;
      const y0 = j - cy[c] / hy, y1 = j - cy[c + 1] / hy, y2 = j + 1 - cy[c + w] / hy, y3 = j + 1 - cy[c + w + 1] / hy;
      const kx = Math.min(12, Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(x3 - x2), Math.abs(y1 - y0), Math.abs(y3 - y2)))));
      const ky = Math.min(12, Math.max(1, Math.ceil(Math.max(Math.abs(x2 - x0), Math.abs(x3 - x1), Math.abs(y2 - y0), Math.abs(y3 - y1)))));
      const m = mass[j * nx + i] / (kx * ky);
      for (let q = 0; q < ky; q++) {
        const v = (q + 0.5) / ky;
        const ax = x0 + (x2 - x0) * v, bx = x1 + (x3 - x1) * v, ay = y0 + (y2 - y0) * v, by = y1 + (y3 - y1) * v;
        for (let p = 0; p < kx; p++) {
          const u = (p + 0.5) / kx;
          const X = Math.max(0, Math.min(nx - 1.0001, ax + (bx - ax) * u - 0.5)), Y = Math.max(0, Math.min(ny - 1.0001, ay + (by - ay) * u - 0.5));
          const I = X | 0, J = Y | 0, fx = X - I, fy = Y - J, o = J * nx + I;
          out[o] += m * (1 - fx) * (1 - fy); out[o + 1] += m * fx * (1 - fy);
          out[o + nx] += m * (1 - fx) * fy; out[o + nx + 1] += m * fx * fy;
        }
      }
    }
  }
  /** A binomial blur that keeps the slope at the border. With `where` (0..1 per cell) only in some places. */
  smooth(phi: Float64Array, passes: number, where?: Float32Array) {
    const { nx, ny, tmp, work } = this;
    for (let k = 0; k < passes; k++) {
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const o = j * nx + i;
        tmp[o] = phi[o] * 0.5 + (phi[i ? o - 1 : o] + phi[i < nx - 1 ? o + 1 : o]) * 0.25;
      }
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const o = j * nx + i, v = tmp[o] * 0.5 + (tmp[j ? o - nx : o] + tmp[j < ny - 1 ? o + nx : o]) * 0.25;
        work[o] = where ? phi[o] + (v - phi[o]) * where[o] : v;
      }
      phi.set(work);
    }
  }
  /** Less than 1 where neighbouring light parts for two different strokes: there the surface keeps its crease. */
  torn(phi: Float64Array): Float32Array {
    this.corners(phi);
    const { nx, ny, hx, hy, cx, cy } = this, w = nx + 1, out = new Float32Array(nx * ny).fill(1);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const c = j * w + i;
      const x = Math.max(Math.abs(cx[c + 1] - cx[c]), Math.abs(cx[c + w + 1] - cx[c + w]), Math.abs(cx[c + w] - cx[c]), Math.abs(cx[c + w + 1] - cx[c + 1])) / hx;
      const y = Math.max(Math.abs(cy[c + 1] - cy[c]), Math.abs(cy[c + w + 1] - cy[c + w]), Math.abs(cy[c + w] - cy[c]), Math.abs(cy[c + w + 1] - cy[c + 1])) / hy;
      if (Math.max(x, y) > 3.5) out[j * nx + i] = 0.6;
    }
    return out;
  }
  /** Is the light of a cell bound for the middle of something bright, or for an edge? */
  settled(phi: Float64Array, picture: Float64Array): Float32Array {
    this.corners(phi);
    const { nx, ny, hx, hy, cx, cy } = this, w = nx + 1, out = new Float32Array(nx * ny);
    let top = 0;
    for (let i = 0; i < nx * ny; i++) top = Math.max(top, picture[i]);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const c = j * w + i;
      const x = Math.round(i - (cx[c] + cx[c + 1] + cx[c + w] + cx[c + w + 1]) / 4 / hx), y = Math.round(j - (cy[c] + cy[c + 1] + cy[c + w] + cy[c + w + 1]) / 4 / hy);
      let low = top;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) low = Math.min(low, picture[Math.max(0, Math.min(ny - 1, y + b)) * nx + Math.max(0, Math.min(nx - 1, x + a))]);
      out[j * nx + i] = low > top * 0.8 ? 1 : 0;
    }
    return out;
  }
  read(phi: Float64Array): Float32Array {
    this.corners(phi);
    const { nx, ny, cx, cy } = this, w = nx + 1, to = new Float32Array(w * (ny + 1) * 2);
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const c = j * w + i;
      to[c * 2] = Math.max(0, Math.min(1, (i * this.hx - cx[c]) / (nx * this.hx)));
      to[c * 2 + 1] = Math.max(0, Math.min(1, j * this.hy - cy[c]));
    }
    return to;
  }
}

const causticHalve = (src: Float64Array, nx: number, ny: number) => {
  const out = new Float64Array((nx * ny) / 4);
  for (let j = 0; j < ny; j += 2) for (let i = 0; i < nx; i += 2) out[(j / 2) * (nx / 2) + i / 2] = (src[j * nx + i] + src[j * nx + i + 1] + src[(j + 1) * nx + i] + src[(j + 1) * nx + i + 1]) / 4;
  return out;
};
const causticDouble = (src: Float64Array, nx: number, ny: number) => {
  const out = new Float64Array(nx * ny * 4), at = (i: number, j: number) => src[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
  for (let j = 0; j < ny * 2; j++) for (let i = 0; i < nx * 2; i++) {
    const a = i >> 1, b = j >> 1, da = i & 1 ? 1 : -1, db = j & 1 ? 1 : -1;
    out[j * nx * 2 + i] = (9 * at(a, b) + 3 * at(a + da, b) + 3 * at(a, b + db) + at(a + da, b + db)) / 16;
  }
  return out;
};

/** `picture`: how much light each cell should get, nx * ny values above zero, powers of two on each side. */
function causticTransport(picture: Float32Array, nx: number, ny: number, aspect: number, rounds = [26, 9, 4], smooth = 2): CausticPlan {
  const pictures = [Float64Array.from(picture)];
  while (pictures.length < rounds.length) { const s = 2 ** (pictures.length - 1); pictures.push(causticHalve(pictures[pictures.length - 1], nx / s, ny / s)); }
  let psi = new Float64Array(0), level!: CausticLevel, phi!: Float64Array;
  rounds.forEach((turns, r) => {
    const s = 2 ** (rounds.length - 1 - r), X = nx / s, Y = ny / s, n = X * Y;
    const nu = pictures[rounds.length - 1 - r];
    let sum = 0, top = 1;
    for (let i = 0; i < n; i++) sum += nu[i];
    for (let i = 0; i < n; i++) { nu[i] *= n / sum; top = Math.max(top, nu[i]); }
    level = new CausticLevel(X, Y, aspect);
    const mu = new Float64Array(n).fill(1), rho = new Float64Array(n);
    psi = r ? causticDouble(psi, X / 2, Y / 2) : new Float64Array(n);
    phi = new Float64Array(n);
    const value = () => { let v = 0; for (let i = 0; i < n; i++) v += psi[i] * nu[i] + phi[i] * mu[i]; return v / n; };
    const pace = (step: number, was: number, now: number, size: number) => (now - was > size * step * 0.7 ? step * 1.25 : now - was < size * step * 0.3 ? step * 0.75 : step);
    level.turn(psi, phi); level.turn(phi, psi);
    let step = 4 / top, old = value();
    for (let k = 0; k < turns; k++) {
      level.push(phi, mu, rho);
      let size = level.climb(psi, nu, rho, step);
      level.turn(psi, phi); level.turn(phi, psi);
      let now = value();
      step = pace(step, old, now, size); old = now;
      level.push(psi, nu, rho);
      size = level.climb(phi, mu, rho, step);
      level.turn(phi, psi); level.turn(psi, phi);
      now = value();
      step = pace(step, old, now, size); old = now;
    }
  });
  // The envelopes only know whole cells, which scars the second derivative, and that is what brightness is made of.
  level.smooth(phi, 1, level.torn(phi));
  level.smooth(phi, smooth, level.settled(phi, pictures[0]));
  return { nx, ny, to: level.read(phi) };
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

/* ============================================================================== pieces/caustic */

/**
 * Caustic: a word polished into a slab of clear acrylic. The lamp shines through it onto the floor, and only
 * when the slab hangs in one position do the folds of light fall together and can be read. Nothing is drawn
 * on the floor: `transport.ts` works out where light must go, `optics.ts` turns that into the slope of the
 * surface, and the shaders send the light through that surface and add up what lands.
 */
const causticParams = {
  text: text('LIGHT', '文字', { max: 30, multiline: true, hint: '一到六個粗體字最清楚；可換行，直幅會把字拉長' }),
  font: font('800 "Avenir Next", "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  ground: color('#e9e8e4', '地面顏色', { hint: '霧面石膏，只有被照到的地方看得到' }),
  edge: color('#f0240a', '側邊顏色', { hint: '壓克力在動的時候從側邊亮起來' }),
  light: color('#ffffff', '燈光顏色'),
  focus: num(1, '焦距', { min: 0.8, max: 1.8, unit: '×', hint: '壓克力離地面多遠；越遠，偏一點就越亂' }),
  turn: num(13, '扭轉幅度', { min: -40, max: 40, step: 1, unit: '°', hint: '對焦前後轉開多少，負值反向' }),
  lampSize: num(0.25, '燈的大小', { min: 0, max: 1, hint: '小燈的光紋銳利，大燈的邊緣變軟' }),
  threads: num(1, '光絲', { min: 0, max: 1.6, unit: '×', hint: '字裡面的亮紋和亮邊，像泳池底；0 = 平光' }),
  spill: num(0.035, '漏光', { min: 0.02, max: 0.4, hint: '字與字之間留下多少光' }),
  thickness: num(1, '壓克力厚度', { min: 0.3, max: 2, unit: '×' }),
  exposure: num(1, '曝光', { min: 0.4, max: 2, unit: '×' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};
type CausticOptions = Values<typeof causticParams>;

function causticScore(): Score {
  const pass = 0.85, far = 1.6, go = 2.15, hit = 2.62, hold = 4.95, down = hold + 0.62, up = down + 0.62, end = hold + 2.4;
  return {
    tracks: {
      // Through the one right position and out of it again; then back, and there it stays.
      swing: { label: '前後擺', count: 1, unit: '°', keys: [
        { t: 0, v: -19, e: [0.4, 0, 0.8, 0.7] }, { t: pass - 0.3, v: -15, e: [0.4, 0.3, 0.5, 1] }, { t: pass, v: 0.5, e: [0.5, 0, 0.6, 0.7] }, { t: pass + 0.3, v: -14, e: [0.35, 0.3, 0.6, 1] }, { t: far, v: -18, e: [0.4, 0, 0.6, 1] }, { t: go, v: -21, e: [0.5, 0, 0.25, 1] }, { t: hit, v: 1.4, e: curves.swing }, { t: hit + 0.32, v: -0.5, e: [0.4, 0, 0.6, 1] }, { t: hit + 1.15, v: 0.85, e: [0.4, 0, 0.6, 1] },
        { t: hold, v: -0.7, e: curves.swing }, { t: down, v: 2.5, e: [0.5, 0, 0.6, 1] }, { t: up, v: -7, e: curves.swing }, { t: end, v: -19 },
      ] },
      yaw: { label: '扭轉', count: 1, keys: [
        { t: 0, v: -1, e: [0.4, 0, 0.8, 0.8] }, { t: pass - 0.3, v: -0.86, e: [0.5, 0.3, 0.6, 0.7] }, { t: pass, v: 0, e: [0.4, 0.4, 0.4, 0.9] }, { t: pass + 0.35, v: 0.8, e: [0.3, 0.5, 0.6, 1] }, { t: go - 0.1, v: 1, e: [0.5, 0, 0.2, 1] }, { t: hit + 0.04, v: -0.05, e: curves.swing }, { t: hit + 0.4, v: 0.03, e: curves.swing }, { t: hit + 1.4, v: -0.07, e: curves.swing }, { t: hold, v: 0.06, e: curves.swing },
        { t: down, v: 0, e: curves.swing }, { t: end, v: -1 },
      ] },
      back: { label: '離地距離', count: 1, keys: [
        { t: 0, v: 0.36, e: [0.4, 0, 0.8, 0.7] }, { t: pass - 0.3, v: 0.3, e: [0.4, 0.3, 0.5, 1] }, { t: pass, v: 0, e: curves.swing }, { t: go, v: 0.42, e: [0.5, 0, 0.2, 1] }, { t: hit + 0.1, v: 0, e: 'linear' },
        { t: hold, v: 0, e: [0.5, 0, 0.4, 1] }, { t: down, v: -0.7, e: [0.6, 0, 0.25, 1] }, { t: up, v: 0.45, e: curves.swing }, { t: end, v: 0.36 },
      ] },
      lamp: { label: '燈的位置', count: 1, keys: [
        { t: 0, v: 0.3, e: [0.45, 0.1, 0.75, 0.7] }, { t: pass, v: 0, e: [0.3, 0.3, 0.6, 1] }, { t: go, v: -0.55, e: [0.5, 0, 0.15, 1] }, { t: hit + 0.12, v: 0, e: [0.3, 0.1, 0.7, 0.9] }, { t: hold, v: 0.05, e: curves.swing }, { t: end, v: 0.3 },
      ] },
      camera: { label: '鏡頭距離', count: 1, keys: [{ t: 0, v: 1.09, e: 'linear' }, { t: go, v: 1.12, e: [0.6, 0, 0.2, 1] }, { t: hit + 0.2, v: 1, e: 'linear' }, { t: hold, v: 0.98, e: curves.swing }, { t: up, v: 1.08, e: curves.swing }, { t: end, v: 1.09 }] },
    },
    marks: [{ t: pass, label: '閃過' }, { t: go, label: '拉回' }, { t: hit, label: '對焦' }, { t: down, label: '放下' }],
    hold,
    end,
  };
}

const CAUSTIC_LONG = 256, CAUSTIC_SHORT = 128; // cells of the plan along the longer and the shorter side of the word
const CAUSTIC_DT = 1 / 240;
/** Direction, frequency, phase. */
const CAUSTIC_WAVES = [[0.3, 0.8, 0.4], [1.25, 1, 2.1], [2.2, 0.7, 4.4], [2.75, 1.15, 1.2], [0.85, 1.25, 5.5], [1.8, 1.2, 3.3]] as const;

/** How deep inside a stroke each cell lies, 0 outside. Two sweeps, each cell asks its neighbours. */
function causticInside(ink: Float32Array, nx: number, ny: number, dx: number, dy: number): Float32Array {
  const d = new Float32Array(ink.length), slant = Math.hypot(dx, dy);
  const ask = (i: number, x: number, y: number, s: number) => {
    if (ink[i] < 0.5) { d[i] = 0; return; }
    let v = Math.min(x ? d[i - s] + dx : 0, y ? d[i - s * nx] + dy : 0);
    if (x && y) v = Math.min(v, d[i - s * nx - s] + slant);
    if (x < nx - 1 && y) v = Math.min(v, d[i - s * nx + s] + slant);
    d[i] = s > 0 ? v : Math.min(d[i], v);
  };
  for (let y = 0, i = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) ask(i, x, y, 1);
  for (let y = 0, i = nx * ny - 1; y < ny; y++) for (let x = 0; x < nx; x++, i--) ask(i, x, y, -1);
  return d;
}

/** A binomial blur, `passes` times. */
function causticBlur(src: Float32Array, nx: number, ny: number, passes: number): Float32Array {
  const a = src.slice(), b = new Float32Array(src.length);
  for (let k = 0; k < passes; k++) {
    for (let j = 0, i = 0; j < ny; j++) for (let x = 0; x < nx; x++, i++) b[i] = a[i] * 0.375 + (a[x ? i - 1 : i] + a[x < nx - 1 ? i + 1 : i]) * 0.25 + (a[x > 1 ? i - 2 : i] + a[x < nx - 2 ? i + 2 : i]) * 0.0625;
    for (let j = 0, i = 0; j < ny; j++) for (let x = 0; x < nx; x++, i++) a[i] = b[i] * 0.375 + (b[j ? i - nx : i] + b[j < ny - 1 ? i + nx : i]) * 0.25 + (b[j > 1 ? i - 2 * nx : i] + b[j < ny - 2 ? i + 2 * nx : i]) * 0.0625;
  }
  return a;
}

/** What a hand adds to the score: twist and swing of the slab, the lamp to the side and up; their speeds; and the grip. */
interface CausticHand { q: number[]; v: number[]; live: boolean; grip: 0 | 1 | 2; gx: number; gy: number; from: number[] }
const CAUSTIC_FREE = [[5.2, 0.12], [6.1, 0.12], [4.2, 0.6], [4.2, 0.6]] as const; // how each of them comes home: rad/s, damping

/** Every way of breaking the text over one to four lines; words stay whole. */
function causticBreaks(said: string): string[][] {
  const lines = said.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 4);
  if (lines.length !== 1) return [lines];
  const chars = graphemes(lines[0]), dense = chars.some(isCjk) && !lines[0].includes(' ');
  const units = dense ? chars : lines[0].split(/\s+/), glue = dense ? '' : ' ';
  const out: string[][] = [];
  for (let rows = 1; rows <= Math.min(4, units.length); rows++) {
    const row: string[] = [];
    let left = units.reduce((a, u) => a + u.length, 0), i = 0;
    for (let r = 0; r < rows; r++) {
      const line = [units[i++]];
      while (i < units.length && units.length - i > rows - r - 1 && line.join(glue).length + units[i].length / 2 <= left / (rows - r)) line.push(units[i++]);
      left -= line.join('').length;
      row.push(line.join(glue));
    }
    if (i < units.length) row[rows - 1] += glue + units.slice(i).join(glue);
    out.push(row);
  }
  return out;
}

function causticMount(host: Host<CausticOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const sheet = g.program(causticSheetVert, causticSheetFrag);
  const paving = g.program(quadVert, causticFloorFrag);
  const scene = g.program(quadVert, causticSceneFrag);
  const light = g.target(8, 8, { float: true });
  const paved = g.target(8, 8, { float: true });
  let nx = 0, ny = 0;
  const plaster = g.target(512, 512);
  g.begin(plaster);
  g.program(quadVert, causticPlasterFrag).use();
  g.draw();
  gl.bindTexture(gl.TEXTURE_2D, plaster.tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);

  /* multisampled: a fold can be thinner than a pixel */
  const stage = gl.createFramebuffer()!, stageColor = gl.createRenderbuffer()!;
  const format = g.half ? gl.RGBA16F : gl.RGBA8;
  const offered = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
  const finest = Math.min(4, offered?.[0] ?? 0);
  let stageKey = '';
  const sizeStage = (w: number, h: number) => {
    const key = `${w} ${h}`;
    if (key === stageKey) return;
    stageKey = key;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, finest, format, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
  };

  /* the sheet of light: one corner of the mesh to a corner of the plan */
  let mesh: Mesh | null = null;
  const weave = (x: number, y: number) => {
    if (mesh && nx === x) return;
    nx = x; ny = y;
    mesh?.dispose();
    const w = nx + 1, spots = new Float32Array(w * (ny + 1) * 2), index = new Uint32Array(nx * ny * 6);
    let n = 0;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { spots[(j * w + i) * 2] = i; spots[(j * w + i) * 2 + 1] = j; }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const a = j * w + i;
      // Diagonals alternate, so that no direction is favoured.
      index.set((i + j) & 1 ? [a, a + 1, a + w, a + 1, a + w + 1, a + w] : [a, a + 1, a + w + 1, a, a + w + 1, a + w], n);
      n += 6;
    }
    mesh = g.mesh({ spot: { size: 2, data: spots } }, ['spot'], index);
  };
  let relief: Tex | null = null;

  /* ---- the set: word around the origin, half as wide as 1; the slab between it and the lamp ---- */
  let half: [number, number] = [1, 0.45];
  let body: V3 = [0.8, 0.3, 0.05];
  let home: V3 = [0, 0.6, -0.8], lampHome: V3 = [0, 3, -4];
  let away = 1;
  let aim: V3 = [0, 0, 0];
  const REACH = 7;
  let tilt = 0.82; // how steeply the camera looks down
  let zoom = 1;

  /** `lead`: seconds that the hand's part is carried on from its last step. */
  const pose = (t: number, hand: CausticHand | null = null, lead = 0): CausticPose => {
    const s = host.score, o = host.opts;
    const back = at(s, 'back', t), lamp = at(s, 'lamp', t);
    const add = (i: number) => (hand?.live ? hand.q[i] + hand.v[i] * lead : 0);
    const pitch = (at(s, 'swing', t) * Math.PI) / 180 + add(1);
    const yaw = (o.turn * Math.PI / 180) * at(s, 'yaw', t) + add(0);
    const m = causticTurn(yaw, pitch), up = causticApply(m, 0, -body[1], 0);
    // Nearer to the lamp or down to the floor, always on the line between lamp and word, so the shadow stays where it is.
    const low = Math.max(0.05, (body[1] + 0.03) / home[1]), k = back < 0 ? 1 + back * (1 - low) : 1 + back;
    return {
      yaw, pitch,
      at: [home[0] * k + up[0], home[1] * k + body[1] + up[1], home[2] * k + up[2]],
      lamp: [lampHome[0] + lamp * 1.6 + add(2), lampHome[1] + add(3), lampHome[2]],
    };
  };

  function camera(t: number) {
    const far = REACH * at(host.score, 'camera', t);
    const f: V3 = [0, -Math.sin(tilt), -Math.cos(tilt)], u: V3 = [0, Math.cos(tilt), -Math.sin(tilt)], r: V3 = [1, 0, 0];
    const eye: V3 = [aim[0] - f[0] * far, aim[1] - f[1] * far, aim[2] - f[2] * far];
    const lx = zoom / REACH, ly = (lx * host.height) / host.width;
    const row = (a: V3, k: number) => [a[0] / k, a[1] / k, a[2] / k, -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]) / k];
    const X = row(r, lx), Y = row(u, ly), W = row(f, 1);
    const view = [0, 1, 2, 3].flatMap((i) => [X[i], Y[i], 0, W[i]]);
    const see = (p: V3): [number, number] => {
      const w = W[0] * p[0] + W[1] * p[1] + W[2] * p[2] + W[3];
      return [(X[0] * p[0] + X[1] * p[1] + X[2] * p[2] + X[3]) / w, (Y[0] * p[0] + Y[1] * p[1] + Y[2] * p[2] + Y[3]) / w];
    };
    return { eye, f, u, r, lx, ly, view, see };
  }

  /* ---- text to a picture on the floor ---- */
  let block = { rows: [''], across: 1, depth: 0.45 };
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const inkOf = (line: string, px: number) => {
    pen.font = fontAt(host.opts.font, px);
    const m = pen.measureText(line);
    return { l: m.actualBoundingBoxLeft, r: m.actualBoundingBoxRight, a: m.actualBoundingBoxAscent, d: m.actualBoundingBoxDescent };
  };
  /**
   * Rows, and how wide and deep the word lies on the floor. Light that comes in low draws letters long, so
   * they may be stretched, on a tall stage more than on a wide one; whatever ends up largest in the picture wins.
   */
  function choose() {
    const flat = host.width / host.height, reach = mix(1.9, 3.3, clamp((1 / flat - 0.7) / 0.9));
    const like = mix(1.4, 2.3, clamp((1 / flat - 0.9) / 0.7)); // on a tall stage the letters stand up
    let best = -1;
    for (const rows of causticBreaks(host.opts.text)) {
      const inks = rows.map((r) => inkOf(r, 100));
      const wide = Math.max(1, ...inks.map((q) => q.l + q.r)), high = Math.max(1, inks.reduce((a, q) => a + q.a + q.d, 0) + (rows.length - 1) * 14);
      const natural = high / wide;
      for (const room of [0.3, 0.38, 0.45, 0.55, 0.7, 0.9, 1.15]) {
        const stretch = clamp(room / natural, 0.95, reach), depth = Math.min(room, natural * stretch), across = depth / (natural * stretch);
        // The slab above the word takes its share of the height.
        const frame = Math.max(across * 1.12, (1.15 * depth + 0.2) * flat);
        const size = ((across * depth) / frame ** 2) * (1 - 0.22 * Math.abs(stretch - like));
        if (size > best) { best = size; block = { rows, across, depth }; }
      }
    }
  }
  const margin = 0.085;
  function paint(): Float32Array {
    const k = 4, W = nx * k, H = ny * k, c = pen.canvas;
    c.width = W; c.height = H;
    const mx = (margin / half[0]) * W * 0.5 / (1 + margin / half[0]), my = (margin / half[1]) * H * 0.5 / (1 + margin / half[1]);
    const inks = block.rows.map((r) => inkOf(r, 400));
    const wide = Math.max(1, ...inks.map((q) => q.l + q.r));
    const gap = 56, high = Math.max(1, inks.reduce((a, q) => a + q.a + q.d, 0) + (inks.length - 1) * gap);
    // The canvas has the proportions of the grid, not of the floor.
    const sx = (W - 2 * mx) / wide, sy = (H - 2 * my) / high;
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.fillStyle = '#000';
    pen.fillRect(0, 0, W, H);
    pen.fillStyle = '#fff';
    let y = H / 2 - (high * sy) / 2;
    block.rows.forEach((r, i) => {
      const q = inks[i], w = (q.l + q.r) * sx;
      pen.font = fontAt(host.opts.font, 400);
      pen.setTransform(sx, 0, 0, sy, W / 2 - w / 2 + q.l * sx, y + q.a * sy);
      pen.fillText(r, 0, 0);
      y += (q.a + q.d + gap) * sy;
    });
    const px = pen.getImageData(0, 0, W, H).data, out = new Float32Array(nx * ny), base = host.opts.spill;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const o = (j * W + i) * 4;
      out[((j / k) | 0) * nx + ((i / k) | 0)] += (px[o] * 0.3 + px[o + 1] * 0.6 + px[o + 2] * 0.1) / 255 / (k * k);
    }
    /* light piles up along the rim of a stroke, as it does along the rim of anything polished */
    const cellX = (2 * (half[0] + margin)) / nx, cellZ = (2 * (half[1] + margin)) / ny;
    const near = causticBlur(out, nx, ny, 2), rim = Math.min(1, host.opts.threads);
    inside = causticInside(out, nx, ny, cellX, cellZ);
    halo = near;
    let deep = 0, count = 1;
    for (const d of inside) if (d > 0) { deep += d; count++; }
    stroke = (deep / count) * 4;
    for (let i = 0; i < out.length; i++) out[i] = base + (1 - base) * out[i] * (1 + rim * (3.2 * Math.max(0, out[i] - near[i]) - 0.12));
    return out;
  }
  let halo: Float32Array = new Float32Array(0), inside = halo, stroke = 0.1;

  /** Slow waves in the polish: inside the strokes they gather the light into threads, near an edge they die away. */
  function wave(to: Float32Array): Float32Array {
    const out = to.slice(), k = host.opts.threads, L = Math.max(0.05, Math.min(0.2, stroke * 1.2));
    if (!k) return out;
    const X = (half[0] + margin) * 2, Z = (half[1] + margin) * 2;
    for (let i = 0; i < out.length; i += 2) {
      const u = to[i], v = to[i + 1];
      const deep = inside[Math.min(ny - 1, (v * ny) | 0) * nx + Math.min(nx - 1, (u * nx) | 0)];
      if (!deep) continue;
      const x = u * X, z = v * Z;
      let gx = 0, gz = 0;
      for (const [a, f, p] of CAUSTIC_WAVES) {
        const kx = (Math.cos(a) * f * 6.2832) / L, kz = (Math.sin(a) * f * 6.2832) / L / 1.35, s = Math.sin(kx * x + kz * z + p) / (kx * kx + kz * kz);
        gx += kx * s; gz += kz * s;
      }
      // Never further than halfway to the edge: the letter keeps its shape.
      const g = (0.42 * k) / (1 + (0.42 * k * Math.hypot(gx, gz)) / (0.5 * deep));
      out[i] += (gx * g) / X; out[i + 1] += (gz * g) / Z;
    }
    return out;
  }

  let plan: Float32Array | null = null;
  /** Hang the slab so that its shadow covers the word, and find the shape that turns the shadow into it. */
  function build(redraw: boolean) {
    const o = host.opts, tall = host.height / host.width;
    const E = (33 * Math.PI) / 180, S = 5.2;
    choose();
    tilt = mix(0.82, 1.0, clamp((tall - 1) / 0.6));
    half = [block.across, block.depth];
    if (half[0] < half[1]) weave(CAUSTIC_SHORT, CAUSTIC_LONG); else weave(CAUSTIC_LONG, CAUSTIC_SHORT);
    away = 0.85 * o.focus * (0.75 + 0.5 * clamp(tall, 0.5, 1.8));
    lampHome = [0, Math.sin(E) * S, -Math.cos(E) * S];
    if (redraw || !plan) plan = causticTransport(paint(), nx, ny, (half[0] + margin) / (half[1] + margin)).to;
    const goal = wave(plan);
    /* Exactly the window in this upright plane through which the lamp sees the word, and a little more, to gather from. */
    const more = 1.16;
    let lens: ReturnType<typeof causticLens> | null = null;
    for (let i = 0; i < 24; i++) {
      const plane = -Math.cos(E) * away;
      const through = (z: number) => lampHome[1] * (1 - (plane - lampHome[2]) / (z - lampHome[2]));
      const top = through((half[1] + margin) * more), low = through(-(half[1] + margin) * more);
      // The shadow is narrower at the far end, and the word has to lie inside it there too.
      const across = (z: number, x: number) => (x * (plane - lampHome[2])) / (z - lampHome[2]);
      body = [Math.max(across(0, (half[0] + margin) * more), across(-half[1], half[0] + margin * 0.5)), (top - low) / 2, 0.045 * o.thickness * Math.sqrt(half[0])];
      home = [0, (top + low) / 2, plane];
      // Seen from the camera it must not hang in front of the word, and it must not have to bend light too hard.
      if (low * Math.cos(tilt) - (plane + body[2]) * Math.sin(tilt) > (half[1] + 0.12) * Math.sin(tilt) || away > 2.6) {
        lens = causticLens(goal, nx, ny, body, { yaw: 0, pitch: 0, at: home, lamp: lampHome }, (u, v) => [(u * 2 - 1) * (half[0] + margin), (v * 2 - 1) * (half[1] + margin)]);
        if (lens.strain < 0.004 || away > 2.6) break;
      }
      away *= 1.07;
    }
    // Where the light has nothing to draw, the polish is left a little dull.
    const ink = new Float32Array(goal.length / 2), w = nx + 1;
    for (let i = 0; i < ink.length; i++) ink[i] = clamp(halo[Math.min(ny - 1, (goal[i * 2 + 1] * ny) | 0) * nx + Math.min(nx - 1, (goal[i * 2] * nx) | 0)] * 4);
    for (let j = 0, i = 0; j <= ny; j++) for (let k = 0; k <= nx; k++, i++) {
      const least = Math.min(ink[i], ink[k ? i - 1 : i], ink[k < nx ? i + 1 : i], ink[j ? i - w : i], ink[j < ny ? i + w : i]);
      lens!.relief[i * 4 + 2] = Math.max(clamp(least * 1.5 - 0.5), lens!.relief[i * 4 + 2] * (0.15 + 0.85 * least));
    }
    const fresh = g.texture({ data: lens!.relief, width: nx + 1, height: ny + 1, channels: 4 });
    if (relief) gl.deleteTexture(relief.tex);
    relief = fresh;
    /* frame it: the word fills the width, the slab stands above it */
    zoom = 1.2;
    aim = [0, 0, 0];
    const hold = host.score.hold;
    for (let i = 0; i < 8; i++) {
      const cam = camera(hold * 0.7);
      const low = cam.see([half[0], 0, half[1]]), top = cam.see([0, home[1] + body[1] * 0.95, home[2]]);
      zoom *= Math.max(Math.abs(low[0]) / 0.85, (top[1] - low[1]) / 1.86);
      const mid = (low[1] + top[1]) / 2;
      aim = [0, aim[1] + (mid * cam.ly * REACH) * Math.cos(tilt), aim[2] - (mid * cam.ly * REACH) * Math.sin(tilt)];
    }
  }

  /* ---- the hand ---- */
  const corner = (q: CausticPose, m: readonly number[], c: number): V3 => {
    const v = causticApply(m, c & 1 ? body[0] : -body[0], c & 2 ? body[1] : -body[1], c & 4 ? body[2] : -body[2]);
    return [v[0] + q.at[0], v[1] + q.at[1], v[2] + q.at[2]];
  };
  const outline = new Float32Array(18);
  const onSlab = (x: number, y: number, t: number, hand: CausticHand) => {
    const q = pose(t, hand), m = causticTurn(q.yaw, q.pitch), cam = camera(t);
    causticHull([0, 1, 2, 3, 4, 5, 6, 7].map((c) => cam.see(corner(q, m, c))), outline, 0);
    let d = -1e9;
    for (let i = 0; i < 18; i += 3) d = Math.max(d, outline[i] * (x * 2 - 1) + outline[i + 1] * (1 - y * 2) - outline[i + 2]);
    return d < 0.09;
  };
  const sim = new Sim<CausticHand>({
    dt: CAUSTIC_DT, every: 60,
    init: () => ({ q: [0, 0, 0, 0], v: [0, 0, 0, 0], live: false, grip: 0, gx: 0, gy: 0, from: [0, 0, 0, 0] }),
    clone: (s) => ({ ...s, q: s.q.slice(), v: s.v.slice(), from: s.from.slice() }),
    advance: (s, clock, input) => {
      const f = input.at(clock + CAUSTIC_DT), t = Math.min(clock, host.score.hold);
      if (!f.down) s.grip = 0;
      else if (!s.grip) {
        s.grip = onSlab(f.x, f.y, t, s) ? 1 : 2;
        s.live = true;
        s.gx = f.x; s.gy = f.y;
        s.from = s.q.slice();
      }
      if (!s.live) return;
      const dx = f.x - s.gx, dy = ((f.y - s.gy) * host.height) / host.width;
      const bend = (v: number, far: number) => far * Math.tanh(v / far);   // the end of the way is soft
      const want = s.grip === 1 ? [bend(s.from[0] + dx * 2, 0.75), bend(s.from[1] - dy * 2.2, 0.6)] : s.grip === 2 ? [0, 0, bend(s.from[2] - dx * 4.5, 2.4), bend(s.from[3] - dy * 4, 1.3)] : [];
      const base = [(host.opts.turn * Math.PI / 180) * at(host.score, 'yaw', t), (at(host.score, 'swing', t) * Math.PI) / 180];
      for (let i = 0; i < 4; i++) {
        const [w, z] = CAUSTIC_FREE[i], held = want[i] !== undefined && (s.grip === 1) === i < 2;
        const k = held ? 26 : w;
        let a = (held ? want[i] - s.q[i] : -s.q[i]) * k * k - 2 * (held ? 0.85 : z) * k * s.v[i];
        if (i < 2) {
          // Close to the one right position the slab falls into it, like a lens that snaps into focus.
          const off = base[i] + s.q[i], near = Math.exp(-((off / 0.055) ** 2));
          // At speed it swings straight through.
          a -= near * (off * (held ? 1500 : 500) + s.v[i] * (held ? 30 : 1.5 + 26 * Math.exp(-((s.v[i] / 0.55) ** 2))));
        }
        s.v[i] += a * CAUSTIC_DT;
        s.q[i] += s.v[i] * CAUSTIC_DT;
      }
    },
  }, host.input);

  const turns = new Float32Array(9 * CAUSTIC_POSES), ats = new Float32Array(3 * CAUSTIC_POSES);
  const seen = new Float32Array(18 * CAUSTIC_POSES), fall = new Float32Array(18 * CAUSTIC_POSES);

  return {
    layout(changed) {
      host.needFont(host.opts.font, host.opts.text);
      const redraw = ['*', 'size', 'font', 'text', 'spill', 'threads'].some((k) => changed.has(k));
      if (redraw || changed.has('focus') || changed.has('thickness')) build(redraw);
      return 1;
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock, still, quality }) {
      const o = host.opts;
      const w = g.canvas.width, h = g.canvas.height;
      const cam = camera(t);
      const hand = sim.at(clock), lead = clock - Math.floor(clock / CAUSTIC_DT + 1e-6) * CAUSTIC_DT;
      const open = o.shutter / 360 / 24, beat = Math.max(open, 1 / 200);
      const p0 = pose(t - beat / 2, hand, lead - beat / 2), p1 = pose(t + beat / 2, hand, lead + beat / 2), mid = pose(t, hand, lead);
      const shift = Math.hypot(p1.yaw - p0.yaw, p1.pitch - p0.pitch, p1.at[1] - p0.at[1], p1.at[2] - p0.at[2], p1.lamp[0] - p0.lamp[0], p1.lamp[1] - p0.lamp[1]);
      const moving = open > 0 && shift > 0.004;
      for (let k = 0; k < CAUSTIC_POSES; k++) {
        const ahead = ((k + 0.5) / CAUSTIC_POSES - 0.5) * open, q = moving ? pose(t + ahead, hand, lead + ahead) : mid;
        const m = causticTurn(q.yaw, q.pitch);
        turns.set(m, k * 9);
        ats.set(q.at, k * 3);
        const flat: [number, number][] = [], onFloor: [number, number][] = [];
        for (let c = 0; c < 8; c++) {
          const p = corner(q, m, c);
          const s = cam.see(p);
          flat.push([(s[0] * 0.5 + 0.5) * w, (s[1] * 0.5 + 0.5) * h]);
          const f = q.lamp[1] / Math.max(0.05, q.lamp[1] - p[1]);
          onFloor.push([q.lamp[0] + (p[0] - q.lamp[0]) * f, q.lamp[2] + (p[2] - q.lamp[2]) * f]);
        }
        causticHull(flat, seen, k * 18);
        causticHull(onFloor, fall, k * 18);
      }
      const middle = (q: CausticPose) => {
        const f = q.lamp[1] / Math.max(0.05, q.lamp[1] - q.at[1]);
        return cam.see([q.lamp[0] + (q.at[0] - q.lamp[0]) * f, 0, q.lamp[2] + (q.at[2] - q.lamp[2]) * f]);
      };
      const m0 = middle(p0), m1 = middle(p1);
      const mm = causticTurn(mid.yaw, mid.pitch);
      const wire: number[] = [], wireShade: number[] = [];
      for (const s of [-0.62, 0.62]) {
        const l = causticApply(mm, s * body[0], body[1], 0);
        const a: V3 = [mid.at[0] + l[0], mid.at[1] + l[1], mid.at[2] + l[2]];
        const b: V3 = [s * body[0] * 0.9, a[1] + 4, home[2]];
        const A = cam.see(a), B = cam.see([mix(a[0], b[0], 0.4), mix(a[1], b[1], 0.4), mix(a[2], b[2], 0.4)]);
        const x = (B[0] - A[0]) * w, y = (B[1] - A[1]) * h, n = Math.hypot(x, y);
        wire.push((A[0] * 0.5 + 0.5) * w, (A[1] * 0.5 + 0.5) * h, x / n, y / n);
        const drop = (p: V3) => { const f = mid.lamp[1] / (mid.lamp[1] - p[1]); return [mid.lamp[0] + (p[0] - mid.lamp[0]) * f, mid.lamp[2] + (p[2] - mid.lamp[2]) * f]; };
        const P = drop(a), Q = drop([mix(a[0], b[0], 0.1), mix(a[1], b[1], 0.1), mix(a[2], b[2], 0.1)]);
        const d = Math.hypot(Q[0] - P[0], Q[1] - P[1]) || 1;
        wireShade.push(P[0], P[1], (Q[0] - P[0]) / d, (Q[1] - P[1]) / d);
      }

      const { eye, f, u, r, lx, ly } = cam;
      // Playing on a slow card, a large picture goes without the finer sampling, and the light lands on a slightly coarser floor.
      const fine = finest > 0 && (still ? quality > 0.5 : quality > 0.9 || w * h < 140000);
      const coarse = still || fine ? 1 : 0.78, fw = Math.round(w * coarse), fh = Math.round(h * coarse);
      const floorRow = (i: number) => {
        // x (or z) of the place under a pixel, times ray.y; a linear function of the pixel
        const num1 = (a: V3) => (i < 0 ? a[1] : eye[i] * a[1] - a[i] * eye[1]);
        const X = num1(r) * lx, Y = num1(u) * ly, F = num1(f);
        return [(X * 2) / fw, (Y * 2) / fh, F - X - Y];
      };

      /* 1. the light */
      const power = (0.4 * o.exposure * Math.hypot(...lampHome) ** 3) / lampHome[1];
      gl.disable(gl.DEPTH_TEST);
      g.resize(light, fw, fh);
      if (fine) sizeStage(fw, fh);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fine ? stage : light.fbo);
      gl.viewport(0, 0, fw, fh);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      g.blend('add');
      sheet.use({
        grid: [nx, ny], moving: moving ? 1 : 0, relief: relief!, body, turn: mm, turnB: causticTurn(p1.yaw, p1.pitch),
        at: mid.at, atB: p1.at, lamp: mid.lamp, lampB: p1.lamp, view: cam.view,
        floorX: floorRow(0), floorZ: floorRow(2), floorW: floorRow(-1), cell: (4 * body[0] * body[1]) / (nx * ny), most: (fine ? 6 : 1.5) / power,
      });
      g.draw(mesh!);
      g.blend('off');
      if (fine) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, light.fbo);
        gl.blitFramebuffer(0, 0, fw, fh, 0, 0, fw, fh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      }

      /* 2. the floor */
      const set = {
        eye, camR: r, camU: u, camF: f, lamp: mid.lamp, lens: [lx, ly, (w / 2) / lx], size: [w, h], pool: [0, 0.12, 0.45 + 1.1 * Math.max(half[0], half[1]), clamp((0.98 * Math.sqrt(Math.max(half[0], half[1]))) / Math.sqrt(half[1]), 0.8, 1.7)],
        ground: linear(o.ground).slice(0, 3), tint: linear(o.light).slice(0, 3),
        power, fill: 0.012,
        moving: moving ? 1 : 0, looks: still && quality > 0.5 ? 8 : 1,
      };
      g.resize(paved, fw, fh);
      g.begin(paved, null);
      paving.use({ ...set, size: [fw, fh], lens: [lx, ly, (fw / 2) / lx], caustic: light, plaster, fall, wireShade, lampSize: 0.02 * o.lampSize, soft: 0.004 + 0.02 * o.lampSize, taps: still ? 24 : 9, drift: [(m1[0] - m0[0]) / 2, (m1[1] - m0[1]) / 2], least: fine ? 0 : 0.6 });
      g.draw();

      /* 3. wires and slab */
      // Red is for the slab on its way: out of place, or passing through its place at speed.
      const stray = Math.hypot(mid.yaw, mid.pitch, (mid.at[1] - home[1]) * 0.6), pace = Math.hypot(p1.yaw - p0.yaw, p1.pitch - p0.pitch, (p1.at[1] - p0.at[1]) * 0.6) / beat;
      g.begin(null, null);
      scene.use({ ...set, paved, relief: relief!, body, turns, ats, seen, wire, view: cam.view, edge: linear(o.edge).slice(0, 3), heat: clamp(stray * 10 + pace * 0.9 - 0.3) });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

const caustic = define({
  id: 'caustic',
  params: causticParams,
  score: causticScore,
  mount: causticMount,
  poster: 0.62,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 4.2,
  say: (o) => o.text.replace(/\n/g, ' '),
});

export type { Piece, ScoreEdit, Key, Ease };
export { caustic };
