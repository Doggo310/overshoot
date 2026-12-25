/**
 * 唱盤  Deck
 * 唱針的位置就是播放進度，溝紋就是波形；按住唱片會停，轉動就前進或倒退。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { deck } from './deck';
 *   const piece = deck('#stage', { name: '' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 deck.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={deck} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.22:1。
 * 字體　`font` 只寫字重與字體名稱，不寫字級。字體要由頁面載入，沒載入就用系統字體。
 * 環境　需要 WebGL2。沒有、或顯示卡中途斷線時，同樣的字改用 Canvas 2D 繼續動，piece.failed 是 true，piece.why 寫原因；接得回來就自動接回。一頁最好不超過八件。
 * 手勢　拖曳與輕點會錄進時間軸，循環時回到示範動作；不要互動就設 interactive: false。
 * 無障礙　系統開了「減少動態效果」時不自動播放，停在代表畫面；程式呼叫 play() 仍然會播。
 *
 * 方法　play() pause() replay() seek(秒) set({ 選項 }) destroy()　seek(秒, true) 會立刻畫完才返回
 * 讀取　time duration playing score failed why　rate 可寫　await piece.ready 等到字體與第一格就緒
 * 事件　piece.on('end', fn) 會傳回取消用的函式：ready play pause tick loop end take change fail recover
 * 輸出　ghost(秒) 取一格，capture({ width, height, fps }, 每格呼叫) 逐格輸出
 * 時間　傳 score: { tracks: { 軌道: { keys: [{ t: 秒, v: 值, e: 曲線 }] } } } 改節奏；曲線是 [x1, y1, x2, y2]、{ spring: [次數, 阻尼] }、'linear' 或 'hold'
 * 軌道　crane 鏡頭升起、drift 鏡頭緩移、motor 馬達、arm 唱臂抬起、rake 低角度燈、hand 手按住
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 用在音樂、Podcast 或錄音的播放頁。最小約 360×360，或 420×140 的長條；長條會裁掉唱片，時間放在右邊。
 * · 值是秒數。播放中元件自己計時，每秒觸發一次 value；接上真的聲音時，以聲音的時間為準，寫法在程式開頭。
 * · 拿唱頭移動是粗調，轉唱片是細調；「手轉一圈」決定轉一圈等於幾秒。
 * · 曲目起點會在盤面留下空白圈。用 peaks 填入音量，溝紋就是那段聲音的波形。
 * · 播放與暫停由頁面設定 playing；元件本身沒有播放鍵。
 *
 * 選項
 *   live         false                 true | false              操作模式：關掉示範，靜止等人操作；放進產品時打開
 *   disabled     false                 true | false              停用：顯示目前的值，但不能操作
 *   name         ''                    文字                      表單名稱：填了之後，外層 <form> 送出時會帶上目前的值
 *   value        444                   0–7200 秒                 播放位置：從頭算起的秒數，也就是唱針的位置
 *   duration     1090                  10–7200 秒                總長度
 *   playing      true                  true | false              播放中：只在操作模式有作用；關閉時唱臂抬起，圓標轉正停下
 *   chapters     '3:42, 7:05, 10:50, 14:31'  文字，最多 200 字         曲目起點：以逗號分隔；每個起點在盤面上是一圈空白
 *   title        'SECOND HAND'         文字，最多 60 字          標題
 *   artist       'Slow Motors'         文字，最多 40 字          演出者
 *   font         字重與字體名稱                                  字體
 *                '800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   rpm          33.3                  16–78 轉/分               轉速：播放時轉多快
 *   gear         20                    1–120 秒                  手轉一圈：用手把唱片轉一圈，前進或倒退幾秒
 *   weight       1                     0.4–3 ×                   重量：重的起步慢，放手後滑得遠
 *   ground       '#f0240a'             顏色                      底座顏色
 *   paper        '#f4f4f2'             顏色                      圓標顏色
 *   head         '#f0240a'             顏色                      唱頭顏色：標示目前位置，和黑色盤面要有對比
 *   peaks        ''                    文字，最多 20000 字       波形：以逗號分隔的音量，從頭到尾；留空時由隨機種子產生
 *   step         1                     0.1–60 秒                 刻度：值與方向鍵每次移動的秒數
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

/** Build a demo pass from a few poses: [time, x, y, down]. Fills in eased motion at 60 samples/s. */
function gesture(poses: readonly (readonly [number, number, number, boolean])[]): Touch[] {
  const out: Touch[] = [];
  for (let i = 0; i < poses.length; i++) {
    const [t0, x0, y0, d0] = poses[i];
    const next = poses[i + 1];
    if (!next) {
      out.push({ t: t0, x: x0, y: y0, down: d0, over: d0 });
      break;
    }
    const [t1, x1, y1] = next;
    for (let t = t0; t < t1 - 1e-4; t += 1 / 60) {
      const p = (t - t0) / (t1 - t0);
      const s = p * p * p * (p * (p * 6 - 15) + 10); // minimum-jerk: how a hand actually moves
      out.push({ t, x: x0 + (x1 - x0) * s, y: y0 + (y1 - y0) * s, down: d0, over: true });
    }
  }
  return out;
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

/* ========================================================================= pieces/deck/shaders */

/**
 * One ray per pixel (several while the camera or the arm rushes) meets a plinth, a record and an arm. Each is a layer
 * of its own that works out its own soft edge, so the triangles only have to cover it; they never show.
 * The record is a field of grooves: where they are too fine to be seen their slopes become a distribution, and the
 * reflection of each lamp is the share of slopes that send it here. That share is a closed formula, so nothing can shimmer.
 */
const deckVert = `#version 300 es
layout(location = 0) in vec3 place; // on the plate, or already on the screen when z is 9
uniform vec3 eyeB, rightB, upB, aimB;
uniform vec4 lens;
uniform float sink;
void main() {
  vec3 d = vec3(place.xy, place.z - sink) - eyeB;
  vec4 p = vec4(dot(d, rightB) / lens.x, dot(d, upB) / lens.y, 0.0, dot(d, aimB));
  gl_Position = place.z > 8.0 ? vec4(place.xy, 0.0, 1.0) : p;
}`;

const deckHead = `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 o;
uniform vec3 eyeA, eyeB, rightA, rightB, upA, upB, aimA, aimB;
uniform vec4 lens;    // tangent across, tangent up, radians per pixel, aperture
uniform vec2 focus;   // distance, 1 = straight from above
uniform vec4 disc;    // angle, angle passed while the shutter is open, taps, radius of the pin
uniform vec4 armA, armB; // needle x, y, direction, height
uniform vec3 ground, paper, head;
uniform vec4 cue;     // focus ring: inside, outside; low lamp; how far the lamps are open
uniform vec4 zone;    // inner, outer edge of the grooves; label; lift of the record
uniform vec2 size;
uniform float takes;
${glslKit}
const float PI = 3.14159265;
const vec3 KEY = vec3(-1.55, 2.95, 3.3);
const vec3 SOFT = vec3(2.6, 0.9, 3.4);

float sq(float x) { return x * x; }
struct Ray { vec3 o, d; vec2 dh; float down; };
/** The place of the arm at one moment: tip and back of the head, pivot, and the way from the needle to it. */
struct Arm { vec3 tip, back, post, along; float up; };
Arm place(float k) {
  vec4 a = mix(armA, armB, k);
  Arm m;
  m.along = vec3(cos(a.z), sin(a.z), 0.0);
  m.tip = vec3(a.xy, a.w + 0.056);
  m.back = m.tip + m.along * 0.13;
  m.post = vec3(a.xy, 0.128) + m.along * 1.2;
  m.up = a.w;
  return m;
}
/** Footprint of a pixel on the plate, out from the middle and around it. */
vec2 foot(Ray r, float t, vec2 R) {
  float grow = lens.z * t + lens.w * abs(t - focus.x) / focus.x * t;
  float c = dot(r.dh, R), s = 1.0 - c * c;
  return grow * vec2(sqrt(sq(c / r.down) + s), sqrt(s / (r.down * r.down) + c * c));
}
/** Closest approach of a ray to a segment: distance, way along the ray, share of the segment. */
vec3 near(vec3 p, vec3 d, vec3 a, vec3 b) {
  vec3 u = b - a, w = p - a;
  float uu = dot(u, u), ud = dot(u, d), uw = dot(u, w), dw = dot(d, w);
  float s = clamp((uw - ud * dw) / max(uu - ud * ud, 1e-5), 0.0, 1.0);
  float t = max(dot(a + u * s - p, d), 0.0);
  s = clamp(dot(p + d * t - a, u) / uu, 0.0, 1.0);
  return vec3(length(p + d * t - a - u * s), t, s);
}
vec3 matte(vec3 albedo, vec3 p, vec3 n, float key, float soft) {
  vec3 a = KEY - p, b = SOFT - p;
  float ka = max(dot(n, normalize(a)), 0.0) * 23.0 / dot(a, a), kb = max(dot(n, normalize(b)), 0.0) * 19.0 / dot(b, b);
  return albedo * (0.62 * ka * key + 0.40 * kb * soft + 0.05);
}

`;

/** Everything a layer shares: the loop over the shutter, and the way to the screen. */
const deckTail = `
void main() {
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float grain2 = fract(grain * 7.13 + 0.37);
  vec2 s = gl_FragCoord.xy / size * 2.0 - 1.0;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 24; i++) {
    if (float(i) >= takes) break;
    float k = takes < 1.5 ? 0.5 : (float(i) + grain) / takes;
    Ray r;
    r.o = mix(eyeA, eyeB, k);
    r.d = normalize(mix(aimA, aimB, k) + mix(rightA, rightB, k) * s.x * lens.x + mix(upA, upB, k) * s.y * lens.y);
    float h = length(r.d.xy);
    r.dh = h > 1e-4 ? r.d.xy / h : vec2(1.0, 0.0);
    r.down = max(-r.d.z, 0.02);
    sum += layer(r, k, grain2);
  }
  sum /= takes;
  vec3 c = sum.rgb / max(sum.a, 1e-4);
  c = mix(c, 0.72 + 0.28 * (1.0 - exp(-(c - 0.72) / 0.28)), step(0.72, c));
  o = vec4((toSrgb(c) + dither(gl_FragCoord.xy)) * sum.a, sum.a);
}`;

const deckPlinthFrag = `${deckHead}
uniform vec4 box;     // time on the plinth: x, y, w, h
uniform vec3 ink, mark;
uniform sampler2D time;
/** How much of a lamp the paint sees past the arm. wide: tangent of half the lamp. */
float unshaded(vec3 p, vec3 lamp, float wide, Arm m) {
  vec3 d = normalize(lamp - p);
  vec3 a = near(p, d, m.back, m.post), b = near(p, d, m.tip, m.tip + m.along * 0.115), c = near(p, d, vec3(m.post.xy, 0.0), vec3(m.post.xy, 0.17));
  float tube = (1.0 - smoothstep(-1.0, 1.0, (a.x - 0.0165) / (wide * a.y + 0.002))) * min(1.0, 0.0165 / (wide * a.y + 0.004));
  return (1.0 - tube) * smoothstep(-1.0, 1.0, (b.x - 0.034) / (wide * b.y + 0.002)) * smoothstep(-1.0, 1.0, (c.x - 0.088) / (wide * c.y + 0.002));
}
vec4 layer(Ray r, float k, float grain) {
  Arm m = place(k);
  float t = (r.o.z + zone.w) / r.down;
  vec3 q = r.o + r.d * t;
  float rr = length(q.xy);
  vec2 R = q.xy / max(rr, 1e-4), f = foot(r, t, R);
  /* Shadows of the record and of the arm on the paint. */
  vec2 a = q.xy + (KEY.xy - q.xy) * zone.w / (KEY.z + zone.w), b = q.xy + (SOFT.xy - q.xy) * zone.w / (SOFT.z + zone.w);
  float key = smoothstep(-0.006, 0.006, length(a) - 1.0), soft = smoothstep(-0.035, 0.05, length(b) - 1.0);
  float touch = 1.0 - 0.55 * exp(-max(rr - 1.0, 0.0) / 0.018);
  key *= unshaded(q, KEY, 0.028, m);
  soft *= 0.35 + 0.65 * unshaded(q, SOFT, 0.2, m);
  vec2 u = (q.xy - box.xy) / box.zw;
  float inside = step(0.0, u.x) * step(u.x, 1.0) * step(0.0, u.y) * step(u.y, 1.0);
  float lod = log2(max(f.x / box.z * float(textureSize(time, 0).x), 1.0));
  vec3 paint = mix(ground, ink, textureLod(time, vec2(u.x, 1.0 - u.y), lod).a * inside);
  float line = smoothstep(-0.7, 0.7, (rr - cue.x) / max(f.x, 1e-4)) * smoothstep(-0.7, 0.7, (cue.y - rr) / max(f.x, 1e-4));
  vec3 c = matte(paint, q, vec3(0.0, 0.0, 1.0), key, soft) * touch;
  vec3 H = normalize(normalize(SOFT - q) - r.d);
  c += 0.006 * soft * exp(-(1.0 - H.z) * 22.0) * focus.y;
  c *= mix(smoothstep(11.0, 2.0, rr), 1.0, focus.y); // from down there the paint runs off into a dark room
  return vec4(mix(c, mark, line), 1.0); // the ring is a signal: no shadow falls on it
}
${deckTail}`;

/** `close`: near enough to see single grooves. From above that arithmetic is left out: there they are only slopes. */
const deckVinylFrag = (close: boolean) => `${deckHead}
uniform vec3 low;     // direction of the low lamp
uniform sampler2D groove;
const float PITCH = 0.0030;
/** A lamp as the surface meets it: slope needed across the groove and along it, and what the angles leave of it. */
vec3 meet(vec3 L, vec3 V, vec2 R) {
  vec3 H = normalize(L + V);
  float hz = max(H.z, 0.08), c = 1.0 - clamp(dot(L, H), 0.0, 1.0), c2 = c * c, h2 = hz * hz;
  return vec3(dot(H.xy, R) / hz, dot(H.xy, vec2(-R.y, R.x)) / hz, (0.045 + 0.955 * c2 * c2 * c) / (8.0 * PI * max(V.z, 0.12) * h2 * h2));
}
/** Share of slopes, spread vr across and vt along around s0 and w0, that meet the lamp. */
float glint(vec3 m, float s0, float w0, float vr, float vt) {
  float r = m.x - s0, t = m.y - w0, q = vr * vt;
  return m.z * exp(-0.5 * (r * r * vt + t * t * vr) / q) * inversesqrt(q);
}
vec4 layer(Ray ray, float k, float grain) {
  Arm m = place(k);
  float t0 = ray.o.z / ray.down;
  vec3 p = ray.o + ray.d * t0, V = -ray.d;
  float r = max(length(p.xy), 0.2);
  vec2 R = p.xy / r, f = foot(ray, t0, R);
  float fr = f.x, ft = f.y;
  float over = smoothstep(1.0 + 0.6 * fr, 1.0 - 0.6 * fr, r);
  vec3 Lk = normalize(KEY - p), Ls = normalize(SOFT - p);

  /* The arm in the way of the lamps. */
  vec3 a = near(p, Lk, m.back, m.post), b = near(p, Lk, m.tip, m.tip + m.along * 0.115), c = near(p, Ls, m.tip, m.post);
  float key = (1.0 - (1.0 - smoothstep(-1.0, 1.0, (a.x - 0.0165) / (0.028 * a.y + 0.002))) * min(1.0, 0.0165 / (0.028 * a.y + 0.004)))
    * smoothstep(-1.0, 1.0, (b.x - 0.034) / (0.028 * b.y + 0.002));
  float soft = 1.0 - 0.3 * smoothstep(0.02 + 0.2 * c.y, 0.0, c.x) * min(1.0, 0.1 / (c.y + 0.05));

  float th = atan(p.y, p.x) + disc.x;
  float loud = 0.0, land = 0.0, tone = 0.0;
  float lod = clamp(log2(max(fr * 512.0, 1e-3)), 0.0, 4.0);
  float n = clamp(disc.z, 1.0, 3.0);
  for (int i = 0; i < 3; i++) {
    if (float(i) >= n) break;
    float at = th + disc.y * (n < 1.5 ? k - 0.5 : (float(i) + grain) / n - 0.5);
    vec3 g = textureLod(groove, vec2(at / (2.0 * PI), r), lod).rgb;
    loud += g.r; land += g.g; tone += g.b;
  }
  loud /= n; land /= n; tone = tone / n - 0.5;
  float sway = 0.03 + 0.3 * loud, per = sway * PITCH / r;
${close ? `
  float k1 = 90.0, k2 = 233.0;
  ft += r * abs(disc.y);
  float turns = (1.0 - r) / PITCH - th / (2.0 * PI);
  float w = exp(-10.0 * sq(fr / PITCH));
  float w1 = w * exp(-0.5 * sq(k1 * ft / r)), w2 = w * exp(-0.5 * sq(k2 * ft / r));
  float ring = floor(turns);
  float p1 = k1 * th + ring * 1.7, p2 = k2 * th + ring * 4.1;
  float shift = sway * (0.7 * sin(p1) * w1 + 0.3 * sin(p2) * w2);
  float lean = 0.6 * per * (0.7 * k1 * cos(p1) * w1 + 0.3 * k2 * cos(p2) * w2);
  float x = fract(turns) - 0.5 + shift * w;
  float g = 0.24 + 0.17 * loud;
  float wall = smoothstep(g + 0.09, g - 0.06, abs(x));
  float s0 = clamp(x * 9.0, -1.0, 1.0) * wall * 0.62 * w * (1.0 - land);
  float bare = mix(mix(0.16 - 0.1 * loud, 1.0, land), max(1.0 - wall, land), w);
  float rest = 1.0 - w * w, still1 = 1.0 - w1 * w1, still2 = 1.0 - w2 * w2;` : `
  const float k1 = 90.0, k2 = 233.0, w = 0.0, s0 = 0.0, lean = 0.0, rest = 1.0, still1 = 1.0, still2 = 1.0;
  float bare = mix(0.16 - 0.1 * loud, 1.0, land);`}
  float vr = 0.006 + rest * (0.05 + 0.16 * loud);
  float vt = 0.0005 + 0.0075 * loud * loud + 0.0007 * abs(tone) + per * per * 0.25 * (0.5 * k1 * k1 * still1 + 0.1 * k2 * k2 * still2);
  float cut = (1.0 - bare) * (0.55 + 0.9 * loud + 0.8 * tone * (1.0 - w));
  /* The rim is rounded, and so is the step at the label. */
  float rim = smoothstep(0.984, 1.0, r) - 0.8 * smoothstep(zone.z + 0.016, zone.z + 0.002, r), bend = 0.05 * abs(rim);
  key *= 24.0 * cue.w; soft *= 1.9 * cue.w;
  vec3 mk = meet(Lk, V, R), ms = meet(Ls, V, R);
  float v = key * (cut * glint(mk, s0, lean, vr + 0.0011, vt + 0.0011) + bare * glint(mk, rim * 0.6, 0.0, 0.0016 + bend, 0.0016))
    + soft * (cut * glint(ms, s0, lean, vr + 0.006, vt + 0.006) + bare * glint(ms, rim * 0.6, 0.0, 0.0355 + bend, 0.0355));
${close ? `  v += cue.z * 0.24 * (cut + 0.25 * bare) * glint(meet(low, V, R), s0, lean, vr * 0.8 + 0.004, vt + 0.004);` : ''}
  vec3 col = vec3(0.0035) + vec3(1.0, 0.985, 0.965) * v;
  col *= 1.0 - 0.75 * smoothstep(0.012, 0.0, r - zone.z);
  return vec4(col, 1.0) * over;
}
${deckTail}`;

const deckStudio = `
/** The studio as polished metal sees it. */
vec3 studio(vec3 p, vec3 d, float dim) {
  float box = smoothstep(0.36, 0.52, d.z) * smoothstep(-0.05, 0.3, d.x + 0.25 * d.y) * smoothstep(0.98, 0.86, d.x);
  float strip = smoothstep(0.045 + dim, 0.02 - dim * 0.4, abs(dot(d, normalize(vec3(0.72, 0.38, 0.0))) + 0.42 - 0.1 * d.z)) * smoothstep(0.1, 0.3, d.z);
  vec3 c = vec3(0.025 + 0.05 * max(d.z, 0.0)) + 0.95 * box + 1.9 * strip * 0.0325 / (0.0325 + dim * 0.6);
  float down = smoothstep(0.02 + dim, -0.06 - dim, d.z);
  vec2 hit = p.xy + d.xy * (p.z + 0.05) / max(-d.z, 0.05);
  vec3 under = mix(vec3(0.012), ground * 0.45, smoothstep(0.99, 1.01, length(hit)));
  under = mix(under, paper * 0.6, smoothstep(zone.z + 0.01, zone.z - 0.01, length(hit)));
  // At a glancing angle everything below is squeezed into a line: take its average.
  under = mix(vec3(0.05), under, smoothstep(0.05, 0.4, -d.z) * (1.0 - min(dim * 2.0, 1.0)));
  return mix(c, under, down);
}
`;

const deckLabelFrag = `${deckHead}${deckStudio}
uniform sampler2D label;
vec4 layer(Ray ray, float k, float grain) {
  Arm m = place(k);
  float t0 = ray.o.z / ray.down;
  vec3 p = ray.o + ray.d * t0;
  float r = length(p.xy), fr = foot(ray, t0, p.xy / max(r, 1e-4)).x;
  float on = smoothstep(zone.z + fr, zone.z - fr, r);
  float print = 0.0, n = max(1.0, disc.z);
  float lod = log2(max(fr / zone.z * 384.0, 1.0)) + 0.15;
  for (int i = 0; i < 12; i++) {
    if (float(i) >= n) break;
    float a = disc.x + disc.y * (n < 1.5 ? k - 0.5 : (float(i) + grain) / n - 0.5);
    vec2 q = vec2(cos(a) * p.x - sin(a) * p.y, sin(a) * p.x + cos(a) * p.y) / zone.z;
    print += textureLod(label, q * vec2(0.5, -0.5) + 0.5, lod).a;
  }
  print /= n;
  float luma = dot(paper, vec3(0.3, 0.6, 0.1));
  vec3 type = mix(vec3(0.86), vec3(0.0035), step(0.2, luma));
  vec3 b = near(p, normalize(KEY - p), m.tip, m.tip + m.along * 0.115);
  vec3 lab = matte(mix(paper, type, print), p, vec3(0.0, 0.0, 1.0), smoothstep(-1.0, 1.0, (b.x - 0.034) / (0.028 * b.y + 0.002)), 1.0);
  lab *= 1.0 - 0.35 * smoothstep(zone.z - 0.012, zone.z, r);
  /* Pin in the middle: a small steel dome in a hole. */
  vec3 dn = normalize(vec3(p.xy / disc.w * 0.42, 0.9));
  lab = mix(lab, vec3(0.004), smoothstep(disc.w + 0.004 + fr, disc.w + 0.004 - fr, r));
  lab = mix(lab, studio(p + vec3(0.0, 0.0, 0.02), reflect(ray.d, dn), 0.3), smoothstep(disc.w + fr, disc.w - fr, r));
  return vec4(lab, 1.0) * on;
}
${deckTail}`;

/** Dust: a short fibre. */
const deckSpeckFrag = `${deckHead}
uniform vec4 speckA, speckB;
vec4 layer(Ray r, float k, float grain) {
  vec4 s = mix(speckA, speckB, k);
  vec3 fibre = vec3(0.0024, 0.0009, 0.0005), hit = near(r.o, r.d, s.xyz - fibre, s.xyz + fibre);
  float g = lens.z * hit.y + lens.w * abs(hit.y - focus.x);
  return vec4(vec3(0.92), 1.0) * smoothstep(s.w + g, s.w - g, hit.x) * min(1.0, sq(s.w / (0.4 * g + 0.001)));
}
${deckTail}`;

const deckArmFrag = `${deckHead}${deckStudio}
float slab(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }

/* The arm: x along it from the needle to the pivot, y across. Returns distance and which part. */
vec2 arm(vec3 p) {
  float len = 1.2;
  vec3 q = p - vec3(0.055, 0.0, 0.056);
  // The head: a block that tapers towards the needle, so it points.
  float taper = 1.0 - 0.30 * smoothstep(0.09, -0.09, q.x);
  vec2 d = vec2(slab(vec3(q.x, q.y / taper, (q.z - 0.0165) / mix(1.0, taper, 0.8) + 0.0165), vec3(0.082, 0.034, 0.0172), 0.004) * 0.72, 1.0);
  float t = clamp((p.x - 0.11) / (len + 0.13 - 0.11), 0.0, 1.0);
  float tube = max(length(vec2(p.y, p.z - mix(0.0545, 0.128, t))) - 0.0148, max(0.128 - p.x, p.x - len - 0.2));
  if (tube < d.x) d = vec2(tube, 2.0);
  vec3 n = p - vec3(0.003, 0.0, 0.0);
  float h = clamp(n.z / 0.046, 0.0, 1.0);
  float pin = length(n - vec3(0.022 * h, 0.0, 0.046 * h)) - mix(0.0012, 0.0062, h);
  if (pin < d.x) d = vec2(pin, 3.0);
  vec2 k = vec2(length(p.xy - vec2(len, 0.0)) - 0.088, abs(p.z - 0.04) - 0.13);
  float post = length(max(k + 0.006, 0.0)) + min(max(k.x + 0.006, k.y + 0.006), 0.0) - 0.006;
  if (post < d.x) d = vec2(post, 4.0);
  return d;
}


vec4 layer(Ray ray, float k, float grain) {
  Arm m = place(k);
  vec3 across = vec3(-m.along.y, m.along.x, 0.0), V = -ray.d;
  vec3 from = ray.o - vec3(m.tip.xy, 0.0);
  vec3 o1 = vec3(dot(from, m.along), dot(from, across), ray.o.z), d1 = vec3(dot(ray.d, m.along), dot(ray.d, across), ray.d.z);
  float t0 = ray.o.z / ray.down;
  float end = length(ray.o.xy + ray.d.xy * t0) < 1.0 ? t0 : (ray.o.z + zone.w) / ray.down;
  float t = max(0.02, (ray.o.z - 0.23) / ray.down);
  float best = 1e3, tb = t, part = 0.0;
  for (int i = 0; i < 44; i++) {
    vec3 q = o1 + d1 * t;
    q.z -= m.up * clamp(1.0 - q.x / 1.2, 0.0, 1.0);
    vec2 d = arm(q);
    float g = lens.z * t + lens.w * (abs(t - focus.x) + max(t - focus.x - 0.35, 0.0)), e = d.x / g;
    if (e < best) { best = e; tb = t; part = d.y; }
    if (d.x < 0.15 * g || t > end) break;
    t = min(t + max(d.x * 0.92, 0.0004), end + 0.003);
  }
  float cover = smoothstep(0.95, 0.12, best);
  vec3 q = o1 + d1 * tb;
  q.z -= m.up * clamp(1.0 - q.x / 1.2, 0.0, 1.0);
  float e = max(0.0008, lens.z * tb * 0.5), m0 = arm(q).x;
  vec3 n = vec3(arm(q + vec3(e, 0.0, 0.0)).x, arm(q + vec3(0.0, e, 0.0)).x, arm(q + vec3(0.0, 0.0, e)).x) - m0 + 1e-7;
  bool tube = part > 1.5 && part < 2.5, pin = part > 2.5 && part < 3.5;
  if (tube) n = vec3(0.0, q.y, q.z - mix(0.0545, 0.128, clamp((q.x - 0.11) / 1.22, 0.0, 1.0)));
  if (pin) n = vec3(q.x - 0.003 - 0.022 * clamp(q.z / 0.046, 0.0, 1.0), q.y, 0.02 * abs(q.y));
  n = normalize(n);
  vec3 N = vec3(m.along.xy * n.x + across.xy * n.y, n.z), P = ray.o + ray.d * tb;
  float c = 1.0 - clamp(dot(N, V), 0.0, 1.0), c2 = c * c, fres = 0.04 + 0.96 * c2 * c2 * c;
  float dim = clamp((lens.z * tb + lens.w * abs(tb - focus.x)) / (pin ? 0.0035 : 0.0165), part > 3.5 ? 0.6 : 0.0, pin ? 0.22 : 0.7);
  vec3 room = studio(P, reflect(ray.d, N), dim);
  vec3 body = matte(part > 3.5 ? vec3(0.012) : head, P, N, 1.0, 0.7 + 0.3 * N.z) + fres * 0.8 * room;
  if (part < 1.5) body += head * 0.22 * max(dot(N, V), 0.0);
  if (tube) body = 0.9 * room + 0.02;
  if (pin) body = 0.75 * mix(room, vec3(dot(room, vec3(0.3, 0.5, 0.2))), 0.7) + matte(vec3(0.22), P, N, 1.0, 1.0);
  return vec4(body, 1.0) * cover;
}
${deckTail}`;

/** Lays a picture made small over the whole stage. */
const deckCopyFrag = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D src;
void main() { o = texture(src, uv); }`;

/* =================================================================================== core/rand */

/** Deterministic randomness. Nothing in Overshoot calls Math.random: same seed, same film. */

/** Hash up to three numbers to 0..1. Stateless, so any frame can ask in any order. */
function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul((a * 1000) | 0, 0x9e3779b1) ^ Math.imul((b * 1000) | 0, 0x85ebca6b) ^ Math.imul((c * 1000) | 0, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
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

/* ========================================================================== pieces/deck/record */

/** Lengths are in radii of the record. Angles turn clockwise, as the record does. */
const deckSize = { outer: 0.965, inner: 0.425, label: 0.34, arm: 1.2, reach: 1.36, lift: 0.075 };
/** The pivot stands upper right. With these two lengths the needle crosses the record along a straight line. */
const deckPivot = [Math.cos(0.73) * deckSize.reach, Math.sin(0.73) * deckSize.reach] as const;
const deckRows = 512;
const deckCols = 512;

/** Where the needle is on the plate for a given distance from the middle, and which way the arm then points. */
function deckNeedle(r: number) {
  const { reach: d, arm: l } = deckSize;
  const a = Math.acos(clamp((d * d + r * r - l * l) / (2 * d * r), -1, 1));
  const at = 0.73 - a;
  const x = Math.cos(at) * r, y = Math.sin(at) * r;
  return { x, y, turn: Math.atan2(y - deckPivot[1], x - deckPivot[0]) };
}
/** The other way round: how far out the needle stands when the arm points there. */
function deckReach(turn: number) {
  const x = deckPivot[0] + Math.cos(turn) * deckSize.arm, y = deckPivot[1] + Math.sin(turn) * deckSize.arm;
  // Beyond the line pivot–middle the distance would grow again: that side counts as negative.
  const side = Math.cos(turn) * deckPivot[1] - Math.sin(turn) * deckPivot[0];
  return side < 0 ? 0 : Math.hypot(x, y);
}

/** '3:42, 7:05' or '222 425' to seconds. */
const deckTimes = (list: string, end: number) =>
  (list.match(/\d+(?::\d+)*(?:\.\d+)?/g) ?? [])
    .map((s) => s.split(':').reduce((sum, part) => sum * 60 + Number(part), 0))
    .filter((t) => t > 0 && t < end)
    .sort((a, b) => a - b);

interface DeckRecord {
  /** Seconds to distance from the middle, and back. */
  radius(t: number): number;
  time(r: number): number;
  /** Loudness over angle (across) and distance (down), and beside it how much bare land there is. */
  groove(): Uint8Array;
}

/**
 * Cuts the record. Loud music needs wide grooves, so it takes more room; between two tracks the groove
 * hurries on and leaves a bare ring. Without `peaks` the music is made up from the seed.
 */
function deckCut(duration: number, chapters: string, peaks: string, seed: number): DeckRecord {
  const { outer, inner } = deckSize;
  const starts = [0, ...deckTimes(chapters, duration)].slice(0, 40);
  const given = (peaks.match(/\d*\.?\d+/g) ?? []).map(Number);
  const top = Math.max(...given, 1e-6);
  const track = (t: number) => {
    let i = starts.length - 1;
    while (i && starts[i] > t) i--;
    return i;
  };
  const level = (t: number) => {
    if (given.length > 1) {
      const p = clamp(t / duration) * (given.length - 1), i = Math.min(given.length - 2, Math.floor(p));
      return clamp((given[i] + (given[i + 1] - given[i]) * (p - i)) / top);
    }
    const i = track(t), from = starts[i], to = starts[i + 1] ?? duration, p = (t - from) / (to - from);
    // Passages: a track has five to nine of them, each at its own level.
    const parts = 5 + Math.floor(hash(i, seed, 1) * 5), k = Math.floor(p * parts), f = p * parts - k;
    const of = (n: number) => (n < 0 || n >= parts ? 0.12 : 0.2 + 0.8 * hash(i * 17 + n, seed, 2) ** 0.8);
    const now = of(k) + (of(k + 1) - of(k)) * smooth(0.93, 1, f);
    return clamp((0.45 + 0.55 * hash(i, seed, 3)) * now * (0.85 + 0.3 * noise1(t * 0.3, seed)) * smooth(0, 0.012, p) * smooth(1, 0.975, p));
  };

  const n = 1400, sum = new Float64Array(n + 1);
  const gap = 0.02 * Math.min(1, 8 / starts.length); // share of the width a bare ring takes
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + (0.55 + 0.9 * level(((i + 0.5) / n) * duration)) / n;
  const bare = gap * sum[n];
  const cell = duration / n;
  for (let k = 1; k < starts.length; k++) {
    const j = clamp(Math.round(starts[k] / cell), 1, n);
    for (let i = j; i <= n; i++) sum[i] += bare;
  }
  const all = sum[n];
  const radius = (t: number) => {
    const p = clamp(t / duration) * n, i = Math.min(n - 1, Math.floor(p));
    return outer - ((outer - inner) * (sum[i] + (sum[i + 1] - sum[i]) * (p - i))) / all;
  };
  const time = (r: number) => {
    const want = (clamp((outer - r) / (outer - inner)) * all);
    let lo = 0, hi = n;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (sum[m] <= want) lo = m; else hi = m; }
    return ((lo + clamp((want - sum[lo]) / (sum[lo + 1] - sum[lo] || 1))) / n) * duration;
  };

  const groove = () => {
    const out = new Uint8Array(deckRows * deckCols * 4);
    const rings = starts.slice(1).map((t) => { const i = clamp(Math.round(t / cell), 1, n); return [outer - ((outer - inner) * sum[i]) / all, outer - ((outer - inner) * (sum[i] - bare)) / all]; });
    const beat = new Float32Array(deckCols);
    for (let row = 0; row < deckRows; row++) {
      const r = (row + 0.5) / deckRows;
      const t = time(r), i = track(t), loud = r > outer || r < inner ? 0 : level(t);
      const land = r > outer ? smooth(outer, outer + 0.004, r) : r < inner ? smooth(inner, inner - 0.003, r)
        : Math.max(0, ...rings.map(([a, b]) => smooth(a - 0.0015, a + 0.0005, r) * smooth(b + 0.0015, b - 0.0005, r)));
      // A bar of music lasts about one turn, so its beats lie side by side and draw a slow spiral.
      const beats = [4, 3, 4, 8, 2, 6][Math.floor(hash(i, seed, 5) * 6)], sway = hash(i, seed, 6) - 0.5;
      const from = starts[i], to = starts[i + 1] ?? duration, lead = ((t - from) / Math.max(1, to - from)) * (sway + Math.sign(sway) * 0.35);
      const punch = 0.25 + 0.6 * hash(i, seed, 7), grain = hash(row, seed, 8) - 0.5;
      for (let c = 0; c < deckCols; c++) {
        const p = ((c / deckCols + lead) * beats) % 1;
        const q = p < 0 ? p + 1 : p;
        beat[c] = Math.exp(-q * 5) * smooth(0, 0.05, q) * 1.5 + 0.35 * Math.exp(-((q + 0.5) % 1) * 9);
      }
      for (let c = 0; c < deckCols; c++) {
        const a = clamp(loud * (1 - punch + punch * beat[c]) + loud * 0.3 * grain);
        const o = (row * deckCols + c) * 4;
        out[o] = a * 255;
        out[o + 1] = land * 255;
        out[o + 2] = clamp(0.5 + grain) * 255;
        out[o + 3] = 255;
      }
    }
    return out;
  };
  return { radius, time, groove };
}

/* =========================================================================== pieces/deck/stage */

/** Where the record lies on the stage. Units: record radii, middle of the record at 0,0, y up. */
interface DeckStage {
  /** Pixels per record radius. */
  scale: number;
  /** Middle of the stage, on the plate. */
  mx: number; my: number;
  width: number; height: number;
  /** Box for the time on the plinth, and which side its figures stand on. */
  box: { x: number; y: number; w: number; h: number };
  wide: boolean;
  /** The figures begin at the left edge of their box. */
  left: boolean;
}

/* Aspect ratio, middle of the record as a share of the stage, its radius as a share of the shorter side. */
const film = [[0.5, 0.36, 0.41, 0.6], [0.78, 0.4, 0.42, 0.57], [1, 0.4, 0.45, 0.545], [1.2, 0.365, 0.45, 0.585], [1.6, 0.345, 0.52, 0.635], [2.4, 0.29, 0.52, 0.8], [3, 0.27, 0.5, 1.02]];
const used = [[0.5, 0.465, 0.4, 0.44], [0.8, 0.465, 0.45, 0.44], [1, 0.46, 0.475, 0.43], [1.5, 0.34, 0.5, 0.47], [2.2, 0.27, 0.5, 0.62], [3, 0.27, 0.5, 1.02]];

function deckStage(width: number, height: number, live: boolean): DeckStage {
  const a = width / height, table = live ? used : film;
  let i = 1;
  while (i < table.length - 1 && table[i][0] < a) i++;
  const p = clamp((a - table[i - 1][0]) / (table[i][0] - table[i - 1][0]));
  const [, cx, cy, k] = table[i].map((v, n) => mix(table[i - 1][n], v, p));
  const scale = k * Math.min(width, height);
  return {
    scale, width, height, wide: a > 2, left: a > 2 || a < 0.7,
    mx: (0.5 - cx) * width / scale, my: (cy - 0.5) * height / scale,
    box: { x: 0, y: 0, w: 1, h: 1 },
  };
}

/**
 * The largest box of the given shape that fits between the record and the lower right corner.
 * On a long, low stage the figures stand in the middle of the free end.
 */
function deckBox(s: DeckStage, ratio: number): DeckStage['box'] {
  const px = 1 / s.scale;
  const pad = clamp(Math.min(s.width, s.height) * 0.042, 11, 34) * px;
  const right = s.mx + (s.width / 2) * px - pad, foot = s.my - (s.height / 2) * px + pad;
  const clear = 1.05 + pad * 0.6;
  let lo = 0, hi = s.width * px - pad * 2;
  if (s.wide) hi = right - Math.max(clear, 0);
  const middle = s.wide ? s.my : 0;
  for (let i = 0; i < 24; i++) {
    const w = (lo + hi) / 2, h = w / ratio;
    const y0 = s.wide ? middle - h / 2 : foot;
    const nx = right - w, ny = clamp(0, y0, y0 + h);
    const free = Math.hypot(Math.max(nx, 0), ny) > clear && nx > 0 && h < (s.height * px - pad * 2) * (s.wide ? 1 : 0.4);
    // Below the record there is room of another kind.
    const under = !s.wide && y0 + h < -clear && h < s.height * px * 0.3;
    if (free || under) lo = w;
    else hi = w;
  }
  const w = Math.max(lo, 0.1), h = w / ratio;
  return { x: right - w, y: s.wide ? middle - h / 2 : foot, w, h };
}

/** Where the low lamp stands: beyond the needle, just above the far rim. */
function deckLow(needle: number): number[] {
  const n = deckNeedle(needle), a = Math.atan2(n.y, n.x) + Math.PI / 2 - 0.1, h = 0.42;
  return [Math.cos(a) * Math.cos(h), Math.sin(a) * Math.cos(h), Math.sin(h)];
}

interface DeckCamera { eye: number[]; r: number[]; u: number[]; f: number[]; tx: number; ty: number; focus: number; blur: number }

const FAR = 4.8;
/**
 * One camera from a needle's height to straight above. `crane` 0 = down at the groove, 1 = the top view,
 * exactly frontal and sharp to the edges; `drift` is the slow travel that never quite stops.
 */
function deckCamera(s: DeckStage, needle: number, crane: number, drift: number): DeckCamera {
  const n = deckNeedle(needle);
  const k = clamp(crane), soft = k * k * (3 - 2 * k);
  const along = Math.atan2(n.y, n.x) + Math.PI / 2; // the low camera looks down the grooves
  const yaw = mix(along + 0.46, Math.PI / 2, soft) + (1 - k) * drift * 0.05;
  const lift = mix(0.3, Math.PI / 2, Math.pow(k, 0.8));
  const far = Math.exp(mix(Math.log(0.32), Math.log(FAR), k)) * (1 - 0.022 * drift * k);
  const e = Math.pow(k, 1.5);
  const tall = clamp((s.height / s.width - 1) / 0.8);
  const at = [mix(n.x + mix(-0.02, 0.002, tall), s.mx, e), mix(n.y + 0.0, s.my, e), mix(0.034 + 0.052 * clamp(-drift), 0, k)];
  const f = [Math.cos(yaw) * Math.cos(lift), Math.sin(yaw) * Math.cos(lift), -Math.sin(lift)];
  const r = [Math.sin(yaw), -Math.cos(yaw), 0];
  const u = [r[1] * f[2], -r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const half = Math.exp(mix(Math.log(0.21 * (1 + 0.55 * tall)), Math.log(s.height / 2 / s.scale / FAR), k));
  const eye = at.map((v, i) => v - f[i] * far);
  // Down there the lens is wide open and stays on the spot where the needle lands.
  const sharp = mix((n.x - eye[0]) * f[0] + (n.y - eye[1]) * f[1] - eye[2] * f[2], far, k);
  return { eye, r, u, f, ty: half, tx: (half * s.width) / s.height, focus: sharp, blur: 0.012 * Math.pow(1 - k, 2) };
}
/** A point of the stage (0..1, y down) on the plate. */
function deckPick(c: DeckCamera, x: number, y: number, z = 0): [number, number] {
  const a = (x * 2 - 1) * c.tx, b = (1 - y * 2) * c.ty;
  const d = [0, 1, 2].map((i) => c.f[i] + c.r[i] * a + c.u[i] * b);
  const t = (z - c.eye[2]) / Math.min(d[2], -0.02);
  return [c.eye[0] + d[0] * t, c.eye[1] + d[1] * t];
}

/* ========================================================================== pieces/deck/motion */

const DECK_DT = 1 / 240;
const TURN = Math.PI * 2;

interface DeckState {
  /** Record: angle and speed. Platter under it: speed. The record only rests on the platter and can slip. */
  turn: number; spin: number; platter: number;
  /** Where the music is, in seconds, and what is still to be made good. */
  value: number; owed: number;
  /** Needle: distance from the middle; how high the arm is (0 = in the groove, 1 = up). */
  r: number; rv: number; up: number; uv: number;
  /** The arm is on its way to another groove. */
  flight: boolean;
  /** Who holds what: nobody, the record, the arm. */
  hand: 0 | 1 | 2;
  down: boolean;
  /** Finger: its angle, the angle it has gathered, a smoothed copy with a speed, and the grip. */
  fa: number; fsum: number; fs: number; fv: number; grip: number;
  /** Motor off: the angle the record is brought to, label upright, and how much of the way counts as music. */
  park: number; counts: number;
  /** Seconds since the needle last landed. */
  landed: number;
  /** Was the motor on a moment ago? */
  on: boolean;
}

interface DeckWorld {
  record: DeckRecord;
  duration: number;
  /** Radians per second at speed. */
  speed: number;
  weight: number;
  /** Seconds of music in one turn by hand. */
  gear: number;
  live: boolean;
  motor(t: number): boolean;
  /** Is the arm meant to be up? In a product that follows from the motor. */
  raised(t: number): boolean;
  /** A point of the stage on the plate, at this moment's camera. */
  pick(x: number, y: number, t: number): [number, number];
  /** Radius of the smallest target, in record radii. */
  thumb: number;
  /** The angle at which the record is brought to rest; 0 = label upright. */
  upright: number;
  start(): DeckState;
}

function deckRest(record: DeckRecord, value: number, running: boolean, speed: number): DeckState {
  return {
    turn: 0, spin: running ? speed : 0, platter: running ? speed : 0, value, owed: 0,
    r: record.radius(value), rv: 0, up: running ? 0 : 1, uv: 0, flight: false, hand: 0, down: false,
    fa: 0, fsum: 0, fs: 0, fv: 0, grip: 0, park: 0, counts: 0, landed: 99, on: running,
  };
}

/** What is under the finger? 2 = the head of the arm, 1 = the record, 0 = nothing. */
function deckHit(x: number, y: number, r: number, thumb: number): 0 | 1 | 2 {
  const n = deckNeedle(r);
  // The head reaches back from the needle towards the pivot.
  const ax = Math.cos(n.turn), ay = Math.sin(n.turn), dx = x - n.x, dy = y - n.y;
  const along = clamp(dx * ax + dy * ay, -0.15, 0.02);
  if (Math.hypot(dx - ax * along, dy - ay * along) < Math.max(0.07, thumb)) return 2;
  return Math.hypot(x, y) < 1 ? 1 : 0;
}

/** Longer ways are made by the arm; shorter ones by turning the record. */
const deckFar = (duration: number) => Math.max(5, duration * 0.012);

function deckMotion(w: DeckWorld): SimSpec<DeckState> {
  const { record, duration, speed, weight, gear, live } = w;
  const far = deckFar(duration);
  const slip = speed / (0.3 * weight); // the mat pulls the record along: up to speed in 0.3 s
  const wrap = (a: number) => a - TURN * Math.round(a / TURN);
  const dt = DECK_DT;

  /** Motor off: choose the upright position nearest to where the record would run out. */
  const settle = (s: DeckState, counted: boolean) => {
    const glide = clamp(s.spin * 0.42, -14, 14);
    s.park = w.upright + TURN * Math.round((s.turn + glide - w.upright) / TURN);
    const way = s.park - s.turn;
    s.counts = counted && glide * way > 0 && Math.abs(glide) > 0.6 ? Math.min(1, glide / way) : 0;
  };
  const move = (s: DeckState, seconds: number) => {
    const to = s.value + seconds;
    s.value = live ? clamp(to, 0, duration) : Math.min(to, duration);
  };

  return {
    dt,
    every: 30,
    init: w.start,
    clone: (s) => ({ ...s }),
    advance(s, t, input: InputTrack) {
      const on = w.motor(t);
      const touch = input.at(t);
      if (s.on && !on && !s.hand) settle(s, false);
      s.on = on;

      /* What arrives from the page or the keyboard. */
      for (const signal of input.sent(t - dt, t)) {
        const to = clamp(Number(signal.value) || 0, 0, duration), way = to - (s.value + s.owed);
        if (s.hand) continue; // the hand has the last word
        if (Math.abs(way) > far) { s.value = to; s.owed = 0; s.flight = true; } else if (on) s.owed += way;
        else { s.value = to; s.owed = 0; }
        // Standing still, the record answers a key with one whole turn.
        if (!on && way) { s.park = clamp(s.park + TURN * Math.sign(way), TURN * Math.round((s.turn - 9) / TURN), TURN * Math.round((s.turn + 9) / TURN)); s.counts = 0; }
      }

      /* The hand. */
      if (touch.down) {
        const [x, y] = w.pick(touch.x, touch.y, t);
        const a = -Math.atan2(y, x);
        const arm = Math.atan2(y - deckPivot[1], x - deckPivot[0]);
        if (!s.down) {
          s.hand = deckHit(x, y, s.r, w.thumb);
          s.value = clamp(s.value + s.owed, live ? 0 : -99, duration);
          s.owed = 0;
          s.fa = a;
          s.fsum = s.fs = s.turn;
          s.fv = 0;
          if (s.hand === 2) { s.flight = false; s.grip = wrap(deckNeedle(s.r).turn - arm); }
        }
        if (s.hand === 1) {
          const step = wrap(a - s.fa);
          // Close to the middle a finger only holds.
          if (Math.hypot(x, y) > 0.12) s.fsum += step;
          s.fa = a;
        }
        s.down = true;
        if (s.hand === 2) s.fa = arm;
      } else if (s.down) {
        s.down = false;
        if (s.hand === 1 && !on) settle(s, true);
        if (s.hand === 2) { s.flight = true; s.value = clamp(record.time(s.r), 0, duration); }
        s.hand = 0;
      }

      /* Platter: a heavy thing on a motor. */
      s.platter += clamp(((on ? speed : 0) - s.platter) * 14, -speed / (0.55 * weight), speed / (0.4 * weight)) * dt;

      /* Record. */
      const before = s.turn;
      if (s.hand === 1) {
        // The finger comes in samples; the record follows a smooth copy of it and brings its own mass.
        const fast = 90;
        s.fv += ((s.fsum - s.fs) * fast * fast - 2 * fast * s.fv) * dt;
        s.fs += s.fv * dt;
        const k = 55 / Math.sqrt(weight);
        let pull = (s.fs - s.turn) * k * k + 2 * k * (s.fv - s.spin);
        const edge = live && ((s.value <= 0 && s.fs < s.turn) || (s.value >= duration && s.fs > s.turn));
        if (edge) { pull = -s.spin * 40; s.fsum += (s.turn - s.fs) * 0.5; s.fs = s.turn; } // nothing left to play: the finger slips
        s.spin += clamp(pull, -900 / weight, 900 / weight) * dt;
      } else if (on) {
        const d = s.platter - s.spin;
        s.spin += clamp(d * 60, -slip, slip) * dt;
      } else {
        const k = 7.5 / Math.sqrt(weight);
        s.spin += ((s.park - s.turn) * k * k - 2 * k * s.spin) * dt;
      }
      s.spin = clamp(s.spin, -60, 60);
      s.turn += s.spin * dt;
      const counted = s.hand === 1 ? 1 : on ? (live || s.up < 0.02 ? 1 : 0) : s.hand ? 0 : s.counts;
      if (s.hand !== 2) move(s, (s.turn - before) * counted * (on && !s.hand ? 1 / speed : gear / TURN));
      if (s.owed) {
        const pay = s.owed * (1 - Math.exp(-dt / 0.09));
        s.value += pay;
        s.owed = Math.abs(s.owed) < 0.002 ? 0 : s.owed - pay;
      }

      /* Arm. */
      const raise = s.hand === 2 || s.flight || w.raised(t);
      const home = record.radius(s.value);
      if (s.hand === 2) {
        const want = clamp(deckReach(s.fa + s.grip), deckSize.inner, deckSize.outer + 0.06);
        const k = 60;
        s.rv += ((want - s.r) * k * k - 2 * k * s.rv) * dt;
        s.r += s.rv * dt;
        s.value = clamp(record.time(s.r), 0, duration);
      } else if (raise) {
        if (s.up > 0.45 || !s.flight) {
          const k = 13;
          s.rv += ((home - s.r) * k * k - 2 * k * s.rv) * dt;
          s.r += s.rv * dt;
        }
        if (s.flight && s.up > 0.45 && Math.abs(home - s.r) < 0.0015 && Math.abs(s.rv) < 0.03) s.flight = false;
      } else {
        s.r = home;
        s.rv = 0;
      }
      // Up by a lever, down by its own weight, against oil.
      s.uv += (raise ? (1 - s.up) * 900 - 60 * s.uv : -26 - 7 * s.uv) * dt;
      s.up += s.uv * dt;
      s.landed += dt;
      if (s.up < 0) {
        if (s.uv < -0.8) s.landed = 0;
        s.up = 0;
        s.uv = s.uv < -0.8 ? -s.uv * 0.22 : 0;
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

/* =========================================================================== pieces/deck/print */

/** Everything printed: the label of the record and the time on the plinth. */
const HOLE = 0.09; // of the label's radius

/** The label is a disc of one ink on one paper: words above and below the hole, as large as the circle allows. */
function deckLabel(c: HTMLCanvasElement, o: { title: string; artist: string; font: string }, foot: string, ink: string) {
  const S = c.width, R = S / 2, ctx = c.getContext('2d')!;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, S, S);
  ctx.fillStyle = ink;
  const say = (b: TextBlock, x: number, base: number, font: string) => {
    ctx.font = fontAt(font, b.size);
    for (const g of b.glyphs) ctx.fillText(g.ch, x + g.x, base + g.y - b.ascent);
  };
  /** Room to the left and right between two heights. */
  const chord = (a: number, b: number, rim: number) => { const y = Math.max(Math.abs(a), Math.abs(b)); return y < rim ? Math.sqrt(rim * rim - y * y) : 0; };
  const caps = (font: string) => { const m = measurer(font, 100).measureText('H國'); return m.actualBoundingBoxAscent / 100; };

  const title = o.title.trim(), artist = o.artist.trim();
  const cap = caps(o.font);
  const rim = R * 0.91, hole = R * HOLE * 1.7;
  type Plan = { size: number; up: TextBlock | null; down: TextBlock | null };
  const cut = (lines: string[], size: number) => (lines.length ? layoutText(lines.join('\n'), { font: o.font, size, tracking: -0.025, leading: 0.94, align: 'center' }) : null);
  const words = title ? layoutText(title, { font: o.font, size: 100, tracking: -0.025 }) : null;
  let best: Plan = { size: 0, up: null, down: null };
  if (words) {
    for (let k = 1; k <= 6; k++) {
      // Break the title into about k lines, then share them between the two halves.
      const wide = Math.max(...words.lines.map((l) => l.w));
      const seen = new Set<string>();
      for (const slack of [1, 1.15, 1.35, 1.6]) {
        const b = layoutText(title, { font: o.font, size: 100, tracking: -0.025, width: (wide / k) * slack });
        const lines = b.lines.map((l) => rowText(b, l.from, l.to));
        const key = lines.join('\n');
        if (seen.has(key) || lines.length > 7) continue;
        seen.add(key);
        const half = Math.ceil(lines.length / 2);
        const wides = b.lines.map((l) => l.w / 100);
        const [up, down] = [lines.slice(0, half), lines.slice(half)];
        let lo = 4, hi = R;
        for (let i = 0; i < 14; i++) {
          const size = (lo + hi) / 2, ok = [up, down].every((ls, below) => ls.every((_, n) => {
            const base = below ? hole + cap * size + n * 0.94 * size : -hole - (ls.length - 1 - n) * 0.94 * size;
            const top = base - cap * size;
            const room = chord(top, base + size * 0.04, rim) * 2;
            const last = below ? base < rim * (artist || foot ? 0.55 : 0.8) : top > -rim * 0.84;
            return last && wides[n + (below ? half : 0)] * size <= room;
          }));
          if (ok) lo = size; else hi = size;
        }
        if (lo > best.size) best = { size: lo, up: cut(up, lo), down: cut(down, lo) };
      }
    }
  }
  if (best.up) say(best.up, R - best.up.width / 2, R - hole - (best.up.lines.length - 1) * 0.94 * best.size, o.font);
  let y = hole;
  if (best.down) { say(best.down, R - best.down.width / 2, R + hole + cap * best.size, o.font); y = hole + cap * best.size + (best.down.lines.length - 1) * 0.94 * best.size; }

  // Small print: who, and how long the side is. One size, set in the free part of the lower half.
  const small = [artist, foot].filter(Boolean);
  if (small.length) {
    const from = y + R * (best.down ? 0.1 : 0.06), room = rim - from;
    const font = o.font.replace(/^(?:(?:normal|bold|[1-9]\d\d)\s+)+/, '600 ');
    let lo = 3, hi = Math.min(R * 0.17, room / (small.length * 1.3));
    const make = (size: number) => layoutText(small.join('\n'), { font, size, leading: 1.18, tracking: -0.005, align: 'center' });
    for (let i = 0; i < 12; i++) {
      const size = (lo + hi) / 2, b = make(size);
      if (b.lines.every((l, n) => l.w <= chord(from, from + size * (0.8 + n * 1.18), rim) * 1.94)) lo = size; else hi = size;
    }
    const b = make(lo);
    say(b, R - b.width / 2, R + from + lo * 0.76, font);
  }
}
const rowText = (b: TextBlock, from: number, to: number) => {
  let out = '';
  for (let i = from; i < to; i++) {
    const g = b.glyphs[i], p = b.glyphs[i - 1];
    if (i > from && g.x - (p.x + p.w) > b.size * 0.08) out += ' ';
    out += g.ch;
  }
  return out;
};

const deckClock = (seconds: number, fine: boolean, end: number) => {
  const t = Math.max(0, seconds) + 1e-4, h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = Math.floor(t % 60);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${end >= 3600 ? `${h}:${two(m)}` : m}:${two(s)}${fine ? `.${Math.floor((t * 10) % 10)}` : ''}`;
};

