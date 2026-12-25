import { glslKit } from '../../core';
import { FOLIO_MOST } from './board';

const folioPose = `
const int MOST = ${FOLIO_MOST};
uniform vec4 pose[MOST];               // foot, tip, how far it stands out, how far its tab is bent
uniform vec4 body;                     // thickness, distance between feet, height of a tab, height of the rise
/** Place of a point up the board: across the run, up. The board is an arc between its foot and its tip. */
vec2 along(vec4 p, float s) {
  float half_ = (p.y - p.x) * s, m = p.x + half_;
  return s * (1.0 - half_ * half_ / 6.0) * vec2(cos(m), sin(m)) + p.z * body.w * vec2(cos(p.x), sin(p.x));
}
float leans(vec4 p, float s) { return p.x + 2.0 * (p.y - p.x) * s; }
`;

/** Where a point is for the lamp, how far behind the flag in front of it, and the way halfway between lamp and eye. */
const folioSun = `
uniform mat4 shade;
uniform vec3 lamp, eye;
uniform vec4 beam;                     // size of a texel in the world, width of the lamp, depth of the map in the world, texels across
uniform vec4 flag;
out vec4 sun;
out vec3 H;
void shine(vec3 P, vec3 N) {
  sun = vec4((shade * vec4(P + N * beam.x * (1.8 + 1.8 * (1.0 - max(dot(N, lamp), 0.0))), 1.0)).xyz, dot(P, flag.xyz) - flag.w);
  sun.z -= 2.2 * beam.x / beam.z;
  H = lamp + normalize(eye - P);
}
`;

/** Boards. Every point knows its board; the board's pose does the rest. */
export const folioVert = `#version 300 es
precision highp float;
layout(location = 0) in vec4 spot;
layout(location = 1) in vec3 turn;
${folioPose}
uniform vec4 rush[MOST];               // how the pose changes while the shutter is open
uniform mat4 view;
uniform float count, high;
${folioSun}
out vec3 N;
out vec4 at;                           // across, up, board, 0 front 1 back 2 edge
out vec4 around;                       // sky on this side, how far it stands out, speed on the screen in pixels, height on the tab
vec3 stand(vec4 p, out float lean) {
  float e = max(spot.y - 1.0, 0.0) / body.z;
  vec2 a = along(p, spot.y);
  lean = leans(p, spot.y);
  vec2 n = vec2(-sin(lean), cos(lean));
  a -= n * (p.w * e * e * 0.5 * body.z + body.x * spot.z);
  lean -= p.w * e;
  return vec3(spot.x, a.x, a.y - spot.w * body.y);
}
void main() {
  int i = int(spot.w + 0.5);
  vec4 p = pose[i];
  float lean, other;
  vec3 P = stand(p, lean);
  vec2 T = vec2(cos(lean), sin(lean)), F = vec2(-T.y, T.x);
  float back = spot.z;
  N = turn.z > 0.5 ? vec3(turn.x, T * turn.y) : vec3(0.0, F * (1.0 - 2.0 * back));
  /* what the neighbour on this side leaves of the sky, and the floor */
  float shut = back > 0.5 ? -T.y : T.y;
  int j = i + (back > 0.5 ? 1 : -1);
  if (j >= 0 && float(j) < count - 0.5) {
    vec2 q = along(pose[j], 1.0) + vec2(0.0, float(i - j) * body.y);
    vec2 d = q - (P.yz + vec2(0.0, spot.w * body.y));
    float len = max(length(d), 1e-4);
    shut = max(shut, dot(d, T) / len * smoothstep(0.0, 0.02, len));
  }
  around = vec4(0.5 - 0.5 * shut, p.z, 0.0, max(spot.y - 1.0, 0.0) / body.z);
  at = vec4(spot.xyw, turn.z > 0.5 ? 2.0 : back);
  gl_Position = view * vec4(P, 1.0);
  shine(P, N);
  vec4 q = rush[i];
  if (dot(q, q) > 0.0) {
    vec4 A = view * vec4(stand(p - q * 0.5, other), 1.0), B = view * vec4(stand(p + q * 0.5, other), 1.0);
    around.z = abs(B.y / B.w - A.y / A.w) * 0.5 * high;
  }
}`;

