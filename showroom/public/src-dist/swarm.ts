/**
 * 鳥群  Swarm
 * 九千隻椋鳥，一隻獵隼穿過去；合起來的時候是一個字。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { swarm } from './swarm';
 *   const piece = swarm('#stage', { text: 'AS ONE' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 swarm.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={swarm} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.48:1。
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
 * 軌道　falcon 獵隼航線、write 成字、turn 字的角度、pour 散開、ripple 暗波、zoom 鏡頭距離、pan 鏡頭跟隨
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 粗體、字數少最清楚。每個字分到一千隻以上，邊緣才會俐落；字太小時數量會自動減少。
 * · 成字之前先收成一條帶子，和字一樣寬，再從裡面打開筆畫；順序從左到右，在「成字」軌上調。
 * · 字停著的時候鳥還在飛：密度一波一波走過筆畫，邊緣偶爾有幾隻離隊再回來，所以每一格都不一樣。
 * · 字是斜斜掛在空中的，角度在「字的角度」軌上；設 0 就正對鏡頭。
 * · 「暗波」是真的傳過去的：一隻側身露出整片翅膀，旁邊看到才跟著側身。設 0 就只剩隊形。
 * · 天空可以設成透明，鳥、地平線和獵隼會留著，疊在照片上用。
 * · 鳥群是逐格模擬的，第一次直接跳到片尾要補算不到半秒，之後就有存檔。
 *
 * 選項
 *   text         'AS ONE'              文字，最多 40 字          文字：可換行；留空會排成一個環
 *   font         字重與字體名稱                                  字體
 *                '900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   count        9000                  1500–10000 隻             鳥的數量：字太小時會自動減少
 *   size         1                     0.7–1.8 ×                 鳥的大小
 *   ink          '#0a0a0a'             顏色                      鳥和地面顏色
 *   sky          '#e6e5e2'             顏色或 'transparent'      天空顏色
 *   hunter       '#f0240a'             顏色                      獵隼顏色
 *   land         'pylon'               pylon | trees | none      地平線
 *   loose        1                     0–2                       鬆散：低：緊密成團；高：散成煙
 *   fear         1                     0.4–1.8 ×                 驚嚇範圍：獵隼經過時讓開多大
 *   wave         1                     0–1.5 ×                   暗波：一隻側身，旁邊跟著側身，一路傳過去
 *   haze         0.55                  0–1                       空氣感：遠的鳥淡多少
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

/* ======================================================================== pieces/swarm/shaders */

