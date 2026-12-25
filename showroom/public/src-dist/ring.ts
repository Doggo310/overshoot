/**
 * 同心  Ring
 * 一個大字切成同心圓環，像轉保險箱一樣一環一環轉回原位，最後全部轉成一面靶。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { ring } from './ring';
 *   const piece = ring('#stage', { text: 'R' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 ring.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={ring} style={{ height: 480 }} />，選項寫成屬性。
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
 * 軌道　heavy 外圈、middle 中圈、light 內圈、red 紅環、drain 紅色退去、late 慢半拍、whole 整體轉動、run 一起跑、close 拉成圓、thud 關上的震動、next 換字、open 收回來
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 一個字或兩個字母最有份量，撐滿畫面；用空格分開的詞（最多四個）會一個接一個上場。
 * · 打散的角度是算出來的：每一環都轉到筆畫還留在畫面裡、又跟隔壁接不起來的位置。不喜歡就換一個隨機種子。
 * · 全部歸位時就是一個完整的字，環和環之間沒有接縫，放多大都一樣。
 * · 退場時每一環按簡單的倍數一起轉，墨跡沿著環拉滿，字變成同心的靶；多個詞就在這一刻換字。
 * · 圓心放在字的角落，弧線會變大；放在正中間就像靶心。
 * · 轉得快的環糊成一整片灰，是照每一點經過多少筆畫算的，不是疊影。
 *
 * 選項
 *   text         'R'                   文字，最多 40 字          文字：一個字最有份量；空格分開的詞會一個接一個上場，最多四個
 *   font         字重與字體名稱                                  字體
 *                '900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   ink          '#0a0a0a'             顏色                      字色
 *   paper        '#f4f4f2'             顏色或 'transparent'      底色
 *   accent       '#f0240a'             顏色                      紅環顏色：還沒歸位的最後一環
 *   rings        8                     4–12                      環數
 *   uneven       0.8                   0–1.4                     粗細差：0 = 每環一樣寬
 *   cx           -0.45                 -0.9–0.9                  圓心左右：0 = 字的正中間，±1 = 字的邊
 *   cy           0.35                  -0.9–0.9                  圓心上下
 *   mass         0.6                   0–1                       輕重差：大：外圈沉、內圈輕快；0：每環一樣
 *   kick         0.6                   0–1                       咬合力道：歸位那一下的震動，會傳到隔壁的環
 *   trace        0.35                  0–1                       紅線粗細：紅環歸位後，沿著切口留下的那條線；0 = 不留
 *   shutter      200                   0–360 °                   快門角度：拖影的長度，0 = 關閉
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

/* ============================================================================ pieces/ring/plan */

const RING_MAX = 12;
/** Columns of the polar table: how finely a full turn is stored. */
const RING_TURN = 2048;
const RING_ROWS = 768;

/** One letter (or two, or a short text) set as large as the stage takes, and everything the shader wants to know about it. */
interface RingGlyph {
  /** Distance to the edge and the direction of the nearest edge, four numbers per texel. World units, y down. */
  field: Float32Array;
  width: number;
  height: number;
  /** Centre and half size of the bitmap in the world. */
  box: [number, number, number, number];
  /** Middle of the ink and half its size. */
  ink: [number, number, number, number];
  cover: (x: number, y: number, soft: number) => number;
}

/** What is shown one after the other: words, up to four; a longer text stays together as one block. */
function ringSteps(said: string): string[] {
  const words = said.split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  return words.length <= 4 && words.every((w) => graphemes(w).length <= 10) ? words : [words.join(' ')];
}

/** Ways of breaking a text into rows. Words stay whole; one long word may be cut when the stage is tall. */
function ringBreaks(said: string): { rows: string[]; cost: number }[] {
  const g = graphemes(said);
  if (!said.includes(' ')) {
    const cjk = g.some(isCjk);
    return [1, 2, 3, 4, 5].filter((n) => n === 1 || g.length >= n * (cjk ? 1 : 3)).map((n) => ({
      rows: Array.from({ length: n }, (_, i) => g.slice(Math.round((g.length * i) / n), Math.round((g.length * (i + 1)) / n)).join('')),
      cost: cjk ? 1 : 0.8 ** (n - 1),
    }));
  }
  const words = said.split(' ');
  return Array.from({ length: Math.min(8, words.length) }, (_, k) => {
    const rows: string[] = [];
    let i = 0;
    for (let r = 0; r <= k; r++) {
      const want = graphemes(words.slice(i).join(' ')).length / (k + 1 - r);
      let row = '';
      while (i < words.length && (!row || (words.length - i > k - r && graphemes(`${row} ${words[i]}`).length <= want + 1.5))) row = row ? `${row} ${words[i++]}` : words[i++];
      rows.push(row);
    }
    while (i < words.length) rows[k] += ` ${words[i++]}`;
    return { rows, cost: 1 };
  });
}

const RING_EM = 200;

/** Ink measured, not the font's box: the letter itself touches the margins. */
function ringGlyph(said: string, font: string, half: readonly [number, number], centre: readonly [number, number], pixels: number): RingGlyph | null {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const margin = 0.075;
  let best: { rows: { block: TextBlock; left: number; width: number; y: number }[]; w: number; h: number; k: number } | null = null;
  let most = 0;
  for (const { rows: way, cost } of ringBreaks(said)) {
    ctx.font = fontAt(font, RING_EM);
    let h = 0;
    const rows = way.map((line, n) => {
      const block = layoutText(line, { font, size: RING_EM, tracking: -0.035 });
      let l = 1e9, r = -1e9, up = -1e9, down = -1e9;
      for (const q of block.glyphs) {
        const m = ctx.measureText(q.ch);
        l = Math.min(l, q.x - m.actualBoundingBoxLeft); r = Math.max(r, q.x + m.actualBoundingBoxRight);
        up = Math.max(up, m.actualBoundingBoxAscent); down = Math.max(down, m.actualBoundingBoxDescent);
      }
      const y = h + (n ? 0.07 * RING_EM : 0) + up;
      h = y + down;
      return { block, left: l, width: r - l, y };
    });
    if (rows.some((r) => !(r.width > 0)) || !(h > 0)) continue;
    const w = Math.max(...rows.map((r) => r.width));
    const k = Math.min((half[0] * 2 - margin * 2) / w, (half[1] * 2 - margin * 2) / h);
    if (k * cost > most) { most = k * cost; best = { rows, w, h, k }; }
  }
  if (!best) return null;
  const { rows, w, h, k } = best;
  const pad = 6;
  const f = Math.min(1080 / Math.max(w, h), Math.max(480 / Math.max(w, h), pixels * k));
  const width = Math.ceil(w * f) + pad * 2, height = Math.ceil(h * f) + pad * 2;
  c.width = width;
  c.height = height;
  for (const r of rows) {
    ctx.setTransform(f, 0, 0, f, pad + ((w - r.width) / 2 - r.left) * f, pad + r.y * f);
    ctx.font = fontAt(font, RING_EM);
    for (const g of r.block.glyphs) ctx.fillText(g.ch, g.x, 0);
  }
  const px = ctx.getImageData(0, 0, width, height).data;
  const data = new Uint8ClampedArray(width * height);
  let coloured = 0;
  for (let i = 0; i < data.length; i++) {
    // Type is drawn black. What comes out in colour is an emoji: its light parts become ink, its dark lines stay open.
    const light = Math.max(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]);
    data[i] = px[i * 4 + 3];
    if (light > 30) coloured++;
  }
  if (coloured > data.length / 50) for (let i = 0; i < data.length; i++) data[i] = data[i] * clamp((Math.max(px[i * 4], px[i * 4 + 1]) - 150) / 50);
  const d = distanceField({ data, width, height });
  const unit = k / f;
  const field = new Float32Array(width * height * 4);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      const gx = d[x < width - 1 ? i + 1 : i] - d[x ? i - 1 : i], gy = d[y < height - 1 ? i + width : i] - d[y ? i - width : i];
      const n = Math.hypot(gx, gy) || 1;
      field[i * 4] = d[i] * unit;
      field[i * 4 + 1] = gx / n;
      field[i * 4 + 2] = gy / n;
    }
  }
  // Where the stage has room to spare, the letter moves over and the rings get the middle.
  const ink: [number, number] = [(w * k) / 2, (h * k) / 2];
  // On a tall stage it stands at the foot, so that the rings are cut by two sides and the empty part is one.
  const over = [0, 1].map((a) => {
    const room = Math.max(0, half[a] - margin - ink[a]);
    return a && half[1] > half[0] * 1.3 ? room : clamp(-centre[a] * ink[a] * 0.6, -room, room);
  });
  const box: RingGlyph['box'] = [over[0], over[1], (width / 2) * unit, (height / 2) * unit];
  return {
    field, width, height, box, ink: [over[0], over[1], ink[0], ink[1]],
    cover(x, y, soft) {
      const u = (x - box[0] + box[2]) / unit - 0.5, v = (y - box[1] + box[3]) / unit - 0.5;
      if (u < 0 || v < 0 || u >= width - 1 || v >= height - 1) return 0;
      const a = u | 0, b = v | 0, i = b * width + a, p = u - a, q = v - b;
      return clamp(0.5 - ((d[i] * (1 - p) + d[i + 1] * p) * (1 - q) + (d[i + width] * (1 - p) + d[i + width + 1] * p) * q) * unit / soft);
    },
  };
}

