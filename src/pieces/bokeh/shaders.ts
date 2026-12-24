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
  float c = lens.x + lamp.z * lens.y, r = lens.z;
  vec2 p = lamp.xy * lens.w + shift * (1.0 + lamp.z * depth);
  float reach = max(abs(c), r) + 1.5 * res;
  at = corner * reach;
  p += at;
  field = p / length(view);
  disc = vec3(abs(c), r, step(0.0, c));
  // A lamp that is turned down is also a warmer one.
  vec3 tint = hue * mix(vec3(1.0, 1.03, 1.08), vec3(1.0, 0.74, 0.48), warm * warm);
  light = tint * lamp.w / (r * r + c * c);
  gl_Position = vec4(p / view, 0.0, 1.0);
}`;

export const bokehLampFrag = `#version 300 es
precision highp float;
in vec2 at, field;
in vec3 disc, light;
uniform float res, blades, core;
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
  float behind = 0.8 + 0.62 * smoothstep(0.72, 0.985, r) * r, before = 1.14 - 0.34 * r * r;
  float ring = 1.0 + 0.05 * sin(r * r * 46.0) * (1.0 - r * 0.5);
  float profile = mix(before, behind, disc.z) * ring;
  // Towards the corners the barrel cuts the far side of the pupil: cat's eyes.
  float barrel = length(at / c - field * 0.7) - 1.03 + dot(field, field) * 0.1;
  profile *= 1.0 - smoothstep(-0.03 - res / c, 0.03 + res / c, barrel);
  k *= mix(1.0, profile, smoothstep(2.0, 5.0, c / disc.y));
  // Coloured glass, white filament: it shows only while the lamp itself is sharp.
  float burn = core * smoothstep(0.95, 0.35, d / disc.y) * smoothstep(1.2, 0.3, c / disc.y);
  o = vec4(mix(light, vec3(max(light.r, max(light.g, light.b))) * vec3(1.0, 0.94, 0.86), burn) * k, 1.0);
}`;

/** The wires. They only show where the lens is sharp: spread over a disc there is nothing left of them. */
export const bokehWireVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 wire;   // x, lowest lamp, highest lamp, seed
uniform vec2 view, shift;
uniform vec4 lens;
uniform float res, thick;
out vec2 at;
out vec3 look;
void main() {
  float c = abs(lens.x) + abs(lens.y) * 0.5, h = max(thick, 0.5 * res);
  float reach = h + c + res;
  float x = wire.x * lens.w + shift.x;
  float y = mix(wire.y * lens.w + shift.y, view.y, corner.y * 0.5 + 0.5);
  at = vec2(corner.x * reach, (y - wire.z * lens.w - shift.y) / view.y);
  look = vec3(thick / max(h, c), h + c, 0.35 + 0.9 * wire.w * wire.w);
  gl_Position = vec4((x + at.x) / view.x, y / view.y, 0.0, 1.0);
}`;
export const bokehWireFrag = `#version 300 es
precision highp float;
in vec2 at;
in vec3 look;
uniform vec3 hue;
uniform float res;
out vec4 o;
void main() {
  float k = smoothstep(look.y + 0.5 * res, look.y - max(look.y * 0.6, res), abs(at.x)) * look.x * look.z;
  // Lit by its own lamps, so it fades on the way up.
  o = vec4(hue * k * mix(1.0, 0.4 + 0.5 * exp(-at.y * 4.0), step(0.0, at.y)), 1.0);
}`;

/** Bring a reduced-size light buffer back up with a smooth cubic filter. */
export const bokehRaiseFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform float weight;
out vec4 o;
void main() {
  vec2 n = vec2(textureSize(src, 0)), p = uv * n - 0.5, f = fract(p), i = p - f;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = 1.0 - 3.0 * f + 3.0 * f2 - f3, w1 = 4.0 - 6.0 * f2 + 3.0 * f3, w3 = f3, w2 = 6.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 a = (i - 0.5 + w1 / g0) / n, b = (i + 1.5 + w3 / g1) / n;
  o = (texture(src, vec2(a.x, a.y)) * g0.x * g0.y + texture(src, vec2(b.x, a.y)) * g1.x * g0.y
    + texture(src, vec2(a.x, b.y)) * g0.x * g1.y + texture(src, vec2(b.x, b.y)) * g1.x * g1.y) * weight / 36.0;
}`;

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

/** Print: haze, tone curve, fall-off towards the corners, grain. */
export const bokehPrintFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D scene, glow;
uniform vec2 view;
uniform float gain, reel, haze, iso, unit;
uniform vec3 ground;
out vec4 o;
${glslKit}
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 curve(vec3 x) { return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec2 p = (uv * 2.0 - 1.0) * view / length(view);
  vec3 c = texture(scene, uv).rgb;
  vec2 e = 0.75 / vec2(textureSize(glow, 0));
  c += (texture(glow, uv - e).rgb + texture(glow, uv + e).rgb + texture(glow, uv + vec2(e.x, -e.y)).rgb + texture(glow, uv + vec2(-e.x, e.y)).rgb) * haze * vec3(1.0, 0.82, 0.64);
  c *= gain * (1.0 - 0.5 * smoothstep(0.3, 1.05, length(p)));
  // Very bright colours lose saturation, as they do on negative.
  float m = max(c.r, max(c.g, c.b));
  float white = smoothstep(0.1, 0.5, c.g / max(m, 0.001)); // the lamplight does, the one red lamp keeps its hue
  c = mix(c, vec3(m), 0.5 * smoothstep(1.0, 9.0, m) * white);
  // A steep toe: the haze of a thousand dim lamps goes to black, the discs of the few bright ones stay.
  c *= m / (m + 0.13);
  c = mix(c / max(m, 0.001) * curve(vec3(m)), curve(c), white) + ground;
  float l = dot(c, vec3(0.3, 0.55, 0.15));
  vec2 cell = floor(gl_FragCoord.xy / max(1.0, unit / 760.0));
  float g = h21(cell + reel * vec2(17.0, 31.0)) + h21(cell * 1.7 + 9.0 + reel * vec2(5.0, 11.0)) - 1.0;
  vec3 s = toSrgb(c) + g * iso * (0.3 + sqrt(max(l, 0.0)) * max(1.0 - l, 0.0));
  o = vec4(s + dither(gl_FragCoord.xy), 1.0);
}`;
