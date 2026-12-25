/**
 * 撥桿  Lever
 * 過了中點就自己倒向另一邊的開關；開和關，由它上方那盞燈照出來。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { lever } from './lever';
 *   const piece = lever('#stage', { name: '' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 lever.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={lever} style={{ height: 480 }} />，選項寫成屬性。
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
 * 軌道　hand 手的位置、grip 手的力道、camera 鏡頭推近、close 特寫、orbit 鏡頭繞行
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 給「馬上生效」的設定用：燈、麥克風、通知。要按「儲存」才算數的，用核取方塊。
 * · 最小 120×72 px。寬高比超過 2.6 時，左邊會多印一塊「名稱」。
 * · 值是 true 或 false。拖過中點、輕點、空白鍵，或 set({ value }) 都走同一根彈簧；沒推過中點就放手，會彈回去。
 *
 * 選項
 *   live         false                 true | false              操作模式：關掉示範，靜止等人操作；放進產品時打開
 *   disabled     false                 true | false              停用：顯示目前的值，但不能操作
 *   name         ''                    文字                      表單名稱：填了之後，外層 <form> 送出時會帶上目前的值
 *   value        true                  true | false              開關：開或關；影片會從相反的一邊開始
 *   on           'ON'                  文字，最多 24 字          開的字：印在開的那一側；留空就不印
 *   off          'OFF'                 文字，最多 24 字          關的字
 *   label        ''                    文字，最多 24 字          名稱：寬版的左邊會印出來，螢幕閱讀器也會唸
 *   font         字重與字體名稱                                  字體
 *                '800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   plate        '#f4f4f2'             顏色                      面板顏色
 *   steel        '#d9dadb'             顏色                      撥桿顏色
 *   mark         '#f0240a'             顏色                      桿頭顏色
 *   size         1                     0.75–1.35 ×               撥桿粗細
 *   throw        25                    14–34 °                   扳動角度：從正中間到停住的角度
 *   force        1                     0.45–1.8 ×                彈簧力道：低：慢慢倒過去；高：清脆
 *
 * 每件作品都有的選項
 *   speed        1                     0.1–3 ×                   速度：播放速率，不影響曲線形狀
 *   loop         false                 true | false              循環：播完後從頭再來
 *   rest         0.6                   0–4 秒                    循環間隔：每次循環之間停多久
 *   exit         false                 true | false              含退場：關閉時停在完成畫面，適合標題；開啟時會演完退場
 *   trigger      'visible'             visible | hover | click | manual  觸發方式
 *   interactive  true                  true | false              可以拖曳：關閉後不理會滑鼠和手指
 *   keepTake     false                 true | false              保留手勢：循環時重播剛才的手勢，而不是回到示範
 *   quality      0                     0–1                       畫質：0 = 依裝置自動調整，1 = 固定最高
 */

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

/* ========================================================================== pieces/lever/score */

/** The hand moves the lever between -1 and 1; with grip 0 it has let go. */
function leverScore(): Score {
  const load = 0.35, wait = 1.42, snap = 1.92, hold = 4.7, a = hold + 0.12, b = a + 0.42, c = b + 0.78, end = 7.6, cut = snap - 0.012;
  return {
    tracks: {
      hand: { label: '手的位置', count: 1, keys: [
        { t: load, v: -1.05, e: [0.5, 0, 0.5, 1] }, { t: wait, v: -0.08, e: 'linear' }, { t: snap - 0.1, v: -0.03, e: curves.gather }, { t: snap, v: 0.4, e: 'hold' },
        { t: a - 0.09, v: 1.05, e: curves.gather }, { t: a, v: -0.4, e: 'hold' }, { t: b - 0.08, v: -1.05, e: curves.gather }, { t: b, v: 0.4, e: 'hold' }, { t: c - 0.13, v: 1.05, e: curves.gather }, { t: c, v: -0.4 },
      ] },
      grip: { label: '手的力道', count: 1, keys: [
        { t: load, v: 1, e: 'hold' }, { t: snap + 0.1, v: 0, e: 'hold' },
        { t: a - 0.09, v: 1, e: 'hold' }, { t: a + 0.05, v: 0, e: 'hold' }, { t: b - 0.08, v: 1, e: 'hold' }, { t: b + 0.05, v: 0, e: 'hold' }, { t: c - 0.13, v: 1, e: 'hold' }, { t: c + 0.05, v: 0 },
      ] },
      camera: { label: '鏡頭推近', count: 1, unit: '×', keys: [{ t: 0, v: 1.03, e: curves.swing }, { t: snap, v: 1.07, e: curves.settle }, { t: snap + 0.5, v: 1, e: 'linear' }, { t: hold, v: 1.02, e: curves.swing }, { t: end, v: 1.03 }] },
      close: { label: '特寫', count: 1, keys: [{ t: 0, v: -1, e: 'hold' }, { t: cut, v: 0, e: 'hold' }, { t: b + 0.014, v: 1, e: 'hold' }, { t: c, v: 0, e: 'hold' }, { t: c + 0.42, v: 0, e: curves.swing }, { t: end, v: -1 }] },
      orbit: { label: '鏡頭繞行', count: 1, unit: '°', keys: [{ t: 0, v: -7, e: 'linear' }, { t: snap, v: -3, e: 'linear' }, { t: hold, v: 5, e: curves.swing }, { t: end, v: -7 }] },
    },
    marks: [{ t: wait, label: '頂住' }, { t: snap, label: '翻過去' }, { t: a, label: '關' }, { t: b, label: '開' }, { t: c, label: '關' }],
    hold,
    end,
  };
}

/* ================================================================================ core/control */

/** What a component can hold: a number, on or off, one of a list, or words. */
type Held = number | boolean | string;

/** Every component understands these on top of its own options. Spread them into `params`. */
const controlParams = {
  live: flag(false, '操作模式', { hint: '關掉示範，靜止等人操作；放進產品時打開' }),
  disabled: flag(false, '停用', { hint: '顯示目前的值，但不能操作' }),
  name: text('', '表單名稱', { hidden: true, hint: '填了之後，外層 <form> 送出時會帶上目前的值' }),
} satisfies Params;
type ControlOptions = CommonOptions & { value: any; live: boolean; disabled: boolean; name: string };

interface ControlSpec<O> {
  /**
   * Which native control stands behind the picture.
   * 'range' a number, 'switch' on or off, 'choice' a position in a list (0, 1, 2 …),
   * 'text' words, 'button' something held down: its signals say pressed or not, its value says whether it has gone off.
   */
  kind: 'range' | 'switch' | 'choice' | 'text' | 'button';
  /** Its name for someone who cannot see it. */
  label(o: O): string;
  range?(o: O): { min: number; max: number; step: number };
  choices?(o: O): string[];
  /** Clean up what was typed. */
  accept?(typed: string, o: O): string;
  /** Which keyboard a phone brings up. */
  keys?: 'numeric' | 'text';
  /** How a value is read out: '3 分 20 秒' instead of 200. */
  spoken?(value: Held, o: O): string;
}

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

/**
 * The picture is a canvas; the control behind it is a real <input> nobody sees. The browser brings the
 * keyboard, screen readers, phone keyboards, <form> and `input` events with it, and none of it is imitated here.
 */
