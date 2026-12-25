/**
 * 繪圖臂  Plot
 * 一支筆一直繞圈，從頭到尾沒離開紙；鏡頭一拉開，原來是在寫字。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { plot } from './plot';
 *   const piece = plot('#stage', { text: 'ONE\nLINE' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 plot.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={plot} style={{ height: 480 }} />，選項寫成屬性。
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
 * 軌道　draw 畫到第幾圈、shot 鏡頭：0 特寫，1 全景、lift 提筆、arms 機臂讓開、seat 回到起點、pull 抽紙
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 字是一圈一圈圓填出來的：每一圈都是筆畫裡放得下的最大圓，所以沒有描邊，邊緣還是準的。
 * · 粗體、一到三行最好看；細字的圈很小，看起來會接近實線。字、數字、符號都能寫，彩色 emoji 只取外形。
 * · 兩個圓盤、兩根曲柄、兩支長臂長度固定，筆的位置由它們決定。圓盤轉幾圈，線就走多遠。
 * · 「特寫倍率」設 1 就沒有切鏡頭，適合背景或小尺寸。
 * · 整條線只算一次，之後跳到哪個時間都只補一小段，拖時間軸也很省。
 *
 * 選項
 *   text         'ONE\nLINE'           文字，最多 30 字          文字：不換行時自動排成最滿的樣子
 *   font         字重與字體名稱                                  字體
 *                '900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   size         1                     0.5–1.05 ×                字的大小
 *   side         'auto'                auto | bottom | right | left | top  機器位置：自動：直的畫面在下，橫的在右
 *   pitch        1                     0.4–2 ×                   圈距：小：一圈疊一圈，字是實的；大：看得見每一圈
 *   line         1                     0.5–2.5 ×                 線寬
 *   pool         0.5                   0–1                       停筆積墨：筆慢下來時線會變粗多少
 *   near         4.4                   1–8 ×                     特寫倍率：1 = 從頭到尾都看全景
 *   wait         2.4                   0.8–5 秒                  慢畫多久：加速以前，一圈一圈看得清楚的那一段
 *   heavy        1                     0.5–1.8 ×                 機臂粗細
 *   paper        '#f4f4f2'             顏色或 'transparent'      紙
 *   ink          '#0a0a0a'             顏色                      機器顏色
 *   hot          '#f0240a'             顏色                      筆與線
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

/* ========================================================================= pieces/plot/shaders */

/**
 * The line. Each instance is the way from one point to the next, bent through its neighbours (Catmull–Rom) and cut into
 * a few quads. Quads share their ends, so ink builds up only where the line really crosses itself.
 */
const PLOT_BENDS = 3;
const plotLineVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a;
layout(location = 1) in vec4 b;
layout(location = 2) in vec4 c;
layout(location = 3) in vec2 d;
uniform vec4 view;   // centre of the picture on the sheet, its zoom
uniform vec2 halfs;  // half the canvas, px
uniform float upTo;  // turns drawn so far
uniform float ink;   // width of the line on the sheet
out float side;
out float wide;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  side = 0.0; wide = 0.0;
  if (b.z >= upTo) return;
  float u = floor(float(gl_VertexID) * 0.5) / ${PLOT_BENDS}.0;
  if (c.z > upTo) u *= (upTo - b.z) / max(c.z - b.z, 1e-6);
  vec2 m0 = (c.xy - a) * 0.5, m1 = (d - b.xy) * 0.5, e = c.xy - b.xy;
  vec2 k2 = 3.0 * e - 2.0 * m0 - m1, k3 = m0 + m1 - 2.0 * e;
  vec2 p = b.xy + u * (m0 + u * (k2 + u * k3));
  vec2 dir = m0 + u * (2.0 * k2 + u * 3.0 * k3);
  if (dot(dir, dir) < 1e-10) dir = e + vec2(1e-6, 0.0);
  dir = normalize(dir);
  wide = ink * mix(b.w, c.w, u) * view.z;
  side = (mod(float(gl_VertexID), 2.0) * 2.0 - 1.0) * (max(wide, 1.0) * 0.5 + 0.75);
  p = (p - view.xy) * view.z + vec2(-dir.y, dir.x) * side;
  gl_Position = vec4(p / halfs * vec2(1.0, -1.0), 0.0, 1.0);
}`;
const plotLineFrag = `#version 300 es
precision highp float;
in float side; in float wide;
uniform vec4 color;
out vec4 o;
void main() {
  // Thinner than a pixel: a pixel wide and fainter.
  float k = clamp(max(wide, 1.0) * 0.5 + 0.5 - abs(side), 0.0, 1.0) * min(wide, 1.0);
  o = color * k;
}`;

/** One moment of one part: a tapered bar with round ends, perhaps with a rotor on its far end. Moments are added up. */
const plotPartVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 bar;    // both ends, px on the canvas
layout(location = 2) in vec4 form;   // half widths at both ends, radius of the disc on the far end, angle
layout(location = 3) in vec4 mask;   // which channel takes the part, which its rim
layout(location = 4) in float share;  // weight
layout(location = 5) in vec4 gait;    // px between this moment and the next, at both ends: across the bar, and in all
uniform vec2 halfs;
uniform float rim;
out vec2 at;
out vec4 shape;
out vec2 turn;
out vec4 into;
out float part;
out vec4 pace;
void main() {
  vec2 e = bar.zw - bar.xy;
  float l = length(e);
  vec2 u = l > 1e-4 ? e / l : vec2(1.0, 0.0);
  float more = rim + 1.0 + max(gait.z, gait.w) * 0.5, r = max(max(form.x, form.y), form.z) + more;
  at = vec2(mix(-form.x - more, l + max(form.y, form.z) + more, corner.x), (corner.y * 2.0 - 1.0) * r);
  vec2 p = bar.xy + u * at.x + vec2(-u.y, u.x) * at.y;
  shape = vec4(l, form.xyz);
  pace = gait;
  // The half moon keeps its own angle, whatever the bar does.
  vec2 h = vec2(cos(form.w), sin(form.w));
  turn = vec2(dot(h, u), dot(h, vec2(-u.y, u.x)));
  into = mask; part = share;
  gl_Position = vec4((p / halfs - 1.0) * vec2(1.0, -1.0), 0.0, 1.0);
}`;
const plotPartFrag = `#version 300 es
precision highp float;
in vec2 at; in vec4 shape; in vec2 turn; in vec4 into; in float part; in vec4 pace;
uniform float rim;
uniform float hoop;   // width of the rotor's rim
out vec4 o;
/** A band that reaches from its edge (d = 0) inwards to d = -across, softened over that many px. Any number of them side by side add up to an even tone. */
float plotBand(float d, float across, float soft) { return clamp(0.5 - d / soft, 0.0, 1.0) - clamp(0.5 - (d + across) / soft, 0.0, 1.0); }
void main() {
  float l = max(shape.x, 1e-3), y = abs(at.y);
  // A round-ended bar whose width runs from one end to the other.
  float k = (shape.y - shape.z) / l, a = sqrt(max(1.0 - k * k, 0.0));
  vec2 q = vec2(at.x, y);
  float along = q.x * a - q.y * k;
  float d = along < 0.0 ? length(q) - shape.y : along > l * a ? length(q - vec2(l, 0.0)) - shape.z : dot(q, vec2(k, a)) - shape.y;
  // Edges are as soft as the way to the next moment is long: the moments join into one smear without a seam.
  float soft = max(1.0, along < 0.0 ? pace.z : along > l * a ? pace.w : mix(pace.x, pace.y, along / (l * a)));
  float w = 2.0 * mix(shape.y, shape.z, clamp(at.x / l, 0.0, 1.0));
  float black = plotBand(d, w, soft), clear = plotBand(d - rim, w + 2.0 * rim, soft);
  if (shape.w > 0.0) {
    vec2 e = at - vec2(shape.x, 0.0);
    float r = length(e) - shape.w, far = max(1.0, pace.w);
    float inside = clamp(0.5 - r / far, 0.0, 1.0);
    float moon = hoop > 0.0 ? clamp(0.5 - dot(e, turn) / far, 0.0, 1.0) : 1.0;
    black = black * (1.0 - inside) + max(moon * inside, hoop > 0.0 ? plotBand(r, hoop, far) : 0.0);
    clear = max(clear, clamp(0.5 + (rim - r) / far, 0.0, 1.0));
  }
  o = (into * black + vec4(0.0, into.xyz) * clear) * part;
}`;

/** Everything black, laid over the sheet: the discs, then whatever lies on them, each with a rim of air around it. */
const plotOverFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D low;    // cranks: black, rim, black, rim
uniform sampler2D high;   // arms
uniform vec2 size;
uniform vec4 disc[2];     // centre, radius, px
uniform vec2 spin[2];     // angle, sweep while the shutter is open
uniform vec4 track[4];    // windows, two rings of them a disc: from, to (px), how many, share of the way that is open
uniform float rim;
uniform vec3 ink;
out vec4 o;
const float PI = 3.14159265;
/** Length of open window between 0 and x, counted in windows. */
float plotGate(float x, float open) { return floor(x) * open + min(fract(x), open); }
/** How open a ring of windows is here, averaged over what has gone past while the shutter was open. */
float plotOpen(vec2 q, float r, vec2 s, vec4 t) {
  float ring = clamp(min(r - t.x, t.y - r) + 0.5, 0.0, 1.0);
  if (ring <= 0.0) return 0.0;
  float w = (s.y + 1.0 / max(r, 1.0)) / (2.0 * PI) * t.z;
  float x = fract((atan(q.y, q.x) - s.x) / (2.0 * PI)) * t.z + t.w * 0.5 + 8.0;
  return ring * clamp((plotGate(x + w * 0.5, t.w) - plotGate(x - w * 0.5, t.w)) / w, 0.0, 1.0);
}
void main() {
  vec2 p = vec2(uv.x, 1.0 - uv.y) * size;
  float m = 0.0;
  for (int i = 0; i < 2; i++) {
    vec2 q = p - disc[i].xy;
    float r = length(q);
    if (r > disc[i].z + rim + 1.0) continue;
    float body = clamp(disc[i].z + 0.5 - r, 0.0, 1.0);
    for (int j = 0; j < 2; j++) body *= 1.0 - plotOpen(q, r, spin[i], track[i * 2 + j]);
    m = max(m, body);
  }
  // A sum of many small shares may fall a little short: full black has to be full.
  vec4 a = min(texture(low, uv) * 1.06, 1.0), b = min(texture(high, uv) * 1.06, 1.0);
  m = m * (1.0 - a.y) + a.x;
  m = m * (1.0 - a.w) + a.z;
  // Both arms end on the pen: they meet nowhere else, so there they are one.
  m = m * (1.0 - max(b.y, b.w));
  m = 1.0 - (1.0 - m) * (1.0 - b.x) * (1.0 - b.z);
  o = vec4(ink, 1.0) * clamp(m, 0.0, 1.0);
}`;

/** The pen, on top of everything. */
const plotPenFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D low;
uniform vec3 ink;
uniform vec3 eye;
out vec4 o;
void main() {
  vec4 a = min(texture(low, uv) * 1.06, 1.0);
  o = vec4(ink * a.x, a.x) * (1.0 - a.z) + vec4(eye, 1.0) * a.z;
}`;

/** Dry ink, pixel for pixel. */
const plotBlotFrag = `#version 300 es
precision highp float;
uniform sampler2D sheet;
uniform vec4 color;
out vec4 o;
void main() { o = color * texelFetch(sheet, ivec2(int(gl_FragCoord.x), textureSize(sheet, 0).y - 1 - int(gl_FragCoord.y)), 0).r; }`;

