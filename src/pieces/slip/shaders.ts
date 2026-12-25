import { glslKit } from '../../core';

/** The paper between its rungs: a cubic B-spline along each rail, a straight line across. */
const slipSurface = `
layout(location = 0) in vec2 at;        // across 0..1, along 0..1
uniform sampler2D nodes;                // per strip four rows: left and right rail, their speeds
uniform float base, step1, reach, moment;
uniform vec3 eye, right, up, ahead;
uniform vec2 mid, zoom;
uniform vec3 rip;                       // how far the tear has come, from which side, where the paper was cut
uniform vec2 outward;                   // the way the slot points
uniform float ear;                      // how far the lower right corner stands off, to be taken
uniform float flip;                     // how far the edge that has come free bends forward
vec3 rail(float r, float line, out vec3 dir, out vec3 speed) {
  float i = floor(r), f = r - i, g = 1.0 - f;
  int c = int(i) + 1, row = int(base + line + 0.5);
  vec3 a = texelFetch(nodes, ivec2(c - 1, row), 0).xyz, b = texelFetch(nodes, ivec2(c, row), 0).xyz;
  vec3 d = texelFetch(nodes, ivec2(c + 1, row), 0).xyz, e = texelFetch(nodes, ivec2(c + 2, row), 0).xyz;
  dir = (-g * g * a + (3.0 * f * f - 4.0 * f) * b + (1.0 + 2.0 * f - 3.0 * f * f) * d + f * f * e) * 0.5;
  speed = mix(texelFetch(nodes, ivec2(c, row + 2), 0).xyz, texelFetch(nodes, ivec2(c + 1, row + 2), 0).xyz, f);
  return (g * g * g * a + (3.0 * f * f * f - 6.0 * f * f + 4.0) * b + (1.0 + 3.0 * f + 3.0 * f * f - 3.0 * f * f * f) * d + f * f * f * e) / 6.0;
}
void sheet(out vec3 p, out vec3 along, out vec3 across, out vec3 speed, out vec2 su) {
  float s = at.y * reach, r = s / step1;
  vec3 d0, d1, v0, v1, l = rail(r, 0.0, d0, v0), q = rail(r, 1.0, d1, v1);
  p = mix(l, q, at.x); along = mix(d0, d1, at.x); across = q - l; speed = mix(v0, v1, at.x);
  // Paper that has just left the roll is a little hollow across.
  float bow = 0.018 * smoothstep(0.0, 0.5, rip.z - s), x = at.x * 2.0 - 1.0;
  vec3 n = normalize(cross(across, along));
  p += n * bow * (x * x - 0.33);
  across += n * bow * 4.0 * x;
  // While it tears, the part that still holds is held where it was.
  if (rip.x < 1.0) {
    float w = rip.y < 0.0 ? at.x : 1.0 - at.x, k = smoothstep(rip.x - 0.02, rip.x + 0.16, w) * exp(-(rip.z - s) * 6.0);
    vec3 was = vec3(at.x - 0.5, -(rip.z - s) * outward.x, (rip.z - s) * outward.y);
    p = mix(p, was, k);
    along = mix(along, vec3(0.0, outward.x, -outward.y) * step1, k);
    across = mix(across, vec3(1.0, 0.0, 0.0), k);
    speed *= 1.0 - k;
  }
  if (ear > 0.0) {
    float d = clamp(1.0 - (1.0 - at.x + max(s - 0.075, 0.0)) / 0.3, 0.0, 1.0), k = 0.13 * d * d * ear, k1 = 0.26 * d / 0.3 * ear;
    vec3 a = normalize(along), c = normalize(across);
    p += n * k + (a - c) * k * 0.45;
    along -= n * k1 * step1;
    across += n * k1;
  }
  if (flip != 0.0) {
    float past = rip.x - (rip.y < 0.0 ? at.x : 1.0 - at.x), k = flip * smoothstep(0.0, 0.3, past) * exp(-(rip.z - s) * 8.0);
    vec3 a = normalize(along);
    p += (n * 0.13 - a * 0.05) * k;
    along += (n * 1.04 - a * 0.3) * k * step1;
  }
  p += speed * moment;
  su = vec2(at.x, s);
}
vec4 seen(vec3 p) {
  vec3 q = p - eye;
  float far = dot(q, ahead), d = length(eye);
  return vec4((mid.x * 2.0 - 1.0) * far + 2.0 * zoom.x * dot(q, right), (1.0 - mid.y * 2.0) * far + 2.0 * zoom.y * dot(q, up), ((far - d) / 3.5) * far, far);
}
`;

