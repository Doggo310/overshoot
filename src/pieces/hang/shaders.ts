import { glslKit } from '../../core';

/**
 * The hall, asked for by everyone: the camera, the floor and every point on every sphere. A concrete box, a long
 * window on the left, a door ajar on the right. `fp` is how wide the question is, in radians: small spheres see a blur.
 */
const hangHall = `
uniform vec3 toSun;
uniform vec4 power;     // window, sun, door, bounce
uniform vec4 gate;      // way to the tall gate behind the visitor's left shoulder, how bright
uniform vec2 leaf;      // how far its light has come across the hall, in metres; how far it is open
const vec3 HALL_LO = vec3(-9.0, 0.0, -8.0);
const vec3 HALL_HI = vec3(9.5, 13.0, 15.0);
float band(float x, float a, float b, float s) { return clamp((x - a) / s + 0.5, 0.0, 1.0) * clamp((b - x) / s + 0.5, 0.0, 1.0); }
/* The panes: 2.4 m apart, a slim post between them, a transom at two thirds. */
float panes(float y, float z, float s) {
  float w = max(s, 0.03);
  float u = abs(fract(z / 2.4 + 0.35) - 0.5) * 2.4;
  float post = clamp((1.02 - u) / w + 0.5, 0.0, 1.0);
  post = mix(post, 0.85, clamp(w / 1.6 - 0.25, 0.0, 1.0));
  float bar = 1.0 - band(y, 5.55, 5.75, w) * min(1.0, 0.2 / w);
  return post * bar * band(y, 1.1, 9.6, w) * band(z, -7.0, 10.0, w);
}
/* How much of the sun reaches a point through the panes. */
float sunlit(vec3 p, float soft) {
  float k = (p.x - HALL_LO.x) / -toSun.x;
  return panes(p.y + toSun.y * k, p.z + toSun.z * k, soft + 0.02 * k);
}
/* The edge of the gate's light, travelling from left to right as the leaf slides away. */
float gated(vec3 p) { return smoothstep(0.9, -0.9, p.x + 0.35 * p.y - leaf.x); }
/* The gate as a sphere mirrors it: three panes by two, slim bars, opening from one side. */
float gatePanes(vec3 p, vec3 d, float s) {
  float along = dot(d, gate.xyz), k = (13.0 - dot(p, gate.xyz)) / max(along, 0.05);
  vec3 side = normalize(vec3(gate.z, 0.0, -gate.x)), h = p + d * k;
  float w = max(s * k, 0.03), u = dot(h, side), v = dot(h, cross(gate.xyz, side));
  float bar = 1.0 - clamp((0.26 - abs(abs(u) - 4.0)) / w + 0.5, 0.0, 1.0) * min(1.0, 0.52 / w);
  bar *= 1.0 - clamp((0.26 - abs(v - 1.6)) / w + 0.5, 0.0, 1.0) * min(1.0, 0.52 / w);
  return step(0.05, along) * bar * band(u, -12.0, mix(-12.0, 12.0, leaf.y), w) * band(v, -5.0, 9.0, w);
}
float hallInside(vec3 p, vec3 d, out vec3 q, out float side) {
  vec3 e = vec3(d.x < 0.0 ? min(d.x, -1e-4) : max(d.x, 1e-4), d.y < 0.0 ? min(d.y, -1e-4) : max(d.y, 1e-4), d.z < 0.0 ? min(d.z, -1e-4) : max(d.z, 1e-4));
  vec3 t = (mix(HALL_LO, HALL_HI, step(0.0, e)) - p) / e;
  float m = min(t.x, min(t.y, t.z));
  q = p + e * m;
  side = m == t.y ? (e.y < 0.0 ? 0.0 : 1.0) : m == t.x ? (e.x < 0.0 ? 2.0 : 3.0) : (e.z < 0.0 ? 4.0 : 5.0);
  return m;
}
/* Light of the window arriving at a wall or on the floor, all panes together. */
/* In a pale hall it goes on from wall to wall until it is everywhere. */
float skyOn(vec3 q) { float a = q.x - HALL_LO.x; return 0.30 * max(power.w - 1.0, 0.0) * (0.75 + 0.25 * exp(-a * 0.12)) + power.x * 0.9 / (3.0 + a * a * 0.16) * exp(-max(q.y - 6.0, 0.0) * 0.22); }
`;

