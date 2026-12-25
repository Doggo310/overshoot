import { glslKit } from '../../core';

/** The sky, and the land as a mask: red = near land, green = far land. */
export const swarmSkyFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D land; uniform vec3 sky, ink; uniform vec4 pan; uniform float wide, bare, drift, foot;
${glslKit}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
void main() {
  vec2 p = (uv * 2.0 - 1.0) * vec2(wide, 1.0);
  vec2 q = p * pan.z + pan.xy;
  /* high overcast at dusk: lightest a hand above the horizon, long flat veils */
  float up = clamp((q.y - foot) / (1.0 - foot), 0.0, 1.0);
  float light = mix(1.03, 0.87, smoothstep(0.05, 1.2, up)) - 0.05 * exp(-up * 9.0);
  vec2 v = vec2(q.x * 0.75 + drift, q.y * 2.6 + 0.22 * q.x);
  float veil = noise(v + 3.0) * 0.62 + noise(v * vec2(2.3, 2.1) + 17.0) * 0.38;
  light *= 1.0 + (veil - 0.5) * 0.09 * smoothstep(0.0, 0.35, up + 0.1);
  light *= 1.0 - 0.045 * dot(uv - 0.5, uv - 0.5) * 4.0;
  vec3 c = sky * light;
  vec2 m = texture(land, uv * pan.w + 0.5 - 0.5 * pan.w + pan.xy * vec2(0.5 / wide, 0.5)).rg;
  c = mix(c, mix(sky, ink, 0.24), m.g * (1.0 - bare));
  c = mix(c, ink, m.r);
  o = vec4(clamp(c + dither(gl_FragCoord.xy), 0.0, 1.0), 1.0) * mix(1.0, m.r, bare);
}`;

/** One starling: two wings and a body, laid out in the picture from where it flies and how it leans. */
export const swarmBirdVert = `#version 300 es
precision highp float; precision highp int;
layout(location = 0) in vec3 seat;
uniform highp sampler2D flock; uniform vec4 lens, view; uniform float span, open, clock, haze, beats, minimum;
out vec4 wings, spine; out vec4 at; out vec2 trail; out float dark;
void main() {
  int i = int(seat.z + 0.5);
  ivec2 t = ivec2((i % 256) * 3, i / 256);
  vec4 A = texelFetch(flock, t, 0), B = texelFetch(flock, t + ivec2(1, 0), 0), C = texelFetch(flock, t + ivec2(2, 0), 0);
  float away = max(0.6, lens.z - A.z), k = lens.z / away * lens.w * view.y * 0.5;
  vec2 mid = (A.xy - lens.xy) * k;
  vec3 f = normalize(B.xyz + vec3(1e-4, 0.0, 0.0));
  vec3 r = normalize(cross(f, C.xyz + vec3(0.0, 1e-3, 0.0))), up = cross(r, f);
  /* a few quick beats, then a glide */
  float beat = 6.28319 * (A.w + clock * (floor(beats * (0.1 + 0.05 * B.w)) * 8.0 / view.w));
  float power = smoothstep(-0.5, 0.3, sin(beat * 0.125 + A.w * 40.0));
  float flap = sin(beat) * 0.75 * power + 0.12;
  float s = span * C.w * k, half_ = 0.5 * s;
  /* the faster, the closer it holds its wings */
  float tuck = smoothstep(0.9, 2.6, length(B.xyz));
  half_ *= 1.0 - 0.5 * tuck; flap *= 1.0 - 0.8 * tuck;
  vec3 stroke = up * sin(flap) * half_, out_ = r * cos(flap) * half_, back = f * (-0.17 - 0.1 * tuck) * s;
  vec2 a = (stroke - out_ + back).xy, b = (stroke + out_ + back).xy, nose = f.xy * s * 0.22, tail = -f.xy * s * 0.27;
  /* the chord of a wing, as wide as it is seen */
  float ca = abs(a.x * f.y - a.y * f.x) / max(length(a), 1e-3), cb = abs(b.x * f.y - b.y * f.x) / max(length(b), 1e-3);
  trail = (B.xy + (A.xy - lens.xy) * B.z / away) * k * open * 0.6;
  float run = length(trail), most = s * 3.0;
  trail *= min(1.0, most / max(run, 1e-3));
  wings = vec4(a, b);
  spine = vec4(nose, tail);
  vec2 pad = abs(trail) * 0.5 + 0.13 * s + 1.0;
  vec2 lo = min(min(a, b), min(nose, tail)) - pad, hi = max(max(a, b), max(nose, tail)) + pad;
  vec2 p = mix(lo, hi, seat.xy);
  at = vec4(p, max(0.035, 0.155 * ca) * s, max(0.035, 0.155 * cb) * s);
  float fog = clamp(haze * (0.16 - A.z * 0.62), 0.0, 0.86);
  dark = (1.0 - fog) * (0.42 * s) / (0.42 * s + min(run, most) * 0.75);
  dark = dark < minimum ? 0.0 : dark;
  gl_Position = vec4((mid + p) * 2.0 / view.xy, 0.0, 1.0);
}`;
export const swarmBirdFrag = `#version 300 es
precision highp float;
in vec4 wings, spine; in vec4 at; in vec2 trail; in float dark; out vec4 o;
uniform vec3 ink;
/* a tapering stroke, never thinner than a pixel: what is thinner gets paler instead */
float limb(vec2 p, vec2 a, vec2 b, float r0, float r1) {
  vec2 d = b - a;
  float h = clamp(dot(p - a, d) / max(dot(d, d), 1e-4), 0.0, 1.0), r = mix(r0, r1, h), fat = max(r, 0.5);
  return clamp(fat - length(p - a - d * h) + 0.5, 0.0, 1.0) * r / fat;
}
void main() {
  vec2 p = at.xy - trail * clamp(dot(at.xy, trail) / max(dot(trail, trail), 1e-4), -0.5, 0.5);
  float s = at.z + at.w;
  float c = max(limb(p, vec2(0.0), wings.xy, at.z, at.z * 0.22), limb(p, vec2(0.0), wings.zw, at.w, at.w * 0.22));
  c = max(c, limb(p, spine.xy, spine.zw, length(spine.xy - spine.zw) * 0.13 + 0.05, length(spine.xy - spine.zw) * 0.08 + 0.05));
  c = min(c * dark, 1.0);
  o = vec4(ink * c, c);
}`;

/** A single large bird: the falcon, or a starling that crosses right in front of the lens, out of focus. */
export const swarmLoneVert = `#version 300 es
precision highp float;
uniform vec4 box; uniform vec2 view; out vec2 p;
void main() { vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)); p = mix(box.xy, box.zw, c); gl_Position = vec4(p * 2.0 / view, 0.0, 1.0); }`;
export const swarmLoneFrag = `#version 300 es
precision highp float;
in vec2 p; out vec4 o;
uniform vec4 joints[5]; uniform vec4 girth; uniform vec2 trail; uniform vec3 ink; uniform float soft, dark, looks, broad;
float limb(vec2 q, vec2 a, vec2 b, float r0, float r1) {
  vec2 d = b - a;
  float h = clamp(dot(q - a, d) / max(dot(d, d), 1e-4), 0.0, 1.0);
  return length(q - a - d * h) - mix(r0, r1, h);
}
float wedge(vec2 q, vec2 a, vec2 b, vec2 c) {
  vec2 ab = b - a, bc = c - b, ca = a - c, qa = q - a, qb = q - b, qc = q - c;
  vec2 x = qa - ab * clamp(dot(qa, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0), y = qb - bc * clamp(dot(qb, bc) / max(dot(bc, bc), 1e-4), 0.0, 1.0), z = qc - ca * clamp(dot(qc, ca) / max(dot(ca, ca), 1e-4), 0.0, 1.0);
  float turn = ab.x * ca.y - ab.y * ca.x < 0.0 ? -1.0 : 1.0;
  vec2 d = min(min(vec2(dot(x, x), turn * (qa.x * ab.y - qa.y * ab.x)), vec2(dot(y, y), turn * (qb.x * bc.y - qb.y * bc.x))), vec2(dot(z, z), turn * (qc.x * ca.y - qc.y * ca.x)));
  return -sqrt(d.x) * (d.y > 0.0 ? 1.0 : -1.0);
}
float bird(vec2 q) {
  vec2 mid = joints[4].xy;
  float d = min(limb(q, joints[0].xy, mid, girth.x * 0.5, girth.x), limb(q, mid, joints[0].zw, girth.x, girth.x * 0.5));
  d = min(d, min(limb(q, joints[1].xy, joints[2].xy, girth.y, girth.z), limb(q, joints[1].zw, joints[2].zw, girth.y, girth.z)));
  d = min(d, min(limb(q, joints[2].xy, joints[3].xy, girth.z, girth.w), limb(q, joints[2].zw, joints[3].zw, girth.z, girth.w)));
  /* the arm feathers: from the wrist back to the body */
  d = min(d, min(limb(q, joints[2].xy, joints[4].zw, girth.z, girth.y), limb(q, joints[2].zw, joints[4].zw, girth.z, girth.y)));
  /* a starling's wing is a plain triangle, broad where it leaves the body */
  if (broad > 0.5) d = min(limb(q, joints[0].xy, mid, girth.x * 0.7, girth.x * 1.5), min(limb(q, mid, joints[0].zw, girth.x * 1.5, girth.x), min(wedge(q, mid, joints[3].xy, joints[4].zw), wedge(q, mid, joints[3].zw, joints[4].zw)) - girth.w));
  float e = clamp(0.5 - d / soft, 0.0, 1.0);
  return e * e * (3.0 - 2.0 * e);
}
void main() {
  float e = 0.0;
  for (int i = 0; i < 24; i++) {
    float k = (float(i) + 0.5) / looks - 0.5;
    if (float(i) < looks) e += bird(p - trail * k);
  }
  e *= dark / looks;
  o = vec4(ink * e, e);
}`;
