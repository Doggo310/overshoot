/**
 * 密碼輪  Digits
 * 一根軸上的鋼輪就是驗證碼欄位；六輪排齊，插銷才穿得過去。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { digits } from './digits';
 *   const piece = digits('#stage', { value: '407318' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 digits.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={digits} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 3:1。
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
 * 軌道　typed 輸入、answer 開／錯／對、finger 手指撥輪、along 鏡頭跟到第幾輪、zoom 全景、orbit 鏡頭環繞、light 燈的角度、throw 甩開
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 用在簡訊驗證碼、PIN、取件碼。直接打、整段貼上、用手指撥都可以；值是目前排好的數字，沒填完就比較短。
 * · 六位至少給 360×120，四位 300×100；更窄時字輪會跟著變小。
 * · 填滿後由網頁檢查，再把 state 設成 right 或 wrong；使用者開始重打時設回 open。
 * · 「錯誤後清空」打開時，字輪會自己轉回空白，值也變成空字串。
 *
 * 選項
 *   value        '407318'              文字，最多 8 字           號碼：只收數字；還沒填的位數是空白面
 *   length       6                     4–8 位                    位數
 *   state        'open'                open | wrong | right      驗證結果：由網頁設定；錯誤時頂兩下，正確時插銷穿過
 *   clear        true                  true | false              錯誤後清空：關閉時保留原本的號碼，讓人只改一位
 *   live         false                 true | false              操作模式：關掉示範，靜止等人操作；放進產品時打開
 *   disabled     false                 true | false              停用：顯示目前的值，但不能操作
 *   name         ''                    文字                      表單名稱：填了之後，外層 <form> 送出時會帶上目前的值
 *   label        '驗證碼'              文字，最多 24 字          名稱：螢幕報讀器唸的名稱
 *   font         字重與字體名稱                                  字體
 *                '700 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   metal        '#dcdee0'             顏色                      字輪：數字自動取黑或白
 *   accent       '#f0240a'             顏色                      插銷與游標
 *   ground       '#0a0a0a'             顏色或 'transparent'      面板：透明時只留下字輪
 *   scale        1                     0.8–1.3 ×                 字輪大小：越大，數字越大，露出的上下鄰面越少
 *   knurl        7                     0–14 齒                   滾花：每一面旁邊的直紋數，0 = 光面
 *   click        0.7                   0–1                       定位力道：每一格卡住和回彈的程度
 *   angle        -36                   -40–40 °                  機位角度：示範停下時從哪一側看；操作時永遠是正面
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

/** Build a demo pass from a few poses: [time, x, y, down]. Fills in eased motion at 60 samples/s. */
function gesture(poses: readonly (readonly [number, number, number, boolean])[]): Touch[] {
  const out: Touch[] = [];
  for (let i = 0; i < poses.length; i++) {
    const [t0, x0, y0, d0] = poses[i];
    const next = poses[i + 1];
    if (!next) {
      out.push({ t: t0, x: x0, y: y0, down: d0, over: d0 });
      break;
    }
    const [t1, x1, y1] = next;
    for (let t = t0; t < t1 - 1e-4; t += 1 / 60) {
      const p = (t - t0) / (t1 - t0);
      const s = p * p * p * (p * (p * 6 - 15) + 10); // minimum-jerk: how a hand actually moves
      out.push({ t, x: x0 + (x1 - x0) * s, y: y0 + (y1 - y0) * s, down: d0, over: true });
    }
  }
  return out;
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

/* ======================================================================= pieces/digits/figures */

/** Faces round a wheel: ten figures and one left blank. */
const DIGITS_FACES = 11;
/** The angle from one face to the next, and half of it. */
const DIGITS_STEP = (2 * Math.PI) / DIGITS_FACES;
/** Half the height of a face, in wheel radii (the radius reaches the edge between two faces). */
const DIGITS_HALF = Math.sin(DIGITS_STEP / 2);

/**
 * The strip that goes round a wheel. `edge` is the distance to the outline of the figure (one read, sharp at any
 * size); `sum` is the ink above each texel, so the ink that went by while the shutter was open costs two reads.
 */
interface FigureStrip { width: number; height: number; edge: Float32Array; sum: Float32Array }

function figureStrip(font: string, faceWidth: number): FigureStrip {
  const cell = 176;
  const width = Math.round((cell * faceWidth) / (2 * DIGITS_HALF));
  const height = cell * DIGITS_FACES;
  const edge = new Float32Array(width * height);
  const sum = new Float32Array(width * (height + 1));
  const probe = 200;
  const pen = measurer(font, probe);
  const boxes = Array.from({ length: 10 }, (_, d) => pen.measureText(String(d)));
  const rise = Math.max(1, ...boxes.map((m) => m.actualBoundingBoxAscent));
  const drop = Math.max(0, ...boxes.map((m) => m.actualBoundingBoxDescent));
  const wide = Math.max(1, ...boxes.map((m) => m.actualBoundingBoxRight + m.actualBoundingBoxLeft));
  // All ten share one size and one baseline.
  const k = Math.min((cell * 0.76) / (rise + drop), (width * 0.86) / wide);
  // Measured at twice the size and averaged: a distance taken from a few grey pixels wobbles along slanted edges.
  const c = document.createElement('canvas');
  const W = (c.width = width * 2);
  const H = (c.height = cell * 2);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.font = fontAt(font, probe * k * 2);
  const ink = new Uint8ClampedArray(W * H);
  for (let d = 0; d < DIGITS_FACES; d++) {
    ctx.clearRect(0, 0, W, H);
    const m = boxes[d];
    if (m) ctx.fillText(String(d), W / 2 - (m.actualBoundingBoxRight - m.actualBoundingBoxLeft) * k, H / 2 + (rise - drop) * k);
    const px = ctx.getImageData(0, 0, W, H).data;
    for (let i = 0; i < ink.length; i++) ink[i] = px[i * 4 + 3];
    const sd = m ? distanceField({ data: ink, width: W, height: H }) : null;
    const unit = (2 * DIGITS_HALF) / H / 4; // texels to wheel radii, for a sum of four
    for (let y = 0; y < cell; y++) for (let x = 0; x < width; x++) {
      const i = (y * W + x) * 2;
      const at = (d * cell + y) * width + x;
      edge[at] = sd ? Math.max(-0.2, Math.min(0.2, (sd[i] + sd[i + 1] + sd[i + W] + sd[i + W + 1]) * unit)) : 0.2;
      sum[at + width] = sum[at] + (ink[i] + ink[i + 1] + ink[i + W] + ink[i + W + 1]) / 1020 / cell; // in faces
    }
  }
  return { width, height, edge, sum };
}

/** Angles across, softness down: what a steel surface sees round the shaft. First number the soft box, second everything else. */
const DIGITS_LIGHT = { wide: 512, rows: 24, least: 0.02, most: 2.6 };
const box = (a: number, from: number, to: number, soft0: number, soft1: number) => {
  const up = Math.min(1, Math.max(0, (a - from) / soft0));
  const down = Math.min(1, Math.max(0, (to - a) / soft1));
  return up * up * (3 - 2 * up) * down * down * (3 - 2 * down);
};
function lightTable(): Float32Array {
  const { wide: W, rows, least, most } = DIGITS_LIGHT;
  const out = new Float32Array(W * rows * 2);
  const src = [new Float32Array(W), new Float32Array(W)];
  for (let i = 0; i < W; i++) {
    const a = ((i + 0.5) / W) * 2 * Math.PI - Math.PI;
    // One large box above the lens: long feathered foot, hard upper edge.
    src[0][i] = box(a, -0.62, 0.6, 0.75, 0.05);
    // A long strip behind the top, a thin one at the floor, and a room that is not quite black.
    src[1][i] = box(a, 1.75, 2.1, 0.08, 0.04) * 1.5 + box(a, -1.62, -1.38, 0.05, 0.1) * 0.42 + 0.022;
  }
  for (let r = 0; r < rows; r++) {
    const s = least * (most / least) ** (r / (rows - 1));
    const reach = Math.max(1, Math.min(W / 2 - 1, Math.round((s / (2 * Math.PI)) * W)));
    for (let c = 0; c < 2; c++) for (let i = 0; i < W; i++) {
      let sum = 0;
      let all = 0;
      const jump = Math.max(1, Math.floor(reach / 24));
      for (let k = -reach; k <= reach; k += jump) {
        const w = 1 - Math.abs(k) / (reach + 1);
        sum += src[c][(i + k + W) % W] * w;
        all += w;
      }
      out[(r * W + i) * 2 + c] = sum / all;
    }
  }
  return out;
}

/* ======================================================================== pieces/digits/shader */

/** Most wheels on the shafts, and most shafts (a tall stage gets two). */
const DIGITS_MAX = 8;
/** Widest blur of the lens, as a fraction of the picture's height. */
const DIGITS_BOKEH = 0.045;
/** Along the shaft, in wheel radii: the faces, the seam, the milled collar, the gap to the next wheel. */
const DIGITS_PART = { face: 0.48, seam: 0.012, collar: 0.096, gap: 0.044 };
const DIGITS_PITCH = DIGITS_PART.face + DIGITS_PART.seam + DIGITS_PART.collar + DIGITS_PART.gap;

/** Row of the light table for a softness, 0..1. */
const row = (s: number) => {
  const { least, most, rows } = DIGITS_LIGHT;
  return ((Math.max(0, Math.min(1, Math.log(s / least) / Math.log(most / least))) * (rows - 1) + 0.5) / rows).toFixed(5);
};
const f = (x: number) => (Number.isInteger(x) ? `${x}.0` : String(x));

/**
 * Eleven-sided steel wheels on a shaft behind a slot in a black plate, traced ray by ray without marching:
 * every part is a plane or a cylinder. Lengths are in wheel radii, x along the shaft, the viewer at +z.
 * Nothing here is sampled over time to blur a spinning wheel: the ink that went by is read from a running
 * sum, and the light a turning face swept through is one read from a softer row of the light table.
 */
const digitsFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
#define WHEELS ${DIGITS_MAX}
in vec2 uv;
out vec4 o;                    // linear colour; alpha: 0..0.4 = size of the lens blur, 1 = nothing there
uniform sampler2D edgeMap;     // distance to the outline of the figures
uniform sampler2D sumMap;      // ink above each texel
uniform sampler2D lights;      // light round the shaft: angle, softness
uniform vec2 strip;
uniform vec2 res, jitter;
uniform vec3 eye;
uniform mat3 view3;            // right, up, forward
uniform float fov, focus, lens;
uniform vec4 wheels[WHEELS];   // left edge, figure at the front, faces that went by, lift of the ball
uniform vec4 rows[2];          // height of the shaft, first and last edge of its wheels, first wheel
uniform vec4 bolts[2];         // tip, its travel while the shutter was open
uniform float lines, slot, plateZ, jog, teeth;
uniform vec4 caret;            // x, y, half width, how red
uniform vec4 key;              // angle of the box round the shaft, strength, where the pool lies, its reach
uniform float power, clearGround, pale; // pale: a light plate needs a light room
uniform vec3 metal, inkTint, accent, ground;
${glslKit}
const float PI = 3.14159265;
const float STEP = 2.0 * PI / ${f(DIGITS_FACES)};
const float HALF = 0.28173256;               // half a face
const float FLAT = 0.95949297;               // from the shaft to the middle of a face
const float FACE = ${f(DIGITS_PART.face)}, SEAM = ${f(DIGITS_PART.seam)}, COLLAR = ${f(DIGITS_PART.collar)}, GAP = ${f(DIGITS_PART.gap)};
const float RIM = 0.972;                     // the collar
const float CUT = 0.030;                     // half width of the channel milled along every edge
const float ROD = 0.031, RODAT = 0.988;
const float BALL = 0.043;
const float BEVEL = 0.009;

float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float soft21(vec2 p) {
  vec2 c = floor(p), w = p - c;
  w *= w * (3.0 - 2.0 * w);
  return mix(mix(h21(c), h21(c + vec2(1.0, 0.0)), w.x), mix(h21(c + vec2(0.0, 1.0)), h21(c + vec2(1.0, 1.0)), w.x), w.y);
}
/* Fine rings left by the lathe. They fade out where a pixel is wider than they are. */
float turned(float x, float px) {
  float s = 0.0, q = 90.0;
  for (int i = 0; i < 2; i++) {
    float a = 1.0 - smoothstep(0.2, 0.8, px * q);
    float at = x * q + 31.7 * float(i), c = floor(at), w = at - c;
    s += a * (mix(h11(c), h11(c + 1.0), w * w * (3.0 - 2.0 * w)) - 0.5);
    q *= 3.7;
  }
  return s;
}
/* Softness to a row of the light table. Fixed ones are worked out beforehand. */
float rowOf(float s) {
  float v = clamp(log(max(s, ${f(DIGITS_LIGHT.least)}) / ${f(DIGITS_LIGHT.least)}) / ${f(Math.log(DIGITS_LIGHT.most / DIGITS_LIGHT.least))}, 0.0, 1.0);
  return (v * ${f(DIGITS_LIGHT.rows - 1)} + 0.5) / ${f(DIGITS_LIGHT.rows)};
}
/* What a surface sees at angle a round the shaft: the box, and the rest of the studio. */
vec2 seen(float a, float at) { return textureLod(lights, vec2((a - key.x) * 0.15915494 + 0.5, at), 0.0).rg; }
float shine(float a, float at) { vec2 l = seen(a, at); return l.x * key.y + l.y + pale * 0.16; }
/* Every lamp has an end. */
float pool(float x) { float d = (x - key.z) / key.w; return mix(1.0 / (1.0 + d * d), 1.0, pale * 0.6); }
/* Light on something matt. */
float lamp(float a) { return max(0.0, cos(a - 0.55 - key.x)) * 0.8 * power + 0.03 + 0.25 * pale; }

/* Share of the stretch a..b (in faces) taken by the channels at the whole numbers. */
float cutSum(float u, float w) { float k = floor(u + 0.5); return k * 2.0 * w + clamp(u - k + w, 0.0, 2.0 * w); }

float sumAt(vec2 p) {
  float turn = floor(p.y / strip.y);
  p.y -= turn * strip.y;
  p.x = clamp(p.x - 0.5, 0.0, strip.x - 1.001);
  ivec2 i = ivec2(p);
  vec2 w = p - vec2(i);
  int x1 = min(i.x + 1, int(strip.x) - 1), y1 = min(i.y + 1, int(strip.y));
  float a = mix(texelFetch(sumMap, i, 0).r, texelFetch(sumMap, ivec2(x1, i.y), 0).r, w.x);
  float b = mix(texelFetch(sumMap, ivec2(i.x, y1), 0).r, texelFetch(sumMap, ivec2(x1, y1), 0).r, w.x);
  float whole = turn == 0.0 ? 0.0 : texelFetch(sumMap, ivec2(i.x, int(strip.y)), 0).r;
  return mix(a, b, w.y) + turn * whole;
}
float edgeAt(float lx, float u) { return textureLod(edgeMap, vec2(lx, fract(u / ${f(DIGITS_FACES)})), 0.0).r; }

/* The band of eleven faces. */
vec3 faceShade(vec3 ro, vec3 rd, vec4 w, vec3 at, float phi, float view, float px, float x0) {
  float gone = w.z;
  float u = w.y + 0.5 - phi / STEP;
  float cell = floor(u), c = 0.0, l = 0.0, t = 0.0;
  vec2 q = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    c = (w.y - cell) * STEP;
    vec2 n = vec2(sin(c), cos(c));
    t = (FLAT - dot(ro.yz, n)) / min(dot(rd.yz, n), -0.02);
    q = ro.yz + rd.yz * t;
    l = q.x * n.y - q.y * n.x;
    cell += l > HALF ? -1.0 : l < -HALF ? 1.0 : 0.0;
  }
  c = (w.y - cell) * STEP;
  l = clamp(l, -HALF, HALF);
  float v = 0.5 - l / (2.0 * HALF);
  u = cell + v;
  // Turning fast, the edges blur into a cylinder.
  float round1 = smoothstep(0.25, 1.1, gone);
  float an = mix(c + l * 0.34, phi, round1);
  float facing = max(cos(an - view), 0.12);
  float tall = px / facing;                            // the pixel on the face
  float x = ro.x + rd.x * t, lx = (x - x0) / FACE;
  float run = tall / (2.0 * HALF) + gone;              // faces under this pixel while the shutter was open

  // Steel
  float seed = x0 * 7.31;
  float marks = turned(x + seed, px) * smoothstep(0.1, 0.5, facing);
  float still = 1.0 - smoothstep(0.02, 0.3, gone);
  float wear = soft21(vec2((x + seed) * 7.0, u * 1.7 + seed)) - 0.5;
  float rough = 0.10 + 0.05 * wear * still + min(gone, 1.0) * STEP * 1.6;
  rough = rowOf(rough);
  float ar = 2.0 * an - view + (marks * 0.10 + wear * 0.05) * still;
  float bright = shine(ar, rough) * 0.72 + shine(ar, ${row(0.75)}) * 0.28;
  bright *= 1.0 + marks * 0.30;
  float fres = pow(1.0 - facing, 5.0);
  vec3 tint = max(metal, vec3(0.05)) + (1.0 - metal) * fres * 0.7;
  vec3 col = tint * bright;
  // Chamfers beside the band, one towards each neighbour.
  float side = min(x - x0, x0 + FACE - x);
  float lip = clamp((BEVEL - side) / px + 0.5, 0.0, 1.0);
  if (lip > 0.0) col = mix(col, tint * (shine(ar, ${row(0.6)}) * (x - x0 < 0.2 ? 0.45 : 1.25)), lip);

  // Figures: cut with a tapered tool, floor filled with black.
  float ink = 0.0;
  if (gone < 0.012) {
    float sd = edgeAt(lx, u);
    float wide = mix(px, tall, 0.5) + gone * 2.0 * HALF;
    ink = clamp(0.5 - sd / wide, 0.0, 1.0);
    if (ink > 0.0) {
      float wall = 0.0105;
      float floor1 = clamp(0.5 - (sd + wall) / wide, 0.0, 1.0);
      vec3 paint = inkTint * lamp(an) + 0.012 * bright;
      vec3 cut = paint;
      if (floor1 < 1.0) {
        vec2 g = vec2(edgeAt(lx + 0.012 / FACE, u) - edgeAt(lx - 0.012 / FACE, u), edgeAt(lx, u - 0.021) - edgeAt(lx, u + 0.021));
        g /= max(length(g), 0.004);
        // The wall leans towards the inside of the stroke.
        float aw = 2.0 * (an - g.y * 0.62) - view;
        cut = tint * (shine(aw, ${row(0.35)}) * 0.9 + 0.015) * (0.75 - 0.35 * g.x);
      }
      col = mix(col, mix(cut, paint, floor1), ink);
    }
  }
  if (gone >= 0.012) {
    float from = u - run * 0.5, to = u + run * 0.5;
    float cells = strip.y / ${f(DIGITS_FACES)};
    ink = clamp((sumAt(vec2(lx * strip.x, to * cells)) - sumAt(vec2(lx * strip.x, from * cells))) / run, 0.0, 1.0);
    col = mix(col, inkTint * lamp(an) + 0.012 * bright, ink);
  }

  // The channel between two faces.
  float wd = CUT / (2.0 * HALF);
  float cut = clamp((cutSum(u + run * 0.5, wd) - cutSum(u - run * 0.5, wd)) / run, 0.0, 1.0);
  if (cut > 0.002) {
    float d = v > 0.5 ? (1.0 - v) : -v;                // faces from the edge: above it positive
    float s = clamp(d / wd, -1.0, 1.0);
    float ac = mix(phi - s * 1.05, phi, smoothstep(0.03, 0.2, gone));
    float hollow = 0.16 + 0.75 * s * s;
    vec3 groove = tint * shine(2.0 * ac - view, rowOf(0.30 + min(gone, 1.0))) * hollow;
    col = mix(col, groove, cut);
  }
  return col;
}

