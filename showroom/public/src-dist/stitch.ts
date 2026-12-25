/**
 * 繡字  Stitch
 * 一條線把字繡進帆布，再抓住線頭，一針一針整個抽掉，只留下針孔。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700&display=swap">
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { stitch } from './stitch';
 *   const piece = stitch('#stage', { text: 'UN\nDONE', font: '700 "Barlow Condensed", sans-serif' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 stitch.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={stitch} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.6:1。
 * 字體　`font` 只寫字重與字體名稱，不寫字級。字體要由頁面載入，沒載入就用系統字體。
 * 環境　需要 WebGL2。沒有、或顯示卡中途斷線時，同樣的字改用 Canvas 2D 繼續動，piece.failed 是 true，piece.why 寫原因；接得回來就自動接回。一頁最好不超過八件。
 * 手勢　滑過、拖曳與輕點會錄進時間軸，循環時回到示範動作；手指直向滑動仍是捲動頁面。不要互動就設 interactive: false。
 * 無障礙　系統開了「減少動態效果」時不自動播放，停在代表畫面；程式呼叫 play() 仍然會播。
 *
 * 方法　play() pause() replay() seek(秒) set({ 選項 }) destroy()　seek(秒, true) 會立刻畫完才返回
 * 讀取　time duration playing score failed why　rate 可寫　await piece.ready 等到字體與第一格就緒
 * 事件　piece.on('end', fn) 會傳回取消用的函式：ready play pause tick loop end take change fail recover
 * 輸出　ghost(秒) 取一格，capture({ width, height, fps }, 每格呼叫) 逐格輸出
 * 時間　傳 score: { tracks: { 軌道: { keys: [{ t: 秒, v: 值, e: 曲線 }] } } } 改節奏；曲線是 [x1, y1, x2, y2]、{ spring: [次數, 阻尼] }、'linear' 或 'hold'
 * 軌道　feed 走針、zoom 鏡頭拉遠、tilt 俯仰、yaw 側角、sun 光的方位、tug 拉線頭、pull 抽線、heal 布面復原
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 針腳由字形算出：先找筆畫中線，再橫著筆畫走緞面繡；筆畫相接處，一條壓著另一條收邊。任何字體都能用。粗的無襯線體最好看，中文建議字重 700 以上。
 * · 紅色只給正在動的線：剛落下的幾針、被抽走的那一段、留在布上的線頭。
 * · 取景 0.92 看得到整個字；超過 1 會從字的開頭切起，線頭永遠留在畫面裡。
 * · 直幅會把長的英文字拆成上下兩三行。自己換行時，畫面高度有餘，短的那行會放大。
 * · 字很多時自動換粗一點的線，總針數上限 14000。換文字、字體或線粗要重新打版，約需 0.1–0.5 秒；顏色、光和布紋立即生效。
 * · 移動滑鼠可以帶著燈走；按住拖曳會撥動布紋和緞面的光澤。
 *
 * 選項
 *   text         'UN\nDONE'            文字，最多 30 字          文字：中文、英文、混排都可以，可換行
 *   font         字重與字體名稱                                  字體
 *                '900 "Helvetica Neue Condensed Black", "Arial Narrow", "Roboto Condensed", "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   cloth        '#e3e1dc'             顏色或 'transparent'      帆布顏色：設為透明時只留下繡線、影子和針孔
 *   yarn         '#0a0a0a'             顏色                      繡線顏色
 *   live         '#f0240a'             顏色                      動線顏色：正在走針或被抽走的那一段線
 *   thread       9.5                   6–24 ‰                    線粗：相對於字級；越細針數越多
 *   longest      40                    4–48 線寬                 最長針：筆畫比這更寬時，改用磚形接針
 *   gloss        1                     0–2                       線的光澤：0 像棉線，2 像人造絲
 *   weave        1.25                  0.5–2.5 線寬              布紋粗細：一根紗的寬度，以繡線為準
 *   pucker       1                     0–2                       布面皺縮：繡線把布拉緊的程度
 *   rake         24                    10–60 °                   斜光角度：越低，線的影子越長
 *   crop         0.92                  0.6–2 ×                   取景：0.9 看得到整個字，1 以上會切出畫面
 *   angle        1                     -1.4–1.4 ×                側拍角度：0 是正上方，負值從右邊拍
 *   depth        1                     0–2                       景深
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

/* ======================================================================= pieces/stitch/shaders */

/** Light and thread. Shared by the deferred pass and the loose thread drawn on top of it. */
const stitchLight = `
uniform vec3 lamp;        // where the light hangs, world units
uniform vec3 lampCol, sky;
uniform float gloss, lampRef; // lampRef: distance at which the lamp has its nominal strength
uniform vec4 pane;        // window: direction across it, offset, how much of it there is
/* Late sun through a studio window: two panes and the bar between them, soft at the edges. */
float window(vec2 p, float unit) {
  float c = dot(p, pane.xy) / unit + pane.z + dot(p, vec2(-pane.y, pane.x)) / unit * 0.16;
  float w = smoothstep(-1.0, -0.86, c) * (1.0 - smoothstep(0.80, 1.04, c));
  w *= 1.0 - 0.9 * smoothstep(0.08, 0.035, abs(c - 0.02));
  return mix(1.0, w, pane.w);
}
/* Thread is a bundle of filaments: it is brightest where the light crosses it at a right angle. */
vec3 threadLight(vec3 own, vec3 N, vec3 T, vec3 V, vec3 L, float lit, float open) {
  vec3 H = normalize(L + V);
  float tl = dot(T, L), th = dot(T, H), nl = dot(N, L);
  float wrap = max((nl + 0.18) / 1.18, 0.0);
  float body = wrap * mix(1.0, sqrt(max(1.0 - tl * tl, 0.0)), 0.75);
  float s = sqrt(max(1.0 - th * th, 0.0));
  float tight = pow(s, 190.0) * 1.7, wide = pow(s, 26.0) * 0.42;
  float face = smoothstep(-0.05, 0.75, nl) * (0.35 + 0.65 * pow(max(dot(N, H), 0.0), 3.0));
  vec3 c = own * lampCol * body * lit * 0.62;
  c += (own * 0.7 + 0.16) * lampCol * (tight + wide) * face * lit * gloss;
  c += (own * (0.5 + 0.5 * N.z) + 0.035 * gloss * N.z) * sky * open;
  return c + own * own * lampCol * 0.07 * open;    // light that has been inside the thread comes out warmer
}
`;
const stitchNoise = `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
/* Surface of a plied thread. q.x runs across (-1..1), q.y along in thread widths. Returns bump across, bump along, shade. */
const float TWIST = 6.4, PLIES = 2.0;
vec3 plied(vec2 q, float seed, float fine) {
  if (fine < 0.01) return vec3(0.0, 0.0, 1.0);     // too small to see: spend nothing
  float turn = asin(clamp(q.x, -0.999, 0.999)) / 6.2832;
  float ph = (turn + q.y / TWIST + seed) * PLIES;
  float c = fract(ph) * 2.0 - 1.0;
  float groove = 1.0 - 0.5 * fine * smoothstep(0.62, 1.0, abs(c));
  // Filaments: some fifteen across a ply, each with its own way of catching the light.
  float f = vnoise(vec2(ph * 15.0 + seed * 31.0, q.y * 0.34)) - 0.5;
  float f2 = vnoise(vec2(ph * 37.0, q.y * 0.7 + seed * 17.0)) - 0.5;
  return vec3((c * 0.42 + f * 0.75 + f2 * 0.55) * fine, (f2 * 0.24 - c * 0.12) * fine, groove * (1.0 + (f * 0.4 + f2 * 0.3) * fine));
}
`;

/** Every stitch is one instance; where it stands in its life follows from its number alone. */
const stitchVert = `#version 300 es
layout(location = 0) in vec2 corner;   // along 0..1, across -1..1
layout(location = 1) in vec4 ends;
layout(location = 2) in vec4 bed;      // layers under start, middle, end; thread width
layout(location = 3) in vec4 tag;      // random, loft, holes at either end
uniform mat4 vp;
uniform float ages[12];                // stitch number the needle had reached, PAST[k] seconds ago
uniform float loosen[6];               // stitch number the pull will have reached, k steps ahead
out vec2 q;
out float warm, seed, high;
const float PAST[12] = float[12](0.0, 0.02, 0.04, 0.07, 0.1, 0.14, 0.19, 0.25, 0.32, 0.4, 0.5, 0.62);
out vec3 fwd, side;
float rise(float s, float len, float slack) {
  float d = min(s, 1.0 - s) * len / bed.w;
  float up = 1.0 - exp(-d * 1.9);
  float lay = mix(mix(bed.x, bed.y, smoothstep(0.1, 0.5, s)), bed.z, smoothstep(0.5, 0.9, s));
  float dome = 4.0 * s * (1.0 - s);
  float dig = tag.y > 0.5 || tag.y < 0.35 ? 0.42 : -0.3;   // joints inside a broad fill stay on the surface
  return bed.w * (up * (0.5 + min(lay, 5.0) * 0.5 + tag.x * 0.12) - (dig - min(lay, 2.0) * 0.5) * (1.0 - up)) + len * dome * (0.10 * tag.y + slack);
}
void main() {
  float id = float(gl_InstanceID);
  // Just sewn: still a loose loop, tightening. About to be pulled: lifting off.
  float age = 9.0;
  if (id >= ages[11]) for (int k = 0; k < 11; k++) if (ages[k] >= id && ages[k + 1] < id) { age = mix(PAST[k], PAST[k + 1], clamp((ages[k] - id) / max(ages[k] - ages[k + 1], 1e-4), 0.0, 1.0)); break; }
  float ahead = 9.0;
  if (id >= loosen[5]) for (int k = 0; k < 5; k++) if (loosen[k] >= id && loosen[k + 1] < id) { ahead = float(k) + clamp((loosen[k] - id) / max(loosen[k] - loosen[k + 1], 1e-4), 0.0, 1.0); break; }
  float slack = 0.09 * exp(-age * 22.0) * step(age, 8.9) + 0.5 * exp(-ahead * 1.1) * step(ahead, 5.1);
  // What moves is red, and stays warm for a moment.
  warm = max(1.0 - smoothstep(0.05, 0.52, age), (1.0 - smoothstep(1.0, 5.0, ahead)));
  vec2 a = ends.xy, b = ends.zw;
  float len = max(length(b - a), 1e-3);
  vec2 dir = (b - a) / len, nrm = vec2(-dir.y, dir.x);
  float s = corner.x;
  float bow = (tag.x - 0.5) * bed.w * 0.2 + slack * len * (fract(tag.x * 7.0) - 0.5) * 0.8;
  float arc = 4.0 * s * (1.0 - s);
  float z = rise(s, len, slack);
  float e = 0.02;
  float s0 = max(s - e, 0.0), s1 = min(s + e, 1.0);
  float slope = (rise(s1, len, slack) - rise(s0, len, slack)) / ((s1 - s0) * len);
  float veer = bow * 4.0 * (1.0 - 2.0 * s) / len;
  vec3 T = normalize(vec3(dir + nrm * veer, slope));
  side = vec3(-T.y, T.x, 0.0) / max(length(T.xy), 1e-3);
  fwd = T;
  float half_ = bed.w * 0.5 * (0.72 + 0.28 * smoothstep(0.0, 1.2, min(s, 1.0 - s) * len / bed.w));
  vec3 p = vec3(mix(a, b, s) + nrm * bow * arc, z);
  p += side * corner.y * half_;
  p.z -= abs(corner.y) * half_ * 0.85;
  q = vec2(corner.y, s * len / bed.w);
  seed = tag.x; high = p.z;
  gl_Position = vp * vec4(p, 1.0);
}`;

/** Writes what the light will need: normal, height, fibre direction, how lately it moved. */
const stitchFrag = `#version 300 es
precision highp float;
in vec2 q;
in float warm, seed, high;
in vec3 fwd, side;
layout(location = 0) out vec4 g0;      // normal xy, height, coverage
layout(location = 1) out vec4 g1;      // fibre xy, how recently it moved, shade; on bare cloth: which way a hole pushes the yarns, pressed, needle hole
${stitchNoise}
void main() {
  if (high < -0.6) discard;
  float across = clamp(q.x, -1.0, 1.0);
  float px = fwidth(q.y) + fwidth(q.x) * 0.5;       // thread widths per pixel
  float fine = 1.0 - smoothstep(0.12, 0.42, px);
  vec3 T = normalize(fwd), S = normalize(side), U = cross(T, S);
  if (U.z < 0.0) U = -U;
  vec3 ply = plied(vec2(across, q.y), seed, fine);
  float bend = clamp(across * abs(across) * 0.78 + across * 0.1 + ply.x * 0.5, -0.95, 0.95); // floss lies flat, only its flanks turn away
  vec3 N = normalize(S * bend + U * sqrt(1.0 - bend * bend) + T * ply.y);
  float tw = 0.42 * (1.0 - 0.6 * across * across);
  vec3 F = normalize(T + S * tw * 0.62 * sqrt(1.0 - across * across));
  if (F.z < 0.0) F = -F;
  float crease = 1.0 - 0.42 * pow(abs(across), 4.0);
  g0 = vec4(N.xy, high, 1.0);
  g1 = vec4(F.xy, warm, ply.z * crease * (0.93 + 0.14 * fract(seed * 13.0)));
}`;

/** What sewing leaves in the cloth: here and there an opened hole, and a crease where the thread lay. */
const stitchHoleVert = `#version 300 es
layout(location = 0) in vec3 corner;   // corner of a square, and which: 0 crease, 1 first hole, 2 second hole
layout(location = 1) in vec4 ends;
layout(location = 2) in vec4 bed;
layout(location = 3) in vec4 tag;
uniform mat4 vp;
uniform float left, weave;             // stitches from this number on have been pulled out; width of a yarn
out vec2 q;
out float kind, size, odd, loft;
const float SPREAD = 2.6;              // the yarns are disturbed this far out, in holes
void main() {
  q = corner.xy; kind = corner.z; size = 1.0; odd = tag.x; loft = tag.y;
  vec2 p;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (float(gl_InstanceID) < left) return;             // still sewn: the thread hides it
  if (kind < 0.5) {
    if (tag.y < 0.01) return;                          // running stitches lay under the satin and never touched the light
    vec2 dir = normalize(ends.zw - ends.xy + 1e-5);
    p = mix(ends.xy, ends.zw, corner.x * 0.5 + 0.5) + vec2(-dir.y, dir.x) * corner.y * bed.w * 0.62;
    size = length(ends.zw - ends.xy) / bed.w;
  } else {
    float r = kind < 1.5 ? tag.z : tag.w;
    if (r < 0.01) return;
    p = kind < 1.5 ? ends.xy : ends.zw;
    // A needle slips between the yarns: the hole opens at the nearest crossing.
    p = mix(p, floor(p / weave + 0.5) * weave, 0.8) + corner.xy * bed.w * r * SPREAD;
    odd = fract(tag.x * 17.0 + kind * 0.37);
  }
  gl_Position = vp * vec4(p, 0.0, 1.0);
}`;
const stitchHoleFrag = `#version 300 es
precision highp float;
in vec2 q;
in float kind, size, odd, loft;
uniform float heal;
layout(location = 0) out vec4 g0;
layout(location = 1) out vec4 g1;
void main() {
  g0 = vec4(0.0);
  if (kind < 0.5) {
    // Pressed deepest under the crown of the satin, fading before the edge: a memory, not an outline.
    float in_ = (1.0 - abs(q.x)) * 0.5 * size;
    float deep = smoothstep(0.0, min(3.2, size * 0.4), in_) * (0.62 + 0.26 * odd) * smoothstep(0.1, 1.0, loft);
    g1 = vec4(0.0, 0.0, deep * (0.5 + 0.5 * sqrt(max(1.0 - q.y * q.y, 0.0))) * heal, 0.0);
    return;
  }
  float d = length(q) * 2.6, a = atan(q.y, q.x + 1e-5);
  if (d > 2.6) discard;
  // Never a drilled circle: longer one way, with a yarn or two hanging in.
  float edge = 1.0 + 0.24 * cos(2.0 * a + odd * 6.28) + 0.12 * sin(3.0 * a + odd * 40.0);
  float core = (1.0 - smoothstep(0.45, 1.1, d / edge)) * (0.62 + 0.38 * fract(odd * 9.0));
  float push = smoothstep(0.3, 0.9, d) * (1.0 - smoothstep(1.0, 2.6, d));
  vec2 away = q / max(length(q), 1e-3) * push;
  g1 = vec4((away * 0.5 + 0.5) * step(0.002, push) * step(0.05, heal), 0.0, core * heal);
}`;

