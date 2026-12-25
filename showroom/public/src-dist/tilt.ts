/**
 * 鋼珠  Tilt
 * 一整盤鋼珠滾過銑出來的字，一排一排填滿，最後一格等紅色那顆。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { tilt } from './tilt';
 *   const piece = tilt('#stage', { text: 'FULL' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 tilt.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={tilt} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 2:1。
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
 * 軌道　along 順向傾斜、across 側向傾斜、last 紅珠走位、knock 敲擊、rate 時間快慢、gather 滾回原位、camera 鏡頭、lamp 燈位
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 二到五個粗體字最清楚。筆畫越細，鋼珠會自動變小；細到放不下一顆的地方，刻槽會撐開到剛好一顆寬。
 * · 鋼珠是逐格算出來的滾動和碰撞，換「隨機種子」就是另一次傾倒。還空著的格子會有鋼珠被帶過去補滿；紅色那顆大一號，走固定路線，掉進筆畫中間鑽好的洞。
 * · 底板設成透明時只留下影子和鋼珠，可以疊在別的畫面上。
 * · 一塊板最多放一千九百顆，字越多鋼珠越小；第一次跳到後段要先補算，會頓一下，之後就有存檔。
 *
 * 選項
 *   text         'FULL'                文字，最多 40 字          文字：可換行；留空就只銑一個圓
 *   font         字重與字體名稱                                  字體
 *                '900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   size         1                     0.7–2.5 ×                 鋼珠大小：筆畫裡會排進整數排：1 是四排，2 是兩排
 *   spare        0.45                  0.05–0.9                  多出來的鋼珠：裝滿字之後，還有多少會滾出板外
 *   steel        '#d6d7d8'             顏色                      鋼珠顏色
 *   last         '#f0240a'             顏色                      最後一顆的顏色
 *   ground       '#f4f4f2'             顏色或 'transparent'      底板
 *   depth        0.9                   0.6–1.3 珠                刻槽深度：越淺，鋼珠露出越多，也越容易被搖出來
 *   weight       1                     0.5–1.6 ×                 重力
 *   bounce       0.4                   0–0.8                     回彈：0 像鉛，0.8 會跳很久
 *   strike       7                     2–20                      退場敲擊：從底下敲那一下，鋼珠跳多高
 *   polish       0.95                  0–1                       拋光：1 是鏡面，0 是噴砂
 *   light        -35                   -90–90 °                  燈的方向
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

/* ========================================================================= pieces/tilt/shaders */

/* Everything is worked out on the plate: x to the right, y up the plate, z off it; one unit is the radius of a ball. */

/** What a ball takes from the plate under it: some of the sky, and some of the lamp. The map is multiplied together. */
const tiltShadeVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 ball;     // place, and how far below the top of the plate the ground lies here
layout(location = 2) in vec4 go;       // the way it goes while the shutter is open
uniform vec4 field;                    // middle and half size of the map
uniform vec3 toLight;
out vec2 p;
out vec4 made;                         // where the shadow falls, height, softness
out vec2 run;
void main() {
  float h = max(ball.z + ball.w, 0.4);
  vec2 off = -toLight.xy / toLight.z * h;
  float soft = min(0.34 + 0.30 * h, 4.5), reach = ball.z + ball.w > 4.0 ? 0.0 : 4.2;
  float r = max(1.0 + soft * 1.3, reach * 0.5 + length(off) * 0.5 + 1.0) + length(go.xy) * 0.5;
  run = go.xy;
  vec2 mid = reach > 0.0 ? off * 0.5 : off;
  p = mid + corner * r;
  made = vec4(off, h, soft);
  gl_Position = vec4((ball.xy + p - field.xy) / field.zw, 0.0, ball.z + ball.w < -0.5 ? -1.0 : 1.0);
}`;
const tiltShadeFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 p;
in vec4 made;
in vec2 run;
out vec4 o;
/** Distance from a ball that is drawn out along its way. */
float drawn(vec2 q, float r2) { q -= run * clamp(dot(q, run) / max(r2, 1e-5), -0.5, 0.5); return dot(q, q); }
void main() {
  float r2 = dot(run, run), thin = 1.7 / (1.7 + sqrt(r2));
  float h = made.z, l2 = drawn(p, r2) + h * h;
  float sky = min(h / (l2 * sqrt(l2)), 0.93) * smoothstep(17.6, 9.0, l2) * thin;
  float d = sqrt(drawn(p - made.xy, r2)), w = made.w;
  float lamp = smoothstep(1.0 + w, 1.0 - w, d) / (1.0 + 0.9 * max(w - 0.6, 0.0) * max(w - 0.6, 0.0)) * smoothstep(1.0 + w * 1.3, 1.0 + w * 0.7, d);
  o = vec4(1.0 - sky, 1.0 - 0.9 * lamp * thin, 1.0, 1.0);
}`;

const tiltStudio = `
uniform mat3 toWorld;                  // the lamps hang still while the plate tilts
uniform vec4 keyBox, strip, front;     // middle and half size of each lamp, seen from the plate on a ceiling one unit up
uniform vec3 power;
uniform float reachUp;                 // how far a step along the plate moves the lamps
float side(float x, float h, float w) { return clamp((x + h) / w + 0.5, 0.0, 1.0) - clamp((x - h) / w + 0.5, 0.0, 1.0); }
float pane(vec2 p, vec4 r, float w) { p -= r.xy; return side(p.x, r.z, w) * side(p.y, r.w, w); }
/** The dark room above, with its lamps. */
float ceiling(vec3 P, vec3 R, float blur) {
  vec3 D = toWorld * R;
  float up = max(D.z, 0.015);
  vec2 at = D.xy / up - P.xy * reachUp;
  float w = blur / (up * up) + 0.02, on = smoothstep(0.0, 0.08, D.z);
  /* a white wall on the side of the lamp, black cloth on the other: polished steel lives on the line between them */
  float turn = dot(D.xy, normalize(keyBox.xy)), c = 0.015 + mix(0.02, 0.76 - 0.34 * D.z, smoothstep(-0.03 - blur, 0.07 + blur, turn)) * smoothstep(0.0, 0.22, D.z);
  float key = pane(at, keyBox, w);
  c = mix(c, power.x * (0.72 + 0.28 * smoothstep(-1.0, 1.0, (at.y - keyBox.y) / keyBox.w)), key * on);
  c = mix(c, power.y, pane(at, strip, w) * on);
  c = mix(c, power.z, pane(at, front, w * 1.6) * on);
  return c;
}
`;

const tiltPlateFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D relief, shade;
uniform vec3 eye, camR, camU, camF, toLight, ground, floorColor;
uniform vec2 lens;
uniform vec4 field, map;               // extent of the shade map and of the relief: middle, half size
uniform vec4 slab;                     // right edge, near edge, thickness, how far the floor lies below
uniform float deepest, px, bare, flat_;
uniform vec4 rouge;                    // the red ball
uniform vec2 seat;                     // where it belongs: drilled deeper than the rest
uniform vec3 paint;
out vec4 o;
${glslKit}
float depthAt(vec2 p) { return textureLod(relief, (p - map.xy) / (map.zw * 2.0) * vec2(1.0, -1.0) + 0.5, 0.0).x; }
float inside_(float a, float d) { return 1.0 - 0.45 * a * smoothstep(0.0, 0.8, d); }
vec2 lossAt(vec2 p) {
  vec2 k = (p - field.xy) / field.zw;
  return mix(textureLod(shade, k * 0.5 + 0.5, 0.0).xy, vec2(1.0), smoothstep(0.97, 1.0, max(-k.x, k.y)));
}
void main() {
  vec2 s = uv * 2.0 - 1.0;
  vec3 D = normalize(camF + camR * (s.x / lens.x) + camU * (s.y / lens.y));
  vec2 lean = D.xy / -D.z, p = eye.xy + lean * eye.z;
  float edge = min(slab.x - p.x, p.y - slab.y), on = clamp(edge / (px * 1.1) + 0.5, 0.0, 1.0);
  vec3 col = vec3(0.0);
  float alpha = 1.0;
  if (on < 1.0) {
    /* past the edge: the near side of the plate, and the floor a hand's breadth below it */
    vec2 f = p + lean * slab.w;
    vec2 q = f + toLight.xy / toLight.z * slab.w * 0.8;
    float under = smoothstep(-15.0, 13.0, min(slab.x - q.x, q.y - slab.y)), close_ = smoothstep(-22.0, 6.0, min(slab.x - f.x, f.y - slab.y));
    vec3 low = floorColor * (1.0 - 0.30 * under) * (1.0 - 0.34 * close_);
    alpha = 1.0;
    if (bare > 0.5) { alpha = 1.0 - (1.0 - 0.30 * under) * (1.0 - 0.34 * close_); low = vec3(0.0); }
    float t = (slab.y - eye.y) / (abs(D.y) < 1e-3 ? 1e-3 : D.y), z = eye.z + D.z * t, x = eye.x + D.x * t;
    float face = clamp((z + slab.z) / px + 0.5, 0.0, 1.0) * clamp((slab.x - x) / px + 0.5, 0.0, 1.0) * step(z, 0.2);
    vec3 cut = ground * (0.40 + 0.20 * smoothstep(-slab.z, 0.0, z));
    col = mix(low, cut, face);
    alpha = mix(alpha, 1.0, face);
  }
  if (on > 0.0) {
    float d0 = depthAt(p), d = d0, z = 0.0, wall = 0.0;
    vec3 N = vec3(0.0, 0.0, 1.0);
    vec2 q = p, g = vec2(0.0);
    float inside = clamp(d0 / (px * 1.3) + 0.5, 0.0, 1.0), fillet = min(deepest, 0.95), e = 0.12 + px * 0.5;
    if (d0 > -0.6) g = vec2(depthAt(p + vec2(e, 0.0)) - depthAt(p - vec2(e, 0.0)), depthAt(p + vec2(0.0, e)) - depthAt(p - vec2(0.0, e))) / (2.0 * e);
    /* the broken edge around the pocket */
    float edge_ = smoothstep(0.17 + px, 0.0, abs(d0 + 0.06)) * min(1.0, 0.24 / px) * dot(g, toLight.xy) * 0.30;
    if (inside > 0.0) {
      /* down into it: the walls are a quarter round, as the cutter leaves them */
      for (int i = 0; i < 4; i++) {
        float k = clamp(1.0 - max(d, 0.0) / fillet, 0.0, 1.0);
        z = mix(z, -(deepest - fillet) * smoothstep(0.0, 0.12, d) - fillet * sqrt(max(1.0 - k * k, 0.0)), i == 0 ? 1.0 : 0.7);
        q = p - lean * z;
        d = depthAt(q);
      }
      g = vec2(depthAt(q + vec2(e, 0.0)) - depthAt(q - vec2(e, 0.0)), depthAt(q + vec2(0.0, e)) - depthAt(q - vec2(0.0, e))) / (2.0 * e);
      float k = clamp(1.0 - max(d, 0.0) / fillet, 0.0, 0.94);
      wall = k / sqrt(1.0 - k * k);
      /* the way of the cutter, row beside row */
      float turn = sin(d * 6.2832 / 1.1) * 0.10 * smoothstep(0.3, 1.0, d) * clamp(0.5 / max(px, 0.05) - 1.0, 0.0, 1.0);
      N = normalize(vec3(g * (wall + turn), 1.0));
    }
    vec2 loss = lossAt(q);
    float even = 0.62 * loss.y + 0.38 * loss.x, lit = even;
    if (inside > 0.0) {
      /* the lip of the pocket throws a shadow of its own */
      float h = -z, nl = max(dot(N, toLight), 0.0) / toLight.z;
      float lip = smoothstep(-0.45, 0.35, depthAt(q + toLight.xy / toLight.z * h * 0.85) - 0.02);
      lip = mix(1.0, lip, smoothstep(0.02, 0.3, h));
      float room = 1.0 - 0.42 * (1.0 - smoothstep(0.0, 2.6, d)) * smoothstep(0.0, 0.6, h) - 0.06 * smoothstep(0.0, 0.6, h);
      lit = mix(even, 0.62 * nl * lip * loss.y + 0.38 * (0.5 + 0.5 * N.z) * room * loss.x, inside);
    }
    if (inside > 0.0) {
      float r = length(q - seat), rim_ = r - 0.98;
      lit = mix(lit * (1.0 + 0.5 * smoothstep(0.16 + px, 0.0, abs(rim_ - 0.05)) * dot(normalize(q - seat + 1e-4), toLight.xy)), 0.035 + 0.05 * smoothstep(0.2, 1.0, r), inside * clamp(0.5 - rim_ / (px * 1.2), 0.0, 1.0));
    }
    lit = lit * (1.0 + edge_) * mix(1.0, loss.x, mix(0.35, 0.95, inside));                  // hardly any light gets down between them
    /* light falls off away from the lamp */
    lit *= flat_ * (1.0 - 0.10 * smoothstep(0.1, 1.5, length((p - field.zw * vec2(-0.45, 0.55)) / field.zw * vec2(0.8, 0.7))));
    float rim = min(slab.x - p.x, p.y - slab.y);
    lit *= 1.0 + 0.06 * smoothstep(0.5 + px, 0.5 - px, rim) * step(slab.x - p.x, p.y - slab.y) - 0.16 * smoothstep(0.5 + px, 0.5 - px, rim) * step(p.y - slab.y, slab.x - p.x);
    vec3 c = ground * lit;
    /* a dark plate is seen by its sheen */
    float pale = max(ground.r, max(ground.g, ground.b)), sheen = pow(max(dot(N, normalize(toLight - D)), 0.0), 40.0);
    c += (0.028 * sheen * loss.y + 0.35 * max(edge_, 0.0)) * smoothstep(0.35, 0.02, pale) * inside_(inside, d0);
    /* the red one colours what lies next to it */
    vec3 r = vec3(q, z) - rouge.xyz;
    float near_ = rouge.w / (1.0 + dot(r, r) * 0.9);
    c *= mix(vec3(1.0), 0.35 + 0.65 * paint / max(paint.r, 0.01), 0.8 * near_);
    float a = 1.0;
    if (bare > 0.5) { a = clamp(1.0 - lit, 0.0, 1.0); c = vec3(0.0); }
    col = mix(col, c, on);
    alpha = mix(alpha, a, on);
  }
  o = vec4((toSrgb(col / max(alpha, 1e-3)) + dither(gl_FragCoord.xy)) * alpha, alpha);
}`;

/** A ball, as a disc that faces the camera, long enough for the way it goes while the shutter is open. */
const tiltBallVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 ball;     // place; radius of the red one, 0 for the others
layout(location = 2) in vec4 go;       // the way it goes while the shutter is open
layout(location = 3) in vec4 turned;
layout(location = 4) in vec4 n0;
layout(location = 5) in vec4 n1;
layout(location = 6) in vec4 n2;
layout(location = 7) in vec4 n3;
layout(location = 8) in vec4 n4;
uniform vec3 eye, camR, camU, camF;
uniform vec2 lens;
uniform float px;
out vec4 spot;                         // place on the disc; how far it moves across the picture
out vec4 at;
out vec4 body;
out vec4 a0; out vec4 a1; out vec4 a2; out vec4 a3; out vec4 a4;
void main() {
  vec3 W = normalize(eye - ball.xyz), X = normalize(cross(camU, W)), Y = cross(W, X);
  float size = max(ball.w, 1.0);
  vec2 m = vec2(dot(go.xyz, X), dot(go.xyz, Y)) / size;
  float l = length(m), pad = 1.0 + px * 1.5;
  vec2 u = l > 1e-4 ? m / l : vec2(1.0, 0.0), v = vec2(-u.y, u.x);
  vec2 e = u * corner.x * (pad + l * 0.5) + v * corner.y * pad;
  spot = vec4(e, m);
  at = ball; body = turned;
  a0 = n0; a1 = n1; a2 = n2; a3 = n3; a4 = n4;
  vec3 A = ball.xyz + (X * e.x + Y * e.y) * size - eye;
  float w = dot(A, camF);
  gl_Position = vec4(dot(A, camR) * lens.x, dot(A, camU) * lens.y, 0.0, w);
}`;
const tiltBallFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec4 spot, at, body, a0, a1, a2, a3, a4;
uniform sampler2D shade;
uniform vec3 eye, camU, toLight, ground, paint, metal;
uniform vec4 field, slab, rouge;
uniform float px, polish, flat_, many;
out vec4 o;
${glslKit}
${tiltStudio}
vec3 plateSeen(vec3 P, vec3 R, float blur) {
  /* the white plate below, as far as it goes */
  float t = (P.z + 0.2) / max(-R.z, 0.02);
  vec2 q = P.xy + R.xy * min(t, 60.0);
  vec2 loss = textureLod(shade, (q - field.xy) / (field.zw * 2.0) + 0.5, 0.0).xy;
  float in_ = smoothstep(-0.6, 0.6, min(slab.x - q.x, q.y - slab.y)) * smoothstep(55.0, 8.0, t);
  return ground * flat_ * mix(0.05, 0.97 * loss.x * (0.45 + 0.55 * loss.y), in_);
}
/** What a neighbour shows, one bounce further on. */
vec3 again(vec3 P, vec3 R, float blur, float red) {
  float h = smoothstep(-0.12, 0.10, R.z);
  float c = ceiling(P, R, blur + 0.05) * h + (1.0 - h) * 0.30 * smoothstep(0.0, -0.9, R.z);
  return red > 0.5 ? paint * (0.35 + 0.75 * max(dot(normalize(P), toLight), 0.0)) + 0.05 * c : metal * c * 0.92;
}
void near_(vec3 n, vec3 N, vec3 R, float blur, inout float cover, inout float t, inout vec3 who) {
  vec3 a = n - N;
  float b = dot(a, R), m = dot(a, a) - b * b;
  if (b <= 0.0 || m >= 1.0) return;
  float s = b - sqrt(1.0 - m);
  if (s < t) { t = s; who = n; cover = 1.0 - smoothstep(1.0 - 2.6 * blur - 0.02, 1.0, m); }
}
vec3 look(vec2 e, vec3 W, vec3 X, vec3 Y, float rush) {
  float z = sqrt(max(1.0 - dot(e, e), 0.0));
  /* the room is seen from a little lower than the balls are, so that the plate takes the lower half */
  vec3 N = X * e.x + Y * e.y + W * z, V = W * 0.906 - Y * 0.423, R = 2.0 * dot(N, V) * N - V, P = at.xyz + N;
  float blur = min((1.8 * px + rush) / max(z, 0.22), 0.8);
  /* marks turn with the ball: a fine band where the halves were ground together, and handling */
  vec4 q = body;
  vec3 B = N + 2.0 * cross(-q.xyz, cross(-q.xyz, N) + q.w * N);
  float seam = smoothstep(0.045 + px + rush, 0.02, abs(B.z)) * min(1.0, 0.05 / (px + rush)), worn = 0.5 + 0.5 * sin(B.x * 7.0 + 2.0 * sin(B.y * 5.0)) * sin(B.z * 6.0 + B.y * 3.0);
  float rough = (1.0 - polish) * 0.75 + 0.03 * worn;
  blur += rough;
  float down = smoothstep(blur * 0.5 + 0.03, -blur * 0.5 - 0.03, R.z + 0.03);
  vec3 seen = mix(vec3(ceiling(P, R, blur)), plateSeen(P, vec3(R.xy, min(R.z, -0.02)), blur), down);
  float cover = 0.0, t = 1e3;
  vec3 who = vec3(0.0);
  near_(a0.xyz, N, R, blur, cover, t, who);
  near_(vec3(a0.w, a1.xy), N, R, blur, cover, t, who);
  near_(vec3(a1.zw, a2.x), N, R, blur, cover, t, who);
  near_(a2.yzw, N, R, blur, cover, t, who);
  near_(a3.xyz, N, R, blur, cover, t, who);
  near_(vec3(a3.w, a4.xy), N, R, blur, cover, t, who);
  if (cover > 0.0) {
    vec3 M = normalize(N + R * t - who), Q = reflect(R, M);
    vec3 far = at.xyz + who - rouge.xyz;
    seen = mix(seen, again(vec3(at.xyz + who + M) * vec3(1.0), Q, blur * 2.0, rouge.w * step(dot(far, far), 0.3)), cover);
  }
  float f = 1.0 - z, f5 = f * f * f * f * f;
  if (at.w > 0.5) {
    float nl = max(dot(N, toLight), 0.0), under = 0.5 + 0.5 * N.z;
    vec3 c = paint * (0.98 * nl + 0.24 * under) * (1.0 - 0.18 * seam);
    return c + mix(vec3(0.13), vec3(1.0), f5 * 0.5) * max(seen - 0.25, vec3(0.0));       // lacquer: only the lamps show in it
  }
  /* a dark ring where it curves away parts it from the next one */
  vec3 c = mix(metal, vec3(1.0), f5 * 0.6) * seen * (1.0 - 0.10 * worn * worn) * (1.0 - 0.72 * smoothstep(0.84 - px, 1.0, length(e)));
  return mix(c, c * 0.62 + 0.10, seam * 0.7);
}
void main() {
  vec3 W = normalize(eye - at.xyz), X = normalize(cross(camU, W)), Y = cross(W, X);
  vec2 e = spot.xy, m = spot.zw;
  float a = dot(m, m), b = dot(e, m), l = dot(e, e), cover = 0.0, t0 = 0.0, t1 = 0.0;
  if (a < px * px * 0.5) cover = clamp((1.0 - sqrt(l)) / px + 0.5, 0.0, 1.0);
  else {
    /* for how much of the open shutter does the disc cover this pixel? */
    for (int i = 0; i < 3; i++) {
      float r = 1.0 + (float(i) - 1.0) * px * 0.5, h = b * b - a * (l - r * r);
      if (h <= 0.0) continue;
      h = sqrt(h);
      float s0 = max((b - h) / a, -0.5), s1 = min((b + h) / a, 0.5);
      if (s1 > s0) { cover += (s1 - s0) / 3.0; t0 = s0; t1 = s1; }
    }
  }
  if (cover <= 0.002) discard;
  if (at.z < 0.9 && at.x > slab.x) {
    /* gone over the far edge: the plate hides it */
    vec3 A = at.xyz + X * e.x + Y * e.y;
    float x0 = A.x + (eye.x - A.x) * -A.z / (eye.z - A.z);
    if (A.z < 0.0) cover *= clamp((x0 - slab.x) / px + 0.5, 0.0, 1.0);
  }
  vec3 c = vec3(0.0);
  float n = a < 0.01 ? 1.0 : clamp(ceil(sqrt(a) * 1.7) + 1.0, 2.0, many);
  for (int i = 0; i < 7; i++) {
    if (float(i) >= n) break;
    vec2 q = e - m * mix(t0, t1, (float(i) + 0.5) / n);
    float r = length(q);
    if (r > 0.985) q *= 0.985 / r;
    c += min(look(q, W, X, Y, n > 1.0 ? sqrt(a) * (t1 - t0) / n * 0.85 : 0.0), vec3(n > 1.0 ? 2.6 : 1.0));   // a lamp drawn out stays brighter than white for a while
  }
  o = vec4((toSrgb(c / n) + dither(gl_FragCoord.xy)) * cover, cover);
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

/* =================================================================================== core/rand */

/** Deterministic randomness. Nothing in Overshoot calls Math.random: same seed, same film. */

/** Hash up to three numbers to 0..1. Stateless, so any frame can ask in any order. */
function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul((a * 1000) | 0, 0x9e3779b1) ^ Math.imul((b * 1000) | 0, 0x85ebca6b) ^ Math.imul((c * 1000) | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Smooth 1-D value noise in -1..1. Good for hand-held drift and paper wobble. */
function noise1(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return (hash(i, seed) * (1 - u) + hash(i + 1, seed) * u) * 2 - 1;
}

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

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

/* =========================================================================== pieces/tilt/plate */

/**
 * The plate: a word milled into it as a shallow pocket, the place of every ball in that pocket, the pile the balls
 * start from, and the way the last one takes. One unit is the radius of a ball; x to the right, y up the plate.
 */
interface TiltPlate {
  /** What the camera sees of the plate's plane, in units, and pixels per unit. */
  wide: number;
  tall: number;
  unit: number;
  /** Edges of the plate that are in the picture: right and near. The other two lie outside. */
  right: number;
  near: number;
  /** Which way the balls run. */
  way: [number, number];
  /** Depth into the pocket from its outline (positive inside), sampled on a grid. */
  depth: Float32Array;
  gw: number;
  gh: number;
  gx: number;
  gy: number;
  /** Grid points per unit. */
  fine: number;
  /** Where the balls belong in the word: x, y. The last ball gets the last one. */
  slots: Float32Array;
  count: number;
  /** The pile at the start: x, y for every ball there is, deepest last. */
  pile: Float32Array;
  total: number;
  /** The way of the last ball, as points one unit apart. It ends on the brink of the last place. */
  path: Float32Array;
  glyphs: number;
}
interface TiltSetting { size: number; turned: boolean; blocks: { block: TextBlock; x: number; y: number }[] }

/** Lines share one size and are as large as the box allows. On a tall stage a short word is stacked letter by letter; a long one is only turned when it would be tiny otherwise. */
function tiltSet(source: string, font: string, W: number, H: number): TiltSetting | null {
  const said = source.trim();
  if (!said) return null;
  const ways: { lines: string[]; turned: boolean }[] = [], tall = H > W * 1.15;
  const given = said.split('\n').map((l) => l.trim()).filter(Boolean);
  if (given.length > 1) ways.push({ lines: given, turned: false });
  else {
    const chars = graphemes(said), loose = chars.some(isCjk);
    const parts = loose ? chars.filter((c) => c.trim()) : said.split(/\s+/);
    for (let rows = 1; rows <= Math.min(7, parts.length); rows++) {
      const lines: string[] = [], total = parts.reduce((a, q) => a + graphemes(q).length, 0);
      let used = 0, line: string[] = [];
      parts.forEach((q, i) => {
        line.push(q);
        used += graphemes(q).length;
        const left = parts.length - 1 - i;
        if ((used >= (total * (lines.length + 1)) / rows - 0.5 || left === rows - lines.length - 1) && lines.length < rows - 1) { lines.push(line.join(loose ? '' : ' ')); line = []; }
      });
      if (line.length) lines.push(line.join(loose ? '' : ' '));
      ways.push({ lines, turned: false });
      if (!loose && tall && rows < 4) ways.push({ lines, turned: true });
    }
    if (!loose && tall && chars.length < 6 && parts.length === 1) ways.push({ lines: chars, turned: false });
  }
  const P = 100, ctx = measurer(font, P);
  let best: TiltSetting | null = null, score = 0;
  for (const way of ways) {
    const set = way.lines.map((l) => {
      const block = layoutText(l, { font, size: P, tracking: 0.018 });
      measurer(font, P);
      let l0 = 1e9, r0 = -1e9, up = 0, down = 0;
      for (const q of block.glyphs) {
        const m = ctx.measureText(q.ch);
        l0 = Math.min(l0, q.x - m.actualBoundingBoxLeft);
        r0 = Math.max(r0, q.x + m.actualBoundingBoxRight);
        up = Math.max(up, m.actualBoundingBoxAscent);
        down = Math.max(down, m.actualBoundingBoxDescent);
      }
      return { block, l: l0, r: r0, up, down };
    }).filter((q) => q.r > q.l);
    if (!set.length) continue;
    const w = Math.max(...set.map((q) => q.r - q.l)), gap = P * 0.16;
    const h = set.reduce((a, q) => a + q.up + q.down, 0) + gap * (set.length - 1);
    const [bw, bh] = way.turned ? [H, W] : [W, H];
    const k = Math.min(bw / w, bh / h);
    const long = way.lines.map((l) => l.length), uneven = way.lines.some((l) => isCjk(l[0])) && long.some((n) => n > long[0]);
    const worth = k * (way.turned ? 0.4 : 1) * (uneven ? 0.75 : 1);
    if (worth <= score * 1.02) continue;
    score = worth;
    let y = -h / 2;
    best = { size: P * k, turned: way.turned, blocks: set.map((q) => { const at = { block: q.block, x: -(q.l + q.r) / 2, y: y + q.up }; y += q.up + q.down + gap; return at; }) };
  }
  return best;
}

interface TiltWish { text: string; font: string; size: number; spare: number; seed: number; lift: number }
/** Radius of the red ball; the others have 1. */
const TILT_RED = 1.32;
/** Balls one plate can carry. */
const TILT_MOST = 1900;

function tiltPlate(W: number, H: number, o: TiltWish): TiltPlate {
  /* Everything in CSS pixels first, measured on the plate, which the camera sees a little from the front. */
  const tallPx = H / o.lift, upright = H > W * 1.15;
  const set = tiltSet(o.text, o.font, W * (upright ? 0.78 : 0.8), tallPx * (upright ? 0.76 : 0.7));
  const midX = upright ? W * 0.02 : W * 0.03, midY = tallPx * (upright ? 0.005 : 0.045);
  const paint = (k: number) => {
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.ceil(W * k));
    c.height = Math.max(2, Math.ceil(tallPx * k));
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.translate(c.width / 2 + midX * k, c.height / 2 - midY * k);
    if (set) {
      if (set.turned) ctx.rotate(Math.PI / 2);
      ctx.scale((k * set.size) / 100, (k * set.size) / 100);
      ctx.font = fontAt(o.font, 100);
      for (const b of set.blocks) for (const q of b.block.glyphs) ctx.fillText(q.ch, b.x + q.x, b.y);
    } else { ctx.beginPath(); ctx.arc(0, 0, Math.min(W, tallPx) * 0.12 * k, 0, 7); ctx.fill(); }   // no word: one round pocket
    const rgba = ctx.getImageData(0, 0, c.width, c.height).data, data = new Uint8ClampedArray(c.width * c.height);
    for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
    return { data, width: c.width, height: c.height };
  };

  /* How wide is a stroke? A whole number of rows has to fit into it. */
  const rough = Math.min(1, 560 / Math.max(W, tallPx)), probe = paint(rough), pd = distanceField(probe), ridge: number[] = [];
  let ink = 0;
  for (let y = 1; y < probe.height - 1; y++) for (let x = 1; x < probe.width - 1; x++) {
    const i = y * probe.width + x, d = -pd[i];
    if (d <= 0) continue;
    ink++;
    if (d < 0.7) continue;
    const ax = pd[i + 1] - pd[i - 1], ay = pd[i + probe.width] - pd[i - probe.width];
    if (ax * ax + ay * ay < 1.1) ridge.push(d);
  }
  ridge.sort((a, b) => a - b);
  const stem = ridge.length ? (2 * ridge[Math.floor(ridge.length * 0.5)]) / rough : 8;
  let rows = Math.max(1, Math.round(4 / o.size));
  const radius = (n: number) => stem / (2 + 1.75 * (n - 1)) / 1.015;
  while (rows > 1 && ink / rough / rough / (3.7 * radius(rows) ** 2) > TILT_MOST * 0.62) rows--;
  const unit = Math.max(radius(rows), Math.sqrt(ink / rough / rough / (3.7 * TILT_MOST * 0.62)));

  const wide = W / unit, tall = tallPx / unit, fine = Math.min(6, 1500 / Math.max(wide, tall)), art = paint(fine / unit), sd = distanceField(art);
  const gw = art.width, gh = art.height, depth = new Float32Array(gw * gh);
  for (let i = 0; i < sd.length; i++) depth[i] = -sd[i] / fine;
  /* Hairlines are opened up until one ball fits: whatever is ink and lies far from any place wide enough for one. */
  const thin: [number, number][] = [], hw = gw >> 1, hh = gh >> 1, wideEnough = new Uint8ClampedArray(hw * hh);
  for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) if (depth[y * 2 * gw + x * 2] >= 0.97) wideEnough[y * hw + x] = 255;
  const away = distanceField({ data: wideEnough, width: hw, height: hh });
  for (let y = 1; y < gh - 1; y++) for (let x = 1; x < gw - 1; x++) {
    const i = y * gw + x, d = depth[i];
    if (d <= 0 || d >= 0.97 || (away[Math.min(hh - 1, y >> 1) * hw + Math.min(hw - 1, x >> 1)] * 2) / fine < 2.5) continue;
    if ((d >= depth[i - 1] && d >= depth[i + 1]) || (d >= depth[i - gw] && d >= depth[i + gw])) thin.push([x, y]);
  }
  for (const [x, y] of thin) {
    const R = Math.ceil(fine * 1.6);
    for (let b = Math.max(0, y - R); b <= Math.min(gh - 1, y + R); b++) for (let a = Math.max(0, x - R); a <= Math.min(gw - 1, x + R); a++) {
      const d = 1.2 - Math.hypot(a - x, b - y) / fine;
      if (d > depth[b * gw + a]) depth[b * gw + a] = d;
    }
  }
  /* the outline came from pixels: iron out their steps */
  const line = new Float32Array(Math.max(gw, gh));
  for (let y = 1; y < gh - 1; y++) { for (let x = 1; x < gw - 1; x++) { const i = y * gw + x; line[x] = 0.25 * (depth[i - 1] + depth[i + 1]) + 0.5 * depth[i]; } for (let x = 1; x < gw - 1; x++) depth[y * gw + x] = line[x]; }
  for (let x = 1; x < gw - 1; x++) { for (let y = 1; y < gh - 1; y++) { const i = y * gw + x; line[y] = 0.25 * (depth[i - gw] + depth[i + gw]) + 0.5 * depth[i]; } for (let y = 1; y < gh - 1; y++) depth[y * gw + x] = line[y]; }
  const gx = -gw / 2, gy = gh / 2;                       // grid (0, 0) is up on the left
  const deep = (x: number, y: number) => {
    const a = Math.round(x * fine - gx - 0.5), b = Math.round(gy - y * fine - 0.5);
    return a < 0 || b < 0 || a >= gw || b >= gh ? -9 : depth[b * gw + a];
  };

  /* ---- a place for every ball: rows along the outline, then whatever fits in between, then everybody is pushed until nobody overlaps ---- */
  const xs: number[] = [], ys: number[] = [], span = 2.2, cols = Math.ceil(wide / span) + 4, rowsOf = Math.ceil(tall / span) + 4;
  const head = new Int32Array(cols * rowsOf).fill(-1), next: number[] = [];
  const key = (x: number, y: number) => clamp(Math.floor((y + tall / 2) / span) + 2, 1, rowsOf - 2) * cols + clamp(Math.floor((x + wide / 2) / span) + 2, 1, cols - 2);
  const around = [-cols - 1, -cols, -cols + 1, -1, 0, 1, cols - 1, cols, cols + 1];
  const nearest = (x: number, y: number) => {
    let d = 81;
    const k = key(x, y);
    for (const q of around) for (let j = head[k + q]; j >= 0; j = next[j]) { const a = xs[j] - x, b = ys[j] - y; d = Math.min(d, a * a + b * b); }
    return Math.sqrt(d);
  };
  const note = (i: number) => { const k = key(xs[i], ys[i]); next[i] = head[k]; head[k] = i; };
  const add = (x: number, y: number) => { xs.push(x); ys.push(y); note(xs.length - 1); };
  const level = new Uint8ClampedArray(gw * gh);
  for (let ring = 0; ring < 14; ring++) {
    const at = 1.02 + ring * 1.75;
    let any = false;
    for (let i = 0; i < depth.length; i++) { const v = 127.5 + (depth[i] - at) * 160; level[i] = v; any ||= v > 127.5; }
    if (!any) break;
    for (const loop of trace({ data: level, width: gw, height: gh }, 0)) {
      const n0 = loop.points.length / 2, L = [0], X = (i: number) => (loop.points[(i % n0) * 2] + gx) / fine, Y = (i: number) => (gy - loop.points[(i % n0) * 2 + 1]) / fine;
      for (let i = 1; i <= n0; i++) L.push(L[i - 1] + Math.hypot(X(i) - X(i - 1), Y(i) - Y(i - 1)));
      const long = L[n0];
      if (long < 2.4) { if (nearest(X(0), Y(0)) > 1.7) add(X(0), Y(0)); continue; }
      let from = 0;
      const on = (s: number): [number, number] => {
        s = ((s % long) + long) % long;
        if (L[from] > s) from = 0;
        while (L[from + 1] < s) from++;
        const m = (s - L[from]) / (L[from + 1] - L[from] || 1);
        return [X(from) + (X(from + 1) - X(from)) * m, Y(from) + (Y(from + 1) - Y(from)) * m];
      };
      /* a corner gets a ball of its own */
      const turns: number[] = [], marks: number[] = [], step = 0.25, m = Math.floor(long / step);
      for (let i = 0; i < m; i++) {
        const a = on(i * step - 0.9), b = on(i * step), c = on(i * step + 0.9);
        const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
        turns.push(1 - (ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) + 1e-6));
      }
      for (let i = 0; i < m; i++) if (turns[i] > 0.5) {
        let top = true;
        for (let k = -5; k <= 5; k++) if (k && (turns[(i + k + m) % m] > turns[i] || (turns[(i + k + m) % m] === turns[i] && k < 0))) top = false;
        if (top) marks.push(i * step);
      }
      if (!marks.length) marks.push(ring * 1.0);
      marks.forEach((s0, k) => {
        const s1 = k + 1 < marks.length ? marks[k + 1] : marks[0] + long, n = Math.max(1, Math.floor((s1 - s0) / 2 + 0.18));
        for (let q = 0; q < n; q++) { const [x, y] = on(s0 + ((s1 - s0) * q) / n); if (nearest(x, y) > (ring ? 1.62 : 1.5)) add(x, y); }
      });
    }
  }
  const fill = (room: number) => {
    const free: [number, number, number][] = [];
    for (let b = 1; b < gh; b += 2) for (let a = 1; a < gw; a += 2) { const d = depth[b * gw + a]; if (d > 0.96) free.push([(a + 0.5 + gx) / fine, (gy - b - 0.5) / fine, d]); }
    free.sort((p, q) => p[2] - q[2] || p[0] - q[0]);
    for (const [x, y] of free) if (nearest(x, y) > room) add(x, y);
  };
  const index = () => { head.fill(-1); for (let i = 0; i < xs.length; i++) note(i); };
  const relax = (rounds: number) => {
    for (let r = 0; r < rounds; r++) {
      if (r % 6 === 0) index();
      for (let i = 0; i < xs.length; i++) {
        const k = key(xs[i], ys[i]);
        for (const q of around) for (let j = head[k + q]; j >= 0; j = next[j]) {
          if (j <= i) continue;
          const dx = xs[j] - xs[i], dy = ys[j] - ys[i], d2 = dx * dx + dy * dy;
          if (d2 >= 4 || d2 < 1e-8) continue;
          const d = Math.sqrt(d2), f = ((2.004 - d) / d) * 0.5;
          xs[i] -= dx * f; ys[i] -= dy * f; xs[j] += dx * f; ys[j] += dy * f;
        }
        /* and stay off the wall */
        const s = deep(xs[i], ys[i]);
        if (s < 1.0) {
          const e = 0.35, nx = deep(xs[i] + e, ys[i]) - deep(xs[i] - e, ys[i]), ny = deep(xs[i], ys[i] + e) - deep(xs[i], ys[i] - e), l = Math.hypot(nx, ny);
          if (l > 1e-4) { xs[i] += (nx / l) * (1.0 - s); ys[i] += (ny / l) * (1.0 - s); }
        }
      }
    }
  };
  const thinOut = (least: number) => {
    index();
    const drop = new Set<number>();
    for (let i = 0; i < xs.length; i++) {
      if (drop.has(i)) continue;
      if (deep(xs[i], ys[i]) < 0.8) { drop.add(i); continue; }
      const k = key(xs[i], ys[i]);
      for (const q of around) for (let j = head[k + q]; j >= 0; j = next[j])
        if (j > i && !drop.has(j) && Math.hypot(xs[j] - xs[i], ys[j] - ys[i]) < least) drop.add(j);
    }
    const keepX = xs.filter((_, i) => !drop.has(i)), keepY = ys.filter((_, i) => !drop.has(i));
    xs.length = ys.length = 0;
    xs.push(...keepX); ys.push(...keepY);
    index();
  };
  /* a gap shows from afar, a hair's breadth too little between two balls does not: so rather one more */
  fill(1.6); relax(30); thinOut(1.66); fill(1.58); relax(40); thinOut(1.7); fill(1.62); relax(40); thinOut(1.74);
  for (let k = 0; k < 3; k++) { fill(1.5); relax(36); thinOut(1.76); }
  fill(1.66); relax(24);
  if (!xs.length) add(0, 0);
  let count = xs.length;

  /* ---- the last place: in the middle of a stroke, behind one row or two, on the side turned to the open plate, near the end of the word ---- */
  const way: [number, number] = upright ? [0, -1] : [1, 0], off: [number, number] = upright ? [-1, 0] : [0, -1];
  const U = (i: number) => xs[i] * way[0] + ys[i] * way[1], V = (i: number) => xs[i] * off[0] + ys[i] * off[1];
  let far = -1e9, near = 1e9, low = -1e9, high = 1e9;
  for (let i = 0; i < count; i++) { far = Math.max(far, U(i)); near = Math.min(near, U(i)); low = Math.max(low, V(i)); high = Math.min(high, V(i)); }
  let last = 0, worth = -1e9;
  for (let i = 0; i < count; i++) {
    let before = 0;                                      // how many it has to climb over
    for (let j = 0; j < count && before < 9; j++) if (j !== i && Math.abs(U(j) - U(i)) < 1.7 && V(j) - V(i) > 0.6) before += V(j) - V(i) > 6 ? 9 : 1;
    if (before > 4) continue;
    const u = (U(i) - near) / (far - near || 1), w = -Math.abs(u - 0.9) * 3 - (low - V(i)) * 0.12 + 1.6 * Math.min(1, (deep(xs[i], ys[i]) - 1) / 1.5);
    if (w > worth) { worth = w; last = i; }
  }
  [xs[last], xs[count - 1]] = [xs[count - 1], xs[last]];
  [ys[last], ys[count - 1]] = [ys[count - 1], ys[last]];
  /* it is the larger one: its neighbours make room */
  for (let round = 0; round < 24; round++) {
    const g = count - 1, s = deep(xs[g], ys[g]), e = 0.35;
    if (s < TILT_RED) {
      const nx = deep(xs[g] + e, ys[g]) - deep(xs[g] - e, ys[g]), ny = deep(xs[g], ys[g] + e) - deep(xs[g], ys[g] - e), l = Math.hypot(nx, ny) || 1;
      xs[g] += (nx / l) * (TILT_RED - s) * 0.5; ys[g] += (ny / l) * (TILT_RED - s) * 0.5;
    }
    for (let i = 0; i < g; i++) { const dx = xs[i] - xs[g], dy = ys[i] - ys[g], d = Math.hypot(dx, dy); if (d < 1 + TILT_RED && d > 1e-4) { xs[i] += (dx / d) * (1 + TILT_RED - d); ys[i] += (dy / d) * (1 + TILT_RED - d); } }
    relax(1);
  }
  const slots = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) { slots[i * 2] = xs[i]; slots[i * 2 + 1] = ys[i]; }

  const right = wide / 2 - (upright ? wide * 0.05 : wide * 0.026), nearEdge = -tall / 2 + tall * (upright ? 0.045 : 0.075);
  const halfU = upright ? tall / 2 : wide / 2, halfV = upright ? wide / 2 : tall / 2, rim = upright ? halfV : -nearEdge;
  /* the last ball runs along the word outside it, then turns in */
  const g = count - 1, gu = U(g), gv = V(g), lane = Math.min(rim - 1.6, Math.max(low + 3.1, (low + rim) / 2)), bend = Math.max(1.5, Math.min(14, (lane - gv) * 2.2)), path: number[] = [];
  const wayBack = (u: number, v: number) => path.push(u * way[0] + v * off[0], u * way[1] + v * off[1]);
  const slack = halfU * 0.02;
  for (let u = -halfU - 6; u < gu - bend; u += 0.5) wayBack(u, lane + slack * Math.sin((u / halfU) * 2.2));
  const v0 = lane + slack * Math.sin(((gu - bend) / halfU) * 2.2);
  for (let k = 0; k <= 60; k++) {
    /* a curve that arrives square to the outline */
    const p = k / 60, q = 1 - p, u = q * q * q * (gu - bend) + 3 * q * q * p * (gu - bend * 0.35) + 3 * q * p * p * gu + p * p * p * gu, v = q * q * q * v0 + 3 * q * q * p * v0 + 3 * q * p * p * (gv + (v0 - gv) * 0.7) + p * p * p * gv;
    if (Math.hypot(u - gu, v - gv) < 0.95) break;
    wayBack(u, v);
  }
  /* one step per unit of length */
  const even: number[] = [path[0], path[1]];
  for (let i = 1, need = 1, s = 0; i < path.length / 2; i++) {
    const ax = path[i * 2 - 2], ay = path[i * 2 - 1], bx = path[i * 2], by = path[i * 2 + 1], l = Math.hypot(bx - ax, by - ay);
    while (s + l >= need) { const m = (need - s) / l; even.push(ax + (bx - ax) * m, ay + (by - ay) * m); need++; }
    s += l;
  }

  /* ---- the pile: a third of the picture, deepest in the lanes that have most to fill, and it lies across the first letter ---- */
  const lanes: number[] = [], need: number[] = [], all: [number, number][] = [], broad = Math.max(5, halfV * 0.5);
  for (let v = -halfV * (upright ? 1.22 : 1.04); v < (upright ? halfV * 1.22 : rim - 2.2); v += 1.76) {
    let c = 0;
    for (let i = 0; i < count; i++) { const d = Math.abs(V(i) - v) / broad; if (d < 1) c += (1 - d * d) ** 2; }
    lanes.push(v);
    need.push(c);
  }
  const most = Math.max(...need), more = halfU * (upright ? 0.24 : 0.07);        // the far side of a tilted plate shows more
  const share = lanes.map((v, k) => (upright ? 0.26 + 0.74 * (need[k] / most) : 0.5 + 0.5 * (need[k] / most)) + 0.16 * noise1((v / halfV) * 1.9 + 7.3, o.seed) + 0.05 * (hash(k, o.seed, 3) - 0.5));
  const third = (lanes.length * (halfU * 0.68 + more)) / 2.05, wanted = Math.min(TILT_MOST, clamp(third, count * 1.5, count * 1.85) * (0.73 + 0.6 * o.spare)), each = wanted / share.reduce((a, b) => a + b, 0);
  lanes.forEach((v, k) => {
    const n = Math.max(2, Math.round(each * share[k]));
    let u = -halfU - more + n * 2.05 + (k & 1 ? 1 : 0) + (hash(k, o.seed, 5) - 0.5) * 1.6;
    for (let i = 0; i < n; i++) {
      all.push([u + (hash(k, i, 1) - 0.5) * 0.1, v + (hash(k, i, 2) - 0.5) * 0.1]);
      u -= 2.03 + (hash(k, i, 4) ** (i < 3 ? 3 : 9)) * 2.4;
    }
  });
  while (all.length < count + 8) all.push([-halfU - 90 - hash(all.length, 7) * 40, (hash(all.length, 8) - 0.5) * halfV]);
  /* pressed together they settle: nobody inside anybody */
  const settle = (rounds: number) => {
    const K = 2.1, w = 200, at = new Map<number, number[]>();
    for (let r = 0; r < rounds; r++) {
      if (r % 5 === 0) { at.clear(); all.forEach(([u, v], i) => { const k = Math.floor(u / K) * w + Math.floor(v / K); const c = at.get(k); if (c) c.push(i); else at.set(k, [i]); }); }
      for (const [k, own] of at) for (const q of [0, 1, w - 1, w, w + 1]) {
        const more = q ? at.get(k + q) : own;
        if (more) for (const i of own) for (const j of more) {
          if (!q && j <= i) continue;
          const a = all[i], b = all[j], dx = b[0] - a[0], dy = b[1] - a[1], d2 = dx * dx + dy * dy;
          if (d2 >= 4.04 || d2 < 1e-6) continue;
          const d = Math.sqrt(d2), f = ((2.01 - d) / d) * 0.5;
          a[0] -= dx * f; a[1] -= dy * f; b[0] += dx * f; b[1] += dy * f;
        }
      }
      if (!upright) for (const a of all) a[1] = Math.min(a[1], rim - 1.4);
    }
  };
  /* never more than a plate can carry: whoever waits furthest back stays at home */
  all.sort((a, b) => b[0] - a[0]);
  all.length = Math.min(all.length, Math.max(TILT_MOST, count + 8));
  settle(24);
  all.sort((a, b) => b[0] - a[0]);
  const total = all.length, pile = new Float32Array(total * 2);
  all.forEach(([u, v], i) => { pile[i * 2] = u * way[0] + v * off[0]; pile[i * 2 + 1] = u * way[1] + v * off[1]; });
  return { wide, tall, unit, right, near: nearEdge, way, depth, gw, gh, gx, gy, fine, slots, count, pile, total, path: Float32Array.from(even), glyphs: clamp(graphemes(o.text.replace(/\s/g, '')).length, 1, 99) };
}

