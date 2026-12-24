import { glslKit } from '../../core';

/** Moments of the open shutter a frame may be made of. */
export const HALFTONE_MOMENTS = 8;
/** Looks at the picture along the way it goes in one of them. */
export const HALFTONE_LOOKS = 12;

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
/** How much of a pixel the dot covers, seen sharply: 'blur' is the half width of the edge in cells. */
float cover(float inside, float size, float blur) {
  float c = smoothstep(-blur, blur, inside);
#if SHAPE != 2
  c *= size * size / (size * size + 0.16 * blur * blur + 1e-6);
#endif
  return c;
}
`;

export const halftoneDiveFrag = (shape: number) => `#version 300 es
#define SHAPE ${shape}
precision highp float;
precision highp int;
#define MOMENTS ${HALFTONE_MOMENTS}
#define LOOKS ${HALFTONE_LOOKS}
in vec2 uv;
uniform sampler2D picA, picB, sepA, sepB, felt;
uniform int moments, looks;
uniform mat3 lens[MOMENTS + 1]; // stage pixel to paper, seen by the tilted camera: the borders of the moments
uniform vec2 home[MOMENTS + 1]; // where the dot is on the stage, at the same borders
uniform vec2 seen[MOMENTS];     // print, closeness
uniform vec4 world[MOMENTS];    // which picture, pitch, size of the red dot, how much the cells near it are evened out
uniform float lie[MOMENTS];     // turn of the paper texture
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

/*
 * The open shutter draws every place on the paper out into a short line. How much of that line is ink can be
 * worked out exactly: walk from cell to cell and add up the chords. Nothing is sampled, so nothing can be counted.
 */
/** A soft step, summed up to x. */
float ramp(float x, float b) { float y = clamp((x + b) / (2.0 * b), 0.0, 1.0); return x > b ? x : 2.0 * b * y * y * y * (1.0 - 0.5 * y); }
/** Where a line enters a dot and where it leaves: place and softness of either edge. 'full' is how dark it gets between them. */
vec4 chord(vec2 p, vec2 u, float size, float b, out float full) {
#if SHAPE == 0
  float mid = -dot(p, u), d2 = max(dot(p, p) - mid * mid, 0.0);
  float wide = sqrt(max((size + b) * (size + b) - d2, 0.0));
  float core = size > b ? sqrt(max((size - b) * (size - b) - d2, 0.0)) : 0.0;
  float h = 0.5 * (wide + core), s = max(0.5 * (wide - core), 1e-4);
  full = smoothstep(-b, b, size - sqrt(d2)) * size * size / (size * size + 0.16 * b * b + 1e-6);
  return vec4(mid - h, s, mid + h, s);
#else
  vec2 way = vec2(u.x < 0.0 ? -1.0 : 1.0, u.y < 0.0 ? -1.0 : 1.0), k = 1.0 / max(abs(u), vec2(1e-4)), at = -p * way * k;
  vec2 wide = (size + b) * k, core = (size - b) * k;
#if SHAPE == 1
  float o0 = max(at.x - wide.x, at.y - wide.y), o1 = min(at.x + wide.x, at.y + wide.y);
  float i0 = max(at.x - core.x, at.y - core.y), i1 = min(at.x + core.x, at.y + core.y);
#else
  float o0 = at.x - wide.x, o1 = at.x + wide.x, i0 = at.x - core.x, i1 = at.x + core.x;
#endif
  if (o1 <= o0) { full = 0.0; return vec4(0.0, 1.0, 0.0, 1.0); }
  float mid = clamp(0.5 * (i0 + i1), o0, o1);
  vec2 e = abs(p + u * mid);
#if SHAPE == 1
  full = smoothstep(-b, b, size - max(e.x, e.y)) * size * size / (size * size + 0.16 * b * b + 1e-6);
#else
  full = smoothstep(-b, b, size - e.x);
#endif
  i0 = min(i0, mid);
  i1 = max(i1, mid);
  return vec4(0.5 * (o0 + i0), max(0.5 * (i0 - o0), 1e-4), 0.5 * (o1 + i1), max(0.5 * (o1 - i1), 1e-4));
#endif
}
/** Ink on the stretch from t0 to t1 of such a line. */
float inked(vec4 e, float t0, float t1) { return ramp(t1 - e.x, e.y) - ramp(t0 - e.x, e.y) - ramp(t1 - e.z, e.w) + ramp(t0 - e.z, e.w); }
float wave(float x) { x = abs(x) * 3.14159265; return x < 1e-3 ? 1.0 : sin(x) / x; }
/**
 * The same screen once a dot is as small as the blur, or the line runs over many of them: its lowest waves,
 * each weakened by lens and shutter in its own direction. What stays when they are gone is the plain average.
 */
