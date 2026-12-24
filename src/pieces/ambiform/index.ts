import {
  GL, InputTrack, Shutter, Sim, at, clamp, color, curves, define, distanceField, flag, font, glslKit, graphemes, hash,
  linear, mix, num, pick, quadVert, rasterize, smooth, stream, text,
  type Host, type Renderer, type Score, type Tex, type Values, type CommonOptions,
} from '../../core';

/**
 * Ambiform: a row of metal blocks that reads one word from the front and another from the side.
 *
 * Every block is the intersection of two glyphs, one pushed through it along z and one along x.
 * The intersection is ray-marched from distance fields, so any two words in any font work.
 * What the first word leaves is bare metal, what the second word shows is anodised: turning is what brings the colour.
 */
const params = {
  front: text('LESS', '正面的字', { max: 10, hint: '最多十個字' }),
  side: text('MORE', '側面的字', { max: 10, hint: '最多十個字；較短的詞，缺的位置立一片薄板，轉過去才是字' }),
  font: font('800 "Avenir Next Condensed", "Arial Narrow", "Roboto Condensed", sans-serif-condensed, "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  layout: pick('auto', '排列', { auto: '自動', row: '橫排', column: '直排' }, { hint: '自動＝挑字最大的分行方式' }),
  metal: color('#d9dadb', '正面金屬', { hint: '第一個詞的面' }),
  cut: color('#f0240a', '側面陽極色', { hint: '第二個詞的面，轉動時才露出來' }),
  ground: color('#0a0a0a', '攝影棚顏色', { hint: '地面與背景；白色時變成白棚' }),
  finish: num(0.35, '噴砂粗細', { min: 0, max: 1, hint: '小＝倒影銳利，大＝霧面' }),
  key: num(-0.6, '主光位置', { min: -1, max: 1, hint: '−1＝左，1＝右' }),
  floor: num(0.6, '地面倒影', { min: 0, max: 1 }),
  gap: num(0.05, '字距', { min: 0.02, max: 0.4, hint: '以字高為單位；轉動時會自己讓開' }),
  zoom: num(1, '取景', { min: 0.6, max: 2.4, unit: '×', hint: '大於 1 時字會切出畫面' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0＝關閉' }),
  stage: flag(true, '攝影棚', { hint: '關閉時只留下立體字，背景透明' }),
};
type Options = Values<typeof params> & CommonOptions;

const MAX = 10;
const CELL = [288, 216]; // distance-field pixels per block, across and up
const FINE = 2; // glyphs are measured at twice that size, or curves come out lumpy
const TALL = 1.06; // block heights covered by one cell; the ink itself is exactly 1 high
const WIDE = (TALL * CELL[0]) / CELL[1];
const BLADE = 0.04; // thickness of the plate that stands in for a missing character
const FOV = 6.2; // one over the tangent of half the vertical angle: an 80 mm lens

function score(_: Options, units: number): Score {
  const n = Math.max(1, units);
  const each = Math.min(0.21, 0.9 / Math.max(1, n - 1));
  const span = each * (n - 1);
  const read = 1.75; // the first word stands in full light
  const go = read + 1.35; // the first block starts to turn
  const mid = go + 0.8;
  const lock = mid + 0.95;
  const done = lock + 0.78 + span;
  const out = done + 1.6;
  return {
    tracks: {
      edge: { label: '邊光', each: Math.min(0.13, 0.5 / n), keys: [{ t: 0.08, v: 0, e: curves.snap }, { t: 0.4, v: 1, e: 'linear' }, { t: out + 0.75 - span * 0.6, v: 1, e: curves.gather }, { t: out + 1.35 - span * 0.6, v: 0 }] },
      key: { label: '主光掃過', keys: [{ t: 0.55, v: 0, e: [0.5, 0, 0.3, 1] }, { t: 1.05, v: 0.42, e: [0.5, 0, 0.1, 1] }, { t: read, v: 1, e: 'linear' }, { t: out, v: 1, e: [0.6, 0, 0.5, 1] }, { t: out + 0.75, v: 2 }] },
      lamp: { label: '主光繞行', unit: '°', keys: [{ t: read, v: 0, e: 'linear' }, { t: go, v: 4, e: curves.swing }, { t: mid + span * 0.7, v: 48, e: 'linear' }, { t: lock, v: 40, e: curves.swing }, { t: done, v: -12, e: 'linear' }, { t: out, v: -16 }] },
      turn: { label: '轉身', unit: '°', each, keys: [{ t: 0.1, v: -34, e: [0.3, 0.1, 0.12, 1] }, { t: read - span, v: 0, e: 'linear' }, { t: go, v: 0, e: [0.6, 0, 0.2, 1] }, { t: mid, v: -40, e: 'linear' }, { t: lock, v: -47, e: [0.7, 0, 0.2, 1] }, { t: lock + 0.5, v: -93.5, e: curves.swing }, { t: lock + 0.78, v: -90, e: 'linear' }, { t: out + 0.1, v: -90, e: [0.7, 0, 0.2, 1] }, { t: out + 0.75, v: -34 }] },
      orbit: { label: '鏡頭繞行', unit: '°', keys: [{ t: 0, v: 24, e: [0.2, 0.3, 0.3, 1] }, { t: read, v: 15, e: 'linear' }, { t: go, v: 12.5, e: [0.6, 0, 0.3, 1] }, { t: mid + span, v: 17, e: 'linear' }, { t: lock, v: 15, e: [0.7, 0, 0.15, 1] }, { t: done, v: -10, e: 'linear' }, { t: out, v: -13, e: [0.7, 0, 0.3, 1] }, { t: out + 1.4, v: 24 }] },
      rise: { label: '鏡頭高度', keys: [{ t: 0, v: 0.16, e: curves.settle }, { t: read, v: 0.3, e: 'linear' }, { t: go, v: 0.32, e: curves.swing }, { t: mid + span, v: 0.16, e: 'linear' }, { t: lock, v: 0.13, e: curves.swing }, { t: done, v: 0.24, e: 'linear' }, { t: out + 1.4, v: 0.2 }] },
      dolly: { label: '鏡頭遠近', unit: '×', keys: [{ t: 0, v: 0.9, e: curves.settle }, { t: read, v: 1.02, e: 'linear' }, { t: go, v: 1, e: curves.swing }, { t: mid + span, v: 0.74, e: 'linear' }, { t: lock, v: 0.71, e: curves.swing }, { t: done, v: 1.02, e: 'linear' }, { t: out, v: 0.97, e: [0.7, 0, 0.3, 1] }, { t: out + 1.4, v: 0.9 }] },
      frame: { label: '取景換詞', keys: [{ t: 0, v: 0.5, e: curves.settle }, { t: read, v: 0, e: 'linear' }, { t: go, v: 0, e: curves.swing }, { t: mid + span * 0.6, v: 0.5, e: 'linear' }, { t: lock, v: 0.5, e: curves.swing }, { t: done, v: 1, e: 'linear' }, { t: out, v: 1, e: curves.swing }, { t: out + 1.4, v: 0.5 }] },
    },
    marks: [{ t: read, label: '第一個詞' }, { t: go, label: '開始轉' }, { t: lock, label: '鎖定' }, { t: done, label: '第二個詞' }],
    hold: out,
    end: out + 1.4,
  };
}

/**
 * Three versions of one shader, drawn in this order. 'mirror' is what the floor sees, small and with cheaper light.
 * 'stage' is floor and backdrop with that reflection; it is soft, so half the size is enough while playing.
 * 'metal' marches through the blocks and looks everything else up in 'stage'.
 */
const ambiformFrag = (kind: 'stage' | 'metal' | 'mirror') => `#version 300 es
precision highp float;
#define MARCH ${+(kind !== 'stage')}
#define MIRROR ${+(kind === 'mirror')}
#define MAX ${MAX}
in vec2 uv;
out vec4 o;
uniform sampler2D glyphs;  // distances in block heights. r, g: what is carved; b, a: the two glyphs as drawn
uniform sampler2D blast;   // r: broad unevenness, g: fine grain, b, a: slope of the grain
uniform sampler2D behind;  // the picture drawn before this one
uniform vec2 res, jitter;
uniform int count, moments;
uniform bool moving;       // at least one block is on its way
uniform bool quick;        // playing
uniform float stage, finish, gloss, white;
uniform vec4 from[MAX], to[MAX]; // each block as the shutter opens and closes: x, y, z, turn
uniform vec4 turns[MAX];         // cosine and sine of both turns
uniform vec4 body[MAX];          // half width, half depth, how far the front and side faces have filled in
uniform float rim[MAX];          // edge light, block by block
uniform vec3 eye, look;
uniform float fov, phase;
uniform vec3 metal, cut, ground;
uniform vec4 door;               // the key light's barn doors: axis x, axis y, open up to, closed up to
uniform vec2 middle;             // centre of the word
uniform float reach;             // half length of the word
uniform vec3 keyC, keyU, keyV, keyW, edgeC, edgeU, edgeV, edgeW, wingC, wingU, wingV, wingW;
uniform vec2 keyH, edgeH, wingH;
uniform float house, lamp;        // the glow of the room, and whether the key light is on at all
${glslKit}
const vec2 CELL = vec2(${WIDE.toFixed(4)}, ${TALL.toFixed(4)});
const float PLATE = 0.09;  // thickness of a filled-in face
const float FAR = 90.0;
const float WALL = 7.0;    // how far behind the word the backdrop stands

vec2 hold;      // how far the faces of the block in hand hold back
vec4 pose[MAX]; // x, y, z of the centre
vec2 spin[MAX]; // cosine and sine of the turn

void poseAt(float m) {
  for (int k = 0; k < count; k++) {
    pose[k] = mix(from[k], to[k], m);
    vec2 s = mix(turns[k].xy, turns[k].zw, m);
    spin[k] = s * inversesqrt(dot(s, s));
  }
}
vec2 turn(vec2 v, vec2 s) { return vec2(s.x * v.x - s.y * v.y, s.y * v.x + s.x * v.y); }
vec2 back(vec2 v, vec2 s) { return vec2(s.x * v.x + s.y * v.y, s.x * v.y - s.y * v.x); }

/*
 One block in its own space: the front glyph pushed along z, the side glyph along x, intersected.
 A glyph's distance only shrinks as fast as a ray moves across that glyph's plane, so a ray that runs
 almost straight through a gap may leap far beyond the plain distance. leap says how far.
 pace: one over the ray's speed across the front glyph, across the side glyph, along x, along z.
*/
float leap;
vec4 A, B; // the two glyphs' distances at the last point asked about
vec2 cell(int k, vec2 p) { return vec2(0.5 + p.x / CELL.x, (float(k) + 0.5 - p.y / CELL.y) / float(count)); }
vec2 carve() { return vec2(max(A.r, A.b - 4.0 * hold.x), max(B.g, B.a - 4.0 * hold.y)); }
float field(int k, vec3 p, vec4 pace) {
  vec4 b = body[k];
  vec3 h = vec3(b.x, 0.5, b.y);
  vec3 q = clamp(p, -h, h);
  hold = b.zw;
  A = textureLod(glyphs, cell(k, q.xy), 0.0);
  B = textureLod(glyphs, cell(k, vec2(-q.z, q.y)), 0.0);
  // The solid stays a hair behind the plates.
  vec2 c = carve(), cap = p.zx - b.yx;
  float d = max(max(c.x, c.y), max(cap.x, cap.y) + 0.003);
  leap = max(A.r * pace.x, B.g * pace.y);
  // A word that faces the camera fills in flush with the front plane, so its strokes read without steps.
  vec2 face = vec2(A.b, B.a) + hold, deep = -PLATE - cap;
  d = min(d, min(max(face.x, max(deep.x, cap.x)), max(face.y, max(deep.y, cap.y))));
  leap = min(leap, min(max(face.x * pace.x, deep.x * pace.w), max(face.y * pace.y, deep.y * pace.z)));
  vec3 a = abs(p) - h - 0.001;
  return max(d, max(a.x, max(a.y, a.z)));
}
float field(int k, vec3 p) { return field(k, p, vec4(1)); }
/* Slope of one glyph's outline: wide enough a step to ride over the pixels it was drawn with. */
vec2 slope(int k, vec2 p, vec4 which) {
  vec2 e = vec2(0.013, 0.0), h = vec2(which.r + which.b > 0.5 ? body[k].x : body[k].y, 0.5);
  float x = dot(textureLod(glyphs, cell(k, clamp(p + e.xy, -h, h)), 0.0) - textureLod(glyphs, cell(k, clamp(p - e.xy, -h, h)), 0.0), which);
  float y = dot(textureLod(glyphs, cell(k, clamp(p + e.yx, -h, h)), 0.0) - textureLod(glyphs, cell(k, clamp(p - e.yx, -h, h)), 0.0), which);
  // At the very edge of the block the outline runs straight along it.
  if (h.x - abs(p.x) < 0.004) x = sign(p.x), y = 0.0;
  if (h.y - abs(p.y) < 0.004) x = 0.0, y = sign(p.y);
  return normalize(vec2(x, y) + vec2(1e-6, 0.0));
}
/*
 Which tool made the surface at q? Everything the first word cut is dyed, everything the second cut stays bare.
 Normals come from that tool alone, so edges are knife sharp but for a hairline where both tools meet.
*/
vec3 surface(int k, vec3 q, out float dye) {
  field(k, q);
  vec4 b = body[k];
  vec2 c = carve(), cap = q.zx - b.yx, face = vec2(A.b, B.a) + hold;
  float solid = max(max(c.x, c.y), max(cap.x, cap.y) + 0.003);
  float pa = max(face.x, max(-PLATE - cap.x, cap.x)), pb = max(face.y, max(-PLATE - cap.y, cap.y));
  // kind: the plate that faces front, the plate that faces sideways, or the carved solid.
  int kind = pa < solid && pa <= pb ? 0 : pb < solid ? 1 : 2;
  float gap = kind == 0 ? face.x - cap.x : kind == 1 ? cap.y - face.y : c.x - c.y;
  // A plate that floats a hair above metal which is there anyway, or is still growing: no step to see.
  if (kind < 2 && (solid < 0.006 || (kind == 0 ? hold.x : hold.y) > 0.004)) gap = kind == 0 ? -1.0 : 1.0;
  dye = step(0.0, gap);
  vec3 n = vec3(1.0, 0.0, 0.0), m = vec3(0.0, 0.0, 1.0);
  if (kind != 1 && gap > -0.0035) n = vec3(slope(k, q.xy, kind == 0 ? vec4(0.0, 0.0, 1.0, 0.0) : vec4(1.0, 0.0, 0.0, 0.0)), 0.0);
  if (kind != 0 && gap < 0.0035) {
    vec2 g = slope(k, vec2(-q.z, q.y), kind == 1 ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(0.0, 1.0, 0.0, 0.0));
    m = vec3(0.0, g.y, -g.x);
  }
  // The hairline would sparkle in a turning block, so it only shows on one at rest.
  float edge = 0.5 * (1.0 - smoothstep(0.0, 0.0035, abs(gap))) * (1.0 - smoothstep(0.002, 0.012, abs(to[k].w - from[k].w)));
#if MIRROR
  edge = 0.0;
#endif
  return normalize(gap > 0.0 ? mix(n, m, edge) : mix(m, n, edge));
}
vec4 paceOf(vec3 d) { return 0.96 / max(vec4(length(d.xy), length(d.zy), abs(d.x), abs(d.z)), 0.02); }
/* Where a ray is inside a box around the origin. Empty when x > y. */
vec2 inside(vec3 ro, vec3 rd, vec3 h) {
  vec3 i = 1.0 / rd, a = (-h - ro) * i, b = (h - ro) * i;
  vec3 lo = min(a, b), hi = max(a, b);
  return vec2(max(max(lo.x, lo.y), lo.z), min(hi.x, min(hi.y, hi.z)));
}
/* How much of a broad light around direction l is left at a point of block k, behind the rest of that block. */
float selfShade(int k, vec3 q, vec3 l, float hard) {
  float t = 0.02, lit = 1.0, end = inside(q, l, vec3(body[k].x, 0.5, body[k].y)).y;
  vec4 pace = paceOf(l);
  for (int i = 0; i < 12; i++) {
    if (t > end || (quick && i > 5)) break;
    float d = field(k, q + l * t, pace);
    lit = min(lit, 0.5 + 0.5 * hard * d / max(t, 0.12));
    if (lit <= 0.0) return 0.0;
    t += max(leap, 0.03);
  }
  return lit * lit * (3.0 - 2.0 * lit);
}
/* Soft shadow of a plain box, after Inigo Quilez. */
float boxShade(vec3 ro, vec3 rd, vec3 h, float hard) {
  vec3 m = 1.0 / rd, n = m * ro, k = abs(m) * h, a = -n - k, b = -n + k;
  float near = max(max(a.x, a.y), a.z), end = min(min(b.x, b.y), b.z);
  if (end < 0.0) return 1.0;
  float t = max(near, 0.0);
  vec3 q = abs(ro + rd * 0.5 * (max(near, 0.0) + end)) - h;
  float d = near < end ? -0.5 * (end - near) : min(length(max(q, 0.0)), 1.0);
  return smoothstep(-0.35, 1.0, hard * d / max(end, 0.3));
}

/* A blurred step, with the long tail of a rough reflection. */
float ramp(float x) { return x * inversesqrt(1.0 + x * x); }
/* What a reflection as wide as w sees of a rectangular light, from point p along d. */
float panel(vec3 p, vec3 d, vec3 c, vec3 u, vec3 v, vec3 n, vec2 h, float w) {
  float open = -dot(d, n);
  if (open < 0.01) return 0.0;
  float t = dot(p - c, n) / open;
  vec3 q = p + d * t - c;
  float s = max(w * t, 0.001), x = dot(q, u), y = dot(q, v);
  return 0.25 * (ramp((x + h.x) / s) - ramp((x - h.x) / s)) * (ramp((y + h.y) / s) - ramp((y - h.y) / s)) * smoothstep(0.01, 0.3, open);
}
/* The barn doors draw a soft line across the word, first opening, then closing. */
float doors(vec3 p) {
  float x = dot(p.xy - middle, door.xy) / reach;
  return smoothstep(-0.13, 0.13, door.z - x) * smoothstep(-0.13, 0.13, x - door.w);
}
/* Backdrop: a sweep of paper that takes a little light just above the floor. */
vec3 backdrop(vec3 p) {
  float glow = exp(-p.y * 0.55) * exp(-pow((p.x + keyC.x * 0.7) / (reach + 1.6), 2.0));
  return ground * mix(0.25 + 3.2 * glow, 0.8 + 0.25 * glow, white) * house;
}
/* What the metal sees where there is no lamp. */
vec3 around(vec3 d) {
  float up = smoothstep(-0.25, 0.35, d.y);
  vec3 wall = ground * mix(2.2, 0.75, white);
  return mix(ground * mix(0.8, 0.55, white), wall, up) * house;
}

/* Light on a block. n and q in the block's space, pos and rd in the world's. */
vec3 metalLight(int k, vec3 q, vec3 n, vec3 pos, vec3 rd, float far, float dye) {
  vec3 m = abs(n);
  vec2 skin = (m.x > m.y && m.x > m.z ? q.zy : m.y > m.z ? q.xz : q.xy) + float(k) * 0.37;
  float lod = clamp(log2(far * 1300.0 / (fov * res.y)), 0.0, 7.0);
  vec4 tooth = textureLod(blast, skin * 3.6, lod);
  float broad = textureLod(blast, skin * 0.4, 0.0).r;
  vec3 side = normalize(m.y > 0.9 ? vec3(1.0, 0.0, 0.0) - n * n.x : cross(n, vec3(0.0, 1.0, 0.0)));
  vec2 slope = (tooth.ba - 0.5) * (0.02 + 0.15 * finish);
  vec3 N = normalize(n + side * slope.x + cross(n, side) * slope.y);
  N.xz = back(N.xz, spin[k]);
  vec3 R = reflect(rd, N);
  vec3 r = R, l = normalize(keyC - pos);
  r.xz = turn(r.xz, spin[k]);
  l.xz = turn(l.xz, spin[k]);

  // Open air in front of the surface, in this block and towards its neighbours.
  vec3 a = q + n * 0.13;
  vec3 h = vec3(body[k].x, 0.5, body[k].y);
  float ao = clamp(max(field(k, a), length(max(abs(a) - h, 0.0))) / 0.13, 0.0, 1.0) * 0.8 + 0.2;
  vec3 w = pos + R * 0.22;
  float next = 1.0;
  for (int j = 0; j < count; j++) {
    if (j == k || abs(pose[j].x - pose[k].x) + abs(pose[j].y - pose[k].y) > 1.6) continue;
    vec3 e = w - pose[j].xyz;
    e.xz = turn(e.xz, spin[j]);
    vec3 b = abs(e) - vec3(body[j].x, 0.5, body[j].y);
    next *= smoothstep(-0.2, 0.22, length(max(b, 0.0)) + min(max(b.x, max(b.y, b.z)), 0.0));
  }
  ao *= 0.3 + 0.7 * next;

  float nv = clamp(-dot(rd, N), 0.0, 1.0), graze = pow(1.0 - nv, 5.0);
  float rough = (0.03 + 0.12 * finish + 0.35 * finish * finish) * (1.0 + (broad - 0.5) * 0.3) * mix(1.0, 0.45, graze);
  vec3 s = q + n * 0.006;
  float open = doors(pos);
  float seenL = open > 0.0 && dot(n, l) > 0.0 ? selfShade(k, s, l, 5.0) : 0.0;
#if MIRROR
  float seenR = seenL;
#else
  float seenR = quick ? mix(ao, 1.0, 0.3) : selfShade(k, s, r, 9.0);
#endif
  vec3 D = normalize(mix(R, N, 0.45));
  float key = panel(pos, R, keyC, keyU, keyV, keyW, keyH, rough) * 0.8 * seenR + panel(pos, D, keyC, keyU, keyV, keyW, keyH, 0.32 + rough) * 0.42 * seenL;
  key *= open * (0.35 + 0.65 * next);
  float edge = panel(pos, R, edgeC, edgeU, edgeV, edgeW, edgeH, rough) * 1.5;
  edge += panel(pos, R, wingC, wingU, wingV, wingW, wingH, rough) * 1.1 + panel(pos, D, wingC, wingU, wingV, wingW, wingH, 0.5) * 0.22;
  edge *= rim[k] * seenR * next;
  // Bare metal colours its reflection; dye sits under a clear skin that reflects white.
  vec3 own = mix(metal, cut, dye);
  float hue = 1.0 - min(min(own.r, own.g), own.b) / max(max(max(own.r, own.g), own.b), 0.001);
  vec3 F = own + (1.0 - own) * graze * mix(0.8, 0.05, hue) + 0.006 * hue;
  F *= 1.0 + (tooth.g - 0.5) * (0.15 + 0.6 * finish);
  vec3 env = around(R) * ao;
  // Red walls next to bare ones hand their colour over.
  return F * (env + key * 1.9 + edge * 1.3);
}

/* The floor and the backdrop, without the blocks themselves. */
vec3 studio(vec3 rd, vec2 at) {
  float wall = (-WALL - eye.z) / min(rd.z, -1e-4);
  float t = rd.y < 0.0 ? -eye.y / rd.y : FAR;
  vec3 bg = backdrop(eye + rd * wall);
  if (t >= wall) return bg;
  vec3 p = eye + rd * t;
  // Lamp light that reaches the floor, less what the blocks keep.
  vec3 l = keyC - p;
  float d2 = dot(l, l);
  l /= sqrt(d2);
  float lit = max(l.y, 0.0) * max(-dot(l, keyW), 0.0) * dot(keyC, keyC) / d2 * exp(-pow(p.x / (reach + 0.8), 4.0));
  float ao = 1.0;
  lit *= doors(vec3(p.x, middle.y, 0.0)) * lamp;
  for (int k = 0; k < count; k++) {
    if (p.z < -WALL) break; // out there the floor is already backdrop
    vec3 e = p - pose[k].xyz, d = l;
    vec3 h = vec3(body[k].x, 0.5, body[k].y);
    e.xz = turn(e.xz, spin[k]);
    d.xz = turn(d.xz, spin[k]);
    if (lit > 0.0) lit *= boxShade(e, d, h, 1.7);
    if (-e.y > 0.8) continue;
    float gone = length(max(abs(e.xz) - h.xz * 0.86, 0.0));
    ao *= 1.0 - 0.8 * exp(-gone * 13.0) - 0.18 * exp(-gone * 3.0);
  }
  float grain = textureLod(blast, p.xz * 0.9, clamp(log2(t * 230.0 / (fov * res.y)) + 1.0, 0.0, 7.0)).g - 0.5;
  vec3 c = ground * ao * (mix(0.5, 0.42, white) * house + mix(4.0, 0.62, white) * lit) * (1.0 + grain * 0.5);
  // The floor joins the backdrop in a curve, not in a line.
  c = mix(c, bg, smoothstep(0.45, 1.0, -p.z / WALL));
  float graze = 0.05 + 0.95 * pow(1.0 - abs(rd.y), 5.0);
  float s = max(-p.z, 0.0) + 0.02;
  float high = s * -rd.y / length(rd.xz); // how far up the block this point of the floor looks
  float spread = (0.015 + 0.34 * high) * fov * 0.5 / t;
  // A sampled blur: the further the metal is from the floor, the softer it comes back.
  vec4 seen = vec4(0);
  float ang = 6.2831 * fract(phase);
  vec2 g = vec2(cos(ang), sin(ang));
  float taps = quick ? 6.0 : 12.0;
  for (int i = 0; i < 12 && float(i) < taps; i++) {
    float r = sqrt((float(i) + 0.5) / taps);
    seen += textureLod(behind, at + g * r * spread * vec2(0.6 * res.y / res.x, 1.6), 0.0);
    g = vec2(-0.7374 * g.x - 0.6755 * g.y, 0.6755 * g.x - 0.7374 * g.y);
  }
  seen /= taps;
  float power = gloss * graze * (1.0 + 0.6 * grain) * exp(-high * 4.5);
  return c * (1.0 - seen.a * 0.5 * gloss * white) + seen.rgb * power;
}

/* A film shoulder on the brightest channel: hues stay, highlights roll off. */
vec4 develop(vec3 c) {
  float m = max(max(c.r, c.g), c.b), knee = 0.55;
  return vec4(m > knee ? c * (knee + (1.0 - knee) * (1.0 - exp((knee - m) / (1.0 - knee)))) / m : c, 1.0);
}

vec4 render(vec3 rd, vec2 at) {
  vec3 ro0 = eye;
  float far = FAR;
#if MIRROR
  if (rd.y >= 0.0) return vec4(0);
  ro0 = eye - rd * (eye.y / rd.y);
  rd.y = -rd.y;
#endif
  int hit = -1;
  vec3 q = vec3(0), n = vec3(0);
  float dye = 0.0;
#if MARCH
  float eps = (quick ? 0.6 : 0.25) / (fov * res.y); // a small part of a pixel at that distance
  for (int k = 0; k < count; k++) {
    vec3 ro = ro0 - pose[k].xyz, d = rd;
    ro.xz = turn(ro.xz, spin[k]);
    d.xz = turn(d.xz, spin[k]);
    vec2 s = inside(ro, d, vec3(body[k].x, 0.5, body[k].y) + 0.001);
    float t = max(s.x, 0.0), end = min(s.y, far);
    vec4 pace = paceOf(d);
    for (int i = 0; i < 40; i++) {
      if (t > end) break;
      float e = field(k, ro + d * t, pace);
      if (e < eps * max(t, 1.0)) { hit = k; far = t; q = ro + d * t; break; }
      t += max(leap, quick ? 0.004 : 0.002);
    }
  }
  if (hit >= 0) {
    n = surface(hit, q, dye);
    vec3 pos = ro0 + rd * far;
    return develop(metalLight(hit, q, n, pos, rd, far, dye));
  }
#endif
#if MIRROR
  return vec4(0);
#else
#if MARCH
  return stage > 0.5 ? textureLod(behind, at, 0.0) : vec4(0);
#else
  return develop(studio(rd, at));
#endif
#endif
}

/* Does anything that moves during this exposure touch what the pixel sees? */
bool busy(vec3 rd) {
#if MARCH && !MIRROR
  for (int k = 0; moving && k < count; k++) {
    vec4 d = abs(to[k] - from[k]);
    if (d.x + d.z < (quick ? 0.005 : 0.001) && d.w < (quick ? 0.01 : 0.003)) continue; // less than a pixel or so
    vec3 c = 0.5 * (from[k] + to[k]).xyz;
    vec2 e = eye.xz - c.xz;
    float near = -dot(e, rd.xz) / dot(rd.xz, rd.xz);
    if (length(e + rd.xz * near) < length(body[k].xy) + d.x + 0.02 && abs(eye.y + rd.y * near - c.y) < 0.52 + abs(rd.y)) return true;
  }
#endif
  return false;
}

void main() {
  vec2 at = (gl_FragCoord.xy + jitter) / res;
  vec2 p = (at * 2.0 - 1.0) * vec2(res.x / res.y, 1.0);
  vec3 f = normalize(look - eye), r = normalize(cross(f, vec3(0.0, 1.0, 0.0))), u = cross(r, f);
  vec3 rd = normalize(f * fov + r * p.x + u * p.y);
  rd += vec3(equal(rd, vec3(0))) * 1e-6;
  // Motion blur is paid for only by the pixels that need it: they look at several moments of the open shutter.
  bool blurs = busy(rd);
  int n = blurs ? moments : 1;
  float start = blurs ? fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + phase) : 0.5;
  o = vec4(0);
  for (int i = 0; i < n; i++) {
    poseAt((float(i) + start) / float(n));
    vec4 c = render(rd, at);
    o += c;
  }
  o /= float(n);
}`;

interface AmbiformMask { ink: Uint8ClampedArray; half: number }

/** One glyph exactly one block high in the middle of its cell. A missing one becomes a blade. */
function ambiformMask(ch: string | undefined, face: string): AmbiformMask {
  const [W, H] = [CELL[0] * FINE, CELL[1] * FINE];
  const ink = new Uint8ClampedArray(W * H);
  const unit = H / TALL;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const done = (w: number): AmbiformMask => {
    const d = ctx.getImageData(0, 0, W, H).data;
    for (let i = 0; i < ink.length; i++) ink[i] = d[i * 4 + 3];
    return { ink, half: w / unit / 2 };
  };
  const px = unit * 1.4;
  const r = ch ? rasterize(ch, face, px, 0) : null;
  let x0 = Infinity, x1 = 0, y0 = Infinity, y1 = 0;
  if (r) for (let i = 0; i < r.data.length; i++) if (r.data[i] > 127) {
    const x = i % r.width, y = (i / r.width) | 0;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
  }
  if (!r || x1 <= x0 || y1 <= y0) {
    const w = BLADE * unit;
    ctx.fillRect((W - w) / 2, (H - unit) / 2, w, unit);
    return done(w);
  }
  const img = new ImageData(r.width, r.height);
  for (let i = 0; i < r.data.length; i++) img.data[i * 4 + 3] = r.data[i];
  const src = document.createElement('canvas');
  src.width = r.width;
  src.height = r.height;
  src.getContext('2d')!.putImageData(img, 0, 0);
  // Tall enough characters fill the block. A dash or a comma keeps the size it has in the line.
  const tall = y1 - y0 > px * 0.45;
  const k = tall ? unit / (y1 - y0) : unit / (px * 0.92);
  const w = Math.min(unit * 1.28, (x1 - x0) * k);
  const h = (y1 - y0) * k;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, x0, y0, x1 - x0, y1 - y0, (W - w) / 2, (H - h) / 2, w, h);
  return done(w);
}

/** Binomial blur along one direction: 1 2 1. Takes the pixel staircase out of slanted strokes. */
function ambiformBlur(d: Float32Array, W: number, step: number): Float32Array {
  const out = new Float32Array(d.length);
  const last = step === 1 ? W - 1 : d.length / W - 1;
  for (let i = 0; i < out.length; i++) {
    const p = step === 1 ? i % W : (i / W) | 0;
    out[i] = (d[p > 0 ? i - step : i] + d[p < last ? i + step : i] + 2 * d[i]) / 4;
  }
  return out;
}

/** One glyph at a time: its outline as distances in block heights, kept because typing changes one letter in ten. */
interface AmbiformCut { half: number; ink: Uint8ClampedArray; rows: boolean[]; field: Float32Array }
function ambiformField(ink: Uint8ClampedArray): Float32Array {
  const [W, H] = CELL;
  const w = W * FINE;
  const d = distanceField({ data: ink, width: w, height: H * FINE });
  const out = new Float32Array(W * H);
  for (let y = 0; y < H * FINE; y++) for (let x = 0; x < w; x++) out[((y / FINE) | 0) * W + ((x / FINE) | 0)] += d[y * w + x];
  const k = TALL / (H * FINE) / (FINE * FINE);
  for (let i = 0; i < out.length; i++) out[i] = Math.min(out[i] * k, 1);
  return ambiformBlur(ambiformBlur(out, W, 1), W, W);
}
function ambiformCut(ch: string | undefined, face: string): AmbiformCut {
  const { ink, half } = ambiformMask(ch, face);
  const w = CELL[0] * FINE;
  const rows = Array.from({ length: CELL[1] * FINE }, (_, y) => ink.subarray(y * w, y * w + w).some((v) => v > 127));
  return { ink, half, rows, field: ambiformField(ink) };
}

/** Both words as one tall distance field, one cell per block. */
function ambiformCarve(o: Options, known: Map<string, AmbiformCut>) {
  const letters = (s: string) => graphemes(s.replace(/\s/g, '')).slice(0, MAX);
  const words = [letters(o.front), letters(o.side)];
  const n = Math.max(words[0].length, words[1].length, 1);
  const [w, H] = [CELL[0] * FINE, CELL[1] * FINE];
  const size = CELL[0] * CELL[1];
  const data = new Float32Array(size * n * 4);
  const wide = [new Float32Array(n), new Float32Array(n)];
  let thick = 0;
  for (let k = 0; k < n; k++) {
    const pair = words.map((word) => {
      const name = word[k] ?? '';
      if (!known.has(name)) known.set(name, ambiformCut(word[k], o.font));
      return known.get(name)!;
    });
    pair.forEach((own, c) => {
      const other = pair[1 - c];
      wide[c][k] = own.half;
      for (let i = 0; i < size; i++) thick = Math.max(thick, -own.field[i]);
      // Where one glyph has a gap and the other has ink, nothing would be left standing.
      // Give the empty one a thin spine there, unless the gap is too small to notice.
      let mended: Uint8ClampedArray | null = null;
      for (let y = 0; y < H; y++) {
        let end = y;
        while (end < H && !own.rows[end] && other.rows[end]) end++;
        if (end - y > H * 0.03) {
          mended ??= own.ink.slice();
          for (let r = Math.max(0, y - 1); r < Math.min(H, end + 1); r++) mended.fill(255, r * w + ((w * 0.47) | 0), r * w + ((w * 0.53) | 0));
        }
        y = Math.max(y, end);
      }
      const carved = mended ? ambiformField(mended) : own.field;
      for (let i = 0; i < size; i++) {
        data[(k * size + i) * 4 + c] = carved[i];
        data[(k * size + i) * 4 + 3 - (1 - c)] = own.field[i];
      }
    });
  }
  return { data, thick, n, wide };
}

/** A tile of blasted metal: broad unevenness, fine grain and the slope of the grain. */
function ambiformBlast(seed: number) {
  const S = 256;
  const rnd = stream(seed + 11);
  const layer = (cells: number) => {
    const g = Float32Array.from({ length: cells * cells }, rnd);
    const f = S / cells;
    const out = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const cx = (x / f) | 0, cy = (y / f) | 0;
      const u = smooth(0, 1, x / f - cx), v = smooth(0, 1, y / f - cy);
      const q = (i: number, j: number) => g[((cy + j) % cells) * cells + ((cx + i) % cells)];
      out[y * S + x] = (q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - v) + (q(0, 1) * (1 - u) + q(1, 1) * u) * v;
    }
    return out;
  };
  const [b0, b1, f0, f1] = [5, 13, 128, 256].map(layer);
  const high = Float32Array.from(f0, (v, i) => v * 0.4 + f1[i] * 0.6);
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x;
    const dx = high[y * S + ((x + 1) % S)] - high[i];
    const dy = high[((y + 1) % S) * S + x] - high[i];
    data.set([(b0[i] * 0.6 + b1[i] * 0.4) * 255, high[i] * 255, clamp(0.5 + dx * 0.6) * 255, clamp(0.5 + dy * 0.6) * 255], i * 4);
  }
  return { data, width: S, height: S, channels: 4 as const };
}