/* =========================================================================== pieces/tilt/balls */

/** One step of the simulation, seconds. */
const TILT_DT = 1 / 240;
/** What a ball is doing: rolling about, dropping into its place, lying in it, or over the edge and gone. */
const TILT_FREE = 0, TILT_IN = 1, TILT_LIES = 2, TILT_GONE = 3;
/** Numbers per ball: place, speed, how it is turned (a quaternion). */
const TILT_STRIDE = 10;
const S = TILT_STRIDE;

/** What the timeline asks for at a moment. */
interface TiltCue {
  /** Tilt of the plate along the way the balls run and across it, radians. */
  along: number;
  across: number;
  /** How far the last ball has come, 0..1. */
  last: number;
  /** Turns to 1 when the plate is struck from below. */
  knock: number;
  /** How fast time runs. */
  rate: number;
  /** How firmly everybody is led back to the pile, and how much film time is left for it. */
  gather: number;
  left: number;
  /** The wave has passed: places still empty may send for a ball. */
  close: boolean;
}
interface TiltState {
  p: Float32Array;
  mode: Uint8Array;
  /** Which place a ball is making for or lies in, and since when. */
  own: Int16Array;
  since: Float32Array;
  /** On its way over the plate to a place it cannot reach from inside this pocket. */
  sent: Uint8Array;
  /** Which ball a place is promised to. */
  got: Int16Array;
  lying: number;
  /** The visitor's hand: how far it has tilted the plate, how fast, and how much it is in charge. */
  ax: number;
  ay: number;
  wx: number;
  wy: number;
  hand: number;
  gone: number;
  fx: number;
  fy: number;
  /** Everybody has been told where in the pile to go. */
  told: boolean;
  home: Int16Array;
  /** Tilt of the plate right now, for the camera. */
  tx: number;
  ty: number;
}
interface TiltFeel {
  plate: TiltPlate;
  depth: number;
  bounce: number;
  weight: number;
  strike: number;
  seed: number;
  cue: (t: number) => TiltCue;
}

