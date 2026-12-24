import { glslKit } from '../../core';

/**
 * One lamp, thrown out of focus. The aperture smears a point into a disc of radius c; dividing by
 * the disc's area keeps its light constant, so the same lamp is a burning point or a faint wide coin.
 */
export const bokehLampVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 lamp;   // x, y, depth inside the curtain, power
layout(location = 2) in float warm;
uniform vec2 view, shift;
uniform vec4 lens;                   // blur of the plane (signed, px), blur per unit of depth, lamp radius, size of the picture
uniform vec3 hue;
uniform float res, depth;
out vec2 at, field;
out vec3 disc;                       // disc radius, lamp radius, side of the focus (1 behind, 0 in front)
out vec3 light;
void main() {
  float c = lens.x + lamp.z * lens.y, r = max(lens.z * (0.55 + 0.27 * log2(1.0 + lamp.w)), 0.75 * res);
  vec2 p = lamp.xy * lens.w + shift * (1.0 + lamp.z * depth);
  float reach = max(abs(c), r) + 1.5 * res;
  at = corner * reach;
  p += at;
  field = p / length(view);
  disc = vec3(abs(c), r, step(0.0, c));
  // From white to light amber and no further.
  vec3 tint = hue * mix(vec3(1.0, 1.0, 1.0), vec3(1.0, 0.8, 0.6), warm * warm);
  // Wide discs are lifted a little: by the book they would be too thin to read as light.
  light = tint * lamp.w * (1.0 + 0.024 * abs(c) / lens.z) / (lens.z * lens.z + c * c);
  gl_Position = vec4(p / view, 0.0, 1.0);
}`;

export const bokehLampFrag = `#version 300 es
precision highp float;
in vec2 at, field;
in vec3 disc, light;
uniform float res, blades, core;
uniform vec3 filament;
out vec4 o;
void main() {
  vec2 p = at;
  float c = max(disc.x, 0.001);
  if (blades > 2.5 && c > 2.0) {
    // Curved blades: halfway between the polygon and its circle.
    float s = 6.28318 / blades, a = mod(atan(p.y, p.x) + 0.3, s) - s * 0.5;
    p *= mix(1.0, cos(a) / cos(s * 0.25), 0.86);
  }
  float d = length(p), big = max(c, disc.y);
  float w = max(2.0 * min(disc.y, c), 1.4 * res);
  float k = smoothstep(0.0, 1.0, (big + 0.5 * res - d) / w);
  float r = clamp(d / c, 0.0, 1.0);
  // The lens piles light on the rim behind the focus and in the middle in front of it; the polish of
  // an aspherical element leaves faint rings.
  float behind = 0.76 + 0.26 * r * r + 0.75 * smoothstep(0.86, 0.985, r), before = 1.14 - 0.34 * r * r;
  float ring = 1.0 + 0.02 * sin(r * r * 46.0) * (1.0 - r * 0.5);
  float profile = mix(before, behind, disc.z) * ring;
  // Towards the corners the barrel cuts the far side of the pupil: cat's eyes.
  float barrel = length(at / c - field * 0.7) - 1.03 + dot(field, field) * 0.1;
  profile *= 1.0 - smoothstep(-0.03 - res / c, 0.03 + res / c, barrel);
  // A sharp lamp is a hot point with a soft edge, not a dot.
  float soft = d / big;
  k *= mix(1.6 * exp(-3.2 * soft * soft), profile, smoothstep(0.6, 4.0, c / disc.y));
  // Coloured glass, white filament: it shows only while the lamp itself is sharp.
  float burn = core * smoothstep(0.95, 0.35, d / disc.y) * smoothstep(1.2, 0.3, c / disc.y);
  o = vec4(mix(light, vec3(max(light.r, max(light.g, light.b))) * filament, burn) * k, 1.0);
}`;

/**
 * What a very bright point does to a lens: a tight glare and a thin star from the edges of the iris.
 * Both belong to the image of the point, so they are gone as soon as it is spread into a disc.
 */
export const bokehStarVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 lamp;
layout(location = 2) in float warm;
uniform vec2 view, shift;
uniform vec4 lens;
uniform vec3 hue;
uniform float depth, size;
out vec2 at;
out vec3 light;
void main() {
  float c = (lens.x + lamp.z * lens.y) / lens.z;
  float force = pow(lamp.w / 220.0, 0.7), sharp = 1.0 / (1.0 + c * c * 0.35);
  vec2 p = lamp.xy * lens.w + shift * (1.0 + lamp.z * depth);
  at = corner;
  light = hue * mix(vec3(1.0), vec3(1.0, 0.84, 0.62), warm * warm) * min(force * 2.0, 1.6) * sharp;
  gl_Position = vec4((p + corner * size * force * step(0.02, sharp)) / view, 0.0, 1.0);
}`;
export const bokehStarFrag = `#version 300 es
precision highp float;
in vec2 at;
in vec3 light;
uniform float rays, thin;
out vec4 o;
void main() {
  float d = length(at), s = 6.28318 / rays;
  float a = atan(at.y, at.x) + 0.21, near = floor(a / s + 0.5);
  float off = d * abs(sin(a - near * s));
  // Every other ray is shorter.
  float reach = mix(1.0, 0.55, mod(near, 2.0));
  float end = clamp(1.0 - d / reach, 0.0, 1.0);
  float ray = exp(-off * off / (thin * thin)) * end * end * end * 0.9;
  float edge = clamp(1.0 - d, 0.0, 1.0);
  float glare = 0.006 / (0.01 + d * d) * edge * edge;
  o = vec4(light * mix(vec3(1.0, 0.86, 0.7), vec3(1.0), edge) * (ray + glare), 1.0);
}`;