/** The drawn sheet, on its way out: moved, a little askew, smeared along its way. A fresh one lies below. */
const plotSheetFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D sheet;
uniform vec2 size;
uniform vec3 move;    // px to the side so far, px while the shutter is open, px of paper beyond the frame
uniform vec2 lean;    // sine and cosine of the angle
uniform vec3 trim;
uniform vec3 ink;
uniform float hair;   // the cut edge of the sheet, px
uniform float taps;
out vec4 o;
vec2 plotBack(vec2 p) {
  p.y -= size.y * 0.5;
  return vec2(p.x * lean.y + p.y * lean.x, p.y * lean.y - p.x * lean.x + size.y * 0.5);
}
void main() {
  vec2 p = vec2(uv.x + move.x / size.x, 1.0 - uv.y) * size;
  float sum = 0.0;
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 0; i < 16; i++) {
    if (float(i) >= taps) break;
    vec2 q = plotBack(p + vec2(move.y * ((float(i) + grain) / taps - 0.5), 0.0));
    float c = textureLod(sheet, q / size, 0.0).r;
    if (q.x > 0.0 && q.y > 0.0 && q.x < size.x && q.y < size.y) sum += c;
  }
  o = vec4(ink, 1.0) * (sum / taps);
  // The edge is a line: its smear is an even band.
  float d = size.x + move.z - plotBack(p).x, w = move.y + 1.0;
  float cut = (clamp(d + w * 0.5, 0.0, hair) - clamp(d - w * 0.5, 0.0, hair)) / w;
  o = o * (1.0 - cut) + vec4(trim, 1.0) * cut;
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

/* ============================================================================= pieces/plot/rig */

/**
 * The machine, seen from above. Two discs roll against each other. On each axle turns a crank, on the end of the crank
 * a small rotor, and from a pin on the rotor a long arm leads to the pen. All lengths are fixed. The cranks take the
 * pen across the sheet; both rotors turn together, and since both pins move alike, the pen draws the same small circle.
 */
type PlotSide = 'bottom' | 'right' | 'left' | 'top';

interface PlotRig {
  /** Where the words may go, px. */
  area: [number, number, number, number];
  side: PlotSide;
  /** Axles, disc radii, lengths of crank and arm, and to which side the elbow bends. */
  axle: [number, number][];
  /** How far the machine backs out of the frame once the words are done, px. */
  slip: [number, number];
  disc: number[];
  crank: number[];
  arm: number[];
  bend: number[];
  rotor: number;
  /** Where the pen rests while the words are looked at. */
  park: [number, number];
  /** Half the thickness of the arms. */
  thick: number;
}

/** Where everything is. Points in px of the wide shot. */
interface PlotPose { elbow: number[]; axle: number[] }

function plotRig(W: number, H: number, side: PlotSide, size: number, heavy: number, box?: [number, number, number, number], loop = 0): PlotRig {
  const flat = side === 'left' || side === 'right';
  const deep = flat ? W : H, wide = flat ? H : W;
  /** From along / away from the machine's side of the frame to px. */
  const map = (u: number, v: number): [number, number] =>
    side === 'bottom' ? [u, H - v] : side === 'top' ? [W - u, v] : side === 'right' ? [W - v, H - u] : [v, u];
  const margin = Math.min(W, H) * 0.066;
  const zone = Math.min(deep * mix(0.3, 0.315, smooth(1, 1.4, deep / wide)), wide * 0.7);
  const R1 = zone * 0.5, R2 = (R1 * 7) / 12, u1 = Math.max(R1 * 0.86, wide * 0.29), tilt = 0.2;
  const p1 = [u1, zone * 0.43], p2 = [u1 + (R1 + R2) * Math.cos(tilt), p1[1] + (R1 + R2) * Math.sin(tilt)];
  const corner = [map(margin, zone + margin * 0.6), map(wide - margin, deep - margin)];
  const area: PlotRig['area'] = [Math.min(corner[0][0], corner[1][0]), Math.min(corner[0][1], corner[1][1]), Math.max(corner[0][0], corner[1][0]), Math.max(corner[0][1], corner[1][1])];
  const cx = (area[0] + area[2]) / 2, cy = (area[1] + area[3]) / 2;
  for (const i of [0, 2]) area[i] = cx + (area[i] - cx) * size;
  for (const i of [1, 3]) area[i] = cy + (area[i] - cy) * size;
  const axle = [map(p1[0], p1[1]), map(p2[0], p2[1])], [x0, y0, x1, y1] = box ?? area;
  const rig: PlotRig = { area, side, axle, disc: [R1, R2], slip: [0, 0], crank: [0, 0], arm: [0, 0], bend: [1, -1], rotor: Math.max(zone * 0.13, loop + zone * 0.05 * heavy), // the pin has to stay on it
     park: [0, 0], thick: zone * 0.036 * heavy };
  /* Where to leave the pen? Somewhere beside the words from where no arm lies across them, and best with a rotor still in the picture. */
  const pose: PlotPose = { elbow: [0, 0, 0, 0], axle: [0, 0, 0, 0] };
  const over = (ax: number, ay: number, bx: number, by: number) => {
    let n = 0;
    for (let i = 0; i <= 20; i++) {
      const x = mix(ax, bx, i / 20), y = mix(ay, by, i / 20), room = rig.thick * 1.3;
      if (x > x0 - room && x < x1 + room && y > y0 - room && y < y1 + room) n++;
    }
    return n;
  };
  const near = (x: number, y: number) => (Math.hypot(x - clamp(x, x0, x1), y - clamp(y, y0, y1)) < rig.rotor * 1.6 ? 2 : 0);
  const back = (far: number) => { const [a, b] = [map(0, 0), map(0, zone * far)]; rig.slip = [a[0] - b[0], a[1] - b[1]]; };
  let best = Infinity, spot = [0.95, 1, 0.4];
  for (let k = 0; k <= 18; k++) for (const v of [1, 0.8, 1.15, 0.6]) for (const far of [0.4, 0.55, 0.7, 0.9]) {
    const u = 0.95 - k * 0.05;
    back(far);
    plotLengths(rig, map(wide * u, zone * v), [x0, y0, x1, y1], zone * 0.14);
    const { elbow: [ax, ay, bx, by], axle: [ox, oy, qx, qy] } = plotSolve(rig, rig.park[0], rig.park[1], pose, 1), [px, py] = rig.park;
    const seen = [[ax, ay], [bx, by]].filter(([x, y]) => x > rig.rotor * 0.6 && y > rig.rotor * 0.6 && x < W - rig.rotor * 0.6 && y < H - rig.rotor * 0.6).length;
    const cost = 10 * (over(ox, oy, ax, ay) + over(qx, qy, bx, by) + over(ax, ay, px, py) + over(bx, by, px, py) + near(ax, ay) + near(bx, by)) - 8 * seen + k * 0.2 + Math.abs(v - 1) + (far - 0.4) * 8;
    if (cost < best - 1e-6) { best = cost; spot = [u, v, far]; }
  }
  back(spot[2]);
  plotLengths(rig, map(wide * spot[0], zone * spot[1]), [x0, y0, x1, y1], zone * 0.14);
  return rig;
}

/** Cranks and arms as long as they have to be for a pen that reaches everything from its rest to the farthest corner. */
function plotLengths(rig: PlotRig, park: [number, number], [x0, y0, x1, y1]: PlotRig['area'], play: number) {
  rig.park = park;
  rig.axle.forEach(([ax, ay], i) => {
    const rest = Math.hypot(ax + rig.slip[0] - park[0], ay + rig.slip[1] - park[1]);
    const near = Math.min(Math.hypot(ax - clamp(ax, x0, x1), ay - clamp(ay, y0, y1)), Math.hypot(ax - park[0], ay - park[1]), rest);
    const far = Math.max(...[[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => Math.hypot(ax - x, ay - y)), Math.hypot(ax - park[0], ay - park[1]), rest);
    rig.crank[i] = (far - near) / 2 + play;
    rig.arm[i] = (far + near) / 2;
  });
}

/** Solve the linkage for a loop centre: where are the two elbows? `away` 0 to 1: how far the machine has backed out. */
function plotSolve(rig: PlotRig, x: number, y: number, out: PlotPose, away = 0): PlotPose {
  for (let i = 0; i < 2; i++) {
    const ax = rig.axle[i][0] + rig.slip[0] * away, ay = rig.axle[i][1] + rig.slip[1] * away, dx = x - ax, dy = y - ay, d = Math.hypot(dx, dy) || 1e-6;
    const c = clamp((rig.crank[i] ** 2 + d * d - rig.arm[i] ** 2) / (2 * rig.crank[i] * d), -1, 1);
    const a = Math.atan2(dy, dx) + rig.bend[i] * Math.acos(c);
    out.axle[i * 2] = ax; out.axle[i * 2 + 1] = ay;
    out.elbow[i * 2] = ax + Math.cos(a) * rig.crank[i];
    out.elbow[i * 2 + 1] = ay + Math.sin(a) * rig.crank[i];
  }
  return out;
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

/* =========================================================================== pieces/plot/spine */

/**
 * The spine of a letter: the centres of all the largest circles that fit into it, with their radii.
 * Draw every one of those circles and the letter is there, corners and all, without its outline ever being followed.
 */
interface PlotRib {
  /** x, y, radius, one after another, evenly spaced. */
  path: number[];
  /** Joints at both ends. A ring has the same one twice. */
  a: number;
  b: number;
  length: number;
}
interface PlotNet {
  joints: number[]; // x, y
  ribs: PlotRib[];
}
/** One line of text, taken apart. Coordinates in raster pixels, y down. */
interface PlotRow {
  nets: PlotNet[];
  box: [number, number, number, number];
}

const PLOT_EM = 300; // the size letters are measured at

type Ring = { x: Float64Array; y: Float64Array; along: Float64Array; length: number; id: number };

/** Walk an outline in small steps, without skipping its corners. */
function plotRing(p: number[], step: number, id: number): Ring {
  const n = p.length / 2, X: number[] = [], Y: number[] = [], S: number[] = [];
  let length = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, dx = p[j * 2] - p[i * 2], dy = p[j * 2 + 1] - p[i * 2 + 1], side = Math.hypot(dx, dy);
    const cuts = Math.max(1, Math.round(side / step));
    for (let c = 0; c < cuts; c++) {
      const s = length + (side * c) / cuts;
      if (S.length && s - S[S.length - 1] < 0.7) continue;
      // A breath of noise keeps four points from ever lying on one circle.
      X.push(p[i * 2] + (dx * c) / cuts + (hash(S.length, id, 1) - 0.5) * 2e-3);
      Y.push(p[i * 2 + 1] + (dy * c) / cuts + (hash(S.length, id, 2) - 0.5) * 2e-3);
      S.push(s);
    }
    length += side;
  }
  return { x: Float64Array.from(X), y: Float64Array.from(Y), along: Float64Array.from(S), length, id };
}

/** Delaunay triangles by a sweep from left to right: a triangle is finished once the sweep has left its circle. */
function plotTriangles(px: Float64Array, py: Float64Array): number[] {
  const n = px.length;
  const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => px[a] - px[b]);
  let lx = Infinity, ly = Infinity, hx = -Infinity, hy = -Infinity;
  for (let i = 0; i < n; i++) { lx = Math.min(lx, px[i]); hx = Math.max(hx, px[i]); ly = Math.min(ly, py[i]); hy = Math.max(hy, py[i]); }
  const span = Math.max(hx - lx, hy - ly, 1) * 30, mx = (lx + hx) / 2, my = (ly + hy) / 2;
  const X = [...px, mx - span, mx, mx + span], Y = [...py, my - span, my + span, my - span * 0.9];
  type Tri = { a: number; b: number; c: number; x: number; y: number; r: number };
  const round = (a: number, b: number, c: number): Tri => {
    const bx = X[b] - X[a], by = Y[b] - Y[a], cx = X[c] - X[a], cy = Y[c] - Y[a];
    const d = 2 * (bx * cy - by * cx) || 1e-12, bb = bx * bx + by * by, cc = cx * cx + cy * cy;
    const ux = (cy * bb - by * cc) / d, uy = (bx * cc - cx * bb) / d;
    return { a, b, c, x: X[a] + ux, y: Y[a] + uy, r: ux * ux + uy * uy };
  };
  let open: Tri[] = [round(n, n + 1, n + 2)];
  const out: number[] = [];
  const edges = new Map<number, [number, number]>();
  const M = n + 3;
  const flip = (a: number, b: number) => {
    const k = a < b ? a * M + b : b * M + a;
    if (edges.has(k)) edges.delete(k); else edges.set(k, [a, b]);
  };
  for (const i of order) {
    edges.clear();
    const keep: Tri[] = [];
    for (const t of open) {
      const dx = X[i] - t.x, dy = Y[i] - t.y;
      if (dx > 0 && dx * dx > t.r) { if (t.a < n && t.b < n && t.c < n) out.push(t.a, t.b, t.c); continue; }
      if (dx * dx + dy * dy < t.r) { flip(t.a, t.b); flip(t.b, t.c); flip(t.c, t.a); } else keep.push(t);
    }
    for (const [a, b] of edges.values()) keep.push(round(a, b, i));
    open = keep;
  }
  for (const t of open) if (t.a < n && t.b < n && t.c < n) out.push(t.a, t.b, t.c);
  return out;
}

