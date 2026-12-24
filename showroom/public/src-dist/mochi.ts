/**
 * 麻糬  Mochi
 * 每個字都是真的會壓扁、黏住、彈回來的麻糬，可以捏著拉長再丟出去。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Chiron+GoRound+TC:wght@900&display=swap">
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { mochi } from './mochi';
 *   const piece = mochi('#stage', { text: 'もちもち', font: '900 "Chiron GoRound TC", sans-serif' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 mochi.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={mochi} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.78:1。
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
 * 軌道　drop 放手、heavy 最重的字、guide 引導歸位、breath 呼吸、pull 手指拉扯、tilt 地板傾斜、camera 鏡頭距離、light 柔光箱移動
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 兩到六個字最好看；換行會一排疊在一排上面，下排先落地。
 * · 粗圓體最像麻糬，細字體會變成麵條，建議字重 700 以上。
 * · 抓、拉、丟都會錄進時間軸，可以倒帶重看；手機上先橫向起手再拉，直向滑動留給頁面捲動。
 * · 點字腳下的地板會震一下，站著的字會跟著跳；丟遠的字會自己跳回原位。
 *
 * 選項
 *   text         'もちもち'            文字，最多 32 字          文字：可換行；太長會自動分行疊起來
 *   font         字重與字體名稱                                  字體
 *                '900 "Yuanti TC", "Hiragino Maru Gothic ProN", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   palette      顏色陣列                                        麻糬顏色：依序分給每個字
 *                ['#ee6f3c', '#f9cf63', '#f4a3b4', '#fbf3e2', '#9dbb68']
 *   ground       '#9ccbe6'             顏色或 'transparent'      背景：選透明時只留字和影子
 *   size         1                     0.5–1.25 ×                大小
 *   inflate      1                     0.35–1.6                  蓬度：字鼓起來的厚度
 *   softness     0.5                   0–1                       柔軟：落地壓扁和拉長的程度
 *   bounce       0.5                   0–1                       彈性：低：悶，一下就停；高：晃比較久
 *   gravity      20                    6–40                      重力
 *   stickiness   0.5                   0–1                       黏性：黏住地板和旁邊的字，要用力才拔得開
 *   flour        0.6                   0–1                       手粉：字上、地上和落地揚起的粉
 *   sheen        0.6                   0–1.5                     光澤：柔光箱映在表面的亮度
 *   shadow       1                     0–1                       陰影
 *   shutter      180                   0–360 °                   快門角度：動態模糊的長度，0 = 關閉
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
type Param = NumParam | TextParam | ColorParam | ColorsParam | FlagParam | PickParam<any> | FontParam;
type Params = Record<string, Param>;
type Values<P extends Params> = { [K in keyof P]: P[K]['default'] };

type Extra = { hint?: string; hidden?: boolean };
type NumSpec = Extra & { min: number; max: number; step?: number; unit?: string };

const num = (value: number, label: string, s: NumSpec): NumParam => ({ kind: 'num', default: value, label, step: 0.01, ...s });
const text = (value: string, label: string, s: Extra & { max?: number; multiline?: boolean } = {}): TextParam => ({ kind: 'text', default: value, label, ...s });
const color = (value: string, label: string, s: Extra & { clear?: boolean } = {}): ColorParam => ({ kind: 'color', default: value, label, ...s });
const colors = (value: readonly string[], label: string, s: Extra = {}): ColorsParam => ({ kind: 'colors', default: value, label, ...s });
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

const nobody: Touch = { t: 0, x: 0.5, y: 0.5, down: false, over: false };

class InputTrack {
  touches: Touch[] = [];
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
  get last(): number {
    return this.touches.length ? this.touches[this.touches.length - 1].t : 0;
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
  /** Ask for a redraw while paused. */
  invalidate(): void;
}

interface Renderer {
  /** Size, options or fonts changed. Rebuild what depends on them; return the number of staggered units. */
  layout(changed: ReadonlySet<string>): number;
  draw(f: Frame): void;
  /** Is there something to grab at this point (fractions of the stage)? Without it the whole stage reacts. */
  grab?(x: number, y: number): boolean;
  /** Input changed from this moment on: forget whatever was simulated after it. */
  onInput?(t: number): void;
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
  /** What a screen reader hears. */
  say(o: Values<P> & CommonOptions): string;
}

type OptionsOf<P extends Params> = Partial<Values<P>> & Partial<CommonOptions> & { score?: ScoreEdit };
type PieceEvent = 'play' | 'pause' | 'end' | 'loop' | 'tick' | 'change' | 'take' | 'ready' | 'fail' | 'recover';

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
    let held = false; // paused or seeked on purpose: autoplay keeps its hands off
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
    const length = () => (score ? Math.max(opts.exit && !takeEnd ? score.end : score.hold, takeEnd) : 0);

    const host: Host<Values<P>> = {
      root: art,
      get opts() { return opts; },
      get score() { return score; },
      get width() { return width; },
      get height() { return height; },
      get dpr() { return baseDpr() * Math.max(0.42, Math.sqrt(quality())); },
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
      invalidate: () => wake(),
    };
    const fonts: Promise<unknown>[] = [];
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
      if (!takeEnd) input.touches = def.demo ? def.demo(opts, score) : [];
      voice.textContent = def.say(opts);
      emit('change');
    }
    /** An error out of a renderer: the card's fault is survived, anything else is a mistake that must be seen. */
    function stumble(err: unknown) {
      const said = String((err as Error)?.message ?? err);
      if (canvases.some((c) => backends.get(c)?.lost())) return lose();
      if (!/^shader/.test(said) || !onCard()) throw err;
      fail(said, 'compile', false);
    }
    function paint(t: number, must = false) {
      relayout(must || !!fixed);
      if (failed) {
        extra?.draw(opts, def.say(opts), width, height, baseDpr(), t, score.hold, score.end);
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
      try { renderer.draw({ t: opts.exit && !takeEnd ? t : Math.min(t, score.hold), clock: t, still, quality: asked }); }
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
        const end = length();
        if (time >= end) {
          time = end;
          if (opts.loop) {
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
      held = false;
      if (posing || (score && time >= length() - 1e-3)) { time = 0; resting = 0; }
      posing = false;
      playing = true;
      before = 0;
      if (visible) start(frame);
      emit('play');
    };
    const pause = () => {
      begun = held = true;
      if (!playing) return;
      playing = false;
      wake();
      emit('pause');
    };
    const seek = (t: number, at = false) => {
      begun = held = true;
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
    const dropTake = () => {
      takeEnd = 0;
      loaded = false;
      pending.add('take'); // brings the demo pass back
      renderer?.onInput?.(0);
      wake();
    };

    /* ---- gestures become recordings ---- */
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
        if (!at || !renderer || !opts.interactive) return;
        const first = !takeEnd;
        if (first) {
          // First contact: the demo pass is kept up to now, the visitor owns the rest.
          if (score) time = Math.min(time, score.hold);
          input.touches = input.touches.filter((q) => q.t < time);
        }
        loaded = false;
        resting = 0;
        posing = false;
        takeEnd = time + (def.settle ?? 2);
        if (first) emit('take');
        input.record({ t: time + 1e-4, ...at, down, over });
        renderer.onInput?.(time);
        if (!playing) { playing = true; before = 0; begun = true; held = false; emit('play'); }
        wake();
      };
      const press = (e: PointerEvent) => {
        maybe = null;
        finger = e.pointerId;
        fresh = takeEnd ? null : { playing, time };
        try { root.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ }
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
        record(e, false, e.pointerType === 'mouse');
      });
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
    const poster = () => (score ? score.hold : 0) * (def.poster ?? 1);
    const pose = () => { time = poster(); posing = true; wake(); };
    const wantStart = () => {
      if (begun || !visible || !roomy()) return;
      relayout();
      if (reduced.matches || opts.trigger !== 'visible') return pose();
      // Do not start on a fallback font: give web fonts a moment.
      begun = true;
      const go = () => { if (!dead && !playing && !held && opts.trigger === 'visible' && (posing || time === 0)) play(); };
      if (fonts.length) void within(patience, ...fonts).then(go);
      else go();
    };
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
      if (!begun && (opts.trigger !== 'visible' || reduced.matches)) { time = poster(); posing = true; }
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
        for (const [k, v] of Object.entries(tidy(rest))) {
          if (opts[k as keyof O] === v) continue;
          opts = { ...opts, [k]: v };
          if (clockOnly.has(k)) { emit('change'); continue; }
          pending.add(k);
        }
        if ('trigger' in next) wantStart();
        if (!pending.size) return;
        relayoutIfSized();
        pending.size || (dirty = true);
        time = Math.min(time, score ? length() : time);
        if (posing) time = poster();
        wake();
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
        renderer?.dispose?.();
        root.remove();
      },
    };
    return piece;
  };
  return Object.assign(create, { def });
}

/* ========================================================================== pieces/mochi/paint */

/** Most letters one mesh carries. */
const MOCHI_MAX = 32;

/* Shared by every pass that draws the dough: smooth skinning by position and deformation gradient. */
const skin = `
uniform highp sampler2D nodes;
uniform float lag, puff;
layout(location = 0) in vec4 rest;     // x, y, swell, body
layout(location = 1) in vec2 pixel;
layout(location = 2) in vec4 n0;
layout(location = 3) in vec4 n1;
layout(location = 4) in vec4 w0;
layout(location = 5) in vec4 w1;
layout(location = 6) in float side;
vec2 drift = vec2(0);      // speed of this vertex
vec4 cellAt(int i) { return texelFetch(nodes, ivec2(i & 511, i >> 9), 0); }
void bend(float n, float w, inout vec2 p, inout vec4 f) {
  if (w <= 0.0) return;
  int i = int(n) * 2;
  vec4 a = cellAt(i), b = cellAt(i + 1);
  p += w * (a.xy + a.zw * lag);
  drift += w * a.zw;
  f += w * b;
}
/* World position of this vertex; f = deformation gradient (row major), thick = how much it bulges. */
vec3 dough(out vec4 f, out float thick) {
  vec2 p = vec2(0); f = vec4(0);
  for (int k = 0; k < 4; k++) bend(n0[k], w0[k], p, f);
  for (int k = 0; k < 4; k++) bend(n1[k], w1[k], p, f);
  p += vec2(dot(f.xy, rest.xy), dot(f.zw, rest.xy));
  thick = pow(clamp(f.x * f.w - f.y * f.z, 0.3, 2.6), -0.7);
  return vec3(p, side * puff * thick * sqrt(rest.z));
}`;

/** Straight-on map of the letters: colour and height. Blurred, it answers "what is near this point?" */
const mochiFrontVert = `#version 300 es
precision highp float;${skin}
uniform vec4 frame;        // x0, y0, width, height
uniform vec3 tint[${MOCHI_MAX}];
out vec4 v;
void main() {
  vec4 f; float t;
  vec3 p = dough(f, t);
  v = vec4(tint[int(rest.w)], p.z);
  gl_Position = vec4((p.xy - frame.xy) / frame.zw * 2.0 - 1.0, 0.0, 1.0);
}`;
const mochiFrontFrag = `#version 300 es
precision highp float;
in vec4 v; out vec4 o;
void main() { o = vec4(v.rgb, 0.25 + v.a); }`;

/** The same view, but how fast everything moves. Blurred, it also covers the air a letter is about to pass through. */
const mochiDriftVert = `#version 300 es
precision highp float;${skin}
uniform vec4 frame;
out vec4 v;
void main() {
  vec4 f; float t;
  vec3 p = dough(f, t);
  v = vec4(drift, 0.0, 1.0);
  gl_Position = vec4((p.xy - frame.xy) / frame.zw * 2.0 - 1.0, 0.0, 1.0);
}`;
const mochiDriftFrag = `#version 300 es
precision highp float;
in vec4 v; out vec4 o;
void main() { o = v; }`;

const mochiBlurFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src;
uniform vec2 dir;
void main() {
  vec4 c = vec4(0); float s = 0.0;
  for (int i = -5; i <= 5; i++) { float x = float(i) / 2.4, w = exp(-0.5 * x * x); c += w * texture(src, uv + dir * float(i)); s += w; }
  o = c / s;
}`;

const mochiCopyFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src;
uniform float weight;
void main() { o = texture(src, uv) * weight; }`;

/** Motion blur while playing: one drawing, smeared along the speed found at each place. A paused frame gets the real thing. */
const mochiSmearFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src, drift;
uniform vec4 frame;
uniform vec3 eye0, camR, camU, camF, lens;
uniform float open, taps;
void main() {
  // Where this pixel meets the plane the letters stand in.
  vec2 q = (uv * 2.0 - 1.0) / lens.xy;
  vec3 ray = camF + camR * q.x + camU * q.y;
  float far = -eye0.z / ray.z;
  vec2 at = eye0.xy + ray.xy * far;
  vec4 d = texture(drift, (at - frame.xy) / frame.zw);
  vec2 go = d.a > 0.004 ? d.xy / d.a * open / far : vec2(0.0);
  go = 0.5 * lens.xy * vec2(dot(vec3(go, 0.0), camR), dot(vec3(go, 0.0), camU));
  if (dot(go, go) < 1e-6) { o = texture(src, uv); return; }
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  o = vec4(0.0);
  for (float i = 0.5; i < taps; i++) o += texture(src, uv + go * ((i + a * 0.7) / taps - 0.5));
  o /= taps;
}`;

/** The hand-made part, baked into a tile that repeats every two em: dents and tooth (xy), flour in patches (z), loose grains (w). */
const mochiNoiseFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n(vec2 p, float cells) {
  p *= cells;
  vec2 i = floor(p), f = fract(p), j = mod(i + 1.0, cells); i = mod(i, cells); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i + cells), h21(vec2(j.x, i.y) + cells), f.x), mix(h21(vec2(i.x, j.y) + cells), h21(j + cells), f.x), f.y);
}
/* One grain per cell, some missing. */
float grains(vec2 p, float cells, float some) {
  p *= cells;
  vec2 i = mod(floor(p), cells), f = fract(p) - 0.5;
  vec2 c = vec2(h21(i + 3.1), h21(i + 7.7)) - 0.5;
  float r = 0.10 + 0.22 * h21(i + 1.3);
  return step(h21(i + 9.2), some) * smoothstep(r, r * 0.3, length(f - c * 0.5));
}
void main() {
  vec2 e = vec2(0.01, 0.0), k = e * 0.2;
  vec2 dent = vec2(n(uv + e, 14.0), n(uv + e.yx, 14.0)) - n(uv, 14.0);
  vec2 tooth = vec2(n(uv + k, 240.0), n(uv + k.yx, 240.0)) - n(uv, 240.0);
  float patchy = smoothstep(0.40, 0.85, n(uv, 9.0) * 0.6 + n(uv, 23.0) * 0.4);
  float loose = grains(uv, 92.0, 0.12 + 0.5 * patchy) + 0.7 * grains(uv, 166.0, 0.14 + 0.6 * patchy);
  o = vec4(0.5 - dent * 0.84 + tooth * 0.12, patchy, clamp(loose * 0.6, 0.0, 1.0));
}`;

/* Everything that both the dough and the ground need to know about light. */
const light = `
uniform sampler2D near1, near2, near3, noise;
uniform vec4 frame;
uniform vec3 toLight, eye;
uniform vec3 ground;
uniform float shade, flour, span;
vec2 onMap(vec2 p) { return (p - frame.xy) / frame.zw; }
vec3 shoulder(vec3 c) { return mix(c, 0.78 + 0.22 * (1.0 - exp(-(c - 0.78) / 0.22)), step(0.78, c)); }
`;

const view = `
uniform vec3 eye0, camR, camU, camF;
uniform vec3 lens;         // focal / aspect, focal, -
vec4 project(vec3 p) {
  vec3 q = p - eye0;
  float w = dot(q, camF);
  return vec4(vec2(dot(q, camR) * lens.x, dot(q, camU) * lens.y), (w - 1.0) / 60.0 * 2.0 * w - w, w);
}`;

const mochiGroundFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
${light}
uniform vec3 camR, camU, camF, lens;
uniform float solid;
/* The letters stand in one plane, so the shadow at a point behind them is what the light crosses there: sharp near the foot, wide further back. */
float fallen(vec3 p) {
  float s = max(-p.z, 0.0) / toLight.z;
  vec2 at = p.xy + toLight.xy * s, m = onMap(at);
  float soft = 0.05 + 0.18 * s;
  float a = mix(texture(near1, m).a * 3.0, texture(near2, m).a * 2.9, smoothstep(0.05, 0.17, soft));
  a = mix(a, texture(near3, m).a * 2.7, smoothstep(0.17, 0.42, soft));
  return smoothstep(0.05, 1.0, a) * smoothstep(0.10, -0.04, p.z);
}
void main() {
  vec2 q = (uv * 2.0 - 1.0) / lens.xy;
  vec3 rd = normalize(camF + camR * q.x + camU * q.y);
  float t = rd.y < -0.001 ? -eye.y / rd.y : 1e3;
  t = min(t, 1e3);
  vec3 p = eye + rd * t;
  // The sweep: the floor curves up into the backdrop without a line.
  float back = smoothstep(0.34, 0.02, -rd.y);
  vec2 d = vec2(p.x, p.z * 1.3) / (span + 0.4);
  vec3 base = ground * (0.88 + 0.20 * exp(-dot(d, d) * 0.45));
  base = mix(base, mix(ground, vec3(1.0), 0.42), back * 0.85);
  float fall = 1.0;
  vec3 tone = vec3(1.0), glow = vec3(0.0);
  if (-p.z < 6.0) {
    float z = abs(p.z);
    // What stands close by takes light from the dome and gives some of its own colour back.
    vec4 a = texture(near1, onMap(vec2(p.x, 0.05))), b = texture(near2, onMap(vec2(p.x, 0.22)));
    float touch = smoothstep(0.02, 0.32, a.a) * exp(-z * z / 0.020);
    float stand = smoothstep(0.0, 0.42, b.a) * exp(-z / 0.42);
    float ao = (1.0 - 0.80 * touch * shade) * (1.0 - 0.5 * stand * shade);
    float key = 1.0 - fallen(p) * 0.92 * shade * smoothstep(6.0, 3.5, -p.z);
    vec3 dim = ground * vec3(0.44, 0.52, 0.68) * 0.9;
    tone = mix(dim + 0.05, vec3(1.0), key) * mix(ground * 0.55, vec3(1.0), ao);
    fall = key * ao;
    glow = b.rgb * exp(-z / 0.42) * 0.20 * ground;
    // A dusting of flour where the letters come down.
    float zone = exp(-z * z / 0.10) * smoothstep(span + 0.9, span - 0.4, abs(p.x)) * flour;
    if (zone > 0.004) {
      vec2 n = texture(noise, p.xz * vec2(0.46, 0.7) + 0.3).zw;
      base = mix(base, vec3(0.97), clamp((n.y * 1.1 + 0.30 * n.x) * zone * 0.8, 0.0, 0.85));
    }
  }
  if (solid > 0.5) o = vec4(shoulder(base * tone + glow), 1.0);
  else o = vec4(0.0, 0.0, 0.0, clamp((1.0 - fall) * 0.62, 0.0, 1.0));
}`;

const mochiVert = `#version 300 es
precision highp float;${skin}
${view}
uniform vec3 tint[${MOCHI_MAX}];
out vec3 at;
out vec2 tex;
out vec4 grad;
out float bulge;
out vec3 own;
out vec2 who;
void main() {
  vec4 f; float t;
  at = dough(f, t);
  // Inverse transpose of the deformation carries gradients from the rest shape to the present.
  float d = max(f.x * f.w - f.y * f.z, 0.15);
  grad = vec4(f.w, -f.z, -f.y, f.x) / d;
  bulge = t;
  tex = pixel;
  own = tint[int(rest.w)];
  who = vec2(rest.w, side);
  gl_Position = project(at);
}`;

const mochiFrag = `#version 300 es
precision highp float;
in vec3 at; in vec2 tex; in vec4 grad; in float bulge;
in vec3 own; in vec2 who;
out vec4 o;
${light}
uniform sampler2D tiles;
uniform vec2 tilesSize;
uniform float puff, sheen;
void main() {
  if (at.y < -0.012 && abs(at.x) < span + 1.5) discard;   // pressed into the floor
  vec4 q = texture(tiles, tex / tilesSize);
  float swell = max(q.x, 0.0);
  vec2 g = vec2(dot(grad.xy, q.yz), dot(grad.zw, q.yz));
  // height = puff * sqrt(swell): written this way the normal stays finite right up to the edge.
  vec3 n = normalize(vec3(-0.5 * puff * bulge * g, sqrt(swell) + 1e-4));
  n.z *= who.y;
  vec4 hand = texture(noise, tex / 320.0 + who.x * vec2(0.37, 0.61));
  vec2 bump = hand.xy - 0.5;
  n = normalize(vec3(n.xy + bump * (0.5 + 0.3 * flour), n.z));
  vec3 v = normalize(eye - at);
  float nv = clamp(dot(n, v), 0.0, 1.0);

  /* flour clings in patches, more on top */
  float dusted = clamp((0.10 + hand.z * 0.34 + hand.w * 0.62) * (0.75 + 0.4 * n.y) * flour, 0.0, 0.72);
  vec3 skinTone = mix(own, vec3(0.98, 0.955, 0.925), dusted);

  /* key: a wide softbox; red travels furthest inside the dough, so the terminator is warm */
  float ndl = dot(n, toLight);
  vec3 wrap = vec3(0.62, 0.40, 0.30);
  vec3 lam = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
  lam *= lam * (0.35 / (lam + 0.35)) * 1.35;
  // Strokes shade each other: is there dough higher than the ray, a little and a bit further towards the light?
  vec3 s1 = at + toLight * 0.10, s2 = at + toLight * 0.27;
  vec4 a = texture(near1, onMap(s1.xy)), b = texture(near2, onMap(at.xy + n.xy * 0.27));
  float hid = smoothstep(0.0, 0.13, a.a - 0.25 - s1.z) * 0.55 + smoothstep(0.0, 0.16, texture(near2, onMap(s2.xy)).a - 0.24 - s2.z) * 0.5;
  float key = 1.0 - clamp(hid, 0.0, 1.0) * shade * smoothstep(-0.35, 0.15, ndl);
  vec3 lit = pow(vec3(key), vec3(0.62, 0.88, 1.0));

  /* the rest of the room, and what neighbours take away from it */
  float up = max(at.z, 0.0);
  float occ = smoothstep(0.02, 0.30, texture(near1, onMap(at.xy + n.xy * 0.085)).a - 0.17 - up * 0.8) * 0.55 * (1.0 - n.z * 0.6);
  occ += smoothstep(0.05, 0.40, b.a - 0.06 - up * 0.7) * 0.34 * (1.0 - n.z * 0.5);
  float down = exp(-max(at.y, 0.0) / 0.10) * clamp(0.45 - n.y, 0.0, 1.0);
  float ao = clamp(1.0 - (occ + down * 0.7) * shade, 0.08, 1.0);
  // Light trapped between coloured walls picks up their colour instead of going grey.
  vec3 ao3 = max(vec3(ao), ((skinTone * 2.0404 - 0.3324) * -ao + (skinTone * 4.7951 - 0.6417)) * -ao * ao + ao * (skinTone * 2.7552 + 0.6903));
  ao3 = mix(vec3(ao), clamp(ao3, 0.0, 1.0), 0.8);
  vec3 sky = mix(ground, vec3(1.0), 0.62);
  vec3 dome = mix(ground * 0.52, sky, 0.5 + 0.5 * n.y) * 0.44 + vec3(0.10) * clamp(n.z, 0.0, 1.0);
  vec3 kin = b.rgb * clamp(length(n.xy), 0.0, 1.0) * 0.30 * smoothstep(0.05, 0.3, b.a);

  vec3 light = vec3(1.03, 0.99, 0.94) * lam * lit * 1.02 + dome * ao3 + kin * ao;
  // Where little light arrives it has travelled through more dough: deeper colour, not greyer.
  float dimness = 1.0 - clamp(dot(light, vec3(0.34)), 0.0, 1.0);
  vec3 c = pow(skinTone, vec3(1.0 + 0.55 * dimness)) * light * (1.0 + 0.12 * dimness);

  /* thin parts let light through */
  float thin = exp(-swell * 110.0);
  c += own * own * vec3(1.0, 0.72, 0.55) * thin * (0.14 + 0.24 * clamp(dot(-v, toLight) + 0.6, 0.0, 1.0)) * ao;

  /* reflections: the softbox itself, broken up by powder, a strip behind, and the velvet rim that only powder has */
  vec3 r = reflect(-v, n);
  vec3 side = normalize(cross(vec3(0, 1, 0), toLight)), upper = cross(toLight, side);
  float rl = dot(r, toLight);
  vec2 box = abs(vec2(dot(r, side), dot(r, upper)) / max(rl, 1e-3)) - vec2(0.58, 0.36);
  float edge = 0.30 + 0.55 * dusted;
  float soft = rl > 0.0 ? smoothstep(edge, -edge, box.x) * smoothstep(edge, -edge, box.y) : 0.0;
  float nf = 1.0 - nv, fres = 0.04 + 0.96 * nf * nf * nf * nf * nf;
  c += soft * (0.19 + fres * 0.5) * sheen * lit * (1.0 - dusted * 0.9) * (0.8 + bump.x * 2.0);
  c += smoothstep(0.35, 0.95, dot(r, vec3(0.692, 0.507, -0.553))) * 0.10 * ao * sheen;
  c += mix(own, vec3(1.0), 0.6) * nf * nf * (0.10 + 0.14 * flour) * (0.4 + 0.6 * ao) * (0.55 + 0.45 * n.y) * ao;
  o = vec4(shoulder(c), 1.0);
}`;

const mochiDustVert = `#version 300 es
precision highp float;
${view}
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 grain;    // x, y, z, radius
layout(location = 2) in float veil;
out vec2 c; out float a;
void main() {
  c = corner; a = veil;
  gl_Position = project(grain.xyz + (camR * corner.x + camU * corner.y) * grain.w);
}`;
const mochiDustFrag = `#version 300 es
precision highp float;
in vec2 c; in float a; out vec4 o;
void main() {
  float d = dot(c, c);
  if (a > 1.0) {
    // The fingertip: a soft disc with a clear edge, over a little shadow of its own.
    float r = sqrt(d), k = a - 1.0;
    float disc = smoothstep(0.80, 0.74, r) * (0.30 + 0.70 * smoothstep(0.54, 0.70, r)) * k;
    float dark = smoothstep(1.0, 0.6, r) * 0.28 * k * (1.0 - disc);
    o = vec4(vec3(1.0) * disc, disc + dark);
    return;
  }
  float f = d < 1.0 ? (1.0 - d) * (1.0 - d) * a : 0.0;
  o = vec4(vec3(0.97, 0.965, 0.95) * f, f);
}`;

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
        if (!gl.isContextLost()) throw new Error(`shader: ${said.trim().slice(0, 600)}`);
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

/**
 * True motion blur: draw the scene several times across the open shutter and average in linear light.
 * `degrees` is a film shutter angle at 24 fps (180 = 1/48 s).
 */
class Shutter {
  private sum: Target;
  private scene: Target;
  private add: Program;
  private out: Program;
  private g: GL;
  constructor(g: GL, o: { depth?: boolean } = {}) {
    this.g = g;
    this.scene = g.target(4, 4, { float: true, depth: o.depth });
    this.sum = g.target(4, 4, { float: true });
    this.add = g.program(quadVert, `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; uniform float weight; out vec4 o;
void main() { o = texture(src, uv) * weight; }`);
    this.out = g.program(quadVert, `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; out vec4 o;${glslKit}
