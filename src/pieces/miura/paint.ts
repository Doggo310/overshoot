import { glslKit } from '../../core';
import { miuraSmearGlsl } from './smear';

/** Paper, light and shadow of the Miura sheet. One vertex list for panels, cut edges and the picture underneath. */
export const miuraSlots = ['place', 'flat2', 'normal', 'along', 'across', 'gaps', 'folds', 'kind', 'next'] as const;

const project = `
uniform vec3 eye, camR, camU, camF; uniform vec2 lens, aside;
vec4 project(vec3 p) {
  vec3 d = p - eye;
  float w = dot(d, camF);
  return vec4(dot(d, camR) * lens.x + aside.x * w, dot(d, camU) * lens.y + aside.y * w, (w * 41.0 - 40.0) / 39.0, w);
}`;

export const miuraVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 place;
layout(location = 1) in vec2 flat2;
layout(location = 2) in vec3 normal;
layout(location = 3) in vec3 along;
layout(location = 4) in vec3 across;
layout(location = 5) in vec4 gaps;
layout(location = 6) in vec4 folds;
layout(location = 7) in float kind;
out vec3 vPlace, vNormal, vAlong, vAcross;
out vec2 vFlat;
out vec4 vGaps, vFolds;
out float vKind;
${project}
void main() {
  vPlace = place; vFlat = flat2; vNormal = normal; vAlong = along; vAcross = across; vGaps = gaps; vFolds = folds; vKind = kind;
  gl_Position = project(place);
}`;

const later = `
uniform vec3 eye2, camR2, camU2, camF2;
vec4 projectLater(vec3 p) { vec3 d = p - eye2; return vec4(dot(d, camR2) * lens.x, dot(d, camU2) * lens.y, 0.0, dot(d, camF2)); }`;

/** How far every point of the paper and of the table travels until the next moment. */
export const miuraMoveVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 place;
layout(location = 8) in vec3 next;
out vec4 a, b;
${project}${later}
void main() { a = project(place); b = projectLater(next); gl_Position = a; }`;
export const miuraMoveFrag = `#version 300 es
precision highp float;
in vec4 a, b; out vec4 o;
${miuraSmearGlsl}
void main() { o = smearOf(a, b); }`;
export const miuraMoveGroundFrag = `#version 300 es
precision highp float;
in vec2 at; out vec4 o;
uniform float thick;
${project}${later}${miuraSmearGlsl}
void main() {
  vec3 d = camF + camR * at.x / lens.x + camU * at.y / lens.y;
  vec3 p = eye + d * ((-thick - eye.z) / d.z);
  o = smearOf(vec4(at, 0.0, 1.0), projectLater(p));
}`;

