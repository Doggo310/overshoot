import { glslKit } from '../../core';

/** A tile of fracture surface: broad scallops, grain, and the slope of both. */
export const shatterRockFrag = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
float seat(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.547); }
float soft(vec2 p, float n) {
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  float a = seat(mod(i, n)), b = seat(mod(i + vec2(1.0, 0.0), n)), c = seat(mod(i + vec2(0.0, 1.0), n)), d = seat(mod(i + 1.0, n));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
/* Fractured mineral: little cups with sharp ridges between them. */
float cups(vec2 p, float n) {
  vec2 i = floor(p);
  float best = 9.0, second = 9.0;
  for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) {
    vec2 c = i + vec2(float(x), float(y));
    vec2 q = mod(c, n);
    vec2 d = c + vec2(seat(q), seat(q + 17.0)) - p;
    float e = dot(d, d);
    if (e < best) { second = best; best = e; } else if (e < second) second = e;
  }
  return sqrt(best) - 0.35 * sqrt(second);
}
float high(vec2 p) {
  return cups(p * 9.0, 9.0) * 0.55 + cups(p * 23.0 + 5.0, 23.0) * 0.24 + soft(p * 61.0, 61.0) * 0.16 + soft(p * 128.0, 128.0) * 0.12;
}
void main() {
  float e = 1.0 / 256.0, h = high(uv);
  o = vec4(h * 0.9 + 0.2, soft(uv * 5.0, 5.0) * 0.6 + soft(uv * 13.0, 13.0) * 0.4, 0.5 + (high(uv + vec2(e, 0.0)) - h) * 2.2, 0.5 + (high(uv + vec2(0.0, e)) - h) * 2.2);
}`;

/** Where a point lands on the film. The lens may sit off its axis: that is depth of field. */
const shatterView = `
uniform vec3 eye;        // x, y and the distance from the slab's face
uniform vec4 lens;       // one over half the picture, at the slab; offset of this sample on the aperture
uniform float focus;     // the plane that is sharp
uniform vec2 jitter;     // of this sample, in clip space
vec4 film(vec3 p) {
  float w = eye.z - p.z;
  vec2 at = ((p.xy - eye.xy - lens.zw) / w + lens.zw / (eye.z - focus)) * lens.xy + jitter;
  return vec4(at * w, (w * 1.02 - 0.08), w);
}
`;

/** Chunks: where every point is, from the pose of its chunk. */
export const shatterVert = `#version 300 es
precision highp float;
precision highp sampler2D;
layout(location = 0) in vec4 shape;  // place in the chunk, depth 0..1, chunk
layout(location = 1) in vec4 face;   // outward normal, 0 front 1 chip 2 break 3 back, set in by the chip
layout(location = 2) in vec4 more;   // place in the slab, when the crack gets here, width of the chip
uniform sampler2D poses;
uniform float thick, hair;
uniform vec2 slot;       // which two moments of the exposure this sample lies between
uniform int pass;        // 0 picture, 1 light's view, 2 shadow on the wall
uniform vec2 only;       // which layer of depth this pass draws
uniform vec3 toLight, lightU, lightV;
uniform vec4 wall;       // half the size of the shadow map, gap
${shatterView}
out vec3 place, normal;
out vec4 info;           // place in the slab, depth 0..1, part
out vec4 state;          // sheen, open, glow, crack
out float shy;
vec3 turn(vec4 q, vec3 v) { vec3 t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
void main() {
  int k = int(shape.w + 0.5);
  int s0 = int(slot.x + 0.5) * 3, s1 = int(slot.y + 0.5) * 3;
  vec4 at = texelFetch(poses, ivec2(s0, k), 0), q = texelFetch(poses, ivec2(s0 + 1, k), 0);
  state = vec4(texelFetch(poses, ivec2(s0 + 2, k), 0).xyz, more.z);
  // Near the hit the cracks gape, far away they are hairs.
  float chip = mix(min(hair * (0.42 + 1.3 * exp(-4.0 * more.z)), more.w * 1.4), more.w, state.y);
  float part = face.z;
  vec2 flatPlace = shape.xy - face.xy * chip * face.w;
  float drop = part > 0.5 && part < 2.5 && face.w < 0.5 && shape.z < 0.01 ? chip * 0.8 : 0.0;
  vec3 local = vec3(flatPlace, thick * (0.5 - shape.z) - drop);
  vec3 n = part < 0.5 ? vec3(0.0, 0.0, 1.0) : part < 1.5 ? vec3(face.xy * 0.72, 0.69) : part < 2.5 ? vec3(face.xy, 0.0) : vec3(0.0, 0.0, -1.0);
  place = at.xyz + turn(q, local);
  normal = turn(q, n);
  if (s1 != s0) {
    // Between two samples the chunk covers everything it passes: its leading side is drawn where it will be.
    vec3 next = texelFetch(poses, ivec2(s1, k), 0).xyz + turn(texelFetch(poses, ivec2(s1 + 1, k), 0), local);
    if (dot(turn(q, vec3(face.xy, 0.0)), next - place) > 0.0) place = next;
  }
  info = vec4(more.xy - face.xy * chip * face.w, shape.z, part);
  shy = smoothstep(0.1, 0.34, eye.z - place.z);
  if (at.w < only.x || at.w >= only.y) { gl_Position = vec4(0.0, 0.0, 4.0, 1.0); return; }
  if (pass == 0) gl_Position = film(place);
  else if (pass == 1) gl_Position = vec4(dot(place, lightU) * 0.86, dot(place, lightV) * 0.86, 0.0 - dot(place, toLight) * 0.35, 1.0);
  else {
    float h = place.z + wall.z;
    gl_Position = vec4((place.xy - toLight.xy / toLight.z * h) / wall.xy, 0.0, 1.0);
    shy = h;
  }
}`;

const shatterLight = `
uniform sampler2D rock, shade;
uniform float loose, spin;
uniform vec3 toLight, lightU, lightV;
uniform vec3 core;
uniform float glass;
/* The key light blocked by other chunks. */
float lit(vec3 p) {
  if (loose < 0.5) return 1.0;
  vec2 at = vec2(dot(p, lightU), dot(p, lightV)) * 0.43 + 0.5;
  float d = dot(p, toLight), e = 1.0 / float(textureSize(shade, 0).x), s = 0.0;
  if (at.x < 0.01 || at.y < 0.01 || at.x > 0.99 || at.y > 0.99) return 1.0;
  // Every sample of the exposure looks in other directions; together they make a soft edge.
  vec2 a = vec2(cos(spin), sin(spin)) * e * 2.6, b = vec2(-a.y, a.x);
  s += step(textureLod(shade, at + a, 0.0).r, d + 0.014);
  s += step(textureLod(shade, at + b * 0.7, 0.0).r, d + 0.014);
  s += step(textureLod(shade, at - a * 0.4, 0.0).r, d + 0.014);
  s += step(textureLod(shade, at - b, 0.0).r, d + 0.014);
  return s * 0.25;
}
/* The studio: a large soft box beside the key light, a narrow strip on the other side, dark behind the camera. */
float studio(vec3 r, float rough) {
  vec2 q = vec2(dot(r, lightU), dot(r, lightV));
  float front = step(0.0, dot(r, toLight));
  vec2 b = smoothstep(vec2(0.5 + rough, 0.34 + rough), vec2(0.5 - rough, 0.34 - rough), abs(q - vec2(0.0, 0.1)));
  float strip = smoothstep(0.11 + rough, 0.11 - rough, abs(dot(r, normalize(vec3(-toLight.x, 0.12, -0.15))) - 0.93)) * 0.8;
  return b.x * b.y * front + strip + 0.05 * (r.y * 0.5 + 0.5);
}
`;

export const shatterFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec3 place, normal;
in vec4 info, state;
in float shy;
uniform sampler2D picture;
uniform vec3 eye;
uniform vec4 frame;      // size of the slab's picture; this sample's nudge, taken back so the picture stays sharp
uniform float crack;     // how far the cracks have run
uniform float glowAt;
out vec4 o;
${glslKit}${shatterLight}
void main() {
  float part = floor(info.w + 0.5);
  vec2 uv = (info.xy - frame.zw * (part < 0.5 ? 1.0 : 0.0)) / frame.xy + 0.5;
  // Beyond the picture the slab repeats it backwards.
  uv = 1.0 - abs(1.0 - abs(uv));
  vec3 print = toLinear(textureLod(picture, vec2(uv.x, 1.0 - uv.y), 0.0).rgb);
  vec3 N = normalize(normal), V = normalize(vec3(eye.xy, eye.z) - place);
  float open = state.y;
  if (loose < 0.5 && part < 0.5) {
    // Nothing has moved yet: the picture, and the sheen of a cracked plate.
    o = vec4(print * (1.0 + state.x) + max(state.x, 0.0) * 0.045, 1.0);
    return;
  }
  float shadow = lit(place + N * 0.01);
  float reach = 0.28 + 0.72 * toLight.z;
  vec3 c;
  float cracked = smoothstep(0.0, 0.012, crack - state.w);
  // The face: at rest it is the picture itself, whatever the light. Only a turn away from rest changes it.
  float facing = max(dot(N, toLight), 0.0);
  vec3 rest = normalize(vec3(info.xy - eye.xy, eye.z));
  float gloss = max(0.0, studio(reflect(-V, mix(N, normalize(N + vec3(texture(rock, info.xy * 0.9).gg - 0.5, 0.0) * 0.05), open)), 0.1) - studio(rest, 0.1));
  // A clear coat, so that a black plate shows which way it leans.
  float coat = max(0.0, pow(max(dot(reflect(-V, N), toLight), 0.0), 5.0) - pow(max(dot(rest, toLight), 0.0), 5.0)) * 0.075 + 0.05 * (1.0 - max(N.z, 0.0));
  // A narrow light from behind, opposite the key: it draws the edge of a dark plate that has turned away from rest.
  vec3 behind = normalize(vec3(-toLight.x * 1.3, 0.55, -0.35)), bounce = reflect(-V, N);
  float edge = open * (0.55 * pow(max(dot(bounce, behind), 0.0), 6.0) + 0.5 * pow(1.0 - abs(dot(N, V)), 4.0));
  float graze = 0.085 + 0.6 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
  if (part < 1.5) {
    vec3 M = part < 0.5 ? N : normalize(N);
    c = print * (0.28 + 0.72 * facing * shadow) / reach;
    c = c * (1.0 + state.x) + max(state.x, 0.0) * 0.045 + (gloss * graze + coat * shadow) * (1.0 + glass * 1.2) + edge * 0.16;
    if (part > 0.5) {
      // The chip along the crack: glaze broken at a slant, bright towards the light, dark away from it.
      vec3 grit = texture(rock, info.xy * 6.0).rgb;
      vec3 raw = mix(vec3(0.72), core * 1.1, 0.92 * open) * (0.6 + 0.8 * grit.g);
      vec3 own = raw * (0.03 + 1.3 * mix(smoothstep(0.5, 0.98, facing), smoothstep(0.3, 1.05, facing) * 0.8 * shadow, open)) + studio(reflect(-V, N), 0.3) * 0.12 + open * vec3(0.3, 0.29, 0.28) * smoothstep(0.1, 0.8, dot(N, normalize(behind + V * 0.8))) + edge * 0.5;
      c = mix(print, own, cracked);
      // Closing: light runs along the seam just ahead of the point where it is whole again.
      float line = (state.z + glowAt * smoothstep(crack - 0.3, crack, state.w)) * cracked;
      c += vec3(1.0, 0.97, 0.92) * line;
    }
  } else if (part < 2.5) {
    // The break: rough all through, with the thin glaze along its front edge.
    vec3 along = normalize(cross(N, vec3(0.0, 0.0, 1.0)) + 1e-5);
    vec2 st = vec2(info.x * 0.8 + info.y, info.z * 0.06 + info.x * 0.3) * 4.6;
    vec4 g = texture(rock, st);
    vec3 bump = normalize(N + (g.b - 0.5) * 3.0 * along + (g.a - 0.5) * 3.0 * cross(N, along));
    float turnTo = max(dot(bump, toLight), 0.0);
    float deep = mix(0.12 + 0.3 * (1.0 - info.z), 1.0, open);
    vec3 stuff = core * (0.38 + 1.05 * g.r) * mix(1.12, 0.62, info.z);
    c = stuff * (0.2 * deep + 1.25 * turnTo * shadow * mix(0.35, 1.0, open)) + studio(reflect(-V, bump), 0.4) * 0.03 * deep;
    c = mix(print * (0.3 + 0.7 * facing * shadow) + 0.06 * facing + edge * 0.5 + open * 0.1, c, smoothstep(0.05, 0.075, info.z + (g.g - 0.5) * 0.03));
    if (glass > 0.5) {
      // Glass: the edge carries light along inside and lets it out where it broke.
      float inner = studio(reflect(-V, bump), 0.18) + studio(refract(-V, bump, 0.7), 0.25) * 0.7;
      c = core * (0.16 + 0.5 * turnTo * shadow + 0.55 * g.r * g.r) * deep + vec3(0.93, 1.0, 0.98) * inner * (0.35 + 0.5 * g.r) * deep;
    }
    c = mix(c, vec3(1.0), clamp(state.z * 0.4, 0.0, 1.0));
  } else {
    vec4 g = texture(rock, info.xy * 2.3);
    vec3 bump = normalize(N + vec3(g.ba - 0.5, 0.0) * 0.35);
    vec3 dull = vec3(0.055) * (0.75 + 0.5 * g.g);
    c = dull * (0.3 + 1.2 * max(dot(bump, toLight), 0.0) * shadow) + studio(reflect(-V, bump), 0.35) * 0.035;
  }
  o = vec4(c, 1.0) * shy;
}`;

/** The light's view of the chunks, as a distance. */
export const shatterDepthFrag = `#version 300 es
precision highp float;
in vec3 place, normal;
in vec4 info, state;
in float shy;
uniform vec3 toLight;
out vec4 o;
void main() { o = vec4(dot(place, toLight), 0.0, 0.0, 1.0); }`;

/** Shadows on the wall, sorted by how high above it the chunk flies: the higher, the softer. */
export const shatterCastFrag = `#version 300 es
precision highp float;
in vec3 place, normal;
in vec4 info, state;
in float shy;
out vec4 o;
void main() {
  float h = clamp(log2(max(shy, 0.03) / 0.09) / 1.7, 0.0, 2.0);
  float far = 1.0 - smoothstep(0.7, 1.5, shy);
  o = vec4(max(0.0, 1.0 - h), max(0.0, 1.0 - abs(h - 1.0)), max(0.0, h - 1.0) * far, 1.0 - smoothstep(0.15, 0.8, shy));
}`;

export const shatterBlurFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform vec2 dir;        // one slab unit, in this map, along one axis
out vec4 o;
const vec3 width = vec3(0.012, 0.036, 0.11);
void main() {
  vec4 sum = vec4(0.0);
  float all = 0.0;
  for (int i = -4; i <= 4; i++) {
    float x = float(i) * 0.55, w = exp(-0.5 * x * x);
    // Wide steps read from a smaller copy, or they would leave a weave.
    sum.r += textureLod(src, uv + dir * x * width.r, 0.0).r * w;
    sum.g += textureLod(src, uv + dir * x * width.g, 1.5).g * w;
    sum.ba += textureLod(src, uv + dir * x * width.b, 3.2).ba * w;
    all += w;
  }
  o = sum / all;
}`;

/** A flat picture standing in the scene: the slab before it breaks, or the wall behind it. */
export const shatterPlaneVert = `#version 300 es
precision highp float;
uniform vec4 plane;      // half its size, how far forward it stands, margin
${shatterView}
out vec2 at;
out vec2 spot;
void main() {
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  q *= plane.w;
  at = q * 0.5 + 0.5;
  spot = q * plane.xy;
  gl_Position = film(vec3(spot, plane.z));
}`;
export const shatterPlaneFrag = `#version 300 es
precision highp float;
in vec2 at;
in vec2 spot;
uniform sampler2D picture, fallen;
uniform vec4 frame, wall;
uniform float dark;      // how much of the shadow counts
out vec4 o;
${glslKit}
void main() {
  vec2 uv = at - frame.zw / frame.xy;
  vec3 c = toLinear(textureLod(picture, vec2(uv.x, 1.0 - uv.y), 0.0).rgb);
  if (dark > 0.0) {
    vec4 s = textureLod(fallen, spot / wall.xy * 0.5 + 0.5, 0.0);
    float key = (1.0 - 0.94 * s.r) * (1.0 - 0.9 * s.g) * (1.0 - 0.75 * s.b), sky = 1.0 - 0.85 * s.a;
    c *= mix(1.0, key * 0.74 * (0.35 + 0.65 * sky) + 0.26 * sky, dark);
  }
  o = vec4(c, 1.0);
}`;

/** Crumbs: every one falls by formula, so any moment can be drawn without the ones before it. */
export const shatterCrumbVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 corner;
layout(location = 1) in vec3 side;
layout(location = 2) in vec4 from;   // place, size
layout(location = 3) in vec4 way;    // speed, when it starts
layout(location = 4) in vec4 look;   // spin axis (two angles), spin, colour
uniform vec2 clocks;     // falling time since the slab let go, seconds since the cracks ran
uniform float fall;      // gravity
uniform float drawIn;    // 0 falling .. 1 all back in the cracks
uniform float iris;      // radius of the aperture
uniform float early;     // the same for crumbs on the second clock
uniform float shut;      // how long this sample's share of the exposure lasts
${shatterView}
out vec3 normal, place;
out float hue;
out float thin;
vec3 flight(float t) {
  float drag = 1.6 + 0.02 / from.w;
  float slow = (1.0 - exp(-drag * max(t, 0.0))) / drag;
  vec3 p = from.xyz + way.xyz * slow;
  p.y -= fall * (max(t, 0.0) - slow) / drag;
  return p;
}
/* The way back: wound in towards the crack it came from. */
vec3 home(float m, out float left) {
  float u = clamp((m - look.w * 0.75) * 4.0, 0.0, 1.0);
  left = u <= 0.0 ? 2.0 : 1.0 - u * u * u;
  float a = left * 2.2, c = cos(a), z = sin(a);
  vec2 r = from.xy + (way.xy * 0.5 + vec2(look.x - 3.0, look.y - 3.0) * 0.16) * left;
  return vec3(r.x * c - r.y * z, r.x * z + r.y * c, left * (0.25 + abs(way.z) * 0.3));
}
void main() {
  // Negative start: thrown out by the first shock, on its own clock.
  float t = way.w < 0.0 ? clocks.y + way.w + 1.0 : clocks.x - way.w;
  float s = from.w;
  vec3 p, next;
  if (drawIn >= 0.0) {
    float left, then;
    p = home(drawIn, left);
    next = home(drawIn + shut, then);
    if (left > 1.0 || left <= 0.0) s = 0.0;
    t = left * 2.0;
  } else {
    p = flight(t);
    next = flight(t + (way.w < 0.0 ? early : shut));
    if (t < 0.0) s = 0.0;
  }
  // Out of focus a crumb grows and thins out by itself; the few samples of the lens would show as dots.
  float soft = iris * 0.75 * abs(p.z - focus) / (eye.z - focus), grown = s > 0.0 ? sqrt(s * s + soft * soft) : 0.0;
  thin = min(1.0, pow(s / max(grown, 0.00001), 1.5));
  s = grown;
  vec3 axis = normalize(vec3(cos(look.x), sin(look.x) * cos(look.y), sin(look.x) * sin(look.y) + 0.01));
  float angle = look.z * t, co = cos(angle), si = sin(angle);
  // No two alike: squeezed along one axis and sheared along another.
  vec3 q = corner * s * vec3(0.55 + 0.9 * fract(look.w * 17.0), 0.5 + 0.9 * fract(look.w * 31.0), 0.45 + 0.8 * fract(look.w * 47.0));
  q.x += q.y * (fract(look.w * 71.0) - 0.5) * 1.6;
  q.y += q.z * (fract(look.w * 97.0) - 0.5) * 1.4;
  q = q * co + cross(axis, q) * si + axis * dot(axis, q) * (1.0 - co);
  normal = side * co + cross(axis, side) * si + axis * dot(axis, side) * (1.0 - co);
  place = p + q;
  if (dot(q, next - p) > 0.0) place += next - p;
  hue = look.w;
  gl_Position = s <= 0.0 ? vec4(0.0, 0.0, 4.0, 1.0) : film(place);
}`;
export const shatterCrumbFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec3 normal, place;
in float hue;
in float thin;
uniform vec3 eye;
out vec4 o;
${shatterLight}
void main() {
  vec3 N = normalize(normal), V = normalize(eye - place);
  vec3 stuff = hue < 0.55 ? core : hue < 0.8 ? vec3(0.62) : vec3(0.06);
  float d = max(dot(N, toLight), 0.0);
  vec3 c = stuff * (0.22 + 1.2 * d * lit(place + toLight * 0.02)) + studio(reflect(-V, N), 0.25) * 0.1;
  if (glass > 0.5) c = mix(core, vec3(0.9), 0.75) * (0.1 + 0.5 * d) + studio(reflect(-V, N), 0.1) * 0.8;
  o = vec4(c, 1.0) * thin;
}`;

/** Dust: thin sheets blown out of the cracks, drawn out along the way they fly. */
export const shatterDustVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 from;   // place, size
layout(location = 2) in vec4 way;    // speed, when it starts
layout(location = 3) in vec4 look;   // turn, strength, offset in the tile
uniform vec2 clocks;
uniform float fall;
${shatterView}
out vec2 at;
out vec4 tone;       // offset in the tile, strength, how far it is drawn out
out vec4 frame;      // the two directions of the sheet on the film
void main() {
  float t = way.w < 0.0 ? (clocks.y + way.w + 1.0) * 0.6 : clocks.x - way.w;
  float u = max(t, 0.0), slow = (1.0 - exp(-4.0 * u)) / 4.0;
  vec3 p = from.xyz + way.xyz * slow * 1.5;
  p.y -= fall * 0.16 * u * u;
  vec2 go = way.xy * exp(-4.0 * u) * 1.5 - vec2(0.0, fall * 0.32 * u);
  go = normalize(go + vec2(cos(look.x), sin(look.x)) * 0.05);
  float broad = from.w * (0.3 + 1.5 * slow + 0.25 * u), reach = broad + from.w * (0.8 + 9.0 * slow);
  at = corner;
  frame = vec4(go, -go.y, go.x);
  tone = vec4(look.zw, look.y * smoothstep(0.0, 0.03, t) * exp(-3.0 * u), reach / broad);
  // It trails behind: the head is where the grains are, the tail still hangs at the crack.
  gl_Position = tone.z < 0.004 ? vec4(0.0, 0.0, 4.0, 1.0) : film(p + vec3(go * (corner.x - 0.55) * reach + frame.zw * corner.y * broad, 0.0));
}`;
export const shatterDustFrag = `#version 300 es
precision highp float;
in vec2 at;
in vec4 tone, frame;
uniform sampler2D rock;
uniform vec3 core, toLight;
uniform float amount;
out vec4 o;
float thick(vec2 p) {
  vec2 q = vec2(p.x * 0.16, p.y * 0.3);
  float broad = textureLod(rock, q * vec2(tone.w * 0.35, 1.0) + tone.xy, 0.0).g, fine = textureLod(rock, q * vec2(tone.w * 0.4, 3.4) + tone.yx, 0.0).r;
  float head = smoothstep(1.0, 0.45, p.x) * smoothstep(-1.0, 0.5, p.x), side = 1.0 - p.y * p.y;
  return smoothstep(0.36, 0.95, broad * 0.75 + fine * 0.5) * head * side * side;
}
void main() {
  float d = thick(at);
  if (d < 0.003) discard;
  // The light comes in from one side: grains on that side are bright, the ones behind them stand in their shade.
  vec2 L = vec2(dot(frame.xy, toLight.xy) / tone.w, dot(frame.zw, toLight.xy)) * 0.34;
  float before = thick(at + L) + thick(at + L * 2.2) * 0.6, lit = exp(-2.6 * before) * (0.75 + 0.5 * d);
  float a = 1.0 - exp(-d * tone.z * amount * 3.0);
  o = vec4(mix(vec3(0.84, 0.82, 0.8), core, 0.08) * (0.1 + 0.95 * lit) * a, a);
}`;

/** How far every place of the picture moves while the shutter is open: small. */
export const shatterFlowVert = `#version 300 es
precision highp float;
precision highp sampler2D;
layout(location = 0) in vec4 shape;
uniform sampler2D poses;
uniform float thick;
uniform vec3 slots;      // first and last moment of the exposure, and the one this stamp is drawn at
${shatterView}
uniform float iris;      // radius of the aperture
out vec3 rush;           // half the way across the film, and how far out of focus
vec3 turn(vec4 q, vec3 v) { vec3 t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
vec3 put(float slot, int k, vec3 v) { int s = int(slot + 0.5) * 3; return texelFetch(poses, ivec2(s, k), 0).xyz + turn(texelFetch(poses, ivec2(s + 1, k), 0), v); }
void main() {
  int k = int(shape.w + 0.5);
  vec3 v = vec3(shape.xy, thick * (0.5 - shape.z));
  vec4 a = film(put(slots.x, k, v)), b = film(put(slots.y, k, v)), c = film(put(slots.z, k, v));
  rush = vec3((b.xy / max(b.w, 0.05) - a.xy / max(a.w, 0.05)) * 0.5, iris * abs(1.0 / max(c.w, 0.2) - 1.0 / (eye.z - focus)) * 0.5);
  float show = texelFetch(poses, ivec2(0, k), 0).w;
  gl_Position = show < 0.0 ? vec4(0.0, 0.0, 4.0, 1.0) : c;
}`;
export const shatterFlowFrag = `#version 300 es
precision highp float;
in vec3 rush;
out vec4 o;
void main() { float w = 0.004 + min(length(rush.xy), 0.5) + rush.z; o = vec4(clamp(rush.xy, -0.5, 0.5) * w, rush.z * w, w); }`;

/** Adds one sample of the open shutter to the sum. */
export const shatterAddFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform float weight;
out vec4 o;
void main() { o = textureLod(src, uv, 0.0) * weight; }`;

/** The sharp part, and the dust in front of it. */
export const shatterFilmFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D sharp, dust;
uniform sampler2D flow;
uniform vec2 round;      // what is out of focus, in widths and heights of the film
uniform vec2 gap;        // share of the exposure between two of the moments that were drawn, and how many readings fill it; 0 = nothing moves
uniform float veil;
out vec4 o;
${glslKit}
void main() {
  vec3 c = textureLod(sharp, uv, 0.0).rgb;
  if (gap.x > 0.0) {
    // The few moments of the exposure are drawn into one another along their way; every point of the film starts elsewhere, so no copy can be counted.
    vec4 v = textureLod(flow, uv, 1.0) + textureLod(flow, uv, 2.5) * 0.3;
    float sure = smoothstep(0.0, 0.08, v.a) / max(v.a, 1e-4); // fades out at the rim of the small map
    vec2 way = v.xy * sure * gap.x, blurred = v.z * sure * round, size = vec2(textureSize(sharp, 0));
    if (length(way * size) + length(blurred * size) > 0.7) {
      float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      c = vec3(0.0);
      for (int i = 0; i < 12; i++) {
        if (float(i) >= gap.y) break;
        float a = float(i) * 2.399963 + jit * 6.283;
        c += textureLod(sharp, uv + way * ((float(i) + jit) / gap.y - 0.5) + blurred * sqrt((float(i) + 0.5) / gap.y) * vec2(cos(a), sin(a)), 0.0).rgb;
      }
      c /= gap.y;
    }
  }
  if (veil > 0.5) { vec4 d = textureLod(dust, uv, 0.0); c = c * (1.0 - d.a) + d.rgb; }
  o = vec4(toSrgb(min(c, 1.0)) + dither(gl_FragCoord.xy) * 0.9, 1.0);
}`;

/** A layer that passes the lens, with the gaps between its samples closed. */
export const shatterSmearFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform vec2 round;      // how far the samples lie apart
out vec4 o;
void main() {
  vec4 c = vec4(0.0);
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.283;
  for (int i = 0; i < 10; i++) {
    float k = (float(i) + 0.5) / 10.0, a = float(i) * 2.399963 + turn;
    c += textureLod(src, uv + vec2(cos(a), sin(a)) * sqrt(k) * round, 0.0);
  }
  c /= 10.0;
  if (c.a < 0.002) discard;
  o = c;
}`;

/** One picture, exactly as it was given. */
export const shatterPlainFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D picture;
out vec4 o;
void main() { o = textureLod(picture, vec2(uv.x, 1.0 - uv.y), 0.0); }`;
