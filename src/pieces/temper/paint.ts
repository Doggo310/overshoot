import { glslKit } from '../../core';

/* Tiles below repeat once per world unit (the short side of the stage). */
const temperTileKit = `
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p, vec2 cells) {
  p *= cells;
  vec2 i = floor(p), f = fract(p), j = mod(i + 1.0, cells); i = mod(i, cells); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i + cells), h21(vec2(j.x, i.y) + cells), f.x), mix(h21(vec2(i.x, j.y) + cells), h21(j + cells), f.x), f.y);
}
float n(vec2 p, float cells) { return n2(p, vec2(cells)); }
float fbm(vec2 p, float cells) { return n(p, cells) * 0.5 + n(p + 0.37, cells * 2.0) * 0.27 + n(p + 0.71, cells * 4.0) * 0.15 + n(p + 0.13, cells * 8.0) * 0.08; }
`;

/** The skin of hot-rolled steel: slope (xy), tone (z), how loose the scale sits (w). */
export const temperScaleFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;${temperTileKit}
float grit(vec2 p) { return n(p, 420.0) * 0.6 + n(p + 0.4, 210.0) * 0.4; }
/* Old scale came off in places and grew back: thin steps with torn edges, drawn out along the rolling direction. */
float layer(vec2 p) {
  p += 0.010 * vec2(n(p, 47.0), n(p + 0.5, 47.0)) + 0.004 * vec2(n(p, 160.0), n(p + 0.5, 160.0));
  float f = n2(p, vec2(9.0, 17.0)) * 0.5 + n2(p + 0.3, vec2(21.0, 39.0)) * 0.3 + n(p + 0.6, 71.0) * 0.2;
  return smoothstep(0.60, 0.612, f) - 0.8 * smoothstep(0.34, 0.328, f);
}
float high(vec2 p) {
  float pits = smoothstep(0.80, 0.90, n(p, 97.0)) * smoothstep(0.45, 0.60, fbm(p + 0.2, 5.0));
  float roll = n2(p, vec2(3.0, 90.0)) * 0.10 + n2(p + 0.2, vec2(5.0, 260.0)) * 0.07;
  return fbm(p, 3.0) * 0.7 + fbm(p + 0.4, 21.0) * 0.07 + grit(p) * 0.055 + layer(p) * 0.030 - pits * 0.05 + roll;
}
void main() {
  vec2 e = vec2(0.0011, 0.0);
  float c = high(uv);
  vec2 s = vec2(high(uv + e.xy), high(uv + e.yx)) - c;
  float streak = n2(uv, vec2(2.0, 46.0)) * 0.5 + n2(uv + 0.4, vec2(5.0, 190.0)) * 0.5;
  float tone = 0.34 * fbm(uv + 0.83, 4.0) + 0.34 * streak + 0.07 * layer(uv) + 0.32 * grit(uv + 0.7);
  // Scale that has lost its grip: islands with torn edges, each a little different, and a fine crazing.
  vec2 q = uv + 0.012 * vec2(n(uv, 60.0), n(uv + 0.5, 60.0)) + 0.005 * vec2(n(uv, 190.0), n(uv + 0.5, 190.0));
  float f1 = fbm(q + 0.19, 12.0), f2 = fbm(q + 0.67, 29.0);
  float isle = 0.45 * smoothstep(0.50, 0.53, f1) + 0.30 * smoothstep(0.54, 0.57, f2) + 0.18 * smoothstep(0.62, 0.65, f1);
  float craze = smoothstep(0.030, 0.0, abs(n(q, 37.0) - 0.5)) * 0.10;
  float loose = clamp(isle + 0.22 * grit(uv) - craze + 0.10 * (fbm(uv, 90.0) - 0.5), 0.0, 1.0);
  o = vec4(0.5 + s * 3.2, tone, loose);
}`;

/** Steel under the scale: ground once, etched by the oxide. Slope (xy), tone (z), pits with scale rolled into them (w). */
export const temperSteelFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;${temperTileKit}
float high(vec2 p) {
  return n2(p, vec2(9.0, 420.0)) * 0.30 + n2(p + 0.3, vec2(17.0, 260.0)) * 0.20 + n2(p + 0.6, vec2(3.0, 95.0)) * 0.16 + fbm(p, 60.0) * 0.55 + fbm(p + 0.4, 6.0) * 2.4;
}
void main() {
  vec2 e = vec2(0.0011, 0.0);
  float c = high(uv);
  vec2 s = vec2(high(uv + e.xy), high(uv + e.yx)) - c;
  float pit = smoothstep(0.80, 0.90, n(uv, 131.0)) + smoothstep(0.80, 0.90, n(uv + 0.23, 260.0)) * 0.8;
  o = vec4(0.5 + s * 1.6, 0.5 * n2(uv, vec2(7.0, 300.0)) + 0.5 * fbm(uv, 14.0), clamp(pit, 0.0, 1.0) * smoothstep(0.42, 0.62, fbm(uv + 0.5, 6.0)));
}`;

