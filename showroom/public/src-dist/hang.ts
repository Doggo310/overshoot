/**
 * 懸珠  Hang
 * 一千多顆鋼球各掛一條鋼索，散開之後，只有一個位置看得到字。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { hang } from './hang';
 *   const piece = hang('#stage', { text: 'HANG ON' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 hang.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={hang} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.52:1。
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
 * 軌道　swell 起伏幅度、hoist 絞盤、trim 收攏、slide 滑車、solo 紅球滑車、orbit 鏡頭繞行、dolly 鏡頭距離、sun 日光、gate 開門、drop 鬆開、back 滑車歸位、rise 升起
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 粗體、字少最清楚。二到八個字母最好，筆畫細的字會變成一排單顆的球。
 * · 直的畫面最能看到鋼索；橫的畫面會自己選一行或兩行。
 * · 每顆球只在自己的軌道上移動，誰也不超過誰，所以鋼索不會打結。
 * · 混凝土顏色調淺，整個場地會變成白天的展廳，鋼球改深色就成了剪影。
 * · 停留時鏡頭仍在慢慢移動，字邊會有一點視差，這是故意的。
 *
 * 選項
 *   text         'HANG ON'             文字，最多 40 字          文字：可換行；句尾的句點就是紅球
 *   font         字重與字體名稱                                  字體
 *                '900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   count        1150                  400–1500 顆               球數：越多筆畫越細緻
 *   depth        1                     0.5–1.6 ×                 縱深：前後排開多遠；越深，離開正面時字散得越快
 *   steel        '#d6d8da'             顏色                      鋼球顏色
 *   red          '#f0240a'             顏色                      領頭球顏色
 *   stone        '#656564'             顏色                      混凝土顏色：深色是夜裡的廠房，淺色是白天的展廳
 *   ahead        0.22                  0–0.6 秒                  領先：紅球比其他球早多少動作
 *   swell        1                     0–1.6 ×                   起伏
 *   stretch      1                     0.2–2.5 ×                 鋼索彈性：低：硬停；高：煞住後多彈幾下
 *   light        0                     -1–1                      日光方向：影子往左或往右拉長
 *   polish       0.7                   0–1                       地面拋光
 *   focus        0.5                   0–1                       景深：0 = 全部清楚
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

/** Text measured the way typesetters see it: grapheme by grapheme, Chinese and Latin alike. */
interface Glyph {
  /** One grapheme: 字, A, é, 👨‍👩‍👧. */
  ch: string;
  /** Left edge of the advance box and the baseline, in px, relative to the block's top left. */
  x: number;
  y: number;
  /** Advance width, tracking excluded. */
  w: number;
  line: number;
  /** Order within the text, spaces not counted. This is what stagger uses. */
  i: number;
  cjk: boolean;
}
interface TextBlock {
  glyphs: Glyph[];
  lines: { x: number; y: number; w: number; from: number; to: number }[];
  /** Size of the block and of the em. */
  width: number;
  height: number;
  size: number;
  /** Distance from baseline to the top and bottom of the ink that this font can produce. */
  ascent: number;
  descent: number;
}
interface TextSpec {
  font: string;
  size: number;
  /** Extra space between glyphs, in em. */
  tracking?: number;
  /** Baseline to baseline, in em. */
  leading?: number;
  /** Wrap at this width in px. */
  width?: number;
  align?: 'left' | 'center' | 'right';
}

let seg: Intl.Segmenter | null | undefined;
function graphemes(s: string): string[] {
  seg ??= typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('zh-Hant', { granularity: 'grapheme' }) : null;
  return seg ? Array.from(seg.segment(s), (p) => p.segment) : Array.from(s);
}

const isCjk = (ch: string) => /[\u2e80-\u303f\u3040-\u30ff\u3100-\u312f\u31a0-\u31ef\u3400-\u9fff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef]|[\ud840-\ud888]/.test(ch);

/* Kinsoku: what may not begin a line, and what may not end one. */
const noStart = new Set('、。，．・：；？！）〕］｝〉》」』】〗〙〞’”…‥—～ー々!),.:;?]}%‰℃');
const noEnd = new Set('（〔［｛〈《「『【〖〘〝‘“([{$£¥#');

let pen: CanvasRenderingContext2D | undefined;
/** A shared 2D context for measuring. */
function measurer(spec: string, px: number): CanvasRenderingContext2D {
  pen ??= document.createElement('canvas').getContext('2d')!;
  pen.font = fontAt(spec, px);
  return pen;
}

