/**
 * 散景  Bokeh
 * 長鏡頭裡的夜城，燈一直都在，只有對焦在移動。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案（TypeScript），沒有相依套件。
 *
 *   <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@700&display=swap">
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { bokeh } from './bokeh';
 *   const piece = bokeh('#stage', { text: '深夜' });
 *
 * 網頁　這個檔案要經過 Vite 之類的建置工具；沒有建置工具就改用 bokeh.js。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={bokeh} style={{ height: 480 }} />，選項寫成屬性。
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
 * 軌道　focus 對焦環、light 點燈、surge 電壓、chase 跑馬燈、push 推近、pass 前景車燈、signal 紅綠燈、grip 手的力道
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 畫面是一整個場景，沒有透明底；要疊在影片上，用「濾色」混合。
 * · 一到四個字最好看。燈泡排不下時會自動減少，筆畫多的字建議調大舞台。
 * · 左右拖曳可以自己轉對焦環：左邊近、中間是招牌、右邊遠。放開後會回到招牌。
 * · 開啟「含退場」與「循環」時，車流與手震會剛好接回第一格。
 *
 * 選項
 *   text         '深夜'                文字，最多 30 字          招牌文字
 *   font         字重與字體名稱                                  字體
 *                '700 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'
 *   lay          'spine'               spine | edge | fill       燈泡排法
 *   pitch        0.05                  0.03–0.1 字               燈泡間距：相對於字的大小
 *   bulb         '#ffb45e'             顏色                      燈泡顏色
 *   tin          '#6e2415'             顏色                      鐵皮顏色：字身的烤漆，由燈泡照亮
 *   street       '#ff8a2b'             顏色                      街燈顏色：路燈、霧氣與路面的反光
 *   night        '#1b100a'             顏色                      夜色
 *   aperture     1.8                   1.2–8 f/                  光圈：越小，光斑越大、景深越淺
 *   focal        135                   85–200 mm                 焦距：越長，遠處的城市壓得越近
 *   blades       '0'                   0 | 7 | 9                 光圈形狀
 *   traffic      0.8                   0–1                       車流
 *   rain         0.6                   0–1                       玻璃雨滴：開頭與結尾對焦在窗上的水珠
 *   hand         0.5                   0–1                       手持晃動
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

/* ======================================================================== pieces/bokeh/shaders */

/**
 * One light, thrown out of focus. A source is a small box (half-size h) seen through a round
 * aperture that smears every point into a disc of radius c. Box * disc has no neat closed form, but
 * its silhouette does: a rounded box whose edge is as soft as the smaller of the two. Dividing by
 * the area keeps energy constant, so the same lamp is a burning point or a faint flat coin.
 */
const bokehLightVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 box;    // centre, half-size (px, y up, origin mid-frame)
layout(location = 2) in vec4 lens;   // axis, signed blur radius (+ behind the focus), corner roundness
layout(location = 3) in vec4 glow;   // energy, kind
uniform vec2 view;
uniform float fringe;
out vec2 at, field;
out vec4 shape;                 // half-size, roundness, kind
out vec3 blur;                  // green radius, magenta radius, signed
out vec3 green, magenta;
float area(vec2 h, float c) {
  float m = max(c - min(h.x, h.y), 0.0);
  return max(4.0 * h.x * h.y * (1.0 - 0.215 * lens.w) + 4.0 * m * (h.x + h.y) + 3.14159 * m * m, 1.0);
}
void main() {
  vec2 h = box.zw;
  // Green comes to focus a little nearer than red and blue: green rims behind, magenta in front.
  float part = fringe + 0.017 * abs(lens.z);
  blur = vec3(abs(lens.z + part), abs(lens.z - part), lens.z);
  vec2 ext = h + max(blur.x, blur.y) + 1.5;
  at = corner * ext;
  vec2 p = box.xy + lens.xy * at.x + vec2(-lens.y, lens.x) * at.y;
  field = box.xy / length(view);
  shape = vec4(h, lens.w, glow.w);
  green = vec3(0, glow.g, 0) / area(h, blur.x);
  magenta = vec3(glow.r, 0, glow.b) / area(h, blur.y);
  gl_Position = vec4(p / view, 0, 1);
}`;

const bokehLightFrag = `#version 300 es
precision highp float;
in vec2 at, field;
in vec4 shape;
in vec3 blur, green, magenta;
uniform vec2 view;
uniform float blades, res, solid, ground, tele;
uniform vec2 horizon;
uniform sampler2D words;
out vec4 o;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float edge(vec2 p) {
  float r = shape.z * min(shape.x, shape.y);
  vec2 q = abs(p) - shape.xy + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
float cover(float d, float c) {
  float hm = min(shape.x, shape.y);
  float w = max(2.0 * min(hm, c), 1.2 * res);
  float disc = smoothstep(0.0, 1.0, (c + 0.5 * res - d) / w);
  if (shape.z > 0.3 || c > hm * 1.6) return disc;
  // A sharp-ish rectangle blurs each way on its own; its distance field would leave mitred corners.
  vec2 e = smoothstep(0.0, 1.0, (c + 0.5 * res + shape.xy - abs(at)) / max(2.0 * min(shape.xy, vec2(c)), vec2(1.2 * res)));
  return mix(e.x * e.y, disc, smoothstep(0.7, 1.6, c / hm));
}
void main() {
  vec2 p = at;
  if (blades > 2.5 && blur.x > 2.0) {
    // Curved blades: halfway between the polygon and its circle.
    float s = 6.28318 / blades, a = mod(atan(p.y, p.x) + 0.3, s) - s * 0.5;
    p *= mix(1.0, cos(a) / cos(s * 0.25), 0.86);
  }
  float d = edge(p), c = max(blur.x, 0.001);
  if (solid > 0.5) { float k = cover(d, c); o = vec4((green + magenta) * k, k); return; }
  float g = cover(d, blur.x), m = cover(d, blur.y);
  float soft = smoothstep(1.0, 3.0, c / min(shape.x, shape.y));
  float r = clamp(d / c, 0.0, 1.0);
  // Spherical aberration piles light on the rim behind the focus, and in the middle in front of it.
  float profile = blur.z > 0.0 ? 0.86 + 0.5 * smoothstep(0.7, 0.98, r) * r : 1.16 - 0.42 * r * r;
  // Towards the corners the lens barrel cuts the far side of the pupil: cat's eyes.
  float barrel = length(at / c - field * 0.62) - 1.03 + dot(field, field) * 0.1;
  profile *= 1.0 - smoothstep(-0.03 - res / c, 0.03 + res / c, barrel);
  float k = mix(1.0, profile, soft);
  vec3 tint = vec3(1);
  if (shape.w > 0.5 && shape.w < 1.5) {
    // Wet asphalt breaks a reflection into flat ripples, finer than the lens can see far away.
    float y = horizon.y - (gl_FragCoord.y * res - view.y);
    float z = ground / max(y, 0.5), x = (gl_FragCoord.x * res - view.x - horizon.x) * z / tele;
    float ripple = vnoise(vec2(x * 1.1, z * 0.34)) * 0.55 + vnoise(vec2(x * 3.1 + 7.0, z * 0.9)) * 0.45;
    float seen = smoothstep(420.0, 120.0, z) * smoothstep(16.0, 1.0, c / res);
    k *= mix(1.0, smoothstep(0.24, 0.72, ripple) * 1.8, seen) * smoothstep(-0.5, 5.0, y);
  } else if (shape.w < -0.5) {
    // A window: curtain, ceiling light, a mullion.
    vec2 u = at / shape.xy;
    float room = 0.55 + 0.75 * smoothstep(-1.0, 1.0, u.y + 0.5 * sin(shape.x * 91.0 + field.x * 40.0)) - 0.5 * smoothstep(0.12, 0.05, abs(u.x));
    k *= mix(room, 1.0, smoothstep(0.05, 0.6, c / shape.y));
  } else if (shape.w > 3.5) {
    // Shop signs, written once into an atlas: a word per column, read downwards.
    vec2 u = at / shape.xy * 0.5 + 0.5;
    float word = floor(shape.w - 4.0 + 0.5);
    bool upright = shape.y > shape.x;
    vec2 cell = upright ? vec2(u.x, 1.0 - u.y) : vec2(1.0 - u.y, u.x);
    vec2 q = upright ? cell * vec2(1.0, 3.0) : vec2(cell.x, cell.y * 3.0);
    vec2 inside = upright ? fract(vec2(q.x, q.y)) : vec2(fract(q.y), q.x);
    float lod = log2(max(64.0 * 3.0 / (2.0 * max(shape.x, shape.y)) * (1.0 + c * 1.6), 1.0));
    float ink = textureLod(words, vec2((word + 0.06 + 0.88 * inside.x) / 12.0, (floor(min(q.y, 2.99)) + 0.04 + 0.92 * inside.y) / 3.0), lod).a;
    k *= (1.0 - 0.9 * ink) * (0.8 + 0.4 * u.y);
  } else if (shape.w > 2.5) {
    // A bulb: filament glare in a small globe.
    float q = length(at) / shape.x;
    float far = smoothstep(0.1, 1.4, c / shape.x);
    k *= mix(0.16 + 3.1 * exp(-q * q * 4.2), 1.0, far);
    // Thin at the rim, the glass shows its own colour.
    tint = mix(mix(vec3(1), vec3(1.0, 0.72, 0.5), smoothstep(0.3, 1.0, q)), vec3(1), far);
  }
  o = vec4((green * g + magenta * m) * tint * k, 0.0);
}`;

/** The sky's glow, the avenue and its paint: everything too broad to be a lamp. */
const bokehGroundFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec2 view, vanish;
uniform float tele, eye, blur, unit;
uniform vec3 night, street, lamp;
uniform sampler2D pools;             // light of the sign's lamps, on its own plane
uniform vec4 sign;                   // half-size of that plane, its drift
out vec4 o;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 p = (uv * 2.0 - 1.0) * view - vanish;
  vec2 q = p / unit;
  float haze = exp(-max(q.y, 0.0) * 2.6) * (0.5 + 0.5 * exp(-q.x * q.x * 2.2));
  vec3 sky = night * (0.7 + 0.9 * exp(-max(q.y, 0.0) * 1.6)) + street * 0.05 * haze;
  sky *= 0.85 + 0.3 * vnoise(q * vec2(2.0, 5.0) + 4.0);
  float y = max(-p.y, 0.5), z = eye * tele / y, x = p.x * z / tele;
  float patches = mix(vnoise(vec2(x * 0.5, z * 0.09)) * 0.6 + vnoise(vec2(x * 1.7, z * 0.33)) * 0.4, 0.5, smoothstep(0.004, 0.05, blur / unit));
  vec3 road = night * 0.35 + street * (0.075 * exp(-y / unit * 7.0) + 0.02 * exp(-y / unit * 1.6)) * (0.4 + 1.2 * patches);
  // Lane paint, only where the lens can hold it.
  float wide = 0.09 + (blur + 1.0) * z / tele;
  float lane = abs(abs(x) - 3.7);
  float dash = smoothstep(0.35, 0.45, abs(fract(z / 12.0) - 0.5));
  float paint = (smoothstep(wide, wide * 0.4, lane) * dash + smoothstep(wide, wide * 0.4, abs(abs(x) - 0.22))) * 0.09 / wide;
  road += street * 0.05 * min(paint, 1.0) * smoothstep(900.0, 120.0, z);
  // Wet asphalt holds the sign upside down, pulled long by the ripples.
  if (lamp.r > 0.0 && p.y < 0.0) {
    float depth = y / unit, wave = vnoise(vec2(p.x / unit * 7.0, depth * 60.0)) - 0.5, fine = vnoise(vec2(p.x / unit * 11.0 + 5.0, depth * (150.0 - 160.0 * depth)));
    vec2 up = vec2(p.x + wave * unit * 0.07, -p.y * 1.25 - unit * 0.075) + vanish - sign.zw;
    float held = 0.0;
    for (float i = -1.0; i < 2.0; i++) held += texture(pools, (up + vec2(0, (i * 0.05 + fine * 0.03) * unit)) / sign.xy * 0.5 + 0.5).r;
    road += lamp * held * (0.12 + 1.5 * smoothstep(0.35, 0.8, fine)) * smoothstep(0.02, 0.1, depth) * smoothstep(0.4, 0.1, depth);
  }
  o = vec4(mix(road, sky, smoothstep(-blur - 1.0, blur + 1.0, p.y)), 1.0);
}`;

/** Light every bulb throws on the tin around it. */
const bokehPoolVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 bulb;   // centre, reach, brightness
uniform vec2 view;
out vec2 at;
out float power;
void main() { at = corner; power = bulb.w; gl_Position = vec4((bulb.xy + corner * bulb.z) / view, 0, 1); }`;
const bokehPoolFrag = `#version 300 es
precision highp float;
in vec2 at;
in float power;
out vec4 o;
void main() { float r = dot(at, at); o = vec4(power * max(1.0 - r, 0.0) * max(1.0 - r, 0.0) / (1.0 + 9.0 * r)); }`;

/** The sign itself, without its lamps: painted tin letters bolted on an angle-iron frame. */
const bokehTinFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D stuff, pools;      // r: iron, g: tin, b: lamp sockets
uniform vec2 texel;
uniform float reach;
uniform vec3 tin, lamp, ambient;
out vec4 o;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec3 s = texture(stuff, uv).rgb;
  float light = texture(pools, uv).r;
  vec2 q = uv / texel;
  float wear = vnoise(q * 0.045) * 0.5 + vnoise(q * 0.13) * 0.3 + vnoise(q * 0.5) * 0.2;
  // A folded lip runs round every letter: the inner faces look at the lamps, the top one at the sky.
  float inward = clamp(4.0 * s.g - texture(stuff, uv + texel * vec2(3, 0)).g - texture(stuff, uv - texel * vec2(3, 0)).g
    - texture(stuff, uv + texel * vec2(0, 3)).g - texture(stuff, uv - texel * vec2(0, 3)).g, 0.0, 1.0);
  float top = clamp(s.g - texture(stuff, uv + texel * vec2(0, 2.5)).g, 0.0, 1.0);
  vec3 face = tin * mix(0.55, 1.15, smoothstep(0.25, 0.7, wear));
  face = mix(face, vec3(0.10, 0.045, 0.02), smoothstep(0.66, 0.8, wear) * 0.7);
  vec3 letter = face * (lamp * light * (1.0 + 1.8 * inward) + ambient * (0.6 + 2.2 * top)) * (1.0 - 0.75 * s.b);
  // The frame hangs below its own lamps and catches what falls from them.
  float behind = texture(pools, uv + texel * vec2(0, 6)).r * 0.5, falls = 0.0;
  for (float i = 1.0; i < 5.0; i++) falls += texture(pools, uv + texel * vec2((i - 2.5) * 0.3, i * 0.8) * reach).r / (3.0 + 3.0 * i);
  float upper = clamp(s.r - texture(stuff, uv + texel * vec2(0, 1.5)).r, 0.0, 1.0);
  vec3 iron = vec3(0.2, 0.14, 0.11) * (0.5 + 0.8 * wear) * (lamp * (behind + falls * (1.0 + 2.0 * upper)) + ambient * (1.6 + 2.0 * upper)) * (1.0 - 0.45 * s.b);
  float a = max(s.r, s.g);
  o = vec4(mix(iron * s.r, letter, s.g), a);
}`;

/** Blur the sign's plane. One depth, one disc: gather it on a golden spiral. */
const bokehGatherFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform vec2 view, plane, shift;     // half-sizes of the frame and of the drawn plane, px
uniform float zoom, blur, taps;
out vec4 o;
void main() {
  vec2 p = ((uv * 2.0 - 1.0) * view - shift) / zoom;
  if (blur < 0.6) { o = texture(src, p / plane * 0.5 + 0.5); return; }
  vec4 sum = vec4(0);
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.28318;
  for (float i = 0.5; i < taps; i++) {
    float a = i * 2.399963 + turn;
    sum += texture(src, (p + vec2(cos(a), sin(a)) * sqrt(i / taps) * blur) / plane * 0.5 + 0.5);
  }
  o = sum / taps;
}`;

/** Bring a reduced-size light buffer back up with a smooth cubic filter. */
const bokehRaiseFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform float weight;
out vec4 o;
void main() {
  vec2 n = vec2(textureSize(src, 0)), p = uv * n - 0.5, f = fract(p), i = p - f;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = 1.0 - 3.0 * f + 3.0 * f2 - f3, w1 = 4.0 - 6.0 * f2 + 3.0 * f3, w3 = f3, w2 = 6.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 a = (i - 0.5 + w1 / g0) / n, b = (i + 1.5 + w3 / g1) / n;
  o = (texture(src, vec2(a.x, a.y)) * g0.x * g0.y + texture(src, vec2(b.x, a.y)) * g1.x * g0.y
    + texture(src, vec2(a.x, b.y)) * g0.x * g1.y + texture(src, vec2(b.x, b.y)) * g1.x * g1.y) * weight / 36.0;
}`;

/** Rain on the window: each drop is a tiny fisheye that turns the city upside down. */
const bokehDropVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 drop;   // centre, radius, height / width
layout(location = 2) in vec4 look;   // blur, wobble, -, opacity
uniform vec2 view;
out vec2 at;
out vec4 body, way;
void main() {
  vec2 ext = vec2(drop.z, drop.z * drop.w) + look.x + 1.5;
  at = corner * ext;
  body = drop;
  way = look;
  gl_Position = vec4((drop.xy + at) / view, 0, 1);
}`;
const bokehDropFrag = `#version 300 es
precision highp float;
in vec2 at;
in vec4 body, way;
uniform sampler2D scene;
uniform vec2 view;
out vec4 o;
void main() {
  vec2 p = at / vec2(1.0, body.w);
  float a = atan(p.y, p.x);
  float r = body.z * (1.0 + 0.09 * sin(a * 2.0 + way.y) + 0.06 * sin(a * 3.0 + way.y * 2.3));
  // Gravity: fuller below than above.
  float c = way.x;
  p.x *= 1.0 + 0.22 * p.y / (r + c * 3.0);
  float d = length(p);
  float w = max(2.0 * min(r, c), 1.4);
  float k = smoothstep(0.0, 1.0, (r + c + 0.5 - d) / w) * way.w * smoothstep(1.4, 0.4, c / r) * r * r / ((r + c) * (r + c));
  vec2 n = p / max(r, 1.0);
  float q = min(dot(n, n), 1.0);
  vec2 home = body.xy / view * 0.5 + 0.5;
  // Refraction grows towards the rim, so the picture crowds there.
  vec2 bend = n * (0.55 + 0.9 * q * q) * vec2(0.34, 0.52);
  vec3 inside = textureLod(scene, clamp(mix(vec2(0.5, 0.42), home, 0.35) - bend, 0.01, 0.99), 0.0).rgb * 1.25;
  inside *= 1.0 - 0.85 * smoothstep(0.55, 1.0, q);
  // The lower lip collects light from the street, the way every photographed raindrop does.
  float lip = smoothstep(0.35, 0.85, q) * smoothstep(1.0, 0.86, q) * smoothstep(0.1, 0.9, -n.y);
  inside += textureLod(scene, clamp(home + vec2(n.x * 0.12, 0.16), 0.01, 0.99), 0.0).rgb * lip * 1.5;
  // Out of focus a drop is only a paler patch of what lies behind it.
  inside = mix(inside, textureLod(scene, home, 0.0).rgb * 0.85, smoothstep(0.15, 0.8, c / r));
  o = vec4(inside * k, k);
}`;

const bokehDownFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform vec2 texel;
uniform float knee;
out vec4 o;
vec3 tap(vec2 d) {
  vec3 c = min(texture(src, uv + d * texel).rgb, 60.0);
  if (knee <= 0.0) return c;
  float m = max(c.r, max(c.g, c.b));
  return c * smoothstep(knee, knee * 3.0, m) * min(1.0, 9.0 / max(m, 0.001));
}
void main() {
  vec3 c = tap(vec2(0)) * 4.0 + (tap(vec2(-1, -1)) + tap(vec2(1, -1)) + tap(vec2(-1, 1)) + tap(vec2(1, 1))) * 2.0
    + tap(vec2(-2, 0)) + tap(vec2(2, 0)) + tap(vec2(0, 2)) + tap(vec2(0, -2));
  o = vec4(c / 16.0, 1.0);
}`;

/** Print: halation, tone curve, vignette, grain. */
const bokehPrintFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D scene, glow;
uniform vec2 view;
uniform float gain, reel, bloom;
uniform vec3 night;
out vec4 o;
${glslKit}
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 curve(vec3 x) { return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec2 p = (uv * 2.0 - 1.0) * view / length(view);
  vec3 c = texture(scene, uv).rgb;
  // Light that bounces off the film base comes back red: a tight warm halo on the hottest points only.
  vec2 e = 0.75 / vec2(textureSize(glow, 0));
  c += (texture(glow, uv - e).rgb + texture(glow, uv + e).rgb + texture(glow, uv + vec2(e.x, -e.y)).rgb + texture(glow, uv + vec2(-e.x, e.y)).rgb)
    * vec3(0.026, 0.0132, 0.0068) * bloom;
  c *= gain * (1.0 - 0.55 * smoothstep(0.25, 1.05, length(p)));
  // Very bright colours lose saturation, as they do on negative.
  float m = max(c.r, max(c.g, c.b));
  c = mix(c, vec3(m), 0.32 * smoothstep(1.2, 14.0, m));
  c = curve(c * 0.82 + night * 0.035);
  float l = dot(c, vec3(0.3, 0.55, 0.15));
  vec2 cell = floor(gl_FragCoord.xy / max(1.0, view.y / 420.0));
  float g = h21(cell + reel * vec2(17.0, 31.0)) + h21(cell * 1.7 + 9.0 + reel * vec2(5.0, 11.0)) - 1.0;
  vec3 s = toSrgb(c) + g * 0.042 * (0.35 + sqrt(l) * (1.0 - l));
  o = vec4(s + dither(gl_FragCoord.xy), 1.0);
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

const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a: number, b: number, p: number) => a + (b - a) * p;

/* =========================================================================== pieces/bokeh/city */

/* Metres: x right, y up from the asphalt, z away from the lens. The lens looks down an avenue from a window. */
const BOKEH_EYE = 6;
/** What the shop signs say: tea, pharmacy, beef noodles, hotel, opticians, pawnshop, watches, ice parlour, books, barber, records, hardware. */
const BOKEH_WORDS = ['ホテル', '酒場', 'カメラ', '喫茶', 'JAZZ', '時計', 'レコード', '寿司', 'BAR', '写真', '映画館', '薬'];
const NEAR = 46;
const FAR = 760;

/** A growing list of lights, drawn in one instanced call. */
class BokehBatch {
  count = 0;
  private box: Float32Array;
  private lens: Float32Array;
  private glow: Float32Array;
  private mesh: Mesh;
  private g: GL;
  private room: number;
  constructor(g: GL, room: number) {
    this.g = g;
    this.room = room;
    this.box = new Float32Array(room * 4);
    this.lens = new Float32Array(room * 4);
    this.glow = new Float32Array(room * 4);
    this.mesh = g.mesh({
      corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) },
      box: { size: 4, data: this.box, instanced: true },
      lens: { size: 4, data: this.lens, instanced: true },
      glow: { size: 4, data: this.glow, instanced: true },
    }, ['corner', 'box', 'lens', 'glow']);
  }
  add(x: number, y: number, hx: number, hy: number, ax: number, ay: number, blur: number, round: number, r: number, gr: number, b: number, kind: number) {
    if (this.count >= this.room) return;
    const i = this.count++ * 4;
    const { box, lens, glow } = this;
    box[i] = x; box[i + 1] = y; box[i + 2] = hx; box[i + 3] = hy;
    lens[i] = ax; lens[i + 1] = ay; lens[i + 2] = blur; lens[i + 3] = round;
    glow[i] = r; glow[i + 1] = gr; glow[i + 2] = b; glow[i + 3] = kind;
  }
  draw() {
    if (!this.count) return;
    const n = this.count * 4;
    this.mesh.update('box', this.box.subarray(0, n));
    this.mesh.update('lens', this.lens.subarray(0, n));
    this.mesh.update('glow', this.glow.subarray(0, n));
    this.g.draw(this.mesh, this.g.gl.TRIANGLE_STRIP, this.count);
  }
}