/** The cut: where the rings lie, how far each is turned away, who turns with whom. */
interface RingCut {
  centre: [number, number];
  /** Radii, from 0 to the outside; ring i lies between edge[i] and edge[i + 1]. */
  edge: Float32Array;
  count: number;
  /** How far each ring is turned in the first frame, radians. */
  away: number[];
  /** 0 = heavy, 1 = middle, 2 = light, 3 = the red one. */
  voice: number[];
  /** When within its voice, in units of the track's own stagger. */
  turn: number[];
  /** When it joins the target, 0 to 1, the red one last. */
  join: number[];
  red: number;
  /** The neighbour that is knocked off its place when the red one lands. */
  late: number;
  /** Scraps of the red ring that stay black: where that stretch begins and how long it is, in turns. */
  scrap: [number, number];
  /** Running sum of ink along every circle, for motion blur of any length in two look-ups. */
  sums: Float32Array;
  rows: number;
}
interface RingRule { rings: number; uneven: number; cx: number; cy: number; seed: number; half: readonly [number, number] }
/** How much ink a ring holds, and how much of the ring that is. */
interface RingInk { ink: number[]; room: number[] }

/** The same count and the same red ring for every word, so that one can turn into the other. */
function ringCuts(glyphs: readonly (RingGlyph | null)[], o: RingRule): (RingCut | null)[] {
  const n = clamp(Math.round(o.rings), 3, RING_MAX);
  const raw = glyphs.map((g, k) => g && ringTable(g, { ...o, rings: n, seed: o.seed + 9 + k * 7 }));
  // The red one has something to show, but is no closed ring; never the disc in the middle, never the rim.
  const show = (i: number) => raw.reduce((a, c) => a + (c ? c.ink[i] * (1 - c.ink[i] / c.room[i]) ** 1.3 : 0), 0);
  let red = Math.min(1, n - 1);
  for (let i = 1; i < n - 1; i++) if (show(i) > show(red)) red = i;
  return raw.map((c, k) => c && ringRoles(c, red, o.half, o.seed + 9 + k * 7));
}

type RingTable = Pick<RingCut, 'centre' | 'edge' | 'count' | 'sums' | 'rows'> & RingInk;
function ringTable(g: RingGlyph, o: RingRule): RingTable {
  const n = o.rings;
  const centre: [number, number] = [g.ink[0] + o.cx * g.ink[2], g.ink[1] + o.cy * g.ink[3]];
  // As far as there is ink.
  let far = 0;
  for (let y = 0; y < g.height; y += 2) for (let x = 0; x < g.width; x += 2) {
    if (g.field[(y * g.width + x) * 4] < 0) far = Math.max(far, Math.hypot(((x + 0.5) / g.width * 2 - 1) * g.box[2] + g.box[0] - centre[0], ((y + 0.5) / g.height * 2 - 1) * g.box[3] + g.box[1] - centre[1]));
  }
  far = Math.max(0.1, far * 1.004);
  // Broad and narrow take turns, never by the same amount.
  const wide = Array.from({ length: n }, (_, i) => Math.exp(o.uneven * ((i % 2 ? -1 : 1) * (0.45 + 0.75 * hash(i, o.seed, 3)) + 0.5 * (hash(i, o.seed, 4) - 0.5))) * (i ? 1 : 1.25));
  const all = wide.reduce((a, b) => a + b, 0);
  const edge = new Float32Array(RING_MAX + 1).fill(1e3);
  edge[0] = 0;
  for (let i = 0, s = 0; i < n; i++) edge[i + 1] = ((s += wide[i]) / all) * far;

  const rows = RING_ROWS, sums = new Float32Array(rows * (RING_TURN + 1));
  const ink = new Array<number>(n).fill(0), room = new Array<number>(n).fill(1e-6);
  for (let j = 0; j < rows; j++) {
    const r = ((j + 0.5) / rows) * far, soft = Math.max((r * Math.PI * 2) / RING_TURN, far / rows);
    let ring = 0;
    while (ring < n - 1 && r > edge[ring + 1]) ring++;
    let s = 0;
    for (let i = 0; i < RING_TURN; i++) {
      const a = ((i + 0.5) / RING_TURN) * Math.PI * 2;
      s += g.cover(centre[0] + Math.cos(a) * r, centre[1] + Math.sin(a) * r, soft);
      sums[j * (RING_TURN + 1) + i + 1] = s;
    }
    ink[ring] += s * r;
    room[ring] += RING_TURN * r;
  }
  return { centre, edge, count: n, sums, rows, ink, room };
}

function ringRoles(c: RingTable, red: number, half: readonly [number, number], seed: number): RingCut {
  const { centre, edge, count: n, sums, rows } = c;
  const voice: number[] = [], turn: number[] = [], join: number[] = [];
  const others = Array.from({ length: n }, (_, i) => i).filter((i) => i !== red);
  const scrap = ringScrap(c, red);
  const away = ringAway({ ...c, red, scrap }, half, seed);
  for (let i = 0; i < n; i++) {
    const k = others.indexOf(i), third = Math.min(2, Math.floor((k / others.length) * 3));
    voice.push(i === red ? 3 : 2 - third);
    turn.push(0);
    join.push(i === red ? 1 : (0.72 * k) / Math.max(1, others.length - 1));
  }
  for (let v = 0; v < 3; v++) {
    const mine = others.filter((i) => voice[i] === v);
    // The rim goes first among the heavy; elsewhere the order is mixed. The rests between them are unequal.
    mine.sort((a, b) => (v === 0 ? b - a : hash(a, seed, 7) - hash(b, seed, 7)));
    mine.forEach((i, k) => { turn[i] = [0, 1, 1.55, 2.6][k] ?? k; });
  }
  let late = red ? red - 1 : 0;
  for (const i of [red - 2, red + 1, red + 2]) if (i > 0 && i < n && c.ink[i] > c.ink[late]) late = i;
  return { centre, edge, count: n, away, voice, turn, join, red, late, scrap, sums, rows };
}

