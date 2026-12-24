/**
 * 改稿  Redline
 * 給原稿與定稿兩句話，紅筆當場改給你看，鉛字再重排。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@900&family=Iansui&display=swap">
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { redline } from './redline';
 *   const piece = redline('#stage', {
 *     before: '先交稿，再改稿。', after: '先改稿，再交稿。', note: '每次都這樣',
 *   });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 redline.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={redline} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.6:1。
 * 字體　`font` 和 `hand` 只寫字重與字體名稱，不寫字級。字體要由頁面載入，沒載入就用系統字體。
 * 環境　只用 Canvas 2D 與 DOM，不需要 WebGL。
 * 無障礙　系統開了「減少動態效果」時不自動播放，停在代表畫面；程式呼叫 play() 仍然會播。
 *
 * 方法　play() pause() replay() seek(秒) set({ 選項 }) destroy()　seek(秒, true) 會立刻畫完才返回
 * 讀取　time duration playing score failed why　rate 可寫　await piece.ready 等到字體與第一格就緒
 * 事件　piece.on('end', fn) 會傳回取消用的函式：ready play pause tick loop end take change fail recover
 * 輸出　ghost(秒) 取一格，capture({ width, height, fps }, 每格呼叫) 逐格輸出
 * 時間　傳 score: { tracks: { 軌道: { keys: [{ t: 秒, v: 值, e: 曲線 }] } } } 改節奏；曲線是 [x1, y1, x2, y2]、{ spring: [次數, 阻尼] }、'linear' 或 'hold'
 * 軌道　pen 校對、hand 鉛筆進出、clear 收去筆跡、reflow 重排、drop 補字落位、ink 上墨、light 窗光、pull 抽換校樣
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 標題是真的 DOM 文字，選取複製得到定稿；報讀器只會唸一次定稿。
 * · 改動三到五處、全句 30 字以內最好看；差異太大時會整行劃掉重寫。
 * · 手寫字體只用來取骨架，任何楷體、硬筆體都可以換上。
 * · 紙色設為透明，就能疊在自己的版面上。
 *
 * 選項
 *   before       '靈感來了，題標自然就寫出來。'  文字，最多 120 字         原稿：中文逐字比對，英文逐詞比對
 *   after        '死線來了，標題就寫得出來。'  文字，最多 120 字         定稿：校對符號由兩句的差異決定
 *   note         '今晚截稿！'          文字，最多 24 字          藍筆批注：一開始就在紙上的旁注，留空則沒有
 *   slug         '標題_最終版_真的最終_v7　三校'  文字，最多 60 字          頁眉：印在裁切線外的檔名與校次
 *   font         字重與字體名稱                                  標題字體
 *                '900 "Noto Serif TC", "Songti TC", "PMingLiU", serif'
 *   hand         字重與字體名稱                                  手寫字體：只取骨架，實際筆畫由鉛筆重畫
 *                '"Iansui", "Klee One", "Kaiti TC", "BiauKai", "DFKai-SB", cursive'
 *   pencil       '#e3311b'             顏色                      紅筆顏色
 *   ink          '#121417'             顏色                      油墨顏色
 *   paper        '#eceff0'             顏色或 'transparent'      紙色：透明時不畫紙與裁切線
 *   size         1                     0.4–1 ×                   字級：1 = 放到版面容得下的最大
 *   align        'left'                left | center | right     對齊
 *   neat         0.62                  0–1                       工整度：0 = 火氣很大的主編，1 = 有耐心的校對
 *   pressure     0.6                   0–1                       下筆力道：越重，線越粗、紙紋越淺
 *   showPencil   true                  true | false              顯示鉛筆
 *   blue         '#2a5fb4'             顏色                      藍筆顏色
 *
 * 每件作品都有的選項
 *   speed        1                     0.1–3 ×                   速度：播放速率，不影響曲線形狀
 *   loop         false                 true | false              循環：播完後從頭再來
 *   rest         0.6                   0–4 秒                    循環間隔：每次循環之間停多久
 *   exit         false                 true | false              含退場：關閉時停在完成畫面，適合標題；開啟時會演完退場
 *   trigger      'visible'             visible | hover | click | manual  觸發方式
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

/* ========================================================================= pieces/redline/diff */

/** What an editor would do about one difference. Ranges count graphemes, spaces left out. */
interface RedlineEdit {
  kind: 'delete' | 'insert' | 'replace' | 'swap';
  /** Range in the first text; for a swap, the first of the two blocks. */
  b0: number;
  b1: number;
  /** Range in the second text (what gets written in). */
  a0: number;
  a1: number;
  /** Swap only: the second block, in the first text. Between b1 and c0 stands whatever stays put. */
  c0: number;
  c1: number;
}
interface RedlineDiff {
  before: string[];
  after: string[];
  edits: RedlineEdit[];
  /** Where each grapheme of the first text ends up in the second; -1 = deleted. */
  to: Int32Array;
  /** The corrected text with its spaces, for writing words by hand. */
  spaced: boolean[];
}

interface RedlineToken { s: string; from: number; to: number; weight: number; wide: boolean }
interface RedlineChange { b0: number; b1: number; a0: number; a1: number; swap?: [number, number, number, number] }

const redlineWordy = /[\p{L}\p{N}\p{M}'’\-]/u;
const redlineIsPunct = (s: string) => /^[\p{P}\p{S}]$/u.test(s);

/** Chinese is compared character by character, Latin word by word, punctuation on its own. */
function redlineTokens(chars: string[], gaps: boolean[]): RedlineToken[] {
  const out: RedlineToken[] = [];
  chars.forEach((ch, i) => {
    const last = out[out.length - 1];
    const wide = isCjk(ch);
    const wordy = !wide && redlineWordy.test(ch);
    if (wordy && last && !last.wide && !gaps[i] && redlineWordy.test(last.s)) {
      last.s += ch;
      last.to = i + 1;
      last.weight = Math.sqrt(last.to - last.from);
    } else out.push({ s: ch, from: i, to: i + 1, weight: wordy || (wide && !redlineIsPunct(ch)) ? 1 : 0.3, wide });
  });
  return out;
}

function redlineSplit(text: string): { chars: string[]; gaps: boolean[] } {
  const chars: string[] = [];
  const gaps: boolean[] = []; // a space stands before this grapheme
  let gap = false;
  for (const ch of graphemes(text)) {
    if (/^\s+$/.test(ch)) { gap = true; continue; }
    chars.push(ch);
    gaps.push(gap && ch !== '\n');
    gap = false;
  }
  return { chars, gaps };
}

/** Longest common subsequence that prefers unbroken runs, as changes between equal stretches. */
function redlineCompare(a: { s: string; weight: number }[], b: { s: string; weight: number }[]): RedlineChange[] {
  const n = a.length;
  const m = b.length;
  const W = m + 1;
  const hit = new Float64Array((n + 1) * W); // best score of a common run starting exactly here
  const best = new Float64Array((n + 1) * W);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const k = i * W + j;
      const d = k + W + 1;
      hit[k] = a[i].s === b[j].s ? a[i].weight + Math.max(best[d], hit[d] ? hit[d] + 0.35 : 0) : 0;
      best[k] = Math.max(hit[k], best[k + W], best[k + 1]);
    }
  }
  const out: RedlineChange[] = [];
  let i = 0;
  let j = 0;
  let open: RedlineChange | null = null;
  let run = false;
  while (i < n || j < m) {
    const k = i * W + j;
    if (i < n && j < m && hit[k] && (hit[k] >= best[k] || (run && hit[k] + 0.35 >= best[k]))) {
      open = null;
      run = true;
      i++;
      j++;
      continue;
    }
    run = false;
    if (!open) out.push((open = { b0: i, b1: i, a0: j, a1: j }));
    if (j >= m || (i < n && best[k + W] >= best[k + 1])) open.b1 = ++i;
    else open.a1 = ++j;
  }
  return out;
}

const redlineSame = (a: { s: string }[], a0: number, a1: number, b: { s: string }[], b0: number, b1: number) => {
  if (a1 - a0 !== b1 - b0) return false;
  for (let k = 0; k < a1 - a0; k++) if (a[a0 + k].s !== b[b0 + k].s) return false;
  return a1 > a0;
};

/**
 * Two blocks that traded places: one curved line instead of two corrections.
 * Tries every stretch of up to three neighbouring changes, first as a clean trade (A m B → B m A),
 * then with something extra deleted or added next to it.
 */
function redlineSwaps(a: RedlineToken[], b: RedlineToken[], list: RedlineChange[]): RedlineChange[] {
  const plain = (t: RedlineToken[], x: number, y: number) => t.slice(x, y).some((q) => q.weight >= 0.5);
  const find = (b0: number, b1: number, a0: number, a1: number): [number, number] | null => {
    const n = b1 - b0;
    if (n < 2 || n > 12 || a1 - a0 !== n) return null;
    for (let mid = 0; mid <= Math.min(5, n - 2); mid++) {
      for (let la = 1; la <= n - mid - 1; la++) {
        const lb = n - mid - la;
        if (la > 5 || lb > 5) continue;
        if (!redlineSame(a, b0, b0 + la, b, a1 - la, a1) || !redlineSame(a, b1 - lb, b1, b, a0, a0 + lb)) continue;
        if (mid && !redlineSame(a, b0 + la, b1 - lb, b, a0 + lb, a1 - la)) continue;
        if (plain(a, b0, b0 + la) && plain(a, b1 - lb, b1)) return [la, lb];
      }
    }
    return null;
  };
  for (const loose of [0, 4]) {
    for (let k = 0; k < list.length; k++) {
      for (let e = k; e < Math.min(list.length, k + 3); e++) {
        const w = { b0: list[k].b0, b1: list[e].b1, a0: list[k].a0, a1: list[e].a1 };
        if (list.slice(k, e + 1).some((c) => c.swap)) break;
        for (let extra = -loose; extra <= loose; extra++) {
          for (const front of extra ? [false, true] : [false]) {
            const d = Math.max(0, extra); // extra tokens deleted …
            const i = Math.max(0, -extra); // … or added
            const c = { b0: w.b0 + (front ? d : 0), b1: w.b1 - (front ? 0 : d), a0: w.a0 + (front ? i : 0), a1: w.a1 - (front ? 0 : i) };
            const hit = find(c.b0, c.b1, c.a0, c.a1);
            if (!hit) continue;
            const swap: RedlineChange = { ...c, swap: [c.b0, c.b0 + hit[0], c.b1 - hit[1], c.b1] };
            const rest: RedlineChange = front ? { b0: w.b0, b1: c.b0, a0: w.a0, a1: c.a0 } : { b0: c.b1, b1: w.b1, a0: c.a1, a1: w.a1 };
            const put = extra ? (front ? [rest, swap] : [swap, rest]) : [swap];
            return redlineSwaps(a, b, [...list.slice(0, k), ...put, ...list.slice(e + 1)]);
          }
        }
      }
    }
  }
  return list;
}

/** Nobody corrects 'A x B' one letter at a time: absorb a lone survivor between two rewrites. */
function redlineMerge(a: RedlineToken[], list: RedlineChange[]): RedlineChange[] {
  const out: RedlineChange[] = [];
  const bulk = (c: RedlineChange) => Math.max(c.b1 - c.b0, c.a1 - c.a0);
  for (const c of list) {
    const p = out[out.length - 1];
    if (p && !p.swap && !c.swap) {
      const kept = a.slice(p.b1, c.b0);
      const weight = kept.reduce((w, t) => w + t.weight, 0);
      const heavy = Math.min(bulk(p), bulk(c));
      const both = p.b1 > p.b0 && p.a1 > p.a0 && c.b1 > c.b0 && c.a1 > c.a0;
      if (weight <= 0.3 ? both : kept[0].wide ? kept.length === 1 && heavy >= 2 : kept.length === 1 && weight < 1.8 && heavy >= 2 && both) {
        p.b1 = c.b1;
        p.a1 = c.a1;
        continue;
      }
    }
    out.push({ ...c });
  }
  return out;
}

/** An editor corrects a sentence, not a chapter: more than this is cut off. */
const REDLINE_MAX = 120;
const redlineCrop = (s: string, max: number) => (s.length <= max ? s : graphemes(s).slice(0, max).join(''));

const redlineMemo: { key: string; diff: RedlineDiff | null } = { key: '', diff: null };

/** Compare two texts the way a copy editor would mark them. */
function redlineDiff(from: string, into: string): RedlineDiff {
  const key = `${from}\u0000${into}`;
  if (redlineMemo.diff && redlineMemo.key === key) return redlineMemo.diff;
  const x = redlineSplit(redlineCrop(from, REDLINE_MAX));
  const y = redlineSplit(redlineCrop(into, REDLINE_MAX));
  const a = redlineTokens(x.chars, x.gaps);
  const b = redlineTokens(y.chars, y.gaps);
  const list = redlineMerge(a, redlineSwaps(a, b, redlineCompare(a, b)));

  const to = new Int32Array(x.chars.length).fill(-1);
  const edits: RedlineEdit[] = [];
  const pair = (b0: number, b1: number, a0: number) => { for (let k = b0; k < b1; k++) to[k] = a0 + k - b0; };
  const startA = (k: number) => (k < a.length ? a[k].from : x.chars.length);
  const startB = (k: number) => (k < b.length ? b[k].from : y.chars.length);
  const add = (b0: number, b1: number, a0: number, a1: number, swap?: [number, number, number, number]) => {
    if (swap) {
      const [p0, p1, q0, q1] = swap;
      const lq = q1 - q0;
      const mid = q0 - p1;
      pair(q0, q1, a0);
      pair(p1, q0, a0 + lq);
      pair(p0, p1, a0 + lq + mid);
      edits.push({ kind: 'swap', b0: p0, b1: p1, a0, a1, c0: q0, c1: q1 });
      return;
    }
    edits.push({ kind: b0 === b1 ? 'insert' : a0 === a1 ? 'delete' : 'replace', b0, b1, a0, a1, c0: 0, c1: 0 });
  };

  let ib = 0;
  let ia = 0;
  for (const c of [...list, { b0: a.length, b1: a.length, a0: b.length, a1: b.length } as RedlineChange]) {
    pair(startA(ib), startA(c.b0), startB(ia)); // the equal stretch before it
    ib = c.b1;
    ia = c.a1;
    if (c.b0 === c.b1 && c.a0 === c.a1) continue;
    const b0 = startA(c.b0), b1 = startA(c.b1), a0 = startB(c.a0), a1 = startB(c.a1);
    if (c.swap) { add(b0, b1, a0, a1, c.swap.map(startA) as [number, number, number, number]); continue; }
    // One word for another, nearly the same: a typo. Fix the letters, not the word.
    const word = c.b1 - c.b0 === 1 && c.a1 - c.a0 === 1 && !a[c.b0].wide && b1 - b0 > 3 && a1 - a0 > 3;
    if (word) {
      const la = x.chars.slice(b0, b1).map((s, k) => ({ s, weight: 1, from: k, to: k + 1, wide: false }));
      const lb = y.chars.slice(a0, a1).map((s, k) => ({ s, weight: 1, from: k, to: k + 1, wide: false }));
      const inner = redlineSwaps(la, lb, redlineCompare(la, lb));
      const cost = inner.reduce((s, e) => s + (e.swap ? 1 : Math.max(e.b1 - e.b0, e.a1 - e.a0)), 0);
      if (inner.length === 1 && cost <= 2 && cost / la.length <= 0.34) {
        const e = inner[0];
        pair(b0, b0 + e.b0, a0);
        pair(b0 + e.b1, b1, a0 + e.a1);
        add(b0 + e.b0, b0 + e.b1, a0 + e.a0, a0 + e.a1, e.swap?.map((v) => v + b0) as [number, number, number, number] | undefined);
        continue;
      }
    }
    add(b0, b1, a0, a1);
  }
  const diff = { before: x.chars, after: y.chars, edits, to, spaced: y.gaps };
  redlineMemo.key = key;
  redlineMemo.diff = diff;
  return diff;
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

/* ======================================================================== pieces/redline/brush */

/** One pull of the pencil, sampled along its path. */
interface RedlineStroke {
  n: number;
  x: Float32Array;
  y: Float32Array;
  /** Half width in px and pressure 0..1 at each sample. */
  w: Float32Array;
  p: Float32Array;
  /** When the tip passes each sample, 0..1 of the stroke. */
  at: Float32Array;
  /** Natural length of the stroke and of the pause before it, in seconds. */
  dur: number;
  gap: number;
  /** Begin and end within its mark, 0..1. Filled in once the mark is complete. */
  from: number;
  to: number;
  /** Which handwritten glyph it belongs to; -1 for proof marks. */
  glyph: number;
}

interface RedlineHand {
  /** Stroke width in px. */
  width: number;
  /** 0..1 */
  pressure: number;
  /** 0 = furious, 1 = tidy. */
  neat: number;
  seed: number;
}

/** Centripetal Catmull–Rom through the points, as evenly spaced samples. */
function redlineCurve(pts: readonly number[], stride: number, step: number): { x: number[]; y: number[]; k: number[] } {
  const n = pts.length / stride;
  const P = (i: number): [number, number, number] => [pts[i * stride], pts[i * stride + 1], stride > 2 ? pts[i * stride + 2] : 1];
  const fx: number[] = [], fy: number[] = [], fk: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    const b = P(i), c = P(i + 1);
    const a = i ? P(i - 1) : [2 * b[0] - c[0], 2 * b[1] - c[1], b[2]];
    const d = i < n - 2 ? P(i + 2) : [2 * c[0] - b[0], 2 * c[1] - b[1], c[2]];
    const gap = (u: number[], v: number[]) => Math.max(1e-3, Math.sqrt(Math.hypot(u[0] - v[0], u[1] - v[1])));
    const ab = gap(a, b), bc = gap(b, c), cd = gap(c, d);
    const m = (j: 0 | 1) => {
      const m1 = bc * ((b[j] - a[j]) / ab - (c[j] - a[j]) / (ab + bc) + (c[j] - b[j]) / bc);
      const m2 = bc * ((c[j] - b[j]) / bc - (d[j] - b[j]) / (bc + cd) + (d[j] - c[j]) / cd);
      return [m1, m2];
    };
    const [x1, x2] = m(0), [y1, y2] = m(1);
    const parts = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step));
    for (let q = i ? 1 : 0; q <= parts; q++) {
      const u = q / parts, u2 = u * u, u3 = u2 * u;
      const h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = 3 * u2 - 2 * u3, h3 = u3 - u2;
      fx.push(h0 * b[0] + h1 * x1 + h2 * c[0] + h3 * x2);
      fy.push(h0 * b[1] + h1 * y1 + h2 * c[1] + h3 * y2);
      fk.push(b[2] + (c[2] - b[2]) * u);
    }
  }
  const x = [fx[0]], y = [fy[0]], k = [fk[0]];
  let left = step;
  for (let i = 1; i < fx.length; i++) {
    let dx = fx[i] - fx[i - 1], dy = fy[i] - fy[i - 1];
    let len = Math.hypot(dx, dy);
    let px = fx[i - 1], py = fy[i - 1];
    while (len >= left) {
      const u = left / len;
      px += dx * u;
      py += dy * u;
      x.push(px);
      y.push(py);
      k.push(fk[i]);
      dx = fx[i] - px;
      dy = fy[i] - py;
      len -= left;
      left = step;
    }
    left -= len;
  }
  x.push(fx[fx.length - 1]);
  y.push(fy[fy.length - 1]);
  k.push(fk[fk.length - 1]);
  return { x, y, k };
}

