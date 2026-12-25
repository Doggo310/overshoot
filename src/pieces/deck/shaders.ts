import { glslKit } from '../../core';

/**
 * One ray per pixel (several while the camera or the arm rushes) meets a plinth, a record and an arm. Each is a layer
 * of its own that works out its own soft edge, so the triangles only have to cover it; they never show.
 * The record is a field of grooves: where they are too fine to be seen their slopes become a distribution, and the
 * reflection of each lamp is the share of slopes that send it here. That share is a closed formula, so nothing can shimmer.
 */
export const deckVert = `#version 300 es
layout(location = 0) in vec3 place; // on the plate, or already on the screen when z is 9
uniform vec3 eyeB, rightB, upB, aimB;
uniform vec4 lens;
uniform float sink;
void main() {
  vec3 d = vec3(place.xy, place.z - sink) - eyeB;
  vec4 p = vec4(dot(d, rightB) / lens.x, dot(d, upB) / lens.y, 0.0, dot(d, aimB));
  gl_Position = place.z > 8.0 ? vec4(place.xy, 0.0, 1.0) : p;
}`;

const deckHead = `#version 300 es
precision highp float;
precision highp sampler2D;
out vec4 o;
uniform vec3 eyeA, eyeB, rightA, rightB, upA, upB, aimA, aimB;
uniform vec4 lens;    // tangent across, tangent up, radians per pixel, aperture
uniform vec2 focus;   // distance, 1 = straight from above
uniform vec4 disc;    // angle, angle passed while the shutter is open, taps, radius of the pin
uniform vec4 armA, armB; // needle x, y, direction, height
uniform vec3 ground, paper, head;
uniform vec4 cue;     // focus ring: inside, outside; low lamp; how far the lamps are open
uniform vec4 zone;    // inner, outer edge of the grooves; label; lift of the record
uniform vec2 size;
uniform float takes;
${glslKit}
const float PI = 3.14159265;
const vec3 KEY = vec3(-1.55, 2.95, 3.3);
const vec3 SOFT = vec3(2.6, 0.9, 3.4);

float sq(float x) { return x * x; }
struct Ray { vec3 o, d; vec2 dh; float down; };
/** The place of the arm at one moment: tip and back of the head, pivot, and the way from the needle to it. */
struct Arm { vec3 tip, back, post, along; float up; };
Arm place(float k) {
  vec4 a = mix(armA, armB, k);
  Arm m;
  m.along = vec3(cos(a.z), sin(a.z), 0.0);
  m.tip = vec3(a.xy, a.w + 0.056);
  m.back = m.tip + m.along * 0.13;
  m.post = vec3(a.xy, 0.128) + m.along * 1.2;
  m.up = a.w;
  return m;
}
/** Footprint of a pixel on the plate, out from the middle and around it. */
vec2 foot(Ray r, float t, vec2 R) {
  float grow = lens.z * t + lens.w * abs(t - focus.x) / focus.x * t;
  float c = dot(r.dh, R), s = 1.0 - c * c;
  return grow * vec2(sqrt(sq(c / r.down) + s), sqrt(s / (r.down * r.down) + c * c));
}
/** Closest approach of a ray to a segment: distance, way along the ray, share of the segment. */
vec3 near(vec3 p, vec3 d, vec3 a, vec3 b) {
  vec3 u = b - a, w = p - a;
  float uu = dot(u, u), ud = dot(u, d), uw = dot(u, w), dw = dot(d, w);
  float s = clamp((uw - ud * dw) / max(uu - ud * ud, 1e-5), 0.0, 1.0);
  float t = max(dot(a + u * s - p, d), 0.0);
  s = clamp(dot(p + d * t - a, u) / uu, 0.0, 1.0);
  return vec3(length(p + d * t - a - u * s), t, s);
}
vec3 matte(vec3 albedo, vec3 p, vec3 n, float key, float soft) {
  vec3 a = KEY - p, b = SOFT - p;
  float ka = max(dot(n, normalize(a)), 0.0) * 23.0 / dot(a, a), kb = max(dot(n, normalize(b)), 0.0) * 19.0 / dot(b, b);
  return albedo * (0.62 * ka * key + 0.40 * kb * soft + 0.05);
}

`;

