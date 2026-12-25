import { glslKit } from '../../core';
import { DIGITS_FACES, DIGITS_LIGHT } from './figures';

/** Most wheels on the shafts, and most shafts (a tall stage gets two). */
export const DIGITS_MAX = 8;
/** Widest blur of the lens, as a fraction of the picture's height. */
export const DIGITS_BOKEH = 0.045;
/** Along the shaft, in wheel radii: the faces, the seam, the milled collar, the gap to the next wheel. */
export const DIGITS_PART = { face: 0.48, seam: 0.012, collar: 0.096, gap: 0.044 };
export const DIGITS_PITCH = DIGITS_PART.face + DIGITS_PART.seam + DIGITS_PART.collar + DIGITS_PART.gap;

/** Row of the light table for a softness, 0..1. */
const row = (s: number) => {
  const { least, most, rows } = DIGITS_LIGHT;
  return ((Math.max(0, Math.min(1, Math.log(s / least) / Math.log(most / least))) * (rows - 1) + 0.5) / rows).toFixed(5);
};
const f = (x: number) => (Number.isInteger(x) ? `${x}.0` : String(x));

/**
 * Eleven-sided steel wheels on a shaft behind a slot in a black plate, traced ray by ray without marching:
 * every part is a plane or a cylinder. Lengths are in wheel radii, x along the shaft, the viewer at +z.
 * Nothing here is sampled over time to blur a spinning wheel: the ink that went by is read from a running
 * sum, and the light a turning face swept through is one read from a softer row of the light table.
 */
export const digitsFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
#define WHEELS ${DIGITS_MAX}
in vec2 uv;
out vec4 o;                    // linear colour; alpha: 0..0.4 = size of the lens blur, 1 = nothing there
uniform sampler2D edgeMap;     // distance to the outline of the figures
uniform sampler2D sumMap;      // ink above each texel
uniform sampler2D lights;      // light round the shaft: angle, softness
uniform vec2 strip;
uniform vec2 res, jitter;
uniform vec3 eye;
uniform mat3 view3;            // right, up, forward
uniform float fov, focus, lens;
uniform vec4 wheels[WHEELS];   // left edge, figure at the front, faces that went by, lift of the ball
uniform vec4 rows[2];          // height of the shaft, first and last edge of its wheels, first wheel
uniform vec4 bolts[2];         // tip, its travel while the shutter was open
uniform float lines, slot, plateZ, jog, teeth;
uniform vec4 caret;            // x, y, half width, how red
uniform vec4 key;              // angle of the box round the shaft, strength, where the pool lies, its reach
uniform float power, clearGround, pale; // pale: a light plate needs a light room
uniform vec3 metal, inkTint, accent, ground;
${glslKit}
const float PI = 3.14159265;
const float STEP = 2.0 * PI / ${f(DIGITS_FACES)};
const float HALF = 0.28173256;               // half a face
const float FLAT = 0.95949297;               // from the shaft to the middle of a face
const float FACE = ${f(DIGITS_PART.face)}, SEAM = ${f(DIGITS_PART.seam)}, COLLAR = ${f(DIGITS_PART.collar)}, GAP = ${f(DIGITS_PART.gap)};
const float RIM = 0.972;                     // the collar
const float CUT = 0.030;                     // half width of the channel milled along every edge
const float ROD = 0.031, RODAT = 0.988;
const float BALL = 0.043;
const float BEVEL = 0.009;