/**
 * Draw the path the way a hand does: slow at both ends and in the bends, fast in between, lighter
 * where it is fast, with a tremor that belongs to time and not to distance.
 */
function redlineStroke(pts: readonly number[], hand: RedlineHand, o: {
  stride?: 2 | 3;
  /** Pause before it, seconds. */
  gap?: number;
  /** 0 = stops dead, 1 = leaves the paper while still moving. */
  flick?: number;
  /** Weight of this stroke, 1 = normal. */
  weight?: number;
  /** Pace, 1 = normal. */
  haste?: number;
  glyph?: number;
  /** Size of what is being drawn, px: sets the pace, since hands take about as long for big shapes as for small. */
  scale: number;
}): RedlineStroke {
  const { stride = 2, gap = 0.05, flick = 0.3, weight = 1, haste = 1, glyph = -1, scale } = o;
  const step = Math.max(0.9, hand.width * 0.3);
  const c = redlineCurve(pts, stride, step);
  const n = c.x.length;
  const x = Float32Array.from(c.x), y = Float32Array.from(c.y);
  const at = new Float32Array(n), w = new Float32Array(n), p = new Float32Array(n);
  const length = step * (n - 1);
  const speed = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const s = i / Math.max(1, n - 1);
    const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3);
    const ux = x[i] - x[a], uy = y[i] - y[a], vx = x[b] - x[i], vy = y[b] - y[i];
    const bend = i > 2 && i < n - 3 ? Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy)) / (3 * step) : 0;
    const free = (0.02 + s) ** 0.6 * (0.02 + flick * 0.5 + 1 - s) ** 0.6; // minimum-jerk speed, seen along the path
    speed[i] = free / (1 + (bend * scale * 0.12) ** 0.7);
    if (i) { sum += 2 / (speed[i] + speed[i - 1]); at[i] = sum; }
  }
  let top = 0;
  for (let i = 0; i < n; i++) { at[i] = sum ? at[i] / sum : i ? 1 : 0; top = Math.max(top, speed[i]); }
  const dur = (0.055 + 0.13 * (length / scale) ** 0.62) / haste;
  const loose = 1 - hand.neat;
  const shake = hand.width * (0.05 + 0.16 * loose);
  for (let i = 0; i < n; i++) {
    const time = at[i] * dur * 11 + hand.seed * 7.31;
    x[i] += noise1(time, hand.seed) * shake;
    y[i] += noise1(time, hand.seed + 0.5) * shake;
    const s = i / Math.max(1, n - 1);
    const fast = speed[i] / top;
    const land = 0.5 + 0.5 * smooth(0, Math.min(0.5, (hand.width * 1.3) / Math.max(1, length)), s);
    const lift = 1 - flick * 0.85 * smooth(1 - Math.min(0.55, (hand.width * 7) / Math.max(1, length)), 1, s);
    const breath = 1 + noise1(s * length * 0.035 / Math.max(1, hand.width * 0.2) + 9, hand.seed + 0.2) * 0.13;
    p[i] = clamp((0.5 + 0.5 * hand.pressure) * weight * land * lift * breath * (1.12 - 0.28 * fast));
    w[i] = hand.width * 0.5 * c.k[i] * (0.52 + 0.62 * p[i]) * (0.35 + 0.65 * lift);
  }
  return { n, x, y, w, p, at, dur, gap, from: 0, to: 1, glyph };
}

/** Index (with fraction) of the sample the tip has reached at progress u. */
function redlineReach(s: RedlineStroke, u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return s.n - 1;
  let lo = 0, hi = s.n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (s.at[mid] <= u) lo = mid; else hi = mid; }
  return lo + (u - s.at[lo]) / Math.max(1e-6, s.at[hi] - s.at[lo]);
}

const REDLINE_LEVELS = 9;
const REDLINE_TILE = 256;
let redlineToothMap: Float32Array | null = null;

/** Paper tooth: height of every point of the sheet, ranked 0..1, tiling. Peaks take wax first. */
function redlineTooth(): { data: Float32Array; size: number } {
  const N = REDLINE_TILE;
  if (!redlineToothMap) {
    const r = stream(20);
    const raw = new Float32Array(N * N);
    for (let i = 0; i < raw.length; i++) raw[i] = r();
    const blur = (src: Float32Array, k: number[]) => {
      const mid = new Float32Array(N * N), out = new Float32Array(N * N);
      const h = (k.length - 1) / 2;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let q = -h; q <= h; q++) s += src[y * N + ((x + q + N) % N)] * k[q + h]; mid[y * N + x] = s; }
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (let q = -h; q <= h; q++) s += mid[((y + q + N) % N) * N + x] * k[q + h]; out[y * N + x] = s; }
      return out;
    };
    const norm = (a: Float32Array) => { let m = 0, v = 0; for (const q of a) m += q / a.length; for (const q of a) v += (q - m) ** 2 / a.length; const d = Math.sqrt(v); return a.map((q) => (q - m) / d); };
    const fine = norm(blur(raw, [0.25, 0.5, 0.25]));
    const felt = norm(blur(raw, [0.06, 0.12, 0.2, 0.24, 0.2, 0.12, 0.06]));
    const sum = fine.map((v, i) => v * 0.7 + felt[i] * 0.75);
    // Rank instead of raw height, so "coverage 0.4" really covers 40% of the sheet.
    const order = Array.from(sum.keys()).sort((a, b) => sum[b] - sum[a]);
    redlineToothMap = new Float32Array(N * N);
    order.forEach((i, k) => { redlineToothMap![i] = k / order.length; });
  }
  return { data: redlineToothMap, size: N };
}

/** Where wax sticks at each amount of pressure (white), and where it piles up (black): the same for every colour. */
let redlineMoulds: { lit: HTMLCanvasElement; deep: HTMLCanvasElement }[] | null = null;
function redlineMould() {
  if (redlineMoulds) return redlineMoulds;
  const { data, size } = redlineTooth();
  const picture = (tone: number, alpha: (height: number) => number) => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    const img = ctx.createImageData(size, size);
    const px = new Uint32Array(img.data.buffer);
    for (let i = 0; i < px.length; i++) px[i] = (Math.round(255 * alpha(data[i])) << 24) | tone;
    ctx.putImageData(img, 0, 0);
    return c;
  };
  redlineMoulds = Array.from({ length: REDLINE_LEVELS }, (_, l) => {
    const cover = 0.1 + (0.88 * l) / (REDLINE_LEVELS - 1);
    return {
      lit: picture(0xffffff, (h) => 0.94 * clamp((cover - h) / 0.2 + 0.5)), // 1 on the peaks, 0 in the valleys
      deep: picture(0, (h) => 0.12 * clamp((cover - h) * 1.4)), // a little darker and glossier
    };
  });
  return redlineMoulds;
}

/** A coloured pencil: one tooth texture per amount of pressure, fixed to the paper. */
class RedlineWax {
  readonly color: string;
  private tiles: HTMLCanvasElement[];
  private fills = new WeakMap<CanvasRenderingContext2D, CanvasPattern[]>();
  constructor(color: string) {
    this.color = color;
    this.tiles = redlineMould().map(({ lit, deep }) => {
      const c = document.createElement('canvas');
      c.width = c.height = lit.width;
      const ctx = c.getContext('2d', { willReadFrequently: true })!; // kept in main memory: used by CPU and GPU canvases
      ctx.drawImage(lit, 0, 0);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.globalCompositeOperation = 'source-atop';
      ctx.drawImage(deep, 0, 0);
      return c;
    });
  }
  /** Tooth size in px per texel; the pattern stays put on the paper whatever the stroke does. */
  patterns(ctx: CanvasRenderingContext2D, grain: number): CanvasPattern[] {
    let f = this.fills.get(ctx);
    if (!f) this.fills.set(ctx, (f = this.tiles.map((t) => ctx.createPattern(t, 'repeat')!)));
    for (const p of f) p.setTransform({ a: grain, b: 0, c: 0, d: grain, e: 0, f: 0 });
    return f;
  }
}

/** Lay down part of a stroke. `fade` takes wax off again, valleys first. */
function redlineInk(ctx: CanvasRenderingContext2D, s: RedlineStroke, wax: RedlineWax, grain: number, o: { from?: number; to?: number; fade?: number; rich?: boolean } = {}) {
  const { from = 0, to = s.n - 1, fade = 0, rich = true } = o;
  if (to - from < 0.01 || fade >= 1) return;
  const pat = wax.patterns(ctx, grain);
  // Runs of similar pressure share one shape and one texture. Runs end now and then so that a
  // stroke crossing itself builds up like wax does.
  const longest = 26;
  let i = Math.floor(from);
  const end = Math.ceil(to);
  const level = (k: number) => clamp(s.p[k]) * (REDLINE_LEVELS - 1) * (1 - fade);
  while (i < end) {
    const l = Math.round(level(i));
    let j = i + 1;
    while (j < end && j - i < longest && Math.abs(level(j) - l) < 1.1) j++;
    const a = Math.max(from, i), b = Math.min(to, j);
    const first = i === Math.floor(from), last = j >= end;
    const layer = (k: number, off: number, fill: string | CanvasPattern, alpha: number) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = fill;
      ctx.beginPath();
      redlineRibbon(ctx, s, a, b, k, off, first, last);
      ctx.fill();
    };
    if (rich) layer(1.12, 0, pat[clamp(l - 3, 0, REDLINE_LEVELS - 1)], 1);
    layer(0.86, 0.06, pat[clamp(l, 0, REDLINE_LEVELS - 1)], 1);
    if (rich) layer(0.46, 0.16, pat[clamp(l + 1, 0, REDLINE_LEVELS - 1)], 0.8);
    layer(0.8, 0, wax.color, 0.34 * clamp(s.p[i]) * (1 - fade));
    i = j;
  }
  ctx.globalAlpha = 1;
}

function redlineRibbon(ctx: CanvasRenderingContext2D, s: RedlineStroke, a: number, b: number, k: number, off: number, capA: boolean, capB: boolean) {
  const lo = Math.floor(a), hi = Math.ceil(b);
  const point = (i: number) => {
    const q = clamp(i, a, b);
    const m = Math.min(s.n - 2, Math.floor(q));
    const f = q - m;
    return [s.x[m] + (s.x[m + 1] - s.x[m]) * f, s.y[m] + (s.y[m + 1] - s.y[m]) * f, s.w[m] + (s.w[m + 1] - s.w[m]) * f];
  };
  const side: number[] = [];
  let ex = 0, ey = 0, er = 0, en = 0;
  for (let i = lo; i <= hi; i++) {
    const [x, y, w] = point(i);
    const p = Math.max(0, i - 1), q = Math.min(s.n - 1, i + 1);
    let nx = -(s.y[q] - s.y[p]), ny = s.x[q] - s.x[p];
    const l = Math.hypot(nx, ny) || 1;
    nx /= l;
    ny /= l;
    const r = w * k;
    const cx = x + w * off, cy = y + w * off;
    if (i === lo) {
      if (capA) ctx.arc(cx, cy, r, Math.atan2(ny, nx), Math.atan2(-ny, -nx));
      else { ctx.moveTo(cx + nx * r, cy + ny * r); ctx.lineTo(cx - nx * r, cy - ny * r); }
    } else ctx.lineTo(cx - nx * r, cy - ny * r);
    side.push(cx + nx * r, cy + ny * r);
    ex = cx; ey = cy; er = r; en = Math.atan2(ny, nx);
  }
  if (capB) ctx.arc(ex, ey, er, en + Math.PI, en);
  for (let i = side.length - 2; i >= 0; i -= 2) ctx.lineTo(side[i], side[i + 1]);
  ctx.closePath();
}

/** Small personal irregularity, the same every time for the same seed. */
const redlineJit = (seed: number, k: number) => hash(seed, k, 3.7) * 2 - 1;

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

/* ========================================================================= pieces/redline/hand */

/**
 * Handwriting without stroke data. A glyph of a pen-like font is thinned to its centre line, the
 * line is cut and joined into strokes the way a hand would make them, and the strokes are put in
 * writing order. What comes out is a set of paths for the pencil to follow, not a picture of a font.
 */
interface RedlineGlyph {
  /** Each stroke as x, y, thickness, … in em, baseline at 0. Thickness is relative to the glyph's mean. */
  strokes: number[][];
  /** Advance width in em. */
  w: number;
}

const REDLINE_EM = 84; // raster size used for thinning
const redlineGlyphs = new Map<string, RedlineGlyph>();

type RedlineNode = { x: number; y: number; end: boolean; dot?: boolean }; // dot: nothing else is attached
type RedlineEdge = { a: number; b: number; pts: number[]; dead?: boolean }; // pts: x, y pairs

/** Guo–Hall thinning, in place: what is left is one pixel wide and still connected. */
function redlineThin(m: Uint8Array, w: number, h: number) {
  const kill: number[] = [];
  let pass = 0;
  let idle = 0;
  while (idle < 2 && pass < 200) {
    kill.length = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (!m[i]) continue;
        const p2 = m[i - w], p3 = m[i - w + 1], p4 = m[i + 1], p5 = m[i + w + 1], p6 = m[i + w], p7 = m[i + w - 1], p8 = m[i - 1], p9 = m[i - w - 1];
        const c = ((p2 ^ 1) & (p3 | p4)) + ((p4 ^ 1) & (p5 | p6)) + ((p6 ^ 1) & (p7 | p8)) + ((p8 ^ 1) & (p9 | p2));
        if (c !== 1) continue;
        const n = Math.min((p9 | p2) + (p3 | p4) + (p5 | p6) + (p7 | p8), (p2 | p3) + (p4 | p5) + (p6 | p7) + (p8 | p9));
        if (n < 2 || n > 3) continue;
        const e = pass % 2 ? (p6 | p7 | (p9 ^ 1)) & p8 : (p2 | p3 | (p5 ^ 1)) & p4; // alternate sides
        if (!e) kill.push(i);
      }
    }
    for (const i of kill) m[i] = 0;
    idle = kill.length ? 0 : idle + 1;
    pass++;
  }
}

