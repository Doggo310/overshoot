/** Light, thread and felt. Shared by the deferred pass and the loose thread drawn on top of it. */
const stitchLight = `
uniform vec3 lamp;        // where the light hangs, world units
uniform vec3 lampCol, sky, ground;
uniform float gloss, lampRef; // lampRef: distance at which the lamp has its nominal strength
/* Thread is a bundle of fibres: it is brightest where the light crosses it at a right angle. */
vec3 threadLight(vec3 own, vec3 N, vec3 T, vec3 V, vec3 L, float lit, float open) {
  vec3 H = normalize(L + V);
  float tl = dot(T, L), th = dot(T, H), nl = dot(N, L);
  float wrap = max((nl + 0.18) / 1.18, 0.0);
  float body = wrap * mix(1.0, sqrt(max(1.0 - tl * tl, 0.0)), 0.75);
  float s = sqrt(max(1.0 - th * th, 0.0));
  float tight = pow(s, 240.0) * 0.9, wide = pow(s, 34.0) * 1.15;
  float face = smoothstep(-0.15, 0.6, nl);
  vec3 c = own * lampCol * body * lit * mix(0.86, 0.46, min(gloss, 1.0));
  c += (own * 0.75 + 0.25) * lampCol * (tight + wide) * face * lit * gloss * 0.8;
  c += own * (sky * (0.55 + 0.45 * N.z) + ground * (1.0 - N.z) * 0.9) * open;
  c += own * own * lampCol * 0.07 * open;        // light that has been inside the thread comes out warmer
  return c;
}
`;
const stitchNoise = `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
/* Surface of a plied thread. q.x runs across (-1..1), q.y along in thread widths. Returns bump across, bump along, shade. */
const float TWIST = 5.2, PLIES = 3.0;
vec3 plied(vec2 q, float seed, float fine) {
  if (fine < 0.01) return vec3(0.0, 0.0, 1.0);     // too small to see: spend nothing
  float turn = asin(clamp(q.x, -0.999, 0.999)) / 6.2832;
  float ph = (turn + q.y / TWIST + seed) * PLIES;
  float c = fract(ph) * 2.0 - 1.0;
  float groove = 1.0 - 0.42 * fine * smoothstep(0.55, 1.0, abs(c));
  float f = vnoise(vec2(ph * 9.0 + seed * 31.0, q.y * 0.55)) - 0.5;
  float f2 = vnoise(vec2(ph * 21.0, q.y * 1.3 + seed * 17.0)) - 0.5;
  return vec3(c * 0.52 * fine + f2 * 0.5 * fine, -c * 0.16 * fine, groove * (1.0 + (f * 0.34 + f2 * 0.26) * fine));
}
`;

