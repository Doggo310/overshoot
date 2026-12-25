/**
 * 重壓  Press
 * 壓板慢慢壓到底，泡棉字擠成一塊；一鬆開，全部彈回原形。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton:wght@400&display=swap">
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { press } from './press';
 *   const piece = press('#stage', { text: 'HOLD', font: '400 "Anton", sans-serif' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 press.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={press} style={{ height: 480 }} />，選項寫成屬性。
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
 * 軌道　slab 壓板行程、tilt 壓板傾斜、crane 開合模、guide 引導歸位、camera 鏡頭距離、orbit 鏡頭側移
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 兩到六個粗體大寫字最有份量；換行或直幅會疊成幾排，每排都撐滿模槽，上排直接站在下排上。
 * · 拖壓板可以自己壓，壓到一半放手也會彈；直接拉字也行，拉歪了會自己站回原位。每次操作都會錄進時間軸。
 * · 壓力調到 1 時字幾乎認不得，要保持可讀請留在 0.8 以下。孔隙設 0 是矽膠，設 1 是粗孔泡棉。
 * · 開場和退場都是整面壓板的顏色，循環時會接起來，也可以當轉場用。
 * · 背景設為透明時，輸出只有字、影子和壓板。
 *
 * 選項
 *   text         'HOLD'                文字，最多 32 字          文字：可換行，每行都會撐滿模槽；直幅會自動疊成幾行
 *   font         字重與字體名稱                                  字體
 *                '900 "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   letter       '#f4f4f2'             顏色                      字的顏色
 *   slab         '#f0240a'             顏色                      壓板顏色：也會映在靠近它的字上
 *   ground       '#b8b8b8'             顏色或 'transparent'      模槽顏色：選透明時只留字和壓板
 *   pressure     0.8                   0.2–1                     壓力：壓板走到底時剩下多少空隙；1 = 幾乎全部填滿
 *   softness     0.5                   0–1                       柔軟：低：硬，鬆開時彈得猛；高：軟，回得慢
 *   bounce       0.6                   0–1                       回彈：鬆開後餘震的長短
 *   plump        0.6                   0–1.5                     鼓起：受壓時正面往鏡頭凸出的程度
 *   thickness    0.34                  0.08–0.7 em               厚度
 *   grain        0.5                   0–1                       孔隙：0 = 緻密矽膠，1 = 粗孔泡棉
 *   light        -35                   -70–70 °                  主燈方向：負值從左邊來
 *   shadow       1                     0–1                       陰影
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

/** Coverage of one string drawn at a size, cropped to its ink plus padding. */
interface Raster {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  /** Where the glyph's origin (left edge, baseline) sits inside the bitmap. */
  ox: number;
  oy: number;
}
function rasterize(ch: string, font: string, px: number, pad = 2): Raster {
  const m = measurer(font, px).measureText(ch);
  const ox = Math.ceil(m.actualBoundingBoxLeft) + pad;
  const oy = Math.ceil(m.actualBoundingBoxAscent) + pad;
  const width = Math.max(1, ox + Math.ceil(m.actualBoundingBoxRight) + pad);
  const height = Math.max(1, oy + Math.ceil(m.actualBoundingBoxDescent) + pad);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.font = fontAt(font, px);
  ctx.fillText(ch, ox, oy);
  const rgba = ctx.getImageData(0, 0, width, height).data;
  const data = new Uint8ClampedArray(width * height);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
  return { data, width, height, ox, oy };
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

/* ========================================================================== pieces/press/paint */

/** Most letters one mesh carries. */
const PRESS_MAX = 32;

/* Shared by every pass that draws the letters: smooth skinning by position and deformation gradient. */
const skin = `
uniform highp sampler2D nodes;
uniform float lag, thick, plump;
layout(location = 0) in vec4 rest;     // x, y, edge, dome (heights squared; edge < 0 = far end of the side wall)
layout(location = 1) in vec2 pixel;
layout(location = 2) in vec4 n0;
layout(location = 3) in vec4 n1;
layout(location = 4) in vec4 w0;
layout(location = 5) in vec4 w1;
vec2 drift = vec2(0.0);    // speed of this vertex
vec4 cellAt(int i) { return texelFetch(nodes, ivec2(i & 511, i >> 9), 0); }
void bend(float n, float w, inout vec2 p, inout vec4 f) {
  if (w <= 0.0) return;
  int i = int(n) * 2;
  vec4 a = cellAt(i), b = cellAt(i + 1);
  p += w * (a.xy + a.zw * lag);
  drift += w * a.zw;
  f += w * b;
}
/* World position of this vertex. f = deformation gradient (row major); swell = how far the front face is pushed out: x scales it, y domes it. */
vec3 foam(out vec4 f, out vec2 swell) {
  vec2 p = vec2(0.0); f = vec4(0.0);
  for (int k = 0; k < 4; k++) bend(n0[k], w0[k], p, f);
  for (int k = 0; k < 4; k++) bend(n1[k], w1[k], p, f);
  p += vec2(dot(f.xy, rest.xy), dot(f.zw, rest.xy));
  float area = clamp(f.x * f.w - f.y * f.z, 0.35, 1.8), all = dot(f, f);
  // What is squeezed out of the plane comes towards the camera.
  float least = sqrt(max(0.5 * (all - sqrt(max(all * all - 4.0 * area * area, 0.0))), 0.0));
  float load = clamp(1.0 - least, 0.0, 0.7);
  swell = vec2(1.0 + 0.5 * load, plump * (0.05 + 1.6 * load * load + 0.5 * max(0.0, 1.0 - area)));
  float z = rest.z < 0.0 ? -thick : swell.x * sqrt(rest.z + swell.y * rest.w);
  return vec3(p, z);
}`;

/** Straight-on map of the letters: height, and one. Blurred, it answers "what is near this point?" */
const pressFrontVert = `#version 300 es
precision highp float;${skin}
uniform vec4 frame;        // x0, y0, width, height
out vec4 v;
void main() {
  vec4 f; vec2 s;
  vec3 p = foam(f, s);
  v = vec4(max(p.z, 0.0), drift, 1.0);
  gl_Position = vec4((p.xy - frame.xy) / frame.zw * 2.0 - 1.0, 0.0, 1.0);
}`;
const pressFrontFrag = `#version 300 es
precision highp float;
in vec4 v; out vec4 o;
void main() { o = v; }`;

const pressBlurFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src;
uniform vec2 dir;
void main() {
  vec4 c = vec4(0.0); float s = 0.0;
  for (int i = -4; i <= 4; i++) { float x = float(i) / 1.9, w = exp(-0.5 * x * x); c += w * texture(src, uv + dir * float(i)); s += w; }
  o = c / s;
}`;

const pressCopyFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src;
uniform float weight;
void main() { o = texture(src, uv) * weight; }`;

/** Motion blur while playing: one drawing, smeared along the speed found at each place. A paused frame gets the real thing. */
const pressSmearFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src, near2;
uniform vec4 frame;
uniform vec3 eye, camR, camU, camF, lens;
uniform float open, taps;
void main() {
  // Where this pixel meets the plane the letters stand in.
  vec2 q = (uv * 2.0 - 1.0) / lens.xy;
  vec3 ray = camF + camR * q.x + camU * q.y;
  float far = -eye.z / ray.z;
  vec2 at = eye.xy + ray.xy * far;
  vec4 d = texture(near2, (at - frame.xy) / frame.zw);
  vec2 go = d.a > 0.004 ? d.yz / d.a * open / far : vec2(0.0);
  go = 0.5 * lens.xy * vec2(dot(vec3(go, 0.0), camR), dot(vec3(go, 0.0), camU));
  if (dot(go, go) < 1e-6) { o = texture(src, uv); return; }
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  o = vec4(0.0);
  for (float i = 0.5; i < taps; i++) o += texture(src, uv + go * ((i + a * 0.7) / taps - 0.5));
  o /= taps;
}`;

/* Both tiles below repeat every one em. */
const pressTileKit = `
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p, vec2 cells) {
  p *= cells;
  vec2 i = floor(p), f = fract(p), j = mod(i + 1.0, cells); i = mod(i, cells); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i + cells), h21(vec2(j.x, i.y) + cells), f.x), mix(h21(vec2(i.x, j.y) + cells), h21(j + cells), f.x), f.y);
}
float n(vec2 p, float cells) { return n2(p, vec2(cells)); }`;

/** The cut face of open-cell foam: slope (xy), how deep its pores are (z, 0 on the skin, 1 at the bottom), the tooth of paint and stone (w). */
const pressNoiseFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;${pressTileKit}
/* Bubbles that were cut open, one per cell at most: a cone from rim to bottom, so that a squeeze can close it from the rim inwards. */
float pores(vec2 p, float cells, float some, float small, float large) {
  p *= cells;
  vec2 c = floor(p), f = fract(p);
  float deep = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)), i = mod(c + g, cells);
    vec2 d = g + 0.15 + 0.7 * vec2(h21(i + 3.1), h21(i + 7.7)) - f;
    float lean = 6.2832 * h21(i + 5.9), r = small + large * pow(h21(i + 1.3), 2.0);
    d += vec2(cos(lean), sin(lean)) * dot(d, vec2(cos(lean), sin(lean))) * 0.35; // no two are round
    deep = max(deep, step(h21(i + 9.2), some) * (0.55 + 0.45 * h21(i + 4.4)) * clamp(1.15 - 1.15 * length(d) / r, 0.0, 1.0));
  }
  return deep;
}
float cut(vec2 p) {
  p += (vec2(n(p, 90.0), n(p + 0.31, 90.0)) - 0.5) * 0.007;
  return max(max(pores(p, 37.0, 0.40, 0.14, 0.24), 0.95 * pores(p + 0.37, 58.0, 0.9, 0.20, 0.24)), 0.75 * pores(p + 0.71, 113.0, 0.95, 0.26, 0.22));
}
void main() {
  vec2 e = vec2(0.0012, 0.0);
  float c = cut(uv);
  vec2 slope = vec2(cut(uv + e.xy), cut(uv + e.yx)) - c;
  vec2 dent = vec2(n(uv + e * 8.0, 18.0), n(uv + e.yx * 8.0, 18.0)) - n(uv, 18.0);
  float tooth = 0.5 * n(uv, 260.0) + 0.3 * n(uv, 131.0) + 0.2 * n(uv, 37.0);
  o = vec4(0.5 + slope * 0.55 - dent * 0.34, c, tooth);
}`;

/** Where foam buckles when it is squeezed from above: short, wandering pinches that lie across the load. Slope (xy), how sharp the pinch is (z), where they gather (w). */
const pressFoldFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;${pressTileKit}
float pinched(vec2 p, float rows, float runs) {
  float y = p.y * rows + 2.6 * (n(p, 5.0) - 0.5) + 1.3 * (n(p, 13.0) - 0.5) + 0.35 * (n(p, 47.0) - 0.5), row = mod(floor(y + 0.5), rows);
  float d = abs(fract(y + 0.5) - 0.5) * 2.0;
  // Every line comes and goes along its length.
  float some = smoothstep(0.34, 0.80, n2(vec2(p.x + h21(vec2(row, 3.0)), (row + 0.5) / rows), vec2(runs, rows)));
  return some * exp(-d * 5.0) * smoothstep(1.0, 0.7, d);
}
float folds(vec2 p) { return max(0.9 * pinched(p, 17.0, 11.0), 0.8 * pinched(p + 0.43, 43.0, 19.0)); }
void main() {
  vec2 e = vec2(0.0012, 0.0);
  float c = folds(uv);
  vec2 slope = vec2(folds(uv + e.xy), folds(uv + e.yx)) - c;
  o = vec4(0.5 - slope * 1.6, c, n(uv, 9.0) * 0.6 + n(uv, 23.0) * 0.4);
}`;

/* Everything that letters, slot and slab need to know about the machine and its light. */
const light = `
uniform sampler2D near1, near2, near3, noise, folds;
uniform vec4 frame, steel;  // steel: half width of the slot, front plane, underside of the slab, its slope
uniform vec3 toLight, eye;
uniform float span;         // how far the lamp has to reach
uniform vec3 ground, slab, white;
uniform float shade, back;
vec2 onMap(vec2 p) { return (p - frame.xy) / frame.zw; }
vec3 shoulder(vec3 c) { return mix(c, 0.8 + 0.2 * (1.0 - exp(-(c - 0.8) / 0.2)), step(0.8, c)); }
/* The lamp hangs close: the far corner of the machine gets half of what the near one gets. */
float near(vec3 p) { vec2 d = (p.xy - vec2(toLight.x * 1.4, 0.75) * span) / span; return 0.52 + 0.62 * exp(-dot(d, d) * 0.62); }
float under(float x) { return steel.z + steel.w * x; }
/* How much of the big lamp reaches a place inside the slot, past the edges of the slab and the walls. */
float opening(vec3 p) {
  float s = max(steel.y - p.z, 0.0) / toLight.z;
  vec2 at = p.xy + toLight.xy * s;
  float w = 0.02 + 0.42 * s;
  float a = smoothstep(-w, w, under(at.x) - at.y) * smoothstep(-w, w, at.x + steel.x) * smoothstep(-w, w, steel.x - at.x);
  return mix(1.0, a, shade);
}
/* Red paint lights what is close to it: the share of the view a place has of the underside. */
float reddened(vec3 p, vec3 n) {
  float h = max(under(p.x) - p.y, 0.0);
  // Not where they touch: no light gets in between.
  return max(0.38 + 0.62 * n.y, 0.0) * (0.62 * exp(-h / 0.085) + 0.17 * exp(-h / 0.42)) * (1.0 - 0.7 * exp(-h / 0.014));
}
`;

const view = `
uniform vec3 camR, camU, camF;
uniform vec3 lens;         // focal / aspect, focal, size of a pixel at the front plane
vec4 project(vec3 p) {
  vec3 q = p - eye;
  float w = dot(q, camF);
  return vec4(vec2(dot(q, camR) * lens.x, dot(q, camU) * lens.y), (w - 1.0) / 60.0 * 2.0 * w - w, w);
}`;

/** The slot: one block of stone-grey metal with a channel cut into it, seen straight on. */
const pressSlotFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
${light}
uniform vec3 camR, camU, camF, lens;
uniform float solid;
void main() {
  vec2 q = (uv * 2.0 - 1.0) / lens.xy;
  vec3 rd = camF + camR * q.x + camU * q.y;
  vec3 a = eye + rd * ((steel.y - eye.z) / rd.z);      // where the ray meets the front plane
  float tooth = texture(noise, a.xy * 0.5).w - 0.5;
  vec3 face = ground * (near(a) * 0.98 + tooth * 0.05);

  // Hairline of light along the edges of the cut, where the tool left a tiny chamfer.
  float px = lens.z;
  vec2 e = vec2(steel.x - abs(a.x), a.y);
  float within = min(e.x, e.y);
  float mouth = clamp(within / px + 0.5, 0.0, 1.0);
  face *= 1.0 + 0.22 * smoothstep(0.012, 0.004, -within) * (e.y < e.x ? 1.0 : a.x > 0.0 ? 1.0 : -0.9);

  // Into the channel: floor, walls, the slab's underside or the back, whichever comes first.
  vec3 r = rd / -rd.z;
  float depth = steel.y + back;
  float tf = r.y < 0.0 ? a.y / -r.y : 1e3;
  float tx = r.x > 0.0 ? (steel.x - a.x) / r.x : r.x < 0.0 ? (steel.x + a.x) / -r.x : 1e3;
  float rise = r.y - steel.w * r.x;
  float ts = rise > 0.0 ? (under(a.x) - a.y) / rise : 1e3;
  float t = max(min(min(tf, tx), min(ts, depth)), 0.0);
  tf = min(tf, 3.0 * depth); tx = min(tx, 3.0 * depth); ts = min(ts, 3.0 * depth);
  // Where two of them meet, the pixel is shared: a hard choice would leave stairs.
  vec4 lead = vec4(min(min(tx, ts), depth) - tf, min(min(tf, ts), depth) - tx, min(min(tf, tx), depth) - ts, min(min(tf, tx), ts) - depth);
  vec4 part = clamp(0.5 + lead / max(fwidth(lead), vec4(1e-5)), 0.0, 1.0);
  part /= dot(part, vec4(1.0)) + 1e-5;
  vec3 p = a + r * t, n = vec3(r.x > 0.0 ? -part.y : part.y, part.x - part.z, part.w), base = mix(ground, slab, part.z);
  float grit = texture(noise, (abs(n.y) > 0.5 ? p.xz : abs(n.x) > 0.5 ? p.zy : p.xy) * 0.5).w - 0.5;
  // Letters stand in the way of nearly everything.
  vec4 m1 = texture(near1, onMap(p.xy + n.xy * 0.05)), m2 = texture(near2, onMap(p.xy + n.xy * 0.08)), m3 = texture(near3, onMap(p.xy + toLight.xy * 0.25));
  float deep = smoothstep(steel.y, -back, p.z);
  float hid = clamp(m1.a * 0.55 + m2.a * 0.6 + m3.a * 0.25, 0.0, 1.0) * mix(0.55, 1.0, deep);
  float key = near(p) * opening(p) * clamp(dot(n, toLight) * 0.86 + 0.14, 0.0, 1.0) * (1.0 - hid * 0.94 * shade);
  float corner = 1.0 - 0.55 * exp(-(steel.x - abs(p.x)) / 0.10) * step(abs(n.x), 0.5);
  corner *= 1.0 - 0.5 * exp(-p.y / 0.09) * step(abs(n.y), 0.5);
  float room = mix(1.0, 0.13, smoothstep(0.0, 0.9, deep)) * (1.0 - hid * 0.8) * corner;
  // Where they stand, no light gets in at all.
  float foot = n.y > 0.5 ? m1.a * exp(-max(p.z - 0.01, 0.0) / 0.028) * shade : 0.0;
  key *= 1.0 - 0.9 * foot;
  room *= 1.0 - 0.8 * foot;
  vec3 c = base * (key * 1.02 + room * 0.26 + grit * 0.05 * (key + room));
  if (n.y > -0.5) c += slab * ground * reddened(p, n) * 0.42 * (1.0 - hid * 0.7);
  // The underside gets back what the white letters throw up at it.
  else c += slab * (m2.a * 0.30 + 0.10) * smoothstep(-back, steel.y, p.z);

  if (a.y > under(a.x) + px && steel.x - abs(a.x) < 0.02) c = base * 0.02;             // the play between slab and wall
  if (solid > 0.5) { o = vec4(shoulder(mix(face, c, mouth)), 1.0); return; }
  float dark = clamp((hid * 0.5 + (1.0 - opening(p)) * 0.4) * mouth * step(a.y, under(a.x)), 0.0, 0.7);
  o = vec4(0.0, 0.0, 0.0, dark);
}`;

