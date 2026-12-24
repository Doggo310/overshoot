/**
 * 雙面  Ambiform
 * 同一座立體字，正面讀是一個詞，轉過去是另一個。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@900&display=swap">
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { ambiform } from './ambiform';
 *   const piece = ambiform('#stage', { front: '光影', side: '時間' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 ambiform.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={ambiform} style={{ height: 480 }} />，選項寫成屬性。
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
 * 軌道　drop 落下、sun 日出日落、slide 影子偏移、orbit 鏡頭繞行、rise 鏡頭高度、dolly 鏡頭遠近、twist 轉身、leave 升空
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 兩個詞都直排，一到四個字最好看；超過五個字會分成兩座，最多十個字。
 * · 字數不同時短的會重複補滿；筆畫粗的字最清楚，建議字重 700 以上。
 * · 每個像素都做光線步進，手機上建議高度不超過 600 px。
 * · 左右拖曳可以轉動，放開會停在讀得懂的那兩面。
 *
 * 選項
 *   front        '光影'                文字，最多 10 字          正面的字：直排，最多十個字；超過五個字會分成兩座
 *   side         '時間'                文字，最多 10 字          側面的字：最多十個字；字數不同時，短的一邊會重複補滿
 *   font         字重與字體名稱                                  字體
 *                '900 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   paint        '#c9405f'             顏色                      空間顏色：牆、地板與台座同一個顏色，層次全部來自光
 *   stone        '#f6e7da'             顏色                      立體字顏色
 *   sunA         '#ffdcb0'             顏色                      正面的光
 *   sunB         '#a9b4ff'             顏色                      側面的光
 *   sun          8                     4–40 °                    日照角度：越高，牆上的字越往地板滑落
 *   soft         0.3                   0–1                       影子柔邊
 *   grain        0.5                   0–1                       灰泥顆粒
 *   zoom         1                     0.6–1.3 ×                 取景
 *   shutter      180                   0–360 °                   快門角度：動態模糊的長度，0 = 關閉
 *   room         true                  true | false              牆與地板：關閉時只留下立體字，背景透明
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
type Param = NumParam | TextParam | ColorParam | ColorsParam | FlagParam | PickParam<any> | FontParam;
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

const nobody: Touch = { t: 0, x: 0.5, y: 0.5, down: false, over: false };

class InputTrack {
  touches: Touch[] = [];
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
  get last(): number {
    return this.touches.length ? this.touches[this.touches.length - 1].t : 0;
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
  /** Ask for a redraw while paused. */
  invalidate(): void;
}

interface Renderer {
  /** Size, options or fonts changed. Rebuild what depends on them; return the number of staggered units. */
  layout(changed: ReadonlySet<string>): number;
  draw(f: Frame): void;
  /** Is there something to grab at this point (fractions of the stage)? Without it the whole stage reacts. */
  grab?(x: number, y: number): boolean;
  /** Input changed from this moment on: forget whatever was simulated after it. */
  onInput?(t: number): void;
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
  /** What a screen reader hears. */
  say(o: Values<P> & CommonOptions): string;
}

