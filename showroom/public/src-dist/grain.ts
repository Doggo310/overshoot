/**
 * 刷紋  Grain
 * 整塊鋁板沒有印刷也沒有刻字，字只是刷的方向不同；燈轉到對的位置才看得見。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { grain } from './grain';
 *   const piece = grain('#stage', { text: 'NO INK' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 grain.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={grain} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 2.2:1。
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
 * 軌道　zoom 推近、travel 鏡頭位移、tilt 鏡頭俯角、around 主燈方位、reach 主燈距離、bar 燈管掃過、cutter 銑刀
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 粗體、筆畫寬的字最清楚；細字裡放不下幾條刮痕，看起來會像灰色。
 * · 停格是黑底亮字；先後出現的三種狀態是同一塊板、同一盞燈，只有燈的位置不同。
 * · 拖曳會在板上刷出新的紋路，刷過的地方同樣跟著燈翻面。也可以把手改成「移動燈」，放手後燈會自己晃回來。
 * · 開頭和退場的最後一格都是同一處車削紋，循環時接得起來。
 * · 反光是直接算出來的，沒有取樣雜訊；縮得很小也不會閃爍。
 *
 * 選項
 *   text         'NO INK'              文字，最多 40 字          文字：可換行；直幅會自動疊成幾行
 *   font         字重與字體名稱                                  字體
 *                '900 "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   hand         'brush'               brush | lamp              拖曳時：刷金屬：紋路順著筆畫走；移動燈：反光跟著手走
 *   depth        0.5                   0.05–1                    刮痕深度：淺：接近緞面；深：每一條都看得見
 *   scale        1                     0.5–2.5 ×                 刮痕粗細
 *   spread       0.5                   0.15–1                    反光寬度：垂直紋路方向散開多遠；越小，明暗切換越快
 *   wave         0.4                   0–1.5                     板面起伏：0 = 研磨平台般的平面，1 = 薄鋁板
 *   box          1                     0.4–1.8 ×                 柔光箱大小
 *   exposure     1                     0.4–2 ×                   曝光
 *   feed         0.2                   0.1–0.32                  每圈進刀：退場時銑刀每轉一圈往外走多遠；越小，圈數越多
 *   metal        '#e9ebec'             顏色                      金屬顏色：鋁、黃銅、鈦都只差在這個顏色
 *   tool         '#f0240a'             顏色                      刀具顏色
 *   ground       '#0a0a0a'             顏色或 'transparent'      桌面顏色：選透明時只留鋁板和影子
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

/* ========================================================================== pieces/grain/metal */

/** Rows across the scratches and columns along them. A scratch is long, so a column is worth many rows. */
const GRAIN_ROWS = 2048;
const GRAIN_COLS = 128;
/** Slopes are stored in units of their own standard deviation, up to this many. */
const GRAIN_SPAN = 4;

/**
 * The scratches an abrasive leaves: thousands of grooves, each with its own width, depth, start and end.
 * Stored are the slope across the grain and its square. Averaged down, the two still tell how much slope
 * went missing, and the shader gives that back as roughness: nothing shimmers, at any distance.
 */
function grainScratches(seed: number): Uint8Array {
  const rnd = stream(seed * 131 + 7);
  const V = GRAIN_ROWS, U = GRAIN_COLS;
  const slope = new Float32Array(U * V);
  const groove = (v0: number, u0: number, width: number, long: number, steep: number, drift: number) => {
    const reach = Math.ceil(width * 2.6);
    const cols = Math.min(U, Math.ceil(long));
    for (let i = 0; i < cols; i++) {
      const p = (i + 0.5) / cols;
      const fade = long >= U ? 1 : Math.min(1, Math.min(p, 1 - p) * 5);
      const col = (((u0 + i) % U) + U) % U;
      const mid = v0 + drift * (long >= U ? 0 : i / U);
      const from = Math.round(mid) - reach;
      for (let k = 0; k <= reach * 2; k++) {
        const x = (from + k - mid) / width;
        slope[((((from + k) % V) + V) % V) * U + col] += steep * fade * x * Math.exp(0.5 - x * x * 0.5);
      }
    }
  };
  // Many fine ones, few deep ones. Narrow grooves are as steep as wide ones, or they would not be seen at all.
  for (let i = 0; i < 2300; i++) {
    const w = 0.9 * (1 - rnd() * 0.985) ** -0.62;
    groove(rnd() * V, Math.floor(rnd() * U), Math.min(w, 5.5), 10 + 120 * rnd() ** 2, (0.35 + 0.9 * rnd() ** 3) * (rnd() < 0.72 ? -1 : 0.6), (rnd() - 0.5) * 9);
  }
  // Bands, where the hand leaned harder.
  for (let i = 0; i < 60; i++) groove(rnd() * V, 0, 12 + 50 * rnd() ** 2, U, (rnd() - 0.5) * 0.22, 0);
  let sum = 0;
  for (let i = 0; i < slope.length; i++) sum += slope[i] * slope[i];
  const k = 1 / Math.sqrt(sum / slope.length);
  const out = new Uint8Array(U * V * 2);
  for (let i = 0; i < slope.length; i++) {
    const s = Math.max(-GRAIN_SPAN, Math.min(GRAIN_SPAN, slope[i] * k)) / GRAIN_SPAN;
    out[i * 2] = Math.round((s * 0.5 + 0.5) * 255);
    out[i * 2 + 1] = Math.round(s * s * 255);
  }
  return out;
}

/* ======================================================================== pieces/grain/shaders */

/**
 * One flat plate, seen through a real camera, lit by boxes of light in a dark room.
 *
 * A groove is a cylinder: it spreads a reflection across itself and hardly along itself. For GGX the slopes across
 * the groove follow t / sqrt(1 + t^2) once summed, so how much of a rectangular lamp a groove shows is an exact,
 * closed expression. No samples, no noise.
 */
const grainFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 o;

uniform vec3 eye, eyeB;            // camera when the shutter is half open, and half an exposure later
uniform mat3 axes, axesB;
uniform vec2 lens;
uniform vec4 focus;                // distance in focus, blur per unit of defocus, pixel at that distance, exposure
uniform vec2 plate;                // half extents
uniform float thick;
uniform vec3 hub;
uniform vec2 turn;                 // centre of the arcs in the letters
uniform vec2 dir;                  // straight grain
uniform sampler2D letters;
uniform vec4 field;
uniform sampler2D scratches;
uniform vec4 cut;                  // depth of the scratches, scale, spread across, spread along
uniform vec4 wave;                 // waviness, and three phases
uniform vec4 lamp;                 // centre, half size (across the way it came, along it)
uniform vec4 lampB;                // axis, distance travelled during the exposure (in its own axes)
uniform vec4 strip;                // the dim end of the studio: centre, reach
uniform vec4 power;                // lamp, strip, room, how evenly the lamp is lit (straight overhead: 1)
uniform vec3 bar;                  // the tube in the overhead box: a place on its line, width
uniform float high;                // how far up the lamps hang
uniform vec3 metal, base, tint;
uniform float solid;
uniform vec4 tool;                 // orbit radius, angle, radius of the cutter, arc travelled during the exposure
uniform vec4 pass;                 // turned so far (radians), first radius, feed per turn, first angle
uniform vec3 body;                 // height of the cutter, how far it floats above the plate, presence
uniform sampler2D strokes;
uniform float brushed;
${glslKit}
const float TAU = 6.2831853;
const float PERIOD = 0.42;         // the scratches repeat after this much plate