/** Four taps that read a small picture as a smooth one (cubic B-spline). */
const bokehCubic = `
vec3 cubic(sampler2D src, vec2 uv) {
  vec2 n = vec2(textureSize(src, 0)), p = uv * n - 0.5, f = fract(p), i = p - f;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = 1.0 - 3.0 * f + 3.0 * f2 - f3, w1 = 4.0 - 6.0 * f2 + 3.0 * f3, w3 = f3, w2 = 6.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 a = (i - 0.5 + w1 / g0) / n, b = (i + 1.5 + w3 / g1) / n;
  return (texture(src, vec2(a.x, a.y)).rgb * g0.x * g0.y + texture(src, vec2(b.x, a.y)).rgb * g1.x * g0.y
    + texture(src, vec2(a.x, b.y)).rgb * g0.x * g1.y + texture(src, vec2(b.x, b.y)).rgb * g1.x * g1.y) / 36.0;
}`;

/** Bring a reduced-size light buffer back up. */
export const bokehRaiseFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform float weight;
out vec4 o;
${bokehCubic}
void main() { o = vec4(cubic(src, uv) * weight, 1.0); }`;

export const bokehDownFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform vec2 texel;
uniform float cap;
out vec4 o;
vec3 tap(vec2 d) { vec3 c = texture(src, uv + d * texel).rgb; return c * min(1.0, cap / max(max(c.r, max(c.g, c.b)), 0.001)); }
void main() {
  vec3 c = tap(vec2(0.0)) * 4.0 + (tap(vec2(-1.0, -1.0)) + tap(vec2(1.0, -1.0)) + tap(vec2(-1.0, 1.0)) + tap(vec2(1.0, 1.0))) * 2.0
    + tap(vec2(-2.0, 0.0)) + tap(vec2(2.0, 0.0)) + tap(vec2(0.0, 2.0)) + tap(vec2(0.0, -2.0));
  o = vec4(c / 16.0, 1.0);
}`;

/** Print: haze, the floor, tone curve, fall-off towards the corners, grain. */
export const bokehPrintFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D scene, soft, glow;
uniform vec2 view;
uniform float gain, reel, haze, iso, unit, line, mirror;
uniform vec3 ground, spill;
out vec4 o;
${glslKit}${bokehCubic}
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 curve(vec3 x) { return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec2 p = (uv * 2.0 - 1.0) * view / length(view);
  vec3 c = texture(scene, uv).rgb;
  // Light spills round every point, warmer than the point itself. An even disc has no spill.
  c += max(cubic(soft, uv) - c, 0.0) * spill;
  // A dark polished floor. What stands on it hangs below it again, drawn out towards the lens.
  float deep = line - uv.y;
  if (mirror > 0.0 && deep > -0.25) {
    float up = line + deep, smear = 0.006 + 0.22 * max(deep, 0.0);
    vec3 m = vec3(0.0);
    for (int i = 0; i < 5; i++) {
      float k = (float(i) - 2.0) * 0.5;
      m += texture(soft, vec2(uv.x, max(up + k * smear, 0.0))).rgb * (1.0 - 0.6 * k * k);
    }
    c += m * mix(vec3(1.0), spill * 1.4, 0.6) * 0.25 * mirror * smoothstep(0.0, 0.075, up) * smoothstep(-0.25, -0.08, deep) * (0.35 + 0.65 * smoothstep(0.16, 0.0, deep));
  }
  vec2 e = 0.75 / vec2(textureSize(glow, 0));
  c += (texture(glow, uv - e).rgb + texture(glow, uv + e).rgb + texture(glow, uv + vec2(e.x, -e.y)).rgb + texture(glow, uv + vec2(-e.x, e.y)).rgb) * haze * sqrt(spill * 1.4);
  c *= gain * (1.0 - 0.45 * smoothstep(0.35, 1.05, length(p)));
  float m = max(c.r, max(c.g, c.b));
  float white = smoothstep(0.1, 0.5, c.g / max(m, 0.001)); // lamplight; the one red lamp keeps its hue at any level
  // A thin amber light on black is brown. So thin light is silver, and the amber comes in where discs overlap;
  // very bright light burns out to white, as it does on negative.
  float body = (0.2 + 0.8 * smoothstep(0.0, 0.45, m)) * (1.0 - 0.75 * smoothstep(1.2, 8.0, m));
  float l = dot(c, vec3(0.3, 0.59, 0.11));
  c = mix(c, mix(vec3(l) * vec3(1.04, 1.0, 0.95), c, body), white);
  // A steep toe: the haze of a thousand small lamps goes to black, the discs of the few bright ones stay.
  c *= m * m / (m * m + 0.06);
  c = mix(c / max(m, 0.001) * curve(vec3(m)), curve(c), white) + ground;
  l = dot(c, vec3(0.3, 0.55, 0.15));
  vec2 cell = floor(gl_FragCoord.xy / max(1.0, unit / 760.0));
  float g = h21(cell + reel * vec2(17.0, 31.0)) + h21(cell * 1.7 + 9.0 + reel * vec2(5.0, 11.0)) - 1.0;
  vec3 s = toSrgb(c) + g * iso * (0.15 + sqrt(max(l, 0.0)) * max(1.0 - l, 0.0));
  o = vec4(s + dither(gl_FragCoord.xy), 1.0);
}`;