/** Every stitch is one instance; where it stands in its life follows from its number alone. */
export const stitchVert = `#version 300 es
layout(location = 0) in vec2 corner;   // along 0..1, across -1..1
layout(location = 1) in vec4 ends;
layout(location = 2) in vec4 bed;      // layers under start, middle, end; thread width
layout(location = 3) in vec4 tag;      // slot, random, loft, glyph
uniform mat4 vp;
uniform float ages[10];                // stitch number the needle had reached, k steps ago
uniform float loosen[6];               // stitch number the pull will have reached, k steps ahead
uniform float hand;
out vec2 q;
out float slot, seed, high;
out vec3 fwd, side;
float rise(float s, float len, float slack) {
  float d = min(s, 1.0 - s) * len / bed.w;
  float up = 1.0 - exp(-d * 1.9);
  float lay = mix(mix(bed.x, bed.y, smoothstep(0.1, 0.5, s)), bed.z, smoothstep(0.5, 0.9, s));
  float dome = 4.0 * s * (1.0 - s);
  float dig = tag.z > 0.9 || tag.z < 0.35 ? 0.42 : -0.3;   // joints inside a broad fill stay on the surface
  return bed.w * (up * (0.5 + min(lay, 5.0) * 0.5 + tag.y * 0.12) - dig * (1.0 - up)) + len * dome * (0.14 * tag.z + slack);
}
void main() {
  float id = float(gl_InstanceID);
  // Just sewn: still a loose loop, tightening. About to be pulled: lifting off.
  float age = 9.0;
  if (id >= ages[9]) for (int k = 0; k < 9; k++) if (ages[k] >= id && ages[k + 1] < id) { age = float(k) + clamp((ages[k] - id) / max(ages[k] - ages[k + 1], 1e-4), 0.0, 1.0); break; }
  float ahead = 5.0;
  if (id >= loosen[5]) for (int k = 0; k < 5; k++) if (loosen[k] >= id && loosen[k + 1] < id) { ahead = float(k) + clamp((loosen[k] - id) / max(loosen[k] - loosen[k + 1], 1e-4), 0.0, 1.0); break; }
  float slack = 0.42 * exp(-age * 0.75) * step(age, 8.9) + 0.5 * exp(-ahead * 1.1) * step(ahead, 4.9);
  vec2 a = ends.xy, b = ends.zw;
  float len = max(length(b - a), 1e-3);
  vec2 dir = (b - a) / len, nrm = vec2(-dir.y, dir.x);
  float s = corner.x;
  float bow = (tag.y - 0.5) * hand * bed.w * 0.5 + slack * len * (fract(tag.y * 7.0) - 0.5) * 0.8;
  float arc = 4.0 * s * (1.0 - s);
  float z = rise(s, len, slack);
  float e = 0.02;
  float s0 = max(s - e, 0.0), s1 = min(s + e, 1.0);
  float slope = (rise(s1, len, slack) - rise(s0, len, slack)) / ((s1 - s0) * len);
  float veer = bow * 4.0 * (1.0 - 2.0 * s) / len;
  vec3 T = normalize(vec3(dir + nrm * veer, slope));
  side = vec3(-T.y, T.x, 0.0) / max(length(T.xy), 1e-3);
  fwd = T;
  float half_ = bed.w * 0.5 * (0.72 + 0.28 * smoothstep(0.0, 1.2, min(s, 1.0 - s) * len / bed.w));
  vec3 p = vec3(mix(a, b, s) + nrm * bow * arc, z);
  p += side * corner.y * half_;
  p.z -= abs(corner.y) * half_ * 0.85;
  q = vec2(corner.y, s * len / bed.w);
  slot = tag.x; seed = tag.y; high = p.z;
  gl_Position = vp * vec4(p, 1.0);
}`;

/** Writes what the light will need: normal, height, fibre direction, colour slot. */
export const stitchFrag = `#version 300 es
precision highp float;
in vec2 q;
in float slot, seed, high;
in vec3 fwd, side;
layout(location = 0) out vec4 g0;      // normal xy, height, coverage
layout(location = 1) out vec4 g1;      // fibre xy, slot, shade
${stitchNoise}
void main() {
  if (high < -0.6) discard;
  float across = clamp(q.x, -1.0, 1.0);
  float px = fwidth(q.y) + fwidth(q.x) * 0.5;       // thread widths per pixel
  float fine = 1.0 - smoothstep(0.12, 0.42, px);
  vec3 T = normalize(fwd), S = normalize(side), U = cross(T, S);
  if (U.z < 0.0) U = -U;
  vec3 ply = plied(vec2(across, q.y), seed, fine);
  float bend = clamp(across * abs(across) * 0.78 + across * 0.1 + ply.x * 0.5, -0.95, 0.95); // floss lies flat, only its flanks turn away
  vec3 N = normalize(S * bend + U * sqrt(1.0 - bend * bend) + T * ply.y);
  float tw = 0.5 * (1.0 - 0.6 * across * across);
  vec3 F = normalize(T + S * tw * 0.62 * sqrt(1.0 - across * across));
  if (F.z < 0.0) F = -F;
  float crease = 1.0 - 0.42 * pow(abs(across), 4.0);
  g0 = vec4(N.xy, high, 1.0);
  g1 = vec4(F.xy, slot, ply.z * crease * (0.93 + 0.14 * fract(seed * 13.0)));
}`;