/** The slab's front face, laid over everything: a steel plate, painted, its working edge ground bare. Its speed is a straight line, so its blur is exact. */
const pressSlabFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
${light}
uniform vec3 camR, camU, camF, lens;
uniform float travel;      // how far it moves while the shutter is open
uniform float band;        // 1 where the working edge is in view, 0 on the plain sheet above it
void main() {
  vec2 q = (uv * 2.0 - 1.0) / lens.xy;
  vec3 rd = camF + camR * q.x + camU * q.y;
  vec3 a = eye + rd * ((steel.y - eye.z) / rd.z);
  float h = a.y - under(a.x), w = max(lens.z, travel);
  float cover = clamp(h / w + 0.5, 0.0, 1.0) * clamp((steel.x - 0.006 - abs(a.x)) / lens.z + 0.5, 0.0, 1.0);
  float fine = clamp(1.0 - travel / 0.03, 0.0, 1.0); // what the shutter leaves of the small things
  float worn = texture(folds, vec2(a.x, h) * 0.45 + 0.17).w - 0.5;

  // Enamel, not varnish: the lamp is one slow slope across it.
  float lit = near(vec3(a.xy, steel.y));
  vec2 d = vec2(uv.x - 0.5 - toLight.x * 0.6, (uv.y - 1.05) * 0.8);
  vec3 paint = slab * (0.50 + 0.37 * lit + 0.06 * exp(-dot(d, d) * 2.6) + 0.045 * worn * fine);
  // It stands on something bright: a little of that comes back up the face.
  paint += slab * 0.10 * exp(-max(h, 0.0) / 0.12);

  vec3 c = paint;
  if (band > 0.5) {
    // The working edge: bare metal, ground along its length, with a chamfer below that looks into the dark.
    float edge = 0.034, chip = smoothstep(0.68, 0.80, texture(noise, vec2(a.x, h) * 0.4 + 0.3).w) * 0.012;
    float soft = w * 0.75;
    float bare = 1.0 - smoothstep(-soft, soft, h - edge - chip * fine);
    float grain = texture(noise, vec2(a.x * 0.06, h * 1.9)).w - 0.5;
    float reach = (a.x / span - toLight.x * 0.9) * 1.1, glide = exp(-reach * reach);
    vec3 metal = vec3(0.30 + 0.42 * glide) * lit * (1.0 + 0.9 * grain * fine);
    metal = mix(metal, vec3(0.10, 0.098, 0.095) + slab * 0.02 + white * 0.05, 1.0 - smoothstep(0.009 - soft, 0.009 + soft, h));
    metal += vec3(0.34) * glide * smoothstep(soft + 0.0022, 0.0, abs(h - 0.0105));
    c = mix(paint, metal, bare);
    // Paint has a thickness: a lit lip above the line, a shadow under it.
    float lip = h - edge, whole = fine * (1.0 - smoothstep(0.0, 0.002, chip));
    c += (slab * 0.30 + 0.03) * smoothstep(soft + 0.003, 0.0, abs(lip - 0.0035)) * whole;
    c *= 1.0 - 0.45 * smoothstep(soft + 0.0025, 0.0, abs(lip + 0.002)) * whole;
  }
  c *= 1.0 - 0.35 * smoothstep(0.05, 0.0, steel.x - abs(a.x));
  o = vec4(shoulder(c), 1.0) * cover;
}`;

const pressVert = `#version 300 es
precision highp float;${skin}
uniform vec3 eye;
${view}
/* centroid: at a silhouette the values must come from inside the letter, or its rim breaks up into dots. */
centroid out vec3 at;
centroid out vec2 tex;
centroid out vec4 grad;
centroid out vec4 press;   // scale of the face, dome, how hard this place is squeezed along its own width and height
void main() {
  vec4 f; vec2 s;
  at = foam(f, s);
  // Inverse transpose of the deformation carries gradients from the rest shape to the present.
  float d = max(f.x * f.w - f.y * f.z, 0.2);
  grad = vec4(f.w, -f.z, -f.y, f.x) / d;
  press = vec4(s, clamp(1.0 - vec2(length(f.xz), length(f.yw)), 0.0, 0.7));
  tex = pixel;
  gl_Position = project(at);
}`;

const pressFrag = `#version 300 es
precision highp float;
centroid in vec3 at; centroid in vec2 tex; centroid in vec4 grad; centroid in vec4 press;
out vec4 o;
${light}
uniform sampler2D tiles;
uniform vec3 tilesSize;    // width, height, em per pixel
uniform float grain, gloss;
void main() {
  vec2 uv = tex / tilesSize.xy;
  vec4 e = texture(tiles, uv), dome = texture(tiles, uv + vec2(0.0, 0.5));
  // height² = edge + dome: written this way the normal stays finite right up to the outline.
  float high = max(e.x + press.y * dome.x, 0.0);
  vec2 g = e.yz + press.y * dome.yz;
  g = vec2(dot(grad.xy, g), dot(grad.zw, g));
  float wall = smoothstep(0.0, -0.03, at.z);
  vec3 n = normalize(vec3(-0.5 * press.x * g, (sqrt(high) + 1e-4) * (1.0 - wall)) + vec3(0.0, 1e-5, 0.0));

  /* the cut face. It is printed on the letter, so a squeeze flattens the pores by itself; on top of that they shut from the rim inwards. */
  vec2 st = (at.z < -0.0005 ? vec2(tex.x + tex.y, at.z / tilesSize.z) : tex) * tilesSize.z;
  vec4 cut = texture(noise, st), fold = texture(folds, st);
  float load = press.w + 0.5 * press.z, shut = smoothstep(0.05, 0.42, load);
  float pore = smoothstep(0.04 + 0.08 * shut, 0.85 - 0.25 * shut, cut.z) * grain;
  // Cells buckle along lines across the load: pinched in, with a small bulge on either side.
  float ply = smoothstep(0.06, 0.42, load + (fold.w - 0.5) * 0.4) * (1.0 - 0.6 * wall) * min(grain * 1.8, 1.0);
  float pinch = smoothstep(0.75 - 0.6 * ply, 1.05 - 0.2 * ply, fold.z) * ply;
  vec2 rough = (cut.xy - 0.5) * grain * 2.2 + (fold.xy - 0.5) * ply * 2.4;
  n = normalize(vec3(n.xy + rough, n.z));
  vec3 v = normalize(eye - at);

  float up = max(at.z, 0.0);
  /* neighbours: is there foam higher than this point, close by, further off, towards the lamp? The maps hold height and coverage. */
  vec4 a = texture(near1, onMap(at.xy + n.xy * 0.045)), b = texture(near2, onMap(at.xy + n.xy * 0.10)), c3 = texture(near3, onMap(at.xy + toLight.xy * 0.22));
  float sunk = smoothstep(0.0, -0.20, at.z);
  // A crease is where the ground falls away between two high places.
  float crease = smoothstep(-0.004, 0.040, a.x - up);
  float cleft = smoothstep(-0.02, 0.085, b.x - up);
  float occ = 1.0 - (0.72 * crease + 0.30 * cleft) * shade;
  occ *= 1.0 - (0.25 * wall + 0.45 * sunk) * shade;
  float thrown = smoothstep(0.0, 0.10, texture(near1, onMap(at.xy + toLight.xy * 0.07)).x - up - 0.03) * 0.5 + smoothstep(0.0, 0.12, c3.x - up - 0.05) * 0.3;

  /* the lamp: large, close, up and to the left. Light walks around inside foam before it comes out again: shadows are never hard, and never quite black. */
  float ndl = dot(n, toLight);
  float lam = clamp((ndl + 0.36) / 1.36, 0.0, 1.0);
  lam = lam * lam * 0.30 + lam * 0.70;
  float lit = near(at) * opening(vec3(at.xy, up));
  float key = lit * (1.0 - thrown * shade) * mix(1.0, occ, 0.8);
  float fill = (0.55 + 0.45 * n.z) * (0.72 + 0.28 * n.y) * occ;
  float beneath = 0.55 + 0.45 * smoothstep(0.0, 0.5, under(at.x) - at.y);
  vec3 c = white * (lam * key * 1.19 + fill * beneath * 0.17);
  // What went in at the front comes out of the sides, close to the rim.
  c += white * vec3(1.0, 0.965, 0.93) * 0.15 * lit * (1.0 - n.z) * exp(min(at.z, 0.0) / 0.085);
  // Trapped between white walls light bounces on: creases go soft, not black.
  c += white * white * white * (1.0 - occ) * 0.055;

  /* the slab's red, and the floor's grey, on what faces them */
  c += slab * white * reddened(vec3(at.xy, up), n) * 0.85 * mix(1.0, occ, 0.7);
  c += ground * white * 0.10 * clamp(-n.y, 0.0, 1.0) * exp(-at.y / 0.35) * occ;

  /* only dense, unfoamed rubber has a highlight, and a dull one */
  if (gloss > 0.0) {
    float nh = clamp(dot(n, normalize(v + toLight)), 0.0, 1.0);
    c += vec3(1.0) * gloss * key * (0.10 * pow(nh, 14.0) + 0.05 * pow(nh, 46.0));
  }
  // Light that falls into a hole in white foam comes back greyer, not black; the wall towards the lamp is the dark one.
  pore = clamp(pore * (1.0 - 9.0 * dot(cut.xy - 0.5, toLight.xy)), 0.0, 1.0);
  vec3 deep = white * mix(0.28, 0.20, shut);
  c *= mix(vec3(1.0), deep, pore);
  c *= mix(vec3(1.0), white * 0.44, pinch);
  o = vec4(shoulder(c), 1.0);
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

/* ================================================================================ core/contour */

/** A closed outline as [x0, y0, x1, y1, …] in bitmap pixels. `hole` is true for counters. */
interface Outline {
  points: number[];
  hole: boolean;
  area: number;
}

/**
 * Trace a coverage bitmap into sub-pixel outlines (marching squares at 50%).
 * This is how pieces get real vector shapes out of any font the browser can draw, no font parser needed.
 */
function trace(r: Pick<Raster, 'data' | 'width' | 'height'>, tolerance = 0.25): Outline[] {
  const { data, width: w, height: h } = r;
  const v = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : data[y * w + x]);
  const iso = 127.5;
  const cut = (a: number, b: number) => (iso - a) / (b - a);
  // Each cell edge that crosses the iso level gets an id; segments link edge to edge, ink on the right.
  const next = new Map<number, number>();
  const pos = new Map<number, [number, number]>();
  const W = w + 2;
  const H = (x: number, y: number) => ((y + 1) * W + x + 1) * 2; // horizontal edge from (x,y) to (x+1,y)
  const V = (x: number, y: number) => ((y + 1) * W + x + 1) * 2 + 1; // vertical edge from (x,y) to (x,y+1)
  for (let y = -1; y < h; y++) {
    for (let x = -1; x < w; x++) {
      const a = v(x, y), b = v(x + 1, y), c = v(x + 1, y + 1), d = v(x, y + 1);
      const code = (a > iso ? 8 : 0) | (b > iso ? 4 : 0) | (c > iso ? 2 : 0) | (d > iso ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const T = () => { const e = H(x, y); pos.set(e, [x + cut(a, b), y]); return e; };
      const B = () => { const e = H(x, y + 1); pos.set(e, [x + cut(d, c), y + 1]); return e; };
      const L = () => { const e = V(x, y); pos.set(e, [x, y + cut(a, d)]); return e; };
      const R = () => { const e = V(x + 1, y); pos.set(e, [x + 1, y + cut(b, c)]); return e; };
      const link = (p: number, q: number) => next.set(p, q);
      switch (code) {
        case 1: link(L(), B()); break;
        case 2: link(B(), R()); break;
        case 3: link(L(), R()); break;
        case 4: link(R(), T()); break;
        case 6: link(B(), T()); break;
        case 7: link(L(), T()); break;
        case 8: link(T(), L()); break;
        case 9: link(T(), B()); break;
        case 11: link(T(), R()); break;
        case 12: link(R(), L()); break;
        case 13: link(R(), B()); break;
        case 14: link(B(), L()); break;
        case 5: if ((a + b + c + d) / 4 > iso) { link(L(), T()); link(R(), B()); } else { link(L(), B()); link(R(), T()); } break;
        case 10: if ((a + b + c + d) / 4 > iso) { link(T(), R()); link(B(), L()); } else { link(T(), L()); link(B(), R()); } break;
      }
    }
  }
  const out: Outline[] = [];
  while (next.size) {
    const first = next.keys().next().value as number;
    let e = first;
    const pts: number[] = [];
    while (next.has(e)) {
      const [x, y] = pos.get(e)!;
      pts.push(x + 0.5, y + 0.5); // pixel centres to bitmap coordinates
      const to = next.get(e)!;
      next.delete(e);
      e = to;
    }
    const points = tolerance > 0 ? simplify(pts, tolerance) : pts;
    const area = signedArea(points);
    if (points.length >= 6 && Math.abs(area) > 0.5) out.push({ points, area: Math.abs(area), hole: area < 0 });
  }
  return out;
}

/** Shoelace area; positive when the outline runs clockwise on screen (y down). */
function signedArea(p: readonly number[]): number {
  let s = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) s += p[j] * p[i + 1] - p[i] * p[j + 1];
  return s / 2;
}

