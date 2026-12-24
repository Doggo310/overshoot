import { glslKit } from '../../core';

/**
 * One bulb, thrown out of focus. The aperture smears it into a disc of radius c; the light it had is
 * spread over that disc and none is lost, so the same bulb is a white globe or a faint wide coin.
 */
export const bokehLampVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 lamp;   // x, y, depth, brightness
layout(location = 2) in vec2 kind;   // colour temperature, size
uniform vec2 view, shift;
uniform vec4 lens;                   // blur at depth 0 (signed, px), blur per unit of depth, bulb radius, size of the picture
uniform vec3 hue;
uniform float res, depth, open;
out vec2 at, field;
out vec3 disc;                       // disc radius, bulb radius, side of the focus (1 behind, 0 in front)
out vec3 light;
void main() {
  float c = lens.x + lamp.z * lens.y, r = lens.z * kind.y, shown = max(r, 0.75 * res);
  vec2 p = lamp.xy * lens.w + shift * (1.0 + lamp.z * depth);
  float reach = abs(c) + shown + 1.5 * res;
  at = corner * reach;
  p += at;
  field = p / length(view);
  disc = vec3(abs(c), shown, step(0.0, c));
  // From white to light amber and no further.
  vec3 tint = hue * mix(vec3(1.0, 1.0, 1.0), vec3(1.0, 0.8, 0.6), kind.x * kind.x);
  light = tint * lamp.w * (1.0 + open * abs(c)) * r * r / max(shown * shown, c * c);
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
  // A disc of radius c smeared over a globe of radius r: full inside, gone at c + r.
  float less = min(disc.y, c), w = max(2.0 * less, 1.4 * res);
  float k = smoothstep(0.0, 1.0, (big + max(less, 0.6 * res) - d) / w);
  float r = clamp(d / c, 0.0, 1.0);
  // The lens piles light on the rim behind the focus and in the middle in front of it; the polish of
  // an aspherical element leaves faint rings.
  float behind = 0.76 + 0.26 * r * r + 0.75 * smoothstep(0.86, 0.985, r), before = 1.14 - 0.34 * r * r;
  float ring = 1.0 + 0.02 * sin(r * r * 46.0) * (1.0 - r * 0.5);
  float profile = mix(before, behind, disc.z) * ring;
  // Towards the corners the barrel cuts the far side of the pupil: cat's eyes.
  float barrel = length(at / c - field * 0.7) - 1.03 + dot(field, field) * 0.1;
  profile *= 1.0 - smoothstep(-0.03 - res / c, 0.03 + res / c, barrel);
  // A sharp bulb is a globe: a hot filament, and glass that glows less towards its edge.
  float soft = d / big;
  k *= mix(0.35 + 2.6 * exp(-7.0 * soft * soft), profile, smoothstep(0.6, 3.0, c / disc.y));
  // Coloured glass, white filament: it shows only while the lamp itself is sharp.
  float burn = core * smoothstep(0.95, 0.35, d / disc.y) * smoothstep(1.2, 0.3, c / disc.y);
  o = vec4(mix(light, vec3(max(light.r, max(light.g, light.b))) * filament, burn) * k, 1.0);
}`;

/** Every bulb throws a pool of light on the metal behind it. Baked once per word. */
export const bokehPoolVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 lamp;
uniform vec4 rect;
uniform float pitch;
out vec2 at;
out float power;
void main() {
  at = corner * 4.0;
  power = min(lamp.w, 3.0);
  gl_Position = vec4((lamp.xy + at * pitch - rect.xy) / (rect.zw - rect.xy) * 2.0 - 1.0, 0.0, 1.0);
}`;
export const bokehPoolFrag = `#version 300 es
precision highp float;
in vec2 at;
in float power;
out vec4 o;
void main() {
  float d = dot(at, at), h = 0.3;
  o = vec4(vec3(power * h * sqrt(h) / pow(d + h, 1.5) * smoothstep(16.0, 6.0, d)), 1.0);
}`;

/** The letters without their bulbs: an open metal tray, seen from the middle of the frame. Baked once per word. */
export const bokehTrayFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D edge, pool;
uniform vec4 rect;
uniform float deep, line;
out vec4 o;
float to(vec2 p) { vec2 q = (p - rect.xy) / (rect.zw - rect.xy); return texture(edge, vec2(q.x, 1.0 - q.y)).r; }
void main() {
  vec2 p = mix(rect.xy, rect.zw, uv);
  float px = (rect.z - rect.x) / float(textureSize(edge, 0).x);
  float front = to(p / (1.0 + deep)), back = to(p), lit = texture(pool, uv).r;
  float inside = smoothstep(0.7, -0.7, front / px), floor_ = smoothstep(0.7, -0.7, back / px);
  // The back is dark enamel, the side walls are bare and close to the bulbs, the lip catches their light.
  float panel = 0.028 * lit * smoothstep(0.0, -4.0 * line, back);
  float wall = 0.1 * lit;
  float lip = smoothstep(line, line * 0.35, abs(front + line * 0.5)) * (0.04 + 0.5 * lit);
  o = vec4(vec3(inside * mix(wall, panel, floor_) + lip), 1.0);
}`;

/** The tray through the lens: the same disc of confusion as its bulbs, taken from the baked picture. */
export const bokehSheetVert = `#version 300 es
layout(location = 0) in vec2 corner;
uniform vec2 view, shift;
uniform vec4 lens, rect;
uniform float res;
out vec2 at;
void main() {
  vec2 half_ = (rect.zw - rect.xy) * 0.5, mid = (rect.xy + rect.zw) * 0.5;
  at = corner * (half_ + abs(lens.x) + 2.0 * res);
  gl_Position = vec4(((mid + at) * lens.w + shift) / view, 0.0, 1.0);
}`;
export const bokehSheetFrag = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D tray;
uniform vec4 lens, rect;
uniform vec3 hue;
uniform float res;
out vec4 o;
void main() {
  vec2 size = rect.zw - rect.xy;
  float c = abs(lens.x), fine = float(textureSize(tray, 0).x) / size.x;
  bool sharp = c < 0.7 * res;
  float lod = log2(max(1.0, fine * max(res, sharp ? 0.0 : c * 0.5)));
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    float k = float(i) + 0.5;
    vec2 q = (at + (sharp ? 0.0 : c) * sqrt(k / 16.0) * vec2(cos(k * 2.39996), sin(k * 2.39996))) / size + 0.5;
    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) sum += textureLod(tray, q, lod).rgb;
    if (sharp) { sum *= 16.0; break; }
  }
  o = vec4(sum / 16.0 * hue, 1.0);
}`;

/**
 * What a very bright point does to a lens: a tight glare and a thin star from the edges of the iris.
 * Both belong to the image of the point, so they are gone as soon as it is spread into a disc.
 */
export const bokehStarVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 lamp;
layout(location = 2) in vec2 kind;
uniform vec2 view, shift;
uniform vec4 lens;
uniform vec3 hue;
uniform float depth, size;
out vec2 at;
out vec3 light;
void main() {
  float c = (lens.x + lamp.z * lens.y) / lens.z;
  float force = pow(lamp.w / 33.0, 0.7), sharp = 1.0 / (1.0 + c * c * 0.35);
  vec2 p = lamp.xy * lens.w + shift * (1.0 + lamp.z * depth);
  at = corner;
  light = hue * mix(vec3(1.0), vec3(1.0, 0.84, 0.62), kind.x * kind.x) * min(force * 2.0, 1.6) * sharp;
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