/** The same boards as the lamp sees them. */
export const folioCastFrag = `#version 300 es
precision highp float;
out vec4 o;
void main() { o = vec4(1.0); }`;

/** How fast every place on the screen moves, small. */
export const folioRushFrag = `#version 300 es
precision highp float;
in vec4 around;
uniform float most;
out vec4 o;
void main() { o = vec4(clamp(around.z / most, 0.0, 1.0), 0.0, 0.0, 1.0); }`;

const folioLight = `
uniform highp sampler2D dark;          // depth from the lamp
uniform vec3 lamp;                     // where the light comes from
uniform vec4 beam;
uniform float wide, film;
uniform int taps, feelers;
in vec4 sun;
in vec3 H;
float noise_(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float eighth(float x) { x *= x; x *= x; return x * x; }
/** 1 = the lamp is in full view. Near what covers it the edge is hard, far from it soft. */
float lit(float face) {
  float got = 0.0;
  if (face > 0.0) {
    vec3 q = sun.xyz;
    float turn_ = noise_(gl_FragCoord.xy) * 6.2831853, z = q.z;
    /* the wider a sample lies, the more it may stand out before it counts: a slanted board must not shade itself */
    float far = 0.0, hits = 0.0, texel = 1.0 / beam.w, slack = 0.55 * beam.w * beam.x / beam.z;
    vec2 way = vec2(cos(turn_), sin(turn_));
    const mat2 gold = mat2(-0.7373688, 0.6754903, -0.6754903, -0.7373688);       // one golden angle further each time
    for (int i = 0; i < 6; i++) {
      if (i >= feelers) break;
      float rad = sqrt((float(i) + 0.5) / float(feelers)) * 0.026, d = textureLod(dark, q.xy + way * rad, 0.0).r;
      way = gold * way;
      if (d < z - rad * slack) { far += z - d; hits += 1.0; }
    }
    got = 1.0 - step(float(feelers) - 0.5, hits);
    if (hits > 0.5 && hits < float(feelers) - 0.5) {
      float size_ = clamp(far / hits * beam.z * beam.y / beam.x, 0.8, 0.03 * beam.w) * texel, sum = 0.0;
      for (int i = 0; i < 14; i++) {
        if (i >= taps) break;
        float rad = sqrt((float(i) + 0.5) / float(taps)) * size_;
        sum += step(z - rad * slack, textureLod(dark, q.xy + way * rad, 0.0).r);
        way = gold * way;
      }
      got = sum / float(taps);
    }
  }
  return got;
}
/** One big soft box at the left: it falls off across the picture. */
float reach(float x) {
  float far = max(x / wide + 0.55, 0.0);
  return mix(1.0, 1.25 / (1.0 + far * sqrt(far) * 0.5) * mix(0.10, 1.0, smoothstep(0.045, -0.045, sun.w)), film);
}
`;

