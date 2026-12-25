/**
 * 改稿  Redline
 * 給原稿與定稿兩句話，紅筆當場改給你看，敲兩下，鉛字重排。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Serif:wght@800&family=Caveat&display=swap">
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { redline } from './redline';
 *   const piece = redline('#stage', {
 *     before: 'The final\nfinal darft.', after: 'Not the\nfinal draft.',
 *     font: '800 "Noto Serif", serif', hand: '"Caveat", cursive',
 *   });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 redline.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={redline} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.6:1。
 * 字體　`font` 和 `hand` 只寫字重與字體名稱，不寫字級。字體要由頁面載入，沒載入就用系統字體。
 * 環境　需要 WebGL2。沒有、或顯示卡中途斷線時，同樣的字改用 Canvas 2D 繼續動，piece.failed 是 true，piece.why 寫原因；接得回來就自動接回。一頁最好不超過八件。
 * 無障礙　系統開了「減少動態效果」時不自動播放，停在代表畫面；程式呼叫 play() 仍然會播。
 *
 * 方法　play() pause() replay() seek(秒) set({ 選項 }) destroy()　seek(秒, true) 會立刻畫完才返回
 * 讀取　time duration playing score failed why　rate 可寫　await piece.ready 等到字體與第一格就緒
 * 事件　piece.on('end', fn) 會傳回取消用的函式：ready play pause tick loop end take change fail recover
 * 輸出　ghost(秒) 取一格，capture({ width, height, fps }, 每格呼叫) 逐格輸出
 * 時間　傳 score: { tracks: { 軌道: { keys: [{ t: 秒, v: 值, e: 曲線 }] } } } 改節奏；曲線是 [x1, y1, x2, y2]、{ spring: [次數, 阻尼] }、'linear' 或 'hold'
 * 軌道　pen 校對、hand 鉛筆進出、clear 收去筆跡、reflow 重排、drop 補字落位、上墨、lay 放下鉛筆、camera 鏡頭、pull 抽換校樣
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 校對符號由兩句的差異決定：插入、刪除、對調、大小寫。改動二到五處、全句 30 字以內最好看。
 * · 英文逐詞比對，中文逐字比對；拼錯一兩個字母的詞只改那幾個字母。
 * · 定稿以真的文字疊在畫面上，可以選取複製，報讀器只唸定稿一次。
 * · 英文字母與數字是內建的編輯手寫；中文從手寫字體取骨架，任何楷體、硬筆體都可以換上。
 * · 鉛筆自己找不擋住句子的握法，換字、換版面都一樣。
 * · 打開「含退場」和循環：校樣抽走，下面是還沒改的那一張，正好接回開頭。
 *
 * 選項
 *   before       'The final\nfinal darft.'  文字，最多 120 字         原稿：中文逐字比對，英文逐詞比對
 *   after        'Not the\nfinal draft.'  文字，最多 120 字         定稿：校對符號由兩句的差異決定
 *   slug         文字，最多 60 字                                頁眉：印在版面上緣的稿名與校次
 *                'Front page    Headline    2nd proof'
 *   font         字重與字體名稱                                  標題字體
 *                '800 "Source Serif 4", "Source Serif Pro", Charter, "Iowan Old Style", Georgia, "Noto Serif TC", "Songti TC", "PMingLiU", serif'
 *   hand         字重與字體名稱                                  手寫字體：中文取這個字體的骨架；英文字母與數字是內建的編輯手寫
 *                '"Iansui", "Klee One", "Bradley Hand", "Segoe Print", "Kaiti TC", "BiauKai", "DFKai-SB", cursive'
 *   paper        '#f4f4f2'             顏色                      紙色
 *   ink          '#0a0a0a'             顏色                      油墨顏色
 *   pencil       '#f0240a'             顏色                      紅筆顏色
 *   desk         '#1b1a19'             顏色                      桌面顏色
 *   neat         0.6                   0–1                       工整度：0 = 火氣很大的主編，1 = 有耐心的校對
 *   pressure     0.65                  0–1                       下筆力道：越重，線越粗、紙紋越淺
 *   view         0.62                  0–1                       視角：0 = 正上方，1 = 貼近桌面從側面看
 *   focus        0.5                   0–1                       景深：越高，前後越模糊；焦點跟著筆尖
 *   lamp         -165                  -180–180 °                燈的方位：−90 = 紙的上方，0 = 右邊
 *
 * 每件作品都有的選項
 *   speed        1                     0.1–3 ×                   速度：播放速率，不影響曲線形狀
 *   loop         false                 true | false              循環：播完後從頭再來
 *   rest         0.6                   0–4 秒                    循環間隔：每次循環之間停多久
 *   exit         false                 true | false              含退場：關閉時停在完成畫面，適合標題；開啟時會演完退場
 *   trigger      'visible'             visible | hover | click | manual  觸發方式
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

/* ========================================================================= pieces/redline/diff */

/** What an editor would do about one difference. Ranges count graphemes, spaces left out. */
interface RedlineEdit {
  kind: 'delete' | 'insert' | 'replace' | 'swap';
  /** Range in the first text; for a swap, the first of the two blocks. */
  b0: number;
  b1: number;
  /** Range in the second text (what gets written in). */
  a0: number;
  a1: number;
  /** Swap only: the second block, in the first text. Between b1 and c0 stands whatever stays put. */
  c0: number;
  c1: number;
}
interface RedlineDiff {
  before: string[];
  after: string[];
  edits: RedlineEdit[];
  /** Where each grapheme of the first text ends up in the second; -1 = deleted. */
  to: Int32Array;
  /** The corrected text with its spaces, for writing words by hand. */
  spaced: boolean[];
}

interface RedlineToken { s: string; from: number; to: number; weight: number; wide: boolean }
interface RedlineChange { b0: number; b1: number; a0: number; a1: number; swap?: [number, number, number, number] }

const redlineWordy = /[\p{L}\p{N}\p{M}'’\-]/u;
const redlineIsPunct = (s: string) => /^[\p{P}\p{S}]$/u.test(s);

/** Chinese is compared character by character, Latin word by word, punctuation on its own. */
function redlineTokens(chars: string[], gaps: boolean[]): RedlineToken[] {
  const out: RedlineToken[] = [];
  chars.forEach((ch, i) => {
    const last = out[out.length - 1];
    const wide = isCjk(ch);
    const wordy = !wide && redlineWordy.test(ch);
    if (wordy && last && !last.wide && !gaps[i] && redlineWordy.test(last.s)) {
      last.s += ch;
      last.to = i + 1;
      last.weight = Math.sqrt(last.to - last.from);
    } else out.push({ s: ch, from: i, to: i + 1, weight: wordy || (wide && !redlineIsPunct(ch)) ? 1 : 0.3, wide });
  });
  return out;
}

function redlineSplit(text: string): { chars: string[]; gaps: boolean[] } {
  const chars: string[] = [];
  const gaps: boolean[] = []; // a space stands before this grapheme
  let gap = false;
  for (const ch of graphemes(text)) {
    if (/^\s+$/.test(ch)) { gap = true; continue; }
    chars.push(ch);
    gaps.push(gap && ch !== '\n');
    gap = false;
  }
  return { chars, gaps };
}

/** Longest common subsequence that prefers unbroken runs, as changes between equal stretches. */
function redlineCompare(a: { s: string; weight: number }[], b: { s: string; weight: number }[]): RedlineChange[] {
  const n = a.length;
  const m = b.length;
  const W = m + 1;
  const hit = new Float64Array((n + 1) * W); // best score of a common run starting exactly here
  const best = new Float64Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const k = i * W + j;
      const d = k + W + 1;
      hit[k] = redlineAlike(a[i].s, b[j].s) ? a[i].weight + Math.max(best[d], hit[d] ? hit[d] + 0.35 : 0) : 0;
      best[k] = Math.max(hit[k], best[k + W], best[k + 1]);
    }
  }
  const out: RedlineChange[] = [];
  let i = 0;
  let j = 0;
  let open: RedlineChange | null = null;
  let run = false;
  while (i < n || j < m) {
    const k = i * W + j;
    if (i < n && j < m && hit[k] && (hit[k] >= best[k] || (run && hit[k] + 0.35 >= best[k]))) {
      open = null;
      run = true;
      i++;
      j++;
      continue;
    }
    run = false;
    if (!open) out.push((open = { b0: i, b1: i, a0: j, a1: j }));
    if (j >= m || (i < n && best[k + W] >= best[k + 1])) open.b1 = ++i;
    else open.a1 = ++j;
  }
  return out;
}

/** The same word, whatever its capitals: those are corrected by themselves. */
const redlineAlike = (x: string, y: string) => x === y || (x.length > 1 && x.toLowerCase() === y.toLowerCase());

const redlineSame = (a: { s: string }[], a0: number, a1: number, b: { s: string }[], b0: number, b1: number) => {
  if (a1 - a0 !== b1 - b0) return false;
  for (let k = 0; k < a1 - a0; k++) if (a[a0 + k].s !== b[b0 + k].s) return false;
  return a1 > a0;
};

/**
 * Two blocks that traded places: one curved line instead of two corrections.
 * Tries every stretch of up to three neighbouring changes, first as a clean trade (A m B → B m A),
 * then with something extra deleted or added next to it.
 */
function redlineSwaps(a: RedlineToken[], b: RedlineToken[], list: RedlineChange[]): RedlineChange[] {
  const plain = (t: RedlineToken[], x: number, y: number) => t.slice(x, y).some((q) => q.weight >= 0.5);
  const find = (b0: number, b1: number, a0: number, a1: number): [number, number] | null => {
    const n = b1 - b0;
    if (n < 2 || n > 12 || a1 - a0 !== n) return null;
    for (let mid = 0; mid <= Math.min(5, n - 2); mid++) {
      for (let la = 1; la <= n - mid - 1; la++) {
        const lb = n - mid - la;
        if (la > 5 || lb > 5) continue;
        if (!redlineSame(a, b0, b0 + la, b, a1 - la, a1) || !redlineSame(a, b1 - lb, b1, b, a0, a0 + lb)) continue;
        if (mid && !redlineSame(a, b0 + la, b1 - lb, b, a0 + lb, a1 - la)) continue;
        if (plain(a, b0, b0 + la) && plain(a, b1 - lb, b1)) return [la, lb];
      }
    }
    return null;
  };
  for (const loose of [0, 4]) {
    for (let k = 0; k < list.length; k++) {
      for (let e = k; e < Math.min(list.length, k + 3); e++) {
        const w = { b0: list[k].b0, b1: list[e].b1, a0: list[k].a0, a1: list[e].a1 };
        if (list.slice(k, e + 1).some((c) => c.swap)) break;
        for (let extra = -loose; extra <= loose; extra++) {
          for (const front of extra ? [false, true] : [false]) {
            const d = Math.max(0, extra); // extra tokens deleted …
            const i = Math.max(0, -extra); // … or added
            const c = { b0: w.b0 + (front ? d : 0), b1: w.b1 - (front ? 0 : d), a0: w.a0 + (front ? i : 0), a1: w.a1 - (front ? 0 : i) };
            const hit = find(c.b0, c.b1, c.a0, c.a1);
            if (!hit) continue;
            const swap: RedlineChange = { ...c, swap: [c.b0, c.b0 + hit[0], c.b1 - hit[1], c.b1] };
            const rest: RedlineChange = front ? { b0: w.b0, b1: c.b0, a0: w.a0, a1: c.a0 } : { b0: c.b1, b1: w.b1, a0: c.a1, a1: w.a1 };
            const put = extra ? (front ? [rest, swap] : [swap, rest]) : [swap];
            return redlineSwaps(a, b, [...list.slice(0, k), ...put, ...list.slice(e + 1)]);
          }
        }
      }
    }
  }
  return list;
}

/** Nobody corrects 'A x B' one letter at a time: absorb a lone survivor between two rewrites. */
function redlineMerge(a: RedlineToken[], list: RedlineChange[]): RedlineChange[] {
  const out: RedlineChange[] = [];
  const bulk = (c: RedlineChange) => Math.max(c.b1 - c.b0, c.a1 - c.a0);
  for (const c of list) {
    const p = out[out.length - 1];
    if (p && !p.swap && !c.swap) {
      const kept = a.slice(p.b1, c.b0);
      const weight = kept.reduce((w, t) => w + t.weight, 0);
      const heavy = Math.min(bulk(p), bulk(c));
      const both = p.b1 > p.b0 && p.a1 > p.a0 && c.b1 > c.b0 && c.a1 > c.a0;
      if (weight <= 0.3 ? both : kept[0].wide ? kept.length === 1 && heavy >= 2 : kept.length === 1 && weight < 1.8 && heavy >= 2 && both) {
        p.b1 = c.b1;
        p.a1 = c.a1;
        continue;
      }
    }
    out.push({ ...c });
  }
  return out;
}

/** One word for another, nearly the same: fix the letters, not the word. Null when they are too far apart. */
function redlineTypo(p: RedlineToken, q: RedlineToken): RedlineChange | null {
  if (p.wide || q.wide || p.to - p.from <= 3 || q.to - q.from <= 3) return null;
  const letters = (s: string) => graphemes(s).map((c, k) => ({ s: c, weight: 1, from: k, to: k + 1, wide: false }));
  const la = letters(p.s), lb = letters(q.s);
  const inner = redlineSwaps(la, lb, redlineCompare(la, lb));
  const cost = inner.reduce((n, e) => n + (e.swap ? 1 : Math.max(e.b1 - e.b0, e.a1 - e.a0)), 0);
  return inner.length === 1 && cost <= 2 && cost / la.length <= 0.34 ? inner[0] : null;
}

/** An editor corrects a sentence, not a chapter: more than this is cut off. */
const REDLINE_MAX = 120;
const redlineCrop = (s: string, max: number) => (s.length <= max ? s : graphemes(s).slice(0, max).join(''));

const redlineMemo: { key: string; diff: RedlineDiff | null } = { key: '', diff: null };

/** Compare two texts the way a copy editor would mark them. */
function redlineDiff(from: string, into: string): RedlineDiff {
  const key = `${from}\u0000${into}`;
  if (redlineMemo.diff && redlineMemo.key === key) return redlineMemo.diff;
  const x = redlineSplit(redlineCrop(from, REDLINE_MAX));
  const y = redlineSplit(redlineCrop(into, REDLINE_MAX));
  const a = redlineTokens(x.chars, x.gaps);
  const b = redlineTokens(y.chars, y.gaps);
  const list = redlineMerge(a, redlineSwaps(a, b, redlineCompare(a, b)));
  // A misspelt word at the end of a longer change is a correction of its own.
  for (let k = list.length - 1; k >= 0; k--) {
    const c = list[k];
    if (c.swap || c.b1 === c.b0 || c.a1 === c.a0 || (c.b1 - c.b0 === 1 && c.a1 - c.a0 === 1) || !redlineTypo(a[c.b1 - 1], b[c.a1 - 1])) continue;
    list.splice(k, 1, { b0: c.b0, b1: c.b1 - 1, a0: c.a0, a1: c.a1 - 1 }, { b0: c.b1 - 1, b1: c.b1, a0: c.a1 - 1, a1: c.a1 });
  }
  // Of a word set twice, strike the first: the second stands where it belongs already.
  list.forEach((c, k) => {
    if (c.swap || c.a1 > c.a0) return;
    const least = k ? list[k - 1].b1 : 0;
    while (c.b0 > least && a[c.b0 - 1].s === a[c.b1 - 1].s) { c.b0--; c.b1--; c.a0--; c.a1--; }
  });

  const to = new Int32Array(x.chars.length).fill(-1);
  const edits: RedlineEdit[] = [];
  const pair = (b0: number, b1: number, a0: number) => { for (let k = b0; k < b1; k++) to[k] = a0 + k - b0; };
  const startA = (k: number) => (k < a.length ? a[k].from : x.chars.length);
  const startB = (k: number) => (k < b.length ? b[k].from : y.chars.length);
  const add = (b0: number, b1: number, a0: number, a1: number, swap?: [number, number, number, number]) => {
    if (swap) {
      const [p0, p1, q0, q1] = swap;
      const lq = q1 - q0;
      const mid = q0 - p1;
      pair(q0, q1, a0);
      pair(p1, q0, a0 + lq);
      pair(p0, p1, a0 + lq + mid);
      edits.push({ kind: 'swap', b0: p0, b1: p1, a0, a1, c0: q0, c1: q1 });
      return;
    }
    edits.push({ kind: b0 === b1 ? 'insert' : a0 === a1 ? 'delete' : 'replace', b0, b1, a0, a1, c0: 0, c1: 0 });
  };

  let ib = 0;
  let ia = 0;
  for (const c of [...list, { b0: a.length, b1: a.length, a0: b.length, a1: b.length } as RedlineChange]) {
    // The equal stretch before it. Letters that differ in their capitals only are corrected one by one.
    for (; ib < c.b0; ib++, ia++) {
      for (let k = 0; k < a[ib].to - a[ib].from; k++) {
        const p = a[ib].from + k, q = b[ia].from + k;
        if (x.chars[p] === y.chars[q]) to[p] = q;
        else add(p, p + 1, q, q + 1);
      }
    }
    ib = c.b1;
    ia = c.a1;
    if (c.b0 === c.b1 && c.a0 === c.a1) continue;
    if (c.swap) { add(startA(c.b0), startA(c.b1), startB(c.a0), startB(c.a1), c.swap.map(startA) as [number, number, number, number]); continue; }
    const p = a[c.b0], q = b[c.a0];
    const e = c.b1 - c.b0 === 1 && c.a1 - c.a0 === 1 ? redlineTypo(p, q) : null;
    if (e) {
      pair(p.from, p.from + e.b0, q.from);
      pair(p.from + e.b1, p.to, q.from + e.a1);
      add(p.from + e.b0, p.from + e.b1, q.from + e.a0, q.from + e.a1, e.swap?.map((v) => v + p.from) as [number, number, number, number] | undefined);
      continue;
    }
    add(startA(c.b0), startA(c.b1), startB(c.a0), startB(c.a1));
  }
  const diff = { before: x.chars, after: y.chars, edits, to, spaced: y.gaps };
  redlineMemo.key = key;
  redlineMemo.diff = diff;
  return diff;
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

/* ======================================================================== pieces/redline/brush */

/** One pull of the pencil, sampled along its path. */
interface RedlineStroke {
  n: number;
  x: Float32Array;
  y: Float32Array;
  /** Half width in px and pressure 0..1 at each sample. */
  w: Float32Array;
  p: Float32Array;
  /** When the tip passes each sample, 0..1 of the stroke. */
  at: Float32Array;
  /** Natural length of the stroke and of the pause before it, in seconds. */
  dur: number;
  gap: number;
  /** Begin and end within its mark, 0..1. Filled in once the mark is complete. */
  from: number;
  to: number;
  /** Which handwritten glyph it belongs to; -1 for proof marks. */
  glyph: number;
}

interface RedlineHand {
  /** Stroke width in px. */
  width: number;
  /** 0..1 */
  pressure: number;
  /** 0 = furious, 1 = tidy. */
  neat: number;
  seed: number;
}

/** Centripetal Catmull–Rom through the points, as evenly spaced samples. */
function redlineCurve(pts: readonly number[], stride: number, step: number): { x: number[]; y: number[]; k: number[] } {
  const n = pts.length / stride;
  const P = (i: number): [number, number, number] => [pts[i * stride], pts[i * stride + 1], stride > 2 ? pts[i * stride + 2] : 1];
  const fx: number[] = [], fy: number[] = [], fk: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const b = P(i), c = P(i + 1);
    const a = i ? P(i - 1) : [2 * b[0] - c[0], 2 * b[1] - c[1], b[2]];
    const d = i < n - 2 ? P(i + 2) : [2 * c[0] - b[0], 2 * c[1] - b[1], c[2]];
    const gap = (u: number[], v: number[]) => Math.max(1e-3, Math.sqrt(Math.hypot(u[0] - v[0], u[1] - v[1])));
    const ab = gap(a, b), bc = gap(b, c), cd = gap(c, d);
    const m = (j: 0 | 1) => {
      const m1 = bc * ((b[j] - a[j]) / ab - (c[j] - a[j]) / (ab + bc) + (c[j] - b[j]) / bc);
      const m2 = bc * ((c[j] - b[j]) / bc - (d[j] - b[j]) / (bc + cd) + (d[j] - c[j]) / cd);
      return [m1, m2];
    };
    const [x1, x2] = m(0), [y1, y2] = m(1);
    const parts = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let q = i ? 1 : 0; q <= parts; q++) {
      const u = q / parts, u2 = u * u, u3 = u2 * u;
      const h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = 3 * u2 - 2 * u3, h3 = u3 - u2;
      fx.push(h0 * b[0] + h1 * x1 + h2 * c[0] + h3 * x2);
      fy.push(h0 * b[1] + h1 * y1 + h2 * c[1] + h3 * y2);
      fk.push(b[2] + (c[2] - b[2]) * u);
    }
  }
  const x = [fx[0]], y = [fy[0]], k = [fk[0]];
  let left = step;
  for (let i = 1; i < fx.length; i++) {
    let dx = fx[i] - fx[i - 1], dy = fy[i] - fy[i - 1];
    let len = Math.hypot(dx, dy);
    let px = fx[i - 1], py = fy[i - 1];
    while (len >= left) {
      const u = left / len;
      px += dx * u;
      py += dy * u;
      x.push(px);
      y.push(py);
      k.push(fk[i]);
      dx = fx[i] - px;
      dy = fy[i] - py;
      len -= left;
      left = step;
    }
    left -= len;
  }
  x.push(fx[fx.length - 1]);
  y.push(fy[fy.length - 1]);
  k.push(fk[fk.length - 1]);
  return { x, y, k };
}