type OptionsOf<P extends Params> = Partial<Values<P>> & Partial<CommonOptions> & { score?: ScoreEdit };
type PieceEvent = 'play' | 'pause' | 'end' | 'loop' | 'tick' | 'change' | 'take' | 'ready' | 'fail' | 'recover';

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
    let held = false; // paused or seeked on purpose: autoplay keeps its hands off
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
    const length = () => (score ? Math.max(opts.exit && !takeEnd ? score.end : score.hold, takeEnd) : 0);

    const host: Host<Values<P>> = {
      root: art,
      get opts() { return opts; },
      get score() { return score; },
      get width() { return width; },
      get height() { return height; },
      get dpr() { return baseDpr() * Math.max(0.42, Math.sqrt(quality())); },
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
      invalidate: () => wake(),
    };
    const fonts: Promise<unknown>[] = [];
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
      if (!takeEnd) input.touches = def.demo ? def.demo(opts, score) : [];
      voice.textContent = def.say(opts);
      emit('change');
    }
    /** An error out of a renderer: the card's fault is survived, anything else is a mistake that must be seen. */
    function stumble(err: unknown) {
      const said = String((err as Error)?.message ?? err);
      if (canvases.some((c) => backends.get(c)?.lost())) return lose();
      if (!/^shader/.test(said) || !onCard()) throw err;
      fail(said, 'compile', false);
    }
    function paint(t: number, must = false) {
      relayout(must || !!fixed);
      if (failed) {
        extra?.draw(opts, def.say(opts), width, height, baseDpr(), t, score.hold, score.end);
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
      try { renderer.draw({ t: opts.exit && !takeEnd ? t : Math.min(t, score.hold), clock: t, still, quality: asked }); }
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
        const end = length();
        if (time >= end) {
          time = end;
          if (opts.loop) {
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
      held = false;
      if (posing || (score && time >= length() - 1e-3)) { time = 0; resting = 0; }
      posing = false;
      playing = true;
      before = 0;
      if (visible) start(frame);
      emit('play');
    };
    const pause = () => {
      begun = held = true;
      if (!playing) return;
      playing = false;
      wake();
      emit('pause');
    };
    const seek = (t: number, at = false) => {
      begun = held = true;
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
    const dropTake = () => {
      takeEnd = 0;
      loaded = false;
      pending.add('take'); // brings the demo pass back
      renderer?.onInput?.(0);
      wake();
    };

    /* ---- gestures become recordings ---- */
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
        if (!at || !renderer || !opts.interactive) return;
        const first = !takeEnd;
        if (first) {
          // First contact: the demo pass is kept up to now, the visitor owns the rest.
          if (score) time = Math.min(time, score.hold);
          input.touches = input.touches.filter((q) => q.t < time);
        }
        loaded = false;
        resting = 0;
        posing = false;
        takeEnd = time + (def.settle ?? 2);
        if (first) emit('take');
        input.record({ t: time + 1e-4, ...at, down, over });
        renderer.onInput?.(time);
        if (!playing) { playing = true; before = 0; begun = true; held = false; emit('play'); }
        wake();
      };
      const press = (e: PointerEvent) => {
        maybe = null;
        finger = e.pointerId;
        fresh = takeEnd ? null : { playing, time };
        try { root.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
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
        record(e, false, e.pointerType === 'mouse');
      });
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
    const poster = () => (score ? score.hold : 0) * (def.poster ?? 1);
    const pose = () => { time = poster(); posing = true; wake(); };
    const wantStart = () => {
      if (begun || !visible || !roomy()) return;
      relayout();
      if (reduced.matches || opts.trigger !== 'visible') return pose();
      // Do not start on a fallback font: give web fonts a moment.
      begun = true;
      const go = () => { if (!dead && !playing && !held && opts.trigger === 'visible' && (posing || time === 0)) play(); };
      if (fonts.length) void within(patience, ...fonts).then(go);
      else go();
    };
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
      if (!begun && (opts.trigger !== 'visible' || reduced.matches)) { time = poster(); posing = true; }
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
        for (const [k, v] of Object.entries(tidy(rest))) {
          if (opts[k as keyof O] === v) continue;
          opts = { ...opts, [k]: v };
          if (clockOnly.has(k)) { emit('change'); continue; }
          pending.add(k);
        }
        if ('trigger' in next) wantStart();
        if (!pending.size) return;
        relayoutIfSized();
        pending.size || (dirty = true);
        time = Math.min(time, score ? length() : time);
        if (posing) time = poster();
        wake();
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
        if (!gl.isContextLost()) throw new Error(`shader: ${said.trim().slice(0, 600)}`);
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
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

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

/* ============================================================================= pieces/ambiform */

/**
 * Ambiform: a tower of solids that reads one word from the front and another from the side.
 *
 * Every block is the intersection of two glyphs, one pushed through it along z and one along x.
 * The intersection is ray-marched from distance fields, so any two words in any font work.
 * Two suns throw both readings onto the walls at the same time, and one day passes per loop.
 */
const params = {
  front: text('光影', '正面的字', { max: 10, hint: '直排，最多十個字；超過五個字會分成兩座' }),
  side: text('時間', '側面的字', { max: 10, hint: '最多十個字；字數不同時，短的一邊會重複補滿' }),
  font: font('900 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  paint: color('#c9405f', '空間顏色', { hint: '牆、地板與台座同一個顏色，層次全部來自光' }),
  stone: color('#f6e7da', '立體字顏色'),
  sunA: color('#ffdcb0', '正面的光'),
  sunB: color('#a9b4ff', '側面的光'),
  sun: num(8, '日照角度', { min: 4, max: 40, step: 1, unit: '°', hint: '越高，牆上的字越往地板滑落' }),
  soft: num(0.3, '影子柔邊', { min: 0, max: 1 }),
  grain: num(0.5, '灰泥顆粒', { min: 0, max: 1 }),
  zoom: num(1, '取景', { min: 0.6, max: 1.3, unit: '×' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
  room: flag(true, '牆與地板', { hint: '關閉時只留下立體字，背景透明' }),
};
type Options = Values<typeof params> & CommonOptions;

const ROWS = 5; // blocks in one tower
const MAX = ROWS * 2;
const CELL = 208; // distance-field pixels per block
const PITCH = 1.1; // block to block; the rest is clear air, so characters stay apart in the shadow
const FOOT = 0.34; // height of the plinth: it keeps the shadow of the lowest character off the floor
const SPREAD = 0.64; // how far two towers stand from the middle, along the diagonal

function score(_: Options, rows: number): Score {
  const land = 0.66;
  const each = 0.14;
  const a = land + (rows - 1) * each; // the top block has landed
  const turn = 0.17;
  const b = a + 3.75 + (rows - 1) * turn; // the top block has turned
  const out = b + 1.75;
  return {
    tracks: {
      drop: { label: '落下', unit: '層', each, keys: [{ t: 0.12, v: 1, e: curves.fall }, { t: land, v: 0, e: curves.toss }, { t: land + 0.1, v: 0.03, e: curves.fall }, { t: land + 0.2, v: 0 }] },
      sun: { label: '日出日落', keys: [{ t: 0, v: 0, e: [0.3, 0, 0.2, 1] }, { t: 0.85, v: 1 }, { t: out - 0.1, v: 1, e: [0.6, 0, 0.75, 0.8] }, { t: out + 1.15, v: 0 }] },
      slide: { label: '影子偏移', unit: '格', keys: [{ t: 0.1, v: 1.5, e: curves.settle }, { t: a + 0.45, v: 0.38, e: 'linear' }, { t: a + 1.65, v: 0.3, e: curves.swing }, { t: a + 2.7, v: 1.06, e: 'linear' }, { t: a + 3.1, v: 1.1, e: curves.swing }, { t: b, v: 1.5, e: 'linear' }, { t: out, v: 1.6, e: curves.gather }, { t: out + 1.1, v: 1.9 }] },
      orbit: { label: '鏡頭繞行', unit: '°', keys: [{ t: 0, v: 56, e: [0.3, 0.2, 0.3, 1] }, { t: a + 0.5, v: 47, e: 'linear' }, { t: a + 1.5, v: 43.5, e: [0.7, 0, 0.14, 1] }, { t: a + 2.6, v: 9, e: 'linear' }, { t: a + 3.1, v: 6.5, e: curves.swing }, { t: b + 0.1, v: -6, e: 'linear' }, { t: out, v: -9, e: [0.7, 0, 0.3, 1] }, { t: out + 1.35, v: 56 }] },
      rise: { label: '鏡頭高度', keys: [{ t: 0, v: 0.3, e: curves.settle }, { t: a + 0.6, v: 0.13, e: 'linear' }, { t: a + 1.5, v: 0.11, e: curves.swing }, { t: a + 2.5, v: 0.02, e: 'linear' }, { t: out, v: 0.05, e: [0.7, 0, 0.3, 1] }, { t: out + 1.35, v: 0.3 }] },
      dolly: { label: '鏡頭遠近', keys: [{ t: 0, v: 1.2, e: curves.settle }, { t: a + 0.7, v: 1.02, e: 'linear' }, { t: a + 1.5, v: 0.98, e: curves.swing }, { t: a + 2.6, v: 1, e: 'linear' }, { t: out, v: 0.95, e: [0.7, 0, 0.3, 1] }, { t: out + 1.35, v: 1.2 }] },
      twist: { label: '轉身', unit: '°', each: turn, keys: [{ t: a + 2.85, v: 0, e: [0.4, 0, 0.6, 1] }, { t: a + 3.1, v: 8, e: [0.55, 0, 0.25, 1] }, { t: a + 3.55, v: -97, e: curves.swing }, { t: a + 3.8, v: -90 }] },
      leave: { label: '升空', unit: '層', each: 0.1, keys: [{ t: out + 0.05, v: 0, e: [0.4, 0, 0.6, 1] }, { t: out + 0.25, v: -0.02, e: curves.gather }, { t: out + 0.8, v: 1 }] },
    },
    marks: [{ t: land, label: '落地' }, { t: a + 0.55, label: '兩面影子' }, { t: a + 2.5, label: '正面' }, { t: b, label: '側面' }],
    hold: out,
    end: out + 1.35,
  };
}

/** Two versions of one shader: the pixels around the towers never pay for marching through them. */
const ambiformFrag = (carved: boolean) => `#version 300 es
precision highp float;
#define CARVED ${+carved}
#define MAX ${MAX}
in vec2 uv;
out vec4 o;
uniform sampler2D glyphs;   // distances in block units. r, g: what is carved; b, a: the two glyphs as drawn
uniform sampler2D plaster;  // r: broad unevenness, g: fine tooth, b, a: slope of the surface
uniform vec2 res, jitter;
uniform int count, moments;
uniform bool moving;        // at least one block is on its way
uniform bool quick;         // playing: shadows blur by formula, only the blocks themselves are sampled over time
uniform float room, soft, grain, wall, foot, spread, towers, day;
uniform vec4 from[MAX], to[MAX]; // each block as the shutter opens and closes: x, y, z, turn
uniform vec4 turns[MAX];         // cosine and sine of both turns
uniform vec2 fill[MAX];          // how far the front and side faces have filled in
uniform vec3 eye, look, night;   // night: how high darkness stands for either sun, and how soft its edge is
uniform float fov, phase;
uniform vec3 paint, stone, dirA, dirB, sunA, sunB, sky;
${glslKit}
const float HALF = 0.497;
const float PLATE = 0.1;  // thickness of a filled-in face
const float BLOCK = 0.62; // half width of a plinth
const float FAR = 60.0;

vec4 pose[MAX]; // x, y, z of the centre, then
vec2 spin[MAX]; // cosine and sine of the turn
float blur[MAX]; // how much of its movement a shadow shows as softness instead

void poseAt(float m) {
  for (int k = 0; k < count; k++) {
    pose[k] = mix(from[k], to[k], m);
    vec2 s = mix(turns[k].xy, turns[k].zw, m);
    spin[k] = s * inversesqrt(dot(s, s));
    blur[k] = quick ? 0.4 * abs(to[k].y - from[k].y) + 0.2 * abs(to[k].w - from[k].w) : 0.0;
  }
}
vec2 turn(vec2 v, vec2 s) { return vec2(s.x * v.x - s.y * v.y, s.y * v.x + s.x * v.y); }
vec2 back(vec2 v, vec2 s) { return vec2(s.x * v.x + s.y * v.y, s.x * v.y - s.y * v.x); }

/* Maximum with a small worn edge that catches the light. */
float worn(float a, float b) {
  float e = max(0.016 - abs(a - b), 0.0) / 0.016;
  return max(a, b) + e * e * 0.004;
}
/*
 One block in its own space: the front glyph pushed along z, the side glyph along x, intersected.
 A glyph's distance only shrinks as fast as a ray moves across that glyph's plane, so a ray that runs
 almost straight through a gap may leap far beyond the plain distance. leap says how far.
 pace: one over the ray's speed across the front glyph, across the side glyph, along x, along z.
*/
float leap;
float field(int k, vec3 p, vec4 pace) {
  vec3 q = clamp(p, -HALF, HALF);
  float row = (float(k) + 0.5 - q.y) / float(count);
  vec4 A = textureLod(glyphs, vec2(q.x + 0.5, row), 0.0);
  vec4 B = textureLod(glyphs, vec2(0.5 - q.z, row), 0.0);
  // Where a glyph has a gap, a spine holds up the other one. It draws back when that glyph faces the camera.
  float d = worn(max(A.r, A.b - 4.0 * fill[k].x), max(B.g, B.a - 4.0 * fill[k].y));
  leap = max(A.r * pace.x, B.g * pace.y);
  // A word that faces the camera fills in flush with the front plane, so its strokes read without steps.
  vec2 face = vec2(A.b, B.a) + fill[k], deep = 0.5 - PLATE - p.zx;
  d = min(d, min(max(face.x, deep.x), max(face.y, deep.y)));
  leap = min(leap, min(max(face.x * pace.x, deep.x * pace.w), max(face.y * pace.y, deep.y * pace.z)));
  vec3 a = abs(p) - HALF;
  return worn(d, max(a.x, max(a.y, a.z)));
}
float field(int k, vec3 p) { return field(k, p, vec4(1)); }
vec4 paceOf(vec3 d) { return 0.96 / max(vec4(length(d.xy), length(d.zy), abs(d.x), abs(d.z)), 0.02); }
/* Where a ray is inside a box around the origin. Empty when x > y. */
vec2 inside(vec3 ro, vec3 rd, vec3 h) {
  vec3 i = 1.0 / rd, a = (-h - ro) * i, b = (h - ro) * i;
  vec3 lo = min(a, b), hi = max(a, b);
  return vec2(max(max(lo.x, lo.y), lo.z), min(hi.x, min(hi.y, hi.z)));
}
/* Light left at a point of block k, looking towards a sun through the rest of that block. */
float selfShade(int k, vec3 q, vec3 l) {
  float t = 0.02, lit = 1.0, end = inside(q, l, vec3(HALF)).y;
  float hard = mix(90.0, 12.0, soft);
  vec4 pace = paceOf(l);
  for (int i = 0; i < 14; i++) {
    if (t > end) break;
    float d = field(k, q + l * t, pace);
    lit = min(lit, 0.5 + 0.5 * hard * d / max(t, 0.25));
    if (lit <= 0.0) return 0.0;
    t += max(leap, 0.028);
  }
  return lit * lit * (3.0 - 2.0 * lit);
}
/*
 Shadow on the room. The sun shines through each block squarely and only then slants down to the wall,
 so the shadow is the exact silhouette: a real low sun would smear the strokes over the block's depth.
*/
float shadow(vec3 p, vec3 l, bool front) {
  float lit = 1.0;
  int all = int(towers);
  for (int j = 0; j < all; j++) {
    vec3 c = pose[j].xyz;
    float s = front ? (c.z - p.z) / l.z : (c.x - p.x) / l.x;
    vec3 h = p + l * s;
    // Sideways, every tower's shadow drifts equally far by the time it meets the wall, so two columns keep their distance.
    float u = front ? p.x + l.x * s * wall / (wall + c.z) - c.x : p.z + l.z * s * wall / (wall + c.x) - c.z;
    float w = (0.003 + 0.045 * soft) * clamp(s / wall, 0.12, 1.3);
    // The plinth. Beyond its width there is nothing of this tower to look for.
    if (s > BLOCK) lit *= smoothstep(-w, w, max(abs(u) - BLOCK, h.y - foot));
    for (int k = s > 0.0 && abs(u) < 0.8 ? j : count; k < count; k += all) {
      float y = h.y - pose[k].y, v = w + blur[k];
      if (abs(y) > 0.5 + v) continue;
      vec2 ro = turn(front ? vec2(u, 0) : vec2(0, u), spin[k]);
      vec2 rd = turn(front ? vec2(0, 1) : vec2(1, 0), spin[k]);
      float row = (float(k) + 0.5 - clamp(y, -HALF, HALF)) / float(count);
      // Square to the light, a block shows its word as drawn. Otherwise walk through it.
      bool square = max(abs(rd.x), abs(rd.y)) > 0.9999;
      vec2 i = 1.0 / (rd + vec2(equal(rd, vec2(0))) * 1e-6), a = (-HALF - ro) * i, b = (HALF - ro) * i, lo = min(a, b), hi = max(a, b);
      float t = square ? 0.0 : max(lo.x, lo.y), end = square ? 0.0 : min(hi.x, hi.y), d = 1.0;
      for (int m = 0; m < 20 && t <= end && d > -v; m++) {
        vec2 q = ro + rd * t;
        vec4 A = textureLod(glyphs, vec2(q.x + 0.5, row), 0.0), B = textureLod(glyphs, vec2(0.5 - q.y, row), 0.0);
        if (square) { d = max(abs(u) - 0.5, abs(rd.y) > 0.5 ? A.b : B.a); break; }
        float e = max(A.r, B.g);
        d = min(d, e);
        t += max(abs(e), 0.02);
      }
      lit *= smoothstep(-v, v, max(d, abs(y) - 0.5));
    }
  }
  return lit;
}
/* Day comes down the walls and night climbs them. The last light is the reddest. */
vec3 sunlight(vec3 c, float y, float line) {
  float s = smoothstep(line, line + night.z, y);
  return c * s * mix(vec3(1.15, 0.5, 0.28), vec3(1), s);
}

vec4 render(vec3 rd) {
  float far = FAR;
  vec3 n = vec3(0);
  bool onFoot = false;
  if (room > 0.5) {
    vec3 t = vec3(-wall - eye.x, -eye.y, -wall - eye.z) / rd;
    if (rd.y < 0.0 && t.y < far) { far = t.y; n = vec3(0, 1, 0); }
    if (rd.x < 0.0 && t.x < far) { far = t.x; n = vec3(1, 0, 0); }
    if (rd.z < 0.0 && t.z < far) { far = t.z; n = vec3(0, 0, 1); }
    vec3 h = vec3(BLOCK, foot * 0.5, BLOCK);
    for (float k = 0.0; k < towers; k++) {
      vec3 ro = eye - vec3(spread * (1.0 - 2.0 * k), foot * 0.5, spread * (2.0 * k - 1.0));
      vec2 s = inside(ro, rd, h);
      if (s.x < s.y && s.x > 0.0 && s.x < far) {
        far = s.x;
        onFoot = true;
        vec3 q = (ro + rd * far) / h, a = abs(q);
        n = a.x > a.y && a.x > a.z ? vec3(sign(q.x), 0.0, 0.0) : a.y > a.z ? vec3(0.0, sign(q.y), 0.0) : vec3(0.0, 0.0, sign(q.z));
      }
    }
  }
  int hit = -1;
  float eps = 0.3 / (fov * res.y); // a small part of a pixel at that distance
  vec3 q = vec3(0);
#if CARVED
  for (int k = 0; k < count; k++) {
    vec3 ro = eye - pose[k].xyz, d = rd;
    ro.xz = turn(ro.xz, spin[k]);
    d.xz = turn(d.xz, spin[k]);
    vec2 s = inside(ro, d, vec3(HALF));
    float t = max(s.x, 0.0), end = min(s.y, far);
    vec4 pace = paceOf(d);
    for (int i = 0; i < 32; i++) {
      if (t > end) break;
      float e = field(k, ro + d * t, pace);
      if (e < eps * t) { hit = k; far = t; q = ro + d * t; break; }
      t += max(leap, 0.0025);
    }
  }
#endif
  if (far >= FAR) return vec4(0);

  vec3 pos = eye + rd * far, own = paint;
  float ao = 1.0;
  vec2 skin;
  vec3 la = dirA, lb = dirB;
  if (hit >= 0) {
    own = stone;
    vec2 e = vec2(0.009, -0.009);
    n = normalize(e.xyy * field(hit, q + e.xyy) + e.yyx * field(hit, q + e.yyx) + e.yxy * field(hit, q + e.yxy) + e.xxx * field(hit, q + e.xxx));
    // One look at how much open air there is in front of the surface.
    vec3 a = q + n * 0.13;
    float air = max(field(hit, a), length(max(abs(a) - HALF, 0.0)));
    ao = clamp(air / 0.13, 0.0, 1.0) * 0.72 + 0.28;
    la.xz = turn(la.xz, spin[hit]);
    lb.xz = turn(lb.xz, spin[hit]);
    vec3 m = abs(n);
    skin = (m.x > m.y && m.x > m.z ? q.zy : m.y > m.z ? q.xz : q.xy) + float(hit) * 0.37;
  } else {
    skin = n.x != 0.0 ? pos.zy + 7.0 : n.y != 0.0 ? pos.xz : pos.xy + 13.0;
    // What light is left where planes meet and around the plinths.
    if (n.y == 0.0) ao *= 1.0 - 0.36 * exp(-pos.y * (onFoot ? 7.0 : 1.7));
    if (!onFoot && n.x == 0.0) ao *= 1.0 - 0.34 * exp(-(pos.x + wall) * 1.5);
    if (!onFoot && n.z == 0.0) ao *= 1.0 - 0.34 * exp(-(pos.z + wall) * 1.5);
    if (n.y != 0.0) for (float k = 0.0; k < towers; k++) {
      vec2 c = spread * vec2(1.0 - 2.0 * k, 2.0 * k - 1.0);
      if (!onFoot) ao *= 1.0 - 0.55 * exp(-length(max(abs(pos.xz - c) - BLOCK, 0.0)) * 5.0);
    }
    // Contact shadow under the lowest block of a tower.
    if (onFoot && n.y > 0.0) for (int k = count - int(towers); k < count; k++) {
      vec2 p = abs(turn(pos.xz - pose[k].xz, spin[k]));
      ao *= 1.0 - 0.5 * exp(-max(max(p.x, p.y) - 0.42, 0.0) * 8.0 - max(pose[k].y - 0.5 - foot, 0.0) * 5.0);
    }
  }

  vec3 broad = textureLod(plaster, skin * 0.31, 0.0).rgb;
  vec4 tooth = textureLod(plaster, skin * 1.7, clamp(log2(far * 435.0 / (fov * res.y)) , 0.0, 6.0));
  vec3 side = normalize(abs(n.y) > 0.9 ? cross(n, vec3(0, 0, 1)) : cross(n, vec3(0, 1, 0)));
  vec2 slope = (tooth.ba - 0.5) * grain;
  vec3 bump = normalize(n + side * slope.x + cross(n, side) * slope.y);

  // Each sun arrives as a broad beam, brightest around the towers.
  vec3 c = pos - vec3(0, foot + 1.0, 0);
  float a = max(dot(bump, la), 0.0) * step(0.0, dot(n, la)), b = max(dot(bump, lb), 0.0) * step(0.0, dot(n, lb));
  a *= 1.0 - 0.6 * smoothstep(1.2, 4.6, length(c - dirA * dot(c, dirA)));
  b *= 1.0 - 0.6 * smoothstep(1.2, 4.6, length(c - dirB * dot(c, dirB)));
  if (hit >= 0) {
    vec3 s = q + n * 0.006;
    if (a > 0.0) a *= selfShade(hit, s, la);
    if (b > 0.0) b *= selfShade(hit, s, lb);
  } else {
    // The side sun only grazes the back wall from behind, and the front sun the side wall.
    for (int i = n.x == 0.0 ? 0 : 1; i < (n.z == 0.0 ? 2 : 1); i++) {
      bool front = i == 0;
      float x = shadow(pos, front ? dirA : dirB, front);
      if (front) a *= x; else b *= x;
    }
  }
  vec3 tint = own * (1.0 + ((broad.r - 0.5) * 0.2 + (tooth.g - 0.5) * 0.24) * grain);
  // Light that has already bounced off painted walls comes back more saturated.
  vec3 bounce = own * paint * (0.62 + 0.2 * n.y) * dot(sunA + sunB, vec3(0.16)) * day;
  vec3 light = a * sunlight(sunA, pos.y, night.x) + b * sunlight(sunB, pos.y, night.y);
  vec3 lit = tint * (light + sky * ao * (0.7 + 0.3 * n.y)) + bounce * ao;
  // Gentle shoulder so sunlit planes keep their hue instead of clipping.
  return vec4(lit / (1.0 + max(max(lit.r, lit.g), lit.b) * 0.2), 1.0);
}

/* Does anything that moves during this exposure touch what the pixel sees, directly or as a shadow? */
bool busy(vec3 rd) {
#if !CARVED
  if (quick) return false;
#endif
  vec3 p = vec3(0);
  float t = FAR;
  if (rd.y < 0.0) t = -eye.y / rd.y;
  if (rd.x < 0.0) t = min(t, (-wall - eye.x) / rd.x);
  if (rd.z < 0.0) t = min(t, (-wall - eye.z) / rd.z);
  p = eye + rd * t;
  for (int k = 0; moving && k < count; k++) {
    vec4 d = abs(to[k] - from[k]);
    if (d.y < 0.002 && d.w < 0.003) continue;
    vec3 c = 0.5 * (from[k] + to[k]).xyz;
    float tall = 0.56 + 0.5 * d.y;
    vec2 e = eye.xz - c.xz;
    float near = -dot(e, rd.xz) / dot(rd.xz, rd.xz);
    if (length(e + rd.xz * near) < 0.76 && abs(eye.y + rd.y * near - c.y) < tall + abs(rd.y)) return true;
    if (quick || room < 0.5) continue;
    vec3 a = p + dirA * (c.z - p.z) / dirA.z - c, b = p + dirB * (c.x - p.x) / dirB.x - c;
    if ((abs(a.x) < 0.78 && abs(a.y) < tall) || (abs(b.z) < 0.78 && abs(b.y) < tall)) return true;
  }
  return false;
}

void main() {
  vec2 p = ((gl_FragCoord.xy + jitter) * 2.0 - res) / res.y;
  vec3 f = normalize(look - eye), r = normalize(cross(f, vec3(0, 1, 0))), u = cross(r, f);
  vec3 rd = normalize(f * fov + r * p.x + u * p.y);
  rd += vec3(equal(rd, vec3(0))) * 1e-6;
  // Motion blur is paid for only by the pixels that need it: they look at several moments of the open shutter.
  bool blurs = busy(rd);
  int n = blurs ? moments : 1;
  float start = blurs ? fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + phase) : 0.5;
  o = vec4(0);
  for (int i = 0; i < n; i++) {
    poseAt((float(i) + start) / float(n));
    o += render(rd);
  }
  o /= float(n);
}`;

/** One glyph as a CELL-sized mask that fills its block, or nothing. */
function ambiformMask(ch: string | undefined, face: string): Uint8ClampedArray {
  const S = CELL;
  const out = new Uint8ClampedArray(S * S);
  if (!ch) return out;
  const px = S * 1.5;
  const r = rasterize(ch, face, px, 0);
  let x0 = r.width, x1 = 0, y0 = r.height, y1 = 0;
  const img = new ImageData(r.width, r.height);
  for (let i = 0; i < r.data.length; i++) {
    img.data[i * 4 + 3] = r.data[i];
    if (r.data[i] > 127) { const x = i % r.width, y = (i / r.width) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  }
  if (x1 <= x0 || y1 <= y0) return out;
  const src = document.createElement('canvas');
  src.width = r.width;
  src.height = r.height;
  src.getContext('2d')!.putImageData(img, 0, 0);
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const room = S * 0.96;
  // Tall enough characters fill the block. A dash or a comma keeps the size it has in the line.
  const tall = y1 - y0 > px * 0.45;
  const k = tall ? room / (y1 - y0) : room / (px * 0.92);
  const w = Math.min(room, (x1 - x0) * k * (tall ? 1.08 : 1));
  const h = (y1 - y0) * k;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, x0, y0, x1 - x0, y1 - y0, (S - w) / 2, (S - h) / 2, w, h);
  const d = ctx.getImageData(0, 0, S, S).data;
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3];
  return out;
}

/** Binomial blur of a square field along one direction: 1 4 6 4 1. */
function ambiformBlur(d: Float32Array, S: number, step: number): Float32Array {
  const out = new Float32Array(S * S);
  const last = S - 1;
  for (let i = 0; i < out.length; i++) {
    const p = step === 1 ? i % S : (i / S) | 0;
    const q = (o: number) => d[i + (clamp(p + o, 0, last) - p) * step];
    out[i] = (q(-2) + q(2) + 4 * (q(-1) + q(1)) + 6 * d[i]) / 16;
  }
  return out;
}

/** Stack two words into one distance field. Characters run down a tower, then on to the next one. */
function ambiformCarve(o: Options) {
  const letters = (s: string) => graphemes(s.replace(/\s/g, '')).slice(0, MAX);
  const a = letters(o.front);
  const b = letters(o.side);
  const long = Math.max(a.length, b.length, 1);
  const towers = long > ROWS ? 2 : 1;
  const rows = Math.ceil(long / towers);
  // Blocks are stored row by row; the shorter word starts over until every block has a character.
  const order = Array.from({ length: rows * towers }, (_, k) => ((k % towers) * rows + ((k / towers) | 0)));
  const S = CELL;
  const n = order.length;
  const data = new Float32Array(S * S * n * 4).fill(1);
  order.forEach((i, k) => {
    // An odd word leaves the last place of the second tower empty.
    const pick = (w: string[]) => (i < long && w.length ? w[i % w.length] : undefined);
    const A = ambiformMask(pick(a), o.font);
    const B = ambiformMask(pick(b), o.font);
    const inked = (m: Uint8ClampedArray) => Array.from({ length: S }, (_, y) => m.subarray(y * S, y * S + S).some((v) => v > 127));
    const ia = inked(A);
    const ib = inked(B);
    // Where one glyph has a gap and the other has ink, nothing would be left standing.
    // Give the empty one a thin spine there, unless the gap is too small to notice.
    const mend = (mask: Uint8ClampedArray, own: boolean[], other: boolean[]) => {
      const m = mask.slice();
      for (let y = 0; y < S; y++) {
        let end = y;
        while (end < S && !own[end] && other[end]) end++;
        if (end - y > S * 0.03) for (let r = Math.max(0, y - 1); r < Math.min(S, end + 1); r++) m.fill(255, r * S + ((S * 0.46) | 0), r * S + ((S * 0.54) | 0));
        y = Math.max(y, end);
      }
      return m;
    };
    [mend(A, ia, ib), mend(B, ib, ia), A, B].forEach((m, c) => {
      const d = distanceField({ data: m, width: S, height: S });
      // A light blur takes the pixel staircase out of slanted strokes without moving their edges.
      const e = ambiformBlur(ambiformBlur(d, S, 1), S, S);
      for (let i = 0; i < S * S; i++) data[(k * S * S + i) * 4 + c] = Math.min(e[i] / S, 1);
    });
  });
  // Half the width of the boldest stroke.
  const thick = -data.reduce((m, v) => Math.min(m, v), 0);
  // Chinese columns run from right to left, Latin ones from left to right.
  return { data, thick, rows, towers, blocks: n, right: !a.length || isCjk(a[0]) };
}

/** A tile of plaster: broad unevenness, fine tooth and the slope of the tooth. */
function ambiformPlaster(seed: number) {
  const S = 256;
  const rnd = stream(seed + 11);
  const layer = (cells: number) => {
    const g = Float32Array.from({ length: cells * cells }, rnd);
    const f = S / cells;
    const out = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const cx = (x / f) | 0, cy = (y / f) | 0;
        const u = smooth(0, 1, x / f - cx), v = smooth(0, 1, y / f - cy);
        const q = (i: number, j: number) => g[((cy + j) % cells) * cells + ((cx + i) % cells)];
        out[y * S + x] = (q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - v) + (q(0, 1) * (1 - u) + q(1, 1) * u) * v;
      }
    }
    return out;
  };
  const [b0, b1, f0, f1] = [6, 15, 64, 128].map(layer);
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const high = (k: number) => f0[k] * 0.6 + f1[k] * 0.4;
      const dx = high(y * S + ((x + 1) % S)) - high(i);
      const dy = high(((y + 1) % S) * S + x) - high(i);
      data.set([(b0[i] * 0.6 + b1[i] * 0.4) * 255, high(i) * 255, clamp(0.5 + dx * 0.6) * 255, clamp(0.5 + dy * 0.6) * 255], i * 4);
    }
  }
  return { data, width: S, height: S, channels: 4 as const };
}

/** When a falling block first touches down, or never if the track has been flattened. */
const landing = (drop: Track) => drop.keys.find((k, i) => i > 0 && k.v <= 0 && drop.keys[i - 1].v > 0)?.t ?? Infinity;

interface Spin { owned: boolean; yaw: number; grabX: number; grabYaw: number; held: boolean; a: Float64Array; v: Float64Array }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const film = new Shutter(g);
  const open = g.program(quadVert, ambiformFrag(false));
  const carved = g.program(quadVert, ambiformFrag(true));
  const rad = Math.PI / 180;
  const quarter = Math.PI / 2;
  let glyphs: Tex | null = null;
  let plaster: Tex | null = null;
  let form = { rows: 1, towers: 1, blocks: 1, right: true, thick: 0 };
  const from = new Float32Array(MAX * 4);
  const to = new Float32Array(MAX * 4);
  const turns = new Float32Array(MAX * 4);
  const fill = new Float32Array(MAX * 2);

  /** The part of the picture, in pixels, that the blocks can touch while the shutter is open. */
  const around = (eye: number[], look: number[], fov: number, blocks: number, w: number, h: number) => {
    const f = [0, 1, 2].map((i) => look[i] - eye[i]);
    const far = Math.hypot(f[0], f[1], f[2]);
    const flat = Math.hypot(f[0], f[2]);
    const box = [w, h, 0, 0];
    for (let k = 0; k < blocks; k++) for (const p of [from, to]) for (let c = 0; c < 8; c++) {
      const yaw = p[k * 4 + 3];
      const u = c & 1 ? 0.52 : -0.52;
      const v = c & 4 ? 0.52 : -0.52;
      const x = p[k * 4] + Math.cos(yaw) * u + Math.sin(yaw) * v - eye[0];
      const y = p[k * 4 + 1] + (c & 2 ? 0.51 : -0.51) - eye[1];
      const z = p[k * 4 + 2] - Math.sin(yaw) * u + Math.cos(yaw) * v - eye[2];
      const deep = Math.max(0.1, (x * f[0] + y * f[1] + z * f[2]) / far);
      const px = (((z * f[0] - x * f[2]) / flat) * fov * h) / deep / 2 + w / 2;
      const py = (((y * flat * flat - (x * f[0] + z * f[2]) * f[1]) / flat / far) * fov * h) / deep / 2 + h / 2;
      box[0] = Math.min(box[0], px - 2);
      box[1] = Math.min(box[1], py - 2);
      box[2] = Math.max(box[2], px + 2);
      box[3] = Math.max(box[3], py + 2);
    }
    const [x0, y0] = [clamp(Math.floor(box[0]), 0, w), clamp(Math.floor(box[1]), 0, h)];
    return [x0, y0, clamp(Math.ceil(box[2]), x0, w), clamp(Math.ceil(box[3]), y0, h)];
  };

  const twist = (t: number, row: number) => at(host.score, 'twist', Math.min(t, host.score.hold), row) * rad;
  // Two of the four sides show their word the right way round: 0 and -90 degrees.
  const readable = (yaw: number) => {
    const near = (q: number) => Math.round((yaw - q) / (4 * quarter)) * 4 * quarter + q;
    return Math.abs(near(0) - yaw) <= Math.abs(near(-quarter) - yaw) ? near(0) : near(-quarter);
  };
  // Dragging turns the lowest row; each row above follows the one below, a little late.
  // From the first touch on the visitor's hand replaces the scripted turn.
  const sim = new Sim<Spin>({
    dt: 1 / 240,
    init: () => ({ owned: false, yaw: 0, grabX: 0, grabYaw: 0, held: false, a: new Float64Array(ROWS), v: new Float64Array(ROWS) }),
    clone: (s) => ({ ...s, a: s.a.slice(), v: s.v.slice() }),
    advance(s, t, input: InputTrack) {
      const q = input.at(t);
      if (!s.owned && !q.down) return;
      if (!s.owned) {
        for (let r = 0; r < ROWS; r++) s.a[r] = twist(t, r);
        s.yaw = s.a[0];
        s.owned = true;
      }
      if (q.down && !s.held) { s.grabX = q.x; s.grabYaw = s.yaw; }
      if (q.down) s.yaw = s.grabYaw + (q.x - s.grabX) * Math.PI * 1.6;
      else if (s.held) s.yaw = readable(s.yaw + s.v[0] * 0.12);
      s.held = q.down;
      let lead = s.yaw;
      for (let r = 0; r < ROWS; r++) {
        const stiff = q.down ? 420 : 150;
        const drag = q.down ? 34 : 11;
        s.v[r] += (stiff * (lead - s.a[r]) - drag * s.v[r]) / 240;
        s.a[r] += s.v[r] / 240;
        lead = s.a[r];
      }
    },
  }, host.input);

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.front + o.side);
      if (['*', 'font', 'front', 'side'].some((k) => changed.has(k))) {
        const c = ambiformCarve(o);
        form = c;
        if (glyphs) g.gl.deleteTexture(glyphs.tex);
        glyphs = g.texture({ data: c.data, width: CELL, height: CELL * c.blocks, channels: 4 });
      }
      if (changed.has('*') || changed.has('seed')) {
        if (plaster) g.gl.deleteTexture(plaster.tex);
        plaster = g.texture(ambiformPlaster(o.seed), { repeat: true, mipmap: true });
        g.gl.texParameteri(g.gl.TEXTURE_2D, g.gl.TEXTURE_MIN_FILTER, g.gl.LINEAR_MIPMAP_NEAREST);
      }
      if (changed.has('score')) sim.forget(0);
      return form.rows;
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s, width, height } = host;
      const { rows, towers, blocks } = form;
      const aspect = width / height;
      const spin = sim.at(Math.max(0, clock));
      const touch = landing(s.tracks.drop);
      const top = FOOT + rows * PITCH;
      const spread = towers > 1 ? SPREAD : 0;
      // Walls come closer on a narrow stage, so that both shadows still fit beside the tower.
      const wall = clamp(0.62 + 0.8 * aspect, 1.15, 1.9) + spread * 1.3;

      const place = (out: Float32Array, m: number, dt: number) => {
        for (let k = 0; k < blocks; k++) {
          const col = k % towers;
          const up = rows - 1 - ((k / towers) | 0); // 0 = lowest row
          const late = up + col * 0.5; // the second tower answers the first
          const high = at(s, 'drop', m, late) * (rows * PITCH + 2.4) + at(s, 'leave', m, rows - 1 - up + col * 0.5) * (rows * PITCH + 2.6);
          // Stone never lands quite square: it rocks straight after the impact.
          const since = m - touch - late * (s.tracks.drop.each ?? 0);
          const askew = (hash(k, o.seed) - 0.5) * 0.3 * (since < 0 ? 1 : Math.exp(-since * 9) * Math.cos(since * 21));
          const yaw = (spin.owned ? spin.a[up] + spin.v[up] * dt : twist(m, late)) + askew;
          const x = spread * (col ? -1 : 1) * (form.right ? 1 : -1);
          out.set([x, FOOT + 0.5 + up * PITCH + high, -x, yaw], k * 4);
        }
      };

      const sun = at(s, 'sun', t);
      const night = top + 1.6 - sun * (top + 2.6);
      const el = o.sun * (0.25 + 0.75 * sun) * rad;

      const view = (m: number) => {
        const yaw = at(s, 'orbit', m) * rad;
        const pitch = at(s, 'rise', m);
        const thud = Array.from({ length: rows }, (_, r) => m - touch - r * (s.tracks.drop.each ?? 0))
          .reduce((sum, q) => sum + (q > 0 ? Math.exp(-q * 15) * Math.sin(q * 80) : 0), 0);
        // Fit the towers, and beside a corner view both shadows too.
        const fov = 3.4;
        const wide = smooth(0.3, 0.62, Math.abs(yaw));
        const tower = (0.5 + spread) * Math.cos(yaw) + (0.5 + spread) * Math.abs(Math.sin(yaw));
        const shadow = 0.78 * (wall * Math.SQRT1_2 + (0.36 + spread + 0.5) * Math.SQRT1_2) + 0.1;
        const tall = (top + 0.46) / 2;
        const front = tower * 1.12 + (o.room ? 0.4 : 0); // the word and some of its shadow
        const need = Math.max(tall, (front + (Math.max(front, shadow) - front) * wide + 0.06) / aspect);
        const dist = ((need * fov) / o.zoom) * at(s, 'dolly', m) + 0.5 + spread;
        const mid = top / 2 - 0.04;
        const cp = Math.cos(pitch);
        // Once the word has turned, only the back wall repeats it: frame the pair, let the other wall go.
        const aside = !o.room ? 0 : smooth(15 * rad, -7 * rad, yaw) * clamp(need * aspect - tower - 0.2, 0, 0.36);
        return {
          fov, yaw,
          look: [aside, mid + thud * 0.018, 0],
          eye: [aside + Math.sin(yaw) * cp * dist, mid + Math.sin(pitch) * dist, Math.cos(yaw) * cp * dist],
        };
      };
      // How far a face plate holds back from its outline: not there at an angle, complete when it faces the camera.
      const shy = (facing: number) => (facing < 0.84 ? 1 : form.thick * (1 - smooth(0.84, 0.97, facing)));
      const scale = (c: readonly number[], k: number) => [c[0] * k, c[1] * k, c[2] * k];
      const samples = still ? 8 : quality > 0.8 ? 2 : 1;
      const exposure = o.shutter / 360 / 24;
      const slide = Math.min(at(s, 'slide', t), 0.74 + 0.6 * aspect) + spread * 1.2; // stay inside a narrow picture
      // A turned tower shows the side wall the back of its front word: that shadow walks out of the picture.
      const turned = clamp(-Math.sin(spin.owned ? spin.a[0] : twist(t, 0)));
      const dir = (az: number) => [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
      let pass = 0;
      // Even with a closed shutter the passes average edges, hence the hair's breadth.
      film.expose(t, samples > 1 ? Math.max(o.shutter, 1e-6) : 0, samples, (m) => {
        pass++;
        const cam = view(m);
        const half = exposure / samples / 2;
        place(from, m - half, m - half - t);
        place(to, m + half, m + half - t);
        let moving = false;
        for (let k = 0; k < blocks; k++) {
          const [a, b] = [from[k * 4 + 3], to[k * 4 + 3]];
          moving ||= Math.abs(b - a) > 0.003 || Math.abs(to[k * 4 + 1] - from[k * 4 + 1]) > 0.002;
          turns.set([Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)], k * 4);
          const yaw = (a + b) / 2 - cam.yaw;
          fill[k * 2] = shy(Math.cos(yaw));
          fill[k * 2 + 1] = shy(-Math.sin(yaw));
        }
        const uniforms = {
          glyphs: glyphs!, plaster: plaster!, res: [g.canvas.width, g.canvas.height],
          jitter: samples > 1 ? [((pass * 0.754877) % 1) - 0.5, ((pass * 0.56984) % 1) - 0.5] : [0, 0],
          phase: (pass * 0.618034 + t * 60 * 0.381966) % 1, count: blocks, moments: still || quality > 0.8 ? 2 : 1, quick: still ? 0 : 1, moving: moving ? 1 : 0,
          room: o.room ? 1 : 0, soft: o.soft, grain: o.grain, wall, foot: FOOT, spread: spread * (form.right ? 1 : -1), towers, day: sun,
          from, to, turns, fill, eye: cam.eye, look: cam.look, fov: cam.fov,
          night: [night, night - 0.5, 1 + 0.2 * rows],
          paint: linear(o.paint).slice(0, 3), stone: linear(o.stone).slice(0, 3), dirA: dir(-Math.atan(slide / wall)), dirB: dir(quarter + Math.atan((slide + 4.5 * turned) / wall)),
          sunA: scale(linear(o.sunA), 1.4), sunB: scale(linear(o.sunB), 1.25),
          sky: scale([1, 0.86, 0.95], 0.03 + 0.19 * sun),
        };
        const w = g.canvas.width;
        const h = g.canvas.height;
        const [x0, y0, x1, y1] = around(cam.eye, cam.look, cam.fov, blocks, w, h);
        const paint = (x: number, y: number, wide: number, tall: number) => { if (wide > 0 && tall > 0) { g.gl.scissor(x, y, wide, tall); g.draw(); } };
        g.gl.enable(g.gl.SCISSOR_TEST);
        carved.use(uniforms);
        paint(x0, y0, x1 - x0, y1 - y0);
        if (o.room) {
          open.use(uniforms);
          paint(0, 0, x0, h);
          paint(x1, 0, w - x1, h);
          paint(x0, 0, x1 - x0, y0);
          paint(x0, y1, x1 - x0, h - y1);
        }
        g.gl.disable(g.gl.SCISSOR_TEST);
      });
    },
    dispose: () => g.dispose(),
  };
}

const ambiform = define({
  id: 'ambiform',
  params,
  score,
  mount,
  poster: 0.285,
  ratio: 0.625,
  interactive: 'press',
  settle: 2.2,
  say: (o) => `${o.front}，${o.side}`,
});

export type AmbiformOptions = NonNullable<Parameters<typeof ambiform>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { ambiform };
