import { glslKit } from '../../core';

/** Most drums one counter can hold: thirteen digits and one drum for the sign. */
export const CARRY_MAX = 14;
/** Drums plus the still discs between and beside them: separators and the unit. */
export const CARRY_DISCS = 20;
/** Widest blur in the picture, as a fraction of its height. */
export const CARRY_BOKEH = 0.05;

/**
 * Turned discs on one axle, ray-traced. Lengths are in drum radii: cylinders of radius 1 round the
 * x axis, the viewer at +z. Almost every pixel meets a drum's skin and is solved in one step; only
 * the slots between the discs are marched.
 *
 * Numerals come from a summed-area table, so the average ink over any rectangle of the drum's skin
 * costs four look-ups. The rectangle is one pixel wide and as tall as the drum turned while the
 * shutter was open: that average IS the motion blur, not an approximation of it.
 */
export const carryFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
#define DRUMS ${CARRY_MAX}
#define DISCS ${CARRY_DISCS}
in vec2 uv;
out vec4 o;                    // linear colour; alpha: 0..0.4 = size of the blur, 1 = nothing there
uniform sampler2D table;       // summed-area table of the numeral strip, mean removed
uniform vec2 strip;            // its size in texels
uniform float mean;            // the ink that was removed
uniform sampler2D sheet;       // engravings on the still discs
uniform vec4 sheetBox;         // left end, length, half height, texels per unit
uniform vec2 res, jitter;
uniform vec3 eye, look, eyeGo, lookGo, top; // *Go: camera travel while this sub-frame is exposed
uniform float shift;           // another noise pattern for every sub-frame
uniform float fov, count, gap, wide, focus, lens;
uniform vec4 discs[DISCS];     // left and right edge, kind (0 plain, 1 digits, 2 engraved, 3 sign), drum
uniform vec4 drums[DRUMS];     // position (turns) at shutter open, turns while open, axial play, 1 = driven
uniform vec4 gears[DISCS];     // slot right of a disc: angle of the higher drum, its blur, 1 = pinion here
uniform vec4 light;            // angle of the softbox round the axle, its strength, where the pool lies, how far it reaches
uniform vec2 doors;            // how tightly the lamp is closed down on the reading line
uniform float bright;          // 0 = black studio, 1 = white studio
uniform vec3 drumTint, inkTint, accentTint, accentInk, groundTint;
${glslKit}
const float PI = 3.14159265;
const float EDGE = 0.011;                    // bevel cut through the coating, down to bare metal
const float SHAFT = 0.52, RING = 0.69, TOOTH = 0.026;
const float PINION = RING * 8.0 / 40.0;      // 40 teeth on the ring, 8 on the pinion
const float MESH = -0.45;                    // where round the drum the pinions sit: just below the reading line
const vec3 METAL = vec3(0.80, 0.81, 0.82);

float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
/* Tool marks: fine rings left by the lathe, fading out where a pixel is wider than they are. */
float turned(float x, float px) {
  float s = 0.0;
  float f = 90.0;
  for (int i = 0; i < 3; i++) {
    float a = 1.0 - smoothstep(0.25, 0.9, px * f);
    if (a > 0.0) {
      float q = x * f + 31.7 * float(i), c = floor(q), w = q - c;
      s += a * (mix(h11(c), h11(c + 1.0), w * w * (3.0 - 2.0 * w)) - 0.5);
    }
    f *= 2.7;
  }
  return s;
}

/* ---- numerals ---- */
float corner(vec2 p) {
  float turn = floor(p.y / strip.y);
  p.y -= turn * strip.y;
  ivec2 i = ivec2(p);
  vec2 f = p - vec2(i);
  ivec2 j = min(i + 1, ivec2(strip));
  float a = mix(texelFetch(table, i, 0).r, texelFetch(table, ivec2(j.x, i.y), 0).r, f.x);
  float b = mix(texelFetch(table, ivec2(i.x, j.y), 0).r, texelFetch(table, j, 0).r, f.x);
  float s = mix(a, b, f.y);
  // The strip closes on itself: every full turn adds the bottom row once.
  if (turn != 0.0) s += turn * mix(texelFetch(table, ivec2(i.x, int(strip.y)), 0).r, texelFetch(table, ivec2(j.x, int(strip.y)), 0).r, f.x);
  return s;
}
/* Average ink between two corners given in texels. */
float inkIn(vec2 a, vec2 b) {
  a.x = clamp(a.x, 0.0, strip.x); b.x = clamp(b.x, 0.0, strip.x);
  if (b.x - a.x < 0.01) return 0.0;
  float s = corner(b) - corner(vec2(a.x, b.y)) - corner(vec2(b.x, a.y)) + corner(a);
  return clamp(s / ((b.x - a.x) * (b.y - a.y)) + mean, 0.0, 1.0);
}