function tiltWorld(o: TiltFeel) {
  const { plate } = o, { slots, count: C, total: N, pile, path, depth: field, gw, gh, gx, gy, fine, right, near, way } = plate;
  const [ux, uy] = way, off: [number, number] = ux ? [0, -1] : [-1, 0];
  const run = ux ? plate.wide : plate.tall, G = 13.4 * run * o.weight, D = o.depth, R = C - 1, hop = Math.sqrt(2.6 * G);
  const floor = 1 - D, back = (-run / 2) * (ux ? 1 : 1.16) - 7;
  const X1 = plate.wide * 0.5 + 24, Y1 = plate.tall * 0.5 + 24, reach = ux ? [run * 1.6, plate.tall * 1.2] : [plate.wide * 1.2, run * 1.6];
  const cell = 2.06, gridX = Math.ceil((2 * X1 + reach[0]) / cell) + 2, gridY = Math.ceil((2 * Y1 + reach[1]) / cell) + 2, ox = X1 + reach[0], oy = Y1;
  const first = new Int32Array(gridX * gridY), who = new Int32Array(N), where = new Int32Array(N);
  let pairs = new Int32Array(N * 24), hits = new Float32Array(N * 12);
  const was = new Float32Array(N * 3), live = new Int32Array(N), vary = Float32Array.from({ length: N }, (_, i) => hash(i, o.seed, 41));   // no two run alike
  /** Depth into the pocket and its slope, between grid points. */
  let s = 0, sx = 0, sy = 0;
  const feel = (x: number, y: number) => {
    const a = x * fine - gx - 0.5, b = gy - y * fine - 0.5, i = Math.floor(a), j = Math.floor(b);
    if (i < 0 || j < 0 || i >= gw - 1 || j >= gh - 1) { s = -9; sx = sy = 0; return; }
    const u = a - i, v = b - j, n = j * gw + i, p = field[n], q = field[n + 1], r = field[n + gw], t = field[n + gw + 1];
    s = (p * (1 - u) + q * u) * (1 - v) + (r * (1 - u) + t * u) * v;
    sx = ((q - p) * (1 - v) + (t - r) * v) * fine;
    sy = -((r - p) * (1 - u) + (t - q) * u) * fine;
  };
  const deep = (x: number, y: number) => {
    const a = Math.round(x * fine - gx - 0.5), b = Math.round(gy - y * fine - 0.5);
    return a < 0 || b < 0 || a >= gw || b >= gh ? -9 : field[b * gw + a];
  };
  /** Can a ball get from here to there without leaving the pocket? */
  const joined = (x: number, y: number, X: number, Y: number) => {
    const n = Math.ceil(Math.hypot(X - x, Y - y) / 1.2);
    for (let k = 1; k < n; k++) if (deep(x + ((X - x) * k) / n, y + ((Y - y) * k) / n) < 0.45) return false;
    return true;
  };

  /** Height of a ball that lies still here. */
  const rest = (x: number, y: number) => { feel(x, y); return s <= 0 ? 1 : Math.max(floor, s < 1 ? Math.sqrt(1 - s * s) : floor); };

  const init = (): TiltState => {
    const start = o.cue(0);
    const p = new Float32Array(N * S);
    for (let i = 0; i < N; i++) {
      p[i * S] = pile[i * 2]; p[i * S + 1] = pile[i * 2 + 1]; p[i * S + 2] = rest(pile[i * 2], pile[i * 2 + 1]);
      const q = [0, 1, 2, 3].map((k) => hash(i, o.seed, k + 11) - 0.5), l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
      for (let k = 0; k < 4; k++) p[i * S + 6 + k] = q[k] / l;
    }
    /* the red one is not in the crowd: it waits outside */
    p[RED * S] = path[0]; p[RED * S + 1] = path[1];
    const mode = new Uint8Array(N), own = new Int16Array(N).fill(-1);
    mode[RED] = TILT_GONE;
    return { p, mode, own, since: new Float32Array(N), sent: new Uint8Array(N), got: new Int16Array(C).fill(-1), lying: 0, ax: 0, ay: 0, wx: 0, wy: 0, hand: 0, gone: 0, fx: 0, fy: 0, told: false, home: new Int16Array(N), tx: start.along * ux - start.across * off[0], ty: start.along * uy - start.across * off[1] };
  };
  const clone = (a: TiltState): TiltState => ({ ...a, p: a.p.slice(), mode: a.mode.slice(), own: a.own.slice(), since: a.since.slice(), sent: a.sent.slice(), got: a.got.slice(), home: a.home.slice() });
  /** Its number: the deepest of the pile, so that it comes back last. */
  const RED = N - 1, wideRed = (1 + TILT_RED) ** 2;

  const pathLast = path.length / 2 - 1;
  const lane = (k: number): [number, number] => {
    const f = clamp(k) * pathLast, i = Math.min(pathLast - 1, Math.floor(f)), m = f - i;
    return [path[i * 2] + (path[i * 2 + 2] - path[i * 2]) * m, path[i * 2 + 1] + (path[i * 2 + 3] - path[i * 2 + 1]) * m];
  };
  /** The plate is tilted by whoever steers the last ball: the tilt is read off the way it has to go, by a calm hand. */
  const wrist = [new Float32Array(1440), new Float32Array(1440)], e0 = 0.06, spots = Array.from({ length: 1440 }, (_, n) => lane(o.cue(n / 120).last)), step = Math.round(e0 * 120);
  for (let k = 0; k < 2; k++) {
    const w = wrist[k];
    for (let n = step; n < 1440 - step; n++) w[n] = clamp((spots[n - step][k] + spots[n + step][k] - 2 * spots[n][k]) / (e0 * e0 * G * 0.714), -0.3, 0.3);
    for (let pass = 0; pass < 2; pass++) { const from = w.slice(); for (let n = 0; n < 1440; n++) { let sum = 0; for (let d = -13; d <= 13; d++) sum += from[clamp(n + d, 0, 1439)]; w[n] = clamp(sum / 27, -0.12, 0.12); } }
  }
  const steer = (t: number): [number, number] => { const f = clamp(t * 120, 0, 1438), n = Math.floor(f), m = f - n; return [wrist[0][n] * (1 - m) + wrist[0][n + 1] * m, wrist[1][n] * (1 - m) + wrist[1][n + 1] * m]; };

  /** Give a ball that has dropped in the lowest place it can still reach. */
  function claim(st: TiltState, i: number, dx: number, dy: number, far: number) {
    const { p, got } = st, x = p[i * S], y = p[i * S + 1];
    let best = -1, worth = -1e9;
    for (let k = 0; k < R; k++) {
      if (got[k] >= 0) continue;
      const a = slots[k * 2] - x, b = slots[k * 2 + 1] - y, d2 = a * a + b * b;
      if (d2 > far * far) continue;
      const d = Math.sqrt(d2), w = a * dx + b * dy - 0.5 * d;
      if (w > worth && joined(x, y, slots[k * 2], slots[k * 2 + 1])) { worth = w; best = k; }
    }
    if (best >= 0) { got[best] = i; st.own[i] = best; st.mode[i] = TILT_IN; st.since[i] = 0; st.sent[i] = 0; }
    return best >= 0;
  }
  const loose = (st: TiltState, i: number) => { if (st.own[i] >= 0) st.got[st.own[i]] = -1; if (st.mode[i] === TILT_LIES) st.lying--; st.own[i] = -1; st.mode[i] = TILT_FREE; st.sent[i] = 0; };

  /** Tell everybody where in the pile to go: who is furthest along the way back goes deepest. */
  function tell(st: TiltState) {
    const { p, mode } = st, U = (i: number) => (mode[i] === TILT_GONE ? -1e6 + hash(i, 3) : p[i * S] * ux + p[i * S + 1] * uy), V = (x: number, y: number) => x * off[0] + y * off[1];
    const some = Array.from({ length: N - 1 }, (_, i) => i).sort((a, b) => U(b) - U(a) || a - b);
    const block = 46;
    for (let k = 0; k < N - 1; k += block) {
      const m = Math.min(N - 1, k + block), who_ = some.slice(k, m).sort((a, b) => V(p[a * S], p[a * S + 1]) - V(p[b * S], p[b * S + 1]) || a - b);
      const to = Array.from({ length: m - k }, (_, i) => k + i).sort((a, b) => V(pile[a * 2], pile[a * 2 + 1]) - V(pile[b * 2], pile[b * 2 + 1]) || a - b);
      who_.forEach((i, q) => {
        st.home[i] = to[q];
        if (mode[i] !== TILT_GONE) return;
        /* who went over the edge comes in again from the side that is out of the picture */
        const side = ux ? -plate.tall * 1.12 : plate.wide * 1.2, e = i * S;
        mode[i] = TILT_FREE;
        p[e] = pile[to[q] * 2] + side * off[0]; p[e + 1] = pile[to[q] * 2 + 1] + side * off[1]; p[e + 2] = 1; p[e + 3] = side * off[0] * -0.5; p[e + 4] = side * off[1] * -0.5; p[e + 5] = 0;
      });
    }
    st.home[RED] = RED;
    st.told = true;
  }

  function advance(st: TiltState, t: number, input: InputTrack) {
    const head = first, chain = who, spot = where, alive = live, prev = was;
    let two = pairs, touchd = hits;
    const c = o.cue(t), before = o.cue(t - TILT_DT), { p, mode, own, got } = st, h = TILT_DT * c.rate;
    /* ---- the plate ---- */
    const touch = input.at(t);
    if (touch.down && st.hand < 0.02) { st.fx = touch.x; st.fy = touch.y; st.hand = 0.02; }
    const wantX = touch.down ? clamp((touch.x - st.fx) * 1.5, -0.5, 0.5) : 0, wantY = touch.down ? clamp((st.fy - touch.y) * 1.1, -0.5, 0.5) : 0;
    const k = touch.down ? 210 : 95, damp = touch.down ? 21 : 8, oldX = st.wx, oldY = st.wy;
    st.wx += (k * (wantX - st.ax) - damp * st.wx) * TILT_DT; st.wy += (k * (wantY - st.ay) - damp * st.wy) * TILT_DT;
    st.ax += st.wx * TILT_DT; st.ay += st.wy * TILT_DT;
    if (touch.down) st.hand = Math.min(1, st.hand + 0.05);
    else st.hand *= 0.994;
    const [px, py] = c.gather > 0 ? [0, 0] : steer(t);
    const tx = c.along * ux - c.across * off[0] + px + st.ax, ty = c.along * uy - c.across * off[1] + py + st.ay;
    st.tx = tx; st.ty = ty;
    const gax = G * Math.sin(tx), gay = G * Math.sin(ty), gz = G * Math.cos(tx) * Math.cos(ty);
    const turnX = (st.wx - oldX) / TILT_DT, turnY = (st.wy - oldY) / TILT_DT;            // the plate falls away under some and throws others
    const lean = Math.hypot(tx, ty), downX = lean > 0.01 ? tx / lean : ux, downY = lean > 0.01 ? ty / lean : uy;
    const strike = c.knock >= 0.5 && before.knock < 0.5;

    /* ---- the red one ---- */
    if (c.last > 0 && before.last < 1 && mode[RED] !== TILT_LIES && own[RED] < 0 && !c.gather) {
      const [x, y] = lane(c.last), [x0, y0] = lane(before.last), b = RED * S;
      mode[RED] = TILT_FREE;
      p[b + 3] = (x - x0) / TILT_DT; p[b + 4] = (y - y0) / TILT_DT; p[b + 5] = 0;
      /* it climbs over whoever lies in its way */
      let up = 1;
      for (let j = 0; j < RED; j++) {
        const e = j * S, d2 = (p[e] - x0) ** 2 + (p[e + 1] - y0) ** 2;
        if (mode[j] >= TILT_IN && mode[j] !== TILT_GONE && d2 < wideRed) up = Math.max(up, p[e + 2] + Math.sqrt(wideRed - d2) + 1 - TILT_RED);
      }
      if (c.last < 1) { p[b] = x0; p[b + 1] = y0; p[b + 2] = up; }
      else { own[RED] = R; got[R] = RED; mode[RED] = TILT_IN; st.since[RED] = 0; st.sent[RED] = 1; }
    }
    if (strike) for (let i = 0; i < N; i++) {
      if (mode[i] === TILT_GONE) continue;
      const b = i * S, u = (p[b] * ux + p[b + 1] * uy) / run + 0.5, v = Math.sqrt(2 * G * o.strike * (0.34 + 0.56 * u) * (0.6 + 0.7 * hash(i, o.seed, 21)));
      loose(st, i);
      p[b + 5] = v; p[b + 3] = -ux * v * 0.16 + (hash(i, 22) - 0.5) * 22; p[b + 4] = -uy * v * 0.16 + (hash(i, 23) - 0.5) * 22;
    }
    if (c.gather > 0 && !st.told) tell(st);

    /* ---- a hand can shake them out; on a steep plate nothing drops in ---- */
    const spill = st.hand > 0.05 && lean > 0.19;
    if (st.hand > 0.05 && (lean > 0.13 || Math.abs(turnX) + Math.abs(turnY) > 14)) for (let i = 0; i < N; i++) if (mode[i] === TILT_LIES) {
      const b = i * S, give = 0.15 + 0.13 * hash(i, o.seed, 31) + 0.07 * D, up = -(turnX * p[b] + turnY * p[b + 1]) - gz;
      if (lean > give) { loose(st, i); p[b + 5] = Math.sqrt(2 * G * D * 1.1); p[b + 3] = downX * 30; p[b + 4] = downY * 30; }
      else if (up > 0) loose(st, i);
    }

    /* ---- forces ---- */
    let n = 0, busy = 0;
    const roll = 0.0035 * G * h;
    const tau = Math.max(c.left, 0.012), pull = c.gather;
    for (let i = 0; i < N; i++) {
      const m = mode[i], b = i * S;
      if (m === TILT_GONE) continue;
      if (m === TILT_LIES) {
        if (st.since[i] >= 0) continue;
        /* the last hair's breadth */
        const e = own[i], f = (st.since[i] += h) >= 0 ? 1 : 0.16;
        p[b] += (slots[e * 2] - p[b]) * f; p[b + 1] += (slots[e * 2 + 1] - p[b + 1]) * f; p[b + 2] += (floor - p[b + 2]) * f;
        p[b + 3] = p[b + 4] = p[b + 5] = 0;
        busy++;
        continue;
      }
      if (i === RED && own[i] < 0 && c.last < 1 && !c.gather && !(st.hand > 0.05 && c.last <= 0)) { alive[n++] = i; prev[i * 3] = p[b]; prev[i * 3 + 1] = p[b + 1]; prev[i * 3 + 2] = p[b + 2]; p[b] += p[b + 3] * h; p[b + 1] += p[b + 4] * h; continue; }
      const low = p[b + 2] < 1.15;
      let ax = gax * (low ? 0.714 : 1), ay = gay * (low ? 0.714 : 1), az = -gz;
      if (low && st.hand > 0.05) { const up = -(turnX * p[b] + turnY * p[b + 1]); if (up > 0) az += up; }
      if (st.sent[i] && own[i] < 0) { ax += (ux * G * 0.3) / o.weight; ay += (uy * G * 0.3) / o.weight; }
      if (c.gather > 0 && c.left <= 0) {
        /* there: the last hair's breadth */
        const j = st.home[i], f = c.gather >= 0.999 ? 1 : 0.1, x = pile[j * 2], y = pile[j * 2 + 1];
        p[b] += (x - p[b]) * f; p[b + 1] += (y - p[b + 1]) * f; p[b + 2] += (rest(x, y) - p[b + 2]) * f;
        p[b + 3] *= 0.8; p[b + 4] *= 0.8; p[b + 5] = 0;
        if (f === 1) p[b + 3] = p[b + 4] = 0;
        busy++;
        continue;
      }
      if (pull > 0) {
        const j = st.home[i], dx = pile[j * 2] - p[b], dy = pile[j * 2 + 1] - p[b + 1], q = pull * 16;
        if (p[b + 2] < 2.2 || c.left < 0.2) {
          const du = dx * ux + dy * uy, dv = dx * off[0] + dy * off[1], vu = p[b + 3] * ux + p[b + 4] * uy, vv = p[b + 3] * off[0] + p[b + 4] * off[1];
          const first = i === RED, last = first ? 1 : clamp((pull - 0.35) / 0.4), soon = first ? Math.max(c.left - 0.24, 0.05) : tau;          // the red one is out of the picture before the pile closes
          const au = (ax * ux + ay * uy) * (1 - last) + ((du * 2.1) / soon - vu) * q * last, av = ((dv * 2.1) / soon - vv) * q;
          ax = au * ux + av * off[0]; ay = au * uy + av * off[1];
          const l = Math.sqrt(ax * ax + ay * ay), most = 26 * G; if (l > most) { ax *= most / l; ay *= most / l; }
        }
      } else if (m === TILT_IN) {
        const e = own[i], dx = slots[e * 2] - p[b], dy = slots[e * 2 + 1] - p[b + 1], d = Math.sqrt(dx * dx + dy * dy) + 1e-6;
        st.since[i] += h;
        const late = st.since[i], f = Math.min(d * 5, 1) * G * (0.16 + 0.5 * late * late), soft = 9 + 26 * Math.exp(-d * 1.2);
        if (st.sent[i]) { const v = Math.min(d * 7 + 14, run * 0.95) / d; ax = (dx * v - p[b + 3]) * 11; ay = (dy * v - p[b + 4]) * 11; }
        else { ax = ax * Math.min(1, d * 0.6) + (dx / d) * f - p[b + 3] * soft; ay = ay * Math.min(1, d * 0.6) + (dy / d) * f - p[b + 4] * soft; }
        if (p[b + 2] < Math.min(floor + 0.62, 0.92) && (d < 0.35 || (late > 0.25 && d < 0.9))) { mode[i] = TILT_LIES; st.lying++; st.since[i] = -0.12; continue; }
      }
      if (st.told && p[b + 2] < -5) { const j = st.home[i]; p[b] = pile[j * 2]; p[b + 1] = pile[j * 2 + 1]; p[b + 2] = 1; p[b + 3] = p[b + 4] = p[b + 5] = 0; }
      const drag = 1 - (0.25 + 1.3 * vary[i]) * h;
      p[b + 3] = (p[b + 3] + ax * h) * drag; p[b + 4] = (p[b + 4] + ay * h) * drag; p[b + 5] += az * h;
      if (st.sent[i] && p[b + 5] > hop) p[b + 5] = hop;
      const v = Math.sqrt(p[b + 3] * p[b + 3] + p[b + 4] * p[b + 4]);
      if (low && v > 0 && !pull) { const f = Math.max(0, 1 - roll / v); p[b + 3] *= f; p[b + 4] *= f; }
      const top = run * (st.told ? 1.6 : 2.6); if (v > top) { p[b + 3] *= top / v; p[b + 4] *= top / v; }
      prev[i * 3] = p[b]; prev[i * 3 + 1] = p[b + 1]; prev[i * 3 + 2] = p[b + 2];
      p[b] += p[b + 3] * h; p[b + 1] += p[b + 4] * h; p[b + 2] += p[b + 5] * h;
      alive[n++] = i;
      busy++;
    }
    if (!n) return;

    /* ---- who touches whom ---- */
    head.fill(-1);
    for (let i = N - 1; i >= 0; i--) {
      if (mode[i] === TILT_GONE) continue;
      const a = Math.min(gridX - 2, Math.max(1, ((p[i * S] + ox) / cell) | 0)), b = Math.min(gridY - 2, Math.max(1, ((p[i * S + 1] + oy) / cell) | 0)), g = b * gridX + a;
      spot[i] = g; chain[i] = head[g]; head[g] = i;
    }
    let q = 0;
    const apart = pull > 0.8 ? 2 - (pull - 0.8) * 4 : 2, near2 = (apart + 0.08) ** 2, nearRed = (apart + 0.08 + TILT_RED - 1) ** 2;
    for (let e = 0; e < n; e++) {
      const i = alive[e], b = i * S, x = p[b], y = p[b + 1], z = p[b + 2], at = spot[i];
      for (let r = -1; r <= 1; r++) {
        const g0 = at + r * gridX;
        for (let g = g0 - 1; g <= g0 + 1; g++) for (let j = head[g]; j >= 0; j = chain[j]) {
          if (j === i || (j < i && mode[j] < TILT_LIES)) continue;
          const c2 = j * S, dx = p[c2] - x, dy = p[c2 + 1] - y, dz = p[c2 + 2] - z;
          if (dx * dx + dy * dy + dz * dz < (j === RED || i === RED ? nearRed : near2)) {
            if (q * 2 + 2 > two.length) { const more = new Int32Array(two.length * 2), wide = new Float32Array(touchd.length * 2); more.set(two); wide.set(touchd); pairs = two = more; hits = touchd = wide; }
            two[q * 2] = i; two[q * 2 + 1] = j; touchd[q++] = 0;
          }
        }
      }
    }
    /* ---- nobody inside anybody, nobody inside the plate; while the pile rests or is led home, two rounds do ---- */
    const tipped = c.along > 0.02 || st.hand > 0.05 || c.close;
    for (let round = pull > 0 || !tipped ? 1 : 0; round < 3; round++) {
      for (let f = 0; f < q; f++) {
        const i = two[f * 2], j = two[f * 2 + 1], a = i * S, b = j * S;
        const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        const gap = j === RED || i === RED ? apart + TILT_RED - 1 : apart;
        if (d2 >= gap * gap || d2 < 1e-9) continue;
        const d = Math.sqrt(d2), still = mode[j] === TILT_LIES;
        touchd[f] = 1;
        let push = (gap - d) / d;
        const wait = Math.max(mode[i] === TILT_IN ? st.since[i] : 0, mode[j] === TILT_IN ? st.since[j] : 0);
        if (wait > 0.5) push *= Math.max(0, 1 - (wait - 0.5) * 2.5);
        if (mode[j] >= TILT_IN && (mode[i] === TILT_FREE || st.sent[i]) && dz < -0.3) { const lift = Math.sqrt(Math.max(0, 4 - dx * dx - dy * dy)) + dz; if (lift > 0) p[a + 2] += lift * 0.6; touchd[f] = 0; continue; }   // rolling over a packed row is a rumble, not a wall
        if (mode[i] >= TILT_IN && (mode[j] === TILT_FREE || st.sent[j]) && dz > 0.3) { const lift = Math.sqrt(Math.max(0, 4 - dx * dx - dy * dy)) - dz; if (lift > 0) p[b + 2] += lift * 0.6; touchd[f] = 0; continue; }
        if (still) { p[a] -= dx * push; p[a + 1] -= dy * push; p[a + 2] -= dz * push; }
        else { push *= 0.5; p[a] -= dx * push; p[a + 1] -= dy * push; p[a + 2] -= dz * push; p[b] += dx * push; p[b + 1] += dy * push; p[b + 2] += dz * push; }
      }
      for (let e = 0; e < n; e++) {
        const b = alive[e] * S, z = p[b + 2];
        if (z >= 1 || z < -8) continue;
        const x = p[b], y = p[b + 1], outside = x * ux + y * uy < -run / 2 - 2, over = outside ? -1 : Math.max(x - right, near - y);
        if (outside && y < near + 1 && ux) p[b + 1] = near + 1;
        if (over > 0) {
          /* past the edge: only the edge itself is left to touch */
          const l = Math.sqrt(over * over + z * z);
          if (z > -0.3 && l < 1 && l > 1e-4) { const f = (1 - l) / l; if (x - right > near - y) p[b] += over * f; else p[b + 1] -= over * f; p[b + 2] += z * f; }
          continue;
        }
        feel(x, y);
        if (s <= 0 || c.knock >= 0.5 || st.sent[alive[e]] || (spill && mode[alive[e]] === TILT_FREE)) { if (s <= 0 || pull < 0.9) p[b + 2] = Math.max(z, prev[alive[e] * 3 + 2], z + (1 - z) * 0.2); continue; }
        if (s < 1) {
          const l = Math.sqrt(s * s + z * z);
          if (l < 1 && l > 1e-4) { const f = (1 - l) / l; p[b] += sx * s * f; p[b + 1] += sy * s * f; p[b + 2] = z + Math.max(0, z) * f; }
        }
        if (p[b + 2] < floor) p[b + 2] = floor;
      }
    }
    /* ---- speeds, with what is left of them after a hit ---- */
    const inv = 1 / h, slow = G * 0.016;
    for (let f = 0; f < q; f++) {
      if (!touchd[f]) continue;
      const a = two[f * 2] * S, b = two[f * 2 + 1] * S, still = mode[two[f * 2 + 1]] === TILT_LIES;
      const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6;
      touchd[f] = ((still ? 0 : p[b + 3] * dx + p[b + 4] * dy + p[b + 5] * dz) - (p[a + 3] * dx + p[a + 4] * dy + p[a + 5] * dz)) / d;
    }
    for (let e = 0; e < n; e++) {
      const i = alive[e], b = i * S, fall = p[b + 5];
      p[b + 3] = (p[b] - prev[i * 3]) * inv; p[b + 4] = (p[b + 1] - prev[i * 3 + 1]) * inv;
      let vz = (p[b + 2] - prev[i * 3 + 2]) * inv;
      if (fall < -slow * 1.6 && vz > fall + 1) vz = -fall * o.bounce * 0.72;
      p[b + 5] = vz > 0 && fall < 0 ? Math.min(vz, -fall * 0.6 + slow * 0.4) : vz;
    }
    for (let f = 0; f < q; f++) {
      const v0 = touchd[f];
      if (!v0) continue;
      const i = two[f * 2], j = two[f * 2 + 1], a = i * S, b = j * S, still = mode[j] === TILT_LIES;
      const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6, X = dx / d, Y = dy / d, Z = dz / d;
      const rx = (still ? 0 : p[b + 3]) - p[a + 3], ry = (still ? 0 : p[b + 4]) - p[a + 4], rz = (still ? 0 : p[b + 5]) - p[a + 5], now = rx * X + ry * Y + rz * Z;
      let f1 = 0;
      if (v0 < -slow) f1 = Math.max(0, -v0 * o.bounce - now);
      const w = still ? 1 : 0.5, fr = 0.035;
      p[a + 3] -= f1 * X * w - (rx - now * X) * fr; p[a + 4] -= f1 * Y * w - (ry - now * Y) * fr; p[a + 5] -= f1 * Z * w;
      if (!still) { p[b + 3] += f1 * X * w - (rx - now * X) * fr; p[b + 4] += f1 * Y * w - (ry - now * Y) * fr; p[b + 5] += f1 * Z * w; }
    }

    /* ---- turning over, dropping in, going over the edge ---- */
    const calm = c.gather <= 0 && c.knock < 0.5;
    for (let e = 0; e < n; e++) {
      const i = alive[e], b = i * S, x = p[b], y = p[b + 1], z = p[b + 2];
      if (z < 1.6 && z > -1) {
        const wx = -p[b + 4] * h * 0.5, wy = p[b + 3] * h * 0.5, a = p[b + 6], d = p[b + 7], f = p[b + 8], g = p[b + 9];
        let A = a + wx * g + wy * f, B = d + wy * g - wx * f, F = f + wx * d - wy * a, E = g - wx * a - wy * d;
        const l = 1 / Math.sqrt(A * A + B * B + F * F + E * E);
        p[b + 6] = A * l; p[b + 7] = B * l; p[b + 8] = F * l; p[b + 9] = E * l;
      }
      if (z < -26 && !c.gather) { mode[i] = TILT_GONE; if (own[i] >= 0) { got[own[i]] = -1; own[i] = -1; } p[b + 2] = -99; continue; }
      if (st.told || (c.along <= 0.02 && c.knock < 0.5 && st.hand < 0.05 && !c.close)) {
        /* a rim, outside the picture, dams the pile */
        const j = st.told ? st.home[i] : i, u = (pile[j * 2] - x) * ux + (pile[j * 2 + 1] - y) * uy - 0.8;
        if (u > 0 && i !== RED) { p[b] += u * ux; p[b + 1] += u * uy; const v = p[b + 3] * ux + p[b + 4] * uy; if (v < 0) { p[b + 3] -= v * ux * 1.2; p[b + 4] -= v * uy * 1.2; } }
      }
      if (st.hand > 0.05 || st.told) { const u = x * ux + y * uy; if (u < back && !st.told) { p[b] += (back - u) * ux; p[b + 1] += (back - u) * uy; }
        const w = x * off[0] + y * off[1] + (ux ? plate.tall : plate.wide) / 2 + 6;
        if (w < 0 && !st.told) { p[b] -= w * off[0]; p[b + 1] -= w * off[1]; } }
      if (calm && tipped && mode[i] === TILT_FREE && i !== RED && z < 1 - 0.5 * D && !spill) { feel(x, y); if (s > 0.3) claim(st, i, downX, downY, 15); }
    }

    if (c.close) for (let e = 0; e < n; e++) {
      const i = alive[e], k2 = own[i];
      if (mode[i] === TILT_IN && !st.sent[i] && st.since[i] > 0.7 && i !== RED) {
        /* no way through: out, over the plate, and in again */
        st.sent[i] = 1; st.since[i] = 0;
        if (p[i * S + 2] < 0.9) p[i * S + 5] = hop;
      }
      if (st.sent[i] && k2 >= 0 && (p[i * S] - slots[k2 * 2]) ** 2 + (p[i * S + 1] - slots[k2 * 2 + 1]) ** 2 < 0.4) { st.sent[i] = 0; st.since[i] = 0.4; }
    }

    /* ---- the wave has passed: empty places send for somebody ---- */
    if (c.close && calm && st.lying < C && !touch.down && Math.round(t / TILT_DT) % 6 === 0) {
      let sent = 0;
      for (let k2 = 0; k2 < C && sent < 24; k2++) {
        if (got[k2] >= 0 || (k2 === R && (c.last < 1 || st.lying < (C - 1) * 0.97))) continue;
        let best = -1, d0 = 1e9;
        if (k2 === R) best = RED;
        else for (let i = 0; i < N - 1; i++) {
          if (mode[i] !== TILT_FREE) continue;
          const d = (p[i * S] - slots[k2 * 2]) ** 2 + (p[i * S + 1] - slots[k2 * 2 + 1]) ** 2;
          if (d < d0) { d0 = d; best = i; }
        }
        if (best < 0) {
          for (let i = 0; i < N - 1 && best < 0; i++) if (mode[i] === TILT_GONE) best = i;
        }
        if (best < 0) break;
        if (mode[best] === TILT_GONE) {
          /* in from the side that is out of the picture, aslant */
          const b = best * S, u = slots[k2 * 2] * ux + slots[k2 * 2 + 1] * uy - run * (0.1 + 0.2 * hash(k2, o.seed, 51)), v = ux ? -plate.tall * 0.56 - 3 : plate.wide * 0.58 + 3;
          p[b] = u * ux + v * off[0]; p[b + 1] = u * uy + v * off[1]; p[b + 2] = 1; p[b + 3] = (slots[k2 * 2] - p[b]) * 3; p[b + 4] = (slots[k2 * 2 + 1] - p[b + 1]) * 3; p[b + 5] = 0;
        }
        const from = mode[best];
        mode[best] = TILT_IN; own[best] = k2; got[k2] = best; st.since[best] = 0;
        st.sent[best] = from !== TILT_GONE && p[best * S + 2] < 0.7 && joined(p[best * S], p[best * S + 1], slots[k2 * 2], slots[k2 * 2 + 1]) ? 0 : 1;
        if (st.sent[best] && p[best * S + 2] < 0.9) p[best * S + 5] = hop;
        sent++;
      }
      /* who is still about has no place: over the edge with it */
      if (!st.hand || st.hand < 0.3) for (let e = 0; e < n; e++) if (mode[alive[e]] === TILT_FREE && alive[e] !== RED && !st.sent[alive[e]] && sent < 24) { const b = alive[e] * S; st.sent[alive[e]] = 1; if (p[b + 2] < 0.9) p[b + 5] = hop; }
    }
  }
  /** The six nearest neighbours of every ball, as steps from its middle: what it will see of them in itself. */
  const wideCell = 3.3, W2 = Math.ceil((2 * X1) / wideCell) + 3, H2 = Math.ceil((2 * Y1) / wideCell) + 3, head = new Int32Array(W2 * H2), next = new Int32Array(N), dist = new Float32Array(6), pickd = new Int32Array(6);
  function around(st: TiltState, out: Float32Array) {
    const { p, mode } = st;
    head.fill(-1);
    for (let i = 0; i < N; i++) {
      if (mode[i] === TILT_GONE) continue;
      const a = Math.floor((p[i * S] + X1) / wideCell) + 1, b = Math.floor((p[i * S + 1] + Y1) / wideCell) + 1;
      if (a < 1 || b < 1 || a >= W2 - 1 || b >= H2 - 1) { where[i] = -1; continue; }
      where[i] = b * W2 + a; next[i] = head[where[i]]; head[where[i]] = i;
    }
    for (let i = 0; i < N; i++) {
      if (mode[i] === TILT_GONE || where[i] < 0) continue;
      const x = p[i * S], y = p[i * S + 1], z = p[i * S + 2];
      let n = 0;
      for (let r = -1; r <= 1; r++) for (let q = -1; q <= 1; q++) for (let j = head[where[i] + r * W2 + q]; j >= 0; j = next[j]) {
        if (j === i) continue;
        const dx = p[j * S] - x, dy = p[j * S + 1] - y, dz = p[j * S + 2] - z, d = dx * dx + dy * dy + dz * dz;
        if (d > 12 || (n === 6 && d >= dist[5])) continue;
        let k = n < 6 ? n++ : 5;
        while (k > 0 && dist[k - 1] > d) { dist[k] = dist[k - 1]; pickd[k] = pickd[k - 1]; k--; }
        dist[k] = d; pickd[k] = j;
      }
      for (let k = 0; k < 6; k++) {
        const e = i * 20 + k * 3;
        if (k < n) { const j = pickd[k] * S; out[e] = p[j] - x; out[e + 1] = p[j + 1] - y; out[e + 2] = p[j + 2] - z; }
        else { out[e] = 0; out[e + 1] = 0; out[e + 2] = -40; }
      }
    }
  }
  return { init, advance, clone, around, pocket: (x: number, y: number) => deep(x, y) > 0.6, RED, G, floor };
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

/* ================================================================================= pieces/tilt */

/**
 * Tilt: a plate with a word milled into it, and more loose steel balls than the word can hold. The plate tips, they
 * roll across, drop in, lie row beside row; the rest runs over the edge. One place stays empty until the red one comes.
 */
const tiltParams = {
  text: text('FULL', '文字', { max: 40, multiline: true, hint: '可換行；留空就只銑一個圓' }),
  font: font('900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  size: num(1, '鋼珠大小', { min: 0.7, max: 2.5, step: 0.05, unit: '×', hint: '筆畫裡會排進整數排：1 是四排，2 是兩排' }),
  spare: num(0.45, '多出來的鋼珠', { min: 0.05, max: 0.9, hint: '裝滿字之後，還有多少會滾出板外' }),
  steel: color('#d6d7d8', '鋼珠顏色'),
  last: color('#f0240a', '最後一顆的顏色'),
  ground: color('#f4f4f2', '底板', { clear: true }),
  depth: num(0.9, '刻槽深度', { min: 0.6, max: 1.3, unit: '珠', hint: '越淺，鋼珠露出越多，也越容易被搖出來' }),
  weight: num(1, '重力', { min: 0.5, max: 1.6, unit: '×' }),
  bounce: num(0.4, '回彈', { min: 0, max: 0.8, hint: '0 像鉛，0.8 會跳很久' }),
  strike: num(7, '退場敲擊', { min: 2, max: 20, step: 0.5, hint: '從底下敲那一下，鋼珠跳多高' }),
  polish: num(0.95, '拋光', { min: 0, max: 1, hint: '1 是鏡面，0 是噴砂' }),
  light: num(-35, '燈的方向', { min: -90, max: 90, step: 1, unit: '°' }),
};

function tiltScore(): Score {
  const go = 0.5, back = 1.72, red = 3.66, home = 5.02, hold = 6.6, hit = hold + 0.3, end = 8.5;
  return {
    tracks: {
      along: { label: '順向傾斜', count: 1, unit: '°', keys: [
        { t: 0, v: -6, e: curves.swing }, { t: go - 0.05, v: -9, e: [0.5, 0, 0.3, 1] }, { t: go + 0.35, v: 10.5, e: 'linear' }, { t: back, v: 11.5, e: curves.swing }, { t: back + 0.5, v: -4, e: [0.5, 0, 0.4, 1] }, { t: back + 1.2, v: 0.9, e: curves.swing }, { t: red, v: 0, e: 'linear' },
        { t: hold, v: 0, e: curves.swing }, { t: hit - 0.02, v: 4.5, e: [0.2, 0.6, 0.3, 1] }, { t: hit + 0.22, v: -13, e: 'linear' }, { t: end - 0.6, v: -13, e: curves.swing }, { t: end, v: -6 },
      ] },
      across: { label: '側向傾斜', count: 1, unit: '°', keys: [{ t: 0, v: 0, e: curves.swing }, { t: go + 0.5, v: -1.2, e: curves.swing }, { t: back, v: 1.8, e: curves.swing }, { t: back + 0.9, v: 0, e: 'linear' }, { t: hit + 0.2, v: 0, e: curves.swing }, { t: hit + 0.8, v: 3, e: curves.swing }, { t: end, v: 0 }] },
      last: { label: '紅珠走位', count: 1, keys: [{ t: red, v: 0, e: [0.3, 0.2, 0.5, 0.96] }, { t: home - 0.36, v: 0.98, e: curves.swing }, { t: home - 0.2, v: 0.973, e: [0.5, 0, 0.8, 0.6] }, { t: home, v: 1 }] },
      knock: { label: '敲擊', count: 1, keys: [{ t: hit - 0.01, v: 0, e: 'linear' }, { t: hit, v: 1 }] },
      rate: { label: '時間快慢', count: 1, unit: '×', keys: [{ t: hit + 0.02, v: 1, e: [0.2, 0.6, 0.3, 1] }, { t: hit + 0.12, v: 0.28, e: 'linear' }, { t: hit + 0.42, v: 0.3, e: curves.swing }, { t: hit + 0.66, v: 1 }] },
      gather: { label: '滾回原位', count: 1, keys: [{ t: hit + 0.5, v: 0, e: [0.35, 0, 0.6, 0.9] }, { t: end - 0.03, v: 1 }] },
      camera: { label: '鏡頭', count: 1, keys: [{ t: 0, v: 0, e: curves.swing }, { t: red, v: 0.55, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 }] },
      lamp: { label: '燈位', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: red, v: 0.2, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: 0 }] },
    },
    marks: [{ t: go, label: '傾倒' }, { t: back, label: '回正' }, { t: home, label: '補滿' }, { t: hit, label: '敲擊' }],
    hold,
    end,
  };
}