/** Lights the G-buffer: thread where there is thread, canvas everywhere else. Few steps are enough: stills average eight jittered passes. */
const stitchShade = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D g0, g1, canvas, drape, field, brush, shadows;
uniform vec2 res, jitter, stage;
uniform mat4 vp;
uniform vec3 eye, camR, camU, camF;
uniform float fov, thread, head, sewn, total, clear, press, weave, pucker, unit, touched;
uniform float steps;                   // samples towards the light, two more than around the pixel
uniform vec3 cloth, poke, root;        // poke: where the needle goes through, and how hard; root: where the working thread comes out
uniform vec3 yarn, live;               // thread at rest, thread that moves
${stitchNoise}${stitchLight}
void main() {
  vec4 a = texture(g0, uv), b = texture(g1, uv);
  vec2 s = (gl_FragCoord.xy + jitter) / res * 2.0 - 1.0;
  s.x *= res.x / res.y;
  vec3 rd = normalize(camF + (camR * s.x + camU * s.y) * fov);
  bool isThread = a.w > 0.5;
  float z = isThread ? a.z : 0.0;
  vec3 P = eye + rd * ((z - eye.z) / rd.z);
  vec3 V = -rd;
  vec3 toL = lamp - P;
  float far = length(toL);
  vec3 L = toL / far;

  // How far the word has been sewn at this spot, and what is still there.
  vec4 f = texture(field, P.xy / stage + 0.5);
  float was = smoothstep(f.g * total - total * 0.012 - 2.0, f.g * total + total * 0.012 + 2.0, head);
  float now = smoothstep(f.g * total - total * 0.012 - 2.0, f.g * total + total * 0.012 + 2.0, sewn);
  float held = max(now, was * press * 0.55);   // without the thread the cloth relaxes, but not all the way

  // Canvas gives way under the needle.
  vec2 dp = P.xy - poke.xy;
  float rr = thread * (3.4 + 2.4 * step(poke.z, 0.0));
  float dent = exp(-dot(dp, dp) / (rr * rr)) * poke.z;
  vec2 tiltP = -dp / rr * dent * 3.4;

  // Shadows thrown by stitches on stitches and on the cloth: walk towards the light over the height map.
  float h1 = h21(gl_FragCoord.xy + jitter * 91.0);
  float block = 0.0, occ = 0.0, contact = 0.0;
  vec2 run = L.xy / max(L.z, 0.12);
  float reach = thread * 3.4, walk = isThread ? steps - 1.0 : steps;   // black thread hides a coarser shadow
  bool near = isThread || min(f.a, texture(field, (P.xy + run * reach * 0.8) / stage + 0.5).a) * total <= sewn;
  if (near) for (int i = 0; i < 12; i++) {
    if (float(i) >= walk) break;
    float k = (float(i) + h1) / walk;
    float up = reach * k * k + thread * (isThread ? 0.3 : 0.05);
    vec4 c = vp * vec4(P.xy + run * up, z + up, 1.0);
    vec4 g = textureLod(g0, c.xy / c.w * 0.5 + 0.5, 0.0);
    float hit = g.w * smoothstep(0.0, thread * (0.22 + (isThread ? 0.5 : 1.3) * k), g.z - z - up);
    block = max(block, hit);
    contact = max(contact, hit * (1.0 - k * k));       // close to what throws it, a shadow is cut off from the sky as well
  }
  float lit = 1.0 - block * (isThread ? 0.72 : 0.94);
  float loose = texture(shadows, uv).r;
  lit *= 1.0 - clamp(loose, 0.0, 1.0) * 0.86;
  lit *= window(P.xy, unit);
  // Light that never reaches down between threads.
  float pxt = thread / (length(eye - P) * fov) * 0.5;
  vec2 pxw = vec2(res.y / res.x, 1.0) * pxt;
  float around = steps - 2.0;
  if (near) for (int i = 0; i < 10; i++) {
    if (float(i) >= around) break;
    float an = (float(i) + h1) * 6.2832 / around;
    vec4 g = textureLod(g0, uv + vec2(cos(an), sin(an)) * pxw * (i % 2 == 0 ? 1.1 : 2.4), 0.0);
    occ += g.w * clamp((g.z - z) / thread * 1.3, 0.0, 1.0);
  }
  float open = (1.0 - occ / around * 0.85) * (1.0 - contact * (isThread ? 0.0 : 0.82));
  float fall = min(pow(lampRef / far, 1.5), 1.65);
  vec2 br = touched > 0.5 ? texture(brush, P.xy / stage + 0.5).rg * 2.0 - 1.0 : vec2(0.0);
  vec3 col;
  float alpha = 1.0;
  if (isThread) {
    vec3 N = vec3(a.xy, sqrt(max(1.0 - dot(a.xy, a.xy), 0.0)));
    vec3 T = vec3(b.xy, sqrt(max(1.0 - dot(b.xy, b.xy), 0.0)));
    N = normalize(N + vec3(tiltP, 0.0));
    T = normalize(T + vec3(br * 0.45, 0.0));       // brushed satin leans, and the sheen moves with it
    float hot = clamp(b.z, 0.0, 1.0);
    col = threadLight(mix(yarn, live, hot) * b.w, N, T, V, L, lit * fall, open * mix(0.55, 1.0, b.w));
  } else {
    vec2 w = (P.xy + dp * dent * 0.32) / weave;    // in yarns of the cloth, drawn towards the needle
    vec4 fold = texture(drape, w / 210.0);         // height, unevenness, slope both ways
    vec2 tilt = (fold.ba - 0.5) * 0.55;
    // The cloth is drawn in around dense sewing: its yarns bend towards the edge, and small tucks run away from it.
    if (held > 0.01) {
      vec2 slope = f.rb;
      float edge = 1.0 - exp(-length(slope) * 2.6);
      if (edge > 0.02) {
        vec2 dirE = slope / max(length(slope), 1e-4), side = vec2(-dirE.y, dirE.x);
        vec2 at = P.xy / thread * 0.17;
        float t0 = vnoise(at), t1 = vnoise(at + side * 0.3);
        tilt += (dirE * 0.16 + side * (t0 - t1) * 1.5) * edge * held * pucker;
        w -= dirE * (0.35 + t0 * 0.9) * edge * held * pucker;
      }
    }
    w -= br * 1.8;
    float px = max(length(dFdx(w)), length(dFdy(w)));   // yarns per pixel
    float dirt = b.z * press, hole = b.w;
    // Yarns shoved aside by the needle: crowded into a lip around the hole, and the lip catches the light.
    if (b.x > 0.0) { vec2 shove = (b.xy * 2.0 - 1.0) * press; w -= shove * 0.55; tilt -= shove * 0.5; }
    vec4 t = texture(canvas, w / 48.0, -0.6);
    vec2 g = (t.ba * 2.0 - 1.0) * 2.4;
    float hgt = t.r, tone = t.g;
    // Close up, the yarns come apart into spun fibres.
    float micro = 1.0 - smoothstep(0.025, 0.07, px);
    if (micro > 0.01) {
      vec2 cell = floor(w);
      bool upright = mod(cell.x + cell.y, 2.0) < 0.5;
      vec2 y = upright ? w : vec2(w.y, -w.x);         // across, along
      float strand = y.x * 11.0 + y.y * 2.6 + h21(vec2(floor(y.x), upright ? 1.0 : 2.0)) * 40.0;
      float n0 = vnoise(vec2(strand, y.y * 0.9)), n1 = vnoise(vec2(strand + 0.45, y.y * 0.9));
      float n2 = vnoise(vec2(strand * 2.3 + y.y * 1.7, y.y * 2.0 + 9.0));
      vec2 fib = vec2(n0 - n1, (n0 - n1) * 0.24) * 1.7;
      g += (upright ? fib : vec2(-fib.y, fib.x)) * micro;
      tone += (n0 * 0.6 + n2 * 0.4 - 0.5) * 0.55 * micro;
    }
    // Uneven spinning: long thick and thin places that run along single yarns and never repeat with the tile.
    float slub = (h21(vec2(floor(w.x), floor(w.y / 37.0))) - 0.5) + (h21(vec2(floor(w.y) + 0.5, floor(w.x / 41.0))) - 0.5);
    tone += slub * 0.16 * (1.0 - smoothstep(0.25, 0.6, px));
    float crease = 0.0;
    if (dirt > 0.02) {
      vec2 to = normalize(vec2(dot(vec3(L.xy, 0.0), camR), dot(vec3(L.xy, 0.0), camU)) + 1e-5) * pxw;
      crease = texture(g1, uv + to * 0.8).b * press - texture(g1, uv - to * 0.8).b * press;
      g *= 1.0 - 0.5 * dirt;                         // yarns pressed flat where thread lay
    }
    vec3 N = normalize(vec3(-g + tilt + tiltP + br * 0.25, 1.0));
    vec3 own = cloth * (0.80 + 0.40 * tone) * mix(0.5, 1.02, smoothstep(0.10, 0.70, hgt)) * (1.0 + (fold.g - 0.5) * 0.10);
    own *= 1.0 - 0.10 * dirt;
    float nl = dot(N, L), up = max(L.z, 0.12);
    float diff = max((nl + 0.10) / (up + 0.10), 0.0);  // the lamp is metered on flat cloth, whatever its angle
    diff = diff * (1.0 + 0.10) / (1.0 + diff * 0.10);
    diff += crease * 0.5;
    col = own * lampCol * 0.30 * max(diff, 0.0) * lit * fall;
    col += own * sky * open * (0.75 + 0.35 * hgt + 0.25 * N.y);
    // At the bottom of the dimple the needle has parted the yarns.
    float near_ = length(dp) / thread;
    col *= 1.0 - max(dent, 0.0) * (0.42 + 0.5 * (1.0 - smoothstep(0.8, 2.4, near_)));
    col *= 1.0 - root.z * 0.78 * (1.0 - smoothstep(0.6, 2.1, length((P.xy - root.xy) * vec2(1.0, 1.25)) / thread));
    col *= 1.0 - 0.86 * hole;
    if (clear > 0.5) { alpha = clamp((1.0 - lit) * 0.42 + (1.0 - open) * 0.3 + hole * 0.5, 0.0, 1.0); col = vec3(0.0); }
  }
  o = vec4(max(col, 0.0), alpha);
}`;

/** Depth of field. The cloth is a plane, so its blur follows from geometry and needs no depth buffer. */
const stitchFocus = `
uniform vec2 res;
uniform vec3 eye, camR, camU, camF;
uniform float fov, focus, aperture, turn;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float blurAt(vec2 at) {
  vec2 s = at * 2.0 - 1.0; s.x *= res.x / res.y;
  vec3 rd = camF + (camR * s.x + camU * s.y) * fov;
  float d = -eye.z / min(rd.z, -0.05);
  return min(aperture * abs(d - focus) / d, res.y * 0.045);
}
/* A disc of samples. r is the blur in pixels of the full picture. */
vec4 disc(sampler2D src, vec2 at, float r, int n) {
  vec4 sum = texture(src, at);
  float w = 1.0, a = h21(gl_FragCoord.xy) * 6.28 + turn;
  for (int i = 1; i <= n; i++) {
    float k = sqrt(float(i) / float(n));
    a += 2.39996;
    vec4 q = texture(src, at + vec2(cos(a), sin(a)) * k * r / res);
    float g = 1.0 + 1.6 * smoothstep(0.55, 1.4, max(q.r, q.g));   // bright points hold their disc
    sum += q * g; w += g;
  }
  return sum / w;
}
`;
/** While playing, the soft parts of the picture are blurred at half size. */
const stitchSoft = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D src;
${stitchFocus}
void main() {
  float r = blurAt(uv);
  o = r > 0.7 ? disc(src, uv, r, 9) : texture(src, uv);
}`;
const stitchLens = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D src, soft, over;    // the lit cloth; the same, blurred; needle and loose thread, already soft
uniform float vignette, clear, quick;
${stitchFocus}
void main() {
  float r = blurAt(uv);
  vec4 c = texture(src, uv);
  if (quick > 0.5) c = mix(c, texture(soft, uv), smoothstep(0.7, 1.9, r));
  else if (r > 0.6) c = disc(src, uv, r, 18);
  vec2 v = (uv - 0.5) * vec2(res.x / max(res.x, res.y), res.y / max(res.x, res.y)) * 2.0;
  c.rgb *= 1.0 - vignette * smoothstep(0.25, 1.35, length(v)) * (1.0 - clear);
  vec4 t = texture(over, uv);
  if (t.a > 1.0) t /= t.a;
  c = c * (1.0 - t.a) + t;
  // A soft shoulder keeps the colour in bright thread.
  float top = max(max(c.r, c.g), c.b);
  c.rgb *= (1.0 + top * 0.10) / (1.0 + top * 0.28);
  o = c;
}`;

/** Needle and loose thread: ribbons that always face the lens. */
const stitchRibbonVert = `#version 300 es
layout(location = 0) in vec2 corner;   // points along, side -1/1
layout(location = 1) in float copy;    // which moment inside this exposure
uniform sampler2D ropes;               // a row per copy: position and length so far; deep rows on: weight, total length
uniform float first, deep, steel, thread;
uniform vec4 tips[8];                  // the needle needs no rope: point and weight are enough
uniform vec3 axis;
uniform float reach;                   // needle length
uniform vec2 cutEnds;                  // is this end of the thread free?
uniform mat4 vp;
uniform vec3 eye, camF, lamp;
uniform float focus, aperture, resY, fov, shadow, smear;
out vec2 q;
out vec3 P, T, S;
out float part, soft, weight, fray;
const vec2 shape[12] = vec2[12](vec2(0.0, 0.0), vec2(0.02, 0.045), vec2(0.06, 0.12), vec2(0.115, 0.215), vec2(0.17, 0.32), vec2(0.21, 0.43), vec2(0.25, 0.46), vec2(0.3, 0.42), vec2(0.42, 0.44), vec2(0.7, 0.5), vec2(0.78, 0.86), vec2(1.0, 0.86));   // a long point, the eye, the blade, the shank
void main() {
  vec3 p;
  float r = thread * 0.66, run;                  // under tension nothing hides it: drawn a little heavier than when sewn
  fray = 99.0;
  if (steel > 0.5) {
    vec2 s = shape[int(corner.x)];
    p = tips[int(copy)].xyz + axis * reach * s.x;
    T = axis; r = s.y * thread * 2.1; part = s.x; weight = tips[int(copy)].w; run = s.x * reach;
  } else {
    // Catmull-Rom through the simulated points, so a coarse rope draws as a smooth thread.
    int n = textureSize(ropes, 0).x, row = int(first + copy), i = min(int(corner.x), n - 2);
    float u = corner.x - float(i);
    vec4 A = texelFetch(ropes, ivec2(max(i - 1, 0), row), 0), B = texelFetch(ropes, ivec2(i, row), 0), C = texelFetch(ropes, ivec2(i + 1, row), 0), D = texelFetch(ropes, ivec2(min(i + 2, n - 1), row), 0);
    vec3 k1 = C.xyz - A.xyz, k2 = 2.0 * A.xyz - 5.0 * B.xyz + 4.0 * C.xyz - D.xyz, k3 = 3.0 * (B.xyz - C.xyz) + D.xyz - A.xyz;
    p = B.xyz + 0.5 * u * (k1 + u * (k2 + u * k3));
    T = normalize(k1 + u * (2.0 * k2 + 3.0 * u * k3) + vec3(0.0, 0.0, 1e-5));
    vec4 more = texelFetch(ropes, ivec2(i, row + int(deep)), 0);
    run = mix(B.w, C.w, u);
    part = corner.x / float(n - 1); weight = more.x;
    // A cut end comes untwisted: it opens into its fibres.
    fray = min(cutEnds.x > 0.5 ? run : 1e4, cutEnds.y > 0.5 ? more.y - run : 1e4) / thread;
    r *= 1.0 + 0.7 * (1.0 - smoothstep(0.0, 8.0, fray)) - 0.22 * (1.0 - smoothstep(6.0, 26.0, fray));
  }
  P = p;
  float depth = max(dot(p - eye, camF), 1.0);
  float unit = depth * fov * 2.0 / resY;                              // world units per pixel here
  if (shadow > 0.5) {
    vec3 g = p + (p - lamp) * max(p.z, 0.0) / max(lamp.z - p.z, 1.0);
    vec3 g2 = p + T; g2 += (g2 - lamp) * max(g2.z, 0.0) / max(lamp.z - g2.z, 1.0);
    vec2 d = normalize(g2.xy - g.xy + 1e-5);
    S = vec3(-d.y, d.x, 0.0);
    float blur = r * 0.35 + max(p.z, 0.0) * 0.10;                     // the lamp is not a point
    soft = blur / (r + blur);
    weight *= min(1.0, r / (r * 0.35 + blur) * 1.1);
    r += blur;
    p = vec3(g.xy, 0.0);
  } else {
    S = normalize(cross(T, normalize(eye - p)));
    float coc = aperture * abs(depth - focus) / depth * unit + smear;
    float edge = coc + unit * 0.75;
    soft = min(edge / (r + edge * 0.5), 1.0);
    weight *= min(1.0, 2.0 * r / (r + edge * 0.5));                  // a soft edge takes nothing from the core until the core is gone
    r += edge * 0.5;
  }
  q = vec2(corner.y, run / thread);
  gl_Position = vp * vec4(p + S * corner.y * r, 1.0);
}`;
const stitchRibbonFrag = `#version 300 es
precision highp float;
in vec2 q;
in vec3 P, T, S;
in float part, soft, weight, fray;
out vec4 o;
uniform vec3 eye, live;
uniform float thread, steel, shadow, unit, smear;
${stitchNoise}${stitchLight}
void main() {
  // Both are round: the cloth cuts them along a curve, not a straight line.
  if (P.z + thread * (steel > 0.5 ? 1.05 : 0.6) * sqrt(max(1.0 - q.x * q.x, 0.0)) * 0.8 < 0.0) discard;
  float e = 1.0 - smoothstep(1.0 - soft * 1.0, 1.0, abs(q.x));
  float w = e * weight, open = 1.0 - smoothstep(0.0, 8.0, fray);
  if (open > 0.0) {
    float hair = 0.0;
    for (int i = 0; i < 6; i++) {
      float k = float(i), at = (k - 2.5) * 0.36 + sin(fray * 0.7 + k * 2.4) * 0.09, end = fract(k * 0.618 + 0.2) * 3.4;
      float thick = mix(0.34, 0.075, open) + soft * 0.25;
      hair = max(hair, (1.0 - smoothstep(thick * 0.55, thick, abs(q.x - at))) * smoothstep(end, end + 1.2, fray) * 0.2 / max(0.2, soft * 0.3));
    }
    w *= mix(1.0, hair, smoothstep(0.0, 0.35, open));
  }
  if (shadow > 0.5) { o = vec4(w); return; }
  float x = clamp(q.x, -0.98, 0.98);
  vec3 V = normalize(eye - P), t = normalize(T), s = normalize(S), U = normalize(cross(s, t));
  if (dot(U, V) < 0.0) U = -U;
  vec3 L = normalize(lamp - P);
  float fall = min(pow(lampRef / length(lamp - P), 1.5), 1.65);
  vec3 col;
  if (steel > 0.5) {
    // Polished steel mirrors a dark studio: the tall window in one clean line, a little pale cloth on the far side.
    vec3 N = normalize(s * x + U * sqrt(1.0 - x * x));
    float turn = dot(normalize(reflect(-V, N).xy + 1e-4), normalize(L.xy));
    vec3 room = vec3(0.016) + vec3(2.1) * smoothstep(0.80, 0.87, turn) + vec3(0.15, 0.147, 0.142) * smoothstep(-0.35, -0.95, turn);
    room *= 0.9 + 0.1 * vnoise(vec2(q.x * 9.0, part * 3.0));
    float groove = smoothstep(0.34, 0.12, abs(x + 0.05)) * smoothstep(0.27, 0.33, part) * (1.0 - smoothstep(0.7, 0.76, part));
    // The eye: a slot with polished lips, dark inside, and the thread running through it.
    float slot = length(vec2(x * 1.75, (part - 0.232) / 0.036));
    float lip = smoothstep(1.35, 1.1, slot) * smoothstep(0.85, 1.0, slot), eyeHole = 1.0 - smoothstep(0.85, 1.0, slot);
    float strand = 1.0 - smoothstep(0.7, 1.1, abs((part - 0.226) / 0.024 + x * 0.5));
    float clearly = 1.0 - smoothstep(0.12, 0.6, smear / thread);   // details drown before the shape does
    lip *= clearly; eyeHole *= clearly;
    col = room * (1.0 - 0.45 * groove) + vec3(0.42) * lip;
    col = mix(col, mix(vec3(0.012), live * lampCol * (0.30 - 0.22 * x), strand), eyeHole);
  } else {
    float px = fwidth(q.y) + fwidth(q.x) * 0.5;
    float fine = 1.0 - smoothstep(0.12, 0.42, px);
    vec3 ply = plied(vec2(x, q.y), 0.3, fine);
    float bend = clamp(x * 0.94 + ply.x * 0.6, -0.97, 0.97);
    vec3 N = normalize(s * bend + U * sqrt(1.0 - bend * bend) + t * ply.y);
    vec3 F = normalize(t + s * 0.25 * sqrt(1.0 - x * x));
    col = threadLight(live * ply.z * (1.0 - 0.45 * pow(abs(x), 3.0)), N, F, V, L, fall * mix(1.0, window(P.xy, unit), 0.8), 1.0);
  }
  // Where it goes into the cloth, the walls of the hole keep the light off it.
  col *= mix(0.16, 1.0, smoothstep(-0.2, 1.9, P.z / thread));
  o = vec4(max(col, 0.0) * w, w);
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

/** Smooth 1-D value noise in -1..1. Good for hand-held drift and paper wobble. */
function noise1(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return (hash(i, seed) * (1 - u) + hash(i + 1, seed) * u) * 2 - 1;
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

/* ======================================================================= pieces/stitch/strokes */

/**
 * From a glyph bitmap to the strokes a digitiser would see in it.
 * Skeleton → graph → tidy → straight-through pairs at every crossing → columns that lap where strokes meet.
 * Works on any font, because it only looks at the shape.
 */
interface StitchStroke {
  /** Centre line, evenly spaced: [x0, y0, x1, y1, …], whole numbers are pixel centres. */
  mid: number[];
  /** Unit normals along it. */
  nor: number[];
  /** Distance to the edge on either side of the centre line. One is negative where a slanted end runs on past the line. */
  left: number[];
  right: number[];
  closed: boolean;
  /** Does it end in the open, at the first point and at the last, or under a neighbour? */
  open: [boolean, boolean];
  /** Strokes (by index) this one tucks an end under. They should be sewn later. */
  under: number[];
  /** Strokes that cross this one and should lie on top. */
  beneath: number[];
}
interface StitchArm { a: number; b: number; pts: number[] }
interface StitchNode { x: number; y: number; r: number; arms: StitchArm[] }
/** tip: runs out to the edge of the ink. butt: slides under another stroke. corner: runs square through a corner that another stroke slides under. */
type StitchEnd = { kind: 'tip' | 'butt' | 'corner'; node: number };
/** One column to be: raw centre line, how each end is finished, and which chain it came from. */
interface StitchPiece { pts: number[]; from: StitchEnd; to: StitchEnd; chain: number; closed: boolean; own: number[]; wide: number; hosts: [number[], number[]]; beneath: number[]; dead?: boolean; straight?: boolean }
interface StitchZone { x: number; y: number; r: number }
type StitchDepth = (x: number, y: number) => number;

const STEP = 1; // spacing of centre-line samples, bitmap pixels

function findStrokes(data: Uint8ClampedArray, w: number, h: number): { strokes: StitchStroke[]; sd: Float32Array } {
  const sd = distanceField({ data, width: w, height: h });
  const depth: StitchDepth = (x, y) => {
    const i = clamp(Math.floor(x), 0, w - 2), j = clamp(Math.floor(y), 0, h - 2);
    const u = clamp(x - i), v = clamp(y - j);
    const k = j * w + i;
    return -((sd[k] * (1 - u) + sd[k + 1] * u) * (1 - v) + (sd[k + w] * (1 - u) + sd[k + w + 1] * u) * v);
  };
  const { nodes, arms, loops, dots } = readGraph(thinShape(data, w, h), w, h, depth);
  for (let k = 0; k < 2; k++) { cutNecks(nodes, arms, depth); tidyGraph(nodes, arms, depth); }
  for (const s of arms.slice()) if (s.a === s.b && nodes[s.a].arms.every((q) => q === s)) { loops.push(s.pts.slice(0, -2)); arms.splice(arms.indexOf(s), 1); }
  // Short fat things have no direction in their skeleton: lay one column along their long side.
  const blobs = dots.slice();
  for (const s of arms.slice()) {
    const a = nodes[s.a], b = nodes[s.b];
    const fat = Math.max(...radiiAlong(s.pts, depth));
    if (a.arms.length > 1 || b.arms.length > 1 || armLength(s.pts) > fat * 1.6) continue;
    arms.splice(arms.indexOf(s), 1);
    a.arms = []; b.arms = [];
    const mid = pointAlong(s.pts, armLength(s.pts) / 2);
    blobs.push([Math.round(mid[0]), Math.round(mid[1])]);
  }

  /* ---- columns: chains of arms, cut at corners a needle cannot turn ---- */
  const pieces: StitchPiece[] = [];
  const zones: StitchZone[] = nodes.filter((n) => n.arms.length > 2).map((n) => ({ x: n.x, y: n.y, r: n.r }));
  const tipEnd: StitchEnd = { kind: 'tip', node: -1 };
  let chain = 0;
  const add = (pts: number[], from: StitchEnd, to: StitchEnd, closed = false) => {
    if (!closed && from.kind === 'tip') pts = backwards(cleanTip(backwards(pts), depth));
    if (!closed && to.kind === 'tip') pts = cleanTip(pts, depth);
    const cut = splitCorners(pts, depth, closed);
    const first = pieces.length;
    cut.parts.forEach((p, k) => {
      const more = k < cut.parts.length - 1;
      pieces.push({ pts: p, from: k || (cut.closed === false && closed) ? tipEnd : from, to: more || (cut.closed === false && closed) ? tipEnd : to, chain, closed: cut.closed, own: [], wide: stitchMedian(radiiAlong(p, depth)), hosts: [[], []], beneath: [] });
    });
    // At a cut corner one column runs square through to the outer edge and the other slides under it: the heavier one, or else the upright.
    const n = cut.parts.length;
    const rank = (i: number) => { const p = pieces[i].pts, dy = Math.abs(p[p.length - 1] - p[1]), dx = Math.abs(p[p.length - 2] - p[0]), len = armLength(p); return pieces[i].wide ** 1.5 * len * (Math.hypot(dx, dy) < len * 0.93 ? 0.3 : dy > dx * 1.5 ? 1.7 : 1); };
    for (let k = 0; k < (closed && !cut.closed ? n : n - 1); k++) {
      const a = first + k, b = first + ((k + 1) % n);
      const p = pieces[b].pts;
      zones.push({ x: p[0], y: p[1], r: Math.max(pieces[a].wide, pieces[b].wide) });
      if (rank(a) > rank(b)) { pieces[a].to = { kind: 'corner', node: -1 }; pieces[b].from = { kind: 'butt', node: -1 }; pieces[b].hosts[0].push(a); }
      else { pieces[b].from = { kind: 'corner', node: -1 }; pieces[a].to = { kind: 'butt', node: -1 }; pieces[a].hosts[1].push(b); }
    }
    chain++;
  };
  for (const c of chains(nodes, arms, depth)) add(c.pts, c.from, c.to, c.closed);
  for (const pts of loops) add(pts, tipEnd, tipEnd, true);
  for (const [x, y] of blobs) add(blobLine(x, y, sd, w, h), tipEnd, tipEnd);

  /* ---- a stem that a bowl sets out from and comes back to is one stroke, though the graph saw a loop with a tail ---- */
  nodes.forEach((n, id) => {
    const ends: [number, 0 | 1][] = [];
    pieces.forEach((p, i) => { if (p.from.node === id) ends.push([i, 0]); if (p.to.node === id) ends.push([i, 1]); });
    for (const [i, si] of ends) for (const [j, sj] of ends) {
      if (i >= j || pieces[i].dead || pieces[j].dead || nodes[id].arms.every((q) => q.a !== q.b)) continue;
      const a = si ? pieces[i].pts : backwards(pieces[i].pts), b = sj ? backwards(pieces[j].pts) : pieces[j].pts;
      const la = armLength(a), lb = armLength(b), ca = Math.min(n.r * 1.4, la * 0.44), cb = Math.min(n.r * 1.4, lb * 0.44);
      const [ax, ay] = pointAlong(a, la - ca), [bx, by] = pointAlong(b, cb), [px, py] = pointAlong(a, Math.max(0, la - ca - n.r * 1.5)), [qx, qy] = pointAlong(b, Math.min(lb, cb + n.r * 1.5));
      const ux = ax - px, uy = ay - py, vx = qx - bx, vy = qy - by;
      if (ux * vx + uy * vy < 0.95 * Math.hypot(ux, uy) * Math.hypot(vx, vy) || Math.abs(Math.log(pieces[i].wide / pieces[j].wide)) > 0.35) continue;
      const p = pieces[i], q = pieces[j];
      const start = si ? [p.from, p.hosts[0]] as const : [p.to, p.hosts[1]] as const, stop = sj ? [q.from, q.hosts[0]] as const : [q.to, q.hosts[1]] as const;
      pieces[i] = { ...p, pts: [...slicePath(a, 0, la - ca), ...slicePath(b, cb, lb)], from: start[0], to: stop[0], hosts: [[...start[1]], [...stop[1]]] };
      q.dead = true;
      for (const o of pieces) o.hosts = o.hosts.map((list) => list.map((k) => (k === j ? i : k))) as [number[], number[]];
    }
  });

  /* ---- who meets whom ---- */
  nodes.forEach((n, id) => {
    if (n.arms.length < 3) return;
    const ends: [number, 0 | 1][] = [];
    pieces.forEach((p, i) => { if (p.dead) return; if (p.from.node === id) ends.push([i, 0]); if (p.to.node === id) ends.push([i, 1]); });
    let hosts = pieces.flatMap((p, i) => (p.dead || ends.some(([e]) => e === i) || nearestOn(p.pts, n.x, n.y).d > Math.max(2, n.r * 0.6) ? [] : [i]));
    // The bar of an R comes back to the stem it set out from: that end goes under its own column.
    const own = ends.length === 1 ? pieces[ends[0][0]] : null, away = own ? Math.round(n.r * 3) * 2 : 0;
    if (!hosts.length && own && own.pts.length > away * 2 && nearestOn(ends[0][1] ? own.pts.slice(0, -away) : own.pts.slice(away), n.x, n.y).d < n.r * 0.6) own.hosts[ends[0][1]].push(ends[0][0]);
    else if (!hosts.length && ends.length) {
      // Nobody runs straight through: the broadest column takes the corner, the others go under it.
      const [top, side] = ends.reduce((p, q) => (weight(pieces[q[0]]) > weight(pieces[p[0]]) ? q : p));
      if (side) pieces[top].to = tipEnd; else pieces[top].from = tipEnd;
      hosts = [top];
    } else for (const a of hosts) for (const b of hosts) if (weight(pieces[a]) < weight(pieces[b])) pieces[a].beneath.push(b);
    for (const [i, side] of ends) if (!hosts.includes(i)) pieces[i].hosts[side].push(...hosts);
  });

  /* ---- each column's own width, blind to the bulges where others join ---- */
  for (const p of pieces) {
    if (!p.closed) {
      const pts = resamplePath(p.pts, STEP), line = ruled(pts, depth);
      p.straight = line !== pts;
      p.pts = line;
    }
    p.own = ownWidth(p, zones, depth);
  }
  const claim = claims(pieces, w, h);
  const strokes: StitchStroke[] = [];
  const index = new Map<number, number>();
  pieces.forEach((p, i) => {
    if (p.dead) return;
    const mid = p.closed ? closeLoop(p, depth) : finishEnds(p, pieces, depth);
    const s = mid && measure(mid, p, i, zones, claim, w, h, depth);
    if (!s) return;
    index.set(i, strokes.length);
    s.under = [...p.hosts[0], ...p.hosts[1]];
    s.beneath = p.beneath;
    strokes.push(s);
  });
  const renamed = (list: number[]) => list.flatMap((i) => (index.has(i) ? [index.get(i)!] : []));
  for (const s of strokes) { s.under = renamed(s.under); s.beneath = renamed(s.beneath); }
  return { strokes, sd };
}

const stitchMedian = (a: number[]) => a.slice().sort((p, q) => p - q)[a.length >> 1] ?? 1;
const radiiAlong = (p: number[], depth: StitchDepth) => { const o: number[] = []; for (let i = 0; i < p.length; i += 2) o.push(Math.max(0.6, depth(p[i], p[i + 1]))); return o; };
const weight = (p: StitchPiece) => p.wide * p.wide * Math.min(p.pts.length, p.wide * 14);
function nearestOn(p: number[], x: number, y: number) {
  let d = Infinity, i = 0;
  for (let k = 0; k < p.length; k += 2) { const q = Math.hypot(p[k] - x, p[k + 1] - y); if (q < d) { d = q; i = k / 2; } }
  return { d, i };
}

/** Zhang–Suen thinning, then the redundant corner pixels are dropped so every line is one pixel wide. */
function thinShape(data: Uint8ClampedArray, w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) m[y * w + x] = data[y * w + x] > 127 ? 1 : 0;
  let live: number[] = [];
  for (let i = 0; i < m.length; i++) if (m[i]) live.push(i);
  const drop: number[] = [];
  for (let changed = true; changed;) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      drop.length = 0;
      for (const i of live) {
        const n = m[i - w], ne = m[i - w + 1], e = m[i + 1], se = m[i + w + 1], s = m[i + w], sw = m[i + w - 1], we = m[i - 1], nw = m[i - w - 1];
        const count = n + ne + e + se + s + sw + we + nw;
        if (count < 2 || count > 6) continue;
        const turns = +(!n && ne) + +(!ne && e) + +(!e && se) + +(!se && s) + +(!s && sw) + +(!sw && we) + +(!we && nw) + +(!nw && n);
        if (turns !== 1) continue;
        if (pass ? n * e * we || n * s * we : n * e * s || e * s * we) continue;
        drop.push(i);
      }
      if (drop.length) { changed = true; for (const i of drop) m[i] = 0; live = live.filter((i) => m[i]); }
    }
  }
  for (const i of live) {
    const n = m[i - w], e = m[i + 1], s = m[i + w], we = m[i - 1];
    if ((n && e && !s && !we && !m[i + w - 1]) || (e && s && !n && !we && !m[i - w - 1]) || (s && we && !n && !e && !m[i - w + 1]) || (we && n && !s && !e && !m[i + w + 1])) m[i] = 0;
  }
  return m;
}

