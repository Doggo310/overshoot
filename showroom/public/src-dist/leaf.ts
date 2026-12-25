/**
 * 活頁  Leaf
 * 前一張圖是書攤開的那頁；拇指一鬆，書頁連翻，翻到最後一頁就是後一張圖。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { leaf } from './leaf';
 *   const piece = leaf('#stage', { from: './before.jpg', to: './after.jpg' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 leaf.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={leaf} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.6:1。
 *
 * 環境　需要 WebGL2。沒有、或顯示卡中途斷線時，同樣的字改用 Canvas 2D 繼續動，piece.failed 是 true，piece.why 寫原因；接得回來就自動接回。一頁最好不超過八件。
 * 手勢　拖曳與輕點會錄進時間軸，循環時回到示範動作；不要互動就設 interactive: false。
 * 無障礙　系統開了「減少動態效果」時不自動播放，停在代表畫面；程式呼叫 play() 仍然會播。
 *
 * 方法　play() pause() replay() seek(秒) set({ 選項 }) destroy()　seek(秒, true) 會立刻畫完才返回
 * 讀取　time duration playing score failed why　rate 可寫　await piece.ready 等到字體與第一格就緒
 * 事件　piece.on('end', fn) 會傳回取消用的函式：ready play pause tick loop end take change fail recover
 * 輸出　ghost(秒) 取一格，capture({ width, height, fps }, 每格呼叫) 逐格輸出
 * 時間　傳 score: { tracks: { 軌道: { keys: [{ t: 秒, v: 值, e: 曲線 }] } } } 改節奏；曲線是 [x1, y1, x2, y2]、{ spring: [次數, 阻尼] }、'linear' 或 'hold'
 * 軌道　press 拇指下壓、riffle 放頁、turn 翻回一張、camera 鏡頭後退、orbit 鏡頭側移
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 中間那些頁全部從前後兩張圖裁切、反相、過網而來，不必另外準備素材。
 * · 張數只改疏密，不改時間；要更長，在時間軸把「放頁」拉開。
 * · 回程不倒帶：一張厚紙從左邊翻回來，燈在背後，翻到一半會先看到透過來的圖。
 * · 裝訂邊在上時要上下拖，手機上直向滑動會先捲動頁面；要給手指玩請用左或右。
 * · 鏡頭後退設 0 就一直正對頁面，適合蓋滿整個版面的切換。
 *
 * 選項
 *   from         ''                    網址、<img>、<canvas>、<video>  前
 *   to           ''                    網址、<img>、<canvas>、<video>  後
 *   wait         0.9                   0–4 秒                    開始前停留
 *   leaves       40                    8–64                      張數：翻過去的張數；時間不變，張數越多翻得越密
 *   binding      'left'                left | right | top        裝訂邊
 *   style        'magazine'            magazine | dots | zoom | blank  內頁：中間那些頁印什麼，全部取自前後兩張圖
 *   stiffness    0.45                  0–1                       挺度：低：薄軟，翻起來會甩；高：像卡紙，整張一起走
 *   sheer        0.5                   0–1                       透光：光穿過單張紙的程度
 *   gloss        0.5                   0–1                       光澤：0 = 模造紙，1 = 銅版紙
 *   edge         '#f0240a'             顏色                      書口顏色
 *   desk         '#121212'             顏色                      桌面顏色
 *   light        -38                   -60–60 °                  主燈方向：負值從書脊那側來，影子往書口掃
 *   shadow       0.85                  0–1                       陰影
 *   camera       1                     0–1.5                     鏡頭後退：0 = 一直正對頁面，看不到書口和桌面
 *   shutter      20                    0–360 °                   快門角度：動態模糊的長度，0 = 關閉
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

/* ============================================================================ pieces/leaf/film */

/**
 * The shutter of this book. A few exposures are added up, and every place also remembers how far it came since
 * the exposure before. In the end each pixel is drawn out over just that gap, so the exposures close up into
 * one smear instead of standing beside each other. Alpha is not cover but weight: a thin red edge keeps its
 * colour while it crosses white paper.
 */
class LeafFilm {
  private g: GL;
  private one: { fbo: WebGLFramebuffer; colour: Tex; way: Tex; depth: WebGLRenderbuffer | null };
  private all: { fbo: WebGLFramebuffer; colour: Tex; way: Tex; depth: WebGLRenderbuffer | null };
  private add;
  private print;
  private size = '';

  constructor(g: GL) {
    this.g = g;
    const { gl } = g;
    const make = (deep: boolean) => ({ fbo: gl.createFramebuffer()!, colour: { tex: gl.createTexture()!, width: 0, height: 0 }, way: { tex: gl.createTexture()!, width: 0, height: 0 }, depth: deep ? gl.createRenderbuffer() : null });
    this.one = make(true);
    this.all = make(false);
    this.add = g.program(quadVert, `#version 300 es
precision highp float;
uniform sampler2D colour, way;
uniform float weight;
layout(location = 0) out vec4 o;
layout(location = 1) out vec4 w;
void main() { ivec2 p = ivec2(gl_FragCoord.xy); o = texelFetch(colour, p, 0) * weight; w = texelFetch(way, p, 0) * weight; }`);
    this.print = g.program(quadVert, `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D colour, way;
uniform float looks, reach;
out vec4 o;
${glslKit}
void main() {
  vec2 px = 1.0 / vec2(textureSize(colour, 0));
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  // What is fast has the say over what stands still behind it, also just outside of where it was seen.
  vec4 w = textureLod(way, uv, 0.0);
  vec2 r = reach * px;
  w += textureLod(way, uv + r, 0.0) + textureLod(way, uv - r, 0.0) + textureLod(way, uv + vec2(r.x, -r.y), 0.0) + textureLod(way, uv - vec2(r.x, -r.y), 0.0);
  vec2 v = w.xy / max(w.z, 1e-3);
  vec4 c = textureLod(colour, uv, 0.0);
  if (dot(v, v) > 0.25) {
    // A little more than the gap: the exposures are not spaced quite evenly, because each is shifted within the pixel.
    v *= 1.0 + 1.4 / length(v);
    c *= 0.5;
    float sum = 0.5;
    for (int i = 0; i < 16; i++) {
      if (float(i) >= looks) break;
      float s = (float(i) + grain) / looks - 0.5;
      c += textureLod(colour, uv + v * s * px, 0.0);
      sum += 1.0;
    }
    c /= sum;
  }
  o = vec4(toSrgb(c.rgb / max(c.a, 1e-4)) + dither(gl_FragCoord.xy), 1.0);
}`);
  }