function control<O>(spec: ControlSpec<O>): ControlKit<O> {
  return ({ root, opts, send, focus }) => {
    const box = document.createElement(spec.kind === 'choice' ? 'fieldset' : 'div');
    box.style.cssText = 'position:absolute;inset:0;margin:0;padding:0;border:0;min-width:0;opacity:0;pointer-events:none;overflow:hidden;';
    // 16px: below that iOS zooms the page when a field gets the focus.
    const hide = 'position:absolute;left:0;bottom:0;width:100%;height:100%;margin:0;font-size:16px;';
    const id = `overshoot-${Math.random().toString(36).slice(2, 9)}`;
    let quiet = false; // our own doing, not a hand's
    let last: Held = '';
    let made = '';
    let byHand = false; // focused by a click or a finger: no ring, until a key is pressed
    let fields: (HTMLInputElement | HTMLButtonElement)[] = [];
    const o = () => opts() as O & ControlOptions;

    const clean = (value: Held): Held => {
      const r = spec.range?.(opts());
      if (spec.kind === 'range' && r) {
        const v = Number(value) || 0;
        const n = Math.round((v - r.min) / r.step) * r.step + r.min;
        return Number(Math.max(r.min, Math.min(r.max, n)).toFixed(6));
      }
      if (spec.kind === 'choice') return Math.max(0, Math.min((spec.choices?.(opts()).length ?? 1) - 1, Math.round(Number(value) || 0)));
      if (spec.kind === 'text') return spec.accept ? spec.accept(String(value), opts()) : String(value);
      return !!value;
    };
    const build = () => {
      box.replaceChildren();
      const make = (type: string) => {
        const f = document.createElement('input');
        f.type = type;
        f.style.cssText = hide;
        box.append(f);
        return f;
      };
      if (spec.kind === 'button') {
        const b = document.createElement('button');
        b.type = 'button';
        b.style.cssText = hide;
        box.append(b);
        let pressed = false;
        const hold = (down: boolean) => { if (pressed !== down) { pressed = down; send(down); } };
        const press = (down: boolean) => (e: KeyboardEvent) => {
          if (e.key !== ' ' && e.key !== 'Enter') return;
          e.preventDefault();
          hold(down);
        };
        b.addEventListener('keydown', press(true));
        b.addEventListener('keyup', press(false));
        b.addEventListener('blur', () => hold(false));
        fields = [b];
      } else if (spec.kind === 'choice') {
        fields = (spec.choices?.(opts()) ?? []).map((name, i) => {
          const f = make('radio');
          f.name = o().name || id;
          f.value = String(i);
          f.setAttribute('aria-label', name);
          return f;
        });
      } else {
        const f = make({ range: 'range', switch: 'checkbox', text: 'text' }[spec.kind]);
        if (spec.kind === 'switch') f.setAttribute('role', 'switch');
        if (spec.kind === 'text') { f.autocomplete = 'off'; f.spellcheck = false; f.inputMode = spec.keys ?? 'text'; }
        fields = [f];
      }
      for (const f of fields) {
        f.addEventListener('focus', focus);
        f.addEventListener('blur', () => { byHand = false; focus(); });
        f.addEventListener('keydown', () => { if (byHand) { byHand = false; focus(); } });
      }
    };
    let composing = false; // Chinese, Japanese and Korean are typed in drafts: wait for the word
    const read = () => {
      if (quiet || composing) return;
      const f = fields[0] as HTMLInputElement;
      if (!f || spec.kind === 'button') return;
      const v = spec.kind === 'switch' ? f.checked : spec.kind === 'choice' ? (fields as HTMLInputElement[]).findIndex((x) => x.checked) : spec.kind === 'range' ? Number(f.value) : f.value;
      const ok = clean(v);
      if (spec.kind === 'text' && f.value !== ok) f.value = String(ok);
      last = ok;
      send(ok);
    };
    box.addEventListener('compositionstart', () => { composing = true; });
    box.addEventListener('compositionend', () => { composing = false; read(); });
    box.addEventListener('input', read);

    const show = (value: Held, told: boolean) => {
      const sign = JSON.stringify([o().live, o().name, spec.choices?.(opts())]);
      if (!o().live) { box.remove(); made = ''; return; }
      if (sign !== made) { made = sign; build(); if (!box.isConnected) root.prepend(box); }
      quiet = true;
      const words = spec.spoken?.(value, opts());
      if (spec.kind === 'choice') {
        box.setAttribute('role', 'radiogroup');
        box.setAttribute('aria-label', spec.label(opts()));
      }
      fields.forEach((f, i) => {
        f.disabled = o().disabled;
        if (spec.kind === 'button') { f.textContent = spec.label(opts()) + (words ? ` ${words}` : ''); return; }
        const x = f as HTMLInputElement;
        if (spec.kind !== 'choice') { x.setAttribute('aria-label', spec.label(opts())); x.name = o().name; }
        if (spec.kind === 'range') {
          const r = spec.range!(opts());
          x.min = String(r.min); x.max = String(r.max); x.step = String(r.step);
          if (words) x.setAttribute('aria-valuetext', words);
        }
        if (spec.kind === 'switch') x.checked = !!value;
        else if (spec.kind === 'choice') x.checked = i === value;
        else if (!composing && x.value !== String(value)) x.value = String(value);
      });
      if (told && value !== last && fields[0]) fields[spec.kind === 'choice' ? Number(value) : 0]?.dispatchEvent(new Event('input', { bubbles: true }));
      last = value;
      quiet = false;
    };
    const field = () => (spec.kind === 'choice' ? (fields as HTMLInputElement[]).find((f) => f.checked) : fields[0]);
    return {
      get focused() {
        const f = field();
        return !!f && document.activeElement === f && (spec.kind === 'text' || !byHand);
      },
      clean,
      show,
      take() { const f = field(); if (f && document.activeElement !== f) { byHand = true; f.focus({ preventScroll: true }); } },
      dispose() { box.remove(); },
    };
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

/* ======================================================================== pieces/lever/shaders */

/** The picture is drawn in tiles, each with the cheapest program that still knows everything to be seen there. */
const leverVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 tile;
out vec2 uv;
void main() {
  uv = mix(tile.xy, tile.zw, corner);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * One picture, traced: a slab, a nut with a turned collar, a tapered lever with a round end. The lever, its shadow and
 * its reflection have closed forms, so the shutter can stay open for as many moments as the picture needs.
 * `rich` 0: bare plate. 1: words, shadows and edges too. 2: the lever as well, 3: and the nut.
 */
const leverFrag = (rich: 0 | 1 | 2 | 3) => `#version 300 es
#define RICH ${rich}
precision highp float;
in vec2 uv;
out vec4 o;
uniform vec3 eye, camF, camR, camU;
uniform float px;                  // size of a pixel on the plate
uniform vec2 pixel;                // the same in clip space
uniform vec4 plate;                // middle, half size
uniform vec2 slab;                 // radius of the corners, thickness
uniform float bare;                // 1: nothing around the plate
uniform float size;                // of nut, collar and lever
uniform vec4 lean;                 // angle, how much it changes while the shutter is open, tip radius, base radius
uniform vec3 lamp;                 // where it hangs
uniform float day, dusk, off;      // light of the lamp, what the eye makes out without it, 1 = out of service
uniform sampler2D sheet;
uniform vec4 page;                 // corner, 1 / size
uniform vec3 paint, ink, ground, steel, mark;
uniform float ring;                // width of the red part
uniform vec2 hem;                  // width of the broken edge, of a pixel of the page
uniform float focus;               // the keyboard is here
uniform vec2 shadeFrom, shadeTo;   // the lever's shadow lies between these, no wider than reach
uniform float reach;
uniform int shots, looks;          // moments while the shutter is open; looks per pixel at the nut
${glslKit}
const float HEX = 0.172, TALL = 0.092, COLLAR = 0.118, TOP = 0.205, FOOT = 0.15;
float hum(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float grit(float x) { float i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); return mix(fract(sin(i * 12.9898) * 43758.5453), fract(sin((i + 1.0) * 12.9898) * 43758.5453), f); }

/** A light with straight edges somewhere far away: middle, long side, half sizes, how soft its edge looks. */
float box(vec3 r, vec3 c, vec3 u, vec2 h, float soft) {
  float z = dot(r, c);
  vec2 q = abs(vec2(dot(r, u), dot(r, cross(c, u)))) / max(z, 0.05) - h;
  return step(0.0, z) * smoothstep(soft, -soft, q.x) * smoothstep(soft, -soft, q.y);
}
/** How far a ray passes from the lever. x: distance to its surface, y: along the ray, z: along the lever. */
vec3 pass(vec3 p, vec3 l, vec3 axis) {
  vec3 foot = vec3(0.0, 0.0, FOOT * size), w = p - foot;
  float b = dot(l, axis), d = dot(l, w), e = dot(axis, w), end = 1.0 - lean.z;
  float s = clamp((e - b * d) / max(1.0 - b * b, 0.0001), 0.0, end);
  float t = max(dot(foot + axis * s - p, l), 0.0);
  s = clamp(dot(p + l * t - foot, axis), 0.0, end);
  t = max(dot(foot + axis * s - p, l), 0.0);
  return vec3(length(p + l * t - foot - axis * s) - mix(lean.w, lean.z, s / end), t, s);
}
/** What the lever keeps from a point: \`wide\` is how large the light looks from there. */
float veil(vec3 p, vec3 l, float wide, vec3 axis) {
  vec3 a = pass(p, l, axis);
  float soft = a.y * wide + px * 0.7, r = mix(lean.w, lean.z, a.z);
  return smoothstep(soft, -soft, a.x) * min(1.0, r * 1.3 / soft) * smoothstep(0.0, 0.05, a.y);
}
/** The same for nut and collar, seen from the plate. */
float stub(vec3 p, vec3 l, float wide) {
  vec2 m = l.xy / max(l.z, 0.02);
  float mm = max(dot(m, m), 0.0001), k = -dot(p.xy, m) / mm;
  float a = clamp(k, 0.0, max(TALL * size - p.z, 0.0)), b = clamp(k, 0.0, max(TOP * size - p.z, 0.0));
  float da = length(p.xy + m * a) - HEX * 1.06 * size, db = length(p.xy + m * b) - COLLAR * size;
  float sa = 0.004 + a * wide * 1.4 + px, sb = 0.004 + b * wide * 1.4 + px;
  return max(smoothstep(sa, -sa, da), smoothstep(sb, -sb, db));
}
float slabEdge(vec2 p) { vec2 q = abs(p - plate.xy) - plate.zw + slab.x; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - slab.x; }
/** The lamp at a point: direction, and how much is left at that distance. */
vec4 fromLamp(vec3 p) { vec3 l = lamp - p; float d = dot(l, l), far = dot(lamp, lamp); return vec4(l * inversesqrt(d), far / d); }

/** The studio as metal sees it. */
vec3 studio(vec3 r, float rough) {
  float s = 0.02 + rough, all = 0.0;
  if (day > 0.004 || off > 0.5) {
    vec3 c = normalize(lamp);
    float key = box(r, c, normalize(vec3(c.z, 0.0, -c.x)), vec2(0.42, 0.30), s);
    float flagL = box(r, vec3(-0.8209, 0.5017, 0.2736), vec3(0.0, 0.0, 1.0), vec2(1.2, 0.50), s * 1.4);
    float flagR = box(r, vec3(0.9109, 0.3356, 0.2397), vec3(0.0, 0.0, 1.0), vec2(1.2, 0.40), s * 1.4);
    float self = box(r, vec3(0.0499, -0.7990, 0.5993), vec3(1.0, 0.0, 0.0), vec2(0.13, 3.0), s * 1.6);
    float lit = mix(mix(0.34, 1.05, smoothstep(-0.1, 0.75, r.z)), 0.025, max(max(flagL, flagR), self * 0.85)) + key * 2.6;
    float plain = mix(0.16, 0.62, smoothstep(-0.2, 0.9, r.z)) * (1.0 - 0.6 * max(flagL, flagR));
    all = mix(lit * day, plain, off);
  }
  /* at night two thin tubes behind it, low, and a weak one above */
  if (dusk > 0.004 && off < 0.5) {
    float tube = box(r, vec3(-0.8474, 0.4533, 0.2759), vec3(0.0, 0.0, 1.0), vec2(1.3, 0.10), s * 0.9);
    float other = box(r, vec3(0.8334, 0.4361, 0.3392), vec3(0.0, 0.0, 1.0), vec2(0.9, 0.035), s * 0.8);
    float above = box(r, vec3(0.0, 0.7507, 0.6606), vec3(1.0, 0.0, 0.0), vec2(1.5, 0.035), s);
    all += (tube * 2.2 + other + above * 0.5 + 0.006) * dusk;
  }
  return vec3(all);
}
/** Paint without its details: what a reflection shows. */
vec3 paintFar(vec3 p) {
  vec4 l = fromLamp(p);
  float d = length(p.xy);
  float open_ = smoothstep(HEX * size * 0.9, HEX * size * 2.6, d);
  float gone = smoothstep(0.0, 0.04, slabEdge(p.xy)) * (1.0 - bare);
  return mix(paint, ground, gone) * mix(day * l.w * max(l.z, 0.0) * 1.06 + 0.012 * dusk, 0.42, off) * (0.35 + 0.65 * open_);
}
vec3 mirror(vec3 p, vec3 r, float rough) {
  vec3 up = studio(r, rough), down = vec3(0.0);
  if (r.z < 0.12) down = paintFar(vec3(p.xy + r.xy * min(p.z / max(-r.z, 0.04), 2.5), 0.0));
  return mix(up, down, smoothstep(0.06 + rough * 0.5, -0.06 - rough * 0.5, r.z));
}

/** Top of the plate. */
vec3 face(vec3 p, vec3 v, float edge) {
  vec4 l = fromLamp(p);
  float key = l.w * l.z, hidden = 1.0, ao = 1.0, near_ = dot(p.xy, p.xy), pale = dot(paint, vec3(0.3, 0.6, 0.1));
#if RICH > 0
  /* the shadow of the lever lies between two points: look for it only there */
  vec2 way = shadeTo - shadeFrom, w = p.xy - shadeFrom;
  vec2 far_ = w - way * clamp(dot(w, way) / max(dot(way, way), 0.0001), 0.0, 1.0);
  if (dot(far_, far_) < reach * reach) {
    float shade = 0.0, turn = hum(gl_FragCoord.xy);
    for (int i = 0; i < 12; i++) {
      if (i >= shots) break;
      float a = lean.x + lean.y * ((float(i) + turn) / float(shots) - 0.5);
      shade += veil(p, l.xyz, 0.013, vec3(sin(a), 0.0, cos(a)));
    }
    hidden -= shade / float(shots);
  }
  if (near_ < 0.13 * size * size) {
    float d = max(sqrt(near_) - HEX * size * 1.02, 0.0);
    hidden = min(hidden, 1.0 - stub(p, l.xyz, 0.013));
    ao -= 0.55 * exp(-d / (0.055 * size));
  }
#endif
  /* day: the lamp, and the white room around it; night: only what comes from behind, across the plate */
  vec2 at = (p.xy - plate.xy) / plate.zw;
  float sky = 0.17 * ao, dim = (0.004 + 0.020 * smoothstep(-0.7, 1.1, at.y - at.x * 0.4)) * (1.0 + 0.7 * bare) * dusk * ao;
  float have = mix((key * 1.08 * hidden + sky) * day + dim, 0.40 * ao * (0.75 + 0.25 * hidden), off);
  vec3 col = paint * have + 0.010 * (day * hidden + dusk * 0.5) * (1.0 - off);

#if RICH > 0
  vec2 q = (p.xy - page.xy) * page.zw;
  if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
    float deep = 0.016, blunt = 1.0 / (px * 1.1);
    vec3 words = textureLod(sheet, q, 0.0).xyz;
    vec3 wall = paint * have * 0.42;
    vec2 seen = v.xy / v.z * deep;
    if (min(words.x, words.y) < px) {
      vec3 bed = clamp(0.5 - textureLod(sheet, q + seen * page.zw, 0.0).xyz * blunt, 0.0, 1.0);
      vec3 lit = clamp(0.5 - textureLod(sheet, q + (seen + l.xy / l.z * deep) * page.zw, 0.0).xyz / (px * 1.6 + deep * 0.12), 0.0, 1.0);
      /* ON is filled with ink: it exists only in the light */
      vec3 filled = ink * (key * hidden * mix(0.55, 1.0, lit.x) + sky * 0.8) * day + ink * dim * 0.5;
      filled = mix(filled, ink * 0.42 + 0.03, off);
      col = mix(col, mix(wall, filled, bed.x), clamp(0.5 - words.x * blunt, 0.0, 1.0));
      /* OFF is only milled: bare metal. It shows what it sees, and at night that is the tube behind the plate */
      float brush_ = 0.86 + 0.28 * grit(p.y * 210.0 + 3.0) * smoothstep(0.012, 0.004, px);
      float glint = (0.52 + 0.22 * smoothstep(-1.0, 0.2, p.x) - 0.10 * at.y) * dusk * brush_;
      vec3 metal = vec3(mix(0.70, 0.78, pale * day)) * (glint + (paint * 0.90 + mix(0.09, 0.02, pale)) * (key * hidden * mix(0.78, 1.0, lit.y) * 0.80 + sky) * day * mix(1.0, brush_, 0.4));
      metal = mix(metal, paint * have * 0.86, off);
      col = mix(col, mix(wall, metal, bed.y), clamp(0.5 - words.y * blunt, 0.0, 1.0));
    }
    /* the label is printed: it stays readable whatever the lamp does */
    vec3 said = mix(ink * (key * hidden + sky) * day, vec3(0.42), dusk);
    col = mix(col, mix(said, ink * 0.42 + 0.06, off), clamp(0.5 - words.z / px, 0.0, 1.0));
  }
  /* the edge is broken by a hair */
  if (edge > -0.12 - hem.y * 6.0) {
    float rim = smoothstep(-hem.x - px * 0.7, -hem.x + px * 0.7, edge);
    vec2 to = abs(at.x) > abs(at.y) ? vec2(sign(at.x + 0.0001), 0.0) : vec2(0.0, sign(at.y + 0.0001));
    float side = max(dot(normalize(vec3(to, 0.9)), l.xyz), 0.0);
    col = mix(col, paint * mix(day * (0.12 + 0.80 * side * side) + dusk * (0.05 + 0.10 * max(to.y, 0.0) + 0.05 * max(-to.x, 0.0)), 0.30 + 0.1 * to.y, off), rim * 0.9);
    col = mix(col, mark, focus * smoothstep(hem.y + px, hem.y, abs(edge + hem.y * 5.0)));
  }
#endif
  return col;
}

#if RICH > 0
/** Beside the plate: its flank, or the ground under it. */
vec4 beyond(vec3 e, vec3 d, float t0) {
  vec3 p = e + d * t0;
  float t = t0, hit = 0.0, best = 9.0;
  for (int i = 0; i < 14; i++) {
    p = e + d * t;
    if (p.z < -slab.y) break;
    float s = slabEdge(p.xy);
    best = min(best, s);
    if (s < px * 0.3) { hit = 1.0; break; }
    t += max(s / max(length(d.xy), 0.05), px * 0.5);
  }
  vec3 col;
  if (hit > 0.5) {
    vec2 g = vec2(slabEdge(p.xy + vec2(0.002, 0.0)) - slabEdge(p.xy - vec2(0.002, 0.0)), slabEdge(p.xy + vec2(0.0, 0.002)) - slabEdge(p.xy - vec2(0.0, 0.002)));
    vec3 n = vec3(normalize(g + 0.00001), 0.0), r = reflect(d, n);
    float h = clamp(-p.z / slab.y, 0.0, 1.0);
    vec4 l = fromLamp(p);
    col = paint * mix(day * (max(dot(n, l.xyz), 0.0) * l.w * 0.8 + 0.16 + 0.10 * h) + dusk * 0.004, 0.24, off);
    col *= 1.0 - 0.9 * smoothstep(0.80, 1.0, h);
  } else {
    float tg = (-slab.y - 0.03 - e.z) / min(d.z, -0.001);
    p = e + d * tg;
    vec4 l = fromLamp(p);
    /* the shadow of the slab: how deep under its edge the way to the lamp runs */
    vec2 at = p.xy + l.xy / l.z * (slab.y + 0.03);
    float s = slabEdge(at), under = slabEdge(p.xy);
    float sh = smoothstep(0.012, -0.012, s), ao = 1.0 - 0.75 * exp(-max(under, 0.0) / 0.05) - 0.18 * exp(-max(under, 0.0) / 0.25);
    /* it stands on a recess: the dark line under it */
    col = ground * (0.08 + 0.92 * smoothstep(0.0, 0.028, under)) * mix(day * (l.w * l.z * 0.88 * (1.0 - sh) + 0.19 * ao) + dusk * 0.004 * ao, 0.44 * ao, off);
  }
  return vec4(col, hit);
}

#endif
#if RICH > 2
/** Nut and collar as a distance. y: 0 nut, 1 collar, 2 the dark inside. */
vec2 parts(vec3 p) {
  p /= size;
  const float c = 0.9511, s = 0.3090;                          // a nut is never square to the plate's edge
  vec2 h = abs(vec2(c * p.x - s * p.y, s * p.x + c * p.y));
  float hex = max(h.x * 0.866025 + h.y * 0.5, h.y) - HEX * 0.93, r = length(p.xy);
  float nut = max(max(hex, max(p.z - TALL, -p.z)), (r + (p.z - TALL) * 1.75 - HEX * 0.985) * 0.4961);
  float groove = 0.006 * smoothstep(0.010, 0.004, abs(p.z - 0.128));
  float tube = max(r - COLLAR + groove, p.z - TOP);
  tube = max(tube, (r - COLLAR + (p.z - TOP) + 0.014) * 0.7071);
  float hole = max(0.074 + 0.55 * max(p.z - TOP + 0.03, 0.0) - r, TOP - 0.07 - p.z);
  float ring_ = max(tube, hole);
  return vec2(min(nut, ring_) * size, nut < ring_ ? 0.0 : (hole > tube - 0.004 ? 2.0 : 1.0));
}
vec4 stubSeen(vec3 e, vec3 d, vec3 axis, out float dist) {
  dist = 99.0;
  vec3 mid = vec3(0.0, 0.0, 0.10 * size) - e;
  float b = dot(mid, d), rr = 0.225 * size;
  vec4 c = vec4(0.0);
  float q = rr * rr - dot(mid, mid) + b * b;
  float stop_ = -e.z / d.z;
  if (q > 0.0 && b - sqrt(q) < stop_) {
    float t = b - sqrt(q), best = 9.0, at = t;
    vec2 m = vec2(9.0);
    for (int i = 0; i < 26; i++) {
      m = parts(e + d * t);
      if (m.x < best) { best = m.x; at = t; }
      if (m.x < px * 0.12 || t > min(stop_, b + sqrt(q))) break;
      t += m.x;
    }
    float a = best > px * 0.12 ? clamp(1.0 - (best - px * 0.12) / (px * 0.9), 0.0, 1.0) : 1.0;
    if (a > 0.0) {
      vec3 p = e + d * at, k = vec3(1.0, -1.0, 0.0);
      float w = max(px * 0.5, 0.0012);
      vec3 n = normalize(k.xyy * parts(p + k.xyy * w).x + k.yyx * parts(p + k.yyx * w).x + k.yxy * parts(p + k.yxy * w).x + k.xxx * parts(p + k.xxx * w).x);
      float who = parts(p).y, r = length(p.xy) / size;
      /* turned faces: fine rings, so light spreads across them */
      vec3 out_ = normalize(vec3(p.xy, 0.0001));
      float flat_ = smoothstep(0.7, 0.95, n.z), fine = smoothstep(0.0022, 0.0008, px);
      n = normalize(n + out_ * (grit(r * 300.0) - 0.5) * 0.16 * flat_ * fine);
      vec4 l = fromLamp(p);
      float hide = veil(p + n * 0.01, l.xyz, 0.013, axis), ao = mix(0.25, 1.0, smoothstep(-0.02, 0.07, p.z / size + max(n.z, 0.0)));
      vec3 v = -d, rf = reflect(d, n);
      vec3 col = mirror(p, rf, 0.10 + 0.12 * flat_) * ao;
      if (who < 0.5) col *= mix(1.0, 1.0 - 0.75 * smoothstep(0.10, 0.03, abs(r - COLLAR)), flat_);
      float direct = max(dot(n, l.xyz), 0.0) * l.w * (1.0 - hide);
      col = steel * (col * (0.55 + 0.30 * (1.0 - hide)) + direct * 0.20 * day);
            /* rings catch a light only where they run square to it: two bright wedges that stand still */
      vec3 hv = normalize(l.xyz + v), night = normalize(normalize(vec3(-0.75, 0.62, 0.28)) + v), t_ = vec3(-out_.y, out_.x, 0.0);
      float wa = dot(hv, t_) / 0.16, wb = dot(night, t_) / 0.13;
      col += steel * flat_ * step(who, 1.5) * (exp(-wa * wa) * 0.75 * day * (1.0 - hide) * (1.0 - off) + exp(-wb * wb) * 0.30 * dusk);
      if (who > 1.5) col *= 0.03;
      c = vec4(col, 1.0) * a;
      dist = at;
    }
  }
  return c;
}
#endif
#if RICH > 1
vec4 leverSeen(vec3 e, vec3 d, vec3 axis, out float dist) {
  vec3 a = pass(e, d, axis), foot = vec3(0.0, 0.0, FOOT * size);
  float cover = clamp(0.5 - a.x / px, 0.0, 1.0), end = 1.0 - lean.z;
  vec4 c = vec4(0.0);
  dist = 99.0;
  if (cover > 0.0) {
    /* the cone with its round end */
    float ra = lean.w, rb = lean.z, rr = ra - rb, m0 = end * end;
    vec3 ba = axis * end, oa = e - foot, ob = oa - ba;
    float m1 = dot(ba, oa), m2 = dot(ba, d), m3 = dot(d, oa), m5 = dot(oa, oa), m6 = dot(ob, d), m7 = dot(ob, ob);
    float d2 = m0 - rr * rr, k2 = d2 - m2 * m2, k1 = d2 * m3 - m1 * m2 + m2 * rr * ra, k0 = d2 * m5 - m1 * m1 + m1 * rr * ra * 2.0 - m0 * ra * ra;
    float t = a.y, h = k1 * k1 - k0 * k2;
    vec3 n = normalize(e + d * a.y - foot - axis * a.z);
    float s = a.z, side = 0.0;
    if (h > 0.0) {
      float tt = (-sqrt(h) - k1) / k2, y = m1 - ra * rr + tt * m2;
      if (y > 0.0 && y < d2) { side = 1.0; t = tt; n = normalize(d2 * (oa + tt * d) - ba * y); }
    }
    float h2 = m6 * m6 - m7 + rb * rb;
    vec3 tip = foot + ba;
    if (h2 > 0.0 && side < 0.5) {
      float tt = -m6 - sqrt(h2);
      vec3 q = e + d * tt;
      t = tt; n = normalize(q - tip);
    }
    vec3 p = e + d * t;
    s = dot(p - foot, axis) / (end + rb);
    /* lathe marks run round it */
    float fine = smoothstep(0.0022, 0.0008, px);
    /* At its very edge a round bar shows the whole room in a hair's breadth: stop half a pixel before. */
    vec3 front = normalize(-d + axis * dot(d, axis)), aside = cross(axis, front), girth = normalize(n - axis * dot(n, axis));
    float most = 1.0 - 0.75 * px / mix(ra, rb, clamp(s, 0.0, 1.0)), sn = clamp(dot(girth, aside), -most, most);
    girth = aside * sn + front * sqrt(1.0 - sn * sn);
    n = normalize(n + axis * (grit(s * 260.0) - 0.5) * 0.030 * fine);
    vec3 r = reflect(d, n);
    float up = 1.0 - max(dot(-d, n), 0.0), fr = up * up * up * up * up;
    float base = smoothstep(-0.02, 0.12, p.z / size - TOP);
    /* Turned marks run round it, so they scatter along it: the lights of the room stretch into lines from end to end. */
    vec3 across = reflect(d, girth);
    across = normalize(across - axis * dot(across, axis) + axis * 0.42);
    vec4 l = fromLamp(p);
    /* the lamp itself is such a line too, thin and hard */
    vec3 hv = l.xyz - d, line = normalize(hv - axis * dot(hv, axis));
    float key = max(dot(n, l.xyz), 0.0) * l.w, hot = dot(girth, line);
    hot = exp((hot - 1.0) * 260.0) * day * (1.0 - off);
    vec3 look = mix(mirror(p, r, 0.045), (studio(across, 0.03 + px * 6.0 + abs(lean.y) * 0.25) * mix(0.55, 1.0, smoothstep(0.1, 0.9, s)) + hot * 1.5) * (1.0 - 0.5 * max(dot(n, axis), 0.0)), 0.88), metal = look * mix(steel, vec3(1.0), fr) * (0.06 + 0.94 * base);
    /* the red end: lacquer over steel */
    float w = px * 0.9, from = 1.0 - ring;
    float red = smoothstep(from - w, from + w, s) * step(0.001, ring);
    vec3 gloss = studio(r, 0.10), coat = mark * mix(1.0, 0.66, min(mark.g, mark.b)) * mix((key * key * 0.52 + key * 0.24 + 0.05 + 0.10 * n.z) * day + 0.010 * dusk, 0.35 + 0.25 * n.z, off) + gloss * (0.032 + 0.9 * fr);
    float seam = smoothstep(0.004 + w, w * 0.5, abs(s - from)) * step(0.001, ring);
    c = vec4(mix(mix(metal, coat, red), metal * 0.12, seam * 0.8), 1.0) * cover;
    dist = t;
  }
  return c;
}
#endif
/** sRGB by three roots: exact to a third of a step, and much cheaper than a power for every pixel. */
vec3 roots(vec3 c) { vec3 a = sqrt(max(c, 0.0)), b = sqrt(a), d = sqrt(b); return max(min(c * 12.92, 1.0), 0.0) * step(c, vec3(0.0031308)) + (0.585122381 * a + 0.783140355 * b - 0.368262736 * d) * step(0.0031308, c); }
vec3 shoulder(vec3 c) { return mix(c, 0.80 + 0.20 * (1.0 - exp(-(c - 0.80) / 0.20)), step(0.80, c)); }

void main() {
  vec2 at = uv * 2.0 - 1.0;
  vec3 d0 = normalize(camF + camR * at.x + camU * at.y);
  float t0 = -eye.z / min(d0.z, -0.001);
  vec3 p0 = eye + d0 * t0;
  vec4 back = vec4(0.0, 0.0, 0.0, 1.0);
#if RICH == 0
  back.rgb = face(p0, -d0, -9.0);
#else
  float edge = slabEdge(p0.xy), on_ = clamp(0.5 - edge / px, 0.0, 1.0);
  if (on_ > 0.0) back.rgb = face(p0, -d0, edge);
  if (bare > 0.5) back = vec4(back.rgb, 1.0) * on_;
  else if (on_ < 1.0) back.rgb = mix(beyond(eye, d0, t0).rgb, back.rgb, on_);

#endif

#if RICH > 1
  vec3 m = vec3(sin(lean.x), 0.0, cos(lean.x)), near_ = pass(eye, d0, m), mid = vec3(0.0, 0.0, 0.1 * size) - eye;
  float round_ = length(mid - d0 * dot(mid, d0)) - 0.235 * size;
  if (min(near_.x - abs(lean.y) * 0.62, round_) < px * 2.0) {
    float turn = hum(gl_FragCoord.xy + 17.0), ta = 99.0, tb = 99.0, sa = 0.0, sb = 0.0, wa = 0.0, wb = 0.0;
    vec4 A = vec4(0.0), B = vec4(0.0);
    vec3 axis = m;
    for (int i = 0; i < 12; i++) {
      if (i >= shots) break;
      float a = lean.x + lean.y * ((float(i) + turn) / float(shots) - 0.5);
      axis = vec3(sin(a), 0.0, cos(a));
      vec4 c = leverSeen(eye, d0, axis, ta);
      A += c;
      if (c.a > 0.0) { sa += ta; wa += 1.0; }
    }
    A /= float(shots);
#if RICH > 2
    if (round_ < px * 2.0) {
      for (int i = 0; i < 4; i++) {
        if (i >= looks) break;
        vec2 j = looks > 1 ? vec2(fract((float(i) + 0.5) * 0.7548777), fract((float(i) + 0.5) * 0.5698403)) - 0.5 : vec2(0.0);
        vec4 c = stubSeen(eye, normalize(camF + camR * (at.x + j.x * pixel.x) + camU * (at.y + j.y * pixel.y)), m, tb);
        B += c;
        if (c.a > 0.0) { sb += tb; wb += 1.0; }
      }
      B /= float(looks);
    }
#endif
    bool front = sa / max(wa, 1.0) < sb / max(wb, 1.0) || wb < 0.5;
    vec4 sum = front ? A + B * (1.0 - A.a) : B + A * (1.0 - B.a);
    back = sum + back * (1.0 - sum.a);
  }
#endif
  vec3 c = back.a > 0.0 ? back.rgb / back.a : vec3(0.0);
  o = vec4((roots(shoulder(c)) + dither(gl_FragCoord.xy)) * back.a, back.a);
}`;

/* ========================================================================== pieces/lever/tiles */

/** A spot in the picture: 0..1 across and up, and its radius in heights of the picture. Two spots make a capsule. */
interface LeverBlob { a: [number, number]; b: [number, number]; r: number }
interface LeverScene {
  /** From a place in the picture (0..1) to the plate. */
  onPlate(u: number, v: number): [number, number];
  /** How deep inside the plate a point lies: positive is outside. */
  edge(x: number, y: number): number;
  /** Closer to the edge than this there is something to draw. */
  hem: number;
  /** Lever and nut, in the picture. */
  bodies: LeverBlob[];
  nut: LeverBlob;
  /** Shadows, on the plate: from, to, radius. */
  shades: LeverBlob[];
  /** Where words are, on the plate: middle and half size. */
  words: readonly { x: number; y: number; w: number; h: number }[];
}

const leverAway = (x: number, y: number, s: LeverBlob) => {
  const wx = s.b[0] - s.a[0], wy = s.b[1] - s.a[1], k = Math.max(0, Math.min(1, ((x - s.a[0]) * wx + (y - s.a[1]) * wy) / (wx * wx + wy * wy || 1)));
  return Math.hypot(x - s.a[0] - wx * k, y - s.a[1] - wy * k);
};

/** Cuts the picture into tiles and gives each the program it needs. */
class LeverTiles {
  private programs: Program[];
  private meshes: Mesh[] = [];
  private data: Float32Array[] = [];
  private room = 0;
  private g: GL;
  constructor(g: GL) {
    this.g = g;
    this.programs = ([0, 1, 2, 3] as const).map((k) => g.program(leverVert, leverFrag(k)));
  }
  draw(aspect: number, scene: LeverScene, uniforms: Record<string, Uniform>) {
    const cols = Math.max(6, Math.round(26 * Math.min(1, aspect))), rows = Math.max(5, Math.round(cols / aspect)), n = cols * rows, count = [0, 0, 0, 0];
    if (n !== this.room) {
      this.room = n;
      this.meshes.forEach((m) => m.dispose());
      this.data = [0, 1, 2, 3].map(() => new Float32Array(n * 4));
      this.meshes = this.data.map((data) => this.g.mesh({ corner: { size: 2, data: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]) }, tile: { size: 4, data, instanced: true } }, ['corner', 'tile']));
    }
    const du = 1 / cols, dv = 1 / rows, half = Math.hypot(du * aspect, dv) / 2;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const u0 = i * du, v0 = j * dv, u = u0 + du / 2, v = v0 + dv / 2;
      let kind = 0;
      if (leverAway(u * aspect, v, scene.nut) < scene.nut.r + half) kind = 3;
      else if (scene.bodies.some((b) => leverAway(u * aspect, v, b) < b.r + half)) kind = 2;
      else {
        let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
        for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const [x, y] = scene.onPlate(u0 + a * du, v0 + b * dv);
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
          if (scene.edge(x, y) > -scene.hem) kind = 1;
        }
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, r = Math.hypot(x1 - x0, y1 - y0) / 2;
        if (!kind && scene.shades.some((s) => leverAway(mx, my, s) < s.r + r)) kind = 1;
        if (!kind && scene.words.some((w) => Math.abs(mx - w.x) < w.w + 0.03 + (x1 - x0) / 2 && Math.abs(my - w.y) < w.h * 1.35 + 0.03 + (y1 - y0) / 2)) kind = 1;
      }
      const d = this.data[kind], k = count[kind]++ * 4;
      d[k] = u0; d[k + 1] = v0; d[k + 2] = i === cols - 1 ? 1 : (i + 1) * du; d[k + 3] = j === rows - 1 ? 1 : (j + 1) * dv;
    }
    count.forEach((m, k) => {
      if (!m) return;
      this.meshes[k].update('tile', this.data[k]);
      this.programs[k].use(uniforms);
      this.g.draw(this.meshes[k], this.g.gl.TRIANGLE_STRIP, m);
    });
  }
}