/** What the film makes of it. Done before edges are blended, or a bright edge would keep its steps. */
vec3 expose(vec3 c) { return vec3(1.0) - exp(-c * focus.w); }

float cdf(float x) { return 0.5 + 0.5 * x / sqrt(1.0 + x * x); }

/** Share of a lamp seen by facets whose reflections run along the line q + s * d, with a spread w around it. */
float seen(vec2 q, vec2 d, vec2 w2, vec2 size) {
  vec2 sd = sqrt(d * d + w2);
  vec2 sg = vec2(d.x < 0.0 ? -1.0 : 1.0, d.y < 0.0 ? -1.0 : 1.0);
  vec2 hi = (size - sg * q) / sd, lo = (-size - sg * q) / sd;
  vec2 U = vec2(cdf(hi.x), cdf(hi.y)), L = vec2(cdf(lo.x), cdf(lo.y));
  vec2 P = U - L;
  float line = max(min(U.x, U.y) - max(L.x, L.y), 0.0);
  float one = (d.x * d.x * d.y * d.y) / (sd.x * sd.x * sd.y * sd.y);   // 1 when both limits belong to the same line
  return mix(P.x * P.y, line, one);
}

/** Straight overhead the box is a whole ceiling, and lights both grains alike. All there is to see is the tube inside it, passing. */
float tube(vec2 q) {
  float d = dot(q - bar.xy, vec2(0.94, 0.34)) / bar.z;
  return 0.30 + 1.15 * exp(-d * d);
}
vec2 ripple(vec2 p) {
  vec3 c = cos(vec3(2.67, -1.97, 1.34) * p.x + vec3(1.58, 4.28, -7.74) * p.y + wave.yzw);
  return wave.x * vec2(dot(c, vec3(0.86, -0.34, 0.08)), dot(c, vec3(0.51, 0.73, -0.44)));
}

/**
 * Light leaving the plate towards the camera, for a grain that runs along t.
 * across: the coordinate counted across the scratches; run: along them, 0..1 per tile.
 */
vec3 turnedLight(vec2 q0, vec2 T, vec2 t, float across, float run, float foot, float feed) {
  vec2 b = vec2(-t.y, t.x);
  float scale = PERIOD * cut.y;
  float lod = log2(max(foot * ${'2048.0'} / scale, 1.0));
  vec2 g = textureLod(scratches, vec2(run, across / scale), lod).xy;
  vec2 g2 = textureLod(scratches, vec2(run * 5.0 + 0.37, across * 6.3 / scale), lod + 2.66).xy;   // finer still, for the close-up
  float m = (g.x * 2.0 - 1.004) * ${GRAIN_SPAN}.0, m2 = (g2.x * 2.0 - 1.004) * ${GRAIN_SPAN}.0;
  float lost = max(g.y * ${GRAIN_SPAN * GRAIN_SPAN}.0 - m * m, 0.0) + 0.3 * max(g2.y * ${GRAIN_SPAN * GRAIN_SPAN}.0 - m2 * m2, 0.0);
  // The feed of the lathe: a regular ridge, finer than anything seen from afar.
  float ridge = 0.0;
  if (feed >= 0.0) {
    float pitch = 0.0052 * cut.y, f = foot * 2.4 / pitch, keep = 0.0;
    if (f < 2.6) {
      keep = exp(-f * f);
      ridge = 0.8 * keep * sin(TAU * (across / pitch - feed));
    }
    lost += 0.32 * (1.0 - keep * keep);
  }
  float s = cut.x * (m + 0.55 * m2 + ridge);
  float wide = sqrt(cut.z * cut.z + cut.x * cut.x * lost);
  vec2 lift = b * s;
  float k = -2.0 * high;
  vec2 q = q0 + k * (lift + T * dot(lift, T));
  vec2 d = k * wide * (b + T * dot(b, T));
  float w = 2.0 * high * cut.w;
  vec2 X = lampB.xy, Y = vec2(-X.y, X.x);
  vec2 r = q - lamp.xy;
  float P = seen(vec2(dot(r, X), dot(r, Y)), vec2(dot(d, X), dot(d, Y)), w * w + lampB.zw * lampB.zw, lamp.zw);
  float off = (r.x * d.y - r.y * d.x) / max(length(d), 1e-4);         // how far from its middle the streak crosses the lamp
  P *= mix(mix(1.0, 0.5, smoothstep(0.1, 1.6, abs(off))), tube(q0), power.w); // a soft box is brightest there
  vec2 r2 = (q0 - strip.xy) / strip.zw;
  float S = (0.35 + 0.3 * clamp(s * 3.0, -1.0, 1.0)) / (1.0 + dot(r2, r2));                              // the dim end of the studio
  float shade = 1.0 - 0.1 * (1.0 - 0.86 * power.w) * clamp(abs(s) / max(cut.x, 0.02), 0.0, 1.5);
  vec3 c = metal * (P * power.x + S * power.y + power.z) * shade;
  if (body.z > 0.0) {
    // The cutter stands on the metal and is mirrored in it, drawn out across the grain like everything else.
    float near = body.y + body.x * 0.5;
    vec2 at = hub.xy + tool.x * vec2(cos(tool.y), sin(tool.y));
    vec2 k2 = -2.0 * near * (lift + T * dot(lift, T));
    vec2 e = (q0 + T * high) - T * near + k2 - at;
    vec2 d2 = d * near / high;
    float smear = tool.x * tool.w * 0.3;
    vec2 way = vec2(-sin(tool.y), cos(tool.y));
    float M = seen(e, d2, vec2(0.22 * tool.z * tool.z) + way * way * smear * smear, vec2(tool.z * 0.8)) * body.z * smoothstep(0.35, 0.0, tool.w * 0.12);
    c = mix(c, tint * (0.05 + 0.35 * power.z + 0.9 * min(P, 0.5)), clamp(M * 1.4, 0.0, 0.92));
  }
  return expose(c);
}

float letterDistance(vec2 p) {
  vec2 q = (p - field.xy) / field.zw;
  vec2 far = abs(q - 0.5) - 0.5;
  if (max(far.x, far.y) > 0.0) return length(max(far, 0.0) * field.zw) + 0.02;
  return textureLod(letters, vec2(q.x, 1.0 - q.y), 0.0).r;
}
float hubDistance(vec2 p) { return length(p - hub.xy) - hub.z; }