function readGraph(m: Uint8Array, w: number, h: number, depth: (x: number, y: number) => number) {
  const ring = [-w, 1, w, -1, -w + 1, w + 1, w - 1, -w - 1]; // straight neighbours first
  const degree = (i: number) => { let d = 0; for (const o of ring) d += m[i + o]; return d; };
  const owner = new Int32Array(w * h).fill(-1);
  const nodes: StitchNode[] = [];
  const dots: [number, number][] = [];
  const cells: number[][] = [];
  for (let i = w; i < w * (h - 1); i++) {
    if (!m[i] || owner[i] >= 0) continue;
    const d = degree(i);
    if (d === 0) dots.push([i % w, (i / w) | 0]);
    if (d === 2 || d === 0) continue;
    const mine = [i];
    owner[i] = nodes.length;
    if (d > 2) for (let k = 0; k < mine.length; k++) for (const o of ring) { const j = mine[k] + o; if (m[j] && owner[j] < 0 && degree(j) > 2) { owner[j] = nodes.length; mine.push(j); } }
    let x = 0, y = 0;
    for (const j of mine) { x += j % w; y += (j / w) | 0; }
    x = x / mine.length; y = y / mine.length;
    nodes.push({ x, y, r: Math.max(1, depth(x, y)), arms: [] });
    cells.push(mine);
  }
  const seen = new Uint8Array(w * h);
  const arms: StitchArm[] = [];
  const walk = (from: number, start: number, home: number) => {
    const pts: number[] = [];
    let prev = from, at = start, end = -1;
    for (;;) {
      seen[at] = 1;
      pts.push(at % w, (at / w) | 0);
      let go = -1;
      for (const o of ring) {
        const j = at + o;
        if (!m[j] || j === prev) continue;
        if (owner[j] >= 0) { if (owner[j] !== home || pts.length > 6) { end = owner[j]; break; } }
        else if (!seen[j] && go < 0) go = j;
      }
      if (end >= 0 || go < 0) break;
      prev = at;
      at = go;
    }
    return { pts, end };
  };
  cells.forEach((mine, id) => {
    for (const c of mine) for (const o of ring) {
      const j = c + o;
      if (!m[j] || owner[j] >= 0 || seen[j]) continue;
      const { pts, end } = walk(c, j, id);
      if (end < 0) continue;
      const arm = { a: id, b: end, pts: [nodes[id].x, nodes[id].y, ...pts, nodes[end].x, nodes[end].y] };
      arms.push(arm);
      nodes[id].arms.push(arm);
      nodes[end].arms.push(arm);
    }
  });
  const loops: number[][] = [];
  for (let i = w; i < w * (h - 1); i++) {
    if (!m[i] || seen[i] || owner[i] >= 0 || degree(i) !== 2) continue;
    const { pts } = walk(-1, i, -1);
    if (pts.length > 12) loops.push(pts);
  }
  return { nodes, arms, loops, dots };
}

const armLength = (p: number[]) => { let s = 0; for (let i = 2; i < p.length; i += 2) s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return s; };
const backwards = (p: number[]) => { const o: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; };

/** Strokes that merely touch are held together by a narrow neck. Cut it, or they would be sewn as one. */
function cutNecks(nodes: StitchNode[], arms: StitchArm[], depth: StitchDepth) {
  for (const arm of arms.slice()) {
    const p = arm.pts, n = p.length / 2, r = radiiAlong(p, depth), run = [0];
    for (let i = 1; i < n; i++) run.push(run[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]));
    let at = -1, least = Infinity;
    for (let i = 1; i < n - 1; i++) {
      if (r[i] >= least) continue;
      // Thick again soon on both sides: a neck. A thin stroke between thick ones is longer than that.
      const side = (d: number) => { for (let j = i; j >= 0 && j < n; j += d) if (r[j] > r[i] * 1.9 + 1 && Math.abs(run[j] - run[i]) < r[j] * 1.25) return true; return false; };
      if (side(1) && side(-1)) { at = i; least = r[i]; }
    }
    if (at < 0) continue;
    const loose = (pts: number[], from: number) => {
      if (pts.length < 4) return;
      const id = nodes.length, half = { a: from, b: id, pts };
      nodes.push({ x: pts[pts.length - 2], y: pts[pts.length - 1], r: 1, arms: [half] });
      nodes[from].arms.push(half);
      arms.push(half);
    };
    arms.splice(arms.indexOf(arm), 1);
    for (const k of new Set([arm.a, arm.b])) nodes[k].arms = nodes[k].arms.filter((q) => q !== arm);
    loose(p.slice(0, at * 2 + 2), arm.a);
    loose(backwards(p.slice(at * 2)), arm.b);
  }
}

/** Remove what is a corner of the ink and not a stroke, and pull split crossings back into one point. */
function tidyGraph(nodes: StitchNode[], arms: StitchArm[], depth: StitchDepth) {
  const detach = (arm: StitchArm) => {
    arms.splice(arms.indexOf(arm), 1);
    for (const n of [arm.a, arm.b]) nodes[n].arms = nodes[n].arms.filter((q) => q !== arm);
  };
  const joinTwo = (id: number) => {
    const n = nodes[id];
    if (n.arms.length !== 2 || n.arms[0] === n.arms[1]) return;
    const [p, q] = n.arms;
    const head = p.b === id ? p.pts : backwards(p.pts);
    const tail = q.a === id ? q.pts : backwards(q.pts);
    const arm = { a: p.b === id ? p.a : p.b, b: q.a === id ? q.b : q.a, pts: [...head, ...tail.slice(2)] };
    detach(p);
    detach(q);
    arms.push(arm);
    nodes[arm.a].arms.push(arm);
    nodes[arm.b].arms.push(arm);
  };
  /** How far an arm sticks out of the disc it grows from, in disc radii; Infinity when it is a stroke for sure. */
  const spur = (arm: StitchArm, root: number) => {
    const tip = arm.a === root ? arm.b : arm.a;
    if (arm.a === arm.b || nodes[tip].arms.length !== 1) return Infinity;
    const p = arm.a === root ? arm.pts : backwards(arm.pts), len = armLength(p), r = nodes[root].r;
    const at = (u: number) => depth(...pointAlong(p, len * u));
    const out = (len + Math.max(0, at(1)) - r) / r;
    // The skeleton runs into every corner of a triangle, thinning all the way; a stroke keeps its width for a while.
    const thins = at(0.88) < at(0.45) * 0.55 && at(0.5) < r * 0.8;
    return out < 0.45 || (thins && out < 1.25) ? out : Infinity;
  };
  for (let round = 0; round < 4; round++) {
    let changed = false;
    nodes.forEach((n, id) => {
      if (n.arms.length < 3) return;
      const all = n.arms.map((arm) => ({ arm, out: spur(arm, id) })).sort((p, q) => q.out - p.out);
      const solid = all.filter((q) => q.out === Infinity).length;
      if (solid === 2 && all.length === 3) {
        // The short end of a bar that something else stands on is no corner: without it the two would become one bent stroke.
        const [p, q, e] = all.map(({ arm }) => heading(n, id, arm, depth));
        const line = (a: { x: number; y: number }, b: { x: number; y: number }) => -(a.x * b.x + a.y * b.y);
        if (line(p, q) < 0.5 && Math.max(line(p, e), line(q, e)) > 0.88) return;
      }
      // A blob has nothing but corners: keep its long axis.
      all.slice(Math.max(solid, solid ? 1 : 2)).forEach((q) => { detach(q.arm); changed = true; });
    });
    nodes.forEach((_, i) => joinTwo(i));
    for (const s of arms.slice()) {
      const a = nodes[s.a], b = nodes[s.b];
      if (s.a === s.b || a.arms.length < 3 || b.arms.length < 3 || !arms.includes(s)) continue;
      const gap = armLength(s.pts) / Math.max(a.r, b.r);
      if (gap > 1.2 && !(gap < 2.6 && crossed(nodes, s, depth))) continue;
      detach(s);
      changed = true;
      const u = a.r / (a.r + b.r);
      a.x = a.x * u + b.x * (1 - u);
      a.y = a.y * u + b.y * (1 - u);
      a.r = Math.max(a.r, b.r);
      for (const q of b.arms.slice()) { if (q.a === s.b) q.a = s.a; if (q.b === s.b) q.b = s.a; if (!a.arms.includes(q)) a.arms.push(q); }
      b.arms = [];
      for (const q of a.arms) {
        if (q.a === s.a) { q.pts[0] = a.x; q.pts[1] = a.y; }
        if (q.b === s.a) { q.pts[q.pts.length - 2] = a.x; q.pts[q.pts.length - 1] = a.y; }
      }
    }
    if (!changed) break;
  }
}

/** Direction in which an arm leaves a node, taken clear of the bend at the crossing but before the next corner. */
function heading(n: StitchNode, id: number, arm: StitchArm, depth: StitchDepth) {
  const p = arm.a === id ? arm.pts : backwards(arm.pts), len = armLength(p);
  const s0 = Math.min(n.r * 0.95, len * 0.4), s1 = Math.min(len, s0 + Math.max(6, n.r * 1.5));
  const near = pointAlong(p, s0), far = pointAlong(p, s1);
  const d = Math.hypot(far[0] - near[0], far[1] - near[1]);
  return { arm, r: Math.max(0.6, depth(...pointAlong(p, (s0 + s1) / 2))), x: d > 0.5 ? (far[0] - near[0]) / d : 0, y: d > 0.5 ? (far[1] - near[1]) / d : 0 };
}

/** An X of two thick strokes comes out of the thinning as >–<. Is this short arm the bar of one? */
function crossed(nodes: StitchNode[], bar: StitchArm, depth: StitchDepth): boolean {
  const ways = [bar.a, bar.b].map((id) => nodes[id].arms.filter((q) => q !== bar).map((q) => heading(nodes[id], id, q, depth)));
  if (ways[0].length !== 2 || ways[1].length !== 2) return false;
  const line = (p: { x: number; y: number }, q: { x: number; y: number }) => -(p.x * q.x + p.y * q.y);
  const [[a, b], [c, d]] = ways;
  const over = Math.max(Math.min(line(a, c), line(b, d)), Math.min(line(a, d), line(b, c)));
  return over > 0.78 && line(a, b) < 0.8 && line(c, d) < 0.8;
}

/** Follow each stroke straight through the crossings it passes. */
function chains(nodes: StitchNode[], arms: StitchArm[], depth: StitchDepth) {
  // Which arm continues which, at which node.
  const through = new Map<StitchArm, { a?: StitchArm; b?: StitchArm }>();
  arms.forEach((s) => through.set(s, {}));
  nodes.forEach((n, id) => {
    if (n.arms.length < 3) return;
    const ways = n.arms.filter((arm) => arm.a !== arm.b).map((arm) => heading(n, id, arm, depth));
    const score = (i: number, j: number) => -(ways[i].x * ways[j].x + ways[i].y * ways[j].y) - 0.16 * Math.abs(Math.log(ways[i].r / ways[j].r));
    // The best set of pairs, not the best pair first: at an X the two shallow legs must not be taken for one arch.
    let best: [number, number][] = [], top = 0;
    const search = (left: number[], pairs: [number, number][], sum: number) => {
      if (pairs.length && sum > top && (pairs.length === 1 || pairs.every(([i, j]) => score(i, j) > 0.7))) { top = sum; best = pairs; }
      if (left.length < 2) return;
      const [i, ...rest] = left;
      search(rest, pairs, sum);
      for (const j of rest) { const q = score(i, j); if (q > 0.5) search(rest.filter((k) => k !== j), [...pairs, [i, j]], sum + q - 0.4); }
    };
    search(ways.slice(0, 7).map((_, i) => i), [], 0);
    for (const [i, j] of best) {
      const p = ways[i].arm, q = ways[j].arm;
      through.get(p)![p.a === id ? 'a' : 'b'] = q;
      through.get(q)![q.a === id ? 'a' : 'b'] = p;
    }
  });
  const done = new Set<StitchArm>();
  const out: { pts: number[]; from: StitchEnd; to: StitchEnd; closed: boolean }[] = [];
  const endAt = (id: number): StitchEnd => (id < 0 || nodes[id].arms.length < 3 ? { kind: 'tip', node: -1 } : { kind: 'butt', node: id });
  const run = (first: StitchArm, startNode: number, ring = false) => {
    let arm = first, from = startNode;
    let pts: number[] = [];
    for (;;) {
      done.add(arm);
      const p = arm.a === from ? arm.pts : backwards(arm.pts);
      const to = arm.a === from ? arm.b : arm.a;
      const next = through.get(arm)![to === arm.b && arm.a === from ? 'b' : 'a'];
      // Skeletons bend towards the crossing: leave those points out and bridge the gap straight.
      const len = armLength(p);
      const cutIn = pts.length || ring ? Math.min(nodes[from].r * 1.4, len * 0.44) : 0;
      const cutOut = next && (ring || !done.has(next)) ? Math.min(nodes[to].r * 1.4, len * 0.44) : 0;
      pts = pts.concat(slicePath(p, cutIn, len - cutOut));
      if (!next || done.has(next)) return ring ? { pts, from: endAt(-1), to: endAt(-1), closed: true } : { pts, from: endAt(startNode), to: endAt(to), closed: false };
      arm = next;
      from = to;
    }
  };
  for (const s of arms) {
    if (done.has(s)) continue;
    const t = through.get(s)!;
    if (!t.a) out.push(run(s, s.a));
    else if (!t.b) out.push(run(s, s.b));
  }
  for (const s of arms) if (!done.has(s)) out.push(run(s, s.a, true)); // rings that only have crossings on them
  return out;
}

function pointAlong(p: number[], s: number): [number, number] {
  for (let i = 2; i < p.length; i += 2) {
    const d = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    if (s <= d && d > 0) return [p[i - 2] + ((p[i] - p[i - 2]) * s) / d, p[i - 1] + ((p[i + 1] - p[i - 1]) * s) / d];
    s -= d;
  }
  return [p[p.length - 2], p[p.length - 1]];
}
function slicePath(p: number[], from: number, to: number): number[] {
  const out: number[] = [...pointAlong(p, Math.max(0, from))];
  let s = 0;
  for (let i = 2; i < p.length; i += 2) {
    s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    if (s > from + 0.01 && s < to - 0.01) out.push(p[i], p[i + 1]);
  }
  out.push(...pointAlong(p, Math.max(from, to)));
  return out;
}
function resamplePath(p: number[], step: number): number[] {
  const len = armLength(p);
  const n = Math.max(1, Math.round(len / step));
  const out: number[] = [p[0], p[1]];
  let i = 2, s = 0;
  for (let k = 1; k <= n; k++) {
    const want = (len * k) / n;
    for (;;) {
      const d = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      if (s + d >= want - 1e-6 || i >= p.length - 2) {
        const u = d ? clamp((want - s) / d) : 1;
        out.push(p[i - 2] + (p[i] - p[i - 2]) * u, p[i - 1] + (p[i + 1] - p[i - 1]) * u);
        break;
      }
      s += d;
      i += 2;
    }
  }
  return out;
}
/** Gaussian smoothing of interleaved values. Open ends are mirrored through the end point, so they stay put. */
function smoothPath(p: number[], size: number, sigma: number, closed = false): number[] {
  const n = p.length / size;
  if (sigma < 0.3 || n < 3) return p.slice();
  const R = Math.min(Math.ceil(sigma * 2.5), closed ? 1e9 : n - 1);
  const k = Array.from({ length: R + 1 }, (_, i) => Math.exp((-i * i) / (2 * sigma * sigma)));
  const out = new Array<number>(p.length);
  for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) {
    let sum = 0, w = 0;
    for (let q = -R; q <= R; q++) {
      let j = i + q, v: number;
      if (closed) v = p[(((j % n) + n) % n) * size + c];
      else if (j < 0) v = 2 * p[c] - p[-j * size + c];
      else if (j >= n) v = 2 * p[(n - 1) * size + c] - p[(2 * (n - 1) - j) * size + c];
      else v = p[j * size + c];
      const g = k[Math.abs(q)];
      sum += v * g;
      w += g;
    }
    out[i * size + c] = sum / w;
  }
  return out;
}

/** The skeleton of a square end runs off into one of its corners, and that of a serif climbs into its head. Take both back. */
function cleanTip(raw: number[], depth: StitchDepth): number[] {
  const p = resamplePath(raw, STEP), r = radiiAlong(p, depth), n = r.length, wide = stitchMedian(r);
  let k = n - 1;
  const full = Math.max(...r.slice(-Math.ceil(Math.min(n, wide * 2.2))));
  while (k > 0 && r[k] < full * 0.86) k--;
  // A long taper is a brush leaving the paper, not a corner.
  if (n - 1 - k > full * 1.75 || k < n * 0.4) k = n - 1;
  if (r[k] > wide * 1.45) {
    let j = k;
    while (j > 0 && r[j] > wide * 1.45) j--;
    if (j > n * 0.4 && k - j < full * 2.6) k = Math.max(1, j - Math.round(wide));
  }
  return p.slice(0, k * 2 + 2);
}

