import { glslKit } from '../../core';

/** Moments of the open shutter a frame may be made of. */
export const HALFTONE_MOMENTS = 8;

/** The picture as it is, for the moments when nothing is happening to it. */
export const halftoneRestFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D pic;
out vec4 o;
void main() { o = vec4(textureLod(pic, vec2(uv.x, 1.0 - uv.y), 0.0).rgb, 1.0); }`;

/**
 * Colour separation: how much of each ink the neighbourhood of a dot needs. Everything grey goes into the
 * black plate, so a black-and-white picture prints in one ink. The square root is the light that gets lost
 * between the dots: on paper a 50 % dot looks darker than half.
 */
export const halftoneSplitFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D pic;
uniform vec2 reach;
uniform float lod, single;
out vec4 o;
${glslKit}
void main() {
  vec3 sum = vec3(0.0);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
    vec2 at = uv + (vec2(float(x), float(y)) - 1.5) * reach;   // the sheet of inks reads from the top, like the picture
    sum += toLinear(textureLod(pic, at, lod).rgb);
  }
  vec3 c = sqrt(clamp(sum / 16.0, 0.0, 1.0));
  if (single > 0.5) c = vec3(sqrt(dot(c * c, vec3(0.2126, 0.7152, 0.0722))));
  float white = max(c.r, max(c.g, c.b));
  o = vec4(white > 0.004 ? 1.0 - c / white : vec3(0.0), 1.0 - white);
}`;

/** Paper: height and slope of the fibres, and how unevenly ink sinks into them. Baked once, repeats. */
export const halftonePaperFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D felt;
uniform float texel;
out vec4 o;
float h(vec2 p) { return textureLod(felt, p, 1.0).r * 0.3 + textureLod(felt, p, 2.2).r * 0.4 + textureLod(felt, p, 4.0).r * 0.5 - 0.1; }
void main() {
  float l = h(uv - vec2(texel, 0.0)), r = h(uv + vec2(texel, 0.0)), d = h(uv - vec2(0.0, texel)), u = h(uv + vec2(0.0, texel));
  o = vec4(clamp(vec2(r - l, u - d) * 1.6 + 0.5, 0.0, 1.0), h(uv), textureLod(felt, uv, 5.0).r);
}`;

/** One dot of a screen: shared by the dive and by the two films of the way back. */
const halftoneDot = `
const vec3 CYAN = vec3(0.0, 0.42, 0.74), MAGENTA = vec3(0.79, 0.0, 0.22), YELLOW = vec3(1.0, 0.78, 0.0);
// Three shapes, three programs: middle() is the middle of the dot a place belongs to, in cells; sizeOf() half
// the size of a dot that covers this much of its cell; reachOf() how far out a place lies, and which way out is.
#if SHAPE == 0
vec2 middle(vec2 c) { return floor(c + 0.5); }
float sizeOf(float a) {
  // Beyond 78 % round dots run into each other.
  float over = clamp((a - 0.7854) / 0.2146, 0.0, 1.0);
  return sqrt(min(a, 0.7854) / 3.14159265) + 0.2071 * over * over * (1.0 - 0.18 * (1.0 - over));
}
float reachOf(vec2 e, out vec2 dir) { float l = length(e); dir = l < 1e-4 ? vec2(1.0, 0.0) : e / l; return l; }
#elif SHAPE == 1
vec2 middle(vec2 c) { return floor(c + 0.5); }
float sizeOf(float a) { return 0.5 * sqrt(a); }
float reachOf(vec2 e, out vec2 dir) {
  // A square with the corners a press leaves: a little round.
  vec2 q = abs(e), q2 = q * q, q4 = q2 * q2;
  float l = pow(dot(q4, q4) + 1e-12, 0.125);
  vec2 k = q / l, k2 = k * k;
  dir = normalize(k2 * k2 * k2 * k * vec2(e.x < 0.0 ? -1.0 : 1.0, e.y < 0.0 ? -1.0 : 1.0) + vec2(1e-6, 0.0));
  return l;
}
#else
vec2 middle(vec2 c) { return vec2(floor(c.x + 0.5), c.y); }
float sizeOf(float a) { return 0.5 * a; }
float reachOf(vec2 e, out vec2 dir) { dir = vec2(e.x < 0.0 ? -1.0 : 1.0, 0.0); return abs(e.x); }
#endif
/**
 * How much of a pixel the dot covers, seen sharply: 'blur' is the half width of the edge in cells.
 */
