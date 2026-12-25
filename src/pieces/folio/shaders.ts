import { glslKit } from '../../core';
import { FOLIO_MOST } from './board';

/** Rows the picture is cut into for the shutter, see `folioSweepVert`. */
export const FOLIO_ROWS = 64;

const folioPose = `
const int MOST = ${FOLIO_MOST};
uniform vec4 pose[MOST];               // foot, tip, how far it stands out, how far its tab is bent
uniform vec4 body;                     // thickness, distance between feet, height of a tab, height of the rise
uniform vec2 rows;                     // tabs in a row, extra distance from one row to the next
uniform vec4 cut;                      // middle of the first tab, step to the next, half its width, height of its name above the shoulder
/** Place of a point up the board: across the run, up. The board is an arc between its foot and its tip. */
vec2 along(vec4 p, float s) {
  float half_ = (p.y - p.x) * s, m = p.x + half_;
  return s * (1.0 - half_ * half_ / 6.0) * vec2(cos(m), sin(m)) + p.z * body.w * vec2(cos(p.x), sin(p.x));
}
float leans(vec4 p, float s) { return p.x + 2.0 * (p.y - p.x) * s; }
float row_(float i) { return floor((i + 0.5) / rows.x); }
float foot(float i) { return i * body.y + row_(i) * rows.y; }
float seat(float i) { return cut.x + (i - rows.x * row_(i)) * cut.y; }
/**
 * Where the way from P to the lamp goes through board j: across, up the board, how far away; and whether it does at all.
 * Boards are flat enough for this to be a straight line across every triangle, so it is asked at the corners only.
 */
vec4 through(vec3 P, int j, float s, vec3 lamp) {
  vec4 p = pose[j];
  float m = p.x + (p.y - p.x) * clamp(s, 0.0, 1.1), c = cos(m), n = sin(m);
  vec2 T = vec2(c, n), F = vec2(-n, c), d = P.yz - p.z * body.w * vec2(cos(p.x), sin(p.x)) + vec2(0.0, foot(float(j)));
  float rate = dot(lamp.yz, F), away = dot(d, F), t = 0.0;
  if (rate > 0.0) t = (-body.x - away) / max(rate, 0.02); else t = away / max(-rate, 0.02);
  return vec4(P.x + t * lamp.x, dot(d, T) + t * dot(lamp.yz, T), t, smoothstep(0.02, 0.10, abs(rate)));
}
`;

/** How far a point is behind the flag in front of the lamp, and the way halfway between lamp and eye. */
const folioSun = `
uniform vec3 lamp, eye;
uniform vec4 flag;
out vec4 H;
void shine(vec3 P) { H = vec4(lamp + normalize(eye - P), dot(P, flag.xyz) - flag.w); }
`;

/** Boards. Every point knows its board; the board's pose does the rest. */
export const folioVert = `#version 300 es
precision highp float;
layout(location = 0) in vec4 spot;
layout(location = 1) in vec3 turn;
${folioPose}
uniform vec4 rush[MOST];               // how the pose changes while the shutter is open
uniform mat4 view;
uniform float count;
${folioSun}
out vec3 N;
out vec4 at;                           // across, up, board, 0 front 1 back 2 edge
out vec4 around;                       // sky on this side, how far it stands out, height on the tab, how fast the board between here and the lamp is
out vec4 hit;                          // where the light comes through the neighbour
out float cap;                         // middle of the neighbour's tab
void main() {
  int i = int(spot.w + 0.5);
  vec4 p = pose[i];
  float e = max(spot.y - 1.0, 0.0) / body.z, lean = leans(p, spot.y), back = spot.z;
  vec2 a = along(p, spot.y) - vec2(-sin(lean), cos(lean)) * (p.w * e * e * 0.5 * body.z + body.x * back);
  lean -= p.w * e;
  vec3 P = vec3(spot.x, a.x, a.y - foot(spot.w));
  vec2 T = vec2(cos(lean), sin(lean)), F = vec2(-T.y, T.x);
  N = turn.z > 0.5 ? vec3(turn.x, T * turn.y) : vec3(0.0, F * (1.0 - 2.0 * back));
  /* what the neighbour on this side leaves of the sky, and the floor */
  float shut = back > 0.5 ? -T.y : T.y;
  int j = i + (back > 0.5 ? 1 : -1);
  if (j >= 0 && float(j) < count - 0.5) {
    vec2 d = along(pose[j], 1.0) - vec2(0.0, foot(float(j))) - P.yz;
    float len = max(length(d), 1e-4);
    shut = max(shut, dot(d, T) / len * smoothstep(0.0, 0.02, len));
  }
  /* a rim is lit past the board in front while it stands, past the one above once it lies */
  if (turn.z > 0.5) j = i + (p.y > 0.8 ? 1 : -1);
  hit = vec4(9.0, 9.0, 0.0, 0.0);
  cap = 0.0;
  float fast = 0.0;
  if (j >= 0 && float(j) < count - 0.5) { hit = through(P, j, spot.y, lamp); cap = seat(float(j)); fast = abs(rush[j].y); }
  around = vec4(0.5 - 0.5 * shut, p.z, e, fast);
  at = vec4(spot.xyw, turn.z > 0.5 ? 2.0 : back);
  gl_Position = view * vec4(P, 1.0);
  shine(P);
}`;