type Rgb = readonly number[];
interface Still { x: number; y: number; z: number; hx: number; hy: number; round: number; power: number; tint: Rgb; kind: number; wet: number; blink: number; hush: number }
interface Car { lane: number; dir: number; seat: number; kind: number; power: number }
interface Lane { x: number; dir: number; speed: number; cars: Car[] }
interface Cross { z: number; dir: number; speed: number; phase: number; kind: number }
interface Mass { x: number; z: number; hx: number; top: number; lit: number }
interface BokehCity { stills: Still[]; lanes: Lane[]; cross: Cross[]; masses: Mass[]; signals: { x: number; y: number; z: number }[] }

/** How one point of the world lands in the frame. */
interface BokehView {
  /** Half frame, px. */
  w: number;
  h: number;
  /** Focal length in px, blur radius in px per dioptre, focused distance in dioptres. */
  tele: number;
  cone: number;
  focus: number;
  /** Vanishing point in px from the centre; breathing scale; camera drift in px and metres. */
  vx: number;
  vy: number;
  zoom: number;
  sx: number;
  sy: number;
  mx: number;
  my: number;
}

const warm: Rgb = [1, 0.72, 0.4];
const cream: Rgb = [1, 0.86, 0.64];
const tube: Rgb = [0.8, 0.95, 0.9];
const amber: Rgb = [1, 0.5, 0.13];
const red: Rgb = [1, 0.075, 0.03];
const teal: Rgb = [0.05, 0.85, 0.62];

/** Everything that stands still, laid out once per seed and frame shape. `span` = half frame width / focal length. */
function buildBokehCity(seed: number, span: number, rise: number, street: Rgb): BokehCity {
  const next = stream(seed * 7 + 11);
  const pick = <T>(a: readonly T[]) => a[Math.floor(next() * a.length)];
  const stills: Still[] = [];
  const masses: Mass[] = [];
  const put = (s: Partial<Still> & { x: number; y: number; z: number; hx: number; hy: number; power: number; tint: Rgb }) =>
    stills.push({ round: 0, kind: 0, wet: 0, blink: 0, hush: 0, ...s });

  // Sodium lamps in two rows down to the vanishing point.
  for (const side of [-1, 1]) {
    for (let z = 62 + (side > 0 ? 14 : 0); z < 1100; z += 30 + z * 0.035) {
      put({ x: side * 11.4, y: 9.2, z, hx: 0.34, hy: 0.12, round: 0.7, power: 36 * (0.8 + 0.4 * next()) * Math.exp(-z / 900), tint: street, wet: 1 });
    }
  }
  // Shop signs hung over the pavement, the way streets in Taipei are signed.
  for (const side of [-1, 1]) {
    let z = 64 + next() * 10;
    while (z < 420) {
      const tall = next() < 0.7;
      const size = 0.55 + next() * 0.45;
      const word = 4 + Math.floor(next() * BOKEH_WORDS.length);
      const dice = next();
      const tint = dice < 0.34 ? cream : dice < 0.62 ? amber : dice < 0.86 ? red : dice < 0.93 ? teal : warm;
      put({
        x: side * (13.6 + next() * 1.8), y: 4 + next() * next() * 15, z, hx: tall ? size * 0.62 : size * 1.8, hy: tall ? size * 1.86 : size * 0.6,
        power: (tint === red ? 2.2 : 0.85) * (0.3 + 0.9 * next()), tint, kind: word, wet: 1,
      });
      if (next() < 0.55) put({ x: side * (14.6 + next() * 1.4), y: 1.3 + next(), z: z + 3, hx: 0.3 + 0.5 * next(), hy: 0.8, power: 0.35 + 1.1 * next() ** 2, tint: next() < 0.6 ? warm : next() < 0.7 ? cream : amber, kind: -1, wet: 0.6 });
      if (next() < 0.5) put({ x: side * (12.6 + next() * 2.5), y: 2.6 + next() * 1.2, z: z + 1.5, hx: 0.1, hy: 0.1, round: 1, power: 60 * next() ** 2, tint: next() < 0.8 ? warm : tube, wet: 1 });
      z += 7 + next() * 13 + z * 0.03;
    }
  }
  // Towers. The skyline dips over the avenue, so the vanishing point stays open.
  const wide = 0.036;
  const n = Math.ceil((span * 2.5) / (wide * 0.72));
  for (let i = 0; i < n; i++) {
    const u = -span * 1.25 + (i + 0.5 + (next() - 0.5) * 0.7) * ((span * 2.5) / n);
    const away = clamp(Math.abs(u) / span);
    const z = 420 + next() * 900 * (1.15 - away * 0.6);
    const hx = (wide * (0.34 + next() * 0.5) * z) / 1;
    const top = BOKEH_EYE + z * rise * (0.16 + 0.52 * away ** 1.3 + (next() - 0.3) * 0.34);
    masses.push({ x: u * z, z, hx, top, lit: next() });
  }
  masses.sort((a, b) => b.z - a.z);
  masses.forEach((m, k) => {
    const cw = 3.6 * Math.max(1, m.z / 700);
    const ch = 3.5 * Math.max(1, m.z / 700);
    const share = 0.1 + 0.34 * m.lit ** 2;
    const office = next() < 0.3;
    for (let y = BOKEH_EYE + 4; y < m.top - ch; y += ch) {
      const floor = next() < 0.06 ? 3 : 1; // now and then a whole floor works late
      for (let x = -m.hx + cw * 0.7; x < m.hx - cw * 0.4; x += cw) {
        if (next() > share * floor) continue;
        const px = m.x + x;
        // A nearer tower hides this window.
        if (masses.some((q, j) => j > k && Math.abs((px / m.z) * q.z - q.x) < q.hx && ((y - BOKEH_EYE) / m.z) * q.z + BOKEH_EYE < q.top)) continue;
        const p = next();
        put({ x: px, y, z: m.z, hx: cw * 0.34, hy: ch * 0.27, kind: -1, power: 0.12 + 0.35 * p + 3 * p ** 9, tint: office ? tube : next() < 0.75 ? warm : next() < 0.6 ? amber : cream });
      }
    }
    // Roof lamps and beacons: the few hard points of a skyline.
    if (next() < 0.55) put({ x: m.x + m.hx * (next() - 0.5), y: m.top + 3, z: m.z, hx: 0.55, hy: 0.55, round: 1, power: 34, tint: red, blink: 1 + Math.floor(next() * 3) });
    if (next() < 0.4) put({ x: m.x + m.hx * (next() * 1.6 - 0.8), y: m.top - 6 * next() - 2, z: m.z, hx: 0.6, hy: 0.6, round: 1, power: 30 * next() + 8, tint: next() < 0.75 ? cream : tube });
  });
  // The far end of the avenue: a crowd of small lamps around the vanishing point.
  for (let i = 0; i < 70; i++) {
    const z = 500 + next() * 900;
    put({ x: (next() - 0.5) * 60, y: 1 + next() * next() * 16, z, hx: 0.24, hy: 0.24, round: 1, power: 60 * next() ** 2 + 6, tint: pick([street, street, warm, red, cream, amber]), wet: i % 3 ? 0 : 1 });
  }

  const lanes: Lane[] = [];
  for (const [x, dir] of [[-2, -1], [-5.4, -1], [-8.8, -1], [2, 1], [5.4, 1], [8.8, 1]]) {
    const cars: Car[] = [];
    const speed = 9 + next() * 5;
    for (let seat = next() * 0.2; seat < 0.98; seat += 0.2 + next() * 0.24) {
      const p = next();
      cars.push({ lane: x + (next() - 0.5) * 0.7, dir, seat, kind: p < 0.26 ? 1 : p < 0.36 ? 2 : 0, power: 0.7 + 0.6 * next() });
    }
    lanes.push({ x, dir, speed, cars });
  }
  const cross: Cross[] = [];
  for (let i = 0; i < 7; i++) cross.push({ z: i & 1 ? 128 : 134, dir: i & 1 ? 1 : -1, speed: 8 + 5 * next(), phase: i / 7 + next() * 0.1, kind: next() < 0.3 ? 1 : 0 });
  return { stills, lanes, cross, masses, signals: [{ x: -10.8, y: 6.3, z: 104 }, { x: 9.2, y: 7.6, z: 118 }, { x: 12.2, y: 5.2, z: 118 }, { x: 8.6, y: 6.4, z: 252 }] };
}

/**
 * A lamp that shines through a gap in the lettering reads as one more stroke. Mark those behind the given
 * boxes (px, camera at rest), so they can dim while the sign is on.
 */
function hushBokehCity(city: BokehCity, v: Pick<BokehView, 'tele' | 'vx' | 'vy' | 'cone'>, boxes: number[][]) {
  for (const s of city.stills) {
    const k = v.tele / s.z;
    const x = v.vx + s.x * k;
    const y = v.vy + (s.y - BOKEH_EYE) * k;
    const reach = Math.max(s.hx, s.hy) * k + v.cone * 0.09;
    const behind = boxes.some(([l, b, r, t]) => x + reach > l && x - reach < r && y + reach > b && y - reach < t);
    s.hush = !behind ? 0 : s.kind > 3 || s.blink ? 1 : s.kind < 0 ? 0.7 : 0.45;
  }
}

