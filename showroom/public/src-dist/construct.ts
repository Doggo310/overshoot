/**
 * 作圖  Construct
 * 標誌不是畫的，是切的：圓和直線一刀刀切進去又抽走，剩下的就是它。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { construct } from './construct';
 *   const piece = construct('#stage', {
 *     mark: 'M63.379 62L33.871 32.493A51 51 0 0 0 37.189 -1L15.117 -1A30 30 0 0 1 17.227 15.848L-7.393 -8.772A30 30 0 1 0 -53.497 -19.171A51 51 0 0 0 20.366 50.1L32.266 62ZM5.418 35.152A30 30 0 0 1 -36.53 -6.796ZM-38.17 -39.548A14 14 0 1 1 -18.83 -20.209Z',
 *   });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 construct.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={construct} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.6:1。
 * 字體　`font` 只寫字重與字體名稱，不寫字級。字體要由頁面載入，沒載入就用系統字體。
 * 環境　只用 Canvas 2D 與 DOM，不需要 WebGL。
 * 手勢　拖曳與輕點會錄進時間軸，循環時回到示範動作；手指直向滑動仍是捲動頁面。不要互動就設 interactive: false。
 * 無障礙　系統開了「減少動態效果」時不自動播放，停在代表畫面；程式呼叫 play() 仍然會播。
 *
 * 方法　play() pause() replay() seek(秒) set({ 選項 }) destroy()　seek(秒, true) 會立刻畫完才返回
 * 讀取　time duration playing score failed why　rate 可寫　await piece.ready 等到字體與第一格就緒
 * 事件　piece.on('end', fn) 會傳回取消用的函式：ready play pause tick loop end take change fail recover
 * 輸出　ghost(秒) 取一格，capture({ width, height, fps }, 每格呼叫) 逐格輸出
 * 時間　傳 score: { tracks: { 軌道: { keys: [{ t: 秒, v: 值, e: 曲線 }] } } } 改節奏；曲線是 [x1, y1, x2, y2]、{ spring: [次數, 阻尼] }、'linear' 或 'hold'
 * 軌道　first 第一刀、beat 下刀、cut 大刀、nick 細部、last 最後一刀、open 抽刀、camera 鏡頭、through 穿過去
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 貼 SVG 路徑或整段 <svg> 就能換成自己的標誌；群組、位移旋轉、圓形和矩形都讀得懂，外框線（stroke）不算。
 * · 切的位置是從外形算出來的：弧線找出它的圓，直邊找出它的線，再挑出最少最大的幾刀。圓和直線組成的標誌最乾脆，五到十刀就完成。
 * · 形狀太細碎時，剩下的由最後一刀整片修齊；停住的畫面一律是原本的向量，邊緣不會走樣。
 * · 有洞就從洞裡穿過去，沒有洞就穿過最寬的縫；穿過去後正好是第一格，循環間隔設 0 最緊湊。
 *
 * 選項
 *   mark         文字                                            標誌：貼上 SVG 路徑，或整段 <svg>
 *                'M63.379 62L33.871 32.493A51 51 0 0 0 37.189 -1L15.117 -1A30 30 0 0 1 17.227 15.848L-7.393 -8.772A30 30 0 1 0 -53.497 -19.171A51 51 0 0 0 20.366 50.1L32.266 62ZM5.418 35.152A30 30 0 0 1 -36.53 -6.796ZM-38.17 -39.548A14 14 0 1 1 -18.83 -20.209Z'
 *   text         ''                    文字，最多 30 字          改用文字：填了就用這幾個字的外形，不用上面的標誌
 *   font         字重與字體名稱                                  字體：只用在文字
 *                '900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   size         1                     0.4–1.3 ×                 大小：完成時標誌佔畫面多少
 *   cuts         16                    2–32 刀                   最多幾刀：刀數不夠時，剩下的由最後一刀整片修齊
 *   open         2.1                   1–4 ×                     開場放大：開場離得多近，之後邊切邊退
 *   turn         -40                   -90–90 °                  鏡頭轉角：從這個角度轉正
 *   pace         1                     0.6–1.8 ×                 節奏：刀與刀之間隔多久
 *   dwell        0.14                  0–0.35 秒                 停刀：每一刀切到底之後停多久才抽走
 *   weight       0.5                   0–1                       重量：到位時衝過頭多少，拖曳放開時也一樣
 *   ground       '#f4f4f2'             顏色或 'transparent'      底色
 *   ink          '#0a0a0a'             顏色                      標誌顏色
 *   cutter       '#f0240a'             顏色                      刀的顏色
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

/* ======================================================================= pieces/construct/path */

/**
 * SVG path data, read into the two things an outline is made of: straight pieces and cubic curves.
 * Every other command (H V S Q T A) is one of these in disguise.
 */
type ConstructSeg = number[]; // [x0, y0, x1, y1] or [x0, y0, ax, ay, bx, by, x1, y1]
type ConstructMatrix = readonly [number, number, number, number, number, number];
interface ConstructShape {
  /** Closed contours. */
  loops: ConstructSeg[][];
  rule: CanvasFillRule;
}

const constructSame: ConstructMatrix = [1, 0, 0, 1, 0, 0];
const constructTimes = (a: ConstructMatrix, b: ConstructMatrix): ConstructMatrix => [
  a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
  a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
  a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
];

/** Path data to contours. Stops at the first thing it cannot read, like a browser does. */
function constructPath(d: string): ConstructSeg[][] {
  const loops: ConstructSeg[][] = [];
  let loop: ConstructSeg[] = [];
  let i = 0;
  let x = 0, y = 0, sx = 0, sy = 0; // the pen, and where this contour began
  let hx = 0, hy = 0; // the last handle, for S and T
  let last = '';
  const skip = () => { while (i < d.length && /[\s,]/.test(d[i])) i++; };
  const num = (): number => {
    skip();
    const m = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(d.slice(i, i + 40));
    if (!m) return NaN;
    i += m[0].length;
    return Number(m[0]);
  };
  /** The flags of an arc may be written without any space after them. */
  const bit = (): number => { skip(); const c = d[i]; if (c !== '0' && c !== '1') return NaN; i++; return Number(c); };
  const line = (x1: number, y1: number) => {
    if (Math.hypot(x1 - x, y1 - y) > 1e-9) loop.push([x, y, x1, y1]);
    x = x1; y = y1;
  };
  const cubic = (ax: number, ay: number, bx: number, by: number, x1: number, y1: number) => {
    loop.push([x, y, ax, ay, bx, by, x1, y1]);
    x = x1; y = y1;
  };
  const shut = () => { line(sx, sy); if (loop.length) loops.push(loop); loop = []; x = sx; y = sy; };

  for (;;) {
    skip();
    if (i >= d.length) break;
    let c = d[i];
    if (/[a-zA-Z]/.test(c)) i++;
    else if (last && !/[zZ]/.test(last)) c = last === 'M' ? 'L' : last === 'm' ? 'l' : last; // repeated without its letter
    else break;
    if (!last && !/[mM]/.test(c)) break;
    const C = c.toUpperCase(), rel = c !== C;
    const ox = rel ? x : 0, oy = rel ? y : 0;
    if (C === 'Z') { shut(); last = c; continue; }
    const want = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 }[C];
    if (!want) break;
    const v: number[] = [];
    for (let k = 0; k < want; k++) v.push(C === 'A' && (k === 3 || k === 4) ? bit() : num());
    if (v.some((n) => !Number.isFinite(n))) break;
    const smoothC = /[cCsS]/.test(last), smoothQ = /[qQtT]/.test(last);
    if (C === 'M') { shut(); x = sx = v[0] + ox; y = sy = v[1] + oy; }
    else if (C === 'L') line(v[0] + ox, v[1] + oy);
    else if (C === 'H') line(v[0] + ox, y);
    else if (C === 'V') line(x, v[0] + oy);
    else if (C === 'C' || C === 'S') {
      const [ax, ay] = C === 'C' ? [v[0] + ox, v[1] + oy] : smoothC ? [2 * x - hx, 2 * y - hy] : [x, y];
      const k = C === 'C' ? 2 : 0;
      hx = v[k] + ox; hy = v[k + 1] + oy;
      cubic(ax, ay, hx, hy, v[k + 2] + ox, v[k + 3] + oy);
    } else if (C === 'Q' || C === 'T') {
      const [qx, qy] = C === 'Q' ? [v[0] + ox, v[1] + oy] : smoothQ ? [2 * x - hx, 2 * y - hy] : [x, y];
      const k = C === 'Q' ? 2 : 0, x1 = v[k] + ox, y1 = v[k + 1] + oy;
      hx = qx; hy = qy;
      cubic(x + (qx - x) * 2 / 3, y + (qy - y) * 2 / 3, x1 + (qx - x1) * 2 / 3, y1 + (qy - y1) * 2 / 3, x1, y1);
    } else constructArc(x, y, v, v[5] + ox, v[6] + oy, cubic, line);
    last = c;
  }
  shut();
  return loops;
}

