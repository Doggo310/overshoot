import { glslKit } from '../../core';

/** Most letters one mesh carries. */
export const MOCHI_MAX = 32;

/* Shared by every pass that draws the dough: smooth skinning by position and deformation gradient. */
const skin = `
uniform highp sampler2D nodes;
uniform float lag, puff;
layout(location = 0) in vec4 rest;     // x, y, swell, body
layout(location = 1) in vec2 pixel;
layout(location = 2) in vec4 n0;
layout(location = 3) in vec4 n1;
layout(location = 4) in vec4 w0;
layout(location = 5) in vec4 w1;
layout(location = 6) in float side;
vec4 cellAt(int i) { return texelFetch(nodes, ivec2(i & 511, i >> 9), 0); }
void bend(float n, float w, inout vec2 p, inout vec4 f) {
  if (w <= 0.0) return;
  int i = int(n) * 2;
  vec4 a = cellAt(i), b = cellAt(i + 1);
  p += w * (a.xy + a.zw * lag);
  f += w * b;
}
/* World position of this vertex; f = deformation gradient (row major), thick = how much it bulges. */
vec3 dough(out vec4 f, out float thick) {
  vec2 p = vec2(0); f = vec4(0);
  for (int k = 0; k < 4; k++) bend(n0[k], w0[k], p, f);
  for (int k = 0; k < 4; k++) bend(n1[k], w1[k], p, f);
  p += vec2(dot(f.xy, rest.xy), dot(f.zw, rest.xy));
  thick = pow(clamp(f.x * f.w - f.y * f.z, 0.3, 2.6), -0.7);
  return vec3(p, side * puff * thick * sqrt(rest.z));
}`;

export const mochiDepthVert = `#version 300 es
precision highp float;${skin}
uniform vec4 lx, ly, lz;   // light space rows
void main() {
  vec4 f; float t;
  vec4 p = vec4(dough(f, t), 1.0);
  gl_Position = vec4(dot(lx, p), dot(ly, p), dot(lz, p), 1.0);
}`;
export const mochiDepthFrag = `#version 300 es
precision mediump float;
void main() {}`;

/** Straight-on map of the letters: colour and height. Blurred, it answers "what is near this point?" */
export const mochiFrontVert = `#version 300 es
precision highp float;${skin}
uniform vec4 frame;        // x0, y0, width, height
uniform vec3 tint[${MOCHI_MAX}];
out vec4 v;
void main() {
  vec4 f; float t;
  vec3 p = dough(f, t);
  v = vec4(tint[int(rest.w)], p.z);
  gl_Position = vec4((p.xy - frame.xy) / frame.zw * 2.0 - 1.0, 0.0, 1.0);
}`;
export const mochiFrontFrag = `#version 300 es
precision highp float;
in vec4 v; out vec4 o;
void main() { o = vec4(v.rgb, 0.25 + v.a); }`;