/** Douglas–Peucker on a closed outline. */
function simplify(p: number[], tol: number): number[] {
  const n = p.length / 2;
  if (n < 4) return p;
  // Split at the two points farthest apart from point 0, so the ring has stable anchors.
  let far = 0;
  let best = -1;
  for (let i = 1; i < n; i++) {
    const d = (p[i * 2] - p[0]) ** 2 + (p[i * 2 + 1] - p[1]) ** 2;
    if (d > best) { best = d; far = i; }
  }
  const keep = new Uint8Array(n + 1);
  keep[0] = keep[far] = keep[n] = 1;
  const X = (i: number) => p[(i % n) * 2];
  const Y = (i: number) => p[(i % n) * 2 + 1];
  const stack = [0, far, far, n];
  while (stack.length) {
    const b = stack.pop()!;
    const a = stack.pop()!;
    const dx = X(b) - X(a);
    const dy = Y(b) - Y(a);
    const len = Math.hypot(dx, dy) || 1e-9;
    let worst = tol;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((X(i) - X(a)) * dy - (Y(i) - Y(a)) * dx) / len;
      if (d > worst) { worst = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; stack.push(a, at, at, b); }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(p[i * 2], p[i * 2 + 1]);
  return out;
}

/* =========================================================================== pieces/press/body */

/**
 * One glyph cast in foam. Everything here is measured in em, y up, origin at the middle of
 * the ink's underside, and never changes afterwards: the simulation only moves the nodes.
 */
interface PressBody {
  /** Ink box, and how much of it is ink. */
  width: number;
  height: number;
  area: number;
  /** Ink bottom above the baseline (negative for descenders). */
  rise: number;
  /** Lattice nodes, x y pairs, with their masses. */
  nodes: Float64Array;
  mass: Float64Array;
  /** Lattice cells, four corners counter-clockwise, all of one size, and how firm each one is (0..1). */
  cells: Uint16Array;
  cellWidth: number;
  cellHeight: number;
  firm: Float64Array;
  /** Outline seen from the sides and from above and below, one sample every PRESS_BIN em. Empty = ±1e3. */
  left: Float32Array;
  right: Float32Array;
  top: Float32Array;
  under: Float32Array;
  /** Distance between two skin points. */
  skinStep: number;
  /** The skin: points on the outline, each hung between four nodes, with its neighbours along the outline (ink on the left). */
  skinNode: Uint16Array;
  skinWeight: Float64Array;
  skinBefore: Uint16Array;
  skinAfter: Uint16Array;
  /** One row per skin point: which others it can ever run into, so that a counter can close and an edge can fold. */
  facing: Uint8Array;
  /** Surface: x, y, edge, dome per vertex (heights squared; edge -1 = the far end of the side wall); atlas pixel; up to eight nodes and weights. */
  surface: Float32Array;
  pixel: Float32Array;
  node8: Float32Array;
  weight8: Float32Array;
  index: Uint32Array;
  /** How many of those belong to the front; the side wall comes after them. */
  face: number;
  /** Two maps on top of each other: the rolled edge, then the dome. Each is height squared, its gradient x and y, distance to the edge. */
  tile: Float32Array;
  tileWidth: number;
  tileHeight: number;
}

const PRESS_BIN = 0.02;
/** Radius of the rolled edge, em. */
const PRESS_ROLL = 0.034;

/** Solve ∇²u = -2 inside the ink, u = 0 on its outline. √u is then a round, crease-free puff. */
function swellField(sd: Float32Array, w: number, h: number): Float32Array {
  const u = new Float32Array(w * h);
  const inside = new Int32Array(w * h);
  let n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (sd[y * w + x] < 0) inside[n++] = y * w + x;
  const step = [1, -1, w, -w];
  const diag = new Float32Array(n);
  let deep = 0;
  for (let k = 0; k < n; k++) {
    const i = inside[k];
    let d = 4;
    // The outline runs between pixels. Where a neighbour is outside, extrapolate to the exact crossing.
    for (const s of step) if (sd[i + s] >= 0) { const p = Math.max(0.12, sd[i] / (sd[i] - sd[i + s])); d += (1 - p) / p; }
    diag[k] = 1 / d;
    deep = Math.max(deep, -sd[i]);
    u[i] = sd[i] * sd[i];
  }
  const omega = 2 / (1 + Math.PI / Math.max(8, deep * 2.6));
  const rounds = Math.min(160, 14 + deep * 2);
  for (let r = 0; r < rounds; r++) {
    for (let k = 0; k < n; k++) {
      const i = inside[k];
      u[i] += omega * ((u[i + 1] + u[i - 1] + u[i + w] + u[i - w] + 2) * diag[k] - u[i]); // u is still 0 outside
    }
  }
  // Carry the slope two pixels past the outline, so filtering never sees a cliff.
  for (let ring = 0; ring < 3; ring++) {
    const add: [number, number][] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (sd[i] < 0 || sd[i] > 4 || u[i] !== 0) continue;
        let sum = 0;
        let count = 0;
        for (const s of step) {
          const j = i + s;
          if (u[j] === 0 || (sd[j] >= 0 && ring === 0)) continue;
          const steep = Math.min(Math.abs(u[j]) / Math.max(0.35, Math.abs(sd[j])), deep * 1.6);
          sum += -steep * sd[i];
          count++;
        }
        if (count) add.push([i, sum / count]);
      }
    }
    for (const [i, v] of add) u[i] = v;
  }
  return u;
}

function sampleField(f: Float32Array, w: number, h: number, x: number, y: number): number {
  const fx = Math.min(w - 1.001, Math.max(0, x));
  const fy = Math.min(h - 1.001, Math.max(0, y));
  const ix = fx | 0, iy = fy | 0, a = fx - ix, b = fy - iy, i = iy * w + ix;
  return (f[i] * (1 - a) + f[i + 1] * a) * (1 - b) + (f[i + w] * (1 - a) + f[i + w + 1] * a) * b;
}

/** Repeated 3x3 binomial blur. */
function soften(sd: Float32Array, w: number, h: number, passes: number): Float32Array {
  let from: Float32Array = sd;
  let to: Float32Array = new Float32Array(sd);
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 1; y < h - 1; y++) {
      for (let i = y * w + 1; i < y * w + w - 1; i++) {
        to[i] = (4 * from[i] + 2 * (from[i - 1] + from[i + 1] + from[i - w] + from[i + w]) + from[i - w - 1] + from[i - w + 1] + from[i + w - 1] + from[i + w + 1]) / 16;
      }
    }
    [from, to] = [to, from === sd ? new Float32Array(from) : from];
  }
  return from;
}

/** Fatten strokes by `grow` pixels, and keep every gap about `2 * keep` wide: narrower ones are opened a little. */
function plump(sd: Float32Array, w: number, h: number, grow: number, keep: number): Float32Array {
  // Middle lines of narrow gaps: outside, close to ink, and the distance stops rising there.
  const ridge = new Uint8ClampedArray(w * h);
  let any = false;
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      if (sd[i] <= -0.35 || sd[i] > grow + keep + 1) continue;
      const gx = (sd[i + 2] - sd[i - 2]) / 4, gy = (sd[i + w * 2] - sd[i - w * 2]) / 4;
      if (gx * gx + gy * gy < 0.17) { ridge[i] = 255; any = true; }
    }
  }
  const away = any ? distanceField({ data: ridge, width: w, height: h }) : null;
  const out = new Float32Array(sd.length);
  for (let i = 0; i < out.length; i++) {
    const a = sd[i] - grow;
    const b = away ? Math.min(keep - away[i] + 0.3, sd[i] + keep) : -1e9;
    // Smooth maximum, or the fattened outline would crease where the two meet.
    const k = keep, m = Math.max(0, 1 - Math.abs(a - b) / k);
    out[i] = Math.max(a, b) + m * m * k * 0.25;
  }
  return out;
}

