/**
 * 進位  Carry
 * 只轉最低一輪，其餘由齒輪從 9 帶到 0，一格一格進位。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600&family=Noto+Sans+TC:wght@600&display=swap">
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { carry } from './carry';
 *   const piece = carry('#stage', {
 *     from: 0, to: 2680000, decimals: 0, prefix: '$',
 *     font: '600 "Barlow Condensed", "Noto Sans TC", sans-serif',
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
 * 軌道　count 計數、pull 鏡頭拉遠、push 鏡頭逼近、orbit 鏡頭繞行、light 柔光箱、lever 歸零桿、zero 歸零
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 目標值以 0 結尾時，最後一步會帶動整排字輪，效果最重。
 * · 停下後要換數字：set({ to: 2500 }) 再 replay()，會從眼前的數字接著數；想從頭數就加上 resume: false（循環或含退場時也一律從頭）。
 * · 位數會變多時，先把 digits 留夠，機身才不會中途換寬度。整數最多 12 位，連小數共 13 輪，超過會停在上限並在主控台警告。
 * · 抓住最右邊的字輪上下拖就能手搖，其他地方照常捲動頁面；背景設為 transparent 會留下影子。
 *
 * 選項
 *   from         0                     -999999999999–999999999999  起始值：任一端是負數時，最左邊多一輪正負號
 *   to           1000                  -999999999999–999999999999  目標值：小於起始值時倒著數，最多 12 位整數
 *   decimals     1                     0–3 位                    小數位：小數字輪用強調色，整數加小數最多 13 輪
 *   digits       4                     1–12 位                   最少位數：不足的位數補 0
 *   group        true                  true | false              千分位：逗號漆在視窗下緣
 *   prefix       ''                    文字，最多 6 字           前綴牌：例如 $
 *   suffix       'km'                  文字，最多 6 字           單位牌：二到四個漢字會直排
 *   font         字重與字體名稱                                  字體
 *                '600 "DIN Condensed", "Bahnschrift", "Arial Narrow", "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   shell        '#5a1420'             顏色                      外殼琺瑯
 *   drum         '#efe5d0'             顏色                      字輪顏色：數字自動取深或淺
 *   accent       '#b8281f'             顏色                      小數輪顏色
 *   ground       '#d3a59a'             顏色或 'transparent'      背景
 *   detent       0.7                   0–1                       頓點：慢速時每一格卡住與回彈的力道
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

function countScore(c: Count): Score {
  const { drums, going } = c;
  const n = Math.max(1, Math.abs(c.to - c.from));
  const still = c.to === c.from;
  // The last step is a scene of its own: everything before it ends one step short.
  // A handful of steps gets a shorter run; from 60 up the length no longer depends on the number.
  const a = (going ? 0.75 : 1.9) + (going ? 1.7 : 1.84) * Math.min(1, Math.log(n) / Math.log(60));
  const brake = n - Math.max(12, n * 0.012);
  let points: [number, number, number][];
  if (n <= 60) points = [[going ? 0.2 : 0.35, 0, 0], [a, n - 1, 0]];
  else if (going) {
    points = [[0.2, 0, 0], [0.62, n * 0.05, 0], [1.12, n * 0.7, 0], [1.62, brake, 0], [2.07, n - 3, 0], [a, n - 1, 0]];
    cruise(points, 1, 4);
  } else {
    // Heavy start and one slow carry in close-up before it runs.
    points = [[0.35, 0, 0], [1.0, 9, 9], [1.24, 10.4, 11], [1.5, Math.min(24, n * 0.2), 0], [2.02, n * 0.16, 0], [2.42, n * 0.74, 0], [2.9, brake, 0], [3.36, n - 3, 0], [a, n - 1, 0]];
    cruise(points, 3, 7);
  }
  const land = a + 1.1;
  const keys = flow(points, n);
  // Slack is taken up, the load is felt, then the drum goes over and stops dead in its detent.
  keys[keys.length - 1].e = [0.4, 0, 0.6, 1];
  keys.push({ t: a + 0.76, v: (n - 0.7) / n, e: [0.45, 0.25, 0.75, 0.6] }, { t: land, v: 1 });
  const hold = land + 2.4;
  const zero = hold + 0.24;
  const each = Math.min(0.085, 0.5 / Math.max(1, drums - 1));
  const done = zero + 0.68 + each * (drums - 1);
  const away = a * 0.775; // the camera has pulled back by now
  const rest: [turn: number, light: number, back: number] = [9, 41, 1.02]; // the picture it comes to rest in
  return {
    tracks: {
      count: { label: '計數', count: 1, keys: still ? [{ t: 0, v: 1 }] : keys },
      pull: {
        label: '鏡頭拉遠', count: 1, keys: going ? [{ t: 0, v: rest[2] }]
          : [{ t: 0, v: 0, e: 'linear' }, { t: a * 0.3, v: 0.03, e: [0.62, 0, 0.16, 1] }, { t: away, v: 1, e: 'linear' }, { t: hold, v: rest[2], e: 'hold' }, { t: hold + 0.3, v: rest[2], e: [0.7, 0, 0.12, 1] }, { t: done + 0.5, v: 0 }],
      },
      push: { label: '鏡頭逼近', count: 1, keys: [{ t: a * (going ? 0.3 : 0.79), v: 0, e: [0.6, 0, 0.3, 1] }, { t: a + (going ? 0 : 0.35), v: 0.92, e: 'linear' }, { t: land + 0.5, v: 1.02, e: [0.5, 0, 0.14, 1] }, { t: land + 1.4, v: 0 }] },
      orbit: {
        label: '鏡頭繞行', unit: '°', count: 1, keys: [
          { t: going ? 0 : away * 0.6, v: going ? rest[0] : 0, e: [0.4, 0, 0.3, 1] }, { t: a * 0.85, v: 0 },
          { t: land + 0.5, v: 0, e: [0.45, 0, 0.35, 0.94] }, { t: land + 1.4, v: rest[0] + 5, e: [0.3, 0.3, 0.45, 1] }, { t: hold, v: rest[0] },
          ...(going ? [] : [{ t: hold + 0.3, v: rest[0], e: [0.6, 0, 0.2, 1] as const }, { t: done + 0.4, v: 0 }]),
        ],
      },
      light: { label: '柔光箱', unit: '°', count: 1, keys: going ? [{ t: 0, v: rest[1] }] : [{ t: 0, v: 62, e: [0.5, 0, 0.3, 1] }, { t: away, v: 47, e: 'linear' }, { t: hold, v: rest[1], e: curves.swing }, { t: done + 0.45, v: 62 }] },
      lever: { label: '歸零桿', count: 1, keys: [{ t: hold, v: 0, e: [0.6, 0, 0.8, 0.5] }, { t: hold + 0.22, v: 1, e: 'linear' }, { t: done - 0.12, v: 1, e: [0.3, 0, 0.2, 1.3] }, { t: done + 0.28, v: 0 }] },
      zero: { label: '歸零', unit: '輪', each, count: drums, keys: [{ t: zero, v: 0, e: [0.42, 0, 0.62, 0.82] }, { t: zero + 0.68, v: 1 }] },
    },
    marks: [
      ...(n > 60 && !going ? [{ t: 1.0, label: '第一次進位' }] : []), ...(still ? [] : [{ t: a, label: '差一步' }, { t: land, label: '進位' }]),
      { t: hold, label: '按下歸零' }, { t: done, label: '歸零' },
    ],
    hold,
    end: done + 0.6,
  };
}

/** Play between gear teeth: the part of a carry in which the lower drum turns and the higher one does not yet. */
const SLACK = 0.07;

/**
 * One input, many drums. Drum k+1 stands still while drum k goes from 0 to 9 and is dragged along
 * from 9 to 0. Slack adds up along the train, so in 0999 → 1000 the last drum starts latest.
 */