interface BokehTraffic {
  clock: number;
  /** Everything that moves by itself repeats after this many seconds, so the film loops without a cut. */
  period: number;
  /** Seconds the shutter is open. */
  open: number;
  amount: number;
  /** 0 red, 1 go, 2 amber. */
  signal: number;
  /** How far the lamps behind the lettering have given way to it, 0..1. */
  hush: number;
}

type Emit = (x: number, y: number, hx: number, hy: number, ax: number, ay: number, blur: number, round: number, r: number, g: number, b: number, kind: number) => void;

/** Dark buildings, back to front. */
function emitBokehMasses(city: BokehCity, v: BokehView, night: Rgb, haze: Rgb, emit: Emit) {
  for (const m of city.masses) {
    const d = 1 / m.z;
    const k = v.tele * d * v.zoom;
    const x = v.vx * v.zoom + v.sx + (m.x - v.mx) * k;
    const low = v.vy * v.zoom + v.sy - (BOKEH_EYE + 1) * k;
    const hy = ((m.top + 1) * k) / 2;
    const f = clamp((m.z - 350) / 1300);
    emit(x, low + hy, m.hx * k, hy, 1, 0, Math.abs(v.focus - d) * v.cone, 0, night[0] * 0.6 + haze[0] * f, night[1] * 0.6 + haze[1] * f, night[2] * 0.6 + haze[2] * f, 0);
  }
}

/** Every lamp of the city at one moment. */
function emitBokehCity(city: BokehCity, v: BokehView, m: BokehTraffic, emit: Emit) {
  const { tele, cone, focus, zoom } = v;
  const ox = v.vx * zoom + v.sx;
  const oy = v.vy * zoom + v.sy;
  const turn = (Math.PI * 2 * m.clock) / m.period;

  /* One lamp and its reflection. `run`: metres it covers sideways while the shutter is open. */
  const lamp = (x: number, y: number, z: number, hx: number, hy: number, round: number, power: number, tint: Rgb, kind: number, wet: number, run = 0) => {
    const d = 1 / z;
    const k = tele * d * zoom;
    const blur = (focus - d) * cone;
    const c = Math.abs(blur);
    const px = ox + (x - v.mx) * k;
    const w = (hx + Math.abs(run) / 2) * k;
    if (Math.abs(px) - w - c > v.w) return;
    const h = hy * k;
    const e = power * 4 * hx * hy * k * k * (1 - 0.215 * round);
    const py = oy + (y - BOKEH_EYE - v.my) * k;
    if (Math.abs(py) - h - c < v.h) emit(px, py, w, h, 1, 0, blur, round, e * tint[0], e * tint[1], e * tint[2], kind);
    if (!wet) return;
    // Rough water stretches the mirror image towards the lens; grazing angles reflect most.
    const mirror = oy + (-y - BOKEH_EYE - v.my) * k;
    const smear = (y * 0.62 + 0.25) * k;
    const my = mirror + smear * 0.35;
    if (my - smear - h - c > v.h || my + smear + h + c < -v.h) return;
    const f = e * 0.34 * wet;
    emit(px, my, w * 1.15 + 0.4, h + smear, 1, 0, blur, 0.5, f * tint[0], f * tint[1], f * tint[2], 1);
  };

  for (const s of city.stills) {
    let p = s.power * (1 - s.hush * m.hush);
    if (s.blink) p *= 0.06 + 0.94 * clamp(Math.sin(turn * Math.round(m.period / 1.7) + s.blink * 2.1) * 3 + 0.4);
    lamp(s.x, s.y, s.z, s.hx, s.hy, s.round, p, s.tint, s.kind, s.wet);
  }
  for (const s of city.signals) {
    const go = clamp(1 - Math.abs(m.signal - 1) * 3);
    const wait = clamp(1 - Math.abs(m.signal - 2) * 3);
    const stop = clamp(1 - m.signal * 3);
    if (stop) lamp(s.x - 0.42, s.y, s.z, 0.17, 0.17, 1, 60 * stop, red, 0, 1);
    if (wait) lamp(s.x, s.y, s.z, 0.17, 0.17, 1, 60 * wait, amber, 0, 1);
    if (go) lamp(s.x + 0.42, s.y, s.z, 0.17, 0.17, 1, 64 * go, teal, 0, 1);
  }

  const share = m.amount;
  for (const l of city.lanes) {
    // One lane pattern passes by per period, so the street ends as it began.
    const run = Math.max(40, l.speed * m.period);
    l.cars.forEach((c, i) => {
      if ((i * 0.618 + 0.31) % 1 >= share) return;
      const at = (((c.seat + (l.dir * m.clock) / m.period) % 1) + 1) % 1;
      for (let z = NEAR + at * run; z < FAR; z += run) {
        const p = c.power * clamp((FAR - z) / 200);
        const moped = c.kind === 1;
        const bus = c.kind === 2;
        const half = bus ? 1.0 : 0.74;
        if (l.dir < 0) {
          if (moped) lamp(c.lane, 0.95, z, 0.075, 0.075, 1, 55 * p, cream, 0, 0.8);
          else for (const s of [-half, half]) lamp(c.lane + s, bus ? 0.8 : 0.66, z, 0.1, 0.08, 1, 62 * p, c.seat > 0.6 ? warm : cream, 0, 0.9);
        } else if (moped) lamp(c.lane, 0.85, z, 0.07, 0.05, 1, 60 * p, red, 0, 1);
        else {
          for (const s of [-half, half]) lamp(c.lane + s, bus ? 1.0 : 0.86, z, 0.15, 0.085, 0.6, 40 * p, red, 0, 1.2);
          if (bus) lamp(c.lane, 2.7, z, 0.42, 0.09, 0.2, 5 * p, amber, 0, 0.6);
          else if (i & 1) lamp(c.lane, 1.32, z, 0.22, 0.03, 0.4, 32 * p, red, 0, 0);
        }
      }
    });
  }
  // The side street: cars that cross the frame, streaking as far as the shutter lets them.
  for (let i = 0; i < city.cross.length; i++) {
    const c = city.cross[i];
    if ((i * 0.618 + 0.2) % 1 >= share) continue;
    const at = ((c.phase + m.clock / m.period) % 1 + 1) % 1;
    const x = c.dir * (at - 0.5) * c.speed * m.period;
    const run = c.speed * m.open;
    const fade = clamp(at * 12) * clamp((1 - at) * 12);
    lamp(x + c.dir * 1.9, 0.68, c.z, 0.1, 0.08, 1, 60 * fade, cream, 0, 0.9, run);
    if (!c.kind) lamp(x - c.dir * 2.1, 0.9, c.z, 0.08, 0.09, 1, 70 * fade, red, 0, 1, run);
    if (!c.kind) lamp(x - c.dir * 0.2, 1.42, c.z, 0.5, 0.06, 0.4, 0.8 * fade, amber, 0, 0, run);
  }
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

/* =========================================================================== pieces/bokeh/sign */

/** One lamp of the sign, in px from the centre of the frame, y up. */
interface BokehBulb {
  x: number;
  y: number;
  /** Which character it belongs to, and where the switch-on wave finds it (0..1). */
  unit: number;
  order: number;
  /** How far along its stroke it sits (0..1): what a chase runs on. */
  run: number;
  /** 0 = works, 1 = dead, 2 = the one that needs a moment longer than the others. */
  fault: number;
}
interface BokehSign {
  bulbs: BokehBulb[];
  units: number;
  /** Radius of a lamp and distance between lamps, px. */
  radius: number;
  pitch: number;
  /** Bounds of every line of letters in px, tin included: [left, bottom, right, top]. */
  plots: number[][];
  /** r: iron frame, g: tin letters, b: sockets. Covers more than the frame, so the camera can drift. */
  stuff: Tex | null;
}
type BokehLay = 'spine' | 'edge' | 'fill';

/** How much wider than the frame the sign's plane is drawn. */
const BOKEH_MARGIN = 1.2;
const EM = 150; // bitmap em the strokes are analysed at

/** Thin a bitmap to one-pixel strokes (Zhang and Suen, 1984). */
function skeleton(r: Raster): Uint8Array {
  const { width: w, height: h } = r;
  const m = new Uint8Array(w * h);
  for (let i = 0; i < m.length; i++) m[i] = r.data[i] > 127 ? 1 : 0;
  const ring = [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1];
  const drop: number[] = [];
  for (let busy = true; busy;) {
    busy = false;
    for (let pass = 0; pass < 2; pass++) {
      drop.length = 0;
      for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
          const i = y * w + x;
          if (!m[i]) continue;
          let count = 0;
          let turns = 0;
          for (let k = 0; k < 8; k++) {
            const a = m[i + ring[k]];
            count += a;
            if (!a && m[i + ring[(k + 1) & 7]]) turns++;
          }
          if (count < 2 || count > 6 || turns !== 1) continue;
          const n = m[i - w], e = m[i + 1], s = m[i + w], q = m[i - 1];
          if (pass ? n * e * q || n * s * q : n * e * s || e * s * q) continue;
          drop.push(i);
        }
      }
      for (const i of drop) m[i] = 0;
      busy ||= drop.length > 0;
    }
  }
  return m;
}

/** Follow the skeleton from node to node. Returns polylines in bitmap px; pixels that were left out go to `lost`. */
function strands(r: Raster, d: Float32Array | null, lost: number[] = []): number[][] {
  const { width: w } = r;
  const m = skeleton(r);
  const ring = [-w, 1, w, -1, -w + 1, w + 1, w - 1, -w - 1]; // straight neighbours first
  const near = (i: number) => ring.filter((d) => m[i + d]).map((d) => i + d);
  const degree = new Uint8Array(m.length);
  const nodes: number[] = [];
  for (let i = 0; i < m.length; i++) {
    if (!m[i]) continue;
    degree[i] = near(i).length;
    if (degree[i] !== 2) nodes.push(i);
  }
  const used = new Set<number>();
  const found: { path: number[]; fork: number }[] = [];
  const walk = (from: number, to: number) => {
    const path = [from, to];
    let back = from;
    let here = to;
    used.add(here);
    while (degree[here] === 2) {
      const next = near(here).find((i) => i !== back && (!used.has(i) || degree[i] !== 2));
      if (next === undefined) break;
      back = here;
      here = next;
      path.push(here);
      if (degree[here] !== 2) break;
      used.add(here);
    }
    const free = degree[from] === 1 || degree[here] === 1;
    const inner = degree[from] > 2 || degree[here] > 2;
    if (path.length < 4 && inner && !free) { lost.push(...path); return; }
    found.push({ path, fork: free && inner ? (degree[from] > 2 ? from : here) : -1 });
  };
  for (const n of nodes) {
    if (!degree[n]) { found.push({ path: [n], fork: -1 }); continue; }
    for (const i of near(n)) if (degree[i] === 2 ? !used.has(i) : i > n) walk(n, i);
  }
  for (let i = 0; i < m.length; i++) if (m[i] && degree[i] === 2 && !used.has(i)) { used.add(i); walk(i, near(i)[0]); }
  // A stroke ends in a small fork that points at its two corners: drop both prongs. A single short whisker
  // is a bump, unless it is longer than the stroke is wide; then it is a foot.
  const half = (i: number) => (d ? -d[i] : EM * 0.05);
  const beside = (a: number, b: number) => Math.abs(a % w - b % w) < 4 && Math.abs(((a / w) | 0) - ((b / w) | 0)) < 4;
  const kept = found.filter((s) => {
    if (s.fork < 0 || s.path.length > half(s.fork) * 2.8) return true;
    const twins = found.filter((q) => q.fork >= 0 && beside(q.fork, s.fork) && q.path.length <= half(q.fork) * 2.8).length;
    const keep = twins < 2 && s.path.length > half(s.fork) * 1.05;
    if (!keep) lost.push(...s.path);
    return keep;
  });
  return kept.map((s) => s.path.flatMap((i) => [i % w + 0.5, ((i / w) | 0) + 0.5]));
}