/* ---- studio ---- */
/* What a mirror sees in direction r. All sources are long and lie along the axle, so on the drums they
   become bands: one big softbox with a feathered lower and a hard upper edge, a strip behind the top
   edge, a thin one below, and black in between. s softens round the axle, t along it. */
vec3 studio(vec3 r, float s, float t) {
  float a = atan(r.y, r.z);
  float d = a - light.x;
  float box = smoothstep(-0.95 - s, 0.42, d) * smoothstep(0.55 + s, 0.55 - s, d);
  box *= box * smoothstep(1.15 + t, 0.25, abs(r.x + 0.12));
  float rim = smoothstep(0.13 + s, 0.02, abs(a - 2.62)) * (0.06 / (0.06 + s * 0.5));
  float low = smoothstep(0.14 + s, 0.01, abs(a + 2.2)) * 0.22;
  // A narrow card to the right of the lens: it lives in the bevels only.
  float card = smoothstep(0.62, 0.9, r.x) * smoothstep(-0.9, 0.7, a) * smoothstep(2.4, 1.2, a);
  float dark = box * light.y + rim * 9.0 + low * 3.0 + card * 1.3 + 0.004;
  // White studio: the room itself is the light, and two black flags draw the edges of the metal.
  float flags = 1.0 - 0.9 * smoothstep(0.42 + s, 0.2, abs(a - 1.95)) - 0.85 * smoothstep(0.4 + s, 0.2, abs(a + 1.7));
  float white = flags * mix(0.75, 1.0, smoothstep(-0.6, 0.9, a)) + box * 1.0;
  return vec3(mix(dark, white, bright));
}
/* Light that lands on a matt surface. Barn doors keep it on the reading line. */
float lamp(vec3 n) {
  float a = atan(n.y, n.z);
  float key = max(0.0, cos(a - 0.42)) * exp(-a * a * mix(doors.x, doors.y, bright));
  return (key * 1.12 + 0.012 + 0.05 * bright);
}
/* Every lamp has an end: brightness falls off along the axle. */
float pool(float x) { float d = (x - light.z) / light.w; return mix(1.0 / (1.0 + d * d), 1.0, bright * 0.8); }

/* ---- what is in a slot ---- */
float slotMid;     // centre of the slot this ray went into
float tooth(float phase, float still) { return clamp(cos(phase) * 1.4 - 0.15, -1.0, 1.0) * still; }
int part;          // 0 disc, 1 gear, 2 shaft
float slotAt(vec3 p, vec4 w) {
  float a = p.x - slotMid, r = length(p.yz);
  vec2 q = vec2(gap * 0.5 - abs(a), r - 1.0);
  float d = max(max(q.x, q.y), (q.x + q.y + EDGE) * 0.7071);
  part = 0;
  float e = r - SHAFT;
  if (e < d) { d = e; part = 2; }
  if (w.z > 0.5) {
    float phi = atan(p.y, p.z);
    float ring = max(r - RING - TOOTH * tooth(40.0 * (phi - w.x), w.y), abs(a) - gap * 0.36);
    vec2 c = p.yz - (RING + PINION + 0.012) * vec2(sin(MESH), cos(MESH));
    float turn = 40.0 * (MESH - w.x) - PI;
    float l = length(c);
    float pin = max(l - PINION - 0.8 * TOOTH * tooth(8.0 * (atan(c.x, c.y) - MESH - PI) - turn, w.y), abs(a) - gap * 0.4);
    float m = min(ring * 0.6, pin * 0.5);
    if (m < d) { d = m; part = 1; }
  }
  return d;
}

/* Dyed metal mirrors in its own colour; only a colourless coat has a neutral sheen. */
vec3 spec(vec3 tint) {
  float chroma = max(tint.r, max(tint.g, tint.b)) - min(tint.r, min(tint.g, tint.b));
  return vec3(0.11 * (1.0 - chroma * 0.93)) * (1.0 - 0.7 * bright) + tint * (0.42 - 0.40 * bright);
}