/* The milled collar: straight teeth, in step with the faces. */
vec3 collarShade(vec4 w, float phi, float view, float px, float x) {
  float gone = w.z, u = w.y + 0.5 - phi / STEP;
  float facing = max(cos(phi - view), 0.15), run = px / facing / STEP + gone;
  float lum = 0.0;
  if (teeth < 0.5) {
    lum = shine(2.0 * phi - view + turned(x * 1.7 + 5.0, px) * 0.12, ${row(0.16)});
  } else {
    float wide = min(run * teeth, 1.0);
    for (int i = 0; i < 3; i++) {
      float ph = u * teeth + (float(i) - 1.0) * wide * 0.36;
      float s = sin(ph * 2.0 * PI), k = cos(ph * 2.0 * PI);
      float a = phi + s * 0.52;
      lum += shine(2.0 * a - view, ${row(0.22)}) * (0.62 + 0.38 * k) / 3.0;
    }
  }
  float wd = CUT / (2.0 * HALF);
  float cut = clamp((cutSum(u + run * 0.5, wd) - cutSum(u - run * 0.5, wd)) / run, 0.0, 1.0);
  float d = fract(u + 0.5) - 0.5, s = clamp(-d / wd, -1.0, 1.0);
  lum = mix(lum * 0.86, shine(2.0 * (phi - s * 1.0) - view, ${row(0.4)}) * (0.12 + 0.6 * s * s), cut);
  return max(metal, vec3(0.05)) * lum;
}

