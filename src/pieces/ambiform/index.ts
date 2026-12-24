import {
  GL, InputTrack, Shutter, Sim, at, clamp, color, curves, define, distanceField, flag, font, glslKit, graphemes, hash, isCjk,
  linear, num, quadVert, rasterize, smooth, stream, text,
  type Host, type Renderer, type Score, type Tex, type Track, type Values, type CommonOptions,
} from '../../core';

/**
 * Ambiform: a tower of solids that reads one word from the front and another from the side.
 *
 * Every block is the intersection of two glyphs, one pushed through it along z and one along x.
 * The intersection is ray-marched from distance fields, so any two words in any font work.
 * Two suns throw both readings onto the walls at the same time, and one day passes per loop.
 */
const params = {
  front: text('光影', '正面的字', { max: 10, hint: '直排，最多十個字；超過五個字會分成兩座' }),
  side: text('時間', '側面的字', { max: 10, hint: '最多十個字；字數不同時，短的一邊會重複補滿' }),
  font: font('900 "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif'),
  paint: color('#c9405f', '空間顏色', { hint: '牆、地板與台座同一個顏色，層次全部來自光' }),
  stone: color('#f6e7da', '立體字顏色'),
  sunA: color('#ffdcb0', '正面的光'),
  sunB: color('#a9b4ff', '側面的光'),
  sun: num(8, '日照角度', { min: 4, max: 40, step: 1, unit: '°', hint: '越高，牆上的字越往地板滑落' }),
  soft: num(0.3, '影子柔邊', { min: 0, max: 1 }),
  grain: num(0.5, '灰泥顆粒', { min: 0, max: 1 }),
  zoom: num(1, '取景', { min: 0.6, max: 1.3, unit: '×' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0 = 關閉' }),
  room: flag(true, '牆與地板', { hint: '關閉時只留下立體字，背景透明' }),
};
type Options = Values<typeof params> & CommonOptions;

const ROWS = 5; // blocks in one tower
const MAX = ROWS * 2;
const CELL = 208; // distance-field pixels per block
const PITCH = 1.1; // block to block; the rest is clear air, so characters stay apart in the shadow
const FOOT = 0.34; // height of the plinth: it keeps the shadow of the lowest character off the floor
const SPREAD = 0.64; // how far two towers stand from the middle, along the diagonal

function score(_: Options, rows: number): Score {
  const land = 0.66;
  const each = 0.14;
  const a = land + (rows - 1) * each; // the top block has landed
  const turn = 0.17;
  const b = a + 3.75 + (rows - 1) * turn; // the top block has turned
  const out = b + 1.75;
  return {
    tracks: {
      drop: { label: '落下', unit: '層', each, keys: [{ t: 0.12, v: 1, e: curves.fall }, { t: land, v: 0, e: curves.toss }, { t: land + 0.1, v: 0.03, e: curves.fall }, { t: land + 0.2, v: 0 }] },
      sun: { label: '日出日落', keys: [{ t: 0, v: 0, e: [0.3, 0, 0.2, 1] }, { t: 0.85, v: 1 }, { t: out - 0.1, v: 1, e: [0.6, 0, 0.75, 0.8] }, { t: out + 1.15, v: 0 }] },
      slide: { label: '影子偏移', unit: '格', keys: [{ t: 0.1, v: 1.5, e: curves.settle }, { t: a + 0.45, v: 0.38, e: 'linear' }, { t: a + 1.65, v: 0.3, e: curves.swing }, { t: a + 2.7, v: 1.06, e: 'linear' }, { t: a + 3.1, v: 1.1, e: curves.swing }, { t: b, v: 1.5, e: 'linear' }, { t: out, v: 1.6, e: curves.gather }, { t: out + 1.1, v: 1.9 }] },
      orbit: { label: '鏡頭繞行', unit: '°', keys: [{ t: 0, v: 56, e: [0.3, 0.2, 0.3, 1] }, { t: a + 0.5, v: 47, e: 'linear' }, { t: a + 1.5, v: 43.5, e: [0.7, 0, 0.14, 1] }, { t: a + 2.6, v: 9, e: 'linear' }, { t: a + 3.1, v: 6.5, e: curves.swing }, { t: b + 0.1, v: -6, e: 'linear' }, { t: out, v: -9, e: [0.7, 0, 0.3, 1] }, { t: out + 1.35, v: 56 }] },
      rise: { label: '鏡頭高度', keys: [{ t: 0, v: 0.3, e: curves.settle }, { t: a + 0.6, v: 0.13, e: 'linear' }, { t: a + 1.5, v: 0.11, e: curves.swing }, { t: a + 2.5, v: 0.02, e: 'linear' }, { t: out, v: 0.05, e: [0.7, 0, 0.3, 1] }, { t: out + 1.35, v: 0.3 }] },
      dolly: { label: '鏡頭遠近', keys: [{ t: 0, v: 1.2, e: curves.settle }, { t: a + 0.7, v: 1.02, e: 'linear' }, { t: a + 1.5, v: 0.98, e: curves.swing }, { t: a + 2.6, v: 1, e: 'linear' }, { t: out, v: 0.95, e: [0.7, 0, 0.3, 1] }, { t: out + 1.35, v: 1.2 }] },
      twist: { label: '轉身', unit: '°', each: turn, keys: [{ t: a + 2.85, v: 0, e: [0.4, 0, 0.6, 1] }, { t: a + 3.1, v: 8, e: [0.55, 0, 0.25, 1] }, { t: a + 3.55, v: -97, e: curves.swing }, { t: a + 3.8, v: -90 }] },
      leave: { label: '升空', unit: '層', each: 0.1, keys: [{ t: out + 0.05, v: 0, e: [0.4, 0, 0.6, 1] }, { t: out + 0.25, v: -0.02, e: curves.gather }, { t: out + 0.8, v: 1 }] },
    },
    marks: [{ t: land, label: '落地' }, { t: a + 0.55, label: '兩面影子' }, { t: a + 2.5, label: '正面' }, { t: b, label: '側面' }],
    hold: out,
    end: out + 1.35,
  };
}

/** Two versions of one shader: the pixels around the towers never pay for marching through them. */
const ambiformFrag = (carved: boolean) => `#version 300 es
precision highp float;
#define CARVED ${+carved}
#define MAX ${MAX}
in vec2 uv;
out vec4 o;
uniform sampler2D glyphs;   // distances in block units. r, g: what is carved; b, a: the two glyphs as drawn
uniform sampler2D plaster;  // r: broad unevenness, g: fine tooth, b, a: slope of the surface
uniform vec2 res, jitter;
uniform int count, moments;
uniform bool moving;        // at least one block is on its way
uniform bool quick;         // playing: shadows blur by formula, only the blocks themselves are sampled over time
uniform float room, soft, grain, wall, foot, spread, towers, day;
uniform vec4 from[MAX], to[MAX]; // each block as the shutter opens and closes: x, y, z, turn
uniform vec4 turns[MAX];         // cosine and sine of both turns
uniform vec2 fill[MAX];          // how far the front and side faces have filled in
uniform vec3 eye, look, night;   // night: how high darkness stands for either sun, and how soft its edge is
uniform float fov, phase;
uniform vec3 paint, stone, dirA, dirB, sunA, sunB, sky;
${glslKit}
const float HALF = 0.497;
const float PLATE = 0.1;  // thickness of a filled-in face
const float BLOCK = 0.62; // half width of a plinth
const float FAR = 60.0;

vec4 pose[MAX]; // x, y, z of the centre, then
vec2 spin[MAX]; // cosine and sine of the turn
float blur[MAX]; // how much of its movement a shadow shows as softness instead

void poseAt(float m) {
  for (int k = 0; k < count; k++) {
    pose[k] = mix(from[k], to[k], m);
    vec2 s = mix(turns[k].xy, turns[k].zw, m);
    spin[k] = s * inversesqrt(dot(s, s));
    blur[k] = quick ? 0.4 * abs(to[k].y - from[k].y) + 0.2 * abs(to[k].w - from[k].w) : 0.0;
  }
}
vec2 turn(vec2 v, vec2 s) { return vec2(s.x * v.x - s.y * v.y, s.y * v.x + s.x * v.y); }
vec2 back(vec2 v, vec2 s) { return vec2(s.x * v.x + s.y * v.y, s.x * v.y - s.y * v.x); }

/* Maximum with a small worn edge that catches the light. */
float worn(float a, float b) {
  float e = max(0.016 - abs(a - b), 0.0) / 0.016;
  return max(a, b) + e * e * 0.004;
}
/*
 One block in its own space: the front glyph pushed along z, the side glyph along x, intersected.
 A glyph's distance only shrinks as fast as a ray moves across that glyph's plane, so a ray that runs
 almost straight through a gap may leap far beyond the plain distance. leap says how far.
 pace: one over the ray's speed across the front glyph, across the side glyph, along x, along z.
*/
float leap;
float field(int k, vec3 p, vec4 pace) {
  vec3 q = clamp(p, -HALF, HALF);
  float row = (float(k) + 0.5 - q.y) / float(count);
  vec4 A = textureLod(glyphs, vec2(q.x + 0.5, row), 0.0);
  vec4 B = textureLod(glyphs, vec2(0.5 - q.z, row), 0.0);
  // Where a glyph has a gap, a spine holds up the other one. It draws back when that glyph faces the camera.
  float d = worn(max(A.r, A.b - 4.0 * fill[k].x), max(B.g, B.a - 4.0 * fill[k].y));
  leap = max(A.r * pace.x, B.g * pace.y);
  // A word that faces the camera fills in flush with the front plane, so its strokes read without steps.
  vec2 face = vec2(A.b, B.a) + fill[k], deep = 0.5 - PLATE - p.zx;
  d = min(d, min(max(face.x, deep.x), max(face.y, deep.y)));
  leap = min(leap, min(max(face.x * pace.x, deep.x * pace.w), max(face.y * pace.y, deep.y * pace.z)));
  vec3 a = abs(p) - HALF;
  return worn(d, max(a.x, max(a.y, a.z)));
}
float field(int k, vec3 p) { return field(k, p, vec4(1)); }
vec4 paceOf(vec3 d) { return 0.96 / max(vec4(length(d.xy), length(d.zy), abs(d.x), abs(d.z)), 0.02); }
/* Where a ray is inside a box around the origin. Empty when x > y. */
vec2 inside(vec3 ro, vec3 rd, vec3 h) {
  vec3 i = 1.0 / rd, a = (-h - ro) * i, b = (h - ro) * i;
  vec3 lo = min(a, b), hi = max(a, b);
  return vec2(max(max(lo.x, lo.y), lo.z), min(hi.x, min(hi.y, hi.z)));
}
/* Light left at a point of block k, looking towards a sun through the rest of that block. */
float selfShade(int k, vec3 q, vec3 l) {
  float t = 0.02, lit = 1.0, end = inside(q, l, vec3(HALF)).y;
  float hard = mix(90.0, 12.0, soft);
  vec4 pace = paceOf(l);
  for (int i = 0; i < 14; i++) {
    if (t > end) break;
    float d = field(k, q + l * t, pace);
    lit = min(lit, 0.5 + 0.5 * hard * d / max(t, 0.25));
    if (lit <= 0.0) return 0.0;
    t += max(leap, 0.028);
  }
  return lit * lit * (3.0 - 2.0 * lit);
}
/*
 Shadow on the room. The sun shines through each block squarely and only then slants down to the wall,
 so the shadow is the exact silhouette: a real low sun would smear the strokes over the block's depth.
*/
float shadow(vec3 p, vec3 l, bool front) {
  float lit = 1.0;
  int all = int(towers);
  for (int j = 0; j < all; j++) {
    vec3 c = pose[j].xyz;
    float s = front ? (c.z - p.z) / l.z : (c.x - p.x) / l.x;
    vec3 h = p + l * s;
    // Sideways, every tower's shadow drifts equally far by the time it meets the wall, so two columns keep their distance.
    float u = front ? p.x + l.x * s * wall / (wall + c.z) - c.x : p.z + l.z * s * wall / (wall + c.x) - c.z;
    float w = (0.003 + 0.045 * soft) * clamp(s / wall, 0.12, 1.3);
    // The plinth. Beyond its width there is nothing of this tower to look for.
    if (s > BLOCK) lit *= smoothstep(-w, w, max(abs(u) - BLOCK, h.y - foot));
    for (int k = s > 0.0 && abs(u) < 0.8 ? j : count; k < count; k += all) {
      float y = h.y - pose[k].y, v = w + blur[k];
      if (abs(y) > 0.5 + v) continue;
      vec2 ro = turn(front ? vec2(u, 0) : vec2(0, u), spin[k]);
      vec2 rd = turn(front ? vec2(0, 1) : vec2(1, 0), spin[k]);
      float row = (float(k) + 0.5 - clamp(y, -HALF, HALF)) / float(count);
      // Square to the light, a block shows its word as drawn. Otherwise walk through it.
      bool square = max(abs(rd.x), abs(rd.y)) > 0.9999;
      vec2 i = 1.0 / (rd + vec2(equal(rd, vec2(0))) * 1e-6), a = (-HALF - ro) * i, b = (HALF - ro) * i, lo = min(a, b), hi = max(a, b);
      float t = square ? 0.0 : max(lo.x, lo.y), end = square ? 0.0 : min(hi.x, hi.y), d = 1.0;
      for (int m = 0; m < 20 && t <= end && d > -v; m++) {
        vec2 q = ro + rd * t;
        vec4 A = textureLod(glyphs, vec2(q.x + 0.5, row), 0.0), B = textureLod(glyphs, vec2(0.5 - q.y, row), 0.0);
        if (square) { d = max(abs(u) - 0.5, abs(rd.y) > 0.5 ? A.b : B.a); break; }
        float e = max(A.r, B.g);
        d = min(d, e);
        t += max(abs(e), 0.02);
      }
      lit *= smoothstep(-v, v, max(d, abs(y) - 0.5));
    }
  }
  return lit;
}
/* Day comes down the walls and night climbs them. The last light is the reddest. */
vec3 sunlight(vec3 c, float y, float line) {
  float s = smoothstep(line, line + night.z, y);
  return c * s * mix(vec3(1.15, 0.5, 0.28), vec3(1), s);
}

vec4 render(vec3 rd) {
  float far = FAR;
  vec3 n = vec3(0);
  bool onFoot = false;
  if (room > 0.5) {
    vec3 t = vec3(-wall - eye.x, -eye.y, -wall - eye.z) / rd;
    if (rd.y < 0.0 && t.y < far) { far = t.y; n = vec3(0, 1, 0); }
    if (rd.x < 0.0 && t.x < far) { far = t.x; n = vec3(1, 0, 0); }
    if (rd.z < 0.0 && t.z < far) { far = t.z; n = vec3(0, 0, 1); }
    vec3 h = vec3(BLOCK, foot * 0.5, BLOCK);
    for (float k = 0.0; k < towers; k++) {
      vec3 ro = eye - vec3(spread * (1.0 - 2.0 * k), foot * 0.5, spread * (2.0 * k - 1.0));
      vec2 s = inside(ro, rd, h);
      if (s.x < s.y && s.x > 0.0 && s.x < far) {
        far = s.x;
        onFoot = true;
        vec3 q = (ro + rd * far) / h, a = abs(q);
        n = a.x > a.y && a.x > a.z ? vec3(sign(q.x), 0.0, 0.0) : a.y > a.z ? vec3(0.0, sign(q.y), 0.0) : vec3(0.0, 0.0, sign(q.z));
      }
    }
  }
  int hit = -1;
  float eps = 0.3 / (fov * res.y); // a small part of a pixel at that distance
  vec3 q = vec3(0);
#if CARVED
  for (int k = 0; k < count; k++) {
    vec3 ro = eye - pose[k].xyz, d = rd;
    ro.xz = turn(ro.xz, spin[k]);
    d.xz = turn(d.xz, spin[k]);
    vec2 s = inside(ro, d, vec3(HALF));
    float t = max(s.x, 0.0), end = min(s.y, far);
    vec4 pace = paceOf(d);
    for (int i = 0; i < 32; i++) {
      if (t > end) break;
      float e = field(k, ro + d * t, pace);
      if (e < eps * t) { hit = k; far = t; q = ro + d * t; break; }
      t += max(leap, 0.0025);
    }
  }
#endif
  if (far >= FAR) return vec4(0);

  vec3 pos = eye + rd * far, own = paint;
  float ao = 1.0;
  vec2 skin;
  vec3 la = dirA, lb = dirB;
  if (hit >= 0) {
    own = stone;
    vec2 e = vec2(0.009, -0.009);
    n = normalize(e.xyy * field(hit, q + e.xyy) + e.yyx * field(hit, q + e.yyx) + e.yxy * field(hit, q + e.yxy) + e.xxx * field(hit, q + e.xxx));
    // One look at how much open air there is in front of the surface.
    vec3 a = q + n * 0.13;
    float air = max(field(hit, a), length(max(abs(a) - HALF, 0.0)));
    ao = clamp(air / 0.13, 0.0, 1.0) * 0.72 + 0.28;
    la.xz = turn(la.xz, spin[hit]);
    lb.xz = turn(lb.xz, spin[hit]);
    vec3 m = abs(n);
    skin = (m.x > m.y && m.x > m.z ? q.zy : m.y > m.z ? q.xz : q.xy) + float(hit) * 0.37;
  } else {
    skin = n.x != 0.0 ? pos.zy + 7.0 : n.y != 0.0 ? pos.xz : pos.xy + 13.0;
    // What light is left where planes meet and around the plinths.
    if (n.y == 0.0) ao *= 1.0 - 0.36 * exp(-pos.y * (onFoot ? 7.0 : 1.7));
    if (!onFoot && n.x == 0.0) ao *= 1.0 - 0.34 * exp(-(pos.x + wall) * 1.5);
    if (!onFoot && n.z == 0.0) ao *= 1.0 - 0.34 * exp(-(pos.z + wall) * 1.5);
    if (n.y != 0.0) for (float k = 0.0; k < towers; k++) {
      vec2 c = spread * vec2(1.0 - 2.0 * k, 2.0 * k - 1.0);
      if (!onFoot) ao *= 1.0 - 0.55 * exp(-length(max(abs(pos.xz - c) - BLOCK, 0.0)) * 5.0);
    }
    // Contact shadow under the lowest block of a tower.
    if (onFoot && n.y > 0.0) for (int k = count - int(towers); k < count; k++) {
      vec2 p = abs(turn(pos.xz - pose[k].xz, spin[k]));
      ao *= 1.0 - 0.5 * exp(-max(max(p.x, p.y) - 0.42, 0.0) * 8.0 - max(pose[k].y - 0.5 - foot, 0.0) * 5.0);
    }
  }

  vec3 broad = textureLod(plaster, skin * 0.31, 0.0).rgb;
  vec4 tooth = textureLod(plaster, skin * 1.7, clamp(log2(far * 435.0 / (fov * res.y)) , 0.0, 6.0));
  vec3 side = normalize(abs(n.y) > 0.9 ? cross(n, vec3(0, 0, 1)) : cross(n, vec3(0, 1, 0)));
  vec2 slope = (tooth.ba - 0.5) * grain;
  vec3 bump = normalize(n + side * slope.x + cross(n, side) * slope.y);

  // Each sun arrives as a broad beam, brightest around the towers.
  vec3 c = pos - vec3(0, foot + 1.0, 0);
  float a = max(dot(bump, la), 0.0) * step(0.0, dot(n, la)), b = max(dot(bump, lb), 0.0) * step(0.0, dot(n, lb));
  a *= 1.0 - 0.6 * smoothstep(1.2, 4.6, length(c - dirA * dot(c, dirA)));
  b *= 1.0 - 0.6 * smoothstep(1.2, 4.6, length(c - dirB * dot(c, dirB)));
  if (hit >= 0) {
    vec3 s = q + n * 0.006;
    if (a > 0.0) a *= selfShade(hit, s, la);
    if (b > 0.0) b *= selfShade(hit, s, lb);
  } else {
    // The side sun only grazes the back wall from behind, and the front sun the side wall.
    for (int i = n.x == 0.0 ? 0 : 1; i < (n.z == 0.0 ? 2 : 1); i++) {
      bool front = i == 0;
      float x = shadow(pos, front ? dirA : dirB, front);
      if (front) a *= x; else b *= x;
    }
  }
  vec3 tint = own * (1.0 + ((broad.r - 0.5) * 0.2 + (tooth.g - 0.5) * 0.24) * grain);
  // Light that has already bounced off painted walls comes back more saturated.
  vec3 bounce = own * paint * (0.62 + 0.2 * n.y) * dot(sunA + sunB, vec3(0.16)) * day;
  vec3 light = a * sunlight(sunA, pos.y, night.x) + b * sunlight(sunB, pos.y, night.y);
  vec3 lit = tint * (light + sky * ao * (0.7 + 0.3 * n.y)) + bounce * ao;
  // Gentle shoulder so sunlit planes keep their hue instead of clipping.
  return vec4(lit / (1.0 + max(max(lit.r, lit.g), lit.b) * 0.2), 1.0);
}

/* Does anything that moves during this exposure touch what the pixel sees, directly or as a shadow? */
bool busy(vec3 rd) {
#if !CARVED
  if (quick) return false;
#endif
  vec3 p = vec3(0);
  float t = FAR;
  if (rd.y < 0.0) t = -eye.y / rd.y;
  if (rd.x < 0.0) t = min(t, (-wall - eye.x) / rd.x);
  if (rd.z < 0.0) t = min(t, (-wall - eye.z) / rd.z);
  p = eye + rd * t;
  for (int k = 0; moving && k < count; k++) {
    vec4 d = abs(to[k] - from[k]);
    if (d.y < 0.002 && d.w < 0.003) continue;
    vec3 c = 0.5 * (from[k] + to[k]).xyz;
    float tall = 0.56 + 0.5 * d.y;
    vec2 e = eye.xz - c.xz;
    float near = -dot(e, rd.xz) / dot(rd.xz, rd.xz);
    if (length(e + rd.xz * near) < 0.76 && abs(eye.y + rd.y * near - c.y) < tall + abs(rd.y)) return true;
    if (quick || room < 0.5) continue;
    vec3 a = p + dirA * (c.z - p.z) / dirA.z - c, b = p + dirB * (c.x - p.x) / dirB.x - c;
    if ((abs(a.x) < 0.78 && abs(a.y) < tall) || (abs(b.z) < 0.78 && abs(b.y) < tall)) return true;
  }
  return false;
}

void main() {
  vec2 p = ((gl_FragCoord.xy + jitter) * 2.0 - res) / res.y;
  vec3 f = normalize(look - eye), r = normalize(cross(f, vec3(0, 1, 0))), u = cross(r, f);
  vec3 rd = normalize(f * fov + r * p.x + u * p.y);
  rd += vec3(equal(rd, vec3(0))) * 1e-6;
  // Motion blur is paid for only by the pixels that need it: they look at several moments of the open shutter.
  bool blurs = busy(rd);
  int n = blurs ? moments : 1;
  float start = blurs ? fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + phase) : 0.5;
  o = vec4(0);
  for (int i = 0; i < n; i++) {
    poseAt((float(i) + start) / float(n));
    o += render(rd);
  }
  o /= float(n);
}`;

/** One glyph as a CELL-sized mask that fills its block, or nothing. */
function ambiformMask(ch: string | undefined, face: string): Uint8ClampedArray {
  const S = CELL;
  const out = new Uint8ClampedArray(S * S);
  if (!ch) return out;
  const px = S * 1.5;
  const r = rasterize(ch, face, px, 0);
  let x0 = r.width, x1 = 0, y0 = r.height, y1 = 0;
  const img = new ImageData(r.width, r.height);
  for (let i = 0; i < r.data.length; i++) {
    img.data[i * 4 + 3] = r.data[i];
    if (r.data[i] > 127) { const x = i % r.width, y = (i / r.width) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  }
  if (x1 <= x0 || y1 <= y0) return out;
  const src = document.createElement('canvas');
  src.width = r.width;
  src.height = r.height;
  src.getContext('2d')!.putImageData(img, 0, 0);
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  const room = S * 0.96;
  // Tall enough characters fill the block. A dash or a comma keeps the size it has in the line.
  const tall = y1 - y0 > px * 0.45;
  const k = tall ? room / (y1 - y0) : room / (px * 0.92);
  const w = Math.min(room, (x1 - x0) * k * (tall ? 1.08 : 1));
  const h = (y1 - y0) * k;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, x0, y0, x1 - x0, y1 - y0, (S - w) / 2, (S - h) / 2, w, h);
  const d = ctx.getImageData(0, 0, S, S).data;
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3];
  return out;
}

/** Binomial blur of a square field along one direction: 1 4 6 4 1. */
function ambiformBlur(d: Float32Array, S: number, step: number): Float32Array {
  const out = new Float32Array(S * S);
  const last = S - 1;
  for (let i = 0; i < out.length; i++) {
    const p = step === 1 ? i % S : (i / S) | 0;
    const q = (o: number) => d[i + (clamp(p + o, 0, last) - p) * step];
    out[i] = (q(-2) + q(2) + 4 * (q(-1) + q(1)) + 6 * d[i]) / 16;
  }
  return out;
}

/** Stack two words into one distance field. Characters run down a tower, then on to the next one. */
function ambiformCarve(o: Options) {
  const letters = (s: string) => graphemes(s.replace(/\s/g, '')).slice(0, MAX);
  const a = letters(o.front);
  const b = letters(o.side);
  const long = Math.max(a.length, b.length, 1);
  const towers = long > ROWS ? 2 : 1;
  const rows = Math.ceil(long / towers);
  // Blocks are stored row by row; the shorter word starts over until every block has a character.
  const order = Array.from({ length: rows * towers }, (_, k) => ((k % towers) * rows + ((k / towers) | 0)));
  const S = CELL;
  const n = order.length;
  const data = new Float32Array(S * S * n * 4).fill(1);
  order.forEach((i, k) => {
    // An odd word leaves the last place of the second tower empty.
    const pick = (w: string[]) => (i < long && w.length ? w[i % w.length] : undefined);
    const A = ambiformMask(pick(a), o.font);
    const B = ambiformMask(pick(b), o.font);
    const inked = (m: Uint8ClampedArray) => Array.from({ length: S }, (_, y) => m.subarray(y * S, y * S + S).some((v) => v > 127));
    const ia = inked(A);
    const ib = inked(B);
    // Where one glyph has a gap and the other has ink, nothing would be left standing.
    // Give the empty one a thin spine there, unless the gap is too small to notice.
    const mend = (mask: Uint8ClampedArray, own: boolean[], other: boolean[]) => {
      const m = mask.slice();
      for (let y = 0; y < S; y++) {
        let end = y;
        while (end < S && !own[end] && other[end]) end++;
        if (end - y > S * 0.03) for (let r = Math.max(0, y - 1); r < Math.min(S, end + 1); r++) m.fill(255, r * S + ((S * 0.46) | 0), r * S + ((S * 0.54) | 0));
        y = Math.max(y, end);
      }
      return m;
    };
    [mend(A, ia, ib), mend(B, ib, ia), A, B].forEach((m, c) => {
      const d = distanceField({ data: m, width: S, height: S });
      // A light blur takes the pixel staircase out of slanted strokes without moving their edges.
      const e = ambiformBlur(ambiformBlur(d, S, 1), S, S);
      for (let i = 0; i < S * S; i++) data[(k * S * S + i) * 4 + c] = Math.min(e[i] / S, 1);
    });
  });
  // Half the width of the boldest stroke.
  const thick = -data.reduce((m, v) => Math.min(m, v), 0);
  // Chinese columns run from right to left, Latin ones from left to right.
  return { data, thick, rows, towers, blocks: n, right: !a.length || isCjk(a[0]) };
}

/** A tile of plaster: broad unevenness, fine tooth and the slope of the tooth. */
function ambiformPlaster(seed: number) {
  const S = 256;
  const rnd = stream(seed + 11);
  const layer = (cells: number) => {
    const g = Float32Array.from({ length: cells * cells }, rnd);
    const f = S / cells;
    const out = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const cx = (x / f) | 0, cy = (y / f) | 0;
        const u = smooth(0, 1, x / f - cx), v = smooth(0, 1, y / f - cy);
        const q = (i: number, j: number) => g[((cy + j) % cells) * cells + ((cx + i) % cells)];
        out[y * S + x] = (q(0, 0) * (1 - u) + q(1, 0) * u) * (1 - v) + (q(0, 1) * (1 - u) + q(1, 1) * u) * v;
      }
    }
    return out;
  };
  const [b0, b1, f0, f1] = [6, 15, 64, 128].map(layer);
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const high = (k: number) => f0[k] * 0.6 + f1[k] * 0.4;
      const dx = high(y * S + ((x + 1) % S)) - high(i);
      const dy = high(((y + 1) % S) * S + x) - high(i);
      data.set([(b0[i] * 0.6 + b1[i] * 0.4) * 255, high(i) * 255, clamp(0.5 + dx * 0.6) * 255, clamp(0.5 + dy * 0.6) * 255], i * 4);
    }
  }
  return { data, width: S, height: S, channels: 4 as const };
}