function redlineGraph(m: Uint8Array, w: number, thick: (x: number, y: number) => number) {
  const around = [-w, 1, w, -1, -w + 1, w + 1, w - 1, -w - 1];
  const lit: number[] = [];
  for (let i = 0; i < m.length; i++) if (m[i]) lit.push(i);
  const degree = (i: number) => around.reduce((n, d) => n + m[i + d], 0);
  const nodes: RedlineNode[] = [];
  const at = new Map<number, number>(); // pixel → node
  for (const i of lit) {
    if (at.has(i)) continue;
    const d = degree(i);
    if (d === 2) continue;
    const id = nodes.length;
    if (d <= 1) { nodes.push({ x: i % w, y: (i / w) | 0, end: true, dot: d === 0 }); at.set(i, id); continue; }
    // A crossing is often several touching pixels: treat the cluster as one node.
    const group = [i];
    at.set(i, id);
    for (let k = 0; k < group.length; k++) for (const o of around) { const q = group[k] + o; if (m[q] && !at.has(q) && degree(q) > 2) { at.set(q, id); group.push(q); } }
    nodes.push({ x: group.reduce((s, q) => s + (q % w), 0) / group.length, y: group.reduce((s, q) => s + ((q / w) | 0), 0) / group.length, end: false });
  }
  const seen = new Uint8Array(m.length);
  const edges: RedlineEdge[] = [];
  const walk = (from: number, first: number, home: number): RedlineEdge => {
    const pts: number[] = [];
    let prev = from;
    let i = first;
    for (;;) {
      const n = at.get(i);
      if (n !== undefined) return { a: home, b: n, pts };
      seen[i] = 1;
      pts.push(i % w, (i / w) | 0);
      let next = -1;
      for (const o of around) {
        const q = i + o;
        if (!m[q] || q === prev || seen[q]) continue;
        const hit = at.get(q);
        if (hit !== undefined && hit === home && pts.length <= 2) continue;
        next = q;
        if (hit !== undefined) break;
        if (Math.abs(o) === 1 || Math.abs(o) === w) break;
      }
      if (next < 0) return { a: home, b: -1, pts };
      prev = i;
      i = next;
    }
  };
  for (const [i, id] of at) {
    for (const o of around) {
      const q = i + o;
      if (!m[q] || seen[q] || at.get(q) === id) continue;
      if (at.has(q)) { if (at.get(q)! > id) edges.push({ a: id, b: at.get(q)!, pts: [] }); continue; }
      edges.push(walk(i, q, id));
    }
  }
  for (const i of lit) if (!seen[i] && !at.has(i)) edges.push({ ...walk(-1, i, -1), a: -1 }); // plain rings

  // Two T-junctions a stroke's width apart are really one crossing.
  for (const e of edges) {
    if (e.a < 0 || e.b < 0 || e.a === e.b) continue;
    const p = nodes[e.a], q = nodes[e.b];
    if (p.end || q.end || e.pts.length / 2 > thick(p.x, p.y) * 0.9) continue;
    e.dead = true;
    p.x = (p.x + q.x) / 2;
    p.y = (p.y + q.y) / 2;
    const [keep, drop] = [e.a, e.b];
    for (const f of edges) { if (f.a === drop) f.a = keep; if (f.b === drop) f.b = keep; }
  }
  // Two or three pixels on their own are a dot as well.
  for (const e of edges) if (!e.dead && e.a >= 0 && e.b >= 0 && nodes[e.a].end && nodes[e.b].end && e.pts.length <= 6) { e.dead = true; nodes[e.a].dot = true; }
  // Whiskers that thinning leaves on thick corners.
  const count = (n: number) => edges.reduce((s, e) => s + (e.dead ? 0 : +(e.a === n) + +(e.b === n)), 0);
  for (const e of edges) {
    if (e.dead || e.a < 0 || e.b < 0) continue;
    const tip = nodes[e.a].end ? e.a : nodes[e.b].end ? e.b : -1;
    const root = tip === e.a ? e.b : e.a;
    if (tip < 0 || nodes[root].end) continue;
    if (e.pts.length / 2 < thick(nodes[root].x, nodes[root].y) * 0.75 && count(root) > 2) e.dead = true;
  }
  return { nodes, edges: edges.filter((e) => !e.dead && (e.pts.length > 2 || e.a !== e.b)) };
}

/** Join edges that run straight through a crossing. */
function redlineChains(nodes: RedlineNode[], edges: RedlineEdge[]): { pts: number[]; ring: boolean }[] {
  type End = { e: number; side: 0 | 1 };
  const full = edges.map((e) => {
    const pts = e.pts.slice();
    if (e.a >= 0) pts.unshift(nodes[e.a].x, nodes[e.a].y);
    if (e.b >= 0) pts.push(nodes[e.b].x, nodes[e.b].y);
    return pts;
  });
  const dir = ({ e, side }: End): [number, number] => {
    const p = full[e];
    const n = p.length / 2;
    const k = Math.min(n - 1, 9);
    const i = side ? n - 1 : 0;
    const j = side ? n - 1 - k : k;
    const dx = p[j * 2] - p[i * 2], dy = p[j * 2 + 1] - p[i * 2 + 1];
    const l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
  };
  const link = new Map<string, End>();
  const key = (q: End) => `${q.e}:${q.side}`;
  nodes.forEach((_, n) => {
    const ends: End[] = [];
    edges.forEach((e, k) => { if (e.a === n) ends.push({ e: k, side: 0 }); if (e.b === n) ends.push({ e: k, side: 1 }); });
    const pairs: [number, End, End][] = [];
    for (let i = 0; i < ends.length; i++) {
      for (let j = i + 1; j < ends.length; j++) {
        const p = dir(ends[i]), q = dir(ends[j]);
        pairs.push([p[0] * q[0] + p[1] * q[1], ends[i], ends[j]]);
      }
    }
    pairs.sort((p, q) => p[0] - q[0]);
    for (const [dot, p, q] of pairs) {
      if (dot > (ends.length === 2 ? 0.6 : -0.72) || link.has(key(p)) || link.has(key(q))) continue;
      link.set(key(p), q);
      link.set(key(q), p);
    }
  });
  const used = new Uint8Array(edges.length);
  const out: { pts: number[]; ring: boolean }[] = [];
  const follow = (start: End) => {
    const pts: number[] = [];
    let cur = start;
    let ring = false;
    for (;;) {
      if (used[cur.e]) { ring = true; break; }
      used[cur.e] = 1;
      const p = full[cur.e];
      const n = p.length / 2;
      for (let k = pts.length ? 1 : 0; k < n; k++) { const i = cur.side ? n - 1 - k : k; pts.push(p[i * 2], p[i * 2 + 1]); }
      const next = link.get(`${cur.e}:${1 - cur.side}`);
      if (!next) break;
      cur = next;
    }
    out.push({ pts, ring });
  };
  edges.forEach((_, e) => { for (const side of [0, 1] as const) if (!used[e] && !link.has(`${e}:${side}`)) follow({ e, side }); });
  edges.forEach((e, k) => {
    if (used[k]) return;
    follow({ e: k, side: 0 });
    if (e.a < 0) out[out.length - 1].ring = true;
  });
  return out;
}

const redlineReverse = (p: number[]) => { const q: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) q.push(p[i], p[i + 1]); return q; };

function redlineSmooth(p: number[], ring: boolean, sigma: number): number[] {
  const n = p.length / 2;
  const r = Math.ceil(sigma * 2.5);
  const out = new Array<number>(p.length);
  for (let i = 0; i < n; i++) {
    // Shrink the window near the ends so strokes keep their length.
    const reach = ring ? r : Math.min(r, i, n - 1 - i);
    let x = 0, y = 0, s = 0;
    for (let k = -reach; k <= reach; k++) {
      const j = ring ? (i + k + n * 4) % n : i + k;
      const w = Math.exp((-k * k) / (2 * sigma * sigma));
      x += p[j * 2] * w;
      y += p[j * 2 + 1] * w;
      s += w;
    }
    out[i * 2] = x / s;
    out[i * 2 + 1] = y / s;
  }
  return out;
}

/** Cut where a Chinese stroke would end, and turn every piece the way it is written: right and down. */
function redlineCut(c: { pts: number[]; ring: boolean }): number[][] {
  let p = redlineSmooth(c.pts, c.ring, 1.6);
  let n = p.length / 2;
  const span = 6;
  if (n < span * 2 + 2) {
    const dx = p[n * 2 - 2] - p[0], dy = p[n * 2 - 1] - p[1];
    return [dx * 0.6 + dy < 0 ? redlineReverse(p) : p];
  }
  if (c.ring) {
    // Open the ring at its top left corner.
    let best = 0;
    for (let i = 1; i < n; i++) if (p[i * 2] + p[i * 2 + 1] < p[best * 2] + p[best * 2 + 1]) best = i;
    p = [...p.slice(best * 2), ...p.slice(0, best * 2 + 2)];
    n = p.length / 2;
  }
  const turn = (i: number) => {
    const a = Math.max(0, i - span), b = Math.min(n - 1, i + span);
    const ux = p[i * 2] - p[a * 2], uy = p[i * 2 + 1] - p[a * 2 + 1], vx = p[b * 2] - p[i * 2], vy = p[b * 2 + 1] - p[i * 2 + 1];
    return Math.abs(Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy));
  };
  const cuts = [0];
  for (let i = span; i < n - span; i++) {
    const t = turn(i);
    if (t < 1) continue;
    let peak = i;
    for (let k = i; k < Math.min(n - span, i + span * 2); k++) if (turn(k) > turn(peak)) peak = k;
    cuts.push(peak);
    i = peak + span;
  }
  cuts.push(n - 1);
  const parts = cuts.slice(1).map((b, k) => p.slice(cuts[k] * 2, b * 2 + 2)).filter((q) => q.length > 4);
  const kind = (q: number[]) => {
    const dx = q[q.length - 2] - q[0], dy = q[q.length - 1] - q[1];
    return { flip: dx * 0.6 + dy < 0, flat: Math.abs(dx) > Math.abs(dy) * 1.6, size: Math.hypot(dx, dy), dx, dy };
  };
  const out: number[][] = [];
  const forward = (list: number[][]) => {
    let cur: number[] | null = null;
    let was = kind(p);
    for (const q of list) {
      const k = kind(q);
      const hook = cur && k.size < 0.2 * REDLINE_EM && k.size < was.size; // 鉤: a short last flick may go anywhere
      if (cur && !k.flip && was.flat !== k.flat) cur.push(...q.slice(2));
      else if (cur && hook && !was.flip) cur.push(...q.slice(2));
      else { cur = k.flip ? null : q.slice(); out.push(k.flip ? redlineReverse(q) : cur!); }
      was = k;
    }
  };
  // Walk the chain in whichever direction agrees with more of its length.
  const against = parts.reduce((s, q) => s + (kind(q).flip ? 1 : -1) * kind(q).size, 0) > 0;
  forward(against ? parts.map(redlineReverse).reverse() : parts);
  return out;
}

/** Left part before right part, top before bottom, and inside a part roughly from the top left. */
function redlineOrder(list: number[][]): number[][] {
  type Item = { p: number[]; x0: number; x1: number; y0: number; y1: number };
  const items: Item[] = list.map((p) => {
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]); }
    return { p, x0, x1, y0, y1 };
  });
  const cut = (set: Item[], lo: 'x0' | 'y0', hi: 'x1' | 'y1'): [Item[], Item[]] | null => {
    const s = set.slice().sort((a, b) => a[lo] - b[lo]);
    let edge = s[0][hi];
    for (let i = 1; i < s.length; i++) {
      if (s[i][lo] > edge + (lo === 'x0' ? 1 : -1.5)) return [s.slice(0, i), s.slice(i)];
      edge = Math.max(edge, s[i][hi]);
    }
    return null;
  };
  const sort = (set: Item[]): Item[] => {
    if (set.length < 2) return set;
    const c = cut(set, 'x0', 'x1') ?? cut(set, 'y0', 'y1');
    if (c) return [...sort(c[0]), ...sort(c[1])];
    return set.sort((a, b) => a.p[1] + a.p[0] * 0.35 + (a.y0 + a.y1) * 0.3 - (b.p[1] + b.p[0] * 0.35 + (b.y0 + b.y1) * 0.3));
  };
  return sort(items).map((q) => q.p);
}

/** Strokes for one grapheme in a pen-like font. */
function redlineGlyph(ch: string, font: string): RedlineGlyph {
  const id = `${font}\u0000${ch}`;
  const known = redlineGlyphs.get(id);
  if (known) return known;
  const r = rasterize(ch, font, REDLINE_EM, 3);
  const { width: w, height: h, data } = r;
  const field = distanceField(r);
  const thick = (x: number, y: number) => Math.max(1, -2 * field[clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)]);
  const picture = /\p{Extended_Pictographic}/u.test(ch);
  let paths: number[][];
  if (picture) {
    // An emoji has no centre line worth following; an editor would draw round it.
    paths = trace(r, 0.8).filter((o) => Math.abs(o.area) > 60).slice(0, 8).map((o) => [...o.points, o.points[0], o.points[1]]);
  } else {
    const m = new Uint8Array(w * h);
    for (let i = 0; i < m.length; i++) m[i] = data[i] > 115 ? 1 : 0;
    redlineThin(m, w, h);
    const g = redlineGraph(m, w, thick);
    const chains = redlineChains(g.nodes, g.edges);
    // A dot thins down to a point: give it a short press of the pencil.
    g.nodes.forEach((q) => { if (q.dot) chains.push({ pts: [-0.3, -0.3, 0, 0.05, 0.25, 0.4].map((v, i) => (i % 2 ? q.y : q.x) + v * thick(q.x, q.y)), ring: false }); });
    const cjk = isCjk(ch);
    paths = chains.flatMap((c) => {
      if (cjk) return redlineCut(c);
      let p = redlineSmooth(c.pts, c.ring, 1.8);
      const n = p.length;
      if (c.ring) {
        // Letters like o start near the top right and go round to the left.
        let best = 0;
        for (let i = 0; i < n; i += 2) if (p[i + 1] - p[i] * 0.5 < p[best + 1] - p[best] * 0.5) best = i;
        p = [...p.slice(best), ...p.slice(0, best + 2)];
        let area = 0;
        for (let i = 0; i < p.length - 2; i += 2) area += p[i] * p[i + 3] - p[i + 2] * p[i + 1];
        return [area > 0 ? redlineReverse(p) : p];
      }
      return [(p[n - 2] - p[0]) * 0.35 + (p[n - 1] - p[1]) < 0 ? redlineReverse(p) : p];
    });
    paths = redlineOrder(paths.filter((p) => p.length > 4));
  }
  let mean = 0;
  let total = 0;
  for (const p of paths) for (let i = 0; i < p.length; i += 2) { mean += thick(p[i], p[i + 1]); total++; }
  mean = mean / Math.max(1, total) || 1;
  const strokes = paths.map((p) => {
    // Every few pixels is enough: the brush draws a smooth curve through the points.
    const n = p.length / 2;
    const step = picture ? 1 : Math.max(1, Math.min(6, (n - 1) / 2));
    const out: number[] = [];
    for (let k = 0; ; k += step) {
      const i = Math.min(n - 1, Math.round(k));
      out.push((p[i * 2] + 0.5 - r.ox) / REDLINE_EM, (p[i * 2 + 1] + 0.5 - r.oy) / REDLINE_EM, picture ? 1 : clamp(thick(p[i * 2], p[i * 2 + 1]) / mean, 0.5, 1.6));
      if (i === n - 1) break;
    }
    return out;
  });
  const made = { strokes, w: measurer(font, 100).measureText(ch).width / 100 };
  redlineGlyphs.set(id, made);
  return made;
}

/** Glyphs are measured from the font: forget them when a web font arrives. */
const redlineForget = () => redlineGlyphs.clear();

/* ======================================================================== pieces/redline/marks */

interface RedlinePace {
  /** Seconds each correction spends on its proof mark, and on the words written in. */
  mark: number[];
  write: number[];
}

const REDLINE_ANGRY = 0.35; // below this the editor crosses things out more than once