/** The sky, and the land as a mask: red = near land, green = far land. */
const swarmSkyFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D land; uniform vec3 sky, ink; uniform vec4 pan; uniform float wide, bare, drift, foot;
${glslKit}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  vec2 p = (uv * 2.0 - 1.0) * vec2(wide, 1.0);
  vec2 q = p * pan.z + pan.xy;
  /* high overcast at dusk: lightest a hand above the horizon, long flat veils */
  float up = clamp((q.y - foot) / (1.0 - foot), 0.0, 1.0);
  float light = mix(1.03, 0.87, smoothstep(0.05, 1.2, up)) - 0.05 * exp(-up * 9.0);
  vec2 v = vec2(q.x * 0.75 + drift, q.y * 2.6 + 0.22 * q.x);
  float veil = noise(v + 3.0) * 0.62 + noise(v * vec2(2.3, 2.1) + 17.0) * 0.38;
  light *= 1.0 + (veil - 0.5) * 0.09 * smoothstep(0.0, 0.35, up + 0.1);
  light *= 1.0 - 0.045 * dot(uv - 0.5, uv - 0.5) * 4.0;
  vec3 c = sky * light;
  vec2 m = texture(land, uv * pan.w + 0.5 - 0.5 * pan.w + pan.xy * vec2(0.5 / wide, 0.5)).rg;
  c = mix(c, mix(sky, ink, 0.24), m.g * (1.0 - bare));
  c = mix(c, ink, m.r);
  o = vec4(clamp(c + dither(gl_FragCoord.xy), 0.0, 1.0), 1.0) * mix(1.0, m.r, bare);
}`;

/** One starling: two wings and a body, laid out in the picture from where it flies and how it leans. */
const swarmBirdVert = `#version 300 es
precision highp float; precision highp int;
layout(location = 0) in vec3 seat;
uniform highp sampler2D flock; uniform vec4 lens, view; uniform float span, open, clock, haze, beats;
out vec4 wings, spine; out vec4 at; out vec2 trail; out float dark;
void main() {
  int i = int(seat.z + 0.5);
  ivec2 t = ivec2((i % 256) * 3, i / 256);
  vec4 A = texelFetch(flock, t, 0), B = texelFetch(flock, t + ivec2(1, 0), 0), C = texelFetch(flock, t + ivec2(2, 0), 0);
  float away = max(0.6, lens.z - A.z), k = lens.z / away * lens.w * view.y * 0.5;
  vec2 mid = (A.xy - lens.xy) * k;
  float speed = length(B.xyz), still = 1.0 - smoothstep(0.25, 0.9, speed);
  vec3 f = normalize(B.xyz + vec3(cos(B.w), sin(B.w), 0.0) * (0.43 * still) + vec3(1e-4, 0.0, 0.0));
  vec3 r = normalize(cross(f, C.xyz + vec3(0.0, 1e-3, 0.0))), up = cross(r, f);
  /* a few quick beats, then a glide */
  float beat = 6.28319 * (A.w + clock * (floor(beats * (0.1 + 0.05 * fract(A.w * 37.0))) * 8.0 / view.w));
  float power = smoothstep(-0.5, 0.3, sin(beat * 0.125 + A.w * 40.0));
  float flap = sin(beat) * 0.75 * power + 0.12;
  float s = span * C.w * k, half_ = 0.5 * s;
  /* the faster, the closer it holds its wings */
  float tuck = smoothstep(0.9, 2.6, speed);
  half_ *= 1.0 - 0.5 * tuck; flap *= 1.0 - 0.8 * tuck;
  vec3 stroke = up * sin(flap) * half_, out_ = r * cos(flap) * half_, back = f * (-0.17 - 0.1 * tuck) * s;
  vec2 a = (stroke - out_ + back).xy, b = (stroke + out_ + back).xy, nose = f.xy * s * 0.22, tail = -f.xy * s * 0.27;
  /* the chord of a wing, as wide as it is seen */
  float ca = abs(a.x * f.y - a.y * f.x) / max(length(a), 1e-3), cb = abs(b.x * f.y - b.y * f.x) / max(length(b), 1e-3);
  trail = (B.xy + (A.xy - lens.xy) * B.z / away) * k * open * 0.6;
  float run = length(trail), most = s * 3.0;
  trail *= min(1.0, most / max(run, 1e-3));
  wings = vec4(a, b);
  spine = vec4(nose, tail);
  vec2 pad = abs(trail) * 0.5 + 0.13 * s + 1.0;
  vec2 lo = min(min(a, b), min(nose, tail)) - pad, hi = max(max(a, b), max(nose, tail)) + pad;
  vec2 p = mix(lo, hi, seat.xy);
  at = vec4(p, max(0.035, 0.155 * ca) * s, max(0.035, 0.155 * cb) * s);
  float fog = clamp(haze * (0.16 - A.z * 0.62), 0.0, 0.86);
  dark = (1.0 - fog) * (0.42 * s) / (0.42 * s + min(run, most) * 0.75);
  gl_Position = vec4((mid + p) * 2.0 / view.xy, 0.0, 1.0);
}`;
const swarmBirdFrag = `#version 300 es
precision highp float;
in vec4 wings, spine; in vec4 at; in vec2 trail; in float dark; out vec4 o;
uniform vec3 ink;
/* a tapering stroke, never thinner than a pixel: what is thinner gets paler instead */
float limb(vec2 p, vec2 a, vec2 b, float r0, float r1) {
  vec2 d = b - a;
  float h = clamp(dot(p - a, d) / max(dot(d, d), 1e-4), 0.0, 1.0), r = mix(r0, r1, h), fat = max(r, 0.5);
  return clamp(fat - length(p - a - d * h) + 0.5, 0.0, 1.0) * r / fat;
}
void main() {
  vec2 p = at.xy - trail * clamp(dot(at.xy, trail) / max(dot(trail, trail), 1e-4), -0.5, 0.5);
  float s = at.z + at.w;
  float c = max(limb(p, vec2(0.0), wings.xy, at.z, at.z * 0.22), limb(p, vec2(0.0), wings.zw, at.w, at.w * 0.22));
  c = max(c, limb(p, spine.xy, spine.zw, length(spine.xy - spine.zw) * 0.13 + 0.05, length(spine.xy - spine.zw) * 0.08 + 0.05));
  c = min(c * dark, 1.0);
  o = vec4(ink * c, c);
}`;

/** The falcon. */
const swarmHunterVert = `#version 300 es
precision highp float;
uniform vec4 box; uniform vec2 view; out vec2 p;
void main() { vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)); p = mix(box.xy, box.zw, c); gl_Position = vec4(p * 2.0 / view, 0.0, 1.0); }`;
const swarmHunterFrag = `#version 300 es
precision highp float;
in vec2 p; out vec4 o;
uniform vec4 joints[8]; uniform vec2 girth, trail; uniform vec3 ink; uniform float soft, looks;
float limb(vec2 q, vec2 a, vec2 b, float r0, float r1) {
  vec2 d = b - a;
  float h = clamp(dot(q - a, d) / max(dot(d, d), 1e-4), 0.0, 1.0);
  return length(q - a - d * h) - mix(r0, r1, h);
}
float wedge(vec2 q, vec2 a, vec2 b, vec2 c) {
  vec2 ab = b - a, bc = c - b, ca = a - c, qa = q - a, qb = q - b, qc = q - c;
  vec2 x = qa - ab * clamp(dot(qa, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0), y = qb - bc * clamp(dot(qb, bc) / max(dot(bc, bc), 1e-4), 0.0, 1.0), z = qc - ca * clamp(dot(qc, ca) / max(dot(ca, ca), 1e-4), 0.0, 1.0);
  float turn = ab.x * ca.y - ab.y * ca.x < 0.0 ? -1.0 : 1.0;
  vec2 d = min(min(vec2(dot(x, x), turn * (qa.x * ab.y - qa.y * ab.x)), vec2(dot(y, y), turn * (qb.x * bc.y - qb.y * bc.x))), vec2(dot(z, z), turn * (qc.x * ca.y - qc.y * ca.x)));
  return -sqrt(d.x) * (d.y > 0.0 ? 1.0 : -1.0);
}
/* one wing: arm and hand, from the shoulder over the wrist to the tip and back along the feathers */
float wing(vec2 q, vec2 shoulder, vec2 wrist, vec2 bend, vec2 root, vec2 tip) {
  return min(min(wedge(q, shoulder, wrist, bend), wedge(q, shoulder, bend, root)), wedge(q, wrist, tip, bend));
}
float bird(vec2 q) {
  vec2 nose = joints[0].xy, chest = joints[0].zw, rump = joints[1].xy, tailA = joints[1].zw, tailB = joints[2].xy;
  float d = min(limb(q, nose, chest, girth.x * 0.55, girth.x), limb(q, chest, rump, girth.x, girth.x * 0.55));
  d = min(d, wedge(q, chest, tailA, tailB));
  d = min(d, wing(q, joints[2].zw, joints[3].zw, joints[4].zw, joints[5].zw, joints[6].zw) - girth.y);
  d = min(d, wing(q, joints[3].xy, joints[4].xy, joints[5].xy, joints[6].xy, joints[7].xy) - girth.y);
  float e = clamp(0.5 - d / soft, 0.0, 1.0);
  return e * e * (3.0 - 2.0 * e);
}
void main() {
  float e = 0.0;
  for (int i = 0; i < 24; i++) {
    float k = (float(i) + 0.5) / looks - 0.5;
    if (float(i) < looks) e += bird(p - trail * k);
  }
  e /= looks;
  o = vec4(ink * e, e);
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

/* ======================================================================== pieces/swarm/setting */

/**
 * The word as birds know it: a place for each of them, and which way the side of its stroke lies.
 * Lengths are in half stage heights, y up, the middle of the stage at 0.
 */
interface SwarmWord {
  count: number;
  /** Half the width of the stage. */
  wide: number;
  /** One place per bird: x, y. */
  seat: Float32Array;
  /** Wing span that fills the letters. */
  span: number;
  /** The map of the letters: distance to the edge (negative inside), `cols` by `rows` cells. */
  cols: number;
  rows: number;
  cell: number;
  edge: Float32Array;
  /** Towards the middle of the stroke, 1 long at the edge and 0 on its spine. */
  inX: Float32Array;
  inY: Float32Array;
  /** Where the middle of the word goes when it is turned (sine and cosine of the angle), so that both ends stay in the picture. */
  middle: (s: number, c: number) => number;
  left: number;
  top: number;
  /** How far a bird keeps from the edge of its letter, and how far the edge can be, in cells. */
  keep: number;
  deepest: number;
  glyphs: number;
}

/** Distance from the lens to the flock, in half stage heights: a long lens. */
const SWARM_EYE = 4.6;
/** The word is laid out for its widest pose. */
const SWARM_TURNED = (19 * Math.PI) / 180;
/** Where the two ends of a turned word of this half width are seen. */
function swarmEnds(half: number, s: number, c: number) {
  return [(-half * c * SWARM_EYE) / (SWARM_EYE - half * s), (half * c * SWARM_EYE) / (SWARM_EYE + half * s)];
}
/** Width of a word that fills this sky when it is turned. */
function swarmFit(wide: number) {
  let half = wide;
  for (let i = 0; i < 8; i++) { const [a, b] = swarmEnds(half, Math.sin(SWARM_TURNED), Math.cos(SWARM_TURNED)); half *= (1.74 * wide) / (b - a); }
  return half * 2;
}

interface SwarmType { size: number; blocks: { block: TextBlock; x: number; y: number }[]; ring: number }

/** One size for all lines, as large as the sky allows; words go on lines of their own when the stage is tall. */
function swarmType(source: string, font: string, W: number, H: number): SwarmType {
  const text = source.trim(), P = 100;
  const none = { size: 0, blocks: [], ring: Math.min(W, H) * 0.3 };
  if (!text) return none;
  const given = text.split('\n').map((l) => l.trim()).filter(Boolean), ways: string[][] = [];
  if (given.length > 1) ways.push(given);
  else {
    const loose = graphemes(text).some(isCjk), parts = loose ? graphemes(text).filter((c) => c.trim()) : text.split(/\s+/);
    const total = parts.reduce((a, q) => a + graphemes(q).length, 0);
    for (let rows = 1; rows <= Math.min(6, parts.length); rows++) {
      const lines: string[] = [];
      let line: string[] = [], used = 0;
      parts.forEach((q, i) => {
        line.push(q);
        used += graphemes(q).length;
        if (lines.length < rows - 1 && (used >= (total * (lines.length + 1)) / rows - 0.5 || parts.length - 1 - i === rows - lines.length - 1)) { lines.push(line.join(loose ? '' : ' ')); line = []; }
      });
      if (line.length) lines.push(line.join(loose ? '' : ' '));
      ways.push(lines);
    }
  }
  const ctx = measurer(font, P);
  let best: SwarmType = none, most = 0;
  for (const lines of ways) {
    const set = lines.map((l) => {
      const block = layoutText(l, { font, size: P, tracking: 0.005 });
      measurer(font, P);
      // A flock has no use for wide word spaces.
      let tight = 0;
      for (const q of block.glyphs) { q.x -= tight; if (q.ch === ' ') tight += ctx.measureText(' ').width * 0.35; }
      let l0 = 1e9, r0 = -1e9, up = 0, down = 0;
      for (const q of block.glyphs) {
        const m = ctx.measureText(q.ch);
        l0 = Math.min(l0, q.x - m.actualBoundingBoxLeft); r0 = Math.max(r0, q.x + m.actualBoundingBoxRight);
        up = Math.max(up, m.actualBoundingBoxAscent); down = Math.max(down, m.actualBoundingBoxDescent);
      }
      return { block, l: l0, r: r0, up, down };
    }).filter((q) => q.r > q.l);
    if (!set.length) continue;
    const gap = P * 0.17, w = Math.max(...set.map((q) => q.r - q.l)), h = set.reduce((a, q) => a + q.up + q.down, 0) + gap * (set.length - 1);
    const k = Math.min(swarmFit(W / H) * H * 0.5 / w, (H * 0.6) / h);
    if (k <= most * (1 + 0.12 * (lines.length - 1))) continue;   // another line has to be worth it
    most = k;
    let y = -h / 2;
    best = { size: P * k, ring: 0, blocks: set.map((q) => { const at = { block: q.block, x: -(q.l + q.r) / 2, y: y + q.up }; y += q.up + q.down + gap; return at; }) };
  }
  return best;
}

/** Most of the sky lies above the horizon, so the word stands a little above the middle. */
const SWARM_HIGH = 0.1;

function swarmWord(text: string, font: string, W: number, H: number, want: number, size: number, seed: number): SwarmWord {
  const set = swarmType(text, font, W, H), unit = H / 2;
  const k = Math.min(1.25, 640 / Math.max(W, H)), cols = Math.ceil(W * k), rows = Math.ceil(H * k), cell = 1 / (k * unit);
  const c = document.createElement('canvas');
  c.width = cols; c.height = rows;
  const pen = c.getContext('2d', { willReadFrequently: true })!;
  pen.translate(cols / 2, rows / 2 - SWARM_HIGH * unit * k);
  if (set.ring) { pen.lineWidth = set.ring * k * 0.34; pen.beginPath(); pen.arc(0, 0, set.ring * k * 0.86, 0, 7); pen.stroke(); }
  else {
    pen.scale((k * set.size) / 100, (k * set.size) / 100);
    pen.font = fontAt(font, 100);
    for (const b of set.blocks) for (const q of b.block.glyphs) pen.fillText(q.ch, b.x + q.x, b.y);
  }
  const rgba = pen.getImageData(0, 0, cols, rows).data, data = new Uint8ClampedArray(cols * rows);
  let ink = 0;
  for (let i = 0; i < data.length; i++) { data[i] = rgba[i * 4 + 3]; ink += data[i] / 255; }
  const edge = distanceField({ data, width: cols, height: rows });

  /* depth inside the strokes, softened: its slope points away from the nearest side */
  let deep = Float32Array.from(edge, (d) => Math.max(0, -d)), swap = new Float32Array(deep.length);
  let most = 1;
  for (const d of deep) if (d > most) most = d;
  const r = Math.max(1, Math.round(Math.min(5, most * 0.4)));
  for (let pass = 0; pass < 2; pass++) for (const [step, line, long, count] of [[1, cols, cols, rows], [cols, 1, rows, cols]]) {
    for (let j = 0; j < count; j++) {
      let sum = 0;
      const from = j * line;
      for (let i = -r; i <= r; i++) sum += i >= 0 && i < long ? deep[from + i * step] : 0;
      for (let i = 0; i < long; i++) {
        swap[from + i * step] = sum / (2 * r + 1);
        sum += (i + r + 1 < long ? deep[from + (i + r + 1) * step] : 0) - (i - r >= 0 ? deep[from + (i - r) * step] : 0);
      }
    }
    [deep, swap] = [swap, deep];
  }
  const inX = new Float32Array(deep.length), inY = new Float32Array(deep.length);
  for (let y = 1; y < rows - 1; y++) for (let x = 1; x < cols - 1; x++) {
    const i = y * cols + x, gx = deep[i + 1] - deep[i - 1], gy = deep[i - cols] - deep[i + cols], l = Math.max(Math.hypot(gx, gy), 1);
    inX[i] = gx / l; inY[i] = gy / l;
  }

  /* as many birds as asked for, unless the letters are too small to hold them */
  const area = ink * cell * cell, small = 2.3 / unit;
  let count = Math.max(300, Math.min(want, Math.round((1.6 * area) / (0.3 * small * small))));
  let span = Math.sqrt((1.6 * area) / (0.3 * count)) * size;
  span = Math.min(Math.max(span, small), most * cell * 0.75);
  /* even places: a loose honeycomb over the ink, a wing away from the edge */
  const next = stream(seed + 5), keep = Math.min(span * 0.36, most * cell * 0.45) / cell;
  let list: number[] = [], pitch = Math.sqrt((ink * 1.1547) / count) * 0.94;
  for (let round = 0; round < 7; round++) {
    list = [];
    for (let row = 0, y = pitch * 0.3; y < rows; y += pitch * 0.866, row++) for (let x = (row & 1) * pitch * 0.5; x < cols; x += pitch) {
      const X = x + (next() - 0.5) * pitch * 0.75, Y = y + (next() - 0.5) * pitch * 0.75, i = Math.floor(Y) * cols + Math.floor(X);
      if (X >= 1 && Y >= 1 && X < cols - 1 && Y < rows - 1 && edge[i] < -keep) list.push(X, Y);
    }
    const n = list.length / 2;
    if (Math.abs(n / count - 1) < 0.03 || n < 2) break;
    pitch *= Math.sqrt(n / count);
  }
  if (list.length < 4) list = [cols / 2, rows / 2, cols / 2 + 1, rows / 2];
  count = list.length / 2;
  const seat = new Float32Array(count * 2), left = -(cols / 2) * cell, top = (rows / 2) * cell;
  for (let i = 0; i < count; i++) { seat[i * 2] = left + list[i * 2] * cell; seat[i * 2 + 1] = top - list[i * 2 + 1] * cell; }
  let half = 0.1;
  for (let i = 0; i < count; i++) half = Math.max(half, Math.abs(seat[i * 2]));
  const middle = (s: number, c: number) => { const [a, b] = swarmEnds(half, s, c); return -(a + b) / 2; };
  return { count, wide: W / H, seat, span, cols, rows, cell, edge, inX, inY, middle, left, top, keep, deepest: most, glyphs: set.blocks.reduce((a, b) => a + b.block.glyphs.length, 0) };
}

/* ========================================================================== pieces/swarm/flock */

/**
 * The flock. Every bird is a body with a speed it cannot change at once. It answers its neighbours (how fast they fly,
 * how close they are, whether they are startled), the falcon, and one place of its own: in the moving body of the flock,
 * or in a letter. Neighbours are read from a coarse grid of the air, so thousands of birds cost a few milliseconds a step.
 */
const SWARM_DT = 1 / 25;
/** Steps over which the way out melts into the way in. */
const SWARM_HOME = 22;

/** Eddies the falcon leaves in the word when it goes through: x in half widths, y, size, strength (positive = anticlockwise). */
const SWARM_WAKE = [[0.62, 0.42, 0.34, -2.5], [0.3, -0.12, 0.36, 2.9], [-0.12, 0.4, 0.34, -2.7], [-0.52, -0.06, 0.34, 2.4], [-0.86, 0.36, 0.3, -1.8]];

/** What the score says at one moment. */
interface SwarmCue {
  /** Falcon's place on its round. */
  round: number;
  /** How far the word has been written, and let go again, 0..1. */
  write: number;
  pour: number;
  /** A start that goes through the flock when it passes 0.5. */
  ripple: number;
  /** Time of the flock's own body: 0 = first frame. */
  body: number;
  /** How far the word is turned away from us, in degrees. */
  turn: number;
}
interface SwarmFeel { loose: number; fear: number; wave: number; seed: number; end: number }

/** The wind. Birds that hold their place in the sky fly against it. */
const SWARM_WIND = [0.42, 0.1];

/** Sine from a table: it is asked for some ten million times. */
const swarmSines = Float32Array.from({ length: 2048 }, (_, i) => Math.sin((i / 2048) * 2 * Math.PI));
const swarmSin = (a: number) => swarmSines[(a * 325.94932345220167 + 1048576.5) & 2047];
const swarmCos = (a: number) => swarmSines[(a * 325.94932345220167 + 1049088.5) & 2047];

/** Fields of the state, one number per bird each. */
const swarmField = { x: 0, y: 1, z: 2, u: 3, v: 4, w: 5, px: 6, py: 7, pz: 8, pu: 9, pv: 10, pw: 11, ax: 12, ay: 13, az: 14, p: 15, lost: 16 };
const SWARM_FIELDS = 17;

interface SwarmState {
  n: Float32Array;
  /** The falcon: place, speed, the same one step ago, and how much it still belongs to the hand. */
  f: Float64Array;
  hand: number;
  down: boolean;
}

/* ---- the body of the flock: a flat tube of air, bent, twisted along its length and rolling ---- */

const SWARM_SLICES = 48;
/** For every slice: middle, long half axis, short half axis. `drawn` = pulled together into one twisted band. */
function swarmBody(out: Float32Array, time: number, wide: number, drawn = 0) {
  const t = time + 0.5;   // the film opens on one of its better shapes
  const land = clamp((wide - 0.6) / 0.7), tilt = mix(1.0, 0.13, land), long = mix(0.58, Math.min(1.14, wide * 0.74), land), fat = mix(0.205, 0.4, land);
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  for (let k = 0; k <= SWARM_SLICES; k++) {
    const u = (k / SWARM_SLICES) * 2 - 1, r = Math.sqrt(Math.max(0, 1 - u * u)) ** 0.85;
    const bend = 0.19 * Math.sin(2.1 * u + 0.75 * t + 0.4) - 0.05 * Math.cos(5.2 * u - 1.3 * t), deep = 0.36 * Math.sin(1.7 * u - 0.5 * t + 1.1);
    const along = long * (u + 0.07 * Math.sin(2.6 * u + 0.9 * t));
    const th = 0.62 + 2.15 * u + 0.62 * t + 0.35 * Math.sin(2.4 * u - 1.6 * t) + drawn * (2.3 * u + 0.5), breath = 1 + 0.07 * Math.sin(1.9 * t + u * 2);
    const A = fat * r * breath * (1.08 - 0.26 * u) * (1 - 0.3 * drawn), B = 0.105 * r * (1.1 + 0.3 * Math.sin(3 * u + t));
    const c = Math.cos(th), s = Math.sin(th), o = k * 9;
    out[o] = along * ct - bend * st * mix(0.75, 1, land) + mix(-0.05, 0.03, land); out[o + 1] = along * st + bend * ct + 0.13; out[o + 2] = deep;
    out[o + 3] = -st * c * A; out[o + 4] = ct * c * A; out[o + 5] = s * A * 1.15;
    out[o + 6] = st * s * B; out[o + 7] = -ct * s * B; out[o + 8] = c * B * 1.15;
  }
}

/* ---- the falcon's round ---- */

/** Stops on the round: x in half widths, y, z. It hangs, stoops, turns low on the left, runs under the word, climbs, waits; turns, goes through the word, and climbs back over the top. */
const SWARM_STOPS = [
  [0.62, 0.72, -0.9], [0.36, 0.83, -0.75], [-0.02, 0.12, 0], [-0.5, -0.42, 0.45], [-0.62, -0.5, 0.95], [-0.45, -0.42, 1.05], [0.3, -0.36, 0.6], [0.7, 0.14, 0.95], [0.84, 0.7, -0.2],
  [0.6, 0.83, -0.95], [0.38, 0.72, -0.8], [0.52, 0.4, -0.35], [0.12, 0.08, 0], [-0.6, 0.12, 0.35], [-0.76, 0.56, 0.1], [-0.35, 0.9, -0.7], [0.4, 0.9, -1.25], [0.72, 0.8, -1.2],
];
function swarmFalcon(v: number, wide: number, turn: number, lift: number, out: Float64Array) {
  const n = SWARM_STOPS.length, i = Math.floor(v), f = v - i, p = (k: number) => SWARM_STOPS[(((i + k) % n) + n) % n];
  const a = p(-1), b = p(0), c = p(1), d = p(2);
  for (let k = 0; k < 3; k++) {
    const m0 = (c[k] - a[k]) / 2, m1 = (d[k] - b[k]) / 2, g = c[k] - b[k];
    out[k] = b[k] + f * (m0 + f * (3 * g - 2 * m0 - m1 + f * (m0 + m1 - 2 * g)));
  }
  out[0] = out[0] * wide + 0.075 * Math.min(1, wide) * Math.cos(turn);
  out[1] += 0.05 * Math.sin(turn) + lift * smooth(7, 8.2, v) * (1 - smooth(10, 10.9, v));   // above a tall word it waits higher
}

/* ---- the world ---- */

function swarmWorld(word: SwarmWord, feel: SwarmFeel, cue: (t: number) => SwarmCue, pick: (x: number, y: number, t: number) => [number, number], eye: number) {
  const N = word.count, { wide } = word, dt = SWARM_DT, S = SWARM_FIELDS;
  const o = Object.fromEntries(Object.entries(swarmField).map(([k, i]) => [k, i * N])) as Record<keyof typeof swarmField, number>;

  /* where each bird belongs in the body: slice, and its place in the slice */
  const slice = new Float32Array(N), ca = new Float32Array(N), sa = new Float32Array(N), deep = new Float32Array(N), nerve = new Float32Array(N), late = new Float32Array(N), jx0 = new Float32Array(N), jy0 = new Float32Array(N), jz0 = new Float32Array(N);
  const table = new Float32Array((SWARM_SLICES + 1) * 9), before = new Float32Array((SWARM_SLICES + 1) * 9);
  const bodyAt = (i: number, tab: Float32Array, c: number, s: number, out: number[]) => {
    const k = Math.min(SWARM_SLICES - 1, Math.floor(slice[i])), f = slice[i] - k, q = k * 9, a = ca[i] * c - sa[i] * s, b = sa[i] * c + ca[i] * s;
    for (let e = 0; e < 3; e++) {
      const m = tab[q + e] + (tab[q + 9 + e] - tab[q + e]) * f, l = tab[q + 3 + e] + (tab[q + 12 + e] - tab[q + 3 + e]) * f, h = tab[q + 6 + e] + (tab[q + 15 + e] - tab[q + 6 + e]) * f;
      out[e] = m + l * a + h * b;
    }
  };
  for (let i = 0; i < N; i++) {
    // Evenly scattered (Roberts' sequence), denser towards the skin so that folds draw dark lines.
    const blur = 5 / Math.cbrt(N), shake = (e: number) => 1 + (hash(i, e, feel.seed) - 0.5) * blur;
    const q1 = (0.5 + (i + 1) * 0.8191725134 + shake(1)) % 1, q2 = (0.5 + (i + 1) * 0.6710436067 + shake(2)) % 1, q3 = (0.5 + (i + 1) * 0.5497004779 + shake(8)) % 1;
    let u = q1 * 2 - 1;
    for (let k = 0; k < 3; k++) { const g = (u * (3 - u * u)) / 2 - (q1 * 2 - 1), d = 1.5 * (1 - u * u) + 0.02; u = clamp(u - g / d, -1, 1); }   // even in volume: thin at the tips
    slice[i] = ((u + 1) / 2) * SWARM_SLICES * 0.99999;
    const r = q2 ** 0.42, a = q3 * 2 * Math.PI, stray = hash(i, 3, feel.seed) < 0.03 ? 1.25 + 0.5 * hash(i, 4) : 1;
    ca[i] = r * Math.cos(a) * stray; sa[i] = r * Math.sin(a) * stray;
    deep[i] = (hash(i, 5, feel.seed) - 0.5) * 0.16;
    nerve[i] = 0.75 + 0.5 * hash(i, 6, feel.seed);
    late[i] = hash(i, 7, feel.seed);
    // Everybody reads the grid from a slightly different spot, so its cells never show.
    jx0[i] = hash(i, 21, feel.seed); jy0[i] = hash(i, 22, feel.seed); jz0[i] = hash(i, 23, feel.seed);
  }
  /* who takes which place in the word: the flock keeps its order, left to right and top to bottom. The birds are numbered in this order too, so that neighbours in the air are neighbours in memory. */
  const seatX = new Float32Array(N), seatY = new Float32Array(N);
  {
    swarmBody(table, 2.2, wide);
    const at = new Float32Array(N * 2), out = [0, 0, 0], strip = Math.ceil(N / Math.max(4, Math.round(Math.sqrt(N) * 0.55)));
    for (let i = 0; i < N; i++) { bodyAt(i, table, 1, 0, out); at[i * 2] = out[0]; at[i * 2 + 1] = out[1]; }
    /* numbers sort faster than comparisons: the place in front, who it is behind */
    const sorted = (ids: ArrayLike<number>, p: Float32Array, e: number) => Float64Array.from(ids, (i) => Math.round((p[i * 2 + e] + 64) * 1e5) * 65536 + i).sort().map((k) => k % 65536);
    const order = (p: Float32Array) => {
      const ids = sorted(Array.from({ length: N }, (_, i) => i), p, 0);
      for (let k = 0; k < N; k += strip) ids.set(sorted(ids.slice(k, k + strip), p, 1), k);
      return ids;
    };
    const birds = order(at), seats = order(word.seat);
    for (const own of [slice, ca, sa]) { const was = own.slice(); for (let k = 0; k < N; k++) own[k] = was[birds[k]]; }
    for (let k = 0; k < N; k++) { seatX[k] = word.seat[seats[k] * 2]; seatY[k] = word.seat[seats[k] * 2 + 1]; }
  }
  /** When the word reaches this bird, and when it is let go, 0..1. */
  const writes = new Float32Array(N), pours = new Float32Array(N);
  let half = 0.1, foot = 1, head = -1;
  for (let i = 0; i < N; i++) { half = Math.max(half, Math.abs(seatX[i])); foot = Math.min(foot, seatY[i]); head = Math.max(head, seatY[i]); }
  for (let i = 0; i < N; i++) {
    const x = seatX[i] / half, y = seatY[i];
    writes[i] = clamp(0.5 + 0.4 * x + 0.2 * (late[i] - 0.5));
    pours[i] = clamp(0.5 - 0.36 * x - 0.22 * y + 0.24 * (late[i] - 0.5));
  }

  /* how deep in the stroke a bird sits: at its side everybody keeps the line, further in there is room to move */
  const core = new Float32Array(N), course = new Float32Array(N), outX = new Float32Array(N), outY = new Float32Array(N), rovers = 80 / N;
  for (let i = 0; i < N; i++) {
    const { cols, rows, cell } = word, j = Math.min(rows - 1, Math.max(0, ((word.top - seatY[i]) / cell) | 0)) * cols + Math.min(cols - 1, Math.max(0, ((seatX[i] - word.left) / cell) | 0));
    core[i] = smooth(0, 1, (-word.edge[j] - word.keep) / (word.deepest - word.keep));
    // Some twenty at the side leave the line now and then, fly a loop, and come back.
    if (core[i] < 0.25 && hash(i, 35, feel.seed) < rovers) { outX[i] = -word.inX[j]; outY[i] = -word.inY[j]; }
    // Who holds his place looks into the wind, and along his stroke.
    const ix = word.inX[j], iy = word.inY[j], side = -iy * SWARM_WIND[0] + ix * SWARM_WIND[1] < 0 ? -1.3 : 1.3;
    course[i] = Math.atan2(SWARM_WIND[1] + side * ix * 0.4, SWARM_WIND[0] - side * iy * 0.4) + (hash(i, 33, feel.seed) + hash(i, 34, feel.seed) - 1) * 0.6;
  }
  const windX = course.map((a) => 0.43 * Math.cos(a)), windY = course.map((a) => 0.43 * Math.sin(a));
  /* the band the flock lies in before the letters open: the same order, but evenly full, thin at both ends */
  const ribbonX = new Float32Array(N), ribbonY = new Float32Array(N), tall = Math.min(0.19, (head - foot) * 0.3), rank = Math.ceil(N / Math.max(4, Math.round(Math.sqrt(N) * 0.55)));
  Float64Array.from(seatX, (x, i) => Math.round((x + 64) * 1e5) * 65536 + i).sort().forEach((key, k) => {
    const i = key % 65536, strip = Math.floor(i / rank), here = Math.min(rank, N - strip * rank), e = ((k + 0.5) / N) * 2 - 1;
    ribbonX[i] = e * half; ribbonY[i] = (((i - strip * rank + 0.5) / here) * 2 - 1) * tall * Math.sqrt(1 - Math.abs(e) ** 3 * 0.9) * (0.9 + 0.2 * late[i]);
  });
  /* in thin strokes there is less room for everything */
  const slim = Math.min(1, (word.deepest * word.cell) / 0.075);

  /* the grid of the air */
  const h = 0.13, gx = Math.ceil((2 * wide + 0.9) / h), gy = Math.ceil(2.5 / h), gz = Math.ceil(2.1 / h), x0 = -wide - 0.45, y0 = -1.1, z0 = -1.05, K = 5;
  const cells = gx * gy * gz;
  let air = new Float32Array(cells * K), other = new Float32Array(cells * K);
  /* slow eddies in it: the curl of a few crossing waves */
  const eddy = new Float32Array(cells * 3);
  for (let k = 0; k < 9; k++) {
    const r = (e: number) => hash(k, e, feel.seed) * 2 - 1, f = k < 4 ? 3.2 : 7.5, kx = r(1) * f, ky = r(2) * f, kz = r(3) * f, a = r(4), b = r(5), c = r(6), s = (k < 4 ? 1 : 0.55) / Math.hypot(kx, ky, kz), phase = r(7) * 3.14;
    const ex = s * (ky * c - kz * b), ey = s * (kz * a - kx * c), ez = s * (kx * b - ky * a);
    for (let z = 0, i = 0; z < gz; z++) for (let y = 0; y < gy; y++) for (let x = 0; x < gx; x++, i += 3) {
      const q = swarmCos(kx * (x0 + x * h) + ky * (y0 + y * h) + kz * (z0 + z * h) + phase);
      eddy[i] += q * ex; eddy[i + 1] += q * ey; eddy[i + 2] += q * ez;
    }
  }
  const usual = (N * h * h * h) / 0.42;   // birds per cell in a flock at ease
  const strides = [K, gx * K, gx * gy * K];
  /** Every how-many-th bird flies: all of them, except in the rehearsal. */
  let pace = 1;
  let was = [0, 0, 0, 0, 0, 0];
  function settleAir(n: Float32Array) {
    /* wipe only what was written the last time */
    for (let z = Math.max(0, was[2] - 3); z <= Math.min(gz - 1, was[5] + 3); z++) for (let y = Math.max(0, was[1] - 3); y <= Math.min(gy - 1, was[4] + 3); y++) {
      const row = gx * (y + gy * z) * K, from = row + Math.max(0, was[0] - 3) * K, to = row + Math.min(gx, was[3] + 4) * K;
      air.fill(0, from, to); other.fill(0, from, to);
    }
    let lx = gx, ly = gy, lz = gz, mx = 0, my = 0, mz = 0;
    for (let i = 0; i < N; i += pace) {
      const cx = Math.min(gx - 2, Math.max(1, ((n[o.x + i] - x0) / h + jx0[i]) | 0)), cy = Math.min(gy - 2, Math.max(1, ((n[o.y + i] - y0) / h + jy0[i]) | 0)), cz = Math.min(gz - 2, Math.max(1, ((n[o.z + i] - z0) / h + jz0[i]) | 0));
      if (cx < lx) lx = cx; if (cx > mx) mx = cx;
      if (cy < ly) ly = cy; if (cy > my) my = cy;
      if (cz < lz) lz = cz; if (cz > mz) mz = cz;
      const c = (cx + gx * (cy + gy * cz)) * K, p = n[o.p + i];
      air[c]++; air[c + 1] += n[o.u + i]; air[c + 2] += n[o.v + i]; air[c + 3] += n[o.w + i];
      if (p > 0) air[c + 4]++;
    }
    was = [lx, ly, lz, mx, my, mz];
    /* spread it to the cells beside, only where there is anybody */
    for (const s of strides) {
      const from = air, to = other;
      for (let z = Math.max(1, lz - 2); z <= Math.min(gz - 2, mz + 2); z++) for (let y = Math.max(1, ly - 2); y <= Math.min(gy - 2, my + 2); y++) {
        const row = gx * (y + gy * z), end = (row + Math.min(gx - 1, mx + 3)) * K;
        for (let c = (row + Math.max(1, lx - 2)) * K; c < end; c++) to[c] = from[c] * 0.5 + (from[c - s] + from[c + s]) * 0.25;
      }
      air = to; other = from;
    }
  }

  const hover = (4 * Math.PI) / feel.end;   // twice round a small circle in the whole film
  const ride = new Float64Array(3), ride2 = new Float64Array(3);
  const middle = (foot + head) / 2, lift = clamp(head - 0.5, 0, 0.13);
  const snug = mix(0.62, 1, clamp((wide - 0.6) / 0.7)), radius = 0.43 * feel.fear * snug;
  const fine = 0.04, wx = Math.ceil((gx * h) / fine), wy = Math.ceil((gy * h) / fine), wake = new Float32Array(wx * wy * 2);
  for (const [ex, ey, long, spin] of SWARM_WAKE) for (let y = 0, i = 0; y < wy; y++) for (let x = 0; x < wx; x++, i += 2) {
    const size = long * snug, rx = x0 + (x + 0.5) * fine - ex * wide, ry = y0 + (y + 0.5) * fine - ey, b = (spin * Math.exp(-(rx * rx + ry * ry) / (size * size))) / long;
    wake[i] -= b * ry; wake[i + 1] += b * rx;
  }
  /* two slow swells that run through the letters: where they press, birds stand close and show their wings */
  const swell = [[0.95, 0.3, 0.92, 0.62], [-0.45, 0.9, 0.57, 0.4]].map(([kx, ky, long, speed]) => {
    const k = (2 * Math.PI) / long, d = Math.hypot(kx, ky);
    return { kx: (k * kx) / d, ky: (k * ky) / d, w: k * speed, x: (0.12 * slim * kx) / d / k, y: (0.12 * slim * ky) / d / k };
  }), [s1, s2] = swell;

  function step(s: SwarmState, t: number, input: Pick<InputTrack, 'at'> | null, says = cue) {
    const { x: X0, y: Y0, z: Z0, u: U0, v: V0, w: W0, ax: AX0, ay: AY0, az: AZ0, p: P0, lost: LOST0 } = o;
    const { n, f } = s, q = says(t + dt), last = says(t);
    n.copyWithin(o.px, 0, 6 * N);
    /* the falcon */
    for (let k = 0; k < 6; k++) f[6 + k] = f[k];
    swarmFalcon(q.round, wide, (t + dt) * hover, lift, ride);
    const touch = input?.at(t);
    if (touch?.down) {
      const [tx, ty] = pick(touch.x, touch.y, t), g = 1 / (1 + 34 * dt + 300 * dt * dt);
      f[3] = (f[3] + 300 * dt * (tx - f[0])) * g; f[4] = (f[4] + 300 * dt * (ty - f[1])) * g; f[5] = (f[5] + 300 * dt * (0 - f[2])) * g;
      s.hand = 1;
    } else if (s.hand > 0) {
      // Let go, it flies on, and finds its way back to its round.
      const w = 2.2 + 5 * (1 - s.hand), g = 1 / (1 + 1.7 * w * dt + w * w * dt * dt);
      for (let k = 0; k < 3; k++) f[3 + k] = (f[3 + k] + w * w * dt * (ride[k] - f[k])) * g;
      s.hand = Math.max(0.001, s.hand - dt / 1.6);
      if (Math.hypot(ride[0] - f[0], ride[1] - f[1], ride[2] - f[2]) < 0.02) s.hand = 0;
    }
    s.down = !!touch?.down;
    if (s.hand > 0) for (let k = 0; k < 3; k++) f[k] += f[3 + k] * dt;
    else {
      swarmFalcon(says(t + 2 * dt).round, wide, (t + 2 * dt) * hover, lift, ride2);
      for (let k = 0; k < 3; k++) { f[k] = ride[k]; f[3 + k] = (ride2[k] - ride[k]) / dt; }
    }
    const [fx, fy, fz, fu, fv, fw] = f, rush = Math.hypot(fu, fv, fw), menace = smooth(0.15, 1.5, rush), R = radius * (0.34 + 0.66 * menace);
    const dx = fu / (rush + 1e-6), dy = fv / (rush + 1e-6), dz = fw / (rush + 1e-6);

    settleAir(n);
    const roll = 1.35 * q.body, cr = Math.cos(roll), sr = Math.sin(roll), cr2 = Math.cos(roll + 1.35 * dt), sr2 = Math.sin(roll + 1.35 * dt);
    /* once the falcon is through, everybody closes up behind it */
    const drawn = q.pour > 0 ? 0 : smooth(2.2, 3.7, last.round) * (1 - smooth(7, 9, last.round)), drawn2 = q.pour > 0 ? 0 : smooth(2.2, 3.7, q.round) * (1 - smooth(7, 9, q.round));
    swarmBody(before, q.body, wide, drawn);
    swarmBody(table, q.body + dt, wide, drawn2);
    const start = q.ripple > 0.5 && last.ripple <= 0.5;
    /* a start comes from the birds nearest to the falcon */
    let edgeOf = -1e9, sx = 0, sy = 0, sz = 0;
    const fl = Math.hypot(fx, fy - 0.1) + 1e-6, ex = fx / fl, ey = (fy - 0.1) / fl;
    if (start) for (let i = 0; i < N; i += pace) if (ca[i] * ca[i] + sa[i] * sa[i] <= 1) {
      const reach = n[X0 + i] * ex + n[Y0 + i] * ey;
      if (reach > edgeOf) { edgeOf = reach; sx = n[X0 + i]; sy = n[Y0 + i]; sz = n[Z0 + i]; }
    }

    const writing = q.write > 0, pouring = q.pour > 0;
    const loose = (1 + 2.2 * drawn) / (0.35 + 0.65 * feel.loose), kb = 17 * loose, cb = 5.2 * Math.sqrt(loose), stir = (0.25 + 1.0 * (pouring ? 4 * q.pour * (1 - q.pour) : 0) + (writing && q.write < 1 ? 0.9 * Math.sin(Math.PI * q.write) : 0)) * (1 - 0.75 * drawn) * (0.3 + 0.7 * feel.loose);
    /* how strongly the wake of the falcon turns, while the word dissolves */
    const curl = pouring ? smooth(0.12, 0.45, q.pour) * (1 - smooth(-1.75, -0.95, q.body)) : 0;
    const sway = t + dt, tide = 0.35 + 0.65 * Math.min(1.5, feel.wave), bend = -3.55 - 1.9 * q.body, bent = 5.2 / SWARM_SLICES;
    /* the word stands in the air like a sheet, one end nearer to us */
    const yaw = (q.turn * Math.PI) / 180, cy1 = Math.cos(yaw), sy1 = Math.sin(yaw), shift = word.middle(sy1, cy1);
    /* before the letters open, the whole flock lies in one dark band as wide as the word */
    const band = writing && !pouring ? smooth(0, 0.42, q.write) : 0, band2 = writing && !pouring ? smooth(0, 0.42, says(t + 2 * dt).write) : 0;
    for (let i = 0; i < N; i += pace) {
      let x = n[X0 + i], y = n[Y0 + i], z = n[Z0 + i], u = n[U0 + i], v = n[V0 + i], w = n[W0 + i], p = n[P0 + i];
      let g = 0;
      if (writing) { g = clamp((q.write - 0.5 - 0.17 * writes[i]) / 0.33); g = g * g * (3 - 2 * g); }
      if (pouring) { const k = clamp((q.pour * 1.18 - pours[i]) / 0.18); g *= 1 - k * k * (3 - 2 * k); }
      // Scattered by the hand a bird forgets its letter, and remembers it a little later.
      let lost = n[LOST0 + i];
      const free = 1 - g, astray = Math.max(free, lost), mind = (1 - lost) * (1 - lost);
      let ax = 0, ay = 0, az = 0, stiff = 0, drag = 0.6;

      /* its neighbours */
      const X = (x - x0) / h, Y = (y - y0) / h, Z = (z - z0) / h;
      const cx = Math.min(gx - 2, Math.max(1, (X + jx0[i]) | 0)), cy = Math.min(gy - 2, Math.max(1, (Y + jy0[i]) | 0)), cz = Math.min(gz - 2, Math.max(1, (Z + jz0[i]) | 0)), at = cx + gx * (cy + gy * cz), c = at * K;
      const many = air[c] + 1e-3;
      if (astray > 0) {
        const along = 3.4 * astray, crowd = astray * 1.5 * Math.min(1.6, many / usual) / many, e = at * 3, wild = (stir * (0.12 + free) + lost) * 3.2;
        ax = along * (air[c + 1] / many - u) - crowd * (air[c + strides[0]] - air[c - strides[0]]) + wild * eddy[e];
        ay = along * (air[c + 2] / many - v) - crowd * (air[c + strides[1]] - air[c - strides[1]]) + wild * eddy[e + 1];
        az = along * (air[c + 3] / many - w) - crowd * (air[c + strides[2]] - air[c - strides[2]]) + wild * eddy[e + 2];
      }

      /* its place in the body */
      if (free > 0.001) {
        const k = slice[i] | 0, m = slice[i] - k, r = k * 9;
        const a1 = ca[i] * cr - sa[i] * sr, b1 = sa[i] * cr + ca[i] * sr, a2 = ca[i] * cr2 - sa[i] * sr2, b2 = sa[i] * cr2 + ca[i] * sr2;
        const c1 = bend + bent * slice[i], w1 = b1 + 1.9 * swarmSin(a1 * 2.9 + c1), w2 = b2 + 1.9 * swarmSin(a2 * 2.9 + c1 - 1.9 * dt);
        let hx = before[r] + (before[r + 9] - before[r]) * m + (before[r + 3] + (before[r + 12] - before[r + 3]) * m) * a1 + (before[r + 6] + (before[r + 15] - before[r + 6]) * m) * w1;
        let hy = before[r + 1] + (before[r + 10] - before[r + 1]) * m + (before[r + 4] + (before[r + 13] - before[r + 4]) * m) * a1 + (before[r + 7] + (before[r + 16] - before[r + 7]) * m) * w1;
        let hz = before[r + 2] + (before[r + 11] - before[r + 2]) * m + (before[r + 5] + (before[r + 14] - before[r + 5]) * m) * a1 + (before[r + 8] + (before[r + 17] - before[r + 8]) * m) * w1;
        let jx = table[r] + (table[r + 9] - table[r]) * m + (table[r + 3] + (table[r + 12] - table[r + 3]) * m) * a2 + (table[r + 6] + (table[r + 15] - table[r + 6]) * m) * w2;
        let jy = table[r + 1] + (table[r + 10] - table[r + 1]) * m + (table[r + 4] + (table[r + 13] - table[r + 4]) * m) * a2 + (table[r + 7] + (table[r + 16] - table[r + 7]) * m) * w2;
        let jz = table[r + 2] + (table[r + 11] - table[r + 2]) * m + (table[r + 5] + (table[r + 14] - table[r + 5]) * m) * a2 + (table[r + 8] + (table[r + 17] - table[r + 8]) * m) * w2;
        if (band > 0) {
          const e1 = ribbonX[i], wave = e1 * 2.5 - sway * 1.6, twist = e1 * 2.6 - sway * 1.1 + 0.5, across = ribbonY[i];
          const px = e1 * cy1 + shift, py = middle + 0.06 * swarmSin(wave) + across * (0.25 + 0.75 * Math.abs(swarmCos(twist))), pz = 0.12 * swarmCos(wave) - e1 * sy1 + 1.4 * across * swarmSin(twist) + deep[i];
          jx += (px - jx) * band2; jy += (py - 0.096 * dt * swarmCos(wave) - jy) * band2; jz += (pz - jz) * band2;
          hx += (px - hx) * band; hy += (py - hy) * band; hz += (pz - hz) * band;
        }
        const kk = kb * free * nerve[i] * (1 - 0.93 * curl), cc = cb * free * (1 - 0.8 * curl);
        // Far from its place a bird flies as fast as it can, no faster.
        const lx = hx - x, ly = hy - y, lz = hz - z, far = Math.sqrt(lx * lx + ly * ly + lz * lz), pull = kk / (1 + far * 1.6);
        ax += pull * lx + cc * (jx - hx) / dt; ay += pull * ly + cc * (jy - hy) / dt; az += pull * lz + cc * (jz - hz) / dt;
        drag += cc;
      }
      if (curl > 0 && free > 0) {
        const j = (Math.min(wx - 1, Math.max(0, ((x - x0) / fine) | 0)) + wx * Math.min(wy - 1, Math.max(0, ((y - y0) / fine) | 0))) * 2, c2 = 6.5 * curl * free;
        ax += c2 * (wake[j] - 0.3); ay += c2 * wake[j + 1]; drag += c2;   // and a drift after it
      }
      /* its place in the letter */
      let press = 0;
      if (g > 0) {
        const p1 = s1.kx * seatX[i] + s1.ky * seatY[i] - s1.w * sway, p2 = s2.kx * seatX[i] + s2.ky * seatY[i] - s2.w * sway;
        const c1 = swarmCos(p1), c2 = swarmCos(p2), e1 = swarmSin(p1), e2 = swarmSin(p2);
        press = -0.62 * c1 - 0.38 * c2;
        const give = core[i] * tide, qx = seatX[i] + (e1 * s1.x + e2 * s2.x) * give, qy = seatY[i] + (e1 * s1.y + e2 * s2.y) * give;
        const fu2 = -(c1 * s1.w * s1.x + c2 * s2.w * s2.x) * give, fv2 = -(c1 * s1.w * s1.y + c2 * s2.w * s2.y) * give;
        // Where there is room it circles, a little behind the bird on its left: the whole word turns over without moving.
        const room = (0.004 + 0.014 * core[i]) * slim, a = 2.3 * sway - qx * 2.6 - qy * 1.7, ox = room * swarmCos(a), oy = room * swarmSin(a);
        let wx = qx + ox, wy = qy + oy;
        if (outX[i] || outY[i]) {
          const turn = sway * 1.5 + late[i] * 40, off = (0.07 + 0.09 * nerve[i]) * Math.max(0, swarmSin(turn)), loop = 0.7 * off * swarmCos(turn);
          wx += outX[i] * off - outY[i] * loop; wy += outY[i] * off + outX[i] * loop;
        }
        const bow = 0.07 * swarmSin(qx * 2.3 - sway * 0.8 + 0.6), tx = wx * cy1 + bow * sy1 + shift, tz = bow * cy1 - wx * sy1, nearer = deep[i] + 0.03 * press, ray = nearer / (eye - tz);
        const kw = 130 * g * g * mind, cw = 17 * g * mind + 1.2 * lost;
        // Its own depth lies along our line of sight, so the letters keep their edges.
        ax += kw * (tx * (1 - ray) - x) + cw * (fu2 - 2.3 * oy); ay += kw * (wy * (1 - ray) - y) + cw * (fv2 + 2.3 * ox); az += kw * (tz + nearer - z);
        stiff = kw; drag += cw;
      }
      /* the falcon: away from its line of flight; behind it the air pulls everybody along */
      const rx = x - fx - fu * 0.05, ry = y - fy - fv * 0.05, rz = (z - fz - fw * 0.05) * 0.8, d2 = rx * rx + ry * ry + rz * rz;
      let fright = 0;
      if (d2 < R * R * 5) {
        const d = Math.sqrt(d2) + 1e-5, ahead = rx * dx + ry * dy + rz * dz;
        if (d < R) {
          const near = 1 - d / R, force = (26 + 60 * menace) * near * (1 + 0.25 * nerve[i]) / d, turnOut = 0.55 * menace;
          ax += force * (rx - dx * ahead * turnOut); ay += force * (ry - dy * ahead * turnOut); az += force * (rz - dz * ahead * turnOut);
          fright = near * menace;
          if (s.hand > 0) lost = Math.max(lost, Math.min(1, near * 2.2) * menace * (0.7 + 0.3 * late[i]));
        } else if (ahead < 0) { const draw = 2.4 * menace * (1 - Math.sqrt(d2 / (R * R * 5))); ax += draw * fu; ay += draw * fv; az += draw * fw; }
      }
      if (lost > 0) lost = Math.max(0, lost - dt * (0.75 + 0.5 * nerve[i]));
      if (y < -0.2) { const low = -0.2 - y; ay += low * (9 + 40 * low) * (0.6 + 0.8 * late[i]) - v * low * 7; }   // the lower, the less they like it

      /* a start: seen in the neighbours, passed on, then a rest before the next one */
      if (p > 0) {
        p -= dt / 0.23;
        if (p <= 0) p = -1;
        const jolt = Math.sin(Math.PI * clamp(p)) * feel.wave * (0.25 + 0.75 * free) * 8, ga = air[c + 4 + strides[0]] - air[c + 4 - strides[0]], gb = air[c + 4 + strides[1]] - air[c + 4 - strides[1]], gl = Math.sqrt(ga * ga + gb * gb) + 0.5;
        ax -= (jolt * ga) / gl; ay -= (jolt * gb) / gl;
      } else if (p < 0) p = Math.min(0, p + dt / 0.2);
      else if (fright > 0.12 || air[c + 4] / many > 0.16 + 0.12 * late[i] || (start && (x - sx) ** 2 + (y - sy) ** 2 + (z - sz) ** 2 < 0.075)) p = 1;

      const den = 1 / (1 + dt * drag + dt * dt * stiff);
      let nu = (u + dt * ax) * den, nv = (v + dt * ay) * den, nw = (w + dt * az) * den;
      const fast = Math.sqrt(nu * nu + nv * nv + nw * nw), top = 3.4;
      if (fast > top) { nu *= top / fast; nv *= top / fast; nw *= top / fast; }
      /* a turning bird leans into the turn and shows its wings */
      const heave = (fast > 1e-4 ? ((nu - u) * nu + (nv - v) * nv + (nw - w) * nw) / (fast * fast) : 0), lean = 0.045 / dt, show = p > 0 ? Math.sin(Math.PI * clamp(p)) : 0;
      const broad = clamp(0.58 + 0.26 * core[i] + 0.55 * press * tide + (nerve[i] - 1) * 0.7 + show * feel.wave), face = 0.12 + g * (0.2 + 2.0 * broad) + free * 3.4 * show * feel.wave, ease = p > 0 ? 0.55 : 0.3;
      // At ease it flies edge-on to us, whichever way it goes: hardly more than a line.
      const still = 1 - smooth(0.25, 0.9, fast), hu = nu + windX[i] * still, hv = nv + windY[i] * still, flat = (hu < 0 ? -1 : 1) / (Math.sqrt(hu * hu + hv * hv) + 1e-4);
      n[AX0 + i] += (lean * (nu - u - heave * nu) - hv * flat - n[AX0 + i]) * ease;
      n[AY0 + i] += (lean * (nv - v - heave * nv) + hu * flat - n[AY0 + i]) * ease;
      n[AZ0 + i] += (lean * (nw - w - heave * nw) + face - n[AZ0 + i]) * ease;
      n[X0 + i] = x + nu * dt; n[Y0 + i] = y + nv * dt; n[Z0 + i] = z + nw * dt;
      n[U0 + i] = nu; n[V0 + i] = nv; n[W0 + i] = nw; n[P0 + i] = p; n[LOST0 + i] = lost;
    }
  }

  /* before the film starts the flock has been flying for a while; the way out ends in exactly this flight */
  const early = (t: number): SwarmCue => ({ ...cue(t + feel.end), write: 0, pour: 0, body: t });
  const lead = SWARM_HOME + 8, home = new Float32Array((SWARM_HOME + 1) * N * 3);
  const first: SwarmState = { n: new Float32Array(N * S), f: new Float64Array(12), hand: 0, down: false };
  {
    const t0 = -lead * dt, out = [0, 0, 0], ahead = [0, 0, 0], a = 1.35 * t0;
    swarmBody(before, t0, wide); swarmBody(table, t0 + dt, wide);
    for (let i = 0; i < N; i++) {
      bodyAt(i, before, Math.cos(a), Math.sin(a), out); bodyAt(i, table, Math.cos(a + 1.35 * dt), Math.sin(a + 1.35 * dt), ahead);
      for (let e = 0; e < 3; e++) { first.n[i + e * N] = out[e]; first.n[i + (3 + e) * N] = (ahead[e] - out[e]) / dt; }
      first.n[o.ay + i] = 1;
    }
    swarmFalcon(cue(t0 + feel.end).round, wide, t0 * hover, lift, first.f);
    /* A rehearsal with a hundred birds, hand and all. An engine that has seen every turn of the story once compiles the step once, instead of again at every turn. */
    const trial: SwarmState = { n: first.n.slice(), f: first.f.slice(), hand: 0, down: false }, hand = { at: (t: number) => ({ t, x: 0.5 + 0.3 * Math.sin(t * 5), y: 0.45, down: t > 4 && t < 4.4, over: true }) };
    pace = Math.ceil(N / 90);
    for (let t = 0; t < feel.end; t += 3 * dt) step(trial, t, hand);
    pace = 1;
    for (let k = 0; k < lead; k++) {
      const t = (k - lead) * dt;
      if (k >= lead - SWARM_HOME) home.set(first.n.subarray(0, N * 3), (k - lead + SWARM_HOME) * N * 3);
      step(first, t, null, early);
    }
    home.set(first.n.subarray(0, N * 3), SWARM_HOME * N * 3);
  }
  /** The finished word at time t, without the flight that led there: everybody exactly at his place. It takes a dozen steps to come alive. */
  function placed(t: number): SwarmState {
    const n = new Float32Array(N * S), yaw = (cue(t).turn * Math.PI) / 180, cy = Math.cos(yaw), sy = Math.sin(yaw), shift = word.middle(sy, cy);
    for (let i = 0; i < N; i++) {
      n[i] = seatX[i] * cy + shift; n[N + i] = seatY[i]; n[2 * N + i] = -seatX[i] * sy + deep[i];
      n[o.ax + i] = -Math.sin(course[i]); n[o.ay + i] = Math.cos(course[i]); n[o.az + i] = 1;
    }
    return { n, f: new Float64Array(12), hand: 0, down: false };
  }
  const lastStep = Math.round(feel.end / dt);

  return {
    count: N,
    /** Which way each bird looks while it holds its place. */
    course,
    placed,
    init: (): SwarmState => ({ n: first.n.slice(), f: first.f.slice(), hand: 0, down: false }),
    clone: (s: SwarmState): SwarmState => ({ n: s.n.slice(), f: s.f.slice(), hand: s.hand, down: s.down }),
    advance(s: SwarmState, t: number, input: InputTrack) {
      step(s, t, input);
      const k = Math.round(t / dt) + 1 - lastStep + SWARM_HOME;
      if (k <= 0 || k > SWARM_HOME || cue(t).body > 0) return;
      const m2 = 1 - (1 - smooth(0, SWARM_HOME, k)) / (1 - smooth(0, SWARM_HOME, k - 1)), { n } = s, now = k * N * 3, was = now - N * 3;
      for (let i = 0; i < N * 3; i++) {
        n[i] += (home[now + i] - n[i]) * m2;
        n[3 * N + i] += ((home[now + i] - home[was + i]) / dt - n[3 * N + i]) * m2;
        n[o.ax + i] += (first.n[o.ax + i] - n[o.ax + i]) * m2;
      }
      if (m2 === 1) n.set(first.n.subarray(o.p, o.p + N), o.p);
    },
    /** Place, speed and back of every bird, three times four numbers, at `m` (0..1) between the last two steps. */
    pose(s: SwarmState, m: number, out: Float32Array) {
      const { n } = s, a = m * m * (3 - 2 * m), b = m * (1 - m) * (1 - m) * dt, c = m * m * (m - 1) * dt;
      for (let i = 0, j = 0; i < N; i++, j += 12) {
        const u0 = n[o.pu + i], u1 = n[o.u + i], v0 = n[o.pv + i], v1 = n[o.v + i], w0 = n[o.pw + i], w1 = n[o.w + i];
        const x = n[o.px + i], y = n[o.py + i], z = n[o.pz + i];
        out[j] = x + (n[o.x + i] - x) * a + b * u0 + c * u1;
        out[j + 1] = y + (n[o.y + i] - y) * a + b * v0 + c * v1;
        out[j + 2] = z + (n[o.z + i] - z) * a + b * w0 + c * w1;
        out[j + 4] = u0 + (u1 - u0) * m; out[j + 5] = v0 + (v1 - v0) * m; out[j + 6] = w0 + (w1 - w0) * m;
        out[j + 8] = n[o.ax + i]; out[j + 9] = n[o.ay + i]; out[j + 10] = n[o.az + i];
      }
    },
    falcon(s: SwarmState, m: number) {
      const { f } = s, a = m * m * (3 - 2 * m), b = m * (1 - m) * (1 - m) * dt, c = m * m * (m - 1) * dt;
      return [0, 1, 2].map((k) => f[6 + k] + (f[k] - f[6 + k]) * a + b * f[9 + k] + c * f[3 + k]).concat([0, 1, 2].map((k) => mix(f[9 + k], f[3 + k], m)), [0, 1, 2].map((k) => (f[3 + k] - f[9 + k]) / dt));
    },
  };
}
type SwarmWorld = ReturnType<typeof swarmWorld>;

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

/* =========================================================================== pieces/swarm/land */

/** The land as a mask the size of the stage: red = near and dark, green = far and pale. A little wider than the picture, for the camera to move. */
function swarmLand(kind: string, W: number, H: number): HTMLCanvasElement {
  const k = Math.min(2, 1800 / Math.max(W, H)), c = document.createElement('canvas'), w = (c.width = Math.round(W * k)), h = (c.height = Math.round(H * k));
  const pen = c.getContext('2d')!;
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, w, h);
  // Canvas rows run downwards and textures upwards: draw it upside down.
  pen.translate(0, h);
  pen.scale(1, -1);
  if (kind === 'none') return c;
  pen.globalCompositeOperation = 'lighter';
  const u = h / 2, foot = h * (kind === 'trees' ? 0.905 : 0.918);
  /* far hills */
  pen.fillStyle = '#0f0';
  pen.beginPath(); pen.moveTo(0, h);
  for (let x = 0; x <= w; x += 3) { const q = x / u; pen.lineTo(x, foot - u * (0.035 + 0.03 * noise1(q * 1.3, 3) + 0.006 * noise1(q * 6, 4))); }
  pen.lineTo(w, h); pen.fill();
  /* near land: hedges and low trees */
  pen.fillStyle = '#f00';
  pen.beginPath(); pen.moveTo(0, h);
  const tall = kind === 'trees' ? 1 : 0.22;
  for (let x = 0; x <= w; x += 0.7) {
    const q = x / u, wood = Math.max(0, noise1(q * 1.1, 21) + (kind === 'trees' ? 0.45 : 0.0));
    const crowns = Math.abs(noise1(q * 26, 22)) * 0.030 + Math.abs(noise1(q * 70, 23)) * 0.014 + Math.abs(noise1(q * 190, 24)) * 0.007;
    pen.lineTo(x, foot - u * (0.003 * noise1(q * 2, 25) + tall * (wood * 0.075 + crowns * (0.35 + wood))));
  }
  pen.lineTo(w, h); pen.fill();
  if (kind !== 'pylon') return c;
  /* a line of pylons across the fields, and the wires between them */
  pen.strokeStyle = '#f00';
  pen.lineCap = 'butt';
  const line = (x0: number, y0: number, x1: number, y1: number, b: number) => { pen.lineWidth = Math.max(b, 0.7); pen.beginPath(); pen.moveTo(x0, y0); pen.lineTo(x1, y1); pen.stroke(); };
  const pylon = (x: number, s: number) => {
    const y = (v: number) => foot + 0.004 * u - v * s, half = (v: number) => s * (v < 0.62 ? 0.105 - 0.125 * v : 0.0275 - 0.02 * (v - 0.62)), b = s * 0.011;
    const steps = [0, 0.17, 0.32, 0.44, 0.54, 0.62, 0.7, 0.78, 0.86, 0.94];
    for (let i = 1; i < steps.length; i++) {
      const a = steps[i - 1], d = steps[i];
      line(x - half(a), y(a), x - half(d), y(d), b * 1.5); line(x + half(a), y(a), x + half(d), y(d), b * 1.5);
      line(x - half(a), y(a), x + half(d), y(d), b * 0.8); line(x + half(a), y(a), x - half(d), y(d), b * 0.8);
      line(x - half(d), y(d), x + half(d), y(d), b * 0.8);
    }
    line(x - half(0.94), y(0.94), x, y(1), b * 1.4); line(x + half(0.94), y(0.94), x, y(1), b * 1.4);
    const ends: [number, number][] = [[x, y(1)]];
    for (const [v, arm] of [[0.66, 0.17], [0.76, 0.215], [0.87, 0.15]]) for (const e of [-1, 1]) {
      line(x + e * half(v), y(v + 0.035), x + e * arm * s, y(v), b * 1.1); line(x + e * half(v), y(v), x + e * arm * s, y(v), b * 1.1);
      line(x + e * arm * s, y(v), x + e * arm * s, y(v - 0.035), b * 1.3);
      ends.push([x + e * arm * s, y(v - 0.035)]);
    }
    return ends;
  };
  const slim = W < H, at = [slim ? 0.8 : 0.86, slim ? 0.42 : 0.6, slim ? 0.2 : 0.445, slim ? 0.07 : 0.352], tallest = u * (slim ? 0.2 : 0.33);
  const ends = at.map((x, i) => pylon(w * x, tallest / (1 + i * 0.95)));
  ends.unshift(ends[0].map(([x, y]) => [x + w * 0.5, y - tallest * 0.55] as [number, number]));
  for (let i = 1; i < ends.length; i++) for (let j = 0; j < ends[i].length; j++) {
    const [x0, y0] = ends[i - 1][j], [x1, y1] = ends[i][j], sag = Math.abs(x1 - x0) * 0.05;
    pen.lineWidth = Math.max(0.55, tallest * 0.0045 / i);
    pen.beginPath(); pen.moveTo(x0, y0); pen.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 + sag * 2, x1, y1); pen.stroke();
  }
  return c;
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

/* ================================================================================ pieces/swarm */

/**
 * Swarm: some thousands of starlings over a flat horizon at dusk, and one falcon. It stoops, the flock tears open round it,
 * streams together behind it and for a while flies as a word; then it turns, and the word pours away.
 */
const swarmParams = {
  text: text('AS ONE', '文字', { max: 40, multiline: true, hint: '可換行；留空會排成一個環' }),
  font: font('900 "Helvetica Neue", "Arial Black", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  count: num(9000, '鳥的數量', { min: 1500, max: 10000, step: 100, unit: '隻', hint: '字太小時會自動減少' }),
  size: num(1, '鳥的大小', { min: 0.7, max: 1.8, step: 0.05, unit: '×' }),
  ink: color('#0a0a0a', '鳥和地面顏色'),
  sky: color('#e6e5e2', '天空顏色', { clear: true }),
  hunter: color('#f0240a', '獵隼顏色'),
  land: pick('pylon', '地平線', { pylon: '電塔', trees: '樹林', none: '只有天空' }),
  loose: num(1, '鬆散', { min: 0, max: 2, hint: '低：緊密成團；高：散成煙' }),
  fear: num(1, '驚嚇範圍', { min: 0.4, max: 1.8, unit: '×', hint: '獵隼經過時讓開多大' }),
  wave: num(1, '暗波', { min: 0, max: 1.5, unit: '×', hint: '一隻側身，旁邊跟著側身，一路傳過去' }),
  haze: num(0.55, '空氣感', { min: 0, max: 1, hint: '遠的鳥淡多少' }),
};
type SwarmOptions = Values<typeof swarmParams>;

/** Keys through given places, with one continuous speed; the last place is the first one, a round later. */
function swarmGlide(p: readonly (readonly [number, number])[]): Key[] {
  const n = p.length, first = p[0], last = p[n - 1], slope = p.map(([t, v], i) => {
    const a = i ? p[i - 1] : [first[0] - last[0] + p[n - 2][0], first[1] - last[1] + p[n - 2][1]], b = i < n - 1 ? p[i + 1] : [last[0] + p[1][0], last[1] + p[1][1]];
    return 2 / ((t - a[0]) / (v - a[1]) + (b[0] - t) / (b[1] - v));
  });
  return p.map(([t, v], i) => {
    if (i === n - 1) return { t, v };
    const [t1, v1] = p[i + 1], m = (v1 - v) / (t1 - t);
    return { t, v, e: [1 / 3, slope[i] / m / 3, 2 / 3, 1 - slope[i + 1] / m / 3] };
  });
}

function swarmScore(): Score {
  const fold = 1.02, strike = 1.52, hold = 5.5, back = hold + 0.42, end = 8;
  const beat = (...at: number[]): Key[] => [{ t: 0, v: 0, e: 'hold' }, ...at.flatMap((t): Key[] => [{ t, v: 1, e: 'hold' }, { t: t + 0.07, v: 0, e: 'hold' }])];
  return {
    tracks: {
      falcon: { label: '獵隼航線', count: 1, keys: swarmGlide([
        [0, 0], [fold, 1], [strike, 2], [strike + 0.24, 3], [strike + 0.5, 4], [strike + 0.78, 5], [strike + 1.12, 6], [strike + 1.5, 7], [strike + 1.95, 8], [4.6, 9], [hold - 0.1, 10], [hold + 0.18, 11], [back, 12], [back + 0.26, 13], [back + 0.62, 14], [back + 0.98, 15], [back + 1.34, 16], [end - 0.4, 17], [end, 18],
      ]) },
      write: { label: '成字', count: 1, keys: [{ t: strike + 0.34, v: 0, e: [0.3, 0.2, 0.7, 0.9] }, { t: strike + 1.9, v: 1 }] },
      turn: { label: '字的角度', count: 1, unit: '°', keys: [{ t: strike + 0.34, v: 19, e: 'linear' }, { t: strike + 1.62, v: 17.5, e: 'linear' }, { t: hold, v: 9, e: 'hold' }] },
      pour: { label: '散開', count: 1, keys: [{ t: hold, v: 0, e: [0.3, 0.1, 0.7, 0.9] }, { t: hold + 0.85, v: 1 }] },
      ripple: { label: '暗波', count: 1, keys: beat(0.04, 0.4, 0.8, 1.2, 2.05, 4.05, 4.9, 7.42) },
      zoom: { label: '鏡頭距離', count: 1, keys: [{ t: 0, v: 1.0, e: [0.4, 0, 0.5, 1] }, { t: strike, v: 1.045, e: [0.4, 0, 0.3, 1] }, { t: strike + 1.7, v: 0.985, e: 'linear' }, { t: hold, v: 1.01, e: [0.4, 0, 0.6, 1] }, { t: end, v: 1.0 }] },
      pan: { label: '鏡頭跟隨', count: 1, keys: [{ t: 0, v: 0.1, e: [0.4, 0, 0.5, 1] }, { t: strike + 0.2, v: -0.55, e: [0.3, 0, 0.3, 1] }, { t: strike + 1.8, v: 0, e: 'linear' }, { t: hold, v: 0.1, e: [0.4, 0, 0.5, 1] }, { t: back + 0.4, v: -0.35, e: [0.4, 0, 0.5, 1] }, { t: end, v: 0.1 }] },
    },
    marks: [{ t: fold, label: '收翅' }, { t: strike, label: '穿過' }, { t: strike + 1.05, label: '成帶' }, { t: strike + 1.9, label: '成字' }, { t: hold, label: '折返' }, { t: back, label: '散開' }],
    hold, end,
  };
}

const SWARM_ROW = 256;
/** Steps the word needs to come alive when it is reached without the flight before it. */
const SWARM_WAKING = 12;

function swarmMount(host: Host<SwarmOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const sky = g.program(quadVert, swarmSkyFrag), birds = g.program(swarmBirdVert, swarmBirdFrag), hunter = g.program(swarmHunterVert, swarmHunterFrag);
  const data: Tex = { tex: gl.createTexture()!, width: 0, height: 0 };
  let land: Tex | null = null, mesh: Mesh | null = null;
  let word: SwarmWord | null = null, world: SwarmWorld | null = null, sim: Sim<SwarmState> | null = null, later: Sim<SwarmState> | null = null, cut = 0;
  let words = 0, simKey = '', leaving = true;
  let pose = new Float32Array(0);

  const camera = (t: number) => {
    const s = host.score, wide = host.width / host.height, p = at(s, 'pan', t);
    return [p * 0.085 * Math.min(wide, 1.5), 0.012 * Math.sin((t / s.end) * 6.28319) + 0.02 * p, SWARM_EYE, at(s, 'zoom', t)];
  };
  const spot = (x: number, y: number, t: number): [number, number] => {
    const [cx, cy, , zoom] = camera(t);
    return [cx + ((x * 2 - 1) * host.width) / host.height / zoom, cy + (1 - y * 2) / zoom];
  };

  function wake() {
    const o = host.opts, s = host.score, key = JSON.stringify([words, o.loose, o.fear, o.wave, s.hold, s.end, s.tracks]);
    if (key === simKey) return;
    simKey = key;
    world = swarmWorld(word!, { loose: o.loose, fear: o.fear, wave: o.wave, seed: o.seed, end: s.end }, (time) => {
      const t = leaving ? time : Math.min(time, s.hold - 0.05), round = t > s.end ? t - s.end : t;
      return { round: at(s, 'falcon', round), write: at(s, 'write', t), pour: at(s, 'pour', t), turn: at(s, 'turn', t), ripple: at(s, 'ripple', round), body: t > s.hold - 0.02 ? t - s.end : t };
    }, (x, y, t) => spot(x, y, leaving ? t : Math.min(t, s.hold)), SWARM_EYE);
    for (let i = 0; i < world.count; i++) pose[i * 12 + 7] = world.course[i];
    sim = new Sim<SwarmState>({ dt: SWARM_DT, every: 16, init: world.init, clone: world.clone, advance: world.advance }, host.input);
    later = null;
    // The standing word forgets how it came about, so the second half of the film can be reached without the first.
    const wrote = s.tracks.write.keys[s.tracks.write.keys.length - 1].t;
    cut = Math.round((wrote + 0.5) / SWARM_DT);
    if ((cut + 6) * SWARM_DT > s.hold) cut = 0;
  }

  function flight(time: number): SwarmState {
    const { input } = host, from = (cut - SWARM_WAKING) * SWARM_DT;
    if (!cut || time < from || input.touches.some((q) => q.down && q.t < cut * SWARM_DT)) return sim!.at(time);
    later ??= new Sim<SwarmState>({ dt: SWARM_DT, every: 16, init: () => world!.placed(from), clone: world!.clone, advance: (q, t) => world!.advance(q, t + from, input) }, input);
    // While it comes alive the first flight is still on; stepping both spreads the work over the frames before the change.
    const state = later.at(time - from);
    return time < cut * SWARM_DT - 1e-6 ? sim!.at(time) : state;
  }
  function forget(t: number) {
    sim?.forget(t);
    if (t < cut * SWARM_DT) later = null;
    else later?.forget(t - (cut - SWARM_WAKING) * SWARM_DT);
  }

  function lay() {
    const o = host.opts;
    word = swarmWord(o.text, o.font, host.width, host.height, o.count, o.size, o.seed);
    words++;
    const N = word.count, rows = Math.ceil(N / SWARM_ROW);
    pose = new Float32Array(rows * SWARM_ROW * 12);
    const corners = new Float32Array(N * 12), index = new Uint16Array(N * 6);
    for (let i = 0; i < N; i++) {
      corners.set([0, 0, i, 1, 0, i, 0, 1, i, 1, 1, i], i * 12);
      index.set([0, 1, 2, 2, 1, 3].map((k) => k + i * 4), i * 6);
      pose[i * 12 + 3] = hash(i, 11, o.seed); pose[i * 12 + 11] = 0.86 + 0.28 * hash(i, 13, o.seed);
    }
    mesh?.dispose();
    mesh = g.mesh({ seat: { size: 3, data: corners } }, ['seat'], index);
    gl.bindTexture(gl.TEXTURE_2D, data.tex);
    data.width = SWARM_ROW * 3; data.height = rows;
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, data.width, rows, 0, gl.RGBA, gl.FLOAT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
  }

  type V3 = [number, number, number];
  const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  /** The falcon. `fold` 0 = wings spread, 1 = closed for the stoop. */
  function drawHunter(mid: [number, number], f: V3, up: V3, s: number, flap: number, fold: number, trail: [number, number], ink: number[], W: number, H: number) {
    const r = unit(cross(f, up)), u = cross(r, f), px = (a: number, b: number, c: number): [number, number] => [mid[0] + (f[0] * a + r[0] * b + u[0] * c) * s, mid[1] + (f[1] * a + r[1] * b + u[1] * c) * s];
    /* long pointed hands, the wrists well forward. In the stoop they close along the body, and it stretches. */
    const q = 1 + 0.7 * fold, w = 1 - fold, lift = Math.sin(flap), droop = Math.sin(flap * 1.25);
    const pair = (a: number, b: number, c: number) => [...px(a * q, -b, c), ...px(a * q, b, c)];
    const joints = new Float32Array([
      ...px(0.21 * q, 0, 0), ...px(0.08 * q, 0, 0), ...px(-0.15 * q, 0, 0), ...pair(-0.36, mix(0.05, 0.035, fold), 0),
      ...pair(0.16, 0.026, 0), ...pair(mix(0.14, 0.0, fold), mix(0.2, 0.125, fold), lift * 0.1 * w), ...pair(mix(0.01, -0.13, fold), mix(0.225, 0.08, fold), lift * 0.1 * w),
      ...pair(mix(-0.08, -0.16, fold), 0.03, 0), ...pair(mix(-0.1, -0.33, fold), mix(0.56, 0.15, fold), (droop * 0.32 - 0.02) * w), 0, 0,
    ]);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < 30; i += 2) { x0 = Math.min(x0, joints[i]); x1 = Math.max(x1, joints[i]); y0 = Math.min(y0, joints[i + 1]); y1 = Math.max(y1, joints[i + 1]); }
    // So many looks through the open shutter, and so soft each of them, that nobody can count them.
    const run = Math.hypot(...trail), looks = Math.max(1, Math.min(24, Math.ceil(run / 1.6))), soft = looks > 1 ? Math.max(1, (run / looks) * 3) : 1;
    const p = s * 0.07 + soft + 1, tx = Math.abs(trail[0]) / 2, ty = Math.abs(trail[1]) / 2;
    hunter.use({ joints, girth: [mix(0.044, 0.056, fold) * s, 0.006 * s + soft * 0.4], trail, ink, soft, looks, view: [W, H], box: [x0 - p - tx, y0 - p - ty, x1 + p + tx, y1 + p + ty] });
    gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  return {
    layout(changed) {
      const o = host.opts, any = (...k: string[]) => k.some((q) => changed.has(q));
      host.needFont(o.font, o.text);
      if (!word || any('*', 'size', 'font', 'text', 'seed', 'count')) lay();
      if (!land || any('*', 'size', 'land')) { if (land) gl.deleteTexture(land.tex); land = g.texture(swarmLand(o.land, host.width, host.height), { mipmap: true }); }
      return Math.max(1, word!.glyphs);
    },
    onInput: forget,
    draw({ t, clock }) {
      const { opts: o, score: s } = host;
      // Past the hold either the way out is played or a visitor's take goes on: two different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; forget(s.hold - 0.1); }
      wake();
      const W = g.canvas.width, H = g.canvas.height, wide = host.width / host.height;
      // One step ahead of the clock: every frame lies between two steps.
      const state = flight(clock + SWARM_DT), m = clamp(clock / SWARM_DT - Math.floor(clock / SWARM_DT + 1e-6));
      world!.pose(state, m, pose);
      gl.bindTexture(gl.TEXTURE_2D, data.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, data.width, data.height, gl.RGBA, gl.FLOAT, pose);

      const lens = camera(t), [r, gg, b, a] = rgba(o.sky), ink = rgba(o.ink).slice(0, 3), open = 0.5 / 24;
      g.blend('off');
      g.begin(null, null);
      sky.use({ land: land!, sky: [r, gg, b], ink, pan: [lens[0] * 0.45, lens[1] * 0.45, 1 / lens[3], 0.94 / lens[3]], wide, bare: a < 0.5 ? 1 : 0, drift: 0.02 * Math.sin((t / s.end) * 6.28319), foot: -0.78 });
      g.draw();
      g.blend('over');
      birds.use({ flock: data, lens, view: [W, H, 0, s.end], span: word!.span, open, clock, haze: o.haze, beats: 9 * s.end, ink });
      g.draw(mesh!);

      /* the falcon */
      const [fx, fy, fz, fu, fv, fw, ax, ay, az] = world!.falcon(state, m), k = (lens[2] / (lens[2] - fz)) * lens[3] * H * 0.5;
      const rush = Math.hypot(fu, fv, fw), fold = 0.8 * smooth(1.5, 2.9, rush) * (0.6 + 0.4 * smooth(0.1, -0.5, fv / (rush + 1e-6))), f = unit([fu + 1e-4, fv, fw * 0.35]);
      const paint = rgba(o.hunter).slice(0, 3), size = Math.max(word!.span * 4.6, 0.2 * Math.min(1, 0.45 + 0.4 * wide)) * k, beat = Math.sin((clock / s.end) * 27 * 6.28319) * 0.5 * smooth(-0.1, 0.5, f[1]);
      const blur = Math.min(k * open * 0.6, (0.12 * size) / (Math.hypot(fu, fv) + 1e-6));   // fast, but never a mere streak: everybody has to know it
      drawHunter([(fx - lens[0]) * k, (fy - lens[1]) * k], f, unit([ax * 0.12, ay * 0.12 + 0.7, az * 0.12 + 1.9]), size, 0.1 + beat, fold, [fu * blur, fv * blur], paint, W, H);
    },
    dispose: () => g.dispose(),
  };
}

const swarm = define({
  id: 'swarm',
  params: swarmParams,
  score: swarmScore,
  mount: swarmMount,
  poster: 0.72,
  ratio: 0.675,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3,
  say: (o) => o.text,
});

export type { Piece, ScoreEdit, Key, Ease };
export { swarm };