/** When a falling block first touches down, or never if the track has been flattened. */
const landing = (drop: Track) => drop.keys.find((k, i) => i > 0 && k.v <= 0 && drop.keys[i - 1].v > 0)?.t ?? Infinity;

interface Spin { owned: boolean; yaw: number; grabX: number; grabYaw: number; held: boolean; a: Float64Array; v: Float64Array }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const film = new Shutter(g);
  const open = g.program(quadVert, ambiformFrag(false));
  const carved = g.program(quadVert, ambiformFrag(true));
  const rad = Math.PI / 180;
  const quarter = Math.PI / 2;
  let glyphs: Tex | null = null;
  let plaster: Tex | null = null;
  let form = { rows: 1, towers: 1, blocks: 1, right: true, thick: 0 };
  const from = new Float32Array(MAX * 4);
  const to = new Float32Array(MAX * 4);
  const turns = new Float32Array(MAX * 4);
  const fill = new Float32Array(MAX * 2);

  /** The part of the picture, in pixels, that the blocks can touch while the shutter is open. */
  const around = (eye: number[], look: number[], fov: number, blocks: number, w: number, h: number) => {
    const f = [0, 1, 2].map((i) => look[i] - eye[i]);
    const far = Math.hypot(f[0], f[1], f[2]);
    const flat = Math.hypot(f[0], f[2]);
    const box = [w, h, 0, 0];
    for (let k = 0; k < blocks; k++) for (const p of [from, to]) for (let c = 0; c < 8; c++) {
      const yaw = p[k * 4 + 3];
      const u = c & 1 ? 0.52 : -0.52;
      const v = c & 4 ? 0.52 : -0.52;
      const x = p[k * 4] + Math.cos(yaw) * u + Math.sin(yaw) * v - eye[0];
      const y = p[k * 4 + 1] + (c & 2 ? 0.51 : -0.51) - eye[1];
      const z = p[k * 4 + 2] - Math.sin(yaw) * u + Math.cos(yaw) * v - eye[2];
      const deep = Math.max(0.1, (x * f[0] + y * f[1] + z * f[2]) / far);
      const px = (((z * f[0] - x * f[2]) / flat) * fov * h) / deep / 2 + w / 2;
      const py = (((y * flat * flat - (x * f[0] + z * f[2]) * f[1]) / flat / far) * fov * h) / deep / 2 + h / 2;
      box[0] = Math.min(box[0], px - 2);
      box[1] = Math.min(box[1], py - 2);
      box[2] = Math.max(box[2], px + 2);
      box[3] = Math.max(box[3], py + 2);
    }
    const [x0, y0] = [clamp(Math.floor(box[0]), 0, w), clamp(Math.floor(box[1]), 0, h)];
    return [x0, y0, clamp(Math.ceil(box[2]), x0, w), clamp(Math.ceil(box[3]), y0, h)];
  };

  const twist = (t: number, row: number) => at(host.score, 'twist', Math.min(t, host.score.hold), row) * rad;
  // Two of the four sides show their word the right way round: 0 and -90 degrees.
  const readable = (yaw: number) => {
    const near = (q: number) => Math.round((yaw - q) / (4 * quarter)) * 4 * quarter + q;
    return Math.abs(near(0) - yaw) <= Math.abs(near(-quarter) - yaw) ? near(0) : near(-quarter);
  };
  // Dragging turns the lowest row; each row above follows the one below, a little late.
  // From the first touch on the visitor's hand replaces the scripted turn.
  const sim = new Sim<Spin>({
    dt: 1 / 240,
    init: () => ({ owned: false, yaw: 0, grabX: 0, grabYaw: 0, held: false, a: new Float64Array(ROWS), v: new Float64Array(ROWS) }),
    clone: (s) => ({ ...s, a: s.a.slice(), v: s.v.slice() }),
    advance(s, t, input: InputTrack) {
      const q = input.at(t);
      if (!s.owned && !q.down) return;
      if (!s.owned) {
        for (let r = 0; r < ROWS; r++) s.a[r] = twist(t, r);
        s.yaw = s.a[0];
        s.owned = true;
      }
      if (q.down && !s.held) { s.grabX = q.x; s.grabYaw = s.yaw; }
      if (q.down) s.yaw = s.grabYaw + (q.x - s.grabX) * Math.PI * 1.6;
      else if (s.held) s.yaw = readable(s.yaw + s.v[0] * 0.12);
      s.held = q.down;
      let lead = s.yaw;
      for (let r = 0; r < ROWS; r++) {
        const stiff = q.down ? 420 : 150;
        const drag = q.down ? 34 : 11;
        s.v[r] += (stiff * (lead - s.a[r]) - drag * s.v[r]) / 240;
        s.a[r] += s.v[r] / 240;
        lead = s.a[r];
      }
    },
  }, host.input);

  return {
    layout(changed) {
      const o = host.opts;
      host.needFont(o.font, o.front + o.side);
      if (['*', 'font', 'front', 'side'].some((k) => changed.has(k))) {
        const c = ambiformCarve(o);
        form = c;
        if (glyphs) g.gl.deleteTexture(glyphs.tex);
        glyphs = g.texture({ data: c.data, width: CELL, height: CELL * c.blocks, channels: 4 });
      }
      if (changed.has('*') || changed.has('seed')) {
        if (plaster) g.gl.deleteTexture(plaster.tex);
        plaster = g.texture(ambiformPlaster(o.seed), { repeat: true, mipmap: true });
        g.gl.texParameteri(g.gl.TEXTURE_2D, g.gl.TEXTURE_MIN_FILTER, g.gl.LINEAR_MIPMAP_NEAREST);
      }
      if (changed.has('score')) sim.forget(0);
      return form.rows;
    },
    onInput: (t) => sim.forget(t),
    draw({ t, clock, still, quality }) {
      const { opts: o, score: s, width, height } = host;
      const { rows, towers, blocks } = form;
      const aspect = width / height;
      const spin = sim.at(Math.max(0, clock));
      const touch = landing(s.tracks.drop);
      const top = FOOT + rows * PITCH;
      const spread = towers > 1 ? SPREAD : 0;
      // Walls come closer on a narrow stage, so that both shadows still fit beside the tower.
      const wall = clamp(0.62 + 0.8 * aspect, 1.15, 1.9) + spread * 1.3;

      const place = (out: Float32Array, m: number, dt: number) => {
        for (let k = 0; k < blocks; k++) {
          const col = k % towers;
          const up = rows - 1 - ((k / towers) | 0); // 0 = lowest row
          const late = up + col * 0.5; // the second tower answers the first
          const high = at(s, 'drop', m, late) * (rows * PITCH + 2.4) + at(s, 'leave', m, rows - 1 - up + col * 0.5) * (rows * PITCH + 2.6);
          // Stone never lands quite square: it rocks straight after the impact.
          const since = m - touch - late * (s.tracks.drop.each ?? 0);
          const askew = (hash(k, o.seed) - 0.5) * 0.3 * (since < 0 ? 1 : Math.exp(-since * 9) * Math.cos(since * 21));
          const yaw = (spin.owned ? spin.a[up] + spin.v[up] * dt : twist(m, late)) + askew;
          const x = spread * (col ? -1 : 1) * (form.right ? 1 : -1);
          out.set([x, FOOT + 0.5 + up * PITCH + high, -x, yaw], k * 4);
        }
      };

      const sun = at(s, 'sun', t);
      const night = top + 1.6 - sun * (top + 2.6);
      const el = o.sun * (0.25 + 0.75 * sun) * rad;

      const view = (m: number) => {
        const yaw = at(s, 'orbit', m) * rad;
        const pitch = at(s, 'rise', m);
        const thud = Array.from({ length: rows }, (_, r) => m - touch - r * (s.tracks.drop.each ?? 0))
          .reduce((sum, q) => sum + (q > 0 ? Math.exp(-q * 15) * Math.sin(q * 80) : 0), 0);
        // Fit the towers, and beside a corner view both shadows too.
        const fov = 3.4;
        const wide = smooth(0.3, 0.62, Math.abs(yaw));
        const tower = (0.5 + spread) * Math.cos(yaw) + (0.5 + spread) * Math.abs(Math.sin(yaw));
        const shadow = 0.78 * (wall * Math.SQRT1_2 + (0.36 + spread + 0.5) * Math.SQRT1_2) + 0.1;
        const tall = (top + 0.46) / 2;
        const front = tower * 1.12 + (o.room ? 0.4 : 0); // the word and some of its shadow
        const need = Math.max(tall, (front + (Math.max(front, shadow) - front) * wide + 0.06) / aspect);
        const dist = ((need * fov) / o.zoom) * at(s, 'dolly', m) + 0.5 + spread;
        const mid = top / 2 - 0.04;
        const cp = Math.cos(pitch);
        // Once the word has turned, only the back wall repeats it: frame the pair, let the other wall go.
        const aside = !o.room ? 0 : smooth(15 * rad, -7 * rad, yaw) * clamp(need * aspect - tower - 0.2, 0, 0.36);
        return {
          fov, yaw,
          look: [aside, mid + thud * 0.018, 0],
          eye: [aside + Math.sin(yaw) * cp * dist, mid + Math.sin(pitch) * dist, Math.cos(yaw) * cp * dist],
        };
      };
      // How far a face plate holds back from its outline: not there at an angle, complete when it faces the camera.
      const shy = (facing: number) => (facing < 0.84 ? 1 : form.thick * (1 - smooth(0.84, 0.97, facing)));
      const scale = (c: readonly number[], k: number) => [c[0] * k, c[1] * k, c[2] * k];
      const samples = still ? 8 : quality > 0.8 ? 2 : 1;
      const exposure = o.shutter / 360 / 24;
      const slide = Math.min(at(s, 'slide', t), 0.74 + 0.6 * aspect) + spread * 1.2; // stay inside a narrow picture
      // A turned tower shows the side wall the back of its front word: that shadow walks out of the picture.
      const turned = clamp(-Math.sin(spin.owned ? spin.a[0] : twist(t, 0)));
      const dir = (az: number) => [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
      let pass = 0;
      // Even with a closed shutter the passes average edges, hence the hair's breadth.
      film.expose(t, samples > 1 ? Math.max(o.shutter, 1e-6) : 0, samples, (m) => {
        pass++;
        const cam = view(m);
        const half = exposure / samples / 2;
        place(from, m - half, m - half - t);
        place(to, m + half, m + half - t);
        let moving = false;
        for (let k = 0; k < blocks; k++) {
          const [a, b] = [from[k * 4 + 3], to[k * 4 + 3]];
          moving ||= Math.abs(b - a) > 0.003 || Math.abs(to[k * 4 + 1] - from[k * 4 + 1]) > 0.002;
          turns.set([Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b)], k * 4);
          const yaw = (a + b) / 2 - cam.yaw;
          fill[k * 2] = shy(Math.cos(yaw));
          fill[k * 2 + 1] = shy(-Math.sin(yaw));
        }
        const uniforms = {
          glyphs: glyphs!, plaster: plaster!, res: [g.canvas.width, g.canvas.height],
          jitter: samples > 1 ? [((pass * 0.754877) % 1) - 0.5, ((pass * 0.56984) % 1) - 0.5] : [0, 0],
          phase: (pass * 0.618034 + t * 60 * 0.381966) % 1, count: blocks, moments: still || quality > 0.8 ? 2 : 1, quick: still ? 0 : 1, moving: moving ? 1 : 0,
          room: o.room ? 1 : 0, soft: o.soft, grain: o.grain, wall, foot: FOOT, spread: spread * (form.right ? 1 : -1), towers, day: sun,
          from, to, turns, fill, eye: cam.eye, look: cam.look, fov: cam.fov,
          night: [night, night - 0.5, 1 + 0.2 * rows],
          paint: linear(o.paint).slice(0, 3), stone: linear(o.stone).slice(0, 3), dirA: dir(-Math.atan(slide / wall)), dirB: dir(quarter + Math.atan((slide + 4.5 * turned) / wall)),
          sunA: scale(linear(o.sunA), 1.4), sunB: scale(linear(o.sunB), 1.25),
          sky: scale([1, 0.86, 0.95], 0.03 + 0.19 * sun),
        };
        const w = g.canvas.width;
        const h = g.canvas.height;
        const [x0, y0, x1, y1] = around(cam.eye, cam.look, cam.fov, blocks, w, h);
        const paint = (x: number, y: number, wide: number, tall: number) => { if (wide > 0 && tall > 0) { g.gl.scissor(x, y, wide, tall); g.draw(); } };
        g.gl.enable(g.gl.SCISSOR_TEST);
        carved.use(uniforms);
        paint(x0, y0, x1 - x0, y1 - y0);
        if (o.room) {
          open.use(uniforms);
          paint(0, 0, x0, h);
          paint(x1, 0, w - x1, h);
          paint(x0, 0, x1 - x0, y0);
          paint(x0, y1, x1 - x0, h - y1);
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
  poster: 0.285,
  ratio: 0.625,
  interactive: 'press',
  settle: 2.2,
  say: (o) => `${o.front}，${o.side}`,
});