/** `px`: pixels per em of the height maps. `cell`: lattice spacing in em. `skin`: spacing of the contact points in em. `fine`: surface grid step in pixels. */
function pressBody(ch: string, font: string, px: number, cell: number, skin: number, fine: number): PressBody | null {
  const pad = 9;
  const r = rasterize(ch, font, px, pad);
  const w = r.width;
  const h = r.height;
  // A blade never cuts a perfectly sharp corner.
  let sd = soften(distanceField(r), w, h, 4);
  // Thin typefaces are fattened, or they would buckle like string; heavy ones are left alone.
  const depths = sd.filter((v) => v < 0).sort();
  const heavy = depths.length ? -depths[(depths.length * 0.12) | 0] / px : 0;
  const grow = Math.min(0.03, 0.055 - heavy);
  if (grow > 0) sd = soften(plump(sd, w, h, grow * px, 0.02 * px), w, h, 3);
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (sd[y * w + x] < 0) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < x0) return null;
  // Pixel centre (x, y) sits at em position ((x + .5 - cx) / px, (base - y - .5) / px).
  const cx = (x0 + x1 + 1) / 2;
  const base = y1 + 1;
  const W = (x1 - x0 + 1) / px;
  const H = (y1 - y0 + 1) / px;
  const dist = (x: number, y: number) => sampleField(sd, w, h, x * px + cx - 0.5, base - y * px - 0.5) / px;

  /* ---- lattice ---- */
  const nx = Math.max(1, Math.round(W / cell));
  const ny = Math.max(1, Math.round(H / cell));
  const sx = W / nx;
  const sy = H / ny;
  const boxOf = (x: number, y: number) => Math.min(ny - 1, ((base - y - 0.5) / px / sy) | 0) * nx + Math.min(nx - 1, ((x + 0.5 - x0) / px / sx) | 0);
  // A lattice cell with ink on both sides of a counter becomes two cells, one for each side: an opening has to be open.
  interface Copy { i: number; j: number; ink: number; x: number; y: number; live: number }
  const copies: Copy[] = [];
  const label = new Int32Array(w * h).fill(-1);
  const flow = (from: number, to: number, own: boolean) => {
    const queue = [from];
    const home = boxOf(from % w, (from / w) | 0);
    label[from] = to;
    for (let q = 0; q < queue.length; q++) {
      const k = queue[q], x = k % w, y = (k / w) | 0;
      if (own) { const c = copies[to]; c.ink++; c.x += (x + 0.5 - cx) / px; c.y += (base - y - 0.5) / px; }
      for (const e of [k - 1, k + 1, k - w, k + w]) if (label[e] < 0 && sd[e] < 0 && (!own || boxOf(e % w, (e / w) | 0) === home)) { label[e] = to; queue.push(e); }
    }
    return queue.length;
  };
  let area = 0;
  let pieces = 0;
  for (let k = 0; k < sd.length; k++) if (sd[k] < 0 && label[k] < 0) { const n = flow(k, 1, false); area += n; if (n > 12) pieces++; }
  label.fill(-1);
  const full = sx * sy * px * px;
  if (pieces === 1) {
    for (let k = 0; k < sd.length; k++) {
      if (sd[k] >= 0 || label[k] >= 0) continue;
      const c = boxOf(k % w, (k / w) | 0);
      copies.push({ i: c % nx, j: (c / nx) | 0, ink: 0, x: 0, y: 0, live: 1 });
      flow(k, copies.length - 1, true);
    }
    for (const c of copies) { c.x /= c.ink; c.y /= c.ink; c.ink = Math.min(1, c.ink / full); }
  } else {
    const live = new Float64Array(nx * ny);
    const ink = new Float64Array(nx * ny);
    for (let k = 0; k < sd.length; k++) if (sd[k] < 0) { const c = boxOf(k % w, (k / w) | 0); ink[c]++; live[c] = 1; }
    // 心, 三, i: parts that do not touch are joined by cells you never see, or they would drift apart.
    for (;;) {
      const group = new Int32Array(live.length).fill(-1);
      const from = new Int32Array(live.length).fill(-1);
      const first = live.findIndex((v) => v > 0);
      let queue = [first];
      group[first] = 0;
      for (let q = 0; q < queue.length; q++) {
        const c = queue[q];
        for (const d of around(c, nx, ny)) if (group[d] < 0 && live[d]) { group[d] = 0; queue.push(d); }
      }
      if (live.every((v, i) => !v || group[i] === 0)) break;
      let hit = -1;
      for (let q = 0; q < queue.length && hit < 0; q++) {
        for (const d of around(queue[q], nx, ny)) {
          if (group[d] >= 0) continue;
          group[d] = 1;
          from[d] = queue[q];
          if (live[d]) { hit = d; break; }
          queue.push(d);
        }
      }
      for (let c = from[hit]; c >= 0 && !live[c]; c = from[c]) live[c] = 0.4;
    }
    const at = new Int32Array(nx * ny).fill(-1);
    for (let c = 0; c < live.length; c++) {
      if (!live[c]) continue;
      at[c] = copies.length;
      const i = c % nx, j = (c / nx) | 0;
      copies.push({ i, j, ink: Math.min(1, ink[c] / full), x: (i + 0.5) * sx - W / 2, y: (j + 0.5) * sy, live: live[c] });
    }
    for (let k = 0; k < sd.length; k++) if (sd[k] < 0) label[k] = at[boxOf(k % w, (k / w) | 0)];
  }
  // Corners become one node wherever ink runs across the edge between two cells.
  const root = Int32Array.from({ length: copies.length * 4 }, (_, i) => i);
  const find = (i: number) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  const join = (a: number, b: number) => { root[find(a)] = find(b); };
  const meet = (a: number, b: number) => {
    const p = copies[a], q = copies[b];
    if (p.i === q.i - 1) { join(a * 4 + 1, b * 4); join(a * 4 + 2, b * 4 + 3); }
    else if (p.i === q.i + 1) { join(a * 4, b * 4 + 1); join(a * 4 + 3, b * 4 + 2); }
    else if (p.j === q.j - 1) { join(a * 4 + 3, b * 4); join(a * 4 + 2, b * 4 + 1); }
    else { join(a * 4, b * 4 + 3); join(a * 4 + 1, b * 4 + 2); }
  };
  if (pieces === 1) {
    for (let k = 0; k < label.length - w; k++) for (const e of [k + 1, k + w]) if (label[k] >= 0 && label[e] >= 0 && label[k] !== label[e]) meet(label[k], label[e]);
  } else copies.forEach((p, a) => copies.forEach((q, b) => { if (a < b && Math.abs(p.i - q.i) + Math.abs(p.j - q.j) === 1) meet(a, b); }));
  const name = new Map<number, number>();
  const nodes: number[] = [];
  const mass: number[] = [];
  const cells: number[] = [];
  const firm: number[] = [];
  copies.forEach((c, k) => {
    for (let e = 0; e < 4; e++) {
      const r = find(k * 4 + e);
      let n = name.get(r);
      if (n === undefined) {
        name.set(r, (n = mass.length));
        nodes.push((c.i + (e === 1 || e === 2 ? 1 : 0)) * sx - W / 2, (c.j + (e > 1 ? 1 : 0)) * sy);
        mass.push(0);
      }
      mass[n] += 0.1 + 0.5 * c.ink;
      cells.push(n);
    }
    // A cell that holds little ink gives way first.
    firm.push(c.live * (0.35 + 0.65 * Math.min(1, c.ink * 1.3)));
  });
  /** The cell that owns the ink nearest to a point. */
  const ownerOf = (x: number, y: number) => {
    const X = Math.round(x * px + cx - 0.5), Y = Math.round(base - y * px - 0.5);
    for (let r = 0; r < 12; r++) {
      let best = 1e9, who = -1;
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r || X + i < 0 || Y + j < 0 || X + i >= w || Y + j >= h) continue;
        const k = label[(Y + j) * w + X + i];
        if (k >= 0 && i * i + j * j < best) { best = i * i + j * j; who = k; }
      }
      if (who >= 0) return who;
    }
    return 0;
  };

  /* ---- silhouettes, for even gaps and for standing on each other ---- */
  const left = new Float32Array(Math.ceil(H / PRESS_BIN)).fill(1e3);
  const right = new Float32Array(left.length).fill(-1e3);
  const under = new Float32Array(Math.ceil(W / PRESS_BIN)).fill(1e3);
  const top = new Float32Array(under.length).fill(-1e3);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (sd[y * w + x] >= 0) continue;
      const X = (x + 0.5 - cx) / px, Y = (base - y - 0.5) / px;
      const j = Math.min(left.length - 1, (Y / PRESS_BIN) | 0), i = Math.min(top.length - 1, ((X + W / 2) / PRESS_BIN) | 0);
      left[j] = Math.min(left[j], X);
      right[j] = Math.max(right[j], X);
      under[i] = Math.min(under[i], Y);
      top[i] = Math.max(top[i], Y);
    }
  }

  /* ---- the skin ---- */
  const cover = new Uint8ClampedArray(w * h);
  for (let i = 0; i < cover.length; i++) cover[i] = 127.5 - sd[i] * 90;
  const loops = trace({ data: cover, width: w, height: h }, 0.12).filter((l) => l.area > 12);
  /** Even steps along a closed outline, in em. */
  const walk = (loop: number[], step: number) => {
    const n = loop.length / 2;
    let long = 0;
    const run = [0];
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; long += Math.hypot(loop[j * 2] - loop[i * 2], loop[j * 2 + 1] - loop[i * 2 + 1]) / px; run.push(long); }
    const m = Math.max(6, Math.round(long / step));
    const out: [number, number][] = [];
    for (let k = 0, i = 0; k < m; k++) {
      const at = (k / m) * long;
      while (run[i + 1] < at) i++;
      const p = (at - run[i]) / Math.max(1e-9, run[i + 1] - run[i]), j = (i + 1) % n;
      out.push([(loop[i * 2] + (loop[j * 2] - loop[i * 2]) * p - cx) / px, (base - loop[i * 2 + 1] - (loop[j * 2 + 1] - loop[i * 2 + 1]) * p) / px]);
    }
    return out;
  };
  const skinNode: number[] = [];
  const skinWeight: number[] = [];
  const skinBefore: number[] = [];
  const skinAfter: number[] = [];
  const spots: number[][] = []; // x, y, normal
  for (const { points } of loops) {
    const ring = walk(points, skin);
    const first = spots.length, m = ring.length;
    // Ink on the left of the direction of travel, whichever way the tracer went.
    const [ax, ay] = ring[0], [bx, by] = ring[1];
    const tx = bx - ax, ty = by - ay, tl = Math.hypot(tx, ty) || 1;
    if (dist((ax + bx) / 2 - (ty / tl) * 0.012, (ay + by) / 2 + (tx / tl) * 0.012) > dist((ax + bx) / 2 + (ty / tl) * 0.012, (ay + by) / 2 - (tx / tl) * 0.012)) ring.reverse();
    ring.forEach(([x, y], k) => {
      const [px0, py0] = ring[(k + m - 1) % m], [px1, py1] = ring[(k + 1) % m];
      const l = Math.hypot(px1 - px0, py1 - py0) || 1;
      spots.push([x, y, (py1 - py0) / l, -(px1 - px0) / l]);
      skinBefore.push(first + ((k + m - 1) % m));
      skinAfter.push(first + ((k + 1) % m));
      const o = ownerOf(x - ((py1 - py0) / l) * 0.006, y + ((px1 - px0) / l) * 0.006), c = copies[o];
      const a = (x + W / 2) / sx - c.i, b = y / sy - c.j;
      skinNode.push(cells[o * 4], cells[o * 4 + 1], cells[o * 4 + 2], cells[o * 4 + 3]);
      skinWeight.push((1 - a) * (1 - b), a * (1 - b), a * b, (1 - a) * b);
    });
  }
  const S = spots.length;
  const facing = new Uint8Array(S * S);
  for (let i = 0; i < S; i++) {
    for (let j = i + 1; j < S; j++) {
      const [ax, ay, anx, any] = spots[i], [bx, by, bnx, bny] = spots[j];
      const dx = bx - ax, dy = by - ay;
      const far = Math.hypot(dx, dy);
      // Two sides of one stroke never meet, whatever happens; two ends of one edge do when it folds.
      if (far > skin * 2.5 && dx * anx + dy * any > -0.35 * far && dx * bnx + dy * bny < 0.35 * far) facing[i * S + j] = facing[j * S + i] = 1;
    }
  }

  /* ---- surface: a clipped grid, exact on the outline ---- */
  const u = swellField(sd, w, h);
  const roll = new Float32Array(w * h);
  for (let i = 0; i < roll.length; i++) { const d = Math.min(PRESS_ROLL * px, -sd[i]); roll[i] = 2 * PRESS_ROLL * px * d - (d > 0 ? d * d : 0); }
  const tile = new Float32Array(w * h * 8);
  [roll, u].forEach((f, layer) => {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x, o = (i + layer * w * h) * 4;
        const l = Math.max(0, x - 1), q = Math.min(w - 1, x + 1), t = Math.max(0, y - 1), b = Math.min(h - 1, y + 1);
        tile[o] = f[i] / px / px;
        tile[o + 1] = (f[y * w + q] - f[y * w + l]) / (q - l) / px;
        tile[o + 2] = -(f[b * w + x] - f[t * w + x]) / (b - t) / px;
        tile[o + 3] = sd[i] / px;
      }
    }
  });
  const surface: number[] = [];
  const pixel: number[] = [];
  const index: number[] = [];
  const made = new Map<number, number>();
  const step = fine / px;
  const gx = Math.ceil(W / step) + 2;
  const gy = Math.ceil(H / step) + 2;
  const ox = (-gx / 2) * step;
  const oy = -step * 0.5;
  const grid = new Float32Array((gx + 1) * (gy + 1));
  for (let j = 0; j <= gy; j++) for (let i = 0; i <= gx; i++) grid[j * (gx + 1) + i] = dist(ox + i * step, oy + j * step);
  const vertex = (key: number, x: number, y: number, edge: boolean) => {
    let v = made.get(key);
    if (v === undefined) {
      v = surface.length / 4;
      made.set(key, v);
      const X = x * px + cx, Y = base - y * px;
      surface.push(x, y, edge ? 0 : Math.max(0, sampleField(roll, w, h, X - 0.5, Y - 0.5)) / px / px, edge ? 0 : Math.max(0, sampleField(u, w, h, X - 0.5, Y - 0.5)) / px / px);
      pixel.push(X, Y);
    }
    return v;
  };
  // The edge rolls over steeply at the rim, so the surface gets extra rings there. Every grid cell is cut
  // into bands by distance to the outline; new vertices always sit on grid edges, shared by both sides.
  const rings = [0, -0.002, -0.009, -0.024];
  interface Spot { sd: number; v: number; side: number }
  const spotAt = (key: number, x: number, y: number, sdHere: number, side: number): Spot => ({ sd: sdHere, side, v: vertex(key, x, y, sdHere === 0) });
  const cross = (c: number[][], e: number, value: number[], level: number): Spot => {
    const [i, j] = c[e], [k, l] = c[(e + 1) % 4];
    const p = (level - value[e]) / (value[(e + 1) % 4] - value[e]);
    const key = (Math.min(j, l) * (gx + 1) + Math.min(i, k)) * 16 + (j === l ? 1 : 6) + rings.indexOf(level);
    return spotAt(key, ox + (i + (k - i) * p) * step, oy + (j + (l - j) * p) * step, level, e);
  };
  // The side wall hangs from the very same points as the front, or light would shine through the seam.
  const behind = (v: number) => {
    let q = backs.get(v);
    if (q === undefined) {
      q = surface.length / 4;
      backs.set(v, q);
      surface.push(surface[v * 4], surface[v * 4 + 1], -1, 0);
      pixel.push(pixel[v * 2], pixel[v * 2 + 1]);
    }
    return q;
  };
  const backs = new Map<number, number>();
  const wall: number[] = [];
  const side = (a: Spot, b: Spot) => { const c = behind(a.v), d = behind(b.v); wall.push(a.v, b.v, c, b.v, d, c); };
  const fan = (ring: Spot[]) => { for (let k = 2; k < ring.length; k++) index.push(ring[0].v, ring[k - 1].v, ring[k].v); };
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) {
      const o = j * (gx + 1) + i;
      if (grid[o] >= 0 && grid[o + 1] >= 0 && grid[o + gx + 1] >= 0 && grid[o + gx + 2] >= 0) continue;
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      const value = c.map(([a, b]) => grid[b * (gx + 1) + a]);
      const corner = (e: number) => spotAt((c[e][1] * (gx + 1) + c[e][0]) * 16, ox + c[e][0] * step, oy + c[e][1] * step, value[e], e);
      // Two opposite corners: cut into two separate tips, so thin gaps stay gaps.
      if (value[0] < 0 === value[2] < 0 && value[1] < 0 === value[3] < 0 && value[0] < 0 !== value[1] < 0) {
        for (let e = 0; e < 4; e++) {
          if (value[e] >= 0) continue;
          const a = cross(c, e, value, 0), b = cross(c, (e + 3) % 4, value, 0);
          fan([corner(e), a, b]);
          side(a, b);
        }
        continue;
      }
      let ring: Spot[] = [];
      for (let e = 0; e < 4; e++) {
        if (value[e] < 0) ring.push(corner(e));
        if (value[e] < 0 !== value[(e + 1) % 4] < 0) ring.push(cross(c, e, value, 0));
      }
      // Along the outline with the ink on the left, so that walls facing away can be left out.
      const cuts = ring.filter((q) => q.sd === 0), out = cuts.findIndex((q) => value[q.side] < 0);
      if (cuts.length === 2) side(cuts[out], cuts[1 - out]);
      for (let q = 1; q < rings.length && ring.length > 2; q++) {
        const level = rings[q];
        const outer: Spot[] = [];
        const inner: Spot[] = [];
        for (let k = 0; k < ring.length; k++) {
          const a = ring[k], b = ring[(k + 1) % ring.length];
          if (a.sd >= level) outer.push(a);
          if (a.sd <= level) inner.push(a);
          if ((a.sd - level) * (b.sd - level) < 0) { const x = cross(c, a.side, value, level); outer.push(x); inner.push(x); }
        }
        fan(outer);
        ring = inner;
      }
      fan(ring);
    }
  }

  /* ---- skinning: smooth weights, so shading never shows the lattice ---- */
  const count = surface.length / 4;
  const node8 = new Float32Array(count * 8);
  const weight8 = new Float32Array(count * 8);
  const reachable = 1.41; // never more than eight nodes
  // Every cell and the ones it shares a corner with. Across a counter there is nothing to share.
  const users: number[][] = mass.map(() => []);
  copies.forEach((_, c) => { for (let e = 0; e < 4; e++) users[cells[c * 4 + e]].push(c); });
  const ring = copies.map((_, c) => [...new Set([c, ...[0, 1, 2, 3].flatMap((e) => users[cells[c * 4 + e]])])]);
  for (let v = 0; v < count; v++) {
    const x = surface[v * 4], y = surface[v * 4 + 1];
    const X = (x + W / 2) / sx, Y = y / sy;
    const own = ownerOf(x, y);
    // Beyond the tip of an opening two nodes lie on the same spot: take the one from this side.
    const pick = new Map<number, [number, number]>();
    for (const c of ring[own]) {
      const far = c === own ? -1 : (copies[c].x - x) ** 2 + (copies[c].y - y) ** 2;
      for (let e = 0; e < 4; e++) {
        const i = copies[c].i + (e === 1 || e === 2 ? 1 : 0), j = copies[c].j + (e > 1 ? 1 : 0);
        const seen = pick.get(j * (nx + 1) + i);
        if (!seen || far < seen[1]) pick.set(j * (nx + 1) + i, [cells[c * 4 + e], far]);
      }
    }
    let n = 0;
    let sum = 0;
    for (const [spot, [k]] of pick) {
      const d = ((X - (spot % (nx + 1))) ** 2 + (Y - ((spot / (nx + 1)) | 0)) ** 2) / (reachable * reachable);
      if (d >= 1 || n > 7) continue;
      const q = (1 - d) ** 3 + 1e-9;
      node8[v * 8 + n] = k;
      weight8[v * 8 + n++] = q;
      sum += q;
    }
    for (let e = 0; e < n; e++) weight8[v * 8 + e] /= sum;
  }

  return {
    width: W, height: H, area: area / px / px, rise: (r.oy - base) / px,
    nodes: Float64Array.from(nodes), mass: Float64Array.from(mass),
    cells: Uint16Array.from(cells), cellWidth: sx, cellHeight: sy, firm: Float64Array.from(firm),
    left, right, top, under,
    skinStep: skin, skinNode: Uint16Array.from(skinNode), skinWeight: Float64Array.from(skinWeight), skinBefore: Uint16Array.from(skinBefore), skinAfter: Uint16Array.from(skinAfter), facing,
    surface: Float32Array.from(surface), pixel: Float32Array.from(pixel), node8, weight8, index: Uint32Array.from([...index, ...wall]), face: index.length,
    tile, tileWidth: w, tileHeight: h * 2,
  };
}

function around(c: number, nx: number, ny: number): number[] {
  const x = c % nx;
  const y = (c / nx) | 0;
  const out: number[] = [];
  if (x > 0) out.push(c - 1);
  if (x < nx - 1) out.push(c + 1);
  if (y > 0) out.push(c - nx);
  if (y < ny - 1) out.push(c + nx);
  return out;
}

/**
 * How far apart the middles of two neighbours have to be for their outlines to just touch, `a` on the left.
 * Shapes may lean into each other (A after V), but only a little: a word is read by its rhythm.
 */