void main() { vec4 c = texture(src, uv); vec3 s = c.a > 0.0 ? toSrgb(c.rgb / c.a) : vec3(0.0); o = vec4((s + dither(gl_FragCoord.xy)) * c.a, c.a); }`);
  }
  /**
   * Call `scene(t)` for each sub-frame. It must draw linear, premultiplied colour into the bound target.
   * Sub-frames are centred on t, so a paused frame does not lean into the past.
   */
  expose(t: number, degrees: number, samples: number, scene: (t: number, target: Target) => void) {
    const { g } = this;
    const w = g.canvas.width;
    const h = g.canvas.height;
    g.resize(this.scene, w, h);
    const n = degrees <= 0 ? 1 : Math.max(1, Math.round(samples));
    if (n > 1) {
      g.resize(this.sum, w, h);
      g.begin(this.sum);
    }
    const open = degrees / 360 / 24;
    for (let i = 0; i < n; i++) {
      g.blend('off');
      g.begin(this.scene);
      scene(n > 1 ? t + ((i + 0.5) / n - 0.5) * open : t, this.scene);
      if (n > 1) {
        g.gl.disable(g.gl.DEPTH_TEST);
        g.blend('add');
        g.begin(this.sum, null);
        this.add.use({ src: this.scene, weight: 1 / n });
        g.draw();
      }
    }
    g.gl.disable(g.gl.DEPTH_TEST);
    g.blend('off');
    g.begin(null);
    this.out.use({ src: n > 1 ? this.sum : this.scene });
    g.draw();
  }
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

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const smooth = (a: number, b: number, x: number) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

/* ========================================================================== pieces/mochi/world */

/**
 * Soft bodies in a plane. Every lattice cell is pulled towards the nearest rotation of its rest shape,
 * so a cell that was turned inside out always finds its way back, and none stretches past a limit.
 * One Gauss-Seidel sweep per 1/240 s. Bodies touch through skin discs and stick to the floor; a guide
 * brings each letter back to its place, on its feet if it can, with a hop if it cannot.
 *
 * Units: em and seconds, angles counter-clockwise. Nothing here knows how large the canvas is, so the
 * same word always falls the same way.
 */
const MOCHI_DT = 1 / 240;
const MOCHI_DUST = 220;
const PATCH = 28;
/** Seconds from letting go to the height where the physics takes over. */
const LEAD = 0.1;
/** Seconds a letter crouches before it hops. */
const CROUCH = 0.12;

interface MochiPlace {
  body: MochiBody;
  size: number;
  /** Where the middle of its underside belongs. */
  x: number;
  y: number;
  heavy: number;
  /** Arrival order, 0 first. */
  rank: number;
}
interface MochiFeel {
  softness: number;
  bounce: number;
  gravity: number;
  stickiness: number;
  flour: number;
  seed: number;
}
/** What the score says at one moment. */
interface MochiCue {
  /** 1 = still held above the stage, per arrival rank. */
  held(rank: number): number;
  guide: number;
  breath: number;
  /** Radians, positive = the right side goes down. */
  tilt: number;
  /** How far the demo finger has pulled, 0..1. */
  pull: number;
}
/** What the frame happens to show. Only matters for what goes beyond its edges. */
interface MochiRoom {
  half: number;
  top: number;
  /** Where the tipped floor ends, out of sight. */
  edge: number;
}
/** The demo finger: which letter it takes, where, and how far it goes. */
interface MochiPinch { who: number; x: number; y: number; dx: number; dy: number }

interface MochiState {
  /** Set apart so a renderer can extrapolate inside a step. */
  x: Float64Array;
  y: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  /** Where each skin disc is stuck to the floor, NaN = nowhere. */
  stuck: Float64Array;
  /** Per body, in seconds: since it was let go, since it first landed (-1 = not yet), since a finger let go. */
  air: Float64Array;
  landed: Float64Array;
  free: Float64Array;
  /** Since the last hop began (9 = long ago), and how long that hop flies. */
  hop: Float64Array;
  fly: Float64Array;
  /** A bump travelling through the floor: seconds until it arrives (9 = none), and its speed. */
  bump: Float64Array;
  lift: Float64Array;
  /** Since the heavy one hit the floor, -1 = not yet. */
  thud: number;
  /** Seconds the floor has been tipped. */
  slide: number;
  /** Standing in its place; and how long it has been tangled up with a letter below it. */
  home: Uint8Array;
  knot: Float64Array;
  /** Standing on something. */
  foot: Uint8Array;
  /** Slid off the tipped floor. */
  gone: Uint8Array;
  /** Finger: down, body, smoothed position and speed, then the nodes it holds. */
  down: boolean;
  demo: boolean;
  grip: number;
  fx: number;
  fy: number;
  fvx: number;
  fvy: number;
  held: number;
  patch: Int32Array;
  patchW: Float64Array;
  patchX: Float64Array;
  patchY: Float64Array;
  /** Flour in the air: x y z, velocity x y z, age, size. */
  dust: Float64Array;
  next: number;
  step: number;
}

interface MochiWorld {
  nodes: number;
  /** First node of every body, plus the end. */
  from: Int32Array;
  restX: Float64Array;
  restY: Float64Array;
  /** Distance from a point to the nearest dough. */
  reach(s: MochiState, x: number, y: number): number;
  init(): MochiState;
  clone(s: MochiState): MochiState;
  advance(s: MochiState, t: number, input: InputTrack): void;
}

function mochiWorld(
  places: readonly MochiPlace[],
  feel: MochiFeel,
  room: MochiRoom,
  pinch: MochiPinch | null,
  cue: (t: number) => MochiCue,
  pick: (x: number, y: number, t: number) => [number, number],
): MochiWorld {
  const dt = MOCHI_DT;
  const B = places.length;
  const from = new Int32Array(B + 1);
  const discFrom = new Int32Array(B + 1);
  const cellFrom = new Int32Array(B + 1);
  places.forEach(({ body }, b) => {
    from[b + 1] = from[b] + body.mass.length;
    discFrom[b + 1] = discFrom[b] + body.discRadius.length;
    cellFrom[b + 1] = cellFrom[b] + body.firm.length;
  });
  const N = from[B];
  const D = discFrom[B];
  const C = cellFrom[B];
  const mass = new Float64Array(N);
  const im = new Float64Array(N);
  const qx = new Float64Array(N); // rest shape around its own centre of mass
  const qy = new Float64Array(N);
  const restX = new Float64Array(N);
  const restY = new Float64Array(N);
  const heft = new Float64Array(B);
  const goalX = new Float64Array(B);
  const goalY = new Float64Array(B);
  const inertia = new Float64Array(B);
  const cell = new Int32Array(C * 4);
  const cellK = new Float64Array(C);
  const cellX = new Float64Array(C); // offset of the cell's centre of mass from its middle
  const cellY = new Float64Array(C);
  const cellT = new Float64Array(C); // the same for the twist pattern + - + -
  const dn = new Int32Array(D * 4);
  const dw = new Float64Array(D * 4);
  const dr = new Float64Array(D);
  const discX = new Float64Array(D); // where the disc is once the word can be read
  const di = new Float64Array(D); // how easily the disc moves: Σ w² / m
  const elastic = 0.62 * 0.075 ** feel.softness; // share of the strain taken back per step
  places.forEach(({ body, size, x, y, heavy }, b) => {
    const o = from[b];
    let m = 0, cx = 0, cy = 0;
    for (let i = 0; i < body.mass.length; i++) {
      const n = o + i;
      mass[n] = body.mass[i] * heavy;
      im[n] = 1 / mass[n];
      restX[n] = body.nodes[i * 2] * size;
      restY[n] = body.nodes[i * 2 + 1] * size;
      m += mass[n]; cx += restX[n] * mass[n]; cy += restY[n] * mass[n];
    }
    cx /= m; cy /= m;
    heft[b] = m;
    goalX[b] = x + cx;
    goalY[b] = y + cy;
    for (let n = o; n < from[b + 1]; n++) { qx[n] = restX[n] - cx; qy[n] = restY[n] - cy; inertia[b] += mass[n] * (qx[n] ** 2 + qy[n] ** 2); }
    const hx = (body.cellWidth * size) / 2, hy = (body.cellHeight * size) / 2;
    for (let i = 0; i < body.firm.length; i++) {
      const k = cellFrom[b] + i;
      const e = [0, 1, 2, 3].map((q) => (cell[k * 4 + q] = o + body.cells[i * 4 + q])).map((n) => mass[n]);
      const all = e[0] + e[1] + e[2] + e[3];
      cellK[k] = body.firm[i];
      cellX[k] = (hx * (e[1] + e[2] - e[0] - e[3])) / all;
      cellY[k] = (hy * (e[2] + e[3] - e[0] - e[1])) / all;
      cellT[k] = (e[0] - e[1] + e[2] - e[3]) / all;
    }
    for (let i = 0; i < body.discRadius.length; i++) {
      const k = discFrom[b] + i;
      dr[k] = body.discRadius[i] * size;
      discX[k] = x;
      for (let e = 0; e < 4; e++) {
        dn[k * 4 + e] = o + body.discNode[i * 4 + e];
        dw[k * 4 + e] = body.discWeight[i * 4 + e];
        discX[k] += restX[dn[k * 4 + e]] * dw[k * 4 + e];
        di[k] += dw[k * 4 + e] ** 2 * im[dn[k * 4 + e]];
      }
    }
  });
  const px = new Float64Array(N);
  const py = new Float64Array(N);
  const X = new Float64Array(D);
  const Y = new Float64Array(D);
  const box = new Float64Array(B * 4);
  const active = new Uint8Array(B);
  const ghost = new Uint8Array(B);
  const midX = new Float64Array(B);
  const midY = new Float64Array(B);
  const home = new Float64Array(B);
  const sinB = new Float64Array(B);
  const cosB = new Float64Array(B);
  const listA = new Int32Array(96);
  const listB = new Int32Array(96);

  const g = feel.gravity;
  const beat = Math.sqrt(20 / g); // everything ballistic keeps its shape and only changes pace
  const calm = 1.3 + 13 * (1 - feel.bounce) ** 1.6;
  const tack = feel.stickiness;
  // Soft dough under strong gravity could not stand: the guide takes part of its weight once it has a footing.
  const support = clamp(0.25 + 0.55 * feel.softness + (g - 20) * 0.012, 0.2, 0.92);
  const reachMax = Math.max(0, ...places.map((p) => Math.abs(p.x) + (p.body.width * p.size) / 2));

  /** Where a disc is right now. Discs share nodes, so moving one moves others: always look again. */
  const locate = (d: number) => {
    const e = d * 4;
    X[d] = px[dn[e]] * dw[e] + px[dn[e + 1]] * dw[e + 1] + px[dn[e + 2]] * dw[e + 2] + px[dn[e + 3]] * dw[e + 3];
    Y[d] = py[dn[e]] * dw[e] + py[dn[e + 1]] * dw[e + 1] + py[dn[e + 2]] * dw[e + 2] + py[dn[e + 3]] * dw[e + 3];
  };
  const spread = (d: number, dx: number, dy: number) => {
    const o = d * 4;
    const k = 1 / di[d];
    for (let e = 0; e < 4; e++) {
      const n = dn[o + e];
      const s = dw[o + e] * im[n] * k;
      px[n] += dx * s;
      py[n] += dy * s;
    }
    X[d] += dx;
    Y[d] += dy;
  };

  const puff = (s: MochiState, x: number, y: number, speed: number, key: number) => {
    const amount = Math.min(5, Math.round(speed * 0.5 * feel.flour));
    for (let k = 0; k < amount; k++) {
      const o = s.next * 8;
      s.next = (s.next + 1) % MOCHI_DUST;
      const a = hash(s.step, key, k) * 2 - 1;
      const c = hash(s.step, key, k + 40);
      const z = hash(s.step, key, k + 80) * 2 - 1;
      s.dust[o] = x + a * 0.06;
      s.dust[o + 1] = y + 0.015;
      s.dust[o + 2] = z * 0.12;
      s.dust[o + 3] = a * speed * 0.42;
      s.dust[o + 4] = (0.1 + 0.34 * c * c) * speed * (1 - 0.6 * Math.abs(a));
      s.dust[o + 5] = z * speed * 0.3;
      s.dust[o + 6] = 0;
      s.dust[o + 7] = 0.5 + hash(s.step, key, k + 120);
    }
  };

  /* ---- the way in: every letter passes the same height at the same speed, whatever the frame ---- */
  const last = (p: MochiPlace) => p.rank === B - 1 && B > 1;
  const entryY = (b: number) => goalY[b] + 1.3;
  const entryV = (b: number) => (last(places[b]) ? 5.2 : 3.2 + 1.2 * hash(b, feel.seed, 5)) / beat;
  /** Put a waiting letter `left` seconds before that height. */
  const hang = (s: MochiState, b: number, left: number) => {
    const p = places[b];
    const w = (hash(b, feel.seed, 4) - 0.5) * 2;
    const turn = (hash(b, feel.seed, 1) - 0.5) * (last(p) ? 0.3 : 1) - w * left;
    const c = Math.cos(turn), q = Math.sin(turn);
    const v = entryV(b);
    // A tall frame means a longer way to fall in the same time: fast at first, the right speed at the end.
    const extra = Math.max(0, room.top + p.body.height * p.size * 0.8 + 0.1 - entryY(b) - v * LEAD) / LEAD ** 2;
    const cx = goalX[b] + (hash(b, feel.seed, 2) - 0.5) * 0.16;
    const cy = entryY(b) + v * left + extra * left * left;
    for (let n = from[b]; n < from[b + 1]; n++) {
      const X0 = qx[n] * c - qy[n] * q, Y0 = qx[n] * q + qy[n] * c;
      s.x[n] = cx + X0;
      s.y[n] = cy + Y0;
      s.vx[n] = -w * Y0;
      s.vy[n] = -v - 2 * extra * left + w * X0;
    }
  };

  function init(): MochiState {
    const s: MochiState = {
      x: new Float64Array(N), y: new Float64Array(N), vx: new Float64Array(N), vy: new Float64Array(N),
      stuck: new Float64Array(D).fill(NaN), air: new Float64Array(B), landed: new Float64Array(B).fill(-1), free: new Float64Array(B).fill(9),
      hop: new Float64Array(B).fill(9), fly: new Float64Array(B), bump: new Float64Array(B).fill(9), lift: new Float64Array(B),
      home: new Uint8Array(B), knot: new Float64Array(B), thud: -1, slide: 0, foot: new Uint8Array(B), gone: new Uint8Array(B),
      down: false, demo: false, grip: -1, fx: 0, fy: 0, fvx: 0, fvy: 0, held: 0,
      patch: new Int32Array(PATCH), patchW: new Float64Array(PATCH), patchX: new Float64Array(PATCH), patchY: new Float64Array(PATCH),
      dust: new Float64Array(MOCHI_DUST * 8).fill(9), next: 0, step: 0,
    };
    places.forEach((_, b) => hang(s, b, LEAD));
    return s;
  }

  const clone = (s: MochiState): MochiState => {
    const c = { ...s } as unknown as Record<string, unknown>;
    for (const k in c) { const v = c[k]; if (ArrayBuffer.isView(v)) c[k] = (v as Float64Array).slice(); }
    return c as unknown as MochiState;
  };

  /** Distance from a point to the dough of one body. */
  const distance = (s: MochiState, b: number, x: number, y: number) => {
    let best = 1e3;
    for (let d = discFrom[b]; d < discFrom[b + 1]; d++) {
      let u = 0, v = 0;
      for (let e = d * 4; e < d * 4 + 4; e++) { u += s.x[dn[e]] * dw[e]; v += s.y[dn[e]] * dw[e]; }
      best = Math.min(best, Math.hypot(u - x, v - y) - dr[d]);
    }
    return best;
  };
  const there = (s: MochiState, b: number) => !s.gone[b] && (s.landed[b] >= 0 || s.air[b] >= LEAD);

  /** Take hold of the dough nearest to the finger. */
  function grab(s: MochiState, who: number) {
    if (who < 0) {
      let best = MOCHI_CATCH;
      for (let b = 0; b < B; b++) {
        if (!there(s, b)) continue;
        const q = distance(s, b, s.fx, s.fy);
        if (q < best) { best = q; who = b; }
      }
    }
    s.grip = who;
    s.held = 0;
    if (who < 0) return shake(s, s.fx, 3.4); // nothing there: a slap on the floor, and everybody hops
    s.hop[who] = 9;
    s.fly[who] = 0;
    s.bump[who] = 9;
    const near: [number, number][] = [];
    for (let n = from[who]; n < from[who + 1]; n++) near.push([Math.hypot(s.x[n] - s.fx, s.y[n] - s.fy), n]);
    near.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    // A handful, not a point: that is what keeps a pull from drawing a spike.
    const reach = Math.max(0.35 * places[who].size, near[Math.min(4, near.length - 1)][0] * 1.35);
    for (const [r, n] of near) {
      if (r >= reach || s.held >= PATCH) break;
      s.patch[s.held] = n;
      s.patchW[s.held] = 0.34 * (1 - (r / reach) ** 2) ** 4; // firm in the middle, barely there at the rim
      s.patchX[s.held] = (s.x[n] - s.fx) * 0.8; // fingers pinch
      s.patchY[s.held] = (s.y[n] - s.fy) * 0.8;
      s.held++;
    }
  }

  const middle = (s: MochiState, b: number) => {
    let x = 0;
    for (let n = from[b]; n < from[b + 1]; n++) x += s.x[n] * mass[n];
    return x / heft[b];
  };
  /** A jolt in the floor at x: it runs outwards and throws up whoever stands on it. */
  function shake(s: MochiState, x: number, speed: number, not = -1) {
    for (let b = 0; b < B; b++) {
      if (b === not || s.landed[b] < 0 || s.grip === b) continue;
      const far = Math.abs(middle(s, b) - x);
      s.bump[b] = 0.02 + far * 0.06;
      s.lift[b] = (speed * Math.exp(-far * 0.12)) / beat;
    }
  }

  /** The finger: where it is, and what happens when it closes and opens. */
  function hand(s: MochiState, q: Touch, c: MochiCue, t: number) {
    const demo = q.down && !q.over;
    let tx: number, ty: number;
    if (demo && pinch) {
      const shiver = smooth(0.75, 1, c.pull) * 0.012;
      tx = pinch.x + pinch.dx * c.pull + Math.sin(t * 61) * shiver;
      ty = pinch.y + pinch.dy * c.pull + Math.sin(t * 47) * shiver;
    } else [tx, ty] = pick(q.x, q.y, t);
    const onFloor = ty < -0.05; // in front of their feet: that is the floor, not a letter
    ty = Math.max(0.05, ty);
    // A visitor's hand takes over from the demo's, even in the middle of its pull.
    if (q.down && (!s.down || s.demo !== demo) && (!demo || pinch)) {
      s.down = true;
      s.demo = demo;
      s.fx = tx;
      s.fy = ty;
      s.fvx = s.fvy = 0;
      s.grip = -1;
      s.held = 0;
      if (onFloor) shake(s, tx, 3.4);
      else grab(s, demo ? pinch!.who : -1);
    }
    if (q.down) {
      // Pointer events come 60 times a second at best; glide between them.
      const k = 1 - Math.exp(-dt * 60);
      const mx = (tx - s.fx) * k, my = (ty - s.fy) * k;
      s.fx += mx;
      s.fy += my;
      const v = 1 - Math.exp(-dt * 28);
      s.fvx += (mx / dt - s.fvx) * v;
      s.fvy += (my / dt - s.fvy) * v;
    } else {
      if (s.grip >= 0) {
        const b = s.grip;
        s.free[b] = 0;
        // The swing of the hand goes into the whole letter, not only into the part that was held.
        const swing = Math.hypot(s.fvx, s.fvy);
        if (swing > 1.2) for (let n = from[b]; n < from[b + 1]; n++) { s.vx[n] += (s.fvx - s.vx[n]) * 0.65; s.vy[n] += (s.fvy - s.vy[n]) * 0.65; }
      }
      s.down = false;
      s.grip = -1;
      s.held = 0;
    }
  }

  /** One letter as a whole: gravity, guidance, hops, inner friction. */
  function lead(s: MochiState, b: number, c: MochiCue, gx: number, gy: number, level: number, rush: number) {
    const tipped = level <= 0;
    const p = places[b];
    if (s.gone[b]) { active[b] = 0; return; }
    if (s.landed[b] < 0) {
      if (s.air[b] === 0 && c.held(p.rank) > 0.5) { active[b] = 0; return; }
      s.air[b] += dt;
      if (s.air[b] <= LEAD + 1e-9) { hang(s, b, LEAD - s.air[b]); active[b] = 0; return; }
    } else s.landed[b] += dt;
    active[b] = 1;
    if (s.grip !== b && s.free[b] < 9) s.free[b] = Math.min(8.9, s.free[b] + dt); // 9 = never touched
    const mine = s.grip === b;
    const a0 = from[b], a1 = from[b + 1];
    let cx = 0, cy = 0, vx = 0, vy = 0;
    for (let n = a0; n < a1; n++) { const m = mass[n]; cx += s.x[n] * m; cy += s.y[n] * m; vx += s.vx[n] * m; vy += s.vy[n] * m; }
    const im0 = 1 / heft[b];
    cx *= im0; cy *= im0; vx *= im0; vy *= im0;
    midX[b] = cx;
    midY[b] = cy;
    let cs = 0, sn = 0, spin = 0, xx = 0, xy = 0, yy = 0;
    for (let n = a0; n < a1; n++) {
      const m = mass[n], X0 = s.x[n] - cx, Y0 = s.y[n] - cy;
      cs += m * (qx[n] * X0 + qy[n] * Y0);
      sn += m * (qx[n] * Y0 - qy[n] * X0);
      spin += m * (X0 * s.vy[n] - Y0 * s.vx[n]);
      xx += m * X0 * X0; xy += m * X0 * Y0; yy += m * Y0 * Y0;
    }
    const angle = Math.atan2(sn, cs);
    spin /= xx + yy || 1;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    sinB[b] = sin;
    cosB[b] = cos;

    if (c.guide < 0.5 && !mine && s.landed[b] > 1 && (cx > room.edge + 1.2 || cy < -3)) { s.gone[b] = 1; active[b] = 0; return; }

    const dx = goalX[b] - cx;
    const dy = goalY[b] - cy;
    s.hop[b] = Math.min(9, s.hop[b] + dt);
    const flight = s.hop[b] - CROUCH;
    const hopping = flight < s.fly[b];
    ghost[b] = +(hopping && flight > 0);

    /* a bump in the floor arrives */
    if (s.bump[b] < 9) {
      s.bump[b] -= dt;
      // Caught in the air, a letter gets it when it touches down.
      if (s.bump[b] <= 0 && (s.foot[b] || s.bump[b] < -0.2)) {
        const missed = s.bump[b] < -0.2;
        s.bump[b] = 9;
        if (!missed && !hopping && !mine) {
          const twist = (hash(b, s.step, 3) - 0.5) * 0.9 * s.lift[b];
          for (let n = a0; n < a1; n++) { s.vx[n] -= twist * (s.y[n] - cy); s.vy[n] += s.lift[b] + twist * (s.x[n] - cx); }
          for (let d = discFrom[b]; d < discFrom[b + 1]; d++) s.stuck[d] = NaN;
          vy += s.lift[b];
          spin += twist;
        }
      }
    }

    /* lost its place: crouch, then hop back to it */
    const settled = s.landed[b] > 0.75 && s.free[b] > 1.15 && !mine && s.hop[b] > s.fly[b] + 0.7;
    const arriving = s.free[b] >= 9 && s.landed[b] < 1;
    const adrift = Math.abs(dx) > 0.2 || Math.abs(dy) > 0.24 || Math.abs(angle) > 0.42;
    s.home[b] = adrift || hopping ? 0 : 1;
    let astray = adrift || s.knot[b] > 0.3;
    // A pile is rebuilt from the bottom up.
    if (astray && p.y > 0.05 && s.free[b] < 3) for (let e = 0; e < B; e++) if (places[e].y < p.y - 0.3 && !s.home[e] && s.landed[e] >= 0) { astray = false; break; }
    if (settled && astray && c.guide > 0.6 && s.foot[b] && level > 0.99 && Math.abs(vx) + Math.abs(vy) < 1.4) {
      s.hop[b] = 0;
      s.knot[b] = 0;
      s.fly[b] = 9;
    }
    if (hopping && s.fly[b] === 9 && flight >= 0) {
      const up = Math.max(0, dy);
      // High enough to clear whoever stands in between.
      const rise = up + 0.34 + 0.16 * Math.min(2, Math.abs(dx));
      const v = Math.sqrt(2 * g * rise);
      s.fly[b] = (v + Math.sqrt(Math.max(0, v * v - 2 * g * dy))) / g;
      const w = -angle / s.fly[b];
      for (let n = a0; n < a1; n++) {
        s.vx[n] = s.vx[n] * 0.3 + dx / s.fly[b] - w * (s.y[n] - cy);
        s.vy[n] = s.vy[n] * 0.3 + v + w * (s.x[n] - cx);
      }
      vx = dx / s.fly[b] + vx * 0.3;
      vy = v + vy * 0.3;
      spin = w + spin * 0.3;
      ghost[b] = 1;
      for (let d = discFrom[b]; d < discFrom[b + 1]; d++) s.stuck[d] = NaN;
    }
    const crouch = hopping && flight < 0 ? Math.sin((s.hop[b] / CROUCH) * Math.PI * 0.5) : 0;

    /* the guide: a hand that is never strong, but never gives up */
    const awake = s.landed[b] < 0 ? 0 : smooth(0.02, 0.5, s.landed[b]);
    // Thrown far away it may lie where it fell for a while; it will hop home by itself.
    const away = Math.abs(dx) > 0.35 && s.free[b] < 1.3;
    const will = hopping || mine || away ? 0 : c.guide * awake * smooth(0.05, 0.6, s.free[b]);
    const close = Math.abs(dx) < 0.3 ? 1 : 0.3;
    let ax = will * clamp(dx * 190 * close - vx * 20, -60, 60) + gx;
    home[b] = will;
    let steer = 0;
    let ay = gy;
    const standing = s.foot[b] > 0;
    if (s.foot[b]) ay += g * support * Math.max(will, mine ? 0 : 0.25) * level;
    if (p.y > 0.05 && (standing || arriving)) {
      // Upper rows: near its place a letter carries itself, or the whole pile would sag and slide apart.
      // On the way in it is caught there even if whoever belongs underneath is still bouncing.
      const near = c.guide * level * (mine ? 0 : 1) * smooth(0.4, 0.15, Math.abs(dx)) * (arriving ? +(dy > 0) : smooth(0.5, 0.3, Math.abs(dy)) * smooth(0, 0.12, s.landed[b]));
      if (arriving && near > 0 && s.landed[b] < 0) s.landed[b] = 0;
      ay += near * (g * Math.max(0, 0.96 - (standing ? support * will : 0)) + clamp(dy * 260 - vy * 22, -14, 140));
    }
    if (!level || c.tilt > 0.05) ax += rush * (1 + 9 * Math.max(0, s.slide - 0.3)) * (0.85 + 0.3 * hash(b, feel.seed, 8));
    if (hopping && flight > 0) {
      // Whatever it brushed against on the way, it comes down where it belongs.
      const rem = Math.max(0.05, s.fly[b] - flight);
      ax += clamp((dx / rem - vx) * 40, -90, 90);
      ay += clamp((dy / rem + (g * rem) / 2 - vy) * 40, -90, 90);
      steer = clamp((-angle / rem - spin) * 40, -260, 260);
    }
    const turn = steer + will * clamp(-angle * 900 - spin * 38, -260, 260) - (mine ? angle * 14 + spin * 3 : 0)
      - (tipped ? (3 + 9 * hash(b, feel.seed, 9)) * (spin > -7 ? 1 : 0) : 0);

    // Jelly: the slow, large wobble rings on, the fast, small one dies at once.
    let l0 = 0, l1 = 0, l2 = 0, l3 = 0;
    for (let n = a0; n < a1; n++) {
      const m = mass[n], X0 = s.x[n] - cx, Y0 = s.y[n] - cy;
      const u = s.vx[n] - vx + spin * Y0, w = s.vy[n] - vy - spin * X0;
      l0 += m * u * X0; l1 += m * u * Y0; l2 += m * w * X0; l3 += m * w * Y0;
    }
    const det = 1 / (xx * yy - xy * xy + 1e-12);
    const a = (l0 * yy - l1 * xy) * det, bb = (l1 * xx - l0 * xy) * det, cc = (l2 * yy - l3 * xy) * det, d = (l3 * xx - l2 * xy) * det;
    // On the floor most of a landing goes into the dough and stays there.
    const slow = calm * (mine ? 1.6 : (p.heavy > 2 ? (standing ? 3.2 : 1.8) : 1) * (standing ? 4.5 - 3 * feel.bounce : 1)) * (0.7 + 0.5 * will);
    const keep = Math.exp(-slow * dt), quick = Math.exp(-(slow * 2 + 16) * dt);
    const crushed = Math.max(0, 0.8 - Math.sqrt(cs * cs + sn * sn) / inertia[b]);
    const memory = 190 * (1.25 - feel.softness) * (mine ? 0.35 : 1 + 9 * crushed + 3 * will + (hopping ? 2 : 0)) * dt;
    const flat = 1 - 0.3 * crouch, broad = 1 + 0.2 * crouch;
    const force = crouch ? memory * 6 : memory;
    for (let n = a0; n < a1; n++) {
      const X0 = s.x[n] - cx, Y0 = s.y[n] - cy;
      const rx = vx - spin * Y0, ry = vy + spin * X0;
      const fx = a * X0 + bb * Y0, fy = cc * X0 + d * Y0;
      const ox = qx[n] * broad, oy = qy[n] * flat;
      s.vx[n] = rx + fx * keep + (s.vx[n] - rx - fx) * quick + (ax - turn * Y0) * dt + (ox * cos - oy * sin - X0) * force;
      s.vy[n] = ry + fy * keep + (s.vy[n] - ry - fy) * quick + (ay + turn * X0) * dt + (ox * sin + oy * cos - Y0) * force;
    }
    s.foot[b] = 0;
  }

  /** The dough itself: every cell towards its rest shape. */
  function knead(s: MochiState, b: number, c: MochiCue, t: number) {
    const { body, size } = places[b];
    const swell = 1 + c.breath * 0.012 * Math.sin(t * 2.1 + b * 1.7);
    const hx = (body.cellWidth * size) / 2, hy = (body.cellHeight * size) / 2;
    const ex = 0.25 / hx, ey = 0.25 / hy;
    const first = cellFrom[b], count = cellFrom[b + 1] - first;
    const give = elastic * (s.grip === b ? 0.3 : 1); // worked by hand, dough gives
    // A pull or a hard landing has to be felt at the far end at once.
    const sweeps = s.grip === b || (s.landed[b] >= 0 && s.landed[b] < 0.25) ? 2 : 1;
    for (let j = 0; j < count * sweeps; j++) {
      // Up, then down, so neither end is always last.
      const k = first + ((s.step + ((j / count) | 0)) & 1 ? j % count : count - 1 - (j % count));
      const o = k * 4;
      const n0 = cell[o], n1 = cell[o + 1], n2 = cell[o + 2], n3 = cell[o + 3];
      const x0 = px[n0], x1 = px[n1], x2 = px[n2], x3 = px[n3], y0 = py[n0], y1 = py[n1], y2 = py[n2], y3 = py[n3];
      // Deformation of the cell: F takes the rest rectangle to where it is now.
      const f0 = (x1 + x2 - x0 - x3) * ex, f1 = (x2 + x3 - x0 - x1) * ey;
      const f2 = (y1 + y2 - y0 - y3) * ex, f3 = (y2 + y3 - y0 - y1) * ey;
      // Nearest rotation, always a proper one: a cell inside out is told to turn back, not to stay.
      let co = f0 + f3, si = f2 - f1;
      const r = Math.sqrt(co * co + si * si);
      if (r > 0.12) { co /= r; si /= r; } else { co = cosB[b]; si = sinB[b]; }
      // F = R S. S is the stretch, symmetric.
      let sa = co * f0 + si * f2, sb = 0.5 * (co * f1 + si * f3 - si * f0 + co * f2), sd = co * f3 - si * f1;
      const wa = sa, wb = sb, wd = sd;
      const e = give * cellK[k];
      sa += (swell - sa) * e; sb -= sb * e; sd += (swell - sd) * e;
      const area = sa * sd - sb * sb;
      if (area > 0.05) { const z = 1 + 0.4 * (swell / Math.sqrt(area) - 1); sa *= z; sb *= z; sd *= z; }
      // Limits: dough thins and thickens only so far.
      const mid = (sa + sd) / 2, dev = Math.sqrt(((sa - sd) / 2) ** 2 + sb * sb);
      const hi = Math.min(STRETCH, mid + dev), lo = Math.max(SQUEEZE, mid - dev);
      if (hi < mid + dev || lo > mid - dev) {
        const m2 = (hi + Math.min(lo, hi)) / 2, z = dev > 1e-9 ? Math.max(0, hi - lo) / 2 / dev : 0;
        sa = m2 + (sa - mid) * z; sd = m2 + (sd - mid) * z; sb *= z;
      }
      const ga = sa - wa, gb = sb - wb, gd = sd - wd;
      const m0 = co * ga - si * gb, m1 = co * gb - si * gd, m2 = si * ga + co * gb, m3 = si * gb + co * gd;
      // The pattern no stretch can describe (a trapezoid) is mostly noise.
      const tx = (x0 - x1 + x2 - x3) * 0.25 * 0.3, ty = (y0 - y1 + y2 - y3) * 0.25 * 0.3;
      const ux = -cellX[k], uy = -cellY[k];
      const bx = m0 * ux + m1 * uy + tx * cellT[k], by = m2 * ux + m3 * uy + ty * cellT[k];
      const ax = m0 * hx, ay = m2 * hx, vx = m1 * hy, vy = m3 * hy;
      px[n0] = x0 + bx - ax - vx - tx; py[n0] = y0 + by - ay - vy - ty;
      px[n1] = x1 + bx + ax - vx + tx; py[n1] = y1 + by + ay - vy + ty;
      px[n2] = x2 + bx + ax + vx - tx; py[n2] = y2 + by + ay + vy - ty;
      px[n3] = x3 + bx - ax + vx + tx; py[n3] = y3 + by - ay + vy + ty;
    }
  }

  /** Two letters touch. */
  function touch(s: MochiState, a: number, b: number, glue: number, level: number) {
    // Somebody hopping home passes in front of the others.
    if (ghost[a] || ghost[b]) return;
    const x0 = Math.max(box[a * 4], box[b * 4]), x1 = Math.min(box[a * 4 + 2], box[b * 4 + 2]);
    if (x0 >= x1) return;
    const y0 = Math.max(box[a * 4 + 1], box[b * 4 + 1]), y1 = Math.min(box[a * 4 + 3], box[b * 4 + 3]);
    if (y0 >= y1) return;
    // Only discs inside the shared box can meet; usually a handful of each.
    let na = 0, nb = 0;
    for (let d = discFrom[a]; d < discFrom[a + 1] && na < 96; d++) { const r = dr[d] + glue; if (X[d] + r > x0 && X[d] - r < x1 && Y[d] + r > y0 && Y[d] - r < y1) listA[na++] = d; }
    for (let d = discFrom[b]; d < discFrom[b + 1] && nb < 96; d++) { const r = dr[d] + glue; if (X[d] + r > x0 && X[d] - r < x1 && Y[d] + r > y0 && Y[d] - r < y1) listB[nb++] = d; }
    // Just back from a hop, or tangled: ease apart instead of bursting.
    const gentle = 0.75 * (0.12 + 0.88 * smooth(0, 0.35, Math.min(s.hop[a] - CROUCH - s.fly[a], s.hop[b] - CROUCH - s.fly[b])));
    let met = false;
    // Back in their places they let go of each other, or the gaps would never come out even.
    const cling = tack * level * (1 - 0.92 * Math.min(home[a], home[b]));
    // Tangled letters push apart along the line between them, not disc by disc, or they would lock.
    let deep = 0;
    for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) { const r = (dr[listA[i]] + dr[listB[j]]) * 0.55; if ((X[listB[j]] - X[listA[i]]) ** 2 + (Y[listB[j]] - Y[listA[i]]) ** 2 < r * r) deep++; }
    const over = places[b].y > places[a].y + 0.05 || (places[b].y > places[a].y - 0.05 && places[b].rank > places[a].rank) ? b : a;
    s.knot[over] = clamp(s.knot[over] + (deep > 3 ? dt : -dt * 0.5), 0, 1);
    for (let i = 0; i < na; i++) {
      const d = listA[i];
      for (let j = 0; j < nb; j++) {
        const e = listB[j];
        const r = dr[d] + dr[e];
        let dx = X[e] - X[d], dy = Y[e] - Y[d];
        if (dx * dx + dy * dy >= (r + glue) * (r + glue)) continue;
        locate(d);
        locate(e);
        dx = X[e] - X[d];
        dy = Y[e] - Y[d];
        const l2 = dx * dx + dy * dy;
        if (l2 >= (r + glue) * (r + glue)) continue;
        const l = Math.sqrt(l2) + 1e-9;
        let nxv = dx / l, nyv = dy / l;
        const gap = l - r;
        if (deep > 1 || l < r * 0.45) {
          const ox = midX[b] - midX[a], oy = midY[b] - midY[a], ol = Math.hypot(ox, oy) + 1e-9;
          nxv = ox / ol;
          nyv = oy / ol;
        }
        const share = di[d] / (di[d] + di[e]);
        if (gap < 0) {
          met = true;
          const push = Math.min(0.05, -gap * gentle);
          spread(d, -nxv * push * share, -nyv * push * share);
          spread(e, nxv * push * (1 - share), nyv * push * (1 - share));
          if (nyv > 0.5) s.foot[b] = 1;
          else if (nyv < -0.5) s.foot[a] = 1;
          // Sideways: skin drags skin.
          let ux = 0, uy = 0;
          for (let k = 0; k < 4; k++) {
            const n = dn[d * 4 + k], m = dn[e * 4 + k];
            ux += (px[m] - s.x[m]) * dw[e * 4 + k] - (px[n] - s.x[n]) * dw[d * 4 + k];
            uy += (py[m] - s.y[m]) * dw[e * 4 + k] - (py[n] - s.y[n]) * dw[d * 4 + k];
          }
          const slip = ux * -nyv + uy * nxv;
          const most = push * (0.25 * level + 0.8 * cling);
          const f = clamp(slip, -most, most) * 0.6;
          spread(d, -nyv * f * share, nxv * f * share);
          spread(e, nyv * f * (1 - share), -nxv * f * (1 - share));
        } else {
          const pull = gap * 0.012 * cling * (s.grip === a || s.grip === b ? 5 : 1);
          spread(d, nxv * pull * share, nyv * pull * share);
          spread(e, -nxv * pull * (1 - share), -nyv * pull * (1 - share));
        }
      }
    }
    if (met) {
      if (s.landed[a] < 0 && s.landed[b] >= 0) s.landed[a] = 0;
      else if (s.landed[b] < 0 && s.landed[a] >= 0) s.landed[b] = 0;
      // On top of a pile the heavy one never meets the floor, but the camera still feels it.
      const c1 = last(places[a]) ? a : b;
      if (s.thud < 0 && last(places[c1]) && places[c1].y > 0.05 && s.landed[c1] === 0) s.thud = 0;
    }
  }

  /** The floor, and the sides of the frame for whatever was thrown. */
  function ground(s: MochiState, b: number, c: MochiCue, level: number) {
    const tipped = level <= 0;
    const o = b * 4;
    if (s.free[b] < 8.9 && s.grip !== b && level > 0) {
      const l = -room.half - box[o], r = box[o + 2] - room.half, u = box[o + 3] - room.top - 0.9;
      if (l > 0 || r > 0 || u > 0) {
        for (let d = discFrom[b]; d < discFrom[b + 1]; d++) {
          const p = -room.half + dr[d] - X[d], q = X[d] - room.half + dr[d], v = Y[d] + dr[d] - room.top - 0.9;
          if (p > 0) spread(d, Math.min(0.025, p * 0.4), 0);
          else if (q > 0) spread(d, -Math.min(0.025, q * 0.4), 0);
          if (v > 0) spread(d, 0, -Math.min(0.008, v * 0.1));
        }
      }
    }
    if (box[o + 1] > 0.4 || (hopsUp(s, b))) { for (let d = discFrom[b]; d < discFrom[b + 1]; d++) s.stuck[d] = NaN; return; }
    // Dough that has been sitting for a while does not want to leave when somebody pulls.
    const rested = s.grip === b ? smooth(0.2, 1.2, s.landed[b]) : 0;
    const tear = (0.0008 + 0.0045 * tack * (0.15 * (1 - home[b]) + 26 * rested)) * level;
    let hit = 0;
    for (let d = discFrom[b]; d < discFrom[b + 1]; d++) {
      const free = s.stuck[d] !== s.stuck[d];
      if (Y[d] - dr[d] > 0.25 && free) continue;
      locate(d);
      if (tipped && X[d] > room.edge) { s.stuck[d] = NaN; continue; } // a tipped floor has an edge
      const gap = Y[d] - dr[d];
      if (gap < -0.8) continue; // fell off that edge
      if (gap <= 0) {
        const speed = -gap / dt;
        spread(d, 0, -gap);
        s.foot[b] = 1;
        if (free && level > 0) {
          hit = Math.max(hit, speed);
          if (speed > 2.2 && feel.flour > 0 && hash(s.step, d, 7) < 0.8) puff(s, X[d], 0, speed, d);
          s.stuck[d] = X[d];
        }
      } else if (!free) {
        // Peeling: the skin stays down until it is pulled hard enough.
        if (gap > tear) { s.stuck[d] = NaN; continue; }
        spread(d, 0, -gap * 0.96);
        s.foot[b] = 1;
      }
      if (s.stuck[d] === s.stuck[d]) {
        s.stuck[d] += ((X[d] - s.stuck[d]) * c.guide * 16 + clamp(discX[d] - s.stuck[d], -0.3, 0.3) * home[b] * 7) * dt; // feet shuffle home, slowly
        const slide = X[d] - s.stuck[d];
        const most = 0.002 + 0.02 * level * (0.4 + tack);
        if (Math.abs(slide) > most) s.stuck[d] = X[d] - Math.sign(slide) * most;
        spread(d, -slide * 0.55 * level * (0.4 + 0.6 * tack), 0);
      }
    }
    if (s.landed[b] < 0 && s.foot[b]) s.landed[b] = 0;
    if (last(places[b]) && s.thud < 0 && hit > 0) {
      // The last one is the heavy one, and everybody finds out.
      s.thud = 0;
      shake(s, middle(s, b), 3.4 + 1.1 * feel.bounce, b);
    } else if (hit > 5 && s.free[b] < 2) shake(s, middle(s, b), Math.min(3.2, hit * 0.3), b); // dropped from high up by hand
  }

  function advance(s: MochiState, t: number, input: InputTrack) {
    const c = cue(t);
    const gx = Math.sin(c.tilt) * g;
    const gy = -Math.cos(c.tilt) * g;
    const level = 1 - smooth(0.05, 0.25, Math.abs(c.tilt));
    // On its way out nothing may stay behind: whatever gravity is, everybody is gone within a second.
    const rush = Math.max(0, 2.9 * (room.edge + reachMax + 1.4) - gx) * (1 - level);
    s.step++;
    if (level <= 0) s.slide += dt;
    if (s.thud >= 0) s.thud += dt;
    const q = input.at(t);
    if (q.down || s.down) hand(s, q, c, t);
    for (let b = 0; b < B; b++) lead(s, b, c, gx, gy, level, rush);
    for (let b = 0; b < B; b++) {
      const go = active[b] ? dt : 0;
      for (let n = from[b]; n < from[b + 1]; n++) { px[n] = s.x[n] + s.vx[n] * go; py[n] = s.y[n] + s.vy[n] * go; }
    }
    for (let b = 0; b < B; b++) if (active[b]) knead(s, b, c, t);
    for (let k = 0; k < s.held; k++) {
      const n = s.patch[k];
      const w = s.patchW[k];
      px[n] += (s.fx + s.patchX[k] - px[n]) * w;
      py[n] += (s.fy + s.patchY[k] - py[n]) * w;
    }

    const glue = 0.045 * tack * level;
    for (let b = 0; b < B; b++) {
      const o = b * 4;
      box[o] = box[o + 1] = 1e9;
      box[o + 2] = box[o + 3] = -1e9;
      if (!active[b]) continue;
      for (let d = discFrom[b]; d < discFrom[b + 1]; d++) {
        locate(d);
        const x = X[d], y = Y[d];
        const r = dr[d] + glue;
        if (x - r < box[o]) box[o] = x - r;
        if (y - r < box[o + 1]) box[o + 1] = y - r;
        if (x + r > box[o + 2]) box[o + 2] = x + r;
        if (y + r > box[o + 3]) box[o + 3] = y + r;
      }
    }
    for (let a = 0; a < B; a++) for (let b = a + 1; b < B; b++) if (active[a] && active[b]) touch(s, a, b, glue, level);
    for (let b = 0; b < B; b++) if (active[b]) ground(s, b, c, level);

    const top = 17 * dt;
    for (let b = 0; b < B; b++) {
      if (!active[b]) continue;
      for (let n = from[b]; n < from[b + 1]; n++) {
        let dx = px[n] - s.x[n], dy = py[n] - s.y[n];
        const l = Math.sqrt(dx * dx + dy * dy);
        if (l > top) { dx *= top / l; dy *= top / l; }
        s.vx[n] = dx / dt;
        s.vy[n] = dy / dt;
        s.x[n] += dx;
        s.y[n] += dy;
      }
    }

    const drag = Math.exp(-6.5 * dt);
    for (let o = 0; o < s.dust.length; o += 8) {
      if (s.dust[o + 6] > 1.6) continue;
      s.dust[o + 6] += dt;
      for (let e = 0; e < 3; e++) { s.dust[o + 3 + e] *= drag; s.dust[o + e] += s.dust[o + 3 + e] * dt; }
      s.dust[o + 4] -= 0.35 * dt;
      if (s.dust[o + 1] < 0.004) s.dust[o + 1] = 0.004;
    }
  }

  const reach = (s: MochiState, x: number, y: number) => {
    let best = 1e3;
    for (let b = 0; b < B; b++) if (there(s, b)) best = Math.min(best, distance(s, b, x, y));
    return best;
  };
  return { nodes: N, from, restX, restY, reach, init, clone, advance };
}

/** The first moment of a hop, when the feet must not catch the floor again. */
const hopsUp = (s: MochiState, b: number) => { const f = s.hop[b] - CROUCH; return f >= 0 && f < Math.min(0.08, s.fly[b]); };
/** How far beside the dough a finger may land and still take it. */
const MOCHI_CATCH = 0.34;
const STRETCH = 2.2;
const SQUEEZE = 0.48;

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

/* =========================================================================== pieces/mochi/body */

/**
 * One glyph turned into dough. Everything here is measured in em, y up, origin at the middle of
 * the ink's underside, and never changes afterwards: the simulation only moves the nodes.
 */
interface MochiBody {
  /** Ink box. */
  width: number;
  height: number;
  /** Ink bottom above the baseline (negative for descenders). */
  rise: number;
  /** Ink centre relative to the glyph's own origin. */
  shift: number;
  /** Lattice nodes, x y pairs, with their masses. */
  nodes: Float64Array;
  mass: Float64Array;
  /** Lattice cells, four corners counter-clockwise, all of one size, and how firm each one is (0..1). */
  cells: Uint16Array;
  cellWidth: number;
  cellHeight: number;
  firm: Float64Array;
  /** Outline seen from the sides and from above and below, one sample every MOCHI_BIN em. Empty = ±1e3. */
  left: Float32Array;
  right: Float32Array;
  top: Float32Array;
  under: Float32Array;
  /** Discs that stand for the outer skin when bodies touch: four nodes, four weights, a radius. */
  discNode: Uint16Array;
  discWeight: Float64Array;
  discRadius: Float64Array;
  /** Surface: x, y, swell, per vertex; atlas pixel; up to eight nodes and weights. */
  surface: Float32Array;
  pixel: Float32Array;
  node8: Float32Array;
  weight8: Float32Array;
  index: Uint32Array;
  /** swell, its gradient x and y, distance to the edge. `tileWidth` by `tileHeight` pixels. */
  tile: Float32Array;
  tileWidth: number;
  tileHeight: number;
}

const MOCHI_BIN = 0.02;

/** Solve ∇²u = -2 inside the ink, u = 0 on its outline. √u is then a round, crease-free puff. */
function swellField(sd: Float32Array, w: number, h: number): Float32Array {
  const u = new Float32Array(w * h);
  const inside = new Int32Array(w * h);
  let n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) if (sd[y * w + x] < 0) inside[n++] = y * w + x;
  const step = [1, -1, w, -w];
  const diag = new Float32Array(n);
  let deep = 0;
  for (let k = 0; k < n; k++) {
    const i = inside[k];
    let d = 4;
    // The outline runs between pixels. Where a neighbour is outside, extrapolate to the exact crossing.
    for (const s of step) if (sd[i + s] >= 0) { const p = Math.max(0.12, sd[i] / (sd[i] - sd[i + s])); d += (1 - p) / p; }
    diag[k] = 1 / d;
    deep = Math.max(deep, -sd[i]);
    u[i] = sd[i] * sd[i];
  }
  const omega = 2 / (1 + Math.PI / Math.max(8, deep * 2.6));
  const rounds = Math.min(160, 14 + deep * 2);
  for (let r = 0; r < rounds; r++) {
    for (let k = 0; k < n; k++) {
      const i = inside[k];
      u[i] += omega * ((u[i + 1] + u[i - 1] + u[i + w] + u[i - w] + 2) * diag[k] - u[i]); // u is still 0 outside
    }
  }
  // Carry the slope two pixels past the outline, so filtering never sees a cliff.
  for (let ring = 0; ring < 3; ring++) {
    const add: [number, number][] = [];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (sd[i] < 0 || sd[i] > 4 || u[i] !== 0) continue;
        let sum = 0;
        let count = 0;
        for (const s of step) {
          const j = i + s;
          if (u[j] === 0 || (sd[j] >= 0 && ring === 0)) continue;
          const steep = Math.min(Math.abs(u[j]) / Math.max(0.35, Math.abs(sd[j])), deep * 1.6);
          sum += -steep * sd[i];
          count++;
        }
        if (count) add.push([i, sum / count]);
      }
    }
    for (const [i, v] of add) u[i] = v;
  }
  return u;
}

function sampleField(f: Float32Array, w: number, h: number, x: number, y: number): number {
  const fx = Math.min(w - 1.001, Math.max(0, x));
  const fy = Math.min(h - 1.001, Math.max(0, y));
  const ix = fx | 0, iy = fy | 0, a = fx - ix, b = fy - iy, i = iy * w + ix;
  return (f[i] * (1 - a) + f[i + 1] * a) * (1 - b) + (f[i + w] * (1 - a) + f[i + w + 1] * a) * b;
}

/** Repeated 3x3 binomial blur. */
function soften(sd: Float32Array, w: number, h: number, passes: number): Float32Array {
  let from: Float32Array = sd;
  let to: Float32Array = new Float32Array(sd);
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 1; y < h - 1; y++) {
      for (let i = y * w + 1; i < y * w + w - 1; i++) {
        to[i] = (4 * from[i] + 2 * (from[i - 1] + from[i + 1] + from[i - w] + from[i + w]) + from[i - w - 1] + from[i - w + 1] + from[i + w - 1] + from[i + w + 1]) / 16;
      }
    }
    [from, to] = [to, from === sd ? new Float32Array(from) : from];
  }
  return from;
}

/** Fatten strokes by `grow` pixels, and keep every gap about `2 * keep` wide: narrower ones are opened a little. */
function plump(sd: Float32Array, w: number, h: number, grow: number, keep: number): Float32Array {
  // Middle lines of narrow gaps: outside, close to ink, and the distance stops rising there.
  const ridge = new Uint8ClampedArray(w * h);
  let any = false;
  for (let y = 2; y < h - 2; y++) {
    for (let x = 2; x < w - 2; x++) {
      const i = y * w + x;
      if (sd[i] <= -0.35 || sd[i] > grow + keep + 1) continue;
      const gx = (sd[i + 2] - sd[i - 2]) / 4, gy = (sd[i + w * 2] - sd[i - w * 2]) / 4;
      if (gx * gx + gy * gy < 0.17) { ridge[i] = 255; any = true; }
    }
  }
  const away = any ? distanceField({ data: ridge, width: w, height: h }) : null;
  const out = new Float32Array(sd.length);
  for (let i = 0; i < out.length; i++) {
    const a = sd[i] - grow;
    const b = away ? Math.min(keep - away[i] + 0.3, sd[i] + keep) : -1e9;
    // Smooth maximum, or the fattened outline would crease where the two meet.
    const k = keep, m = Math.max(0, 1 - Math.abs(a - b) / k);
    out[i] = Math.max(a, b) + m * m * k * 0.25;
  }
  return out;
}

/** `px`: pixels per em of the height field. `cell`: lattice spacing in em. `fine`: surface grid step in pixels. */
function mochiBody(ch: string, font: string, px: number, cell: number, fine: number): MochiBody | null {
  const pad = 13;
  const r = rasterize(ch, font, px, pad);
  const w = r.width;
  const h = r.height;
  // Dough has no sharp corners, whatever the typeface says.
  let sd = soften(distanceField(r), w, h, 2);
  // Thin typefaces are fattened, heavy ones hardly at all.
  const depths = sd.filter((v) => v < 0).sort();
  const heavy = depths.length ? -depths[(depths.length * 0.12) | 0] / px : 0;
  sd = plump(sd, w, h, Math.min(0.032, Math.max(0.004, 0.078 - heavy)) * px, 0.026 * px);
  sd = soften(sd, w, h, 3);
  let x0 = w, x1 = -1, y0 = h, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (sd[y * w + x] < 0) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < x0) return null;
  // Pixel centre (x, y) sits at em position ((x + .5 - cx) / px, (base - y - .5) / px).
  const cx = (x0 + x1 + 1) / 2;
  const base = y1 + 1;
  const W = (x1 - x0 + 1) / px;
  const H = (y1 - y0 + 1) / px;
  const dist = (x: number, y: number) => sampleField(sd, w, h, x * px + cx - 0.5, base - y * px - 0.5) / px;

  /* ---- lattice ---- */
  const nx = Math.max(1, Math.round(W / cell));
  const ny = Math.max(1, Math.round(H / cell));
  const sx = W / nx;
  const sy = H / ny;
  const ink = new Float64Array(nx * ny);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (sd[y * w + x] >= 0) continue;
      const i = Math.min(nx - 1, (((x + 0.5 - x0) / px / sx) | 0));
      const j = Math.min(ny - 1, (((base - y - 0.5) / px / sy) | 0));
      ink[j * nx + i]++;
    }
  }
  const full = sx * sy * px * px;
  for (let i = 0; i < ink.length; i++) ink[i] = Math.min(1, ink[i] / full);
  const live = Float64Array.from(ink, (v) => (v > 0 ? 1 : 0));
  // 心, 三, i: parts that do not touch are joined by cells you never see, or they would drift apart.
  for (;;) {
    const group = new Int32Array(live.length).fill(-1);
    const from = new Int32Array(live.length).fill(-1);
    const first = live.findIndex((v) => v > 0);
    let queue = [first];
    group[first] = 0;
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      for (const d of around(c, nx, ny)) if (group[d] < 0 && live[d]) { group[d] = 0; queue.push(d); }
    }
    if (live.every((v, i) => !v || group[i] === 0)) break;
    let hit = -1;
    for (let q = 0; q < queue.length && hit < 0; q++) {
      for (const d of around(queue[q], nx, ny)) {
        if (group[d] >= 0) continue;
        group[d] = 1;
        from[d] = queue[q];
        if (live[d]) { hit = d; break; }
        queue.push(d);
      }
    }
    for (let c = from[hit]; c >= 0 && !live[c]; c = from[c]) live[c] = 0.4;
  }
  const id = new Int32Array((nx + 1) * (ny + 1)).fill(-1);
  const nodes: number[] = [];
  const mass: number[] = [];
  const cells: number[] = [];
  const firm: number[] = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = live[j * nx + i];
      if (!k) continue;
      const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]].map(([a, b]) => {
        const s = b * (nx + 1) + a;
        if (id[s] < 0) { id[s] = mass.length; nodes.push(a * sx - W / 2, b * sy); mass.push(0); }
        mass[id[s]] += 0.12 + 0.5 * ink[j * nx + i];
        return id[s];
      });
      cells.push(...q);
      firm.push(k * (0.55 + 0.45 * Math.min(1, ink[j * nx + i] * 1.6)));
    }
  }

  /* ---- silhouettes, for even gaps and for standing on each other ---- */
  const left = new Float32Array(Math.ceil(H / MOCHI_BIN)).fill(1e3);
  const right = new Float32Array(left.length).fill(-1e3);
  const under = new Float32Array(Math.ceil(W / MOCHI_BIN)).fill(1e3);
  const top = new Float32Array(under.length).fill(-1e3);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (sd[y * w + x] >= 0) continue;
      const X = (x + 0.5 - cx) / px, Y = (base - y - 0.5) / px;
      const j = Math.min(left.length - 1, (Y / MOCHI_BIN) | 0), i = Math.min(top.length - 1, ((X + W / 2) / MOCHI_BIN) | 0);
      left[j] = Math.min(left[j], X);
      right[j] = Math.max(right[j], X);
      under[i] = Math.min(under[i], Y);
      top[i] = Math.max(top[i], Y);
    }
  }

  /* ---- skin discs: big ones first, then whatever they leave uncovered ---- */
  const seen = new Uint8Array(w * h);
  const open = 0.03 * px;
  const flood = [0];
  seen[0] = 1;
  while (flood.length) {
    const i = flood.pop()!;
    const x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !seen[j] && sd[j] > open) { seen[j] = 1; flood.push(j); }
  }
  const spots: [number, number, number][] = [];
  for (let y = y0; y <= y1; y += 3) for (let x = x0; x <= x1; x += 3) { const d = -sd[y * w + x] / px; if (d > 0.012) spots.push([Math.min(0.16, d), (x + 0.5 - cx) / px, (base - y - 0.5) / px]); }
  spots.sort((a, b) => Math.round(b[0] * 200) - Math.round(a[0] * 200));
  const taken: [number, number, number][] = [];
  for (const [d, x, y] of spots) {
    let ok = true;
    for (const [e, X, Y] of taken) { const g = 0.62 * Math.max(0.05, Math.min(d, e) * 0.5 + e * 0.5); if ((X - x) ** 2 + (Y - y) ** 2 < g * g) { ok = false; break; } }
    if (ok) taken.push([d, x, y]);
  }
  const reach = (d: number, x: number, y: number) => {
    for (let a = 0; a < 20; a++) {
      const X = Math.round((x + Math.cos((a * Math.PI) / 10) * (d + 0.045)) * px + cx - 0.5);
      const Y = Math.round(base - (y + Math.sin((a * Math.PI) / 10) * (d + 0.045)) * px - 0.5);
      if (X < 0 || Y < 0 || X >= w || Y >= h || seen[Y * w + X]) return true;
    }
    return false;
  };
  const discs = taken.filter(([d, x, y]) => reach(d, x, y));
  const discNode: number[] = [];
  const discWeight: number[] = [];
  const discRadius: number[] = [];
  for (const [d, x, y] of discs) {
    const i = Math.min(nx - 1, Math.max(0, ((x + W / 2) / sx) | 0));
    const j = Math.min(ny - 1, Math.max(0, (y / sy) | 0));
    const a = (x + W / 2) / sx - i;
    const b = y / sy - j;
    discNode.push(id[j * (nx + 1) + i], id[j * (nx + 1) + i + 1], id[(j + 1) * (nx + 1) + i + 1], id[(j + 1) * (nx + 1) + i]);
    discWeight.push((1 - a) * (1 - b), a * (1 - b), a * b, (1 - a) * b);
    discRadius.push(d);
  }

  /* ---- surface: a clipped grid, exact on the outline ---- */
  const u = swellField(sd, w, h);
  const tile = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const l = Math.max(0, x - 1), q = Math.min(w - 1, x + 1), t = Math.max(0, y - 1), b = Math.min(h - 1, y + 1);
      tile[i * 4] = u[i] / px / px;
      tile[i * 4 + 1] = (u[y * w + q] - u[y * w + l]) / (q - l) / px;
      tile[i * 4 + 2] = -(u[b * w + x] - u[t * w + x]) / (b - t) / px;
      tile[i * 4 + 3] = sd[i] / px;
    }
  }
  const surface: number[] = [];
  const pixel: number[] = [];
  const index: number[] = [];
  const made = new Map<number, number>();
  const step = fine / px;
  const gx = Math.ceil(W / step) + 2;
  const gy = Math.ceil(H / step) + 2;
  const ox = (-gx / 2) * step;
  const oy = -step * 0.5;
  const grid = new Float32Array((gx + 1) * (gy + 1));
  for (let j = 0; j <= gy; j++) for (let i = 0; i <= gx; i++) grid[j * (gx + 1) + i] = dist(ox + i * step, oy + j * step);
  const vertex = (key: number, x: number, y: number, edge: boolean) => {
    let v = made.get(key);
    if (v === undefined) {
      v = surface.length / 3;
      made.set(key, v);
      const X = x * px + cx, Y = base - y * px;
      surface.push(x, y, edge ? 0 : Math.max(0, sampleField(u, w, h, X - 0.5, Y - 0.5)) / px / px);
      pixel.push(X, Y);
    }
    return v;
  };
  // The puff rises steeply at the rim, so the surface gets two extra rings there. Every grid cell is cut
  // into bands by distance to the outline; new vertices always sit on grid edges, shared by both sides.
  const rings = [0, -0.0022, -0.0085];
  interface Spot { sd: number; v: number; side: number }
  const spotAt = (key: number, x: number, y: number, sdHere: number, side: number): Spot => ({ sd: sdHere, side, v: vertex(key, x, y, sdHere === 0) });
  const cross = (c: number[][], e: number, value: number[], level: number): Spot => {
    const [i, j] = c[e], [k, l] = c[(e + 1) % 4];
    const p = (level - value[e]) / (value[(e + 1) % 4] - value[e]);
    const key = (Math.min(j, l) * (gx + 1) + Math.min(i, k)) * 8 + (j === l ? 1 : 4) + rings.indexOf(level);
    return spotAt(key, ox + (i + (k - i) * p) * step, oy + (j + (l - j) * p) * step, level, e);
  };
  const fan = (ring: Spot[]) => { for (let k = 2; k < ring.length; k++) index.push(ring[0].v, ring[k - 1].v, ring[k].v); };
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) {
      const o = j * (gx + 1) + i;
      if (grid[o] >= 0 && grid[o + 1] >= 0 && grid[o + gx + 1] >= 0 && grid[o + gx + 2] >= 0) continue;
      const c = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]];
      const value = c.map(([a, b]) => grid[b * (gx + 1) + a]);
      const corner = (e: number) => spotAt((c[e][1] * (gx + 1) + c[e][0]) * 8, ox + c[e][0] * step, oy + c[e][1] * step, value[e], e);
      // Two opposite corners: cut into two separate tips, so thin gaps stay gaps.
      if (value[0] < 0 === value[2] < 0 && value[1] < 0 === value[3] < 0 && value[0] < 0 !== value[1] < 0) {
        for (let e = 0; e < 4; e++) if (value[e] < 0) fan([corner(e), cross(c, e, value, 0), cross(c, (e + 3) % 4, value, 0)]);
        continue;
      }
      let ring: Spot[] = [];
      for (let e = 0; e < 4; e++) {
        if (value[e] < 0) ring.push(corner(e));
        if (value[e] < 0 !== value[(e + 1) % 4] < 0) ring.push(cross(c, e, value, 0));
      }
      for (let q = 1; q < rings.length && ring.length > 2; q++) {
        const level = rings[q];
        const outer: Spot[] = [];
        const inner: Spot[] = [];
        for (let k = 0; k < ring.length; k++) {
          const a = ring[k], b = ring[(k + 1) % ring.length];
          if (a.sd >= level) outer.push(a);
          if (a.sd <= level) inner.push(a);
          if ((a.sd - level) * (b.sd - level) < 0) { const x = cross(c, a.side, value, level); outer.push(x); inner.push(x); }
        }
        fan(outer);
        ring = inner;
      }
      fan(ring);
    }
  }

  /* ---- skinning: smooth weights, so shading never shows the lattice ---- */
  const count = surface.length / 3;
  const node8 = new Float32Array(count * 8);
  const weight8 = new Float32Array(count * 8);
  const reachable = 1.41; // never more than eight nodes
  for (let v = 0; v < count; v++) {
    const X = (surface[v * 3] + W / 2) / sx;
    const Y = surface[v * 3 + 1] / sy;
    let n = 0;
    let sum = 0;
    for (let j = Math.max(0, Math.ceil(Y - reachable)); j <= Math.min(ny, Y + reachable) && n < 8; j++) {
      for (let i = Math.max(0, Math.ceil(X - reachable)); i <= Math.min(nx, X + reachable) && n < 8; i++) {
        const k = id[j * (nx + 1) + i];
        const d = ((X - i) ** 2 + (Y - j) ** 2) / (reachable * reachable);
        if (k < 0 || d >= 1) continue;
        const q = (1 - d) ** 3 + 1e-9;
        node8[v * 8 + n] = k;
        weight8[v * 8 + n++] = q;
        sum += q;
      }
    }
    for (let e = 0; e < n; e++) weight8[v * 8 + e] /= sum;
  }

  return {
    width: W, height: H, rise: (r.oy - base) / px, shift: (cx - r.ox) / px,
    nodes: Float64Array.from(nodes), mass: Float64Array.from(mass),
    cells: Uint16Array.from(cells), cellWidth: sx, cellHeight: sy, firm: Float64Array.from(firm),
    left, right, top, under,
    discNode: Uint16Array.from(discNode), discWeight: Float64Array.from(discWeight), discRadius: Float64Array.from(discRadius),
    surface: Float32Array.from(surface), pixel: Float32Array.from(pixel), node8, weight8, index: Uint32Array.from(index),
    tile, tileWidth: w, tileHeight: h,
  };
}

function around(c: number, nx: number, ny: number): number[] {
  const x = c % nx;
  const y = (c / nx) | 0;
  const out: number[] = [];
  if (x > 0) out.push(c - 1);
  if (x < nx - 1) out.push(c + 1);
  if (y > 0) out.push(c - nx);
  if (y < ny - 1) out.push(c + nx);
  return out;
}

/** Order in which letters fall: shuffled, but the heaviest always comes last. */
function mochiOrder(weight: readonly number[], row: readonly number[], seed: number): number[] {
  const who = weight.map((_, i) => i);
  // Lower rows first, or there would be nothing to land on.
  who.sort((a, b) => row[b] - row[a] || hash(a, seed, 3) - hash(b, seed, 3));
  const top = who.filter((i) => row[i] === 0);
  const heavy = top.reduce((a, b) => (weight[b] > weight[a] ? b : a), top[0]);
  const order = who.filter((i) => i !== heavy);
  if (heavy !== undefined) order.push(heavy);
  const rank = new Array<number>(who.length);
  order.forEach((i, k) => { rank[i] = k; });
  return rank;
}

/**
 * How far apart the middles of two neighbours have to be for their outlines to just touch, `a` on the left.
 * Shapes may lean into each other (A after V), but only a little: a word is read by its rhythm.
 */
function mochiNest(a: MochiBody, ka: number, b: MochiBody, kb: number): number {
  let need = -1e3;
  const slack = 3; // bins above and below that count as the same height
  for (let i = 0; i < a.right.length; i++) {
    const j = Math.round((i * ka) / kb);
    for (let q = Math.max(0, j - slack); q <= Math.min(b.left.length - 1, j + slack); q++) need = Math.max(need, a.right[i] * ka - b.left[q] * kb);
  }
  return Math.max(need, (a.width * ka + b.width * kb) / 2 - 0.14);
}

/** Height at which `b` comes to stand on `a`, `dx` to the right of it. Below zero when it misses. */
function mochiStand(a: MochiBody, ka: number, b: MochiBody, kb: number, dx: number): number {
  let high = -1e3;
  for (let i = 0; i < b.under.length; i++) {
    const x = (((i + 0.5) * MOCHI_BIN - b.width / 2) * kb + dx) / ka;
    const j = Math.floor((x + a.width / 2) / MOCHI_BIN);
    if (j >= 0 && j < a.top.length) high = Math.max(high, a.top[j] * ka - b.under[i] * kb);
  }
  return high;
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

/* ================================================================================ pieces/mochi */

/**
 * Mochi: letters made of dough. Each glyph becomes a soft body (elastic cells, sticky skin)
 * that really falls, squashes, bumps into its neighbours and can be pinched, stretched and thrown.
 * The simulation is two-dimensional; the puff, the light and the shadows are three-dimensional.
 */
const params = {
  text: text('もちもち', '文字', { max: MOCHI_MAX, multiline: true, hint: '可換行；太長會自動分行疊起來' }),
  font: font('900 "Yuanti TC", "Hiragino Maru Gothic ProN", "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  palette: colors(['#ee6f3c', '#f9cf63', '#f4a3b4', '#fbf3e2', '#9dbb68'], '麻糬顏色', { hint: '依序分給每個字' }),
  ground: color('#9ccbe6', '背景', { clear: true, hint: '選透明時只留字和影子' }),
  size: num(1, '大小', { min: 0.5, max: 1.25, unit: '×' }),
  inflate: num(1, '蓬度', { min: 0.35, max: 1.6, hint: '字鼓起來的厚度' }),
  softness: num(0.5, '柔軟', { min: 0, max: 1, hint: '落地壓扁和拉長的程度' }),
  bounce: num(0.5, '彈性', { min: 0, max: 1, hint: '低：悶，一下就停；高：晃比較久' }),
  gravity: num(20, '重力', { min: 6, max: 40, step: 1 }),
  stickiness: num(0.5, '黏性', { min: 0, max: 1, hint: '黏住地板和旁邊的字，要用力才拔得開' }),
  flour: num(0.6, '手粉', { min: 0, max: 1, hint: '字上、地上和落地揚起的粉' }),
  sheen: num(0.6, '光澤', { min: 0, max: 1.5, hint: '柔光箱映在表面的亮度' }),
  shadow: num(1, '陰影', { min: 0, max: 1 }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};
type Options = Values<typeof params> & CommonOptions;

function score(_: Options, n: number): Score {
  const each = n > 8 ? 0.7 / n : 0.11;
  const last = 0.1 + each * (n - 1) + (n > 1 ? 0.56 : 0); // the heavy one keeps everybody waiting
  const down = last + 0.32;
  const pinch = down + 1.55;
  const free = pinch + 1.2;
  const hold = free + 1.95;
  return {
    tracks: {
      drop: { label: '放手', unit: '字', each, keys: [{ t: 0, v: 1, e: 'hold' }, { t: 0.1, v: 0 }] },
      heavy: { label: '最重的字', keys: [{ t: 0, v: 1, e: 'hold' }, { t: last, v: 0 }], count: 1 },
      guide: { label: '引導歸位', keys: [{ t: 0, v: 0.4, e: curves.swing }, { t: down + 0.6, v: 1, e: 'linear' }, { t: hold, v: 1, e: [0.4, 0, 0.6, 1] }, { t: hold + 0.2, v: 0 }] },
      breath: { label: '呼吸', keys: [{ t: down + 0.4, v: 0, e: curves.swing }, { t: down + 1.4, v: 1 }] },
      pull: { label: '手指拉扯', keys: [{ t: pinch, v: 0, e: 'hold' }, { t: pinch + 0.16, v: 0, e: [0.5, 0, 0.3, 1] }, { t: pinch + 0.92, v: 1, e: 'linear' }, { t: free, v: 1.06 }], count: 1 },
      tilt: { label: '地板傾斜', unit: '°', keys: [{ t: hold, v: 0, e: [0.4, 0, 0.5, 1] }, { t: hold + 0.24, v: -4, e: [0.6, 0, 0.35, 1] }, { t: hold + 0.66, v: 27, e: 'linear' }, { t: hold + 1.15, v: 31, e: [0.6, 0, 0.2, 1] }, { t: hold + 1.65, v: 0 }] },
      camera: { label: '鏡頭距離', keys: [{ t: 0, v: 1.05, e: curves.settle }, { t: down + 0.9, v: 1, e: 'linear' }, { t: hold, v: 0.97, e: curves.swing }, { t: hold + 1.65, v: 1.05 }] },
      light: { label: '柔光箱移動', keys: [{ t: 0, v: -0.5, e: 'linear' }, { t: hold, v: 0.5, e: curves.swing }, { t: hold + 1.65, v: -0.5 }] },
    },
    marks: [{ t: last + 0.32, label: '最後落地' }, { t: pinch, label: '捏住' }, { t: free, label: '放開' }, { t: hold + 0.5, label: '傾倒' }],
    hold,
    end: hold + 1.7,
  };
}

/**
 * When the demo finger is down. Where it is comes from the `pull` track and the letter it holds, not from a
 * place on the stage, or a different frame would make a different pull. `over: false` marks it as nobody's.
 */
function demo(_: Options, s: Score): Touch[] {
  const { keys } = s.tracks.pull;
  return [{ t: keys[0].t, x: 0.5, y: 0.5, down: true, over: false }, { t: keys[keys.length - 1].t, x: 0.5, y: 0.5, down: false, over: false }];
}

const surfaceSlots = ['rest', 'pixel', 'n0', 'n1', 'w0', 'w1', 'side'] as const;
const PITCH = 0.24;
const TAN = Math.tan((11 * Math.PI) / 180);
const GAP = 0.06; // em between two letters at their closest
const NOISE = 1024;
const RIM = 0.0034; // swell below this is close enough to the outline for its back to show

interface Camera { eye: number[]; r: number[]; u: number[]; f: number[] }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = new Shutter(g);
  const front = g.program(mochiFrontVert, mochiFrontFrag);
  const blur = g.program(quadVert, mochiBlurFrag);
  const floor = g.program(quadVert, mochiGroundFrag);
  const dough = g.program(mochiVert, mochiFrag);
  const powder = g.program(mochiDustVert, mochiDustFrag);
  const copy = g.program(quadVert, mochiCopyFrag);
  const drifting = g.program(mochiDriftVert, mochiDriftFrag);
  const smear = g.program(quadVert, mochiSmearFrag);
  const drift = [0, 1].map(() => g.target(8, 8, { float: true }));
  /* Straight-on maps of the letters, ever softer: neighbours, contact and the shadow on the floor all come from them. */
  const near = [0, 1, 2, 3].map(() => g.target(8, 8, { float: true }));
  const spare = [0, 1, 2, 3].map(() => g.target(8, 8, { float: true }));
  /* The dough alone, without the floor, and the sum of its moments while the shutter is open. */
  const layer = g.target(8, 8, { float: true });
  const sum = g.target(8, 8, { float: true });

  /* Powder, dents and tooth are baked once into a tile that repeats every two em. */
  const noise = g.target(NOISE, NOISE);
  g.begin(noise);
  g.program(quadVert, mochiNoiseFrag).use();
  g.draw();
  gl.bindTexture(gl.TEXTURE_2D, noise.tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);

  /* Multisampled stage for clean silhouettes. */
  const stage = gl.createFramebuffer()!;
  const stageColor = gl.createRenderbuffer()!;
  const stageDepth = gl.createRenderbuffer()!;
  const format = g.half ? gl.RGBA16F : gl.RGBA8;
  const samplesOf = gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) as Int32Array | null;
  const finest = Math.min(4, samplesOf?.[0] ?? 0);
  let stageW = 0;
  let stageH = 0;
  let stageN = 0;
  const sizeStage = (w: number, h: number, n: number) => {
    if (w === stageW && h === stageH && n === stageN) return;
    stageN = n;
    stageW = w;
    stageH = h;
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageColor);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, format, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, stageDepth);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, stageColor);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, stageDepth);
  };

  const GRAINS = MOCHI_DUST + 1; // and one for the demo finger
  const grains = new Float32Array(GRAINS * 4);
  const veils = new Float32Array(GRAINS);
  const dustMesh = g.mesh({
    corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, -1, 1, 1, -1, 1]) },
    grain: { size: 4, data: grains, instanced: true },
    veil: { size: 1, data: veils, instanced: true },
  }, ['corner', 'grain', 'veil']);

  const bodies = new Map<string, MochiBody | null>();
  let bodiesFor = '';
  let places: MochiPlace[] = [];
  let pinch: MochiPinch | null = null;
  let mesh: Mesh | null = null;
  let tiles: Tex | null = null;
  let rim = 0;                        // indices of the triangles that also have a visible back
  let wide = 1, tall = 1;             // stage in em
  let lookY = 1;
  let deepest = 1;                    // widest reach of the text from the middle, for the pool of light
  let placed = '';                    // what the simulation depends on

  let world: MochiWorld | null = null;
  let sim: Sim<MochiState> | null = null;
  let simKey = '';
  let leaving = true;                 // the exit is being played, not a visitor's take
  let shown: MochiState | null = null; // what is on screen, for grab()
  let shownAt = 0;

  const nodeTex: Tex = { tex: gl.createTexture()!, width: 512, height: 1 };
  let nodeData = new Float32Array(0);
  let share = new Float32Array(0);    // one over the number of cells around each node

  /* ---- camera: also turns the pointer into a place in the world, so it must depend on time only ---- */
  const camera = (t: number): Camera => {
    const s = host.score;
    const far = (tall / 2 / TAN) * at(s, 'camera', t);
    const yaw = 0.06 * at(s, 'light', t);
    const roll = (at(s, 'tilt', t) * Math.PI) / 180;
    const cp = Math.cos(PITCH), sp = Math.sin(PITCH), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const f = [-sy * cp, -sp, -cy * cp];
    const r0 = [cy, 0, -sy];
    const u0 = [-sy * sp, cp, -cy * sp];
    const c = Math.cos(roll), q = Math.sin(roll);
    return {
      eye: [-f[0] * far, lookY - f[1] * far, -f[2] * far],
      f, r: r0.map((v, i) => v * c + u0[i] * q), u: u0.map((v, i) => v * c - r0[i] * q),
    };
  };
  const pick = (x: number, y: number, t: number): [number, number] => {
    const cam = camera(t);
    const a = (x * 2 - 1) * TAN * (wide / tall);
    const b = (1 - y * 2) * TAN;
    const d = [0, 1, 2].map((i) => cam.f[i] + cam.r[i] * a + cam.u[i] * b);
    const k = (0.08 - cam.eye[2]) / d[2];
    return [cam.eye[0] + d[0] * k, cam.eye[1] + d[1] * k];
  };

  const held = (rank: number, t: number) => (rank === places.length - 1 && rank > 0 ? at(host.score, 'heavy', t) : at(host.score, 'drop', t, rank));

  /* ---- text to bodies ---- */
  function arrange() {
    const o = host.opts;
    const portrait = host.height > host.width;
    const boxW = host.width * 0.92;
    const boxH = host.height * (portrait ? 0.62 : 0.64);
    const most = Math.min(host.width, host.height) * 0.66;
    // Only the line breaks are taken from the type: letters stand as close as their shapes allow.
    // A short word in capitals is stacked in two on a tall stage, instead of running across it as a thin strip.
    const said = o.text.trim();
    const words = portrait && /^[A-Z0-9]{4,6}$/.test(said) ? `${said.slice(0, said.length >> 1)}\n${said.slice(said.length >> 1)}` : said;
    const block = fitText(words, { font: o.font, tracking: 0, leading: 1 }, { width: boxW, height: boxH, max: most });
    const glyphs = block.glyphs.slice(0, MOCHI_MAX);
    const px = glyphs.length > 14 ? 96 : glyphs.length > 7 ? 128 : 160;
    const cell = glyphs.length > 14 ? 0.21 : glyphs.length > 7 ? 0.17 : 0.145;
    const key = `${o.font}|${px}`;
    if (key !== bodiesFor) { bodies.clear(); bodiesFor = key; }
    const body = (ch: string) => {
      if (!bodies.has(ch)) bodies.set(ch, mochiBody(ch, o.font, px, cell, px * 0.025));
      return bodies.get(ch)!;
    };
    interface Item { body: MochiBody; row: number; x: number; y: number; k: number }
    const items: Item[] = [];
    const rows = block.lines.length;
    for (let line = 0; line < rows; line++) {
      const mine: Item[] = [];
      let x = 0;
      let before: (typeof glyphs)[number] | null = null;
      for (const q of glyphs) {
        if (q.line !== line) continue;
        const b = body(q.ch);
        if (!b) continue;
        const k = 1 + (hash(q.i, o.seed, 9) - 0.5) * 0.08;
        const prev = mine[mine.length - 1];
        if (prev) {
          // A space in the text shows as advance width nobody drew.
          const blank = before ? Math.max(0, (q.x - before.x - before.w) / block.size) : 0;
          x = prev.x + mochiNest(prev.body, prev.k, b, k) + GAP + (blank > 0.1 ? blank * 0.9 : 0);
        }
        mine.push({ body: b, row: line, x, y: 0, k });
        before = q;
      }
      if (!mine.length) continue;
      const a = Math.min(...mine.map((q) => q.x - (q.body.width * q.k) / 2));
      const z = Math.max(...mine.map((q) => q.x + (q.body.width * q.k) / 2));
      for (const q of mine) q.x -= (a + z) / 2;
      items.push(...mine);
    }
    // From the bottom row up, everybody stands on whatever is underneath.
    for (let line = rows - 1; line >= 0; line--) {
      const below = items.filter((q) => q.row > line);
      for (const q of items) if (q.row === line) q.y = Math.max(0, ...below.map((b) => b.y + mochiStand(b.body, b.k, q.body, q.k, q.x - b.x) + 0.012));
    }
    const high = Math.max(0.3, ...items.map((q) => q.y + q.body.height * q.k));
    const weight = items.map((q) => q.body.width * q.body.height * q.k * q.k * (1 + 0.25 * hash(q.x, o.seed, 6)));
    const rank = mochiOrder(weight, items.map((q) => q.row), o.seed);
    places = items.map((q, i) => ({
      body: q.body, size: q.k, x: q.x, y: q.y, rank: rank[i],
      heavy: rank[i] === items.length - 1 && items.length > 1 ? 2.4 : 0.85 + 0.4 * hash(i, o.seed, 8),
    }));
    /* the demo takes the top of the letter right of the middle, in the top row, and pulls it up and aside */
    const row = Math.min(rows, ...items.map((q) => q.row));
    const top = places.filter((_, i) => items[i].row === row);
    const who = top.length ? places.indexOf(top[Math.min(top.length - 1, top.length >> 1)]) : -1;
    if (who >= 0) {
      const p = places[who];
      const tallest = p.body.height * p.size;
      pinch = { who, x: p.x + 0.04, y: p.y + tallest * 0.86, dx: 0.08, dy: tallest * (items.length > 2 ? 0.56 : 0.36) };
    } else pinch = null;

    const reach = Math.max(0.3, ...places.map((p) => Math.abs(p.x) + (p.body.width * p.size) / 2));
    deepest = reach;
    const em = Math.min(boxW / (reach * 2), boxH / Math.max(0.7, high), most) * o.size;
    wide = host.width / em;
    tall = host.height / em;
    // Leave more air above than below: that is where things happen.
    lookY = high / 2 + tall * (portrait ? 0.02 : 0.05);
    placed = JSON.stringify(places.map((p, i) => [items[i].body.width, p.body.mass.length, p.size, p.x, p.y, p.rank]));
    return Math.max(1, places.length);
  }

  /* ---- bodies to buffers ---- */
  function upload() {
    mesh?.dispose();
    mesh = null;
    if (tiles) gl.deleteTexture(tiles.tex);
    tiles = null;
    if (!places.length) return;
    const unique = [...new Set(places.map((p) => p.body))];
    const width = Math.max(1024, ...unique.map((b) => b.tileWidth));
    const spot = new Map<MochiBody, [number, number]>();
    let x = 0, y = 0, row = 0;
    for (const b of unique) {
      if (x + b.tileWidth > width) { x = 0; y += row; row = 0; }
      spot.set(b, [x, y]);
      x += b.tileWidth;
      row = Math.max(row, b.tileHeight);
    }
    const data = new Float32Array(width * (y + row) * 4);
    for (const b of unique) {
      const [X, Y] = spot.get(b)!;
      for (let j = 0; j < b.tileHeight; j++) data.set(b.tile.subarray(j * b.tileWidth * 4, (j + 1) * b.tileWidth * 4), ((Y + j) * width + X) * 4);
    }
    tiles = g.texture({ data, width, height: y + row, channels: 4 });
    const total = places.reduce((a, p) => a + p.body.surface.length / 3, 0);
    const rest = new Float32Array(total * 4);
    const pixel = new Float32Array(total * 2);
    const slots = [0, 1, 2, 3].map(() => new Float32Array(total * 4));
    const index = new Uint32Array(places.reduce((a, p) => a + p.body.index.length, 0));
    let v = 0, n = 0, inner = index.length;
    rim = 0;
    places.forEach((p, b) => {
      const { body } = p;
      const [X, Y] = spot.get(body)!;
      const m = body.surface.length / 3;
      for (let i = 0; i < m; i++) {
        rest.set([body.surface[i * 3] * p.size, body.surface[i * 3 + 1] * p.size, body.surface[i * 3 + 2] * p.size * p.size, b], (v + i) * 4);
        pixel.set([body.pixel[i * 2] + X, body.pixel[i * 2 + 1] + Y], (v + i) * 2);
        for (let e = 0; e < 4; e++) {
          slots[0][(v + i) * 4 + e] = body.node8[i * 8 + e] + n;
          slots[1][(v + i) * 4 + e] = body.node8[i * 8 + 4 + e] + n;
          slots[2][(v + i) * 4 + e] = body.weight8[i * 8 + e];
          slots[3][(v + i) * 4 + e] = body.weight8[i * 8 + 4 + e];
        }
      }
      // Of the back only a rim ever shows, over the shoulder of the front: those triangles come first.
      for (let i = 0; i < body.index.length; i += 3) {
        const [a, c, e] = [body.index[i], body.index[i + 1], body.index[i + 2]];
        const thin = Math.min(body.surface[a * 3 + 2], body.surface[c * 3 + 2], body.surface[e * 3 + 2]) < RIM;
        const at = thin ? (rim += 3) - 3 : (inner -= 3);
        index[at] = a + v; index[at + 1] = c + v; index[at + 2] = e + v;
      }
      v += m;
      n += body.mass.length;
    });
    mesh = g.mesh({
      rest: { size: 4, data: rest }, pixel: { size: 2, data: pixel },
      n0: { size: 4, data: slots[0] }, n1: { size: 4, data: slots[1] }, w0: { size: 4, data: slots[2] }, w1: { size: 4, data: slots[3] },
      side: { size: 1, data: new Float32Array([1, -1]), instanced: true },
    }, surfaceSlots, index);
  }

  /* ---- simulation: rebuilt only when something it depends on really changed ---- */
  function wakeWorld() {
    const o = host.opts;
    const s = host.score;
    const key = JSON.stringify([placed, wide, tall, lookY, o.softness, o.bounce, o.gravity, o.stickiness, o.flour, o.seed, s.hold, s.tracks]);
    if (key === simKey && sim) return;
    simKey = key;
    const cue = (t: number) => {
      const q = leaving ? t : Math.min(t, s.hold);
      return {
        held: (rank: number) => held(rank, q),
        guide: at(s, 'guide', q), breath: at(s, 'breath', q), tilt: (at(s, 'tilt', q) * Math.PI) / 180, pull: at(s, 'pull', q),
      };
    };
    const room = { half: wide / 2 - 0.02, top: lookY + tall * 0.54, edge: wide * 0.45 + tall * 0.25 + 0.2 };
    world = mochiWorld(places, o, room, pinch, cue, (x, y, t) => pick(x, y, leaving ? t : Math.min(t, s.hold)));
    sim = new Sim<MochiState>({ dt: MOCHI_DT, every: 60, init: world.init, clone: world.clone, advance: world.advance }, host.input);
    shown = null;
    const W = world;
    share = new Float32Array(W.nodes);
    places.forEach((p, b) => { for (const n of p.body.cells) share[W.from[b] + n]++; });
    for (let n = 0; n < W.nodes; n++) share[n] = 1 / Math.max(1, share[n]);
    nodeTex.height = Math.max(1, Math.ceil((W.nodes * 2) / 512));
    nodeData = new Float32Array(512 * nodeTex.height * 4);
    gl.bindTexture(gl.TEXTURE_2D, nodeTex.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 512, nodeTex.height, 0, gl.RGBA, gl.FLOAT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
  }

  /** Positions, speeds and local deformation of every node, ready for the vertex shader. Fills `extent`; returns the top speed. */
  const extent = [0, 0, 0, 0];
  function pose(s: MochiState, W: MochiWorld): number {
    const d = nodeData;
    d.fill(0);
    extent[0] = extent[1] = 1e9;
    extent[2] = extent[3] = -1e9;
    let fast = 0;
    places.forEach((p, b) => {
      // Letters still waiting above the frame are not there yet: no shadow may give them away.
      if (s.gone[b] || (s.landed[b] < 0 && s.air[b] === 0)) return;
      const o = W.from[b];
      const { cells, cellWidth, cellHeight } = p.body;
      const ex = 0.5 / (cellWidth * p.size), ey = 0.5 / (cellHeight * p.size);
      for (let k = 0; k < cells.length; k += 4) {
        const a = cells[k] + o, c = cells[k + 1] + o, e = cells[k + 2] + o, h = cells[k + 3] + o;
        const f0 = (s.x[c] + s.x[e] - s.x[a] - s.x[h]) * ex, f1 = (s.x[e] + s.x[h] - s.x[a] - s.x[c]) * ey;
        const f2 = (s.y[c] + s.y[e] - s.y[a] - s.y[h]) * ex, f3 = (s.y[e] + s.y[h] - s.y[a] - s.y[c]) * ey;
        for (let q = 0; q < 4; q++) {
          const n = cells[k + q] + o, w = share[n], i = n * 8 + 4;
          d[i] += f0 * w; d[i + 1] += f1 * w; d[i + 2] += f2 * w; d[i + 3] += f3 * w;
        }
      }
      for (let n = o; n < W.from[b + 1]; n++) {
        const i = n * 8;
        d[i] = s.x[n] - d[i + 4] * W.restX[n] - d[i + 5] * W.restY[n];
        d[i + 1] = s.y[n] - d[i + 6] * W.restX[n] - d[i + 7] * W.restY[n];
        d[i + 2] = s.vx[n];
        d[i + 3] = s.vy[n];
        extent[0] = Math.min(extent[0], s.x[n]); extent[1] = Math.min(extent[1], s.y[n]);
        extent[2] = Math.max(extent[2], s.x[n]); extent[3] = Math.max(extent[3], s.y[n]);
        if (s.y[n] < lookY + tall * 0.6 && Math.abs(s.x[n]) < wide) fast = Math.max(fast, s.vx[n] * s.vx[n] + s.vy[n] * s.vy[n]);
      }
    });
    gl.bindTexture(gl.TEXTURE_2D, nodeTex.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, nodeTex.height, gl.RGBA, gl.FLOAT, d);
    return Math.sqrt(fast);
  }

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.text);
      if (['*', 'size', 'font', 'text', 'seed'].some((k) => changed.has(k))) {
        if (changed.has('font')) bodies.clear(); // the web font has arrived: what we have was cut from a fallback
        arrange();
        upload();
      }
      return Math.max(1, places.length);
    },
    onInput: (t) => sim?.forget(t),
    grab(x, y) {
      if (!world || !shown) return false;
      const [X, Y] = pick(x, y, shownAt);
      if (world.reach(shown, X, Y) < MOCHI_CATCH) return true;
      return Math.abs(Y + 0.12) < 0.3 && Math.abs(X) < deepest + 0.2; // the strip of floor they stand on is a drum
    },
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      wakeWorld();
      // Past the hold, either the exit plays or a visitor's take goes on; they are different futures.
      if (clock > s.hold && leaving !== (t === clock)) { leaving = t === clock; sim!.forget(s.hold); }
      const state = sim!.at(clock);
      shown = state;
      shownAt = t;
      const lead = clock - Math.floor(clock / MOCHI_DT + 1e-6) * MOCHI_DT;
      const speed = pose(state, world!);

      const cam = camera(t);
      // The heavy landing is felt by whoever holds the camera.
      if (state.thud >= 0) cam.eye[1] += 0.045 * Math.exp(-state.thud * 11) * Math.sin(state.thud * 44);
      const roll = (at(s, 'tilt', t) * Math.PI) / 180;
      const sway = at(s, 'light', t) * 0.35;
      let L = [-0.74 + sway * 0.6, 0.9, 0.6];
      L = [L[0] * Math.cos(roll) - L[1] * Math.sin(roll), L[0] * Math.sin(roll) + L[1] * Math.cos(roll), L[2]]; // the lamp does not tip with the floor
      const size = Math.hypot(...L);
      L = L.map((v) => v / size);

      const puff = 1.18 * o.inflate;
      const clear = rgba(o.ground)[3] < 0.5;
      const sea = clear ? [0.62, 0.7, 0.78] : linear(o.ground).slice(0, 3);
      const tint = new Float32Array(MOCHI_MAX * 3);
      const list = o.palette.length ? o.palette : ['#ffffff'];
      places.forEach((_, i) => tint.set(linear(list[i % list.length]).slice(0, 3), i * 3));

      /* near-by maps */
      gl.disable(gl.DEPTH_TEST);
      g.blend('off');
      const frame = [-wide / 2 - 0.5, -0.4, wide + 1, tall + 0.8];
      const fine = Math.min(48, 900 / Math.max(frame[2], frame[3]));
      near.forEach((m, i) => {
        const w = Math.max(4, Math.round((frame[2] * fine) / 2 ** i)), h = Math.max(4, Math.round((frame[3] * fine) / 2 ** i));
        g.resize(m, w, h);
        if (i) g.resize(spare[i], w, h);
      });
      g.begin(near[0]);
      if (mesh) { front.use({ nodes: nodeTex, lag: lead, puff, frame, tint }); g.draw(mesh, undefined, 1); }
      [0.055, 0.17, 0.42].forEach((sigma, i) => {
        const k = sigma / 2.4;
        g.begin(spare[i + 1]); blur.use({ src: near[i], dir: [k / frame[2], 0] }); g.draw();
        g.begin(near[i + 1]); blur.use({ src: spare[i + 1], dir: [0, k / frame[3]] }); g.draw();
      });

      /* flour, and the fingertip that does the demo */
      let live = 0;
      const late = o.exit ? 1 - smooth(s.end - 0.3, s.end - 0.05, t) : 1;
      for (let i = 0; i < state.dust.length; i += 8) {
        const age = state.dust[i + 6];
        if (age > 1.3) continue;
        const X = state.dust[i], Y = state.dust[i + 1];
        const r = (0.02 + 0.085 * Math.sqrt(age)) * state.dust[i + 7];
        grains.set([X, Y, state.dust[i + 2], r], live * 4);
        veils[live++] = 0.42 * (1 - age / 1.3) ** 2 * Math.min(1, age * 40) * late;
        extent[0] = Math.min(extent[0], X - r); extent[1] = Math.min(extent[1], Y - r);
        extent[2] = Math.max(extent[2], X + r); extent[3] = Math.max(extent[3], Y + r);
      }
      const tip = pinch && fingertip(t, clock);
      if (tip) {
        grains.set([tip[0], tip[1], 0.42, 0.135 * tip[2]], live * 4);
        veils[live++] = 1 + tip[3];
        extent[3] = Math.max(extent[3], tip[1] + 0.3);
      }
      if (live) { dustMesh.update('grain', grains); dustMesh.update('veil', veils); }

      const W = g.canvas.width, H = g.canvas.height;
      const blurEm = speed * (o.shutter / 360 / 24);
      const blurPx = blurEm * (H / tall);
      const moving = o.shutter >= 1 && blurPx >= 2;
      const samples = moving && still ? (quality > 0.8 ? Math.round(Math.min(14, Math.max(6, blurPx / 2))) : 4) : 1;
      const smeared = moving && !still && g.half;
      if (smeared && mesh) {
        const dw = Math.max(4, near[2].width), dh = Math.max(4, near[2].height), spill = 0.075;
        for (const m of drift) g.resize(m, dw, dh);
        g.begin(drift[0]); drifting.use({ nodes: nodeTex, lag: lead, puff, frame }); g.draw(mesh, undefined, 1);
        g.begin(drift[1]); blur.use({ src: drift[0], dir: [spill / frame[2], 0] }); g.draw();
        g.begin(drift[0]); blur.use({ src: drift[1], dir: [0, spill / frame[3]] }); g.draw();
      }
      const lens = [tall / wide / TAN, 1 / TAN, 0];

      /* where on screen there is any dough at all */
      const pad = 0.22 + blurEm * 0.6;
      let x0 = 1, y0 = 1, x1 = -1, y1 = -1;
      if (extent[2] > extent[0]) {
        for (const X of [extent[0] - pad, extent[2] + pad]) for (const Y of [extent[1] - pad, extent[3] + pad]) for (const Z of [-0.35, 0.45]) {
          const q = [X - cam.eye[0], Y - cam.eye[1], Z - cam.eye[2]];
          const dot = (a: number[]) => a[0] * q[0] + a[1] * q[1] + a[2] * q[2];
          const w = dot(cam.f), u = (dot(cam.r) * lens[0]) / w, v = (dot(cam.u) * lens[1]) / w;
          x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
        }
      }
      const cut = (v: number, full: number, up: boolean) => Math.max(0, Math.min(full, (up ? Math.ceil : Math.floor)((v * 0.5 + 0.5) * full)));
      const bx = cut(x0, W, false), by = cut(y0, H, false), bw = cut(x1, W, true) - bx, bh = cut(y1, H, true) - by;

      film.expose(t, 0, 1, (_, target) => {
        const shared = {
          near1: near[1], near2: near[2], near3: near[3], noise, frame, toLight: L, eye: cam.eye, eye0: cam.eye,
          camR: cam.r, camU: cam.u, camF: cam.f, lens, ground: sea, shade: o.shadow, flour: o.flour, span: deepest,
        };
        floor.use({ ...shared, solid: clear ? 0 : 1 });
        g.draw();
        if (!mesh || !tiles || bw <= 0 || bh <= 0) return;

        g.resize(layer, W, H);
        if (samples > 1) { g.resize(sum, W, H); g.begin(sum); }
        if (finest) sizeStage(W, H, still || quality > 0.8 ? finest : Math.min(2, finest));
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(bx, by, bw, bh);
        for (let i = 0; i < samples; i++) {
          const moment = samples > 1 ? ((i + 0.5) / samples - 0.5) * (o.shutter / 360 / 24) : 0;
          gl.bindFramebuffer(gl.FRAMEBUFFER, finest ? stage : layer.fbo);
          gl.viewport(0, 0, W, H);
          gl.clearColor(0, 0, 0, 0);
          gl.clearDepth(1);
          gl.depthMask(true);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          if (finest) { gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); }
          dough.use({ ...shared, nodes: nodeTex, lag: lead + moment, puff, tint, tiles, tilesSize: [tiles.width, tiles.height], sheen: o.sheen });
          gl.bindVertexArray(mesh.vao);
          gl.drawElementsInstanced(gl.TRIANGLES, rim, gl.UNSIGNED_INT, 0, 2);
          gl.drawElementsInstanced(gl.TRIANGLES, mesh.count - rim, gl.UNSIGNED_INT, rim * 4, 1);
          gl.bindVertexArray(null);
          if (live && !smeared) {
            gl.depthMask(false);
            g.blend('over');
            powder.use(shared);
            g.draw(dustMesh, undefined, live);
            g.blend('off');
            gl.depthMask(true);
          }
          gl.disable(gl.DEPTH_TEST);
          if (finest) {
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
            gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, layer.fbo);
            gl.blitFramebuffer(bx, by, bx + bw, by + bh, bx, by, bx + bw, by + bh, gl.COLOR_BUFFER_BIT, gl.NEAREST);
          }
          if (samples > 1) {
            g.begin(sum, null);
            g.blend('add');
            copy.use({ src: layer, weight: 1 / samples });
            g.draw();
            g.blend('off');
          }
        }
        // The floor does not move, so it is drawn once and the blurred letters are laid over it.
        g.begin(target as Target, null);
        g.blend('over');
        if (smeared) smear.use({ ...shared, src: layer, drift: drift[0], open: o.shutter / 360 / 24, taps: quality > 0.8 ? 12 : quality > 0.4 ? 8 : 5 });
        else copy.use({ src: samples > 1 ? sum : layer, weight: 1 });
        g.draw();
        // Flour and fingertip have speeds of their own.
        if (smeared && live) { powder.use(shared); g.draw(dustMesh, undefined, live); }
        g.blend('off');
        gl.disable(gl.SCISSOR_TEST);
      });
    },
    dispose: () => g.dispose(),
  };

  /** Demo finger: x, y, scale, opacity. Null when it is not there, or when somebody else plays. */
  function fingertip(t: number, clock: number): number[] | null {
    const { touches } = host.input;
    if (!pinch || !touches.length || touches.some((q) => q.over && q.t <= clock)) return null;
    const { keys } = host.score.tracks.pull;
    const a = keys[0].t, z = keys[keys.length - 1].t;
    const seen = smooth(a - 0.28, a - 0.08, t) * (1 - smooth(z + 0.05, z + 0.25, t));
    if (seen <= 0) return null;
    const p = at(host.score, 'pull', t);
    const down = smooth(a - 0.06, a + 0.06, t) * (1 - smooth(z - 0.02, z + 0.06, t));
    return [pinch.x + pinch.dx * p, pinch.y + pinch.dy * p, 1.35 - 0.35 * down, seen * (0.35 + 0.45 * down)];
  }
}

const mochi = define({
  id: 'mochi',
  params,
  score,
  mount,
  demo,
  poster: 0.97,
  ratio: 0.5625,
  interactive: 'press',
  touch: 'pan-y',
  settle: 3,
  say: (o) => o.text,
});

export type MochiOptions = NonNullable<Parameters<typeof mochi>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { mochi };
