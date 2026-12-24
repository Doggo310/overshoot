import {
  GL, InputTrack, Shutter, Sim, at, clamp, color, curves, define, distanceField, font, glslKit, graphemes, hash,
  linear, mix, num, pick, quadVert, rasterize, smooth, stream, text,
  type Host, type Renderer, type Score, type Tex, type Values, type CommonOptions,
} from '../../core';

/**
 * Ambiform: a row of blocks that reads one word from the front and another from the side.
 *
 * Every block is the intersection of two glyphs, one pushed through it along z and one along x.
 * The intersection is ray-marched from distance fields, so any two words in any font work.
 * A block can also be squeezed flat: then only the first glyph is left, a sheet that is a line when seen from its edge.
 * That is how the piece arrives and leaves: four lines on white paper whose shadows already spell the word.
 */
const params = {
  front: text('LESS', '正面的字', { max: 10, hint: '最多十個字' }),
  side: text('MORE', '側面的字', { max: 10, hint: '最多十個字；較短的詞，缺的位置立一片薄板，轉過去才是字' }),
  font: font('800 "Avenir Next Condensed", "Arial Narrow", "Roboto Condensed", sans-serif-condensed, "Helvetica Neue", Arial, "PingFang TC", "Microsoft JhengHei", sans-serif'),
  layout: pick('auto', '排列', { auto: '自動', row: '橫排', column: '直排' }, { hint: '自動＝挑字最大的分行方式' }),
  metal: color('#0a0a0a', '正面的顏色', { hint: '第一個詞的面' }),
  cut: color('#f0240a', '側面的顏色', { hint: '第二個詞的面，轉動時才露出來' }),
  ground: color('#f1f1ef', '無縫背景', { clear: true, hint: '和網頁同色時，字就站在頁面上；透明時只留下字和影子' }),
  finish: num(0.4, '噴砂粗細', { min: 0, max: 1, hint: '表面顆粒與柔光的散開程度' }),
  key: num(-0.6, '主光位置', { min: -1, max: 1, hint: '第一個詞的光從哪一側來，影子倒向另一側' }),
  shade: num(1.25, '影子長度', { min: 0.2, max: 3, unit: '字高' }),
  height: num(1, '鏡頭高度', { min: 0.2, max: 3, unit: '×', hint: '越高，地面的影子越完整' }),
  gap: num(0.05, '字距', { min: 0.02, max: 0.4, hint: '以字高為單位；轉動時會自己讓開' }),
  zoom: num(1, '取景', { min: 0.5, max: 2.4, unit: '×', hint: '1 時字已經切出畫面；小於 0.8 看得到全字' }),
  shutter: num(180, '快門角度', { min: 0, max: 360, step: 10, unit: '°', hint: '動態模糊的長度，0＝關閉' }),
};
type Options = Values<typeof params> & CommonOptions;

const MAX = 10;
const CELL = [288, 216]; // distance-field pixels per block, across and up
const FINE = 2; // glyphs are measured at twice that size, or curves come out lumpy
const TALL = 1.06; // block heights covered by one cell; the ink itself is exactly 1 high
const WIDE = (TALL * CELL[0]) / CELL[1];
const BLADE = 0.04; // thickness of the plate that stands in for a missing character
const SHEET = 0.013; // half the thickness of a block squeezed flat
const FOV = 16; // one over the tangent of half the vertical angle: a 200 mm lens, so type stays type