export const folioFrag = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec3 N;
in vec4 at;
in vec4 around;
uniform sampler2DArray print_;
uniform sampler2D grain;
uniform vec3 card, ink, red, onRed, onBack;
uniform vec4 body;
uniform vec3 frame_;                   // focus: 1 on, inset, width
uniform float chosen, out_, near_, fine_, airy, drawn;  // drawn: how much taller the print on the back is, to be read at a slant
out vec4 o;
${glslKit}
${folioLight}
void main() {
  float s = at.y, tall = 1.0 + body.z, side = at.w;
  bool edge = side > 1.5, back = !edge && side > 0.5;
  vec3 n = N;
  float hot = step(0.002, around.w) * step(around.w, around.y * 1.12);                         // red climbs the tab as the board comes up
  vec3 own = mix(back ? ink : card, red, hot), word = mix(back ? onBack : ink, onRed, hot);
  float mid = 1.0 + body.z * 0.56, up = back ? mid - (s - mid) / drawn : s, has = 0.0;
  if (!edge && (!back || s > 1.0)) has = textureLod(print_, vec3(at.x / wide + 0.5, (tall - up) / tall, floor(at.z + 0.5)), 0.0).r;
  /* the tooth of the board: only a raking light finds it */
  vec2 g = textureLod(grain, vec2(at.x, s) * 2.3 + at.z * 0.37, 0.0).rg - 0.5;
  if (fine_ > 0.5) g += (textureLod(grain, vec2(at.x, s) * 7.1 + at.z * 0.61, 0.0).rg - 0.5) * 0.7;
  vec3 up_ = vec3(0.0, n.z, -n.y);
  vec3 m = edge ? n : n + (vec3(g.x, 0.0, 0.0) + up_ * g.y) * 0.15 * near_;
  float fall = reach(at.x);
  float key = max(dot(m, lamp), 0.0) * lit(dot(n, lamp)) * fall * (edge ? 1.0 : smoothstep(0.004, 0.16, around.x));
  float sky = mix(mix(0.30, 0.05, film * (1.0 - airy)), 1.0, around.x);
  if (edge) sky = 0.35 + 0.65 * around.x;
  sky *= 0.62 + 0.38 * n.y;
  vec3 alb = mix(own, word, has);
  if (frame_.x > 0.5 && !back && !edge && abs(chosen - at.z) < 0.5) {
    vec2 q = vec2(wide * 0.5 - abs(at.x), 0.5 - abs(s - 0.5)) - frame_.y;
    float d = min(q.x, q.y), e = fwidth(d);
    alb = mix(alb, red, smoothstep(-e, e, d) * (1.0 - smoothstep(-e, e, d - frame_.z)));
  }
  /* boards light each other in the gaps */
  vec3 c = alb * (key * 1.30 + sky * vec3(0.40, 0.41, 0.42) + card * card * (0.10 + 0.09 * fall) * (1.0 - around.x) * smoothstep(0.02, 0.4, around.x));
  float shine = max(dot(m, H) * inversesqrt(dot(H, H)), 0.0), s8 = eighth(shine);
  /* the black side has been rolled: it holds a long, dull image of the lamp */
  c += key * s8 * (back ? 0.062 * (1.0 - has) : 0.045 * shine * shine * (1.0 - 0.6 * has));
  if (out_ > 0.5) c = mix(c, vec3(dot(c, vec3(0.3333))), 1.0) * 0.8;
  c = c / (1.0 + max(max(c.r, max(c.g, c.b)) - 0.86, 0.0) * 0.8);
  o = vec4(sqrt(max(c, 0.0)) + dither(gl_FragCoord.xy), 1.0);
}`;

/** Floor and rails of the drawer. */
export const folioRoomVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 spot;
layout(location = 1) in vec3 turn;
uniform mat4 view;
${folioSun}
out vec3 P;
out vec3 N;
void main() { P = spot; N = turn; shine(P, N); gl_Position = view * vec4(spot, 1.0); }`;
export const folioRoomFrag = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec3 P;
in vec3 N;
uniform vec2 over;                     // where the tip of the first board is: height, depth
uniform vec4 body;
uniform sampler2DArray print_;
uniform sampler2D grain;
uniform vec3 ground, card, pale, void_;  // void_: what the floor fades to, far behind
uniform float bare, page, drawn, airy;     // airy: a light ground stands in a light room
out vec4 o;
${glslKit}
${folioLight}
void main() {
  vec3 n = N;
  bool floor_ = n.y > 0.5 && P.y < 0.001;
  float open_ = 1.0, near_ = 0.0;
  if (floor_) {
    /* under the first board there is less and less sky as it comes down */
    vec2 q = over - vec2(0.0, P.z);
    float over_ = smoothstep(wide * 0.5 + 0.10, wide * 0.5 - 0.05, abs(P.x)), len = max(length(q), 1e-4);
    near_ = clamp(0.5 - 0.5 * q.y / len, 0.0, 1.0);
    open_ = mix(1.0, P.z > 0.0 ? near_ : mix(1.0, 0.12, film * (1.0 - airy)), over_);
  }
  float seen = mix(1.0, lit(dot(n, lamp)), max(film, smoothstep(-0.12, 0.0, P.z)));
  vec2 g = (textureLod(grain, P.xz * 3.1, 0.0).rg - 0.5) * 0.22 * film;
  vec3 m = n + vec3(g.x, 0.0, g.y);
  if (floor_) seen = mix(seen, 1.0, airy * film * (0.35 + 0.65 * smoothstep(-0.4, -1.6, P.z)));
  float key = max(dot(n, lamp), 0.0) * seen * reach(P.x);
  float full = max(dot(n, lamp), 0.0) * 1.30 + 0.41;
  float light_ = (key * 1.30 + open_ * 0.41 * (0.62 + 0.38 * n.y)) / mix(full, 1.0, film);
  vec3 c = (floor_ ? ground : vec3(0.34)) * light_;
  /* powder-coated steel: it holds a broad, weak image of the lamp and of the white boards */
  float s8 = eighth(max(dot(m, H) * inversesqrt(dot(H, H)), 0.0)), sheen = (floor_ ? s8 * s8 * s8 * 0.16 : s8 * 0.5) * key;
  c += sheen * film;
  if (floor_) c = mix(void_, c, mix(1.0, exp(min(P.z + 0.6, 0.0) * 0.9), film));
  if (floor_) c += card * 0.020 * film * exp(-max(P.z, 0.0) * 2.6) * step(0.0, P.z) * smoothstep(wide * 0.5 + 0.1, wide * 0.5 - 0.1, abs(P.x)) * open_;
  if (floor_) {
    vec2 q = vec2(P.x / wide + 0.5, (P.z - 0.22) / (1.0 + body.z) / drawn);
    if (q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) c = mix(c, pale * light_, textureLod(print_, vec3(q, page), 0.0).r * 0.8);
  }
  float dim = clamp(1.0 - light_, 0.0, 1.0) * (1.0 - film);
  o = bare > 0.5 ? vec4(0.0, 0.0, 0.0, floor_ ? dim : 0.0) : vec4(sqrt(max(c, 0.0)) + dither(gl_FragCoord.xy), 1.0);
}`;

/** Smear what moves along its way, up and down, and leave the rest alone. */
export const folioBlurFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src, rush;
uniform float most, high, weight, coded;
uniform vec2 soft;
uniform int taps;
out vec4 o;
${glslKit}
float noise_(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec4 mine = (textureLod(src, uv + soft, 0.0) + textureLod(src, uv - soft, 0.0)) * 0.5;
  mine.rgb *= mine.rgb;                                                             // it was stored as its square root
  vec4 c = mine;
  /* how fast is it around here? Slow things need their samples close together */
  float peak = 0.0;
  if (most > 0.8) for (int i = 0; i < 7; i++) peak = max(peak, textureLod(rush, uv + vec2(0.0, (float(i) - 3.0) * 0.1667 * most / high), 0.0).r * most);
  if (peak > 0.8) {
    float step_ = peak / float(taps), jit = (noise_(gl_FragCoord.xy) - 0.5) * 0.8, got = 0.0, still_ = 0.0;
    vec4 sum = vec4(0.0), calm = vec4(0.0);
    for (int i = 0; i < 24; i++) {
      if (i >= taps) break;
      float off = (float(i) + 0.5 + jit) * step_ - peak * 0.5;
      vec2 q = uv + vec2(0.0, off / high);
      float v = textureLod(rush, q, 0.0).r * most, w = v > 0.8 && abs(off) <= v * 0.5 + step_ * 0.5 ? step_ / max(v, step_) : 0.0;
      vec4 t = textureLod(src, q, 0.0);
      t.rgb *= t.rgb;
      sum += t * w; got += w;
      if (v <= 0.8) { float k = 1.0 / (1.0 + abs(off)); calm += t * k; still_ += k; }
    }
    float own = textureLod(rush, uv, 0.0).r * most;
    vec4 rest = own > 0.8 && still_ > 0.0 ? calm / still_ : mine;
    c = got >= 1.0 ? sum / got : sum + rest * (1.0 - got);
  }
  o = coded > 0.5 ? vec4(toSrgb(c.rgb) + dither(gl_FragCoord.xy) * c.a, c.a) : c * weight;
}`;
export const folioOutFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
out vec4 o;
${glslKit}
void main() { vec4 c = textureLod(src, uv, 0.0); o = vec4(toSrgb(c.rgb) + dither(gl_FragCoord.xy) * c.a, c.a); }`;