/** Is a point in the ink? Counts crossings over all outlines of the letter. */
const plotInside = (rings: Ring[], x: number, y: number) => {
  let odd = false;
  for (const { x: X, y: Y } of rings) for (let i = 0, j = X.length - 1; i < X.length; j = i++) {
    if (Y[i] > y !== Y[j] > y && x < ((X[j] - X[i]) * (y - Y[i])) / (Y[j] - Y[i]) + X[i]) odd = !odd;
  }
  return odd;
};

/** Distance from a point to the nearest outline. */
const plotRoom = (rings: Ring[], x: number, y: number) => {
  let best = Infinity;
  for (const { x: X, y: Y } of rings) for (let i = 0, j = X.length - 1; i < X.length; j = i++) {
    const ex = X[i] - X[j], ey = Y[i] - Y[j], qx = x - X[j], qy = y - Y[j];
    const f = Math.max(0, Math.min(1, (qx * ex + qy * ey) / (ex * ex + ey * ey || 1)));
    const dx = qx - ex * f, dy = qy - ey * f;
    best = Math.min(best, dx * dx + dy * dy);
  }
  return Math.sqrt(best);
};

/** The spine of one connected piece of ink: its outer outline and its counters. */
function plotSpine(rings: Ring[]): PlotNet[] {
  const from: number[] = [], total = rings.reduce((n, r) => n + r.x.length, 0);
  const px = new Float64Array(total), py = new Float64Array(total), owner = new Int32Array(total), along = new Float64Array(total);
  let k = 0;
  rings.forEach((r, i) => { from.push(k); px.set(r.x, k); py.set(r.y, k); along.set(r.along, k); owner.fill(i, k, k + r.x.length); k += r.x.length; });
  /** Do these two outline points hold a circle between them that means something, or are they just neighbours on a curve? */
  const across = (p: number, q: number) => {
    if (owner[p] !== owner[q]) return true;
    const L = rings[owner[p]].length, d = Math.abs(along[p] - along[q]), arc = Math.min(d, L - d);
    return arc > 5 && arc > 1.13 * Math.hypot(px[p] - px[q], py[p] - py[q]);
  };
  const tris = plotTriangles(px, py), n = tris.length / 3;
  const cx = new Float64Array(n), cy = new Float64Array(n), cr = new Float64Array(n), good = new Uint8Array(n);
  let widest = -1;
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [tris[i * 3], tris[i * 3 + 1], tris[i * 3 + 2]];
    if (!plotInside(rings, (px[a] + px[b] + px[c]) / 3, (py[a] + py[b] + py[c]) / 3)) continue;
    const bx = px[b] - px[a], by = py[b] - py[a], ex = px[c] - px[a], ey = py[c] - py[a];
    const d = 2 * (bx * ey - by * ex) || 1e-12, bb = bx * bx + by * by, cc = ex * ex + ey * ey;
    const ux = (ey * bb - by * cc) / d, uy = (bx * cc - ex * bb) / d;
    cx[i] = px[a] + ux; cy[i] = py[a] + uy; cr[i] = Math.hypot(ux, uy);
    good[i] = 1;
    if (widest < 0 || cr[i] > cr[widest]) widest = i;
  }
  if (widest < 0) return [];
  // Circles of neighbouring triangles follow one another along the spine.
  const links: number[][] = Array.from({ length: n }, () => []);
  const seen = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    if (!good[i]) continue;
    for (let e = 0; e < 3; e++) {
      const p = tris[i * 3 + e], q = tris[i * 3 + ((e + 1) % 3)], key = Math.min(p, q) * total + Math.max(p, q);
      const j = seen.get(key);
      if (j === undefined) seen.set(key, i);
      else if (across(p, q)) { links[i].push(j); links[j].push(i); }
    }
  }
  const cut = (i: number, j: number) => { links[i].splice(links[i].indexOf(j), 1); links[j].splice(links[j].indexOf(i), 1); };
  // Twigs whose circles are already covered by the branch they grow from say nothing about the shape.
  for (let round = 0; round < 6; round++) {
    let gone = 0;
    for (let i = 0; i < n; i++) {
      if (links[i].length !== 1) continue;
      let at = i, prev = -1, len = 0;
      const walk = [i];
      while (links[at].length <= 2) {
        const next = links[at].find((j) => j !== prev);
        if (next === undefined) break;
        len += Math.hypot(cx[next] - cx[at], cy[next] - cy[at]);
        prev = at; at = next;
        walk.push(at);
        if (walk.length > n) break;
      }
      if (links[at].length < 3 || len + cr[i] - cr[at] > 0.09 * cr[at] + 0.6) continue;
      for (let w = 0; w + 1 < walk.length; w++) cut(walk[w], walk[w + 1]);
      gone++;
    }
    if (!gone) break;
  }

  /* Chains between joints become ribs. */
  const nets: PlotNet[] = [];
  const done = new Uint8Array(n);
  const rib = (walk: number[], a: number, b: number): PlotRib | null => {
    const path = plotEven(walk.map((i) => [cx[i], cy[i]]), a === b);
    if (!path) return null;
    const out: number[] = [];
    let length = 0;
    for (let i = 0; i < path.length; i++) {
      const [x, y] = path[i];
      if (i) length += Math.hypot(x - path[i - 1][0], y - path[i - 1][1]);
      out.push(x, y, plotRoom(rings, x, y));
    }
    return { path: out, a, b, length };
  };
  for (let s = 0; s < n; s++) {
    if (!good[s] || done[s] || !links[s].length) continue;
    const all = [s];
    done[s] = 1;
    for (let q = 0; q < all.length; q++) for (const j of links[all[q]]) if (!done[j]) { done[j] = 1; all.push(j); }
    const net: PlotNet = { joints: [], ribs: [] };
    let heads = all.filter((i) => links[i].length !== 2);
    if (!heads.length) heads = [all[0]];
    const name = new Map(heads.map((i, k) => [i, k]));
    heads.forEach((i) => net.joints.push(cx[i], cy[i]));
    const used = new Set<number>();
    for (const h of heads) for (const first of links[h]) {
      if (used.has(h * n + first)) continue;
      const walk = [h, first];
      used.add(h * n + first);
      while (!name.has(walk[walk.length - 1])) {
        const at = walk[walk.length - 1], prev = walk[walk.length - 2];
        walk.push(links[at][0] === prev ? links[at][1] : links[at][0]);
      }
      used.add(walk[walk.length - 1] * n + walk[walk.length - 2]);
      const r = rib(walk, name.get(h)!, name.get(walk[walk.length - 1])!);
      if (r) net.ribs.push(r);
    }
    if (net.ribs.reduce((sum, r) => sum + r.length, 0) > 4) nets.push(net);
  }
  if (!nets.length) {
    // A round dot has one centre and nothing to walk along. Loops of half its size, once round, fill it like a rosette.
    const x = cx[widest], y = cy[widest], half = plotRoom(rings, x, y) / 2, path: number[] = [];
    for (let i = 0; i <= 48; i++) path.push(x - Math.cos((i / 24) * Math.PI) * half, y - Math.sin((i / 24) * Math.PI) * half, half);
    nets.push({ joints: [x - half, y], ribs: [{ path, a: 0, b: 0, length: 2 * Math.PI * half }] });
  }
  return nets;
}

/** Even steps along a chain of circle centres, with the jitter of the measuring taken out. */
function plotEven(p: number[][], ring: boolean): number[][] | null {
  const sum = [0];
  for (let i = 1; i < p.length; i++) sum.push(sum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const length = sum[sum.length - 1];
  if (length < 0.4) return ring ? null : [p[0], p[p.length - 1]];
  const n = Math.max(2, Math.ceil(length / 2) + 1);
  let out: number[][] = [];
  for (let k = 0, i = 0; k < n; k++) {
    const s = (length * k) / (n - 1);
    while (i < p.length - 2 && sum[i + 1] < s) i++;
    const f = (s - sum[i]) / (sum[i + 1] - sum[i] || 1);
    out.push([p[i][0] + (p[i + 1][0] - p[i][0]) * f, p[i][1] + (p[i + 1][1] - p[i][1]) * f]);
  }
  for (let round = 0; round < 6; round++) {
    out = out.map((q, i) => {
      if (!ring && (!i || i === n - 1)) return q;
      const a = i ? out[i - 1] : out[n - 2], b = i < n - 1 ? out[i + 1] : out[1];
      return [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4];
    });
    if (ring) out[n - 1] = out[0];
  }
  return out;
}

const plotShelf = new Map<string, PlotRow | null>();

/** Read one line of text in a font. Nothing in it: null. */
function plotRead(text: string, font: string, fresh = false): PlotRow | null {
  const key = `${font}|${text}`;
  if (fresh) plotShelf.delete(key);
  const known = plotShelf.get(key);
  if (known !== undefined) return known;
  if (plotShelf.size > 60) plotShelf.clear();
  const row = plotMeasure(text, font);
  plotShelf.set(key, row);
  return row;
}

function plotMeasure(text: string, font: string): PlotRow | null {
  const block = layoutText(text, { font, size: PLOT_EM, tracking: 0.012 });
  if (!block.glyphs.length) return null;
  const pad = PLOT_EM * 0.35, c = document.createElement('canvas');
  // Long lines are read a little smaller, so that the bitmap stays a reasonable size.
  const k = Math.min(1, 6000 / (block.width + pad * 2));
  const w = (c.width = Math.ceil((block.width + pad * 2) * k)), h = (c.height = Math.ceil((block.ascent + block.descent + pad * 2) * k));
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.scale(k, k);
  ctx.font = fontAt(font, PLOT_EM);
  for (const g of block.glyphs) ctx.fillText(g.ch, g.x + pad, block.ascent + pad);
  const rgba = ctx.getImageData(0, 0, w, h).data, data = new Uint8ClampedArray(w * h);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
  const lines = trace({ data, width: w, height: h }, 0.2).filter((o) => o.area > 12);
  const rings = lines.map((o, i) => ({ hole: o.hole, area: o.area, ring: plotRing(o.points, 2.6, i) }));
  const outer = rings.filter((r) => !r.hole).sort((a, b) => a.area - b.area);
  if (!outer.length) return null;
  const parts = outer.map((o) => [o.ring]);
  for (const r of rings) if (r.hole) {
    const i = outer.findIndex((o) => o.area > r.area && plotInside([o.ring], r.ring.x[0], r.ring.y[0]));
    if (i >= 0) parts[i].push(r.ring);
  }
  const box: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { ring } of outer) for (let i = 0; i < ring.x.length; i++) {
    box[0] = Math.min(box[0], ring.x[i]); box[1] = Math.min(box[1], ring.y[i]);
    box[2] = Math.max(box[2], ring.x[i]); box[3] = Math.max(box[3], ring.y[i]);
  }
  // Left to right, by where the ink begins.
  const nets = parts.map((p) => ({ x: Math.min(...p[0].x), nets: plotSpine(p) })).sort((a, b) => a.x - b.x).flatMap((p) => p.nets);
  return { nets, box };
}