/** Where the paper gives way: never along a line. Positive is below the teeth. */
const slipTorn = `
float slipHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float slipNoise(float x, float k) { float i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); return mix(slipHash(vec2(i, k)), slipHash(vec2(i + 1.0, k)), f); }
float slipEdge(float u, float seed, float bite) {
  float away = slipNoise(u * 3.1 + 0.3, seed) * 0.62 + slipNoise(u * 8.0, seed + 3.0) * 0.38;
  away = smoothstep(0.25, 0.85, away);
  float teeth = abs(fract(u * 46.0) - 0.5) * 2.0;
  float rough = slipNoise(u * 110.0, seed + 5.0) * 0.6 + slipNoise(u * 260.0, seed + 7.0) * 0.4;
  return 0.006 + away * 0.042 + mix(0.5, teeth, bite) * 0.011 * (1.0 - 0.75 * away) + mix(0.5, rough, bite) * (0.003 + 0.007 * away);
}
`;
const slipFlagged = `
/** A flag stands beside the lamp. Its edge is straight; what it falls on is not. */
float slipFlag(vec3 p, vec3 lamp, vec4 flag) {
  vec3 d = p - lamp;
  return flag.w < 0.0 ? 1.0 : mix(flag.w, 1.0, smoothstep(-0.006, 0.006, dot(d / length(d), flag.xyz)));
}
`;

export const slipVert = `#version 300 es
precision highp float;
precision highp sampler2D;
${slipSurface}
out vec3 pos, nrm, cross0;
out vec2 su;
void main() {
  vec3 p, along, across, speed;
  sheet(p, along, across, speed, su);
  pos = p;
  nrm = normalize(cross(across, along));
  cross0 = normalize(across);
  gl_Position = seen(p);
}`;