/** Everything a layer shares: the loop over the shutter, and the way to the screen. */
const deckTail = `
void main() {
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float grain2 = fract(grain * 7.13 + 0.37);
  vec2 s = gl_FragCoord.xy / size * 2.0 - 1.0;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 24; i++) {
    if (float(i) >= takes) break;
    float k = takes < 1.5 ? 0.5 : (float(i) + grain) / takes;
    Ray r;
    r.o = mix(eyeA, eyeB, k);
    r.d = normalize(mix(aimA, aimB, k) + mix(rightA, rightB, k) * s.x * lens.x + mix(upA, upB, k) * s.y * lens.y);
    float h = length(r.d.xy);
    r.dh = h > 1e-4 ? r.d.xy / h : vec2(1.0, 0.0);
    r.down = max(-r.d.z, 0.02);
    sum += layer(r, k, grain2);
  }
  sum /= takes;
  vec3 c = sum.rgb / max(sum.a, 1e-4);
  c = mix(c, 0.72 + 0.28 * (1.0 - exp(-(c - 0.72) / 0.28)), step(0.72, c));
  o = vec4((toSrgb(c) + dither(gl_FragCoord.xy)) * sum.a, sum.a);
}`;

export const deckPlinthFrag = `${deckHead}
uniform vec4 box;     // time on the plinth: x, y, w, h
uniform vec3 ink, mark;
uniform sampler2D time;
/** How much of a lamp the paint sees past the arm. wide: tangent of half the lamp. */
float unshaded(vec3 p, vec3 lamp, float wide, Arm m) {
  vec3 d = normalize(lamp - p);
  vec3 a = near(p, d, m.back, m.post), b = near(p, d, m.tip, m.tip + m.along * 0.115), c = near(p, d, vec3(m.post.xy, 0.0), vec3(m.post.xy, 0.17));
  float tube = (1.0 - smoothstep(-1.0, 1.0, (a.x - 0.0165) / (wide * a.y + 0.002))) * min(1.0, 0.0165 / (wide * a.y + 0.004));
  return (1.0 - tube) * smoothstep(-1.0, 1.0, (b.x - 0.034) / (wide * b.y + 0.002)) * smoothstep(-1.0, 1.0, (c.x - 0.088) / (wide * c.y + 0.002));
}
vec4 layer(Ray r, float k, float grain) {
  Arm m = place(k);
  float t = (r.o.z + zone.w) / r.down;
  vec3 q = r.o + r.d * t;
  float rr = length(q.xy);
  vec2 R = q.xy / max(rr, 1e-4), f = foot(r, t, R);
  /* Shadows of the record and of the arm on the paint. */
  vec2 a = q.xy + (KEY.xy - q.xy) * zone.w / (KEY.z + zone.w), b = q.xy + (SOFT.xy - q.xy) * zone.w / (SOFT.z + zone.w);
  float key = smoothstep(-0.006, 0.006, length(a) - 1.0), soft = smoothstep(-0.035, 0.05, length(b) - 1.0);
  float touch = 1.0 - 0.55 * exp(-max(rr - 1.0, 0.0) / 0.018);
  key *= unshaded(q, KEY, 0.028, m);
  soft *= 0.35 + 0.65 * unshaded(q, SOFT, 0.2, m);
  vec2 u = (q.xy - box.xy) / box.zw;
  float inside = step(0.0, u.x) * step(u.x, 1.0) * step(0.0, u.y) * step(u.y, 1.0);
  float lod = log2(max(f.x / box.z * float(textureSize(time, 0).x), 1.0));
  vec3 paint = mix(ground, ink, textureLod(time, vec2(u.x, 1.0 - u.y), lod).a * inside);
  float line = smoothstep(-0.7, 0.7, (rr - cue.x) / max(f.x, 1e-4)) * smoothstep(-0.7, 0.7, (cue.y - rr) / max(f.x, 1e-4));
  vec3 c = matte(paint, q, vec3(0.0, 0.0, 1.0), key, soft) * touch;
  vec3 H = normalize(normalize(SOFT - q) - r.d);
  c += 0.006 * soft * exp(-(1.0 - H.z) * 22.0) * focus.y;
  c *= mix(smoothstep(11.0, 2.0, rr), 1.0, focus.y); // from down there the paint runs off into a dark room
  return vec4(mix(c, mark, line), 1.0); // the ring is a signal: no shadow falls on it
}
${deckTail}`;