/**
 * Draw the path the way a hand does: slow at both ends and in the bends, fast in between, lighter
 * where it is fast, with a tremor that belongs to time and not to distance.
 */
function redlineStroke(pts: readonly number[], hand: RedlineHand, o: {
  stride?: 2 | 3;
  /** Pause before it, seconds. */
  gap?: number;
  /** 0 = stops dead, 1 = leaves the paper while still moving. */
  flick?: number;
  /** Weight of this stroke, 1 = normal. */
  weight?: number;
  /** Pace, 1 = normal. */
  haste?: number;
  /** How much heavier it gets when pulled down than when pushed up: little for a mark, a lot for a letter. */
  swell?: number;
  glyph?: number;
  /** Size of what is being drawn, px: sets the pace, since hands take about as long for big shapes as for small. */
  scale: number;
}): RedlineStroke {
  const { stride = 2, gap = 0.05, flick = 0.3, weight = 1, haste = 1, swell = 0.3, glyph = -1, scale } = o;
  const step = Math.max(0.9, hand.width * 0.3);
  const c = redlineCurve(pts, stride, step);
  const n = c.x.length;
  const x = Float32Array.from(c.x), y = Float32Array.from(c.y);
  const at = new Float32Array(n), w = new Float32Array(n), p = new Float32Array(n);
  const length = step * (n - 1);
  const speed = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const s = i / Math.max(1, n - 1);
    const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3);
    const ux = x[i] - x[a], uy = y[i] - y[a], vx = x[b] - x[i], vy = y[b] - y[i];
    const bend = i > 2 && i < n - 3 ? Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) / (3 * step) : 0;
    const free = (0.02 + s) ** 0.6 * (0.02 + flick * 0.5 + 1 - s) ** 0.6; // minimum-jerk speed, seen along the path
    speed[i] = free / (1 + (bend * scale * 0.12) ** 0.7);
    if (i) { sum += 2 / (speed[i] + speed[i - 1]); at[i] = sum; }
  }
  let top = 0;
  for (let i = 0; i < n; i++) { at[i] = sum ? at[i] / sum : i ? 1 : 0; top = Math.max(top, speed[i]); }
  const dur = (0.055 + 0.13 * (length / scale) ** 0.62) / haste;
  const loose = 1 - hand.neat;
  const shake = hand.width * (0.05 + 0.16 * loose);
  for (let i = 0; i < n; i++) {
    const time = at[i] * dur * 11 + hand.seed * 7.31;
    x[i] += noise1(time, hand.seed) * shake;
    y[i] += noise1(time, hand.seed + 0.5) * shake;
    const s = i / Math.max(1, n - 1);
    const fast = speed[i] / top;
    const land = 0.5 + 0.5 * smooth(0, Math.min(0.5, (hand.width * 1.3) / Math.max(1, length)), s);
    // A sharpened pencil held at a slant: heavy when it is pulled down, a hairline when it is pushed up.
    const a = Math.max(0, i - 2), b = Math.min(n - 1, i + 2);
    const heavy = (y[b] - y[a]) / Math.max(1e-6, Math.hypot(x[b] - x[a], y[b] - y[a]));
    const lift = 1 - flick * 0.85 * smooth(1 - Math.min(0.55, (hand.width * 7) / Math.max(1, length)), 1, s);
    const breath = 1 + noise1(s * length * 0.035 / Math.max(1, hand.width * 0.2) + 9, hand.seed + 0.2) * 0.13;
    p[i] = clamp((0.5 + 0.5 * hand.pressure) * weight * land * lift * breath * (1.12 - 0.28 * fast) * (1 + 0.16 * swell * heavy));
    w[i] = hand.width * 0.5 * c.k[i] * (0.52 + 0.62 * p[i]) * (0.35 + 0.65 * lift) * (1.03 + 0.38 * swell * heavy);
  }
  return { n, x, y, w, p, at, dur, gap, from: 0, to: 1, glyph };
}

/** Index (with fraction) of the sample the tip has reached at progress u. */
function redlineReach(s: RedlineStroke, u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return s.n - 1;
  let lo = 0, hi = s.n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (s.at[mid] <= u) lo = mid; else hi = mid; }
  return lo + (u - s.at[lo]) / Math.max(1e-6, s.at[hi] - s.at[lo]);
}

const REDLINE_LEVELS = 9;
const REDLINE_TILE = 256;
let redlineToothMap: Float32Array | null = null;

/** Paper tooth: height of every point of the sheet, ranked 0..1, tiling. Peaks take wax first. */
function redlineTooth(): { data: Float32Array; size: number } {
  const N = REDLINE_TILE;
  if (!redlineToothMap) {
    const r = stream(20);
    const raw = new Float32Array(N * N);
    for (let i = 0; i < raw.length; i++) raw[i] = r();
    const blur = (src: Float32Array, k: number[]) => {
      const mid = new Float32Array(N * N), out = new Float32Array(N * N);
      const h = (k.length - 1) / 2;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let q = -h; q <= h; q++) s += src[y * N + ((x + q + N) % N)] * k[q + h]; mid[y * N + x] = s; }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let q = -h; q <= h; q++) s += mid[((y + q + N) % N) * N + x] * k[q + h]; out[y * N + x] = s; }
      return out;
    };
    const norm = (a: Float32Array) => { let m = 0, v = 0; for (const q of a) m += q / a.length; for (const q of a) v += (q - m) ** 2 / a.length; const d = Math.sqrt(v); return a.map((q) => (q - m) / d); };
    const fine = norm(blur(raw, [0.25, 0.5, 0.25]));
    const felt = norm(blur(raw, [0.06, 0.12, 0.2, 0.24, 0.2, 0.12, 0.06]));
    const sum = fine.map((v, i) => v * 0.7 + felt[i] * 0.75);
    // Rank instead of raw height, so "coverage 0.4" really covers 40% of the sheet.
    const order = Array.from(sum.keys()).sort((a, b) => sum[b] - sum[a]);
    redlineToothMap = new Float32Array(N * N);
    order.forEach((i, k) => { redlineToothMap![i] = k / order.length; });
  }
  return { data: redlineToothMap, size: N };
}

/** Where wax sticks at each amount of pressure (white), and where it piles up (black): the same for every colour. */
let redlineMoulds: { lit: HTMLCanvasElement; deep: HTMLCanvasElement }[] | null = null;
function redlineMould() {
  if (redlineMoulds) return redlineMoulds;
  const { data, size } = redlineTooth();
  const picture = (tone: number, alpha: (height: number) => number) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    const img = ctx.createImageData(size, size);
    const px = new Uint32Array(img.data.buffer);
    for (let i = 0; i < px.length; i++) px[i] = (Math.round(255 * alpha(data[i])) << 24) | tone;
    ctx.putImageData(img, 0, 0);
    return c;
  };
  redlineMoulds = Array.from({ length: REDLINE_LEVELS }, (_, l) => {
    const cover = 0.1 + (0.88 * l) / (REDLINE_LEVELS - 1);
    return {
      lit: picture(0xffffff, (h) => 0.94 * clamp((cover - h) / 0.2 + 0.5)), // 1 on the peaks, 0 in the valleys
      deep: picture(0, (h) => 0.12 * clamp((cover - h) * 1.4)), // a little darker and glossier
    };
  });
  return redlineMoulds;
}

/** A coloured pencil: one tooth texture per amount of pressure, fixed to the paper. */
class RedlineWax {
  readonly color: string;
  private tiles: HTMLCanvasElement[];
  private fills = new WeakMap<CanvasRenderingContext2D, CanvasPattern[]>();
  constructor(color: string) {
    this.color = color;
    this.tiles = redlineMould().map(({ lit, deep }) => {
      const c = document.createElement('canvas');
      c.width = c.height = lit.width;
      const ctx = c.getContext('2d', { willReadFrequently: true })!; // kept in main memory: used by CPU and GPU canvases
      ctx.drawImage(lit, 0, 0);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.globalCompositeOperation = 'source-atop';
      ctx.drawImage(deep, 0, 0);
      return c;
    });
  }
  /** Tooth size in px per texel; the pattern stays put on the paper whatever the stroke does. */
  patterns(ctx: CanvasRenderingContext2D, grain: number): CanvasPattern[] {
    let f = this.fills.get(ctx);
    if (!f) this.fills.set(ctx, (f = this.tiles.map((t) => ctx.createPattern(t, 'repeat')!)));
    for (const p of f) p.setTransform({ a: grain, b: 0, c: 0, d: grain, e: 0, f: 0 });
    return f;
  }
}

/** Lay down part of a stroke. `fade` takes wax off again, valleys first. */
function redlineInk(ctx: CanvasRenderingContext2D, s: RedlineStroke, wax: RedlineWax, grain: number, o: { from?: number; to?: number; fade?: number; rich?: boolean } = {}) {
  const { from = 0, to = s.n - 1, fade = 0, rich = true } = o;
  if (to - from < 0.01 || fade >= 1) return;
  const pat = wax.patterns(ctx, grain);
  // Runs of similar pressure share one shape and one texture. Runs end now and then so that a
  // stroke crossing itself builds up like wax does.
  const longest = 26;
  let i = Math.floor(from);
  const end = Math.ceil(to);
  const level = (k: number) => clamp(s.p[k]) * (REDLINE_LEVELS - 1) * (1 - fade);
  while (i < end) {
    const l = Math.round(level(i));
    let j = i + 1;
    while (j < end && j - i < longest && Math.abs(level(j) - l) < 1.1) j++;
    const a = Math.max(from, i), b = Math.min(to, j);
    const first = i === Math.floor(from), last = j >= end;
    const layer = (k: number, off: number, fill: string | CanvasPattern, alpha: number) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fill;
      ctx.beginPath();
      redlineRibbon(ctx, s, a, b, k, off, first, last);
      ctx.fill();
    };
    if (rich) layer(1.12, 0, pat[clamp(l - 3, 0, REDLINE_LEVELS - 1)], 1);
    layer(0.86, 0.06, pat[clamp(l, 0, REDLINE_LEVELS - 1)], 1);
    layer(0.66, 0.06, pat[clamp(l + 2, 0, REDLINE_LEVELS - 1)], 0.95); // the core is dense, the grain shows at the edge
    layer(0.74, 0, wax.color, 0.46 * clamp(s.p[i]) * (1 - fade));
    i = j;
  }
  ctx.globalAlpha = 1;
}

function redlineRibbon(ctx: CanvasRenderingContext2D, s: RedlineStroke, a: number, b: number, k: number, off: number, capA: boolean, capB: boolean) {
  const lo = Math.floor(a), hi = Math.ceil(b);
  const point = (i: number) => {
    const q = clamp(i, a, b);
    const m = Math.min(s.n - 2, Math.floor(q));
    const f = q - m;
    return [s.x[m] + (s.x[m + 1] - s.x[m]) * f, s.y[m] + (s.y[m + 1] - s.y[m]) * f, s.w[m] + (s.w[m + 1] - s.w[m]) * f];
  };
  const side: number[] = [];
  let ex = 0, ey = 0, er = 0, en = 0;
  for (let i = lo; i <= hi; i++) {
    const [x, y, w] = point(i);
    const p = Math.max(0, i - 1), q = Math.min(s.n - 1, i + 1);
    let nx = -(s.y[q] - s.y[p]), ny = s.x[q] - s.x[p];
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    const r = w * k;
    const cx = x + w * off, cy = y + w * off;
    if (i === lo) {
      if (capA) ctx.arc(cx, cy, r, Math.atan2(ny, nx), Math.atan2(-ny, -nx));
      else { ctx.moveTo(cx + nx * r, cy + ny * r); ctx.lineTo(cx - nx * r, cy - ny * r); }
    } else ctx.lineTo(cx - nx * r, cy - ny * r);
    side.push(cx + nx * r, cy + ny * r);
    ex = cx; ey = cy; er = r; en = Math.atan2(ny, nx);
  }
  if (capB) ctx.arc(ex, ey, er, en + Math.PI, en);
  for (let i = side.length - 2; i >= 0; i -= 2) ctx.lineTo(side[i], side[i + 1]);
  ctx.closePath();
}

/** Small personal irregularity, the same every time for the same seed. */
const redlineJit = (seed: number, k: number) => hash(seed, k, 3.7) * 2 - 1;

/* ======================================================================== pieces/redline/scene */

/**
 * The photograph: a pile of proofs on a dark desk, one lamp, one pencil, a lens with a real aperture.
 *
 * World units are those of the sheet: x to the right, y down the page, z up towards the lamp.
 * Everything but the pencil is flat, so the blur of lens and shutter is known beforehand at every point:
 * print is averaged over that blur before it is lit, and edges are drawn as wide as the blur makes them.
 */
type Vec3 = [number, number, number];
interface RedlineCamera { eye: Vec3; fwd: Vec3; right: Vec3; up: Vec3; /** Tangent of half the height of the picture. */ tan: number; aspect: number }

const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add3 = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit3 = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Where a point of the world falls in the picture, -1..1, y up; and how deep it lies. */
function redlineProject(c: RedlineCamera, p: Vec3): Vec3 {
  const v = add3(p, c.eye, -1);
  const z = Math.max(1e-3, dot3(v, c.fwd));
  return [dot3(v, c.right) / (z * c.tan * c.aspect), dot3(v, c.up) / (z * c.tan), z];
}

/** Stand at a reader's side of the desk and step back until the box fills the picture. */
function redlineCamera(box: [number, number, number, number], aspect: number, view: number, fill: number, sway = 0): RedlineCamera {
  const pitch = 0.04 + view * 0.98, side = 0.3 * view + sway * 0.03, roll = -0.12 * view;
  const back: Vec3 = [Math.sin(pitch) * Math.sin(side), Math.sin(pitch) * Math.cos(side), Math.cos(pitch)];
  const r0 = unit3(add3([1, 0, 0], back, -back[0]));
  const u0 = unit3(add3(add3([0, -1, 0], back, back[1]), r0, r0[1]));
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const right = add3([r0[0] * cr, r0[1] * cr, r0[2] * cr], u0, sr);
  const up = add3([u0[0] * cr, u0[1] * cr, u0[2] * cr], r0, -sr);
  const c: RedlineCamera = { eye: [0, 0, 0], fwd: [-back[0], -back[1], -back[2]], right, up, tan: 0.36 / Math.hypot(aspect, 1), aspect };
  let aim: Vec3 = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2, 0];
  let far = 3000;
  for (let i = 0; i < 24; i++) {
    c.eye = add3(aim, back, far);
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const x of [box[0], box[2]]) for (const y of [box[1], box[3]]) { const q = redlineProject(c, [x, y, 0]); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    // With room to spare the type stands to the left, and the pencil has the rest of the page.
    const slack = Math.max(0, 1 - (x1 - x0) / 2 / Math.max(1e-6, (y1 - y0) / 2));
    const mx = ((x0 + x1) / 2 + slack * 0.62 * fill) * far * c.tan * aspect, my = ((y0 + y1) / 2) * far * c.tan;
    aim = add3(add3(aim, right, mx), up, my);
    // Stay on the desk: slide along the line of sight back to z = 0.
    aim = add3(aim, back, -aim[2] / back[2]);
    far *= Math.max((x1 - x0) / 2, (y1 - y0) / 2) / fill;
  }
  c.eye = add3(aim, back, far);
  return c;
}

/** What both programs know: the camera, the lamp and where the pencil is. */
const redlineCommon = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform vec2 res;
uniform vec3 eye, fwd, right, up;
uniform float tanY;
uniform vec3 lamp, aim;
uniform float power;
uniform vec3 paper, red;
uniform vec3 tip, dir;
uniform float girth, reach;     // radius and length of the pencil; no girth, no pencil
${glslKit}
const vec3 WARM = vec3(1.0, 0.905, 0.79);
const vec3 FILL = vec3(0.052, 0.056, 0.062);
const float SHARP = 0.205;      // how steeply the pencil is sharpened

/* Light of the lamp at a point, before the surface has its say. */
vec3 shine(vec3 p, vec3 n, float wrap) {
  vec3 l = lamp - p, axis = lamp - aim;
  float d2 = dot(l, l), a2 = dot(axis, axis);
  l *= inversesqrt(d2);
  float cone = smoothstep(0.70, 0.985, dot(l, axis) * inversesqrt(a2));
  return WARM * (power * (0.10 + 0.90 * cone) * a2 / max(d2, 0.55 * a2) * max((dot(n, l) + wrap) / (1.0 + wrap), 0.0));
}
`;

/**
 * The pencil by itself, sharp and standing still, on a clear ground. It is the only solid thing in the
 * picture; the second program blurs it as the lens and the shutter would.
 */
const redlinePencilFrag = `${redlineCommon}
uniform sampler2D stamp;
uniform float finer;            // size of a pixel in the stamp's texels, where the tip is

/* What shiny things see: the lamp, the dark room, the lit paper below. */
vec3 room(vec3 p, vec3 r, float rough) {
  vec3 l = normalize(lamp - p);
  float c = dot(r, l);
  vec3 sky = vec3(0.018) + WARM * power * (smoothstep(1.0 - 0.035 - rough * 0.25, 1.0 - 0.012, c) * mix(3.2, 0.7, rough) + 0.05 * pow(max(c, 0.0), 6.0));
  return mix(sky, paper * WARM * power * 0.42, 1.0 - smoothstep(-0.25, 0.05, r.z));
}

/* A hexagonal prism cut by a cone: both are convex, so one entry and one exit are all there is to find.
   The scallops where lacquer meets wood come out by themselves. */