export const slipFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec3 pos, nrm, cross0;
in vec2 su;
uniform sampler2D print, near1, near2;
uniform vec3 eye, lamp, paper, ink, accent, rip;
uniform vec4 field;                     // the shadow map: centre and half size on the wall
uniform vec3 hot;                       // the coloured rows, and where they begin
uniform vec2 tall;                      // length of the print and of the visible paper
uniform vec4 flagged;                   // the edge of the flag, and how much light gets past it
uniform vec4 pinch;                     // where the hand holds it (across, along), how hard, which edge carries it
uniform float bite;                     // teeth a shutter would not see
uniform float seed, lip, wall, dim, expo, off;     // off: this is the part that was torn away
out vec4 o;
${glslKit}${slipTorn}${slipFlagged}
void main() {
  float u = su.x, s = su.y;
  /* ---- both ends are torn ---- */
  float foot = 1.0, head = 1.0;
  if (s < 0.1) foot = s - 0.075 + slipEdge(u, seed, bite);
  float behind = rip.x - (rip.y < 0.0 ? u : 1.0 - u);       // how far the tear is past this place
  if (off > 0.5 && rip.z - s < 0.1 && behind > 0.0) head = rip.z - s - slipEdge(u, seed, bite) * smoothstep(0.0, 0.1, behind);
  if (off < 0.5 && behind < 0.0) foot = -1.0;               // still one sheet: the other part is drawn
  float px = max(fwidth(s), 1e-5);
  float rim = min(u, 1.0 - u) / max(fwidth(u), 1e-5);
  float cover = clamp(foot / px + 0.5, 0.0, 1.0) * clamp(rim + 0.35, 0.0, 1.0);
  cover *= clamp(head / px + 0.5, 0.0, 1.0);
  if (cover < 0.02) discard;

  vec3 V = normalize(eye - pos), N = normalize(nrm), A = normalize(cross0);
  bool back = dot(N, V) < 0.0;
  /* folds between the corner that carries the pull and the fingers */
  if (pinch.z > 0.01) {
    vec2 corner = vec2(pinch.w < 0.0 ? 0.03 : 0.97, tall.y), here = vec2(u, s), to = pinch.xy - corner;
    float len = max(length(to), 0.05);
    vec2 d = to / len, q = here - corner;
    float a = dot(q, d) / len, x = dot(q, vec2(-d.y, d.x)), w = 0.035 + 0.10 * clamp(a, 0.0, 1.0);
    float body = smoothstep(-0.05, 0.12, a) * (1.0 - smoothstep(0.75, 1.15, a)), k = x / w;
    float tilt = (sin(k * 2.6 + 0.6) * 0.75 + sin(k * 5.3 + 2.0) * 0.3) * exp(-k * k * 0.32) * body;
    // and a hard crease along the teeth, on the side that has no pull on it
    float slack = pinch.w < 0.0 ? u : 1.0 - u, e = (tall.y - s) - 0.05 - 0.09 * slack;
    vec3 B = normalize(cross(N, A));
    N = normalize(N + (A * -d.y + B * d.x) * tilt * 1.5 * pinch.z + B * exp(-e * e * 900.0) * sign(e) * 0.75 * pinch.z * smoothstep(0.1, 0.7, slack));
  }
  if (back) N = -N;

  vec3 L = lamp - pos;
  float far2 = dot(L, L);
  L /= sqrt(far2);
  float fall = dot(lamp, lamp) / far2;
  /* what stands between this place and the lamp: more paper, or the cutter */
  vec3 Lw = normalize(lamp - vec3(field.xy, wall));
  vec2 m = (pos.xy - Lw.xy / Lw.z * (pos.z - wall) - field.xy) / field.zw * 0.5 + 0.5;
  vec3 c = mix(texture(near1, m).xyz, texture(near2, m).xyz, 0.3);
  float mean = c.y / max(c.x, 1e-3), gap = max(mean - (pos.z - wall) - 0.03, 0.0);
  float vary = max(c.z / max(c.x, 1e-3) - mean * mean, 4e-4);
  float lit = gap > 0.0 ? smoothstep(0.1, 1.0, vary / (vary + gap * gap)) : 1.0;
  float under = -pos.y, reach = 0.6 * lip * L.y / max(L.z, 0.15);
  lit *= smoothstep(reach * 0.1, reach * 2.2 + 0.012, under + 0.004);
  lit *= slipFlag(pos, lamp, flagged);
  float ao = 1.0 - 0.45 * exp(-max(under, 0.0) * 26.0);

  float nl = dot(N, L), wrap = max(nl + 0.12, 0.0) / 1.12;
  vec3 side = normalize(vec3(-lamp.x, 0.1 * lamp.y, lamp.z * 0.9));
  float light = wrap * fall * lit * expo + (0.15 + 0.06 * N.y + 0.1 * max(dot(N, side), 0.0)) * ao;
  light += max(-nl, 0.0) * fall * 0.62 * lit * expo;                              // thin enough to let some through

  /* ---- print ---- */
  vec2 at = vec2(back ? u : u, 1.0 - s / tall.x);
  float bare = dot(texture(print, at, -0.6).rgb, vec3(0.299, 0.587, 0.114)), black = 1.0 - bare * bare;
  // heat is never quite even along the rows of the print head
  black *= 0.994 + 0.006 * (0.5 + 0.5 * sin(s * 610.0 + 2.0 * sin(s * 97.0)));
  vec3 dye = s > hot.x && s < hot.y && u > hot.z && dim < 0.5 ? accent : ink;
  vec3 sheet = back ? paper * 0.93 : paper;
  vec3 col = mix(sheet, dye, back ? black * 0.055 : black) * light;

  /* the coated side has a soft sheen, the other has none */
  vec3 H = normalize(L + V);
  float nh = max(dot(N, H), 0.0), fres = 0.04 + 0.96 * pow(max(1.0 - dot(N, V), 0.0), 5.0);
  float shine = pow(nh, 38.0) * 0.9 + pow(nh, 9.0) * 0.05;
  col += vec3(shine * fres * fall * lit * expo * (back ? 0.15 : 1.0)) * max(nl, 0.0);
  float torn = min(foot, head);
  col *= 1.0 - 0.16 * (1.0 - smoothstep(0.0, 0.004, torn));                 // fibres
  col = mix(col, vec3(dot(col, vec3(0.3, 0.6, 0.1))) * 0.34, dim);
  // white paper stops short of white light
  float top = max(col.r, max(col.g, col.b));
  col *= top > 0.7 ? (0.7 + 0.28 * (1.0 - exp(-(top - 0.7) / 0.28))) / top : 1.0;
  o = vec4(col * cover, cover);
}`;

/** How fast every part of the picture moves, in stage fractions per second. */
export const slipRushVert = `#version 300 es
precision highp float;
precision highp sampler2D;
${slipSurface}
out vec2 rush;
out vec2 su;
void main() {
  vec3 p, along, across, speed;
  sheet(p, along, across, speed, su);
  vec4 a = seen(p), b = seen(p + speed * 0.004);
  rush = (b.xy / b.w - a.xy / a.w) * 0.5 / 0.004;
  gl_Position = a;
}`;
export const slipRushFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 rush;
in vec2 su;
uniform vec3 rip;
out vec4 o;
void main() { o = vec4(clamp(rush, -30.0, 30.0), 0.0, 1.0) * step(0.03, su.y); }`;