function score(_: Options, units: number): Score {
  const n = Math.max(1, units);
  const each = Math.min(0.17, 0.8 / Math.max(1, n - 1));
  const span = each * (n - 1);
  const open = 0.42; // the first sheet swings round
  const read = open + 0.95 + span; // the first word stands
  const go = read + 1.15; // the first block starts to turn and to grow
  const mid = go + 0.72;
  const lock = mid + 0.78;
  const done = lock + 0.8 + span;
  const out = done + 1.4;
  const end = out + 1.25 + span;
  return {
    tracks: {
      turn: { label: '轉身', unit: '°', each, keys: [{ t: 0, v: -90, e: [0.4, 0, 1, 1] }, { t: open, v: -84, e: [0.55, 0, 0.18, 1] }, { t: open + 0.62, v: 4, e: curves.swing }, { t: open + 0.95, v: 0, e: 'linear' }, { t: go, v: -1, e: [0.7, 0, 0.35, 0.94] }, { t: mid, v: -38, e: 'linear' }, { t: lock, v: -50, e: [0.55, 0.1, 0.2, 1] }, { t: lock + 0.5, v: -94, e: curves.swing }, { t: lock + 0.8, v: -89.5, e: 'linear' }, { t: out, v: -90 }] },
      depth: { label: '厚度', each, keys: [{ t: go - 0.1, v: 0, e: [0.6, 0, 0.2, 1] }, { t: mid, v: 1, e: 'linear' }, { t: out, v: 1, e: [0.62, 0, 0.3, 1] }, { t: out + 0.9, v: 0 }] },
      sun: { label: '主光方位', unit: '°', keys: [{ t: 0, v: 90, e: [0.3, 0.2, 0.3, 1] }, { t: read, v: 44, e: 'linear' }, { t: go, v: 38, e: curves.swing }, { t: mid, v: 26, e: [0.45, 0, 0.55, 1] }, { t: lock, v: -24, e: curves.swing }, { t: done, v: -40, e: 'linear' }, { t: out, v: -50, e: [0.6, 0, 0.25, 1] }, { t: end, v: 90 }] },
      cast: { label: '影子長度', unit: '×', keys: [{ t: 0, v: 0.42, e: curves.swing }, { t: read, v: 1, e: 'linear' }, { t: lock, v: 1, e: curves.swing }, { t: done, v: 0.62, e: 'linear' }, { t: out, v: 0.7, e: curves.swing }, { t: end, v: 0.42 }] },
      orbit: { label: '鏡頭繞行', unit: '°', keys: [{ t: 0, v: 0, e: curves.swing }, { t: read, v: 5, e: 'linear' }, { t: go, v: 3, e: curves.swing }, { t: mid, v: 5, e: 'linear' }, { t: lock, v: -1, e: curves.swing }, { t: done, v: -0.5, e: 'linear' }, { t: out, v: -2.5, e: curves.swing }, { t: end, v: 0 }] },
      rise: { label: '鏡頭高度', keys: [{ t: 0, v: 0.95, e: [0.5, 0, 0.2, 1] }, { t: read, v: 0.3, e: 'linear' }, { t: go, v: 0.25, e: curves.swing }, { t: mid, v: 0.32, e: 'linear' }, { t: lock, v: 0.36, e: curves.swing }, { t: done, v: 0.17, e: 'linear' }, { t: out, v: 0.13, e: [0.6, 0, 0.2, 1] }, { t: end, v: 0.95 }] },
      dolly: { label: '鏡頭遠近', unit: '×', keys: [{ t: 0, v: 1.12, e: curves.swing }, { t: read, v: 1.02, e: 'linear' }, { t: go, v: 0.98, e: curves.swing }, { t: mid, v: 0.86, e: 'linear' }, { t: lock, v: 0.8, e: curves.swing }, { t: done, v: 1.04, e: 'linear' }, { t: out, v: 0.99, e: [0.5, 0, 0.3, 1] }, { t: end, v: 1.12 }] },
      // 0 = first word, 0.5 = half turned, 1 = second word, 2 = back to the first
      frame: { label: '取景換詞', keys: [{ t: go, v: 0, e: curves.swing }, { t: mid, v: 0.5, e: 'linear' }, { t: lock, v: 0.5, e: curves.swing }, { t: done, v: 1, e: 'linear' }, { t: out, v: 1, e: [0.5, 0, 0.3, 1] }, { t: end, v: 2 }] },
    },
    marks: [{ t: open, label: '薄板轉正' }, { t: read, label: '第一個詞' }, { t: go, label: '長出厚度' }, { t: lock, label: '第二次轉' }, { t: done, label: '第二個詞' }],
    hold: out,
    end,
  };
}

/**
 * Two versions of one shader, drawn in this order. 'floor' is the paper with its shadows; they are soft, so a small picture is enough.
 * 'solid' marches through the blocks and looks the paper up in that picture.
 */