/** `close`: near enough to see single grooves. From above that arithmetic is left out: there they are only slopes. */
export const deckVinylFrag = (close: boolean) => `${deckHead}
uniform vec3 low;     // direction of the low lamp
uniform sampler2D groove;
const float PITCH = 0.0030;
/** A lamp as the surface meets it: slope needed across the groove and along it, and what the angles leave of it. */
vec3 meet(vec3 L, vec3 V, vec2 R) {
  vec3 H = normalize(L + V);
  float hz = max(H.z, 0.08), c = 1.0 - clamp(dot(L, H), 0.0, 1.0), c2 = c * c, h2 = hz * hz;
  return vec3(dot(H.xy, R) / hz, dot(H.xy, vec2(-R.y, R.x)) / hz, (0.045 + 0.955 * c2 * c2 * c) / (8.0 * PI * max(V.z, 0.12) * h2 * h2));
}
/** Share of slopes, spread vr across and vt along around s0 and w0, that meet the lamp. */
float glint(vec3 m, float s0, float w0, float vr, float vt) {
  float r = m.x - s0, t = m.y - w0, q = vr * vt;
  return m.z * exp(-0.5 * (r * r * vt + t * t * vr) / q) * inversesqrt(q);
}
vec4 layer(Ray ray, float k, float grain) {
  Arm m = place(k);
  float t0 = ray.o.z / ray.down;
  vec3 p = ray.o + ray.d * t0, V = -ray.d;
  float r = max(length(p.xy), 0.2);
  vec2 R = p.xy / r, f = foot(ray, t0, R);
  float fr = f.x, ft = f.y;
  float over = smoothstep(1.0 + 0.6 * fr, 1.0 - 0.6 * fr, r);
  vec3 Lk = normalize(KEY - p), Ls = normalize(SOFT - p);

  /* The arm in the way of the lamps. */
  vec3 a = near(p, Lk, m.back, m.post), b = near(p, Lk, m.tip, m.tip + m.along * 0.115), c = near(p, Ls, m.tip, m.post);
  float key = (1.0 - (1.0 - smoothstep(-1.0, 1.0, (a.x - 0.0165) / (0.028 * a.y + 0.002))) * min(1.0, 0.0165 / (0.028 * a.y + 0.004)))
    * smoothstep(-1.0, 1.0, (b.x - 0.034) / (0.028 * b.y + 0.002));
  float soft = 1.0 - 0.3 * smoothstep(0.02 + 0.2 * c.y, 0.0, c.x) * min(1.0, 0.1 / (c.y + 0.05));

  float th = atan(p.y, p.x) + disc.x;
  float loud = 0.0, land = 0.0, tone = 0.0;
  float lod = clamp(log2(max(fr * 512.0, 1e-3)), 0.0, 4.0);
  float n = clamp(disc.z, 1.0, 3.0);
  for (int i = 0; i < 3; i++) {
    if (float(i) >= n) break;
    float at = th + disc.y * (n < 1.5 ? k - 0.5 : (float(i) + grain) / n - 0.5);
    vec3 g = textureLod(groove, vec2(at / (2.0 * PI), r), lod).rgb;
    loud += g.r; land += g.g; tone += g.b;
  }
  loud /= n; land /= n; tone = tone / n - 0.5;
  float sway = 0.03 + 0.3 * loud, per = sway * PITCH / r;
${close ? `
  float k1 = 90.0, k2 = 233.0;
  ft += r * abs(disc.y);
  float turns = (1.0 - r) / PITCH - th / (2.0 * PI);
  float w = exp(-10.0 * sq(fr / PITCH));
  float w1 = w * exp(-0.5 * sq(k1 * ft / r)), w2 = w * exp(-0.5 * sq(k2 * ft / r));
  float ring = floor(turns);
  float p1 = k1 * th + ring * 1.7, p2 = k2 * th + ring * 4.1;
  float shift = sway * (0.7 * sin(p1) * w1 + 0.3 * sin(p2) * w2);
  float lean = 0.6 * per * (0.7 * k1 * cos(p1) * w1 + 0.3 * k2 * cos(p2) * w2);
  float x = fract(turns) - 0.5 + shift * w;
  float g = 0.24 + 0.17 * loud;
  float wall = smoothstep(g + 0.09, g - 0.06, abs(x));
  float s0 = clamp(x * 9.0, -1.0, 1.0) * wall * 0.62 * w * (1.0 - land);
  float bare = mix(mix(0.16 - 0.1 * loud, 1.0, land), max(1.0 - wall, land), w);
  float rest = 1.0 - w * w, still1 = 1.0 - w1 * w1, still2 = 1.0 - w2 * w2;` : `
  const float k1 = 90.0, k2 = 233.0, w = 0.0, s0 = 0.0, lean = 0.0, rest = 1.0, still1 = 1.0, still2 = 1.0;
  float bare = mix(0.16 - 0.1 * loud, 1.0, land);`}
  float vr = 0.006 + rest * (0.05 + 0.16 * loud);
  float vt = 0.0005 + 0.0075 * loud * loud + 0.0007 * abs(tone) + per * per * 0.25 * (0.5 * k1 * k1 * still1 + 0.1 * k2 * k2 * still2);
  float cut = (1.0 - bare) * (0.55 + 0.9 * loud + 0.8 * tone * (1.0 - w));
  /* The rim is rounded, and so is the step at the label. */
  float rim = smoothstep(0.984, 1.0, r) - 0.8 * smoothstep(zone.z + 0.016, zone.z + 0.002, r), bend = 0.05 * abs(rim);
  key *= 24.0 * cue.w; soft *= 1.9 * cue.w;
  vec3 mk = meet(Lk, V, R), ms = meet(Ls, V, R);
  float v = key * (cut * glint(mk, s0, lean, vr + 0.0011, vt + 0.0011) + bare * glint(mk, rim * 0.6, 0.0, 0.0016 + bend, 0.0016))
    + soft * (cut * glint(ms, s0, lean, vr + 0.006, vt + 0.006) + bare * glint(ms, rim * 0.6, 0.0, 0.0355 + bend, 0.0355));
${close ? `  v += cue.z * 0.24 * (cut + 0.25 * bare) * glint(meet(low, V, R), s0, lean, vr * 0.8 + 0.004, vt + 0.004);` : ''}
  vec3 col = vec3(0.0035) + vec3(1.0, 0.985, 0.965) * v;
  col *= 1.0 - 0.75 * smoothstep(0.012, 0.0, r - zone.z);
  return vec4(col, 1.0) * over;
}
${deckTail}`;