/** The red one lies in its place. */
const tiltFallen = (s: Score) => { const k = s.tracks.last.keys; return k[k.length - 1].t + 0.1; };
/** The moment the plate is struck. */
const tiltHit = (s: Score) => { const k = s.tracks.knock.keys; return k[k.length - 1].t; };
/** Height of the camera above the plate: sine of its angle. 70 mm on full frame. */
const TILT_LIFT = 0.9, TILT_FAR = 1.94;
const tiltSlots = ['corner', 'ball', 'go', 'turned', 'n0', 'n1', 'n2', 'n3', 'n4'] as const;
type V3 = [number, number, number];
const tiltDot = (a: readonly number[], b: readonly number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const tiltCross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const tiltUnit = (a: V3): V3 => { const l = Math.sqrt(tiltDot(a, a)); return [a[0] / l, a[1] / l, a[2] / l]; };

function tiltMount(host: Host<Values<typeof tiltParams>>): Renderer {
  const g = new GL(host.canvas()), { gl } = g;
  const dusk = g.program(tiltShadeVert, tiltShadeFrag), board = g.program(quadVert, tiltPlateFrag), steel = g.program(tiltBallVert, tiltBallFrag);
  const shade = g.target(8, 8);
  const relief: Tex = { tex: gl.createTexture()!, width: 1, height: 1 };
  let plate: TiltPlate, world: ReturnType<typeof tiltWorld> | null = null, sim: Sim<TiltState> | null = null, key = '', built = 0, leaving = true, reach = 0;
  let balls: Mesh | null = null, shadows: Mesh | null = null, order = new Float64Array(0), data: Record<string, Float32Array> = {}, low = new Float32Array(0), beside = new Float32Array(0);

  function lay() {
    const o = host.opts;
    plate = tiltPlate(host.width, host.height, { text: o.text, font: o.font, size: o.size, spare: o.spare, seed: o.seed, lift: TILT_LIFT });
    built++;
    /* struck, the word flies higher than the picture is: how far does the camera have to look up? */
    let top = -1e9, side = 0;
    for (let i = 0; i < plate.count; i++) { top = Math.max(top, plate.slots[i * 2 + 1]); side = Math.max(side, plate.slots[i * 2]); }
    reach = TILT_LIFT * top + (plate.way[0] ? side * 0.22 : 0) + 1.5 - (plate.tall * TILT_LIFT) / 2;
    gl.bindTexture(gl.TEXTURE_2D, relief.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, plate.gw, plate.gh, 0, gl.RED, gl.FLOAT, plate.depth);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    const N = plate.total, corner = { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) };
    data = {};
    for (const s of tiltSlots.slice(1)) data[s] = new Float32Array(N * 4);
    low = new Float32Array(N * 4); order = new Float64Array(N); beside = new Float32Array(N * 20);
    balls?.dispose();
    shadows?.dispose();
    balls = g.mesh(Object.fromEntries([['corner', corner], ...tiltSlots.slice(1).map((s) => [s, { size: 4, data: data[s], instanced: true }])]), tiltSlots);
    shadows = g.mesh({ corner, ball: { size: 4, data: low, instanced: true }, go: { size: 4, data: data.go, instanced: true } }, ['corner', 'ball', 'go']);
  }

  function wake() {
    const o = host.opts, s = host.score, rad = Math.PI / 180;
    const k = JSON.stringify([built, o.depth, o.bounce, o.weight, o.strike, o.seed, s.hold, s.end, s.tracks]);
    if (k === key && sim) return;
    key = k;
    const back = s.marks?.[1]?.t ?? 1.72, clip = (t: number) => (leaving ? t : Math.min(t, s.hold - 1e-3));
    /* The score, read off once 120 times a second: the simulation asks for it at every step. */
    const names = ['along', 'across', 'last', 'rate', 'gather'] as const, rows = Math.ceil(s.end * 120) + 2, hit = tiltHit(s);
    const table = names.map((name) => Float32Array.from({ length: rows }, (_, k2) => at(s, name, k2 / 120)));
    world = tiltWorld({
      plate, depth: o.depth, bounce: o.bounce, weight: o.weight, strike: o.strike, seed: o.seed,
      cue: (time) => {
        const t = clip(time), f = clamp(t * 120, 0, rows - 1.001), n = Math.floor(f), m = f - n, v = (q: number) => table[q][n] * (1 - m) + table[q][n + 1] * m;
        return { along: v(0) * rad, across: v(1) * rad, last: v(2), rate: v(3), gather: v(4), knock: t >= hit ? 1 : 0, left: s.end - 0.17 - t, close: t > back + 0.32 };
      },
    });
    sim = new Sim<TiltState>({ dt: TILT_DT, every: 40, init: world.init, clone: world.clone, advance: world.advance }, host.input);
  }

  const smooth = (x: number) => { x = clamp(x); return x * x * (3 - 2 * x); };
  /** The camera and the lamps as the plate finds them: it is the plate that tilts, they stay where they are. */
  /** The last ball has dropped in, x seconds ago: the plate gives by a hair and comes back. */
  const answer = (x: number) => (x > 0 && x < 1.1 ? Math.exp(-x * 5.5) * Math.sin(x * 24) : 0);
  function pose(st: TiltState, t: number) {
    const s = host.score, v = at(s, 'camera', t), hit = tiltHit(s), since = t - hit;
    const thud = (x: number, size: number) => (x > 0 && x < 0.8 ? size * Math.exp(-x * 9) * Math.sin(x * 46) : 0), fallen = tiltFallen(s);
    const jolt = thud(since, 1) + thud(t - fallen, 0.4);
    const g = plate.count - 1, nod = 0.024 * answer(t - fallen), tx = st.tx + (nod * plate.slots[g * 2] * 2) / plate.wide, ty = st.ty + (nod * plate.slots[g * 2 + 1] * 2) / plate.tall;
    const rise = smooth(since / 0.3) * (1 - smooth((t - hit - 0.55) / (s.end - hit - 0.75)));
    const room = clamp(reach + host.opts.strike * 0.62, 0, plate.tall * 0.3);
    const cx = Math.cos(tx), sx = Math.sin(tx), cy = Math.cos(ty), sy = Math.sin(ty);
    const ex: V3 = [cx, 0, -sx], ey = tiltUnit([-sx * sy * 0, cy, -sy]), ez = tiltUnit(tiltCross(ex, ey)), ey2 = tiltCross(ez, ex);
    const into = (a: V3): V3 => [tiltDot(a, ex), tiltDot(a, ey2), tiltDot(a, ez)];
    const far = TILT_FAR * Math.max(plate.wide, plate.tall * TILT_LIFT), el = Math.asin(TILT_LIFT) + 0.05 * (v - 0.5) - (rise * room * 0.55) / far, yaw = 0.05 - 0.10 * v, ce = Math.cos(el), se = Math.sin(el);
    const e0 = el + (rise * room * 0.55) / far, f0: V3 = [-Math.sin(yaw) * Math.cos(e0), Math.cos(yaw) * Math.cos(e0), -Math.sin(e0)];
    const f: V3 = [-Math.sin(yaw) * ce, Math.cos(yaw) * ce, -se], r: V3 = [Math.cos(yaw), Math.sin(yaw), 0], u = tiltCross(r, f);
    const eye: V3 = [-f0[0] * far, -f0[1] * far, -f0[2] * far - jolt * far * 0.014];
    const zoom = (far / (plate.tall * TILT_LIFT * 0.5)) * ((1.0 + 0.012 * v) / (1.0 + (rise * room) / (plate.tall * TILT_LIFT)));
    return { eye: into(eye), camF: into(f), camR: into(r), camU: into(u), lens: [zoom * (plate.tall * TILT_LIFT) / plate.wide, zoom], toWorld: [ex[0], ex[1], ex[2], ey2[0], ey2[1], ey2[2], ez[0], ez[1], ez[2]], into, far };
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!world || ['*', 'size', 'font', 'text', 'seed', 'spare'].some((k) => changed.has(k))) lay();
      return plate.glyphs;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, quality }) {
      const { opts: o, score: s } = host;
      wake();
      // Past the hold either the way out is played or a visitor's take goes on: two different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold); }
      const st = sim!.at(clock), show = Math.min(t, leaving ? s.end : s.hold), H = g.canvas.height;
      const rate = at(s, 'rate', show), lead = (clock - Math.floor(clock / TILT_DT + 1e-6) * TILT_DT) * rate, open = rate / 150;
      const cam = pose(st, show), a = (o.light * Math.PI) / 180, drift = at(s, 'lamp', show);
      const L0 = tiltUnit([Math.sin(a) * 0.95, Math.cos(a) * 0.72, 1.25]), toLight = cam.into(L0);
      const px = (plate.tall * TILT_LIFT) / H, { floor, RED } = world!, N = plate.total, p = st.p, S = TILT_STRIDE;

      /* furthest away first, so that nearer ones lie over them */
      let n = 0;
      for (let i = 0; i < N; i++) {
        if (st.mode[i] === TILT_GONE) continue;
        const b = i * S, x = p[b] - cam.eye[0], y = p[b + 1] - cam.eye[1], z = p[b + 2] - cam.eye[2];
        const far = x * cam.camF[0] + y * cam.camF[1] + z * cam.camF[2], u = (x * cam.camR[0] + y * cam.camR[1] + z * cam.camR[2]) / far * cam.lens[0];
        if (Math.abs(u) > 1.12) continue;
        order[n++] = Math.round((4 * cam.far - far) * 4096) * 4096 + i;
      }
      const seen = order.subarray(0, n).sort();
      world!.around(st, beside);
      const { ball, go, turned } = data;
      let red = [0, 0, -99], shown = 0;
      const fallen = st.mode[RED] === TILT_LIES ? tiltFallen(s) : 1e9;
      for (let k = 0; k < n; k++) {
        const i = seen[k] % 4096, b = i * S, e = k * 4;
        ball[e] = p[b] + p[b + 3] * lead; ball[e + 1] = p[b + 1] + p[b + 4] * lead; ball[e + 2] = p[b + 2] + p[b + 5] * lead + (i === RED ? TILT_RED - 1 : 0); ball[e + 3] = i === RED ? TILT_RED : 0;
        const v = Math.sqrt(p[b + 3] ** 2 + p[b + 4] ** 2 + p[b + 5] ** 2) * open, f = v > 3.6 ? (open * 3.6) / v : open;
        go[e] = p[b + 3] * f; go[e + 1] = p[b + 4] * f; go[e + 2] = p[b + 5] * f;
        for (let q = 0; q < 4; q++) turned[e + q] = p[b + 6 + q];
        for (let j = 0; j < 5; j++) { const to = data[`n${j}`]; for (let q = 0; q < 4; q++) to[e + q] = beside[i * 20 + j * 4 + q]; }
        if (st.mode[i] === TILT_LIES && show > fallen && show < fallen + 1.4) {
          /* and the knock runs through all the others */
          const d = Math.hypot(p[b] - p[RED * S], p[b + 1] - p[RED * S + 1]) / plate.wide, x = show - fallen - d * 0.42;
          if (x > 0 && i !== RED) ball[e + 2] += (0.85 / (1 + d * 1.5)) * Math.exp(-x * 9) * Math.abs(Math.sin(x * 17));
        }
        const z = ball[e + 2];
        low[e] = ball[e]; low[e + 1] = ball[e + 1]; low[e + 2] = z; low[e + 3] = z < floor + 0.45 || world!.pocket(p[b], p[b + 1]) ? o.depth : 0;
        if (i === RED) { red = [ball[e], ball[e + 1], z]; shown = z > -2 ? 1 : 0; }
      }
      for (const name of tiltSlots.slice(1)) balls!.update(name, data[name]);
      shadows!.update('ball', low);
      shadows!.update('go', go);

      /* ---- what the balls take from the plate ---- */
      const x0 = -plate.wide * 0.55 - 6, x1 = plate.right + 1, y0 = plate.near - 1, y1 = plate.tall * 0.6 + 6;   // at the far side the camera sees further
      const field = [(x0 + x1) / 2, (y0 + y1) / 2, (x1 - x0) / 2, (y1 - y0) / 2], fine = clamp(0.62 / px, 1.6, 5) * (quality > 0.6 ? 1 : 0.8);
      g.resize(shade, Math.round(field[2] * 2 * fine), Math.round(field[3] * 2 * fine));
      gl.disable(gl.DEPTH_TEST);
      g.begin(shade, [1, 1, 1, 1]);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
      dusk.use({ field, toLight });
      g.draw(shadows!, gl.TRIANGLE_STRIP, n);
      g.blend('off');

      /* ---- the plate, then the balls ---- */
      const [gr, gg, gb, ga] = linear(o.ground), paint = linear(o.last).slice(0, 3), metal = linear(o.steel).slice(0, 3), bare = ga < 0.5;
      const ground = bare ? [0.9, 0.9, 0.89] : [gr, gg, gb], dark = Math.max(...ground) < 0.2;
      const look = {
        shade, relief, field, map: [0, 0, plate.gw / plate.fine / 2, plate.gh / plate.fine / 2], slab: [plate.right, plate.near, 3.4, 17],
        eye: cam.eye, camR: cam.camR, camU: cam.camU, camF: cam.camF, lens: cam.lens, px, toLight, ground, floorColor: ground.map((c) => c * (dark ? 0.6 : 0.93)),
        deepest: o.depth, bare: bare ? 1 : 0, flat_: (toLight[2] / L0[2]) ** 0.8, rouge: [...red, shown], paint, metal, polish: o.polish, seat: [plate.slots[plate.count * 2 - 2], plate.slots[plate.count * 2 - 1]],
        toWorld: cam.toWorld, reachUp: 0.55 / Math.max(plate.wide, plate.tall),
        keyBox: [Math.sin(a) * 1.0 + 0.22 * drift, 0.62 * Math.cos(a) + 0.02, 0.74, 0.58], strip: [1.45 - 0.3 * drift, 0.1, 0.10, 1.1], front: [0.2, -2.6, 1.6, 0.5], power: [2.6, 0.95, 0.5],
        many: quality > 0.75 ? 7 : quality > 0.45 ? 3 : 2,
      };
      g.begin(null);
      board.use(look);
      g.draw();
      g.blend('over');
      steel.use(look);
      g.draw(balls!, gl.TRIANGLE_STRIP, n);
      g.blend('off');
    },
    dispose() { gl.deleteTexture(relief.tex); g.dispose(); },
  };
}

const tilt = define({
  id: 'tilt',
  params: tiltParams,
  score: tiltScore,
  mount: tiltMount,
  poster: 0.8,
  ratio: 0.5,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3.2,
  say: (o) => o.text.replace(/\s+/g, ' ').trim(),
});

export type TiltOptions = NonNullable<Parameters<typeof tilt>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { tilt };