/** What both the spheres and their wires know: where they are on the picture, and how sharp. */
const hangPlace = `
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 ball;     // middle and radius
layout(location = 2) in vec4 move;     // way it goes while the shutter is open; 1 = the red one
layout(location = 3) in vec4 line;     // trolley ahead by, seconds since the brakes bit, how fast it was, odd number
uniform vec3 eye; uniform vec3 camR; uniform vec3 camF;
uniform vec4 lens;      // x, y scale, shift, ceiling
uniform vec3 view;      // size in px, mirrored or not
uniform vec2 focus;     // distance, aperture in px
uniform float thin;     // fog per metre
uniform vec3 title;     // top of the word, how much of it stands, distance it is read from
uniform float haze;     // blur in px that has nothing to do with the lens
vec3 screen(vec3 p) {
  vec3 d = p - eye;
  float w = max(dot(d, camF), 0.05);
  return vec3((dot(d, camR) * lens.x / w) * view.x * 0.5, ((d.y * lens.y) / w + lens.z) * view.y * 0.5, w);
}
float blur(float w) { return min(focus.y * abs(1.0 / w - 1.0 / focus.x), 0.06 * view.y) + haze; }
`;
/** Gamma without powers: three square roots come within half a per cent. */
const hangFilm = `
vec3 film(vec3 c) { vec3 a = sqrt(1.0 - 1.0 / (1.0 + c * (1.0 + 0.6 * c))), b = sqrt(a); return max(0.585122 * a + 0.783140 * b - 0.368263 * sqrt(b), 0.0); }
`;

export const hangWireVert = `#version 300 es
precision highp float;
${hangPlace}${hangHall}
out vec2 q;             // px from the wire, metres above the sphere
out vec4 hair;          // half width in px, how much of it the wire fills, brightness in the shade and in the sun
out float veil;         // metres above the sphere from which the wire clears the word
out vec4 wave;          // height and size in px of the wave; where the sunlight ends, below and above
void main() {
  vec3 a = screen(ball.xyz + vec3(0.0, ball.w * 0.9, 0.0));
  float reach = min(1.0, 5.2 / (lens.w - ball.y)), ppm = lens.y * view.y * 0.5 / a.z;
  vec3 b = screen(vec3(ball.x + line.x * reach, mix(ball.y, lens.w, reach), ball.z));
  /* only as much of it as the frame shows */
  float cut = clamp((view.y * 0.51 - a.y) / max(b.y - a.y, 1.0), 0.0, 1.0);
  vec2 e = mix(a.xy, b.xy, cut), dir = e - a.xy;
  float len = max(length(dir), 1e-3);
  dir /= len;
  float thick = 0.0013 * ppm * (move.w > 0.5 ? 2.2 : 1.0) * (1.0 - 0.1 * max(power.w - 1.0, 0.0)), amp = 0.0085 * ppm * min(line.z, 9.0) * exp(-line.y * 2.6) * step(line.y, 2.5);
  float wide = thick + 1.0 + 2.0 * blur(a.z);
  q = vec2(corner.x * (wide + amp), corner.y * 0.5 + 0.5);
  vec2 at_ = mix(a.xy, e, q.y) + vec2(dir.y, -dir.x) * q.x;
  q.y *= cut * reach * (lens.w - ball.y);
  /* going up a wire only the height of its sunlight changes */
  float k = (ball.x - HALL_LO.x) / -toSun.x, up = ball.y + toSun.y * k;
  float sun = panes(3.0, ball.z + toSun.z * k, 0.4);
  float own = (0.55 + 0.9 * line.w) * exp(-thin * a.z) * (move.w > 0.5 ? 3.0 : 1.0);
  hair = vec4(wide, min(1.0, 2.0 * thick / (2.0 * wide - 1.0)), (0.075 + 0.24 * gate.w * gated(ball.xyz)) * own, 0.42 * sun * own);
  veil = move.w > 0.5 ? -9.0 : eye.y + (title.x - eye.y) * (title.z - ball.z) / title.z - ball.y;
  wave = vec4(15.0 * line.y, amp, 1.1 - up, 9.6 - up);
  gl_Position = len < 0.5 ? vec4(2.0, 2.0, 0.0, 1.0) : vec4(at_ / (view.xy * 0.5), 0.0, 1.0);
}`;
export const hangWireFrag = `#version 300 es
precision highp float;
in vec2 q; in vec4 hair; in vec4 wave; in float veil;
uniform vec3 title;
out vec4 o;
void main() {
  float s = q.y - wave.x, dx = q.x, up = max(1.0 - q.y / 5.2, 0.0);
  float bump = wave.y > 0.05 ? exp(-s * s * 9.0) : 0.0;
  dx -= wave.y * bump * sin(s * 11.0);
  float a = clamp(hair.x - abs(dx), 0.0, 1.0) * hair.y * min(up * 1.6, 1.0);
  /* in front of letters a wire all but gives way */
  a *= mix(1.0, smoothstep(-0.3, -0.08, q.y - veil) * 0.84 + 0.16, title.y);
  float sun = clamp((q.y - wave.z) * 1.4 + 0.5, 0.0, 1.0) * clamp((wave.w - q.y) * 1.4 + 0.5, 0.0, 1.0);
  float lit = (hair.z * (1.0 + 3.0 * bump * min(wave.y, 1.0)) + hair.w * sun * up * up) * up * up;
  o = vec4(vec3(sqrt(lit)), 1.0) * a;
}`;

