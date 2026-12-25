/**
 * 散景  Bokeh
 * 兩塊燈泡招牌一前一後，什麼都沒動，只有焦點走過去。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@900&display=swap">
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { bokeh } from './bokeh';
 *   const piece = bokeh('#stage', { near: 'NEAR', far: 'FAR', font: '900 "Inter Tight", sans-serif' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 bokeh.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={bokeh} style={{ height: 480 }} />，選項寫成屬性。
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
 * 軌道　focus 對焦環、iris 光圈葉片、camera 機位、breath 曝光
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 一到五個字母、一到兩個中文字最有份量，太長會自動換行。直式畫面裡，前面的字在下，後面的字在上。
 * · 每顆燈泡從頭到尾都在，失焦時光量不變，只是攤開；紅燈在兩個字的正中間，焦點走到一半時最清楚。
 * · 不含退場時停在後面的字；含退場時縮小光圈，兩個字一起清楚，再回到前面的字。
 * · 畫面是一整個暗房間，沒有透明底；要疊在影片上，用「濾色」混合。
 * · 光斑大小由光圈與前後距離決定；燈距越小燈泡越多，太密時會自動放寬。
 *
 * 選項
 *   near         'NEAR'                文字，最多 30 字          前面的字
 *   far          'FAR'                 文字，最多 30 字          後面的字
 *   font         字重與字體名稱                                  字體
 *                '800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   bulb         '#ffeeda'             顏色                      燈光顏色
 *   mark         '#f0240a'             顏色或 'transparent'      中間那盞燈：在兩個字的正中間，焦點走到一半時最清楚
 *   ground       '#050505'             顏色                      暗處
 *   pitch        2.7                   1.6–5 %                   燈距：燈泡與燈泡的間隔，相對於畫面
 *   wear         0.5                   0–1                       老舊：不亮和偏暗的燈泡有多少
 *   air          5                     0–12                      路燈：從鏡頭前一路排到遠處的那一列燈
 *   floor        0.5                   0–1                       地面反光
 *   aperture     2.2                   1.2–8 f/                  光圈：越小，光斑越大
 *   gap          1.6                   0.3–6 m                   前後距離：後面的字離前面的字多遠
 *   blades       '0'                   0 | 7 | 9                 光圈形狀
 *   drift        0.5                   0–1                       機位移動：兩個字因為距離不同而錯開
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

/** The largest size at which the text fits a box, wrapping allowed. */
function fitText(source: string, spec: Omit<TextSpec, 'size' | 'width'>, box: { width: number; height: number; max?: number; wrap?: boolean }): TextBlock {
  let lo = 4;
  let hi = box.max ?? Math.max(box.width, box.height) * 1.5;
  const tryAt = (size: number) => layoutText(source, { ...spec, size, width: box.wrap === false ? undefined : box.width });
  const words = (b: TextBlock) => b.lines.every((l) => l.w <= box.width + 0.5);
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    const b = tryAt(mid);
    if (b.height <= box.height && words(b)) lo = mid;
    else hi = mid;
  }
  return tryAt(lo);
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

/* ======================================================================== pieces/bokeh/shaders */

/**
 * One bulb, thrown out of focus. The aperture smears it into a disc of radius c; the light it had is
 * spread over that disc and none is lost, so the same bulb is a white globe or a faint wide coin.
 */
const bokehLampVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 lamp;   // x, y, depth, brightness
layout(location = 2) in vec2 kind;   // colour temperature, size
uniform vec2 view, shift;
uniform vec4 lens;                   // blur at depth 0 (signed, px), blur per unit of depth, bulb radius, size of the picture
uniform vec3 hue;
uniform float res, depth, open;
out vec2 at, field;
out vec3 disc;                       // disc radius, bulb radius, side of the focus (1 behind, 0 in front)
out vec3 light;
void main() {
  float c = lens.x + lamp.z * lens.y, r = lens.z * kind.y, shown = max(r, 0.75 * res);
  vec2 p = lamp.xy * lens.w + shift * (1.0 + lamp.z * depth);
  float reach = abs(c) + shown + 1.5 * res;
  at = corner * reach;
  p += at;
  field = p / length(view);
  disc = vec3(abs(c), shown, step(0.0, c));
  // From white to light amber and no further.
  vec3 tint = hue * mix(vec3(1.0, 1.0, 1.0), vec3(1.0, 0.8, 0.6), kind.x * kind.x);
  light = tint * lamp.w * (1.0 + open * abs(c)) * r * r / max(shown * shown, c * c);
  gl_Position = vec4(p / view, 0.0, 1.0);
}`;

const bokehLampFrag = `#version 300 es
precision highp float;
in vec2 at, field;
in vec3 disc, light;
uniform float res, blades, core;
uniform vec3 filament;
out vec4 o;
void main() {
  vec2 p = at;
  float c = max(disc.x, 0.001);
  if (blades > 2.5 && c > 2.0) {
    // Curved blades: halfway between the polygon and its circle.
    float s = 6.28318 / blades, a = mod(atan(p.y, p.x) + 0.3, s) - s * 0.5;
    p *= mix(1.0, cos(a) / cos(s * 0.25), 0.86);
  }
  float d = length(p), big = max(c, disc.y);
  // A disc of radius c smeared over a globe of radius r: full inside, gone at c + r.
  float less = min(disc.y, c), w = max(2.0 * less, 1.4 * res);
  float k = smoothstep(0.0, 1.0, (big + max(less, 0.6 * res) - d) / w);
  float r = clamp(d / c, 0.0, 1.0);
  // The lens piles light on the rim behind the focus and in the middle in front of it; the polish of
  // an aspherical element leaves faint rings.
  float behind = 0.76 + 0.26 * r * r + 0.75 * smoothstep(0.86, 0.985, r), before = 1.14 - 0.34 * r * r;
  float ring = 1.0 + 0.02 * sin(r * r * 46.0) * (1.0 - r * 0.5);
  float profile = mix(before, behind, disc.z) * ring;
  // Towards the corners the barrel cuts the far side of the pupil: cat's eyes.
  float barrel = length(at / c - field * 0.7) - 1.03 + dot(field, field) * 0.1;
  profile *= 1.0 - smoothstep(-0.03 - res / c, 0.03 + res / c, barrel);
  // A sharp bulb is a globe: a hot filament, and glass that glows less towards its edge.
  float soft = d / big;
  k *= mix(0.35 + 2.6 * exp(-7.0 * soft * soft), profile, smoothstep(0.6, 3.0, c / disc.y));
  // Coloured glass, white filament: it shows only while the lamp itself is sharp.
  float burn = core * smoothstep(0.95, 0.35, d / disc.y) * smoothstep(1.2, 0.3, c / disc.y);
  o = vec4(mix(light, vec3(max(light.r, max(light.g, light.b))) * filament, burn) * k, 1.0);
}`;

/** Every bulb throws a pool of light on the metal behind it. Baked once per word. */
const bokehPoolVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 lamp;
uniform vec4 rect;
uniform float pitch;
out vec2 at;
out float power;
void main() {
  at = corner * 4.0;
  power = min(lamp.w, 3.0);
  gl_Position = vec4((lamp.xy + at * pitch - rect.xy) / (rect.zw - rect.xy) * 2.0 - 1.0, 0.0, 1.0);
}`;
const bokehPoolFrag = `#version 300 es
precision highp float;
in vec2 at;
in float power;
out vec4 o;
void main() {
  float d = dot(at, at), h = 0.3;
  o = vec4(vec3(power * h * sqrt(h) / pow(d + h, 1.5) * smoothstep(16.0, 6.0, d)), 1.0);
}`;

