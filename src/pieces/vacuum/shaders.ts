import { glslKit } from '../../core';

/* Heights travel in two halves, a coarse step and the rest, so that 16-bit targets lose nothing. */
const vacuumPack = `
vec2 pack(float h) { float a = floor(h * 128.0) / 128.0; return vec2(a, h - a); }
float unpack(vec4 c) { return c.x + c.y; }
`;

/** The simulated skin between its nodes: a cubic B-spline, height with its slope, and the way it is moving. */
const vacuumCoarse = `
uniform sampler2D nodes;               // height, speed, wanted curvature
uniform vec2 grid;
vec4 cubic(float f) { float g = 1.0 - f; return vec4(g * g * g, 3.0 * f * f * f - 6.0 * f * f + 4.0, 3.0 * g * g * g - 6.0 * g * g + 4.0, f * f * f) / 6.0; }
vec3 nodesAt(vec2 uv) {
  vec2 p = uv * grid - 0.5, c = floor(p), f = p - c;
  vec4 wx = cubic(f.x), wy = cubic(f.y);
  vec3 s = vec3(0.0);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    ivec2 k = clamp(ivec2(c) + ivec2(i - 1, j - 1), ivec2(0), ivec2(grid) - 1);
    s += texelFetch(nodes, k, 0).xyz * (wx[i] * wy[j]);
  }
  return s;
}
`;

/** From the simulation's grid to the fine one. */
export const vacuumRiseFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D bed;
uniform float moment;                  // seconds since the simulated state
out vec4 o;
${vacuumPack}${vacuumCoarse}
void main() {
  vec3 s = nodesAt(uv);
  vec2 under = texelFetch(bed, ivec2(gl_FragCoord.xy), 0).xy;
  o = vec4(pack(mix(max(s.x + s.y * moment, under.x), under.x, max(-under.y, 0.0))), s.z, s.y);
}`;

/** One round of relaxation against the letters as they really are: what the coarse grid could not know. */
export const vacuumEaseFrag = `#version 300 es
precision highp float;
uniform sampler2D skin, bed;
uniform float cell;                    // width of a texel, squared, over four
uniform float reach;                   // how far away the neighbours are: wide steps first, they carry further
uniform float loose;                   // 1 = the letters no longer push back
out vec4 o;
${vacuumPack}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), top = textureSize(skin, 0) - 1;
  int k = int(reach);
  ivec4 q = clamp(p.xxyy + ivec4(-k, k, -k, k), ivec4(0), top.xxyy);
  vec4 c = texelFetch(skin, p, 0);
  float a = unpack(texelFetch(skin, ivec2(q.x, p.y), 0) + texelFetch(skin, ivec2(q.y, p.y), 0) + texelFetch(skin, ivec2(p.x, q.z), 0) + texelFetch(skin, ivec2(p.x, q.w), 0));
  vec2 under = texelFetch(bed, p, 0).xy;
  // Going only four fifths of the way keeps neighbours from taking turns.
  float want = mix(unpack(c), a * 0.25 - c.z * cell * reach * reach, 0.8);
  float h = mix(max(want, under.x - loose), under.x, max(-under.y, 0.0));   // glued to the frame where that is below nought
  o = vec4(pack(h), c.zw);
}`;

/** Foil does not stretch, it creases: planes that meet in sharp lines, folded into one another. Worked out once. */
export const vacuumCreaseFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec2 size;
uniform float seed;
out vec4 o;
void main() {
  vec2 p = uv * size * 3.2 + seed * 3.7;
  float h = 0.0, k = 1.0;
  for (int i = 0; i < 7; i++) {
    float a = 1.1 + float(i) * 2.39996 + seed;
    vec2 d = vec2(cos(a), sin(a));
    float x = dot(p, d) + 0.37 * float(i), tri = abs(fract(x) - 0.5);
    h += tri * k;
    p += d.yx * vec2(-1.0, 1.0) * tri * 0.62;     // the next fold bends at this one
    p *= 1.22;
    k *= 0.80;
  }
  o = vec4(h * 0.25, 0.0, 0.0, 1.0);
}`;