/* A drum's skin: satin anodised metal, turned on a lathe, numerals cut in and filled with paint. */
vec3 skin(vec3 p, vec3 rd, vec4 disc, float px) {
  vec3 n = vec3(0, p.yz);
  int k = int(disc.w);
  vec4 d = disc.z == 1.0 || disc.z == 3.0 ? drums[k] : vec4(0);
  bool driven = d.w > 0.5;
  vec3 coat = driven ? accentTint : drumTint;
  vec3 mark = driven ? accentInk : inkTint;
  float lx = p.x - disc.x - d.z, w = disc.y - disc.x;
  float phi = atan(p.y, p.z);
  float slant = px / max(-dot(rd, n), 0.1);
  float ink = 0.0, lip = 0.0;
  if (disc.z == 1.0) {
    // One pixel on the skin, stretched by the slant, plus the turn made while the shutter was open.
    float foot = slant / (2.0 * PI);
    float v = d.x + 0.05 - phi / (2.0 * PI);
    vec2 a = vec2(lx / w - px / w * 0.5, v - foot * 0.5) * strip;
    vec2 b = vec2(lx / w + px / w * 0.5, v + d.y + foot * 0.5) * strip;
    vec2 size = b - a, grow = max(1.0 - size, 0.0) * 0.5;
    ink = inkIn(a - grow, b + grow);
    // Closer than the strip is fine: steepen the edge so that it is one pixel wide again.
    float sharp = 1.0 / clamp(max(size.x, size.y), 0.25, 1.0);
    ink = clamp((ink - 0.5) * sharp + 0.5, 0.0, 1.0);
    // The cut has a depth: its upper wall lies in shadow, its lower lip catches the softbox.
    if (d.y * strip.y < 6.0) {
      vec2 up = vec2(0.0, -0.0075 / (2.0 * PI) * strip.y);
      float above = clamp((inkIn(a - grow + up, b + grow + up) - 0.5) * sharp + 0.5, 0.0, 1.0);
      lip = (ink - above) * smoothstep(0.012, 0.004, slant) * (1.0 - d.y * strip.y / 6.0);
    }
  } else if (disc.z == 3.0) {
    // Sign drum: a bar on every other face, averaged over the same rectangle as the numerals.
    float foot = slant / (2.0 * PI);
    float v = d.x + 0.05 - phi / (2.0 * PI);
    vec2 y = vec2(v - foot * 0.5, v + d.y + foot * 0.5) * 10.0;
    vec2 run = floor(y * 0.5) * 0.16 + clamp(mod(y, 2.0) - 1.42, 0.0, 0.16);
    float x = smoothstep(px, 0.0, abs(lx - w * 0.5) - w * 0.32);
    ink = clamp((run.y - run.x) / (y.y - y.x), 0.0, 1.0) * x;
  } else if (disc.z == 2.0) {
    vec2 at = vec2((p.x - sheetBox.x) / sheetBox.y, 0.5 - phi / sheetBox.z * 0.5);
    if (abs(phi) < sheetBox.z && at.x > 0.0 && at.x < 1.0) {
      float size = slant * sheetBox.w;
      ink = textureLod(sheet, at, max(0.0, log2(size))).r;
      ink = clamp((ink - 0.5) / clamp(size, 0.25, 1.0) + 0.5, 0.0, 1.0);
    }
  }
  float marks = turned(p.x + float(k) * 3.7, px) * (1.0 - ink) * smoothstep(0.05, 0.6, -dot(rd, n));
  // The rings run round the drum, so they scatter light along the axle and leave its edges crisp round it.
  vec3 r = reflect(rd, n);
  r.x += marks * 0.35;
  float fres = pow(1.0 - clamp(-dot(rd, n), 0.0, 1.0), 5.0);
  float fall = pool(p.x);
  vec3 sheen = mix(spec(coat), vec3(0.02 - 0.014 * bright), ink);
  sheen += (1.0 - sheen) * fres * mix(0.85, 0.25, ink) * (1.0 - 0.5 * bright);
  vec3 col = mix(coat, mark, ink) * lamp(n) * (1.0 - max(lip, 0.0) * 0.62);
  col += sheen * studio(r, mix(0.10, 0.3, ink), 0.35) * (1.0 + marks * 0.55);
  col += max(-lip, 0.0) * mix(spec(coat) * 1.4, coat * 0.5, bright);
  return col * fall;
}