type Vec = [number, number, number];
/** A rectangular lamp at c that faces p: position, two axes, and the way it shines. */
function ambiformLamp(c: Vec, p: Vec, roll = 0) {
  const unit = (v: Vec): Vec => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const w = unit([p[0] - c[0], p[1] - c[1], p[2] - c[2]]);
  const a = unit(cross([0, 1, 0], w));
  const b = cross(w, a);
  const tilt = (p: Vec, q: Vec, s: number): Vec => [0, 1, 2].map((i) => p[i] * Math.cos(roll) + s * q[i] * Math.sin(roll)) as Vec;
  return { c, u: tilt(a, b, 1), v: tilt(b, a, -1), w };
}

interface Spin { owned: boolean; since: number; lead: number; yaw: number; grabX: number; grabYaw: number; held: boolean; a: Float64Array; v: Float64Array }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const film = new Shutter(g);
  const open = g.program(quadVert, ambiformFrag('stage'));
  const solid = g.program(quadVert, ambiformFrag('metal'));
  const below = g.program(quadVert, ambiformFrag('mirror'));
  const copy = g.program(quadVert, '#version 300 es\nprecision highp float; in vec2 uv; uniform sampler2D behind; uniform vec2 shift; out vec4 o; void main() { o = texture(behind, uv + shift); }');
  const pond = g.target(4, 4, { float: true });
  const set = g.target(4, 4, { float: true });
  const rad = Math.PI / 180;
  const quarter = Math.PI / 2;
  let glyphs: Tex | null = null;
  let blast: Tex | null = null;
  let form = { n: 1, thick: 0, wide: [new Float32Array(1), new Float32Array(1)] };
  let rows = [[0]];
  const cuts = new Map<string, AmbiformCut>();
  let face = '';
  const from = new Float32Array(MAX * 4);
  const to = new Float32Array(MAX * 4);
  const turns = new Float32Array(MAX * 4);
  const body = new Float32Array(MAX * 4);
  const rim = new Float32Array(MAX);
  const yaws = new Float64Array(MAX);

  /** Split the word into the number of lines that lets the letters grow largest. */
  const arrange = (aspect: number, o: Options) => {
    const { n, wide } = form;
    const split = (lines: number) => {
      const per = Math.ceil(n / lines);
      return Array.from({ length: lines }, (_, r) => Array.from({ length: Math.min(per, n - r * per) }, (_, c) => r * per + c)).filter((r) => r.length);
    };
    const across = (r: number[], w: Float32Array) => r.reduce((s, k) => s + w[k] * 2 + o.gap, -o.gap);
    let best = split(1);
    if (o.layout === 'column') best = split(n);
    if (o.layout === 'auto') {
      let size = 0;
      for (let lines = 1; lines <= n; lines++) {
        const r = split(lines);
        const s = Math.min((aspect * 0.9) / Math.max(...r.map((q) => Math.max(across(q, wide[0]), across(q, wide[1])))), 0.76 / (r.length * (1 + LEAD)));
        if (s > size * 1.08) { size = s; best = r; }
      }
    }
    rows = best;
  };
  const LEAD = 0.045; // air between two rows

  /** Set the blocks like type: every row closes up around whatever its blocks show at this moment. */
  const place = (out: Float32Array, yaw: ArrayLike<number>, gap: number) => {
    let widest = 0;
    rows.forEach((row, r) => {
      let x = 0;
      for (const k of row) {
        const [c, s] = [Math.abs(Math.cos(yaw[k])), Math.abs(Math.sin(yaw[k]))];
        const [hx, hz] = [form.wide[0][k], form.wide[1][k]];
        const half = hx * c + hz * s;
        // The nearest corner always stands on the same line, so the word stays flat to the camera.
        out.set([x + half, 0.5 + (rows.length - 1 - r) * (1 + LEAD), -(hz * c + hx * s), yaw[k]], k * 4);
        x += half * 2 + gap;
      }
      x -= gap;
      for (const k of row) out[k * 4] -= x / 2;
      widest = Math.max(widest, x);
    });
    return widest;
  };

  /** The part of the picture, in pixels, that the blocks can touch while the shutter is open. flip: their reflections. */
  const around = (eye: number[], look: number[], w: number, h: number, flip: number) => {
    const f = [0, 1, 2].map((i) => look[i] - eye[i]);
    const far = Math.hypot(f[0], f[1], f[2]);
    const flat = Math.hypot(f[0], f[2]);
    const box = [w, h, 0, 0];
    for (let k = 0; k < form.n; k++) for (const p of [from, to]) for (let c = 0; c < 8; c++) {
      const yaw = p[k * 4 + 3];
      const u = (c & 1 ? 1 : -1) * (form.wide[0][k] + 0.01);
      const v = (c & 4 ? 1 : -1) * (form.wide[1][k] + 0.01);
      const x = p[k * 4] + Math.cos(yaw) * u + Math.sin(yaw) * v - eye[0];
      const y = flip * (p[k * 4 + 1] + (c & 2 ? 0.51 : -0.51)) - eye[1];
      const z = p[k * 4 + 2] - Math.sin(yaw) * u + Math.cos(yaw) * v - eye[2];
      const deep = Math.max(0.1, (x * f[0] + y * f[1] + z * f[2]) / far);
      const px = (((z * f[0] - x * f[2]) / flat) * FOV * h) / deep / 2 + w / 2;
      const py = (((y * flat * flat - (x * f[0] + z * f[2]) * f[1]) / flat / far) * FOV * h) / deep / 2 + h / 2;
      box[0] = Math.min(box[0], px - 2);
      box[1] = Math.min(box[1], py - 2);
      box[2] = Math.max(box[2], px + 2);
      box[3] = Math.max(box[3], py + 2);
    }
    const [x0, y0] = [clamp(Math.floor(box[0]), 0, w), clamp(Math.floor(box[1]), 0, h)];
    return [x0, y0, clamp(Math.ceil(box[2]), x0, w), clamp(Math.ceil(box[3]), y0, h)];
  };

  // Heavy things do not start in step: each block is a little early or late.
  const late = (k: number) => (k ? k + (hash(k, host.opts.seed) - 0.5) * 0.7 : 0);
  const scripted = (t: number, k: number) => at(host.score, 'turn', t, late(k)) * rad;
  // Two of the four sides show their word the right way round: 0 and -90 degrees.
  const readable = (yaw: number) => {
    const near = (q: number) => Math.round((yaw - q) / (4 * quarter)) * 4 * quarter + q;
    return Math.abs(near(0) - yaw) <= Math.abs(near(-quarter) - yaw) ? near(0) : near(-quarter);
  };
  // Dragging turns the block under the hand; its neighbours follow like a chain, each a little late.
  // From the first touch on the visitor's hand replaces the scripted turn.
  const sim = new Sim<Spin>({
    dt: 1 / 240,
    init: () => ({ owned: false, since: 0, lead: 0, yaw: 0, grabX: 0, grabYaw: 0, held: false, a: new Float64Array(MAX), v: new Float64Array(MAX) }),
    clone: (s) => ({ ...s, a: s.a.slice(), v: s.v.slice() }),
    advance(s, t, input: InputTrack) {
      const q = input.at(t);
      if (!s.owned && !q.down) return;
      if (!s.owned) {
        for (let k = 0; k < form.n; k++) s.a[k] = scripted(Math.min(t, host.score.hold), k);
        s.owned = true;
        s.since = t;
      }
      if (q.down && !s.held) {
        const row = rows[clamp(Math.floor(q.y * rows.length), 0, rows.length - 1)];
        s.lead = row[clamp(Math.floor(((q.x - 0.5) / 0.9 + 0.5) * row.length), 0, row.length - 1)];
        s.grabX = q.x;
        s.grabYaw = s.a[s.lead];
      }
      if (q.down) s.yaw = s.grabYaw + (q.x - s.grabX) * Math.PI * 1.6;
      else if (s.held) s.yaw = readable(s.yaw + s.v[s.lead] * 0.12);
      s.held = q.down;
      const stiff = q.down ? 420 : 170;
      const drag = q.down ? 34 : 15;
      const step = (k: number, goal: number) => {
        s.v[k] += (stiff * (goal - s.a[k]) - drag * s.v[k]) / 240;
        s.a[k] += s.v[k] / 240;
      };
      step(s.lead, s.yaw);
      for (let k = s.lead + 1; k < form.n; k++) step(k, s.a[k - 1]);
      for (let k = s.lead - 1; k >= 0; k--) step(k, s.a[k + 1]);
    },
  }, host.input);

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.front + o.side);
      if (['*', 'font', 'front', 'side'].some((k) => changed.has(k))) {
        if (o.font !== face || changed.has('*') || changed.has('font') || cuts.size > 60) cuts.clear();
        face = o.font;
        const c = ambiformCarve(o, cuts);
        form = c;
        if (glyphs) g.gl.deleteTexture(glyphs.tex);
        glyphs = g.texture({ data: c.data, width: CELL[0], height: CELL[1] * c.n, channels: 4 });
      }
      if (changed.has('*') || changed.has('seed')) {
        if (blast) g.gl.deleteTexture(blast.tex);
        blast = g.texture(ambiformBlast(o.seed), { repeat: true, mipmap: true });
      }
      arrange(host.width / host.height, o);
      if (changed.has('score')) sim.forget(0);
      return form.n;
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s, width, height } = host;
      const { n, wide } = form;
      const aspect = width / height;
      const spin = sim.at(Math.max(0, clock));
      const tall = rows.length * (1 + LEAD) - LEAD;
      const widest = [0, -quarter / 2, -quarter].map((q) => place(from, yaws.fill(q), o.gap));
      const lamps = { m: linear(o.metal), c: linear(o.cut), g: linear(o.ground) };
      const white = smooth(0.05, 0.6, lamps.g[1]);

      const pose = (out: Float32Array, m: number, dt: number) => {
        for (let k = 0; k < n; k++) yaws[k] = spin.owned ? spin.a[k] + spin.v[k] * dt : scripted(m, k);
        place(out, yaws, o.gap);
      };
      // The camera looks from the side the key light is not on, or the metal would have nothing to mirror.
      const other = o.key < 0 ? 1 : -1;
      // Once a hand has taken over, camera and lamp leave the script and follow what the blocks show.
      const free = spin.owned ? smooth(0, 0.8, clock - spin.since) : 0;
      const turned = spin.a.slice(0, n).reduce((q, a) => q + Math.sin(a) ** 2, 0) / n;
      const crew = (track: string, m: number, first: number, second: number) => mix(at(s, track, m), mix(first, second, turned), free);
      const orbit = (m: number) => crew('orbit', m, 13, -11) * other * rad;
      const view = (m: number) => {
        const yaw = orbit(m);
        const shown = 2 * crew('frame', m, 0, 1);
        const across = shown < 1 ? mix(widest[0], widest[1], shown) : mix(widest[1], widest[2], shown - 1);
        const need = Math.max(tall / 0.76, (across * Math.cos(yaw) + 0.12) / 0.93 / aspect) / 2;
        const dist = ((need * FOV) / o.zoom) * crew('dolly', m, 1, 1) + 0.3;
        const eyeY = crew('rise', m, 0.3, 0.24);
        // The word stands a little above the middle: the floor needs room for what it gives back.
        const mid = tall / 2 - (o.stage ? 0.07 * need : 0);
        return { look: [0, mid, -0.3], eye: [Math.sin(yaw) * dist, mid + (eyeY - 0.5) * Math.min(1, need), Math.cos(yaw) * dist - 0.3] };
      };

      // Lamps are placed in proportion to the word, as a crew would.
      const size = Math.max(widest[0], widest[2], tall * 1.4) / 2;
      const az = Math.atan(o.key * 0.82) - other * crew('lamp', t, 3, -14) * rad;
      const key = ambiformLamp([Math.sin(az) * size * 2.45, tall * 0.45 + size * 0.95, Math.cos(az) * size * 2.45], [0, tall * 0.45, 0], other * 0.3);
      // The edge light stays where the sides of the blocks mirror it to the camera.
      const edge = ambiformLamp([Math.tan(orbit(t)) * size * 2.6, tall * 0.5 + size * 0.25, -size * 2.2], [0, tall * 0.5, 0]);
      const wing = ambiformLamp([other * size * 2.3, tall * 0.5 + size * 0.45, size * 0.15], [other * size * 0.3, tall * 0.5, 0]);
      const v = at(s, 'key', t);
      const sweep = (x: number) => mix(-1.6, 1.6, clamp(x));
      const upright = tall > Math.max(widest[0], widest[2]) * 1.05;
      for (let k = 0; k < n; k++) rim[k] = at(s, 'edge', t, k);

      // How far a face plate holds back from its outline: not there at an angle, complete when it faces the camera.
      // It starts as a visible line and grows quickly: anything finer would flicker.
      const shy = (facing: number) => (facing < 0.8 ? 1 : form.thick * 0.88 * clamp((0.965 - facing) / 0.165) ** 1.6);
      const samples = still ? 8 : quality > 0.8 ? 2 : 1;
      const exposure = o.shutter / 360 / 24;
      const W = g.canvas.width;
      const H = g.canvas.height;
      const part = still ? 2 : 3; // the floor's view is soft, so it is drawn small
      g.resize(pond, Math.ceil(W / part), Math.ceil(H / part));
      g.resize(set, still ? W : W >> 1, still ? H : H >> 1);
      let pass = 0;
      // Even with a closed shutter the passes average edges, hence the hair's breadth.
      film.expose(t, samples > 1 ? Math.max(o.shutter, 1e-6) : 0, samples, (m, target) => {
        pass++;
        const cam = view(m);
        const half = exposure / samples / 2;
        pose(from, m - half, m - half - t);
        pose(to, m + half, m + half - t);
        let moving = false;
        for (let k = 0; k < n; k++) {
          const [a, b] = [from[k * 4 + 3], to[k * 4 + 3]];
          moving ||= Math.abs(b - a) > 0.003 || Math.abs(to[k * 4] - from[k * 4]) > 0.001;
          turns.set([Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)], k * 4);
          const yaw = (a + b) / 2;
          body.set([wide[0][k], wide[1][k], shy(Math.cos(yaw)), shy(-Math.sin(yaw))], k * 4);
        }
        const uniforms = {
          glyphs: glyphs!, blast: blast!, behind: set, res: [W, H],
          jitter: samples > 1 ? [((pass * 0.754877) % 1) - 0.5, ((pass * 0.56984) % 1) - 0.5] : [0, 0],
          phase: (pass * 0.618034 + (still ? 0 : t * 60 * 0.381966)) % 1, count: n, moments: still ? 2 : 1, quick: still ? 0 : 1, moving: moving ? 1 : 0,
          stage: o.stage ? 1 : 0, finish: o.finish, gloss: o.floor, white,
          from, to, turns, body, rim, eye: cam.eye, look: cam.look, fov: FOV,
          metal: lamps.m.slice(0, 3), cut: lamps.c.slice(0, 3), ground: lamps.g.slice(0, 3),
          door: [upright ? 0 : 1, upright ? -1 : 0, sweep(v), v > 1 ? sweep(v - 1) : -9], middle: [0, tall / 2], reach: upright ? tall / 2 : Math.max(widest[0], widest[2]) / 2,
          keyC: key.c, keyU: key.u, keyV: key.v, keyW: key.w, keyH: [size * 1.42, size * 0.8],
          wingC: wing.c, wingU: wing.u, wingV: wing.v, wingW: wing.w, wingH: [size * 0.38, size * 0.9], house: clamp(v) * (1 - clamp(v - 1)), lamp: clamp(v * 8) * clamp((2 - v) * 8),
          edgeC: edge.c, edgeU: edge.u, edgeV: edge.v, edgeW: edge.w, edgeH: [size * 0.13, size * 0.75],
        };
        const paint = (x: number, y: number, w: number, h: number) => { if (w > 0 && h > 0) { g.gl.scissor(x, y, w, h); g.draw(); } };
        if (o.stage && (still || pass === 1)) {
          g.begin(pond);
          g.gl.enable(g.gl.SCISSOR_TEST);
          below.use({ ...uniforms, behind: blast!, res: [pond.width, pond.height], jitter: [0, 0] });
          const [x0, y0, x1, y1] = around(cam.eye, cam.look, pond.width, pond.height, -1);
          if (o.floor > 0) paint(x0, y0, x1 - x0, y1 - y0);
          g.gl.disable(g.gl.SCISSOR_TEST);
          g.begin(set, null);
          open.use({ ...uniforms, behind: pond, res: [set.width, set.height], jitter: [0, 0] });
          g.draw();
          g.begin(target, null);
        }
        const [x0, y0, x1, y1] = around(cam.eye, cam.look, W, H, 1);
        g.gl.enable(g.gl.SCISSOR_TEST);
        solid.use(uniforms);
        paint(x0, y0, x1 - x0, y1 - y0);
        if (o.stage) {
          copy.use({ behind: set, shift: [uniforms.jitter[0] / W, uniforms.jitter[1] / H] });
          paint(0, 0, x0, H);
          paint(x1, 0, W - x1, H);
          paint(x0, 0, x1 - x0, y0);
          paint(x0, y1, x1 - x0, H - y1);
        }
        g.gl.disable(g.gl.SCISSOR_TEST);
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
  poster: 0.95,
  ratio: 0.625,
  interactive: 'press',
  settle: 2.2,
  say: (o) => `${o.front}，${o.side}`,
});
