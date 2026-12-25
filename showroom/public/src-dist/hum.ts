/**
 * 沙紋  Hum
 * 拉弓讓鋼板振動，四萬五千粒沙跳到不動的地方；最後一個音，不動的地方是字。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { hum } from './hum';
 *   const piece = hum('#stage', { text: 'HOLD STILL' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 hum.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={hum} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.11:1。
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
 * 軌道　mode 振型、drive 運弓力道、bow 琴弓、lift 弓離開板子、ring 餘音、strike 敲擊、slow 沙的時間、pitch 鏡頭俯角、near 鏡頭遠近
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 圖形是方板與圓板的真實振型，字是一個不存在的振型：筆畫裡不動，越往外振得越大。
 * · 筆畫粗的字沙才堆得厚；一到兩行、每行三到六個字母最飽滿，中文以一到四個字為宜。
 * · 沙是逐粒模擬的，沙量越多越細，也越吃效能；手機上三萬粒就夠。
 * · 板子和背景都設成淺色、沙設成黑色，就是白底黑字的版本。
 *
 * 選項
 *   text         'HOLD STILL'          文字，最多 40 字          文字：可換行；留空時最後一個圖形也是真的振型
 *   font         字重與字體名稱                                  字體
 *                '900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   shape        'square'              square | round            板形
 *   high         1                     0–4                       音高：越高，前三個圖形的線越細密
 *   grains       45000                 15000–60000 粒            沙量
 *   coarse       1                     0.8–1.5 ×                 沙粒粗細
 *   power        1                     0.4–1.8 ×                 力道：板子抖得多大力；越大跳得越高、線越細
 *   tidy         0.7                   0–1                       收束：低：沙到處亂竄；高：很快就排成線
 *   sand         '#f4f4f2'             顏色                      沙的顏色
 *   plate        '#0a0a0a'             顏色                      板的顏色：黑是氧化鋼板；淺色是琺瑯
 *   bow          '#f0240a'             顏色                      琴弓顏色
 *   ground       '#0a0a0a'             顏色或 'transparent'      背景
 *   light        0                     -90–90 °                  燈的方向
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

/* ========================================================================== pieces/hum/shaders */

/** Where a grain is at a moment: on its parabola, or lying where it landed. */
const humFlight = `
uniform highp sampler2D sand; uniform float grav, layer;
vec4 humA, humB;
void humTake(int id) {
  ivec2 at = ivec2((id % 256) * 2, id / 256);
  humA = texelFetch(sand, at, 0); humB = texelFetch(sand, at + ivec2(1, 0), 0);
}
/* xyz, and w = 1 while it is in the air */
vec4 humAt(float now) {
  float T = max(humB.y, 1e-5), s = clamp(now - humB.x, 0.0, T), k = s / T;
  float up = step(1e-4, s) * step(1e-4, T - s);
  return vec4(mix(humA.xy, humA.zw, k), (mix(humB.z, humB.w, k) + 0.5) * layer + 0.5 * grav * s * (T - s), up);
}`;

/** Every grain as one point on a map of the plate: red counts what lies there, green the shadows of what flies. */
const humMapVert = `#version 300 es
precision highp float;
${humFlight}
uniform float now; uniform vec2 half_; uniform vec2 slant; uniform float above; out vec3 kind;
void main() {
  humTake(gl_VertexID);
  vec4 p = humAt(now);
  vec2 q = p.xy - slant * (p.z - 0.5 * layer) * p.w * (1.0 - above);
  gl_Position = vec4(q / half_, 0.0, 1.0);
  gl_PointSize = 1.0;
  kind = vec3((1.0 - p.w) * (1.0 - above), p.w * (1.0 - above), p.w * above * 2.0);
}`;
const humMapFrag = `#version 300 es
precision highp float; in vec3 kind; out vec4 o;
void main() { o = vec4(kind / 16.0, 0.0); }`;

/**
 * The heap without its grains: how high the sand stands (red, in grains out of twelve) and which way it slopes (green
 * and blue, grains per grain), over a neighbourhood of a few grains. Light has to see the ridge, not every pebble on it.
 */
const humHeapFrag = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D map; uniform vec2 cell; uniform float dense;
void main() {
  float sum = 0.0, all = 0.0; vec2 lean = vec2(0.0);
  for (int j = -3; j < 4; j++) for (int i = -3; i < 4; i++) {
    vec2 q = vec2(float(i), float(j)) * 2.0; float w = exp(dot(q, q) * -0.055), h = textureLod(map, uv + q * cell, 0.0).r * w;
    sum += h; all += w; lean += h * q;
  }
  float k = 16.0 * dense / all;
  o = vec4(sum * k / 12.0, clamp(0.5 + lean * k * 0.055, 0.0, 1.0), 1.0);
}`;
/** How much light a slope takes from the lamp, 1 where the sand lies level. */
const humSlope = `
float humSlope(vec3 heap, vec3 toLight) {
  vec2 g = heap.yz - 0.5;
  vec3 n = normalize(vec3(g * -11.0 / (1.0 + length(g) * 7.0), 1.0));
  /* light wanders a little way into sand, so the far side of a ridge is dim and not black */
  float d = max(0.0, dot(n, toLight) + 0.1) / (toLight.z + 0.1);
  return d / (0.55 + 0.45 * d);
}`;

/** The lamp stands low, so a ridge a few grains high throws a shadow many grains long. */
const humLightFrag = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform sampler2D map, heap; uniform vec2 texel, span; uniform vec3 toLight; uniform float layer, cloud, dense, near_;
/* close by every grain counts; from afar only the heap they make, and that a little steeper than it is */
float high(vec2 p) { return mix(textureLod(heap, p, 0.0).r * 12.0 * 1.35, textureLod(map, p, 0.0).r * 16.0 * dense, near_) * layer; }
void main() {
  vec2 e = texel * 1.1;
  float c = high(uv), l = high(uv - vec2(e.x, 0.0)), r = high(uv + vec2(e.x, 0.0)), d = high(uv - vec2(0.0, e.y)), u = high(uv + vec2(0.0, e.y));
  float h = (c * 2.0 + l + r + d + u) / 6.0;
  vec3 n = normalize(vec3((l - r) / (2.2 * texel.x * span.x), (d - u) / (2.2 * texel.y * span.y), 1.4));
  vec2 way = normalize(toLight.xy); float rise = toLight.z / length(toLight.xy), hide = 0.0;
  float start = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 1; i < 11; i++) {
    float s = layer * (0.95 + start * 0.1) * float(i) * (1.0 + 0.08 * float(i));
    hide = max(hide, smoothstep(0.0, layer * 1.1, high(uv + way * s / span) - h - s * rise));
  }
  float round_ = 0.0;
  for (int i = 0; i < 8; i++) { float q = float(i) * 0.7854 + start; round_ += max(0.0, high(uv + vec2(cos(q), sin(q)) * layer * (3.0 + 3.0 * mod(float(i), 2.0)) / span) - h); }
  float over = textureLod(map, uv, 0.0).g * 2.0 + textureLod(map, uv + e, 0.0).g + textureLod(map, uv - e, 0.0).g + textureLod(map, uv + vec2(e.x, -e.y), 0.0).g + textureLod(map, uv + vec2(-e.x, e.y), 0.0).g;
  /* sand in the air is a cloud: the lamp comes in from one side and fades on its way through */
  float mist = 0.0;
  if (cloud > 0.5) for (int i = 0; i < 9; i++) mist += textureLod(map, uv + way * (float(i) + start) * 0.09 / span, 3.0).b * 8.0;
  o = vec4((1.0 - 0.85 * hide) * mix(0.5, clamp(dot(n, toLight) / toLight.z * 0.5, 0.0, 1.0), near_), 1.0 / (1.0 + round_ * 0.5 / layer), exp(-mist * 0.42), exp(-over * 16.0 / 6.0 * 0.8));
}`;

const humLens = `
uniform vec3 eye, camR, camU, camF; uniform vec2 lens;
vec3 humSee(vec3 p) { vec3 d = p - eye; return vec3(dot(d, camR), dot(d, camU), dot(d, camF)); }`;
/** The camera again, as it stands when the shutter closes. */
const humLens2 = `
uniform vec3 eye2, camR2, camU2, camF2;
vec3 humSee2(vec3 p) { vec3 d = p - eye2; return vec3(dot(d, camR2), dot(d, camU2), dot(d, camF2)); }`;

/**
 * A grain on the picture, drawn out along the way it goes while the shutter is open. One point each: fifty
 * thousand of them have to pass sixty times a second.
 */
const humGrainVert = `#version 300 es
precision highp float;
${humFlight}${humLens}${humLens2}${humSlope}
uniform float now, open, size, focus, iris, near_, ring; uniform vec2 view, half_; uniform vec3 toLight; uniform highp sampler2D lit, heap; uniform vec3 paint; uniform float key; uniform vec2 sunward;
out vec3 frame_; out vec3 shape; out vec3 side; out vec4 look;
float hash1(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
vec3 humHop(float x, float own) {
  float n = mod(floor(x), 512.0), f = fract(x);
  vec2 a = vec2(hash1(n + own * 97.0), hash1(n + own * 53.0 + 7.0)) - 0.5, b = vec2(hash1(n + 1.0 + own * 97.0), hash1(n + 1.0 + own * 53.0 + 7.0)) - 0.5;
  return vec3(mix(a, b, f) * 1.9, 8.0 * f * (1.0 - f)) * size * ring;
}
void main() {
  humTake(gl_VertexID);
  vec4 p = humAt(now - open * 0.5), q = humAt(now + open * 0.5);
  float own = hash1(floor(humA.z * 7919.0) + humA.w * 613.0), other = fract(own * 57.31);
  /* the plate rings on, too faintly for all but the finest grains: they hop where they lie */
  float dance = 0.0;
  if (ring > 0.0 && other < 0.45 && p.w + q.w < 0.5) {
    float beat = 0.075 + 0.09 * own, x0 = (now - open * 0.5) / beat + own * 17.0, x1 = (now + open * 0.5) / beat + own * 17.0;
    vec3 hop = humHop(x0, own); dance = hop.z / size; p.xyz += hop; q.xyz += humHop(x1, own);
  }
  vec3 a = humSee(p.xyz), b = humSee2(q.xyz);
  float deep = 0.5 * (a.z + b.z);
  vec2 A = a.xy / max(a.z, 0.05) * lens * 0.5 * view, B = b.xy / max(b.z, 0.05) * lens * 0.5 * view;
  float unit = lens.y * 0.5 * view.y / max(deep, 0.05);
  float r = size * unit * (0.75 + 0.5 * other), blur = iris * abs(deep - focus) / max(deep, 0.05) * view.y;
  float R = sqrt(r * r + blur * blur);
  vec2 run = 0.5 * (B - A); float h = length(run); vec2 dir = h > 0.01 ? run / h : vec2(1.0, 0.0);
  float ink = min(1.0, 3.1416 * r * r / (3.1416 * R * R + 4.0 * R * h));
  R = max(R, 0.62);
  float soft = max(0.7, blur * 0.35) + 0.8 * min(h, R), box = 2.0 * (h + R + soft) + 1.0;
  vec2 s = 0.5 * (A + B);
  bool gone = deep < 0.1 || ink < 0.004;
  gl_Position = gone ? vec4(2.0, 2.0, 0.0, 1.0) : vec4(s / (0.5 * view), 0.0, 1.0);
  gl_PointSize = gone ? 1.0 : box;
  frame_ = vec3(dir, box); shape = vec3(h, R, soft);
  /* where the lamp is for this grain, and how much of its own shape is big enough to see */
  side = vec3(dot(sunward, dir), dot(sunward, vec2(-dir.y, dir.x)), smoothstep(1.7, 3.6, r) * clamp(1.6 - (blur + h * 0.7) / max(r, 0.1), 0.0, 1.0));
  vec4 around = textureLod(lit, 0.5 + 0.25 * (p.xy + q.xy) / half_, 0.0);
  float up = 0.5 * (p.w + q.w);
  /* in the air: the lamp has to come through whatever hangs between */
  float sun = mix(around.r * mix(1.0, around.a, 0.5), 1.15 * mix(0.06 + 0.94 * around.b, 1.0, clamp(p.z * 0.8 - 0.2, 0.0, 0.5)), up), sky = mix(around.g, 0.9, up);
  sun *= mix(humSlope(textureLod(heap, 0.5 + 0.25 * (p.xy + q.xy) / half_, 0.0).rgb, toLight), 1.0, up);
  float grit = 0.93 + (own - 0.5) * mix(0.66, 0.42, near_);
  float glint = (step(0.985, other) * 1.6 + dance * 0.22) * sun;
  /* even black sand has faces that send the lamp back */
  look = vec4(paint * grit * (key * sun + 0.10 * sky + glint) + (1.0 - paint) * 0.035 * grit * smoothstep(0.35, 0.9, sun), ink);
}`;
const humGrainFrag = `#version 300 es
precision highp float; in vec3 frame_; in vec3 shape; in vec3 side; in vec4 look; out vec4 o;${glslKit}
void main() {
  vec2 c = (gl_PointCoord - 0.5) * vec2(frame_.z, -frame_.z), spot = vec2(dot(c, frame_.xy), dot(c, vec2(-frame_.y, frame_.x)));
  vec2 p = vec2(sign(spot.x) * max(abs(spot.x) - shape.x, 0.0), spot.y);
  /* broken quartz, not beads */
  float cut = 0.0;
  if (side.z > 0.02) { float q = atan(p.y, p.x + 1e-4); cut = side.z * (0.10 * sin(q * 3.0 + look.r * 91.0) + 0.07 * sin(q * 5.0 + look.r * 173.0)); }
  float d = length(p) - shape.y * (1.0 - side.z * 0.06 + cut), a = clamp(0.5 - d / shape.z, 0.0, 1.0) * look.a;
  if (a < 0.003) discard;
  vec2 n = p / shape.y; float bulge = 1.0 + side.z * (1.15 * dot(n, side.xy) - 0.25 + cut * 1.5);
  o = vec4(toSrgb(look.rgb * max(bulge, 0.12)) * a, a);
}`;