/** How long an editor needs: judged from the text alone, so the score can be written first. */
function redlinePace(d: RedlineDiff, neat: number): RedlinePace {
  const mark = d.edits.map((e) => {
    if (e.kind === 'swap') return e.c0 > e.b1 ? 1.05 : 0.6;
    if (e.kind === 'insert') return 0.26;
    return Math.min(2.4, neat < REDLINE_ANGRY ? 0.34 + (e.b1 - e.b0) * 0.072 : 0.34 + (e.b1 - e.b0) * 0.055);
  });
  const write = d.edits.map((e) => (e.kind === 'swap' ? 0 : d.after.slice(e.a0, e.a1).reduce((t, ch) => t + (redlineIsPunct(ch) ? 0.16 : isCjk(ch) ? 0.46 : 0.18), e.a1 > e.a0 ? 0.08 : 0)));
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const m = sum(mark), w = sum(write);
  // A long rewrite is written faster, though never crossed out faster than an arm can swing;
  // with a single small thing to fix, the editor takes the time to do it well.
  const slow = m + w > 0 && m + w < 1.7 ? Math.min(1.9, 1.7 / (m + w)) : 1;
  const rush = w > 0 ? clamp((4.4 - m) / w, 0.3, 1) : 1;
  return { mark: mark.map((v) => v * slow), write: write.map((v) => v * slow * rush) };
}

/** A handwritten glyph on the proof, and the place in the corrected text it is meant for. */
interface RedlineNoteGlyph { a: number; x: number; y: number; size: number; turn: number }
interface RedlineMark { strokes: RedlineStroke[]; notes: RedlineNoteGlyph[] }

/** What may not begin a line, or a piece of a handwritten line. */
const REDLINE_NOT_FIRST = /^[、。，．・：；？！）〕］｝〉》」』】’”…‥—～ー々!),.:;?\]}%]$/;
const REDLINE_DOT = /^[，、。．；：]$/;

interface RedlineSpace {
  /** Em of the headline and the block's place on the stage. */
  S: number;
  x: number;
  y: number;
  /** Notes may use this much width. */
  left: number;
  right: number;
  hand: RedlineHand;
  handFont: string;
  pace: RedlinePace;
}

/** Put a mark's strokes on one clock, 0..1. */
function redlineSeal(strokes: RedlineStroke[]): RedlineStroke[] {
  let t = 0;
  strokes.forEach((s, i) => { if (i) t += s.gap; s.from = t; t += s.dur; s.to = t; });
  for (const s of strokes) { s.from /= t || 1; s.to /= t || 1; }
  return strokes;
}

/** Write a run of text by hand, starting at x on baseline y. */
function redlineWrite(chars: string[], spaced: boolean[], x: number, y: number, size: number, hand: RedlineHand, font: string, first = 0) {
  const strokes: RedlineStroke[] = [];
  const notes: RedlineNoteGlyph[] = [];
  const loose = 1 - hand.neat;
  let pen = x;
  chars.forEach((ch, k) => {
    if (k && spaced[k]) pen += size * 0.3;
    const g = redlineGlyph(ch, font);
    const seed = hand.seed * 13 + (first + k) * 5.3;
    const J = (n: number) => redlineJit(seed, n);
    const wide = isCjk(ch);
    // No two glyphs sit, lean or measure quite the same.
    const s = size * (1 + J(1) * (0.03 + 0.09 * loose));
    const lean = -0.06 + J(2) * (0.03 + 0.09 * loose);
    const turn = -0.035 + J(3) * (0.02 + 0.07 * loose);
    const by = y + J(4) * size * (0.02 + 0.07 * loose);
    const cos = Math.cos(turn), sin = Math.sin(turn);
    const mid = wide ? 0.38 : 0.25;
    // Small marks get lost beside big characters: a hand makes them larger, and sets them mid-cell as in Taiwan.
    let dot: { x: number; y: number; k: number } | null = null;
    if (REDLINE_DOT.test(ch) && g.strokes.length) {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const q of g.strokes) for (let i = 0; i < q.length; i += 3) { x0 = Math.min(x0, q[i]); x1 = Math.max(x1, q[i]); y0 = Math.min(y0, q[i + 1]); y1 = Math.max(y1, q[i + 1]); }
      dot = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, k: clamp(0.34 / Math.max(0.05, x1 - x0, y1 - y0), 1, 2.4) };
    }
    let last: number[] | null = null;
    g.strokes.forEach((q, n) => {
      const pts: number[] = [];
      const count = q.length / 3;
      const bow = redlineJit(seed + n, 5) * (0.008 + 0.024 * loose);
      const ox = redlineJit(seed + n, 6) * (0.006 + 0.02 * loose), oy = redlineJit(seed + n, 7) * (0.006 + 0.02 * loose);
      const grow = 1.02 + redlineJit(seed + n, 8) * (0.02 + 0.06 * loose);
      const ax = q[0], ay = q[1], bx = q[q.length - 3], bnd = q[q.length - 2];
      const l = Math.hypot(bx - ax, bnd - ay) || 1;
      for (let i = 0; i < count; i++) {
        const u = i / Math.max(1, count - 1);
        // Straight strokes bow a little, and run slightly past where the font would stop.
        const arc = Math.sin(Math.PI * u) * bow;
        let gx = ax + (q[i * 3] - ax) * grow + ox - ((bnd - ay) / l) * arc;
        let gy = ay + (q[i * 3 + 1] - ay) * grow + oy + ((bx - ax) / l) * arc;
        if (dot) { gx = g.w / 2 + (gx - dot.x) * dot.k; gy = -0.3 + (gy - dot.y) * dot.k; }
        const lx = (gx - g.w / 2 - (gy + mid) * lean) * s, ly = (gy + mid) * s;
        pts.push(pen + (g.w * s) / 2 + lx * cos - ly * sin, by - mid * s + lx * sin + ly * cos, 0.72 + 0.28 * q[i * 3 + 2]);
      }
      const down = pts[pts.length - 2] - pts[1] > Math.abs(pts[pts.length - 3] - pts[0]) * 0.4;
      const end = Math.hypot(pts[pts.length - 3] - pts[0], pts[pts.length - 2] - pts[1]) / s;
      if (last && loose > 0.25) {
        // A quick hand does not always lift the pencil: a faint hairline joins two strokes.
        const dx = pts[0] - last[0], dy = pts[1] - last[1];
        const far = Math.hypot(dx, dy) / s;
        if (far > 0.04 && far < 0.42 && redlineJit(seed + n, 9) < loose * 1.7 - 1) {
          strokes.push(redlineStroke([last[0], last[1], (last[0] + pts[0]) / 2 + dy * 0.12, (last[1] + pts[1]) / 2 - dx * 0.12, pts[0], pts[1]], { ...hand, width: hand.width * 0.5, seed: seed + n }, { gap: 0, flick: 0.1, weight: 0.36, haste: 2, scale: s, glyph: notes.length }));
        }
      }
      strokes.push(redlineStroke(pts, { ...hand, seed: seed + n }, { stride: 3, gap: n ? 0.035 : 0.07, flick: down && end > 0.3 ? 0.75 : 0.25, scale: s, glyph: notes.length }));
      last = pts.slice(-3);
    });
    notes.push({ a: first + k, x: pen, y: by, size: s, turn });
    pen += g.w * s * (wide ? 0.94 : 0.97);
  });
  return { strokes, notes, width: pen - x };
}

const redlineWidth = (chars: string[], spaced: boolean[], size: number, font: string) =>
  chars.reduce((w, ch, k) => w + redlineGlyph(ch, font).w * size * (isCjk(ch) ? 0.94 : 0.97) + (k && spaced[k] ? size * 0.3 : 0), 0);

interface RedlineSpan { line: number; x0: number; x1: number; y: number; wide: boolean }

function redlineSpans(block: TextBlock, from: number, to: number, sp: RedlineSpace): RedlineSpan[] {
  const out: RedlineSpan[] = [];
  for (const g of block.glyphs.slice(from, to)) {
    const last = out[out.length - 1];
    if (last && last.line === g.line) { last.x1 = sp.x + g.x + g.w; last.wide ||= g.cjk; }
    else out.push({ line: g.line, x0: sp.x + g.x, x1: sp.x + g.x + g.w, y: sp.y + g.y, wide: g.cjk });
  }
  return out;
}

/** Turn every correction into pencil strokes on the first text. */
function redlineMarks(d: RedlineDiff, block: TextBlock, sp: RedlineSpace): RedlineMark[] {
  const { S, hand } = sp;
  const loose = 1 - hand.neat;
  const angry = hand.neat < REDLINE_ANGRY;
  const marks: RedlineMark[] = d.edits.map(() => ({ strokes: [], notes: [] }));

  /* 1. Where the written words go: above their place, pushed apart when they would touch. */
  interface Slip { edit: number; line: number; chars: string[]; spaced: boolean[]; first: number; at: number; y: number; w: number; x: number; size: number; ring: boolean }
  const slips: Slip[] = [];
  const anchors = new Map<number, { x: number; y: number; wide: boolean; line: number }>();
  d.edits.forEach((e, k) => {
    if (e.kind === 'swap' || e.kind === 'delete') return;
    const chars = d.after.slice(e.a0, e.a1);
    const spaced = d.spaced.slice(e.a0, e.a1);
    const ring = chars.length === 1 && redlineIsPunct(chars[0]);
    const size = S * (isCjk(chars[0]) ? 0.66 : 0.64) * (ring ? 1.15 : 1) * (d.before.length ? 1 : 1.3);
    let spans: RedlineSpan[];
    if (e.kind === 'insert') {
      const prev: Glyph | undefined = block.glyphs[e.b0 - 1];
      const next: Glyph | undefined = block.glyphs[e.b0];
      const near = next && (!prev || prev.line !== next.line || d.edits.some((q) => q.b1 === e.b0)) ? next : (prev ?? next);
      const x = !near ? (block.lines[0]?.x ?? 0) : near === next ? next.x - S * 0.02 : next && next.line === prev!.line ? (prev!.x + prev!.w + next.x) / 2 : prev!.x + prev!.w + S * 0.04;
      const y = near ? near.y : S * 0.9;
      const at = { x: sp.x + x, y: sp.y + y, wide: near ? near.cjk : isCjk(chars[0]), line: near ? near.line : 0 };
      anchors.set(k, at);
      spans = [{ line: at.line, x0: at.x, x1: at.x, y: at.y, wide: at.wide }];
    } else spans = redlineSpans(block, e.b0, e.b1, sp);
    // A rewrite too long for one line goes above as many of the crossed-out lines as it needs, in proportion.
    const whole = redlineWidth(chars, spaced, size, sp.handFont);
    const widest = spans.reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a));
    const lines = Math.min(spans.length, Math.ceil(whole / ((sp.right - sp.left) * 0.85)));
    const use = lines > 1 ? spans.slice(0, lines) : [widest];
    const total = use.reduce((s, q) => s + q.x1 - q.x0, 0);
    let from = 0;
    use.forEach((q, n) => {
      let to = n === use.length - 1 ? chars.length : Math.round(((from / chars.length) + (q.x1 - q.x0) / total) * chars.length);
      if (to < chars.length) {
        // Best right after a comma; never inside a word, never with a comma at the front.
        for (const k of [0, 1, -1, 2, -2]) if (to + k > from && to + k <= chars.length && redlineIsPunct(chars[to + k - 1])) { to += k; break; }
        while (to < chars.length && to > from && ((!isCjk(chars[to]) && !spaced[to]) || REDLINE_NOT_FIRST.test(chars[to]))) to++;
      }
      if (to <= from) return;
      const part = chars.slice(from, to), gaps = spaced.slice(from, to);
      slips.push({ edit: k, line: q.line, chars: part, spaced: gaps, first: e.a0 + from, at: (q.x0 + q.x1) / 2, y: d.before.length ? q.y - S * (q.wide ? 1.0 : 0.86) : q.y, w: redlineWidth(part, gaps, size, sp.handFont), x: 0, size, ring });
      from = to;
    });
  });
  for (const line of new Set(slips.map((s) => s.line))) {
    const row = slips.filter((s) => s.line === line).sort((a, b) => a.at - b.at);
    const gap = S * 0.22;
    const room = sp.right - sp.left;
    const need = row.reduce((w, s) => w + s.w, 0) + gap * (row.length - 1);
    const squeeze = Math.min(1, room / Math.max(1, need));
    for (const s of row) { s.size *= squeeze; s.w *= squeeze; s.x = s.at - s.w / 2; }
    for (let i = 0; i < row.length; i++) row[i].x = Math.max(row[i].x, i ? row[i - 1].x + row[i - 1].w + gap * squeeze : sp.left);
    for (let i = row.length - 1; i >= 0; i--) row[i].x = Math.min(row[i].x, (i < row.length - 1 ? row[i + 1].x - gap * squeeze : sp.right) - row[i].w);
  }

  /* 2. The marks themselves. */
  d.edits.forEach((e, k) => {
    const out = marks[k].strokes;
    const J = (n: number, by = 1) => redlineJit(hand.seed * 3.1 + k * 17, n) * by * (0.35 + loose);
    const tool = { ...hand, seed: hand.seed + k * 2.7 };
    const pull = (pts: number[], o: { gap?: number; flick?: number; weight?: number; haste?: number } = {}, thin = 1) =>
      out.push(redlineStroke(pts, { ...tool, width: tool.width * thin, seed: tool.seed + out.length * 1.3 }, { scale: S, ...o }));

    if (e.kind === 'delete' || e.kind === 'replace') {
      const spans = redlineSpans(block, e.b0, e.b1, sp);
      spans.forEach((q, n) => {
        const y = q.y - S * (q.wide ? 0.37 : 0.25);
        const l = q.x0 - S * 0.07 + J(1 + n, S * 0.05), r = q.x1 + S * 0.05 + J(5 + n, S * 0.05);
        const tilt = -S * 0.035 + J(9 + n, S * 0.05);
        const m = (l + r) / 2;
        const w = r - l;
        if (angry) {
          // Back and forth without lifting: every pass takes its own way, so the type still shows between them.
          const passes = w > S * 4 ? 3 : w > S * 1.6 ? 4 : 5;
          const tall = S * (q.wide ? 0.3 : 0.2);
          const swing = [0.7, -0.75, 0.25, -1.15, 1.05, -0.2];
          const pts: number[] = [];
          for (let i = 0; i <= passes; i++) {
            const right = i % 2 === 1;
            const v = y + tall * (swing[i] + J(24 + i, 0.45));
            pts.push((right ? r : l) + (right ? 1 : -1) * S * (0.03 + 0.24 * Math.abs(J(28 + i))), v);
            if (i < passes) {
              const next = y + tall * swing[i + 1];
              pts.push(m + (right ? 1 : -1) * w * (0.1 + J(20 + i, 0.12)), mix(v, next, 0.4) + J(34 + i, S * 0.1));
            }
          }
          pull(pts, { flick: 0.9, weight: 0.86, gap: 0.08 }, 0.66);
          return;
        }
        const pts = [l, y + J(12, S * 0.03) - tilt, l + w * 0.3, y + S * 0.018 + J(13, S * 0.02), m + w * 0.12, y - S * 0.012 + tilt * 0.4, r, y + tilt];
        if (e.kind === 'delete' && n === spans.length - 1) {
          // The dele: the line runs on into a loop, "take this out".
          pts.push(r + S * 0.13, y + tilt - S * 0.09, r + S * 0.17, y + tilt - S * 0.26, r + S * 0.07, y + tilt - S * 0.33, r + S * 0.0, y + tilt - S * 0.22, r + S * 0.06, y + tilt - S * 0.06, r + S * 0.24, y + tilt + S * 0.07);
        }
        pull(pts, { flick: 0.85, gap: 0.1, haste: 1.15 });
      });
    }

    if (e.kind === 'swap') {
      const A = redlineSpans(block, e.b0, e.b1, sp), B = redlineSpans(block, e.c0, e.c1, sp);
      const a = A[0], b = B[0];
      const top = a.y - S * (a.wide ? 0.93 : 0.72), foot = a.y + S * (a.wide ? 0.13 : 0.14), mid = (top + foot) / 2;
      const letters = !a.wide && a.x1 - a.x0 < S * 0.8 && b.x1 - b.x0 < S * 0.8;
      if (A.length === 1 && B.length === 1 && a.line === b.line && e.c0 === e.b1) {
        // Neighbours: over the first, down between them, under the second.
        const g = (a.x1 + b.x0) / 2, aw = a.x1 - a.x0, bw = b.x1 - b.x0;
        const up = letters ? S * 0.08 : 0;
        const pts = [a.x0 - S * 0.04 + J(1, S * 0.03), mid + S * 0.12, a.x0 + aw * 0.1, top + S * 0.06 - up, a.x0 + aw * 0.5, top - S * 0.05 - up + J(2, S * 0.03), g - S * 0.06, top + S * 0.14, g, mid, g + S * 0.06, foot - S * 0.14, b.x0 + bw * 0.5, foot + S * 0.05 + up + J(3, S * 0.03), b.x1 - bw * 0.08, foot - S * 0.06 + up, b.x1 + S * 0.08, mid + S * 0.06 + J(4, S * 0.04)];
        pull(pts, { flick: 0.7, haste: 0.8 });
        if (angry) pull(pts.map((v, i) => v + redlineJit(tool.seed, i) * S * 0.035), { flick: 0.9, haste: 1.4, gap: 0.05 });
      } else {
        // Apart: ring both and join them with a two-way arrow.
        const ring = (q: RedlineSpan, n: number) => pull(redlineRing((q.x0 + q.x1) / 2, q.y - S * (q.wide ? 0.37 : 0.27), (q.x1 - q.x0) / 2 + S * 0.09, S * (q.wide ? 0.58 : 0.46), loose, tool.seed + n), { flick: 0.7, gap: 0.09, haste: 1.1 });
        ring(a, 1);
        ring(b, 2);
        const ax = (a.x0 + a.x1) / 2, bx = (b.x0 + b.x1) / 2;
        const barb = (x: number, y: number, dx: number, dy: number) => {
          // An arrowhead at x, y whose shaft comes from the direction dx, dy.
          const l = Math.hypot(dx, dy) || 1;
          const c = (dx / l) * S * 0.2, q = (dy / l) * S * 0.2;
          pull([x + c * 0.85 - q * 0.6, y + q * 0.85 + c * 0.6, x, y, x + c * 0.85 + q * 0.6, y + q * 0.85 - c * 0.6], { gap: 0.06, haste: 1.4, flick: 0.5 }, 0.9);
        };
        if (a.line === b.line) {
          const y = a.y - S * (a.wide ? 0.97 : 0.76), high = y - S * 0.36;
          pull([ax + S * 0.05, y, ax + (bx - ax) * 0.25, high + S * 0.04, ax + (bx - ax) * 0.72, high, bx - S * 0.03, y], { flick: 0.2, gap: 0.1 });
          barb(ax + S * 0.05, y, S * 0.12, -S * 0.2);
          barb(bx - S * 0.03, y, -S * 0.12, -S * 0.2);
        } else {
          // On different lines: straight across the white between them.
          const y0 = a.y + S * 0.24, y1 = b.y - S * (b.wide ? 0.98 : 0.78);
          pull([ax, y0, (ax + bx) / 2 + S * 0.09, (y0 + y1) / 2, bx, y1], { flick: 0.2, gap: 0.1 });
          barb(ax, y0, bx - ax + S * 0.1, y1 - y0);
          barb(bx, y1, ax - bx + S * 0.1, y0 - y1);
        }
      }
    }

    if (e.kind === 'insert') {
      const q = anchors.get(k)!;
      const s = slips.find((v) => v.edit === k)!;
      if (d.before.length) {
        // A wedge driven between two letters, holding the new words up.
        const tip = q.y - S * (q.wide ? 0.6 : 0.42), top = s.y + S * 0.07;
        const reach = Math.min(S * 0.3, s.w * 0.5 + S * 0.06);
        pull([q.x - reach * 0.8 + J(1, S * 0.03), top - S * 0.02, q.x - reach * 0.3, (top + tip) / 2, q.x + J(2, S * 0.015), tip, q.x + reach * 0.35, (top + tip) / 2 - S * 0.03, q.x + reach + J(3, S * 0.05), top - S * 0.09], { flick: 0.8, haste: 0.9 });
      }
    }

    const crossed = out.length;
    for (const s of slips) {
      if (s.edit !== k) continue;
      const r = redlineWrite(s.chars, s.spaced, s.x, s.y, s.size, { ...tool, width: Math.max(1.5, hand.width * 0.62 * clamp(s.size / (S * 0.66), 0.45, 1)) }, sp.handFont, s.first);
      if (r.strokes.length && out.length) r.strokes[0].gap = 0.16; // the pencil comes up, the hand moves over
      const base = marks[k].notes.length;
      for (const q of r.strokes) q.glyph += base;
      out.push(...r.strokes);
      marks[k].notes.push(...r.notes);
      if (s.ring) pull(redlineRing(s.x + s.w / 2, s.y - s.size * 0.3, s.w * 0.5, s.size * 0.42, loose, tool.seed), { flick: 0.6, gap: 0.07, haste: 1.3 });
    }
    // Crossing out and writing each get the time the score has set aside for them.
    const fill = (list: RedlineStroke[], seconds: number) => {
      const own = list.reduce((t, q) => t + q.dur + q.gap, 0);
      for (const q of list) { q.dur *= seconds / own; q.gap *= seconds / own; }
    };
    fill(out.slice(0, crossed), sp.pace.mark[k]);
    fill(out.slice(crossed), sp.pace.write[k]);
    redlineSeal(out);
  });
  return marks;
}