bool pencil(vec3 ro, vec3 rd, out vec3 color) {
  color = vec3(0.0);
  vec3 bx = normalize(cross(dir, vec3(0.0, 0.0, 1.0)) + vec3(1e-5, 0.0, 0.0)), by = cross(bx, dir);
  vec3 q = ro - tip;
  vec3 a = vec3(dot(q, bx), dot(q, by), dot(q, dir)), d = vec3(dot(rd, bx), dot(rd, by), dot(rd, dir));
  // Nothing within the barrel's own circle: skip the rest.
  float dd = max(dot(d.xy, d.xy), 1e-9), tm = -dot(a.xy, d.xy) / dd;
  if (length(a.xy + d.xy * tm) > girth * 1.16) return false;
  float t0 = 0.0, t1 = 1e9;
  int side = -1;
  for (int i = 0; i < 3; i++) {
    float w = float(i) * 1.0471976 + 0.5235988;
    vec2 n = vec2(cos(w), sin(w));
    float k = 1.0 / (dot(d.xy, n) + 1e-7), m = -dot(a.xy, n) * k, h = abs(k) * girth * 0.93;
    if (m - h > t0) { t0 = m - h; side = i; }
    t1 = min(t1, m + h);
  }
  float kz = 1.0 / (d.z + 1e-7), z0 = -a.z * kz, z1 = (reach - a.z) * kz;
  if (min(z0, z1) > t0) { t0 = min(z0, z1); side = z0 < z1 ? 3 : 5; }
  t1 = min(t1, max(z0, z1));
  float r0 = girth * 0.10;
  float A = dot(d.xy, d.xy) - SHARP * SHARP * d.z * d.z;
  float B = dot(a.xy, d.xy) - SHARP * (r0 + SHARP * a.z) * d.z;
  float C = dot(a.xy, a.xy) - (r0 + SHARP * a.z) * (r0 + SHARP * a.z);
  float disc = B * B - A * C;
  if (abs(A) < 1e-7) A = 1e-7;
  if (disc < 0.0) { if (A > 0.0) return false; }
  else {
    float s = sqrt(disc), u0 = (-B - s) / A, u1 = (-B + s) / A;
    float lo = min(u0, u1), hi = max(u0, u1);
    if (A > 0.0) { if (lo > t0) { t0 = lo; side = 4; } t1 = min(t1, hi); }
    else if (d.z > 0.0) { if (hi > t0) { t0 = hi; side = 4; } }
    else t1 = min(t1, lo);
  }
  if (t0 >= t1 || t0 <= 0.0) return false;
  vec3 p = a + d * t0, world = ro + rd * t0;
  vec2 out2 = p.xy / max(length(p.xy), 1e-4);
  vec3 n, base;
  float coat = 1.0, rough = 0.0;
  if (side == 4 || side == 3) {
    n = normalize(vec3(out2, -SHARP));
    float turn = atan(p.y, p.x);
    float lead = girth * (1.95 + 0.10 * sin(turn * 3.0 + 1.0) + 0.05 * sin(turn * 7.0));
    float wood = smoothstep(lead - girth * 0.04, lead + girth * 0.04, p.z);
    float grain = 0.5 + 0.5 * sin(turn * 9.0 + 2.6 * sin(p.z / girth * 0.7 + turn) + p.z / girth * 0.35);
    vec3 cedar = mix(vec3(0.50, 0.315, 0.175), vec3(0.62, 0.43, 0.265), grain);
    cedar *= 0.94 + 0.06 * sin(p.z / girth * 41.0); // the sharpener's chatter
    base = mix(red * 0.74, cedar, wood);
    coat = mix(0.22, 0.03, wood);
    rough = 1.0;
  } else if (side == 5) {
    n = vec3(0.0, 0.0, 1.0);
    base = length(p.xy) < girth * 0.42 ? red * 0.8 : vec3(0.52, 0.34, 0.2);
    coat = 0.0;
  } else {
    float w = float(side) * 1.0471976 + 0.5235988;
    vec2 f = vec2(cos(w), sin(w));
    f *= dot(p.xy, f) < 0.0 ? -1.0 : 1.0;
    float across = dot(p.xy, vec2(-f.y, f.x)) / (girth * 0.537);
    n = normalize(vec3(mix(f, out2, smoothstep(0.80, 1.0, abs(across)) * 0.95), 0.0));
    base = red * 0.60;
    if (side == 1) {
      vec2 st = vec2((p.z - girth * 9.0) / (girth * 13.0), 0.5 + 0.5 * across * (dot(p.xy, f) < 0.0 ? -1.0 : 1.0));
      if (st.x > 0.0 && st.x < 1.0) base = mix(base, vec3(0.86, 0.84, 0.80), textureLod(stamp, st, finer).a * 0.92);
    }
  }
  vec3 wn = normalize(bx * n.x + by * n.y + dir * n.z);
  vec3 r = reflect(rd, wn);
  // Lit paper below throws its light back up.
  float bounce = 0.5 - 0.5 * wn.z;
  vec3 light = shine(world, wn, 0.18) + FILL * 2.6 + paper * WARM * power * 0.40 * bounce * bounce;
  float fres = 0.045 + 0.60 * pow(1.0 - max(dot(-rd, wn), 0.0), 5.0);
  color = base * light + room(world, r, rough) * fres * coat;
  return true;
}

void main() {
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    // Four points of a turned square: enough for a clean edge.
    vec2 at = i == 0 ? vec2(-0.125, -0.375) : i == 1 ? vec2(0.375, -0.125) : i == 2 ? vec2(0.125, 0.375) : vec2(-0.375, 0.125);
    vec2 s = ((gl_FragCoord.xy + at) * 2.0 - res) / res.y;
    vec3 c;
    if (pencil(eye, normalize(fwd + right * (s.x * tanY) + up * (s.y * tanY)), c)) sum += vec4(min(c, vec3(3.0)), 1.0);
  }
  o = sum * 0.25;
}`;

/** The desk, the paper and what is on it; then the pencil in front, out of focus where it leaves the page. */
const redlineFrag = `${redlineCommon}
uniform sampler2D print, wax, under, grit, layer;
uniform float lens, focus, taps, pencilTaps;
uniform vec2 sheet;             // size of a proof
uniform float texel, gritScale; // texels per unit
uniform float waxed;            // is there any wax on the page?
uniform vec3 pull, rush, next, pile; // where a sheet lies: shift and turn; and how far the top one goes while the shutter is open
uniform float lift;             // how high the top sheet is above the pile
uniform float lampSize;
uniform vec3 desk;
uniform vec4 zone;              // the pencil's place in the picture: from, to
uniform vec4 haze;              // blur of the lens at both ends, signed, and half the pencil's width there
uniform vec4 smear;             // way of both ends while the shutter is open

float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

/* Page coordinates of a point of the desk, for a sheet that was moved and turned about its middle. */
vec2 page(vec2 p, vec3 pose) {
  vec2 q = p - pose.xy - sheet * 0.5;
  float c = cos(pose.z), s = sin(pose.z);
  return vec2(c * q.x + s * q.y, c * q.y - s * q.x) + sheet * 0.5;
}
float rim(vec2 q) { vec2 d = abs(q - sheet * 0.5) - sheet * 0.5; return length(max(d, vec2(0.0))) + min(max(d.x, d.y), 0.0); }

/* Share of a spot of size w that lies inside an edge at distance e. */
float inside(float e, float w) { return 1.0 - smoothstep(-w, w, e); }

/* How much of the lamp the pencil hides from a point on the paper. */
float shade(vec3 p) {
  if (girth <= 0.0) return 0.0;
  vec3 l = lamp - p, w = tip - p;
  float far = length(l);
  l /= far;
  float b = dot(dir, l), d = dot(dir, w), e = dot(l, w);
  float q = clamp((b * e - d) / max(1.0 - b * b, 1e-4), 0.0, reach);
  vec3 a = tip + dir * q;
  float s = max(dot(a - p, l), 0.0);
  float gap = length(a - p - l * s);
  float r = min(girth * 0.95, 0.06 * girth + q * SHARP);
  float soft = lampSize * s / far + 0.6;
  return (1.0 - smoothstep(r - soft, r + soft, gap)) * min(1.0, r / soft);
}

/*
 One sheet at one pixel. ex, ey: the pixel's own footprint on it; blot: radius of the lens blur; way: motion.
 Print and wax are averaged over all three before any light falls on them. That is what keeps edges clean.
*/
vec3 sheetAt(vec3 p, vec2 q, vec2 ex, vec2 ey, float blot, vec2 way, float foot, float top, float bend) {
  vec3 g = textureLod(grit, q * gritScale, max(log2(max(foot, blot) * gritScale * 256.0), 0.0)).xyz;
  vec2 slope = g.xy * 2.0 - 1.0;
  vec4 ink = vec4(0.0), mark = vec4(0.0);
  float fast = length(way);
  // Sharp pixels need few looks, blurred ones more.
  float n = min(fast > foot * 2.0 ? min(taps * 2.0, 20.0) : blot > foot * 0.9 ? taps : max(4.0, floor(taps * 0.5)), 24.0);
  float size = 0.62 * foot + blot, lod = max(log2(max(1.25 * size / sqrt(n), 1.7 * fast / n) * texel), 0.0);
  q += slope * 0.7 * (1.0 - smoothstep(0.35, 1.3, foot)); // ink creeps along the fibres
  // One look at a small copy tells whether there is anything here at all. Most of a page is white, and most of a letter black.
  float far = max(log2((size + fast * 0.5) * 2.6 * texel) + 1.0, 0.0);
  vec2 spot = q / sheet;
  if (top > 0.5) { ink = textureLod(print, spot, far); if (waxed > 0.5) mark = textureLod(wax, spot, far); }
  else ink = textureLod(under, spot, far);
  if ((ink.a > 0.002 && ink.a < 0.998) || mark.a > 0.002) {
    vec2 d = vec2(1.0, 0.0);
    bool marked = mark.a > 0.002;
    ink = mark = vec4(0.0);
    for (float i = 0.0; i < 24.0; i++) {
      if (i >= n) break;
      d = vec2(-0.7373688 * d.x - 0.6754903 * d.y, 0.6754903 * d.x - 0.7373688 * d.y); // the golden angle
      vec2 k = d * sqrt((i + 0.5) / n);
      vec2 at = (q + (ex * k.x + ey * k.y) * 0.62 + k * blot + way * ((i + 0.5) / n - 0.5)) / sheet;
      if (top > 0.5) { ink += textureLod(print, at, lod); if (marked) mark += textureLod(wax, at, lod); }
      else ink += textureLod(under, at, lod);
    }
    ink /= n;
    mark /= n;
  }
  vec3 base = paper * (0.985 + 0.03 * g.z);
  if (ink.a > 0.002) base = mix(base, toLinear(ink.rgb / ink.a), ink.a * (0.998 - 0.012 * smoothstep(0.75, 1.0, g.z)));
  if (mark.a > 0.002) base = mix(base, toLinear(mark.rgb / mark.a), pow(mark.a, 0.8) * (1.0 - 0.35 * ink.a));
  // A sheet is never quite flat: it bellies, and its corners rise.
  vec2 u = q / sheet;
  vec2 belly = vec2(cos(u.x * 5.1 + u.y * 2.3) + bend, cos(u.y * 4.3 - u.x * 1.7)) * 0.016;
  vec3 light = shine(p, normalize(vec3(slope * 0.22 + belly, 1.0)), 0.0) * (1.0 - 0.93 * shade(p)) + FILL;
  vec3 c = base * light;
  if (ink.a > 0.01) {
    // Wet black catches a trace of the lamp.
    vec3 h = normalize(normalize(lamp - p) + normalize(eye - p));
    c += WARM * power * pow(max(dot(h, normalize(vec3(slope * 0.25, 1.0))), 0.0), 40.0) * 0.008 * ink.a;
  }
  return c;
}
/* The cut edge: bright where it faces the lamp. */
float cut(vec2 q, float e, float foot) {
  vec2 off = q - sheet * 0.5, near = sheet * 0.5 - abs(off), lean = lamp.xy - aim.xy;
  float face = near.x < near.y ? sign(off.x) * lean.x : sign(off.y) * lean.y;
  return 1.0 + smoothstep(-1.8 - foot, -0.6, e) * (face > 0.0 ? 0.16 : -0.42);
}

/* The desk: dark linoleum, a broad dull sheen where the lamp stands. */
vec3 deskAt(vec3 p, vec2 lean, float foot) {
  float fine = max(log2(foot * gritScale * 256.0), 0.0);
  vec3 g = textureLod(grit, p.xy * gritScale, fine).xyz, broad = textureLod(grit, p.xy * gritScale * 0.31, max(fine - 1.5, 0.0)).xyz;
  vec3 n = normalize(vec3((g.xy + broad.xy - 1.0) * 0.08, 1.0));
  vec3 h = normalize(normalize(lamp - p) + normalize(eye - p));
  vec2 q = page(p.xy, pile);
  float corner = smoothstep(0.55, 1.0, abs(q.x / sheet.x * 2.0 - 1.0)) * smoothstep(0.55, 1.0, abs(q.y / sheet.y * 2.0 - 1.0));
  float rise = 9.0 + 30.0 * corner, wide = 4.0 + rise * 0.5, high = 9.0 + lift;
  float low = inside(min(rim(page(p.xy + lean * rise, pile)), rim(page(p.xy + lean * rise, next))), wide);
  float hidden = max(max(low, inside(rim(page(p.xy + lean * high, pull)), high)) * 0.9, 0.95 * shade(p));
  vec3 e = shine(p, n, 0.0) * (1.0 - hidden);
  float gleam = max(dot(n, h), 0.0);
  return desk * (0.9 + 0.25 * broad.z) * (e + FILL * (1.0 - 0.6 * low)) + e * (pow(gleam, 22.0) * 0.072 + pow(gleam, 4.0) * 0.009);
}

vec3 flatWorld(vec2 s, vec3 ray, vec2 at, vec2 ex, vec2 ey) {
  float deep = eye.z / -ray.z, foot = max(length(ex), length(ey)), blot = lens * abs(deep - focus) / focus;
  float w = 0.75 * foot + blot;
  // The top sheet is a little nearer to the lens while it is being taken away.
  vec3 p = vec3(eye.xy - ray.xy * ((eye.z - lift) / ray.z), lift);
  bool still = lift == 0.0;
  vec2 q = still ? p.xy : page(p.xy, pull);
  float d = rim(q);
  // Its edge stays an edge, however fast it goes: a blurred one would look like glass.
  float w1 = still ? w : w + 1.5;
  vec3 c = vec3(0.0);
  float over = inside(d, w1);
  if (over < 1.0) {
    vec3 g = vec3(at, 0.0);
    vec2 lean = (lamp.xy - at) / lamp.z, q2 = page(at, next);
    float d2 = rim(q2), d3 = rim(page(at, pile)), paperHere = inside(min(d2, d3), w);
    if (paperHere < 1.0) c = deskAt(g, lean, foot);
    if (paperHere > 0.0) {
      vec3 b = sheetAt(g, q2, ex, ey, blot, vec2(0.0), foot, 0.0, 0.0);
      // The sheet above throws its shadow on this one, wider and softer the higher it is: a tight dark line and a broad veil.
      float high = 5.0 + lift, soft = 3.0 + high * 0.6;
      float dark = inside(rim(page(at + lean * high, pull)), soft);
      if (!still) dark = max(dark, 0.75 * inside(d - 4.0, 16.0));
      b *= mix(vec3(1.0), vec3(0.16, 0.165, 0.18), dark * 0.92) * cut(d2 < d3 ? q2 : page(at, pile), min(d2, d3), foot);
      c = mix(c, b, paperHere);
    }
  }
  if (over > 0.0) {
    vec2 way = still ? vec2(0.0) : page(p.xy, pull + rush * 0.5) - page(p.xy, pull - rush * 0.5);
    float tail = still ? 0.0 : 1.0 - smoothstep(0.0, 260.0, sheet.x - q.x); // the end that drags curls up a little
    vec3 t = sheetAt(p, q, ex, ey, blot, way, foot, 1.0, -9.0 * tail);
    if (d > -9.0) t *= cut(q, d, foot);
    c = mix(c, t, over);
  }
  return c;
}