const ambiformFrag = (kind: 'floor' | 'solid') => `#version 300 es
precision highp float;
#define SOLID ${+(kind === 'solid')}
#define MAX ${MAX}
in vec2 uv;
out vec4 o;
uniform sampler2D glyphs;  // distances in block heights. r, g: what is carved; b, a: the two glyphs as drawn
uniform sampler2D blast;   // r: broad unevenness, g: fine grain, b, a: slope of the grain
uniform sampler2D paper;   // the floor, drawn before
uniform vec2 res, jitter;
uniform int count;
uniform bool quick;        // playing
uniform float finish;
uniform vec4 pose[MAX];    // x, y, z of the centre; how much of the second face the camera sees
uniform vec4 body[MAX];    // half width, half depth, how far the front and side faces hold back from their outlines
uniform vec3 spin[MAX];    // cosine and sine of the turn; how many times the depth is squeezed
uniform vec3 eye, ahead;   // the camera looks level; the picture is shifted instead of tilted, so uprights stay upright
uniform float fov, shift;
uniform vec3 metal, cut;
uniform vec4 ground;       // premultiplied; alpha 0 leaves only the shadows
uniform vec3 room;         // the light the studio itself gives back
uniform vec3 sun;          // towards the light that throws the shadows
uniform vec3 boxC, boxU, boxV, boxW; // the soft box in front: centre, two axes, the way it shines
uniform vec2 boxH;
${glslKit}
const vec2 CELL = vec2(${WIDE.toFixed(4)}, ${TALL.toFixed(4)});
const float PLATE = 0.09;  // thickness of a filled-in face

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
vec4 glyph(int k, vec2 p) { return textureLod(glyphs, vec2(0.5 + p.x / CELL.x, (float(k) + 0.5 - p.y / CELL.y) / float(count)), 0.0); }
vec2 carve(vec2 hold) { return vec2(max(A.r, A.b - 4.0 * hold.x), max(B.g, B.a - 4.0 * hold.y)); }
float field(int k, vec3 p, vec4 pace) {
  vec4 b = body[k];
  vec3 h = vec3(b.x, 0.5, b.y);
  vec3 q = clamp(p, -h, h);
  A = glyph(k, q.xy);
  B = glyph(k, vec2(-q.z * spin[k].z, q.y));
  // The solid stays a hair behind the plates.
  vec2 c = carve(b.zw), cap = q.zx - b.yx;
  float d = max(max(c.x, c.y), max(cap.x, cap.y) + 0.003);
  leap = max(A.r * pace.x, B.g * pace.y);
  // A word that faces the camera fills in flush with the front plane, so its strokes read without steps.
  vec2 face = vec2(A.b, B.a) + b.zw, deep = -PLATE - cap;
  d = min(d, min(max(face.x, max(deep.x, cap.x)), max(face.y, max(deep.y, cap.y))));
  leap = min(leap, min(max(face.x * pace.x, deep.x * pace.w), max(face.y * pace.y, deep.y * pace.z)));
  vec3 a = abs(p) - h - 0.001;
  return max(d, max(a.x, max(a.y, a.z)));
}
vec4 paceOf(vec3 d, float squeeze) { return 0.96 / max(vec4(length(d.xy), length(vec2(d.z * squeeze, d.y)), abs(d.x), abs(d.z)), 0.02); }
/* Where a ray is inside a box around the origin. Empty when x > y. */
vec2 inside(vec3 ro, vec3 rd, vec3 h) {
  vec3 i = 1.0 / rd, a = (-h - ro) * i, b = (h - ro) * i;
  vec3 lo = min(a, b), hi = max(a, b);
  return vec2(max(max(lo.x, lo.y), lo.z), min(hi.x, min(hi.y, hi.z)));
}
/* How much of a round light in direction l is left at q, behind block k. hard: distance over the width of the half shadow. */
float shadow(int k, vec3 q, vec3 l, float hard, float start, int steps) {
  vec3 h = vec3(body[k].x, 0.5, body[k].y);
  float reach = length(q) + 0.9;
  vec2 s = inside(q, l, h + 0.6 * reach / hard);
  float t = max(s.x, start), lit = 1.0;
  vec4 pace = paceOf(l, spin[k].z);
  for (int i = 0; i < 20; i++) {
    if (t > s.y || i >= steps) break;
    float d = field(k, q + l * t, pace);
    lit = min(lit, 0.5 + 0.5 * hard * d / max(t, 0.1));
    if (lit <= 0.0) return 0.0;
    t += max(max(leap, d * 0.9), 0.03);
  }
  return lit * lit * (3.0 - 2.0 * lit);
}

#if !SOLID
/*
 The same for the floor, where a shadow must keep the shape of what throws it: the outlines are measured along
 the whole way through the block, and the width of the half shadow grows with the distance.
*/
float thrown(int k, vec3 q, vec3 l, float hard) {
  // Light that slips through a thick block breaks into splinters on the floor. A block closes its gaps, a sheet keeps them.
  float fill = 0.11 * (1.0 - clamp(spin[k].z * 0.4 - 0.4, 0.0, 1.0));
  vec3 b = vec3(body[k].x, 0.5, body[k].y);
  float thick = min(1.0, 1.0 / spin[k].z), m = 0.75 * (length(q) + 0.5) / hard;
  vec2 s = inside(q, l, b + m * vec3(1.0, 1.0, thick));
  s.x = max(s.x, 0.02);
  if (s.x >= s.y) return 1.0;
  float steps = quick ? 8.0 : 16.0, least = 1.0;
  for (int i = 0; i < 16; i++) {
    if (float(i) >= steps || least < -1.0) break;
    float t = mix(s.x, s.y, (float(i) + 0.5) / steps);
    vec3 p = q + l * t, h = clamp(p, -b, b), over = (p - h) * vec3(1.0, 1.0, thick);
    A = glyph(k, h.xy);
    B = glyph(k, vec2(-h.z * spin[k].z, h.y));
    vec2 c = carve(body[k].zw), face = vec2(A.b, B.a) + 4.0 * body[k].zw, cap = PLATE - b.zx + abs(h.zx);
    float d = min(max(c.x, c.y), min(cap.x > 0.0 ? face.x : 1.0, cap.y > 0.0 ? face.y : 1.0));
    least = min(least, max(d - fill, length(over)) * hard / max(t, 0.12));
  }
  return smoothstep(-1.0, 1.0, least);
}
/* White paper: the colour of the page, less what the blocks keep from it. */
vec4 floorAt(vec3 rd) {
  if (rd.y > -1e-4) return ground;
  float t = -eye.y / rd.y;
  vec3 p = eye + rd * t;
  float lit = 1.0, near = 1.0, blush = 0.0;
  for (int k = 0; k < count; k++) {
    vec3 e = p - pose[k].xyz, l = sun;
    e.xz = turn(e.xz, spin[k].xy);
    l.xz = turn(l.xz, spin[k].xy);
    vec3 h = vec3(body[k].x, 0.5, body[k].y);
    if (lit > 0.0) lit = min(lit, thrown(k, e, l, mix(5.0, 12.0, clamp(spin[k].z * 0.4 - 0.4, 0.0, 1.0)))); // one light: where two shadows meet it gets no darker. A sheet throws a drawing, a block throws a mass.
    if (-e.y > 0.8) continue; // a block that stands on another one
    float gone = length(max(abs(e.xz) - h.xz, 0.0));
    if (gone > 0.9) continue;
    float foot = max(field(k, vec3(e.x, -0.485, e.z), vec4(1.0)), gone);
    float hem = max(field(k, vec3(e.x, -0.36, e.z), vec4(1.0)), gone);
    near *= (1.0 - 0.7 * exp(-max(foot, 0.0) * 34.0)) * (1.0 - 0.3 * min(1.0, body[k].y * 6.0) * exp(-max(hem, 0.0) * 7.0));
    blush += pose[k].w * exp(-gone * 5.0) * smoothstep(-0.1, 0.2, p.z);
  }
  // Far from what throws it a shadow fills up with the light of the room.
  float far = length(p.xz - vec2(clamp(p.x, pose[0].x, pose[count - 1].x), 0.0));
  float left = (1.0 - (1.0 - lit) * mix(0.66, 0.34, smoothstep(0.0, 2.4, far))) * near;
  vec3 c = left * mix(vec3(1.0), 0.72 + 0.28 * cut / max(max(cut.r, cut.g), max(cut.b, 0.05)), clamp(blush, 0.0, 1.0) * 0.32);
  return ground.a > 0.0 ? vec4(ground.rgb * c, 1.0) : vec4(0.0, 0.0, 0.0, 1.0 - left);
}
#else
/* Slope of one glyph's outline: wide enough a step to ride over the pixels it was drawn with. */
vec2 slope(int k, vec2 p, vec4 which, float half_) {
  vec2 e = vec2(0.013, 0.0), h = vec2(half_, 0.5);
  float x = dot(glyph(k, clamp(p + e.xy, -h, h)) - glyph(k, clamp(p - e.xy, -h, h)), which);
  float y = dot(glyph(k, clamp(p + e.yx, -h, h)) - glyph(k, clamp(p - e.yx, -h, h)), which);
  // At the very edge of the block the outline runs straight along it.
  if (h.x - abs(p.x) < 0.012 && abs(p.x) > abs(p.y) * h.x) x = p.x > 0.0 ? 1.0 : -1.0, y = 0.0;
  else if (h.y - abs(p.y) < 0.012) x = 0.0, y = p.y > 0.0 ? 1.0 : -1.0;
  return normalize(vec2(x, y) + vec2(1e-6, 0.0));
}
/*
 Which tool made the surface at q? The faces of the first word and everything the second one cut have the first colour,
 the faces of the second word and everything the first one cut have the second.
 Normals come from that tool alone, so edges are knife sharp but for a thin chamfer around the faces.
*/
vec3 surface(int k, vec3 q, float px, out float dye, out float chamfer) {
  field(k, q, vec4(1.0));
  vec4 b = body[k];
  float squeeze = spin[k].z;
  vec2 c = carve(b.zw), cap = q.zx * vec2(q.z < 0.0 ? -1.0 : 1.0, q.x < 0.0 ? -1.0 : 1.0) - b.yx, face = vec2(A.b, B.a) + b.zw;
  float solid = max(max(c.x, c.y), max(cap.x, cap.y) + 0.003);
  float pa = max(face.x, max(-PLATE - cap.x, cap.x)), pb = max(face.y, max(-PLATE - cap.y, cap.y));
  bool plateA = pa < solid && pa <= pb, plateB = !plateA && pb < solid;
  // How far outside each outline. A filled-in face that lies on metal which is there anyway has no edge of its own.
  bool lies = solid < 0.007;
  vec2 out_ = vec2(plateA ? (lies ? min(face.x, c.x) : face.x) : c.x, plateB ? (lies ? min(face.y, c.y) : face.y) : c.y);
  if (plateA) out_.y = -1.0;
  if (plateB) out_.x = -1.0;
  // Four candidates: front cap, side cap, wall of the front glyph, wall of the side glyph. The nearest one is the surface.
  float capA = plateB ? -1.0 : cap.x + (plateA ? 0.0 : 0.003), capB = plateA ? -1.0 : cap.y + (plateB ? 0.0 : 0.003);
  float best = max(max(capA, capB), max(out_.x, out_.y));
  float wide = max(0.0055, px * 1.2), some = min(1.0, 0.0055 / px);
  vec3 n;
  // Where a face and a wall share a pixel the face has it, or a thread of the other colour runs along the outline.
  float near = max(out_.x, out_.y) - 0.8 * px;
  if (max(capA, capB) >= near) {
    bool first = capA >= capB;
    float e = first ? -out_.x : -out_.y;
    dye = first ? 0.0 : 1.0;
    n = first ? vec3(0.0, 0.0, q.z < 0.0 ? -1.0 : 1.0) : vec3(q.x < 0.0 ? -1.0 : 1.0, 0.0, 0.0);
    chamfer = first ? 1.0 - smoothstep(0.35 * wide, wide, e) : (1.0 - smoothstep(0.35 * wide, wide, e / squeeze)) * min(1.0, 2.5 / squeeze);
    // A face that is still filling in must not show its rim.
    if (first ? plateA && b.z > 0.003 : plateB && b.w > 0.003) chamfer = 0.0;
    if (chamfer > 0.0) {
      vec2 s = first ? slope(k, q.xy, plateA ? vec4(0.0, 0.0, 1.0, 0.0) : vec4(1.0, 0.0, 0.0, 0.0), b.x)
        : slope(k, vec2(-q.z * squeeze, q.y), plateB ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(0.0, 1.0, 0.0, 0.0), b.y * squeeze);
      n = normalize(n + chamfer * (first ? vec3(s, 0.0) : vec3(0.0, s.y, -s.x)));
    }
    chamfer *= some;
  } else if (out_.x >= best) {
    dye = 1.0;
    chamfer = 0.0;
    n = vec3(slope(k, q.xy, plateA ? vec4(0.0, 0.0, 1.0, 0.0) : vec4(1.0, 0.0, 0.0, 0.0), b.x), 0.0);
  } else {
    dye = 0.0;
    chamfer = 0.0;
    vec2 s = slope(k, vec2(-q.z * squeeze, q.y), plateB ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(0.0, 1.0, 0.0, 0.0), b.y * squeeze);
    n = normalize(vec3(0.0, s.y, -s.x * squeeze));
  }
  // The back of a filled-in face, seen through the holes of the other glyph.
  if (plateA && -PLATE - cap.x > best) n = vec3(0.0, 0.0, q.z < 0.0 ? 1.0 : -1.0);
  if (plateB && -PLATE - cap.y > best) n = vec3(q.x < 0.0 ? 1.0 : -1.0, 0.0, 0.0);
  return n;
}

/* A blurred step, with the long tail of a rough reflection. */
float ramp(float x) { return x * inversesqrt(1.0 + x * x); }
/* What a reflection as wide as w sees of the soft box, from point p along d. */
float box(vec3 p, vec3 d, float w) {
  float open = -dot(d, boxW);
  if (open < 0.01) return 0.0;
  float t = dot(p - boxC, boxW) / open;
  vec3 q = p + d * t - boxC;
  float s = max(w * t, 0.001), x = dot(q, boxU), y = dot(q, boxV);
  return 0.25 * (ramp((x + boxH.x) / s) - ramp((x - boxH.x) / s)) * (ramp((y + boxH.y) / s) - ramp((y - boxH.y) / s)) * smoothstep(0.01, 0.3, open);
}
/* The studio in a mirror: white paper below and behind, a scrim overhead, darkness behind the camera. */
vec3 around(vec3 d, vec3 pos) {
  d += (pos - vec3(0.0, 0.5, 0.0)) * 0.4; // the walls are near: every face sees another part of them
  float up = smoothstep(0.4, 0.9, d.y), rear = smoothstep(0.2, -0.8, d.z);
  // A tall strip on either side, leaning, for the faces that stand at an angle.
  float strip = smoothstep(-0.35, 0.05, d.z + 0.35 * d.y) * smoothstep(0.75, 0.15, d.z + 0.35 * d.y) * smoothstep(0.4, 0.9, abs(d.x));
  return room * (mix(0.12, 0.6, rear) + 1.1 * strip) + vec3(2.6) * up * dot(room, vec3(0.3, 0.6, 0.1));
}

/* Light on a block. n and q in the block's space, pos and rd in the world's. */
vec3 satin(int k, vec3 q, vec3 n, vec3 pos, vec3 rd, float px, float dye, float chamfer) {
  vec3 m = abs(n);
  vec2 skin = (m.x > m.y && m.x > m.z ? q.zy : m.y > m.z ? q.xz : q.xy) + float(k) * 0.37;
  vec4 tooth = textureLod(blast, skin * 2.2, clamp(log2(px * 563.0), 0.0, 7.0));
  float broad = textureLod(blast, skin * 0.35, 0.0).r - 0.5;
  vec3 side = normalize(m.y > 0.9 ? vec3(1.0, 0.0, 0.0) - n * n.x : cross(n, vec3(0.0, 1.0, 0.0)));
  vec2 tilt = (tooth.ba - 0.5) * (0.04 + 0.3 * finish);
  vec3 N = normalize(n + side * tilt.x + cross(n, side) * tilt.y);
  N.xz = back(N.xz, spin[k].xy);
  vec3 R = reflect(rd, N), l = normalize(boxC - pos), s = sun;
  l.xz = turn(l.xz, spin[k].xy);
  s.xz = turn(s.xz, spin[k].xy);

  // Open air in front of the surface, in this block and towards its neighbours.
  vec3 h = vec3(body[k].x, 0.5, body[k].y), a = q + n * 0.13;
  // On the outer faces of the block nothing of the block itself can be in the way.
  bool outer = dot(step(h - 0.01, abs(q)), step(0.9, m)) > 0.5;
  float ao = outer ? 1.0 : clamp(max(field(k, a, vec4(1.0)), length(max(abs(a) - h, 0.0))) / 0.13, 0.0, 1.0);
  a = pos + N * 0.2;
  float next = 1.0;
  for (int j = 0; j < count; j++) {
    if (j == k || abs(pose[j].x - pose[k].x) + abs(pose[j].y - pose[k].y) > 1.6) continue;
    vec3 e = a - pose[j].xyz;
    e.xz = turn(e.xz, spin[j].xy);
    vec3 b = abs(e) - vec3(body[j].x, 0.5, body[j].y);
    next *= smoothstep(-0.2, 0.2, length(max(b, 0.0)) + min(max(b.x, max(b.y, b.z)), 0.0));
  }
  ao = (0.3 + 0.7 * ao) * (0.35 + 0.65 * next);

  float rough = 0.1 + 0.25 * finish;
  vec3 start = q + n * 0.006;
  float soft = dot(n, l) > 0.0 ? (outer ? 1.0 : shadow(k, start, l, 3.0, 0.02, quick ? 5 : 14)) * (0.4 + 0.6 * next) : 0.0;
  float hard = dot(n, s) > 0.0 ? (outer ? 1.0 : shadow(k, start, s, 6.5, 0.02, quick ? 5 : 14)) * next : 0.0;

  vec3 own = mix(metal, cut, dye);
  // Paint: the room from all sides, more of it from the floor; the soft box; the sun where it reaches.
  vec3 light = room * (0.78 + 0.14 * N.y) * (0.3 + 0.7 * ao);
  light += (box(pos, normalize(R + 2.0 * N), 0.5) * 0.45 + box(pos, R, 0.35) * 0.42) * soft;
  light += max(dot(N, sun), 0.0) * 0.8 * hard;
  vec3 c = own * light * (1.0 + (tooth.g - 0.5) * (0.12 + 0.35 * finish));
  // A clear skin on top: this is what gives black its form.
  float graze = pow(1.0 - clamp(-dot(rd, N), 0.0, 1.0), 5.0);
  float skinF = mix(0.034, 0.17, chamfer) + 0.22 * graze;
  float pale = dot(own, vec3(0.3, 0.6, 0.1));
  vec3 seen = around(R, pos) * ao + box(pos, R, rough * (1.0 + broad * 0.5)) * 1.0 * (0.25 + 0.75 * soft);
  c = c * (1.0 - 0.3 * chamfer) + seen * skinF * mix(vec3(1.0), 0.25 + 0.75 * own / max(max(own.r, own.g), max(own.b, 0.02)), smoothstep(0.02, 0.12, max(own.r, max(own.g, own.b))) * 0.92) * (1.0 - 0.4 * pale);
  float top = max(max(c.r, c.g), c.b), knee = 0.85;
  return top > knee ? c * (knee + (1.0 - knee) * (1.0 - exp((knee - top) / (1.0 - knee)))) / top : c;
}

vec4 solidAt(vec3 rd, vec2 at) {
  float pixel = 1.0 / (fov * res.y) * 2.0, far = 90.0; // width of a pixel at distance one
  float eps = pixel * (quick ? 0.2 : 0.1);
  int hit = -1, brush = -1;
  vec3 q = vec3(0.0), edge = vec3(0.0);
  float cover = 0.0, edgeFar = 0.0;
  for (int k = 0; k < count; k++) {
    vec3 ro = eye - pose[k].xyz, d = rd;
    ro.xz = turn(ro.xz, spin[k].xy);
    d.xz = turn(d.xz, spin[k].xy);
    vec2 s = inside(ro, d, vec3(body[k].x, 0.5, body[k].y) + (quick ? 0.004 : 0.001));
    float t = max(s.x, 0.0), end = min(s.y, far);
    vec4 pace = paceOf(d, spin[k].z);
    for (int i = 0; i < 40; i++) {
      if (t > end) break;
      float e = field(k, ro + d * t, pace);
      if (e < eps * t) { hit = k; far = t; q = ro + d * t; break; }
      // While playing there is one ray to a pixel: a near miss counts for the part of the pixel it would cover.
      float part = 1.0 - e / (pixel * t);
      if (quick && part > cover) { cover = part; brush = k; edge = ro + d * t; edgeFar = t; }
      t += max(leap, quick ? 0.004 : 0.002);
    }
  }
  vec4 c = textureLod(paper, at, 0.0);
  float dye, chamfer;
  bool brushed = brush >= 0 && cover > 0.12 && edgeFar < far - 0.02;
  if (hit >= 0) {
    vec3 n = surface(hit, q, pixel * far, dye, chamfer);
    c = vec4(satin(hit, q, n, eye + rd * far, rd, pixel * far, dye, chamfer), 1.0);
  }
  if (brushed) {
    vec3 n = surface(brush, edge, pixel * edgeFar, dye, chamfer);
    c = mix(c, vec4(satin(brush, edge, n, eye + rd * edgeFar, rd, pixel * edgeFar, dye, chamfer), 1.0), cover);
  }
  return c;
}
#endif

void main() {
  vec2 at = (gl_FragCoord.xy + jitter) / res;
  vec2 p = (at * 2.0 - 1.0) * vec2(res.x / res.y, 1.0);
  vec3 rd = normalize(ahead * fov + vec3(-ahead.z, 0.0, ahead.x) * p.x + vec3(0.0, p.y + shift, 0.0));
  rd += vec3(equal(rd, vec3(0.0))) * 1e-6;
#if SOLID
  o = solidAt(rd, at);
#else
  o = floorAt(rd);
#endif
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
interface Camera { eye: Vec; ahead: Vec; shift: number }

function mount(host: Host<Values<typeof params>>): Renderer {
  const g = new GL(host.canvas());
  const film = new Shutter(g);
  const paper = g.program(quadVert, ambiformFrag('floor'));
  const solid = g.program(quadVert, ambiformFrag('solid'));
  const copy = g.program(quadVert, '#version 300 es\nprecision highp float; in vec2 uv; uniform sampler2D paper; uniform vec2 shift; out vec4 o; void main() { o = texture(paper, uv + shift); }');
  const set = g.target(4, 4, { float: true });
  const rad = Math.PI / 180;
  const quarter = Math.PI / 2;
  let glyphs: Tex | null = null;
  let blast: Tex | null = null;
  let form = { n: 1, thick: 0, wide: [new Float32Array(1), new Float32Array(1)] };
  let rows = [[0]];
  const cuts = new Map<string, AmbiformCut>();
  let face = '';
  const pose = new Float32Array(MAX * 4);
  const spins = new Float32Array(MAX * 3);
  const body = new Float32Array(MAX * 4);
  const yaws = new Float64Array(MAX);
  const depths = new Float64Array(MAX);
  const LEAD = 0.045; // air between two rows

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
        const s = Math.min(aspect / Math.max(...r.map((q) => Math.max(across(q, wide[0]), across(q, wide[1])))), 0.9 / (r.length * (1 + LEAD)));
        if (s > size * 1.08) { size = s; best = r; }
      }
    }
    rows = best;
  };

  /** Set the blocks like type: every row closes up around whatever its blocks show at this moment. */
  const place = (yaw: ArrayLike<number>, depth: ArrayLike<number>, gap: number) => {
    let widest = 0;
    rows.forEach((row, r) => {
      let x = 0;
      for (const k of row) {
        const [c, s] = [Math.abs(Math.cos(yaw[k])), Math.abs(Math.sin(yaw[k]))];
        const d = clamp(depth[k]);
        const [hx, hz] = [form.wide[0][k], mix(SHEET, form.wide[1][k], depth[k])];
        // A sheet swings like a louvre and keeps the room it needs when it is shut. A block pushes its neighbours.
        const half = mix(hx, hx * c + hz * s, d);
        // The nearest corner always stands on the same line, so the word stays flat to the camera.
        pose.set([x + half, 0.5 + (rows.length - 1 - r) * (1 + LEAD), -(hz * c + hx * s), Math.max(0, -Math.sin(yaw[k])) * d], k * 4);
        x += half * 2 + gap;
      }
      x -= gap;
      for (const k of row) pose[k * 4] -= x / 2;
      widest = Math.max(widest, x);
    });
    return widest;
  };

  /** The part of the picture, in pixels, that the blocks can touch. */
  const around = ({ eye, ahead, shift }: Camera, w: number, h: number) => {
    const box = [w, h, 0, 0];
    for (let k = 0; k < form.n; k++) for (let c = 0; c < 8; c++) {
      const [cos, sin] = [spins[k * 3], spins[k * 3 + 1]];
      const u = (c & 1 ? 1 : -1) * (body[k * 4] + 0.01);
      const v = (c & 4 ? 1 : -1) * (body[k * 4 + 1] + 0.01);
      const x = pose[k * 4] + cos * u + sin * v - eye[0];
      const y = pose[k * 4 + 1] + (c & 2 ? 0.51 : -0.51) - eye[1];
      const z = pose[k * 4 + 2] - sin * u + cos * v - eye[2];
      const deep = Math.max(0.1, x * ahead[0] + z * ahead[2]);
      const px = (((z * ahead[0] - x * ahead[2]) / deep) * FOV * h + w) / 2;
      const py = (((y / deep) * FOV - shift) * h + h) / 2;
      box[0] = Math.min(box[0], px - 2);
      box[1] = Math.min(box[1], py - 2);
      box[2] = Math.max(box[2], px + 2);
      box[3] = Math.max(box[3], py + 2);
    }
    const [x0, y0] = [clamp(Math.floor(box[0]), 0, w), clamp(Math.floor(box[1]), 0, h)];
    return [x0, y0, clamp(Math.ceil(box[2]), x0, w), clamp(Math.ceil(box[3]), y0, h)];
  };

  // Heavy things do not start in step: each block is a little early or late.
  const late = (k: number) => (k ? k + (hash(k, host.opts.seed) - 0.5) * 0.9 : 0);
  // Nor do they stand like printed type: a degree this way or that, so every face catches its own light.
  const loose = (k: number) => (hash(k + 3, host.opts.seed) - 0.5) * 1.6;
  const scripted = (t: number, k: number) => (at(host.score, 'turn', t, late(k)) + loose(k)) * rad;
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
      const widest = [0, -quarter / 2, -quarter].map((q) => place(yaws.fill(q), depths.fill(1), o.gap));
      const ground = linear(o.ground);
      // The paper lights the blocks. Coloured paper keeps some white in its light, or the same colour on top of it would go dark.
      const room = ground[3] < 0.5 ? [0.88, 0.88, 0.86] : ground.slice(0, 3).map((v) => mix(v, Math.max(ground[0], ground[1], ground[2]), 0.45));

      // Once a hand has taken over, camera and lights leave the script and follow what the blocks show.
      const free = spin.owned ? smooth(0, 0.8, clock - spin.since) : 0;
      const turned = spin.a.slice(0, n).reduce((q, a) => q + Math.sin(a) ** 2, 0) / n;
      const crew = (track: string, m: number, first: number, second: number) => mix(at(s, track, m), mix(first, second, turned), free);

      const view = (m: number): Camera => {
        const yaw = crew('orbit', m, 3, -3) * rad;
        const shown = 2 * crew('frame', m, 0, 1);
        const across = shown < 1 ? mix(widest[0], widest[1], shown) : shown < 2 ? mix(widest[1], widest[2], shown - 1) : mix(widest[2], widest[0], shown / 2 - 1);
        // At a zoom of 1 the word is larger than the picture: a sliver of the outer letters stays outside.
        const letter = across / Math.max(...rows.map((r) => r.length));
        const need = (Math.max((tall - 0.06) * 1.08, (across - 0.46 * letter) / aspect) / 2 / o.zoom) * crew('dolly', m, 1, 1);
        const dist = need * FOV;
        const high = crew('rise', m, 0.24, 0.24) * o.height;
        const eyeY = dist * high;
        // Where the floor line runs: low enough to be large, high enough to leave room for the shadows.
        const units = tall / need;
        const low = Math.max(Math.min(-0.61, Math.max(-0.86, 1 + 0.08 / need - units)), -units / 2 - 0.06);
        // Tops leave the picture or keep clear of its edge, but never just touch it.
        const lift = smooth(0.8, 0.92, low + units) * Math.max(0, Math.min(-0.51, 1.08 - units) - low);
        const line = low + lift + Math.max(0, high - 0.4) * 0.3;
        const aside = Math.min(0.35 * letter, Math.max(0.15 * letter, need * aspect - across / 2 + 0.12 * letter)) * (shown < 1 ? shown - 1 : shown < 2 ? (1 - shown) * 0.4 : -0.4 - 0.6 * (shown / 2 - 1)); // more is lost of the last letter than of the first, which carries the word
        return { eye: [Math.sin(yaw) * dist + aside, eyeY, Math.cos(yaw) * dist], ahead: [-Math.sin(yaw), 0, -Math.cos(yaw)], shift: (-eyeY * FOV) / dist - line };
      };
      /** Everything that moves, at one moment. */
      const stage = (m: number) => {
        for (let k = 0; k < n; k++) {
          yaws[k] = spin.owned ? spin.a[k] + spin.v[k] * (m - t) : scripted(m, k);
          depths[k] = mix(at(s, 'depth', m, late(k)), 1, free);
        }
        place(yaws, depths, o.gap);
        const cam = view(m);
        // Each block cheats towards the lens when its word faces front, or the outer letters would show their sides.
        for (let k = 0; k < n; k++) yaws[k] += 0.8 * (Math.atan2(cam.eye[0] - pose[k * 4], cam.eye[2])) * Math.cos(2 * yaws[k]) ** 2 * (1 - free);
        place(yaws, depths, o.gap);
        for (let k = 0; k < n; k++) {
          const [c, z] = [Math.cos(yaws[k]), Math.sin(yaws[k])];
          const deep = Math.max(SHEET, mix(SHEET, wide[1][k], depths[k]));
          spins.set([c, z, wide[1][k] / deep], k * 3);
          // A sheet is all first word: the second face lets go as the block is squeezed flat, the first one fills in.
          body.set([wide[0][k], deep, shy(c) * smooth(0, 0.5, depths[k]), Math.max(shy(-z), form.thick * 1.02 * smooth(0.35, 0.05, depths[k]))], k * 4);
        }
        return cam;
      };
      // How far a filled-in face holds back from its outline: not there at an angle, complete when it faces the camera.
      // It starts as a visible line and grows quickly: anything finer would flicker.
      const shy = (facing: number) => (facing < 0.8 ? 1 : form.thick * 0.88 * clamp((0.965 - facing) / 0.165) ** 1.6);

      // Lamps are placed in proportion to the word, as a crew would.
      const size = Math.max(widest[0], widest[2], tall * 1.2) / 2;
      const lamps = (m: number, slope: number) => {
        const way = (crew('sun', m, 40, -40) * o.key) / 0.6;
        const az = way * rad;
        const el = Math.atan(1 / (o.shade * crew('cast', m, 1, 1)));
        const x = (way / 60) * size * 1.4; // the soft box in front travels with the sun behind
        return { sun: [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)], box: ambiformLamp([x, tall * 0.62 - slope * size * 2.4, size * 2.4], [x * 0.6, tall * 0.5, 0], 0.55) };
      };

      // How far the fastest edge travels while the shutter is open decides how many moments it takes to draw it.
      const open = still ? o.shutter : o.shutter * 0.4; // a screen shows more pictures a second than film
      const pace = (q: number, k: number) => scripted(q, k) + at(s, 'depth', q, late(k));
      const hurry = Math.max(...Array.from({ length: n }, (_, k) => (spin.owned ? Math.abs(spin.v[k]) : Math.abs(pace(t + 0.01, k) - pace(t - 0.01, k)) * 50)));
      const samples = still ? (hurry * o.shutter > 180 ? 16 : 8) : quality > 0.8 ? 2 : 1;
      const W = g.canvas.width;
      const H = g.canvas.height;
      const part = still ? 2 : 3; // soft all over, so a small picture is enough
      g.resize(set, Math.ceil(W / part), Math.ceil(H / part));
      let pass = 0;
      // Even with a closed shutter the passes average edges, hence the hair's breadth.
      film.expose(t, samples > 1 ? Math.max(open, 1e-6) : 0, samples, (m, target) => {
        pass++;
        const cam = stage(m);
        const { sun, box } = lamps(m, cam.eye[1] / Math.hypot(cam.eye[0], cam.eye[2]));
        const uniforms = {
          glyphs: glyphs!, blast: blast!, paper: set, res: [W, H],
          jitter: samples > 1 ? [((pass * 0.754877) % 1) - 0.5, ((pass * 0.56984) % 1) - 0.5] : [0, 0],
          count: n, quick: still ? 0 : 1, finish: o.finish, pose, body, spin: spins,
          eye: cam.eye, ahead: cam.ahead, shift: cam.shift, fov: FOV,
          metal: linear(o.metal).slice(0, 3), cut: linear(o.cut).slice(0, 3), ground, room,
          sun, boxC: box.c, boxU: box.u, boxV: box.v, boxW: box.w, boxH: [size * 0.75, size * 1.6],
        };
        const paint = (x: number, y: number, w: number, h: number) => { if (w > 0 && h > 0) { g.gl.scissor(x, y, w, h); g.draw(); } };
        if (still || pass === 1) {
          g.begin(set, null);
          paper.use({ ...uniforms, paper: blast!, res: [set.width, set.height], jitter: [0, 0] });
          g.draw();
          g.begin(target, null);
        }
        const [x0, y0, x1, y1] = around(cam, W, H);
        g.gl.enable(g.gl.SCISSOR_TEST);
        solid.use(uniforms);
        paint(x0, y0, x1 - x0, y1 - y0);
        copy.use({ paper: set, shift: [uniforms.jitter[0] / W, uniforms.jitter[1] / H] });
        paint(0, 0, x0, H);
        paint(x1, 0, W - x1, H);
        paint(x0, 0, x1 - x0, y0);
        paint(x0, y1, x1 - x0, H - y1);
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