/** Where a line has to be cut into two columns. Even bends stay whole: their stitches fan around the corner. */
function splitCorners(raw: number[], depth: StitchDepth, closed: boolean): { parts: number[][]; closed: boolean } {
  let p = resamplePath(closed ? [...raw, raw[0], raw[1]] : raw, STEP);
  if (closed) p = p.slice(0, -2);
  p = smoothPath(p, 2, 1.5, closed);
  const n = p.length / 2;
  if (n < 8) return { parts: [p], closed };
  const radii = radiiAlong(p, depth);
  const r = stitchMedian(radii);
  const at = (i: number) => (closed ? ((i % n) + n) % n : clamp(i, 0, n - 1));
  const X = (i: number) => p[at(i) * 2], Y = (i: number) => p[at(i) * 2 + 1];
  const a0 = Math.max(1, Math.round(r * 0.35)), a1 = Math.max(4, Math.round(r * 1.7));
  const turnAt = (i: number, near: number, far: number) => {
    const ux = X(i - near) - X(i - far), uy = Y(i - near) - Y(i - far), vx = X(i + far) - X(i + near), vy = Y(i + far) - Y(i + near);
    return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
  };
  const lo = closed ? 0 : a1, hi = closed ? n : n - a1;
  const bend = new Array<number>(n).fill(0);
  for (let i = lo; i < hi; i++) {
    const wide = turnAt(i, a0, a1);
    if (wide < 0.7) continue;
    // A square corner of the ink wants two columns lapped square; a round one wants the stitches to fan.
    if (wide > 1.15) {
      let ox = X(i - a0) - X(i - a1) - X(i + a1) + X(i + a0), oy = Y(i - a0) - Y(i - a1) - Y(i + a1) + Y(i + a0);
      const ol = Math.hypot(ox, oy) || 1, own = radii[at(i)];
      ox /= ol; oy /= ol;
      let out = own * 0.8;
      while (out < own * 3 && depth(X(i) + ox * out, Y(i) + oy * out) > 0) out += 0.5;
      if (out > own * 1.27) { bend[i] = wide; continue; }
    }
    // Thin into thick, or a turn sharper than a right angle, cannot be sewn in one go.
    const side = (d: number) => { const o: number[] = []; for (let q = a1; q <= a1 * 2.2; q++) o.push(radii[at(i + d * q)]); return stitchMedian(o); };
    const uneven = Math.abs(Math.log(side(1) / side(-1))) > 0.42;
    const sharp = turnAt(i, a0 >> 1, Math.max(3, a1 >> 1)) > wide * 0.62;
    if (wide > 2.05 || (((uneven && wide > 1.25) || wide > 1.85) && sharp)) bend[i] = wide;
  }
  const cuts: number[] = closed ? [] : [0];
  for (let i = lo; i < hi; i++) {
    if (!bend[i]) continue;
    let top = true;
    for (let q = -a1; q <= a1; q++) { const v = bend[at(i + q)]; if (v > bend[i] || (q < 0 && v === bend[i])) top = false; }
    if (top && (closed || i - cuts[cuts.length - 1] > r * 1.1)) cuts.push(i);
  }
  if (!closed) cuts.push(n - 1);
  if (closed && !cuts.length) return { parts: [p], closed: true };
  const parts: number[][] = [];
  if (closed) cuts.push(cuts[0] + n);
  for (let k = 1; k < cuts.length; k++) {
    const q: number[] = [];
    for (let i = cuts[k - 1]; i <= cuts[k]; i++) q.push(X(i), Y(i));
    parts.push(q);
  }
  return { parts, closed: false };
}

/** A line through the middle of a patch of ink, along its longest side. */
function blobLine(x0: number, y0: number, sd: Float32Array, w: number, h: number): number[] {
  const seen = new Set([y0 * w + x0]);
  for (const i of seen) for (const o of [1, -1, w, -w]) { const j = i + o; if (j >= 0 && j < w * h && sd[j] < 0) seen.add(j); }
  let mx = 0, my = 0, xx = 0, xy = 0, yy = 0;
  for (const i of seen) { mx += i % w; my += (i / w) | 0; }
  mx /= seen.size; my /= seen.size;
  for (const i of seen) { const x = (i % w) - mx, y = ((i / w) | 0) - my; xx += x * x; xy += x * y; yy += y * y; }
  // Round dots are sewn at a slant, as a brush would leave them.
  const a = Math.hypot(xx - yy, 2 * xy) < (xx + yy) * 0.14 ? 0.95 : 0.5 * Math.atan2(2 * xy, xx - yy);
  const l = Math.sqrt(seen.size) * 0.22 + 1;
  return [mx - Math.cos(a) * l, my - Math.sin(a) * l, mx, my, mx + Math.cos(a) * l, my + Math.sin(a) * l];
}

/** Skeletons lean towards whatever joins them. A stroke that is straight wherever it is alone is straight all the way. */
function ruled(p: number[], depth: StitchDepth): number[] {
  const r = radiiAlong(p, depth), n = r.length;
  if (n < 8) return p;
  const thin = r.slice().sort((a, b) => a - b)[Math.floor(n * 0.3)], wide = stitchMedian(r);
  let use = r.flatMap((v, i) => (v <= thin * 1.05 + 0.4 ? [i] : []));
  if (use.length < n * 0.25) return p;
  let mx = 0, my = 0, ux = 0, uy = 0;
  const off = (i: number) => Math.abs((p[i * 2] - mx) * uy - (p[i * 2 + 1] - my) * ux);
  for (let turn = 0; turn < 3; turn++) {
    mx = 0; my = 0;
    for (const i of use) { mx += p[i * 2] / use.length; my += p[i * 2 + 1] / use.length; }
    let xx = 0, xy = 0, yy = 0;
    for (const i of use) { const x = p[i * 2] - mx, y = p[i * 2 + 1] - my; xx += x * x; xy += x * y; yy += y * y; }
    const a = 0.5 * Math.atan2(2 * xy, xx - yy);
    ux = Math.cos(a); uy = Math.sin(a);
    // Within a degree or so of upright or level, that is what was meant.
    if (Math.abs(ux) < 0.022) { ux = 0; uy = 1; } else if (Math.abs(uy) < 0.022) { ux = 1; uy = 0; }
    const near = use.filter((i) => off(i) < wide * 0.05 + 0.5);
    if (near.length < use.length * 0.6 || near.length < n * 0.2) return p;
    use = near;
  }
  const along = (i: number) => (p[i * 2] - mx) * ux + (p[i * 2 + 1] - my) * uy;
  const a = along(0), b = along(n - 1);
  if (Math.abs(along(use[use.length - 1]) - along(use[0])) < Math.abs(b - a) * 0.35) return p;
  // Where it strays further, the straight way has to lie in the ink as well: a hook is not a leaning stem.
  for (let i = 0; i < n; i++) if (off(i) > wide * 0.4 && depth(mx + ux * along(i), my + uy * along(i)) < thin * 0.8) return p;
  return resamplePath([mx + ux * a, my + uy * a, mx + ux * b, my + uy * b], STEP);
}

/** Half width along a piece. Inside a meeting place the value is carried over from outside it. */
function ownWidth(p: StitchPiece, zones: StitchZone[], depth: StitchDepth): number[] {
  const r = radiiAlong(p.pts, depth), n = r.length;
  const free = r.map((_, i) => !zones.some((z) => Math.hypot(p.pts[i * 2] - z.x, p.pts[i * 2 + 1] - z.y) < z.r * 1.15));
  if (!free.some(Boolean)) { const least = Math.min(...r); return r.map(() => Math.max(least, p.wide * 0.6)); }
  const out = r.slice();
  for (let i = 0; i < n; i++) {
    if (free[i]) continue;
    let a = i, b = i;
    while (a >= 0 && !free[a]) a--;
    while (b < n && !free[b]) b++;
    const va = a >= 0 ? r[a] : r[b], vb = b < n ? r[b] : r[a];
    out[i] = Math.min(r[i] * 1.02, va + (vb - va) * (a >= 0 && b < n ? (i - a) / (b - a) : 0));
  }
  return out;
}

/** Which piece each ink pixel belongs to, and where along it: the one whose brush covers it deepest. -1 where no brush went. */
interface StitchClaim { owner: Int16Array; at: Int32Array }
function claims(pieces: StitchPiece[], w: number, h: number): StitchClaim {
  const owner = new Int16Array(w * h).fill(-1), at = new Int32Array(w * h), best = new Float32Array(w * h);
  pieces.forEach((p, id) => {
    if (p.dead) return;
    for (let i = 0; i < p.own.length; i++) {
      const x = p.pts[i * 2], y = p.pts[i * 2 + 1], r = p.own[i];
      for (let v = Math.max(0, Math.ceil(y - r)); v <= Math.min(h - 1, y + r); v++) for (let u = Math.max(0, Math.ceil(x - r)); u <= Math.min(w - 1, x + r); u++) {
        const d = r - Math.hypot(u - x, v - y);
        if (d > best[v * w + u]) { best[v * w + u] = d; owner[v * w + u] = id; at[v * w + u] = i; }
      }
    }
  });
  return { owner, at };
}

/** Run a free end out to the edge of the ink, and a meeting end just far enough under its neighbour. */
function finishEnds(piece: StitchPiece, pieces: StitchPiece[], depth: StitchDepth): number[] | null {
  const r = piece.wide;
  const finish = (q: number[], end: StitchEnd, hosts: number[]): number[] => {
    // q runs towards the end that is being finished.
    const len = armLength(q);
    const last = Math.max(0.6, depth(q[q.length - 2], q[q.length - 1]));
    const lap = end.kind !== 'tip';
    const trim = lap ? Math.min(len * 0.45, Math.max(last, r) * 1.1) : Math.min(len * 0.3, last * 0.3);
    q = slicePath(q, 0, len - trim);
    const rest = len - trim;
    const a = pointAlong(q, Math.max(0, rest - Math.max(6, r * (lap ? 1.3 : 2.2))));
    const x = q[q.length - 2], y = q[q.length - 1];
    let dx = x - a[0], dy = y - a[1];
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    let go = 0;
    if (end.kind === 'butt') {
      // Slide under until the whole width of this column is hidden: at a slant that takes longer on one side.
      const most = trim + Math.max(last, r) * 7;
      const hidden = () => {
        const cx = x + dx * go, cy = y + dy * go;
        for (const i of hosts) {
          const near = nearestOn(pieces[i].pts, cx, cy), p = pieces[i].pts, k = clamp(near.i, 1, p.length / 2 - 2) * 2;
          const hx = p[k + 2] - p[k - 2], hy = p[k + 3] - p[k - 1];
          if (near.d < pieces[i].own[near.i] * 0.3 && Math.abs(hx * dx + hy * dy) < 0.75 * Math.hypot(hx, hy)) return true;
        }
        for (let q = -r; q <= r; q += Math.max(1, r / 5)) {
          const u = cx - dy * q, v = cy + dx * q;
          if (depth(u, v) > 0 && !hosts.some((i) => { const near = nearestOn(pieces[i].pts, u, v); return near.d < pieces[i].own[near.i] * 0.85; })) return false;
        }
        return true;
      };
      while (go < most && !hidden()) go += 1;
    } else {
      while (depth(x + dx * (go + 0.5), y + dy * (go + 0.5)) > 0.35) go += 0.5;
      // An end is seldom square: go on beyond the edge and let measure() take what ink there is to either side.
      go += Math.max(last, r) * 1.1;
    }
    return go > 0.2 ? [...q, x + dx * go, y + dy * go] : q;
  };
  let p = finish(piece.pts, piece.to, piece.hosts[1]);
  p = backwards(finish(backwards(p), piece.from, piece.hosts[0]));
  if (armLength(p) < 1.5) return null;
  return smoothPath(resamplePath(p, STEP), 2, r * 0.5);
}

function closeLoop(piece: StitchPiece, depth: StitchDepth): number[] {
  const p = piece.pts, n = p.length / 2, r = Math.max(1, depth(p[0], p[1]));
  // Hide the seam on the straightest stretch.
  const k = Math.min(n >> 2, Math.ceil(r * 1.5));
  let from = 0, best = -1;
  for (let i = 0; i < n; i++) {
    const a = ((i + n - k) % n) * 2, b = ((i + k) % n) * 2, chord = Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]);
    if (chord > best + 0.01) { best = chord; from = i; }
  }
  return smoothPath([...p.slice(from * 2), ...p.slice(0, from * 2)], 2, r * 0.45, true);
}

/** Normals and widths along a finished centre line. */
function measure(p: number[], piece: StitchPiece, id: number, zones: StitchZone[], claim: StitchClaim, w: number, h: number, depth: StitchDepth): StitchStroke | null {
  const n = p.length / 2, closed = piece.closed;
  if (n < 3) return null;
  const get = (i: number) => (closed ? ((i % n) + n) % n : clamp(i, 0, n - 1));
  let nor: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = get(i - 1), b = get(i + 1);
    const dx = p[b * 2] - p[a * 2], dy = p[b * 2 + 1] - p[a * 2 + 1];
    const d = Math.hypot(dx, dy) || 1;
    nor.push(-dy / d, dx / d);
  }
  nor = smoothPath(nor, 2, piece.wide * 0.8, closed);
  for (let i = 0; i < n; i++) { const d = Math.hypot(nor[i * 2], nor[i * 2 + 1]) || 1; nor[i * 2] /= d; nor[i * 2 + 1] /= d; }
  const past = new Array<boolean>(n).fill(false);
  const lapped = [piece.from.kind !== 'tip', piece.to.kind !== 'tip'];
  const seat = Array.from({ length: n }, (_, i) => nearestOn(piece.pts, p[i * 2], p[i * 2 + 1]).i), size = piece.pts.length / 2;
  /** Is this spot another stroke's, or a far part of this one that comes back? */
  const theirs = (x: number, y: number, i: number) => {
    const u = Math.round(x), v = Math.round(y), k = v * w + u, c = u >= 0 && v >= 0 && u < w && v < h ? claim.owner[k] : -1;
    if (c < 0) return false;
    if (c !== id) return true;
    const gap = Math.abs(claim.at[k] - seat[i]);
    return Math.min(gap, closed ? size - gap : gap) > piece.wide * 5;
  };
  /* Distance to the edge of the ink on one side, and whether that edge is this stroke's own. */
  const far = [new Array<number>(n).fill(0), new Array<number>(n).fill(0)], mine = [new Array<boolean>(n).fill(false), new Array<boolean>(n).fill(false)], cap = [new Array<number>(n).fill(1e9), new Array<number>(n).fill(1e9)];
  const own = seat.map((k) => piece.own[k]);
  for (let i = 0; i < n; i++) {
    const x = p[i * 2], y = p[i * 2 + 1];
    if (!closed && depth(x, y) <= 0) { past[i] = true; continue; }
    const meets = zones.some((z) => Math.hypot(x - z.x, y - z.y) < z.r * 1.6 + own[i] * 0.5);
    // How fast the stitches turn here, and to which side: on the inside they may not cross.
    const a = get(i - 2), b = get(i + 2);
    const turn = (nor[a * 2] * nor[b * 2 + 1] - nor[a * 2 + 1] * nor[b * 2]) / 4;
    for (const c of [0, 1]) {
      const side = c ? -1 : 1, nx = nor[i * 2] * side, ny = nor[i * 2 + 1] * side;
      if (turn * side > 0.004) cap[c][i] = 1 / (turn * side);
      let s = 0, met = false;
      while (s < cap[c][i] && depth(x + nx * (s + 0.4), y + ny * (s + 0.4)) > 0) {
        s += 0.4;
        met ||= s > own[i] * 0.8 && theirs(x + nx * s, y + ny * s, i);
      }
      far[c][i] = s;
      // Where strokes meet, an edge much further away than usual is somebody else's.
      mine[c][i] = !met && !(meets && s > own[i] * 1.22);
    }
  }
  // Edges run straight on through a meeting place, from where they are last seen before it to where they are seen again.
  const edges = far.map((s, c) => {
    const ok = mine[c].map((v, i) => v && [-3, -2, -1, 1, 2, 3].every((q) => { const j = closed ? get(i + q) : i + q; return j < 0 || j >= n || past[j] || mine[c][j]; }));
    if (!ok.some(Boolean)) return own.slice();
    if (piece.straight) {
      // A straight stroke with parallel sides has one width, whatever leans on it.
      const list = s.filter((_, i) => ok[i]), usual = stitchMedian(list);
      if (list.filter((v) => Math.abs(v - usual) < usual * 0.06 + 0.6).length > list.length * 0.7) return s.map((v, i) => (ok[i] && Math.abs(v - usual) > usual * 0.2 + 0.6 ? v : usual));
    }
    const seen = (i: number, d: number) => { let sum = 0, k = 0; for (let q = 0; q < 6; q++) { const j = closed ? get(i + d * q) : i + d * q; if (j < 0 || j >= n || !ok[j]) break; sum += s[j]; k++; } return sum / k; };
    return s.map((v, i) => {
      if (ok[i]) return v;
      let a = 1, b = 1;
      while (a < n && (closed || i - a >= 0) && !ok[get(i - a)]) a++;
      while (b < n && (closed || i + b < n) && !ok[get(i + b)]) b++;
      const ha = a < n && (closed || i - a >= 0), hb = b < n && (closed || i + b < n);
      const va = ha ? seen(get(i - a), -1) : 0, vb = hb ? seen(get(i + b), 1) : 0;
      return ha && hb ? va + ((vb - va) * a) / (a + b) : ha ? va : vb;
    });
  });
  const left: number[] = [], right: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!past[i]) {
      left.push(Math.max(0.5, Math.min(edges[0][i], far[0][i], cap[0][i])));
      right.push(Math.max(0.5, Math.min(edges[1][i], far[1][i], cap[1][i])));
      continue;
    }
    // Past the end of the line: the nearest run of ink across it, if any, no wider than the stroke was.
    const x = p[i * 2], y = p[i * 2 + 1], nx = nor[i * 2], ny = nor[i * 2 + 1], lap = lapped[i < n / 2 ? 0 : 1];
    const free = (q: number) => q <= edges[0][i] + 1 && q >= -edges[1][i] - 1 && depth(x + nx * q, y + ny * q) > 0 && (lap || !theirs(x + nx * q, y + ny * q, i));
    let from = Infinity;
    for (let s = 0; s < Math.max(edges[0][i], edges[1][i]) && from === Infinity; s += 0.4) for (const q of [s, -s]) if (free(q)) from = q;
    let a = from === Infinity ? 1e6 : from, b = a;
    if (from !== Infinity) { while (free(b + 0.4)) b += 0.4; while (free(a - 0.4)) a -= 0.4; }
    left.push(b);
    right.push(-a);
  }
  // That ink has to hang together with the stroke, or the end would jump over to a neighbour.
  let a = n >> 1, b = a;
  if (past[a]) return null;
  while (a > 0 && !past[a - 1]) a--;
  while (b < n - 1 && !past[b + 1]) b++;
  const joined = (i: number, j: number) => -right[i] < left[j] + 0.5 && left[i] > -right[j] - 0.5 && left[i] + right[i] > 0.8;
  while (a > 0 && past[a - 1] && joined(a - 1, a)) a--;
  while (b < n - 1 && past[b + 1] && joined(b + 1, b)) b++;
  b++;
  if (b - a < 3) return null;
  const cut = (q: number[], size: number) => (closed ? q : q.slice(a * size, b * size));
  return { mid: cut(p, 2), nor: cut(nor, 2), left: smoothPath(cut(left, 1), 1, 1.2, closed), right: smoothPath(cut(right, 1), 1, 1.2, closed), closed, open: [piece.from.kind !== 'butt', piece.to.kind !== 'butt'], under: [], beneath: [] };
}

/* ========================================================================== pieces/stitch/plan */

interface StitchBox { x0: number; y0: number; x1: number; y1: number }
/**
 * The digitiser: decides where every stitch goes and in which order one thread can sew them all.
 * World units are CSS pixels, origin at the centre of the stage, y up.
 */
interface StitchPlan {
  count: number;
  /** Start and end of each stitch: ax, ay, bx, by. */
  ends: Float32Array;
  /** Bed height under start, middle, end (in threads), and thread width. */
  bed: Float32Array;
  /** Random, loft (0 flat … 1 domed), and how wide a hole each end leaves, in threads (0 = the cloth closes over it). */
  tag: Float32Array;
  /** When each stitch is sewn, counted in stitches of even work: letters are phrases, their strokes the beats. */
  pace: Float64Array;
  /** What it takes to pull each stitch out, added up: long ones and turns in direction hold on harder. */
  toil: Float64Array;
  /** Thread width. */
  thread: number;
  /** Everything sewn, in world units, and the same line by line. */
  box: StitchBox;
  lines: StitchBox[];
  /** Slowly varying ground data: r and b the slope of how densely it is sewn round about, x and y;
   *  g when (0..1 of the order), a the first stitch anywhere near (0..1 of the order; 2 = none ever). */
  field: { data: Float32Array; width: number; height: number };
}
interface StitchBrief {
  text: string; font: string; width: number; height: number;
  /** Thread width in em. */
  thread: number;
  /** Longest stitch, in thread widths. */
  longest: number;
  seed: number;
}

const RASTER = 210; // em of the bitmap a glyph is analysed at
const MOST = 14000; // stitches; thicker thread is used beyond this
const SLIP = 0.35; // how unevenly the machine lays its stitches, 0..1

const LAP = 2.4; // how far a column slides under its neighbour, in pitches

const EACH = 9; // numbers per stitch in the sewing list
const RUN = 6; // and in a draft

/** Stitches in bitmap pixels, six numbers each: ax, ay, bx, by, loft, which ends lie on the outline (1 first, 2 second). */
interface Draft { runs: number[][]; w: number; h: number; ox: number; oy: number }

function planStitches(b: StitchBrief): StitchPlan {
  const portrait = b.height > b.width * 1.15;
  const block = fillFrame(setLines(b, b.width * (portrait ? 0.84 : 0.88), b.height * 0.84), b, b.height * (b.height > b.width ? 0.94 : 0.84)); // seen at a slant, height shrinks
  let pitch = Math.max(b.thread, 1.7 / block.size);
  let sewn = sew(block, b, pitch);
  if (sewn.length / EACH > MOST) { pitch *= (sewn.length / EACH / MOST) * 1.05; sewn = sew(block, b, pitch); }
  return pack(sewn, b, block, pitch * block.size);
}