float cover(float inside, float size, float blur) {
  float c = smoothstep(-blur, blur, inside);
#if SHAPE != 2
  c *= size * size / (size * size + 0.16 * blur * blur + 1e-6);
#endif
  return c;
}
/**
 * The same screen once pixel, lens and shutter together are about as wide as a dot. Then the pattern is no more
 * than its two lowest waves, and each fades by itself: across the way the camera goes first. What is left when
 * both are gone is the average, a little darker than it measures, because light gets lost between small dots.
 */
float haze(vec2 c, float a, vec2 spread) {
  vec2 left = exp(-19.7 * spread);
#if SHAPE == 2
  float w = 2.5 * a * (1.0 - a) * cos(6.2831853 * c.x) * left.x;
  float seen = left.x;
#else
  vec2 k = cos(6.2831853 * c) * left;
  float w = 1.6 * a * (1.0 - a) * (k.x + k.y);
  float seen = max(left.x, left.y);
#endif
  return clamp(mix(1.0 - (1.0 - a) * (1.0 - a), a, seen) + w, 0.0, 1.0);
}
/** Which of the two to believe. */
float vague(vec2 spread) { return smoothstep(0.012, 0.045, max(spread.x, spread.y)); }
`;

export const halftoneDiveFrag = (shape: number) => `#version 300 es
#define SHAPE ${shape}
precision highp float;
precision highp int;
#define MOMENTS ${HALFTONE_MOMENTS}
in vec2 uv;
uniform sampler2D picA, picB, sepA, sepB, felt;
uniform int moments;
uniform mat3 lens[MOMENTS];     // stage pixel to paper, seen by the tilted camera
uniform vec4 where[MOMENTS];    // where the dot is on the stage, print, closeness
uniform vec4 world[MOMENTS];    // which picture, pitch, size of the red dot, how much the cells near it are evened out
uniform vec4 going[MOMENTS];    // travel in scale and turn during one moment, turn of the paper texture
uniform vec4 plane[MOMENTS];    // facing of the paper, age of the ripple
uniform vec2 stage, spot;       // in CSS pixels
uniform float pixel, angle, pitch0, focus, gloss, rough, single;
uniform vec3 core, paper;
out vec4 o;
${glslKit}
${halftoneDot}
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
vec4 inksAt(bool second, vec2 q) { vec2 at = (spot + q) / stage; return second ? textureLod(sepB, at, 0.0) : textureLod(sepA, at, 0.0); }
float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

/** Variance of everything that smears the screen, along its two axes, in cells. */
vec2 spreadOf(mat2 r, vec2 jx, vec2 jy, vec2 way, float soft, float pitch) {
  vec2 a = r * jx, b = r * jy, w = r * way;
  return ((a * a + b * b + w * w) / 12.0 + soft * soft * 0.25) / (pitch * pitch);
}
/** One ink of the screen at a place on the paper. */
float plate(vec2 q, float ang, float pitch, vec2 shift, int channel, bool second, vec2 jx, vec2 jy, vec2 way, float soft, float rag, vec4 here) {
  mat2 r = turn(-ang);
  vec2 c = r * q / pitch + shift;
  vec2 m = middle(c);
  vec4 there = inksAt(second, (m - shift) * pitch * r);
  float a = channel == 0 ? there.x : channel == 1 ? there.y : there.z;
  float mean = channel == 0 ? here.x : channel == 1 ? here.y : here.z;
  if (a < 0.012 && mean < 0.012) return 0.0;
  vec2 dir;
  float size = sizeOf(a);
  float d = size - reachOf(c - m, dir) + rag;
  vec2 g = dir * r / pitch;
  float blur = 0.75 * length(vec3(dot(jx, g), dot(jy, g), dot(way, g))) + soft / pitch;
  vec2 spread = spreadOf(r, jx, jy, way, soft, pitch);
  return mix(cover(d, size, blur), haze(c, mean, spread), vague(spread));
}

