import {
  GL, InputTrack, Sim, at, color, curves, define, distanceField, font, fontAt, glslKit, graphemes, isCjk, layoutText, linear, measurer, num, pick, quadVert, rasterize, text,
  type CommonOptions, type Host, type Renderer, type Score, type Tex, type Values,
} from '../../core';

/**
 * Slitscan: a rigid block of type, one word on each side, seen through a slit in time.
 *
 * Every pixel ray-casts the same solid object, but at its own moment: t minus the delay its place on
 * the screen is given by a time map. Nothing is bent. The ribbons are what a turning object looks like
 * when the top of the picture is newer than the bottom, and they vanish by themselves once it rests.
 * The ground belongs to the side that faces you, so it changes in bands while the block goes round;
 * the thickness of the letters only stands out while they turn, so its colour is gone at rest.
 * There is no frame history, so any moment can be asked for in any order.
 */
const params = {
  front: text('LATER', '正面的字', { max: 30, multiline: true, hint: '先出現的一面，可以自己換行' }),
  back: text('NOW', '背面的字', { max: 30, multiline: true, hint: '甩過去之後留下的一面，留空時兩面相同' }),
  font: font('900 "Bodoni 72", "Bodoni MT", Didot, "Playfair Display", "Noto Serif TC", "Songti TC", "PMingLiU", serif'),
  ground: color('#0a0a0a', '正面底色', { clear: true, hint: '可設為透明' }),
  ink: color('#f4f4f2', '正面字色'),
  reverse: color('#f4f4f2', '背面底色', { clear: true, hint: '轉到背面時換成這個顏色' }),
  inkBack: color('#0a0a0a', '背面字色'),
  edge: color('#f0240a', '側面', { hint: '字的厚度，轉動時才長出來，停下就收平' }),
  tall: num(2, '拉高', { min: 1, max: 2.5, step: 0.05, unit: '×', hint: '字最多可以拉到幾倍高來填滿畫面，1 = 原比例' }),
  heft: num(0.8, '細線加粗', { min: 0, max: 1, hint: '把輪廓往外推，細襯線縮小後才不會斷' }),
  lag: num(0.65, '時間差', { min: 0, max: 1.6, step: 0.05, unit: '秒', hint: '畫面最早與最晚處相差的時間，0 = 剛體' }),
  map: pick('fall', '時間分布', { fall: '由上而下', core: '中央向外', slant: '斜向', ring: '放射', weave: '交錯橫帶' }, { hint: '哪裡先、哪裡後' }),
  steps: num(0, '分段', { min: 0, max: 40, step: 1, unit: '段', hint: '把時間切成整段，0 = 連續' }),
  depth: num(0.34, '厚度', { min: 0, max: 0.6, step: 0.01 }),
  size: num(1, '字級', { min: 0.5, max: 1.5, unit: '×', hint: '1 = 剛好填滿畫面，超過會出血' }),
  lens: num(0.5, '透視', { min: 0, max: 1, hint: '越高越像貼近的廣角' }),
  shutter: num(0, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 邊緣俐落' }),
};
type Options = Values<typeof params> & CommonOptions;

const maps = { fall: 0, core: 1, slant: 2, ring: 3, weave: 4 } as const;
/** Tracks as they are packed for the shader, two texels of four: turn, roll, nod, scale; lift, dive. */
const channels = ['turn', 'roll', 'nod', 'scale', 'lift', 'dive'] as const;
const STRIP = 2048; // moments a track is sampled at
const PAST = 256; // steps of pointer history a pixel can look back on
const TICK = 1 / 120;
const SIDE = 1024; // longest side of the lettering's distance field

/** How light a colour is, 0..1. */
const slitLuma = (c: string) => { const [r, g, b] = linear(c); return r * 0.21 + g * 0.72 + b * 0.07; };

function score({ lag, map, ink, inkBack }: Options): Score {
  const late = lag * (map === 'core' ? 0.62 : 1); // that map never uses the whole delay
  const a = 1.3; // the first row reads the front word
  const go = a + late + 1.2; // every row has arrived and the word has been read
  const b = go + 1.95;
  const hold = b + late + 1.55;
  const out = 1.2;
  // It opens and closes inside a stroke of whichever word is printed darker, so the loop is joined in a full, dark frame.
  const home = slitLuma(inkBack) <= slitLuma(ink) ? 180 : 0;
  // At rest it still turns a hair. The longer the delay, the further apart the rows are in that turn, so the less of it.
  const sway = 1.2 * Math.min(1, 0.55 / Math.max(lag, 0.1));
  return {
    tracks: {
      turn: {
        label: '轉身', unit: '°',
        keys: [{ t: 0, v: home - 720, e: [0.3, 0.08, 0.2, 1] }, { t: a, v: sway, e: 'linear' }, { t: go, v: -sway, e: [0.5, 0, 0.35, 1] },
          { t: go + 0.62, v: -34, e: [0.62, 0, 0.2, 1] }, { t: go + 1.62, v: 547, e: curves.swing }, { t: b + 0.1, v: 540 - sway, e: 'linear' }, { t: hold, v: 540 + sway, e: [0.6, 0, 0.45, 1] }, { t: hold + 1.05, v: 720 + home }],
      },
      roll: { label: '傾斜', unit: '°', keys: [{ t: 0, v: 16, e: curves.settle }, { t: a, v: 0 }, { t: go, v: 0, e: curves.swing }, { t: go + 0.62, v: -7, e: [0.5, 0, 0.3, 1] }, { t: go + 1.2, v: 9, e: curves.swing }, { t: b, v: 0 }, { t: hold, v: 0, e: curves.swing }, { t: hold + out, v: -6 }] },
      nod: { label: '俯仰', unit: '°', keys: [{ t: go, v: 0, e: curves.swing }, { t: go + 0.62, v: 10, e: [0.5, 0, 0.3, 1] }, { t: go + 1.2, v: -12, e: curves.settle }, { t: b, v: 0 }] },
      scale: { label: '大小', unit: '×', keys: [{ t: 0, v: 1.3, e: curves.settle }, { t: a, v: 1, e: 'linear' }, { t: go, v: 1.012, e: curves.swing }, { t: go + 0.62, v: 0.93, e: [0.5, 0, 0.3, 1] }, { t: go + 1.15, v: 1.36, e: curves.swing }, { t: b, v: 1, e: 'linear' }, { t: hold, v: 1.015 }] },
      lift: { label: '升降', keys: [{ t: 0, v: -0.5, e: curves.settle }, { t: a, v: 0 }, { t: go + 0.1, v: 0, e: curves.swing }, { t: go + 0.7, v: -0.16, e: [0.5, 0, 0.4, 1] }, { t: go + 1.4, v: 0.14, e: curves.swing }, { t: b, v: 0 }] },
      dive: { label: '鑽進筆畫', keys: [{ t: 0, v: 1, e: [0.16, 0.3, 0.2, 1] }, { t: 1.05, v: 0 }, { t: hold + 0.25, v: 0, e: [0.62, 0, 0.8, 0.72] }, { t: hold + out, v: 1 }] },
    },
    marks: [{ t: a, label: '正面' }, { t: a + late, label: '末列到位' }, { t: go + 0.62, label: '甩出' }, { t: b, label: '背面' }, { t: b + late, label: '末列到位' }, { t: hold + 0.6, label: '鑽進筆畫' }],
    hold,
    end: hold + out - 0.04 + late,
  };
}

const slitFrag = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D words;    // r: front word, g: back word; signed distance in stage units
uniform sampler2D strip;    // the score, sampled: row 0 and 1 hold four tracks each
uniform sampler2D past;     // yaw and nod added by the pointer, newest first
uniform vec2 res, extent;
uniform float now, rate, newest, live, lag, steps, open, thick, cam, size, samples, settle;
uniform int map, steady;   // steady: march steps
uniform vec4 ground, reverse, ink, inkBack, edge;
uniform vec3 aimA, aimB;    // the roomiest spot in each word's strokes, and how far to zoom to fill the frame with it
${glslKit}
const float RAD = 0.017453292;

float slitIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

/* How late this place is, 0..1. */
float lateness(vec2 p) {
  float wide = res.x / res.y, v = 0.5 - 0.5 * p.y, d;
  if (map == 0) d = v;
  else if (map == 1) d = abs(p.y) * 0.62; // half the height to run through, so less delay for the same ribbon
  else if (map == 2) d = 0.62 * v + 0.38 * (0.5 + 0.5 * p.x / wide);
  else if (map == 3) d = length(p) / length(vec2(wide, 1.0));
  else { float band = floor(clamp(v, 0.0, 0.9999) * 10.0); d = mod(band, 2.0) < 0.5 ? band / 22.0 : 1.0 - (9.0 - band) / 22.0; }
  d = clamp(d, 0.0, 1.0);
  return steps > 0.5 ? floor(min(d, 0.9999) * steps) / max(steps - 1.0, 1.0) : d;
}
vec4 track(float t, int row) {
  float x = clamp(t * rate, 0.0, ${STRIP - 1}.0), i = min(floor(x), ${STRIP - 2}.0);
  return mix(texelFetch(strip, ivec2(i, row), 0), texelFetch(strip, ivec2(i + 1.0, row), 0), x - i);
}
vec2 hand(float t) {
  float x = clamp((newest - t) / ${TICK}, 0.0, ${PAST - 1}.0), i = min(floor(x), ${PAST - 2}.0);
  return mix(texelFetch(past, ivec2(i, 0), 0), texelFetch(past, ivec2(i + 1.0, 0), 0), x - i).xy;
}
float word(vec2 p, float side) {
  vec2 d = textureLod(words, vec2(side * p.x, -p.y) / extent * 0.5 + 0.5, 0.0).rg;
  return (side > 0.0 ? d.r : d.g);
}

/* The object as it was at time t, seen through screen point p. */
vec4 look(vec2 p, float t) {
  vec4 a = track(t, 0), b = track(t, 1);
  vec2 h = live > 0.5 ? hand(t) : vec2(0.0);
  float yaw = a.x * RAD + h.x, roll = a.y * RAD, nod = a.z * RAD + h.y;
  float cy = cos(yaw), sy = sin(yaw), cx = cos(nod), sx = sin(nod), cz = cos(roll), sz = sin(roll);
  // Object to world: turn, then nod, then roll.
  mat3 R = mat3(cz, sz, 0.0, -sz, cz, 0.0, 0.0, 0.0, 1.0)
    * mat3(1.0, 0.0, 0.0, 0.0, cx, sx, 0.0, -sx, cx) * mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);

  p = (p - vec2(0.0, b.x) * (1.0 - clamp(b.y, 0.0, 1.0))) / (a.w * size);
  // Diving scales the picture about a spot that lies inside a stroke, wherever that spot is right now.
  vec3 aim = mix(aimB, aimA, smoothstep(-0.35, 0.35, cy));
  // Flat as print when it faces you; the sides rise as it turns away.
  float deep = max(thick * smoothstep(0.05, 0.5, abs(sy)) * (1.0 - smoothstep(0.1, 0.8, b.y)), 0.002); // no side wall may stand in the way at the end
  vec3 spot = R * vec3(aim.xy, deep * clamp(cy * 4.0, -1.0, 1.0));
  float zoom = exp(-b.y * aim.z);
  p = p * zoom + spot.xy * (cam - deep) / (cam - spot.z) * (1.0 - zoom);
  float px = 2.0 / res.y / (a.w * size) * zoom;

  vec3 ro = vec3(0.0, 0.0, cam) * R, rd = vec3(p, deep - cam) * R;
  vec4 field = ro.z >= 0.0 ? ground : reverse;
  rd += vec3(1e-6);
  vec3 box = vec3(extent, deep), k = 1.0 / rd, m = -ro * k, w = abs(k) * box;
  vec3 e0 = m - w, e1 = m + w;
  float t0 = max(max(e0.x, e0.y), e0.z), t1 = min(min(e1.x, e1.y), e1.z);
  if (t0 >= t1) return field;
  vec3 q = ro + rd * t0;
  float side = q.z >= 0.0 ? 1.0 : -1.0;
  // A sheet of ground colour lies between the two words, so neither shows through the other.
  // It has no edge, or slivers of the far word would peek out beside the near one.
  if (m.z > t0) t1 = min(t1, m.z);
  else if (m.z > 0.0) return field;

  float d = word(q.xy, side), seen = 0.0;
  if (e0.z >= t0) seen = clamp(0.5 - d / px, 0.0, 1.0);
  vec4 face = side > 0.0 ? ink : inkBack;
  if (seen >= 1.0) return face;
  if (deep < 0.0021) return mix(field, face, seen); // lying flat: there is no side to look for
  float run = 1.0 / length(rd.xy), s = t0, near = 9.0, before = d;
  bool hit = d < 0.0 && seen == 0.0;
  for (int i = 0; i < 64; i++) {
    if (i >= steady || hit) break;
    s += max(d, px * 0.4) * run;
    if (s > t1) break;
    d = word(ro.xy + rd.xy * s, side);
    if (d < px * 0.15) hit = true;
    if (d < before) near = min(near, d / px);
    before = d;
  }
  float wall = hit ? 1.0 : clamp(0.5 - near, 0.0, 1.0);
  return mix(mix(field, edge, wall), face, seen);
}