const deckStudio = `
/** The studio as polished metal sees it. */
vec3 studio(vec3 p, vec3 d, float dim) {
  float box = smoothstep(0.36, 0.52, d.z) * smoothstep(-0.05, 0.3, d.x + 0.25 * d.y) * smoothstep(0.98, 0.86, d.x);
  float strip = smoothstep(0.045 + dim, 0.02 - dim * 0.4, abs(dot(d, normalize(vec3(0.72, 0.38, 0.0))) + 0.42 - 0.1 * d.z)) * smoothstep(0.1, 0.3, d.z);
  vec3 c = vec3(0.025 + 0.05 * max(d.z, 0.0)) + 0.95 * box + 1.9 * strip * 0.0325 / (0.0325 + dim * 0.6);
  float down = smoothstep(0.02 + dim, -0.06 - dim, d.z);
  vec2 hit = p.xy + d.xy * (p.z + 0.05) / max(-d.z, 0.05);
  vec3 under = mix(vec3(0.012), ground * 0.45, smoothstep(0.99, 1.01, length(hit)));
  under = mix(under, paper * 0.6, smoothstep(zone.z + 0.01, zone.z - 0.01, length(hit)));
  // At a glancing angle everything below is squeezed into a line: take its average.
  under = mix(vec3(0.05), under, smoothstep(0.05, 0.4, -d.z) * (1.0 - min(dim * 2.0, 1.0)));
  return mix(c, under, down);
}
`;