/** The plan along which scale breaks: distance to the nearest crack, number of the flake, and where its neighbour lies. */
export const temperCellFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform highp sampler2D seeds;
uniform vec4 box, cells;               // cells: columns, rows, size of one
${temperTileKit}
vec2 seed(vec2 c) { return texelFetch(seeds, ivec2(clamp(c, vec2(0.0), cells.xy - 1.0)), 0).xy; }
void main() {
  vec2 p = uv * box.zw / cells.z;
  p += (vec2(n(uv * box.zw * 0.5, 11.0 * 2.0), n(uv * box.zw * 0.5 + 0.37, 11.0 * 2.0)) - 0.5) * 0.42;
  p += (vec2(n(uv * box.zw * 0.5, 90.0), n(uv * box.zw * 0.5 + 0.37, 90.0)) - 0.5) * 0.12;
  vec2 c = floor(p), best = c, toBest = vec2(0.0);
  float near = 1e6;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 q = c + vec2(float(x), float(y)), d = q + seed(q) - p;
    float l = dot(d, d);
    if (l < near) { near = l; best = q; toBest = d; }
  }
  float edge = 1e6; vec2 other = vec2(0.0);
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 g = vec2(float(x), float(y)), q = best + g;
    if (x == 0 && y == 0) continue;
    vec2 d = q + seed(q) - p, m = d - toBest;
    float l = dot(0.5 * (toBest + d), m / max(length(m), 1e-4));
    if (l < edge) { edge = l; other = g; }
  }
  o = vec4(edge * cells.z, clamp(best, vec2(0.0), cells.xy - 1.0), (other.x + 2.0) * 5.0 + other.y + 2.0);
}`;

/** The coarse grid of temperatures, drawn through its points with a cubic spline: skin, core, oxide, plate. */
export const temperFieldFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D letters, plate;
uniform vec2 grid;
void main() {
  vec2 p = uv * grid - 0.5, i = floor(p), f = p - i, g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3, ua = (i - 0.5 + w1 / a) / grid, ub = (i + 1.5 + w3 / b) / grid;
  vec4 l = (textureLod(letters, vec2(ua.x, ua.y), 0.0) * a.x + textureLod(letters, vec2(ub.x, ua.y), 0.0) * b.x) * a.y
         + (textureLod(letters, vec2(ua.x, ub.y), 0.0) * a.x + textureLod(letters, vec2(ub.x, ub.y), 0.0) * b.x) * b.y;
  float s = (textureLod(plate, vec2(ua.x, ua.y), 0.0).x * a.x + textureLod(plate, vec2(ub.x, ua.y), 0.0).x * b.x) * a.y
          + (textureLod(plate, vec2(ua.x, ub.y), 0.0).x * a.x + textureLod(plate, vec2(ub.x, ub.y), 0.0).x * b.x) * b.y;
  o = l.w > 0.002 ? vec4(l.xyz / l.w, s) : vec4(0.38, 0.38, 0.0, s);
}`;

/* What a body of this temperature sends out, looked up in a table made from Planck's law. */
const temperHot = `
uniform sampler2D ramp;                // 0.6 to 1.7 thousand kelvin; upper row as the film sees it, lower row as light for others
vec3 seen(float k) { return textureLod(ramp, vec2((k - 0.6) / 1.1, 0.75), 0.0).rgb; }
vec3 sent(float k) { return textureLod(ramp, vec2((k - 0.6) / 1.1, 0.25), 0.0).rgb * 8.0; }
`;