function gearTrain(p: number, drums: number, out: Float64Array) {
  out[0] = p;
  for (let k = 1; k < drums; k++) {
    const turn = Math.floor(out[k - 1] / 10);
    const u = out[k - 1] - turn * 10 - 9;
    out[k] = turn + (u > SLACK ? (u - SLACK) / (1 - SLACK) : 0);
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

/** Input of the train at time t, before the hand is added. */
function inputAt(s: Score, c: Count, t: number, strength: number): number {
  const span = c.to - c.from;
  const h = 1 / 480;
  const speed = (Math.abs(at(s, 'count', t + h) - at(s, 'count', t - h)) * Math.abs(span)) / (2 * h);
  return detented(c.from + span * at(s, 'count', t), speed, strength, span >= 0);
}

/** Digits the reset lever sends each drum back to: those of the starting value, so a loop joins up. */
const homeDigit = (c: Count, k: number) => (c.signed && k === c.drums - 1 ? +(c.from < 0) : Math.floor(Math.abs(c.from) / 10 ** k + 1e-9) % 10);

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

/* ========================================================================= pieces/carry/shader */

/** Most drums one counter can hold: thirteen digits and one drum for the sign. */
const CARRY_MAX = 14;

/**
 * The whole instrument, ray-traced. Lengths are in drum radii: the drums are cylinders of radius 1
 * around the x axis, the front plate faces +z, the ground is a wall behind.
 *
 * Numerals come from a summed-area table, so the average ink over any rectangle of the drum's skin
 * costs four look-ups. The rectangle is one pixel wide and as tall as the drum turned while the
 * shutter was open: that average IS the motion blur, not an approximation of it.
 */
const carryFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
#define MAX ${CARRY_MAX}
in vec2 uv;
out vec4 o;
uniform sampler2D table;       // summed-area table of the numeral strip, mean removed
uniform vec2 strip;            // its size in texels
uniform float mean;            // the ink that was removed
uniform sampler2D face;        // r: ink on the unit plates, g: paint on the front plate
uniform vec2 res, jitter;
uniform vec3 eye, look, eyeGo, lookGo, key, keyTint; // *Go: camera travel while this sub-frame is exposed
uniform float shift;           // another noise pattern for every sub-frame
uniform float fov, count, wide, gap, left;   // drum width, gap width, left edge of the first drum
uniform float first;           // first gap with gears in it: a sign drum has none
uniform vec4 drums[MAX];       // position (turns) at shutter open, turns while open, axial play, 1 = decimal, 2 = sign
uniform vec4 gears[MAX];       // per gap: ring angle, ring blur, sector angle, sector blur
uniform vec4 body;             // front plate: centre, half size
uniform vec4 plates[2];        // unit plates: centre, half size (0 = none)
uniform vec4 screws;           // offsets from the centre, slot angles
uniform vec2 win;              // half size of the window
uniform vec3 lever;            // cos, sin of the reset lever, pinion lift
uniform vec2 recoil;           // drop, pitch
uniform vec3 shellTint, drumTint, inkTint, accentTint, accentInk, markTint, groundTint;
uniform float opaque;
${glslKit}
const float PI = 3.14159265;
const float FRONT = 1.2, BACK = -0.9, LIP = 0.17, SHEET = 0.2;
const vec2 ROOM = vec2(0.2, 0.3);            // space round the drums behind the lip of the window
const float ARM = 0.3;                       // how far beside the case the reset lever swings
const float RING = 0.86, TOOTH = 0.034;
const float PINION = RING * 8.0 / 30.0;      // 30 teeth on the ring, 8 on the pinion
const float MESH = -0.86;                    // where on the drum the pinion sits, below the reading line
const vec3 BRASS = vec3(0.90, 0.58, 0.27), STEEL = vec3(0.56, 0.55, 0.53);

float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float rbox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float smax(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25; }
/* Entry and exit of a cylinder along x. */
vec2 tube(vec3 ro, vec3 rd, vec2 c, float r) {
  vec2 q = ro.yz - c;
  float a = dot(rd.yz, rd.yz), b = dot(q, rd.yz), h = b * b - a * (dot(q, q) - r * r);
  if (h < 0.0) return vec2(1e5, -1e5);
  h = sqrt(h);
  return vec2(-b - h, -b + h) / a;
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

/* ---- solids ---- */
vec2 axis() { return (RING + PINION + 0.012 + lever.z) * vec2(sin(MESH), cos(MESH)); }
float tooth(float phase, float still) { return clamp(cos(phase) * 1.7 - 0.35, -1.0, 1.0) * still; }

float shell(vec3 p) {
  vec2 w = vec2(rbox(p.xy - body.xy, body.zw, 0.3), abs(p.z - (FRONT + BACK) * 0.5) - (FRONT - BACK) * 0.5) + LIP;
  float d = min(max(w.x, w.y), 0.0) + length(max(w, 0.0)) - LIP;
  // The case is hollow: behind the lip of the window the drums turn free of any wall. See chamber().
  d = max(d, -max(rbox(p.xy, win + ROOM, 0.07), p.z - FRONT + SHEET));
  return smax(d, -rbox(p.xy, win, 0.07), 0.1);
}
float bead(vec3 p) { return length(vec2(rbox(p.xy, win, 0.07) - 0.06, p.z - FRONT)) - 0.052; }
float outside(vec3 p) { return min(shell(p), bead(p)); }

/* Reset lever: a boss on the side, a brass arm, an ivory ball. y picks the material. */
vec2 handle(vec3 p) {
  p.x -= body.x + body.z;
  float boss = max(length(p.yz) - 0.2, abs(p.x - ARM * 0.5 - 0.04) - ARM * 0.5 - 0.03) - 0.02;
  vec2 dir = lever.yx;
  float s = clamp(dot(p.yz, dir), 0.0, 1.3);
  float arm = length(vec3(p.x - ARM, p.yz - dir * s)) - mix(0.07, 0.045, s / 1.3);
  float ball = length(vec3(p.x - ARM, p.yz - dir * 1.36)) - 0.17;
  float m = min(boss, arm);
  return ball < m ? vec2(ball, 1.0) : vec2(m, 0.0);
}

/* What fills the gaps: drum flanks, gear ring, transfer sector, pinion. */
int kind = 0;     // 0 drum, 1 brass, 2 axle
int slot = 0;
float works(vec3 p) {
  float pitch = wide + gap;
  float c0 = left + wide + gap * 0.5;
  float g = clamp(floor((p.x - c0) / pitch + 0.5), -1.0, count - 1.0);
  float a = p.x - c0 - g * pitch;
  float dx = g < 0.0 ? gap * 0.5 - a : g > count - 1.5 ? gap * 0.5 + a : gap * 0.5 - abs(a);
  float r = length(p.yz);
  vec2 v = vec2(dx, r - 1.0) + 0.022;
  float d = min(max(v.x, v.y), 0.0) + length(max(v, 0.0)) - 0.022;
  kind = 0; slot = int(g);
  float e = r - 0.42;
  if (e < d) { d = e; kind = 2; }
  if (g > first - 0.5 && g < count - 1.5) {
    vec4 w = gears[int(g)];
    float phi = atan(p.y, p.z);
    // Ring on the higher drum.
    float ring = max(r - RING - TOOTH * tooth(30.0 * (phi - w.x), w.y), abs(a + gap * 0.25) - gap * 0.19);
    // Locking disc on the lower drum: smooth, except for the three teeth that carry.
    float off = phi - w.z; off -= 2.0 * PI * floor(off / (2.0 * PI) + 0.5);
    float on = smoothstep(0.37, 0.32, abs(off)) * w.w;
    float disc = max(r - (RING - 0.075) - on * (0.075 + TOOTH * tooth(30.0 * off, 1.0)), abs(a - gap * 0.25) - gap * 0.19);
    vec2 q = p.yz - axis();
    float psi = atan(q.x, q.y);
    float turn = 30.0 * (MESH - w.x) - PI;
    float pin = max(length(q) - PINION - TOOTH * tooth(8.0 * (psi - MESH - PI) - turn, w.y), abs(a) - gap * 0.42);
    float m = min(min(ring, disc), pin) * 0.5;
    if (m < d) { d = m; kind = 1; }
  }
  return d;
}

/* ---- light ---- */
/* A strip softbox as long as a table, over the counter. s widens its edge with roughness. */
vec3 studio(vec3 r, float s) {
  vec3 c = mix(vec3(0.07, 0.06, 0.06), vec3(0.3, 0.285, 0.275), smoothstep(-0.7, 0.9, r.y));
  c = mix(c, groundTint * 0.75, smoothstep(0.05, -0.5, r.z));
  vec3 up = normalize(cross(key, vec3(1, 0, 0)));
  if (dot(up, vec3(0, 1, 0)) < 0.0) up = -up;
  float f = dot(r, key);
  if (f > 0.02) {
    vec2 q = abs(vec2(r.x, dot(r, up)) / f - vec2(0.0, 0.0));
    float h = 0.17;
    c += keyTint * 5.2 * smoothstep(h + s, h - s, q.y) * smoothstep(1.9 + s, 1.9 - s, q.x) * (h / (h + s * 0.6));
  }
  // A tall card beside the camera. Flat enamel sees its edge as a diagonal sheen, which slides with the light.
  c += 0.62 * smoothstep(-0.05, 0.3, r.y - r.x * 0.6 + (key.y - 0.68) * 0.7) * smoothstep(0.6, 0.95, r.z);
  return c;
}
/* How much of the light from direction l comes in through the window. */
float through(vec3 p, vec3 l, float soft) {
  if (p.z > FRONT) return 1.0;
  if (l.z < 0.02) return 0.0;
  float s = (FRONT + 0.03 - p.z) / l.z;
  float d = rbox(p.xy + l.xy * s, win, 0.07);
  float k = soft * s + 0.012;
  return smoothstep(k, -k, d);
}
vec3 fresnel(vec3 f0, float c) { return f0 + (1.0 - f0) * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
vec3 metal(vec3 tint, vec3 n, vec3 rd, float rough, float vis) {
  vec3 r = reflect(rd, n);
  return fresnel(tint, dot(-rd, n)) * (studio(r, rough) * vis * 0.95) + tint * 0.10 * vis * keyTint * max(dot(n, key), 0.0);
}

/* Inside of the case, seen past the drums: blackened walls, lit only by what comes through the window. */
float wallAt(vec3 ro, vec3 rd, out vec3 n) {
  vec2 b = win + ROOM;
  vec3 s = (mix(vec3(-b, BACK + 0.1), vec3(b, FRONT), step(0.0, rd)) - ro) / rd;
  float t = min(s.x, min(s.y, s.z));
  n = t == s.x ? vec3(-sign(rd.x), 0.0, 0.0) : t == s.y ? vec3(0.0, -sign(rd.y), 0.0) : vec3(0.0, 0.0, 1.0);
  return t;
}
vec3 chamber(vec3 p, vec3 n, vec3 rd) {
  float sky = through(p, normalize(n * 0.7 + vec3(0, 0.12, 1)), 0.9);
  float r = length(p.yz);
  if (abs(n.x) > 0.5 && r < 0.56) {
    // The axle runs in a bush.
    vec3 m = normalize(n + vec3(0, p.yz / r) * smoothstep(0.5, 0.56, r) * 0.9);
    return metal(BRASS, m, rd, 0.25, 0.12 + 0.4 * sky) * smoothstep(0.42, 0.47, r);
  }
  vec3 paint = shellTint * 0.05 + 0.006;
  return paint * (keyTint * max(dot(n, key), 0.0) * through(p, key, 0.3) * 1.4 + 0.75 * sky + 0.06);
}

vec3 shadeDrum(vec3 p, vec3 n, vec3 rd, int i, float px, bool rim) {
  vec4 d = drums[i];
  float lx = p.x - left - float(i) * (wide + gap) - d.z;
  bool tenth = d.w > 0.5 && d.w < 1.5;
  vec3 skin = tenth ? accentTint : drumTint;
  vec3 mark = tenth ? accentInk : inkTint;
  float ink = 0.0;
  if (!rim) {
    float phi = atan(p.y, p.z);
    // One pixel on the skin, stretched by the slant, plus the turn made while the shutter was open.
    float foot = px / max(-dot(rd, n), 0.12) / (2.0 * PI);
    float v = d.x + 0.05 - phi / (2.0 * PI);
    vec2 a = vec2(lx / wide - px / wide * 0.5, v - foot * 0.5) * strip;
    vec2 b = vec2(lx / wide + px / wide * 0.5, v + d.y + foot * 0.5) * strip;
    vec2 lo = min(a, b), hi = max(a, b), grow = max(1.0 - (hi - lo), 0.0) * 0.5;
    if (d.w > 1.5) {
      // Sign drum: a bar on every other face, averaged over the same rectangle as the numerals.
      vec2 y = vec2(lo.y - grow.y, hi.y + grow.y) / strip.y * 10.0;
      vec2 run = floor(y * 0.5) * 0.18 + clamp(mod(y, 2.0) - 1.41, 0.0, 0.18);
      vec2 x = clamp((vec2(lo.x - grow.x, hi.x + grow.x) / strip.x - 0.2) / 0.6, 0.0, 1.0) * 0.6;
      ink = clamp((run.y - run.x) / (y.y - y.x), 0.0, 1.0) * clamp((x.y - x.x) * strip.x / (hi.x - lo.x + 2.0 * grow.x), 0.0, 1.0);
    } else ink = inkIn(lo - grow, hi + grow);
    // Rounded shoulders.
    float e = min(lx, wide - lx);
    float k = smoothstep(0.035, 0.0, e);
    n = normalize(n + vec3(lx < wide * 0.5 ? -1.0 : 1.0, 0, 0) * k * 0.9);
  }
  vec3 tint = mix(skin, mark, ink);
  // The lip's shadow has a wide penumbra, and no two drums sit at quite the same height under it.
  vec3 seat = vec3(0, d.z * 5.0, 0);
  float vis = through(p + seat, key, 0.36 + d.z * 6.0);
  float open = through(p, vec3(0, 0.12, 0.99), 0.95);
  float lamb = max(dot(n, key), 0.0);
  vec3 lit = tint * (keyTint * 0.88 * lamb * vis + vec3(0.26, 0.25, 0.24) * open * (0.2 + 0.8 * n.z * n.z));
  lit += tint * groundTint * 0.10 * open;
  vec3 r = reflect(rd, n);
  float rough = mix(0.11, 0.2, ink);
  lit += fresnel(vec3(mix(0.075, 0.025, ink)), dot(-rd, n)) * studio(r, rough + 0.03) * through(p + seat, r, 0.26);
  return lit;
}

void main() {
  vec2 q = (gl_FragCoord.xy + jitter) * 2.0 - res;
  q /= res.y;
  // Every pixel looks at its own moment of the camera move: fine grain instead of stacked copies of bright edges.
  float when = h21(fract(gl_FragCoord.xy * vec2(0.7548777, 0.5698403) + shift) * 91.7) - 0.5;
  vec3 from = eye + eyeGo * when;
  vec3 f = normalize(look + lookGo * when - from), rt = normalize(cross(f, vec3(0, 1, 0))), up = cross(rt, f);
  vec3 rd = normalize(f * fov + rt * q.x + up * q.y), ro = from;
  float cone = 2.0 / res.y / fov;            // width of a pixel at distance 1

  // Ground: exact colour, only ever darkened by what stands on it.
  float tg = (BACK - ro.z) / rd.z;
  vec3 gp = ro + rd * tg;

  // Recoil moves the instrument, not the ground: bend the ray instead.
  float cs = cos(recoil.y), sn = sin(recoil.y);
  ro.y -= recoil.x;
  ro.yz = vec2(cs * ro.y - sn * ro.z, sn * ro.y + cs * ro.z);
  rd.yz = vec2(cs * rd.y - sn * rd.z, sn * rd.y + cs * rd.z);

  float best = 1e4;
  vec3 col = vec3(0);
  bool hit = false;

  // 1. Housing
  float t = (FRONT + 0.06 - ro.z) / rd.z;
  vec3 pa = ro + rd * t;
  vec3 pc = ro + rd * ((FRONT - SHEET - ro.z) / rd.z);
  bool inWindow = rbox(pa.xy, win, 0.07) < -0.03 && rbox(pc.xy, win, 0.07) < -0.03;
  float tEnd = (BACK - ro.z) / rd.z;
  vec3 pe = ro + rd * tEnd;
  bool near = min(rbox(pa.xy - body.xy, body.zw, 0.3), rbox(pe.xy - body.xy, body.zw, 0.3)) < 0.02;
  if (!inWindow && near) {
    for (int i = 0; i < 60; i++) {
      float d = outside(ro + rd * t);
      if (d < 0.0006 * t * cone * 700.0) { best = t; break; }
      t += d;
      if (t > tEnd) break;
      // Past the lip, whichever way it came: the rest of the journey is inside the case.
      vec3 q = ro + rd * t;
      if (q.z < FRONT - SHEET - 0.004 && rbox(q.xy, win + ROOM, 0.07) < 0.0) { inWindow = true; break; }
    }
  }
  // 2. Lever
  float xl = body.x + body.z;
  vec3 pl = ro + rd * ((1.6 - ro.z) / rd.z);
  // A ray that went in at the window can only meet the lever in front of it.
  float reach = inWindow ? t : tEnd;
  if (max(pl.x, pe.x) > xl - 0.05 && min(pl.x, pe.x) < xl + ARM + 0.22) {
    float s = (1.6 - ro.z) / rd.z;
    for (int i = 0; i < 48; i++) {
      vec2 h = handle(ro + rd * s);
      if (h.x < 0.0015) {
        if (s < min(best, reach)) {
          best = s; hit = true;
          vec3 p = ro + rd * s; vec2 e = vec2(0.003, -0.003);
          vec3 n = normalize(e.xyy * handle(p + e.xyy).x + e.yyx * handle(p + e.yyx).x + e.yxy * handle(p + e.yxy).x + e.xxx * handle(p + e.xxx).x);
          if (h.y > 0.5) {
            col = drumTint * (keyTint * 1.05 * max(dot(n, key), 0.0) + vec3(0.32) * (0.6 + 0.4 * n.y) + groundTint * 0.14);
            col += fresnel(vec3(0.045), dot(-rd, n)) * studio(reflect(rd, n), 0.05);
          } else col = metal(BRASS, n, rd, 0.14, 1.0);
        }
        break;
      }
      s += h.x * 0.95;
      if (s > reach) break;
    }
  }

  if (best < 1e4 && !hit) {
    hit = true;
    vec3 p = ro + rd * best;
    vec2 e = vec2(0.002, -0.002);
    vec3 n = normalize(e.xyy * outside(p + e.xyy) + e.yyx * outside(p + e.yyx) + e.yxy * outside(p + e.yxy) + e.xxx * outside(p + e.xxx));
    float dw = rbox(p.xy, win, 0.07);
    float px = best * cone;
    if (bead(p) < shell(p)) {
      col = metal(BRASS, n, rd, 0.09, 1.0);
    } else {
      vec3 base = shellTint;
      float gloss = 0.028, f0 = 0.045;
      bool flatFace = n.z > 0.97 && p.z > FRONT - 0.05;
      if (flatFace) {
        // Paint and plates live on the front plate.
        vec2 fuv = (p.xy - body.xy) / body.zw * vec2(0.5, -0.5) + 0.5;
        vec2 paint = texture(face, fuv).rg;
        base = mix(base, markTint, paint.g);
        for (int k = 0; k < 2; k++) {
          vec4 b = plates[k];
          if (b.z <= 0.0) continue;
          vec2 l = p.xy - b.xy;
          float d = rbox(l, b.zw, 0.07);
          if (d < 0.05) {
            float in1 = smoothstep(px, -px, d);
            vec2 g = vec2(rbox(l + vec2(0.004, 0), b.zw, 0.07) - d, rbox(l + vec2(0, 0.004), b.zw, 0.07) - d) / 0.004;
            // Fired enamel: a pillow edge, a dark seam around it.
            n = normalize(n + vec3(g, 0.0) * smoothstep(-0.05, 0.0, d) * 0.85 * in1);
            base = mix(base * mix(0.35, 1.0, smoothstep(0.0, 0.05, d)), mix(drumTint, inkTint, paint.r), in1);
          }
        }
        // Four slotted screws give the plate its scale.
        vec2 sc = abs(p.xy - body.xy) - screws.xy;
        float sd = length(sc) - 0.075;
        if (sd < 0.03) {
          vec2 sg = step(0.0, p.xy - body.xy);
          float an = screws.z + sg.x * screws.w + sg.y * 2.3 + sg.x * sg.y * 0.8;
          vec2 l = (p.xy - body.xy) - screws.xy * (sg * 2.0 - 1.0);
          float sl = abs(dot(l, vec2(cos(an), sin(an))));
          vec3 sn2 = normalize(n + vec3(l * (3.0 + 5.0 * smoothstep(-0.025, 0.0, sd)), 0.0));
          vec3 m = metal(BRASS, sn2, rd, 0.16, 1.0) * mix(0.12, 1.0, smoothstep(0.009, 0.009 + px, sl));
          float in1 = smoothstep(px, -px, sd);
          if (in1 > 0.99) { col = m; base = vec3(-1.0); }
          else base *= mix(0.3, 1.0, smoothstep(0.0, 0.03, sd));
        }
      }
      if (base.x >= 0.0) {
        // Enamel flows a little before it sets.
        n = normalize(n + (vec3(vnoise(p.xy * 9.0), vnoise(p.xy * 9.0 + 17.0), 0.5) - 0.5) * 0.012);
        float sh = 1.0 - 0.35 * smoothstep(0.2, 0.05, dw) * step(0.05, dw);
        vec3 lit = base * (keyTint * 0.98 * max(dot(n, key), 0.0) + vec3(0.26) * (0.75 + 0.25 * n.y) * sh);
        lit += base * groundTint * 0.35 * max(-n.y * 0.5 + 0.2, 0.0);
        // The flanks mirror the wall right behind the case, and that lies in the case's own shadow.
        vec3 r = reflect(rd, n);
        col = lit + fresnel(vec3(f0), dot(-rd, n)) * studio(r, gloss) * mix(1.0, 0.22, smoothstep(0.05, -0.35, r.z));
        // The cut edge of the window falls into the dark of the case.
        col *= mix(1.0, 0.1 + 0.25 * max(n.y, 0.0), smoothstep(FRONT - 0.02, FRONT - 0.17, p.z) * step(dw, 0.04));
      }
    }
  }

  // 3. Drums and gears, through the window
  if (!hit && inWindow) {
    hit = true;
    vec3 wn;
    float wall = wallAt(ro, rd, wn);
    best = wall;
    bool ok = false;
    vec2 far = tube(ro, rd, vec2(0), 1.0), out1 = tube(ro, rd, axis(), PINION + 0.05);
    float start = min(far.x, out1.x);
    if (start < 1e4) {
      float pitch = wide + gap;
      float xh = (ro + rd * far.x).x, xs = (ro + rd * start).x;
      float s = (xh - left) / pitch, i = floor(s), lx = (s - i) * pitch;
      float room = lx < wide ? min(lx, wide - lx) : 0.0;
      if (i < 0.0 || i >= count) room = 0.0;
      if (far.x < 1e4 && room > abs(xh - xs) + 0.03) {
        ok = true;
        best = far.x;
        vec3 p = ro + rd * best;
        col = shadeDrum(p, vec3(0, p.yz), rd, int(i), best * cone, false);
      } else {
        float s1 = start, d = 0.0;
        for (int k = 0; k < 80; k++) {
          d = works(ro + rd * s1);
          if (d < 0.0012) { ok = true; break; }
          s1 += d;
          if (s1 > wall) break;
        }
        ok = ok && s1 < wall;
        if (ok) {
          best = s1;
          vec3 p = ro + rd * s1;
          works(p);
          int what = kind, g = slot;
          vec2 e = vec2(0.0025, -0.0025);
          vec3 n = normalize(e.xyy * works(p + e.xyy) + e.yyx * works(p + e.yyx) + e.yxy * works(p + e.yxy) + e.xxx * works(p + e.xxx));
          float r = length(p.yz);
          float a = p.x - (left + wide + gap * 0.5 + float(g) * pitch);
          // Light gets into a slot only as far as the slot is wide.
          float deep = exp(-max(1.0 - r, 0.0) * 5.5);
          float vis = through(p, key, 0.2);
          if (what == 0) {
            int di = clamp(a < 0.0 ? g : g + 1, 0, int(count) - 1);
            bool side = r < 0.975;
            col = shadeDrum(p, side ? n : vec3(0, p.yz / r), rd, di, best * cone, side) * mix(1.0, deep * 0.8, float(side));
          } else if (what == 1) {
            vec2 c = p.yz - axis();
            bool pin = length(c) < PINION + 0.06 && r > RING - 0.02;
            float occ = pin ? 1.0 : 0.25 + 0.75 * smoothstep(RING - 0.05, RING + TOOTH, r);
            col = metal(BRASS, n, rd, 0.2, (0.35 + 0.65 * vis) * (pin ? 1.0 : deep) * occ);
            // Teeth faces: a little darker where oil collects.
            if (pin) {
              float q = length(c);
              col *= 0.5 + 0.5 * smoothstep(PINION - 0.05, PINION + TOOTH, q);
              // Turned face: a raised hub, a groove around it.
              col *= mix(1.0, 0.35 + 0.65 * smoothstep(0.004, 0.02, abs(q - 0.1)) * (q < 0.1 ? 1.5 : 1.0), smoothstep(0.6, 0.9, abs(n.x)));
            }
          } else col = metal(STEEL, n, rd, 0.25, 0.15);
        }
      }
    }
    if (!ok) col = chamber(ro + rd * wall, wn, rd);
    // The pinion shaft runs in front of the drums.
    vec2 rod = tube(ro, rd, axis(), 0.042);
    if (rod.x < best) {
      vec3 p = ro + rd * rod.x;
      vec3 n = vec3(0, (p.yz - axis()) / 0.042);
      col = metal(STEEL, n, rd, 0.12, 0.3 + 0.7 * through(p, key, 0.2));
    }
  }

  if (!hit) {
    // Soft shadow: the outline of the case projected from several heights, softer the higher it is.
    // Each height lets part of the light by, so the outlines melt into one another instead of leaving bands.
    float pass = 1.0;
    vec2 slide = key.xy / key.z;
    for (int i = 0; i < 8; i++) {
      float h = 0.03 + float(i) * 0.27;
      float k = 0.09 + h * 0.5;
      pass *= 1.0 - smoothstep(k, -k * 1.3, rbox(gp.xy + slide * h * 0.8 - body.xy, body.zw - 0.05, 0.3)) * (0.34 - 0.07 * h);
    }
    float sh = 1.0 - pass;
    float amb = smoothstep(0.55, -0.1, rbox(gp.xy - body.xy, body.zw, 0.3)) * 0.3;
    // Lever: a thin shadow that slides with it.
    float x0 = xl + ARM;
    vec2 tip = lever.yx * 1.36, bh = vec2(-BACK, tip.y - BACK);
    vec2 A = vec2(x0, 0.0) - slide * bh.x * 0.8, B = vec2(x0, tip.x) - slide * bh.y * 0.8;
    float u = clamp(dot(gp.xy - A, B - A) / dot(B - A, B - A), 0.0, 1.0);
    float ld = length(gp.xy - mix(A, B, u));
    sh = max(sh, smoothstep(0.32, 0.0, ld - 0.03) * 0.3);
    sh = max(sh, smoothstep(0.5, -0.05, length(gp.xy - B) - 0.12) * 0.36);
    float dark = clamp(1.0 - (1.0 - sh) * (1.0 - amb), 0.0, 1.0);
    vec3 tint = groundTint * mix(vec3(1), vec3(0.34, 0.2, 0.2), dark);
    o = opaque > 0.5 ? vec4(tint, 1.0) : vec4(vec3(0.05, 0.012, 0.016) * dark * 0.62, dark * 0.62);
    return;
  }
  col = col / (1.0 + max(max(col.r, col.g), col.b) * 0.12);
  o = vec4(col, 1.0);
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

/* ======================================================================= pieces/carry/numerals */

/** Ten digits down a strip, as a summed-area table: table[y][x] = ink above and left of it. */
interface NumeralTable { data: Float32Array; width: number; height: number; mean: number }

const canvas2d = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', { willReadFrequently: true })!;
};

/** Print 0–9 for a drum of a given width (in drum radii). All digits share one size and one baseline. */
function printNumerals(font: string, drumWidth: number): NumeralTable {
  const W = 288;
  const cell = Math.round(((2 * Math.PI) / 10 / drumWidth) * W);
  const H = cell * 10;
  const ctx = canvas2d(W, H);
  const probe = 200;
  ctx.font = fontAt(font, probe);
  const boxes = Array.from({ length: 10 }, (_, d) => ctx.measureText(String(d)));
  const rise = Math.max(...boxes.map((m) => m.actualBoundingBoxAscent));
  const drop = Math.max(...boxes.map((m) => m.actualBoundingBoxDescent));
  const wide = Math.max(1, ...boxes.map((m) => m.actualBoundingBoxRight + m.actualBoundingBoxLeft));
  const px = probe * Math.min((cell * 0.8) / Math.max(1, rise + drop), (W * 0.8) / wide);
  ctx.font = fontAt(font, px);
  ctx.fillStyle = '#fff';
  boxes.forEach((m, d) => {
    const k = px / probe;
    const x = W / 2 - ((m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2) * k;
    ctx.fillText(String(d), x, cell * (d + 0.5) + ((rise - drop) / 2) * k);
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
  return { data, width: W, height: H, mean };
}

interface Plate { x: number; y: number; w: number; h: number; text: string; stacked: boolean }

/** Short Chinese units are set upright, one character over the other, as on a real instrument. */
const setsUpright = (s: string) => { const g = graphemes(s); return g.length > 1 && g.length <= 4 && g.every(isCjk); };

/** Width / height of a unit when set on one line. */
function plateAspect(s: string, font: string): number {
  const ctx = canvas2d(1, 1);
  ctx.font = fontAt(font, 100);
  return ctx.measureText(s).width / 100;
}

/** Everything printed on the front plate: red = plate lettering, green = painted separators. */
function printFace(o: {
  body: readonly number[];
  plates: readonly Plate[];
  marks: readonly { x: number; y: number; comma: boolean }[];
  font: string;
}): HTMLCanvasElement {
  const [cx, cy, hx, hy] = o.body;
  const k = Math.min(2048 / (hx * 2), 1024 / (hy * 2), 420);
  const ctx = canvas2d(Math.ceil(hx * 2 * k), Math.ceil(hy * 2 * k));
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  ctx.setTransform(k, 0, 0, k, (hx - cx) * k, (hy + cy) * k); // y down from here on
  ctx.fillStyle = '#f00';
  for (const p of o.plates) {
    const rows = p.stacked ? graphemes(p.text) : [p.text];
    // Canvas fonts below 10 px are unreliable: measure and draw at 100, scale the context instead.
    ctx.font = fontAt(o.font, 100);
    const boxes = rows.map((r) => ctx.measureText(r));
    const w = Math.max(1, ...boxes.map((m) => m.actualBoundingBoxLeft + m.actualBoundingBoxRight));
    const h = Math.max(1, ...boxes.map((m) => m.actualBoundingBoxAscent + m.actualBoundingBoxDescent));
    const lead = 116;
    const size = Math.min((p.w * 0.68) / w, (p.h * 0.7) / (h + (rows.length - 1) * lead));
    rows.forEach((r, i) => {
      const m = boxes[i];
      ctx.save();
      ctx.translate(p.x, -p.y + (i - (rows.length - 1) / 2) * lead * size);
      ctx.scale(size, size);
      ctx.fillText(r, -(m.actualBoundingBoxRight - m.actualBoundingBoxLeft) / 2, (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
      ctx.restore();
    });
  }
  ctx.fillStyle = '#0f0';
  for (const m of o.marks) {
    const r = 0.052;
    ctx.beginPath();
    ctx.arc(m.x, -m.y, r, 0, Math.PI * 2);
    if (m.comma) {
      ctx.moveTo(m.x + r, -m.y);
      ctx.bezierCurveTo(m.x + r, -m.y + 0.08, m.x + r * 0.4, -m.y + 0.13, m.x - r * 0.75, -m.y + 0.17);
      ctx.bezierCurveTo(m.x - r * 0.1, -m.y + 0.11, m.x, -m.y + 0.08, m.x, -m.y + r * 0.9);
    }
    ctx.fill();
  }
  return ctx.canvas;
}

/* ================================================================================ pieces/carry */

/**
 * Carry: a mechanical counter. Only the lowest drum is driven; every other drum moves when the one
 * below it goes from 9 to 0 and drags it along through a pinion.
 *
 * Holds 12 digits before the point and 13 in all; larger numbers stop at the limit with a warning.
 * New number later: `piece.set({ to: 2500 }); piece.replay();` rolls on from the number showing.
 */
const params = {
  from: num(0, '起始值', { min: -999999999999, max: 999999999999, step: 1, hint: '任一端是負數時，最左邊多一輪正負號' }),
  to: num(1000, '目標值', { min: -999999999999, max: 999999999999, step: 1, hint: '小於起始值時倒著數，最多 12 位整數' }),
  decimals: num(1, '小數位', { min: 0, max: 3, step: 1, unit: '位', hint: '小數字輪用強調色，整數加小數最多 13 輪' }),
  digits: num(4, '最少位數', { min: 1, max: 12, step: 1, unit: '位', hint: '不足的位數補 0' }),
  group: flag(true, '千分位', { hint: '逗號漆在視窗下緣' }),
  prefix: text('', '前綴牌', { max: 6, hint: '例如 $' }),
  suffix: text('km', '單位牌', { max: 6, hint: '二到四個漢字會直排' }),
  font: font('600 "DIN Condensed", "Bahnschrift", "Arial Narrow", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  shell: color('#5a1420', '外殼琺瑯'),
  drum: color('#efe5d0', '字輪顏色', { hint: '數字自動取深或淺' }),
  accent: color('#b8281f', '小數輪顏色'),
  ground: color('#d3a59a', '背景', { clear: true }),
  detent: num(0.7, '頓點', { min: 0, max: 1, hint: '慢速時每一格卡住與回彈的力道' }),
  resume: flag(true, '接著數', { hidden: true, hint: '停下後只換目標值，就從目前的數字接著數；關閉、循環或含退場時一律從起始值開始' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '字輪拖影的長度，0 = 關閉' }),
};
type Options = Values<typeof params> & CommonOptions & CountOptions;

const RAD = Math.PI / 180;
const FOV = 3.3;
const FRONT = 1.2;

interface Works {
  /** Turn of the crank by hand, in steps of the lowest drum, and its speed. */
  hand: number; spin: number; held: boolean; grabY: number; grab: number; grip: number;
  /** Moment at which a hand took over from the score. */
  taken: number;
  /** Springy part of every drum's position, its speed, and the speed the gears gave it. */
  sway: Float64Array; rate: Float64Array; geared: Float64Array;
  /** Housing: drop and pitch, with speeds. */
  drop: number; dropV: number; tilt: number; tiltV: number;
  lever: number;
}

/** Where things are, in drum radii. */
interface Plan { drums: number; /** Unit plates sit below the window. */ low: boolean; wide: number; gap: number; left: number; win: [number, number]; body: [number, number, number, number]; plates: Plate[]; marks: { x: number; y: number; comma: boolean }[] }

function draughtPlan(o: Options, c: Count, portrait: boolean): Plan {
  const { drums } = c;
  // Portrait, or a long number: unit plates go under the window so the drums can stay large.
  const tall = portrait || drums > 6;
  const wide = tall ? 0.46 : 0.52;
  const gap = tall ? 0.18 : 0.2;
  const span = drums * (wide + gap) - gap;
  const win: [number, number] = [span / 2 + 0.1, 0.86];
  const rim = 0.36;
  const plates: Plate[] = [];
  let l = -win[0] - rim;
  let r = win[0] + rim;
  let b = -win[1] - 0.52;
  const texts = [o.prefix.trim(), o.suffix.trim()];
  if (tall) {
    const used = texts.filter(Boolean);
    if (used.length) {
      const h = 0.46;
      const w = used.map((s) => clamp(plateAspect(s, o.font) * h * 0.78 + 0.26, 0.6, (win[0] * 2) / used.length - 0.1));
      const y = -win[1] - 0.46 - h / 2;
      const at0 = used.length === 2 ? [-win[0] + w[0] / 2, win[0] - w[1] / 2] : [0];
      used.forEach((s, i) => plates.push({ x: at0[i], y, w: w[i], h, text: s, stacked: false }));
      b = y - h / 2 - 0.24;
    }
  } else {
    texts.forEach((s, i) => {
      if (!s) return;
      const upright = setsUpright(s);
      const h = upright ? 1.3 : 0.74;
      const w = upright ? 0.66 : clamp(plateAspect(s, o.font) * 0.62 + 0.24, 0.6, 2.2);
      const edge = win[0] + 0.24;
      plates.push({ x: (i ? 1 : -1) * (edge + w / 2), y: 0, w, h, text: s, stacked: upright });
      if (i) r = edge + w + 0.28;
      else l = -(edge + w + 0.28);
    });
  }
  const top = win[1] + 0.36;
  const left = -span / 2;
  const marks: Plan['marks'] = [];
  for (let i = +c.signed; i < drums - 1; i++) {
    const rest = c.whole + +c.signed - 1 - i; // whole digits to the right of this gap
    const x = left + (i + 1) * (wide + gap) - gap / 2;
    if (rest === 0) marks.push({ x, y: -win[1] - 0.2, comma: false });
    else if (o.group && rest > 0 && rest % 3 === 0) marks.push({ x, y: -win[1] - 0.2, comma: true });
  }
  return { drums, low: tall && plates.length > 0, wide, gap, left, win, body: [(l + r) / 2, (top + b) / 2, (r - l) / 2, (top - b) / 2], plates, marks };
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const film = new Shutter(g);
  const program = g.program(quadVert, carryFrag);
  let table: Tex | null = null;
  let sums: NumeralTable | null = null;
  let face: Tex | null = null;
  let plan!: Plan;
  let count!: Count;

  // Only this patch swallows vertical drags; everywhere else on the stage a finger still scrolls the page.
  const crank = document.createElement('div');
  crank.style.cssText = 'position:absolute;left:0;top:0;touch-action:none;cursor:ns-resize;';
  host.root.append(crank);
  // `touch: 'none'` below lets a vertical pull start at once; the page still scrolls from anywhere but the drum.
  if (host.opts.interactive && host.root.parentElement) host.root.parentElement.style.touchAction = 'pan-y';

  /* ---- camera ---- */
  const LEVER = 0.47; // the reset lever sticks out this far
  const view = { eye: [0, 0, 0], look: [0, 0, 0] };
  /** Distance from which a box round the origin's plane fits the frame, seen along yaw and pitch. */
  function fit(cx: number, cy: number, hx: number, hy: number, yaw: number, pitch: number, share: number) {
    const aspect = host.width / host.height;
    const sy = Math.sin(yaw), qy = Math.cos(yaw), sp = Math.sin(pitch), qp = Math.cos(pitch);
    let far = 0;
    for (let k = 0; k < 4; k++) {
      const x = (k & 1 ? hx : -hx) + cx - view.look[0], y = (k & 2 ? hy : -hy) + cy - view.look[1], z = FRONT - view.look[2];
      const near = x * sy * qp + y * sp + z * qy * qp;
      const across = Math.abs(x * qy - z * sy) / aspect, up = Math.abs(y * qp - (x * sy + z * qy) * sp);
      far = Math.max(far, near + (Math.max(across, up) * FOV) / share);
    }
    return far;
  }
  function aim(t: number) {
    const { score: s, width, height } = host;
    const p = at(s, 'pull', t);
    const push = at(s, 'push', t);
    const aspect = width / height;
    const [cx, cy, hx, hy] = plan.body;
    const low = plan.left + (plan.drums - 1) * (plan.wide + plan.gap);
    const k = clamp(p, 0, 1);
    const over = p - k;
    const swing = k * k * (3 - 2 * k);
    const yaw = mix(0.5, 0.035, swing) - over * 3 - push * k * 0.16 + at(s, 'orbit', t) * RAD;
    const pitch = mix(0.2, 0.075, swing);
    const lx = mix(low - (plan.drums > 1 ? plan.gap * 0.5 : -plan.wide / 2) + 0.02, cx + LEVER / 2, k ** 1.6);
    view.look[0] = mix(lx, 0, push * k);
    view.look[1] = mix(mix(-0.2, cy, k), aspect > 1 && plan.low ? 0.22 : -0.06, push * k); // plates below stay out of a landscape close-up
    view.look[2] = mix(0.8, 0.4, k);
    const closeShot = Math.max(0.74, 0.6 / aspect) * FOV + 0.9 - 0.8;
    // Whole instrument, lever included; and just the window, for the moment before the last carry.
    const wideShot = fit(cx + LEVER / 2, cy, hx + LEVER / 2, hy, yaw, pitch, aspect < 1 ? 0.94 : 0.92);
    const tightShot = Math.min(wideShot * 0.86, fit(0, 0, plan.win[0] + 0.12, plan.win[1] + 0.2, yaw, pitch, 0.97));
    // Distances interpolate as ratios, so the pull-back feels even.
    const z = closeShot * (wideShot / closeShot) ** k * (tightShot / wideShot) ** (push * k) * (1 - over * 0.8);
    view.eye[0] = view.look[0] + Math.sin(yaw) * Math.cos(pitch) * z;
    view.eye[1] = view.look[1] + Math.sin(pitch) * z;
    view.eye[2] = view.look[2] + Math.cos(yaw) * Math.cos(pitch) * z;
    return view;
  }
  /** Lowest drum's patch on the stage as fractions [x0, y0, x1, y1], and stage heights per drum radius. */
  const patch = [0, 0, 0, 0, 1];
  function locate(t: number) {
    const v = aim(t);
    const f = [v.look[0] - v.eye[0], v.look[1] - v.eye[1], v.look[2] - v.eye[2]];
    const fl = Math.hypot(f[0], f[1], f[2]);
    f[0] /= fl; f[1] /= fl; f[2] /= fl;
    const rl = Math.hypot(f[2], f[0]);
    const r = [-f[2] / rl, 0, f[0] / rl];
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const x0 = plan.left + (plan.drums - 1) * (plan.wide + plan.gap);
    const aspect = host.width / host.height;
    const put = (x: number, y: number, k: number) => {
      const d = [x - v.eye[0], y - v.eye[1], 0.8 - v.eye[2]];
      const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
      patch[k] = 0.5 + ((d[0] * r[0] + d[2] * r[2]) * FOV) / z / 2 / aspect;
      patch[k + 1] = 0.5 - ((d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) * FOV) / z / 2;
      patch[4] = FOV / z / 2;
    };
    put(x0 - 0.06, 0.95, 0);
    put(x0 + plan.wide + 0.14, -0.95, 2);
    return patch;
  }

  /* ---- mechanics ---- */
  const DT = 1 / 240;
  const now = new Float64Array(CARRY_MAX);
  const soon = new Float64Array(CARRY_MAX);
  const scoreTime = (clock: number) => Math.min(clock, host.opts.exit && !host.input.touches.length ? host.score.end : host.score.hold);
  /** Position of every drum in digits, springs left out. */
  function gearsAt(t: number, taken: number, hand: number, out: Float64Array) {
    const s = host.score;
    const n = plan.drums;
    const p = inputAt(s, count, Math.min(t, taken), host.opts.detent) + hand;
    if (count.signed) {
      // Below zero the digits count up again, and the first step over the line turns the sign drum by one face.
      gearTrain(Math.abs(p), n - 1, out);
      out[n - 1] = smooth(0, 0.7, -p);
    } else gearTrain(p, n, out);
    for (let k = 0; k < n; k++) {
      const z = at(s, 'zero', t, n - 1 - k);
      if (z === 0) continue;
      const digit = ((out[k] % 10) + 10) % 10;
      out[k] -= z * (20 + ((digit - homeDigit(count, k) + 10) % 10));
    }
  }
  const sim = new Sim<Works>({
    dt: DT,
    init: () => ({ hand: 0, spin: 0, held: false, grabY: 0, grab: 0, grip: 0, taken: 1e9, sway: new Float64Array(CARRY_MAX), rate: new Float64Array(CARRY_MAX), geared: new Float64Array(CARRY_MAX), drop: 0, dropV: 0, tilt: 0, tiltV: 0, lever: 0 }),
    clone: (s) => ({ ...s, sway: s.sway.slice(), rate: s.rate.slice(), geared: s.geared.slice() }),
    advance(s, clock, input: InputTrack) {
      const n = plan.drums;
      const t = scoreTime(clock);
      const next = scoreTime(clock + DT);
      const q = input.at(clock);
      // 1. The hand
      if (q.down && !s.held) {
        const b = locate(t);
        if (q.x > b[0] && q.x < b[2] && q.y > b[1] && q.y < b[3]) {
          s.held = true;
          s.taken = Math.min(s.taken, t);
          s.grabY = q.y;
          s.grab = s.hand;
          s.grip = 1 / (b[4] * 0.2 * Math.PI); // digits per stage height: the numeral stays under the finger
        }
      }
      if (!q.down) s.held = false;
      if (s.held) {
        const want = s.grab - (q.y - s.grabY) * s.grip;
        s.spin += ((want - s.hand) * 2600 - s.spin * 92) * DT;
      } else if (s.spin !== 0 || s.taken < 1e9) {
        // Bearing drag, friction, and the detent that decides which digit it stops on.
        const p = inputAt(host.score, count, Math.min(t, s.taken), host.opts.detent) + s.hand;
        s.spin += (-1.1 * s.spin - 16 * Math.tanh(s.spin * 0.6) - 190 * Math.sin(2 * Math.PI * p)) * DT;
        if (Math.abs(s.spin) < 6) s.spin -= s.spin * 9 * DT;
      }
      s.spin = clamp(s.spin, -170, 170);
      s.hand += s.spin * DT;
      // 2. Every drum is a mass on the spring of its detent, shaken by what the gears do to it.
      gearsAt(t, s.taken, s.hand - s.spin * DT, now);
      gearsAt(next, s.taken, s.hand, soon);
      let push = 0;
      let twist = 0;
      const loose = 0.25 + host.opts.detent * 1.05;
      for (let k = 0; k < n; k++) {
        const speed = clamp((soon[k] - now[k]) / DT, -24, 24);
        const jerk = speed - s.geared[k];
        s.geared[k] = speed;
        const w = 2 * Math.PI * Math.max(5.5, 14 - 2 * k); // higher drums drag more gear, so they answer slower
        s.rate[k] += -jerk * 0.75 * loose - (w * w * s.sway[k] + 2 * 0.15 * w * s.rate[k]) * DT;
        s.sway[k] = clamp(s.sway[k] + s.rate[k] * DT, -0.34, 0.34);
        push += s.sway[k] * (1 + k * 0.35);
        twist += s.sway[k];
      }
      // 3. The case takes the reaction.
      const lever = at(host.score, 'lever', next);
      const slam = clamp((lever - s.lever) / DT, -8, 8);
      s.lever = lever;
      const wc = 2 * Math.PI * 8.5;
      s.dropV += (-push * 210 - slam * 1.6 - wc * wc * s.drop - 2 * 0.22 * wc * s.dropV) * DT;
      s.drop += s.dropV * DT;
      s.tiltV += (twist * 130 + slam * 2 - wc * wc * s.tilt - 2 * 0.2 * wc * s.tiltV) * DT;
      s.tilt += s.tiltV * DT;
    },
  }, host.input);

  const open = new Float64Array(CARRY_MAX);
  const shut = new Float64Array(CARRY_MAX);
  const drums = new Float32Array(CARRY_MAX * 4);
  const gears = new Float32Array(CARRY_MAX * 4);
  const u: Record<string, any> = {
    res: [0, 0], jitter: [0, 0], strip: [0, 0], win: [0, 0], key: [0, 0, 1], keyTint: [1.16, 1.08, 0.97], fov: FOV,
    drums, gears, plates: new Float32Array(8), screws: [0, 0, 0, 0], lever: [1, 0, 0], recoil: [0, 0], eye: [0, 0, 0], look: [0, 0, 0], eyeGo: [0, 0, 0], lookGo: [0, 0, 0],
  };
  /** The number on show once the count has come to rest, in steps of the lowest drum; null while it runs. */
  let showing: number | null = null;
  let seen = 0; // time of the frame on screen
  const rgb = (css: string) => linear(css).slice(0, 3);
  const luma = (css: string) => { const [r, gr, b] = linear(css); return r * 0.2126 + gr * 0.7152 + b * 0.0722; };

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
      host.needFont(o.font, `0123456789${o.prefix}${o.suffix}`);
      const wideBefore = plan?.wide;
      count = readCount(o);
      if (count.cut && has('from', 'to', 'decimals')) {
        const say = (v: number) => (v / count.scale).toFixed(count.places);
        console.warn(`overshoot: carry has room for 12 digits before the point and 13 in all, so it counts from ${say(count.from)} to ${say(count.to)}`);
      }
      if (has('size', 'font', 'from', 'to', 'decimals', 'digits', 'group', 'prefix', 'suffix')) {
        plan = draughtPlan(o, count, host.height > host.width * 1.15);
        const [cx, cy, hx, hy] = plan.body;
        if (face) g.gl.deleteTexture(face.tex);
        face = g.texture(printFace({ body: plan.body, plates: plan.plates, marks: plan.marks, font: o.font }), { mipmap: true });
        u.body = [cx, cy, hx, hy];
        u.plates.fill(0);
        plan.plates.forEach((p, i) => u.plates.set([p.x, p.y, p.w / 2, p.h / 2], i * 4));
        u.screws = [hx - 0.2, hy - 0.2, hash(o.seed, 1) * 3, 0.6 + hash(o.seed, 2) * 1.6];
      }
      if (has('font') || plan.wide !== wideBefore || !table) {
        sums = printNumerals(o.font, plan.wide);
        const { gl } = g;
        if (table) gl.deleteTexture(table.tex);
        table = g.texture({ data: null, width: 1, height: 1, channels: 1 }, { linear: false });
        // Full 32-bit floats, read texel by texel: half floats would lose the small differences between sums.
        gl.bindTexture(gl.TEXTURE_2D, table.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, sums.width + 1, sums.height + 1, 0, gl.RED, gl.FLOAT, sums.data);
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
      const lever = at(s, 'lever', t);
      for (let i = 0; i < n; i++) {
        const k = n - 1 - i; // drawn left to right, counted right to left
        const seat = (hash(o.seed, k, 7) - 0.5) * 0.07; // no drum sits perfectly
        const sway = st.sway[k] + st.rate[k] * rest;
        const a = open[k] + sway - st.rate[k] * half + seat;
        const b = shut[k] + sway + st.rate[k] * half + seat;
        const lo = Math.min(a, b); // beyond nine turns within one exposure it is an even grey anyway
        drums.set([((lo / 10) % 1 + 1) % 1, Math.min(9, Math.abs(b - a) / 10), (hash(o.seed, k, 8) - 0.5) * 0.02, k < count.places ? 1 : count.signed && !i ? 2 : 0], i * 4);
      }
      const turn = (k: number) => { const m = (open[k] + shut[k]) / 2 + st.sway[k]; return (m - Math.floor(m / 10) * 10) * 36 * RAD; };
      const blur = (k: number, teeth: number) => { const x = Math.abs(shut[k] - open[k]) * 36 * RAD * teeth * 0.5; return x < 1e-3 ? 1 : Math.max(0, Math.sin(Math.min(x, Math.PI)) / x); };
      for (let i = 0; i < n - 1; i++) {
        const hi = n - 1 - i;
        gears.set([turn(hi), blur(hi, 30), -0.86 + turn(hi - 1) - 9.5 * 36 * RAD, blur(hi - 1, 3)], i * 4);
      }
      const e = at(s, 'light', t) * RAD;
      const side = 0.18;
      const kl = Math.hypot(side, 1);
      u.key = [-side / kl, Math.sin(e) / kl, Math.cos(e) / kl];
      const angle = mix(64, 4, lever) * RAD;
      u.lever = [Math.cos(angle), Math.sin(angle), 0.13 * clamp(lever)];
      u.recoil = [st.drop + st.dropV * rest, st.tilt + st.tiltV * rest];
      u.table = table; u.face = face; u.strip = [sums!.width, sums!.height]; u.mean = sums!.mean;
      u.count = n; u.first = +count.signed; u.wide = plan.wide; u.gap = plan.gap; u.left = plan.left; u.win = plan.win;
      const inkOn = (css: string) => (luma(css) > 0.22 ? [0.012, 0.01, 0.009] : luma(o.drum) > 0.22 ? rgb(o.drum) : [0.86, 0.8, 0.68]);
      const clear = rgba(o.ground)[3] < 0.01;
      u.shellTint = rgb(o.shell); u.drumTint = rgb(o.drum); u.inkTint = inkOn(o.drum); u.accentTint = rgb(o.accent); u.accentInk = inkOn(o.accent);
      // Separators must show on a light case as well.
      u.markTint = Math.abs(luma(o.shell) - luma(o.drum)) > 0.18 ? rgb(o.drum) : inkOn(o.drum);
      u.groundTint = clear ? [0.45, 0.42, 0.4] : rgb(o.ground); u.opaque = clear ? 0 : 1;
      u.res[0] = g.canvas.width; u.res[1] = g.canvas.height;
      // Numerals are already blurred exactly; these passes smooth edges and blur the camera move.
      const open24 = o.shutter / 360 / 24;
      const a = aim(Math.max(0, t - open24 / 2)), ax = a.eye[0], ay = a.eye[1], az = a.eye[2];
      const z = aim(t + open24 / 2);
      const travel = (Math.hypot(z.eye[0] - ax, z.eye[1] - ay, z.eye[2] - az) / z.eye[2]) * g.canvas.width; // in px, roughly
      const samples = still ? clamp(Math.ceil(travel / 5), 8, 24) : quality > 0.8 ? 2 : 1;
      let pass = 0;
      film.expose(t, Math.max(o.shutter, 1e-6), samples, (tm) => {
        pass++;
        // Few exposures while playing: spread each over less than its share, or bright brass turns to sand.
        const half = samples > 1 ? (open24 / samples / 2) * (still ? 1 : 0.35) : 0;
        u.jitter[0] = samples > 1 ? ((pass * 0.754877) % 1) - 0.5 : 0;
        u.jitter[1] = samples > 1 ? ((pass * 0.56984) % 1) - 0.5 : 0;
        u.shift = (pass * 0.618034) % 1;
        aim(Math.max(0, tm - half));
        for (let k = 0; k < 3; k++) { u.eye[k] = view.eye[k]; u.look[k] = view.look[k]; }
        aim(Math.max(0, tm + half));
        for (let k = 0; k < 3; k++) {
          u.eyeGo[k] = view.eye[k] - u.eye[k]; u.lookGo[k] = view.look[k] - u.look[k];
          u.eye[k] += u.eyeGo[k] / 2; u.look[k] += u.lookGo[k] / 2;
        }
        program.use(u);
        g.draw();
      });
      seen = t;
      const p = inputAt(s, count, Math.min(t, st.taken), o.detent) + st.hand;
      const landed = t >= s.tracks.count.keys[s.tracks.count.keys.length - 1].t || st.taken < 1e9;
      // Only a number it was seen to roll to counts: after three quick set() calls it still goes on from the last of those.
      if (!landed || t > s.hold) showing = null;
      else if (!still) showing = p;
      const b = locate(t);
      crank.style.transform = `translate(${b[0] * host.width}px, ${b[1] * host.height}px)`;
      crank.style.width = `${(b[2] - b[0]) * host.width}px`;
      crank.style.height = `${(b[3] - b[1]) * host.height}px`;
      crank.style.display = o.interactive ? 'block' : 'none';
    },
    // Only the lowest drum has a crank, and only while the camera is not on its way out.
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
  poster: 0.88,
  ratio: 0.625,
  interactive: 'press',
  touch: 'none',
  settle: 3.4,
  say(o) {
    const c = readCount(o);
    const v = (c.to / c.scale).toLocaleString('en-US', { minimumFractionDigits: c.places, maximumFractionDigits: c.places, useGrouping: o.group });
    return `${o.prefix}${v}${o.suffix}`;
  },
});

export type CarryOptions = NonNullable<Parameters<typeof carry>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { carry };