/* =========================================================================== pieces/plot/route */

/** The whole drawing as one line. `k` counts turns of the pen: everything in the machine is geared to it. */
interface PlotLine {
  count: number;
  /** Where the pen is. */
  x: Float32Array;
  y: Float32Array;
  /** Where the middle of its loop is. */
  cx: Float32Array;
  cy: Float32Array;
  k: Float32Array;
  /** Angle of the loop in turns. Runs on between letters too, only slower than k. */
  a: Float32Array;
  turns: number;
  /** Ink box of the words. */
  box: [number, number, number, number];
}

/** Break a text that has no line breaks of its own so that it fills the box best. */
function plotBreak(text: string, font: string, wide: number, high: number): string[] {
  const own = text.split('\n').map((s) => s.trim()).filter(Boolean);
  if (own.length !== 1) return own;
  const parts: string[] = [];
  for (const word of own[0].split(/\s+/)) {
    let run = '';
    for (const g of graphemes(word)) {
      if (!isCjk(g)) { run += g; continue; }
      if (run) parts.push(run);
      run = '';
      parts.push(/[、。，．：；？！）」』]/.test(g) && parts.length ? parts.pop()! + g : g);
    }
    if (run) parts.push(run);
    parts.push(' ');
  }
  parts.pop();
  const ctx = measurer(font, 100), size = (s: string) => ctx.measureText(s).width;
  const all = size(own[0]);
  let best = own, score = 0;
  for (let n = 1; n <= Math.min(7, parts.length); n++) {
    const rows: string[] = [''];
    let used = 0;
    for (const p of parts) {
      const w = size(p);
      if (rows[rows.length - 1].trim() && rows.length < n && used + w / 2 > (all * rows.length) / n) rows.push('');
      rows[rows.length - 1] += p;
      used += w;
    }
    const tidy = rows.map((r) => r.trim()).filter(Boolean);
    const s = Math.min(wide / Math.max(...tidy.map(size)), high / (tidy.length * 84));
    if (s > score * 1.04) { score = s; best = tidy; }
  }
  return best;
}

interface PlotBlock { nets: PlotNet[]; box: [number, number, number, number] }

/** Put the lines into the box, each as wide as it may get, and in the order a pen would take: there and back again. */
function plotBlock(rows: PlotRow[], area: [number, number, number, number], lean: number): PlotBlock | null {
  if (!rows.length) return null;
  const W = area[2] - area[0], H = area[3] - area[1];
  const broad = rows.map((r) => r.box[2] - r.box[0]), tall = rows.map((r) => r.box[3] - r.box[1]);
  const least = W / Math.max(...broad);
  // Short lines grow to the full width, unless that would make them giants.
  const scale = broad.map((b) => Math.min(W / b, least * 1.7));
  const gap = 0.085;
  const sum = () => rows.reduce((s, _, i) => s + tall[i] * scale[i] + (i ? gap * Math.min(tall[i] * scale[i], tall[i - 1] * scale[i - 1]) : 0), 0);
  const fit = Math.min(1, H / sum());
  for (let i = 0; i < scale.length; i++) scale[i] *= fit;
  const wide = Math.max(...broad.map((b, i) => b * scale[i])), high = sum();
  const left = area[0] + (W - wide) * lean;
  let y = area[1] + (H - high) / 2;
  const top = y;
  const nets: PlotNet[] = [];
  rows.forEach((row, i) => {
    const s = scale[i];
    if (i) y += gap * Math.min(tall[i] * s, tall[i - 1] * scale[i - 1]);
    const X = (v: number) => left + (v - row.box[0]) * s, Y = (v: number) => y + (v - row.box[1]) * s;
    const mine = row.nets.map((n): PlotNet => ({
      joints: n.joints.map((v, k) => (k % 2 ? Y(v) : X(v))),
      ribs: n.ribs.map((r) => ({ a: r.a, b: r.b, length: r.length * s, path: r.path.map((v, k) => (k % 3 === 0 ? X(v) : k % 3 === 1 ? Y(v) : v * s)) })),
    }));
    nets.push(...(i % 2 ? mine.reverse() : mine));
    y += tall[i] * s;
  });
  return { nets, box: [left, top, left + wide, top + high] };
}

/** The point of a net nearest to (x, y), as a joint. A rib is split where there is none. */
function plotJoint(net: PlotNet, x: number, y: number, late = false): number {
  let best = Infinity, rib = 0, at = 0;
  net.ribs.forEach((r, i) => {
    for (let k = 0; k < r.path.length; k += 3) {
      const d = Math.hypot(r.path[k] - x, r.path[k + 1] - y);
      if (d < best || (late && d === best)) { best = d; rib = i; at = k; }
    }
  });
  const r = net.ribs[rib];
  if (at === 0) return r.a;
  if (at === r.path.length - 3) return r.b;
  const id = net.joints.length / 2;
  net.joints.push(r.path[at], r.path[at + 1]);
  const long = (p: number[]) => { let s = 0; for (let k = 3; k < p.length; k += 3) s += Math.hypot(p[k] - p[k - 3], p[k + 1] - p[k - 2]); return s; };
  const one = r.path.slice(0, at + 3), two = r.path.slice(at);
  net.ribs.splice(rib, 1, { path: one, a: r.a, b: id, length: long(one) }, { path: two, a: id, b: r.b, length: long(two) });
  return id;
}

interface Leg { rib: PlotRib; back: boolean; /** Goes over this rib once instead of twice, so its loops lie twice as close. */ once: boolean }

/**
 * One stroke of the pen through a whole letter, from joint a to joint b. Every rib is walked twice, except those on
 * the straight way from a to b: that is all it takes for a line without a break (Euler, 1736).
 */
function plotTour(net: PlotNet, a: number, b: number): Leg[] {
  const { ribs } = net, J = net.joints.length / 2;
  const at: number[][] = Array.from({ length: J }, () => []);
  ribs.forEach((r, i) => { at[r.a].push(i); if (r.b !== r.a) at[r.b].push(i); });
  // The shortest way from a to b.
  const far = new Float64Array(J).fill(Infinity), via = new Int32Array(J).fill(-1), shut = new Uint8Array(J);
  far[a] = 0;
  for (;;) {
    let j = -1;
    for (let i = 0; i < J; i++) if (!shut[i] && far[i] < Infinity && (j < 0 || far[i] < far[j])) j = i;
    if (j < 0) break;
    shut[j] = 1;
    for (const e of at[j]) {
      const o = ribs[e].a === j ? ribs[e].b : ribs[e].a;
      if (far[j] + ribs[e].length < far[o]) { far[o] = far[j] + ribs[e].length; via[o] = e; }
    }
  }
  const times = ribs.map(() => 2), once = ribs.map(() => false);
  for (let j = b; j !== a && via[j] >= 0;) { const e = via[j]; times[e] = 1; once[e] = true; j = ribs[e].a === j ? ribs[e].b : ribs[e].a; }
  /* Hierholzer. */
  const stack: { j: number; leg: Leg | null }[] = [{ j: a, leg: null }], out: Leg[] = [];
  while (stack.length) {
    const { j } = stack[stack.length - 1];
    const e = at[j].find((i) => times[i] > 0 && !once[i]) ?? at[j].find((i) => times[i] > 0);
    if (e === undefined) { const s = stack.pop()!; if (s.leg) out.push(s.leg); continue; }
    // A ring is walked the same way round twice.
    const back = ribs[e].a !== j;
    times[e]--;
    stack.push({ j: back ? ribs[e].a : ribs[e].b, leg: { rib: ribs[e], back, once: once[e] } });
  }
  return out.reverse();
}

const PLOT_MOST = 38000; // points
const PLOT_CLOSE = 60; // turns that may be on screen in the close shot
const PLOT_HOP = 0.014; // the way between two letters counts as this share of all turns, or the pen would vanish there

/** From letters to one line. `pitch` and `ink` in px. */
function plotRoute(block: PlotBlock, pitch: number, ink: number): PlotLine {
  const nets = block.nets.map((n) => ({ joints: n.joints.slice(), ribs: n.ribs.slice() }));
  // Where to enter and leave each letter: as near to its neighbours as possible.
  const ends: [number, number][] = [];
  let [x, y] = [block.box[0], block.box[1]];
  nets.forEach((net, i) => {
    const a = plotJoint(net, x, y);
    const next = nets[i + 1];
    let b = a;
    if (next) {
      let best = Infinity, bx = 0, by = 0;
      for (const r of net.ribs) for (let k = 0; k < r.path.length; k += 3) for (const q of next.ribs) for (let m = 0; m < q.path.length; m += 6) {
        const d = (r.path[k] - q.path[m]) ** 2 + (r.path[k + 1] - q.path[m + 1]) ** 2;
        if (d <= best) { best = d; bx = r.path[k]; by = r.path[k + 1]; }
      }
      b = plotJoint(net, bx, by, true);
      x = bx; y = by;
    } else {
      // The last letter ends at its far corner, away from where it began.
      let best = -1;
      for (const r of net.ribs) for (let k = 0; k < r.path.length; k += 3) {
        const d = Math.hypot(r.path[k] - net.joints[a * 2], r.path[k + 1] - net.joints[a * 2 + 1]);
        if (d >= best) { best = d; x = r.path[k]; y = r.path[k + 1]; }
      }
      b = plotJoint(net, x, y, true);
    }
    ends.push([a, b]);
  });
  const tours = nets.map((net, i) => plotTour(net, ends[i][0], ends[i][1]));

  // How many points does a turn need, and how many can we afford?
  const inset = ink / 2;
  const cost = (fine: number) => {
    let points = 0;
    for (const tour of tours) for (const leg of tour) for (let k = 3; k < leg.rib.path.length; k += 3) {
      const p = leg.rib.path, d = Math.hypot(p[k] - p[k - 3], p[k + 1] - p[k - 2]);
      points += (d / (pitch * (leg.once ? 1 : 2))) * sides(p[k + 2], fine);
    }
    return points;
  };
  /** Points per turn, so that a loop never shows its corners. */
  const sides = (r: number, fine: number) => Math.min(110, Math.max(9, Math.PI / Math.sqrt((2 * fine) / Math.max(r, 0.5))));
  let fine = 0.035;
  while (cost(fine) > PLOT_MOST && fine < 0.3) fine *= 1.25;
  const over = cost(fine) / PLOT_MOST;
  if (over > 1) pitch *= over;

  let loops = 0;
  for (const tour of tours) for (const leg of tour) loops += leg.rib.length / (pitch * (leg.once ? 1 : 2));
  const hop = Math.max(3, loops * PLOT_HOP);
  const X: number[] = [], Y: number[] = [], CX: number[] = [], CY: number[] = [], K: number[] = [], A: number[] = [];
  let turn = 0.62, count = 0;
  const put = (cx: number, cy: number, r: number) => {
    X.push(cx + Math.cos(turn * 2 * Math.PI) * r); Y.push(cy + Math.sin(turn * 2 * Math.PI) * r);
    CX.push(cx); CY.push(cy); K.push(count); A.push(turn);
  };
  tours.forEach((tour, i) => {
    let last: number[] | null = null;
    for (const leg of tour) {
      const p = leg.rib.path, n = p.length / 3, step = pitch * (leg.once ? 1 : 2);
      const id = (k: number) => (leg.back ? n - 1 - k : k) * 3;
      if (!last && !X.length) put(p[id(0)], p[id(0) + 1], Math.max(0, p[id(0) + 2] - inset));
      let f = 0;
      for (let k = 0; k < n - 1;) {
        const a = id(k), b = id(k + 1);
        const d = Math.max(1e-6, Math.hypot(p[b] - p[a], p[b + 1] - p[a + 1]));
        // The first turns are seen close up.
        const dt = 1 / sides(mix(p[a + 2], p[b + 2], f), count < PLOT_CLOSE ? fine / 2 : fine);
        f += (dt * step) / d;
        let kk = k, ff = f;
        if (ff >= 1) { // on to the next piece, keeping what is left over
          let rest = (ff - 1) * d;
          kk++;
          while (kk < n - 1) {
            const e = id(kk), g = id(kk + 1), l = Math.max(1e-6, Math.hypot(p[g] - p[e], p[g + 1] - p[e + 1]));
            if (rest < l) { ff = rest / l; break; }
            rest -= l; kk++;
          }
          if (kk >= n - 1) break;
        }
        k = kk; f = ff;
        const e = id(k), g = id(k + 1);
        turn += dt; count += dt;
        put(mix(p[e], p[g], f), mix(p[e + 1], p[g + 1], f), Math.max(0, mix(p[e + 2], p[g + 2], f) - inset));
      }
      last = [p[id(n - 1)], p[id(n - 1) + 1], p[id(n - 1) + 2]];
    }
    const next = tours[i + 1]?.[0];
    if (!last || !next) return;
    const q = next.rib.path, s = next.back ? q.length - 3 : 0;
    // Off the loop on a tangent, over in one sweep, and onto the next loop on a tangent.
    const r1 = Math.max(0, q[s + 2] - inset), from = X.length - 1, a0 = turn, a1 = Math.round(turn + 0.5) + 0.62, k0 = count;
    const c0 = Math.cos(a0 * 2 * Math.PI), s0 = Math.sin(a0 * 2 * Math.PI), c1 = Math.cos(a1 * 2 * Math.PI), s1 = Math.sin(a1 * 2 * Math.PI);
    const x0 = X[from], y0 = Y[from], x1 = q[s] + c1 * r1, y1 = q[s + 1] + s1 * r1, pull = Math.hypot(x1 - x0, y1 - y0) * 0.8;
    for (let j = 1; j <= 28; j++) {
      const f = j / 28, h = f * f * (3 - 2 * f), g0 = f * (1 - f) * (1 - f) * pull, g1 = f * f * (f - 1) * pull;
      turn = mix(a0, a1, f); count = k0 + hop * f;
      put(mix(last[0], q[s], h), mix(last[1], q[s + 1], h), 0);
      X[X.length - 1] = mix(x0, x1, h) - s0 * g0 - s1 * g1;
      Y[Y.length - 1] = mix(y0, y1, h) + c0 * g0 + c1 * g1;
    }
  });
  const f32 = (v: number[]) => Float32Array.from(v);
  return { count: X.length, x: f32(X), y: f32(Y), cx: f32(CX), cy: f32(CY), k: f32(K), a: f32(A), turns: count, box: block.box };
}