/** Needle holes: small dents the thread leaves behind. */
export const stitchHoleVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 ends;
layout(location = 2) in vec4 bed;
layout(location = 3) in vec4 tag;
uniform mat4 vp;
out vec2 q;
void main() {
  q = corner;
  float r = bed.w * (0.62 + 0.2 * tag.y);
  gl_Position = vp * vec4(ends.zw + corner * r, 0.0, 1.0);
}`;
export const stitchHoleFrag = `#version 300 es
precision highp float;
in vec2 q;
uniform float heal;
layout(location = 0) out vec4 g0;
layout(location = 1) out vec4 g1;
void main() {
  float d = length(q);
  if (d > 1.0) discard;
  g0 = vec4(0.0);
  g1 = vec4(0.0, 0.0, 0.0, (1.0 - smoothstep(0.25, 1.0, d)) * heal);
}`;

/** Lights the G-buffer: thread where there is thread, wool felt everywhere else. Few steps are enough: stills average eight jittered passes. */
export const stitchShade = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D g0, g1, wool, clouds, field, brush, shadows;
uniform vec2 res, jitter, stage;
uniform mat4 vp;
uniform vec3 eye, camR, camU, camF;
uniform float fov, thread, head, sewn, total, nap, clear, press, tile;
uniform float steps;                   // samples towards the light, two more than around the pixel
uniform vec2 beam;                     // a second light passing over: where it is, how bright
uniform vec3 cloth, poke;              // poke: where the needle goes through, and how hard
uniform vec3 palette[6];
${stitchNoise}${stitchLight}
vec3 yarn(float s) { int i = int(floor(s)); return mix(palette[min(i, 5)], palette[min(i + 1, 5)], fract(s)); }
float field2(vec2 p) { return texture(field, p / stage + 0.5).b; }
void main() {
  vec4 a = texture(g0, uv), b = texture(g1, uv);
  vec2 s = (gl_FragCoord.xy + jitter) / res * 2.0 - 1.0;
  s.x *= res.x / res.y;
  vec3 rd = normalize(camF + (camR * s.x + camU * s.y) * fov);
  bool isThread = a.w > 0.5;
  float z = isThread ? a.z : 0.0;
  vec3 P = eye + rd * ((z - eye.z) / rd.z);
  vec3 V = -rd;
  vec3 toL = lamp - P;
  float far = length(toL);
  vec3 L = toL / far;

  // How far the word has been sewn at this spot, and what is still there.
  vec4 f = texture(field, P.xy / stage + 0.5);
  float was = smoothstep(f.g * total - total * 0.012 - 2.0, f.g * total + total * 0.012 + 2.0, head);
  float now = smoothstep(f.g * total - total * 0.012 - 2.0, f.g * total + total * 0.012 + 2.0, sewn);
  float held = max(now, was * press);

  // Felt gives way under the needle.
  vec2 dp = P.xy - poke.xy;
  float rr = thread * 5.5;
  float dent = exp(-dot(dp, dp) / (rr * rr)) * poke.z;
  vec2 tiltP = -dp / rr * dent * 1.5;

  // Shadows thrown by stitches on stitches and on the cloth: walk towards the light over the height map.
  float h1 = h21(gl_FragCoord.xy + jitter * 91.0);
  float lit = 1.0, block = 0.0, occ = 0.0;
  vec2 run = L.xy / max(L.z, 0.12);
  float reach = thread * 3.4;
  bool near = isThread || min(f.a, texture(field, (P.xy + run * reach * 0.8) / stage + 0.5).a) * total <= sewn;
  if (near) for (int i = 0; i < int(steps); i++) {
    float k = (float(i) + h1) / steps;
    float up = reach * k * k + thread * (isThread ? 0.3 : 0.05);
    vec4 c = vp * vec4(P.xy + run * up, z + up, 1.0);
    vec4 g = textureLod(g0, c.xy / c.w * 0.5 + 0.5, 0.0);
    block = max(block, g.w * smoothstep(0.0, thread * (0.22 + 0.5 * k), g.z - z - up));
  }
  lit = 1.0 - block * (isThread ? 0.72 : 0.94);
  float loose = texture(shadows, uv).r;
  lit *= 1.0 - clamp(loose, 0.0, 1.0) * 0.86;
  // Light that never reaches down between threads.
  vec2 pxw = vec2(res.y / res.x, 1.0) * thread / (length(eye - P) * fov) * 0.5;
  float around = steps - 2.0;
  if (near) for (int i = 0; i < int(around); i++) {
    float an = (float(i) + h1) * 6.2832 / around;
    vec4 g = textureLod(g0, uv + vec2(cos(an), sin(an)) * pxw * (i % 2 == 0 ? 1.1 : 2.4), 0.0);
    occ += g.w * clamp((g.z - z) / thread * 1.3, 0.0, 1.0);
  }
  float open = 1.0 - occ / around * 0.85;
  float fall = min(pow(lampRef / far, 1.5), 1.65);
  vec3 col;
  float alpha = 1.0;
  if (isThread) {
    vec3 N = vec3(a.xy, sqrt(max(1.0 - dot(a.xy, a.xy), 0.0)));
    vec3 T = vec3(b.xy, sqrt(max(1.0 - dot(b.xy, b.xy), 0.0)));
    N = normalize(N + vec3(tiltP, 0.0));
    col = threadLight(yarn(b.z) * b.w, N, T, V, L, lit * fall, open * mix(0.55, 1.0, b.w));
    // The passing light comes from the reader's side, so other stitches answer it than the lamp's.
    float at = (P.x + P.y * 0.45) / (stage.x * 0.075) - beam.x;
    float pass = beam.y * exp(-at * at);
    if (pass > 0.004) col += threadLight(yarn(b.z) * b.w, N, T, V, normalize(vec3(-0.35, 0.5, 0.8)), pass, 0.0) * (0.6 + 0.4 * open);
  } else {
    // Wool: matted fibres, read at three scales so the tile never shows and a close-up still has hairs in it.
    vec2 w = P.xy / tile;
    vec2 w1 = mat2(0.80, 0.60, -0.60, 0.80) * w * 0.39 + 0.37, w3 = mat2(0.28, -0.96, 0.96, 0.28) * w * 2.7 + 0.11;
    float px = max(length(dFdx(w)), length(dFdy(w)));
    float micro = 1.0 - smoothstep(0.0006, 0.0016, px);
    // Blue and alpha hold the slope of the height, so one look-up per scale is enough.
    vec4 t0 = texture(wool, w, -0.6), t1 = texture(wool, w1, -0.6), t3 = micro > 0.0 ? textureLod(wool, w3, log2(max(px * 2765.0, 1.0)) - 0.5) : vec4(0.5);
    float wide = max(1.0, px * 717.0);
    vec2 g = (t0.ba * 2.0 - 1.0) * wide, g1n = (t1.ba * 2.0 - 1.0) * wide, g3 = (t3.ba * 2.0 - 1.0) * wide * micro;
    // The cloth is drawn in around dense sewing, with small tucks running away from the edge.
    vec2 pull = vec2(0.0);
    if (held > 0.01) {
      vec2 tx = vec2(2.2 / 160.0) * vec2(1.0, stage.x / stage.y) * stage;
      vec2 slope = vec2(field2(P.xy + vec2(tx.x, 0.0)) - field2(P.xy - vec2(tx.x, 0.0)), field2(P.xy + vec2(0.0, tx.y)) - field2(P.xy - vec2(0.0, tx.y)));
      float edge = 1.0 - exp(-length(slope) * 3.0);
      if (edge > 0.02) {
        vec2 dirE = slope / max(length(slope), 1e-4);
        float lane = dot(P.xy, vec2(-dirE.y, dirE.x)) / thread;
        float tuck = vnoise(vec2(lane * 0.22, f.b * 2.0 + 3.0)) - vnoise(vec2(lane * 0.22 + 0.35, f.b * 2.0 + 3.0));
        pull = (dirE * edge * 0.20 + vec2(-dirE.y, dirE.x) * tuck * edge * 1.3) * held;
      }
    }
    float flatT = clamp(f.r * 1.4, 0.0, 1.0) * was * press;    // pressed flat where thread lay
    vec2 br = texture(brush, P.xy / stage + 0.5).rg * 2.0 - 1.0;
    float rough = nap * (1.0 - 0.55 * flatT);
    vec3 N = normalize(vec3(-(g * 0.62 + g1n * 0.34 + g3 * 0.8) * rough + pull + tiltP + br * 0.5, 1.0));
    float hgt = mix(t0.r * 0.55 + t1.r * 0.45, t0.r * 0.4 + t1.r * 0.15 + t3.r * 0.45, micro);
    float cloud = texture(clouds, w / 6.0).r - 0.5;
    float hole = b.w;
    vec3 own = cloth * (0.86 + (hgt - 0.46) * 2.5 * nap) * (1.0 + cloud * 0.3 * nap);
    own = mix(own, own * vec3(1.22, 1.16, 0.80), ((t0.g + t1.g) * 0.5 - 0.5) * 1.3 * nap);
    own *= (1.0 - flatT * 0.16) * (1.0 + clamp(dot(br, normalize(L.xy)), -1.0, 1.0) * 0.65);   // nap leaning into the light looks pale, away from it dark
    float nl = dot(N, L);
    float diff = max((nl + 0.12) / 1.12, 0.0);
    // Fibre ends standing up catch the light at grazing angles.
    float fuzz = pow(1.0 - max(dot(N, V), 0.0), 2.5) * 0.7 + pow(max(1.0 - L.z, 0.0), 2.0) * smoothstep(0.52, 0.82, hgt) * 0.5;
    col = own * lampCol * lit * fall * (diff * 1.12 + fuzz * nap * 0.7 * diff);
    col += own * sky * open * (0.8 + 0.5 * hgt);
    col += own * dent * -0.35 * min(1.0, dot(col, vec3(1.0)) + 0.2);
    col *= 1.0 - 0.62 * hole;
    if (clear > 0.5) { alpha = clamp((1.0 - lit) * 0.42 + (1.0 - open) * 0.3 + hole * 0.5, 0.0, 1.0); col = cloth * 0.0; }
  }
  o = vec4(max(col, 0.0) * (clear > 0.5 && !isThread ? 0.0 : 1.0), alpha);
}`;

