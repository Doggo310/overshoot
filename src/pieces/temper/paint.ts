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

/** The skin of forged iron, close: slope (xy), tone (z), how loose the scale sits (w). No direction in it: a hammer has none. */
export const temperScaleFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;${temperTileKit}
float grit(vec2 p) { return n(p, 420.0) * 0.55 + n(p + 0.4, 190.0) * 0.45; }
float high(vec2 p) {
  // Blisters under the scale, and the pits where a flake was hammered in and fell out again.
  float pits = smoothstep(0.76, 0.90, n(p, 83.0)) * smoothstep(0.42, 0.60, fbm(p + 0.2, 5.0));
  float blister = smoothstep(0.70, 0.95, n(p + 0.6, 41.0));
  return fbm(p + 0.4, 17.0) * 0.16 + grit(p) * 0.060 - pits * 0.075 + blister * 0.05;
}
void main() {
  vec2 e = vec2(0.0011, 0.0);
  float c = high(uv);
  vec2 s = vec2(high(uv + e.xy), high(uv + e.yx)) - c;
  float tone = 0.50 * fbm(uv + 0.83, 7.0) + 0.22 * fbm(uv + 0.31, 40.0) + 0.28 * grit(uv + 0.7);
  float loose = clamp(0.5 + 1.3 * (fbm(uv + 0.19, 12.0) - 0.5) + 0.5 * (fbm(uv, 60.0) - 0.5), 0.0, 1.0);
  o = vec4(0.5 + s * 3.2, tone, loose);
}`;

/** Steel under the scale, dressed with a stone in one direction: long scratches, each with its own depth. */
export const temperSteelFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;${temperTileKit}
float high(vec2 p) {
  p.y += 0.006 * n(p, 3.0);
  float a = n2(p, vec2(2.0, 512.0)), b = n2(p + 0.3, vec2(3.0, 300.0)), c = n2(p + 0.6, vec2(1.0, 170.0)), d = n2(p + 0.8, vec2(4.0, 700.0));
  return a * 0.40 + b * 0.34 + c * 0.16 + d * 0.30;
}
void main() {
  float e = 0.00098;
  float s = high(uv + vec2(0.0, e)) - high(uv);
  float wide = fbm(uv, 9.0) - 0.5;
  o = vec4(0.5 + wide * 0.35, 0.5 + s * 1.5, 0.12 * n2(uv + 0.6, vec2(1.0, 170.0)) + 0.30 * n2(uv + 0.3, vec2(3.0, 300.0)) + 0.38 * n2(uv, vec2(2.0, 512.0)) + 0.2 * fbm(uv, 14.0), 1.0);
}`;

/**
 * The slab as the hammer left it, once per layout. Height of the letters (x), of the scale (y), tone of each
 * flake (z), and the dents (w), kept apart from the letters because half floats would turn their slopes into steps.
 */
