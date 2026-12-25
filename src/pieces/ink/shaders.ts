import { glslKit } from '../../core';

const inkHead = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

const inkCubic = `vec2 soft(sampler2D t, vec4 at, vec2 n, vec2 p) {
  vec2 q = clamp((p - at.xy) * at.zw, vec2(0.0), vec2(1.0)) * (n - 1.0) + 0.5;
  vec2 i = floor(q - 0.5) + 0.5, f = q - i, g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0, w3 = f * f * f / 6.0, w1 = 2.0 / 3.0 - 0.5 * f * f * (2.0 - f), w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3, p0 = (i - 1.0 + w1 / a) / n, p1 = (i + 1.0 + w3 / b) / n;
  return (textureLod(t, p0, 0.0).xy * a.x + textureLod(t, vec2(p1.x, p0.y), 0.0).xy * b.x) * a.y
       + (textureLod(t, vec2(p0.x, p1.y), 0.0).xy * a.x + textureLod(t, p1, 0.0).xy * b.x) * b.y;
}`;

/** Where the water at each point came from. Cubic between the nodes of the grid, so no edge ever shows a corner. */
export const inkMapFrag = `${inkHead}
in vec2 uv;
uniform sampler2D far, near, hand;     // the maps of two films (or two maps of one), and what the hand has moved
uniform vec4 farAt, nearAt, handAt;    // first node, and one over the span
uniform vec2 farSize, nearSize, handSize;
uniform vec2 stage;                    // half of it, in units
uniform vec3 eye;                      // middle and size of what the camera sees
uniform vec4 sway;
uniform float stirred;
out vec4 o;
${inkCubic}
void main() {
  vec2 q = eye.xy + (uv * 2.0 - 1.0) * stage * eye.z, p = q;
  p += sway.x * vec2(sin(p.y * 5.1 + sway.y), sin(p.x * 3.7 + sway.z));
  if (stirred > 0.5) p += soft(hand, handAt, handSize, p);
  if (stirred > 1.5) { o = vec4(p - q, 0.0, 0.0); return; }
  o = vec4(p + soft(far, farAt, farSize, p) - q, p + soft(near, nearAt, nearSize, p) - q);   // as a difference: half floats are finest near nought
}`;

/**
 * Ink in water has thickness. A drop is a ball: most ink where the look through it is longest, thin skins that show as
 * fine dark lines, and a tinge in the water it brought along. All of that is told once, along the radius of the drop as
 * it fell; the water rolls it up. What a pixel sees is the mean over the radii that cross it while the shutter is open,
 * taken from the integral, so neither fine folds nor speed can flicker.
 */
const inkBrew = `
uniform vec4 drops[4];         // middle of the lower end, radius, length of the thread above it
uniform vec3 second;
uniform float wide;              // the same ink covers more water as it spreads
uniform sampler2D grain;
/* Along the radius of the nearest drop: 0 in its middle, 1 at its skin. */
float rho(vec2 p) {
  float x = 99.0;
  for (int i = 0; i < 4; i++) { vec2 q = p - drops[i].xy; x = min(x, length(vec2(q.x, q.y - clamp(q.y, 0.0, drops[i].w))) / drops[i].z); }
  return x;
}
float ramp(float x, float c, float w) { return -w * log(1.0 + exp((c - x) / w)); }
float skin(float x, float c, float w) { return w * tanh((x - c) / w); }
float drunk(float x) {
  return 10.0 * ramp(x, 0.36, 0.12) + 1.7 * ramp(x, 0.94, 0.12) + 0.8 * ramp(x, 1.45, 0.2)
    + 3.6 * skin(x, 1.0, 0.05) + 2.4 * skin(x, 0.7, 0.05) + 0.6 * skin(x, 1.3, 0.07);
}
float redAt(vec2 p) { return length(p - second.xy) - second.z; }
/* a: where this water was; bx, by: the water a pixel to the right and above; late: here, when the shutter closes. */
float brew(vec2 a, vec2 bx, vec2 by, vec2 late, float fat) {
  float x = rho(a), y = rho(late);
  float much = 0.0;
  if (min(x, y) * fat <= 2.6) {
  /* The finest folds have run into each other: ink creeps two pixels, or a little of its own depth. */
  float foot = min(2.2 * max(abs(rho(bx) - x), abs(rho(by) - x)) * fat, 0.8);
  float fold = textureLod(grain, a * 0.7, max(log2(length(vec4(bx - a, by - a)) * 180.0), 0.0)).x - 0.5;
  x = x * fat + 0.3 * fold; y = y * fat + 0.3 * fold;
  float lo = min(x, y) - 0.5 * foot, hi = max(max(x, y) + 0.5 * foot, lo + 0.05);
  much = max(drunk(hi) - drunk(lo), 0.0) / (hi - lo) * wide;
  }
  return much;
}
`;