/** The plate and the dark round it. */
const humPlateFrag = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
${humLens}
uniform vec2 half_, view; uniform float corner_, round_, thick, bare, rush, focus, iris, dense, near_1, cloud; uniform sampler2D lit, heap, map; uniform vec3 steel, coat, ground, toLight, paint; uniform vec4 lampA;
${glslKit}${humSlope}
float sq(float x) { return x * x; }
float rim(vec2 p) {
  if (round_ > 0.5) return length(p) - 1.0;
  vec2 q = abs(p) - half_ + corner_;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - corner_;
}
float fuzz(float x) { float i = floor(x), f = fract(x); return mix(fract(sin(i * 91.7) * 4375.85), fract(sin((i + 1.0) * 91.7) * 4375.85), f * f * (3.0 - 2.0 * f)); }
/* a panel far up, seen in satin: its edges are as wide as the metal is rough */
float panel(vec3 p, vec3 r, vec4 box, float height, float rough) {
  if (r.z < 0.001) return 0.0;
  vec2 q = p.xy + r.xy / r.z * height; float s = rough * (1.0 + length(q - p.xy) * 0.6);
  vec2 e = smoothstep(vec2(-s), vec2(s), box.zw - abs(q - box.xy));
  return e.x * e.y;
}
/* a panel standing behind the plate, for the low views */
float wall(vec3 p, vec3 r) {
  if (r.y < 0.001) return 0.0;
  vec3 q = p + r * (4.5 - p.y) / r.y;
  return smoothstep(-0.1, 1.5, q.z) * (1.0 - smoothstep(1.4, 3.6, q.z)) * (1.0 - smoothstep(0.6, 3.4, abs(q.x + 0.9)));
}
void main() {
  vec3 ray = normalize(camF + camR * (uv.x * 2.0 - 1.0) / lens.x + camU * (uv.y * 2.0 - 1.0) / lens.y);
  float k = -eye.z / min(ray.z, -1e-4); vec3 p = eye + ray * k;
  float d = rim(p.xy), along = dot(p - eye, camF), px = along / (lens.y * 0.5 * view.y);
  float foot = px / max(0.12, -ray.z), soft = max(foot, iris * abs(along - focus) / max(along, 0.1) * view.y * px * 1.6 / max(0.25, -ray.z)) + rush * px;
  float top = ray.z < -1e-3 ? clamp(0.5 - d / soft, 0.0, 1.0) : 0.0;
  vec3 col = ground; float cover = 1.0 - bare;
  /* the side of the plate, under its near rim */
  if (top < 1.0 && ray.z < -1e-3 && d < thick / -ray.z + soft) {
    float hit = -1.0, was = d, step_ = thick / -ray.z / 12.0; vec3 q = p;
    for (int i = 0; i < 12; i++) { vec3 m = q + ray * step_; float e = rim(m.xy); if (hit < 0.0 && e < 0.0) { hit = 1.0; q = q + ray * step_ * clamp(was / (was - e + 1e-6), 0.0, 1.0); was = e; } else if (hit < 0.0) { q = m; was = e; } }
    if (hit > 0.0) {
      vec2 n = normalize(vec2(rim(q.xy + vec2(0.002, 0.0)) - rim(q.xy - vec2(0.002, 0.0)), rim(q.xy + vec2(0.0, 0.002)) - rim(q.xy - vec2(0.0, 0.002))) + 1e-6);
      float down = -q.z / thick;
      vec3 r = reflect(ray, vec3(n, 0.0));
      float shine = 0.05 + 0.5 * smoothstep(0.35, 1.0, r.y * 0.2 - r.x * 0.75) + 0.05 * fuzz(q.z * 900.0);
      col = (steel * shine + coat * (0.10 + 0.25 * max(0.0, dot(n, normalize(toLight.xy))))) * (1.0 - smoothstep(0.35, 1.0, down)) * (0.4 + 0.6 * smoothstep(0.0, 0.12, down));
      float hem = clamp((q.z + thick) / (px * 1.4 + 1e-5), 0.0, 1.0);
      col = mix(ground, col, hem); cover = max(cover, hem);
    }
  }
  /* the stem it stands on */
  if (cover < 1.0 || top < 1.0) {
    vec2 w = ray.xy / length(ray.xy); float across = eye.x * w.y - eye.y * w.x, far = -dot(eye.xy, w), z = eye.z + ray.z * far / length(ray.xy), e = across / 0.085;
    float wide = far / (lens.y * 0.5 * view.y) / 0.085;
    float in_ = clamp(0.5 - (abs(e) - 1.0) / max(wide * 1.5, 0.02), 0.0, 1.0) * step(z, -thick);
    if (in_ > 0.0 && col == ground) { float m = 0.03 + 0.5 * exp(-sq((e + 0.55) / 0.16)) + 0.12 * exp(-sq((e - 0.72) / 0.1)); col = mix(ground, steel * m, in_ * exp((z + thick) * 1.2)); cover = max(cover, in_); }
  }
  if (top > 0.0) {
    vec4 near_ = textureLod(lit, 0.5 + 0.5 * p.xy / half_, 0.0);
    float cosv = -ray.z, fres = 0.32 + 0.68 * pow(1.0 - cosv, 4.0);
    float fine = 1.0 / (1.0 + foot * 260.0), scratch = (fuzz(p.y * 380.0 + fuzz(p.x * 3.0) * 2.0) - 0.5) * fine + (fuzz(p.y * 130.0 + 0.7 * fuzz(p.x * 2.0)) - 0.5) * 0.35;
    vec3 n = normalize(vec3(0.0, scratch * 0.05, 1.0)), r = reflect(ray, n);
    float A = panel(p, r, lampA, 3.2, 0.42), W = wall(p, r);
    /* raking light on a brushed face: a long lobe across the brushing */
    vec3 H = normalize(toLight - ray); float lobe = exp(-sq(H.y / max(H.z, 0.05) / 0.5) - sq(H.x / max(H.z, 0.05) / 0.32));
    vec3 face = steel * fres * (0.006 + 0.62 * A * (0.55 + 0.45 * near_.a) + 0.22 * W * smoothstep(-1.2, 1.4, p.y - 0.4 * p.x) + 0.4 * lobe * near_.a) * (1.0 + 0.5 * scratch);
    face *= mix(1.0, near_.g, 0.75) * mix(1.0, near_.a, 0.35);
    /* a coat of paint takes the light itself, and shows every shadow */
    float fall = 1.12 - 0.16 * dot(p.xy - half_ * vec2(-0.6, 0.6), -normalize(toLight.xy));
    face = face * (1.0 - 0.75 * max(coat.r, max(coat.g, coat.b))) + coat * (1.55 * near_.r * mix(0.4, 1.0, near_.a) * fall + 0.16 * near_.g);
    /* satin steel gives back what stands on it, softly, on the side towards the eye */
    vec2 go = r.xy / max(r.z, 0.22), seat = 0.5 + 0.5 * p.xy / half_; float seen = 0.0, off = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    for (int i = 0; i < 5; i++) { float s = 0.014 * (float(i) + 0.4 + off); seen += clamp((textureLod(heap, seat + 0.5 * go * s / half_, 0.0).r * 0.22 - s * 0.55) * 60.0, 0.0, 1.0) * 0.24; }
    float hung = cloud > 0.5 ? textureLod(map, seat + 0.5 * go * 0.10 / half_, 4.0).b * 4.0 + textureLod(map, seat + 0.5 * go * 0.22 / half_, 4.0).b * 2.5 : 0.0;
    face += paint * (seen * 0.07 + min(hung, 1.0) * 0.22) * (0.35 + fres);
    /* under the top grains lie others: what shows between them is sand in the shade */
    vec3 mound = textureLod(heap, seat, 0.0).rgb;
    float bed = smoothstep(0.35, 0.95, textureLod(map, seat, 0.0).r * 16.0 * dense) * smoothstep(0.05, 0.11, mound.r);
    face = mix(face, paint * (0.72 * near_.r * humSlope(mound, toLight) + 0.05 * near_.g), bed * (1.0 - 0.55 * near_1));
    /* machined edge: a narrow chamfer that catches the lamp where it faces it */
    float bevel = smoothstep(-0.016 - foot, -0.016 + foot, d);
    vec2 en = normalize(vec2(rim(p.xy + vec2(0.004, 0.0)) - d, rim(p.xy + vec2(0.0, 0.004)) - d) + 1e-6);
    vec3 r2 = reflect(ray, normalize(vec3(en, 1.0)));
    float edge = 0.11 + 0.9 * smoothstep(0.0, 1.0, dot(en, normalize(toLight.xy))) + 0.5 * smoothstep(0.3, 0.95, r2.y);
    face = mix(face, steel * edge + coat * (0.35 + 0.5 * dot(en, normalize(toLight.xy))), bevel);
    col = mix(col, face, top); cover = mix(cover, 1.0, top);
  }
  o = vec4((toSrgb(col) + dither(gl_FragCoord.xy)) * cover, cover);
}`;

/** The bow: a lacquered stick with its hair, as a chain of tapering segments already projected on the picture. */
const humBowFrag = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform vec2 view; uniform vec4 stick[9]; uniform vec4 hair[2]; uniform vec4 frog[2]; uniform vec3 paint; uniform float lampSide, round_; uniform vec2 half_, cut;
${humLens}
${glslKit}
float sq(float x) { return x * x; }
/* distance across in units of the radius, signed; softness; along */
vec3 bone(vec2 p, vec4 a, vec4 b, out float side) {
  vec2 ab = b.xy - a.xy; float l = max(dot(ab, ab), 1e-3), k = clamp(dot(p - a.xy, ab) / l, 0.0, 1.0);
  vec2 q = p - a.xy - ab * k; float r = mix(a.z, b.z, k), s = mix(a.w, b.w, k);
  side = (ab.x * q.y - ab.y * q.x) / sqrt(l) / r;
  return vec3(length(q) - r, max(s, 0.8), k);
}
void main() {
  vec2 p = uv * view; vec4 sum = vec4(0.0); float s;
  /* what hangs below the plate is hidden by it */
  vec3 ray = camF + camR * (uv.x * 2.0 - 1.0) / lens.x + camU * (uv.y * 2.0 - 1.0) / lens.y; vec2 on = eye.xy - ray.xy * eye.z / min(ray.z, -1e-3);
  bool over = ray.z < 0.0 && (round_ > 0.5 ? length(on) < 1.0 : max(abs(on.x) - half_.x, abs(on.y) - half_.y) < 0.0);
  vec3 h = bone(p, hair[0], hair[1], s);
  float a = (over && h.z < cut.y ? 0.0 : 1.0) * clamp(0.5 - h.x / h.y, 0.0, 1.0) * min(1.0, 2.0 * mix(hair[0].z, hair[1].z, h.z) / h.y);
  float strand = 0.75 + 0.25 * sin(s * 11.0) * smoothstep(1.5, 4.0, mix(hair[0].z, hair[1].z, h.z));
  sum = vec4(vec3(0.62) * a * strand * (0.55 + 0.45 * s * lampSide), a);
  h = bone(p, frog[0], frog[1], s); a = (over && cut.y > 0.06 ? 0.0 : 1.0) * clamp(0.5 - h.x / h.y, 0.0, 1.0);
  sum = mix(sum, vec4(vec3(0.006 + 0.16 * exp(-sq((s * lampSide - 0.62) / 0.13))), 1.0), a);
  float best = 1e9, side = 0.0, wide = 1.0, where = 0.0;
  for (int i = 0; i < 8; i++) { vec3 c = bone(p, stick[i], stick[i + 1], s); if (c.x < best) { best = c.x; side = s; wide = c.y; where = float(i) + c.z; } }
  a = over && where < cut.x ? 0.0 : clamp(0.5 - best / wide, 0.0, 1.0);
  float n = clamp(side * lampSide, -1.0, 1.0), up = sqrt(max(0.0, 1.0 - n * n));
  /* lacquer: the colour in the round, one thin line of light that thins out along the stick */
  float line = exp(-sq((0.62 * n + 0.785 * up - 0.97) / 0.045)) * (0.25 + 0.75 * smoothstep(0.5, 3.5, where) * (1.0 - smoothstep(5.0, 8.5, where)));
  vec3 lac = paint * (0.05 + 0.95 * pow(max(0.0, 0.62 * n + 0.6 * up), 1.4)) + vec3(0.75) * line + paint * 0.25 * (1.0 - smoothstep(-0.98, -0.75, n));
  sum = mix(sum, vec4(lac, 1.0), a);
  if (sum.a < 0.003) discard;
  o = vec4(toSrgb(sum.rgb / sum.a) * sum.a, sum.a);
}`;