export const deckLabelFrag = `${deckHead}${deckStudio}
uniform sampler2D label;
vec4 layer(Ray ray, float k, float grain) {
  Arm m = place(k);
  float t0 = ray.o.z / ray.down;
  vec3 p = ray.o + ray.d * t0;
  float r = length(p.xy), fr = foot(ray, t0, p.xy / max(r, 1e-4)).x;
  float on = smoothstep(zone.z + fr, zone.z - fr, r);
  float print = 0.0, n = max(1.0, disc.z);
  float lod = log2(max(fr / zone.z * 384.0, 1.0)) + 0.15;
  for (int i = 0; i < 12; i++) {
    if (float(i) >= n) break;
    float a = disc.x + disc.y * (n < 1.5 ? k - 0.5 : (float(i) + grain) / n - 0.5);
    vec2 q = vec2(cos(a) * p.x - sin(a) * p.y, sin(a) * p.x + cos(a) * p.y) / zone.z;
    print += textureLod(label, q * vec2(0.5, -0.5) + 0.5, lod).a;
  }
  print /= n;
  float luma = dot(paper, vec3(0.3, 0.6, 0.1));
  vec3 type = mix(vec3(0.86), vec3(0.0035), step(0.2, luma));
  vec3 b = near(p, normalize(KEY - p), m.tip, m.tip + m.along * 0.115);
  vec3 lab = matte(mix(paper, type, print), p, vec3(0.0, 0.0, 1.0), smoothstep(-1.0, 1.0, (b.x - 0.034) / (0.028 * b.y + 0.002)), 1.0);
  lab *= 1.0 - 0.35 * smoothstep(zone.z - 0.012, zone.z, r);
  /* Pin in the middle: a small steel dome in a hole. */
  vec3 dn = normalize(vec3(p.xy / disc.w * 0.42, 0.9));
  lab = mix(lab, vec3(0.004), smoothstep(disc.w + 0.004 + fr, disc.w + 0.004 - fr, r));
  lab = mix(lab, studio(p + vec3(0.0, 0.0, 0.02), reflect(ray.d, dn), 0.3), smoothstep(disc.w + fr, disc.w - fr, r));
  return vec4(lab, 1.0) * on;
}
${deckTail}`;

/** Dust: a short fibre. */
export const deckSpeckFrag = `${deckHead}
uniform vec4 speckA, speckB;
vec4 layer(Ray r, float k, float grain) {
  vec4 s = mix(speckA, speckB, k);
  vec3 fibre = vec3(0.0024, 0.0009, 0.0005), hit = near(r.o, r.d, s.xyz - fibre, s.xyz + fibre);
  float g = lens.z * hit.y + lens.w * abs(hit.y - focus.x);
  return vec4(vec3(0.92), 1.0) * smoothstep(s.w + g, s.w - g, hit.x) * min(1.0, sq(s.w / (0.4 * g + 0.001)));
}
${deckTail}`;