/**
 * Choose the line breaks. Every way of wrapping the text is set once at a fixed size and judged by how large it
 * could be sewn, less something for a stranded last line, for uneven lines and for words broken in two.
 */
function setLines(b: StitchBrief, wide: number, tall: number): TextBlock {
  const S = 100;
  // Lines sit as close as this text lets them: capitals need no room for descenders.
  const pen = measurer(b.font, S);
  let up = 0, down = 0;
  for (const ch of new Set(graphemes(b.text.replace(/\s/g, '')))) { const m = pen.measureText(ch); up = Math.max(up, m.actualBoundingBoxAscent); down = Math.max(down, m.actualBoundingBoxDescent); }
  const spec = { font: b.font, leading: clamp((up + Math.max(0, down)) / S + 0.075, 0.5, 1.3), tracking: 0.012, align: 'center' as const };
  const words = wordStarts(b.text);
  let best = { text: b.text, width: Infinity, size: 1, good: -1 };
  for (const text of b.height > b.width * 1.15 ? [b.text, stacked(b.text, 2), stacked(b.text, 3)] : [b.text]) {
    const one = layoutText(text, { ...spec, size: S });
    const seen = new Set<string>();
    for (let width = one.width + 1, first = true; first || width > S * 0.9; width *= 0.94, first = false) {
      const block = layoutText(text, { ...spec, size: S, width });
      const form = block.lines.map((l) => l.to).join();
      if (seen.has(form)) continue;
      seen.add(form);
      const ink = inkBox(block, b.font);
      if (!ink) return layoutText(text, { ...spec, size: b.height * 0.5 });
      const size = Math.min(wide / (ink.x1 - ink.x0), tall / (ink.y1 - ink.y0));
      const broken = block.lines.slice(0, -1).filter((l) => !words.has(l.to)).length;
      const widest = Math.max(...block.lines.map((l) => l.w));
      const paras = new Set(text.split('\n').map((_, i, all) => layoutText(all.slice(0, i + 1).join('\n'), { ...spec, size: S, width }).lines.length - 1));
      // Lines the writer ended on purpose may be as short as they like.
      const ragged = block.lines.reduce((sum, l, i) => sum + (paras.size > 1 && paras.has(i) && i < block.lines.length - 1 ? 0 : 1 - l.w / widest), 0) / block.lines.length;
      // A line that ends where the sentence pauses reads best.
      const pauses = block.lines.slice(0, -1).filter((l) => l.to && /[，。、；：！？,.;:!?]/.test(block.glyphs[l.to - 1].ch)).length;
      const good = size * (1 - Math.min(0.5, ragged * 0.6)) * 0.86 ** broken * (1 + (0.35 * pauses) / Math.max(1, block.lines.length - 1));
      if (good > best.good * 1.001) best = { text, width, size, good };
    }
  }
  return layoutText(best.text, { ...spec, size: S * best.size, width: Number.isFinite(best.width) ? best.width * best.size : undefined });
}

/** For tall frames: Latin words cut into even pieces, one above the other, the way a poster stacks them. */
const stacked = (text: string, parts: number) => text.replace(/[A-Za-z\u00c0-\u024f\d]{4,}/g, (word) => {
  const each = Math.max(2, Math.ceil(word.length / parts));
  return word.match(new RegExp(`.{1,${each}}`, 'g'))!.join('\n');
});

/** Glyph counts (spaces left out) at which a line may end without breaking a word. */
function wordStarts(text: string): Set<number> {
  const out = new Set<number>();
  const Seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('zh-Hant', { granularity: 'word' }) : null;
  let n = 0;
  for (const part of Seg ? Array.from(Seg.segment(text), (q) => q.segment) : [text]) { out.add(n); n += graphemes(part).filter((c) => !/^\s$/.test(c)).length; }
  return out;
}

interface Setting { size: number; glyphs: { ch: string; x: number; y: number; grow: number; line: number }[] }
/** Lines the writer ended on purpose are set as on a poster: short ones grow into whatever height the frame has left. */
function fillFrame(block: TextBlock, b: StitchBrief, tall: number): Setting {
  const lines = block.lines.map((l) => ({ glyphs: block.glyphs.slice(l.from, l.to), ink: inkBox({ ...block, glyphs: block.glyphs.slice(l.from, l.to) }, b.font) })).filter((l) => l.ink);
  const wide = Math.max(...lines.map((l) => l.ink!.x1 - l.ink!.x0));
  const free = lines.length > 1 && lines.length === b.text.split('\n').filter((l) => l.trim()).length;
  const grow = (l: (typeof lines)[number], cap: number) => Math.min(cap, wide / (l.ink!.x1 - l.ink!.x0));
  const gaps = lines.slice(1).map((l, i) => l.ink!.y0 - lines[i].ink!.y1);
  const height = (cap: number) => lines.reduce((sum, l) => sum + (l.ink!.y1 - l.ink!.y0) * grow(l, cap), 0) + gaps.reduce((p, q) => p + q, 0);
  let cap = 1;
  if (free) for (let step = 0.5; step > 0.004; step /= 2) while (cap + step <= 2 && height(cap + step) <= tall) cap += step;
  if (cap < 1.25) cap = 1; // nearly the same size would look like a mistake
  let top = -height(cap) / 2;
  const middle = lines.length ? (Math.min(...lines.map((l) => l.ink!.x0)) + Math.max(...lines.map((l) => l.ink!.x1))) / 2 : 0;
  return {
    size: block.size,
    glyphs: lines.flatMap((l, i) => {
      const k = grow(l, cap), own = (l.ink!.x0 + l.ink!.x1) / 2, centre = k > 1 ? 0 : own - middle, y = top - l.ink!.y0 * k;
      top += (l.ink!.y1 - l.ink!.y0) * k + (gaps[i] ?? 0);
      return l.glyphs.map((g) => ({ ch: g.ch, x: centre + (g.x - own) * k, y: y + g.y * k, grow: k, line: i }));
    }),
  };
}

function inkBox(block: TextBlock, font: string): StitchBox | null {
  const pen = measurer(font, block.size);
  const o = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const g of block.glyphs) {
    const m = pen.measureText(g.ch);
    o.x0 = Math.min(o.x0, g.x - m.actualBoundingBoxLeft); o.x1 = Math.max(o.x1, g.x + m.actualBoundingBoxRight);
    o.y0 = Math.min(o.y0, g.y - m.actualBoundingBoxAscent); o.y1 = Math.max(o.y1, g.y + m.actualBoundingBoxDescent);
  }
  return o.x1 - o.x0 > 1 && o.y1 - o.y0 > 1 ? o : null;
}

/** Every stitch of the text in sewing order: ax, ay, bx, by, loft, outline ends, column, letter, line. */
function sew(block: Setting, b: StitchBrief, pitch: number): number[] {
  const out: number[] = [];
  const cache = new Map<string, Draft>();
  let column = 0;
  block.glyphs.forEach((g, i) => {
    const key = g.ch + (i ? g.grow.toFixed(3) : ' first');
    if (!cache.has(key)) cache.set(key, digitise(g.ch, b, (pitch * RASTER) / g.grow, i === 0));
    const d = cache.get(key)!, k = (block.size / RASTER) * g.grow;
    for (const run of d.runs) {
      column++;
      for (let q = 0; q < run.length; q += RUN) out.push(g.x + (run[q] - d.ox) * k, -g.y - (run[q + 1] - d.oy) * k, g.x + (run[q + 2] - d.ox) * k, -g.y - (run[q + 3] - d.oy) * k, run[q + 4], run[q + 5], column, i, g.line);
    }
  });
  return out;
}

/**
 * One glyph, sewn the way it is written: part by part, each column started where the needle is, columns that
 * others tuck under last. Whatever no column covers is filled first, so no cloth shows at a joint.
 * The opening glyph starts with a long column of bare satin, because the film begins on it in close-up.
 */
function digitise(ch: string, b: StitchBrief, pitch: number, opening: boolean): Draft {
  const r = rasterize(ch, b.font, RASTER, 4);
  const W = r.width;
  const { strokes, sd } = findStrokes(r.data, W, r.height);
  const rand = stream(b.seed * 131 + ch.codePointAt(0)!);
  const order = writingOrder(strokes, sd, W, opening);
  const covered = new Uint8Array(W * r.height);
  const columns = order.map((i) => facing(strokes[i]));
  // No thread is laid where another column will lie on top: one under it is cut back to its edge, less a short lap.
  const lids = columns.map((_, k) => {
    const lid = new Uint8Array(W * r.height), me = strokes[order[k]];
    order.forEach((j, q) => {
      if (q === k) return;
      const over = me.under.includes(j) || me.beneath.includes(j), below = strokes[j].under.includes(order[k]) || strokes[j].beneath.includes(order[k]);
      if (q > k ? !below || over : over && !below) cover(columns[q], lid, W, r.height, q > k ? -2 * (LAP * pitch + 1) : -2 * (0.8 * pitch + 0.5));
    });
    return lid;
  });
  columns.forEach((s, k) => cover(s, covered, W, r.height, pitch * 0.1, lids[k]));
  // Slivers beside a column are taken in by its own stitches: longer ones look better than a patch.
  const slack = new Uint8Array(W * r.height);
  for (const patch of bare(covered, sd, W, r.height, pitch)) for (const i of patch) slack[i] = 1;
  for (const s of columns) {
    for (const [side, edge] of [[1, s.left], [-1, s.right]] as const) { const raw = edge.slice(); for (let i = 0; i < edge.length; i++) {
      const own = raw[i], nx = s.nor[i * 2] * side, ny = s.nor[i * 2 + 1] * side;
      let far = 0;
      for (let q = own; q < own * 2.6 + pitch * 4 && q < own + far + 4; q += 0.5) if (slack[Math.round(s.mid[i * 2 + 1] + ny * q) * W + Math.round(s.mid[i * 2] + nx * q)]) far = q - own + 0.5;
      if (far > 0.5) edge[i] = own + far;
    }
    // One stitch must not stay short between two long ones.
    const grown = edge.slice();
    for (let i = 2; i < edge.length - 2; i++) if (edge[i] === raw[i]) edge[i] = Math.max(raw[i], Math.min(Math.max(grown[i - 1], grown[i - 2]), Math.max(grown[i + 1], grown[i + 2])));
    // And the bulge has to swell and fade, not jump.
    const full = edge.slice();
    for (let i = 0; i < edge.length; i++) for (let q = 1; q < 14; q++) for (const j of [i - q, i + q]) if (full[j] > raw[j] + 0.5) edge[i] = Math.max(edge[i], raw[i] + (full[j] - raw[j]) * (1 - q / 14) ** 2);
    }
    cover(s, covered, W, r.height, pitch * 0.1);
    for (let i = 0; i < slack.length; i++) if (covered[i]) slack[i] = 0;
  }
  // Each patch that is left is filled just before the first column that touches it, so the needle has no lonely errands.
  const patches = bare(covered, sd, W, r.height, pitch).map((patch) => {
    const seat = columns.findIndex((s) => { for (let i = 0; i < s.left.length; i += 3) { const q = Math.max(s.left[i], s.right[i]) + pitch * 2; for (let k = 0; k < patch.length; k += 7) if (Math.hypot(s.mid[i * 2] - (patch[k] % W), s.mid[i * 2 + 1] - ((patch[k] / W) | 0)) < q) return true; } return false; });
    return { seat: Math.max(0, seat), run: tatami(patch, W, pitch, b, rand) };
  });
  const runs: number[][] = [];
  const done = new Uint8Array(W * r.height);
  if (!columns.length) runs.push(...patches.map((q) => q.run));
  let x = 0, y = 0; // where the needle is
  columns.forEach((s, k) => {
    const bareSatin = opening && k === 0, m = s.mid.length;
    const under = patches.filter((q) => q.seat === k).map((q) => q.run);
    if (!bareSatin) runs.push(...under);
    // Running stitches lead to the far end and the satin follows in the direction of writing.
    const run = bareSatin ? [] : travel(x, y, s.mid[m - 2], s.mid[m - 1], (i) => sd[i] < -pitch && !done[i], W, pitch);
    run.push(...satin(s, pitch, b, rand, !bareSatin, (x, y) => lids[k][Math.round(y) * W + Math.round(x)] > 0));
    cover(s, done, W, r.height, 0);
    runs.push(run);
    if (bareSatin) runs.push(...under);
    x = run[run.length - RUN + 2];
    y = run[run.length - RUN + 3];
  });
  // The needle's holes stay open along the outline only; inside, the yarns close up again.
  const rim = (px: number, py: number) => sd[Math.round(py) * W + Math.round(px)] > -pitch * 1.3;
  for (const run of runs) for (let q = 0; q < run.length; q += RUN) if (run[q + 4] > 0) run[q + 5] = (rim(run[q], run[q + 1]) ? 1 : 0) + (rim(run[q + 2], run[q + 3]) ? 2 : 0);
  return { runs: runs.filter((q) => q.length), w: W, h: r.height, ox: r.ox, oy: r.oy };
}

/** Written from the top or the left. */
function facing(s: StitchStroke): StitchStroke {
  const n = s.mid.length, late = (i: number) => s.mid[i] + s.mid[i + 1] * 1.3;
  return !s.closed && late(0) > late(n - 2) ? reverseStroke(s) : s;
}

function writingOrder(strokes: StitchStroke[], sd: Float32Array, w: number, opening: boolean): number[] {
  /* parts of the character: touching ink belongs together; clear gaps divide left from right, then top from bottom */
  const label = new Int16Array(sd.length).fill(-1);
  interface Part { x0: number; y0: number; x1: number; y1: number; list: number[] }
  const parts: Part[] = [];
  const faces = strokes.map(facing);
  faces.forEach((s, i) => {
    const m = (s.mid.length >> 2) * 2;
    let seat = Math.round(s.mid[m + 1]) * w + Math.round(s.mid[m]);
    if (!(sd[seat] < 0)) seat = -1;
    let id = seat < 0 ? -1 : label[seat];
    if (id < 0) {
      id = parts.length;
      parts.push({ x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, list: [] });
      const flood = seat < 0 ? [] : [seat];
      if (seat >= 0) label[seat] = id;
      for (let k = 0; k < flood.length; k++) for (const o of [1, -1, w, -w]) { const j = flood[k] + o; if (sd[j] < 0 && label[j] < 0) { label[j] = id; flood.push(j); } }
      for (const j of flood) { const x = j % w, y = (j / w) | 0, p = parts[id]; p.x0 = Math.min(p.x0, x); p.x1 = Math.max(p.x1, x); p.y0 = Math.min(p.y0, y); p.y1 = Math.max(p.y1, y); }
    }
    parts[id].list.push(i);
  });
  const divide = (list: Part[], dir: 0 | 1, stuck = false): Part[][] => {
    if (list.length < 2) return [list];
    const [a, z] = dir ? (['y0', 'y1'] as const) : (['x0', 'x1'] as const);
    const sorted = list.slice().sort((p, q) => p[a] - q[a]);
    const groups: Part[][] = [[sorted[0]]];
    let end = sorted[0][z];
    for (const p of sorted.slice(1)) {
      if (p[a] > end - RASTER * 0.015) groups.push([p]); else groups[groups.length - 1].push(p);
      end = Math.max(end, p[z]);
    }
    if (groups.length < 2) return stuck ? [sorted.sort((p, q) => p.y0 + p.x0 * 0.6 - q.y0 - q.x0 * 0.6)] : divide(list, dir ? 0 : 1, true);
    return groups.flatMap((g) => divide(g, dir ? 0 : 1));
  };
  const key = faces.map((s) => {
    const n = s.mid.length, dx = Math.abs(s.mid[n - 2] - s.mid[0]), dy = Math.abs(s.mid[n - 1] - s.mid[1]);
    return (s.mid[1] + s.mid[0] * 0.6) / RASTER + (dy > dx * 2 ? 0.2 : 0); // 先橫後豎
  });
  const order: number[] = [];
  const at = { x: 0, y: 0 };
  const left = new Set(strokes.keys());
  const sew = (i: number) => { order.push(i); left.delete(i); const s = faces[i].mid; at.x = s[s.length - 2]; at.y = s[s.length - 1]; };
  if (opening && strokes.length > 1) {
    const size = faces.map((s) => s.left.length * Math.sqrt(stitchMedian(s.left) + stitchMedian(s.right)));
    const top = Math.max(...size);
    sew([...left].filter((i) => size[i] > top * 0.6).reduce((p, q) => (key[q] < key[p] ? q : p)));
  }
  for (const group of divide(parts, 0)) for (const part of group) {
    const mine = new Set(part.list.filter((i) => left.has(i)));
    while (mine.size) {
      const free = [...mine].filter((i) => ![...mine].some((j) => j !== i && (strokes[j].under.includes(i) || strokes[j].beneath.includes(i))));
      const cost = (i: number) => { const s = faces[i].mid; return key[i] + (0.22 * Math.hypot(s[s.length - 2] - at.x, s[s.length - 1] - at.y)) / RASTER; };
      const next = (free.length ? free : [...mine]).reduce((p, q) => (cost(q) < cost(p) ? q : p));
      sew(next);
      mine.delete(next);
    }
  }
  return order;
}

const reverseStroke = (s: StitchStroke): StitchStroke => {
  const pairs = (p: number[], sign: number) => { const o: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i] * sign, p[i + 1] * sign); return o; };
  return { ...s, mid: pairs(s.mid, 1), nor: pairs(s.nor, -1), left: s.right.slice().reverse(), right: s.left.slice().reverse(), open: [s.open[1], s.open[0]] };
};

/** A satin column: running stitches out along the spine, then satin back over them. */
function satin(s: StitchStroke, pitch: number, b: StitchBrief, rand: () => number, underlay: boolean, lid: (x: number, y: number) => boolean): number[] {
  const n = s.left.length;
  const out: number[] = [];
  const at = (a: number[], i: number, size = 1, c = 0) => {
    const j = Math.min(n - 2, Math.floor(i)), u = i - j;
    return a[j * size + c] * (1 - u) + a[(j + 1) * size + c] * u;
  };
  const last = n - 1.001;
  if (underlay && !s.closed) {
    const leg = Math.max(pitch * 3.6, 4);
    const legs = Math.max(1, Math.round((n - 1) / leg));
    const tuck = Math.min(last * 0.2, pitch * 1.8); // kept clear of the ends, or it would peep out
    const within = (i: number) => at(s.left, i) > pitch * 1.5 && at(s.right, i) > pitch * 1.5 && !lid(at(s.mid, i, 2), at(s.mid, i, 2, 1));
    for (let i = legs; i > 0; i--) {
      const p = mix(tuck, last - tuck, i / legs), q = mix(tuck, last - tuck, (i - 1) / legs);
      if (!within(p) || !within(q)) continue;
      out.push(at(s.mid, p, 2), at(s.mid, p, 2, 1), at(s.mid, q, 2), at(s.mid, q, 2, 1), 0, 0);
    }
  }
  const comp = pitch * 0.12; // thread pulls the cloth in; sew a touch wide
  const thinnest = pitch * 1.15;
  let row = 0;
  const wild = SLIP * pitch;
  // Broken or whole is decided for the column, or a stroke near the limit would change its surface halfway.
  const longest = b.longest * pitch * (stitchMedian(s.left) + stitchMedian(s.right) > b.longest * pitch ? 1 : 1.6);
  for (let i = 0; i <= last;) {
    let l = at(s.left, i) + comp, r = at(s.right, i) + comp;
    const lack = Math.max(0, thinnest - (l + r) / 2);
    l += lack;
    r += lack;
    const cx = at(s.mid, i, 2), cy = at(s.mid, i, 2, 1), nx = at(s.nor, i, 2), ny = at(s.nor, i, 2, 1);
    // Positive when the stitches crowd together on the left, i.e. round a bend.
    const j = clamp(Math.floor(i), 1, n - 3);
    const turn = (s.nor[(j - 1) * 2] * s.nor[(j + 2) * 2 + 1] - s.nor[(j - 1) * 2 + 1] * s.nor[(j + 2) * 2]) / 3 || 0;
    // On the inside of a bend every other stitch stops short, or the thread would heap up there.
    if (row & 1) { if (turn * l > 0.35) l *= 0.62; else if (-turn * r > 0.35) r *= 0.62; }
    // The machine zigzags: across, one thread further along behind the cloth, and back.
    const [r1, r2, r3, r4] = [rand(), rand(), rand(), rand()];
    const from = -r - (r1 - 0.35) * wild * 0.7, to = l + (r2 - 0.35) * wild * 0.7;
    const s1 = (r3 - 0.5) * wild * 0.42, s2 = (r4 - 0.5) * wild * 0.42;
    const a = [cx + nx * from - ny * s1, cy + ny * from + nx * s1], z = [cx + nx * to - ny * s2, cy + ny * to + nx * s2];
    const bits = openRuns(a, z, lid, pitch);
    // The last rows of a column come down to the cloth, or its end would float.
    const rows = Math.min(s.open[0] ? i : 1e9, s.open[1] ? last - i : 1e9) / pitch, loft = s.closed ? 1 : [0.22, 0.6, 0.85][Math.floor(rows + 0.3)] ?? 1;
    if (row & 1) bits.reverse();
    for (const [u, v] of bits) {
      const p = [mix(a[0], z[0], u), mix(a[1], z[1], u)], q = [mix(a[0], z[0], v), mix(a[1], z[1], v)];
      if (row & 1) split(q[0], q[1], p[0], p[1], row, pitch, longest, loft, out); else split(p[0], p[1], q[0], q[1], row, pitch, longest, loft, out);
    }
    row++;
    // Bends need closer stitches at the spine so the outer edge still closes.
    i += Math.max(pitch * 0.4, (pitch * (1 + (rand() - 0.5) * 0.22 * SLIP)) / (1 + Math.max(-turn * l, turn * r, 0) * 0.85));
  }
  return out;
}

/** The parts of a stitch that no other column will hide, as fractions of its length. */
function openRuns(a: number[], z: number[], lid: (x: number, y: number) => boolean, pitch: number): [number, number][] {
  const len = Math.hypot(z[0] - a[0], z[1] - a[1]), n = Math.max(1, Math.ceil(len * 2));
  const out: [number, number][] = [];
  let from = -1;
  for (let i = 0; i <= n + 1; i++) {
    const open = i <= n && !lid(mix(a[0], z[0], i / n), mix(a[1], z[1], i / n));
    if (open && from < 0) from = i;
    if (!open && from >= 0) { if (((i - 1 - from) / n) * len > pitch * 1.2) out.push([from / n, (i - 1) / n]); from = -1; }
  }
  return out;
}