/** Slopes of the finished skin, folds included. */
export const vacuumSlopeFrag = `#version 300 es
precision highp float;
uniform sampler2D skin, folds, bed;
uniform vec2 texel;                    // of the maps, in stage units
uniform float crease, flat_;           // depth of the creases, and the height at which there are none
out vec4 o;
${vacuumPack}
float at(ivec2 p) { p = clamp(p, ivec2(0), textureSize(skin, 0) - 1); return unpack(texelFetch(skin, p, 0)); }
float fold(ivec2 p) { return textureLod(folds, (vec2(p) + 0.5) / vec2(textureSize(skin, 0)), 0.0).x * (0.12 + 0.88 * smoothstep(0.03, 0.14, abs(flat_ - at(p)))); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  float h = at(p);
  /* measured over three rows at a time, so that no single texel can catch the light */
  float a = at(p + ivec2(-1, 1)), b = at(p + ivec2(1, 1)), c = at(p + ivec2(-1, -1)), d = at(p + ivec2(1, -1));
  vec2 g = vec2((at(p + ivec2(1, 0)) - at(p - ivec2(1, 0))) * 2.0 + b - a + d - c, (at(p + ivec2(0, 1)) - at(p - ivec2(0, 1))) * 2.0 + a - c + b - d) / (8.0 * texel);
  vec2 under = texelFetch(bed, p, 0).xy;
  float touch = exp(-60.0 * max(h - under.x, 0.0)) * max(under.y, 0.0);   // how closely it lies on a letter
  // Pressed onto a letter, foil is ironed flat.
  if (crease > 0.0) g += vec2(fold(p + ivec2(1, 0)) - fold(p - ivec2(1, 0)), fold(p + ivec2(0, 1)) - fold(p - ivec2(0, 1))) / (2.0 * texel) * crease * (1.0 - 0.72 * touch);
  o = vec4(g, h, touch);
}`;

/** How much of the lamp and of the room each place can see: a walk towards the light, and a look around.
    And how much its slope changes while the shutter is open. */