/** Everything that glows, small, as light for what is around it. */
export const temperGlowFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D letters, plate;
${temperHot}
void main() {
  vec4 l = textureLod(letters, uv, 0.0);
  float s = textureLod(plate, uv, 0.0).x;
  vec3 c = l.w > 0.01 ? sent(l.x / l.w) * l.w : vec3(0.0);
  o = vec4(c + sent(s) * (1.0 - l.w) * 0.8, l.w);
}`;

/** Both softened copies together, and the side the light comes from: scale lies so flat that it is seen from there only. */
export const temperShedFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D glowNear, glowFar;
uniform vec2 pace;                     // a step of 0.022 in texture units
uniform float side;
void main() {
  vec4 a = textureLod(glowNear, uv, 0.0), b = textureLod(glowFar, uv, 0.0);
  if (side < 0.5) { o = vec4(a.rgb * 0.55 + b.rgb * 0.75, 1.0); return; }
  float ax = textureLod(glowNear, uv + vec2(pace.x, 0.0), 0.0).r, ay = textureLod(glowNear, uv + vec2(0.0, pace.y), 0.0).r;
  float bx = textureLod(glowFar, uv + vec2(pace.x * 2.0, 0.0), 0.0).r, by = textureLod(glowFar, uv + vec2(0.0, pace.y * 2.0), 0.0).r;
  vec2 g = vec2(ax - a.r, ay - a.r) + 1.5 * vec2(bx - b.r, by - b.r);
  o = vec4(g / (length(g) + 0.10 * a.r + 0.05 * b.r + 1e-3), 0.0, 1.0);
}`;