/** Depth of field. The cloth is a plane, so its blur follows from geometry and needs no depth buffer. */
const stitchFocus = `
uniform vec2 res;
uniform vec3 eye, camR, camU, camF;
uniform float fov, focus, aperture, turn;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float blurAt(vec2 at) {
  vec2 s = at * 2.0 - 1.0; s.x *= res.x / res.y;
  vec3 rd = camF + (camR * s.x + camU * s.y) * fov;
  float d = -eye.z / min(rd.z, -0.05);
  return min(aperture * abs(d - focus) / d, res.y * 0.045);
}
/* A disc of samples. r is the blur in pixels of the full picture. */
vec4 disc(sampler2D src, vec2 at, float r, int n) {
  vec4 sum = texture(src, at);
  float w = 1.0, a = h21(gl_FragCoord.xy) * 6.28 + turn;
  for (int i = 1; i <= n; i++) {
    float k = sqrt(float(i) / float(n));
    a += 2.39996;
    vec4 q = texture(src, at + vec2(cos(a), sin(a)) * k * r / res);
    float g = 1.0 + 1.6 * smoothstep(0.55, 1.4, max(q.r, q.g));   // bright points hold their disc
    sum += q * g; w += g;
  }
  return sum / w;
}
`;
/** While playing, the soft parts of the picture are blurred at half size. */
export const stitchSoft = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D src;
${stitchFocus}
void main() {
  float r = blurAt(uv);
  o = r > 0.7 ? disc(src, uv, r, 12) : texture(src, uv);
}`;
export const stitchLens = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D src, soft, over;    // the lit cloth; the same, blurred; needle and loose thread, already soft
uniform float vignette, clear, quick;
${stitchFocus}
void main() {
  float r = blurAt(uv);
  vec4 c = texture(src, uv);
  if (quick > 0.5) c = mix(c, texture(soft, uv), smoothstep(0.7, 1.9, r));
  else if (r > 0.6) c = disc(src, uv, r, 18);
  vec2 v = (uv - 0.5) * vec2(res.x / max(res.x, res.y), res.y / max(res.x, res.y)) * 2.0;
  c.rgb *= 1.0 - vignette * smoothstep(0.25, 1.35, length(v)) * (1.0 - clear);
  vec4 t = texture(over, uv);
  if (t.a > 1.0) t /= t.a;
  c = c * (1.0 - t.a) + t;
  // A soft shoulder keeps the colour in bright thread.
  float top = max(max(c.r, c.g), c.b);
  c.rgb *= (1.0 + top * 0.06) / (1.0 + top * 0.24);
  o = c;
}`;