const RING_BINS = 256;
/** Small pieces of the red ring, far from its main one, would look like a mistake in red. */
function ringScrap(c: RingTable, red: number): [number, number] {
  const ink = new Array<number>(RING_BINS).fill(0), k = RING_TURN / RING_BINS, far = c.edge[c.count];
  for (let j = 0; j < c.rows; j++) {
    const r = ((j + 0.5) / c.rows) * far;
    if (r <= c.edge[red] || r >= c.edge[red + 1]) continue;
    for (let b = 0, at = j * (RING_TURN + 1); b < RING_BINS; b++) ink[b] += (c.sums[at + (b + 1) * k] - c.sums[at + b * k]) * r;
  }
  const gap = ink.findIndex((v) => v <= 0);
  if (gap < 0) return [0, 0];
  // Pieces, going round from a gap.
  const pieces: { a: number; b: number; ink: number }[] = [];
  for (let q = 1; q <= RING_BINS; q++) {
    const v = ink[(gap + q) % RING_BINS], open = pieces[pieces.length - 1];
    if (v <= 0) continue;
    if (open && open.b === q) { open.b = q + 1; open.ink += v; } else pieces.push({ a: q, b: q + 1, ink: v });
  }
  const most = Math.max(...pieces.map((p) => p.ink)), big = pieces.filter((p) => p.ink > 0.3 * most);
  let best: [number, number] = [0, 0];
  big.forEach((p, i) => {
    const next = big[(i + 1) % big.length], end = i + 1 < big.length ? next.a : next.a + RING_BINS;
    const small = pieces.some((s) => (s.a >= p.b && s.b <= end) || (s.a + RING_BINS >= p.b && s.b + RING_BINS <= end));
    if (small && end - p.b > best[1] * RING_BINS) best = [((gap + p.b) % RING_BINS) / RING_BINS, (end - p.b) / RING_BINS];
  });
  return best;
}

/**
 * The first picture. Each ring is turned to where its ink stays on the stage, lands where the stage is still empty,
 * and does not run on into its neighbour's: from the rim inwards, best place first, the seed deciding between good ones.
 */
function ringAway(c: Pick<RingCut, 'centre' | 'edge' | 'count' | 'sums' | 'rows' | 'red' | 'scrap'>, half: readonly [number, number], seed: number): number[] {
  const n = c.count, far = c.edge[n], bins = 96, cells = 6;
  const scrap = (b: number) => { const a = (b + 0.5) / bins - c.scrap[0]; return a - Math.floor(a) < c.scrap[1]; };
  const taken = new Float32Array(cells * cells);
  const row = (r: number) => clamp(Math.floor((r / far) * c.rows), 0, c.rows - 1) * (RING_TURN + 1);
  const part = (r: number, b: number) => { const at = row(r), k = RING_TURN / bins; return (c.sums[at + (b + 1) * k] - c.sums[at + b * k]) / k; };
  const away = new Array<number>(n).fill(0);
  let outer: number[] | null = null; // ink of the ring outside this one, along the shared edge
  for (let i = n - 1; i >= 0; i--) {
    const radii = [0.17, 0.5, 0.83].map((f) => mix(c.edge[i], c.edge[i + 1], f));
    const ink = radii.map((r) => Array.from({ length: bins }, (_, b) => part(r, b)));
    const edgeInk = Array.from({ length: bins }, (_, b) => part(c.edge[i + 1] - 1.5 * (far / c.rows), b));
    const all = ink.reduce((a, l, k) => a + l.reduce((x, y) => x + y, 0) * radii[k], 0) || 1;
    let best = -1e9;
    for (let q = 10; q <= bins - 10; q++) {
      let seen = 0, fresh = 0, meet = 0, joint = 0;
      ink.forEach((l, k) => l.forEach((v, b) => {
        if (!v) return;
        const a = ((b + q + 0.5) / bins) * Math.PI * 2;
        const u = (c.centre[0] + Math.cos(a) * radii[k] + half[0]) / (2 * half[0]), w = (c.centre[1] + Math.sin(a) * radii[k] + half[1]) / (2 * half[1]);
        if (u < 0 || w < 0 || u >= 1 || w >= 1) return;
        seen += v * radii[k] * (i === c.red && scrap(b) ? -4 : 1);
        fresh += (v * radii[k]) / (1 + taken[Math.floor(w * cells) * cells + Math.floor(u * cells)]);
      }));
      if (outer) for (let b = 0; b < bins; b++) { const v = edgeInk[(b - q + bins) % bins], w = outer[b]; meet += v * w; joint += Math.min(1, v + w); }
      const value = ((i === c.red ? 2.4 : 0.9) * seen + 1.1 * fresh) / all - 0.8 * (joint ? meet / joint : 0) + 0.5 * hash(q, seed, 31 + i);
      if (value > best) { best = value; away[i] = q; }
    }
    const q = away[i];
    ink.forEach((l, k) => l.forEach((v, b) => {
      const a = ((b + q + 0.5) / bins) * Math.PI * 2;
      const u = Math.floor(((c.centre[0] + Math.cos(a) * radii[k] + half[0]) / (2 * half[0])) * cells), w = Math.floor(((c.centre[1] + Math.sin(a) * radii[k] + half[1]) / (2 * half[1])) * cells);
      if (u >= 0 && w >= 0 && u < cells && w < cells) taken[w * cells + u] += (v * radii[k] * (c.edge[i + 1] - c.edge[i]) * 12) / bins / (half[0] * half[1]);
    }));
    const inner = Array.from({ length: bins }, (_, b) => part(c.edge[i] + 1.5 * (far / c.rows), b));
    outer = Array.from({ length: bins }, (_, b) => inner[(b - q + bins) % bins]);
    away[i] = ((q > bins / 2 ? q - bins : q) / bins) * Math.PI * 2;
  }
  return away;
}

/* =========================================================================== pieces/ring/paint */

/*
 Rings are painted straight in their colours, each by the shortest way: closed ones flat, resting ones from the edge
 itself, fast ones from running sums. Then the cuts are gone over with a pen a few pixels wide that sees both
 neighbours, part and counterpart, so the parts always add up to the whole letter and there is no seam to hide.
 Loops that run once or not at all stand where one would write if: some machines work through both sides of an if.
*/
const RING_SEGMENTS = 120;
/** plain: at rest and not the red one. join: a cut between two that rest; seam: any other cut. */
type RingWay = 'flat' | 'plain' | 'rest' | 'fast' | 'join' | 'seam';