/** For boards that only have to hide what is behind them. */
export const folioVeilFrag = `#version 300 es
precision highp float;
out vec4 o;
void main() { o = vec4(0.0); }`;

const folioLight = `
uniform float beam;                    // width of the lamp, as seen from here
uniform float wide, film;
in vec4 H;
float eighth(float x) { x *= x; x *= x; return x * x; }
/** How much of the lamp a board takes away: hard near the board, soft far from it. Body and tab. */
float takes(vec4 h, float mid, vec4 cut, float tab, float fast) {
  float w = max(h.z, 0.0) * (beam + fast) + 0.004;
  float whole = smoothstep(-w, w, wide * 0.5 - abs(h.x)) * smoothstep(-w, w, 1.0 - h.y);
  float ear = smoothstep(-w, w, cut.z - abs(h.x - mid)) * smoothstep(-w, w, 1.0 + tab - h.y);
  return max(whole, ear) * h.w * smoothstep(0.0, 0.012, h.z);
}
/** One big soft box at the left: it falls off across the picture. */
float reach(float x) {
  float far = max(x / wide + 0.55, 0.0);
  return mix(1.0, 1.25 / (1.0 + far * sqrt(far) * 0.5) * mix(0.10, 1.0, smoothstep(0.045, -0.045, H.w)), film);
}
`;

