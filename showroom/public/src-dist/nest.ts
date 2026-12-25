/**
 * 套疊  Nest
 * 每張海報的某個字裡，都藏著完整的下一張；最後一張裡是第一張。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { nest } from './nest';
 *   const piece = nest('#stage', { text: 'WIDE, SHUT, OPEN' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 nest.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={nest} style={{ height: 480 }} />，選項寫成屬性。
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
 * 軌道　depth 深度、turn 轉向、door 開門、fit 撐開、roll 側傾
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 入口由字形決定：量出字谷、圓點或筆畫裡最大的一塊空位，下一張就放在那裡，換字、換字體、直橫版都會重算。
 * · 三到五個粗體短詞最好；只給一個詞時套在自己裡面，寫了句點可以選「句點、圓點」。
 * · 開啟循環與退場、循環間隔設 0，就是沒有盡頭的放大。
 * · 「撐滿」撐開的是字谷，筆畫粗細不變，所以橫幅、直幅都貼齊邊距；襯線體或想保留原字形就設 0。
 * · 每張海報有自己的座標，拖到多深都不會抖，邊緣一直銳利。
 *
 * 選項
 *   text         'WIDE, SHUT, OPEN'    文字，最多 80 字          文字：用逗號或換行分開，一段一張海報；只有一個詞時套在自己裡面
 *   font         字重與字體名稱                                  字體
 *                '900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   way          'auto'                auto | counter | dot | stroke | door  入口：下一張藏在哪；找不到指定的地方就換一種，最後是字母開門
 *   size         1                     0.45–1                    字的大小：1 = 撐到邊距
 *   fill         1                     0–1                       撐滿：字谷撐開到貼齊邊距，筆畫粗細不變；0 = 字體原樣
 *   small        0.68                  0.12–0.95 ×               下一張多小：1 = 剛好塞滿入口；越小，俯衝越深
 *   turn         90                    -180–180 °                轉向：穿過字谷的那一次，畫面轉多少
 *   stay         1.7                   0.4–4 秒                  停留：最後一張停多久；第一張短一些，中間的只停一口氣
 *   dive         0.72                  0.25–1.6 秒               俯衝時間
 *   over         0.5                   0–1                       衝過頭：到位時多衝多少、歪多少，再修正回來
 *   shutter      180                   0–360 °                   快門角度：放射拖影的長度，0 = 關閉
 *   white        '#f4f4f2'             顏色                      白
 *   black        '#0a0a0a'             顏色                      黑
 *   red          '#f0240a'             顏色                      紅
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

/* =================================================================================== core/rand */

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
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

/* ============================================================================ pieces/nest/word */

/** Closed outlines as [x0, y0, x1, y1, …]. Counters run the other way round. */
type NestLines = number[][];

/** One character, read once from the font. Lengths in em, origin at the left end of the baseline. */
interface NestType {
  ch: string;
  lines: NestLines;
  hole: boolean[];
  /** Ink box: left, top, right, bottom. */
  box: [number, number, number, number];
  path: Path2D;
  /** A colour emoji has a silhouette but no ink of its own. */
  picture: boolean;
  /** Cut to measure: no longer the letter the font has. */
  cut?: boolean;
}
/** A character on its poster. The poster's centre is 0, 0; lengths in px of the stage. */
interface NestLetter { type: NestType; x: number; y: number; size: number }

const NEST_TRACED = 1000;
const nestCase = new Map<string, NestType | null>();
const nestPicture = /\p{Emoji_Presentation}|\ufe0f|\u200d/u;

function nestPath(lines: NestLines): Path2D {
  const p = new Path2D();
  for (const l of lines) {
    p.moveTo(l[0], l[1]);
    for (let i = 2; i < l.length; i += 2) p.lineTo(l[i], l[i + 1]);
    p.closePath();
  }
  return p;
}

function nestType(ch: string, font: string): NestType | null {
  const key = `${font}|${ch}`;
  let hit = nestCase.get(key);
  if (hit === undefined) {
    if (nestCase.size > 300) nestCase.clear();
    const r = rasterize(ch, font, NEST_TRACED);
    const found = trace(r, 0.3).filter((o) => o.area > 12);
    const lines = found.map((o) => o.points.map((v, i) => (v - (i % 2 ? r.oy : r.ox)) / NEST_TRACED));
    const box: NestType['box'] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const l of lines) for (let i = 0; i < l.length; i++) {
      const k = i % 2;
      box[k] = Math.min(box[k], l[i]);
      box[k + 2] = Math.max(box[k + 2], l[i]);
    }
    hit = lines.length ? { ch, lines, hole: found.map((o) => o.hole), box, path: nestPath(lines), picture: nestPicture.test(ch) } : null;
    nestCase.set(key, hit);
  }
  return hit;
}
/** A face read from a stand-in, before the real one had arrived. */
const nestForget = (font: string) => { for (const k of [...nestCase.keys()]) if (k.startsWith(`${font}|`)) nestCase.delete(k); };

/** The words, one per poster. A single word is nested in itself, on three grounds. */
function nestWords(text: string): string[] {
  const words = text.split(/[,，、\n]+/).map((w) => w.trim()).filter(Boolean).slice(0, 8);
  if (!words.length) return ['', '', ''];
  return words.length === 1 ? [words[0], words[0], words[0]] : words;
}

/** Ways to break a word into rows, with what each break costs its legibility. */
function nestRows(word: string, tall: boolean): { rows: string[]; worth: number }[] {
  const units: string[] = [];
  let loose = true; // may be broken without cutting a Latin word
  for (const part of word.split(/\s+/)) {
    let first = true;
    for (const ch of graphemes(part)) {
      const last = units[units.length - 1] ?? '';
      const apart = isCjk(ch) || isCjk(graphemes(last).pop() ?? '');
      if (first || (apart && !/\p{P}/u.test(ch))) units.push((first && units.length ? ' ' : '') + ch);
      else units[units.length - 1] += ch;
      first = false;
    }
  }
  let bits = units;
  if (units.length === 1 && tall && graphemes(word).length > 2) { bits = graphemes(word); loose = false; }
  const out: { rows: string[]; worth: number }[] = [];
  const size = (s: string) => graphemes(s.trim()).length;
  for (let n = 1; n <= Math.min(6, bits.length); n++) {
    const rows: string[] = [];
    let i = 0, left = bits.reduce((a, b) => a + size(b), 0);
    for (let r = 0; r < n; r++) {
      let row = '';
      while (i < bits.length && (!row || (bits.length - i > n - r - 1 && size(row) + size(bits[i]) / 2 <= left / (n - r)))) row += bits[i++];
      left -= size(row);
      rows.push(row.trim());
    }
    if (i === bits.length) out.push({ rows, worth: n === 1 ? 1 : loose ? 0.8 : 0.7 });
  }
  return out;
}

/** How much of the box is ink, in slices across it: axis 0 cuts upright slices, axis 1 level ones. */
function nestInk(letters: readonly NestLines[], axis: 0 | 1, from: number, to: number): number[] {
  const N = 72, ink: number[] = [];
  for (let i = 0; i < N; i++) {
    const at = from + ((to - from) * (i + 0.5)) / N;
    let sum = 0;
    for (const lines of letters) {
      const cuts: number[] = [];
      for (const l of lines) for (let k = 0, j = l.length - 2; k < l.length; j = k, k += 2) {
        const p = l[j + axis], q = l[k + axis];
        if (p > at !== q > at) cuts.push(l[j + 1 - axis] + ((l[k + 1 - axis] - l[j + 1 - axis]) * (at - p)) / (q - p));
      }
      cuts.sort((x, y) => x - y);
      for (let k = 1; k < cuts.length; k += 2) sum += cuts[k] - cuts[k - 1];
    }
    ink.push(sum);
  }
  const most = Math.max(...ink, 1e-6);
  return ink.map((v) => v / most);
}