void main() {
  vec2 q = ((gl_FragCoord.xy + jitter) * 2.0 - res) / res.y;
  vec3 ro = eye;
  vec3 fw = view3[2];
  vec3 rd = normalize(view3 * vec3(q, fov));
  float cone = 2.0 / res.y / fov;
  float slide = jog;

  // Which shaft? One pixel can only ever see one of them.
  float yMid = ro.y + rd.y * (0.9 - ro.z) / rd.z;
  int r = lines > 1.5 && abs(yMid - rows[1].x) < abs(yMid - rows[0].x) ? 1 : 0;
  vec4 row = rows[r];
  vec3 rl = vec3(ro.x, ro.y - row.x, ro.z);
  float view = atan(-rd.y, -rd.z);

  float tp = (plateZ - ro.z) / rd.z;
  vec3 pp = rl + rd * tp;
  float pxp = tp * cone;
  // The slot in the plate, with small round corners.
  vec2 mid = vec2((row.y + row.z) * 0.5, 0.0), size = vec2((row.z - row.y) * 0.5 + 0.105, slot);
  vec2 e = abs(pp.xy - mid) - size + 0.05;
  float hole = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - 0.05;

  vec3 col = vec3(0.0);
  float t = tp, seenAny = 1.0;

  /* ---- the plate ---- */
  float plate = clamp(0.5 + hole / pxp, 0.0, 1.0);
  if (plate > 0.0) {
    float below = -pp.y - slot;                        // how far under the slot
    float grain = pxp < 0.004 ? (soft21(pp.xy * 330.0) - 0.5) * 0.6 * (1.0 - smoothstep(0.0012, 0.004, pxp)) : 0.0;
    float fall = pool(pp.x);
    float side = smoothstep(size.x + 0.5, size.x, abs(pp.x - mid.x));
    float dim = 1.0 - 0.55 * exp(-max(hole, 0.0) * 9.0) * mix(0.35, 1.0, smoothstep(-0.1, 0.1, below)) * side;
    float sheen = seen(-view + grain * 0.5, ${row(1.25)}).x * key.y * 0.034 * (1.0 - pale) * exp(-abs(pp.y + 0.2) * 0.35);
    col = (ground * (lamp(0.0) * 1.35 + pale * 0.25) * (1.0 + grain * 0.35) + sheen * (1.0 + grain)) * mix(fall, 1.0, 0.25) * dim;
    // The bolt runs a little above the plate and throws its shade on it.
    float under = smoothstep(0.07, 0.01, abs(pp.y + HALF * RODAT + 0.055)) * clamp((bolts[r].x - pp.x) / 0.06 + 0.5, 0.0, 1.0) * step(pp.x, mid.x);
    col *= 1.0 - 0.75 * under;
    // Chamfer of the slot.
    float ch = clamp((0.016 - abs(hole - 0.008)) / pxp, 0.0, 1.0) * step(-0.004, hole);
    if (ch > 0.0) {
    vec2 out2 = e.x > e.y ? vec2(sign(pp.x - mid.x), 0.0) : vec2(0.0, sign(pp.y));
    float ac = -out2.y * 0.8;
    float edge = shine(2.0 * ac - view, ${row(0.7)}) * mix(0.35, 0.12, abs(out2.x)) * fall;
    col = mix(col, ground * lamp(ac) + vec3(edge) * mix(0.35, 0.8, pale), ch);
    }
    // The rail and what runs in it: the place where the next figure goes.
    vec2 c = vec2(pp.x - caret.x, pp.y + row.x - caret.y);
    float rail = abs(pp.y + slot + 0.105) - 0.007;
    float along = abs(pp.x - mid.x) - size.x + 0.105;
    col *= 1.0 - 0.8 * clamp(0.5 - max(rail, along) / pxp, 0.0, 1.0);
    if (caret.z > 0.0 && abs(c.x) < caret.z + 0.1 && abs(c.y) < 0.1) {
      vec2 k = abs(c) - vec2(caret.z, 0.027);
      float d = max(k.x, k.y);
      float drop = max(abs(c.x) - caret.z, abs(c.y + 0.022) - 0.030);
      col *= 1.0 - 0.7 * smoothstep(0.03, -0.01, drop);
      float on = clamp(0.5 - d / pxp, 0.0, 1.0);
      float rim = smoothstep(0.010, 0.0, abs(c.y - 0.022));
      vec3 dark = metal * 0.05 * (0.6 + 0.8 * rim);
      vec3 red = accent * (lamp(0.25) * 1.05 + 0.12) * (0.92 + 0.5 * rim) + 0.05 * rim;
      col = mix(col, mix(dark, red, caret.w) * mix(fall, 1.0, 0.7), on);
    }
  }
  seenAny = clearGround > 0.5 ? 1.0 - plate : 1.0;
  if (clearGround > 0.5) {
    vec2 k = abs(vec2(pp.x - caret.x, pp.y + row.x - caret.y)) - vec2(caret.z, 0.027);
    seenAny = max(seenAny, clamp(0.5 - max(k.x, k.y) / pxp, 0.0, 1.0) * step(0.001, caret.z));
  }

  /* ---- the wheels ---- */
  float A = dot(rd.yz, rd.yz), B = dot(rl.yz, rd.yz), H = B * B - A * (dot(rl.yz, rl.yz) - 1.0);
  if (H > 0.0) {
    float tw = (-B - sqrt(H)) / A;
    vec3 p = rl + rd * tw;
    float x = p.x - slide;
    vec3 local = vec3(rl.x - slide, rl.y, rl.z);
    float px = tw * cone;
    float pitch = FACE + SEAM + COLLAR + GAP;
    float first = row.y;
    float n = floor((row.z - row.y + GAP) / pitch + 0.5);
    float i = clamp(floor((x - first + GAP * 0.5) / pitch), 0.0, n - 1.0);
    vec4 w = wheels[int(row.w + i + 0.5)];
    float x0 = w.x, xc = x0 + FACE + SEAM, x1 = xc + COLLAR;
    float phi = atan(p.y, p.z);
    vec3 skin = vec3(0.0);
    bool open1 = tw < tp || hole < pxp;                // in front of the plate, or in its slot
    float tHit = tw;
    // Strips along the shaft, each by the share of the pixel it covers.
    vec4 cov = clamp((x - vec4(x0, x0 + FACE, xc, x1)) / px + 0.5, 0.0, 1.0);
    float cFace = cov.x - cov.y, cSeam = cov.y - cov.z, cCollar = cov.z - cov.w, cOpen = 1.0 - cov.x + cov.w;
    if (cFace > 0.003) skin += faceShade(local, rd, w, p, phi, view, px, x0) * cFace;
    if (cSeam > 0.003) skin += metal * 0.02 * cSeam;
    if (cCollar > 0.003) {
      vec3 cl = collarShade(w, phi, view, px, x);
      float side = min(x - xc, x1 - x);
      cl = mix(cl, metal * shine(2.0 * phi - view, ${row(0.7)}) * 1.1, clamp((BEVEL - side) / px + 0.5, 0.0, 1.0) * 0.7);
      skin += cl * cCollar;
    }
    float covered = 1.0;
    if (cOpen > 0.003) {
      // Down the gap: the flank of a wheel, or the shaft.
      vec3 deep = vec3(0.0);
      float wall = x < x0 ? (rd.x > 0.0 ? x0 : x0 - GAP) : (rd.x > 0.0 ? x1 + GAP : x1);
      bool past = (x < x0 && rd.x < 0.0 && i < 0.5) || (x > x1 && rd.x > 0.0 && i > n - 1.5);
      float ts = abs(rd.x) < 1e-4 || past ? 1e3 : (wall - x) / rd.x;
      vec3 h = p + rd * ts;
      float rr = length(h.yz);
      float Hs = B * B - A * (dot(rl.yz, rl.yz) - 0.36);
      float tsh = Hs > 0.0 ? (-B - sqrt(Hs)) / A - tw : 1e3;
      if (ts < tsh && rr < 1.0) {
        float a = atan(h.y, h.z);
        // A faced flank opens the light into a fan.
        float fan = shine(2.0 * a + 0.6, ${row(0.8)}) * (0.75 + 0.25 * turned(rr * 1.3, px));
        deep = metal * fan * 0.30 * exp(-(1.0 - rr) * 9.0) * smoothstep(plateZ - 0.45, plateZ + 0.05, h.z);
        tHit = tw + ts;
      } else if (tsh < 1e2) {
        vec3 s = p + rd * tsh;
        float a = atan(s.y, s.z);
        deep = metal * shine(2.0 * a - view, ${row(0.3)}) * 0.045;
        tHit = tw + tsh;
        if (hole > 0.0) covered = 1.0 - cOpen;
      } else if (hole > 0.0) covered = 1.0 - cOpen;
      bool beyond = x < first - 0.105 || x > row.z + 0.105;
      if (tHit > tp && hole > 0.0) covered = 1.0 - cOpen;
      if (beyond && !(ts < tsh && rr < 1.0 && tHit < tp)) covered = 1.0 - cOpen;
      skin += deep * cOpen;
    }
    // The lip of the plate keeps the box off the top of the wheels; at the foot it is a crease.
    float yy = p.y;
    float shade = mix(1.0, smoothstep(slot + 0.02, slot - 0.15, yy), 0.85) * mix(1.0, smoothstep(-slot - 0.01, -slot + 0.10, yy), 0.7);
    skin *= shade * mix(pool(p.x), 1.0, 0.0) * power;

    /* the bolt, in the channel under the figures */
    float rod = 0.0, tb = 1e3;
    if (abs(p.y + HALF * RODAT) < 0.13) {
    vec2 rc = vec2(-HALF, FLAT) * RODAT;
      float tip = bolts[r].x, went = abs(bolts[r].y);    // a fast tip fades over the way it went
    vec2 dir = rd.yz / sqrt(A);
    vec2 to = rc - rl.yz;
    float off = to.x * dir.y - to.y * dir.x;           // how far the ray passes from its middle
    tb = dot(to, dir) / sqrt(A);
    float xb = rl.x + rd.x * tb;
    // Its shade on the steel under it.
    float under = clamp((tip - p.x) / (0.05 + went) + 0.5, 0.0, 1.0);
    skin *= 1.0 - 0.6 * under * smoothstep(0.075, 0.0, abs(p.y - rc.x + 0.022));
    float thick = ROD * mix(clamp((tip - xb) / 0.045 + 0.35, 0.35, 1.0), 1.0, smoothstep(0.02, 0.12, went));
    rod = clamp(0.5 + (thick - abs(off)) / px, 0.0, 1.0) * clamp((tip - xb) / max(px, went) + 0.5, 0.0, 1.0);
    if (rod > 0.0) {
      float s = clamp(off / thick, -1.0, 1.0);
      float a = view - asin(s) * -1.0;
      vec3 red = accent * (lamp(a) * 0.95 + 0.10) + 0.10 * shine(2.0 * a - view, ${row(0.05)});
      red = mix(red, metal * shine(2.0 * a - view - 0.4, ${row(0.3)}), clamp((xb - tip + 0.042) / px + 0.5, 0.0, 1.0) * smoothstep(0.12, 0.02, went));
      skin = mix(skin, red * mix(pool(p.x), 1.0, 0.45) * power, rod);
      covered = max(covered, rod);
      tHit = mix(tHit, tb, rod);
    }
    }

    /* the ball that finds the channel, on its leaf spring */
    float bx = (xc + x1) * 0.5;
    if (abs(x - bx) < 0.09 && p.y > 0.12) {
      float ab = STEP * 0.5, rb = RIM + 0.012 + w.w;
      vec3 bc = vec3(bx, sin(ab) * rb, cos(ab) * rb);
      float sh = length((vec3(x, p.y + 0.030, p.z) - bc) * vec3(1.0, 1.0, 0.4));
      skin *= 1.0 - 0.75 * smoothstep(BALL * 1.7, BALL * 0.5, sh);
      // Leaf: a flat strip from under the lip down to the ball.
      vec3 leafFrom = vec3(bx, slot + 0.03, plateZ + 0.075);
      vec2 ld = leafFrom.yz - bc.yz;
      float ll = length(ld);
      ld /= ll;
      vec2 ln = vec2(-ld.y, ld.x);
      ln *= sign(ln.y);
      vec2 lo = bc.yz + ln * BALL * 0.55;
      float tl = dot(lo - local.yz, ln) / dot(rd.yz, ln);
      vec3 lh = local + rd * tl;
      float la = dot(lh.yz - lo, ld);
      float leaf = clamp(0.5 + (0.019 - abs(lh.x - bx)) / px, 0.0, 1.0) * clamp(0.5 + la / px, 0.0, 1.0) * step(la, ll);
      vec3 oc = local - bc;
      float b = dot(oc, rd), cc = dot(oc, oc);
      float miss = sqrt(max(cc - b * b, 0.0));
      float ball = clamp(0.5 + (BALL - miss) / px, 0.0, 1.0);
      if (ball > 0.0) {
        float tt = -b - sqrt(max(BALL * BALL - cc + b * b, 0.0));
        vec3 bn = normalize(oc + rd * tt);
        vec3 br = reflect(rd, bn);
        float ba = atan(br.y, br.z);
        vec3 bcol = vec3(0.86) * shine(ba, ${row(0.1)}) * smoothstep(1.0, 0.55, abs(br.x)) + 0.01;
        skin = mix(skin, bcol * pool(p.x) * power, ball);
        covered = max(covered, ball);
      }
      if (leaf > 0.0) {
        float a = atan(ln.x, ln.y);
        float lit = shine(2.0 * a - view, ${row(0.25)}) * (0.10 + 0.5 * smoothstep(0.012, 0.018, abs(lh.x - bx))) + 0.004;
        skin = mix(skin, metal * lit * mix(1.0, 0.2, smoothstep(ll - 0.08, ll, la)) * pool(p.x) * power, leaf);
        covered = max(covered, leaf);
      }
    }
    if (open1) {
      float front = tHit < tp ? 1.0 : 1.0 - plate;
      covered = max(covered * front, rod * step(tb, tp)); // the bolt runs above the plate
      col = mix(col, skin, covered);
      seenAny = max(seenAny, covered);
      if (covered > 0.5) t = tHit;
    } else if (rod > 0.0 && tb < tp) {
      col = mix(col, skin, rod * step(r > 0 ? row.y - 0.105 : -99.0, rl.x + rd.x * tb));
    }
  }

  // Circle of confusion of a real lens, as a share of the picture's height.
  float z = max(t * dot(rd, fw), 0.01);
  float blur = lens * abs(z - focus) / z * fov / (4.0 * focus);
  o = vec4(min(col, vec3(16.0)) * seenAny, seenAny < 0.02 ? 1.0 : min(blur / ${DIGITS_BOKEH.toFixed(3)}, 1.0) * 0.4);
  if (lens <= 0.0) o.a = seenAny;
}`;

/**
 * The camera: each pixel gathers over its own circle of confusion and along the way it travelled while the shutter
 * was open, then highlights roll off. The whole scene lies close to one plane, so two views of that plane give the way.
 */
const digitsLens = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 o;
uniform sampler2D scene;
uniform vec2 res;
uniform float taps, most, shift, sharp, last, fov;    // most: samples along the fastest way; sharp: no lens, alpha is coverage
uniform vec3 eye, eye0, eye1;
uniform mat3 view, view0, view1;           // right, up, forward: now, and at both ends of the exposure
uniform vec4 band;                        // height of the shafts, half the slot, how far the row slid
${glslKit}
const float MAXR = ${DIGITS_BOKEH.toFixed(3)};
vec2 sees(vec3 e, mat3 m, vec3 p) { vec3 d = (p - e) * m; return d.xy / d.z * fov; }
void main() {
  vec4 c = textureLod(scene, uv, 0.0);
  vec3 sum = c.rgb;
  float there = sharp > 0.5 ? c.a : c.a > 0.7 ? 0.0 : 1.0;
  float mine = sharp > 0.5 || c.a > 0.7 ? 0.0 : c.a / 0.4 * MAXR * res.y;
  vec2 q = (gl_FragCoord.xy * 2.0 - res) / res.y;
  vec3 d = view * vec3(q, fov);
  vec3 p = eye + d * (0.93 - eye.z) / d.z;
  float on = step(min(abs(p.y - band.x), abs(p.y - band.y)), band.z);
  vec3 slid = vec3(band.w * 0.5 * on, 0.0, 0.0);
  vec2 way = (sees(eye1, view1, p + slid) - sees(eye0, view0, p - slid)) * res.y * 0.5;
  float far = length(way);
  if (max(mine, far) > (most > 30.0 ? 0.8 : 1.2)) {
    float n = floor(max(min(taps, mine * mine + 4.0), min(far * 0.45 + 2.0, most)));
    float dice = fract(52.9829189 * fract(dot(gl_FragCoord.xy + shift * 57.0, vec2(0.06711056, 0.00583715))));
    float spin = dice * 6.2831853;
    float level = max(0.0, log2(max(mine * 2.0 / sqrt(n), far / n)));
    vec4 all = vec4(0.0);
    float weight = 0.0;
    for (int i = 0; i < 40; i++) {
      float k = float(i);
      if (k >= n) break;
      float r = sqrt((k + 0.5) / n) * mine, a = k * 2.3999632 + spin;
      float along = (k + dice) / n - 0.5;
      vec4 s = textureLod(scene, uv + (vec2(cos(a), sin(a)) * r + way * along) / res, level);
      float w = sharp > 0.5 ? 1.0 : 0.12 + smoothstep(r * 0.35, r * 0.75, s.a / 0.4 * MAXR * res.y + 0.01);
      all += vec4(s.rgb, sharp > 0.5 ? s.a : s.a > 0.7 ? 0.0 : 1.0) * w;
      weight += w;
    }
    sum = all.rgb / weight;
    there = all.a / weight;
  }
  float m = max(max(sum.r, sum.g), max(sum.b, 1e-4));
  float k = m < 0.70 ? m : 0.70 + 0.28 * (1.0 - exp(-(m - 0.70) / 0.42));
  sum *= k / m;
  // Straight to the screen when there is a single exposure.
  if (last > 0.5) sum = (toSrgb(sum / max(there, 0.001)) + dither(gl_FragCoord.xy)) * there;
  o = vec4(sum, there);
}`;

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