float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float soft21(vec2 p) {
  vec2 c = floor(p), w = p - c;
  w *= w * (3.0 - 2.0 * w);
  return mix(mix(h21(c), h21(c + vec2(1.0, 0.0)), w.x), mix(h21(c + vec2(0.0, 1.0)), h21(c + vec2(1.0, 1.0)), w.x), w.y);
}
/* Fine rings left by the lathe. They fade out where a pixel is wider than they are. */
float turned(float x, float px) {
  float s = 0.0, q = 90.0;
  for (int i = 0; i < 2; i++) {
    float a = 1.0 - smoothstep(0.2, 0.8, px * q);
    float at = x * q + 31.7 * float(i), c = floor(at), w = at - c;
    s += a * (mix(h11(c), h11(c + 1.0), w * w * (3.0 - 2.0 * w)) - 0.5);
    q *= 3.7;
  }
  return s;
}
/* Softness to a row of the light table. Fixed ones are worked out beforehand. */
float rowOf(float s) {
  float v = clamp(log(max(s, ${f(DIGITS_LIGHT.least)}) / ${f(DIGITS_LIGHT.least)}) / ${f(Math.log(DIGITS_LIGHT.most / DIGITS_LIGHT.least))}, 0.0, 1.0);
  return (v * ${f(DIGITS_LIGHT.rows - 1)} + 0.5) / ${f(DIGITS_LIGHT.rows)};
}
/* What a surface sees at angle a round the shaft: the box, and the rest of the studio. */
vec2 seen(float a, float at) { return textureLod(lights, vec2((a - key.x) * 0.15915494 + 0.5, at), 0.0).rg; }
float shine(float a, float at) { vec2 l = seen(a, at); return l.x * key.y + l.y + pale * 0.16; }
/* Every lamp has an end. */
float pool(float x) { float d = (x - key.z) / key.w; return mix(1.0 / (1.0 + d * d), 1.0, pale * 0.6); }
/* Light on something matt. */
float lamp(float a) { return max(0.0, cos(a - 0.55 - key.x)) * 0.8 * power + 0.03 + 0.25 * pale; }

/* Share of the stretch a..b (in faces) taken by the channels at the whole numbers. */
float cutSum(float u, float w) { float k = floor(u + 0.5); return k * 2.0 * w + clamp(u - k + w, 0.0, 2.0 * w); }

float sumAt(vec2 p) {
  float turn = floor(p.y / strip.y);
  p.y -= turn * strip.y;
  p.x = clamp(p.x - 0.5, 0.0, strip.x - 1.001);
  ivec2 i = ivec2(p);
  vec2 w = p - vec2(i);
  int x1 = min(i.x + 1, int(strip.x) - 1), y1 = min(i.y + 1, int(strip.y));
  float a = mix(texelFetch(sumMap, i, 0).r, texelFetch(sumMap, ivec2(x1, i.y), 0).r, w.x);
  float b = mix(texelFetch(sumMap, ivec2(i.x, y1), 0).r, texelFetch(sumMap, ivec2(x1, y1), 0).r, w.x);
  float whole = turn == 0.0 ? 0.0 : texelFetch(sumMap, ivec2(i.x, int(strip.y)), 0).r;
  return mix(a, b, w.y) + turn * whole;
}
float edgeAt(float lx, float u) { return textureLod(edgeMap, vec2(lx, fract(u / ${f(DIGITS_FACES)})), 0.0).r; }