/** Air in each slice, without steps, so that a curve that runs across it stays a curve. */
function nestAir(ink: readonly number[]): number[] {
  const at = (i: number) => (1 - ink[clamp(i, 0, ink.length - 1)]) ** 1.4;
  return ink.map((_, i) => { let s = 0; for (let k = -6; k <= 6; k++) s += at(i + k) * (7 - Math.abs(k)); return 0.1 + (s / 49) * 0.9; });
}

/** Where each place goes when air gives way `k` times as much as ink does. */
function nestGive(air: readonly number[], from: number, to: number, k: number): (v: number) => number {
  const d = (to - from) / air.length, sum = [0];
  for (const a of air) sum.push(sum[sum.length - 1] + (1 + k * a) * d);
  return (v) => {
    const f = (v - from) / d, i = clamp(Math.floor(f), 0, air.length - 1);
    return from + sum[i] + (f - i) * (sum[i + 1] - sum[i]);
  };
}

const nestTotal = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
const nestMoved = (type: NestType, fx: (v: number) => number, fy: (v: number) => number): NestType => {
  const lines = type.lines.map((l) => l.map((v, i) => (i % 2 ? fy(v) : fx(v)))), [a, b, c, d] = type.box;
  return { ...type, lines, box: [fx(a), fy(b), fx(c), fy(d)], path: nestPath(lines), cut: true };
};

interface NestRow { letters: { type: NestType; x: number }[]; l: number; t: number; w: number; h: number }

const nestRow = (letters: NestRow['letters']): NestRow => {
  const l = Math.min(...letters.map((g) => g.x + g.type.box[0])), r = Math.max(...letters.map((g) => g.x + g.type.box[2]));
  const t = Math.min(...letters.map((g) => g.type.box[1])), b = Math.max(...letters.map((g) => g.type.box[3]));
  return { letters, l, t, w: r - l, h: b - t };
};

/**
 * Cut the letters to measure, as one draws a wider or a taller face: the counters give way, stems and bars keep their
 * weight. A stop stays round and a picture stays as it is; both only move along.
 */
function nestCut(row: NestRow, wide: number, high: number): NestRow {
  const stiff = (g: NestType) => g.picture || g.box[3] - g.box[1] < 0.34;
  let { letters } = row;
  if (wide > 1.002) {
    const air = letters.map(({ type: g }) => (stiff(g) ? null : nestAir(nestInk([g.lines], 0, g.box[0], g.box[2]))));
    const own = letters.map(({ type: g }, i) => (air[i] ? (nestTotal(air[i]!) / air[i]!.length) * (g.box[2] - g.box[0]) : 0));
    const gaps = letters.map((g, i) => (i ? g.x + g.type.box[0] - letters[i - 1].x - letters[i - 1].type.box[2] : 0));
    const slack = 0.3, k = (row.w * (wide - 1)) / Math.max(0.02, nestTotal(own) + slack * nestTotal(gaps.map((v) => Math.max(0, v))));
    let x = row.l;
    letters = letters.map(({ type: g }, i) => {
      x += gaps[i] + Math.max(0, gaps[i]) * slack * k;
      const type = air[i] ? nestMoved(g, nestGive(air[i]!, g.box[0], g.box[2], k), (v) => v) : g;
      const at = x - type.box[0];
      x = at + type.box[2];
      return { type, x: at };
    });
  }
  const solid = letters.filter((g) => !stiff(g.type)).map((g) => g.type.lines);
  if (high > 1.002 && solid.length) {
    // Shoulders and feet are drawn round: they keep their curve, the height comes from between them.
    const air = nestAir(nestInk(solid, 1, row.t, row.t + row.h)).map((a, i, all) => (0.35 + a) * smooth(0.12, 0.34, Math.min(i, all.length - 1 - i) / all.length));
    const k = (high - 1) / Math.max(0.02, nestTotal(air) / air.length);
    const f = nestGive(air, row.t, row.t + row.h, k);
    letters = letters.map(({ type, x }) => {
      const m = (type.box[1] + type.box[3]) / 2, low = m > row.t + row.h / 2 ? type.box[3] : type.box[1];
      return { x, type: nestMoved(type, (v) => v, stiff(type) ? (v) => v + f(low) - low : f) };
    });
  }
  return nestRow(letters);
}

/** The letter that takes in the next poster, and by how much its counter gives way for it, in em. */
interface NestGuest { letter: number; by: number }

/** Set one word as a poster: as large as it goes, every row flush with both margins; what still stays free lies on one side. */
function nestSet(word: string, font: string, width: number, height: number, size: number, fill: number, turn: number, host?: NestGuest): NestLetter[] {
  const edge = Math.min(width, height) * 0.055;
  const wide = (width - edge * 2) * size, high = (height - edge * 2) * size;
  let best: { score: number; set: NestRow[]; ems: number[]; gap: number; tall: number } | null = null;
  for (const { rows, worth } of nestRows(word, width < height * 0.95)) {
    const glyphs = rows.map((row) => layoutText(row, { font, size: 100, tracking: -0.018 }).glyphs
      .map((g) => ({ type: nestType(g.ch, font), x: g.x / 100 }))
      .filter((g): g is { type: NestType; x: number } => !!g.type)).filter((r) => r.length);
    if (!glyphs.length) continue;
    let seen = 0;
    const set = glyphs.map((row) => {
      const i = host ? host.letter - seen : -1;
      seen += row.length;
      if (!host || !row[i]) return nestRow(row);
      const own = nestRow([row[i]]), more = nestCut(own, 1 + host.by / own.w, 1);
      return nestRow(row.map((g, k) => (k === i ? more.letters[0] : k > i ? { ...g, x: g.x + more.w - own.w } : g)));
    });
    const least = Math.min(...set.map((r) => wide / r.w));
    let ems = set.map((r) => Math.min(wide / r.w, least * 1.7));
    let gap = 0.055 * Math.min(...ems.map((e, i) => e * set[i].h));
    let tall = nestTotal(set.map((r, i) => r.h * ems[i])) + gap * (set.length - 1);
    const fit = Math.min(1, high / tall);
    ems = ems.map((e) => e * fit);
    gap *= fit;
    tall *= fit;
    const score = Math.max(...set.map((r, i) => r.w * ems[i])) * tall * worth;
    if (!best || score > best.score) best = { score, set, ems, gap, tall };
  }
  if (!best) return [];
  const { ems, gap } = best, gaps = gap * (ems.length - 1);
  const stretch = (free: number, most: number) => 1 + (Math.min(most, Math.max(1, free)) - 1) * fill;
  const taller = stretch((high - gaps) / (best.tall - gaps), 1.6);
  const set = best.set.map((r, i) => nestCut(r, stretch(wide / (r.w * ems[i]), 1.34), taller));
  const broad = Math.max(...set.map((r, i) => r.w * ems[i])), tall = nestTotal(set.map((r, i) => r.h * ems[i])) + gaps;
  const spareX = width - edge * 2 - broad, spareY = height - edge * 2 - tall;
  const x = spareX > width * 0.05 ? (turn % 2 ? spareX / 2 : -spareX / 2) : 0;
  let y = -tall / 2 + (spareY > height * 0.05 ? (turn % 2 ? -spareY / 2 : spareY / 2) : 0);
  const letters: NestLetter[] = [];
  set.forEach((r, i) => {
    const e = ems[i], from = x + (turn % 2 ? broad / 2 - r.w * e : -broad / 2);
    for (const g of r.letters) letters.push({ type: g.type, x: from + (g.x - r.l) * e, y: y - r.t * e, size: e });
    y += r.h * e + gap;
  });
  return letters;
}