/** The deepest point of every separate piece of ink: each dot and stroke that stands alone. */
function islands(d: Float32Array, w: number): number[] {
  const seen = new Uint8Array(d.length);
  const out: number[] = [];
  for (let s = 0; s < d.length; s++) {
    if (seen[s] || d[s] >= 0) continue;
    const queue = [s];
    seen[s] = 1;
    let best = s;
    for (let i = queue.pop(); i !== undefined; i = queue.pop()) {
      if (d[i] < d[best]) best = i;
      for (const k of [i - 1, i + 1, i - w, i + w]) if (d[k] < 0 && !seen[k]) { seen[k] = 1; queue.push(k); }
    }
    out.push(best);
  }
  return out;
}

/** Lamps for one character as [x, y, run, …] in bitmap px, evenly spaced. */
function seats(r: Raster, lay: BokehLay, gap: number): number[] {
  const out: number[] = [];
  // Lamps are screwed in by hand: where two rows meet, the later one gives way.
  const place = (x: number, y: number, room: number, run = 0.5) => {
    for (let i = 0; i < out.length; i += 3) if ((out[i] - x) ** 2 + (out[i + 1] - y) ** 2 < room * room) return;
    out.push(x, y, run);
  };
  const along = (line: number[], room: number) => {
    // Average neighbours: thinning leaves stairs, a sign maker does not.
    const n = line.length / 2;
    const p = line.slice();
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 2; i < n * 2 - 2; i++) p[i] = (p[i - 2] + 2 * p[i] + p[i + 2]) / 4;
    }
    let length = 0;
    for (let i = 2; i < p.length; i += 2) length += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    const count = Math.max(1, Math.round(length / gap));
    const step = length / count;
    let want = 0;
    let gone = 0;
    place(p[0], p[1], room, 0);
    for (let i = 2; i < p.length; i += 2) {
      const d = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      while (d > 0 && want + step <= gone + d + 1e-6) {
        want += step;
        const k = (want - gone) / d;
        place(p[i - 2] + (p[i] - p[i - 2]) * k, p[i - 1] + (p[i + 1] - p[i - 1]) * k, room, want / length);
      }
      gone += d;
    }
  };
  const d = distanceField(r);
  const alone = islands(d, r.width);
  const finish = () => {
    // A full stop is smaller than the row that would have run through it. It gets its lamp all the same.
    for (const i of alone) {
      const x = i % r.width + 0.5, y = ((i / r.width) | 0) + 0.5;
      place(x, y, Math.max(gap * 0.6, -d[i] * 1.6));
    }
    return out;
  };
  /* One row down the middle of every stroke. */
  const spine = (room: number) => {
    const lost: number[] = [];
    const lines = strands(r, d, lost).sort((a, b) => b.length - a.length);
    // Thinning eats the ends of strokes. Walk each free end on, straight, until the edge is near.
    const joined = (x: number, y: number) => lines.filter((l) => Math.hypot(l[0] - x, l[1] - y) < 3 || Math.hypot(l[l.length - 2] - x, l[l.length - 1] - y) < 3).length > 1;
    const reach = (l: number[]) => {
      const n = l.length / 2;
      const x = l[n * 2 - 2], y = l[n * 2 - 1];
      if (n < 4 || joined(x, y)) return;
      // A skeleton that runs into a corner bends there: leave that bit out, and aim along what is before it.
      const deep = (i: number) => -d[(l[i * 2 + 1] | 0) * r.width + (l[i * 2] | 0)];
      const wide = Math.max(3, Math.round(deep(n >> 1)));
      const keep = deep(n - 1) > wide * 0.9 ? n : Math.max(2, n - Math.min(wide, n >> 1));
      const back = Math.max(0, keep - 1 - wide * 2);
      let ux = l[keep * 2 - 2] - l[back * 2], uy = l[keep * 2 - 1] - l[back * 2 + 1];
      const long = Math.hypot(ux, uy);
      if (long < 1) return;
      ux /= long; uy /= long;
      if (Math.abs(ux) < 0.2) { ux = 0; uy = Math.sign(uy); } else if (Math.abs(uy) < 0.2) { uy = 0; ux = Math.sign(ux); }
      l.length = keep * 2;
      let px = l[l.length - 2], py = l[l.length - 1];
      for (let i = 0; i < EM * 0.3; i++) {
        px += ux; py += uy;
        if (px < 0 || py < 0 || px >= r.width || py >= r.height || d[(py | 0) * r.width + (px | 0)] > -gap * 0.42) break;
        l.push(px, py);
      }
    };
    const flip = (l: number[]) => { const o: number[] = []; for (let i = l.length - 2; i >= 0; i -= 2) o.push(l[i], l[i + 1]); return o; };
    lines.map((l) => { const a = l.slice(); reach(a); const b = flip(a); reach(b); return b; }).forEach((l) => along(l, joined(l[0], l[1]) && joined(l[l.length - 2], l[l.length - 1]) ? room : gap * 0.86));
    // Whatever was left out but is too far from any lamp was a stroke after all: a dot, an accent, the bar of a t.
    lost.filter((i) => d[i] < -gap * 0.42).sort((a, b) => d[a] - d[b] || a - b).forEach((i) => place(i % r.width + 0.5, ((i / r.width) | 0) + 0.5, gap * 0.92));
  };
  if (lay === 'spine') {
    spine(gap * 0.62);
    return finish();
  }
  const inset = Math.max(1.5, gap * 0.34);
  const { width: w, height: h } = r;
  if (lay === 'fill') {
    const row = gap * 0.866;
    for (let k = 0, y = row / 2; y < h; y += row, k++) for (let x = (k & 1) * gap * 0.5; x < w; x += gap) if (d[(y | 0) * w + (x | 0)] < -inset * 0.8) place(x, y, 0, (x / w + y / h) / 2);
    spine(gap * 0.9); // strokes too thin for the grid still get a row
    return finish();
  }
  // Edge: the skeleton of a thin band that follows the outline just inside it.
  const band = new Uint8ClampedArray(w * h);
  for (let i = 0; i < band.length; i++) band[i] = Math.abs(d[i] + inset) < 1.6 ? 255 : 0;
  strands({ ...r, data: band }, null).sort((a, b) => b.length - a.length).forEach((s) => along(s, gap * 0.62));
  return finish();
}

/** Full-width marks leave half their box empty. Centre every line by its words and let the marks hang out half way. */
function hang(block: TextBlock, rasters: Raster[]) {
  const k = block.size / EM;
  const mark = /[\u3000-\u303f\uff00-\uff0f\uff1a-\uff20!?,.:;…—]/;
  const middle = block.width / 2;
  for (const l of block.lines) {
    const span = (from: number, to: number) => {
      const a = block.glyphs[from], b = block.glyphs[to - 1];
      return (a.x - (rasters[from].ox - 3) * k + b.x + (rasters[to - 1].width - rasters[to - 1].ox - 3) * k) / 2;
    };
    if (l.to <= l.from) continue;
    let from = l.from, to = l.to;
    while (to - from > 1 && mark.test(block.glyphs[to - 1].ch)) to--;
    while (to - from > 1 && mark.test(block.glyphs[from].ch)) from++;
    const shift = middle - (span(from, to) + span(l.from, l.to)) / 2;
    l.x += shift;
    for (let i = l.from; i < l.to; i++) block.glyphs[i].x += shift;
  }
}