export const temperBlurFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src;
uniform vec2 dir;
void main() {
  vec4 c = vec4(0.0); float s = 0.0;
  for (int i = -4; i <= 4; i++) { float x = float(i) / 1.9, w = exp(-0.5 * x * x); c += w * textureLod(src, uv + dir * float(i), 0.0); s += w; }
  o = c / s;
}`;

/** One pixel of the picture: plate, letters, and the quench bath they stand in. */
export const temperFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform vec3 eye, camR, camU, camF;
uniform vec4 lens;                     // half width, half height at distance 1; world size of a pixel; height of the bath
uniform vec4 box, gridBox;             // left, bottom, 1 / width, 1 / height
uniform sampler2D word, cell, field, plateMap, shed, shedFrom, glowFar, scaleTile, steelTile;
uniform highp sampler2D state;
uniform vec4 lamp;                     // direction, strength
uniform vec4 card;                     // where the soft box hangs, as seen in the steel; strength; softness
uniform vec4 jet;                      // direction, place along it, how far it goes while the shutter is open
uniform vec4 bath;                     // drift of the two ripple layers
uniform vec4 heatwave;                 // drift of the hot air, strength
uniform vec3 tint;
uniform float now, rise, bevel, swell, radiate, tempered, lens0, spray, stage;
${temperHot}
${glslKit}
vec3 shoulder(vec3 c) { return mix(c, 0.76 + 0.24 * (1.0 - exp(-(c - 0.76) / 0.24)), step(0.76, c)); }
vec2 onBox(vec2 p) { return (p - box.xy) * box.zw; }
vec2 onGrid(vec2 p) { return (p - gridBox.xy) * gridBox.zw; }
vec4 wordAt(vec2 p) {
  vec2 q = onBox(p), r = clamp(q, 0.0, 1.0);
  vec4 f = textureLod(word, r, 0.0);
  f.x += length((q - r) / box.zw);
  return f;
}
/* The studio in the steel: one large soft box with a flagged edge, a low strip of light, and the dark of the shop. */
float room(vec2 r, float rough) {
  vec2 d = r - card.xy;
  float edge = smoothstep(-rough, rough, 0.66 - d.x * 0.92 - d.y * 0.38);
  float fall = exp(-dot(d * vec2(0.85, 1.15), d * vec2(0.85, 1.15)) * 1.5);
  float strip = exp(-pow((r.y + 0.62 + r.x * 0.10) / (0.10 + rough), 2.0)) * 0.22;
  return edge * fall * 1.05 + strip + 0.055;
}
/* The same studio as polished steel sees it: the big box cut off by a black flag, a gap, and a narrow strip light behind it. */
float studio(vec2 r, float rough) {
  vec2 d = r - card.xy;
  float u = d.x * 0.90 + d.y * 0.44;
  float box = (1.0 - smoothstep(-rough, rough, u - 0.40)) * (0.30 + 0.80 * exp(-(u + 0.06) * (u + 0.06) * 9.0));
  float strip = smoothstep(-rough, rough, u - 0.52) * (1.0 - smoothstep(-rough, rough, u - 0.66)) * 0.85;
  return (box + strip) * (0.86 + 0.5 * clamp(d.y + 0.2, -0.5, 0.6)) + 0.20;
}
vec3 film(float ox) {
  // Interference in the growing oxide: blue goes first (straw), then green (purple), then red (blue).
  vec3 phase = 12.566 * 2.4 * 190.0 * ox / vec3(610.0, 545.0, 455.0);
  vec3 c = 1.0 - 0.94 * pow(0.5 - 0.5 * cos(min(phase, vec3(6.283))), vec3(0.8)) * exp(-ox * 0.8);
  return mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, tempered);
}
/* Light that falls on a place from the lamp and from everything that glows nearby. */
struct Lit { vec3 glow; vec3 from; };
Lit around(vec2 q, float lift) {
  Lit l;
  l.glow = textureLod(shed, q, 0.0).rgb * radiate;
  // Between two letters the light comes in from both sides, low: neither side wins, and none of it comes from the front.
  l.from = vec3(textureLod(shedFrom, q, 0.0).xy, 0.34 + lift) / (1.06 + lift * 0.4);
  return l;
}
/* Black scale. Little comes back from it, and nearly all of that is sheen. */
vec3 scaly(vec2 p, vec4 s, vec2 lean, float sun, Lit l, float wet, vec3 v) {
  vec3 n = normalize(vec3(-(s.xy - 0.5) * mix(1.5, 0.6, wet) - lean, 1.0));
  vec3 h = normalize(lamp.xyz + v);
  float nl = max(dot(n, lamp.xyz), 0.0), nh = max(dot(n, h), 0.0);
  float tone = 0.55 + 0.9 * s.z;
  vec3 r = reflect(-v, n);
  float key = nl * 0.07 * tone + (pow(nh, mix(9.0, 40.0, wet)) * 0.24 + pow(nh, mix(40.0, 160.0, wet)) * mix(0.30, 0.9, wet)) * smoothstep(0.0, 0.25, nl) * (0.25 + 1.5 * s.z * s.z);
  // The lamp stands close by the edge of the plate: the far side gets a fraction of it.
  float fall = 1.0 / (1.0 + 1.5 * dot(p - lamp.xy * lens0, p - lamp.xy * lens0));
  vec3 c = (tint * 3.0 + 0.030) * key * sun * fall * lamp.w * 13.0;
  c += (tint * 2.0 + 0.022) * room(r.xy / max(r.z, 0.2), mix(0.40, 0.12, wet)) * card.z * mix(0.8, 2.2, wet) * (0.2 + 1.8 * s.z * s.z);
  // The glow comes in low over the surface: every grain facing it lights up.
  float g = max(dot(n, l.from), 0.0);
  vec3 h2 = normalize(l.from + v);
  float even = max(1.0 - 1.08 * length(l.from.xy), 0.0); // from all sides at once
  c += l.glow * ((0.085 * g + 0.062 * even) * tone + 0.26 * pow(max(dot(n, h2), 0.0), mix(7.0, 30.0, wet)) * g * smoothstep(0.25, 0.9, length(l.from.xy)));
  return c;
}
void main() {
  vec2 q = (uv * 2.0 - 1.0) * lens.xy;
  vec3 d = camF + camR * q.x + camU * q.y, at = eye;
  float px = lens.z;
  vec2 pb = at.xy - d.xy * (at.z / d.z);
  vec3 veil = vec3(0.0); float through = 1.0;
  /* the bath: black water, a mirror at this angle */
  float shore = (pb.y - lens.w) / px;
  bool mirrored = shore < 0.0;
  if (mirrored) {
    float s = (lens.w - at.y) / d.y;
    vec3 w = at + d * s;
    vec2 a = textureLod(scaleTile, w.xz * vec2(0.55, 0.9) + bath.xy, 4.6).xy + textureLod(scaleTile, w.zx * vec2(1.3, 0.8) + bath.zw, 3.8).yx - 1.0;
    vec3 n = normalize(vec3(a.x * swell, 1.0, a.y * swell * 0.7));
    vec3 v = normalize(d);
    float f = 0.03 + 0.97 * pow(1.0 - clamp(-dot(v, n), 0.0, 1.0), 5.0);
    through = min(f * 1.6, 0.9) * smoothstep(0.0, 0.03, w.z) * exp(shore * px * 1.3);
    veil = vec3(0.010) * card.z * room(vec2(n.x * 6.0 + v.x, 0.3), 0.3);
    d = reflect(v, n); at = w;
    d.z = min(d.z, -0.05);
    px *= 1.6;
    pb = at.xy - d.xy * (at.z / d.z);
    pb.y = max(pb.y, lens.w);
  } else if (heatwave.w > 0.0) {
    // Hot air rises off the letters and bends what is behind it.
    float hot = textureLod(glowFar, onGrid(pb - vec2(0.0, 0.07)), 0.0).r;
    vec2 a = textureLod(scaleTile, pb * vec2(1.6, 0.9) + heatwave.xy, 3.5).xy - 0.5, b = textureLod(scaleTile, pb * vec2(3.1, 1.7) + heatwave.xz, 2.5).yx - 0.5;
    pb += (a * 1.3 + b) * min(hot, 5.0) * heatwave.w * 0.0034;
  }
  vec2 step1 = d.xy / -d.z;
  vec2 pt = pb - step1 * rise;
  vec3 v = normalize(vec3(-step1, 1.0));
  vec4 ft = wordAt(pt), fb = wordAt(pb);
  float lod = log2(max(px * 1024.0, 1.0));
  float least = min(ft.x, fb.x);
  float solid = clamp(0.5 - least / px, 0.0, 1.0), top = clamp(0.5 - ft.x / px, 0.0, 1.0);
  vec2 gp = onGrid(pb);
  vec4 fieldB = textureLod(field, gp, 0.0);
  float wetB = textureLod(plateMap, gp, 0.0).y;
  vec3 c = vec3(0.0);

  if (solid < 1.0) {
    /* the plate */
    vec4 s = textureLod(scaleTile, pb, lod);
    Lit l = around(gp, 0.0);
    float sun = 1.0;
    float reach = rise / lamp.z;
    if (fb.x < reach) {
      // Letters stand between the plate and the lamp.
      float way = 0.002 + max(fb.x, 0.0) * 0.6;
      for (int i = 0; i < 7; i++) {
        if (way > reach) break;
        float sd = wordAt(pb + lamp.xy / length(lamp.xy) * way).x;
        sun = min(sun, clamp(0.5 + sd / (0.004 + 0.30 * way), 0.0, 1.0));
        way += max(sd * 0.9, reach * 0.11);
      }
      sun = sun * sun * (3.0 - 2.0 * sun);
    }
    float foot = 1.0 - 0.55 * exp(-max(fb.x, 0.0) / (rise * 0.45));
    c = scaly(pb, s, vec2(0.0), sun, l, wetB, v) * mix(1.0, foot, 0.8) * (1.0 - 0.65 * smoothstep(0.70, 0.95, fieldB.w));
    c += seen(fieldB.w - (s.w - 0.4) * 0.06 * smoothstep(0.7, 1.1, fieldB.w)) * (0.7 + 0.3 * s.z);
  }
  if (solid > 0.0) {
    vec2 gt = onGrid(pt);
    vec3 body = vec3(0.0);
    if (top < 1.0) {
      /* side wall */
      float f = clamp(ft.x / max(ft.x - fb.x, 1e-4), 0.0, 1.0);
      vec2 pw = mix(pt, pb, f);
      vec4 k = textureLod(field, onGrid(pw - ft.yz * 0.012), 0.0);
      vec4 s = textureLod(scaleTile, vec2(dot(pw, vec2(-ft.z, ft.y)), f * rise * 1.4 + 0.37), lod + 0.3);
      vec3 n = normalize(vec3(ft.yz + (s.xy - 0.5) * 0.9, 0.12));
      float wall = max(dot(n, lamp.xyz), 0.0);
      float loose = smoothstep(0.35, 0.75, s.w);
      body = vec3(0.16) * mix(0.35, 1.0, 1.0 - loose) * wall * lamp.w * (1.0 - f * 0.6) * (1.0 - 0.8 * smoothstep(0.7, 0.95, k.x)) + vec3(0.012);
      body += seen(k.x - (0.07 + 0.06 * f + 0.16 * s.w) * clamp((k.x - 0.6) * 2.0, 0.0, 1.0)) * (1.0 - 0.45 * f) * (0.6 + 0.6 * s.z);
    }
    if (top > 0.0) {
      vec4 k = textureLod(field, gt, 0.0);
      float wet = textureLod(plateMap, gt, 0.0).y;
      vec4 s = textureLod(scaleTile, pt * 1.15 + 0.31, lod + 0.2), m = textureLod(steelTile, pt * 1.05, lod + 0.05);
      /* rounded shoulder */
      float b = clamp((ft.x + bevel) / bevel, 0.0, 1.0);
      vec2 lean = ft.yz * b * b * 1.1;
      Lit l = around(gt, 0.5);
      l.glow *= 0.35;
      // The rim radiates two ways and is always a step behind.
      float rimmed = exp(ft.x / (bevel * 0.9)) * 0.55 + exp(ft.x / (bevel * 3.0)) * 0.35;

      /* which flake, and is it still there? Before the first crack all of them are, in the end none. */
      float kept = stage < 1.5 ? 1.0 : 0.0, gap = 1.0, lift = 0.0, open = 0.0, here = kept, there = kept, some = 0.0, age = 9.0;
      vec2 toGap = vec2(0.0), curl = vec2(0.0);
      if (stage > 0.5 && stage < 1.5) {
        vec2 cu = onBox(pt);
        ivec2 cs = textureSize(cell, 0), most = textureSize(state, 0) - 1;
        vec4 id = texelFetch(cell, clamp(ivec2(cu * vec2(cs)), ivec2(0), cs - 1), 0);
        vec2 nb = vec2(floor(id.w / 5.0 + 0.01), mod(id.w + 0.01, 5.0)) - 2.0;
        vec4 me = texelFetch(state, clamp(ivec2(id.yz + 0.5), ivec2(0), most), 0), you = texelFetch(state, clamp(ivec2(floor(id.yz + nb + 0.5)), ivec2(0), most), 0);
        here = step(now, me.y); there = step(now, you.y);
        // Distances to the crack, taken with a sign: between four neighbours the torn edge is then a straight line at any size.
        vec2 cq = cu * vec2(cs) - 0.5, cf = fract(cq);
        float votes = 0.0, sum = 0.0;
        gap = 0.0;
        for (int i = 0; i < 4; i++) {
          ivec2 e = ivec2(i & 1, i >> 1);
          vec4 w = texelFetch(cell, clamp(ivec2(floor(cq)) + e, ivec2(0), cs - 1), 0);
          float d = (e.x == 1 ? cf.x : 1.0 - cf.x) * (e.y == 1 ? cf.y : 1.0 - cf.y) * w.x;
          float vote = texelFetch(state, clamp(ivec2(w.yz + 0.5), ivec2(0), most), 0).y > now ? 1.0 : -1.0;
          sum += d * vote;
          votes += vote;
          gap += d * (abs(w.y - id.y) + abs(w.z - id.z) < 0.5 ? 1.0 : -1.0);
        }
        kept = abs(votes) > 3.5 ? step(0.0, votes) : clamp(0.5 + sum / px, 0.0, 1.0);
        gap = abs(gap);
        open = smoothstep(0.0, 0.30, now - me.x) * here;
        lift = open * smoothstep(me.y - 0.30, me.y, now);
        toGap = nb / max(length(nb), 0.5);
        curl = vec2(cos(me.z), sin(me.z)) * lift * 0.55 * me.w - toGap * exp(-gap / 0.011) * open * (0.15 + 0.5 * lift);
        some = fract(me.w + you.w);
        age = max(now - me.y, 0.0);
      }
      float ox = stage < 1.5 ? 0.0 : clamp(k.z + (s.w - 0.5) * 0.12 * step(0.02, k.z), 0.0, 1.0);
      float black = smoothstep(0.30, 0.85, ox);
      // Scale has poor contact with the steel under it, which makes it darker.
      float poor = mix(0.17, 0.08, smoothstep(1.05, 1.4, k.x)) * (0.75 * s.w + 0.12 * open);
      vec3 crust = vec3(0.0), steel = vec3(0.0);
      if (kept + black > 0.0) {
        crust = scaly(pt, s, -lean - curl * 0.8, 1.0, l, wet * 0.8, v);
        crust *= 1.0 - 0.65 * smoothstep(0.72, 1.0, k.x);
      }
      if (kept < 1.0) {
        vec3 n = normalize(vec3((m.xy - 0.5) * vec2(0.42, 0.34) * (1.0 - 0.7 * b) + lean, 1.0));
        vec3 r = reflect(-v, n);
        float spec = pow(max(dot(n, normalize(lamp.xyz + v)), 0.0), 26.0);
        float side = max(dot(n, lamp.xyz) - 0.42, 0.0);
        float shine = side * side * 2.6 * lamp.w + studio(r.xy / max(r.z, 0.15), mix(0.075, 0.04, wet) + b * 5.0 * px / bevel) * card.w + spec * lamp.w * 0.4;
        steel = vec3(0.60, 0.605, 0.61) * (0.76 + 0.36 * m.z) * shine * (1.0 - 0.32 * m.w) * film(ox);
        steel += vec3(0.60) * l.glow * 0.05;
        steel = mix(steel, crust, black);
        // Where a flake has only just come away, the steel is still as hot as its core.
        float fresh = mix(k.x, k.y + 0.12, exp(-age * 4.2));
        steel *= 1.0 - 0.97 * smoothstep(0.58, 0.80, fresh);
        float grown = smoothstep(0.1, 0.8, ox);
        steel += seen(fresh + 0.02 - 0.06 * rimmed - (0.03 + 0.8 * poor) * grown * clamp((fresh - 0.6) * 2.0, 0.0, 1.0)) * mix(0.5 + 0.8 * m.z, 0.62 + 0.62 * s.z, grown);
        // What is left of the scale has a thickness: it throws a small shadow on the steel beside it.
        steel *= 1.0 - 0.62 * (1.0 - here) * there * exp(-gap / 0.0032);
      }
      if (kept > 0.0) crust += seen(k.x - (0.02 + 0.13 * rimmed + poor + 0.22 * lift) * max(k.x - 0.6, 0.0) * 2.0) * (0.62 + 0.62 * s.z);
      vec3 face = mix(steel, crust, kept);
      if (open > 0.0) {
        /* cracks: the core shows between two flakes */
        float w = (0.0014 * smoothstep(0.25, 1.0, some) * open + 0.0016 * lift) * (0.35 + 1.3 * m.z);
        float line = there * (1.0 - smoothstep(w - px * 0.6, w + px * 0.9, gap)) * min(1.0, w * 2.2 / px);
        face = mix(face, seen(mix(k.x, k.y, 0.92) + 0.05 - 0.12 * s.w) + vec3(0.004), line);
        // The broken edge of a flake catches the lamp.
        face += vec3(0.30) * (1.0 - there) * exp(-gap / 0.0022) * max(dot(toGap, lamp.xy), 0.0) * lamp.w;
      }
      body = mix(body, face, top);
    }
    c = mix(c, body, solid);
  }
  /* the water line */
  if (spray > 0.0) {
    vec2 p = (pt + pb) * 0.5;
    float along = dot(p, jet.xy), side = dot(p, vec2(-jet.y, jet.x));
    vec4 a = textureLod(steelTile, vec2(side * 0.9, along * 0.4 - now * 2.3), 2.0), b = textureLod(steelTile, vec2(side * 3.1, along * 0.6 - now * 3.1), 2.0);
    float far = jet.z - along + (a.z - 0.5) * 0.05;
    // A flat fan of water, seen on edge: the line where it strikes, and what bounces off it.
    float w = 0.0030 + jet.w * 0.15, core = exp(-pow(far / w, 2.0));
    float mist = exp(-abs(far) / (0.018 + 0.05 * step(0.0, far) + jet.w * 0.3)) * (0.25 + 0.75 * b.z);
    Lit l = around(onGrid(p), 0.6);
    vec3 water = vec3(0.95) * (0.55 + 0.45 * lamp.w) + l.glow * vec3(0.015, 0.03, 0.03);
    c = mix(c, water, clamp(core * 1.1 + mist * 0.22, 0.0, 0.97) * spray);
  }
  /* vapour off wet hot steel, thin, lit by what is behind it */
  c = veil + c * through;
  c += vec3(0.05, 0.05, 0.051) * lamp.w * exp(-shore * shore * 0.55);
  o = vec4(toSrgb(shoulder(c)) + dither(gl_FragCoord.xy), 1.0);
}`;

