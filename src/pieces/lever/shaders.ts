import { glslKit } from '../../core';

/** The picture is drawn in tiles, each with the cheapest program that still knows everything to be seen there. */
export const leverVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 tile;
out vec2 uv;
void main() {
  uv = mix(tile.xy, tile.zw, corner);
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * One picture, traced: a slab, a nut with a turned collar, a tapered lever with a round end. For the lever and for its
 * shadow every pixel knows between which angles it is covered, so a blow is one clean smear and not a row of copies.
 * `rich` 0: bare plate. 1: words, shadows and edges too. 2: the lever as well, 3: and the nut.
 */
export const leverFrag = (rich: 0 | 1 | 2 | 3) => `#version 300 es
#define RICH ${rich}
precision highp float;
in vec2 uv;
out vec4 o;
uniform vec3 eye, camF, camR, camU;
uniform float px;                  // size of a pixel on the plate
uniform vec2 pixel;                // the same in clip space
uniform vec4 plate;                // middle, half size
uniform vec2 slab;                 // radius of the corners, thickness
uniform float bare;                // 1: nothing around the plate
uniform float size;                // of nut, collar and lever
uniform vec4 turnA, turnB;         // the angle at the beginning and the end of each quarter of the exposure
uniform vec4 lean;                 // least and greatest of them, tip radius, base radius
uniform vec3 lamp;                 // where it hangs
uniform float day, dusk, off;      // light of the lamp, what the eye makes out without it, 1 = out of service
uniform sampler2D sheet;
uniform vec4 page;                 // corner, 1 / size
uniform vec3 paint, ink, ground, steel, mark;
uniform float ring;                // width of the red part
uniform vec2 hem;                  // width of the broken edge, of a pixel of the page
uniform vec4 beam;                 // colour of the ring round the nut, 1: the keyboard is here
uniform vec2 halo;                 // radius of that ring, half its width
uniform vec2 shadeFrom, shadeTo;   // the lever's shadow lies between these, no wider than reach
uniform float reach;
uniform int shots, looks;          // looks across the width of the lever, looks per pixel at the nut
${glslKit}
const float HEX = 0.172, TALL = 0.092, COLLAR = 0.118, TOP = 0.205, FOOT = 0.15;
float grit(float x) { float i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); return mix(fract(sin(i * 12.9898) * 43758.5453), fract(sin((i + 1.0) * 12.9898) * 43758.5453), f); }

/** A light with straight edges somewhere far away: middle, long side, half sizes, how soft its edge looks. */
float box(vec3 r, vec3 c, vec3 u, vec2 h, float soft) {
  float z = dot(r, c);
  vec2 q = abs(vec2(dot(r, u), dot(r, cross(c, u)))) / max(z, 0.05) - h;
  return step(0.0, z) * smoothstep(soft, -soft, q.x) * smoothstep(soft, -soft, q.y);
}
/** How far a ray passes from the lever. x: distance to its surface, y: along the ray, z: along the lever. */
vec3 pass(vec3 p, vec3 l, vec3 axis) {
  vec3 foot = vec3(0.0, 0.0, FOOT * size), w = p - foot;
  float b = dot(l, axis), d = dot(l, w), e = dot(axis, w), end = 1.0 - lean.z;
  float s = clamp((e - b * d) / max(1.0 - b * b, 0.0001), 0.0, end);
  float t = max(dot(foot + axis * s - p, l), 0.0);
  s = clamp(dot(p + l * t - foot, axis), 0.0, end);
  t = max(dot(foot + axis * s - p, l), 0.0);
  return vec3(length(p + l * t - foot - axis * s) - mix(lean.w, lean.z, s / end), t, s);
}
/**
 * Between which angles the lever covers a ray. x: the middle, y: half the width, z: what the filter is worth as an
 * angle, w: how much is left near the round end. The filter is \`least\` wide and grows with the way by \`wide\`.
 */
vec4 sweep(vec3 p, vec3 l, float wide, float least, out vec4 tail) {
  vec3 foot = vec3(0.0, 0.0, FOOT * size), w = p - foot, m = cross(l, w);
  float mm = max(length(m.xz), 0.00001), a = atan(m.x < 0.0 ? m.z : -m.z, abs(m.x) + 0.000001), now = clamp(a, lean.x, lean.y);
  vec3 axis = vec3(sin(now), 0.0, cos(now));
  float b = dot(l, axis), nn = max(1.0 - b * b, 0.0001), n = sqrt(nn), end = 1.0 - lean.z;
  float s = (dot(axis, w) - b * dot(l, w)) / nn, sc = clamp(s, 0.0, end);
  float t = max(dot(foot + axis * sc - p, l), 0.0), blur = t * wide + least, over = abs(s - sc) * n;
  float r = mix(lean.w, lean.z, sc / end), half_ = sqrt(max(r * r - over * over, blur * blur * 0.25));
  tail = vec4(over, r, blur, mm / n);
  /* a light that shines almost along the lever: the way across is an arc, not a line */
  float x = half_ * n / mm, arc = 1.0 / sqrt(1.0 - min(x * x, 0.9));
  return vec4(a, x < 1.0 ? asin(clamp(x, 0.0, 1.0)) : x * 1.5708, blur * n / mm * arc, clamp(0.5 + (r - over) / blur, 0.0, 1.0));
}
/** Share of the exposure the lever spends between two angles, seen through a filter that wide. */
float spent(float from, float to, float filter_) {
  vec4 w = max(abs(turnB - turnA), vec4(max(filter_, 0.00001))), c = (turnA + turnB) * 0.5;
  return dot(clamp((min(vec4(to), c + w * 0.5) - max(vec4(from), c - w * 0.5)) / w, 0.0, 1.0), vec4(0.25));
}
/** What the lever keeps from a point: \`wide\` is how large the light looks from there. */
float veil(vec3 p, vec3 l, float wide, vec3 axis) {
  vec3 a = pass(p, l, axis);
  float soft = a.y * wide + px * 0.7, r = mix(lean.w, lean.z, a.z);
  return smoothstep(soft, -soft, a.x) * min(1.0, r * 1.3 / soft) * smoothstep(0.0, 0.05, a.y);
}
/** The lever's shadow on the plate, 0..1. In flight the parts it only touches with its round end hardly count. */
float shadow(vec3 p, vec3 l) {
  float all = 0.0;
  if (shots < 2) all = veil(p, l, 0.013, vec3(sin(lean.x), 0.0, cos(lean.x)));
  else {
    vec4 tail = vec4(0.0), a = sweep(p, l, 0.026, px * 1.4, tail), g = ((turnA + turnB) * 0.5 - a.x) * tail.w, still = vec4(0.0);
    still = smoothstep(vec4(1.0), vec4(0.0), (sqrt(g * g + tail.x * tail.x) - tail.y) / tail.z + 0.5) * min(1.0, tail.y * 2.6 / tail.z);
    float fast = smoothstep(0.3, 1.6, (lean.y - lean.x) / max(a.z, 0.00001));
    all = mix(dot(still, vec4(0.25)), spent(a.x - a.y, a.x + a.y, a.z) * a.w, fast);
  }
  return all;
}
/** The same for nut and collar, seen from the plate. */
float stub(vec3 p, vec3 l, float wide) {
  vec2 m = l.xy / max(l.z, 0.02);
  float mm = max(dot(m, m), 0.0001), k = -dot(p.xy, m) / mm;
  float a = clamp(k, 0.0, max(TALL * size - p.z, 0.0)), b = clamp(k, 0.0, max(TOP * size - p.z, 0.0));
  float da = length(p.xy + m * a) - HEX * 1.06 * size, db = length(p.xy + m * b) - COLLAR * size;
  float sa = 0.004 + a * wide * 1.4 + px, sb = 0.004 + b * wide * 1.4 + px;
  return max(smoothstep(sa, -sa, da), smoothstep(sb, -sb, db));
}
float slabEdge(vec2 p) { vec2 q = abs(p - plate.xy) - plate.zw + slab.x; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - slab.x; }
/** The lamp at a point: direction, and how much is left at that distance. */
vec4 fromLamp(vec3 p) { vec3 l = lamp - p; float d = dot(l, l), far = dot(lamp, lamp); return vec4(l * inversesqrt(d), far / d); }

/** The studio as metal sees it. */
vec3 studio(vec3 r, float rough) {
  float s = 0.02 + rough, all = 0.0;
  if (day > 0.004 || off > 0.5) {
    vec3 c = normalize(lamp);
    float key = box(r, c, normalize(vec3(c.z, 0.0, -c.x)), vec2(0.42, 0.30), s);
    float flagL = box(r, vec3(-0.8209, 0.5017, 0.2736), vec3(0.0, 0.0, 1.0), vec2(1.2, 0.50), s * 1.4);
    float flagR = box(r, vec3(0.9109, 0.3356, 0.2397), vec3(0.0, 0.0, 1.0), vec2(1.2, 0.40), s * 1.4);
    float self = box(r, vec3(0.0499, -0.7990, 0.5993), vec3(1.0, 0.0, 0.0), vec2(0.13, 3.0), s * 1.6);
    float lit = mix(mix(0.34, 1.05, smoothstep(-0.1, 0.75, r.z)), 0.025, max(max(flagL, flagR), self * 0.85)) + key * 2.6;
    float plain = mix(0.16, 0.62, smoothstep(-0.2, 0.9, r.z)) * (1.0 - 0.6 * max(flagL, flagR));
    all = mix(lit * day, plain, off);
  }
  /* at night two thin tubes behind it, low, and a weak one above */
  if (dusk > 0.004 && off < 0.5) {
    float tube = box(r, vec3(-0.8474, 0.4533, 0.2759), vec3(0.0, 0.0, 1.0), vec2(1.3, 0.10 + 0.24 * bare), s * 0.9);
    float other = box(r, vec3(0.8334, 0.4361, 0.3392), vec3(0.0, 0.0, 1.0), vec2(0.9, 0.035 + 0.05 * bare), s * 0.8);
    float above = box(r, vec3(0.0, 0.7507, 0.6606), vec3(1.0, 0.0, 0.0), vec2(1.5, 0.035), s);
    all += (tube * 2.2 + other + above * 0.5 + 0.006) * dusk;
  }
  return vec3(all);
}
/** Paint without its details: what a reflection shows. */
vec3 paintFar(vec3 p) {
  vec4 l = fromLamp(p);
  float d = length(p.xy);
  float open_ = smoothstep(HEX * size * 0.9, HEX * size * 2.6, d);
  float gone = smoothstep(0.0, 0.04, slabEdge(p.xy)) * (1.0 - bare);
  return mix(paint, ground, gone) * mix(day * l.w * max(l.z, 0.0) * 1.06 + 0.012 * dusk, 0.42, off) * (0.35 + 0.65 * open_);
}
vec3 mirror(vec3 p, vec3 r, float rough, out vec3 up) {
  vec3 down = vec3(0.0);
  up = studio(r, rough);
  if (r.z < 0.12) down = paintFar(vec3(p.xy + r.xy * min(p.z / max(-r.z, 0.04), 2.5), 0.0));
  return mix(up, down, smoothstep(0.06 + rough * 0.5, -0.06 - rough * 0.5, r.z));
}

/** Top of the plate. */
vec3 face(vec3 p, vec3 v, float edge) {
  vec4 l = fromLamp(p);
  float key = l.w * l.z, hidden = 1.0, ao = 1.0, near_ = dot(p.xy, p.xy), pale = dot(paint, vec3(0.3, 0.6, 0.1));
#if RICH > 0
  /* the shadow of the lever lies between two points: look for it only there */
  vec2 way = shadeTo - shadeFrom, w = p.xy - shadeFrom;
  vec2 far_ = w - way * clamp(dot(w, way) / max(dot(way, way), 0.0001), 0.0, 1.0);
  bool lamp_ = day > 0.004 && off < 0.5;
  if (lamp_ && dot(far_, far_) < reach * reach) hidden -= shadow(p, l.xyz);
  if (near_ < 0.13 * size * size) {
    float d = max(sqrt(near_) - HEX * size * 1.02, 0.0);
    if (lamp_) hidden = min(hidden, 1.0 - stub(p, l.xyz, 0.013));
    ao -= 0.55 * exp(-d / (0.055 * size));
  }
#endif
  /* day: the lamp, and the white room around it; night: only what comes from behind, across the plate */
  vec2 at = (p.xy - plate.xy) / plate.zw;
  float sky = 0.17 * ao, dim = (0.004 + 0.020 * smoothstep(-0.7, 1.1, at.y - at.x * 0.4)) * (1.0 + 0.7 * bare) * dusk * ao;
  float have = mix((key * 1.08 * hidden + sky) * day + dim, 0.40 * ao * (0.75 + 0.25 * hidden), off);
#if RICH > 0
  vec2 q = (p.xy - page.xy) * page.zw;
  bool printed = q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0;
  vec3 words = printed ? textureLod(sheet, q, 0.0).xyz : vec3(9.0);
#endif
  /* out of service: struck through by the engraver, no lamp, no shadow */
  if (off > 0.5) {
    float line_ = abs(fract((p.x + p.y) * 0.7071 / (hem.y * 5.0)) - 0.5) * 5.0 * hem.y - hem.y * 0.55;
    float struck = clamp(0.5 - line_ / px, 0.0, 1.0) * smoothstep(halo.x + halo.y, halo.x + halo.y + hem.y * 2.0, sqrt(near_));
#if RICH > 0
    struck *= smoothstep(hem.y * 2.0, hem.y * 3.0, min(words.x, min(words.y, words.z)));
#endif
    have *= 1.0 - 0.45 * struck;
  }
  vec3 col = paint * have + 0.010 * (day * hidden + dusk * 0.5) * (1.0 - off);

#if RICH > 0
  /* a ring of light let into the plate; dark, only its joints show */
  float from_ = abs(sqrt(near_) - halo.x) - halo.y;
  if (from_ < px * 2.0) {
    float in_ = clamp(0.5 - from_ / px, 0.0, 1.0);
    col = mix(col, beam.rgb * (0.86 + 0.14 * hidden), in_ * beam.a);
  }
  if (printed) {
    float deep = 0.016, blunt = 1.0 / (px * 1.1);
    vec3 wall = paint * have * 0.42;
    vec2 seen = v.xy / v.z * deep;
    if (min(words.x, words.y) < px) {
      vec3 bed = clamp(0.5 - textureLod(sheet, q + seen * page.zw, 0.0).xyz * blunt, 0.0, 1.0);
      vec3 lit = clamp(0.5 - textureLod(sheet, q + (seen + l.xy / l.z * deep) * page.zw, 0.0).xyz / (px * 1.6 + deep * 0.12), 0.0, 1.0);
      /* ON is filled with ink: it exists only in the light */
      vec3 filled = ink * (key * hidden * mix(0.55, 1.0, lit.x) + sky * 0.8) * day + ink * dim * 0.5;
      filled = mix(filled, mix(paint * have * 0.72, ink * 0.8, day), off);
      col = mix(col, mix(wall, filled, bed.x), clamp(0.5 - words.x * blunt, 0.0, 1.0));
      /* OFF is only milled: bare metal. It shows what it sees, and at night that is the tube behind the plate */
      float brush_ = 0.86 + 0.28 * grit(p.y * 210.0 + 3.0) * smoothstep(0.012, 0.004, px);
      float glint = (0.52 + 0.22 * smoothstep(-1.0, 0.2, p.x) - 0.10 * at.y) * dusk * brush_;
      vec3 metal = vec3(mix(0.70, 0.78, pale * day)) * (glint + (paint * 0.90 + mix(0.09, 0.02, pale)) * (key * hidden * mix(0.78, 1.0, lit.y) * 0.80 + sky) * day * mix(1.0, brush_, 0.4));
      metal = mix(metal, mix(ink * 0.8, paint * have * 0.72, day), off);
      col = mix(col, mix(wall, metal, bed.y), clamp(0.5 - words.y * blunt, 0.0, 1.0));
    }
    /* the label is printed: it stays readable whatever the lamp does */
    vec3 said = mix(ink * (key * hidden + sky) * day, vec3(0.42), dusk);
    col = mix(col, mix(said, ink * 0.42 + 0.06, off), clamp(0.5 - words.z / px, 0.0, 1.0));
  }
  /* the edge is broken by a hair */
  if (edge > -0.12 - hem.y * 6.0) {
    float rim = smoothstep(-hem.x - px * 0.7, -hem.x + px * 0.7, edge);
    vec2 to = abs(at.x) > abs(at.y) ? vec2(sign(at.x + 0.0001), 0.0) : vec2(0.0, sign(at.y + 0.0001));
    float side = max(dot(normalize(vec3(to, 0.9)), l.xyz), 0.0);
    col = mix(col, paint * mix(day * (0.12 + 0.80 * side * side) + dusk * (0.05 + 0.10 * max(to.y, 0.0) + 0.05 * max(-to.x, 0.0)), 0.30 + 0.1 * to.y, off), rim * 0.9);
  }
#endif
  return col;
}

#if RICH > 0
/** Beside the plate: its flank, or the ground under it. */
vec4 beyond(vec3 e, vec3 d, float t0) {
  vec3 p = e + d * t0;
  float t = t0, hit = 0.0, best = 9.0;
  for (int i = 0; i < 14; i++) {
    p = e + d * t;
    if (p.z < -slab.y) break;
    float s = slabEdge(p.xy);
    best = min(best, s);
    if (s < px * 0.3) { hit = 1.0; break; }
    t += max(s / max(length(d.xy), 0.05), px * 0.5);
  }
  vec3 col;
  if (hit > 0.5) {
    vec2 g = vec2(slabEdge(p.xy + vec2(0.002, 0.0)) - slabEdge(p.xy - vec2(0.002, 0.0)), slabEdge(p.xy + vec2(0.0, 0.002)) - slabEdge(p.xy - vec2(0.0, 0.002)));
    vec3 n = vec3(normalize(g + 0.00001), 0.0), r = reflect(d, n);
    float h = clamp(-p.z / slab.y, 0.0, 1.0);
    vec4 l = fromLamp(p);
    col = paint * mix(day * (max(dot(n, l.xyz), 0.0) * l.w * 0.8 + 0.16 + 0.10 * h) + dusk * 0.004, 0.24, off);
    col *= 1.0 - 0.9 * smoothstep(0.80, 1.0, h);
  } else {
    float tg = (-slab.y - 0.03 - e.z) / min(d.z, -0.001);
    p = e + d * tg;
    vec4 l = fromLamp(p);
    /* the shadow of the slab: how deep under its edge the way to the lamp runs */
    vec2 at = p.xy + l.xy / l.z * (slab.y + 0.03);
    float s = slabEdge(at), under = slabEdge(p.xy);
    float sh = smoothstep(0.012, -0.012, s), ao = 1.0 - 0.75 * exp(-max(under, 0.0) / 0.05) - 0.18 * exp(-max(under, 0.0) / 0.25);
    /* it stands on a recess: the dark line under it */
    col = ground * (0.08 + 0.92 * smoothstep(0.0, 0.028, under)) * mix(day * (l.w * l.z * 0.88 * (1.0 - sh) + 0.19 * ao) + dusk * 0.004 * ao, 0.44 * ao, off);
  }
  return vec4(col, hit);
}

#endif
#if RICH > 2
/** Nut and collar as a distance. y: 0 nut, 1 collar, 2 the dark inside. */
vec2 parts(vec3 p) {
  p /= size;
  const float c = 0.9511, s = 0.3090;                          // a nut is never square to the plate's edge
  vec2 h = abs(vec2(c * p.x - s * p.y, s * p.x + c * p.y));
  float hex = max(h.x * 0.866025 + h.y * 0.5, h.y) - HEX * 0.93, r = length(p.xy);
  float nut = max(max(hex, max(p.z - TALL, -p.z)), (r + (p.z - TALL) * 1.75 - HEX * 0.985) * 0.4961);
  float groove = 0.006 * smoothstep(0.010, 0.004, abs(p.z - 0.128));
  float tube = max(r - COLLAR + groove, p.z - TOP);
  tube = max(tube, (r - COLLAR + (p.z - TOP) + 0.014) * 0.7071);
  float hole = max(0.074 + 0.55 * max(p.z - TOP + 0.03, 0.0) - r, TOP - 0.07 - p.z);
  float ring_ = max(tube, hole);
  return vec2(min(nut, ring_) * size, nut < ring_ ? 0.0 : (hole > tube - 0.004 ? 2.0 : 1.0));
}
vec4 stubSeen(vec3 e, vec3 d, vec3 axis, out float dist) {
  dist = 99.0;
  vec3 mid = vec3(0.0, 0.0, 0.10 * size) - e;
  float b = dot(mid, d), rr = 0.225 * size;
  vec4 c = vec4(0.0);
  float q = rr * rr - dot(mid, mid) + b * b;
  float stop_ = -e.z / d.z;
  if (q > 0.0 && b - sqrt(q) < stop_) {
    float t = b - sqrt(q), best = 9.0, at = t;
    vec2 m = vec2(9.0);
    for (int i = 0; i < 26; i++) {
      m = parts(e + d * t);
      if (m.x < best) { best = m.x; at = t; }
      if (m.x < px * 0.12 || t > min(stop_, b + sqrt(q))) break;
      t += m.x;
    }
    float a = best > px * 0.12 ? clamp(1.0 - (best - px * 0.12) / (px * 0.9), 0.0, 1.0) : 1.0;
    if (a > 0.0) {
      vec3 p = e + d * at, k = vec3(1.0, -1.0, 0.0);
      float w = max(px * 0.5, 0.0012);
      vec3 n = normalize(k.xyy * parts(p + k.xyy * w).x + k.yyx * parts(p + k.yyx * w).x + k.yxy * parts(p + k.yxy * w).x + k.xxx * parts(p + k.xxx * w).x);
      float who = parts(p).y, r = length(p.xy) / size;
      /* turned faces: fine rings, so light spreads across them */
      vec3 out_ = normalize(vec3(p.xy, 0.0001));
      float flat_ = smoothstep(0.7, 0.95, n.z), fine = smoothstep(0.0022, 0.0008, px);
      n = normalize(n + out_ * (grit(r * 300.0) - 0.5) * 0.16 * flat_ * fine);
      vec4 l = fromLamp(p);
      float hide = veil(p + n * 0.01, l.xyz, 0.013, axis), ao = mix(0.25, 1.0, smoothstep(-0.02, 0.07, p.z / size + max(n.z, 0.0)));
      vec3 v = -d, rf = reflect(d, n);
      vec3 room_ = vec3(0.0), col = mirror(p, rf, 0.10 + 0.12 * flat_, room_) * ao;
      if (who < 0.5) col *= mix(1.0, 1.0 - 0.75 * smoothstep(0.10, 0.03, abs(r - COLLAR)), flat_);
      float direct = max(dot(n, l.xyz), 0.0) * l.w * (1.0 - hide);
      col = steel * (col * (0.55 + 0.30 * (1.0 - hide)) + direct * 0.20 * day);
            /* rings catch a light only where they run square to it: two bright wedges that stand still */
      vec3 hv = normalize(l.xyz + v), night = normalize(normalize(vec3(-0.75, 0.62, 0.28)) + v), t_ = vec3(-out_.y, out_.x, 0.0);
      float wa = dot(hv, t_) / 0.16, wb = dot(night, t_) / 0.13;
      col += steel * flat_ * step(who, 1.5) * (exp(-wa * wa) * 0.75 * day * (1.0 - hide) * (1.0 - off) + exp(-wb * wb) * 0.30 * dusk);
      if (who > 1.5) col *= 0.03;
      c = vec4(col, 1.0) * a;
      dist = at;
    }
  }
  return c;
}
#endif
#if RICH > 1
vec3 leverSeen(vec3 e, vec3 d, vec3 axis, out float dist) {
  vec3 a = pass(e, d, axis), foot = vec3(0.0, 0.0, FOOT * size), c = vec3(0.0);
  float end = 1.0 - lean.z;
  {
    /* the cone with its round end */
    float ra = lean.w, rb = lean.z, rr = ra - rb, m0 = end * end;
    vec3 ba = axis * end, oa = e - foot, ob = oa - ba;
    float m1 = dot(ba, oa), m2 = dot(ba, d), m3 = dot(d, oa), m5 = dot(oa, oa), m6 = dot(ob, d), m7 = dot(ob, ob);
    float d2 = m0 - rr * rr, k2 = d2 - m2 * m2, k1 = d2 * m3 - m1 * m2 + m2 * rr * ra, k0 = d2 * m5 - m1 * m1 + m1 * rr * ra * 2.0 - m0 * ra * ra;
    float t = a.y, h = k1 * k1 - k0 * k2;
    vec3 n = normalize(e + d * a.y - foot - axis * a.z);
    float s = a.z, side = 0.0;
    if (h > 0.0) {
      float tt = (-sqrt(h) - k1) / k2, y = m1 - ra * rr + tt * m2;
      if (y > 0.0 && y < d2) { side = 1.0; t = tt; n = normalize(d2 * (oa + tt * d) - ba * y); }
    }
    float h2 = m6 * m6 - m7 + rb * rb;
    vec3 tip = foot + ba;
    if (h2 > 0.0 && side < 0.5) {
      float tt = -m6 - sqrt(h2);
      vec3 q = e + d * tt;
      t = tt; n = normalize(q - tip);
    }
    vec3 p = e + d * t;
    s = dot(p - foot, axis) / (end + rb);
    /* lathe marks run round it */
    float fine = smoothstep(0.0022, 0.0008, px);
    /* At its very edge a round bar shows the whole room in a hair's breadth: stop half a pixel before. */
    vec3 front = normalize(-d + axis * dot(d, axis)), aside = cross(axis, front), girth = normalize(n - axis * dot(n, axis));
    float most = 1.0 - 0.75 * px / mix(ra, rb, clamp(s, 0.0, 1.0)), sn = clamp(dot(girth, aside), -most, most);
    girth = aside * sn + front * sqrt(1.0 - sn * sn);
    n = normalize(n + axis * (grit(s * 260.0) - 0.5) * 0.030 * fine);
    vec3 r = reflect(d, n);
    float up = 1.0 - max(dot(-d, n), 0.0), fr = up * up * up * up * up;
    float base = smoothstep(-0.02, 0.12, p.z / size - TOP);
    /* Turned marks run round it, so they scatter along it: the lights of the room stretch into lines from end to end. */
    vec3 across = reflect(d, girth);
    across = normalize(across - axis * dot(across, axis) + axis * 0.42);
    vec4 l = fromLamp(p);
    /* the lamp itself is such a line too, thin and hard */
    vec3 hv = l.xyz - d, line = normalize(hv - axis * dot(hv, axis));
    float key = max(dot(n, l.xyz), 0.0) * l.w, hot = dot(girth, line);
    hot = exp((hot - 1.0) * 260.0) * day * (1.0 - off);
    vec3 room_ = vec3(0.0), seen = mirror(p, r, 0.06, room_), look = mix(seen, (studio(across, 0.03 + px * 6.0) * mix(0.55, 1.0, smoothstep(0.1, 0.9, s)) + hot * 1.5) * (1.0 - 0.5 * max(dot(n, axis), 0.0)), 0.88), metal = look * mix(steel, vec3(1.0), fr) * (0.06 + 0.94 * base);
    /* the red end: lacquer over steel */
    float w = px * 0.9, from = 1.0 - ring;
    float red = smoothstep(from - w, from + w, s) * step(0.001, ring);
    vec3 coat = mark * mix(1.0, 0.66, min(mark.g, mark.b)) * mix((key * key * 0.52 + key * 0.24 + 0.05 + 0.10 * n.z) * day + 0.010 * dusk, 0.35 + 0.25 * n.z, off) + room_ * (0.032 + 0.9 * fr);
    float seam = smoothstep(0.004 + w, w * 0.5, abs(s - from)) * step(0.001, ring);
    c = mix(mix(metal, coat, red), metal * 0.12, seam * 0.8);
    dist = t;
  }
  return c;
}
#endif
/** sRGB by three roots: exact to a third of a step, and much cheaper than a power for every pixel. */
vec3 roots(vec3 c) { vec3 a = sqrt(max(c, 0.0)), b = sqrt(a), d = sqrt(b); return max(min(c * 12.92, 1.0), 0.0) * step(c, vec3(0.0031308)) + (0.585122381 * a + 0.783140355 * b - 0.368262736 * d) * step(0.0031308, c); }
vec3 shoulder(vec3 c) { return mix(c, 0.80 + 0.20 * (1.0 - exp(-(c - 0.80) / 0.20)), step(0.80, c)); }

void main() {
  vec2 at = uv * 2.0 - 1.0;
  vec3 d0 = normalize(camF + camR * at.x + camU * at.y);
  float t0 = -eye.z / min(d0.z, -0.001);
  vec3 p0 = eye + d0 * t0;
  vec4 back = vec4(0.0, 0.0, 0.0, 1.0);
#if RICH == 0
  back.rgb = face(p0, -d0, -9.0);
#else
  float edge = slabEdge(p0.xy), on_ = clamp(0.5 - edge / px, 0.0, 1.0);
  if (on_ > 0.0) back.rgb = face(p0, -d0, edge);
  if (bare > 0.5) back = vec4(back.rgb, 1.0) * on_;
  else if (on_ < 1.0) back.rgb = mix(beyond(eye, d0, t0).rgb, back.rgb, on_);

#endif

#if RICH > 1
  vec3 mid = vec3(0.0, 0.0, 0.1 * size) - eye;
  float round_ = length(mid - d0 * dot(mid, d0)) - 0.235 * size, any_ = 0.0;
  vec4 tail = vec4(0.0), turn = vec4(lean.x, 0.0, 0.0, 0.0);
  if (shots < 2) any_ = clamp(0.5 - pass(eye, d0, vec3(sin(lean.x), 0.0, cos(lean.x))).x / px, 0.0, 1.0);
  else {
    turn = sweep(eye, d0, 0.0, px, tail);
    any_ = spent(turn.x - turn.y, turn.x + turn.y, turn.z) * turn.w;
  }
  if (any_ > 0.0 || round_ < px * 2.0) {
    float ta = 99.0, tb = 99.0, sa = 0.0, sb = 0.0, wa = 0.0, wb = 0.0;
    vec4 A = vec4(0.0), B = vec4(0.0);
    /* from one side of the lever to the other, each part as long as it was in front of this pixel */
    for (int i = 0; i < 8; i++) {
      if (i >= shots) break;
      float a = turn.x + turn.y * ((float(i) * 2.0) / float(shots) - 1.0), b = a + turn.y * 2.0 / float(shots);
      float w = shots < 2 ? any_ : spent(a, b, turn.z) * turn.w;
      if (w > 0.0005) {
        a = clamp((a + b) * 0.5, lean.x, lean.y);
        A += vec4(leverSeen(eye, d0, vec3(sin(a), 0.0, cos(a)), ta), 1.0) * w;
        sa += ta; wa += 1.0;
      }
    }
#if RICH > 2
    if (round_ < px * 2.0) {
      vec3 m = vec3(sin(lean.x), 0.0, cos(lean.x));
      for (int i = 0; i < 4; i++) {
        if (i >= looks) break;
        vec2 j = looks > 1 ? vec2(fract((float(i) + 0.5) * 0.7548777), fract((float(i) + 0.5) * 0.5698403)) - 0.5 : vec2(0.0);
        vec4 c = stubSeen(eye, normalize(camF + camR * (at.x + j.x * pixel.x) + camU * (at.y + j.y * pixel.y)), m, tb);
        B += c;
        if (c.a > 0.0) { sb += tb; wb += 1.0; }
      }
      B /= float(looks);
    }
#endif
    bool front = sa / max(wa, 1.0) < sb / max(wb, 1.0) || wb < 0.5;
    vec4 sum = front ? A + B * (1.0 - A.a) : B + A * (1.0 - B.a);
    back = sum + back * (1.0 - sum.a);
  }
#endif
  vec3 c = back.a > 0.0 ? back.rgb / back.a : vec3(0.0);
  o = vec4((roots(shoulder(c)) + dither(gl_FragCoord.xy)) * back.a, back.a);
}`;