void main() {
  vec4 sum = vec4(0.0), lo = vec4(9.0), hi = vec4(-9.0);
  float n = 0.0, seed = slitIgn(gl_FragCoord.xy);
  // While the block spins, neighbouring rows see it at very different angles and its edges lie down into
  // ribbons thinner than a pixel. Those rows are looked at more often, the calm ones less.
  vec2 at = (gl_FragCoord.xy * 2.0 - res) / res.y, up = vec2(0.0, 2.0 / res.y);
  float shear = abs(track(now - lateness(at + up) * lag, 0).x - track(now - lateness(at) * lag, 0).x) * RAD * extent.x * res.y * 0.5;
  bool dense = shear > 0.8 && steps < 0.5;
  float looks = dense ? samples * 1.4 : samples, enough = dense ? settle * 2.0 : settle;
  for (float i = 0.0; i < 32.0; i++) {
    if (i >= looks) break;
    // Flat ink: once the first few looks agree, the pixel is settled.
    if (i == enough && all(lessThan(hi - lo, vec4(0.002)))) break;
    vec2 j = samples > 1.0 ? fract(vec2(0.7548777, 0.6180340) * i + vec2(0.3, 0.15)) - 0.5 : vec2(0.0); // the first three already span the pixel
    vec2 p = ((gl_FragCoord.xy + j) * 2.0 - res) / res.y;
    float when = samples > 1.0 && steps < 0.5 ? fract(seed + i * 0.6180340) - 0.5 : 0.0;
    vec4 c = look(p, now + when * open - lateness(p) * lag);
    lo = min(lo, c); hi = max(hi, c); sum += c; n++;
  }
  sum /= n;
  o = vec4((toSrgb(sum.rgb / max(sum.a, 1e-4)) + dither(gl_FragCoord.xy)) * sum.a, sum.a);
}`;

interface Lettering {
  x: number;
  y: number;
  /** How large it came out, less what its breaks cost. */
  worth: number;
  /** A slit through a letter that is narrower than this reads as a crack. Stage units. */
  crack: number;
  draw(ctx: CanvasRenderingContext2D, ppu: number): void;
}

const slitMark = /[、。，．・：；？！）〕］｝〉》」』】〙〞…—～々!),.:;?\]}%‰℃]/;
const slitOpen = /[（〔［｛〈《「『【〘〝([{$£¥#]/;
/** What it costs to start a new line before character i. */
function slitCut(chars: string[], i: number): number {
  const [a, b] = [chars[i - 1], chars[i]];
  if (slitMark.test(b) || slitOpen.test(a)) return 50;
  if (/\s/.test(a) || /\s/.test(b) || isCjk(a) || isCjk(b)) return 0;
  return /[aeiouy]/i.test(a) && !/[aeiouy]/i.test(b) ? 0.7 : 1; // inside a Latin word, after a vowel if there is one
}

/** Break one paragraph into exactly n lines of nearly equal width. */
function slitBreak(source: string, n: number, spec: string): { lines: string[]; torn: boolean } | null {
  const chars = graphemes(source);
  if (n > chars.length) return null;
  const pen = measurer(spec, 100);
  const run = [0];
  for (const c of chars) run.push(run[run.length - 1] + pen.measureText(c).width);
  const want = run[chars.length] / n;
  // best[k][i]: the cheapest way to set the first i characters in k lines
  const best = Array.from({ length: n + 1 }, () => new Array<number>(chars.length + 1).fill(Infinity));
  const from = best.map((row) => row.map(() => 0));
  best[0][0] = 0;
  for (let k = 1; k <= n; k++) {
    for (let i = k; i <= chars.length; i++) {
      for (let j = k - 1; j < i; j++) {
        if (best[k - 1][j] === Infinity) continue;
        const cost = best[k - 1][j] + ((run[i] - run[j]) / want - 1) ** 2 + (j ? slitCut(chars, j) * 0.6 : 0);
        if (cost < best[k][i]) { best[k][i] = cost; from[k][i] = j; }
      }
    }
  }
  const lines: string[] = [];
  let torn = false;
  for (let k = n, i = chars.length; k > 0; i = from[k--][i]) {
    lines.unshift(chars.slice(from[k][i], i).join('').trim());
    if (from[k][i] && slitCut(chars, from[k][i]) > 0) torn = true;
  }
  return lines.every(Boolean) ? { lines, torn } : null;
}

const SLIT_SET = 200; // px per em that type is measured at
/** One letter as its neighbours meet it: how far its ink reaches to either side, row by row from `top` down (y down, baseline at 0). */
interface SlitOutline { top: number; left: Float32Array; right: Float32Array; from: number; to: number }

function slitOutline(ch: string, spec: string): SlitOutline {
  const { data, width, height, ox, oy } = rasterize(ch, spec, SLIT_SET);
  const left = new Float32Array(height).fill(1e6), right = new Float32Array(height).fill(-1e6);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[y * width + x] < 90) continue;
      left[y] = Math.min(left[y], x - ox);
      right[y] = x + 1 - ox;
    }
  }
  return { top: -oy, left, right, from: Math.min(...left), to: Math.max(...right) };
}

/**
 * How far apart two origins have to be for `gap` to stay open at the closest place, measured the way
 * the word will really look: letters fattened by rimX, rimY and drawn out `up` times.
 */
function slitNest(a: SlitOutline, b: SlitOutline, gap: number, rimX: number, rimY: number, up: number): number {
  let need = a.to - b.from - SLIT_SET * 0.12; // an L may reach under a T, but not for long
  const reach = Math.ceil(gap / up + 2 * rimY);
  for (let i = 0; i < a.right.length; i++) {
    if (a.right[i] < -1e5) continue;
    const j = i + a.top - b.top;
    for (let q = Math.max(0, j - reach); q <= Math.min(b.left.length - 1, j + reach); q++) {
      const dy = Math.max(0, Math.abs(q - j) - 2 * rimY) * up;
      if (dy < gap) need = Math.max(need, a.right[i] - b.left[q] + 2 * rimX + Math.sqrt(gap * gap - dy * dy));
    }
  }
  return need;
}

/**
 * Close slits that run right through a letter, open at both ends and narrower than `most` px: at display
 * size the hair between two serifs looks like a fault. The tip of a counter is open at one end only and stays.
 */
function slitMend(ink: Uint8ClampedArray, w: number, h: number, most: number) {
  let mended = false;
  for (const [along, across, n, m] of [[1, w, w, h], [w, 1, h, w]]) {
    const run = new Uint8Array(w * h);
    let any = false;
    for (let row = 0; row < m; row++) {
      for (let i = 0, open = -1; i < n; i++) {
        if (ink[row * across + i * along] < 24) continue;
        if (open >= 0 && i - open > 1 && i - open <= most + 1) { any = true; for (let k = open + 1; k < i; k++) run[row * across + k * along] = 1; }
        open = i;
      }
    }
    if (!any) continue;
    for (let s = 0; s < run.length; s++) {
      if (run[s] !== 1) continue;
      const slit = [s];
      run[s] = 2;
      let above = false, below = false;
      for (let k = 0; k < slit.length; k++) {
        const p = slit[k];
        for (const q of [p - along, p + along, p - across, p + across]) if (run[q] === 1) { run[q] = 2; slit.push(q); }
        above ||= !run[p - across] && ink[p - across] < 24;
        below ||= !run[p + across] && ink[p + across] < 24;
      }
      if (!above || !below) continue;
      for (const p of slit) {
        let a = p, b = p;
        while (run[a]) a -= along;
        while (run[b]) b += along;
        run[p] = 3;
        // The same rows of soft edge above and below as the pieces on either side have.
        for (const e of [0, -across, across]) {
          if (e && run[p + e]) continue;
          const soft = Math.min(ink[a - 2 * along + e], ink[b + 2 * along + e]);
          ink[p + e] = Math.max(ink[p + e], soft > 127 || (!e && Math.max(ink[a], ink[b]) > 200) ? 255 : soft);
        }
      }
      for (const p of slit) for (const q of [p - along, p + along]) if (run[q] !== 3) ink[q] = Math.max(ink[q], ink[p]); // the soft rim on either side
      mended = true;
    }
  }
  if (!mended) return;
  // Where a slit was wider in one spot, a pinhole is left.
  const seen = new Uint8Array(w * h);
  for (let s = 0; s < ink.length; s++) {
    if (seen[s] || ink[s] > 127) continue;
    const hole = [s];
    seen[s] = 1;
    for (let k = 0; k < hole.length; k++) {
      const x = hole[k] % w, y = (hole[k] / w) | 0;
      for (const q of [x ? hole[k] - 1 : s, x < w - 1 ? hole[k] + 1 : s, y ? hole[k] - w : s, y < h - 1 ? hole[k] + w : s]) if (!seen[q] && ink[q] <= 127) { seen[q] = 1; hole.push(q); }
    }
    if (hole.length < most * most * 2) for (const q of hole) ink[q] = 255;
  }
  // And soft pixels that no longer lie on any edge.
  for (let y = 1; y < h - 1; y++) {
    for (let i = y * w + 1; i < y * w + w - 1; i++) {
      if (ink[i] > 127 && ink[i] < 255 && ink[i - 1] > 127 && ink[i + 1] > 127 && ink[i - w] > 127 && ink[i + w] > 127) ink[i] = 255;
    }
  }
}

/** Set a word as large as the stage allows, on as many lines as that takes, every line centred on its ink. */
function typeset(source: string, spec: string, halfW: number, halfH: number, tall: number, heft: number): Lettering {
  const U = SLIT_SET;
  const paragraphs = source.split('\n').map((l) => l.trim()).filter(Boolean);
  const pen = document.createElement('canvas').getContext('2d')!;
  pen.font = fontAt(spec, U);
  const fill = 0.94;
  const cut = new Map<string, SlitOutline>();
  const outline = (ch: string) => cut.get(ch) ?? cut.set(ch, slitOutline(ch, spec)).get(ch)!;
  let won: Lettering = { x: 0.1, y: 0.1, worth: 0, crack: 0, draw: () => {} };
  let top = 0;
  for (let n = 1; n <= 8; n++) {
    const parts = paragraphs.map((l) => slitBreak(l, n, spec));
    if (!parts.length || parts.some((q) => !q)) break;
    const lines = parts.flatMap((q) => q!.lines);
    const rows = lines.map((line) => layoutText(line, { font: spec, size: U, tracking: -0.02 }).glyphs).filter((g) => g.length);
    const square = rows.some((g) => g.some((q) => q.cjk));
    const rim = heft * (square ? 0.004 : 0.015);
    let placed: { ch: string; x: number; y: number }[] = [];
    let wide = 0, high = 0, low = 0, k = 0, up = 1, rimX = 0;
    // Gaps are measured on the finished letters, but how large and how tall those are depends on the gaps. It settles in a few rounds.
    for (let round = 0; round < 4; round++) {
      rimX = k ? Math.min(rim / k, heft * U * 0.02) : 0; // small type has small counters to lose
      const rimY = rimX / up, gap = U * 0.045;
      placed = [];
      wide = high = low = 0;
      let y = 0;
      rows.forEach((glyphs, row) => {
        let shut = 0;
        const natural = glyphs.map((q, i) => {
          const p = glyphs[i - 1];
          // Two full-width marks in a row would leave a hole: close them up by half a square.
          if (p && p.cjk && q.cjk && slitMark.test(q.ch) && slitMark.test(p.ch)) shut += U / 2;
          return q.x - shut;
        });
        const xs = natural.slice();
        // Chinese keeps its squares. Everything else is spaced by its outlines: one even gap, never a touch.
        for (let i = 1; i < glyphs.length; i++) {
          const [p, q] = [glyphs[i - 1], glyphs[i]];
          if (p.cjk || q.cjk) { xs[i] = xs[i - 1] + natural[i] - natural[i - 1]; continue; }
          const blank = q.x - p.x - p.w + 0.02 * U;
          xs[i] = xs[i - 1] + slitNest(outline(p.ch), outline(q.ch), gap, rimX, rimY, up) + (blank > 1 ? blank : 0);
        }
        const ink = glyphs.map((q, i) => {
          const m = pen.measureText(q.ch);
          return [xs[i] - m.actualBoundingBoxLeft - rimX, xs[i] + m.actualBoundingBoxRight + rimX, m.actualBoundingBoxAscent + rimY, m.actualBoundingBoxDescent + rimY];
        });
        const rise = Math.max(...ink.map((q) => q[2]));
        const down = Math.max(...ink.map((q) => q[3]));
        // Chinese sits in a square whatever the character; Latin lines close up on their own ink.
        const wideRow = glyphs.some((q) => q.cjk);
        if (row) y += wideRow ? U * 0.86 : rise;
        else high = -rise;
        // Marks at either end hang out half way, so the words look centred.
        let i = 0, j = ink.length - 1;
        while (j > 0 && slitMark.test(glyphs[j].ch)) j--;
        while (i < j && slitOpen.test(glyphs[i].ch)) i++;
        const middle = (ink[i][0] + ink[j][1] + ink[0][0] + ink[ink.length - 1][1]) / 4;
        glyphs.forEach((q, e) => placed.push({ ch: q.ch, x: xs[e] - middle, y }));
        wide = Math.max(wide, ink[ink.length - 1][1] - middle, middle - ink[0][0]);
        low = y + down;
        y += wideRow ? U * 0.14 : down + (gap * 1.25) / up;
      });
      if (!(wide > 0 && low > high)) break;
      k = Math.min((halfW * fill) / wide, (2 * halfH * fill) / (low - high)); // stage units per layout px
      // Drawn out like a compressed cut of the same face. A Chinese character stands less of it.
      up = Math.min(square ? 1 + (tall - 1) * 0.35 : tall, (2 * halfH * fill) / ((low - high) * k));
    }
    if (!(wide > 0 && low > high)) break;
    const long = Math.max(...lines.map((l) => graphemes(l).length));
    const lone = long > 2 && lines.some((l) => graphemes(l).length === 1);
    const worth = k * Math.sqrt(up) * (parts.some((q) => q!.torn) ? 0.66 : 1) * (lone ? 0.75 : 1);
    if (worth <= top) continue;
    top = worth;
    const [scale, stretch, set, middle, fat] = [k, up, placed, (high + low) / 2, rimX * k];
    won = {
      x: wide * k,
      y: ((low - high) / 2) * k * up,
      worth,
      crack: square ? 0 : U * 0.024 * k,
      draw(ctx, ppu) {
        const f = scale * ppu;
        ctx.save();
        // Always set at the size it was measured at: a face with optical sizes is a different drawing at every other one.
        ctx.scale(f, f * stretch);
        ctx.font = fontAt(spec, U);
        // Pushed out sideways here and up and down below: along a square, so that serifs keep their corners.
        const push = fat * ppu, laps = Math.ceil(push * 2); // half a pixel apart, or a hairline comes out striped
        for (let i = -laps; i <= laps; i++) {
          for (const q of set) ctx.fillText(q.ch, q.x + (laps ? (i / laps) * push : 0) / f, q.y - middle);
        }
        ctx.restore();
        if (!laps) return;
        const { canvas } = ctx;
        const once = document.createElement('canvas');
        once.width = canvas.width;
        once.height = canvas.height;
        once.getContext('2d')!.drawImage(canvas, 0, 0);
        const m = ctx.getTransform(); // the shift is along the type's own upright, which may lie on its side
        ctx.save();
        for (let i = -laps; i <= laps; i++) {
          const d = (i / laps) * push;
          ctx.setTransform(1, 0, 0, 1, m.c * d, m.d * d);
          ctx.drawImage(once, 0, 0);
        }
        ctx.restore();
      },
    };
  }
  return won;
}

/** Both words as one two-channel distance field, plus the spot in each where a stroke is widest. */
function engrave(o: Options, aspect: number) {
  const said = [o.front.trim() || o.back, o.back.trim() || o.front];
  let both = said.map((word) => typeset(word, o.font, aspect, 1, o.tall, o.heft));
  let turned = false;
  if (aspect < 0.8 && !graphemes(said.join('')).some(isCjk)) {
    // An upright stage: a Latin word stays whole and runs up the frame, unless it reads larger in lines.
    const up = said.map((word) => typeset(word, o.font, 1, aspect, o.tall, o.heft));
    turned = up[0].worth + up[1].worth > (both[0].worth + both[1].worth) * 1.05;
    if (turned) both = up.map((w) => ({ ...w, x: w.y, y: w.x }));
  }
  const margin = 0.05;
  const extent = [Math.max(both[0].x, both[1].x) + margin, Math.max(both[0].y, both[1].y) + margin];
  const ppu = SIDE / 2 / Math.max(extent[0], extent[1]);
  const width = Math.ceil(extent[0] * 2 * ppu);
  const height = Math.ceil(extent[1] * 2 * ppu);
  const data = new Float32Array(width * height * 2);
  const reach = Math.hypot(aspect, 1);
  const aims = both.map((word, c) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.translate(width / 2, height / 2);
    if (turned) ctx.rotate(-Math.PI / 2);
    word.draw(ctx, ppu);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const ink = new Uint8ClampedArray(width * height);
    for (let i = 0; i < ink.length; i++) ink[i] = rgba[i * 4 + 3] * 1.15; // nor are emoji, or a hairline that was thickened by overprinting, quite opaque
    if (word.crack) slitMend(ink, width, height, Math.round(word.crack * ppu));
    const d = distanceField({ data: ink, width, height });
    let best = -Infinity, spot = [0, 0], room = 0.02;
    for (let i = 0; i < d.length; i++) {
      const u = d[i] / ppu;
      data[i * 2 + c] = u;
      if (u >= 0) continue;
      const x = ((i % width) + 0.5) / ppu - extent[0];
      const y = extent[1] - (((i / width) | 0) + 0.5) / ppu;
      const worth = -u * (1 - 0.35 * (Math.hypot(x, y) / reach)); // wide, and not too far out
      if (worth > best) { best = worth; spot = [x, y]; room = -u; }
    }
    return [c ? -spot[0] : spot[0], spot[1], Math.log(((reach / Math.min(o.size, 1) + Math.hypot(spot[0], spot[1])) * 1.45) / room)]; // far enough in that nothing but this stroke is left, wherever it sits
  });
  return { data, width, height, extent, aims };
}

/** A small table of 32-bit floats the shader reads texel by texel. Half floats would show as steps in a turn. */
function floatTable(g: GL, width: number, height: number) {
  const { gl } = g;
  const tex = gl.createTexture()!;
  const table: Tex & { data: Float32Array; send(): void } = {
    tex, width, height,
    data: new Float32Array(width * height * 4),
    send() {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.FLOAT, table.data);
    },
  };
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  return table;
}

/** What the finger has done to the object, with a short memory of where it was. */
interface Grip {
  yaw: number; nod: number; vYaw: number; vNod: number;
  held: boolean; x: number; y: number; fromYaw: number; fromNod: number; rest: number;
  /** Rings of the last PAST steps. */
  yaws: Float32Array; nods: Float32Array; head: number;
}

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const program = g.program(quadVert, slitFrag);
  const strip = floatTable(g, STRIP, 2);
  const past = floatTable(g, PAST, 1);
  let words: Tex | null = null;
  let extent = [1, 1];
  let aims = [[0, 0, 1], [0, 0, 1]];
  let shown: Score | null = null;

  const sim = new Sim<Grip>({
    dt: TICK,
    init: () => ({ yaw: 0, nod: 0, vYaw: 0, vNod: 0, held: false, x: 0, y: 0, fromYaw: 0, fromNod: 0, rest: 0, yaws: new Float32Array(PAST), nods: new Float32Array(PAST), head: 0 }),
    clone: (s) => ({ ...s, yaws: s.yaws.slice(), nods: s.nods.slice() }),
    advance(s, t, input: InputTrack) {
      const q = input.at(t);
      if (q.down && !s.held) { s.x = q.x; s.y = q.y; s.fromYaw = s.yaw; s.fromNod = s.nod; }
      // Let go: coast a little, then come to rest on whichever word is nearer.
      if (!q.down && s.held) s.rest = Math.round((s.yaw + s.vYaw * 0.16) / Math.PI) * Math.PI;
      s.held = q.down;
      const toYaw = q.down ? s.fromYaw + (q.x - s.x) * Math.PI * 1.7 : s.rest;
      const toNod = q.down ? s.fromNod + (q.y - s.y) * 1.5 : 0;
      const stiff = q.down ? 560 : 95;
      const drag = q.down ? 44 : 11;
      s.vYaw += (stiff * (toYaw - s.yaw) - drag * s.vYaw) * TICK;
      s.vNod += (stiff * (toNod - s.nod) - drag * s.vNod) * TICK;
      s.yaw += s.vYaw * TICK;
      s.nod += s.vNod * TICK;
      s.head = (s.head + 1) % PAST;
      s.yaws[s.head] = s.yaw;
      s.nods[s.head] = s.nod;
    },
  }, host.input);

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.front + o.back);
      if (['*', 'size', 'font', 'front', 'back', 'tall', 'heft'].some((k) => changed.has(k)) && host.width && host.height) {
        const e = engrave(o, host.width / host.height);
        if (words) g.gl.deleteTexture(words.tex);
        words = g.texture({ data: e.data, width: e.width, height: e.height, channels: 2 });
        ({ extent, aims } = e);
      }
      return 1;
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s } = host;
      if (!words) return;
      const rate = (STRIP - 1) / Math.max(s.end, 0.1);
      if (shown !== s) {
        // The easing has to be read at a different moment in every row, so the whole score goes to the GPU.
        shown = s;
        for (let i = 0; i < STRIP; i++) channels.forEach((id, c) => { strip.data[((c >> 2) * STRIP + i) * 4 + (c & 3)] = at(s, id, i / rate); });
        strip.send();
      }
      const open = o.shutter / 360 / 24;
      const live = host.input.touches.length > 0;
      const newest = Math.max(0, Math.floor((clock + open / 2) / TICK) + 1) * TICK;
      if (live) {
        const grip = sim.at(newest);
        for (let i = 0; i < PAST; i++) {
          const k = (grip.head - i + PAST) % PAST;
          past.data[i * 4] = grip.yaws[k];
          past.data[i * 4 + 1] = grip.nods[k];
        }
        past.send();
      }
      g.blend('off');
      g.begin(null);
      program.use({
        words, strip, past, res: [g.canvas.width, g.canvas.height], extent,
        now: t, rate, newest: newest + t - clock, live: live ? 1 : 0, lag: o.lag, steps: o.steps, open, map: maps[o.map as keyof typeof maps],
        thick: Math.max(o.depth / 2, 0.002), cam: Math.max(1.4, extent[0]) * (5.6 - 4 * o.lens), size: o.size, samples: still ? 20 : quality > 0.8 ? 5 : 4, settle: still ? 7 : 2, steady: still ? 64 : 20,
        ground: linear(o.ground), reverse: linear(o.reverse), ink: linear(o.ink), inkBack: linear(o.inkBack), edge: linear(o.edge), aimA: aims[0], aimB: aims[1],
      });
      g.draw();
    },
    dispose: () => g.dispose(),
  };
}

export const slitscan = define({
  id: 'slitscan',
  params,
  score,
  mount,
  poster: 0.67, // the back word has just come into reading at the top, ribbons still below it
  ratio: 0.625,
  interactive: 'press',
  settle: 3.2,
  say: (o) => [o.front, o.back].filter(Boolean).join('，'),
});
