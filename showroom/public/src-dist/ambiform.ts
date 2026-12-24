/**
 * 雙面  Ambiform
 * 同一排金屬塊，正面讀是一個詞，轉過去是另一個。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton:wght@400&display=swap">
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { ambiform } from './ambiform';
 *   const piece = ambiform('#stage', { front: 'LESS', side: 'MORE', font: '400 "Anton", sans-serif' });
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
 * 軌道　edge 邊光、key 主光掃過、lamp 主光繞行、turn 轉身、orbit 鏡頭繞行、rise 鏡頭高度、dolly 鏡頭遠近、frame 取景換詞
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 最多十個字；橫幅排成一行，直幅自動折成兩行以上，也可以指定橫排或直排。
 * · 兩個詞長短不同時，缺字的位置是一片側立的薄板，轉過去才看到字。
 * · 粗體、窄體最有份量；中文建議字重 700 以上。
 * · 每個像素都做光線步進，手機上建議高度不超過 600 px。
 * · 拖曳會轉動手下那一塊，旁邊的跟著轉；放開後停在讀得懂的一面。
 *
 * 選項
 *   front        'LESS'                文字，最多 10 字          正面的字：最多十個字
 *   side         'MORE'                文字，最多 10 字          側面的字：最多十個字；較短的詞，缺的位置立一片薄板，轉過去才是字
 *   font         字重與字體名稱                                  字體
 *                '800 "Avenir Next Condensed", "Arial Narrow", "Roboto Condensed", sans-serif-condensed, "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   layout       'auto'                auto | row | column       排列：自動＝挑字最大的分行方式
 *   metal        '#d9dadb'             顏色                      正面金屬：第一個詞的面
 *   cut          '#f0240a'             顏色                      側面陽極色：第二個詞的面，轉動時才露出來
 *   ground       '#0a0a0a'             顏色                      攝影棚顏色：地面與背景；白色時變成白棚
 *   finish       0.35                  0–1                       噴砂粗細：小＝倒影銳利，大＝霧面
 *   key          -0.6                  -1–1                      主光位置：−1＝左，1＝右
 *   floor        0.6                   0–1                       地面倒影
 *   gap          0.05                  0.02–0.4                  字距：以字高為單位；轉動時會自己讓開
 *   zoom         1                     0.6–2.4 ×                 取景：大於 1 時字會切出畫面
 *   shutter      180                   0–360 °                   快門角度：動態模糊的長度，0＝關閉
 *   stage        true                  true | false              攝影棚：關閉時只留下立體字，背景透明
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
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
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
 * Ambiform: a row of metal blocks that reads one word from the front and another from the side.
 *
 * Every block is the intersection of two glyphs, one pushed through it along z and one along x.
 * The intersection is ray-marched from distance fields, so any two words in any font work.
 * What the first word leaves is bare metal, what the second word shows is anodised: turning is what brings the colour.
 */