/** The font call for letters larger than the traced ones: there the browser's own curves are exact. */
const nestFont = (font: string) => fontAt(font, 200);
const nestLarge = (px: number) => px > NEST_TRACED * 0.85;
/** How far off the traced outline may be, in em. */
const NEST_SLACK = 0.0005;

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

/* ========================================================================= pieces/nest/shutter */

/** Copies one pass may take. */
const NEST_TAPS = 24;

/**
 * The mean of one picture seen through several views, in light, not in paint: squares are close enough to light and
 * leave a flat colour exactly as it was.
 */
const nestFrag = `#version 300 es
precision highp float;
out vec4 o;
uniform sampler2D src;
uniform vec2 size;           // of the picture, px
uniform vec2 half_;          // of what is drawn
uniform float up, count;     // up: -1 when drawing to the stage, which counts its rows from below
uniform vec4 taps[${NEST_TAPS}];  // turn and scale, shift
uniform float heft[${NEST_TAPS}]; // how far the shutter is open
void main() {
  vec2 p = (gl_FragCoord.xy - half_) * vec2(1.0, up);
  vec3 sum = vec3(0.0);
  float all = 0.0;
  for (int i = 0; i < ${NEST_TAPS}; i++) {
    if (float(i) >= count) break;
    vec4 m = taps[i];
    vec3 c = textureLod(src, (vec2(m.x * p.x - m.y * p.y, m.x * p.y + m.y * p.x) + m.zw) / size + 0.5, 0.0).rgb;
    sum += c * c * heft[i];
    all += heft[i];
  }
  o = vec4(sqrt(sum / all), 1.0);
}`;

/* ============================================================================ pieces/nest/hole */

type NestKind = 'hole' | 'dot' | 'stroke' | 'door' | 'bare';
/** Where the next poster lies in this one. */
interface NestOpening {
  kind: NestKind;
  /** The letter it lies in, and the outline of a dot within that letter. */
  letter: number;
  dot: number;
  /** Which outlines of that letter bound the region; none for a door. */
  parts: number[];
  /** Everything here has the colour of the next poster's ground. */
  region: NestLines;
  /** Centre, scale and turn of the next poster. */
  x: number;
  y: number;
  scale: number;
  turn: number;
}

/** Is the point inside? Outlines within outlines count as holes. */
function nestInside(region: NestLines, x: number, y: number): boolean {
  let odd = false;
  for (const l of region) {
    for (let i = 0, j = l.length - 2; i < l.length; j = i, i += 2) {
      if (l[i + 1] > y !== l[j + 1] > y && x < ((l[j] - l[i]) * (y - l[i + 1])) / (l[j + 1] - l[i + 1]) + l[i]) odd = !odd;
    }
  }
  return odd;
}

/**
 * The largest rectangle of the given half size, centre and turn that stays inside: as a factor, 0 when its centre lies
 * outside. Seen from the centre, with the rectangle scaled to a square, this is how near the outline comes in the
 * maximum norm, and along a straight piece that can only happen at an end, on an axis or on a diagonal.
 */
function nestRoom(region: NestLines, x: number, y: number, turn: number, halfW: number, halfH: number): number {
  if (!nestInside(region, x, y)) return 0;
  const c = Math.cos(turn), s = Math.sin(turn);
  let near = Infinity;
  for (const l of region) {
    const n = l.length;
    let dx = l[n - 2] - x, dy = l[n - 1] - y;
    let u0 = (dx * c + dy * s) / halfW, v0 = (dy * c - dx * s) / halfH;
    for (let i = 0; i < n; i += 2) {
      dx = l[i] - x; dy = l[i + 1] - y;
      const u1 = (dx * c + dy * s) / halfW, v1 = (dy * c - dx * s) / halfH;
      const du = u1 - u0, dv = v1 - v0;
      near = Math.min(near, Math.max(Math.abs(u1), Math.abs(v1)));
      for (let k = 0; k < 4; k++) {
        const slope = k === 0 ? du : k === 1 ? dv : k === 2 ? du - dv : du + dv;
        const from = k === 0 ? u0 : k === 1 ? v0 : k === 2 ? u0 - v0 : u0 + v0;
        const t = -from / slope;
        if (t > 0 && t < 1) near = Math.min(near, Math.max(Math.abs(u0 + du * t), Math.abs(v0 + dv * t)));
      }
      u0 = u1; v0 = v1;
    }
  }
  return near;
}

/** The place where a poster of this shape fits largest. */
function nestPlace(region: NestLines, turn: number, halfW: number, halfH: number): { x: number; y: number; room: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const l of region) for (let i = 0; i < l.length; i += 2) {
    x0 = Math.min(x0, l[i]); x1 = Math.max(x1, l[i]); y0 = Math.min(y0, l[i + 1]); y1 = Math.max(y1, l[i + 1]);
  }
  const N = 15;
  const seeds: { x: number; y: number; room: number }[] = [];
  for (let i = 0; i < N * N; i++) {
    const x = x0 + ((x1 - x0) * ((i % N) + 0.5)) / N, y = y0 + ((y1 - y0) * (Math.floor(i / N) + 0.5)) / N;
    const room = nestRoom(region, x, y, turn, halfW, halfH);
    if (room > 0) seeds.push({ x, y, room });
  }
  // In a long slot every place is as large as the next: then rather the middle.
  const mid = (p: { x: number; y: number; room: number }) => p.room * (1 - 0.06 * (Math.abs(p.x - (x0 + x1) / 2) / (x1 - x0) + Math.abs(p.y - (y0 + y1) / 2) / (y1 - y0)));
  seeds.sort((a, b) => mid(b) - mid(a));
  let best = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, room: 0 };
  for (const seed of seeds.slice(0, 4)) {
    let at = seed, sx = (x1 - x0) / N, sy = (y1 - y0) / N;
    for (let k = 0; k < 26; k++) {
      let next = at, good = mid(at) * 1.0001;
      for (let q = 0; q < 8; q++) {
        const a = (q * Math.PI) / 4, x = at.x + Math.cos(a) * sx, y = at.y + Math.sin(a) * sy;
        const p = { x, y, room: nestRoom(region, x, y, turn, halfW, halfH) }, m = mid(p);
        if (m > good) { next = p; good = m; }
      }
      if (next === at) { sx *= 0.55; sy *= 0.55; } else at = next;
    }
    if (!best.room || mid(at) > mid(best)) best = at;
  }
  return best;
}

/** Round the counter there is ink on all sides: there the poster may come closer to the edge. */
const nestSmall = (kind: NestKind, small: number) => (kind === 'hole' ? small ** 0.6 : small);

const nestOnPoster = (g: NestLetter, lines: NestLines): NestLines => lines.map((l) => l.map((v, i) => v * g.size + (i % 2 ? g.y : g.x)));

/** A full stop, the dot of an i: small, compact, and not the whole of a letter unless it is a stop. */
function nestDots(g: NestLetter): number[] {
  const { lines, hole, box } = g.type;
  return lines.map((_, i) => i).filter((i) => {
    if (hole[i]) return false;
    const l = lines[i], xs = l.filter((_, k) => !(k % 2)), ys = l.filter((_, k) => k % 2);
    const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
    let area = 0;
    for (let a = 0, b = l.length - 2; a < l.length; b = a, a += 2) area += l[b] * l[a + 1] - l[a] * l[b + 1];
    return Math.abs(area) / 2 > w * h * 0.7 && w / h > 0.55 && w / h < 1.8 && h < 0.34 && (h < (box[3] - box[1]) * 0.34 || lines.length === 1);
  });
}

