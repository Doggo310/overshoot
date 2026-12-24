import { glslKit } from '../../core';
import { WHIP_FLOOR } from './hall';

/** Bay to world to the wide view that everything is first drawn into. */
const whipCamera = `
uniform vec4 turn;            // cos, sin of the bay, mirrored or not
uniform vec3 eye;
uniform mat3 axes;
uniform vec4 window;          // the view: lowest and highest tangent, x and y
vec3 seen(vec3 p) {
  p.x *= turn.z;
  vec3 w = vec3(p.x * turn.x + p.z * turn.y, p.y, -p.x * turn.y + p.z * turn.x) - eye;
  return w * axes;
}
vec4 project(vec3 v) {
  vec2 k = 2.0 / (window.zw - window.xy);
  return vec4((v.xy - window.xy * v.z) * k - v.z, v.z * 1.002 - 0.1, v.z);
}`;

export const whipHallVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 pos;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec3 data;
out vec3 at;
out vec3 facing;
out vec3 what;
${whipCamera}
void main() {
  at = pos;
  facing = normal;
  what = data;
  gl_Position = project(seen(pos));
}`;

export const whipHallFrag = `#version 300 es
precision highp float;
in vec3 at;
in vec3 facing;
in vec3 what;
uniform sampler2D left;       // the picture on the left of the bay, and the one on its right
uniform sampler2D right;
uniform sampler2D dust;       // random grey, one per texel
uniform vec4 turn;
uniform vec3 near;            // the lens, in the bay's own coordinates
uniform vec4 hang;            // sin and cos of half the pitch, distance and half width of the pictures
uniform vec3 box;             // the light box in between: place
uniform vec4 boxed;           // cos, sin of its turn, half width, half height
uniform vec4 crop;            // the part of the picture it shows: offset, size
uniform vec4 tube[3];         // x, z, foot, head
uniform vec4 seat;            // the bench: place, half size
uniform vec4 door;            // x, half width, top, distance of the wall
uniform vec3 lamp;            // light of the hall, linear
uniform vec3 red;
uniform vec3 levels;          // picture shown (0 left, 1 right), highlights, stretch of a pixel sideways
uniform vec2 deep;            // levels of detail of the plates, spots on or off
out vec4 o;

float noise(vec2 p) {
  vec2 i = floor(p), f = p - i;
  return textureLod(dust, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0, 0.0).r;
}
/* A printed highlight on a light box is brighter than paper white. A resting frame cannot show it, a streak does. */
vec3 hot(vec3 c) { float m = max(c.r, max(c.g, c.b)); return c * (1.0 + levels.y * smoothstep(0.55, 1.0, m)); }
/* Sideways the view may be several times coarser than upwards: average across the width of a pixel. */
vec3 print(sampler2D s, vec2 uv, vec2 dx, vec2 dy) {
  if (levels.z < 1.05) return hot(textureGrad(s, uv, dx, dy).rgb);
  vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) c += hot(textureGrad(s, uv + dx * ((float(i) + 0.5) / 4.0 - 0.5), dx * 0.25, dy).rgb);
  return c * 0.25;
}
/* What a ray from the floor meets on an upright light box. xyz light, w how much of it. */
vec4 meet(vec3 p, vec3 r, vec3 c, vec2 ax, vec2 size) {
  vec2 n = vec2(ax.y, -ax.x);
  float down = dot(r.xz, n);
  float s = dot(c.xz - p.xz, n) / (abs(down) < 1e-4 ? 1e-4 : down);
  vec3 h = p + r * s - c;
  return vec4(dot(h.xz, ax) / size.x, h.y / size.y, s, 1.0);
}
vec3 mirrored(sampler2D pic, vec3 p, vec3 r, vec3 c, vec2 ax, vec2 size, vec4 part, float rough) {
  vec4 h = meet(p, r, c, ax, size);
  if (h.z <= 0.0) return vec3(0.0);
  float soft = 0.02 + rough * h.z * 0.09;
  float in_ = smoothstep(1.0 + soft, 1.0 - soft, abs(h.x)) * smoothstep(1.0 + soft * 2.2, 1.0 - soft * 2.2, abs(h.y));
  if (in_ <= 0.0) return vec3(0.0);
  vec2 uv = clamp(h.xy, -1.0, 1.0) * vec2(turn.z, -1.0) * 0.5 + 0.5;
  float lod = max(0.0, deep.x - 5.4 + log2(0.25 + h.z * rough * 1.3));
  vec3 sum = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 q = uv + vec2(0.0, (float(i) - 1.5) * soft * 0.5);
    sum += textureLod(pic, part.xy + clamp(q, 0.0, 1.0) * part.zw, lod).rgb;
  }
  return sum * 0.25 * in_;
}
/* Light arriving from a light box, as from a small bright patch in its middle. */
vec3 spill(sampler2D pic, vec3 p, vec3 n, vec3 c, vec2 ax, vec2 size, vec4 part) {
  vec3 d = c - p;
  float q = dot(d, d) + 0.6;
  vec3 l = d / sqrt(q);
  float give = max(0.0, dot(l.xz, vec2(ax.y, -ax.x)));
  return textureLod(pic, part.xy + part.zw * 0.5, deep.x - 1.0).rgb * (max(0.0, dot(l, n) + 0.12) * give * size.x * size.y * 1.3 / q);
}
/* The same for a glowing tube: the nearest point of it does most of the work. */
float beam(vec3 p, vec3 n, vec4 k) {
  vec3 c = vec3(k.x, clamp(p.y, k.z, k.w), k.y);
  c.y = mix(c.y, 0.5 * (k.z + k.w), 0.5);
  vec3 d = c - p;
  float q = dot(d, d) + 0.02;
  return max(0.0, dot(d / sqrt(q), n) + 0.05) * (k.w - k.z) / (sqrt(q) * (0.35 + q));
}