/** The same vertices seen from the lamp: only depth is kept. */
export const miuraLampVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 place;
uniform vec3 lampR, lampU, lampF; uniform vec4 box; uniform vec2 deep;
void main() {
  vec2 q = (vec2(dot(place, lampR), dot(place, lampU)) - box.xy) / box.zw;
  gl_Position = vec4(q * 2.0 - 1.0, (dot(place, lampF) - deep.x) / deep.y * 2.0 - 1.0, 1.0);
}`;
export const miuraNoneFrag = `#version 300 es
precision mediump float;
void main() {}`;

/** Straight down on the ground: how close the paper is above every spot. */
export const miuraFootVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 place;
uniform float spread;
out float high;
void main() { high = place.z; gl_Position = vec4(place.xy / spread, 0.0, 1.0); }`;
export const miuraFootFrag = `#version 300 es
precision highp float;
in float high; out vec4 o;
void main() { o = vec4(exp(-max(high, 0.0) * 14.0), exp(-max(high, 0.0) * 3.5), 0.0, 1.0); }`;
export const miuraBlurFrag = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D src; uniform vec2 dir; out vec4 o;
void main() {
  vec4 s = vec4(0.0); float n = 0.0;
  for (int i = -7; i <= 7; i++) {
    float x = float(i) / 3.2; float w = exp(-0.5 * x * x);
    s += texture(src, uv + dir * float(i)) * w; n += w;
  }
  o = s / n;
}`;

const light = `
uniform sampler2D lampMap;
uniform vec3 toLamp, lampR, lampU, lampF; uniform vec4 box; uniform vec2 deep;
uniform float turn, live, doors;
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
/** Barn doors: while the sheet is packed the lamp is cut down to a lane across the table. */
float lane(vec3 p) {
  float w = dot(p, lampR * 0.95 + lampU * 0.31);
  return 1.0 - doors * (1.0 - smoothstep(-0.62, -0.5, w) * (1.0 - smoothstep(0.52, 0.72, w)));
}
/** Share of the big lamp that reaches a point: the further the blocker, the softer the edge. */
float lit(vec3 p, float bias) {
  vec2 q = (vec2(dot(p, lampR), dot(p, lampU)) - box.xy) / box.zw;
  if (q.x <= 0.0 || q.y <= 0.0 || q.x >= 1.0 || q.y >= 1.0) return 1.0;
  float z = min((dot(p, lampF) - deep.x - bias) / deep.y, 0.9999);
  float a0 = (grain(gl_FragCoord.xy) + turn) * 6.2831853;
  float sum = 0.0, hits = 0.0;
  for (int i = 0; i < SEEK; i++) {
    float r = sqrt((float(i) + 0.5) / float(SEEK)) * 0.07, a = a0 + float(i) * 2.399963;
    float s = textureLod(lampMap, q + vec2(cos(a), sin(a)) * r / box.zw, 0.0).r;
    if (s < z) { sum += s; hits += 1.0; }
  }
  if (hits < 0.5) return 1.0;
  float wide = clamp((z - sum / hits) * deep.y * 0.2, 0.0025, 0.07);
  float open = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float r = sqrt((float(i) + 0.5) / float(TAPS)) * wide, a = a0 + float(i) * 2.399963;
    open += step(z, textureLod(lampMap, q + vec2(cos(a), sin(a)) * r / box.zw, 0.0).r);
  }
  return open / float(TAPS);
}`;

export const miuraFrag = (taps: number) => `#version 300 es
precision highp float;
precision highp sampler2D;
#define TAPS ${taps}
#define SEEK ${taps > 8 ? 16 : 6}
in vec3 vPlace, vNormal, vAlong, vAcross;
in vec2 vFlat;
in vec4 vGaps, vFolds;
in float vKind;
uniform sampler2D print, tooth;
uniform vec3 eye, lining;
uniform vec2 cell, paper; uniform float sheen, wear, hands;
out vec4 o;
${glslKit}
${light}
vec3 inks(vec4 c) { return toLinear(c.rgb + (1.0 - c.a)); }
/** Part of the sky that the next panel takes away, for a point d from a valley that opens by w. */
float hidden(float d, float fold, float size) {
  if (fold < 0.02) return 0.0;
  float w = 3.14159265 - min(fold, 3.1);
  return 0.5 - 0.5 * cos(atan(size * sin(w), d - size * cos(w)));
}
void main() {
  vec3 V = normalize(eye - vPlace);
  vec3 N = normalize(vNormal);
  // A panel seen edge-on may bend away from its own mean normal, so its winding decides which side shows.
  float side = (gl_FrontFacing ? 1.0 : -1.0) * hands;
  if (vKind > 0.5) side = dot(N, V) < 0.0 ? -1.0 : 1.0;
  vec3 face = N * side;
  vec3 A = normalize(vAlong), B = normalize(vAcross);
  vec3 op = normalize(B - A * dot(A, B)), oq = normalize(A - B * dot(A, B));
  vec4 k = vFolds * side;
  bool cut = vKind > 0.5;
  vec4 fibre = texture(tooth, vFlat * paper);

  vec3 n = face;
  vec4 bend = cut ? vec4(0.0) : clamp(k * 0.5, -1.2, 1.2) * pow(clamp(1.0 - vGaps / 0.0075, 0.0, 1.0), vec4(1.5));
  n += op * (tan(bend.x) - tan(bend.y)) + oq * (tan(bend.z) - tan(bend.w));
  n = normalize(n + (op * (fibre.r - 0.5) + oq * (fibre.g - 0.5)) * 0.09 * live);

  vec3 ink = inks(texture(print, vFlat));
  if (side < 0.0) ink = lining * (0.94 + 0.12 * fibre.b);
  if (cut) ink = mix(vec3(0.62), lining, smoothstep(0.35, 0.6, vGaps.x));

  // Where paper is folded its fibres break and the white core shows.
  vec4 near = clamp(1.0 - vGaps / (0.0012 + 0.0026 * fibre.b), 0.0, 1.0) * clamp(abs(vFolds) * 1.0 - 0.3, 0.0, 1.0);
  float worn = cut ? 0.0 : max(max(near.x, near.y), max(near.z, near.w)) * smoothstep(0.35, 0.75, fibre.g + 0.12);
  ink = mix(ink, side < 0.0 ? mix(lining, vec3(0.8), 0.35) : vec3(0.82), worn * wear * 0.55);

  vec4 shut = cut ? vec4(0.0) : vec4(hidden(vGaps.x, k.x, cell.x), hidden(vGaps.y, k.y, cell.x), hidden(vGaps.z, k.z, cell.y), hidden(vGaps.w, k.w, cell.y));
  float open = (1.0 - max(shut.x, shut.y)) * (1.0 - max(shut.z, shut.w));
  vec3 sky = vec3(0.5 + 0.5 * n.z);
  // What the neighbour takes from the sky it gives back in its own colour.
  vec3 back = inks(textureLod(print, vFlat, 5.0));
  if (side < 0.0) back = lining;
  vec3 ambient = sky * open + back * (1.0 - open) * (side < 0.0 ? 1.7 : 0.75);
  float facing = max(dot(n, toLamp), 0.0) * smoothstep(-0.02, 0.12, dot(face, toLamp));
  float shadow = facing > 0.0 ? lit(vPlace + face * 0.004, 0.003) * lane(vPlace) : 0.0;
  vec3 power = 0.4 * ambient + 0.6 * facing / toLamp.z * shadow;
  vec3 c = ink * mix(vec3(1.0), power * 0.84, live);

  // A long soft box above and a thin strip behind: every panel catches them at its own angle.
  vec3 R = reflect(-V, n);
  vec3 S = normalize(vec3(-toLamp.x * 0.5, 0.62, 0.62));
  vec3 X = normalize(cross(vec3(0.0, 1.0, 0.0), S)), Y = cross(S, X);
  float f = max(dot(R, S), 0.001);
  vec2 at = vec2(dot(R, X), dot(R, Y)) / f;
  float rough = 0.34 - 0.2 * sheen;
  float boxed = (1.0 - smoothstep(0.75 - rough, 0.75 + rough, abs(at.x))) * (1.0 - smoothstep(0.24 - rough, 0.24 + rough, abs(at.y))) * step(0.01, dot(R, S));
  float fresnel = 0.04 + 0.6 * pow(1.0 - max(dot(n, V), 0.0), 5.0);
  c += vec3(boxed * (0.35 + fresnel * 2.0) * sheen * 0.42 * open * (0.4 + 0.6 * shadow)) * live;

  // Whites keep a shoulder while the lamp is on them and are exactly white again at rest.
  vec3 over = 0.72 + 0.28 * (1.0 - exp(-(max(c, 0.72) - 0.72) / 0.36));
  c = mix(c, mix(c, over, step(0.72, c)), live);
  o = vec4(c, 1.0);
}`;

export const miuraGroundVert = `#version 300 es
precision highp float;
out vec2 at;
void main() {
  at = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
  gl_Position = vec4(at, 1.0, 1.0);
}`;
export const miuraGroundFrag = (taps: number) => `#version 300 es
precision highp float;
precision highp sampler2D;
#define TAPS ${taps}
#define SEEK ${taps > 8 ? 16 : 6}
in vec2 at; out vec4 o;
uniform sampler2D foot, tooth;
uniform vec3 eye, camR, camU, camF, ground; uniform vec2 lens; uniform float spread, thick;
${light}
void main() {
  vec3 d = camF + camR * at.x / lens.x + camU * at.y / lens.y;
  vec3 p = eye + d * ((-thick - eye.z) / d.z);
  vec4 f = texture(foot, p.xy / spread * 0.5 + 0.5);
  float open = (1.0 - 0.62 * f.r) * (1.0 - 0.5 * f.g);
  float open1 = lit(p, 0.002);
  // Four neighbours looked in different directions: share what they found.
  vec2 odd = mod(floor(gl_FragCoord.xy), 2.0) - 0.5;
  open1 = clamp(open1 - dFdx(open1) * odd.x, 0.0, 1.0);
  open1 = clamp(open1 - dFdy(open1) * odd.y, 0.0, 1.0);
  float shadow = open1 * lane(p);
  // One lamp: brighter on its side, falling off across the floor.
  vec2 pool = p.xy - toLamp.xy * 0.4;
  float fall = 1.0 / (1.0 + dot(pool, pool) * 0.9);
  float mottle = 1.0 + (texture(tooth, p.xy * 1.7).b - 0.5) * 0.07;
  o = vec4(ground * mottle * (0.2 * open * (0.4 + 0.6 * fall) + 1.0 * fall * shadow * (0.5 + 0.5 * open)), 0.5); // the table has nothing sharp on it: its grain may be smoothed
}`;

/** Paper tooth, baked once: two directions of slope and the fibres themselves. */
export const miuraToothFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
float hash(vec2 p, float m) { p = mod(p, m); vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float value(vec2 p, float m) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i, m), hash(i + vec2(1.0, 0.0), m), f.x), mix(hash(i + vec2(0.0, 1.0), m), hash(i + 1.0, m), f.x), f.y);
}
float paper(vec2 p) { return value(p * 64.0, 64.0) * 0.4 + value(p * vec2(256.0, 128.0), 256.0) * 0.35 + value(p * vec2(128.0, 256.0) + 7.0, 256.0) * 0.25; }
void main() {
  float e = 1.0 / 512.0, h = paper(uv);
  o = vec4(0.5 + (paper(uv + vec2(e, 0.0)) - h) * 1.6, 0.5 + (paper(uv + vec2(0.0, e)) - h) * 1.6, clamp((h - 0.5) * 1.6 + 0.5, 0.0, 1.0), 1.0);
}`;

export const miuraRestFrag = `#version 300 es
precision highp float;
in vec2 uv; uniform sampler2D src; out vec4 o;
void main() { o = textureLod(src, vec2(uv.x, 1.0 - uv.y), 0.0); }`;