/** The region of an opening, read again from another cut of the same letter. */
function nestRegion(g: NestLetter, parts: readonly number[]): NestLines {
  if (parts.length) return nestOnPoster(g, parts.map((k) => g.type.lines[k]));
  const [l, t, r, b] = g.type.box, x0 = g.x + l * g.size, x1 = g.x + r * g.size, y0 = g.y + t * g.size, y1 = g.y + b * g.size;
  return [[x0, y0, x1, y0, x1, y1, x0, y1]];
}

/** The same opening in another cut of the word: same letter, same outlines, a place of its own. */
function nestAgain(o: NestOpening, letters: NestLetter[], width: number, height: number, small: number): NestOpening {
  if (o.letter < 0) return o;
  const region = nestRegion(letters[o.letter], o.parts), at = nestPlace(region, o.turn, width / 2, height / 2);
  return at.room > 0 ? { ...o, region, x: at.x, y: at.y, scale: at.room * nestSmall(o.kind, small) } : { ...o, region };
}

/** Look through the kinds in order and take the first that this word has to offer. */
function nestOpen(letters: NestLetter[], kinds: readonly NestKind[], width: number, height: number, small: number, turn: number): NestOpening {
  const hw = width / 2, hh = height / 2;
  // A long line has plenty of places; a dozen letters are enough to choose from.
  const step = Math.max(1, Math.ceil(letters.length / 12));
  for (const kind of kinds) {
    let best: (NestOpening & { room: number }) | null = null;
    const offer = (letter: number, dot: number, parts: number[], at: { x: number; y: number; room: number }, a: number) => {
      if (at.room > (best?.room ?? 0.004)) best = { kind, letter, dot, parts, region: nestRegion(letters[letter], parts), x: at.x, y: at.y, scale: at.room * nestSmall(kind, small), turn: a, room: at.room };
    };
    letters.forEach((g, i) => {
      if (i % step) return;
      const { lines, hole, box, picture } = g.type;
      if (kind === 'hole') {
        lines.forEach((l, k) => {
          if (!hole[k]) return;
          // The counter, less whatever stands in it.
          const parts = [k, ...lines.map((_, q) => q).filter((q) => !hole[q] && nestInside([l], lines[q][0], lines[q][1]))];
          offer(i, -1, parts, nestPlace(nestRegion(g, parts), turn, hw, hh), turn);
        });
      } else if (kind === 'dot' && !picture) {
        for (const k of nestDots(g)) offer(i, k, [k], nestPlace(nestRegion(g, [k]), turn, hw, hh), turn);
      } else if (kind === 'stroke' && !picture) {
        const parts = lines.map((_, k) => k);
        offer(i, -1, parts, nestPlace(nestRegion(g, parts), 0, hw, hh), 0);
      } else if (kind === 'door') {
        const x0 = g.x + box[0] * g.size, x1 = g.x + box[2] * g.size, y0 = g.y + box[1] * g.size, y1 = g.y + box[3] * g.size;
        const room = Math.min((x1 - x0) / width, (y1 - y0) / height);
        // Of equals, neither the first letter nor the last: a door has wall on both sides.
        offer(i, -1, [], { x: (x0 + x1) / 2, y: (y0 + y1) / 2, room: room * (i && i < letters.length - 1 ? 1 : 0.7) }, 0);
      }
    });
    if (best) return best;
  }
  const a = hw * 0.2, b = hh * 0.2;
  return { kind: 'bare', letter: -1, dot: -1, parts: [], region: [[-a, -b, a, -b, a, b, -a, b]], x: 0, y: 0, scale: 0.2 * small, turn: 0 };
}

/* ========================================================================== pieces/nest/camera */

/** A turn, a scale and a shift: screen = a · x + b, both complex. Relative to one poster, so no number ever gets large. */
interface NestView { ar: number; ai: number; bx: number; by: number }

/** Where the camera is, counted in posters: 1.5 is halfway from poster 1 to poster 2. */
interface NestState {
  depth: number;
  /** The same count for the turn of the picture and for the doors. */
  turn: number;
  door: number;
  /** And for the letters that give way until they reach the margins. */
  fit: number;
  /** Radians on top. */
  roll: number;
  /** Shift on the screen, px. */
  ox: number;
  oy: number;
}

const nestAt = <T>(list: readonly T[], k: number): T => list[((k % list.length) + list.length) % list.length];

/** The view of poster `k` when the camera is at `s`. */
function nestView(steps: readonly NestOpening[], k: number, s: NestState): NestView {
  const o = nestAt(steps, k), f = s.depth - k;
  // Between two posters the scale grows by the same factor in every instant, and so does the way to the middle.
  const zoom = o.scale ** -f, q = (1 - o.scale ** (1 - f)) / (1 - o.scale);
  let turned = 0;
  for (let j = k; j < s.turn; j++) turned += nestAt(steps, j).turn * Math.min(1, s.turn - j);
  for (let j = k - 1; j > s.turn - 1; j--) turned -= nestAt(steps, j).turn * Math.min(1, j + 1 - s.turn);
  const a = s.roll - turned, c = Math.cos(a), n = Math.sin(a);
  const x = o.x * (q - zoom), y = o.y * (q - zoom);
  return { ar: zoom * c, ai: zoom * n, bx: c * x - n * y + s.ox, by: n * x + c * y + s.oy };
}

/** The view of the poster that lies in this one. */
function nestInto(v: NestView, o: NestOpening): NestView {
  const c = Math.cos(o.turn) * o.scale, n = Math.sin(o.turn) * o.scale;
  return { ar: v.ar * c - v.ai * n, ai: v.ar * n + v.ai * c, bx: v.ar * o.x - v.ai * o.y + v.bx, by: v.ar * o.y + v.ai * o.x + v.by };
}
/** The view of the poster this one lies in. */
function nestOutOf(v: NestView, o: NestOpening): NestView {
  const c = Math.cos(o.turn) / o.scale, n = -Math.sin(o.turn) / o.scale;
  const ar = v.ar * c - v.ai * n, ai = v.ar * n + v.ai * c;
  return { ar, ai, bx: v.bx - (ar * o.x - ai * o.y), by: v.by - (ar * o.y + ai * o.x) };
}

/**
 * The steady motion that leads from one view to the other: a zoom, a turn and a push at once, along one spiral.
 * Two parts of it one after the other are again a part of it, which is what lets a handful of copies of a handful
 * of copies stand for every instant the shutter is open.
 */
function nestFlow(from: NestView, to: NestView): (p: number) => NestView {
  const d = from.ar * from.ar + from.ai * from.ai;
  const ar = (to.ar * from.ar + to.ai * from.ai) / d, ai = (to.ai * from.ar - to.ar * from.ai) / d;
  const bx = to.bx - (ar * from.bx - ai * from.by), by = to.by - (ar * from.by + ai * from.bx);
  const grow = Math.log(Math.hypot(ar, ai)), spin = Math.atan2(ai, ar);
  const er = ar - 1, ei = ai, e = er * er + ei * ei;
  return (p) => {
    const s = Math.exp(grow * p), r = s * Math.cos(spin * p), i = s * Math.sin(spin * p);
    const kr = e < 1e-12 ? p : ((r - 1) * er + i * ei) / e, ki = e < 1e-12 ? 0 : (i * er - (r - 1) * ei) / e;
    return { ar: r, ai: i, bx: kr * bx - ki * by, by: kr * by + ki * bx };
  };
}

/* ---- a hand on the zoom ---- */