/** Has the cutter been here? Negative where it has. The front is a spiral, blurred along the orbit by the shutter. */
float fresh(vec2 p, out float front) {
  vec2 v = p - hub.xy + vec2(1e-7);
  float r = length(v);
  float back = pass.x - (atan(v.y, v.x) - pass.w);
  back -= floor(back / TAU) * TAU;                          // radians since the last time it came by
  float turns = (pass.x - back) / TAU;
  float outer = pass.y + pass.z * turns + tool.z;
  front = clamp(back / max(tool.w, 0.02), 0.0, 1.0);
  return r - mix(max(outer - pass.z, pass.y), outer, front);
}
float boxDistance(vec2 p, vec2 size, float r) {
  vec2 q = abs(p) - size + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

/** Share of the exposure during which a disc of radius a, orbiting the hub at R, covers this point. */
float orbit(vec2 p, float R, float a, float px) {
  vec2 v = p - hub.xy + vec2(1e-7);
  float r = max(length(v), 1e-4);
  float th = atan(v.y, v.x) - tool.y;
  th -= floor(th / TAU + 0.5) * TAU;
  float arc = tool.w * 0.5;
  vec2 c = vec2(cos(tool.y), sin(tool.y));
  float still = clamp(0.5 - (length(v - c * R) - a) / px, 0.0, 1.0);
  if (arc * r < px) return still;
  // How far round the disc reaches at this radius.
  float cosine = (r * r + R * R - a * a) / (2.0 * r * R);
  float reach = acos(clamp(cosine, -1.0, 1.0)) * smoothstep(1.0 + 0.5 * px, 1.0 - 0.5 * px, cosine);
  float lap = min(th + reach, arc) - max(th - reach, -arc);
  float soft = px / r;
  return clamp((lap + soft * 0.5) / (2.0 * arc + soft), 0.0, 1.0) * smoothstep(0.0, soft, reach);
}

void main() {
  vec2 s = (uv * 2.0 - 1.0) * lens;
  vec3 ray = axes * vec3(s, 1.0), rayB = axesB * vec3(s, 1.0);
  ray.z = min(ray.z, -0.02);
  rayB.z = min(rayB.z, -0.02);
  vec2 slope = ray.xy / ray.z;
  vec2 p = eye.xy - slope * eye.z;
  vec2 moved = (eyeB.xy - rayB.xy / rayB.z * eyeB.z - p) * 2.0;    // over the whole exposure
  vec2 px = dFdx(p), py = dFdy(p);
  float pix = max(sqrt(abs(px.x * py.y - px.y * py.x)), 1e-6);
  vec2 T = slope;                                                   // lean of the view, per unit of height
  vec2 q0 = p - T * high;
  float depth = dot(vec3(p, 0.0) - eye, vec3(axes[2]));
  float blur = focus.y * abs(depth / focus.x - 1.0);                // circle of confusion on the plate

  /* what lies beside the plate */
  float gone = boxDistance(p, plate, 0.018);
  vec3 under = vec3(0.0);
  float alpha = 1.0;
  float rim = clamp(0.5 - gone / (pix + blur), 0.0, 1.0);
  if (rim < 1.0) {
    vec2 g = p - slope * thick;                                     // where the ray meets the table
    float out2 = boxDistance(g, plate, 0.018);
    // Contact shadow, and the soft one the lamp throws the other way.
    vec2 toLamp = lamp.xy / high;
    float thrown = boxDistance(g + toLamp * thick, plate, 0.018);
    float shade = (1.0 - 0.94 * exp(-max(out2, 0.0) / (thick * 0.55))) * mix(0.35, 1.0, smoothstep(-0.2 * thick, 1.6 * thick, thrown));
    vec2 to = g - lamp.xy * 0.45;
    float falloff = 1.0 / (1.0 + dot(to, to) * 0.35);
    vec2 glint = g - slope * high - lamp.xy;
    float sheen = 1.0 / (1.0 + dot(glint, glint) * 1.1);
    under = (base * (0.35 + power.x * 0.24 * falloff) + vec3(0.0045) * power.x * sheen * solid) * shade;
    alpha = mix(1.0 - shade * 0.999, 1.0, solid);
    under *= solid;
    float wall = clamp(0.5 - out2 / pix, 0.0, 1.0);
    if (wall > 0.0) {
      // The machined wall of the plate: fine vertical tool marks, brightest just under the edge.
      vec2 n = abs(g.x) - plate.x > abs(g.y) - plate.y ? vec2(g.x < 0.0 ? -1.0 : 1.0, 0.0) : vec2(0.0, g.y < 0.0 ? -1.0 : 1.0);
      float down = clamp(gone / max(gone - out2, 1e-4), 0.0, 1.0);
      vec2 hit = mix(p, g, down);
      float facing = 0.5 + 0.5 * dot(n, normalize(lamp.xy + vec2(1e-3)));
      float mill = textureLod(scratches, vec2(0.3, (hit.x + hit.y) * 3.1), log2(max(pix * 2048.0 * 3.1, 1.0))).x * 2.0 - 1.0;
      under = mix(under, metal * (0.045 + 0.5 * facing * facing * (1.0 - 0.75 * down)) * (1.0 + 0.8 * mill) * (0.4 + 0.12 * power.x), wall);
      alpha = max(alpha, wall);
    }
  }

  vec3 col = expose(under);
  if (rim > 0.0) {
    q0 += -2.0 * high * ripple(p);
    vec2 pA = p - moved * 0.5, pB = p + moved * 0.5;
    float mark = letterDistance(pA), disc = hubDistance(pA), dA = min(mark, disc), dB = dA;
    vec2 centre = disc < mark ? hub.xy : turn;
    if (dot(moved, moved) > 0.04 * pix * pix) dB = min(letterDistance(pB), hubDistance(pB));
    float front = 1.0;
    float cover = clamp(0.5 - 0.5 * (dA + dB) / (abs(dA - dB) + pix + blur), 0.0, 1.0);
    if (pass.x > 0.0) {
      float f = fresh(p, front);
      if (f < 0.0) centre = hub.xy;
      cover = max(cover, clamp(0.5 - f / (pix + blur), 0.0, 1.0));
    }
    float laid = 0.0;
    vec4 stroke = vec4(0.0);
    if (brushed > 0.5) {
      stroke = textureLod(strokes, p / plate * 0.5 + 0.5, 0.0);
      laid = clamp(stroke.a, 0.0, 1.0);
    }
    vec3 c = vec3(0.0);
    float near2 = pix * pix * 2.0 + blur * blur;
    if (cover < 1.0 && laid < 1.0) {
      vec2 n = vec2(-dir.y, dir.x);
      float mv = dot(moved, n);
      c += (1.0 - cover) * turnedLight(q0, T, dir, dot(p, n) + 0.21, dot(p, dir) * 0.7, sqrt(near2 + mv * mv), -1.0);
    }
    if (cover > 0.0 && laid < 1.0) {
      vec2 v = p - centre + vec2(1e-7);
      float r = length(v);
      vec2 n = v / max(r, 1e-5);
      float mv = dot(moved, n);
      float round_ = atan(v.y, v.x) / TAU;
      c += cover * turnedLight(q0, T, vec2(n.y, -n.x), r, round_, sqrt(near2 + mv * mv), fract(round_ + 1.0)) * smoothstep(0.0, 0.004, r);
    }
    if (laid > 0.0) {
      vec2 t = normalize(stroke.xy + vec2(1e-6));
      c = c * (1.0 - laid) + laid * turnedLight(q0, T, t, stroke.z / laid, dot(p, t) * 0.7, sqrt(near2), -1.0);
    }
    // A broken edge, a hair wide: it catches the lamp on one side and loses it on the other.
    float bevel = 0.007;
    float onEdge = clamp(0.5 + (gone + bevel) / pix, 0.0, 1.0);
    if (onEdge > 0.0) {
      vec2 n = normalize(max(abs(p) - plate + 0.018, vec2(1e-5))) * vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
      vec2 way = normalize(lamp.xy + vec2(1e-3));
      float catchs = smoothstep(-0.2, 1.0, dot(n, way)) * clamp(length(lamp.xy) / high * 1.4, 0.15, 1.0);
      c = mix(c, expose(metal * (0.05 + 0.26 * catchs * power.x)), onEdge);
    }
    if (body.z > 0.0) {
      vec2 foot = p - (lamp.xy / high) * body.y * 0.6;
      float soft = 0.02 + body.y * 0.9;
      float dark = orbit(foot, tool.x, tool.z + soft * 0.4, soft * 1.6);
      c *= 1.0 - 0.8 * dark * body.z * exp(-body.y * 5.0);
    }
    col = mix(col, c, rim);
    alpha = mix(alpha, 1.0, rim);
  }

  /* the cutter: a red cylinder on its orbit */
  if (body.z > 0.0) {
    float lowAt = body.y, topAt = body.y + body.x;
    vec2 p0 = p + T * lowAt, p1 = p + T * topAt;
    float a = tool.z;
    vec2 mid = (p0 + p1) * 0.5;
    float side = max(orbit(p0, tool.x, a, pix), orbit(mid, tool.x, a, pix));
    float top = orbit(p1, tool.x, a, pix);
    vec2 c = hub.xy + tool.x * vec2(cos(tool.y), sin(tool.y));
    vec2 v = p1 - c;
    float r = length(v) / a;
    vec2 aim = lamp.xy - c + T * high;                              // where on the drum the lamp shows
    vec2 way = aim / max(length(aim), 1e-3);
    float still = smoothstep(0.6, 0.15, tool.w);
    vec2 n0 = normalize(mid - c + vec2(1e-5));
    float turnTo = dot(n0, way);
    float gloss = smoothstep(0.72, 0.86, turnTo) * smoothstep(0.995, 0.93, turnTo);
    vec3 wall = tint * (0.05 + 0.5 * (0.5 + 0.5 * turnTo) * (0.5 + 0.5 * turnTo)) + vec3(0.5) * gloss * still;
    // Its top was turned as well: the same bow tie, in lacquer.
    vec2 n = v / max(length(v), 1e-5);
    vec2 up = p1 - T * (high - topAt) - lamp.xy - 1.5 * v / a;      // the top is very slightly domed
    vec2 X = lampB.xy;
    vec2 e = -2.0 * high * 0.17 * n;
    float bow = seen(vec2(dot(up, X), dot(up, vec2(-X.y, X.x))), vec2(dot(e, X), dot(e, vec2(-X.y, X.x))), vec2(0.05), lamp.zw);
    float ring = smoothstep(0.9, 0.94, r) * smoothstep(1.0, 0.97, r);
    float hollow = smoothstep(0.2, 0.17, r);
    vec3 cap = tint * mix(0.6, 0.1 + 1.35 * bow, still) + vec3(0.07) * bow * still;
    cap += (tint + 0.35) * ring * still * (0.1 + 1.3 * smoothstep(0.2, 1.0, dot(n, way)));
    cap = mix(cap, tint * (0.02 + 0.35 * smoothstep(-0.3, -1.0, dot(n, way)) * smoothstep(0.05, 0.19, r)), hollow * still);
    col = mix(col, expose(wall), side * body.z);
    col = mix(col, expose(cap), top * body.z);
    alpha = max(alpha, max(side, top) * body.z);
  }

  vec3 e = toSrgb(col / max(alpha, 1e-3)) + dither(gl_FragCoord.xy);
  o = vec4(e * alpha, alpha);
}`;

/** One stroke of the pad: a capsule that lays its own direction down, over whatever was there. */
const grainStrokeVert = `#version 300 es
in vec2 corner;
in vec4 seg;
in vec3 info;
uniform vec2 plate;
uniform float pad;
out vec2 at;
out vec4 line;
out vec3 note;
void main() {
  vec2 a = seg.xy, d = seg.zw - seg.xy;
  float l = max(length(d), 1e-5);
  vec2 t = d / l, n = vec2(-t.y, t.x);
  at = vec2(corner.x < 0.0 ? -pad : l + pad, corner.y * pad);
  line = vec4(t, l, 0.0);
  note = info;
  gl_Position = vec4((a + t * at.x + n * at.y) / plate, 0.0, 1.0);
}`;
const grainStrokeFrag = `#version 300 es
precision highp float;
in vec2 at;
in vec4 line;
in vec3 note;
uniform float pad, soft;
out vec4 o;
void main() {
  float past = max(max(-at.x, at.x - line.z), 0.0);
  float a = clamp((pad - length(vec2(past, at.y))) / soft, 0.0, 1.0);
  if (a <= 0.0) discard;
  // Turning from the direction of the segment before into its own, so a curve has no facets.
  vec2 t = mix(note.yz, line.xy, clamp(at.x / line.z, 0.0, 1.0));
  o = vec4(normalize(t + vec2(1e-6)), at.y + note.x, 1.0) * a;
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

/* ======================================================================== pieces/grain/setting */

/** Where everything sits on the plate. Units: a plate has an area of two. */
interface GrainSetting {
  /** Half extents of the plate. */
  half: [number, number];
  /** The turned disc: centre and radius. The cutter faces the plate from here. */
  hub: [number, number, number];
  /** Centre of the arcs in the letters: the same place, or further off when the disc stands in line with them. */
  turn: [number, number];
  /** Direction of the straight brushing, radians. */
  grain: number;
  /** Distance to the letters: x, y of the lower left corner, width, height in plate units. */
  field: [number, number, number, number];
  data: Float32Array;
  cols: number;
  rows: number;
  count: number;
}

const PAD = 20;

/** Every sensible way to break the text, fewest lines first. */
function ways(said: string, font: string, tall: boolean): TextBlock[] {
  const cjk = [...said].some(isCjk);
  const spec = { font, size: 100, tracking: cjk ? 0.02 : -0.012, leading: cjk ? 1.04 : 0.9, align: 'left' as const };
  const out = [layoutText(said, spec)];
  if (said.includes('\n')) return out;
  const whole = out[0].width;
  for (let n = 2; n <= 7; n++) for (const slack of [1.02, 1.18, 1.4]) {
    const b = layoutText(said, { ...spec, width: (whole / n) * slack });
    if (b.lines.length === n && b.lines.every((l) => l.w <= whole * 0.98)) { out.push(b); break; }
  }
  // A single word on a tall plate may be stacked.
  const g = graphemes(said.trim());
  if (tall && out.length === 1 && g.length > 3 && !/\s/.test(said.trim())) for (const per of [1, 2, 3, 4]) {
    if (per >= g.length) break;
    const rows: string[] = [];
    for (let i = 0; i < g.length; i += per) rows.push(g.slice(i, i + per).join(''));
    out.push(layoutText(rows.join('\n'), spec));
  }
  return out;
}

interface Ink { x: number; y: number; w: number; h: number }
/** What the letters really cover, which is not what the font reserves for them. */
function inkOf(b: TextBlock, font: string, line = -1): Ink | null {
  const ctx = measurer(font, b.size);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const g of b.glyphs) {
    if (line >= 0 && g.line !== line) continue;
    const m = ctx.measureText(g.ch);
    if (m.actualBoundingBoxRight + m.actualBoundingBoxLeft <= 0) continue;
    x0 = Math.min(x0, g.x - m.actualBoundingBoxLeft); x1 = Math.max(x1, g.x + m.actualBoundingBoxRight);
    y0 = Math.min(y0, g.y - m.actualBoundingBoxAscent); y1 = Math.max(y1, g.y + m.actualBoundingBoxDescent);
  }
  return x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/**
 * The letters carry arcs around the disc, the plate is brushed straight towards it. The two directions are square to
 * each other along the axis and close up away from it, so the disc keeps its distance from a tall block of text.
 */
function grainSetting(said: string, font: string, half: [number, number], disc: number): GrainSetting {
  const [a, b] = half;
  const least = Math.min(a, b);
  const R = disc * least;
  const edge = 0.17 * least;
  let best: { size: number; block: TextBlock; ink: Ink; below: boolean; k: number; dist: number } | null = null;
  for (const block of ways(said, font, b > a)) {
    const ink = inkOf(block, font);
    if (!ink) continue;
    for (const below of [false, true]) {
      const [A, B] = below ? [b, a] : [a, b];         // A runs along the axis from the word to the disc
      const [w, h] = below ? [ink.h, ink.w] : [ink.w, ink.h];
      let lo = 0, hi = (2 * B - edge * 1.6) / h;
      const need = (k: number) => Math.max(R * 1.42, (k * h) / 2 / (a > b * 1.15 ? 0.64 : 0.76));
      for (let i = 0; i < 24; i++) {
        const k = (lo + hi) / 2;
        if (w * k + need(k) + R + edge * 2 <= 2 * A) lo = k; else hi = k;
      }
      const size = lo * (below === b > a ? 1 : 0.86);
      if (!best || size > best.size * 1.02) best = { size, block, ink, below, k: lo, dist: need(lo) };
    }
  }
  /* Several lines: the disc is one more letter, as tall as they are, at the end of the line that has room for it. */
  const rim = 0.15 * least;
  let row: { block: TextBlock; ink: Ink; k: number; x: number; y: number; r: number } | null = null;
  for (const block of ways(said, font, b > a)) {
    const ink = inkOf(block, font);
    if (!ink || block.lines.length < 2) continue;
    block.lines.forEach((_, i) => {
      const l = inkOf(block, font, i);
      if (!l) return;
      const wide = Math.max(ink.w, l.x - ink.x + l.w + l.h * 1.16);
      const k = Math.min((2 * a - rim * 2) / wide, (2 * b - rim * 2) / ink.h), last = i === block.lines.length - 1;
      if (row && k * (last ? 1.08 : 1) <= row.k) return;
      // Room to spare goes between the word and the disc, which stays in line with the margin.
      const spare = Math.min((2 * a - rim * 2) / k - wide, l.h * 0.9) + wide;
      row = { block, ink, k, x: spare - l.h / 2, y: l.y - ink.y + l.h / 2, r: l.h / 2 };
    });
  }
  const line = row as { block: TextBlock; ink: Ink; k: number; x: number; y: number; r: number } | null;
  if (line && (!best || line.k > best.k * 0.92)) {
    const { k, ink } = line, w = ink.w * k, h = ink.h * k;
    const wide = Math.max(w, (line.x + line.r) * k), left = -wide / 2, top = h / 2;
    return {
      half, hub: [left + line.x * k, top - line.y * k, line.r * k], turn: [left + w + h * 0.9, 0], grain: 0,
      ...grainPlate(line.block, ink, font, k, left, top), count: line.block.glyphs.length,
    };
  }

  const below = best ? best.below : b > a;
  if (!best) return { half, hub: [0, 0, R], turn: [0, 0], grain: below ? Math.PI / 2 : 0, field: [9, 9, 1, 1], data: new Float32Array(4).fill(1), cols: 2, rows: 2, count: 0 };

  const { block, ink, k } = best;
  const w = ink.w * k, h = ink.h * k;
  // Any room to spare puts the disc further away: the arcs in the letters get flatter and the word reads better.
  const spare = 2 * (below ? b : a) - ((below ? h : w) + best.dist + R + edge * 2);
  const dist = best.dist + Math.max(0, Math.min(spare * (below ? 0.6 : 0.4), (below ? w : h) * 1.1 - best.dist));
  const along = (below ? h : w) + dist + R;
  // Word and disc share the plate; what is left over goes mostly between the disc and the edge it faces.
  const [A] = below ? [b] : [a];
  const lead = edge + (2 * A - along - edge * 2) * 0.5;
  const left = below ? -w / 2 : -a + lead;
  const top = below ? b - lead : h / 2;
  const hub: [number, number, number] = below ? [0, top - h - dist, R] : [left + w + dist, 0, R];

  return { half, hub, turn: [hub[0], hub[1]], grain: below ? Math.PI / 2 : 0, ...grainPlate(block, ink, font, k, left, top), count: block.glyphs.length };
}

/** The distance to the letters, for a block whose ink starts at left, top. */
function grainPlate(block: TextBlock, ink: Ink, font: string, k: number, left: number, top: number): Pick<GrainSetting, 'field' | 'data' | 'cols' | 'rows'> {
  const px = Math.min(1400 / ink.w, 860 / ink.h);     // pixels per unit of the measured block
  const cols = Math.ceil(ink.w * px) + PAD * 2, rows = Math.ceil(ink.h * px) + PAD * 2;
  const c = document.createElement('canvas');
  c.width = cols;
  c.height = rows;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.font = fontAt(font, block.size * px);
  for (const g of block.glyphs) ctx.fillText(g.ch, (g.x - ink.x) * px + PAD, (g.y - ink.y) * px + PAD);
  const rgba = ctx.getImageData(0, 0, cols, rows).data;
  const cover = new Uint8ClampedArray(cols * rows);
  for (let i = 0; i < cover.length; i++) cover[i] = rgba[i * 4 + 3];
  const data = distanceField({ data: cover, width: cols, height: rows });
  const unit = k / px;
  // The close-up magnifies this field ten times: take the steps of the bitmap out of it.
  for (const step of [1, cols, 1, cols]) {
    let before = data[0];
    for (let i = step; i < data.length - step; i++) {
      const was = data[i];
      data[i] = ((step === 1 ? before : data[i - step]) + was * 2 + data[i + step]) / 4;
      before = was;
    }
  }
  for (let i = 0; i < data.length; i++) data[i] *= unit;
  return { data, cols, rows, field: [left - PAD * unit, top - ink.h * k - PAD * unit, cols * unit, rows * unit] };
}

/* =========================================================================== pieces/grain/hand */

const GRAIN_DT = 1 / 120;
const GRAIN_STROKES = 4800;

/** Where the hand has the lamp, and the pad. Lamp in plate units from the point straight above the camera's gaze. */
interface GrainHand {
  taken: boolean;
  x: number; y: number; vx: number; vy: number;
  /** The pad: place on the plate, speed, height above it (1 = away), strokes laid so far. */
  px: number; py: number; pvx: number; pvy: number; up: number; down: boolean;
  strokes: number; lane: number;
}

interface GrainRig {
  /** The lamp as the score has it. */
  script(t: number): readonly [number, number];
  /** Pointer to lamp, and pointer to a place on the plate. */
  lamp(x: number, y: number): readonly [number, number];
  place(x: number, y: number, t: number): readonly [number, number];
  brush(): boolean;
}

/** Every stroke ever laid, as segments: from x, y to x, y, lane. Refilled with the same numbers when time is replayed. */
const grainLedger = () => new Float32Array(GRAIN_STROKES * 5);

function grainHands(rig: GrainRig, ledger: Float32Array): SimSpec<GrainHand> {
  /** The pad follows the hand closely; let go, it runs on for a moment and lifts. */
  const sweep = (s: GrainHand, t: number, f: Touch) => {
    const dt = GRAIN_DT;
    const [hx, hy] = rig.place(f.x, f.y, t);
    if (f.down && !s.down) {
      s.px = hx; s.py = hy; s.pvx = s.pvy = 0;
      s.lane = ((s.lane * 7 + 3) % 11) + 1;
    }
    s.down = f.down;
    const fromX = s.px, fromY = s.py;
    if (f.down) {
      s.pvx += ((hx - s.px) * 900 - s.pvx * 54) * dt;
      s.pvy += ((hy - s.py) * 900 - s.pvy * 54) * dt;
    } else {
      const drag = Math.exp(-3.2 * dt);
      s.pvx *= drag;
      s.pvy *= drag;
    }
    s.px += s.pvx * dt;
    s.py += s.pvy * dt;
    const speed = Math.hypot(s.pvx, s.pvy);
    s.up = clamp(s.up + (f.down ? -14 : speed > 0.5 ? 1.4 : 5) * dt);
    const step = Math.hypot(s.px - fromX, s.py - fromY);
    if (s.up < 0.12 && step > 1e-5 && s.strokes < GRAIN_STROKES) ledger.set([fromX, fromY, s.px, s.py, s.lane * 0.137], s.strokes++ * 5);
  };
  return {
    dt: GRAIN_DT,
    every: 60,
    init: () => ({ taken: false, x: 0, y: 0, vx: 0, vy: 0, px: 0, py: 0, pvx: 0, pvy: 0, up: 1, down: false, strokes: 0, lane: 0 }),
    clone: (s) => ({ ...s }),
    advance(s, t, input) {
      const f = input.at(t);
      const dt = GRAIN_DT;
      if (!s.taken) {
        if (!f.down) return;
        s.taken = true;
        [s.x, s.y] = rig.script(t);
        const [a, b] = rig.script(t - dt);
        s.vx = (s.x - a) / dt;
        s.vy = (s.y - b) / dt;
      }
      if (rig.brush()) {
        [s.x, s.y] = rig.script(t + dt);
        s.vx = s.vy = 0;
        return sweep(s, t, f);
      }
      const held = f.down;
      const [gx, gy] = held ? rig.lamp(f.x, f.y) : rig.script(t);
      // A lamp on a long boom: it follows a hand closely, and drifts home slowly, a little past and back.
      const k = held ? 420 : 9, c = held ? 34 : 2.9;
      s.vx += ((gx - s.x) * k - s.vx * c) * dt;
      s.vy += ((gy - s.y) * k - s.vy * c) * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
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

/* ================================================================================ pieces/grain */

/**
 * Grain: one flat aluminium plate. Nothing is printed on it and nothing is cut into it: inside the letters it was
 * turned on a lathe, outside it was brushed straight. The word is only there when the light comes from the right side.
 * On the way out a cutter faces the whole plate from the centre, and there is one grain again.
 */
const params = {
  text: text('NO INK', '文字', { max: 40, multiline: true, hint: '可換行；直幅會自動疊成幾行' }),
  font: font('900 "Avenir Next Condensed", "Roboto Condensed", "Arial Narrow", "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  hand: pick('brush', '拖曳時', { brush: '刷金屬', lamp: '移動燈' }, { hint: '刷金屬：紋路順著筆畫走；移動燈：反光跟著手走' }),
  depth: num(0.5, '刮痕深度', { min: 0.05, max: 1, hint: '淺：接近緞面；深：每一條都看得見' }),
  scale: num(1, '刮痕粗細', { min: 0.5, max: 2.5, step: 0.05, unit: '×' }),
  spread: num(0.5, '反光寬度', { min: 0.15, max: 1, hint: '垂直紋路方向散開多遠；越小，明暗切換越快' }),
  wave: num(0.4, '板面起伏', { min: 0, max: 1.5, hint: '0 = 研磨平台般的平面，1 = 薄鋁板' }),
  box: num(1, '柔光箱大小', { min: 0.4, max: 1.8, step: 0.05, unit: '×' }),
  exposure: num(1, '曝光', { min: 0.4, max: 2, step: 0.05, unit: '×' }),
  feed: num(0.2, '每圈進刀', { min: 0.1, max: 0.32, hint: '退場時銑刀每轉一圈往外走多遠；越小，圈數越多' }),
  metal: color('#e9ebec', '金屬顏色', { hint: '鋁、黃銅、鈦都只差在這個顏色' }),
  tool: color('#f0240a', '刀具顏色'),
  ground: color('#0a0a0a', '桌面顏色', { clear: true, hint: '選透明時只留鋁板和影子' }),
};

function score(): Score {
  const wide = 1.62, cutIn = 1.76, flip = 3.12, hold = 5.65;
  const touch = hold + 0.42, off = hold + 1.36, end = hold + 1.85;
  return {
    tracks: {
      zoom: { label: '推近', count: 1, keys: [
        { t: 0, v: 1, e: 'linear' }, { t: 1.06, v: 0.94, e: [0.72, 0, 0.16, 1] }, { t: wide, v: -0.025, e: curves.swing }, { t: cutIn + 0.1, v: 0, e: 'linear' },
        { t: hold, v: 0.014, e: 'linear' }, { t: off - 0.34, v: 0, e: [0.8, 0, 0.34, 1] }, { t: end, v: 1 },
      ] },
      travel: { label: '鏡頭位移', count: 1, keys: [
        { t: 0, v: 0, e: [0.45, 0.02, 0.62, 0.8] }, { t: 1.06, v: 0.42, e: [0.4, 0.35, 0.3, 1] }, { t: wide, v: 1, e: 'hold' },
        { t: touch + 0.42, v: 1, e: [0.6, 0, 0.2, 1] }, { t: off + 0.28, v: 0, e: 'hold' },
      ] },
      tilt: { label: '鏡頭俯角', count: 1, unit: '°', keys: [
        { t: 0, v: 34, e: 'linear' }, { t: 1.06, v: 30, e: curves.swing }, { t: wide + 0.1, v: 15, e: 'linear' }, { t: hold, v: 12, e: 'linear' }, { t: touch + 0.42, v: 12, e: curves.swing }, { t: end, v: 34 },
      ] },
      around: { label: '主燈方位', count: 1, unit: '°', keys: [
        { t: 0, v: -34, e: 'linear' }, { t: 0.3, v: -4, e: [0.4, 0.15, 0.5, 0.95] }, { t: 0.86, v: 70, e: 'linear' }, { t: 1.06, v: 78, e: curves.swing }, { t: wide, v: 90, e: 'linear' }, { t: flip, v: 87, e: [0.5, 0, 0.3, 1] },
        { t: flip + 0.44, v: -13, e: curves.swing }, { t: flip + 0.86, v: 5, e: 'linear' }, { t: hold, v: -7, e: 'linear' }, { t: off, v: -7, e: [0.5, 0, 0.8, 0.8] }, { t: end, v: -34 },
      ] },
      reach: { label: '主燈距離', count: 1, keys: [
        { t: 0, v: 1.45, e: 'linear' }, { t: 1.02, v: 1.4, e: curves.swing }, { t: wide, v: 0.04, e: 'linear' }, { t: cutIn, v: 0, e: [0.4, 0, 0.6, 1] },
        { t: cutIn + 0.16, v: -0.2, e: [0.56, 0, 0.3, 1] }, { t: cutIn + 0.62, v: 2.24, e: curves.swing }, { t: cutIn + 1.0, v: 2, e: 'linear' },
        { t: flip, v: 1.94, e: curves.swing }, { t: flip + 0.5, v: 2, e: curves.swing }, { t: flip + 0.9, v: 2.08, e: 'linear' }, { t: hold, v: 2.17, e: 'linear' }, { t: end, v: 1.45 },
      ] },
      bar: { label: '燈管掃過', count: 1, keys: [{ t: 1.16, v: -1.3, e: [0.3, 0.1, 0.62, 0.86] }, { t: cutIn + 0.3, v: 1.15 }] },
      cutter: { label: '銑刀', count: 1, keys: [
        { t: hold - 0.02, v: -1, e: [0.2, 0.6, 0.3, 1] }, { t: touch - 0.08, v: 0, e: 'hold' }, { t: touch, v: 0, e: [0.42, 0.06, 0.72, 0.8] }, { t: off, v: 1 },
      ] },
    },
    marks: [{ t: cutIn + 0.16, label: '甩燈' }, { t: flip, label: '反相' }, { t: touch, label: '下刀' }, { t: off, label: '同一塊金屬' }],
    hold,
    end,
  };
}

const TILE = 0.17;          // tangent of half the angle seen along the longer side: about 100 mm
const MACRO = Math.log(12.5);
const SHUTTER = 1 / 72;    // a crisp third of a frame at 24 a second
const HIGH = 2.3;           // how far up the lamps hang

interface Camera { eye: number[]; axes: Float32Array; dist: number; gaze: [number, number]; tilt: number }
const blank = (): Camera => ({ eye: [0, 0, 1], axes: new Float32Array(9), dist: 1, gaze: [0, 0], tilt: 0 });

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const metal = g.program(quadVert, grainFrag);
  const pad = g.program(grainStrokeVert, grainStrokeFrag);

  let scratches: Tex | null = null;
  let letters: Tex | null = null;
  let set: GrainSetting = grainSetting('', 'sans-serif', [1, 0.5], 0.4);
  const lens = [TILE, TILE];
  let far = 6;

  const ledger = grainLedger();
  let laid: Target | null = null;
  let drawn = 0;              // strokes already in the texture
  let last = 0;               // the clock of the last frame
  const segs = new Float32Array(GRAIN_STROKES * 4), infos = new Float32Array(GRAIN_STROKES * 3);
  const capsule = g.mesh({
    corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) }, seg: { size: 4, data: segs, instanced: true }, info: { size: 3, data: infos, instanced: true },
  }, ['corner', 'seg', 'info'], new Uint16Array([0, 1, 2, 2, 1, 3]));

  const upload = (data: Float32Array | Uint8Array, width: number, height: number, channels: 1 | 2, old: Tex | null, repeat: boolean) => {
    if (old) gl.deleteTexture(old.tex);
    return g.texture({ data, width, height, channels }, repeat ? { repeat: true, mipmap: true } : {});
  };

  /** The plate takes the shape of the stage and leaves an even strip of table around it. */
  function arrange() {
    const o = host.opts;
    const A = clamp(host.width / host.height, 0.3, 3.6);
    lens[0] = A >= 1 ? TILE : TILE * A;
    lens[1] = A >= 1 ? TILE / A : TILE;
    const strip = 0.085 * Math.min(A, 1);
    const shape = (A - strip) / (1 - strip) / Math.cos(0.22);
    const half: [number, number] = [Math.sqrt(0.5 * shape), Math.sqrt(0.5 / shape)];
    far = (half[0] / (1 - strip / A) / lens[0]) * 1.03;
    set = grainSetting(o.text, o.font, half, 0.37);
    letters = upload(set.data, set.cols, set.rows, 1, letters, false);
    drawn = -1;
  }

  /* ---- everything below is a function of time ---- */
  function camera(t: number, out: Camera): Camera {
    const s = host.score;
    const zoom = at(s, 'zoom', t), go = at(s, 'travel', t);
    const near = clamp(zoom);
    out.dist = far * Math.exp(-MACRO * zoom);
    const [hx, hy, hr] = set.hub;
    // It starts a little off the centre of the turning, and the plate is never dead centre either.
    const ax = Math.cos(set.grain), ay = Math.sin(set.grain);
    const from = [hx - ax * hr * 0.16 - ay * hr * 0.1, hy - ay * hr * 0.16 + ax * hr * 0.1];
    out.gaze[0] = mix(from[0], 0, go) + near * 0.0016 * noise1(t * 1.7, 3);
    out.gaze[1] = mix(from[1], 0, go) + near * 0.0016 * noise1(t * 1.7, 4);
    const tilt = (at(s, 'tilt', t) * Math.PI) / 180;
    const yaw = 0.1 * noise1(t * 0.23, 5) + near * 0.42;
    const roll = near * -0.3;
    out.tilt = tilt;
    const st = Math.sin(tilt), ct = Math.cos(tilt);
    const e = [Math.sin(yaw) * st, -Math.cos(yaw) * st, ct];
    const f = [-e[0], -e[1], -e[2]];
    const up = [Math.sin(roll), Math.cos(roll), 0];
    let r = [f[1] * up[2] - f[2] * up[1], f[2] * up[0] - f[0] * up[2], f[0] * up[1] - f[1] * up[0]];
    const l = Math.hypot(r[0], r[1], r[2]);
    r = r.map((v) => v / l);
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    out.eye[0] = out.gaze[0] + e[0] * out.dist;
    out.eye[1] = out.gaze[1] + e[1] * out.dist;
    out.eye[2] = e[2] * out.dist;
    out.axes.set([...r, ...u, ...f]);
    return out;
  }
  /** Lamp from the point where the camera would see it mirrored. */
  function lampAt(t: number): [number, number] {
    const a = set.grain + (at(host.score, 'around', t) * Math.PI) / 180, d = at(host.score, 'reach', t);
    return [Math.cos(a) * d, Math.sin(a) * d];
  }
  const lookout = blank();
  function place(x: number, y: number, t: number): [number, number] {
    const c = camera(t, lookout), m = c.axes;
    const a = (x * 2 - 1) * lens[0], b = (1 - y * 2) * lens[1];
    const d = [0, 1, 2].map((i) => m[i] * a + m[3 + i] * b + m[6 + i]);
    const k = -c.eye[2] / Math.min(d[2], -0.02);
    return [c.eye[0] + d[0] * k, c.eye[1] + d[1] * k];
  }

  const during = (t: number) => Math.min(t, host.score.hold);
  const padSize = () => 0.17 * Math.min(set.half[0], set.half[1]);
  const sim = new Sim<GrainHand>(grainHands({
    script: (t) => lampAt(during(t)),
    lamp: (x, y) => [(x - 0.5) * 4.6 * Math.max(1, lens[0] / lens[1] * 0.6), (0.5 - y) * 4.6 * Math.max(1, lens[1] / lens[0] * 0.6)],
    place: (x, y, t) => place(x, y, during(t)),
    brush: () => host.opts.hand === 'brush',
  }, ledger), host.input);

  /** Lay the strokes made since the last frame into the direction map. */
  function polish(n: number) {
    if (!laid) laid = g.target(8, 8, { float: true });
    const long = 640;
    const [a, b] = set.half;
    g.resize(laid, Math.round(a > b ? long : (long * a) / b), Math.round(a > b ? (long * b) / a : long));
    if (drawn < 0 || drawn > n) { g.begin(laid); drawn = 0; }
    if (n === drawn) return;
    const k = n - drawn;
    for (let i = 0; i < k; i++) {
      const j = (drawn + i) * 5;
      segs.set(ledger.subarray(j, j + 4), i * 4);
      const joined = j > 0 && ledger[j - 1] === ledger[j + 4] ? j - 5 : j;
      const dx = ledger[joined + 2] - ledger[joined], dy = ledger[joined + 3] - ledger[joined + 1], l = Math.hypot(dx, dy) || 1;
      infos[i * 3] = ledger[j + 4];
      infos[i * 3 + 1] = dx / l;
      infos[i * 3 + 2] = dy / l;
    }
    capsule.update('seg', segs.subarray(0, k * 4));
    capsule.update('info', infos.subarray(0, k * 3));
    g.begin(laid, null);
    g.blend('over');
    pad.use({ plate: set.half, pad: padSize(), soft: padSize() * 0.16 });
    g.draw(capsule, undefined, k);
    g.blend('off');
    drawn = n;
  }

  const now = blank(), then = blank();
  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (!scratches || changed.has('seed')) scratches = upload(grainScratches(o.seed), GRAIN_COLS, GRAIN_ROWS, 2, scratches, true);
      if (!letters || ['*', 'size', 'font', 'text'].some((k) => changed.has(k))) arrange();
      sim.forget(0);
      drawn = -1;
      return Math.max(1, set.count);
    },
    onInput(t) {
      sim.forget(t);
      if (t < last - 1e-3) drawn = -1;
    },
    draw({ t, clock }) {
      const { opts: o, score: s } = host;
      last = clock;
      const W = g.canvas.width;
      const leaving = t === clock && t > s.hold;
      const cap = leaving ? s.end : s.hold;
      const open = SHUTTER;
      const cam = camera(t, now);
      camera(Math.min(t + open / 2, cap), then);

      /* lamp */
      const touched = !leaving && host.input.touches.length > 0;
      const hand = touched ? sim.at(clock) : null;
      let L = lampAt(t);
      let V = lampAt(Math.min(t + open / 2, cap));
      V = [(V[0] - L[0]) * 2, (V[1] - L[1]) * 2];
      if (hand?.taken) {
        const lead = clock - Math.floor(clock / GRAIN_DT + 1e-6) * GRAIN_DT;
        L = [hand.x + hand.vx * lead, hand.y + hand.vy * lead];
        V = [hand.vx * open, hand.vy * open];
      }
      // Where the camera's own line of sight goes after the plate: the lamp is counted from there.
      const e = cam.eye, gaze = cam.gaze;
      const mirror = [gaze[0] - ((e[0] - gaze[0]) / e[2]) * HIGH, gaze[1] - ((e[1] - gaze[1]) / e[2]) * HIGH];
      const reach = Math.hypot(L[0], L[1]);
      const home = set.grain;
      // The box turns to face the plate; straight overhead there is no such thing as facing, so it eases into square.
      const axis = reach > 1e-3 ? Math.atan2(L[1], L[0]) : home;
      const X = [Math.cos(axis), Math.sin(axis)];
      const size = o.box;
      // A long box: broadside when it lights the letters, end on when it lights the plate around them.
      const facing = clamp((reach - 0.24) / 1.12);
      const halfLamp = [mix(10, 0.6, facing) * size, mix(10, 1.6 + 0.32 * Math.cos(axis - home) ** 2, facing) * size];

      /* cutter */
      const v = at(s, 'cutter', t), ahead = at(s, 'cutter', Math.min(t + open / 2, cap));
      const R0 = set.hub[2];
      const away = set.grain ? -Math.PI / 2 : 0;
      const outer = Math.hypot(Math.abs(set.hub[0]) + set.half[0], Math.abs(set.hub[1]) + set.half[1]) + o.feed;
      const turns = (q: number) => Math.max(0, q) * ((outer - R0) / o.feed);
      const radius = v >= 0 ? R0 + turns(v) * o.feed : R0 + -v * (outer * 0.9);
      const a = o.feed * 0.56;
      const turned = turns(v) * Math.PI * 2;
      const arc = Math.min(5.6, Math.max(0, (turns(ahead) - turns(v)) * Math.PI * 4));
      let tool = [radius, away + turned, a, arc];
      let body = [0.13, v < 0 ? 0.16 * Math.min(1, -v * 2.4) : 0, leaving && v > -1 && v < 1 ? 1 : 0];

      const brushing = o.hand === 'brush' && !!hand?.taken;
      if (brushing) {
        polish(hand!.strokes);
        const x = hand!.px - set.hub[0], y = hand!.py - set.hub[1];
        tool = [Math.hypot(x, y), Math.atan2(y, x), padSize(), 0];
        body = [0.09, hand!.up * 0.3, 1 - clamp(hand!.up * 1.25 - 0.25)];
      }

      const zoom = clamp(at(s, 'zoom', t));
      const wave = o.wave * 0.02;
      const rest = 0.34 * o.spread;
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      g.begin(null);
      metal.use({
        eye: cam.eye, eyeB: then.eye, axes: cam.axes, axesB: then.axes, lens,
        focus: [cam.dist, 0.016 * zoom * zoom, (2 * lens[0] * cam.dist) / W, o.exposure],
        plate: set.half, thick: 0.045, hub: set.hub, turn: set.turn, dir: [Math.cos(set.grain), Math.sin(set.grain)],
        letters: letters!, field: set.field, scratches: scratches!,
        cut: [0.46 * o.depth, o.scale, rest, 0.02],
        wave: [wave, o.seed * 1.7, o.seed * 2.9 + 1, o.seed * 4.1 + 2],
        lamp: [mirror[0] + L[0], mirror[1] + L[1], halfLamp[0], halfLamp[1]],
        lampB: [X[0], X[1], Math.abs(V[0] * X[0] + V[1] * X[1]) * 0.3, Math.abs(V[1] * X[0] - V[0] * X[1]) * 0.3],
        strip: [mirror[0] - 1.6, mirror[1] - 2.6, 2.2, 1.1], power: [9.6 * mix(0.18, 1, facing * facing), 0.07, 0.003, 1 - facing], high: HIGH,
        bar: [mirror[0] + at(s, 'bar', t) * set.half[0], mirror[1], 0.42 * set.half[0]],
        metal: linear(o.metal).slice(0, 3), base: linear(o.ground).slice(0, 3), tint: linear(o.tool).slice(0, 3), solid: rgba(o.ground)[3] < 0.5 ? 0 : 1,
        tool, pass: [leaving && v > 0 ? turned + 1e-3 : 0, R0, o.feed, away], body,
        strokes: laid ?? scratches!, brushed: brushing ? 1 : 0,
      });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

const grain = define({
  id: 'grain',
  params,
  score,
  mount,
  poster: 0.98,
  ratio: 0.4545,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3.4,
  say: (o) => o.text,
});

export type GrainOptions = NonNullable<Parameters<typeof grain>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { grain };
