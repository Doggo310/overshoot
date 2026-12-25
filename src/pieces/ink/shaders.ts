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
uniform float stirred, flip;             // the last sheet of the bloom is seen from behind: the same water, mirrored
out vec4 o;
${inkCubic}
void main() {
  vec2 q = eye.xy + (uv * 2.0 - 1.0) * stage * eye.z, p = q;
  p += sway.x * vec2(sin(p.y * 5.1 + sway.y), sin(p.x * 3.7 + sway.z));
  if (stirred > 0.5) p += soft(hand, handAt, handSize, p);
  if (stirred > 1.5) { o = vec4(p - q, 0.0, 0.0); return; }
  if (flip < 8.0) p.x = 2.0 * flip - p.x;
  o = vec4(p + soft(far, farAt, farSize, p) - q, p + soft(near, nearAt, nearSize, p) - q);   // as a difference: half floats are finest near nought
}`;

const inkBlobs = `
uniform vec4 drops[4];         // middle of the lower end, radius, length of the thread above it
uniform vec3 second;
float dropAt(vec2 p) {
  float d = 9.0;
  for (int i = 0; i < 4; i++) { vec2 q = p - drops[i].xy; d = min(d, length(vec2(q.x, q.y - clamp(q.y, 0.0, drops[i].w))) - drops[i].z); }
  return d;
}
float redAt(vec2 p) { return length(p - second.xy) - second.z; }
`;

/** How much further out than the stage the picture of the cloud reaches. */
export const INK_ROUND = 1.14;
const inkOnce = `
/* A distance that keeps its measure although the water was drawn out: x black, y red, in units. */
vec2 measure(vec2 s, vec2 x, vec2 y, vec2 drawn, float texel) {
  vec2 sx = x - s, sy = y - s;
  vec2 d = s / max(sqrt(sx * sx + sy * sy), 0.5 * drawn) * texel;
  /* Water that was never near the ink stays well outside, however close the two were folded: no specks. */
  return clamp(mix(d, max(d, 0.5 * s), step(0.0, s)), vec2(-60.0 * texel), vec2(12.0 * texel));
}`;
/* Ink is not even: it lies in leaves. Told in the place and the depth it had when it fell, so the leaves are rolled up with it. */
const inkVeins = `
uniform sampler2D grain;
float leaves(vec2 at, float deep) {
  float fold = textureLod(grain, at * 2.3 + vec2(0.0, deep * 3.0), 0.0).x, lines = textureLod(grain, vec2(deep * 7.0, at.x * 0.8 + at.y * 0.5), 0.0).x;
  return 0.3 + 1.4 * lines * (0.5 + fold);
}`;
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
/** The cloud when the drop has opened: distances to the black and to the red. */
export const inkCloudFrag = `${inkHead}
in vec2 uv;
uniform sampler2D trace;
uniform vec2 stage, dim;
${inkBlobs}${inkOnce}${inkVeins}
out vec4 o;
vec4 origin(vec2 at) { return textureLod(trace, at, 0.0) + ((at * 2.0 - 1.0) * stage).xyxy; }
void main() {
  vec4 m = origin(uv), x = origin(uv + vec2(dim.x, 0.0)), y = origin(uv + vec2(0.0, dim.y));
  vec2 drawn = vec2(length(vec4(x.xy - m.xy, y.xy - m.xy)), length(vec4(x.zw - m.zw, y.zw - m.zw)));
  o = vec4(measure(vec2(dropAt(m.xy), redAt(m.zw)), vec2(dropAt(x.xy), redAt(x.zw)), vec2(dropAt(y.xy), redAt(y.zw)), drawn, dim.x * stage.x * 2.0), leaves(m.xy, dropAt(m.xy)), 1.0);
}`;
/** The word, and what ink the cloud leaves in it: distances to the letters, to the black, to the red; and the letters filled in. */
export const inkBakeFrag = `${inkHead}
in vec2 uv;
uniform sampler2D trace, word, still;
uniform vec2 stage, dim;
${inkOnce}
out vec4 o;
vec2 origin(vec2 at) { return textureLod(trace, at, 0.0).xy + (at * 2.0 - 1.0) * stage; }
vec2 seen(vec2 p) { return textureLod(still, p / (stage * ${INK_ROUND.toFixed(2)} * 2.0) + 0.5, 0.0).xy; }
void main() {
  vec2 m = origin(uv), x = origin(uv + vec2(dim.x, 0.0)), y = origin(uv + vec2(0.0, dim.y));
  float e = dim.x * stage.x * 2.0, drawn = length(vec4(x - m, y - m));
  vec2 d = measure(seen(m), seen(x), seen(y), vec2(drawn), e);
  /* Red threads too fine for this picture would come back as specks. */
  d.y += 3.0 * e * smoothstep(5.0, 12.0, drawn / (e * 1.414));
  float w = textureLod(word, uv, 0.0).x;
  o = vec4(w, d, smoothstep(0.004, -0.004, w));
}`;

/** A soft copy of the ink for its shadow on the wall. */
export const inkDuskFrag = `${inkHead}
in vec2 uv;
uniform sampler2D map0, cloud;
uniform vec2 stage;
uniform vec4 mode;
uniform float reach, left;
uniform vec3 eye;
${inkBlobs}
out vec4 o;
void main() {
  vec4 m = textureLod(map0, uv, 0.0) + (eye.xy + (uv * 2.0 - 1.0) * stage * eye.z).xyxy;
  vec2 q = m.xy / (stage * 2.0) + 0.5;
  vec4 c = textureLod(cloud, q, 0.0);
  float a = mode.x > 0.5 ? mix(c.y, c.x, mode.z) : dropAt(m.xy);
  float k = clamp(0.5 - a / reach, 0.0, 1.0) * (mode.x > 0.5 ? left : 1.0);
  if (mode.y > 0.5) k = max(k, clamp(0.5 - (mode.x > 0.5 ? dropAt(m.zw) : redAt(m.zw)) / reach, 0.0, 1.0));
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
uniform sampler2D map0, map1, map2, map3, touched, cloud, still, dusk, veils;
uniform float chain;           // the second map leads on to the cloud
uniform vec2 stage, dim;
uniform float pixel, dense, bare, sweep, seep;
uniform vec4 mode;             // the first map leads to the word, the second is in use, gather, solid
uniform vec3 thin;             // how dense each of the two veils is, and what is left of the word on its way out
uniform vec3 eye;
uniform vec3 line;             // the surface of the water: its height, how rough, when
uniform vec3 ink, tint, ground;
uniform vec4 dabs[6];
${inkBlobs}${inkVeins}
${glslKit}
out vec4 o;

vec4 origin(sampler2D map, vec2 at) { return textureLod(map, at, 0.0) + (eye.xy + (at * 2.0 - 1.0) * stage * eye.z).xyxy; }
/* Distances to every edge there is: letters or drop, cloud, red, new drop. */
vec4 edges(vec4 m) {
  if (mode.x < 0.5) { float d = dropAt(m.xy); return vec4(d, d, mode.y > 0.5 ? redAt(m.zw) : 1.0, 1.0); }
  vec3 c = textureLod(cloud, m.xy / (stage * 2.0) + 0.5, 0.0).xyz;
  if (chain > 0.5) c.yz = textureLod(still, m.zw / (stage * ${INK_ROUND.toFixed(2)} * 2.0) + 0.5, 0.0).xy;
  return vec4(c, mode.y > 0.5 ? dropAt(m.zw) : 1.0);
}
/* Part of the exposure during which an edge that moved from a to b left this pixel inside. */
vec4 swept(vec4 a, vec4 b, vec4 soft) {
  vec4 lo = min(a, b) - soft, hi = max(a, b) + soft;
  return clamp(hi / (hi - lo), 0.0, 1.0);
}
/* What one sheet of water does to the light behind it. x: black, y: red, z: light from the side on both. */
vec3 sheet(sampler2D map, vec2 at, float strong, float blur, float shell, float sharp) {
  vec4 m = origin(map, at), s = edges(m);
  /* Clear water needs no further look. */
  float near = min(min(s.x, s.w), mode.x > 0.5 && mode.z > 0.999 ? s.x : min(s.y, s.z));
  if (sharp > 0.5 && sweep > 0.5) { vec4 e = edges(origin(map1, at)); near = min(near, min(min(e.x, e.w), min(e.y, e.z))); }
  if (near > min(pixel * 12.0, 0.015)) return vec3(0.0);
  if (mode.w > 0.999 && s.x < -0.02 && s.z > 0.01 && s.w > 0.02 && sweep < 0.5) return vec3(9.0, 0.0, 0.0);
  vec4 mx = origin(map, at + vec2(dim.x, 0.0)), my = origin(map, at + vec2(0.0, dim.y));
  /* On the spine of a thread the distance has no slope to measure; there the drawing out of the water itself says how thin it is. */
  float drawn = length(vec4(mx.xy - m.xy, my.xy - m.xy)), other = length(vec4(mx.zw - m.zw, my.zw - m.zw));
  vec4 sx = edges(mx) - s, sy = edges(my) - s, least = 0.5 * (mode.x > 0.5 ? vec4(drawn, chain > 0.5 ? vec2(other) : vec2(drawn), other) : vec4(drawn, drawn, other, other));
  vec4 len = max(sqrt(sx * sx + sy * sy), max(least, vec4(pixel * 0.35)));
  if (chain > 0.5) len.yz = vec2(max(other * 0.7071, pixel * 0.35));      // these were measured once already
  vec4 px = -s / len - vec4(0.0, 0.0, 0.6 * mode.x * (1.0 - chain), 0.0);          // pixels to the edge, inside is positive
  vec4 soft = max(vec4(0.6), (blur + (1.0 - thin.z) * 0.012 * vec4(mode.xxx, 0.0)) / pixel);
  vec4 on = sharp > 0.5 ? swept(px, sweep > 0.5 ? -edges(origin(map1, at)) / len : px, soft) : smoothstep(-soft, soft, px);
  vec4 deep = max(px * pixel, 0.0);
  /* How far the water was drawn out here: past a point threads are finer than the picture, and only their average is left. */
  drawn /= pixel * eye.z * 1.414;
  float mixed = smoothstep(2.5, 7.0, drawn) * mode.z;
  float far = mode.x > 0.5 ? textureLod(cloud, m.xy / (stage * 2.0) + 0.5, 0.0).w : on.x;
  vec4 pinch = clamp(vec4(pixel) / len, 0.0, 1.0);
  vec3 own = s.w < 0.0 ? vec3(m.zw, s.w) : vec3(m.xy, s.y);
  float fold = textureLod(grain, own.xy * 2.3, 0.0).x, veins = chain > 0.5 ? textureLod(still, m.zw / (stage * ${INK_ROUND.toFixed(2)} * 2.0) + 0.5, 0.0).z : leaves(own.xy, own.z);
  /* The ink is deepest along its spine; where it was drawn out it is thin all through. */
  vec4 body = (shell + deep / (deep + 0.012) * 2.6 + deep * 34.0) * veins;
  body.x = mix(body.x, (3.4 + 1.6 * fold) * (deep.x / (deep.x + 0.006) + shell * 0.4), mode.x);   // no spine in a letter: it would look engraved
  /* solid: the edge is mixed, not multiplied, or it would come out jagged; where fingers draw it out the letter thins first */
  float whole = mode.w * (1.0 - 0.7 * smoothstep(1.15, 2.2, drawn));
  vec4 full = vec4(whole, 0.0, whole, 0.0), tau = mix(on * body * strong * sqrt(pinch), -log(max(1.0 - on, 1.2e-4)), full);
  tau = mix(tau, vec4(far, tau.yzw) * vec4(0.5, 0.35, 0.5, 0.5), mixed * (1.0 - mode.w));
  float left = mode.x > 0.5 ? thin.z : 1.0;
  /* The cloud gives way to the letters in drifts, not all at once. */
  float drift = textureLod(grain, m.xy * 0.9 + 0.3, 0.0).x, g = clamp(mode.z * 2.2 - drift * 1.2, 0.0, 1.0);
  g = g * g * (3.0 - 2.0 * g);
  float black = mix(tau.y, tau.x, g) * left + tau.w, red = -log(1.0 - 0.9999 * (1.0 - exp(-3.5 * tau.z * left)) * max((1.0 - g) * (1.0 - g), on.x));
  vec4 rim = exp(-deep / 0.016) * on, side = (sy * 0.8 - sx * 0.6) / len * rim * (1.0 - mode.w);
  return vec3(black, red, mix(mix(side.y, side.x * clamp((drawn - 1.08) * 2.0, 0.0, 1.0), g), side.z, on.z) + side.w);
}`;
/** The two veils behind the front sheet. They are out of focus, so they are drawn coarser. */
export const inkVeilFrag = `${inkSheet}
void main() {
  vec3 b = vec3(0.0), c = vec3(0.0);
  if (thin.x > 0.0) b = sheet(map2, uv, dense * thin.x, 0.003, 0.35, 0.0);
  if (thin.y > 0.0) c = sheet(map3, uv, dense * thin.y, 0.007, 0.35, 0.0);
  float red = mode.x * (b.y + c.y * exp(-3.0 * b.x));      // while it falls the second drop is one drop
  o = vec4(exp(-b.x - c.x), 1.0 - exp(-red), max(b.z, 0.0), 1.0);
}`;
export const inkFrag = `${inkSheet}
void main() {
  /* Above the surface everything stands a little beside itself, like a straw in a glass. */
  float x = (uv.x * 2.0 - 1.0) * stage.x, high = (uv.y * 2.0 - 1.0) * stage.y;
  float top = line.x + line.y * sin(x * 31.0 - line.z * 9.0) * exp(-abs(x) * 1.2), over = (high - top) / pixel;
  float air = clamp(over + 0.5, 0.0, 1.0) * step(0.0, line.x);
  vec2 at = uv + vec2(0.012, -0.02) * step(0.5, air);
  vec3 a = sheet(map0, at, dense, 0.0, 0.7, 1.0);
  float shade = textureLod(dusk, uv + vec2(-0.012, 0.03), 0.0).x;
  vec4 light = vec4(ground * (1.0 - 0.2 * shade), 1.0) * (1.0 - bare) + vec4(0.0, 0.0, 0.0, 0.16 * shade * bare);
  /* the meniscus: a dark hair, and the light it takes from the water just below */
  float under = max(-over * pixel, 0.0);
  float hair = step(0.0, line.x) * (0.34 * exp(-abs(over) * pixel / 0.0016) + 0.07 * exp(-under / 0.012) * (1.0 - air));
  light = mix(vec4(light.rgb * (1.0 - hair), light.a), light + vec4(0.0, 0.0, 0.0, hair * (1.0 - light.a)), bare);
  /* The second colour stays itself: seen through thin black it would turn brown, so behind black it is simply hidden. */
  vec4 back = textureLod(veils, at, 0.0);
  light = mix(vec4(ink + 0.035 * back.z, 1.0), light, back.x);
  light = mix(light, vec4(tint, 1.0), back.y * exp(-3.0 * a.x));
  light = mix(vec4(ink + 0.035 * max(a.z, 0.0), 1.0), light, exp(-a.x));
  light = mix(vec4(tint * (1.0 + 0.25 * a.z), 1.0), light, exp(-a.y));
  if (seep > 0.5) {
    vec2 m = origin(touched, at).xy, mx = origin(touched, at + vec2(dim.x, 0.0)).xy, my = origin(touched, at + vec2(0.0, dim.y)).xy;
    for (int i = 0; i < 6; i++) {
      float d = length(m - dabs[i].xy) - dabs[i].z, e = max(length(vec2(length(mx - dabs[i].xy) - dabs[i].z - d, length(my - dabs[i].xy) - dabs[i].z - d)), pixel * 0.35);
      float p = -d / e, h = max(p * pixel, 0.0), k = smoothstep(-0.6, 0.6, p) * (0.6 + 2.6 * h / (h + 0.008) + 30.0 * h) * sqrt(min(1.0, pixel / e)) * dabs[i].w;
      light = mix(vec4(tint, 1.0), light, exp(-k * 1.5));
    }
  }
  o = vec4((toSrgb(light.rgb / max(light.a, 1e-4)) + dither(gl_FragCoord.xy)) * light.a, light.a);
}`;