vec3 bare(vec3 n, vec3 rd, float rough) {
  vec3 f = METAL + (1.0 - METAL) * pow(1.0 - clamp(-dot(rd, n), 0.0, 1.0), 5.0);
  return f * (studio(reflect(rd, n), rough, 0.6) * 0.8 + lamp(n) * 0.16);
}

vec3 slotShade(vec3 p, vec3 rd, vec4 w, int what, vec4 disc, float px) {
  float r = length(p.yz), a = p.x - slotMid;
  vec3 out1 = vec3(0.0, p.yz / r);
  // Light gets into a slot only as far as the slot is wide.
  float deep = exp(-max(1.0 - r, 0.0) * 0.55 / gap);
  float fall = pool(p.x);
  if (what == 0) {
    vec3 side = vec3(a < 0.0 ? 1.0 : -1.0, 0.0, 0.0);
    float bevel = gap * 0.5 - abs(a) + EDGE;
    if (r > 1.0 - EDGE * 1.02 && bevel > 0.0) return bare(normalize(side + out1), rd, 0.16) * fall;
    vec3 coat = disc.z == 1.0 && drums[int(disc.w)].w > 0.5 ? accentTint : drumTint;
    // A faced flank: rings again, so the light opens into a fan.
    vec3 n = normalize(side + out1 * (turned(r * 1.7, px) * 0.4 + 0.05));
    return (coat * 0.35 + spec(coat) * studio(reflect(rd, n), 0.4, 0.8) * 0.8) * deep * fall * mix(1.0, 0.5, bright);
  }
  vec2 e = vec2(0.0018, -0.0018);
  vec3 n = normalize(e.xyy * slotAt(p + e.xyy, w) + e.yyx * slotAt(p + e.yyx, w) + e.yxy * slotAt(p + e.yxy, w) + e.xxx * slotAt(p + e.xxx, w));
  if (what == 2) return bare(n, rd, 0.2) * deep * 0.7 * fall;
  vec2 c = p.yz - (RING + PINION + 0.012) * vec2(sin(MESH), cos(MESH));
  float l = length(c);
  float root = r > RING + TOOTH ? mix(0.22, 1.0, smoothstep(PINION - TOOTH, PINION + TOOTH, l)) : 0.6;
  return bare(n, rd, 0.14) * root * mix(deep, 1.0, 0.55) * fall;
}

