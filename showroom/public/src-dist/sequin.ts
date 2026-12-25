/**
 * 亮片  Sequin
 * 兩千多片雙面圓片，一撫全部翻亮，再撫回去，只有字留在亮面。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { sequin } from './sequin';
 *   const piece = sequin('#stage', { text: 'FLIP' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 sequin.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={sequin} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.67:1。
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
 * 軌道　up 第一撫、down 第二撫、gust 下方來風、home 歸位、lamp 主燈移動、strip 條燈掃過、camera 鏡頭距離、orbit 鏡頭側移
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 二到五個粗體字最清楚。字多或筆畫細時亮片會自動變小，整面最多約六千片。
 * · 底板的顏色只在亮片掀起時露出來：平常是字下緣的一條細線，起風時是整面。
 * · 拖曳就是用手撫：往鱗片方向撫會翻亮，反方向翻暗；太慢只掀到一半，放手就落回去。
 * · 字也撫得掉。每一下都會錄進時間軸，循環時回到原本的演出。
 * · 拋光設 0 是霧面烤漆，配純白亮面就是翻牌顯示器；設 1 每片都照得出棚燈。
 *
 * 選項
 *   text         'FLIP'                文字，最多 40 字          文字：可換行；直幅時拉丁字會轉成直排
 *   font         字重與字體名稱                                  字體
 *                '900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   size         1                     0.6–2 ×                   亮片大小：筆畫太細時會自動縮小，字才認得出來
 *   face         '#e9e9e6'             顏色                      亮面顏色
 *   back         '#0a0a0a'             顏色                      暗面顏色
 *   panel        '#f0240a'             顏色                      底板顏色：只在亮片掀起時看得到
 *   polish       0.85                  0–1                       拋光：1 = 鏡面，0 = 霧面
 *   disorder     0.7                   0–1                       參差：每片歪斜的程度；越高越閃，越低越像一整面鏡子
 *   weight       1                     0.4–2.5 ×                 重量：輕的翻得快，重的慢
 *   bounce       0.45                  0–0.8                     碰撞回彈：翻到底之後還會跳幾下
 *   nap          60                    30–150 °                  鱗片方向：翻面時朝哪邊；90 = 由下往上
 *   light        0                     -1–1                      燈位：左右移動棚燈，反射跟著走
 *   breath       0.5                   0–1.5                     布面起伏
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

/* ========================================================================= pieces/sequin/field */

/**
 * The wall of discs: where every disc is hinged, which ones belong to the word, and how each of them moves.
 * One unit is the distance between two neighbours in a row, so nothing here knows how large the canvas is.
 */

/** Radius of a disc, distance from its hinge to its centre, distance between rows, gap to the panel behind. */
const SEQUIN_R = 0.655;
const SEQUIN_ARM = 0.385;
const SEQUIN_ROW = Math.sqrt(3) / 2;
const SEQUIN_DEEP = 0.42;
/** Resting on its neighbours a disc never lies quite flat, radians. */
const SEQUIN_LEAN = 0.165;
const SEQUIN_DT = 1 / 240;
/** Most discs one wall carries. */
const MOST = 6200;

interface SequinField {
  count: number;
  /** Stage in units, and pixels per unit. */
  wide: number;
  tall: number;
  unit: number;
  /** Direction a disc points in when it is turned over, and the hinge line. */
  nap: [number, number];
  axis: [number, number];
  /** Per disc: hinge. */
  x: Float32Array;
  y: Float32Array;
  /** Per disc: part of the word? */
  ink: Uint8Array;
  /** Per disc: the four neighbours in the rows beside it (up left, up right, down left, down right), or itself. */
  near: Int32Array;
  /** Place of every disc in a grid the shader can look things up in. */
  cell: Int32Array;
  cols: number;
  rows: number;
  /** Row and column of the grid that sit at the middle of the stage. */
  col0: number;
  row0: number;
}

interface Setting { size: number; turned: boolean; blocks: { block: TextBlock; x: number; y: number }[] }