const ringVert = `#version 300 es
precision highp float;
uniform vec2 halfs;
uniform vec2 centre;
uniform vec2 rim;     // inner and outer radius
void main() {
  int k = gl_VertexID / 2;
  float a = float(k == ${RING_SEGMENTS} ? 0 : k) * ${((Math.PI * 2) / RING_SEGMENTS).toFixed(9)};
  float r = gl_VertexID % 2 == 0 ? rim.x : rim.y * ${(1 / Math.cos(Math.PI / RING_SEGMENTS)).toFixed(6)};
  vec2 p = (centre + vec2(cos(a), sin(a)) * r) / halfs;
  gl_Position = vec4(p.x, -p.y, 0.0, 1.0);
}`;
const ringFlatFrag = `#version 300 es
precision highp float;
out vec4 o;
uniform vec4 flat_;
void main() { o = flat_; }`;
const ringFrag = (way: Exclude<RingWay, 'flat'>) => `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
out vec4 o;
uniform vec2 halfs;
uniform vec2 centre;
uniform float px;
uniform vec4 cut[2];    // of this ring and of the one outside it: from, to; where it begins in the letter, how much wider it is there
uniform vec4 pose[2];   // cos, sin, the angle swept while the shutter is open, and how far the ring's ink runs out along it
uniform vec4 goal[2];   // what it runs out into: 1 a closed ring of ink, 0 of paper; which way it trails; is it red; is it there
uniform vec3 red;       // how much of its width is red; the stretch of it that stays black
uniform sampler2D field;
uniform sampler2D sums;
uniform vec4 box;       // the letter's bitmap, seen from the middle of the rings
uniform vec2 table;     // radius the table reaches, its rows
uniform vec4 ink;
uniform vec4 paper;
uniform vec4 accent;
uniform vec4 flats[3];  // the three once more, as they go to the screen
const float TAU = 6.2831853;
${glslKit}
${way !== 'fast' && way !== 'seam' ? '' : `// Interpolated by hand: 32-bit textures do not filter everywhere.
vec2 summed(float turns, int row) {
  float n = ${RING_TURN}.0;
  float whole = floor(turns);
  float x = (turns - whole) * n;
  float i = min(floor(x), n - 1.0);
  int c = int(i);
  vec2 a = vec2(texelFetch(sums, ivec2(c, row), 0).r, texelFetch(sums, ivec2(c, row + 1), 0).r);
  vec2 b = vec2(texelFetch(sums, ivec2(c + 1, row), 0).r, texelFetch(sums, ivec2(c + 1, row + 1), 0).r);
  vec2 e = vec2(0.0);
  int past = whole == 0.0 ? 0 : 1;
  for (int k = 0; k < 1 && k < past; k++) e = whole * vec2(texelFetch(sums, ivec2(${RING_TURN}, row), 0).r, texelFetch(sums, ivec2(${RING_TURN}, row + 1), 0).r);
  return mix(a, b, x - i) + e;
}
// The ink on the arc that went by, as the difference of two running sums. Exact for any speed.
// Running out: any ink on that arc is enough to fill it (or any paper to empty it), and the edge stays sharp.
float inkFast(vec4 p, vec2 way, float turn, float at, float r) {
  float soft = max(p.z, px / max(r, px));
  float w = max(p.w * TAU, soft);
  float mid = turn - way.y * 0.5 * (w - soft) / TAU;
  float y = clamp(at / table.x * table.y - 0.5, 0.0, table.y - 1.001);
  float j = floor(y);
  vec2 s = (summed(mid + w * 0.5 / TAU, int(j)) - summed(mid - w * 0.5 / TAU, int(j))) / (w / TAU * ${RING_TURN}.0);
  float f = clamp(mix(s.x, s.y, y - j), 0.0, 1.0);
  float c = way.x > 0.5 ? clamp(f * w / soft, 0.0, 1.0) : 1.0 - clamp((1.0 - f) * w / soft, 0.0, 1.0);
  return mix(c, way.x, smoothstep(0.93, 1.0, p.w));
}`}
${way === 'fast' ? '' : `// Standing still or nearly so: the edge itself, straight from the distance field.
float inkRest(vec4 p, vec2 l, int taps) {
  float c = 0.0;
  float part = p.z / float(taps);
  for (int k = 0; k < 5 && k < taps; k++) {
    float a = (float(k) + 0.5) * part - 0.5 * p.z;
    vec2 u = (vec2(l.x - l.y * a, l.y + l.x * a) - box.xy) / box.zw * 0.5 + 0.5;
    vec4 f = textureLod(field, u, 0.0);
    vec2 in_ = step(abs(u - 0.5), vec2(0.5));
    c += in_.x * in_.y * clamp(0.5 - f.x / (px + part * abs(f.z * l.x - f.y * l.y)), 0.0, 1.0);
  }
  return c / float(taps);
}`}
// Black and red ink of one of the two rings at this pixel.
vec2 inkOf(int i, vec2 q, float r) {
  vec4 p = pose[i];
  float at = cut[i].z + (r - cut[i].x) * cut[i].w;   // the same place in the letter
  vec2 l = vec2(q.x * p.x + q.y * p.y, q.y * p.x - q.x * p.y) * (at / max(r, 0.00001));
  float arc = p.z * r / px;
${way === 'plain' ? '' : '  float turn = fract(atan(l.y, l.x + 0.0000001) / TAU);\n'}  float c = ${way === 'plain' || way === 'rest' || way === 'join' ? 'inkRest(p, l, arc < 0.6 ? 1 : arc < 2.5 ? 3 : 5)' : way === 'fast' ? 'inkFast(p, goal[i].xy, turn, at, r)' : '0.0'};
${way === 'seam' ? `  if (p.w <= 0.0 && arc < 6.0) c = inkRest(p, l, arc < 0.6 ? 1 : arc < 2.5 ? 3 : 5);
  else c = inkFast(p, goal[i].xy, turn, at, r);
` : ''}${way === 'seam' || way === 'join' ? '  c *= goal[i].w;\n' : ''}  float hot = 0.0;
${way === 'plain' ? '' : `  if (goal[i].z > 0.5) {
    // Red drains towards the outer cut and stays there as a line. Scraps are never red.
    hot = clamp((r - cut[i].y + red.x * (cut[i].y - cut[i].x + px)) / px + 0.5, 0.0, 1.0);
    float run = p.w + 0.5 * p.z / TAU;
    float a = fract(turn - red.y);
    if (a > (goal[i].y > 0.0 ? run : 0.0) && a < red.z - (goal[i].y > 0.0 ? 0.0 : run)) hot = 0.0;
  }
`}  return vec2(c * (1.0 - hot), c * hot);
}
void main() {
  vec2 q = vec2(gl_FragCoord.x * px, 2.0 * halfs.y - gl_FragCoord.y * px) - halfs - centre;
  float r = length(q);
  vec2 c = inkOf(0, q, r);
${way === 'seam' || way === 'join' ? '  c = mix(c, inkOf(1, q, r), clamp((r - cut[0].y) / px + 0.5, 0.0, 1.0));\n' : ''}  float all = c.x + c.y;
  // Flat colour is copied; only pixels on an edge are mixed, in linear light.
  int mixed = all < 0.004 || (all > 0.996 && min(c.x, c.y) < 0.002) ? 0 : 1;
  o = all < 0.5 ? flats[1] : c.x > c.y ? flats[0] : flats[2];
  for (int k = 0; k < 1 && k < mixed; k++) {
    vec4 s = ink * c.x + accent * c.y + paper * max(0.0, 1.0 - all);
    vec3 v = s.a > 0.0 ? toSrgb(s.rgb / s.a) : vec3(0.0);
    o = vec4((v + dither(gl_FragCoord.xy)) * s.a, s.a);
  }
}`;

/** One cut letter on the graphics card. */
interface RingFace { glyph: RingGlyph; cut: RingCut; field: Tex; sums: Tex }
/** One picture of it. */
interface RingPicture {
  face: RingFace | null;
  centre: [number, number];
  edge: Float32Array;
  angle: Float64Array;
  sweep: Float64Array;
  /** How far the ink has run out along each ring, 0 to 1, and which way it trails. */
  run: Float64Array;
  trail: Float64Array;
  red: number;
  /** Width of the red, as a part of its ring. */
  hot: number;
}

const ringScreen = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

class RingPress {
  readonly g: GL;
  private ways: Record<RingWay, Program>;
  private cut = new Float32Array(8);
  private pose = new Float32Array(8);
  private goal = new Float32Array(8);
  private flats = new Float32Array(12);

  constructor(canvas: HTMLCanvasElement) {
    const g = (this.g = new GL(canvas));
    const make = (way: Exclude<RingWay, 'flat'>) => g.program(ringVert, ringFrag(way));
    this.ways = { flat: g.program(ringVert, ringFlatFrag), plain: make('plain'), rest: make('rest'), fast: make('fast'), join: make('join'), seam: make('seam') };
  }