export const mochiBlurFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src;
uniform vec2 dir;
void main() {
  vec4 c = vec4(0); float s = 0.0;
  for (int i = -6; i <= 6; i++) { float x = float(i) / 3.0, w = exp(-0.5 * x * x); c += w * texture(src, uv + dir * float(i)); s += w; }
  o = c / s;
}`;

/* Everything that both the dough and the ground need to know about light. */
const light = `
uniform sampler2D shadowMap, near1, near2;
uniform vec4 lx, ly, lz, frame;
uniform vec3 toLight, eye;
uniform vec3 ground;
uniform float shade, turnBy, flour, taps, span;
${glslKit}
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
/* Loose grains: one per cell, some missing. */
float grains(vec2 p, float some) {
  vec2 i = floor(p), f = fract(p) - 0.5;
  vec2 o = vec2(h21(i + 3.1), h21(i + 7.7)) - 0.5;
  float r = 0.08 + 0.2 * h21(i + 1.3);
  return step(h21(i + 9.2), some) * smoothstep(r, r * 0.35, length(f - o * 0.5));
}
vec4 close1(vec2 p) { return texture(near1, (p - frame.xy) / frame.zw); }
vec4 close2(vec2 p) { return texture(near2, (p - frame.xy) / frame.zw); }
/* Shadow of a wide softbox: sharp where things touch, wide where they do not. */
float keyShadow(vec3 p) {
  vec4 q = vec4(p, 1.0);
  vec3 s = vec3(dot(lx, q), dot(ly, q), dot(lz, q)) * 0.5 + 0.5;
  if (s.x < 0.0 || s.y < 0.0 || s.x > 1.0 || s.y > 1.0 || s.z > 1.0) return 1.0;
  vec2 unit = vec2(length(lx.xyz), length(ly.xyz)) * 0.5;   // em to map
  float depth = 2.0 / length(lz.xyz);                       // map to em
  float a = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) + turnBy) * 6.2831853;
  float found = 0.0, sum = 0.0;
  for (float i = 0.5; i < 8.0; i++) {
    float r = sqrt(i / 8.0) * 0.26, t = i * 2.3999632 + a;
    float z = textureLod(shadowMap, s.xy + vec2(cos(t), sin(t)) * r * unit, 0.0).r;
    if (z < s.z - 0.006) { found++; sum += z; }
  }
  if (found < 0.5) return 1.0;
  float wide = clamp((s.z - sum / found) * depth * 0.42, 0.012, 0.5);
  float lit = 0.0;
  for (float i = 0.5; i < taps; i++) {
    float r = sqrt(i / taps) * wide, t = i * 2.3999632 + a;
    lit += step(s.z - 0.004 - r * 0.02, textureLod(shadowMap, s.xy + vec2(cos(t), sin(t)) * r * unit, 0.0).r);
  }
  return lit / taps;
}
vec3 shoulder(vec3 c) { return mix(c, 0.78 + 0.22 * (1.0 - exp(-(c - 0.78) / 0.22)), step(0.78, c)); }
`;

const view = `
uniform vec3 eye0, camR, camU, camF;
uniform vec3 lens;         // focal / aspect, focal, -
uniform vec2 jitter;
vec4 project(vec3 p) {
  vec3 q = p - eye0;
  float w = dot(q, camF);
  return vec4(vec2(dot(q, camR) * lens.x, dot(q, camU) * lens.y) + jitter * w, (w - 1.0) / 60.0 * 2.0 * w - w, w);
}`;

export const mochiGroundFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
${light}
uniform vec3 camR, camU, camF, lens;
uniform vec2 jitter;
uniform float solid;
void main() {
  vec2 q = (uv * 2.0 - 1.0 - jitter) / lens.xy;
  vec3 rd = normalize(camF + camR * q.x + camU * q.y);
  float t = rd.y < -0.001 ? -eye.y / rd.y : 1e3;
  t = min(t, 1e3);
  vec3 p = eye + rd * t;
  // The sweep: the floor curves up into the backdrop without a line.
  float back = smoothstep(0.34, 0.02, -rd.y);
  float pooled = exp(-dot(vec2(p.x, p.z * 1.3) / span, vec2(p.x, p.z * 1.3) / span) * 0.45);
  vec3 base = ground * (0.90 + 0.17 * pooled);
  base = mix(base, mix(ground, vec3(1.0), 0.55), back * 0.85);
  float fall = 1.0;
  vec3 tone = vec3(1.0), glow = vec3(0.0);
  if (-p.z < 6.0) {
    float z = abs(p.z);
    // What stands close by takes light from the dome and gives some of its own colour back.
    vec4 a = close1(vec2(p.x, 0.05)), b = close2(vec2(p.x, 0.22));
    float touch = smoothstep(0.0, 0.3, a.a) * exp(-z * z / 0.022);
    float stand = smoothstep(0.0, 0.42, b.a) * exp(-z / 0.42);
    float ao = (1.0 - 0.72 * touch * shade) * (1.0 - 0.5 * stand * shade);
    float key = mix(1.0, keyShadow(p + vec3(0.0, 0.004, 0.0)), shade * smoothstep(6.0, 4.0, -p.z));
    vec3 dim = ground * vec3(0.46, 0.55, 0.72) * 0.9;
    tone = mix(dim + 0.06, vec3(1.0), key) * mix(ground * 0.6, vec3(1.0), ao);
    fall = key * ao;
    glow = b.rgb * exp(-z / 0.42) * 0.17 * ground;
    // A dusting of flour where the letters come down.
    float zone = exp(-z * z / 0.10) * smoothstep(span + 0.9, span - 0.4, abs(p.x));
    float drift = smoothstep(0.35, 0.85, vnoise(p.xz * vec2(3.0, 6.0) + 3.0));
    float grain = grains(p.xz * 38.0, 0.12 + 0.5 * drift) * 0.8 + grains(p.xz * 71.0 + 5.0, 0.2 + 0.6 * drift) * 0.6 + 0.35 * drift * vnoise(p.xz * 24.0);
    base = mix(base, vec3(0.97), clamp(grain * zone * flour * 0.62, 0.0, 0.8));
  }
  if (solid > 0.5) o = vec4(shoulder(base * tone + glow), 1.0);
  else o = vec4(0.0, 0.0, 0.0, clamp((1.0 - fall) * 0.62, 0.0, 1.0));
}`;