float haze(vec2 c, float a, vec2 w, float b) {
  float near = exp(-7.0 * b * b);
#if SHAPE == 2
  return clamp(a + 2.5 * a * (1.0 - a) * cos(6.2831853 * c.x) * wave(w.x) * near, 0.0, 1.0);
#else
  float one = 1.6 * a * (1.0 - a) * near;
  float two = one * (1.22 - 2.1 * a) * near;
  return clamp(a + one * (cos(6.2831853 * c.x) * wave(w.x) + cos(6.2831853 * c.y) * wave(w.y))
    + two * (cos(6.2831853 * (c.x + c.y)) * wave(w.x + w.y) + cos(6.2831853 * (c.x - c.y)) * wave(w.x - w.y)), 0.0, 1.0);
#endif
}
/** The tone a dot is given. Around the red one the cells are evened out, whatever is printed there. */
float toneAt(vec2 m, vec2 shift, float pitch, mat2 r, vec4 one, bool second, float close, float even) {
  vec4 k = inksAt(second, (m - shift) * pitch * r);
  if (one.x < 0.5) return dot(k.xyz, one.yzw);
  float a = mix(clamp(k.w, 0.035 * close, 0.94 + 0.06 * (1.0 - close)), 0.34 + 0.16 * rnd(m + 3.0), even);
  // Close up the red dot stands on bare paper; from afar it is one of many.
  return a * (max(abs(m.x), SHAPE == 2 ? 0.0 : abs(m.y)) < 0.5 ? 1.0 - close : 1.0);
}
/** One ink of the screen, along the way a place on the paper goes while the shutter is open. */
float plate(vec2 q, float ang, float pitch, vec2 shift, vec4 one, bool second, vec2 way, float b, float rag, float mean, float close, float even) {
  if (mean < 0.012 && one.x < 0.5) return 0.0;
  mat2 r = turn(-ang);
  vec2 c = r * q / pitch + shift, w = r * way / pitch;
#if SHAPE == 2
  w.y = 0.0;   // along a line nothing changes
#endif
  float len = length(w);
  float far = max(smoothstep(0.15, 0.32, b), smoothstep(1.7, 2.6, len));
  float soft = far > 0.0 ? haze(c, mean, w, b) : 0.0;
  if (far >= 1.0) return soft;
  float sum = 0.0;
  float full;
  if (len < 0.25 * b) {
    vec2 m = middle(c), dir;
    float size = sizeOf(toneAt(m, shift, pitch, r, one, second, close, even)) + rag;
    sum = cover(size - reachOf(c - m, dir), size, b);
  } else {
    vec2 u = w / len, p = c - 0.5 * w, m = middle(p);
    vec2 go = vec2(u.x < 0.0 ? -1.0 : 1.0, u.y < 0.0 ? -1.0 : 1.0);
    vec2 pace = 1.0 / max(abs(u), vec2(1e-5));
    vec2 next = (0.5 - (p - m) * go) * pace;
#if SHAPE == 2
    next.y = 1e6;
#endif
    float t = 0.0;
    for (int i = 0; i < 5; i++) {
      float stop = min(len, min(next.x, next.y));
      float size = sizeOf(toneAt(m, shift, pitch, r, one, second, close, even)) + rag;
      vec4 e = chord(p - m, u, size, b, full);
      sum += full * inked(e, t, stop);
      t = stop;
      if (t >= len) break;
      if (next.x < next.y) { m.x += go.x; next.x += pace.x; } else { m.y += go.y; next.y += pace.y; }
    }
    sum = clamp(sum / max(t, 1e-5), 0.0, 1.0);
  }
  return mix(sum, soft, far);
}