/** Height of the figures, in em. */
const deckFigures = (font: string) => measurer(font, 100).measureText('0123456789').actualBoundingBoxAscent / 100;
const SET = -0.01; // figures this large stand closer
/** Width of a time with the widest figures in it: what has to be kept free. */
function deckWide(font: string, text: string) {
  const m = measurer(font, 100), zero = Math.max(...'023456789'.split('').map((d) => m.measureText(d).width)) / 100;
  return [...text].reduce((w, c) => w + (/\d/.test(c) ? zero : m.measureText(c).width / 100) + SET, -SET);
}
/**
 * Draws the time into its canvas, and the full length beneath it when there is room for it. The left edge
 * depends on the number of figures alone, so while the seconds run nothing before them shifts.
 */
function deckReadout(c: HTMLCanvasElement, font: string, now: string, whole: string, widest: string, left: boolean) {
  const ctx = c.getContext('2d')!, f = deckFigures(font);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#fff';
  const line = (text: string, size: number, base: number) => {
    ctx.font = fontAt(font, size);
    let x = left ? 2 : c.width - 2 - deckWide(font, text) * size;
    [...text].forEach((ch, i, all) => {
      ctx.fillText(ch, x, base - (ch === ':' ? size * 0.045 : 0));
      const next = all[i + 1] ?? '';
      x += ctx.measureText(ch + next).width - ctx.measureText(next).width + SET * size;
    });
  };
  const size = (c.width - 4) / deckWide(font, widest);
  line(now, size, f * size + 2);
  if (whole) line(whole, size * 0.42, f * size * 1.72 + 2);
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

/* ================================================================================= pieces/deck */

/**
 * Deck: a playback control. The needle's place is the progress, the grooves are the waveform, and the record can be
 * held, turned back and let go. Record and platter are two bodies with a slipping mat between them.
 *
 * With `playing` the deck counts by itself and fires `value` once a second. With real sound the sound leads:
 *   audio.ontimeupdate = () => deck.set({ value: audio.currentTime });
 *   deck.on('value', () => { if (Math.abs(audio.currentTime - deck.value) > 1.5) audio.currentTime = deck.value; });
 */
const params = {
  ...controlParams,
  value: num(444, '播放位置', { min: 0, max: 7200, step: 1, unit: '秒', hint: '從頭算起的秒數，也就是唱針的位置' }),
  duration: num(1090, '總長度', { min: 10, max: 7200, step: 1, unit: '秒' }),
  playing: flag(true, '播放中', { hint: '只在操作模式有作用；關閉時唱臂抬起，圓標轉正停下' }),
  chapters: text('3:42, 7:05, 10:50, 14:31', '曲目起點', { max: 200, hint: '以逗號分隔；每個起點在盤面上是一圈空白' }),
  title: text('SECOND HAND', '標題', { max: 60 }),
  artist: text('Slow Motors', '演出者', { max: 40 }),
  font: font('800 "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  rpm: num(33.3, '轉速', { min: 16, max: 78, step: 0.1, unit: '轉/分', hint: '播放時轉多快' }),
  gear: num(20, '手轉一圈', { min: 1, max: 120, step: 1, unit: '秒', hint: '用手把唱片轉一圈，前進或倒退幾秒' }),
  weight: num(1, '重量', { min: 0.4, max: 3, step: 0.05, unit: '×', hint: '重的起步慢，放手後滑得遠' }),
  ground: color('#f0240a', '底座顏色'),
  paper: color('#f4f4f2', '圓標顏色'),
  head: color('#f0240a', '唱頭顏色', { hint: '標示目前位置，和黑色盤面要有對比' }),
  peaks: text('', '波形', { hidden: true, max: 20000, hint: '以逗號分隔的音量，從頭到尾；留空時由隨機種子產生' }),
  step: num(1, '刻度', { min: 0.1, max: 60, step: 0.1, unit: '秒', hidden: true, hint: '值與方向鍵每次移動的秒數' }),
};
type DeckOptions = Values<typeof params>;

function score(): Score {
  const land = 0.86, top = 2.45, hold = 5.05, free = 5.72, lift = 6.55, end = 8.1;
  return {
    tracks: {
      crane: { label: '鏡頭升起', count: 1, keys: [
        { t: 0, v: 0, e: 'linear' }, { t: 1.22, v: 0.02, e: [0.62, 0, 0.12, 1] }, { t: top, v: 1, e: 'hold' }, { t: lift + 0.22, v: 1, e: [0.7, 0, 0.3, 1] }, { t: end, v: 0 },
      ] },
      drift: { label: '鏡頭緩移', count: 1, keys: [{ t: 0, v: -1, e: [0.6, 0, 0.3, 1] }, { t: land + 0.06, v: -0.1, e: 'linear' }, { t: top, v: 0, e: 'linear' }, { t: lift, v: 1, e: curves.swing }, { t: end, v: -1 }] },
      motor: { label: '馬達', count: 1, keys: [{ t: 0, v: 0, e: 'hold' }, { t: 0.12, v: 1, e: 'hold' }, { t: lift + 0.1, v: 0 }] },
      arm: { label: '唱臂抬起', count: 1, keys: [{ t: 0, v: 1, e: 'hold' }, { t: land - 0.38, v: 0, e: 'hold' }, { t: lift, v: 1 }] },
      rake: { label: '低角度燈', count: 1, keys: [{ t: 0, v: 1, e: 'linear' }, { t: 1.2, v: 1, e: 'linear' }, { t: 1.55, v: 0, e: 'hold' }, { t: end - 0.42, v: 0, e: 'linear' }, { t: end, v: 1 }] },
      hand: { label: '手按住', count: 1, keys: [{ t: 3.2, v: 0, e: 'hold' }, { t: 3.2, v: 1, e: 'hold' }, { t: free, v: 0 }] },
    },
    marks: [{ t: land, label: '落針' }, { t: 3.2, label: '按住' }, { t: hold + 0.12, label: '倒轉' }, { t: free, label: '放手' }, { t: lift, label: '抬臂' }],
    hold,
    end,
  };
}
/** A hand that is not seen: it stops the record, holds it, takes it back a quarter turn and lets go. */
function demo(_o: unknown, s: Score): Touch[] {
  const keys = s.tracks.hand.keys, on = keys.find((k) => k.v > 0)?.t ?? 3.2, off = Math.max(s.hold + 0.4, keys[keys.length - 1].t);
  const back = s.hold + 0.12;
  return gesture([
    [on, 0.27, 0.2, true], [back, 0.272, 0.202, true], [Math.min(back + 0.3, off - 0.16), 0.1, 0.5, true], [off - 0.13, 0.1, 0.49, true], [off, 0.15, 0.3, true], [off + 0.001, 0.15, 0.3, false],
  ]);
}

function mount(host: Host<DeckOptions>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const [plinth, grooves, plain, tag, metal, dust] = [deckPlinthFrag, deckVinylFrag(true), deckVinylFrag(false), deckLabelFrag, deckArmFrag, deckSpeckFrag].map((f) => g.program(deckVert, f));
  const copy = g.program(quadVert, deckCopyFrag);
  const small = g.target(4, 4);
  /** A ring on the plate, wide enough for whatever the layer paints there. */
  const ring = (...radii: number[]) => {
    const n = 48, out: number[] = [];
    for (let k = 1; k < radii.length; k++) for (let q = 0; q < n; q++) for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      const w = ((q + b) / n) * Math.PI * 2, r = radii[k - 1 + a];
      out.push(Math.cos(w) * r, Math.sin(w) * r, 0);
    }
    return g.mesh({ place: { size: 3, data: new Float32Array(out) } }, ['place']);
  };
  const tight = [ring(0.98, 1.5, 4, 12), ring(0.325, 1.025), ring(0, 0.352)];
  const loose = [ring(0.8, 1.6, 5, 40), ring(0.27, 1.25), ring(0, 0.46)];
  const everything = g.mesh({ place: { size: 3, data: new Float32Array([-1, -1, 9, 3, -1, 9, -1, 3, 9]) } }, ['place']);
  const sleeve = g.mesh({ place: { size: 3, data: new Float32Array(18 * 3) } }, ['place']);
  /** Around the arm: narrow along the tube, wider at the pivot. */
  const wrap = (n: ReturnType<typeof deckNeedle>, spare: number) => {
    const [x, y] = [-Math.cos(n.turn), -Math.sin(n.turn)], out: number[] = [];
    const at = [[-0.05, 0.05], [1.07, 0.05], [1.08, 0.12], [1.43, 0.12]].map(([a, w]) => [a - (a < 0 ? spare : 0), w + spare]);
    for (let k = 1; k < 4; k++) for (const [e, q] of [[k - 1, -1], [k, -1], [k, 1], [k - 1, -1], [k, 1], [k - 1, 1]]) {
      const [a, w] = at[e];
      out.push(n.x + x * a - y * w * q, n.y + y * a + x * w * q, 0.05);
    }
    sleeve.update('place', new Float32Array(out));
    return sleeve;
  };
  const canvas = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const labelArt = canvas(768, 768);
  let timeArt = canvas(512, 256);
  const make = (repeat: boolean): Tex => {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { tex, width: 1, height: 1 };
  };
  const [groove, label, time] = [make(true), make(false), make(false)];
  const upload = (t: Tex, src: HTMLCanvasElement | Uint8Array) => {
    gl.bindTexture(gl.TEXTURE_2D, t.tex);
    if (src instanceof Uint8Array) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, deckCols, deckRows, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.generateMipmap(gl.TEXTURE_2D);
  };

  let record: DeckRecord;
  let stage: DeckStage;
  let sim: Sim<DeckState>;
  let widest = '', whole = '', printed = '';
  let kicked = -9; // on the clock: when the clock was last asked to go on

  const speed = () => (host.opts.rpm * Math.PI * 2) / 60;
  const fine = () => host.opts.step < 1;
  const view = (t: number, needle: number) => (host.live ? deckCamera(stage, needle, 1, 0) : deckCamera(stage, needle, at(host.score, 'crane', t), at(host.score, 'drift', t)));

  const world = (start: () => DeckState, upright = 0) => {
    const o = host.opts, live = host.live;
    const low = record.radius(o.value);
    const when = (t: number) => (leaving ? t : Math.min(t, host.score.hold)); // a visitor's take stays in the pose
    return deckMotion({
      record, duration: o.duration, speed: speed(), weight: o.weight, gear: o.gear, live, start, upright,
      motor: live ? () => o.playing : (t) => at(host.score, 'motor', when(t)) > 0.5,
      raised: live ? () => !o.playing : (t) => at(host.score, 'arm', when(t)) > 0.5,
      pick: (x, y, t) => deckPick(view(when(t), low), x, y),
      thumb: 23 / stage.scale,
    });
  };
  let upright = 0;
  let leaving = true; // the exit plays, not a visitor's take

  /** The film is wound back from its pose: hand on the record, label upright, the time equal to `value`. */
  function opening(): DeckState {
    const { opts: o, score: s } = host;
    const rest = { ...deckRest(record, o.value, false, speed()), r: record.radius(o.value) };
    const test = new Sim<DeckState>({ ...world(() => ({ ...rest })), every: 600 }, new InputTrack(demo(o, s)));
    const pose = test.at(s.hold);
    const value = o.value - (pose.value - o.value) + 0.3; // in the middle of its second
    upright = -pose.turn;
    return { ...rest, value, r: record.radius(value), turn: upright, park: upright };
  }
  function build(changed: ReadonlySet<string>) {
    const o = host.opts;
    const live = host.live;
    let from: DeckState | null = null;
    if (live && !changed.has('*') && !changed.has('live') && !changed.has('size') && sim) from = carried;
    const start = live ? () => {
      if (!from) return deckRest(record, o.value, o.playing, speed());
      // The same record goes on turning: only what was changed changes.
      const s = { ...from, hand: 0 as const, down: false, owed: 0 };
      if (Math.floor(s.value / o.step + 1e-3) * o.step !== o.value) s.value = o.value;
      s.turn -= Math.PI * 2 * Math.round(s.turn / (Math.PI * 2));
      return { ...s, park: 0, counts: 0, flight: o.playing && Math.abs(record.radius(s.value) - s.r) > 0.004 };
    } : opening;
    const at0 = start(); // also finds out which angle the film rests at
    sim = new Sim<DeckState>({ ...world(() => ({ ...at0 }), live ? 0 : upright), every: 30 }, host.input);
    kicked = -9;
  }
  let carried: DeckState | null = null;

  /**
   * A live clock stops a moment after the last touch, but a record that plays goes on. The control behind the picture
   * is asked for the value it already has: that winds the clock up again, and the signal itself is taken off the record.
   */
  const wind = () => {
    const box = [...(host.root.parentElement?.children ?? [])].find((c) => c.querySelector('input[type=range]'));
    if (!box || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const last = () => host.input.signals[host.input.signals.length - 1], before = last();
    box.dispatchEvent(new Event('input'));
    if (last() !== before) host.input.signals.pop();
  };

  return {
    layout(changed) {
      const o = host.opts, any = (...keys: string[]) => changed.has('*') || keys.some((k) => changed.has(k));
      host.needFont(o.font, `${o.title}0123456789:`);
      host.needFont(o.font.replace(/^(?:(?:normal|bold|[1-9]\d\d)\s+)+/, '600 '), `${o.artist}0123456789:`);
      if (any('duration', 'chapters', 'peaks', 'seed')) {
        record = deckCut(o.duration, o.chapters, o.peaks, o.seed);
        upload(groove, record.groove());
      }
      if (any('font', 'title', 'artist', 'duration')) {
        deckLabel(labelArt, o, deckClock(o.duration, false, o.duration), '#000');
        upload(label, labelArt);
      }
      if (any('size', 'live', 'font', 'duration', 'step')) {
        stage = deckStage(host.width, host.height, host.live);
        whole = stage.wide ? deckClock(o.duration, false, o.duration) : '';
        widest = deckClock(o.duration, fine(), o.duration).replace(/\d/g, '0');
        const tall = deckFigures(o.font) * (whole ? 1.72 : 1);
        stage.box = deckBox(stage, deckWide(o.font, widest) / tall);
        const w = Math.round(Math.min(900, Math.max(200, stage.box.w * stage.scale * 2)));
        timeArt = canvas(w, Math.round((w * stage.box.h) / stage.box.w) + 4);
        printed = '';
      }
      if (any('value', 'size', 'live', 'playing', 'score', 'duration', 'chapters', 'peaks', 'rpm', 'weight', 'gear', 'seed')) build(changed);
      return 1;
    },
    onInput: (t) => sim?.forget(t),
    grab(x, y) {
      const c = view(host.live ? 0 : host.score.hold, record.radius(host.opts.value));
      const [px, py] = deckPick(c, x, y);
      return deckHit(px, py, host.live && carried ? carried.r : record.radius(host.opts.value), 23 / stage.scale) > 0;
    },
    value(t) {
      if (!sim || !host.live) return host.opts.value;
      const { step, duration } = host.opts, s = sim.at(t);
      return Number(clamp(Math.floor((s.value + s.owed) / step + 1e-3) * step, 0, duration).toFixed(3));
    },
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s, live } = host;
      if (!live && clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; build(new Set(['value'])); }
      const lead = clock - Math.floor(clock / DECK_DT + 1e-6) * DECK_DT;
      const now = { ...sim.at(clock) };
      if (live) {
        carried = now;
        const turning = o.playing || Math.abs(now.spin) > 0.05 || Math.abs(now.up - 1) > 0.05;
        if (turning && (kicked < -1 || (o.playing && !still && clock - kicked > 1))) { kicked = clock; setTimeout(wind); }
      }
      const open = 0.5 / 24, W = g.canvas.width, H = g.canvas.height;

      /* The time where the needle is; short ways are read off at once. */
      const off = record.time(now.r) - now.value, far = deckFar(o.duration);
      const read = now.hand === 2 ? now.value : now.value + (now.flight || live ? Math.sign(off) * Math.max(0, Math.abs(off) - far) : 0);
      const words = deckClock(live ? now.hand === 2 ? read : read + now.owed : read, fine(), o.duration);
      if (words !== printed) { printed = words; deckReadout(timeArt, o.font, words, whole, widest, stage.left); upload(time, timeArt); }

      const crane = live ? 1 : clamp(at(s, 'crane', t));
      /* Shutter. */
      const [ta, tb] = [t - open / 2, t + open / 2];
      const camA = view(Math.max(0, ta), record.radius(o.value)), camB = view(Math.min(tb, s.end), record.radius(o.value));
      const pace = Math.abs(Math.log(camA.ty / camB.ty)) + Math.hypot(...camA.eye.map((v, i) => v - camB.eye[i])) / Math.max(0.3, camA.focus);
      const armPace = (Math.abs(now.rv) + Math.abs(now.uv) * 0.02) * open * stage.scale;
      const rushing = pace > (still ? 0.004 : 0.02);
      const takes = rushing ? (still ? 24 : quality > 0.75 ? 5 : 4) : 1;
      const armTakes = rushing ? takes : armPace > 1.2 ? Math.round(clamp(armPace, 3, still ? 12 : 6)) : 1;
      const arm = (dt: number) => {
        const r = clamp(now.r + now.rv * dt, 0.2, 1.08), n = deckNeedle(r);
        return [n.x, n.y, n.turn + Math.PI, Math.max(0, now.up + now.uv * dt) * deckSize.lift];
      };
      const spinning = now.spin * open, edge = Math.abs(spinning) * deckSize.label * stage.scale * (W / host.width);
      const taps = rushing ? 1 : Math.round(clamp(edge * 0.8, 1, still ? 12 : 8));

      /* A speck on the groove: thrown up when the needle lands, down again, gone with the record. */
      const speck = (dt: number) => {
        const a = now.landed + dt;
        if (live || clock > s.hold || (now.landed > 3 && clock > 2)) return [0, 0, 0, 0];
        const n = deckNeedle(now.r), flying = now.landed < 3 ? Math.max(0, a) : 0;
        const x = n.x + 0.012 + 0.09 * flying, y = n.y - 0.012 - flying * 0.16;
        return [x, y, 0.0015 + Math.max(0, 0.36 * flying - 0.9 * flying * flying), 0.0006];
      };

      /* Out of service: the colour is gone and the lamp is down. */
      const dull = (css: string, to: number) => { const c = linear(css), m = c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1; return c.slice(0, 3).map((v) => (o.disabled ? mix(m, to, 0.72) : v)); };
      const ground = dull(o.ground, 0.32);
      const bright = o.disabled ? 0.32 : linear(o.ground).slice(0, 3).reduce((q, v, i) => q + v * [0.21, 0.72, 0.07][i], 0);
      const ink = bright > 0.13 ? [0.0035, 0.0035, 0.0035] : [0.9, 0.9, 0.88];
      const mark = bright < 0.3 ? [0.9, 0.9, 0.88] : [0.0035, 0.0035, 0.0035]; // the focus: white wherever white shows
      const band = Math.max(0.018, 3 / stage.scale), gapRing = Math.max(0.022, 4 / stage.scale);
      const { box } = stage;
      // A frame that is all movement needs no fine pixels.
      const rough = rushing && !still, to = rough ? small : null;
      const [w, h] = rough ? [Math.ceil(W * 0.6), Math.ceil(H * 0.6)] : [W, H];
      if (rough) g.resize(small, w, h);
      const shared: Record<string, Uniform> = {
        eyeA: camA.eye, eyeB: camB.eye, rightA: camA.r, rightB: camB.r, upA: camA.u, upB: camB.u, aimA: camA.f, aimB: camB.f,
        lens: [(camA.tx + camB.tx) / 2, (camA.ty + camB.ty) / 2, (camA.ty * 2) / h, (camA.blur + camB.blur) / 2],
        focus: [(camA.focus + camB.focus) / 2, crane],
        disc: [now.turn + now.spin * lead, spinning, taps, 0.024],
        armA: arm(-open / 2), armB: arm(open / 2), size: [w, h], sink: 0,
        ground, paper: dull(o.paper, 0.5), head: dull(o.head, 0.5), ink, mark,
        box: [box.x, box.y, box.w, box.h],
        cue: host.focused ? [1 + gapRing, 1 + gapRing + band, 0, 1] : [1e4, 1e4, live ? 0 : at(s, 'rake', t), 1 - 0.5 * 4 * crane * (1 - crane)],
        speckA: speck(-open / 2), speckB: speck(open / 2),
        zone: [deckSize.inner, deckSize.outer, deckSize.label, 0.045],
        takes, low: deckLow(record.radius(o.value)), groove, label, time,
      };
      const lay = (program: typeof tag, mesh: Mesh, own: Record<string, Uniform> = {}) => { program.use({ ...shared, ...own }); g.draw(rushing ? everything : mesh); };
      const close = crane < 0.999, hull = close ? loose : tight;
      /** Spare the layers with little in the picture everything outside a box around their corners. */
      const within = (corners: number[][], spare: number, paint: () => void) => {
        let [x0, y0, x1, y1] = [1, 1, -1, -1];
        for (const c of [camA, camB]) for (const p of corners) {
          const d = p.map((v, k) => v - c.eye[k]), dot3 = (a: number[]) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2];
          const z = dot3(c.f);
          if (z < 0.02) { [x0, y0, x1, y1] = [-1, -1, 1, 1]; break; }
          const x = dot3(c.r) / z / c.tx, y = dot3(c.u) / z / c.ty;
          [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
        }
        const [a, b, e, f] = [(clamp(x0 - spare, -1, 1) + 1) / 2 * w, (clamp(y0 - spare, -1, 1) + 1) / 2 * h, (clamp(x1 + spare, -1, 1) + 1) / 2 * w, (clamp(y1 + spare, -1, 1) + 1) / 2 * h];
        if (e <= a || f <= b) return;
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(Math.floor(a), Math.floor(b), Math.ceil(e - a) + 1, Math.ceil(f - b) + 1);
        paint();
        gl.disable(gl.SCISSOR_TEST);
      };
      g.begin(to, [0, 0, 0, 1]);
      g.blend('off');
      lay(plinth, hull[0], { sink: 0.045 });
      g.blend('over');
      lay(close ? grooves : plain, hull[1]);
      const L = deckSize.label * 1.42;
      within([[-L, -L, 0], [L, -L, 0], [L, L, 0], [-L, L, 0]], 0.06, () => lay(tag, hull[2]));
      const mote = speck(0);
      if (mote[3]) lay(dust, everything);
      const at0 = deckNeedle(clamp(now.r, 0.2, 1.08)), [ax, ay] = [-Math.cos(at0.turn), -Math.sin(at0.turn)];
      const corners = [[-0.04, 0.05], [0.16, 0.05], [1.05, 0.1], [1.45, 0.1]].flatMap(([a, q]) => [-q, q].flatMap((c) => [-0.05, 0.19].map((z) => [at0.x + ax * a - ay * c, at0.y + ay * a + ax * c, z])));
      within(corners, 0.05 + Math.abs(now.rv) * open, () => lay(metal, close ? everything : wrap(at0, 0.015 + (Math.abs(now.rv) * open) / 2), { takes: armTakes }));
      g.blend('off');
      if (rough) { g.begin(null, null); copy.use({ src: small }); g.draw(); }
    },
    dispose() {
      for (const t of [groove, label, time]) gl.deleteTexture(t.tex);
      g.dispose();
    },
  };
}

const deckSpoken = (v: number) => { const h = Math.floor(v / 3600), m = Math.floor(v / 60) % 60, s = Math.floor(v % 60); return `${h ? `${h} 小時 ` : ''}${m} 分 ${s} 秒`; };

const deck = define({
  id: 'deck',
  params,
  score,
  mount,
  demo,
  poster: 0.92,
  ratio: 0.82,
  interactive: 'press',
  touch: 'none',
  settle: 2.4,
  control: control<DeckOptions>({
    kind: 'range',
    label: (o) => `播放位置：${[o.title, o.artist].filter(Boolean).join('，')}`,
    range: (o) => ({ min: 0, max: o.duration, step: o.step }),
    spoken: (v, o) => `${deckSpoken(Number(v))}，共 ${deckSpoken(o.duration)}`,
  }),
  say: (o) => `${[o.title, o.artist].filter(Boolean).join('，')}：${deckSpoken(o.value)}，共 ${deckSpoken(o.duration)}`,
});

export type { Piece, ScoreEdit, Key, Ease };
export { deck };