/** Lines share one size and are as large as the stage allows. On a tall stage a Latin word runs upwards, Chinese is stacked. */
function setText(source: string, font: string, W: number, H: number): Setting | null {
  const text = source.trim();
  if (!text) return null;
  const ways: { lines: string[]; turned: boolean }[] = [];
  const given = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (given.length > 1) ways.push({ lines: given, turned: false });
  else {
    const chars = graphemes(text);
    const loose = chars.some(isCjk);
    const parts = loose ? chars.filter((c) => c.trim()) : text.split(/\s+/);
    for (let rows = 1; rows <= Math.min(7, parts.length); rows++) {
      const lines: string[] = [];
      const total = parts.reduce((a, q) => a + graphemes(q).length, 0);
      let used = 0, line: string[] = [];
      parts.forEach((q, i) => {
        line.push(q);
        used += graphemes(q).length;
        const left = parts.length - 1 - i;
        if ((used >= (total * (lines.length + 1)) / rows - 0.5 || left === rows - lines.length - 1) && lines.length < rows - 1) { lines.push(line.join(loose ? '' : ' ')); line = []; }
      });
      if (line.length) lines.push(line.join(loose ? '' : ' '));
      ways.push({ lines, turned: false });
      if (!loose && H > W * 1.15 && rows < 4) ways.push({ lines, turned: true });
    }
  }
  const P = 100;
  const ctx = measurer(font, P);
  let best: Setting | null = null, score = 0;
  for (const way of ways) {
    const set = way.lines.map((l) => {
      const block = layoutText(l, { font, size: P, tracking: 0.012 });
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
    const w = Math.max(...set.map((q) => q.r - q.l));
    const gap = P * 0.15;
    const h = set.reduce((a, q) => a + q.up + q.down, 0) + gap * (set.length - 1);
    const [bw, bh] = way.turned ? [H, W] : [W, H];
    const k = Math.min((bw * 0.9) / w, (bh * (set.length > 1 ? 0.84 : 0.8)) / h);
    // Chinese in even rows; a longer line in the middle looks like an accident.
    const long = way.lines.map((l) => l.length), uneven = way.lines.some((l) => isCjk(l[0])) && long.some((n) => n > long[0]);
    const worth = k * (way.turned ? 0.8 : 1) * (uneven ? 0.75 : 1);
    if (worth <= score * 1.02) continue;
    score = worth;
    let y = -h / 2;
    best = {
      size: P * k, turned: way.turned,
      blocks: set.map((q) => {
        const at = { block: q.block, x: -(q.l + q.r) / 2, y: y + q.up };
        y += q.up + q.down + gap;
        return at;
      }),
    };
  }
  return best;
}

function sequinField(text: string, font: string, W: number, H: number, size: number, napDegrees: number): SequinField {
  const set = setText(text, font, W, H);
  /** The word painted at `k` pixels per CSS pixel, middle of the stage in the middle. */
  const paint = (k: number) => {
    const c = document.createElement('canvas');
    c.width = Math.max(2, Math.ceil(W * k));
    c.height = Math.max(2, Math.ceil(H * k));
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    if (set) {
      ctx.translate(c.width / 2, c.height / 2);
      if (set.turned) ctx.rotate(-Math.PI / 2);
      ctx.scale((k * set.size) / 100, (k * set.size) / 100);
      ctx.font = fontAt(font, 100);
      for (const b of set.blocks) for (const q of b.block.glyphs) ctx.fillText(q.ch, b.x + q.x, b.y);
    }
    const rgba = ctx.getImageData(0, 0, c.width, c.height).data;
    const data = new Uint8ClampedArray(c.width * c.height);
    for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
    return { data, width: c.width, height: c.height };
  };
  /* How thick are the strokes? Thin ones need smaller discs, or the word falls apart. */
  const rough = Math.min(1, 420 / Math.max(W, H));
  const probe = paint(rough);
  const sd = distanceField(probe);
  const ridge: number[] = [];
  for (let y = 1; y < probe.height - 1; y++) for (let x = 1; x < probe.width - 1; x++) {
    const i = y * probe.width + x, d = -sd[i];
    if (d > 0.7 && ((d >= -sd[i - 1] && d >= -sd[i + 1]) || (d >= -sd[i - probe.width] && d >= -sd[i + probe.width]))) ridge.push(d);
  }
  ridge.sort((a, b) => a - b);
  const stem = ridge.length ? (2 * ridge[Math.floor(ridge.length * 0.6)]) / rough : 1e9;
  const area = W * H * 1.16;
  const unit = Math.max(Math.sqrt(area / SEQUIN_ROW / MOST), Math.min(Math.sqrt(area / SEQUIN_ROW / 2700) * size, stem / 3.6));

  const wide = W / unit, tall = H / unit;
  const a = (napDegrees * Math.PI) / 180;
  const nap: [number, number] = [Math.cos(a), Math.sin(a)], axis: [number, number] = [Math.sin(a), -Math.cos(a)];
  const halfX = wide * 0.535 + 1, halfY = tall * 0.535 + 1;
  const reach = (v: [number, number]) => Math.abs(v[0]) * halfX + Math.abs(v[1]) * halfY;
  const col0 = Math.ceil(reach(axis)) + 2, row0 = Math.ceil(reach(nap) / SEQUIN_ROW) + 2;
  const cols = col0 * 2 + 2, rows = row0 * 2 + 1;
  const index = new Int32Array(cols * rows).fill(-1);
  const xs: number[] = [], ys: number[] = [], cells: number[] = [];
  // From the top of the nap downwards: at rest the upper rows lie over the lower ones, so they are drawn first.
  for (let r = rows - 1; r >= 0; r--) for (let c = 0; c < cols; c++) {
    const u = c - col0 + (r & 1 ? 0.5 : 0), v = (r - row0) * SEQUIN_ROW;
    const x = u * axis[0] + v * nap[0], y = u * axis[1] + v * nap[1];
    if (Math.abs(x) > halfX || Math.abs(y) > halfY) continue;
    index[r * cols + c] = xs.length;
    xs.push(x); ys.push(y); cells.push(r * cols + c);
  }
  const count = xs.length;
  const near = new Int32Array(count * 4);
  const ink = new Uint8Array(count);
  const k = Math.min(1, 5 / unit) * Math.min(1, 1800 / Math.max(W, H)), art = paint(k), px = unit * k;
  const at = (x: number, y: number) => {
    const X = Math.floor(art.width / 2 + x * px), Y = Math.floor(art.height / 2 - y * px);
    return X < 0 || Y < 0 || X >= art.width || Y >= art.height ? 0 : art.data[Y * art.width + X];
  };
  for (let i = 0; i < count; i++) {
    const r = Math.floor(cells[i] / cols), c = cells[i] % cols, odd = r & 1;
    [[1, odd - 1], [1, odd], [-1, odd - 1], [-1, odd]].forEach(([dr, dc], e) => {
      const R = r + dr, C = c + dc;
      const j = R < 0 || R >= rows || C < 0 || C >= cols ? -1 : index[R * cols + C];
      near[i * 4 + e] = j < 0 ? i : j;
    });
    // A disc belongs to the word when more than half of what it covers, once turned over, is ink.
    const x = xs[i] + nap[0] * SEQUIN_ARM, y = ys[i] + nap[1] * SEQUIN_ARM;
    let sum = 0;
    for (let q = 0; q < 19; q++) {
      const d = q ? (q < 7 ? 0.25 : 0.5) : 0, w = q < 7 ? (q / 6) * 2 * Math.PI : ((q - 7) / 12) * 2 * Math.PI;
      sum += at(x + Math.cos(w) * d, y + Math.sin(w) * d);
    }
    ink[i] = sum > 19 * 127 ? 1 : 0;
  }
  return { count, wide, tall, unit, nap, axis, x: Float32Array.from(xs), y: Float32Array.from(ys), ink, near, cell: Int32Array.from(cells), cols, rows, col0, row0 };
}

/* ---- motion ---- */

interface SequinFeel { weight: number; bounce: number; disorder: number; seed: number }
/** What the score says at one moment: how far each stroke of the hand has come (0..1 crosses the stage), the draught from below, and how firmly every disc is led back to where the film began. */
interface SequinCue { up: number; down: number; gust: number; home: number }
interface SequinState {
  /** Angle: 0 = hanging, dark side out; π = turned over. And its speed. */
  a: Float32Array;
  v: Float32Array;
  /** The visitor's hand: where it is on the wall, its speed, how hard it presses. */
  hx: number;
  hy: number;
  hu: number;
  hv: number;
  press: number;
  down: boolean;
}

/** Direction of the hand's two strokes, degrees, and how far the front bends. */
const UP = 14, DOWN = 194;
/** Discs answer a stroke or a draught a little late, each by its own number of steps. */
const LAGS = 24;
/** Half the width of the ridge of discs under a resting hand; 1 crosses the stage. */
const GRIP = 0.042;

function sequinWorld(f: SequinField, feel: SequinFeel, cue: (t: number) => SequinCue, pick: (x: number, y: number, t: number) => [number, number]) {
  const { count: N } = f;
  const dt = SEQUIN_DT;
  const low = new Float32Array(N), high = new Float32Array(N), spring = new Float32Array(N), jump = new Float32Array(N), keep = new Float32Array(N);
  const c1 = new Float32Array(N), c2 = new Float32Array(N);
  const lag = new Uint8Array(N), late = new Uint8Array(N);
  const reach = Math.hypot(f.wide, f.tall) / 2;
  const front = (x: number, y: number, deg: number, seed: number) => {
    const a = (deg * Math.PI) / 180, u = (x * Math.cos(a) + y * Math.sin(a)) / reach, w = (y * Math.cos(a) - x * Math.sin(a)) / reach;
    // An arm swings, so the front is an arc; and fingers are not all the same length.
    return 0.5 + 0.5 * (u + 0.28 * w * w) - 0.012 * Math.cos(w * 11 + seed) - 0.009 * noise1(w * 9 + 4, seed);
  };
  for (let i = 0; i < N; i++) {
    const h = (k: number) => hash(i, feel.seed, k);
    const g = (h(1) + h(2) + h(3) - 1.5) / 1.5; // most are nearly straight, a few are not
    low[i] = Math.max(0.03, SEQUIN_LEAN + g * 0.19 * feel.disorder);
    high[i] = Math.PI - Math.max(0.03, SEQUIN_LEAN + ((h(4) + h(5) + h(6) - 1.5) / 1.5) * 0.19 * feel.disorder);
    spring[i] = (0.72 + 0.56 * h(7)) / feel.weight;
    jump[i] = 6.2 * Math.sqrt(spring[i]); // never enough to jump back over
    keep[i] = feel.bounce * (0.35 + 0.65 * h(8));
    c1[i] = front(f.x[i], f.y[i], UP, 1.3) + (h(9) - 0.5) * 0.03;
    c2[i] = front(f.x[i], f.y[i], DOWN, 4.1) + (h(10) - 0.5) * 0.03;
    // The draught climbs the wall in patches.
    const rise = f.y[i] / f.tall + 0.5;
    lag[i] = clamp(Math.round((rise * 0.62 + 0.22 * noise1(f.x[i] / f.tall * 3.1, 7) + 0.16 * h(11)) * (LAGS - 1)), 0, LAGS - 1);
    // Two in a hundred stick, and come loose a moment after everybody else.
    late[i] = !f.ink[i] && h(12) < 0.02 ? 1 + Math.floor(h(13) * 3) : 0;
  }
  /** Where a disc stands while the hand of the first stroke rests at `e` past it: behind the hand turned over, ahead of it not yet, under it half way. */
  const under = (i: number, e: number) => low[i] + (high[i] - low[i]) * smooth(-GRIP, GRIP, e);
  const first = new Float32Array(N), start = cue(0).up;
  for (let i = 0; i < N; i++) first[i] = under(i, start - c1[i]);
  const inch = 2 * reach;
  const ups = new Float64Array(4), upV = new Float64Array(4), downs = new Float64Array(4), downV = new Float64Array(4), gusts = new Float64Array(LAGS);
  const swift = 27 / Math.sqrt(feel.weight);
  const catchAt = (v: number) => (swift * v) / (Math.abs(v) + 0.75);
  /** A slow hand slips off a disc before it stands upright, and the disc falls back. */
  const slip = (want: number) => 1.02 + 0.95 * smooth(0.3, 0.52, Math.abs(want) / swift);
  const hold = 1 - Math.exp(-230 * dt);
  const palm = Math.min(f.wide, f.tall) * 0.13;

  return {
    low, high,
    init: (): SequinState => ({ a: first.slice(), v: new Float32Array(N), hx: 0, hy: 0, hu: 0, hv: 0, press: 0, down: false }),
    clone: (s: SequinState): SequinState => ({ ...s, a: s.a.slice(), v: s.v.slice() }),
    advance(s: SequinState, t: number, input: InputTrack) {
      for (let k = 0; k < 4; k++) {
        const q = t - k * 0.11, p = cue(q - dt), n = cue(q);
        ups[k] = n.up; upV[k] = (n.up - p.up) / dt;
        downs[k] = n.down; downV[k] = (n.down - p.down) / dt;
      }
      let blowing = false;
      for (let k = 0; k < LAGS; k++) { gusts[k] = cue(t - (k / LAGS) * 0.3).gust; blowing ||= gusts[k] > 0; }
      // The hand rests on the wall before it strokes.
      const rest = 1 - smooth(0.35, 0.9, Math.abs(upV[0])), home = cue(t).home;
      /* the visitor's hand */
      const touch = input.at(t);
      const from: [number, number] = [s.hx, s.hy];
      if (touch.down) {
        const [X, Y] = pick(touch.x, touch.y, t);
        if (!s.down) { s.hx = from[0] = X; s.hy = from[1] = Y; s.hu = s.hv = 0; }
        else {
          // Pointer events come 60 times a second, steps 240 times: glide between them.
          const nx = s.hx + (X - s.hx) * 0.22, ny = s.hy + (Y - s.hy) * 0.22;
          s.hu += ((nx - s.hx) / dt - s.hu) * 0.25;
          s.hv += ((ny - s.hy) / dt - s.hv) * 0.25;
          s.hx = nx; s.hy = ny;
        }
        s.press += (1 - s.press) * 0.12;
      } else {
        // Letting go does not stop a hand.
        s.hu *= 1 - 3.4 * dt; s.hv *= 1 - 3.4 * dt;
        s.hx += s.hu * dt; s.hy += s.hv * dt;
        s.press *= 1 - 5 * dt;
        if (s.press < 0.004) s.press = 0;
      }
      s.down = touch.down;
      const pace = Math.hypot(s.hu, s.hv);
      const active = s.press > 0.12 && pace > 0.5;
      const along = pace > 0 ? clamp(((s.hu * f.nap[0] + s.hv * f.nap[1]) / pace) * 1.7, -1, 1) : 0;
      const push = active ? catchAt((pace / inch) * along * 1.6) : 0;
      const limit = slip(push);
      const sx = s.hx - from[0], sy = s.hy - from[1], sl = sx * sx + sy * sy + 1e-9;

      const { a, v } = s;
      const drag = 1 - 2.6 * dt;
      for (let i = 0; i < N; i++) {
        let q = a[i], w = v[i];
        const g = gusts[lag[i]];
        if (w === 0 && g <= 0 && !active && home === 0) {
          // Asleep, unless a stroke is passing.
          const k = late[i];
          if (Math.abs(ups[k] - c1[i]) > 0.05 && Math.abs(downs[k] - c2[i]) > 0.05) continue;
        }
        const k = late[i];
        const e1 = ups[k] - c1[i], e2 = downs[k] - c2[i];
        if (e1 > -0.03 && e1 < 0.03 && upV[k] !== 0) {
          const want = catchAt(upV[k]);
          if (want > 0 ? q < slip(want) : q > 3.2 - slip(want)) w += (want - w) * hold;
        }
        if (e2 > -0.03 && e2 < 0.03 && downV[k] !== 0) {
          // What belongs to the word is sewn tighter: it lifts, and falls back.
          const want = -catchAt(downV[k]) * (f.ink[i] ? 0.34 : 1);
          if (want < 0 ? q > (f.ink[i] ? 2.55 : 1.2) : q < 1.95) w += (want - w) * hold;
        }
        if (active) {
          const px = f.x[i] - from[0], py = f.y[i] - from[1];
          const p = clamp((px * sx + py * sy) / sl), d = Math.hypot(px - sx * p, py - sy * p);
          const room = push > 0 ? limit - q : q - 3.2 + limit;
          if (room > 0 && d < palm * (0.72 + 0.28 * spring[i] * feel.weight)) {
            w += (push * (limit < 1.9 ? Math.min(1, room * 2.5) : 1) - w) * hold * Math.min(1, (1 - d / palm) * 3 + 0.25);
          }
        }
        const e0 = ups[0] - c1[i];
        if (rest > 0 && home === 0 && e0 > -GRIP && e0 < GRIP) {
          const want = under(i, e0);
          w += dt * rest * (2600 * (want - q) - 95 * w);
        }
        const sn = Math.sin(q), cs = Math.cos(q);
        // The thread holds a disc at either end, its weight pulls it down.
        w += dt * spring[i] * (1 - home) * (-84 * cs - 30 * sn);
        if (blowing && g > 0) {
          const flutter = 0.13 * Math.sin(t * (23 + 17 * spring[i]) + i * 2.4) + 0.1 * Math.sin(t * 9 + f.x[i] * 0.35 + f.y[i] * 0.22);
          w += dt * g * (900 * (1.42 + flutter - q) - 34 * w);
        }
        if (home > 0) {
          // Whatever a disc weighs and wherever the draught has left it, it is back before the film starts over.
          const pull = home * home * home;
          w += dt * pull * (2600 * (first[i] - q) - 95 * w);
        }
        w *= drag;
        q += w * dt;
        if (home >= 1) { q = first[i]; w = 0; }
        if (q < low[i]) { q = low[i]; w = w < -1.1 ? Math.min(-w * keep[i], jump[i]) : 0; }
        else if (q > high[i]) { q = high[i]; w = w > 1.1 ? Math.max(-w * keep[i], -jump[i]) : 0; }
        a[i] = q;
        v[i] = w;
      }
    },
  };
}

/* ======================================================================= pieces/sequin/shaders */

const f = (v: number) => v.toFixed(5);

/** Everything that has to agree on the size of a disc, the wall's own movement, and the studio around it. */
const shared = `
const float R = ${f(SEQUIN_R)}, ARM = ${f(SEQUIN_ARM)}, ROW = ${f(SEQUIN_ROW)}, DEEP = ${f(SEQUIN_DEEP)};
uniform vec3 eye;
uniform vec2 nap, axis, half_;   // half_ = half the stage, in units
uniform vec4 sway;               // phases of the slow waves in the cloth, and their height
uniform vec4 dent;               // where a hand presses: x, y, depth, radius
/* Height (z) and slope (xy) of the cloth. */
vec3 cloth(vec2 p) {
  float k = 1.0 / half_.y;
  vec2 k1 = vec2(1.15, 0.55) * k, k2 = vec2(-0.75, 1.75) * k, k3 = vec2(2.6, -1.3) * k;
  vec3 s = sin(vec3(dot(p, k1), dot(p, k2), dot(p, k3)) + sway.xyz), c = cos(vec3(dot(p, k1), dot(p, k2), dot(p, k3)) + sway.xyz);
  vec3 a = vec3(0.052, 0.024, 0.0095) * sway.w / k;
  vec3 h = vec3(k1 * a.x * c.x + k2 * a.y * c.y + k3 * a.z * c.z, dot(a, s));
  vec2 d = (p - dent.xy) / dent.w;
  float g = dent.z * exp(-dot(d, d));
  return h + vec3(2.0 * g * d / dent.w, -g);
}`;

const lamps = `
uniform vec4 lampA, lampB, lampC;  // centre and half size on the plane the lamps stand in, in half stages
uniform vec4 bulb;                 // a bare one: centre, radius, how bright
uniform vec4 power;                // how bright each of them is; w = distance of that plane
uniform vec3 panel, metal, dark;
float slab(float x, float h, float s) { return smoothstep(-s, s, x + h) * smoothstep(-s, s, h - x); }
float box(vec2 q, vec4 b, vec2 s) { return slab(q.x - b.x, b.z, s.x) * slab(q.y - b.y, b.w, s.y); }
/* What a mirror at p sees when it looks along r. s = how blurred it sees it. */
float studio(vec3 p, vec3 r, float s) {
  float far = power.w * half_.y / max(r.z, 0.05);
  vec2 q = p.xy + r.xy * far;
  q = vec2(q.x * 0.956 + q.y * 0.292, q.y * 0.956 - q.x * 0.292) / half_; // the stands are not set up square to the wall
  vec2 b = s * far / half_;
  // A cloth lamp is brighter in the middle than at its rim.
  vec2 m = (q - lampA.xy) / lampA.zw;
  float a = box(q, lampA, b) * (0.70 - 0.20 * min(m.x * m.x, 1.5) - 0.30 * m.y) * (1.0 - 0.8 * slab(m.x - 0.34, 0.035, b.x / lampA.z));
  // Small and hot: this is what makes a disc flash when it leans the right way.
  vec2 e = (q - bulb.xy) * half_ / half_.y;
  float wide = bulb.z * bulb.z + 0.6 * b.y * b.y, spark = bulb.w * exp(-dot(e, e) / wide) * bulb.z * bulb.z / wide;
  float room = 0.055 + 0.095 * smoothstep(0.6, -3.0, q.y);     // floor, lit by what falls past the wall
  return (a * power.x + box(q, lampB, b) * power.y + box(q, lampC, b) * power.z + spark + room) * smoothstep(0.0, 0.16, r.z);
}
vec3 shoulder(vec3 c) { return mix(c, 0.78 + 0.22 * (1.0 - exp(-(c - 0.78) / 0.22)), step(0.78, c)); }
/* A ray against a neighbouring disc hinged at h, turned to angle (cos, sin). x = how much of the ray it stops, y = which side is hit. */
vec2 stops(vec3 o, vec3 d, vec2 h, vec2 cs, float soft, float wide) {
  float dn = d.y * cs.y + d.z * cs.x;
  dn = abs(dn) < 0.02 ? (dn < 0.0 ? -0.02 : 0.02) : dn;
  vec3 k = vec3(h, 0.0) - o;
  float t = (k.y * cs.y + k.z * cs.x) / dn;
  vec3 q = d * t - k;
  float r = length(vec2(q.x, -q.y * cs.x + q.z * cs.y - ARM)) - R, w = soft + wide * max(t, 0.0);
  return vec2((1.0 - smoothstep(-w, w, r)) * smoothstep(0.0, 0.05, t), dn);
}`;

/** One disc is a single triangle: its round outline and the thickness of its edge are worked out per pixel. */
const sequinVert = `#version 300 es
precision highp float;
layout(location = 0) in vec4 ring;     // corner of the triangle, in radii; its place in the grid
layout(location = 1) in vec4 seat;     // hinge, roll, own number 0..1
uniform highp sampler2D grid;          // per disc: cosine and sine of its angle, blur, speed
${shared}
uniform vec3 camR, camU, camF, lens;   // lens: focal / aspect, focal, thickness of a disc
uniform vec2 depth;
uniform float lag;
out vec3 at;                  // on the wall
out vec3 local;               // seen from the hinge along axis, nap and z
out vec4 spot;                // on the outline, in radii; z = share of it that is face, signed towards the edge that shows; w = 1 bright side
out vec3 normal;
out vec3 side;
out vec4 nc;
out vec4 ns;
out float own;
void main() {
  ivec2 cell = ivec2(ring.zw + 0.5);
  int left = (cell.y & 1) - 1;
  vec4 me = texelFetch(grid, cell, 0);
  vec2 n0 = texelFetch(grid, cell + ivec2(left, 1), 0).xy, n1 = texelFetch(grid, cell + ivec2(left + 1, 1), 0).xy;
  vec2 n2 = texelFetch(grid, cell + ivec2(left, -1), 0).xy, n3 = texelFetch(grid, cell + ivec2(left + 1, -1), 0).xy;
  nc = vec4(n0.x, n1.x, n2.x, n3.x); ns = vec4(n0.y, n1.y, n2.y, n3.y);
  float turn = me.w * lag, c = me.x * cos(turn) - me.y * sin(turn), s = me.y * cos(turn) + me.x * sin(turn);
  vec3 w = cloth(seat.xy);
  // Frame of the wall at this place, then of the disc: along the hinge, away from it, out of its dark side.
  vec3 out_ = normalize(vec3(-w.xy, 1.0));
  vec3 X = normalize(vec3(axis, dot(axis, w.xy))), N = cross(out_, X);
  vec3 d = -c * N + s * out_, m = s * N + c * out_;
  X = normalize(X + seat.z * m); m = cross(X, d) * sign(dot(cross(X, d), m));
  vec3 hinge = vec3(seat.xy, w.z);
  float bright = dot(m, eye - hinge - d * ARM) < 0.0 ? 1.0 : 0.0;
  vec3 face = bright > 0.5 ? -m : m;
  // Seen at a slant the outline is the face plus the edge of the sheet it is cut from.
  vec3 v = normalize(eye - hinge - d * ARM), M = normalize(cross(v, X));
  M *= dot(M, d) < 0.0 ? -1.0 : 1.0;
  float flat_ = abs(dot(face, v)), slant = sqrt(max(1.0 - flat_ * flat_, 0.0));
  vec3 rel = X * ring.x * R + d * (ARM + ring.y * R) + M * ring.y * lens.z * 0.5 * slant;
  at = hinge + rel;
  local = vec3(dot(rel, vec3(axis, 0.0)), dot(rel, vec3(nap, 0.0)), rel.z);
  float share = R * flat_ / (R * flat_ + lens.z * 0.5 * slant);
  spot = vec4(ring.xy, share * (dot(face, M) < 0.0 ? -1.0 : 1.0), bright);
  normal = face;
  side = X;
  own = seat.w;
  vec3 q = at - eye;
  float z = dot(q, camF);
  gl_Position = vec4(dot(q, camR) * lens.x, dot(q, camU) * lens.y, ((z - depth.x) / (depth.y - depth.x) * 2.0 - 1.0) * z, z);
}`;

const sequinFrag = `#version 300 es
precision highp float;
in vec3 at; in vec3 local; in vec4 spot; in vec3 normal; in vec3 side;
in vec4 nc; in vec4 ns; in float own;
out vec4 o;
${shared}
${lamps}
uniform vec3 toLight;                  // along axis, nap, z
uniform float hard;                    // coverage below which there is no disc: 0 when the edges are multisampled
uniform vec4 finish;                   // cup, roughness of the bright side, size of a pixel, red that comes back from the panel
void main() {
  float edge = length(spot.xy), alpha = clamp((1.0 - edge) / fwidth(edge) + 0.5, 0.0, 1.0);
  if (alpha <= max(hard, 0.0)) discard;
  vec3 n = normalize(normal), X = normalize(side), Y = cross(n, X), v = normalize(eye - at);
  Y *= spot.w > 0.5 ? 1.0 : -1.0;
  float bright = spot.w, share = abs(spot.z);
  vec2 on = vec2(spot.x, (spot.y - (1.0 - share) * sign(spot.z)) / max(share, 0.02));
  float rho = length(on), wall = smoothstep(1.0, 1.0 + 1.5 * fwidth(edge) / max(share, 0.02), rho);
  on /= max(rho, 1.0); rho = min(rho, 1.0);
  vec3 radial = X * on.x + Y * on.y;
  /* Stamped, not cut: the disc is a very shallow bowl, and its rim is rolled over. */
  float px = finish.z / R;
  float roll = smoothstep(0.90 - px, 0.98, rho);
  vec3 plate = n;
  n = normalize(n + radial * (finish.x + roll * 0.55));
  n = normalize(mix(n, normalize(radial + plate * 0.25), wall));
  vec3 r = reflect(-v, n);
  /* the same in the frame of the lattice, where neighbours are easy to find */
  vec3 o3 = local, r3 = vec3(dot(r, vec3(axis, 0.0)), dot(r, vec3(nap, 0.0)), r.z);
  vec3 ray = bright > 0.5 ? r3 : toLight;
  float soft = 0.02 + finish.z * 0.7, wide = bright > 0.5 ? 0.10 : 0.55;
  // A ray that leaves upwards can only meet the row above, one that leaves downwards the row below.
  bool rising = ray.y > 0.0;
  float next_ = rising ? ROW : -ROW;
  vec4 pair = rising ? vec4(nc.xy, ns.xy) : vec4(nc.zw, ns.zw);
  vec2 h0 = stops(o3, ray, vec2(-0.5, next_), pair.xz, soft, wide), h1 = stops(o3, ray, vec2(0.5, next_), pair.yw, soft, wide);
  float hit = 1.0 - (1.0 - h0.x) * (1.0 - h1.x);
  float curl = finish.x + roll * 0.4;
  float behind = smoothstep(0.10, -0.10, r.z);
  vec3 red = panel * finish.w;
  vec3 c;
  if (bright > 0.5) {
    float see = studio(at, r, finish.y + 2.0 * px * curl);
    // What stands in the way is the back of a neighbour: dark if it hangs, steel if it is turned.
    float steel = h0.x * step(0.0, h0.y) + h1.x * step(0.0, h1.y);
    vec3 other = mix(dark * 0.5 + 0.012, metal * 0.16, clamp(steel, 0.0, 1.0));
    c = metal * mix(mix(vec3(see), red, behind), other, hit * 0.92);
    c *= 0.93 + 0.14 * own;
  } else {
    float nl = clamp(dot(n, vec3(axis * toLight.x + nap * toLight.y, toLight.z)), 0.0, 1.0);
    float fres = 0.036 + 0.75 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
    float see = studio(at, r, 0.085 + 1.5 * px * curl);
    float open = 1.0 - hit;
    c = dark * (nl * open * 0.9 + 0.06) + vec3(fres * see) * mix(0.25, 1.0, open) + (dark + 0.02) * red * behind;
  }
  // The cut edge is bare steel on both sides.
  if (wall > 0.0) c = mix(c, metal * mix(vec3(studio(at, r, 0.35) * 0.6 + 0.03), red * 0.6, behind), wall);
  o = vec4(sqrt(shoulder(c)), alpha);
}`;

/** The panel behind, seen only where discs are lifted: a flat coat of paint, the rods the discs hang on, and all their shadows. */
const sequinPanelVert = `#version 300 es
precision highp float;
layout(location = 0) in vec4 ring;
layout(location = 1) in vec4 seat;
uniform highp sampler2D grid;
${shared}
uniform vec3 camR, camU, camF, lens;
uniform vec2 depth;
void main() {
  // Every disc has its own tile of the panel. It is left out while everything around it is shut.
  ivec2 cell = ivec2(ring.zw + 0.5);
  int left = (cell.y & 1) - 1;
  vec2 a = texelFetch(grid, cell, 0).xy, b = texelFetch(grid, cell + ivec2(left, 1), 0).xy, c = texelFetch(grid, cell + ivec2(left + 1, 1), 0).xy;
  vec2 d = texelFetch(grid, cell + ivec2(left, -1), 0).xy, e = texelFetch(grid, cell + ivec2(left + 1, -1), 0).xy;
  float lifted = max(max(max(a.y, b.y), max(c.y, d.y)), e.y), least = min(min(min(a.x, b.x), min(c.x, d.x)), e.x), most = max(max(max(a.x, b.x), max(c.x, d.x)), e.x);
  vec2 p = seat.xy + axis * ring.x * 0.51 + nap * ring.y * 0.51 * ROW;
  vec3 q = vec3(p, cloth(p).z - DEEP) - eye;
  float z = dot(q, camF);
  gl_Position = vec4(dot(q, camR) * lens.x, dot(q, camU) * lens.y, ((z - depth.x) / (depth.y - depth.x) * 2.0 - 1.0) * z, z);
  if (lifted < 0.42 && least * most > 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const sequinPanelFrag = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 texel;
${shared}
${lamps}
uniform vec3 camR, camU, camF, lens, toLight;
uniform highp sampler2D grid;
uniform vec4 where;                    // columns, rows, the column and the row in the middle
uniform vec4 finish;
void main() {
  vec2 q = (gl_FragCoord.xy * texel * 2.0 - 1.0) / lens.xy;
  vec3 rd = camF + camR * q.x + camU * q.y;
  float lift = cloth((eye + rd * (-eye.z / rd.z)).xy).z;
  vec3 a = eye + rd * ((lift - eye.z) / rd.z), p = eye + rd * ((lift - DEEP - eye.z) / rd.z);
  vec3 o3 = vec3(dot(p.xy, axis), dot(p.xy, nap), -DEEP);
  ivec4 plan = ivec4(where);
  int row = int(floor(o3.y / ROW)) + plan.w;
  float free = 1.0, sky = 1.0;
  for (int k = -1; k <= 1; k++) {
    int rr = row + k + 1;
    float odd = float(rr & 1) * 0.5, u = o3.x - odd;
    int first = int(floor(u)) + plan.z;
    for (int e = 0; e < 2; e++) {
      ivec2 cell = ivec2(first + e, rr);
      if (cell.x < 0 || cell.y < 0 || cell.x >= plan.x || cell.y >= plan.y) continue;
      vec4 g = texelFetch(grid, cell, 0);
      vec2 h = vec2(float(cell.x - plan.z) + odd, float(rr - plan.w) * ROW);
      free *= 1.0 - stops(o3, toLight, h, g.xy, 0.05, 0.62).x;
      sky *= 1.0 - (0.10 + 0.22 * abs(g.x));
    }
  }
  float b = a.y * nap.y + a.x * nap.x, rod = abs(fract(b / ROW + 0.5) - 0.5) * ROW;
  float thick = 0.030, px = finish.z;
  float cover = clamp((thick - rod) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * thick / px);
  float under = abs(fract((o3.y + toLight.y / toLight.z * DEEP) / ROW + 0.5) - 0.5) * ROW;
  free *= 0.55 + 0.45 * smoothstep(0.0, 0.10, under);
  vec2 d = p.xy / half_ - vec2(-0.45, 0.55);
  float fall = 0.55 + 0.65 * exp(-dot(d, d) * 0.55);
  vec3 c = panel * (free * fall * 0.86 + sky * 0.34);
  c += vec3(0.05) * free * box(p.xy / half_, vec4(-0.4, 0.8, 0.5, 0.25), vec2(0.7));
  c = mix(c, vec3(0.05) + 0.35 * fall * smoothstep(0.01, 0.03, fract(b / ROW + 0.5) * ROW - 0.5 * ROW), cover);
  o = vec4(sqrt(shoulder(c)), 1.0);
}`;

/** Average of the sub-frames, or, while playing, one frame smeared along the way the discs travel; then to the screen. */
const sequinAddFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src;
uniform float weight;
void main() { vec4 c = texture(src, uv); o = c * c * weight; }`;
const sequinOutFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform highp sampler2D src, grid;
uniform vec4 where;      // from the screen to the grid: columns, rows, middle column, middle row
uniform vec2 nap, axis, half_, texel;
uniform float smear;     // pixels per unit of blur, 0 = none
uniform float ease;      // 1 = edges still to be softened
uniform float coded;     // 1 = the picture holds square roots, which is what fits eight bits
vec3 light(vec2 at) { vec3 c = textureLod(src, at, 0.0).rgb; return mix(c, c * c, coded); }
/* Without multisampling the edges are found in the finished picture and softened along their own direction. */
vec3 eased(vec2 at) {
  const vec3 y = vec3(0.3, 0.6, 0.1);
  vec3 m = textureLod(src, at, 0.0).rgb;
  float a = dot(textureLod(src, at + texel * vec2(-1.0, 1.0), 0.0).rgb, y), b = dot(textureLod(src, at + texel, 0.0).rgb, y);
  float c = dot(textureLod(src, at - texel, 0.0).rgb, y), d = dot(textureLod(src, at + texel * vec2(1.0, -1.0), 0.0).rgb, y), e = dot(m, y);
  float low = min(e, min(min(a, b), min(c, d))), high = max(e, max(max(a, b), max(c, d)));
  vec2 go = vec2(c + d - a - b, a + c - b - d);
  go = clamp(go / (min(abs(go.x), abs(go.y)) + 0.02 + 0.03 * (a + b + c + d)), -3.0, 3.0) * texel;
  vec3 soft = 0.25 * (textureLod(src, at - go * 0.5, 0.0).rgb + textureLod(src, at + go * 0.5, 0.0).rgb + textureLod(src, at - go / 6.0, 0.0).rgb + textureLod(src, at + go / 6.0, 0.0).rgb);
  m = mix(m, soft, smoothstep(0.04, 0.12, high - low));
  return m * m;
}
vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() {
  vec3 c = ease > 0.5 ? eased(uv) : light(uv);
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (smear > 0.0) {
    vec2 p = (uv * 2.0 - 1.0) * half_;
    vec2 g = (vec2(dot(p, axis) + where.z + 0.25, dot(p, nap) / ${f(SEQUIN_ROW)} + where.w) + 0.5) / where.xy;
    float run = textureLod(grid, g, 0.0).z * smear;
    if (run > 0.8) {
      c = vec3(0.0);
      vec2 go = nap * run * texel;
      for (int i = 0; i < 7; i++) c += light(uv + go * ((float(i) + n) / 7.0 - 0.5));
      c /= 7.0;
    }
  }
  o = vec4(toSrgb(c) + (n - 0.5) / 255.0, 1.0);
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

/* =============================================================================== pieces/sequin */

/**
 * Sequin: thousands of discs on rods in front of a red panel, black on one side, polished on the other. One stroke
 * turns the whole wall over; the stroke back leaves a word, because its discs are hung tighter. Then a draught from below.
 * Every disc is a hinge with its own weight; every reflection is looked up in the same studio.
 */
const params = {
  text: text('FLIP', '文字', { max: 40, multiline: true, hint: '可換行；直幅時拉丁字會轉成直排' }),
  font: font('900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  size: num(1, '亮片大小', { min: 0.6, max: 2, step: 0.05, unit: '×', hint: '筆畫太細時會自動縮小，字才認得出來' }),
  face: color('#e9e9e6', '亮面顏色'),
  back: color('#0a0a0a', '暗面顏色'),
  panel: color('#f0240a', '底板顏色', { hint: '只在亮片掀起時看得到' }),
  polish: num(0.85, '拋光', { min: 0, max: 1, hint: '1 = 鏡面，0 = 霧面' }),
  disorder: num(0.7, '參差', { min: 0, max: 1, hint: '每片歪斜的程度；越高越閃，越低越像一整面鏡子' }),
  weight: num(1, '重量', { min: 0.4, max: 2.5, step: 0.05, unit: '×', hint: '輕的翻得快，重的慢' }),
  bounce: num(0.45, '碰撞回彈', { min: 0, max: 0.8, hint: '翻到底之後還會跳幾下' }),
  nap: num(60, '鱗片方向', { min: 30, max: 150, step: 1, unit: '°', hint: '翻面時朝哪邊；90 = 由下往上' }),
  light: num(0, '燈位', { min: -1, max: 1, hint: '左右移動棚燈，反射跟著走' }),
  breath: num(0.5, '布面起伏', { min: 0, max: 1.5 }),
};

function score(): Score {
  const go = 0.78, up = go + 0.46, back = 1.92, word = back + 0.44, hold = 5.05, rise = hold + 0.1, fall = rise + 0.62, end = hold + 1.6;
  return {
    tracks: {
      up: { label: '第一撫', count: 1, keys: [
        { t: 0, v: 0.34, e: [0.4, 0, 0.6, 1] }, { t: 0.48, v: 0.385, e: [0.4, 0, 0.6, 1] }, { t: go, v: 0.30, e: [0.5, 0.05, 0.6, 0.9] }, { t: up, v: 1.16 },
      ] },
      down: { label: '第二撫', count: 1, keys: [{ t: back, v: -0.12, e: [0.45, 0.1, 0.55, 0.9] }, { t: word, v: 1.16 }] },
      gust: { label: '下方來風', count: 1, keys: [
        { t: rise, v: 0, e: [0.2, 0.6, 0.4, 1] }, { t: rise + 0.16, v: 1, e: 'linear' }, { t: fall - 0.12, v: 0.8, e: curves.swing }, { t: fall, v: 0 },
      ] },
      home: { label: '歸位', count: 1, keys: [{ t: fall - 0.1, v: 0, e: 'linear' }, { t: end - 0.12, v: 0.9, e: 'linear' }, { t: end - 0.03, v: 1 }] },
      lamp: { label: '主燈移動', count: 1, keys: [
        { t: 0, v: 0.2, e: curves.swing }, { t: go + 0.3, v: -0.4, e: curves.swing }, { t: word + 0.1, v: 1, e: [0.3, 0.1, 0.6, 1] }, { t: hold, v: -0.75, e: curves.swing }, { t: end, v: 0.2 },
      ] },
      strip: { label: '條燈掃過', count: 1, keys: [
        { t: 0, v: -0.8, e: [0.3, 0.3, 0.6, 1] }, { t: up + 0.1, v: 1.7, e: curves.swing }, { t: back + 0.2, v: 3.2, e: 'hold' }, { t: rise + 0.36, v: -3, e: [0.2, 0.5, 0.6, 0.75] }, { t: end, v: -0.8 },
      ] },
      camera: { label: '鏡頭距離', count: 1, keys: [
        { t: 0, v: 0.955, e: curves.swing }, { t: up + 0.25, v: 0.985, e: 'linear' }, { t: back, v: 0.985, e: curves.snap }, { t: word + 0.5, v: 1, e: 'linear' }, { t: hold, v: 0.985, e: curves.swing }, { t: end, v: 0.955 },
      ] },
      orbit: { label: '鏡頭側移', count: 1, keys: [{ t: 0, v: -0.6, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: -0.6 }] },
    },
    marks: [{ t: go, label: '翻亮' }, { t: back, label: '撫回' }, { t: word + 0.12, label: '成字' }, { t: rise, label: '起風' }, { t: fall, label: '落下' }],
    hold,
    end,
  };
}

const SEQUIN_TAN = Math.tan((13 * Math.PI) / 180);
const SEQUIN_THICK = 0.055;
const sequinSlots = ['ring', 'seat'] as const;

interface SequinCamera { eye: number[]; r: number[]; u: number[]; f: number[]; far: number }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const discs = g.program(sequinVert, sequinFrag);
  const panel = g.program(sequinPanelVert, sequinPanelFrag);
  const add = g.program(quadVert, sequinAddFrag);
  const out = g.program(quadVert, sequinOutFrag);
  const frame = g.target(4, 4), sum = g.target(4, 4, { float: true });
  const grid = { tex: gl.createTexture()!, width: 1, height: 1 };

  /* Multisampled stage. */
  const stage = gl.createFramebuffer()!, stageColor = gl.createRenderbuffer()!, stageDepth = gl.createRenderbuffer()!;
  const most = Math.min(4, (gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA8, gl.SAMPLES) as Int32Array | null)?.[0] ?? 0);
  let stageKey = '';
  const sizeStage = (w: number, h: number, samples: number) => {
    const key = `${w} ${h} ${samples}`;
    if (key === stageKey) return;
    stageKey = key;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.RGBA8, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, stageDepth);
  };


  let field!: SequinField;
  let mesh: Mesh | null = null;
  let cells = new Float32Array(0);
  let world: ReturnType<typeof sequinWorld> | null = null;
  let sim: Sim<SequinState> | null = null;
  let simKey = '', built = 0;

  const camera = (t: number): SequinCamera => {
    const s = host.score;
    const far = (field.tall / 2 / SEQUIN_TAN) * at(s, 'camera', t);
    const yaw = 0.075 * at(s, 'orbit', t), pitch = 0.05;
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const f = [-sy * cp, sp, -cy * cp];
    return { eye: [-f[0] * far, -f[1] * far, -f[2] * far], f, r: [cy, 0, -sy], u: [sy * sp, cp, cy * sp], far };
  };
  const pick = (x: number, y: number, t: number): [number, number] => {
    const c = camera(t);
    const a = (x * 2 - 1) * SEQUIN_TAN * (field.wide / field.tall), b = (1 - y * 2) * SEQUIN_TAN;
    const d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b), k = -c.eye[2] / d[2];
    return [c.eye[0] + d[0] * k, c.eye[1] + d[1] * k];
  };

  function build() {
    const o = host.opts;
    field = sequinField(o.text, o.font, host.width, host.height, o.size, o.nap);
    built++;
    const n = field.count;
    let q = o.seed * 7919;
    const next = () => { q = (Math.imul(q, 1103515245) + 12345) & 0x7fffffff; return q / 0x7fffffff; };
    tilt = Float32Array.from({ length: n * 2 }, (_, i) => (i & 1 ? next() : (next() + next() + next() - 1.5) / 1.5));
    // Three corners of its own for every disc, around its circle: instancing is slow when the instances are this small.
    const ring = new Float32Array(n * 12), index = new Uint16Array(n * 3);
    for (let i = 0; i < n; i++) {
      const c = field.cell[i] % field.cols, r = Math.floor(field.cell[i] / field.cols);
      ring.set([-1.7321, -1, c, r, 1.7321, -1, c, r, 0, 2, c, r], i * 12);
      index.set([0, 1, 2].map((k) => k + i * 3), i * 3);
    }
    mesh?.dispose();
    mesh = g.mesh({ ring: { size: 4, data: ring }, seat: { size: 4, data: seats() } }, sequinSlots, index);
    cells = new Float32Array(field.cols * field.rows * 4).map((_, i) => (i % 4 ? 0 : 1));
    grid.width = field.cols; grid.height = field.rows;
    gl.bindTexture(gl.TEXTURE_2D, grid.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, field.cols, field.rows, 0, gl.RGBA, gl.FLOAT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  }
  let tilt = new Float32Array(0);
  /** Hinge of every disc, and how crooked it hangs there. */
  const seats = () => {
    const out = new Float32Array(field.count * 12);
    for (let i = 0; i < field.count; i++) for (let k = 0; k < 3; k++) out.set([field.x[i], field.y[i], tilt[i * 2] * 0.2 * host.opts.disorder, tilt[i * 2 + 1]], (i * 3 + k) * 4);
    return out;
  };

  function wake() {
    const o = host.opts, s = host.score;
    const key = JSON.stringify([built, o.weight, o.bounce, o.disorder, o.seed, s.hold, s.tracks]);
    if (key === simKey) return;
    simKey = key;
    world = sequinWorld(field, o, (t) => ({ up: at(s, 'up', t), down: at(s, 'down', t), gust: leaving || t <= s.hold ? at(s, 'gust', t) : 0, home: leaving ? at(s, 'home', t) : 0 }), (x, y, t) => pick(x, y, leaving ? t : Math.min(t, s.hold)));
    sim = new Sim<SequinState>({ dt: SEQUIN_DT, every: 60, ...world }, host.input);
  }
  let leaving = true; // the exit plays, not a visitor's take

  /** Angles to buffers. Returns the longest way a disc travels while the shutter is open, in units. */
  function pose(s: SequinState, lead: number, open: number) {
    const { count, near, cell } = field;
    let fast = 0;
    for (let i = 0; i < count; i++) {
      let a = clamp(s.a[i] + s.v[i] * lead, 0.03, 3.1116);
      // Along the upper edge of a letter two rows lie on the same spot: the turned one comes to rest on top of the other.
      const up = i * 4, away = Math.cos(a);
      if (away > 0) a -= 0.3 * away * away * Math.max(0, -Math.cos(Math.max(s.a[near[up + 2]], s.a[near[up + 3]])));
      else a -= 0.13 * away * away * Math.max(0, Math.cos(Math.min(s.a[near[up]], s.a[near[up + 1]])));
      const sine = Math.sin(a), run = Math.abs(s.v[i]) * open * (SEQUIN_ARM + SEQUIN_R * 0.6) * (0.35 + 0.65 * sine);
      if (run > fast) fast = run;
      const c = cell[i] * 4;
      cells[c] = Math.cos(a); cells[c + 1] = sine; cells[c + 2] = run; cells[c + 3] = s.v[i];
    }
    gl.bindTexture(gl.TEXTURE_2D, grid.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, field.cols, field.rows, gl.RGBA, gl.FLOAT, cells);
    return fast;
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (['*', 'size', 'font', 'text', 'nap', 'seed'].some((k) => changed.has(k))) build();
      else if (changed.has('disorder')) mesh!.update('seat', seats());
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; simKey = ''; }
      wake();
      const state = sim!.at(clock);
      const lead = clock - Math.floor(clock / SEQUIN_DT + 1e-6) * SEQUIN_DT;
      const open = 0.5 / 24;
      const fast = pose(state, lead, open);
      const cam = camera(t);
      const W = g.canvas.width, H = g.canvas.height;
      const hx = field.wide / 2, hy = field.tall / 2;
      const px = field.tall / H;
      const lens = [hy / hx / SEQUIN_TAN, 1 / SEQUIN_TAN, Math.max(SEQUIN_THICK, 0.7 * px)];
      const { nap, axis } = field;

      /* The studio: a large cloth lamp low in front for the bright side, a strip above for the dark side, a narrow one beside. */
      const slide = at(s, 'lamp', t), side = o.light;
      const wx = Math.min(1.35, hy / hx + 0.35); // on a tall stage the lamps are wide compared to the wall
      const turnPhase = (2 * Math.PI * clock) / s.end;
      const K = [-0.36, 0.42, 0.83];
      const shared = {
        eye: cam.eye, camR: cam.r, camU: cam.u, camF: cam.f, lens, nap, axis, half_: [hx, hy],
        sway: [turnPhase + 0.6, 2.1 - turnPhase, 2 * turnPhase + 4, o.breath],
        dent: [state.hx, state.hy, 0.5 * state.press, Math.min(hx, hy) * 0.3],
        lampA: [(-0.82 + 0.5 * side + 0.45 * slide) * wx, -0.86, 1.95 * wx, 1.95],
        lampB: [(at(s, 'strip', t) + 0.4 * side + 0.35 * Math.max(0, hy / hx - 0.5)) * wx, 1.9, 0.2 * wx, 1.7],
        lampC: [(1.62 + 0.5 * side + 0.1 * slide) * wx, -1.0, 0.16 * wx, 3.0],
        bulb: [(-0.1 + 0.5 * side + 0.9 * slide) * wx, -0.35, 0.10, 45],
        power: [1.32, 6.5, 1.5, 3.0],
        panel: linear(o.panel).slice(0, 3), metal: linear(o.face).slice(0, 3), dark: linear(o.back).slice(0, 3),
        toLight: [K[0] * axis[0] + K[1] * axis[1], K[0] * nap[0] + K[1] * nap[1], K[2]],
        finish: [0.11, 0.012 + 0.30 * (1 - o.polish) * (1 - o.polish), px, 0.55],
        grid, where: [field.cols, field.rows, field.col0, field.row0], texel: [1 / W, 1 / H], depth: [cam.far * 0.8, cam.far * 1.25], lag: 0, hard: 0,
      };
      const n = still && fast / px > 0.8 ? Math.round(clamp((fast / px) * 0.9, 3, quality > 0.8 ? 8 : 4)) : 1;
      g.resize(frame, W, H);
      if (n > 1) { g.resize(sum, W, H); g.begin(sum); }
      // A machine that has fallen behind gets softened edges in place of multisampled ones.
      const samples = still || quality > 0.75 ? most : 0;
      sizeStage(W, H, samples);
      for (let i = 0; i < n; i++) {
        g.blend('off');
        gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
        gl.viewport(0, 0, W, H);
        gl.clearColor(0, 0, 0, 1);
        gl.clearDepth(1);
        gl.depthMask(true);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        shared.lag = n > 1 ? ((i + 0.5) / n - 0.5) * open : 0;
        shared.hard = samples ? 0 : 0.5;
        if (samples) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        discs.use(shared);
        g.draw(mesh!);
        gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
        panel.use(shared);
        g.draw(mesh!);
        gl.disable(gl.DEPTH_TEST);
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, frame.fbo);
        gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        if (n > 1) { g.begin(sum, null); g.blend('add'); add.use({ src: frame, weight: 1 / n }); g.draw(); g.blend('off'); }
      }
      g.begin(null);
      out.use({ ...shared, src: n > 1 ? sum : frame, coded: n > 1 ? 0 : 1, ease: n > 1 || samples ? 0 : 1, smear: n > 1 || fast / px < 0.8 ? 0 : 1 / px });
      g.draw();
    },
    dispose() {
      gl.deleteFramebuffer(stage);
      gl.deleteRenderbuffer(stageColor);
      gl.deleteRenderbuffer(stageDepth);
      gl.deleteTexture(grid.tex);
      g.dispose();
    },
  };
}

const sequin = define({
  id: 'sequin',
  params,
  score,
  mount,
  poster: 0.72,
  ratio: 0.6,
  interactive: 'press',
  settle: 2.2,
  say: (o) => o.text.replace(/\s+/g, ' ').trim(),
});

export type SequinOptions = NonNullable<Parameters<typeof sequin>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { sequin };