export const temperForgeFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D word;
uniform vec4 box, land;                // left, bottom, 1 / width, 1 / height; land: left, bottom, width, height
uniform vec4 make;                     // height of the letters, width of their edge, depth of the hammer, seed
${temperTileKit}
float free2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + 1.0), f.x), f.y); }
float freeFbm(vec2 p) { return free2(p) * 0.5 + free2(p * 2.03 + 7.1) * 0.27 + free2(p * 4.1 + 3.7) * 0.15 + free2(p * 8.3 + 1.9) * 0.08; }
/* Every blow leaves a shallow dish; where two meet there is a ridge. */
float blows(vec2 p) {
  vec2 c = floor(p); float sum = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 q = c + vec2(float(x), float(y)), d = q + 0.12 + 0.76 * vec2(h21(q + 3.3), h21(q + 9.1)) - p;
    sum += exp(-6.0 * (dot(d, d) + 0.34 * h21(q + 5.7)));
  }
  return -log(sum + 1e-6) / 6.0;
}
/* Scale grows, lifts, is hammered flat and grows again: plates with torn edges, one over the other. */
vec2 leaves(vec2 p, float some, float torn) {
  vec2 c = floor(p), best = vec2(0.0, 0.5);
  vec2 w = vec2(freeFbm(p * 2.3 + 11.0), freeFbm(p * 2.3 + 29.0)) - 0.5;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 q = c + vec2(float(x), float(y));
    float a = h21(q + 17.0), b = h21(q + 41.0), k = h21(q + 73.0);
    if (k > some) continue;
    vec2 d = p + w * torn - q - 0.25 - 0.5 * vec2(a, b);
    float s = sin(a * 6.283), t = cos(a * 6.283);
    d = vec2(t * d.x + s * d.y, (t * d.y - s * d.x) * (1.1 + 0.9 * b));
    float inside = 0.62 + 0.25 * a - length(d);
    float on = smoothstep(0.0, 0.05, inside);
    // A plate curls: its edge stands a little higher than its middle.
    float z = (0.35 + 0.65 * k / some) * on * (1.0 + 0.15 * exp(-max(inside, 0.0) * 7.0));
    if (z > best.x) best = vec2(z, b);
  }
  return best;
}
void main() {
  vec2 p = land.xy + uv * land.zw, s = p + make.w * 3.17;
  vec2 q = (p - box.xy) * box.zw, r = clamp(q, 0.0, 1.0);
  // A forged edge is never a line: it wanders by a millimetre or two.
  float out1 = length((q - r) / box.zw), sway = (freeFbm(s * 4.3) - 0.5) * make.y * 0.30 + (free2(s * 33.0) - 0.5) * make.y * 0.05;
  // Nor does it keep a corner: the profile is averaged over a small disc, so every mitre is pressed round.
  float up = 0.0, sd = textureLod(word, r, 0.0).x + out1 + sway;
  for (int i = 0; i < 16; i++) {
    float a = 2.39996 * float(i), w = make.y * 0.50 * sqrt((float(i) + 0.5) / 16.0);
    vec2 g = (p + vec2(cos(a), sin(a)) * w - box.xy) * box.zw, h = clamp(g, 0.0, 1.0);
    float e = clamp((-textureLod(word, h, 0.0).x - length((g - h) / box.zw) - sway) / make.y + 0.42, 0.0, 1.0);
    up += e * e * (3.0 - 2.0 * e) / 16.0;
  }
  float bed = exp(-max(sd, 0.0) * max(sd, 0.0) / (make.y * make.y * 2.4)) * (1.0 - up);
  float dents = blows(mat2(0.97, 0.26, -0.26, 0.97) * s * vec2(3.1, 3.9)) + 0.03 * blows(s * 8.7 + 4.0);
  float dent = make.z * (0.015 * (dents - 0.2) + 0.022 * (free2(mat2(0.80, 0.60, -0.60, 0.80) * s * 1.9) - 0.5) + 0.010 * (free2(mat2(0.34, 0.94, -0.94, 0.34) * s * 3.7) - 0.5));
  vec2 a = leaves(s * 2.7, 0.60, 0.42), b = leaves(s * 7.0 + 5.0, 0.26, 0.45), c = leaves(s * 19.0 + 9.0, 0.24, 0.55);
  float scale = a.x * 0.0034 + b.x * 0.0018 + c.x * 0.0010;
  o = vec4(make.x * (up - 0.16 * bed), scale, 0.45 * a.y + 0.35 * b.y + 0.2 * c.y, dent);
}`;

/** Slopes and shadows of that slab. side 0: height, slope of the metal, open sky. side 1: slope of the scale, tone, lamp. */
export const temperReliefFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D forge;
uniform vec4 lamp;
uniform vec4 pace;                     // one texel; texture units per world unit
uniform float side, reach;
float metal(vec2 p) { vec4 f = textureLod(forge, p, 0.0); return f.x + f.y + f.w; }
void main() {
  vec4 f = textureLod(forge, uv, 0.0);
  vec4 l = textureLod(forge, uv - vec2(pace.x, 0.0), 0.0), r = textureLod(forge, uv + vec2(pace.x, 0.0), 0.0);
  vec4 d = textureLod(forge, uv - vec2(0.0, pace.y), 0.0), u = textureLod(forge, uv + vec2(0.0, pace.y), 0.0);
  vec2 k = 0.5 * pace.zw / pace.xy;
  float here = f.x + f.y + f.w;
  if (side < 0.5) {
    float shut = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = 0.785398 * float(i) + 0.3, w = reach * (0.35 + 0.65 * fract(float(i) * 0.618));
      shut += clamp((metal(uv + vec2(cos(a), sin(a)) * w * pace.zw) - here) / w, 0.0, 1.5);
    }
    o = vec4(f.x + f.w, (r.x - l.x + r.w - l.w) * k.x, (u.x - d.x + u.w - d.w) * k.y, 1.0 / (1.0 + shut * 0.45));
    return;
  }
  /* The lamp stands low: walk towards it and see what gets in its way. */
  float rise = lamp.z / length(lamp.xy), most = 0.0;
  vec2 way = lamp.xy / length(lamp.xy);
  for (int i = 1; i <= 18; i++) {
    float t = float(i) / 18.0, w = reach * 3.0 * t * t + 0.0012;
    // The lamp has a width, so a shadow is sharp at its foot and soft further out.
    float over = (metal(uv + way * w * pace.zw) - here - 0.0018) / w - rise;
    most = max(most, clamp(0.5 + over / (0.10 + 0.5 * rise), 0.0, 1.0));
  }
  float sun = 1.0 - most;
  o = vec4((r.y - l.y) * k.x, (u.y - d.y) * k.y, f.z, sun * sun * (3.0 - 2.0 * sun));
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
  p += (vec2(n(uv * box.zw * 0.5, 11.0 * 2.0), n(uv * box.zw * 0.5 + 0.37, 11.0 * 2.0)) - 0.5) * 0.46;
  p += (vec2(n(uv * box.zw * 0.5, 90.0), n(uv * box.zw * 0.5 + 0.37, 90.0)) - 0.5) * 0.15;
  // Where the warp stretches the plan a crack would swell: undo that.
  float pull = length(vec4(dFdx(p), dFdy(p))) * 0.7071 / length(vec2(dFdx(uv.x), 0.0)) / (box.z / cells.z);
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
  o = vec4(edge * cells.z / max(pull, 0.3), clamp(best, vec2(0.0), cells.xy - 1.0), (other.x + 2.0) * 5.0 + other.y + 2.0);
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
  o = vec4(c + sent(s) * (1.0 - l.w), l.w);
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
  o = vec4(g / (length(g) + 0.30 * a.r + 0.16 * b.r + 1e-3), 0.0, 1.0);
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

/** One pixel of the picture: one slab, seen close. */
export const temperFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform vec3 eye, camR, camU, camF;
uniform vec4 lens;                     // half width, half height at distance 1; size of a pixel there
uniform vec4 box, gridBox, landBox;    // left, bottom, 1 / width, 1 / height
uniform sampler2D word, cell, field, plateMap, shed, shedFrom, relief, skin, scaleTile, steelTile;
uniform highp sampler2D state;
uniform vec4 lamp;                     // direction, strength
uniform vec4 stand;                    // where the lamp stands; how fast it falls off
uniform vec4 card;                     // where the soft box hangs in the steel; strength over scale; over steel
uniform vec4 jet;                      // direction, place along it, how far it goes while the shutter is open
uniform vec3 tint;
uniform float now, rise, wall, radiate, tempered, spray, stage, cold;
${temperHot}
${glslKit}
vec3 shoulder(vec3 c) { return mix(c, 0.76 + 0.24 * (1.0 - exp(-(c - 0.76) / 0.24)), step(0.76, c)); }
vec2 onBox(vec2 p) { return (p - box.xy) * box.zw; }
vec2 onGrid(vec2 p) { return (p - gridBox.xy) * gridBox.zw; }
vec2 onLand(vec2 p) { return (p - landBox.xy) * landBox.zw; }
float wordAt(vec2 p) { vec2 q = onBox(p), r = clamp(q, 0.0, 1.0); return textureLod(word, r, 0.0).x + length((q - r) / box.zw); }
/*
 The studio as dressed steel sees it. The scratches run across, so a reflection is pulled apart along them
 upwards and downwards only: what is left is a play of light and dark from side to side.
*/
float studio(vec2 r, float rough) {
  float u = r.x * (lamp.x < 0.0 ? -1.0 : 1.0) + 0.75 * r.y;
  float big = smoothstep(-0.05 - rough, 0.05 + rough, u) * (0.12 + 1.08 * exp(-max(u - 0.10, 0.0) * 6.5));
  float strip = smoothstep(-0.03 - rough, 0.03, u + 0.52) * (1.0 - smoothstep(0.0, 0.05 + rough, u + 0.36));
  return big * 1.0 + strip * 0.38 + 0.008;
}
vec3 film(float ox) {
  // Interference in the growing oxide: blue goes first (straw), then green (purple), then red (blue).
  vec3 phase = 12.566 * 2.4 * 190.0 * ox / vec3(610.0, 545.0, 455.0);
  vec3 c = 1.0 - 0.94 * pow(0.5 - 0.5 * cos(min(phase, vec3(6.283))), vec3(0.8)) * exp(-ox * 0.8);
  return mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, tempered);
}
void main() {
  vec2 q = (uv * 2.0 - 1.0) * lens.xy;
  vec3 d = camF + camR * q.x + camU * q.y;
  float px = lens.z * eye.z / -d.z;
  vec2 pb = eye.xy - d.xy * (eye.z / d.z);
  vec2 lean = d.xy / -d.z;             // how far the view moves over the slab for every unit it goes down
  vec3 v = normalize(vec3(-lean, 1.0));
  /* down through the relief, then once more between the last two steps */
  float top = rise * 1.2, drop = top / 5.0, high = top, was = top, under = 0.0, before = 0.0;
  vec2 p = pb - lean * top;
  // Out on the slab there is nothing to be hidden behind.
  float clear = wordAt(pb);
  if (clear > length(lean) * top + 0.03) { p = pb; high = 0.0; was = 0.0; }
  else for (int i = 0; i < 6; i++) {
    under = textureLod(relief, onLand(p), 0.0).x;
    if (under >= high) break;
    was = high; before = under;
    high -= drop;
    p = pb - lean * high;
  }
  if (was > high) {
    for (int i = 0; i < 2; i++) {
      float a = was - before, b = under - high, mid = mix(was, high, clamp(a / max(a + b, 1e-5), 0.0, 1.0));
      p = pb - lean * mid;
      float there1 = textureLod(relief, onLand(p), 0.0).x;
      if (there1 >= mid) { high = mid; under = there1; } else { was = mid; before = there1; }
    }
  }
  vec2 land = onLand(p), gp = onGrid(p);
  vec4 R = textureLod(relief, land, 0.0), K = textureLod(skin, land, 0.0);
  float lod = log2(max(px * 1024.0, 1.0));
  vec4 s = textureLod(scaleTile, p * 0.9 + 0.31, lod);
  vec2 wq = onBox(p), wr = clamp(wq, 0.0, 1.0);
  float sd = wordAt(p) + (s.w - 0.5) * wall * 0.4;
  vec4 k = textureLod(field, gp, 0.0);
  float wet = textureLod(plateMap, gp, 0.0).y;
  float inside = smoothstep(wall * 1.1, -wall * 0.5, sd);   // 0 slab, 1 letter: heat has no edge
  float skinned = mix(k.w, k.x, inside);

  /* which flake, and is it still there? Before the first crack all of them are, in the end none. */
  float kept = stage < 1.5 ? 1.0 : 0.0, gap = 1.0, lift = 0.0, open = 0.0, here = kept, there = kept, some = 0.0, age = 9.0, self = 0.5;
  vec2 toGap = vec2(0.0), curl = vec2(0.0);
  if (sd < 0.03 && wq == wr) {
    ivec2 cs = textureSize(cell, 0), most = textureSize(state, 0) - 1;
    vec4 id = texelFetch(cell, clamp(ivec2(wq * vec2(cs)), ivec2(0), cs - 1), 0);
    vec2 nb = vec2(floor(id.w / 5.0 + 0.01), mod(id.w + 0.01, 5.0)) - 2.0;
    vec4 me = texelFetch(state, clamp(ivec2(id.yz + 0.5), ivec2(0), most), 0), you = texelFetch(state, clamp(ivec2(floor(id.yz + nb + 0.5)), ivec2(0), most), 0);
    self = me.w;
    some = fract(me.w + you.w);
    toGap = nb / max(length(nb), 0.5);
    // Distances to the crack, taken with a sign: between four neighbours the torn edge is then a straight line at any size.
    vec2 cq = wq * vec2(cs) - 0.5, cf = fract(cq);
    float votes = 0.0, sum = 0.0;
    gap = 0.0;
    for (int i = 0; i < 4; i++) {
      ivec2 e = ivec2(i & 1, i >> 1);
      vec4 w = texelFetch(cell, clamp(ivec2(floor(cq)) + e, ivec2(0), cs - 1), 0);
      float dist = (e.x == 1 ? cf.x : 1.0 - cf.x) * (e.y == 1 ? cf.y : 1.0 - cf.y) * w.x;
      gap += dist * (abs(w.y - id.y) + abs(w.z - id.z) < 0.5 ? 1.0 : -1.0);
      if (stage > 0.5 && stage < 1.5) {
        float vote = texelFetch(state, clamp(ivec2(w.yz + 0.5), ivec2(0), most), 0).y > now ? 1.0 : -1.0;
        sum += dist * vote;
        votes += vote;
      }
    }
    gap = abs(gap);
    if (stage > 0.5 && stage < 1.5) {
      here = step(now, me.y); there = step(now, you.y);
      kept = abs(votes) > 3.5 ? step(0.0, votes) : clamp(0.5 + sum / px, 0.0, 1.0);
      open = smoothstep(0.0, 0.30, now - me.x) * here;
      lift = open * smoothstep(me.y - 0.30, me.y, now);
      curl = vec2(cos(me.z), sin(me.z)) * lift * 0.55 * me.w - toGap * exp(-gap / 0.011) * open * (0.15 + 0.5 * lift);
      age = max(now - me.y, 0.0);
    }
  }
  // The water strikes the face: on the flanks of a letter the scale holds, and it tears along the worn edge.
  float torn = clamp(0.5 - (sd + wall * 0.55 + (s.w - 0.5) * wall * 0.7) / px, 0.0, 1.0);
  float whole = kept;
  kept = mix(1.0, kept, torn);
  float ox = stage < 1.5 ? 0.0 : clamp(k.z + (s.w - 0.5) * 0.10 * step(0.02, k.z), 0.0, 1.0);
  float black = max(smoothstep(0.30, 0.85, ox), kept);
  float bare = 1.0 - kept;

  /* light from the lamp and from everything that glows */
  float fall = 1.0 / (1.0 + stand.w * dot(p - stand.xy, p - stand.xy));
  float key = lamp.w * fall * K.w;
  vec2 off = max(abs(gp - 0.5) - 0.47, 0.0);
  vec3 warm = textureLod(shed, gp, 0.0).rgb * exp(-dot(off, off) * 400.0) * radiate * (1.0 - 0.75 * inside) * R.w;
  vec2 side2 = textureLod(shedFrom, gp, 0.0).xy;
  vec3 from = normalize(vec3(side2, 0.30));
  float hotness = max(skinned - 0.6, 0.0);

  vec3 crust = vec3(0.0), steel = vec3(0.0);
  if (black > 0.0) {
    /* Black oxide: next to nothing comes back by scattering; what one sees is its sheen. */
    vec3 n = normalize(vec3(-R.yz - K.xy * 0.85 - (s.xy - 0.5) * mix(0.95, 0.6, wet) - curl * 0.8, 1.0));
    vec3 h = normalize(lamp.xyz + v);
    float nl = max(dot(n, lamp.xyz), 0.0), nh = max(dot(n, h), 0.0);
    float tone = 0.15 + 1.35 * K.z * K.z + 0.75 * s.z;
    float sheen = pow(nh, mix(14.0, 50.0, wet)) * 0.55 + pow(nh, mix(70.0, 220.0, wet)) * mix(0.55, 1.5, wet);
    crust = (tint * 3.0 + 0.030) * key * (nl * 1.5 + sheen * smoothstep(0.0, 0.2, nl) * 5.5 * (0.35 + 1.3 * s.z)) * tone;
    // The dark shop, and one long window far behind it.
    vec3 r = reflect(-v, n);
    crust += (tint * 2.0 + 0.022) * card.z * (0.10 + 0.55 * smoothstep(0.10, 0.75, dot(r.xy - card.xy, lamp.xy)) * mix(0.8, 2.0, wet)) * R.w * tone;
    // The glow comes in low over the surface: every edge that faces it lights up.
    float g = max(dot(n, from), 0.0);
    crust += warm * (0.055 * g + 0.34 * pow(max(dot(n, normalize(from + v)), 0.0), mix(9.0, 40.0, wet)) * g) * tone;
    crust *= 1.0 - 0.75 * smoothstep(0.10, 0.34, hotness);
  }
  if (black < 1.0) {
    /* Bare steel: a mirror drawn out by its scratches, bent by every blow of the hammer. */
    vec4 m = textureLod(steelTile, p * 0.9, lod);
    vec3 n = normalize(vec3(-R.yz - (m.xy - 0.5) * vec2(0.10, 0.13), 1.0));
    vec3 r = reflect(-v, n);
    float shine = studio(r.xy - card.xy, mix(0.17, 0.12, wet)) * card.w;
    float nl = max(dot(n, lamp.xyz), 0.0);
    vec3 h = normalize(lamp.xyz + v);
    float edge = pow(max(dot(n, h), 0.0), 60.0) * 1.6;
    shine = shine * (0.45 + 0.55 * R.w) + (nl * nl * 0.14 + edge) * key;
    steel = vec3(0.60, 0.605, 0.615) * (0.72 + 0.55 * m.z) * shine * film(ox);
    steel += warm * 0.10 * max(dot(n, from), 0.0);
    steel *= 1.0 - 0.97 * smoothstep(0.58, 0.80, skinned);
    // What is left of the scale has a thickness: it throws a small shadow on the steel beside it.
    steel *= 1.0 - 0.7 * (1.0 - here) * there * exp(-gap / 0.0036);
  }
  vec3 c = mix(steel, crust, black);

  /*
   What the metal sends out itself. Heat knows no pattern: it is smooth from the core to the edge. Only the skin
   on it, a little colder than what it covers and in poor contact here and there, cuts it into plates.
  */
  float fresh = mix(skinned, mix(k.w, k.y, inside) + 0.05, exp(-age * 4.2) * bare);
  float cool = 1.0 - smoothstep(0.98, 1.22, fresh);
  float poor = (0.030 + 0.045 * (self - 0.5) + 0.030 * (s.w - 0.5) + 0.030 * (K.z - 0.5) + 0.20 * lift) + 0.085 * cool;
  float seenAt = fresh - poor * black * clamp(hotness * 3.0, 0.0, 1.0) * inside;
  c += seen(seenAt - cold * (1.0 - R.w)) * mix(1.0, 0.86 + 0.28 * s.z, black);
  /* cracks: the core shows between two plates */
  float grown = smoothstep(0.55, 0.95, black) * smoothstep(0.40, 0.85, inside);
  float wide = ((0.0009 + 0.0007 * cool) * smoothstep(0.15, 0.95, some) + 0.0014 * open * smoothstep(0.2, 1.0, some) + 0.0018 * lift) * (0.45 + 1.1 * s.w);
  float both = mix(1.0, there, step(0.5, stage) * step(stage, 1.5));
  float line = grown * both * (1.0 - smoothstep(wide - px * 0.7, wide + px * 0.9, gap)) * min(1.0, wide * 2.2 / px);
  c = mix(c, seen(mix(k.x, k.y, 0.85) + 0.075 - 0.05 * s.w) + vec3(0.002), line);
  // The broken edge of a flake catches the lamp.
  c += vec3(0.55) * whole * here * torn * (1.0 - there) * exp(-gap / 0.0022) * max(dot(toGap, lamp.xy), 0.0) * key * inside;

  /* the water line: a flat fan of water seen on edge, and what bounces off it */
  if (spray > 0.0) {
    float along = dot(p, jet.xy), side = dot(p, vec2(-jet.y, jet.x));
    vec4 a = textureLod(steelTile, vec2(along * 0.4 - now * 2.3, side * 0.35), 3.0), b = textureLod(scaleTile, vec2(side * 1.9, along * 0.7 - now * 2.1), 2.0);
    float far = jet.z - along + (b.w - 0.5) * 0.016;
    float w = 0.0022 + jet.w * 0.06, core = exp(-pow(far / w, 2.0));
    float mist = exp(-abs(far) / (0.018 + 0.06 * step(0.0, far) + jet.w * 0.3)) * (0.15 + 1.0 * b.z * a.z);
    vec3 water = vec3(0.95) * (0.35 + 0.65 * lamp.w * fall) + warm * vec3(0.02, 0.035, 0.035);
    c = mix(c, water, clamp(core * (0.35 + 0.9 * a.z) + mist * 0.34, 0.0, 0.94) * spray);
  }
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
uniform vec3 fall;                     // 1 to draw their shadows; how far a shadow moves for every unit of height
uniform float open;
out vec2 at; out vec4 mat; out vec4 go; out vec4 own;
void main() {
  vec2 half1 = vec2(place.w) + abs(fly.xy) * open * 0.5;
  at = corner * half1;
  vec3 p = vec3(place.xy + at, place.z);
  if (fall.x > 0.5) p = vec3(p.xy + fall.yz * p.z, 0.0);
  p -= eye;
  mat = turn; go = fly; own = who;
  float w = dot(p, camF);
  gl_Position = vec4(dot(p, camR) / lens.x, dot(p, camU) / lens.y, 0.0, w);
}`;
export const temperFlakeFrag = `#version 300 es
precision highp float;
in vec2 at; in vec4 mat; in vec4 go; in vec4 own;
out vec4 o;
uniform sampler2D cell, word, skin, scaleTile;
uniform vec4 box, landBox, lamp;
uniform float open, taps;
uniform vec3 tint, fall;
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
  if (fall.x > 0.5) { o = vec4(0.0, 0.0, 0.0, 0.62 * cover); return; }
  vec3 n = normalize(vec3(go.zw, sqrt(max(1.0 - dot(go.zw, go.zw), 0.02))));
  vec4 s = textureLod(scaleTile, mid * 0.9 + 0.31, 1.0);
  // It is no card: it came off a worn face, so it is bent, and its layers came with it.
  vec4 k = textureLod(skin, (mid - landBox.xy) * landBox.zw, 0.0);
  n = normalize(n + vec3((s.xy - 0.5) * 0.7 - k.xy * 0.9 + (mid - own.xy) * 9.0, 0.0));
  float nh = max(dot(n, normalize(lamp.xyz + vec3(0.0, 0.0, 1.0))), 0.0), nl = max(dot(n, lamp.xyz), 0.0);
  // Black on both sides. Only when a flake turns its face through the light does it flash.
  vec3 c = (vec3(0.004) + vec3(0.016) * nl + vec3(0.46) * pow(nh, 30.0) * smoothstep(0.0, 0.3, nl)) * (0.2 + 1.0 * s.z + 0.8 * k.z) * lamp.w * (tint * 3.0 + 0.030) / 0.039;
  o = vec4(toSrgb(min(c, vec3(0.9))), 1.0) * cover;
}`;
