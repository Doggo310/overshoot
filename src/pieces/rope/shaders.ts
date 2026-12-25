import { glslKit } from '../../core';

const ropeNoise = `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = p - i, u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`;

/** Cast concrete, made once: how pale it is, how it slopes, how deep the holes are. */
export const ropeConcreteFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec2 span;                     // the floor this covers, in units
uniform vec2 shift;
uniform float px, joint;               // one texel, in units; where the saw went through
out vec4 o;
${ropeNoise}
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.1; a *= 0.5; } return s; }
/* air that was caught in the mould */
float holes(vec2 p, float size, float chance) {
  vec2 c = floor(p / size);
  float deep = 0.0;
  for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) {
    vec2 k = c + vec2(float(i) - 1.0, float(j) - 1.0);
    float h = hash(k + 3.7);
    if (h > chance) continue;
    vec2 m = (k + 0.2 + 0.6 * vec2(hash(k + 11.0), hash(k + 23.0))) * size;
    float r = size * (0.035 + 0.11 * pow(hash(k + 41.0), 5.0)), d = length((p - m) * vec2(1.0, 0.8 + 0.5 * hash(k + 5.0))) + 0.25 * r * (noise(p / r * 1.4) - 0.5);
    deep = max(deep, 1.0 - smoothstep(r * 0.74, r + px * 0.6, d));
  }
  return deep;
}
float height(vec2 p) {
  float h = 0.020 * fbm(p * 2.3) + 0.0075 * fbm(p * 11.0 + 3.0);
  /* the float left long flat arcs */
  vec2 q = p - vec2(-6.0, -9.0);
  float ring = length(q);
  h += 0.0016 * noise(vec2(ring * 26.0, atan(q.y, q.x) * 2.0)) * smoothstep(0.3, 0.7, noise(p * 0.9 + 4.0));
  h += 0.0013 * noise(p / (px * 2.0 + 0.004)) * (0.4 + 1.2 * noise(p * 1.7));
  h -= 0.030 * holes(p, 0.75, 0.34) + 0.014 * holes(p + 5.3, 0.21, 0.24);
  float cut = abs(p.y - joint - 0.004 * noise(vec2(p.x * 9.0, 1.0)));
  h -= 0.05 * smoothstep(0.018 + px * 0.5, 0.010, cut);
  return h;
}
void main() {
  vec2 p = (uv - 0.5) * span + shift;
  float e = px * 0.9, h = height(p), a = height(p + vec2(e, 0.0)), b = height(p + vec2(0.0, e));
  vec2 g = vec2(a - h, b - h) / e;
  float pale = 0.5 + 0.62 * (fbm(p * 0.6 + 9.0) - 0.48) + 0.26 * (fbm(p * 3.4 + 21.0) - 0.48) + 0.09 * (noise(p / (px * 1.6 + 0.003)) - 0.5);
  /* a dark rim where water stood, a pale bloom of lime */
  float w = fbm(p * 0.55 + 31.0);
  pale -= 0.045 * smoothstep(0.03, 0.0, abs(w - 0.52) - 0.004);
  pale += 0.10 * smoothstep(0.56, 0.72, fbm(p * vec2(0.8, 1.3) + 50.0));
  float cut = smoothstep(0.018 + px * 0.6, 0.010, abs(p.y - joint - 0.004 * noise(vec2(p.x * 9.0, 1.0))));
  pale += 0.05 * (noise(vec2(p.x * 0.7, step(joint, p.y) * 9.0)) - 0.5) + 0.05 * step(joint, p.y) - 0.03;
  float pit = max(cut, max(holes(p, 0.75, 0.34), 0.8 * holes(p + 5.3, 0.21, 0.24)));
  o = vec4(clamp(pale, 0.0, 1.0), clamp(g * 0.42 + 0.5, 0.0, 1.0), 1.0 - pit);
}`;

/**
 * What stands between the floor and the light. A round bar keeps its shadow outline from any side, so every piece of
 * rope is simply drawn again where its shadow falls.
 */
export const ropeCastVert = `#version 300 es
layout(location = 0) in vec4 a;        // place, side
layout(location = 1) in vec4 b;        // direction, length along the rope
layout(location = 2) in vec4 c;        // speed, turn
uniform vec2 span;
uniform vec3 lamp;                     // towards the light, divided by its height
uniform float r, open, wide, flat_;    // flat_ = 1: straight down instead of along the light
out vec3 v;                            // across, height, half width of the smear
void main() {
  vec3 lean = vec3(lamp.xy * (1.0 - flat_), 0.0);
  vec2 q = a.xy - lean.xy * a.z, t = b.xy - lean.xy * b.z;
  float l = length(t);
  t = l > 1e-4 ? t / l : vec2(1.0, 0.0);
  vec2 n = vec2(-t.y, t.x);
  /* the round bar seen along the light: r from the middle at right angles to the ray, more across the floor */
  float tilt = dot(n, lean.xy), grow = sqrt(1.0 + tilt * tilt);
  float smear = abs(dot(c.xy - lean.xy * c.z, n)) * open * 0.5, half_ = r * grow;
  float reach = flat_ > 0.5 ? half_ * wide : half_ + 0.012 + a.z * 0.36 + smear;
  gl_Position = vec4((q + n * a.w * reach) / span * 2.0, 0.0, 1.0);
  v = vec3(a.w * reach / half_, a.z, smear / half_);
}`;
export const ropeCastFrag = `#version 300 es
precision highp float;
in vec3 v;
uniform float r, flat_;
out vec4 o;
void main() {
  float x = abs(v.x);
  if (flat_ > 0.5) {
    /* how much of the sky the bar takes from the floor beside it, and how high its back is */
    float lift = max(v.y / r - 1.0, 0.0), d = x * x + (lift + 1.0) * (lift + 1.0);
    float shut = 1.0 / d * smoothstep(3.4, 1.0, x);
    o = vec4(0.0, 0.0, shut * 0.98, x < 1.0 ? (v.y + r * sqrt(1.0 - x * x)) / (r * 10.0) : 0.0);
    return;
  }
  float soft = 0.10 + 0.30 * max(v.y / r - 1.0, 0.0) * 0.55 + v.z;
  float dark = smoothstep(1.0 + soft, 1.0 - soft, x) * (1.0 / (1.0 + v.z * 1.2));
  o = vec4(dark, x < 1.0 ? (v.y + r * sqrt(1.0 - x * x)) / (r * 10.0) : 0.0, 0.0, 0.0);
}`;

const ropeLight = `
uniform sampler2D veil;                // shadow of the lamp, height that casts it, closed sky, height
uniform vec2 span;
uniform vec3 lamp, key, sky;           // towards the light over its height; colours
uniform vec3 toLight;
uniform float r;
uniform vec4 pool;                     // where the light falls: middle, size, how dark it gets outside
/* film: what is too bright bends over and keeps its colour */
vec3 film(vec3 c) { float m = max(c.r, max(c.g, c.b)); return m < 0.62 ? c : c * ((0.62 + 0.34 * (1.0 - exp(-(m - 0.62) / 0.34))) / m); }
float fall(vec2 p) { vec2 d = (p - pool.xy) / pool.z; return mix(pool.w, 1.0, exp(-dot(d, d))); }
`;

export const ropeFloorFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D stone;
uniform vec2 stoneSpan;
uniform vec3 eye, camR, camU, camF, ground, glow;
uniform vec2 lens;
uniform float bare;
out vec4 o;
${glslKit}
${ropeLight}
void main() {
  vec2 s = uv * 2.0 - 1.0;
  vec3 D = camF + camR * (s.x * lens.x) + camU * (s.y * lens.y);
  vec2 p = eye.xy - D.xy / D.z * eye.z;
  vec2 q = p / span + 0.5;
  vec4 c = textureLod(veil, q, 0.0);
  /* soften what the coarse map leaves hard */
  vec2 e = 0.75 / vec2(textureSize(veil, 0));
  c = 0.5 * c + 0.125 * (textureLod(veil, q + e, 0.0) + textureLod(veil, q - e, 0.0) + textureLod(veil, q + vec2(e.x, -e.y), 0.0) + textureLod(veil, q + vec2(-e.x, e.y), 0.0));
  float shut = c.z, lit = 1.0 - c.x;
  vec4 t = texture(stone, p / stoneSpan + 0.5);
  vec3 N = normalize(vec3(-(t.yz - 0.5) / 0.42, 1.0));
  float nl = max(dot(N, toLight), 0.0), f = fall(p);
  vec3 alb = ground * (0.42 + 1.16 * t.x) * mix(0.45, 1.0, t.w);
  float open_ = 1.0 - 0.93 * shut;
  vec3 col = alb * (key * nl * lit * f * (1.0 - 0.35 * shut * shut) + sky * open_ * open_ * (0.35 + 0.65 * f) * mix(0.5, 1.0, t.w));
  /* red light off the rope, on the side that sees the lamp */
  vec2 g = vec2(textureLod(veil, q + vec2(r * 0.9 / span.x, 0.0), 0.0).z - textureLod(veil, q - vec2(r * 0.9 / span.x, 0.0), 0.0).z, textureLod(veil, q + vec2(0.0, r * 0.9 / span.y), 0.0).z - textureLod(veil, q - vec2(0.0, r * 0.9 / span.y), 0.0).z);
  float toward = max(-dot(g, normalize(toLight.xy)), 0.0);
  col += alb * glow * f * lit * min(toward * 0.55, 0.4);
  col = film(col);
  if (bare > 0.5) { float a = 1.0 - (1.0 - 0.72 * c.x * f) * open_; o = vec4(vec3(0.0), a); return; }
  o = vec4(toSrgb(col) + dither(gl_FragCoord.xy), 1.0);
}`;