/* ======================================================================= pieces/digits/staging */

const { settle, swing, gather } = curves;

/** The code the film sets, and the one figure it gets wrong on the way. */
function filmCode(value: string, length: number) {
  const right = (value + '40731826'.slice(value.length)).slice(0, length);
  const wrong = Math.max(0, length - 2);
  const d = Number(right[wrong]);
  const slip = d === 9 ? 8 : d + 1;
  return { right, wrong, slip: right.slice(0, wrong) + slip + right.slice(wrong + 1), turn: d - slip };
}

function digitsScore(length: number): Score {
  // The rhythm of somebody copying a number: groups, not a metronome.
  const gaps = [0, 0.29, 0.2, 0.34, 0.21, 0.15, 0.3, 0.17];
  const half = Math.ceil(length / 2);
  const typed: Key[] = [{ t: 0, v: 0, e: 'hold' }];
  let t = 1.02;
  for (let i = 0; i < length; i++) {
    t += (i === half ? 0.46 : gaps[i]) * (i ? 1 : 0);
    typed.push({ t: r(t), v: i + 1, e: 'hold' });
  }
  const last = t;
  const ask = r(last + 0.36);
  const hand = r(ask + 0.98);
  const free = r(hand + 0.42);
  const yes = r(free + 0.42);
  const through = r(yes + 0.45);
  const hold = r(through + 1.9);
  const go = r(hold + 0.12);
  const end = r(hold + 1.3);
  return {
    hold, end,
    tracks: {
      typed: { label: '輸入', unit: '位', keys: typed },
      answer: { label: '開／錯／對', keys: [{ t: 0, v: 0, e: 'hold' }, { t: ask, v: 1, e: 'hold' }, { t: r(ask + 0.8), v: 0, e: 'hold' }, { t: yes, v: 2, e: 'hold' }, { t: go, v: 0 }] },
      finger: { label: '手指撥輪', unit: '格', keys: [{ t: hand, v: 0, e: [0.5, 0, 0.3, 1] }, { t: free, v: 1 }] },
      along: { label: '鏡頭跟到第幾輪', unit: '輪', keys: [
        { t: 0, v: 0.15, e: 'linear' }, { t: 0.95, v: 0.3, e: [0.45, 0, 0.35, 1] }, { t: r(typed[half + 1]?.t ?? last), v: Math.max(0.3, half - 0.9), e: [0.5, 0, 0.3, 1] },
        { t: ask, v: length / 2 - 0.5, e: swing }, { t: r(hand - 0.05), v: Math.max(0, length - 2), e: 'linear' }, { t: r(free + 0.1), v: Math.max(0, length - 2) - 0.1, e: swing }, { t: r(through + 0.2), v: length / 2 - 0.5, e: 'linear' },
        { t: go, v: length / 2 - 0.5, e: [0.6, 0, 0.3, 1] }, { t: end, v: 0.15 },
      ] },
      zoom: { label: '全景', keys: [
        { t: 0, v: 0, e: [0.3, 0, 0.5, 1] }, { t: 1.1, v: 0.1, e: 'linear' }, { t: r(typed[half].t + 0.1), v: 0.16, e: swing }, { t: r(ask + 0.02), v: 0.97, e: 'linear' }, { t: r(ask + 0.5), v: 0.99, e: swing },
        { t: r(hand - 0.02), v: 0.42, e: 'linear' }, { t: r(free + 0.02), v: 0.41, e: [0.6, 0, 0.12, 1] }, { t: r(yes + 0.16), v: 0.96, e: 'linear' }, { t: hold, v: 1, e: gather }, { t: end, v: 0 },
      ] },
      orbit: { label: '鏡頭環繞', unit: '°', keys: [{ t: 0, v: 7, e: [0.4, 0, 0.6, 1] }, { t: ask, v: 0, e: [0.4, 0, 0.6, 1] }, { t: hand, v: -6, e: [0.4, 0, 0.5, 1] }, { t: r(through + 0.4), v: 1.5, e: 'linear' }, { t: hold, v: -1.5, e: [0.4, 0, 0.6, 1] }, { t: end, v: 7 }] },
      light: { label: '燈的角度', unit: '°', keys: [{ t: 0, v: -14, e: [0.3, 0, 0.4, 1] }, { t: 1.3, v: 4, e: 'linear' }, { t: ask, v: 0, e: 'linear' }, { t: through, v: 3, e: settle }, { t: hold, v: -3, e: gather }, { t: end, v: -14 }] },
      throw: { label: '甩開', keys: [{ t: r(go + 0.1), v: 0, e: 'linear' }, { t: r(go + 0.2), v: 1 }], each: 0.045 },
    },
    marks: [{ t: r(ask + 0.12), label: '頂不進去' }, { t: free, label: '撥回一格' }, { t: r(yes + 0.12), label: '穿過' }],
  };
}
const r = (t: number) => Math.round(t * 100) / 100;