/** An elliptical arc from its end points (SVG 1.1, F.6.5), in cubics of an eighth of a turn at most. */
function constructArc(
  x0: number, y0: number, v: number[], x1: number, y1: number,
  cubic: (ax: number, ay: number, bx: number, by: number, x: number, y: number) => void, line: (x: number, y: number) => void,
) {
  let rx = Math.abs(v[0]), ry = Math.abs(v[1]);
  if (Math.hypot(x1 - x0, y1 - y0) < 1e-9) return;
  if (!rx || !ry) return line(x1, y1);
  const f = (v[2] * Math.PI) / 180, c = Math.cos(f), s = Math.sin(f);
  const mx = (x0 - x1) / 2, my = (y0 - y1) / 2;
  const px = c * mx + s * my, py = -s * mx + c * my;
  const big = (px / rx) ** 2 + (py / ry) ** 2;
  if (big > 1) { rx *= Math.sqrt(big); ry *= Math.sqrt(big); }
  const a = (rx * ry) ** 2, b = (rx * py) ** 2 + (ry * px) ** 2;
  const k = (v[3] === v[4] ? -1 : 1) * Math.sqrt(Math.max(0, (a - b) / b));
  const qx = (k * rx * py) / ry, qy = (-k * ry * px) / rx;
  const cx = c * qx - s * qy + (x0 + x1) / 2, cy = s * qx + c * qy + (y0 + y1) / 2;
  const from = Math.atan2((py - qy) / ry, (px - qx) / rx);
  let turn = Math.atan2((-py - qy) / ry, (-px - qx) / rx) - from;
  if (v[4] && turn < 0) turn += Math.PI * 2;
  if (!v[4] && turn > 0) turn -= Math.PI * 2;
  const n = Math.max(1, Math.ceil(Math.abs(turn) / (Math.PI / 4) - 1e-6)), h = (4 / 3) * Math.tan(turn / n / 4);
  const at = (ex: number, ey: number): [number, number] => [cx + c * rx * ex - s * ry * ey, cy + s * rx * ex + c * ry * ey];
  for (let i = 0; i < n; i++) {
    const p = from + (turn * i) / n, q = from + (turn * (i + 1)) / n;
    const end: [number, number] = i === n - 1 ? [x1, y1] : at(Math.cos(q), Math.sin(q));
    cubic(...at(Math.cos(p) - h * Math.sin(p), Math.sin(p) + h * Math.cos(p)), ...at(Math.cos(q) + h * Math.sin(q), Math.sin(q) - h * Math.cos(q)), ...end);
  }
}

