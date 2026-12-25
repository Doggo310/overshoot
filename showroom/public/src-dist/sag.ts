/**
 * 下墜  Sag
 * 鑄鐵字一個個掉在橡皮筋上；最後落下一顆小白球，全部再沉一公分。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { sag } from './sag';
 *   const piece = sag('#stage', { text: 'HEAVY' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 sag.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={sag} style={{ height: 480 }} />，選項寫成屬性。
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
 * 軌道　drop 落下、ball 最後一個、give 再沉一點、pluck 拉下一端、snap 彈開、hum 餘振、camera 鏡頭側移
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 四到六個粗體字最好看。字會照面積分重量，直幅時短字會自動拆成兩行，每行一條橡皮筋。
 * · 怎麼掉都會排回原本的字序；換隨機種子，落下的節奏和角度會不同。
 * · 「最後落下的」選白色細體時，最後一個字會變細、變輕，最後才掉下來。
 * · 牆面可以設成透明，影子會留著，疊在別的畫面上用。
 *
 * 選項
 *   text         'HEAVY'               文字，最多 40 字          文字：可換行，每行一條橡皮筋；留空就只有橡皮筋
 *   font         字重與字體名稱                                  字體
 *                '900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   iron         '#0a0a0a'             顏色                      鑄鐵顏色
 *   rubber       '#f0240a'             顏色                      橡皮筋顏色
 *   ground       '#f4f4f2'             顏色或 'transparent'      牆面：設成透明時影子會留著
 *   last         'ball'                ball | letter | none      最後落下的
 *   order        'left'                left | right | middle     落下順序
 *   size         1                     0.45–1.1 ×                字的大小
 *   sag          1                     0.35–1.35 ×               鬆緊：低：繃得緊；高：垂得深
 *   gravity      1                     0.35–1.8 g                重力：低的時候像慢動作
 *   bounce       0.5                   0–1                       回彈：落下後還要晃多久
 *   depth        1                     0.15–1.6 ×                鐵的厚度
 *   light        -38                   -70–70 °                  主燈方向：負值從左邊來；影子往反方向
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

/* ============================================================================ pieces/sag/score */

/** When each letter is let go: pairs and rests, never a drum machine. */
function sagBeats(n: number, seed: number): number[] {
  const gaps = [0.85, 0.62, 0.3, 0.8, 0.34, 0.6, 0.26, 0.5], out = [0];
  for (let i = 1; i < n; i++) out.push(out[i - 1] + gaps[(i - 1 + (seed - 1) * 3) % gaps.length]);
  // Many letters come as a shower: the whole word has to be there in good time.
  const most = Math.min(2.25, 0.5 + n * 0.4), last = out[n - 1] || 1, by = last > most ? most / last : 1;
  return out.map((t) => t * by);
}

function sagScore(o: { last: string; seed: number }, units: number): Score {
  const beats = sagBeats(Math.max(1, units), o.seed), all = beats[beats.length - 1];
  const tail = o.last === 'none' ? all : all + 1.35, sink = tail + 1.05, hold = (o.last === 'none' ? all + 3.2 : sink + 2.6), let_go = hold + 0.42, end = hold + 1.24;
  /* it yields, catches, and yields again */
  const deep = o.last === 'none' ? 0 : 1, drops: Key[] = [];
  beats.forEach((t, i) => drops.push({ t, v: i + 1, e: 'hold' }));
  if (o.last === 'letter' && units > 1) drops[units - 1].t = tail;
  return {
    tracks: {
      drop: { label: '落下', count: 1, keys: drops },
      ball: { label: '最後一個', count: 1, keys: [{ t: tail - 0.01, v: 0, e: 'hold' }, { t: tail, v: o.last === 'ball' ? 1 : 0 }] },
      give: { label: '再沉一點', count: 1, keys: [{ t: sink, v: 0, e: [0.45, 0, 0.35, 1] }, { t: sink + 0.8, v: deep * 0.7, e: 'linear' }, { t: sink + 0.98, v: deep * 0.73, e: [0.5, 0, 0.3, 1] }, { t: sink + 1.6, v: deep }] },
      pluck: { label: '拉下一端', count: 1, keys: [{ t: hold, v: 0, e: [0.4, 0, 0.3, 1] }, { t: let_go - 0.05, v: 1, e: 'linear' }, { t: let_go, v: 1.02, e: [0.3, 0, 0.6, 1] }, { t: let_go + 0.05, v: 0 }] },
      snap: { label: '彈開', count: 1, keys: [{ t: let_go, v: 0, e: 'linear' }, { t: let_go + 0.46, v: 1 }] },
      hum: { label: '餘振', count: 1, keys: [{ t: 0, v: 0.35, e: curves.settle }, { t: 0.16, v: 0.1, e: 'hold' }, { t: 0.2, v: 0, e: 'hold' }, { t: sink, v: 0, e: curves.swing }, { t: sink + 0.55, v: 0.16 * deep, e: 'linear' }, { t: sink + 1.2, v: 0.16 * deep, e: curves.settle }, { t: sink + 1.7, v: 0, e: 'hold' }, { t: let_go + 0.22, v: 0, e: curves.snap }, { t: let_go + 0.5, v: 1, e: curves.settle }, { t: end, v: 0.35 }] },
      camera: { label: '鏡頭側移', count: 1, keys: [{ t: 0, v: -0.7, e: curves.swing }, { t: sink, v: 0.35, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: end, v: -0.7 }] },
    },
    marks: [{ t: 0.12, label: '第一個' }, { t: all + 0.25, label: '最後一個字' }, { t: tail + 0.3, label: '輕的' }, { t: sink, label: '沉下去' }, { t: let_go, label: '放手' }],
    hold,
    end,
  };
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

/* ========================================================================== pieces/sag/shaders */

/* Everything is drawn through one long lens with its axis well above the picture: fronts keep their true shape, and
   depth only moves them away from the vanishing point. A plane at depth z is therefore a scale and a shift. */

/** Iron: fine sand-cast grain. Slope of the surface in rg, height in b, larger clouds in a. Repeats. */
const sagCastFrag = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
float rnd(vec2 p, float n) { p = mod(p, n); return fract(sin(dot(p, vec2(127.1, 311.7)) + n * 1.7) * 43758.5453); }
float cell(vec2 p, float n) {
  p *= n; vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rnd(i, n), rnd(i + vec2(1.0, 0.0), n), f.x), mix(rnd(i + vec2(0.0, 1.0), n), rnd(i + vec2(1.0, 1.0), n), f.x), f.y);
}
float tall(vec2 p) {
  float pits = smoothstep(0.80, 0.95, cell(p, 47.0));
  return cell(p, 113.0) * 0.55 + cell(p, 67.0) * 0.42 + cell(p, 23.0) * 0.10 - pits * 0.6;
}
void main() {
  float e = 1.0 / 256.0, h = tall(uv);
  vec2 g = vec2(tall(uv + vec2(e, 0.0)) - h, tall(uv + vec2(0.0, e)) - h);
  o = vec4(clamp(g * 1.6 + 0.5, 0.0, 1.0), clamp(h * 0.8 + 0.1, 0.0, 1.0), cell(uv, 5.0) * 0.55 + cell(uv, 11.0) * 0.45);
}`;

/** One quad per letter. \`rect\` is already in the picture; the rest travels to the fragment as it is. */
const sagIronVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 rect;
layout(location = 2) in vec4 pose;     // place, angle, size of an em
layout(location = 3) in vec4 rush;     // speed, turning speed, 1 = the light one
layout(location = 4) in vec4 tile;     // corner of its tile in the atlas, size, in cells
layout(location = 5) in vec4 cell;     // centre of mass in the tile, cells per em, a number of its own
uniform float wide;
out vec2 P;
out vec4 at;
out vec4 go;
out vec4 box;
out vec4 mid;
void main() {
  P = mix(rect.xy, rect.zw, corner);
  at = pose; go = rush; box = tile; mid = cell;
  gl_Position = vec4(P.x * 2.0 / wide, P.y * 2.0, 0.0, 1.0);
}`;

const sagField = `
uniform sampler2D atlas;
uniform vec2 atlasSize;
/** Distance to the outline and its slope, in em. */
vec3 feel(vec2 l, vec4 box, vec4 mid) {
  vec2 c = mid.xy + vec2(l.x, -l.y) * mid.z, q = clamp(c, vec2(0.75), box.zw - 0.75);
  vec3 s = textureLod(atlas, (box.xy + q) / atlasSize, 0.0).xyz;
  return vec3(s.x + length(c - q) / mid.z, s.y, s.z);
}
`;

/** Letters into the small map: what the lamp and the sky do not reach. */
const sagIronShadeFrag = `#version 300 es
precision highp float;
in vec2 P;
in vec4 at;
in vec4 go;
in vec4 box;
in vec4 mid;
uniform vec3 front, back;              // scale and shift of the plane of the fronts, of the backs
uniform float soft;
out vec4 o;
${sagField}
void main() {
  float c = cos(at.z), s = sin(at.z);
  vec2 a = (P - front.yz) / front.x - at.xy, b = (P - back.yz) / back.x - at.xy;
  a = vec2(c * a.x + s * a.y, c * a.y - s * a.x) / at.w; b = vec2(c * b.x + s * b.y, c * b.y - s * b.x) / at.w;
  float len = max(length(b - a), 1e-4), t = 0.0, near_ = 9.0;
  for (int i = 0; i < 6; i++) {
    float d = feel(mix(a, b, min(t, 1.0)), box, mid).x;
    near_ = min(near_, d);
    if (d < 0.004 || t >= 1.0) break;
    t += max(d, 0.01) / len;
  }
  o = vec4(clamp(0.5 - near_ * at.w / soft, 0.0, 1.0));
}`;

/** Soft in both directions, one after the other. */
const sagBlurFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform vec2 way;
out vec4 o;
void main() {
  vec4 s = textureLod(src, uv, 0.0) * 0.2;
  s += (textureLod(src, uv + way * 1.4, 0.0) + textureLod(src, uv - way * 1.4, 0.0)) * 0.18;
  s += (textureLod(src, uv + way * 3.3, 0.0) + textureLod(src, uv - way * 3.3, 0.0)) * 0.13;
  s += (textureLod(src, uv + way * 5.2, 0.0) + textureLod(src, uv - way * 5.2, 0.0)) * 0.065;
  s += (textureLod(src, uv + way * 7.2, 0.0) + textureLod(src, uv - way * 7.2, 0.0)) * 0.025;
  o = s;
}`;

/** The wall behind: one lamp, so letters and band make a single shadow. */
const sagWallFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D pool;
uniform vec3 ground;
uniform float wide, bare;
uniform vec2 lamp;
out vec4 o;
${glslKit}
void main() {
  vec4 s = textureLod(pool, uv, 0.0);
  vec2 p = vec2((uv.x - 0.5) * wide, uv.y - 0.5);
  float fall = 1.0 - 0.05 * smoothstep(0.7, 2.4, length(p - lamp));
  float iron = smoothstep(0.0, 1.0, s.x), rubber = smoothstep(0.0, 1.0, s.y) * 0.80, one = max(iron, rubber) + 0.10 * iron * rubber;
  vec3 lit = vec3(1.0 - one * 0.32);
  if (bare > 0.5) {
    float least = min(lit.x, min(lit.y, lit.z));
    o = vec4(lit - least, 1.0 - least);
    return;
  }
  o = vec4(ground * fall * lit + dither(gl_FragCoord.xy), 1.0);
}`;