export const vacuumShadeFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D slopes, nodes;
uniform vec2 size, grid;
uniform vec3 toLight;
uniform float open;                    // seconds the shutter is open
out vec4 o;
float speed(vec2 p) {
  p = clamp(p * grid - 0.5, vec2(0.0), grid - 1.001);
  ivec2 c = ivec2(p);
  vec2 f = p - vec2(c);
  return mix(mix(texelFetch(nodes, c, 0).y, texelFetch(nodes, c + ivec2(1, 0), 0).y, f.x), mix(texelFetch(nodes, c + ivec2(0, 1), 0).y, texelFetch(nodes, c + ivec2(1, 1), 0).y, f.x), f.y);
}
void main() {
  float h = textureLod(slopes, uv, 0.0).z, lit = 1.0;
  float rise = toLight.z / length(toLight.xy);
  vec2 way = normalize(toLight.xy);
  for (int i = 0; i < 16; i++) {
    float far = 0.008 + 0.0148 * float(i);
    float over = textureLod(slopes, uv + way * far / size, 0.0).z - h - rise * far;
    lit = min(lit, 0.5 - over / (far * 0.55 + 0.004));
  }
  vec2 e = 1.0 / grid;
  float shut = 0.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.39996, r = 0.018 + 0.0085 * float(i);
    shut += clamp((textureLod(slopes, uv + vec2(cos(a), sin(a)) * r / size, 0.0).z - h) / r - 0.06, 0.0, 1.4);
  }
  o = vec4(clamp(lit, 0.0, 1.0), exp(-shut / 12.0 * 2.6),
    vec2(speed(uv + vec2(e.x, 0.0)) - speed(uv - vec2(e.x, 0.0)), speed(uv + vec2(0.0, e.y)) - speed(uv - vec2(0.0, e.y))) / (2.0 * e * size) * open);
}`;

export const vacuumVert = `#version 300 es
layout(location = 0) in vec2 at;       // 0..1 over the maps
uniform sampler2D slopes;
uniform vec2 size;
uniform vec3 eye, camR, camU, camF;
uniform vec2 lens;
out vec2 uv;
out vec3 pos;
void main() {
  // The sheet goes on beyond the maps, for a camera that looks past them.
  vec2 far = (at - 0.5) * 1.2;
  uv = clamp(far + 0.5, 0.002, 0.998);
  pos = vec3(far * size, textureLod(slopes, uv, 0.0).z);
  vec3 d = pos - eye;
  float w = dot(d, camF);
  gl_Position = vec4(dot(d, camR) * lens.x, dot(d, camU) * lens.y, (w - length(eye)) * 0.4, w);
}`;

/** Thin rubber under studio light. */
export const vacuumFrag = `#version 300 es
precision highp float;
in vec2 uv;
in vec3 pos;
uniform sampler2D slopes, shade;
uniform vec3 eye, toLight, tint;
uniform vec4 box, strip;               // lamps, as rectangles above the stage: middle, half size
uniform vec4 fill;                     // a second, dim lamp: middle, half width, strength
uniform vec4 lamp;                     // their turn (cos, sin), their height, strength of the light
uniform vec3 stuff;                    // roughness, metal, how much light passes through
out vec4 o;
${glslKit}
float side(float x, float half_, float w) { return clamp((x + half_) / w + 0.5, 0.0, 1.0) - clamp((x - half_) / w + 0.5, 0.0, 1.0); }
float pane(vec2 q, vec4 r, vec2 w) { q -= r.xy; return side(q.x, r.z, w.x) * side(q.y, r.w, w.y); }
vec2 turned(vec2 q) { return vec2(q.x * lamp.x + q.y * lamp.y, q.y * lamp.x - q.x * lamp.y); }
void main() {
  vec4 s = textureLod(slopes, uv, 0.0);
  vec3 V = normalize(eye - pos);
  vec3 N = normalize(vec3(-s.xy, 1.0));
  float nv = max(dot(N, V), 0.02);
  vec4 sh = textureLod(shade, uv, 0.0);
  vec3 R = reflect(-V, N), Rb = R;
  if (dot(sh.zw, sh.zw) > 1e-6) Rb = reflect(-V, normalize(vec3(-s.xy - sh.zw, 1.0)));

  /* where the reflected ray crosses the plane the lamps hang in; the whole path of an open shutter in one go */
  float up = max(R.z, 0.03), upB = max(Rb.z, 0.03), rise = lamp.z - pos.z;
  vec2 q = turned(pos.xy + R.xy / up * rise), qb = turned(pos.xy + Rb.xy / upB * rise);
  /* How far the reflection runs within one pixel. Taken from the slopes on either side: where the skin leaves the floor
     it turns so fast that the difference between two pixels of a pair says something else in every pair. */
  vec2 along = dFdx(uv), upon = dFdy(uv);
  vec2 d1 = textureLod(slopes, uv + along + upon * 0.8, 0.0).xy - s.xy, d2 = textureLod(slopes, uv + along * 0.8 - upon, 0.0).xy - s.xy;
  vec2 spread = (abs(turned(d1)) + abs(turned(d2))) * 1.5 * rise / up + fwidth(pos.x) * 2.4 + stuff.x * rise / up * 1.3 + 0.012;
  vec2 w = spread + abs(qb - q);
  vec2 mid = (q + qb) * 0.5;
  float hot = pane(mid, box, w) * (0.42 + 0.58 * smoothstep(-1.3, 1.1, (mid.y - box.y) / box.w));
  float line = pane(mid, strip, w);
  // Across from the key hangs a large silk that only fades in: it gives a face something to reflect where the key ends.
  vec2 far_ = (mid - fill.xy) / fill.z;
  float silk = fill.w * smoothstep(1.0, 0.0, length(far_)) * (0.55 + 0.45 * smoothstep(-0.9, 0.7, far_.y));
  float seen = smoothstep(0.03, 0.14, R.z);
  /* the room: a dark studio, a pale wall on one side that ends in a horizon */
  float tall = R.z, soft = fwidth(tall) + 0.02 + stuff.x;
  float wall = smoothstep(0.06 - soft, 0.06 + soft, tall) * (1.0 - smoothstep(0.10, 0.62, tall));
  float turn_ = dot(normalize(R.xy + 1e-5), vec2(0.55, -0.83));
  float room = 0.035 + wall * (0.10 + 0.55 * smoothstep(-0.2, 0.9, turn_)) + 0.05 * smoothstep(0.5, 1.0, tall);
  room += stuff.y * (0.05 + 0.42 * smoothstep(-1.6, 2.6, mid.y - mid.x * 0.6)) * seen;   // bare metal shows everything there is: hang a silk for it
  float light = (hot * 25.0 + line * 17.0 + silk) * seen * mix(1.0, 0.055, stuff.y);

  /* skin */
  float stretch = sqrt(1.0 + dot(s.xy, s.xy));
  vec3 own = tint;
  float thin = 1.0 - 1.0 / stretch;
  float nl = dot(N, toLight);
  float key = max((nl + 0.18) / 1.18, 0.0) * mix(0.06, 1.0, sh.x);
  vec2 far = pos.xy - vec2(box.x * lamp.x - box.y * lamp.y, box.y * lamp.x + box.x * lamp.y);
  float fall = 1.0 / (1.0 + 0.62 * dot(far, far));
  float touch = s.w;
  vec3 through = (own * 0.9 + 0.03) * stuff.z * (0.30 * touch + 0.5 * thin);
  vec3 body = own * (key * fall * 0.80 + 0.045 * sh.y * (0.5 + 0.5 * N.z)) + through * (0.35 + 0.65 * key) * fall;
  float g1 = 1.0 - nv, g5 = g1 * g1 * g1 * g1 * g1, F = 0.043 + 0.957 * g5;
  float block = mix(0.1, 1.0, sh.y);
  vec3 mirror = mix(vec3(F), tint + (1.0 - tint) * g5, stuff.y);
  vec3 c = body * (1.0 - stuff.y) + mirror * ((light * mix(0.35, 1.0, block) + room * block) * lamp.w + own * 0.12 * (1.0 - sh.y));

  float m = max(c.r, max(c.g, c.b)), t = m < 0.7 ? m : 0.7 + 0.3 * (1.0 - exp(-(m - 0.7) / 0.3));
  c = mix(c * (t / max(m, 1e-4)), vec3(t), smoothstep(0.75, 1.7, m) * 0.9);
  o = vec4(toSrgb(c) + dither(gl_FragCoord.xy), 1.0);
}`;