void main() {
  vec2 px = vec2(uv.x, 1.0 - uv.y) * stage;
  vec3 sum = vec3(0.0);
  float n = float(moments);
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  for (int i = 0; i < MOMENTS && i < moments; i++) {
    vec4 K = world[i], F = plane[i];
    vec2 p = px - 0.5 * (home[i] + home[i + 1]);
    /* Where this pixel is on the paper when the moment begins and when it ends. The next one goes on from there. */
    vec3 h0 = lens[i] * vec3(px - home[i], 1.0), h1 = lens[i + 1] * vec3(px - home[i + 1], 1.0), h = 0.5 * (h0 + h1);
    vec2 q0 = h0.xy / h0.z, q1 = h1.xy / h1.z, q = 0.5 * (q0 + q1), way = q1 - q0;
    vec2 jx = 0.5 * (lens[i][0].xy + lens[i + 1][0].xy) - q * 0.5 * (lens[i][0].z + lens[i + 1][0].z);
    vec2 jy = 0.5 * (lens[i][1].xy + lens[i + 1][1].xy) - q * 0.5 * (lens[i][1].z + lens[i + 1][1].z);
    jx /= h.z;
    jy /= h.z;
    float scale = 1.0 / max(1e-6, sqrt(abs(jx.x * jy.y - jx.y * jy.x)));   // stage pixels per paper unit here
    bool second = K.x > 0.5;
    float print = seen[i].x, near = seen[i].y;

    /* What the picture shows along the way the place goes: a few looks, scattered, each as wide as the gap to the next. */
    vec3 photo = vec3(0.0);
    vec4 here = vec4(0.0);
    vec2 size = vec2(textureSize(picA, 0));
    float path = length(way / stage * size);
    float n1 = clamp(ceil(path * 0.35), 1.0, float(looks));
    float wide = log2(max(max(length(jx / stage * size), length(jy / stage * size)) / pixel, max(1.0, path / n1)));
    for (int k = 0; k < LOOKS && k < int(n1); k++) {
      float s = (float(k) + 0.5 + grain * step(1.5, n1)) / n1 - 0.5;
      vec2 v = q + way * s, at = (spot + v) / stage;
      if (print < 1.0) photo += toLinear(second ? textureLod(picB, at, wide).rgb : textureLod(picA, at, wide).rgb);
      here += inksAt(second, v);
    }
    photo /= n1;
    here /= n1;
    if (print <= 0.0) { sum += photo; continue; }

    jx /= pixel;
    jy /= pixel;
    /* paper: the same felt twice, the finer one arrives when the coarser is magnified beyond its detail */
    mat2 lay = turn(lie[i]);
    // Between two moments the grain of the paper is scattered, so that it runs into streaks and not into steps.
    vec2 f = lay * (q + way * grain) / pitch0;
    float lod = log2(1024.0 / (5.0 * pitch0 * scale * pixel)) + 0.8 * log2(1.0 + length(way) * scale * pixel * 0.4);
    float deep = smoothstep(1.0, -2.6, log2(1024.0 / (5.0 * pitch0 * scale * pixel)));
    float close = near;
    vec4 big = close > 0.0 ? textureLod(felt, f / 5.0, max(lod, 0.0)) : vec4(0.5);

    /* the dots */
    float coc = focus * abs(1.0 - h.z) * stage.y * 0.62 * close;
    float soft = coc / scale + (1.0 - print) * 0.12 * K.y;
    float rag = ((big.z - 0.5) * 0.09 + (big.w - 0.5) * 0.24) * smoothstep(0.0, 0.5, close);
    float even = K.w * exp(-dot(q, q) / (K.y * K.y * 14.0));

    mat2 r = turn(-angle);
    vec2 c = r * q / K.y;
    vec2 m = middle(c);
    float b = (0.375 * (length(jx) + length(jy)) + soft) / K.y;
    // The red dot may be larger than its cell: it lies on top of its neighbours.
    vec2 dirR;
    float dR = K.z + rag - reachOf(c, dirR);
    vec2 gR = dirR * r / K.y;
    vec2 w = r * way / K.y * (SHAPE == 2 ? vec2(1.0, 0.0) : vec2(1.0));
    float len = length(w), full;
    // An edge that is drawn out loses its roughness.
    float still = smoothstep(0.14, 0.02, length(way) * n / K.y), calm = rag * still;
    // It also shrinks to its size as it leaves: the steps of that run into each other.
    float bR = b + 0.7 * abs(world[i > 0 ? i : 1].z - world[i > 0 ? i - 1 : 0].z) * step(1.5, n);
    float inkR = cover(dR, K.z, bR);
    if (len > 0.25 * b) {
      vec4 e = chord(c - 0.5 * w, w / len, K.z + calm, bR, full);
      inkR = clamp(full * inked(e, 0.0, len) / len, 0.0, 1.0);
    }

    float d = -1.0, black = 0.0, wet = 0.0;
    vec2 g = gR;
    vec3 through = vec3(1.0);
    if (inkR < 0.996) {   // nothing shows through the red
      /* Four plates, each at its own angle: black, cyan, magenta, yellow. */
      vec3 left = vec3(0.0);
      int plates = here.x + here.y + here.z > 0.02 && even < 0.99 ? 4 : 1;
      for (int k = 0; k < 4; k++) {
        if (k >= plates) break;
        vec4 one = vec4(k == 0, k == 1, k == 2, k == 3);
        float ang = angle + dot(one, vec4(0.0, -0.5236, 0.5236, -0.7854));
        vec2 shift = one.y * vec2(0.31, 0.17) + one.z * vec2(0.13, 0.43) + one.w * vec2(0.47, 0.29);
        float ink = plate(q, ang, K.y, shift, one, second, way, b, calm, k == 0 ? mix(here.w, 0.42, even) : dot(here.xyz, one.yzw), close, k == 0 ? even : 0.0);
        if (k == 0) black = ink;
        left += ink * one.yzw * (1.0 - even);
      }
      wet = max(black, max(left.x, max(left.y, left.z)) * 0.8);
      through = mix(vec3(1.0), CYAN, left.x) * mix(vec3(1.0), MAGENTA, left.y) * mix(vec3(1.0), YELLOW, left.z);
      if (close > 0.0) {
        vec2 dir;
        d = sizeOf(toneAt(m, vec2(0.0), K.y, r, vec4(1.0, 0.0, 0.0, 0.0), second, close, even)) - reachOf(c - m, dir) + rag;
        g = dir * r / K.y;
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
    float rim = exp(-pow(max(dR, 0.0) / 0.035, 2.0)) * close * still;
    pigment *= 1.0 - 0.28 * rim;
    albedo = mix(albedo, pigment, inkR);
    vec3 col = albedo;
    if (close > 0.0) {
    /* one lamp, low, from the upper left: fibres throw relief, the far corner falls into the dark */
    vec2 edge = -(gR / max(length(gR), 1e-6)) * rim * inkR - (g / max(length(g), 1e-6)) * exp(-pow(max(d, 0.0) / 0.05, 2.0)) * black * (1.0 - inkR) * still;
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