void main() {
  vec2 q = (gl_FragCoord.xy + jitter) * 2.0 - res;
  q /= res.y;
  // Every pixel looks at its own moment of the camera move: fine grain instead of stacked copies of bright edges.
  float when = h21(fract(gl_FragCoord.xy * vec2(0.7548777, 0.5698403) + shift) * 91.7) - 0.5;
  vec3 ro = eye + eyeGo * when;
  vec3 f = normalize(look + lookGo * when - ro), rt = normalize(cross(f, top)), up = cross(rt, f);
  vec3 rd = normalize(f * fov + rt * q.x + up * q.y);
  float cone = 2.0 / res.y / fov;            // width of a pixel at distance 1

  // Skin of the stack
  float A = dot(rd.yz, rd.yz), B = dot(ro.yz, rd.yz), C = dot(ro.yz, ro.yz) - 1.0, H = B * B - A * C;
  if (H <= 0.0) { o = vec4(groundTint, 1.0); return; }
  float t = (-B - sqrt(H)) / A;
  vec3 p = ro + rd * t;

  // Which disc? Past either end of the number the stack goes on, plain and still, out of the picture.
  int last = int(count) - 1;
  vec4 disc = vec4(0.0);
  int slot = -1;
  float half1 = gap * 0.5;
  if (p.x < discs[0].x - half1 || p.x >= discs[last].y + half1) {
    bool before = p.x < discs[0].x;
    float from = before ? discs[0].x - gap : discs[last].y + gap;
    float k = floor(abs(p.x - from + (before ? half1 : -half1)) / (wide + gap));
    disc.x = before ? from - wide - k * (wide + gap) : from + k * (wide + gap);
    disc.y = disc.x + wide;
  } else {
    for (int i = 0; i < DISCS; i++) {
      if (float(i) >= count) break;
      if (p.x < discs[i].y + half1) { disc = discs[i]; slot = i; break; }
    }
  }
  vec3 col;
  if (p.x > disc.x + EDGE && p.x < disc.y - EDGE) col = skin(p, rd, disc, t * cone);
  else {
    // Into the slot. Between two walls there is only this one slot to look at.
    bool right = p.x > (disc.x + disc.y) * 0.5;
    slotMid = right ? disc.y + half1 : disc.x - half1;
    int g = right ? slot : slot - 1;
    vec4 w = slot < 0 || g < 0 ? vec4(0.0) : gears[g];
    float s = t;
    bool hit = false;
    for (int i = 0; i < 48; i++) {
      float d = slotAt(ro + rd * s, w);
      if (d < 0.0007) { hit = true; break; }
      s += d;
      if (s > t + 1.6) break;
    }
    int what = part;
    vec3 h = ro + rd * s;
    if (hit) {
      // The wall may belong to the neighbour.
      if ((h.x > slotMid) == right) { if (slot >= 0) { int m = right ? slot + 1 : slot - 1; disc = m >= 0 && m <= last ? discs[m] : vec4(0.0); } }
      col = slotShade(h, rd, w, what, disc, s * cone);
    } else col = vec3(0.0);
    t = s;
  }
  // Circle of confusion of a real lens, as a share of the picture's height.
  float z = max(t * dot(rd, f), 0.01);
  float blur = lens * abs(z - focus) / z * fov / (4.0 * focus);
  o = vec4(min(col, vec3(24.0)), min(blur / ${CARRY_BOKEH.toFixed(3)}, 1.0) * 0.4);
}`;

/** The lens: gathers each pixel over its own circle of confusion, then rolls the highlights off. */
export const carryLens = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 o;
uniform sampler2D scene;
uniform vec2 res;
uniform float taps, shift, opaque, limb; // limb: blur at the outline of the drums
uniform vec3 groundTint;
const float MAXR = ${CARRY_BOKEH.toFixed(3)};
void main() {
  vec4 c = texelFetch(scene, ivec2(gl_FragCoord.xy), 0);
  float mine = c.a > 0.7 ? limb * res.y : c.a / 0.4 * MAXR * res.y;
  vec3 sum = c.rgb;
  float there = c.a > 0.7 ? 0.0 : 1.0;
  if (mine > 0.8) {
    float n = min(taps, floor(mine * mine) + 5.0);
    float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy + shift * 57.0, vec2(0.06711056, 0.00583715)))) * 6.2831853;
    // Few taps over a large disc: read a coarser copy, so that thin bright edges do not break into dots.
    float level = max(0.0, log2(mine * 1.5 / sqrt(n)));
    vec4 all = vec4(0.0);
    float weight = 0.0;
    for (int i = 0; i < 64; i++) {
      float k = float(i);
      if (k >= n) break;
      float r = sqrt((k + 0.5) / n) * mine, a = k * 2.3999632 + spin;
      vec4 s = textureLod(scene, uv + vec2(cos(a), sin(a)) * r / res, level);
      // Something sharp must not smear into something soft.
      float w = s.a > 0.41 ? 1.0 : 0.12 + smoothstep(r * 0.35, r * 0.75, s.a / 0.4 * MAXR * res.y);
      all += vec4(s.rgb, clamp((1.0 - s.a) / 0.6, 0.0, 1.0)) * w;
      weight += w;
    }
    sum = all.rgb / weight;
    there = all.a / weight;
  }
  if (there < 0.004) { o = opaque > 0.5 ? vec4(groundTint, 1.0) : vec4(0.0); return; }
  // Shoulder: full tone stays what the palette says, only what is brighter is held back.
  float m = max(max(sum.r, sum.g), max(sum.b, 1e-4));
  float k = m < 0.92 ? m : 0.92 + 0.08 * (1.0 - exp(-(m - 0.92) / 0.2));
  sum = mix(sum * k / m, vec3(k), smoothstep(1.2, 9.0, m) * 0.7);
  // With a clear ground the colour is premultiplied already: outside the drums it was black.
  o = vec4(sum, opaque > 0.5 ? 1.0 : max(there, min(k, 1.0)));
}`;
