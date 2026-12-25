/**
 * 碎紙  Shred
 * 按住，紙被切成條；中途放手，紙條全部退回去變成原來那張；按到底才算數。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { shred } from './shred';
 *   const piece = shred('#stage', { name: '' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 shred.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={shred} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 2:1。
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
 * 軌道　hand 按住、next 換新紙、crane 鏡頭下移、push 推近
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 用在刪除、退出、付款這類做了就回不來的事。看得到切到哪裡，也看得到放手還來得及。
 * · 放進產品時打開「操作模式」，寬 300 到 420 px、高 84 px 以上。紙下面那一段是留給紙條的，不要裁掉。
 * · 值是「切完了沒」：按著不算，最後一刀才變成 true。設回 false，會落下一張新的紙；設成 true，它自己切完。
 * · 空白鍵和 Enter 要一直按著，跟手指一樣；手指移到外面放開也算放手。
 *
 * 選項
 *   live         false                 true | false              操作模式：關掉示範，靜止等人操作；放進產品時打開
 *   disabled     false                 true | false              停用：顯示目前的值，但不能操作
 *   name         ''                    文字                      表單名稱：填了之後，外層 <form> 送出時會帶上目前的值
 *   value        false                 true | false              已確認：整張紙切完才會變成是；設回否，會落下一張新的紙
 *   text         'DELETE'              文字，最多 40 字          紙上的字
 *   done         'GONE'                文字，最多 40 字          切完後的字：印在紙後面，紙往下走就露出來
 *   font         字重與字體名稱                                  字體
 *                '900 Impact, "Arial Narrow", "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   hold         1.8                   0.6–3 秒                  要按多久：從按下到最後一刀
 *   wait         0                     0–1.5 秒                  放手後停多久：這段時間內再按會接著切；之後紙條退回去
 *   strips       40                    8–72 條                   紙條數
 *   curl         0.6                   0–1                       捲曲：低：直直垂下；高：往外捲、互相翻轉
 *   shake        0.5                   0–1                       馬達震動
 *   paper        '#f0240a'             顏色                      紙的顏色
 *   ink          '#f4f4f2'             顏色                      印字顏色
 *   mark         '#0a0a0a'             顏色                      切刀與完成字的顏色
 *   ground       '#f4f4f2'             顏色或 'transparent'      底色：設成透明時影子會留著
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

/* ======================================================================== pieces/shred/shaders */

/** Where a point of the scene lands on the stage. Lengths are sheet heights, the lens sits in front of the middle of the stage. */
const lens = `
uniform vec2 stage;   // px
uniform vec3 eye;     // px across, px down, px per sheet height: where the middle of the slit is
uniform vec2 nudge;   // px, for smooth edges
uniform float shade;  // 1.0 = the shadow on the wall instead of the thing itself
const float FAR = 4.2;
const float WALL = -0.055;
vec4 place(vec3 p) {
  float near = FAR / (FAR - min(p.z, 3.0));
  if (shade > 0.5) { p.xy += (p.z - WALL) * vec2(0.55, -0.62); near = FAR / (FAR - WALL); }
  vec2 mid = vec2(stage.x * 0.5 - eye.x, eye.y - stage.y * 0.5) / eye.z;
  vec2 q = mid + (p.xy - mid) * near;
  vec2 px = eye.xy + vec2(q.x, -q.y) * eye.z + nudge;
  return vec4(px.x / stage.x * 2.0 - 1.0, 1.0 - px.y / stage.y * 2.0, -p.z * 0.2, 1.0);
}
`;

/**
 * Heavy paper under one large soft light from the upper left and a harder one from the right, worked out per corner:
 * the paper bends slowly enough. Gives a factor and a sheen. A sheet that faces us straight has its own colour, exactly.
 */
const light = `
const vec3 HALF = vec3(-0.2504, 0.3179, 0.9145);
vec2 lit(vec3 n, float back) {
  float soft = 0.30 + max(dot(n, vec3(-0.44, 0.56, 0.70)), 0.0);
  float side = max(dot(n, vec3(0.93, 0.05, 0.36)), 0.0);
  float sheen = pow(max(dot(n, HALF), 0.0), 26.0) - pow(HALF.z, 26.0);
  return vec2(mix(soft, 0.86, back * 0.25) + pow(side, 5.0) * 0.45, sheen * 0.030);
}
`;
const print = `
uniform sampler2D print;
uniform vec3 stock;
uniform float weight;
uniform float shade;
uniform float smear;   // sheet heights the print runs past during one sample
/* The print comes as the canvas has it: gamma-encoded. */
vec4 inked(vec2 at) {
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  vec4 c = texture(print, vec2(at.x, 1.0 - at.y + noise * smear));
  c.rgb = max(c.rgb * (c.rgb * (c.rgb * 0.305306011 + 0.682171111) + 0.012522878), c.rgb / 12.92);
  return c;
}
`;

const shredSheetVert = `#version 300 es
layout(location = 0) in vec2 corner;
uniform float wide;
uniform vec3 pose;   // fed through, height above the slit, sideways
uniform vec3 bends;  // top over, twist, bow
uniform float rest;  // the slight belly every sheet has
uniform float flatness;
out vec2 at; out vec2 glow;
${lens}${light}
void main() {
  float m = mix(max(pose.x, 0.0), 1.0, corner.y);
  float h = m - pose.x;
  float top = max(1.0 - pose.x, 0.02);
  float s = corner.x * 2.0 - 1.0;
  float a = 3.14159265 * h / top;
  float e = bends.z * top;
  float z = bends.x * h * h + bends.y * h * h * s + e * sin(a) + rest * h * h * (1.0 - s * s * 0.6);
  float zy = 2.0 * h * (bends.x + bends.y * s) + e * cos(a) * 3.14159265 / top + rest * 2.0 * h * (1.0 - s * s * 0.6);
  float zx = (bends.y * h * h - rest * h * h * s * 1.2) * 2.0 / wide;
  glow = lit(normalize(vec3(-zx, -zy, 1.0)), 0.0);
  // One light, not very far away: it falls off across the sheet, and the bar keeps some of it from the foot.
  glow.x *= 1.0 + flatness * (0.05 * (0.5 - corner.x) + 0.05 * (m - 0.55) - 0.10 * exp(-max(h + pose.y, 0.0) * 26.0));
  at = vec2(corner.x, m);
  gl_Position = place(vec3((corner.x - 0.5) * wide + pose.z, h + pose.y - 0.4 * zy * zy * h, z));
}`;

const shredSheetFrag = `#version 300 es
precision highp float;
in vec2 at; in vec2 glow;
out vec4 o;
${print}
void main() {
  vec4 ink = inked(at);
  vec3 c = (stock * (1.0 - ink.a) + ink.rgb) * glow.x + glow.y;
  o = shade > 0.5 ? vec4(1.0) : vec4(max(c, vec3(0.0)), 1.0) * weight;
}`;