/** Turn text into a rooftop sign: tin letters, an iron frame, and a lamp every few centimetres. */
function buildBokehSign(
  g: GL, source: string, font: string, lay: BokehLay, spacing: number, seed: number,
  stage: { width: number; height: number; centre: number; box: [number, number] }, old: Tex | null,
): BokehSign {
  const { width: W, height: H } = stage;
  if (old) g.gl.deleteTexture(old.tex);
  const clean = source.trim();
  if (!graphemes(clean).length) return { bulbs: [], units: 1, radius: 1, pitch: 1, plots: [], stuff: null };
  // Capitals have nothing below the line, so their rows can stand closer.
  const leading = /[\u2e80-\uffff]/.test(clean) ? 1.08 : /[a-z]/.test(clean) ? 1 : 0.84;
  // Try it wrapped and on one line. The metrics only give a first guess: the ink decides how large it can get.
  const trials = [false, true].map((wrap) => {
    const block = fitText(clean, { font, leading, align: 'center', tracking: 0.02 }, { width: stage.box[0], height: stage.box[1] * 1.25, wrap });
    const rasters = block.glyphs.map((q) => rasterize(q.ch, font, EM, 3));
    hang(block, rasters);
    const e = block.size / EM;
    const row = (from: number, to: number) => {
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let i = from; i < to; i++) {
        const q = block.glyphs[i], r = rasters[i];
        x0 = Math.min(x0, q.x - (r.ox - 3) * e); x1 = Math.max(x1, q.x + (r.width - r.ox - 3) * e);
        y0 = Math.min(y0, q.y - (r.oy - 3) * e); y1 = Math.max(y1, q.y + (r.height - r.oy - 3) * e);
      }
      return [x0, y0, x1, y1];
    };
    const ink = row(0, block.glyphs.length);
    const lines = block.lines.filter((l) => l.to > l.from);
    const grow = Math.min(stage.box[0] / (ink[2] - ink[0]), (stage.box[1] * (lines.length > 1 ? 1.13 : 1)) / (ink[3] - ink[1]));
    const lone = lines.length > 1 && lines.some((l) => l.to - l.from === 1);
    return { block, rasters, ink, plots: lines.map((l) => row(l.from, l.to)), grow, worth: block.size * grow * (lone ? 0.75 : 1) };
  });
  const { block, rasters, ink, plots, grow } = trials[0].worth >= trials[1].worth * 0.95 ? trials[0] : trials[1];
  for (const q of [...block.glyphs, ...block.lines]) { q.x *= grow; q.y *= grow; }
  block.ascent *= grow;
  const [x0, y0, x1, y1] = ink.map((v) => v * grow);
  const px = block.size * grow;
  const k = px / EM;
  const pitch = Math.max(spacing * px, Math.min(W, H) * 0.0085);
  const midX = (x0 + x1) / 2;
  const midY = (y0 + y1) / 2;
  const cache = new Map<string, number[]>();
  const bulbs: BokehBulb[] = [];
  block.glyphs.forEach((q, u) => {
    const r = rasters[u];
    let s = cache.get(q.ch);
    if (!s) cache.set(q.ch, s = seats(r, lay, pitch / k));
    for (let i = 0; i < s.length; i += 3) {
      bulbs.push({
        x: q.x + (s[i] - r.ox) * k - midX, y: midY - (q.y + (s[i + 1] - r.oy) * k) + stage.centre,
        unit: u, order: (s[i] / r.width) * 0.45 + (s[i + 1] / r.height) * 0.35 + hash(i, u, seed + 5) * 0.2,
        run: s[i + 2], fault: 0,
      });
    }
  });
  const units = Math.max(1, block.glyphs.length);
  // A long sign has a dead lamp here and there, never two in one character. A short one is looked after.
  for (let u = 0; u < units - 1; u++) {
    const own = bulbs.filter((b) => b.unit === u);
    if (units > 3 && own.length > 14 && hash(u, 71, seed) < 0.3) own[Math.floor(hash(u, 72, seed) * own.length)].fault = 1;
  }
  // One lamp near the end of the last character misses its cue.
  const last = bulbs.filter((b) => b.unit === bulbs[bulbs.length - 1]?.unit).sort((a, b) => a.order - b.order);
  if (last.length > 3) last[Math.floor(last.length * 0.78)].fault = 2;
  const radius = pitch * 0.34;

  /* ---- what the lamps are screwed to ---- */
  const c = document.createElement('canvas');
  c.width = Math.round(W * BOKEH_MARGIN);
  c.height = Math.round(H * BOKEH_MARGIN);
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2 - stage.centre);
  const iw = x1 - x0;
  const ih = y1 - y0;
  const bar = Math.max(1.2, Math.min(W, H) * 0.0042);
  ctx.strokeStyle = '#f00';
  const line = (ax: number, ay: number, bx: number, by: number, w: number) => { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); };
  const wing = Math.min(px * 0.14, W * 0.035);
  const left = -iw / 2 - wing;
  const right = iw / 2 + wing;
  // Rails behind every line of letters, uprights between them.
  for (const l of block.lines) {
    const inkTop = l.y - block.ascent * 0.66 - midY;
    for (const f of [0, 0.74]) line(left, inkTop + block.ascent * f, right, inkTop + block.ascent * f, bar * 1.25);
  }
  const under = ih / 2 + px * 0.1;
  const deep = under + Math.min(px * 0.2, Math.min(W, H) * 0.075);
  const bays = Math.max(4, Math.round((right - left) / (deep - under)));
  const post = (i: number) => left + ((right - left) * i) / bays;
  for (let i = 0; i <= bays; i++) {
    if (i % 3 === 0 || i === bays) line(post(i), -ih / 2 + px * 0.05, post(i), deep, bar);
    if (i < bays) line(post(i), i & 1 ? deep : under, post(i + 1), i & 1 ? under : deep, bar * 0.9);
  }
  line(left, under, right, under, bar * 1.7);
  line(left, deep, right, deep, bar * 1.7);
  // Two ladder legs run down out of the picture.
  for (const side of [-1, 1]) {
    const x = side * (right - left) * 0.36;
    const w = (deep - under) * 0.36;
    line(x - w, deep, x - w, c.height, bar * 1.6);
    line(x + w, deep, x + w, c.height, bar * 1.6);
    for (let y = deep, k = 0; y < c.height; y += w * 2.4, k++) line(x - w, k & 1 ? y : y + w * 2.4, x + w, k & 1 ? y + w * 2.4 : y, bar * 0.8);
  }
  const tin = document.createElement('canvas');
  tin.width = c.width;
  tin.height = c.height;
  const t = tin.getContext('2d')!;
  t.translate(c.width / 2 - midX, c.height / 2 - stage.centre - midY);
  t.font = fontAt(font, px);
  t.lineJoin = 'round';
  t.lineWidth = Math.max(2, px * 0.028);
  for (const q of block.glyphs) { t.strokeText(q.ch, q.x, q.y); t.fillText(q.ch, q.x, q.y); }
  t.setTransform(1, 0, 0, 1, 0, 0);
  t.globalCompositeOperation = 'source-in';
  t.fillStyle = '#0f0';
  t.fillRect(0, 0, c.width, c.height);
  // The letters are boxes. From below, their undersides show, drawn towards the vanishing point.
  const side = document.createElement('canvas');
  side.width = c.width;
  side.height = c.height;
  const s = side.getContext('2d')!;
  s.drawImage(tin, 0, 0);
  s.globalCompositeOperation = 'source-in';
  s.fillStyle = '#f0f';
  s.fillRect(0, 0, c.width, c.height);
  const thick = Math.max(2, px * 0.045);
  for (let i = thick; i > 0; i -= 1) {
    const k = 1 - (i / thick) * 0.012;
    ctx.drawImage(side, (-c.width / 2) * k, (-c.height / 2 + stage.centre) * k + i, c.width * k, c.height * k);
  }
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(tin, -c.width / 2, -c.height / 2 + stage.centre);
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(tin, -c.width / 2, -c.height / 2 + stage.centre);
  ctx.fillStyle = '#00f';
  for (const b of bulbs) {
    ctx.beginPath();
    ctx.arc(b.x, stage.centre - b.y, radius * 1.45, 0, 7);
    ctx.fill();
  }
  return {
    bulbs, units, radius, pitch,
    plots: plots.map(([l, t, r, b]) => [l * grow - midX, midY - b * grow + stage.centre, r * grow - midX, midY - t * grow + stage.centre]),
    stuff: g.texture(c, { mipmap: true, flip: true }),
  };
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

/* ================================================================================ pieces/bokeh */

/**
 * Bokeh: a city at night through a long lens, and one rooftop sign standing in it.
 *
 * Nothing flies into place. Every lamp has a distance, the lens has a focal length and an aperture,
 * and the only thing that moves is the focus: from the rain on the window, past the sign to the far
 * end of the avenue, and back to the sign.
 */