void main() {
  vec2 s = (gl_FragCoord.xy * 2.0 - res) / res.y;
  vec3 ray = fwd + right * (s.x * tanY) + up * (s.y * tanY);
  vec2 at = eye.xy - ray.xy * (eye.z / ray.z);
  vec2 ex = dFdx(at), ey = dFdy(at);
  vec4 front = vec4(0.0);
  if (girth > 0.0) {
    vec2 along = zone.zw - zone.xy;
    float u = clamp(dot(s - zone.xy, along) / max(dot(along, along), 1e-6), 0.0, 1.0);
    float blur = abs(mix(haze.x, haze.y, u));
    vec2 way = mix(smear.xy, smear.zw, u);
    if (length(s - zone.xy - along * u) < blur + mix(haze.z, haze.w, u) + length(way) + 6.0 / res.y) {
      float half1 = res.y * 0.5, size = blur * half1 + 0.5 * length(way) * half1;
      if (size < 0.6) front = textureLod(layer, uv, 0.0);
      else {
        // Each look covers its share of the lens through the smaller copies of the layer, so none stands out.
        float n = min(pencilTaps, 32.0), lod = max(log2(2.3 * size / sqrt(n)), 0.0);
        float turn = 0.9 * ign(gl_FragCoord.xy); // one step of the spiral is enough to break it up
        vec2 d = vec2(cos(turn), sin(turn));
        for (float i = 0.0; i < 32.0; i++) {
          if (i >= n) break;
          d = vec2(-0.7373688 * d.x - 0.6754903 * d.y, 0.6754903 * d.x - 0.7373688 * d.y);
          vec2 k = d * (sqrt((i + 0.5) / n) * blur) + way * (fract(i * 0.6180340 + 0.5) - 0.5);
          front += textureLod(layer, uv + k * half1 / res, lod);
        }
        front /= n;
      }
    }
  }
  vec3 c = front.rgb;
  if (front.a < 0.996) c += flatWorld(s, ray, at, ex, ey) * (1.0 - front.a);
  c = c * (1.0 + c * 0.05) / (1.0 + c * 0.17); // a soft shoulder, so the brightest paper keeps its tooth
  o = vec4(toSrgb(c) + dither(gl_FragCoord.xy), 1.0);
}`;

/** A canvas on the graphics card that is sent again when it was drawn on. */
class RedlinePlate implements Tex {
  readonly tex: WebGLTexture;
  width = 0;
  height = 0;
  private gl: WebGL2RenderingContext;
  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.tex = gl.createTexture()!;
  }
  /** Send the whole canvas, or only a box of it: x, y, width, height. */
  send(c: HTMLCanvasElement, box?: readonly number[]) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const same = c.width === this.width && c.height === this.height;
    if (same && box) {
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, box[0]);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, box[1]);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, box[0], box[1], box[2], box[3], gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    } else if (same) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c);
    else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
      this.width = c.width;
      this.height = c.height;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
}

interface RedlineShot {
  camera: RedlineCamera;
  /** Point the lens is focused on. */
  sharp: Vec3;
  lens: number;
  /** Where the top sheet is, how far it goes while the shutter is open, and its height above the pile. */
  pull: Vec3;
  rush: Vec3;
  lift: number;
  next: Vec3;
  /** Is there any wax on the page? */
  waxed: boolean;
  lamp: Vec3;
  aim: Vec3;
  paper: string;
  desk: string;
  red: string;
  /** Point and direction of the pencil when the shutter opens and when it closes. */
  tip: [Vec3, Vec3];
  dir: [Vec3, Vec3];
  girth: number;
  /** Length of the pencil: long enough to leave the picture, where the hand would be. */
  reach: number;
  still: boolean;
  quality: number;
}

const REDLINE_PILE: Vec3 = [9, 13, 0.012]; // how the next proof lies under the first
const REDLINE_GRAIN = 0.8; // units per texel of the paper's tooth, the same for wax and scene

class RedlineScene {
  readonly print: RedlinePlate;
  readonly wax: RedlinePlate;
  readonly under: RedlinePlate;
  private stamp: RedlinePlate;
  private g: GL;
  private pencil;
  private picture;
  private grit: Tex;
  private layer: Target;
  constructor(canvas: HTMLCanvasElement) {
    const g = (this.g = new GL(canvas));
    this.pencil = g.program(quadVert, redlinePencilFrag);
    this.picture = g.program(quadVert, redlineFrag);
    this.print = new RedlinePlate(g.gl);
    this.wax = new RedlinePlate(g.gl);
    this.under = new RedlinePlate(g.gl);
    this.stamp = new RedlinePlate(g.gl);
    this.layer = g.target(4, 4, { float: true });
    this.grit = g.texture({ data: redlineGrit(), width: 256, height: 256, channels: 4 }, { repeat: true, mipmap: true });
    // Foil on the barrel.
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.font = '600 40px "Helvetica Neue", Arial, sans-serif';
    ctx.textBaseline = 'middle';
    let x = 8;
    for (const ch of 'OVERSHOOT  744  CARMINE') { ctx.fillText(ch, x, 34); x += ctx.measureText(ch).width + 9; }
    this.stamp.send(c);
  }
  draw(s: RedlineShot, sheet: [number, number]) {
    const { g } = this;
    const { gl } = g;
    const { camera: c, reach, girth } = s;
    const { width: W, height: H } = g.canvas;
    const rgb = (css: string) => linear(css).slice(0, 3);
    const mid = (a: Vec3, b: Vec3): Vec3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const focus = redlineProject(c, s.sharp)[2];
    const tip = mid(...s.tip), dir = unit3(mid(...s.dir));
    const common = {
      res: [W, H], eye: c.eye, fwd: c.fwd, right: c.right, up: c.up, tanY: c.tan,
      lamp: s.lamp, aim: s.aim, power: 1.22, paper: rgb(s.paper), red: rgb(s.red), tip, dir, girth, reach,
    };
    g.blend('off');
    // Both ends of the pencil in the picture: where, how wide, how blurred, how far they move. All of it is linear in between.
    const ends = [0, reach].map((far) => {
      const at = [0, 1].map((i) => redlineProject(c, add3(s.tip[i], s.dir[i], far)));
      const [x, y, z] = redlineProject(c, add3(tip, dir, far));
      return { x: x * c.aspect, y, half: (girth * 1.15) / (z * c.tan), haze: (s.lens / c.tan) * (1 / focus - 1 / z), dx: (at[1][0] - at[0][0]) * c.aspect, dy: at[1][1] - at[0][1] };
    });
    if (girth) {
      g.resize(this.layer, W, H);
      g.begin(this.layer);
      const edge = (k: 'x' | 'y', by: 1 | -1, size: number, off: number) => {
        const v = by * Math.max(...ends.map((e) => by * e[k] + e.half));
        return clamp(Math.round((v * H + off) / 2) + by * 2, 0, size);
      };
      const x0 = edge('x', -1, W, W), x1 = edge('x', 1, W, W), y0 = edge('y', -1, H, H), y1 = edge('y', 1, H, H);
      if (x1 > x0 && y1 > y0) {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(x0, y0, x1 - x0, y1 - y0);
        const near = redlineProject(c, add3(tip, dir, girth * 15))[2];
        this.pencil.use({ ...common, stamp: this.stamp, finer: Math.max(0, Math.log2(((2 * near * c.tan) / H / (girth * 13)) * 1024)) });
        g.draw();
        gl.disable(gl.SCISSOR_TEST);
      }
      gl.bindTexture(gl.TEXTURE_2D, this.layer.tex);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    g.begin(null);
    const [a, b] = ends;
    this.picture.use({
      ...common, print: this.print, wax: this.wax, under: this.under, grit: this.grit, layer: this.layer,
      lens: s.lens, focus, taps: s.still ? 16 : s.quality > 0.8 ? 9 : s.quality > 0.5 ? 7 : 5, pencilTaps: s.still ? 32 : s.quality > 0.8 ? 16 : s.quality > 0.5 ? 12 : 9,
      sheet, texel: this.print.width / sheet[0], gritScale: 1 / (256 * REDLINE_GRAIN), waxed: s.waxed ? 1 : 0,
      pull: s.pull, rush: s.rush, lift: s.lift, next: s.next, pile: REDLINE_PILE,
      lampSize: 85, desk: rgb(s.desk),
      zone: [a.x, a.y, b.x, b.y], haze: [a.haze, b.haze, a.half, b.half], smear: [a.dx, a.dy, b.dx, b.dy],
    });
    g.draw();
  }
  dispose() {
    for (const p of [this.print, this.wax, this.under, this.stamp]) this.g.gl.deleteTexture(p.tex);
    this.g.dispose();
  }
}

/** Slope and height of the paper's tooth. It is the same tooth the wax was laid on. */
function redlineGrit(): Uint8Array {
  const { data, size: n } = redlineTooth();
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const h = (dx: number, dy: number) => data[((y + dy + n) % n) * n + ((x + dx + n) % n)];
      out[i * 4] = 255 * clamp(0.5 + (h(1, 0) - h(-1, 0)) * 0.5);
      out[i * 4 + 1] = 255 * clamp(0.5 + (h(0, 1) - h(0, -1)) * 0.5);
      out[i * 4 + 2] = 255 * (1 - data[i]); // ranked: 0 = deepest pit
      out[i * 4 + 3] = 255;
    }
  }
  return out;
}

/* ====================================================================== pieces/redline/letters */

/**
 * An editor's own hand for Latin letters and figures: each one as the pencil makes it, fast and in as few
 * strokes as it takes. Advance first, then the strokes; points are x,y in hundredths of an em, y up from the
 * baseline. Two points close together make a corner. The slant is added when they are written.
 */
const redlineScript: Record<string, string> = {
  a: '43|36,40 24,46 9,34 6,14 14,0 27,10 37,40 37.5,39 35,14 40,0 52,10',
  b: '42|11,80 8,40 7,2 7.5,6 14,34 28,44 38,30 34,8 22,-2 9,8',
  c: '38|35,37 25,46 10,36 6,16 14,0 28,1 42,14',
  d: '45|36,38 22,45 8,32 7,9 19,-1 32,14 42,82 41.5,78 37,30 37,4 44,-1 54,10',
  e: '38|8,20 26,25 35,37 26,46 11,36 6,16 14,0 28,0 43,14',
  f: '28|42,70 34,81 25,68 20,30 13,-26|0,40 20,43 44,47',
  g: '42|36,38 22,45 8,32 8,11 19,2 32,16 39,43 38.5,41 35,-2 24,-26 8,-24 2,-12',
  h: '44|11,80 8,40 5,0 5.5,2 14,32 26,45 35,36 33,10 39,-1 50,10',
  i: '22|10,44 7,14 12,-1 25,10|15,63 16,60 17,56',
  j: '22|17,44 14,0 4,-26 -10,-18|21,63 22,60 23,56',
  k: '42|11,80 8,40 5,0|39,46 20,29 9,22 9.5,21.5 24,10 46,-3',
  l: '22|13,80 8,36 9,5 17,-1 28,10',
  m: '64|5,43 6,22 3,0 3.5,2 12,34 21,45 27,34 25,0 25.5,2 34,34 45,45 51,34 49,8 55,-1 66,10',
  n: '44|5,43 6,22 3,0 3.5,2 12,32 24,45 34,36 32,10 38,-1 50,10',
  o: '41|33,41 21,46 8,32 7,11 18,-1 33,9 37,30 28,44 19,41 26,33 46,38',
  p: '42|7,45 6,10 1,-30 2,-26 8,20 18,42 31,44 37,27 29,5 16,0 7,8',
  q: '42|36,38 22,45 8,32 8,9 19,0 31,14 39,45 38.5,42 35,0 33,-30 47,-14',
  r: '33|5,43 6,22 3,0 3.5,2 10,28 21,44 37,41',
  s: '34|33,40 22,47 11,39 15,27 28,17 26,3 13,-2 0,7',
  t: '32|21,76 14,38 13,9 21,-1 36,10|-5,45 16,48 52,56',
  u: '44|7,44 5,14 13,0 26,10 36,45 35.5,42 33,10 39,-1 50,10',
  v: '38|3,44 11,16 17,0 17.5,0.5 28,26 42,50',
  w: '58|3,44 7,14 13,0 13.5,0.5 24,22 28,38 28.5,37 31,12 37,0 37.5,0.5 50,26 60,50',
  x: '40|3,44 18,22 42,-2|40,47 20,22 -2,-3',
  y: '42|5,44 7,18 19,9 31,22 39,46 38.5,43 33,2 20,-27 0,-20',
  z: '42|5,42 21,45 38,42 37.5,41 20,20 3,1 3.5,0.5 20,2 48,0',
  A: '58|0,-2 20,40 35,78 35.5,77 42,38 54,-3|6,26 28,29 62,34',
  B: '52|12,75 9,36 7,0|2,68 26,79 43,65 32,44 14,40 14.5,39.5 42,36 49,17 32,-1 3,2',
  C: '54|52,63 39,77 18,63 6,32 14,4 33,-2 56,14',
  D: '58|13,75 9,36 7,0|0,69 28,77 54,57 54,25 33,1 2,1',
  E: '50|48,74 20,73 19.5,72 13,36 9,1 9.5,0.5 30,0 56,5|11,38 28,39 48,43',
  F: '48|14,73 11,36 7,-3|5,71 30,73 60,79|12,39 26,40 48,44',
  G: '58|52,63 38,77 18,63 6,32 14,4 34,-1 50,13 53,34 52.5,33 44,33 32,31',
  H: '60|13,76 9,36 5,-2|56,80 50,38 48,-3|3,35 30,38 62,43',
  I: '24|17,77 13,36 9,-2',
  J: '42|39,77 36,30 27,2 12,-2 0,14',
  K: '54|13,76 9,36 5,-2|54,78 28,47 10,34 10.5,33.5 30,18 62,-5',
  L: '46|13,78 9,36 7,1 7.5,0.5 26,0 54,5',
  M: '70|1,-3 8,36 15,76 15.5,75 24,38 32,17 32.5,18 46,46 61,78 60.5,76 61,36 66,-3',
  N: '60|1,-4 8,34 14,75 14.5,74 28,38 47,0 47.5,1 55,40 70,86',
  O: '60|35,76 16,66 5,34 14,4 32,-2 52,18 56,50 43,75 25,73',
  P: '48|13,76 9,36 5,-3|0,67 26,79 47,66 41,44 24,34 9,36',
  Q: '60|35,76 16,66 5,34 14,4 32,-2 52,18 56,50 43,75 25,73|32,17 48,0 68,-12',
  R: '52|13,76 9,36 5,-2|0,67 26,79 45,66 39,46 12,37 12.5,36.5 34,16 60,-6',
  S: '46|46,65 32,77 14,67 16,49 36,35 43,16 29,-2 10,0 -2,14',
  T: '54|29,75 25,36 21,-3|-3,70 28,74 68,81',
  U: '58|8,75 6,26 18,0 36,6 48,36 55,78',
  V: '54|3,75 16,34 26,-2 26.5,-1 42,40 62,84',
  W: '78|3,75 12,30 20,-2 20.5,-1 32,28 38,52 38.5,51 44,22 52,-2 52.5,-1 66,40 82,84',
  X: '54|5,75 28,36 58,-3|56,79 28,36 -3,-3',
  Y: '52|3,75 14,52 28,37|56,80 36,46 16,-4',
  Z: '56|3,71 28,74 53,73 52.5,72 28,36 2,1 2.5,0.5 28,0 62,4',
  0: '48|31,73 14,61 6,32 14,4 28,-1 42,20 44,50 32,72 19,69',
  1: '30|5,55 23,76 22.5,74 18,36 13,-3',
  2: '48|6,57 20,75 38,65 32,38 3,1 3.5,0.5 22,2 52,0',
  3: '46|7,67 26,76 38,61 17,41 17.5,40.5 42,30 36,6 18,-2 -2,8',
  4: '50|31,76 18,46 3,25 3.5,24.5 26,26 52,31|39,52 34,20 31,-8',
  5: '48|48,77 16,73 15.5,72 10,42 10.5,42.5 32,46 42,26 30,2 12,-2 -2,8',
  6: '44|39,75 18,52 6,22 16,0 34,4 38,24 24,37 9,22',
  7: '46|3,70 24,73 46,74 45.5,73 26,36 13,-5',
  8: '46|36,63 22,76 10,61 24,42 38,22 24,-1 6,14 18,36 37,56 32,69',
  9: '44|38,61 24,75 8,59 18,40 34,50 39,66 38.5,64 34,30 25,-5',
};

/** Strokes as x, y, thickness in em, y down; undefined for anything this hand does not know. */
function redlineLetter(ch: string): { strokes: number[][]; w: number } | undefined {
  const s = Object.hasOwn(redlineScript, ch) ? redlineScript[ch] : '';
  if (!s) return undefined;
  const [w, ...strokes] = s.split('|');
  return { w: +w / 100, strokes: strokes.map((q) => q.split(' ').flatMap((p) => { const [x, y] = p.split(','); return [+x / 100, -y / 100, 1]; })) };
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

/* ========================================================================= pieces/redline/hand */

/**
 * Handwriting without stroke data. A glyph of a pen-like font is thinned to its centre line, the
 * line is cut and joined into strokes the way a hand would make them, and the strokes are put in
 * writing order. What comes out is a set of paths for the pencil to follow, not a picture of a font.
 */
interface RedlineGlyph {
  /** Each stroke as x, y, thickness, … in em, baseline at 0. Thickness is relative to the glyph's mean. */
  strokes: number[][];
  /** Advance width in em. */
  w: number;
  /** Written by the built-in hand, which leans and joins its letters. */
  own?: boolean;
}

const REDLINE_EM = 84; // raster size used for thinning
const redlineGlyphs = new Map<string, RedlineGlyph>();

type RedlineNode = { x: number; y: number; end: boolean; dot?: boolean }; // dot: nothing else is attached
type RedlineEdge = { a: number; b: number; pts: number[]; dead?: boolean }; // pts: x, y pairs

/** Guo–Hall thinning, in place: what is left is one pixel wide and still connected. */
function redlineThin(m: Uint8Array, w: number, h: number) {
  const kill: number[] = [];
  let pass = 0;
  let idle = 0;
  while (idle < 2 && pass < 200) {
    kill.length = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (!m[i]) continue;
        const p2 = m[i - w], p3 = m[i - w + 1], p4 = m[i + 1], p5 = m[i + w + 1], p6 = m[i + w], p7 = m[i + w - 1], p8 = m[i - 1], p9 = m[i - w - 1];
        const c = ((p2 ^ 1) & (p3 | p4)) + ((p4 ^ 1) & (p5 | p6)) + ((p6 ^ 1) & (p7 | p8)) + ((p8 ^ 1) & (p9 | p2));
        if (c !== 1) continue;
        const n = Math.min((p9 | p2) + (p3 | p4) + (p5 | p6) + (p7 | p8), (p2 | p3) + (p4 | p5) + (p6 | p7) + (p8 | p9));
        if (n < 2 || n > 3) continue;
        const e = pass % 2 ? (p6 | p7 | (p9 ^ 1)) & p8 : (p2 | p3 | (p5 ^ 1)) & p4; // alternate sides
        if (!e) kill.push(i);
      }
    }
    for (const i of kill) m[i] = 0;
    idle = kill.length ? 0 : idle + 1;
    pass++;
  }
}

function redlineGraph(m: Uint8Array, w: number, thick: (x: number, y: number) => number) {
  const around = [-w, 1, w, -1, -w + 1, w + 1, w - 1, -w - 1];
  const lit: number[] = [];
  for (let i = 0; i < m.length; i++) if (m[i]) lit.push(i);
  const degree = (i: number) => around.reduce((n, d) => n + m[i + d], 0);
  const nodes: RedlineNode[] = [];
  const at = new Map<number, number>(); // pixel → node
  for (const i of lit) {
    if (at.has(i)) continue;
    const d = degree(i);
    if (d === 2) continue;
    const id = nodes.length;
    if (d <= 1) { nodes.push({ x: i % w, y: (i / w) | 0, end: true, dot: d === 0 }); at.set(i, id); continue; }
    // A crossing is often several touching pixels: treat the cluster as one node.
    const group = [i];
    at.set(i, id);
    for (let k = 0; k < group.length; k++) for (const o of around) { const q = group[k] + o; if (m[q] && !at.has(q) && degree(q) > 2) { at.set(q, id); group.push(q); } }
    nodes.push({ x: group.reduce((s, q) => s + (q % w), 0) / group.length, y: group.reduce((s, q) => s + ((q / w) | 0), 0) / group.length, end: false });
  }
  const seen = new Uint8Array(m.length);
  const edges: RedlineEdge[] = [];
  const walk = (from: number, first: number, home: number): RedlineEdge => {
    const pts: number[] = [];
    let prev = from;
    let i = first;
    for (;;) {
      const n = at.get(i);
      if (n !== undefined) return { a: home, b: n, pts };
      seen[i] = 1;
      pts.push(i % w, (i / w) | 0);
      let next = -1;
      for (const o of around) {
        const q = i + o;
        if (!m[q] || q === prev || seen[q]) continue;
        const hit = at.get(q);
        if (hit !== undefined && hit === home && pts.length <= 2) continue;
        next = q;
        if (hit !== undefined) break;
        if (Math.abs(o) === 1 || Math.abs(o) === w) break;
      }
      if (next < 0) return { a: home, b: -1, pts };
      prev = i;
      i = next;
    }
  };
  for (const [i, id] of at) {
    for (const o of around) {
      const q = i + o;
      if (!m[q] || seen[q] || at.get(q) === id) continue;
      if (at.has(q)) { if (at.get(q)! > id) edges.push({ a: id, b: at.get(q)!, pts: [] }); continue; }
      edges.push(walk(i, q, id));
    }
  }
  for (const i of lit) if (!seen[i] && !at.has(i)) edges.push({ ...walk(-1, i, -1), a: -1 }); // plain rings

  // Two T-junctions a stroke's width apart are really one crossing.
  for (const e of edges) {
    if (e.a < 0 || e.b < 0 || e.a === e.b) continue;
    const p = nodes[e.a], q = nodes[e.b];
    if (p.end || q.end || e.pts.length / 2 > thick(p.x, p.y) * 0.9) continue;
    e.dead = true;
    p.x = (p.x + q.x) / 2;
    p.y = (p.y + q.y) / 2;
    const [keep, drop] = [e.a, e.b];
    for (const f of edges) { if (f.a === drop) f.a = keep; if (f.b === drop) f.b = keep; }
  }
  // Two or three pixels on their own are a dot as well.
  for (const e of edges) if (!e.dead && e.a >= 0 && e.b >= 0 && nodes[e.a].end && nodes[e.b].end && e.pts.length <= 6) { e.dead = true; nodes[e.a].dot = true; }
  // Whiskers that thinning leaves on thick corners.
  const count = (n: number) => edges.reduce((s, e) => s + (e.dead ? 0 : +(e.a === n) + +(e.b === n)), 0);
  for (const e of edges) {
    if (e.dead || e.a < 0 || e.b < 0) continue;
    const tip = nodes[e.a].end ? e.a : nodes[e.b].end ? e.b : -1;
    const root = tip === e.a ? e.b : e.a;
    if (tip < 0 || nodes[root].end) continue;
    if (e.pts.length / 2 < thick(nodes[root].x, nodes[root].y) * 0.75 && count(root) > 2) e.dead = true;
  }
  return { nodes, edges: edges.filter((e) => !e.dead && (e.pts.length > 2 || e.a !== e.b)) };
}

/** Join edges that run straight through a crossing. */
function redlineChains(nodes: RedlineNode[], edges: RedlineEdge[]): { pts: number[]; ring: boolean }[] {
  type End = { e: number; side: 0 | 1 };
  const full = edges.map((e) => {
    const pts = e.pts.slice();
    if (e.a >= 0) pts.unshift(nodes[e.a].x, nodes[e.a].y);
    if (e.b >= 0) pts.push(nodes[e.b].x, nodes[e.b].y);
    return pts;
  });
  const dir = ({ e, side }: End): [number, number] => {
    const p = full[e];
    const n = p.length / 2;
    const k = Math.min(n - 1, 9);
    const i = side ? n - 1 : 0;
    const j = side ? n - 1 - k : k;
    const dx = p[j * 2] - p[i * 2], dy = p[j * 2 + 1] - p[i * 2 + 1];
    const l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
  };
  const link = new Map<string, End>();
  const key = (q: End) => `${q.e}:${q.side}`;
  nodes.forEach((_, n) => {
    const ends: End[] = [];
    edges.forEach((e, k) => { if (e.a === n) ends.push({ e: k, side: 0 }); if (e.b === n) ends.push({ e: k, side: 1 }); });
    const pairs: [number, End, End][] = [];
    for (let i = 0; i < ends.length; i++) {
      for (let j = i + 1; j < ends.length; j++) {
        const p = dir(ends[i]), q = dir(ends[j]);
        pairs.push([p[0] * q[0] + p[1] * q[1], ends[i], ends[j]]);
      }
    }
    pairs.sort((p, q) => p[0] - q[0]);
    for (const [dot, p, q] of pairs) {
      if (dot > (ends.length === 2 ? 0.6 : -0.72) || link.has(key(p)) || link.has(key(q))) continue;
      link.set(key(p), q);
      link.set(key(q), p);
    }
  });
  const used = new Uint8Array(edges.length);
  const out: { pts: number[]; ring: boolean }[] = [];
  const follow = (start: End) => {
    const pts: number[] = [];
    let cur = start;
    let ring = false;
    for (;;) {
      if (used[cur.e]) { ring = true; break; }
      used[cur.e] = 1;
      const p = full[cur.e];
      const n = p.length / 2;
      for (let k = pts.length ? 1 : 0; k < n; k++) { const i = cur.side ? n - 1 - k : k; pts.push(p[i * 2], p[i * 2 + 1]); }
      const next = link.get(`${cur.e}:${1 - cur.side}`);
      if (!next) break;
      cur = next;
    }
    out.push({ pts, ring });
  };
  edges.forEach((_, e) => { for (const side of [0, 1] as const) if (!used[e] && !link.has(`${e}:${side}`)) follow({ e, side }); });
  edges.forEach((e, k) => {
    if (used[k]) return;
    follow({ e: k, side: 0 });
    if (e.a < 0) out[out.length - 1].ring = true;
  });
  return out;
}

const redlineReverse = (p: number[]) => { const q: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); return q; };

function redlineSmooth(p: number[], ring: boolean, sigma: number): number[] {
  const n = p.length / 2;
  const r = Math.ceil(sigma * 2.5);
  const out = new Array<number>(p.length);
  for (let i = 0; i < n; i++) {
    // Shrink the window near the ends so strokes keep their length.
    const reach = ring ? r : Math.min(r, i, n - 1 - i);
    let x = 0, y = 0, s = 0;
    for (let k = -reach; k <= reach; k++) {
      const j = ring ? (i + k + n * 4) % n : i + k;
      const w = Math.exp((-k * k) / (2 * sigma * sigma));
      x += p[j * 2] * w;
      y += p[j * 2 + 1] * w;
      s += w;
    }
    out[i * 2] = x / s;
    out[i * 2 + 1] = y / s;
  }
  return out;
}

/** Cut where a Chinese stroke would end, and turn every piece the way it is written: right and down. */
function redlineCut(c: { pts: number[]; ring: boolean }): number[][] {
  let p = redlineSmooth(c.pts, c.ring, 1.6);
  let n = p.length / 2;
  const span = 6;
  if (n < span * 2 + 2) {
    const dx = p[n * 2 - 2] - p[0], dy = p[n * 2 - 1] - p[1];
    return [dx * 0.6 + dy < 0 ? redlineReverse(p) : p];
  }
  if (c.ring) {
    // Open the ring at its top left corner.
    let best = 0;
    for (let i = 1; i < n; i++) if (p[i * 2] + p[i * 2 + 1] < p[best * 2] + p[best * 2 + 1]) best = i;
    p = [...p.slice(best * 2), ...p.slice(0, best * 2 + 2)];
    n = p.length / 2;
  }
  const turn = (i: number) => {
    const a = Math.max(0, i - span), b = Math.min(n - 1, i + span);
    const ux = p[i * 2] - p[a * 2], uy = p[i * 2 + 1] - p[a * 2 + 1], vx = p[b * 2] - p[i * 2], vy = p[b * 2 + 1] - p[i * 2 + 1];
    return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
  };
  const cuts = [0];
  for (let i = span; i < n - span; i++) {
    const t = turn(i);
    if (t < 1) continue;
    let peak = i;
    for (let k = i; k < Math.min(n - span, i + span * 2); k++) if (turn(k) > turn(peak)) peak = k;
    cuts.push(peak);
    i = peak + span;
  }
  cuts.push(n - 1);
  const parts = cuts.slice(1).map((b, k) => p.slice(cuts[k] * 2, b * 2 + 2)).filter((q) => q.length > 4);
  const kind = (q: number[]) => {
    const dx = q[q.length - 2] - q[0], dy = q[q.length - 1] - q[1];
    return { flip: dx * 0.6 + dy < 0, flat: Math.abs(dx) > Math.abs(dy) * 1.6, size: Math.hypot(dx, dy), dx, dy };
  };
  const out: number[][] = [];
  const forward = (list: number[][]) => {
    let cur: number[] | null = null;
    let was = kind(p);
    for (const q of list) {
      const k = kind(q);
      const hook = cur && k.size < 0.2 * REDLINE_EM && k.size < was.size; // 鉤: a short last flick may go anywhere
      if (cur && !k.flip && was.flat !== k.flat) cur.push(...q.slice(2));
      else if (cur && hook && !was.flip) cur.push(...q.slice(2));
      else { cur = k.flip ? null : q.slice(); out.push(k.flip ? redlineReverse(q) : cur!); }
      was = k;
    }
  };
  // Walk the chain in whichever direction agrees with more of its length.
  const against = parts.reduce((s, q) => s + (kind(q).flip ? 1 : -1) * kind(q).size, 0) > 0;
  forward(against ? parts.map(redlineReverse).reverse() : parts);
  return out;
}

/** Left part before right part, top before bottom, and inside a part roughly from the top left. */
function redlineOrder(list: number[][]): number[][] {
  type Item = { p: number[]; x0: number; x1: number; y0: number; y1: number };
  const items: Item[] = list.map((p) => {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    return { p, x0, x1, y0, y1 };
  });
  const cut = (set: Item[], lo: 'x0' | 'y0', hi: 'x1' | 'y1'): [Item[], Item[]] | null => {
    const s = set.slice().sort((a, b) => a[lo] - b[lo]);
    let edge = s[0][hi];
    for (let i = 1; i < s.length; i++) {
      if (s[i][lo] > edge + (lo === 'x0' ? 1 : -1.5)) return [s.slice(0, i), s.slice(i)];
      edge = Math.max(edge, s[i][hi]);
    }
    return null;
  };
  const sort = (set: Item[]): Item[] => {
    if (set.length < 2) return set;
    const c = cut(set, 'x0', 'x1') ?? cut(set, 'y0', 'y1');
    if (c) return [...sort(c[0]), ...sort(c[1])];
    return set.sort((a, b) => a.p[1] + a.p[0] * 0.35 + (a.y0 + a.y1) * 0.3 - (b.p[1] + b.p[0] * 0.35 + (b.y0 + b.y1) * 0.3));
  };
  return sort(items).map((q) => q.p);
}

/** Strokes for one grapheme: Latin letters as the editor writes them, the rest from a pen-like font. */
function redlineGlyph(ch: string, font: string): RedlineGlyph {
  const id = `${font}\u0000${ch}`;
  const known = redlineGlyphs.get(id);
  if (known) return known;
  const letter = redlineLetter(ch);
  if (letter) { redlineGlyphs.set(id, { ...letter, own: true }); return redlineGlyphs.get(id)!; }
  const r = rasterize(ch, font, REDLINE_EM, 3);
  const { width: w, height: h, data } = r;
  const field = distanceField(r);
  const thick = (x: number, y: number) => Math.max(1, -2 * field[clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)]);
  const picture = /\p{Extended_Pictographic}/u.test(ch);
  let paths: number[][];
  if (picture) {
    // An emoji has no centre line worth following; an editor would draw round it.
    paths = trace(r, 0.8).filter((o) => Math.abs(o.area) > 60).slice(0, 8).map((o) => [...o.points, o.points[0], o.points[1]]);
  } else {
    const m = new Uint8Array(w * h);
    for (let i = 0; i < m.length; i++) m[i] = data[i] > 115 ? 1 : 0;
    redlineThin(m, w, h);
    const g = redlineGraph(m, w, thick);
    const chains = redlineChains(g.nodes, g.edges);
    // A dot thins down to a point: give it a short press of the pencil.
    g.nodes.forEach((q) => { if (q.dot) chains.push({ pts: [-0.3, -0.3, 0, 0.05, 0.25, 0.4].map((v, i) => (i % 2 ? q.y : q.x) + v * thick(q.x, q.y)), ring: false }); });
    const cjk = isCjk(ch);
    paths = chains.flatMap((c) => {
      if (cjk) return redlineCut(c);
      let p = redlineSmooth(c.pts, c.ring, 1.8);
      const n = p.length;
      if (c.ring) {
        // Letters like o start near the top right and go round to the left.
        let best = 0;
        for (let i = 0; i < n; i += 2) if (p[i + 1] - p[i] * 0.5 < p[best + 1] - p[best] * 0.5) best = i;
        p = [...p.slice(best), ...p.slice(0, best + 2)];
        let area = 0;
        for (let i = 0; i < p.length - 2; i += 2) area += p[i] * p[i + 3] - p[i + 2] * p[i + 1];
        return [area > 0 ? redlineReverse(p) : p];
      }
      return [(p[n - 2] - p[0]) * 0.35 + (p[n - 1] - p[1]) < 0 ? redlineReverse(p) : p];
    });
    paths = redlineOrder(paths.filter((p) => p.length > 4));
  }
  let mean = 0;
  let total = 0;
  for (const p of paths) for (let i = 0; i < p.length; i += 2) { mean += thick(p[i], p[i + 1]); total++; }
  mean = mean / Math.max(1, total) || 1;
  const strokes = paths.map((p) => {
    // Every few pixels is enough: the brush draws a smooth curve through the points.
    const n = p.length / 2;
    const step = picture ? 1 : Math.max(1, Math.min(6, (n - 1) / 2));
    const out: number[] = [];
    for (let k = 0; ; k += step) {
      const i = Math.min(n - 1, Math.round(k));
      out.push((p[i * 2] + 0.5 - r.ox) / REDLINE_EM, (p[i * 2 + 1] + 0.5 - r.oy) / REDLINE_EM, picture ? 1 : clamp(thick(p[i * 2], p[i * 2 + 1]) / mean, 0.5, 1.6));
      if (i === n - 1) break;
    }
    return out;
  });
  const made = { strokes, w: measurer(font, 100).measureText(ch).width / 100 };
  redlineGlyphs.set(id, made);
  return made;
}

/** Glyphs are measured from the font: forget them when a web font arrives. */
const redlineForget = () => redlineGlyphs.clear();

/* ======================================================================== pieces/redline/marks */

interface RedlinePace {
  /** Seconds each correction spends on its proof mark, and on the words written in. */
  mark: number[];
  write: number[];
}

/** Is this correction only about a capital? */
function redlineCase(d: RedlineDiff, k: number): 'lower' | 'upper' | null {
  const e = d.edits[k];
  if (e.kind !== 'replace' || e.b1 - e.b0 !== 1 || e.a1 - e.a0 !== 1) return null;
  const from = d.before[e.b0], into = d.after[e.a0];
  return from === into || from.toLowerCase() !== into.toLowerCase() ? null : into === into.toLowerCase() ? 'lower' : 'upper';
}

const REDLINE_ANGRY = 0.35; // below this the editor crosses things out more than once

/** How long an editor needs: judged from the text alone, so the score can be written first. */
function redlinePace(d: RedlineDiff, neat: number): RedlinePace {
  const mark = d.edits.map((e, k) => {
    if (redlineCase(d, k)) return 0.2;
    if (e.kind === 'swap') return e.c0 > e.b1 ? 1.05 : 0.6;
    if (e.kind === 'insert') return 0.26;
    return Math.min(2.4, neat < REDLINE_ANGRY ? 0.34 + (e.b1 - e.b0) * 0.072 : 0.34 + (e.b1 - e.b0) * 0.055);
  });
  const write = d.edits.map((e, k) => (e.kind === 'swap' || redlineCase(d, k) ? 0 : d.after.slice(e.a0, e.a1).reduce((t, ch) => t + (redlineIsPunct(ch) ? 0.16 : isCjk(ch) ? 0.46 : 0.18), e.a1 > e.a0 ? 0.08 : 0)));
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const m = sum(mark), w = sum(write);
  // A long rewrite is written faster, though never crossed out faster than an arm can swing;
  // with a single small thing to fix, the editor takes the time to do it well.
  const slow = m + w > 0 && m + w < 1.7 ? Math.min(1.9, 1.7 / (m + w)) : 1;
  const rush = w > 0 ? clamp((4.4 - m) / w, 0.3, 1) : 1;
  return { mark: mark.map((v) => v * slow), write: write.map((v) => v * slow * rush) };
}

/** A handwritten glyph on the proof, and the place in the corrected text it is meant for. */
interface RedlineNoteGlyph { a: number; x: number; y: number; size: number; turn: number }
interface RedlineMark { strokes: RedlineStroke[]; notes: RedlineNoteGlyph[] }

const REDLINE_NOTE = 0.86; // size of written Latin letters, in ems of the headline

/** What may not begin a line, or a piece of a handwritten line. */
const REDLINE_NOT_FIRST = /^[、。，．・：；？！）〕］｝〉》」』】’”…‥—～ー々!),.:;?\]}%]$/;
const REDLINE_DOT = /^[，、。．；：]$/;

interface RedlineSpace {
  /** Em of the headline and the block's place on the stage. */
  S: number;
  x: number;
  y: number;
  /** Notes may use this much width. */
  left: number;
  right: number;
  hand: RedlineHand;
  handFont: string;
  pace: RedlinePace;
}

/** Put a mark's strokes on one clock, 0..1. */
function redlineSeal(strokes: RedlineStroke[]): RedlineStroke[] {
  let t = 0;
  strokes.forEach((s, i) => { if (i) t += s.gap; s.from = t; t += s.dur; s.to = t; });
  for (const s of strokes) { s.from /= t || 1; s.to /= t || 1; }
  return strokes;
}

/** Write a run of text by hand, starting at x on baseline y. */
function redlineWrite(chars: string[], spaced: boolean[], x: number, y: number, size: number, hand: RedlineHand, font: string, first = 0) {
  const strokes: RedlineStroke[] = [];
  const notes: RedlineNoteGlyph[] = [];
  const loose = 1 - hand.neat;
  let pen = x;
  chars.forEach((ch, k) => {
    if (k && spaced[k]) pen += size * 0.3;
    const g = redlineGlyph(ch, font);
    const seed = hand.seed * 13 + (first + k) * 5.3;
    const J = (n: number) => redlineJit(seed, n);
    const wide = isCjk(ch);
    // No two glyphs sit, lean or measure quite the same.
    const s = size * (1 + J(1) * (0.03 + 0.09 * loose));
    const lean = (g.own ? 0.2 : -0.06) + J(2) * (0.03 + 0.09 * loose);
    const turn = -0.035 + J(3) * (0.02 + 0.07 * loose);
    const by = y + J(4) * size * (0.02 + 0.07 * loose);
    const cos = Math.cos(turn), sin = Math.sin(turn);
    const mid = wide ? 0.38 : 0.25;
    // Small marks get lost beside big characters: a hand makes them larger, and sets them mid-cell as in Taiwan.
    let dot: { x: number; y: number; k: number } | null = null;
    if (REDLINE_DOT.test(ch) && g.strokes.length) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const q of g.strokes) for (let i = 0; i < q.length; i += 3) { x0 = Math.min(x0, q[i]); x1 = Math.max(x1, q[i]); y0 = Math.min(y0, q[i + 1]); y1 = Math.max(y1, q[i + 1]); }
      dot = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, k: clamp(0.34 / Math.max(0.05, x1 - x0, y1 - y0), 1, 2.4) };
    }
    let last: number[] | null = null;
    g.strokes.forEach((q, n) => {
      const pts: number[] = [];
      const count = q.length / 3;
      const bow = redlineJit(seed + n, 5) * (0.008 + 0.024 * loose);
      const ox = redlineJit(seed + n, 6) * (0.006 + 0.02 * loose), oy = redlineJit(seed + n, 7) * (0.006 + 0.02 * loose);
      const grow = 1.02 + redlineJit(seed + n, 8) * (0.02 + 0.06 * loose);
      const ax = q[0], ay = q[1], bx = q[q.length - 3], bnd = q[q.length - 2];
      const l = Math.hypot(bx - ax, bnd - ay) || 1;
      for (let i = 0; i < count; i++) {
        const u = i / Math.max(1, count - 1);
        // Straight strokes bow a little, and run slightly past where the font would stop.
        const arc = Math.sin(Math.PI * u) * bow;
        let gx = ax + (q[i * 3] - ax) * grow + ox - ((bnd - ay) / l) * arc;
        let gy = ay + (q[i * 3 + 1] - ay) * grow + oy + ((bx - ax) / l) * arc;
        if (dot) { gx = g.w / 2 + (gx - dot.x) * dot.k; gy = -0.3 + (gy - dot.y) * dot.k; }
        const lx = (gx - g.w / 2 - (gy + mid) * lean) * s, ly = (gy + mid) * s;
        pts.push(pen + (g.w * s) / 2 + lx * cos - ly * sin, by - mid * s + lx * sin + ly * cos, 0.72 + 0.28 * q[i * 3 + 2]);
      }
      const down = pts[pts.length - 2] - pts[1] > Math.abs(pts[pts.length - 3] - pts[0]) * 0.4;
      const end = Math.hypot(pts[pts.length - 3] - pts[0], pts[pts.length - 2] - pts[1]) / s;
      if (last && loose > 0.25) {
        // A quick hand does not always lift the pencil: a faint hairline joins two strokes.
        const dx = pts[0] - last[0], dy = pts[1] - last[1];
        const far = Math.hypot(dx, dy) / s;
        if (far > 0.04 && far < 0.42 && redlineJit(seed + n, 9) < loose * 1.7 - 1) {
          strokes.push(redlineStroke([last[0], last[1], (last[0] + pts[0]) / 2 + dy * 0.12, (last[1] + pts[1]) / 2 - dx * 0.12, pts[0], pts[1]], { ...hand, width: hand.width * 0.5, seed: seed + n }, { gap: 0, flick: 0.1, weight: 0.36, haste: 2, scale: s, glyph: notes.length }));
        }
      }
      strokes.push(redlineStroke(pts, { ...hand, seed: seed + n }, { stride: 3, gap: n ? 0.035 : 0.07, flick: down && end > 0.3 && !g.own ? 0.75 : 0.25, swell: g.own ? 1 : 0.5, scale: s, glyph: notes.length }));
      last = pts.slice(-3);
    });
    notes.push({ a: first + k, x: pen, y: by, size: s, turn });
    pen += g.w * s * (wide ? 0.94 : 0.97);
  });
  return { strokes, notes, width: pen - x };
}

const redlineWidth = (chars: string[], spaced: boolean[], size: number, font: string) =>
  chars.reduce((w, ch, k) => w + redlineGlyph(ch, font).w * size * (isCjk(ch) ? 0.94 : 0.97) + (k && spaced[k] ? size * 0.3 : 0), 0);

interface RedlineSpan { line: number; x0: number; x1: number; y: number; wide: boolean }

function redlineSpans(block: TextBlock, from: number, to: number, sp: RedlineSpace): RedlineSpan[] {
  const out: RedlineSpan[] = [];
  for (const g of block.glyphs.slice(from, to)) {
    const last = out[out.length - 1];
    if (last && last.line === g.line) { last.x1 = sp.x + g.x + g.w; last.wide ||= g.cjk; }
    else out.push({ line: g.line, x0: sp.x + g.x, x1: sp.x + g.x + g.w, y: sp.y + g.y, wide: g.cjk });
  }
  return out;
}

/** Turn every correction into pencil strokes on the first text. */
function redlineMarks(d: RedlineDiff, block: TextBlock, sp: RedlineSpace): RedlineMark[] {
  const { S, hand } = sp;
  const loose = 1 - hand.neat;
  const angry = hand.neat < REDLINE_ANGRY;
  const marks: RedlineMark[] = d.edits.map(() => ({ strokes: [], notes: [] }));

  /* 1. Where the written words go: above their place, pushed apart when they would touch. */
  interface Slip { edit: number; line: number; chars: string[]; spaced: boolean[]; first: number; at: number; y: number; w: number; x: number; size: number; ring: boolean }
  const slips: Slip[] = [];
  const anchors = new Map<number, { x: number; y: number; wide: boolean; line: number }>();
  d.edits.forEach((e, k) => {
    if (e.kind === 'swap' || e.kind === 'delete' || redlineCase(d, k)) return;
    const chars = d.after.slice(e.a0, e.a1);
    const spaced = d.spaced.slice(e.a0, e.a1);
    const ring = chars.length === 1 && redlineIsPunct(chars[0]);
    const size = S * (isCjk(chars[0]) ? 0.7 : REDLINE_NOTE) * (ring ? 1.15 : 1) * (d.before.length ? 1 : 1.3);
    let spans: RedlineSpan[];
    if (e.kind === 'insert') {
      const prev: Glyph | undefined = block.glyphs[e.b0 - 1];
      const next: Glyph | undefined = block.glyphs[e.b0];
      const near = next && (!prev || prev.line !== next.line || d.edits.some((q) => q.b1 === e.b0)) ? next : (prev ?? next);
      const x = !near ? (block.lines[0]?.x ?? 0) : near === next ? next.x - S * 0.02 : next && next.line === prev!.line ? (prev!.x + prev!.w + next.x) / 2 : prev!.x + prev!.w + S * 0.04;
      const y = near ? near.y : S * 0.9;
      const at = { x: sp.x + x, y: sp.y + y, wide: near ? near.cjk : isCjk(chars[0]), line: near ? near.line : 0 };
      anchors.set(k, at);
      spans = [{ line: at.line, x0: at.x, x1: at.x, y: at.y, wide: at.wide }];
    } else spans = redlineSpans(block, e.b0, e.b1, sp);
    // A rewrite too long for one line goes above as many of the crossed-out lines as it needs, in proportion.
    const whole = redlineWidth(chars, spaced, size, sp.handFont);
    const widest = spans.reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a));
    const lines = Math.min(spans.length, Math.ceil(whole / ((sp.right - sp.left) * 0.85)));
    const use = lines > 1 ? spans.slice(0, lines) : [widest];
    const total = use.reduce((s, q) => s + q.x1 - q.x0, 0);
    let from = 0;
    use.forEach((q, n) => {
      let to = n === use.length - 1 ? chars.length : Math.round(((from / chars.length) + (q.x1 - q.x0) / total) * chars.length);
      if (to < chars.length) {
        // Best right after a comma; never inside a word, never with a comma at the front.
        for (const k of [0, 1, -1, 2, -2]) if (to + k > from && to + k <= chars.length && redlineIsPunct(chars[to + k - 1])) { to += k; break; }
        while (to < chars.length && to > from && ((!isCjk(chars[to]) && !spaced[to]) || REDLINE_NOT_FIRST.test(chars[to]))) to++;
      }
      if (to <= from) return;
      const part = chars.slice(from, to), gaps = spaced.slice(from, to);
      slips.push({ edit: k, line: q.line, chars: part, spaced: gaps, first: e.a0 + from, at: (q.x0 + q.x1) / 2, y: d.before.length ? q.y - S * (q.wide ? 1.0 : 0.86) : q.y, w: redlineWidth(part, gaps, size, sp.handFont), x: 0, size, ring });
      from = to;
    });
  });
  for (const line of new Set(slips.map((s) => s.line))) {
    const row = slips.filter((s) => s.line === line).sort((a, b) => a.at - b.at);
    const gap = S * 0.22;
    const room = sp.right - sp.left;
    const need = row.reduce((w, s) => w + s.w, 0) + gap * (row.length - 1);
    const squeeze = Math.min(1, room / Math.max(1, need));
    for (const s of row) { s.size *= squeeze; s.w *= squeeze; s.x = s.at - s.w / 2; }
    for (let i = 0; i < row.length; i++) row[i].x = Math.max(row[i].x, i ? row[i - 1].x + row[i - 1].w + gap * squeeze : sp.left);
    for (let i = row.length - 1; i >= 0; i--) row[i].x = Math.min(row[i].x, (i < row.length - 1 ? row[i + 1].x - gap * squeeze : sp.right) - row[i].w);
  }

  /* 2. The marks themselves. */
  d.edits.forEach((e, k) => {
    const out = marks[k].strokes;
    const J = (n: number, by = 1) => redlineJit(hand.seed * 3.1 + k * 17, n) * by * (0.35 + loose);
    const tool = { ...hand, seed: hand.seed + k * 2.7 };
    const pull = (pts: number[], o: { gap?: number; flick?: number; weight?: number; haste?: number } = {}, thin = 1) =>
      out.push(redlineStroke(pts, { ...tool, width: tool.width * thin, seed: tool.seed + out.length * 1.3 }, { scale: S, ...o }));

    if (redlineCase(d, k)) {
      // Lower case: a stroke down through the capital. Capital: three short lines under the letter.
      const q = redlineSpans(block, e.b0, e.b1, sp)[0];
      const m = (q.x0 + q.x1) / 2;
      if (redlineCase(d, k) === 'lower') pull([m + S * 0.2 + J(1, S * 0.03), q.y - S * 0.84, m + S * 0.03, q.y - S * 0.36, m - S * 0.17 + J(2, S * 0.03), q.y + S * 0.12], { flick: 0.8, haste: 0.9 });
      else for (let n = 0; n < 3; n++) pull([q.x0 - S * 0.02 + J(n, S * 0.03), q.y + S * (0.1 + n * 0.075), q.x1 + S * 0.03 + J(n + 4, S * 0.03), q.y + S * (0.085 + n * 0.075)], { flick: 0.6, gap: 0.05, haste: 1.3 }, 0.8);
    } else if (e.kind === 'delete' || e.kind === 'replace') {
      const spans = redlineSpans(block, e.b0, e.b1, sp);
      spans.forEach((q, n) => {
        const y = q.y - S * (q.wide ? 0.37 : 0.25);
        const l = q.x0 - S * 0.07 + J(1 + n, S * 0.05), r = q.x1 + S * 0.05 + J(5 + n, S * 0.05);
        const tilt = -S * 0.035 + J(9 + n, S * 0.05);
        const m = (l + r) / 2;
        const w = r - l;
        if (angry) {
          // Back and forth without lifting: every pass takes its own way, so the type still shows between them.
          const passes = w > S * 4 ? 3 : w > S * 1.6 ? 4 : 5;
          const tall = S * (q.wide ? 0.3 : 0.2);
          const swing = [0.7, -0.75, 0.25, -1.15, 1.05, -0.2];
          const pts: number[] = [];
          for (let i = 0; i <= passes; i++) {
            const right = i % 2 === 1;
            const v = y + tall * (swing[i] + J(24 + i, 0.45));
            pts.push((right ? r : l) + (right ? 1 : -1) * S * (0.03 + 0.24 * Math.abs(J(28 + i))), v);
            if (i < passes) {
              const next = y + tall * swing[i + 1];
              pts.push(m + (right ? 1 : -1) * w * (0.1 + J(20 + i, 0.12)), mix(v, next, 0.4) + J(34 + i, S * 0.1));
            }
          }
          pull(pts, { flick: 0.9, weight: 0.86, gap: 0.08 }, 0.66);
          return;
        }
        const pts = [l, y + J(12, S * 0.03) - tilt, l + w * 0.3, y + S * 0.018 + J(13, S * 0.02), m + w * 0.12, y - S * 0.012 + tilt * 0.4, r, y + tilt];
        if (e.kind === 'delete' && n === spans.length - 1) {
          // The dele: the line runs on into a loop, "take this out".
          pts.push(r + S * 0.13, y + tilt - S * 0.09, r + S * 0.17, y + tilt - S * 0.26, r + S * 0.07, y + tilt - S * 0.33, r + S * 0.0, y + tilt - S * 0.22, r + S * 0.06, y + tilt - S * 0.06, r + S * 0.24, y + tilt + S * 0.07);
        }
        pull(pts, { flick: 0.85, gap: 0.1, haste: 1.15 });
      });
    }

    if (e.kind === 'swap') {
      const A = redlineSpans(block, e.b0, e.b1, sp), B = redlineSpans(block, e.c0, e.c1, sp);
      const a = A[0], b = B[0];
      const top = a.y - S * (a.wide ? 0.93 : 0.72), foot = a.y + S * (a.wide ? 0.13 : 0.14), mid = (top + foot) / 2;
      const letters = !a.wide && a.x1 - a.x0 < S * 0.8 && b.x1 - b.x0 < S * 0.8;
      if (A.length === 1 && B.length === 1 && a.line === b.line && e.c0 === e.b1) {
        // Neighbours: over the first, down between them, under the second.
        const g = (a.x1 + b.x0) / 2, aw = a.x1 - a.x0, bw = b.x1 - b.x0;
        const up = letters ? S * 0.08 : 0;
        const pts = [a.x0 - S * 0.04 + J(1, S * 0.03), mid + S * 0.12, a.x0 + aw * 0.1, top + S * 0.06 - up, a.x0 + aw * 0.5, top - S * 0.05 - up + J(2, S * 0.03), g - S * 0.06, top + S * 0.14, g, mid, g + S * 0.06, foot - S * 0.14, b.x0 + bw * 0.5, foot + S * 0.05 + up + J(3, S * 0.03), b.x1 - bw * 0.08, foot - S * 0.06 + up, b.x1 + S * 0.08, mid + S * 0.06 + J(4, S * 0.04)];
        pull(pts, { flick: 0.7, haste: 0.8 });
        if (angry) pull(pts.map((v, i) => v + redlineJit(tool.seed, i) * S * 0.035), { flick: 0.9, haste: 1.4, gap: 0.05 });
      } else {
        // Apart: ring both and join them with a two-way arrow.
        const ring = (q: RedlineSpan, n: number) => pull(redlineRing((q.x0 + q.x1) / 2, q.y - S * (q.wide ? 0.37 : 0.27), (q.x1 - q.x0) / 2 + S * 0.09, S * (q.wide ? 0.58 : 0.46), loose, tool.seed + n), { flick: 0.7, gap: 0.09, haste: 1.1 });
        ring(a, 1);
        ring(b, 2);
        const ax = (a.x0 + a.x1) / 2, bx = (b.x0 + b.x1) / 2;
        const barb = (x: number, y: number, dx: number, dy: number) => {
          // An arrowhead at x, y whose shaft comes from the direction dx, dy.
          const l = Math.hypot(dx, dy) || 1;
          const c = (dx / l) * S * 0.2, q = (dy / l) * S * 0.2;
          pull([x + c * 0.85 - q * 0.6, y + q * 0.85 + c * 0.6, x, y, x + c * 0.85 + q * 0.6, y + q * 0.85 - c * 0.6], { gap: 0.06, haste: 1.4, flick: 0.5 }, 0.9);
        };
        if (a.line === b.line) {
          const y = a.y - S * (a.wide ? 0.97 : 0.76), high = y - S * 0.36;
          pull([ax + S * 0.05, y, ax + (bx - ax) * 0.25, high + S * 0.04, ax + (bx - ax) * 0.72, high, bx - S * 0.03, y], { flick: 0.2, gap: 0.1 });
          barb(ax + S * 0.05, y, S * 0.12, -S * 0.2);
          barb(bx - S * 0.03, y, -S * 0.12, -S * 0.2);
        } else {
          // On different lines: straight across the white between them.
          const y0 = a.y + S * 0.24, y1 = b.y - S * (b.wide ? 0.98 : 0.78);
          pull([ax, y0, (ax + bx) / 2 + S * 0.09, (y0 + y1) / 2, bx, y1], { flick: 0.2, gap: 0.1 });
          barb(ax, y0, bx - ax + S * 0.1, y1 - y0);
          barb(bx, y1, ax - bx + S * 0.1, y0 - y1);
        }
      }
    }

    if (e.kind === 'insert') {
      const q = anchors.get(k)!;
      const s = slips.find((v) => v.edit === k)!;
      if (d.before.length) {
        // A wedge driven between two letters, holding the new words up.
        const tip = q.y - S * (q.wide ? 0.6 : 0.42), top = s.y + S * (q.wide ? 0.07 : 0.13);
        const reach = Math.min(S * 0.3, s.w * 0.5 + S * 0.06);
        pull([q.x - reach * (q.wide ? 0.8 : 0.5) + J(1, S * 0.03), top - S * 0.02, q.x - reach * (q.wide ? 0.3 : 0.2), (top + tip) / 2, q.x + J(2, S * 0.015), tip, q.x + reach * 0.35, (top + tip) / 2 - S * 0.03, q.x + reach + J(3, S * 0.05), top - S * 0.09], { flick: 0.8, haste: 0.9 });
      }
    }

    const crossed = out.length;
    for (const s of slips) {
      if (s.edit !== k) continue;
      const r = redlineWrite(s.chars, s.spaced, s.x, s.y, s.size, { ...tool, width: Math.max(1.5, hand.width * 0.86 * clamp(s.size / (S * 0.66), 0.45, 1)) }, sp.handFont, s.first);
      if (r.strokes.length && out.length) r.strokes[0].gap = 0.16; // the pencil comes up, the hand moves over
      const base = marks[k].notes.length;
      for (const q of r.strokes) q.glyph += base;
      out.push(...r.strokes);
      marks[k].notes.push(...r.notes);
      if (s.ring) pull(redlineRing(s.x + s.w / 2, s.y - s.size * 0.3, s.w * 0.5, s.size * 0.42, loose, tool.seed), { flick: 0.6, gap: 0.07, haste: 1.3 });
    }
    // Crossing out and writing each get the time the score has set aside for them.
    const fill = (list: RedlineStroke[], seconds: number) => {
      const own = list.reduce((t, q) => t + q.dur + q.gap, 0);
      for (const q of list) { q.dur *= seconds / own; q.gap *= seconds / own; }
    };
    fill(out.slice(0, crossed), sp.pace.mark[k]);
    fill(out.slice(crossed), sp.pace.write[k]);
    redlineSeal(out);
  });
  return marks;
}

/** A little more than once round, never quite meeting itself. */
function redlineRing(cx: number, cy: number, rx: number, ry: number, loose: number, seed: number): number[] {
  const pts: number[] = [];
  const start = -1.9 + redlineJit(seed, 1) * 0.3;
  const turns = 1.12 + 0.1 * loose;
  const steps = 13;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const a = start - u * turns * Math.PI * 2;
    const r = 1.05 - 0.1 * u + redlineJit(seed, 10 + i) * 0.03 * (0.4 + loose) + (u > 0.85 ? (u - 0.85) * 1.1 : 0);
    pts.push(cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r - Math.cos(a) * ry * 0.06);
  }
  return pts;
}

/* ====================================================================== pieces/redline/setting */

/**
 * Line breaks a typesetter would choose: never inside a word if it can be helped, gladly after a
 * comma, no lonely last letter, and closing punctuation may hang a little into the margin.
 */
const REDLINE_NOT_LAST = /^[（〔［｛〈《「『【‘“(\[{$]$/;
const REDLINE_HANG = 0.42; // share of a closing mark's em that may stick out

interface RedlineBreaks { text: string; cost: number; lines: number }

function redlineBreak(source: string, font: string, tracking: number, room: number): RedlineBreaks {
  let cost = 0;
  let lines = 0;
  const out = source.split('\n').map((para) => {
    // Measured at 100 px; `room` is the line width in em.
    const g = layoutText(para, { font, size: 100, tracking }).glyphs;
    const n = g.length;
    if (!n) { lines++; return ''; }
    const gap = (i: number) => i > 0 && i < n && !(g[i].cjk && g[i - 1].cjk) && g[i].x - g[i - 1].x - g[i - 1].w > 8;
    const inside = new Uint8Array(n + 1); // a break here would split a word
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      let i = 0;
      for (const w of new Intl.Segmenter('zh-Hant', { granularity: 'word' }).segment(g.map((q) => q.ch).join(''))) {
        let left = w.segment.length;
        for (let k = 0; left > 0 && i < n; k++) { if (k) inside[i] = 1; left -= g[i++].ch.length; }
      }
    }
    const legal = (i: number) => {
      const a = g[i - 1], b = g[i];
      if (REDLINE_NOT_FIRST.test(b.ch) || REDLINE_NOT_LAST.test(a.ch)) return false;
      return gap(i) || a.cjk || b.cjk;
    };
    const best = new Float64Array(n + 1).fill(Infinity);
    const from = new Int32Array(n + 1);
    const count = new Int32Array(n + 1);
    best[0] = 0;
    for (let j = 1; j <= n; j++) {
      if (j < n && !legal(j)) continue;
      const end = g[j - 1];
      const hang = end.cjk && redlineIsPunct(end.ch) ? REDLINE_HANG * end.w : 0;
      for (let i = 0; i < j; i++) {
        if (best[i] === Infinity) continue;
        const w = (end.x + end.w - g[i].x - hang) / 100;
        if (w > room + 0.01) continue;
        const slack = 1 - w / room;
        const last = j === n;
        let c = 1 + slack * slack * (last ? 0.35 : 1.1); // each line costs one
        if (last && i && j - i < 2) c += 0.8;
        if (!last) c += inside[j] && !gap(j) ? 0.9 : redlineIsPunct(end.ch) ? -0.35 : 0;
        if (best[i] + c < best[j]) { best[j] = best[i] + c; from[j] = i; count[j] = count[i] + 1; }
      }
    }
    if (best[n] === Infinity) { cost += 1e3; lines++; return para; }
    cost += best[n];
    lines += count[n];
    const cuts = new Set<number>();
    for (let j = from[n]; j > 0; j = from[j]) cuts.add(j);
    return g.map((q, i) => (cuts.has(i) ? '\n' : gap(i) ? ' ' : '') + q.ch).join('');
  });
  return { text: out.join('\n'), cost, lines };
}

interface RedlineBox {
  font: string;
  leading: number;
  tracking: number;
  width: number;
  height: number;
  max: number;
}

/** One size for all these texts, as large as they fit but not at the price of ugly breaks. */
function redlineSize(texts: readonly string[], o: RedlineBox): { size: number; set: string[] } {
  const { font, leading, tracking, width, height } = o;
  const fit = Math.min(...texts.map((s) => fitText(s || '　', { font, leading, tracking }, { width, height, max: o.max }).size));
  let size = fit;
  let set = texts.map((s) => redlineBreak(s, font, tracking, width / fit));
  let top = -Infinity;
  for (let k = 1.1; k > 0.72; k -= 0.03) {
    const s = Math.min(o.max, fit * k);
    const tries = texts.map((q) => redlineBreak(q, font, tracking, width / s));
    if (tries.some((q) => q.cost > 900 || (q.lines - 1) * leading * s + s * 1.1 > height)) continue;
    const worth = k * 4.2 - tries.reduce((a, q) => a + q.cost - q.lines, 0);
    if (worth > top) { top = worth; size = s; set = tries; }
  }
  return { size, set: set.map((q) => q.text) };
}

/**
 * Set the two versions. They share a size, so that a small correction leaves the page as it was; a sentence
 * that came out much shorter is set again in a larger one, as a typesetter would to fill the sheet.
 */
function redlineSetting(before: string, after: string, o: RedlineBox): [TextBlock, TextBlock] {
  const { font, leading, tracking } = o;
  const both = redlineSize([before, after], o);
  const own = redlineSize([after], { ...o, max: Math.min(o.max, both.size * 1.6) });
  const large = after.trim() !== '' && own.size > both.size * 1.16;
  const sizes = [both.size, large ? own.size : both.size].map((v) => Math.max(6, v));
  const blocks = [both.set[0], large ? own.set[0] : both.set[1]].map((text, k) => layoutText(text, { font, size: sizes[k], leading, tracking, align: 'left' })) as [TextBlock, TextBlock];
  // Without ligatures an f runs into the letter after it. Give it air.
  for (const b of blocks) {
    for (const l of b.lines) {
      let air = 0;
      for (let i = l.from; i < l.to; i++) {
        b.glyphs[i].x += air;
        if (b.glyphs[i].ch === 'f' && i + 1 < l.to && /[bhijkl]/.test(b.glyphs[i + 1].ch)) air += b.size * 0.05;
      }
      l.w += air;
    }
  }
  // A sentence that got shorter stays near the top: the pencil is put down in the room below it.
  const tall = Math.max(...blocks.map((b) => b.height));
  for (const b of blocks) {
    const down = (tall - b.height) * 0.2;
    for (const l of b.lines) l.y += down;
    for (const g of b.glyphs) g.y += down;
  }
  return blocks;
}

/* ========================================================================= pieces/redline/grip */

/** How the pencil is held: the way its barrel goes on the page (0 = to the right, π/2 = towards the reader), and how steeply. */
interface RedlineGrip { turn: number; rise: number }

/**
 * An editor does not cover the sentence being corrected. Try a handful of grips and keep the one whose
 * barrel hides the fewest letters from the camera, all along the way the point has to go.
 */
function redlineGrip(c: RedlineCamera, way: { x: number; y: number }[], letters: [number, number, number, number][], lamp: Vec3, girth: number, last?: RedlineGrip): RedlineGrip {
  let best: RedlineGrip = { turn: 0.5, rise: 0.5 };
  let least = Infinity;
  const stops = way.length > 7 ? Array.from({ length: 7 }, (_, i) => way[Math.round((i * (way.length - 1)) / 6)]) : way;
  const covered = (x: number, y: number, r: number) => letters.some((b) => x > b[0] - r && x < b[2] + r && y > b[1] - r && y < b[3] + r);
  for (const rise of [0.36, 0.5, 0.66]) {
    for (let k = -5; k <= 5; k++) {
      const turn = 0.2 + k * 0.24;
      const d: Vec3 = [Math.cos(rise) * Math.cos(turn), Math.cos(rise) * Math.sin(turn), Math.sin(rise)];
      const facing = clamp(-(d[0] * c.fwd[0] + d[1] * c.fwd[1] + d[2] * c.fwd[2]));
      let cost = facing ** 2 * 5 + Math.abs(turn - 0.1) * 1.2 + (last ? Math.abs(turn - last.turn) * 0.7 : 0);
      for (const q of stops) {
        let seen = 0;
        for (let far = girth * 3; far < 1600; far += girth * 1.5) {
          const p: Vec3 = [q.x + d[0] * far, q.y + d[1] * far, d[2] * far];
          const [x, y] = redlineProject(c, p);
          if (Math.abs(x) > 1 || Math.abs(y) > 1) break;
          seen++;
          // What the camera would see there, and where the shadow falls.
          const hide = c.eye[2] / (c.eye[2] - p[2]), dark = lamp[2] / Math.max(1, lamp[2] - p[2]);
          if (covered(c.eye[0] + (p[0] - c.eye[0]) * hide, c.eye[1] + (p[1] - c.eye[1]) * hide, girth)) cost += 1.6 / stops.length;
          if (covered(lamp[0] + (p[0] - lamp[0]) * dark, lamp[1] + (p[1] - lamp[1]) * dark, 0)) cost += 0.2 / stops.length;
        }
        cost += Math.max(0, 9 - seen) * 0.5 / stops.length; // a stub is no pencil
      }
      if (cost < least) { least = cost; best = { turn, rise }; }
    }
  }
  return best;
}

/* ============================================================================== pieces/redline */

/**
 * Redline: give it a sentence and its corrected version. It works out which proof marks an editor
 * would make, makes them with a red pencil, taps the page, and the type resets itself.
 *
 * Type and marks are drawn flat, on two canvases the size of the sheet; the scene photographs them.
 * The corrected sentence also lies over the picture as real, invisible text, to select and copy.
 */
const params = {
  before: text('The final\nfinal darft.', '原稿', { multiline: true, max: REDLINE_MAX, hint: '中文逐字比對，英文逐詞比對' }),
  after: text('Not the\nfinal draft.', '定稿', { multiline: true, max: REDLINE_MAX, hint: '校對符號由兩句的差異決定' }),
  slug: text('Front page    Headline    2nd proof', '頁眉', { max: 60, hint: '印在版面上緣的稿名與校次' }),
  font: font('800 "Source Serif 4", "Source Serif Pro", Charter, "Iowan Old Style", Georgia, "Noto Serif TC", "Songti TC", "PMingLiU", serif', '標題字體'),
  hand: font('"Iansui", "Klee One", "Bradley Hand", "Segoe Print", "Kaiti TC", "BiauKai", "DFKai-SB", cursive', '手寫字體', { hint: '中文取這個字體的骨架；英文字母與數字是內建的編輯手寫' }),
  paper: color('#f4f4f2', '紙色'),
  ink: color('#0a0a0a', '油墨顏色'),
  pencil: color('#f0240a', '紅筆顏色'),
  desk: color('#1b1a19', '桌面顏色'),
  neat: num(0.6, '工整度', { min: 0, max: 1, hint: '0 = 火氣很大的主編，1 = 有耐心的校對' }),
  pressure: num(0.65, '下筆力道', { min: 0, max: 1, hint: '越重，線越粗、紙紋越淺' }),
  view: num(0.62, '視角', { min: 0, max: 1, hint: '0 = 正上方，1 = 貼近桌面從側面看' }),
  focus: num(0.5, '景深', { min: 0, max: 1, hint: '越高，前後越模糊；焦點跟著筆尖' }),
  lamp: num(-165, '燈的方位', { min: -180, max: 180, step: 5, unit: '°', hint: '−90 = 紙的上方，0 = 右邊' }),
};
type Options = Values<typeof params> & CommonOptions;

const REDLINE_READ = 1.25; // the sentence is read before anyone touches it
const REDLINE_WIDE = 1000; // the type area is this many units wide, whatever the stage

/** Timing. Each correction takes as long as its handwriting needs; everything after follows from that. */
function score(o: Options, n: number): Score {
  const d = redlineDiff(o.before, o.after);
  const E = d.edits.length;
  const pace = redlinePace(d, o.neat);
  const crowd = Math.min(1, 6 / Math.max(1, E)); // many corrections: shorter ways between them
  const pen: Key[] = [];
  let t = REDLINE_READ;
  d.edits.forEach((_, k) => {
    // The second one takes a thought; after that the hand knows where it is going.
    if (k) t += (k === 1 ? 0.52 : 0.36) * Math.max(0.4, crowd);
    pen.push({ t, v: k, e: 'linear' }, { t: (t += pace.mark[k] + pace.write[k]), v: k + 1, e: 'hold' });
  });
  const done = t;
  if (E) t += 0.12;
  pen.push({ t, v: E, e: 'linear' }, { t: (t += 0.85), v: E + 1 });
  const tap = t - 0.85 * (1 - REDLINE_TAPS[1]); // the second tap sets the type moving
  const drops = Math.max(1, d.edits.reduce((s, e) => s + (e.kind === 'swap' ? 0 : e.a1 - e.a0), 0));
  const rush = Math.min(1, 14 / Math.max(1, n)); // long sentences share the same second
  const fall = Math.min(0.06, 0.4 / drops);
  const gone = E ? tap : t;
  const hold = gone + (E ? 2.45 : 2);
  return {
    tracks: {
      pen: { label: '校對', unit: '處', count: 1, keys: pen },
      hand: { label: '鉛筆進出', count: 1, keys: [{ t: 0.62, v: 0, e: [0.2, 0.6, 0.25, 1] }, { t: REDLINE_READ - 0.05, v: 1, e: 'hold' }, { t: hold, v: 1, e: [0.55, 0, 0.85, 0.5] }, { t: hold + 0.42, v: 0 }] },
      clear: { label: '收去筆跡', each: Math.min(0.07, 0.4 / Math.max(1, E)), count: Math.max(1, E), keys: [{ t: gone, v: 0, e: [0.5, 0, 0.3, 1] }, { t: gone + 0.4, v: 1 }] },
      reflow: { label: '重排', unit: '字', each: 0.016 * rush, keys: [{ t: gone + 0.1, v: 0, e: [0.5, -0.12, 0.2, 1.06] }, { t: gone + 0.82, v: 1 }] },
      drop: { label: '補字落位、上墨', unit: '字', each: fall, count: drops, keys: [{ t: gone + 0.08, v: 0, e: [0.45, -0.3, 0.7, 0.7] }, { t: gone + 0.6, v: 1, e: 'linear' }, { t: gone + 0.74, v: 1, e: [0.3, 0, 0.5, 1] }, { t: gone + 1.35, v: 2 }] },
      lay: { label: '放下鉛筆', count: 1, keys: [{ t: t + 0.1, v: 0, e: [0.5, 0, 0.3, 1] }, { t: t + 0.95, v: 1, e: 'hold' }, { t: hold, v: 1, e: [0.4, 0, 0.6, 1] }, { t: hold + 0.4, v: 0.55 }] },
      camera: { label: '鏡頭', count: 1, keys: [{ t: 0, v: 0, e: [0.3, 0.2, 0.7, 0.9] }, { t: hold, v: 1, e: curves.swing }, { t: hold + 0.95, v: 0 }] },
      pull: { label: '抽換校樣', count: 1, keys: [{ t: hold + 0.1, v: 0, e: [0.5, 0, 0.6, 0.3] }, { t: hold + 0.24, v: -0.012, e: [0.6, 0, 0.5, 0.95] }, { t: hold + 0.86, v: 1 }] },
    },
    marks: E ? [{ t: REDLINE_READ, label: '下筆' }, { t: done, label: '改完' }, { t: tap, label: '敲兩下' }, { t: gone + 0.6, label: '補字落定' }] : [{ t: tap, label: '敲兩下' }],
    hold,
    end: hold + 0.95,
  };
}
/** When the point meets the paper during the last gesture, as shares of it. */
const REDLINE_TAPS = [0.5, 0.82] as const;

/** First and last moment at which a rising track passes a value. */
function redlineWhen(keys: readonly Key[], v: number): [number, number] {
  let first = keys[keys.length - 1].t;
  let last = keys[0].t;
  for (const k of keys) { if (k.v >= v - 1e-6) { first = k.t; break; } }
  for (const k of keys) if (k.v <= v + 1e-6) last = k.t;
  return [first, Math.max(first, last)];
}

const redlineEase = (p: number) => { const q = clamp(p); return q * q * q * (q * (q * 6 - 15) + 10); };

/** One letter on the sheet. */
interface RedlineType {
  ch: string;
  /** Half its advance: letters are scaled and turned about the middle of their ink. */
  half: number;
  mid: number;
  /** Index in the first and second text, -1 where it does not appear. */
  b: number;
  a: number;
  /** Which correction removes it, -1 for letters that stay. */
  edit: number;
  /** Order among the letters that move, or among those written in. */
  rank: number;
  /** +1 / -1 for the two halves of a swap: one goes over, the other under. */
  pass: number;
}

/** A canvas nobody sees, the size of the sheet. */
interface RedlineLayer { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }
function redlineLayer(): RedlineLayer {
  const canvas = document.createElement('canvas');
  return { canvas, ctx: canvas.getContext('2d')! };
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const view = host.canvas();
  const scene = new RedlineScene(view);
  // Rules the page has for p or span must not reach this text, hence the plain element and inline styles.
  const copy = document.createElement('div');
  copy.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;color:transparent;white-space:pre;user-select:text;cursor:text;';
  host.root.append(copy);

  const plain = redlineLayer(); // what is printed besides the headline
  const type = redlineLayer();
  const live = redlineLayer(); // wax as it is now
  const dry = redlineLayer(); // strokes that are finished and lie still
  let dried = 0;
  let dryKey = '';
  let typeKey = '';
  let waxKey = '';
  let liveKey = '';

  let d: RedlineDiff = redlineDiff('', '');
  let A!: TextBlock;
  let B!: TextBlock;
  let S = 100;
  let grown = 1; // size of the corrected version, relative to S
  let sheet: [number, number] = [1400, 1100];
  let k = 1; // canvas pixels per unit
  let headY = 0; // baseline of the running head
  let ox = 0;
  let oy = 0;
  let frame: [number, number, number, number] = [0, 0, 1, 1]; // what the picture must show
  let types: RedlineType[] = [];
  let marks: RedlineMark[] = [];
  let queue: { s: RedlineStroke; mark: number }[] = [];
  let taps: { x: number; y: number } = { x: 0, y: 0 };
  let rest: { x: number; y: number; turn: number } = { x: 0, y: 0, turn: 0 };
  let grips: RedlineGrip[] = []; // how the pencil is held for each correction, and for the taps
  let girth = 20;
  let red!: RedlineWax;
  let version = 0;
  let rgbInk = [0, 0, 0];
  let rgbRed = [0, 0, 0];
  let notesOf = new Map<number, { x: number; y: number; size: number; turn: number }>();
  let byAfter = new Map<number, RedlineType>();

  /* ---- building ---- */
  function set() {
    types = [];
    let written = 0;
    const put = (b: number, a: number, edit: number) => {
      const g = b >= 0 ? B.glyphs[b] : A.glyphs[a];
      const size = b >= 0 ? S : A.size;
      types.push({ ch: g.ch, half: g.w / size / 2, mid: g.cjk ? 0.37 : 0.25, b, a, edit, rank: b < 0 ? written++ : 0, pass: 0 });
    };
    d.to.forEach((a, b) => put(b, a, a < 0 ? d.edits.findIndex((e) => e.kind !== 'swap' && b >= e.b0 && b < e.b1) : -1));
    d.edits.forEach((e, q) => { if (e.kind !== 'swap') for (let i = e.a0; i < e.a1; i++) put(-1, i, q); });
    let moved = 0;
    for (const q of types.filter((v) => v.a >= 0 && v.b >= 0).sort((p, r) => p.a - r.a)) {
      const p = B.glyphs[q.b], r = A.glyphs[q.a];
      q.rank = grown !== 1 || Math.hypot(p.x - r.x, p.y - r.y) > 0.5 || moved ? moved++ : 0;
      d.edits.forEach((e, i) => { if (e.kind === 'swap') { if (q.b >= e.b0 && q.b < e.b1) { q.pass = -1; q.edit = i; } else if (q.b >= e.c0 && q.b < e.c1) { q.pass = 1; q.edit = i; } } });
    }
    byAfter = new Map(types.filter((q) => q.b < 0).map((q) => [q.a, q]));
    notesOf = new Map(marks.flatMap((m) => m.notes.map((q) => [q.a, q] as const)));
  }

  /** The printed furniture of a proof: slug line, trim marks, a register cross. */
  function furnish(ctx: CanvasRenderingContext2D) {
    const [W, H] = sheet;
    const o = host.opts;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = ctx.fillStyle = o.ink;
    const left = ox, right = W - ox;
    const css = (frame[2] - frame[0]) / (host.width * 0.86); // units per CSS pixel
    let px = Math.max(29, 16 * css); // small stage, larger print
    const line = Math.max(2.4, 1.1 * css), y = headY;
    ctx.fillRect(left, y - px * 1.25, right - left, line);
    const plainFont = o.font.replace(/^((?:(?:normal|italic|oblique|bold|[1-9]\d\d)\s+)*)/, '');
    const slug = redlineCrop(o.slug, 60);
    ctx.font = fontAt(`600 ${plainFont}`, px);
    const wide = ctx.measureText(slug).width;
    if (wide > (right - left) * 0.8) { px *= ((right - left) * 0.8) / wide; ctx.font = fontAt(`600 ${plainFont}`, px); }
    if (px < 8 * css) return; // nobody could read it
    // Spread over the measure, as a running head is.
    const parts = slug.split(/\s{2,}/).filter(Boolean);
    parts.forEach((s, i) => {
      const w = ctx.measureText(s).width;
      ctx.fillText(s, parts.length < 2 ? left : left + (right - left - w) * (i / (parts.length - 1)), y);
    });
    ctx.lineWidth = Math.max(1.5, 0.9 * css);
    const m = 30, l = 34;
    ctx.beginPath();
    for (const [x, q, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
      ctx.moveTo(x, q + sy * 10);
      ctx.lineTo(x, q + sy * (10 + l));
      ctx.moveTo(x + sx * 10, q);
      ctx.lineTo(x + sx * (10 + l), q);
    }
    ctx.stroke();
  }

  const drawLetters = (ctx: CanvasRenderingContext2D, block: TextBlock) => {
    ctx.font = fontAt(host.opts.font, block.size);
    ctx.fontKerning = 'none';
    ctx.fillStyle = host.opts.ink;
    for (const g of block.glyphs) ctx.fillText(g.ch, ox + g.x, oy + g.y);
  };

  function layout(changed: ReadonlySet<string>): number {
    const o = host.opts;
    const { width: W, height: H } = host;
    const has = (...names: string[]) => changed.has('*') || names.some((q) => changed.has(q));
    host.needFont(o.font, o.before + o.after + o.slug + '國x');
    host.needFont(o.hand, o.after);
    if (has('font')) redlineForget();
    if (red?.color !== o.pencil) { red = new RedlineWax(o.pencil); version++; }
    const rgb = (c: string) => rgba(c).slice(0, 3).map((v) => v * 255);
    rgbInk = rgb(o.ink);
    rgbRed = rgb(o.pencil);

    d = redlineDiff(o.before, o.after);
    const planned = has('size', 'font', 'before', 'after', 'hand', 'neat', 'pressure', 'seed', 'view');
    if (planned) {
      const aspect = W / Math.max(1, H);
      const slant = Math.cos(0.04 + o.view * 0.98); // a page seen from the side has room for more lines
      const height = clamp(REDLINE_WIDE / aspect / slant, 420, 2600);
      const box = { font: o.font, width: REDLINE_WIDE, height: height * 0.93, max: Math.min(REDLINE_WIDE, height) * 0.42 };
      const first = redlineCrop(o.before, REDLINE_MAX), last = redlineCrop(o.after, REDLINE_MAX);
      // Set tight. Only when words have to be written between two lines do the lines stand further apart.
      const wide = [...first + last].some(isCjk);
      for (const leading of wide ? [1.26, 1.72] : [0.98, 1.5]) {
        [B, A] = redlineSetting(first, last, { ...box, leading, tracking: wide ? 0 : -0.028 });
        const line = (i: number) => B.glyphs[Math.min(i, B.glyphs.length - 1)]?.line ?? 0;
        if (!d.edits.some((e, i) => (e.kind === 'swap' ? line(e.b0) !== line(e.c0) : (e.kind === 'insert' || (e.kind === 'replace' && !redlineCase(d, i))) && line(e.b0) > 0))) break;
      }
      S = B.size;
      grown = A.size / S;
      const tall = Math.max(A.height, B.height);
      ox = 150;
      
      const inkRight = Math.max(200, ...[A, B].flatMap((b) => b.lines.map((l) => l.x + l.w)));
      // The sheet runs out of the picture on the right; its left edge stays in sight.
      sheet = [Math.max(REDLINE_WIDE, (height * slant * aspect) / 0.8) + ox * 2, Math.max(tall + 500, height * 1.16)];
      oy = 250 + (sheet[1] - tall - 500) * 0.36;
      // Room for the running head above anything written over the first line.
      const extra = Math.max(0, S * 0.8 + 170 - oy);
      oy += extra;
      sheet[1] += extra;
      const pen: RedlineHand = { width: S * (0.062 + 0.05 * o.pressure + 0.012 * (1 - o.neat)), pressure: o.pressure, neat: o.neat, seed: o.seed };
      marks = redlineMarks(d, B, { S, x: ox, y: oy, left: ox * 0.5, right: sheet[0] - ox * 0.5, hand: pen, handFont: o.hand, pace: redlinePace(d, o.neat) });
      queue = marks.flatMap((q, i) => q.strokes.map((s) => ({ s, mark: i })));
      girth = clamp(S * 0.115, 13, 30);

      const top = Math.min(...[A, B].map((b) => (b.lines[0]?.y ?? S) - b.size * 0.74));
      const foot = Math.max(...[A, B].map((b) => (b.lines[b.lines.length - 1]?.y ?? S) + b.size * 0.22));
      const notes = marks.flatMap((m) => m.notes);
      const head = Math.max(S * 0.1, oy + top - Math.min(1e6, ...notes.map((q) => q.y - q.size * 0.8)));
      frame = [ox, oy + top - head, ox + inkRight, oy + foot + S * 0.12];
      headY = Math.min(oy - 74, frame[1] - 26);
      const tail = B.lines[B.lines.length - 1];
      const foothold = oy + (tail?.y ?? S), beside = ox + (tail ? tail.x + tail.w : 0) + S * 0.32;
      // Beside the last line, or below it where that line fills the picture.
      taps = beside < frame[2] ? { x: Math.min(beside, sheet[0] - 60), y: foothold - S * 0.1 } : { x: frame[2] - S * 0.5, y: foothold + S * 0.3 };
      const end = A.lines[A.lines.length - 1];
      const low = oy + (end?.y ?? S) + A.size * 0.2;
      rest = { x: ox + REDLINE_WIDE * 0.42, y: Math.max(low + girth * 3, Math.min(frame[3] - S * 0.1, low + S * 0.55)), turn: -0.09 };
      set();
      version++;
    }
    if (planned || has('lamp')) {
      const eye = redlineCamera(frame, W / H, o.view, 0.89);
      const boxes = B.glyphs.map((g): [number, number, number, number] => [ox + g.x, oy + g.y - S * (g.cjk ? 0.86 : 0.7), ox + g.x + g.w, oy + g.y + S * 0.04]);
      grips = [];
      for (const m of [...marks.map((q) => q.strokes), []]) {
        const way = m.length ? m.flatMap((q) => [0, 0.5, 1].map((u) => { const i = Math.round(u * (q.n - 1)); return { x: q.x[i], y: q.y[i] }; })) : [taps];
        grips.push(redlineGrip(eye, way, boxes, lampAt().lamp, girth, grips[grips.length - 1]));
      }
    }
    // As many pixels as the picture will show, and no more.
    // The quality of the moment has no say in it: it changes without a new layout.
    const want = Math.min(2048 / Math.max(...sheet), (host.width * Math.max(host.dpr, Math.min(1.6, window.devicePixelRatio || 1)) * 1.15) / (frame[2] - frame[0]));
    if (planned || Math.abs(want - k) > 1e-6 || has('ink', 'slug')) {
      k = want;
      for (const l of [plain, type, live, dry]) { l.canvas.width = Math.max(1, Math.round(sheet[0] * k)); l.canvas.height = Math.max(1, Math.round(sheet[1] * k)); }
      furnish(plain.ctx);
      type.ctx.setTransform(1, 0, 0, 1, 0, 0);
      type.ctx.clearRect(0, 0, type.canvas.width, type.canvas.height);
      type.ctx.drawImage(plain.canvas, 0, 0);
      type.ctx.setTransform(k, 0, 0, k, 0, 0);
      drawLetters(type.ctx, B);
      scene.under.send(type.canvas); // the next proof still has all the mistakes
      typeKey = waxKey = dryKey = liveKey = '';
    }
    if (planned) {
      const m = measurer(o.font, A.size).measureText('國x');
      const high = A.size * 1.3, base = (high + m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2;
      copy.replaceChildren(...A.lines.map((l) => {
        const line = document.createElement('span');
        const run = A.glyphs.slice(l.from, l.to);
        // A copied sentence is one line of text: a Latin line ends in a space.
        line.textContent = run.map((g, i) => (i && d.spaced[l.from + i] ? ' ' : '') + g.ch).join('') + (d.spaced[l.to] ? ' ' : '');
        line.style.cssText = `position:absolute;left:${(ox + l.x).toFixed(1)}px;top:${(oy + l.y - base).toFixed(1)}px;font:${fontAt(o.font, A.size).replace(`${A.size}px `, `${A.size}px/${high}px `)};letter-spacing:${isCjk(run[0]?.ch ?? '') ? 0 : -0.028}em;`;
        return line;
      }));
    }
    return Math.max(1, types.filter((q) => q.a >= 0 && q.b >= 0).length);
  }

  /* ---- drawing ---- */
  /** Where one letter is at time t: origin of its box, size in em, turn. */
  function pose(q: RedlineType, t: number) {
    const s = host.score;
    if (q.b >= 0 && q.a >= 0) {
      const p = B.glyphs[q.b], r = A.glyphs[q.a];
      const u = at(s, 'reflow', t, q.rank);
      const hop = q.pass ? Math.sin(Math.PI * clamp(u)) * S * 0.36 * q.pass : 0;
      return { x: mix(p.x, r.x, u), y: mix(p.y, r.y, u) - hop, size: S * mix(1, grown, u), flat: 1, turn: q.pass ? Math.sin(2 * Math.PI * clamp(u)) * 0.12 * q.pass : 0, seen: 1 };
    }
    if (q.b >= 0) {
      const p = B.glyphs[q.b];
      const u = at(s, 'clear', t, q.edit);
      // Pressed flat into the line that crossed it out.
      return { x: p.x, y: p.y, size: S, flat: 1 - 0.97 * smooth(0, 0.62, u), turn: 0, seen: 1 - smooth(0.42, 0.6, u) };
    }
    const r = A.glyphs[q.a];
    const n = notesOf.get(q.a);
    const u = clamp(at(s, 'drop', t, q.rank), -1, 1);
    if (!n) return { x: r.x, y: r.y, size: A.size, flat: 1, turn: 0, seen: u > 0.5 ? 1 : 0 };
    const lead = u > 0 ? 1 - (1 - u) ** 2 : u; // over its place first, then down into it
    return { x: mix(n.x - ox, r.x, lead), y: mix(n.y - oy, r.y, u), size: mix(n.size, A.size, u), flat: 1, turn: mix(n.turn, 0, clamp(u)), seen: smooth(0.42, 0.86, u) };
  }

  /** The part of the sheet where letters and marks can be, in canvas pixels. The rest never changes. */
  function field(): [number, number, number, number] {
    const m = S * 0.7, { width, height } = live.canvas;
    const l = clamp(Math.floor((Math.min(frame[0], ox * 0.5) - m) * k), 0, width - 1), u = clamp(Math.floor((frame[1] - m) * k), 0, height - 1);
    return [l, u, clamp(Math.ceil((frame[2] + m) * k), l + 1, width) - l, clamp(Math.ceil((frame[3] + m) * k), u + 1, height) - u];
  }

  /** Draw the headline only when a letter has moved since the last time. */
  function setType(t: number, still: boolean) {
    const s = host.score;
    const open = 1 / 48; // a 180° shutter at 24 frames per second
    let key = `${version}|${still}`;
    const list = types.map((q) => {
      const p = pose(q, t);
      const v0 = pose(q, t - open / 2), v1 = pose(q, t + open / 2);
      const wet = q.b < 0 ? 1 - clamp(at(s, 'drop', t, q.rank) - 1) : 0;
      const dx = v1.x - v0.x, dy = v1.y - v0.y;
      key += `|${p.x.toFixed(2)},${p.y.toFixed(2)},${p.size.toFixed(2)},${p.flat.toFixed(3)},${p.turn.toFixed(4)},${p.seen.toFixed(3)},${wet.toFixed(3)},${dx.toFixed(1)},${dy.toFixed(1)}`;
      return { q, p, dx, dy, wet };
    });
    if (key === typeKey) return;
    const box = typeKey ? field() : undefined;
    typeKey = key;
    const { ctx, canvas } = type;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    const [l, u, w, h] = box ?? [0, 0, canvas.width, canvas.height];
    ctx.clearRect(l, u, w, h);
    ctx.drawImage(plain.canvas, l, u, w, h, l, u, w, h);
    ctx.font = fontAt(host.opts.font, 100);
    ctx.fontKerning = 'none';
    for (const { q, p, dx, dy, wet } of list) {
      if (p.seen <= 0.002) continue;
      const far = Math.hypot(dx, dy);
      const n = far < S * 0.012 ? 1 : clamp(Math.ceil(far / (still ? 1.6 : 4)), 3, still ? 24 : 9);
      ctx.fillStyle = `rgb(${rgbInk.map((v, i) => Math.round(mix(v, rgbRed[i], wet))).join(',')})`;
      // Dense enough to stay black where all exposures overlap, thin where the letter only passed by.
      ctx.globalAlpha = n > 1 ? (1 - 0.004 ** (1 / n)) * p.seen : p.seen;
      const f = p.size / 100;
      const c = Math.cos(p.turn) * f * k, z = Math.sin(p.turn) * f * k;
      const cx = p.x + q.half * p.size, cy = p.y - q.mid * p.size;
      for (let i = 0; i < n; i++) {
        const u = n > 1 ? i / (n - 1) - 0.5 : 0;
        ctx.setTransform(c, z, -z * p.flat, c * p.flat, (ox + cx + dx * u) * k, (oy + cy + dy * u) * k);
        ctx.fillText(q.ch, -q.half * 100, q.mid * 100);
      }
    }
    ctx.globalAlpha = 1;
    scene.print.send(canvas, box);
  }

  /** A stroke at progress `u` of its mark. */
  const strokeEnd = (s: RedlineStroke, u: number) => redlineReach(s, (u - s.from) / Math.max(1e-6, s.to - s.from));

  function setWax(t: number, quality: number) {
    const s = host.score;
    const E = marks.length;
    const P = Math.min(at(s, 'pen', t), E);
    const clearing = marks.map((_, i) => at(s, 'clear', t, i));
    const drops = [...byAfter.values()].map((q) => at(s, 'drop', t, q.rank));
    const cleared = clearing.some((v) => v > 0);
    const over = cleared && clearing.every((v) => v >= 1) && drops.every((v) => v >= 1);
    const key = `${version}|${k}|${over ? 'none' : cleared ? `${clearing.map((v) => v.toFixed(4))}|${drops.map((v) => v.toFixed(4))}` : P.toFixed(5)}`;
    if (key === waxKey) return;
    waxKey = key;
    const { ctx, canvas } = live;
    let box: number[] | undefined;
    if (!cleared) {
      let full = 0;
      while (full < queue.length && P >= queue[full].mark + queue[full].s.to - 1e-9) full++;
      const now = `${version}|${canvas.width}`;
      if (now !== dryKey || full < dried) {
        dry.ctx.setTransform(1, 0, 0, 1, 0, 0);
        dry.ctx.clearRect(0, 0, dry.canvas.width, dry.canvas.height);
        dryKey = now;
        dried = 0;
      }
      dry.ctx.setTransform(k, 0, 0, k, 0, 0);
      while (dried < full) redlineInk(dry.ctx, queue[dried++].s, red, REDLINE_GRAIN);
      const last = queue[full];
      // Between two frames of one stroke nothing changes outside it.
      const same = `${now}|${full}`;
      if (same === liveKey && last) {
        let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0;
        for (let i = 0; i < last.s.n; i++) { x0 = Math.min(x0, last.s.x[i]); x1 = Math.max(x1, last.s.x[i]); y0 = Math.min(y0, last.s.y[i]); y1 = Math.max(y1, last.s.y[i]); }
        const rim = girth * 2;
        const l = clamp(Math.floor((x0 - rim) * k), 0, canvas.width), u = clamp(Math.floor((y0 - rim) * k), 0, canvas.height);
        const w = clamp(Math.ceil((x1 + rim) * k), 0, canvas.width) - l, h = clamp(Math.ceil((y1 + rim) * k), 0, canvas.height) - u;
        if (w > 0 && h > 0) box = [l, u, w, h];
      }
      liveKey = same;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const [l, u, w, h] = box ?? [0, 0, canvas.width, canvas.height];
      ctx.clearRect(l, u, w, h);
      if (full) ctx.drawImage(dry.canvas, l, u, w, h, l, u, w, h);
      ctx.setTransform(k, 0, 0, k, 0, 0);
      if (last && P > last.mark + last.s.from) redlineInk(ctx, last.s, red, REDLINE_GRAIN, { to: strokeEnd(last.s, P - last.mark) });
    } else {
      if (liveKey === 'cleared') box = field();
      liveKey = 'cleared';
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(...(box ?? [0, 0, canvas.width, canvas.height]) as [number, number, number, number]);
    }
    if (cleared && !over) {
      ctx.setTransform(k, 0, 0, k, 0, 0);
      const rich = quality > 0.6;
      marks.forEach((m, i) => {
        const c = clearing[i];
        for (const q of m.strokes) {
          if (q.glyph < 0) {
            // Pulled out from the tail, like a thread.
            redlineInk(ctx, q, red, REDLINE_GRAIN, { from: smooth(0.1, 1, c) * (q.n - 1), fade: smooth(0.5, 1, c) * 0.6, rich });
            continue;
          }
          const n = m.notes[q.glyph];
          const letter = byAfter.get(n.a);
          const u = letter ? at(s, 'drop', t, letter.rank) : c;
          const fade = smooth(0.5, 0.95, u);
          if (fade >= 1) continue;
          const p = letter ? pose(letter, t) : null;
          if (p && letter) {
            const g = p.size / n.size;
            ctx.save();
            ctx.translate(ox + p.x, oy + p.y);
            ctx.rotate(p.turn - n.turn);
            ctx.scale(g, g);
            ctx.translate(-n.x, -n.y);
            redlineInk(ctx, q, red, REDLINE_GRAIN, { fade, rich });
            ctx.restore();
          } else redlineInk(ctx, q, red, REDLINE_GRAIN, { fade, rich });
        }
      });
    }
    scene.wax.send(canvas, box);
  }

  /** Where the point is: on the paper while it draws, in the air between marks. `lift` counts in ems. */
  function tip(t: number): { x: number; y: number; lift: number } {
    const keys = host.score.tracks.pen.keys;
    const E = marks.length;
    const P = at(host.score, 'pen', t);
    const start = (q: RedlineStroke) => ({ x: q.x[0], y: q.y[0] });
    const stop = (q: RedlineStroke) => ({ x: q.x[q.n - 1], y: q.y[q.n - 1] });
    const fly = (a: { x: number; y: number }, b: { x: number; y: number }, u: number, high: number) => {
      const e = redlineEase(u);
      const far = Math.hypot(b.x - a.x, b.y - a.y) / S;
      return { x: mix(a.x, b.x, e), y: mix(a.y, b.y, e), lift: Math.min(1, far * 0.4 + 0.08) * high * Math.sin(Math.PI * clamp(u)) ** 0.8 };
    };
    const lastOf = (i: number) => { while (i > 0 && !marks[i].strokes.length) i--; return marks[i]?.strokes ?? []; };
    const i = Math.min(E, Math.floor(P + 1e-9));
    const u = P - i;
    if (i >= E) {
      // Over to the free side of the line, and two taps: go on, set it.
      const from = E ? lastOf(E - 1) : [];
      const a = from.length ? stop(from[from.length - 1]) : taps;
      const [one, two] = REDLINE_TAPS;
      if (u <= one) {
        const f = fly(a, taps, u / (one * 0.8), 0.8);
        return { x: f.x, y: f.y, lift: u <= 1e-6 ? 0 : Math.max(f.lift, 0.42 * smooth(0.3, 0.72, u / one)) * (1 - smooth(0.78, 1, u / one)) };
      }
      const v = u <= two ? (u - one) / (two - one) : (u - two) / (1 - two);
      return { ...taps, lift: u <= two ? 0.3 * Math.sin(Math.PI * v) : 0.16 * smooth(0, 1, v) };
    }
    const list = marks[i].strokes;
    if (!list.length) return { ...taps, lift: 0.4 };
    if (u > 1e-6) {
      const n = list.findIndex((q) => u <= q.to);
      const q = list[n < 0 ? list.length - 1 : n];
      if (u >= q.from) {
        const e = strokeEnd(q, u);
        const m = Math.min(q.n - 2, Math.floor(e));
        return { x: mix(q.x[m], q.x[m + 1], e - m), y: mix(q.y[m], q.y[m + 1], e - m), lift: 0 };
      }
      const p = list[n - 1];
      if (!p) return { ...start(q), lift: 0 };
      return fly(stop(p), start(q), (u - p.to) / Math.max(1e-6, q.from - p.to), 0.4);
    }
    const [t0, t1] = redlineWhen(keys, i);
    const to = start(list[0]);
    // The first time it comes straight in along its own barrel, waits a moment above the place, and goes down.
    if (i === 0) return { ...to, lift: 0.22 * (1 - smooth(t1 - 0.2, t1, t)) };
    const from = lastOf(i - 1);
    const a = from.length ? stop(from[from.length - 1]) : to;
    const span = t1 - t0;
    const v = (t - t0) / Math.max(1e-6, span);
    if (span > 0.45) {
      // Thinking: get there early, hang over the word, then commit.
      const f = fly(a, { x: to.x + S * 0.04, y: to.y - S * 0.05 }, v / 0.55, 0.7);
      const land = smooth(0.78, 1, v);
      return { x: f.x - S * 0.04 * land, y: f.y + S * 0.05 * land, lift: Math.max(f.lift, (0.17 + 0.05 * Math.sin(v * 14)) * smooth(0.25, 0.5, v)) * (1 - land) };
    }
    return fly(a, to, v, 0.7);
  }

  /** The way the pencil is held; it changes on the way from one correction to the next. */
  function grip(t: number): RedlineGrip {
    const E = marks.length;
    const P = at(host.score, 'pen', t);
    const i = Math.min(E, Math.floor(P + 1e-9)), u = P - i;
    const b = grips[i], a = grips[i - 1] ?? b;
    let v = 1;
    if (i >= E) v = u / 0.45;
    else if (u <= 1e-6) { const [t0, t1] = redlineWhen(host.score.tracks.pen.keys, i); v = (t - t0) / Math.max(1e-6, (t1 - t0) * 0.8); }
    const e = redlineEase(v);
    return { turn: mix(a.turn, b.turn, e), rise: mix(a.rise, b.rise, e) };
  }

  /** The pencil in space: its point, and the way its barrel goes from there. */
  function hold(t: number): { p: Vec3; dir: Vec3 } {
    const s = host.score, o = host.opts;
    const q = tip(t);
    // Fingers move the point; the barrel rests in the hand, which follows more slowly.
    let px = 0, py = 0, w = 0;
    for (let i = -3; i <= 3; i++) { const h = tip(t + i * 0.055), f = 4 - Math.abs(i); px += h.x * f; py += h.y * f; w += f; }
    const g = grip(t);
    const turn = g.turn + clamp((q.x - px / w) / S, -1, 1) * 0.1 + clamp((q.y - py / w) / S, -1, 1) * 0.16 + noise1(t * 1.7, o.seed + 3) * 0.03;
    const rise = g.rise + q.lift * 0.1 + noise1(t * 1.3, o.seed + 5) * 0.03;
    const e = at(s, 'hand', t), l = at(s, 'lay', t), away = 1 - e;
    // Put down: the end sinks first, the point follows, the barrel comes to lie on one of its faces.
    const sink = smooth(0, 1, l);
    const x = mix(q.x, rest.x, redlineEase(l)), y = mix(q.y, rest.y, redlineEase(l));
    const high = mix(q.lift * S, girth * 0.93, l) + Math.sin(Math.PI * clamp(l)) * S * 0.34;
    const el = mix(rise, 0, sink) + away * 0.1, tu = mix(turn, rest.turn, sink);
    const dir: Vec3 = [Math.cos(el) * Math.cos(tu), Math.cos(el) * Math.sin(tu), Math.sin(el)];
    const far = away * REDLINE_WIDE * 1.15;
    return { p: [x + dir[0] * far, y + dir[1] * far, high + dir[2] * far + away * S * 0.2], dir };
  }

  /** One lamp, standing off the page; and the place it is turned to. */
  function lampAt(): { lamp: Vec3; aim: Vec3 } {
    const angle = (host.opts.lamp * Math.PI) / 180;
    const aim: Vec3 = [(frame[0] + frame[2]) / 2 + Math.cos(angle) * 110, (frame[1] + frame[3]) / 2 + Math.sin(angle) * 60, 0];
    const away = Math.max(1150, (frame[3] - frame[1]) * 1.25, (frame[2] - frame[0]) * 1.1);
    return { lamp: [aim[0] + Math.cos(angle) * away, aim[1] + Math.sin(angle) * away, away * 0.92], aim };
  }

  /** Where the leaving sheet has got to: pulled away to the left, turning round the hand that holds it. */
  const slide = (v: number): Vec3 => [-v * sheet[0] * 1.75, v * sheet[1] * 0.42, -0.3 * v];

  /** Lay the invisible text exactly over the photographed one. */
  function register(c: RedlineCamera) {
    const { width: W, height: H } = host;
    const row = (a: Vec3, z: number): Vec3 => [a[0] * z, a[1] * z, -(a[0] * c.eye[0] + a[1] * c.eye[1] + a[2] * c.eye[2]) * z];
    const w = row(c.fwd, 1), r = row(c.right, 1 / (c.tan * c.aspect)), u = row(c.up, 1 / c.tan);
    const m = [0, 1, 2].map((i) => [((w[i] + r[i]) * W) / 2 / w[2], ((w[i] - u[i]) * H) / 2 / w[2], 0, w[i] / w[2]]);
    copy.style.transform = `matrix3d(${[...m[0], ...m[1], 0, 0, 1, 0, ...m[2]].map((v) => +v.toFixed(9)).join(',')})`;
  }

  return {
    layout,
    draw({ t, still, quality }) {
      const s = host.score, o = host.opts;
      setType(t, still);
      setWax(t, quality);
      const cam = at(s, 'camera', t);
      const c = redlineCamera(frame, host.width / host.height, o.view, 0.89 + 0.035 * cam, cam);
      register(c);
      const open = 1 / 72; // shorter than the type's shutter: the point has to stay readable
      const one = hold(t - open / 2), two = hold(t + open / 2);
      const shown = at(s, 'hand', t) > 0.002 || at(s, 'hand', t + open / 2) > 0.002;
      // The focus puller stays with the pencil's point, a little late, and never leaves the type.
      let fx = 0, fy = 0;
      for (let i = 0; i < 5; i++) { const q = tip(t - i * 0.07); fx += q.x / 5; fy += q.y / 5; }
      const l = at(s, 'lay', t), my = (frame[1] + frame[3]) / 2;
      const sharp: Vec3 = [mix(fx, (frame[0] + frame[2]) / 2, 0.5), mix(mix(my, fy, 0.55 * at(s, 'hand', t)), mix(my, oy + (A.lines[A.lines.length - 1]?.y ?? S), 0.4), clamp(l)), 0];
      const pull = at(s, 'pull', t), drag = smooth(0, 0.45, pull);
      const from = slide(at(s, 'pull', t - open / 2)), to = slide(at(s, 'pull', t + open / 2)), here = slide(pull);
      scene.draw({
        camera: c, sharp, lens: o.focus * redlineProject(c, sharp)[2] * 0.016,
        pull: here, rush: [to[0] - from[0], to[1] - from[1], to[2] - from[2]], lift: 46 * smooth(0, 0.1, Math.abs(pull)),
        next: [REDLINE_PILE[0] * (1 - drag), REDLINE_PILE[1] * (1 - drag), REDLINE_PILE[2] * (1 - drag)],
        waxed: !waxKey.endsWith('|none'), ...lampAt(),
        paper: o.paper, desk: o.desk, red: o.pencil,
        tip: [one.p, two.p], dir: [one.dir, two.dir], girth: shown ? girth : 0, reach: Math.max(girth * 60, Math.hypot(frame[2] - frame[0], frame[3] - frame[1]) * 1.4), still, quality,
      }, sheet);
    },
    dispose: () => scene.dispose(),
  };
}

const redline = define({
  id: 'redline',
  params,
  score,
  mount,
  poster: 0.66, // marked up, the pencil about to tap
  ratio: 0.625,
  least: (w, h) => Math.min(0.8, Math.sqrt(160000 / (w * h))), // a slow device draws fewer samples before it loses the small print
  say: (o) => redlineCrop(o.after, REDLINE_MAX).replace(/\s+/g, ' ').trim(),
});

export type RedlineOptions = NonNullable<Parameters<typeof redline>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { redline };
