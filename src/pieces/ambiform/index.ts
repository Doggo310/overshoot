import {
  GL, InputTrack, Shutter, Sim, at, clamp, color, curves, define, distanceField, flag, font, glslKit, graphemes,
  linear, num, quadVert, rasterize, text, type Host, type Renderer, type Score, type Tex, type Values, type CommonOptions,
} from '../../core';

/**
 * Ambiform: a tower of solids that reads one word from the front and another from the side.
 *
 * Every block is the intersection of two glyphs, one pushed through it along z and one along x.
 * The intersection is ray-marched from two distance fields, so any two words in any font work.
 * Two suns throw both readings onto the walls at the same time.
 */
const params = {
  front: text('光陰', '正面的字', { max: 5, hint: '直排，由上而下' }),
  side: text('似箭', '側面的字', { max: 5, hint: '字數不同時，短的一邊會重複補滿' }),
  font: font('900 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  paint: color('#c9405f', '空間顏色', { hint: '牆與地板同一個顏色，層次全部來自光' }),
  stone: color('#f6e7da', '立體字顏色'),
  sunA: color('#ffdcb0', '正面的光'),
  sunB: color('#a9b4ff', '側面的光'),
  sun: num(15, '日照角度', { min: 6, max: 40, step: 1, unit: '°', hint: '越低，牆上的影子越長越清楚' }),
  soft: num(0.35, '影子柔邊', { min: 0, max: 1 }),
  grain: num(0.5, '灰泥顆粒', { min: 0, max: 1 }),
  zoom: num(1, '取景', { min: 0.6, max: 1.6, unit: '×' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
  room: flag(true, '牆與地板', { hint: '關閉時只留下立體字，背景透明' }),
};
type Options = Values<typeof params> & CommonOptions;

const MAX = 5; // blocks the shader can hold
const CELL = 208; // distance-field pixels per block

function score(_: Options, n: number): Score {
  const land = 0.62;
  const last = (n - 1) * 0.13;
  const a = land + last; // the top block has landed
  return {
    tracks: {
      drop: { label: '落下', unit: '塊', each: 0.13, keys: [{ t: 0.1, v: 1, e: [0.4, 0, 0.75, 0.4] }, { t: land, v: 0, e: [0.3, 0.7, 0.6, 1] }, { t: land + 0.11, v: 0.035, e: [0.4, 0, 0.7, 0.4] }, { t: land + 0.22, v: 0 }] },
      sun: { label: '日照', keys: [{ t: 0.2, v: 0, e: curves.settle }, { t: a + 1.0, v: 1 }] },
      orbit: { label: '鏡頭繞行', unit: '°', keys: [{ t: 0, v: 60, e: 'linear' }, { t: a + 1.05, v: 44, e: [0.72, 0, 0.12, 1] }, { t: a + 2.1, v: 4, e: 'linear' }, { t: a + 5, v: -5 }] },
      rise: { label: '鏡頭高度', keys: [{ t: 0, v: 0.62, e: curves.settle }, { t: a + 1.05, v: 0.3, e: curves.swing }, { t: a + 2.15, v: 0.05 }] },
      dolly: { label: '鏡頭推近', keys: [{ t: 0, v: 1.18, e: curves.settle }, { t: a + 1.05, v: 1.06, e: [0.72, 0, 0.12, 1] }, { t: a + 2.15, v: 0.86 }] },
      twist: { label: '轉身', unit: '°', each: 0.09, keys: [{ t: a + 2.75, v: 0, e: [0.5, 0, 0.6, 0.2] }, { t: a + 2.95, v: -9, e: [0.3, 0, 0.1, 1] }, { t: a + 3.5, v: 99, e: curves.swing }, { t: a + 3.85, v: 90 }] },
      dusk: { label: '日落', keys: [{ t: a + 4.8 + last, v: 0, e: [0.5, 0, 0.9, 0.6] }, { t: a + 5.9 + last, v: 1 }] },
    },
    marks: [{ t: land, label: '落地' }, { t: a + 1.0, label: '兩面影子' }, { t: a + 2.15, label: '正面' }, { t: a + 3.85 + last, label: '側面' }],
    hold: a + 4.6 + last,
    end: a + 6 + last,
  };
}

const frag = `#version 300 es
precision highp float;
#define MAX ${MAX}
in vec2 uv;
out vec4 o;
uniform sampler2D glyphs;      // r: front word, g: side word, distances in block units
uniform vec2 res, jitter;
uniform float count, room, soft, grain, still;
uniform vec4 blocks[MAX * 4];  // per sub-moment: lift, cos, sin, -
uniform vec3 eye, look;
uniform float fov;
uniform vec3 paint, stone, dirA, dirB, sunA, sunB, sky;
${glslKit}
const float WALL = 1.95;

float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}

int moment = 0;
/* One block: the front glyph pushed along z, the side glyph along x, intersected. */
float block(vec3 p, int k) {
  vec4 b = blocks[k + moment * MAX];
  p.y -= count - 0.5 - float(k) + b.x;
  p.xz = vec2(b.y * p.x - b.z * p.z, b.z * p.x + b.y * p.z);
  vec3 a = abs(p) - 0.5;
  float hull = length(max(a, 0.0)) + min(max(a.x, max(a.y, a.z)), 0.0);
  if (hull > 0.12) return hull;
  vec3 q = clamp(p, -0.496, 0.496);
  float row = (float(k) + 0.5 - q.y) / count;
  float A = textureLod(glyphs, vec2(q.x + 0.5, row), 0.0).r;
  float B = textureLod(glyphs, vec2(0.5 - q.z, row), 0.0).g;
  // Rounded maximum: a small worn edge that catches the light.
  float hi = max(A, B), lo = min(A, B);
  float e = max(0.014 - (hi - lo), 0.0) / 0.014;
  return max(hi + e * e * 0.0035, hull);
}
float solid(vec3 p) {
  float d = 1e3;
  int n = int(count);
  for (int k = 0; k < MAX; k++) { if (k >= n) break; d = min(d, block(p, k)); }
  return d;
}
/* Everything solid lives in one upright cylinder. Returns entry and exit, or x > y. */
vec2 bound(vec3 ro, vec3 rd) {
  float a = dot(rd.xz, rd.xz), b = dot(ro.xz, rd.xz), c = dot(ro.xz, ro.xz) - 0.53;
  float h = b * b - a * c;
  if (h < 0.0) return vec2(1.0, -1.0);
  h = sqrt(h);
  return vec2(max((-b - h) / a, 0.0), (-b + h) / a);
}
float shade(vec3 p, vec3 l) {
  vec2 seg = bound(p, l);
  if (seg.x > seg.y) return 1.0;
  float t = max(seg.x, 0.012), lit = 1.0;
  float k = mix(120.0, 9.0, soft);
  for (int i = 0; i < 44; i++) {
    float d = solid(p + l * t);
    lit = min(lit, 0.5 + 0.5 * k * d / max(t, 0.35));
    if (lit < 0.0) break;
    t += clamp(d, 0.012, 0.35);
    if (t > seg.y) break;
  }
  lit = clamp(lit, 0.0, 1.0);
  return lit * lit * (3.0 - 2.0 * lit);
}
vec3 normalAt(vec3 p) {
  vec2 e = vec2(0.006, -0.006);
  return normalize(e.xyy * solid(p + e.xyy) + e.yyx * solid(p + e.yyx) + e.yxy * solid(p + e.yxy) + e.xxx * solid(p + e.xxx));
}
/* What light is left in the corners where planes meet, and under the tower. */
float corner(vec3 p) {
  float a = 1.0;
  a *= 1.0 - 0.38 * exp(-max(p.y, 0.0) * 1.7) * step(0.01, p.y);
  a *= 1.0 - 0.34 * exp(-(p.x + WALL) * 1.5) * step(0.01, p.x + WALL);
  a *= 1.0 - 0.34 * exp(-(p.z + WALL) * 1.5) * step(0.01, p.z + WALL);
  return a;
}

void main() {
  vec2 px = gl_FragCoord.xy + jitter;
  // Each pixel looks at its own moment inside the open shutter: motion blur with a film-like grain.
  moment = int(floor(fract(h21(gl_FragCoord.xy * 0.731) + jitter.x * 1.7 + jitter.y * 2.3) * 4.0)) & 3;
  vec2 p = (px * 2.0 - res) / res.y;
  vec3 f = normalize(look - eye), r = normalize(cross(f, vec3(0, 1, 0))), u = cross(r, f);
  vec3 rd = normalize(f * fov + r * p.x + u * p.y);

  float far = 60.0;
  vec3 n = vec3(0);
  vec2 skin = vec2(0);
  if (room > 0.5) {
    if (rd.y < 0.0) { float t = -eye.y / rd.y; if (t < far) { far = t; n = vec3(0, 1, 0); skin = (eye + rd * t).xz; } }
    if (rd.x < 0.0) { float t = (-WALL - eye.x) / rd.x; if (t < far) { far = t; n = vec3(1, 0, 0); skin = (eye + rd * t).zy + 7.0; } }
    if (rd.z < 0.0) { float t = (-WALL - eye.z) / rd.z; if (t < far) { far = t; n = vec3(0, 0, 1); skin = (eye + rd * t).xy + 13.0; } }
  }

  bool hit = false;
  vec2 seg = bound(eye, rd);
  float t = seg.x;
  if (seg.x < seg.y) {
    for (int i = 0; i < 96; i++) {
      float d = solid(eye + rd * t);
      if (d < 0.0012) { hit = t < far; break; }
      t += max(d * 0.96, 0.002);
      if (t > seg.y || t > far) break;
    }
  }
  if (!hit && far > 59.0) { o = vec4(0); return; }

  vec3 pos = eye + rd * (hit ? t : far);
  float ao = 1.0;
  if (hit) {
    n = normalAt(pos);
    vec3 an = abs(n);
    skin = an.x > an.y && an.x > an.z ? pos.zy : an.y > an.z ? pos.xz : pos.xy;
    skin += 3.7;
    float occ = 0.0;
    for (int i = 1; i <= 4; i++) { float s = 0.05 * float(i * i) * 0.6; occ += (s - solid(pos + n * s)) / s * 0.28; }
    ao = clamp(1.0 - occ, 0.12, 1.0);
  } else {
    // Contact shadow of the lowest block.
    float d = solid(pos + n * 0.02);
    ao = corner(pos) * (1.0 - 0.45 * exp(-max(d, 0.0) * 5.0));
  }
  // Plaster: a soft trowelled unevenness and a fine tooth.
  float big = vnoise(skin * 2.1) * 0.6 + vnoise(skin * 5.3) * 0.4;
  float fine = vnoise(skin * 150.0) * 0.5 + vnoise(skin * 310.0) * 0.5;
  vec2 g = vec2(vnoise(skin * 90.0 + vec2(0.35, 0)) - vnoise(skin * 90.0), vnoise(skin * 90.0 + vec2(0, 0.35)) - vnoise(skin * 90.0));
  vec3 tan1 = normalize(abs(n.y) > 0.9 ? cross(n, vec3(0, 0, 1)) : cross(n, vec3(0, 1, 0)));
  vec3 bump = normalize(n + (tan1 * g.x + cross(n, tan1) * g.y) * 0.22 * grain);

  vec3 base = pos + n * 0.006;
  // Each sun arrives as a broad beam, brightest around the tower.
  vec3 c0 = pos - vec3(0.0, count * 0.5, 0.0);
  float beamA = 1.0 - 0.6 * smoothstep(0.9, 4.2, length(c0 - dirA * dot(c0, dirA)));
  float beamB = 1.0 - 0.6 * smoothstep(0.9, 4.2, length(c0 - dirB * dot(c0, dirB)));
  float la = max(dot(bump, dirA), 0.0), lb = max(dot(bump, dirB), 0.0);
  if (dot(n, dirA) > 0.0 && la > 0.0) la *= shade(base, dirA); else la = 0.0;
  if (dot(n, dirB) > 0.0 && lb > 0.0) lb *= shade(base, dirB); else lb = 0.0;

  vec3 own = hit ? stone : paint;
  vec3 tint = own * (1.0 + (big - 0.5) * 0.16 * grain + (fine - 0.5) * 0.2 * grain);
  // Light that has already bounced off painted walls comes back more saturated.
  vec3 bounce = own * paint * (0.42 + 0.5 * max(0.0, n.y * 0.4 + 0.5)) * dot(sunA + sunB, vec3(0.16));
  vec3 lit = tint * (la * beamA * sunA + lb * beamB * sunB + sky * ao * (0.7 + 0.3 * n.y)) + bounce * ao;
  // Gentle shoulder so sunlit planes keep their hue instead of clipping.
  lit = lit / (1.0 + max(max(lit.r, lit.g), lit.b) * 0.18);
  o = vec4(lit, 1.0);
}`;

/** Stack two words into one two-channel distance field, and mend rows where they cannot intersect. */
function carve(o: Options) {
  const a = graphemes(o.front.replace(/\s/g, '')).slice(0, MAX);
  const b = graphemes(o.side.replace(/\s/g, '')).slice(0, MAX);
  const n = Math.max(a.length, b.length, 1);
  const S = CELL;
  const data = new Float32Array(S * S * n * 2).fill(1);
  const mask = (ch: string | undefined): Uint8ClampedArray => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    if (ch) {
      const r = rasterize(ch, o.font, S * 1.5, 0);
      const src = document.createElement('canvas');
      src.width = r.width;
      src.height = r.height;
      const img = new ImageData(r.width, r.height);
      let x0 = r.width, x1 = 0, y0 = r.height, y1 = 0;
      for (let i = 0; i < r.data.length; i++) {
        img.data[i * 4 + 3] = r.data[i];
        if (r.data[i] > 127) { const x = i % r.width, y = (i / r.width) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
      }
      src.getContext('2d')!.putImageData(img, 0, 0);
      if (x1 > x0 && y1 > y0) {
        // Both glyphs must fill the block's height, or strokes of one would be cut by gaps in the other.
        const pad = S * 0.02;
        const h = S - pad * 2;
        const w = Math.min(S - pad * 2, ((x1 - x0) / (y1 - y0)) * h * 1.08);
        ctx.drawImage(src, x0, y0, x1 - x0, y1 - y0, (S - w) / 2, pad, w, h);
      }
    }
    const d = ctx.getImageData(0, 0, S, S).data;
    const out = new Uint8ClampedArray(S * S);
    for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3];
    return out;
  };
  for (let k = 0; k < n; k++) {
    const A = mask(a.length ? a[k % a.length] : undefined);
    const B = mask(b.length ? b[k % b.length] : undefined);
    // Where one glyph has a gap and the other has ink, nothing would be left standing.
    // Give the empty one a thin spine there, unless the gap is too small to notice.
    const inked = (m: Uint8ClampedArray) => Array.from({ length: S }, (_, y) => { for (let x = 0; x < S; x++) if (m[y * S + x] > 127) return true; return false; });
    const ia = inked(A);
    const ib = inked(B);
    const mend = (m: Uint8ClampedArray, own: boolean[], other: boolean[]) => {
      for (let y = 0; y < S; y++) {
        let to = y;
        while (to < S && !own[to] && other[to]) to++;
        if (to - y > S * 0.03) for (let r = Math.max(0, y - 1); r < Math.min(S, to + 1); r++) for (let x = (S * 0.46) | 0; x < S * 0.54; x++) m[r * S + x] = 255;
        y = Math.max(y, to);
      }
    };
    mend(A, ia, ib);
    mend(B, ib, ia);
    [A, B].forEach((m, c) => {
      const d = distanceField({ data: m, width: S, height: S });
      // A light blur takes the pixel staircase out of slanted strokes without moving their edges.
      for (let y = 0; y < S; y++) {
        for (let x = 0; x < S; x++) {
          let sum = 0;
          for (let q = -1; q <= 1; q++) {
            const r = clamp(y + q, 0, S - 1) * S;
            const w = q ? 1 : 2;
            sum += w * (d[r + Math.max(0, x - 1)] + 2 * d[r + x] + d[r + Math.min(S - 1, x + 1)]);
          }
          data[((k * S + y) * S + x) * 2 + c] = sum / 16 / S;
        }
      }
    });
  }
  return { data, n };
}

interface Spin { yaw: number; hand: number; grabX: number; grabYaw: number; held: boolean; a: Float64Array; v: Float64Array }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const film = new Shutter(g);
  const program = g.program(quadVert, frag);
  let glyphs: Tex | null = null;
  let n = 1;

  // Dragging turns the lowest block; each block above follows the one below, a little late.
  const sim = new Sim<Spin>({
    dt: 1 / 240,
    init: () => ({ yaw: 0, hand: 0, grabX: 0, grabYaw: 0, held: false, a: new Float64Array(MAX), v: new Float64Array(MAX) }),
    clone: (s) => ({ ...s, a: s.a.slice(), v: s.v.slice() }),
    advance(s, t, input: InputTrack) {
      const q = input.at(t);
      if (q.down && !s.held) { s.grabX = q.x; s.grabYaw = s.yaw; }
      if (q.down) s.yaw = s.grabYaw + (q.x - s.grabX) * Math.PI * 1.6;
      else if (s.held) s.yaw = Math.round((s.yaw + s.v[0] * 0.12) / (Math.PI / 2)) * (Math.PI / 2);
      s.held = q.down;
      let lead = s.yaw;
      for (let k = 0; k < MAX; k++) {
        const stiff = q.down ? 420 : 150;
        const drag = q.down ? 34 : 11;
        s.v[k] += (stiff * (lead - s.a[k]) - drag * s.v[k]) / 240;
        s.a[k] += s.v[k] / 240;
        lead = s.a[k];
      }
    },
  }, host.input);

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.front + o.side);
      if (changed.has('*') || changed.has('font') || changed.has('front') || changed.has('side')) {
        const c = carve(o);
        n = c.n;
        if (glyphs) g.gl.deleteTexture(glyphs.tex);
        glyphs = g.texture({ data: g.half ? c.data : c.data, width: CELL, height: CELL * n, channels: 2 });
      }
      return n;
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s, width, height } = host;
      const rad = Math.PI / 180;
      const open = o.shutter / 360 / 24;
      const blocks = new Float32Array(MAX * 4 * 4);
      for (let m = 0; m < 4; m++) {
        const tm = t + (m / 3 - 0.5) * open;
        const spin = sim.at(Math.max(0, clock));
        for (let k = 0; k < n; k++) {
          const up = n - 1 - k; // 0 = lowest block
          const lift = at(s, 'drop', tm, up) * (n + 2.2);
          const yaw = at(s, 'twist', tm, up) * rad + spin.a[up] + spin.v[up] * (m / 3 - 0.5) * open;
          blocks.set([lift, Math.cos(yaw), Math.sin(yaw), 0], (m * MAX + k) * 4);
        }
      }
      const sun = at(s, 'sun', t);
      const dusk = at(s, 'dusk', t);
      const el = (o.sun + (1 - sun) * 52 - dusk * (o.sun - 1)) * rad;
      const swing = (1 - sun) * 0.5;
      const dir = (az: number) => [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
      const power = (0.35 + 0.65 * sun) * (1 - dusk);
      const yaw = at(s, 'orbit', t) * rad;
      const thud = Math.max(...Array.from({ length: n }, (_, k) => {
        const q = t - (0.62 + k * (s.tracks.drop.each ?? 0));
        return q > 0 ? Math.exp(-q * 16) * Math.sin(q * 85) : 0;
      }));
      // Keep the tower at the same share of the frame on wide and tall stages alike.
      const aspect = width / height;
      const fov = 2.6;
      const tall = n * 0.5 + 0.3;
      const need = Math.max(tall, (0.85 + 0.9 * Math.sin(Math.abs(yaw))) / aspect);
      const dist = ((need * fov) / o.zoom) * at(s, 'dolly', t) * 1.12;
      const mid = n * 0.5 + 0.02;
      const pitch = at(s, 'rise', t);
      const look = [0, mid + thud * 0.02, 0];
      const eye = [Math.sin(yaw) * Math.cos(pitch) * dist, mid + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist];
      const scale = (c: readonly number[], k: number) => [c[0] * k, c[1] * k, c[2] * k];
      const samples = still ? 6 : quality > 0.8 ? 2 : 1;
      let pass = 0;
      film.expose(t, samples > 1 ? 1e-6 : 0, samples, () => {
        // The shutter is handled per pixel in the shader; these passes only average edges and grain.
        pass++;
        const jitter = samples > 1 ? [((pass * 0.754877) % 1) - 0.5, ((pass * 0.56984) % 1) - 0.5] : [0, 0];
        program.use({
          glyphs: glyphs!, res: [g.canvas.width, g.canvas.height], jitter, count: n, room: o.room ? 1 : 0,
          soft: o.soft, grain: o.grain, blocks, eye, look, fov,
          paint: linear(o.paint).slice(0, 3), stone: linear(o.stone).slice(0, 3), dirA: dir(swing * -1), dirB: dir(Math.PI / 2 + swing),
          sunA: scale(linear(o.sunA), 1.55 * power), sunB: scale(linear(o.sunB), 1.35 * power),
          sky: scale([1, 0.86, 0.95], 0.2 * (1 - 0.82 * clamp(dusk))),
        });
        g.draw();
      });
    },
    dispose: () => g.dispose(),
  };
}

export const ambiform = define({
  id: 'ambiform',
  params,
  score,
  mount,
  poster: 0.42,
  ratio: 0.625,
  interactive: 'press',
  settle: 2.2,
  say: (o) => `${o.front}，${o.side}`,
});