  /** 32-bit numbers: a running sum needs all its digits. Read with texelFetch only. */
  table(data: Float32Array, width: number, height: number): Tex {
    const { gl } = this.g, tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, width, height, 0, gl.RED, gl.FLOAT, data);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    return { tex, width, height };
  }

  draw(p: RingPicture, halfs: readonly number[], colours: Record<'ink' | 'paper' | 'accent', number[]>) {
    const { g, cut, pose, goal, flats } = this, { gl } = g, { face } = p;
    [colours.ink, colours.paper, colours.accent].forEach((c, i) => {
      for (let k = 0; k < 3; k++) flats[i * 4 + k] = c[3] > 0 ? ringScreen(c[k] / c[3]) * c[3] : 0;
      flats[i * 4 + 3] = c[3];
    });
    g.blend('off');
    g.begin(null, [flats[4], flats[5], flats[6], flats[7]]);
    if (!face) return; // nothing to say: bare paper
    const { glyph } = face, own = face.cut, n = own.count, px = 2 / Math.min(g.canvas.width, g.canvas.height);
    const shared = {
      halfs, centre: p.centre, px, cut, pose, goal, red: [p.hot, own.scrap[0], p.red === own.red ? own.scrap[1] : 0], field: face.field, sums: face.sums,
      box: [glyph.box[0] - own.centre[0], glyph.box[1] - own.centre[1], glyph.box[2], glyph.box[3]], table: [own.edge[n], own.rows], ...colours, flats,
    };
    /** Ring i as the inner (0) or outer (1) of the two the pen can see. */
    const put = (i: number, k: number) => {
      const last = Math.min(i, n - 1), from = p.edge[last], to = p.edge[last + 1];
      cut.set([from, to, own.edge[last], (own.edge[last + 1] - own.edge[last]) / Math.max(1e-6, to - from)], k * 4);
      pose.set([Math.cos(p.angle[last]), Math.sin(p.angle[last]), p.sweep[last], p.run[last]], k * 4);
      goal.set([last === 0 || (last - own.red) % 2 === 0 ? 1 : 0, p.trail[last], last === p.red ? 1 : 0, i < n ? 1 : 0], k * 4);
    };
    let flat_ = colours.ink;
    const ring = (way: RingWay, from: number, to: number) => {
      this.ways[way].use({ ...shared, rim: [Math.max(0, from), to], flat_ });
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, (RING_SEGMENTS + 1) * 2);
    };
    const rests = (i: number) => i >= n || (p.run[i] <= 0 && (p.sweep[i] * p.edge[i + 1]) / px < 6);
    for (let i = 0; i < n; i++) {
      put(i, 0);
      const c = goal[0] < 0.5 ? 1 : goal[2] > 0.5 ? 2 : 0;
      flat_ = [flats[c * 4], flats[c * 4 + 1], flats[c * 4 + 2], flats[c * 4 + 3]];
      ring(p.run[i] >= 1 ? 'flat' : !rests(i) ? 'fast' : i === p.red ? 'rest' : 'plain', p.edge[i], p.edge[i + 1]);
    }
    for (let i = 0; i < n; i++) {
      put(i, 0);
      put(i + 1, 1);
      ring(rests(i) && rests(i + 1) ? 'join' : 'seam', p.edge[i + 1] - 0.75 * px, p.edge[i + 1] + 0.75 * px);
    }
  }

  dispose() { this.g.dispose(); }
}

/* ============================================================================ pieces/ring/hand */

/** A visitor at the rings. Each has its own mass; near home there is a notch it falls into. */
interface RingHands {
  /** Nobody has touched anything yet: the score still turns the rings. */
  owned: boolean;
  /** When a hand first reached in: the word that was up then stays up. */
  when: number;
  a: Float64Array;
  v: Float64Array;
  /** 0 free, 1 home, 2 finding its own way. */
  state: Uint8Array;
  aim: Float64Array;
  held: number;
  down: boolean;
  /** Angle of the finger, and where it wants the ring. */
  px: number;
  want: number;
  idle: number;
  next: number;
  /** The ring touched last is the red one; once home its red shrinks to a line, this far. */
  red: number;
  drain: number;
  wait: number;
}
const RING_DT = 1 / 240;
const RING_BELL = 8.5; // how fast a stopped ring rings, per second
const RING_TAU = Math.PI * 2;
const RING_IDLE = 1.5;

interface RingRoom {
  count: (when: number) => number;
  /** Which ring lies under this point, and at what angle. -1 = none. */
  at: (x: number, y: number, when: number) => [ring: number, angle: number];
  script: (t: number, out: Float64Array) => void;
  red: (t: number) => { ring: number; drain: number };
  /** May a hand reach in now? Not while the circles are closed. */
  open: (t: number) => boolean;
  mass: () => number;
  kick: () => number;
}
const ringNear = (a: number) => a - Math.round(a / RING_TAU) * RING_TAU;

