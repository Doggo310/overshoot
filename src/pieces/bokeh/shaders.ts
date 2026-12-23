import { glslKit } from '../../core';

/**
 * One light, thrown out of focus. A source is a small box (half-size h) seen through a round
 * aperture that smears every point into a disc of radius c. Box * disc has no neat closed form, but
 * its silhouette does: a rounded box whose edge is as soft as the smaller of the two. Dividing by
 * the area keeps energy constant, so the same lamp is a burning point or a faint flat coin.
 */
export const bokehLightVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 box;    // centre, half-size (px, y up, origin mid-frame)
layout(location = 2) in vec4 lens;   // axis, signed blur radius (+ behind the focus), corner roundness
layout(location = 3) in vec4 glow;   // energy, kind
uniform vec2 view;
uniform float fringe;
out vec2 at, field;
flat out vec4 shape;                 // half-size, roundness, kind
flat out vec3 blur;                  // green radius, magenta radius, signed
flat out vec3 green, magenta;
float area(vec2 h, float c) {
  float m = max(c - min(h.x, h.y), 0.0);
  return max(4.0 * h.x * h.y * (1.0 - 0.215 * lens.w) + 4.0 * m * (h.x + h.y) + 3.14159 * m * m, 1.0);
}
void main() {
  vec2 h = box.zw;
  // Green comes to focus a little nearer than red and blue: green rims behind, magenta in front.
  float part = fringe + 0.017 * abs(lens.z);
  blur = vec3(abs(lens.z + part), abs(lens.z - part), lens.z);
  vec2 ext = h + max(blur.x, blur.y) + 1.5;
  at = corner * ext;
  vec2 p = box.xy + lens.xy * at.x + vec2(-lens.y, lens.x) * at.y;
  field = box.xy / length(view);
  shape = vec4(h, lens.w, glow.w);
  green = vec3(0, glow.g, 0) / area(h, blur.x);
  magenta = vec3(glow.r, 0, glow.b) / area(h, blur.y);
  gl_Position = vec4(p / view, 0, 1);
}`;

export const bokehLightFrag = `#version 300 es
precision highp float;
in vec2 at, field;
flat in vec4 shape;
flat in vec3 blur, green, magenta;
uniform vec2 view;
uniform float blades, res, solid, ground, tele;
uniform vec2 horizon;
uniform sampler2D words;
out vec4 o;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float edge(vec2 p) {
  float r = shape.z * min(shape.x, shape.y);
  vec2 q = abs(p) - shape.xy + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
float cover(float d, float c) {
  float hm = min(shape.x, shape.y);
  float w = max(2.0 * min(hm, c), 1.2 * res);
  float disc = smoothstep(0.0, 1.0, (c + 0.5 * res - d) / w);
  if (shape.z > 0.3 || c > hm * 1.6) return disc;
  // A sharp-ish rectangle blurs each way on its own; its distance field would leave mitred corners.
  vec2 e = smoothstep(0.0, 1.0, (c + 0.5 * res + shape.xy - abs(at)) / max(2.0 * min(shape.xy, vec2(c)), vec2(1.2 * res)));
  return mix(e.x * e.y, disc, smoothstep(0.7, 1.6, c / hm));
}
void main() {
  vec2 p = at;
  if (blades > 2.5 && blur.x > 2.0) {
    // Curved blades: halfway between the polygon and its circle.
    float s = 6.28318 / blades, a = mod(atan(p.y, p.x) + 0.3, s) - s * 0.5;
    p *= mix(1.0, cos(a) / cos(s * 0.25), 0.86);
  }
  float d = edge(p), c = max(blur.x, 0.001);
  if (solid > 0.5) { float k = cover(d, c); o = vec4((green + magenta) * k, k); return; }
  float g = cover(d, blur.x), m = cover(d, blur.y);
  float soft = smoothstep(1.0, 3.0, c / min(shape.x, shape.y));
  float r = clamp(d / c, 0.0, 1.0);
  // Spherical aberration piles light on the rim behind the focus, and in the middle in front of it.
  float profile = blur.z > 0.0 ? 0.86 + 0.5 * smoothstep(0.7, 0.98, r) * r : 1.16 - 0.42 * r * r;
  // Towards the corners the lens barrel cuts the far side of the pupil: cat's eyes.
  float barrel = length(at / c - field * 0.62) - 1.03 + dot(field, field) * 0.1;
  profile *= 1.0 - smoothstep(-0.03 - res / c, 0.03 + res / c, barrel);
  float k = mix(1.0, profile, soft);
  vec3 tint = vec3(1);
  if (shape.w > 0.5 && shape.w < 1.5) {
    // Wet asphalt breaks a reflection into flat ripples, finer than the lens can see far away.
    float y = horizon.y - (gl_FragCoord.y * res - view.y);
    float z = ground / max(y, 0.5), x = (gl_FragCoord.x * res - view.x - horizon.x) * z / tele;
    float ripple = vnoise(vec2(x * 1.1, z * 0.34)) * 0.55 + vnoise(vec2(x * 3.1 + 7.0, z * 0.9)) * 0.45;
    float seen = smoothstep(420.0, 120.0, z) * smoothstep(16.0, 1.0, c / res);
    k *= mix(1.0, smoothstep(0.24, 0.72, ripple) * 1.8, seen) * smoothstep(-0.5, 5.0, y);
  } else if (shape.w < -0.5) {
    // A window: curtain, ceiling light, a mullion.
    vec2 u = at / shape.xy;
    float room = 0.55 + 0.75 * smoothstep(-1.0, 1.0, u.y + 0.5 * sin(shape.x * 91.0 + field.x * 40.0)) - 0.5 * smoothstep(0.12, 0.05, abs(u.x));
    k *= mix(room, 1.0, smoothstep(0.05, 0.6, c / shape.y));
  } else if (shape.w > 3.5) {
    // Shop signs, written once into an atlas: a word per column, read downwards.
    vec2 u = at / shape.xy * 0.5 + 0.5;
    float word = floor(shape.w - 4.0 + 0.5);
    bool upright = shape.y > shape.x;
    vec2 cell = upright ? vec2(u.x, 1.0 - u.y) : vec2(1.0 - u.y, u.x);
    vec2 q = upright ? cell * vec2(1.0, 3.0) : vec2(cell.x, cell.y * 3.0);
    vec2 inside = upright ? fract(vec2(q.x, q.y)) : vec2(fract(q.y), q.x);
    float lod = log2(max(64.0 * 3.0 / (2.0 * max(shape.x, shape.y)) * (1.0 + c * 1.6), 1.0));
    float ink = textureLod(words, vec2((word + 0.06 + 0.88 * inside.x) / 12.0, (floor(min(q.y, 2.99)) + 0.04 + 0.92 * inside.y) / 3.0), lod).a;
    k *= (1.0 - 0.9 * ink) * (0.8 + 0.4 * u.y);
  } else if (shape.w > 2.5) {
    // A bulb: filament glare in a small globe.
    float q = length(at) / shape.x;
    float far = smoothstep(0.1, 1.4, c / shape.x);
    k *= mix(0.16 + 3.1 * exp(-q * q * 4.2), 1.0, far);
    // Thin at the rim, the glass shows its own colour.
    tint = mix(mix(vec3(1), vec3(1.0, 0.72, 0.5), smoothstep(0.3, 1.0, q)), vec3(1), far);
  }
  o = vec4((green * g + magenta * m) * tint * k, 0.0);
}`;

/** The sky's glow, the avenue and its paint: everything too broad to be a lamp. */
export const bokehGroundFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec2 view, vanish;
uniform float tele, eye, blur, unit;
uniform vec3 night, street, lamp;
uniform sampler2D pools;             // light of the sign's lamps, on its own plane
uniform vec4 sign;                   // half-size of that plane, its drift
out vec4 o;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 p = (uv * 2.0 - 1.0) * view - vanish;
  vec2 q = p / unit;
  float haze = exp(-max(q.y, 0.0) * 2.6) * (0.5 + 0.5 * exp(-q.x * q.x * 2.2));
  vec3 sky = night * (0.7 + 0.9 * exp(-max(q.y, 0.0) * 1.6)) + street * 0.05 * haze;
  sky *= 0.85 + 0.3 * vnoise(q * vec2(2.0, 5.0) + 4.0);
  float y = max(-p.y, 0.5), z = eye * tele / y, x = p.x * z / tele;
  float patches = mix(vnoise(vec2(x * 0.5, z * 0.09)) * 0.6 + vnoise(vec2(x * 1.7, z * 0.33)) * 0.4, 0.5, smoothstep(0.004, 0.05, blur / unit));
  vec3 road = night * 0.35 + street * (0.075 * exp(-y / unit * 7.0) + 0.02 * exp(-y / unit * 1.6)) * (0.4 + 1.2 * patches);
  // Lane paint, only where the lens can hold it.
  float wide = 0.09 + (blur + 1.0) * z / tele;
  float lane = abs(abs(x) - 3.7);
  float dash = smoothstep(0.35, 0.45, abs(fract(z / 12.0) - 0.5));
  float paint = (smoothstep(wide, wide * 0.4, lane) * dash + smoothstep(wide, wide * 0.4, abs(abs(x) - 0.22))) * 0.09 / wide;
  road += street * 0.05 * min(paint, 1.0) * smoothstep(900.0, 120.0, z);
  // Wet asphalt holds the sign upside down, pulled long by the ripples.
  if (lamp.r > 0.0 && p.y < 0.0) {
    float depth = y / unit, wave = vnoise(vec2(p.x / unit * 7.0, depth * 60.0)) - 0.5, fine = vnoise(vec2(p.x / unit * 11.0 + 5.0, depth * (150.0 - 160.0 * depth)));
    vec2 up = vec2(p.x + wave * unit * 0.07, -p.y * 1.25 - unit * 0.075) + vanish - sign.zw;
    float held = 0.0;
    for (float i = -1.0; i < 2.0; i++) held += texture(pools, (up + vec2(0, (i * 0.05 + fine * 0.03) * unit)) / sign.xy * 0.5 + 0.5).r;
    road += lamp * held * (0.12 + 1.5 * smoothstep(0.35, 0.8, fine)) * smoothstep(0.02, 0.1, depth) * smoothstep(0.4, 0.1, depth);
  }
  o = vec4(mix(road, sky, smoothstep(-blur - 1.0, blur + 1.0, p.y)), 1.0);
}`;

/** Light every bulb throws on the tin around it. */
export const bokehPoolVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 bulb;   // centre, reach, brightness
uniform vec2 view;
out vec2 at;
flat out float power;
void main() { at = corner; power = bulb.w; gl_Position = vec4((bulb.xy + corner * bulb.z) / view, 0, 1); }`;
export const bokehPoolFrag = `#version 300 es
precision highp float;
in vec2 at;
flat in float power;
out vec4 o;
void main() { float r = dot(at, at); o = vec4(power * max(1.0 - r, 0.0) * max(1.0 - r, 0.0) / (1.0 + 9.0 * r)); }`;

/** The sign itself, without its lamps: painted tin letters bolted on an angle-iron frame. */
export const bokehTinFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D stuff, pools;      // r: iron, g: tin, b: lamp sockets
uniform vec2 texel;
uniform float reach;
uniform vec3 tin, lamp, ambient;
out vec4 o;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec3 s = texture(stuff, uv).rgb;
  float light = texture(pools, uv).r;
  vec2 q = uv / texel;
  float wear = vnoise(q * 0.045) * 0.5 + vnoise(q * 0.13) * 0.3 + vnoise(q * 0.5) * 0.2;
  // A folded lip runs round every letter: the inner faces look at the lamps, the top one at the sky.
  float inward = clamp(4.0 * s.g - texture(stuff, uv + texel * vec2(3, 0)).g - texture(stuff, uv - texel * vec2(3, 0)).g
    - texture(stuff, uv + texel * vec2(0, 3)).g - texture(stuff, uv - texel * vec2(0, 3)).g, 0.0, 1.0);
  float top = clamp(s.g - texture(stuff, uv + texel * vec2(0, 2.5)).g, 0.0, 1.0);
  vec3 face = tin * mix(0.55, 1.15, smoothstep(0.25, 0.7, wear));
  face = mix(face, vec3(0.10, 0.045, 0.02), smoothstep(0.66, 0.8, wear) * 0.7);
  vec3 letter = face * (lamp * light * (1.0 + 1.8 * inward) + ambient * (0.6 + 2.2 * top)) * (1.0 - 0.75 * s.b);
  // The frame hangs below its own lamps and catches what falls from them.
  float behind = texture(pools, uv + texel * vec2(0, 6)).r * 0.5, falls = 0.0;
  for (float i = 1.0; i < 5.0; i++) falls += texture(pools, uv + texel * vec2((i - 2.5) * 0.3, i * 0.8) * reach).r / (3.0 + 3.0 * i);
  float upper = clamp(s.r - texture(stuff, uv + texel * vec2(0, 1.5)).r, 0.0, 1.0);
  vec3 iron = vec3(0.2, 0.14, 0.11) * (0.5 + 0.8 * wear) * (lamp * (behind + falls * (1.0 + 2.0 * upper)) + ambient * (1.6 + 2.0 * upper)) * (1.0 - 0.45 * s.b);
  float a = max(s.r, s.g);
  o = vec4(mix(iron * s.r, letter, s.g), a);
}`;

/** Blur the sign's plane. One depth, one disc: gather it on a golden spiral. */
export const bokehGatherFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform vec2 view, plane, shift;     // half-sizes of the frame and of the drawn plane, px
uniform float zoom, blur, taps;
out vec4 o;
void main() {
  vec2 p = ((uv * 2.0 - 1.0) * view - shift) / zoom;
  if (blur < 0.6) { o = texture(src, p / plane * 0.5 + 0.5); return; }
  vec4 sum = vec4(0);
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.28318;
  for (float i = 0.5; i < taps; i++) {
    float a = i * 2.399963 + turn;
    sum += texture(src, (p + vec2(cos(a), sin(a)) * sqrt(i / taps) * blur) / plane * 0.5 + 0.5);
  }
  o = sum / taps;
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

/** Rain on the window: each drop is a tiny fisheye that turns the city upside down. */
export const bokehDropVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 drop;   // centre, radius, height / width
layout(location = 2) in vec4 look;   // blur, wobble, -, opacity
uniform vec2 view;
out vec2 at;
flat out vec4 body, way;
void main() {
  vec2 ext = vec2(drop.z, drop.z * drop.w) + look.x + 1.5;
  at = corner * ext;
  body = drop;
  way = look;
  gl_Position = vec4((drop.xy + at) / view, 0, 1);
}`;
export const bokehDropFrag = `#version 300 es
precision highp float;
in vec2 at;
flat in vec4 body, way;
uniform sampler2D scene;
uniform vec2 view;
out vec4 o;
void main() {
  vec2 p = at / vec2(1.0, body.w);
  float a = atan(p.y, p.x);
  float r = body.z * (1.0 + 0.09 * sin(a * 2.0 + way.y) + 0.06 * sin(a * 3.0 + way.y * 2.3));
  // Gravity: fuller below than above.
  float c = way.x;
  p.x *= 1.0 + 0.22 * p.y / (r + c * 3.0);
  float d = length(p);
  float w = max(2.0 * min(r, c), 1.4);
  float k = smoothstep(0.0, 1.0, (r + c + 0.5 - d) / w) * way.w * smoothstep(1.4, 0.4, c / r) * r * r / ((r + c) * (r + c));
  vec2 n = p / max(r, 1.0);
  float q = min(dot(n, n), 1.0);
  vec2 home = body.xy / view * 0.5 + 0.5;
  // Refraction grows towards the rim, so the picture crowds there.
  vec2 bend = n * (0.55 + 0.9 * q * q) * vec2(0.34, 0.52);
  vec3 inside = textureLod(scene, clamp(mix(vec2(0.5, 0.42), home, 0.35) - bend, 0.01, 0.99), 0.0).rgb * 1.25;
  inside *= 1.0 - 0.85 * smoothstep(0.55, 1.0, q);
  // The lower lip collects light from the street, the way every photographed raindrop does.
  float lip = smoothstep(0.35, 0.85, q) * smoothstep(1.0, 0.86, q) * smoothstep(0.1, 0.9, -n.y);
  inside += textureLod(scene, clamp(home + vec2(n.x * 0.12, 0.16), 0.01, 0.99), 0.0).rgb * lip * 1.5;
  // Out of focus a drop is only a paler patch of what lies behind it.
  inside = mix(inside, textureLod(scene, home, 0.0).rgb * 0.85, smoothstep(0.15, 0.8, c / r));
  o = vec4(inside * k, k);
}`;

export const bokehDownFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform vec2 texel;
uniform float knee;
out vec4 o;
vec3 tap(vec2 d) {
  vec3 c = min(texture(src, uv + d * texel).rgb, 60.0);
  if (knee <= 0.0) return c;
  float m = max(c.r, max(c.g, c.b));
  return c * smoothstep(knee, knee * 3.0, m) * min(1.0, 9.0 / max(m, 0.001));
}
void main() {
  vec3 c = tap(vec2(0)) * 4.0 + (tap(vec2(-1, -1)) + tap(vec2(1, -1)) + tap(vec2(-1, 1)) + tap(vec2(1, 1))) * 2.0
    + tap(vec2(-2, 0)) + tap(vec2(2, 0)) + tap(vec2(0, 2)) + tap(vec2(0, -2));
  o = vec4(c / 16.0, 1.0);
}`;

/** Print: halation, tone curve, vignette, grain. */
export const bokehPrintFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D scene, glow;
uniform vec2 view;
uniform float gain, reel, bloom;
uniform vec3 night;
out vec4 o;
${glslKit}
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 curve(vec3 x) { return clamp(x * (2.51 * x + 0.03) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
void main() {
  vec2 p = (uv * 2.0 - 1.0) * view / length(view);
  vec3 c = texture(scene, uv).rgb;
  // Light that bounces off the film base comes back red: a tight warm halo on the hottest points only.
  vec2 e = 0.75 / vec2(textureSize(glow, 0));
  c += (texture(glow, uv - e).rgb + texture(glow, uv + e).rgb + texture(glow, uv + vec2(e.x, -e.y)).rgb + texture(glow, uv + vec2(-e.x, e.y)).rgb)
    * vec3(0.026, 0.0132, 0.0068) * bloom;
  c *= gain * (1.0 - 0.55 * smoothstep(0.25, 1.05, length(p)));
  // Very bright colours lose saturation, as they do on negative.
  float m = max(c.r, max(c.g, c.b));
  c = mix(c, vec3(m), 0.32 * smoothstep(1.2, 14.0, m));
  c = curve(c * 0.82 + night * 0.035);
  float l = dot(c, vec3(0.3, 0.55, 0.15));
  vec2 cell = floor(gl_FragCoord.xy / max(1.0, view.y / 420.0));
  float g = h21(cell + reel * vec2(17.0, 31.0)) + h21(cell * 1.7 + 9.0 + reel * vec2(5.0, 11.0)) - 1.0;
  vec3 s = toSrgb(c) + g * 0.042 * (0.35 + sqrt(l) * (1.0 - l));
  o = vec4(s + dither(gl_FragCoord.xy), 1.0);
}`;