/* The band of eleven faces. */
vec3 faceShade(vec3 ro, vec3 rd, vec4 w, vec3 at, float phi, float view, float px, float x0) {
  float gone = w.z;
  float u = w.y + 0.5 - phi / STEP;
  float cell = floor(u), c = 0.0, l = 0.0, t = 0.0;
  vec2 q = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    c = (w.y - cell) * STEP;
    vec2 n = vec2(sin(c), cos(c));
    t = (FLAT - dot(ro.yz, n)) / min(dot(rd.yz, n), -0.02);
    q = ro.yz + rd.yz * t;
    l = q.x * n.y - q.y * n.x;
    cell += l > HALF ? -1.0 : l < -HALF ? 1.0 : 0.0;
  }
  c = (w.y - cell) * STEP;
  l = clamp(l, -HALF, HALF);
  float v = 0.5 - l / (2.0 * HALF);
  u = cell + v;
  // Turning fast, the edges blur into a cylinder.
  float round1 = smoothstep(0.25, 1.1, gone);
  float an = mix(c + l * 0.34, phi, round1);
  float facing = max(cos(an - view), 0.12);
  float tall = px / facing;                            // the pixel on the face
  float x = ro.x + rd.x * t, lx = (x - x0) / FACE;
  float run = tall / (2.0 * HALF) + gone;              // faces under this pixel while the shutter was open

  // Steel
  float seed = x0 * 7.31;
  float marks = turned(x + seed, px) * smoothstep(0.1, 0.5, facing);
  float still = 1.0 - smoothstep(0.02, 0.3, gone);
  float wear = soft21(vec2((x + seed) * 7.0, u * 1.7 + seed)) - 0.5;
  float rough = 0.10 + 0.05 * wear * still + min(gone, 1.0) * STEP * 1.6;
  rough = rowOf(rough);
  float ar = 2.0 * an - view + (marks * 0.10 + wear * 0.05) * still;
  float bright = shine(ar, rough) * 0.72 + shine(ar, ${row(0.75)}) * 0.28;
  bright *= 1.0 + marks * 0.30;
  float fres = pow(1.0 - facing, 5.0);
  vec3 tint = max(metal, vec3(0.05)) + (1.0 - metal) * fres * 0.7;
  vec3 col = tint * bright;
  // Chamfers beside the band, one towards each neighbour.
  float side = min(x - x0, x0 + FACE - x);
  float lip = clamp((BEVEL - side) / px + 0.5, 0.0, 1.0);
  if (lip > 0.0) col = mix(col, tint * (shine(ar, ${row(0.6)}) * (x - x0 < 0.2 ? 0.45 : 1.25)), lip);

  // Figures: cut with a tapered tool, floor filled with black.
  float ink = 0.0;
  if (gone < 0.012) {
    float sd = edgeAt(lx, u);
    float wide = mix(px, tall, 0.5) + gone * 2.0 * HALF;
    ink = clamp(0.5 - sd / wide, 0.0, 1.0);
    if (ink > 0.0) {
      float wall = 0.0105;
      float floor1 = clamp(0.5 - (sd + wall) / wide, 0.0, 1.0);
      vec3 paint = inkTint * lamp(an) + 0.012 * bright;
      vec3 cut = paint;
      if (floor1 < 1.0) {
        vec2 g = vec2(edgeAt(lx + 0.012 / FACE, u) - edgeAt(lx - 0.012 / FACE, u), edgeAt(lx, u - 0.021) - edgeAt(lx, u + 0.021));
        g /= max(length(g), 0.004);
        // The wall leans towards the inside of the stroke.
        float aw = 2.0 * (an - g.y * 0.62) - view;
        cut = tint * (shine(aw, ${row(0.35)}) * 0.9 + 0.015) * (0.75 - 0.35 * g.x);
      }
      col = mix(col, mix(cut, paint, floor1), ink);
    }
  }
  if (gone >= 0.012) {
    float from = u - run * 0.5, to = u + run * 0.5;
    float cells = strip.y / ${f(DIGITS_FACES)};
    ink = clamp((sumAt(vec2(lx * strip.x, to * cells)) - sumAt(vec2(lx * strip.x, from * cells))) / run, 0.0, 1.0);
    col = mix(col, inkTint * lamp(an) + 0.012 * bright, ink);
  }

  // The channel between two faces.
  float wd = CUT / (2.0 * HALF);
  float cut = clamp((cutSum(u + run * 0.5, wd) - cutSum(u - run * 0.5, wd)) / run, 0.0, 1.0);
  if (cut > 0.002) {
    float d = v > 0.5 ? (1.0 - v) : -v;                // faces from the edge: above it positive
    float s = clamp(d / wd, -1.0, 1.0);
    float ac = mix(phi - s * 1.05, phi, smoothstep(0.03, 0.2, gone));
    float hollow = 0.16 + 0.75 * s * s;
    vec3 groove = tint * shine(2.0 * ac - view, rowOf(0.30 + min(gone, 1.0))) * hollow;
    col = mix(col, groove, cut);
  }
  return col;
}