void main() {
  vec2 px = vec2(uv.x, 1.0 - uv.y) * stage;
  vec3 sum = vec3(0.0);
  float n = float(moments);
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  for (int i = 0; i < MOMENTS && i < moments; i++) {
    vec4 W = where[i], K = world[i], G = going[i], F = plane[i];
    vec2 p = px - W.xy;
    vec3 h = lens[i] * vec3(p, 1.0);
    vec2 q = h.xy / h.z;
    vec2 jx = (lens[i][0].xy - q * lens[i][0].z) / h.z, jy = (lens[i][1].xy - q * lens[i][1].z) / h.z;
    float scale = 1.0 / max(1e-6, sqrt(abs(jx.x * jy.y - jx.y * jy.x)));   // stage pixels per paper unit here
    bool second = K.x > 0.5;
    float print = W.z, near = W.w;

    vec2 at = (spot + q) / stage;
    vec3 photo = vec3(0.0);
    if (print < 1.0) photo = toLinear(second ? textureLod(picB, at, 0.0).rgb : textureLod(picA, at, 0.0).rgb);
    if (print <= 0.0) { sum += photo; continue; }

    jx /= pixel;
    jy /= pixel;
    vec2 way = q * G.x + vec2(-q.y, q.x) * G.y;

    /* paper: the same felt twice, the finer one arrives when the coarser is magnified beyond its detail */
    mat2 lay = turn(G.z);
    // Between two moments the grain of the paper is scattered, so that it runs into streaks and not into steps.
    vec2 f = lay * (q + way * grain) / pitch0;
    float lod = log2(1024.0 / (5.0 * pitch0 * scale * pixel)) + 0.45 * log2(1.0 + length(way) * scale * pixel * 0.4);
    float deep = smoothstep(1.0, -2.6, log2(1024.0 / (5.0 * pitch0 * scale * pixel)));
    float close = near;
    vec4 big = close > 0.0 ? textureLod(felt, f / 5.0, max(lod, 0.0)) : vec4(0.5);

    /* the dots */
    float coc = focus * abs(1.0 - h.z) * stage.y * 0.62 * close;
    float soft = coc / scale + (1.0 - print) * 0.12 * K.y;
    float rag = ((big.z - 0.5) * 0.09 + (big.w - 0.5) * 0.24) * smoothstep(0.0, 0.5, close);
    vec4 here = inksAt(second, q);
    float even = K.w * exp(-dot(q, q) / (K.y * K.y * 14.0));

    mat2 r = turn(-angle);
    vec2 c = r * q / K.y;
    vec2 m = middle(c);
    bool red = max(abs(m.x), SHAPE == 2 ? 0.0 : abs(m.y)) < 0.5;
    // The red dot may be larger than its cell: it lies on top of its neighbours.
    vec2 dirR;
    float dR = K.z - reachOf(c, dirR) + rag;
    vec2 gR = dirR * r / K.y;
    float blurR = 0.75 * length(vec3(dot(jx, gR), dot(jy, gR), dot(way, gR))) + soft / K.y;
    float inkR = cover(dR, K.z, blurR);

    float d = -1.0, black = 0.0, wet = 0.0;
    vec2 g = gR;
    vec3 through = vec3(1.0);
    if (inkR < 0.996) {   // nothing shows through the red
      vec2 spread = spreadOf(r, jx, jy, way, soft, K.y);
      float far = vague(spread);
      if (!red) {
        float a = inksAt(second, m * K.y * r).w;
        a = mix(clamp(a, 0.035 * close, 0.94 + 0.06 * (1.0 - close)), 0.34 + 0.16 * rnd(m + 3.0), even);
        vec2 dir;
        float size = sizeOf(a);
        d = size - reachOf(c - m, dir) + rag;
        g = dir * r / K.y;
        float blur = 0.75 * length(vec3(dot(jx, g), dot(jy, g), dot(way, g))) + soft / K.y;
        black = cover(d, size, blur);
      }
      wet = black = mix(black, haze(c, mix(here.w, 0.42, even), spread), far);
      if (here.x + here.y + here.z > 0.02 && even < 0.99) {
        float cy = plate(q, angle - 0.5236, K.y, vec2(0.31, 0.17), 0, second, jx, jy, way, soft, rag, here);
        float mg = plate(q, angle + 0.5236, K.y, vec2(0.13, 0.43), 1, second, jx, jy, way, soft, rag, here);
        float yl = plate(q, angle - 0.7854, K.y, vec2(0.47, 0.29), 2, second, jx, jy, way, soft, rag, here);
        vec3 left = vec3(cy, mg, yl) * (1.0 - even);
        through = mix(vec3(1.0), CYAN, left.x) * mix(vec3(1.0), MAGENTA, left.y) * mix(vec3(1.0), YELLOW, left.z);
        wet = max(wet, max(left.x, max(left.y, left.z)) * 0.8);
      }
    }
    wet = max(wet, inkR);
    /* Ink is a film: it fills the fine felt and lies over the coarse one like water. */
    vec4 fine = vec4(0.5);
    if (deep > 0.0) fine = textureLod(felt, f.yx * 1.27 + 0.37, max(lod + 2.67, 0.0) + 2.6 * wet);
    vec2 slope = ((big.xy - 0.5) * (1.0 - 0.6 * deep) + (fine.yx - 0.5) * deep) * lay;
    float rise = (big.z - 0.5) * (1.0 - 0.5 * deep) + (fine.z - 0.5) * 0.6 * deep;
    /* it soaks in unevenly: fibres that stand up stay thin */
    float thin = smoothstep(0.10, 0.34, rise + (fine.w - 0.5) * 0.3) * close;
    vec3 K0 = single > 1.5 ? core : vec3(0.0032);
    // While the dots are small the paper between them stays in their shade; it clears as they come apart.
    float shade = mix(1.0 - here.w * (1.0 - even), 1.0, smoothstep(7.0, 30.0, K.y * scale));
    vec3 sheet = paper * shade * (1.0 + (big.w - 0.5) * 0.10 * close);
    vec3 albedo = sheet * through * mix(vec3(1.0), K0 + 0.05 * thin, black);
    vec3 pigment = core * (0.72 + 0.36 * smoothstep(-0.2, 0.25, rise)) + vec3(0.10, 0.03, 0.02) * thin;
    // ink is pushed to the rim of the dot when the plate lifts off
    float rim = exp(-pow(max(dR, 0.0) / 0.035, 2.0)) * close;
    pigment *= 1.0 - 0.28 * rim;
    albedo = mix(albedo, pigment, inkR);
        vec3 col = albedo;
    if (close > 0.0) {
    /* one lamp, low, from the upper left: fibres throw relief, the far corner falls into the dark */
    vec2 edge = -(gR / max(length(gR), 1e-6)) * rim * inkR - (g / max(length(g), 1e-6)) * exp(-pow(max(d, 0.0) / 0.05, 2.0)) * black * (1.0 - inkR);
    vec2 bump = slope * mix(1.15, 0.95, wet) * close + edge * 0.36 * close;
    float ring = length(p) / stage.y;
    float crest = ring - F.w * 1.5;
    float wave = F.w > 0.0 && F.w < 1.0 ? sin(crest * 46.0) * exp(-crest * crest * 34.0) * (1.0 - F.w) * (1.0 - F.w) : 0.0;
    vec3 N = normalize(vec3(-bump + (ring > 1e-4 ? p / (ring * stage.y) : vec2(0.0)) * wave * 0.10 * wet, 1.0));
    vec3 lamp = normalize(vec3(-0.80, -0.52, 0.46));
    float key = max(0.0, dot(N, lamp)) / lamp.z;
    float away = max(0.0, dot(p / stage, vec2(0.78, 0.62)) + 0.42);
    float fall = 0.97 / (1.0 + (1.3 + 2.4 * deep) * away * away);
    float light = mix(1.0, (0.24 + 0.76 * key) * fall, close);
    col = albedo * light;
    /* a long soft box, seen in the wet ink */
    vec3 Nc = normalize(vec3(N.xy + F.xy, N.z));
    vec3 view = normalize(vec3(p / (stage.y * 2.1), -1.0));
    vec3 R = reflect(view, Nc);
    vec2 b = turn(0.42) * (R.xy / max(R.z, 0.05) - vec2(-0.52, -0.50));
    float haze = 0.035 + 0.16 * (1.0 - gloss);
    float box = smoothstep(0.66 + haze, 0.66 - haze, abs(b.x)) * smoothstep(0.13 + haze, 0.13 - haze, abs(b.y)) * smoothstep(0.75, -0.7, b.x);
    float fres = 0.05 + 0.95 * pow(1.0 - max(0.0, dot(Nc, -view)), 5.0);
    col += vec3(1.0, 0.97, 0.94) * box * wet * gloss * close * (0.85 + 3.0 * fres) * (1.0 - 0.75 * thin);
    }

    // Coming up out of a picture the dots bite first; only then does the paper between them clear.
    float bite = max(wet, 0.0);
    sum += mix(photo, col, mix(smoothstep(0.45, 1.0, print), smoothstep(0.0, 0.6, print), bite));
  }
  vec3 c = toSrgb(sum / n);
  o = vec4(c + dither(gl_FragCoord.xy), 1.0);
}`;

/**
 * The way back happens on the spot. The dots of the picture turn out to be two films lying exactly on top of
 * each other; they turn against each other, the beat between them opens, and closes on the other picture.
 */
export const halftoneFilmsFrag = (shape: number) => `#version 300 es
#define SHAPE ${shape}
precision highp float;
precision highp int;
in vec2 uv;
uniform sampler2D picA, picB, sepA, sepB;
uniform vec2 stage, spot;
uniform float pixel, angle, pitch, print, slip, sweep, swap, single;
uniform vec3 core, paper;
out vec4 o;
${glslKit}
${halftoneDot}
mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
void main() {
  vec2 at = vec2(uv.x, 1.0 - uv.y);
  vec2 q = at * stage - spot;
  mat2 rb = turn(-(angle - slip * 0.35)), ra = turn(-(angle + slip * 0.65));
  vec2 cb = rb * q / pitch, ca = ra * q / pitch;
  vec2 mb = middle(cb), ma = middle(ca);
  /* where the films meet dot on dot, the new picture comes through first */
  vec2 beat = cos(6.2831853 * (ca - cb));
  float meet = SHAPE == 2 ? beat.x : 0.5 * (beat.x + beat.y);
  float gone = smoothstep(-0.25, 0.25, swap * 2.6 - 1.3 + meet * (1.0 - abs(swap * 2.0 - 1.0)) * 0.95);
  vec4 hereB = textureLod(sepB, at, 0.0), hereA = textureLod(sepA, at, 0.0);
  float mid = print * (1.0 - abs(swap * 2.0 - 1.0));
  float aB = mix(textureLod(sepB, (mb * pitch * rb + spot) / stage, 0.0).w, 0.30, 0.45 * mid) * (1.0 - gone);
  float aA = mix(textureLod(sepA, (ma * pitch * ra + spot) / stage, 0.0).w, 0.34, 0.45 * mid) * gone;
  // The film that is under way shows as a thin red edge before its picture arrives.
  float open = smoothstep(0.0, 0.05, abs(slip)) * (1.0 - swap);
  float far = length(q) * sweep / pitch;
  vec2 dir, dirA;
  float bite = smoothstep(0.0, 0.75, print);
  float edge = 0.75 / (pixel * pitch);
  float sB = sizeOf(aB) * bite, sA = sizeOf(max(aA, open * 0.16)) * bite;
  vec2 eb = cb - mb, ea = ca - ma;
  float lb = reachOf(eb, dir), la = reachOf(ea, dirA);
  float blurA = edge + abs(dot(normalize(vec2(-ca.y, ca.x) + 1e-5), dirA)) * far * 0.5;
  float kB = cover(sB - lb, sB, edge);
  float kA = cover(sA - la, sA, blurA);
  vec3 K0 = single > 1.5 ? core : vec3(0.0032);
  // Red is what is out of register: a dot turns black when it has come home to its place.
  float hot = smoothstep(0.187, 0.195, abs(slip) * length(ma));
  vec3 tint = mix(hereB.rgb, hereA.rgb, gone);
  vec3 wash = mix(vec3(1.0), CYAN, tint.x) * mix(vec3(1.0), MAGENTA, tint.y) * mix(vec3(1.0), YELLOW, tint.z);
  vec3 col = paper * wash;
  col = mix(col, mix(K0, single > 1.5 ? vec3(0.0032) : core, hot), kA);
  col = mix(col, K0, kB);
  vec3 photo = toLinear(swap < 0.5 ? textureLod(picB, at, 0.0).rgb : textureLod(picA, at, 0.0).rgb);
  o = vec4(toSrgb(mix(photo, col, max(max(kA, kB) * min(1.0, print * 6.0), smoothstep(0.35, 1.0, print)))) + dither(gl_FragCoord.xy) * min(1.0, print * 20.0), 1.0);
}`;