function pressNest(a: PressBody, ka: number, b: PressBody, kb: number): number {
  let need = -1e3;
  const slack = 3; // bins above and below that count as the same height
  for (let i = 0; i < a.right.length; i++) {
    const j = Math.round((i * ka) / kb);
    for (let q = Math.max(0, j - slack); q <= Math.min(b.left.length - 1, j + slack); q++) need = Math.max(need, a.right[i] * ka - b.left[q] * kb);
  }
  return Math.max(need, (a.width * ka + b.width * kb) / 2 - 0.14);
}

/** Height at which `b` comes to stand on `a`, `dx` to the right of it. Below zero when it misses. */
function pressStand(a: PressBody, ka: number, b: PressBody, kb: number, dx: number): number {
  let high = -1e3;
  for (let i = 0; i < b.under.length; i++) {
    const x = (((i + 0.5) * PRESS_BIN - b.width / 2) * kb + dx) / ka;
    const j = Math.floor((x + a.width / 2) / PRESS_BIN);
    if (j >= 0 && j < a.top.length) high = Math.max(high, a.top[j] * ka - b.under[i] * kb);
  }
  return high;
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
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

/* ========================================================================== pieces/press/world */

/**
 * Foam letters in a slot, and the slab that comes down on them. Every lattice cell is pulled towards the
 * nearest rotation of its rest shape and towards its rest area; the outlines press flat against each other,
 * against the slab, the floor and the walls. Counters close because an outline also meets itself.
 *
 * Units: em and seconds. The slab is moved by the score or by a hand, never by the letters: that is the point.
 * Nothing here knows how large the canvas is. No ** anywhere: its last digit may change once the browser has
 * compiled the code, and a squeeze amplifies every last digit.
 */
const PRESS_DT = 1 / 240;
const PATCH = 40;
const GRAVITY = 16;
/** How far apart outlines may be to be considered neighbours, em. */
const NEAR = 0.13;
/** Deeper than this nobody can be behind an outline: it is another one, seen from the back. */
const DEEP = 0.08;
/** How far beside a letter a finger may land and still take it. */
const PRESS_CATCH = 0.1;

interface PressPlace {
  body: PressBody;
  size: number;
  /** Where the middle of its underside belongs. */
  x: number;
  y: number;
}
interface PressFeel { softness: number; bounce: number; seed: number }
/** What the score says at one moment. */
interface PressCue {
  /** -1 = the slab hovers, 0 = it touches the tallest letter, 1 = full stroke. */
  slab: number;
  /** Radians, positive = the right side is lower. */
  tilt: number;
  /** How firmly each letter is led back to its place. */
  guide: number;
}
/** The machine: half the width of the slot, and the heights the slab stops at. */
interface PressRoom { half: number; hover: number; top: number; low: number }

interface PressState {
  /** Set apart so a renderer can extrapolate inside a step. */
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  /** Underside of the slab at the middle of the slot, its speed, its slope. */
  slab: number;
  slabV: number;
  slope: number;
  /** Set once a hand has taken the slab: from then on the score no longer moves it. */
  taken: boolean;
  /** Seconds since the load was let go, 9 = long ago; and how much there was. */
  since: number;
  load: number;
  /** Per letter: seconds since a finger let go, 9 = never touched; and whether it is passing in front of the others. */
  free: Float64Array;
  ghost: Uint8Array;
  /** Finger: down, what it holds (-1 nothing, -2 the slab), position, grip offset, then the nodes it holds. */
  down: boolean;
  grip: number;
  fx: number;
  fy: number;
  offset: number;
  held: number;
  patch: Int32Array;
  patchW: Float64Array;
  patchX: Float64Array;
  patchY: Float64Array;
  step: number;
}

interface PressWorld {
  nodes: number;
  /** First node of every body, plus the end. */
  from: Int32Array;
  restX: Float64Array;
  restY: Float64Array;
  /** Distance from a point to the nearest letter. */
  reach(s: PressState, x: number, y: number): number;
  init(): PressState;
  clone(s: PressState): PressState;
  advance(s: PressState, t: number, input: InputTrack): void;
}

function pressWorld(
  places: readonly PressPlace[],
  feel: PressFeel,
  room: PressRoom,
  cue: (t: number) => PressCue,
  pick: (x: number, y: number, t: number) => [number, number],
): PressWorld {
  const dt = PRESS_DT;
  const B = places.length;
  const from = new Int32Array(B + 1);
  const skinFrom = new Int32Array(B + 1);
  const cellFrom = new Int32Array(B + 1);
  places.forEach(({ body }, b) => {
    from[b + 1] = from[b] + body.mass.length;
    skinFrom[b + 1] = skinFrom[b] + body.skinBefore.length;
    cellFrom[b + 1] = cellFrom[b] + body.firm.length;
  });
  const N = from[B];
  const D = skinFrom[B];
  const C = cellFrom[B];
  const mass = new Float64Array(N);
  const restX = new Float64Array(N);
  const restY = new Float64Array(N);
  const goalX = new Float64Array(N); // where every node is when the word can be read
  const goalY = new Float64Array(N);
  const heft = new Float64Array(B);
  const cell = new Int32Array(C * 4);
  const cellK = new Float64Array(C);
  const cellB = new Int32Array(C);
  const halfX = new Float64Array(B);
  const halfY = new Float64Array(B);
  const dn = new Int32Array(D * 4);
  const dw = new Float64Array(D * 4);
  const di = new Float64Array(D); // how easily the point moves: Σ w² / m
  const owner = new Int32Array(D);
  const beside = new Float64Array(D); // half the reach of a skin point along the outline
  const before = new Int32Array(D);
  const after = new Int32Array(D);
  // Share of the strain taken back per sweep. No two castings are quite the same, so they do not fail together.
  const elastic = 0.36 * Math.exp(-2.12 * feel.softness);
  places.forEach(({ body, size, x, y }, b) => {
    const o = from[b];
    for (let i = 0; i < body.mass.length; i++) {
      const n = o + i;
      mass[n] = body.mass[i];
      heft[b] += mass[n];
      restX[n] = body.nodes[i * 2] * size;
      restY[n] = body.nodes[i * 2 + 1] * size;
      goalX[n] = x + restX[n];
      goalY[n] = y + restY[n];
    }
    halfX[b] = (body.cellWidth * size) / 2;
    halfY[b] = (body.cellHeight * size) / 2;
    const batch = 0.6 + 0.8 * hash(b, feel.seed, 11);
    for (let i = 0; i < body.firm.length; i++) {
      const k = cellFrom[b] + i;
      for (let e = 0; e < 4; e++) cell[k * 4 + e] = o + body.cells[i * 4 + e];
      cellK[k] = Math.min(0.9, elastic * body.firm[i] * batch * (0.85 + 0.3 * hash(k, feel.seed, 12)));
      cellB[k] = b;
    }
    const first = skinFrom[b];
    for (let i = 0; i < body.skinBefore.length; i++) {
      const k = first + i;
      owner[k] = b;
      beside[k] = body.skinStep * size;
      before[k] = first + body.skinBefore[i];
      after[k] = first + body.skinAfter[i];
      for (let e = 0; e < 4; e++) {
        const w = body.skinWeight[i * 4 + e];
        dn[k * 4 + e] = o + body.skinNode[i * 4 + e];
        dw[k * 4 + e] = w;
        di[k] += (w * w) / mass[dn[k * 4 + e]];
      }
    }
  });
  const exact = new Float64Array(B); // how firmly every point is put where the type designer had it
  const tall = new Float64Array(B); // how much taller than its rest shape a letter wants to be: the ring after the release
  const friction = 3 + 24 * (1 - feel.bounce) * Math.sqrt(1 - feel.bounce);
  const px = new Float64Array(N);
  const py = new Float64Array(N);
  const X = new Float64Array(D);
  const Y = new Float64Array(D);
  const X0 = new Float64Array(D); // where the skin was when the step began, for friction
  const Y0 = new Float64Array(D);
  const nX = new Float64Array(D);
  const nY = new Float64Array(D);
  const cosB = new Float64Array(B).fill(1);
  const sinB = new Float64Array(B);
  const pairA = new Int32Array(D * 2);
  const pairB = new Int32Array(D * 2);
  let pairs = 0;
  let pairsAt = -1; // step they were found at

  /** Where a skin point is right now. Points share nodes, so moving one moves others: always look again. */
  const locate = (d: number) => {
    const e = d * 4;
    X[d] = px[dn[e]] * dw[e] + px[dn[e + 1]] * dw[e + 1] + px[dn[e + 2]] * dw[e + 2] + px[dn[e + 3]] * dw[e + 3];
    Y[d] = py[dn[e]] * dw[e] + py[dn[e + 1]] * dw[e + 1] + py[dn[e + 2]] * dw[e + 2] + py[dn[e + 3]] * dw[e + 3];
  };
  const shift = (d: number, dx: number, dy: number) => {
    const o = d * 4;
    const k = 1 / di[d];
    for (let e = 0; e < 4; e++) {
      const n = dn[o + e];
      const s = (dw[o + e] / mass[n]) * k;
      px[n] += dx * s;
      py[n] += dy * s;
    }
    X[d] += dx;
    Y[d] += dy;
  };

  function init(): PressState {
    return {
      x: goalX.slice(), y: goalY.slice(), vx: new Float64Array(N), vy: new Float64Array(N),
      slab: room.hover, slabV: 0, slope: 0, taken: false, since: 9, load: 0,
      free: new Float64Array(B).fill(9), ghost: new Uint8Array(B),
      down: false, grip: -1, fx: 0, fy: 0, offset: 0, held: 0,
      patch: new Int32Array(PATCH), patchW: new Float64Array(PATCH), patchX: new Float64Array(PATCH), patchY: new Float64Array(PATCH), step: 0,
    };
  }
  const clone = (s: PressState): PressState => {
    const c = { ...s } as unknown as Record<string, unknown>;
    for (const k in c) { const v = c[k]; if (ArrayBuffer.isView(v)) c[k] = (v as Float64Array).slice(); }
    return c as unknown as PressState;
  };

  /** Distance from a point to one letter: to its skin, or nothing when it is on the ink. */
  const distance = (s: PressState, b: number, x: number, y: number) => {
    let best = 1e3;
    for (let k = cellFrom[b]; k < cellFrom[b + 1]; k++) {
      const a = cell[k * 4], c = cell[k * 4 + 2];
      best = Math.min(best, Math.hypot((s.x[a] + s.x[c]) / 2 - x, (s.y[a] + s.y[c]) / 2 - y) - Math.max(halfX[b], halfY[b]) * 1.2);
    }
    return Math.max(0, best);
  };

  /** Take hold of the foam nearest to the finger. */
  function grab(s: PressState) {
    let best = PRESS_CATCH, who = -1;
    for (let b = 0; b < B; b++) { const q = distance(s, b, s.fx, s.fy); if (q < best) { best = q; who = b; } }
    s.grip = who;
    s.held = 0;
    if (who < 0) return;
    const near: [number, number][] = [];
    for (let n = from[who]; n < from[who + 1]; n++) near.push([Math.hypot(s.x[n] - s.fx, s.y[n] - s.fy), n]);
    near.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    // A handful, not a point: that is what keeps a pull from drawing a spike.
    const reach = Math.max(0.26 * places[who].size, near[Math.min(5, near.length - 1)][0] * 1.35);
    for (const [r, n] of near) {
      if (r >= reach || s.held >= PATCH) break;
      s.patch[s.held] = n;
      const firm = 1 - (r * r) / (reach * reach);
      s.patchW[s.held] = 0.3 * firm * firm * firm;
      s.patchX[s.held] = s.x[n] - s.fx;
      s.patchY[s.held] = s.y[n] - s.fy;
      s.held++;
    }
  }

  /** The finger: where it is, and what happens when it closes and opens. */
  function hand(s: PressState, x: number, y: number, down: boolean, t: number) {
    const [tx, ty] = pick(x, y, t);
    if (down && !s.down) {
      s.fx = tx;
      s.fy = ty;
      if (ty > s.slab + s.slope * tx - 0.05) { s.grip = -2; s.held = 0; s.offset = s.slab - ty; s.taken = true; }
      else grab(s);
    }
    s.down = down;
    if (down) {
      // Pointer events come 60 times a second at best; glide between them.
      const k = 1 - Math.exp(-dt * 60);
      s.fx += (tx - s.fx) * k;
      s.fy += (ty - s.fy) * k;
    } else {
      if (s.grip >= 0) s.free[s.grip] = 0;
      s.grip = -1;
      s.held = 0;
    }
  }

  /** The slab: led by the score until somebody takes it. Down with all the weight in the world, up in an instant. */
  function drive(s: PressState, c: PressCue) {
    const was = s.slab;
    if (!s.taken) {
      s.slab = c.slab < 0 ? room.top + (room.hover - room.top) * -c.slab : room.top + (room.low - room.top) * c.slab;
      s.slope = -Math.tan(c.tilt);
      s.slabV = (s.slab - was) / dt;
    } else {
      const mine = s.grip === -2;
      const goal = mine ? clamp(s.fy + s.offset, room.low - 0.02, room.hover + 0.3) : room.hover;
      const deep = clamp((room.top - s.slab) / (room.top - room.low));
      const want = clamp((goal - s.slab) * (mine ? 26 : 14), -5 / (1 + 7 * deep), mine ? 14 : 26);
      s.slabV += (want - s.slabV) * (1 - Math.exp(-dt * (mine ? 60 : 45)));
      s.slab = Math.max(room.low - 0.02, s.slab + s.slabV * dt);
      s.slope += ((mine ? clamp((s.fx / room.half) * -0.02 * (1 - deep), -0.02, 0.02) : 0) - s.slope) * (1 - Math.exp(-dt * 8));
    }
    const load = clamp((room.top - s.slab) / (room.top - room.low));
    // What the foam remembers of the load fades within a moment: opened slowly it does not jump.
    if (load > 0) { s.since = 0; s.load = Math.max(load, s.load * Math.exp(-dt * 6)); } else s.since = Math.min(9, s.since + dt);
  }

  /** One letter as a whole: gravity, the way home, inner friction. */
  function lead(s: PressState, b: number, c: PressCue, pressed: number) {
    const a0 = from[b], a1 = from[b + 1];
    const mine = s.grip === b;
    if (!mine && s.free[b] < 9) s.free[b] = Math.min(8.9, s.free[b] + dt);
    let cx = 0, cy = 0, vx = 0, vy = 0, gx = 0, gy = 0;
    for (let n = a0; n < a1; n++) { const m = mass[n]; cx += s.x[n] * m; cy += s.y[n] * m; vx += s.vx[n] * m; vy += s.vy[n] * m; gx += goalX[n] * m; gy += goalY[n] * m; }
    const im0 = 1 / heft[b];
    cx *= im0; cy *= im0; vx *= im0; vy *= im0; gx *= im0; gy *= im0;
    let cs = 0, sn = 0, spin = 0, inertia = 0;
    for (let n = a0; n < a1; n++) {
      const m = mass[n], u = s.x[n] - cx, w = s.y[n] - cy, qx = goalX[n] - gx, qy = goalY[n] - gy;
      cs += m * (qx * u + qy * w);
      sn += m * (qx * w - qy * u);
      spin += m * (u * s.vy[n] - w * s.vx[n]);
      inertia += m * (u * u + w * w);
    }
    const angle = Math.atan2(sn, cs);
    spin /= inertia || 1;
    cosB[b] = Math.cos(angle);
    sinB[b] = Math.sin(angle);
    const dx = gx - cx, dy = gy - cy;
    // Pulled out of the row, it finds its way back in front of the others.
    const far = Math.hypot(dx, dy) > 0.34 || Math.abs(angle) > 0.9;
    if (!mine && s.free[b] < 8.9 && far && pressed < 0.2) s.ghost[b] = 1;
    if (mine || Math.hypot(dx, dy) < 0.05 || pressed >= 0.2) s.ghost[b] = 0;
    const ghost = s.ghost[b] > 0;
    // Under load nobody is led anywhere; afterwards the way home gets firmer by and by.
    const after = Math.min(s.since, s.free[b]);
    const will = mine || pressed > 0 ? 0 : (ghost ? 1 : s.taken || s.free[b] < 8.9 ? 1 : c.guide) * smooth(0.02, 0.75, after);
    const lift = will * GRAVITY;
    const turn = will * clamp(-angle * 500 - spin * 30, -400, 400);
    const kx = will * clamp(dx * 230 - vx * 20, -60, 60);
    const ky = will * clamp(dy * 230 - vy * 20, -60, 60) - GRAVITY + lift;
    // Foam eats its own waves: the squeeze is damped hard, the release much less.
    const slow = Math.exp(-dt * (friction + will * 7));
    // Oil, not springs: while the slab leads, everything creeps.
    if (pressed > 0) { const calm = Math.exp(-dt * 110); for (let n = a0; n < a1; n++) { s.vx[n] *= calm; s.vy[n] *= calm; } vx *= calm; vy *= calm; spin *= calm; }
    exact[b] = will * smooth(0.55, 1.5, after) * 0.06;
    for (let n = a0; n < a1; n++) {
      const u = s.x[n] - cx, w = s.y[n] - cy;
      const rx = vx - spin * w, ry = vy + spin * u;
      s.vx[n] = rx + (s.vx[n] - rx) * slow + (kx - turn * w) * dt;
      s.vy[n] = ry + (s.vy[n] - ry) * slow + (ky + turn * u) * dt;
    }
  }

  /** The foam itself: every cell towards its rest shape and its rest area. */
  function knead(up: boolean) {
    for (let j = 0; j < C; j++) {
      const k = up ? j : C - 1 - j;
      const o = k * 4, b = cellB[k];
      const hx = halfX[b], hy = halfY[b];
      const ex = 0.25 / hx, ey = 0.25 / hy;
      const n0 = cell[o], n1 = cell[o + 1], n2 = cell[o + 2], n3 = cell[o + 3];
      const x0 = px[n0], x1 = px[n1], x2 = px[n2], x3 = px[n3], y0 = py[n0], y1 = py[n1], y2 = py[n2], y3 = py[n3];
      // Deformation of the cell: F takes the rest rectangle to where it is now.
      const f0 = (x1 + x2 - x0 - x3) * ex, f1 = (x2 + x3 - x0 - x1) * ey;
      const f2 = (y1 + y2 - y0 - y3) * ex, f3 = (y2 + y3 - y0 - y1) * ey;
      // Nearest rotation, always a proper one: a cell inside out is told to turn back, not to stay.
      let co = f0 + f3, si = f2 - f1;
      const r = Math.sqrt(co * co + si * si);
      if (r > 0.12) { co /= r; si /= r; } else { co = cosB[b]; si = sinB[b]; }
      // F = R S. S is the stretch, symmetric.
      let sa = co * f0 + si * f2, sb = 0.5 * (co * f1 + si * f3 - si * f0 + co * f2), sd = co * f3 - si * f1;
      const wa = sa, wb = sb, wd = sd;
      // The further it is bent the harder it gets, so the squeeze spreads instead of folding one place flat.
      const strain = (1 - sa) * (1 - sa) + 2 * sb * sb + (1 - sd) * (1 - sd);
      const e = Math.min(0.8, cellK[k] * (1 + 5 * strain));
      sa += (1 - 0.45 * tall[b] - sa) * e; sb -= sb * e; sd += (1 + tall[b] - sd) * e;
      // Little of it can escape: what is lost in height comes out at the sides, the rest towards the camera.
      const area = sa * sd - sb * sb;
      if (area > 0.05) { const z = 1 + (area < 1 ? 0.16 + 0.5 * (1 - area) : 0.12) * (1 / Math.sqrt(area) - 1); sa *= z; sb *= z; sd *= z; }
      const mid = (sa + sd) / 2, off = (sa - sd) / 2, dev = Math.sqrt(off * off + sb * sb);
      const hi = Math.min(STRETCH, mid + dev), lo = Math.max(SQUEEZE, mid - dev);
      if (hi < mid + dev || lo > mid - dev) {
        const m2 = (hi + Math.min(lo, hi)) / 2, z = dev > 1e-9 ? Math.max(0, hi - lo) / 2 / dev : 0;
        sa = m2 + (sa - mid) * z; sd = m2 + (sd - mid) * z; sb *= z;
      }
      const ga = sa - wa, gb = sb - wb, gd = sd - wd;
      // The pattern no stretch can describe (a trapezoid): bending. A little of it is taken back too.
      const tx = (x0 - x1 + x2 - x3) * 0.25 * e * 0.8, ty = (y0 - y1 + y2 - y3) * 0.25 * e * 0.8;
      const ax = (co * ga - si * gb) * hx, ay = (si * ga + co * gb) * hx, vx = (co * gb - si * gd) * hy, vy = (si * gb + co * gd) * hy;
      px[n0] = x0 - ax - vx - tx; py[n0] = y0 - ay - vy - ty;
      px[n1] = x1 + ax - vx + tx; py[n1] = y1 + ay - vy + ty;
      px[n2] = x2 + ax + vx - tx; py[n2] = y2 + ay + vy - ty;
      px[n3] = x3 - ax + vx + tx; py[n3] = y3 - ay + vy + ty;
    }
  }

  /* ---- who is next to whom: looked up every fourth step ---- */
  const cellsAcross = Math.max(1, Math.ceil((room.half * 2) / NEAR));
  const bins = new Map<number, number[]>();
  function neighbours(s: PressState) {
    pairs = 0;
    for (const list of bins.values()) list.length = 0;
    const slot = (x: number, y: number) => (Math.floor(y / NEAR) + 64) * (cellsAcross + 256) + Math.floor((x + room.half) / NEAR) + 128;
    for (let d = 0; d < D; d++) {
      if (s.ghost[owner[d]]) continue;
      const k = slot(X[d], Y[d]);
      const list = bins.get(k);
      if (list) list.push(d); else bins.set(k, [d]);
    }
    for (let d = 0; d < D; d++) {
      const b = owner[d];
      if (s.ghost[b]) continue;
      const { facing, skinBefore } = places[b].body, first = skinFrom[b], S = skinBefore.length;
      let best = NEAR * NEAR, who = -1;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const list = bins.get(slot(X[d] + i * NEAR, Y[d] + j * NEAR));
          if (!list) continue;
          for (let q = 0; q < list.length; q++) {
            const e = list[q];
            if (owner[e] === b && !facing[(d - first) * S + e - first]) continue;
            if (nX[d] * nX[e] + nY[d] * nY[e] > -0.15) continue;
            const u = X[d] - X[e], v = Y[d] - Y[e], l = u * u + v * v;
            // Behind somebody's outline, but not right behind it: that is the far side of something else.
            if (l < best && (u * nX[e] + v * nY[e] >= 0 || Math.abs(v * nX[e] - u * nY[e]) < beside[d])) { best = l; who = e; }
          }
        }
      }
      if (who >= 0) { pairA[pairs] = d; pairB[pairs++] = who; }
    }
  }

  /** Skin against skin: a point may not go behind the outline it faces. */
  function touch() {
    for (let k = 0; k < pairs; k++) {
      const d = pairA[k], e = pairB[k];
      const nx = nX[e], ny = nY[e];
      locate(d);
      locate(e);
      const dx = X[d] - X[e], dy = Y[d] - Y[e];
      const gap = dx * nx + dy * ny;
      if (gap >= 0 || gap < -DEEP) continue;
      const slide = Math.abs(dy * nx - dx * ny);
      if (slide > beside[d]) continue;
      const push = Math.min(0.015, -gap);
      const share = di[d] / (di[d] + di[e]);
      shift(d, nx * push * share, ny * push * share);
      shift(e, -nx * push * (1 - share), -ny * push * (1 - share));
      // Foam on foam hardly slides.
      const slip = (X[d] - X0[d] - X[e] + X0[e]) * -ny + (Y[d] - Y0[d] - Y[e] + Y0[e]) * nx;
      const f = clamp(slip, -push * 0.7, push * 0.7) * 0.5;
      shift(d, ny * f * share, -nx * f * share);
      shift(e, -ny * f * (1 - share), nx * f * (1 - share));
    }
  }

  /** Floor, walls and slab: these never give. */
  function walls(s: PressState, grip: number) {
    for (let d = 0; d < D; d++) {
      locate(d);
      const x = X[d];
      const roof = s.slab + s.slope * x;
      const deep = Math.max(-Y[d], Y[d] - roof);
      if (deep > 0) {
        const low = Y[d] < 0 && !(Y[d] > roof);
        // Steel on foam: it sticks until it is dragged.
        const drag = clamp(X0[d] - x, -deep * 1.2 - grip, deep * 1.2 + grip) * 0.8;
        shift(d, drag, low ? -Y[d] : roof - Y[d]);
      }
      if (s.ghost[owner[d]]) continue;
      if (X[d] < -room.half) shift(d, -room.half - X[d], 0);
      else if (X[d] > room.half) shift(d, room.half - X[d], 0);
    }
  }

  function advance(s: PressState, t: number, input: InputTrack) {
    const c = cue(t);
    const q = input.at(t);
    if ((q.down && q.over) || s.down) hand(s, q.x, q.y, q.down, t);
    drive(s, c);
    s.step++;
    const pressed = clamp((room.top + 0.02 - s.slab) / (room.top - room.low));
    // Nothing touches it and nothing moves: a word at rest costs nothing.
    if (s.since >= 1.9 && !pressed && !s.down && s.slab > room.top + 0.03) {
      let calm = true;
      for (let b = 0; b < B; b++) if (s.free[b] < 1.9 || s.ghost[b]) calm = false;
      if (calm) { if (s.vx.some((v) => v !== 0)) { s.x.set(goalX); s.y.set(goalY); s.vx.fill(0); s.vy.fill(0); } pairsAt = -1; return; }
    }
    for (let b = 0; b < B; b++) lead(s, b, c, pressed);
    px.set(s.x);
    py.set(s.y);
    for (let d = 0; d < D; d++) { locate(d); X0[d] = X[d]; Y0[d] = Y[d]; }
    for (let d = 0; d < D; d++) {
      const a = before[d], e = after[d];
      const u = X[e] - X[a], v = Y[e] - Y[a], l = 1 / (Math.sqrt(u * u + v * v) + 1e-9);
      nX[d] = v * l;
      nY[d] = -u * l;
    }
    for (let b = 0; b < B; b++) {
      const beat = 19 * (0.88 + 0.24 * hash(b, feel.seed, 13));
      tall[b] = pressed > 0 || s.since > 1.5 ? 0 : s.load * 0.36 * feel.bounce * Math.exp(-s.since * 5.5) * Math.sin(s.since * beat);
    }
    if ((s.step - 1) % 4 === 0 || pairsAt < 0) { neighbours(s); pairsAt = s.step; }
    for (let n = 0; n < N; n++) { px[n] += s.vx[n] * dt; py[n] += s.vy[n] * dt; }
    if (pressed > 0) {
      // The back of the slot holds on to the foam a little: it is squeezed flat rather than sent snaking.
      const flat = Math.min(1, s.slab / room.top), hold = 0.08;
      for (let n = 0; n < N; n++) { px[n] += (goalX[n] - px[n]) * hold; py[n] += (goalY[n] * flat - py[n]) * hold; }
    }
    const rounds = pressed > 0 ? 6 : 2;
    for (let i = 0; i < rounds; i++) {
      knead(((s.step + i) & 1) > 0);
      for (let k = 0; k < s.held; k++) {
        const n = s.patch[k], w = s.patchW[k];
        px[n] += (s.fx + s.patchX[k] - px[n]) * w;
        py[n] += (s.fy + s.patchY[k] - py[n]) * w;
      }
      touch();
      walls(s, pressed > 0 ? 0.0004 : 0);
    }
    for (let b = 0; b < B; b++) if (exact[b] > 0) for (let n = from[b]; n < from[b + 1]; n++) { px[n] += (goalX[n] - px[n]) * exact[b]; py[n] += (goalY[n] - py[n]) * exact[b]; }
    const top = (pressed > 0 ? 3 + Math.abs(s.slabV) : 22) * dt;
    for (let n = 0; n < N; n++) {
      let dx = px[n] - s.x[n], dy = py[n] - s.y[n];
      const l = Math.sqrt(dx * dx + dy * dy);
      if (l > top) { dx *= top / l; dy *= top / l; }
      s.vx[n] = dx / dt;
      s.vy[n] = dy / dt;
      s.x[n] += dx;
      s.y[n] += dy;
    }
  }

  const reach = (s: PressState, x: number, y: number) => {
    let best = 1e3;
    for (let b = 0; b < B; b++) best = Math.min(best, distance(s, b, x, y));
    return best;
  };
  return { nodes: N, from, restX, restY, reach, init, clone, advance };
}