/* The milled collar: straight teeth, in step with the faces. */
vec3 collarShade(vec4 w, float phi, float view, float px, float x) {
  float gone = w.z, u = w.y + 0.5 - phi / STEP;
  float facing = max(cos(phi - view), 0.15), run = px / facing / STEP + gone;
  float lum = 0.0;
  if (teeth < 0.5) {
    lum = shine(2.0 * phi - view + turned(x * 1.7 + 5.0, px) * 0.12, ${row(0.16)});
  } else {
    float wide = min(run * teeth, 1.0);
    for (int i = 0; i < 3; i++) {
      float ph = u * teeth + (float(i) - 1.0) * wide * 0.36;
      float s = sin(ph * 2.0 * PI), k = cos(ph * 2.0 * PI);
      float a = phi + s * 0.52;
      lum += shine(2.0 * a - view, ${row(0.22)}) * (0.62 + 0.38 * k) / 3.0;
    }
  }
  float wd = CUT / (2.0 * HALF);
  float cut = clamp((cutSum(u + run * 0.5, wd) - cutSum(u - run * 0.5, wd)) / run, 0.0, 1.0);
  float d = fract(u + 0.5) - 0.5, s = clamp(-d / wd, -1.0, 1.0);
  lum = mix(lum * 0.86, shine(2.0 * (phi - s * 1.0) - view, ${row(0.4)}) * (0.12 + 0.6 * s * s), cut);
  return max(metal, vec3(0.05)) * lum;
}