/** Seen from the lamp: where the shadow falls on the wall, and from how high. */
export const slipCastVert = `#version 300 es
precision highp float;
precision highp sampler2D;
${slipSurface}
uniform vec3 lamp;
uniform vec4 field;
uniform float wall;
out float high;
out vec2 su;
void main() {
  vec3 p, along, across, speed;
  sheet(p, along, across, speed, su);
  high = p.z - wall;
  vec3 L = normalize(lamp - vec3(field.xy, wall));
  gl_Position = vec4((p.xy - L.xy / L.z * high - field.xy) / field.zw, clamp(-high * 0.3, -1.0, 1.0), 1.0);
}`;
export const slipCastFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in float high;
in vec2 su;
out vec4 o;
void main() { float h = max(high, 0.0); o = vec4(1.0, h, h * h, 1.0) * step(0.05, su.y); }`;

export const slipBlurFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D src;
uniform vec2 dir;
out vec4 o;
void main() {
  vec4 c = texture(src, uv) * 0.2;
  c += (texture(src, uv + dir) + texture(src, uv - dir)) * 0.18;
  c += (texture(src, uv + dir * 2.0) + texture(src, uv - dir * 2.0)) * 0.12;
  c += (texture(src, uv + dir * 3.0) + texture(src, uv - dir * 3.0)) * 0.07;
  c += (texture(src, uv + dir * 4.0) + texture(src, uv - dir * 4.0)) * 0.03;
  o = c;
}`;
export const slipCopyFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D src;
uniform float weight;
out vec4 o;
void main() { o = texture(src, uv) * weight; }`;

/** The wall behind the paper, with the shadow on it. */
export const slipWallFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D near1, near2;
uniform vec3 eye, right, up, ahead, lamp;
uniform vec2 mid, zoom;
uniform vec4 flagged, field, ground;             // ground: colour, and 0 when there is none
uniform float wall, live;
out vec4 o;
${slipFlagged}
void main() {
  vec3 ray = ahead + right * (uv.x - mid.x) / zoom.x + up * (uv.y - 1.0 + mid.y) / zoom.y;
  vec2 p = (eye + ray * (wall - eye.z) / ray.z).xy;
  vec3 L = lamp - vec3(p, wall);
  float d2 = dot(L, L), fall = dot(lamp, lamp) / d2 * L.z / sqrt(d2) / (lamp.z / length(lamp));
  vec2 m = (p - field.xy) / field.zw * 0.5 + 0.5;
  vec3 s1 = textureLod(near1, m, 0.0).xyz, s2 = textureLod(near2, m, 0.0).xyz;
  float high = s2.y / max(s2.x, 1e-3), shade = mix(s1.x, s2.x, smoothstep(0.02, 0.35, high)) * (1.0 - 0.45 * smoothstep(0.3, 1.6, high));
  float dark = 1.0 - max(max(ground.r, ground.g), ground.b);
  float beam = live > 0.5 ? 1.0 : slipFlag(vec3(p, wall), lamp, flagged), pool = clamp(fall, 0.0, 1.6) * beam;
  float even = live > 0.5 ? 1.0 : mix(0.62, 1.0, smoothstep(0.1, 1.0, fall)) * mix(1.0, beam, 0.7);
  vec3 bare = ground.rgb * even + (1.0 - live) * smoothstep(0.85, 1.0, dark) * 0.034 * pool * pool * beam;
  float hide = shade * (live > 0.5 ? 0.72 : 0.86);
  o = ground.a < 0.5 ? vec4(0.0, 0.0, 0.0, hide * 0.62) : vec4(bare * (1.0 - hide), 1.0);
}`;