/* =================================================================================== core/rand */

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

/* =========================================================================== pieces/lever/plan */

/**
 * Everything in units of the lever: 1 is from its pivot to its tip. The plate lies in z = 0, x to the right, y away
 * from the viewer, z towards the lamp.
 */
interface LeverPlan {
  /** Middle of the plate and half its size, radius of its corners, thickness. */
  plate: [x: number, y: number, w: number, h: number];
  round: number;
  thick: number;
  /** Half the width and height of the picture in the plane z = 0 seen square on. */
  frame: [number, number];
  /** What the camera looks at. */
  aim: [number, number];
  /** How high it stands: the angle above the plate. Not used in live mode. */
  rise: number;
  /** Cells for the printed words: middle, half size. */
  words: LeverWord[];
  /** The sheet the words are drawn on: its corner and size. */
  sheet: [number, number, number, number];
}
interface LeverWord { kind: 'on' | 'off' | 'label'; text: string; x: number; y: number; w: number; h: number; align: 'left' | 'center' | 'right' }

interface LeverAsk { width: number; height: number; live: boolean; on: string; off: string; label: string; size: number; throw_: number }

/** Radius of nut and collar together, seen from above. */
const LEVER_NUT = 0.2;

function leverPlan(o: LeverAsk): LeverPlan {
  const aspect = o.width / o.height, a = (o.throw_ * Math.PI) / 180, nut = LEVER_NUT * o.size;
  const words: LeverWord[] = [];
  const pair = (x: number, y: number, inner: number, outer: number, h: number, align: boolean) => {
    const w = (outer - inner) / 2, m = (outer + inner) / 2;
    words.push({ kind: 'off', text: o.off, x: x - m, y, w, h, align: align ? 'left' : 'center' }, { kind: 'on', text: o.on, x: x + m, y, w, h, align: align ? 'right' : 'center' });
  };
  if (o.live) {
    /* Seen square on through a shift lens: the plate is the box, one unit is `u` px. */
    const top = 0.15 + 0.92 * Math.cos(a), near = LEVER_FAR / (LEVER_FAR - top), tall = LEVER_TILT * top * near + 0.11 * o.size, side = Math.sin(a) * near + 0.1 * o.size, below = nut + 0.07, cell = Math.min(o.width, o.height * 1.95), wide = o.width > cell * 1.35;
    /* Room for a row of words under the nut, or only beside it. */
    const under = o.height > cell * 0.72, row = 0.3;
    const u = under
      ? Math.min((o.height * 0.86) / (tall + nut + row + 0.12), (cell * 0.43) / Math.max(side, nut + 0.3))
      : Math.min((o.height - Math.min(12, o.height * 0.13)) / (tall + below), (cell * 0.5 - 4) / Math.max(side, nut + 0.3));
    const W = o.width / u / 2, H = o.height / u / 2, half = cell / u / 2, m = Math.min(9, o.height * 0.09) / u, px = W - half;
    const lift = Math.max(0, 2 * H - tall - (under ? nut + row + 0.12 : below)) / 2;
    const at = under ? -H + lift + row + 0.12 + nut : -H + below + lift * 0.4;
    if (under) pair(px, at - nut - 0.12 - row / 2, 0.05, Math.min(half - Math.max(m * 2, 10 / u), 1), row / 2, true);
    else {
      // Clear of the line that shows the focus.
      const h = 0.125, free = Math.max(m, 9 / u);
      pair(px, Math.max(at - nut * 0.35, -H + free + h), nut + 0.07, half - free, h, true);
    }
    if (wide && o.label) words.push({ kind: 'label', text: o.label, x: -W + m * 2 + (W * 2 - half * 2 - m * 3) / 2, y: 0, w: (W * 2 - half * 2 - m * 3) / 2, h: Math.min(H * 0.6, 26 / u), align: 'left' });
    return leverShift({ plate: [0, 0, W, H], round: Math.min(6, o.height * 0.06) / u, thick: 0.1, frame: [W, H], aim: [0, 0], rise: 90, words, sheet: [-W, -H, W * 2, H * 2] }, px, at);
  }
  const front = aspect < 1.25, tower = aspect < 0.72, rise = front ? 43 : 41, e = (rise * Math.PI) / 180, up = Math.cos(e), flat = Math.sin(e);
  let left: number, low: number;
  if (tower) {
    /* Tall and narrow: each word takes a whole line. */
    words.push({ kind: 'off', text: o.off, x: 0, y: -nut - 0.42, w: 0.8, h: 0.31, align: 'left' }, { kind: 'on', text: o.on, x: 0, y: -nut - 1.18, w: 0.8, h: 0.31, align: 'right' });
    left = 0.875; low = nut + 1.5;
  } else if (front) { pair(0, -nut - 0.27, 0.05, 0.79, 0.18, true); left = 0.875; low = nut + 0.46; }
  else { pair(0, -nut * 0.2, nut + 0.09, nut + 0.78, 0.17, false); left = nut + 0.86; low = nut + 0.16; }
  const top = Math.cos(a) * up + 0.12 * o.size, bottom = low * flat, need = (top + bottom) * 0.5 + 0.13;
  const Hh = Math.max(need, left / aspect);
  const plate: [number, number, number, number] = [0, front ? 0.16 : 0.2, Math.max(left + 0.14, Hh * aspect * 1.12), 0];
  const near = -low - (front ? 0.12 : 0.6), far = tower ? 5 : 2.6;
  plate[1] = (near + far) / 2; plate[3] = (far - near) / 2;
  return {
    plate, round: 0.07, thick: 0.11, frame: [Hh * aspect, Hh], aim: [0, (top - bottom) / 2 / flat], rise, words,
    sheet: [-left - 0.1, -low - 0.1, left * 2 + 0.2, low + 0.4],
  };
}
/** In live mode a point z above the plate appears this much higher in the picture. */
const LEVER_TILT = 0.7;
/** How far away it is. */
const LEVER_FAR = 9;