export const hangBeadVert = `#version 300 es
precision highp float;
${hangPlace}${hangHall}
out vec2 q;             // px from the middle
out vec4 disc;          // radius in px, softness in px, sun on it, red
out vec4 trip;          // way in px, what the lens leaves of it, fog
out vec4 where_;        // middle, odd number
void main() {
  vec3 mid = vec3(ball.x, ball.y * view.z, ball.z), c = screen(mid), way = move.xyz * vec3(1.0, view.z, 1.0);
  float r = ball.w * lens.y * view.y * 0.5 / c.z, soft = 1.0 + 2.0 * blur(c.z), loss = r / (r + 0.5 * (soft - 1.0));
  vec2 go = screen(mid + way * 0.5).xy - screen(mid - way * 0.5).xy;
  q = corner * (vec2(r + soft * 0.5) + abs(go) * 0.5);
  disc = vec4(r, soft, sunlit(ball.xyz, 0.25), move.w);
  trip = vec4(go, loss * loss, exp(-thin * c.z));
  where_ = vec4(ball.xyz, line.w);
  gl_Position = vec4((c.xy + q) / (view.xy * 0.5), 0.0, 1.0);
}`;
export const hangBeadFrag = `#version 300 es
precision highp float;
in vec2 q; in vec4 disc; in vec4 trip; in vec4 where_;
uniform vec3 eye; uniform vec3 camR; uniform vec3 camF; uniform vec3 view;
uniform vec3 steel; uniform vec3 red; uniform vec3 air;
uniform vec2 crowd;     // height of the middle of the swarm, how close it hangs
uniform vec4 lead;      // the red one, which its neighbours mirror
out vec4 o;
${hangFilm}${hangHall}
vec3 room(vec3 p, vec3 d, float fp) {
  vec3 h; float side;
  float t = hallInside(p, d, h, side), s = fp * t;
  if (side == 2.0) {
    s /= max(-d.x, 0.2);
    return vec3(0.02) + power.x * (0.62 + 0.38 * smoothstep(1.0, 9.0, h.y)) * panes(h.y, h.z, s) * vec3(0.96, 0.985, 1.0);
  }
  if (side == 0.0) return vec3(0.010 + power.w * (0.20 * skyOn(h) + 0.16 * power.y * sunlit(h, s)));
  if (side == 1.0) return vec3(0.004 * power.w + 0.02 * band(fract(h.z / 3.0), 0.0, 0.25, 0.05 + s));
  if (side == 3.0) return vec3(0.18 * power.w * skyOn(h) + power.z * band(h.z, -6.6, -5.2, 0.05 + s) * band(h.y, 0.0, 7.5, 0.05 + s) * min(1.0, 1.4 / (0.2 + s)));
  if (side == 5.0) return vec3(0.03 * power.w + 0.34 * smoothstep(10.0, -2.0, h.x) * smoothstep(13.0, 5.0, h.y) + 1.9 * band(h.x, -7.5, -0.5, 0.3 + s) * band(h.y, 2.2, 10.0, 0.3 + s) * (0.45 + 0.55 * smoothstep(1.0, 9.0, h.y)));
  return vec3(0.12 * power.w * skyOn(h));
}
void main() {
  float r = disc.x, soft = disc.y, L = length(trip.xy), rho = length(q);
  /* a still disc, and one drawn along by the shutter: how much of the time it covers this pixel */
  float cover = clamp((r - rho) / soft + 0.5, 0.0, 1.0);
  vec2 on = q;
  if (L > 0.4) {
    vec2 dir = trip.xy / L;
    float along = dot(q, dir), off = abs(dot(q, vec2(-dir.y, dir.x)));
    float h = sqrt(max(r * r - off * off, 0.0)), H = 0.5 * (L + soft);
    float lo = max(along - h, -H), hi = min(along + h, H);
    float swept = clamp((hi - lo) / (2.0 * H), 0.0, 1.0) * clamp((r - off) / soft + 0.5, 0.0, 1.0);
    float k = smoothstep(0.4, 1.6, L);
    cover = mix(cover, swept, k);
    on = mix(q, q - dir * clamp(0.5 * (lo + hi), -0.5 * L, 0.5 * L), k);
  }
  cover *= trip.z;
  if (cover < 0.003) discard;
  vec2 n2 = on / max(r, 0.5);
  float d2 = min(dot(n2, n2), 0.985);
  n2 *= sqrt(d2 / max(dot(n2, n2), 1e-5));
  float nz = sqrt(1.0 - d2);
  vec3 p = where_.xyz;
  vec3 I = normalize(p - eye);
  vec3 U = vec3(0.0, 1.0, 0.0);
  if (view.z < 0.0) { I.y = normalize(vec3(p.x, -p.y, p.z) - eye).y * -1.0; I = normalize(I); n2.y = -n2.y; }
  vec3 N = normalize(camR * n2.x + U * n2.y - camF * nz);
  vec3 R = reflect(I, N);
  float face = clamp(-dot(I, N), 0.0, 1.0);
  float fp = (1.6 + soft) / max(r, 1.0) / max(nz, 0.35) * 0.5 + 0.01;
  vec3 seen = room(p, R, fp);
  /* the others: looking sideways out of a full grid one sees spheres, half of them dark */
  float among = crowd.y * max(0.0, 1.0 - abs(R.y) * 1.8) * clamp(1.0 - abs(p.y - crowd.x) * 0.29, 0.0, 1.0);
  seen *= 1.0 - 0.62 * among * (0.7 + 0.6 * where_.w);
  vec3 to = lead.xyz - p;
  float b = dot(to, R), miss = sqrt(max(dot(to, to) - b * b, 0.0));
  float sees = (1.0 - disc.w) * step(0.0, b) * clamp((lead.w - miss) / (0.02 + fp * max(b, 0.0)) + 0.5, 0.0, 1.0) * min(1.0, lead.w / (0.5 * fp * max(b, 0.0) + 1e-3));
  seen = mix(seen, red * 0.9, sees);
  float beam = disc.z, near_ = trip.w;
  float glint = 1.0 - smoothstep(0.0, 1.0, (1.0 - dot(R, toSun)) * 2.0 / (0.0016 + fp * fp * 0.35));
  float spark = power.y * beam * glint * min(14.0, 0.05 / (0.0016 + fp * fp * 0.35));
  /* the gate: mirrored sharply, and spread by the fine grain of the metal */
  float open = gate.w * gated(p) * (1.12 + 0.11 * clamp(p.x, -3.0, 3.0)), face2 = max(dot(N, gate.xyz) * 0.92 + 0.08, 0.0);
  face2 *= face2 * smoothstep(-0.55, 0.35, N.y);
  /* a few pixels across there is no room for a dark half: it would only be grain */
  face2 = mix(face2, 1.05, 0.7 * (1.0 - smoothstep(2.0, 6.5, r)));
  seen += 8.5 * open * gatePanes(p, R, fp);
  float under = 0.5 + 0.5 * N.y;
  float sky = clamp(0.35 - 0.65 * N.x, 0.0, 1.0);
  vec3 c;
  if (disc.w > 0.5) {
    float f = 0.045 + 0.6 * pow(1.0 - face, 5.0);
    float key = max(dot(N, toSun), 0.0) * beam;
    c = red * min(1.0, 5.0 / (4.0 + power.w)) * (0.05 + 1.5 * sky * sqrt(sky) * (0.4 + 0.6 * under) + 0.57 * power.y * key + 0.9 * open * face2 + 0.06 * (1.0 - under)) + (min(seen, 6.0 / max(power.w, 1.0)) * 1.3 + spark) * f;
  } else {
    vec3 f = steel + (1.0 - steel) * pow(1.0 - face, 5.0) * min(1.0, 1.5 / max(power.w, 1.0));
    c = (seen + spark) * f + steel * (0.02 + 0.38 * sky * sky * (0.4 + 0.6 * under) + 0.85 * open * face2);
  }
  c = c * near_ + air * (1.0 - near_);
  o = vec4(film(c), 1.0) * cover;
}`;