interface NestHand extends NestState {
  v: number;
  /** Speed of the shift, px/s. */
  vx: number;
  vy: number;
  /** How far turn, door and letters still are from where this depth would have them. */
  lagTurn: number;
  lagDoor: number;
  lagFit: number;
  owned: boolean;
  down: boolean;
  fx: number;
  fy: number;
}
const NEST_DT = 1 / 240;
const nestTurnAt = (d: number) => { const k = Math.floor(d); return k + smooth(0.12, 0.9, d - k); };
const nestDoorAt = (d: number) => { const k = Math.floor(d); return k + smooth(0.02, 0.4, d - k); };

const nestFitAt = (d: number) => { const k = Math.floor(d); return k + smooth(0.55, 0.97, d - k); };

function nestHands(room: {
  size: () => readonly [number, number];
  steps: () => readonly NestOpening[];
  script: (t: number) => NestState;
}): SimSpec<NestHand> {
  const dt = NEST_DT;
  return {
    dt, every: 60,
    init: () => ({ depth: 0, turn: 0, door: 0, fit: 0, roll: 0, ox: 0, oy: 0, v: 0, vx: 0, vy: 0, lagTurn: 0, lagDoor: 0, lagFit: 0, owned: false, down: false, fx: 0, fy: 0 }),
    clone: (s) => ({ ...s }),
    advance(s, t, input: InputTrack) {
      const touch = input.at(t), [W, H] = room.size(), steps = room.steps();
      const x = (touch.x - 0.5) * W, y = (touch.y - 0.5) * H;
      if (touch.down && !s.down) {
        if (!s.owned) {
          const now = room.script(t);
          Object.assign(s, now);
          s.lagTurn = now.turn - nestTurnAt(now.depth);
          s.lagDoor = now.door - nestDoorAt(now.depth);
          s.lagFit = now.fit - nestFitAt(now.depth);
          s.owned = true;
        }
        s.fx = x; s.fy = y;
      }
      // The last move is already some milliseconds old when the finger lifts, and the mean has sunk since.
      if (s.down && !touch.down) s.v *= 1.4;
      s.down = touch.down;
      if (!s.owned) return;
      const d0 = s.depth, x0 = s.ox, y0 = s.oy;
      const lie = (d: number) => { s.depth = d; s.turn = nestTurnAt(d) + s.lagTurn; s.door = nestDoorAt(d) + s.lagDoor; s.fit = nestFitAt(d) + s.lagFit; };
      const calm = Math.exp(-dt * 7);
      s.lagTurn *= calm; s.lagDoor *= calm; s.lagFit *= calm; s.roll *= calm;
      if (s.down) {
        const k = Math.floor(s.depth);
        const a = nestView(steps, k, s), m = a.ar * a.ar + a.ai * a.ai;
        // What lies under the finger…
        const px = s.fx - a.bx, py = s.fy - a.by, wx = (px * a.ar + py * a.ai) / m, wy = (py * a.ar - px * a.ai) / m;
        // …the wheel turns with it, heavier where a poster stands whole…
        const push = (y - s.fy + 0.7 * (x - s.fx)) / (0.44 * Math.min(H, W * 1.2));
        lie(s.depth + push * (1 - 0.5 * Math.cos(2 * Math.PI * s.depth)));
        // …and it is still under the finger afterwards.
        const b = nestView(steps, k, s);
        s.ox += x - (b.ar * wx - b.ai * wy + b.bx);
        s.oy += y - (b.ar * wy + b.ai * wx + b.by);
        s.fx = x; s.fy = y;
        // Far from any poster there is nothing to see: the further out, the more the paper slips, most where one stands whole.
        const far = Math.hypot(s.ox, s.oy) / ((0.1 + 0.22 * Math.sin(Math.PI * s.depth) ** 2) * Math.min(W, H));
        const slip = Math.exp(-dt * 30 * Math.max(0, far - 1));
        s.ox *= slip; s.oy *= slip;
        const soft = 1 - Math.exp(-dt / 0.05);
        s.v += ((s.depth - d0) / dt - s.v) * soft;
        s.vx += ((s.ox - x0) / dt - s.vx) * soft;
        s.vy += ((s.oy - y0) / dt - s.vy) * soft;
      } else {
        // A wheel with one soft notch per poster: fast, it runs over them; slow, it falls into one.
        const drag = 1 + 9 / (1 + s.v ** 2);
        // On the ridge between two notches it does not dither: whichever way it leans, it goes.
        const ridge = Math.max(0, -Math.cos(2 * Math.PI * s.depth)) * Math.tanh(s.v * 12) * 9;
        s.v = clamp(s.v + (ridge - Math.sin(2 * Math.PI * s.depth) * 6.8 - s.v * drag) * dt, -9, 9);
        lie(s.depth + s.v * dt);
        s.vx += (-s.ox * 70 - s.vx * 15) * dt; s.vy += (-s.oy * 70 - s.vy * 15) * dt;
        s.ox += s.vx * dt; s.oy += s.vy * dt;
      }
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

/* ================================================================================= pieces/nest */

/**
 * Nest: a poster with one word, and in the counter, the dot or the stroke of one of its letters the next poster, whole.
 * The camera falls from one into the other; the last one holds the first.
 *
 * word.ts sets the words and reads their outlines, hole.ts finds the place in a letter where a poster fits largest,
 * camera.ts is the way between them. Every poster has its own coordinates, so depth costs no precision.
 */
const params = {
  text: text('WIDE, SHUT, OPEN', '文字', { max: 80, multiline: true, hint: '用逗號或換行分開，一段一張海報；只有一個詞時套在自己裡面' }),
  font: font('900 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  way: pick('auto', '入口', { auto: '輪流', counter: '字谷', dot: '句點、圓點', stroke: '筆畫裡', door: '字母開門' }, { hint: '下一張藏在哪；找不到指定的地方就換一種，最後是字母開門' }),
  size: num(1, '字的大小', { min: 0.45, max: 1, step: 0.01, hint: '1 = 撐到邊距' }),
  fill: num(1, '撐滿', { min: 0, max: 1, step: 0.01, hint: '字谷撐開到貼齊邊距，筆畫粗細不變；0 = 字體原樣' }),
  small: num(0.68, '下一張多小', { min: 0.12, max: 0.95, step: 0.01, unit: '×', hint: '1 = 剛好塞滿入口；越小，俯衝越深' }),
  turn: num(90, '轉向', { min: -180, max: 180, step: 15, unit: '°', hint: '穿過字谷的那一次，畫面轉多少' }),
  stay: num(1.7, '停留', { min: 0.4, max: 4, step: 0.05, unit: '秒', hint: '最後一張停多久；第一張短一些，中間的只停一口氣' }),
  dive: num(0.72, '俯衝時間', { min: 0.25, max: 1.6, step: 0.01, unit: '秒' }),
  over: num(0.5, '衝過頭', { min: 0, max: 1, hint: '到位時多衝多少、歪多少，再修正回來' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '放射拖影的長度，0 = 關閉' }),
  white: color('#f4f4f2', '白'),
  black: color('#0a0a0a', '黑'),
  red: color('#f0240a', '紅'),
};
type Options = Values<typeof params> & CommonOptions;

/** 0: through a counter, with a turn. 1: a letter opens like a door. 2: into a stroke, straight down. */
const nestStyle = (i: number, n: number) => (n === 2 ? i * 2 : i % 3);

function score(o: Options): Score {
  const n = nestWords(o.text).length;
  const depth: Key[] = [{ t: 0, v: 0 }], turn: Key[] = [{ t: 0, v: 0 }], door: Key[] = [{ t: 0, v: 0 }], roll: Key[] = [{ t: 0, v: 0 }], fit: Key[] = [{ t: 0, v: 0 }];
  const marks: Score['marks'] = [];
  const add = (keys: Key[], e: Key['e'], ...next: Key[]) => { keys[keys.length - 1].e = e; keys.push(...next); };
  const D = o.dive, w = o.over;
  // Never two holds alike: the first stands, the next is only a breath, the last stays longest.
  const first = Math.max(0.6, o.stay * 0.5), stands = (i: number) => (i === n - 1 ? o.stay : !i ? first * 0.5 : i % 2 ? Math.max(0.06, o.stay * 0.06) : o.stay * 0.4);
  let t = 0, hold = 0;
  for (let i = 0; i < n; i++) {
    const stand = stands(i);
    const style = nestStyle(i, n), creep = i + 0.004 * stand;
    if (i === n - 1) hold = t + stand;
    const lean = t + stand;
    add(depth, 'linear', { t: lean, v: creep, e: [0.5, 0.02, 0.7, 0.45] });
    if (style === 0) {
      const go = lean + 0.46, land = go + D, back = land + 0.2, rest = back + 0.26;
      depth.push({ t: go, v: i + 0.1, e: [0.5, 0.16, 0.24, 1] }, { t: land, v: i + 1 + 0.03 * w, e: [0.4, 0, 0.35, 1] }, { t: back, v: i + 1 - 0.008 * w, e: [0.4, 0, 0.4, 1] }, { t: rest, v: i + 1 });
      add(turn, 'hold', { t: lean + 0.16, v: i, e: [0.45, 0, 0.6, 0.6] }, { t: go + D * 0.12, v: i + 0.1, e: [0.4, 0.22, 0.2, 1] }, { t: land + 0.04, v: i + 1 });
      add(roll, 'hold', { t: go + D * 0.45, v: 0, e: [0.4, 0, 0.3, 1] }, { t: land + 0.06, v: -6 * w, e: [0.4, 0, 0.35, 1] }, { t: back + 0.1, v: 1.6 * w, e: [0.4, 0, 0.4, 1] }, { t: rest + 0.1, v: 0 });
      marks.push({ t: go, label: '轉進去' });
      t = rest;
    } else if (style === 1) {
      // First a crack, then wide open, and the next word stands in the door before anybody walks through.
      const ajar = lean + 0.04, go = ajar + 0.86, land = go + D, back = land + 0.22, rest = back + 0.32;
      depth.push({ t: go, v: i + 0.1, e: [0.5, 0.14, 0.24, 1] }, { t: land, v: i + 1 + 0.024 * w, e: [0.4, 0, 0.35, 1] }, { t: back, v: i + 1 - 0.005 * w, e: [0.4, 0, 0.4, 1] }, { t: rest, v: i + 1 });
      add(door, 'hold', { t: ajar, v: i, e: [0.3, 0, 0.5, 1] }, { t: ajar + 0.2, v: i + 0.2, e: [0.6, 0, 0.2, 1] }, { t: ajar + 0.6, v: i + 1 });
      add(roll, 'hold', { t: go, v: 0, e: curves.swing }, { t: land - 0.06, v: 3.4 * w, e: [0.4, 0, 0.35, 1] }, { t: back + 0.06, v: -0.7 * w, e: [0.4, 0, 0.4, 1] }, { t: rest + 0.1, v: 0 });
      marks.push({ t: ajar, label: '開門' });
      t = rest;
    } else {
      // The stroke becomes the ground of the next: straight down, no turn, and it hits the bottom.
      const go = lean + 0.44, land = go + D * 0.9, back = land + 0.18, rest = back + 0.34;
      depth.push({ t: go, v: i + 0.1, e: [0.56, 0.12, 0.3, 1] }, { t: land, v: i + 1 + 0.045 * w, e: [0.4, 0, 0.3, 1] }, { t: back, v: i + 1 - 0.012 * w, e: [0.4, 0, 0.4, 1] }, { t: rest, v: i + 1 });
      add(roll, 'hold', { t: go + D * 0.2, v: 0, e: [0.5, 0, 0.5, 1] }, { t: land - 0.1, v: -3.2 * w, e: [0.4, 0, 0.3, 1] }, { t: back, v: 0.8 * w, e: [0.4, 0, 0.4, 1] }, { t: rest + 0.08, v: 0 });
      marks.push({ t: land, label: '撞到底' });
      // It arrives as the font has it. Then the letters give way, and the word takes the whole sheet.
      const wide = land + 0.02;
      add(fit, 'hold', { t: wide, v: i, e: [0.6, 0, 0.2, 1] }, { t: wide + 0.34, v: i + 1 + 0.07 * w, e: [0.4, 0, 0.35, 1] }, { t: wide + 0.62, v: i + 1 });
      t = rest;
    }
    if (style !== 0) add(turn, 'hold', { t: t - 0.12, v: i, e: 'hold' }, { t: t - 0.119, v: i + 1 });
    if (style !== 2) add(fit, 'hold', { t: t - 0.12, v: i, e: 'hold' }, { t: t - 0.119, v: i + 1 });
    if (style !== 1) add(door, 'hold', { t: t - 0.12, v: i, e: 'hold' }, { t: t - 0.119, v: i + 1 });
  }
  const end = t + first * 0.5;
  return {
    tracks: {
      depth: { label: '深度', unit: '張', count: 1, keys: depth },
      turn: { label: '轉向', unit: '張', count: 1, keys: turn },
      door: { label: '開門', unit: '張', count: 1, keys: door },
      fit: { label: '撐開', unit: '張', count: 1, keys: fit },
      roll: { label: '側傾', unit: '°', count: 1, keys: roll },
    },
    marks,
    hold,
    end,
  };
}

interface NestPoster extends NestOpening {
  letters: NestLetter[];
  ground: string;
  ink: string;
  /** The letter with the dot, without its dot; and the opening itself. */
  rest: Path2D | null;
  gap: Path2D;
  /** As the font has the letters: how the word arrives before it takes the sheet. */
  loose?: NestPoster;
}

const nestDress = (open: NestOpening, letters: NestLetter[], ground: string, ink: string): NestPoster => {
  const type = open.dot < 0 ? null : letters[open.letter].type;
  return { ...open, letters, ground, ink, rest: type ? nestPath(type.lines.filter((_, k) => k !== open.dot)) : null, gap: nestPath(open.region) };
};

/** Between two cuts of one word. Letters give way in proportion, so this is exact and not a morph. */
function nestBetween(a: NestPoster, b: NestPoster, f: number): NestPoster {
  const mix = (p: number, q: number) => p + (q - p) * f, all = (p: number[], q: number[]) => p.map((v, i) => mix(v, q[i]));
  const letters = a.letters.map((g, i): NestLetter => {
    const to = b.letters[i], lines = g.type.lines.map((l, k) => all(l, to.type.lines[k]));
    return { type: { ...g.type, lines, box: all(g.type.box, to.type.box) as NestLetter['type']['box'], path: nestPath(lines), cut: true }, x: mix(g.x, to.x), y: mix(g.y, to.y), size: g.size };
  });
  return nestDress({ ...a, region: a.region.map((l, k) => all(l, b.region[k])), x: mix(a.x, b.x), y: mix(a.y, b.y), scale: mix(a.scale, b.scale) }, letters, a.ground, a.ink);
}

/** Grounds in turn, never the same twice in a row, not even round the loop. */
function nestColours(n: number, o: Options): { ground: string; ink: string }[] {
  const { white, black, red } = o;
  const turn = o.way === 'stroke' ? [white, black, red] : n === 2 ? [white, red] : [white, red, black];
  const ground = Array.from({ length: n }, (_, i) => (i === n - 1 && n % 3 === 1 ? turn[1] : turn[i % turn.length]));
  return ground.map((g, i) => {
    const next = ground[(i + 1) % n];
    if (o.way === 'stroke') return { ground: g, ink: next };
    if (o.way === 'auto') return { ground: g, ink: g === white ? black : white };
    return { ground: g, ink: [black, white, red].find((c) => c !== g && c !== next) ?? black };
  });
}

const nestStill: NestView = { ar: 1, ai: 0, bx: 0, by: 0 };

function mount(host: Host<Values<typeof params>>): Renderer {
  const canvas = host.canvas();
  const g = new GL(canvas);
  const { gl } = g;
  const blend = g.program(quadVert, nestFrag);
  /** One instant is drawn here, as curves; a little larger than the stage when something moves. It stays off the card: large flat shapes are quick to fill. */
  const sheet = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const single = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const film = g.texture({ data: new Uint8Array(4), width: 1, height: 1, channels: 4 });
  const half = g.target(4, 4);
  const taps = new Float32Array(NEST_TAPS * 4), heft = new Float32Array(NEST_TAPS);
  let posters: NestPoster[] = [];
  let stale = true;

  const build = () => {
    const { opts: o, width: W, height: H } = host;
    const words = nestWords(o.text), n = words.length;
    const paint = nestColours(n, o);
    const turn = (o.turn * Math.PI) / 180;
    posters = words.map((word, i) => {
      const { ground, ink } = paint[i], merges = ink === paint[(i + 1) % n].ground;
      const style = nestStyle(i, n);
      const kinds: NestKind[] = merges ? ['stroke', 'hole', 'door'] : o.way === 'door' || (o.way === 'auto' && style === 1) ? ['door'] : o.way === 'dot' ? ['dot', 'hole', 'door'] : ['hole', 'dot', 'door'];
      let guest: NestGuest | undefined;
      const set = (fill: number) => nestSet(word, o.font, W, H, o.size, fill, i, guest);
      const look = () => { const letters = set(o.fill); return { letters, open: nestOpen(letters, kinds, W, H, o.small, style ? 0 : turn) }; };
      let { letters, open } = look();
      if (open.kind === 'hole' && !letters[open.letter].type.picture) {
        // A bold letter has a slit for a counter. It moves over a little, or nobody could read what waits inside.
        const slit = (open.scale / o.small ** 0.6) * (Math.abs(Math.sin(turn)) * H + Math.abs(Math.cos(turn)) * W) / letters[open.letter].size;
        const by = clamp(0.18 - slit, 0, 0.08) * o.fill;
        if (by > 0.002) { guest = { letter: open.letter, by }; ({ letters, open } = look()); }
      }
      const poster = nestDress(open, letters, ground, ink);
      if (o.fill && nestStyle((i + n - 1) % n, n) === 2) {
        const loose = set(0);
        poster.loose = nestDress(nestAgain(open, loose, W, H, o.small), loose, ground, ink);
      }
      return poster;
    });
  };

  /* ---- one instant ---- */

  /** Draw what the camera sees into a sheet whose middle is the middle of the stage. */
  const scene = (c: CanvasRenderingContext2D, k: number, view: NestView, door: number, fit: number, px: number) => {
    const see = (i: number): NestPoster => {
      const p = nestAt(posters, i), f = Math.max(0, Math.min(1.2, fit - i + 1));
      return !p.loose || Math.abs(f - 1) < 1e-4 || fit > i + 0.5 ? p : f < 1e-4 ? p.loose : nestBetween(p.loose, p, f);
    };
    const w = c.canvas.width, h = c.canvas.height, hw = w / 2 / px, hh = h / 2 / px;
    const lay = (v: NestView) => c.setTransform(v.ar * px, v.ai * px, -v.ai * px, v.ar * px, v.bx * px + w / 2, v.by * px + h / 2);
    // Go outwards until one ground fills the picture.
    let from = k, v = view;
    for (let i = 0; i < 4; i++) {
      const o = see(from - 1), out = nestOutOf(v, o), m = out.ar * out.ar + out.ai * out.ai, z = Math.sqrt(m);
      const x = -(out.bx * out.ar + out.by * out.ai) / m, y = -(out.by * out.ar - out.bx * out.ai) / m;
      if ((o.kind !== 'door' || door >= from) && nestRoom(o.region, x, y, -Math.atan2(out.ai, out.ar), hw / z, hh / z) >= 1) break;
      from--;
      v = out;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = nestAt(posters, from).ground;
    c.fillRect(0, 0, w, h);
    c.font = nestFont(host.opts.font);
    c.lineJoin = 'round';

    const poster = (i: number, v: NestView, left: number) => {
      const p = see(i), next = nestAt(posters, i + 1), zoom = Math.hypot(v.ar, v.ai), dot = zoom * px;
      if (!left || dot * Math.min(host.width, host.height) < 0.5) return;
      const open = p.kind === 'door' ? clamp(door - i) : 0;
      lay(v);
      const ink = (g: NestLetter, path = g.type.path) => {
        const { box, picture, ch } = g.type, big = g.size * dot;
        // Leave out what lies outside the picture.
        const x = g.x + ((box[0] + box[2]) / 2) * g.size, y = g.y + ((box[1] + box[3]) / 2) * g.size, r = Math.hypot(box[2] - box[0], box[3] - box[1]) * 0.5 * g.size * zoom;
        const sx = v.ar * x - v.ai * y + v.bx, sy = v.ar * y + v.ai * x + v.by;
        if (Math.abs(sx) > hw + r || Math.abs(sy) > hh + r) return;
        c.save();
        c.translate(g.x, g.y);
        if (picture || (!g.type.cut && path === g.type.path && nestLarge(big))) { c.scale(g.size / 200, g.size / 200); c.fillText(ch, 0, 0); }
        else { c.scale(g.size, g.size); c.fill(path); }
        c.restore();
      };
      if (p.kind === 'hole' || p.kind === 'bare') {
        // The colour goes a hair under the ink, so that no light comes through the joint.
        c.fillStyle = c.strokeStyle = next.ground;
        c.fill(p.gap, 'evenodd');
        if (p.kind === 'hole') { c.lineWidth = 1.4 / dot + p.letters[p.letter].size * NEST_SLACK * 2; c.stroke(p.gap); }
      }
      c.fillStyle = p.ink;
      p.letters.forEach((g, q) => {
        if (q !== p.letter) ink(g);
        else if (p.rest) ink(g, p.rest);
        else if (!open) ink(g);
      });
      if (p.kind === 'dot' || open) { c.fillStyle = next.ground; c.fill(p.gap); }
      if (p.kind !== 'door' || open) poster(i + 1, nestInto(v, p), left - 1);
      if (open && open < 0.999) {
        // The leaf is a piece of this poster, letter and ground, hung on its left edge and swinging away from us.
        const a = (open * Math.PI) / 2, l = p.region[0], g = p.letters[p.letter], w = l[4] - l[0], my = (l[1] + l[5]) / 2, e = 1 / dot;
        const swing = (line: readonly number[]) => line.map((_, i) => {
          const j = i - (i % 2), d = line[j] - l[0], far = 1 + (Math.sin(a) * d) / (w * 2.2);
          return i % 2 ? my + (line[i] - my) / far : l[0] + (d * Math.cos(a)) / far;
        });
        lay(v);
        c.fillStyle = p.ground;
        c.fill(nestPath([swing([l[0], l[1] + e, l[4] - e, l[1] + e, l[4] - e, l[5] - e, l[0], l[5] - e])])); // a hair less than the letter, or its edge gets a fringe
        c.fillStyle = p.ink;
        c.fill(nestPath(g.type.lines.map((line) => swing(line.map((q, i) => q * g.size + (i % 2 ? g.y : g.x))))));
      }
    };
    poster(from, v, 6);
  };

  /* ---- the open shutter ---- */

  const expose = (k: number, from: NestView, to: NestView, middle: NestView, shape: (p: number) => readonly [number, number], most: number) => {
    const w = canvas.width, h = canvas.height, px = w / host.width;
    // Work from the wider of the two views: then every other instant is an enlargement of what is there.
    if (Math.hypot(from.ar, from.ai) > Math.hypot(to.ar, to.ai)) [from, to] = [to, from];
    const flow = nestFlow(from, to), last = flow(1);
    let run = 0;
    for (const x of [-0.5, 0.5]) for (const y of [-0.5, 0.5]) {
      const a = x * host.width, b = y * host.height;
      run = Math.max(run, Math.hypot(last.ar * a - last.ai * b + last.bx - a, last.ar * b + last.ai * a + last.by - b) * px);
    }
    const moves = run > 0.8;
    const W = moves ? Math.ceil(w * 0.035) * 2 + w : w, H = moves ? Math.ceil(h * 0.05) * 2 + h : h;
    if (sheet.canvas.width !== W || sheet.canvas.height !== H) { sheet.canvas.width = W; sheet.canvas.height = H; }
    // Doors and letters do not move with the camera: they are drawn at several instants, by eye as many as it takes.
    const [d0, f0] = shape(-0.5), [d1, f1] = shape(0.5), turns = Math.min(most > 12 ? 14 : run < 20 ? 9 : 4, Math.ceil(Math.max(Math.abs(d1 - d0) * 0.4, Math.abs(f1 - f0) * 0.25) * w / 2.5));
    if (turns < 2) scene(sheet, k, moves ? from : middle, ...shape(0), px);
    else {
      if (single.canvas.width !== W || single.canvas.height !== H) { single.canvas.width = W; single.canvas.height = H; }
      sheet.setTransform(1, 0, 0, 1, 0, 0);
      for (let j = 0; j < turns; j++) {
        scene(single, k, moves ? from : middle, ...shape((j + 0.5) / turns - 0.5), px);
        sheet.globalAlpha = 1 / (j + 1);
        sheet.drawImage(single.canvas, 0, 0);
      }
      sheet.globalAlpha = 1;
    }
    gl.bindTexture(gl.TEXTURE_2D, film.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    if (film.width === W && film.height === H) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, sheet.canvas);
    else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, sheet.canvas);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      film.width = W;
      film.height = H;
    }
    // Copies of copies: first over a short piece of the way, then over all of it in steps of that piece.
    const fine = moves ? Math.min(most > 12 ? 8 : 5, Math.ceil(run) + 1) : 1, coarse = run > 8 ? Math.min(most, Math.ceil(run / 9)) : 1, total = fine * coarse;
    // While it plays, a long streak does not need every pixel on the way.
    const rough = most > 12 || run < 40 ? 1 : 0.7;
    const pass = (src: Tex, dst: Target | null, n: number, step: number, shift: number, soft: boolean) => {
      const here = src === half ? rough : 1, grow = here / (dst ? rough : 1);
      for (let j = 0; j < n; j++) {
        const m = moves ? flow(-(j * step + shift) / total) : nestStill;
        // The shutter opens and closes softly: a streak that fades out has no edges one could count.
        heft[j] = soft && n > 1 ? 0.12 + Math.sin((Math.PI * (j + 0.5)) / n) : 1;
        taps[j * 4] = m.ar * grow; taps[j * 4 + 1] = m.ai * grow; taps[j * 4 + 2] = m.bx * px * here; taps[j * 4 + 3] = m.by * px * here;
      }
      g.begin(dst, null);
      blend.use({ src, size: [src.width, src.height], half_: dst ? [dst.width / 2, dst.height / 2] : [w / 2, h / 2], up: dst ? 1 : -1, taps, heft, count: n });
      g.draw();
    };
    g.blend('off');
    if (coarse > 1) {
      g.resize(half, Math.round(W * rough), Math.round(H * rough));
      pass(film, half, fine, 1, 0.5, false);
      pass(half, null, coarse, fine, 0, true);
    } else pass(film, null, fine, 1, 0.5, true);
  };

  /* ---- time ---- */

  const script = (t: number): NestState => {
    const s = host.score;
    return { depth: at(s, 'depth', t), turn: at(s, 'turn', t), door: at(s, 'door', t), fit: at(s, 'fit', t), roll: (at(s, 'roll', t) * Math.PI) / 180, ox: 0, oy: 0 };
  };
  const sim = new Sim<NestHand>(nestHands({
    size: () => [host.width, host.height],
    steps: () => posters,
    script: (t) => script(Math.min(t, host.score.hold)),
  }), host.input);
  let simKey = '';
  const drift = ['depth', 'turn', 'door', 'fit', 'roll', 'ox', 'oy'] as const;

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text || 'A');
      if (changed.has('font')) nestForget(o.font);
      if ([...changed].some((k) => k !== 'take')) stale = true;
      return Math.max(1, graphemes(o.text.replace(/\s/g, '')).length);
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock, still, quality }) {
      if (stale) { build(); stale = false; }
      const { opts: o, score: s } = host;
      const key = JSON.stringify([host.width, host.height, s.hold, s.tracks, o]);
      if (key !== simKey) { simKey = key; sim.forget(0); }
      const hand = host.input.touches.length ? sim.at(clock) : null;
      const open = (o.shutter / 360 / 24) * 1.35; // softly opened, the same exposure takes longer
      let now: NestState, speed: Record<(typeof drift)[number], number>;
      if (hand?.owned) {
        now = { ...hand };
        const lead = clock - Math.floor(clock / NEST_DT + 1e-6) * NEST_DT;
        now.depth += hand.v * lead;
        // The turn follows the depth, so its speed is read off the same curve.
        speed = { depth: hand.v, turn: hand.turn > Math.floor(hand.turn) + 1e-6 ? hand.v : 0, door: 0, fit: 0, roll: 0, ox: hand.vx, oy: hand.vy };
      } else {
        now = script(t);
        // Of the speeds just before and just after take the smaller: a cut is not a movement.
        const e = 1 / 500, a = script(Math.max(0, t - e)), b = script(Math.min(s.end, t + e));
        const slope = (q: (typeof drift)[number]) => { const x = (now[q] - a[q]) / e, y = (b[q] - now[q]) / e; return Math.abs(x) < Math.abs(y) ? x : y; };
        speed = { depth: slope('depth'), turn: slope('turn'), door: slope('door'), fit: slope('fit'), roll: slope('roll'), ox: 0, oy: 0 };
      }
      const k = Math.floor(now.depth);
      const seen = (d: number) => {
        const q = { ...now };
        for (const n of drift) q[n] += speed[n] * d;
        return nestView(posters, k, q);
      };
      expose(k, seen(-open / 2), seen(open / 2), nestView(posters, k, now), (p) => [now.door + speed.door * open * p, now.fit + speed.fit * open * p], still ? NEST_TAPS : Math.round(4 + 6 * quality));
    },
    dispose() { g.dispose(); sheet.canvas.width = sheet.canvas.height = single.canvas.width = single.canvas.height = 0; },
  };
}

const nest = define({
  id: 'nest',
  params,
  score,
  mount,
  poster: 0,
  ratio: 0.625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 2.6,
  say: (o) => nestWords(o.text).join(' '),
});

export type NestOptions = NonNullable<Parameters<typeof nest>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { nest };
