import { glslKit } from '../../core';
import { DOMINO_LANE } from './field';

/** Where a point of a slab is: hinge on the floor, lean about the lower front edge (or the back one when it tips backwards). */
const stand = `
uniform vec3 body;                 // half width, thickness, height
vec3 leaned(vec3 p, vec4 seat, float a) {
  float back = a < 0.0 ? body.y : 0.0, c = cos(a), s = sin(a), y = p.y + back;
  vec2 q = vec2(y * c + p.z * s - back, -y * s + p.z * c);
  float cy = cos(seat.w), sy = sin(seat.w);
  return vec3(seat.x + p.x * cy - q.x * sy, seat.y + p.x * sy + q.x * cy, q.y);
}`;

const eye = `
uniform vec3 eye, camR, camU, camF;
uniform vec4 lens;                 // scale x, y; near, far
vec4 seen(vec3 p, vec3 e, vec3 r, vec3 u, vec3 f) {
  vec3 d = p - e;
  float w = dot(d, f), n = lens.z, k = lens.w;
  return vec4(dot(d, r) * lens.x, dot(d, u) * lens.y, (w * (k + n) - 2.0 * k * n) / (k - n), w);
}`;

export const dominoVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 corner;   // -1..1, 0..1, 0..1 of the slab
layout(location = 1) in vec3 face;
layout(location = 2) in vec4 seat;     // x, y, lean, yaw
layout(location = 3) in vec4 more;     // turning speed, where the one behind rests on it, how upright its neighbours are, tint
uniform float open;                    // seconds the shutter is open
uniform vec3 eye2, camR2, camU2, camF2;
${stand}${eye}
out vec3 at, local, normal;
out vec3 now, then;
out vec3 extra;
void main() {
  vec3 p = vec3(corner.x * body.x, corner.y * body.y, corner.z * body.z);
  at = leaned(p, seat, seat.z);
  float c = cos(seat.z), n = sin(seat.z), cy = cos(seat.w), sy = sin(seat.w);
  vec2 q = vec2(face.y * c + face.z * n, -face.y * n + face.z * c);
  normal = vec3(face.x * cy - q.x * sy, face.x * sy + q.x * cy, q.y);
  local = p;
  extra = more.yzw;
  vec4 clip = seen(at, eye, camR, camU, camF);
  float turned = more.x * open;
  vec4 was = seen(leaned(p, seat, seat.z - turned), eye2, camR2, camU2, camF2);
  now = clip.xyw;
  then = was.xyw;
  gl_Position = clip;
}`;

/** The studio, the light on every surface, the shadow. */
const studio = `
uniform vec3 toLight, red;
uniform vec4 pool;                 // middle of the light on the floor, its reach, how strong
uniform vec4 blur;                 // focus distance, how fast things go soft, most of it, pixels per unit of clip
uniform vec4 shadeX, shadeY, shadeZ; // world to shadow map
uniform float soft;                // how wide the lamp is
uniform highp sampler2DShadow shadow;
uniform highp sampler2D depths;
uniform sampler2D crowd;           // how upright the slabs are, lane by row
uniform vec4 block;                // lanes, rows, first row's y, spacing
uniform vec3 white;
/* x = how much of the floor is taken, y = by slabs that lie there with their back up */
vec2 held(vec2 p) {
  vec2 q = vec2(p.x / ${DOMINO_LANE.toFixed(4)} + 0.5 * block.x, (p.y - block.z) / block.w + 0.5), e = clamp(min(q, block.xy - q) + 0.5, 0.0, 1.0);
  return textureLod(crowd, q / block.xy, 0.0).rg * e.x * e.y;
}
float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float lit(vec3 p, vec3 n) {
  vec3 q = p + n * 0.012;
  // A surface that the lamp only grazes drops away under a wide circle: allow for that, or it shades itself.
  float nl = max(dot(n, toLight), 0.05), tilt = min(sqrt(1.0 - nl * nl) / nl, 4.0) * length(shadeZ.xyz);
  vec3 s = vec3(dot(shadeX, vec4(q, 1.0)), dot(shadeY, vec4(q, 1.0)), min(dot(shadeZ, vec4(q, 1.0)), 0.9995));
  vec2 per = vec2(length(shadeX.xyz), length(shadeY.xyz));
  float turn = 6.2832 * noise(gl_FragCoord.xy), sum = 0.0, deep = 0.0;
  mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
  for (int i = 0; i < LOOKS; i++) {
    float a = 6.2832 / float(LOOKS) * float(i);
    float z = textureLod(depths, s.xy + spin * vec2(cos(a), sin(a)) * soft * 0.7 * per, 0.0).r;
    float hit = step(z, s.z - 0.0012 - soft * 0.7 * tilt);
    sum += hit; deep += hit * (s.z - z);
  }
  float far = sum > 0.0 ? deep / sum / length(shadeZ.xyz) : 0.3;
  float r = clamp(far * soft, 0.012, 0.3);
  float got = 0.0;
  for (int i = 0; i < TAPS; i++) {
    float k = (float(i) + 0.5) / float(TAPS), a = float(i) * 2.39996;
    got += textureLod(shadow, vec3(s.xy + spin * vec2(cos(a), sin(a)) * sqrt(k) * r * per, s.z - 0.0010 - min(sqrt(k) * r, 0.12) * tilt), 0.0);
  }
  return got / float(TAPS);
}
float falloff(vec2 p) { vec2 d = (p - pool.xy) / pool.z; float k = 1.0 / (1.0 + dot(d, d)); return 0.16 + 0.84 * k * k; }
float edge(float x, float a, float w) { return smoothstep(a - w, a + w, x); }
/* What a polished face sees: the lamp behind, a long box above, a paler wall in front, the red floor below. */
vec3 room(vec3 p, vec3 r, float rough) {
  vec3 side = normalize(vec3(toLight.y, -toLight.x, 0.0));
  float w = 0.05 + rough;
  vec2 k = vec2(dot(r, side), r.z);
  float ahead = dot(r, toLight);
  float lamp = edge(k.x, -0.42, w) * edge(-k.x, -0.42, w) * edge(k.y, 0.10, 0.06 + 0.5 * rough) * edge(-k.y, -0.80, w) * step(0.0, ahead);
  float top = edge(r.z, 0.72, w) * edge(-r.x, -0.30, w) * edge(r.x, -0.62, w);
  float front = edge(r.y, 0.25, 0.3 + w) * edge(r.z, 0.05, w) * edge(-r.z, -0.55, 0.2 + w);
  vec3 up = vec3(lamp * 3.4 + top * 1.5 + front * 0.16 + 0.018);
  float down = clamp(-r.z / 0.08, 0.0, 1.0);
  if (r.z < -0.02) {
    vec2 q = p.xy + r.xy * (p.z / max(-r.z, 0.05));
    vec2 who = held(q);
    vec3 below = red * (1.0 - 0.96 * who.x) + white * who.y * 0.9;
    up = mix(up, below * falloff(q) * pool.w * 0.7, down);
  }
  return up;
}`;

const finishOut = `
layout(location = 0) out vec4 colour;
layout(location = 1) out vec4 moved;
void leave(vec3 c, float dist, vec3 now, vec3 then) {
  float coc = clamp((dist - blur.x) / dist * blur.y, -blur.z, blur.z);
  vec2 v = (now.xy / now.z - then.xy / max(then.z, 0.05)) * blur.w * vec2(aspect, 1.0);
  float l = length(v);
  v *= min(1.0, 40.0 / max(l, 0.001));
  colour = vec4(sqrt(clamp(c, 0.0, 1.0)), 0.5 + 0.5 * coc / max(blur.z, 0.001));
  moved = vec4(v / 80.0 + 0.50196, 0.0, 1.0);
}`;

const shoulder = `vec3 shoulder(vec3 c) { return mix(c, 0.76 + 0.24 * (1.0 - exp(-(c - 0.76) / 0.24)), step(0.76, c)); }`;

export const dominoFrag = (taps: number) => `#version 300 es
precision highp float;
#define TAPS ${taps}
#define LOOKS ${taps > 6 ? 5 : 3}
in vec3 at, local, normal;
in vec3 now, then;
in vec3 extra;
uniform vec3 eye, camF, black, body;
uniform float aspect, polish, seam;
${studio}${finishOut}${shoulder}
void main() {
  vec3 n = normalize(normal), v = normalize(eye - at);
  /* the lacquer is only on the back, up to the edge */
  float wide = fwidth(local.y) + 0.0005;
  float paint = smoothstep(-wide, wide, -body.y + 0.006 - local.y);
  float nl = max(dot(n, toLight), 0.0), high = clamp(at.z / 0.95, 0.0, 1.0);
  float sun = nl > 0.0 ? lit(at, n) : 0.0;
  float glow = falloff(at.xy) * pool.w;
  /* light that finds its way down between the rows */
  float open_ = mix(1.0, 0.16 + 0.84 * high * high, clamp(extra.y, 0.0, 1.0));
  float tucked = 1.0 - 0.62 * paint * exp(-max(local.z - extra.x, 0.0) * 9.0) * step(-0.5, extra.x);
  float sky = (0.30 + 0.70 * clamp(n.z * 0.7 + 0.3, 0.0, 1.0) + 0.7 * max(n.y, 0.0)) * open_ * tucked;
  vec3 base = mix(black, white, paint) * (1.0 + extra.z);
  vec3 bounce = red * (0.34 * clamp(0.5 - 0.5 * n.z, 0.0, 1.0) * (1.0 - 0.7 * extra.y));
  vec3 c = base * (vec3(sun * nl * 1.45 * glow) + (vec3(0.30 * sky) + bounce * open_) * glow);
  /* From far away the gap between two lanes is thinner than a pixel: the slabs are drawn a little too wide and it is painted in. */
  float px = fwidth(local.x) + 0.0001, e = body.x - abs(local.x);
  float slit = clamp(min(e + 0.5 * px, seam) - max(e - 0.5 * px, 0.0), 0.0, px) / px * step(abs(normal.x), 0.5);
  c = mix(c, min(c, red * mix(0.03, 0.12, sun) * glow), slit);
  /* polish */
  float rough = mix(0.34, 0.05, polish) + 0.08 * paint;
  vec3 r = reflect(-v, n);
  float f = 0.045 + 0.955 * pow(1.0 - max(dot(n, v), 0.0), 5.0) * (1.0 - 0.6 * rough);
  c += room(at, r, rough) * f * glow * mix(0.35, 1.0, open_) * tucked * (0.45 + 0.55 * polish) * (1.0 - slit);
  /* the lamp's own highlight, kept off by whatever stands before it */
  vec3 h = normalize(v + toLight);
  float a2 = rough * rough * rough * rough + 0.004, d = max(dot(n, h), 0.0), q = d * d * (a2 - 1.0) + 1.0;
  c += vec3(sun * nl * glow * f * 0.5 * min(a2 / (3.1416 * q * q), 40.0) * 0.35);
  leave(shoulder(c), dot(at - eye, camF), now, then);
}`;

export const dominoFloorVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;
uniform vec3 eye2, camR2, camU2, camF2;
uniform vec4 reach;                // middle and half size of the piece of floor that is drawn
${eye}
out vec3 at, now, then;
void main() {
  at = vec3(reach.xy + corner * reach.zw, 0.0);
  vec4 clip = seen(at, eye, camR, camU, camF);
  now = clip.xyw;
  then = seen(at, eye2, camR2, camU2, camF2).xyw;
  gl_Position = clip;
}`;