/* ---- pegs: round bars of blackened steel ---- */
export const ropePegVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec2 at;
uniform vec3 eye, camR, camU, camF;
uniform vec2 lens;
uniform float rp, tall;
out vec3 w;
out vec2 foot;
void main() {
  /* a board that faces the lens and holds the whole bar */
  vec3 m = vec3(at, tall * 0.5), V = normalize(eye - m);
  vec3 side_ = normalize(cross(vec3(0.0, 0.0, 1.0), V)), up = cross(V, side_);
  w = m + side_ * corner.x * rp * 1.5 + up * corner.y * (rp * 1.6 + tall * 0.5 * abs(up.z) ) + V * (rp + tall * 0.6);
  foot = at;
  vec3 d = w - eye;
  float z = dot(d, camF);
  gl_Position = vec4(dot(d, camR) / lens.x, dot(d, camU) / lens.y, 0.0, z);
}`;
export const ropePegFrag = `#version 300 es
precision highp float;
in vec3 w;
in vec2 foot;
uniform vec3 eye, steel, paint;
uniform float rp, tall, pixel;
out vec4 o;
${glslKit}
${ropeLight}
/* the room as polished black steel gives it back: a long soft box on the side of the lamp, a thin edge on the other */
vec3 room(vec3 R) {
  vec2 l = normalize(toLight.xy);
  float a = dot(R.xy, l), b = dot(R.xy, vec2(-l.y, l.x));
  float box = smoothstep(0.30, 0.55, a) * smoothstep(0.75, 0.35, abs(b)) * smoothstep(-0.05, 0.12, R.z);
  float edge = smoothstep(0.80, 0.92, -a) * smoothstep(0.0, 0.2, R.z);
  return vec3(box * 2.6 + edge * 0.9 + 0.10 + 0.25 * smoothstep(0.5, 1.0, R.z));
}
void main() {
  vec3 D = normalize(w - eye);
  vec2 e = eye.xy - foot;
  float soft = pixel;
  /* top disc */
  float t = (tall - eye.z) / D.z;
  vec2 top = e + D.xy * t;
  float dt = length(top), onTop = clamp((rp - dt) / soft + 0.5, 0.0, 1.0);
  /* wall */
  float A = dot(D.xy, D.xy), B = dot(e, D.xy), near_ = sqrt(max(dot(e, e) - B * B / A, 0.0));
  float C = dot(e, e) - rp * rp, disc = max(B * B - A * C, 0.0), tw = (-B - sqrt(disc)) / A;
  float z = eye.z + D.z * tw;
  float wall = clamp((rp - near_) / soft + 0.5, 0.0, 1.0) * step(z, tall) ;
  vec2 low = e + D.xy * (-eye.z / D.z);
  float ends = z < 0.0 ? clamp((rp - length(low)) / soft + 0.5, 0.0, 1.0) : 1.0;
  wall *= ends;
  float cover = max(onTop, wall);
  if (cover <= 0.002) discard;
  float f = fall(foot);
  vec3 col = vec3(0.0), lid = vec3(0.0);
  if (onTop > 0.0) {
    /* turned face with a broken edge */
    float bevel = smoothstep(rp * 0.72, rp * 0.98, dt);
    vec3 N = normalize(vec3(top / max(dt, 1e-4) * bevel * 0.9, 1.0));
    vec3 R = reflect(D, N);
    float ring = 0.5 + 0.5 * sin(dt / rp * 26.0);
    float nl = max(dot(N, toLight), 0.0);
    lid = steel * (key * nl * 0.6 + sky) + room(R) * (0.05 + 0.03 * ring) * f + bevel * pow(max(dot(N, normalize(toLight - D)), 0.0), 24.0) * key * 0.5 * f;
  }
  if (onTop < 1.0) {
    vec3 P = vec3(e + D.xy * tw, max(z, 0.0)), N = normalize(vec3(P.xy, 0.0));
    vec3 R = reflect(D, N);
    float nl = max(dot(N, toLight), 0.0), fr = 0.06 + 0.7 * pow(1.0 - max(dot(N, -D), 0.0), 4.0);
    vec2 q = (foot + N.xy * rp - lamp.xy * P.z) / span + 0.5;
    float lit = 1.0 - smoothstep(0.0, 0.05, textureLod(veil, q + N.xy * 0.02 / span, 0.0).y * r * 10.0 - P.z - 0.04);
    float shut = textureLod(veil, (foot + N.xy * (rp + r)) / span + 0.5, 0.0).z;
    col = steel * (key * 0.7 * nl * lit + sky * (0.4 + 0.6 * clamp(P.z / (r * 2.0), 0.0, 1.0)));
    /* the rope that lies against it shows in it */
    vec3 seen = mix(room(R) * f * (0.35 + 0.65 * lit), paint * 0.55 * f, clamp(shut * 1.4, 0.0, 0.9) * smoothstep(r * 3.0, r * 1.2, P.z));
    col += seen * fr;
    col *= mix(0.45, 1.0, clamp(P.z / r, 0.0, 1.0));
  }
  col = mix(col, lid, onTop);
  o = vec4((toSrgb(film(col)) + dither(gl_FragCoord.xy)) * cover, cover);
}`;

/* ---- the rope ---- */
export const ropeVert = `#version 300 es
layout(location = 0) in vec4 a;        // place, side
layout(location = 1) in vec4 b;        // direction, length along the rope
layout(location = 2) in vec4 c;        // speed, turn
layout(location = 3) in vec3 d;        // nearest peg: where from here, how sure
uniform vec3 eye, camR, camU, camF;
uniform vec2 lens;
uniform float r, open, pixel;
out vec4 body;                         // across, along, turn, pixels per radius
out vec3 P, T, S;                      // place on the middle line, direction, across
out vec3 peg;
out vec2 go;                           // how far it goes while the shutter is open: across, along
void main() {
  P = a.xyz;
  T = normalize(b.xyz);
  vec3 V = normalize(eye - P);
  S = cross(T, V);
  float l = length(S);
  S = l > 1e-3 ? S / l : camR;
  vec3 N = cross(S, T);
  go = vec2(dot(c.xyz, S), dot(c.xyz, T) * 0.45) * open / r;      // sliding along itself it keeps its flecks, as short streaks
  go.x *= smoothstep(0.08, 0.4, abs(go.x));      // a tremble stays sharp
  float z = dot(P - eye, camF), px = pixel * z / dot(-eye, camF) / r;
  float reach = 1.14 + px + 0.75 * abs(go.x);
  vec3 w = P + S * a.w * reach * r;
  vec3 e = w - eye;
  gl_Position = vec4(dot(e, camR) / lens.x, dot(e, camU) / lens.y, 0.0, dot(e, camF));
  body = vec4(a.w * reach, b.w, c.w - atan(S.z, max(N.z, 0.02)), 1.0 / px);
  peg = d;
}`;

export const ropeFrag = `#version 300 es
precision highp float;
in vec4 body;
in vec3 P, T, S;
in vec3 peg;
in vec2 go;
uniform vec3 eye, paint, mark;
uniform vec4 braid;                    // strands round the rope, lengths of lay, relief, fuzz
uniform float rp, tall, pixel, samples;
out vec4 o;
${glslKit}
${ropeNoise}
${ropeLight}
const float TAU = 6.2831853;
/** Colour of the sheath where the rope shows x (across) and s (along). */
vec4 sheath(float x, float s, vec3 t, vec3 b, vec3 n, vec3 V, float fine) {
  float q = clamp(x, -0.9995, 0.9995), up = sqrt(1.0 - q * q);
  vec3 N = b * q + n * up, E = b * up - n * q;      // outward, and round the rope
  float th = asin(q) + body.z;
  float u = th / TAU * braid.x, v = s * braid.y;
  vec2 g = vec2(u + v, u - v), cell = floor(g), f = g - cell - 0.5;
  /* over two, under two, as a sheath is woven */
  float m = mod(cell.x - cell.y, 4.0);
  bool first = m < 1.5;
  vec2 w = first ? f : f.yx;                         // across the strand that lies on top, along it
  vec2 k = vec2(braid.x / TAU, braid.y);             // slope of a strand
  vec3 across = normalize(first ? E * k.x + t * k.y : E * k.x - t * k.y), run = normalize(first ? E * k.y - t * k.x : E * k.y + t * k.x);
  float c = w.x * 2.0, bulge = sqrt(max(1.0 - c * c * 0.92, 0.0));
  /* where it dives under the next one */
  float e = first ? (m < 0.5 ? w.y : -w.y) : (m < 2.5 ? -w.y : w.y), dive = smoothstep(0.1, 0.5, e);
  float relief = braid.z * fine, id = first ? cell.x : cell.y, lot = mod(id, braid.x), own = first && lot < 0.5 ? 1.0 : 0.0;
  vec3 M = normalize(N + across * c * 0.95 * relief);
  /* threads of a strand */
  float lace = w.x + 0.035 * sin(w.y * 5.0 + id * 2.0), yarn = sin(lace * 5.0 * TAU), thin_ = clamp(body.w * 0.55 / braid.x - 0.55, 0.0, 1.0);
  float hairs = noise(vec2(lace * 34.0 + id * 7.0, w.y * 1.6 + (cell.x + cell.y) * 3.1)) - 0.5;
  M = normalize(M + across * (yarn * 0.24 + hairs * 0.5) * thin_ * fine);
  float streak = 1.0 + (1.0 - fine) * 0.5 * (noise(vec2(th * 5.0, 7.0)) + 0.6 * noise(vec2(th * 13.0, 3.0)) - 0.8);
  float gap = streak * mix(1.0, smoothstep(0.0, 0.62, bulge) * (1.0 - 0.45 * dive), fine * 0.85);
  /* one strand in each family is of another colour */
  float tone = (0.90 + 0.16 * hash(vec2(lot, first ? 1.0 : 2.0)) + 0.05 * hash(cell)) * (1.0 + 0.30 * hairs * thin_ * fine) * (1.0 + 0.10 * yarn * thin_ * fine);
  vec3 dye = mix(paint * tone, mark, own * mix(0.5, 1.0, fine));

  vec3 W = P + N * r;
  vec2 at = (W.xy - lamp.xy * W.z) / span + 0.5;
  vec2 tx = 1.3 / vec2(textureSize(veil, 0));
  float over = 0.0;
  for (int i = 0; i < 4; i++) {
    float z = textureLod(veil, at + tx * vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0), 0.0).y * r * 10.0;
    over += smoothstep(r * 0.35, r * 0.95, z - W.z);
  }
  float lit = 1.0 - over * 0.25;
  /* a wide lamp reaches a little round the edge */
  float nl = max((dot(M, toLight) + 0.16) / 1.16, 0.0), round_ = max((dot(N, toLight) + 0.16) / 1.16, 0.0);
  nl = mix(nl, round_, 0.25);
  vec4 above = textureLod(veil, W.xy / span + 0.5, 0.0);
  float hid = smoothstep(r * 0.2, r * 1.7, above.w * r * 10.0 - W.z);
  float side_ = textureLod(veil, (P.xy + N.xy * r * 1.6) / span + 0.5, 0.0).w * r * 10.0;
  hid = max(hid, 0.65 * smoothstep(-0.4 * r, 1.4 * r, side_ - W.z) * (1.0 - max(N.z, 0.0)));
  float low = clamp((W.z) / (r * 1.6), 0.0, 1.0);          // the floor closes the lower half
  float sky_ = (0.30 + 0.70 * clamp(N.z * 0.6 + 0.4, 0.0, 1.0)) * (0.35 + 0.65 * low) * (1.0 - 0.85 * hid);
  float fa = fall(P.xy);
  vec3 H = normalize(toLight + V);
  /* nylon: a broad shine drawn out across the threads */
  float th1 = dot(run, H), shine = pow(max(1.0 - th1 * th1, 0.0), 40.0) * pow(max(dot(M, H), 0.0), 14.0);
  float sheen = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 col = dye * gap * (key * 0.54 * nl * lit * fa + sky * sky_ * (0.4 + 0.6 * fa));
  col += key * fa * lit * shine * gap * 0.10 * step(0.0, nl) * (0.35 + 0.65 * fine);
  col += dye * key * fa * lit * sheen * 0.2 * max(dot(N, toLight) + 0.35, 0.0);
  /* the pale floor throws some light back up */
  col += dye * vec3(0.24) * key * fa * max(-N.z + 0.25, 0.0) * (1.0 - hid) * 0.55 * low;
  return vec4(film(col), bulge);
}
void main() {
  vec3 t = normalize(T), b = normalize(S), n = cross(b, t), V = normalize(eye - P);
  float px = body.w, cells = px * TAU / braid.x * 0.5;                  // width of a strand in pixels
  float fine = smoothstep(1.0, 2.6, cells) * (1.0 - 0.6 * smoothstep(0.3, 1.6, abs(go.y) * braid.y));
  float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float take = clamp(ceil(max(abs(go.x) * px * 0.4, abs(go.y) * px * 0.12)), 1.0, samples);
  vec4 sum = vec4(0.0);
  float soft = 1.0 / (1.0 / px + (take > 1.5 ? abs(go.x) / take : 0.0));      // between two looks the edge goes on
  /* loose fibres stand off the edge */
  float s0 = body.y, hair = braid.w;
  for (int i = 0; i < 14; i++) {
    if (float(i) >= take) break;
    /* the outline is smeared evenly, only the weave inside it is jittered */
    float tau = (float(i) + 0.5) / take - 0.5, shake = take < 1.5 ? 0.0 : (jit - 0.5) / take;
    float x = body.x - go.x * tau, s = s0 - go.y * tau, ax = abs(x);
    /* the edge follows the strands */
    float th = (x < 0.0 ? -1.5708 : 1.5708) + body.z, ripple = 0.5 + 0.5 * cos((th / TAU * braid.x + s * braid.y) * TAU);
    float edge = 1.0 - 0.055 * (1.0 - ripple) * fine;
    float cover = clamp((edge - ax) * soft + 0.5, 0.0, 1.0);
    if (hair > 0.0 && ax > edge - 1.5 / px && ax < 1.13) {
      float strand = noise(vec2(s * 9.0 + (x < 0.0 ? 40.0 : 0.0) + (ax - 1.0) * 16.0 * sin(s * 2.3), 3.0)) * noise(vec2(s * 2.1, x < 0.0 ? 8.0 : 1.0));
      cover = max(cover, hair * smoothstep(0.24, 0.62, strand - (ax - edge) * 2.6) * 0.8 / (1.0 + 2.0 * abs(go.x)));
    }
    if (cover <= 0.0) continue;
    sum += vec4(sheath(x - go.x * shake, s - go.y * shake, t, b, n, V, fine).rgb * cover, cover);
  }
  sum /= take;
  if (sum.a < 0.003) discard;
  /* the pegs stand in front of whatever lies behind them */
  if (peg.z > 0.5) {
    float q = clamp(body.x, -1.0, 1.0);
    vec3 W = P + (b * q + n * sqrt(1.0 - q * q)) * r;
    vec2 e = W.xy - P.xy - peg.xy, d = V.xy / V.z;
    float far = max(tall - W.z, 0.0), k = clamp(-dot(e, d) / max(dot(d, d), 1e-5), 0.0, far);
    float gone = clamp((rp - length(e + d * k)) / pixel, 0.0, 1.0) * step(W.z, tall);
    sum *= 1.0 - gone;
  }
  vec3 col = sum.rgb / max(sum.a, 1e-4);
  o = vec4((toSrgb(col) + dither(gl_FragCoord.xy)) * sum.a, sum.a);
}`;

/* ---- grit ---- */
export const ropeGritVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 at;       // place, size
layout(location = 2) in vec3 speed;
uniform vec3 eye, camR, camU, camF, lamp;
uniform vec2 lens;
uniform float pixel, shade, open;
uniform vec2 layer;                    // only grains between these heights
out vec4 v;
out float pale;
void main() {
  pale = (0.30 + 0.45 * fract(at.w * 9173.0)) * mix(1.0, 1.9, smoothstep(0.0, 0.05, at.z));      // up in the air it catches the lamp
  vec3 p = at.xyz, m = speed * open;
  if (shade > 0.5) { p = vec3(p.xy - lamp.xy * p.z, 0.0); m = vec3(m.xy - lamp.xy * m.z, 0.0); }
  vec3 d = p - eye;
  vec2 way = vec2(dot(m, camR), dot(m, camU));
  float l = length(way), size = max(at.w * (shade > 0.5 ? 1.0 + p.z * 2.0 : 1.0), pixel * 0.7), z = dot(d, camF);
  way = l > 1e-6 ? way / l : vec2(1.0, 0.0);
  vec2 q = way * corner.x * (size + pixel + l * 0.5) + vec2(-way.y, way.x) * corner.y * (size + pixel);
  gl_Position = vec4((dot(d, camR) + q.x) / lens.x, (dot(d, camU) + q.y) / lens.y, 0.0, z);
  if (at.z < layer.x || at.z >= layer.y) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  float thin_ = min(at.w / size, 1.0);
  v = vec4(corner.x * (size + pixel + l * 0.5) / size, corner.y * (size + pixel) / size, l * 0.5 / size, thin_ * thin_ / (1.0 + l / size));
}`;
export const ropeGritFrag = `#version 300 es
precision highp float;
in vec4 v;
in float pale;
uniform vec3 tone;
uniform float shade;
out vec4 o;
void main() {
  float d = length(vec2(max(abs(v.x) - v.z, 0.0), v.y)), a = smoothstep(1.25, 0.6, d) * v.w * (shade > 0.5 ? 0.5 : 0.95);
  o = vec4(tone * a * pale * (0.75 + 0.35 * clamp((v.y - v.x) * 0.6 + 0.3, 0.0, 1.0)), a);
}`;