const params = {
  text: text('深夜', '招牌文字', { max: 30, multiline: true }),
  font: font('700 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  lay: pick('spine', '燈泡排法', { spine: '沿筆畫', edge: '沿輪廓', fill: '鋪滿' }),
  pitch: num(0.05, '燈泡間距', { min: 0.03, max: 0.1, step: 0.002, unit: '字', hint: '相對於字的大小' }),
  bulb: color('#ffb45e', '燈泡顏色'),
  tin: color('#6e2415', '鐵皮顏色', { hint: '字身的烤漆，由燈泡照亮' }),
  street: color('#ff8a2b', '街燈顏色', { hint: '路燈、霧氣與路面的反光' }),
  night: color('#1b100a', '夜色'),
  aperture: num(1.8, '光圈', { min: 1.2, max: 8, step: 0.1, unit: 'f/', hint: '越小，光斑越大、景深越淺' }),
  focal: num(135, '焦距', { min: 85, max: 200, step: 5, unit: 'mm', hint: '越長，遠處的城市壓得越近' }),
  blades: pick('0', '光圈形狀', { '0': '圓形', '7': '七片葉片', '9': '九片葉片' }),
  traffic: num(0.8, '車流', { min: 0, max: 1 }),
  rain: num(0.6, '玻璃雨滴', { min: 0, max: 1, hint: '開頭與結尾對焦在窗上的水珠' }),
  hand: num(0.5, '手持晃動', { min: 0, max: 1 }),
};
type Options = Values<typeof params> & CommonOptions;

/* Distances in dioptres (1 / metres): on this scale a focus ring turns evenly. */
const SIGN = 0.1;
const GLASS = 0.5;
const PASSING = 0.75;

function score(_: Options, n: number): Score {
  const each = Math.min(0.16, 0.6 / n);
  const land = 3.7;
  const rest = 6.2;
  return {
    tracks: {
      focus: { label: '對焦環', keys: [
        { t: 0, v: 0.95, e: [0.35, 0.3, 0.5, 1] }, { t: 0.32, v: 1.01, e: [0.6, 0, 0.7, 0.45] }, { t: 1, v: 0.66, e: [0.32, 0.42, 0.24, 1] },
        { t: 1.9, v: -0.9, e: 'linear' }, { t: 2.2, v: -0.95, e: [0.62, 0, 0.22, 1] }, { t: 2.95, v: 0.2, e: [0.4, 0, 0.3, 1] },
        { t: 3.35, v: -0.09, e: [0.4, 0, 0.3, 1] }, { t: land, v: 0, e: 'linear' },
        { t: rest, v: 0, e: [0.5, 0, 0.5, 1] }, { t: rest + 0.3, v: -0.08, e: [0.62, 0, 0.16, 1] }, { t: rest + 1.7, v: 1.01, e: [0.4, 0, 0.6, 0.8] }, { t: rest + 2.1, v: 0.95 },
      ] },
      light: { label: '點燈', unit: '字', each, keys: [{ t: 2.45, v: 0, e: [0.3, 0.1, 0.6, 1] }, { t: 3.15, v: 1, e: 'hold' }, { t: rest + 0.22, v: 1, e: [0.2, 0.3, 0.6, 0.9] }, { t: rest + 0.95, v: 0 }] },
      surge: { label: '電壓', unit: '×', keys: [{ t: 3, v: 1, e: curves.settle }, { t: 3.4, v: 1.4, e: [0.4, 0, 0.3, 1] }, { t: 4.4, v: 1.1 }] },
      chase: { label: '跑馬燈', keys: [{ t: 3.7, v: -1, e: 'linear' }, { t: 4.45, v: 0, e: [0.3, 0.2, 0.6, 0.85] }, { t: rest - 0.1, v: 1 }] },
      push: { label: '推近', unit: '×', keys: [{ t: 2.2, v: 1, e: curves.swing }, { t: land, v: 1.006, e: [0.3, 0.3, 0.7, 0.8] }, { t: rest, v: 1.03, e: curves.swing }, { t: rest + 1.6, v: 1 }] },
      pass: { label: '前景車燈', keys: [{ t: 1.7, v: 0, e: 'linear' }, { t: 3, v: 1 }] },
      signal: { label: '紅綠燈', keys: [{ t: 0, v: 0, e: 'hold' }, { t: 3.55, v: 1, e: 'hold' }, { t: rest + 0.9, v: 2, e: 'hold' }, { t: rest + 1.6, v: 0 }] },
      grip: { label: '手的力道', keys: [{ t: 0, v: 0.7, e: curves.swing }, { t: 1.4, v: 1.6, e: curves.swing }, { t: 3, v: 1.5, e: curves.settle }, { t: 4.3, v: 0.6, e: curves.swing }, { t: rest + 1.9, v: 0.7 }] },
    },
    marks: [{ t: 1.36, label: '錯過' }, { t: 1.95, label: '遠景' }, { t: land, label: '合焦' }, { t: 4.45, label: '接上' }, { t: rest + 1.75, label: '雨滴' }],
    hold: rest,
    end: rest + 2.1,
  };
}

interface Ring { mine: boolean; v: number; w: number }
/** `fall`: 0 stays, 1 runs all through the film, 2 the one that lets go in the opening, 3 a bead it leaves behind. */
interface Drop { x: number; y: number; r: number; tall: number; wobble: number; fall: number }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const { gl } = g;
  const lights = g.program(bokehLightVert, bokehLightFrag);
  const ground = g.program(quadVert, bokehGroundFrag);
  const pool = g.program(bokehPoolVert, bokehPoolFrag);
  const tin = g.program(quadVert, bokehTinFrag);
  const gather = g.program(quadVert, bokehGatherFrag);
  const raise = g.program(quadVert, bokehRaiseFrag);
  const drop = g.program(bokehDropVert, bokehDropFrag);
  const down = g.program(quadVert, bokehDownFrag);
  const print = g.program(quadVert, bokehPrintFrag);

  const hdr = () => g.target(4, 4, { float: true });
  const scene = hdr();
  // Discs are drawn at a resolution that suits their size: full, half, quarter. Two sets: behind the sign, in front of it.
  const base = hdr();
  const mid = hdr();
  const quarter = hdr();
  const batch = [3600, 3600, 3600].map((n) => new BokehBatch(g, n));
  const front = [1400, 1400, 1400].map((n) => new BokehBatch(g, n));
  const masses = new BokehBatch(g, 160);
  const plates = [hdr(), hdr(), hdr()];
  const pools = hdr();
  const veil = hdr();
  const small = hdr();
  const thumb = hdr();
  const glow = [hdr(), hdr(), hdr()];

  const sodium = [1, 1, 1]; // shared with every street lamp, so a new colour rebuilds nothing
  let city: BokehCity | null = null;
  let sign: BokehSign = { bulbs: [], units: 1, radius: 1, pitch: 1, plots: [], stuff: null };
  let poolMesh: Mesh | null = null;
  let poolData = new Float32Array(0);
  let drops: Drop[] = [];
  let dropMesh: Mesh | null = null;
  let dropData = new Float32Array(0);
  let dropLook = new Float32Array(0);
  let words: Tex | null = null;
  let W = 0;
  let H = 0;

  /** Where the focus ring is without a hand on it. */
  const written = (t: number) => at(host.score, 'focus', Math.min(t, host.opts.exit ? t : host.score.hold));
  // The ring has weight and grease: it follows a finger late, and overshoots a little when it stops.
  const ring = new Sim<Ring>({
    dt: 1 / 240,
    init: () => ({ mine: false, v: 0, w: 0 }),
    clone: (s) => ({ ...s }),
    advance(s, t, input: InputTrack) {
      const q = input.at(t);
      if (q.down && !s.mine) { s.mine = true; s.v = written(t); s.w = 0; }
      if (!s.mine) return;
      const x = clamp(q.x) * 2 - 1;
      const want = q.down ? -Math.sign(x) * Math.abs(x) ** 1.5 * 1.05 : at(host.score, 'focus', Math.min(t, host.score.hold));
      s.w += ((q.down ? 95 : 42) * (want - s.v) - (q.down ? 13 : 7) * s.w) / 240;
      s.v += s.w / 240;
    },
  }, host.input);

  const size = () => {
    // Laid out in device pixels; every shader works in these units, whatever its target's resolution.
    W = Math.max(2, Math.round(host.width * host.dpr));
    H = Math.max(2, Math.round(host.height * host.dpr));
  };
  const unit = () => Math.sqrt(W * H) * 0.79; // frame height of an equally large 8:5 picture

  /** Focal length in px, and blur radius in px per dioptre. */
  const optics = (o: Options, S: number) => {
    const f = o.focal / 1000;
    return { tele: (o.focal / 24) * S, cone: ((((o.focal / o.aperture) * f) / (1 - f * GLASS)) * (S / 24)) / 2 };
  };
  /** Where the avenue vanishes, from the middle of the frame. */
  const stand = (S: number, upright: boolean) => ({ vx: S * (upright ? 0.03 : 0.05), vy: H * (upright ? -0.17 : -0.155) });

  const build = (changed: ReadonlySet<string>) => {
    const { opts: o } = host;
    const has = (...k: string[]) => k.some((n) => changed.has(n));
    const S = unit();
    const upright = H > W;
    if (has('*', 'size', 'font', 'text', 'lay', 'pitch', 'seed')) {
      const box: [number, number] = upright ? [W * 0.8, H * 0.44] : [W * 0.74, H * 0.46];
      sign = buildBokehSign(g, o.text, o.font, o.lay, o.pitch, o.seed, { width: W, height: H, centre: H * (upright ? 0.12 : 0.115), box }, sign.stuff);
      poolMesh?.dispose();
      poolData = new Float32Array(Math.max(1, sign.bulbs.length) * 4);
      poolMesh = g.mesh({ corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) }, bulb: { size: 4, data: poolData, instanced: true } }, ['corner', 'bulb']);
    }
    if (has('*', 'size', 'seed', 'focal')) {
      const tele = (o.focal / 24) * S;
      city = buildBokehCity(o.seed, W / 2 / tele, H / tele, sodium);
    }
    if (has('*', 'size', 'font', 'text', 'lay', 'pitch', 'seed', 'focal', 'aperture')) {
      const lens = optics(o, S);
      hushBokehCity(city!, { tele: lens.tele, cone: lens.cone, ...stand(S, upright) }, sign.plots);
    }
    if (has('*', 'font')) {
      const c = document.createElement('canvas');
      c.width = BOKEH_WORDS.length * 64;
      c.height = 192;
      const ctx = c.getContext('2d')!;
      ctx.font = fontAt(o.font, 54);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      BOKEH_WORDS.forEach((w, i) => [...w].forEach((ch, k, all) => ctx.fillText(ch, i * 64 + 32, 192 * ((k + 0.5) / all.length) + 3)));
      if (words) gl.deleteTexture(words.tex);
      words = g.texture(c, { mipmap: true });
    }
    if (has('*', 'size', 'seed', 'rain')) {
      const next = stream(o.seed + 40);
      const n = Math.round(o.rain * 330 * (W * H) / (S * S * 1.6));
      drops = [];
      for (let i = 0; i < n; i++) {
        const p = next();
        drops.push({ x: (next() - 0.5) * W * 1.06, y: (next() - 0.5) * H * 1.06, r: S * (0.003 + 0.026 * p ** 4 + 0.004 * next()), tall: 1 + 0.35 * p ** 3 * next(), wobble: next() * 6.28, fall: 0 });
      }
      for (let i = 0; i < Math.round(o.rain * 9); i++) drops.push({ x: (next() - 0.5) * W, y: next(), r: S * (0.014 + 0.008 * next()), tall: 1.45, wobble: next() * 6.28, fall: 1 });
      if (o.rain > 0) {
        const x = -W * 0.17;
        const r = S * 0.03;
        // It takes the drops on its way along with it.
        drops = drops.filter((d) => d.fall || Math.abs(d.x - x) > r * 1.3 + d.r || d.y > H * 0.34);
        drops.push({ x, y: H * 0.3, r, tall: 1.5, wobble: 1, fall: 2 });
        for (let y = 0.25; y > -0.5; y -= 0.022 + 0.05 * next()) drops.push({ x: x + (next() - 0.5) * r * 0.9, y: y * H, r: r * (0.1 + 0.22 * next()), tall: 1.15, wobble: next() * 6.28, fall: 3 });
      }
      dropMesh?.dispose();
      dropData = new Float32Array(Math.max(1, drops.length) * 4);
      dropLook = new Float32Array(Math.max(1, drops.length) * 4);
      dropMesh = g.mesh({ corner: { size: 2, data: new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]) }, drop: { size: 4, data: dropData, instanced: true }, look: { size: 4, data: dropLook, instanced: true } }, ['corner', 'drop', 'look']);
    }
  };

  return {
    layout(changed) {
      size();
      host.needFont(host.opts.font, host.opts.text);
      host.needFont(host.opts.font, BOKEH_WORDS.join(''));
      ring.forget(0);
      build(changed);
      return sign.units;
    },
    onInput: (t) => ring.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      // The canvas may be coarser than the layout when the device cannot keep up. Only the targets shrink.
      const cw = g.canvas.width;
      const ch = g.canvas.height;
      const grain = W / cw;
      const S = unit();
      const half = [W / 2, H / 2];
      const upright = H > W;
      const period = s.end;
      const turn = (Math.PI * 2 * clock) / period;

      /* ---- the lens ---- */
      const hands = ring.at(Math.max(0, clock));
      const v = hands.mine ? hands.v : at(s, 'focus', t);
      const focus = Math.max(-0.02, SIGN + (v > 0 ? v * (GLASS - SIGN) : v * SIGN));
      const { tele, cone } = optics(o, S);
      // Breathing: the picture grows a little as the focus comes closer.
      // A dolly moves what is near more than what is far, so the sign comes forward out of its city.
      const push = at(s, 'push', t);
      const zoom = (1 + (focus - SIGN) * 0.11) * (1 + (push - 1) * 0.3);
      const close = (1 + (focus - SIGN) * 0.11) * push;
      const grip = at(s, 'grip', t) * o.hand;
      // Hand-held drift, built from whole turns per loop so the end meets the beginning.
      const sway = (k: number) => {
        let sum = 0;
        for (let i = 1; i <= 7; i++) sum += Math.sin(turn * (i < 5 ? i : i * 3 - 4) + hash(k, i, o.seed) * 6.28) / (i + 0.6) / (i < 5 ? 1 : 3.2);
        return sum;
      };
      const view: BokehView = {
        w: half[0], h: half[1], tele, cone, focus, zoom, ...stand(S, upright),
        sx: sway(1) * S * 0.011 * grip, sy: sway(2) * S * 0.008 * grip,
        mx: sway(3) * 0.05 * o.hand, my: sway(4) * 0.02 * o.hand,
      };
      const far = Math.abs(focus) * cone;
      // Someone rides the exposure: points of light would burn out what discs of light barely show.
      const start = GLASS * cone;
      const gain = 1.25 * ((far * far + 0.018 * start * start) / (1.018 * start * start)) ** 0.36;

      /* ---- the city ---- */
      // Air and asphalt fill the frame at any focus, so the exposure ride must not touch them.
      const air = (gain / 1.25) ** -0.8;
      const nightL = linear(o.night).map((c) => c * air * 1.5);
      const streetL = linear(o.street);
      for (let i = 0; i < 3; i++) sodium[i] = streetL[i];
      const hazeL = streetL.map((c) => c * air);
      const bulbL = linear(o.bulb);
      const limits = still ? [S * 0.05, 1e9] : [S * 0.02, S * (0.045 + 0.03 * quality)];
      const sort = (set: BokehBatch[]) => (x: number, y: number, hx: number, hy: number, ax: number, ay: number, blur: number, round: number, r: number, gr: number, b: number, kind: number) => {
        const c = Math.abs(blur);
        set[c < limits[0] ? 0 : c < limits[1] ? 1 : 2].add(x, y, hx, hy, ax, ay, blur, round, r, gr, b, kind);
      };
      for (const b of batch) b.count = 0;
      for (const b of front) b.count = 0;
      masses.count = 0;
      emitBokehMasses(city!, view, nightL, [hazeL[0] * 0.012 + nightL[0] * 0.3, hazeL[1] * 0.012 + nightL[1] * 0.3, hazeL[2] * 0.012 + nightL[2] * 0.3], masses.add.bind(masses));
      emitBokehCity(city!, view, { clock, period, open: 1 / 48, amount: o.traffic, signal: at(s, 'signal', t), hush: clamp(at(s, 'light', t) * 1.4) }, sort(batch));

      /* ---- the sign ---- */
      const signBlur = (focus - SIGN) * cone;
      const sx = view.sx - view.mx * tele * SIGN * close;
      const sy = view.sy - view.my * tele * SIGN * close;
      const volts = at(s, 'surge', t);
      const emitFront = sort(front);
      // The late lamp buzzes, catches, and that sets the chase off: one bright run down every stroke.
      const chase = at(s, 'chase', t);
      const buzz = Math.floor((chase + 1) * 17);
      const running = chase > 0 ? Math.sin(Math.PI * clamp(chase)) : 0;
      const area = Math.PI * sign.radius * sign.radius;
      sign.bulbs.forEach((b, i) => {
        // The switch reaches this lamp; the filament then takes a moment to heat up.
        // On it sweeps across the character; off, they go one by one, so the word thins out instead of switching.
        const wave = at(s, 'light', t, b.unit) * 1.35 - (t > s.hold ? hash(i, 21, o.seed) : b.order);
        let on = clamp(wave / 0.35);
        on = on * on * (3 - 2 * on);
        on = mix(hash(i, 3, o.seed) < 0.09 ? 0.5 : 0.005, 1, on); // a few were never switched off
        if (b.fault === 1) on = 0.004;
        if (b.fault === 2) on *= chase < 0 ? (hash(buzz, 5, o.seed) < 0.12 + 0.5 * (chase + 1) ? 0.55 : 0.02) : 1 + 1.6 * Math.exp(-chase * 14);
        const heat = clamp(on);
        const lead = chase * 1.35 - b.run;
        on *= 1 + running * (lead > 0 ? 2.2 * Math.exp(-lead * 6) - 0.45 : -0.45);
        const e = on * volts * (0.88 + 0.24 * hash(i, 9)) * 26;
        const x = b.x * close + sx;
        const y = b.y * close + sy;
        const r = sign.radius * close;
        const c = Math.abs(signBlur);
        poolData.set([b.x, b.y, sign.pitch * 2.6, e * 0.021], i * 4);
        if (Math.abs(x) - c - r > half[0] || Math.abs(y) - c - r > half[1]) return;
        // A cool filament is orange, a hot one the colour of its glass.
        emitFront(x, y, r, r, 1, 0, signBlur, 1, e * area * bulbL[0], e * area * bulbL[1] * (0.5 + 0.5 * heat), e * area * bulbL[2] * (0.2 + 0.8 * heat), 3);
      });

      // Something drives past just outside the window, far too close to be anything but light.
      const pass = at(s, 'pass', t);
      if (pass > 0 && pass < 1) {
        const speed = (at(s, 'pass', t + 1 / 96) - at(s, 'pass', t - 1 / 96)) * W * 1.9;
        const blur = (focus - PASSING) * cone;
        const lamps: [number, number, number, readonly number[]][] = [[0, -0.16, 0.009, [1, 0.74, 0.46]], [-0.17, -0.1, 0.007, [1, 0.4, 0.09]], [-0.78, -0.18, 0.008, [1, 0.06, 0.025]]];
        for (const [lag, y, r, tint] of lamps) {
          const reach = S * r + Math.abs(blur);
          const e = Math.PI * reach * reach * 0.46 / gain;
          emitFront((pass * 1.9 - 0.65) * W + lag * S - half[0] * 0.4, y * S + sy, S * r + Math.abs(speed) / 2, S * r, 1, 0, blur, 1, e * tint[0], e * tint[1], e * tint[2], 0);
        }
      }

      /* ---- draw ---- */
      const small4 = [Math.ceil(cw / 4), Math.ceil(ch / 4)];
      const lens = { view: half, fringe: cone * 0.0006, blades: Number(o.blades), horizon: [view.vx * zoom + view.sx, view.vy * zoom + view.sy], ground: 6 * view.tele * zoom, tele: view.tele * zoom, words: words!, solid: 0 };
      /** Add the soft discs of a set to a half-size target, the largest by way of a quarter-size one. */
      const discs = (set: BokehBatch[], target: Target) => {
        g.blend('add');
        if (set[2].count) {
          g.resize(quarter, small4[0], small4[1]);
          g.begin(quarter);
          lights.use({ ...lens, res: 4 * grain });
          set[2].draw();
          g.begin(target, null);
          raise.use({ src: quarter, weight: 1 });
          g.draw();
        }
        g.begin(target, null);
        lights.use({ ...lens, res: 2 * grain });
        set[1].draw();
      };

      const pw = Math.round(W * BOKEH_MARGIN);
      const ph = Math.round(H * BOKEH_MARGIN);
      const tw = Math.round(pw / grain);
      const th = Math.round(ph / grain);
      if (sign.stuff) {
        poolMesh!.update('bulb', poolData);
        g.resize(pools, tw >> 2, th >> 2);
        g.begin(pools);
        g.blend('add');
        pool.use({ view: [pw / 2, ph / 2] });
        g.draw(poolMesh!, gl.TRIANGLE_STRIP, sign.bulbs.length);
      }

      g.resize(base, small4[0] * 2, small4[1] * 2);
      g.blend('off');
      g.begin(base);
      const wet = sign.stuff ? 0.25 : 0;
      ground.use({
        view: half, vanish: lens.horizon, tele: lens.tele, eye: 6, blur: far, unit: S, night: nightL.slice(0, 3), street: hazeL.slice(0, 3),
        pools, sign: [pw / 2, ph / 2, sx, sy], lamp: [bulbL[0] * wet, bulbL[1] * wet * 0.72, bulbL[2] * wet * 0.5],
      });
      g.draw();
      g.blend('over');
      lights.use({ ...lens, blades: 0, res: 2 * grain, solid: 1 });
      masses.draw();
      discs(batch, base);

      // The sign's own plane, at a resolution that matches how sharp it will be.
      const tier = Math.abs(signBlur) < S * 0.012 ? 0 : Math.abs(signBlur) < S * 0.035 ? 1 : 2;
      const plate = plates[tier];
      if (sign.stuff) {
        g.resize(plate, tw >> tier, th >> tier);
        g.blend('off');
        g.begin(plate);
        tin.use({ stuff: sign.stuff, pools, texel: [1 / pw, 1 / ph], reach: S * 0.03, tin: linear(o.tin).slice(0, 3), lamp: [bulbL[0] * 2.5, bulbL[1] * 2.5, bulbL[2] * 2.5], ambient: [streetL[0] * 0.10 + 0.01, streetL[1] * 0.10 + 0.012, streetL[2] * 0.10 + 0.014] });
        g.draw();
      }

      const plane = { src: plate, view: half, plane: [pw / 2, ph / 2], shift: [sx, sy], zoom: close, blur: Math.abs(signBlur), taps: still ? 72 : 20 + 16 * quality };
      const veiled = tier > 0; // blurred enough to be gathered at half size
      if (sign.stuff && veiled) {
        g.resize(veil, base.width, base.height);
        g.blend('off');
        g.begin(veil);
        gather.use(plane);
        g.draw();
      }

      const ahead = front[1].count + front[2].count > 0;
      if (ahead) {
        g.resize(mid, base.width, base.height);
        g.begin(mid);
        discs(front, mid);
      }

      g.resize(scene, cw, ch);
      g.blend('off');
      g.begin(scene);
      raise.use({ src: base, weight: 1 });
      g.draw();
      g.blend('add');
      lights.use({ ...lens, res: grain });
      batch[0].draw();
      if (sign.stuff) {
        g.blend('over');
        veiled ? gather.use({ src: veil, view: half, plane: half, shift: [0, 0], zoom: 1, blur: 0 }) : gather.use(plane);
        g.draw();
      }
      g.blend('add');
      if (ahead) {
        raise.use({ src: mid, weight: 1 });
        g.draw();
      }
      lights.use({ ...lens, res: grain });
      front[0].draw();

      /* ---- rain on the window ---- */
      g.resize(small, small4[0], small4[1]);
      g.blend('off');
      g.begin(small);
      down.use({ src: scene, texel: [1.5 / cw, 1.5 / ch], knee: 0 });
      g.draw();
      const glassBlur = Math.abs(focus - GLASS) * cone;
      if (drops.length && glassBlur < S * 0.045) {
        // A drop shrinks the whole view into a few pixels, so it reads from a small copy.
        g.resize(thumb, Math.ceil(cw / 10), Math.ceil(ch / 10));
        g.begin(thumb);
        down.use({ src: small, texel: [2 / small.width, 2 / small.height], knee: 0 });
        g.draw();
        g.begin(scene, null);
        g.blend('over');
        const age = ((clock % period) + period) % period;
        // One drop has grown too heavy: it slips, catches, then runs, and a string of beads stays behind.
        const slip = clamp((age - 0.04) / 0.22) * 0.05 + Math.max(0, age - 0.42) ** 2 * 1.5;
        const swell = clamp((age - (period - 1.5)) / 1.3);
        drops.forEach((d, i) => {
          let { y, r } = d;
          if (d.fall === 2) {
            if (age > period / 2) r *= 0.35 + 0.65 * swell * swell * (3 - 2 * swell);
            else y -= slip * H;
          } else if (d.fall === 3) {
            if (age > period / 2 || y < H * (0.3 - slip) + S * 0.03) r = 0;
          } else if (d.fall) {
            // Runners cling, let go, cling again.
            const u = (((d.y + clock / period) % 1) + 1) % 1;
            y = (0.62 - 1.24 * (u + (Math.sin(u * Math.PI * 10 + d.wobble) * 0.85) / (Math.PI * 10))) * H;
          }
          dropData.set([r ? d.x * zoom + view.sx * 0.4 : 1e6, y * zoom + view.sy * 0.4, r, d.tall], i * 4);
          dropLook.set([glassBlur, d.wobble, 0, 0.94], i * 4);
        });
        dropMesh!.update('drop', dropData);
        dropMesh!.update('look', dropLook);
        drop.use({ view: half, scene: thumb });
        g.draw(dropMesh!, gl.TRIANGLE_STRIP, drops.length);
      }

      /* ---- print ---- */
      g.blend('off');
      let from = small;
      glow.forEach((q, i) => {
        g.resize(q, Math.max(2, cw >> (i + 3)), Math.max(2, ch >> (i + 3)));
        g.begin(q);
        down.use({ src: from, texel: [1 / from.width, 1 / from.height], knee: i ? 0 : 2.2 / gain });
        g.draw();
        from = q;
      });
      // Fold the wide halos into the tight one, so the print reads a single small picture.
      g.blend('add');
      for (let i = 1; i >= 0; i--) {
        g.begin(glow[i], null);
        raise.use({ src: glow[i + 1], weight: 1 });
        g.draw();
      }
      g.blend('off');
      g.begin(null);
      print.use({ scene, glow: glow[0], view: [cw / 2, ch / 2], gain, bloom: 1 + 0.4 * clamp(at(s, 'light', t) * 1.4), reel: Math.floor(clock * 24) % 97, night: linear(o.night).slice(0, 3) });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

const bokeh = define({
  id: 'bokeh',
  params,
  score,
  mount,
  poster: 0.8,
  ratio: 0.625,
  interactive: 'press',
  settle: 3,
  say: (o) => o.text,
});

export type BokehOptions = NonNullable<Parameters<typeof bokeh>[1]>;
export type { Piece, ScoreEdit, Key, Ease };
export { bokeh };