  private fit(w: number, h: number) {
    const { gl, half } = this.g;
    if (this.size === `${w} ${h}`) return;
    this.size = `${w} ${h}`;
    for (const t of [this.one, this.all]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      [t.colour, t.way].forEach((x, i) => {
        gl.bindTexture(gl.TEXTURE_2D, x.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, half ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, half ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
        for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
        for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, i ? gl.COLOR_ATTACHMENT1 : gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x.tex, 0);
      });
      if (t.depth) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, t.depth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, t.depth);
      }
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    }
  }

  /** `reach` is half the widest gap between two exposures, in pixels. `scene` draws exposure i of n: linear light times its weight, and beside it the way it came. */
  expose(n: number, looks: number, reach: number, scene: (i: number) => void) {
    const { g } = this, { gl, canvas } = g;
    const { width: w, height: h } = canvas;
    this.fit(w, h);
    const open = (fbo: WebGLFramebuffer, clear: number) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      if (clear) gl.clear(clear);
    };
    open(this.all.fbo, gl.COLOR_BUFFER_BIT);
    for (let i = 0; i < n; i++) {
      g.blend('off');
      open(this.one.fbo, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      scene(i);
      gl.disable(gl.DEPTH_TEST);
      g.blend('add');
      open(this.all.fbo, 0);
      this.add.use({ colour: this.one.colour, way: this.one.way, weight: 1 / n });
      g.draw();
    }
    g.blend('off');
    g.begin(null);
    this.print.use({ colour: this.all.colour, way: this.all.way, looks: g.half ? looks : 0, reach });
    g.draw();
  }

  dispose() {
    const { gl } = this.g;
    for (const t of [this.one, this.all]) {
      gl.deleteFramebuffer(t.fbo);
      gl.deleteTexture(t.colour.tex);
      gl.deleteTexture(t.way.tex);
      if (t.depth) gl.deleteRenderbuffer(t.depth);
    }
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

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

/* ============================================================================ pieces/leaf/book */

/*
 * The book as bodies. Lengths are in page widths, measured from the spine: u runs from the spine to the
 * fore-edge, v along the spine, z towards the reader. A leaf is a curve in the (u, z) plane, described by
 * the angle at its root and the angle at its tip. As long as both stay in order from leaf to leaf, no
 * leaf can pass through another, however hard they are thrown.
 */
const LEAF_ACROSS = 33; // points from the spine to the fore-edge
const LEAF_ROWS = 9;    // curves along the spine: the corner that is held leads the others
const LEAF_DT = 1 / 240;

interface LeafState {
  /** How many leaves the thumb has let go, and how fast. */
  u: number; vu: number;
  /** The thumb: 0 = away, 1 = the block is bowed. */
  press: number; vPress: number;
  /** The camera: 0 = square and exact, 1 = standing back. */
  out: number; vOut: number;
  /** A hand has taken over from the score. */
  hand: boolean; down: boolean; from: number; base: number; aim: number; pace: number;
  /** Where along the spine it holds. */
  grip: number;
  /** The slap of the last leaf, and the time since. */
  slap: number; since: number;
  root: Float32Array; tip: Float32Array; vRoot: Float32Array; vTip: Float32Array; go: Float32Array;
}

interface LeafCue { riffle: number; press: number; camera: number }
interface LeafMake { count: number; stiff: number; cue: (t: number) => LeafCue; along: (x: number, y: number) => [number, number] }

const BOW = 0.52;
/** How far from the spine a page has come to lie flat. */
const GUTTER = 0.24;

/** Angles of a leaf that the thumb still holds. `d` is how far its turn has come: 0 = next, 1 = let go. */
const held = (d: number) => 0.55 * Math.exp(Math.min(d, 0) * 0.75) + clamp(d) * 0.95;

function leafWorld(o: LeafMake) {
  const n = o.count;
  const arrays = ['root', 'tip', 'vRoot', 'vTip', 'go'] as const;
  const init = (): LeafState => ({
    u: 0, vu: 0, press: 0, vPress: 0, out: 0, vOut: 0, hand: false, down: false, from: 0, base: 0, aim: 1, pace: 0, grip: 0.2, slap: 0, since: 9,
    root: new Float32Array(n + 1), tip: new Float32Array(n + 1), vRoot: new Float32Array(n + 1), vTip: new Float32Array(n + 1), go: new Float32Array(n + 1),
  });
  const clone = (s: LeafState): LeafState => {
    const c = { ...s };
    for (const k of arrays) c[k] = s[k].slice();
    return c;
  };
  const busy = (s: LeafState) => {
    for (let i = 0; i <= n; i++) if (Math.abs(s.vTip[i]) > 0.05 || (s.tip[i] > 0.004 && s.tip[i] < Math.PI - 0.02)) return true;
    return false;
  };

  function lead(s: LeafState, t: number, input: InputTrack) {
    const dt = LEAF_DT;
    const touch = input.at(t);
    if (touch.down) {
      const [c, v] = o.along(touch.x, touch.y);
      if (!s.down) Object.assign(s, { down: true, hand: true, from: c, base: s.u, grip: clamp(v) });
      const pull = s.from - c;
      const slack = Math.sign(pull) * Math.max(0, Math.abs(pull) - 0.035);
      const want = clamp(s.base + (slack / 0.6) * n, 0, n);
      s.vu = clamp((want - s.u) * 26, -110, 110);
      const press = 0.45 + 0.55 * smooth(0, 0.05, Math.abs(pull));
      s.vPress += ((press - s.press) * 420 - s.vPress * 38) * dt;
    } else if (s.hand) {
      if (s.down) {
        s.down = false;
        // Which way it goes on: where the hand was throwing, else on to the end, unless next to nothing was turned.
        const tap = Math.abs(s.u - s.base) < 0.4;
        s.aim = s.vu < -5 ? 0 : s.vu > 2 || s.u > 1 || (tap && s.u < 0.5) ? 1 : 0;
        s.pace = clamp(Math.abs(s.vu), n * 0.85, 120);
      }
      const left = s.aim ? n - s.u : s.u;
      // The last few always take their time.
      const want = (s.aim ? 1 : -1) * Math.min(s.pace, 5 + left * 6);
      s.vu = left > 1e-3 ? s.vu + (want - s.vu) * 14 * dt : 0;
      const press = left > 0.02 ? 1 : 0;
      s.vPress += ((press - s.press) * (press ? 420 : 900) - s.vPress * (press ? 38 : 56)) * dt;
    } else {
      const q = o.cue(t + dt);
      const u = clamp(q.riffle) * n;
      s.vu = (u - s.u) / dt;
      s.u = u;
      s.vPress = (q.press - s.press) / dt;
      s.press = q.press;
      s.vOut = (q.camera - s.out) / dt;
      s.out = q.camera;
      return;
    }
    s.u = clamp(s.u + s.vu * dt, 0, n);
    s.press = clamp(s.press + s.vPress * dt, 0, 1.2);
    if (s.press < 1e-4 && !s.down) s.press = 0;
    const away = s.down || s.press > 0.02 || (s.u > 0.001 && s.u < n - 0.001) || busy(s) ? 1 : 0;
    const k = away ? 7 : 11;
    s.vOut += ((away - s.out) * k * k - s.vOut * 2 * k) * dt;
    s.out += s.vOut * dt;
    if (!away && s.out < 2e-4) s.out = s.vOut = 0;
  }

  function advance(s: LeafState, t: number, input: InputTrack) {
    const dt = LEAF_DT;
    lead(s, t, input);
    s.since += dt;
    const { root, tip, vRoot, vTip, go } = s;
    const bend = mix(110, 620, o.stiff);   // how firmly the tip follows the root
    const loss = 2 * Math.sqrt(bend) * 0.34;
    const drag = mix(0.34, 0.12, o.stiff);
    const rate = Math.abs(s.vu);
    for (let i = 0; i <= n; i++) {
      const d = i === n ? Math.min(0, s.u - n) : s.u - i;
      const lying = tip[i] === 0 && root[i] === 0;
      if (d < -9 && lying) continue;
      if (d >= 1 && root[i] === Math.PI && tip[i] === Math.PI) continue;
      let a = root[i], b = tip[i], va = vRoot[i], vb = vTip[i];
      const flying = d >= 1 || a > 1.2;
      if (flying) {
        const way = d >= 1 ? 1 : -1;
        if (!go[i]) go[i] = clamp(10 + rate * 0.17, 10, 22);
        const gone = way > 0 ? a : Math.PI - a;
        // The spring that was bent into the leaf throws it past the top; from there it falls on its own air.
        if (gone < 1.75) va += (way * go[i] - va) * 46 * dt;
        else {
          const gap = Math.PI - gone;
          va += way * (60 * smooth(1.5, 2.2, gone)) * dt - va * (1 + 0.55 / (gap + 0.07)) * dt;
        }
        vb += (30 * -Math.cos(b) * 0.55 - drag * vb * Math.abs(vb)) * dt;
        vb += (bend * (a - b) - loss * (vb - va)) * dt;
        if (d < 1 && a < 1.6) go[i] = 0;
      } else {
        go[i] = 0;
        const grip = Math.min(1, s.press);
        if (grip > 0.02 && d > -9) {
          const want = held(d) * grip;
          // A thumb that is taken away lets go; it does not push the page down.
          const hold = want < b && s.vPress < -0.5 ? 0 : 1;
          vb += (2300 * (want - b) - 84 * vb) * grip * hold * dt;
          va += (1500 * (want * 0.3 - a) - 70 * va) * hold * dt;
        }
        // Nobody holds it: it sinks, and has to press the air out from under itself.
        const free = 1 - Math.min(1, grip * 3);
        if (free > 0) {
          vb += free * (-17 * Math.cos(b) - vb * (2.4 + 0.3 / (b + 0.05))) * dt;
          va += free * (-24 * Math.cos(a) + 40 * (b * 0.45 - a) - va * 5) * dt;
        }
      }
      a += va * dt;
      b += vb * dt;
      if (a > Math.PI) { a = Math.PI; va = 0; }
      if (a < 0) { a = 0; va = 0; }
      const most = Math.PI + (Math.PI - a) * 0.8;
      if (b > most) { b = most; vb *= -0.18; if (Math.abs(vb) < 0.25) vb = 0; }
      if (b < -a * 0.8) {
        if (i === n && vb < -0.6 && s.press < 0.3) { s.slap = Math.min(1, -vb / 3); s.since = 0; }
        b = -a * 0.8;
        vb *= -0.2;
        if (Math.abs(vb) < 0.25) vb = 0;
      }
      if (d < 0 && s.press === 0 && a < 0.002 && b < 0.002 && Math.abs(vb) < 0.3) a = b = va = vb = 0;
      if (d >= 1 && Math.PI - a < 0.002 && Math.abs(b - Math.PI) < 0.002) { a = b = Math.PI; va = vb = 0; }
      root[i] = a; tip[i] = b; vRoot[i] = va; vTip[i] = vb;
    }
    // Leaves push each other but never change places.
    for (let i = 1; i <= n; i++) {
      if (root[i] > root[i - 1]) {
        root[i] = root[i - 1];
        const v = (vRoot[i] + vRoot[i - 1]) / 2;
        vRoot[i] = Math.min(vRoot[i], v);
        if (root[i - 1] < Math.PI) vRoot[i - 1] = Math.max(vRoot[i - 1], v);
      }
      if (tip[i] > tip[i - 1] && tip[i - 1] < Math.PI) {
        tip[i] = tip[i - 1];
        const v = (vTip[i] + vTip[i - 1]) / 2;
        vTip[i] = Math.min(vTip[i], v);
        vTip[i - 1] = Math.max(vTip[i - 1], v);
      }
    }
  }
  return { init, clone, advance };
}

/** One leaf ready to be drawn: rows of points, x z angle. */
interface LeafCurve { /** Every row is the same: only the first one was worked out. */ flat: boolean; /** The light was worked out for each row. */ lit: boolean; x: Float32Array; z: Float32Array; a: Float32Array; near: Float32Array; far: Float32Array }
const leafCurve = (): LeafCurve => {
  const f = () => new Float32Array(LEAF_ACROSS * LEAF_ROWS);
  return { flat: false, lit: false, x: f(), z: f(), a: f(), near: f(), far: f() };
};

/**
 * Lay out one row of a leaf. The curve grows from the root angle to the tip angle; a bow adds an arch between
 * two fixed ends. `rise` is how far above its own root the leaf comes to lie: all roots meet in the spine.
 * `steep` is the slope it leaves the spine with, downwards: the page opposite goes up with the same one, so that
 * paper runs through the fold in one line.
 */
const spine = Array.from({ length: LEAF_ACROSS }, (_, k) => k / (LEAF_ACROSS - 1));
const cosines = spine.map((s) => Math.cos(Math.PI * s)), nears = spine.map((s) => Math.exp(-((s / GUTTER) ** 2)));
let curls: number[] = [], curled = NaN;

function leafShape(c: LeafCurve, row: number, root: number, tip: number, bow: number, z0: number, curl: number, rise: number, steep = 0) {
  let x = 0, z = z0, before = root + bow;
  if (curl !== curled) { curled = curl; curls = spine.map((s) => s ** curl); }
  const lies = rise !== 0 || steep !== 0, less = (1 - Math.cos(root)) / 2, straight = tip === root && !bow;
  const cx = Math.cos(root), cz = Math.sin(root);
  const at = row * LEAF_ACROSS;
  const ds = 1 / (LEAF_ACROSS - 1);
  for (let k = 0; k < LEAF_ACROSS; k++) {
    const s = spine[k];
    const a = root + (tip - root) * curls[k] + bow * cosines[k];
    if (straight) {
      x = cx * s;
      z = z0 + cz * s;
    } else if (k) {
      const m = (a + before) / 2;
      x += Math.cos(m) * ds;
      z += Math.sin(m) * ds;
    }
    before = a;
    const near = lies ? nears[k] : 1;
    c.x[at + k] = x;
    c.z[at + k] = z + rise * (1 - near) - steep * s * near;
    c.a[at + k] = a - (lies ? Math.atan((rise * 2 * s * near) / GUTTER ** 2 - steep * near * (1 - 2 * (s / GUTTER) ** 2)) * less : 0);
  }
}

/** The arch of leaf number i in the bowed block: strongest on top, gone at the bottom, and it straightens as the leaf
 * turns: slower than the turn itself, so that no leaf dips under the next. */
const leafBow = (s: LeafState, i: number, n: number, root: number) =>
  s.press * BOW * Math.exp(-Math.max(0, i - s.u) / (n * 0.42)) * (1 - smooth(0.05, 1.45, root));
/** Slope of the topmost page where it leaves the spine. */
const leafSteep = (s: LeafState) => Math.tan(s.press * BOW);

/*
 * Light. Across the spine the world is flat, so what a point sees of the lamps is a slice of angle between
 * its own leaf and the neighbour's silhouette. Shadows, their soft edges, and the dark between two leaves
 * all come out of that one slice.
 */
interface LeafLamp { key: number; soft: number; shade: number; /** Share of the lamp that gets through the leaf in between. */ sheer: number; /** Light from everywhere else. */ sky: number }
const share = (x: number) => { const p = clamp(x * 0.5 + 0.5); return p * p * (3 - 2 * p); };

function gather(n: number, lo: number, hi: number, lamp: LeafLamp): number {
  const clear = Math.max(0, share((hi - lamp.key) / lamp.soft) - share((lo - lamp.key) / lamp.soft));
  const key = Math.max(0, Math.cos(lamp.key - n)) * mix(1, clear + (1 - clear) * lamp.sheer * 0.45, lamp.shade);
  const sky = Math.max(0, Math.sin(Math.min(hi, n + Math.PI / 2) - n) - Math.sin(Math.max(lo, n - Math.PI / 2) - n)) / 2;
  const side = Math.max(0, Math.cos(0.5 - n)) * Math.max(0, share((hi - 0.5) / 0.3) - share((lo - 0.5) / 0.3));
  return 1.0 * key + lamp.sky * mix(1, sky, 0.4 + 0.6 * lamp.shade) + 0.17 * side;
}
/** Light on a page that lies open under the lamps: what everything else is measured against. */
const leafOpen = (lamp: LeafLamp) => gather(Math.PI / 2, 0, Math.PI, lamp);

/**
 * Fill `near` (light on the front of the leaf) and `far` (light on its back). `before` is the leaf already
 * turned, `after` the one still to come. Silhouettes are compared by cross products; only the two winners
 * are turned into angles.
 */
function leafLight(c: LeafCurve, before: LeafCurve | null, after: LeafCurve | null, lamp: LeafLamp) {
  const K = LEAF_ACROSS;
  for (let r = 0; r < LEAF_ROWS; r += 2) {
    const at = r * K;
    for (let k = 0; k < K; k++) {
      const x = c.x[at + k], z = c.z[at + k], a = c.a[at + k];
      const tx = Math.cos(a), tz = Math.sin(a);
      // The open slice above the leaf runs from n to o, the one below it from u to f.
      let nx = tx, nz = tz, ox = -tx, oz = -tz, fx = tx, fz = tz, ux = -tx, uz = -tz;
      for (let q = K - 1; q >= 0; q -= 2) {
        if (q >= k - 1 && q <= k + 1) continue;
        const dx = c.x[at + q] - x, dz = c.z[at + q] - z;
        if (tx * dz - tz * dx > 0) {
          if (q > k) { if (nx * dz - nz * dx > 0) { nx = dx; nz = dz; } }
          else if (ox * dz - oz * dx < 0) { ox = dx; oz = dz; }
        } else if (q > k) { if (fx * dz - fz * dx < 0) { fx = dx; fz = dz; } }
        else if (ux * dz - uz * dx > 0) { ux = dx; uz = dz; }
      }
      for (let q = K - 1; q > 0; q--) {
        if (before) {
          const dx = before.x[at + q] - x, dz = before.z[at + q] - z;
          if (dx * dx + dz * dz > 4e-4 && tx * dz - tz * dx > 0 && ox * dz - oz * dx < 0) { ox = dx; oz = dz; }
        }
        if (after) {
          const dx = after.x[at + q] - x, dz = after.z[at + q] - z;
          if (dx * dx + dz * dz > 4e-4 && tx * dz - tz * dx < 0 && ux * dz - uz * dx > 0) { ux = dx; uz = dz; }
        }
      }
      const turn = (dx: number, dz: number) => Math.atan2(tx * dz - tz * dx, tx * dx + tz * dz);
      const near = a + Math.max(0, turn(nx, nz)), far = a + Math.min(0, turn(fx, fz));
      const over = ox === -tx && oz === -tz ? a + Math.PI : a + turn(ox, oz), under = ux === -tx && uz === -tz ? a - Math.PI : a + turn(ux, uz);
      c.near[at + k] = gather(a + Math.PI / 2, near, Math.max(near, over), lamp);
      c.far[at + k] = gather(a - Math.PI / 2, Math.min(far, under), far, lamp);
    }
  }
  for (let r = 1; r < LEAF_ROWS; r += 2) for (let q = r * K; q < (r + 1) * K; q++) {
    c.near[q] = (c.near[q - K] + c.near[q + K]) / 2;
    c.far[q] = (c.far[q - K] + c.far[q + K]) / 2;
  }
}

/* =========================================================================== pieces/leaf/paint */

/** Attribute order of the leaf meshes. */
const leafSlots = ['corner', 'leaf', 'front', 'back', 'inks'] as const;

/*
 * corner: point across, point along, side (0 front, 1 back), part (0 sheet, 1 fore-edge, 2 tail, 3 head)
 * leaf:   row of its front in the table, row of its back, thickness, leaves in it
 * front, back: what is printed: kind, scale, centre
 * inks:   picture on the front, picture on the back (0 = before, 1 = after), seed
 * Kinds:  0 whole, 1 crop, 2 black only, 3 negative, 4 dots, 5 set on the page, 6 bare paper, 7 solid black
 */
const leafStand = `#version 300 es
precision highp float;
const float ACROSS = ${LEAF_ACROSS}.0;
const float ROWS = ${LEAF_ROWS}.0;
layout(location = 0) in vec4 corner;
layout(location = 1) in vec4 leaf;
layout(location = 2) in vec4 front;
layout(location = 3) in vec4 back;
layout(location = 4) in vec4 inks;
uniform highp sampler2D curves;
uniform mat4 view;
uniform highp sampler2D before; // the same table, one exposure earlier
uniform mat4 viewBefore;
uniform vec3 frame;             // width and height in pixels; 0 when there is no exposure before
out vec4 path;                  // way since then in pixels, over depth
uniform vec4 page;     // origin and direction of u on the stage: x0, dx, y0, dy
uniform vec4 along;    // direction of v: dx, dy; length of the spine; unused
uniform vec3 eye, toKey, toSide;
invariant gl_Position;
vec3 turn(vec3 d) { return vec3(page.y * d.x + along.x * d.y, page.w * d.x + along.y * d.y, d.z); }
/** The corner on the stage, its normal, and the light on the front and the back of the leaf. */
void stand(out vec3 place, out vec3 normal, out vec2 light) {
  float k = corner.x, j = corner.y, side = corner.z;
  ivec2 cell = ivec2(int(k * 2.0 + 0.5), int(mix(leaf.x, leaf.y, side) + j + 0.5));
  vec4 p = texelFetch(curves, cell, 0), e = texelFetch(curves, cell + ivec2(1, 0), 0);
  vec2 q = p.xy - vec2(-e.w, e.z) * leaf.z * side;
  place = turn(vec3(q.x, j / (ROWS - 1.0) * along.z, q.y)) + vec3(page.x, page.z, 0.0);
  // Along the spine the leaf may lean: the held corner is ahead of the others.
  vec3 tu = vec3(e.z, 0.0, e.w);
  vec3 n = normalize(cross(tu, vec3(p.z, along.z, p.w)));
  normal = turn(corner.w < 0.5 ? n * (1.0 - 2.0 * side) : corner.w < 1.5 ? tu : vec3(0.0, corner.w < 2.5 ? -1.0 : 1.0, 0.0));
  light = e.xy;
  gl_Position = view * vec4(place, 1.0);
}
/** Where the corner was one exposure ago, so that the shutter can close the gap. */
void trail() {
  float k = corner.x, j = corner.y, side = corner.z;
  ivec2 cell = ivec2(int(k * 2.0 + 0.5), int(mix(leaf.x, leaf.y, side) + j + 0.5));
  vec4 e = texelFetch(before, cell + ivec2(1, 0), 0), p = texelFetch(before, cell, 0);
  p.xy -= vec2(-e.w, e.z) * leaf.z * side;
  vec4 was = viewBefore * vec4(turn(vec3(p.x, j / (ROWS - 1.0) * along.z, p.y)) + vec3(page.x, page.z, 0.0), 1.0);
  path = vec4((gl_Position.xy / gl_Position.w - was.xy / max(was.w, 0.05)) * 0.5 * frame.xy * frame.z, 0.0, 0.0);
}
float sq(float x) { return x * x; }
/** A lamp seen in the surface: x to the 8th, 32nd. */
vec2 lobe(vec3 r, vec3 l) { float a = sq(sq(sq(max(dot(r, l), 0.0)))); return vec2(a, sq(sq(a))); }
`;

/** What the shutter collects: light times weight, and the way it came, the fast louder than the slow. */
const leafGather = `
layout(location = 0) out vec4 colour;
layout(location = 1) out vec4 way;
void expose(vec3 c, float weight, vec2 v) { float l = min(length(v), 90.0); colour = vec4(c * weight, weight); way = vec4(v / max(length(v), 1e-4) * l * l, l, 0.0); }
`;

/** Highlights roll over instead of clipping. */
const leafRoll = `
vec3 roll(vec3 c) { return c / (1.0 + max(c - 0.7, 0.0) * 0.75); }
`;

const leafVert = `${leafStand}
uniform float open, sheer, gloss, life;
uniform vec2 stage;    // width and height in page widths
out vec4 spot;         // place on the page, distance from the fore-edge, seed
out vec4 look;         // place on the picture; place in the window, -1..1
out vec4 past;         // the same for the other side: place on the picture, kind, which
out vec4 ink;          // kind, which, scale
out vec3 light;        // on this side, on the other side, seen in the gloss
vec2 upright(vec2 q) {
  vec2 at = vec2(page.x + page.y * q.x + along.x * q.y * along.z, page.z + page.w * q.x + along.y * q.y * along.z);
  return vec2(at.x / stage.x, 1.0 - at.y / stage.y);
}
const vec2 FRAME = vec2(0.46, 0.62);
vec2 middle(vec4 what) { return vec2(0.1 + 0.34 * step(0.5, fract(what.z * 7.0)), 0.12) + FRAME * 0.5; }
vec2 onPicture(vec2 uv, vec4 what) {
  if (what.x > 4.5 && what.x < 5.5) return (uv - middle(what)) * 1.6 / what.y + what.zw;
  return (uv - what.zw) / what.y + what.zw;
}
void main() {
  vec3 place, n;
  vec2 lit;
  stand(place, n, lit);
  trail();
  float side = corner.z;
  vec2 q = vec2(corner.x / (ACROSS - 1.0), corner.y / (ROWS - 1.0));
  // The back reads the right way round once it has landed on the other side.
  vec2 a = upright(q), b = upright(vec2(1.0 - q.x, q.y));
  vec2 mine = side < 0.5 ? a : b, theirs = side < 0.5 ? b : a;
  vec4 what = side < 0.5 ? front : back, other = side < 0.5 ? back : front;
  spot = vec4(mine, 1.0 - q.x, inks.z);
  look = vec4(onPicture(mine, what), (mine - middle(what)) / (FRAME * 0.5));
  past = vec4(onPicture(theirs, other), other.x, side < 0.5 ? inks.y : inks.x);
  ink = vec4(what.x, side < 0.5 ? inks.x : inks.y, what.y, 0.0);
  // The lamp hangs over the head of the book: towards the reader the page falls off a little.
  vec2 l = (side < 0.5 ? lit : lit.yx) / open;
  // White paper lights white paper: between two pages it never gets as dark as the lamp alone would leave it.
  l.x = l.x < 1.0 ? l.x / (0.32 + 0.68 * l.x) : 1.0 + 0.8 * (l.x - 1.0);
  l *= mix(1.0, 0.76 + 0.38 * q.y - 0.1 * q.x, life);
  vec3 v = normalize(eye - place), r = reflect(-v, n);
  float glance = 0.035 + 0.55 * sq(sq(1.0 - clamp(dot(n, v), 0.0, 1.0)));
  light = vec3(l.x, l.y * sheer, gloss * glance * clamp(l.x * 1.4, 0.0, 1.0) * (dot(lobe(r, toKey), vec2(0.8, 4.4)) + lobe(r, toSide).y * 1.7));
}`;

/**
 * The face of a leaf. Some machines run every branch for every pixel, so there are none: each kind of printing
 * says where to look on the picture, one look is taken, and the inks are chosen after. With `through` the light
 * from behind comes in as well, which costs a second look.
 */
const leafFrag = (through: boolean) => `#version 300 es
precision highp float;
in vec4 spot;
in vec4 look;
in vec4 past;
in vec4 ink;
in vec3 light;
in vec4 path;
uniform highp sampler2DArray plates; // the two pictures, one behind the other
uniform vec3 edge, paper;
uniform float life, exposure, cells, heavy;
uniform vec2 stage;
${leafGather}
// sRGB to linear without a power: off by less than the eye can tell, and this runs for every pixel of every sub-frame.
vec3 toLight(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
float grey(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float is(float kind, float k) { return step(k - 0.5, kind) * step(kind, k + 0.5); }
${leafRoll}
void main() {
  float kind = ink.x;
  float dots = is(kind, 4.0), inset = is(kind, 5.0);
  vec2 px = fwidth(look.xy) * vec2(textureSize(plates, 0).xy);
  float lod = log2(max(max(px.x, px.y), 1e-3)) - 0.45;
  vec3 seen = textureLod(plates, vec3(look.xy, ink.y), max(lod, 1.6 * dots)).rgb;
  float tone = grey(seen);
  // Dots: one screen, 45 degrees, big enough to read.
  vec2 s = spot.xy * stage * cells;
  s = vec2(s.x + s.y, s.y - s.x) * 0.7071;
  float w = 0.7 * (fwidth(s.x) + fwidth(s.y)) + 0.02;
  float white = clamp((length(fract(s) - 0.5) - sqrt(clamp(1.0 - tone, 0.0, 1.0)) * 0.76) / w + 0.5, 0.0, 1.0);
  // Dots too small for the pixels there are run together into the tone they stand for.
  float fine = smoothstep(0.16, 0.42, max(fwidth(s.x), fwidth(s.y)));
  float push = smoothstep(0.06, 0.94, mix(tone, 1.0 - tone, is(kind, 3.0)));
  white = mix(white, push * push, step(kind, 3.5));
  white = mix(white, 1.0 - step(6.5, kind), step(4.5, kind));
  vec2 cut = clamp((1.0 - abs(look.zw)) / fwidth(look.zw) + 0.5, 0.0, 1.0);
  vec3 mine = mix(mix(vec3(0.0036), paper, white), toLight(seen), max(step(kind, 1.5), inset * cut.x * cut.y));
  // The spray creeps a hair's breadth onto every page but the two that matter.
  float creep = 0.0125 + 0.002 * sin(spot.y * 5.0 + spot.w * 90.0), fw = fwidth(spot.z);
  mine = mix(mine, paper * dot(toLight(seen), vec3(0.2126, 0.7152, 0.0722)), fine * dots);
  float red = clamp((creep - spot.z) / fw + 0.5, 0.0, 1.0) * 0.95 * step(0.5, kind);
  mine = mix(mine, edge, red);
  vec3 c = mine * light.x;
${through ? `  // What comes through has crossed both inks.
  vec3 behind = textureLod(plates, vec3(past.xy, past.w), max(lod, 0.0)).rgb;
  behind = toLight(mix(behind, vec3(mix(grey(behind), 1.0 - grey(behind), is(past.z, 3.0))), step(1.5, past.z) * step(past.z, 4.5)));
  behind = mix(behind, mix(paper, vec3(0.0036), step(6.5, past.z)), step(4.5, past.z));
  vec3 both = mine * behind;
  c += (sqrt(both) * 0.35 + both * 0.75) * light.y;
` : ''}  c += light.z;
  c = mix(mine, c * exposure, life);
  expose(mix(c, roll(c), life), 1.0 + heavy * red * life, path.xy);
}`;

/** Only depth: every pixel is then shaded once, however many leaves are in the air. */
const leafDepthFrag = `#version 300 es
precision highp float;
out vec4 colour;
void main() { colour = vec4(0.0); }`;

const leafRimVert = `${leafStand}
out vec3 normal;
out vec3 toEye;
out vec4 layer;        // through the thickness, leaves in it, part, seed
void main() {
  vec3 place;
  vec2 lit;
  stand(place, normal, lit);
  trail();
  // A single leaf is thinner than a pixel from here. It is drawn just wide enough not to break up into dots.
  if (leaf.w < 1.5 && corner.w < 2.5) {
    vec4 e = texelFetch(curves, ivec2(int(corner.x * 2.0 + 0.5) + 1, int(leaf.x + corner.y + 0.5)), 0);
    vec3 t = turn(vec3(-e.w, 0.0, e.z)) * leaf.z;
    vec4 top = view * vec4(place + t * corner.z, 1.0), foot = top - view * vec4(t, 0.0);
    vec2 d = (top.xy / top.w - foot.xy / foot.w) * 0.5 * frame.xy;
    float wide = length(d), more = max(0.0, 1.3 * smoothstep(0.02, 0.3, wide) - wide);
    gl_Position.xy += d / max(wide, 1e-4) * more * (0.5 - corner.z) * 2.0 / frame.xy * gl_Position.w;
  }
  toEye = eye - place;
  layer = vec4(corner.z, leaf.w, corner.w, inks.z);
}`;

/** The cut edge: sprayed on the fore-edge, bare paper at head and tail. */
const leafRimFrag = `#version 300 es
precision highp float;
in vec3 normal;
in vec3 toEye;
in vec4 layer;
in vec4 path;
uniform vec3 toKey, toSide, edge, paper;
uniform float gloss, exposure, heavy;
${leafGather}
${leafRoll}
float grain(float x) {
  x += layer.w * 50.0;
  float i = floor(x), f = x - i;
  vec2 h = fract(sin(vec2(i, i + 1.0) * 12.9898) * 43758.5453);
  return mix(h.x, h.y, f * f * (3.0 - 2.0 * f));
}
void main() {
  vec3 n = normalize(normal), r = reflect(-normalize(toEye), n);
  float lines = layer.y, at = layer.x * lines, block = step(1.5, lines);
  // Single leaves while they are wide enough to be seen; from further off a block shows only its streaks.
  float see = 1.0 - smoothstep(0.35, 0.9, fwidth(at));
  float gap = mix(smoothstep(0.0, 0.3, 1.0 - layer.x), smoothstep(0.0, 0.25, fract(at)), block);
  float streak = block * (grain(at * 0.9) * 0.4 + grain(at * 0.37 + 40.0) * 0.7 + grain(at * 0.11 + 90.0) * 0.6 - 0.85);
  float cut = mix(0.86, mix(0.55, 1.0, gap), see) * (1.0 + streak * 0.42);
  float e = 0.4 + 1.15 * max(dot(n, toSide), 0.0) + 0.75 * max(dot(n, toKey), 0.0);
  vec3 c = (layer.z < 1.5 ? edge : paper * 0.8) * cut * e * exposure;
  c += gloss * 0.05 * pow(max(dot(r, toSide), 0.0), 8.0) * cut;
  expose(roll(c), 1.0 + heavy * (1.0 - step(1.5, layer.z)), path.xy);
}`;

const leafDeskVert = `#version 300 es
precision highp float;
out vec2 at;
void main() {
  at = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
  gl_Position = vec4(at, 0.99999, 1.0);
}`;

const leafDeskFrag = `#version 300 es
precision highp float;
in vec2 at;
uniform vec3 eye, right, up, ahead, toKey, desk;
uniform vec2 lens;
uniform vec4 page, along;
uniform float level, exposure, shade, bulk;
${leafGather}
float box(vec2 p, vec2 lo, vec2 hi, float r) {
  vec2 d = abs(p - (lo + hi) * 0.5) - (hi - lo) * 0.5;
  return 1.0 - smoothstep(-r, r, length(max(d, 0.0)) + min(max(d.x, d.y), 0.0));
}
void main() {
  vec3 ray = ahead + right * at.x * lens.x + up * at.y * lens.y;
  float k = (level - eye.z) / min(ray.z, -1e-3);
  vec3 p = eye + ray * k;
  vec2 q = vec2(dot(p.xy - page.xz, page.yw), dot(p.xy - page.xz, along.xy));
  // One pool of light, a little behind the spine; the corners of the desk fall away into the dark.
  vec2 far = q - vec2(-0.15, along.z * 0.85);
  float pool = 1.0 / (1.0 + dot(far, far));
  vec2 off = -vec2(dot(toKey.xy, page.yw), dot(toKey.xy, along.xy)) / toKey.z * bulk;
  vec2 lo = vec2(-1.0, 0.0), hi = vec2(1.0, along.z);
  float dark = max(box(q - off, lo, hi, bulk * 0.5), max(box(q, lo, hi, 0.05), 0.55 * box(q, lo, hi, 0.22)));
  vec3 v = -normalize(ray);
  float sheen = pow(max(dot(reflect(-v, vec3(0.0, 0.0, 1.0)), toKey), 0.0), 9.0) * 0.05;
  expose((desk * 1.35 * pool * sqrt(pool) + sheen * pool) * exposure * (1.0 - 0.92 * shade * dark), 1.0, vec2(0.0));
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

/* ================================================================================= pieces/leaf */

/**
 * Leaf: the picture is the open page of a thick book. A thumb bows the block, the leaves slip off it one by
 * one, and what is printed on them runs like a flip-book from one picture to the next. On the way back one
 * heavy leaf is turned, with the lamp behind it.
 */
const params = {
  from: media('', '前'),
  to: media('', '後'),
  wait: num(0.9, '開始前停留', { min: 0, max: 4, unit: '秒' }),
  leaves: num(40, '張數', { min: 8, max: 64, step: 1, hint: '翻過去的張數；時間不變，張數越多翻得越密' }),
  binding: pick('left', '裝訂邊', { left: '左', right: '右', top: '上' }),
  style: pick('magazine', '內頁', { magazine: '雜誌', dots: '網點', zoom: '連續變焦', blank: '空白' }, { hint: '中間那些頁印什麼，全部取自前後兩張圖' }),
  stiffness: num(0.45, '挺度', { min: 0, max: 1, hint: '低：薄軟，翻起來會甩；高：像卡紙，整張一起走' }),
  sheer: num(0.5, '透光', { min: 0, max: 1, hint: '光穿過單張紙的程度' }),
  gloss: num(0.5, '光澤', { min: 0, max: 1, hint: '0 = 模造紙，1 = 銅版紙' }),
  edge: color('#f0240a', '書口顏色'),
  desk: color('#121212', '桌面顏色'),
  light: num(-38, '主燈方向', { min: -60, max: 60, step: 1, unit: '°', hint: '負值從書脊那側來，影子往書口掃' }),
  shadow: num(0.85, '陰影', { min: 0, max: 1 }),
  camera: num(1, '鏡頭後退', { min: 0, max: 1.5, hint: '0 = 一直正對頁面，看不到書口和桌面' }),
  shutter: num(20, '快門角度', { min: 0, max: 360, step: 5, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};
type LeafOptions = Values<typeof params>;

function score(o: { wait: number }): Score {
  const w = o.wait, slip = w + 0.34, last = w + 1.8, drop = w + 1.9, land = w + 2.28;
  const hold = land + 2.12, end = hold + 1.85;
  return {
    tracks: {
      press: { label: '拇指下壓', count: 1, keys: [{ t: w, v: 0, e: [0.3, 0, 0.2, 1] }, { t: w + 0.44, v: 1, e: 'linear' }, { t: drop - 0.1, v: 1, e: [0.45, 0, 0.6, 1] }, { t: drop + 0.2, v: 0 }] },
      riffle: { label: '放頁', count: 1, keys: [{ t: slip, v: 0, e: [0.62, 0.02, 0.4, 1] }, { t: last, v: 1 }] },
      turn: { label: '翻回一張', count: 1, keys: [{ t: hold + 0.05, v: 0, e: [0.5, 0, 0.38, 1] }, { t: end - 0.22, v: 1 }] },
      camera: { label: '鏡頭後退', count: 1, keys: [
        { t: w, v: 0, e: [0.55, 0, 0.2, 1] }, { t: w + 0.85, v: 1, e: 'linear' }, { t: drop - 0.08, v: 1, e: [0.55, 0, 0.2, 1] }, { t: land + 0.42, v: 0, e: 'linear' },
        { t: hold, v: 0, e: [0.5, 0, 0.2, 1] }, { t: hold + 0.7, v: 1, e: 'linear' }, { t: hold + 0.92, v: 1, e: [0.6, 0, 0.12, 1] }, { t: end, v: 0 },
      ] },
      orbit: { label: '鏡頭側移', count: 1, keys: [{ t: w, v: -1, e: 'linear' }, { t: land, v: 1, e: 'linear' }, { t: hold, v: -1, e: 'linear' }, { t: end, v: 1 }] },
    },
    marks: [{ t: slip, label: '第一張滑開' }, { t: last, label: '最後一張' }, { t: land, label: '落頁' }, { t: hold + 0.05, label: '掀起' }],
    hold,
    end,
  };
}

/** Kinds of printing; the shader knows them by number. */
const LEAF_INK = { whole: 0, crop: 1, black: 2, negative: 3, dots: 4, inset: 5, bare: 6, solid: 7 } as const;
type LeafPrint = [kind: number, scale: number, x: number, y: number];

function mount(host: Host<LeafOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = new LeafFilm(g);
  const paper = g.program(leafVert, leafFrag(false));
  const thin = g.program(leafVert, leafFrag(true));
  const veil = g.program(leafVert, leafDepthFrag);
  const rim = g.program(leafRimVert, leafRimFrag);
  const desk = g.program(leafDeskVert, leafDeskFrag);
  const copy = g.program(leafDeskVert, `#version 300 es
precision highp float; in vec2 at; uniform highp sampler2DArray plates; uniform float which; out vec4 colour;
void main() { colour = vec4(textureLod(plates, vec3(at.x * 0.5 + 0.5, 0.5 - at.y * 0.5, which), 0.0).rgb, 1.0); }`);

  /* Both pictures in one texture, so that a leaf can carry either without the shader looking at both. */
  const pictures: Tex = { tex: gl.createTexture()!, width: 0, height: 0 };
  let shownPictures = '';
  function develop() {
    const both = [host.plate('from'), host.plate('to')];
    const [{ width, height }] = both.map((p) => p.canvas);
    const sign = `${width}x${height} ${both.map((p) => p.version)}`;
    if (sign === shownPictures) return;
    shownPictures = sign;
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, pictures.tex);
    if (pictures.width !== width || pictures.height !== height) {
      Object.assign(pictures, { width, height });
      gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, width, height, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, gl.CLAMP_TO_EDGE);
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    both.forEach((p, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, width, height, 1, gl.RGBA, gl.UNSIGNED_BYTE, p.canvas));
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
  }

  let count = 0;                 // leaves that turn; one more, number `count`, carries the second picture
  let sheets: LeafCurve[] = [];  // the leaves, the two blocks they lie on, and the heavy one
  let table: Tex = { tex: gl.createTexture()!, width: LEAF_ACROSS * 2, height: 1 };
  let before = gl.createTexture()!; // the table of the exposure before
  let numbers = new Float32Array(0);
  let lists: { mesh: Mesh; room: Float32Array; used: number }[] = []; // fronts and backs in full light, fronts and backs with light behind them, rims
  let prints: { front: LeafPrint; back: LeafPrint; inks: [number, number, number, number] }[] = [];
  let printKey = '';
  let sim: Sim<LeafState> | null = null;
  let simKey = '';
  const steps = new Map<number, LeafState>(); // the last few steps of the simulation, for the moments between them
  const HEAVY = 3;               // place after the leaves: right block, foot of the left block, heavy leaf, top of the left block
  const EXTRA = HEAVY + 1;

  /* ---- the stage, measured in page widths ---- */
  const size = () => {
    const { width: w, height: h, opts: { binding } } = host;
    const u = binding === 'top' ? h : w;
    return { W: w / u, H: h / u, spine: (binding === 'top' ? w : h) / u };
  };
  const basis = () => {
    const { H, spine } = size();
    const b = host.opts.binding;
    return b === 'left' ? { page: [0, 1, 0, 0], along: [0, 1, spine, 0] } : b === 'right' ? { page: [1, -1, 0, 0], along: [0, 1, spine, 0] } : { page: [0, 0, H, -1], along: [1, 0, spine, 0] };
  };
  const alongBook = (x: number, y: number): [number, number] => {
    const b = host.opts.binding;
    return b === 'top' ? [y, x] : [b === 'left' ? x : 1 - x, 1 - y];
  };

  /* ---- meshes: the front of a sheet, its back, and the rim that closes it ---- */
  function build(n: number) {
    lists.forEach((l) => l.mesh.dispose());
    const K = LEAF_ACROSS, J = LEAF_ROWS;
    const many = n + 1 + EXTRA;
    const make = (draw: (sheet: (side: number, ks: number[], js: number[]) => void, strip: (spots: [number, number][], part: number) => void) => void) => {
      const corner: number[] = [], index: number[] = [];
      draw((side, ks, js) => {
        const first = corner.length / 4, w = ks.length;
        for (const j of js) for (const k of ks) corner.push(k, j, side, 0);
        for (let j = 0; j < js.length - 1; j++) for (let k = 0; k < w - 1; k++) {
          const a = first + j * w + k, b = a + 1, c = a + w, d = c + 1;
          if (side) index.push(a, c, b, b, c, d);
          else index.push(a, b, c, b, d, c);
        }
      }, (spots, part) => {
        const first = corner.length / 4;
        for (const [k, j] of spots) corner.push(k, j, 0, part, k, j, 1, part);
        for (let i = 0; i < spots.length - 1; i++) { const a = first + i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      });
      const mesh = g.mesh({
        corner: { size: 4, data: new Float32Array(corner) },
        ...Object.fromEntries(leafSlots.slice(1).map((s) => [s, { size: 4, data: new Float32Array(many * 4), instanced: true }])),
      }, leafSlots, new Uint16Array(index));
      return { mesh, room: new Float32Array(many * 4), used: 0 };
    };
    const ks = Array.from({ length: K }, (_, k) => k), js = Array.from({ length: J }, (_, j) => j);
    lists = [0, 1, 0, 1].map((side) => make((sheet) => sheet(side, ks, js)));
    lists.push(make((_, strip) => {
      strip(js.map((j) => [K - 1, j]), 1);
      strip(ks.map((k) => [k, 0]), 2);
      strip(ks.map((k) => [k, J - 1]), 3);
    }));
    sheets = Array.from({ length: many }, leafCurve);
    table = { ...table, height: many * LEAF_ROWS };
    numbers = new Float32Array(table.width * table.height * 4);
    for (const t of [table.tex, before]) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, table.width, table.height, 0, gl.RGBA, gl.FLOAT, null);
      for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    }
  }

  /** What is printed on every leaf. The crops move in on the first picture and out of the second, so the riffle has a direction of its own. */
  function compose() {
    const { style, seed } = host.opts;
    const n = count;
    const K = LEAF_INK;
    const eye = [0, 1].map((p) => [0.3 + 0.4 * hash(seed, p, 1), 0.3 + 0.4 * hash(seed, p, 2)]);
    const issue = [K.crop, K.crop, K.inset, K.crop, K.dots, K.crop, K.black, K.negative, K.crop, K.inset, K.solid, K.crop, K.dots];
    prints = Array.from({ length: n + 1 + EXTRA }, (_, i) => {
      const q = clamp(i / n);
      const second = i > n / 2 ? 1 : 0;
      const near = second ? (1 - q) * 2 : q * 2;            // 0 at either picture, 1 half way
      const scale = Math.exp(near * 1.15);
      const [x, y] = eye[second];
      const crop = (kind: number, more = 1): LeafPrint => [kind, scale * more, x, y];
      let front: LeafPrint = crop(K.crop), back: LeafPrint = [K.bare, 1, 0.5, 0.5];
      const step = second ? n - i : i;
      if (style === 'magazine') {
        const kind = step < 3 ? K.crop : issue[(step + (second ? 5 : 0) + seed) % issue.length];
        front = crop(kind, kind === K.dots ? 1.5 : kind === K.inset ? 0.8 : 1);
        back = i % 3 === 0 ? crop(K.inset, 1.2) : i % 7 === 4 ? crop(K.black, 1.6) : back;
      } else if (style === 'dots') {
        front = crop(K.dots, 1);
        back = i % 2 ? back : crop(K.dots, 2);
      } else if (style === 'blank') front = [K.bare, 1, 0.5, 0.5];
      // The two pictures themselves, untouched; everything that is not a turning leaf is bare paper.
      if (i === 0 || i === n || i === n + HEAVY) front = [K.whole, 1, 0.5, 0.5];
      else if (i > n) front = [K.bare, 1, 0.5, 0.5];
      if (i > n) back = [K.bare, 1, 0.5, 0.5];
      const which = i === n + HEAVY ? 0 : i >= n ? 1 : second;
      return { front, back, inks: [which, which, hash(i, seed), 0] };
    });
  }

  function wake() {
    const o = host.opts, s = host.score;
    const key = JSON.stringify([o.leaves, o.stiffness, o.binding, host.width, host.height, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    steps.clear();
    const cue = (t: number) => ({ riffle: at(s, 'riffle', t), press: at(s, 'press', t), camera: at(s, 'camera', Math.min(t, s.hold)) });
    sim = new Sim<LeafState>({ dt: LEAF_DT, every: 40, ...leafWorld({ count, stiff: o.stiffness, cue, along: alongBook }) }, host.input);
  }

  /* ---- one moment of the book ---- */
  interface Pose { out: number; way: number; frame: number; shake: number; life: number; shown: number[]; fast: number; still: boolean; whole: string }
  const still = (key: string): Pose => ({ out: 0, way: 0, frame: 0, shake: 0, life: 0, shown: [], fast: 0, still: true, whole: key });

  const heights = () => {
    const h = 0.0022 * (40 / count) ** 0.55;               // one leaf
    const under = 0.12, left = 0.1;                         // blocks that stay where they are
    const floor = -(h * (count + 1) + under);
    return { h, under, left, floor, heavy: 0.0075 };
  };

  function lay(i: number, a: number, b: number, bow: number, right: number, left: number, spine: number, steep: number, spread: (v: number) => [number, number]) {
    const curl = mix(1.6, 0.9, host.opts.stiffness);
    const c = sheets[i];
    // Lying leaves are most of the book, and the same from head to tail.
    c.flat = !bow && ((a <= 0 && b <= 0) || (a >= Math.PI && b >= Math.PI));
    for (let r = 0; r < (c.flat ? 1 : LEAF_ROWS); r++) {
      const [da, db] = spread(r / (LEAF_ROWS - 1));
      const root = clamp(a + da, 0, Math.PI);
      const over = (1 - Math.cos(root)) / 2;
      leafShape(sheets[i], r, root, b + db, bow, mix(right, spine, over), curl, (left - spine) * over, steep * over);
    }
    if (c.flat) for (const q of [c.x, c.z, c.a]) for (let r = 1; r < LEAF_ROWS; r++) q.copyWithin(r * LEAF_ACROSS, 0, LEAF_ACROSS);
  }

  /** The book at any time: an exposure is shorter than a step, and a leaf must not jump in the middle of it. */
  function between(clock: number): LeafState {
    const k = Math.floor(clock / LEAF_DT + 1e-6), f = clamp(clock / LEAF_DT - k);
    const step = (i: number) => {
      let s = steps.get(i);
      if (!s) {
        s = { ...sim!.at((i + 0.01) * LEAF_DT) };
        for (const q of ['root', 'tip', 'vRoot', 'vTip'] as const) s[q] = s[q].slice();
        if (steps.size > 24) steps.clear();
        steps.set(i, s);
      }
      return s;
    };
    const a = step(k), b = step(k + 1), c = { ...b, slap: a.slap, since: a.since + f * LEAF_DT };
    for (const q of ['u', 'vu', 'press', 'vPress', 'out', 'vOut', 'grip'] as const) c[q] = mix(a[q], b[q], f);
    for (const q of ['root', 'tip', 'vRoot', 'vTip'] as const) c[q] = a[q].map((v, i) => mix(v, b[q][i], f));
    return c;
  }

  /** `bare`: only how the book stands, without laying out its leaves. */
  function riffle(t: number, clock: number, bare = false): Pose {
    const s = between(clock);
    const n = count;
    let quiet = s.out < 1e-4 && s.press < 1e-3;
    if (quiet) for (let i = 0; i <= n; i++) if (Math.sin(s.root[i]) > 1e-3 || Math.abs(Math.sin(s.tip[i])) > 1e-3) quiet = false;
    if (quiet && (s.u < 0.01 || s.u > n - 0.01)) return still(s.u < 0.01 ? 'from' : 'to');
    const { h, left, floor } = heights();
    const frame = -h * n * smooth(0, 1, s.u / n), spine = frame - 0.0008;
    const steep = leafSteep(s);
    if (!bare) blocks(spine, steep);
    for (let i = 0; !bare && i <= n; i++) {
      const a = clamp(s.root[i], 0, Math.PI), b = s.tip[i];
      // The thumb lets go of a corner, not all at once: the page straightens over the time of one leaf.
      const held = (1 - smooth(0.1, 1.1, s.u - i)) * (1 - smooth(0.9, 1.5, a));
      lay(i, a, b, leafBow(s, i, n, a), -h * i, floor + left + h * i, spine, steep, (v) => {
        const off = (v - s.grip) ** 2 * 1.3;
        if (a <= 0 && b <= 0) return [0, 0];
        if (a >= Math.PI && b >= Math.PI) return [0, 0];
        return [-s.vRoot[i] * 0.009 * off * (1 - held), -s.vTip[i] * mix(0.014, 0.004, held) * off - b * 0.42 * off * held];
      });
    }
    const shown: number[] = [];
    const free = (i: number) => i <= 0 || i > n || Math.abs(s.root[i] - s.root[i - 1]) + Math.abs(s.tip[i] - s.tip[i - 1]) > 0.07;
    for (let i = 0; i <= n; i++) if (free(i) || free(i + 1)) shown.push(i);
    if (s.tip[n] > 0.004 || s.press > 0.01) shown.push(n + 1);
    const out = s.out * host.opts.camera;
    const fast = shown.reduce((v, i) => Math.max(v, i <= n ? Math.abs(s.vTip[i]) : 0), 0) + Math.abs(s.vOut) * 0.6 + Math.abs(s.vPress) * 0.25;
    const shake = s.slap * Math.exp(-s.since * 16) * Math.sin(s.since * 42) * smooth(0, 0.3, s.out);
    return { out, way: at(host.score, 'orbit', Math.min(t, host.score.hold)), frame, shake, life: smooth(0, 0.6, Math.max(s.out, s.press * 0.7)), shown, fast, still: false, whole: '' };
  }

  function turnBack(t: number): Pose {
    const sc = host.score, n = count;
    const camera = at(sc, 'camera', t);
    const p = at(sc, 'turn', t);
    if (camera < 1e-4 && (p <= 0 || at(sc, 'turn', t - 0.2) >= 1)) return still(p <= 0 ? 'to' : 'from');
    const { h, left, floor, heavy } = heights();
    const flat = () => [0, 0] as [number, number];
    const spine = -h * n - 0.002;
    blocks(spine, 0);
    for (let i = 0; i < n; i++) lay(i, Math.PI, Math.PI, 0, 0, floor + left + h * i, spine, 0, flat);
    lay(n, 0, 0, 0, -h * n, 0, 0, 0, flat);
    // The fingers lift the free edge first; coming down, the air holds it back.
    const angle = (d: number) => Math.PI * (1 - at(sc, 'turn', t + d));
    const loose = mix(1.4, 0.6, host.opts.stiffness);
    const a = angle(0), b = angle(mix(0.12, -0.13, smooth(0.15, 0.7, p)) * loose);
    lay(n + HEAVY, a, b, 0, -h * n + heavy, floor + left + h * n, spine, 0, (v) => {
      const later = angle(-0.05 * v) - angle(0);
      return [later * 0.5, later];
    });
    return { out: camera * host.opts.camera, way: at(sc, 'orbit', t), frame: mix(-h * n, -h * n + heavy, smooth(0.2, 0.9, p)), shake: 0, life: smooth(0, 0.6, Math.max(camera, Math.sin(a))), shown: [n - 1, n + HEAVY, n], fast: Math.abs(angle(0.01) - angle(-0.01)) * 50 + Math.abs(at(sc, 'camera', t + 0.01) - at(sc, 'camera', t - 0.01)) * 40, still: false, whole: '' };
  }

  function blocks(spine: number, steep: number) {
    const { h, left, floor } = heights();
    const flat = () => [0, 0] as [number, number];
    lay(count + 1, 0, 0, 0, -h * (count + 1), 0, 0, 0, flat);
    lay(count + 2, Math.PI, Math.PI, 0, 0, floor, floor, 0, flat);
    lay(count + EXTRA, Math.PI, Math.PI, 0, 0, floor + left, spine, steep, flat);
  }

  /* ---- camera ---- */
  function shoot(pose: Pose, back: boolean) {
    const { W, H, spine } = size();
    const { page, along } = basis();
    const far = 2.3 * Math.max(W, H * 0.9);
    const lens = [W / 2 / far, H / 2 / far];
    const k = pose.out;
    const world = (u: number, v: number, z: number) => [page[0] + page[1] * u + along[0] * v, page[2] + page[3] * u + along[1] * v, z];
    const vec = (u: number, v: number, z: number) => [page[1] * u + along[0] * v, page[3] * u + along[1] * v, z];
    // Out to the side of the fore-edge and down towards the tail, looking a little past the spine.
    const yaw = k * (back ? 0.8 + 0.06 * pose.way : 0.52 + 0.06 * pose.way), pitch = k * (back ? 0.36 : 0.42 - 0.03 * pose.way);
    const target = world(0.5 - k * (back ? 0.4 : 0.02), spine * (0.5 - k * 0.02), pose.frame + k * (back ? 0.3 : 0.1));
    const d = far * (1 + k * (back ? 0.62 : 0.34)) * (1 + pose.shake * 0.012);
    const dir = vec(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    const eye = target.map((v, i) => v + dir[i] * d);
    const ahead = dir.map((v) => -v);
    const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const unit = (a: number[]) => { const l = Math.hypot(...a); return a.map((v) => v / l); };
    const right = unit(cross(ahead, [0, 1, 0]));
    const up = cross(right, ahead);
    const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const n = 0.1, f = 12;
    const rows = [right.map((v) => v / lens[0]), up.map((v) => v / lens[1]), ahead];
    const view = new Float32Array(16);
    for (let c = 0; c < 3; c++) { view[c * 4] = rows[0][c]; view[c * 4 + 1] = rows[1][c]; view[c * 4 + 2] = ahead[c] * ((f + n) / (f - n)); view[c * 4 + 3] = ahead[c]; }
    view[12] = -dot(rows[0], eye);
    view[13] = -dot(rows[1], eye);
    view[14] = -dot(ahead, eye) * ((f + n) / (f - n)) - (2 * f * n) / (f - n);
    view[15] = -dot(ahead, eye);
    return { view, eye, right, up, ahead, lens, vec, unit, page, along, W, H };
  }

  /** The leaves as they stand now, for the vertex shader. What was there before is kept as the place they came from. */
  function write() {
    const last = table.tex;
    table = { ...table, tex: before };
    before = last;
    const across = LEAF_ACROSS * 2 * 4;
    for (let i = 0; i < count + 1 + EXTRA; i++) {
      const c = sheets[i];
      const alike = c.flat && !c.lit;
      for (let r = 0; r < (alike ? 1 : LEAF_ROWS); r++) for (let k = 0; k < LEAF_ACROSS; k++) {
        const p = (i * LEAF_ROWS + r) * across + k * 8, q = r * LEAF_ACROSS + k;
        const lo = r ? q - LEAF_ACROSS : q, hi = r < LEAF_ROWS - 1 ? q + LEAF_ACROSS : q, per = (LEAF_ROWS - 1) / (hi === lo ? 1 : (hi - lo) / LEAF_ACROSS);
        numbers[p] = c.x[q]; numbers[p + 1] = c.z[q]; numbers[p + 2] = (c.x[hi] - c.x[lo]) * per; numbers[p + 3] = (c.z[hi] - c.z[lo]) * per;
        numbers[p + 4] = c.near[q]; numbers[p + 5] = c.far[q]; numbers[p + 6] = Math.cos(c.a[q]); numbers[p + 7] = Math.sin(c.a[q]);
      }
      if (alike) for (let r = 1; r < LEAF_ROWS; r++) numbers.copyWithin((i * LEAF_ROWS + r) * across, i * LEAF_ROWS * across, (i * LEAF_ROWS + 1) * across);
    }
    gl.bindTexture(gl.TEXTURE_2D, table.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, table.width, table.height, gl.RGBA, gl.FLOAT, numbers);
  }

  /** Put numbers in the table and in the lists of what to draw. `kept`: the light of the exposure before will do. */
  function pack(pose: Pose, lamp: LeafLamp, back: boolean, kept: boolean) {
    const n = count;
    const { h, under, left, heavy } = heights();
    const line = back ? [...Array(n).keys(), n + HEAVY, n, n + 1] : [...Array(n + 2).keys()];
    const seen = new Set(pose.shown);
    line.forEach((i, q) => {
      if (kept && seen.has(i) && sheets[i].lit) return;
      sheets[i].lit = seen.has(i);
      if (seen.has(i)) leafLight(sheets[i], q ? sheets[line[q - 1]] : sheets[n + EXTRA], q < line.length - 1 ? sheets[line[q + 1]] : null, lamp);
      else { sheets[i].near.fill(0.25); sheets[i].far.fill(0.25); }
    });
    const shaded = !back && sheets[0].a[LEAF_ACROSS - 1] < 3, base = sheets[n + EXTRA];
    if (!shaded) { base.near.fill(0.3); base.far.fill(0.3); }
    const again = !(kept && base.lit);
    base.lit = shaded;
    if (shaded && again) leafLight(sheets[n + EXTRA], null, sheets[0], lamp);
    write();
    /** A leaf by itself, or a run of leaves that lie close enough to be drawn as one block. */
    interface Piece { first: number; last: number; thick: number; lines: number }
    const list = (l: (typeof lists)[number], pieces: Piece[]) => {
      const fill = (name: string, of: (p: Piece) => number[]) => { pieces.forEach((p, q) => l.room.set(of(p), q * 4)); l.mesh.update(name, l.room.subarray(0, pieces.length * 4)); };
      fill('leaf', (p) => [p.first * LEAF_ROWS, p.last * LEAF_ROWS, p.thick, p.lines]);
      fill('front', (p) => prints[p.first].front);
      fill('back', (p) => prints[p.last].back);
      fill('inks', (p) => prints[p.first].inks);
      l.used = pieces.length;
    };
    const one = (i: number): Piece => (i === n + 2 ? { first: i, last: n + EXTRA, thick: 0, lines: Math.round(left / h) } : { first: i, last: i, thick: i === n + 1 ? under : i === n + HEAVY ? heavy : h, lines: i === n + 1 ? Math.round(under / h) : 1 });
    const whole = [...pose.shown];
    if (!back && sheets[0].a[LEAF_ACROSS - 1] < 3.1) whole.push(n + 2);
    // Nearest first: that is the leaf standing edge-on to the camera, then away from it on both sides.
    const angle = (i: number) => sheets[i].a[LEAF_ACROSS * 3 + (LEAF_ACROSS >> 1)];
    whole.sort((p, q) => Math.abs(angle(p) - 1) - Math.abs(angle(q) - 1) || p - q);
    // A leaf that lies flat shows one side only, so only one is drawn.
    const fronts = whole.filter((i) => Math.min(...sheets[i].a) < 1.75), backs = whole.filter((i) => Math.max(...sheets[i].a) > 0.6);
    const lit = (side: 'near' | 'far') => (i: number) => i !== n + 1 && i !== n + 2 && Math.max(...sheets[i][side]) > 0.08 * leafOpen(lamp);
    list(lists[0], fronts.filter((i) => !lit('far')(i)).map(one));
    list(lists[1], backs.filter((i) => !lit('near')(i)).map(one));
    list(lists[2], fronts.filter(lit('far')).map(one));
    list(lists[3], backs.filter(lit('near')).map(one));
    const rims = [...new Set([...whole, n + 1, n + 2])].map(one);
    for (let i = 0; i <= n; i++) {
      if (seen.has(i)) continue;
      const first = i;
      while (i < n && !seen.has(i + 1)) i++;
      rims.push({ first, last: i, thick: h, lines: i - first + 1 });
    }
    list(lists[4], rims);
  }

  return {
    layout() {
      const o = host.opts;
      host.plate('from'); // asked for early, so that the piece waits for them
      host.plate('to');
      if (count !== Math.round(o.leaves)) { count = Math.round(o.leaves); build(count); printKey = ''; }
      const key = `${count} ${o.style} ${o.seed}`;
      if (key !== printKey) { printKey = key; compose(); }
      return count;
    },
    onInput: (t) => (steps.clear(), sim?.forget(t)),
    draw({ t, clock, still: paused, quality }) {
      const o = host.opts, s = host.score;
      develop();
      wake();
      const W = g.canvas.width, H = g.canvas.height;
      const back = t > s.hold && t === clock;
      const moment = (d: number, bare = false) => (back ? turnBack(Math.max(s.hold, t + d)) : riffle(clamp(t + d, 0, s.hold), Math.max(0, clock + d), bare));
      // In order of time, because a simulation that has to go back starts from its last snapshot.
      if (!back) moment(-o.shutter / 360 / 24, true);
      const now = moment(0, true);
      if (now.still) {
        g.begin(null);
        copy.use({ plates: pictures, which: now.whole === 'from' ? 0 : 1 });
        g.draw();
        return;
      }
      const lamp: LeafLamp = { key: Math.PI / 2 - (o.light * Math.PI) / 180, soft: 0.34, shade: o.shadow, sheer: o.sheer, sky: back ? 0.17 : 0.3 };
      const open = leafOpen(lamp);
      const { h, floor, under } = heights();
      // The exposure never outruns the samples: what lies between two of them is closed by the film, and that only goes so far.
      const streak = (now.fast * (o.shutter / 360 / 24) * Math.max(W, H)) / 1.4;
      const samples = paused ? Math.round(clamp(streak / 3, 6, quality > 0.8 ? 20 : 10)) : quality > 0.8 ? 4 : 3;
      const shutter = o.shutter * Math.min(1, (samples * (paused ? 6 : 12)) / Math.max(streak, 1));
      const when = (i: number) => (((i + 0.5) / samples - 0.5) * shutter) / 360 / 24;
      /** The camera for this moment. Every exposure is shifted by part of a pixel, which smooths the edges. */
      const stand = (pose: Pose, i: number) => {
        const cam = shoot(pose.still ? { ...now, out: 0 } : pose, back);
        const jog = [(((i + 1) * 0.7549) % 1) - 0.5, (((i + 1) * 0.5698) % 1) - 0.5];
        for (let c = 0; c < 4; c++) for (const e of [0, 1]) cam.view[c * 4 + e] += ((jog[e] * 2) / (e ? H : W)) * cam.view[c * 4 + 3];
        return cam;
      };
      // The first exposure needs to know where the leaves came from, too.
      let last = moment(when(-1));
      if (!last.still) write();
      film.expose(samples, paused ? 12 : quality > 0.4 ? 5 : 4, clamp((streak * shutter) / Math.max(o.shutter, 1) / samples / 2 + 0.5, 1, 6), (i) => {
        const pose = moment(when(i));
        const cam = stand(pose, i), was = stand(last, i);
        const trail = pose.still || last.still ? 0 : 1;
        last = pose;
        if (pose.still) moment(0);
        pack(pose.still ? now : pose, lamp, back, !paused && i > 0);
        const toKey = cam.unit(cam.vec(Math.cos(lamp.key), 0.3, Math.sin(lamp.key))), toSide = cam.unit(cam.vec(0.8, -0.28, 0.5));
        const exposure = mix(1, 0.92, pose.life);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        const { page, along } = cam;
        const lit = { curves: table, before: { ...table, tex: before }, view: cam.view, viewBefore: was.view, frame: [W, H, trail], heavy: g.half ? 10 : 0, page, along, eye: cam.eye, toKey, toSide, edge: linear(o.edge).slice(0, 3), paper: [0.93, 0.93, 0.93], gloss: o.gloss, exposure };
        const show = (...which: number[]) => { for (const i of which) if (lists[i].used) g.draw(lists[i].mesh, undefined, lists[i].used); };
        const face = { ...lit, plates: pictures, life: pose.life, open, sheer: o.sheer * (back ? 1.5 : 0.9), stage: [cam.W, cam.H], cells: 44 / Math.max(cam.W, cam.H * 0.8) };
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        gl.frontFace(o.binding === 'right' ? gl.CW : gl.CCW);
        veil.use(lit);
        gl.colorMask(false, false, false, false);
        show(0, 1, 2, 3);
        gl.colorMask(true, true, true, true);
        thin.use(face);
        show(2, 3);
        paper.use(face);
        show(0, 1);
        gl.disable(gl.CULL_FACE);
        rim.use(lit);
        show(4);
        desk.use({ eye: cam.eye, right: cam.right, up: cam.up, ahead: cam.ahead, lens: cam.lens, toKey, desk: linear(o.desk).slice(0, 3), page, along, level: floor, exposure, shade: o.shadow, bulk: h * count + under });
        g.draw();
        gl.disable(gl.DEPTH_TEST);
      });
    },
    dispose() {
      gl.deleteTexture(table.tex);
      gl.deleteTexture(before);
      gl.deleteTexture(pictures.tex);
      g.dispose();
    },
  };
}

const leaf = define({
  id: 'leaf',
  params,
  score,
  mount,
  media: mediaKit,
  poster: 0.295,
  ratio: 10 / 16,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3,
  say: () => '',
});

export type { Piece, ScoreEdit, Key, Ease };
export { leaf };