const STRETCH = 2.6;
const SQUEEZE = 0.3;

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

/* ================================================================================ pieces/press */

/**
 * Press: foam letters packed into a slot, and a slab that comes down on them until the word is one block.
 * Then it lets go. Every letter is a soft body that keeps its volume; the slab never negotiates.
 * The simulation is two-dimensional; the bulge, the light and the machine are three-dimensional.
 */
const params = {
  text: text('HOLD', '文字', { max: PRESS_MAX, multiline: true, hint: '可換行，每行都會撐滿模槽；直幅會自動疊成幾行' }),
  font: font('900 "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  letter: color('#f4f4f2', '字的顏色'),
  slab: color('#f0240a', '壓板顏色', { hint: '也會映在靠近它的字上' }),
  ground: color('#b8b8b8', '模槽顏色', { clear: true, hint: '選透明時只留字和壓板' }),
  pressure: num(0.8, '壓力', { min: 0.2, max: 1, hint: '壓板走到底時剩下多少空隙；1 = 幾乎全部填滿' }),
  softness: num(0.5, '柔軟', { min: 0, max: 1, hint: '低：硬，鬆開時彈得猛；高：軟，回得慢' }),
  bounce: num(0.6, '回彈', { min: 0, max: 1, hint: '鬆開後餘震的長短' }),
  plump: num(0.6, '鼓起', { min: 0, max: 1.5, hint: '受壓時正面往鏡頭凸出的程度' }),
  thickness: num(0.34, '厚度', { min: 0.08, max: 0.7, unit: 'em' }),
  grain: num(0.5, '孔隙', { min: 0, max: 1, hint: '0 = 緻密矽膠，1 = 粗孔泡棉' }),
  light: num(-35, '主燈方向', { min: -70, max: 70, step: 1, unit: '°', hint: '負值從左邊來' }),
  shadow: num(1, '陰影', { min: 0, max: 1 }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};

function score(): Score {
  const down = 0.85, touch = 1.62, full = 4.02, free = 5.0, hold = 7.1;
  const strike = hold + 0.62, end = hold + 1.45;
  return {
    tracks: {
      // The foam resists, gives, resists again: three times, a little less room each time.
      slab: { label: '壓板行程', count: 1, keys: [
        { t: 0, v: -1, e: 'linear' }, { t: down, v: -1, e: [0.5, 0, 0.8, 0.75] }, { t: touch, v: 0, e: [0.2, 0.7, 0.5, 1] },
        { t: touch + 0.5, v: 0.09, e: [0.7, 0, 0.3, 1] }, { t: touch + 0.86, v: 0.42, e: [0.2, 0.5, 0.6, 1] },
        { t: touch + 1.42, v: 0.5, e: [0.75, 0, 0.3, 1] }, { t: touch + 1.68, v: 0.8, e: [0.2, 0.5, 0.6, 1] },
        { t: full, v: 0.97, e: [0.2, 0.6, 0.5, 1] }, { t: free, v: 1, e: [0.5, 0, 0.7, 0.4] },
        { t: free + 0.16, v: -1.25, e: [0.2, 0.7, 0.3, 1] }, { t: free + 1.1, v: -1, e: 'linear' },
        { t: hold, v: -1, e: [0.6, 0.1, 0.9, 0.6] }, { t: strike, v: 0, e: [0.3, 0.6, 0.5, 1] }, { t: strike + 0.3, v: 0.85 },
      ] },
      tilt: { label: '壓板傾斜', unit: '°', count: 1, keys: [
        { t: touch, v: 0, e: curves.swing }, { t: touch + 0.7, v: 1.1, e: curves.swing }, { t: touch + 1.5, v: -0.7, e: curves.swing }, { t: full, v: 0 },
      ] },
      crane: { label: '開合模', count: 1, keys: [
        { t: 0, v: 1, e: [0.3, 0, 0.12, 1] }, { t: 0.95, v: 0, e: 'linear' }, { t: strike, v: 0, e: [0.6, 0, 0.25, 1] }, { t: end, v: 1 },
      ] },
      guide: { label: '引導歸位', keys: [{ t: touch - 0.1, v: 1, e: 'linear' }, { t: touch, v: 0, e: 'hold' }, { t: free + 0.25, v: 0, e: curves.swing }, { t: free + 0.95, v: 1 }], count: 1 },
      camera: { label: '鏡頭距離', count: 1, keys: [
        { t: 0, v: 1.03, e: curves.settle }, { t: touch, v: 1, e: 'linear' }, { t: free, v: 0.955, e: curves.snap }, { t: free + 0.5, v: 1, e: 'linear' }, { t: hold, v: 0.985, e: curves.swing }, { t: end, v: 1.03 },
      ] },
      orbit: { label: '鏡頭側移', count: 1, keys: [{ t: 0, v: -1, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: -1 }] },
    },
    marks: [{ t: touch, label: '接觸' }, { t: full, label: '壓到底' }, { t: free, label: '鬆開' }, { t: strike, label: '撞擊' }],
    hold,
    end,
  };
}

const surfaceSlots = ['rest', 'pixel', 'n0', 'n1', 'w0', 'w1'] as const;
const PITCH = 0.045;
const TAN = Math.tan((12.5 * Math.PI) / 180);
const GAP = 0.012;    // em between two letters at their closest: shoulder to shoulder
const NOISE = 1024;
const PROUD = 0.075;   // how far the machine's front stands in front of the letters' edge
const SILL = 0.048;   // share of the frame below the floor

interface Camera { eye: number[]; r: number[]; u: number[]; f: number[]; low: number }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = new Shutter(g);
  const front = g.program(pressFrontVert, pressFrontFrag);
  const blur = g.program(quadVert, pressBlurFrag);
  const slot = g.program(quadVert, pressSlotFrag);
  const foam = g.program(pressVert, pressFrag);
  const plate = g.program(quadVert, pressSlabFrag);
  const copy = g.program(quadVert, pressCopyFrag);
  const smear = g.program(quadVert, pressSmearFrag);
  /* Straight-on maps of the letters, ever softer: creases, contact and shadows all come from them. */
  const near = [0, 1, 2, 3].map(() => g.target(8, 8, { float: true }));
  const spare = [0, 1, 2, 3].map(() => g.target(8, 8, { float: true }));
  /* The letters alone, and the sum of their moments while the shutter is open. */
  const layer = g.target(8, 8, { float: true });
  const sum = g.target(8, 8, { float: true });

  /* Pores, dents and tooth, and the lines along which foam buckles, are baked once into tiles that repeat every em. */
  const [noise, folds] = [pressNoiseFrag, pressFoldFrag].map((frag) => {
    const tile = g.target(NOISE, NOISE);
    g.begin(tile);
    g.program(quadVert, frag).use();
    g.draw();
    gl.bindTexture(gl.TEXTURE_2D, tile.tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);
    return tile;
  });

  /* Multisampled stage for clean silhouettes. */
  const stage = gl.createFramebuffer()!;
  const stageColor = gl.createRenderbuffer()!;
  const stageDepth = gl.createRenderbuffer()!;
  const format = g.half ? gl.RGBA16F : gl.RGBA8;
  const samplesOf = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
  const finest = Math.min(4, samplesOf?.[0] ?? 0);
  let stageW = 0;
  let stageH = 0;
  let stageN = 0;
  const sizeStage = (w: number, h: number, n: number) => {
    if (w === stageW && h === stageH && n === stageN) return;
    stageN = n;
    stageW = w;
    stageH = h;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, format, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, stageDepth);
  };

  const bodies = new Map<string, PressBody | null>();
  let bodiesFor = '';
  let em = 160;                       // pixels per em of the height maps
  let places: PressPlace[] = [];
  let mesh: Mesh | null = null;
  let tiles: Tex | null = null;
  let faces = 0;                      // indices of the front faces; the side walls come after them
  let wide = 1, tall = 1;             // stage in em
  let room: PressRoom = { half: 1, hover: 2, top: 1, low: 0.5 };
  let placed = '';                    // what the simulation depends on

  let world: PressWorld | null = null;
  let sim: Sim<PressState> | null = null;
  let simKey = '';
  let leaving = true;                 // the exit is being played, not a visitor's take
  let shown: PressState | null = null; // what is on screen, for grab()
  let shownAt = 0;

  const nodeTex: Tex = { tex: gl.createTexture()!, width: 512, height: 1 };
  let nodeData = new Float32Array(0);
  let share = new Float32Array(0);    // one over the number of cells around each node

  /* ---- camera: also turns the pointer into a place in the world, so it must depend on time only ---- */
  const camera = (t: number): Camera => {
    const s = host.score;
    const far = (tall / 2 / TAN) * at(s, 'camera', t) + PROUD;
    const yaw = 0.05 * at(s, 'orbit', t);
    // Opened and closed like a press: the whole word travels up into view, and is driven out of it.
    const low = tall * (0.5 - SILL) + at(s, 'crane', t) * (room.hover + tall * (SILL + 0.12));
    const cp = Math.cos(PITCH), sp = Math.sin(PITCH), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const f = [-sy * cp, -sp, -cy * cp];
    return { eye: [-f[0] * far, low - f[1] * far, PROUD - f[2] * far], f, r: [cy, 0, -sy], u: [-sy * sp, cp, -cy * sp], low };
  };
  const pick = (x: number, y: number, t: number): [number, number] => {
    const cam = camera(t);
    const a = (x * 2 - 1) * TAN * (wide / tall);
    const b = (1 - y * 2) * TAN;
    const d = [0, 1, 2].map((i) => cam.f[i] + cam.r[i] * a + cam.u[i] * b);
    const k = (PRESS_ROLL - cam.eye[2]) / d[2];
    return [cam.eye[0] + d[0] * k, cam.eye[1] + d[1] * k];
  };

  /** Every way of breaking the text that respects words and punctuation, one to six lines. On a tall stage a single word may be stacked too. */
  function breaks(said: string): string[][][] {
    const lines = said.split('\n').map((l) => graphemes(l.trim())).filter((l) => l.length);
    if (lines.length !== 1) return [lines.slice(0, 8)];
    const all = lines[0];
    const wide = all.some((c) => /[\u2e80-\uffef]/.test(c));
    const loose = wide || (!all.includes(' ') && host.height > host.width && all.length > 3);
    const units: string[][] = [[]];
    for (const c of all) {
      const last = units[units.length - 1];
      if (c === ' ') units.push([]);
      else if (last.length && loose && !/[\p{P}]/u.test(c) && !(wide && /[a-z0-9]/i.test(c) && /[a-z0-9]/i.test(last[last.length - 1]))) units.push([c]);
      else last.push(c);
    }
    const parts = units.filter((q) => q.length);
    const spaced = !wide && all.includes(' ');
    const out: string[][][] = [];
    for (let rows = 1; rows <= Math.min(6, parts.length); rows++) {
      const rowsOut: string[][] = [];
      let left = parts.reduce((a, q) => a + q.length, 0), i = 0;
      for (let row = 0; row < rows; row++) {
        const want = left / (rows - row);
        const line: string[] = [];
        while (i < parts.length && (!line.length || (line.length + parts[i].length / 2 <= want && parts.length - i > rows - row - 1))) { if (line.length && spaced) line.push(' '); line.push(...parts[i++]); }
        left -= line.filter((c) => c !== ' ').length;
        rowsOut.push(line);
      }
      if (i < parts.length) rowsOut[rows - 1].push(...parts.slice(i).flat());
      out.push(rowsOut);
    }
    return out.length ? out : [[]];
  }

  /* ---- text to bodies: rows set to the full width of the slot, standing on each other ---- */
  function arrange() {
    const o = host.opts;
    let budget = PRESS_MAX;
    const ways = breaks(o.text).map((way) => { budget = PRESS_MAX; return way.map((l) => l.filter((c) => c === ' ' || budget-- > 0)); });
    const n = ways[0].flat().filter((c) => c !== ' ').length;
    const px = n > 14 ? 88 : n > 7 ? 128 : 200;
    const cell = n > 14 ? 0.2 : n > 7 ? 0.15 : 0.1;
    const key = `${o.font}|${px}`;
    if (key !== bodiesFor) { bodies.clear(); bodiesFor = key; em = px; }
    const body = (ch: string) => {
      if (!bodies.has(ch)) bodies.set(ch, pressBody(ch, o.font, px, cell, n > 14 ? 0.09 : n > 7 ? 0.06 : 0.04, px * (n > 7 ? 0.03 : 0.022)));
      return bodies.get(ch)!;
    };
    interface Item { body: PressBody; x: number; y: number; k: number }
    const boxW = host.width * (host.width > host.height ? 0.962 : 0.95), boxH = host.height * (host.width > host.height ? 0.8 : 0.84);
    let best = 0;
    let items: Item[] = [];
    let half = 0.5, high = 0.5;
    for (const way of ways) {
      const rows = way.map((line) => {
        const row: Item[] = [];
        let x = 0, blank = 0;
        for (const ch of line) {
          const b = ch.trim() ? body(ch) : null;
          if (!b) { blank = 0.2; continue; }
          const prev = row[row.length - 1];
          if (prev) x = prev.x + pressNest(prev.body, 1, b, 1) + GAP + blank;
          blank = 0;
          row.push({ body: b, x, y: 0, k: 1 });
        }
        const a = Math.min(...row.map((q) => q.x - q.body.width / 2)), z = Math.max(...row.map((q) => q.x + q.body.width / 2));
        for (const q of row) q.x -= (a + z) / 2;
        return { row, width: z - a };
      }).filter((r) => r.row.length);
      if (!rows.length) continue;
      // Short lines are set larger, within reason, so that every line pushes against both walls.
      const mean = Math.exp(rows.reduce((a, r) => a + Math.log(r.width), 0) / rows.length);
      const width = Math.max(...rows.map((r) => r.width * clamp(mean / r.width, 0.6, 1.7)));
      const all: Item[] = [];
      for (const r of rows.reverse()) {
        const k = Math.min(clamp(width / r.width, 0.6, 1.9), width / r.width);
        const below = all.slice();
        for (const q of r.row) { q.k = k; q.x *= k; }
        // From the bottom row up, every line keeps its baseline and stands on whatever is underneath.
        const sunk = Math.min(...r.row.map((q) => q.body.rise));
        for (const q of r.row) q.y = q.body.rise - sunk < 0.03 ? 0 : (q.body.rise - sunk) * k;
        const y = Math.max(0, ...r.row.flatMap((q) => below.map((b) => b.y + pressStand(b.body, b.k, q.body, q.k, q.x - b.x) + 0.006 - q.y)));
        for (const q of r.row) q.y += y;
        all.push(...r.row);
      }
      const h = Math.max(...all.map((q) => q.y + q.body.height * q.k));
      const size = Math.min(boxW / width, boxH / h);
      if (size > best * 1.04) { best = size; items = all; half = width / 2; high = h; }
    }
    places = items.map((q) => ({ body: q.body, size: q.k, x: q.x, y: q.y }));
    const scale = best || Math.min(host.width, host.height) * 0.6;
    wide = host.width / scale;
    tall = host.height / scale;
    // Solid is where every opening is closed; the last bit goes towards the camera.
    const solid = Math.min(high * 0.95, items.reduce((a, q) => a + q.body.area * q.k * q.k, 0) / (half * 2 + 0.02));
    room = {
      half: half + 0.01, top: high, hover: Math.max(high + 0.12, tall * (1 - SILL) - tall * 0.045),
      low: solid,
    };
    placed = JSON.stringify([places.map((p, i) => [items[i].body.width, p.body.mass.length, p.size, p.x, p.y]), room]);
    return Math.max(1, places.length);
  }

  /* ---- bodies to buffers ---- */
  function upload() {
    mesh?.dispose();
    mesh = null;
    if (tiles) gl.deleteTexture(tiles.tex);
    tiles = null;
    if (!places.length) return;
    const unique = [...new Set(places.map((p) => p.body))];
    const width = Math.max(1024, ...unique.map((b) => b.tileWidth));
    const spot = new Map<PressBody, [number, number]>();
    let x = 0, y = 0, row = 0;
    for (const b of unique) {
      const h = b.tileHeight / 2;
      if (x + b.tileWidth > width) { x = 0; y += row; row = 0; }
      spot.set(b, [x, y]);
      x += b.tileWidth;
      row = Math.max(row, h);
    }
    // Edges in the upper half of the sheet, domes in the lower.
    const height = (y + row) * 2;
    const data = new Float32Array(width * height * 4);
    for (const b of unique) {
      const [X, Y] = spot.get(b)!, h = b.tileHeight / 2;
      for (let j = 0; j < h * 2; j++) {
        const to = j < h ? Y + j : height / 2 + Y + j - h;
        data.set(b.tile.subarray(j * b.tileWidth * 4, (j + 1) * b.tileWidth * 4), (to * width + X) * 4);
      }
    }
    tiles = g.texture({ data, width, height, channels: 4 });
    const total = places.reduce((a, p) => a + p.body.surface.length / 4, 0);
    const rest = new Float32Array(total * 4);
    const pixel = new Float32Array(total * 2);
    const slots = [0, 1, 2, 3].map(() => new Float32Array(total * 4));
    const index = new Uint32Array(places.reduce((a, p) => a + p.body.index.length, 0));
    let v = 0, n = 0, i0 = 0, i1 = places.reduce((a, p) => a + p.body.face, 0);
    faces = i1;
    for (const { body, size } of places) {
      const [X, Y] = spot.get(body)!;
      const m = body.surface.length / 4;
      for (let i = 0; i < m; i++) {
        const e0 = body.surface[i * 4 + 2];
        rest.set([body.surface[i * 4] * size, body.surface[i * 4 + 1] * size, e0 < 0 ? e0 : e0 * size * size, body.surface[i * 4 + 3] * size * size], (v + i) * 4);
        pixel.set([body.pixel[i * 2] + X, body.pixel[i * 2 + 1] + Y], (v + i) * 2);
        for (let e = 0; e < 4; e++) {
          slots[0][(v + i) * 4 + e] = body.node8[i * 8 + e] + n;
          slots[1][(v + i) * 4 + e] = body.node8[i * 8 + 4 + e] + n;
          slots[2][(v + i) * 4 + e] = body.weight8[i * 8 + e];
          slots[3][(v + i) * 4 + e] = body.weight8[i * 8 + 4 + e];
        }
      }
      body.index.forEach((k, i) => { index[i < body.face ? i0++ : i1++] = k + v; });
      v += m;
      n += body.mass.length;
    }
    mesh = g.mesh({
      rest: { size: 4, data: rest }, pixel: { size: 2, data: pixel },
      n0: { size: 4, data: slots[0] }, n1: { size: 4, data: slots[1] }, w0: { size: 4, data: slots[2] }, w1: { size: 4, data: slots[3] },
    }, surfaceSlots, index);
  }

  /* ---- simulation: rebuilt only when something it depends on really changed ---- */
  function wakeWorld() {
    const o = host.opts;
    const s = host.score;
    const key = JSON.stringify([placed, wide, tall, o.softness, o.bounce, o.pressure, o.seed, s.hold, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    const clip = (t: number) => (leaving ? t : Math.min(t, s.hold));
    const cue = (t: number) => {
      const q = clip(t);
      return { slab: at(s, 'slab', q), tilt: (at(s, 'tilt', q) * Math.PI) / 180, guide: at(s, 'guide', q) };
    };
    // Full stroke at full pressure is a little below solid: foam has some air in it.
    const low = room.top + (room.low * 0.6 - room.top) * (0.25 + 0.75 * o.pressure);
    world = pressWorld(places, o, { ...room, low }, cue, (x, y, t) => pick(x, y, clip(t)));
    sim = new Sim<PressState>({ dt: PRESS_DT, every: 60, init: world.init, clone: world.clone, advance: world.advance }, host.input);
    shown = null;
    const W = world;
    share = new Float32Array(W.nodes);
    places.forEach((p, b) => { for (const n of p.body.cells) share[W.from[b] + n]++; });
    for (let n = 0; n < W.nodes; n++) share[n] = 1 / Math.max(1, share[n]);
    nodeTex.height = Math.max(1, Math.ceil((W.nodes * 2) / 512));
    nodeData = new Float32Array(512 * nodeTex.height * 4);
    gl.bindTexture(gl.TEXTURE_2D, nodeTex.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 512, nodeTex.height, 0, gl.RGBA, gl.FLOAT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  }

  /** Positions, speeds and local deformation of every node, ready for the vertex shader. Fills `extent`; returns the top speed. */
  const extent = [0, 0, 0, 0];
  function pose(s: PressState, W: PressWorld): number {
    const d = nodeData;
    d.fill(0);
    extent[0] = extent[1] = 1e9;
    extent[2] = extent[3] = -1e9;
    let fast = 0;
    places.forEach((p, b) => {
      const o = W.from[b];
      const { cells, cellWidth, cellHeight } = p.body;
      const ex = 0.5 / (cellWidth * p.size), ey = 0.5 / (cellHeight * p.size);
      for (let k = 0; k < cells.length; k += 4) {
        const a = cells[k] + o, c = cells[k + 1] + o, e = cells[k + 2] + o, h = cells[k + 3] + o;
        const f0 = (s.x[c] + s.x[e] - s.x[a] - s.x[h]) * ex, f1 = (s.x[e] + s.x[h] - s.x[a] - s.x[c]) * ey;
        const f2 = (s.y[c] + s.y[e] - s.y[a] - s.y[h]) * ex, f3 = (s.y[e] + s.y[h] - s.y[a] - s.y[c]) * ey;
        for (let q = 0; q < 4; q++) {
          const n = cells[k + q] + o, w = share[n], i = n * 8 + 4;
          d[i] += f0 * w; d[i + 1] += f1 * w; d[i + 2] += f2 * w; d[i + 3] += f3 * w;
        }
      }
      for (let n = o; n < W.from[b + 1]; n++) {
        const i = n * 8;
        d[i] = s.x[n] - d[i + 4] * W.restX[n] - d[i + 5] * W.restY[n];
        d[i + 1] = s.y[n] - d[i + 6] * W.restX[n] - d[i + 7] * W.restY[n];
        d[i + 2] = s.vx[n];
        d[i + 3] = s.vy[n];
        extent[0] = Math.min(extent[0], s.x[n]); extent[1] = Math.min(extent[1], s.y[n]);
        extent[2] = Math.max(extent[2], s.x[n]); extent[3] = Math.max(extent[3], s.y[n]);
        fast = Math.max(fast, s.vx[n] * s.vx[n] + s.vy[n] * s.vy[n]);
      }
    });
    gl.bindTexture(gl.TEXTURE_2D, nodeTex.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, nodeTex.height, gl.RGBA, gl.FLOAT, d);
    return Math.sqrt(fast);
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (['*', 'size', 'font', 'text', 'seed'].some((k) => changed.has(k))) {
        if (changed.has('font')) bodies.clear(); // the web font has arrived: what we have was cut from a fallback
        arrange();
        upload();
      }
      return Math.max(1, places.length);
    },
    onInput: (t) => sim?.forget(t),
    grab(x, y) {
      if (!world || !shown) return false;
      const [X, Y] = pick(x, y, shownAt);
      return Y > shown.slab + shown.slope * X - 0.05 || world.reach(shown, X, Y) < PRESS_CATCH;
    },
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      wakeWorld();
      // Past the hold, either the exit plays or a visitor's take goes on; they are different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold); }
      const state = sim!.at(clock);
      shown = state;
      shownAt = t;
      const lead = clock - Math.floor(clock / PRESS_DT + 1e-6) * PRESS_DT;
      const speed = pose(state, world!);

      const cam = camera(t);
      // The moment the load goes, whoever holds the camera feels it.
      if (state.load > 0 && state.since < 1) cam.eye[1] += 0.02 * state.load * Math.exp(-state.since * 9) * Math.sin(state.since * 46);
      const lamp = (o.light * Math.PI) / 180;
      let L = [Math.sin(lamp) * 1.1, 0.84, 0.6 * Math.cos(lamp) + 0.12];
      const size = Math.hypot(...L);
      L = L.map((v) => v / size);

      const clear = rgba(o.ground)[3] < 0.5;
      const open = o.shutter / 360 / 24;
      const W = g.canvas.width, H = g.canvas.height;
      const slabAt = state.slab + state.slabV * lead;

      /* near-by maps */
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      const frame = [-room.half - 0.3, -0.3, room.half * 2 + 0.6, Math.max(room.top, extent[3]) + 0.6];
      const fine = Math.min(110, (still ? 420 : 216) / Math.max(frame[2], frame[3]));
      near.forEach((m, i) => {
        const w = Math.max(4, Math.round((frame[2] * fine) / (i > 1 ? 2 ** (i - 1) : 1))), h = Math.max(4, Math.round((frame[3] * fine) / (i > 1 ? 2 ** (i - 1) : 1)));
        g.resize(m, w, h);
        if (i) g.resize(spare[i], w, h);
      });
      g.begin(near[0]);
      if (mesh) {
        front.use({ nodes: nodeTex, lag: lead, thick: o.thickness, plump: o.plump, frame });
        gl.bindVertexArray(mesh.vao);
        gl.drawElements(gl.TRIANGLES, faces, gl.UNSIGNED_INT, 0);
        gl.bindVertexArray(null);
      }
      [0.022, 0.07, 0.2].forEach((sigma, i) => {
        const k = sigma / 1.9;
        g.begin(spare[i + 1]); blur.use({ src: near[i], dir: [k / frame[2], 0] }); g.draw();
        g.begin(near[i + 1]); blur.use({ src: spare[i + 1], dir: [0, k / frame[3]] }); g.draw();
      });

      const blurEm = speed * open;
      const blurPx = blurEm * (H / tall);
      const moving = o.shutter >= 1 && blurPx >= 1.5;
      const samples = moving && still ? (quality > 0.8 ? Math.round(clamp(blurPx / 2, 6, 14)) : 4) : 1;
      const smeared = moving && !still && g.half;
      const lens = [tall / wide / TAN, 1 / TAN, tall / H];

      /* where on screen there is any foam at all */
      const pad = 0.12 + blurEm * 0.6;
      let x0 = 1, y0 = 1, x1 = -1, y1 = -1;
      if (extent[2] > extent[0]) {
        for (const X of [extent[0] - pad, extent[2] + pad]) for (const Y of [extent[1] - pad, extent[3] + pad]) for (const Z of [-o.thickness, 0.25]) {
          const q = [X - cam.eye[0], Y - cam.eye[1], Z - cam.eye[2]];
          const dot = (a: number[]) => a[0] * q[0] + a[1] * q[1] + a[2] * q[2];
          const w = dot(cam.f), u = (dot(cam.r) * lens[0]) / w, v = (dot(cam.u) * lens[1]) / w;
          x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
        }
      }
      const cut = (v: number, full: number, up: boolean) => Math.max(0, Math.min(full, (up ? Math.ceil : Math.floor)((v * 0.5 + 0.5) * full)));
      const bx = cut(x0, W, false), by = cut(y0, H, false), bw = cut(x1, W, true) - bx, bh = cut(y1, H, true) - by;

      film.expose(t, 0, 1, (_, target) => {
        const shared = {
          near1: near[1], near2: near[2], near3: near[3], noise, folds, frame, steel: [room.half, PROUD, slabAt, state.slope], toLight: L, eye: cam.eye,
          camR: cam.r, camU: cam.u, camF: cam.f, lens, ground: clear ? [0.45, 0.45, 0.45] : linear(o.ground).slice(0, 3), slab: linear(o.slab).slice(0, 3), white: linear(o.letter).slice(0, 3),
          span: Math.max(room.half, room.top * 0.62), shade: o.shadow, back: o.thickness + 0.03,
        };
        // Behind the slab nobody sees the slot, and below it there is no slab: each is drawn only where it shows.
        const onGlass = (x: number, y: number) => {
          const q = [x - cam.eye[0], y - cam.eye[1], PROUD - cam.eye[2]];
          const dot = (a: number[]) => a[0] * q[0] + a[1] * q[1] + a[2] * q[2];
          const w = dot(cam.f);
          return [((dot(cam.r) * lens[0]) / w * 0.5 + 0.5) * W, ((dot(cam.u) * lens[1]) / w * 0.5 + 0.5) * H];
        };
        const spill = Math.abs(state.slabV) * open;
        const edges = [-room.half, room.half].map((x) => onGlass(x, slabAt + state.slope * x)), lifted = [-room.half, room.half].map((x) => onGlass(x, slabAt + spill + 4));
        const slabLow = clamp(Math.floor(Math.min(edges[0][1], edges[1][1]) - 2 - (spill * H) / tall), 0, H);
        const slabHigh = clamp(Math.ceil(Math.max(edges[0][1], edges[1][1]) + 2 + (spill * H) / tall), 0, H);
        const slabLeft = clamp(Math.ceil(Math.max(edges[0][0], lifted[0][0]) + (0.03 * H) / tall), 0, W), slabRight = clamp(Math.floor(Math.min(edges[1][0], lifted[1][0]) - (0.03 * H) / tall), 0, W);
        gl.enable(gl.SCISSOR_TEST);
        slot.use({ ...shared, solid: clear ? 0 : 1 });
        for (const [x, y, w, h] of [[0, 0, W, slabHigh], [0, slabHigh, slabLeft, H - slabHigh], [slabRight, slabHigh, W - slabRight, H - slabHigh]]) if (w > 0 && h > 0) { gl.scissor(x, y, w, h); g.draw(); }
        gl.disable(gl.SCISSOR_TEST);
        if (mesh && tiles && bw > 0 && bh > 0) {
          g.resize(layer, W, H);
          if (samples > 1) { g.resize(sum, W, H); g.begin(sum); }
          if (finest) sizeStage(W, H, finest);
          gl.enable(gl.SCISSOR_TEST);
          gl.scissor(bx, by, bw, bh);
          for (let i = 0; i < samples; i++) {
            const moment = samples > 1 ? ((i + 0.5) / samples - 0.5) * open : 0;
            gl.bindFramebuffer(gl.FRAMEBUFFER, finest ? stage : layer.fbo);
            gl.viewport(0, 0, W, H);
            gl.clearColor(0, 0, 0, 0);
            gl.clearDepth(1);
            gl.depthMask(true);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            if (finest) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); }
            foam.use({
              ...shared, nodes: nodeTex, lag: lead + moment, thick: o.thickness, plump: o.plump, grain: o.grain, gloss: 0.9 - Math.min(1, o.grain * 3), tiles, tilesSize: [tiles.width, tiles.height, 1 / em],
            });
            gl.bindVertexArray(mesh.vao);
            gl.drawElements(gl.TRIANGLES, faces, gl.UNSIGNED_INT, 0);
            // Side walls that face away would only fight with the rim of the front for the same pixels.
            gl.enable(gl.CULL_FACE);
            gl.cullFace(gl.FRONT);
            gl.drawElements(gl.TRIANGLES, mesh.count - faces, gl.UNSIGNED_INT, faces * 4);
            gl.disable(gl.CULL_FACE);
            gl.bindVertexArray(null);
            gl.disable(gl.DEPTH_TEST);
            if (finest) {
              gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
              gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, layer.fbo);
              gl.blitFramebuffer(bx, by, bx + bw, by + bh, bx, by, bx + bw, by + bh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
            }
            if (samples > 1) {
              g.begin(sum, null);
              g.blend('add');
              copy.use({ src: layer, weight: 1 / samples });
              g.draw();
              g.blend('off');
            }
          }
          // The slot does not move, so it is drawn once and the blurred letters are laid over it.
          g.begin(target as Target, null);
          g.blend('over');
          if (smeared) smear.use({ ...shared, src: layer, open, taps: quality > 0.8 ? 12 : quality > 0.4 ? 8 : 5 });
          else copy.use({ src: samples > 1 ? sum : layer, weight: 1 });
          g.draw();
          gl.disable(gl.SCISSOR_TEST);
        }
        g.begin(target as Target, null);
        g.blend('over');
        gl.enable(gl.SCISSOR_TEST);
        // The working edge has all the detail and is a narrow strip; the sheet above it is cheap.
        const bandTop = Math.min(H, slabHigh + Math.ceil(((0.06 + spill) * H * 1.2) / tall));
        plate.use({ ...shared, travel: spill, band: 1 });
        gl.scissor(0, slabLow, W, Math.max(0, bandTop - slabLow));
        g.draw();
        plate.use({ band: 0 });
        gl.scissor(0, bandTop, W, H - bandTop);
        g.draw();
        gl.disable(gl.SCISSOR_TEST);
        g.blend('off');
      });
    },
    dispose: () => g.dispose(),
  };
}

const press = define({
  id: 'press',
  params,
  score,
  mount,
  poster: 0.48,
  ratio: 0.5625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3,
  say: (o) => o.text,
});

export type PressOptions = NonNullable<Parameters<typeof press>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { press };