export const mochiVert = `#version 300 es
precision highp float;${skin}
${view}
uniform vec3 tint[${MOCHI_MAX}];
out vec3 at;
out vec2 tex;
out vec4 grad;
out float bulge;
flat out vec3 own;
flat out vec2 who;
void main() {
  vec4 f; float t;
  at = dough(f, t);
  // Inverse transpose of the deformation carries gradients from the rest shape to the present.
  float d = max(f.x * f.w - f.y * f.z, 0.15);
  grad = vec4(f.w, -f.z, -f.y, f.x) / d;
  bulge = t;
  tex = pixel;
  own = tint[int(rest.w)];
  who = vec2(rest.w, side);
  gl_Position = project(at);
}`;

export const mochiFrag = `#version 300 es
precision highp float;
in vec3 at; in vec2 tex; in vec4 grad; in float bulge;
flat in vec3 own; flat in vec2 who;
out vec4 o;
${light}
uniform sampler2D tiles;
uniform vec2 tilesSize;
uniform float puff, sheen;
void main() {
  if (at.y < -0.012 && abs(at.x) < span + 1.5) discard;   // pressed into the floor
  vec4 q = texture(tiles, tex / tilesSize);
  float swell = max(q.x, 0.0);
  vec2 g = vec2(dot(grad.xy, q.yz), dot(grad.zw, q.yz));
  // height = puff * sqrt(swell): written this way the normal stays finite right up to the edge.
  vec3 n = normalize(vec3(-0.5 * puff * bulge * g, sqrt(swell) + 1e-4));
  n.z *= who.y;
  // Hand-made: slow dents and a powdery tooth, fixed to the dough.
  vec2 s = tex / 160.0 + who.x * 7.3;
  vec2 e = vec2(0.02, 0.0);
  float d0 = vnoise(s * 7.0);
  n.xy += (vec2(vnoise((s + e) * 7.0), vnoise((s + e.yx) * 7.0)) - d0) * -0.42;
  float t0 = vnoise(s * 120.0);
  n.xy += (vec2(vnoise((s + e * 0.2) * 120.0), vnoise((s + e.yx * 0.2) * 120.0)) - t0) * 0.075 * (0.3 + flour);
  n = normalize(n);
  vec3 v = normalize(eye - at);
  float nv = clamp(dot(n, v), 0.0, 1.0);

  /* flour clings in patches, more on top */
  float patchy = smoothstep(0.42, 0.85, vnoise(s * 4.5 + 2.0) * 0.6 + vnoise(s * 11.0) * 0.4);
  float speck = grains(s * 46.0, 0.10 + 0.5 * patchy) + 0.7 * grains(s * 83.0 + 4.0, 0.12 + 0.6 * patchy);
  float dusted = clamp((patchy * 0.30 + speck * 0.30) * (0.8 + 0.35 * n.y) * flour, 0.0, 0.7);
  vec3 skinTone = mix(own, vec3(0.98, 0.955, 0.925), dusted);

  /* key: a wide softbox; red travels furthest inside the dough, so the terminator is warm */
  float ndl = dot(n, toLight);
  vec3 wrap = vec3(0.58, 0.36, 0.26);
  vec3 lam = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
  lam *= lam * (0.35 / (lam + 0.35)) * 1.35;
  float key = mix(1.0, keyShadow(at + n * 0.03), shade * smoothstep(-0.35, 0.15, ndl));
  vec3 lit = pow(vec3(key), vec3(0.62, 0.88, 1.0));

  /* the rest of the room, and what neighbours take away from it */
  vec4 a = close1(at.xy + n.xy * 0.085), b = close2(at.xy + n.xy * 0.27);
  float occ = smoothstep(0.02, 0.30, a.a - 0.17 - max(at.z, 0.0) * 0.8) * 0.55 * (1.0 - n.z * 0.6);
  occ += smoothstep(0.05, 0.40, b.a - 0.06 - max(at.z, 0.0) * 0.7) * 0.34 * (1.0 - n.z * 0.5);
  float down = exp(-max(at.y, 0.0) / 0.10) * clamp(0.45 - n.y, 0.0, 1.0);
  float ao = clamp(1.0 - (occ + down * 0.7) * shade, 0.08, 1.0);
  // Light trapped between coloured walls picks up their colour instead of going grey.
  vec3 ao3 = max(vec3(ao), ((skinTone * 2.0404 - 0.3324) * -ao + (skinTone * 4.7951 - 0.6417)) * -ao * ao + ao * (skinTone * 2.7552 + 0.6903));
  ao3 = mix(vec3(ao), clamp(ao3, 0.0, 1.0), 0.8);
  vec3 sky = mix(ground, vec3(1.0), 0.62);
  vec3 dome = mix(ground * 0.52, sky, 0.5 + 0.5 * n.y) * 0.50 + vec3(0.13) * clamp(n.z, 0.0, 1.0);
  vec3 kin = b.rgb * clamp(length(n.xy), 0.0, 1.0) * 0.30 * smoothstep(0.05, 0.3, b.a);

  vec3 light = vec3(1.03, 0.99, 0.94) * lam * lit * 0.92 + dome * ao3 + kin * ao;
  // Where little light arrives it has travelled through more dough: deeper colour, not greyer.
  float dimness = 1.0 - clamp(dot(light, vec3(0.34)), 0.0, 1.0);
  vec3 c = pow(skinTone, vec3(1.0 + 0.55 * dimness)) * light * (1.0 + 0.12 * dimness);

  /* thin edges let light through */
  float thin = exp(-swell * 170.0);
  c += own * own * vec3(1.0, 0.72, 0.55) * thin * (0.10 + 0.16 * clamp(dot(-v, toLight) + 0.6, 0.0, 1.0)) * ao;

  /* reflections: the softbox itself, a strip behind, and the dusty rim that only powder has */
  vec3 r = reflect(-v, n);
  vec3 side = normalize(cross(vec3(0, 1, 0), toLight)), up = cross(toLight, side);
  float rl = dot(r, toLight);
  vec2 box = abs(vec2(dot(r, side), dot(r, up)) / max(rl, 1e-3)) - vec2(0.62, 0.40);
  float edge = 0.17 + 0.5 * dusted;
  float soft = rl > 0.0 ? smoothstep(edge, -edge, box.x) * smoothstep(edge, -edge, box.y) : 0.0;
  float fres = 0.04 + 0.96 * pow(1.0 - nv, 5.0);
  float tooth = 0.75 + 0.5 * t0;
  c += soft * (0.13 + fres * 0.5) * sheen * lit * (1.0 - dusted * 0.8) * tooth;
  c += smoothstep(0.35, 0.95, dot(r, normalize(vec3(0.75, 0.55, -0.6)))) * 0.10 * ao * sheen;
  c += mix(own, vec3(1.0), 0.6) * pow(1.0 - nv, 3.0) * 0.16 * (0.4 + 0.6 * ao) * (0.5 + 0.5 * n.y) * ao;
  o = vec4(shoulder(c), 1.0);
}`;

export const mochiDustVert = `#version 300 es
precision highp float;
${view}
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 grain;    // x, y, z, radius
layout(location = 2) in float veil;
out vec2 c; out float a;
void main() {
  c = corner; a = veil;
  gl_Position = project(grain.xyz + (camR * corner.x + camU * corner.y) * grain.w);
}`;
export const mochiDustFrag = `#version 300 es
precision highp float;
in vec2 c; in float a; out vec4 o;
void main() {
  float d = dot(c, c);
  float f = d < 1.0 ? (1.0 - d) * (1.0 - d) * a : 0.0;
  o = vec4(vec3(0.97, 0.965, 0.95) * f, f);
}`;