/** No words, no line: the pen waits at one place. */
function plotNothing([x, y]: [number, number]): PlotLine {
  const two = (v: number) => Float32Array.of(v, v);
  return { count: 2, x: two(x), y: two(y), cx: two(x), cy: two(y), k: two(0), a: two(0), turns: 0, box: [x, y, x, y] };
}

/** Read the rows of a text. */
const plotRows = (lines: string[], font: string, fresh: boolean): PlotRow[] =>
  lines.map((l) => plotRead(l, font, fresh)).filter((r): r is PlotRow => !!r);

/* ============================================================================ pieces/plot/hand */

/** A hand on the machine. Until it is touched for the first time, the score turns the discs. */
interface PlotHand {
  touched: boolean;
  /** Turns drawn, and their speed. */
  k: number;
  v: number;
  /** What is held: a disc, or in the close shot the pen itself (2). */
  held: number;
  /** Where the finger was, on the sheet. */
  x: number;
  y: number;
  /** Which way round its loop the pen is seen, see plotFollow. */
  gait: PlotGait;
  /** How far the arms are out of the way, and how high the pen is. */
  aside: number;
  lift: number;
  shot: number;
  /** Seconds since the machine has all but come to rest on its own. */
  free: number;
}
/**
 * At full speed the pen goes round a thousand times a second and its arms would be fog. So the pen is seen the way a
 * short shutter sees it: it never seems to turn faster than this, in turns per second. The line keeps its real speed;
 * the pen is only ever shown on its last turn, at the angle that is due.
 */
const PLOT_CAP = 7;
interface PlotGait {
  /** Angle at which the pen is seen, and the true one, in turns. */
  angle: number;
  real: number;
  /** Slow enough: both are the same. */
  locked: boolean;
}
/** One step of the angle that is seen after the one that is true. */
function plotFollow(g: PlotGait, now: number, dt: number) {
  const most = PLOT_CAP * dt, step = now - g.real;
  g.real = now;
  if (g.locked && Math.abs(step) <= most) { g.angle = now; return; }
  g.locked = false;
  g.angle += clamp(step, -most, most);
  if (Math.abs(step) >= most) return;
  // It has slowed down: finish the turn, and from there on both are one again.
  const lack = now - g.angle - Math.floor(now - g.angle);
  g.angle += Math.min(lack, Math.min(PLOT_CAP, 1 + lack * 24) * dt);
  if (lack < 0.004) { g.angle = now; g.locked = true; }
}
interface PlotHandSpec {
  ready: () => boolean;
  turns: () => number;
  script: (track: string, t: number) => number;
  camera: (shot: number, k: number, out: number[]) => void;
  onLine: (k: number, out: number[]) => void;
  gait: (t: number) => PlotGait;
  rig: () => PlotRig;
  revs: readonly number[];
  size: () => [number, number];
}

const PLOT_DT = 1 / 240;