/** How much further out than the stage the picture of the cloud reaches. */
export const INK_ROUND = 1.14;
/** Two maps at once, as differences, smooth and at half the size. */
export const inkTraceFrag = `${inkHead}
in vec2 uv;
uniform sampler2D black, red;
uniform vec4 at;
uniform vec2 size, stage;
out vec4 o;
${inkCubic}
void main() {
  vec2 p = (uv * 2.0 - 1.0) * stage;
  o = vec4(soft(black, at, size, p), soft(red, at, size, p));
}`;
/** The drops further back, for a small picture that is blurred afterwards. */
export const inkDeepFrag = `${inkHead}
in vec2 uv;
uniform sampler2D black;
uniform vec4 at;
uniform vec2 size, stage, dim;
uniform vec3 eye;
${inkBrew}${inkCubic}
out vec4 o;
vec2 origin(vec2 at0) { vec2 p = eye.xy + (at0 * 2.0 - 1.0) * stage * eye.z; return p + soft(black, at, size, p); }
void main() {
  vec2 m = origin(uv);
  o = vec4(brew(m, origin(uv + vec2(dim.x, 0.0)), origin(uv + vec2(0.0, dim.y)), m, 0.9), 0.0, 0.0, 1.0);
}`;
/** The cloud when the drops have opened: how much black, how far to the red, how much in the veil, how much further back. */
export const inkCloudFrag = `${inkHead}
in vec2 uv;
uniform sampler2D trace, trace2, deep;
uniform vec2 stage, dim;
${inkBrew}
out vec4 o;
vec4 origin(vec2 at) { return textureLod(trace, at, 0.0) + ((at * 2.0 - 1.0) * stage).xyxy; }
vec2 behind(vec2 at) { return textureLod(trace2, at, 0.0).xy + (at * 2.0 - 1.0) * stage; }
void main() {
  vec4 m = origin(uv), x = origin(uv + vec2(dim.x, 0.0)), y = origin(uv + vec2(0.0, dim.y));
  vec2 n = behind(uv);
  float e = dim.x * stage.x * 2.0, r = redAt(m.zw), drawn = max(length(vec4(x.zw - m.zw, y.zw - m.zw)) * 0.5, 0.35 * e);
  /* Water that was never near the red stays well outside, however close the two were folded: no specks. */
  float d = r / max(length(vec2(redAt(x.zw) - r, redAt(y.zw) - r)), drawn) * e;
  r = r > 0.0 ? max(d, 0.5 * r) : d;
  o = vec4(brew(m.xy, x.xy, y.xy, m.xy, 1.0), clamp(r, -60.0 * e, 45.0 * e), brew(n, behind(uv + vec2(dim.x, 0.0)), behind(uv + vec2(0.0, dim.y)), n, VEIL), textureLod(deep, uv, 0.0).x);
}`.replace('VEIL', '0.8');
/** The word, and what ink the cloud leaves in it: distance to the letters, the black, the distance to the red. */
export const inkBakeFrag = `${inkHead}
in vec2 uv;
uniform sampler2D trace, word, still;
uniform vec2 stage, dim;
out vec4 o;
vec2 origin(vec2 at) { return textureLod(trace, at, 0.0).xy + (at * 2.0 - 1.0) * stage; }
vec2 seen(vec2 p, float lod) { return textureLod(still, p / (stage * ${INK_ROUND.toFixed(2)} * 2.0) + 0.5, lod).xy; }
void main() {
  vec2 m = origin(uv), x = origin(uv + vec2(dim.x, 0.0)), y = origin(uv + vec2(0.0, dim.y));
  float e = dim.x * stage.x * 2.0, drawn = length(vec4(x - m, y - m));
  vec2 s = seen(m, max(log2(drawn / e), 0.0));
  float r = seen(m, 0.0).y;
  float d = r / max(length(vec2(seen(x, 0.0).y - r, seen(y, 0.0).y - r)), 0.5 * drawn) * e;
  r = r > 0.0 ? max(d, 0.5 * r) : d;
  /* Red threads too fine for this picture would come back as specks. */
  r = clamp(r, -60.0 * e, 45.0 * e) + 3.0 * e * smoothstep(5.0, 12.0, drawn / (e * 1.414));
  o = vec4(textureLod(word, uv, 0.0).x, s.x, r, 1.0);
}`;