export const dominoFloorFrag = (taps: number) => `#version 300 es
precision highp float;
#define TAPS ${taps}
#define LOOKS ${taps > 6 ? 5 : 3}
in vec3 at, now, then;
uniform vec3 eye, camF;
uniform float aspect, sheen;
uniform vec3 haze;
uniform float hazy;
${studio}${finishOut}${shoulder}
void main() {
  vec3 n = vec3(0.0, 0.0, 1.0), v = normalize(eye - at);
  float glow = falloff(at.xy) * pool.w;
  float near = held(at.xy).x;
  float sun = lit(at, n);
  vec3 c = red * glow * (sun * toLight.z * 1.55 + 0.30 * (1.0 - 0.86 * near));
  vec3 r = reflect(-v, n);
  float f = 0.03 + 0.10 * pow(1.0 - max(v.z, 0.0), 4.0);
  c += room(at, r, 0.42) * f * glow * sheen * (1.0 - 0.8 * near) * 0.4;
  float dist = dot(at - eye, camF);
  c = mix(c, haze, smoothstep(hazy, hazy * 3.5, dist));
  leave(shoulder(c), dist, now, then);
}`;

export const dominoShadeVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 corner;
layout(location = 2) in vec4 seat;
uniform vec4 shadeX, shadeY, shadeZ;
${stand}
void main() {
  vec4 p = vec4(leaned(vec3(corner.x * body.x, corner.y * body.y, corner.z * body.z), seat, seat.z), 1.0);
  gl_Position = vec4(vec3(dot(shadeX, p), dot(shadeY, p), dot(shadeZ, p)) * 2.0 - 1.0, 1.0);
}`;
export const dominoShadeFrag = `#version 300 es
precision highp float;
void main() {}`;

/** The longest way and the widest blur in every 8 x 8 pixels, so that a sharp pixel knows who smears over it. */
export const dominoTileFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D plain, moves;
uniform vec2 texel;
void main() {
  vec2 v = vec2(0.0);
  float near = 0.0, most = 0.0;
  for (int j = 0; j < 5; j++) for (int i = 0; i < 5; i++) {
    vec2 p = uv + (vec2(float(i), float(j)) - 2.0) * 3.0 * texel;
    vec2 m = textureLod(moves, p, 0.0).rg - 0.50196;
    float c = textureLod(plain, p, 0.0).a * 2.0 - 1.0;
    if (dot(m, m) > dot(v, v)) v = m;
    near = max(near, -c);
    most = max(most, abs(c));
  }
  o = vec4(v + 0.50196, near, most);
}`;