const params = {
  front: text('LESS', '正面的字', { max: 10, hint: '最多十個字' }),
  side: text('MORE', '側面的字', { max: 10, hint: '最多十個字；較短的詞，缺的位置立一片薄板，轉過去才是字' }),
  font: font('800 "Avenir Next Condensed", "Arial Narrow", "Roboto Condensed", sans-serif-condensed, "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  layout: pick('auto', '排列', { auto: '自動', row: '橫排', column: '直排' }, { hint: '自動＝挑字最大的分行方式' }),
  metal: color('#d9dadb', '正面金屬', { hint: '第一個詞的面' }),
  cut: color('#f0240a', '側面陽極色', { hint: '第二個詞的面，轉動時才露出來' }),
  ground: color('#0a0a0a', '攝影棚顏色', { hint: '地面與背景；白色時變成白棚' }),
  finish: num(0.35, '噴砂粗細', { min: 0, max: 1, hint: '小＝倒影銳利，大＝霧面' }),
  key: num(-0.6, '主光位置', { min: -1, max: 1, hint: '−1＝左，1＝右' }),
  floor: num(0.6, '地面倒影', { min: 0, max: 1 }),
  gap: num(0.05, '字距', { min: 0.02, max: 0.4, hint: '以字高為單位；轉動時會自己讓開' }),
  zoom: num(1, '取景', { min: 0.6, max: 2.4, unit: '×', hint: '大於 1 時字會切出畫面' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0＝關閉' }),
  stage: flag(true, '攝影棚', { hint: '關閉時只留下立體字，背景透明' }),
};
type Options = Values<typeof params> & CommonOptions;

const MAX = 10;
const CELL = [288, 216]; // distance-field pixels per block, across and up
const FINE = 2; // glyphs are measured at twice that size, or curves come out lumpy
const TALL = 1.06; // block heights covered by one cell; the ink itself is exactly 1 high
const WIDE = (TALL * CELL[0]) / CELL[1];
const BLADE = 0.04; // thickness of the plate that stands in for a missing character
const FOV = 6.2; // one over the tangent of half the vertical angle: an 80 mm lens

function score(_: Options, units: number): Score {
  const n = Math.max(1, units);
  const each = Math.min(0.21, 0.9 / Math.max(1, n - 1));
  const span = each * (n - 1);
  const read = 1.75; // the first word stands in full light
  const go = read + 1.35; // the first block starts to turn
  const mid = go + 0.8;
  const lock = mid + 0.95;
  const done = lock + 0.78 + span;
  const out = done + 1.6;
  return {
    tracks: {
      edge: { label: '邊光', each: Math.min(0.13, 0.5 / n), keys: [{ t: 0.08, v: 0, e: curves.snap }, { t: 0.4, v: 1, e: 'linear' }, { t: out + 0.75 - span * 0.6, v: 1, e: curves.gather }, { t: out + 1.35 - span * 0.6, v: 0 }] },
      key: { label: '主光掃過', keys: [{ t: 0.55, v: 0, e: [0.5, 0, 0.3, 1] }, { t: 1.05, v: 0.42, e: [0.5, 0, 0.1, 1] }, { t: read, v: 1, e: 'linear' }, { t: out, v: 1, e: [0.6, 0, 0.5, 1] }, { t: out + 0.75, v: 2 }] },
      lamp: { label: '主光繞行', unit: '°', keys: [{ t: read, v: 0, e: 'linear' }, { t: go, v: 4, e: curves.swing }, { t: mid + span * 0.7, v: 48, e: 'linear' }, { t: lock, v: 40, e: curves.swing }, { t: done, v: -12, e: 'linear' }, { t: out, v: -16 }] },
      turn: { label: '轉身', unit: '°', each, keys: [{ t: 0.1, v: -34, e: [0.3, 0.1, 0.12, 1] }, { t: read - span, v: 0, e: 'linear' }, { t: go, v: 0, e: [0.6, 0, 0.2, 1] }, { t: mid, v: -40, e: 'linear' }, { t: lock, v: -47, e: [0.7, 0, 0.2, 1] }, { t: lock + 0.5, v: -93.5, e: curves.swing }, { t: lock + 0.78, v: -90, e: 'linear' }, { t: out + 0.1, v: -90, e: [0.7, 0, 0.2, 1] }, { t: out + 0.75, v: -34 }] },
      orbit: { label: '鏡頭繞行', unit: '°', keys: [{ t: 0, v: 24, e: [0.2, 0.3, 0.3, 1] }, { t: read, v: 15, e: 'linear' }, { t: go, v: 12.5, e: [0.6, 0, 0.3, 1] }, { t: mid + span, v: 17, e: 'linear' }, { t: lock, v: 15, e: [0.7, 0, 0.15, 1] }, { t: done, v: -10, e: 'linear' }, { t: out, v: -13, e: [0.7, 0, 0.3, 1] }, { t: out + 1.4, v: 24 }] },
      rise: { label: '鏡頭高度', keys: [{ t: 0, v: 0.16, e: curves.settle }, { t: read, v: 0.3, e: 'linear' }, { t: go, v: 0.32, e: curves.swing }, { t: mid + span, v: 0.16, e: 'linear' }, { t: lock, v: 0.13, e: curves.swing }, { t: done, v: 0.24, e: 'linear' }, { t: out + 1.4, v: 0.2 }] },
      dolly: { label: '鏡頭遠近', unit: '×', keys: [{ t: 0, v: 0.9, e: curves.settle }, { t: read, v: 1.02, e: 'linear' }, { t: go, v: 1, e: curves.swing }, { t: mid + span, v: 0.74, e: 'linear' }, { t: lock, v: 0.71, e: curves.swing }, { t: done, v: 1.02, e: 'linear' }, { t: out, v: 0.97, e: [0.7, 0, 0.3, 1] }, { t: out + 1.4, v: 0.9 }] },
      frame: { label: '取景換詞', keys: [{ t: 0, v: 0.5, e: curves.settle }, { t: read, v: 0, e: 'linear' }, { t: go, v: 0, e: curves.swing }, { t: mid + span * 0.6, v: 0.5, e: 'linear' }, { t: lock, v: 0.5, e: curves.swing }, { t: done, v: 1, e: 'linear' }, { t: out, v: 1, e: curves.swing }, { t: out + 1.4, v: 0.5 }] },
    },
    marks: [{ t: read, label: '第一個詞' }, { t: go, label: '開始轉' }, { t: lock, label: '鎖定' }, { t: done, label: '第二個詞' }],
    hold: out,
    end: out + 1.4,
  };
}

/**
 * Three versions of one shader, drawn in this order. 'mirror' is what the floor sees, small and with cheaper light.
 * 'stage' is floor and backdrop with that reflection; it is soft, so half the size is enough while playing.
 * 'metal' marches through the blocks and looks everything else up in 'stage'.
 */
const ambiformFrag = (kind: 'stage' | 'metal' | 'mirror') => `#version 300 es
precision highp float;
#define MARCH ${+(kind !== 'stage')}
#define MIRROR ${+(kind === 'mirror')}
#define MAX ${MAX}
in vec2 uv;
out vec4 o;
uniform sampler2D glyphs;  // distances in block heights. r, g: what is carved; b, a: the two glyphs as drawn
uniform sampler2D blast;   // r: broad unevenness, g: fine grain, b, a: slope of the grain
uniform sampler2D behind;  // the picture drawn before this one
uniform vec2 res, jitter;
uniform int count, moments;
uniform bool moving;       // at least one block is on its way
uniform bool quick;        // playing
uniform float stage, finish, gloss, white;
uniform vec4 from[MAX], to[MAX]; // each block as the shutter opens and closes: x, y, z, turn
uniform vec4 turns[MAX];         // cosine and sine of both turns
uniform vec4 body[MAX];          // half width, half depth, how far the front and side faces have filled in
uniform float rim[MAX];          // edge light, block by block
uniform vec3 eye, look;
uniform float fov, phase;
uniform vec3 metal, cut, ground;
uniform vec4 door;               // the key light's barn doors: axis x, axis y, open up to, closed up to
uniform vec2 middle;             // centre of the word
uniform float reach;             // half length of the word
uniform vec3 keyC, keyU, keyV, keyW, edgeC, edgeU, edgeV, edgeW, wingC, wingU, wingV, wingW;
uniform vec2 keyH, edgeH, wingH;
uniform float house, lamp;        // the glow of the room, and whether the key light is on at all
${glslKit}
const vec2 CELL = vec2(${WIDE.toFixed(4)}, ${TALL.toFixed(4)});
const float PLATE = 0.09;  // thickness of a filled-in face
const float FAR = 90.0;
const float WALL = 7.0;    // how far behind the word the backdrop stands

vec2 hold;      // how far the faces of the block in hand hold back
vec4 pose[MAX]; // x, y, z of the centre
vec2 spin[MAX]; // cosine and sine of the turn

void poseAt(float m) {
  for (int k = 0; k < count; k++) {
    pose[k] = mix(from[k], to[k], m);
    vec2 s = mix(turns[k].xy, turns[k].zw, m);
    spin[k] = s * inversesqrt(dot(s, s));
  }
}
vec2 turn(vec2 v, vec2 s) { return vec2(s.x * v.x - s.y * v.y, s.y * v.x + s.x * v.y); }
vec2 back(vec2 v, vec2 s) { return vec2(s.x * v.x + s.y * v.y, s.x * v.y - s.y * v.x); }

/*
 One block in its own space: the front glyph pushed along z, the side glyph along x, intersected.
 A glyph's distance only shrinks as fast as a ray moves across that glyph's plane, so a ray that runs
 almost straight through a gap may leap far beyond the plain distance. leap says how far.
 pace: one over the ray's speed across the front glyph, across the side glyph, along x, along z.
*/
float leap;
vec4 A, B; // the two glyphs' distances at the last point asked about
vec2 cell(int k, vec2 p) { return vec2(0.5 + p.x / CELL.x, (float(k) + 0.5 - p.y / CELL.y) / float(count)); }
vec2 carve() { return vec2(max(A.r, A.b - 4.0 * hold.x), max(B.g, B.a - 4.0 * hold.y)); }
float field(int k, vec3 p, vec4 pace) {
  vec4 b = body[k];
  vec3 h = vec3(b.x, 0.5, b.y);
  vec3 q = clamp(p, -h, h);
  hold = b.zw;
  A = textureLod(glyphs, cell(k, q.xy), 0.0);
  B = textureLod(glyphs, cell(k, vec2(-q.z, q.y)), 0.0);
  // The solid stays a hair behind the plates.
  vec2 c = carve(), cap = p.zx - b.yx;
  float d = max(max(c.x, c.y), max(cap.x, cap.y) + 0.003);
  leap = max(A.r * pace.x, B.g * pace.y);
  // A word that faces the camera fills in flush with the front plane, so its strokes read without steps.
  vec2 face = vec2(A.b, B.a) + hold, deep = -PLATE - cap;
  d = min(d, min(max(face.x, max(deep.x, cap.x)), max(face.y, max(deep.y, cap.y))));
  leap = min(leap, min(max(face.x * pace.x, deep.x * pace.w), max(face.y * pace.y, deep.y * pace.z)));
  vec3 a = abs(p) - h - 0.001;
  return max(d, max(a.x, max(a.y, a.z)));
}
float field(int k, vec3 p) { return field(k, p, vec4(1)); }
/* Slope of one glyph's outline: wide enough a step to ride over the pixels it was drawn with. */
vec2 slope(int k, vec2 p, vec4 which) {
  vec2 e = vec2(0.013, 0.0), h = vec2(which.r + which.b > 0.5 ? body[k].x : body[k].y, 0.5);
  float x = dot(textureLod(glyphs, cell(k, clamp(p + e.xy, -h, h)), 0.0) - textureLod(glyphs, cell(k, clamp(p - e.xy, -h, h)), 0.0), which);
  float y = dot(textureLod(glyphs, cell(k, clamp(p + e.yx, -h, h)), 0.0) - textureLod(glyphs, cell(k, clamp(p - e.yx, -h, h)), 0.0), which);
  // At the very edge of the block the outline runs straight along it.
  if (h.x - abs(p.x) < 0.004) x = sign(p.x), y = 0.0;
  if (h.y - abs(p.y) < 0.004) x = 0.0, y = sign(p.y);
  return normalize(vec2(x, y) + vec2(1e-6, 0.0));
}
/*
 Which tool made the surface at q? Everything the first word cut is dyed, everything the second cut stays bare.
 Normals come from that tool alone, so edges are knife sharp but for a hairline where both tools meet.
*/
vec3 surface(int k, vec3 q, out float dye) {
  field(k, q);
  vec4 b = body[k];
  vec2 c = carve(), cap = q.zx - b.yx, face = vec2(A.b, B.a) + hold;
  float solid = max(max(c.x, c.y), max(cap.x, cap.y) + 0.003);
  float pa = max(face.x, max(-PLATE - cap.x, cap.x)), pb = max(face.y, max(-PLATE - cap.y, cap.y));
  // kind: the plate that faces front, the plate that faces sideways, or the carved solid.
  int kind = pa < solid && pa <= pb ? 0 : pb < solid ? 1 : 2;
  float gap = kind == 0 ? face.x - cap.x : kind == 1 ? cap.y - face.y : c.x - c.y;
  // A plate that floats a hair above metal which is there anyway, or is still growing: no step to see.
  if (kind < 2 && (solid < 0.006 || (kind == 0 ? hold.x : hold.y) > 0.004)) gap = kind == 0 ? -1.0 : 1.0;
  dye = step(0.0, gap);
  vec3 n = vec3(1.0, 0.0, 0.0), m = vec3(0.0, 0.0, 1.0);
  if (kind != 1 && gap > -0.0035) n = vec3(slope(k, q.xy, kind == 0 ? vec4(0.0, 0.0, 1.0, 0.0) : vec4(1.0, 0.0, 0.0, 0.0)), 0.0);
  if (kind != 0 && gap < 0.0035) {
    vec2 g = slope(k, vec2(-q.z, q.y), kind == 1 ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(0.0, 1.0, 0.0, 0.0));
    m = vec3(0.0, g.y, -g.x);
  }
  // The hairline would sparkle in a turning block, so it only shows on one at rest.
  float edge = 0.5 * (1.0 - smoothstep(0.0, 0.0035, abs(gap))) * (1.0 - smoothstep(0.002, 0.012, abs(to[k].w - from[k].w)));
#if MIRROR
  edge = 0.0;
#endif
  return normalize(gap > 0.0 ? mix(n, m, edge) : mix(m, n, edge));
}
vec4 paceOf(vec3 d) { return 0.96 / max(vec4(length(d.xy), length(d.zy), abs(d.x), abs(d.z)), 0.02); }
/* Where a ray is inside a box around the origin. Empty when x > y. */
vec2 inside(vec3 ro, vec3 rd, vec3 h) {
  vec3 i = 1.0 / rd, a = (-h - ro) * i, b = (h - ro) * i;
  vec3 lo = min(a, b), hi = max(a, b);
  return vec2(max(max(lo.x, lo.y), lo.z), min(hi.x, min(hi.y, hi.z)));
}
/* How much of a broad light around direction l is left at a point of block k, behind the rest of that block. */
float selfShade(int k, vec3 q, vec3 l, float hard) {
  float t = 0.02, lit = 1.0, end = inside(q, l, vec3(body[k].x, 0.5, body[k].y)).y;
  vec4 pace = paceOf(l);
  for (int i = 0; i < 12; i++) {
    if (t > end || (quick && i > 5)) break;
    float d = field(k, q + l * t, pace);
    lit = min(lit, 0.5 + 0.5 * hard * d / max(t, 0.12));
    if (lit <= 0.0) return 0.0;
    t += max(leap, 0.03);
  }
  return lit * lit * (3.0 - 2.0 * lit);
}
/* Soft shadow of a plain box, after Inigo Quilez. */
float boxShade(vec3 ro, vec3 rd, vec3 h, float hard) {
  vec3 m = 1.0 / rd, n = m * ro, k = abs(m) * h, a = -n - k, b = -n + k;
  float near = max(max(a.x, a.y), a.z), end = min(min(b.x, b.y), b.z);
  if (end < 0.0) return 1.0;
  float t = max(near, 0.0);
  vec3 q = abs(ro + rd * 0.5 * (max(near, 0.0) + end)) - h;
  float d = near < end ? -0.5 * (end - near) : min(length(max(q, 0.0)), 1.0);
  return smoothstep(-0.35, 1.0, hard * d / max(end, 0.3));
}

/* A blurred step, with the long tail of a rough reflection. */
float ramp(float x) { return x * inversesqrt(1.0 + x * x); }
/* What a reflection as wide as w sees of a rectangular light, from point p along d. */
float panel(vec3 p, vec3 d, vec3 c, vec3 u, vec3 v, vec3 n, vec2 h, float w) {
  float open = -dot(d, n);
  if (open < 0.01) return 0.0;
  float t = dot(p - c, n) / open;
  vec3 q = p + d * t - c;
  float s = max(w * t, 0.001), x = dot(q, u), y = dot(q, v);
  return 0.25 * (ramp((x + h.x) / s) - ramp((x - h.x) / s)) * (ramp((y + h.y) / s) - ramp((y - h.y) / s)) * smoothstep(0.01, 0.3, open);
}
/* The barn doors draw a soft line across the word, first opening, then closing. */
float doors(vec3 p) {
  float x = dot(p.xy - middle, door.xy) / reach;
  return smoothstep(-0.13, 0.13, door.z - x) * smoothstep(-0.13, 0.13, x - door.w);
}
/* Backdrop: a sweep of paper that takes a little light just above the floor. */
vec3 backdrop(vec3 p) {
  float glow = exp(-p.y * 0.55) * exp(-pow((p.x + keyC.x * 0.7) / (reach + 1.6), 2.0));
  return ground * mix(0.25 + 3.2 * glow, 0.8 + 0.25 * glow, white) * house;
}
/* What the metal sees where there is no lamp. */
vec3 around(vec3 d) {
  float up = smoothstep(-0.25, 0.35, d.y);
  vec3 wall = ground * mix(2.2, 0.75, white);
  return mix(ground * mix(0.8, 0.55, white), wall, up) * house;
}

/* Light on a block. n and q in the block's space, pos and rd in the world's. */
vec3 metalLight(int k, vec3 q, vec3 n, vec3 pos, vec3 rd, float far, float dye) {
  vec3 m = abs(n);
  vec2 skin = (m.x > m.y && m.x > m.z ? q.zy : m.y > m.z ? q.xz : q.xy) + float(k) * 0.37;
  float lod = clamp(log2(far * 1300.0 / (fov * res.y)), 0.0, 7.0);
  vec4 tooth = textureLod(blast, skin * 3.6, lod);
  float broad = textureLod(blast, skin * 0.4, 0.0).r;
  vec3 side = normalize(m.y > 0.9 ? vec3(1.0, 0.0, 0.0) - n * n.x : cross(n, vec3(0.0, 1.0, 0.0)));
  vec2 slope = (tooth.ba - 0.5) * (0.02 + 0.15 * finish);
  vec3 N = normalize(n + side * slope.x + cross(n, side) * slope.y);
  N.xz = back(N.xz, spin[k]);
  vec3 R = reflect(rd, N);
  vec3 r = R, l = normalize(keyC - pos);
  r.xz = turn(r.xz, spin[k]);
  l.xz = turn(l.xz, spin[k]);

  // Open air in front of the surface, in this block and towards its neighbours.
  vec3 a = q + n * 0.13;
  vec3 h = vec3(body[k].x, 0.5, body[k].y);
  float ao = clamp(max(field(k, a), length(max(abs(a) - h, 0.0))) / 0.13, 0.0, 1.0) * 0.8 + 0.2;
  vec3 w = pos + R * 0.22;
  float next = 1.0;
  for (int j = 0; j < count; j++) {
    if (j == k || abs(pose[j].x - pose[k].x) + abs(pose[j].y - pose[k].y) > 1.6) continue;
    vec3 e = w - pose[j].xyz;
    e.xz = turn(e.xz, spin[j]);
    vec3 b = abs(e) - vec3(body[j].x, 0.5, body[j].y);
    next *= smoothstep(-0.2, 0.22, length(max(b, 0.0)) + min(max(b.x, max(b.y, b.z)), 0.0));
  }
  ao *= 0.3 + 0.7 * next;

  float nv = clamp(-dot(rd, N), 0.0, 1.0), graze = pow(1.0 - nv, 5.0);
  float rough = (0.03 + 0.12 * finish + 0.35 * finish * finish) * (1.0 + (broad - 0.5) * 0.3) * mix(1.0, 0.45, graze);
  vec3 s = q + n * 0.006;
  float open = doors(pos);
  float seenL = open > 0.0 && dot(n, l) > 0.0 ? selfShade(k, s, l, 5.0) : 0.0;
#if MIRROR
  float seenR = seenL;
#else
  float seenR = quick ? mix(ao, 1.0, 0.3) : selfShade(k, s, r, 9.0);
#endif
  vec3 D = normalize(mix(R, N, 0.45));
  float key = panel(pos, R, keyC, keyU, keyV, keyW, keyH, rough) * 0.8 * seenR + panel(pos, D, keyC, keyU, keyV, keyW, keyH, 0.32 + rough) * 0.42 * seenL;
  key *= open * (0.35 + 0.65 * next);
  float edge = panel(pos, R, edgeC, edgeU, edgeV, edgeW, edgeH, rough) * 1.5;
  edge += panel(pos, R, wingC, wingU, wingV, wingW, wingH, rough) * 1.1 + panel(pos, D, wingC, wingU, wingV, wingW, wingH, 0.5) * 0.22;
  edge *= rim[k] * seenR * next;
  // Bare metal colours its reflection; dye sits under a clear skin that reflects white.
  vec3 own = mix(metal, cut, dye);
  float hue = 1.0 - min(min(own.r, own.g), own.b) / max(max(max(own.r, own.g), own.b), 0.001);
  vec3 F = own + (1.0 - own) * graze * mix(0.8, 0.05, hue) + 0.006 * hue;
  F *= 1.0 + (tooth.g - 0.5) * (0.15 + 0.6 * finish);
  vec3 env = around(R) * ao;
  // Red walls next to bare ones hand their colour over.
  return F * (env + key * 1.9 + edge * 1.3);
}

/* The floor and the backdrop, without the blocks themselves. */
vec3 studio(vec3 rd, vec2 at) {
  float wall = (-WALL - eye.z) / min(rd.z, -1e-4);
  float t = rd.y < 0.0 ? -eye.y / rd.y : FAR;
  vec3 bg = backdrop(eye + rd * wall);
  if (t >= wall) return bg;
  vec3 p = eye + rd * t;
  // Lamp light that reaches the floor, less what the blocks keep.
  vec3 l = keyC - p;
  float d2 = dot(l, l);
  l /= sqrt(d2);
  float lit = max(l.y, 0.0) * max(-dot(l, keyW), 0.0) * dot(keyC, keyC) / d2 * exp(-pow(p.x / (reach + 0.8), 4.0));
  float ao = 1.0;
  lit *= doors(vec3(p.x, middle.y, 0.0)) * lamp;
  for (int k = 0; k < count; k++) {
    if (p.z < -WALL) break; // out there the floor is already backdrop
    vec3 e = p - pose[k].xyz, d = l;
    vec3 h = vec3(body[k].x, 0.5, body[k].y);
    e.xz = turn(e.xz, spin[k]);
    d.xz = turn(d.xz, spin[k]);
    if (lit > 0.0) lit *= boxShade(e, d, h, 1.7);
    if (-e.y > 0.8) continue;
    float gone = length(max(abs(e.xz) - h.xz * 0.86, 0.0));
    ao *= 1.0 - 0.8 * exp(-gone * 13.0) - 0.18 * exp(-gone * 3.0);
  }
  float grain = textureLod(blast, p.xz * 0.9, clamp(log2(t * 230.0 / (fov * res.y)) + 1.0, 0.0, 7.0)).g - 0.5;
  vec3 c = ground * ao * (mix(0.5, 0.42, white) * house + mix(4.0, 0.62, white) * lit) * (1.0 + grain * 0.5);
  // The floor joins the backdrop in a curve, not in a line.
  c = mix(c, bg, smoothstep(0.45, 1.0, -p.z / WALL));
  float graze = 0.05 + 0.95 * pow(1.0 - abs(rd.y), 5.0);
  float s = max(-p.z, 0.0) + 0.02;
  float high = s * -rd.y / length(rd.xz); // how far up the block this point of the floor looks
  float spread = (0.015 + 0.34 * high) * fov * 0.5 / t;
  // A sampled blur: the further the metal is from the floor, the softer it comes back.
  vec4 seen = vec4(0);
  float ang = 6.2831 * fract(phase);
  vec2 g = vec2(cos(ang), sin(ang));
  float taps = quick ? 6.0 : 12.0;
  for (int i = 0; i < 12 && float(i) < taps; i++) {
    float r = sqrt((float(i) + 0.5) / taps);
    seen += textureLod(behind, at + g * r * spread * vec2(0.6 * res.y / res.x, 1.6), 0.0);
    g = vec2(-0.7374 * g.x - 0.6755 * g.y, 0.6755 * g.x - 0.7374 * g.y);
  }
  seen /= taps;
  float power = gloss * graze * (1.0 + 0.6 * grain) * exp(-high * 4.5);
  return c * (1.0 - seen.a * 0.5 * gloss * white) + seen.rgb * power;
}

/* A film shoulder on the brightest channel: hues stay, highlights roll off. */
vec4 develop(vec3 c) {
  float m = max(max(c.r, c.g), c.b), knee = 0.55;
  return vec4(m > knee ? c * (knee + (1.0 - knee) * (1.0 - exp((knee - m) / (1.0 - knee)))) / m : c, 1.0);
}

vec4 render(vec3 rd, vec2 at) {
  vec3 ro0 = eye;
  float far = FAR;
#if MIRROR
  if (rd.y >= 0.0) return vec4(0);
  ro0 = eye - rd * (eye.y / rd.y);
  rd.y = -rd.y;
#endif
  int hit = -1;
  vec3 q = vec3(0), n = vec3(0);
  float dye = 0.0;
#if MARCH
  float eps = (quick ? 0.6 : 0.25) / (fov * res.y); // a small part of a pixel at that distance
  for (int k = 0; k < count; k++) {
    vec3 ro = ro0 - pose[k].xyz, d = rd;
    ro.xz = turn(ro.xz, spin[k]);
    d.xz = turn(d.xz, spin[k]);
    vec2 s = inside(ro, d, vec3(body[k].x, 0.5, body[k].y) + 0.001);
    float t = max(s.x, 0.0), end = min(s.y, far);
    vec4 pace = paceOf(d);
    for (int i = 0; i < 40; i++) {
      if (t > end) break;
      float e = field(k, ro + d * t, pace);
      if (e < eps * max(t, 1.0)) { hit = k; far = t; q = ro + d * t; break; }
      t += max(leap, quick ? 0.004 : 0.002);
    }
  }
  if (hit >= 0) {
    n = surface(hit, q, dye);
    vec3 pos = ro0 + rd * far;
    return develop(metalLight(hit, q, n, pos, rd, far, dye));
  }
#endif
#if MIRROR
  return vec4(0);
#else
#if MARCH
  return stage > 0.5 ? textureLod(behind, at, 0.0) : vec4(0);
#else
  return develop(studio(rd, at));
#endif
#endif
}

/* Does anything that moves during this exposure touch what the pixel sees? */
bool busy(vec3 rd) {
#if MARCH && !MIRROR
  for (int k = 0; moving && k < count; k++) {
    vec4 d = abs(to[k] - from[k]);
    if (d.x + d.z < (quick ? 0.005 : 0.001) && d.w < (quick ? 0.01 : 0.003)) continue; // less than a pixel or so
    vec3 c = 0.5 * (from[k] + to[k]).xyz;
    vec2 e = eye.xz - c.xz;
    float near = -dot(e, rd.xz) / dot(rd.xz, rd.xz);
    if (length(e + rd.xz * near) < length(body[k].xy) + d.x + 0.02 && abs(eye.y + rd.y * near - c.y) < 0.52 + abs(rd.y)) return true;
  }
#endif
  return false;
}

void main() {
  vec2 at = (gl_FragCoord.xy + jitter) / res;
  vec2 p = (at * 2.0 - 1.0) * vec2(res.x / res.y, 1.0);
  vec3 f = normalize(look - eye), r = normalize(cross(f, vec3(0.0, 1.0, 0.0))), u = cross(r, f);
  vec3 rd = normalize(f * fov + r * p.x + u * p.y);
  rd += vec3(equal(rd, vec3(0))) * 1e-6;
  // Motion blur is paid for only by the pixels that need it: they look at several moments of the open shutter.
  bool blurs = busy(rd);
  int n = blurs ? moments : 1;
  float start = blurs ? fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + phase) : 0.5;
  o = vec4(0);
  for (int i = 0; i < n; i++) {
    poseAt((float(i) + start) / float(n));
    vec4 c = render(rd, at);
    o += c;
  }
  o /= float(n);
}`;

interface AmbiformMask { ink: Uint8ClampedArray; half: number }

/** One glyph exactly one block high in the middle of its cell. A missing one becomes a blade. */
function ambiformMask(ch: string | undefined, face: string): AmbiformMask {
  const [W, H] = [CELL[0] * FINE, CELL[1] * FINE];
  const ink = new Uint8ClampedArray(W * H);
  const unit = H / TALL;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const done = (w: number): AmbiformMask => {
    const d = ctx.getImageData(0, 0, W, H).data;
    for (let i = 0; i < ink.length; i++) ink[i] = d[i * 4 + 3];
    return { ink, half: w / unit / 2 };
  };
  const px = unit * 1.4;
  const r = ch ? rasterize(ch, face, px, 0) : null;
  let x0 = Infinity, x1 = 0, y0 = Infinity, y1 = 0;
  if (r) for (let i = 0; i < r.data.length; i++) if (r.data[i] > 127) {
    const x = i % r.width, y = (i / r.width) | 0;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
  }
  if (!r || x1 <= x0 || y1 <= y0) {
    const w = BLADE * unit;
    ctx.fillRect((W - w) / 2, (H - unit) / 2, w, unit);
    return done(w);
  }
  const img = new ImageData(r.width, r.height);
  for (let i = 0; i < r.data.length; i++) img.data[i * 4 + 3] = r.data[i];
  const src = document.createElement('canvas');
  src.width = r.width;
  src.height = r.height;
  src.getContext('2d')!.putImageData(img, 0, 0);
  // Tall enough characters fill the block. A dash or a comma keeps the size it has in the line.
  const tall = y1 - y0 > px * 0.45;
  const k = tall ? unit / (y1 - y0) : unit / (px * 0.92);
  const w = Math.min(unit * 1.28, (x1 - x0) * k);
  const h = (y1 - y0) * k;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, x0, y0, x1 - x0, y1 - y0, (W - w) / 2, (H - h) / 2, w, h);
  return done(w);
}

/** Binomial blur along one direction: 1 2 1. Takes the pixel staircase out of slanted strokes. */
function ambiformBlur(d: Float32Array, W: number, step: number): Float32Array {
  const out = new Float32Array(d.length);
  const last = step === 1 ? W - 1 : d.length / W - 1;
  for (let i = 0; i < out.length; i++) {
    const p = step === 1 ? i % W : (i / W) | 0;
    out[i] = (d[p > 0 ? i - step : i] + d[p < last ? i + step : i] + 2 * d[i]) / 4;
  }
  return out;
}

/** One glyph at a time: its outline as distances in block heights, kept because typing changes one letter in ten. */
interface AmbiformCut { half: number; ink: Uint8ClampedArray; rows: boolean[]; field: Float32Array }
function ambiformField(ink: Uint8ClampedArray): Float32Array {
  const [W, H] = CELL;
  const w = W * FINE;
  const d = distanceField({ data: ink, width: w, height: H * FINE });
  const out = new Float32Array(W * H);
  for (let y = 0; y < H * FINE; y++) for (let x = 0; x < w; x++) out[((y / FINE) | 0) * W + ((x / FINE) | 0)] += d[y * w + x];
  const k = TALL / (H * FINE) / (FINE * FINE);
  for (let i = 0; i < out.length; i++) out[i] = Math.min(out[i] * k, 1);
  return ambiformBlur(ambiformBlur(out, W, 1), W, W);
}
function ambiformCut(ch: string | undefined, face: string): AmbiformCut {
  const { ink, half } = ambiformMask(ch, face);
  const w = CELL[0] * FINE;
  const rows = Array.from({ length: CELL[1] * FINE }, (_, y) => ink.subarray(y * w, y * w + w).some((v) => v > 127));
  return { ink, half, rows, field: ambiformField(ink) };
}

/** Both words as one tall distance field, one cell per block. */
function ambiformCarve(o: Options, known: Map<string, AmbiformCut>) {
  const letters = (s: string) => graphemes(s.replace(/\s/g, '')).slice(0, MAX);
  const words = [letters(o.front), letters(o.side)];
  const n = Math.max(words[0].length, words[1].length, 1);
  const [w, H] = [CELL[0] * FINE, CELL[1] * FINE];
  const size = CELL[0] * CELL[1];
  const data = new Float32Array(size * n * 4);
  const wide = [new Float32Array(n), new Float32Array(n)];
  let thick = 0;
  for (let k = 0; k < n; k++) {
    const pair = words.map((word) => {
      const name = word[k] ?? '';
      if (!known.has(name)) known.set(name, ambiformCut(word[k], o.font));
      return known.get(name)!;
    });
    pair.forEach((own, c) => {
      const other = pair[1 - c];
      wide[c][k] = own.half;
      for (let i = 0; i < size; i++) thick = Math.max(thick, -own.field[i]);
      // Where one glyph has a gap and the other has ink, nothing would be left standing.
      // Give the empty one a thin spine there, unless the gap is too small to notice.
      let mended: Uint8ClampedArray | null = null;
      for (let y = 0; y < H; y++) {
        let end = y;
        while (end < H && !own.rows[end] && other.rows[end]) end++;
        if (end - y > H * 0.03) {
          mended ??= own.ink.slice();
          for (let r = Math.max(0, y - 1); r < Math.min(H, end + 1); r++) mended.fill(255, r * w + ((w * 0.47) | 0), r * w + ((w * 0.53) | 0));
        }
        y = Math.max(y, end);
      }
      const carved = mended ? ambiformField(mended) : own.field;
      for (let i = 0; i < size; i++) {
        data[(k * size + i) * 4 + c] = carved[i];
        data[(k * size + i) * 4 + 3 - (1 - c)] = own.field[i];
      }
    });
  }
  return { data, thick, n, wide };
}

/** A tile of blasted metal: broad unevenness, fine grain and the slope of the grain. */
function ambiformBlast(seed: number) {
  const S = 256;
  const rnd = stream(seed + 11);
  const layer = (cells: number) => {
    const g = Float32Array.from({ length: cells * cells }, rnd);
    const f = S / cells;
    const out = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const cx = (x / f) | 0, cy = (y / f) | 0;
      const u = smooth(0, 1, x / f - cx), v = smooth(0, 1, y / f - cy);
      const q = (i: number, j: number) => g[((cy + j) % cells) * cells + ((cx + i) % cells)];
      out[y * S + x] = (q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - v) + (q(0, 1) * (1 - u) + q(1, 1) * u) * v;
    }
    return out;
  };
  const [b0, b1, f0, f1] = [5, 13, 128, 256].map(layer);
  const high = Float32Array.from(f0, (v, i) => v * 0.4 + f1[i] * 0.6);
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    const dx = high[y * S + ((x + 1) % S)] - high[i];
    const dy = high[((y + 1) % S) * S + x] - high[i];
    data.set([(b0[i] * 0.6 + b1[i] * 0.4) * 255, high[i] * 255, clamp(0.5 + dx * 0.6) * 255, clamp(0.5 + dy * 0.6) * 255], i * 4);
  }
  return { data, width: S, height: S, channels: 4 as const };
}