/** Letters: true fronts, sides found by walking through the thickness, an open shutter for whatever flies. */
const sagIronFrag = `#version 300 es
precision highp float;
in vec2 P;
in vec4 at;
in vec4 go;
in vec4 box;
in vec4 mid;
uniform vec3 front, back;
uniform sampler2D grit, shade;
uniform vec3 iron, light_, red, lampAt, lampWay;
uniform float pixel, open_, wide, rough, grainAt;
uniform int shots;
out vec4 o;
${glslKit}
${sagField}
float hum(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
const vec3 cold = vec3(0.80, 0.91, 1.0);
/** Raw iron from the sand: almost no colour of its own. A long soft box rakes across the fronts, a cold one hangs above. */
vec3 metal(vec3 N, vec3 p, vec3 own, float gloss, float clear_) {
  vec3 L = normalize(lampAt - p), H = normalize(L + vec3(0.0, 0.12, 1.0));
  float nl = max(dot(N, L), 0.0), nh = max(dot(N, H), 0.0);
  float broad = pow(nh, 7.0) * nl, near_ = 2.4 / max(dot(lampAt - p, lampAt - p), 0.5);
  float up = max(N.y, 0.0), tight = pow(nh, 46.0) * nl;
  return own * (nl * 1.45 + 0.12 + 0.45 * up * clear_) + (vec3(broad * 0.05 + tight * 0.10) * near_ + cold * up * up * (0.03 + 0.30 * clear_)) * gloss;
}
void main() {
  int n = open_ > 0.0 && length(go.xy) + abs(go.z) * 0.2 > 0.0 ? shots : 1;
  float slot = open_ / float(n), px = pixel / at.w;
  vec3 own = mix(iron, light_, go.w);
  float gloss = mix(1.0, 0.35, go.w), lod = max(0.0, log2(256.0 * 1.7 * px));
  vec4 around = textureLod(shade, vec2(P.x / wide, P.y) + 0.5, 0.0);
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 10; i++) {
    if (i >= n) break;
    float tau = n > 1 ? (float(i) + 0.5) * slot - open_ * 0.5 + (hum(gl_FragCoord.xy) - 0.5) * slot * 0.6 : 0.0;
    float a = at.z + go.z * tau, c = cos(a), s = sin(a);
    vec2 pf = (P - front.yz) / front.x, pb = (P - back.yz) / back.x, m = at.xy + go.xy * tau;
    vec2 f = pf - m, b = pb - m;
    vec2 run = (go.xy + vec2(-f.y, f.x) * go.z) * slot;
    f = vec2(c * f.x + s * f.y, c * f.y - s * f.x) / at.w;
    b = vec2(c * b.x + s * b.y, c * b.y - s * b.x) / at.w;
    run = vec2(c * run.x + s * run.y, c * run.y - s * run.x) / at.w;
    vec3 d = feel(f, box, mid);
    vec2 g = d.yz / max(length(d.yz), 1e-4);
    float w = px + abs(dot(g, run)), face = clamp(0.5 - d.x / w, 0.0, 1.0);
    vec3 col = vec3(0.0);
    float all = face;
    if (face > 0.0) {
      vec4 t = textureLod(grit, f * 1.7 + mid.w, lod), cloud = textureLod(grit, f * 0.33 + mid.w * 1.7, 0.0);
      float pale_ = clamp(dot(own, vec3(0.3333)) * 4.0, 0.0, 1.0);             // on light metal the same grain would look like stone
      t = mix(t, vec4(0.5), 0.6 * pale_);
      vec2 bump = (t.xy - 0.5) * 0.62 * grainAt;
      /* the corner of a casting is worn round, by a hair, and not everywhere */
      float sharp = px / (px + length(run) * 1.5), nick = smoothstep(0.42, 0.72, cloud.w + (t.w - 0.5) * 0.5);
      float worn = smoothstep(-0.009 - 0.005 * nick, -0.001, d.x) * (0.45 + 0.55 * nick) * sharp;
      vec2 tip = bump + g * worn;
      vec3 N = normalize(vec3(c * tip.x - s * tip.y, s * tip.x + c * tip.y, 1.0));
      float hollow = 0.62 + 0.76 * t.z, stain = 0.72 + 0.56 * cloud.w;
      col = metal(N, vec3(pf, 0.0), own * hollow * stain, gloss * stain * hollow * (0.8 + worn * 0.8), 0.25 + 0.5 * worn) * face;
      /* no casting is flat: every face holds a piece of the soft box, and it slides across when the letter leans */
      vec2 key = normalize(lampAt.xy);
      float u = dot(vec2(c * f.x - s * f.y, s * f.x + c * f.y), key) * 0.85 - s * key.x * 1.7 + dot(vec2(c * bump.x - s * bump.y, s * bump.x + c * bump.y), key) * 1.1 + (cloud.w - 0.5) * 0.35 - (pf.x - lampAt.x * 0.3) * key.x * -0.12;
      float box_ = smoothstep(-0.30, 0.75, u) * (1.0 - 0.6 * smoothstep(0.75, 1.5, u));
      col += vec3(0.93, 0.97, 1.0) * box_ * box_ * 0.050 * hollow * gloss * face;
      /* the band shines up at it */
      col += red * (own / (1.0 + 3.0 * own) * 1.4 + 0.012) * around.w * 0.45 * face;
    }
    if (face < 1.0) {
      vec2 way = b - f;
      float len = max(length(way), 1e-4), k = 0.0, best = d.x, was = 0.0;
      vec3 e = d;
      for (int j = 0; j < 12; j++) {
        if (e.x < 0.0 || k >= 1.0) break;
        was = k;
        float before = e.x;
        k = min(1.0, k + max(e.x * 0.98, len * 0.09) / len);
        e = feel(f + way * k, box, mid);
        if (e.x < 0.0) { k = mix(was, k, before / max(before - e.x, 1e-5)); best = -1.0; e = vec3(-1.0, feel(f + way * k, box, mid).yz); }
        else best = min(best, e.x);
      }
      vec2 q = e.yz / max(length(e.yz), 1e-4);
      float side = clamp(0.5 - best / (px + abs(dot(q, run))), 0.0, 1.0) * (1.0 - face);
      if (side > 0.0) {
        vec2 l = f + way * k;
        vec3 N = vec3(c * q.x - s * q.y, s * q.x + c * q.y, 0.0);
        vec4 t = textureLod(grit, vec2(dot(l, vec2(-q.y, q.x)), k * 0.16) * 1.35 + mid.w, lod);
        N = normalize(N + vec3((t.xy - 0.5) * 0.7 * grainAt, 0.10));
        /* a ledge inside a letter sees little of the sky */
        float clear_ = smoothstep(0.015, 0.17, feel(l + q * 0.19, box, mid).x) * (1.0 - 0.35 * k);
        /* less light the deeper in, and next to its neighbours */
        float shut = (1.0 - 0.55 * k) * (1.0 - 0.45 * around.z);
        col += (metal(N, vec3(mix(pf, pb, k), 0.0), own * (0.6 + 0.8 * t.z), gloss * (0.6 + 0.8 * t.z), clear_) * shut + red * (own * 2.0 + 0.03) * max(-N.y, 0.0) * around.w) * side;
        all += side;
      }
    }
    sum += vec4(col, all);
  }
  sum /= float(n);
  if (sum.w < 0.002) discard;
  vec3 c = toSrgb(sum.rgb / sum.w);
  o = vec4((c + dither(gl_FragCoord.xy)) * sum.w, sum.w);
}`;

/** The band, column by column: far edge, near edge, lower lip, and a margin for the soft ends of the exposure. */
const sagBandVert = `#version 300 es
layout(location = 0) in vec4 seat;     // place in the picture, height of the far edge, of the near edge
layout(location = 1) in vec4 made;     // height of the lower lip, place along the rubber, strain, how far it travels while the shutter is open
layout(location = 2) in vec4 lies;     // place in the plane of the letters, slope, load
layout(location = 3) in float thin;    // how much of its width is left
uniform float wide;
out vec4 rim;
out vec4 own;
out vec4 on;
out float y;
void main() {
  y = seat.y; rim = vec4(seat.zw, made.x, made.w); own = vec4(made.yz, lies.zw); on = vec4(lies.xy, thin, 0.0);
  gl_Position = vec4(seat.x * 2.0 / wide, seat.y * 2.0, 0.0, 1.0);
}`;
const sagBandShadeFrag = `#version 300 es
precision highp float;
in vec4 rim;
in vec4 own;
in vec4 on;
in float y;
uniform float soft;
out vec4 o;
void main() {
  float hi = max(rim.x, rim.y), lo = min(rim.x, rim.z);
  o = vec4(clamp((min(hi - y, soft * 0.5) + min(y - lo, soft * 0.5)) / soft, 0.0, 1.0) * (1.0 - 0.35 * own.y));
}`;
const sagBandFrag = `#version 300 es
precision highp float;
in vec4 rim;
in vec4 own;
in vec4 on;
in float y;
uniform sampler2D grit, shade;
uniform vec3 red, lampAt;
uniform float pixel, wide, foot, only, glass, side;   // foot: half the letters against the whole band; only: 1 = the part in front of them
out vec4 o;
${glslKit}
float bell(float x) { return exp(-x * x); }
void main() {
  float top = rim.x, edge = rim.y, low = rim.z, steep = sqrt(1.0 + own.z * own.z);
  float m = max(rim.w, pixel * steep);
  float cover = clamp((min(top - y, m * 0.5) + min(y - low, m * 0.5)) / m, 0.0, 1.0);
  float deep = max(top - edge, 1e-4), v = clamp((y - edge) / deep, 0.0, 1.0);          // 0 at the near edge, 1 at the far one
  float gauge_ = max(edge - low, pixel);
  if (only > 0.5) cover *= clamp((0.5 - foot / on.z - v) * deep / (pixel * steep) + 0.5, 0.0, 1.0);
  if (cover < 0.002) discard;
  float strain = own.y, load = clamp(own.w * 9.0, 0.0, 1.0);
  /* fine lines along the rubber, that only show where it is drawn out */
  float a = textureLod(grit, vec2(own.x * 0.16, v * 0.42), 0.0).z, b = textureLod(grit, vec2(own.x * 0.05 + 0.3, v * 1.15 + 0.2), 0.0).z;
  float line = (a - 0.5) * 0.7 + (b - 0.5);
  vec2 q = vec2(on.x / wide, on.y) + 0.5;
  /* iron presses into it: the slope of the dent comes from what stands there */
  float reach = 0.016 / wide, here = textureLod(shade, q + vec2(0.0, 0.020), 0.0).z;
  float dent = textureLod(shade, q + vec2(reach, 0.016), 0.0).z - textureLod(shade, q + vec2(-reach, 0.016), 0.0).z;
  float mid_ = 1.0 - smoothstep(0.10, 0.52, abs(v - 0.5));
  /* the hem: rolled over at both edges, a little fatter than the sheet between them */
  float n1 = clamp((y - low) / (gauge_ * 1.75), 0.0, 1.0), n2 = clamp((top - y) / (gauge_ * 0.75), 0.0, 1.0);
  float hem = 1.0 - smoothstep(-0.7, 0.7, (y - low - gauge_ * 1.75) / (pixel * steep)), brim = 1.0 - smoothstep(-0.7, 0.7, (top - y - gauge_ * 0.75) / (pixel * steep));
  float ny = n1 * 1.9 - 0.92, by = 1.0 - n2 * 1.5;
  vec3 p = vec3(on.xy, (0.5 - v) * 0.3);
  vec3 sheet = normalize(vec3(-own.z - dent * 1.1 * mid_, 1.0, 0.34 * (0.5 - v) + 0.10));
  vec3 roll = normalize(vec3(-own.z * max(ny, 0.0), ny, sqrt(max(1.0 - ny * ny, 0.02)))), back_ = normalize(vec3(-own.z, sqrt(max(1.0 - by * by, 0.02)), -by * 0.9 + 0.1));
  vec3 N = normalize(mix(mix(sheet, back_, brim), roll, hem));
  vec3 L = normalize(lampAt - p);
  float nl = max(dot(N, L), 0.0);
  /* what stands on it keeps the light away: tight at the feet, long on the side away from the lamp */
  vec2 to = -normalize(lampAt.xy) * vec2(1.0 / wide, 0.6);
  float cast_ = max(textureLod(shade, q - to * 0.045 + vec2(0.0, 0.03), 0.0).z, textureLod(shade, q - to * 0.09 + vec2(0.0, 0.045), 0.0).z * 0.7);
  float shut = clamp(1.0 - 0.72 * here * (0.25 + 0.75 * mid_) * (1.0 - 0.6 * hem) - 0.42 * cast_ * smoothstep(0.15, 0.7, v), 0.0, 1.0);
  /* drawn out it is thin: more light in it, a paler red. Slack and under the feet it is deep. */
  vec3 own_ = mix(red * 0.90, red * 1.12 + vec3(0.0, 0.030, 0.004) * red.x, smoothstep(0.05, 0.95, strain));
  vec3 body = own_ * (0.46 + 0.86 * nl) * (0.30 + 0.70 * shut);
  body *= 1.0 + line * (0.05 + 0.55 * strain) * (1.0 - hem);
  /* where the roll meets the sheet there is a groove */
  float groove = bell((y - low - gauge_ * 1.95) / (gauge_ * 0.42 + pixel)) * (1.0 - hem);
  body *= 1.0 - 0.34 * groove;
  /* a long lamp above: its image lies where the band faces it, so it runs with every wave */
  vec3 V = normalize(vec3(side - on.x, 0.98 - on.y, 3.4)), R = reflect(-V, N);
  float hit = R.x / max(R.y, 0.12) - (lampAt.x - on.x) * 0.22;
  float lampImage = exp(-hit * hit * 38.0) * smoothstep(0.15, 0.6, R.y);
  float film = lampImage * (0.05 + 0.05 * strain) * (1.0 - 0.75 * mid_ * load) * (1.0 + 1.6 * line * strain);
  float bead = bell((n1 - 0.70) / 0.13) * hem * (0.10 + 0.55 * lampImage) + bell((n2 - 0.45) / 0.3) * brim * (0.05 + 0.25 * lampImage);
  body += vec3(1.0, 0.90, 0.86) * (film * (1.0 - hem) + bead * 0.75) * (0.25 + 0.75 * shut);
  /* light that has travelled through the rubber comes out below */
  body += red * 0.22 * hem * smoothstep(0.35, 0.0, n1);
  float solid = cover * (1.0 - glass * 0.07 * strain * (1.0 - hem) * (1.0 - brim) * (1.0 - only));
  o = vec4((toSrgb(body) + dither(gl_FragCoord.xy)) * solid, solid);
}`;