/** Places of the wheels: one shaft, or two on a tall stage. Origin in the middle. */
interface DigitsPlan {
  length: number; first: number; lines: number; slot: number; plateZ: number;
  /** Left edge and row of every wheel. */
  x: number[]; row: number[];
  /** Height of the shaft, first and last edge. */
  rows: [y: number, from: number, to: number][];
  wide: number; tall: number;
}
function digitsPlan(length: number, scale: number, tall: boolean): DigitsPlan {
  const slot = 0.575 / scale;
  const lines = tall && length > 4 ? 2 : 1;
  const first = lines > 1 ? Math.ceil(length / 2) : length;
  const rows: DigitsPlan['rows'] = [];
  const x: number[] = [];
  const row: number[] = [];
  const apart = slot * 2 + 0.5;
  const width = first * DIGITS_PITCH - DIGITS_PART.gap;
  for (let k = 0; k < lines; k++) {
    const n = k ? length - first : first;
    const y = lines > 1 ? (0.5 - k) * apart : 0;
    rows.push([y, -width / 2, -width / 2 + n * DIGITS_PITCH - DIGITS_PART.gap]);
    for (let i = 0; i < n; i++) { x.push(-width / 2 + i * DIGITS_PITCH); row.push(k); }
  }
  return { length, first, lines, slot, plateZ: Math.sqrt(1 - (slot - 0.035) ** 2), x, row, rows, wide: width + 0.21, tall: apart * (lines - 1) + slot * 2 };
}

interface DigitsView { eye: number[]; look: number[]; top: number[]; focus: number; fov: number; half: number }
const digitsView = (): DigitsView => ({ eye: [0, 0, 0], look: [0, 0, 0], top: [0, 1, 0], focus: 1, fov: 6, half: 1 });

function place(v: DigitsView, x: number, y: number, z: number, half: number, yaw: number, pitch: number, roll: number, fov: number) {
  const far = half * fov;
  v.fov = fov;
  v.half = half;
  v.look[0] = x; v.look[1] = y; v.look[2] = z;
  v.eye[0] = x + Math.sin(yaw) * Math.cos(pitch) * far;
  v.eye[1] = y + Math.sin(pitch) * far;
  v.eye[2] = z + Math.cos(yaw) * Math.cos(pitch) * far;
  v.top[0] = Math.sin(roll); v.top[1] = Math.cos(roll); v.top[2] = 0;
  v.focus = far;
}

/** In a product: straight from the front through a very long lens, as large as the room allows. */
function liveView(v: DigitsView, p: DigitsPlan, w: number, h: number) {
  const up = 0.08, down = 0.185; // plate over the slot, and under it with the caret
  const half = Math.max((p.tall + up + down) / 2, (p.wide + 0.05) / 2 / (w / h));
  place(v, 0, (up - down) / 2, 0.96, half, 0, 0, 0, 26);
}