/** Flakes in the air: a card for each, as large as its way while the shutter is open. */
export const temperFlakeVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 place;    // centre, height, radius
layout(location = 2) in vec4 turn;     // from the world back to the flake as it lay
layout(location = 3) in vec4 fly;      // speed, normal
layout(location = 4) in vec4 who;      // where it lay, which one
uniform vec3 eye, camR, camU, camF;
uniform vec4 lens;
uniform float open, mirror;           // mirror: 1 draws what the bath sees of them
out vec2 at; out vec4 mat; out vec4 go; out vec4 own;
void main() {
  vec2 half1 = vec2(place.w) + abs(fly.xy) * open * 0.5;
  at = corner * half1;
  vec3 p = vec3(place.xy + at, place.z);
  if (mirror > 0.5) p.y = 2.0 * lens.w - p.y;
  p -= eye;
  mat = turn; go = fly; own = who;
  float w = dot(p, camF);
  gl_Position = vec4(dot(p, camR) / lens.x, dot(p, camU) / lens.y, 0.0, w);
  if (place.y - place.w * 0.3 < lens.w) gl_Position = vec4(2.0, 2.0, 0.0, 1.0);
}`;
export const temperFlakeFrag = `#version 300 es
precision highp float;
in vec2 at; in vec4 mat; in vec4 go; in vec4 own;
out vec4 o;
uniform sampler2D cell, word, scaleTile;
uniform vec4 box, lamp;
uniform float open, taps, mirror;
uniform vec3 tint;
${glslKit}
void main() {
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  ivec2 cs = textureSize(cell, 0);
  float cover = 0.0; vec2 mid = vec2(0.0);
  for (float i = 0.0; i < 8.0; i++) {
    if (i >= taps) break;
    vec2 p = at - go.xy * open * ((i + a) / taps - 0.5);
    vec2 q = own.xy + vec2(dot(mat.xy, p), dot(mat.zw, p));
    vec2 u = (q - box.xy) * box.zw;
    vec4 id = texelFetch(cell, clamp(ivec2(u * vec2(cs)), ivec2(0), cs - 1), 0);
    float in1 = step(abs(id.y - own.z) + abs(id.z - own.w), 0.5) * step(textureLod(word, u, 0.0).x, 0.0);
    cover += in1; mid += q * in1;
  }
  if (cover < 0.5) discard;
  mid /= cover;
  cover /= taps;
  vec3 n = normalize(vec3(go.zw, sqrt(max(1.0 - dot(go.zw, go.zw), 0.02))));
  vec4 s = textureLod(scaleTile, mid * 1.15 + 0.31, 1.0);
  n = normalize(n + vec3((s.xy - 0.5) * 0.5, 0.0));
  float nh = max(dot(n, normalize(lamp.xyz + vec3(0.0, 0.0, 1.0))), 0.0), nl = max(dot(n, lamp.xyz), 0.0);
  vec3 c = (vec3(0.012) + vec3(0.05) * nl + vec3(0.20) * pow(nh, 14.0)) * (0.25 + 1.5 * s.z * s.z) * lamp.w * (tint * 3.0 + 0.030) / 0.039;
  o = vec4(toSrgb(min(c, vec3(0.9)) * (1.0 - 0.6 * mirror)), 1.0) * cover;
}`;