/** Move the origin to the pivot. */
function leverShift(p: LeverPlan, x: number, y: number): LeverPlan {
  p.plate[0] -= x; p.plate[1] -= y; p.aim[0] -= x; p.aim[1] -= y; p.sheet[0] -= x; p.sheet[1] -= y;
  for (const w of p.words) { w.x -= x; w.y -= y; }
  return p;
}

/**
 * The words as distances to their outlines, in units, three channels: ON, OFF and the label. ON and OFF always share
 * one size, or the longer word would look less important.
 */
function leverSheet(p: LeverPlan, font: string, px: number): { data: Float32Array; width: number; height: number } {
  const [x0, y0, w, h] = p.sheet, k = clamp(px, 40, 1400 / Math.max(w, h)), W = Math.max(8, Math.ceil(w * k)), H = Math.max(8, Math.ceil(h * k));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!, data = new Float32Array(W * H * 4).fill(9);
  const fit = (q: LeverWord, wrap = true): TextBlock => fitText(q.text, { font, tracking: -0.02, leading: 1.02, align: q.align }, { width: q.w * 2 * k, height: q.h * 2 * k * 1.75, max: q.h * 2 * k * 1.36, wrap });
  const sizes = p.words.filter((q) => q.kind !== 'label' && q.text.trim()).map((q) => fit(q).size), pair = Math.min(...sizes);
  for (const [i, kind] of (['on', 'off', 'label'] as const).entries()) {
    const q = p.words.find((z) => z.kind === kind);
    if (!q || !q.text.trim()) continue;
    // A label stays on one line as long as that does not make it tiny.
    const line = kind === 'label' ? fit(q, false) : null, size = line ? line.size : pair, broken = line && fit(q).size > line.size * 1.7;
    const b = broken ? fit(q) : fitText(q.text, { font, tracking: -0.02, leading: 1.02, align: q.align }, { width: q.w * 2 * k, height: 1e4, max: size, wrap: !line });
    ctx.clearRect(0, 0, W, H);
    ctx.font = fontAt(font, b.size);
    ctx.fillStyle = '#000';
    /* centre the ink, not the line */
    let top = 1e9, bottom = -1e9, left = 1e9, right = -1e9;
    for (const g of b.glyphs) {
      const m = ctx.measureText(g.ch);
      top = Math.min(top, g.y - m.actualBoundingBoxAscent); bottom = Math.max(bottom, g.y + m.actualBoundingBoxDescent);
      left = Math.min(left, g.x - m.actualBoundingBoxLeft); right = Math.max(right, g.x + m.actualBoundingBoxRight);
    }
    const cx = (q.x - x0) * k, cy = H - (q.y - y0) * k, half = q.w * k;
    const ox = q.align === 'left' ? cx - half - left : q.align === 'right' ? cx + half - right : cx - (left + right) / 2, oy = cy - (top + bottom) / 2;
    for (const g of b.glyphs) ctx.fillText(g.ch, ox + g.x, oy + g.y);
    const a = ctx.getImageData(0, 0, W, H).data, ink = new Uint8ClampedArray(W * H);
    for (let n = 0; n < ink.length; n++) ink[n] = a[n * 4 + 3];
    const d = distanceField({ data: ink, width: W, height: H });
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) data[((H - 1 - y) * W + x) * 4 + i] = d[y * W + x] / k;
  }
  return { data, width: W, height: H };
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