/** The light one: a hollow white ball. */
const sagBallVert = `#version 300 es
layout(location = 0) in vec2 corner;
uniform vec4 rect;
uniform float wide;
out vec2 P;
void main() { P = mix(rect.xy, rect.zw, corner); gl_Position = vec4(P.x * 2.0 / wide, P.y * 2.0, 0.0, 1.0); }`;
const sagBallFrag = `#version 300 es
precision highp float;
in vec2 P;
uniform vec4 ball;                     // place, radius, seam
uniform vec2 rush;                     // way it goes while the shutter is open
uniform vec3 light_, red, lampAt;
uniform float pixel, soft, flat_;
uniform sampler2D shade;
uniform float wide;
uniform int shots;
out vec4 o;
${glslKit}
void main() {
  vec4 sum = vec4(0.0);
  vec4 around = flat_ > 0.5 ? vec4(0.0) : textureLod(shade, vec2(P.x / wide, P.y) + 0.5, 0.0);
  int n = length(rush) > pixel ? shots : 1;
  float w = max(soft, pixel);
  for (int i = 0; i < 10; i++) {
    if (i >= n) break;
    vec2 d = P - ball.xy - rush * (n > 1 ? (float(i) + 0.5) / float(n) - 0.5 : 0.0);
    float r = length(d), c = clamp((ball.z - r) / (w + abs(dot(d / max(r, 1e-5), rush)) / float(n)) + 0.5, 0.0, 1.0);
    if (c <= 0.0) continue;
    vec2 u = d / ball.z;
    vec3 N = vec3(u, sqrt(max(1.0 - dot(u, u), 0.0)));
    float nl = dot(N, normalize(lampAt - vec3(P, 0.0)));
    float lit = smoothstep(-0.35, 0.98, nl);
    vec3 col = light_ * (0.10 + 0.92 * lit) + red * 0.42 * smoothstep(0.15, -0.95, N.y) * (0.35 + around.w);
    col += 0.25 * pow(max(dot(N, normalize(normalize(lampAt) + vec3(0.0, 0.1, 1.0))), 0.0), 60.0);
    sum += vec4(col, 1.0) * c;
  }
  sum /= float(n);
  if (flat_ > 0.5) { o = vec4(sum.w); return; }
  if (sum.w < 0.002) discard;
  o = vec4((toSrgb(sum.rgb / sum.w) + dither(gl_FragCoord.xy)) * sum.w, sum.w);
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

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, p: number) => a + (b - a) * p;
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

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

/* ========================================================================== pieces/sag/setting */

/** One character as a casting: its distance field, its outline, its mass and how it is spread. All in em, y up. */
interface SagShape {
  ch: string;
  /** Distance to the outline in em, negative inside, on a grid of `res` cells per em. */
  field: Float32Array;
  w: number;
  h: number;
  res: number;
  /** Centre of mass, in cells. */
  cx: number;
  cy: number;
  /** Where the casting sits against the origin of the character. */
  left: number;
  base: number;
  area: number;
  /** Mean squared distance from the centre of mass. */
  spread: number;
  /** Points along the outline, seen from the centre of mass. */
  points: Float32Array;
  /** Extent of the ink around the centre of mass: left, bottom, right, top. */
  box: [number, number, number, number];
}
/** One body on a band. */
interface SagPart {
  shape: SagShape;
  row: number;
  /** Where the typesetter wants it. */
  x: number;
  mass: number;
  /** Radius of everything it could ever touch. */
  reach: number;
  /** The light last one. */
  light: boolean;
  /** Place in the order of falling. */
  turn: number;
  tilt: number;
}
interface SagRow {
  from: number;
  to: number;
  /** Height of the band when nothing is on it. */
  y: number;
  /** Middle of the frame is 0; the band goes on beyond both edges. */
  left: number;
  right: number;
  em: number;
  /** How far it hangs with everything on, and with the last little thing on top of that. */
  sag: number;
  sink: number;
  nodes: number;
}
/** Everything that depends on the words and the frame. The frame is one unit high, 0 in the middle. */
interface SagSetting {
  wide: number;
  parts: SagPart[];
  rows: SagRow[];
  shapes: SagShape[];
  ball: { row: number; r: number; x: number } | null;
  /** The band is this thick and this deep, the letters this deep. */
  gauge: number;
  strap: number;
  depth: number;
  /** From the letters back to the wall. */
  gap: number;
  /** Where the first letter hangs before it falls. */
  start: [number, number];
}
interface SagWish {
  text: string;
  font: string;
  size: number;
  sag: number;
  depth: number;
  last: string;
  order: string;
  tracking: number;
  seed: number;
}

const SAG_MARGIN = 0.17;

function sagShape(ch: string, font: string, res: number): SagShape | null {
  const r = rasterize(ch, font, res, Math.ceil(res * 0.09));
  const outlines = trace(r, res * 0.004);
  if (!outlines.length) return null;
  let m = 0, mx = 0, my = 0, mm = 0;
  for (let y = 0; y < r.height; y++) for (let x = 0; x < r.width; x++) {
    const a = r.data[y * r.width + x];
    if (!a) continue;
    m += a; mx += a * (x + 0.5); my += a * (y + 0.5); mm += a * ((x + 0.5) ** 2 + (y + 0.5) ** 2);
  }
  const cx = mx / m, cy = my / m, field = distanceField(r);
  // Slanted edges come out of the bitmap as fine steps: one pass of smoothing in either direction takes them away.
  for (const way of [1, r.width]) {
    const was = field.slice();
    for (let i = way, e = field.length - way; i < e; i++) field[i] = (was[i - way] + 2 * was[i] + was[i + way]) / 4;
  }
  for (let i = 0; i < field.length; i++) field[i] /= res;
  const points: number[] = [], box: [number, number, number, number] = [9, 9, -9, -9], gap = 0.055;
  for (const o of outlines) {
    const p = o.points, n = p.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, x = (p[i * 2] - cx) / res, y = (cy - p[i * 2 + 1]) / res, X = (p[j * 2] - cx) / res, Y = (cy - p[j * 2 + 1]) / res;
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
      if (o.hole) continue;
      const k = Math.max(1, Math.round(Math.hypot(X - x, Y - y) / gap));
      // Curves come as many short pieces: keep only as many as a contact needs.
      if (k === 1 && points.length && Math.hypot(points[points.length - 2] - x, points[points.length - 1] - y) < gap * 0.6) continue;
      for (let q = 0; q < k; q++) points.push(x + ((X - x) * q) / k, y + ((Y - y) * q) / k);
    }
  }
  return {
    ch, field, w: r.width, h: r.height, res, cx, cy, left: (cx - r.ox) / res, base: (r.oy - cy) / res,
    area: m / 255 / res / res, spread: Math.max(1e-4, (mm / m - cx * cx - cy * cy) / res / res), points: Float32Array.from(points), box,
  };
}

/** Every sensible way to break the text into at most `most` lines. */
function sagBreaks(text: string, most: number, narrow: boolean): string[][] {
  const out: string[][] = [], lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  out.push(lines);
  if (lines.length > 1) return out;
  const only = lines[0], cells = graphemes(only), atoms: string[] = [];
  // In a narrow frame a short word may be stacked, as posters do.
  const loose = narrow && !/\s/.test(only) && cells.length >= 4 && cells.length <= 9;
  if (cells.some(isCjk) || loose || cells.length > 16 && !/\s/.test(only)) atoms.push(...cells);
  else atoms.push(...only.split(/(?<=\s)/));
  for (let k = 2; k <= Math.min(loose ? 2 : most, atoms.length); k++) {
    // Lines of about the same length.
    const total = atoms.reduce((a, c) => a + c.length, 0), rows: string[] = [];
    let row = '', done = 0;
    for (const a of atoms) {
      const goal = (total * (rows.length + 1)) / k;
      if (row && done + a.length / 2 > goal && rows.length < k - 1) { rows.push(row.trim()); row = ''; }
      row += a;
      done += a.length;
    }
    if (row.trim()) rows.push(row.trim());
    if (rows.length === k) out.push(rows);
  }
  return out;
}

function sagSetting(width: number, height: number, o: SagWish): SagSetting {
  const wide = width / height, narrow = wide < 0.85;
  const all = graphemes(o.text.replace(/\s/g, ''));
  const res = all.length <= 8 ? 176 : all.length <= 16 ? 120 : 84;
  const thin = o.last === 'letter' && all.length > 1;
  const cast = new Map<string, SagShape | null>();
  const get = (ch: string, light: boolean) => {
    const key = ch + light;
    if (!cast.has(key)) cast.set(key, sagShape(ch, light ? sagLight(o.font) : o.font, res));
    return cast.get(key)!;
  };
  type Spot = { shape: SagShape; x: number; light: boolean };
  const set = (lines: string[]) => {
    let n = 0;
    return lines.map((l) => {
      const spots: Spot[] = [];
      const cells = graphemes(l);
      let c = 0, gaps = 0;
      for (const g of layoutText(l, { font: o.font, size: res, tracking: o.tracking }).glyphs) {
        // On a curve the space between two words has to be a little wider.
        while (/\s/.test(cells[c] ?? '')) { c++; gaps++; }
        c++;
        const light = thin && ++n === all.length, shape = get(g.ch, light);
        if (shape) spots.push({ shape, x: g.x / res + shape.left + gaps * 0.12, light });
      }
      const from = Math.min(...spots.map((s) => s.x + s.shape.box[0])), to = Math.max(...spots.map((s) => s.x + s.shape.box[2]));
      return { spots, mid: (from + to) / 2, long: to - from, tall: Math.max(...spots.map((s) => s.shape.box[3] - s.shape.box[1])) };
    }).filter((r) => r.spots.length);
  };
  let best: ReturnType<typeof set> = [], em = 0, score = 0;
  for (const lines of sagBreaks(o.text, 6, narrow)) {
    const rows = set(lines);
    if (!rows.length) continue;
    const across = wide * (narrow ? 0.9 : 0.89) - (o.last === 'ball' ? 0.03 : 0);
    const size = o.size * Math.min(across / Math.max(...rows.map((r) => r.long)), (rows.length === 1 ? 0.53 : 0.56 / rows.length) / Math.max(...rows.map((r) => r.tall)));
    // A broken word has to earn it.
    const worth = size * (rows.length > 1 && !/\s/.test(o.text.trim()) && !isCjk(all[0]) ? 0.8 : 1);
    if (worth > score) { score = worth; best = rows; em = size; }
  }
  const lines = best.length ? best : [];
  const tall = em * Math.max(0.01, ...lines.map((l) => l.tall)), count = Math.max(1, lines.length);
  const strap = lines.length ? clamp(Math.min(0.2 * wide ** 0.5, tall * 0.85), 0.05, 0.3) : 0.2, gauge = clamp(strap * 0.055, 0.0085, 0.016);
  const depth = clamp(tall * 0.19 * o.depth, 0.01, strap * 0.55);
  // The first letter hangs in full above the first band.
  const head = Math.min(0.36, tall + 0.085 + strap * 0.35), room = count > 1 ? (1 - head - 0.03) / (count - 0.42) : 1;
  const rows: SagRow[] = [], parts: SagPart[] = [];
  const sink = (o.last === 'none' ? 0 : Math.min(0.085, wide * 0.062)) * Math.min(1, room * 1.4);
  const sag = Math.min(o.sag * 0.21, wide * 0.17 * Math.max(0.6, o.sag), Math.max(0.03, room - tall - sink - (count > 1 ? 0.03 : 0.24)));
  lines.forEach((l, k) => {
    const from = parts.length;
    // The block of word and hollow stands in the middle of its share of the frame, a little low.
    const block = tall + sag * 0.75 + sink, low = 0.5 - room * k - (room - block) * 0.5 - block;
    let y = low + sag + sink;
    if (count > 1) y = 0.5 - head - ((1 - head - sag - sink - strap * 0.35 - 0.075) / (count - 1)) * k;
    else y = Math.max(-0.5 + sag + sink + 0.05 + strap * 0.28, Math.min(y, 0.5 - tall - 0.05 - 0.1));
    for (const s of l.spots) parts.push({ shape: s.shape, row: k, x: (s.x - l.mid) * em - (o.last === 'ball' && k === count - 1 ? tall * 0.05 : 0), mass: s.shape.area * (s.light ? 0.12 : 1), reach: 0, light: s.light, turn: 0, tilt: 0 });
    rows.push({ from, to: parts.length, y, left: -wide / 2 - SAG_MARGIN, right: wide / 2 + SAG_MARGIN, em, sag, sink, nodes: count === 1 ? 96 : count === 2 ? 72 : 52 });
  });
  if (!rows.length) rows.push({ from: 0, to: 0, y: -0.04, left: -wide / 2 - SAG_MARGIN, right: wide / 2 + SAG_MARGIN, em: 0.3, sag: 0.1, sink: 0, nodes: 96 });
  for (const r of rows) {
    let sum = 0;
    for (let i = r.from; i < r.to; i++) sum += parts[i].mass;
    // A band is as strong as its load is heavy: every row weighs one.
    for (let i = r.from; i < r.to; i++) {
      const p = parts[i], b = p.shape.box;
      p.mass /= sum;
      p.reach = em * Math.hypot(Math.max(-b[0], b[2]), Math.max(-b[1], b[3])) + 0.01;
      p.tilt = (hash(i, o.seed, 3) - 0.5) * 0.42;
    }
  }
  const queue = parts.map((_, i) => i).filter((i) => !parts[i].light);
  if (o.order === 'right') queue.sort((a, b) => parts[a].row - parts[b].row || b - a);
  if (o.order === 'middle') queue.sort((a, b) => parts[a].row - parts[b].row || Math.abs(parts[a].x) - Math.abs(parts[b].x));
  parts.forEach((p, i) => { if (p.light) queue.push(i); });
  queue.forEach((i, n) => { parts[i].turn = n; });
  const last = rows[rows.length - 1], r = clamp(tall * 0.125, 0.007, 0.06);
  const edge = parts.length ? Math.max(...parts.slice(last.from).map((p) => p.x + p.shape.box[2] * em)) : 0;
  const first = parts[queue[0]], top = rows[0];
  const start: [number, number] = first ? [first.x, Math.min(top.y + strap * 0.33 + tall * 0.4, 0.5 - 0.04 - first.shape.box[3] * em + first.shape.box[1] * em) - first.shape.box[1] * em] : [0, 0];
  return {
    wide, parts, rows, shapes: [...new Set(parts.map((p) => p.shape))], ball: o.last === 'ball' ? { row: rows.length - 1, r, x: parts.length ? edge + r * 1.6 : 0 } : null,
    gauge, strap, depth, gap: clamp(tall * 0.42, 0.06, 0.2), start,
  };
}

/** The same face, as thin as it comes. */
const sagLight = (font: string) => (/^((normal|italic|oblique)\s+)*([1-9]\d\d|bold)\s/.test(font) ? font.replace(/\b([1-9]\d\d|bold)\b/, '200') : `200 ${font}`);

/* ============================================================================ pieces/sag/world */

/**
 * Castings on a rubber band. The band is a chain of light nodes held by springs, the letters are rigid bodies that
 * feel it through their real outlines, with friction and turning; positions are corrected five times per step.
 * A quiet guide knows where every letter belongs and leans on it harder the longer it has been lying there.
 */
const SAG_DT = 1 / 240;
const SAG_SUB = 5;
const SAG_STEP = SAG_DT / SAG_SUB;
const SAG_SLACK = 0.95;     // the band at rest is a little shorter than the frame …
const SAG_FIRM = 6000;      // … and when it has to be stiffer than this, shorter still
const SAG_RUBBER = 0.3;     // weight of a band against everything that lies on it
const SAG_LEAN = -0.085;    // the first letter hangs a little crooked

interface SagState {
  /** Band: place, speed, load, turn around its own length and how fast. */
  x: Float64Array;
  y: Float64Array;
  u: Float64Array;
  v: Float64Array;
  load: Float64Array;
  turn: Float64Array;
  spin: Float64Array;
  /** Bodies: place, angle, speeds. The ball is the last one. */
  bx: Float64Array;
  by: Float64Array;
  ba: Float64Array;
  bu: Float64Array;
  bv: Float64Array;
  bw: Float64Array;
  /** 0 not here yet, 1 in the picture, 2 gone. */
  live: Uint8Array;
  /** Seconds since it fell or was let go; seconds without touching the band; 1 while it slips in between others. */
  age: Float64Array;
  air: Float64Array;
  /** … and 2 while it is lifted back over the band, because it got stuck on the wrong side or on a neighbour. */
  ghost: Uint8Array;
  /** What the hand holds: -1 nothing, -2 the band, else a body; where on it; where the hand is. */
  held: number;
  /** A band that was drawn out and let go throws: how much, dying away. */
  shot: number;
  grip: [number, number];
  hand: [number, number];
  down: boolean;
}
interface SagCue {
  /** How many letters have been let go. */
  drop: number;
  /** The ball has been let go. */
  ball: number;
  /** 0..1 the last centimetre. */
  give: number;
  /** The right end is drawn down. */
  pluck: number;
  /** 0..1 how far the snap has run along the band. */
  snap: number;
  /** Seconds until the end of the way out; negative while it has not begun. */
  left: number;
}
interface SagLaw {
  gravity: number;
  bounce: number;
  grip: number;
  seed: number;
}

const sagNear = new Float64Array(3);
/** Distance and its slope at a place seen from the centre of mass (em, y up). */
function sagFeel(s: { field: Float32Array; w: number; h: number; res: number; cx: number; cy: number }, lx: number, ly: number) {
  const X = s.cx + lx * s.res - 0.5, Y = s.cy - ly * s.res - 0.5;
  const x = X < 0 ? 0 : X > s.w - 1.001 ? s.w - 1.001 : X, y = Y < 0 ? 0 : Y > s.h - 1.001 ? s.h - 1.001 : Y;
  const i = x | 0, j = y | 0, f = x - i, g = y - j, o = j * s.w + i, d = s.field;
  const a = d[o], b = d[o + 1], c = d[o + s.w], e = d[o + s.w + 1];
  sagNear[0] = (a + (b - a) * f) * (1 - g) + (c + (e - c) * f) * g + Math.hypot(X - x, Y - y) / s.res;
  sagNear[1] = (b - a) * (1 - g) + (e - c) * g;
  sagNear[2] = -((c - a) * (1 - f) + (e - b) * f);
}

function sagWorld(set: SagSetting, law: SagLaw, cue: (t: number) => SagCue, spot: (x: number, y: number, t: number) => [number, number]) {
  const { parts, rows, ball, gauge } = set, n = parts.length, m = n + (ball ? 1 : 0);
  const starts: number[] = [];
  let N = 0;
  for (const r of rows) { starts.push(N); N += r.nodes; }
  const mass = new Float64Array(m), ease = new Float64Array(m), rowOf = new Int32Array(m), size = new Float64Array(m);
  parts.forEach((p, i) => { mass[i] = p.mass; size[i] = rows[p.row].em; ease[i] = 1 / (p.mass * p.shape.spread * size[i] * size[i]); rowOf[i] = p.row; });
  if (ball) { mass[n] = 0.012; ease[n] = 0; rowOf[n] = ball.row; size[n] = ball.r; }
  const stiff = rows.map(() => [90, 90] as [number, number]);
  /** Where everything comes to rest, before and after the last centimetre. */
  const rest = [0, 1].map(() => ({ x: new Float64Array(m), y: new Float64Array(m), a: new Float64Array(m), up: new Float64Array(m) }));
  const G = 7 * law.gravity;
  // Scratch: where everything was before this small step.
  const own = mass.slice(), spread = ease.slice();
  const px = new Float64Array(N), py = new Float64Array(N), qx = new Float64Array(m), qy = new Float64Array(m), qa = new Float64Array(m), was = new Float64Array(m);
  const still = new Uint8Array(rows.length), touch = new Uint8Array(m), hit = new Float64Array(N);

  const blank = (): SagState => ({
    x: new Float64Array(N), y: new Float64Array(N), u: new Float64Array(N), v: new Float64Array(N), load: new Float64Array(N), turn: new Float64Array(N), spin: new Float64Array(N),
    bx: new Float64Array(m), by: new Float64Array(m), ba: new Float64Array(m), bu: new Float64Array(m), bv: new Float64Array(m), bw: new Float64Array(m),
    live: new Uint8Array(m), age: new Float64Array(m), air: new Float64Array(m), ghost: new Uint8Array(m), held: -1, shot: 0, grip: [0, 0], hand: [0, 0], down: false,
  });
  const straight = (s: SagState) => rows.forEach((r, k) => { for (let i = 0; i < r.nodes; i++) { s.x[starts[k] + i] = mix(r.left, r.right, i / (r.nodes - 1)); s.y[starts[k] + i] = r.y; } });

  /** One body against another, both ways round. */
  function shoulder(s: SagState, a: number, b: number) {
    const dx = s.bx[b] - s.bx[a], dy = s.by[b] - s.by[a], far = parts[a].reach + parts[b].reach;
    if (dx * dx + dy * dy > far * far) return;
    for (let side = 0; side < 2; side++) {
      const i = side ? b : a, j = side ? a : b, P = parts[i].shape.points, S = parts[j].shape, si = size[i], sj = size[j], B = S.box;
      for (let k = 0; k < P.length; k += 2) {
        const ci = Math.cos(s.ba[i]), ni = Math.sin(s.ba[i]), cj = Math.cos(s.ba[j]), nj = Math.sin(s.ba[j]);
        // The angles hardly change in one step: leave the rest of the points to the same turn.
        for (; k < P.length; k += 2) {
          const rx = (ci * P[k] - ni * P[k + 1]) * si, ry = (ni * P[k] + ci * P[k + 1]) * si;
          const wx = s.bx[i] + rx - s.bx[j], wy = s.by[i] + ry - s.by[j];
          const lx = (cj * wx + nj * wy) / sj, ly = (cj * wy - nj * wx) / sj;
          if (lx < B[0] || lx > B[2] || ly < B[1] || ly > B[3]) continue;
          sagFeel(S, lx, ly);
          const deep = -sagNear[0] * sj;
          if (deep <= 0) continue;
          const len = Math.hypot(sagNear[1], sagNear[2]) || 1, gx = sagNear[1] / len, gy = sagNear[2] / len;
          const nx = cj * gx - nj * gy, ny = nj * gx + cj * gy;
          const ta = rx * ny - ry * nx, tb = wx * ny - wy * nx, wa = 1 / mass[i], wb = 1 / mass[j];
          const l = Math.min(deep, 0.0035) / (wa + wb + ta * ta * ease[i] + tb * tb * ease[j]);
          s.bx[i] += l * wa * nx; s.by[i] += l * wa * ny; s.ba[i] += l * ta * ease[i];
          s.bx[j] -= l * wb * nx; s.by[j] -= l * wb * ny; s.ba[j] -= l * tb * ease[j];
          // Iron on iron: a little drag.
          const tx = -ny, ty = nx, mx = s.bx[i] - qx[i] - (s.ba[i] - qa[i]) * ry - (s.bx[j] - qx[j]) + (s.ba[j] - qa[j]) * wy, my = s.by[i] - qy[i] + (s.ba[i] - qa[i]) * rx - (s.by[j] - qy[j]) - (s.ba[j] - qa[j]) * wx;
          const slip = mx * tx + my * ty, fa = rx * ty - ry * tx, fb = wx * ty - wy * tx, wt = wa + wb + fa * fa * ease[i] + fb * fb * ease[j];
          const f = clamp(slip / wt, -0.12 * l, 0.12 * l);
          s.bx[i] -= f * wa * tx; s.by[i] -= f * wa * ty; s.ba[i] -= f * fa * ease[i];
          s.bx[j] += f * wb * tx; s.by[j] += f * wb * ty; s.ba[j] += f * fb * ease[j];
          break;
        }
      }
    }
  }

  /** Five small steps. `k` is the stiffness of every row, `tight` how much a place on the band has been drawn up. */
  function step(s: SagState, k: readonly number[], drag: number, c: SagCue | null, push: (h: number) => void) {
    hit.fill(0);
    const fx = parts.length ? set.start[0] : 0, snap = c ? c.snap : 0;
    // Where the snap has arrived the band is many times stronger than what lies on it. Same thing: the iron weighs less.
    for (let i = 0; i < m; i++) {
      const r = rows[rowOf[i]], front = Math.max(r.right - fx, fx - r.left) * (1 - snap) * 1.15 - 0.15;
      const light = snap > 0 ? 1 - 0.9 * smooth(front - 0.05, front + 0.12, Math.abs(s.bx[i] - fx)) : 1 - 0.85 * s.shot;
      mass[i] = own[i] * light; ease[i] = spread[i] / light;
    }
    // A band that nobody has touched yet costs nothing.
    rows.forEach((r, q) => {
      const a = starts[q], e = a + r.nodes;
      let quiet = !(c && (c.pluck || c.snap)) && !(s.held === -2 && s.grip[0] >= a && s.grip[0] < e) && !(ball && ball.row === q && s.live[n] === 1);
      for (let b = r.from; b < r.to && quiet; b++) quiet = s.live[b] !== 1;
      for (let i = a; i < e && quiet; i++) quiet = Math.abs(s.y[i] - r.y) + Math.abs(s.v[i]) * 0.02 < 2e-5;
      still[q] = quiet ? 1 : 0;
    });
    for (let z = 0; z < SAG_SUB; z++) {
      push(SAG_STEP);
      for (let i = 0; i < m; i++) {
        if (s.live[i] !== 1) continue;
        qx[i] = s.bx[i]; qy[i] = s.by[i]; qa[i] = s.ba[i]; touch[i] = 0;
        s.bv[i] -= G * SAG_STEP;
        was[i] = s.bv[i];
        s.bx[i] += s.bu[i] * SAG_STEP; s.by[i] += s.bv[i] * SAG_STEP; s.ba[i] += s.bw[i] * SAG_STEP;
      }
      rows.forEach((r, q) => {
        if (still[q]) return;
        const a = starts[q], e = a + r.nodes - 1, ds = (r.right - r.left) / (r.nodes - 1), wn = (r.nodes - 2) / SAG_RUBBER, stay = Math.exp(-drag * SAG_STEP);
        for (let i = a; i <= e; i++) {
          px[i] = s.x[i]; py[i] = s.y[i];
          if (i === a || i === e) continue;
          s.u[i] *= stay; s.v[i] *= stay;
          s.x[i] += s.u[i] * SAG_STEP; s.y[i] += s.v[i] * SAG_STEP;
        }
        const pull = c ? c.pluck : 0;
        s.x[a] = r.left; s.y[a] = r.y; s.x[e] = r.right + pull * 0.05; s.y[e] = r.y - pull * 0.17;
        if (s.held === -2 && s.grip[0] >= a && s.grip[0] <= e) { const i = s.grip[0]; s.x[i] = s.hand[0]; s.y[i] = s.hand[1]; }
        const soft = ds / (Math.min(k[q], SAG_FIRM) * SAG_STEP * SAG_STEP), slack = SAG_SLACK / (1 + Math.max(0, Math.log(k[q] / SAG_FIRM)) * 0.12), reach = Math.max(r.right - fx, fx - r.left), front = reach * (1 - snap) * 1.15 - 0.15;
        // Springs, once from either end so that no direction is favoured.
        for (let pass = 0; pass < 2; pass++) for (let g = 0; g < r.nodes - 1; g++) {
          const i = pass ? e - 1 - g : a + g, j = i + 1;
          const wi = i === a || (s.held === -2 && i === s.grip[0]) ? 0 : wn, wj = j === e || (s.held === -2 && j === s.grip[0]) ? 0 : wn;
          if (wi + wj === 0) continue;
          const dx = s.x[j] - s.x[i], dy = s.y[j] - s.y[i], len = Math.hypot(dx, dy) || 1e-9;
          let want = ds * slack * (1 - 0.12 * s.shot), give = (soft * 2) / (1 + 6 * s.shot);
          if (snap > 0) { const up = smooth(front, front + 0.15, Math.abs(mix(r.left, r.right, (i - a + 0.5) / (r.nodes - 1)) - fx)); want *= 1 - 0.25 * up; give /= 1 + 8 * up; }
          const l = (len - want) / (wi + wj + give) / len;
          if (l <= 0) continue; // rubber only pulls
          s.x[i] += l * wi * dx; s.y[i] += l * wi * dy; s.x[j] -= l * wj * dx; s.y[j] -= l * wj * dy;
        }
        for (let i = r.from; i < r.to; i++) if (s.live[i] === 1 && !s.ghost[i]) for (let j = i + 1; j < Math.min(r.to, i + 4); j++) if (s.live[j] === 1 && !s.ghost[j]) shoulder(s, i, j);
        for (let b = r.from; b < r.to; b++) {
          if (s.live[b] !== 1 || s.ghost[b] === 2) continue;
          const S = parts[b].shape, sb = size[b], R = parts[b].reach + 0.02, B = S.box, wb = 1 / mass[b], we = ease[b];
          if (s.by[b] - R > r.y + 0.2) continue;
          const i0 = Math.max(a + 1, Math.floor(a + (s.bx[b] - R - r.left) / ds) - 3), i1 = Math.min(e - 1, Math.ceil(a + (s.bx[b] + R - r.left) / ds) + 3), half = gauge / 2, edge = half / sb;
          let co = Math.cos(s.ba[b]), si = Math.sin(s.ba[b]);
          for (let g = i0; g <= i1; g++) {
            const i = z & 1 ? i1 + i0 - g : g;
            const rx = s.x[i] - s.bx[b], ry = s.y[i] - s.by[b], lx = (co * rx + si * ry) / sb, ly = (co * ry - si * rx) / sb;
            if (lx < B[0] - edge || lx > B[2] + edge || ly < B[1] - edge || ly > B[3] + edge) continue;
            sagFeel(S, lx, ly);
            const deep = half - sagNear[0] * sb;
            if (deep <= 0) continue;
            const len = Math.hypot(sagNear[1], sagNear[2]) || 1, gx = sagNear[1] / len, gy = sagNear[2] / len;
            const nx = co * gx - si * gy, ny = si * gx + co * gy, tn = rx * ny - ry * nx, wi = s.held === -2 && i === s.grip[0] ? 0 : wn;
            const l = Math.min(deep, 0.008) / (wi + wb + tn * tn * we);
            s.x[i] += l * wi * nx; s.y[i] += l * wi * ny;
            s.bx[b] -= l * wb * nx; s.by[b] -= l * wb * ny; s.ba[b] -= l * tn * we;
            const tx = -ny, ty = nx, sx = s.x[i] - px[i] - (s.bx[b] - qx[b]) + (s.ba[b] - qa[b]) * ry, sy = s.y[i] - py[i] - (s.by[b] - qy[b]) - (s.ba[b] - qa[b]) * rx;
            const tt = rx * ty - ry * tx, f = clamp((sx * tx + sy * ty) / (wi + wb + tt * tt * we), -law.grip * l, law.grip * l);
            s.x[i] -= f * wi * tx; s.y[i] -= f * wi * ty;
            s.bx[b] += f * wb * tx; s.by[b] += f * wb * ty; s.ba[b] += f * tt * we;
            co = Math.cos(s.ba[b]); si = Math.sin(s.ba[b]);
            hit[i] += l;
            touch[b] = 1;
          }
        }
        if (ball && ball.row === q && s.live[n] === 1) {
          const wb = 1 / mass[n], R = ball.r;
          for (let i = Math.max(a + 1, Math.floor(a + (s.bx[n] - R - r.left) / ds) - 4), g = 0; i < e && g < 14; i++, g++) {
            const rx = s.bx[n] - s.x[i], ry = s.by[n] - s.y[i], d = Math.hypot(rx, ry) || 1, deep = R + gauge / 2 - d;
            if (deep <= 0) continue;
            const l = deep / (wn + wb) / d;
            s.bx[n] += l * wb * rx; s.by[n] += l * wb * ry; s.x[i] -= l * wn * rx; s.y[i] -= l * wn * ry;
            touch[n] = 1;
            s.ghost[n] = 0; // until here it fell past the letters, not onto them
          }
          if (!s.ghost[n]) for (let j = Math.max(r.from, r.to - 3); j < r.to; j++) {
            if (s.live[j] !== 1) continue;
            const co = Math.cos(s.ba[j]), si = Math.sin(s.ba[j]), wx = s.bx[n] - s.bx[j], wy = s.by[n] - s.by[j];
            sagFeel(parts[j].shape, (co * wx + si * wy) / size[j], (co * wy - si * wx) / size[j]);
            const deep = R - sagNear[0] * size[j];
            if (deep <= 0) continue;
            const len = Math.hypot(sagNear[1], sagNear[2]) || 1, gx = sagNear[1] / len, gy = sagNear[2] / len;
            s.bx[n] += (co * gx - si * gy) * deep; s.by[n] += (si * gx + co * gy) * deep;
          }
        }
      });
      if (s.held >= 0) {
        const b = s.held, co = Math.cos(s.ba[b]), si = Math.sin(s.ba[b]), rx = co * s.grip[0] - si * s.grip[1], ry = si * s.grip[0] + co * s.grip[1];
        let dx = s.hand[0] - s.bx[b] - rx, dy = s.hand[1] - s.by[b] - ry;
        const d = Math.hypot(dx, dy);
        if (d > 1e-7) {
          dx /= d; dy /= d;
          const tn = rx * dy - ry * dx, l = (d * 0.5) / (1 / mass[b] + tn * tn * ease[b]);
          s.bx[b] += (l / mass[b]) * dx; s.by[b] += (l / mass[b]) * dy; s.ba[b] += l * tn * ease[b];
        }
      }
      for (let i = 0; i < m; i++) {
        if (s.live[i] !== 1) continue;
        s.bu[i] = (s.bx[i] - qx[i]) / SAG_STEP; s.bv[i] = (s.by[i] - qy[i]) / SAG_STEP; s.bw[i] = (s.ba[i] - qa[i]) / SAG_STEP;
        if (i === n && touch[i] && was[i] < -0.25 && s.bv[i] > was[i]) s.bv[i] = -was[i] * 0.36;
        s.air[i] = touch[i] ? 0 : s.air[i] + SAG_STEP;
      }
      rows.forEach((r, q) => { if (!still[q]) for (let i = starts[q]; i < starts[q] + r.nodes; i++) { s.u[i] = (s.x[i] - px[i]) / SAG_STEP; s.v[i] = (s.y[i] - py[i]) / SAG_STEP; } });
    }
    // What lies on the band off its middle line turns it; the turn runs along it as a wave.
    rows.forEach((r, q) => {
      const a = starts[q], e = a + r.nodes - 1, wave = 0.35;
      for (let i = a; i <= e; i++) s.load[i] += (hit[i] / SAG_STEP / SAG_STEP / G / SAG_SUB - s.load[i]) * 0.12;
      for (let i = a + 1; i < e; i++) s.spin[i] += (s.turn[i - 1] + s.turn[i + 1] - 2 * s.turn[i]) * wave - s.turn[i] * 0.002 + s.load[i] * 0.02 * lean(i - a, r.nodes) - s.spin[i] * 0.03 + s.v[i] * 0.0006 * lean(r.nodes - i + a, r.nodes);
      for (let i = a + 1; i < e; i++) s.turn[i] = clamp(s.turn[i] + s.spin[i], -0.5, 0.5);
    });
  }
  const lean = (i: number, of: number) => Math.sin((i / of) * 9 + law.seed);

  /** Height of a band at a place. */
  const level = (s: SagState, q: number, x: number) => {
    const r = rows[q], a = starts[q], f = clamp((x - r.left) / (r.right - r.left)) * (r.nodes - 1), i = Math.min(r.nodes - 2, Math.floor(f));
    return mix(s.y[a + i], s.y[a + i + 1], f - i);
  };
  /** Slope of the band under a body. */
  const slope = (s: SagState, b: number) => {
    const r = rows[rowOf[b]], a = starts[rowOf[b]], ds = (r.right - r.left) / (r.nodes - 1), half = b < n ? parts[b].shape.box[2] * size[b] * 0.8 : 0.01;
    const i = clamp(Math.round((s.bx[b] - half - r.left) / ds), 0, r.nodes - 2), j = clamp(Math.round((s.bx[b] + half - r.left) / ds), i + 1, r.nodes - 1);
    return Math.atan2(s.y[a + j] - s.y[a + i], s.x[a + j] - s.x[a + i]);
  };

  /* Find the resting places first: everything laid on carefully, and the rubber chosen so that it hangs as deep as the picture wants. */
  const calm = blank();
  straight(calm);
  // Begin with a guess: a parabola as deep as it should become.
  const hollow = (r: (typeof rows)[number], x: number) => r.y - (r.to > r.from ? r.sag * (1 - (x / r.right) ** 2) : 0);
  rows.forEach((r, q) => { for (let i = 1; i < r.nodes - 1; i++) calm.y[starts[q] + i] = hollow(r, calm.x[starts[q] + i]); });
  parts.forEach((p, i) => {
    const r = rows[p.row], a = Math.atan((2 * r.sag * p.x) / r.right ** 2);
    calm.ba[i] = clamp(a, -0.24, 0.24); calm.bx[i] = p.x; calm.by[i] = hollow(r, p.x) + gauge / 2 - p.shape.box[1] * size[i] + 0.004; calm.live[i] = 1;
  });
  const before = rows.map((r) => r.sag);
  const force = rows.map((r) => 7 / Math.max(0.05, r.sag / (set.wide / 2)) / 2.2);
  const deepest = (s: SagState, q: number) => { let low = 9; for (let i = starts[q]; i < starts[q] + rows[q].nodes; i++) low = Math.min(low, s.y[i]); return rows[q].y - low; };
  let k = rows.map((_, q) => force[q] * 12);
  const want = Float64Array.from(parts, (p) => p.x);
  const settle = (steps: number, goal: (r: (typeof rows)[number]) => number) => {
    for (let i = 0; i < steps; i++) {
      // Whoever has no room makes some, and the row stays in the middle: nobody may be left leaning on a neighbour.
      rows.forEach((r) => {
        let off = 0;
        for (let b = r.from; b < r.to; b++) { want[b] += (calm.bx[b] - want[b]) * 0.05 + (parts[b].x - want[b]) * 0.012; off += (want[b] - parts[b].x) / (r.to - r.from); }
        for (let b = r.from; b < r.to; b++) want[b] -= off;
      });
      step(calm, k, 14, null, (h) => {
        for (let b = 0; b < m; b++) {
          if (calm.live[b] !== 1) continue;
          const f = Math.exp(-9 * h), to = b < n ? want[b] : ball!.x;
          calm.bu[b] = calm.bu[b] * f + (to - calm.bx[b]) * (b < n ? 90 : 8) * h; calm.bv[b] *= f;
          if (b < n) calm.bw[b] = calm.bw[b] * Math.exp(-50 * h) + (clamp(slope(calm, b) * 0.55, -0.24, 0.24) - calm.ba[b]) * 1600 * h;
        }
      });
      // Tighten while it is too deep or on its way there.
      rows.forEach((r, q) => {
        if (r.to === r.from) return;
        const now = deepest(calm, q), way = (now - before[q]) / SAG_DT;
        before[q] = now;
        if (i > 8) k[q] = clamp(k[q] * Math.exp(clamp(((now + way * 0.24) / goal(r) - 1) * 0.25, -0.07, 0.07)), 2, 1e6);
      });
    }
  };
  const note = (g: number) => { rest[g].x.set(calm.bx); rest[g].y.set(calm.by); rest[g].a.set(calm.ba); for (let b = 0; b < m; b++) rest[g].up[b] = calm.by[b] - level(calm, rowOf[b], calm.bx[b]); rows.forEach((_, q) => { stiff[q][g] = k[q]; }); };
  if (n) {
    settle(210, (r) => r.sag);
    if (ball) { calm.bx[n] = ball.x; calm.by[n] = rows[ball.row].y + 0.01; calm.live[n] = 1; settle(40, (r) => r.sag); }
    note(0);
    settle(170, (r) => r.sag + r.sink);
    note(1);
  }

  /** The ball has to come down beside the last letter, not on it. */
  let clearOf = -9;
  if (n) {
    const q = parts[n - 1].shape.points, c = Math.cos(rest[0].a[n - 1]), d = Math.sin(rest[0].a[n - 1]);
    for (let i = 0; i < q.length; i += 2) clearOf = Math.max(clearOf, rest[0].x[n - 1] + (c * q[i] - d * q[i + 1]) * size[n - 1]);
  }
  const turnOf = parts.map((p) => p.turn), first = turnOf.indexOf(0);
  /** Above the frame, waiting. */
  const above = (b: number) => (b < n ? 0.5 - parts[b].shape.box[1] * size[b] + 0.03 : 0.5 + ball!.r);

  function init(): SagState {
    const s = blank();
    straight(s);
    if (first >= 0) { s.live[first] = 1; [s.bx[first], s.by[first]] = set.start; s.ba[first] = SAG_LEAN; }
    return s;
  }
  function clone(s: SagState): SagState {
    const c = (a: Float64Array) => a.slice();
    return {
      x: c(s.x), y: c(s.y), u: c(s.u), v: c(s.v), load: c(s.load), turn: c(s.turn), spin: c(s.spin),
      bx: c(s.bx), by: c(s.by), ba: c(s.ba), bu: c(s.bu), bv: c(s.bv), bw: c(s.bw),
      live: s.live.slice(), age: c(s.age), air: c(s.air), ghost: s.ghost.slice(),
      held: s.held, shot: s.shot, grip: [s.grip[0], s.grip[1]], hand: [s.hand[0], s.hand[1]], down: s.down,
    };
  }
  /** What is under this place: a body, the band, or nothing. */
  function find(s: SagState, x: number, y: number): { held: number; grip: [number, number] } | null {
    for (let b = n - 1; b >= 0; b--) {
      if (s.live[b] !== 1) continue;
      const co = Math.cos(s.ba[b]), si = Math.sin(s.ba[b]), rx = x - s.bx[b], ry = y - s.by[b], lx = co * rx + si * ry, ly = co * ry - si * rx, B = parts[b].shape.box, e = size[b];
      // Counters and gaps between strokes count as the letter.
      if (lx > B[0] * e - 0.01 && lx < B[2] * e + 0.01 && ly > B[1] * e - 0.005 && ly < B[3] * e + 0.01) return { held: b, grip: [lx, ly] };
    }
    let best = 0.085, at = -1;
    rows.forEach((r, q) => { for (let i = starts[q] + 3; i < starts[q] + r.nodes - 3; i++) { const d = Math.hypot((s.x[i] - x) * 0.6, s.y[i] - y); if (d < best) { best = d; at = i; } } });
    return at < 0 ? null : { held: -2, grip: [at, 0] };
  }

  /** Speed that carries a body out over the top. */
  const clear = (b: number, y: number) => Math.sqrt(2 * G * Math.max(0, 0.62 + (b < n ? parts[b].reach : 0) - y));

  /** A shower of letters has to be steered from the start. */
  const flight = n > 8 ? 45 : 6;
  const stiffNow = rows.map(() => 0);
  function advance(s: SagState, t: number, input: InputTrack) {
    const c = cue(t), out = c.left >= 0;
    const q = input.at(t);
    if (q.down) {
      const [hx, hy] = spot(q.x, q.y, t);
      if (!s.down) { const f = find(s, hx, hy); s.held = f ? f.held : -1; s.grip = f ? f.grip : [0, 0]; s.hand = f && f.held === -2 ? [s.x[f.grip[0]], s.y[f.grip[0]]] : [hx, hy]; }
      // A hand is quick, but not a step function.
      s.hand[0] += (clamp(hx, -set.wide / 2, set.wide / 2) - s.hand[0]) * 0.2;
      s.hand[1] += (clamp(hy, -0.49, 0.7) - s.hand[1]) * 0.2;
    } else if (s.held !== -1) {
      const row = s.held >= 0 ? rowOf[s.held] : rows.findIndex((r, k) => s.grip[0] < starts[k] + r.nodes);
      for (let b = 0; b < n; b++) if (b === s.held || (s.held === -2 && rowOf[b] === row)) s.age[b] = Math.min(s.age[b], 0.2);
      if (s.held >= 0) s.ghost[s.held] = 0;
      s.shot = clamp((rows[row].y - rows[row].sag - s.hand[1] - 0.04) * 6);
      s.held = -1;
    }
    s.shot = s.shot > 0.01 ? s.shot * 0.988 : 0;
    s.down = q.down;

    for (let b = 0; b < m; b++) {
      if (s.live[b] === 0 && !out && (b < n ? c.drop > parts[b].turn + 0.5 : c.ball > 0.5)) {
        s.live[b] = 1; s.age[b] = 0; s.air[b] = 0; s.ghost[b] = b < n ? 0 : 1;
        s.bx[b] = b < n ? rest[0].x[b] + (hash(b, law.seed, 7) - 0.5) * 0.05 * size[b] : Math.min(Math.max(rest[1].x[b] + ball!.r * 1.5, clearOf + ball!.r * 3), set.wide / 2 - ball!.r * 1.5);
        s.by[b] = above(b); s.ba[b] = b < n ? parts[b].tilt : 0;
        s.bu[b] = 0; s.bv[b] = b < n ? -1.1 : -0.7; s.bw[b] = b < n ? (hash(b, law.seed, 9) - 0.5) * 1.2 : 0;
      }
      if (s.live[b] !== 1) continue;
      s.age[b] += SAG_DT;
      const R = b < n ? parts[b].reach : ball!.r;
      if (out) { if (s.ghost[b] === 2) s.ghost[b] = 1; if (s.by[b] - R > 0.5 && b !== first) s.live[b] = 2; }
      else if (s.held !== b && (Math.abs(s.bx[b]) - R > set.wide / 2 + 0.05 || s.by[b] + R < -0.55 || s.by[b] - R > 1.1)) s.live[b] = 0;
      else if (b < n && s.held !== b) {
        // Lying across the others with no room of its own: it slips down in front of them.
        const off = Math.abs(s.bx[b] - mix(rest[0].x[b], rest[1].x[b], c.give)) / size[b];
        const up = s.by[b] - level(s, rowOf[b], s.bx[b]) - rest[0].up[b], ta = mix(rest[0].a[b], rest[1].a[b], c.give), turn = Math.abs(Math.atan2(Math.sin(s.ba[b] - ta), Math.cos(s.ba[b] - ta)));
        if (s.ghost[b] === 2) { if (off < 0.03 && turn < 0.05 && up > -0.05 * size[b]) s.ghost[b] = 0; }
        else if (s.age[b] > 1.5 && (off > 0.13 || turn > 0.3 || up < -0.2 * size[b])) s.ghost[b] = 2;
        else if (s.age[b] > 1.1 && (s.air[b] > 0.9 || off > 0.13)) s.ghost[b] = 1;
        else if (s.ghost[b] && s.air[b] === 0 && off < 0.09) s.ghost[b] = 0;
      }
    }

    rows.forEach((_, k) => { stiffNow[k] = stiff[k][0] * (stiff[k][1] / stiff[k][0]) ** c.give * (1 + 0.04 * c.give * Math.sin(t * 2.3)); });
    const lost = 0.35 + 2.6 * (1 - law.bounce) ** 2;
    step(s, stiffNow, out && c.snap > 0 ? 1.2 + 5 * c.snap : 0.6, c, (h) => {
      for (let b = 0; b < m; b++) {
        if (s.live[b] !== 1 || s.held === b) continue;
        const inAir = s.air[b] > 0.02, age = s.age[b];
        if (out) {
          if (b === first && c.snap > 0.6 && inAir) {
            // The first letter is the last to leave, and hangs where it will hang at the beginning.
            const T = Math.max(c.left, 0.02), f = 6 / T / T, d = 4 / T;
            if (c.left > 0.012) {
              s.bu[b] += ((set.start[0] - s.bx[b]) * f - s.bu[b] * d) * h;
              s.bv[b] += ((set.start[1] - s.by[b]) * f - s.bv[b] * d + G) * h;
              s.bw[b] += ((SAG_LEAN - s.ba[b]) * f - s.bw[b] * d) * h;
            } else { s.bu[b] = s.bw[b] = 0; s.bv[b] = G * h; s.bx[b] = set.start[0]; s.by[b] = set.start[1]; s.ba[b] = SAG_LEAN; }
          }
          // The others are thrown clear of the frame, as long as the band is behind them.
          else if (b !== first && mass[b] < own[b] * 0.5 && s.bv[b] < clear(b, s.by[b])) s.bv[b] += (s.air[b] < 0.04 && b < n ? 50 : b < n ? 25 : 90) * h;
          else if (b === first && c.snap > 0) {
            s.bv[b] = Math.min(s.bv[b], (2 * (set.start[1] - s.by[b])) / Math.max(0.1, c.left - 0.02));
            s.bu[b] = clamp(s.bu[b], -0.15, 0.15); s.bw[b] = clamp(s.bw[b], -1.2, 1.2);
          }
          continue;
        }
        if (b === n) { const g = smooth(0.25, 1.1, age); s.bu[b] += ((rest[1].x[b] - s.bx[b]) * (12 + 50 * g) - s.bu[b] * (2 + 8 * g)) * h; continue; }
        // Rubber gives back a lot, but nobody jumps up to the band above.
        if (s.shot < 0.02 && s.bv[b] > 0) { const most = 2 * G * Math.max(0.002, rest[0].y[b] + size[b] * (rows.length > 1 ? 0.45 : 0.9) - s.by[b]); if (s.bv[b] * s.bv[b] > most) s.bv[b] -= (s.bv[b] - Math.sqrt(most)) * 60 * h; }
        const tx = mix(rest[0].x[b], rest[1].x[b], c.give), ta = mix(rest[0].a[b], rest[1].a[b], c.give);
        if (s.ghost[b] === 2) {
          const to = level(s, rowOf[b], s.bx[b]) + mix(rest[0].up[b], rest[1].up[b], c.give) + 0.01 + 0.25 * Math.min(0.4, Math.abs(tx - s.bx[b]));
          s.bu[b] += ((tx - s.bx[b]) * 190 - s.bu[b] * 26) * h; s.bv[b] += ((to - s.by[b]) * 190 - s.bv[b] * 26 + G) * h;
          s.bw[b] += (Math.atan2(Math.sin(ta - s.ba[b]), Math.cos(ta - s.ba[b])) * 190 - s.bw[b] * 26) * h;
          continue;
        }
        const g = smooth(0.35, 1.5, age), sure = smooth(1.1, 2.4, age), miss = Math.abs(tx - s.bx[b]);
        const kx = (mix(inAir ? flight : 14, 60, g) + 420 * sure) * (s.ghost[b] ? 1.6 : 1), dx = mix(1, 9, g) + 24 * sure;
        s.bu[b] += ((tx - s.bx[b]) * kx - s.bu[b] * (miss > 0.15 ? 2.5 : dx)) * h;
        let off = (ta - s.ba[b]) % (2 * Math.PI);
        if (off > Math.PI) off -= 2 * Math.PI; else if (off < -Math.PI) off += 2 * Math.PI;
        const wild = smooth(0.22, 0.5, Math.abs(off)), ka = mix(18, 220, Math.max(g, wild * 0.7)) + 2600 * sure, da = mix(1.2, 16, Math.max(g, wild * 0.5)) + 70 * sure;
        s.bw[b] += (off * ka - s.bw[b] * da) * h;
        if (s.shot > 0.3 && !inAir && s.bv[b] > 0.1 && s.bv[b] < 2.6 * s.shot) s.bv[b] += 26 * h;
        // Quiet before the last little thing lands; what follows may swing again.
        if (!inAir) s.bv[b] -= s.bv[b] * (lost * (0.5 + g) + smooth(0.5, 1.6, age) * mix(7, 1.6, c.give)) * h;
      }
    });
    // The hum dies away into the first frame: straight, flat, unloaded.
    if (out && c.left < 0.3) {
      const by = c.left < 0.012 ? 1 : Math.min(1, (3 * SAG_DT) / c.left);
      rows.forEach((r, q) => {
        for (let i = starts[q], k = 0; k < r.nodes; i++, k++) {
          s.x[i] += (mix(r.left, r.right, k / (r.nodes - 1)) - s.x[i]) * by; s.y[i] += (r.y - s.y[i]) * by;
          s.u[i] *= 1 - by; s.v[i] *= 1 - by; s.turn[i] *= 1 - by; s.spin[i] *= 1 - by; s.load[i] *= 1 - by;
        }
      });
    }
  }
  return { init, clone, advance, find, starts, rest, stiff, count: m, nodes: N };
}
type SagWorld = ReturnType<typeof sagWorld>;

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

/* ================================================================================== pieces/sag */

/**
 * Sag: a rubber band across the frame, dead straight. Castings drop on it one by one, each with the weight of its own
 * area, and it gives. When all is quiet something that weighs nothing lands, and everything sinks by one more centimetre.
 * Then one end is let go.
 */
const sagParams = {
  text: text('HEAVY', '文字', { max: 40, multiline: true, hint: '可換行，每行一條橡皮筋；留空就只有橡皮筋' }),
  font: font('900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  iron: color('#0a0a0a', '鑄鐵顏色'),
  rubber: color('#f0240a', '橡皮筋顏色'),
  ground: color('#f4f4f2', '牆面', { clear: true, hint: '設成透明時影子會留著' }),
  last: pick('ball', '最後落下的', { ball: '小白球', letter: '最後一個字，白色細體', none: '沒有' }),
  order: pick('left', '落下順序', { left: '從左到右', right: '從右到左', middle: '從中間往外' }),
  size: num(1, '字的大小', { min: 0.45, max: 1.1, unit: '×' }),
  sag: num(1, '鬆緊', { min: 0.35, max: 1.35, unit: '×', hint: '低：繃得緊；高：垂得深' }),
  gravity: num(1, '重力', { min: 0.35, max: 1.8, unit: 'g', hint: '低的時候像慢動作' }),
  bounce: num(0.5, '回彈', { min: 0, max: 1, hint: '落下後還要晃多久' }),
  depth: num(1, '鐵的厚度', { min: 0.15, max: 1.6, unit: '×' }),
  light: num(-38, '主燈方向', { min: -70, max: 70, step: 1, unit: '°', hint: '負值從左邊來；影子往反方向' }),
};
type SagOptions = Values<typeof sagParams>;

const SAG_FAR = 3.4;          // from the lens to the plane of the letters; the frame is one unit high
const SAG_AXIS = 0.98;        // height of the lens
const SAG_OPEN = 0.5 / 24;    // the shutter

/** A plane at depth z, seen through the lens: scale, shift. */
const sagPlane = (z: number, side: number): [number, number, number] => { const a = 1 + z / SAG_FAR; return [a, side * (1 - a), SAG_AXIS * (1 - a)]; };

const sagIronSlots = ['corner', 'rect', 'pose', 'rush', 'tile', 'cell'] as const;
const sagBandSlots = ['seat', 'made', 'lies', 'thin'] as const;

function sagMount(host: Host<SagOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const wall = g.program(quadVert, sagWallFrag);
  const irons = g.program(sagIronVert, sagIronFrag);
  const ironShade = g.program(sagIronVert, sagIronShadeFrag);
  const band = g.program(sagBandVert, sagBandFrag);
  const bandShade = g.program(sagBandVert, sagBandShadeFrag);
  const orb = g.program(sagBallVert, sagBallFrag);
  const blur = g.program(quadVert, sagBlurFrag);
  const casting = g.program(quadVert, sagCastFrag);
  const shade = g.target(8, 8), half = g.target(8, 8), pool = g.target(8, 8), pool2 = g.target(8, 8);
  const cast = g.target(256, 256);
  let raw = true;
  const square = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
  const quad = g.mesh({ corner: { size: 2, data: square } }, ['corner']);

  let set: SagSetting | null = null, world: SagWorld | null = null, sim: Sim<SagState> | null = null;
  let laid = 0, simKey = '', leaving = true, shown = 0;
  let atlas: Tex | null = null;
  const tiles = new Map<unknown, [number, number]>();
  let iron: Mesh | null = null, strap: Mesh | null = null;
  let rect = new Float32Array(0), pose = rect, rush = rect, tile = rect, cell = rect;
  let seat = rect, made = rect, lies = rect, slim = rect;
  let cols = 0, fine = 3;
  /** From the outside in, row by row: a side may only be hidden by a front that is nearer to the middle. */
  let queue: number[] = [];
  const even = new Float64Array(1024), felt = new Float64Array(1024);

  const cue = (t0: number): SagCue => {
    const s = host.score, t = leaving ? t0 : Math.min(t0, s.hold - 1e-3);
    return { drop: at(s, 'drop', t), ball: at(s, 'ball', t), give: at(s, 'give', t), pluck: at(s, 'pluck', t), snap: at(s, 'snap', t), left: t >= s.hold ? Math.max(0, s.end - t) : -1 };
  };
  const spot = (x: number, y: number): [number, number] => [(x - 0.5) * set!.wide, 0.5 - y];

  function lay() {
    const o = host.opts;
    set = sagSetting(host.width, host.height, { ...o, tracking: 0 });
    laid++;
    /* every casting once, side by side on one sheet */
    const wide = 2048;
    let x = 0, y = 0, row = 0;
    tiles.clear();
    for (const s of set.shapes) {
      if (x + s.w > wide) { x = 0; y += row; row = 0; }
      tiles.set(s, [x, y]);
      x += s.w;
      row = Math.max(row, s.h);
    }
    const W = Math.max(1, y ? wide : x), Ht = Math.max(1, y + row), data = new Float32Array(W * Ht * 4);
    for (const s of set.shapes) {
      const [tx, ty] = tiles.get(s)!, f = s.field;
      for (let j = 0; j < s.h; j++) for (let i = 0; i < s.w; i++) {
        const k = j * s.w + i, l = i ? k - 1 : k, r = i < s.w - 1 ? k + 1 : k, u = j ? k - s.w : k, d = j < s.h - 1 ? k + s.w : k, q = ((ty + j) * W + tx + i) * 4;
        data[q] = f[k]; data[q + 1] = (f[r] - f[l]) * s.res * 0.5; data[q + 2] = (f[u] - f[d]) * s.res * 0.5;
      }
    }
    if (atlas) gl.deleteTexture(atlas.tex);
    atlas = g.texture({ data, width: W, height: Ht, channels: 4 });

    const n = set.parts.length, parts = set.parts;
    queue = parts.map((_, i) => i).sort((a, b) => parts[a].row - parts[b].row || Math.abs(parts[b].x) - Math.abs(parts[a].x));
    [rect, pose, rush, tile, cell] = [0, 1, 2, 3, 4].map(() => new Float32Array(Math.max(1, n) * 4));
    iron?.dispose();
    iron = g.mesh({ corner: { size: 2, data: square }, ...Object.fromEntries([rect, pose, rush, tile, cell].map((d, i) => [sagIronSlots[i + 1], { size: 4, data: d, instanced: true }])) }, sagIronSlots);
    cols = 0;
  }

  /** The strip of the band: five points across for every column. */
  function strip(sub: number) {
    const s = set!, need = s.rows.reduce((a, r) => a + (r.nodes - 1) * sub + 1, 0);
    if (need === cols && sub === fine) return;
    cols = need;
    fine = sub;
    [seat, made, lies] = [0, 1, 2].map(() => new Float32Array(need * 5 * 4));
    slim = new Float32Array(need * 5);
    const index: number[] = [];
    let c = 0;
    for (const r of s.rows) {
      const m = (r.nodes - 1) * sub + 1;
      for (let i = 0; i < m - 1; i++) for (let j = 0; j < 4; j++) { const a = (c + i) * 5 + j, b = a + 5; index.push(a, b, a + 1, a + 1, b, b + 1); }
      c += m;
    }
    strap?.dispose();
    strap = g.mesh({ seat: { size: 4, data: seat }, made: { size: 4, data: made }, lies: { size: 4, data: lies }, thin: { size: 1, data: slim } }, sagBandSlots, new Uint32Array(index));
  }

  function wake() {
    const o = host.opts, s = host.score;
    const key = JSON.stringify([laid, o.gravity, o.bounce, o.seed, s.hold, s.end, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    world = sagWorld(set!, { gravity: o.gravity, bounce: o.bounce, grip: 0.6, seed: o.seed }, cue, spot);
    sim = new Sim<SagState>({ dt: SAG_DT, every: 24, init: world.init, clone: world.clone, advance: world.advance }, host.input);
  }

  /** Where every letter shows between two planes. */
  function place(s: SagState, dt: number, a: readonly number[], b: readonly number[], spare: number, blurred: boolean, only?: (i: number) => boolean) {
    const S = set!;
    queue.forEach((i, slot) => {
      const q = slot * 4, p = S.parts[i];
      if (s.live[i] !== 1 || (only && !only(i))) { rect.fill(9, q, q + 4); return; }
      const e = S.rows[p.row].em, x = s.bx[i] + s.bu[i] * dt, y = s.by[i] + s.bv[i] * dt, w = s.ba[i] + s.bw[i] * dt, c = Math.cos(w) * e, n = Math.sin(w) * e, B = p.shape.box;
      let x0 = 9, y0 = 9, x1 = -9, y1 = -9;
      for (let k = 0; k < 4; k++) {
        const lx = B[k & 1 ? 2 : 0], ly = B[k & 2 ? 3 : 1], wx = x + c * lx - n * ly, wy = y + n * lx + c * ly;
        for (const f of [a, b]) { const X = wx * f[0] + f[1], Y = wy * f[0] + f[2]; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
      }
      const speed = blurred ? Math.hypot(s.bu[i], s.bv[i]) : 0, moves = speed * SAG_OPEN * host.height * host.dpr > 1.2 || (blurred && Math.abs(s.bw[i]) * p.reach * SAG_OPEN * host.height * host.dpr > 1.2);
      const mx = spare + (moves ? (Math.abs(s.bu[i]) + Math.abs(s.bw[i]) * p.reach) * SAG_OPEN * 0.6 : 0), my = spare + (moves ? (Math.abs(s.bv[i]) + Math.abs(s.bw[i]) * p.reach) * SAG_OPEN * 0.6 : 0);
      rect[q] = x0 - mx; rect[q + 1] = y0 - my; rect[q + 2] = x1 + mx; rect[q + 3] = y1 + my;
      pose[q] = x; pose[q + 1] = y; pose[q + 2] = w; pose[q + 3] = e;
      rush[q] = moves ? s.bu[i] : 0; rush[q + 1] = moves ? s.bv[i] : 0; rush[q + 2] = moves ? s.bw[i] : 0; rush[q + 3] = p.light ? 1 : 0;
      const [tx, ty] = tiles.get(p.shape)!;
      tile[q] = tx; tile[q + 1] = ty; tile[q + 2] = p.shape.w; tile[q + 3] = p.shape.h;
      cell[q] = p.shape.cx; cell[q + 1] = p.shape.cy; cell[q + 2] = p.shape.res; cell[q + 3] = i * 0.37;
    });
    iron!.update('rect', rect); iron!.update('pose', pose); iron!.update('rush', rush); iron!.update('tile', tile); iron!.update('cell', cell);
  }

  /** The band between two planes: the far edge in one, the near edge in the other. */
  function stretch(s: SagState, dt: number, plane: (z: number) => readonly number[], px: number, tremble: number, past: number) {
    const S = set!, sub = fine, mid = (f: Float64Array, i: number, lo: number, hi: number, u: number) => {
      const a = f[Math.max(lo, i - 1)], b = f[i], c = f[Math.min(hi, i + 1)], d = f[Math.min(hi, i + 2)];
      return b + 0.5 * u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a)));
    };
    let v = 0;
    // Rubber has a thickness: it does not follow every corner.
    even.set(s.y);
    felt.set(s.load);
    S.rows.forEach((r, q) => {
      for (let pass = 0; pass < 6; pass++) for (let i = world!.starts[q] + 1, e = world!.starts[q] + r.nodes - 1, was = even[i - 1], wl = felt[i - 1]; i < e; i++) {
        const own = even[i], l = felt[i];
        if (pass < 3) even[i] = own * 0.5 + (was + even[i + 1]) * 0.25;
        felt[i] = l * 0.5 + (wl + felt[i + 1]) * 0.25;
        was = own; wl = l;
      }
    });
    S.rows.forEach((r, q) => {
      const lo = world!.starts[q], hi = lo + r.nodes - 1, ds = (r.right - r.left) / (r.nodes - 1), m = (r.nodes - 1) * sub;
      let strain = 0, first = true;
      for (let c = 0; c <= m; c++) {
        const i = Math.min(hi - 1, lo + Math.floor(c / sub)), u = (c - (i - lo) * sub) / sub;
        const x = mid(s.x, i, lo, hi, u) + mix(s.u[i], s.u[i + 1], u) * dt + (c === 0 ? -past : c === m ? past : 0), y = mid(even, i, lo, hi, u) + mix(s.v[i], s.v[i + 1], u) * dt;
        const dx = s.x[i + 1] - s.x[i], dy = s.y[i + 1] - s.y[i];
        const a = Math.max(lo, i - 1), b = Math.min(hi, i + 2);
        const slope = mix((even[i + 1] - even[a]) / (s.x[i + 1] - s.x[a] || 1), (even[b] - even[i]) / (s.x[b] - s.x[i] || 1), u);
        const now = clamp((Math.hypot(dx, dy) / ds - 1) / 0.12), load = mix(felt[i], felt[i + 1], u);
        // Neighbours share what one place feels.
        const ease = first ? 1 : 0.3 / sub * 1.6;
        strain += (now - strain) * ease; first = false;
        const drawn = strain * (1 - 0.45 * clamp(load * 9)), thin = 1 / (1 + 1.05 * drawn), deep = (S.strap / 2) * thin, thick = S.gauge * thin, steep = Math.sqrt(1 + slope * slope);
        const curl = Math.min(0.006, load * 0.10), turn = clamp(mix(s.turn[i], s.turn[i + 1], u), -0.4, 0.4) * 0.5;
        const top = y + (S.gauge / 2) * steep, F = plane(-deep), N = plane(deep);
        const far = (top + curl - turn * deep) * F[0] + F[2], edge = (top + curl + turn * deep) * N[0] + N[2], low = (top + curl + turn * deep - thick * steep) * N[0] + N[2];
        const xf = x * F[0] + F[1], xn = x * N[0] + N[1], shake = Math.abs(mix(s.v[i], s.v[i + 1], u)) * SAG_OPEN + tremble * Math.sin((Math.PI * c) / m);
        const more = (Math.max(shake, px * steep) / 2 + px * 1.5 * steep);
        for (let j = 0; j < 5; j++, v += 4) {
          seat[v] = j < 2 ? xf : xn; seat[v + 1] = j === 0 ? far + more : j === 1 ? far : j === 2 ? edge : j === 3 ? low : low - more; seat[v + 2] = far; seat[v + 3] = edge;
          made[v] = low; made[v + 1] = (i - lo + u) * ds; made[v + 2] = drawn; slim[v / 4] = thin; made[v + 3] = shake;
          lies[v] = x; lies[v + 1] = y; lies[v + 2] = slope; lies[v + 3] = load;
        }
      }
    });
    strap!.update('seat', seat); strap!.update('made', made); strap!.update('lies', lies); strap!.update('thin', slim);
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!set || ['*', 'size', 'font', 'text', 'seed', 'last', 'order', 'sag', 'depth'].some((k) => changed.has(k))) lay();
      return Math.max(1, set!.parts.length);
    },
    onInput: (t) => sim?.forget(t),
    grab(x, y) {
      if (!sim || !world) return false;
      const [px, py] = spot(x, y);
      return !!world.find(sim.at(shown), px, py);
    },
    draw({ t, clock, quality }) {
      const o = host.opts, score = host.score, S = set!, Hh = g.canvas.height;
      wake();
      // Past the hold either the way out is played or a visitor's take goes on: two different futures.
      if (clock > score.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(score.hold); }
      shown = clock;
      const s = sim!.at(clock), dt = clock - Math.floor(clock / SAG_DT + 1e-6) * SAG_DT, n = S.parts.length;
      const side = at(score, 'camera', t) * 0.35, px = 1 / Hh;
      const a = (o.light * Math.PI) / 180, lamp = [Math.sin(a) * 2.3, Math.cos(a) * 1.75, 1.55];
      const k = [Math.sin(a) * 1.02, Math.cos(a) * 1.02];         // how far the light moves sideways for every step towards the wall
      if (raw) {
        raw = false;
        g.blend('off');
        g.begin(cast); casting.use(); g.draw();
        gl.bindTexture(gl.TEXTURE_2D, cast.tex);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);
      }

      const view = (z: number) => sagPlane(z, side);
      const A = 1 - S.gap / SAG_FAR, onWall = (z: number) => [A, side * (1 - A) - k[0] * (z + S.gap) * A, SAG_AXIS * (1 - A) - k[1] * (z + S.gap) * A];
      const front = view(S.depth / 2), back = view(-S.depth / 2), wide = S.wide;
      strip(quality > 0.6 ? 3 : 2);

      /* the small map: on the wall in red and green, in the plane of the letters in blue and alpha */
      const mh = clamp(Math.round(Hh / 3.6), 72, 200), mw = Math.round(mh * wide), soft = 1.5 / mh;
      g.resize(shade, mw, mh);
      g.resize(half, mw, mh);
      g.begin(shade);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_COLOR);
      const ball = S.ball && s.live[n] === 1 ? S.ball : null;
      const bx = ball ? s.bx[n] + s.bu[n] * dt : 0, by = ball ? s.by[n] + s.bv[n] * dt : 0;
      for (const plane of [0, 1]) {
        const f = plane ? view(S.depth / 2) : onWall(S.depth / 2), b = plane ? view(-S.depth / 2) : onWall(-S.depth / 2);
        gl.colorMask(!plane, false, !!plane, false);
        if (n) { place(s, dt, f, b, soft * 2, false); ironShade.use({ atlas: atlas!, atlasSize: [atlas!.width, atlas!.height], front: f, back: b, soft: soft * 1.5, wide }); g.draw(iron!, gl.TRIANGLE_STRIP); }
        if (ball) {
          const m = plane ? view(0) : onWall(0), cx = bx * m[0] + m[1], cy = by * m[0] + m[2], R = ball.r + soft * 2;
          orb.use({ rect: [cx - R, cy - R, cx + R, cy + R], ball: [cx, cy, ball.r, 0], rush: [0, 0], wide, pixel: soft, soft, flat_: 1, shots: 1 });
          g.draw(quad, gl.TRIANGLE_STRIP);
        }
        gl.colorMask(false, !plane, false, !!plane);
        stretch(s, dt, plane ? view : onWall, soft, 0, plane ? 0 : 1);
        bandShade.use({ wide, soft: soft * 1.5 });
        g.draw(strap!);
      }
      gl.colorMask(true, true, true, true);
      g.blend('off');
      /* the wall is far away: its half of the map goes on into a smaller one and gets much softer */
      const ph = clamp(Math.round(mh / 2), 48, 100), pw = Math.round(ph * wide);
      g.resize(pool, pw, ph);
      g.resize(pool2, pw, ph);
      let from: typeof shade = shade;
      const far = clamp(S.gap / 0.17, 0.55, 1);
      for (const reach of [0.0060 * far, 0.0105 * far]) {
        g.begin(pool2, null); blur.use({ src: from, way: [reach / wide, 0] }); g.draw();
        g.begin(pool, null); blur.use({ src: pool2, way: [0, reach] }); g.draw();
        from = pool;
      }
      for (const reach of [0.0042, 0.0070]) {
        g.begin(half, null); blur.use({ src: shade, way: [reach / wide, 0] }); g.draw();
        g.begin(shade, null); blur.use({ src: half, way: [0, reach] }); g.draw();
      }

      /* the picture */
      const [gr, gg, gb, ga] = rgba(o.ground), red = linear(o.rubber).slice(0, 3), own = linear(o.iron).slice(0, 3), pale = linear('#f2f2ee').slice(0, 3);
      g.begin(null);
      wall.use({ pool, ground: [gr, gg, gb], wide, bare: ga < 0.5 ? 1 : 0, lamp: lamp.slice(0, 2) });
      g.draw();
      g.blend('over');
      stretch(s, dt, view, px, at(score, 'hum', t) * 0.012, 0);
      /* on its way to a lower band a letter passes in front of what is above */
      const later = (i: number) => { const p = S.parts[i], r = S.rows[p.row]; return p.row > 0 && s.by[i] - p.reach > r.y - r.sag + 0.02 && s.by[i] + p.reach > S.rows[p.row - 1].y - S.rows[p.row - 1].sag - S.rows[p.row - 1].sink - S.strap * 0.4; };
      let some = false;
      for (let i = 0; i < n && S.rows.length > 1; i++) some ||= s.live[i] === 1 && later(i);
      if (n) place(s, dt, front, back, px * 2, true, some ? (i) => !later(i) : undefined);
      const look = { grit: cast, shade, red, lampAt: lamp, pixel: px, wide, foot: S.depth / S.strap / 2, glass: 1, side };
      const shots = quality > 0.75 ? 10 : 7;
      band.use({ ...look, only: 0 }); g.draw(strap!);
      const cast_ = () => {
        irons.use({ atlas: atlas!, atlasSize: [atlas!.width, atlas!.height], front, back, grit: cast, shade, iron: own, light_: pale, red, lampAt: lamp, pixel: px, open_: SAG_OPEN, wide, rough: 0.55, grainAt: 1, shots });
        g.draw(iron!, gl.TRIANGLE_STRIP);
      };
      if (n) cast_();
      if (ball) {
        const go = [s.bu[n] * SAG_OPEN, s.bv[n] * SAG_OPEN], R = ball.r + px * 2;
        orb.use({ rect: [bx - R - Math.abs(go[0]), by - R - Math.abs(go[1]), bx + R + Math.abs(go[0]), by + R + Math.abs(go[1])], ball: [bx, by, ball.r, 0], rush: go, light_: pale, red, lampAt: lamp, pixel: px, soft: px, flat_: 0, shade, wide, shots });
        g.draw(quad, gl.TRIANGLE_STRIP);
      }
      band.use({ ...look, only: 1 }); g.draw(strap!);
      if (some) { place(s, dt, front, back, px * 2, true, later); cast_(); }
      g.blend('off');
    },
    dispose: () => g.dispose(),
  };
}

const sag = define({
  id: 'sag',
  params: sagParams,
  score: sagScore,
  mount: sagMount,
  poster: 0.93,
  ratio: 0.5,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3.6,
  say: (o) => o.text,
});

export type { Piece, ScoreEdit, Key, Ease };
export { sag };
