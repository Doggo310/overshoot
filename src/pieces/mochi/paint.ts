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
vec2 drift = vec2(0);      // speed of this vertex
vec4 cellAt(int i) { return texelFetch(nodes, ivec2(i & 511, i >> 9), 0); }
void bend(float n, float w, inout vec2 p, inout vec4 f) {
  if (w <= 0.0) return;
  int i = int(n) * 2;
  vec4 a = cellAt(i), b = cellAt(i + 1);
  p += w * (a.xy + a.zw * lag);
  drift += w * a.zw;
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

/** The same view, but how fast everything moves. Blurred, it also covers the air a letter is about to pass through. */
export const mochiDriftVert = `#version 300 es
precision highp float;${skin}
uniform vec4 frame;
out vec4 v;
void main() {
  vec4 f; float t;
  vec3 p = dough(f, t);
  v = vec4(drift, 0.0, 1.0);
  gl_Position = vec4((p.xy - frame.xy) / frame.zw * 2.0 - 1.0, 0.0, 1.0);
}`;
export const mochiDriftFrag = `#version 300 es
precision highp float;
in vec4 v; out vec4 o;
void main() { o = v; }`;

export const mochiBlurFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src;
uniform vec2 dir;
void main() {
  vec4 c = vec4(0); float s = 0.0;
  for (int i = -5; i <= 5; i++) { float x = float(i) / 2.4, w = exp(-0.5 * x * x); c += w * texture(src, uv + dir * float(i)); s += w; }
  o = c / s;
}`;

export const mochiCopyFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src;
uniform float weight;
void main() { o = texture(src, uv) * weight; }`;

/** Motion blur while playing: one drawing, smeared along the speed found at each place. A paused frame gets the real thing. */
export const mochiSmearFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src, drift;
uniform vec4 frame;
uniform vec3 eye0, camR, camU, camF, lens;
uniform float open, taps;
void main() {
  // Where this pixel meets the plane the letters stand in.
  vec2 q = (uv * 2.0 - 1.0) / lens.xy;
  vec3 ray = camF + camR * q.x + camU * q.y;
  float far = -eye0.z / ray.z;
  vec2 at = eye0.xy + ray.xy * far;
  vec4 d = texture(drift, (at - frame.xy) / frame.zw);
  vec2 go = d.a > 0.004 ? d.xy / d.a * open / far : vec2(0.0);
  go = 0.5 * lens.xy * vec2(dot(vec3(go, 0.0), camR), dot(vec3(go, 0.0), camU));
  if (dot(go, go) < 1e-6) { o = texture(src, uv); return; }
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  o = vec4(0.0);
  for (float i = 0.5; i < taps; i++) o += texture(src, uv + go * ((i + a * 0.7) / taps - 0.5));
  o /= taps;
}`;

/** The hand-made part, baked into a tile that repeats every two em: dents and tooth (xy), flour in patches (z), loose grains (w). */
export const mochiNoiseFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n(vec2 p, float cells) {
  p *= cells;
  vec2 i = floor(p), f = fract(p), j = mod(i + 1.0, cells); i = mod(i, cells); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i + cells), h21(vec2(j.x, i.y) + cells), f.x), mix(h21(vec2(i.x, j.y) + cells), h21(j + cells), f.x), f.y);
}
/* One grain per cell, some missing. */
float grains(vec2 p, float cells, float some) {
  p *= cells;
  vec2 i = mod(floor(p), cells), f = fract(p) - 0.5;
  vec2 c = vec2(h21(i + 3.1), h21(i + 7.7)) - 0.5;
  float r = 0.10 + 0.22 * h21(i + 1.3);
  return step(h21(i + 9.2), some) * smoothstep(r, r * 0.3, length(f - c * 0.5));
}
void main() {
  vec2 e = vec2(0.01, 0.0), k = e * 0.2;
  vec2 dent = vec2(n(uv + e, 14.0), n(uv + e.yx, 14.0)) - n(uv, 14.0);
  vec2 tooth = vec2(n(uv + k, 240.0), n(uv + k.yx, 240.0)) - n(uv, 240.0);
  float patchy = smoothstep(0.40, 0.85, n(uv, 9.0) * 0.6 + n(uv, 23.0) * 0.4);
  float loose = grains(uv, 92.0, 0.12 + 0.5 * patchy) + 0.7 * grains(uv, 166.0, 0.14 + 0.6 * patchy);
  o = vec4(0.5 - dent * 0.84 + tooth * 0.12, patchy, clamp(loose * 0.6, 0.0, 1.0));
}`;

/* Everything that both the dough and the ground need to know about light. */
const light = `
uniform sampler2D near1, near2, near3, noise;
uniform vec4 frame;
uniform vec3 toLight, eye;
uniform vec3 ground;
uniform float shade, flour, span;
vec2 onMap(vec2 p) { return (p - frame.xy) / frame.zw; }
vec3 shoulder(vec3 c) { return mix(c, 0.78 + 0.22 * (1.0 - exp(-(c - 0.78) / 0.22)), step(0.78, c)); }
`;

const view = `
uniform vec3 eye0, camR, camU, camF;
uniform vec3 lens;         // focal / aspect, focal, -
vec4 project(vec3 p) {
  vec3 q = p - eye0;
  float w = dot(q, camF);
  return vec4(vec2(dot(q, camR) * lens.x, dot(q, camU) * lens.y), (w - 1.0) / 60.0 * 2.0 * w - w, w);
}`;

export const mochiGroundFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
${light}
uniform vec3 camR, camU, camF, lens;
uniform float solid;
/* The letters stand in one plane, so the shadow at a point behind them is what the light crosses there: sharp near the foot, wide further back. */
float fallen(vec3 p) {
  float s = max(-p.z, 0.0) / toLight.z;
  vec2 at = p.xy + toLight.xy * s, m = onMap(at);
  float soft = 0.05 + 0.18 * s;
  float a = mix(texture(near1, m).a * 3.0, texture(near2, m).a * 2.9, smoothstep(0.05, 0.17, soft));
  a = mix(a, texture(near3, m).a * 2.7, smoothstep(0.17, 0.42, soft));
  return smoothstep(0.05, 1.0, a) * smoothstep(0.10, -0.04, p.z);
}
void main() {
  vec2 q = (uv * 2.0 - 1.0) / lens.xy;
  vec3 rd = normalize(camF + camR * q.x + camU * q.y);
  float t = rd.y < -0.001 ? -eye.y / rd.y : 1e3;
  t = min(t, 1e3);
  vec3 p = eye + rd * t;
  // The sweep: the floor curves up into the backdrop without a line.
  float back = smoothstep(0.34, 0.02, -rd.y);
  vec2 d = vec2(p.x, p.z * 1.3) / (span + 0.4);
  vec3 base = ground * (0.88 + 0.20 * exp(-dot(d, d) * 0.45));
  base = mix(base, mix(ground, vec3(1.0), 0.42), back * 0.85);
  float fall = 1.0;
  vec3 tone = vec3(1.0), glow = vec3(0.0);
  if (-p.z < 6.0) {
    float z = abs(p.z);
    // What stands close by takes light from the dome and gives some of its own colour back.
    vec4 a = texture(near1, onMap(vec2(p.x, 0.05))), b = texture(near2, onMap(vec2(p.x, 0.22)));
    float touch = smoothstep(0.02, 0.32, a.a) * exp(-z * z / 0.020);
    float stand = smoothstep(0.0, 0.42, b.a) * exp(-z / 0.42);
    float ao = (1.0 - 0.80 * touch * shade) * (1.0 - 0.5 * stand * shade);
    float key = 1.0 - fallen(p) * 0.92 * shade * smoothstep(6.0, 3.5, -p.z);
    vec3 dim = ground * vec3(0.44, 0.52, 0.68) * 0.9;
    tone = mix(dim + 0.05, vec3(1.0), key) * mix(ground * 0.55, vec3(1.0), ao);
    fall = key * ao;
    glow = b.rgb * exp(-z / 0.42) * 0.20 * ground;
    // A dusting of flour where the letters come down.
    float zone = exp(-z * z / 0.10) * smoothstep(span + 0.9, span - 0.4, abs(p.x)) * flour;
    if (zone > 0.004) {
      vec2 n = texture(noise, p.xz * vec2(0.46, 0.7) + 0.3).zw;
      base = mix(base, vec3(0.97), clamp((n.y * 1.1 + 0.30 * n.x) * zone * 0.8, 0.0, 0.85));
    }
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
  vec4 hand = texture(noise, tex / 320.0 + who.x * vec2(0.37, 0.61));
  vec2 bump = hand.xy - 0.5;
  n = normalize(vec3(n.xy + bump * (0.5 + 0.3 * flour), n.z));
  vec3 v = normalize(eye - at);
  float nv = clamp(dot(n, v), 0.0, 1.0);

  /* flour clings in patches, more on top */
  float dusted = clamp((0.10 + hand.z * 0.34 + hand.w * 0.62) * (0.75 + 0.4 * n.y) * flour, 0.0, 0.72);
  vec3 skinTone = mix(own, vec3(0.98, 0.955, 0.925), dusted);

  /* key: a wide softbox; red travels furthest inside the dough, so the terminator is warm */
  float ndl = dot(n, toLight);
  vec3 wrap = vec3(0.62, 0.40, 0.30);
  vec3 lam = clamp((ndl + wrap) / (1.0 + wrap), 0.0, 1.0);
  lam *= lam * (0.35 / (lam + 0.35)) * 1.35;
  // Strokes shade each other: is there dough higher than the ray, a little and a bit further towards the light?
  vec3 s1 = at + toLight * 0.10, s2 = at + toLight * 0.27;
  vec4 a = texture(near1, onMap(s1.xy)), b = texture(near2, onMap(at.xy + n.xy * 0.27));
  float hid = smoothstep(0.0, 0.13, a.a - 0.25 - s1.z) * 0.55 + smoothstep(0.0, 0.16, texture(near2, onMap(s2.xy)).a - 0.24 - s2.z) * 0.5;
  float key = 1.0 - clamp(hid, 0.0, 1.0) * shade * smoothstep(-0.35, 0.15, ndl);
  vec3 lit = pow(vec3(key), vec3(0.62, 0.88, 1.0));

  /* the rest of the room, and what neighbours take away from it */
  float up = max(at.z, 0.0);
  float occ = smoothstep(0.02, 0.30, texture(near1, onMap(at.xy + n.xy * 0.085)).a - 0.17 - up * 0.8) * 0.55 * (1.0 - n.z * 0.6);
  occ += smoothstep(0.05, 0.40, b.a - 0.06 - up * 0.7) * 0.34 * (1.0 - n.z * 0.5);
  float down = exp(-max(at.y, 0.0) / 0.10) * clamp(0.45 - n.y, 0.0, 1.0);
  float ao = clamp(1.0 - (occ + down * 0.7) * shade, 0.08, 1.0);
  // Light trapped between coloured walls picks up their colour instead of going grey.
  vec3 ao3 = max(vec3(ao), ((skinTone * 2.0404 - 0.3324) * -ao + (skinTone * 4.7951 - 0.6417)) * -ao * ao + ao * (skinTone * 2.7552 + 0.6903));
  ao3 = mix(vec3(ao), clamp(ao3, 0.0, 1.0), 0.8);
  vec3 sky = mix(ground, vec3(1.0), 0.62);
  vec3 dome = mix(ground * 0.52, sky, 0.5 + 0.5 * n.y) * 0.44 + vec3(0.10) * clamp(n.z, 0.0, 1.0);
  vec3 kin = b.rgb * clamp(length(n.xy), 0.0, 1.0) * 0.30 * smoothstep(0.05, 0.3, b.a);

  vec3 light = vec3(1.03, 0.99, 0.94) * lam * lit * 1.02 + dome * ao3 + kin * ao;
  // Where little light arrives it has travelled through more dough: deeper colour, not greyer.
  float dimness = 1.0 - clamp(dot(light, vec3(0.34)), 0.0, 1.0);
  vec3 c = pow(skinTone, vec3(1.0 + 0.55 * dimness)) * light * (1.0 + 0.12 * dimness);

  /* thin parts let light through */
  float thin = exp(-swell * 110.0);
  c += own * own * vec3(1.0, 0.72, 0.55) * thin * (0.14 + 0.24 * clamp(dot(-v, toLight) + 0.6, 0.0, 1.0)) * ao;

  /* reflections: the softbox itself, broken up by powder, a strip behind, and the velvet rim that only powder has */
  vec3 r = reflect(-v, n);
  vec3 side = normalize(cross(vec3(0, 1, 0), toLight)), upper = cross(toLight, side);
  float rl = dot(r, toLight);
  vec2 box = abs(vec2(dot(r, side), dot(r, upper)) / max(rl, 1e-3)) - vec2(0.58, 0.36);
  float edge = 0.30 + 0.55 * dusted;
  float soft = rl > 0.0 ? smoothstep(edge, -edge, box.x) * smoothstep(edge, -edge, box.y) : 0.0;
  float nf = 1.0 - nv, fres = 0.04 + 0.96 * nf * nf * nf * nf * nf;
  c += soft * (0.19 + fres * 0.5) * sheen * lit * (1.0 - dusted * 0.9) * (0.8 + bump.x * 2.0);
  c += smoothstep(0.35, 0.95, dot(r, vec3(0.692, 0.507, -0.553))) * 0.10 * ao * sheen;
  c += mix(own, vec3(1.0), 0.6) * nf * nf * (0.10 + 0.14 * flour) * (0.4 + 0.6 * ao) * (0.55 + 0.45 * n.y) * ao;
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
  if (a > 1.0) {
    // The fingertip: a soft disc with a clear edge, over a little shadow of its own.
    float r = sqrt(d), k = a - 1.0;
    float disc = smoothstep(0.80, 0.74, r) * (0.30 + 0.70 * smoothstep(0.54, 0.70, r)) * k;
    float dark = smoothstep(1.0, 0.6, r) * 0.28 * k * (1.0 - disc);
    o = vec4(vec3(1.0) * disc, disc + dark);
    return;
  }
  float f = d < 1.0 ? (1.0 - d) * (1.0 - d) * a : 0.0;
  o = vec4(vec3(0.97, 0.965, 0.95) * f, f);
}`;