/* =========================================================================== pieces/lever/mech */

/** Steps per second: the way over the middle takes thirty milliseconds, so they are short. */
const LEVER_DT = 1 / 720;

/** `x` runs from -1 (one stop) to 1 (the other); 0 is dead centre. */
interface LeverState {
  x: number; v: number;
  /** What rings after the blow: the lever itself, and the plate that took it. */
  ring: number; ringV: number;
  flex: number; flexV: number;
  /** The lamp on its cable. */
  sway: number; swayV: number;
  /** Light of the lamp, and what the eye has got used to. */
  light: number; used: number;
  on: boolean;
  /** A finger that flicks it over: the side it goes to, or 0. */
  push: number;
  /** The stop it touched last, and whether it has run away from the film's finger since. */
  last: number; away: boolean;
  down: boolean; held: boolean; moved: boolean;
  gx: number; gy: number; from: number;
}

interface LeverSetup {
  on: boolean;
  /** Stiffness of the spring, 1 = as designed. */
  force: number;
  /** Size of the stage in px, and how far across it the tip travels from stop to stop. */
  stage: [number, number];
  travel: number;
  /** The hand of the film: where it wants the lever, how firmly it holds it. Nobody in live mode. */
  hand: ((t: number) => [where: number, grip: number]) | null;
}