/** Long stitches snag, so they are broken into a brick pattern. */
function split(ax: number, ay: number, bx: number, by: number, row: number, pitch: number, longest: number, loft: number, out: number[]) {
  const len = Math.hypot(bx - ax, by - ay);
  if (len < pitch * 0.4) return;
  const k = Math.ceil(len / longest);
  if (k === 1) { out.push(ax, ay, bx, by, loft, 0); return; }
  let from = 0;
  const shift = ((row % 4) / 4 - 0.375) / k;
  for (let i = 1; i <= k; i++) {
    const to = i === k ? 1 : i / k + shift * 0.8;
    out.push(mix(ax, bx, from), mix(ay, by, from), mix(ax, bx, to), mix(ay, by, to), loft * 0.45, 0);
    from = to;
  }
}

function cover(s: StitchStroke, m: Uint8Array, w: number, h: number, pitch: number, lid?: Uint8Array) {
  for (let i = 0; i < s.left.length; i++) for (let q = -s.right[i] - pitch * 0.5; q <= s.left[i] + pitch * 0.5; q += 0.5) {
    const x = Math.round(s.mid[i * 2] + s.nor[i * 2] * q), y = Math.round(s.mid[i * 2 + 1] + s.nor[i * 2 + 1] * q);
    for (let v = 0; v < 2; v++) for (let u = 0; u < 2; u++) if (x + u < w && y + v < h && x >= 0 && y >= 0 && !lid?.[y * w + x]) m[(y + v) * w + x + u] = 1;
  }
}

/** Get to the next stroke in running stitches, if the way there will be sewn over later. Otherwise the thread crosses behind the cloth. */
function travel(ax: number, ay: number, bx: number, by: number, hidden: (i: number) => boolean, w: number, pitch: number): number[] {
  const len = Math.hypot(bx - ax, by - ay);
  if (len < pitch * 4) return [];
  for (let s = pitch * 2; s < len; s += 1) if (!hidden(Math.round(mix(ay, by, s / len)) * w + Math.round(mix(ax, bx, s / len)))) return [];
  const legs = Math.max(1, Math.round(len / (pitch * 3.6)));
  const out: number[] = [];
  for (let i = 0; i < legs; i++) out.push(mix(ax, bx, i / legs), mix(ay, by, i / legs), mix(ax, bx, (i + 1) / legs), mix(ay, by, (i + 1) / legs), 0, 0);
  return out;
}