void main() {
  int kind = int(what.z + 0.5);
  // Direct3D wants every slope taken before the paths part.
  vec2 dx = dFdx(what.xy), dy = dFdy(what.xy);
  vec3 slope = fwidth(at);
  vec3 n = normalize(facing);
  vec3 to = at - near;
  float far = length(to);
  vec3 v = to / far;
  vec3 c = vec3(0.0);
  vec4 whole = vec4(0.0, 0.0, 1.0, 1.0);
  vec3 cl = vec3(-hang.x * hang.z, 0.0, hang.y * hang.z), cr = vec3(-cl.x, 0.0, cl.z);
  vec2 al = vec2(hang.y, hang.x), ar = vec2(hang.y, -hang.x), am = vec2(boxed.x, -boxed.y);
  if (kind == 8) {
    vec2 uv = vec2(what.x, 1.0 - what.y);
    c = levels.x < 0.5 ? print(left, uv, dx, dy) : print(right, uv, dx, dy);
    o = vec4(c, 1.0);
    return;
  }
  if (kind == 7) { 
    // Hot in the middle of the glass, pure at its edge.
    float m = pow(abs(dot(normalize(facing.xz), normalize(near.xz - at.xz))), 6.0);
    o = vec4(red * 26.0 + vec3(0.9, 0.5, 0.35) * m * 0.9, 1.0);
    return;
  }
  if (kind == 5) {
    vec2 uv = vec2(turn.z > 0.0 ? what.x : 1.0 - what.x, 1.0 - what.y);
    o = vec4(print(left, crop.xy + uv * crop.zw, dx * crop.zw, dy * crop.zw) * 0.8, 1.0);
    return;
  }
  if (kind == 6) {
    // The next room: a lamp hangs somewhere above the door, out of sight.
    vec3 d = vec3(door.x + door.y * 1.6, 0.95, door.w + 1.3) - at;
    float g = (0.25 + 0.75 * abs(dot(n, normalize(d)))) / (0.12 + dot(d, d) * 0.5);
    // Corners collect no light.
    g *= mix(0.35, 1.0, smoothstep(0.0, 0.5, at.y - (${WHIP_FLOOR.toFixed(2)}))) * mix(0.55, 1.0, smoothstep(0.0, 0.5, door.w + 2.4 - at.z + abs(n.z)));
    o = vec4(lamp * g * 0.8, 1.0);
    return;
  }
  if (dot(n, v) > 0.0) n = -n;
  float reds = 0.0;
  for (int i = 0; i < 3; i++) reds += beam(at, n, tube[i]);
  reds *= hang.z * hang.z / 62.0; // a smaller ring stands closer to its tubes
  if (kind == 1) {
    vec2 q = at.xz;
    float cloud = noise(q * 1.7) * 0.6 + noise(q * 5.3 + 7.0) * 0.4;
    float grit = noise(q * 46.0) * 0.5 + noise(q * 23.0) * 0.5;
    vec2 cell = abs(fract(q / vec2(1.6, 1.6) + vec2(0.5, 0.0)) - 0.5) * 1.6;
    vec2 wide = slope.xz + 0.004;
    float cut = max(smoothstep(wide.x + 0.006, 0.0, cell.x) * 0.012 / (wide.x + 0.008), smoothstep(wide.y + 0.006, 0.0, cell.y) * 0.012 / (wide.y + 0.008));
    float albedo = 0.16 * (0.72 + 0.4 * cloud) * (0.93 + 0.14 * grit);
    vec3 lit = spill(left, at, n, cl, al, vec2(hang.w, 1.0), whole) + spill(right, at, n, cr, ar, vec2(hang.w, 1.0), whole) + spill(left, at, n, box, am, boxed.zw, crop) * 0.8;
    lit += red * reds * 0.62;
    // Light falls out of the doorway.
    float z = door.w - q.y;
    lit += lamp * 1.1 * smoothstep(0.35 + z * 0.35, -0.1, abs(q.x - door.x - z * 0.12) - door.y) / (1.0 + z * z * 0.7);
    // Pools under the spots, close to the wall.
    lit += lamp * deep.y * 0.10 * exp(-z * z * 0.35);
    vec2 under = abs(q - seat.xy) - seat.zw;
    lit *= 1.0 - 0.85 * smoothstep(0.28, -0.05, length(max(under, 0.0)));
    c = lit * albedo;
    // Polished, but walked on: sharp near its foot, softer the higher the thing it mirrors.
    float rough = 0.5 + 0.55 * cloud;
    vec3 r = reflect(v, n);
    r.xz += (vec2(noise(q * 9.0), noise(q * 9.0 + 31.0)) - 0.5) * 0.02;
    vec3 m = mirrored(left, at, r, cl, al, vec2(hang.w, 1.0), whole, rough) + mirrored(right, at, r, cr, ar, vec2(hang.w, 1.0), whole, rough);
    m += mirrored(left, at, r, box, am, boxed.zw, crop, rough) * 0.8;
    for (int i = 0; i < 3; i++) {
      vec2 d = tube[i].xy - at.xz;
      float s = dot(d, normalize(r.xz));
      float side = dot(d, vec2(-r.z, r.x)) / length(r.xz);
      float h = at.y + r.y / length(r.xz) * s;
      float w = 0.016 + 0.05 * rough * s;
      m += red * (s > 0.0 ? 1.0 : 0.0) * 0.16 / w * exp(-side * side / (w * w)) * smoothstep(tube[i].w + w * 3.0, tube[i].w - w * 3.0, h);
    }
    // The bench hides what lies behind its mirror image.
    float hit = ((${WHIP_FLOOR.toFixed(2)}) + 0.26 - at.y) / max(r.y, 1e-3);
    vec2 above = abs(q + r.xz * hit * 0.8 - seat.xy) - seat.zw;
    m *= 1.0 - 0.9 * smoothstep(0.05, -0.03, max(above.x, above.y));
    float fresnel = 0.05 + 0.75 * pow(1.0 - max(0.0, -dot(v, n)), 3.0);
    c += m * fresnel * (1.0 - 0.75 * min(1.0, cut)) * (0.86 + 0.24 * cloud);
    c *= 1.0 - 0.6 * min(1.0, cut);
  } else if (kind == 2) {
    float rib = abs(fract(at.z / 1.1) - 0.5) * 2.0;
    float w = slope.z * 2.0;
    vec3 lit = spill(left, at, n, cl, al, vec2(hang.w, 1.0), whole) + spill(right, at, n, cr, ar, vec2(hang.w, 1.0), whole) + red * reds * 0.18;
    c = lit * 0.15 * mix(0.35, 1.0, smoothstep(0.62 - w, 0.62 + w, rib)) + lamp * 0.0015;
  } else if (kind == 3) {
    // Cast concrete, washed from the track above.
    vec2 q = at.xy;
    float cloud = noise(q * vec2(1.3, 0.9)) * 0.5 + noise(q * vec2(6.0, 3.0)) * 0.3 + noise(q * 31.0) * 0.2;
    vec2 cell = abs(fract((q + vec2(1.05, 1.24)) / vec2(2.1, 1.24)) - 0.5);
    vec2 wide = slope.xy / vec2(2.1, 1.24);
    float seam = max(smoothstep(0.5 - wide.x - 0.004, 0.5, cell.x) * 0.006 / (wide.x + 0.005), smoothstep(0.5 - wide.y - 0.006, 0.5, cell.y) * 0.008 / (wide.y + 0.007));
    float x = (fract(q.x / 1.05 + 0.5) - 0.5) * 1.05, d = 1.32 - q.y;
    float open = 0.16 + max(d, 0.0) * 0.52;
    float cone = d > -0.1 ? exp(-x * x / (open * open)) * 0.6 / (0.24 + d * d * 1.1) * smoothstep(-0.1, 0.35, d) : 0.0;
    float next = d > 0.0 ? exp(-(1.05 - abs(x)) * (1.05 - abs(x)) / (open * open)) * 0.6 / (0.24 + d * d * 1.1) * smoothstep(-0.1, 0.35, d) : 0.0;
    vec3 lit = lamp * ((cone + next) * deep.y + 0.02) + red * reds * 0.8;
    c = lit * 0.17 * (0.7 + 0.5 * cloud) * (1.0 - 0.7 * min(1.0, seam));
    c *= mix(0.45, 1.0, smoothstep(${WHIP_FLOOR.toFixed(2)}, ${(WHIP_FLOOR + 0.35).toFixed(2)}, q.y));
  } else {
    // Black steel: a soft sheen from the floor and whatever is lit nearby.
    float edge = pow(1.0 - abs(dot(v, n)), 3.0);
    vec3 r = reflect(v, n);
    vec3 lit = (spill(left, at, n, cl, al, vec2(hang.w, 1.0), whole) + spill(right, at, n, cr, ar, vec2(hang.w, 1.0), whole)) * 0.6 + red * reds * 0.2;
    c = lit * (0.05 + 0.3 * edge) + lamp * (0.004 + 0.10 * edge * smoothstep(-0.3, 0.8, r.y));
    if (what.y > 1.5) c += lamp * 0.016 + (levels.x < 0.5 ? textureLod(left, vec2(0.5), deep.x).rgb : textureLod(right, vec2(0.5), deep.x).rgb) * 0.03;
  }
  o = vec4(c, 1.0);
}`;

export const whipLampVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 pos;
layout(location = 1) in vec2 corner;
layout(location = 2) in vec4 look;
uniform vec2 dot_;            // the smallest a lamp may get, as a tangent
out vec2 q;
out vec3 glow;
${whipCamera}
void main() {
  vec3 v = seen(pos);
  q = corner;
  vec2 r = vec2(look.x) / max(v.z, 0.05);
  vec2 big = max(r, dot_);
  // A lamp smaller than a pixel keeps its light.
  glow = vec3(look.y * (r.x * r.y) / (big.x * big.y), look.z, look.w);
  vec4 c = project(v);
  c.xy += corner * big * 2.0 / (window.zw - window.xy) * v.z;
  gl_Position = v.z < 0.1 ? vec4(2.0, 2.0, 2.0, 1.0) : c;
}`;
export const whipLampFrag = `#version 300 es
precision highp float;
in vec2 q;
in vec3 glow;
uniform vec3 lamp;
uniform vec3 red;
uniform float power;
out vec4 o;
void main() {
  float d = dot(q, q);
  float a = max(0.0, 1.0 - d);
  float f = glow.z > 0.5 ? a * a / (1.0 + d * 14.0) : a * (2.0 - a);
  vec3 c = glow.y > 0.5 ? red : lamp * power;
  o = vec4(c * f * glow.x, 0.0);
}`;