function constructTransform(s: string | null): ConstructMatrix {
  let m: ConstructMatrix = constructSame;
  for (const [, name, inner] of (s ?? '').matchAll(/(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g)) {
    const v = (inner.match(/[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g) ?? []).map(Number);
    const a = ((v[0] ?? 0) * Math.PI) / 180, c = Math.cos(a), t = Math.sin(a);
    if (name === 'matrix' && v.length === 6) m = constructTimes(m, v as unknown as ConstructMatrix);
    else if (name === 'translate') m = constructTimes(m, [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0]);
    else if (name === 'scale') m = constructTimes(m, [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0]);
    else if (name === 'rotate') { const x = v[1] ?? 0, y = v[2] ?? 0; m = constructTimes(m, [c, t, -t, c, x - c * x + t * y, y - t * x - c * y]); }
    else if (name === 'skewX') m = constructTimes(m, [1, 0, Math.tan(a), 1, 0, 0]);
    else if (name === 'skewY') m = constructTimes(m, [1, Math.tan(a), 0, 1, 0, 0]);
  }
  return m;
}

/** Path data, or a small SVG file with its shapes and transforms. Null when there is nothing to fill. */
function constructRead(source: string): ConstructShape | null {
  const s = source.trim();
  if (!s.startsWith('<')) {
    const loops = constructPath(s);
    return loops.length ? { loops, rule: 'nonzero' } : null;
  }
  const root = new DOMParser().parseFromString(s, 'image/svg+xml').documentElement;
  if (root.querySelector('parsererror') || root.nodeName === 'parsererror') return null;
  const loops: ConstructSeg[][] = [];
  let rule: CanvasFillRule = 'nonzero';
  const own = (e: Element, name: string) => new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*([^;]+)`).exec(e.getAttribute('style') ?? '')?.[1].trim() ?? e.getAttribute(name);
  const walk = (e: Element, up: ConstructMatrix, upFill: string | null, upRule: string | null) => {
    if (/^(defs|clipPath|mask|symbol|pattern|title|desc|style|metadata)$/.test(e.localName)) return;
    const m = constructTimes(up, constructTransform(e.getAttribute('transform')));
    const fill = own(e, 'fill') ?? upFill, how = own(e, 'fill-rule') ?? upRule;
    const n = (k: string) => parseFloat(e.getAttribute(k) ?? '0') || 0;
    const oval = (cx: number, cy: number, rx: number, ry: number) => `M${cx - rx} ${cy}A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}A${rx} ${ry} 0 0 1 ${cx - rx} ${cy}Z`;
    let d = '';
    if (e.localName === 'path') d = e.getAttribute('d') ?? '';
    else if (e.localName === 'circle') d = oval(n('cx'), n('cy'), n('r'), n('r'));
    else if (e.localName === 'ellipse') d = oval(n('cx'), n('cy'), n('rx'), n('ry'));
    else if (e.localName === 'polygon' || e.localName === 'polyline') d = `M${e.getAttribute('points') ?? ''}Z`;
    else if (e.localName === 'rect') {
      const x = n('x'), y = n('y'), w = n('width'), h = n('height');
      const rx = Math.min(w / 2, n('rx') || n('ry')), ry = Math.min(h / 2, n('ry') || n('rx'));
      d = rx ? `M${x + rx} ${y}H${x + w - rx}a${rx} ${ry} 0 0 1 ${rx} ${ry}V${y + h - ry}a${rx} ${ry} 0 0 1 ${-rx} ${ry}H${x + rx}a${rx} ${ry} 0 0 1 ${-rx} ${-ry}V${y + ry}a${rx} ${ry} 0 0 1 ${rx} ${-ry}Z` : `M${x} ${y}h${w}v${h}h${-w}Z`;
    }
    if (d && fill !== 'none') {
      if (how === 'evenodd') rule = 'evenodd';
      for (const l of constructPath(d)) loops.push(l.map((g) => g.map((_, k) => (k & 1 ? m[1] * g[k - 1] + m[3] * g[k] + m[5] : m[0] * g[k] + m[2] * g[k + 1] + m[4]))));
    }
    for (const c of Array.from(e.children)) walk(c, m, fill, how);
  };
  walk(root, constructSame, null, null);
  return loops.length ? { loops, rule } : null;
}

/** Move and scale the ink so that its longer side is 1 and its middle lies at 0, 0. */
function constructFit({ loops, rule }: ConstructShape): { shape: ConstructShape; width: number; height: number } | null {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const see = (x: number, y: number) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); };
  for (const loop of loops) for (const g of loop) {
    see(g[0], g[1]);
    if (g.length === 4) continue;
    for (const k of [0, 1]) {
      // Where the curve turns round in x, and in y.
      const a = g[k + 6] - 3 * g[k + 4] + 3 * g[k + 2] - g[k], b = 2 * (g[k + 4] - 2 * g[k + 2] + g[k]), c = g[k + 2] - g[k];
      const q = Math.sqrt(Math.max(0, b * b - 4 * a * c));
      for (const u of Math.abs(a) < 1e-12 ? [-c / b] : [(-b + q) / (2 * a), (-b - q) / (2 * a)]) {
        if (!(u > 0 && u < 1)) continue;
        const v = 1 - u, at = (j: number) => v * v * v * g[j] + 3 * v * v * u * g[j + 2] + 3 * v * u * u * g[j + 4] + u * u * u * g[j + 6];
        see(at(0), at(1));
      }
    }
  }
  const long = Math.max(x1 - x0, y1 - y0);
  if (!(long > 1e-9) || !(Math.min(x1 - x0, y1 - y0) > 1e-9)) return null;
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  return {
    shape: { rule, loops: loops.map((l) => l.map((g) => g.map((v, k) => (v - (k & 1 ? my : mx)) / long))) },
    width: (x1 - x0) / long, height: (y1 - y0) / long,
  };
}

/** Points along one piece, both ends included. */
function constructSample(g: ConstructSeg, n: number): [number, number][] {
  if (g.length === 4) return Array.from({ length: n + 1 }, (_, i) => [g[0] + ((g[2] - g[0]) * i) / n, g[1] + ((g[3] - g[1]) * i) / n]);
  return Array.from({ length: n + 1 }, (_, i) => {
    const u = i / n, v = 1 - u, a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, e = u * u * u;
    return [a * g[0] + b * g[2] + c * g[4] + e * g[6], a * g[1] + b * g[3] + c * g[5] + e * g[7]];
  });
}

function constructTrace(ctx: { moveTo(x: number, y: number): void; lineTo(x: number, y: number): void; bezierCurveTo(...v: [number, number, number, number, number, number]): void; closePath(): void }, { loops }: ConstructShape) {
  for (const l of loops) {
    ctx.moveTo(l[0][0], l[0][1]);
    for (const g of l) g.length === 4 ? ctx.lineTo(g[2], g[3]) : ctx.bezierCurveTo(g[2], g[3], g[4], g[5], g[6], g[7]);
    ctx.closePath();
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

/* ======================================================================= pieces/construct/plan */

/** A half-plane, the inside of a circle or the outside of one: everything a cut is made of. */
type ConstructPrim =
  | { kind: 'line'; nx: number; ny: number; d: number; x: number; y: number; long: number }
  | { kind: 'disc'; x: number; y: number; r: number; out: boolean; long: number };

interface ConstructCut {
  /** What is taken away is the part that all of these have in common. */
  prims: ConstructPrim[];
  /** 'body' leaves a disc standing, 'plane' takes one side of a line, 'cell' is where several of them meet. */
  kind: 'body' | 'plane' | 'disc' | 'cell';
  /** What it turns and grows around. */
  x: number;
  y: number;
  /** Direction it comes in from. */
  dx: number;
  dy: number;
  /** Half its size where it matters. */
  reach: number;
  turn: number;
  /** In cells of the grid; negative when it has no end. */
  area: number;
  /** The part of it that no other cut takes. */
  own: number;
}
interface ConstructPlan {
  shape: ConstructShape;
  width: number;
  height: number;
  path: Path2D;
  cuts: ConstructCut[];
  /** The primitives do not account for everything: one more cut has to trim the rest. */
  trim: boolean;
  /** Middle and radius of the largest disc that fits into an opening of the mark; without one, into the space beside it. */
  gate: [number, number, number];
}

/** Positive where the primitive cuts, in units of the mark. */
const constructSide = (p: ConstructPrim, x: number, y: number) =>
  p.kind === 'line' ? p.nx * x + p.ny * y - p.d : (Math.hypot(x - p.x, y - p.y) - p.r) * (p.out ? 1 : -1);

type ConstructPlace = [number, number];
const EXACT = 4e-4; // four cubics for a circle are this good
const NEAR = 2.8e-3;

/** Best circle through points (Kåsa), with its worst error. */
function constructCircle(p: ConstructPlace[]): { x: number; y: number; r: number; err: number } {
  let mx = 0, my = 0;
  for (const [x, y] of p) { mx += x / p.length; my += y / p.length; }
  let xx = 0, xy = 0, yy = 0, xz = 0, yz = 0, zz = 0;
  for (const q of p) {
    const x = q[0] - mx, y = q[1] - my, z = x * x + y * y;
    xx += x * x; xy += x * y; yy += y * y; xz += x * z; yz += y * z; zz += z;
  }
  const det = 2 * (xx * yy - xy * xy);
  if (Math.abs(det) < 1e-16) return { x: 0, y: 0, r: Infinity, err: Infinity };
  const a = (xz * yy - yz * xy) / det, b = (yz * xx - xz * xy) / det, r = Math.sqrt(a * a + b * b + zz / p.length);
  let err = 0;
  for (const q of p) err = Math.max(err, Math.abs(Math.hypot(q[0] - mx - a, q[1] - my - b) - r));
  return { x: mx + a, y: my + b, r, err };
}

/** The real geometry of an outline: its straight lines, and the best circles for its curves. */
function constructPrims({ loops, rule }: ConstructShape, path: Path2D): ConstructPrim[] {
  const pen = document.createElement('canvas').getContext('2d')!;
  const ink = (x: number, y: number) => pen.isPointInPath(path, x, y, rule);
  const out: ConstructPrim[] = [];
  const keep = (p: ConstructPrim) => {
    const twin = out.find((q) =>
      p.kind === 'line' && q.kind === 'line' ? p.nx * q.nx + p.ny * q.ny > 0.99996 && Math.abs(p.d - q.d) < 0.003
        : p.kind === 'disc' && q.kind === 'disc' ? p.out === q.out && Math.hypot(p.x - q.x, p.y - q.y) + Math.abs(p.r - q.r) < 0.004 : false);
    if (!twin) out.push(p);
    else if (p.long > twin.long) Object.assign(twin, p, { long: twin.long + p.long });
    else twin.long += p.long;
  };
  const line = (a: ConstructPlace, b: ConstructPlace) => {
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (long < 0.004) return;
    const nx = (b[1] - a[1]) / long, ny = (a[0] - b[0]) / long, x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
    for (const s of [1, -1]) {
      if (!ink(x + nx * s * 0.002, y + ny * s * 0.002)) keep({ kind: 'line', nx: nx * s, ny: ny * s, d: (nx * x + ny * y) * s, x, y, long });
    }
  };
  const arc = (p: ConstructPlace[], c: { x: number; y: number; r: number }) => {
    let long = 0;
    for (let i = 1; i < p.length; i++) long += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    if (long < 0.004) return;
    if (c.r > 12) return line(p[0], p[p.length - 1]);
    const m = p[p.length >> 1], ux = (m[0] - c.x) / c.r, uy = (m[1] - c.y) / c.r;
    for (const s of [1, -1]) if (!ink(m[0] + ux * s * 0.002, m[1] + uy * s * 0.002)) keep({ kind: 'disc', x: c.x, y: c.y, r: c.r, out: s > 0, long });
    // What lies outside a rounded corner is only reached with a line across it: the chord of the arc.
    const a = p[0], b = p[p.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 0.02 || long > c.r * 3) return;
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, s = (b[1] - a[1]) * ux + (a[0] - b[0]) * uy > 0 ? 1 / l : -1 / l;
    const nx = (b[1] - a[1]) * s, ny = (a[0] - b[0]) * s;
    keep({ kind: 'line', nx, ny, d: nx * mx + ny * my, x: mx, y: my, long: long * 0.2 });
  };
  const curve = (p: ConstructPlace[]) => {
    for (let from = 0; from < p.length - 2;) {
      // The longest stretch from here that is one circle; a true circle is worth more than a near one.
      const reach = (tol: number) => {
        let lo = Math.min(from + 3, p.length - 1), hi = p.length - 1;
        if (constructCircle(p.slice(from, hi + 1)).err < tol) return hi;
        while (hi - lo > 1) { const m = (lo + hi) >> 1; if (constructCircle(p.slice(from, m + 1)).err < tol) lo = m; else hi = m; }
        return lo;
      };
      let to = reach(EXACT);
      if (to - from < 12) to = reach(NEAR);
      const run = p.slice(from, to + 1), fit = constructCircle(run);
      if (Number.isFinite(fit.r)) arc(run, fit); else line(run[0], run[run.length - 1]);
      from = to;
    }
  };
  for (const loop of loops) {
    const heading = (g: ConstructSeg, end: boolean) => { const p = constructSample(g, 24), [a, b] = end ? [p[23], p[24]] : [p[0], p[1]]; return Math.atan2(b[1] - a[1], b[0] - a[0]); };
    const smooth = (g: ConstructSeg, h: ConstructSeg) => { const t = heading(h, false) - heading(g, true); return Math.abs(t - Math.round(t / (Math.PI * 2)) * Math.PI * 2) < 0.12; };
    const n = loop.length;
    // Begin where a curve does not simply go on.
    let first = 0;
    while (first < n && loop[first].length > 4 && loop[(first + n - 1) % n].length > 4 && smooth(loop[(first + n - 1) % n], loop[first])) first++;
    let run: ConstructPlace[] = [];
    const end = () => { if (run.length > 2) curve(run); run = []; };
    for (let i = 0; i < n; i++) {
      const g = loop[(first + i) % n], before = loop[(first + i + n - 1) % n];
      if (g.length === 4) { end(); line([g[0], g[1]], [g[2], g[3]]); continue; }
      if (run.length && !smooth(before, g)) end();
      const p = constructSample(g, 12);
      run.push(...(run.length ? p.slice(1) : p));
    }
    end();
  }
  return out.sort((a, b) => b.long - a.long).slice(0, 160);
}

const MARGIN = 0.3;
const constructCount = (v: number) => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };

/**
 * Take a shape apart into as few and as large cuts as possible. The black is a block without end; every cut is
 * a half-plane, a disc, the outside of a disc, or where a few of these meet, and none of them touches the mark.
 * Whatever is left when all are in place is the mark.
 */
function constructPlan(shape: ConstructShape, width: number, height: number, most: number, seed: number): ConstructPlan {
  const path = new Path2D();
  constructTrace(path, shape);
  const prims = constructPrims(shape, path);
  const CELL = prims.length > 40 ? 1 / 140 : 1 / 200; // a whole word is looked at a little less closely

  /* Looked at through a grid: which cells are mark, which are not, and which of them does a primitive cover. */
  const w = Math.ceil((width + MARGIN * 2) / CELL), h = Math.ceil((height + MARGIN * 2) / CELL), n = w * h, words = Math.ceil(n / 32);
  const X = (i: number) => ((i % w) + 0.5 - w / 2) * CELL, Y = (i: number) => (Math.floor(i / w) + 0.5 - h / 2) * CELL;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.setTransform(1 / CELL, 0, 0, 1 / CELL, w / 2, h / 2);
  ctx.fill(path, shape.rule);
  const rgba = ctx.getImageData(0, 0, w, h).data;
  const cover = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i++) cover[i] = rgba[i * 4 + 3];
  const bits = (on: (i: number) => boolean) => { const b = new Uint32Array(words); for (let i = 0; i < n; i++) if (on(i)) b[i >> 5] |= 1 << (i & 31); return b; };
  const ink = bits((i) => cover[i] > 150), left = bits((i) => cover[i] < 8), air = left.slice();
  const count = (a: Uint32Array, b: Uint32Array) => { let s = 0; for (let i = 0; i < words; i++) s += constructCount(a[i] & b[i]); return s; };
  /** Each primitive twice: as it is, and drawn in by a hair, which is the one that must stay clear of the mark. */
  const full: Uint32Array[] = [], safe: Uint32Array[] = [];
  for (const p of prims) {
    const a = new Uint32Array(words), b = new Uint32Array(words);
    for (let i = 0; i < n; i++) { const s = constructSide(p, X(i), Y(i)); if (s > 0) { a[i >> 5] |= 1 << (i & 31); if (s > CELL * 0.8) b[i >> 5] |= 1 << (i & 31); } }
    full.push(a); safe.push(b);
  }
  const field = distanceField({ data: cover, width: w, height: h });
  // Open space that cannot be reached from the edge of the picture is an opening.
  const sea = new Uint8Array(n), todo = [0];
  sea[0] = 1;
  while (todo.length) {
    const i = todo.pop()!, x = i % w;
    for (const j of [x ? i - 1 : i, x < w - 1 ? i + 1 : i, i - w, i + w]) if (j >= 0 && j < n && !sea[j] && cover[j] < 128) { sea[j] = 1; todo.push(j); }
  }
  let gate = -1;
  for (let i = 0; i < n; i++) if (!sea[i] && field[i] > 0.03 / CELL && (gate < 0 || field[i] > field[gate])) gate = i;
  if (gate < 0) {
    // No opening: then a gap, a place with black in most directions; and beside the mark if there is none either.
    let best = 0;
    for (let i = 0; i < n; i += 2) {
      if (field[i] <= 1 || Math.abs(X(i)) > width / 2 || Math.abs(Y(i)) > height / 2) continue;
      let walls = 0;
      for (let k = 0; k < 8; k++) {
        const ux = Math.cos((k * Math.PI) / 4) * 3, uy = Math.sin((k * Math.PI) / 4) * 3;
        for (let q = 1, x = i % w, y = Math.floor(i / w); q < 90; q++) {
          const gx = Math.round(x + ux * q), gy = Math.round(y + uy * q);
          if (gx < 0 || gy < 0 || gx >= w || gy >= h) break;
          if (cover[gy * w + gx] > 127) { walls++; break; }
        }
      }
      const v = Math.min(field[i], 0.12 / CELL) * (walls >= 5 ? 6 : 1);
      if (v > best) { best = v; gate = i; }
    }
  }
  if (gate < 0) gate = 0;

  type Find = { ids: number[]; all: Uint32Array; gain: number };
  const clear = prims.flatMap((_, k): Find[] => (count(safe[k], ink) < 3 ? [{ ids: [k], all: full[k], gain: 0 }] : []));
  /**
   * The part of the open space around a point: take in primitives until none of the mark is left inside.
   * `near` deals with the black closest to the point first, otherwise whatever takes away most black at once goes first.
   */
  const grow = (seed: number, near: boolean): Find | null => {
    const all = new Uint32Array(words).fill(0xffffffff), tight = all.slice(), ids: number[] = [];
    let has = count(tight, ink);
    while (has > 2 && ids.length < 9) {
      const open = count(all, left);
      let best = -1, score = -Infinity, wall = -1;
      if (near) {
        for (let q = 0, close = Infinity; q < words; q++) {
          const v = tight[q] & ink[q];
          if (v) for (let b = 0; b < 32; b++) if (v & (1 << b)) {
            const i = q * 32 + b, d = (i % w - seed % w) ** 2 + (Math.floor(i / w) - Math.floor(seed / w)) ** 2;
            if (d < close) { close = d; wall = i; }
          }
        }
      }
      for (let k = 0; k < prims.length; k++) {
        if (!(full[k][seed >> 5] & (1 << (seed & 31))) || ids.includes(k) || (wall >= 0 && safe[k][wall >> 5] & (1 << (wall & 31)))) continue;
        let inkLeft = 0, openLeft = 0;
        for (let i = 0; i < words; i++) { inkLeft += constructCount(tight[i] & safe[k][i] & ink[i]); openLeft += constructCount(all[i] & full[k][i] & left[i]); }
        const s = has - inkLeft - (open - openLeft) * (near ? 1.5 : 0.3);
        if (inkLeft < has && s > score) { score = s; best = k; }
      }
      if (best < 0) return null;
      ids.push(best);
      for (let i = 0; i < words; i++) { all[i] &= full[best][i]; tight[i] &= safe[best][i]; }
      has = count(tight, ink);
    }
    if (has > 2) return null;
    // One that turned out to be unnecessary goes again.
    for (let q = ids.length - 1; q >= 0 && ids.length > 1; q--) {
      const rest = ids.filter((_, j) => j !== q);
      let s = 0;
      for (let i = 0; i < words; i++) { let v = ink[i]; for (const k of rest) v &= safe[k][i]; s += constructCount(v); }
      if (s < 3) ids.splice(q, 1);
    }
    all.fill(0xffffffff);
    for (let i = 0; i < words; i++) for (const k of ids) all[i] &= full[k][i];
    // A sliver between two lines can slip through the grid: it has to lie in the open, not across the mark.
    return count(all, ink) < count(all, air) * 0.12 ? { ids, all, gain: 0 } : null;
  };

  const found: Find[] = [];
  const box = (width * height) / (CELL * CELL);
  const tried = new Uint8Array(n);
  let cells: Find[] = [];
  const total = () => count(left, left);
  while (found.length < most && total() > box * 0.0012) {
    // Ask at the widest open spots that nothing covers yet, a few at a time.
    for (let q = 0; q < 2; q++) {
      let at = -1;
      for (let i = 0; i < n; i++) if (left[i >> 5] & (1 << (i & 31)) && !tried[i] && (at < 0 || field[i] > field[at])) at = i;
      if (at < 0) break;
      for (const near of [true, false]) { const cell = grow(at, near); if (cell) cells.push(cell); }
      const r = Math.max(2, Math.round(field[at] * 0.6)), ax = at % w, ay = Math.floor(at / w);
      for (let y = Math.max(0, ay - r); y <= Math.min(h - 1, ay + r); y++) for (let x = Math.max(0, ax - r); x <= Math.min(w - 1, ax + r); x++) tried[y * w + x] = 1;
    }
    let best: Find | null = null;
    for (const f of clear) { f.gain = count(f.all, left) * (prims[f.ids[0]].kind === 'disc' ? 1.8 : 1.4); if (!best || f.gain > best.gain) best = f; }
    for (const f of cells) { f.gain = count(f.all, left); if (!best || f.gain > best.gain) best = f; }
    if (!best || best.gain < box * 0.0006) break;
    found.push(best);
    const hit = best.all;
    for (let i = 0; i < words; i++) left[i] &= ~hit[i];
    cells = cells.filter((f) => f !== best);
  }
  const trim = total() > box * 0.0008;
  /** What only this one cuts away. A cut that the later ones have made needless goes. */
  const alone = (f: Find) => {
    let s = 0;
    for (let i = 0; i < words; i++) { let v = air[i] & f.all[i]; for (const g of found) if (g !== f) v &= ~g.all[i]; s += constructCount(v); }
    return s;
  };
  for (let i = found.length - 1; i > 0; i--) if (alone(found[i]) < box * 0.0004) found.splice(i, 1);

  /* What each of them looks like, and where it comes from. */
  const dots: ConstructPlace[] = [];
  for (let i = 0; i < n; i += 23) if (cover[i] > 127) dots.push([X(i), Y(i)]);
  const cuts = found.map((f): ConstructCut => {
    const { ids, all } = f, own = ids.map((k) => prims[k]), one = own.length === 1 ? own[0] : null;
    let mx = 0, my = 0, m = 0, edge = false;
    for (let i = 0; i < n; i++) if (all[i >> 5] & (1 << (i & 31))) {
      mx += X(i); my += Y(i); m++;
      const x = i % w, y = Math.floor(i / w);
      if (!x || !y || x === w - 1 || y === h - 1) edge = true;
    }
    mx /= m || 1; my /= m || 1;
    let reach = 0;
    for (let i = 0; i < n; i++) if (all[i >> 5] & (1 << (i & 31))) reach = Math.max(reach, Math.hypot(X(i) - mx, Y(i) - my));
    return {
      prims: own, kind: !one ? 'cell' : one.kind === 'line' ? 'plane' : one.out ? 'body' : 'disc',
      x: one ? one.x : mx, y: one ? one.y : my, dx: 0, dy: 0, reach: one?.kind === 'disc' ? one.r : reach, turn: 0,
      area: edge && !(one?.kind === 'disc' && !one.out) ? -m : m, own: alone(f),
    };
  });

  /* Order: the block it is all cut from first and the largest opening last. In between the big ones early, */
  // then from the middle outwards, because that is how the camera draws back.
  // What nothing else would take counts: a cut that only finishes off what others have left can wait.
  // A notch comes soon after the cut that opened its way, a hole late.
  const worth = (c: ConstructCut, close = 0.3) => (Math.abs(c.area) * 0.15 + c.own) /
    (c.area > 0 && c.own < c.area * 0.5 ? 0.3 * (0.1 + Math.hypot(c.x, c.y)) ** 2 : close + Math.max(...c.prims.map((p) => Math.max(0, -constructSide(p, 0, 0)))));
  const rest = cuts.slice().sort((a, b) => worth(b) - worth(a));
  const order: ConstructCut[] = [];
  const take = (c?: ConstructCut) => { if (c) { rest.splice(rest.indexOf(c), 1); order.push(c); } };
  const inside = rest.filter((c) => c.area > 0 && c.own > c.area * 0.5 && Math.hypot(c.x / width, c.y / height) < 0.5).sort((a, b) => b.own - a.own);
  const final = trim || rest.length < 2 ? undefined : inside.find((c) => c.kind === 'disc') ?? inside[0] ?? rest[rest.length - 1];
  if (final) rest.splice(rest.indexOf(final), 1);
  take(rest.find((c) => c.kind === 'body') ?? rest.find((c) => c.kind === 'plane'));
  if (!order.length) {
    // Nothing that simple in it: lay the block against its left side.
    const x = -width / 2;
    order.push({ prims: [{ kind: 'line', nx: -1, ny: 0, d: -x, x, y: 0, long: height }], kind: 'plane', x, y: 0, dx: 0, dy: 0, reach: 0.5, turn: 0, area: -n * MARGIN, own: 0 });
  }
  // The very first cut goes where the picture is looking, or nothing would be seen of it.
  take(rest.slice().sort((a, b) => worth(b, 0.05) - worth(a, 0.05))[0]);
  while (rest.length) {
    const before = order[order.length - 1];
    take(rest.slice(0, 3).find((c) => c.kind !== before.kind) ?? rest[0]);
  }
  if (final) order.push(final);

  let px = Math.cos(seed * 2.4), py = Math.sin(seed * 2.4), way = seed % 2 ? 1 : -1;
  for (const cut of order) {
    let best = Infinity;
    const p = cut.prims[0], off = Math.hypot(cut.x, cut.y), flats = cut.prims.flatMap((q) => (q.kind === 'line' ? [q] : []));
    if (cut.kind === 'plane' && p.kind === 'line') { cut.dx = p.nx; cut.dy = p.ny; }
    else if (cut.kind === 'disc' && off > 0.1 && (cut.reach > 0.4 || (off > cut.reach * 0.7 && off > 0.35))) { cut.dx = cut.x / off; cut.dy = cut.y / off; } // it bites from its own side
    else if (cut.kind === 'cell' && cut.area > 0 && flats.length === 1) { cut.dx = flats[0].nx; cut.dy = flats[0].ny; } // its flat side runs up against the mark
    else for (let k = 0; k < 16; k++) {
      const a = ((k + 0.5) / 16) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
      let hits = 0;
      // How much of the mark it slides over on its way; a slot is entered from its open end.
      if (cut.kind === 'cell') for (const [x, y] of dots) for (let s = 0.12; s < 1.3; s += 0.2) if (cut.prims.every((p) => constructSide(p, x - dx * s, y - dy * s) > 0)) { hits++; break; }
      const v = hits / (dots.length || 1) * 4 + (dx * px + dy * py) * 0.3 - (cut.area < 0 ? (dx * cut.x + dy * cut.y) / (off || 1) : 0);
      if (v < best) { best = v; cut.dx = dx; cut.dy = dy; }
    }
    cut.turn = way;
    way = -way;
    px = cut.dx; py = cut.dy;
  }
  return { shape, width, height, path, cuts: order, trim, gate: [X(gate), Y(gate), Math.max(CELL, field[gate] * CELL)] };
}

/* =================================================================================== core/rand */

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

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

/* ======================================================================= pieces/construct/hand */

/** How far each cut has been carried from its place: the cut itself, and the ground that follows it. */
interface ConstructHand {
  x: Float64Array; y: Float64Array; vx: Float64Array; vy: Float64Array;
  tx: Float64Array; ty: Float64Array;
  held: number;
  /** Where on it the finger is. */
  gx: number; gy: number;
}

interface ConstructRoom {
  count: number;
  /** A point of the stage (fractions) in units of the mark, at this moment. */
  spot: (x: number, y: number, t: number) => [number, number];
  /** Which cut a finger here takes hold of. */
  pick: (x: number, y: number, t: number, s: ConstructHand) => number;
  weight: () => number;
  /** Seconds the ground trails behind. */
  trail: () => number;
}

function constructHands(room: ConstructRoom): SimSpec<ConstructHand> {
  const dt = 1 / 240, many = () => new Float64Array(room.count);
  return {
    dt,
    init: () => ({ x: many(), y: many(), vx: many(), vy: many(), tx: many(), ty: many(), held: -1, gx: 0, gy: 0 }),
    clone: (s) => ({ ...s, x: s.x.slice(), y: s.y.slice(), vx: s.vx.slice(), vy: s.vy.slice(), tx: s.tx.slice(), ty: s.ty.slice() }),
    advance(s, t, input: InputTrack) {
      const q = input.at(t);
      let px = 0, py = 0;
      if (q.down) {
        [px, py] = room.spot(q.x, q.y, t);
        if (s.held < 0) {
          s.held = room.pick(px, py, t, s);
          if (s.held >= 0) { s.gx = px - s.x[s.held]; s.gy = py - s.y[s.held]; }
        }
      } else s.held = -1;
      const w = 15 - 6.5 * room.weight(), drag = 2 * w * (0.6 - 0.32 * room.weight()), lag = 1 - Math.exp(-dt / Math.max(0.004, room.trail() * 0.55));
      for (let i = 0; i < room.count; i++) {
        if (i === s.held) {
          // Tight on the finger, and it keeps the finger's speed for the moment it is let go.
          s.vx[i] += ((px - s.gx - s.x[i]) * 32400 - s.vx[i] * 330) * dt / (1 + 330 * dt);
          s.vy[i] += ((py - s.gy - s.y[i]) * 32400 - s.vy[i] * 330) * dt / (1 + 330 * dt);
        } else {
          if (!s.x[i] && !s.y[i] && !s.vx[i] && !s.vy[i] && !s.tx[i] && !s.ty[i]) continue;
          s.vx[i] += (-s.x[i] * w * w - s.vx[i] * drag) * dt;
          s.vy[i] += (-s.y[i] * w * w - s.vy[i] * drag) * dt;
        }
        s.x[i] += s.vx[i] * dt; s.y[i] += s.vy[i] * dt;
        if (i === s.held) { s.tx[i] = s.x[i]; s.ty[i] = s.y[i]; }
        else { s.tx[i] += (s.x[i] - s.tx[i]) * lag; s.ty[i] += (s.y[i] - s.ty[i]) * lag; }
        if (Math.abs(s.x[i]) + Math.abs(s.y[i]) + Math.abs(s.tx[i]) + Math.abs(s.ty[i]) < 3e-5 && Math.abs(s.vx[i]) + Math.abs(s.vy[i]) < 3e-4) s.x[i] = s.y[i] = s.vx[i] = s.vy[i] = s.tx[i] = s.ty[i] = 0;
      }
    },
  };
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

/* ==================================================================== pieces/construct/letters */

type ConstructSpot = [number, number];

/**
 * Letters as an outline. A browser will not hand out the curves of a font, so the word is drawn large,
 * its edge is followed at sub-pixel precision, and the edge is written down again as straights and curves.
 */
function constructLetters(text: string, font: string, aspect: number): ConstructShape | null {
  if (!text.trim()) return null;
  const long = 1100, w = aspect >= 1 ? long : long * aspect, h = aspect >= 1 ? long / aspect : long;
  const block = fitText(text.trim(), { font, tracking: 0.012, leading: 0.9, align: 'center' }, { width: w, height: h, max: 900 });
  const pad = Math.ceil(block.size * 0.25);
  const c = document.createElement('canvas');
  c.width = Math.ceil(block.width) + pad * 2;
  c.height = Math.ceil(block.height) + pad * 2;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.font = fontAt(font, block.size);
  for (const g of block.glyphs) ctx.fillText(g.ch, pad + g.x, pad + g.y);
  const rgba = ctx.getImageData(0, 0, c.width, c.height).data;
  const data = new Uint8ClampedArray(c.width * c.height);
  for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
  const loops = trace({ data, width: c.width, height: c.height }, 0).filter((l) => l.area > 14).map((l) => constructEdge(l.points)).filter((l) => l.length > 1);
  return loops.length ? { loops, rule: 'nonzero' } : null;
}

const constructAway = (p: ConstructSpot, o: ConstructSpot, d: ConstructSpot) => (p[0] - o[0]) * d[1] - (p[1] - o[1]) * d[0];

/** One traced contour, about one point per pixel, to straights and curves. */
function constructEdge(raw: number[]): ConstructSeg[] {
  // Even steps first: marching squares leaves points anywhere from 0 to 1.4 px apart.
  const pts: ConstructSpot[] = [];
  let way = 0;
  const n0 = raw.length / 2;
  for (let i = 0; i < n0; i++) {
    const j = (i + 1) % n0, dx = raw[j * 2] - raw[i * 2], dy = raw[j * 2 + 1] - raw[i * 2 + 1], l = Math.hypot(dx, dy);
    for (; way < l; way += 1) pts.push([raw[i * 2] + (dx * way) / l, raw[i * 2 + 1] + (dy * way) / l]);
    way -= l;
  }
  const n = pts.length;
  if (n < 12) return [];
  const P = (i: number) => pts[((i % n) + n) % n];
  const lean = (a: ConstructSpot, b: ConstructSpot) => Math.atan2(b[1] - a[1], b[0] - a[0]);
  const wrap = (a: number) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;
  /** How much the edge turns at i, looking `far` pixels both ways. */
  const bend = (i: number, far: number) => Math.abs(wrap(lean(P(i + 1), P(i + far)) - lean(P(i - far), P(i - 1))));
  const sharp = pts.map((_, i) => { const b = bend(i, 6); return b > 0.42 && b > bend(i, 14) * 0.72 ? b : 0; });
  const corners: number[] = [];
  for (let i = 0; i < n; i++) {
    if (!sharp[i]) continue;
    let top = true;
    for (let k = -5; k <= 5 && top; k++) { const s = sharp[(i + k + n) % n]; if (s > sharp[i] || (s === sharp[i] && k < 0)) top = false; }
    if (top) corners.push(i);
  }
  const line = (a: number, b: number): [ConstructSpot, ConstructSpot] => {
    let mx = 0, my = 0, xx = 0, xy = 0, yy = 0;
    const c = b - a + 1;
    for (let k = a; k <= b; k++) { mx += P(k)[0] / c; my += P(k)[1] / c; }
    for (let k = a; k <= b; k++) { const x = P(k)[0] - mx, y = P(k)[1] - my; xx += x * x; xy += x * y; yy += y * y; }
    let t = Math.atan2(2 * xy, xx - yy) / 2;
    const q = Math.round(t / (Math.PI / 2)) * (Math.PI / 2);
    if (Math.abs(t - q) < 0.6 / c) t = q; // level and upright are meant
    return [[mx, my], [Math.cos(t), Math.sin(t)]];
  };
  const straight = (a: number, b: number, slack: number) => {
    const [o, d] = line(a, b);
    for (let k = a; k <= b; k++) if (Math.abs(constructAway(P(k), o, d)) > slack) return false;
    return true;
  };

  /* Runs from corner to corner, each split into its straight stretches and what lies between them. */
  type Run = { a: number; b: number; line?: [ConstructSpot, ConstructSpot] };
  const runs: Run[] = [];
  const smooth = !corners.length;
  const stops = smooth ? [0] : corners;
  const split = (a: number, b: number, whole: boolean) => {
    const trim = whole ? 2 : 0;
    if (whole && b - a > 5 && straight(a + trim, b - trim, 0.3)) { runs.push({ a, b, line: line(a + trim, b - trim) }); return; }
    // The longest straight stretch in here.
    let best: Run | null = null, len = 26;
    for (let i = a + trim; i + len < b - trim; i += 5) {
      if (!straight(i, i + len, 0.16)) continue;
      let j = i + len;
      while (j + 6 <= b - trim && straight(i, j + 6, 0.16)) j += 6;
      if (j - i > len) { len = j - i; best = { a: i, b: j, line: line(i, j) }; }
    }
    if (!best) { if (b > a) runs.push({ a, b }); return; }
    const hit: Run = best;
    if (hit.a - a < 6 && whole) hit.a = a;
    if (b - hit.b < 6 && whole) hit.b = b;
    if (hit.a > a) split(a, hit.a, false);
    runs.push(hit);
    if (hit.b < b) split(hit.b, b, false);
  };
  stops.forEach((s, k) => split(s, k + 1 < stops.length ? stops[k + 1] : stops[0] + n, !smooth));

  /* Where two runs meet: on the crossing of two straights, otherwise on the straight that is there. */
  const foot = (p: ConstructSpot, [o, d]: [ConstructSpot, ConstructSpot]): ConstructSpot => { const s = (p[0] - o[0]) * d[0] + (p[1] - o[1]) * d[1]; return [o[0] + d[0] * s, o[1] + d[1] * s]; };
  const joint = runs.map((r, i): ConstructSpot => {
    const before = runs[(i + runs.length - 1) % runs.length], at = P(r.a);
    if (r.line && before.line && before !== r) {
      const [o, d] = before.line, [q, e] = r.line, x = d[0] * e[1] - d[1] * e[0];
      if (Math.abs(x) > 0.05) {
        const s = ((q[0] - o[0]) * e[1] - (q[1] - o[1]) * e[0]) / x;
        const m: ConstructSpot = [o[0] + d[0] * s, o[1] + d[1] * s];
        if (Math.hypot(m[0] - at[0], m[1] - at[1]) < 9) return m;
      }
    }
    return r.line ? foot(at, r.line) : before.line ? foot(at, before.line) : at;
  });

  const out: ConstructSeg[] = [];
  runs.forEach((r, i) => {
    const a = joint[i], b = joint[(i + 1) % runs.length];
    if (r.line) { if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.01) out.push([...a, ...b]); return; }
    // A curve through a few averaged points: the grain of the tracing goes, the shape stays.
    const m = Math.max(2, Math.round((r.b - r.a) / 11)), knots: ConstructSpot[] = [a];
    for (let k = 1; k < m; k++) {
      const c = r.a + ((r.b - r.a) * k) / m, i0 = Math.round(c), reach = Math.min(3, i0 - r.a - 1, r.b - i0 - 1);
      let x = 0, y = 0;
      const w = Math.max(0, reach) * 2 + 1;
      for (let q = -Math.max(0, reach); q <= Math.max(0, reach); q++) { x += P(i0 + q)[0] / w; y += P(i0 + q)[1] / w; }
      knots.push([x, y]);
    }
    knots.push(b);
    const before = runs[(i + runs.length - 1) % runs.length], after = runs[(i + 1) % runs.length];
    /** Leaving or arriving along the straight next to it, when there is one. */
    const ends = (d: ConstructSpot | undefined, from: ConstructSpot, to: ConstructSpot): ConstructSpot => {
      const l = Math.hypot(to[0] - from[0], to[1] - from[1]);
      if (!d) return [to[0] - from[0], to[1] - from[1]];
      const s = d[0] * (to[0] - from[0]) + d[1] * (to[1] - from[1]) < 0 ? -l : l;
      return [d[0] * s, d[1] * s];
    };
    const cornerA = !smooth && corners.includes(((r.a % n) + n) % n), cornerB = !smooth && corners.includes(((r.b % n) + n) % n);
    const loop = smooth && runs.length === 1, last = knots.length - 1;
    const slope = (k: number): ConstructSpot => {
      if (k > 0 && k < last) return [(knots[k + 1][0] - knots[k - 1][0]) / 2, (knots[k + 1][1] - knots[k - 1][1]) / 2];
      if (loop) return [(knots[1][0] - knots[last - 1][0]) / 2, (knots[1][1] - knots[last - 1][1]) / 2];
      if (k === 0) {
        if (!cornerA) return ends(before.line?.[1], knots[0], knots[1]);
        return [2 * (knots[1][0] - a[0]) - (knots[2][0] - a[0]) / 2, 2 * (knots[1][1] - a[1]) - (knots[2][1] - a[1]) / 2];
      }
      if (!cornerB) return ends(after.line?.[1], knots[last - 1], knots[last]);
      return [2 * (b[0] - knots[last - 1][0]) - (b[0] - knots[last - 2][0]) / 2, 2 * (b[1] - knots[last - 1][1]) - (b[1] - knots[last - 2][1]) / 2];
    };
    for (let k = 0; k < last; k++) {
      const p = knots[k], q = knots[k + 1], s = slope(k), e = slope(k + 1);
      out.push([...p, p[0] + s[0] / 3, p[1] + s[1] / 3, q[0] - e[0] / 3, q[1] - e[1] / 3, ...q]);
    }
  });
  return out;
}

/* ============================================================================ pieces/construct */

/**
 * Construct: a mark that is cut, not drawn. One black disc or slab comes in, far larger than the picture; discs,
 * half-planes and what they have in common are driven into it, and the last thing left standing is the mark.
 *
 * path.ts reads SVG, letters.ts reads a font. plan.ts finds the circles and lines the outline is really made of and
 * the few big cuts that leave it over. A blade goes in in its own colour, stands, and is pulled out again; behind the last one
 * the mark is whole.
 */
const params = {
  mark: text('M63.379 62L33.871 32.493A51 51 0 0 0 37.189 -1L15.117 -1A30 30 0 0 1 17.227 15.848L-7.393 -8.772A30 30 0 1 0 -53.497 -19.171A51 51 0 0 0 20.366 50.1L32.266 62ZM5.418 35.152A30 30 0 0 1 -36.53 -6.796ZM-38.17 -39.548A14 14 0 1 1 -18.83 -20.209Z', '標誌', { multiline: true, hint: '貼上 SVG 路徑，或整段 <svg>' }),
  text: text('', '改用文字', { max: 30, multiline: true, hint: '填了就用這幾個字的外形，不用上面的標誌' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif', '字體', { hint: '只用在文字' }),
  size: num(1, '大小', { min: 0.4, max: 1.3, step: 0.01, unit: '×', hint: '完成時標誌佔畫面多少' }),
  cuts: num(16, '最多幾刀', { min: 2, max: 32, step: 1, unit: '刀', hint: '刀數不夠時，剩下的由最後一刀整片修齊' }),
  open: num(2.1, '開場放大', { min: 1, max: 4, step: 0.05, unit: '×', hint: '開場離得多近，之後邊切邊退' }),
  turn: num(-40, '鏡頭轉角', { min: -90, max: 90, step: 1, unit: '°', hint: '從這個角度轉正' }),
  pace: num(1, '節奏', { min: 0.6, max: 1.8, step: 0.05, unit: '×', hint: '刀與刀之間隔多久' }),
  dwell: num(0.14, '停刀', { min: 0, max: 0.35, step: 0.01, unit: '秒', hint: '每一刀切到底之後停多久才抽走' }),
  weight: num(0.5, '重量', { min: 0, max: 1, hint: '到位時衝過頭多少，拖曳放開時也一樣' }),
  ground: color('#f4f4f2', '底色', { clear: true }),
  ink: color('#0a0a0a', '標誌顏色'),
  cutter: color('#f0240a', '刀的顏色'),
};
type Options = Values<typeof params> & CommonOptions;

/** Seconds between one cut and the next: phrases, not a metronome. */
const CONSTRUCT_GAPS = [0.03, 0.62, 0.34, 0.6, 0.42, 0.24];
const CONSTRUCT_BIG = 6;
/** How far in the block already stands in the first frame. */
const CONSTRUCT_START = 0.64;

function score(o: Options, units: number): Score {
  const n = Math.max(2, units), p = o.pace, over = 0.008 + 0.034 * o.weight;
  const beats: Key[] = [{ t: 0, v: 0 }];
  let s = 0;
  for (let i = 1; i <= Math.min(CONSTRUCT_BIG, n - 2); i++) beats.push({ t: (s += CONSTRUCT_GAPS[i - 1] * p), v: i });
  if (n - 2 > CONSTRUCT_BIG) beats.push({ t: (s += Math.min(1.1, 0.07 * (n - 2 - CONSTRUCT_BIG)) * p), v: n - 2 });
  const cut = beats[1]?.t ?? 0, nick = beats[CONSTRUCT_BIG + 1] ? beats[CONSTRUCT_BIG].t + 0.05 : 0;
  const last = s + (n > 2 ? 0.52 : 0.5) * p, slam = last + 0.92, open = slam + o.dwell + 0.8;
  const hold = open + 1.8, go = hold + 0.2, end = go + 1.1;
  return {
    tracks: {
      first: { label: '第一刀', count: 1, keys: [
        { t: 0, v: CONSTRUCT_START, e: [0.3, 0.3, 0.45, 1] }, { t: 0.95, v: 1 + over * 0.5, e: [0.4, 0, 0.4, 1] }, { t: 1.2, v: 1, e: 'hold' },
        { t: end - 0.8, v: 0, e: [0.4, 0.1, 0.75, 0.7] }, { t: end, v: CONSTRUCT_START },
      ] },
      beat: { label: '下刀', unit: '刀', count: 1, keys: beats },
      cut: { label: '大刀', count: 1, keys: [{ t: cut, v: 0, e: [0.45, 0.1, 0.6, 0.94] }, { t: cut + 0.46, v: 1 + over, e: [0.4, 0, 0.4, 1] }, { t: cut + 0.62, v: 1 }] },
      nick: { label: '細部', count: 1, keys: [{ t: nick, v: 0, e: [0.3, 0.1, 0.1, 1] }, { t: nick + 0.5, v: 1 + over * 0.6, e: [0.4, 0, 0.4, 1] }, { t: nick + 0.68, v: 1 }] },
      last: { label: '最後一刀', count: 1, keys: [
        { t: last, v: 0, e: [0.2, 0.3, 0.1, 1] }, { t: last + 0.42, v: 0.62, e: [0.4, 0, 0.5, 1] }, { t: slam - 0.16, v: 0.54, e: [0.6, 0, 0.8, 0.8] },
        { t: slam, v: 1 + over, e: [0.3, 0, 0.4, 1] }, { t: slam + 0.2, v: 1 },
      ] },
      open: { label: '抽刀', count: 1, keys: [{ t: slam + o.dwell, v: 0, e: [0.55, 0, 0.7, 0.75] }, { t: open, v: 1 }] },
      camera: { label: '鏡頭', count: 1, keys: [
        { t: 0, v: 1, e: [0.5, 0, 0.3, 1] }, { t: last * 0.45, v: 0.62, e: [0.6, 0, 0.3, 1] }, { t: last + 0.35, v: 0.12, e: 'linear' },
        { t: slam - 0.02, v: 0.1, e: [0.1, 0.9, 0.3, 1] }, { t: slam + 0.3, v: 0.07, e: [0.3, 0.3, 0.6, 0.8] }, { t: hold, v: 0 },
      ] },
      through: { label: '穿過去', count: 1, keys: [{ t: go, v: 0, e: [0.4, 0, 0.5, 1] }, { t: go + 0.36, v: -0.05, e: [0.36, 0.06, 0.8, 0.6] }, { t: end - 0.12, v: 1 }] },
    },
    marks: [{ t: slam, label: '最後一刀' }, { t: open, label: '完成' }, { t: go, label: '穿過去' }],
    hold,
    end,
  };
}

/** Plans already made: the same mark is not taken apart twice. */
const constructDrawer = new Map<string, ConstructPlan>();
function constructPlanFor(o: Options, aspect: number, fresh: boolean): ConstructPlan {
  const key = JSON.stringify([o.text.trim() ? [o.text, o.font, aspect] : o.mark, o.cuts, o.seed]);
  if (fresh) constructDrawer.delete(key);
  let plan = constructDrawer.get(key);
  if (!plan) {
    const fit = (s: ConstructShape | null) => s && constructFit(s);
    const got = fit(o.text.trim() ? constructLetters(o.text, o.font, aspect) : constructRead(o.mark)) ?? fit(constructRead(params.mark.default))!;
    plan = constructPlan(got.shape, got.width, got.height, Math.round(o.cuts), o.seed);
    if (constructDrawer.size > 24) constructDrawer.clear();
    constructDrawer.set(key, plan);
  }
  return plan;
}

const CONSTRUCT_BAND = 0.42; // width of the last blade when it has to sweep the whole picture, as part of it
const CONSTRUCT_WIDE = 80; // half the size of a plane without end, in units of the mark

function mount(host: Host<Values<typeof params>>): Renderer {
  const canvas = host.canvas();
  // Graphics cards smooth an edge in four steps, which shows on a screen of plain resolution. Flat colour is cheap
  // enough to fill without the card there, in 256 steps.
  const ctx = canvas.getContext('2d', { willReadFrequently: host.dpr < 1.5 })!;
  let plan!: ConstructPlan;
  let units = 2;
  let sim: Sim<ConstructHand> | null = null;
  let starts: number[] = [];

  /** Pixels per unit of the finished mark, and how far the corners of the picture are from its middle. */
  const scale = () => Math.min((host.width * 0.8) / plan.width, (host.height * 0.84) / plan.height) * host.opts.size;
  const far = () => Math.hypot(host.width, host.height) / 2 / scale();

  const camera = (t: number) => {
    const v = at(host.score, 'camera', t);
    return { zoom: host.opts.open ** v, angle: (host.opts.turn * Math.PI / 180) * Math.sign(v) * Math.abs(v) ** 1.6 };
  };

  /** How far cut i has come at time t, 0..1. The first one is on its way before the loop begins. */
  const reach = (i: number, t: number) => {
    const s = host.score;
    if (i === 0) {
      if (t >= 0) return at(s, 'first', Math.min(t, s.hold));
      const k = s.tracks.first.keys; // the end of the loop runs into its beginning
      return s.end + t > (k[k.length - 2]?.t ?? s.end) ? at(s, 'first', s.end + t) : 0;
    }
    if (i === units - 1) return at(s, 'last', t);
    const id = i > CONSTRUCT_BIG ? 'nick' : 'cut';
    return at(s, id, t - starts[i] + s.tracks[id].keys[0].t);
  };

  /** Lay the pen where a cut is when it still has `u` of its way to go. */
  const carry = (i: number, u: number, x: number, y: number) => {
    // Just out of sight at the moment it sets off: the whole way is seen.
    const c = plan.cuts[i], R = far() / camera(i ? starts[i] : 0).zoom, away = Math.hypot(c.x, c.y);
    let k = 1, a = 0, shift = 0, dx = c.dx, dy = c.dy;
    if (!i) {
      // The block itself: it is the black that comes in, not the cut.
      const out = c.kind === 'plane' ? (R + away) / Math.cos(0.6) : R + away + c.reach * 1.2;
      k = c.kind === 'plane' ? 1 : 1.2 ** u;
      a = c.kind === 'plane' ? c.turn * 0.6 * u : 0;
      shift = (c.kind === 'plane' ? -out : out) * u;
    } else if (c.kind === 'plane') {
      a = c.turn * 1.15 * u;
      shift = ((R + away) / Math.cos(1.15)) * (u > 0 ? u ** 1.5 : u * 0.35);
    } else if (c.kind === 'body') {
      k = Math.max(1.2, (R * 2.1 + away) / c.reach) ** u;
      shift = R * u;
    } else {
      // With one flat side it comes straight at the edge that stops it; anything else turns into its place.
      const flat = c.kind === 'cell' && c.prims.filter((p) => p.kind === 'line').length === 1;
      const big = c.kind === 'disc' ? (c.reach > 0.3 ? 1.5 : 8) : c.area > 0 ? (flat ? 1.7 : 2.4) : 1;
      k = big ** u;
      if (c.area > 0 && c.kind === 'cell' && !flat) a = c.turn * 0.9 * u;
      shift = (R + away + c.reach * big) * u;
      const swing = c.kind === 'disc' ? c.turn * (c.reach > 0.3 ? 0.4 : 1.1) * Math.max(0, u) : 0;
      [dx, dy] = [dx * Math.cos(swing) - dy * Math.sin(swing), dx * Math.sin(swing) + dy * Math.cos(swing)];
    }
    ctx.translate(c.x + dx * shift + x, c.y + dy * shift + y);
    ctx.rotate(a);
    ctx.scale(k, k);
    ctx.translate(-c.x, -c.y);
  };
  /** `more` widens it a little, so that two blacks overlap where they meet. */
  const outline = (p: ConstructCut['prims'][number], more = 0) => {
    const B = CONSTRUCT_WIDE;
    ctx.beginPath();
    if (p.kind === 'line') {
      const x = p.nx * (p.d - more), y = p.ny * (p.d - more);
      ctx.moveTo(x - p.ny * B, y + p.nx * B);
      ctx.lineTo(x - p.ny * B + p.nx * B, y + p.nx * B + p.ny * B);
      ctx.lineTo(x + p.ny * B + p.nx * B, y - p.nx * B + p.ny * B);
      ctx.lineTo(x + p.ny * B, y - p.nx * B);
      ctx.closePath();
    } else {
      ctx.arc(p.x, p.y, p.r + (p.out ? -more : more), 0, Math.PI * 2);
      if (p.out) ctx.rect(-B, -B, B * 2, B * 2);
    }
  };
  /** Fill what a cut takes away. */
  const stamp = (i: number, u: number, x: number, y: number, more = 0) => {
    const { prims } = plan.cuts[i];
    ctx.save();
    carry(i, u, x, y);
    prims.forEach((p, k) => { outline(p, more); if (k < prims.length - 1) ctx.clip('evenodd'); else ctx.fill('evenodd'); });
    ctx.restore();
  };

  /** What cut 0 leaves standing: the block. */
  const block = (u: number, x: number, y: number) => {
    const p = plan.cuts[0].prims[0], B = CONSTRUCT_WIDE;
    ctx.save();
    carry(0, u, x, y);
    ctx.beginPath();
    if (p.kind === 'disc') ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    else {
      const ex = p.nx * p.d, ey = p.ny * p.d;
      ctx.moveTo(ex - p.ny * B, ey + p.nx * B);
      ctx.lineTo(ex - p.ny * B - p.nx * B, ey + p.nx * B - p.ny * B);
      ctx.lineTo(ex + p.ny * B - p.nx * B, ey - p.nx * B - p.ny * B);
      ctx.lineTo(ex + p.ny * B, ey - p.nx * B);
    }
    ctx.fill();
    ctx.restore();
  };

  const ground = () => {
    const clear = host.opts.ground === 'transparent';
    ctx.globalCompositeOperation = clear ? 'destination-out' : 'source-over';
    ctx.fillStyle = clear ? '#000' : host.opts.ground;
  };
  const solid = (css: string) => { ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = css; };
  /** The blade, thinning out into the ground when it is no wider than a hair. */
  const blade = (px: number) => {
    const o = host.opts;
    if (px >= 1 || o.ground === 'transparent') return solid(o.cutter);
    const a = rgba(o.cutter), b = rgba(o.ground), k = px * px;
    solid(`rgb(${[0, 1, 2].map((i) => Math.round((b[i] + (a[i] - b[i]) * k) * 255)).join(' ')})`);
  };
  const flood = () => ctx.fillRect(-CONSTRUCT_WIDE, -CONSTRUCT_WIDE, CONSTRUCT_WIDE * 2, CONSTRUCT_WIDE * 2);

  const frame = (zoom: number, angle: number, x = 0, y = 0) => {
    const px = canvas.width / host.width, s = scale() * zoom * px;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.translate(canvas.width / 2 + x * px, canvas.height / 2 + y * px);
    ctx.rotate(angle);
    ctx.scale(s, s);
  };

  const spot = (fx: number, fy: number, t: number): [number, number] => {
    const { zoom, angle } = camera(Math.min(t, host.score.hold)), s = scale() * zoom;
    const x = (fx - 0.5) * host.width / s, y = (fy - 0.5) * host.height / s;
    return [x * Math.cos(angle) + y * Math.sin(angle), -x * Math.sin(angle) + y * Math.cos(angle)];
  };
  const pick = (x: number, y: number, t: number, h: ConstructHand) => {
    let best = -1, near = Infinity;
    plan.cuts.forEach((c, i) => {
      if (reach(i, t) < 0.9) return;
      const d = Math.min(...c.prims.map((p) => constructSide(p, x - h.x[i], y - h.y[i])));
      // In the open: the smallest cut that is here. On the mark: the one whose edge is closest, discs first.
      const v = d > 0 ? Math.abs(c.area) * 1e-6 + (c.area < 0 ? 0.5 : 0) - 10 : -d * (c.kind === 'disc' || c.kind === 'body' ? 0.7 : 1);
      if (v < near) { near = v; best = i; }
    });
    return best;
  };

  return {
    layout(changed) {
      const o = host.opts;
      const letters = !!o.text.trim();
      if (letters) host.needFont(o.font, o.text);
      const aspect = Math.round(clamp(host.width / host.height, 0.5, 2.5) * 4) / 4;
      const before = plan;
      plan = constructPlanFor(o, aspect, letters && changed.has('font'));
      units = Math.max(2, plan.cuts.length + (plan.trim || plan.cuts.length < 2 ? 1 : 0));
      if (plan !== before) sim = null;
      sim?.forget(0);
      return units;
    },
    onInput: (t) => sim?.forget(t),
    draw({ t, clock }) {
      const { opts: o, score: s, width: W, height: H } = host;
      const lag = o.dwell;
      // When cut i goes in: the moment the staircase of the beat track reaches its number.
      const keys = s.tracks.beat.keys;
      starts = Array.from({ length: units }, (_, i) => {
        const k = keys.findIndex((q) => q.v >= i);
        if (k <= 0) return keys[0].t;
        const a = keys[k - 1], b = keys[k];
        return a.t + ((b.t - a.t) * (i - a.v)) / (b.v - a.v || 1);
      });
      const hand = host.input.touches.length ? (sim ??= new Sim(constructHands({ count: plan.cuts.length, spot, pick, weight: () => host.opts.weight, trail: () => host.opts.dwell }), host.input)).at(clock) : null;
      const moved = (i: number) => !!hand && (hand.held === i || !!hand.x[i] || !!hand.y[i] || !!hand.tx[i] || !!hand.ty[i]);
      const view = camera(Math.min(t, s.hold));
      const size = scale();

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      /** How far the blade has gone again, 0..1: the last track, seen from the moment this cut went home. */
      const gone = (i: number) => {
        const home = s.tracks.last.keys[3].t;
        if (i === units - 1) return at(s, 'open', t);
        const c = s.tracks[i > CONSTRUCT_BIG ? 'nick' : 'cut'].keys;
        return Math.min(1, at(s, 'open', t - (starts[i] + c[1].t - c[0].t) + home) * 1.8); // the last one takes its time
      };
      /** One cut at work: the blade goes in, stands, and leaves the ground showing. */
      const bite = (i: number) => {
        const c = plan.cuts[i], u = 1 - reach(i, t), v = gone(i), x = hand?.x[i] ?? 0, y = hand?.y[i] ?? 0;
        if (u >= 1) return;
        if (v >= 1) return;
        const sharp = v * (c.area > 0 ? c.reach * 2 : 1) * size * view.zoom > 1.2; // before that it would only put a pale rim round the blade
        if (v > 0 && !sharp) { solid(o.cutter); stamp(i, 0, x, y); return; }
        if (sharp && i === units - 1 && c.kind === 'cell' && c.area > 0) {
          // The last one was struck right through: it flies on behind the finished mark.
          ground(); flood();
          ctx.save();
          const l = v * (far() / view.zoom + Math.hypot(c.x, c.y) + c.reach);
          ctx.translate(-c.dx * l, -c.dy * l);
          solid(o.cutter); stamp(i, 0, x, y);
          ctx.restore();
          solid(o.ink); ctx.fill(plan.path, plan.shape.rule);
          return;
        }
        if (v > 0) { ground(); stamp(i, 0, x, y); }
        solid(o.cutter);
        if (c.area < 0 || !v) { stamp(i, v || u, x, y); return; }
        // Out of a hole it does not come back the way it came: it goes on, under the mark.
        ctx.save();
        carry(i, 0, x, y);
        for (const p of c.prims) { outline(p); ctx.clip('evenodd'); }
        ctx.translate(-c.dx * v * c.reach * 2.1, -c.dy * v * c.reach * 2.1);
        c.prims.forEach((p, k) => { outline(p); if (k < c.prims.length - 1) ctx.clip('evenodd'); else ctx.fill('evenodd'); });
        ctx.restore();
      };

      const exact = () => { ground(); flood(); solid(o.ink); ctx.fill(plan.path, plan.shape.rule); };
      const cut = (i: number, now: number, first = i === 0) => {
        const u = 1 - reach(i, now), v = 1 - reach(i, now - lag);
        const x = hand?.x[i] ?? 0, y = hand?.y[i] ?? 0, tx = hand?.tx[i] ?? 0, ty = hand?.ty[i] ?? 0;
        if (hand?.held === i) {
          solid(o.cutter);
          if (first) { flood(); solid(o.ink); block(u, x, y); } else stamp(i, u, x, y);
          return;
        }
        const px = (Math.abs(u - v) * (far() + 1) + Math.hypot(x - tx, y - ty)) * size;
        if (first) {
          if (u < 1 && px > 0.02) { blade(px); block(u, x, y); }
          if (v < 1) { solid(o.ink); block(v, tx, ty); }
          return;
        }
        if (u < 1 && px > 0.02) { blade(px); stamp(i, u, x, y); }
        if (v < 1) { ground(); stamp(i, v, tx, ty); }
      };

      const opened = at(s, 'open', t);
      const through = at(s, 'through', t), ahead = t > s.hold ? Math.max(through, at(s, 'through', t + Math.max(0.03, lag * 0.5))) : 0;
      if (opened >= 1) {
        if (t > s.hold && (through || ahead)) {
          // Through the opening, until its edge has passed all four corners. White is where the edge has been or will be.
          const [dx, dy, dr] = plan.gate, need = Math.max(1.5, (Math.hypot(W, H) / 2 / (dr * size)) * 1.06);
          const go = (p: number) => {
            const k = need ** p, stay = 1 - (1 - 1 / k) / (1 - 1 / need), a = o.turn * -0.012 * p;
            const c = Math.cos(a), q = Math.sin(a);
            frame(view.zoom * k, view.angle + a, size * view.zoom * (dx * stay - (dx * c - dy * q) * k), size * view.zoom * (dy * stay - (dx * q + dy * c) * k));
          };
          const { path, shape: { rule } } = plan;
          frame(1, 0); ground(); flood();
          if (through < 1) {
            // Less than a pixel apart they would only put a rim round the mark.
            if (Math.abs(ahead - through) * need * size < 3) { go(through); solid(o.ink); ctx.fill(path, rule); return; }
            solid(o.cutter);
            go(ahead); ctx.fill(path, rule);
            go(through); ctx.fill(path, rule);
            ctx.save();
            ctx.clip(path, rule);
            go(ahead); solid(o.ink); ctx.fill(path, rule);
            ctx.restore();
          }
          const start = camera(0);
          frame(start.zoom, start.angle);
          cut(0, t - s.end);
          return;
        }
        frame(view.zoom, view.angle);
        const away = plan.cuts.map((_, i) => i).filter(moved);
        if (!away.length) { exact(); return; }
        // The rest stays exact: only what the moved cuts had taken away is black again.
        solid(o.ink); flood();
        ctx.save();
        for (const i of away) {
          const c = plan.cuts[i];
          // Not inside this cut. For a cell that is: outside any of its sides, which even-odd cannot say in one go.
          if (c.prims.length === 1) { outline(c.prims[0]); ctx.rect(-CONSTRUCT_WIDE - 1, -CONSTRUCT_WIDE - 1, CONSTRUCT_WIDE * 2 + 2, CONSTRUCT_WIDE * 2 + 2); ctx.clip('evenodd'); }
        }
        ground(); flood();
        solid(o.ink); ctx.fill(plan.path, plan.shape.rule);
        ctx.restore();
        for (const i of away) if (plan.cuts[i].prims.length > 1) { solid(o.ink); stamp(i, 0, 0, 0, 1 / size); }
        plan.cuts.forEach((_, i) => { if (!moved(i)) { ground(); stamp(i, 0, 0, 0); } });
        for (const i of away) cut(i, t, false);
        return;
      }

      frame(view.zoom, view.angle);
      ground(); flood();
      cut(0, t);
      // What has been cut first, the blades on top of it.
      const at0 = plan.cuts.length === units ? units : units - 1;
      for (let i = 1; i < at0; i++) if (gone(i) > 0.02) { ground(); stamp(i, 0, hand?.x[i] ?? 0, hand?.y[i] ?? 0); }
      for (let i = 1; i < at0; i++) bite(i);
      if (at0 === units) return;
      const u = 1 - reach(units - 1, t);
      if (u >= 1) return;
      // One straight edge right through the picture, and behind it the mark as it was given.
      const R = far() * 1.02, side = (p: number) => {
        ctx.beginPath();
        ctx.save();
        ctx.rotate(-0.38 - view.angle);
        ctx.rect(-CONSTRUCT_WIDE, -CONSTRUCT_WIDE, CONSTRUCT_WIDE - R + 2 * R * p, CONSTRUCT_WIDE * 2);
        ctx.restore();
      };
      // It waits at the edge, then goes across in one stroke, as a broad band: some of the word can be read at any moment.
      const v = 1 - u, lead = (v < 0.62 ? v * 0.24 : 0.149 + (v - 0.62) * 2.24) + opened * CONSTRUCT_BAND;
      solid(o.cutter); side(lead); ctx.fill();
      ctx.save();
      side(lead - CONSTRUCT_BAND); ctx.clip();
      exact();
      ctx.restore();
    },
  };
}

const construct = define({
  id: 'construct',
  params,
  score,
  mount,
  poster: 1,
  ratio: 0.625,
  interactive: 'press',
  settle: 2,
  say: (o) => o.text.trim().replace(/\s*\n\s*/g, ' ') || '標誌',
});

export type ConstructOptions = NonNullable<Parameters<typeof construct>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { construct };
