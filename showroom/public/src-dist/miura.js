/**
 * 三浦摺  Miura
 * 推兩個角，整張畫面沿同一組摺線收成一塊，翻身落地，再一口氣拉開成下一張。
 *
 * Overshoot，MIT 授權，Copyright (c) Overshoot contributors。單一檔案，沒有相依套件。
 *
 *   <div id="stage" style="height: 480px"></div>
 *
 *   import { miura } from './miura.js';   // 寫在 type="module" 的 script 裡
 *   const piece = miura('#stage', { from: './before.jpg', to: './after.jpg' });
 *
 * 網頁　要經過 http 伺服器（例如 npx serve）；直接點兩下 HTML 檔，瀏覽器會擋下 import。
 * React　用同一批檔案裡的 react.tsx：<Overshoot of={miura} style={{ height: 480 }} />，選項寫成屬性。
 * 高度　作品填滿容器，請給容器 height。沒有高度，或只寫 min-height 時，舞台維持 1.6:1。
 *
 * 環境　需要 WebGL2。沒有、或顯示卡中途斷線時，同樣的字改用 Canvas 2D 繼續動，piece.failed 是 true，piece.why 寫原因；接得回來就自動接回。一頁最好不超過八件。
 * 手勢　拖曳與輕點會錄進時間軸，循環時回到示範動作；手指直向滑動仍是捲動頁面。不要互動就設 interactive: false。
 * 無障礙　系統開了「減少動態效果」時不自動播放，停在代表畫面；程式呼叫 play() 仍然會播。
 *
 * 方法　play() pause() replay() seek(秒) set({ 選項 }) destroy()　seek(秒, true) 會立刻畫完才返回
 * 讀取　time duration playing score failed why　rate 可寫　await piece.ready 等到字體與第一格就緒
 * 事件　piece.on('end', fn) 會傳回取消用的函式：ready play pause tick loop end take change fail recover
 * 輸出　ghost(秒) 取一格，capture({ width, height, fps }, 每格呼叫) 逐格輸出
 * 時間　傳 score: { tracks: { 軌道: { keys: [{ t: 秒, v: 值, e: 曲線 }] } } } 改節奏；曲線是 [x1, y1, x2, y2]、{ spring: [次數, 阻尼] }、'linear' 或 'hold'
 * 軌道　fold 摺合、lift 離地、turn 翻身、camera 鏡頭、jolt 落地重量、flip 翻頁、lean 回程側傾
 * 拿掉元素前先呼叫 destroy()，畫布、監聽與 WebGL 資源才會釋放。
 *
 * · 停下時摺線完全消失，前後兩張都是原圖。圖片、影片、截圖都能用；深色圖片請配淺桌面，紙塊才看得清楚。
 * · 長邊永遠是收得最緊的方向，直幅會自動改成上下收。
 * · 格數少、餘波小像厚紙板；格數多、先後差大像薄箔。桌面只在摺起來時露出。
 * · 開始前停留設 0 可以直接接在點擊上。
 *
 * 選項
 *   from         ''                    網址、<img>、<canvas>、<video>  前
 *   to           ''                    網址、<img>、<canvas>、<video>  後
 *   wait         0.9                   0–4 秒                    開始前停留
 *   cols         12                    4–20                      長邊摺數：沿長邊的格數，收合後幾乎沒有寬度
 *   rows         7                     3–12                      短邊摺數：格數越少，收成的紙塊越高
 *   slant        24                    8–40 °                    斜角：摺線歪多少；越歪，短邊收得越少
 *   travel       0.5                   0–1                       先後差：兩個角比中間早多少動；0 = 整張同時
 *   ripple       0.6                   0–1                       餘波：攤平後紙面回彈的幅度
 *   lining       '#f0240a'             顏色                      背面顏色
 *   sheen        0.45                  0–1                       紙面光澤：0 = 粗面紙，1 = 上光紙
 *   tilt         44                    0–62 °                    鏡頭傾角：紙塊收緊時鏡頭壓低多少；0 = 始終俯視
 *   ground       '#c4c4c2'             顏色                      桌面顏色
 *   light        -108                  -180–180 °                主燈方向：0 = 從上方來，負值偏左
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

const num = (value, label, s) => ({ kind: 'num', default: value, label, step: 0.01, ...s });
const color = (value, label, s = {}) => ({ kind: 'color', default: value, label, ...s });
const flag = (value, label, s = {}) => ({ kind: 'flag', default: value, label, ...s });
const pick = (value, label, of, s = {}) => ({ kind: 'pick', default: value, label, of, ...s });
/** An address, an element that is already loaded, or nothing: then a plain card stands in. */
const media = (value, label, s = {}) => ({ kind: 'media', default: value, label, ...s });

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
};

/* ================================================================================== core/input */

/**
 * Pointer input as a recording. Pieces never read the live pointer: they ask what the pointer was
 * doing at time t. A built-in demo pass, a live gesture and a replayed gesture are the same thing,
 * so anything you do with your finger can be scrubbed afterwards.
 */

const nobody = { t: 0, x: 0.5, y: 0.5, down: false, over: false };