/** Between two samples of the exposure the view is averaged along its own way, so that no step shows in a streak. */
export const whipCombFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D view;
uniform vec4 window;          // lowest tangent, size
uniform vec2 tangent;         // half the frame at this moment
uniform mat3 v1;
uniform float stride;         // half the time between two samples
out vec4 o;
void main() {
  vec2 e = window.xy + uv * window.zw;
  vec3 d = v1 * vec3(e / tangent, 1.0);
  vec2 way = (d.xy - e * d.z) * stride / window.zw;
  // A tent, two steps wide: neighbours overlap, so a turn that speeds up leaves no gaps between them.
  vec3 c = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float k = (float(i) + 0.5) / 4.0 - 1.0;
    c += textureLod(view, uv + way * k * 2.0, 0.0).rgb * (1.0 - abs(k));
  }
  o = vec4(c / 4.0, 1.0);
}`;

/** The exposure: every pixel follows its own path through the drawn view while the shutter is open. */
export const WHIP_MOST = 64;
export const whipFilmFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D view;       // the hall, linear light, drawn once per frame, wider than the frame
uniform sampler2D plate;      // the picture in front of the lens, for frames sharp enough to need it
uniform mat3 v0, v1, v2;      // frame to view, as a quadratic in time
uniform mat3 p0, p1, p2;      // frame to picture
uniform vec4 window;          // the view: lowest tangent, one over its size
uniform vec2 px;              // one over the size of the frame in pixels
uniform vec4 time;            // shutter, read-out, both as shares of the window -1..1; samples; share of the plate
uniform vec4 lens;            // barrel, blur radius x, y, vignette
uniform float loose;          // how far a sample may stray from its turn
uniform float crisp;          // slow enough to care about single pixels
uniform float level;          // out of focus, a coarser copy will do for each sample
out vec4 o;
${glslKit}
float grain(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
/* Catmull-Rom in five reads: a picture that drifts by less than a pixel keeps its small print. */
vec3 fine(vec2 at) {
  vec2 size = vec2(textureSize(plate, 0));
  vec2 q = at * size - 0.5;
  vec2 i = floor(q), f = q - i;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w = w1 + w2;
  vec2 a = (i - 0.5) / size, b = (i + 0.5 + w2 / w) / size, c = (i + 2.5) / size;
  vec4 sum = vec4(textureLod(plate, b, 0.0).rgb, 1.0) * w.x * w.y;
  sum += vec4(textureLod(plate, vec2(b.x, a.y), 0.0).rgb, 1.0) * w.x * w0.y;
  sum += vec4(textureLod(plate, vec2(b.x, c.y), 0.0).rgb, 1.0) * w.x * w3.y;
  sum += vec4(textureLod(plate, vec2(a.x, b.y), 0.0).rgb, 1.0) * w0.x * w.y;
  sum += vec4(textureLod(plate, vec2(c.x, b.y), 0.0).rgb, 1.0) * w3.x * w.y;
  return clamp(sum.rgb / sum.a, 0.0, 1.0);
}
void main() {
  vec2 p = uv * 2.0 - 1.0;
  float r2 = dot(p, p) * 0.5;
  p *= 1.0 + lens.x * (r2 - 0.25);
  float n = time.z;
  int count = int(n + 0.5);
  float j = count > 1 ? grain(gl_FragCoord.xy) : 0.5;
  float row = -p.y * time.y;
  vec3 sum = vec3(0.0);
  vec2 spin = vec2(cos(j * 6.2832), sin(j * 6.2832));
  for (int i = 0; i < ${WHIP_MOST}; i++) {
    if (i >= count) break;
    float s = float(i);
    float t = row + time.x * (2.0 * (s + 0.5 + (j - 0.5) * loose) / n - 1.0);
    // A golden-angle spiral over the lens, unrelated to the order in time.
    vec3 q = vec3(p, 1.0);
    if (lens.z > 0.0) {
      spin = vec2(spin.x * -0.737369 - spin.y * 0.675490, spin.x * 0.675490 + spin.y * -0.737369);
      q.xy += spin * sqrt(fract(s * 0.618034 + j)) * lens.yz;
    }
    vec3 e = v0 * q + t * (v1 * q + t * (v2 * q));
    vec3 c = textureLod(view, (e.xy / e.z - window.xy) * window.zw, level).rgb;
    if (time.w > 0.0) {
      vec3 h = p0 * q + t * (p1 * q + t * (p2 * q));
      vec2 m = h.xy / h.z;
      vec2 in_ = clamp((1.0 - abs(m)) * 0.5 / px + 0.5, 0.0, 1.0);
      float w = time.w * in_.x * in_.y;
      if (w > 0.0) {
        vec2 at = vec2(m.x, -m.y) * 0.5 + 0.5;
        vec3 print = textureLod(plate, at, level).rgb;
        if (crisp > 0.0) print = mix(print, fine(at), crisp);
        c = mix(c, print, w);
      }
    }
    sum += c;
  }
  vec3 c = sum / n;
  c *= 1.0 - lens.w * r2 * r2;
  // More than white: the hue goes last, and slowly.
  float top = max(c.r, max(c.g, c.b));
  if (top > 1.0) c = mix(c / top, vec3(1.0), 1.0 - 1.0 / (1.0 + 0.014 * (top - 1.0)));
  o = vec4(toSrgb(c) + dither(gl_FragCoord.xy), 1.0);
}`;

export const whipRestFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D plate;
out vec4 o;
${glslKit}
void main() { o = vec4(toSrgb(texture(plate, vec2(uv.x, 1.0 - uv.y)).rgb), 1.0); }`;