/** Shadows of the spheres on the floor, one soft ellipse each. */
export const hangShadeVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 ball;
layout(location = 2) in vec4 move;
uniform vec3 toSun; uniform vec4 ground; uniform float grain;
out vec2 q; out vec2 size;
void main() {
  vec2 out_ = -toSun.xz / toSun.y, dir = normalize(out_), side = vec2(-dir.y, dir.x);
  float soft = grain + 0.014 * ball.y / toSun.y, r = ball.w;
  vec2 half_ = vec2(r / toSun.y, r) + soft + abs(vec2(dot(move.xz + out_ * move.y, dir), dot(move.xz, side))) * 0.5;
  size = vec2(r, soft / r);
  q = corner.xy * (half_ / vec2(r / toSun.y, r));
  vec2 p = ball.xz + out_ * ball.y + dir * corner.x * half_.x + side * corner.y * half_.y;
  gl_Position = vec4((p - ground.xy) / ground.zw * 2.0 - 1.0, 0.0, 1.0);
}`;
export const hangShadeFrag = `#version 300 es
precision highp float; in vec2 q; in vec2 size; out vec4 o;
void main() {
  float k = 1.0 / (1.0 + size.y);
  float a = smoothstep(1.0 + size.y, max(1.0 - size.y, 0.0), length(q)) * k;
  o = vec4(0.0, 0.0, 0.0, a);
}`;

/** The hall itself: walls, floor with the light of the panes on it, shadows, and what the polish gives back. */
export const hangHallFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec3 eye; uniform vec3 camR; uniform vec3 camF; uniform vec4 lens; uniform vec3 view;
uniform sampler2D shade; uniform sampler2D twin; uniform vec4 ground; uniform vec3 air; uniform vec3 stone;
uniform float polish; uniform float thin;
out vec4 o;
${glslKit}${hangHall}
uniform sampler2D grit;  // clouds and grain, tiling
/* cast panels: joints and the four holes the ties left */
float formed(vec2 p, float s) {
  vec2 c = abs(fract(p / vec2(2.7, 1.8)) - 0.5) * vec2(2.7, 1.8);
  float j = max(1.0 - clamp((1.35 - c.x) / (0.012 + s), 0.0, 1.0), 1.0 - clamp((0.9 - c.y) / (0.012 + s), 0.0, 1.0)) * min(1.0, 0.018 / (0.012 + s));
  float h = 1.0 - smoothstep(0.03, 0.045 + s, length(c - vec2(0.72, 0.46)));
  return 1.0 - 0.5 * j - 0.6 * h;
}
void main() {
  vec2 e = uv * 2.0 - 1.0;
  vec3 d = normalize(camF + camR * (e.x / lens.x) + vec3(0.0, (e.y - lens.z) / lens.y, 0.0));
  vec3 h; float side;
  float t = hallInside(eye, d, h, side), px = 2.0 * t / (lens.y * view.y);
  vec3 c;
  /* the surface underfoot or ahead, with the mip level worked out by hand: neighbours may lie on another wall */
  vec2 on = side == 0.0 ? h.xz : side == 3.0 ? h.zy : h.xy;
  float wide = 256.0 * px / max(side == 0.0 ? -d.y : side == 3.0 ? d.x : abs(d.z), 0.04);
  float worn = textureLod(grit, on * 0.055, log2(max(wide * 0.055, 1.0))).r, fine = textureLod(grit, on * 0.31, log2(max(wide * 0.31, 1.0))).g;
  if (side == 0.0) {
    vec2 g = (h.xz - ground.xy) / ground.zw;
    float in_ = step(0.0, min(min(g.x, g.y), min(1.0 - g.x, 1.0 - g.y)));
    vec2 dark = mix(vec2(1.0), textureLod(shade, g, 0.0).rg, in_);
    float sh = dark.r, pool = gate.w * gated(h) * dark.g * exp(-0.035 * h.x * h.x - 0.05 * (h.z - 1.5) * (h.z - 1.5));
    float sun = sunlit(h, 0.03) * sh * power.y * toSun.y;
    float slab = min(abs(fract(h.x / 4.5 + 0.21) - 0.5) * 4.5, abs(fract(h.z / 4.5 + 0.4) - 0.5) * 4.5);
    float seam = 1.0 - 0.45 * (1.0 - clamp(slab / (0.008 + px * 1.5), 0.0, 1.0)) * min(1.0, 0.02 / (0.008 + px));
    c = stone * (0.15 + 1.1 * worn * worn + 0.5 * worn * fine + 0.25 * fine) * (0.3 * skyOn(h) * mix(0.7, 1.0, sh) + 1.9 * sun * exp(-0.07 * (h.x - HALL_LO.x)) + 0.9 * pool) * seam;
    /* the polish: a mirror at a low angle, a little wide because the floor is never quite flat */
    float f = polish * (0.10 + 0.90 * pow(1.0 - clamp(-d.y, 0.0, 1.0), 4.0)) * (0.8 + 0.4 * fine);
    vec3 m = vec3(d.x, -d.y, d.z), k; float s2;
    float t2 = hallInside(h, m, k, s2);
    vec3 back = vec3(0.0);
    if (s2 == 2.0) back = vec3(power.x * 0.8 * panes(k.y, k.z, 0.06 * t2));
    else if (s2 == 3.0) back = vec3(0.18 * power.w * skyOn(k));
    else back = vec3(0.16 * power.w * skyOn(k));
    vec4 it = vec4(0.0);
    float w = 0.0;
    for (int i = -4; i <= 4; i++) {
      float a = float(i) / 4.0, g2 = exp(-a * a * 1.6);
      it += textureLod(twin, uv + vec2(0.0011 * (fract(float(i) * 0.618) - 0.5), 0.018 * a), 0.0) * g2;
      w += g2;
    }
    it /= w;
    vec3 crowd_ = it.rgb;
    c += f * (back * (1.0 - it.a) + 1.2 * crowd_ * crowd_ / max(it.a, 0.05));
  } else if (side == 2.0) {
    c = vec3(0.02) + power.x * panes(h.y, h.z, px);
  } else if (side == 1.0) c = vec3(0.004);
  else {
    c = stone * (0.45 + 0.6 * worn + 0.15 * fine) * formed(on, px) * skyOn(h) * 0.55 * (1.0 - 0.45 * min(gate.w, 1.0) / max(power.w, 1.0)) * mix(0.12 + 0.88 * exp(-h.y * 0.3), 1.0, clamp(power.w * 0.2 - 0.2, 0.0, 0.8));
  }
  float n = exp(-thin * t);
  c = c * n + air * (1.0 - n);
  o = vec4(toSrgb(1.0 - exp(-c)) + dither(gl_FragCoord.xy), 1.0);
}`;