/** Needle and loose thread: ribbons that always face the lens. */
export const stitchRibbonVert = `#version 300 es
layout(location = 0) in vec2 corner;   // points along, side -1/1
layout(location = 1) in float copy;    // which moment inside this exposure
uniform sampler2D ropes;               // a row per copy: position and length so far; deep rows on: slot, weight, total length
uniform float first, deep, steel, thread;
uniform vec4 tips[8];                  // the needle needs no rope: point and weight are enough
uniform vec3 axis;
uniform float reach;                   // needle length
uniform vec2 cutEnds;                  // is this end of the thread free?
uniform mat4 vp;
uniform vec3 eye, camF, lamp;
uniform float focus, aperture, resY, fov, shadow, smear;
out vec2 q;
out vec3 P, T, S;
out float slot, part, soft, weight, fray;
const vec2 shape[12] = vec2[12](vec2(0.0, 0.02), vec2(0.012, 0.13), vec2(0.035, 0.27), vec2(0.065, 0.39), vec2(0.1, 0.48), vec2(0.14, 0.48), vec2(0.3, 0.5), vec2(0.6, 0.53), vec2(0.76, 0.56), vec2(0.8, 0.9), vec2(0.985, 0.9), vec2(1.0, 0.75));
void main() {
  vec3 p;
  float r = thread * 0.5, run;
  fray = 99.0;
  if (steel > 0.5) {
    vec2 s = shape[int(corner.x)];
    p = tips[int(copy)].xyz + axis * reach * s.x;
    T = axis; r = s.y * thread; slot = 0.0; part = s.x; weight = tips[int(copy)].w; run = s.x * reach;
  } else {
    // Catmull-Rom through the simulated points, so a coarse rope draws as a smooth thread.
    int n = textureSize(ropes, 0).x, row = int(first + copy), i = min(int(corner.x), n - 2);
    float u = corner.x - float(i);
    vec4 A = texelFetch(ropes, ivec2(max(i - 1, 0), row), 0), B = texelFetch(ropes, ivec2(i, row), 0), C = texelFetch(ropes, ivec2(i + 1, row), 0), D = texelFetch(ropes, ivec2(min(i + 2, n - 1), row), 0);
    vec3 k1 = C.xyz - A.xyz, k2 = 2.0 * A.xyz - 5.0 * B.xyz + 4.0 * C.xyz - D.xyz, k3 = 3.0 * (B.xyz - C.xyz) + D.xyz - A.xyz;
    p = B.xyz + 0.5 * u * (k1 + u * (k2 + u * k3));
    T = normalize(k1 + u * (2.0 * k2 + 3.0 * u * k3) + vec3(0.0, 0.0, 1e-5));
    vec4 more = texelFetch(ropes, ivec2(i, row + int(deep)), 0);
    run = mix(B.w, C.w, u);
    slot = more.x; part = corner.x / float(n - 1); weight = more.y;
    // A cut end comes untwisted: it opens into its fibres.
    fray = min(cutEnds.x > 0.5 ? run : 1e4, cutEnds.y > 0.5 ? more.z - run : 1e4) / thread;
    r *= 1.0 + 0.7 * (1.0 - smoothstep(0.0, 8.0, fray)) - 0.22 * (1.0 - smoothstep(6.0, 26.0, fray));
  }
  P = p;
  float depth = max(dot(p - eye, camF), 1.0);
  float unit = depth * fov * 2.0 / resY;                              // world units per pixel here
  if (shadow > 0.5) {
    vec3 g = p + (p - lamp) * max(p.z, 0.0) / max(lamp.z - p.z, 1.0);
    vec3 g2 = p + T; g2 += (g2 - lamp) * max(g2.z, 0.0) / max(lamp.z - g2.z, 1.0);
    vec2 d = normalize(g2.xy - g.xy + 1e-5);
    S = vec3(-d.y, d.x, 0.0);
    float blur = r * 0.35 + max(p.z, 0.0) * 0.10;                     // the lamp is not a point
    soft = blur / (r + blur);
    weight *= min(1.0, r / (r * 0.35 + blur) * 1.1);
    r += blur;
    p = vec3(g.xy, 0.0);
  } else {
    S = normalize(cross(T, normalize(eye - p)));
    float coc = aperture * abs(depth - focus) / depth * unit + smear;
    float edge = coc + unit * 0.75;
    soft = min(edge / (r + edge * 0.5), 1.0);
    weight *= r / (r + coc * 0.5);
    r += edge * 0.5;
  }
  q = vec2(corner.y, run / thread);
  gl_Position = vp * vec4(p + S * corner.y * r, 1.0);
}`;
export const stitchRibbonFrag = `#version 300 es
precision highp float;
in vec2 q;
in vec3 P, T, S;
in float slot, part, soft, weight, fray;
out vec4 o;
uniform vec3 eye, palette[6];
uniform float thread, steel, shadow;
${stitchNoise}${stitchLight}
vec3 yarn(float s) { int i = int(floor(s)); return mix(palette[min(i, 5)], palette[min(i + 1, 5)], fract(s)); }
void main() {
  if (P.z < -thread * 0.3) discard;
  float e = 1.0 - smoothstep(1.0 - soft * 1.0, 1.0, abs(q.x));
  float w = e * weight, open = 1.0 - smoothstep(0.0, 8.0, fray);
  if (open > 0.0) {
    float hair = 0.0;
    for (int i = 0; i < 6; i++) {
      float k = float(i), at = (k - 2.5) * 0.36 + sin(fray * 0.7 + k * 2.4) * 0.09, end = fract(k * 0.618 + 0.2) * 3.4;
      float thick = mix(0.34, 0.075, open) + soft * 0.25;
      hair = max(hair, (1.0 - smoothstep(thick * 0.55, thick, abs(q.x - at))) * smoothstep(end, end + 1.2, fray) * 0.2 / max(0.2, soft * 0.3));
    }
    w *= mix(1.0, hair, smoothstep(0.0, 0.35, open));
  }
  if (shadow > 0.5) { o = vec4(w); return; }
  float x = clamp(q.x, -0.98, 0.98);
  vec3 V = normalize(eye - P), t = normalize(T), s = normalize(S), U = normalize(cross(s, t));
  if (dot(U, V) < 0.0) U = -U;
  vec3 L = normalize(lamp - P);
  float fall = min(pow(lampRef / length(lamp - P), 1.5), 1.65);
  vec3 col;
  if (steel > 0.5) {
    // Polished steel mirrors a simple room: warm window, green table, dark ceiling.
    vec3 N = normalize(s * x + U * sqrt(1.0 - x * x));
    vec3 R = reflect(-V, N);
    float up = R.z;
    vec3 room = mix(ground * 0.9, sky * 1.3, smoothstep(-0.25, 0.25, up));
    room += lampCol * (smoothstep(0.55, 0.98, dot(R, L)) * 2.2 + 0.32 * smoothstep(-0.1, 0.9, dot(R.xy, normalize(L.xy))));
    room *= 0.75 + 0.25 * vnoise(vec2(q.x * 7.0, part * 3.0));
    float groove = smoothstep(0.34, 0.12, abs(x + 0.05)) * smoothstep(0.13, 0.2, part) * (1.0 - smoothstep(0.72, 0.8, part));
    float eyeHole = 1.0 - smoothstep(0.75, 1.0, length(vec2(x * 1.9, (part - 0.105) / 0.022)));
    col = room * (1.0 - 0.45 * groove) * (1.0 - 0.8 * eyeHole);
  } else {
    float px = fwidth(q.y) + fwidth(q.x) * 0.5;
    float fine = 1.0 - smoothstep(0.12, 0.42, px);
    vec3 ply = plied(vec2(x, q.y), 0.3, fine);
    float bend = clamp(x * 0.94 + ply.x * 0.6, -0.97, 0.97);
    vec3 N = normalize(s * bend + U * sqrt(1.0 - bend * bend) + t * ply.y);
    vec3 F = normalize(t + s * 0.25 * sqrt(1.0 - x * x));
    col = threadLight(yarn(slot) * ply.z * (1.0 - 0.45 * pow(abs(x), 3.0)), N, F, V, L, fall, 1.0);
  }
  o = vec4(max(col, 0.0) * w, w);
}`;