class InputTrack {
  touches = [];
  /** Only components have these. */
  signals = [];
  constructor(touches = []) {
    this.touches = touches.slice();
  }
  /** Sample and hold: the latest touch at or before t. Never interpolates towards the future. */
  at(t) {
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
  record(touch) {
    const a = this.touches;
    while (a.length && a[a.length - 1].t >= touch.t) a.pop();
    a.push(touch);
  }
  /** The signals after `from`, up to and including `to`. */
  sent(from, to) {
    return this.signals.length ? this.signals.filter((s) => s.t > from && s.t <= to) : this.signals;
  }
  get last() {
    const [a, b] = [this.touches, this.signals];
    return Math.max(a.length ? a[a.length - 1].t : 0, b.length ? b[b.length - 1].t : 0);
  }
}

/* =================================================================================== core/font */

/** Put a size into a font given as '900 "Noto Sans TC", sans-serif'. */
const fontAt = (spec, px) => {
  const head = /^((?:(?:normal|italic|oblique|bold|[1-9]\d\d)\s+)*)/.exec(spec)[1];
  return `${head}${px}px ${spec.slice(head.length)}`;
};

/* ==================================================================================== core/gpu */

/**
 * What the graphics card has been through, for every piece on the page. A copy you can read or hand
 * to someone is `gpuReport()`; the pieces themselves use the rest to notice trouble and get over it.
 */

const gpuNotes = [];
const watchers = new Set();
function gpuNote(id, what, detail = '') {
  const last = gpuNotes[gpuNotes.length - 1];
  if (last && last.id === id && last.what === what && last.detail === detail) return;
  gpuNotes.push({ at: Math.round(performance.now()), id, what, detail });
  if (gpuNotes.length > 200) gpuNotes.splice(20, 1); // the first troubles say the most
  watchers.forEach((fn) => fn());
}
const backends = new WeakMap();

/* ================================================================================== core/glyph */

let seg;
function graphemes(s) {
  seg ??= typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter('zh-Hant', { granularity: 'grapheme' }) : null;
  return seg ? Array.from(seg.segment(s), (p) => p.segment) : Array.from(s);
}

const isCjk = (ch) => /[\u2e80-\u303f\u3040-\u30ff\u3100-\u312f\u31a0-\u31ef\u3400-\u9fff\uf900-\ufaff\ufe30-\ufe4f\uff00-\uffef]|[\ud840-\ud888]/.test(ch);

/* ============================================================================= core/understudy */

/**
 * Goes on stage when a piece cannot use the graphics card: the same words in the same type and
 * colours, moving on the same clock, drawn with nothing but a 2D canvas. Pure in t, like the piece.
 */
function understudy(root) {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;';
  root.append(canvas);
  const ctx = canvas.getContext('2d');
  const pick = (o, names) => names.map((n) => o[n]).find((v) => typeof v === 'string' && !!v) ?? '';
  const swing = (x) => 1 - Math.exp(-6.5 * x) * Math.cos(9 * x); // over the mark, back, still
  return {
    canvas,
    /** For a transition: the two pictures change places around `mid`, and back again on the way out. */
    swap(plates, from, to, w, h, dpr, t, mid, hold, end) {
      const [W, H] = [Math.max(1, Math.round(w * dpr)), Math.max(1, Math.round(h * dpr))];
      if (canvas.width !== W) canvas.width = W;
      if (canvas.height !== H) canvas.height = H;
      const ease = (x) => { const u = Math.min(1, Math.max(0, x)); return u * u * u * (u * (u * 6 - 15) + 10); };
      const back = ease((t - hold) / Math.max(0.3, (end - hold) * 0.8));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (back > 0) plates.standin(ctx, to, from, w, h, back);
      else plates.standin(ctx, from, to, w, h, ease((t - mid) / 0.9 + 0.5));
    },
    draw(o, say, w, h, dpr, t, hold, end) {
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
};

const bezierAxis = (a, b, u) => {
  const v = 1 - u;
  return 3 * v * v * u * a + 3 * v * u * u * b + u * u * u;
};

function solveBezier([x1, y1, x2, y2], x) {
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

function solveSpring([n, damp], x) {
  // A damped cosine, corrected so it is exactly 0 at x=0 and exactly 1 at x=1.
  const k = 2 + damp * 10;
  const w = (n + 0.25) * 2 * Math.PI;
  const f = (p) => 1 - Math.exp(-k * p) * (Math.cos(w * p) + (k / w) * Math.sin(w * p));
  return f(x) + (1 - f(1)) * x * x * x;
}

/** Evaluate an ease at progress p. p is clamped, the result is not. */
function ease(e, p) {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  if (!e || e === 'linear') return p;
  if (e === 'hold') return 0;
  if ('spring' in e) return solveSpring(e.spring, p);
  return solveBezier(e, p);
}

/* ================================================================================== core/score */

function mergeScore(base, edit) {
  if (!edit) return base;
  const tracks = {};
  for (const id in base.tracks) {
    const e = edit.tracks?.[id];
    tracks[id] = e ? { ...base.tracks[id], ...e } : base.tracks[id];
  }
  return { ...base, tracks, hold: edit.hold ?? base.hold, end: edit.end ?? base.end };
}

/** Value of a key list at time t. Constant before the first key and after the last. */
function sampleKeys(keys, t) {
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
function at(score, id, t, i = 0) {
  const track = score.tracks[id];
  if (!track) throw new Error(`overshoot: no track "${id}"`);
  return sampleKeys(track.keys, t - (track.each ?? 0) * i);
}

/* ================================================================================== core/piece */

/* One requestAnimationFrame for every piece made from this file. It stops when nothing is moving. */
const running = new Set();
let raf = 0;
const beat = (now) => {
  raf = running.size ? requestAnimationFrame(beat) : 0;
  for (const fn of [...running]) fn(now);
};
const start = (fn) => {
  running.add(fn);
  if (!raf) raf = requestAnimationFrame(beat);
};

const steps = [1, 0.7, 0.48, 0.3, 0.18];
/** Options that never change a picture: no layout needed. */
const clockOnly = new Set(['speed', 'loop', 'rest', 'trigger', 'quality', 'interactive', 'keepTake']);
/** How long autoplay and `ready` wait for web fonts before going on without them. */
const patience = 2500;
const within = (ms, ...all) => Promise.race([Promise.all(all), new Promise((r) => setTimeout(r, ms))]);

/** Turn a definition into something you call with an element. */
function define(def) {
  const defaults = {};
  for (const [k, p] of Object.entries({ ...commonParams, ...def.params })) defaults[k] = p.default;

  /** Drop undefined, turn '500' into 500, and say so when a name is wrong. */
  const tidy = (o) => {
    const out = {};
    for (const [k, v] of Object.entries(o)) {
      if (v === undefined) continue;
      if (!(k in defaults)) { console.warn(`overshoot: ${def.id} has no option "${k}". It knows: ${Object.keys(defaults).join(', ')}`); continue; }
      out[k] = typeof defaults[k] === 'number' ? (Number.isFinite(Number(v)) ? Number(v) : defaults[k]) : v;
    }
    return out;
  };

  const create = (target, options = {}) => {
    const el = typeof target === 'string' ? document.querySelector(target) : target;
    if (!el) throw new Error(`overshoot: nothing matches "${target}"`);

    let { score: edit, ...given } = options;
    let opts = { ...defaults, ...tidy(given) };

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
    const canvases = [];
    const listeners = new Map();
    const emit = (e) => listeners.get(e)?.forEach((fn) => {
      // A mistake in somebody's callback must not stop the clock.
      try { fn(); } catch (err) { reportError(err); }
    });

    let width = 0;
    let height = 0;
    let fixed = null; // set while capturing
    let tier = matchMedia('(pointer: coarse)').matches ? 1 : 0; // phones start one step down and climb if they can
    let still = true;
    let units = 1;
    let score;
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
    let extra = null;
    let loaded = false; // the take came from loadTake()
    let dirty = true;
    let dead = false;
    let resting = 0;
    let lastSeek = -1e9;
    let draft = false; // scrubbing fast: draw at playing quality, refine when the hand stops
    let refine = 0;
    let takeEnd = 0; // > 0 while a recorded gesture is in charge
    let pending = new Set(['*']);

    const input = new InputTrack();
    /**
     * How much this graphics card may be asked for in one go, 0..1. Nobody knows the card in advance, and
     * one frame that takes seconds makes Windows reset it, so the first frame is a modest one with a stopwatch on it.
     */
    let allow = 0.3;
    let proven = false;
    let watch = null;
    let checks = 3; // frames that are still examined for errors after a change
    const quality = () => opts.quality || (fixed ? 1 : Math.min(still ? 1 : steps[tier], renderer && !failed && onCard() ? allow : 1));
    const baseDpr = () => (fixed ? fixed.scale : Math.min(2, window.devicePixelRatio || 1));
    const live = () => !!def.control && opts.live;
    const scrolled = () => !!def.scroll && opts.scroll;
    /** Nobody plays the score: time only passes while something moves by itself. */
    const free = () => live() || scrolled();
    let share = 0; // how far the page has been scrolled past the piece
    /** Two pictures, one becoming the other. */
    const pair = !!def.media && 'from' in def.params;
    const length = () => (free() ? takeEnd : score ? Math.max(opts.exit && !takeEnd ? score.end : score.hold, takeEnd) : 0);

    const host = {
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
        const p = plates.get(key, opts[key], w, h, sharp());
        if (p.wait) fonts.push(p.wait);
        return p;
      },
      invalidate: () => wake(),
      get live() { return live(); },
      get scrolled() { return scrolled(); },
      get focused() { return hands?.focused ?? false; },
    };
    const fonts = [];
    const plates = def.media?.(() => { if (!dead) mark('media'); });
    /** Pictures are made once, for the full resolution, whatever the quality of the moment. */
    const sharp = () => Math.min(baseDpr(), 2400 / Math.max(width, height, 1));
    const wanted = new Set();
    // A stylesheet may bring the font after the piece exists.
    const lateFont = (e) => {
      const names = e.fontfaces.map((f) => f.family.replace(/["']/g, ''));
      if (names.some((n) => [...wanted].some((w) => w.includes(n)))) mark('font');
    };
    document.fonts?.addEventListener('loadingdone', lateFont);

    /* The renderer is made when the piece first gets near the screen, or when someone asks for it. */
    let renderer = null;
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
        const said = String(err?.message ?? err);
        fail(said, /^shader/.test(said) ? 'compile' : 'refused', !/^shader/.test(said));
      }
    };
    /** Without the graphics card the show goes on with a stand-in, on the same clock. */
    const fail = (reason, what, hope) => {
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
      if (hope && wait) { tries++; again = setTimeout(retry, wait); }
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
      if (fixed || document.hidden) { again = setTimeout(retry, 1500); return; }
      strip();
      mount();
      mark('*');
    };
    /** Compiling goes on beside the page. Nothing that needs the shaders may be asked before it is over. */
    const busy = () => canvases.some((c) => backends.get(c)?.busy());

    /* ---- drawing ---- */
    function mark(what) {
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
      if (def.control) { held = now(); hands?.show(held, false); }
      emit('change');
    }
    /** An error out of a renderer: the card's fault is survived, anything else is a mistake that must be seen. */
    function stumble(err) {
      const said = String(err?.message ?? err);
      if (canvases.some((c) => backends.get(c)?.lost())) return lose();
      const mute = /^the driver would not link/.test(said); // on its way down: worth another try
      if (!(mute || /^shader/.test(said)) || !onCard()) throw err;
      fail(said, mute ? 'draw' : 'compile', mute);
    }
    function paint(t, must = false) {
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
    function examine(asked, from) {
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
    const proofs = [];
    let worst = 0;
    let touchUps = 2;
    let since = 0; // frames since the stopwatch last ran

    /** Below a few pixels there is nothing to lay out. */
    const roomy = () => width >= 24 && height >= 24;

    /* ---- clock ---- */
    let before = 0;
    function frame(now) {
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
    function govern(gap) {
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
    const seek = (t, at = false) => {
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
      if (draft) refine = setTimeout(() => { draft = false; wake(); }, 130);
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
    let held;
    /** A signal counts from the moment it is sent, not from the next frame on. */
    const heard = () => (input.signals.length && takeEnd ? Math.max(time, input.signals[input.signals.length - 1].t + 0.01) : time);
    const now = () => (def.control ? renderer?.value?.(heard()) ?? held ?? opts.value : undefined);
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
    const send = (value, page) => {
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
    const off = [];
    const listen = (type, fn, o) => {
      root.addEventListener(type, fn, o);
      off.push(() => root.removeEventListener(type, fn, o));
    };
    if (def.interactive && opts.interactive) {
      const touch = def.touch ?? 'pan-y';
      root.style.touchAction = touch;
      let finger = -1;
      let fresh = null; // how things were before this finger began a take
      let maybe = null; // a touch that may still turn out to be a scroll
      const spot = (e) => {
        const r = root.getBoundingClientRect();
        return r.width ? { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height } : null;
      };
      const record = (e, down, over) => {
        const at = spot(e);
        if (!at || !renderer || !opts.interactive || opts.disabled) return;
        begin();
        // When frames come slowly the clock may stand between press and release: both must stay on the record.
        const last = input.touches[input.touches.length - 1];
        const t = !down && last?.down && last.t >= time ? last.t + 0.03 : time + 1e-4;
        input.record({ t, ...at, down, over });
        extend();
      };
      let since = 0;
      let lift = 0;
      const press = (e) => {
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
        maybe = { e, timer: setTimeout(() => press(e), 160) };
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
        if (short > 0) lift = setTimeout(up, short);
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
    const paper = def.scroll?.({ root, opts: () => opts, moved(to) {
      if (!scrolled() || to === share) return;
      share = to;
      draft = true;
      clearTimeout(refine);
      refine = setTimeout(() => { draft = false; wake(); }, 130);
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
    const sized = [];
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

    let booting = null;
    const boot = () => (booting ??= (async () => {
      if (!roomy()) await new Promise((r) => sized.push(r));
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
      if (!proven && watch) await within(3000, new Promise((f) => proofs.push(f)));
      if (dead) return;
      if (!fixed && !playing) { still = true; paint(time); }
      emit('ready');
    })());
    let queue = Promise.resolve();

    const piece = {
      el,
      root,
      get duration() { relayoutIfSized(true); return length(); },
      get time() { return time; },
      get playing() { return playing; },
      get taken() { return takeEnd > 0; },
      get score() { relayoutIfSized(true); return score ?? def.score(opts, 1); },
      get units() { return units; },
      get options() { return { ...opts, score: edit }; },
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
        if (entries.some(([k, v]) => opts[k] !== v && !clockOnly.has(k))) settleDown();
        const wound = 'scroll' in next || 'screens' in next;
        for (const [k, v] of entries) {
          if (opts[k] === v) continue;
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
          const v = hands.clean(asked[1]);
          if (v !== now()) { held = v; hands.show(v, false); send(v, true); }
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
        listeners.get(event).add(fn);
        return () => listeners.get(event)?.delete(fn);
      },
      ghost(t) {
        const was = still;
        still = true;
        paint(t, true);
        const copy = art.cloneNode(true);
        const from = art.querySelectorAll('canvas');
        copy.querySelectorAll('canvas').forEach((c, i) => {
          c.width = from[i].width;
          c.height = from[i].height;
          if (c.width && c.height) c.getContext('2d').drawImage(from[i], 0, 0);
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

/* ================================================================================== core/media */

/**
 * Pictures from outside. A transition is given two of them, and gets each back as a plate: a canvas of
 * exactly the stage's size, already cropped to fill it. One texture upload, and 0..1 is the whole stage.
 */

const scenes = new Map();
const loads = new Map();
const isFilm = (src) => /\.(mp4|webm|mov|m4v)([?#]|$)|#video$/i.test(src);

function load(src) {
  const known = loads.get(src);
  if (known) return known;
  const el = isFilm(src) ? document.createElement('video') : new Image();
  // Without this a picture from another address could be shown but never drawn by the graphics card.
  if (!/^(blob|data):/.test(src)) el.crossOrigin = 'anonymous';
  const entry = { el, state: 'loading', wait: Promise.resolve() };
  entry.wait = new Promise((done) => {
    const end = (state) => () => {
      if (entry.state === 'loading') entry.state = state;
      if (state === 'broken') console.warn(`overshoot: cannot use the picture "${src.slice(0, 120)}". Check the address; a picture from another site needs its permission (CORS).`);
      done();
    };
    el.addEventListener(el instanceof HTMLImageElement ? 'load' : 'loadeddata', end('here'), { once: true });
    el.addEventListener('error', end('broken'), { once: true });
  });
  if (el instanceof HTMLVideoElement) {
    el.muted = el.loop = el.playsInline = el.autoplay = true;
    el.preload = 'auto';
  }
  el.src = src.replace(/#video$/, '');
  if (el instanceof HTMLVideoElement) el.play().catch(() => { /* not allowed to play by itself: its first frame will do */ });
  loads.set(src, entry);
  return entry;
}

/** What is shown until there is a picture: a poster with one letter, light or dark. */
function card(ctx, w, h, second) {
  const s = Math.min(w, h);
  ctx.fillStyle = second ? '#f4f4f2' : '#0a0a0a';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = second ? '#0a0a0a' : '#f4f4f2';
  ctx.font = `900 ${s * 1.18}px "Helvetica Neue", Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(second ? 'B' : 'A', w * (second ? 0.62 : 0.38), h / 2 + s * 0.42);
}

const sizeOf = (p) => (p instanceof HTMLImageElement ? [p.naturalWidth, p.naturalHeight] : p instanceof HTMLVideoElement ? [p.videoWidth, p.videoHeight] : [p.width, p.height]);
const usable = (p) => (p instanceof HTMLImageElement ? p.complete && p.naturalWidth > 0 : p instanceof HTMLVideoElement ? p.readyState >= 2 : p.width > 0);

const mediaKit = (changed) => {
  const kept = new Map();
  return {
    get(key, src, width, height, scale) {
      let k = kept.get(key);
      if (!k) kept.set(key, (k = { canvas: document.createElement('canvas'), version: 0, sign: '', src: null }));
      k.wait = undefined;
      const scene = typeof src === 'string' ? scenes.get(src) : undefined;
      let picture = typeof src === 'string' ? null : src;
      if (typeof src === 'string' && src && !scene) {
        const got = load(src);
        if (got.state === 'here') picture = got.el;
        else if (got.state === 'loading') k.wait = got.wait;
      } else if (scene && !scene.here) {
        scene.wait ??= scene.fetch().then(() => {}, (e) => console.warn(`overshoot: ${String(src)} is not complete`, e)).then(() => { scene.here = true; });
        k.wait = scene.wait;
      } else if (picture && !usable(picture)) {
        const el = picture;
        k.wait = new Promise((r) => { for (const e of ['load', 'loadeddata', 'error']) el.addEventListener(e, () => r(), { once: true }); });
        picture = null;
      }
      const [w, h] = [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))];
      const when = picture instanceof HTMLVideoElement ? picture.currentTime : 0;
      const sign = `${w}x${h} ${picture || scene?.here ? 1 : 0} ${when}`;
      if (sign === k.sign && src === k.src) return k;
      if (k.wait) void k.wait.then(changed);
      k.sign = sign;
      k.src = src;
      k.canvas.width = w;
      k.canvas.height = h;
      const ctx = k.canvas.getContext('2d');
      if (picture) {
        const [pw, ph] = sizeOf(picture);
        const fill = Math.max(w / pw, h / ph);
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(picture, (w - pw * fill) / 2, (h - ph * fill) / 2, pw * fill, ph * fill);
      } else {
        ctx.scale(scale, scale);
        if (scene?.here) scene.paint(ctx, width, height);
        else card(ctx, width, height, key === 'to');
      }
      k.version++;
      return k;
    },
    standin(ctx, from, to, w, h, share) {
      ctx.drawImage(to, 0, 0, w, h);
      if (share >= 1) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w * (1 - share), h);
      ctx.clip();
      ctx.drawImage(from, -w * share * 0.35, 0, w, h);
      ctx.restore();
    },
  };
};

/* ===================================================================================== core/gl */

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
  gl;
  /** Render targets may hold half floats (nearly everywhere). */
  half;
  trash = [];
  /** Programs nobody has asked about yet: the browser may still be compiling them on other threads. */
  waiting = new Set();
  parallel;

  canvas;

  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    let why = '';
    const hear = (e) => { why = e.statusMessage; };
    canvas.addEventListener('webglcontextcreationerror', hear);
    const gl = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, ...opts });
    canvas.removeEventListener('webglcontextcreationerror', hear);
    if (!gl) throw new Error(why || 'WebGL2 is not available');
    this.gl = gl;
    this.parallel = gl.getExtension('KHR_parallel_shader_compile');
    backends.set(canvas, {
      busy: () => !gl.isContextLost() && [...this.waiting].some((p) => !gl.getProgramParameter(p, this.parallel.COMPLETION_STATUS_KHR)),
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

  program(vert, frag) {
    const { gl } = this;
    const p = gl.createProgram();
    const shaders = ([[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]).map(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src.trim());
      gl.compileShader(s);
      gl.attachShader(p, s);
      return s;
    });
    gl.linkProgram(p);
    if (this.parallel) this.waiting.add(p);
    this.trash.push(() => gl.deleteProgram(p));
    let slots = null;
    /** Asking how it went makes the browser wait for the compiler, so nobody asks before the first use. */
    const settle = () => {
      const out = new Map();
      this.waiting.delete(p);
      if (gl.isContextLost()) return out;
      if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
        const said = shaders.map((s) => (gl.getShaderParameter(s, gl.COMPILE_STATUS) ? '' : gl.getShaderInfoLog(s))).join('') || gl.getProgramInfoLog(p) || '';
        if (!gl.isContextLost()) throw new Error(said.trim() ? `shader: ${said.trim().slice(0, 600)}` : 'the driver would not link, and gave no reason'); // no reason: it was on its way down
        return out;
      }
      shaders.forEach((s) => gl.deleteShader(s));
      let unit = 0;
      const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0;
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
            const a = v;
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
    src,
    o = {},
  ) {
    const { gl } = this;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    let width;
    let height;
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
      width = src.width;
      height = src.height;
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
  target(width, height, o = {}) {
    const { gl } = this;
    const tex = gl.createTexture();
    const fbo = gl.createFramebuffer();
    const rb = o.depth ? gl.createRenderbuffer() : null;
    const t = { tex, fbo, width: 0, height: 0 };
    const f = o.float && this.half;
    const allocate = (w, h) => {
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
  resize(t, width, height) {
    if (t.width !== width || t.height !== height) resizers.get(t)(width, height);
  }

  mesh(attributes, locations, index) {
    const { gl } = this;
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buffers = new Map();
    let count = 0;
    let instances = 0;
    locations.forEach((name, loc) => {
      const a = attributes[name];
      const buf = gl.createBuffer();
      buffers.set(name, buf);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, a.data, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, a.size, gl.FLOAT, false, 0, 0);
      if (a.instanced) { gl.vertexAttribDivisor(loc, 1); instances = a.data.length / a.size; }
      else count = a.data.length / a.size;
    });
    let ib = null;
    if (index) {
      ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
      count = index.length;
    }
    gl.bindVertexArray(null);
    const long = index instanceof Uint32Array;
    const dispose = () => { gl.deleteVertexArray(vao); buffers.forEach((b) => gl.deleteBuffer(b)); if (ib) gl.deleteBuffer(ib); };
    this.trash.push(dispose);
    const forget = () => { dispose(); this.trash = this.trash.filter((fn) => fn !== dispose); };
    const mesh = {
      vao, count, instances, indexed: !!index, dispose: forget,
      update: (name, data) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers.get(name));
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      },
    };
    longIndex.set(mesh, long);
    return mesh;
  }

  /** Draw a mesh, or a fullscreen triangle when none is given. */
  draw(mesh, mode, instances) {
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
  begin(t, clear = [0, 0, 0, 0]) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    gl.viewport(0, 0, t ? t.width : this.canvas.width, t ? t.height : this.canvas.height);
    if (clear) {
      gl.clearColor(clear[0], clear[1], clear[2], clear[3]);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    }
  }

  blend(mode) {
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
const resizers = new WeakMap();
const longIndex = new WeakMap();

/* =================================================================================== core/rand */

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => {
  const p = clamp((x - a) / (b - a));
  return p * p * (3 - 2 * p);
};

/* ========================================================================== pieces/miura/smear */

/**
 * Motion blur without countable copies. The open shutter is cut into a few moments; each is drawn once, and
 * every pixel then looks at a slightly different instant between that moment and the next, along the way things
 * travel there. What is left of the steps is fine grain, and a single moment is enough while playing.
 */

/** For the fragment shader of the motion pass: where a point goes from one moment to the next. */
const miuraSmearGlsl = `
uniform vec2 smearScale;
vec4 smearOf(vec4 a, vec4 b) {
  vec2 v = (b.xy / b.w - a.xy / a.w) * smearScale;
  return vec4(v / max(1.0, length(v)) * 0.5 + 0.5, 0.0, 1.0);
}`;

const miuraSmearTile = 8; // texels of the motion map in one tile

/** The fastest thing in every tile, then in the tiles around it. */
const miuraSmearMost = (n, from) => `#version 300 es
precision highp float;
uniform sampler2D src; out vec4 o;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy), last = textureSize(src, 0) - 1;
  vec4 most = vec4(0.5, 0.5, 0.0, 1.0); float far = 0.0;
  for (int j = 0; j < ${n}; j++) for (int i = 0; i < ${n}; i++) {
    vec4 c = texelFetch(src, clamp(${from} + ivec2(i, j), ivec2(0), last), 0);
    vec2 v = c.xy - 0.5; float l = dot(v, v);
    if (l > far) { far = l; most = c; }
  }
  o = most;
}`;

const miuraSmearGather = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src, own, near;
uniform vec2 size, tile; uniform float reach, taps, seed, count, share;
vec2 way(sampler2D m, vec2 q) { return (textureLod(m, q, 0.0).xy * 2.0 - 1.0) * reach; }
/** The shutter opens and closes softly: hard ends would make a smear look like a solid side of the thing. */
float open(float d) { float x = (seed + 0.5 + d) / count * 2.0 - 1.0; return 1.0 - 0.92 * x * x; }
void main() {
  vec2 p = gl_FragCoord.xy + 5.588238 * seed;
  float noise = fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  float other = fract(52.9829189 * fract(dot(p.yx + 17.0, vec2(0.06711056, 0.00583715))));
  vec4 here = textureLod(src, uv, 0.0);
  here.a = 1.0 - here.a;
  // Borders between tiles are blurred by looking a little aside.
  vec2 big = way(near, uv * tile + (vec2(noise, other) - 0.5) * 0.5 / vec2(textureSize(near, 0)));
  if (dot(big, big) < 0.3) { o = here * share; return; }
  // The map is coarse: at an outline the pixel belongs to whatever moves most around it.
  vec2 cell = 0.7 / vec2(textureSize(own, 0)), mine = way(own, uv);
  float far = length(mine);
  for (int i = 0; i < 4; i++) {
    vec2 v = way(own, uv + cell * vec2(float(i & 1), float(i >> 1)) * 2.0 - cell);
    if (length(v) > far) { far = length(v); mine = v; }
  }
  vec4 sum = vec4(0.0); float all = 0.0;
  // Alpha tells the last pass how far things were spread here.
  for (int i = 0; i < 16; i++) {
    if (float(i) >= taps) break;
    // Every other look follows the pixel's own way, if it has one.
    vec2 step1 = (i & 1) == 1 && far > 0.5 ? mine : big;
    float when = (float(i) + noise) / taps - 0.5, w = open(when);
    vec2 d = step1 * when, q = uv + d / size;
    // What is seen there passes over this pixel, or this pixel moves off and lets it be seen. Otherwise both stand still.
    float need = max(length(d) - 0.75, 0.2);
    vec4 there = here;
    if (far * 0.5 >= need || length(way(own, q)) * 0.5 >= need) {
      there = textureLod(src, q, 0.0);
      there.a = max(1.0 - there.a, clamp(length(step1) * 0.2 - 0.3, 0.0, 1.0));
    }
    sum += there * w;
    all += w;
  }
  o = sum / all * share;
}`;

class MiuraSmear {
  scene;
  sum;
  own;
  tiles;
  near;
  most;
  gather;
  out;
  g;
  constructor(g) {
    this.g = g;
    this.scene = g.target(4, 4, { float: true });
    this.sum = g.target(4, 4, { float: true });
    this.own = g.target(4, 4, { float: true, depth: true, linear: false });
    this.tiles = g.target(4, 4, { float: true, linear: false });
    this.near = g.target(4, 4, { float: true, linear: false });
    this.most = [g.program(quadVert, miuraSmearMost(miuraSmearTile, `at * ${miuraSmearTile}`)), g.program(quadVert, miuraSmearMost(3, 'at - 1'))];
    this.gather = g.program(quadVert, miuraSmearGather);
    this.out = g.program(quadVert, `#version 300 es
precision highp float; in vec2 uv; uniform sampler2D src; uniform float mend, raw; out vec4 o;${glslKit}
void main() {
  vec4 c = textureLod(src, uv, 0.0);
  if (raw > 0.5) c.a = 1.0 - c.a;
  float k = mend * smoothstep(0.05, 0.3, c.a);
  if (k > 0.0) {
    // The grain of a few looks, spread over its neighbours; what stands still is not touched.
    vec2 e = 1.0 / vec2(textureSize(src, 0));
    vec4 s = textureLod(src, uv + e * vec2(1.5, 0.5), 0.0) + textureLod(src, uv + e * vec2(-0.5, 1.5), 0.0) + textureLod(src, uv + e * vec2(-1.5, -0.5), 0.0) + textureLod(src, uv + e * vec2(0.5, -1.5), 0.0);
    c = mix(c, c * 0.12 + s * 0.22, k);
  }
  o = vec4(toSrgb(c.rgb) + dither(gl_FragCoord.xy), 1.0);
}`);
  }
  /**
   * `scene(t, target)` draws one moment in linear light; an alpha below 1 is no transparency
   * but asks for the grain there to be smoothed while playing. `motion(t, gap, uniforms)` draws the same shapes into
   * a small map, each point with its place at t and at t + gap. `far` is how many pixels anything travels in all.
   */
  expose(t, open, samples, far, still,
    scene, motion) {
    const { g } = this;
    const { gl } = g;
    const w = g.canvas.width, h = g.canvas.height;
    const n = Math.max(1, Math.round(samples));
    const gap = open / n;
    const reach = Math.max(2, (far / n) * 1.15);
    const smear = far / n > 1.2;
    g.resize(this.scene, w, h);
    if (n > 1 || smear) { g.resize(this.sum, w, h); g.begin(this.sum); }
    if (smear) {
      const cell = Math.max(still ? 2 : 3, Math.ceil(reach / 2 / (miuraSmearTile * 0.7)));
      const mw = Math.ceil(w / cell), mh = Math.ceil(h / cell);
      g.resize(this.own, mw, mh);
      for (const m of [this.tiles, this.near]) g.resize(m, Math.ceil(mw / miuraSmearTile), Math.ceil(mh / miuraSmearTile));
    }
    const taps = clamp(Math.ceil((far / n) / (still ? 1.6 : 2.5)), 2, still ? 12 : 16);
    // How long each moment counts: see open() in the shader.
    const shares = Array.from({ length: n }, (_, i) => { const x = ((i + 0.5) / n) * 2 - 1; return 1 - 0.92 * (x * x + 1 / (3 * n * n)); });
    const all = shares.reduce((a, b) => a + b, 0);
    for (let i = 0; i < n; i++) {
      const at = t + ((i + 0.5) / n - 0.5) * open;
      g.blend('off');
      g.begin(this.scene);
      scene(at, this.scene, gap);
      if (n < 2 && !smear) break;
      g.blend('off');
      if (smear) {
        g.begin(this.own, [0.5, 0.5, 0, 1]);
        motion(at, gap, { smearScale: [(w * 0.5) / reach, (h * 0.5) / reach] });
        gl.disable(gl.DEPTH_TEST);
        g.begin(this.tiles, null);
        this.most[0].use({ src: this.own });
        g.draw();
        g.begin(this.near, null);
        this.most[1].use({ src: this.tiles });
        g.draw();
      }
      gl.disable(gl.DEPTH_TEST);
      g.blend('add');
      g.begin(this.sum, null);
      this.gather.use({ src: this.scene, own: this.own, near: this.near, size: [w, h], tile: [this.own.width / miuraSmearTile / this.near.width, this.own.height / miuraSmearTile / this.near.height], reach: smear ? reach : 0, taps, seed: i, count: n, share: smear || n > 1 ? shares[i] / all : 1 });
      g.draw();
    }
    gl.disable(gl.DEPTH_TEST);
    g.blend('off');
    g.begin(null);
    this.out.use({ src: n > 1 || smear ? this.sum : this.scene, mend: still ? 0 : 1, raw: n > 1 || smear ? 0 : 1 });
    g.draw();
  }
}

/* ========================================================================== pieces/miura/paint */

/** Paper, light and shadow of the Miura sheet. One vertex list for panels, cut edges and the picture underneath. */
const miuraSlots = ['place', 'flat2', 'normal', 'along', 'across', 'gaps', 'folds', 'kind', 'next'];

const project = `
uniform vec3 eye, camR, camU, camF; uniform vec2 lens, aside;
vec4 project(vec3 p) {
  vec3 d = p - eye;
  float w = dot(d, camF);
  return vec4(dot(d, camR) * lens.x + aside.x * w, dot(d, camU) * lens.y + aside.y * w, (w * 41.0 - 40.0) / 39.0, w);
}`;

const miuraVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 place;
layout(location = 1) in vec2 flat2;
layout(location = 2) in vec3 normal;
layout(location = 3) in vec3 along;
layout(location = 4) in vec3 across;
layout(location = 5) in vec4 gaps;
layout(location = 6) in vec4 folds;
layout(location = 7) in float kind;
out vec3 vPlace, vNormal, vAlong, vAcross;
out vec2 vFlat;
out vec4 vGaps, vFolds;
out float vKind;
${project}
void main() {
  vPlace = place; vFlat = flat2; vNormal = normal; vAlong = along; vAcross = across; vGaps = gaps; vFolds = folds; vKind = kind;
  gl_Position = project(place);
}`;

const later = `
uniform vec3 eye2, camR2, camU2, camF2;
vec4 projectLater(vec3 p) { vec3 d = p - eye2; return vec4(dot(d, camR2) * lens.x, dot(d, camU2) * lens.y, 0.0, dot(d, camF2)); }`;

/** How far every point of the paper and of the table travels until the next moment. */
const miuraMoveVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 place;
layout(location = 8) in vec3 next;
out vec4 a, b;
${project}${later}
void main() { a = project(place); b = projectLater(next); gl_Position = a; }`;
const miuraMoveFrag = `#version 300 es
precision highp float;
in vec4 a, b; out vec4 o;
${miuraSmearGlsl}
void main() { o = smearOf(a, b); }`;
const miuraMoveGroundFrag = `#version 300 es
precision highp float;
in vec2 at; out vec4 o;
uniform float thick;
${project}${later}${miuraSmearGlsl}
void main() {
  vec3 d = camF + camR * at.x / lens.x + camU * at.y / lens.y;
  vec3 p = eye + d * ((-thick - eye.z) / d.z);
  o = smearOf(vec4(at, 0.0, 1.0), projectLater(p));
}`;

/** The same vertices seen from the lamp: only depth is kept. */
const miuraLampVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 place;
uniform vec3 lampR, lampU, lampF; uniform vec4 box; uniform vec2 deep;
void main() {
  vec2 q = (vec2(dot(place, lampR), dot(place, lampU)) - box.xy) / box.zw;
  gl_Position = vec4(q * 2.0 - 1.0, (dot(place, lampF) - deep.x) / deep.y * 2.0 - 1.0, 1.0);
}`;
const miuraNoneFrag = `#version 300 es
precision mediump float;
void main() {}`;

/** Straight down on the ground: how close the paper is above every spot. */
const miuraFootVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 place;
uniform float spread;
out float high;
void main() { high = place.z; gl_Position = vec4(place.xy / spread, 0.0, 1.0); }`;
const miuraFootFrag = `#version 300 es
precision highp float;
in float high; out vec4 o;
void main() { o = vec4(exp(-max(high, 0.0) * 14.0), exp(-max(high, 0.0) * 3.5), 0.0, 1.0); }`;
const miuraBlurFrag = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D src; uniform vec2 dir; out vec4 o;
void main() {
  vec4 s = vec4(0.0); float n = 0.0;
  for (int i = -7; i <= 7; i++) {
    float x = float(i) / 3.2; float w = exp(-0.5 * x * x);
    s += texture(src, uv + dir * float(i)) * w; n += w;
  }
  o = s / n;
}`;

const light = `
uniform sampler2D lampMap;
uniform vec3 toLamp, lampR, lampU, lampF; uniform vec4 box; uniform vec2 deep;
uniform float turn, live, doors;
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
/** Barn doors: while the sheet is packed the lamp is cut down to a lane across the table. */
float lane(vec3 p) {
  float w = dot(p, lampR * 0.95 + lampU * 0.31);
  return 1.0 - doors * (1.0 - smoothstep(-0.62, -0.5, w) * (1.0 - smoothstep(0.52, 0.72, w)));
}
/** Share of the big lamp that reaches a point: the further the blocker, the softer the edge. */
float lit(vec3 p, float bias) {
  vec2 q = (vec2(dot(p, lampR), dot(p, lampU)) - box.xy) / box.zw;
  if (q.x <= 0.0 || q.y <= 0.0 || q.x >= 1.0 || q.y >= 1.0) return 1.0;
  float z = min((dot(p, lampF) - deep.x - bias) / deep.y, 0.9999);
  float a0 = (grain(gl_FragCoord.xy) + turn) * 6.2831853;
  float sum = 0.0, hits = 0.0;
  for (int i = 0; i < SEEK; i++) {
    float r = sqrt((float(i) + 0.5) / float(SEEK)) * 0.07, a = a0 + float(i) * 2.399963;
    float s = textureLod(lampMap, q + vec2(cos(a), sin(a)) * r / box.zw, 0.0).r;
    if (s < z) { sum += s; hits += 1.0; }
  }
  if (hits < 0.5) return 1.0;
  float wide = clamp((z - sum / hits) * deep.y * 0.2, 0.0025, 0.07);
  float open = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float r = sqrt((float(i) + 0.5) / float(TAPS)) * wide, a = a0 + float(i) * 2.399963;
    open += step(z, textureLod(lampMap, q + vec2(cos(a), sin(a)) * r / box.zw, 0.0).r);
  }
  return open / float(TAPS);
}`;

const miuraFrag = (taps) => `#version 300 es
precision highp float;
precision highp sampler2D;
#define TAPS ${taps}
#define SEEK ${taps > 8 ? 16 : 6}
in vec3 vPlace, vNormal, vAlong, vAcross;
in vec2 vFlat;
in vec4 vGaps, vFolds;
in float vKind;
uniform sampler2D print, tooth;
uniform vec3 eye, lining;
uniform vec2 cell, paper; uniform float sheen, wear, hands;
out vec4 o;
${glslKit}
${light}
vec3 inks(vec4 c) { return toLinear(c.rgb + (1.0 - c.a)); }
/** Part of the sky that the next panel takes away, for a point d from a valley that opens by w. */
float hidden(float d, float fold, float size) {
  if (fold < 0.02) return 0.0;
  float w = 3.14159265 - min(fold, 3.1);
  return 0.5 - 0.5 * cos(atan(size * sin(w), d - size * cos(w)));
}
void main() {
  vec3 V = normalize(eye - vPlace);
  vec3 N = normalize(vNormal);
  // A panel seen edge-on may bend away from its own mean normal, so its winding decides which side shows.
  float side = (gl_FrontFacing ? 1.0 : -1.0) * hands;
  if (vKind > 0.5) side = dot(N, V) < 0.0 ? -1.0 : 1.0;
  vec3 face = N * side;
  vec3 A = normalize(vAlong), B = normalize(vAcross);
  vec3 op = normalize(B - A * dot(A, B)), oq = normalize(A - B * dot(A, B));
  vec4 k = vFolds * side;
  bool cut = vKind > 0.5;
  vec4 fibre = texture(tooth, vFlat * paper);

  vec3 n = face;
  vec4 bend = cut ? vec4(0.0) : clamp(k * 0.5, -1.2, 1.2) * pow(clamp(1.0 - vGaps / 0.0075, 0.0, 1.0), vec4(1.5));
  n += op * (tan(bend.x) - tan(bend.y)) + oq * (tan(bend.z) - tan(bend.w));
  n = normalize(n + (op * (fibre.r - 0.5) + oq * (fibre.g - 0.5)) * 0.09 * live);

  vec3 ink = inks(texture(print, vFlat));
  if (side < 0.0) ink = lining * (0.94 + 0.12 * fibre.b);
  if (cut) ink = mix(vec3(0.62), lining, smoothstep(0.35, 0.6, vGaps.x));

  // Where paper is folded its fibres break and the white core shows.
  vec4 near = clamp(1.0 - vGaps / (0.0012 + 0.0026 * fibre.b), 0.0, 1.0) * clamp(abs(vFolds) * 1.0 - 0.3, 0.0, 1.0);
  float worn = cut ? 0.0 : max(max(near.x, near.y), max(near.z, near.w)) * smoothstep(0.35, 0.75, fibre.g + 0.12);
  ink = mix(ink, side < 0.0 ? mix(lining, vec3(0.8), 0.35) : vec3(0.82), worn * wear * 0.55);

  vec4 shut = cut ? vec4(0.0) : vec4(hidden(vGaps.x, k.x, cell.x), hidden(vGaps.y, k.y, cell.x), hidden(vGaps.z, k.z, cell.y), hidden(vGaps.w, k.w, cell.y));
  float open = (1.0 - max(shut.x, shut.y)) * (1.0 - max(shut.z, shut.w));
  vec3 sky = vec3(0.5 + 0.5 * n.z);
  // What the neighbour takes from the sky it gives back in its own colour.
  vec3 back = inks(textureLod(print, vFlat, 5.0));
  if (side < 0.0) back = lining;
  vec3 ambient = sky * open + back * (1.0 - open) * (side < 0.0 ? 1.7 : 0.75);
  float facing = max(dot(n, toLamp), 0.0) * smoothstep(-0.02, 0.12, dot(face, toLamp));
  float shadow = facing > 0.0 ? lit(vPlace + face * 0.004, 0.003) * lane(vPlace) : 0.0;
  vec3 power = 0.4 * ambient + 0.6 * facing / toLamp.z * shadow;
  vec3 c = ink * mix(vec3(1.0), power * 0.84, live);

  // A long soft box above and a thin strip behind: every panel catches them at its own angle.
  vec3 R = reflect(-V, n);
  vec3 S = normalize(vec3(-toLamp.x * 0.5, 0.62, 0.62));
  vec3 X = normalize(cross(vec3(0.0, 1.0, 0.0), S)), Y = cross(S, X);
  float f = max(dot(R, S), 0.001);
  vec2 at = vec2(dot(R, X), dot(R, Y)) / f;
  float rough = 0.34 - 0.2 * sheen;
  float boxed = (1.0 - smoothstep(0.75 - rough, 0.75 + rough, abs(at.x))) * (1.0 - smoothstep(0.24 - rough, 0.24 + rough, abs(at.y))) * step(0.01, dot(R, S));
  float fresnel = 0.04 + 0.6 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
  c += vec3(boxed * (0.35 + fresnel * 2.0) * sheen * 0.42 * open * (0.4 + 0.6 * shadow)) * live;

  // Whites keep a shoulder while the lamp is on them and are exactly white again at rest.
  vec3 over = 0.72 + 0.28 * (1.0 - exp(-(max(c, 0.72) - 0.72) / 0.36));
  c = mix(c, mix(c, over, step(0.72, c)), live);
  o = vec4(c, 1.0);
}`;

const miuraGroundVert = `#version 300 es
precision highp float;
out vec2 at;
void main() {
  at = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
  gl_Position = vec4(at, 1.0, 1.0);
}`;
const miuraGroundFrag = (taps) => `#version 300 es
precision highp float;
precision highp sampler2D;
#define TAPS ${taps}
#define SEEK ${taps > 8 ? 16 : 6}
in vec2 at; out vec4 o;
uniform sampler2D foot, tooth;
uniform vec3 eye, camR, camU, camF, ground; uniform vec2 lens; uniform float spread, thick;
${light}
void main() {
  vec3 d = camF + camR * at.x / lens.x + camU * at.y / lens.y;
  vec3 p = eye + d * ((-thick - eye.z) / d.z);
  vec4 f = texture(foot, p.xy / spread * 0.5 + 0.5);
  float open = (1.0 - 0.62 * f.r) * (1.0 - 0.5 * f.g);
  float open1 = lit(p, 0.002);
  // Four neighbours looked in different directions: share what they found.
  vec2 odd = mod(floor(gl_FragCoord.xy), 2.0) - 0.5;
  open1 = clamp(open1 - dFdx(open1) * odd.x, 0.0, 1.0);
  open1 = clamp(open1 - dFdy(open1) * odd.y, 0.0, 1.0);
  float shadow = open1 * lane(p);
  // One lamp: brighter on its side, falling off across the floor.
  vec2 pool = p.xy - toLamp.xy * 0.4;
  float fall = 1.0 / (1.0 + dot(pool, pool) * 0.9);
  float mottle = 1.0 + (texture(tooth, p.xy * 1.7).b - 0.5) * 0.07;
  o = vec4(ground * mottle * (0.2 * open * (0.4 + 0.6 * fall) + 1.0 * fall * shadow * (0.5 + 0.5 * open)), 0.5); // the table has nothing sharp on it: its grain may be smoothed
}`;

/** Paper tooth, baked once: two directions of slope and the fibres themselves. */
const miuraToothFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
float hash(vec2 p, float m) { p = mod(p, m); vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float value(vec2 p, float m) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i, m), hash(i + vec2(1.0, 0.0), m), f.x), mix(hash(i + vec2(0.0, 1.0), m), hash(i + 1.0, m), f.x), f.y);
}
float paper(vec2 p) { return value(p * 64.0, 64.0) * 0.4 + value(p * vec2(256.0, 128.0), 256.0) * 0.35 + value(p * vec2(128.0, 256.0) + 7.0, 256.0) * 0.25; }
void main() {
  float e = 1.0 / 512.0, h = paper(uv);
  o = vec4(0.5 + (paper(uv + vec2(e, 0.0)) - h) * 1.6, 0.5 + (paper(uv + vec2(0.0, e)) - h) * 1.6, clamp((h - 0.5) * 1.6 + 0.5, 0.0, 1.0), 1.0);
}`;

const miuraRestFrag = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D src; out vec4 o;
void main() { o = textureLod(src, vec2(uv.x, 1.0 - uv.y), 0.0); }`;

/* ========================================================================== pieces/miura/sheet */

/**
 * The geometry of a Miura-ori sheet. One angle folds the whole pattern: with every panel a rigid parallelogram,
 * each vertex follows from that angle in closed form. Let the angle differ a little from place to place, as it
 * does when two corners are pulled, and a few rounds of length constraints make the panels rigid again.
 *
 * p runs along the long side of the stage and folds almost to nothing; q along the short one; z towards the camera.
 */

const MIURA_FULL = (86.6 * Math.PI) / 180;

function miuraGrid(P, Q, cols, rows, slant) {
  const p = P / cols, q = Q / rows;
  // Creases of neighbouring rows must not touch where the sheet is cut straight.
  const slip = Math.min(p * Math.tan((slant * Math.PI) / 180), q * 0.8);
  const stride = rows + 1;
  const flatQ = new Float64Array((cols + 1) * stride);
  for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) flatQ[i * stride + j] = j === 0 ? 0 : j === rows ? Q : j * q + (i & 1 ? slip / 2 : -slip / 2);
  const pairs = [];
  for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
    const a = i * stride + j;
    if (j < rows) pairs.push(a, a + 1);
    if (i < cols) pairs.push(a, a + stride);
    if (i < cols && j < rows) pairs.push(a, a + stride + 1, a + 1, a + stride);
  }
  const lengths = new Float64Array(pairs.length / 2);
  const col = (v) => Math.floor(v / stride);
  for (let k = 0; k < lengths.length; k++) {
    const a = pairs[k * 2], b = pairs[k * 2 + 1];
    lengths[k] = Math.hypot((col(a) - col(b)) * p, flatQ[a] - flatQ[b]);
  }
  return { cols, rows, P, Q, p, q, slip, gamma: Math.atan2(p, slip), flatQ, pairs: Uint16Array.from(pairs), lengths };
}

/**
 * Where every vertex is when the creases are folded by `angle` (one value per vertex, radians, 0 = flat).
 * Writes p, q, z triples, centred in p and q, with the lowest point at z = 0.
 */
function miuraPose(g, angle, out, rounds = 28) {
  const { cols, rows, p, q, gamma } = g;
  const stride = rows + 1;
  const tan = Math.tan(gamma), sin = Math.sin(gamma);
  const b = p / sin; // length of a zigzag crease across one column
  // Closed form for one cell: width, slip, depth and height of the folded parallelogram.
  const wide = (t) => { const c = Math.cos(t) * tan; return (b * c) / Math.sqrt(1 + c * c); };
  const slip = (t) => { const c = Math.cos(t) * tan; return b / Math.sqrt(1 + c * c); };
  const deep = (t) => { const s = Math.sin(t) * sin; return q * Math.sqrt(1 - s * s); };
  let same = true;
  for (let n = 1; n < angle.length && same; n++) same = Math.abs(angle[n] - angle[0]) < 1e-7;
  const mi = cols >> 1, mj = rows >> 1;
  for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
    const v = i * stride + j;
    let x = 0, y = 0;
    for (let k = Math.min(i, mi); k < Math.max(i, mi); k++) x += wide((angle[k * stride + j] + angle[(k + 1) * stride + j]) / 2);
    for (let k = Math.min(j, mj); k < Math.max(j, mj); k++) y += deep((angle[i * stride + k] + angle[i * stride + k + 1]) / 2);
    const s = (slip(angle[v]) / 2) * (i & 1 ? 1 : -1);
    out[v * 3] = i < mi ? -x : x;
    out[v * 3 + 1] = (j < mj ? -y : y) + s;
    out[v * 3 + 2] = j & 1 ? q * Math.sin(angle[v]) * sin : 0;
  }
  // The outer rows are longer or shorter than a cell: go that far along the same straight crease.
  for (let i = 0; i <= cols; i++) for (const [edge, next] of [[0, 1], [rows, rows - 1]]) {
    const a = (i * stride + edge) * 3, c = (i * stride + next) * 3;
    const k = Math.abs(g.flatQ[a / 3] - g.flatQ[c / 3]) / q;
    if (rows > 1) for (let e = 0; e < 3; e++) out[a + e] = out[c + e] + (out[a + e] - out[c + e]) * k;
  }
  if (!same) {
    const { pairs, lengths } = g;
    for (let r = 0; r < rounds; r++) for (let m = 0; m < lengths.length; m++) {
      const k = r & 1 ? lengths.length - 1 - m : m; // back and forth, so no corner is favoured
      const a = pairs[k * 2] * 3, c = pairs[k * 2 + 1] * 3;
      const x = out[c] - out[a], y = out[c + 1] - out[a + 1], z = out[c + 2] - out[a + 2];
      const len = Math.sqrt(x * x + y * y + z * z) || 1e-9;
      const f = ((len - lengths[k]) / len) * 0.5;
      out[a] += x * f; out[a + 1] += y * f; out[a + 2] += z * f;
      out[c] -= x * f; out[c + 1] -= y * f; out[c + 2] -= z * f;
    }
  }
  // Centre on the outline, stand on the lowest point.
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, low = 1e9;
  for (let v = 0; v < out.length; v += 3) {
    x0 = Math.min(x0, out[v]); x1 = Math.max(x1, out[v]);
    y0 = Math.min(y0, out[v + 1]); y1 = Math.max(y1, out[v + 1]);
    low = Math.min(low, out[v + 2]);
  }
  for (let v = 0; v < out.length; v += 3) { out[v] -= (x0 + x1) / 2; out[v + 1] -= (y0 + y1) / 2; out[v + 2] -= low; }
}

/** Half the outline of the evenly folded sheet along p and q: what a hand on a corner has to follow. */
function miuraReach(g, t) {
  const c = Math.cos(t) * Math.tan(g.gamma), s = Math.sin(t) * Math.sin(g.gamma);
  return [(g.cols * (g.p / Math.sin(g.gamma)) * c) / Math.sqrt(1 + c * c) / 2, (g.Q * Math.sqrt(1 - s * s)) / 2];
}

/* =========================================================================== pieces/miura/hand */

/**
 * A hand on the sheet. Distance from the hand is a short chain of springs: the panels under the finger obey it,
 * the next ring follows them, and so on, so a push travels and a release rings through the paper.
 */
const MIURA_RINGS = 6;
const MIURA_DT = 1 / 240;

/** Fold at which the point (p, q) of the paper lies as far from the middle as the finger is. */
function miuraFollow(g, p, q, x, y) {
  // Close to the middle nothing moves: hold the paper at least this far out.
  const far = Math.hypot(p, q), k = Math.max(1, 0.22 / Math.max(far, 1e-3));
  const a = p * k * g.P, b = q * k * g.Q;
  const len = Math.hypot(a, b) || 1;
  const goal = ((x * a + y * b) / len) * k;
  let lo = 0, hi = 1;
  for (let i = 0; i < 22; i++) {
    const m = (lo + hi) / 2;
    const [rp, rq] = miuraReach(g, m * MIURA_FULL);
    if ((a * a * (rp * 2)) / g.P / len + (b * b * (rq * 2)) / g.Q / len > goal) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

function miuraHand(g, cue, bounce, pick) {
  const advance = (s, t, input) => {
    const touch = input.at(t);
    if (!s.taken) {
      if (!touch.down) return;
      s.taken = true;
      s.cue = Math.min(t, cue.hold);
      s.running = s.cue > cue.start && s.cue < cue.hold - 0.01;
      s.view = cue.view(s.cue);
      const f = cue.fold(s.cue);
      s.fold.fill(f);
      if (s.cue >= cue.pull) { s.turns++; s.cue = s.cue >= cue.hold - 0.01 ? cue.start : s.cue; }
    }
    const air = s.running && s.cue > cue.shut && s.cue < cue.pull;
    if (touch.down && !air) {
      const [x, y] = pick(touch.x, touch.y, s.view);
      if (!s.held) {
        s.held = true;
        s.running = false;
        const [rp, rq] = miuraReach(g, s.fold[0] * MIURA_FULL);
        s.p = clamp(x / (rp * 2), -0.5, 0.5);
        s.q = clamp(y / (rq * 2), -0.5, 0.5);
        s.fold.fill(s.fold[0]);
        s.offset = s.fold[0] - miuraFollow(g, s.p, s.q, x, y);
        s.want = s.fold[0];
      }
      s.want = clamp(miuraFollow(g, s.p, s.q, x, y) + s.offset, 0, 1);
    } else if (s.held) {
      s.held = false;
      // Packed to about two thirds of its width, or thrown that way: it goes all the way. Otherwise it springs open again.
      const go = s.fold[0] + s.speed[0] * 0.12;
      if (go > 0.82) {
        let lo = cue.start, hi = cue.shut;
        for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (cue.fold(m) < s.fold[0]) lo = m; else hi = m; }
        s.cue = lo;
        s.running = true;
        const own = (cue.fold(lo + 0.02) - cue.fold(lo)) / 0.02;
        s.rate = clamp(s.speed[0] / Math.max(own, 0.6), 0.75, 1.7);
      }
    }
    if (s.running) {
      const before = s.cue;
      s.cue += MIURA_DT * s.rate;
      s.rate += (1 - s.rate) * MIURA_DT * 4;
      if (before < cue.pull && s.cue >= cue.pull) s.turns++;
      if (s.cue >= cue.hold) { s.running = false; s.cue = cue.start; }
    }
    // The first ring is led by the hand or by the score; free, it is a spring that wants to lie flat.
    const led = s.held || s.running;
    const goal = s.held ? s.want : s.running ? cue.fold(s.cue) : 0;
    const stiff = led ? 2600 : 420, damp = led ? 90 : 7 + 16 * (1 - bounce);
    let v = s.speed[0];
    v += ((goal - s.fold[0]) * stiff - v * damp) * MIURA_DT;
    s.speed[0] = v;
    s.fold[0] += v * MIURA_DT;
    for (let i = 1; i < s.fold.length; i++) {
      s.speed[i] += ((s.fold[i - 1] - s.fold[i]) * 3000 - s.speed[i] * 62) * MIURA_DT;
      s.fold[i] += s.speed[i] * MIURA_DT;
    }
    const mean = s.fold[2];
    const see = s.running ? cue.view(s.cue) : clamp((mean - 0.35) / 0.6) ** 2 * 0.8;
    s.view += (see - s.view) * (1 - Math.exp(-MIURA_DT * (s.running ? 16 : 5)));
    // Paper at rest is at rest.
    if (!led && s.view < 2e-4 && s.fold.every((f, i) => Math.abs(f) < 4e-4 && Math.abs(s.speed[i]) < 4e-3)) { s.fold.fill(0); s.speed.fill(0); s.view = 0; }
  };
  return {
    init: () => ({
      taken: false, cue: 0, rate: 1, running: false, turns: 0, fold: new Array(MIURA_RINGS).fill(0), speed: new Array(MIURA_RINGS).fill(0),
      p: 0.5, q: 0.5, want: 0, offset: 0, held: false, view: 0,
    }),
    clone: (s) => ({ ...s, fold: s.fold.slice(), speed: s.speed.slice() }),
    advance,
  };
}

/* ==================================================================================== core/sim */

/**
 * A simulation you can scrub. Steps are a fixed length and snapshots are kept along the way, so
 * asking for any time gives the same state whether you played there, jumped there or went back.
 */
class Sim {
  cfg;
  input;
  state;
  step = 0;
  saved = [];
  constructor(cfg, input) {
    this.cfg = cfg;
    this.input = input;
    this.state = cfg.init();
    this.saved[0] = cfg.clone(this.state);
  }
  get every() {
    return this.cfg.every ?? 30;
  }
  /** The state at time t, quantised down to a whole step. Treat it as read-only. */
  at(t) {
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
  forget(t) {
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
function rgba(css) {
  let hit = colorCache.get(css);
  if (!hit) {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    hit = [r / 255, g / 255, b / 255, a / 255];
    colorCache.set(css, hit);
  }
  return hit;
}
const colorCache = new Map();

/** The same, in linear light and premultiplied: what shaders should do their sums in. */
function linear(css) {
  const [r, g, b, a] = rgba(css);
  const f = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4) * a;
  return [f(r), f(g), f(b), a];
}

/* ================================================================================ pieces/miura */

/**
 * Miura: the picture is a stiff sheet with one mechanism in it. Two corners are pushed, every crease closes at
 * once, the pack turns over in the air, lands, and one pull opens it as the other picture.
 * The way back is the same sheet opened like a map: panel after panel swings over from a corner.
 */
const params = {
  from: media('', '前'),
  to: media('', '後'),
  wait: num(0.9, '開始前停留', { min: 0, max: 4, unit: '秒' }),
  cols: num(12, '長邊摺數', { min: 4, max: 20, step: 1, hint: '沿長邊的格數，收合後幾乎沒有寬度' }),
  rows: num(7, '短邊摺數', { min: 3, max: 12, step: 1, hint: '格數越少，收成的紙塊越高' }),
  slant: num(24, '斜角', { min: 8, max: 40, step: 1, unit: '°', hint: '摺線歪多少；越歪，短邊收得越少' }),
  travel: num(0.5, '先後差', { min: 0, max: 1, hint: '兩個角比中間早多少動；0 = 整張同時' }),
  ripple: num(0.6, '餘波', { min: 0, max: 1, hint: '攤平後紙面回彈的幅度' }),
  lining: color('#f0240a', '背面顏色'),
  sheen: num(0.45, '紙面光澤', { min: 0, max: 1, hint: '0 = 粗面紙，1 = 上光紙' }),
  tilt: num(44, '鏡頭傾角', { min: 0, max: 62, step: 1, unit: '°', hint: '紙塊收緊時鏡頭壓低多少；0 = 始終俯視' }),
  ground: color('#c4c4c2', '桌面顏色'),
  light: num(-108, '主燈方向', { min: -180, max: 180, step: 1, unit: '°', hint: '0 = 從上方來，負值偏左' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};

function score(o, units) {
  const s = o.wait;
  const shut = s + 1.14, slap = s + 1.66, pull = s + 1.9, flat = pull + 1.6;
  const lag = (0.26 * o.travel) / Math.max(1, units - 1);
  const hold = flat + 0.26 * o.travel + 1.28;
  const flip = 0.62, wave = 1.5 - flip;
  return {
    tracks: {
      fold: { label: '摺合', each: lag, keys: [
        { t: s, v: 0, e: [0.2, 0.6, 0.5, 1] }, { t: s + 0.36, v: 0.13, e: [0.5, 0, 0.35, 1] }, { t: shut - 0.02, v: 1, e: 'linear' },
        // It lands on its folds: they give way, carry the weight for a moment, and are pressed shut before the pull.
        { t: slap, v: 1, e: curves.toss }, { t: slap + 0.045, v: 0.978, e: 'linear' }, { t: slap + 0.15, v: 0.981, e: curves.swing }, { t: pull, v: 1, e: { spring: [2.2, 1 - 0.62 * o.ripple] } }, { t: flat, v: 0 },
      ] },
      lift: { label: '離地', count: 1, keys: [
        { t: shut - 0.02, v: 0, e: curves.toss }, { t: shut + 0.25, v: 0.34, e: curves.fall }, { t: slap, v: 0 },
      ] },
      turn: { label: '翻身', unit: '°', count: 1, keys: [{ t: shut, v: 0, e: [0.35, 0.2, 0.6, 0.85] }, { t: slap, v: 360 }] },
      camera: { label: '鏡頭', count: 1, keys: [
        { t: s + 0.2, v: 0, e: [0.6, 0, 0.3, 1] }, { t: shut + 0.05, v: 0.9, e: 'linear' }, { t: pull, v: 1, e: [0.4, 0, 0.1, 1] }, { t: pull + 0.7, v: 0 },
      ] },
      jolt: { label: '落地重量', count: 1, keys: [{ t: slap, v: 0, e: curves.toss }, { t: slap + 0.045, v: 1, e: 'linear' }, { t: slap + 0.13, v: 0.82, e: curves.swing }, { t: slap + 0.3, v: 0 }] },
      flip: { label: '翻頁', each: wave / Math.max(1, units - 1), keys: [
        { t: hold, v: 0, e: [0.45, 0.05, 0.75, 0.6] }, { t: hold + flip * 0.72, v: 1, e: curves.toss }, { t: hold + flip * 0.85, v: 0.965, e: curves.fall }, { t: hold + flip, v: 1 },
      ] },
      lean: { label: '回程側傾', count: 1, keys: [{ t: hold, v: 0, e: curves.swing }, { t: hold + 0.7, v: 1, e: curves.swing }, { t: hold + 1.5, v: 0 }] },
    },
    marks: [{ t: shut, label: '收緊' }, { t: slap, label: '落地' }, { t: pull, label: '拉開' }, { t: hold + 0.1, label: '翻頁' }],
    hold,
    end: hold + 1.5,
  };
}

const AREA = 1.6;       // the stage, whatever its shape, covers this much of the world
const LENS = 0.3;       // half the long side over the distance of the camera
const THICK = 0.0055;
const SPREAD = 1.7;     // half the side of the floor that knows about contact
const FOOT = 144;
const STRIDE = { place: 3, flat2: 2, normal: 3, along: 3, across: 3, gaps: 4, folds: 4, kind: 1, next: 3 };

function mount(host) {
  const g = new GL(host.canvas());
  const { gl } = g;
  const film = new MiuraSmear(g);
  const move = g.program(miuraMoveVert, miuraMoveFrag);
  const moveFloor = g.program(miuraGroundVert, miuraMoveGroundFrag);
  const paper = [8, 20].map((n) => g.program(miuraVert, miuraFrag(n)));
  const floor = [8, 20].map((n) => g.program(miuraGroundVert, miuraGroundFrag(n)));
  const lampPass = g.program(miuraLampVert, miuraNoneFrag);
  const footPass = g.program(miuraFootVert, miuraFootFrag);
  const blur = g.program(quadVert, miuraBlurFrag);
  const rest = g.program(quadVert, miuraRestFrag);

  const tooth = g.target(512, 512);
  g.begin(tooth);
  g.program(quadVert, miuraToothFrag).use();
  g.draw();
  gl.bindTexture(gl.TEXTURE_2D, tooth.tex);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.REPEAT);

  const foot = g.target(FOOT, FOOT);
  const footSpare = g.target(FOOT, FOOT);

  /* What the lamp sees. */
  const lampTex = { tex: gl.createTexture(), width: 0, height: 0 };
  const lampFbo = gl.createFramebuffer();
  const sizeLamp = (n) => {
    if (lampTex.width === n) return;
    lampTex.width = lampTex.height = n;
    gl.bindTexture(gl.TEXTURE_2D, lampTex.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, n, n, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.NEAREST);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lampFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, lampTex.tex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
  };

  /* Multisampled stage: paper has clean edges. */
  const stage = gl.createFramebuffer();
  const stageColor = gl.createRenderbuffer();
  const stageDepth = gl.createRenderbuffer();
  const format = g.half ? gl.RGBA16F : gl.RGBA8;
  const finest = Math.min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES)?.[0] ?? 0);
  let stageSize = '';
  const sizeStage = (w, h, n) => {
    if (stageSize === `${w}x${h}x${n}`) return;
    stageSize = `${w}x${h}x${n}`;
    for (const [rb, kind, slot] of [[stageColor, format, gl.COLOR_ATTACHMENT0], [stageDepth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]]) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, kind, w, h);
      gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, slot, gl.RENDERBUFFER, rb);
    }
  };

  /* The two pictures, with smaller copies for panels seen at an angle. */
  const fine = gl.getExtension('EXT_texture_filter_anisotropic');
  const prints = {};
  const print = (key) => {
    const plate = host.plate(key);
    const kept = (prints[key] ??= { version: -1, tex: { tex: gl.createTexture(), width: 0, height: 0 } });
    if (kept.version !== plate.version) {
      kept.version = plate.version;
      kept.tex.width = plate.canvas.width;
      kept.tex.height = plate.canvas.height;
      gl.bindTexture(gl.TEXTURE_2D, kept.tex.tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, plate.canvas);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
      if (fine) gl.texParameterf(gl.TEXTURE_2D, fine.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    }
    return kept.tex;
  };

  let W = 1, H = 1;                    // the stage in the world
  let wide = true;                     // p runs along x; on a tall stage it runs down
  let grid = miuraGrid(1.6, 1, 4, 3, 20);
  let steps = 1;                       // staggered units
  let lag = new Float64Array(0);       // per vertex: how late it moves in the score, in units
  let turnAt = new Float64Array(0);    // per panel: when it swings over in the exit, in units
  let angle = new Float64Array(0);
  let pos = new Float64Array(0);
  let mesh = null;
  const data = {};
  let quads = 0;
  let names = new Int32Array(0);       // per quad: which part of the paper it is, the same at any time
  let after = new Float32Array(0);     // places by that name, a moment later

  let sim = null;
  let simKey = '';
  let shown = null;
  let shownAt = 0;

  /** Camera: straight above the middle at rest, where the sheet fills the picture exactly. */
  const camera = (view, lean, jolt = 0, rise = 0) => {
    const long = Math.max(W, H);
    const tilt = ((host.opts.tilt * view + 14 * lean) * Math.PI) / 180;
    const yaw = 0.42 * view * (wide ? 1 : 0.6);
    const tall = grid.q * Math.sin(grid.gamma); // of the pack
    const dist = (long / 2 / LENS) * (1 + Math.max(0, tall - 0.14) * 1.1 * view - (wide ? 0.34 : 0.4) * view - 0.085 * lean + 0.25 * rise);
    const ct = Math.cos(tilt), st = Math.sin(tilt), cy = Math.cos(yaw), sy = Math.sin(yaw);
    const f = [-sy * st, cy * st, -ct];
    const r = [cy, sy, 0];
    const u = [r[1] * f[2], -r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    const lookAt = [0, 0, 0.42 * tall * view + rise];
    const shake = -jolt * 0.022;
    return { eye: [0, 1, 2].map((i) => lookAt[i] - f[i] * dist + u[i] * shake), r, u, f, lens: [(long / 2 / LENS / W) * 2, (long / 2 / LENS / H) * 2] };
  };
  /** The spot on the floor under a point of the stage, along p and q of the sheet. */
  const pick = (x, y, view) => {
    const c = camera(view, 0);
    const d = [0, 1, 2].map((i) => c.f[i] + (c.r[i] * (x * 2 - 1)) / c.lens[0] + (c.u[i] * (1 - y * 2)) / c.lens[1]);
    const k = -c.eye[2] / d[2];
    const X = c.eye[0] + d[0] * k, Y = c.eye[1] + d[1] * k;
    return wide ? [X, -Y] : [-Y, X];
  };

  function build() {
    const o = host.opts;
    const k = Math.sqrt(AREA / (host.width * host.height));
    W = host.width * k;
    H = host.height * k;
    wide = W >= H;
    const cols = Math.round(o.cols), rows = Math.round(o.rows);
    grid = miuraGrid(Math.max(W, H), Math.min(W, H), cols, rows, o.slant);
    steps = cols + rows;
    lag = new Float64Array((cols + 1) * (rows + 1));
    angle = new Float64Array(lag.length);
    pos = new Float64Array(lag.length * 3);
    for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
      // The two corners that are pulled lead; the diagonal between them comes last.
      const s = i / cols + j / rows - 1;
      lag[i * (rows + 1) + j] = (1 - (Math.sqrt(s * s + 0.05) - Math.sqrt(0.05)) / (Math.sqrt(1.05) - Math.sqrt(0.05))) * (steps - 1);
    }
    turnAt = new Float64Array(cols * rows);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      // It starts with one leaf and gathers pace: the last ones slap down together.
      const d = (i + j * 0.75) / (cols - 1 + (rows - 1) * 0.75);
      turnAt[i * rows + j] = (1 - (1 - d) ** 1.45) * (steps - 1);
    }
    // Panels, plus the cut edge of the sheet; in the exit every leaf has edges of its own.
    const room = cols * rows * 4 + 1;
    mesh?.dispose();
    for (const s of miuraSlots) data[s] = new Float32Array(room * 4 * STRIDE[s]);
    names = new Int32Array(room);
    after = new Float32Array(room * 12);
    const index = new Uint32Array(room * 6);
    for (let n = 0; n < room; n++) [0, 1, 2, 2, 1, 3].forEach((v, e) => { index[n * 6 + e] = n * 4 + v; });
    mesh = g.mesh(Object.fromEntries(miuraSlots.map((s) => [s, { size: STRIDE[s], data: data[s] }])), miuraSlots, index);
  }

  /* ---- vertices to buffers ---- */
  const put = (slot, v, a, b = 0, c = 0, d = 0) => {
    const n = STRIDE[slot], to = data[slot], i = v * n;
    to[i] = a;
    if (n > 1) to[i + 1] = b;
    if (n > 2) to[i + 2] = c;
    if (n > 3) to[i + 3] = d;
  };
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  /** Sheet to world: p, q, z with the front of the paper towards +z. */
  const world = (p, q, z) => (wide ? [p, -q, z] : [q, -p, z]);
  const uv = (p, q) => (wide ? [p / grid.P, q / grid.Q] : [q / grid.Q, p / grid.P]);

  let name = 0;
  /** One panel from its corners (p0q0, p0q1, p1q0, p1q1) in world space. */
  function panel(i, j, c, folds) {
    const s = grid.rows + 1;
    name = 1 + (i * grid.rows + j) * 4;
    names[quads] = name;
    const v = quads++ * 4;
    const f = [grid.flatQ[i * s + j], grid.flatQ[i * s + j + 1], grid.flatQ[(i + 1) * s + j], grid.flatQ[(i + 1) * s + j + 1]];
    const n = face(c);
    const along = unit([0, 1, 2].map((e) => c[1][e] - c[0][e] + c[3][e] - c[2][e]));
    const across = unit([0, 1, 2].map((e) => c[2][e] - c[0][e] + c[3][e] - c[1][e]));
    const lean = [(f[2] - f[0]) / grid.p, (f[3] - f[1]) / grid.p];
    for (let e = 0; e < 4; e++) {
      const right = e >> 1, p = right * grid.p;
      const [a, b] = uv((i + right) * grid.p, f[e]);
      put('place', v + e, c[e][0], c[e][1], c[e][2]);
      put('flat2', v + e, a, b);
      put('normal', v + e, n[0], n[1], n[2]);
      put('along', v + e, along[0], along[1], along[2]);
      put('across', v + e, across[0], across[1], across[2]);
      put('gaps', v + e, p, grid.p - p, (f[e] - (f[0] + lean[0] * p)) / Math.hypot(1, lean[0]), (f[1] + lean[1] * p - f[e]) / Math.hypot(1, lean[1]));
      put('folds', v + e, folds[0], folds[1], folds[2], folds[3]);
      put('kind', v + e, 0);
    }
  }
  /** The thickness of the sheet along one cut side. */
  function edge(a, b, n) {
    names[quads] = ++name;
    const v = quads++ * 4;
    const out = unit(cross(minus(b, a), n));
    const along = unit(minus(b, a));
    for (let e = 0; e < 4; e++) {
      const p = e & 1 ? b : a, deep = e >> 1;
      put('place', v + e, p[0] - n[0] * THICK * deep, p[1] - n[1] * THICK * deep, p[2] - n[2] * THICK * deep);
      put('flat2', v + e, (e & 1) * 0.1, 0);
      put('normal', v + e, out[0], out[1], out[2]);
      put('along', v + e, along[0], along[1], along[2]);
      put('across', v + e, n[0], n[1], n[2]);
      put('gaps', v + e, deep, 1, 1, 1);
      put('folds', v + e, 0, 0, 0, 0);
      put('kind', v + e, 1);
    }
  }
  /** Front normal of a panel. */
  const face = (c) => { const n = unit(cross(minus(c[3], c[0]), minus(c[2], c[1]))); return wide ? n : [-n[0], -n[1], -n[2]]; };

  /** The folded sheet, turned over in the air by `turn` and lifted off the ground. */
  function sheet(turn, lift, press) {
    const { cols, rows } = grid, s = rows + 1;
    const pts = [];
    let mid = 0;
    for (let v = 0; v < angle.length; v++) mid = Math.max(mid, pos[v * 3 + 2]);
    mid /= 2;
    // About its long axis, lowest point always `lift` above the ground.
    const c = Math.cos(turn), n = Math.sin(turn);
    let low = 1e9;
    for (let v = 0; v < angle.length; v++) {
      const p = pos[v * 3], z = pos[v * 3 + 2] - mid;
      const q = world(p * c + z * n, pos[v * 3 + 1], z * c - p * n);
      low = Math.min(low, q[2]);
      pts.push(q);
    }
    // The weight of the landing: lower and wider for a moment.
    for (const q of pts) { q[0] *= 1 + 0.045 * press; q[1] *= 1 + 0.045 * press; q[2] = (q[2] - low) * (1 - 0.17 * press) + lift; }
    const corners = (i, j) => [pts[i * s + j], pts[i * s + j + 1], pts[(i + 1) * s + j], pts[(i + 1) * s + j + 1]];
    const normals = [];
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) normals.push(face(corners(i, j)));
    /** Angle between two neighbours, positive where the front has a valley. */
    const fold = (i, j, i2, j2, p) => {
      if (i2 < 0 || j2 < 0 || i2 >= cols || j2 >= rows) return 0;
      const a = normals[i * rows + j], b = normals[i2 * rows + j2], k = corners(i2, j2);
      const middle = [0, 1, 2].map((e) => (k[0][e] + k[1][e] + k[2][e] + k[3][e]) / 4 - p[e]);
      return Math.acos(clamp(dot(a, b), -1, 1)) * (dot(middle, a) > 0 ? 1 : -1);
    };
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const k = corners(i, j), m = normals[i * rows + j];
      panel(i, j, k, [fold(i, j, i - 1, j, k[0]), fold(i, j, i + 1, j, k[2]), fold(i, j, i, j - 1, k[0]), fold(i, j, i, j + 1, k[1])]);
      if (i === 0) edge(k[0], k[1], m);
      if (i === cols - 1) edge(k[2], k[3], m);
      if (j === 0) edge(k[0], k[2], m);
      if (j === rows - 1) edge(k[1], k[3], m);
    }
  }

  /** The exit: the first picture swings open over the second, leaf by leaf, each hinged on the one before. */
  function leaves(t) {
    const { cols, rows, p, flatQ, P, Q } = grid, s = rows + 1;
    let up = 0;
    // Quad 0 is the second picture, lying flat.
    for (let e = 0; e < 4; e++) {
      const a = (e >> 1) * P, b = (e & 1) * Q, q = world(a - P / 2, b - Q / 2, 0), m = uv(a, b), x = world(1, 0, 0), y = world(0, 1, 0);
      put('place', e, q[0], q[1], 0); put('flat2', e, m[0], m[1]); put('normal', e, 0, 0, 1); put('along', e, y[0], y[1]); put('across', e, x[0], x[1]);
      put('gaps', e, 1, 1, 1, 1); put('folds', e, 0); put('kind', e, 0);
    }
    names[0] = 0;
    quads = 1;
    for (let j = 0; j < rows; j++) {
      let X = -P / 2, Z = 0, heading = 0, before = 1;
      for (let i = 0; i < cols; i++) {
        const open = at(host.score, 'flip', t, turnAt[i * rows + j]);
        const next = i + 1 < cols ? at(host.score, 'flip', t, turnAt[(i + 1) * rows + j]) : 1;
        if (open <= 0 && (before <= 0 || i === 0)) break;
        const rel = Math.PI * (1 - open);
        const old = heading;
        heading += rel;
        const x = Math.cos(heading), z = Math.sin(heading);
        // Folded back, it lies on the leaf before it, not in it.
        const off = (0.004 * rel) / Math.PI, ox = -Math.sin(old) * off, oz = Math.cos(old) * off;
        const point = (right, down) => world(X + ox + right * p * x, flatQ[(i + right) * s + j + down] - Q / 2, Z + oz + right * p * z);
        const k = [point(0, 0), point(0, 1), point(1, 0), point(1, 1)];
        panel(i, j, k, [rel, next > 0 || open > 0 ? Math.PI * (1 - next) : 0, 0, 0]);
        if (heading > 1e-4) {
          const m = face(k);
          edge(k[0], k[2], m); edge(k[1], k[3], m); edge(k[2], k[3], m);
          up = Math.max(up, Math.min(1, heading));
        }
        X += x * p;
        Z += z * p;
        before = open;
        if (heading > Math.PI * 1.02) break;
      }
    }
    return up;
  }

  /** Fill the buffers for time t and say how it is seen. */
  function compose(t, clock) {
    const s = host.score;
    quads = 0;
    const state = sim.at(clock);
    const hand = state.taken;
    if (!hand && t > s.hold) {
      const lean = at(s, 'lean', t);
      const up = leaves(t);
      return { resting: t >= s.end, live: Math.min(1, up * 1.4) * smooth(0, 0.16, at(s, 'flip', t)), doors: 0, view: camera(0, lean), leaves: true, second: false, up: false, high: 0 };
    }
    const cue = hand ? (state.running ? state.cue : s.tracks.fold.keys[0].t) : t;
    let most = 0, sum = 0;
    const lead = hand ? clock - Math.floor(clock / MIURA_DT + 1e-6) * MIURA_DT : 0;
    for (let v = 0; v < angle.length; v++) {
      let f;
      if (hand) {
        const i = Math.floor(v / (grid.rows + 1)), j = v % (grid.rows + 1);
        const far = Math.hypot((i / grid.cols - 0.5 - state.p) * grid.P, (j / grid.rows - 0.5 - state.q) * grid.Q);
        const ring = Math.min(MIURA_RINGS - 1.001, (far / Math.hypot(grid.P, grid.Q)) * (MIURA_RINGS - 1) * (0.3 + 0.7 * host.opts.travel));
        const a = Math.floor(ring), k = ring - a;
        f = (state.fold[a] + state.speed[a] * lead) * (1 - k) + (state.fold[a + 1] + state.speed[a + 1] * lead) * k;
      } else f = at(s, 'fold', cue, lag[v]);
      angle[v] = clamp(f, -0.5, 1.02) * MIURA_FULL;
      sum += angle[v];
      most = Math.max(most, Math.abs(angle[v]));
    }
    // One mechanism: neighbours may only differ as far as rigid panels allow, which is less the tighter it is folded.
    const mean = sum / angle.length, room = 0.15 / Math.max(0.05, Math.tan(Math.min(Math.abs(mean), 1.56)));
    for (let v = 0; v < angle.length; v++) angle[v] = mean + room * Math.tanh((angle[v] - mean) / room);
    const view = hand ? state.view : at(s, 'camera', cue);
    // The lamp stays on until the last wave has gone through the paper, or nobody would see it on a white sheet.
    const { pull, flat } = cueOf(), lamp = cue > pull ? 1 - smooth(pull + 0.62, Math.min(flat, pull + 1.35), cue) : 0;
    const second = hand ? state.turns % 2 === 1 : false;
    const turn = (at(s, 'turn', cue) * Math.PI) / 180;
    // The pictures change places while the back of the paper is up.
    const over = turn >= Math.PI && !(hand && cue >= cueOf().pull);
    miuraPose(grid, angle, pos);
    const press = at(s, 'jolt', cue);
    sheet(turn, at(s, 'lift', cue), press);
    return { resting: most < 1e-6 && Math.abs(view) < 1e-6, live: Math.max(smooth(0, 0.3, most), lamp), doors: smooth(0.3, 1, view) * 0.85, view: camera(view, 0, press, at(s, 'lift', cue)), leaves: false, second: second !== over, up: Math.cos(turn) > 0.7, high: smooth(0.2, 1, view) };
  }
  const cueOf = () => {
    const s = host.score, k = s.tracks.fold.keys, n = k.length;
    return { start: k[0].t, shut: k[2]?.t ?? k[0].t, pull: k[n - 2].t, flat: k[n - 1].t + 0.26 * host.opts.travel, hold: s.hold };
  };

  function wake() {
    const s = host.score, o = host.opts;
    const key = JSON.stringify([W, H, o.cols, o.rows, o.slant, o.ripple, o.tilt, s.hold, s.tracks]);
    if (sim && key === simKey) return;
    simKey = key;
    const middle = (steps - 1) / 2;
    const rules = miuraHand(grid, { ...cueOf(), fold: (t) => at(s, 'fold', t, middle * 0.4), view: (t) => at(s, 'camera', t) }, o.ripple, pick);
    sim = new Sim({ dt: MIURA_DT, every: 60, ...rules }, host.input);
  }

  /** Lay the paper out at `t`, and put where each of its points will be `gap` later beside it. Returns both cameras. */
  function pair(t, clock, gap) {
    const then = compose(Math.max(0, t + gap), Math.max(0, clock + gap));
    after.fill(NaN);
    for (let i = 0; i < quads; i++) after.set(data.place.subarray(i * 12, i * 12 + 12), names[i] * 12);
    const now = compose(Math.max(0, t), Math.max(0, clock));
    for (let i = 0; i < quads; i++) {
      const from = Number.isNaN(after[names[i] * 12]) ? data.place.subarray(i * 12, i * 12 + 12) : after.subarray(names[i] * 12, names[i] * 12 + 12);
      data.next.set(from, i * 12);
    }
    return [now, then];
  }
  const project = (v, d, i) => {
    const x = d[i] - v.eye[0], y = d[i + 1] - v.eye[1], z = d[i + 2] - v.eye[2];
    const w = x * v.f[0] + y * v.f[1] + z * v.f[2];
    return [((x * v.r[0] + y * v.r[1] + z * v.r[2]) * v.lens[0] * g.canvas.width) / 2 / w, ((x * v.u[0] + y * v.u[1] + z * v.u[2]) * v.lens[1] * g.canvas.height) / 2 / w];
  };
  /** How far the fastest corner travels across the screen while the shutter is open. */
  function travelled(t, clock, open) {
    const [a, b] = pair(t - open / 2, clock - open / 2, open);
    let far = 0;
    for (let i = 0; i < quads * 12; i += 3) {
      const p = project(a.view, data.place, i), q = project(b.view, data.next, i);
      far = Math.max(far, Math.hypot(p[0] - q[0], p[1] - q[1]));
    }
    return far;
  }
  /** Draw how everything moves during `gap`: paper first, then the table behind it. */
  function motion(t, clock, gap, scale) {
    const [a, b] = pair(t, clock, gap);
    for (const k of ['place', 'next']) mesh.update(k, data[k].subarray(0, quads * 12));
    const both = {
      ...scale, eye: a.view.eye, camR: a.view.r, camU: a.view.u, camF: a.view.f, lens: a.view.lens, aside: [0, 0], thick: THICK,
      eye2: b.view.eye, camR2: b.view.r, camU2: b.view.u, camF2: b.view.f,
    };
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    move.use(both);
    gl.bindVertexArray(mesh.vao);
    const base = a.leaves ? 6 : 0;
    gl.drawElements(gl.TRIANGLES, quads * 6 - base, gl.UNSIGNED_INT, base * 4);
    if (base) {
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(2, 8);
      gl.drawElements(gl.TRIANGLES, base, gl.UNSIGNED_INT, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    gl.bindVertexArray(null);
    moveFloor.use(both);
    g.draw();
    gl.disable(gl.DEPTH_TEST);
  }

  const lampOf = (view) => {
    // About 36° above the table; higher while the pack is in the air, so that its shadow stays under it.
    const a = (host.opts.light * Math.PI) / 180, e = 0.63 + 0.33 * view;
    const to = [Math.sin(a) * Math.cos(e), Math.cos(a) * Math.cos(e), Math.sin(e)];
    const r = unit(cross([0, 0, 1], to));
    return { to, r, u: cross(to, r), f: to.map((v) => -v) };
  };

  function render(m, target, index, samples, still, quality, pictures) {
    const o = host.opts;
    const cw = g.canvas.width, ch = g.canvas.height;
    const M = mesh;
    const many = samples > 5 && !m.leaves;
    for (const s of miuraSlots) {
      const n = quads * 4 * STRIDE[s];
      if (n && s !== 'next') M.update(s, data[s].subarray(0, n));
    }
    const count = quads * 6;
    /** The picture lying under the leaves casts nothing and never competes with them for depth. */
    const base = m.leaves ? 6 : 0;
    const paint = (first = base, n = count - base) => { gl.bindVertexArray(M.vao); gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, first * 4); gl.bindVertexArray(null); };

    /* the lamp's view, framed on the paper */
    const lamp = lampOf(m.high);
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    const d = data.place;
    for (let i = 0; i < quads * 12; i += 3) [lamp.r, lamp.u, lamp.f].forEach((a, e) => {
      const v = d[i] * a[0] + d[i + 1] * a[1] + d[i + 2] * a[2];
      lo[e] = Math.min(lo[e], v); hi[e] = Math.max(hi[e], v);
    });
    const pad = 0.08;
    const shared = {
      toLamp: lamp.to, lampR: lamp.r, lampU: lamp.u, lampF: lamp.f, lampMap: lampTex, box: [lo[0] - pad, lo[1] - pad, hi[0] - lo[0] + pad * 2, hi[1] - lo[1] + pad * 2],
      deep: [lo[2] - 0.05, hi[2] - lo[2] + 0.1], turn: (index * 0.381966) % 1, live: m.live, doors: m.doors, eye: m.view.eye, camR: m.view.r, camU: m.view.u, camF: m.view.f, lens: m.view.lens, tooth,
      aside: many ? [(((index + 0.5) * 0.7548777) % 1 - 0.5) * 2 / cw, (((index + 0.5) * 0.5698403) % 1 - 0.5) * 2 / ch] : [0, 0],
    };
    sizeLamp(still && !many ? 1024 : quality > 0.6 ? 768 : 512);
    g.blend('off');
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.bindFramebuffer(gl.FRAMEBUFFER, lampFbo);
    gl.viewport(0, 0, lampTex.width, lampTex.height);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    lampPass.use(shared);
    paint();
    gl.disable(gl.DEPTH_TEST);

    /* contact on the floor */
    if (!m.leaves) {
      g.begin(foot);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      footPass.use({ spread: SPREAD });
      paint();
      gl.blendEquation(gl.FUNC_ADD);
      gl.disable(gl.BLEND);
      g.begin(footSpare); blur.use({ src: foot, dir: [1.1 / FOOT, 0] }); g.draw();
      g.begin(foot); blur.use({ src: footSpare, dir: [0, 1.1 / FOOT] }); g.draw();
    } else g.begin(foot);

    // Many moments, each a fraction of a pixel aside, smooth the edges by themselves; few need several samples per pixel.
    sizeStage(cw, ch, many ? 0 : finest);
    gl.bindFramebuffer(gl.FRAMEBUFFER, stage);
    gl.viewport(0, 0, cw, ch);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const best = still && !many ? 1 : 0;
    const tier = [paper[best], floor[best]];
    const sheetUniforms = {
      ...shared, print: m.second ? pictures.to : pictures.from, lining: linear(o.lining).slice(0, 3), cell: [grid.p, grid.q], paper: [W * 1.7, H * 1.7], sheen: o.sheen, wear: 1, hands: wide ? 1 : -1,
    };
    gl.enable(gl.DEPTH_TEST);
    const table = () => { tier[1].use({ ...shared, foot, ground: linear(o.ground).slice(0, 3), spread: SPREAD, thick: THICK }); g.draw(); };
    tier[0].use(sheetUniforms);
    if (!m.up) paint();
    else {
      // Where two panels meet at a fold, the side that is turned away must not shine through as a hairline.
      const print = wide ? gl.BACK : gl.FRONT, lining = wide ? gl.FRONT : gl.BACK;
      gl.enable(gl.CULL_FACE);
      gl.cullFace(print);
      paint();
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1, 60);
      gl.cullFace(lining);
      paint();
      gl.disable(gl.POLYGON_OFFSET_FILL);
      gl.disable(gl.CULL_FACE);
    }
    if (base) {
      // The picture underneath gives way to every leaf that lies on it.
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(2, 8);
      tier[0].use({ ...sheetUniforms, print: pictures.to });
      paint(0, base);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }
    table();
    gl.disable(gl.DEPTH_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, stage);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.fbo);
    gl.blitFramebuffer(0, 0, cw, ch, 0, 0, cw, ch, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  }

  return {
    layout(changed) {
      if (['*', 'size', 'cols', 'rows', 'slant'].some((k) => changed.has(k))) build();
      return steps;
    },
    onInput: (t) => sim?.forget(t),
    grab(x, y) {
      if (!shown || !shown.taken) {
        const c = cueOf();
        return shownAt <= c.shut || shownAt >= c.pull;
      }
      return Math.abs(pick(x, y, shown.view)[0]) < grid.P;
    },
    draw({ t, clock, still, quality }) {
      wake();
      const pictures = { from: print('from'), to: print('to') };
      const m = compose(t, clock);
      shown = sim.at(clock);
      shownAt = t;
      if (m.resting) {
        g.begin(null);
        rest.use({ src: m.second ? pictures.to : pictures.from });
        g.draw();
        return;
      }
      const open = host.opts.shutter / 360 / 24;
      const far = open > 0 ? travelled(t, clock, open) : 0;
      const samples = far < 1 ? 1 : still ? Math.round(clamp(far / 3.5, 6, m.leaves ? 14 : 24) * (quality > 0.8 ? 1 : 0.5)) : far > 110 && quality > 0.6 && !m.leaves ? 2 : 1;
      let index = 0;
      film.expose(clock, open, samples, far, still, (now, target) => {
        render(compose(Math.max(0, t + now - clock), Math.max(0, now)), target, index++, samples, still, quality, pictures);
      }, (now, gap, scale) => motion(t + now - clock, now, gap, scale));
    },
    dispose() {
      gl.deleteTexture(lampTex.tex);
      gl.deleteFramebuffer(lampFbo);
      gl.deleteFramebuffer(stage);
      gl.deleteRenderbuffer(stageColor);
      gl.deleteRenderbuffer(stageDepth);
      for (const k in prints) gl.deleteTexture(prints[k].tex.tex);
      g.dispose();
    },
  };
}

const miura = define({
  id: 'miura',
  params,
  score,
  mount,
  media: mediaKit,
  poster: 0.31,
  ratio: 0.625,
  interactive: 'press',
  settle: 4.6,
  say: () => '',
});

export { miura };