/** Lens and shutter in one: every pixel gathers along its own way and across its own circle. */
export const dominoOutFrag = (taps: number) => `#version 300 es
precision highp float;
#define TAPS ${taps}
#define CAREFUL ${taps > 20}
#define SOFTER ${taps > 20 ? '0.0' : '0.6'}
#define JITTER ${taps > 20 ? '0.0' : '0.5'}
in vec2 uv; out vec4 o;
uniform sampler2D plain, moves, tiles;
uniform vec4 frame;                // texel size, widest circle in px, 0..1 how much of it all
uniform float hard;                // 1 = drawn without multisampling
${glslKit}
float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec4 me = textureLod(plain, uv, 0.0), tile = textureLod(tiles, uv, 0.0);
  vec2 way = (tile.xy - 0.50196) * 80.0 * frame.w;
  if (dot(way, way) < 0.36) way = vec2(0.0);
  float mine = abs(me.a * 2.0 - 1.0) * frame.z, near = tile.z * frame.z, r = max(mine, near);
  vec3 c = me.rgb * me.rgb;
  if (r > 0.6 || dot(way, way) > 1.0) {
    float total = 0.4, jit = (noise(gl_FragCoord.xy) - 0.5) * JITTER, run = length(way);
    vec2 own = (textureLod(moves, uv, 0.0).rg - 0.50196) * 80.0 * frame.w;
    // Few taps on coarser copies of the picture: no grain, no gaps.
    float lod = SOFTER + log2(max(1.0, max(3.6 * r / sqrt(float(TAPS)), 0.7 * run / float(TAPS))));
    me = textureLod(plain, uv, lod * clamp(r - 0.6, 0.0, 1.0));
    c = me.rgb * me.rgb * total;
    for (int i = 0; i < TAPS; i++) {
      // Evenly along the way, all over the circle.
      float along = (float(i) + 0.5 + jit) / float(TAPS) - 0.5, a = float(i) * 2.39996, ring = sqrt(fract(float(i) * 0.618034 + 0.31)) * r;
      vec2 d = vec2(cos(a), sin(a)) * ring + way * along, p = uv + d * frame.xy;
      vec4 s = textureLod(plain, p, lod);
      vec2 m = CAREFUL ? (textureLod(moves, p, 0.0).rg - 0.50196) * 80.0 * frame.w : own;
      float theirs = s.a * 2.0 - 1.0, wide = abs(theirs) * frame.z;
      // Somebody else's light reaches this far only if their circle does, or their way; what is behind and sharp stays out.
      float reach = clamp((theirs < 0.0 ? wide : min(wide, mine)) - ring + 1.0, 0.0, 1.0);
      float walk = !CAREFUL ? 1.0 : clamp(max(length(m), length(own)) - abs(along) * run + 0.5, 0.0, 1.0);
      float w = reach * (run > 0.0 ? walk : 1.0);
      c += s.rgb * s.rgb * w;
      total += w;
    }
    c /= total;
  } else if (hard > 0.5) {
    // No multisampling on this device: soften the stairs along whatever edge runs through here.
    vec3 lum = vec3(0.35, 0.55, 0.10);
    float nw = dot(textureLod(plain, uv + vec2(-1.0, 1.0) * frame.xy, 0.0).rgb, lum), ne = dot(textureLod(plain, uv + frame.xy, 0.0).rgb, lum);
    float sw = dot(textureLod(plain, uv - frame.xy, 0.0).rgb, lum), se = dot(textureLod(plain, uv + vec2(1.0, -1.0) * frame.xy, 0.0).rgb, lum), here = dot(me.rgb, lum);
    float lo = min(here, min(min(nw, ne), min(sw, se))), hi = max(here, max(max(nw, ne), max(sw, se)));
    if (hi - lo > 0.05) {
      vec2 d = vec2((nw + ne) - (sw + se), (ne + se) - (nw + sw));
      d.x = -d.x;
      float ease = 1.0 / (min(abs(d.x), abs(d.y)) + max((nw + ne + sw + se) * 0.03, 0.008));
      d = clamp(d * ease, -6.0, 6.0) * frame.xy;
      vec3 a = 0.5 * (textureLod(plain, uv - d / 6.0, 0.0).rgb + textureLod(plain, uv + d / 6.0, 0.0).rgb);
      vec3 b = 0.5 * a + 0.25 * (textureLod(plain, uv - d * 0.5, 0.0).rgb + textureLod(plain, uv + d * 0.5, 0.0).rgb);
      float l = dot(b, lum);
      a = l < lo || l > hi ? a : b;
      c = a * a;
    }
  }
  o = vec4(toSrgb(c) + dither(gl_FragCoord.xy), 1.0);
}`;