const LEVER_HUMP = 0.3; // where the spring resists most

/** Over-centre spring: pushes to the nearer stop, hardest just before the middle, and not at all in the middle. */
const leverSpring = (x: number) => (2 * LEVER_HUMP * x) / (x * x + LEVER_HUMP * LEVER_HUMP);

const leverClone = (s: LeverState): LeverState => ({ ...s });

function leverRest(on: boolean): LeverState {
  return {
    x: on ? 1 : -1, v: 0, ring: 0, ringV: 0, flex: 0, flexV: 0, sway: 0, swayV: 0, light: on ? 1 : 0, used: on ? 1 : 0,
    on, push: 0, last: on ? 1 : -1, away: false, down: false, held: false, moved: false, gx: 0, gy: 0, from: 0,
  };
}

function leverAdvance(s: LeverState, t: number, input: InputTrack, o: LeverSetup) {
  const dt = LEVER_DT, spring = 760 * o.force;
  for (const m of input.sent(t - dt, t)) {
    s.on = !!m.value;
    s.push = s.on ? 1 : -1;
    s.held = false;
  }

  /* ---- the hand ---- */
  const touch = input.at(t);
  let want = 0, grip = 0, firm = 4.2, only = 0;
  if (touch.down && !s.down) { s.held = true; s.moved = false; s.gx = touch.x; s.gy = touch.y; s.from = s.x; s.push = 0; }
  if (s.held) {
    const dx = (touch.x - s.gx) * o.stage[0], dy = (touch.y - s.gy) * o.stage[1];
    if (Math.abs(dx) > 4 || Math.abs(dy) > 9) s.moved = true;
    // A finger that only rests on it already leans on the spring.
    want = s.moved ? s.from + (2 * dx) / o.travel : s.on ? 0.62 : -0.62;
    grip = 1;
    if (!touch.down) {
      s.held = false;
      grip = 0;
      if (!s.moved) { s.on = !s.on; s.push = s.on ? 1 : -1; }
    }
  } else if (o.hand && !touch.down && t < (input.touches[0]?.t ?? 1e9) && t < (input.signals[0]?.t ?? 1e9)) {
    [want, grip] = o.hand(t);
    // One fingertip against the lever: it can push, not hold, so past the middle the lever leaves it behind.
    firm = 9.5; only = -s.last;
    if (!grip) s.away = false;
    else if (s.away || s.x * only > 0.05) { s.away = true; grip = 0; }
  }
  s.down = touch.down;

  /* ---- the lever ---- */
  let pull = grip * spring * firm * clamp(want - s.x, -0.9, 0.9);
  if (only && pull * only < 0) pull = grip = 0;
  let force = spring * leverSpring(s.x) + pull - s.v * (2.5 + grip * 70);
  if (s.push) {
    if (s.x * s.push > 0.14) s.push = 0;
    else force += s.push * spring * 2.3;
  } else if (!grip && Math.abs(s.x) < 0.02 && Math.abs(s.v) < 0.5) force += s.on ? 60 : -60; // nothing stays on the edge
  s.v += force * dt;
  s.x += s.v * dt;
  if (Math.abs(s.x) >= 1) {
    const side = Math.sign(s.x);
    s.x = s.last = side;
    if (s.v * side > 0) {
      const hit = s.v;
      s.v = Math.abs(hit) > 3 ? -0.17 * hit : 0;
      if (Math.abs(hit) > 3) {
        s.ringV += hit * 0.16;
        s.flexV += hit * 0.05;
        s.swayV += hit * 0.008;
      }
    }
  }
  if (!s.push && (s.x > 0.02 || s.x < -0.02)) s.on = s.x > 0;

  /* ---- what answers ---- */
  const wr = 6.2832 * 21, wf = 6.2832 * 8.5, ws = 6.2832 * 0.42;
  s.ringV += (-wr * wr * s.ring - 2 * 0.13 * wr * s.ringV) * dt; s.ring += s.ringV * dt;
  s.flexV += (-wf * wf * (s.flex - pull * 0.0000045) - 2 * 0.3 * wf * s.flexV) * dt; s.flex += s.flexV * dt;
  s.swayV += (-ws * ws * s.sway - 2 * 0.11 * ws * s.swayV) * dt; s.sway += s.swayV * dt;

  /* ---- the light: the contact closes just past the middle; before it does, it spits ---- */
  const spit = s.x > -0.2 && s.x <= 0.04 && grip ? 0.05 * clamp((s.x + 0.2) / 0.2) * Math.max(0, Math.sin(t * 211) * Math.sin(t * 87 + 1)) : 0;
  const want_ = s.x > 0.04 ? 1 : spit;
  s.light += (want_ - s.light) * Math.min(1, dt / (want_ > s.light ? 0.013 : 0.026));
  s.used += (s.light - s.used) * Math.min(1, dt / (s.light > s.used ? 0.15 : 0.13));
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

/* ================================================================================ pieces/lever */

/**
 * Lever: a toggle switch. An over-centre spring holds it to one side; push it past the middle and it runs away from
 * your finger. What it switches is the lamp above it: ON is printed in ink and needs light, OFF is milled into bare
 * metal and shows in the dark.
 */
const leverParams = {
  ...controlParams,
  value: flag(true, '開關', { hint: '開或關；影片會從相反的一邊開始' }),
  on: text('ON', '開的字', { max: 24, hint: '印在開的那一側；留空就不印' }),
  off: text('OFF', '關的字', { max: 24 }),
  label: text('', '名稱', { max: 24, hint: '寬版的左邊會印出來，螢幕閱讀器也會唸' }),
  font: font('800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  plate: color('#f4f4f2', '面板顏色'),
  steel: color('#d9dadb', '撥桿顏色'),
  mark: color('#f0240a', '桿頭顏色'),
  size: num(1, '撥桿粗細', { min: 0.75, max: 1.35, unit: '×' }),
  throw: num(25, '扳動角度', { min: 14, max: 34, step: 1, unit: '°', hint: '從正中間到停住的角度' }),
  force: num(1, '彈簧力道', { min: 0.45, max: 1.8, unit: '×', hint: '低：慢慢倒過去；高：清脆' }),
};
type LeverOptions = Values<typeof leverParams>;

type LeverVec = [number, number, number];
const LEVER_RAD = Math.PI / 180;
/** Half the height of the picture at distance 1: 80 mm on full frame. Air above and below, as a part of half the picture. */
const LEVER_LENS = 0.15, LEVER_AIR = 0.2;
const leverDot = (a: LeverVec, b: LeverVec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const leverUnit = (a: LeverVec): LeverVec => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
const leverCross = (a: LeverVec, b: LeverVec): LeverVec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function leverMount(host: Host<LeverOptions>): Renderer {
  const g = new GL(host.canvas()), { gl } = g;
  const tiles = new LeverTiles(g);
  let plan: LeverPlan, sheet: Tex | null = null, sim: Sim<LeverState> | null = null, key = '', leaving = true, unit = 1;
  const setup: LeverSetup = { on: true, force: 1, stage: [1, 1], travel: 100, hand: null };

  function lay(print: boolean) {
    const o = host.opts;
    plan = leverPlan({ width: host.width, height: host.height, live: host.live, on: o.on, off: o.off, label: o.label, size: o.size, throw_: o.throw });
    if (!host.live) frameIt();
    unit = host.width / (plan.frame[0] * 2);
    if (!print) return;
    if (sheet) gl.deleteTexture(sheet.tex);
    sheet = g.texture({ ...leverSheet(plan, o.font, unit * Math.min(2, window.devicePixelRatio || 1) * 1.15), channels: 4 });
  }
  /** The film's camera for a turn of the orbit track. */
  function shoot(turn: number, near: number, close = 0) {
    const e = plan.rise * LEVER_RAD, z = turn * LEVER_RAD, [fw, fh] = plan.frame, k = Math.abs(close), a = host.opts.throw * LEVER_RAD, zoom = near * (1 + 1.35 * k), far = fh / zoom / LEVER_LENS;
    /* from the middle of everything to the upper half of the lever, leaning to the side that `close` says */
    const ax = mix(plan.aim[0], Math.sin(a) * 0.45 * Math.sign(close), k), ay = mix(plan.aim[1], 0, k), az = mix(0, Math.max(0.15 + Math.cos(a) * 0.72, (fh / near / 2.35 - 0.1) / Math.cos(e)), k);
    const F = leverUnit([-Math.sin(z) * Math.cos(e), Math.cos(z) * Math.cos(e), -Math.sin(e)]), r: LeverVec = [Math.cos(z), Math.sin(z), 0], u = leverCross(r, F), wide = (LEVER_LENS * fw) / fh;
    return { eye: [ax - F[0] * far, ay - F[1] * far, az - F[2] * far] as LeverVec, F, zoom, R: [r[0] * wide, r[1] * wide, 0] as LeverVec, U: [u[0] * LEVER_LENS, u[1] * LEVER_LENS, u[2] * LEVER_LENS] as LeverVec };
  }
  /** Step back until lever and words fit at both ends of the camera's way, and put them in the middle. */
  function frameIt() {
    const o = host.opts, a = o.throw * LEVER_RAD, r = 0.11 * o.size, spots: LeverVec[] = [];
    for (const k of [-1, 1]) spots.push([Math.sin(a) * k + r * k, 0, 0.15 + Math.cos(a) + r], [0, 0, 1.15 + r], [LEVER_NUT * o.size * k, -LEVER_NUT * o.size, 0]);
    for (const w of plan.words) if (w.text.trim()) for (const k of [-1, 1]) for (const j of [-1, 1]) spots.push([w.x + w.w * k, w.y + w.h * j, 0]);
    const keys = host.score.tracks.orbit.keys.map((k) => k.v), turns = [Math.min(...keys), Math.max(...keys)], aspect = host.width / host.height;
    for (let n = 0; n < 8; n++) {
      let x = 0, y0 = 9, y1 = -9;
      for (const turn of turns) {
        const c = shoot(turn, 1);
        for (const p of spots) {
          const q: LeverVec = [p[0] - c.eye[0], p[1] - c.eye[1], p[2] - c.eye[2]], z = leverDot(q, c.F);
          x = Math.max(x, Math.abs(leverDot(q, c.R)) / leverDot(c.R, c.R) / z);
          const y = leverDot(q, c.U) / leverDot(c.U, c.U) / z;
          y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
      }
      const room = 1 - LEVER_AIR * Math.max(1, 1 / aspect) * 0.5, more = Math.max(x / 0.925, (y1 - y0) / 2 / room);
      plan.aim[1] += ((y0 + y1) / 2 * plan.frame[1]) / Math.sin(plan.rise * LEVER_RAD);
      plan.frame[1] *= more; plan.frame[0] = plan.frame[1] * aspect;
    }
    plan.plate[2] = plan.frame[0] * 1.7;
  }
  function wake() {
    const o = host.opts, s = host.score, k = JSON.stringify([host.live, o.value, o.force, o.throw, host.width, host.height, s.hold, s.end, s.tracks]);
    if (sim && k === key) return;
    key = k;
    const side = o.value ? 1 : -1;
    Object.assign(setup, {
      on: host.live ? o.value : !o.value, force: o.force, stage: [host.width, host.height], travel: Math.max(30, 2 * Math.sin((o.throw * Math.PI) / 180) * unit),
      hand: host.live ? null : (t: number): [number, number] => { const q = leaving ? t : Math.min(t, s.hold); return [at(s, 'hand', q) * side, at(s, 'grip', q)]; },
    });
    sim = new Sim<LeverState>({ dt: LEVER_DT, every: 72, init: () => leverRest(setup.on), clone: leverClone, advance: (q, t, input) => leverAdvance(q, t, input, setup) }, host.input);
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, `${o.on}${o.off}${o.label}`);
      if (!plan! || ['*', 'size', 'font', 'on', 'off', 'label', 'throw', 'live'].some((k) => changed.has(k))) lay(true);
      if (changed.has('*') || changed.has('value') || changed.has('live')) key = '';
      wake();
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    value: (t) => (sim ? sim.at(t).on : host.opts.value),
    grab: () => !host.opts.disabled,
    draw({ t, clock, still, quality }) {
      const o = host.opts, score = host.score, p = plan!, live = host.live;
      wake();
      // Past the hold either the way out is played or a visitor's take goes on: two different futures.
      if (!live && clock > score.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(score.hold); }
      const s = sim!.at(clock), lead = clock - Math.floor(clock / LEVER_DT + 1e-6) * LEVER_DT, full = o.throw * LEVER_RAD;
      const angle = clamp(s.x + s.v * lead, -1, 1) * full + s.ring * 0.4, open = Math.abs(s.v) > 1.5 ? clamp(s.v / 48, -1.1, 1.1) * full : 0;

      /* ---- camera: a shift lens square on the plate in a product, a long lens from the front in the film ---- */
      let eye: LeverVec, F: LeverVec, R: LeverVec, U: LeverVec, px: number;
      const [fw, fh] = p.frame, H = g.canvas.height;
      if (live) {
        const far = LEVER_FAR, [ax, ay] = p.aim;
        eye = [ax, ay - far * LEVER_TILT, far];
        F = [0, far * LEVER_TILT, -far]; R = [fw, 0, 0]; U = [0, fh, 0];
        px = (fh * 2) / H;
      } else {
        const c = shoot(at(score, 'orbit', t), at(score, 'camera', t), at(score, 'close', t) * (o.value ? 1 : -1));
        ({ eye, F, R, U } = c);
        px = (fh * 2) / c.zoom / H;
      }
      /* The plate gives under the blow: seen from it, the camera nods. */
      const c = Math.cos(s.flex), n = Math.sin(s.flex), nod = (a: LeverVec): LeverVec => [a[0] * c - a[2] * n, a[1], a[0] * n + a[2] * c];
      if (!live) { eye = nod(eye); F = nod(F); R = nod(R); U = nod(U); }

      const flash = live ? 0.28 : 1.15, day = s.light * (1 + flash * Math.max(0, s.light - s.used)), dusk = (1 - s.light) * (0.12 + 0.88 * (1 - s.used) ** 1.5);
      const off = o.disabled ? 1 : 0, sway = live ? 0 : s.sway;
      const lamp: LeverVec = live ? [1.35, -1.3, 2.8] : [1.35 + sway * 2.2, -1.45 + sway * 0.5, 2.6];
      const paint = linear(o.plate).slice(0, 3), dark = paint[0] * 0.3 + paint[1] * 0.6 + paint[2] * 0.1 < 0.25;
      const moving = open !== 0, shots = moving ? (still ? 12 : quality > 0.5 ? 6 : 4) : 1, looks = still || quality > 0.8 ? 4 : 2;
      /* where the shadow can be: from the foot to the tip, for the first and the last moment of the exposure */
      const drop = (a: number, k: number): [number, number] => { const z = 0.15 * o.size + Math.cos(a) * k, x = Math.sin(a) * k, q = z / (lamp[2] - z); return [x + (x - lamp[0]) * q, -lamp[1] * q]; };
      const from = drop(angle, 0), to = drop(angle, 1), wander = moving ? Math.max(...[-0.55, 0.55].map((k) => { const e = drop(angle + open * k, 1); return Math.hypot(e[0] - to[0], e[1] - to[1]); })) : 0;
      const aspect = host.width / host.height, RR = leverDot(R, R), UU = leverDot(U, U), FF = leverDot(F, F);
      /* into the picture; R, U are square on each other and, in the film, on F too */
      const seen = (q: LeverVec): [number, number] => { const w: LeverVec = [q[0] - eye[0], q[1] - eye[1], q[2] - eye[2]], z = live ? w[2] / F[2] : leverDot(w, F) / FF; return [((leverDot(w, R) / z - leverDot(F, R)) / RR + 1) / 2 * aspect, ((leverDot(w, U) / z - leverDot(F, U)) / UU + 1) / 2]; };
      const foot = seen([0, 0, 0.15 * o.size]), wide = 1 / (px * H), body = (a: number) => ({ a: foot, b: seen([Math.sin(a), 0, 0.15 * o.size + Math.cos(a)]), r: 0.14 * o.size * wide });
      const bodies = [body(angle), ...(moving ? [-0.5, -0.25, 0.25, 0.5].map((k) => body(angle + open * k)) : [])];
      g.begin(null);
      tiles.draw(aspect, {
        onPlate: (u, v) => { const x = u * 2 - 1, y = v * 2 - 1, d = [0, 1, 2].map((i) => F[i] + R[i] * x + U[i] * y), k = -eye[2] / d[2]; return [eye[0] + d[0] * k, eye[1] + d[1] * k]; },
        edge: (x, y) => { const qx = Math.abs(x - p.plate[0]) - p.plate[2] + p.round, qy = Math.abs(y - p.plate[1]) - p.plate[3] + p.round; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - p.round; },
        hem: live ? 7 / unit : 0.03,
        bodies,
        nut: { a: seen([0, 0, 0.03 * o.size]), b: seen([0, 0, 0.17 * o.size]), r: 0.205 * o.size * wide },
        shades: [{ a: from, b: to, r: 0.25 * o.size + wander }, { a: [0, 0], b: [0, 0], r: 0.36 * o.size }],
        words: p.words,
      }, {
        shadeFrom: from, shadeTo: to, reach: 0.25 * o.size + wander,
        eye, camF: F, camR: R, camU: U, px, pixel: [2 / g.canvas.width, 2 / H], plate: p.plate, slab: [p.round, p.thick], bare: live ? 1 : 0, hem: [live ? 1.4 / unit : 0.02, 1 / unit], size: o.size,
        lean: [angle, open, 0.098 * o.size, 0.042 * o.size], lamp, day, dusk, off,
        sheet: sheet!, page: [p.sheet[0], p.sheet[1], 1 / p.sheet[2], 1 / p.sheet[3]],
        paint, ink: linear(dark ? '#f4f4f2' : '#0a0a0a').slice(0, 3), ground: linear('#f4f4f2').slice(0, 3), steel: linear(o.steel).slice(0, 3), mark: linear(o.disabled ? '#6b6b6a' : o.mark).slice(0, 3),
        ring: 0.05, focus: host.focused ? 1 : 0, shots, looks,
      });
    },
    dispose: () => { if (sheet) gl.deleteTexture(sheet.tex); g.dispose(); },
  };
}

const lever = define({
  id: 'lever',
  params: leverParams,
  score: leverScore,
  mount: leverMount,
  poster: 0.72,
  ratio: 0.6,
  interactive: 'press',
  touch: 'pan-y',
  settle: 1.6,
  control: control<LeverOptions>({
    kind: 'switch',
    label: (o) => o.label.trim() || '開關',
  }),
  say: (o) => `${o.label.trim() || '開關'}：${(o.value ? o.on : o.off).trim() || (o.value ? '開' : '關')}`,
});

export type { Piece, ScoreEdit, Key, Ease };
export { lever };
