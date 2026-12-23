import {
  GL, InputTrack, Sim, at, color, curves, define, distanceField, fitText, font, fontAt, glslKit, linear, num, pick, quadVert, text,
  type CommonOptions, type Host, type Renderer, type Score, type Tex, type Values,
} from '../../core';

/**
 * Slitscan: a rigid block of type, one word on each side, seen through a slit in time.
 *
 * Every pixel ray-casts the same solid object, but at its own moment: t minus the delay its place on
 * the screen is given by a time map. Nothing is bent. The ribbons are what a turning object looks like
 * when the top of the picture is newer than the bottom, and they vanish by themselves once it rests.
 * There is no frame history, so any moment can be asked for in any order.
 */
const params = {
  front: text('過去', '正面的字', { max: 30, hint: '先出現的一面' }),
  back: text('現在', '背面的字', { max: 30, hint: '甩過去之後留下的一面，留空時兩面相同' }),
  font: font('900 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  ground: color('#1733d6', '底色', { clear: true, hint: '可設為透明' }),
  ink: color('#f3ead9', '字色'),
  edge: color('#ff4a1c', '側面', { hint: '字的厚度，只在轉動時露出' }),
  lag: num(0.7, '時間差', { min: 0, max: 1.6, step: 0.05, unit: '秒', hint: '畫面最早與最晚處相差的時間，0 = 剛體' }),
  map: pick('fall', '時間分布', { fall: '由上而下', core: '中央向外', slant: '斜向', ring: '放射', weave: '交錯橫帶' }, { hint: '哪裡先、哪裡後' }),
  steps: num(0, '分段', { min: 0, max: 40, step: 1, unit: '段', hint: '把時間切成整段，0 = 連續' }),
  depth: num(0.34, '厚度', { min: 0, max: 0.6, step: 0.01 }),
  size: num(1, '字級', { min: 0.5, max: 1.5, unit: '×', hint: '1 = 剛好填滿畫面，超過會出血' }),
  lens: num(0.5, '透視', { min: 0, max: 1, hint: '越高越像貼近的廣角' }),
  shutter: num(20, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
};
type Options = Values<typeof params> & CommonOptions;

const maps = { fall: 0, core: 1, slant: 2, ring: 3, weave: 4 } as const;
/** Tracks as they are packed for the shader, two texels of four. */
const channels = ['turn', 'roll', 'nod', 'scale', 'slide', 'lift', 'dive'] as const;
const STRIP = 2048; // moments a track is sampled at
const PAST = 256; // steps of pointer history a pixel can look back on
const TICK = 1 / 120;
const SIDE = 1024; // longest side of the lettering's distance field

function score({ lag }: Options): Score {
  const a = 1.65; // the leading row reads the front word
  const go = a + lag + 0.7; // every row has arrived and has been read
  const b = go + 2.05;
  const hold = b + lag + 1.35;
  const out = 1;
  return {
    tracks: {
      turn: {
        label: '轉身', unit: '°',
        keys: [{ t: 0, v: -360, e: [0.5, 0.1, 0.3, 1] }, { t: 1.25, v: 14, e: curves.swing }, { t: a, v: 0, e: 'linear' }, { t: go, v: -5, e: [0.45, 0, 0.55, 1] },
          { t: go + 0.6, v: -38, e: [0.46, 0, 0.42, 1] }, { t: go + 1.7, v: 558, e: curves.swing }, { t: b, v: 540, e: 'linear' }, { t: hold + out, v: 548 }],
      },
      roll: { label: '傾斜', unit: '°', keys: [{ t: 0.1, v: 22, e: curves.settle }, { t: a - 0.1, v: 0 }, { t: go + 0.1, v: 0, e: curves.swing }, { t: go + 0.66, v: -8, e: curves.swing }, { t: go + 1.2, v: 12, e: curves.swing }, { t: b, v: 0 }] },
      nod: { label: '俯仰', unit: '°', keys: [{ t: go, v: 0, e: curves.swing }, { t: go + 0.6, v: 12, e: curves.swing }, { t: go + 1.2, v: -16, e: curves.settle }, { t: b, v: 0 }] },
      scale: { label: '大小', unit: '×', keys: [{ t: 0, v: 1.3, e: curves.settle }, { t: a, v: 1 }, { t: go + 0.1, v: 1, e: curves.swing }, { t: go + 0.65, v: 0.92, e: curves.swing }, { t: go + 1.2, v: 1.5, e: curves.swing }, { t: b, v: 0.985, e: 'linear' }, { t: hold, v: 1.01 }] },
      lift: { label: '升降', keys: [{ t: 0.1, v: -0.9, e: [0.4, 0, 0.35, 1] }, { t: 1.15, v: 0.1, e: curves.swing }, { t: a, v: 0 }, { t: go, v: 0, e: curves.swing }, { t: go + 0.7, v: -0.3, e: [0.5, 0, 0.5, 1] }, { t: go + 1.65, v: 0.34, e: [0.5, 0, 0.4, 1] }, { t: b, v: 0 }] },
      slide: { label: '橫移', keys: [{ t: go + 0.1, v: 0, e: curves.swing }, { t: go + 0.66, v: -0.06, e: curves.swing }, { t: go + 1.2, v: 0.1, e: curves.swing }, { t: b, v: 0 }] },
      dive: { label: '鑽進筆畫', keys: [{ t: 0, v: 1, e: [0.3, 0, 0.2, 1] }, { t: 1.1, v: 0 }, { t: hold, v: 0, e: [0.72, 0, 0.6, 1] }, { t: hold + out, v: 1 }] },
    },
    marks: [{ t: a, label: '正面' }, { t: a + lag, label: '末列到位' }, { t: go + 1.05, label: '甩動' }, { t: b, label: '背面' }, { t: b + lag, label: '末列到位' }],
    hold,
    end: hold + out + lag,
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
uniform vec4 ground, ink, edge;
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
  return side > 0.0 ? d.r : d.g;
}

/* The object as it was at time t, seen through screen point p. */
vec4 look(vec2 p, float t) {
  vec4 a = track(t, 0), b = track(t, 1);
  vec2 h = live > 0.5 ? hand(t) : vec2(0);
  float yaw = a.x * RAD + h.x, roll = a.y * RAD, nod = a.z * RAD + h.y;
  float cy = cos(yaw), sy = sin(yaw), cx = cos(nod), sx = sin(nod), cz = cos(roll), sz = sin(roll);
  // Object to world: turn, then nod, then roll.
  mat3 R = mat3(cz, sz, 0, -sz, cz, 0, 0, 0, 1) * mat3(1, 0, 0, 0, cx, sx, 0, -sx, cx) * mat3(cy, 0, -sy, 0, 1, 0, sy, 0, cy);

  p = (p - vec2(b.x * res.x / res.y, b.y) * (1.0 - clamp(b.z, 0.0, 1.0))) / (a.w * size);
  // Diving scales the picture about a spot that lies inside a stroke, wherever that spot is right now.
  vec3 aim = mix(aimB, aimA, smoothstep(-0.35, 0.35, cy));
  vec3 spot = R * vec3(aim.xy, thick * clamp(cy * 4.0, -1.0, 1.0));
  float zoom = exp(-b.z * aim.z);
  p = p * zoom + spot.xy * (cam - thick) / (cam - spot.z) * (1.0 - zoom);
  float px = 2.0 / res.y / (a.w * size) * zoom;

  vec3 ro = vec3(0, 0, cam) * R, rd = vec3(p, thick - cam) * R;
  rd += vec3(1e-6);
  vec3 box = vec3(extent, thick), k = 1.0 / rd, m = -ro * k, w = abs(k) * box;
  vec3 e0 = m - w, e1 = m + w;
  float t0 = max(max(e0.x, e0.y), e0.z), t1 = min(min(e1.x, e1.y), e1.z);
  if (t0 >= t1) return ground;
  vec3 q = ro + rd * t0;
  float side = q.z >= 0.0 ? 1.0 : -1.0;
  // A sheet of ground colour lies between the two words, so neither shows through the other.
  // It has no edge, or slivers of the far word would peek out beside the near one.
  if (m.z > t0) t1 = min(t1, m.z);
  else if (m.z > 0.0) return ground;

  float d = word(q.xy, side), seen = 0.0;
  if (e0.z >= t0) seen = clamp(0.5 - d / px, 0.0, 1.0);
  if (seen >= 1.0) return ink;
  float run = 1.0 / length(rd.xy), s = t0, near = 9.0, before = d;
  bool hit = d < 0.0 && seen == 0.0;
  for (int i = 0; i < steady && !hit; i++) {
    s += max(d, px * 0.4) * run;
    if (s > t1) break;
    d = word(ro.xy + rd.xy * s, side);
    if (d < px * 0.15) hit = true;
    if (d < before) near = min(near, d / px);
    before = d;
  }
  float wall = hit ? 1.0 : clamp(0.5 - near, 0.0, 1.0);
  return mix(mix(ground, edge, wall), ink, seen);
}

void main() {
  vec4 sum = vec4(0), lo = vec4(9), hi = vec4(-9);
  float n = 0.0, seed = slitIgn(gl_FragCoord.xy);
  for (float i = 0.0; i < samples; i++) {
    // Flat ink: once the first few looks agree, the pixel is settled.
    if (i == settle && all(lessThan(hi - lo, vec4(0.002)))) break;
    vec2 j = samples > 1.0 ? fract(vec2(0.7548777, 0.5698403) * (i + 0.5)) - 0.5 : vec2(0);
    vec2 p = ((gl_FragCoord.xy + j) * 2.0 - res) / res.y;
    float when = samples > 1.0 ? fract(seed + i * 0.6180340) - 0.5 : 0.0;
    vec4 c = look(p, now + when * open - lateness(p) * lag);
    lo = min(lo, c); hi = max(hi, c); sum += c; n++;
  }
  sum /= n;
  o = vec4((toSrgb(sum.rgb / max(sum.a, 1e-4)) + dither(gl_FragCoord.xy)) * sum.a, sum.a);
}`;

interface Lettering { x: number; y: number; draw(ctx: CanvasRenderingContext2D, ppu: number): void }

/** Set a word as large as the stage allows, then centre it on its ink rather than on its metrics. */
function typeset(source: string, spec: string, aspect: number): Lettering {
  const U = 200;
  const block = fitText(source, { font: spec, leading: 1.02, tracking: -0.02, align: 'center' }, { width: aspect * U, height: U, max: U * 1.4 });
  const pen = document.createElement('canvas').getContext('2d')!;
  pen.font = fontAt(spec, block.size);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const g of block.glyphs) {
    const m = pen.measureText(g.ch);
    x0 = Math.min(x0, g.x - m.actualBoundingBoxLeft);
    x1 = Math.max(x1, g.x + m.actualBoundingBoxRight);
    y0 = Math.min(y0, g.y - m.actualBoundingBoxAscent);
    y1 = Math.max(y1, g.y + m.actualBoundingBoxDescent);
  }
  if (!(x1 > x0 && y1 > y0)) return { x: 0.1, y: 0.1, draw: () => {} };
  const fill = 0.94;
  const k = Math.min((2 * aspect * fill) / (x1 - x0), (2 * fill) / (y1 - y0)); // stage units per layout px
  return {
    x: ((x1 - x0) / 2) * k,
    y: ((y1 - y0) / 2) * k,
    draw(ctx, ppu) {
      const f = k * ppu;
      ctx.font = fontAt(spec, block.size * f);
      for (const g of block.glyphs) ctx.fillText(g.ch, ctx.canvas.width / 2 + (g.x - (x0 + x1) / 2) * f, ctx.canvas.height / 2 + (g.y - (y0 + y1) / 2) * f);
    },
  };
}

/** Both words as one two-channel distance field, plus the spot in each where a stroke is widest. */
function engrave(o: Options, aspect: number) {
  const both = [o.front.trim() || o.back, o.back.trim() || o.front].map((word) => typeset(word, o.font, aspect));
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
    word.draw(ctx, ppu);
    const rgba = ctx.getImageData(0, 0, width, height).data;
    const ink = new Uint8ClampedArray(width * height);
    for (let i = 0; i < ink.length; i++) ink[i] = rgba[i * 4 + 3] * 1.04; // emoji are not quite opaque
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
    return [c ? -spot[0] : spot[0], spot[1], Math.log((reach * 1.3) / room)];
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
      if (['*', 'size', 'font', 'front', 'back'].some((k) => changed.has(k)) && host.width && host.height) {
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
        thick: Math.max(o.depth / 2, 0.002), cam: Math.max(1.4, extent[0]) * (5.6 - 4 * o.lens), size: o.size, samples: still ? 24 : quality > 0.8 ? 7 : quality > 0.5 ? 5 : 4, settle: still ? 8 : 3, steady: still ? 64 : 28,
        ground: linear(o.ground), ink: linear(o.ink), edge: linear(o.edge), aimA: aims[0], aimB: aims[1],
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
  poster: 0.7,
  ratio: 0.625,
  interactive: 'press',
  settle: 3.2,
  say: (o) => [o.front, o.back].filter(Boolean).join('，'),
});