function ringHands(room: RingRoom): SimSpec<RingHands> {
  const dt = RING_DT;
  const before = new Float64Array(RING_MAX);
  /** Weight of a ring, 0.4 to about 2: the rim is the heavy one. */
  const load = (i: number, n: number) => mix(1, 0.4 + (1.6 * i) / Math.max(1, n - 1), room.mass());
  const land = (s: RingHands, i: number) => {
    const n = room.count(s.when), hit = clamp(s.v[i], -7, 7) * room.kick();
    s.state[i] = 1;
    s.a[i] = 0;
    s.v[i] = clamp(hit, -1.5, 1.5);
    for (const k of [i - 1, i + 1, i - 2, i + 2]) if (k >= 0 && k < n && s.state[k] === 1) s.v[k] += (s.v[i] * 0.55 * load(i, n)) / load(k, n) / Math.abs(k - i) ** 1.5;
  };
  return {
    dt, every: 60,
    init: () => ({ owned: false, when: 0, a: new Float64Array(RING_MAX), v: new Float64Array(RING_MAX), state: new Uint8Array(RING_MAX), aim: new Float64Array(RING_MAX), held: -1, down: false, px: 0, want: 0, idle: 0, next: 0, red: 0, drain: 0, wait: 0 }),
    clone: (s) => ({ ...s, a: s.a.slice(), v: s.v.slice(), state: s.state.slice(), aim: s.aim.slice() }),
    advance(s, t, input: InputTrack) {
      const touch = input.at(t), press = touch.down && !s.down && (s.owned || room.open(t));
      if (!s.owned) s.when = t;
      const n = room.count(s.when);
      const [ring, angle] = room.at(touch.x, touch.y, s.when);
      if (press && ring >= 0) {
        if (!s.owned) {
          room.script(Math.max(0, t - dt), before);
          room.script(t, s.a);
          for (let i = 0; i < n; i++) {
            s.v[i] = (s.a[i] - before[i]) / dt;
            s.state[i] = Math.abs(s.a[i]) < 0.05 && Math.abs(s.v[i]) < 1.5 ? 1 : 0;
          }
          Object.assign(s, { owned: true, red: room.red(t).ring, drain: room.red(t).drain });
        }
        s.held = ring;
        s.px = angle;
        s.want = s.a[ring];
        s.red = ring;
        s.drain = 0;
        s.state[ring] = s.state[ring] === 1 ? 1 : 0;
      }
      if (touch.down === false || press || s.held >= 0) s.down = touch.down;
      if (!touch.down) s.held = -1;
      if (!s.owned) return;
      s.idle = touch.down ? 0 : s.idle + dt;

      // Left alone, it solves itself: one ring after another, the one touched last at the end.
      s.next -= dt;
      if (s.idle > RING_IDLE && s.next <= 0) {
        let pick = -1;
        for (let i = 0; i < n; i++) if (s.state[i] === 0 && i !== s.red && (pick < 0 || Math.abs(ringNear(s.a[i])) < Math.abs(ringNear(s.a[pick])))) pick = i;
        if (pick < 0 && s.state[s.red] === 0 && !s.state.some((k, i) => k === 2 && i < n)) pick = s.red;
        if (pick >= 0) {
          s.a[pick] = ringNear(s.a[pick]);
          s.state[pick] = 2;
          s.aim[pick] = pick === s.red && Math.abs(s.a[pick]) > 0.12 ? -Math.sign(s.a[pick]) * 0.42 : 0;
          s.next = Math.min(0.24, 1.7 / n);
        }
      }

      for (let i = 0; i < n; i++) {
        const m = load(i, n);
        if (i === s.held) {
          const step = ringNear(angle - s.px);
          s.want += step;
          s.px = angle;
          // The notch: within a few degrees of home the ring sits still and the finger slides over it.
          const w = ringNear(s.want), turns = s.want - w, d = Math.abs(w);
          const goal = d < 0.075 ? 0 : d < 0.21 ? Math.sign(w) * 0.21 * ((d - 0.075) / 0.135) ** 0.8 : w;
          if (s.state[i] === 1 && goal !== 0) { s.state[i] = 0; s.a[i] += turns; }
          if (s.state[i] !== 1) {
            const k = 120 * 120, c = 2 * 120;
            const was = ringNear(s.a[i]);
            s.v[i] = (s.v[i] + (turns + goal - s.a[i]) * k * dt) / (1 + c * dt);
            s.a[i] += s.v[i] * dt;
            if (goal === 0 && (Math.abs(ringNear(s.a[i])) < 0.012 || was * ringNear(s.a[i]) < 0)) land(s, i);
            // Its neighbours feel it go by.
            for (const q of [i - 1, i + 1]) if (q >= 0 && q < n && s.state[q] === 1) s.v[q] += ((clamp(s.v[i], -9, 9) * 1.6 * m) / load(q, n)) * dt;
          }
        } else if (s.state[i] === 0) {
          const w = ringNear(s.a[i]);
          s.v[i] -= s.v[i] * (1.5 / m) * dt;
          const stop = (0.9 / m) * dt;
          s.v[i] -= clamp(s.v[i], -stop, stop);
          if (Math.abs(w) < 0.2 && Math.abs(s.v[i]) < 2.4) s.v[i] -= (w * 90 + s.v[i] * 3) * dt;
          s.a[i] += s.v[i] * dt;
          if (Math.abs(w) < 0.2 && Math.abs(s.v[i]) < 2.6 && w * ringNear(s.a[i]) <= 0) land(s, i);
        } else if (s.state[i] === 2) {
          const off = s.aim[i] - s.a[i];
          if (s.aim[i] !== 0) {
            s.v[i] += (off * 95 - s.v[i] * 17) * dt;
            if (Math.abs(off) < 0.02 && Math.abs(s.v[i]) < 0.4) { s.aim[i] = 0; s.v[i] = 0; s.wait = 0.12; }
          } else if (s.wait > 0 && i === s.red) s.wait -= dt;
          else s.v[i] += (Math.sign(off) * Math.min(8, 2.6 + 9 * Math.abs(off)) - s.v[i]) * (16 / m) * dt;
          const was = s.a[i];
          s.a[i] += s.v[i] * dt;
          if (s.aim[i] === 0 && was * s.a[i] <= 0 && !(s.wait > 0 && i === s.red)) land(s, i);
        }
        if (s.state[i] === 1) {
          const k = (RING_TAU * RING_BELL) ** 2;
          s.v[i] = (s.v[i] - s.a[i] * k * dt) / (1 + 40 * dt);
          s.a[i] += s.v[i] * dt;
        }
      }
      if (s.state[s.red] === 1 && s.held !== s.red) s.drain = Math.min(1, s.drain + dt / 0.38);
    },
  };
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

/* ================================================================================= pieces/ring */

/**
 * Ring: one enormous letter, cut into concentric rings around a point that is not its middle, the rings turned out of
 * phase. They are worked like the wheels of a safe: turn, stop, turn back, almost, and home one after the other.
 * The last one is the red one, and it leaves a line where it was cut. Then all rings run at once, in simple ratios, so
 * fast that ink and paper close into full circles: for a moment the letter is a target, and stands perfectly still.
 */
const params = {
  text: text('R', '文字', { max: 40, hint: '一個字最有份量；空格分開的詞會一個接一個上場，最多四個' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  ink: color('#0a0a0a', '字色'),
  paper: color('#f4f4f2', '底色', { clear: true }),
  accent: color('#f0240a', '紅環顏色', { hint: '還沒歸位的最後一環' }),
  rings: num(8, '環數', { min: 4, max: 12, step: 1 }),
  uneven: num(0.8, '粗細差', { min: 0, max: 1.4, step: 0.05, hint: '0 = 每環一樣寬' }),
  cx: num(-0.45, '圓心左右', { min: -0.9, max: 0.9, step: 0.01, hint: '0 = 字的正中間，±1 = 字的邊' }),
  cy: num(0.35, '圓心上下', { min: -0.9, max: 0.9, step: 0.01 }),
  mass: num(0.6, '輕重差', { min: 0, max: 1, step: 0.05, hint: '大：外圈沉、內圈輕快；0：每環一樣' }),
  kick: num(0.6, '咬合力道', { min: 0, max: 1, step: 0.05, hint: '歸位那一下的震動，會傳到隔壁的環' }),
  trace: num(0.35, '紅線粗細', { min: 0, max: 1, step: 0.05, hint: '紅環歸位後，沿著切口留下的那條線；0 = 不留' }),
  shutter: num(200, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '拖影的長度，0 = 關閉' }),
};

const RING_STEP = 8.4;   // seconds from one scrambled picture to the next
const RING_REST = 6;      // when the rings pull back to run
const RING_SWAP = 7.38;  // all circles are closed: nobody sees the next word come in
const RING_VOICES = ['heavy', 'middle', 'light', 'red'] as const;

function score(o: Values<typeof params>): Score {
  const n = ringSteps(o.text).length, m = o.mass;
  /** The same phrase for every word, one after the other. */
  const phrase = (keys: Key[]): Key[] => {
    const out: Key[] = [];
    for (let k = 0; k < n; k++) for (const q of keys) if (!k || q.t > 0) out.push({ ...q, t: q.t + k * RING_STEP });
    return out;
  };
  /** Ends at home, stays there, and is out again behind the closed circles. */
  const voice = (keys: Key[]) => phrase([...keys.map((q, i) => (i === keys.length - 1 ? { ...q, e: 'hold' as const } : q)), { t: RING_SWAP, v: 1, e: 'hold' }]);
  return {
    tracks: {
      heavy: { label: '外圈', each: 0.21, count: 3, keys: voice([
        { t: 0.03, v: 1, e: [0.5, 0, 0.6, 1] }, { t: 0.52, v: 1.06, e: [0.6, 0, 0.3, 1] }, { t: 1.42, v: 0.1, e: 'linear' }, { t: 1.62, v: 0.06, e: [0.5, 0, 0.45, 1] },
        { t: 2.06, v: -0.42 + 0.2 * m, e: 'linear' }, { t: 2.2, v: -0.43 + 0.2 * m, e: [0.5, 0, 0.8, 0.6] }, { t: 2.5, v: 0 },
      ]) },
      middle: { label: '中圈', each: 0.15, count: 3, keys: voice([
        { t: 0.03, v: 1, e: [0.4, 0, 0.5, 1] }, { t: 0.36, v: 1.1, e: [0.55, 0, 0.25, 1] }, { t: 1.36, v: -0.09, e: 'linear' }, { t: 1.6, v: -0.05, e: [0.6, 0, 0.3, 1] },
        { t: 2.3, v: 0.95, e: 'linear' }, { t: 2.72, v: 0.98, e: [0.55, 0, 0.8, 0.6] }, { t: 3.2, v: 0 },
      ]) },
      light: { label: '內圈', each: 0.085, count: 3, keys: voice([
        { t: 0.03, v: 1, e: [0.4, 0, 0.4, 1] }, { t: 0.2, v: 1.12, e: [0.6, 0, 0.25, 1] }, { t: 0.78, v: -0.6 - 2.2 * m, e: 'linear' }, { t: 0.88, v: -0.62 - 2.2 * m, e: [0.6, 0, 0.3, 1] },
        { t: 1.44, v: 0.09, e: 'linear' }, { t: 1.6, v: 0.05, e: [0.6, 0, 0.3, 1] }, { t: 2.14, v: 0.8 + 2.2 * m, e: 'linear' }, { t: 2.36, v: 0.84 + 2.2 * m, e: [0.6, 0, 0.8, 0.6] }, { t: 2.86, v: 0 },
      ]) },
      red: { label: '紅環', count: 1, keys: voice([
        { t: 0.03, v: 1, e: [0.4, 0, 0.6, 1] }, { t: 0.95, v: 1.05, e: [0.6, 0, 0.3, 1] }, { t: 1.75, v: 0.52, e: 'linear' }, { t: 2.9, v: 0.62, e: 'linear' }, { t: 3.42, v: 0.66, e: [0.6, 0, 0.25, 1] },
        { t: 3.98, v: -0.27, e: 'linear' }, { t: 4.16, v: -0.275, e: [0.55, 0, 0.8, 0.6] }, { t: 4.42, v: 0 },
      ]) },
      drain: { label: '紅色退去', count: 1, keys: phrase([{ t: 0, v: 0, e: 'hold' }, { t: 4.66, v: 0, e: [0.7, 0, 0.15, 1] }, { t: 5.3, v: 1, e: 'hold' }, { t: RING_REST + 0.25, v: 1, e: [0.6, 0, 0.3, 1] }, { t: RING_REST + 0.62, v: 0, e: 'hold' }]) },
      late: { label: '慢半拍', unit: '°', count: 1, keys: phrase([{ t: 0, v: 0, e: 'hold' }, { t: 4.42, v: 0, e: [0, 0.6, 0.2, 1] }, { t: 4.54, v: 3, e: 'linear' }, { t: 5.14, v: 2.7, e: [0.7, 0, 0.9, 0.6] }, { t: 5.26, v: 0, e: 'hold' }]) },
      whole: { label: '整體轉動', unit: '°', count: 1, keys: phrase([{ t: 0, v: -1.5, e: 'hold' }, { t: 3.2, v: -1.5, e: [0.4, 0, 0.55, 1] }, { t: RING_REST - 0.1, v: 0, e: 'hold' }, { t: RING_SWAP, v: -1.5, e: 'hold' }]) },
      run: { label: '一起跑', unit: '圈', count: 1, keys: [{ t: 0, v: 0, e: 'hold' }, ...Array.from({ length: n }, (_, k): Key[] => [
        { t: k * RING_STEP + RING_REST, v: k, e: [0.45, 0, 0.35, 1] }, { t: k * RING_STEP + RING_REST + 0.5, v: k - 0.045, e: [0.7, 0, 0.45, 1] }, { t: (k + 1) * RING_STEP - 0.06, v: k + 1, e: 'hold' },
      ]).flat()] },
      close: { label: '拉成圓', each: 0.3, count: 2, keys: phrase([{ t: 0, v: 0, e: 'hold' }, { t: RING_REST + 0.48, v: 0, e: [0.7, 0, 0.5, 1] }, { t: RING_REST + 0.84, v: 1, e: 'hold' }, { t: RING_STEP, v: 0, e: 'hold' }]) },
      thud: { label: '關上的震動', each: 0.035, keys: phrase([{ t: 0, v: 0, e: 'hold' }, { t: RING_REST + 0.98, v: 0, e: [0, 0.5, 0.3, 1] }, { t: RING_REST + 1.05, v: 1, e: [0.4, 0, 0.4, 1] }, { t: RING_REST + 1.18, v: -0.3, e: [0.4, 0, 0.4, 1] }, { t: RING_REST + 1.36, v: 0, e: 'hold' }]) },
      next: { label: '換字', count: 1, keys: [{ t: RING_SWAP - 0.24, v: 0, e: [0.6, 0, 0.2, 1] }, ...Array.from({ length: n }, (_, k): Key[] => [{ t: k * RING_STEP + RING_SWAP + 0.24, v: k + 1, e: 'hold' }, ...(k + 1 < n ? [{ t: (k + 1) * RING_STEP + RING_SWAP - 0.24, v: k + 1, e: [0.6, 0, 0.2, 1] as Key['e'] }] : [])]).flat()] },
      open: { label: '收回來', each: 0.26, count: 2, keys: phrase([{ t: 0, v: 0, e: 'hold' }, { t: RING_STEP - 0.78, v: 0, e: [0.3, 0, 0.2, 1] }, { t: RING_STEP - 0.36, v: 1, e: 'hold' }, { t: RING_STEP, v: 0, e: 'hold' }]) },
    },
    marks: Array.from({ length: n }, (_, k) => k * RING_STEP).flatMap((T) => [{ t: T + 1.6, label: '差一點' }, { t: T + 2.5, label: '第一環到位' }, { t: T + 4.42, label: '紅環到位' }, { t: T + 5.26, label: '慢半拍的那環' }, { t: T + RING_REST + 0.98, label: '變成靶' }]),
    hold: (n - 1) * RING_STEP + RING_REST - 0.05,
    end: n * RING_STEP,
  };
}

const RING_RAD = Math.PI / 180;

function mount(host: Host<Values<typeof params>>): Renderer {
  const press = new RingPress(host.canvas());
  const { g } = press, { gl } = g;
  let faces: (RingFace | null)[] = [];
  let half: [number, number] = [1, 1];
  const drop = (f: RingFace | null | undefined, all: boolean) => { if (f) { gl.deleteTexture(f.sums.tex); if (all) gl.deleteTexture(f.field.tex); } };

  /* ---- the score, read for one ring ---- */
  interface Click { t: number; ring: number; push: number }
  let clicks: Click[][] = [];
  let starts: number[] = [0];
  let scoreKey = '';
  const readScore = () => {
    const s = host.score;
    const key = JSON.stringify([s.tracks, faces.map((f) => f && [f.cut.away, f.cut.voice, f.cut.turn, f.cut.late, f.cut.red, [...f.cut.edge]]), host.opts.mass, host.opts.kick]);
    if (key === scoreKey) return;
    scoreKey = key;
    sim.forget(0);
    starts = [0];
    for (const k of s.tracks.heavy.keys) if (k.e === 'hold' && k.v === 1 && k.t > 0) starts.push(k.t);
    clicks = faces.map((f, n) => {
      const out: Click[] = [];
      f?.cut.away.forEach((away, ring) => {
        const { keys, each = 0 } = s.tracks[RING_VOICES[f.cut.voice[ring]]];
        keys.forEach((k, i) => {
          if (!i || k.v !== 0 || keys[i - 1].v === 0) return;
          const t = k.t + each * f.cut.turn[ring];
          if (t > starts[n] + 1e-3 && t < (starts[n + 1] ?? 1e9)) out.push({ t, ring, push: -Math.sign(keys[i - 1].v * away) });
        });
      });
      if (f) s.tracks.late.keys.forEach((k, i, keys) => {
        if (i && k.v === 0 && keys[i - 1].v !== 0 && k.t > starts[n] && k.t < (starts[n + 1] ?? 1e9)) out.push({ t: k.t, ring: f.cut.late, push: Math.sign(keys[i - 1].v * (f.cut.away[f.cut.red] || 1)) * 0.7 });
      });
      return out;
    });
  };
  /** Which word is up: they change places behind the closed circles. */
  const stepAt = (t: number) => { let k = 0; while (k + 1 < starts.length && t >= starts[k + 1] - 1e-6) k++; return k; };

  /** Simple ratios, neighbours against each other: after one round of `run` every ring is back where it was. */
  const ratio = (cut: RingCut, ring: number) => (ring % 2 ? 1 : -1) * [1, 2, 3, 2][cut.voice[ring]];
  /** Angle of one ring: the score, plus what the clicks around it do to it. */
  const angle = (step: number, ring: number, t: number) => {
    const f = faces[step % faces.length];
    if (!f) return 0;
    const { cut } = f;
    const { keys, each = 0 } = host.score.tracks[RING_VOICES[cut.voice[ring]]];
    let a = sampleKeys(keys, Math.max(starts[step], t - each * cut.turn[ring])) * cut.away[ring];
    a += at(host.score, 'run', t) * ratio(cut, ring) * Math.PI * 2;
    // The same step at the cut, whatever the size of the ring.
    if (ring === cut.late) a += at(host.score, 'late', t) * Math.min(1, 0.66 / cut.edge[ring + 1]) * RING_RAD * -Math.sign(cut.away[cut.red] || 1);
    const kick = host.opts.kick * RING_RAD;
    for (const c of clicks[step % faces.length]) {
      const dt = t - c.t, far = Math.abs(c.ring - ring);
      if (dt <= 0 || dt > 0.6 || far > 2 || step >= faces.length) continue;
      const size = [3.4, 1.7, 0.6][far] * (1.35 - (0.7 * ring) / Math.max(1, cut.count - 1));
      a += c.push * kick * size * Math.exp(-dt * 17) * Math.sin(dt * RING_BELL * Math.PI * 2);
    }
    return a;
  };

  /* ---- the hand ---- */
  const last = () => host.score.hold;
  const wordAt = (t: number) => stepAt(Math.min(t, last()));
  const sim: Sim<RingHands> = new Sim<RingHands>(ringHands({
    count: (when) => faces[wordAt(when) % faces.length]?.cut.count ?? 0,
    at: (x, y, when) => ringUnder(x, y, wordAt(when)),
    script: (t, out) => {
      const k = wordAt(t), n = faces[k % faces.length]?.cut.count ?? 0;
      for (let i = 0; i < n; i++) out[i] = angle(k, i, Math.min(t, last()));
    },
    red: (t) => ({ ring: faces[wordAt(t) % faces.length]?.cut.red ?? 0, drain: at(host.score, 'drain', Math.min(t, last())) }),
    open: (t) => { const q = Math.min(t, last()); return at(host.score, 'close', q, 0) <= 0 && at(host.score, 'close', q, 1) <= 0; },
    mass: () => host.opts.mass,
    kick: () => host.opts.kick,
  }), host.input);
  const ringUnder = (x: number, y: number, step: number): [number, number] => {
    const cut = faces[step % faces.length]?.cut;
    if (!cut) return [-1, 0];
    const dx = (x * 2 - 1) * half[0] - cut.centre[0], dy = (y * 2 - 1) * half[1] - cut.centre[1], r = Math.hypot(dx, dy);
    let i = 0;
    while (i < cut.count - 1 && r > cut.edge[i + 1]) i++;
    return [r > cut.edge[cut.count] * 1.05 ? -1 : i, Math.atan2(dy, dx)];
  };

  const now: RingPicture = {
    face: null, centre: [0, 0], edge: new Float32Array(RING_MAX + 1), angle: new Float64Array(RING_MAX), sweep: new Float64Array(RING_MAX),
    run: new Float64Array(RING_MAX), trail: new Float64Array(RING_MAX), red: 0, hot: 1,
  };
  let shown = 0;

  return {
    layout(changed) {
      const o = host.opts, steps = ringSteps(o.text);
      host.needFont(o.font, o.text);
      const short = Math.min(host.width, host.height);
      half = [host.width / short, host.height / short];
      const fresh = ['*', 'size', 'font', 'text', 'cx', 'cy'].some((k) => changed.has(k));
      if (fresh || ['rings', 'uneven', 'seed'].some((k) => changed.has(k))) {
        const was = faces;
        const glyphs = steps.map((said, k) => (fresh ? null : was[k]?.glyph) ?? ringGlyph(said, o.font, half, [o.cx, o.cy], short * 0.85));
        const cuts = ringCuts(glyphs, { rings: o.rings, uneven: o.uneven, cx: o.cx, cy: o.cy, seed: o.seed, half });
        faces = glyphs.map((glyph, k) => {
          const cut = cuts[k];
          if (!glyph || !cut) return null;
          return { glyph, cut, field: (fresh ? null : was[k]?.field) ?? g.texture({ data: glyph.field, width: glyph.width, height: glyph.height, channels: 4 }), sums: press.table(cut.sums, RING_TURN + 1, cut.rows) };
        });
        was.forEach((f) => drop(f, fresh));
      }
      return Math.max(1, faces[0]?.cut.count ?? 1);
    },
    onInput: (t) => sim.forget(t),
    grab: (x, y) => ringUnder(x, y, shown)[0] >= 0,
    draw({ t, clock }) {
      const { opts: o, score: s } = host;
      readScore();
      const open = o.shutter / 360 / 24;
      const hand = host.input.touches.length ? sim.at(clock) : null;
      const mine = hand?.owned ? hand : null;
      const lead = clock - Math.floor(clock / RING_DT + 1e-6) * RING_DT;
      const step = (shown = mine ? wordAt(mine.when) : stepAt(t));
      // In a hand the word stays up, so its slow turn ends where it always ends.
      const whole = at(s, 'whole', mine ? Math.min(clock, last(), (starts[step + 1] ?? 1e9) - 0.02) : t) * RING_RAD;
      now.face = faces[step % faces.length];
      const cut = now.face?.cut;
      if (cut) {
        // While all circles are closed, the cuts of one word glide over to those of the next.
        const glide = mine ? step : at(s, 'next', t), k = Math.floor(glide), from = faces[k % faces.length]?.cut ?? cut, to = faces[(k + 1) % faces.length]?.cut ?? cut, f = glide - k;
        for (const a of [0, 1]) now.centre[a] = mix(from.centre[a], to.centre[a], f);
        for (let i = 0; i <= cut.count; i++) {
          // The last circle shuts and pushes its neighbours outwards, then theirs.
          const push = mine || !i ? 0 : at(s, 'thud', t, Math.abs(i - 0.5 - cut.red) - 0.5) * 0.035 * o.kick * 0.7 ** Math.abs(i - 0.5 - cut.red);
          now.edge[i] = mix(from.edge[i], to.edge[i], f) + push;
        }
        for (let i = 0; i < cut.count; i++) {
          now.trail[i] = -Math.sign(ratio(cut, i));
          now.run[i] = 0;
          if (mine) { now.angle[i] = mine.a[i] + mine.v[i] * lead + whole; now.sweep[i] = Math.abs(mine.v[i]) * open; continue; }
          const b = angle(step, i, Math.max(starts[step], t - open / 2)), c = angle(step, i, t + open / 2);
          const run = clamp(at(s, 'close', t, cut.join[i]) - at(s, 'open', t, cut.join[i]));
          now.run[i] = run;
          now.angle[i] = (open ? (b + c) / 2 : b) + whole;
          // Ink that runs out keeps a sharp edge.
          now.sweep[i] = run > 0 ? Math.min(Math.abs(c - b), 0.05) : Math.abs(c - b);
        }
        now.red = mine ? mine.red : cut.red;
        const line = Math.min(1, (0.03 * o.trace) / (now.edge[now.red + 1] - now.edge[now.red]));
        now.hot = mix(1, line, mine ? mine.drain : at(s, 'drain', t));
      }
      press.draw(now, half, { ink: linear(o.ink), paper: linear(o.paper), accent: linear(o.accent) });
    },
    dispose() {
      faces.forEach((f) => drop(f, true));
      press.dispose();
    },
  };
}

const ring = define({
  id: 'ring',
  params,
  score,
  mount,
  poster: 0.66,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 5.2,
  say: (o) => o.text.trim(),
});

export type RingOptions = NonNullable<Parameters<typeof ring>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { ring };