type Vec = [number, number, number];
/** A rectangular lamp at c that faces p: position, two axes, and the way it shines. */
function ambiformLamp(c: Vec, p: Vec, roll = 0) {
  const unit = (v: Vec): Vec => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const w = unit([p[0] - c[0], p[1] - c[1], p[2] - c[2]]);
  const a = unit(cross([0, 1, 0], w));
  const b = cross(w, a);
  const tilt = (p: Vec, q: Vec, s: number): Vec => [0, 1, 2].map((i) => p[i] * Math.cos(roll) + s * q[i] * Math.sin(roll)) as Vec;
  return { c, u: tilt(a, b, 1), v: tilt(b, a, -1), w };
}

interface Spin { owned: boolean; since: number; lead: number; yaw: number; grabX: number; grabYaw: number; held: boolean; a: Float64Array; v: Float64Array }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const film = new Shutter(g);
  const open = g.program(quadVert, ambiformFrag('stage'));
  const solid = g.program(quadVert, ambiformFrag('metal'));
  const below = g.program(quadVert, ambiformFrag('mirror'));
  const copy = g.program(quadVert, '#version 300 es\nprecision highp float; in vec2 uv; uniform sampler2D behind; uniform vec2 shift; out vec4 o; void main() { o = texture(behind, uv + shift); }');
  const pond = g.target(4, 4, { float: true });
  const set = g.target(4, 4, { float: true });
  const rad = Math.PI / 180;
  const quarter = Math.PI / 2;
  let glyphs: Tex | null = null;
  let blast: Tex | null = null;
  let form = { n: 1, thick: 0, wide: [new Float32Array(1), new Float32Array(1)] };
  let rows = [[0]];
  const cuts = new Map<string, AmbiformCut>();
  let face = '';
  const from = new Float32Array(MAX * 4);
  const to = new Float32Array(MAX * 4);
  const turns = new Float32Array(MAX * 4);
  const body = new Float32Array(MAX * 4);
  const rim = new Float32Array(MAX);
  const yaws = new Float64Array(MAX);

  /** Split the word into the number of lines that lets the letters grow largest. */
  const arrange = (aspect: number, o: Options) => {
    const { n, wide } = form;
    const split = (lines: number) => {
      const per = Math.ceil(n / lines);
      return Array.from({ length: lines }, (_, r) => Array.from({ length: Math.min(per, n - r * per) }, (_, c) => r * per + c)).filter((r) => r.length);
    };
    const across = (r: number[], w: Float32Array) => r.reduce((s, k) => s + w[k] * 2 + o.gap, -o.gap);
    let best = split(1);
    if (o.layout === 'column') best = split(n);
    if (o.layout === 'auto') {
      let size = 0;
      for (let lines = 1; lines <= n; lines++) {
        const r = split(lines);
        const s = Math.min((aspect * 0.9) / Math.max(...r.map((q) => Math.max(across(q, wide[0]), across(q, wide[1])))), 0.76 / (r.length * (1 + LEAD)));
        if (s > size * 1.08) { size = s; best = r; }
      }
    }
    rows = best;
  };
  const LEAD = 0.045; // air between two rows

  /** Set the blocks like type: every row closes up around whatever its blocks show at this moment. */
  const place = (out: Float32Array, yaw: ArrayLike<number>, gap: number) => {
    let widest = 0;
    rows.forEach((row, r) => {
      let x = 0;
      for (const k of row) {
        const [c, s] = [Math.abs(Math.cos(yaw[k])), Math.abs(Math.sin(yaw[k]))];
        const [hx, hz] = [form.wide[0][k], form.wide[1][k]];
        const half = hx * c + hz * s;
        // The nearest corner always stands on the same line, so the word stays flat to the camera.
        out.set([x + half, 0.5 + (rows.length - 1 - r) * (1 + LEAD), -(hz * c + hx * s), yaw[k]], k * 4);
        x += half * 2 + gap;
      }
      x -= gap;
      for (const k of row) out[k * 4] -= x / 2;
      widest = Math.max(widest, x);
    });
    return widest;
  };

  /** The part of the picture, in pixels, that the blocks can touch while the shutter is open. flip: their reflections. */
  const around = (eye: number[], look: number[], w: number, h: number, flip: number) => {
    const f = [0, 1, 2].map((i) => look[i] - eye[i]);
    const far = Math.hypot(f[0], f[1], f[2]);
    const flat = Math.hypot(f[0], f[2]);
    const box = [w, h, 0, 0];
    for (let k = 0; k < form.n; k++) for (const p of [from, to]) for (let c = 0; c < 8; c++) {
      const yaw = p[k * 4 + 3];
      const u = (c & 1 ? 1 : -1) * (form.wide[0][k] + 0.01);
      const v = (c & 4 ? 1 : -1) * (form.wide[1][k] + 0.01);
      const x = p[k * 4] + Math.cos(yaw) * u + Math.sin(yaw) * v - eye[0];
      const y = flip * (p[k * 4 + 1] + (c & 2 ? 0.51 : -0.51)) - eye[1];
      const z = p[k * 4 + 2] - Math.sin(yaw) * u + Math.cos(yaw) * v - eye[2];
      const deep = Math.max(0.1, (x * f[0] + y * f[1] + z * f[2]) / far);
      const px = (((z * f[0] - x * f[2]) / flat) * FOV * h) / deep / 2 + w / 2;
      const py = (((y * flat * flat - (x * f[0] + z * f[2]) * f[1]) / flat / far) * FOV * h) / deep / 2 + h / 2;
      box[0] = Math.min(box[0], px - 2);
      box[1] = Math.min(box[1], py - 2);
      box[2] = Math.max(box[2], px + 2);
      box[3] = Math.max(box[3], py + 2);
    }
    const [x0, y0] = [clamp(Math.floor(box[0]), 0, w), clamp(Math.floor(box[1]), 0, h)];
    return [x0, y0, clamp(Math.ceil(box[2]), x0, w), clamp(Math.ceil(box[3]), y0, h)];
  };

  // Heavy things do not start in step: each block is a little early or late.
  const late = (k: number) => (k ? k + (hash(k, host.opts.seed) - 0.5) * 0.7 : 0);
  const scripted = (t: number, k: number) => at(host.score, 'turn', t, late(k)) * rad;
  // Two of the four sides show their word the right way round: 0 and -90 degrees.
  const readable = (yaw: number) => {
    const near = (q: number) => Math.round((yaw - q) / (4 * quarter)) * 4 * quarter + q;
    return Math.abs(near(0) - yaw) <= Math.abs(near(-quarter) - yaw) ? near(0) : near(-quarter);
  };
  // Dragging turns the block under the hand; its neighbours follow like a chain, each a little late.
  // From the first touch on the visitor's hand replaces the scripted turn.
  const sim = new Sim<Spin>({
    dt: 1 / 240,
    init: () => ({ owned: false, since: 0, lead: 0, yaw: 0, grabX: 0, grabYaw: 0, held: false, a: new Float64Array(MAX), v: new Float64Array(MAX) }),
    clone: (s) => ({ ...s, a: s.a.slice(), v: s.v.slice() }),
    advance(s, t, input: InputTrack) {
      const q = input.at(t);
      if (!s.owned && !q.down) return;
      if (!s.owned) {
        for (let k = 0; k < form.n; k++) s.a[k] = scripted(Math.min(t, host.score.hold), k);
        s.owned = true;
        s.since = t;
      }
      if (q.down && !s.held) {
        const row = rows[clamp(Math.floor(q.y * rows.length), 0, rows.length - 1)];
        s.lead = row[clamp(Math.floor(((q.x - 0.5) / 0.9 + 0.5) * row.length), 0, row.length - 1)];
        s.grabX = q.x;
        s.grabYaw = s.a[s.lead];
      }
      if (q.down) s.yaw = s.grabYaw + (q.x - s.grabX) * Math.PI * 1.6;
      else if (s.held) s.yaw = readable(s.yaw + s.v[s.lead] * 0.12);
      s.held = q.down;
      const stiff = q.down ? 420 : 170;
      const drag = q.down ? 34 : 15;
      const step = (k: number, goal: number) => {
        s.v[k] += (stiff * (goal - s.a[k]) - drag * s.v[k]) / 240;
        s.a[k] += s.v[k] / 240;
      };
      step(s.lead, s.yaw);
      for (let k = s.lead + 1; k < form.n; k++) step(k, s.a[k - 1]);
      for (let k = s.lead - 1; k >= 0; k--) step(k, s.a[k + 1]);
    },
  }, host.input);

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.front + o.side);
      if (['*', 'font', 'front', 'side'].some((k) => changed.has(k))) {
        if (o.font !== face || changed.has('*') || changed.has('font') || cuts.size > 60) cuts.clear();
        face = o.font;
        const c = ambiformCarve(o, cuts);
        form = c;
        if (glyphs) g.gl.deleteTexture(glyphs.tex);
        glyphs = g.texture({ data: c.data, width: CELL[0], height: CELL[1] * c.n, channels: 4 });
      }
      if (changed.has('*') || changed.has('seed')) {
        if (blast) g.gl.deleteTexture(blast.tex);
        blast = g.texture(ambiformBlast(o.seed), { repeat: true, mipmap: true });
      }
      arrange(host.width / host.height, o);
      if (changed.has('score')) sim.forget(0);
      return form.n;
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s, width, height } = host;
      const { n, wide } = form;
      const aspect = width / height;
      const spin = sim.at(Math.max(0, clock));
      const tall = rows.length * (1 + LEAD) - LEAD;
      const widest = [0, -quarter / 2, -quarter].map((q) => place(from, yaws.fill(q), o.gap));
      const lamps = { m: linear(o.metal), c: linear(o.cut), g: linear(o.ground) };
      const white = smooth(0.05, 0.6, lamps.g[1]);

      const pose = (out: Float32Array, m: number, dt: number) => {
        for (let k = 0; k < n; k++) yaws[k] = spin.owned ? spin.a[k] + spin.v[k] * dt : scripted(m, k);
        place(out, yaws, o.gap);
      };
      // The camera looks from the side the key light is not on, or the metal would have nothing to mirror.
      const other = o.key < 0 ? 1 : -1;
      // Once a hand has taken over, camera and lamp leave the script and follow what the blocks show.
      const free = spin.owned ? smooth(0, 0.8, clock - spin.since) : 0;
      const turned = spin.a.slice(0, n).reduce((q, a) => q + Math.sin(a) ** 2, 0) / n;
      const crew = (track: string, m: number, first: number, second: number) => mix(at(s, track, m), mix(first, second, turned), free);
      const orbit = (m: number) => crew('orbit', m, 13, -11) * other * rad;
      const view = (m: number) => {
        const yaw = orbit(m);
        const shown = 2 * crew('frame', m, 0, 1);
        const across = shown < 1 ? mix(widest[0], widest[1], shown) : mix(widest[1], widest[2], shown - 1);
        const need = Math.max(tall / 0.76, (across * Math.cos(yaw) + 0.12) / 0.93 / aspect) / 2;
        const dist = ((need * FOV) / o.zoom) * crew('dolly', m, 1, 1) + 0.3;
        const eyeY = crew('rise', m, 0.3, 0.24);
        // The word stands a little above the middle: the floor needs room for what it gives back.
        const mid = tall / 2 - (o.stage ? 0.07 * need : 0);
        return { look: [0, mid, -0.3], eye: [Math.sin(yaw) * dist, mid + (eyeY - 0.5) * Math.min(1, need), Math.cos(yaw) * dist - 0.3] };
      };

      // Lamps are placed in proportion to the word, as a crew would.
      const size = Math.max(widest[0], widest[2], tall * 1.4) / 2;
      const az = Math.atan(o.key * 0.82) - other * crew('lamp', t, 3, -14) * rad;
      const key = ambiformLamp([Math.sin(az) * size * 2.45, tall * 0.45 + size * 0.95, Math.cos(az) * size * 2.45], [0, tall * 0.45, 0], other * 0.3);
      // The edge light stays where the sides of the blocks mirror it to the camera.
      const edge = ambiformLamp([Math.tan(orbit(t)) * size * 2.6, tall * 0.5 + size * 0.25, -size * 2.2], [0, tall * 0.5, 0]);
      const wing = ambiformLamp([other * size * 2.3, tall * 0.5 + size * 0.45, size * 0.15], [other * size * 0.3, tall * 0.5, 0]);
      const v = at(s, 'key', t);
      const sweep = (x: number) => mix(-1.6, 1.6, clamp(x));
      const upright = tall > Math.max(widest[0], widest[2]) * 1.05;
      for (let k = 0; k < n; k++) rim[k] = at(s, 'edge', t, k);

      // How far a face plate holds back from its outline: not there at an angle, complete when it faces the camera.
      // It starts as a visible line and grows quickly: anything finer would flicker.
      const shy = (facing: number) => (facing < 0.8 ? 1 : form.thick * 0.88 * clamp((0.965 - facing) / 0.165) ** 1.6);
      const samples = still ? 8 : quality > 0.8 ? 2 : 1;
      const exposure = o.shutter / 360 / 24;
      const W = g.canvas.width;
      const H = g.canvas.height;
      const part = still ? 2 : 3; // the floor's view is soft, so it is drawn small
      g.resize(pond, Math.ceil(W / part), Math.ceil(H / part));
      g.resize(set, still ? W : W >> 1, still ? H : H >> 1);
      let pass = 0;
      // Even with a closed shutter the passes average edges, hence the hair's breadth.
      film.expose(t, samples > 1 ? Math.max(o.shutter, 1e-6) : 0, samples, (m, target) => {
        pass++;
        const cam = view(m);
        const half = exposure / samples / 2;
        pose(from, m - half, m - half - t);
        pose(to, m + half, m + half - t);
        let moving = false;
        for (let k = 0; k < n; k++) {
          const [a, b] = [from[k * 4 + 3], to[k * 4 + 3]];
          moving ||= Math.abs(b - a) > 0.003 || Math.abs(to[k * 4] - from[k * 4]) > 0.001;
          turns.set([Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)], k * 4);
          const yaw = (a + b) / 2;
          body.set([wide[0][k], wide[1][k], shy(Math.cos(yaw)), shy(-Math.sin(yaw))], k * 4);
        }
        const uniforms = {
          glyphs: glyphs!, blast: blast!, behind: set, res: [W, H],
          jitter: samples > 1 ? [((pass * 0.754877) % 1) - 0.5, ((pass * 0.56984) % 1) - 0.5] : [0, 0],
          phase: (pass * 0.618034 + (still ? 0 : t * 60 * 0.381966)) % 1, count: n, moments: still ? 2 : 1, quick: still ? 0 : 1, moving: moving ? 1 : 0,
          stage: o.stage ? 1 : 0, finish: o.finish, gloss: o.floor, white,
          from, to, turns, body, rim, eye: cam.eye, look: cam.look, fov: FOV,
          metal: lamps.m.slice(0, 3), cut: lamps.c.slice(0, 3), ground: lamps.g.slice(0, 3),
          door: [upright ? 0 : 1, upright ? -1 : 0, sweep(v), v > 1 ? sweep(v - 1) : -9], middle: [0, tall / 2], reach: upright ? tall / 2 : Math.max(widest[0], widest[2]) / 2,
          keyC: key.c, keyU: key.u, keyV: key.v, keyW: key.w, keyH: [size * 1.42, size * 0.8],
          wingC: wing.c, wingU: wing.u, wingV: wing.v, wingW: wing.w, wingH: [size * 0.38, size * 0.9], house: clamp(v) * (1 - clamp(v - 1)), lamp: clamp(v * 8) * clamp((2 - v) * 8),
          edgeC: edge.c, edgeU: edge.u, edgeV: edge.v, edgeW: edge.w, edgeH: [size * 0.13, size * 0.75],
        };
        const paint = (x: number, y: number, w: number, h: number) => { if (w > 0 && h > 0) { g.gl.scissor(x, y, w, h); g.draw(); } };
        if (o.stage && (still || pass === 1)) {
          g.begin(pond);
          g.gl.enable(g.gl.SCISSOR_TEST);
          below.use({ ...uniforms, behind: blast!, res: [pond.width, pond.height], jitter: [0, 0] });
          const [x0, y0, x1, y1] = around(cam.eye, cam.look, pond.width, pond.height, -1);
          if (o.floor > 0) paint(x0, y0, x1 - x0, y1 - y0);
          g.gl.disable(g.gl.SCISSOR_TEST);
          g.begin(set, null);
          open.use({ ...uniforms, behind: pond, res: [set.width, set.height], jitter: [0, 0] });
          g.draw();
          g.begin(target, null);
        }
        const [x0, y0, x1, y1] = around(cam.eye, cam.look, W, H, 1);
        g.gl.enable(g.gl.SCISSOR_TEST);
        solid.use(uniforms);
        paint(x0, y0, x1 - x0, y1 - y0);
        if (o.stage) {
          copy.use({ behind: set, shift: [uniforms.jitter[0] / W, uniforms.jitter[1] / H] });
          paint(0, 0, x0, H);
          paint(x1, 0, W - x1, H);
          paint(x0, 0, x1 - x0, y0);
          paint(x0, y1, x1 - x0, H - y1);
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
  poster: 0.95,
  ratio: 0.625,
  interactive: 'press',
  settle: 2.2,
  say: (o) => `${o.front}，${o.side}`,
});

export type AmbiformOptions = NonNullable<Parameters<typeof ambiform>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { ambiform };