/** A soft copy of the ink for its shadow on the wall. */
export const inkDuskFrag = `${inkHead}
in vec2 uv;
uniform sampler2D map0, cloud;
uniform vec2 stage;
uniform vec4 mode;
uniform float reach, left;
uniform vec3 eye;
${inkBrew}
out vec4 o;
void main() {
  vec4 m = textureLod(map0, uv, 0.0) + (eye.xy + (uv * 2.0 - 1.0) * stage * eye.z).xyxy;
  float k;
  if (mode.x > 0.5) {
    vec4 c = textureLod(cloud, m.xy / (stage * 2.0) + 0.5, 0.0);
    k = mix(1.0 - exp(-c.y), clamp(0.5 - c.x / reach, 0.0, 1.0), mode.z) * left;
  } else {
    k = 1.0 - exp(-0.35 * brew(m.xy, m.xy + vec2(reach, 0.0), m.xy + vec2(0.0, reach), m.xy, 1.0));
    if (mode.y > 0.5) k = max(k, clamp(0.5 - redAt(m.zw) / reach, 0.0, 1.0));
    k *= left;
  }
  o = vec4(k);
}`;
export const inkBlurFrag = `${inkHead}
in vec2 uv;
uniform sampler2D src;
uniform vec2 way;
out vec4 o;
void main() {
  o = textureLod(src, uv, 0.0) * 0.227;
  o += (textureLod(src, uv + way * 1.385, 0.0) + textureLod(src, uv - way * 1.385, 0.0)) * 0.316;
  o += (textureLod(src, uv + way * 3.231, 0.0) + textureLod(src, uv - way * 3.231, 0.0)) * 0.0703;
}`;