function plotHands(m: PlotHandSpec): SimSpec<PlotHand> {
  const cam = [0, 0, 1], spot = [0, 0, 0, 0, 0];
  return {
    dt: PLOT_DT,
    init: () => ({ touched: false, k: 0, v: 0, held: -1, x: 0, y: 0, gait: { angle: 0, real: 0, locked: true }, aside: 0, lift: 0, shot: 0, free: 0 }),
    clone: (s) => ({ ...s, gait: { ...s.gait } }),
    advance(s, t, input) {
      if (!m.ready()) return;
      const q = input.at(t), turns = m.turns(), rig = m.rig();
      if (!s.touched) {
        if (!q.down) return;
        s.touched = true;
        s.k = m.script('draw', t);
        s.gait = m.gait(t);
        s.aside = clamp(m.script('arms', t)); s.lift = m.script('lift', t); s.shot = m.script('shot', t);
      }
      const [W, H] = m.size();
      if (q.down) {
        m.camera(s.shot, s.k, cam);
        const x = (q.x * W - W / 2) / cam[2] + cam[0], y = (q.y * H - H / 2) / cam[2] + cam[1];
        const fresh = s.held < 0;
        if (fresh) {
          const far = rig.axle.map(([ax, ay], i) => Math.hypot(x - ax - rig.slip[0] * s.aside, y - ay - rig.slip[1] * s.aside) / rig.disc[i]);
          s.held = s.shot < 0.5 ? 2 : far[0] < far[1] ? 0 : 1;
          s.v = 0;
        }
        let cx = 0, cy = 0;
        if (s.held === 2) { m.onLine(s.k, spot); cx = spot[0]; cy = spot[1]; } else { cx = rig.axle[s.held][0] + rig.slip[0] * s.aside; cy = rig.axle[s.held][1] + rig.slip[1] * s.aside; }
        // Both angles from where the disc is now: it may be on its way back into the frame.
        let turn = fresh ? 0 : Math.atan2(y - cy, x - cx) - Math.atan2(s.y - cy, s.x - cx);
        turn = turn - Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
        s.x = x; s.y = y;
        // Whatever is held stays under the finger. Everything else is geared to it.
        const per = s.held === 2 ? 1 : turns / m.revs[s.held];
        const k = clamp(s.k + (turn / (2 * Math.PI)) * per, 0, turns);
        // Touches come at 60 to 120 a second, steps at 240: speed is smoothed over a few of them.
        s.v += ((k - s.k) / PLOT_DT - s.v) * 0.045;
        s.k = k;
        s.free = 0;
      } else {
        s.held = -1;
        // First it coasts, either way. When it has nearly come to rest the motor takes over and finishes the drawing.
        s.v = clamp(s.v * Math.exp(-PLOT_DT * 1.7), -turns / 1.2, turns / 1.2);
        if (s.free > 0 || Math.abs(s.v) < 3 + turns * 0.01) s.free += PLOT_DT;
        const motor = s.free > 0.25 && s.k < turns ? Math.min(turns / 1.3, 6 + (turns / 1.3) * Math.max(0, s.free - 0.4) ** 2 * 1.2) : 0;
        if (motor > s.v) s.v += (motor - s.v) * PLOT_DT * 9;
        s.k += s.v * PLOT_DT;
        if (s.k <= 0) { s.k = 0; s.v = Math.max(0, s.v); }
        if (s.k >= turns) { s.k = turns; s.v = 0; }
        // The close shot lasts until the machine is off on its own.
        if (s.shot < 0.5 && s.free > 1) s.shot = 1;
      }
      m.onLine(s.k, spot);
      plotFollow(s.gait, spot[4], PLOT_DT);
      const done = s.k >= turns && !q.down;
      s.lift += ((done ? 1 : 0) - s.lift) * PLOT_DT * 22;
      s.aside += ((done && s.free > 0.3 && s.lift > 0.9 ? 1 : 0) - s.aside) * PLOT_DT * (done ? 9 : 26);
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

/* ============================================================================ pieces/plot/blot */

/**
 * The dry line, worked out once on the processor. The whole drawing is some two thousand loops lying on each other:
 * slow for a graphics card to blend again after every jump in time, but only a few million pixels to walk through.
 * Copies of the unfinished sheet are kept on the way, so any moment is a copy and a short stretch of line.
 */
interface PlotBlot {
  /** What the ink has let through so far, 65535 = bare paper. Top row first. */
  bare: Uint16Array;
  width: number;
  height: number;
  /** Points of the line that are on it. */
  laid: number;
  kept: { laid: number; bare: Uint16Array }[];
}
const PLOT_KEEP = 8;
const PLOT_HUGE = 5e6; // pixels: beyond this the copies would weigh more than they save

const plotBlank = (width: number, height: number): PlotBlot => ({ bare: new Uint16Array(width * height).fill(65535), width, height, laid: 0, kept: [] });

interface PlotStretch {
  /** x, y, turns, width: four numbers a point, one extra point in front and two behind. */
  points: Float32Array;
  count: number;
  /** Width of the line in px of the sheet, px of the picture per px of the sheet, share of light one pass takes. */
  ink: number;
  scale: number;
  take: number;
}

/** Bring the sheet to exactly `goal` points. Returns the rows that have changed. */
function plotInk(b: PlotBlot, line: PlotStretch, goal: number): [number, number] {
  const rows: [number, number] = [b.height, 0];
  let from = -1;
  b.kept.forEach((k, i) => { if (k.laid <= goal) from = i; });
  const base = from < 0 ? 0 : b.kept[from].laid;
  if (goal < b.laid || base > b.laid) {
    if (from < 0) b.bare.fill(65535); else b.bare.set(b.kept[from].bare);
    b.laid = base;
    rows[0] = 0; rows[1] = b.height;
  }
  const copies = b.width * b.height > PLOT_HUGE ? 0 : PLOT_KEEP;
  while (b.laid < goal) {
    const cut = b.kept.length < copies ? Math.round((line.count * (b.kept.length + 1)) / (copies + 1)) : Infinity;
    const next = Math.min(goal, cut);
    if (next > b.laid) plotSpread(b, line, b.laid, next, rows);
    b.laid = next;
    if (next === cut) b.kept.push({ laid: cut, bare: b.bare.slice() });
  }
  return rows;
}

/** Each stretch between two points as two straight pieces. A pixel belongs to exactly one of them, so a turn never darkens itself. */
function plotSpread(b: PlotBlot, { points: P, ink, scale, take }: PlotStretch, from: number, to: number, rows: [number, number]) {
  const { bare, width: W, height: H } = b;
  for (let i = from; i < to; i++) {
    const o = i * 4;
    const x0 = P[o + 4] * scale, y0 = P[o + 5] * scale, x1 = P[o + 8] * scale, y1 = P[o + 9] * scale;
    const ex = x1 - x0, ey = y1 - y0;
    if (ex * ex + ey * ey < 1e-9) continue;
    const mx = (x1 - P[o] * scale) / 2, my = (y1 - P[o + 1] * scale) / 2, nx = (P[o + 12] * scale - x0) / 2, ny = (P[o + 13] * scale - y0) / 2;
    const cx = (x0 + x1) / 2 + (mx - nx) / 8, cy = (y0 + y1) / 2 + (my - ny) / 8;
    const tx = 1.5 * ex - (mx + nx) / 4, ty = 1.5 * ey - (my + ny) / 4;
    for (let half = 0; half < 2; half++) {
      const ax = half ? cx : x0, ay = half ? cy : y0, bx = half ? x1 : cx, by = half ? y1 : cy;
      const px = half ? tx : mx, py = half ? ty : my, qx = half ? nx : tx, qy = half ? ny : ty;
      const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1e-6, ux = dx / l, uy = dy / l;
      const wide = ink * scale * (P[o + 7] * (half ? 0.25 : 0.75) + P[o + 11] * (half ? 0.75 : 0.25));
      const reach = Math.max(wide, 1) / 2 + 0.5, dark = take * Math.min(wide, 1);
      const left = Math.max(0, Math.floor(Math.min(ax, bx) - reach)), right = Math.min(W - 1, Math.ceil(Math.max(ax, bx) + reach));
      const top = Math.max(0, Math.floor(Math.min(ay, by) - reach)), low = Math.min(H - 1, Math.ceil(Math.max(ay, by) + reach));
      if (top < rows[0]) rows[0] = top;
      if (low + 1 > rows[1]) rows[1] = low + 1;
      for (let y = top; y <= low; y++) {
        const vy = y + 0.5 - ay, wy = y + 0.5 - by;
        for (let x = left, at = y * W + left; x <= right; x++, at++) {
          const vx = x + 0.5 - ax, side = Math.abs(vx * uy - vy * ux);
          if (side >= reach || vx * px + vy * py < 0 || (x + 0.5 - bx) * qx + wy * qy >= 0) continue;
          bare[at] = bare[at] * (1 - dark * Math.min(1, reach - side)) + 0.5;
        }
      }
    }
  }
}

/* ================================================================================= pieces/plot */

/**
 * Plot: a drawing machine writes words with one line that never leaves the paper. The line runs in circles, and each
 * circle is the largest that fits into the stroke at that place: that is why the letters have edges although nobody
 * drew any. spine.ts finds the circles, route.ts threads them onto one line, rig.ts moves two discs, two cranks and
 * two arms of fixed length so that the pen is where the line is.
 */
const params = {
  text: text('ONE\nLINE', '文字', { max: 30, multiline: true, hint: '不換行時自動排成最滿的樣子' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  size: num(1, '字的大小', { min: 0.5, max: 1.05, step: 0.01, unit: '×' }),
  side: pick('auto', '機器位置', { auto: '自動', bottom: '下', right: '右', left: '左', top: '上' }, { hint: '自動：直的畫面在下，橫的在右' }),
  pitch: num(1, '圈距', { min: 0.4, max: 2, step: 0.05, unit: '×', hint: '小：一圈疊一圈，字是實的；大：看得見每一圈' }),
  line: num(1, '線寬', { min: 0.5, max: 2.5, step: 0.05, unit: '×' }),
  pool: num(0.5, '停筆積墨', { min: 0, max: 1, hint: '筆慢下來時線會變粗多少' }),
  near: num(4.4, '特寫倍率', { min: 1, max: 8, step: 0.1, unit: '×', hint: '1 = 從頭到尾都看全景' }),
  wait: num(2.4, '慢畫多久', { min: 0.8, max: 5, step: 0.1, unit: '秒', hint: '加速以前，一圈一圈看得清楚的那一段' }),
  heavy: num(1, '機臂粗細', { min: 0.5, max: 1.8, step: 0.05, unit: '×' }),
  paper: color('#f4f4f2', '紙', { clear: true }),
  ink: color('#0a0a0a', '機器顏色'),
  hot: color('#f0240a', '筆與線'),
};
type Options = Values<typeof params>;

const PLOT_INK = 0.9; // one pass of the pen covers this much, crossings the rest
const PLOT_SLOW = 13; // turns in the slow part, as long as it has its usual length

/** Turns before the machine lets go. */
const plotSlow = (o: Options, turns: number) => Math.min(PLOT_SLOW * (o.wait / 2.4), turns * 0.3);

function score(o: Options, turns: number): Score {
  const slow = plotSlow(o, turns);
  const go = 0.2 + o.wait, cut = go + 0.42, stop = go + 1.62;
  const aside = stop + 0.68, rest = aside + 0.7, hold = rest + 1.4;
  const yank = hold + 0.42, gone = yank + 0.34, back = yank + 0.16, end = back + 0.92;
  return {
    tracks: {
      draw: { label: '畫到第幾圈', unit: '圈', count: 1, keys: [
        { t: 0.16, v: 0, e: [0.6, 0, 0.7, 0.55] }, { t: 0.2 + o.wait * 0.45, v: slow * 0.16, e: [0.4, 0.3, 0.75, 0.55] }, { t: go, v: slow, e: [0.5, 0.02, 0.62, 0.62] }, { t: stop, v: turns },
      ] },
      shot: { label: '鏡頭：0 特寫，1 全景', count: 1, keys: [{ t: 0, v: 0, e: 'hold' }, { t: cut, v: 1, e: 'hold' }, { t: end - 0.66, v: 1, e: [0.7, 0, 0.22, 1] }, { t: end, v: 0 }] },
      lift: { label: '提筆', count: 1, keys: [
        { t: 0, v: 0, e: 'hold' }, { t: stop + 0.12, v: 0, e: [0.2, 1.9, 0.4, 1] }, { t: stop + 0.32, v: 1, e: 'hold' }, { t: end - 0.13, v: 1, e: [0.6, 0, 0.9, 0.6] }, { t: end, v: 0 },
      ] },
      arms: { label: '機臂讓開', count: 1, keys: [
        { t: aside, v: 0, e: [0.62, -0.08, 0.2, 1] }, { t: rest - 0.16, v: 1.035, e: [0.4, 0, 0.5, 1] }, { t: rest + 0.1, v: 1.012, e: [0.4, 0.3, 0.6, 0.8] }, { t: hold, v: 0.955 },
      ] },
      seat: { label: '回到起點', count: 1, keys: [{ t: back, v: 0, e: [0.6, 0, 0.16, 1] }, { t: end - 0.14, v: 1 }] },
      pull: { label: '抽紙', count: 1, keys: [{ t: hold, v: 0, e: [0.5, 0, 0.6, 1] }, { t: hold + 0.3, v: 0.014, e: 'linear' }, { t: yank, v: 0.016, e: [0.55, 0, 0.7, 0.7] }, { t: gone, v: 1 }] },
    },
    marks: [{ t: 0.16, label: '下筆' }, { t: go, label: '加速' }, { t: cut, label: '切全景' }, { t: stop, label: '停' }, { t: yank, label: '抽紙' }],
    hold,
    end,
  };
}

const PLOT_REVS = [7, -12]; // turns of the discs over the whole drawing; their radii stand in the same ratio, so they roll
const PLOT_SLOTS = [24, 14]; // windows round the rims, in that ratio too: they pass the point of contact in step
const PLOT_OPEN = 1 / 250; // seconds the shutter is open: the arms move, and stay arms
/** How many moments are added up. All divide 255, so the sum is full black even where a target has only 8 bits. */
const PLOT_COPIES = [3, 5, 15, 17, 51];

function mount(host: Host<Options>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const lineProg = g.program(plotLineVert, plotLineFrag);
  const partProg = g.program(plotPartVert, plotPartFrag);
  const overProg = g.program(quadVert, plotOverFrag);
  const penProg = g.program(quadVert, plotPenFrag);
  const blotProg = g.program(quadVert, plotBlotFrag);
  const sheetProg = g.program(quadVert, plotSheetFrag);
  // Playing, 8 bits are enough (see PLOT_COPIES) and cost half; a still has long soft edges and gets 16.
  const pads = [false, true].map((float) => [g.target(4, 4, { float }), g.target(4, 4, { float })]);
  /* The ink that is dry, see dry(). */
  let blot: PlotBlot | null = null, sheet: Tex | null = null;
  let bytes = new Uint8Array(0), traced = new Float32Array(0);
  const MAX = PLOT_COPIES[PLOT_COPIES.length - 1] * 2;
  const bars = new Float32Array(MAX * 4), forms = new Float32Array(MAX * 4), masks = new Float32Array(MAX * 4), shares = new Float32Array(MAX), gaits = new Float32Array(MAX * 4);
  const part = g.mesh({
    corner: { size: 2, data: new Float32Array([0, 0, 0, 1, 1, 0, 1, 1]) },
    bar: { size: 4, data: bars, instanced: true }, form: { size: 4, data: forms, instanced: true },
    mask: { size: 4, data: masks, instanced: true }, share: { size: 1, data: shares, instanced: true }, gait: { size: 4, data: gaits, instanced: true },
  }, ['corner', 'bar', 'form', 'mask', 'share', 'gait']);
  const vao = gl.createVertexArray(), points = gl.createBuffer();

  let rig: PlotRig = plotRig(960, 600, 'right', 1, 1);
  let line: PlotLine = plotNothing([0, 0]);
  let ink = 1; // width of the line, px
  let zoom = 1; // of the close shot: never so close that a loop does not fit
  let focus: [number, number][] = [[0, 0], [0, 0]]; // the close shot, at its beginning and at its end
  let swollen: Score | null = null; // the timing that the widths of the line were worked out for
  let stale = true;
  /** The angle of the pen as it is seen, every 1/240 s of the score. */
  let walked: PlotGait[] = [];

  const build = () => {
    const { opts: o, width: W, height: H } = host;
    const side: PlotSide = o.side === 'auto' ? (H > W * 1.2 ? 'bottom' : 'right') : o.side;
    rig = plotRig(W, H, side, o.size, o.heavy);
    const [x0, y0, x1, y1] = rig.area;
    const rows = plotRows(plotBreak(o.text, o.font, x1 - x0, y1 - y0), o.font, stale);
    stale = false;
    const block = plotBlock(rows, rig.area, side === 'right' ? 0.3 : side === 'left' ? 0.7 : 0);
    swollen = null;
    line = plotNothing(rig.park);
    focus = [rig.park, rig.park];
    if (!block) return;
    let half = 0, ribs = 0, most = 0;
    for (const n of block.nets) for (const r of n.ribs) for (let k = 2; k < r.path.length; k += 3) { half += r.path[k]; ribs++; most = Math.max(most, r.path[k]); }
    rig = plotRig(W, H, side, o.size, o.heavy, block.box, most);
    half /= ribs || 1;
    // Fine enough to make a tone, coarse enough to stay a line on this stage.
    ink = clamp(half * 0.066, 0.85, 2.6) * o.line;
    line = plotRoute(block, clamp(half * 0.155, 2, 6) * o.pitch, ink);
    // The close shot follows the pen as far as it goes slowly, and leaves some room towards the machine.
    const n = reached(plotSlow(o, line.turns)), tip = rig.thick * 1.6 + ink;
    let wide = 0;
    for (let i = 0; i <= n; i++) wide = Math.max(wide, Math.hypot(line.x[i] - line.cx[i], line.y[i] - line.cy[i]));
    zoom = clamp(Math.min(W, H) / (2.3 * (wide + tip)), 1, Math.max(1, o.near));
    const from = [line.cx[0], line.cy[0]], to = [line.cx[n], line.cy[n]];
    const [px, py] = rig.park, mx = (from[0] + to[0]) / 2, my = (from[1] + to[1]) / 2, view = Math.min(W, H) / zoom;
    const l = Math.hypot(px - mx, py - my) || 1, sx = ((px - mx) / l) * view * 0.1, sy = ((py - my) / l) * view * 0.1;
    const pan = Math.max(0.25, 1 - (view * 0.27) / (Math.hypot(to[0] - from[0], to[1] - from[1]) || 1)) / 2;
    focus = [[mx + (from[0] - mx) * pan * 2 + sx, my + (from[1] - my) * pan * 2 + sy], [mx + (to[0] - mx) * pan * 2 + sx, my + (to[1] - my) * pan * 2 + sy]];
    // The pen is never cut off, neither at the start nor when the machine lets go.
    [0, n].forEach((i, e) => {
      const r = Math.max(e ? 0 : Math.hypot(line.x[0] - line.cx[0], line.y[0] - line.cy[0]), Math.hypot(line.x[n] - line.cx[n], line.y[n] - line.cy[n])) + tip;
      const c = [line.cx[i], line.cy[i]], near = zoom * (e ? 1.05 : 1);
      [W, H].forEach((side, a) => { const room = Math.max(0, side / near / 2 - r); focus[e][a] = clamp(focus[e][a], c[a] - room, c[a] + room); });
    });
    swollen = null;
  };

  /** Upload the line, wider where the pen was slow. The pen's speed is the score's. */
  const swell = () => {
    swollen = host.score;
    blot = null;
    const L = line, n = L.count, data = new Float32Array((n + 3) * 4);
    const T = host.score.hold, steps = 1200, turned = new Float64Array(steps + 1);
    for (let i = 0; i <= steps; i++) turned[i] = at(host.score, 'draw', (T * i) / steps);
    const unit = Math.min(host.width, host.height), pool = host.opts.pool;
    for (let i = 0, s = 0; i < n; i++) {
      while (s < steps - 1 && turned[s + 1] < L.k[i]) s++;
      const rate = Math.max(0, (turned[s + 1] - turned[s]) * steps) / T; // turns per second
      const r = Math.hypot(L.x[i] - L.cx[i], L.y[i] - L.cy[i]);
      const v = (rate * 2 * Math.PI * Math.max(r, unit * 0.004)) / unit;
      data.set([L.x[i], L.y[i], L.k[i], 1 + pool * 1.1 / (1 + (v / 0.22) ** 2)], (i + 1) * 4);
    }
    const walk: PlotGait = { angle: L.a[0], real: L.a[0], locked: true };
    walked = [];
    for (let i = 0; i <= Math.ceil(T * 240); i++) { onLine(at(host.score, 'draw', Math.min(T, i / 240)), spare); plotFollow(walk, spare[4], 1 / 240); walked.push({ ...walk }); }
    data.copyWithin(0, 4, 8);
    data.copyWithin((n + 1) * 4, n * 4, (n + 1) * 4);
    data.copyWithin((n + 2) * 4, n * 4, (n + 1) * 4);
    traced = data;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, points);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (let loc = 0; loc < 4; loc++) { gl.enableVertexAttribArray(loc); gl.vertexAttribDivisor(loc, 1); }
    aim(0);
    gl.bindVertexArray(null);
  };

  /** Place on the line after k turns: loop centre, pen relative to it, angle of the rotor. */
  const onLine = (k: number, out: number[]) => {
    const L = line;
    let a = 0, b = L.count - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (L.k[m] <= k) a = m; else b = m; }
    const f = b > a ? clamp((k - L.k[a]) / (L.k[b] - L.k[a] || 1)) : 0;
    out[0] = mix(L.cx[a], L.cx[b], f); out[1] = mix(L.cy[a], L.cy[b], f);
    out[2] = mix(L.x[a], L.x[b], f) - out[0]; out[3] = mix(L.y[a], L.y[b], f) - out[1];
    out[4] = mix(L.a[a], L.a[b], f);
  };

  /** Camera: 0 = close, 1 = the whole machine. */
  const camera = (shot: number, drift: number, out: number[]) => {
    const W = host.width, H = host.height, near = zoom * (1 + 0.05 * drift), z = near ** (1 - shot);
    // Closing in on one point: the centre moves with the zoom, not with the clock.
    const f = near < 1.001 ? 1 - shot : (1 - 1 / z) / (1 - 1 / near);
    const cx = mix(focus[0][0], focus[1][0], drift), cy = mix(focus[0][1], focus[1][1], drift);
    out[0] = mix(W / 2, cx, f); out[1] = mix(H / 2, cy, f); out[2] = z;
  };

  const cam = [0, 0, 1], spot = [0, 0, 0, 0, 0], spare = [0, 0, 0, 0, 0];
  /** How far apart two angles are, in turns. */
  const apart = (turns: number) => Math.abs(turns - Math.round(turns));
  const pose: PlotPose = { elbow: [0, 0, 0, 0], axle: [0, 0, 0, 0] };
  /** The pen at one moment: on the line, on its way to the side (arms 0 to 1), or on its way to the new sheet (seat 0 to 1). */
  const reach = (k: number, gait: PlotGait, arms: number, seat: number, out: number[]) => {
    onLine(k, out);
    if (!gait.locked) { // the loop is where the line is, the pen at the angle that is due
      const a = (gait.angle - out[4]) * 2 * Math.PI, c = Math.cos(a), n = Math.sin(a), x = out[2], y = out[3];
      out[2] = x * c - y * n; out[3] = x * n + y * c; out[4] = gait.angle;
    }
    out[0] = mix(out[0], rig.park[0] - out[2], arms); out[1] = mix(out[1], rig.park[1] - out[3], arms);
    if (seat <= 0) return;
    onLine(0, spare);
    // The rotors run on to the angle at which the next line begins.
    const more = spare[4] - out[4] - Math.floor(spare[4] - out[4]) + 1;
    const r = mix(Math.hypot(out[2], out[3]), Math.hypot(spare[2], spare[3]), seat);
    out[0] = mix(out[0], spare[0], seat); out[1] = mix(out[1], spare[1], seat);
    out[4] += more * seat;
    out[2] = Math.cos(out[4] * 2 * Math.PI) * r; out[3] = Math.sin(out[4] * 2 * Math.PI) * r;
  };

  const gaitAt = (t: number): PlotGait => {
    const f = clamp(t * 240, 0, walked.length - 1), i = Math.floor(f), a = walked[i], b = walked[Math.min(i + 1, walked.length - 1)];
    const step = b.angle - a.angle;
    return { angle: a.angle + (step - Math.round(step)) * (f - i), real: mix(a.real, b.real, f - i), locked: a.locked && b.locked };
  };
  /** Where the line ends when k turns are drawn: there, or less than a turn before it, at the angle at which the pen is seen. */
  const seen = (k: number, gait: PlotGait) => {
    if (gait.locked) return k;
    onLine(k, spare);
    const lag = spare[4] - gait.angle;
    return Math.max(0, k - lag + Math.floor(lag));
  };

  const sim = new Sim<PlotHand>(plotHands({
    ready: () => !!line.turns,
    turns: () => line.turns,
    script: (id, t) => at(host.score, id, Math.min(t, host.score.hold)),
    camera: (shot, k, out) => camera(shot, clamp(k / (plotSlow(host.opts, line.turns) || 1)), out),
    onLine, gait: gaitAt, rig: () => rig, revs: PLOT_REVS,
    size: () => [host.width, host.height],
  }), host.input);
  let simKey: Score | null = null;

  /** Lay a stretch of the line, from point `first` up to `upTo` turns, over whatever is there. */
  const stroke = (first: number, last: number, upTo: number) => {
    if (last <= first) return;
    const [r, gr, b] = rgba(host.opts.hot), k = PLOT_INK, px = g.canvas.width / host.width;
    g.blend('over');
    lineProg.use({ view: [cam[0], cam[1], cam[2] * px, 0], halfs: [g.canvas.width / 2, g.canvas.height / 2], upTo, ink, color: [r * k, gr * k, b * k, k] });
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, points);
    aim(first);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, PLOT_BENDS * 2 + 2, last - first);
    gl.bindVertexArray(null);
  };
  /** The attributes of instance 0 start at this point of the line. */
  const aim = (first: number) => [[2, 0], [4, 4], [4, 8], [2, 12]].forEach(([size, from], loc) => gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 16, (first * 4 + from) * 4));
  /** First point beyond k turns. */
  const reached = (k: number) => {
    let a = 0, z = line.count - 1;
    if (k <= 0) return 0;
    while (z - a > 1) { const m = (a + z) >> 1; if (line.k[m] <= k) a = m; else z = m; }
    return z;
  };
  /**
   * In the wide shot nothing moves but the pen, so ink that is dry stays in a picture of its own. The picture depends on
   * nothing but how far the line has come.
   */
  const dry = (whole: number) => {
    const w = g.canvas.width, h = g.canvas.height;
    const fresh = !blot || blot.width !== w || blot.height !== h;
    if (fresh) {
      blot = plotBlank(w, h);
      if (sheet) gl.deleteTexture(sheet.tex);
      sheet = g.texture({ data: null, width: w, height: h, channels: 1 });
      bytes = new Uint8Array(w * h);
      plotInk(blot, laying(), line.count - 1);
    }
    let [top, low] = plotInk(blot!, laying(), whole);
    if (fresh) { top = 0; low = h; }
    if (low <= top) return;
    for (let i = top * w; i < low * w; i++) bytes[i] = 255 - ((blot!.bare[i] / 257 + 0.5) | 0);
    gl.bindTexture(gl.TEXTURE_2D, sheet!.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, top, w, low - top, gl.RED, gl.UNSIGNED_BYTE, bytes, top * w);
  };
  const laying = (): PlotStretch => ({ points: traced, count: line.count - 1, ink, scale: g.canvas.width / host.width, take: PLOT_INK });

  const shown = { shot: 1, away: 0 };
  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (changed.has('font')) stale = true;
      if (['*', 'size', 'font', 'text', 'side', 'pitch', 'line', 'near', 'heavy'].some((k) => changed.has(k))) build();
      if (changed.has('pool')) swollen = null;
      return Math.max(1, Math.round(line.turns));
    },
    onInput: (t) => sim.forget(t),
    grab: (x, y) => {
      if (!line.turns) return false;
      if (shown.shot < 0.5) return true;
      return rig.axle.some(([ax, ay], i) => Math.hypot(x * host.width - ax - rig.slip[0] * shown.away, y * host.height - ay - rig.slip[1] * shown.away) < rig.disc[i] + 14);
    },
    draw({ t, clock, still }) {
      const { opts: o, score: s, width: W, height: H } = host;
      if (swollen !== s) swell();
      if (simKey !== s) { simKey = s; sim.forget(0); }
      const cw = g.canvas.width, ch = g.canvas.height, px = cw / W;
      const clear = o.paper === 'transparent', bg = rgba(o.paper), paper = clear ? [0, 0, 0, 0] : [bg[0], bg[1], bg[2], 1];
      const black = rgba(o.ink).slice(0, 3), red = rgba(o.hot).slice(0, 3);
      const hand = host.input.touches.length ? sim.at(clock) : null;
      const mine = hand && hand.touched ? hand : null;
      const end = t === clock ? s.end : s.hold;

      const turns = line.turns;
      const kAt = (d: number) => (mine ? clamp(mine.k + mine.v * d, 0, turns) : at(s, 'draw', clamp(t + d, 0, end)));
      const gaitOf = (d: number): PlotGait => (mine ? { ...mine.gait, angle: mine.gait.angle + clamp(mine.v, -PLOT_CAP, PLOT_CAP) * d } : gaitAt(clamp(t + d, 0, end)));
      const armsAt = (d: number) => (mine ? mine.aside : at(s, 'arms', clamp(t + d, 0, end)));
      const seatAt = (d: number) => (mine ? 0 : at(s, 'seat', clamp(t + d, 0, end)));
      const lift = mine ? mine.lift : at(s, 'lift', t);
      const shot = mine ? mine.shot : at(s, 'shot', t);
      const pull = mine ? 0 : at(s, 'pull', t);
      const awayAt = (d: number) => armsAt(d) * (1 - clamp(seatAt(d)));
      const k0 = pull >= 1 ? 0 : seen(kAt(0), gaitOf(0));
      const drift = clamp(k0 / (plotSlow(o, turns) || 1));
      shown.shot = shot; shown.away = awayAt(0);
      camera(shot, drift, cam);
      const hair = Math.max(4, W * 0.03) * px;

      /* ---- the sheet and the line on it ---- */
      g.blend('off');
      g.begin(null, paper);
      if (k0 > 0 && shot === 1) {
        const whole = Math.max(0, reached(k0) - 1);
        dry(whole);
        g.begin(null, null);
        g.blend('over');
        if (pull > 0 && pull < 1) {
          const open = 1 / 100, away = Math.hypot(W, H) * 1.12;
          const go = at(s, 'pull', Math.min(t + open / 2, end)) - at(s, 'pull', Math.max(0, t - open / 2));
          const angle = -0.075 * pull;
          sheetProg.use({
            sheet: sheet!, size: [cw, ch], move: [pull * away * px, go * away * px, 22 * px], lean: [Math.sin(angle), Math.cos(angle)],
            ink: red, trim: black, hair, taps: go * away < 1 ? 1 : still ? 16 : 5,
          });
          g.draw();
        } else {
          blotProg.use({ sheet: sheet!, color: [...red, 1] });
          g.draw();
          stroke(whole, whole + 1, k0);
        }
      } else if (k0 > 0) stroke(0, reached(k0), k0);

      /* ---- the machine, at several moments while the shutter is open ---- */
      const open = PLOT_OPEN;
      reach(kAt(-open / 2), gaitOf(-open / 2), armsAt(-open / 2), seatAt(-open / 2), spot);
      const [ex, ey, fx, fy] = plotSolve(rig, spot[0], spot[1], pose, awayAt(-open / 2)).elbow;
      const [ax, ay, , , a0] = spot;
      reach(kAt(open / 2), gaitOf(open / 2), armsAt(open / 2), seatAt(open / 2), spot);
      const spun = apart(spot[4] - a0), loop = Math.hypot(spot[2], spot[3]);
      const { elbow } = plotSolve(rig, spot[0], spot[1], pose, awayAt(open / 2));
      const wander = Math.max(Math.hypot(spot[0] - ax, spot[1] - ay), Math.hypot(elbow[0] - ex, elbow[1] - ey), Math.hypot(elbow[2] - fx, elbow[3] - fy));
      const zoomed = Math.abs(at(s, 'shot', Math.min(end, t + open / 2)) - at(s, 'shot', Math.max(0, t - open / 2)));
      const dives = !mine && shot > 0 && shot < 1 && zoomed < 0.9;
      const way = (wander * 1.4 + spun * 2 * Math.PI * loop) * cam[2] * px + (dives ? zoomed * 260 * px : 0);
      const wish = way / ((still ? 1.5 : 6) * px * Math.sqrt(cam[2])), most = still ? 51 : 17;
      const n = way < 0.6 * px ? 1 : PLOT_COPIES.find((c) => c >= wish || c >= most)!;
      // A smear has no detail: while playing it is worked out at half the size.
      const fine = !still && way > 16 * px * Math.sqrt(cam[2]) ? 0.5 : 1;
      const cam0 = cam.slice();
      const put = (i: number, x0: number, y0: number, x1: number, y1: number, r0: number, r1: number, disc: number, angle: number, first: boolean) => {
        const z = cam[2] * px * fine, X = (x: number) => (x - cam[0]) * z + (cw * fine) / 2, Y = (y: number) => (y - cam[1]) * z + (ch * fine) / 2;
        bars.set([X(x0), Y(y0), X(x1), Y(y1)], i * 4);
        // How far it is to the next moment, at both ends: across the bar, and in all. Two parts share the list, turn about.
        if (n === 1) gaits.fill(0, 0, 8);
        else if (i > 1) {
          const o = i * 4, l = Math.hypot(bars[o + 2] - bars[o], bars[o + 3] - bars[o + 1]) || 1, ux = (bars[o + 2] - bars[o]) / l, uy = (bars[o + 3] - bars[o + 1]) / l;
          for (let e = 0; e < 2; e++) {
            const dx = bars[o + e * 2] - bars[o - 8 + e * 2], dy = bars[o + e * 2 + 1] - bars[o - 7 + e * 2];
            gaits[o + e] = Math.abs(dx * uy - dy * ux); gaits[o + 2 + e] = Math.hypot(dx, dy);
          }
          if (i < 4) gaits.copyWithin(o - 8, o, o + 4);
        }
        forms.set([r0 * z, r1 * z, disc * z, angle], i * 4);
        masks.set(first ? [1, 0, 0, 0] : [0, 0, 1, 0], i * 4);
        shares[i] = 1 / n;
      };
      const moment = (i: number, fn: () => void) => {
        const d = n > 1 ? ((i + 0.5) / n - 0.5) * open : 0;
        reach(kAt(d), gaitOf(d), armsAt(d), seatAt(d), spot);
        if (dives) camera(at(s, 'shot', clamp(t + d, 0, end)), drift, cam);
        plotSolve(rig, spot[0], spot[1], pose, awayAt(d));
        fn();
      };
      const flush = (count: number, hoop: number) => {
        part.update('bar', bars); part.update('form', forms); part.update('mask', masks); part.update('share', shares); part.update('gait', gaits);
        partProg.use({ halfs: [(cw * fine) / 2, (ch * fine) / 2], rim: Math.max(1.1, rig.thick * 0.34 * cam0[2]) * px * fine, hoop: hoop * fine });
        g.draw(part, gl.TRIANGLE_STRIP, count);
      };
      const lw = Math.ceil(cw * fine), lh = Math.ceil(ch * fine), [low, high] = pads[still ? 1 : 0];
      const z = cam[2] * px, hubs = [0, 1].map((i) => [(rig.axle[i][0] + rig.slip[0] * shown.away - cam[0]) * z + cw / 2, (rig.axle[i][1] + rig.slip[1] * shown.away - cam[1]) * z + ch / 2, rig.disc[i] * z]);
      /** Work only inside a box (px on the canvas, top left to bottom right), on a target `fine` times its size. */
      const inside = ([x0, y0, x1, y1]: number[], k: number, high: number) => {
        const l = Math.floor(clamp(x0, 0, cw) * k), r = Math.ceil(clamp(x1, 0, cw) * k), t = Math.floor(clamp(y0, 0, ch) * k), b = Math.ceil(clamp(y1, 0, ch) * k);
        gl.scissor(l, Math.max(0, high - b), r - l, b - t);
      };
      const whole = [0, 0, cw, ch];
      if (!dives) { // everything the machine covers while the shutter is open
        const X = [ex, fx, elbow[0], elbow[2], ax, spot[0]].map((x) => (x - cam[0]) * z + cw / 2), Y = [ey, fy, elbow[1], elbow[3], ay, spot[1]].map((y) => (y - cam[1]) * z + ch / 2);
        const more = (rig.rotor + rig.thick * 3 + loop * 1.2 + wander * 0.5) * z + 12 * px;
        [Math.min(...X) - more, Math.min(...Y) - more, Math.max(...X) + more, Math.max(...Y) + more].forEach((v, i) => { whole[i] = v; });
        for (const [x, y, r] of hubs) if (x + r > 0 && y + r > 0 && x - r < cw && y - r < ch) { whole[0] = Math.min(whole[0], x - r - 2 * px); whole[1] = Math.min(whole[1], y - r - 2 * px); whole[2] = Math.max(whole[2], x + r + 2 * px); whole[3] = Math.max(whole[3], y + r + 2 * px); }
      }
      g.resize(low, lw, lh); g.resize(high, lw, lh);
      const th = rig.thick;
      gl.enable(gl.SCISSOR_TEST);
      inside(whole, fine, lh);
      g.blend('off');
      g.begin(low);
      g.blend('add');
      for (let i = 0; i < n; i++) moment(i, () => {
        for (let j = 0; j < 2; j++) put(i * 2 + j, pose.axle[j * 2], pose.axle[j * 2 + 1], pose.elbow[j * 2], pose.elbow[j * 2 + 1], th * 1.5, th * 1.15, rig.rotor, spot[4] * 2 * Math.PI, !j);
      });
      flush(n * 2, rig.rotor * 0.13 * cam0[2] * px);
      g.blend('off');
      g.begin(high);
      g.blend('add');
      const nib = th * 0.62;
      for (let i = 0; i < n; i++) moment(i, () => {
        for (let j = 0; j < 2; j++) put(i * 2 + j, pose.elbow[j * 2] + spot[2], pose.elbow[j * 2 + 1] + spot[3], spot[0] + spot[2], spot[1] + spot[3], th, th * 0.55, nib * 1.6, 0, !j);
      });
      flush(n * 2, 0);

      cam.splice(0, 3, ...cam0);
      g.blend('over');
      g.begin(null, null);
      inside(whole, 1, ch);
      const rail = rig.disc[0] * z;
      const geared = (k: number, i: number) => (k / Math.max(turns, 1)) * PLOT_REVS[i] * 2 * Math.PI;
      const ka = pull >= 1 && !mine ? 0 : kAt(-open / 2), kb = pull >= 1 && !mine ? 0 : kAt(open / 2);
      overProg.use({
        low, high, size: [cw, ch], ink: black, rim: Math.max(1.1, th * 0.34 * cam[2]) * px,
        disc: hubs.flatMap(([x, y, r]) => [x, y, r - 0.75 * px, 0]),
        spin: [0, 1].flatMap((i) => [geared(pull >= 1 && !mine ? 0 : kAt(0), i), Math.abs(geared(kb, i) - geared(ka, i))]),
        track: [0, 1].flatMap((i) => { const R = rig.disc[i] * z; return [R - rail * 0.17, R - rail * 0.06, PLOT_SLOTS[i], 0.34, R * 0.3, R - rail * 0.25, 1, i ? 0.055 : 0.032]; }),
      });
      g.draw();

      /* ---- the pen: only a small corner of the picture is touched ---- */
      const tip = nib * (1 + 0.75 * lift);
      for (let i = 0; i < n; i++) moment(i, () => {
        const x = spot[0] + spot[2], y = spot[1] + spot[3];
        put(i * 2, x, y, x, y, tip, tip, 0, 0, true);
        put(i * 2 + 1, x, y, x, y, Math.max(0.001, nib * 0.62 * lift), Math.max(0.001, nib * 0.62 * lift), 0, 0, false);
      });
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      const more = tip * cam0[2] * px * 1.4 + 24;
      for (let i = 0; i < n * 2; i++) { x0 = Math.min(x0, bars[i * 4]); x1 = Math.max(x1, bars[i * 4]); y0 = Math.min(y0, bars[i * 4 + 1]); y1 = Math.max(y1, bars[i * 4 + 1]); }
      const spotlit = [x0 / fine - more, y0 / fine - more, x1 / fine + more, y1 / fine + more];
      inside(spotlit, fine, lh);
      g.blend('off');
      g.begin(low);
      g.blend('add');
      flush(n * 2, 0);
      cam.splice(0, 3, ...cam0);
      g.blend('over');
      g.begin(null, null);
      inside(spotlit, 1, ch);
      penProg.use({ low, ink: red, eye: black });
      g.draw();
      gl.disable(gl.SCISSOR_TEST);
    },
    dispose: () => { gl.deleteBuffer(points); gl.deleteVertexArray(vao); g.dispose(); },
  };
}

const plot = define({
  id: 'plot',
  params,
  score,
  mount,
  poster: 0.9,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 5.5,
  say: (o) => o.text.replace(/\s*\n\s*/g, ' '),
});

export type PlotOptions = NonNullable<Parameters<typeof plot>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { plot };