/** A little more than once round, never quite meeting itself. */
function redlineRing(cx: number, cy: number, rx: number, ry: number, loose: number, seed: number): number[] {
  const pts: number[] = [];
  const start = -1.9 + redlineJit(seed, 1) * 0.3;
  const turns = 1.12 + 0.1 * loose;
  const steps = 13;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const a = start - u * turns * Math.PI * 2;
    const r = 1.05 - 0.1 * u + redlineJit(seed, 10 + i) * 0.03 * (0.4 + loose) + (u > 0.85 ? (u - 0.85) * 1.1 : 0);
    pts.push(cx + Math.cos(a) * rx * r, cy + Math.sin(a) * ry * r - Math.cos(a) * ry * 0.06);
  }
  return pts;
}

/** Done: a tick with a long tail. */
function redlineTick(x: number, y: number, size: number, hand: RedlineHand): RedlineStroke[] {
  return redlineSeal([redlineStroke([x, y - size * 0.3, x + size * 0.1, y - size * 0.16, x + size * 0.2, y, x + size * 0.4, y - size * 0.42, x + size * 0.68, y - size * 0.8, x + size * 1.02, y - size * 1.08], hand, { flick: 1, weight: 1.12, haste: 0.8, scale: size })]);
}

/* ====================================================================== pieces/redline/setting */

/**
 * Line breaks a typesetter would choose: never inside a word if it can be helped, gladly after a
 * comma, no lonely last letter, and closing punctuation may hang a little into the margin.
 */