/** The letters without their bulbs: an open metal tray, seen from the middle of the frame. Baked once per word. */
const bokehTrayFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D edge, pool;
uniform vec4 rect;
uniform float deep, line;
out vec4 o;
float to(vec2 p) { vec2 q = (p - rect.xy) / (rect.zw - rect.xy); return texture(edge, vec2(q.x, 1.0 - q.y)).r; }
void main() {
  vec2 p = mix(rect.xy, rect.zw, uv);
  float px = (rect.z - rect.x) / float(textureSize(edge, 0).x);
  float front = to(p / (1.0 + deep)), back = to(p), lit = texture(pool, uv).r;
  float inside = smoothstep(0.7, -0.7, front / px), floor_ = smoothstep(0.7, -0.7, back / px);
  // The back is dark enamel, the side walls are bare and close to the bulbs, the lip catches their light.
  float panel = 0.028 * lit * smoothstep(0.0, -4.0 * line, back);
  float wall = 0.1 * lit;
  float lip = smoothstep(line, line * 0.35, abs(front + line * 0.5)) * (0.04 + 0.5 * lit);
  o = vec4(vec3(inside * mix(wall, panel, floor_) + lip), 1.0);
}`;

/** The tray through the lens: the same disc of confusion as its bulbs, taken from the baked picture. */
const bokehSheetVert = `#version 300 es
layout(location = 0) in vec2 corner;
uniform vec2 view, shift;
uniform vec4 lens, rect;
uniform float res;
out vec2 at;
void main() {
  vec2 half_ = (rect.zw - rect.xy) * 0.5, mid = (rect.xy + rect.zw) * 0.5;
  at = corner * (half_ + abs(lens.x) + 2.0 * res);
  gl_Position = vec4(((mid + at) * lens.w + shift) / view, 0.0, 1.0);
}`;
const bokehSheetFrag = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D tray;
uniform vec4 lens, rect;
uniform vec3 hue;
uniform float res;
out vec4 o;
void main() {
  vec2 size = rect.zw - rect.xy;
  float c = abs(lens.x), fine = float(textureSize(tray, 0).x) / size.x;
  bool sharp = c < 0.7 * res;
  float lod = log2(max(1.0, fine * max(res, sharp ? 0.0 : c * 0.5)));
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    float k = float(i) + 0.5;
    vec2 q = (at + (sharp ? 0.0 : c) * sqrt(k / 16.0) * vec2(cos(k * 2.39996), sin(k * 2.39996))) / size + 0.5;
    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) sum += textureLod(tray, q, lod).rgb;
    if (sharp) { sum *= 16.0; break; }
  }
  o = vec4(sum / 16.0 * hue, 1.0);
}`;

/**
 * What a very bright point does to a lens: a tight glare and a thin star from the edges of the iris.
 * Both belong to the image of the point, so they are gone as soon as it is spread into a disc.
 */
const bokehStarVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 lamp;
layout(location = 2) in vec2 kind;
uniform vec2 view, shift;
uniform vec4 lens;
uniform vec3 hue;
uniform float depth, size;
out vec2 at;
out vec3 light;
void main() {
  float c = (lens.x + lamp.z * lens.y) / lens.z;
  float force = pow(lamp.w / 33.0, 0.7), sharp = 1.0 / (1.0 + c * c * 0.35);
  vec2 p = lamp.xy * lens.w + shift * (1.0 + lamp.z * depth);
  at = corner;
  light = hue * mix(vec3(1.0), vec3(1.0, 0.84, 0.62), kind.x * kind.x) * min(force * 2.0, 1.6) * sharp;
  gl_Position = vec4((p + corner * size * force * step(0.02, sharp)) / view, 0.0, 1.0);
}`;
const bokehStarFrag = `#version 300 es
precision highp float;
in vec2 at;
in vec3 light;
uniform float rays, thin;
out vec4 o;
void main() {
  float d = length(at), s = 6.28318 / rays;
  float a = atan(at.y, at.x) + 0.21, near = floor(a / s + 0.5);
  float off = d * abs(sin(a - near * s));
  // Every other ray is shorter.
  float reach = mix(1.0, 0.55, mod(near, 2.0));
  float end = clamp(1.0 - d / reach, 0.0, 1.0);
  float ray = exp(-off * off / (thin * thin)) * end * end * end * 0.9;
  float edge = clamp(1.0 - d, 0.0, 1.0);
  float glare = 0.006 / (0.01 + d * d) * edge * edge;
  o = vec4(light * mix(vec3(1.0, 0.86, 0.7), vec3(1.0), edge) * (ray + glare), 1.0);
}`;

/** Four taps that read a small picture as a smooth one (cubic B-spline). */
const bokehCubic = `
vec3 cubic(sampler2D src, vec2 uv) {
  vec2 n = vec2(textureSize(src, 0)), p = uv * n - 0.5, f = fract(p), i = p - f;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = 1.0 - 3.0 * f + 3.0 * f2 - f3, w1 = 4.0 - 6.0 * f2 + 3.0 * f3, w3 = f3, w2 = 6.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 a = (i - 0.5 + w1 / g0) / n, b = (i + 1.5 + w3 / g1) / n;
  return (texture(src, vec2(a.x, a.y)).rgb * g0.x * g0.y + texture(src, vec2(b.x, a.y)).rgb * g1.x * g0.y
    + texture(src, vec2(a.x, b.y)).rgb * g0.x * g1.y + texture(src, vec2(b.x, b.y)).rgb * g1.x * g1.y) / 36.0;
}`;

/** Bring a reduced-size light buffer back up. */
const bokehRaiseFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform float weight;
out vec4 o;
${bokehCubic}
void main() { o = vec4(cubic(src, uv) * weight, 1.0); }`;

const bokehDownFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform vec2 texel;
uniform float cap;
out vec4 o;
vec3 tap(vec2 d) { vec3 c = texture(src, uv + d * texel).rgb; return c * min(1.0, cap / max(max(c.r, max(c.g, c.b)), 0.001)); }
void main() {
  vec3 c = tap(vec2(0.0)) * 4.0 + (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 2.0
    + tap(vec2(-2.0, 0.0)) + tap(vec2(2.0, 0.0)) + tap(vec2(0.0, 2.0)) + tap(vec2(0.0, -2.0));
  o = vec4(c / 16.0, 1.0);
}`;

/** Print: haze, the floor, tone curve, fall-off towards the corners, grain. */
const bokehPrintFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D scene, soft, glow;
uniform vec2 view;
uniform float gain, reel, haze, iso, unit, line, mirror;
uniform vec3 ground, spill;
out vec4 o;
${glslKit}${bokehCubic}
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 curve(vec3 x) { return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec2 p = (uv * 2.0 - 1.0) * view / length(view);
  vec3 c = texture(scene, uv).rgb;
  // Light spills round every point, warmer than the point itself. An even disc has no spill.
  c += max(cubic(soft, uv) - c, 0.0) * spill;
  // A dark polished floor. What stands on it hangs below it again, drawn out towards the lens.
  float deep = line - uv.y;
  if (mirror > 0.0 && deep > -0.25) {
    float up = line + deep, smear = 0.006 + 0.22 * max(deep, 0.0);
    vec3 m = vec3(0.0);
    for (int i = 0; i < 5; i++) {
      float k = (float(i) - 2.0) * 0.5;
      m += texture(soft, vec2(uv.x, max(up + k * smear, 0.0))).rgb * (1.0 - 0.6 * k * k);
    }
    c += m * mix(vec3(1.0), spill * 1.4, 0.6) * 0.25 * mirror * smoothstep(0.0, 0.075, up) * smoothstep(-0.25, -0.08, deep) * (0.35 + 0.65 * smoothstep(0.16, 0.0, deep));
  }
  vec2 e = 0.75 / vec2(textureSize(glow, 0));
  c += (texture(glow, uv - e).rgb + texture(glow, uv + e).rgb + texture(glow, uv + vec2(e.x, -e.y)).rgb + texture(glow, uv + vec2(-e.x, e.y)).rgb) * haze * sqrt(spill * 1.4);
  c *= gain * (1.0 - 0.45 * smoothstep(0.35, 1.05, length(p)));
  float m = max(c.r, max(c.g, c.b));
  float white = smoothstep(0.1, 0.5, c.g / max(m, 0.001)); // lamplight; the one red lamp keeps its hue at any level
  // A thin amber light on black is brown. So thin light is silver, and the amber comes in where discs overlap;
  // very bright light burns out to white, as it does on negative.
  float body = (0.2 + 0.8 * smoothstep(0.0, 0.45, m)) * (1.0 - 0.75 * smoothstep(1.2, 8.0, m));
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(c, mix(vec3(l) * vec3(1.04, 1.0, 0.95), c, body), white);
  // A steep toe: the haze of a thousand small lamps goes to black, the discs of the few bright ones stay.
  c *= m * m / (m * m + 0.06);
  c = mix(c / max(m, 0.001) * curve(vec3(m)), curve(c), white) + ground;
  l = dot(c, vec3(0.3, 0.55, 0.15));
  vec2 cell = floor(gl_FragCoord.xy / max(1.0, unit / 760.0));
  float g = h21(cell + reel * vec2(17.0, 31.0)) + h21(cell * 1.7 + 9.0 + reel * vec2(5.0, 11.0)) - 1.0;
  vec3 s = toSrgb(c) + g * iso * (0.15 + sqrt(max(l, 0.0)) * max(1.0 - l, 0.0));
  o = vec4(s + dither(gl_FragCoord.xy), 1.0);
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

/* ========================================================================== pieces/bokeh/lamps */

/** A word built as a sign: open metal letters with rows of bulbs in them. In px from the middle of the frame, y up. */
interface BokehSign {
  /** x, y, depth (always 0: a sign is flat), brightness of every bulb. The strong ones come first. */
  lamps: Float32Array;
  /** Colour temperature 0..1 and size of every bulb. */
  kind: Float32Array;
  count: number;
  strong: number;
  /** Bulb to bulb, and the radius of one. */
  pitch: number;
  globe: number;
  /** Left, bottom, right, top of the letters. */
  ink: number[];
  /** Distance to the edge of the letters in px, negative inside, over `rect` (left, bottom, right, top). First row on top. */
  field: Float32Array;
  across: number;
  down: number;
  rect: number[];
}
const EM = 220; // bitmap em the letters are measured at
const PAD = 8;
const MOST = 1500; // bulbs in one word
const BOKEH_DEEP = 0.022; // how much nearer the lens the open front of a letter is than its back

/** Keeps points at least `gap` apart without comparing every pair. */
class Spread {
  private cells = new Map<number, number[]>();
  private gap: number;
  constructor(gap: number) { this.gap = gap; }
  free(x: number, y: number, need: number): boolean {
    const n = Math.ceil(need / this.gap);
    const cx = Math.floor(x / this.gap);
    const cy = Math.floor(y / this.gap);
    for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) {
      const c = this.cells.get((cy + j) * 8192 + cx + i);
      if (c) for (let q = 0; q < c.length; q += 2) if ((c[q] - x) ** 2 + (c[q + 1] - y) ** 2 < need * need) return false;
    }
    return true;
  }
  add(x: number, y: number) {
    const k = Math.floor(y / this.gap) * 8192 + Math.floor(x / this.gap);
    const c = this.cells.get(k);
    if (c) c.push(x, y);
    else this.cells.set(k, [x, y]);
  }
}

/** Points along the outline a little inside the edge: every corner gets one, the runs between are even. */
function rim(field: Float32Array, r: Raster, inset: number, step: number): number[] {
  const data = new Uint8ClampedArray(field.length);
  for (let i = 0; i < data.length; i++) data[i] = 127.5 - (field[i] + inset) * 80;
  const out: number[] = [];
  for (const { points: p } of trace({ data, width: r.width, height: r.height }, 0.45)) {
    const n = p.length / 2;
    const at = (i: number) => [p[(i % n) * 2], p[(i % n) * 2 + 1]];
    const corners: number[] = [];
    for (let i = 0; i < n; i++) {
      const [a, b, c] = [at(i + n - 1), at(i), at(i + 1)];
      const bend = Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (Math.abs(Math.atan2(Math.sin(bend), Math.cos(bend))) > 0.6) corners.push(i);
    }
    if (!corners.length) corners.push(0);
    corners.forEach((from, q) => {
      const to = q + 1 < corners.length ? corners[q + 1] : corners[0] + n;
      let whole = 0;
      for (let i = from; i < to; i++) whole += Math.hypot(at(i + 1)[0] - at(i)[0], at(i + 1)[1] - at(i)[1]);
      const pace = whole / Math.max(1, Math.round(whole / step));
      let due = 0;
      for (let i = from; i < to; i++) {
        const [a, b] = [at(i), at(i + 1)];
        const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
        for (; due < long - 0.01; due += pace) out.push(a[0] + ((b[0] - a[0]) * due) / long, a[1] + ((b[1] - a[1]) * due) / long);
        due -= long;
      }
    });
  }
  return out;
}

/** An edge read from an antialiased bitmap wavers by a fraction of a pixel. A thin lit lip would show it. */
function even(field: Float32Array, width: number): Float32Array {
  let from = field;
  for (const step of [1, width, 1, width]) {
    const to = from.slice();
    for (let i = step; i < from.length - step; i++) to[i] = (from[i - step] + 2 * from[i] + from[i + step]) / 4;
    from = to;
  }
  return from;
}

const inkOf = (block: TextBlock, rasters: Raster[]) => {
  const e = block.size / EM;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  block.glyphs.forEach((q, i) => {
    const r = rasters[i];
    x0 = Math.min(x0, q.x - (r.ox - PAD) * e); x1 = Math.max(x1, q.x + (r.width - r.ox - PAD) * e);
    y0 = Math.min(y0, q.y - (r.oy - PAD) * e); y1 = Math.max(y1, q.y + (r.height - r.oy - PAD) * e);
  });
  return [x0, y0, x1, y1];
};

/**
 * Set a word as large as its box allows, and wire it. `box` is [left, bottom, right, top] in px;
 * `disc` is how large a bulb gets out of focus: a small word gets fewer strong ones, or their discs would close up.
 * `ax`, `ay` say which way the word leans when it does not fill it (-1 left / bottom … 1 right / top).
 */
function buildBokehSign(source: string, font: string, box: number[], ax: number, ay: number, spacing: number, least: number, wear: number, disc: number, seed: number): BokehSign {
  const text = source.trim();
  const cjk = /[\u2e80-\uffff]/.test(text);
  const leading = cjk ? 1.04 : /[a-z]/.test(text) ? 0.96 : 0.8;
  const width = box[2] - box[0];
  const height = box[3] - box[1];
  const trial = (wrap: boolean) => {
    const block = fitText(text, { font, leading, align: ax < 0 ? 'left' : ax > 0 ? 'right' : 'center', tracking: 0.03 }, { width, height: height * 1.3, wrap });
    const rasters = block.glyphs.map((q) => rasterize(q.ch, font, EM, PAD));
    const ink = inkOf(block, rasters);
    const grow = Math.min(width / Math.max(1, ink[2] - ink[0]), height / Math.max(1, ink[3] - ink[1]));
    return { block, rasters, ink, grow, size: block.size * grow };
  };
  // One line or several: whichever lets the letters grow larger.
  let best = trial(false);
  const wrapped = trial(true);
  if (wrapped.size * 0.9 > best.size) best = wrapped;
  const { block, rasters, ink, grow, size } = best;
  if (!text || !block.glyphs.length) return { lamps: new Float32Array(4), kind: new Float32Array(2), count: 0, strong: 0, pitch: 1, globe: 1, ink: [0, 0, 0, 0], field: new Float32Array([1]), across: 1, down: 1, rect: [0, 0, 1, 1] };
  const k = size / EM; // px of the frame in one px of a letter's bitmap
  const wide = (ink[2] - ink[0]) * grow;
  const high = (ink[3] - ink[1]) * grow;
  const left = box[0] + (width - wide) * (ax + 1) * 0.5;
  const top = box[3] - (height - high) * (1 - ay) * 0.5;
  const fields = new Map<string, Float32Array>();
  block.glyphs.forEach((q, u) => { if (!fields.has(q.ch)) fields.set(q.ch, even(distanceField(rasters[u]), rasters[u].width)); });
  /** Where a letter's bitmap begins in the frame. */
  const origin = (u: number) => [left + (block.glyphs[u].x - ink[0]) * grow - rasters[u].ox * k, top - (block.glyphs[u].y - ink[1]) * grow + rasters[u].oy * k];

  // Small letters get their bulbs closer together, or a stem would be a single row.
  let pitch = Math.max(least, Math.min(spacing, size * 0.075));
  // The rows must fill a stem exactly, so the step gives way a little to the width of the strokes.
  const stems: number[] = [];
  fields.forEach((field, ch) => {
    const { width: w, height: h } = rasters[block.glyphs.findIndex((q) => q.ch === ch)];
    for (let y = 4; y < h - 4; y += 3) for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      if (field[i] < -2 && field[i] <= field[i - 1] && field[i] < field[i + 1]) stems.push(-2 * field[i] * k);
    }
  });
  const stem = stems.sort((a, b) => a - b)[stems.length >> 1] ?? pitch;
  const fitted = (p: number) => clamp(stem / Math.max(1, Math.round(stem / p)), p * 0.8, p * 1.25);
  let spots: number[] = [];
  for (;;) {
    pitch = fitted(pitch);
    spots = [];
    const p = pitch / k;
    const drawn = new Map<string, number[]>();
    block.glyphs.forEach((q, u) => {
      const r = rasters[u];
      const field = fields.get(q.ch)!;
      let own = drawn.get(q.ch);
      if (!own) {
        drawn.set(q.ch, (own = []));
        const taken = new Spread(p);
        const put = (x: number, y: number, need: number) => { if (taken.free(x, y, need * p)) { taken.add(x, y); own!.push(x, y); } };
        // Rows follow the edge of the letter, the way a sign maker drills them, until the stem is full.
        for (let n = 0; n < 40; n++) {
          const row = rim(field, r, p * (0.52 + n), p);
          if (!row.length) break;
          for (let i = 0; i < row.length; i += 2) put(row[i], row[i + 1], 0.84);
        }
        // Strokes too thin for a row of their own, and what the rows left open, are wired down the middle.
        for (let y = 2; y < r.height - 2; y++) for (let x = 2; x < r.width - 2; x++) {
          const i = y * r.width + x;
          const d = field[i];
          if (d > -Math.min(p * 0.3, 2)) continue;
          if ((d <= field[i - 2] && d < field[i + 2]) || (d <= field[i - 2 * r.width] && d < field[i + 2 * r.width])) put(x, y, 0.97);
        }
      }
      const [x0, y0] = origin(u);
      for (let i = 0; i < own.length; i += 2) spots.push(x0 + own[i] * k, y0 - own[i + 1] * k);
    });
    if (spots.length / 2 <= MOST) break;
    pitch *= Math.max(1.3, Math.sqrt(spots.length / 2 / MOST));
  }
  const count = spots.length / 2;

  // One bulb in a dozen is far stronger than the rest. In focus they all burn white; out of focus
  // those few draw the picture, and the others are the glow around them.
  const few = Math.max(1, Math.min(count * 0.2, 30, ((wide * high) / (disc * disc)) * 1.15));
  const order = Array.from({ length: count }, (_, i) => i).sort((a, c) => hash(a, 14, seed) - hash(c, 14, seed));
  const room = Math.max(pitch, Math.sqrt((count * pitch * pitch) / few) * 0.86);
  const apart = new Spread(room);
  const chosen: number[] = [];
  const rest: number[] = [];
  for (const i of order) {
    if (chosen.length < few && apart.free(spots[i * 2], spots[i * 2 + 1], room)) { apart.add(spots[i * 2], spots[i * 2 + 1]); chosen.push(i); }
    else rest.push(i);
  }
  // Small bulbs, close together, still have to draw discs as bright as large ones do.
  const globe = pitch * 0.235;
  const boost = clamp(((disc * 0.047) / globe) ** 2, 0.5, 6);
  const lamps = new Float32Array(Math.max(1, count) * 4);
  const kind = new Float32Array(Math.max(1, count) * 2);
  [...chosen, ...rest].forEach((i, n) => {
    const u = hash(i, 15, seed);
    const old = hash(i, 16, seed);
    const power = n < chosen.length ? boost * (4 + 34 * (1 - n / chosen.length) ** 1.7) : old < wear * 0.16 ? 0.012 : old < wear * 0.4 ? 0.12 + 0.3 * u : 0.75 + 0.5 * u;
    const out = 1 + BOKEH_DEEP * 0.5;
    lamps.set([spots[i * 2] * out, spots[i * 2 + 1] * out, 0, power], n * 4);
    kind.set([hash(i, 17, seed), 0.94 + 0.12 * hash(i, 18, seed)], n * 2);
  });

  // The letters themselves, as one field for the whole word.
  const far = Math.max(Math.abs(left), Math.abs(left + wide), Math.abs(top), Math.abs(top - high)) * BOKEH_DEEP;
  const m = far + pitch * 0.6;
  const rect = [left - m, top - high - m, left + wide + m, top + m];
  const fine = Math.min(1 / k, 1800 / (wide + 2 * m), 1800 / (high + 2 * m));
  const across = Math.max(2, Math.ceil((wide + 2 * m) * fine));
  const down = Math.max(2, Math.ceil((high + 2 * m) * fine));
  const field = new Float32Array(across * down).fill(PAD * k);
  const sx = (rect[2] - rect[0]) / across;
  const sy = (rect[3] - rect[1]) / down;
  block.glyphs.forEach((q, u) => {
    const r = rasters[u];
    const from = fields.get(q.ch)!;
    const [x0, y0] = origin(u);
    const i0 = Math.max(0, Math.ceil((x0 - rect[0]) / sx)), i1 = Math.min(across, Math.floor((x0 + r.width * k - rect[0]) / sx));
    const j0 = Math.max(0, Math.ceil((rect[3] - y0) / sy)), j1 = Math.min(down, Math.floor((rect[3] - y0 + r.height * k) / sy));
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const x = clamp((rect[0] + (i + 0.5) * sx - x0) / k - 0.5, 0, r.width - 1.001);
      const y = clamp((y0 - rect[3] + (j + 0.5) * sy) / k - 0.5, 0, r.height - 1.001);
      const n = (y | 0) * r.width + (x | 0);
      const fx = x % 1;
      const fy = y % 1;
      const d = ((from[n] * (1 - fx) + from[n + 1] * fx) * (1 - fy) + (from[n + r.width] * (1 - fx) + from[n + r.width + 1] * fx) * fy) * k;
      if (d < field[j * across + i]) field[j * across + i] = d;
    }
  });
  return { lamps, kind, count, strong: chosen.length, pitch, globe, ink: [left, top - high, left + wide, top], field, across, down, rect };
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

/* ================================================================================ pieces/bokeh */

/**
 * Bokeh: one focus pull between two signs, hung in the dark at two distances.
 *
 * Nothing in the scene moves or changes. The lens does everything: the focus travels from the near word
 * to the far one along a row of street lamps, passes the one red lamp exactly halfway, and the way back
 * is the iris, stopped down until everything is sharp and opened again. Every bulb is drawn at every
 * moment with all of its light, so a word never fades: it spreads.
 */
const params = {
  near: text('NEAR', '前面的字', { max: 30, multiline: true }),
  far: text('FAR', '後面的字', { max: 30, multiline: true }),
  font: font('800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  bulb: color('#ffeeda', '燈光顏色'),
  mark: color('#f0240a', '中間那盞燈', { clear: true, hint: '在兩個字的正中間，焦點走到一半時最清楚' }),
  ground: color('#050505', '暗處'),
  pitch: num(2.7, '燈距', { min: 1.6, max: 5, step: 0.1, unit: '%', hint: '燈泡與燈泡的間隔，相對於畫面' }),
  wear: num(0.5, '老舊', { min: 0, max: 1, hint: '不亮和偏暗的燈泡有多少' }),
  air: num(5, '路燈', { min: 0, max: 12, step: 1, hint: '從鏡頭前一路排到遠處的那一列燈' }),
  floor: num(0.5, '地面反光', { min: 0, max: 1 }),
  aperture: num(2.2, '光圈', { min: 1.2, max: 8, step: 0.1, unit: 'f/', hint: '越小，光斑越大' }),
  gap: num(1.6, '前後距離', { min: 0.3, max: 6, step: 0.1, unit: 'm', hint: '後面的字離前面的字多遠' }),
  blades: pick('0', '光圈形狀', { '0': '圓形', '7': '七片葉片', '9': '九片葉片' }),
  drift: num(0.5, '機位移動', { min: 0, max: 1, hint: '兩個字因為距離不同而錯開' }),
};
type Options = Values<typeof params> & CommonOptions;

const BRIGHT = 2.2; // a bulb in focus, in units of what the film takes for white
const NEAR = 0.9; // metres from the lens to the near word
const SMALLEST = 90; // f-number the iris closes to on the way back

function score(_: Options): Score {
  const go = 2;
  const land = go + 2.15;
  const rest = 6;
  const shut = rest + 1.1;
  return {
    tracks: {
      focus: { label: '對焦環', keys: [
        { t: 1.2, v: 0, e: [0.4, 0, 0.5, 1] }, { t: 1.42, v: -0.08, e: [0.4, 0, 0.4, 1] }, { t: 1.7, v: 0.06, e: [0.4, 0, 0.3, 1] }, { t: go, v: 0.02, e: [0.45, 0, 0.6, 0.72] },
        { t: go + 0.9, v: 0.42, e: 'linear' }, { t: go + 1.35, v: 0.58, e: [0.4, 0.2, 0.35, 1] }, { t: land, v: 1.04, e: [0.45, 0, 0.35, 1] }, { t: land + 0.35, v: 1, e: 'linear' },
        { t: rest + 0.2, v: 1, e: curves.swing }, { t: shut, v: 0.5, e: 'linear' }, { t: shut + 0.5, v: 0.5, e: [0.4, 0, 0.2, 1] }, { t: shut + 1.1, v: 0 },
      ] },
      iris: { label: '光圈葉片', keys: [{ t: rest, v: 0, e: [0.5, 0, 0.2, 1] }, { t: shut, v: 1, e: 'linear' }, { t: shut + 0.75, v: 1, e: [0.6, 0, 0.3, 1] }, { t: shut + 2, v: 0 }] },
      camera: { label: '機位', keys: [{ t: 0, v: -1, e: [0.3, 0.2, 0.7, 0.85] }, { t: rest, v: 1, e: [0.45, 0, 0.45, 1] }, { t: shut + 2.05, v: -1 }] },
      breath: { label: '曝光', unit: '×', keys: [{ t: go, v: 1, e: curves.swing }, { t: go + 1.1, v: 1.12, e: curves.swing }, { t: land + 0.3, v: 1 }, { t: rest, v: 1, e: curves.settle }, { t: rest + 0.45, v: 0.8, e: curves.swing }, { t: shut + 0.2, v: 1.2, e: 'linear' }, { t: shut + 0.75, v: 1.2, e: curves.swing }, { t: shut + 1.6, v: 1 }] },
    },
    marks: [{ t: 1.42, label: '找焦點' }, { t: go + 1.12, label: '正中間' }, { t: land + 0.35, label: '合焦' }, { t: shut + 0.35, label: '全部清楚' }],
    hold: rest,
    end: shut + 2.05,
  };
}

interface Ring { mine: boolean; v: number; w: number }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const lamp = g.program(bokehLampVert, bokehLampFrag);
  const star = g.program(bokehStarVert, bokehStarFrag);
  const raise = g.program(quadVert, bokehRaiseFrag);
  const down = g.program(quadVert, bokehDownFrag);
  const print = g.program(quadVert, bokehPrintFrag);

  const hdr = () => g.target(4, 4, { float: true });
  const scene = hdr();
  // Large discs are soft by nature: they are drawn at half, quarter or eighth size.
  const sizes = [scene, hdr(), hdr(), hdr()];
  const small = hdr();
  const glow = [hdr(), hdr(), hdr()];
  const pool = hdr();
  const edge = g.texture({ data: new Float32Array(1), width: 1, height: 1, channels: 1 }); // the letters' field, while a tray is baked
  const pools = g.program(bokehPoolVert, bokehPoolFrag);
  const press = g.program(quadVert, bokehTrayFrag);
  const sheet = g.program(bokehSheetVert, bokehSheetFrag);

  const corner = { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) };
  const lampMesh = (lamps: Float32Array, kind: Float32Array) => g.mesh({ corner, lamp: { size: 4, data: lamps, instanced: true }, kind: { size: 2, data: kind, instanced: true } }, ['corner', 'lamp', 'kind']);
  const card = g.mesh({ corner }, ['corner']);
  interface Word { sign: BokehSign; strong: Mesh; weak: Mesh; all: Mesh }
  const words: (Word | null)[] = [null, null];
  const trays = [hdr(), hdr()];
  // The street lamps, each at its own distance: x, y, distance (0 near word, 1 far word), brightness.
  const ROW = 13;
  const row = new Float32Array(ROW * 4);
  const some = new Float32Array(ROW * 4);
  const rowKind = new Float32Array(ROW * 2);
  const someKind = new Float32Array(ROW * 2);
  const rowMesh = lampMesh(some, someKind);
  let red = -1; // which of them is the red one
  const one = new Float32Array(4);
  const oneKind = new Float32Array(2);
  const mark = lampMesh(one, oneKind);
  let W = 0;
  let H = 0;

  /** Where the focus ring is without a hand on it: 0 on the near word, 1 on the far one. */
  const written = (t: number) => at(host.score, 'focus', Math.min(t, host.opts.exit ? t : host.score.hold));
  // The ring has weight and grease: it follows a finger late, and overshoots a little when it stops.
  const ring = new Sim<Ring>({
    dt: 1 / 240,
    init: () => ({ mine: false, v: 0, w: 0 }),
    clone: (s) => ({ ...s }),
    advance(s, t, input: InputTrack) {
      const q = input.at(t);
      if (q.down && !s.mine) { s.mine = true; s.v = written(t); s.w = 0; }
      if (!s.mine) return;
      const want = q.down ? clamp(q.x) * 1.4 - 0.2 : written(t);
      s.w += ((q.down ? 95 : 42) * (want - s.v) - (q.down ? 13 : 7) * s.w) / 240;
      s.v += s.w / 240;
    },
  }, host.input);

  const size = () => {
    // Laid out in device pixels; every shader works in these units, whatever its target's resolution.
    W = Math.max(2, Math.round(host.width * host.dpr));
    H = Math.max(2, Math.round(host.height * host.dpr));
  };
  const unit = () => Math.sqrt(W * H) * 0.79; // frame height of an equally large 8:5 picture

  const FLOOR = 0.075; // where the floor meets the near word, in heights of the frame from the bottom
  /** The near word stands on the floor, the far one hangs in the opposite corner. They never overlap. */
  const build = (i: 0 | 1) => {
    const o = host.opts;
    const S = unit();
    const x = W / 2;
    const y = H / 2;
    const base = -y * (1 - 2 * FLOOR);
    const tall = H > W;
    const box = i
      ? [tall ? -x * 0.88 : -x * 0.28, y * 0.16, x * 0.9, y * (tall ? 0.88 : 0.86)]
      : [-x * 0.9, base, x * 0.9, -y * 0.1];
    const sign = buildBokehSign(i ? o.far : o.near, o.font, box, i ? 1 : -1, i ? 1 : -1, (o.pitch / 100) * S, S * 0.011, o.wear, S * 0.14, o.seed + i * 50);
    const old = words[i];
    if (old) for (const m of [old.strong, old.weak, old.all]) m.dispose();
    const { lamps, kind, strong: n, rect, across, down: rows } = sign;
    words[i] = { sign, strong: lampMesh(lamps.subarray(0, n * 4), kind.subarray(0, n * 2)), weak: lampMesh(lamps.subarray(n * 4), kind.subarray(n * 2)), all: lampMesh(lamps, kind) };
    /* Bake the tray: the light of the bulbs on it does not change, only the lens does. */
    const fine = Math.min(1, 2048 / (rect[2] - rect[0]), 2048 / (rect[3] - rect[1]));
    const w = Math.max(2, Math.round((rect[2] - rect[0]) * fine));
    const h = Math.max(2, Math.round((rect[3] - rect[1]) * fine));
    g.resize(pool, Math.ceil(w / 4), Math.ceil(h / 4));
    g.begin(pool);
    g.blend('add');
    pools.use({ rect, pitch: sign.pitch });
    if (sign.count) g.draw(words[i]!.all, gl.TRIANGLE_STRIP, sign.count);
    g.blend('off');
    gl.bindTexture(gl.TEXTURE_2D, edge.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, across, rows, 0, gl.RED, gl.FLOAT, sign.field);
    g.resize(trays[i], w, h);
    g.begin(trays[i]);
    press.use({ edge, pool, rect, deep: BOKEH_DEEP, line: Math.max(0.8, S * 0.0022) });
    g.draw();
    gl.bindTexture(gl.TEXTURE_2D, trays[i].tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  };
  /**
   * A straight street of lamps at equal steps, from in front of the near word to beyond the far one.
   * On screen it runs through the space the words leave open. A straight line in depth is also straight
   * in 1 / distance, the unit a focus ring turns in, so the lamp halfway is sharp when the pull is halfway.
   */
  const street = () => {
    const o = host.opts;
    const S = unit();
    const [near, far] = words.map((w) => w!.sign.ink);
    const x = W / 2;
    const y = H / 2;
    const low = words[0]!.sign.count ? near[3] : -y * 0.4;
    const high = words[1]!.sign.count ? far[1] : y * 0.4;
    const wall = words[1]!.sign.count ? far[0] : x * 0.2;
    const from = H > W ? [x * 0.72, low + (high - low) * 0.2] : [-x * 0.91, y * 0.82];
    const to = H > W ? [-x * 0.5, low + (high - low) * 0.74] : [wall - (wall + x) * 0.2, Math.max(low + S * 0.17, y * 0.12)];
    const span = 1 / NEAR - 1 / (NEAR + o.gap);
    const middle = 1 / (1 / NEAR - span * 0.5);
    const first = 1 / (1 / NEAR + span * 0.4);
    const last = 1 / (1 / NEAR - span * 1.08);
    const n = Math.round(o.air);
    const step = (last - first) / Math.max(1, n);
    red = Math.min(ROW - 1, Math.floor((middle - first) / step));
    for (let i = 0; i < ROW; i++) {
      const z = middle + (i - red) * step;
      const u = (1 / NEAR - 1 / z) / span;
      row.set([from[0] + (to[0] - from[0]) * u, from[1] + (to[1] - from[1]) * u, u, 18], i * 4);
      rowKind.set([hash(i, 23, o.seed), middle / z], i * 2);
    }
  };

  return {
    layout(changed) {
      size();
      const o = host.opts;
      host.needFont(o.font, o.near);
      host.needFont(o.font, o.far);
      const has = (...k: string[]) => k.some((n) => changed.has(n));
      const both = has('*', 'size', 'font', 'pitch', 'wear', 'seed');
      if (both || has('near')) build(0);
      if (both || has('far')) build(1);
      if (both || has('near', 'far', 'air', 'gap')) street();
      return 1;
    },
    onInput: (t) => ring.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      // The canvas may be coarser than the layout when the device cannot keep up. Only the targets shrink.
      const cw = g.canvas.width;
      const ch = g.canvas.height;
      const grain = W / cw;
      const S = unit();

      /* ---- the lens ---- */
      const hands = ring.at(Math.max(0, clock));
      const focus = hands.mine ? hands.v : at(s, 'focus', t);
      const iris = at(s, 'iris', t);
      const stop = o.aperture * (SMALLEST / o.aperture) ** iris;
      // A 135 mm lens on a 24 mm high frame. In dioptres (1 / metres) a focus ring turns evenly.
      const span = 1 / NEAR - 1 / (NEAR + o.gap);
      const reach = ((((0.135 / stop) * 0.135) / (1 - 0.135 / NEAR)) * span * (S / 0.024)) / 2;

      /* ---- the camera ---- */
      const turn = (Math.PI * 2 * clock) / s.end;
      const sway = (k: number) => Math.sin(turn + hash(k, 1, o.seed) * 6.28) + 0.4 * Math.sin(turn * 2 + hash(k, 2, o.seed) * 6.28);
      const travel = at(s, 'camera', t);
      const mx = (travel * 0.03 + sway(1) * 0.002) * o.drift * S;
      const my = (sway(2) * 0.003 + travel * 0.004) * o.drift * S;
      const dolly = travel * 0.02 * o.drift;
      // Focusing closer moves the glass outwards: the picture grows a little.
      const breathe = 1 + (0.5 - focus) * 0.022;

      /* ---- draw ---- */
      const view = [W / 2, H / 2];
      // A deep red or blue lamp is drawn a little brighter, or it would look weaker than a white one.
      const tint = linear(o.bulb).slice(0, 3);
      const lift = clamp(0.7 / (tint[0] * 0.21 + tint[1] * 0.72 + tint[2] * 0.07 + 1e-4), 1, 4) ** 0.12;
      const hue = tint.map((c) => c * lift);
      const most = Math.max(...tint, 1e-4);
      const filament = tint.map((c) => 0.8 + (0.2 * c) / most);
      const globe = S * 0.0068;
      const planes = [0, 1].map((i) => ({
        blur: (i - focus) * reach,
        shift: [mx * (i ? -1 : 1), my * (i ? -1 : 1)],
        zoom: breathe * (1 + dolly * (i ? -0.5 : 1)),
      }));
      const rays = Number(o.blades) * 2 || 8;
      /**
       * How much of a disc is drawn at which size: 0 is full, 3 an eighth. Between two sizes it is drawn at
       * both, one fading into the other, so nothing jumps when the focus moves.
       */
      const limits = { strong: still ? [0.014, 0.05, 9] : [0.012, 0.034 + 0.016 * quality, 9], weak: [0.01, 0.022, 0.05] };
      const share = (blur: number, tier: number, crowd: keyof typeof limits) => {
        const c = Math.abs(blur) / S;
        const past = (n: number) => (n < 0 ? 1 : n > 2 ? 0 : smooth(limits[crowd][n] * 0.85, limits[crowd][n] * 1.15, c));
        return past(tier - 1) - past(tier);
      };
      const ember = linear(o.mark);
      const between = (0.5 - focus) * reach;
      const lit = BRIGHT;
      // By the book the widest discs would be too thin to read as light: the strong ones are lifted a little.
      const open = 6.5 / S;
      const flare = S * (0.04 + 0.03 * iris);
      const burst = { rays, size: flare, thin: Math.max(0.45 * grain, S * 0.0007) / flare };
      const into = (tier: number) => {
        const common = { view, filament, blades: Number(o.blades), res: grain * (1 << tier), depth: 0 };
        for (const i of [1, 0]) {
          const { blur, shift, zoom } = planes[i];
          const { sign, strong, weak } = words[i]!;
          if (!sign.count) continue;
          const lens = [blur, 0, Math.max(sign.globe, 0.8 * grain), zoom];
          const crowd = share(blur, tier, 'weak');
          if (crowd > 0.002) {
            sheet.use({ view, shift, lens, rect: sign.rect, tray: trays[i], hue: hue.map((c) => c * lit * crowd), res: common.res });
            g.draw(card, gl.TRIANGLE_STRIP);
            lamp.use({ ...common, shift, lens, open: 0, hue: hue.map((c) => c * lit * crowd), core: 1 });
            g.draw(weak, gl.TRIANGLE_STRIP, sign.count - sign.strong);
          }
          const few = share(blur, tier, 'strong');
          if (few > 0.002) {
            lamp.use({ ...common, shift, lens, open, hue: hue.map((c) => c * lit * few), core: 1 });
            g.draw(strong, gl.TRIANGLE_STRIP, sign.strong);
          }
          // A star is made by the edges of a closed iris. Wide open there is none.
          if (!tier && iris > 0.02 && Math.abs(blur) < S * 0.02) {
            star.use({ view, shift, lens, hue: hue.map((c) => c * iris), depth: 0, ...burst, size: flare * Math.min(1, (sign.globe / globe) ** 1.4) });
            g.draw(strong, gl.TRIANGLE_STRIP, sign.strong);
          }
        }
        let n = 0;
        for (let i = 0; i < Math.min(ROW, o.air); i++) {
          const part = share((row[i * 4 + 2] - focus) * reach, tier, 'strong');
          if (part <= 0.002 || (i === red && ember[3] > 0)) continue;
          some.set(row.subarray(i * 4, i * 4 + 4), n * 4);
          some[n * 4 + 3] *= part;
          someKind.set(rowKind.subarray(i * 2, i * 2 + 2), n * 2);
          n++;
        }
        const own = { shift: [mx, my], lens: [-focus * reach, reach, globe, breathe], depth: -2 };
        if (n) {
          rowMesh.update('lamp', some);
          rowMesh.update('kind', someKind);
          lamp.use({ ...common, ...own, open, hue: hue.map((c) => c * lit), core: 1 });
          g.draw(rowMesh, gl.TRIANGLE_STRIP, n);
          if (!tier && iris > 0.02) { star.use({ view, ...own, hue: hue.map((c) => c * iris), ...burst }); g.draw(rowMesh, gl.TRIANGLE_STRIP, n); }
        }
        const part = share(between, tier, 'strong');
        if (ember[3] > 0 && red >= 0 && part > 0.002) {
          one.set(row.subarray(red * 4, red * 4 + 4));
          one[3] *= part * 0.55;
          oneKind[1] = 1.35;
          mark.update('lamp', one);
          mark.update('kind', oneKind);
          lamp.use({ ...common, ...own, open, hue: ember.slice(0, 3).map((v) => v * lit), core: 0 });
          g.draw(mark, gl.TRIANGLE_STRIP, 1);
        }
      };
      const up = (src: Target, to: Target) => { g.blend('add'); g.begin(to, null); raise.use({ src, weight: 1 }); g.draw(); };
      const q = [Math.ceil(cw / 4), Math.ceil(ch / 4)];
      const eighth = [Math.ceil(q[0] / 2), Math.ceil(q[1] / 2)];
      const spread = [...planes.map((p) => p.blur), between, ...Array.from({ length: Math.min(ROW, o.air) }, (_, i) => (row[i * 4 + 2] - focus) * reach)];
      const used = [0, 1, 2, 3].map((n) => spread.some((c, i) => share(c, n, 'strong') > 0.002 || (i < 2 && share(c, n, 'weak') > 0.002)));
      let below: Target | null = null;
      for (let n = 3; n >= 0; n--) {
        if (n && !used[n]) continue;
        const to = sizes[n];
        const [w, h] = [[cw, ch], [q[0] * 2, q[1] * 2], q, eighth][n];
        g.resize(to, w, h);
        g.begin(to);
        if (below) up(below, to);
        g.blend('add');
        g.begin(to, null);
        into(n);
        below = to;
      }

      /* ---- print ---- */
      g.blend('off');
      let from: Target = scene;
      [small, ...glow].forEach((to, i) => {
        g.resize(to, Math.max(2, i ? cw >> (i + 2) : q[0]), Math.max(2, i ? ch >> (i + 2) : q[1]));
        g.begin(to);
        const step = i ? 1 : 1.5;
        down.use({ src: from, texel: [step / from.width, step / from.height], cap: i ? 60 : 3 });
        g.draw();
        from = to;
      });
      // Fold the wide halos into the tight one, so the print reads a single small picture.
      for (let i = 1; i >= 0; i--) up(glow[i + 1], glow[i]);
      g.blend('off');
      g.begin(null);
      print.use({ scene, soft: small, glow: glow[0], line: FLOOR, mirror: o.floor, view: [cw / 2, ch / 2], gain: at(s, 'breath', t), haze: 0.045 * (1 - 0.4 * clamp(iris)), iso: 0.03 * (1 + 0.8 * clamp(iris)), unit: S / grain, reel: Math.floor(clock * 24) % 97, ground: linear(o.ground).slice(0, 3), spill: tint.map((c) => (0.72 * c) / most) });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

const bokeh = define({
  id: 'bokeh',
  params,
  score,
  mount,
  poster: 0.1,
  ratio: 0.625,
  interactive: 'press',
  settle: 3,
  say: (o) => `${o.near}\n${o.far}`,
});

export type BokehOptions = NonNullable<Parameters<typeof bokeh>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { bokeh };