/** The finger: a red felt damper pressed on the plate. */
const humTipFrag = `#version 300 es
precision highp float; in vec2 uv; out vec4 o;
uniform vec2 view, foot; uniform vec4 ball; uniform float flat_, press; uniform vec3 paint, sunward;
${glslKit}
float sq(float x) { return x * x; }
void main() {
  vec2 p = uv * view, q = (p - ball.xy) / ball.z, f = (p - foot) / ball.z; f.y /= flat_;
  float shade = 0.75 * press * (1.0 - smoothstep(0.5, 1.7, length(f + sunward.xy * 0.45))), d = length(q);
  float a = clamp(0.5 - (d - 1.0) * ball.z / ball.w, 0.0, 1.0) * smoothstep(0.0, 0.4, press);
  vec3 n = vec3(q, sqrt(max(0.0, 1.0 - d * d)));
  float fuzz = 0.9 + 0.2 * fract(sin(dot(floor(p), vec2(12.99, 78.23))) * 43758.5);
  vec3 c = paint * fuzz * (0.10 + 0.95 * max(0.0, dot(n, normalize(sunward))) + 0.25 * sq(1.0 - n.z));
  float all = a + shade * (1.0 - a);
  if (all < 0.003) discard;
  o = vec4(toSrgb(c) * a, all);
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

/* ============================================================================ pieces/hum/plate */

/** A field over the plate: how far each point swings, signed, on a grid that covers the whole plate. */
interface HumField {
  w: Float32Array;
  /** Half waves per unit: high notes throw short and often, low notes far. */
  k: number;
}

interface HumPlate {
  /** Half the size of the plate; the half height is always 1. */
  hx: number;
  hy: number;
  round: boolean;
  /** Radius of the corners. */
  corner: number;
  /** Nodes of the field grids. */
  nx: number;
  ny: number;
  /** The figures in the order they are played, each as the two halves of its pair, and the word at the end. */
  modes: { a: HumField; b: HumField; turn: number }[];
  word: HumField;
  /** How high the sand is meant to stand in every cell of the word: a ridge along each stroke. */
  heap: Uint8Array;
  /** Diameter of a grain, and the cells it may occupy: one grain each on every layer. */
  grain: number;
  cx: number;
  cy: number;
  /** Where the sand lies at the start: x, y, layer for every grain. */
  strewn: Float32Array;
  count: number;
  /** How many layers deep the word is when all the sand lies in it. */
  layers: number;
}

interface HumSet { text: string; font: string; shape: 'square' | 'round'; grains: number; coarse: number; high: number; seed: number }

/** Ways of breaking a text into lines. A word that is much too long for the plate is not broken, only set smaller. */
function humBreaks(said: string, tall: boolean): string[] {
  const t = said.trim();
  if (!t || /\n/.test(t)) return [t];
  const out = [t], parts = /\s/.test(t) ? t.split(/\s+/) : [...t].some(isCjk) || (tall && t.length > 9) ? graphemes(t) : [t];
  const glue = /\s/.test(t) ? ' ' : '';
  for (let rows = 2; rows <= Math.min(6, parts.length); rows++) {
    const lines: string[] = [];
    let i = 0, left = parts.join(glue).length;
    for (let r = 0; r < rows; r++) {
      let line = parts[i++];
      while (i < parts.length && parts.length - i > rows - r - 1 && line.length + parts[i].length * 0.5 <= left / (rows - r)) line += glue + parts[i++];
      left -= line.length + glue.length;
      lines.push(line);
    }
    if (i < parts.length) lines[rows - 1] += glue + parts.slice(i).join(glue);
    out.push(lines.join('\n'));
  }
  return out;
}

interface HumSetting { block: ReturnType<typeof layoutText>; lines: { k: number; x: number; y: number; w: number; h: number; dx: number; dy: number }[]; w: number; h: number }
/** Lines of nearly the same length are set to the same measure, as on a poster; others are centred. */
function humSetLines(said: string, font: string): HumSetting | null {
  const block = layoutText(said, { font, size: 100, tracking: 0.012, align: 'left' }), pen = measurer(font, 100);
  const lines = block.lines.map((_, n) => {
    let l = 1e9, r = -1e9, t = 1e9, b = -1e9;
    for (const g of block.glyphs) if (g.line === n) {
      const m = pen.measureText(g.ch);
      l = Math.min(l, g.x - m.actualBoundingBoxLeft); r = Math.max(r, g.x + m.actualBoundingBoxRight);
      t = Math.min(t, g.y - m.actualBoundingBoxAscent); b = Math.max(b, g.y + m.actualBoundingBoxDescent);
    }
    return { k: 1, x: l, y: t, w: r - l, h: b - t, dx: 0, dy: 0 };
  });
  const real = lines.filter((q) => q.w > 0 && q.h > 0);
  if (!real.length) return null;
  const w = Math.max(...real.map((q) => q.w)), even = real.length > 1 && Math.min(...real.map((q) => q.w)) > w * 0.6;
  let y = 0, h = 0;
  for (const q of lines) {
    if (!(q.w > 0 && q.h > 0)) { y += 40; continue; }
    q.k = even ? w / q.w : 1; q.dx = (w - q.w * q.k) / 2; q.dy = y;
    h = y + q.h * q.k; y = h + 13;
  }
  return { block, lines, w, h };
}

/** The most a gap between two letters may grow, in hundredths of the type size. */
const HUM_OPEN = 9;
/** Distance to the word in plate units, negative inside; null when there is nothing to write. */
function humWord(p: { hx: number; hy: number; nx: number; ny: number; round: boolean }, text: string, font: string): { sd: Float32Array; ink: number } | null {
  const px = (p.nx - 1) / (2 * p.hx);
  let best: { s: number; set: HumSetting } | null = null;
  for (const said of humBreaks(text, p.hy > p.hx * 1.1)) {
    const set = said ? humSetLines(said, font) : null;
    if (!set) continue;
    // Inside a circle the corners of the block have to fit; on a square only its sides.
    const s = p.round ? 1.84 / Math.hypot(set.w, set.h) : Math.min((2 * p.hx * 0.88) / set.w, (2 * p.hy * 0.88) / set.h);
    if (!best || s > best.s * 1.04) best = { s, set };
  }
  if (!best) return null;
  const c = document.createElement('canvas');
  c.width = p.nx; c.height = p.ny;
  const ctx = c.getContext('2d', { willReadFrequently: true })!, { set } = best, k = best.s * px;
  /* where the height is what limits the size, the letters open up to take the width */
  const many = set.lines.map((_, n) => set.block.glyphs.reduce((a, g) => a + Number(g.line === n), 0)), gaps = Math.min(...many.map((n, i) => (set.lines[i].w > 0 ? (n - 1) * set.lines[i].k : 1e9)));
  const wider = p.round || gaps < 1 || gaps > 1e8 ? 0 : clamp((2 * p.hx * 0.88) / best.s - set.w, 0, gaps * HUM_OPEN), seen = set.lines.map(() => 0);
  for (const g of set.block.glyphs) {
    const q = set.lines[g.line], n = many[g.line], out = (q.k * q.w > set.w * 0.98 ? wider / Math.max(1, n - 1) : (wider * q.k * q.w) / set.w / Math.max(1, n - 1)) * (seen[g.line]++ - (n - 1) / 2);
    ctx.font = fontAt(font, 100 * k * q.k);
    ctx.fillText(g.ch, p.nx / 2 + (q.dx + (g.x - q.x) * q.k - set.w / 2 + out) * k, p.ny / 2 + (q.dy + (g.y - q.y) * q.k - set.h / 2) * k);
  }
  const rgba = ctx.getImageData(0, 0, p.nx, p.ny).data, data = new Uint8ClampedArray(p.nx * p.ny);
  let ink = 0;
  // Rows run upwards on the plate and downwards on a canvas.
  for (let y = 0; y < p.ny; y++) for (let x = 0; x < p.nx; x++) { const a = rgba[((p.ny - 1 - y) * p.nx + x) * 4 + 3]; data[y * p.nx + x] = a; ink += a / 255; }
  if (!ink) return null;
  const sd = distanceField({ data, width: p.nx, height: p.ny });
  for (let i = 0; i < sd.length; i++) sd[i] /= px;
  return { sd, ink: ink / (px * px) };
}

/**
 * How loud the last figure is away from the word, 0..1: such that sand running down its slope, from an even spread,
 * fills every letter to the same depth. That is a Poisson equation: sand to spare outside, sand wanted inside.
 */
function humShare(p: { nx: number; ny: number; round: boolean }, sd: Float32Array): Float32Array {
  const q = 5, w = Math.floor((p.nx - 1) / q) + 1, h = Math.floor((p.ny - 1) / q) + 1, need = new Float32Array(w * h), on = new Uint8Array(w * h), u = new Float32Array(w * h);
  let all = 0, ink = 0;
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    on[i] = p.round && Math.hypot((x / (w - 1)) * 2 - 1, (y / (h - 1)) * 2 - 1) > 1 ? 0 : 1;
    if (!on[i]) continue;
    const n = Math.min(p.ny - 1, y * q) * p.nx + Math.min(p.nx - 1, x * q);
    all++;
    need[i] = smooth(0.012, -0.012, sd[n]);
    ink += need[i];
  }
  for (let i = 0; i < need.length; i++) need[i] = 1 - (need[i] * all) / Math.max(1e-3, ink);
  for (let k = 0; k < 260; k++) for (let y = 0; y < h; y++) for (let x = (y + k) & 1, i = y * w + x; x < w; x += 2, i += 2) {
    if (!on[i]) continue;
    let s = 0, c = 0;
    if (x > 0 && on[i - 1]) { s += u[i - 1]; c++; }
    if (x < w - 1 && on[i + 1]) { s += u[i + 1]; c++; }
    if (y > 0 && on[i - w]) { s += u[i - w]; c++; }
    if (y < h - 1 && on[i + w]) { s += u[i + w]; c++; }
    if (c) u[i] += 1.88 * ((s + need[i]) / c - u[i]);
  }
  let lo = 1e9, hi = -1e9;
  for (let i = 0; i < u.length; i++) if (on[i]) { lo = Math.min(lo, u[i]); hi = Math.max(hi, u[i]); }
  const out = new Float32Array(p.nx * p.ny);
  for (let y = 0, i = 0; y < p.ny; y++) for (let x = 0; x < p.nx; x++, i++) {
    const a = Math.min(w - 2, Math.floor(x / q)), b = Math.min(h - 2, Math.floor(y / q)), s = Math.min(1, x / q - a), t = Math.min(1, y / q - b), n = b * w + a;
    out[i] = clamp(((u[n] * (1 - s) + u[n + 1] * s) * (1 - t) + (u[n + w] * (1 - s) + u[n + w + 1] * s) * t - lo) / (hi - lo || 1));
  }
  return out;
}

/** The ridge a letter is heaped to, in whole grains: one or two at the foot, the rest towards the middle of the stroke. */
function humHeap(p: { hx: number; hy: number; nx: number; ny: number }, sd: Float32Array, grain: number, cx: number, cy: number, layers: number): Uint8Array {
  const out = new Uint8Array(cx * cy), up = new Float32Array(cx * cy), foot = Math.max(1, layers * 0.62);
  let sum = 0, n = 0;
  for (let y = 0, i = 0; y < cy; y++) for (let x = 0; x < cx; x++, i++) {
    const d = -sd[Math.min(p.ny - 1, Math.round((((y + 0.5) * grain) / (2 * p.hy)) * (p.ny - 1))) * p.nx + Math.min(p.nx - 1, Math.round((((x + 0.5) * grain) / (2 * p.hx)) * (p.nx - 1)))];
    if (d <= 0) continue;
    up[i] = 0.02 + 0.13 * (1 - Math.exp(-d / 0.09)); sum += up[i]; n++;
  }
  const k = Math.max(0, layers - foot) * (n / Math.max(1e-3, sum));
  for (let y = 0, i = 0; y < cy; y++) for (let x = 0; x < cx; x++, i++) if (up[i]) out[i] = Math.min(200, Math.floor(foot + up[i] * k + ((52.9829189 * ((x * 0.06711056 + y * 0.00583715) % 1)) % 1)));
  return out;
}

const humBessel = (n: number, x: number) => {
  let s = 0;
  for (let i = 0; i < 48; i++) { const q = ((i + 0.5) / 48) * Math.PI; s += Math.cos(n * q - x * Math.sin(q)); }
  return s / 48;
};
/** Wave number of the figure with n diameters and s circles whose rim swings freely. */
function humRim(n: number, s: number) {
  let seen = -1, was = humBessel(n, 0.35);
  let up = true;
  for (let x = 0.4; x < 40; x += 0.05) {
    const v = humBessel(n, x);
    if ((v < was) === up) { up = !up; if (++seen === s) return x - 0.05; }
    was = v;
  }
  return 20;
}

function humPlate(width: number, height: number, o: HumSet): HumPlate {
  const round = o.shape === 'round', aspect = round ? 1 : clamp(width / height, 0.72, 1.6) ** 0.92;
  const hx = Math.max(1, aspect), hy = Math.max(1, 1 / aspect);
  const res = 150, nx = Math.round(2 * hx * res) + 1, ny = Math.round(2 * hy * res) + 1;
  const base = { hx, hy, nx, ny, round };
  const X = Float32Array.from({ length: nx }, (_, i) => (i / (nx - 1)) * 2 - 1), Y = Float32Array.from({ length: ny }, (_, i) => (i / (ny - 1)) * 2 - 1);

  const level = (w: Float32Array) => { let m = 0; for (const v of w) m = Math.max(m, Math.abs(v)); for (let i = 0; i < w.length; i++) w[i] /= m; return w; };
  /** A free square plate: the same pair of waves along either side; the corners swing. */
  const square = (m: number, n: number, turn: number) => {
    const wave = (k: number, at: Float32Array) => at.map((v) => Math.cos((k * Math.PI * (v + 1)) / 2));
    const mx = wave(m, X), n_x = wave(n, X), my = wave(m, Y), n_y = wave(n, Y), a = new Float32Array(nx * ny), b = new Float32Array(nx * ny);
    for (let y = 0, i = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) { a[i] = mx[x] * n_y[y]; b[i] = n_x[x] * my[y]; }
    const k = (Math.hypot(m, n) * Math.PI) / 2;
    return { a: { w: a, k }, b: { w: b, k }, turn };
  };
  /** A free disc: n diameters and s circles; the pair is the same figure turned by a quarter of its period. */
  const disc = (n: number, s: number, turn: number) => {
    const k = humRim(n, s), radial = Float32Array.from({ length: 402 }, (_, i) => humBessel(n, (k * i) / 280)), a = new Float32Array(nx * ny), b = new Float32Array(nx * ny);
    for (let y = 0, i = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) {
      const r = Math.hypot(X[x], Y[y]) * 280, j = Math.min(400, Math.floor(r)), v = radial[j] + (radial[j + 1] - radial[j]) * (r - j), q = Math.atan2(Y[y], X[x]) * n;
      a[i] = v * Math.cos(q); b[i] = v * Math.sin(q);
    }
    level(a); level(b);
    return { a: { w: a, k }, b: { w: b, k }, turn };
  };
  const up = Math.round(o.high), D = Math.PI / 4;
  const modes = round
    ? [disc(2 + (up >> 1), 1, 0.4), disc(4 + (up >> 1), 1 + (up >> 1), 0), disc(6 + up, 2 + (up >> 1), 0.2), disc(5 + up, 4, 0)]
    : [square(1 + (up >> 1), 3 + up, -D), square(3 + up, 5 + up, D), square(4 + up, 7 + up, -D), square(5 + up, 9 + up, D)];

  /* The last figure is one no plate has: still inside the letters, and louder the further from them. */
  const letters = humWord(base, o.text, o.font);
  const word = new Float32Array(nx * ny);
  if (letters) {
    const way = humShare(base, letters.sd);
    /* quietest along the middle of a stroke, so that sand creeps there; and no hard border at its foot */
    for (let i = 0; i < word.length; i++) { const d = letters.sd[i]; word[i] = d < 0 ? 0.045 + 0.028 * Math.max(-1, d / 0.06) : mix(0.045, 0.2 + 0.7 * way[i] + 0.1 * Math.min(1, d / 0.04), smooth(-0.004, 0.02, d)); }
  }

  const count = Math.round(o.grains), area = round ? Math.PI : 4 * hx * hy;
  const cover = letters ? clamp((letters.ink / area) * 1.9, 0.2, 0.6) : 0.3;
  const grain = Math.sqrt((area * cover) / count) * o.coarse;
  const cx = Math.ceil((2 * hx) / grain), cy = Math.ceil((2 * hy) / grain), corner = 0.05;

  const layers = letters ? Math.max(1, (count * grain * grain) / letters.ink) : 1e9;
  const heap = letters ? humHeap(base, letters.sd, grain, cx, cy, layers) : new Uint8Array(0);

  /* Strewn by hand from the left: thick where it was poured, thin where it was flung, one grain to a place. */
  const strewn = new Float32Array(count * 3), next = stream(o.seed * 131 + 7), taken = new Uint8Array(cx * cy);
  const lump = (x: number, y: number, s: number) => {
    const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j), h = (a: number, b: number) => hash(a + 40, b + 40, s + o.seed);
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
  };
  const gw = 96, gh = 96, poured = new Float32Array(gw * gh);
  for (let y = 0, i = 0; y < gh; y++) for (let x = 0; x < gw; x++, i++) {
    const X0 = ((x / (gw - 1)) * 2 - 1) * hx, Y0 = ((y / (gh - 1)) * 2 - 1) * hy, c = X0 * 0.8 + Y0 * 0.6, s = Y0 * 0.8 - X0 * 0.6;
    poured[i] = 0.02 + 1.3 * lump(c * 1.3 + 9, s * 3.4 + 3, 1) ** 3 + 0.5 * lump(c * 4, s * 11, 2) ** 4;
  }
  for (let i = 0; i < count; i++) {
    for (let tries = 0; ; tries++) {
      const x = (next() * 2 - 1) * (hx - 0.03), y = (next() * 2 - 1) * (hy - 0.03), roll = next();
      if (round && Math.hypot(x, y) > 0.97) continue;
      const thick = poured[Math.floor((y / hy * 0.5 + 0.5) * gh) * gw + Math.floor((x / hx * 0.5 + 0.5) * gw)];
      if (roll > thick && tries < 60) continue;
      const cell = Math.floor((y + hy) / grain) * cx + Math.floor((x + hx) / grain);
      if (taken[cell] > (tries > 40 ? 2 : 0)) continue;
      strewn[i * 3] = x; strewn[i * 3 + 1] = y; strewn[i * 3 + 2] = taken[cell]++;
      break;
    }
  }
  return { ...base, corner, modes, word: letters ? { w: word, k: 7 } : { w: new Float32Array(0), k: 0 }, heap, grain, cx, cy, strewn, count, layers };
}

/* ============================================================================= pieces/hum/sand */

const HUM_DT = 1 / 60;
/** Steps between two snapshots. */
const HUM_EVERY = 45;
/** Cells to a side of a block of the flow that evens the letters out. */
const HUM_BLOCK = 8;
/** Gravity in plate units: the plate is about 30 cm across, so one unit is 15 cm. */
const HUM_G = 65;
/** Numbers per grain: from x, y; to x, y; when it left; how long it flies; layer it left and layer it lands on. */
const HUM_N = 8;

interface HumState {
  g: Float32Array;
  /** Grains stacked in every cell, those still on their way included. */
  pile: Uint8Array;
  /** The finger: where it is, how fast, whether it is down; and the figure it makes. */
  hx: number;
  hy: number;
  hvx: number;
  hvy: number;
  hand: number;
  turn: number;
  /** Seconds it has been down without a break. */
  held: number;
  /** Seconds since the last note was asked for again, after a finger spoilt the word; -1 when nobody did. */
  again: number;
  /** Has the plate been struck? */
  struck: boolean;
  /** When the last grain is down again. */
  calm: number;
  /** Which way sand is short, block by block, while the word is played: two numbers each, replaced and never changed. */
  way: Float32Array | null;
  /** Counts the steps in which anything moved. */
  rev: number;
}

interface HumCue {
  /** Which figure, and how hard the plate is driven, 0..1. Between two figures the plate only rattles, 0..1. */
  mode: number;
  rattle: number;
  drive: number;
  struck: boolean;
}
interface HumWorldSpec {
  plate: HumPlate;
  power: number;
  tidy: number;
  seed: number;
  /** Time in the sand's own seconds. */
  cue: (t: number) => HumCue;
  /** When the last note starts and how long it sounds. */
  last: [number, number];
  pick: (x: number, y: number, t: number) => [number, number];
}

const humCos = Float32Array.from({ length: 1024 }, (_, i) => Math.cos((i / 512) * Math.PI)), humSin = Float32Array.from({ length: 1024 }, (_, i) => Math.sin((i / 512) * Math.PI));

/**
 * Sand on a plate. A grain lies still until the plate under it accelerates harder than gravity holds it down; then it
 * is thrown, flies its parabola, and lands. Where the plate stands still nothing throws it again: that is all there is
 * to a Chladni figure, and to the word. A cell holds one grain per layer and a pile only stands as steep as sand does.
 */
function humWorld(s: HumWorldSpec) {
  const { plate: p } = s, { nx, ny, hx, hy, cx, cy, grain, count, round, strewn, heap } = p;
  const sx = (nx - 1) / (2 * hx), sy = (ny - 1) / (2 * hy), mixed = new Float32Array(nx * ny);
  const inX = hx - 2.5 * grain, inY = hy - 2.5 * grain, inR = 1 - 2.5 * grain;
  /* the four cells beside a cell, twice over, so that one can start with any of them */
  const around = Int32Array.of(1, -cx, -1, cx, 1, -cx, -1);
  let mixKey = NaN, mixMode = -1;

  const init = (): HumState => {
    const g = new Float32Array(count * HUM_N), pile = new Uint8Array(cx * cy);
    for (let i = 0, k = 0; i < count; i++, k += HUM_N) {
      const x = strewn[i * 3], y = strewn[i * 3 + 1], z = strewn[i * 3 + 2];
      g[k] = g[k + 2] = x; g[k + 1] = g[k + 3] = y; g[k + 4] = -1; g[k + 5] = 0; g[k + 6] = g[k + 7] = z;
      pile[Math.floor((y + hy) / grain) * cx + Math.floor((x + hx) / grain)]++;
    }
    return { g, pile, hx: 0, hy: 0, hvx: 0, hvy: 0, hand: 0, turn: 0, held: 0, again: -1, struck: false, calm: 0, way: null, rev: 0 };
  };
  const clone = (a: HumState): HumState => ({ ...a, g: a.g.slice(), pile: a.pile.slice() });

  /** The figure of a pair: the two waves have the same pitch, so any mixture of them sounds, and a finger picks the one that is still under it. */
  const figure = (mode: number, turn: number) => {
    if (mode === mixMode && turn === mixKey) return mixed;
    mixMode = mode; mixKey = turn;
    const { a, b } = p.modes[mode], u = Math.cos(turn), v = Math.sin(turn), A = a.w, B = b.w, most = round ? 1 : Math.max(0.5, Math.abs(u) + Math.abs(v)), m = 1 / most;
    for (let i = 0; i < mixed.length; i++) mixed[i] = (A[i] * u + B[i] * v) * m;
    return mixed;
  };
  const read = (w: Float32Array, x: number, y: number) => {
    const u = (x + hx) * sx, v = (y + hy) * sy, i = Math.min(nx - 2, Math.max(0, u | 0)), j = Math.min(ny - 2, Math.max(0, v | 0)), n = j * nx + i;
    return (w[n] * (1 - u + i) + w[n + 1] * (u - i)) * (1 - v + j) + (w[n + nx] * (1 - u + i) + w[n + nx + 1] * (u - i)) * (v - j);
  };

  /** What the plate does to a grain, cell by cell: how hard it throws, and which way it leans there. */
  const kept = new Map<number, Float32Array>(), spare = new Float32Array(cx * cy * 3);
  let spareKey = '';
  const survey = (w: Float32Array, tilt: number, out: Float32Array, k = 0) => {
    const lastX = 2 * hx * sx - 1e-3, lastY = 2 * hy * sy - 1e-3;
    for (let y = 0, i = 0; y < cy; y++) {
      const v = Math.min(lastY, (y + 0.5) * grain * sy), b = v | 0, fv = v - b;
      for (let x = 0; x < cx; x++, i += 3) {
        const u = Math.min(lastX, (x + 0.5) * grain * sx), a = u | 0, fu = u - a, n = b * nx + a, w0 = w[n], w1 = w[n + 1], w2 = w[n + nx], w3 = w[n + nx + 1];
        const at = (w0 * (1 - fu) + w1 * fu) * (1 - fv) + (w2 * (1 - fu) + w3 * fu) * fv, sign = at < 0 ? 1 : -1;
        const gx = ((w1 - w0) * (1 - fv) + (w3 - w2) * fv) * sx * sign, gy = ((w2 - w0) * (1 - fu) + (w3 - w1) * fu) * sy * sign, gl = Math.sqrt(gx * gx + gy * gy) + 1e-6, flat = k ? Math.max(0, 1 - (gl / k) * 5) : 0, lean = Math.min(1, gl * tilt + flat * Math.min(1, gl * 12)) / gl;
        /* where many still lines meet the plate is level, not still: the least draught clears it towards the lines */
        out[i] = Math.abs(at) + 0.04 * flat; out[i + 1] = gx * lean; out[i + 2] = gy * lean;
      }
    }
    return out;
  };

  /**
   * Where the letters still want sand and where there is too much of it: a flow from one to the other that never crosses
   * itself, solved coarsely from the piles as they stand. The plate leans that way.
   */
  const bw = Math.ceil(cx / HUM_BLOCK), bh = Math.ceil(cy / HUM_BLOCK), over = new Float32Array(bw * bh), level = new Float32Array(bw * bh);
  const conduct = (pile: Uint8Array) => {
    const out = new Float32Array(bw * bh * 2);
    over.fill(0); level.fill(0);
    for (let y = 0, i = 0; y < cy; y++) for (let x = 0, b = ((y / HUM_BLOCK) | 0) * bw; x < cx; x++, i++) over[b + ((x / HUM_BLOCK) | 0)] += pile[i] - heap[i];
    let rest = 0;
    for (const v of over) rest += v;
    rest /= over.length;
    for (let k = 0; k < 44; k++) for (let y = 0; y < bh; y++) for (let x = (y + k) & 1, i = y * bw + x; x < bw; x += 2, i += 2) {
      const l = x ? level[i - 1] : level[i], r = x < bw - 1 ? level[i + 1] : level[i], d = y ? level[i - bw] : level[i], u = y < bh - 1 ? level[i + bw] : level[i];
      level[i] += 1.7 * ((l + r + d + u + (over[i] - rest) / (HUM_BLOCK * HUM_BLOCK)) * 0.25 - level[i]);
    }
    for (let y = 0, i = 0; y < bh; y++) for (let x = 0; x < bw; x++, i++) {
      const gx = level[x ? i - 1 : i] - level[x < bw - 1 ? i + 1 : i], gy = level[y ? i - bw : i] - level[y < bh - 1 ? i + bw : i], m = Math.min(1, Math.sqrt(gx * gx + gy * gy) * 0.8) / (Math.sqrt(gx * gx + gy * gy) + 1e-6);
      out[i * 2] = gx * m; out[i * 2 + 1] = gy * m;
    }
    return out;
  };

  /** One blow from below: every grain leaves at once and comes down as it was first strewn. */
  function strike(st: HumState, t: number) {
    const { g } = st, slab = Math.round(Math.sqrt(count) / 2.2);
    /* who goes where: strip by strip and then along the strip, so that paths open like a fan and hardly cross */
    const order = (from: Float32Array, stride: number, at: number) => {
      /* sort by counting: which strip first, then the place along it */
      const sort = (ids: Uint32Array, e: number, reach: number, lo: number, hi: number) => {
        const n = 2048, tally = new Uint32Array(n + 1), out = new Uint32Array(hi - lo), key = (i: number) => Math.min(n - 1, Math.max(0, ((from[i * stride + at + e] + reach) / (2 * reach)) * n | 0));
        for (let q = lo; q < hi; q++) tally[key(ids[q]) + 1]++;
        for (let q = 0; q < n; q++) tally[q + 1] += tally[q];
        for (let q = lo; q < hi; q++) out[tally[key(ids[q])]++] = ids[q];
        ids.set(out, lo);
      };
      const ids = new Uint32Array(count), per = Math.ceil(count / slab);
      for (let i = 0; i < count; i++) ids[i] = i;
      sort(ids, 0, hx, 0, count);
      for (let q = 0; q < count; q += per) sort(ids, 1, hy, q, Math.min(count, q + per));
      return ids;
    };
    const here = order(g, HUM_N, 2), there = order(strewn, 3, 0);
    st.pile.fill(0);
    for (let q = 0; q < count; q++) {
      /* neighbours swap places at random: a crowd, not a grid being stretched */
      const h = Math.imul(q + 1, 0x9e3779b1) ^ (s.seed * 7919), r1 = ((Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) >>> 8) & 0xffff) / 65536, r2 = ((Math.imul(h ^ (h >>> 13), 0x297a2d39) >>> 7) & 0xffff) / 65536;
      const i = here[q], j = there[q], k = i * HUM_N, x = g[k + 2], y = g[k + 3];
      /* the plate swings most in its middle, and no two handfuls lie equally loose: a crown with jets in it, not a slab */
      const swell = Math.exp(((x * x) / (hx * hx) + (y * y) / (hy * hy)) * -1.5), clod = 0.5 + 0.5 * Math.sin(x * 9.1 + 1.7 * Math.sin(y * 5.3 + s.seed)) * Math.sin(y * 7.7 + 1.3 * Math.sin(x * 6.1));
      const v = HUM_G * 0.5 * ((0.5 + 0.5 * swell) * (0.76 + 0.24 * clod) * (0.17 + 0.27 * r1 * Math.sqrt(r1)));
      g[k] = x; g[k + 1] = y; g[k + 2] = strewn[j * 3]; g[k + 3] = strewn[j * 3 + 1];
      g[k + 4] = t + r2 * 0.006; g[k + 5] = (2 * v) / HUM_G; st.calm = Math.max(st.calm, g[k + 4] + g[k + 5]);
      g[k + 6] = g[k + 7]; g[k + 7] = strewn[j * 3 + 2];
    }
    for (let i = 0; i < count; i++) st.pile[Math.floor((strewn[i * 3 + 1] + hy) / grain) * cx + Math.floor((strewn[i * 3] + hx) / grain)]++;
  }

  function advance(st: HumState, t: number, input: InputTrack) {
    const { g, pile } = st;
    const f = input.at(t + HUM_DT * 0.5), was = st.hand;
    if (f.down) {
      const [x, y] = s.pick(f.x, f.y, t);
      if (was > 0) { st.hvx += ((x - st.hx) / HUM_DT - st.hvx) * 0.5; st.hvy += ((y - st.hy) / HUM_DT - st.hvy) * 0.5; } else st.hvx = st.hvy = 0;
      st.hx = x; st.hy = y;
    }
    st.hand = f.down ? Math.min(1, was + HUM_DT / 0.05) : Math.max(0, was - HUM_DT / 0.12);
    if (f.down) st.again = -1;
    else if (st.held > 0 && t > s.last[0] + 0.25) st.again = 0;
    else if (st.again >= 0) st.again += HUM_DT;
    st.held = f.down ? st.held + HUM_DT : 0;
    const c = s.cue(st.again >= 0 ? s.last[0] + Math.min(st.again, s.last[1]) : t);
    if (c.struck && !st.struck) { st.struck = true; st.rev++; strike(st, t); return; }
    if (st.struck) return;

    let mode = c.mode, drive = c.drive, field: Float32Array, k: number, turn = 0;
    const touched = f.down;
    if (touched) {
      /* The plate answers a finger with a figure of its own, one that is still exactly where it is held. */
      mode = Math.min(mode, 2);
      const { a, b } = p.modes[mode];
      const wa = read(a.w, st.hx, st.hy), wb = read(b.w, st.hx, st.hy), want = Math.atan2(-wa, wb);
      let by = want - st.turn;
      by -= Math.round(by / Math.PI) * Math.PI; // a figure and its negative are the same figure
      st.turn += was > 0 ? by * 0.35 : by;
      turn = st.turn; drive = Math.max(drive, 0.95 * st.hand);
    } else if (mode < 3) turn = p.modes[mode].turn;
    const isWord = mode >= 3 && p.word.w.length > 0;
    if (isWord) { field = p.word.w; k = p.word.k; } else { field = figure(Math.min(3, mode), mode >= 3 ? p.modes[3].turn : turn); k = p.modes[Math.min(3, mode)].a.k; }
    if (drive < 0.02 && !touched) return;
    st.rev++;

    const rattle = touched ? Number(st.held < 0.13) * st.hand : c.rattle * drive, loose = 0.34 * Math.sqrt(s.power), high = Math.max(0, drive - 0.6) / 0.4, boil = 0.04 + 1.2 * high;
    const gamma = (isWord ? 40 : 75) * s.power, reach = (isWord ? 0.3 : 1.9 / k) * (0.6 + 0.4 * s.power), pull = 0.5 + 0.6 * s.tidy, wild = 1.15 - 0.6 * s.tidy, vmax = HUM_G * 0.5 * (rattle > 0 ? 0.17 : isWord ? 0.1 : 0.085) * Math.sqrt(s.power);
    const tiltBy = isWord ? 6 : 3.2 / k, step = Math.round(t / HUM_DT) + s.seed * 7919, push = Math.hypot(st.hvx, st.hvy), nearHand = touched ? 0.1 * 0.1 : 0;
    if (isWord && (!st.way || Math.round(t / HUM_DT) % 5 === 0)) st.way = conduct(pile);
    const flow = isWord ? st.way : null;
    let plan: Float32Array;
    if (touched) {
      if (spareKey !== `${mode} ${turn}`) { spareKey = `${mode} ${turn}`; survey(field, tiltBy, spare, k); }
      plan = spare;
    } else kept.set(mode, plan = kept.get(mode) ?? survey(field, tiltBy, new Float32Array(cx * cy * 3), isWord ? 0 : k));
    /* every grain is asked every other step: the plate swings a hundred times in between */
    for (let i = step & 1, q = i * HUM_N; i < count; i += 2, q += 2 * HUM_N) {
      if (g[q + 4] + g[q + 5] > t) continue;
      const x = g[q + 2], y = g[q + 3];
      const cell = ((y + hy) / grain | 0) * cx + ((x + hx) / grain | 0), stack = pile[cell], w = plan[cell * 3];
      let amp = w * drive, shoved = false;
      /* what is heaped higher than its neighbours lies looser, and travels until the letter is level */
      const heaped = isWord && w < 0.06 && stack > heap[cell];
      if (heaped) amp = Math.min(0.8, amp + boil * (stack - heap[cell]));
      /* a plate that only rattles is quietest at its stem */
      const wander = rattle > 0 ? rattle * (0.92 - 0.5 * Math.exp((x * x + y * y) * -1.6)) : 0;
      if (wander > 0) amp = wander;
      if (nearHand && push > 0.25) { const dx = x - st.hx, dy = y - st.hy; shoved = dx * dx + dy * dy < nearHand; }
      if (amp * gamma < 1 && !shoved) continue;
      const over = stack - 1 - g[q + 7];
      if (over > 0 && amp * gamma < 1 + 1.6 * over) continue; // others lie on top of it: it takes more to throw the lot
      /* two numbers out of one hash */
      let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(step, 0x85ebca6b);
      h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h ^= h >>> 12;
      if (amp < 0.2 && !wander && (h >>> 21) > 1000 + amp * 7000) continue; // the least throws come less often than the hardest
      const way = h & 0x3ff, r1 = way / 1024, r2 = ((h >>> 10) & 0x3ff) / 1024, r3 = ((h >>> 20) & 0x7ff) / 2048;
      let tx: number, ty: number, vz: number;
      if (shoved) {
        const e = 0.05 + 0.05 * r1;
        tx = x + st.hvx * e + (x - st.hx) * 0.5; ty = y + st.hvy * e + (y - st.hy) * 0.5; vz = vmax * (0.25 + 0.5 * r2);
      } else {
        /* the swinging plate leans away from its loud places, and throws the way it leans */
        const d = (wander || heaped ? loose : reach) * (heaped ? Math.max(amp, 0.5 * high) : amp) * (0.35 + 0.65 * r3), lean = wander || heaped ? 0 : pull;
        let ax = plan[cell * 3 + 1] * lean, ay = plan[cell * 3 + 2] * lean;
        if (flow) { const b = ((((y + hy) / grain | 0) / HUM_BLOCK | 0) * bw + (((x + hx) / grain | 0) / HUM_BLOCK | 0)) * 2; ax += flow[b] * 1.1; ay += flow[b + 1] * 1.1; }
        tx = x + d * (humCos[way] * wild + ax); ty = y + d * (humSin[way] * wild + ay);
        vz = vmax * (0.12 + 0.88 * amp) * (0.45 + 0.55 * r2);
      }
      /* the machined lip sends a grain back */
      if (round) { const r = Math.sqrt(tx * tx + ty * ty); if (r > inR) { const m = Math.max(0.2, (2 * inR - r) / r); tx *= m; ty *= m; } }
      else {
        if (tx > inX) tx = Math.max(-inX, 2 * inX - tx); else if (tx < -inX) tx = Math.min(inX, -2 * inX - tx);
        if (ty > inY) ty = Math.max(-inY, 2 * inY - ty); else if (ty < -inY) ty = Math.min(inY, -2 * inY - ty);
      }
      pile[cell]--;
      const X = (tx + hx) / grain | 0, Y = (ty + hy) / grain | 0;
      /* a grain that lands on a slope steeper than sand can stand rolls down it */
      for (let roll = 0, at = Y * cx + X; roll < 14; roll++) {
        const top = pile[at];
        if (top < 2) break;
        const m = (h >>> roll) & 3, a = around[m], b = around[m + 1], c = around[m + 2], e = around[m + 3];
        let low = top - 1, go = 0, z = pile[at + a];
        if (z < low) { low = z; go = a; }
        if ((z = pile[at + b]) < low) { low = z; go = b; }
        if ((z = pile[at + c]) < low) { low = z; go = c; }
        if ((z = pile[at + e]) < low) { low = z; go = e; }
        if (!go) break;
        at += go;
        if (go === 1) tx += grain; else if (go === -1) tx -= grain; else if (go > 0) ty += grain; else ty -= grain;
        if (Math.abs(tx) > inX - grain || Math.abs(ty) > inY - grain) break;
      }
      tx = Math.fround(tx); ty = Math.fround(ty); // the cell is found again from what is stored
      const land = ((ty + hy) / grain | 0) * cx + ((tx + hx) / grain | 0);
      g[q] = x; g[q + 1] = y; g[q + 2] = tx; g[q + 3] = ty;
      g[q + 4] = t + r2 * HUM_DT * 1.8; g[q + 5] = (2 * vz) / HUM_G;
      g[q + 6] = g[q + 7]; g[q + 7] = pile[land]++;
    }
  }
  return { init, clone, advance };
}
type HumWorld = ReturnType<typeof humWorld>;

/**
 * The sand's own film: any moment gives the same state whether it was played to, jumped to or gone back to. Like Sim in
 * core, and it can also be run ahead in small slices, so that a jump finds its way prepared.
 */
class HumReel {
  private readonly world: HumWorld;
  private readonly input: InputTrack;
  private state: HumState;
  private step = 0;
  private saved: HumState[] = [];
  private scout: HumState | null = null;
  private far = 0;
  constructor(world: HumWorld, input: InputTrack) {
    this.world = world;
    this.input = input;
    this.state = world.init();
    this.saved[0] = world.clone(this.state);
  }
  /** Where nothing has moved since the last snapshot, the two share their grains. */
  private keep(s: HumState, step: number) {
    const slot = step / HUM_EVERY, last = this.saved[slot - 1];
    if (slot % 1 || this.saved[slot] || !last) return;
    this.saved[slot] = last.rev === s.rev ? { ...s, g: last.g, pile: last.pile } : this.world.clone(s);
  }
  at(t: number): HumState {
    const want = Math.max(0, Math.floor(t / HUM_DT + 1e-6)), slot = Math.min(Math.floor(want / HUM_EVERY), this.saved.length - 1) * HUM_EVERY;
    if (want < this.step || slot > this.step) { this.state = this.world.clone(this.saved[slot / HUM_EVERY]); this.step = slot; }
    while (this.step < want) { this.world.advance(this.state, this.step * HUM_DT, this.input); this.keep(this.state, ++this.step); }
    return this.state;
  }
  /** Work ahead for a few milliseconds; true while there is more to do before `until`. */
  ahead(ms: number, until: number): boolean {
    const from = (this.saved.length - 1) * HUM_EVERY, stop = performance.now() + ms;
    if (!this.scout || this.far < from) { this.scout = this.world.clone(this.saved[from / HUM_EVERY]); this.far = from; }
    while (this.far * HUM_DT < until) {
      if (performance.now() > stop) return true;
      this.world.advance(this.scout, this.far * HUM_DT, this.input);
      this.keep(this.scout, ++this.far);
    }
    this.scout = null;
    return false;
  }
  /** New input arrived at time t. */
  forget(t: number) {
    const step = Math.max(0, Math.floor(t / HUM_DT));
    this.scout = null;
    this.saved.length = Math.min(this.saved.length, Math.floor(step / HUM_EVERY) + 1);
    if (this.step > step) { const slot = this.saved.length - 1; this.state = this.world.clone(this.saved[slot]); this.step = slot * HUM_EVERY; }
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

/* ================================================================================== pieces/hum */

/**
 * Hum: a plate of black steel, strewn with sand and played with a bow. Every grain is thrown by the plate under it and
 * comes to rest where the plate is still, so each note draws its figure; the still places of the last one are a word.
 */
const humParams = {
  text: text('HOLD STILL', '文字', { max: 40, multiline: true, hint: '可換行；留空時最後一個圖形也是真的振型' }),
  font: font('900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  shape: pick('square', '板形', { square: '方板', round: '圓板' }),
  high: num(1, '音高', { min: 0, max: 4, step: 1, hint: '越高，前三個圖形的線越細密' }),
  grains: num(45000, '沙量', { min: 15000, max: 60000, step: 1000, unit: '粒' }),
  coarse: num(1, '沙粒粗細', { min: 0.8, max: 1.5, unit: '×' }),
  power: num(1, '力道', { min: 0.4, max: 1.8, unit: '×', hint: '板子抖得多大力；越大跳得越高、線越細' }),
  tidy: num(0.7, '收束', { min: 0, max: 1, hint: '低：沙到處亂竄；高：很快就排成線' }),
  sand: color('#f4f4f2', '沙的顏色'),
  plate: color('#0a0a0a', '板的顏色', { hint: '黑是氧化鋼板；淺色是琺瑯' }),
  bow: color('#f0240a', '琴弓顏色'),
  ground: color('#0a0a0a', '背景', { clear: true }),
  light: num(0, '燈的方向', { min: -90, max: 90, step: 1, unit: '°' }),
};
type HumOptions = Values<typeof humParams>;

function humScore(): Score {
  /* long, short, shorter, silence, word */
  const a = 0.38, b = 1.66, c = 2.42, w = 3.52, hold = 6.55, hit = hold + 0.42, end = hold + 1.95;
  return {
    tracks: {
      mode: { label: '振型', count: 1, keys: [{ t: b, v: 0, e: 'linear' }, { t: b + 0.2, v: 1, e: 'hold' }, { t: c, v: 1, e: 'linear' }, { t: c + 0.16, v: 2, e: 'hold' }, { t: w, v: 2, e: 'linear' }, { t: w + 0.15, v: 3 }] },
      drive: { label: '運弓力道', count: 1, keys: [
        { t: a, v: 0, e: curves.settle }, { t: a + 0.14, v: 1, e: 'linear' }, { t: a + 0.7, v: 0.85, e: curves.swing }, { t: a + 0.88, v: 0, e: 'hold' },
        { t: b, v: 0, e: curves.snap }, { t: b + 0.08, v: 1, e: 'linear' }, { t: b + 0.54, v: 0.9, e: curves.swing }, { t: b + 0.67, v: 0, e: 'hold' },
        { t: c, v: 0, e: curves.snap }, { t: c + 0.06, v: 1, e: 'linear' }, { t: c + 0.56, v: 0.9, e: curves.swing }, { t: c + 0.68, v: 0, e: 'hold' },
        { t: w, v: 0, e: curves.settle }, { t: w + 0.12, v: 1, e: 'linear' }, { t: w + 0.62, v: 0.92, e: [0.4, 0, 0.6, 1] }, { t: w + 0.92, v: 0.6, e: 'linear' }, { t: w + 1.3, v: 0.55, e: curves.swing }, { t: w + 1.52, v: 0 },
      ] },
      bow: { label: '琴弓', count: 1, unit: '×', keys: [
        { t: 0, v: 0.9, e: 'linear' }, { t: a, v: 0.86, e: [0.3, 0.1, 0.6, 1] }, { t: a + 1, v: -0.7, e: 'linear' }, { t: b, v: -0.74, e: [0.2, 0.2, 0.6, 1] }, { t: b + 0.6, v: 0.62, e: 'linear' },
        { t: c, v: 0.64, e: [0.2, 0.2, 0.6, 1] }, { t: c + 0.56, v: -0.4, e: 'linear' }, { t: c + 0.7, v: -0.44, e: curves.swing }, { t: w - 0.06, v: -0.95, e: [0.25, 0.1, 0.6, 1] }, { t: w + 1.25, v: 0.95, e: 'linear' }, { t: hold, v: 0.9 }, { t: end, v: 0.9 },
      ] },
      lift: { label: '弓離開板子', count: 1, keys: [
        { t: 0, v: 0.05, e: curves.swing }, { t: a - 0.04, v: 0, e: 'hold' }, { t: c + 0.7, v: 0, e: curves.swing }, { t: c + 0.88, v: 0.07, e: curves.swing }, { t: w, v: 0, e: 'hold' }, { t: w + 1.3, v: 0, e: [0.5, 0, 0.6, 1] }, { t: w + 2, v: 1, e: 'hold' }, { t: hold - 0.1, v: 1, e: [0.3, 0, 0.4, 1] }, { t: hit - 0.12, v: 0.3, e: curves.gather }, { t: hit, v: -0.02, e: curves.settle }, { t: hit + 0.3, v: 0.12, e: curves.swing }, { t: end, v: 0.05 },
      ] },
      ring: { label: '餘音', count: 1, keys: [{ t: w + 0.95, v: 0, e: 'linear' }, { t: w + 1.5, v: 1, e: 'linear' }, { t: hold, v: 0.7, e: 'linear' }, { t: hit, v: 0 }] },
      strike: { label: '敲擊', count: 1, keys: [{ t: hold, v: 0, e: 'hold' }, { t: hit, v: 1 }] },
      slow: { label: '沙的時間', count: 1, unit: '×', keys: [{ t: hit + 0.03, v: 1, e: [0.2, 0.6, 0.3, 1] }, { t: hit + 0.16, v: 0.2, e: 'linear' }, { t: hit + 0.62, v: 0.16, e: [0.6, 0, 0.7, 0.4] }, { t: hit + 0.95, v: 1 }] },
      pitch: { label: '鏡頭俯角', count: 1, unit: '°', keys: [
        { t: 0, v: 15, e: 'linear' }, { t: a, v: 17, e: curves.swing }, { t: a + 1.0, v: 42, e: 'linear' }, { t: b, v: 43, e: curves.swing }, { t: c, v: 54, e: curves.swing }, { t: w, v: 47, e: curves.swing }, { t: w + 1.15, v: 74, e: 'linear' }, { t: hold, v: 77, e: [0.7, 0, 0.3, 1] }, { t: hit + 0.12, v: 12, e: 'linear' }, { t: end, v: 15 },
      ] },
      near: { label: '鏡頭遠近', count: 1, unit: '×', keys: [
        { t: 0, v: 0.40, e: 'linear' }, { t: a, v: 0.42, e: curves.swing }, { t: a + 1.0, v: 0.93, e: 'linear' }, { t: b, v: 0.94, e: curves.swing }, { t: c, v: 0.98, e: curves.swing }, { t: w, v: 0.96, e: curves.swing }, { t: w + 1.15, v: 1, e: 'linear' }, { t: hold, v: 0.975, e: [0.7, 0, 0.3, 1] }, { t: hit + 0.12, v: 1.16, e: 'linear' }, { t: hit + 0.6, v: 1.12, e: [0.45, 0, 0.5, 1] }, { t: end, v: 0.40 },
      ] },
    },
    marks: [{ t: a, label: '起弓' }, { t: b, label: '換音' }, { t: c, label: '再高' }, { t: w, label: '成字' }, { t: hit, label: '敲板' }],
    hold,
    end,
  };
}

/** The lamp stands low: a ridge a few grains high throws a long shadow. */
const HUM_LAMP = (20 * Math.PI) / 180;
const HUM_TAN = Math.tan((13.5 * Math.PI) / 180);
/** When the last note starts, and how long the bow stays on it. */
const humLast = (s: Score): [number, number] => {
  const k = s.tracks.mode.keys, d = s.tracks.drive.keys, from = k[Math.max(0, k.length - 2)].t;
  return [from, Math.max(0.3, d[d.length - 1].t - from)];
};
const humDot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function humMount(host: Host<HumOptions>): Renderer {
  const g = new GL(host.canvas(), {});
  const { gl } = g;
  const plan = g.program(humMapVert, humMapFrag);
  const heaped = g.program(quadVert, humHeapFrag);
  const dusk = g.program(quadVert, humLightFrag);
  const slab = g.program(quadVert, humPlateFrag);
  const dots = g.program(humGrainVert, humGrainFrag);
  const wood = g.program(quadVert, humBowFrag);
  const tip = g.program(quadVert, humTipFrag);
  const map = g.target(8, 8), lit = g.target(8, 8), heap = g.target(8, 8, { float: true });
  const sand = { tex: gl.createTexture()!, width: 1, height: 1 };

  let plate!: HumPlate, sim: HumReel | null = null, ahead = 0;
  let plates = 0, simKey = '', leaving = true, fit = 4, sent: Float32Array | null = null, sentAt = -1;
  let sorted = new Float32Array(0), keys = new Uint16Array(0), slots = new Uint32Array(4097);
  /** The sand's own time against the film's: they part when the plate is struck. */
  let warp = new Float32Array(0);
  const WARP = 1 / 240;
  const own = (t: number) => {
    if (!leaving || t <= host.score.hold) return t;
    const x = (t - host.score.hold) / WARP, i = Math.min(warp.length - 2, Math.floor(x));
    return i < 0 ? t : warp[i] + (warp[i + 1] - warp[i]) * Math.min(1, x - i);
  };

  const camera = (t: number, far = fit) => {
    const s = host.score, tip = (at(s, 'pitch', t) * Math.PI) / 180, near = at(s, 'near', t), low = clamp((74 - (tip * 180) / Math.PI) / 58);
    const yaw = 0.06 + 0.2 * low, ce = Math.cos(tip), se = Math.sin(tip), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const f = [-sy * ce, cy * ce, -se], r = [cy, sy, 0], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const close = clamp((0.95 - near) / 0.5), up = at(s, 'strike', t) * (t > s.hold ? 1 : 0), look = [0.74 * close * plate.hx + 0.4 * low * (1 - low) * (1 - close), -0.30 * close * plate.hy, 0.1 * low + 0.3 * up * (1 - close)];
    const d = far * near;
    /* the blow goes through the stand and into the camera */
    const since = up ? t - s.tracks.strike.keys[s.tracks.strike.keys.length - 1].t : 0;
    if (since > 0) look[2] += 0.035 * Math.sin(since * 60) * Math.exp(-since * 13);
    return { eye: look.map((c, i) => c - f[i] * d), f, r, u, lens: [host.height / host.width / HUM_TAN, 1 / HUM_TAN], far: d };
  };
  type Cam = ReturnType<typeof camera>;
  const seen = (c: Cam, p: number[]) => { const d = [p[0] - c.eye[0], p[1] - c.eye[1], p[2] - c.eye[2]], w = Math.max(0.05, humDot(c.f, d)); return [(humDot(c.r, d) / w) * c.lens[0], (humDot(c.u, d) / w) * c.lens[1], w]; };
  const spot = (x: number, y: number, t: number): [number, number] => {
    const c = camera(t), a = (x * 2 - 1) / c.lens[0], b = (1 - y * 2) / c.lens[1], d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b), k = -c.eye[2] / d[2];
    return [clamp(c.eye[0] + d[0] * k, -plate.hx, plate.hx), clamp(c.eye[1] + d[1] * k, -plate.hy, plate.hy)];
  };

  function lay() {
    const o = host.opts;
    plate = humPlate(host.width, host.height, o);
    plates++;
    /* as near as the whole plate allows once the word stands */
    let lo = 1.5, hi = 14;
    for (let i = 0; i < 22; i++) {
      const mid = (lo + hi) / 2, c = camera(host.score.hold, mid);
      const inside = [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([x, y]) => { const q = seen(c, [x * plate.hx * (plate.round ? 0.98 : 1), y * plate.hy * (plate.round ? 0.98 : 1), 0]); return Math.abs(q[0]) < (plate.round ? 0.97 : 0.95) && Math.abs(q[1]) < (plate.round ? 0.97 : 0.95); });
      if (inside) hi = mid; else lo = mid;
    }
    fit = hi;
    const n = plate.count, rows = Math.ceil(n / 256);
    sorted = new Float32Array(256 * rows * HUM_N); keys = new Uint16Array(n); sent = null;
    sand.width = 512; sand.height = rows;
    gl.bindTexture(gl.TEXTURE_2D, sand.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 512, rows, 0, gl.RGBA, gl.FLOAT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  }

  function wake() {
    const o = host.opts, s = host.score, key = JSON.stringify([plates, o.power, o.tidy, o.seed, s.hold, s.end, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    warp = new Float32Array(Math.ceil((s.end - s.hold) / WARP) + 2);
    warp[0] = s.hold;
    for (let i = 1; i < warp.length; i++) warp[i] = warp[i - 1] + WARP * at(s, 'slow', s.hold + (i - 0.5) * WARP);
    const blow = s.tracks.strike.keys.reduce((a, b) => (a.v > 0.5 ? a : b)).t, struck = own(blow);
    const world = humWorld({
      plate, power: o.power, tidy: o.tidy, seed: o.seed,
      cue: (t) => { const q = leaving ? t : Math.min(t, s.hold), note = at(s, 'mode', q); return { mode: Math.round(note), rattle: Math.min(1, Math.abs(note - Math.round(note)) * 6), drive: at(s, 'drive', q), struck: leaving && t >= struck - HUM_DT * 0.6 }; },
      last: humLast(s),
      pick: (x, y, t) => spot(x, y, leaving ? t : Math.min(t, s.hold)),
    });
    sim = new HumReel(world, host.input);
    sent = null;
    prepare();
  }

  /** While nothing else needs the page, the sand's film is worked out ahead, a few milliseconds at a time. */
  function prepare() {
    clearTimeout(ahead);
    const slice = () => { if (sim?.ahead(6, own(leaving ? host.score.end : host.score.hold))) ahead = window.setTimeout(slice, 24); };
    ahead = window.setTimeout(slice, 60);
  }

  /** The sand, furthest first, so that nearer grains cover it. */
  function send(st: HumState, cam: Cam, step: number) {
    const turn = Math.round(Math.atan2(cam.f[0], cam.f[1]) * 40) / 40, stamp = step * 1000 + turn;
    if (sent === st.g && sentAt === stamp) return;
    sent = st.g; sentAt = stamp;
    const { g: from } = st, n = plate.count, fx = Math.sin(turn), fy = Math.cos(turn), reach = Math.abs(fx) * plate.hx + Math.abs(fy) * plate.hy, per = 1023 / (2 * reach);
    slots.fill(0);
    for (let i = 0, q = 0; i < n; i++, q += HUM_N) {
      const k = 1 + (((reach - from[q + 2] * fx - from[q + 3] * fy) * per) | 0) * 4 + Math.min(3, from[q + 7]);
      keys[i] = k - 1; slots[k]++;
    }
    for (let i = 1; i < 4097; i++) slots[i] += slots[i - 1];
    for (let i = 0, q = 0; i < n; i++, q += HUM_N) {
      const to = slots[keys[i]]++ * HUM_N;
      for (let e = 0; e < HUM_N; e++) sorted[to + e] = from[q + e];
    }
    gl.bindTexture(gl.TEXTURE_2D, sand.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, sand.width, sand.height, gl.RGBA, gl.FLOAT, sorted);
  }

  /** The bow, leaning along the right-hand rim. */
  function drawBow(st: HumState, clock: number, t: number, cam: Cam, opens: Cam, shuts: Cam, focus: number, iris: number, side: number) {
    const s = host.score, W = g.canvas.width, H = g.canvas.height;
    /* a finger on the plate keeps the bow going to and fro; when it lets go the last note is played once more */
    const last = humLast(s), again = st.again >= 0 && st.again < last[1] + 0.6 ? last[0] + st.again : t, held = st.hand;
    const drive = mix(Math.max(at(s, 'drive', again), at(s, 'drive', again + 0.07)), 1, held), slide = mix(at(s, 'bow', again), 0.7 * Math.sin(clock * 5), held);
    /* far enough to be out of the picture, whatever its shape */
    const gone = Math.max(1.1, (fit * HUM_TAN * host.width) / host.height - plate.hx + 0.5);
    const off = (q: number) => 0.012 + 0.03 * (1 - clamp(drive * 6)) + gone * at(s, 'lift', again + q - t) * (1 - held), lift = off(t);
    const D = [-0.2, 0.62, 0.757], len = 2.6, at0 = [(plate.round ? 0.94 : plate.hx) + lift, plate.round ? -0.34 : -0.42 * plate.hy, 0], lead = slide * 0.9;
    const side0 = off(Math.max(0, t - 0.25 / 24)) - lift, side1 = off(Math.min(s.end, t + 0.25 / 24)) - lift;
    const px = (p: number[], r: number) => {
      const q = seen(cam, p), a = seen(opens, [p[0] + side0, p[1], p[2]]), b = seen(shuts, [p[0] + side1, p[1], p[2]]);
      const blur = (iris * Math.abs(q[2] - focus) / q[2]) * H + Math.abs(a[0] - b[0]) * W * 0.2;
      return [(q[0] * 0.5 + 0.5) * W, (q[1] * 0.5 + 0.5) * H, Math.max(0.6, (r * cam.lens[1] * 0.5 * H) / q[2]), 1 + blur * 2];
    };
    const along = (k: number, out: number) => [0, 1, 2].map((i) => at0[i] + D[i] * (k + lead) + (i === 0 ? out : 0));
    const stick: number[] = [];
    for (let i = 0; i < 9; i++) { const k = i === 8 ? 0.492 : (i / 8 - 0.5) * (i === 7 ? 1.25 : 1); stick.push(...px(along(k * len, i === 8 ? 0.012 : 0.042 + 0.03 * (k * 2) * (k * 2)), i === 8 ? 0.018 : 0.021 - 0.007 * (k + 0.5))); }
    const hair = [...px(along(-0.47 * len, 0), 0.009), ...px(along(0.485 * len, 0), 0.007)], frog = [...px(along(-0.47 * len, 0.05), 0.04), ...px(along(-0.41 * len, 0.05), 0.04)];
    wood.use({ view: [W, H], stick: new Float32Array(stick), hair: new Float32Array(hair), frog: new Float32Array(frog), paint: linear(host.opts.bow).slice(0, 3), lampSide: side, half_: [plate.hx, plate.hy], round_: plate.round ? 1 : 0, eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens: cam.lens, cut: [clamp((-lead / len + 0.5) * 8, 0, 8), clamp((-lead / len + 0.47) / 0.955)] });
    /* a bow is long and thin: draw it slice by slice, not with everything beside it */
    const all = [...stick, ...hair, ...frog], bones: number[][] = [];
    for (const [from, n] of [[0, 8], [9, 1], [11, 1]]) for (let i = from; i < from + n; i++) bones.push([...all.slice(i * 4, i * 4 + 4), ...all.slice(i * 4 + 4, i * 4 + 8)]);
    gl.enable(gl.SCISSOR_TEST);
    const slices = 10;
    for (let n = 0; n < slices; n++) {
      const y0 = Math.floor((n * H) / slices), y1 = Math.floor(((n + 1) * H) / slices);
      let x0 = W, x1 = 0;
      for (const [ax, ay, ar, as, bx, by, br, bs] of bones) {
        const fat = Math.max(ar + as, br + bs) + 1, k0 = ay === by ? 0 : clamp((y0 - fat - ay) / (by - ay)), k1 = ay === by ? 1 : clamp((y1 + fat - ay) / (by - ay));
        if (Math.max(ay, by) + fat < y0 || Math.min(ay, by) - fat > y1) continue;
        const u = mix(ax, bx, k0), v = mix(ax, bx, k1);
        x0 = Math.min(x0, u - fat, v - fat); x1 = Math.max(x1, u + fat, v + fat);
      }
      x0 = Math.max(0, Math.floor(x0)); x1 = Math.min(W, Math.ceil(x1));
      if (x1 <= x0) continue;
      gl.scissor(x0, y0, x1 - x0, y1 - y0);
      g.draw();
    }
    gl.disable(gl.SCISSOR_TEST);
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!plate || ['*', 'size', 'font', 'text', 'seed', 'shape', 'high', 'grains', 'coarse'].some((k) => changed.has(k))) lay();
      return 1;
    },
    onInput(t) { sim?.forget(t); clearTimeout(ahead); },
    draw({ t, clock, quality }) {
      const { opts: o, score: s } = host;
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; simKey = ''; }
      wake();
      const time = own(clock), step = Math.max(0, Math.floor(time / HUM_DT + 1e-6)), state = sim!.at(time);
      const W = g.canvas.width, H = g.canvas.height, cam = camera(t), open = 0.5 / 24;
      const opens = camera(Math.max(0, t - open / 5)), shuts = camera(Math.min(s.end, t + open / 5)); // the camera's own blur is kept short
      send(state, cam, step);

      const layer = plate.grain * 0.8, half_ = [plate.hx, plate.hy];
      /* the lamp goes round while the figures change, and comes to stand where every stroke has a bright side and a dark one */
      const said = humLast(s)[0], lamp = 40 * smooth(0, said, t) - 52 * smooth(said, said + 1.5, t) - 6 * smooth(said + 1, s.hold + 0.3, t) + 18 * smooth(s.hold, s.end, t);
      const turn = ((135 + o.light - lamp) * Math.PI) / 180, tilt = HUM_LAMP;
      const toLight = [Math.cos(turn) * Math.cos(tilt), Math.sin(turn) * Math.cos(tilt), Math.sin(tilt)];
      const flight = { sand, grav: HUM_G, layer, now: time };
      const fine = quality > 0.8 ? 1 : 0.7, mw = Math.round((plate.cx * fine) / 4) * 4, mh = Math.round((plate.cy * fine) / 4) * 4;
      g.resize(map, mw, mh); g.resize(lit, mw, mh);
      gl.disable(gl.DEPTH_TEST);
      g.blend('add');
      g.begin(map);
      const slant = [toLight[0] / toLight[2], toLight[1] / toLight[2]];
      gl.bindVertexArray(null);
      const cloud = state.struck && time < state.calm;
      for (const above of cloud ? [0, 1] : [0]) { plan.use({ ...flight, half_, slant, above }); gl.drawArrays(gl.POINTS, 0, plate.count); }
      if (cloud) {
        gl.bindTexture(gl.TEXTURE_2D, map.tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
        gl.generateMipmap(gl.TEXTURE_2D);
      }
      g.blend('off');
      /* how many pixels a grain is wide decides whether light falls on grains or on the heap */
      const dense = (mw * mh) / (plate.cx * plate.cy), near_ = 0.2 + 0.8 * smooth(0.6, 3.0, (plate.grain * 0.56 * cam.lens[1] * 0.5 * H) / cam.far);
      g.resize(heap, mw >> 1, mh >> 1);
      g.begin(heap, null);
      heaped.use({ map, cell: [1 / plate.cx, 1 / plate.cy], dense });
      g.draw();
      g.begin(lit, null);
      dusk.use({ map, heap, dense, near_, texel: [1 / mw, 1 / mh], span: [2 * plate.hx, 2 * plate.hy], toLight, layer, cloud: cloud ? 1 : 0 });
      g.draw();

      const low = clamp((74 - at(s, 'pitch', t)) / 58), iris = 0.0025 + 0.022 * low * low, focus = cam.far * (1 - 0.05 * low);
      const view = [W, H], lens = { eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens: cam.lens, view, focus, iris };
      const [gr, gg, gb, ga] = linear(o.ground);
      let rush = 0;
      for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [c[0] * plate.hx, c[1] * plate.hy, 0], a = seen(opens, p), b = seen(shuts, p); rush = Math.max(rush, Math.hypot((a[0] - b[0]) * W, (a[1] - b[1]) * H) * 0.3); }
      g.begin(null);
      slab.use({
        ...lens, half_, corner_: plate.corner, round_: plate.round ? 1 : 0, thick: 0.05, bare: ga < 0.5 ? 1 : 0, rush, lit, heap, map, dense, near_1: near_, cloud: cloud ? 1 : 0, paint: linear(o.sand).slice(0, 3), steel: [0.276, 0.28, 0.287], coat: linear(o.plate).slice(0, 3), ground: [gr, gg, gb], toLight,
        lampA: [-1.1, 1.9, 1.5, 1.1],
      });
      g.draw();
      gl.bindTexture(gl.TEXTURE_2D, map.tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      g.blend('over');
      const pace = leaving && t > s.hold ? at(s, 'slow', t) : 1;
      dots.use({ ...lens, ...flight, eye: opens.eye, camR: opens.r, camU: opens.u, camF: opens.f, eye2: shuts.eye, camR2: shuts.r, camU2: shuts.u, camF2: shuts.f, half_, open: open * pace * (state.struck ? 0.8 : 1), // a falling grain is fast enough as it is
        size: plate.grain * 0.56, lit, heap, toLight, near_, ring: at(s, 'ring', t), paint: linear(o.sand).slice(0, 3), key: 1.5, sunward: [humDot(toLight, cam.r), humDot(toLight, cam.u)] });
      gl.bindVertexArray(null);
      gl.drawArrays(gl.POINTS, 0, plate.count);
      drawBow(state, clock, t, cam, opens, shuts, focus, iris, -1);
      if (state.hand > 0) {
        const at0 = [state.hx, state.hy, 0.05], q = seen(cam, at0), r = (0.05 * cam.lens[1] * 0.5 * H) / q[2];
        const foot = seen(cam, [state.hx, state.hy, 0]), blur = iris * Math.abs(q[2] - focus) / q[2] * H;
        tip.use({ view, ball: [(q[0] * 0.5 + 0.5) * W, (q[1] * 0.5 + 0.5) * H, r, 1 + blur * 2], foot: [(foot[0] * 0.5 + 0.5) * W, (foot[1] * 0.5 + 0.5) * H], flat_: Math.max(0.2, -cam.f[2]), press: state.hand, paint: linear(o.bow).slice(0, 3), sunward: [humDot(toLight, cam.r), humDot(toLight, cam.u), -humDot(toLight, cam.f)] });
        const wide = Math.ceil(r * 2 + blur * 2 + 3);
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(Math.floor((q[0] * 0.5 + 0.5) * W) - wide, Math.floor((q[1] * 0.5 + 0.5) * H) - wide, wide * 2, wide * 2);
        g.draw();
        gl.disable(gl.SCISSOR_TEST);
      }
      g.blend('off');
    },
    dispose() {
      clearTimeout(ahead);
      sim = null;
      gl.deleteTexture(sand.tex);
      g.dispose();
    },
  };
}

const hum = define({
  id: 'hum',
  params: humParams,
  score: humScore,
  mount: humMount,
  poster: 0.86,
  ratio: 0.9,
  interactive: 'press',
  settle: 2.6,
  say: (o) => o.text.replace(/\s+/g, ' ').trim(),
});

export type { Piece, ScoreEdit, Key, Ease };
export { hum };