const RAD = Math.PI / 180;
/** A normal lens held close: the near wheels are clearly larger than the far ones. */
const FILM_LENS = 2.7;
/** The hold shows the whole row: move and widen until its corners sit inside the margins. */
interface DigitsFrame { x: number; y: number; half: number; key: string }
function frameWhole(p: DigitsPlan, aspect: number, turn: number, key: string): DigitsFrame {
  const v = digitsView();
  const f = { x: 0, y: 0, half: 2, key };
  for (let k = 0; k < 14; k++) {
    place(v, f.x, f.y, 0.9, f.half, turn * RAD, PITCH, ROLL, FILM_LENS);
    let [x0, x1, y0, y1] = [9, -9, 9, -9];
    for (const r of p.rows) for (const x of [r[1] - 0.26, r[2] + 0.08]) for (const y of [r[0] - p.slot - 0.14, r[0] + p.slot]) {
      const [sx, sy] = project(v, x, y, 0.88);
      x0 = Math.min(x0, sx / aspect); x1 = Math.max(x1, sx / aspect); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    f.half *= Math.max((x1 - x0) / 1.86, (y1 - y0) / 1.84);
    f.x += ((x0 + x1) / 2) * aspect * f.half / Math.cos(turn * RAD);
    f.y += ((y0 + y1) / 2 + 0.07) * f.half;
  }
  return f;
}
const PITCH = 9 * RAD, ROLL = 8 * RAD;
function filmView(v: DigitsView, p: DigitsPlan, whole: DigitsFrame, score: Score, t: number, w: number, h: number, turn: number) {
  const aspect = w / h;
  const zoom = at(score, 'zoom', t);
  const along = clamp(at(score, 'along', t), 0, p.length - 1);
  const i = Math.floor(along), k = Math.min(p.length - 1, i + 1), f = along - i;
  const x = mix(p.x[i], p.x[k], f) + 0.29;
  const y = mix(p.rows[p.row[i]][0], p.rows[p.row[k]][0], smooth(0, 1, f));
  const z = clamp(zoom);
  const yaw = (mix(-37, turn, z) + at(score, 'orbit', t)) * RAD;
  const near = Math.max(0.46, 0.40 / aspect);
  const s = smooth(0.35, 0.95, zoom);
  place(v, mix(x, whole.x, s), mix(y, whole.y, s), 0.93, near * (whole.half / near) ** zoom, yaw, mix(13 * RAD, PITCH, z), ROLL, FILM_LENS);
  return v;
}

const unit = (a: number[]) => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** Right, up and forward of the camera, column by column. */
const digitsAxes = (v: DigitsView): number[] => { const [f, r, u] = axes(v); return [...r, ...u, ...f]; };
const axes = (v: DigitsView) => {
  const f = unit([v.look[0] - v.eye[0], v.look[1] - v.eye[1], v.look[2] - v.eye[2]]);
  const r = unit(cross(f, v.top));
  return [f, r, cross(r, f)];
};
/** A point in the scene on the picture; the picture is 2 high. */
function project(v: DigitsView, x: number, y: number, z: number): [number, number] {
  const d = [x - v.eye[0], y - v.eye[1], z - v.eye[2]];
  const [f, r, u] = axes(v).map((a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2]);
  return [(r / f) * v.fov, (u / f) * v.fov];
}

/** Where a point of the stage (fractions) meets the front of the wheels. */
function digitsPick(v: DigitsView, sx: number, sy: number, aspect: number): [x: number, y: number] {
  const [f, r, u] = axes(v);
  const qx = (sx * 2 - 1) * aspect, qy = 1 - sy * 2;
  const d = [0, 1, 2].map((k) => f[k] * v.fov + r[k] * qx + u[k] * qy);
  const t = (0.95 - v.eye[2]) / d[2];
  return [v.eye[0] + d[0] * t, v.eye[1] + d[1] * t];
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

/* ========================================================================= pieces/digits/works */

const N = DIGITS_FACES;
const BLANK = N - 1;

/** Everything that moves. Positions of the wheels are counted in faces, lengths in wheel radii. */
interface DigitsState {
  /** The code as far as it is set. This is the value; the wheels follow it. */
  text: string;
  /** Face at the front, its speed, the face it is going to (NaN: nobody drives it), how it is driven there. */
  p: Float64Array; v: Float64Array; goal: Float64Array; cap: Float64Array; brake: Float64Array;
  /** Height of the detent balls over their seat, and speed. */
  ball: Float64Array; ballV: Float64Array;
  /** Play of the whole row along the shaft. */
  row: number; rowV: number;
  /** Tip of the bolt, from its parked place. */
  bolt: number; boltV: number;
  /** 0 nothing to do, 1 waits for the wheels, 2 first blow, 3 second blow, 4 lets go, 5 goes through, 6 is through. */
  act: number; since: number; blows: number; answer: number;
  held: number; gripY: number; gripP: number; wasDown: boolean;
  caret: number; caretV: number; caretY: number; caretYV: number;
}

/** What the mechanism needs to know from outside. */
interface DigitsRig {
  length: number;
  /** Play between the parked bolt and the first wheel, and its whole way over both shafts. */
  way: number;
  /** Where the tip waits: 0 is the edge of the slot. */
  park: number;
  click: number;
  /** After a refusal: back to blank. */
  clear: boolean;
  locked: boolean;
  seed: number;
  /** 0 open, 1 wrong, 2 right, at a moment of the clock. */
  answer(t: number): number;
  /** The exit: how far wheel i has been let go, 0..1. */
  thrown(t: number, i: number): number;
  /** Which wheel is under the hand, and its place on the way of the drag in faces (up is more). */
  hand(t: number): { wheel: number; at: number; down: boolean };
  /** Where the caret stands for wheel i. */
  place(i: number): [x: number, y: number];
}

const faceOf = (ch: string | undefined) => (ch === undefined || ch === '' ? BLANK : Number(ch));
const wrap = (n: number) => ((n % N) + N) % N;
/** The turn of the wheel nearest to p that shows this face. */
const near = (p: number, face: number) => face + N * Math.round((p - face) / N);

/** How high a channel edge lifts the ball: 0 in its seat, up on the lip, a little lower on the flat. */
function profile(p: number) {
  const d = Math.abs(p - Math.round(p)); // the seats stand half a face above the figures, so in step with them
  if (d < 0.11) { const s = d / 0.11; return 0.03 * s * s * (3 - 2 * s); }
  return 0.03 - 0.028 * Math.sin(((d - 0.11) / 0.78) * Math.PI);
}

function digitsRest(rig: DigitsRig, value: string, answer: number): DigitsState {
  const arr = () => new Float64Array(DIGITS_MAX);
  const s: DigitsState = {
    text: value, p: arr(), v: arr(), goal: arr(), cap: arr(), brake: arr(), ball: arr(), ballV: arr(),
    row: 0, rowV: 0, bolt: answer === 2 ? rig.way : rig.park, boltV: 0, act: answer === 2 ? 6 : 0, since: 0, blows: 0, answer,
    held: -1, gripY: 0, gripP: 0, wasDown: false, caret: 0, caretV: 0, caretY: 0, caretYV: 0,
  };
  for (let i = 0; i < DIGITS_MAX; i++) {
    s.p[i] = s.goal[i] = faceOf(value[i]);
    s.cap[i] = 46;
    s.brake[i] = 520;
  }
  [s.caret, s.caretY] = rig.place(Math.min(value.length, rig.length - 1));
  return s;
}
const digitsCopy = (s: DigitsState): DigitsState => ({
  ...s, p: s.p.slice(), v: s.v.slice(), goal: s.goal.slice(), cap: s.cap.slice(), brake: s.brake.slice(), ball: s.ball.slice(), ballV: s.ballV.slice(),
});

/** The bolt holds wheel i once its tip has reached it. */
const caught = (s: DigitsState, i: number) => s.bolt > 0.12 + i * DIGITS_PITCH;

/** Set the row to a text: every wheel whose figure changes turns there by the short way. */
function digitsSet(s: DigitsState, rig: DigitsRig, value: string) {
  for (let i = 0; i < rig.length; i++) {
    const face = faceOf(value[i]);
    if (i === s.held) continue;
    if (s.goal[i] === s.goal[i] && wrap(s.goal[i]) === face) continue;
    s.goal[i] = near(s.p[i] + clamp(s.v[i] * 0.02, -2, 2), face);
    s.cap[i] = 46;
    s.brake[i] = 520;
  }
  // A new figure: the bolt has to come out first. While the page still says right, it goes in again.
  if (value !== s.text && s.act > 0) { s.act = s.answer === 2 ? 1 : 0; s.since = 0; }
  s.text = value;
}

/** Figure a wheel stands for while it is on its way under a hand. A wheel with set neighbours after it cannot be blank. */
function reading(p: number, mayBlank: boolean) {
  const f = wrap(Math.round(p));
  return f !== BLANK || mayBlank ? f : p - Math.floor(p / N) * N < BLANK || p === Math.round(p) ? 9 : 0;
}
function write(s: DigitsState, i: number, face: number) {
  const set = s.text.length;
  if (i > set) return;
  if (face === BLANK) { if (i === set - 1) s.text = s.text.slice(0, i); }
  else s.text = s.text.slice(0, i) + String(face) + s.text.slice(i + 1);
}

function digitsStep(s: DigitsState, rig: DigitsRig, t: number, dt: number) {
  const n = rig.length;
  /* 1. The answer of the page */
  const a = rig.answer(t);
  if (a !== s.answer) { s.answer = a; s.act = a ? 1 : 0; s.since = 0; s.blows = 0; }
  s.since += dt;

  /* 2. The hand */
  const h = rig.hand(t);
  if (h.down && !s.wasDown && h.wheel >= 0 && h.wheel < n && !rig.locked) {
    s.held = h.wheel;
    s.gripY = h.at;
    s.gripP = s.p[h.wheel];
  }
  s.wasDown = h.down;
  const free = (i: number) => i <= s.text.length && !caught(s, i);
  if (!h.down && s.held >= 0) {
    // Let go: it keeps the speed of the hand.
    const i = s.held;
    s.held = -1;
    s.goal[i] = free(i) && Math.abs(s.v[i]) > 5 ? NaN : seat(s, i, s.p[i] + s.v[i] * 0.03);
  }

  /* 3. The wheels */
  let quietAll = s.held < 0;
  for (let i = 0; i < n; i++) {
    const loose = rig.thrown(t, i);
    if (loose > 0) {
      // Thrown: the detents have no say any more.
      const want = (i % 2 ? 1 : -1) * (74 + 22 * hash(rig.seed, i, 5));
      s.v[i] += (want * loose - s.v[i]) * Math.min(1, dt * 9);
      s.p[i] += s.v[i] * dt;
      s.goal[i] = NaN;
      quietAll = false;
      continue;
    }
    if (i === s.held) {
      let want = s.gripP + h.at - s.gripY;
      if (!free(i)) want = s.gripP + 0.13 * Math.tanh((want - s.gripP) * 1.4); // it gives a little, and that is all
      else want -= (0.05 + 0.10 * rig.click) * Math.sin(2 * Math.PI * want); // it clings to every seat
      const w = 2 * Math.PI * 15;
      s.v[i] += (w * w * (want - s.p[i]) - 2 * 0.8 * w * s.v[i]) * dt;
      s.p[i] += s.v[i] * dt;
      if (free(i)) write(s, i, reading(s.p[i], i >= s.text.length - 1));
    } else if (s.goal[i] !== s.goal[i]) {
      // Nobody holds it: bearing drag, and every detent takes a little.
      s.v[i] += (-1.6 * s.v[i] - (12 + 26 * rig.click) * Math.sign(s.v[i]) - 160 * rig.click * Math.sin(2 * Math.PI * s.p[i])) * dt;
      s.p[i] += s.v[i] * dt;
      if (Math.abs(s.v[i]) < 7) s.goal[i] = seat(s, i, s.p[i] + s.v[i] * 0.05);
      if (i <= s.text.length) write(s, i, reading(s.goal[i] === s.goal[i] ? s.goal[i] : s.p[i], i >= s.text.length - 1));
    } else {
      const d = s.goal[i] - s.p[i];
      if (caught(s, i)) {
        // The bolt lies in its channel: only the play is left.
        if (Math.abs(d) < 0.3) { s.v[i] += (-90000 * -d - 420 * s.v[i]) * dt; s.p[i] += s.v[i] * dt; }
        else s.v[i] = 0;
      } else if (Math.abs(d) > 0.52 || Math.abs(s.v[i]) > 14) {
        let want = Math.sign(d) * Math.min(s.cap[i], Math.sqrt(2 * s.brake[i] * Math.max(Math.abs(d) - 0.45, 0)) + 4.5);
        want *= 1 - 0.35 * rig.click * Math.cos(2 * Math.PI * s.p[i]) * Math.min(1, 14 / Math.abs(want));
        const go = want - s.v[i];
        // It is driven softly and caught hard.
        const most = (Math.sign(go) === Math.sign(s.v[i]) || Math.abs(s.v[i]) < 1 ? 1100 : 2600) * dt;
        s.v[i] += clamp(go, -most, most);
        s.p[i] += s.v[i] * dt;
      } else {
        // Home stretch: the ball drops into its seat and the wheel swings past by a degree or two.
        const w = 2 * Math.PI * (8.5 + 3 * rig.click), z = 0.8 - 0.36 * rig.click;
        s.v[i] += (w * w * d - 2 * z * w * s.v[i]) * dt;
        s.p[i] += s.v[i] * dt;
        if (Math.abs(d) < 2e-4 && Math.abs(s.v[i]) < 0.02) { s.p[i] = s.goal[i]; s.v[i] = 0; }
      }
      if (Math.abs(s.goal[i] - s.p[i]) > 0.02 || Math.abs(s.v[i]) > 0.6) quietAll = false;
    }
  }
  if (s.goal.some((g, i) => i < n && g !== g)) quietAll = false;

  /* 4. The balls ride on the wheels */
  for (let i = 0; i < n; i++) {
    const lift = profile(s.p[i]);
    const was = s.ball[i];
    s.ballV[i] -= 42 * dt;
    s.ball[i] += s.ballV[i] * dt;
    if (s.ball[i] <= lift) {
      s.ballV[i] = Math.max(-0.2 * s.ballV[i], Math.min(1.1, (lift - was) / dt), 0);
      if (s.ballV[i] < 0.05) s.ballV[i] = 0;
      s.ball[i] = lift;
    }
    if (s.ball[i] > 0.05) { s.ball[i] = 0.05; s.ballV[i] = Math.min(0, s.ballV[i]); }
  }

  /* 5. The bolt */
  const strike = 0.1;
  if (s.act === 1) {
    if (!quietAll) s.since = 0;
    else if (s.since > 0.07) { s.act = s.answer === 2 ? 5 : 2; s.since = 0; s.boltV = 0; }
  }
  if (s.act === 2 || s.act === 3) {
    s.boltV += 260 * dt;
    s.bolt += s.boltV * dt;
    if (s.bolt > strike + s.row) {
      // Steel on steel: the row takes the blow, the bolt is thrown back.
      s.rowV += s.act === 2 ? 6.6 : 8.6;
      s.boltV = -2.4;
      s.blows++;
      for (let i = 0; i < n; i++) s.v[i] += (hash(rig.seed, i, s.blows) - 0.5) * (s.act === 2 ? 5 : 9);
      s.act = s.act === 2 ? 2.5 : 4;
      s.since = 0;
    }
  } else if (s.act === 2.5) {
    s.bolt = Math.max(rig.park, s.bolt + s.boltV * dt);
    if (s.since > 0.13) { s.act = 3; s.boltV = 0; }
  } else if (s.act === 4) {
    if (s.since > 0.06 && rig.clear && s.text) {
      // They lose their setting, each at its own speed.
      for (let i = 0; i < s.text.length; i++) {
        const dir = hash(rig.seed, i, 11) < 0.5 ? -1 : 1;
        s.cap[i] = 15 + 24 * hash(rig.seed, i, 3);
        s.brake[i] = 60 + 130 * hash(rig.seed, i, 4);
        s.v[i] += dir * 6;
        let g = near(s.p[i], BLANK);
        while ((g - s.p[i]) * dir < 3) g += dir * N;
        s.goal[i] = g;
      }
      s.text = '';
    }
    if (s.since > 0.06) s.act = 0;
  }
  if (s.act === 5) {
    // One clean stroke, and a stop at the end of it.
    s.boltV = Math.min(s.boltV + 85 * dt, rig.way / 0.27);
    const from = Math.floor((s.bolt - 0.12) / DIGITS_PITCH);
    s.bolt += s.boltV * dt;
    const to = Math.floor((s.bolt - 0.12) / DIGITS_PITCH);
    if (to > from && to >= 0 && to < n) { s.v[to] += to % 2 ? 3 : -3; s.ballV[to] += 0.5; }
    if (s.bolt >= rig.way) {
      s.bolt = rig.way;
      if (s.boltV > 3) { s.rowV += 2.4; s.boltV *= -0.1; } else { s.boltV = 0; s.act = 6; }
    }
  } else if (s.act === 0 || s.act === 4 || (s.act === 1 && s.bolt > rig.park)) {
    if (s.bolt > rig.park) {
      s.boltV = Math.max(s.boltV - 260 * dt, -rig.way / 0.16);
      s.bolt = Math.max(rig.park, s.bolt + s.boltV * dt);
      if (s.bolt === rig.park) s.boltV = 0;
    }
  }

  /* 6. The row on its shaft: stiff spring, little play */
  const wr = 2 * Math.PI * 10.5;
  s.rowV += (-wr * wr * s.row - 2 * 0.24 * wr * s.rowV) * dt;
  s.row += s.rowV * dt;
  if (Math.abs(s.row) < 1e-5 && Math.abs(s.rowV) < 1e-3) s.row = s.rowV = 0;

  /* 7. The caret runs to the next place */
  const [cx, cy] = rig.place(Math.min(s.text.length, n - 1));
  const wc = 2 * Math.PI * 6;
  s.caretV += (wc * wc * (cx - s.caret) - 2 * 0.78 * wc * s.caretV) * dt;
  s.caret += s.caretV * dt;
  s.caretYV += (wc * wc * (cy - s.caretY) - 2 * 0.9 * wc * s.caretYV) * dt;
  s.caretY += s.caretYV * dt;
}

/** Where a free wheel comes to rest. Not every wheel may stop at blank. */
function seat(s: DigitsState, i: number, p: number) {
  let g = Math.round(p);
  if (i > s.text.length || (i === s.text.length && s.v[i] === 0 && wrap(Math.round(s.p[i])) === BLANK)) return near(s.p[i], BLANK);
  if (wrap(g) === BLANK && i < s.text.length - 1) g += p < g ? -1 : 1;
  return g;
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

/* =============================================================================== pieces/digits */

/**
 * Digits: a code field made of steel wheels. Type, paste, or turn a wheel with a finger.
 *
 * `value` is the code as far as it is set, '' to `length` figures. When it is complete, check it and answer:
 *   const code = digits(el, { live: true, length: 6 });
 *   code.on('value', async () => {
 *     code.set({ state: 'open' });
 *     if (code.value.length === 6) code.set({ state: await check(code.value) ? 'right' : 'wrong' });
 *   });
 * After 'wrong' the wheels go back to blank by themselves (`clear`), and `value` with them.
 */
const params = {
  value: text('407318', '號碼', { max: 8, hint: '只收數字；還沒填的位數是空白面' }),
  length: num(6, '位數', { min: 4, max: 8, step: 1, unit: '位' }),
  state: pick('open', '驗證結果', { open: '輸入中', wrong: '錯誤', right: '正確' }, { hint: '由網頁設定；錯誤時頂兩下，正確時插銷穿過' }),
  clear: flag(true, '錯誤後清空', { hint: '關閉時保留原本的號碼，讓人只改一位' }),
  ...controlParams,
  label: text('驗證碼', '名稱', { max: 24, hint: '螢幕報讀器唸的名稱' }),
  font: font('700 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  metal: color('#dcdee0', '字輪', { hint: '數字自動取黑或白' }),
  accent: color('#f0240a', '插銷與游標'),
  ground: color('#0a0a0a', '面板', { clear: true, hint: '透明時只留下字輪' }),
  scale: num(1, '字輪大小', { min: 0.8, max: 1.3, step: 0.05, unit: '×', hint: '越大，數字越大，露出的上下鄰面越少' }),
  knurl: num(7, '滾花', { min: 0, max: 14, step: 1, unit: '齒', hint: '每一面旁邊的直紋數，0 = 光面' }),
  click: num(0.7, '定位力道', { min: 0, max: 1, hint: '每一格卡住和回彈的程度' }),
  angle: num(-36, '機位角度', { min: -40, max: 40, step: 1, unit: '°', hint: '示範停下時從哪一側看；操作時永遠是正面' }),
};
type Options = Values<typeof params> & CommonOptions;
const ANSWERS = { open: 0, wrong: 1, right: 2 } as const;
const onlyDigits = (s: string, length: number) =>
  s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/\D/g, '').slice(0, length);
const lengthOf = (o: { length: number }) => clamp(Math.round(o.length), 4, DIGITS_MAX);

const DT = 1 / 300;

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const film = new Shutter(g);
  const program = g.program(quadVert, digitsFrag);
  const lens = g.program(quadVert, digitsLens);
  const { wide, rows: soft } = DIGITS_LIGHT;
  const lights = g.texture({ data: lightTable(), width: wide, height: soft, channels: 2 }, { repeat: true });
  let scene: Target | null = null;
  let edges: Tex | null = null;
  let sums: Tex | null = null;
  let plan!: DigitsPlan;
  let whole: DigitsFrame | null = null;
  const view = digitsView();
  const from = digitsView();
  const to = digitsView();

  // `touch: 'none'` lets a wheel answer at once; the page still scrolls from anywhere beside the wheels.
  const patch = document.createElement('div');
  patch.style.cssText = 'position:absolute;touch-action:none;cursor:ns-resize;';
  host.root.append(patch);

  const stage = (v: ReturnType<typeof digitsView>, t: number) => {
    const { width: w, height: h, opts: o } = host;
    if (host.live) return liveView(v, plan, w, h);
    const key = [w, h, o.angle, o.scale, plan.length].join();
    if (whole?.key !== key) whole = frameWhole(plan, w / h, o.angle, key);
    return filmView(v, plan, whole, host.score, t, w, h, o.angle);
  };
  const scoreTime = (clock: number) => Math.min(clock, host.opts.exit && !host.input.touches.some((q) => q.x >= -0.5) ? host.score.end : host.score.hold);

  /** The wheel under a point of the stage, or -1. A finger may miss the slot by a little. */
  function wheelAt(x: number, y: number, t: number) {
    stage(view, t);
    const [wx, wy] = digitsPick(view, x, y, host.width / host.height);
    let best = -1;
    for (let i = 0; i < plan.length; i++) {
      const row = plan.rows[plan.row[i]];
      if (Math.abs(wy - row[0]) > plan.slot + 0.12) continue;
      if (wx > plan.x[i] - DIGITS_PART.gap / 2 && wx <= plan.x[i] + DIGITS_PITCH - DIGITS_PART.gap / 2) best = i;
    }
    return best;
  }

  let answerFrom = 0; // the answer before the page changed it
  const rig: DigitsRig = {
    length: 6, way: 1, park: 0, click: 0.7, clear: true, locked: false, seed: 1,
    answer: (t) => (host.live ? ANSWERS[host.opts.state] : Math.round(at(host.score, 'answer', t))),
    thrown: (t, i) => (host.live || t <= host.score.hold ? 0 : at(host.score, 'throw', t, i)),
    hand(t) {
      const q = host.input.at(t);
      // The demo names its wheel instead of pointing at it, so that it finds it at every size: x = -1 - wheel, y in faces.
      if (q.x < -0.5) return { wheel: Math.round(-1 - q.x), at: q.y, down: q.down };
      if (!q.down) return { wheel: -1, at: 0, down: false };
      const s = scoreTime(t);
      const wheel = wheelAt(q.x, q.y, s);
      const faces = digitsPick(view, q.x, q.y, host.width / host.height)[1] / (2 * DIGITS_HALF);
      return { wheel, at: faces, down: true };
    },
    place: (i) => [plan.x[i] + DIGITS_PART.face / 2, plan.rows[plan.row[i]][0] - plan.slot - 0.105],
  };

  /** What the simulation starts from: standing still, or where the last one was when the page changed something. */
  let start: () => DigitsState = () => digitsRest(rig, '', 0);
  let sim: Sim<DigitsState> | null = null;
  let seen = 0;
  const build = () => new Sim<DigitsState>({
    dt: DT, every: 40, init: () => digitsCopy(start()), clone: digitsCopy,
    advance(s, t, input) {
      for (const m of input.sent(t - DT, t)) digitsSet(s, rig, onlyDigits(String(m.value), rig.length));
      digitsStep(s, rig, t, DT);
    },
  }, host.input);

  const u: Record<string, any> = {
    lights, res: [0, 0], jitter: [0, 0], strip: [1, 1], eye: [0, 0, 0],
    wheels: new Float32Array(DIGITS_MAX * 4), rows: new Float32Array(8), bolts: new Float32Array(8), caret: [0, 0, 0, 0], key: [0, 1, 0, 1],
  };
  const glass: Record<string, any> = { res: [0, 0], eye: u.eye, eye0: from.eye, eye1: to.eye, band: [0, 0, 0, 0] };
  const rgb = (css: string) => linear(css).slice(0, 3);
  const luma = (css: string) => { const [r, gr, b] = linear(css); return r * 0.2126 + gr * 0.7152 + b * 0.0722; };

  return {
    layout(changed) {
      const o = host.opts as Options;
      const all = changed.has('*');
      const has = (...k: string[]) => all || k.some((x) => changed.has(x));
      host.needFont(o.font, '0123456789');
      const length = lengthOf(o);
      if (has('font')) {
        const s = figureStrip(o.font, DIGITS_PART.face);
        const { gl } = g;
        if (edges) gl.deleteTexture(edges.tex);
        if (sums) gl.deleteTexture(sums.tex);
        edges = g.texture({ data: s.edge, width: s.width, height: s.height, channels: 1 });
        sums = g.texture({ data: null, width: 1, height: 1, channels: 1 }, { linear: false });
        // Full 32-bit floats, read texel by texel: small differences of large sums.
        gl.bindTexture(gl.TEXTURE_2D, sums.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, s.width, s.height + 1, 0, gl.RED, gl.FLOAT, s.sum);
        u.strip = [s.width, s.height];
        u.edgeMap = edges;
        u.sumMap = sums;
      }
      const was = plan;
      plan = digitsPlan(length, o.scale, host.height > host.width * 1.05);
      rig.length = length;
      rig.way = plan.rows.reduce((w, r) => w + r[2] - r[1] + 0.21, 0);
      rig.park = host.live ? 0.035 : -0.12;
      rig.click = o.click;
      rig.clear = host.live ? o.clear : false;
      rig.locked = o.disabled;
      rig.seed = o.seed;
      if (!has('value', 'state', 'length', 'size', 'scale', 'live', 'click', 'seed', 'exit', 'score', 'take') && sim) return length;
      const value = onlyDigits(o.value, length);
      if (host.live) {
        // Something changed while the wheels were still turning: they go on from where they are.
        const moving = sim && !all && was.length === length && was.lines === plan.lines && !changed.has('live') ? digitsCopy(sim.at(seen)) : null;
        const now = ANSWERS[o.state];
        const rest = digitsRest(rig, value, now);
        if (moving && changed.has('state')) moving.answer = answerFrom;
        if (moving && !changed.has('size')) {
          moving.held = -1;
          digitsSet(moving, rig, value);
          start = () => moving;
          // The page's answer is an event without an input: ask the clock to run for it, through the field behind the picture.
          const calm = moving.answer === now && moving.act !== 1 && moving.p.every((p, i) => i >= length || p === rest.p[i]);
          if (!calm) queueMicrotask(() => host.root.parentElement?.querySelector('input')?.parentElement?.dispatchEvent(new Event('input')));
        } else start = () => rest;
        answerFrom = now;
        seen = 0;
        sim = build();
      } else {
        const blank = digitsRest(rig, '', 0);
        start = () => blank;
        sim = build();
        if (o.exit && !host.input.touches.some((q) => q.x >= -0.5)) {
          // The film opens on wheels still turning from the end of the last one: find out how they turn there.
          const last = sim.at(host.score.end);
          const open = digitsRest(rig, '', 0);
          for (let i = 0; i < length; i++) {
            const v = last.v[i] || (i % 2 ? 80 : -80);
            const lap = 14 + 3.2 * i + 6 * ((i * 0.618) % 1);
            open.p[i] = last.p[i] - Math.floor(last.p[i] / DIGITS_FACES) * DIGITS_FACES;
            open.v[i] = v;
            let goal = DIGITS_FACES - 1;
            while ((goal - open.p[i]) * Math.sign(v) < lap) goal += DIGITS_FACES * Math.sign(v);
            open.goal[i] = goal;
            open.cap[i] = Math.abs(v);
            open.brake[i] = (v * v) / 2 / Math.max(4, Math.abs(goal - open.p[i]) - 1.5);
          }
          start = () => open;
          sim = build();
        }
      }
      return length;
    },
    onInput: (t) => sim?.forget(t),
    value: (t) => sim!.at(Math.max(0, t)).text,
    grab(x, y) {
      if (host.opts.disabled) return false;
      return host.live ? wheelAt(x, y, 0) >= 0 : seen < host.score.hold && wheelAt(x, y, Math.min(seen, host.score.hold)) >= 0;
    },
    draw({ t, clock, still, quality }) {
      const o = host.opts as Options;
      const { score, live } = host;
      seen = clock;
      const s = sim!.at(Math.max(0, clock));
      const rest = clock - Math.floor(clock / DT + 1e-6) * DT;
      const open = 1 / 48;
      const n = plan.length;
      for (let i = 0; i < n; i++) {
        const p = s.p[i] + s.v[i] * rest;
        u.wheels.set([plan.x[i], p - Math.floor(p / DIGITS_FACES) * DIGITS_FACES, Math.min(14, Math.abs(s.v[i]) * open), s.ball[i]], i * 4);
      }
      let before = 0;
      plan.rows.forEach((r, k) => {
        u.rows.set([r[0], r[1], r[2], k ? plan.first : 0], k * 4);
        const reach = r[2] - r[1] + 0.21;
        const tip = clamp(s.bolt + s.boltV * rest - before, k ? -0.1 : -9, reach);
        u.bolts.set([r[1] - 0.105 + tip, tip < reach ? s.boltV * open : 0, 0, 0], k * 4);
        before += reach;
      });
      const w = g.canvas.width, h = g.canvas.height;
      const clear = rgba(o.ground)[3] < 0.01;
      const off = o.disabled;
      glass.res[0] = w; glass.res[1] = h;
      u.lines = plan.lines; u.slot = plan.slot; u.plateZ = plan.plateZ;
      u.jog = s.row + s.rowV * rest;
      glass.band = [plan.rows[0][0], plan.rows[plan.lines - 1][0], plan.slot, s.rowV * open];
      u.teeth = Math.round(o.knurl);
      u.metal = rgb(o.metal); u.accent = rgb(o.accent); u.ground = clear ? [0, 0, 0] : rgb(o.ground);
      u.inkTint = rgb(luma(o.metal) > 0.16 ? '#050505' : '#f4f4f2');
      u.pale = clear ? 0 : clamp((luma(o.ground) - 0.25) / 0.4);
      u.clearGround = clear ? 1 : 0;
      u.power = off ? 0.36 : 1;
      u.caret = [s.caret + s.caretV * rest, s.caretY, off ? 0 : (host.focused || !live ? 0.27 : 0.12), (host.focused || !live) && !(s.answer === 2 && s.act >= 5) ? 1 : 0];
      u.key[0] = live ? 0 : (at(score, 'light', t) * Math.PI) / 180;
      u.key[1] = live ? 1.05 : 1.3;
      stage(from, Math.max(0, t - open / 2));
      stage(to, t + open / 2);
      const samples = still ? 6 : quality > 0.9 && live ? 3 : 1;
      const depth = live ? 0 : 1;
      glass.sharp = depth ? 0 : 1;
      glass.taps = still ? 14 : quality > 0.85 ? 10 : 5;
      glass.most = still ? 40 : quality > 0.85 ? 24 : 12;
      // A slow machine traces fewer rays while the lens softens the picture anyway.
      const share = still || live || quality > 0.85 ? 1 : 0.8;
      const sw = Math.round(w * share), sh = Math.round(h * share);
      u.res = [sw, sh];
      scene ??= g.target(sw, sh, { float: true });
      g.resize(scene, sw, sh);
      let pass = 0;
      for (let k = 0; k < 3; k++) {
        u.eye[k] = (from.eye[k] + to.eye[k]) / 2;
        view.eye[k] = u.eye[k]; view.look[k] = (from.look[k] + to.look[k]) / 2; view.top[k] = from.top[k];
      }
      u.view3 = glass.view = digitsAxes(view);
      glass.view0 = digitsAxes(from);
      glass.view1 = digitsAxes(to);
      u.fov = glass.fov = from.fov;
      u.focus = (from.focus + to.focus) / 2;
      u.lens = depth * (0.16 - 0.125 * clamp(at(score, 'zoom', t)));
      u.key[2] = live ? 0 : view.look[0] - 0.45 * from.half;
      u.key[3] = live ? plan.wide * 1.6 : from.half * (w / h) * 1.2;
      glass.last = samples > 1 ? 0 : 1;
      const expose = (target: Target | null) => {
        pass++;
        u.jitter[0] = samples > 1 ? ((pass * 0.754877) % 1) - 0.5 : 0;
        u.jitter[1] = samples > 1 ? ((pass * 0.56984) % 1) - 0.5 : 0;
        glass.shift = (pass * 0.618034) % 1;
        g.begin(scene);
        program.use(u);
        g.draw();
        if (depth || s.rowV) {
          const { gl } = g;
          gl.bindTexture(gl.TEXTURE_2D, scene!.tex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
          gl.generateMipmap(gl.TEXTURE_2D);
        }
        g.begin(target);
        glass.scene = scene;
        lens.use(glass);
        g.draw();
      };
      // The blur of motion is in the picture already; several exposures only smooth the edges.
      if (samples > 1) film.expose(t, 180, samples, (_t, target) => expose(target));
      else expose(null);
      patch.style.display = o.interactive && !off ? 'block' : 'none';
      if (live) {
        // Only the wheels swallow a finger.
        const px = host.height / from.half / 2;
        const y = host.height / 2 - (-plan.tall / 2 - from.look[1]) * px;
        patch.style.cssText += `left:${host.width / 2 - (plan.wide / 2) * px}px;top:${y - plan.tall * px}px;width:${plan.wide * px}px;height:${plan.tall * px}px;`;
      } else patch.style.cssText += 'inset:0;';
    },
    dispose: () => g.dispose(),
  };
}

const digits = define({
  id: 'digits',
  params,
  score: (o) => digitsScore(lengthOf(o)),
  mount,
  poster: 0.93,
  ratio: 1 / 3,
  interactive: 'press',
  touch: 'none',
  settle: 2.6,
  demo(o, score) {
    const { wrong, turn } = filmCode(onlyDigits(o.value, lengthOf(o)), lengthOf(o));
    const [a, b] = score.tracks.finger.keys;
    const x = -1 - wrong;
    return gesture([[a.t, x, 0, true], [b.t, x, turn * b.v, true], [b.t + 0.02, x, turn * b.v, false]]);
  },
  script(o, score) {
    const { slip } = filmCode(onlyDigits(o.value, lengthOf(o)), lengthOf(o));
    return score.tracks.typed.keys.filter((k) => k.v > 0).map((k) => ({ t: k.t, value: slip.slice(0, Math.round(k.v)) }));
  },
  control: control<Options>({
    kind: 'text',
    keys: 'numeric',
    label: (o) => o.label,
    accept: (typed, o) => onlyDigits(typed, lengthOf(o)),
  }),
  say: (o) => `${o.label} ${onlyDigits(o.value, lengthOf(o))}`.trim(),
});

export type DigitsOptions = NonNullable<Parameters<typeof digits>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { digits };