const REDLINE_NOT_LAST = /^[（〔［｛〈《「『【‘“(\[{$]$/;
const REDLINE_HANG = 0.42; // share of a closing mark's em that may stick out

interface RedlineBreaks { text: string; cost: number; lines: number }

function redlineBreak(source: string, font: string, room: number): RedlineBreaks {
  let cost = 0;
  let lines = 0;
  const out = source.split('\n').map((para) => {
    // Measured at 100 px; `room` is the line width in em.
    const g = layoutText(para, { font, size: 100 }).glyphs;
    const n = g.length;
    if (!n) { lines++; return ''; }
    const gap = (i: number) => i > 0 && i < n && !(g[i].cjk && g[i - 1].cjk) && g[i].x - g[i - 1].x - g[i - 1].w > 8;
    const inside = new Uint8Array(n + 1); // a break here would split a word
    if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
      let i = 0;
      for (const w of new Intl.Segmenter('zh-Hant', { granularity: 'word' }).segment(g.map((q) => q.ch).join(''))) {
        let left = w.segment.length;
        for (let k = 0; left > 0 && i < n; k++) { if (k) inside[i] = 1; left -= g[i++].ch.length; }
      }
    }
    const legal = (i: number) => {
      const a = g[i - 1], b = g[i];
      if (REDLINE_NOT_FIRST.test(b.ch) || REDLINE_NOT_LAST.test(a.ch)) return false;
      return gap(i) || a.cjk || b.cjk;
    };
    const best = new Float64Array(n + 1).fill(Infinity);
    const from = new Int32Array(n + 1);
    const count = new Int32Array(n + 1);
    best[0] = 0;
    for (let j = 1; j <= n; j++) {
      if (j < n && !legal(j)) continue;
      const end = g[j - 1];
      const hang = end.cjk && redlineIsPunct(end.ch) ? REDLINE_HANG * end.w : 0;
      for (let i = 0; i < j; i++) {
        if (best[i] === Infinity) continue;
        const w = (end.x + end.w - g[i].x - hang) / 100;
        if (w > room + 0.01) continue;
        const slack = 1 - w / room;
        const last = j === n;
        let c = 1 + slack * slack * (last ? 0.35 : 1.1); // each line costs one
        if (last && i && j - i < 2) c += 0.8;
        if (!last) c += inside[j] && !gap(j) ? 0.9 : redlineIsPunct(end.ch) ? -0.35 : 0;
        if (best[i] + c < best[j]) { best[j] = best[i] + c; from[j] = i; count[j] = count[i] + 1; }
      }
    }
    if (best[n] === Infinity) { cost += 1e3; lines++; return para; }
    cost += best[n];
    lines += count[n];
    const cuts = new Set<number>();
    for (let j = from[n]; j > 0; j = from[j]) cuts.add(j);
    return g.map((q, i) => (cuts.has(i) ? '\n' : gap(i) ? ' ' : '') + q.ch).join('');
  });
  return { text: out.join('\n'), cost, lines };
}

interface RedlineBox {
  font: string;
  leading: number;
  width: number;
  height: number;
  max: number;
  scale: number;
  align: 'left' | 'center' | 'right';
}

/** One size for all these texts, as large as they fit but not at the price of ugly breaks. */
function redlineSize(texts: readonly string[], o: RedlineBox): { size: number; set: string[] } {
  const { font, leading, width, height } = o;
  const fit = Math.min(...texts.map((s) => fitText(s || '　', { font, leading }, { width, height, max: o.max }).size));
  let size = fit;
  let set = texts.map((s) => redlineBreak(s, font, width / fit));
  let top = -Infinity;
  for (let k = 1.1; k > 0.72; k -= 0.03) {
    const s = Math.min(o.max, fit * k);
    const tries = texts.map((q) => redlineBreak(q, font, width / s));
    if (tries.some((q) => q.cost > 900 || (q.lines - 1) * leading * s + s * 1.1 > height)) continue;
    const worth = k * 4.2 - tries.reduce((a, q) => a + q.cost - q.lines, 0);
    if (worth > top) { top = worth; size = s; set = tries; }
  }
  return { size, set: set.map((q) => q.text) };
}

/**
 * Set the two versions. They share a size, so that a small correction leaves the page as it was; a sentence
 * that came out much shorter is set again in a larger one, as a typesetter would to fill the sheet.
 */
function redlineSetting(before: string, after: string, o: RedlineBox): [TextBlock, TextBlock] {
  const { font, leading, width } = o;
  const both = redlineSize([before, after], o);
  const own = redlineSize([after], { ...o, max: Math.min(o.max, both.size * 1.6) });
  const large = after.trim() !== '' && own.size > both.size * 1.16;
  const scale = clamp(o.scale, 0.1, 1);
  const sizes = [both.size, large ? own.size : both.size].map((v) => Math.max(6, v * scale));
  const blocks = [both.set[0], large ? own.set[0] : both.set[1]].map((text, k) => {
    const b = layoutText(text, { font, size: sizes[k], leading, align: 'left' });
    for (const l of b.lines) {
      const end = b.glyphs[l.to - 1];
      const w = l.w - (end && end.cjk && redlineIsPunct(end.ch) ? REDLINE_HANG * end.w : 0);
      const dx = o.align === 'left' ? 0 : (width - w) * (o.align === 'center' ? 0.5 : 1);
      l.x += dx;
      for (let i = l.from; i < l.to; i++) b.glyphs[i].x += dx;
    }
    return b;
  }) as [TextBlock, TextBlock];
  // Each version stands in the middle of the sheet by itself: a sentence that got shorter does not stay up at the top.
  const tall = Math.max(...blocks.map((b) => b.height));
  for (const b of blocks) {
    const down = (tall - b.height) / 2;
    for (const l of b.lines) l.y += down;
    for (const g of b.glyphs) g.y += down;
  }
  return blocks;
}

/* ======================================================================= pieces/redline/pencil */

/**
 * The editor's pencil, seen from above: red one end, blue the other, sharpened by hand.
 * Painted once along the x axis with its tip at (pad, height / 2), then turned and moved as a picture.
 */
interface RedlinePencil { body: HTMLCanvasElement; shade: HTMLCanvasElement; scale: number; pad: number; long: number; wide: number }

const redlineTone = (css: string, k: number) => {
  const [r, g, b] = rgba(css);
  const f = (v: number) => Math.round(255 * (k < 0 ? v * (1 + k) : v + (1 - v) * k));
  return `rgb(${f(r)},${f(g)},${f(b)})`;
};

function redlinePencil(red: string, blue: string, thick: number, dpr: number): RedlinePencil {
  const wide = thick;
  const long = thick * 25;
  const pad = thick * 0.5;
  const make = (h: number) => {
    const c = document.createElement('canvas');
    c.width = Math.ceil((long + pad * 2) * dpr);
    c.height = Math.ceil(h * dpr);
    const ctx = c.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.translate(pad, h / 2);
    return { c, ctx };
  };
  const r = wide / 2;
  const cone = wide * 2.7; // sharpened length
  const lead = wide * 0.95;
  const { c: body, ctx } = make(wide * 2);
  const across = (stops: [number, string][]) => { const g = ctx.createLinearGradient(0, -r, 0, r); for (const [o, k] of stops) g.addColorStop(o, k); return g; };
  const at = (x: number) => (x / cone) * r;

  // wood
  ctx.beginPath();
  ctx.moveTo(lead * 0.7, -at(lead * 0.7));
  ctx.lineTo(cone * 1.12, -r);
  ctx.lineTo(cone * 1.12, r);
  ctx.lineTo(lead * 0.7, at(lead * 0.7));
  ctx.closePath();
  ctx.fillStyle = across([[0, '#e9cfa6'], [0.3, '#f0dab6'], [0.62, '#d3ae7d'], [1, '#93693f']]);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.lineWidth = Math.max(0.4, wide * 0.012);
  for (let i = 0; i < 9; i++) {
    const v = (i / 8) * 2 - 1;
    ctx.strokeStyle = i % 3 ? 'rgba(120,78,40,.13)' : 'rgba(120,78,40,.24)';
    ctx.beginPath();
    ctx.moveTo(0, v * r * 0.1);
    ctx.quadraticCurveTo(cone * 0.6, v * r * 0.55, cone * 1.15, v * r * 1.02 + Math.sin(i * 5) * r * 0.05);
    ctx.stroke();
  }
  ctx.restore();

  // lacquered barrel: three visible faces of a hexagon, with the scallops the sharpener leaves
  const edge = [-r, -r * 0.5, r * 0.5, r];
  const barrel = (from: number, to: number, paint: string, scallop: boolean) => {
    const tones = [0.2, -0.04, -0.42];
    for (let f = 0; f < 3; f++) {
      const [y0, y1] = [edge[f], edge[f + 1]];
      const dip = f === 1 ? wide * 0.34 : wide * 0.2;
      ctx.beginPath();
      ctx.moveTo(from, y0);
      if (scallop) ctx.quadraticCurveTo(from + dip * 1.7, (y0 + y1) / 2, from, y1);
      else ctx.lineTo(from, y1);
      ctx.lineTo(to, y1 + 0.2);
      ctx.lineTo(to, y0);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, y0, 0, y1);
      g.addColorStop(0, redlineTone(paint, tones[f] + 0.05));
      g.addColorStop(1, redlineTone(paint, tones[f] - 0.08));
      ctx.fillStyle = g;
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.fillRect(from + wide * 0.15, -r * 0.8, to - from - wide * 0.15, r * 0.1);
    ctx.fillStyle = 'rgba(255,255,255,.2)';
    ctx.fillRect(from + wide * 0.1, -r * 0.5, to - from - wide * 0.1, r * 0.05);
  };
  const joint = long * 0.5;
  barrel(cone * 0.94, joint, redlineTone(red, -0.12), true);
  barrel(joint, long, redlineTone(blue, -0.18), false);
  ctx.fillStyle = '#d9b667';
  ctx.fillRect(joint - wide * 0.09, -r, wide * 0.06, wide);
  ctx.fillRect(joint + wide * 0.04, -r, wide * 0.06, wide);
  ctx.font = `600 ${wide * 0.34}px Georgia, "Times New Roman", serif`;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(236,205,132,.95)';
  let x = cone * 1.75;
  for (const ch of 'REDLINE  No.7') { ctx.fillText(ch, x, wide * 0.02); x += ctx.measureText(ch).width + wide * 0.07; }

  // the lead itself, worn to a slant
  ctx.beginPath();
  ctx.moveTo(lead * 1.02, -at(lead));
  ctx.quadraticCurveTo(lead * 0.9, 0, lead * 1.02, at(lead));
  ctx.lineTo(wide * 0.1, r * 0.13);
  ctx.quadraticCurveTo(-wide * 0.02, r * 0.02, wide * 0.05, -r * 0.13);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, -r * 0.36, 0, r * 0.36);
  g.addColorStop(0, redlineTone(red, 0.28));
  g.addColorStop(0.45, red);
  g.addColorStop(1, redlineTone(red, -0.42));
  ctx.fillStyle = g;
  ctx.fill();

  // Shadow: sharp where the tip touches, softer and fainter as the barrel rises from the paper.
  const { c: shade, ctx: s } = make(wide * 5);
  const layers = 14;
  for (let k = 0; k < layers; k++) {
    const v = (k + 0.5) / layers; // from the core outwards
    s.beginPath();
    const half = (q: number) => Math.max(0, Math.min(r, at(q)) + (v * 2 - 1) * (wide * 0.03 + q * 0.085));
    const stops = 24;
    for (let i = 0; i <= stops; i++) { const q = (i / stops) ** 1.6 * long; s.lineTo(q, -half(q)); }
    for (let i = stops; i >= 0; i--) { const q = (i / stops) ** 1.6 * long; s.lineTo(q, half(q)); }
    s.closePath();
    s.fillStyle = `rgba(18,24,38,${1 / layers})`;
    s.fill();
  }
  s.globalCompositeOperation = 'destination-in';
  const f = s.createLinearGradient(0, 0, long, 0);
  f.addColorStop(0, 'rgba(0,0,0,.62)');
  f.addColorStop(0.12, 'rgba(0,0,0,.42)');
  f.addColorStop(0.5, 'rgba(0,0,0,.2)');
  f.addColorStop(1, 'rgba(0,0,0,.04)');
  s.fillStyle = f;
  s.fillRect(-pad, -wide * 2.5, long + pad * 2, wide * 5);
  return { body, shade, scale: dpr, pad, long, wide };
}

/* ============================================================================== pieces/redline */

/**
 * Redline: give it a sentence and its corrected version. It works out which proof marks an editor
 * would make, makes them with a coloured pencil, then resets the type.
 *
 * The headline is live DOM text with real <del> and <ins>; the pencil is drawn on a canvas above it.
 */
const params = {
  before: text('靈感來了，題標自然就寫出來。', '原稿', { multiline: true, max: REDLINE_MAX, hint: '中文逐字比對，英文逐詞比對' }),
  after: text('死線來了，標題就寫得出來。', '定稿', { multiline: true, max: REDLINE_MAX, hint: '校對符號由兩句的差異決定' }),
  note: text('今晚截稿！', '藍筆批注', { max: 24, hint: '一開始就在紙上的旁注，留空則沒有' }),
  slug: text('標題_最終版_真的最終_v7　三校', '頁眉', { max: 60, hint: '印在裁切線外的檔名與校次' }),
  font: font('900 "Noto Serif TC", "Songti TC", "PMingLiU", serif', '標題字體'),
  hand: font('"Iansui", "Klee One", "Kaiti TC", "BiauKai", "DFKai-SB", cursive', '手寫字體', { hint: '只取骨架，實際筆畫由鉛筆重畫' }),
  pencil: color('#e3311b', '紅筆顏色'),
  ink: color('#121417', '油墨顏色'),
  paper: color('#eceff0', '紙色', { clear: true, hint: '透明時不畫紙與裁切線' }),
  size: num(1, '字級', { min: 0.4, max: 1, unit: '×', hint: '1 = 放到版面容得下的最大' }),
  align: pick('left', '對齊', { left: '靠左', center: '置中', right: '靠右' }),
  neat: num(0.62, '工整度', { min: 0, max: 1, hint: '0 = 火氣很大的主編，1 = 有耐心的校對' }),
  pressure: num(0.6, '下筆力道', { min: 0, max: 1, hint: '越重，線越粗、紙紋越淺' }),
  showPencil: flag(true, '顯示鉛筆'),
  blue: color('#2a5fb4', '藍筆顏色', { hidden: true }),
};
type Options = Values<typeof params> & CommonOptions;

const REDLINE_LEADING = 1.74; // room between lines for a hand to write in

const REDLINE_PIVOT = [0.2, 1.3]; // the leaving sheet turns round this point, as a share of the stage

// Not `all: initial`: browsers write that out as four hundred properties on every letter.
const REDLINE_PLAIN = 'display:inline;position:static;float:none;margin:0;padding:0;border:0;min-width:0;max-width:none;min-height:0;max-height:none;box-sizing:content-box;background:none;box-shadow:none;opacity:1;filter:none;transition:none;animation:none;'
  + 'font:inherit;color:inherit;white-space:inherit;letter-spacing:inherit;word-spacing:inherit;text-transform:inherit;text-indent:0;text-align:left;text-decoration:none;vertical-align:baseline;';

const REDLINE_SPARE = 0.14; // the leaving sheet is larger than the stage by this much on every side

/** Timing. Each correction takes as long as its handwriting needs; everything after follows from that. */
function score(o: Options, n: number): Score {
  const d = redlineDiff(o.before, o.after);
  const E = d.edits.length;
  const pace = redlinePace(d, o.neat);
  const crowd = Math.min(1, 6 / Math.max(1, E)); // many corrections: shorter ways between them
  const pen: Key[] = [];
  let t = E ? 0.8 : 1.5;
  let thought = false;
  d.edits.forEach((e, k) => {
    if (k) {
      const writes = e.kind === 'insert' && !thought && k > 1; // stops to think, once
      thought ||= writes;
      t += (writes ? 0.54 : 0.31) * Math.max(0.4, crowd);
    }
    pen.push({ t, v: k, e: 'linear' }, { t: (t += pace.mark[k] + pace.write[k]), v: k + 1, e: 'hold' });
  });
  const done = t;
  const gone = E ? Math.max(done, 2.5) + 0.32 : 0; // a single quick correction stays up long enough to be seen
  const tick = E ? gone + 0.9 : t;
  pen.push({ t: tick, v: E, e: 'linear' }, { t: tick + 0.34, v: E + 1 });
  const hold = tick + 0.34 + 1.3;
  const drops = Math.max(1, d.edits.reduce((s, e) => s + (e.kind === 'swap' ? 0 : e.a1 - e.a0), 0));
  const rush = Math.min(1, 9 / Math.max(1, n)); // long sentences share the same second
  const fall = Math.min(0.07, 0.5 / drops);
  const presence: Key[] = [{ t: 0.05, v: 0, e: curves.settle }, { t: 0.75, v: 1, e: 'hold' }];
  if (E) presence.push({ t: done + 0.04, v: 1, e: [0.6, 0, 0.7, 0.6] }, { t: done + 0.5, v: 0, e: 'hold' }, { t: tick - 0.42, v: 0, e: [0.2, 0.7, 0.2, 1] }, { t: tick - 0.02, v: 1, e: 'hold' });
  presence.push({ t: tick + 0.42, v: 1, e: [0.6, 0, 0.8, 0.6] }, { t: tick + 0.95, v: 0 });
  return {
    tracks: {
      pen: { label: '校對', unit: '處', count: 1, keys: pen },
      hand: { label: '鉛筆進出', count: 1, keys: presence },
      clear: { label: '收去筆跡', each: Math.min(0.07, 0.4 / Math.max(1, E)), count: Math.max(1, E), keys: [{ t: gone, v: 0, e: [0.6, 0, 0.3, 1] }, { t: gone + 0.42, v: 1 }] },
      reflow: { label: '重排', unit: '字', each: 0.022 * rush, keys: [{ t: gone + 0.2, v: 0, e: { spring: [1, 0.62] } }, { t: gone + 1.2, v: 1 }] },
      drop: { label: '補字落位', unit: '字', each: fall, count: drops, keys: [{ t: gone + 0.05, v: 0, e: [0.45, -0.35, 0.75, 0.55] }, { t: gone + 0.5, v: 1.035, e: [0.3, 0, 0.4, 1] }, { t: gone + 0.68, v: 1 }] },
      ink: { label: '上墨', each: fall, count: drops, keys: [{ t: gone + 0.6, v: 0, e: [0.3, 0, 0.5, 1] }, { t: gone + 1.15, v: 1 }] },
      light: { label: '窗光', count: 1, keys: [{ t: 0, v: 0, e: 'linear' }, { t: hold, v: 1, e: curves.swing }, { t: hold + 1, v: 0 }] },
      pull: { label: '抽換校樣', count: 1, keys: [{ t: hold, v: 0, e: [0.5, 0, 0.6, 0.3] }, { t: hold + 0.16, v: -0.012, e: [0.62, 0, 0.5, 0.9] }, { t: hold + 0.82, v: 1 }] },
    },
    marks: E ? [{ t: 0.8, label: '下筆' }, { t: done, label: '改完' }, { t: gone + 0.5, label: '補字落定' }, { t: tick, label: '打勾' }] : [{ t: tick, label: '打勾' }],
    hold,
    end: hold + 0.95,
  };
}

/** First and last moment at which a rising track passes a value. */
function redlineWhen(keys: readonly Key[], v: number): [number, number] {
  let first = keys[keys.length - 1].t;
  let last = keys[0].t;
  for (const k of keys) { if (k.v >= v - 1e-6) { first = k.t; break; } }
  for (const k of keys) if (k.v <= v + 1e-6) last = k.t;
  return [first, Math.max(first, last)];
}

const redlineEase = (p: number) => { const q = clamp(p); return q * q * q * (q * (q * 6 - 15) + 10); };

/** One letter on the sheet. */
interface RedlineType {
  el: HTMLElement;
  /** Index in the first and second text, -1 where it does not appear. */
  b: number;
  a: number;
  /** Which correction removes it or sets it, -1 for letters that stay. */
  edit: number;
  /** Order among the letters that move, or among those written in. */
  rank: number;
  ch: string;
  wide: boolean;
  /** +1 / -1 for the two halves of a swap: one goes over, the other under. */
  pass: number;
  last: string;
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const fill: Partial<CSSStyleDeclaration> = { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%' };
  // Rules the page has for p, span, del, ins or canvas must not reach this type: everything starts from zero.
  const make = (style: Partial<CSSStyleDeclaration>, tag = 'div') => {
    const e = document.createElement(tag);
    e.style.cssText = REDLINE_PLAIN;
    Object.assign(e.style, style);
    return e;
  };

  // Two sheets: the one being corrected, and the next proof waiting underneath.
  const sheet = () => {
    const el = make({ ...fill, transformOrigin: `${REDLINE_PIVOT[0] * 100}% ${REDLINE_PIVOT[1] * 100}%` });
    const stock = make({ position: 'absolute', inset: `${-REDLINE_SPARE * 100}%` });
    const print = make({ ...fill, display: 'block', pointerEvents: 'none' }, 'canvas') as HTMLCanvasElement;
    const line = make({ position: 'absolute', left: '0', top: '0', margin: '0', padding: '0', whiteSpace: 'pre', width: 'max-content' }, 'p');
    el.append(stock, print, line);
    return { el, stock, print, line };
  };
  const under = sheet();
  const top = sheet();
  const waxLayer = host.canvas();
  waxLayer.style.pointerEvents = 'none';
  top.el.append(waxLayer);
  const light = make({ position: 'absolute', inset: '-30%', pointerEvents: 'none', mixBlendMode: 'multiply' });
  host.root.append(under.el, top.el, light);
  const toolLayer = host.canvas();
  toolLayer.style.pointerEvents = 'none';
  under.line.setAttribute('aria-hidden', 'true');
  under.line.style.userSelect = 'none';

  for (const c of [waxLayer, toolLayer]) c.style.maxWidth = c.style.maxHeight = 'none';

  const wctx = waxLayer.getContext('2d')!;
  const tctx = toolLayer.getContext('2d')!;
  const dry = document.createElement('canvas'); // strokes that are finished and lie still
  const dctx = dry.getContext('2d')!;
  const mist = document.createElement('canvas'); // where one colour of a blurred picture is added up
  const mctx = mist.getContext('2d')!;
  /** A small picture and its place on the sheet. */
  interface Sprite { art: HTMLCanvasElement; x: number; y: number; w: number; h: number }
  let note: Sprite | null = null;
  let tickArt: Sprite | null = null;
  let printed: '' | 'full' | 'bare' = ''; // what is on the upper sheet right now: everything, or bare paper while its print is a blur
  let dried = 0;
  let dryKey = '';

  let d: RedlineDiff = redlineDiff('', '');
  let A!: TextBlock;
  let B!: TextBlock;
  let S = 60;
  let grown = 1; // size of the corrected version, relative to S
  let seats: { x: number; y: number; w: number }[] = [];
  let margin = 18;
  let sheetDpr = 1; // both sheets are printed at this resolution, whatever the quality while playing
  let ox = 0;
  let oy = 0;
  let base = 0; // baseline inside a letter's box
  let grain = 0.5;
  let crowded = false; // the tick needs the corner where the blue note usually sits
  let types: RedlineType[] = [];
  let marks: RedlineMark[] = [];
  let queue: { s: RedlineStroke; mark: number }[] = [];
  let tick: RedlineStroke[] = [];
  let red!: RedlineWax;
  let blue!: RedlineWax;
  let tool: RedlinePencil | null = null;
  let toolKey = '';
  let version = 0;
  let rgbInk = '0,0,0';
  let rgbRed = '0,0,0';

  const bare = () => rgba(host.opts.paper)[3] < 0.02;

  /* ---- building ---- */
  function letter(ch: string, w: number, height: number, wide: boolean): HTMLElement {
    const el = make({
      display: 'inline-block', width: `${w.toFixed(2)}px`, marginRight: `${(-w).toFixed(2)}px`, height: `${height}px`,
      transformOrigin: `${(w / 2).toFixed(2)}px ${(base - S * (wide ? 0.37 : 0.25)).toFixed(2)}px`,
    }, 'span');
    el.textContent = ch;
    return el;
  }

  function set() {
    const o = host.opts;
    const height = Math.ceil(S * 1.5);
    const m = measurer(o.font, S).measureText('國x');
    base = (height - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
    for (const line of [top.line, under.line]) {
      line.replaceChildren();
      line.style.font = fontAt(o.font, S).replace(`${S}px `, `${S}px/${height}px `);
      line.style.fontKerning = 'none';
    }
    types = [];
    let written = 0;
    const put = (into: HTMLElement, b: number, a: number, edit: number) => {
      const g = b >= 0 ? B.glyphs[b] : A.glyphs[a];
      const el = letter(g.ch, b >= 0 ? g.w : seats[a].w, height, g.cjk);
      into.append(el);
      types.push({ el, b, a, edit, rank: b < 0 ? written++ : 0, ch: g.ch, wide: g.cjk, pass: 0, last: '' });
    };
    // Reading order is that of the corrected sentence, so selecting and copying gives clean text.
    const from = new Int32Array(d.after.length).fill(-1);
    d.to.forEach((a, b) => { if (a >= 0) from[a] = b; });
    const space = (into: HTMLElement) => { const s = make({ fontSize: '0' }, 'span'); s.textContent = ' '; into.append(s); };
    for (let a = 0; a <= d.after.length; a++) {
      const k = d.edits.findIndex((e) => e.a0 === a && e.kind !== 'swap');
      let end = a;
      d.edits.forEach((e, q) => {
        if (e.a0 !== a || e.kind === 'swap') return;
        if (e.b1 > e.b0) {
          const del = make({}, 'del');
          for (let b = e.b0; b < e.b1; b++) put(del, b, -1, q);
          top.line.append(del);
        }
        if (e.a1 > e.a0) {
          const ins = make({}, 'ins');
          for (let i = e.a0; i < e.a1; i++) { if (i && d.spaced[i]) space(ins); put(ins, -1, i, q); }
          top.line.append(ins);
          end = e.a1;
        }
      });
      if (k >= 0 && end > a) { a = end - 1; continue; }
      if (a < d.after.length) { if (a && d.spaced[a]) space(top.line); put(top.line, from[a], a, -1); }
    }
    let moved = 0;
    for (const q of types.filter((v) => v.a >= 0 && v.b >= 0).sort((p, r) => p.a - r.a)) {
      const p = B.glyphs[q.b], r = seats[q.a];
      q.rank = grown !== 1 || Math.hypot(p.x - r.x, p.y - r.y) > 0.5 || moved ? moved++ : 0;
      d.edits.forEach((e, k) => { if (e.kind === 'swap') { if (q.b >= e.b0 && q.b < e.b1) { q.pass = -1; q.edit = k; } else if (q.b >= e.c0 && q.b < e.c1) { q.pass = 1; q.edit = k; } } });
    }
    for (const g of B.glyphs) {
      const el = letter(g.ch, g.w, height, g.cjk);
      el.style.transform = `translate(${(ox + g.x).toFixed(2)}px,${(oy + g.y - base).toFixed(2)}px)`;
      under.line.append(el);
    }
  }

  /** Draw something into a canvas just big enough for it. Coordinates are those of the stage. */
  function sprite(x: number, y: number, w: number, h: number, paint: (ctx: CanvasRenderingContext2D) => void): Sprite {
    const art = document.createElement('canvas');
    const k = host.dpr;
    art.width = Math.max(1, Math.ceil(w * k));
    art.height = Math.max(1, Math.ceil(h * k));
    const ctx = art.getContext('2d', { willReadFrequently: true })!;
    ctx.setTransform(k, 0, 0, k, -x * k, -y * k);
    paint(ctx);
    return { art, x, y, w: art.width / k, h: art.height / k };
  }

  /** The printed parts of a proof, in one ink: crop marks, registration targets, density wedge, slug line. */
  function printMarks(ctx: CanvasRenderingContext2D, ink: string) {
    const { width: W, height: H, opts: o } = host;
    if (bare()) return;
    const m = margin;
    ctx.lineWidth = Math.max(0.6, S * 0.006);
    ctx.strokeStyle = ctx.fillStyle = ink;
    ctx.globalAlpha = 0.55;
    const reach = m * 0.52, gap = m * 0.2;
    for (const [x, y, sx, sy] of [[m, m, -1, -1], [W - m, m, 1, -1], [m, H - m, -1, 1], [W - m, H - m, 1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(x + sx * gap, y);
      ctx.lineTo(x + sx * (gap + reach), y);
      ctx.moveTo(x, y + sy * gap);
      ctx.lineTo(x, y + sy * (gap + reach));
      ctx.stroke();
    }
    const r = m * 0.17;
    const mx = m * 0.5;
    for (const [x, y] of [[W / 2, H - mx], [mx, H / 2], [W - mx, H / 2]]) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 7);
      ctx.moveTo(x - r * 1.9, y);
      ctx.lineTo(x + r * 1.9, y);
      ctx.moveTo(x, y - r * 1.9);
      ctx.lineTo(x, y + r * 1.9);
      ctx.stroke();
    }
    // A short density wedge, as printed on every sheet for checking the press.
    const q = m * 0.2;
    for (let i = 0; i < 5; i++) { ctx.globalAlpha = 1 - i * 0.2; ctx.fillRect(W - m - q * (5 - i), H - mx - q / 2, q, q); }
    const plain = o.font.replace(/^((?:(?:normal|italic|oblique|bold|[1-9]\d\d)\s+)*)/, '');
    const slug = redlineCrop(o.slug, 60);
    let px = clamp(m * 0.235, 9, 40);
    ctx.globalAlpha = 0.72;
    ctx.textBaseline = 'middle';
    ctx.font = fontAt(`600 ${plain}`, px);
    const wide = ctx.measureText(slug).width;
    const room = W - m * 2.6;
    if (wide > room) { px *= room / wide; ctx.font = fontAt(`600 ${plain}`, px); }
    ctx.fillText(slug, m * 1.3, mx);
    ctx.textBaseline = 'alphabetic';
    ctx.globalAlpha = 1;
  }

  /** Someone from production was here first, with a blue pencil. */
  function writeNote(tail: { x: number; y: number; left: boolean }): Sprite | null {
    const { width: W, height: H, opts: o } = host;
    const chars = graphemes(redlineCrop(o.note, 24));
    const solid = chars.filter((q) => q.trim());
    if (!solid.length) return null;
    const spaced = solid.map(() => false);
    let k = 0;
    chars.forEach((q, i) => { if (q.trim()) { spaced[k] = i > 0 && !chars[i - 1].trim(); k++; } });
    let size = clamp(S * 0.4, 14, Math.max(14, Math.min(W, H) * 0.085));
    const hand: RedlineHand = { width: size * 0.085, pressure: 0.55, neat: 0.5, seed: o.seed + 40 };
    const room = W - margin * 2 - size * 1.2;
    let w = redlineWrite(solid, spaced, 0, 0, size, hand, o.hand).width;
    if (w > room) { size *= room / w; hand.width = Math.max(1, size * 0.085); w = room; }
    const x = tail.left ? W - tail.x : Math.max(margin + size * 0.6, tail.x - w);
    const { strokes } = redlineWrite(solid, spaced, x, tail.y, size, hand, o.hand);
    strokes.push(...redlineSeal([redlineStroke([x - size * 0.1, tail.y + size * 0.34, x + w * 0.5, tail.y + size * 0.27, x + w + size * 0.12, tail.y + size * 0.29, x + w * 0.55, tail.y + size * 0.4, x + w * 0.3, tail.y + size * 0.47], hand, { scale: size, flick: 0.9 })]));
    const pad = size * 0.6 + w * 0.03;
    return sprite(x - pad, tail.y - size * 1.1 - pad, w + pad * 2, size * 1.7 + pad * 2, (ctx) => {
      ctx.translate(x + w / 2, tail.y);
      ctx.rotate(-0.055);
      ctx.translate(-x - w / 2, -tail.y);
      for (const s of strokes) redlineInk(ctx, s, blue, grain, {});
    });
  }

  /** Paper, and unless it is wanted bare, everything that was on it before the red pencil came. */
  function printSheet(into: HTMLCanvasElement, full: boolean) {
    const k = sheetDpr;
    // Bare paper is only seen on its way out, when it shows more of itself than the stage did.
    const over = full ? 0 : REDLINE_SPARE;
    into.style.left = into.style.top = `${-over * 100}%`;
    into.style.width = into.style.height = `${(1 + 2 * over) * 100}%`;
    into.width = Math.max(1, Math.round(host.width * (1 + 2 * over) * k));
    into.height = Math.max(1, Math.round(host.height * (1 + 2 * over) * k));
    // Drawn once and then left alone: no need for the GPU, and hairlines come out the same every time.
    const ctx = into.getContext('2d', { willReadFrequently: true })!;
    if (!bare()) {
      const tooth = ctx.createPattern(redlineStock(), 'repeat')!;
      const size = (Math.round(256 * grain * 1.5) / 256) * k;
      tooth.setTransform({ a: size, b: 0, c: 0, d: size, e: host.width * over * k, f: host.height * over * k });
      ctx.fillStyle = tooth;
      ctx.fillRect(0, 0, into.width, into.height);
    }
    if (!full) return;
    ctx.scale(k, k);
    printMarks(ctx, host.opts.ink);
    if (note) ctx.drawImage(note.art, note.x, note.y, note.w, note.h);
  }

  function layout(changed: ReadonlySet<string>): number {
    const o = host.opts;
    const { width: W, height: H } = host;
    const has = (...k: string[]) => changed.has('*') || k.some((q) => changed.has(q));
    host.needFont(o.font, o.before + o.after + o.slug + '國x');
    host.needFont(o.hand, o.after + o.note);
    if (has('font')) redlineForget();
    if (red?.color !== o.pencil) red = new RedlineWax(o.pencil);
    if (blue?.color !== o.blue) blue = new RedlineWax(o.blue);
    const rgb = (c: string) => rgba(c).slice(0, 3).map((v) => Math.round(v * 255)).join(',');
    rgbInk = rgb(o.ink);
    rgbRed = rgb(o.pencil);

    d = redlineDiff(o.before, o.after);
    const small = Math.min(W, H);
    margin = clamp(small * 0.085, 18, 200);
    const side = margin * (W > H ? 1.75 : 1.3);
    // Colours come last and never set type or plan marks again.
    const planned = has('size', 'font', 'before', 'after', 'hand', 'align', 'neat', 'pressure', 'seed');
    if (planned) {
      if (graphemes(o.before).length > REDLINE_MAX || graphemes(o.after).length > REDLINE_MAX) console.warn(`overshoot: redline sets the first ${REDLINE_MAX} characters of a text`);
      const width = Math.max(40, W - side * 2);
      // The first line needs head room for notes too, hence less than the whole height.
      const room = Math.max(30, (H - margin * 2.5 - small * 0.09) / 1.22);
      [B, A] = redlineSetting(redlineCrop(o.before, REDLINE_MAX), redlineCrop(o.after, REDLINE_MAX), { font: o.font, leading: REDLINE_LEADING, width, height: room, max: small * 0.36, scale: o.size, align: o.align });
      S = B.size;
      const L = A.size; // em of the corrected version
      grown = L / S;
      // Letters keep the box they were made in and are scaled about the middle of their ink: where that box goes.
      seats = A.glyphs.map((g) => ({ x: g.x + (g.w - g.w / grown) / 2, y: g.y - (L - S) * (g.cjk ? 0.37 : 0.25), w: g.w / grown }));
      const tall = Math.max(A.height, B.height);
      ox = side;
      oy = (H - tall) / 2 + S * (tall < H * 0.75 ? 0.1 : 0.2);
      grain = clamp(small / 600, 0.6, 3) * 0.4;
      const hand: RedlineHand = { width: S * (0.058 + 0.026 * o.pressure + 0.012 * (1 - o.neat)), pressure: o.pressure, neat: o.neat, seed: o.seed };
      marks = redlineMarks(d, B, { S, x: ox, y: oy, left: margin * 1.15, right: W - margin * 1.15, hand, handFont: o.hand, pace: redlinePace(d, o.neat) });
      queue = marks.flatMap((q, k) => q.strokes.map((s) => ({ s, mark: k })));
      // The tick goes where the last line leaves room, or else under it.
      const end = A.lines[A.lines.length - 1];
      const foot = oy + (tall + A.height) / 2;
      const beside = ox + end.x + end.w + L * 1.3 < W - margin && end.w > 0;
      crowded = !beside && H - margin - (oy + tall) < S * 1.9;
      const tx = beside ? ox + end.x + end.w + L * 0.4 : W - side - S * 0.9;
      const ty = beside ? oy + (A.glyphs[A.glyphs.length - 1]?.y ?? S) + L * 0.02 : Math.min(H - margin * 1.2, foot + S * 0.75);
      const tickSize = beside ? L * 0.8 : clamp((ty - foot) * 0.95, S * 0.4, S * 0.8);
      tick = redlineTick(tx, ty, tickSize, { ...hand, width: hand.width * 1.25 * Math.sqrt(beside ? grown : 1), seed: o.seed + 9 });
      set();
    }
    if (planned || has('pencil')) version++;

    if (planned || has('note', 'blue')) {
      const body = oy + Math.max(A.height, B.height);
      note = writeNote({ x: W - side, y: Math.min(H - margin * 1.35, body + (H - margin - body) * 0.62), left: crowded });
    }
    if (planned || has('note', 'blue', 'ink', 'slug', 'paper')) {
      sheetDpr = host.dpr;
      printSheet(under.print, true);
      printed = '';
    }
    for (const s of [top, under]) {
      s.line.style.color = o.ink;
      s.stock.style.background = bare() ? 'none' : o.paper;
    }
    light.style.background = bare() ? 'none' : 'linear-gradient(108deg, #d5d9dd 0%, #e8eaec 22%, #fdfdfc 38%, #ffffff 46%, #eef0f1 49.5%, #fcfcfb 53%, #f9f9f8 64%, #e2e5e8 82%, #ced3d8 100%)';
    return Math.max(1, types.filter((q) => q.a >= 0 && q.b >= 0).length);
  }

  /* ---- drawing ---- */
  const blurShadow = (rgb: string, dx: number, dy: number, alpha: number, rich: boolean) => {
    const n = clamp(Math.ceil(Math.hypot(dx, dy) / (rich ? 1.6 : 4)), 4, rich ? 24 : 9);
    // Many thin layers of a nearly black colour round to odd tints; plain black does not.
    if (rgb.split(',').every((v) => +v < 50)) rgb = '0,0,0';
    // Dense enough to stay black where all exposures overlap, thin where the letter only passed by.
    const a = (1 - 0.1 ** (1 / n)) * alpha;
    let s = '';
    for (let i = 0; i < n; i++) { const u = i / (n - 1) - 0.5; s += `${i ? ',' : ''}${(dx * u).toFixed(1)}px ${(dy * u).toFixed(1)}px 0 rgba(${rgb},${a.toFixed(3)})`; }
    return s;
  };

  /** Where one letter is at time t. */
  function pose(q: RedlineType, t: number) {
    const s = host.score;
    if (q.b >= 0 && q.a >= 0) {
      const p = B.glyphs[q.b], r = seats[q.a];
      const u = at(s, 'reflow', t, q.rank);
      const hop = q.pass ? Math.sin(Math.PI * clamp(u)) * S * 0.62 * q.pass : 0;
      return { x: mix(p.x, r.x, u), y: mix(p.y, r.y, u) - hop, k: mix(1, grown, u), sy: 1, turn: q.pass ? Math.sin(2 * Math.PI * clamp(u)) * 0.1 * q.pass : 0, seen: 1 };
    }
    if (q.b >= 0) {
      const p = B.glyphs[q.b];
      const u = at(s, 'clear', t, q.edit);
      // Pressed flat into the line that crossed it out.
      return { x: p.x, y: p.y, k: 1, sy: 1 - 0.97 * smooth(0, 0.62, u), turn: 0, seen: u < 0.62 ? 1 : 0 };
    }
    const r = seats[q.a];
    const n = notesOf.get(q.a);
    const u = at(s, 'drop', t, q.rank);
    if (!n) return { x: r.x, y: r.y, k: grown, sy: 1, turn: 0, seen: u > 0.5 ? 1 : 0 };
    const k = mix(n.size / S, grown, u);
    const lead = u > 0 && u < 1 ? 1 - (1 - u) ** 2 : u; // over its place first, then down into it
    return { x: mix(n.x - ox, r.x, lead), y: mix(n.y - oy, r.y, u), k, sy: 1, turn: mix(n.turn, 0, clamp(u)), seen: smooth(0.42, 0.86, u) };
  }
  let notesOf = new Map<number, { x: number; y: number; size: number; turn: number }>();

  function placeType(t: number, still: boolean) {
    const s = host.score;
    const open = 1 / 48; // a 180° shutter at 24 frames per second
    for (const q of types) {
      const p = pose(q, t);
      const v0 = pose(q, t - open / 2), v1 = pose(q, t + open / 2);
      const dx = v1.x - v0.x, dy = v1.y - v0.y;
      const fast = Math.hypot(dx, dy) > S * 0.018;
      const wet = q.b < 0 ? 1 - at(s, 'ink', t, q.rank) : 0;
      let rgb = rgbInk;
      if (wet > 0) { const a = rgbInk.split(',').map(Number), b = rgbRed.split(',').map(Number); rgb = a.map((v, i) => Math.round(mix(v, b[i], wet))).join(','); }
      const css = `translate(${(ox + p.x).toFixed(2)}px,${(oy + p.y - base).toFixed(2)}px)${p.turn ? ` rotate(${p.turn.toFixed(4)}rad)` : ''}${p.k !== 1 || p.sy !== 1 ? ` scale(${p.k.toFixed(4)},${(p.k * p.sy).toFixed(4)})` : ''}`;
      const shown = p.seen <= 0.002 ? 'hidden' : 'visible';
      const paint = fast ? 'transparent' : `rgba(${rgb},${p.seen.toFixed(3)})`;
      const shadow = fast ? blurShadow(rgb, dx / p.k, dy / p.k, p.seen, still) : 'none';
      const key = css + shown + paint + shadow;
      if (key === q.last) continue;
      q.last = key;
      const st = q.el.style;
      st.transform = css;
      st.visibility = shown;
      st.color = paint;
      st.textShadow = shadow;
    }
  }

  /** A stroke at progress `u` of its mark. */
  const strokeEnd = (s: RedlineStroke, u: number) => redlineReach(s, (u - s.from) / Math.max(1e-6, s.to - s.from));

  function drawWax(t: number, quality: number) {
    const s = host.score;
    const dpr = waxLayer.width / host.width;
    const E = marks.length;
    const P = at(s, 'pen', t);
    const cleared = marks.some((_, k) => at(s, 'clear', t, k) > 0);
    wctx.setTransform(1, 0, 0, 1, 0, 0);
    wctx.clearRect(0, 0, waxLayer.width, waxLayer.height);
    if (!cleared) {
      const key = `${version}|${waxLayer.width}|${waxLayer.height}`;
      let full = 0;
      while (full < queue.length && P >= queue[full].mark + queue[full].s.to - 1e-9) full++;
      if (key !== dryKey || full < dried) {
        dry.width = waxLayer.width;
        dry.height = waxLayer.height;
        dryKey = key;
        dried = 0;
      }
      dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      while (dried < full) redlineInk(dctx, queue[dried++].s, red, grain);
      if (full) wctx.drawImage(dry, 0, 0);
      wctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const now = queue[full];
      if (now && P > now.mark + now.s.from) redlineInk(wctx, now.s, red, grain, { to: strokeEnd(now.s, P - now.mark) });
    } else {
      wctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const rich = quality > 0.6;
      marks.forEach((m, k) => {
        const c = at(s, 'clear', t, k);
        for (const q of m.strokes) {
          if (q.glyph < 0) {
            // Pulled out from the tail, like a thread.
            const u = smooth(0.18, 1, c);
            redlineInk(wctx, q, red, grain, { from: u * (q.n - 1), fade: smooth(0.5, 1, c) * 0.6, rich });
            continue;
          }
          const n = m.notes[q.glyph];
          const type = byAfter.get(n.a);
          const p = type ? pose(type, t) : null;
          const u = type ? at(s, 'drop', t, type.rank) : c;
          const fade = smooth(0.5, 0.95, u);
          if (fade >= 1) continue;
          if (p) {
            const turn = p.turn - n.turn;
            const g = (p.k * S) / n.size;
            wctx.save();
            wctx.translate(ox + p.x, oy + p.y);
            wctx.rotate(turn);
            wctx.scale(g, g);
            wctx.translate(-n.x, -n.y);
            redlineInk(wctx, q, red, grain, { fade, rich });
            wctx.restore();
          } else redlineInk(wctx, q, red, grain, { fade, rich });
        }
      });
    }
    if (P > E) for (const q of tick) redlineInk(wctx, q, red, grain, { to: strokeEnd(q, P - E) });
  }
  let byAfter = new Map<number, RedlineType>();

  /**
   * The sheet leaves faster than the eye can follow, so for that moment everything on it is one
   * picture, exposed several times along its path: an exact motion blur, the same for type and pencil.
   * Each colour is added up as plain coverage and tinted afterwards. Adding up thirty faint layers of
   * the colour itself would round red, green and blue differently and turn black type brown or violet.
   */
  function drawLeaving(t: number, still: boolean, quality: number) {
    const { width: W, height: H, opts: o } = host;
    const dpr = waxLayer.width / W;
    const key = `flat|${version}|${waxLayer.width}|${waxLayer.height}|${o.slug}|${bare()}`;
    if (key !== dryKey) {
      dry.width = waxLayer.width;
      dry.height = waxLayer.height;
      dryKey = key;
      dctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      printMarks(dctx, '#fff');
      dctx.font = fontAt(o.font, A.size);
      dctx.fontKerning = 'none';
      dctx.fillStyle = '#fff';
      for (const g of A.glyphs) dctx.fillText(g.ch, ox + g.x, oy + g.y);
      const q = tick[0];
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let i = 0; i < q.n; i++) { x0 = Math.min(x0, q.x[i]); x1 = Math.max(x1, q.x[i]); y0 = Math.min(y0, q.y[i]); y1 = Math.max(y1, q.y[i]); }
      const pad = S * 0.12;
      tickArt = sprite(x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2, (ctx) => redlineInk(ctx, q, red, grain));
    }
    const now = slide(at(host.score, 'pull', t));
    const open = 1 / 48;
    const edge = slide(at(host.score, 'pull', t + open / 2)), back = slide(at(host.score, 'pull', t - open / 2));
    const far = Math.hypot(edge.x - back.x, edge.y - back.y);
    const n = clamp(Math.ceil(far / 2), 1, still ? 36 : 4 + Math.round(8 * quality));
    if (mist.width !== dry.width || mist.height !== dry.height) { mist.width = dry.width; mist.height = dry.height; }
    const px = W * REDLINE_PIVOT[0], py = H * REDLINE_PIVOT[1];
    const c = Math.cos(-now.turn), q = Math.sin(-now.turn);
    wctx.setTransform(1, 0, 0, 1, 0, 0);
    wctx.clearRect(0, 0, waxLayer.width, waxLayer.height);
    const smear = (art: Sprite, css: string) => {
      mctx.setTransform(1, 0, 0, 1, 0, 0);
      mctx.globalCompositeOperation = 'source-over';
      mctx.clearRect(0, 0, mist.width, mist.height);
      mctx.globalCompositeOperation = 'lighter';
      mctx.globalAlpha = 1 / n;
      for (let i = 0; i < n; i++) {
        const p = slide(at(host.score, 'pull', t + ((i + 0.5) / n - 0.5) * open));
        const dx = p.x - now.x, dy = p.y - now.y;
        mctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        mctx.translate(px + dx * c - dy * q, py + dx * q + dy * c);
        mctx.rotate(p.turn - now.turn);
        mctx.translate(-px, -py);
        mctx.drawImage(art.art, art.x, art.y, art.w, art.h);
      }
      mctx.setTransform(1, 0, 0, 1, 0, 0);
      mctx.globalAlpha = 1;
      mctx.globalCompositeOperation = 'source-in';
      mctx.fillStyle = css;
      mctx.fillRect(0, 0, mist.width, mist.height);
      wctx.drawImage(mist, 0, 0);
    };
    smear({ art: dry, x: 0, y: 0, w: W, h: H }, o.ink);
    if (note) smear(note, o.blue);
    if (tickArt) smear(tickArt, o.pencil);
  }
  /** Where the leaving sheet has got to: pulled away to the left, turning round the hand that holds it. */
  const slide = (v: number) => {
    const reach = Math.hypot(host.width, host.height) * 1.35 * v;
    return { x: -0.94 * reach, y: 0.34 * reach, turn: -0.227 * v };
  };

  /** Where the pencil is: on the paper while it draws, in the air between marks. */
  function tip(t: number): { x: number; y: number; lift: number } {
    const s = host.score;
    const keys = s.tracks.pen.keys;
    const E = marks.length;
    const P = at(s, 'pen', t);
    const all = (k: number) => (k < E ? marks[k].strokes : tick);
    const start = (q: RedlineStroke) => ({ x: q.x[0], y: q.y[0] });
    const stop = (q: RedlineStroke) => ({ x: q.x[q.n - 1], y: q.y[q.n - 1] });
    const fly = (a: { x: number; y: number }, b: { x: number; y: number }, u: number, high: number) => {
      const e = redlineEase(u);
      const far = Math.hypot(b.x - a.x, b.y - a.y) / S;
      const up = Math.min(1, far * 0.55 + 0.12) * high * Math.sin(Math.PI * clamp(u)) ** 0.8;
      return { x: mix(a.x, b.x, e), y: mix(a.y, b.y, e) - up * S * 0.1, lift: up };
    };
    const k = Math.min(E, Math.floor(P + 1e-9));
    const u = P - k;
    const list = all(k);
    if (P > E + 1 - 1e-6 || !list.length) {
      const q = tick[tick.length - 1];
      const since = clamp((t - redlineWhen(keys, E + 1)[0]) / 0.3);
      return { x: q.x[q.n - 1] + since * S * 0.3, y: q.y[q.n - 1] - since * S * 0.2, lift: since };
    }
    if (u > 1e-6) {
      const i = list.findIndex((q) => u <= q.to);
      const q = list[i < 0 ? list.length - 1 : i];
      if (u >= q.from) {
        const e = strokeEnd(q, u);
        const m = Math.min(q.n - 2, Math.floor(e));
        return { x: mix(q.x[m], q.x[m + 1], e - m), y: mix(q.y[m], q.y[m + 1], e - m), lift: 0 };
      }
      const p = list[i - 1];
      if (!p) return { ...start(q), lift: 0 };
      return fly(stop(p), start(q), (u - p.to) / Math.max(1e-6, q.from - p.to), 0.5);
    }
    const [t0, t1] = redlineWhen(keys, k);
    const to = start(list[0]);
    if (k === 0) {
      // Reading: the pencil runs along under the line before it settles on the first mistake.
      const g = B.glyphs[Math.min(B.glyphs.length - 1, 0)];
      const from = { x: ox + (g?.x ?? 0) + S * 1.4, y: oy + (g?.y ?? S) + S * 0.32 };
      const far = clamp(t / Math.max(0.01, t1));
      const a = fly(from, to, smooth(0.35, 1, far), 0);
      return { x: a.x + Math.sin(far * Math.PI) * S * 0.9, y: a.y, lift: 0.75 * (1 - smooth(0.8, 1, far)) };
    }
    // At thumbnail sizes a note can be too small to write, and its mark has no strokes.
    let j = k - 1;
    while (j > 0 && !all(j).length) j--;
    const last = all(j);
    const from = last.length ? stop(last[last.length - 1]) : to;
    const span = t1 - t0;
    const v = (t - t0) / Math.max(1e-6, span);
    if (span > 0.42 && k < E) {
      // Thinking: get there early, hover, tap the air twice, then commit.
      const go = clamp(v / 0.42);
      const f = fly(from, { x: to.x + S * 0.1, y: to.y - S * 0.12 }, go, 0.9);
      const wait = clamp((v - 0.42) / 0.46);
      const taps = Math.abs(Math.sin(wait * Math.PI * 2)) * 0.22;
      const land = smooth(0.86, 1, v);
      return { x: f.x - S * 0.1 * land, y: f.y + S * 0.12 * land, lift: Math.max(f.lift, 0.3 * smooth(0.3, 0.42, v) + taps * (go >= 1 ? 1 : 0)) * (1 - land) };
    }
    return fly(from, to, v, 0.9);
  }

  function drawTool(t: number, still: boolean, quality: number) {
    const s = host.score;
    const { width: W, height: H, opts: o } = host;
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.clearRect(0, 0, toolLayer.width, toolLayer.height);
    if (!o.showPencil || (at(s, 'hand', t) <= 0.001 && at(s, 'hand', t + 0.02) <= 0.001)) return;
    const dpr = toolLayer.width / W;
    const key = `${o.pencil}|${o.blue}|${Math.min(W, H)}|${dpr.toFixed(3)}`;
    if (!tool || toolKey !== key) { tool = redlinePencil(o.pencil, o.blue, Math.min(W, H) * 0.056, Math.min(3, dpr)); toolKey = key; }
    // Fingers move the point; the barrel rests in the hand, which follows more slowly. So the pencil
    // pivots about a steadier spot half way up instead of being waved about with every stroke.
    const rest = tool.long * 0.5;
    const steady = (q: number) => {
      let x = 0, y = 0, w = 0;
      for (let i = -3; i <= 3; i++) { const p = tip(q + i * 0.055), k = 4 - Math.abs(i); x += p.x * k; y += p.y * k; w += k; }
      return [x / w, y / w];
    };
    const where = (q: number, palm: number[]) => {
      const p = tip(q);
      const e = at(s, 'hand', q);
      const away = 1 - e;
      const lean = 0.86 + (palm[0] / W - 0.5) * 0.26 + noise1(q * 1.9, o.seed + 3) * 0.03;
      const pivot = Math.atan2(palm[1] + Math.sin(lean) * rest - p.y, palm[0] + Math.cos(lean) * rest - p.x);
      const x = mix(W + S * 0.8, p.x, e), y = mix(H + S * 0.6, p.y, e) + Math.sin(Math.PI * clamp(e)) * -S * 0.3;
      return { x, y, lift: clamp(p.lift + away * 1.6, 0, 2), turn: pivot + p.lift * 0.05 - away * 0.25 };
    };
    const open = 1 / 72; // shorter than the type's shutter: the point has to stay readable
    const palm = steady(t - open / 2), palm2 = steady(t + open / 2);
    const hold = (v: number) => where(t + v * open, [mix(palm[0], palm2[0], v + 0.5), mix(palm[1], palm2[1], v + 0.5)]);
    const a = hold(-0.5), b = hold(0.5);
    const far = Math.hypot(b.x - a.x, b.y - a.y);
    const n = far < 1.5 ? 1 : Math.min(still ? 40 : 3 + Math.round(5 * quality), Math.ceil(far / 1.5));
    tctx.globalCompositeOperation = n > 1 ? 'lighter' : 'source-over';
    const k = tool;
    const h = k.body.height / k.scale / 2, hs = k.shade.height / k.scale / 2;
    for (let i = 0; i < n; i++) {
      const p = hold((i + 0.5) / n - 0.5);
      const c = Math.cos(p.turn + 0.2), q = Math.sin(p.turn + 0.2);
      tctx.setTransform(c * dpr, q * dpr, -q * dpr, c * dpr, (p.x + p.lift * S * 0.05) * dpr, (p.y + p.lift * S * 0.2) * dpr);
      tctx.globalAlpha = (1 / n) * (1 - 0.35 * clamp(p.lift));
      tctx.drawImage(k.shade, -k.pad, -hs, k.shade.width / k.scale, k.shade.height / k.scale);
    }
    // The barrel must cover its own shadow, sample by sample, so it goes on in a second pass.
    for (let i = 0; i < n; i++) {
      const p = hold((i + 0.5) / n - 0.5);
      const c = Math.cos(p.turn), q = Math.sin(p.turn);
      const near = 1 + p.lift * 0.03;
      tctx.setTransform(c * dpr * near, q * dpr * near, -q * dpr * near, c * dpr * near, p.x * dpr, p.y * dpr);
      tctx.globalAlpha = 1 / n;
      tctx.drawImage(k.body, -k.pad, -h, k.body.width / k.scale, k.body.height / k.scale);
    }
    tctx.globalAlpha = 1;
    tctx.globalCompositeOperation = 'source-over';
  }

  return {
    layout(changed) {
      const n = layout(changed);
      notesOf = new Map(marks.flatMap((m) => m.notes.map((q) => [q.a, q] as const)));
      byAfter = new Map(types.filter((q) => q.b < 0).map((q) => [q.a, q]));
      return n;
    },
    draw({ t, still, quality }) {
      const s = host.score;
      const { width: W } = host;
      const pull = at(s, 'pull', t);
      const going = pull !== 0;
      const p = slide(pull);
      top.el.style.transform = going ? `translate(${p.x.toFixed(2)}px,${p.y.toFixed(2)}px) rotate(${p.turn.toFixed(5)}rad)` : 'none';
      top.el.style.visibility = pull >= 1 ? 'hidden' : 'visible';
      top.line.style.display = going ? 'none' : 'block';
      if (printed !== (going ? 'bare' : 'full')) { printSheet(top.print, !going); printed = going ? 'bare' : 'full'; }
      const paper = !bare();
      top.stock.style.boxShadow = going && paper ? `0 0 ${(S * 0.05).toFixed(1)}px rgba(16,24,40,.34),${(S * 0.05).toFixed(1)}px ${(S * 0.14).toFixed(1)}px ${(S * 0.5).toFixed(1)}px rgba(16,24,40,.3)` : 'none';
      under.el.style.display = going ? 'block' : 'none';
      // The lower sheet is dragged along a little by friction, then lies still.
      const drag = Math.sin(Math.PI * clamp(pull * 1.15)) * S * 0.09;
      under.el.style.transform = drag > 0.01 ? `translate(${(-0.94 * drag).toFixed(2)}px,${(0.34 * drag).toFixed(2)}px) rotate(${(-drag * 0.02).toFixed(3)}deg)` : 'none';
      under.el.style.opacity = paper ? '1' : clamp(pull * 1.6 - 0.6).toFixed(3); // no paper to hide behind
      const l = at(s, 'light', t);
      light.style.transform = `translate(${((l - 0.5) * W * 0.12).toFixed(2)}px,0)`;
      placeType(t, still);
      if (going) drawLeaving(t, still, quality);
      else drawWax(t, quality);
      drawTool(t, still, quality);
    },
  };
}

/** Fibres and tooth of uncoated stock, as a faint tiling picture that suits any paper colour. */
let redlineStockArt: HTMLCanvasElement | null = null;
function redlineStock(): HTMLCanvasElement {
  if (redlineStockArt) return redlineStockArt;
  const { data, size: n } = redlineTooth();
  const c = document.createElement('canvas');
  c.width = c.height = n;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const img = ctx.createImageData(n, n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      // Lit from the upper left: slope of the tooth, plus a little of its height.
      const slope = data[((y + 1) % n) * n + ((x + 1) % n)] - data[i];
      const v = slope * 0.6 + (0.5 - data[i]) * 0.25;
      const o = i * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = v > 0 ? 255 : 20;
      img.data[o + 3] = Math.min(255, Math.abs(v) * (v > 0 ? 84 : 26));
    }
  }
  ctx.putImageData(img, 0, 0);
  return (redlineStockArt = c);
}

const redline = define({
  id: 'redline',
  params,
  score,
  mount,
  poster: 0.52, // always a marked-up proof, see `gone` above
  ratio: 0.625,
  say: (o) => redlineCrop(o.after, REDLINE_MAX).replace(/\s+/g, ' ').trim(),
});

export type RedlineOptions = NonNullable<Parameters<typeof redline>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { redline };