const shredStripSlots = ['pos', 'vel', 'along', 'mat', 'way'] as const;
const shredStripVert = `#version 300 es
layout(location = 0) in vec3 pos;
layout(location = 1) in vec3 vel;
layout(location = 2) in vec3 along;
layout(location = 3) in vec4 mat;  // place on the sheet across, and along; its speed along; how far from the middle of the strip (half widths)
layout(location = 4) in vec3 way;  // twist, its speed, half the width
uniform float dt;
uniform float free;
out vec2 at; out vec2 glow; out float edge; out float face;
${lens}${light}
void main() {
  float a = way.x + way.y * dt;
  vec3 w = vec3(cos(a), 0.0, sin(a));
  vec3 t = normalize(along);
  w = normalize(w - t * dot(w, t));
  vec3 n = cross(w, t);
  float back = step(n.z, 0.0);
  face = n.z;
  glow = lit(n * (1.0 - 2.0 * back), back);
  vec3 p = pos + vel * dt + w * way.z * mat.w;
  at = vec2(mat.x, mat.y + mat.z * dt);
  edge = mat.w;
  // What hangs behind stands in the shade of the rest; the top is under the blades.
  glow *= (1.0 + clamp(p.z * 1.1, -0.34, 0.12)) * mix(0.42 + 0.58 * smoothstep(-0.01, 0.13, -p.y), 1.0, free);
  gl_Position = place(p);
}`;

const shredStripFrag = `#version 300 es
precision highp float;
in vec2 at; in vec2 glow; in float edge; in float face;
out vec4 o;
${print}
void main() {
  vec4 ink = inked(at);
  vec3 c = mix(stock * (1.0 - ink.a) + ink.rgb, stock * 0.80, step(face, 0.0)) * glow.x + glow.y;
  // One cut edge catches the light, the other loses it.
  float lip = smoothstep(0.72, 1.0, abs(edge));
  c = edge < 0.0 ? c * (1.0 + 0.12 * lip) + 0.02 * lip : c * (1.0 - 0.48 * lip);
  o = shade > 0.5 ? vec4(1.0) : vec4(max(c, vec3(0.0)), 1.0) * weight;
}`;

const shredBlurFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src; uniform vec2 hop;
void main() {
  float s = texture(src, uv).r * 0.1964;
  s += (texture(src, uv + hop * 1.41).r + texture(src, uv - hop * 1.41).r) * 0.2969;
  s += (texture(src, uv + hop * 3.29).r + texture(src, uv - hop * 3.29).r) * 0.0945;
  s += (texture(src, uv + hop * 5.18).r + texture(src, uv - hop * 5.18).r) * 0.0104;
  o = vec4(s);
}`;

/** The wall with the word on it, the shadows, the paper, and the bar with the slit in front of everything. */
const shredWallFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D scene; uniform sampler2D dark; uniform sampler2D word;
uniform vec2 stage;    // everything here is in device pixels
uniform vec3 eye;
uniform vec4 ground;   // linear, premultiplied
uniform vec3 mark;
uniform float wide;
uniform vec2 bar;      // half its height; one CSS pixel
uniform float tray;    // height of the lower line
uniform vec4 ring;     // focus: left, top, width of the line, on
uniform float staged;  // 1.0 = light falls off across the wall
${glslKit}
float box(float d) { return clamp(d + 0.5, 0.0, 1.0); }
void main() {
  vec2 px = vec2(uv.x, 1.0 - uv.y) * stage;
  float unit = bar.y;
  // The word stands on the wall, a little behind the sheet.
  vec2 mid = stage * 0.5;
  vec2 w = mid + (px - mid) * (4.2 + 0.055) / 4.2;
  vec2 q = vec2((w.x - eye.x) / eye.z / wide + 0.5, 1.0 - (eye.y - w.y) / eye.z);
  vec4 ink = texture(word, clamp(q, 0.0, 1.0)) * step(abs(q.x - 0.5), 0.5) * step(abs(q.y - 0.5), 0.5);
  ink.rgb = max(ink.rgb * (ink.rgb * (ink.rgb * 0.305306011 + 0.682171111) + 0.012522878), ink.rgb / 12.92);
  float under = px.y - eye.y - bar.x;
  float shadow = texture(dark, uv).r * 0.52;
  float close = exp(-max(under, 0.0) / (eye.z * 0.05)) * step(0.0, under) * 0.34;
  shadow = 1.0 - (1.0 - shadow) * (1.0 - close);
  vec4 c = vec4(ink.rgb + ground.rgb * (1.0 - ink.a), ink.a + ground.a * (1.0 - ink.a));
  float fall = 1.0 - staged * 0.16 * smoothstep(0.25, 1.25, length((uv - vec2(0.22, 0.86)) * vec2(0.85, 0.8)));
  c.rgb *= (1.0 - shadow) * fall;
  c.a = 1.0 - (1.0 - c.a) * (1.0 - shadow);
  vec4 s = texture(scene, uv);
  s.rgb *= 1.0 + (fract(sin(dot(floor(gl_FragCoord.xy * 0.71), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.026 * (0.35 + 0.65 * staged); // tooth of the paper
  c = s + c * (1.0 - s.a);
  // The bar: black, with one edge that catches the light.
  float d = bar.x - abs(px.y - eye.y);
  float on = box(d);
  float up = clamp((px.y - eye.y + bar.x) / (2.0 * bar.x), 0.0, 1.0);
  float edge = box(unit * 0.9 - (px.y - eye.y + bar.x)) ;
  vec3 b = mark * (1.0 - 0.12 * up) + (vec3(0.012) * (1.0 - up) + edge * vec3(0.20) * (0.55 + 0.45 * smoothstep(1.0, 0.1, uv.x))) * (1.0 - mark);
  c = mix(c, vec4(b, 1.0), on);
  float low = box(px.y - (stage.y - tray)) * step(0.01, tray);
  c = mix(c, vec4(mark, 1.0), low);
  // Focus: the bar grows into a frame around the sheet.
  vec2 r = vec2(min(px.x - ring.x, stage.x - ring.x - px.x), px.y - ring.y);
  float inside = min(r.x, r.y);
  float line = box(inside) * (1.0 - box(inside - ring.z)) * step(px.y, eye.y) * ring.w;
  c = mix(c, vec4(mark, 1.0), line);
  vec3 out3 = c.a > 0.0 ? toSrgb(c.rgb / c.a) : vec3(0.0);
  o = vec4((out3 + dither(gl_FragCoord.xy) * staged) * c.a, c.a);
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

/* ======================================================================== pieces/shred/machine */

/**
 * The physics. Lengths are in sheet heights, the slit is y = 0, up is positive, z comes towards the eye.
 * Paper that has not reached the slit is one stiff sheet; what has passed it is a row of thin springs.
 */
const SHRED_DT = 1 / 240;
/** Links per strip. Link 0 is the end that came out first. */
const SHRED_LINKS = 20;
const N1 = SHRED_LINKS + 1;
const SEG = 1 / SHRED_LINKS;
/** How far the sheet gives under a finger, before the motor has it. */
const DIP = 0.014;
/** From here on the rollers have nothing left to hold, and the rest is snatched. */
const TAIL = 0.945;
/** Gravity, slower than life: the sheet should look large. */
const G = 13;
/** What bending eats of its own spring. */
const LOSS = 0.6;
/** The wall behind the strips. */
const BACK = -0.042;

interface ShredBuild {
  strips: number;
  /** Width of the sheet. */
  wide: number;
  /** Seconds from the press to the last cut. */
  hold: number;
  /** Seconds the sheet waits where it was let go. */
  wait: number;
  curl: number;
  shake: number;
  seed: number;
  /** How far below the slit nobody sees anything any more. */
  floor: number;
  /** How high above the slit a new sheet starts to fall. */
  roof: number;
  /** Start with the sheet gone. */
  done: boolean;
}

/** One row of strips. Arrays run strip by strip, link by link. */
interface ShredStrips {
  y: Float32Array; z: Float32Array; py: Float32Array; pz: Float32Array;
  /** Per strip: sideways lean and twist at the end of a full strip, and their speeds. */
  lean: Float32Array; leanV: Float32Array; turn: Float32Array; turnV: Float32Array;
  /** Loose strips only: sideways drift, and seconds until the end leaves the slit (then below zero). */
  x: Float32Array; pin: Float32Array;
}
interface ShredState {
  /** Fed through, 0..1, and its speed. */
  fed: number; speed: number;
  /** Motor, 0..1, and the give of the paper. */
  motor: number; dip: number; dipV: number;
  /** Height above the slit while a new sheet falls in. */
  high: number; highV: number;
  /** The sheet above the slit bends (top over), twists and buckles. */
  bend: number; bendV: number; warp: number; warpV: number; bow: number; bowV: number;
  sheet: boolean;
  done: boolean;
  key: boolean; auto: boolean; spent: boolean;
  /** Seconds left before the motor turns back. */
  rest: number;
  /** Seconds before the next sheet starts to fall, < 0 when none is coming. */
  next: number;
  hung: ShredStrips;
  loose: ShredStrips;
  /** Seconds since the last cut, < 0 when nothing is falling. */
  gone: number;
}

/** Many times faster than Math.hypot, and there is nothing here to overflow. */
const span = (a: number, b: number) => Math.sqrt(a * a + b * b);

const strips = (n: number): ShredStrips => ({
  y: new Float32Array(n * N1), z: new Float32Array(n * N1), py: new Float32Array(n * N1), pz: new Float32Array(n * N1),
  lean: new Float32Array(n), leanV: new Float32Array(n), turn: new Float32Array(n), turnV: new Float32Array(n), x: new Float32Array(n), pin: new Float32Array(n),
});
const copyStrips = (s: ShredStrips): ShredStrips => ({
  y: s.y.slice(), z: s.z.slice(), py: s.py.slice(), pz: s.pz.slice(), lean: s.lean.slice(), leanV: s.leanV.slice(),
  turn: s.turn.slice(), turnV: s.turnV.slice(), x: s.x.slice(), pin: s.pin.slice(),
});

function shredMachine(b: ShredBuild) {
  const n = b.strips;
  /** What the paper remembers: every strip its own curl, its own twist. */
  const curl = new Float32Array(n * N1), cosine = new Float32Array(n * N1), sine = new Float32Array(n * N1);
  /** Ten throws of the dice for every strip. */
  const dice = Array.from({ length: 10 }, (_, k) => Float32Array.from({ length: n }, (_, i) => hash(i, b.seed, k)));
  const turn0 = new Float32Array(n);
  const lean0 = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = dice[1][i], q = dice[2][i], s = dice[3][i];
    // The roll it was cut from bends all of them the same way; the blades add their own opinion.
    const all = b.curl * (1.1 + 5.2 * r * r) * (q < 0.2 ? -0.8 : 1);
    for (let k = 0; k < N1; k++) curl[i * N1 + k] = all * SEG * (0.25 + 2.6 * (1 - k * SEG) ** 2.2);
    for (let k = i * N1; k < (i + 1) * N1; k++) { cosine[k] = Math.cos(curl[k]); sine[k] = Math.sin(curl[k]); }
    turn0[i] = (s - 0.5) * (0.5 + 3.4 * b.curl);
    // Nobody holds the outer ones back.
    const out = ((i + 0.5) / n) * 2 - 1;
    lean0[i] = ((dice[4][i] - 0.5) * 0.11 + out ** 5 * 0.05) * (0.4 + b.curl);
  }
  const lag = Math.min(0.2, b.hold * 0.16);
  /** Constant speed that brings the last cut to exactly `hold` seconds after the press. */
  const pace = (TAIL - DIP) / (b.hold - lag - 0.05);

  const init = (): ShredState => ({
    fed: 0, speed: 0, motor: 0, dip: 0, dipV: 0, high: 0, highV: 0, bend: 0, bendV: 0, warp: 0, warpV: 0, bow: 0, bowV: 0,
    sheet: !b.done, done: b.done, key: false, auto: false, spent: b.done, rest: 0, next: -1, hung: strips(n), loose: strips(n), gone: -1,
  });
  const clone = (s: ShredState): ShredState => ({ ...s, hung: copyStrips(s.hung), loose: copyStrips(s.loose) });

  /** One step for a row of strips. `fed` is how much of them is out; `speed` how fast more comes. */
  function swing(s: ShredStrips, fed: number, speed: number, jolt: number, t: number, free: boolean) {
    const dt = SHRED_DT, { y, z, py, pz } = s;
    const hum = b.shake * 0.0035 * Math.min(1, Math.abs(speed) * b.hold);
    const stiff = free ? 0.026 : 0.072;
    for (let i = 0; i < n; i++) {
      const o = i * N1;
      const own = dice[5][i];
      const pinned = !free || s.pin[i] > 0;
      const stir = b.shake * Math.min(1, Math.abs(speed) * b.hold) * Math.sin(t * (13 + own * 16) + own * 90) * 9 * dt * dt;
      const az = pinned ? hum * Math.sin(t * (150 + own * 40) + own * 40) : 0;
      let top = -1; // the highest link that is out
      let wasY = 0, wasZ = 0;
      for (let k = N1 - 1; k >= 0; k--) {
        const j = o + k, d = fed - k * SEG;
        if (pinned && d <= 1e-6) { y[j] = -d; py[j] = -d + speed * dt; z[j] = pz[j] = 0; wasY = -speed * dt; wasZ = 0; continue; }
        if (top < 0) { top = k; if (!pinned) { wasY = y[j] - py[j]; wasZ = z[j] - pz[j]; } }
        let vy = y[j] - py[j], vz = z[j] - pz[j];
        // Friction inside the paper: a link gives way to the ones beside it, so a strip swings but never rattles.
        if (k) { const d1 = j - 1; vy += (y[d1] - py[d1] - vy) * 0.3; vz += (z[d1] - pz[d1] - vz) * 0.3; }
        if (k < SHRED_LINKS) { vy += (wasY - vy) * 0.3; vz += (wasZ - vz) * 0.3; }
        // Air: a ribbon this light stops almost as soon as nothing pushes it.
        if (pinned) { vy += (-speed * dt - vy) * 0.03; vz *= 0.965; } else { vy *= 0.9985; vz *= 0.98; }
        wasY = vy; wasZ = vz;
        py[j] = y[j]; pz[j] = z[j];
        y[j] += vy - (pinned ? G : G * 0.72) * dt * dt;
        z[j] += vz + stir * (fed - k * SEG);
        if (!pinned && y[j] > -0.012) y[j] = -0.012; // nothing comes back through the slit
      }
      if (top < 0) { s.lean[i] = s.leanV[i] = s.turn[i] = s.turnV[i] = 0; continue; }
      for (let it = 0; it < 3; it++) {
        // From the slit down: every link hangs from the one above it and wants its own small angle to it.
        let ay = pinned ? 0 : y[o + top], aZ = pinned ? az : z[o + top];
        let dy = -1, dz = 0;
        if (!pinned) { const u = o + top; const l = span(y[u] - y[u - 1], z[u] - z[u - 1]) || 1; dy = (y[u - 1] - y[u]) / l; dz = (z[u - 1] - z[u]) / l; }
        for (let k = pinned ? top : top - 1; k >= 0; k--) {
          const j = o + k, up = j + 1;
          const long = pinned && k === top ? Math.max(1e-4, fed - k * SEG) : SEG;
          const held = pinned && k === top;
          let ex = y[j] - ay, ez = z[j] - aZ;
          const l = span(ex, ez) || 1e-6;
          // length
          const f = (l - long) / l;
          if (held) { y[j] -= ex * f; z[j] -= ez * f; }
          else { y[j] -= ex * f * 0.62; z[j] -= ez * f * 0.62; y[up] += ex * f * 0.38; z[up] += ez * f * 0.38; }
          // bending
          const a = curl[j] * (long / SEG), ca = held ? Math.cos(a) : cosine[j], sa = held ? Math.sin(a) : sine[j];
          const wy = dy * ca + dz * sa, wz = dz * ca - dy * sa; // towards the eye for a > 0
          const by = held ? 0 : y[up], bz = held ? az : z[up];
          
          const cy = (by + wy * long - y[j]) * stiff, cz = (bz + wz * long - z[j]) * stiff;
          // Paper loses most of what it springs back with: only a part of the correction becomes speed.
          y[j] += cy; z[j] += cz; py[j] += cy * LOSS; pz[j] += cz * LOSS;
          if (!held) { y[up] -= cy * 0.5; z[up] -= cz * 0.5; py[up] -= cy * 0.5 * LOSS; pz[up] -= cz * 0.5 * LOSS; }
          ex = y[j] - by; ez = z[j] - bz;
          if (z[j] < BACK) { z[j] = BACK; pz[j] = BACK + (pz[j] - BACK) * 0.5; }
          const m = span(ex, ez) || 1e-6;
          dy = ex / m; dz = ez / m;
          if (held) { // a link that is only just out has no direction of its own yet
            const p = long / SEG;
            dy = -1 + (dy + 1) * p; dz *= p;
            const u = span(dy, dz) || 1;
            dy /= u; dz /= u;
          }
          ay = y[j]; aZ = z[j];
        }
      }
      const out = clamp(fed);
      const left = i ? s.lean[i - 1] : s.lean[i], right = i < n - 1 ? s.lean[i + 1] : s.lean[i];
      const noise = Math.sin(t * (23 + own * 17) + own * 50) * b.shake * Math.min(1, Math.abs(speed) * 1.4);
      const w = 7.5;
      s.leanV[i] += (w * w * (lean0[i] * out - s.lean[i]) - 3.2 * s.leanV[i] + 22 * ((left + right) / 2 - s.lean[i]) + jolt * (own - 0.5) * 0.5 + noise * 1.1) * dt;
      s.lean[i] += s.leanV[i] * dt;
      const loose = free && !pinned;
      const q = loose ? 0 : 11;
      s.turnV[i] += (q * q * (turn0[i] * out - s.turn[i]) - (loose ? 0.6 : 3.4) * s.turnV[i] + jolt * (own - 0.5) * 9 + noise * 26) * dt;
      s.turn[i] += s.turnV[i] * dt;
      if (free) {
        s.x[i] += (loose ? (dice[6][i] - 0.5) * 0.35 : 0) * dt;
        if (s.pin[i] > 0 && s.pin[i] - dt <= 0) {
          // The last fibre lets go: the end whips.
          const j = o + SHRED_LINKS;
          pz[j] += (dice[7][i] - 0.35) * 0.02;
          s.turnV[i] += (dice[8][i] - 0.5) * 16;
        }
        s.pin[i] -= dt;
      }
    }
  }

  /** The sheet that stands above the slit answers a knock. */
  const knock = (s: ShredState, v: number) => {
    s.bendV += v * 0.62;
    s.warpV += v * 0.2;
    s.bowV += v * 0.3;
  };

  function advance(s: ShredState, t: number, input: InputTrack) {
    const dt = SHRED_DT;
    for (const q of input.sent(t - dt, t)) {
      if (q.value === 'press') s.key = true;
      else if (q.value === 'release') s.key = false; // or the focus went elsewhere
      else if (q.value) { if (!s.done) s.auto = true; }
      else if (s.done || s.auto) {
        if (s.done) { s.next = s.gone < 0 ? 0 : Math.max(0, 0.16 - s.gone); s.done = false; }
        s.auto = false;
      }
    }
    const hand = input.at(t).down || s.key;
    if (!hand) s.spent = false; // one press, one sheet
    if (s.next >= 0) {
      s.next -= dt;
      if (s.next < 0) {
        Object.assign(s, { sheet: true, fed: 0, speed: 0, motor: 0, dip: 0, dipV: 0, high: b.roof, highV: -1.2, bend: 0.03, bendV: 0, warp: 0.05, warpV: 0, bow: 0, bowV: 0 });
      }
    }

    const was = s.speed;
    let jolt = 0;
    if (s.sheet) {
      const falls = s.high > 0 || s.highV !== 0;
      if (falls) {
        s.highV -= G * dt;
        s.high += s.highV * dt;
        if (s.high <= 0) {
          const hit = -s.highV;
          s.high = 0;
          s.highV = hit > 0.7 ? hit * 0.17 : 0;
          s.bowV += hit * 0.26;
          s.bendV += hit * 0.16;
        }
      }
      const run = (s.auto || (hand && !s.spent)) && s.high < 0.02;
      // The finger's own push, felt at once.
      s.dipV += (5200 * ((run ? DIP : 0) - s.dip) - (run ? 130 : 34) * s.dipV) * dt;
      s.dip += s.dipV * dt;
      if (run) {
        s.motor += (1 - s.motor) * (1 - Math.exp(-dt / lag));
        s.rest = b.wait;
        const load = 1 + 0.05 * Math.sin(t * 19) + 0.03 * Math.sin(t * 47);
        const tail = smooth(TAIL - 0.02, 1, s.fed + s.dip);
        s.speed = pace * s.motor * load * (1 + 5 * tail);
      } else if (s.rest > 0 && s.fed > 0) {
        s.rest -= dt;
        s.motor *= Math.exp(-dt / 0.03);
        s.speed = pace * s.motor;
      } else if (s.fed > 0) {
        s.motor = 0;
        const back = -(1.0 + 2.9 * s.fed);
        s.speed += (back - s.speed) * (1 - Math.exp(-dt / 0.045));
      } else { s.speed = 0; s.motor = 0; }
      s.fed += s.speed * dt;
      if (s.fed <= 0 && s.speed < 0) {
        // Home: the sheet hops, and shivers from the foot up.
        const hit = -s.speed;
        s.fed = 0; s.speed = 0;
        s.dipV -= hit * 0.55;
        knock(s, hit);
      }
      jolt = (s.speed - was) / dt;
      s.bendV += clamp(jolt, -60, 60) * 0.006 * dt * 60;
      const up = Math.max(0.15, 1 - s.fed); // short paper is stiff paper
      const f = 26 / up;
      s.bendV += (-f * f * s.bend - 5.2 * s.bendV) * dt; s.bend += s.bendV * dt;
      s.warpV += (-f * f * 2.4 * s.warp - 5.8 * s.warpV) * dt; s.warp += s.warpV * dt;
      s.bowV += (-f * f * 5.2 * s.bow - 8 * s.bowV) * dt; s.bow += s.bowV * dt;
      if (s.speed === 0 && s.high === 0) {
        if (Math.abs(s.bend) + Math.abs(s.warp) + Math.abs(s.bow) < 2e-4 && Math.abs(s.bendV) + Math.abs(s.warpV) + Math.abs(s.bowV) < 4e-3) s.bend = s.bendV = s.warp = s.warpV = s.bow = s.bowV = 0;
        if (Math.abs(s.dip) < 1e-5 && Math.abs(s.dipV) < 1e-4) s.dip = s.dipV = 0;
      }
      if (s.fed + s.dip >= 1) {
        s.loose = s.hung;
        s.hung = strips(n);
        for (let i = 0; i < n; i++) { s.loose.x[i] = 0; s.loose.pin[i] = 0.02 + 0.13 * dice[9][i]; }
        Object.assign(s, { sheet: false, done: true, spent: true, auto: false, gone: 0, fed: 0, dip: 0, dipV: 0, speed: 0, motor: 0 });
      }
    }
    const out = s.fed + s.dip;
    if (s.sheet && out > 1e-4) swing(s.hung, out, s.speed + s.dipV, clamp(jolt, -40, 40), t, false);
    else for (const a of [s.hung.lean, s.hung.leanV, s.hung.turn, s.hung.turnV]) a.fill(0);
    if (s.gone >= 0) {
      swing(s.loose, 1, 0, 0, t, true);
      s.gone += dt;
      let high = -99;
      for (let i = 0; i < n; i++) high = Math.max(high, s.loose.y[i * N1 + SHRED_LINKS], s.loose.y[i * N1]);
      if (high < -b.floor - 0.1 || s.gone > 3) s.gone = -1;
    }
  }
  return { init, clone, advance };
}

/* =========================================================================== pieces/shred/plan */

/** Where things stand, in CSS pixels. */
interface ShredPlan {
  /** Sheet. */
  wide: number; high: number;
  /** Middle of the slit when nothing moves, and how far down it goes when the camera follows the strips. */
  x: number; slit: number; low: number;
  /** Half the height of the bar, and the height of the line along the bottom (in a product only). */
  bar: number; tray: number;
  /** The two words, set in the same corner of the sheet at sizes that look alike. */
  word: ShredWord; after: ShredWord;
}
interface ShredWord { block: TextBlock; x: number; y: number; size: number }

/** What the letters really cover, per block. */
function ink(block: TextBlock, face: string) {
  const pen = measurer(face, block.size);
  let left = Infinity, right = -Infinity, top = Infinity, foot = -Infinity;
  for (const g of block.glyphs) {
    const m = pen.measureText(g.ch);
    left = Math.min(left, g.x - m.actualBoundingBoxLeft);
    right = Math.max(right, g.x + m.actualBoundingBoxRight);
    top = Math.min(top, g.y - m.actualBoundingBoxAscent);
    foot = Math.max(foot, g.y + m.actualBoundingBoxDescent);
  }
  return block.glyphs.length ? { left, right, top, foot } : { left: 0, right: 0, top: 0, foot: 0 };
}

/** The largest setting that fits a box, wrapping where it helps. */
function set(words: string, face: string, w: number, h: number, wrap: boolean, most = Infinity) {
  let lo = 3, hi = Math.min(most, Math.max(w, h) * 1.6);
  const make = (size: number) => {
    const block = layoutText(words, { font: face, size, tracking: -0.005, leading: 0.98, width: wrap ? w * 1.02 : undefined });
    return { block, size, ink: ink(block, face) };
  };
  const fits = (m: ReturnType<typeof make>) => m.ink.right - m.ink.left <= w && m.ink.foot - m.ink.top <= h;
  if (hi > lo && fits(make(hi))) return make(hi);
  for (let i = 0; i < 13; i++) { const mid = (lo + hi) / 2; if (fits(make(mid))) lo = mid; else hi = mid; }
  return make(lo);
}

function shredPlan(width: number, height: number, live: boolean, o: { text: string; done: string; font: string }): ShredPlan {
  const text = o.text.trim(), done = o.done.trim();
  const tall = height > width * 1.15;
  let wide: number, high: number, slit: number, low: number, bar: number, side: number, foot: number;
  let tray = 0;
  if (live) {
    // The box is the sheet, the slit under it, and a strip of room for what comes out.
    const rim = Math.max(5, Math.min(8, height * 0.06));
    bar = clamp(height * 0.026, 1.75, 4);
    tray = Math.max(1.5, bar * 0.8);
    wide = width - rim * 2;
    slit = Math.round(height * 0.7);
    high = slit - rim;
    low = slit;
    side = high * 0.2;
    foot = high * 0.17;
  } else {
    wide = width * (tall ? 0.88 : 0.92);
    const one = set(text || 'I', o.font, wide * 0.93, height, false);
    const cap = one.ink.foot - one.ink.top;
    high = tall ? height * 0.54 : clamp(cap * 1.2, height * 0.42, height * 0.77);
    side = Math.min(wide * 0.035, high * 0.12);
    foot = side;
    slit = (height - high) * (tall ? 0.24 : 0.34) + high;
    low = Math.max(slit - high * 0.5, Math.min(slit, height * 0.4));
    bar = Math.max(2, high * 0.013);
  }
  const roomW = wide - side * 2, roomH = Math.max(6, high - foot * 2);
  const place = (m: ReturnType<typeof set>): ShredWord => ({
    block: m.block, size: m.size, x: side - m.ink.left,
    y: live ? (high - (m.ink.foot - m.ink.top)) / 2 - m.ink.top : high - foot - m.ink.foot,
  });
  const word = set(text, o.font, roomW, roomH, true);
  const after = set(done, o.font, roomW, roomH, true, text ? word.size : undefined);
  return { wide, high, x: width / 2, slit, low, bar, tray, word: place(word), after: place(after) };
}

/** Print a word on a clear canvas the size of the sheet. */
function shredPrint(c: HTMLCanvasElement, plan: ShredPlan, w: ShredWord, face: string, colour: string, scale: number) {
  c.width = Math.max(2, Math.round(plan.wide * scale));
  c.height = Math.max(2, Math.round(plan.high * scale));
  const pen = c.getContext('2d')!;
  pen.setTransform(c.width / plan.wide, 0, 0, c.height / plan.high, 0, 0);
  pen.font = fontAt(face, w.size);
  pen.fillStyle = colour;
  for (const g of w.block.glyphs) pen.fillText(g.ch, w.x + g.x, w.y + g.y);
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

/* ================================================================================ pieces/shred */

/**
 * Shred: a button for things that cannot be undone. Its label is printed on a sheet of heavy paper over a slit. Holding it
 * feeds the sheet through; letting go sends every strip back up, and the sheet is whole again. Hold to the end and it is gone.
 */
const shredParams = {
  ...controlParams,
  value: flag(false, '已確認', { hint: '整張紙切完才會變成是；設回否，會落下一張新的紙' }),
  text: text('DELETE', '紙上的字', { max: 40 }),
  done: text('GONE', '切完後的字', { max: 40, hint: '印在紙後面，紙往下走就露出來' }),
  font: font('900 Impact, "Arial Narrow", "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  hold: num(1.8, '要按多久', { min: 0.6, max: 3, step: 0.1, unit: '秒', hint: '從按下到最後一刀' }),
  wait: num(0, '放手後停多久', { min: 0, max: 1.5, step: 0.1, unit: '秒', hint: '這段時間內再按會接著切；之後紙條退回去' }),
  strips: num(40, '紙條數', { min: 8, max: 72, step: 1, unit: '條' }),
  curl: num(0.6, '捲曲', { min: 0, max: 1, hint: '低：直直垂下；高：往外捲、互相翻轉' }),
  shake: num(0.5, '馬達震動', { min: 0, max: 1 }),
  paper: color('#f0240a', '紙的顏色'),
  ink: color('#f4f4f2', '印字顏色'),
  mark: color('#0a0a0a', '切刀與完成字的顏色'),
  ground: color('#f4f4f2', '底色', { clear: true, hint: '設成透明時影子會留著' }),
};
type ShredOptions = Values<typeof shredParams>;

/** Seconds of open shutter. */
const SHUTTER = 0.5 / 24;
const ROWS = SHRED_LINKS + 2;

/** Low-discrepancy offsets inside a pixel, so that samples add up to smooth edges. */
const shredDrift = (i: number): [number, number] => [((i * 0.7548776662) % 1) - 0.5, ((i * 0.569840291 + 0.5) % 1) - 0.5];

function shredMount(host: Host<ShredOptions>): Renderer {
  const g = new GL(host.canvas(), { antialias: false });
  const { gl } = g;
  const sheet = g.program(shredSheetVert, shredSheetFrag);
  const strip = g.program(shredStripVert, shredStripFrag);
  const blur = g.program(quadVert, shredBlurFrag);
  const wall = g.program(quadVert, shredWallFrag);
  const scene = g.target(4, 4, { float: true, depth: true });
  const dark = g.target(4, 4), dark2 = g.target(4, 4);

  /* a fine grid: the sheet above the slit */
  const cols = 16, rows = 20, grid = new Float32Array((cols + 1) * (rows + 1) * 2), cells = new Uint16Array(cols * rows * 6);
  for (let j = 0, q = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { grid[q++] = i / cols; grid[q++] = j / rows; }
  for (let j = 0, q = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + cols + 1;
    cells.set([a, a + 1, b, b, a + 1, b + 1], q); q += 6;
  }
  const plate = g.mesh({ corner: { size: 2, data: grid } }, ['corner'], cells);

  let plan: ShredPlan | null = null;
  let sim: Sim<ShredState> | null = null;
  let print: Tex | null = null, after: Tex | null = null;
  let count = 0;
  let band: Mesh | null = null;
  let pos = new Float32Array(0), vel = pos, along = pos, mat = pos, way = pos;
  const sheetOf = document.createElement('canvas');

  /* What a key and a page say looks the same on the record. The browser knows which it was at the moment it arrives. */
  const outer = host.root.parentElement ?? host.root;
  let source = '';
  const hear = (e: Event) => { source = e.type; };
  const forget = () => { source = ''; };
  const quiet = (e: Event) => { if (host.live) e.preventDefault(); }; // a long press must not open a menu
  for (const type of ['keydown', 'keyup', 'blur']) { outer.addEventListener(type, hear, true); }
  for (const type of ['keydown', 'keyup', 'focusout']) outer.addEventListener(type, forget);
  outer.addEventListener('contextmenu', quiet);
  outer.style.setProperty('-webkit-user-select', 'none');
  outer.style.setProperty('user-select', 'none');
  outer.style.setProperty('-webkit-touch-callout', 'none');

  const strips = (n: number) => {
    if (n === count && band) return;
    count = n;
    band?.dispose();
    const verts = n * ROWS * 2;
    pos = new Float32Array(verts * 3); vel = new Float32Array(verts * 3); along = new Float32Array(verts * 3); mat = new Float32Array(verts * 4); way = new Float32Array(verts * 3);
    const index = new Uint16Array(n * (ROWS - 1) * 6);
    for (let i = 0, q = 0; i < n; i++) for (let k = 0; k < ROWS - 1; k++) {
      const a = (i * ROWS + k) * 2;
      index.set([a, a + 1, a + 2, a + 2, a + 1, a + 3], q); q += 6;
    }
    band = g.mesh({ pos: { size: 3, data: pos }, vel: { size: 3, data: vel }, along: { size: 3, data: along }, mat: { size: 4, data: mat }, way: { size: 3, data: way } }, shredStripSlots, index);
  };

  /** One strip on its way: place, speed, how far along the sheet and how fast, twist and its speed. */
  const spine = new Float32Array(ROWS * 10);
  /** Turn a row of strips into ribbons. `fed` of each is out, coming at `speed`. */
  function weave(s: ShredStrips, fed: number, speed: number, free: boolean) {
    const n = count, wide = plan!.wide / plan!.high, half = wide / n / 2, L = SHRED_LINKS + 1;
    let v = 0;
    for (let i = 0; i < n; i++) {
      const o = i * L, x0 = (i + 0.5) * half * 2 - wide / 2;
      const pinned = !free || s.pin[i] > 0;
      let top = SHRED_LINKS;
      if (pinned) while (top >= 0 && fed - top / SHRED_LINKS <= 1e-6) top--;
      // From the slit down to the end; links that are still inside collapse into the end.
      for (let r = 0; r < ROWS; r++) {
        const k = Math.max(0, r === 0 ? top : top + 1 - r);
        const root = r === 0 && pinned;
        const j = o + k, m = root ? Math.min(1, fed) : k / SHRED_LINKS, d = Math.max(0, fed - m);
        const e = d ** 1.25;
        const c = r * 10;
        spine[c] = x0 + s.lean[i] * e + s.x[i];
        spine[c + 1] = root ? 0 : s.y[j];
        spine[c + 2] = root ? 0 : s.z[j];
        spine[c + 3] = s.leanV[i] * e;
        spine[c + 4] = root ? 0 : (s.y[j] - s.py[j]) / SHRED_DT;
        spine[c + 5] = root ? 0 : (s.z[j] - s.pz[j]) / SHRED_DT;
        spine[c + 6] = m;
        spine[c + 7] = root ? speed : 0;
        spine[c + 8] = s.turn[i] * e;
        spine[c + 9] = s.turnV[i] * e;
      }
      for (let r = 0; r < ROWS; r++) {
        const a = Math.max(0, r - 1) * 10, b = Math.min(ROWS - 1, r + 1) * 10, c = r * 10;
        let tx = spine[a] - spine[b], ty = spine[a + 1] - spine[b + 1], tz = spine[a + 2] - spine[b + 2];
        const l = Math.hypot(tx, ty, tz);
        if (l < 1e-5) { tx = 0; ty = 1; tz = 0; if (r) { tx = along[(v - 1) * 3]; ty = along[(v - 1) * 3 + 1]; tz = along[(v - 1) * 3 + 2]; } } else { tx /= l; ty /= l; tz /= l; }
        for (let side = -1; side <= 1; side += 2) {
          for (let q = 0; q < 3; q++) { pos[v * 3 + q] = spine[c + q]; vel[v * 3 + q] = spine[c + 3 + q]; }
          along[v * 3] = tx; along[v * 3 + 1] = ty; along[v * 3 + 2] = tz;
          mat[v * 4] = (i + 0.5 + side * 0.5) / n; mat[v * 4 + 1] = spine[c + 6]; mat[v * 4 + 2] = spine[c + 7]; mat[v * 4 + 3] = side;
          way[v * 3] = spine[c + 8]; way[v * 3 + 1] = spine[c + 9]; way[v * 3 + 2] = half * 0.985;
          v++;
        }
      }
    }
    band!.update('pos', pos); band!.update('vel', vel); band!.update('along', along); band!.update('mat', mat); band!.update('way', way);
  }

  return {
    layout(changed) {
      const o = host.opts;
      const has = (...k: string[]) => changed.has('*') || k.some((x) => changed.has(x));
      if (o.text || o.done) host.needFont(o.font, o.text + o.done);
      if (has('size', 'font', 'text', 'done', 'live')) { plan = shredPlan(host.width, host.height, host.live, o); print = null; }
      if (!print || has('ink', 'mark', 'disabled')) {
        const p = plan!, scale = Math.min(3, 4096 / Math.max(p.wide, p.high), Math.max(1.5, Math.min(2, window.devicePixelRatio || 1) * 1.5));
        const [, ink, mark] = shredColours(o);
        for (const [w, c, first] of [[p.word, ink, true], [p.after, mark, false]] as const) {
          shredPrint(sheetOf, p, w, o.font, c, scale);
          const old = first ? print : after;
          if (old) gl.deleteTexture(old.tex);
          const made = g.texture(sheetOf, { mipmap: true });
          if (first) print = made; else after = made;
        }
      }
      const p = plan!;
      strips(Math.round(clamp(o.strips, 4, 120)));
      sim = new Sim<ShredState>({
        dt: SHRED_DT, every: 60,
        ...shredMachine({
          strips: count, wide: p.wide / p.high, hold: o.hold, wait: o.wait, curl: o.curl, shake: o.shake, seed: o.seed,
          floor: (host.height - Math.min(p.slit, p.low)) / p.high, roof: p.slit / p.high + 0.25, done: host.live && o.value,
        }),
      }, host.input);
      return count;
    },
    onInput(t) {
      const last = host.input.signals[host.input.signals.length - 1];
      if (last && source && typeof last.value === 'boolean') last.value = source === 'keydown' ? 'press' : 'release';
      sim?.forget(t);
    },
    value(t) {
      if (!sim) return host.opts.value;
      const s = sim.at(t);
      return s.done || s.auto;
    },
    grab(x, y) {
      if (!plan) return false;
      if (host.live) return true;
      const p = plan, px = x * host.width, py = y * host.height;
      return Math.abs(px - p.x) < p.wide / 2 + 10 && py > p.slit - p.high - 10 && py < p.slit + 30;
    },
    draw({ t, clock, still, quality }) {
      if (!plan || !sim || !print || !after || !band) return;
      const o = host.opts, p = plan, W = g.canvas.width, H = g.canvas.height, k = W / host.width, live = host.live;
      const s = sim.at(clock);
      const crane = live ? 0 : at(host.score, 'crane', t), push = live ? 1 : at(host.score, 'push', t);
      const slit = mix(p.slit, p.low, crane), mid = host.height / 2;
      const eye = [p.x * k, (mid + (slit - mid) * push) * k, p.high * push * k];
      const wide = p.wide / p.high;
      const [paper, , mark, ground] = shredColours(o);
      const stock = linear(paper).slice(0, 3), black = linear(mark).slice(0, 3);
      const fed = s.fed + s.dip, speed = s.speed + s.dipV;
      const hum = o.shake * 0.0022 * Math.min(1, Math.abs(s.speed) * o.hold) * Math.sin(clock * 171);
      const stage = [W, H];

      /* what hangs, what falls */
      const bundles: { s: ShredStrips; fed: number; speed: number; free: boolean }[] = [];
      if (s.sheet && fed > 1e-3) bundles.push({ s: s.hung, fed, speed, free: false });
      if (s.gone >= 0) bundles.push({ s: s.loose, fed: 1, speed: 0, free: true });

      /* one shadow on the wall, small and soft */
      const cut = clamp(70 / (p.high * k), 0.2, 0.5);
      const dw = Math.max(8, Math.round(W * cut)), dh = Math.max(8, Math.round(H * cut));
      for (const d of [dark, dark2]) g.resize(d, dw, dh);
      const drawSheet = (dt: number, nudge: number[], shade: number, weight: number, smear: number) => {
        sheet.use({
          stage, eye, nudge, shade, wide, stock, weight, smear, print: print!, flatness: live ? 0.35 : 1, rest: live ? 0.008 : 0.035,
          pose: [fed + speed * dt, s.high + s.highV * dt, hum], bends: [s.bend + s.bendV * dt, s.warp + s.warpV * dt, s.bow + s.bowV * dt],
        });
        g.draw(plate);
      };
      const drawStrips = (dt: number, nudge: number[], shade: number, weight: number, smear: number, free: boolean) => {
        strip.use({ stage, eye, nudge, shade, stock, weight, smear, print: print!, free: free ? 1 : 0, dt });
        g.draw(band!);
      };
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      g.blend('off');
      g.begin(dark);
      if (s.sheet) drawSheet(0, [0, 0], 1, 1, 0);
      for (const b of bundles) { weave(b.s, b.fed, b.speed, b.free); drawStrips(0, [0, 0], 1, 1, 0, b.free); }
      const soft = (p.high * k * cut * 0.030) / 2.2;
      for (let i = 0; i < (s.sheet || bundles.length ? 2 : 0); i++) {
        g.begin(dark2); blur.use({ src: dark, hop: [(soft * (1 + i)) / dw, 0] }); g.draw();
        g.begin(dark); blur.use({ src: dark2, hop: [0, (soft * (1 + i)) / dh] }); g.draw();
      }

      /* the paper, several times while the shutter is open */
      const rush = Math.max(Math.abs(speed), Math.abs(s.highV), s.gone >= 0 ? 3 : 0) * SHUTTER * p.high * push * k;
      const n = still ? 16 : Math.round(clamp(rush / 2.4, 4, s.gone >= 0 || fed > 0.1 ? 9 : 14) * (0.55 + 0.45 * quality));
      g.resize(scene, W, H);
      g.begin(scene);
      gl.enable(gl.DEPTH_TEST);
      const pass = (draw: () => void) => {
        // First who is in front, then their colour: every pixel is counted once per sample.
        gl.depthMask(true); gl.depthFunc(gl.LESS); gl.colorMask(false, false, false, false); g.blend('off');
        draw();
        gl.depthMask(false); gl.depthFunc(gl.EQUAL); gl.colorMask(true, true, true, true); g.blend('add');
        draw();
      };
      for (let i = 0; i < n; i++) {
        const dt = n > 1 ? ((i + 0.5) / n - 0.5) * SHUTTER : 0, nudge = shredDrift(i + 1);
        gl.depthMask(true);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        if (s.sheet) {
          gl.depthFunc(gl.LESS); g.blend('add'); // never in front of itself: once is enough
          drawSheet(dt, nudge, 0, 1 / n, Math.abs(speed - s.highV) * SHUTTER / n);
        }
        // A curl may rise higher than the slit it came from, but never comes back over the bar.
        if (bundles.length) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, W, Math.max(0, Math.round(H - eye[1]))); }
        for (const b of bundles) {
          if (bundles.length > 1) weave(b.s, b.fed, b.speed, b.free);
          pass(() => drawStrips(dt, nudge, 0, 1 / n, Math.abs(b.speed) * SHUTTER / n, b.free));
        }
        gl.disable(gl.SCISSOR_TEST);
      }
      gl.depthMask(true);
      gl.depthFunc(gl.LESS);
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');

      g.begin(null);
      const rim = (host.width - p.wide) / 2;
      wall.use({
        scene, dark, word: after, stage, eye, ground: linear(ground), mark: black, wide, bar: [p.bar * push * k, k], tray: p.tray * k,
        ring: [Math.max(0.5, rim - 4.5) * k, Math.max(0.5, p.slit - p.high - 4.5) * k, 2.5 * k, live && host.focused ? 1 : 0], staged: live ? 0 : 1,
      });
      g.draw();
    },
    dispose() {
      for (const type of ['keydown', 'keyup', 'blur']) outer.removeEventListener(type, hear, true);
      for (const type of ['keydown', 'keyup', 'focusout']) outer.removeEventListener(type, forget);
      outer.removeEventListener('contextmenu', quiet);
      g.dispose();
    },
  };
}

/** Paper, print, blade, ground. Out of service means: no colour, less contrast, same words. */
function shredColours(o: ShredOptions): [string, string, string, string] {
  if (!o.disabled) return [o.paper, o.ink, o.mark, o.ground];
  const base = o.ground === 'transparent' ? '#f4f4f2' : o.ground;
  const blend = (part: number) => {
    const [a, b] = [shredRgb(base), shredRgb(o.mark)];
    return `rgb(${a.map((v, i) => Math.round(mix(v, b[i], part))).join(',')})`;
  };
  return [blend(0.13), blend(0.58), blend(0.42), o.ground];
}
const shredRgb = (css: string) => {
  const f = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055) * 255;
  return linear(css).slice(0, 3).map(f);
};

function shredScore(o: ShredOptions): Score {
  const t1 = 0.75, t1b = t1 + 0.12 + o.hold * 0.42, t2 = t1b + o.wait + 1.05, cut = t2 + o.hold, hold = cut + 2.45;
  return {
    hold, end: hold + 1.15,
    tracks: {
      hand: { label: '按住', keys: [{ t: 0, v: 0, e: 'hold' }, { t: t1, v: 1, e: 'hold' }, { t: t1b, v: 0, e: 'hold' }, { t: t2, v: 1, e: 'hold' }, { t: cut + 0.2, v: 0, e: 'hold' }] },
      next: { label: '換新紙', keys: [{ t: 0, v: 0, e: 'hold' }, { t: hold, v: 1, e: 'hold' }] },
      crane: {
        label: '鏡頭下移',
        keys: [
          { t: t1 + 0.15, v: 0, e: [0.5, 0, 0.6, 1] }, { t: t1b + 0.06, v: 0.34, e: [0.3, 0, 0.2, 1] }, { t: t1b + o.wait + 0.9, v: 0.06, e: 'linear' },
          { t: t2 + 0.1, v: 0.06, e: [0.42, 0, 0.5, 1] }, { t: cut - 0.12, v: 1, e: 'linear' }, { t: cut + 0.12, v: 1, e: [0.6, 0, 0.15, 1] }, { t: cut + 1.0, v: 0 },
        ],
      },
      push: {
        label: '推近', unit: '×',
        keys: [{ t: 0, v: 1, e: [0.4, 0, 0.6, 1] }, { t: t1b, v: 0.97, e: [0.4, 0, 0.3, 1] }, { t: t2, v: 1.015, e: [0.42, 0, 0.5, 1] }, { t: cut, v: 0.86, e: [0.5, 0, 0.15, 1] }, { t: cut + 1.15, v: 1, e: [0.3, 0, 0.7, 1] }, { t: hold, v: 1.02, e: [0.4, 0, 0.3, 1] }, { t: hold + 1.1, v: 1 }],
      },
    },
    marks: [{ t: t1, label: '按下' }, { t: t1b, label: '放手' }, { t: t2, label: '再按' }, { t: cut, label: '最後一刀' }],
  };
}

function shredDemo(_: ShredOptions, score: Score): Touch[] {
  const out: Touch[] = [];
  let down = false;
  for (const key of score.tracks.hand.keys) {
    if (key.v > 0.5 === down) continue;
    down = !down;
    out.push({ t: key.t, x: 0.5, y: 0.5, down, over: down });
  }
  return out;
}
function shredScript(_: ShredOptions, score: Score): Signal[] {
  const key = score.tracks.next.keys.find((q) => q.v > 0.5);
  return key ? [{ t: key.t, value: false }] : [];
}

const shred = define({
  id: 'shred',
  params: shredParams,
  score: shredScore,
  mount: shredMount,
  demo: shredDemo,
  script: shredScript,
  control: control<ShredOptions>({
    kind: 'button',
    label: (o) => o.text || '確認',
    spoken: (v, o) => (v ? o.done || '完成' : `按住 ${o.hold} 秒`),
  }),
  poster: 0.62,
  ratio: 0.5,
  interactive: 'press',
  touch: 'none',
  settle: 5,
  say: (o) => `${o.text}：${o.value ? o.done || '完成' : `按住 ${o.hold} 秒`}`,
});

export type { Piece, ScoreEdit, Key, Ease };
export { shred };