/** Connected patches of ink that no stroke covers, big enough to notice. */
function bare(covered: Uint8Array, sd: Float32Array, w: number, h: number, pitch: number): number[][] {
  const open = (i: number) => !covered[i] && sd[i] < -0.5;
  const seen = new Uint8Array(w * h);
  const out: number[][] = [];
  for (let i = w; i < w * (h - 1); i++) {
    if (seen[i] || !open(i)) continue;
    const patch = [i];
    seen[i] = 1;
    for (let k = 0; k < patch.length; k++) for (const o of [1, -1, w, -w]) { const j = patch[k] + o; if (!seen[j] && open(j)) { seen[j] = 1; patch.push(j); } }
    let x0 = w, x1 = 0, y0 = h, y1 = 0;
    for (const j of patch) { const x = j % w, y = (j / w) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    // A sliver thinner than the thread would only show as splinters along the edge.
    if (patch.length > pitch * pitch * 2.5 && patch.length > Math.hypot(x1 - x0, y1 - y0) * pitch * 0.9) out.push(patch);
  }
  return out;
}

/** Fill a patch with rows of brick-laid stitches, along its own long side. */
function tatami(patch: number[], w: number, pitch: number, b: StitchBrief, rand: () => number): number[] {
  let mx = 0, my = 0;
  for (const i of patch) { mx += i % w; my += (i / w) | 0; }
  mx /= patch.length; my /= patch.length;
  let xx = 0, xy = 0, yy = 0;
  for (const i of patch) { const x = (i % w) - mx, y = ((i / w) | 0) - my; xx += x * x; xy += x * y; yy += y * y; }
  const a = 0.5 * Math.atan2(2 * xy, xx - yy) + Math.PI / 2; // stitches run across
  const ux = Math.cos(a), uy = Math.sin(a);
  const rows = new Map<number, [number, number]>();
  for (const i of patch) {
    const x = (i % w) - mx, y = ((i / w) | 0) - my;
    const k = Math.round((y * ux - x * uy) / pitch), s = x * ux + y * uy;
    const row = rows.get(k);
    if (!row) rows.set(k, [s, s]);
    else { row[0] = Math.min(row[0], s); row[1] = Math.max(row[1], s); }
  }
  const out: number[] = [];
  let turn = 0;
  for (const k of [...rows.keys()].sort((p, q) => p - q)) {
    let [s0, s1] = rows.get(k)!;
    s0 -= pitch * (0.2 + rand() * 0.3 * SLIP); s1 += pitch * (0.2 + rand() * 0.3 * SLIP);
    if (turn++ & 1) [s0, s1] = [s1, s0];
    const ox = mx - uy * k * pitch, oy = my + ux * k * pitch;
    split(ox + ux * s0, oy + uy * s0, ox + ux * s1, oy + uy * s1, turn, pitch, b.longest * pitch, 0.4, out);
  }
  return out;
}

/** Turn the sewing list into GPU buffers, stacking stitches on whatever is already there. */
function pack(s: number[], b: StitchBrief, block: Setting, pitch: number): StitchPlan {
  const n = s.length / EACH;
  const ends = new Float32Array(Math.max(1, n) * 4), bed = new Float32Array(Math.max(1, n) * 4), tag = new Float32Array(Math.max(1, n) * 4);
  const toil = new Float64Array(n + 1);
  const thread = pitch * 1.22;
  const lines: StitchBox[] = [];
  const pricked = new Map<number, [number, number][]>(), apart = thread * 2.5;
  /** Two holes never touch: the nearest yarns are only pushed aside once. */
  const prick = (x: number, y: number, r: number) => {
    const i = Math.floor(x / apart), j = Math.floor(y / apart), key = (u: number, v: number) => (u + 5000) * 10000 + v + 5000;
    for (let v = -1; v < 2; v++) for (let u = -1; u < 2; u++) for (const q of pricked.get(key(i + u, j + v)) ?? []) if (Math.hypot(q[0] - x, q[1] - y) < apart * (0.8 + 0.7 * r * r)) return 0;
    const k = key(i, j);
    pricked.set(k, [...(pricked.get(k) ?? []), [x, y]]);
    return 0.35 + 0.42 * r;
  };
  // How many layers lie at each spot, on a grid as fine as the thread. A column only sees earlier columns.
  const cell = Math.max(1, thread * 0.7);
  const gw = Math.ceil(b.width / cell) + 2, gh = Math.ceil(b.height / cell) + 2;
  const pile = new Float32Array(gw * gh);
  const cellOf = (x: number, y: number) => {
    const i = Math.min(gw - 1, Math.max(0, Math.round((x + b.width / 2) / cell))), j = Math.min(gh - 1, Math.max(0, Math.round((y + b.height / 2) / cell)));
    return j * gw + i;
  };
  // A stitch settles into the pile when its column is done, or when the column has moved on far enough to come back over it.
  const wait = 40, touched = new Int32Array(gw * gh).fill(-1e6);
  let open: [number, number][] = [], settled = 0;
  const shut = (upTo: number) => {
    while (settled < open.length && open[settled][1] <= upTo) pile[open[settled++][0]]++;
    if (settled === open.length) { open = []; settled = 0; }
  };
  const fw = 160, fh = Math.max(8, Math.round((fw * b.height) / b.width));
  const mass = new Float32Array(fw * fh), when = new Float32Array(fw * fh), soon = new Float32Array(fw * fh).fill(2);
  for (let i = 0; i < n; i++) {
    const [ax, ay, bx, by, loft, ends_, column, , line] = s.slice(i * EACH, i * EACH + EACH);
    if (i && column !== s[(i - 1) * EACH + 6]) { shut(i); touched.fill(-1e6); } else shut(i - wait);
    const len = Math.hypot(bx - ax, by - ay);
    const steps = Math.max(2, Math.ceil(len / cell));
    const probe = (u: number) => pile[cellOf(mix(ax, bx, u), mix(ay, by, u))];
    const h0 = Math.max(probe(0.05), probe(0.2)), h1 = Math.max(probe(0.35), probe(0.5), probe(0.65)), h2 = Math.max(probe(0.8), probe(0.95));
    for (let k = 0; k <= steps; k++) {
      const c = cellOf(mix(ax, bx, k / steps), mix(ay, by, k / steps));
      if (loft > 0 && i - touched[c] > wait) open.push([c, i]);
      if (loft > 0) touched[c] = i;
    }
    ends.set([ax, ay, bx, by], i * 4);
    const rnd = hash(i, b.seed, 3);
    bed.set([h0, h1, h2, thread * (1 + (rnd - 0.5) * 0.2 * SLIP) * (loft === 0 ? 0.8 : 1)], i * 4);
    tag.set([rnd, loft, ends_ & 1 ? prick(ax, ay, hash(i, 1, 9)) : 0, ends_ & 2 ? prick(bx, by, hash(i, 2, 9)) : 0], i * 4);
    // Zigzag folds back on itself for free; where a column turns or ends, the thread snags.
    const q = i ? (i - 1) * 4 : 0, ex = ends[q + 2] - ends[q], ey = ends[q + 3] - ends[q + 1], el = Math.hypot(ex, ey) || 1;
    const turn = 1 - Math.abs((ex * (bx - ax) + ey * (by - ay)) / (el * len || 1));
    const hop = i ? Math.hypot(ax - ends[q + 2], ay - ends[q + 3]) / thread : 0;
    toil[i + 1] = toil[i] + 0.55 + (0.45 * len) / (thread * 16) + Math.min(1, turn * 1.5) * 9 + Math.min(14, Math.max(0, hop - 2) * 1.4);
    const box = (lines[line] ??= { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    box.x0 = Math.min(box.x0, ax, bx); box.x1 = Math.max(box.x1, ax, bx); box.y0 = Math.min(box.y0, ay, by); box.y1 = Math.max(box.y1, ay, by);
    for (const [x, y] of [[ax, ay], [(ax + bx) / 2, (ay + by) / 2], [bx, by]]) {
      const fx = Math.round((x / b.width + 0.5) * fw - 0.5), fy = Math.round((y / b.height + 0.5) * fh - 0.5);
      if (fx < 0 || fy < 0 || fx >= fw || fy >= fh) continue;
      soon[fy * fw + fx] = Math.min(soon[fy * fw + fx], i / n);
      const g = len + pitch;
      mass[fy * fw + fx] += g;
      when[fy * fw + fx] += (g * i) / n;
    }
  }
  const data = new Float32Array(fw * fh * 4);
  const px = b.width / fw;
  const near = Math.max(1, (thread * 2.5) / px), far = Math.max(2, (block.size * 0.05) / px);
  const [m1, w1] = [blurField(mass, fw, fh, near), blurField(when, fw, fh, near)];
  const [m2, w2] = [blurField(mass, fw, fh, far), blurField(when, fw, fh, far)];
  // Shadows and dents reach no further than this: the light pass can skip what lies beyond.
  const first = new Float32Array(fw * fh).fill(2);
  const reach = Math.ceil((thread * 5) / px) + 1;
  for (let i = 0; i < fw * fh; i++) if (soon[i] < 2) {
    const x = i % fw, y = (i / fw) | 0;
    for (let v = Math.max(0, y - reach); v <= Math.min(fh - 1, y + reach); v++) for (let u = Math.max(0, x - reach); u <= Math.min(fw - 1, x + reach); u++) if (first[v * fw + u] > soon[i]) first[v * fw + u] = soon[i];
  }
  const full = (px * px) / pitch / 3; // what one cell of closed satin adds up to
  const dense = new Float32Array(fw * fh);
  for (let i = 0; i < fw * fh; i++) {
    data[i * 4 + 1] = m1[i] > full * 0.02 ? w1[i] / m1[i] : m2[i] > 1e-6 ? w2[i] / m2[i] : 0;
    dense[i] = 1 - Math.exp(-m2[i] / full / 6);
    data[i * 4 + 3] = first[i];
  }
  for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
    const i = (y * fw + x) * 4;
    data[i] = dense[y * fw + Math.min(fw - 1, x + 2)] - dense[y * fw + Math.max(0, x - 2)];
    data[i + 2] = dense[Math.min(fh - 1, y + 2) * fw + x] - dense[Math.max(0, y - 2) * fw + x];
  }
  const sewnLines = lines.filter(Boolean);
  const box = sewnLines.reduce((p, q) => ({ x0: Math.min(p.x0, q.x0), y0: Math.min(p.y0, q.y0), x1: Math.max(p.x1, q.x1), y1: Math.max(p.y1, q.y1) }), { x0: -10, y0: -10, x1: 10, y1: 10 });
  return { count: n, ends, bed, tag, toil, pace: phrase(s, n), thread, box, lines: sewnLines, field: { data, width: fw, height: fh } };
}

const EVEN = 6; // the first stitches are struck one by one

/** Rhythm: every letter is a phrase that starts with a breath, every column in it swells and slows; the first letter is given the most time. */
function phrase(s: number[], n: number): Float64Array {
  const pace = new Float64Array(n + 1), first = Math.min(EVEN, n), cost = new Float64Array(n);
  const of = (i: number, c: number) => s[i * EACH + c];
  for (let i = first, letter = 0; i < n;) {
    let j = i;
    while (j < n && of(j, 7) === of(i, 7)) j++;
    let sum = 0;
    for (let k = i; k < j;) {
      let m = k;
      while (m < j && of(m, 6) === of(k, 6)) m++;
      const share = (m - k) ** 0.75;
      let all = 0;
      for (let q = k; q < m; q++) { const x = (q - k + 0.5) / (m - k); all += cost[q] = 1 / (0.12 + Math.sqrt(x * (1 - x))); }
      for (let q = k; q < m; q++) cost[q] *= share / all;
      sum += share;
      k = m;
    }
    const time = Math.sqrt(j - i) * (1 + 1.5 * Math.exp(-letter * 1.1));
    for (let q = i; q < j; q++) cost[q] *= time / sum;
    if (letter++) cost[i] += time * 0.1;
    i = j;
  }
  const whole = cost.reduce((p, q) => p + q, 0) || 1;
  for (let i = 0; i < n; i++) pace[i + 1] = i < first ? i + 1 : pace[i] + (cost[i] / whole) * (n - first);
  if (n) pace[n] = n;
  return pace;
}

function blurField(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const R = Math.ceil(sigma * 2.5);
  const k = Array.from({ length: R * 2 + 1 }, (_, i) => Math.exp(-((i - R) ** 2) / (2 * sigma * sigma)));
  const sum = k.reduce((a, q) => a + q, 0);
  const pass = (a: Float32Array, step: number, len: number, lines: number, jump: number) => {
    const o = new Float32Array(a.length);
    for (let l = 0; l < lines; l++) for (let i = 0; i < len; i++) {
      let v = 0;
      for (let q = -R; q <= R; q++) { const j = i + q; if (j >= 0 && j < len) v += a[l * jump + j * step] * k[q + R]; }
      o[l * jump + i * step] = v / sum;
    }
    return o;
  };
  return pass(pass(src, 1, w, h, w), w, h, w, 1);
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

/* =============================================================================== pieces/stitch */

/**
 * Stitch: a word machine-sewn into canvas by one thread, then undone by pulling that thread.
 *
 * strokes.ts finds the strokes of any glyph, plan.ts digitises them the way an embroidery machine
 * wants them, and this file runs the needle, the camera, the light and the loose thread.
 */
const params = {
  text: text('UN\nDONE', '文字', { max: 30, multiline: true, hint: '中文、英文、混排都可以，可換行' }),
  font: font('900 "Helvetica Neue Condensed Black", "Arial Narrow", "Roboto Condensed", "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  cloth: color('#e3e1dc', '帆布顏色', { clear: true, hint: '設為透明時只留下繡線、影子和針孔' }),
  yarn: color('#0a0a0a', '繡線顏色'),
  live: color('#f0240a', '動線顏色', { hint: '正在走針或被抽走的那一段線' }),
  thread: num(9.5, '線粗', { min: 6, max: 24, step: 0.5, unit: '‰', hint: '相對於字級；越細針數越多' }),
  longest: num(40, '最長針', { min: 4, max: 48, step: 1, unit: '線寬', hint: '筆畫比這更寬時，改用磚形接針' }),
  gloss: num(1, '線的光澤', { min: 0, max: 2, hint: '0 像棉線，2 像人造絲' }),
  weave: num(1.25, '布紋粗細', { min: 0.5, max: 2.5, step: 0.05, unit: '線寬', hint: '一根紗的寬度，以繡線為準' }),
  pucker: num(1, '布面皺縮', { min: 0, max: 2, hint: '繡線把布拉緊的程度' }),
  rake: num(24, '斜光角度', { min: 10, max: 60, step: 1, unit: '°', hint: '越低，線的影子越長' }),
  crop: num(0.92, '取景', { min: 0.6, max: 2, step: 0.01, unit: '×', hint: '0.9 看得到整個字，1 以上會切出畫面' }),
  angle: num(1, '側拍角度', { min: -1.4, max: 1.4, step: 0.05, unit: '×', hint: '0 是正上方，負值從右邊拍' }),
  depth: num(1, '景深', { min: 0, max: 2 }),
};
type Options = Values<typeof params> & CommonOptions;

function score(_: Options, n: number): Score {
  // Five strikes in time, then the machine opens up. The plan gives the sewing its phrases: letters, and the strokes in them.
  const slow = Math.min(5, n * 0.3);
  return {
    tracks: {
      feed: { label: '走針', unit: '針', keys: [{ t: 0, v: -0.24, e: [0.4, 0, 0.8, 0.6] }, { t: 0.26, v: 0, e: 'linear' }, { t: 0.98, v: slow * 0.44, e: 'linear' }, { t: 1.38, v: slow, e: [0.55, 0, 0.8, 0.7] }, { t: 1.8, v: slow + (n - slow) * 0.07, e: [0.33, 0.33, 0.72, 0.86] }, { t: 4.65, v: n, e: [0.3, 0, 0.8, 0.6] }, { t: 5.2, v: n + 1 }] },
      zoom: { label: '鏡頭拉遠', keys: [{ t: 0, v: 0, e: 'linear' }, { t: 1.3, v: 0.035, e: [0.5, 0, 0.7, 0.8] }, { t: 2.4, v: 0.54, e: [0.3, 0.3, 0.2, 1] }, { t: 4.75, v: 1, e: 'linear' }, { t: 8.4, v: 1.03, e: [0.7, 0, 0.2, 1] }, { t: 9.5, v: 0 }] },
      tilt: { label: '俯仰', unit: '°', keys: [{ t: 0, v: 50, e: 'linear' }, { t: 1.4, v: 46, e: [0.5, 0, 0.2, 1] }, { t: 4.9, v: 30, e: 'linear' }, { t: 8.4, v: 26, e: curves.swing }, { t: 9.5, v: 50 }] },
      yaw: { label: '側角', unit: '°', keys: [{ t: 0, v: 24, e: 'linear' }, { t: 1.4, v: 20, e: [0.5, 0, 0.2, 1] }, { t: 5, v: -25, e: 'linear' }, { t: 8.4, v: -21, e: curves.swing }, { t: 9.5, v: 24 }] },
      sun: { label: '光的方位', unit: '°', keys: [{ t: 0, v: 132, e: 'linear' }, { t: 2, v: 138, e: [0.4, 0, 0.6, 1] }, { t: 4.6, v: 128, e: [0.3, 0, 0.6, 1] }, { t: 6.4, v: 66, e: 'linear' }, { t: 8.4, v: 58, e: curves.swing }, { t: 9.5, v: 132 }] },
      tug: { label: '拉線頭', unit: '×', keys: [{ t: 6, v: 0, e: [0.6, 0, 0.15, 1] }, { t: 6.45, v: 1, e: 'linear' }, { t: 8, v: 1, e: [0.5, 0, 0.8, 0.5] }, { t: 8.4, v: 3 }] },
      pull: { label: '抽線', keys: [{ t: 6.35, v: 0, e: [0.62, 0, 0.72, 0.62] }, { t: 8.05, v: 1 }] },
      heal: { label: '布面復原', keys: [{ t: 8.6, v: 0, e: [0.5, 0, 0.6, 1] }, { t: 9.42, v: 1 }] },
    },
    marks: [{ t: 0.26, label: '第一針' }, { t: 1.38, label: '加速' }, { t: 4.65, label: '繡完' }, { t: 6, label: '拉緊' }, { t: 6.45, label: '開始抽線' }, { t: 8.05, label: '全部拆完' }],
    hold: 6,
    end: 9.5,
  };
}

const LENS = Math.tan((13.5 * Math.PI) / 180); // half the vertical angle of view
const CUT = 0.38; // the thread is cut this far into the needle's way out
const EYE = 0.232; // how far up the needle its eye is
const DIVE = 4.6; // how deep the point goes, in threads: the eye stays in sight
const NODES = 52; // points along any loose thread
const LOW = 26; // of the working thread's points, this many lie between cloth and needle eye
const FINER = 3; // drawn points per simulated one
const SHAFT = 12; // points along the needle
const PANE = 0.15; // where the window's bar falls, in stage heights from the middle
const COPIES = 8; // most moments of needle and thread drawn into one frame
const BRUSH = [44, 28] as const;

interface Tail { live: boolean; loose: boolean; tugged: boolean; rest: number; home: [number, number, number]; p: Float64Array; q: Float64Array }
interface Hand { x: number; y: number; vx: number; vy: number; on: number; lean: Float32Array }
type Point = [number, number, number];
interface Aim { eye: number[]; R: number[]; U: number[]; F: number[]; span: number; dist: number; look: number[] }

const TILE = 1024;
const YARNS = 48; // across one tile, each way
let canvasShared: Uint8Array | null = null;
/** A tile of plain-woven raw cotton: height, tone, and the slope of the height both ways. Shared by every instance. */
function canvasTile(): Uint8Array {
  if (canvasShared) return canvasShared;
  const S = TILE, per = S / YARNS, height = new Float32Array(S * S), tone = new Float32Array(S * S);
  const turn = (2 * Math.PI) / S;
  // Every yarn wanders and swells a little along its way; whole numbers of waves keep the tile closed.
  const yarns = Array.from({ length: YARNS * 2 }, (_, i) => {
    const h = (k: number) => hash(i, k, 77);
    const thick = 0.5 + (h(1) - 0.5) * 0.16, swell = h(2) > 0.7 ? 0.24 : 0.07;
    const at = new Float32Array(S), wide = new Float32Array(S);
    for (let y = 0; y < S; y++) {
      at[y] = 0.09 * Math.sin(y * turn * (2 + Math.floor(h(3) * 4)) + h(4) * 6.28) + 0.05 * Math.sin(y * turn * (7 + Math.floor(h(5) * 9)) + h(6) * 6.28);
      wide[y] = thick + swell * Math.max(0, Math.sin(y * turn * (1 + Math.floor(h(7) * 2)) + h(8) * 6.28)) ** 3 + 0.03 * Math.sin(y * turn * (11 + Math.floor(h(9) * 14)) + h(10) * 6.28);
    }
    return { at, wide, tone: h(11) - 0.5, seed: h(12) * 100 };
  });
  // A million texels: everything that repeats comes out of tables.
  const rise = Float32Array.from({ length: S }, (_, k) => Math.cos(Math.PI * (k / per - 0.5)) * 0.24);
  const round = Float32Array.from({ length: 257 }, (_, k) => Math.sqrt(1 - (k / 128 - 1) ** 2) * 0.46);
  const wrap = Float32Array.from({ length: 257 }, (_, k) => (Math.asin(k / 128 - 1) * 6.6 * 1024) / 6.2832);
  const wave = Float32Array.from({ length: 1024 }, (_, k) => Math.sin((k / 1024) * 6.2832) * 0.5);
  const grit = Float32Array.from({ length: 4096 }, (_, k) => hash(k, 5, 31) - 0.5);
  /** One yarn system at a point: across in yarns, along in pixels. Height over the middle of the cloth, or nothing. */
  let top = 0, shade = 0;
  const lay = (first: number, across: number, along: number, sign: number) => {
    const near = Math.floor(across), side = across - near < 0.5 ? -1 : 1;
    for (let k = 0; k < 2; k++) {
      const n = near + k * side, i = (n + YARNS) % YARNS, q = yarns[first + i], d = (across - n - 0.5 - q.at[along]) / q.wide[along];
      if (d <= -1 || d >= 1) continue;
      const u = ((d + 1) * 128) | 0;
      // Fibres are spun in at a slant.
      const f = wave[(wrap[u] + along * 174 + q.seed * 97 + 4096) & 1023] + grit[(((d * 5 + along * 0.32 + 8) | 0) * 61 + i * 137 + first) & 4095];
      const z = rise[along] * (i % 2 ? -sign : sign) + round[u] + f * 0.075 + q.tone * 0.08;
      if (z > top) { top = z; shade = q.tone * 0.7 + f * 0.3; }
    }
  };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    top = -0.35; shade = -0.3;
    lay(0, x / per, y, 1);
    lay(YARNS, y / per, x, -1);
    height[y * S + x] = top; tone[y * S + x] = shade;
  }
  // Raw cotton keeps a few specks of seed hull and stray fibres.
  const rand = stream(91);
  for (let i = 0; i < 26; i++) {
    let x = rand() * S, y = rand() * S, a = rand() * 6.28;
    const dark = rand() < 0.6, long = dark ? 5 + rand() * 9 : 40 + rand() * 90, bend = (rand() - 0.5) * 0.09;
    for (let k = 0; k < long; k++) {
      a += bend; x += Math.cos(a); y += Math.sin(a);
      for (const [u, v] of dark ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0], [1, 0]]) {
        const j = (((Math.floor(y) + v) % S) + S) % S * S + (((Math.floor(x) + u) % S) + S) % S;
        tone[j] = dark ? -1.1 : 0.55;
        height[j] += dark ? 0.02 : 0.16;
      }
    }
  }
  const out = new Uint8Array(S * S * 4), slope = per / 2 / 1.9; // to height per yarn, both in yarns
  for (let y = 0, k = 0; y < S; y++) {
    const up = ((y + S - 1) % S) * S, down = ((y + 1) % S) * S;
    for (let x = 0; x < S; x++, k += 4) {
      const byte = (v: number) => Math.round(clamp(v) * 255);
      out[k] = byte(height[y * S + x] * 0.8 + 0.25);
      out[k + 1] = byte(tone[y * S + x] * 0.5 + 0.5);
      out[k + 2] = byte(0.5 + (height[y * S + ((x + 1) % S)] - height[y * S + ((x + S - 1) % S)]) * slope * 0.5);
      out[k + 3] = byte(0.5 + (height[down + x] - height[up + x]) * slope * 0.5);
    }
  }
  return (canvasShared = out);
}

/** How the cloth lies: broad low waves. Height, unevenness, slope both ways; repeating. */
function drapeTile(S: number): Uint8Array {
  const soft = (f: number) => f * f * (3 - 2 * f);
  const layer = (parts: number[][], seed: number) => {
    const v = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) for (const [n, share] of parts) {
      const u = (x / S) * n, w = (y / S) * n, i = Math.floor(u), j = Math.floor(w);
      const h = (a: number, b: number) => hash(a % n, b % n, n + seed);
      v[y * S + x] += share * mix(mix(h(i, j), h(i + 1, j), soft(u - i)), mix(h(i, j + 1), h(i + 1, j + 1), soft(u - i)), soft(w - j));
    }
    return v;
  };
  const wave = layer([[3, 0.6], [7, 0.3], [15, 0.1]], 0), tone = layer([[9, 0.6], [31, 0.4]], 50);
  const out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = wave[y * S + ((x + 1) % S)] - wave[y * S + ((x + S - 1) % S)], dy = wave[((y + 1) % S) * S + x] - wave[((y + S - 1) % S) * S + x];
    out.set([wave[y * S + x] * 255, tone[y * S + x] * 255, clamp(0.5 + dx * 9) * 255, clamp(0.5 + dy * 9) * 255], (y * S + x) * 4);
  }
  return out;
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = new Shutter(g);
  const sewing = g.program(stitchVert, stitchFrag);
  const holes = g.program(stitchHoleVert, stitchHoleFrag);
  const shade = g.program(quadVert, stitchShade);
  const lens = g.program(quadVert, stitchLens);
  const ribbon = g.program(stitchRibbonVert, stitchRibbonFrag);
  const cast = g.target(4, 4, { float: true });
  const lit = g.target(4, 4, { float: true });
  const over = g.target(4, 4, { float: true });
  const soft = g.target(4, 4, { float: true });
  const blur = g.program(quadVert, stitchSoft);
  // Ribbons are strips of points and sides; where they run is worked out on the GPU. One instance per moment.
  const strip = (points: number, step: number) => {
    const corner = new Float32Array(points * 4), index = new Uint16Array((points - 1) * 6);
    for (let i = 0; i < points; i++) {
      corner.set([i * step, -1, i * step, 1], i * 4);
      if (i) index.set([i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1], (i - 1) * 6);
    }
    return g.mesh({ corner: { size: 2, data: corner }, copy: { size: 1, data: Float32Array.from({ length: COPIES }, (_, i) => i), instanced: true } }, ['corner', 'copy'], index);
  };
  const threadStrip = strip((NODES - 1) * FINER + 1, 1 / FINER);
  const needleStrip = strip(SHAFT, 1);
  // Rows of the rope texture: loose thread and the end left in the needle, a row per copy; then what else they need to know.
  const ropeData = new Float32Array(NODES * COPIES * 4 * 4);
  const ropes: Tex = { tex: gl.createTexture()!, width: NODES, height: COPIES * 4 };
  gl.bindTexture(gl.TEXTURE_2D, ropes.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, NODES, COPIES * 4, 0, gl.RGBA, gl.FLOAT, null);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  /** Lay `n` points into a row, stretched over its whole width. */
  const layRope = (row: number, p: Float64Array, from: number, n: number, weight: number) => {
    let run = 0;
    const a = row * NODES * 4, b = (row + COPIES * 2) * NODES * 4;
    for (let k = 0; k < NODES; k++) {
      const u = (k / (NODES - 1)) * (n - 1), i = Math.min(n - 2, Math.floor(u)), f = u - i, q = (from + i) * 3, o = a + k * 4;
      for (let c = 0; c < 3; c++) ropeData[o + c] = p[q + c] + (p[q + 3 + c] - p[q + c]) * f;
      if (k) run += Math.hypot(ropeData[o] - ropeData[o - 4], ropeData[o + 1] - ropeData[o - 3], ropeData[o + 2] - ropeData[o - 2]);
      ropeData[o + 3] = run;
      ropeData[b + k * 4] = weight;
    }
    for (let k = 0; k < NODES; k++) ropeData[b + k * 4 + 1] = run;
  };
  const tips = new Float32Array(COPIES * 4);
  const canvas = g.texture({ data: canvasTile(), width: TILE, height: TILE, channels: 4 }, { repeat: true, mipmap: true });
  const drape = g.texture({ data: drapeTile(128), width: 128, height: 128, channels: 4 }, { repeat: true, mipmap: true });
  const brushBytes = new Uint8Array(BRUSH[0] * BRUSH[1] * 2).fill(128);
  let brushed = false; // does the texture hold anything but rest?
  const brush = g.texture({ data: brushBytes, width: BRUSH[0], height: BRUSH[1], channels: 2 });

  // Two float layers and depth: what the light pass needs to know about every pixel.
  const layers = [0, 1].map(() => gl.createTexture()!);
  const frame = gl.createFramebuffer()!;
  const deep = gl.createRenderbuffer()!;
  let bw = 0, bh = 0;
  const g0: Tex = { tex: layers[0], width: 0, height: 0 }, g1: Tex = { tex: layers[1], width: 0, height: 0 };
  const sizeLayers = (w: number, h: number) => {
    if (w === bw && h === bh) return;
    bw = w; bh = h;
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    layers.forEach((tex, i) => {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.HALF_FLOAT, null);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, tex, 0);
    });
    gl.bindRenderbuffer(gl.RENDERBUFFER, deep);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, deep);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  };

  let plan: StitchPlan | null = null;
  let stitches: Mesh | null = null;
  let coarse: Mesh | null = null; // the same with fewer points along, for when they are small on screen
  let pricks: Mesh | null = null;
  let field: Tex | null = null;

  /* One stitch, as seen from the sewing list. */
  const E = (i: number, c: number) => plan!.ends[clamp(i, 0, Math.max(0, plan!.count - 1)) * 4 + c];
  const axis: Point = [0.05, 0.06, 0.9969];
  const needleLength = () => plan!.thread * 34;
  /** Which stitch is being sewn. The track runs evenly; the plan's phrasing says how much work each stitch is. */
  const needleAt = (t: number) => {
    const { pace, count: n } = plan!, v = at(host.score, 'feed', t);
    if (v <= 0 || v >= n) return Math.min(v, n + 1);
    let a = 0, b = n;
    while (b - a > 1) { const m = (a + b) >> 1; if (pace[m] <= v) a = m; else b = m; }
    return a + clamp((v - pace[a]) / (pace[a + 1] - pace[a] || 1));
  };
  /** Stitches left while the thread is pulled. The hand pulls evenly; the cloth lets go in fits, corner by corner. */
  const leftAt = (t: number) => {
    const { toil, count: n } = plan!, want = toil[n] * (1 - at(host.score, 'pull', t));
    if (want >= toil[n]) return n;
    let a = 0, b = n;
    while (b - a > 1) { const m = (a + b) >> 1; if (toil[m] <= want) a = m; else b = m; }
    return a + clamp((want - toil[a]) / (toil[a + 1] - toil[a] || 1));
  };
  /** Where sewing is going on around stitch f: the mean of its neighbours. */
  let sums = new Float64Array(2);
  const front = (f: number, c: number, few = 0) => {
    const n = plan!.count;
    if (!n) return 0;
    const half = few || 11 + Math.min(Math.max(0, f) * 0.3, n * 0.06);
    const a = clamp(Math.floor(f - half), 0, n - 1), b = clamp(Math.ceil(f + half), a + 1, n);
    return (sums[b * 2 + c] - sums[a * 2 + c]) / (b - a);
  };

  /** Needle tip at a feed value. One strike a stitch: up, across while it is clear of the cloth, down, and a moment's stop. */
  const tipAt = (f: number, out: Point) => {
    const n = plan!.count, w = plan!.thread;
    if (f < 0 || f >= n) {
      const away = f < 0 ? -f : f - n;
      const lift = w * 150 * away ** 1.6 - w * DIVE * (1 - smooth(0, 0.07, away));
      for (let c = 0; c < 3; c++) out[c] = (c < 2 ? E(f < 0 ? 0 : n - 1, f < 0 ? c : c + 2) : 0) + axis[c] * lift;
      return;
    }
    const i = Math.floor(f), u = f - i, go = smooth(0.2, 0.7, u);
    for (let c = 0; c < 2; c++) out[c] = mix(i ? E(i - 1, c + 2) : E(0, c), E(i, c + 2), go);
    const len = Math.hypot(E(i, 2) - E(i, 0), E(i, 3) - E(i, 1));
    out[2] = -w * DIVE + smooth(0.07, 0.42, u) * (1 - smooth(0.68, 0.93, u)) * (w * (DIVE + 5) + len * 0.12);
  };
  const tip: Point = [0, 0, 0];
  const work = new Float64Array(NODES * 3);

  /** The thread from the last hole, through the eye, up to the spool somewhere off frame. */
  const workingThread = (f: number, t: number, p: Float64Array) => {
    const n = plan!.count, w = plan!.thread, L = needleLength();
    tipAt(f, tip);
    const i = clamp(Math.floor(f), 0, n - 1);
    const eye: Point = [tip[0] + axis[0] * L * EYE, tip[1] + axis[1] * L * EYE, tip[2] + axis[2] * L * EYE];
    // Until the needle has arrived there is no thread in the cloth, only the end it carries.
    const sunk = f < 0 ? smooth(-0.12, 0, f) : 1, c0 = f >= n ? 2 : 0;
    const from: Point = [mix(eye[0], E(i, c0), sunk), mix(eye[1], E(i, c0 + 1), sunk), mix(eye[2], -w * 1.4, sunk)];
    const span = Math.hypot(eye[0] - from[0], eye[1] - from[1], eye[2] - from[2]);
    const u = f - Math.floor(f);
    const slack = f >= n ? 0.06 : f < 0 ? 0 : 0.3 * (1 - smooth(0.55, 1, u)) + 0.12;
    const sway = noise1(t * 2.1, 4) * 0.5;
    for (let k = 0; k < LOW; k++) {
      const s = k / (LOW - 1), arc = 4 * s * (1 - s) * span * slack;
      p[k * 3] = mix(from[0], eye[0], s) - arc * (0.5 + sway);
      p[k * 3 + 1] = mix(from[1], eye[1], s) + arc * 0.35;
      p[k * 3 + 2] = mix(from[2], eye[2], s) + arc * 0.8;
    }
    const top: Point = [tip[0] + axis[0] * L * 0.9 - w * 2, tip[1] + axis[1] * L * 0.9 - w * 0.4, tip[2] + axis[2] * L * 0.9 + w];
    const reach = Math.max(host.width, host.height) * 0.9;
    for (let k = LOW; k < NODES; k++) {
      const s = (k - LOW + 1) / (NODES - LOW);
      if (s < 0.4) {
        const q = s / 0.4;
        for (let c = 0; c < 3; c++) p[k * 3 + c] = mix(eye[c], top[c], q) + (c === 0 ? -w * 1.4 : 0) * Math.sin(Math.min(1, q * 4) * Math.PI * 0.5) * (1 - q);
      } else {
        const q = (s - 0.4) / 0.6, wave = Math.sin(q * 5 - t * 9) * w * 3 * q;
        p[k * 3] = top[0] + reach * (0.2 * q + 0.2 * q * q) + wave;
        p[k * 3 + 1] = top[1] + reach * 0.24 * q - wave;
        p[k * 3 + 2] = top[2] + reach * 0.7 * q;
      }
    }
  };

  /* ---- the thread once it is cut: a rope lying on canvas, then pulled ---- */
  let cutAt = 0;
  let timed: Score | null = null;
  const tail = new Sim<Tail>({
    dt: 1 / 240,
    init: () => ({ live: false, loose: false, tugged: false, rest: 0, home: [0, 0, 0], p: new Float64Array(NODES * 3), q: new Float64Array(NODES * 3) }),
    clone: (s) => ({ ...s, home: [...s.home], p: s.p.slice(), q: s.q.slice() }),
    advance(s, t) {
      if (!plan || !plan.count || t < cutAt) return;
      const w = plan.thread, { p, q } = s;
      if (!s.live) {
        s.live = true;
        const full = new Float64Array(NODES * 3);
        workingThread(plan.count + CUT, cutAt, full);
        for (let k = 0; k < NODES; k++) {
          const u = (k / (NODES - 1)) * (LOW - 1), j = Math.min(LOW - 2, Math.floor(u));
          for (let c = 0; c < 3; c++) p[k * 3 + c] = mix(full[j * 3 + c], full[(j + 1) * 3 + c], u - j);
          // Springs back from the blade, with a twist left in it from the spool.
          const e = k / (NODES - 1);
          q[k * 3] = p[k * 3] - (Math.sin(e * 4) * 50 * e - 70 * e) * w * 0.003;
          q[k * 3 + 1] = p[k * 3 + 1] - (Math.cos(e * 4) * 36 * e + 300 * e) * w * 0.003;
          q[k * 3 + 2] = p[k * 3 + 2];
          if (k) s.rest += Math.hypot(p[k * 3] - p[k * 3 - 3], p[k * 3 + 1] - p[k * 3 - 2], p[k * 3 + 2] - p[k * 3 - 1]);
        }
        s.rest /= NODES - 1;
      }
      const tug = at(host.score, 'tug', t);
      const g1 = leftAt(t);
      const z = (NODES - 1) * 3;
      if (tug > 0 && !s.tugged) { s.tugged = true; s.home = [p[z], p[z + 1], p[z + 2]]; }
      s.loose = s.tugged && g1 <= 0;
      const i = Math.floor(g1), u = g1 - i;
      // At speed the zigzag of single stitches is a blur, and the thread comes from the middle of it.
      const rush = smooth(60, 300, (leftAt(t - 0.02) - g1) / 0.02);
      const foot: Point = [mix(mix(E(i, 0), E(i, 2), u), front(g1, 0, 9), rush), mix(mix(E(i, 1), E(i, 3), u), front(g1, 1, 9), rush), g1 < plan.count ? w * 0.8 : 0];
      const out: Point = [host.width * 0.62 + w * 20, -host.height * 0.34, w * 16];
      const hand: Point = [mix(s.home[0], out[0], tug), mix(s.home[1], out[1], tug) + Math.sin(t * 19) * w * 3 * Math.min(1, tug), mix(s.home[2], out[2], Math.min(1.4, tug))];
      if (s.tugged && !s.loose) {
        // The hand takes in what the cloth lets go. Held at a corner the thread is a straight line; when it slips, some slack runs through.
        const span = Math.hypot(hand[0] - foot[0], hand[1] - foot[1], hand[2] - foot[2]) / (NODES - 1);
        const free = Math.min(1, (leftAt(t - 0.02) - g1) / 0.02 / 900);
        const want = span * (1.003 + 0.05 * free);
        s.rest = Math.max(span * 1.002, s.rest + (want - s.rest) * (want < s.rest ? 0.07 : 0.4));
      }
      const fall = (w * 420) / 240 / 240, drag = s.tugged ? 0.988 : 0.982;
      for (let k = 0; k < NODES; k++) {
        const a = k * 3;
        for (let c = 0; c < 3; c++) {
          const v = (p[a + c] - q[a + c]) * drag;
          q[a + c] = p[a + c];
          p[a + c] += v - (c === 2 ? fall : 0);
        }
      }
      // Keep the length, and resist bending over two spans and over six.
      const pull = (k: number, gap: number, stiff: number, want: number, only: boolean) => {
        const a = k * 3, b = a - gap * 3;
        const dx = p[a] - p[b], dy = p[a + 1] - p[b + 1], dz = p[a + 2] - p[b + 2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
        if (only && d > want) return;
        const f = ((d - want) / d) * 0.5 * stiff;
        p[a] -= dx * f; p[a + 1] -= dy * f; p[a + 2] -= dz * f;
        p[b] += dx * f; p[b + 1] += dy * f; p[b + 2] += dz * f;
      };
      const { rest } = s;
      for (let it = 0; it < 14; it++) {
        if (!s.loose) p.set(foot, 0);
        if (s.tugged) p.set(hand, z);
        for (let k = 1; k < NODES; k++) {
          pull(k, 1, 1, rest, false);
          if (k > 1) pull(k, 2, 0.6, rest * 1.97, true);
          if (k > 5) pull(k, 6, 0.22, rest * 5.91, true);
        }
      }
      for (let k = 0; k < NODES; k++) {
        const a = k * 3;
        if (p[a + 2] < w * 0.5 && (k || s.loose)) {
          p[a + 2] = w * 0.5;
          const grip = s.tugged ? 0.1 : 0.4; // canvas holds on to thread
          q[a] = mix(q[a], p[a], grip);
          q[a + 1] = mix(q[a + 1], p[a + 1], grip);
        }
      }
    },
  }, host.input);

  /* ---- camera: starts on the first stitches, follows the needle loosely, ends across the whole word ---- */
  const axes = (yaw: number, tilt: number, roll: number) => {
    const F = [-Math.sin(yaw) * Math.cos(tilt), Math.sin(tilt), -Math.cos(tilt) * Math.cos(yaw)];
    const rl = Math.hypot(F[2], F[0]), r0 = [-F[2] / rl, 0, F[0] / rl];
    const u0 = [r0[1] * F[2] - r0[2] * F[1], r0[2] * F[0] - r0[0] * F[2], r0[0] * F[1] - r0[1] * F[0]];
    const c = Math.cos(roll), s = Math.sin(roll);
    return { F, R: r0.map((v, i) => v * c + u0[i] * s), U: u0.map((v, i) => v * c - r0[i] * s) };
  };
  const RAD = Math.PI / 180;
  /** Seen at an angle, a long word needs more room than a stack: the shape of the text decides how far aside we stand. */
  const pose = (t: number, wide: number) => {
    const s = host.score, z = clamp(at(s, 'zoom', t));
    const k = mix(1, host.opts.angle * wide, z);
    const yaw = at(s, 'yaw', t) * k + noise1(t * 0.22, 5) * 1.1 * alive(t);
    return axes(yaw * RAD, at(s, 'tilt', t) * mix(1, 0.35 + 0.65 * Math.min(1, Math.abs(host.opts.angle)), z) * RAD, -0.32 * yaw * z * RAD);
  };
  const alive = (t: number) => smooth(0, 1, t) * (1 - smooth(host.score.end - 1, host.score.end, t)); // the last frame has to meet the first
  let framing: { x: number; y: number; span: number; wide: number } | null = null;
  /** Where to stand so that the word, seen from the angle of the hold, fills the frame as asked. */
  const frameWord = () => {
    const { box, lines } = plan!, a = host.width / host.height, wide = smooth(0.7, 2.6, (box.x1 - box.x0) / (box.y1 - box.y0));
    if (!plan!.count) return { x: 0, y: 0, span: host.height, wide };
    const { F, R, U } = pose(host.score.hold, wide);
    let x = (box.x0 + box.x1) / 2, y = (box.y0 + box.y1) / 2, span = host.height;
    for (let turn = 0; turn < 24; turn++) {
      const d = span / 2 / LENS, eye = [x - F[0] * d, y - F[1] * d, -F[2] * d];
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const line of lines) for (const px of [line.x0, line.x1]) for (const py of [line.y0, line.y1]) {
        const v = [px - eye[0], py - eye[1], -eye[2]], dot = (q: number[]) => v[0] * q[0] + v[1] * q[1] + v[2] * q[2];
        const z = Math.max(d * 0.2, dot(F)), sx = dot(R) / z / LENS / a, sy = dot(U) / z / LENS;
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
      }
      // Slide until it is centred on screen, step back until the wider side fits.
      const mx = ((x0 + x1) / 2) * (span / 2) * a, my = ((y0 + y1) / 2) * (span / 2);
      x += (R[0] * mx + U[0] * my) * 0.8; y += (R[1] * mx + U[1] * my) * 0.8;
      span *= Math.max((x1 - x0) / 2, (y1 - y0) / 2) ** 0.8;
    }
    // What the crop costs is taken from the beginning: the end of the word is where the thread will be picked up.
    const lost = (1 - 1 / Math.max(1, host.opts.crop)) * span * 0.42;
    x += (R[0] * a * 0.7 - U[0] * 1.85) * lost; y += (R[1] * a * 0.7 - U[1] * 1.85) * lost;
    return { x, y, span: span / host.opts.crop, wide };
  };
  const aim = (t: number): Aim => {
    const { count: N, thread: w } = plan!, whole = (framing ??= frameWord()), zoom = at(host.score, 'zoom', t);
    // Close enough to count fibres, but the first stitches have to be in the picture from end to end.
    const lead = N ? Math.hypot(E(2, 2) - E(2, 0), E(2, 3) - E(2, 1)) : 0;
    const near = Math.max(w * 22 * Math.max(1, (host.height / host.width) * 0.9), (lead * 1.4 * host.height) / host.width);
    const span = near * Math.pow(whole.span / near, zoom);
    // Close up, the picture stays with the place where thread is going in, or coming out.
    const keep = N ? clamp(1 - Math.abs(zoom) ** 1.4) : 0, seen = Math.min(clamp(needleAt(t), 0, N), leftAt(t));
    const look = [mix(whole.x, front(seen, 0), keep) + noise1(t * 0.35, 8) * span * 0.01 * alive(t), mix(whole.y, front(seen, 1) + w * 3, keep) + noise1(t * 0.31, 9) * span * 0.01 * alive(t)];
    const dist = span / 2 / LENS, { F, R, U } = pose(t, whole.wide);
    return { eye: [look[0] - F[0] * dist, look[1] - F[1] * dist, -F[2] * dist], F, R, U, span, dist, look };
  };
  /** The spot on the cloth under a point of the stage (0..1, y down), and how much cloth the picture shows there. */
  const ground = (x: number, y: number, t: number): Point => {
    if (!plan || !plan.count) return [0, 0, 1];
    const { eye, F, R, U, span } = aim(t), sx = (x * 2 - 1) * LENS * (host.width / host.height), sy = (1 - y * 2) * LENS;
    const d = F.map((v, i) => v + R[i] * sx + U[i] * sy), k = -eye[2] / Math.min(d[2], -0.08);
    return [eye[0] + d[0] * k, eye[1] + d[1] * k, span];
  };

  /* ---- the visitor's hand: carries the lamp, and brushes cloth and satin while pressed ---- */
  const hand = new Sim<Hand>({
    dt: 1 / 120,
    init: () => ({ x: 0.5, y: 0.3, vx: 0, vy: 0, on: 0, lean: new Float32Array(BRUSH[0] * BRUSH[1] * 2) }),
    clone: (s) => ({ ...s, lean: s.lean.slice() }),
    advance(s, t, input: InputTrack) {
      const m = input.at(t);
      if (m.over && s.on < 0.01) { s.x = m.x; s.y = m.y; }
      const here = m.over || m.down;
      s.on += ((here ? 1 : 0) - s.on) * (here ? 0.05 : 0.016);
      s.vx += (90 * (m.x - s.x) - 17 * s.vx) / 120;
      s.vy += (90 * (m.y - s.y) - 17 * s.vy) / 120;
      if (here) { s.x += s.vx / 120; s.y += s.vy / 120; }
      const speed = Math.hypot(s.vx, s.vy);
      if (!m.down || speed < 0.03) return;
      // The camera looks at an angle: find the spot on the cloth, and which way the hand moves over it.
      const seen = Math.min(t, host.score.hold), here_ = ground(s.x, s.y, seen), next = ground(s.x + s.vx * 0.01, s.y + s.vy * 0.01, seen);
      const wx = next[0] - here_[0], wy = next[1] - here_[1], wl = Math.hypot(wx, wy) || 1, wide = here_[2] * 0.0065;
      const [bw_, bh_] = BRUSH;
      for (let j = 0; j < bh_; j++) for (let i = 0; i < bw_; i++) {
        const dx = ((i + 0.5) / bw_ - 0.5) * host.width - here_[0], dy = ((j + 0.5) / bh_ - 0.5) * host.height - here_[1];
        const k = Math.exp(-(dx * dx + dy * dy) / (wide * here_[2])) * Math.min(1, speed * 0.22);
        if (k < 0.004) continue;
        const a = (j * bw_ + i) * 2;
        s.lean[a] += (wx / wl - s.lean[a]) * k;
        s.lean[a + 1] += (wy / wl - s.lean[a + 1]) * k;
      }
    },
  }, host.input);

  const vp = new Float32Array(16);
  const ages = new Float32Array(12), loosen = new Float32Array(6);
  const past = [0, 0.02, 0.04, 0.07, 0.1, 0.14, 0.19, 0.25, 0.32, 0.4, 0.5, 0.62];

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      const needs = ['*', 'size', 'font', 'text', 'thread', 'longest', 'seed'];
      if (needs.some((k) => changed.has(k)) && host.width && host.height) {
        plan = planStitches({
          text: o.text.trim(), font: o.font, width: host.width, height: host.height, thread: o.thread / 1000 / 1.22, longest: o.longest, seed: o.seed });
        stitches?.dispose();
        coarse?.dispose();
        pricks?.dispose();
        if (field) gl.deleteTexture(field.tex);
        const list = { ends: { size: 4, data: plan.ends, instanced: true }, bed: { size: 4, data: plan.bed, instanced: true }, tag: { size: 4, data: plan.tag, instanced: true } };
        const names = ['corner', 'ends', 'bed', 'tag'];
        const arcs = (stations: number[]) => {
          const corner: number[] = [], index: number[] = [];
          stations.forEach((s, i) => {
            corner.push(s, -1, s, 0, s, 1);
            if (i) for (const c of [0, 1]) { const a = (i - 1) * 3 + c, b = a + 3; index.push(a, a + 1, b, b, a + 1, b + 1); }
          });
          return g.mesh({ corner: { size: 2, data: new Float32Array(corner) }, ...list }, names, new Uint16Array(index));
        };
        stitches = arcs([0, 0.05, 0.14, 0.3, 0.5, 0.7, 0.86, 0.95, 1]);
        coarse = arcs([0, 0.08, 0.26, 0.74, 0.92, 1]);
        const squares = [0, 1, 2].flatMap((k) => [-1, -1, k, 1, -1, k, -1, 1, k, 1, 1, k]);
        pricks = g.mesh({ corner: { size: 3, data: new Float32Array(squares) }, ...list }, names, new Uint16Array([0, 4, 8].flatMap((k) => [k, k + 1, k + 2, k + 2, k + 1, k + 3])));
        field = g.texture({ ...plan.field, channels: 4 });
        sums = new Float64Array((plan.count + 1) * 2);
        for (let i = 0; i < plan.count; i++) for (let c = 0; c < 2; c++) sums[i * 2 + 2 + c] = sums[i * 2 + c] + (plan.ends[i * 4 + c] + plan.ends[i * 4 + 2 + c]) / 2;
      }
      timed = null;
      framing = null;
      hand.forget(0);
      return plan?.count ?? 0;
    },
    onInput: (t) => hand.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s, width: W, height: H } = host;
      if (!plan || !field || !stitches || !coarse || !pricks) return;
      const N = plan.count, w = plan.thread;
      if (timed !== s) {
        // When does the feed pass the cut? Keys can be dragged, so look it up instead of assuming.
        timed = s;
        cutAt = Infinity;
        for (let q = 0; q < s.end; q += 1 / 240) if (needleAt(q) >= N + CUT) { cutAt = q; break; }
        tail.forget(0);
        framing = null;
      }
      const yarn = linear(o.yarn).slice(0, 3), live = linear(o.live).slice(0, 3), bare = linear(o.cloth);
      const clear = bare[3] < 0.5 ? 1 : 0;
      const cloth = clear ? [0.1, 0.1, 0.1] : bare.slice(0, 3);
      const cw = g.canvas.width, ch = g.canvas.height;
      sizeLayers(cw, ch);
      g.resize(lit, cw, ch);
      g.resize(over, cw, ch);
      g.resize(cast, Math.max(1, cw >> 1), Math.max(1, ch >> 1));
      if (!still) g.resize(soft, Math.max(1, cw >> 1), Math.max(1, ch >> 1));

      const mine = hand.at(Math.max(0, clock));
      const leaning = host.input.touches.length > 0;
      if (leaning || brushed) {
        for (let i = 0; i < brushBytes.length; i++) brushBytes[i] = Math.round(128 + (leaning ? mine.lean[i] * 127 : 0));
        gl.bindTexture(gl.TEXTURE_2D, brush.tex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BRUSH[0], BRUSH[1], gl.RG, gl.UNSIGNED_BYTE, brushBytes);
        brushed = leaning;
      }

      const lampOn = [2.5, 2.42, 2.28]; // late sun, kept close to neutral
      const sky = [0.262, 0.272, 0.288];
      const samples = still ? 8 : host.dpr < 1.4 && quality > 0.8 ? 2 : 1;
      const copies = still ? COPIES : quality > 0.6 ? 6 : 4;
      const small = Math.min(W, H);
      let pass = 0;

      film.expose(t, samples > 1 ? 150 : 0, samples, (now, target) => {
        const jx = samples > 1 ? ((pass * 0.7548777 + 0.5) % 1) - 0.5 : 0, jy = samples > 1 ? ((pass * 0.5698403 + 0.5) % 1) - 0.5 : 0;
        const turn = pass * 1.7;
        pass++;
        const feed = needleAt(now);
        const left = leftAt(now);
        const heal = 1 - at(s, 'heal', now);
        const head = clamp(feed, 0, N);
        const sewn = Math.min(head, left);

        const { eye, F, R, U, span, dist, look } = aim(now), [lookX, lookY] = look, zoom = at(s, 'zoom', now);
        const n = dist * 0.25, f = dist * 4, a = cw / ch;
        const row = (v: number[], k: number) => [v[0] * k, v[1] * k, v[2] * k, -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]) * k];
        const X = row(R, 1 / (LENS * a)), Y = row(U, 1 / LENS), Z = row(F, 1);
        for (let c = 0; c < 4; c++) {
          vp[c * 4] = X[c] - Z[c] * ((2 * jx) / cw);
          vp[c * 4 + 1] = Y[c] - Z[c] * ((2 * jy) / ch);
          vp[c * 4 + 2] = Z[c] * ((f + n) / (f - n)) - (c === 3 ? (2 * f * n) / (f - n) : 0);
          vp[c * 4 + 3] = Z[c];
        }
        // Focus rides on the needle during the close-up and rests on the cloth afterwards.
        const close = N ? 1 - smooth(0.05, 0.6, zoom) : 0;
        const spot = [mix(lookX, front(Math.min(sewn, N), 0), close), mix(lookY, front(Math.min(sewn, N), 1), close)];
        const focus = (spot[0] - eye[0]) * F[0] + (spot[1] - eye[1]) * F[1] + (w * 2 * close - eye[2]) * F[2];
        const aperture = o.depth * ch * mix(0.055, 0.045, clamp(zoom));

        /* lamp: low and far, or wherever the visitor carries it */
        const az = (at(s, 'sun', now) * Math.PI) / 180, el = (o.rake * Math.PI) / 180;
        const far = Math.max(W, H) * 1.25;
        const [hx, hy] = mine.on > 0.001 ? ground(mine.x, mine.y, now) : [0, 0], hz = span * (0.1 + 0.28 * Math.tan(el));
        const lamp = [mix(Math.cos(az) * Math.cos(el) * far, hx, mine.on), mix(Math.sin(az) * Math.cos(el) * far, hy, mine.on), mix(Math.sin(el) * far, hz, mine.on)];
        // The window's light lies across the cloth and creeps on as the sun moves.
        const across = 0.62 + (az - 2) * 0.3, pane = [Math.cos(across), Math.sin(across), PANE + (at(s, 'sun', now) - 140) * 0.006, 0.8 * (1 - mine.on) * (1 - clear)];
        const lampRef = mix(far, span * 0.62, mine.on);

        /* 1. stitches into the layers */
        gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
        gl.viewport(0, 0, cw, ch);
        gl.clearColor(0, 0, 0, 0);
        gl.depthMask(true);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        const drawn = Math.min(N, Math.ceil(sewn));
        if (drawn > 0) {
          for (let k = 0; k < 12; k++) ages[k] = needleAt(now - past[k]) - 1 + (needleAt(now - past[k]) > N ? 1e-3 * (12 - k) : 0);
          for (let k = 0; k < 6; k++) loosen[k] = left < N || at(s, 'pull', now + 0.12) > 0 ? leftAt(now + k * 0.02) : 1e6 - k;
          sewing.use({ vp, ages, loosen });
          // A stitch exists once the needle has gone down at its far end.
          g.draw((w * ch) / span < 11 && !still ? coarse! : stitches!, undefined, left < N ? Math.ceil(left) : Math.floor(sewn));
        }
        if (left < N && heal > 0.01) {
          gl.depthMask(false);
          gl.enable(gl.BLEND);
          gl.blendEquation(gl.MAX);
          gl.blendFunc(gl.ONE, gl.ONE);
          holes.use({ vp, heal, left, weave: w * o.weave });
          g.draw(pricks!, undefined, N);
          gl.blendEquation(gl.FUNC_ADD);
          gl.disable(gl.BLEND);
          gl.depthMask(true);
        }
        gl.disable(gl.DEPTH_TEST);

        /* 2. needle and loose thread, at several moments inside this one */
        const open = 1 / 24 / 2.4 / samples;
        const cut = now >= cutAt;
        // What still separates neighbouring moments is spread over the gap, or a fast needle would leave stripes.
        const f0 = clamp(needleAt(now - open / 2), -1, N + 1), f1 = clamp(needleAt(now + open / 2), -1, N + 1);
        tipAt(f0, tip);
        const [sx, sy] = tip;
        tipAt(f1, tip);
        const fi1 = Math.floor(clamp(f1, 0, Math.max(0, N - 1))), stride = Math.hypot(E(fi1, 2) - E(fi1, 0), E(fi1, 3) - E(fi1, 1));
        const smear = Math.max((Math.hypot(tip[0] - sx, tip[1] - sy) / copies) * 1.5, Math.min(((f1 - f0) * 2.5) / copies, 0.45) * stride);
        let flutter = smear;
        // Many strikes in one exposure: thread and needle are everywhere and nowhere, and spread too thin to count.
        const thin = 1 - 0.68 * smooth(0.3, 2, f1 - f0), rush = smooth(0.07, 0.28, f1 - f0);
        for (let m = 0; m < COPIES; m++) {
          const tm = m < copies ? now + (copies > 1 ? m / (copies - 1) - 0.5 : 0) * open : now;
          const weight = m < copies && N ? 1 / copies : 0;
          const fm = needleAt(tm);
          tipAt(clamp(fm, -1, N + 1), tip);
          const there = fm > -0.999 && fm < N + 0.999 ? weight * thin : 0;
          tips.set(tip, m * 4);
          tips[m * 4 + 3] = there;
          if (tm < cutAt) {
            workingThread(clamp(fm, -1, N + 1), tm, work);
            layRope(m, work, 0, NODES, there);
            // Thread bunched up between hole and eye, or folded round the eye, would add up to sparks in a blur.
            const e = LOW * 3 - 3, room = smooth(w * 2, w * 7, Math.hypot(work[e] - work[0], work[e + 1] - work[1], work[e + 2] - work[2]));
            if (rush > 0) for (let k = 0; k < LOW + 14; k++) ropeData[((m + COPIES * 2) * NODES + k) * 4] *= 1 - rush * (1 - smooth(3, 13, Math.abs(k - LOW + 0.5)) * (k < LOW ? room : 1));
            ropeData.fill(0, (m + COPIES * 3) * NODES * 4, (m + COPIES * 3 + 1) * NODES * 4);
          } else {
            workingThread(clamp(fm, -1, N + 1), tm, work);
            layRope(m + COPIES, work, LOW - 1, NODES - LOW + 1, there);
            const tr = Math.max(t + (tm - t) * 0.2, cutAt + 1 / 120); // a taut thread is stiff: it hardly smears
            const rope = tail.at(tr);
            const g_ = leftAt(tr);
            // The rope moves in steps of 1/240 s; between two steps it is somewhere in between.
            const part = clamp(tr * 240 - Math.floor(tr * 240 + 1e-6));
            let moved = 0;
            for (let k = 0; k < work.length; k++) { work[k] = mix(rope.q[k], rope.p[k], part); moved += (rope.p[k] - rope.q[k]) ** 2; }
            flutter = (Math.sqrt(moved / NODES) * 240 * open * 0.35) / copies;
            // Freshly pulled thread keeps the zigzag it was sewn in for a while.
            const calm = 1 - 0.85 * smooth(60, 300, (leftAt(tr - 0.02) - g_) / 0.02);
            if (g_ < N) for (let k = 1; k < NODES - 1; k++) {
              const d = k * rope.rest, bend = Math.sin((d / w) * 0.62 - g_ * 1.9) * w * 1.5 * calm * Math.exp(-d / (small * 0.28)) * Math.min(1, k / 3);
              const dx = rope.p[k * 3 + 3] - rope.p[k * 3 - 3], dy = rope.p[k * 3 + 4] - rope.p[k * 3 - 2], dl = Math.hypot(dx, dy) || 1;
              work[k * 3] -= (dy / dl) * bend;
              work[k * 3 + 1] += (dx / dl) * bend;
              work[k * 3 + 2] += Math.abs(bend) * 0.6;
            }
            const off = at(s, 'tug', tm) >= 3 ? 0 : weight;
            layRope(m, work, 0, NODES, off);
          }
        }
        gl.bindTexture(gl.TEXTURE_2D, ropes.tex);
        gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, NODES, COPIES * 4, gl.RGBA, gl.FLOAT, ropeData);
        const view = { vp, eye, camF: F, lamp, lampRef, lampCol: lampOn, sky, pane, unit: small, gloss: o.gloss, thread: w, live, focus, aperture, resY: ch, fov: LENS, ropes, deep: COPIES * 2, tips, axis, reach: needleLength() };
        const ribbons = (shadow: number) => {
          g.blend('add');
          ribbon.use({ ...view, shadow, steel: 0, smear: flutter, first: 0, cutEnds: [left <= 0 ? 1 : 0, cut ? 1 : 0] });
          g.draw(threadStrip, undefined, copies);
          if (feed < N + 1) {
            if (cut) { ribbon.use({ first: COPIES, cutEnds: [1, 0] }); g.draw(threadStrip, undefined, copies); }
            ribbon.use({ steel: 1, smear });
            g.draw(needleStrip, undefined, copies);
          }
          g.blend('off');
        };
        g.begin(cast);
        ribbons(1);
        g.begin(over);
        ribbons(0);

        /* 3. light */
        tipAt(clamp(feed, -1, N + 1), tip);
        // While the needle is in, the cloth goes down with it; on the way out it clings and is lifted a little.
        const sunk = feed > 0 && feed < N ? smooth(w * 2.5, -w * 1.5, tip[2]) : 0, push = sunk * (feed % 1 > 0.5 ? 1 : mix(1, -0.5, smooth(0.05, 0.2, feed % 1)));
        const down = tip[2] / axis[2];
        // Where the working thread comes out it holds the cloth down until the next strike.
        const seat = clamp(Math.floor(feed), 0, N - 1), grip = feed > 0 && left > 0 ? 0.85 * smooth(0.12, 0.3, feed % 1) * (1 - smooth(0.5, 0.68, feed % 1)) : 0;
        const poke = grip > sunk ? [E(seat, 0), E(seat, 1), grip * (1 - rush)] : [tip[0] - axis[0] * down, tip[1] - axis[1] * down, push * (1 - rush)]; // at speed the cloth has no time to give
        g.begin(lit);
        shade.use({
          g0, g1, canvas, drape, field: field!, brush, shadows: cast, res: [cw, ch], jitter: [jx, jy], stage: [W, H], vp, eye, camR: R, camU: U, camF: F, fov: LENS,
          thread: w, head, sewn, total: Math.max(N, 1), clear, press: heal, weave: w * o.weave, pucker: o.pucker, unit: small, touched: leaning ? 1 : 0, cloth, poke, root: [E(seat, feed >= N ? 2 : 0), E(seat, feed >= N ? 3 : 1), feed > -0.05 && left > 0 ? 1 - smooth(0.2, 0.6, zoom) : 0],
          yarn, live, lamp, lampRef, lampCol: lampOn, sky, pane, gloss: o.gloss,
          steps: still ? 8 : 5,
        });
        g.draw();

        /* 4. lens */
        const optics = { src: lit, res: [cw, ch], eye, camR: R, camU: U, camF: F, fov: LENS, focus, aperture, turn };
        if (!still) {
          g.begin(soft);
          blur.use(optics);
          g.draw();
        }
        g.begin(target, null);
        lens.use({ ...optics, soft, over, vignette: 0.2, clear, quick: still ? 0 : 1 });
        g.draw();
      });
    },
    dispose() {
      layers.forEach((q) => gl.deleteTexture(q));
      gl.deleteFramebuffer(frame);
      gl.deleteRenderbuffer(deep);
      gl.deleteTexture(ropes.tex);
      g.dispose();
    },
  };
}

const stitch = define({
  id: 'stitch',
  params,
  score,
  mount,
  poster: 0.93,
  ratio: 0.625,
  interactive: 'hover',
  settle: 2.4,
  say: (o) => o.text.replace(/\s*\n\s*/g, ' '),
});

export type StitchOptions = NonNullable<Parameters<typeof stitch>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { stitch };