export const folioFrag = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec3 N;
in vec4 at;
in vec4 around;
in vec4 hit;
in float cap;
uniform sampler2DArray print_;
uniform sampler2D grain;
uniform vec3 card, ink, red, onRed, onBack;
uniform vec4 body, cut;
uniform vec3 lamp;
uniform vec3 frame_;                   // focus: 1 on, inset, width
uniform float chosen, out_, near_, fine_, airy, drawn;  // drawn: how much taller the print on the back is, to be read at a slant
out vec4 o;
${glslKit}
${folioLight}
void main() {
  float s = at.y, tall = 1.0 + body.z, side = at.w;
  bool edge = side > 1.5, back = !edge && side > 0.5;
  vec3 n = N;
  float hot = step(0.002, around.z) * step(around.z, around.y * 1.12);                         // red climbs the tab as the board comes up
  vec3 own = mix(back ? ink : card, red, hot), word = mix(back ? onBack : ink, onRed, hot);
  float mid = 1.0 + body.z * cut.w, up = back ? mid - (s - mid) / drawn : s, has = 0.0;
  if (!edge && (!back || s > 1.0)) has = textureLod(print_, vec3(at.x / wide + 0.5, (tall - up) / tall, floor(at.z + 0.5)), 0.0).r;
  /* the tooth of the board: only a raking light finds it */
  vec2 g = textureLod(grain, vec2(at.x, s) * 2.3 + at.z * 0.37, 0.0).rg - 0.5;
  if (fine_ > 0.5) g += (textureLod(grain, vec2(at.x, s) * 7.1 + at.z * 0.61, 0.0).rg - 0.5) * 0.7;
  vec3 up_ = vec3(0.0, n.z, -n.y);
  vec3 m = edge ? n : n + (vec3(g.x, 0.0, 0.0) + up_ * g.y) * 0.15 * near_;
  float fall = reach(at.x);
  float key = max(dot(m, lamp), 0.0) * step(0.0, dot(n, lamp)) * (1.0 - takes(hit, cap, cut, body.z, around.w)) * fall * (edge ? 1.0 : smoothstep(0.004, 0.16, around.x));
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
  float shine = max(dot(m, H.xyz) * inversesqrt(dot(H.xyz, H.xyz)), 0.0), s8 = eighth(shine);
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
uniform float chosen;
${folioPose}
${folioSun}
out vec3 P;
out vec3 N;
out vec4 first, stood;                 // the light through the first board, and through the chosen one
out vec2 caps;
void main() {
  P = spot; N = turn;
  shine(P);
  int k = int(chosen + 0.5);
  first = through(P, 0, 0.5, lamp);
  stood = through(P, k, 0.5, lamp);
  caps = vec2(seat(0.0), seat(chosen));
  gl_Position = view * vec4(spot, 1.0);
}`;
export const folioRoomFrag = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec3 P;
in vec3 N;
in vec4 first, stood;
in vec2 caps;
uniform vec3 lamp;
uniform vec4 cut;
uniform vec4 rail;                     // half the width inside, height of the rails, where the lip stands, its height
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
  float seen = step(0.0, dot(n, lamp)) * (1.0 - takes(first, caps.x, cut, body.z, 0.0)) * (1.0 - takes(stood, caps.y, cut, body.z, 0.0));
  if (floor_ && film > 0.5) {
    /* the rail on the side of the lamp and the lip in front */
    vec2 far = vec2((P.x + rail.x) / max(-lamp.x, 0.05), (rail.z - P.z) / max(lamp.z, 0.05)), top = vec2(rail.y, rail.w) - far * lamp.y, soft = max(far, 0.0) * beam + 0.003;
    vec2 bars = smoothstep(-soft, soft, top) * step(0.0, far) * step(abs(P.x), rail.x);
    seen *= (1.0 - bars.x) * (1.0 - bars.y);
  }
  seen = mix(1.0, seen, max(film, smoothstep(-0.12, 0.0, P.z)));
  vec2 g = (textureLod(grain, P.xz * 3.1, 0.0).rg - 0.5) * 0.22 * film;
  vec3 m = n + vec3(g.x, 0.0, g.y);
  if (floor_) seen = mix(seen, 1.0, airy * film * (0.35 + 0.65 * smoothstep(-0.4, -1.6, P.z)));
  float key = max(dot(n, lamp), 0.0) * seen * reach(P.x);
  float full = max(dot(n, lamp), 0.0) * 1.30 + 0.41;
  float light_ = (key * 1.30 + open_ * 0.41 * (0.62 + 0.38 * n.y)) / mix(full, 1.0, film);
  vec3 c = (floor_ ? ground : vec3(0.34)) * light_;
  /* powder-coated steel: it holds a broad, weak image of the lamp and of the white boards */
  float s8 = eighth(max(dot(m, H.xyz) * inversesqrt(dot(H.xyz, H.xyz)), 0.0)), sheen = (floor_ ? s8 * s8 * s8 * 0.16 : s8 * 0.5) * key;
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

/**
 * The shutter. Everything here moves up and down the picture, fast at the tips and not at all at the feet, so the picture is
 * cut into rows and each one is told how far things travel there. What moves is drawn apart from what does not, and drawn out
 * along its way in two steps, a short one and a long one: eight samples of eight are sixty-four, side by side.
 */
export const folioSweepVert = `#version 300 es
precision highp float;
uniform vec4 pace[${FOLIO_ROWS + 1}];              // way as a share of the height; how far it goes sideways meanwhile, at the left and at the right
uniform float from;
out vec2 uv;
out vec2 way;
void main() {
  int c = gl_VertexID % 6, k = gl_VertexID / 6 + int(from + 0.5);
  int right = c == 1 || c == 2 || c == 4 ? 1 : 0, up = c == 2 || c == 4 || c == 5 ? 1 : 0;
  vec4 p = pace[k + up];
  uv = vec2(float(right), float(k + up) / ${FOLIO_ROWS}.0);
  way = vec2(right == 1 ? p.z : p.y, 1.0) * p.x;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
}`;
export const folioSweepFrag = `#version 300 es
precision highp float;
in vec2 uv;
in vec2 way;
uniform sampler2D src;
uniform float share, coded, weight, soft;  // share: 1/8 for the short step, 1 for the long one; soft: takes the steps out of upright edges
out vec4 o;
void main() {
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 8; i++) {
    float k = (float(i) + 0.5) * 0.125 - 0.5;
    vec4 c = textureLod(src, uv + way * share * k + vec2(fract(float(i) * 0.5) > 0.25 ? soft : -soft, 0.0), 0.0);
    if (coded > 0.5) c.rgb *= c.rgb;                                               // it was stored as its square root
    sum += c;
  }
  o = sum * 0.125 * weight;
}`;
export const folioOutFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src, moved;
uniform vec2 band;                     // where anything moves
uniform vec2 soft;
uniform float coded;                   // 1: for the screen, 0: to be laid under the next one
out vec4 o;
${glslKit}
void main() {
  vec4 c = soft.x > 0.0 ? (textureLod(src, uv + soft, 0.0) + textureLod(src, uv - soft, 0.0)) * 0.5 : textureLod(src, uv, 0.0);
  c.rgb *= c.rgb;
  if (uv.y > band.x && uv.y < band.y) { vec4 m = textureLod(moved, uv, 0.0); c = m + c * (1.0 - m.a); }
  o = vec4((coded > 0.5 ? toSrgb(c.rgb) : sqrt(c.rgb)) + dither(gl_FragCoord.xy) * c.a, c.a);
}`;