export const deckArmFrag = `${deckHead}${deckStudio}
float slab(vec3 p, vec3 b, float r) { vec3 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r; }

/* The arm: x along it from the needle to the pivot, y across. Returns distance and which part. */
vec2 arm(vec3 p) {
  float len = 1.2;
  vec3 q = p - vec3(0.055, 0.0, 0.056);
  // The head: a block that tapers towards the needle, so it points.
  float taper = 1.0 - 0.30 * smoothstep(0.09, -0.09, q.x);
  vec2 d = vec2(slab(vec3(q.x, q.y / taper, (q.z - 0.0165) / mix(1.0, taper, 0.8) + 0.0165), vec3(0.082, 0.034, 0.0172), 0.004) * 0.72, 1.0);
  float t = clamp((p.x - 0.11) / (len + 0.13 - 0.11), 0.0, 1.0);
  float tube = max(length(vec2(p.y, p.z - mix(0.0545, 0.128, t))) - 0.0148, max(0.128 - p.x, p.x - len - 0.2));
  if (tube < d.x) d = vec2(tube, 2.0);
  vec3 n = p - vec3(0.003, 0.0, 0.0);
  float h = clamp(n.z / 0.046, 0.0, 1.0);
  float pin = length(n - vec3(0.022 * h, 0.0, 0.046 * h)) - mix(0.0012, 0.0062, h);
  if (pin < d.x) d = vec2(pin, 3.0);
  vec2 k = vec2(length(p.xy - vec2(len, 0.0)) - 0.088, abs(p.z - 0.04) - 0.13);
  float post = length(max(k + 0.006, 0.0)) + min(max(k.x + 0.006, k.y + 0.006), 0.0) - 0.006;
  if (post < d.x) d = vec2(post, 4.0);
  return d;
}


vec4 layer(Ray ray, float k, float grain) {
  Arm m = place(k);
  vec3 across = vec3(-m.along.y, m.along.x, 0.0), V = -ray.d;
  vec3 from = ray.o - vec3(m.tip.xy, 0.0);
  vec3 o1 = vec3(dot(from, m.along), dot(from, across), ray.o.z), d1 = vec3(dot(ray.d, m.along), dot(ray.d, across), ray.d.z);
  float t0 = ray.o.z / ray.down;
  float end = length(ray.o.xy + ray.d.xy * t0) < 1.0 ? t0 : (ray.o.z + zone.w) / ray.down;
  float t = max(0.02, (ray.o.z - 0.23) / ray.down);
  float best = 1e3, tb = t, part = 0.0;
  for (int i = 0; i < 44; i++) {
    vec3 q = o1 + d1 * t;
    q.z -= m.up * clamp(1.0 - q.x / 1.2, 0.0, 1.0);
    vec2 d = arm(q);
    float g = lens.z * t + lens.w * (abs(t - focus.x) + max(t - focus.x - 0.35, 0.0)), e = d.x / g;
    if (e < best) { best = e; tb = t; part = d.y; }
    if (d.x < 0.15 * g || t > end) break;
    t = min(t + max(d.x * 0.92, 0.0004), end + 0.003);
  }
  float cover = smoothstep(0.95, 0.12, best);
  vec3 q = o1 + d1 * tb;
  q.z -= m.up * clamp(1.0 - q.x / 1.2, 0.0, 1.0);
  float e = max(0.0008, lens.z * tb * 0.5), m0 = arm(q).x;
  vec3 n = vec3(arm(q + vec3(e, 0.0, 0.0)).x, arm(q + vec3(0.0, e, 0.0)).x, arm(q + vec3(0.0, 0.0, e)).x) - m0 + 1e-7;
  bool tube = part > 1.5 && part < 2.5, pin = part > 2.5 && part < 3.5;
  if (tube) n = vec3(0.0, q.y, q.z - mix(0.0545, 0.128, clamp((q.x - 0.11) / 1.22, 0.0, 1.0)));
  if (pin) n = vec3(q.x - 0.003 - 0.022 * clamp(q.z / 0.046, 0.0, 1.0), q.y, 0.02 * abs(q.y));
  n = normalize(n);
  vec3 N = vec3(m.along.xy * n.x + across.xy * n.y, n.z), P = ray.o + ray.d * tb;
  float c = 1.0 - clamp(dot(N, V), 0.0, 1.0), c2 = c * c, fres = 0.04 + 0.96 * c2 * c2 * c;
  float dim = clamp((lens.z * tb + lens.w * abs(tb - focus.x)) / (pin ? 0.0035 : 0.0165), part > 3.5 ? 0.6 : 0.0, pin ? 0.22 : 0.7);
  vec3 room = studio(P, reflect(ray.d, N), dim);
  vec3 body = matte(part > 3.5 ? vec3(0.012) : head, P, N, 1.0, 0.7 + 0.3 * N.z) + fres * 0.8 * room;
  if (part < 1.5) body += head * 0.22 * max(dot(N, V), 0.0);
  if (tube) body = 0.9 * room + 0.02;
  if (pin) body = 0.75 * mix(room, vec3(dot(room, vec3(0.3, 0.5, 0.2))), 0.7) + matte(vec3(0.22), P, N, 1.0, 1.0);
  return vec4(body, 1.0) * cover;
}
${deckTail}`;

/** Lays a picture made small over the whole stage. */
export const deckCopyFrag = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D src;
void main() { o = texture(src, uv); }`;
