import { glslKit } from '../../core';

/** Acrylic. */
export const CAUSTIC_N = 1.49;
/** Moments of an open shutter that are worked out in advance; every pixel picks its own. */
export const CAUSTIC_POSES = 8;

/** Where the light that leaves one place of the slab lands on the floor. The lens is designed with the same sums (see `optics.ts`). */
const causticOptics = `
uniform vec3 body;                     // half width, half height, half thickness
uniform sampler2D relief;              // slope of the polished face; z: how clean the light is that leaves it
const float N1 = ${CAUSTIC_N.toFixed(2)};
/* xz: the place on the floor, y: light through a unit of slab, below zero if none of it gets down there */
vec3 land(vec2 q, vec2 slope, mat3 turn, vec3 at, vec3 lamp) {
  vec3 Q = at + turn * vec3(q, body.z), N = turn[2];
  vec3 from = Q - lamp - N * (2.0 * body.z * (1.0 - 1.0 / N1));      // a flat plate brings the lamp nearer
  float far2 = dot(from, from);
  vec3 d0 = from / sqrt(far2);
  float c0 = dot(d0, N);
  if (c0 < 0.02) return vec3(0.0, -1.0, 0.0);
  vec3 d1 = refract(d0, -N, 1.0 / N1);
  vec3 face = normalize(turn * vec3(-slope, 1.0)), d2 = refract(d1, -face, N1);
  if (dot(d2, d2) < 0.5 || d2.y > -0.02) return vec3(0.0, -1.0, 0.0);
  // Less and less gets out as a ray comes near to being turned back inside.
  float lost = 0.04 + 0.96 * pow(1.0 - c0, 5.0), kept = 0.04 + 0.96 * pow(1.0 - max(dot(d2, face), 0.0), 5.0);
  vec3 X = Q - d2 * (Q.y / d2.y);
  return vec3(X.x, c0 / far2 * (1.0 - lost) * (1.0 - kept), X.z);
}`;

/** The light behind the slab as a sheet: every corner of the grid goes where its ray lands, folds and all. */
export const causticSheetVert = `#version 300 es
layout(location = 0) in vec2 spot;     // corner of the grid
uniform vec2 grid;
uniform int moving;
uniform mat3 turn, turnB;              // slab now, and when the shutter closes
uniform vec3 at, atB, lamp, lampB;
uniform mat4 view;
out vec3 from;
out vec2 move;
out float flux;
${causticOptics}
void main() {
  vec2 q = (spot / grid * 2.0 - 1.0) * body.xy;
  vec3 face = texelFetch(relief, ivec2(spot), 0).xyz;
  vec2 slope = face.xy;
  vec3 X = land(q, slope, turn, at, lamp), Y = X;
  if (moving == 1) Y = land(q, slope, turnB, atB, lampB);
  from = vec3(spot, X.y > 0.0 ? 1.0 : 0.0);
  flux = X.y * face.z;
  vec4 p = view * vec4(X.x, 0.0, X.z, 1.0), r = view * vec4(Y.x, 0.0, Y.z, 1.0);
  move = X.y > 0.0 && Y.y > 0.0 ? r.xy / r.w - p.xy / p.w : vec2(0.0);   // half the open time, half the screen
  gl_Position = X.y > 0.0 ? vec4(p.xy, 0.0, p.w) : vec4(0.0, 0.0, 2.0, 1.0);
}`;

/** Brightness is light let through over floor covered: the area a cell had on the slab over the area it has now. */
export const causticSheetFrag = `#version 300 es
precision highp float;
in vec3 from;                          // corner of the grid; z falls below one where a corner has no light to give
in vec2 move;
in float flux;
uniform vec3 floorX, floorZ, floorW;   // from pixels back to the floor
uniform float cell;                    // area of one cell of the grid on the slab
uniform float most;                    // a cell that has shrunk to a point would shout louder than a pixel can show
out vec4 o;
void main() {
  vec2 a = dFdx(from.xy), b = dFdy(from.xy);
  if (from.z < 0.9999) discard;
  vec3 p = vec3(gl_FragCoord.xy, 1.0);
  float w = dot(floorW, p), ground = abs(determinant(mat3(floorX, floorZ, floorW)) / (w * w * w));
  float e = clamp(flux, 0.0, 10.0) * abs(a.x * b.y - a.y * b.x) * cell / ground;
  e = min(e, most);
  o = vec4(e, e * move, 1.0);
}`;