/** Fibres in the air: short strokes, as long as they move while the shutter is open. */
export const slipDustVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 way;
layout(location = 2) in vec2 body;
uniform vec2 size;
out vec2 here;
out vec3 shape;                         // length, half width, strength
void main() {
  vec2 d = way.zw - way.xy;
  float len = max(length(d), 1e-3), r = body.x + 1.0;
  d = len > 2e-3 ? d / len : vec2(1.0, 0.0);
  here = vec2(mix(-r, len + r, corner.x), corner.y * r);
  shape = vec3(len, body);
  vec2 p = way.xy + d * here.x + vec2(-d.y, d.x) * here.y;
  gl_Position = vec4(body.y > 0.0 ? p / size * 2.0 - 1.0 : vec2(-9.0), 0.0, 1.0);
}`;
export const slipDustFrag = `#version 300 es
precision highp float;
in vec2 here;
in vec3 shape;
uniform vec3 tone;
out vec4 o;
${glslKit}
void main() {
  float d = length(vec2(here.x - clamp(here.x, 0.0, shape.x), here.y));
  float a = clamp(shape.y - d + 0.5, 0.0, 1.0) * min(1.0, shape.y * 1.6) * shape.z;
  o = vec4(toSrgb(tone * 0.8) * a, a);
}`;

/** The wall, the paper on it, and the cutter in front of both. */
export const slipSceneFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
uniform sampler2D layer, rush, wallpaper;
uniform vec3 eye, right, up, ahead, lamp, accent;
uniform vec2 mid, zoom;
uniform float lip, gap, focus, dim;
out vec4 o;
${glslKit}${slipTorn}
void main() {
  vec3 ray = ahead + right * (uv.x - mid.x) / zoom.x + up * (uv.y - 1.0 + mid.y) / zoom.y;

  /* ---- paper, drawn out along its own way while the shutter is open ---- */
  vec4 sheet = texture(layer, uv);
  if (gap > 0.0) {
    vec4 r = texture(rush, uv);
    vec2 way = r.w > 0.002 ? r.xy / r.w * gap : vec2(0.0);
    if (dot(way, way) > 1e-7) {
      vec4 sum = vec4(0.0);
      float step1 = length(way * vec2(textureSize(layer, 0))) / 10.0, lod = clamp(log2(max(step1, 0.5)), 0.0, 4.0);
      for (int i = 0; i < 10; i++) sum += textureLod(layer, uv + way * ((float(i) + 0.5) / 10.0 - 0.5), lod);
      sheet = sum / 10.0;
    }
  }

  /* ---- the cutter: black anodised body, a steel edge with teeth ---- */
  vec2 b = (eye + ray * (lip - eye.z) / ray.z).xy;
  float px = max(length(vec2(dFdx(b.y), dFdy(b.y))), 1e-5);
  float teeth = abs(fract((b.x + 0.5) * 46.0) - 0.5) * 2.0, y = b.y - 0.011 * (1.0 - teeth) * (1.0 - smoothstep(0.25, 0.8, px * 46.0)) - 0.0055 * smoothstep(0.25, 0.8, px * 46.0);
  float cover = clamp(y / px + 0.5, 0.0, 1.0);

  vec4 c = texture(wallpaper, uv);
  c = sheet + c * (1.0 - sheet.a);
  if (cover > 0.0) {
    vec3 K = lamp - vec3(b, lip);
    float k2 = dot(K, K), kf = dot(lamp, lamp) / k2;
    float e = 0.034, steel = 1.0 - smoothstep(e - px, e + px, b.y);
    float brush = steel > 0.0 ? slipNoise(b.y * 1400.0, 11.0) * 0.5 + slipNoise(b.y * 420.0, 5.0) * 0.5 : 0.5;
    float along = b.x - lamp.x * 0.42, soft = exp(-along * along * 0.55);
    vec3 metal = vec3(0.86, 0.88, 0.9) * (0.06 + 0.5 * soft) * mix(0.72, 1.0, smoothstep(0.0, e, b.y)) * (0.86 + 0.22 * brush);
    metal *= 1.0 - 0.5 * (1.0 - smoothstep(e * 0.36, e * 0.42, b.y)) * smoothstep(0.0, 0.004, b.y);
    float up1 = b.y - e;
    float g0 = (up1 - 0.16) / 0.17, g1 = (up1 - 0.006) / 0.0035;
    float glow = exp(-g0 * g0) * soft;
    vec3 body = vec3(0.0035) + vec3(0.02) * glow * kf;
    body += vec3(0.06) * exp(-g1 * g1) * soft;
    body *= smoothstep(0.0, 0.005, up1);
    metal = mix(metal, accent * (0.75 + 0.5 * soft), focus);
    metal *= mix(1.0, 0.22, dim);
    vec3 bar = mix(body, metal, steel);
    c = vec4(bar * cover + c.rgb * (1.0 - cover), cover + c.a * (1.0 - cover));
  }
  vec3 out3 = c.a > 0.0 ? toSrgb(c.rgb / c.a) : vec3(0.0);
  o = vec4((out3 + dither(gl_FragCoord.xy)) * c.a, c.a);
}`;