void main() {
  vec2 q = ((gl_FragCoord.xy + jitter) * 2.0 - res) / res.y;
  vec3 ro = eye;
  vec3 fw = view3[2];
  vec3 rd = normalize(view3 * vec3(q, fov));
  float cone = 2.0 / res.y / fov;
  float slide = jog;

  // Which shaft? One pixel can only ever see one of them.
  float yMid = ro.y + rd.y * (0.9 - ro.z) / rd.z;
  int r = lines > 1.5 && abs(yMid - rows[1].x) < abs(yMid - rows[0].x) ? 1 : 0;
  vec4 row = rows[r];
  vec3 rl = vec3(ro.x, ro.y - row.x, ro.z);
  float view = atan(-rd.y, -rd.z);

  float tp = (plateZ - ro.z) / rd.z;
  vec3 pp = rl + rd * tp;
  float pxp = tp * cone;
  // The slot in the plate, with small round corners.
  vec2 mid = vec2((row.y + row.z) * 0.5, 0.0), size = vec2((row.z - row.y) * 0.5 + 0.105, slot);
  vec2 e = abs(pp.xy - mid) - size + 0.05;
  float hole = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - 0.05;

  vec3 col = vec3(0.0);
  float t = tp, seenAny = 1.0;

  /* ---- the plate ---- */
  float plate = clamp(0.5 + hole / pxp, 0.0, 1.0);
  if (plate > 0.0) {
    float below = -pp.y - slot;                        // how far under the slot
    float grain = pxp < 0.004 ? (soft21(pp.xy * 330.0) - 0.5) * 0.6 * (1.0 - smoothstep(0.0012, 0.004, pxp)) : 0.0;
    float fall = pool(pp.x);
    float side = smoothstep(size.x + 0.5, size.x, abs(pp.x - mid.x));
    float dim = 1.0 - 0.55 * exp(-max(hole, 0.0) * 9.0) * mix(0.35, 1.0, smoothstep(-0.1, 0.1, below)) * side;
    float sheen = seen(-view + grain * 0.5, ${row(1.25)}).x * key.y * 0.034 * (1.0 - pale) * exp(-abs(pp.y + 0.2) * 0.35);
    col = (ground * (lamp(0.0) * 1.35 + pale * 0.25) * (1.0 + grain * 0.35) + sheen * (1.0 + grain)) * mix(fall, 1.0, 0.25) * dim;
    // The bolt runs a little above the plate and throws its shade on it.
    float under = smoothstep(0.07, 0.01, abs(pp.y + HALF * RODAT + 0.055)) * clamp((bolts[r].x - pp.x) / 0.06 + 0.5, 0.0, 1.0) * step(pp.x, mid.x);
    col *= 1.0 - 0.75 * under;
    // Chamfer of the slot.
    float ch = clamp((0.016 - abs(hole - 0.008)) / pxp, 0.0, 1.0) * step(-0.004, hole);
    if (ch > 0.0) {
    vec2 out2 = e.x > e.y ? vec2(sign(pp.x - mid.x), 0.0) : vec2(0.0, sign(pp.y));
    float ac = -out2.y * 0.8;
    float edge = shine(2.0 * ac - view, ${row(0.7)}) * mix(0.35, 0.12, abs(out2.x)) * fall;
    col = mix(col, ground * lamp(ac) + vec3(edge) * mix(0.35, 0.8, pale), ch);
    }
    // The rail and what runs in it: the place where the next figure goes.
    vec2 c = vec2(pp.x - caret.x, pp.y + row.x - caret.y);
    float rail = abs(pp.y + slot + 0.105) - 0.007;
    float along = abs(pp.x - mid.x) - size.x + 0.105;
    col *= 1.0 - 0.8 * clamp(0.5 - max(rail, along) / pxp, 0.0, 1.0);
    if (caret.z > 0.0 && abs(c.x) < caret.z + 0.1 && abs(c.y) < 0.1) {
      vec2 k = abs(c) - vec2(caret.z, 0.027);
      float d = max(k.x, k.y);
      float drop = max(abs(c.x) - caret.z, abs(c.y + 0.022) - 0.030);
      col *= 1.0 - 0.7 * smoothstep(0.03, -0.01, drop);
      float on = clamp(0.5 - d / pxp, 0.0, 1.0);
      float rim = smoothstep(0.010, 0.0, abs(c.y - 0.022));
      vec3 dark = metal * 0.05 * (0.6 + 0.8 * rim);
      vec3 red = accent * (lamp(0.25) * 1.05 + 0.12) * (0.92 + 0.5 * rim) + 0.05 * rim;
      col = mix(col, mix(dark, red, caret.w) * mix(fall, 1.0, 0.7), on);
    }
  }
  seenAny = clearGround > 0.5 ? 1.0 - plate : 1.0;
  if (clearGround > 0.5) {
    vec2 k = abs(vec2(pp.x - caret.x, pp.y + row.x - caret.y)) - vec2(caret.z, 0.027);
    seenAny = max(seenAny, clamp(0.5 - max(k.x, k.y) / pxp, 0.0, 1.0) * step(0.001, caret.z));
  }

  /* ---- the wheels ---- */
  float A = dot(rd.yz, rd.yz), B = dot(rl.yz, rd.yz), H = B * B - A * (dot(rl.yz, rl.yz) - 1.0);
  if (H > 0.0) {
    float tw = (-B - sqrt(H)) / A;
    vec3 p = rl + rd * tw;
    float x = p.x - slide;
    vec3 local = vec3(rl.x - slide, rl.y, rl.z);
    float px = tw * cone;
    float pitch = FACE + SEAM + COLLAR + GAP;
    float first = row.y;
    float n = floor((row.z - row.y + GAP) / pitch + 0.5);
    float i = clamp(floor((x - first + GAP * 0.5) / pitch), 0.0, n - 1.0);
    vec4 w = wheels[int(row.w + i + 0.5)];
    float x0 = w.x, xc = x0 + FACE + SEAM, x1 = xc + COLLAR;
    float phi = atan(p.y, p.z);
    vec3 skin = vec3(0.0);
    bool open1 = tw < tp || hole < pxp;                // in front of the plate, or in its slot
    float tHit = tw;
    // Strips along the shaft, each by the share of the pixel it covers.
    vec4 cov = clamp((x - vec4(x0, x0 + FACE, xc, x1)) / px + 0.5, 0.0, 1.0);
    float cFace = cov.x - cov.y, cSeam = cov.y - cov.z, cCollar = cov.z - cov.w, cOpen = 1.0 - cov.x + cov.w;
    if (cFace > 0.003) skin += faceShade(local, rd, w, p, phi, view, px, x0) * cFace;
    if (cSeam > 0.003) skin += metal * 0.02 * cSeam;
    if (cCollar > 0.003) {
      vec3 cl = collarShade(w, phi, view, px, x);
      float side = min(x - xc, x1 - x);
      cl = mix(cl, metal * shine(2.0 * phi - view, ${row(0.7)}) * 1.1, clamp((BEVEL - side) / px + 0.5, 0.0, 1.0) * 0.7);
      skin += cl * cCollar;
    }
    float covered = 1.0;
    if (cOpen > 0.003) {
      // Down the gap: the flank of a wheel, or the shaft.
      vec3 deep = vec3(0.0);
      float wall = x < x0 ? (rd.x > 0.0 ? x0 : x0 - GAP) : (rd.x > 0.0 ? x1 + GAP : x1);
      bool past = (x < x0 && rd.x < 0.0 && i < 0.5) || (x > x1 && rd.x > 0.0 && i > n - 1.5);
      float ts = abs(rd.x) < 1e-4 || past ? 1e3 : (wall - x) / rd.x;
      vec3 h = p + rd * ts;
      float rr = length(h.yz);
      float Hs = B * B - A * (dot(rl.yz, rl.yz) - 0.36);
      float tsh = Hs > 0.0 ? (-B - sqrt(Hs)) / A - tw : 1e3;
      if (ts < tsh && rr < 1.0) {
        float a = atan(h.y, h.z);
        // A faced flank opens the light into a fan.
        float fan = shine(2.0 * a + 0.6, ${row(0.8)}) * (0.75 + 0.25 * turned(rr * 1.3, px));
        deep = metal * fan * 0.30 * exp(-(1.0 - rr) * 9.0) * smoothstep(plateZ - 0.45, plateZ + 0.05, h.z);
        tHit = tw + ts;
      } else if (tsh < 1e2) {
        vec3 s = p + rd * tsh;
        float a = atan(s.y, s.z);
        deep = metal * shine(2.0 * a - view, ${row(0.3)}) * 0.045;
        tHit = tw + tsh;
        if (hole > 0.0) covered = 1.0 - cOpen;
      } else if (hole > 0.0) covered = 1.0 - cOpen;
      bool beyond = x < first - 0.105 || x > row.z + 0.105;
      if (tHit > tp && hole > 0.0) covered = 1.0 - cOpen;
      if (beyond && !(ts < tsh && rr < 1.0 && tHit < tp)) covered = 1.0 - cOpen;
      skin += deep * cOpen;
    }
    // The lip of the plate keeps the box off the top of the wheels; at the foot it is a crease.
    float yy = p.y;
    float shade = mix(1.0, smoothstep(slot + 0.02, slot - 0.15, yy), 0.85) * mix(1.0, smoothstep(-slot - 0.01, -slot + 0.10, yy), 0.7);
    skin *= shade * mix(pool(p.x), 1.0, 0.0) * power;

    /* the bolt, in the channel under the figures */
    float rod = 0.0, tb = 1e3;
    if (abs(p.y + HALF * RODAT) < 0.13) {
    vec2 rc = vec2(-HALF, FLAT) * RODAT;
      float tip = bolts[r].x, went = abs(bolts[r].y);    // a fast tip fades over the way it went
    vec2 dir = rd.yz / sqrt(A);
    vec2 to = rc - rl.yz;
    float off = to.x * dir.y - to.y * dir.x;           // how far the ray passes from its middle
    tb = dot(to, dir) / sqrt(A);
    float xb = rl.x + rd.x * tb;
    // Its shade on the steel under it.
    float under = clamp((tip - p.x) / (0.05 + went) + 0.5, 0.0, 1.0);
    skin *= 1.0 - 0.6 * under * smoothstep(0.075, 0.0, abs(p.y - rc.x + 0.022));
    float thick = ROD * mix(clamp((tip - xb) / 0.045 + 0.35, 0.35, 1.0), 1.0, smoothstep(0.02, 0.12, went));
    rod = clamp(0.5 + (thick - abs(off)) / px, 0.0, 1.0) * clamp((tip - xb) / max(px, went) + 0.5, 0.0, 1.0);
    if (rod > 0.0) {
      float s = clamp(off / thick, -1.0, 1.0);
      float a = view - asin(s) * -1.0;
      vec3 red = accent * (lamp(a) * 0.95 + 0.10) + 0.10 * shine(2.0 * a - view, ${row(0.05)});
      red = mix(red, metal * shine(2.0 * a - view - 0.4, ${row(0.3)}), clamp((xb - tip + 0.042) / px + 0.5, 0.0, 1.0) * smoothstep(0.12, 0.02, went));
      skin = mix(skin, red * mix(pool(p.x), 1.0, 0.45) * power, rod);
      covered = max(covered, rod);
      tHit = mix(tHit, tb, rod);
    }
    }

    /* the ball that finds the channel, on its leaf spring */
    float bx = (xc + x1) * 0.5;
    if (abs(x - bx) < 0.09 && p.y > 0.12) {
      float ab = STEP * 0.5, rb = RIM + 0.012 + w.w;
      vec3 bc = vec3(bx, sin(ab) * rb, cos(ab) * rb);
      float sh = length((vec3(x, p.y + 0.030, p.z) - bc) * vec3(1.0, 1.0, 0.4));
      skin *= 1.0 - 0.75 * smoothstep(BALL * 1.7, BALL * 0.5, sh);
      // Leaf: a flat strip from under the lip down to the ball.
      vec3 leafFrom = vec3(bx, slot + 0.03, plateZ + 0.075);
      vec2 ld = leafFrom.yz - bc.yz;
      float ll = length(ld);
      ld /= ll;
      vec2 ln = vec2(-ld.y, ld.x);
      ln *= sign(ln.y);
      vec2 lo = bc.yz + ln * BALL * 0.55;
      float tl = dot(lo - local.yz, ln) / dot(rd.yz, ln);
      vec3 lh = local + rd * tl;
      float la = dot(lh.yz - lo, ld);
      float leaf = clamp(0.5 + (0.019 - abs(lh.x - bx)) / px, 0.0, 1.0) * clamp(0.5 + la / px, 0.0, 1.0) * step(la, ll);
      vec3 oc = local - bc;
      float b = dot(oc, rd), cc = dot(oc, oc);
      float miss = sqrt(max(cc - b * b, 0.0));
      float ball = clamp(0.5 + (BALL - miss) / px, 0.0, 1.0);
      if (ball > 0.0) {
        float tt = -b - sqrt(max(BALL * BALL - cc + b * b, 0.0));
        vec3 bn = normalize(oc + rd * tt);
        vec3 br = reflect(rd, bn);
        float ba = atan(br.y, br.z);
        vec3 bcol = vec3(0.86) * shine(ba, ${row(0.1)}) * smoothstep(1.0, 0.55, abs(br.x)) + 0.01;
        skin = mix(skin, bcol * pool(p.x) * power, ball);
        covered = max(covered, ball);
      }
      if (leaf > 0.0) {
        float a = atan(ln.x, ln.y);
        float lit = shine(2.0 * a - view, ${row(0.25)}) * (0.10 + 0.5 * smoothstep(0.012, 0.018, abs(lh.x - bx))) + 0.004;
        skin = mix(skin, metal * lit * mix(1.0, 0.2, smoothstep(ll - 0.08, ll, la)) * pool(p.x) * power, leaf);
        covered = max(covered, leaf);
      }
    }
    if (open1) {
      float front = tHit < tp ? 1.0 : 1.0 - plate;
      covered = max(covered * front, rod * step(tb, tp)); // the bolt runs above the plate
      col = mix(col, skin, covered);
      seenAny = max(seenAny, covered);
      if (covered > 0.5) t = tHit;
    } else if (rod > 0.0 && tb < tp) {
      col = mix(col, skin, rod * step(r > 0 ? row.y - 0.105 : -99.0, rl.x + rd.x * tb));
    }
  }

  // Circle of confusion of a real lens, as a share of the picture's height.
  float z = max(t * dot(rd, fw), 0.01);
  float blur = lens * abs(z - focus) / z * fov / (4.0 * focus);
  o = vec4(min(col, vec3(16.0)) * seenAny, seenAny < 0.02 ? 1.0 : min(blur / ${DIGITS_BOKEH.toFixed(3)}, 1.0) * 0.4);
  if (lens <= 0.0) o.a = seenAny;
}`;

/**
 * The camera: each pixel gathers over its own circle of confusion and along the way it travelled while the shutter
 * was open, then highlights roll off. The whole scene lies close to one plane, so two views of that plane give the way.
 */
export const digitsLens = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 o;
uniform sampler2D scene;
uniform vec2 res;
uniform float taps, most, shift, sharp, last, fov;    // most: samples along the fastest way; sharp: no lens, alpha is coverage
uniform vec3 eye, eye0, eye1;
uniform mat3 view, view0, view1;           // right, up, forward: now, and at both ends of the exposure
uniform vec4 band;                        // height of the shafts, half the slot, how far the row slid
${glslKit}
const float MAXR = ${DIGITS_BOKEH.toFixed(3)};
vec2 sees(vec3 e, mat3 m, vec3 p) { vec3 d = (p - e) * m; return d.xy / d.z * fov; }
void main() {
  vec4 c = textureLod(scene, uv, 0.0);
  vec3 sum = c.rgb;
  float there = sharp > 0.5 ? c.a : c.a > 0.7 ? 0.0 : 1.0;
  float mine = sharp > 0.5 || c.a > 0.7 ? 0.0 : c.a / 0.4 * MAXR * res.y;
  vec2 q = (gl_FragCoord.xy * 2.0 - res) / res.y;
  vec3 d = view * vec3(q, fov);
  vec3 p = eye + d * (0.93 - eye.z) / d.z;
  float on = step(min(abs(p.y - band.x), abs(p.y - band.y)), band.z);
  vec3 slid = vec3(band.w * 0.5 * on, 0.0, 0.0);
  vec2 way = (sees(eye1, view1, p + slid) - sees(eye0, view0, p - slid)) * res.y * 0.5;
  float far = length(way);
  if (max(mine, far) > (most > 30.0 ? 0.8 : 1.2)) {
    float n = floor(max(min(taps, mine * mine + 4.0), min(far * 0.45 + 2.0, most)));
    float dice = fract(52.9829189 * fract(dot(gl_FragCoord.xy + shift * 57.0, vec2(0.06711056, 0.00583715))));
    float spin = dice * 6.2831853;
    float level = max(0.0, log2(max(mine * 2.0 / sqrt(n), far / n)));
    vec4 all = vec4(0.0);
    float weight = 0.0;
    for (int i = 0; i < 40; i++) {
      float k = float(i);
      if (k >= n) break;
      float r = sqrt((k + 0.5) / n) * mine, a = k * 2.3999632 + spin;
      float along = (k + dice) / n - 0.5;
      vec4 s = textureLod(scene, uv + (vec2(cos(a), sin(a)) * r + way * along) / res, level);
      float w = sharp > 0.5 ? 1.0 : 0.12 + smoothstep(r * 0.35, r * 0.75, s.a / 0.4 * MAXR * res.y + 0.01);
      all += vec4(s.rgb, sharp > 0.5 ? s.a : s.a > 0.7 ? 0.0 : 1.0) * w;
      weight += w;
    }
    sum = all.rgb / weight;
    there = all.a / weight;
  }
  float m = max(max(sum.r, sum.g), max(sum.b, 1e-4));
  float k = m < 0.70 ? m : 0.70 + 0.28 * (1.0 - exp(-(m - 0.70) / 0.42));
  sum *= k / m;
  // Straight to the screen when there is a single exposure.
  if (last > 0.5) sum = (toSrgb(sum / max(there, 0.001)) + dither(gl_FragCoord.xy)) * there;
  o = vec4(sum, there);
}`;