const causticFloor = `
uniform vec3 eye, camR, camU, camF, lamp, ground, tint;
uniform vec3 lens;                         // half width and height at distance 1, pixels per unit of that
uniform vec4 pool;                         // the lamp's beam on the floor: its middle, half its width, and how much flatter it is
uniform vec2 size;
uniform float power, fill;
uniform int moving, looks;
float beam(vec3 X) {
  vec3 l = lamp - X;
  float r2 = dot(l, l), away = length((X.xz - pool.xy) * vec2(1.0, pool.w));
  return power * l.y / (r2 * sqrt(r2)) * smoothstep(pool.z * 1.28, pool.z * 0.72, away);
}
vec3 matt(vec3 X, float light) {
  float amb = fill * (0.6 + 0.4 * smoothstep(2.6, -1.4, length(X.xz - vec2(0.0, 0.1))));
  return ground * (vec3(amb) + tint * light);
}
float scatter(vec2 px) { return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715)))); }
`;

/** The floor: what the lamp gives it directly, less the shadow, and what the slab sends down instead. Linear light. */
export const causticFloorFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D caustic, plaster;
uniform vec3 fall[${CAUSTIC_POSES * 6}];   // outline of the slab's shadow on the floor, one line per edge
uniform vec4 wireShade[2];
uniform float lampSize, soft, least;           // least: pixels of blur that stand in for the finer sampling of a still
uniform int taps;
uniform vec2 drift;                            // how far the middle of the shadow moves while the shutter is open
out vec4 o;
${causticFloor}
float inShade(int k, vec2 p) {
  float d = -1e9;
  for (int i = 0; i < 6; i++) { vec3 l = fall[k * 6 + i]; d = max(d, dot(l.xy, p) - l.z); }
  return d;
}
float open(vec3 X, int k, float s) { return smoothstep(-s, s, inShade(k, X.xz)); }
void main() {
  vec2 px = gl_FragCoord.xy, ndc = px / size * 2.0 - 1.0;
  float jit = scatter(px);
  vec3 ray = normalize(camF + camR * ndc.x * lens.x + camU * ndc.y * lens.y);
  vec3 X = eye - ray * (eye.y / ray.y);
  float far = length(X - eye), grain = far / lens.z;

  /* the caustic, spread by the size of the lamp and by its own movement while the shutter is open */
  vec4 m = textureLod(caustic, uv, 0.0);
  float c = m.x;
  vec2 way = vec2(0.0);
  if (moving == 1) {
    // Light that is about to arrive here is still next door.
    vec4 v = m;
    for (int i = 0; i < 6; i++) {
      float a = float(i) * 1.047198 + jit * 1.047198, r = (i & 1) == 1 ? 0.012 : 0.03;
      v += textureLod(caustic, uv + vec2(cos(a), sin(a) * size.x / size.y) * r, 0.0) * 0.5;
    }
    // In the dark there is nobody to ask: there the shadow's own movement counts.
    float few = 0.25 / power;
    way = (v.yz + drift * few) / (v.x + few);
    float most = length(way);
    way *= min(1.0, 0.16 / max(most, 1e-5));
  }
  vec2 blur = lampSize * vec2(1.0 / lens.x, 1.0 / lens.y * -camF.y) / far * 0.5;
  blur = max(blur, least / size);
  float reach = max(length(way * size), blur.x * size.x * 2.0);
  if (reach > 0.7) {
    int n = min(taps, int(4.0 + reach * 0.8));
    c = 0.0;
    for (int i = 0; i < 24; i++) {
      if (i >= n) break;
      float q = (float(i) + jit) / float(n), a = float(i) * 2.399963 + jit * 6.283185;
      c += textureLod(caustic, uv + way * (q - 0.5) + blur * sqrt(q) * vec2(cos(a), sin(a)), 0.0).x;
    }
    c /= float(n);
  }
  float s = soft + grain, direct = 0.0;
  if (moving == 0) direct = open(X, 0, s);
  else if (looks > 1) for (int k = 0; k < ${CAUSTIC_POSES}; k++) direct += open(X, k, s) / ${CAUSTIC_POSES}.0;
  else direct = open(X, int(jit * ${(CAUSTIC_POSES - 0.01).toFixed(2)}), s);
  for (int i = 0; i < 2; i++) {
    vec4 w = wireShade[i]; vec2 a = X.xz - w.xy; float along = dot(a, w.zw);
    if (along > 0.0) direct *= 1.0 - 0.55 * smoothstep(0.011 + grain, 0.0, length(a - w.zw * along));
  }
  /* tooth: the plaster is not quite flat, and the lamp comes in low */
  float tooth = (texture(plaster, X.xz * 0.93).x - 0.5) * 0.16 + (texture(plaster, X.zx * 0.31 + 0.2).y - 0.5) * 0.12;
  o = vec4(matt(X, (direct * beam(X) + c * power) * (1.0 + tooth)), 1.0);
}`;

/** The picture: the floor, and hanging in front of it the wires and the slab. */
export const causticSceneFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D paved;                   // the floor
uniform mat3 turns[${CAUSTIC_POSES}];
uniform vec3 ats[${CAUSTIC_POSES}];
uniform vec3 seen[${CAUSTIC_POSES * 6}];   // outline of the slab on screen, one line per edge
uniform vec4 wire[2];
uniform vec3 edge;
uniform mat4 view;
uniform float heat;
uniform vec3 body;                         // half width, half height, half thickness
uniform sampler2D relief;
const float N1 = ${CAUSTIC_N.toFixed(2)};
out vec4 o;
${causticFloor}
${glslKit}
/* a studio: black, a long soft box overhead, a strip on one side, and a window behind the camera that only a tilted slab can see */
vec3 studio(vec3 d) {
  float box = smoothstep(0.62, 0.70, d.y) * smoothstep(0.75, 0.55, abs(d.x + 0.12)) * smoothstep(-0.55, -0.35, -abs(d.z + 0.1));
  float strip = smoothstep(0.10, 0.0, abs(d.x - 0.78)) * smoothstep(-0.1, 0.1, d.y);
  vec2 w = (d.xy - vec2(-0.05, 0.17)) / vec2(0.75, 0.24);
  float pane = d.z > 0.0 ? pow(max(1.0 - dot(w, w), 0.0), 1.5) : 0.0;
  return vec3(0.012 + 0.03 * max(d.y, 0.0) + 1.5 * box + 0.9 * strip + 4.5 * pane);
}
float onSlab(int k, vec2 p) {
  float d = -1e9;
  for (int i = 0; i < 6; i++) { vec3 l = seen[k * 6 + i]; d = max(d, dot(l.xy, p) - l.z); }
  return d;
}
/* the floor as somebody sees it through the slab */
vec3 behind(vec3 p, vec3 d) {
  if (d.y > -0.02) return studio(d);
  vec3 X = p - d * (p.y / d.y);
  vec4 q = view * vec4(X, 1.0);
  vec2 s = q.xy / max(q.w, 0.1) * 0.5 + 0.5, in2 = smoothstep(vec2(0.0), vec2(0.02), s) * smoothstep(vec2(1.0), vec2(0.98), s);
  float on = in2.x * in2.y;
  vec3 c = on < 1.0 ? matt(X, beam(X)) : vec3(0.0);
  return on > 0.0 ? mix(c, min(textureLod(paved, s, 0.0).rgb, 1.5), on) : c;
}
/* a ray never runs exactly along a face */
vec3 firm(vec3 d) { return mix(d, vec3(1e-5), lessThan(abs(d), vec3(1e-5))); }
float gloss(float c) { return 0.039 + 0.961 * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
/* Look into the slab: in through one face, off the inside of others, out again */
vec3 slab(vec3 eyeAt, vec3 ray, int k) {
  mat3 T = turns[k];
  vec3 p = (eyeAt - ats[k]) * T, d = firm(ray * T);      // into the slab's own space
  vec3 inv = 1.0 / d, a = (-body - p) * inv, b = (body - p) * inv, lo = min(a, b);
  float t0 = max(max(lo.x, lo.y), lo.z);
  vec3 h = clamp(p + d * t0, -body, body), n = vec3(0.0);
  vec3 rim = body - abs(h);
  if (lo.z >= lo.x && lo.z >= lo.y) {
    n.z = -sign(d.z);
    if (n.z > 0.0) n = normalize(vec3(-textureLod(relief, h.xy / body.xy * 0.5 + 0.5, 0.0).xy, 1.0));
  } else if (lo.x >= lo.y) n.x = -sign(d.x); else n.y = -sign(d.y);
  vec3 c = vec3(0.0);
  float left = 1.0;
  /* the arris: a hair of polished bevel that always finds a lamp */
  float bevel = lens.z / length(eyeAt - ats[k]);
  vec2 r2 = abs(n.z) > 0.4 ? rim.xy : rim.xz;
  float hair = smoothstep(0.012 + 0.7 / bevel, 0.0, min(r2.x, r2.y)) * min(1.0, 0.010 * bevel);
  vec3 side = r2.x < r2.y ? vec3(sign(h.x), 0.0, 0.0) : abs(n.z) > 0.4 ? vec3(0.0, sign(h.y), 0.0) : vec3(0.0, 0.0, sign(h.z));
  float f = gloss(-dot(d, n));
  vec3 back = T * reflect(d, n);
  c += f * (abs(n.z) > 0.4 ? behind(ats[k] + T * h, back) : studio(back)) + hair * mix(vec3(0.05) + 0.42 * studio(T * reflect(d, normalize(n + side))), edge * 0.9, heat);
  if (abs(n.z) < 0.5) c += edge * heat * 0.62;
  left *= 1.0 - f;
  d = firm(refract(d, n, 1.0 / N1));
  // The slab is lit through its narrow sides as well: whoever looks at one from the inside looks into that light.
  vec3 glow = mix(vec3(0.05), edge * 0.8, heat);
  for (int i = 0; i < 5; i++) {
    if (i >= 3 && looks < 2) break;
    vec3 far = (sign(d) * body - h) / d;
    float t = min(min(far.x, far.y), far.z);
    h += d * t;
    left *= exp(-t * 0.10);
    vec3 m = vec3(0.0);
    if (t == far.x) {
      m.x = -sign(d.x);
      c += left * glow;
    }
    else if (t == far.y) { m.y = -sign(d.y); c += left * glow; }
    else {
      m.z = -sign(d.z);
      if (m.z < 0.0) m = -normalize(vec3(-textureLod(relief, h.xy / body.xy * 0.5 + 0.5, 0.0).xy, 1.0));
    }
    vec3 e = refract(d, m, N1);
    if (dot(e, e) > 0.5) {
      float g = gloss(dot(e, -m));
      c += left * (1.0 - g) * behind(ats[k] + T * h, T * e);
      left *= g;
      if (left < 0.05) break;
    }
    d = firm(reflect(d, m));
    h = clamp(h, -body, body);
  }
  return c + left * 0.03;
}
void main() {
  vec2 px = gl_FragCoord.xy;
  vec3 col = textureLod(paved, uv, 0.0).rgb;
  // The wires only go up from here.
  if (px.y > min(wire[0].y, wire[1].y) - 2.0) for (int i = 0; i < 2; i++) {
    vec4 w = wire[i]; vec2 a = px - w.xy; float along = dot(a, w.zw);
    float d = length(a - w.zw * along), half1 = max(0.0055 * lens.z / 4.2, 0.6);
    float on = along > 0.0 ? clamp(half1 + 0.5 - d, 0.0, 1.0) * min(1.0, 0.0055 * lens.z / 4.2 / 0.6) : 0.0;
    float side = dot(a, vec2(-w.w, w.z)) / half1;
    col = mix(col, vec3(0.03 + 0.5 * smoothstep(0.5, 0.0, abs(side - 0.35))), on);
  }

  vec3 glass = vec3(0.0);
  float cover = 0.0;
  int one = moving == 1 ? int(scatter(px) * ${(CAUSTIC_POSES - 0.01).toFixed(2)}) : 0;
  vec2 ndc = px / size * 2.0 - 1.0;
  vec3 ray = normalize(camF + camR * ndc.x * lens.x + camU * ndc.y * lens.y);
  if (moving == 1 && looks > 1) {
    for (int k = 0; k < ${CAUSTIC_POSES}; k++) {
      float on = clamp(0.5 - onSlab(k, px), 0.0, 1.0);
      if (on > 0.0) { glass += slab(eye, ray, k) * on; cover += on; }
    }
    glass /= ${CAUSTIC_POSES}.0; cover /= ${CAUSTIC_POSES}.0;
  } else {
    cover = clamp(0.5 - onSlab(one, px), 0.0, 1.0);
    if (cover > 0.0) glass = slab(eye, ray, one) * cover;
  }
  col = col * (1.0 - cover) + glass;
  /* film: straight in the dark, a long shoulder in the light */
  col = min(col * (1.0 + col * 0.9) / (1.0 + col * (0.55 + col * 0.9)), 1.0);
  o = vec4(toSrgb(col) + dither(px), 1.0);
}`;

/** Plaster: in x how much each place leans towards the lamp, in y larger clouds. Repeats seamlessly. */
export const causticPlasterFrag = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p, float n) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 a = mod(i, n), b = mod(i + 1.0, n);
  return mix(mix(hash(a), hash(vec2(b.x, a.y)), f.x), mix(hash(vec2(a.x, b.y)), hash(b), f.x), f.y);
}
float rough(vec2 p) { return noise(p * 64.0, 64.0) + 0.55 * noise(p * 150.0 + 7.0, 150.0) + 0.7 * noise(p * 23.0 + 3.0, 23.0); }
void main() {
  float lean = rough(uv) - rough(uv + vec2(0.0, 0.006));
  float cloud = noise(uv * 4.0, 4.0) * 0.55 + noise(uv * 9.0, 9.0) * 0.3 + noise(uv * 19.0, 19.0) * 0.15;
  o = vec4(clamp(0.5 + lean * 0.5, 0.0, 1.0), cloud, 0.0, 1.0);
}`;