/** Break, measure and place text. Newlines are honoured; Latin words stay whole. */
function layoutText(source: string, spec: TextSpec): TextBlock {
  const { font, size, tracking = 0, leading = 1.2, width = Infinity, align = 'left' } = spec;
  const ctx = measurer(font, size);
  const gap = tracking * size;
  type Atom = { chars: string[]; ws: number[]; w: number; space: boolean };
  const box = ctx.measureText('國Ågj');
  const ascent = box.actualBoundingBoxAscent;
  const descent = box.actualBoundingBoxDescent;

  const rows: Atom[][] = [];
  for (const para of source.split('\n')) {
    // 1. atoms: a CJK glyph, a Latin word, or a run of spaces
    const atoms: Atom[] = [];
    let word: string[] = [];
    const push = (chars: string[], space = false) => {
      if (!chars.length) return;
      const ws = chars.map((c, k) => {
        if (space || k === chars.length - 1) return ctx.measureText(c).width;
        return ctx.measureText(c + chars[k + 1]).width - ctx.measureText(chars[k + 1]).width; // keeps kerning
      });
      atoms.push({ chars, ws, w: ws.reduce((a, b) => a + b + gap, 0), space });
    };
    for (const ch of graphemes(para)) {
      if (/^\s$/.test(ch)) { push(word); word = []; push([ch], true); }
      else if (isCjk(ch)) { push(word); word = []; push([ch]); }
      else word.push(ch);
    }
    push(word);
    // 2. lines
    let row: Atom[] = [];
    let used = 0;
    const flush = () => {
      while (row.length && row[row.length - 1].space) row.pop();
      rows.push(row);
      row = [];
      used = 0;
    };
    for (const a of atoms) {
      if (used + a.w - gap > width + 0.01 && row.some((r) => !r.space) && !a.space) {
        const carry: Atom[] = [];
        const solid = () => row.filter((r) => !r.space).length;
        // Move atoms down until the break is legal on both sides.
        let head = a;
        while (solid() > 1) {
          const tail = row[row.length - 1];
          if (tail.space) break;
          if (!noStart.has(head.chars[0]) && !noEnd.has(tail.chars[tail.chars.length - 1])) break;
          carry.unshift(row.pop()!);
          head = tail;
        }
        flush();
        for (const c of carry) { row.push(c); used += c.w; }
      }
      if (!row.length && a.space) continue;
      row.push(a);
      used += a.w;
    }
    flush();
  }

  // 3. place
  const lineH = leading * size;
  const lines: TextBlock['lines'] = [];
  const glyphs: Glyph[] = [];
  const widths = rows.map((r) => r.reduce((w, a) => w + a.w, 0) - (r.length ? gap : 0));
  const full = Math.max(0, ...widths);
  const outer = width === Infinity ? full : Math.max(width, full);
  rows.forEach((r, k) => {
    let x = align === 'left' ? 0 : align === 'center' ? (outer - widths[k]) / 2 : outer - widths[k];
    const y = ascent + k * lineH;
    const from = glyphs.length;
    lines.push({ x, y, w: widths[k], from, to: from });
    for (const a of r) {
      a.chars.forEach((ch, q) => {
        if (!a.space) glyphs.push({ ch, x, y, w: a.ws[q], line: k, i: glyphs.length, cjk: isCjk(ch) });
        x += a.ws[q] + gap;
      });
    }
    lines[k].to = glyphs.length;
  });
  return { glyphs, lines, width: outer, height: ascent + descent + (rows.length - 1) * lineH, size, ascent, descent };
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

/* ========================================================================= pieces/hang/shaders */

/**
 * The hall, asked for by everyone: the camera, the floor and every point on every sphere. A concrete box, a long
 * window on the left, a door ajar on the right. `fp` is how wide the question is, in radians: small spheres see a blur.
 */
const hangHall = `
uniform vec3 toSun;
uniform vec4 power;     // window, sun, door, bounce
uniform vec4 gate;      // way to the tall gate behind the visitor's left shoulder, how bright
uniform vec2 leaf;      // how far its light has come across the hall, in metres; how far it is open
const vec3 HALL_LO = vec3(-9.0, 0.0, -8.0);
const vec3 HALL_HI = vec3(9.5, 13.0, 15.0);
float band(float x, float a, float b, float s) { return clamp((x - a) / s + 0.5, 0.0, 1.0) * clamp((b - x) / s + 0.5, 0.0, 1.0); }
/* The panes: 2.4 m apart, a slim post between them, a transom at two thirds. */
float panes(float y, float z, float s) {
  float w = max(s, 0.03);
  float u = abs(fract(z / 2.4 + 0.35) - 0.5) * 2.4;
  float post = clamp((1.02 - u) / w + 0.5, 0.0, 1.0);
  post = mix(post, 0.85, clamp(w / 1.6 - 0.25, 0.0, 1.0));
  float bar = 1.0 - band(y, 5.55, 5.75, w) * min(1.0, 0.2 / w);
  return post * bar * band(y, 1.1, 9.6, w) * band(z, -7.0, 10.0, w);
}
/* How much of the sun reaches a point through the panes. */
float sunlit(vec3 p, float soft) {
  float k = (p.x - HALL_LO.x) / -toSun.x;
  return panes(p.y + toSun.y * k, p.z + toSun.z * k, soft + 0.02 * k);
}
/* The edge of the gate's light, travelling from left to right as the leaf slides away. */
float gated(vec3 p) { return smoothstep(0.9, -0.9, p.x + 0.35 * p.y - leaf.x); }
/* The gate as a sphere mirrors it: three panes by two, slim bars, opening from one side. */
float gatePanes(vec3 p, vec3 d, float s) {
  float along = dot(d, gate.xyz), k = (13.0 - dot(p, gate.xyz)) / max(along, 0.05);
  vec3 side = normalize(vec3(gate.z, 0.0, -gate.x)), h = p + d * k;
  float w = max(s * k, 0.03), u = dot(h, side), v = dot(h, cross(gate.xyz, side));
  float bar = 1.0 - clamp((0.26 - abs(abs(u) - 4.0)) / w + 0.5, 0.0, 1.0) * min(1.0, 0.52 / w);
  bar *= 1.0 - clamp((0.26 - abs(v - 1.6)) / w + 0.5, 0.0, 1.0) * min(1.0, 0.52 / w);
  return step(0.05, along) * bar * band(u, -12.0, mix(-12.0, 12.0, leaf.y), w) * band(v, -5.0, 9.0, w);
}
float hallInside(vec3 p, vec3 d, out vec3 q, out float side) {
  vec3 e = vec3(d.x < 0.0 ? min(d.x, -1e-4) : max(d.x, 1e-4), d.y < 0.0 ? min(d.y, -1e-4) : max(d.y, 1e-4), d.z < 0.0 ? min(d.z, -1e-4) : max(d.z, 1e-4));
  vec3 t = (mix(HALL_LO, HALL_HI, step(0.0, e)) - p) / e;
  float m = min(t.x, min(t.y, t.z));
  q = p + e * m;
  side = m == t.y ? (e.y < 0.0 ? 0.0 : 1.0) : m == t.x ? (e.x < 0.0 ? 2.0 : 3.0) : (e.z < 0.0 ? 4.0 : 5.0);
  return m;
}
/* Light of the window arriving at a wall or on the floor, all panes together. */
/* In a pale hall it goes on from wall to wall until it is everywhere. */
float skyOn(vec3 q) { float a = q.x - HALL_LO.x; return 0.30 * max(power.w - 1.0, 0.0) * (0.75 + 0.25 * exp(-a * 0.12)) + power.x * 0.9 / (3.0 + a * a * 0.16) * exp(-max(q.y - 6.0, 0.0) * 0.22); }
`;

/** What both the spheres and their wires know: where they are on the picture, and how sharp. */
const hangPlace = `
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 ball;     // middle and radius
layout(location = 2) in vec4 move;     // way it goes while the shutter is open; 1 = the red one
layout(location = 3) in vec4 line;     // trolley ahead by, seconds since the brakes bit, how fast it was, odd number
uniform vec3 eye; uniform vec3 camR; uniform vec3 camF;
uniform vec4 lens;      // x, y scale, shift, ceiling
uniform vec3 view;      // size in px, mirrored or not
uniform vec2 focus;     // distance, aperture in px
uniform float thin;     // fog per metre
uniform vec3 title;     // top of the word, how much of it stands, distance it is read from
uniform float haze;     // blur in px that has nothing to do with the lens
vec3 screen(vec3 p) {
  vec3 d = p - eye;
  float w = max(dot(d, camF), 0.05);
  return vec3((dot(d, camR) * lens.x / w) * view.x * 0.5, ((d.y * lens.y) / w + lens.z) * view.y * 0.5, w);
}
float blur(float w) { return min(focus.y * abs(1.0 / w - 1.0 / focus.x), 0.06 * view.y) + haze; }
`;
/** Gamma without powers: three square roots come within half a per cent. */
const hangFilm = `
vec3 film(vec3 c) { vec3 a = sqrt(1.0 - 1.0 / (1.0 + c * (1.0 + 0.6 * c))), b = sqrt(a); return max(0.585122 * a + 0.783140 * b - 0.368263 * sqrt(b), 0.0); }
`;

const hangWireVert = `#version 300 es
precision highp float;
${hangPlace}${hangHall}
out vec2 q;             // px from the wire, metres above the sphere
out vec4 hair;          // half width in px, how much of it the wire fills, brightness in the shade and in the sun
out float veil;         // metres above the sphere from which the wire clears the word
out vec4 wave;          // height and size in px of the wave; where the sunlight ends, below and above
void main() {
  vec3 a = screen(ball.xyz + vec3(0.0, ball.w * 0.9, 0.0));
  float reach = min(1.0, 5.2 / (lens.w - ball.y)), ppm = lens.y * view.y * 0.5 / a.z;
  vec3 b = screen(vec3(ball.x + line.x * reach, mix(ball.y, lens.w, reach), ball.z));
  /* only as much of it as the frame shows */
  float cut = clamp((view.y * 0.51 - a.y) / max(b.y - a.y, 1.0), 0.0, 1.0);
  vec2 e = mix(a.xy, b.xy, cut), dir = e - a.xy;
  float len = max(length(dir), 1e-3);
  dir /= len;
  float thick = 0.0013 * ppm * (move.w > 0.5 ? 2.2 : 1.0) * (1.0 - 0.1 * max(power.w - 1.0, 0.0)), amp = 0.0085 * ppm * min(line.z, 9.0) * exp(-line.y * 2.6) * step(line.y, 2.5);
  float wide = thick + 1.0 + 2.0 * blur(a.z);
  q = vec2(corner.x * (wide + amp), corner.y * 0.5 + 0.5);
  vec2 at_ = mix(a.xy, e, q.y) + vec2(dir.y, -dir.x) * q.x;
  q.y *= cut * reach * (lens.w - ball.y);
  /* going up a wire only the height of its sunlight changes */
  float k = (ball.x - HALL_LO.x) / -toSun.x, up = ball.y + toSun.y * k;
  float sun = panes(3.0, ball.z + toSun.z * k, 0.4);
  float own = (0.55 + 0.9 * line.w) * exp(-thin * a.z) * (move.w > 0.5 ? 3.0 : 1.0);
  hair = vec4(wide, min(1.0, 2.0 * thick / (2.0 * wide - 1.0)), (0.075 + 0.24 * gate.w * gated(ball.xyz)) * own, 0.42 * sun * own);
  veil = move.w > 0.5 ? -9.0 : eye.y + (title.x - eye.y) * (title.z - ball.z) / title.z - ball.y;
  wave = vec4(15.0 * line.y, amp, 1.1 - up, 9.6 - up);
  gl_Position = len < 0.5 ? vec4(2.0, 2.0, 0.0, 1.0) : vec4(at_ / (view.xy * 0.5), 0.0, 1.0);
}`;
const hangWireFrag = `#version 300 es
precision highp float;
in vec2 q; in vec4 hair; in vec4 wave; in float veil;
uniform vec3 title;
out vec4 o;
void main() {
  float s = q.y - wave.x, dx = q.x, up = max(1.0 - q.y / 5.2, 0.0);
  float bump = wave.y > 0.05 ? exp(-s * s * 9.0) : 0.0;
  dx -= wave.y * bump * sin(s * 11.0);
  float a = clamp(hair.x - abs(dx), 0.0, 1.0) * hair.y * min(up * 1.6, 1.0);
  /* in front of letters a wire all but gives way */
  a *= mix(1.0, smoothstep(-0.3, -0.08, q.y - veil) * 0.84 + 0.16, title.y);
  float sun = clamp((q.y - wave.z) * 1.4 + 0.5, 0.0, 1.0) * clamp((wave.w - q.y) * 1.4 + 0.5, 0.0, 1.0);
  float lit = (hair.z * (1.0 + 3.0 * bump * min(wave.y, 1.0)) + hair.w * sun * up * up) * up * up;
  o = vec4(vec3(sqrt(lit)), 1.0) * a;
}`;

const hangBeadVert = `#version 300 es
precision highp float;
${hangPlace}${hangHall}
out vec2 q;             // px from the middle
out vec4 disc;          // radius in px, softness in px, sun on it, red
out vec4 trip;          // way in px, what the lens leaves of it, fog
out vec4 where_;        // middle, odd number
void main() {
  vec3 mid = vec3(ball.x, ball.y * view.z, ball.z), c = screen(mid), way = move.xyz * vec3(1.0, view.z, 1.0);
  float r = ball.w * lens.y * view.y * 0.5 / c.z, soft = 1.0 + 2.0 * blur(c.z), loss = r / (r + 0.5 * (soft - 1.0));
  vec2 go = screen(mid + way * 0.5).xy - screen(mid - way * 0.5).xy;
  q = corner * (vec2(r + soft * 0.5) + abs(go) * 0.5);
  disc = vec4(r, soft, sunlit(ball.xyz, 0.25), move.w);
  trip = vec4(go, loss * loss, exp(-thin * c.z));
  where_ = vec4(ball.xyz, line.w);
  gl_Position = vec4((c.xy + q) / (view.xy * 0.5), 0.0, 1.0);
}`;
const hangBeadFrag = `#version 300 es
precision highp float;
in vec2 q; in vec4 disc; in vec4 trip; in vec4 where_;
uniform vec3 eye; uniform vec3 camR; uniform vec3 camF; uniform vec3 view;
uniform vec3 steel; uniform vec3 red; uniform vec3 air;
uniform vec2 crowd;     // height of the middle of the swarm, how close it hangs
uniform vec4 lead;      // the red one, which its neighbours mirror
out vec4 o;
${hangFilm}${hangHall}
vec3 room(vec3 p, vec3 d, float fp) {
  vec3 h; float side;
  float t = hallInside(p, d, h, side), s = fp * t;
  if (side == 2.0) {
    s /= max(-d.x, 0.2);
    return vec3(0.02) + power.x * (0.62 + 0.38 * smoothstep(1.0, 9.0, h.y)) * panes(h.y, h.z, s) * vec3(0.96, 0.985, 1.0);
  }
  if (side == 0.0) return vec3(0.010 + power.w * (0.20 * skyOn(h) + 0.16 * power.y * sunlit(h, s)));
  if (side == 1.0) return vec3(0.004 * power.w + 0.02 * band(fract(h.z / 3.0), 0.0, 0.25, 0.05 + s));
  if (side == 3.0) return vec3(0.18 * power.w * skyOn(h) + power.z * band(h.z, -6.6, -5.2, 0.05 + s) * band(h.y, 0.0, 7.5, 0.05 + s) * min(1.0, 1.4 / (0.2 + s)));
  if (side == 5.0) return vec3(0.03 * power.w + 0.34 * smoothstep(10.0, -2.0, h.x) * smoothstep(13.0, 5.0, h.y) + 1.9 * band(h.x, -7.5, -0.5, 0.3 + s) * band(h.y, 2.2, 10.0, 0.3 + s) * (0.45 + 0.55 * smoothstep(1.0, 9.0, h.y)));
  return vec3(0.12 * power.w * skyOn(h));
}
void main() {
  float r = disc.x, soft = disc.y, L = length(trip.xy), rho = length(q);
  /* a still disc, and one drawn along by the shutter: how much of the time it covers this pixel */
  float cover = clamp((r - rho) / soft + 0.5, 0.0, 1.0);
  vec2 on = q;
  if (L > 0.4) {
    vec2 dir = trip.xy / L;
    float along = dot(q, dir), off = abs(dot(q, vec2(-dir.y, dir.x)));
    float h = sqrt(max(r * r - off * off, 0.0)), H = 0.5 * (L + soft);
    float lo = max(along - h, -H), hi = min(along + h, H);
    float swept = clamp((hi - lo) / (2.0 * H), 0.0, 1.0) * clamp((r - off) / soft + 0.5, 0.0, 1.0);
    float k = smoothstep(0.4, 1.6, L);
    cover = mix(cover, swept, k);
    on = mix(q, q - dir * clamp(0.5 * (lo + hi), -0.5 * L, 0.5 * L), k);
  }
  cover *= trip.z;
  if (cover < 0.003) discard;
  vec2 n2 = on / max(r, 0.5);
  float d2 = min(dot(n2, n2), 0.985);
  n2 *= sqrt(d2 / max(dot(n2, n2), 1e-5));
  float nz = sqrt(1.0 - d2);
  vec3 p = where_.xyz;
  vec3 I = normalize(p - eye);
  vec3 U = vec3(0.0, 1.0, 0.0);
  if (view.z < 0.0) { I.y = normalize(vec3(p.x, -p.y, p.z) - eye).y * -1.0; I = normalize(I); n2.y = -n2.y; }
  vec3 N = normalize(camR * n2.x + U * n2.y - camF * nz);
  vec3 R = reflect(I, N);
  float face = clamp(-dot(I, N), 0.0, 1.0);
  float fp = (1.6 + soft) / max(r, 1.0) / max(nz, 0.35) * 0.5 + 0.01;
  vec3 seen = room(p, R, fp);
  /* the others: looking sideways out of a full grid one sees spheres, half of them dark */
  float among = crowd.y * max(0.0, 1.0 - abs(R.y) * 1.8) * clamp(1.0 - abs(p.y - crowd.x) * 0.29, 0.0, 1.0);
  seen *= 1.0 - 0.62 * among * (0.7 + 0.6 * where_.w);
  vec3 to = lead.xyz - p;
  float b = dot(to, R), miss = sqrt(max(dot(to, to) - b * b, 0.0));
  float sees = (1.0 - disc.w) * step(0.0, b) * clamp((lead.w - miss) / (0.02 + fp * max(b, 0.0)) + 0.5, 0.0, 1.0) * min(1.0, lead.w / (0.5 * fp * max(b, 0.0) + 1e-3));
  seen = mix(seen, red * 0.9, sees);
  float beam = disc.z, near_ = trip.w;
  float glint = 1.0 - smoothstep(0.0, 1.0, (1.0 - dot(R, toSun)) * 2.0 / (0.0016 + fp * fp * 0.35));
  float spark = power.y * beam * glint * min(14.0, 0.05 / (0.0016 + fp * fp * 0.35));
  /* the gate: mirrored sharply, and spread by the fine grain of the metal */
  float open = gate.w * gated(p) * (1.12 + 0.11 * clamp(p.x, -3.0, 3.0)), face2 = max(dot(N, gate.xyz) * 0.92 + 0.08, 0.0);
  face2 *= face2 * smoothstep(-0.55, 0.35, N.y);
  /* a few pixels across there is no room for a dark half: it would only be grain */
  face2 = mix(face2, 1.05, 0.7 * (1.0 - smoothstep(2.0, 6.5, r)));
  seen += 8.5 * open * gatePanes(p, R, fp);
  float under = 0.5 + 0.5 * N.y;
  float sky = clamp(0.35 - 0.65 * N.x, 0.0, 1.0);
  vec3 c;
  if (disc.w > 0.5) {
    float f = 0.045 + 0.6 * pow(1.0 - face, 5.0);
    float key = max(dot(N, toSun), 0.0) * beam;
    c = red * min(1.0, 5.0 / (4.0 + power.w)) * (0.05 + 1.5 * sky * sqrt(sky) * (0.4 + 0.6 * under) + 0.57 * power.y * key + 0.9 * open * face2 + 0.06 * (1.0 - under)) + (min(seen, 6.0 / max(power.w, 1.0)) * 1.3 + spark) * f;
  } else {
    vec3 f = steel + (1.0 - steel) * pow(1.0 - face, 5.0) * min(1.0, 1.5 / max(power.w, 1.0));
    c = (seen + spark) * f + steel * (0.02 + 0.38 * sky * sky * (0.4 + 0.6 * under) + 0.85 * open * face2);
  }
  c = c * near_ + air * (1.0 - near_);
  o = vec4(film(c), 1.0) * cover;
}`;

/** Shadows of the spheres on the floor, one soft ellipse each. */
const hangShadeVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 ball;
layout(location = 2) in vec4 move;
uniform vec3 toSun; uniform vec4 ground; uniform float grain;
out vec2 q; out vec2 size;
void main() {
  vec2 out_ = -toSun.xz / toSun.y, dir = normalize(out_), side = vec2(-dir.y, dir.x);
  float soft = grain + 0.014 * ball.y / toSun.y, r = ball.w;
  vec2 half_ = vec2(r / toSun.y, r) + soft + abs(vec2(dot(move.xz + out_ * move.y, dir), dot(move.xz, side))) * 0.5;
  size = vec2(r, soft / r);
  q = corner.xy * (half_ / vec2(r / toSun.y, r));
  vec2 p = ball.xz + out_ * ball.y + dir * corner.x * half_.x + side * corner.y * half_.y;
  gl_Position = vec4((p - ground.xy) / ground.zw * 2.0 - 1.0, 0.0, 1.0);
}`;
const hangShadeFrag = `#version 300 es
precision highp float; in vec2 q; in vec2 size; out vec4 o;
void main() {
  float k = 1.0 / (1.0 + size.y);
  float a = smoothstep(1.0 + size.y, max(1.0 - size.y, 0.0), length(q)) * k;
  o = vec4(0.0, 0.0, 0.0, a);
}`;

/** The hall itself: walls, floor with the light of the panes on it, shadows, and what the polish gives back. */
const hangHallFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec3 eye; uniform vec3 camR; uniform vec3 camF; uniform vec4 lens; uniform vec3 view;
uniform sampler2D shade; uniform sampler2D twin; uniform vec4 ground; uniform vec3 air; uniform vec3 stone;
uniform float polish; uniform float thin;
out vec4 o;
${glslKit}${hangHall}
uniform sampler2D grit;  // clouds and grain, tiling
/* cast panels: joints and the four holes the ties left */
float formed(vec2 p, float s) {
  vec2 c = abs(fract(p / vec2(2.7, 1.8)) - 0.5) * vec2(2.7, 1.8);
  float j = max(1.0 - clamp((1.35 - c.x) / (0.012 + s), 0.0, 1.0), 1.0 - clamp((0.9 - c.y) / (0.012 + s), 0.0, 1.0)) * min(1.0, 0.018 / (0.012 + s));
  float h = 1.0 - smoothstep(0.03, 0.045 + s, length(c - vec2(0.72, 0.46)));
  return 1.0 - 0.5 * j - 0.6 * h;
}
void main() {
  vec2 e = uv * 2.0 - 1.0;
  vec3 d = normalize(camF + camR * (e.x / lens.x) + vec3(0.0, (e.y - lens.z) / lens.y, 0.0));
  vec3 h; float side;
  float t = hallInside(eye, d, h, side), px = 2.0 * t / (lens.y * view.y);
  vec3 c;
  /* the surface underfoot or ahead, with the mip level worked out by hand: neighbours may lie on another wall */
  vec2 on = side == 0.0 ? h.xz : side == 3.0 ? h.zy : h.xy;
  float wide = 256.0 * px / max(side == 0.0 ? -d.y : side == 3.0 ? d.x : abs(d.z), 0.04);
  float worn = textureLod(grit, on * 0.055, log2(max(wide * 0.055, 1.0))).r, fine = textureLod(grit, on * 0.31, log2(max(wide * 0.31, 1.0))).g;
  if (side == 0.0) {
    vec2 g = (h.xz - ground.xy) / ground.zw;
    float in_ = step(0.0, min(min(g.x, g.y), min(1.0 - g.x, 1.0 - g.y)));
    vec2 dark = mix(vec2(1.0), textureLod(shade, g, 0.0).rg, in_);
    float sh = dark.r, pool = gate.w * gated(h) * dark.g * exp(-0.035 * h.x * h.x - 0.05 * (h.z - 1.5) * (h.z - 1.5));
    float sun = sunlit(h, 0.03) * sh * power.y * toSun.y;
    float slab = min(abs(fract(h.x / 4.5 + 0.21) - 0.5) * 4.5, abs(fract(h.z / 4.5 + 0.4) - 0.5) * 4.5);
    float seam = 1.0 - 0.45 * (1.0 - clamp(slab / (0.008 + px * 1.5), 0.0, 1.0)) * min(1.0, 0.02 / (0.008 + px));
    c = stone * (0.15 + 1.1 * worn * worn + 0.5 * worn * fine + 0.25 * fine) * (0.3 * skyOn(h) * mix(0.7, 1.0, sh) + 1.9 * sun * exp(-0.07 * (h.x - HALL_LO.x)) + 0.9 * pool) * seam;
    /* the polish: a mirror at a low angle, a little wide because the floor is never quite flat */
    float f = polish * (0.10 + 0.90 * pow(1.0 - clamp(-d.y, 0.0, 1.0), 4.0)) * (0.8 + 0.4 * fine);
    vec3 m = vec3(d.x, -d.y, d.z), k; float s2;
    float t2 = hallInside(h, m, k, s2);
    vec3 back = vec3(0.0);
    if (s2 == 2.0) back = vec3(power.x * 0.8 * panes(k.y, k.z, 0.06 * t2));
    else if (s2 == 3.0) back = vec3(0.18 * power.w * skyOn(k));
    else back = vec3(0.16 * power.w * skyOn(k));
    vec4 it = vec4(0.0);
    float w = 0.0;
    for (int i = -4; i <= 4; i++) {
      float a = float(i) / 4.0, g2 = exp(-a * a * 1.6);
      it += textureLod(twin, uv + vec2(0.0011 * (fract(float(i) * 0.618) - 0.5), 0.018 * a), 0.0) * g2;
      w += g2;
    }
    it /= w;
    vec3 crowd_ = it.rgb;
    c += f * (back * (1.0 - it.a) + 1.2 * crowd_ * crowd_ / max(it.a, 0.05));
  } else if (side == 2.0) {
    c = vec3(0.02) + power.x * panes(h.y, h.z, px);
  } else if (side == 1.0) c = vec3(0.004);
  else {
    c = stone * (0.45 + 0.6 * worn + 0.15 * fine) * formed(on, px) * skyOn(h) * 0.55 * (1.0 - 0.45 * min(gate.w, 1.0) / max(power.w, 1.0)) * mix(0.12 + 0.88 * exp(-h.y * 0.3), 1.0, clamp(power.w * 0.2 - 0.2, 0.0, 0.8));
  }
  float n = exp(-thin * t);
  c = c * n + air * (1.0 - n);
  o = vec4(toSrgb(1.0 - exp(-c)) + dither(gl_FragCoord.xy), 1.0);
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

/* =========================================================================== pieces/hang/drive */

const HANG_G = 9.81;
const HANG_CEILING = 13;
/** Height above the floor at which the brakes catch a sphere, from its underside. */
const HANG_GAP = 0.3;
const HANG_FINE = 240;

interface HangTune {
  /** Swell, stretch of the wires, head start of the red one in seconds. */
  swell: number;
  stretch: number;
  ahead: number;
  seed: number;
}

/** A command as the machine carries it out: a mass on a spring follows the curve, and its acceleration is known too. */
interface HangServo { from: number; pos: Float32Array; acc: Float32Array }
function hangServo(keys: readonly Key[], omega: number, damp: number): HangServo {
  const from = keys[0].t, n = Math.ceil((keys[keys.length - 1].t - from + 2.4) * HANG_FINE), sub = 4, dt = 1 / HANG_FINE / sub;
  const pos = new Float32Array(n), acc = new Float32Array(n);
  let x = keys[0].v, v = 0, a = 0;
  for (let i = 0; i < n; i++) {
    pos[i] = x; acc[i] = a;
    const c0 = sampleKeys(keys, from + i / HANG_FINE), c1 = sampleKeys(keys, from + (i + 1) / HANG_FINE);
    for (let k = 0; k < sub; k++) { a = omega * omega * (c0 + ((c1 - c0) * (k + 1)) / sub - x) - 2 * damp * omega * v; v += a * dt; x += v * dt; }
  }
  return { from, pos, acc };
}
const hangRead = (s: HangServo, d: Float32Array, t: number) => {
  const f = clamp((t - s.from) * HANG_FINE, 0, d.length - 1.001), i = Math.floor(f);
  return d[i] + (d[i + 1] - d[i]) * (f - i);
};

/** Where everything is. Four numbers each: x, y, z and how far the trolley up in the ceiling is ahead of its sphere. */
interface HangPose { at: Float32Array; lean: Float32Array; pulse: Float32Array; hit: Float32Array }
const hangPose = (n: number): HangPose => ({ at: new Float32Array(n * 3), lean: new Float32Array(n), pulse: new Float32Array(n), hit: new Float32Array(n) });

interface HangDrive {
  pose(t: number, into: HangPose): HangPose;
  /** Middle height of the swell. */
  mean: number;
}

/** All motion in closed form: any moment can be asked for at once, in any order. */
function hangDrive(rig: HangRig, s: Score, o: HangTune): HangDrive {
  const { count, gx, gz, wx, wy, column } = rig;
  const omega = 15 / Math.sqrt(0.25 + 0.75 * o.stretch), damp = 0.42;
  const hoist = hangServo(s.tracks.hoist.keys, omega, damp), rise = hangServo(s.tracks.rise.keys, omega * 1.25, 0.6);
  const trim = hangServo(s.tracks.trim.keys, omega * 1.5, 0.5);
  const solo = hangServo(s.tracks.solo.keys, 9, 1), slide = hangServo(s.tracks.slide.keys, 14, 1), back = hangServo(s.tracks.back.keys, 14, 1);
  const drop = s.tracks.drop.keys[0].t, end = s.end;
  const each = (id: string) => s.tracks[id].each ?? 0;
  const eh = each('hoist'), es = each('slide'), eb = each('back'), er = each('rise'), ed = each('drop');

  const wide = rig.halfX * 2, tall = rig.frame.tall > rig.frame.wide * 1.08, mean = clamp(rig.frame.foot + rig.frame.tall * 0.42, 1.5, 3.2) + (tall ? 0.5 : 0);
  const crest = (tall ? 0.92 : 0.62) * o.swell * Math.min(1, mean / 2.2), k1 = (2 * Math.PI) / (wide * 0.92), k2 = (2 * Math.PI) / (wide * 0.62);
  /** The slow swell: one long wave with a crest sharper than its trough, and rings running outwards from the red one, which is where they come from. */
  const swell = (x: number, z: number, t: number) => {
    const a = k1 * (x * 0.86 + z * 0.51) - 2.1 * t + 0.6, d = Math.hypot(x - gx[0], z - gz[0]);
    return crest * (Math.sin(a) + 0.2 * Math.sin(2 * a + 1.4) + 0.5 * Math.exp(-d / (0.5 * wide)) * Math.sin(k2 * d - 2.6 * t - 0.3));
  };

  /** Height in the swell, never lower than a hand above the floor. */
  const ride = (i: number, z: number, t: number, big: number) => {
    const least = i ? rig.r + 0.12 : rig.lead + (tall ? 0.6 : 0.86), h = mean + big * swell(gx[i], z, t) - least;
    return least + 0.5 * (h + Math.sqrt(h * h + 0.04));
  };

  /* Who goes when: a front runs outwards from the red one; nobody is quite as quick as the next. */
  const wait = new Float32Array(count), odd = new Float32Array(count);
  let far = 0;
  for (let i = 0; i < count; i++) { wait[i] = Math.hypot(gx[i] - gx[0], (gz[i] - gz[0]) * 1.3); far = Math.max(far, wait[i]); }
  for (let i = 0; i < count; i++) { odd[i] = i ? hash(i, 3, o.seed) : 0; wait[i] = i ? (wait[i] / far) * (rig.columns - 1) : 0; }

  const ring = 40 / Math.sqrt(0.4 + 0.6 * o.stretch), dull = 0.17;
  function pose(time: number, into: HangPose) {
    const { at: p, lean, pulse, hit } = into, final = smooth(end - 0.14, end, time);
    for (let i = 0; i < count; i++) {
      const t = i ? time : time + o.ahead, z = gz[i], r = i ? rig.r : rig.lead, j = i * 3;
      let x: number, y: number, a: number, age = 9, bang = 0;
      if (t < drop) {
        const u = hangRead(hoist, hoist.pos, t - (wait[i] * eh + odd[i] * 0.09)), q = t - wait[i] * es - odd[i] * 0.05;
        const way = i ? slide : solo;
        x = gx[i] + (wx[i] - gx[i]) * hangRead(way, way.pos, q);
        a = (wx[i] - gx[i]) * hangRead(way, way.acc, q);
        const low = ride(i, z, t, at(s, 'swell', t));
        /* the last half metre is trimmed by each winch on its own, all of them at once */
        const loose = i ? (hash(i, 5, o.seed) + hash(i, 6, o.seed) - 1) * 0.55 * (1 - hangRead(trim, trim.pos, t - odd[i] * 0.07)) : 0;
        y = low + (Math.max(wy[i] + loose, r * 1.5) - low) * u;
      } else {
        const gone = t - drop - odd[i] * ed, stop = r + HANG_GAP + (odd[i] - 0.5) * 0.02;
        const high = Math.max(wy[i], stop), last = Math.sqrt((2 * (high - stop)) / HANG_G);
        if (gone < last) y = gone > 0 ? high - 0.5 * HANG_G * gone * gone : high;
        else {
          age = gone - last;
          const v = HANG_G * last, deep = v / ring, room = HANG_GAP - 0.03;
          bang = v;
          y = stop - ((deep * room) / (deep + room)) * 1.25 * Math.exp(-dull * ring * age) * Math.sin(ring * age);
        }
        const front = column[i], q = t - front * eb - odd[i] * 0.05;
        x = wx[i] + (gx[i] - wx[i]) * hangRead(back, back.pos, q);
        a = (gx[i] - wx[i]) * hangRead(back, back.acc, q);
        const u = hangRead(rise, rise.pos, t - front * er - odd[i] * 0.05), full = u + (1 - u) * (i ? final : smooth(end - 0.14, end, time));
        y += (ride(i, z, t - end, 1) - y) * full;
        x += (gx[i] - x) * final;
      }
      p[j] = x; p[j + 1] = y; p[j + 2] = z;
      /* A load on a long wire goes where it should only if the trolley runs ahead of it and brakes behind it. */
      const len = HANG_CEILING - y, b = (a / HANG_G) * len;
      lean[i] = (b / (1 + Math.abs(b) / (0.22 * len))) * (1 - final);
      pulse[i] = age; hit[i] = bang;
    }
    return into;
  }
  return { pose, mean };
}

/** What a hand has done to the wires: how far every sphere is from where the machine wants it, and the visitor's step aside. */
interface HangHand { u: Float32Array; v: Float32Array; awake: boolean; down: boolean; fromX: number; x: number; y: number; vx: number; vy: number; step: number; pace: number }
const HANG_DT = 1 / 120;

interface HangRay { eye: number[]; f: number[]; r: number[]; d: number[] }

function hangHand(rig: HangRig, drive: HangDrive, ray: (x: number, y: number, t: number, step: number) => HangRay, clip: (t: number) => number) {
  const n = rig.count, base = hangPose(n), { near } = rig;
  let known = -1;
  return {
    init: (): HangHand => ({ u: new Float32Array(n * 3), v: new Float32Array(n * 3), awake: false, down: false, fromX: 0, x: 0, y: 0, vx: 0, vy: 0, step: 0, pace: 0 }),
    clone: (s: HangHand): HangHand => ({ ...s, u: s.u.slice(), v: s.v.slice() }),
    advance(s: HangHand, time: number, input: InputTrack) {
      const touch = input.at(time + HANG_DT * 0.5), dt = HANG_DT;
      if (touch.down && !s.down) { s.fromX = touch.x + s.step / 0.42; s.x = touch.x; s.y = touch.y; s.vx = s.vy = 0; }
      s.down = touch.down;
      if (touch.down) s.awake = true;
      if (!s.awake) return;
      /* the visitor walks a little with the hand */
      const goal = touch.down ? clamp((s.fromX - touch.x) * 0.42, -0.3, 0.3) : 0, w = touch.down ? 9 : 5.2;
      s.pace += (w * w * (goal - s.step) - 2 * (touch.down ? 1 : 0.62) * w * s.pace) * dt;
      s.step += s.pace * dt;

      const t = clip(time);
      if (t !== known) { drive.pose(t, base); known = t; }
      const p = base.at, { u, v } = s;
      let eye = [0, 0, 0], d = [0, 0, -1], push = [0, 0, 0], live = false;
      if (touch.down) {
        const nx = (touch.x - s.x) * 14 * dt + s.x, ny = (touch.y - s.y) * 14 * dt + s.y; // a hand has mass too
        const now = ray(nx, ny, t, s.step), was = ray(s.x, s.y, t, s.step), far = rig.eye[2];
        s.x = nx; s.y = ny;
        eye = now.eye; d = now.d;
        push = [0, 1, 2].map((k) => clamp(((now.d[k] - was.d[k]) * far) / dt, -9, 9));
        live = true;
      }
      const reach = Math.max(0.3, rig.halfX * 0.13);
      let most = 0;
      for (let i = 0; i < n; i++) {
        const j = i * 3, q = i * 4, a = near[q] * 3, b = near[q + 1] * 3, c = near[q + 2] * 3, e = near[q + 3] * 3;
        let fx = 620 * (u[a] + u[b] + u[c] + u[e] - 4 * u[j]) - 8 * u[j] - 1.9 * v[j];
        let fy = 420 * (u[a + 1] + u[b + 1] + u[c + 1] + u[e + 1] - 4 * u[j + 1]) - 46 * u[j + 1] - 3.4 * v[j + 1];
        let fz = 620 * (u[a + 2] + u[b + 2] + u[c + 2] + u[e + 2] - 4 * u[j + 2]) - 8 * u[j + 2] - 1.9 * v[j + 2];
        if (live) {
          const x = p[j] + u[j] - eye[0], y = p[j + 1] + u[j + 1] - eye[1], z = p[j + 2] + u[j + 2] - eye[2], along = x * d[0] + y * d[1] + z * d[2];
          const ox = x - d[0] * along, oy = y - d[1] * along, oz = z - d[2] * along, off = Math.sqrt(ox * ox + oy * oy + oz * oz);
          if (off < reach * 2.4) {
            const near1 = Math.exp((-off * off) / (reach * reach)), out = (360 * reach * near1) / (off + 0.05), grip = 26 * near1;
            fx += ox * out + grip * (push[0] - v[j]);
            fy += (oy * out + grip * (push[1] - v[j + 1])) * 0.5;
            fz += oz * out + grip * (push[2] - v[j + 2]);
          }
        }
        v[j] += fx * dt; v[j + 1] += fy * dt; v[j + 2] += fz * dt;
      }
      for (let j = 0; j < n * 3; j++) { u[j] += v[j] * dt; const m = Math.abs(u[j]) + Math.abs(v[j]) * 0.1; if (m > most) most = m; }
      if (!touch.down && most < 0.0006 && Math.abs(s.step) + Math.abs(s.pace) < 0.0004) { u.fill(0); v.fill(0); s.step = s.pace = 0; s.awake = false; }
    },
  };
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

/* ============================================================================ pieces/hang/word */

interface HangSet { text: string; font: string; count: number; depth: number; seed: number }

/** Everything that depends on the word and the stage, in metres. The floor is y = 0, the word stands at z = 0. */
interface HangRig {
  count: number;
  /** Radius of a steel sphere and of the red one, which is always number 0. */
  r: number;
  lead: number;
  /** Place on the ceiling grid, and the rail every sphere travels on. */
  gx: Float32Array;
  gz: Float32Array;
  /** Place in the word: only seen as a word from one point. */
  wx: Float32Array;
  wy: Float32Array;
  /** Who hangs next to whom on the grid: left, right, before, behind; itself where nobody does. */
  near: Uint16Array;
  /** Columns of the grid, and in which of them everybody hangs. */
  columns: number;
  column: Float32Array;
  /** Grid from middle to edge. */
  halfX: number;
  halfZ: number;
  /** The piece of the world the frame shows at z = 0. */
  frame: { wide: number; tall: number; foot: number };
  /** Upper edge of the word. */
  top: number;
  /** The one point from which it reads. */
  eye: [number, number, number];
}

/** Ways of breaking a text into lines: between words and between Chinese characters; a single word only on a tall stage. */
function hangBreaks(said: string, tall: boolean): string[][] {
  const given = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (given.length !== 1) return [given];
  const parts: string[] = [], letters = tall && !/\s/.test(given[0]);
  let open = false;
  for (const ch of graphemes(given[0])) {
    const cjk = isCjk(ch), stop = /^[、。，．！？：；）」』,.!?:;)\]}…·]$/.test(ch);
    if (/^\s$/.test(ch)) { parts.push(' '); open = false; }
    else if (parts.length && (stop || (open && !cjk && !letters))) parts[parts.length - 1] += ch;
    else { parts.push(ch); open = !cjk; }
  }
  /* a space belongs to the end of what stands before it */
  const units = parts.reduce<string[]>((u, p) => { if (p === ' ') u[u.length - 1] += ' '; else u.push(p); return u; }, []);
  const size = (u: string) => [...u].reduce((n, c) => n + (isCjk(c) ? 1.7 : 1), 0), out: string[][] = [];
  for (let rows = 1; rows <= Math.min(7, units.length); rows++) {
    const lines: string[] = [];
    let i = 0, left = units.reduce((n, u) => n + size(u), 0);
    for (let r = 0; r < rows; r++) {
      let line = units[i++], n = size(line);
      while (i < units.length && units.length - i > rows - r - 1 && (r === rows - 1 || n + size(units[i]) * 0.5 <= left / (rows - r))) { n += size(units[i]); line += units[i++]; }
      left -= n;
      lines.push(line.trim());
    }
    out.push(lines);
  }
  return out;
}

interface HangLine { text: string; x: number; y: number }
interface HangPress { lines: HangLine[]; wide: number; tall: number; dot: { x: number; y: number }; stem: number }

/** Lines set tight on their own ink, flush left, at 100 px. The red sphere needs a place after the last letter. */
function hangCompose(lines: string[], font: string): HangPress {
  const ctx = measurer(font, 100), cap = ctx.measureText(lines.some((l) => [...l].some(isCjk)) ? '國' : 'H').actualBoundingBoxAscent;
  const out: HangLine[] = [];
  let y = 0, wide = 0, dot = { x: 0, y: 0 };
  const stem = 0.2 * cap;
  lines.forEach((text, k) => {
    const m = ctx.measureText(text), up = m.actualBoundingBoxAscent, down = m.actualBoundingBoxDescent;
    y += (k ? cap * 0.17 : 0) + up;
    out.push({ text, x: m.actualBoundingBoxLeft, y });
    const right = m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
    if (k === lines.length - 1) { dot = { x: right + stem * 0.95, y: y - stem * 0.5 }; wide = Math.max(wide, right + stem * 1.5); }
    wide = Math.max(wide, right);
    y += Math.max(0, down);
  });
  return { lines: out, wide, tall: y, dot, stem };
}

/**
 * Spheres side by side inside a shape: a row along the contour with one in every corner, then row by row inwards,
 * then a little shaking until they sit. `p` is the distance from one to the next, in pixels.
 */
function hangPack(sd: Float32Array, w: number, h: number, p: number): { dots: number[]; voids: number[] } {
  const inset = 0.47 * p, data = new Uint8ClampedArray(w * h);
  for (let i = 0; i < data.length; i++) data[i] = 127.5 + (-sd[i] - inset) * 30;
  const xs: number[] = [], ys: number[] = [], edge: number[] = [];
  const near = new Float32Array(w * h).fill(9 * p);
  const reach = Math.ceil(p * 1.6);
  const spread = (x: number, y: number) => {
    const i0 = Math.max(0, Math.floor(x) - reach), i1 = Math.min(w - 1, Math.floor(x) + reach), j0 = Math.max(0, Math.floor(y) - reach), j1 = Math.min(h - 1, Math.floor(y) + reach);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const dx = i + 0.5 - x, dy = j + 0.5 - y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < near[j * w + i]) near[j * w + i] = d;
    }
  };
  const take = (x: number, y: number, rim: number) => { xs.push(x); ys.push(y); edge.push(rim); spread(x, y); };
  const gap = (x: number, y: number) => {
    let best = 9 * p;
    for (let k = xs.length - 1; k >= 0; k--) { const dx = xs[k] - x, dy = ys[k] - y, d = dx * dx + dy * dy; if (d < best * best) best = Math.sqrt(d); }
    return best;
  };
  for (const { points: q, area } of trace({ data, width: w, height: h }, 0.3)) {
    if (area < 0.02 * p * p) continue;
    const n = q.length / 2, at = (i: number) => [q[((i + n) % n) * 2], q[((i + n) % n) * 2 + 1]];
    const run = [0];
    for (let i = 1; i <= n; i++) { const [a, b] = at(i - 1), [c, d] = at(i); run.push(run[i - 1] + Math.hypot(c - a, d - b)); }
    const whole = run[n];
    const along = (s: number): [number, number] => {
      s = ((s % whole) + whole) % whole;
      let lo = 0, hi = n;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (run[m] <= s) lo = m; else hi = m; }
      const k = (s - run[lo]) / (run[lo + 1] - run[lo] || 1), [a, b] = at(lo), [c, d] = at(lo + 1);
      return [a + (c - a) * k, b + (d - b) * k];
    };
    /* corners: where the outline turns by a third of a right angle or more within half a sphere */
    const corners: number[] = [], ell = p * 0.45, turn: number[] = [];
    for (let i = 0; i < n; i++) {
      const [x, y] = at(i), [a, b] = along(run[i] - ell), [c, d] = along(run[i] + ell);
      turn.push(Math.abs(Math.atan2((x - a) * (d - y) - (y - b) * (c - x), (x - a) * (c - x) + (y - b) * (d - y))));
    }
    for (let i = 0; i < n; i++) {
      if (turn[i] < 0.75) continue;
      let top = true;
      for (let j = 1; j < n && top; j++) {
        for (const s of [1, -1]) {
          const m = (i + s * j + n * 4) % n, far = Math.min(Math.abs(run[m] - run[i]), whole - Math.abs(run[m] - run[i]));
          if (far < p * 0.6 && (turn[m] > turn[i] || (turn[m] === turn[i] && m < i))) top = false;
        }
        if (j > 12) break;
      }
      if (top) corners.push(run[i]);
    }
    if (!corners.length) corners.push(0);
    corners.forEach((from, k) => {
      const to = k + 1 < corners.length ? corners[k + 1] : corners[0] + whole, len = to - from, m = Math.max(1, Math.round(len / p));
      for (let i = 0; i < m; i++) { const [x, y] = along(from + (len * i) / m); if (gap(x, y) > 0.7 * p) take(x, y, 1); }
    });
  }
  /* inwards, nearest to the contour first */
  const inner: number[] = [], thin: number[] = [];
  for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
    const n = j * w + i, d = -sd[n];
    if (d > inset + 0.55 * p) inner.push(n);
    else if (d > 0.045 * p && d >= -sd[n - 1] - 0.05 && d >= -sd[n + 1] - 0.05 || (d > 0.045 * p && d >= -sd[n - w] - 0.05 && d >= -sd[n + w] - 0.05)) thin.push(n);
  }
  inner.sort((a, b) => sd[b] - sd[a]);
  for (let round = 0; round < 6; round++) {
    let got = 0;
    for (const n of inner) if (near[n] >= 0.9 * p && (near[n] <= 1.12 * p || round > 3)) { take((n % w) + 0.5, Math.floor(n / w) + 0.5, 0); got++; }
    if (!got && round > 3) break;
  }
  /* strokes too thin for a contour of their own get one row along their middle */
  thin.sort((a, b) => near[a] - near[b]);
  for (let round = 0; round < 3; round++) for (const n of thin) if (near[n] >= 0.92 * p && (near[n] < 1.3 * p || round > 1)) take((n % w) + 0.5, Math.floor(n / w) + 0.5, 2);

  const N = xs.length, cw = Math.ceil(w / p) + 1, ch = Math.ceil(h / p) + 1, head = new Int32Array(cw * ch), next = new Int32Array(N);
  const field = (x: number, y: number) => {
    const a = clamp(x - 0.5, 0, w - 1.001), b = clamp(y - 0.5, 0, h - 1.001), i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, n = j * w + i;
    return (sd[n] * (1 - s) + sd[n + 1] * s) * (1 - t) + (sd[n + w] * (1 - s) + sd[n + w + 1] * s) * t;
  };
  for (let round = 0; round < 40; round++) {
    head.fill(-1);
    for (let i = 0; i < N; i++) { const c = Math.floor(ys[i] / p) * cw + Math.floor(xs[i] / p); next[i] = head[c]; head[c] = i; }
    for (let i = 0; i < N; i++) {
      if (edge[i]) continue;
      let fx = 0, fy = 0;
      const cx = Math.floor(xs[i] / p), cy = Math.floor(ys[i] / p);
      for (let b = Math.max(0, cy - 1); b <= Math.min(ch - 1, cy + 1); b++) for (let a = Math.max(0, cx - 1); a <= Math.min(cw - 1, cx + 1); a++) {
        for (let k = head[b * cw + a]; k >= 0; k = next[k]) {
          const dx = xs[i] - xs[k], dy = ys[i] - ys[k], d = Math.sqrt(dx * dx + dy * dy);
          if (k === i || d > 1.12 * p || d < 1e-6) continue;
          const push = ((1.12 * p - d) / d) * 0.22;
          fx += dx * push; fy += dy * push;
        }
      }
      xs[i] += fx; ys[i] += fy;
      const over = field(xs[i], ys[i]) + inset;
      if (over > 0) { const e = 0.7, gx = field(xs[i] + e, ys[i]) - field(xs[i] - e, ys[i]), gy = field(xs[i], ys[i] + e) - field(xs[i], ys[i] - e), l = Math.hypot(gx, gy) || 1; xs[i] -= (gx / l) * over; ys[i] -= (gy / l) * over; }
    }
  }
  const out: number[] = [];
  for (let i = 0; i < N; i++) out.push(xs[i], ys[i]);
  /* what is still open, widest first: places for spheres to look out from behind the others */
  near.fill(9 * p);
  for (let i = 0; i < N; i++) spread(xs[i], ys[i]);
  const open: number[] = [], voids: number[] = [];
  for (let n = 0; n < sd.length; n++) if (-sd[n] > 0.4 * p && near[n] > 0.6 * p) open.push(n);
  for (let k = 0; k < 60; k++) {
    let best = -1, wide = 0.6 * p;
    for (const n of open) if (near[n] > wide) { wide = near[n]; best = n; }
    if (best < 0) break;
    voids.push((best % w) + 0.5, Math.floor(best / w) + 0.5);
    spread((best % w) + 0.5, Math.floor(best / w) + 0.5);
  }
  return { dots: out, voids };
}

function hangRig(width: number, height: number, o: HangSet): HangRig {
  const aspect = width / height, tall = aspect < 0.92;
  /* The frame at the word, in metres: always the same amount of hall. */
  const area = 5.6, wide = area * Math.sqrt(aspect), high = area / Math.sqrt(aspect);
  const foot = -0.16 * high - (tall ? 0.45 : 0);
  const low = tall ? 0.6 : 0.34, room = { wide: wide * (tall ? 0.91 : 0.92), tall: Math.min(high * 0.69, foot + high * 0.94 - low) };

  /* The last full stop is the red sphere, so the text gives up its own. */
  const said = o.text.trim().replace(/[.。．·]+$/, ''), ring = !said.replace(/\s/g, '');
  let press: HangPress | null = null, best = 0;
  if (!ring) for (const lines of hangBreaks(said, tall)) {
    const c = hangCompose(lines, o.font), s = Math.min(room.wide / c.wide, room.tall / c.tall);
    if (s > best * (lines.length > 1 && !/\s/.test(said) && ![...said].some(isCjk) ? 1.5 : 1.04)) { best = s; press = c; }
  }
  const block = press ?? { lines: [], wide: 100, tall: 100, dot: { x: 50, y: 50 }, stem: 20 };
  if (!press) best = Math.min(room.wide, room.tall) / 100;
  best = Math.min(best, (room.tall * 0.9) / 60);

  const scale = Math.sqrt(190000 / (block.wide * block.tall)), pad = 6;
  const w = Math.ceil(block.wide * scale) + pad * 2, h = Math.ceil(block.tall * scale) + pad * 2;
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.font = fontAt(o.font, 100 * scale);
  ctx.fillStyle = ctx.strokeStyle = '#fff';
  for (const l of block.lines) {
    const set = layoutText(l.text, { font: o.font, size: 100 * scale });
    for (const g of set.glyphs) ctx.fillText(g.ch, pad + l.x * scale + g.x, pad + l.y * scale);
  }
  if (ring) { ctx.lineWidth = 17 * scale; ctx.beginPath(); ctx.arc(w / 2, h / 2, 41 * scale, 0, 7); ctx.stroke(); }
  const rgba = ctx.getImageData(0, 0, w, h).data, ink = new Uint8ClampedArray(w * h);
  let inked = 0; // px²
  for (let i = 0; i < ink.length; i++) { ink[i] = rgba[i * 4 + 3]; inked += ink[i] / 255; }
  const sd = distanceField({ data: ink, width: w, height: h });

  let p = Math.sqrt(inked / o.count / 0.93), dots: number[] = [], voids: number[] = [];
  for (let k = 0; k < 3; k++) {
    p = clamp(p, 4, Math.max(w, h) / 6);
    ({ dots, voids } = hangPack(sd, w, h, p));
    const n = dots.length / 2;
    if (!n || Math.abs(n / o.count - 1) < 0.06) break;
    p *= Math.sqrt(n / o.count);
  }
  if (!dots.length) dots = [w / 2, h / 2];

  /* pixels to metres */
  const m = best / scale, step = p * m, r = 0.475 * step;
  const blockW = w * m, D = (high / 2) / (tall ? 0.33 : 0.235);
  const eye: [number, number, number] = [0, 1.75, D];
  const X = (x: number) => x * m - blockW / 2, Y = (y: number) => low + (h - pad - y) * m;
  const lead = clamp(block.stem * best * 0.5, 1.15 * step, 2.3 * step);
  const dot = ring ? { x: 0, y: Y(h / 2) } : { x: X(pad + block.dot.x * scale), y: Y(pad + block.dot.y * scale) - block.stem * best * 0.5 + lead };

  const next = stream(o.seed * 131 + 7), N = dots.length / 2;
  const span = Math.max(blockW, 1.2), half = span / 2;
  /* a grid as wide as the word, and one rail for the red sphere alone, in front of all the others */
  const C = Math.max(3, Math.round(Math.sqrt(N / (0.5 * o.depth)))), g = span / (C - 1), R = Math.max(3, Math.ceil(N / C)), total = C * R, count = total + 1;

  /* Every rail place needs a sphere: those left over fill the gaps, and the last few hide exactly behind another one. */
  const list = Array.from({ length: N }, (_, i) => [X(dots[i * 2]), Y(dots[i * 2 + 1])]);
  for (let k = 0; k < voids.length && list.length < total; k += 2) list.push([X(voids[k]), Y(voids[k + 1])]);
  while (list.length < total) list.push(list[Math.floor(next() * N)].slice());
  list.sort((a, b) => a[0] - b[0]);

  const rig: HangRig = {
    count, r, lead, columns: C, halfX: half, halfZ: ((R - 1) / 2) * g,
    gx: new Float32Array(count), gz: new Float32Array(count), wx: new Float32Array(count), wy: new Float32Array(count),
    near: new Uint16Array(count * 4), column: new Float32Array(count),
    frame: { wide, tall: high, foot }, eye, top: Y(pad),
  };
  /** Where a sphere on rail z has to hang to be seen at (x, y) on the word. */
  const place = (i: number, x: number, y: number, z: number) => {
    const k = (D - z) / D;
    rig.wx[i] = x * k;
    rig.wy[i] = Math.max(r * 1.5, eye[1] + (y - eye[1]) * k);
  };
  const Z = (k: number) => (k - (R - 1) / 2) * g;
  const site = new Int32Array(C * R).fill(-1);
  const solo = Z(R - 1) + lead + r + g * 0.8;
  rig.gx[0] = -half * 0.5; rig.gz[0] = solo;
  place(0, dot.x, dot.y, solo);
  /* Rail by rail nobody overtakes anybody, so no wire ever crosses another. Who gets which rail is dealt out so that neighbours in the word are far apart in depth, and no wire runs through a sphere of its own rail. */
  const lastX = new Float32Array(R * 2).fill(-99), lastY = new Float32Array(R * 2);
  let used = 0, made = 1;
  for (let c = 0; c < C; c++) {
    const rails = Array.from({ length: R }, (_, k) => k), group = list.slice(used, used + R);
    used += R;
    group.sort((a, b) => a[1] - b[1]);
    const shift = Math.floor(next() * rails.length);
    let free = rails.slice();
    group.forEach(([x, y], i) => {
      const wish = rails[(Math.floor(((i * 0.6180339887) % 1) * rails.length) + shift) % rails.length];
      let pickK = free[0], cost = 1e9;
      for (const k of free) {
        let c1 = Math.abs(k - wish) / R + next() * 0.15;
        for (const s of [0, 1]) {
          const dx = Math.abs(x - lastX[k * 2 + s]), dy = Math.abs(y - lastY[k * 2 + s]);
          if (dx < 2.1 * r && dy < 2.1 * r) c1 += 20; else if (dx < 1.15 * r) c1 += 4;
        }
        if (c1 < cost) { cost = c1; pickK = k; }
      }
      free = free.filter((k) => k !== pickK);
      lastX[pickK * 2 + 1] = lastX[pickK * 2]; lastY[pickK * 2 + 1] = lastY[pickK * 2];
      lastX[pickK * 2] = x; lastY[pickK * 2] = y;
      rig.gx[made] = c * g - half; rig.gz[made] = Z(pickK); rig.column[made] = c;
      place(made, x, y, Z(pickK));
      site[c * R + pickK] = made++;
    });
  }
  const nearest = clamp(Math.round((rig.gx[0] + half) / g), 0, C - 1);
  rig.near.set([0, 0, site[nearest * R + R - 1], 0], 0);
  for (let c = 0; c < C; c++) for (let k = 0; k < R; k++) {
    const i = site[c * R + k], to = (a: number, b: number) => (a < 0 || b < 0 || a >= C || b >= R ? i : site[a * R + b]);
    rig.near.set([to(c - 1, k), to(c + 1, k), to(c, k - 1), k === R - 1 && c === nearest ? 0 : to(c, k + 1)], i * 4);
  }
  return rig;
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

/* ================================================================================= pieces/hang */

/**
 * Hang: a thousand steel spheres on wires in a dark hall, every one on its own winch. They move as one body until they
 * come apart; then there is one point in the room from which the pieces are a word, and the camera walks there.
 */
const hangParams = {
  text: text('HANG ON', '文字', { max: 40, multiline: true, hint: '可換行；句尾的句點就是紅球' }),
  font: font('900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  count: num(1150, '球數', { min: 400, max: 1500, step: 10, unit: '顆', hint: '越多筆畫越細緻' }),
  depth: num(1, '縱深', { min: 0.5, max: 1.6, unit: '×', hint: '前後排開多遠；越深，離開正面時字散得越快' }),
  steel: color('#d6d8da', '鋼球顏色'),
  red: color('#f0240a', '領頭球顏色'),
  stone: color('#656564', '混凝土顏色', { hint: '深色是夜裡的廠房，淺色是白天的展廳' }),
  ahead: num(0.22, '領先', { min: 0, max: 0.6, unit: '秒', hint: '紅球比其他球早多少動作' }),
  swell: num(1, '起伏', { min: 0, max: 1.6, unit: '×' }),
  stretch: num(1, '鋼索彈性', { min: 0.2, max: 2.5, step: 0.05, unit: '×', hint: '低：硬停；高：煞住後多彈幾下' }),
  light: num(0, '日光方向', { min: -1, max: 1, hint: '影子往左或往右拉長' }),
  polish: num(0.7, '地面拋光', { min: 0, max: 1 }),
  focus: num(0.5, '景深', { min: 0, max: 1, hint: '0 = 全部清楚' }),
};
type HangOptions = Values<typeof hangParams>;

function hangScore(_: HangOptions, units: number): Score {
  const go = 1.7, stand = 3.3, face = 3.75, hold = 5.75, end = 8.5, n = Math.max(1, units - 1);
  return {
    tracks: {
      swell: { label: '起伏幅度', count: 1, keys: [{ t: 0, v: 1, e: 'linear' }, { t: 0.7, v: 1, e: curves.swing }, { t: go, v: 1.35 }] },
      hoist: { label: '絞盤', each: 0.75 / n, keys: [{ t: go - 0.2, v: 0, e: [0.4, 0, 0.7, 0.4] }, { t: go, v: -0.07, e: [0.5, 0, 0.12, 1] }, { t: go + 1.05, v: 1 }] },
      trim: { label: '收攏', count: 1, keys: [{ t: stand - 0.15, v: 0, e: [0.6, 0, 0.5, 1] }, { t: face - 0.05, v: 1 }] },
      slide: { label: '滑車', each: 0.7 / n, keys: [{ t: go, v: 0, e: curves.swing }, { t: go + 1.0, v: 1 }] },
      solo: { label: '紅球滑車', count: 1, keys: [{ t: go, v: 0, e: [0.5, 0, 0.25, 1] }, { t: go + 1.75, v: 1 }] },
      orbit: { label: '鏡頭繞行', count: 1, unit: '°', keys: [
        { t: 0, v: -38, e: 'linear' }, { t: go - 0.2, v: -46, e: [0.45, 0.1, 0.5, 0.75] }, { t: stand, v: -25, e: [0.3, 0.3, 0.14, 1] }, { t: face + 0.3, v: 0.35, e: 'linear' }, { t: hold, v: -0.7, e: curves.swing }, { t: end, v: -38 },
      ] },
      dolly: { label: '鏡頭距離', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: go - 0.2, v: 0.04, e: curves.swing }, { t: face, v: 1, e: 'linear' }, { t: hold + 0.5, v: 0.97, e: curves.swing }, { t: end, v: 0 },
      ] },
      sun: { label: '日光', count: 1, keys: [{ t: 0, v: 0.6, e: 'linear' }, { t: stand, v: 0.45, e: [0.6, 0, 0.3, 1] }, { t: face + 0.45, v: 0.72, e: 'linear' }, { t: hold, v: 0.8, e: curves.swing }, { t: end, v: 0.6 }] },
      gate: { label: '開門', count: 1, keys: [{ t: stand + 0.25, v: 0, e: [0.45, 0, 0.5, 1] }, { t: face + 0.35, v: 1.2, e: curves.swing }, { t: face + 0.95, v: 1, e: 'linear' }, { t: hold + 1.35, v: 1, e: curves.swing }, { t: end - 0.4, v: 0 }] },
      drop: { label: '鬆開', each: 0.02, keys: [{ t: hold + 0.06, v: 0, e: 'hold' }, { t: hold + 0.08, v: 1 }] },
      back: { label: '滑車歸位', each: 0.35 / n, keys: [{ t: hold + 0.85, v: 0, e: curves.swing }, { t: hold + 1.6, v: 1 }] },
      rise: { label: '升起', each: 0.6 / n, keys: [{ t: hold + 1.2, v: 0, e: [0.55, 0, 0.2, 1] }, { t: end - 0.75, v: 1 }] },
    },
    marks: [{ t: go, label: '散開' }, { t: stand, label: '收攏' }, { t: face, label: '正面' }, { t: hold + 0.07, label: '鬆開' }, { t: hold + 0.85, label: '接住' }],
    hold,
    end,
  };
}

/** Towards the tall gate behind the visitor's left shoulder. */
const HANG_GATE = [-0.48, 0.52, 0.7065];

interface HangView { eye: number[]; r: number[]; f: number[]; lens: number[]; far: number }

/** Worn concrete: large clouds in the first channel, fine grain in the second. Joins up with itself on all sides. */
function hangGrit(n: number): Uint8Array {
  const out = new Uint8Array(n * n * 4);
  const layer = (cells: number, k: number, x: number, y: number) => {
    const u = (x / n) * cells, v = (y / n) * cells, i = Math.floor(u), j = Math.floor(v), s = smooth(0, 1, u - i), t = smooth(0, 1, v - j);
    const h = (a: number, b: number) => hash(a % cells, b % cells, k);
    return mix(mix(h(i, j), h(i + 1, j), s), mix(h(i, j + 1), h(i + 1, j + 1), s), t);
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const q = (y * n + x) * 4;
    out[q] = 255 * (0.45 * layer(6, 1, x, y) + 0.3 * layer(13, 2, x, y) + 0.17 * layer(31, 3, x, y) + 0.08 * layer(83, 4, x, y));
    out[q + 1] = 255 * (0.4 * layer(23, 5, x, y) + 0.35 * layer(61, 6, x, y) + 0.25 * hash(x, y, 7));
    out[q + 3] = 255;
  }
  return out;
}

function hangMount(host: Host<HangOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const hall = g.program(quadVert, hangHallFrag), bead = g.program(hangBeadVert, hangBeadFrag), wire = g.program(hangWireVert, hangWireFrag), shadow = g.program(hangShadeVert, hangShadeFrag);
  const shade = g.target(8, 8), twin = g.target(8, 8);
  const grit = g.texture({ data: hangGrit(256), width: 256, height: 256, channels: 4 }, { repeat: true, mipmap: true });

  const corners = gl.createBuffer()!, stream = gl.createBuffer()!;
  let vao: WebGLVertexArrayObject | null = null;
  let rig: HangRig | null = null, drive: HangDrive | null = null, sim: Sim<HangHand> | null = null;
  let made = 0, key = '';
  let now: HangPose, before: HangPose, after: HangPose;
  let data = new Float32Array(0), odd = new Float32Array(0);
  let far = new Float32Array(0), order = new Uint16Array(0);
  const bins = new Uint32Array(2049);

  /** Verticals stay vertical: the camera never tips, it shifts its lens. */
  const view = (t: number, step: number): HangView => {
    const s = host.score, v = at(s, 'dolly', t), yaw = (at(s, 'orbit', t) * Math.PI) / 180 + step, { frame, eye } = rig!;
    const tall = frame.tall > frame.wide, D = eye[2];
    const dist = mix(D * (tall ? 0.72 : 0.74), D, v), up = mix(drive!.mean + (tall ? 1.35 : 1.15), eye[1], v), aim = mix(drive!.mean + (tall ? 0.6 : -0.08), frame.foot + frame.tall / 2, v);
    const sy = Math.sin(yaw), cy = Math.cos(yaw), ly = D / (frame.tall / 2);
    return { eye: [sy * dist, up, cy * dist], r: [cy, 0, -sy], f: [-sy, 0, -cy], lens: [(ly * frame.tall) / frame.wide, ly, (-(aim - up) / dist) * ly, HANG_CEILING], far: dist };
  };
  const ray = (x: number, y: number, t: number, step: number): HangRay => {
    const c = view(t, step), a = (x * 2 - 1) / c.lens[0], b = (1 - y * 2 - c.lens[2]) / c.lens[1], d = [c.f[0] + c.r[0] * a, b, c.f[2] + c.r[2] * a], l = Math.hypot(d[0], d[1], d[2]);
    return { eye: c.eye, f: c.f, r: c.r, d: d.map((k) => k / l) };
  };

  function build() {
    const o = host.opts;
    rig = hangRig(host.width, host.height, { text: o.text, font: o.font, count: o.count, depth: o.depth, seed: o.seed });
    made++;
    const n = rig!.count;
    now = hangPose(n); before = hangPose(n); after = hangPose(n);
    data = new Float32Array(n * 12);
    far = new Float32Array(n); order = new Uint16Array(n);
    odd = Float32Array.from({ length: n }, (_, i) => (Math.sin(i * 12.9898 + o.seed) * 43758.5453) % 1).map(Math.abs);
    if (!vao) {
      vao = gl.createVertexArray()!;
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, corners);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      for (const k of [1, 2, 3]) { gl.enableVertexAttribArray(k); gl.vertexAttribDivisor(k, 1); }
      gl.bindVertexArray(null);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, stream);
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  }
  function wake() {
    const o = host.opts, s = host.score, k = JSON.stringify([made, o.swell, o.stretch, o.ahead, o.seed, s.hold, s.end, s.tracks]);
    if (k === key) return;
    key = k;
    drive = hangDrive(rig!, s, { swell: o.swell, stretch: o.stretch, ahead: o.ahead, seed: o.seed });
    sim = new Sim<HangHand>({ dt: HANG_DT, every: 40, ...hangHand(rig!, drive, ray, (t) => (leaving ? t : Math.min(t, host.score.hold))) }, host.input);
  }
  let leaving = true;

  /** Draws spheres or wires, those from `first` on. Twelve numbers each, in the order of the last sort. */
  const some = (first: number, n: number) => {
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, stream);
    for (const k of [0, 1, 2]) gl.vertexAttribPointer(k + 1, 4, gl.FLOAT, false, 48, first * 48 + k * 16);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
    gl.bindVertexArray(null);
  };
  /** Far to near, so that every edge and every hair lies over what is behind it. */
  function sort(c: HangView) {
    const n = rig!.count, p = now.at;
    let lo = 1e9, hi = -1e9;
    for (let i = 0; i < n; i++) { far[i] = p[i * 3] * c.f[0] + p[i * 3 + 2] * c.f[2]; const d = far[i]; if (d < lo) lo = d; if (d > hi) hi = d; }
    const k = 2047 / (hi - lo || 1);
    bins.fill(0);
    for (let i = 0; i < n; i++) bins[Math.floor((hi - far[i]) * k) + 1]++;
    for (let b = 1; b < bins.length; b++) bins[b] += bins[b - 1];
    for (let i = 0; i < n; i++) order[bins[Math.floor((hi - far[i]) * k)]++] = i;
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!rig || ['*', 'size', 'font', 'text', 'seed', 'count', 'depth'].some((k) => changed.has(k))) build();
      return rig!.columns;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, quality }) {
      const { opts: o, score: s } = host;
      wake();
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold); }
      const hand = sim!.at(clock), open = 0.5 / 24, n = rig!.count, lead = clock - Math.floor(clock / HANG_DT + 1e-6) * HANG_DT;
      drive!.pose(t, now); drive!.pose(Math.max(0, t - open / 2), before); drive!.pose(Math.min(s.end, t + open / 2), after);
      const { u, v } = hand;
      if (hand.awake) for (let j = 0; j < n * 3; j++) now.at[j] += u[j] + v[j] * lead;
      const c = view(t, hand.step + hand.pace * lead), W = g.canvas.width, H = g.canvas.height;
      sort(c);
      const ends = 1 / Math.max(1e-3, Math.min(s.end, t + open / 2) - Math.max(0, t - open / 2)) * open;
      for (let k = 0; k < n; k++) {
        const i = order[k], j = i * 3, q = k * 12;
        data[q] = now.at[j]; data[q + 1] = now.at[j + 1]; data[q + 2] = now.at[j + 2]; data[q + 3] = i ? rig!.r : rig!.lead;
        for (let a = 0; a < 3; a++) data[q + 4 + a] = (after.at[j + a] - before.at[j + a]) * ends + (hand.awake ? v[j + a] * open : 0);
        data[q + 7] = i ? 0 : 1;
        data[q + 8] = now.lean[i] - (hand.awake ? u[j] : 0); data[q + 9] = now.pulse[i]; data[q + 10] = now.hit[i]; data[q + 11] = odd[i];
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, stream);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);

      const sun = [-0.66 - 0.25 * o.light, 0.62, -0.34 + 0.34 * o.light], l = Math.hypot(...sun), toSun = sun.map((k) => k / l);
      const stone = linear(o.stone).slice(0, 3), pale = Math.min(6, (stone[0] + stone[1] + stone[2]) / 0.39);
      const stands = smooth(0.85, 1, at(s, 'dolly', t)) * (1 - smooth(s.hold, s.hold + 0.2, t));
      const gate = at(s, 'gate', t);
      const day = Math.max(0, at(s, 'sun', t)), light = { toSun, power: [4.3 + 1.6 * day, 2.6 * day, 2.4, pale], gate: [...HANG_GATE, gate * mix(1, 0.2, smooth(1.5, 5, pale))], leaf: [mix(-rig!.halfX - 1.6, rig!.halfX + rig!.frame.tall * 0.4 + 1.6, Math.min(1, gate)), Math.min(1, gate)] };
      const drift = 5, ground = [-rig!.halfX - 1, -rig!.halfZ - 1.2, rig!.halfX * 2 + 2 + drift, rig!.halfZ * 2 + 2.4 + drift];
      const size = quality > 0.75 ? 768 : 448;
      g.resize(shade, size, size);
      gl.disable(gl.DEPTH_TEST);
      g.begin(shade, [1, 1, 1, 1]);
      g.blend('over');
      gl.colorMask(true, false, false, true);
      shadow.use({ toSun, ground, grain: ground[3] / size });
      some(0, n);
      if (gate > 0.01) { gl.colorMask(false, true, false, true); shadow.use({ toSun: HANG_GATE }); some(0, n); }
      gl.colorMask(true, true, true, true);

      const reds = linear(o.red).slice(0, 3), steel = linear(o.steel).slice(0, 3);
      const focus = mix((now.at[0] - c.eye[0]) * c.f[0] + (now.at[2] - c.eye[2]) * c.f[2], c.far, clamp(at(s, 'dolly', t)));
      const lensPx = o.focus * 0.055 * H;
      const look = {
        ...light, eye: c.eye, camR: c.r, camF: c.f, lens: c.lens, steel, red: reds, air: stone.map((k) => k * 0.025 * pale), thin: 0.018, title: [rig!.top, stands * mix(1, 0.45, smooth(1.5, 5, pale)), rig!.eye[2]],
        lead: [now.at[0], now.at[1], now.at[2], rig!.lead], crowd: [drive!.mean, 0.85 - 0.6 * at(s, 'dolly', t)],
      };
      const tw = Math.ceil(W * 0.4), th = Math.ceil(H * 0.4);
      g.resize(twin, tw, th);
      g.begin(twin, [0, 0, 0, 0]);
      const horizon = clamp((c.lens[2] * 0.5 + 0.5) * th + 1, 0, th);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, tw, Math.max(1, Math.round(horizon)));
      bead.use({ ...look, haze: (0.0016 + 0.005 * stands) * th, view: [tw, th, -1], focus: [focus, lensPx * 0.4] });
      some(0, n);
      gl.disable(gl.SCISSOR_TEST);

      g.blend('off');
      g.begin(null);
      hall.use({ ...light, eye: c.eye, camR: c.r, camF: c.f, lens: c.lens, view: [W, H, 1], shade, twin, grit, ground, air: look.air, stone, polish: o.polish, thin: look.thin });
      g.draw();
      g.blend('over');
      /* slice by slice from the back, so that wires and spheres cover each other as they should */
      const front = { ...look, haze: 0, view: [W, H, 1], focus: [focus, lensPx] }, slices = 20;
      for (let k = 0; k < slices; k++) {
        const from = Math.floor((n * k) / slices), many = Math.floor((n * (k + 1)) / slices) - from;
        if (!many) continue;
        wire.use(k ? {} : front); some(from, many);
        bead.use(k ? {} : front); some(from, many);
      }
      g.blend('off');
    },
    dispose() {
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(corners);
      gl.deleteBuffer(stream);
      g.dispose();
    },
  };
}

const hang = define({
  id: 'hang',
  params: hangParams,
  score: hangScore,
  mount: hangMount,
  poster: 0.8,
  ratio: 0.66,
  interactive: 'press',
  settle: 3,
  say: (o) => o.text.replace(/\s+/g, ' ').trim(),
});

export type { Piece, ScoreEdit, Key, Ease };
export { hang };