const inkSheet = `${inkHead}
in vec2 uv;
uniform sampler2D map0, map1, map2, map3, touched, cloud, still, dusk, veils, deep, mist;
uniform float chain;           // the second map leads on to the cloud
uniform vec2 stage, dim;
uniform float pixel, dense, bare, sweep, seep, fog, begun;
uniform vec4 mode;             // 1 the first map leads to the word, 0 to the drop; the second is in use; gather; solid
uniform vec4 thin;             // how dense the two veils are, what is left of the word on its way out, and of the red
uniform vec3 eye;
uniform vec3 ink, tint, ground;
uniform vec4 dabs[6];
${inkBrew}
${glslKit}
out vec4 o;

vec4 origin(sampler2D map, vec2 at) { return textureLod(map, at, 0.0) + (eye.xy + (at * 2.0 - 1.0) * stage * eye.z).xyxy; }
vec2 spot(vec2 p) { return p / (stage * ${INK_ROUND.toFixed(2)} * 2.0) + 0.5; }
/* Part of the exposure during which an edge that moved from a to b left this pixel inside. */
vec2 swept(vec2 a, vec2 b, vec2 soft) {
  vec2 lo = min(a, b) - soft, hi = max(a, b) + soft;
  return clamp(hi / (hi - lo), 0.0, 1.0);
}
/* Distances to the letters and to the red. */
vec2 edges(vec4 m) {
  vec2 c = vec2(1.0);
  if (mode.x < 0.5) { if (mode.y > 0.5) c.y = redAt(m.zw); }
  else {
    c = textureLod(cloud, m.xy / (stage * 2.0) + 0.5, 0.0).xz;
    if (chain > 0.5) c.y = textureLod(still, spot(m.zw), 0.0).y;
  }
  return c;
}
/* What the front sheet of water does to the light behind it. x: black, y: red, z: light from the side on both. */
vec3 sheet(sampler2D map, vec2 at, float strong, float blur, float shell, float sharp) {
  vec4 m = origin(map, at), mx = origin(map, at + vec2(dim.x, 0.0)), my = origin(map, at + vec2(0.0, dim.y)), end = sweep * sharp > 0.5 ? origin(map1, at) : m;
  /* One way out: Direct3D's compiler loses track of a value that is returned from four places. */
  vec3 seen = vec3(0.0);
  float e = pixel * eye.z, water = 0.0;
  if (mode.x < 0.5) water = brew(m.xy, mx.xy, my.xy, end.xy, 1.0) * strong * begun;
  seen.x = water;
  bool more = mode.x > 0.5 || mode.y > 0.5;
  vec2 s = more ? edges(m) : vec2(1.0);
  /* Letters: clear water and solid ink need no further look. */
  if (mode.w > 0.999 && sweep < 0.5 && s.y > 0.01) { if (s.x < -0.02) { seen = vec3(9.0, 0.0, 0.0); more = false; } else if (s.x > pixel * 12.0) { seen = vec3(0.0); more = false; } }
  if (more) {
  vec2 sx = edges(mx) - s, sy = edges(my) - s, late = edges(end);
  float drawn = length(vec4(mx.xy - m.xy, my.xy - m.xy)), other = length(vec4(mx.zw - m.zw, my.zw - m.zw));
  /* On the spine of a thread the distance has no slope to measure; there the drawing out of the water itself says how thin it is. */
  vec2 len = max(sqrt(sx * sx + sy * sy), max(0.5 * vec2(drawn, mode.x > 0.5 && chain < 0.5 ? drawn : other), vec2(pixel * 0.35)));
  if (chain > 0.5) len.y = max(other * 0.7071, pixel * 0.35);      // this one was measured already
  vec2 px = -s / len - vec2(0.0, 0.6 * mode.x * (1.0 - chain)), soft = max(vec2(0.6), (blur + (1.0 - thin.z) * vec2(0.012, 0.004) * mode.x) / pixel);
  vec2 on = sharp > 0.5 ? swept(px, sweep > 0.5 ? -late / len : px, soft) : smoothstep(-soft, soft, px), deep = max(px * pixel, 0.0);
  float black = water, g = 0.0, close = 0.5, pinch = clamp(pixel / len.x, 0.0, 1.0), stretch = drawn / (e * 1.414);
  if (mode.x > 0.5) {
    /* How far the water was drawn out here: past a point threads are finer than the picture, and only their average is left. */
    float mixed = smoothstep(2.5, 7.0, stretch) * mode.z, fold = textureLod(grain, m.xy * 2.3, 0.0).x;
    float body = (3.4 + 1.6 * fold) * (deep.x / (deep.x + 0.006) + shell * 0.4);   // no spine in a letter: it would look engraved
    /* solid: the edge is mixed, not multiplied, or it would come out jagged; where fingers draw it out the letter thins first */
    float whole = mode.w * (1.0 - 0.7 * smoothstep(1.15, 2.2, stretch));
    float letter = mix(on.x * body * strong * sqrt(pinch), -log(max(1.0 - on.x, 1.2e-4)), whole);
    letter = mix(letter, 0.5 * (1.0 - smoothstep(-0.004, 0.004, s.x)), mixed * (1.0 - mode.w));
    if (chain > 0.5) {
      vec2 w = dim * 3.0, gx = origin(map, at + vec2(w.x, 0.0)).zw - origin(map, at - vec2(w.x, 0.0)).zw, gy = origin(map, at + vec2(0.0, w.y)).zw - origin(map, at - vec2(0.0, w.y)).zw, hx = end.zw - m.zw;
      vec2 q = spot(m.zw), r = spot(end.zw);
      float lod = max(log2(max(other * 0.7071, length(hx) * 0.5) / (stage.x * ${(2 * INK_ROUND).toFixed(2)}) * float(textureSize(still, 0).x)), 0.0);
      /* Drawn together, the same ink stands closer; where the strokes have drawn it off hardly any is left. */
      close = 1.0 - exp(-textureLod(still, q, 5.0).x);
      water = textureLod(still, 0.5 * (q + r), lod).x * pow(clamp(abs(gx.x * gy.y - gx.y * gy.x) / (36.0 * e * e), 0.05, 3.0), 1.7);
    } else water = textureLod(cloud, m.xy / (stage * 2.0) + 0.5, 0.0).y;
    /* The letters fill from where the cloud is densest, in drifts, not all at once. */
    float drift = mix(1.0 - close, textureLod(grain, m.xy * 0.9 + 0.3, 0.0).x, 0.4);
    g = clamp(mode.z * 2.2 - drift * 1.2, 0.0, 1.0);
    g = g * g * (3.0 - 2.0 * g);
    black = mix(water * strong, letter, g) * thin.z;
  }
  float red = -log(1.0 - 0.9999 * (1.0 - exp(-3.5 * (1.0 + shell) * on.y * (mode.x > 0.5 ? thin.w : 1.0))) * (mode.x > 0.5 ? max((1.0 - g) * (1.0 - g), on.x) : 1.0));
  vec2 side = (sy * 0.8 - sx * 0.6) / len * exp(-deep / 0.016) * on * (1.0 - mode.w);
  seen = vec3(black, red, mix(side.x * g * clamp((stretch - 1.08) * 2.0, 0.0, 1.0), side.y, on.y));
  }
  return seen;
}`;
/** What lies behind the front sheet, out of focus and so drawn coarser. x and w: how much light the veil and the far drops let through. */
export const inkVeilFrag = `${inkSheet}
void main() {
  vec3 b = vec3(0.0), c = vec3(0.0);
  float back = 0.0, fade = clamp(1.0 - mode.z * 1.2, 0.0, 1.0);
  if (mode.x < 0.5) {
    vec4 m = origin(map2, uv);
    if (thin.x > 0.0) b.x = brew(m.xy, origin(map2, uv + vec2(dim.x, 0.0)).xy, origin(map2, uv + vec2(0.0, dim.y)).xy, m.xy, VEIL) * dense * thin.x * begun;
    if (thin.y > 0.0) back = textureLod(deep, uv, 0.0).x * dense * thin.y * begun;
    if (fog > 0.0) b.x += fog * textureLod(mist, spot(origin(map0, uv).xy), 0.0).x;
  } else if (chain > 0.5) {
    /* further back it follows a little later */
    vec2 w = dim * 3.0, gx = origin(map2, uv + vec2(w.x, 0.0)).zw - origin(map2, uv - vec2(w.x, 0.0)).zw, gy = origin(map2, uv + vec2(0.0, w.y)).zw - origin(map2, uv - vec2(0.0, w.y)).zw;
    vec2 v = textureLod(still, spot(origin(map2, uv).zw), 1.0).zw * vec2(thin.x, thin.y) * dense * fade * clamp(abs(gx.x * gy.y - gx.y * gy.x) / (36.0 * pixel * pixel * eye.z * eye.z), 0.03, 2.6);
    b.x = v.x; back = v.y;
  } else {
    if (thin.x > 0.0) b = sheet(map2, uv, dense * thin.x, 0.003, 0.35, 0.0);
    if (thin.y > 0.0) c = sheet(map3, uv, dense * thin.y, 0.007, 0.35, 0.0);
  }
  o = vec4(exp(-b.x - c.x), 1.0 - exp(-b.y - c.y * exp(-3.0 * b.x)), max(b.z, 0.0), exp(-back));
}`.replace('VEIL', '0.8');
/** All the black there is in the last moment, kept: the next drop falls into what the last one left. */
export const inkMistFrag = `${inkSheet}
void main() {
  float b = sheet(map0, uv, dense, 0.0, 0.7, 1.0).x;
  if (thin.x > 0.0) b += sheet(map2, uv, dense * thin.x, 0.003, 0.35, 0.0).x;
  if (thin.y > 0.0) b += sheet(map3, uv, dense * thin.y, 0.007, 0.35, 0.0).x;
  o = vec4(b, 0.0, 0.0, 1.0);
}`;
export const inkFrag = `${inkSheet}
uniform vec4 beads[2];         // the drops in the air: middle, radius, how far they fall while the shutter is open
uniform vec4 rings[2];         // where one went in, how long ago, how hard; and the surface: its height
uniform float line;
/* The surface seen from the side: rings run outwards and die down. */
float wave(float x) {
  float h = 0.0;
  for (int i = 0; i < 2; i++) {
    float d = abs(x - rings[i].x), a = rings[i].y, front = a * 0.85;
    h += rings[i].z * exp(-a * 2.6 - d * 1.5) * cos(d * 58.0 - a * 34.0) * (1.0 - smoothstep(front - 0.05, front + 0.05, d));
  }
  return h;
}
void main() {
  vec2 p = eye.xy + (uv * 2.0 - 1.0) * stage * eye.z;
  float e = pixel * eye.z, wet = step(-8.0, line), top = line + wave(p.x), over = (p.y - top) / e, air = clamp(over + 0.5, 0.0, 1.0) * wet;
  vec3 a = sheet(map0, uv, dense, 0.0, 0.7, 1.0);
  a.xy *= 1.0 - air;
  float shade = textureLod(dusk, uv + vec2(-0.012, 0.03), 0.0).x * (1.0 - air);
  vec4 light = vec4(ground * (1.0 - 0.2 * shade), 1.0) * (1.0 - bare) + vec4(0.0, 0.0, 0.0, 0.16 * shade * bare);
  /* the meniscus: a dark hair, and the light it takes from the water just below */
  float under = max(-over * e, 0.0), hair = wet * (0.42 * exp(-abs(over) * e / 0.0017) + 0.08 * exp(-under / 0.014) * (1.0 - air));
  light = mix(vec4(light.rgb * (1.0 - hair), light.a), light + vec4(0.0, 0.0, 0.0, hair * (1.0 - light.a)), bare);
  /* The second colour stays itself: seen through thin black it would turn brown, so behind black it is simply hidden. */
  vec4 back = textureLod(veils, uv, 0.0);
  back = mix(back, vec4(1.0, 0.0, 0.0, 1.0), air);
  light = mix(vec4(mix(ink, ground, 0.3 * (1.0 - bare)), 1.0), light, back.w);
  light = mix(vec4(ink + 0.035 * back.z, 1.0), light, back.x);
  light = mix(light, vec4(tint, 1.0), back.y * exp(-3.0 * a.x));
  light = mix(vec4(ink + 0.035 * max(a.z, 0.0), 1.0), light, exp(-a.x));
  light = mix(vec4(tint * (1.0 + 0.25 * a.z), 1.0), light, exp(-a.y));
  for (int i = 0; i < 2; i++) {
    /* A round drop on its way down: the part of the exposure it covers this pixel for. */
    vec2 q = p - beads[i].xy;
    float r = beads[i].z, smear = max(beads[i].w, e), h = sqrt(max(r * r - q.x * q.x, 0.0)), k = clamp((min(q.y + 0.5 * smear, h) - max(q.y - 0.5 * smear, -h)) / smear, 0.0, 1.0) * (wet > 0.5 ? air : 1.0) * step(1e-5, r);
    vec3 c = i == 0 ? ink : tint;
    vec2 w = (q - vec2(-0.32, 0.36) * r) / (vec2(0.2, 0.26) * r + vec2(0.0, 0.3 * smear) + 1e-5);
    light = mix(light, vec4(c + (0.5 - 0.3 * c) * exp(-dot(w, w) * 1.6) * 0.5, 1.0), k);
    /* its rings on the surface, seen from hardly above it */
    float t = rings[i].y;
    for (int j = 0; j < 2; j++) {
      float R = 0.5 * t - 0.09 * float(j), far = length(vec2(p.x - rings[i].x, (p.y - line - 0.004) * 9.0)), slope = max(length(vec2(p.x - rings[i].x, (p.y - line - 0.004) * 81.0)) / max(far, 1e-3), 1.0);
      float s = (far - R) / slope, u = step(0.0, R) * step(1e-4, rings[i].z) * exp(-s * s / (0.0011 * 0.0011 + 0.16 * e * e)) * 0.42 * exp(-t * 3.2) * wet;
      light = mix(vec4(light.rgb * (1.0 - u), light.a), light + vec4(0.0, 0.0, 0.0, u * (1.0 - light.a)), bare);
    }
  }
  if (seep > 0.5) {
    vec2 m = origin(touched, uv).xy, mx = origin(touched, uv + vec2(dim.x, 0.0)).xy, my = origin(touched, uv + vec2(0.0, dim.y)).xy;
    for (int i = 0; i < 6; i++) {
      float d = length(m - dabs[i].xy) - dabs[i].z, f = max(length(vec2(length(mx - dabs[i].xy) - dabs[i].z - d, length(my - dabs[i].xy) - dabs[i].z - d)), pixel * 0.35);
      float n = -d / f, h = max(n * pixel, 0.0), k = smoothstep(-0.6, 0.6, n) * (0.6 + 2.6 * h / (h + 0.008) + 30.0 * h) * sqrt(min(1.0, pixel / f)) * dabs[i].w * (1.0 - air);
      light = mix(vec4(tint, 1.0), light, exp(-k * 1.5));
    }
  }
  o = vec4((toSrgb(light.rgb / max(light.a, 1e-4)) + dither(gl_FragCoord.xy)) * light.a, light.a);
}`;
