import { glslKit } from '../../core';
import { WHIP_BLOCKS, WHIP_FLOOR, WHIP_ROOF } from './hall';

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
layout(location = 1) in vec3 data;
layout(location = 2) in vec2 lit;
out vec3 what;
out vec2 spot;
out vec3 at;                  // in the bay
out vec3 ray;                 // from the lens, across the hall
${whipCamera}
void main() {
  at = pos;
  what = data;
  spot = lit;
  // The floor was poured in one go: its cuts take no notice of the bays.
  if (abs(data.z - 1.0) < 0.5) { vec2 q = vec2(pos.x * turn.z, pos.z); q = vec2(q.x * turn.x + q.y * turn.y, q.y * turn.x - q.x * turn.y); what.xy = vec2(q.x * 0.921 - q.y * 0.389, q.x * 0.389 + q.y * 0.921) / vec2(8.2, 4.1) + 0.31; }
  vec3 v = seen(pos);
  ray = axes * v;
  gl_Position = project(v);
}`;

/** Raw concrete under daylight. The soft light is in the map; the sun, whose edges are hard, is worked out here. */
export const whipHallFrag = `#version 300 es
precision highp float;
in vec3 what;
in vec2 spot;
in vec3 at;
in vec3 ray;
uniform vec4 turn;
uniform sampler2D stone;      // reflectance: wall, floor, roof
uniform sampler2D light;      // daylight, and light that has touched the paint
uniform vec3 lamp;            // colour and strength of the day
uniform vec3 beam;            // the same of the sun
uniform vec3 red;
uniform vec4 sun;             // the way its light goes, across the bay (x, z); height lost per unit; half the opening it comes through
uniform vec4 gate;            // that opening: middle, and the way one of its sides runs
uniform vec4 steel;           // the column: x, z, turn, half width
uniform vec4 seat;            // the bench: x, z, half width, half depth
uniform float wall;           // its distance
out vec4 o;
const float FLOOR = ${WHIP_FLOOR.toFixed(2)}, ROOF = ${WHIP_ROOF.toFixed(2)};
float inside(float d, float w) { return clamp(0.5 - d / w, 0.0, 1.0); }
void main() {
  vec2 dx = dFdx(what.xy), dy = dFdy(what.xy);
  vec3 across = dFdx(ray), up = dFdy(ray);
  if (what.z > 8.5) { o = vec4(0.0, 0.0, 0.0, 1.0); return; } // behind a print: only there to hide the wall
  vec3 s = textureLod(stone, what.xy, max(0.0, log2(max(length(dx * vec2(1024.0, 512.0)), length(dy * vec2(1024.0, 512.0)))) - 0.6)).rgb;
  vec2 e = textureLod(light, spot, 0.0).rg;
  int kind = int(what.z + 0.5);
  vec3 n = normalize(cross(across, up));
  if (dot(n, ray) > 0.0) n = -n;
  float size = max(length(abs(across) + abs(up)), 1e-4), glance = clamp(1.0 + ray.y / length(ray), 0.0, 1.0);

  /* Follow the light back to the opening in the roof: a square of three by three panes. */
  float fall = ROOF - at.y, away = fall / sun.z;
  vec2 q = at.xz - sun.xy * away - gate.xy;
  q = vec2(dot(q, gate.zw), dot(q, vec2(gate.w, -gate.z)));
  float w = 0.012 + 0.012 * length(vec2(fall, away)) + size;
  vec2 pane = abs(fract(q / sun.w * 1.5 + 0.5) - 0.5) * sun.w / 1.5;
  vec2 bar = sun.w / 3.0 - pane;
  float hit = inside(max(abs(q.x), abs(q.y)) - sun.w, w) * inside(0.055 - bar.x, w) * inside(0.055 - bar.y, w);
  if (hit > 0.0) {
    vec2 local = vec2(sun.x * turn.z, sun.y);
    vec3 to = -normalize(vec3(local.x * turn.x + local.y * turn.y, -sun.z, local.y * turn.x - local.x * turn.y));
    hit *= max(0.0, dot(n, to));
    vec2 d = at.xz - steel.xy, u = vec2(cos(steel.z), -sin(steel.z)), v = vec2(-u.y, u.x);
    vec2 dl = vec2(dot(sun.xy, u), dot(sun.xy, v)), pl = vec2(dot(d, u), dot(d, v));
    float along = dot(d, sun.xy);
    // Both flanges stand in the way; on the column itself only the nearer one does.
    for (int i = 0; i < 2; i++) {
      float side = float(i) * 1.8 - 0.9, k = (pl.y - side * steel.w) / dl.y;
      if (k > 0.03) hit *= 1.0 - inside(abs(pl.x - dl.x * k) - steel.w, 0.012 + 0.012 * k + size);
    }
    float over = (FLOOR + 0.25 - at.y) / sun.z;
    if (over > 0.0) { vec2 b = abs(at.xz - sun.xy * over - seat.xy) - seat.zw - 0.03; hit *= 1.0 - inside(max(b.x, b.y), 0.03 + size); }
  }
  vec3 day = lamp * e.x + red * e.y + beam * hit;
  vec3 c;
  if (kind == 1) {
    // Floated, sealed, walked on: seen edge on it gives back a soft copy of the bright wall.
    float g = glance * glance, up_ = (wall - at.z) * max(-ray.y, 0.02) / max(length(ray.xz), 0.1);
    float seen = 0.10 + 0.8 * exp(min((FLOOR + up_ - ROOF) * 0.7, 0.0));
    c = day * s.g + lamp * seen * (0.02 + 0.40 * g * g * g) * smoothstep(0.10, 0.34, s.g);
  }
  else if (kind == 2) c = day * s.b;
  else if (kind == 3) c = day * s.r;
  else if (kind == 4) c = day * 0.035;
  else if (kind == 5) c = day * 0.42;
  else if (kind == 7) c = red * (lamp * e.x * 1.25 + beam * hit * 0.34) * (0.62 + 1.6 * textureLod(stone, what.xy * vec2(1.7, 0.6), 4.5).g) + day * 0.018;
  else if (kind == 8) c = lamp * (0.9 + 0.3 * what.y);
  else c = lamp * what.x * (0.42 + 0.34 * smoothstep(FLOOR, 1.2, what.y));
  o = vec4(c, 1.0);
}`;

/** A print: the picture, its aluminium edge, and coverage of its own, because long edges a hair off level step. */
export const whipPrintFrag = `#version 300 es
precision highp float;
in vec3 what;
in vec2 spot;
uniform sampler2D pic;
uniform sampler2D light;
uniform vec4 crop;            // part of the picture: offset, size; a negative width reads it mirrored
uniform float hollow;
uniform vec4 edge;            // width of the rim in print widths and heights; how much of the room's light it takes; stretch of a pixel sideways
uniform vec3 lamp;
out vec4 o;
void main() {
  vec2 uv = what.xy;
  vec2 dx = dFdx(uv), dy = dFdy(uv), w = max(fwidth(uv), 1e-6);
  vec2 past = abs(uv - 0.5) - 0.5;
  vec2 in_ = clamp(0.5 - past / w, 0.0, 1.0), on = clamp(0.5 - (past - edge.xy) / w, 0.0, 1.0);
  vec2 at = crop.xy + vec2(crop.z < 0.0 ? 1.0 - uv.x : uv.x, 1.0 - uv.y) * abs(crop.zw);
  dx *= abs(crop.zw); dy *= abs(crop.zw);
  if (hollow > 0.5 && max(past.x, past.y) < -0.02) { o = vec4(0.0, 0.0, 0.0, 1.0); return; } // the exposure reads this part from the plate
  vec3 c;
  // Sideways the view may be several times coarser than upwards: average across the width of a pixel.
  vec2 full = vec2(textureSize(pic, 0));
  float lod = log2(max(length(dy * full), 0.5 * length(dx * full)));
  if (edge.w < 1.6) c = textureLod(pic, at, lod).rgb;
  else c = (textureLod(pic, at - dx * 0.25, lod).rgb + textureLod(pic, at + dx * 0.25, lod).rgb) * 0.5;
  float e = textureLod(light, spot, 0.0).r;
  c *= mix(vec3(1.0), lamp * min(1.0, 0.45 + e * 0.8), edge.z);
  o = vec4(mix(lamp * e * 0.42, c, in_.x * in_.y), on.x * on.y);
}`;

/** The concrete, once: r = walls cast in panels, g = floated floor, b = board-marked roof. One tile, twice as wide as high. */
export const whipStoneFrag = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
float h(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n(vec2 p, vec2 k) { // value noise that repeats after k cells
  p *= k;
  vec2 i = floor(p), f = p - i;
  f = f * f * (3.0 - 2.0 * f);
  vec2 a = mod(i, k), b = mod(i + 1.0, k);
  vec2 s = k.yx * 7.13;
  return mix(mix(h(a + s), h(vec2(b.x, a.y) + s), f.x), mix(h(vec2(a.x, b.y) + s), h(b + s), f.x), f.y);
}
float cloud(vec2 p, vec2 k) { return n(p, k) * 0.5 + n(p, k * 2.0) * 0.26 + n(p, k * 4.0) * 0.14 + n(p, k * 8.0) * 0.1; }
void main() {
  // Walls: panels of 2.4 by 1.2, four tie holes each, every panel from another pour.
  vec2 q = uv * vec2(2.0, 2.0), id = floor(q), f = fract(q);
  vec2 d = min(f, 1.0 - f) * vec2(2.4, 1.2);
  float tone = (h(id + 3.0) - 0.5) * 0.10;
  float blot = cloud(uv, vec2(6.0, 3.0)), run = n(uv, vec2(90.0, 3.0)), fine = n(uv, vec2(512.0, 256.0));
  float wall = 0.47 + tone + (blot - 0.5) * 0.30 + (run - 0.5) * 0.05 * smoothstep(0.2, 0.9, blot) + (fine - 0.5) * 0.05;
  wall *= 1.0 - 0.10 * smoothstep(0.62, 0.72, n(uv + 0.3, vec2(9.0, 7.0))) * n(uv, vec2(40.0, 20.0));
  float joint = min(d.x, d.y);
  wall *= 1.0 - 0.62 * smoothstep(0.012, 0.004, joint);
  wall *= 1.0 + 0.12 * smoothstep(0.05, 0.015, joint) * n(uv, vec2(30.0, 16.0));
  vec2 tie = abs(f - 0.5) * vec2(2.4, 1.2) - vec2(0.78, 0.33);
  float t = length(tie);
  wall *= 1.0 - 0.72 * smoothstep(0.032, 0.022, t) * (0.65 + 0.35 * smoothstep(0.02, -0.02, (f.y - 0.5) * 1.2 - sign(f.y - 0.5) * 0.33));
  float bubble = n(uv + 0.17, vec2(300.0, 150.0));
  wall *= 1.0 - 0.35 * smoothstep(0.90, 0.97, bubble) * smoothstep(0.45, 0.65, n(uv, vec2(12.0, 6.0)));
  // Floor: clouds left by the trowel, wear, a saw cut every half tile.
  float sweep = cloud(uv + 0.02 * n(uv, vec2(8.0, 4.0)), vec2(5.0, 3.0)), wear = cloud(uv + 0.5, vec2(20.0, 10.0));
  float floor_ = 0.235 + (sweep - 0.5) * 0.17 + (wear - 0.5) * 0.10 + (fine - 0.5) * 0.03;
  float cut = min(abs(fract(uv.x * 2.0) - 0.5) * 4.08, abs(uv.y - 0.5) * 4.08);
  floor_ *= 1.0 - 0.75 * smoothstep(0.014, 0.006, cut);
  // Roof: boards.
  float row = uv.y * 16.0, board = floor(row), seam = min(fract(row), 1.0 - fract(row));
  float roof = 0.40 + (h(vec2(board, 5.0)) - 0.5) * 0.12 + (n(uv, vec2(24.0, 256.0)) - 0.5) * 0.10 + (blot - 0.5) * 0.14;
  roof *= 1.0 - 0.4 * smoothstep(0.08, 0.02, seam);
  o = vec4(wall, floor_, roof, 1.0);
}`;

export const whipBakeVert = `#version 300 es
precision highp float;
layout(location = 0) in vec3 pos;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec2 spot;
out vec3 at;
out vec3 facing;
void main() { at = pos; facing = normal; gl_Position = vec4(spot, 0.0, 1.0); }`;

/**
 * The light of the hall, gathered once per layout: straight from the slot along the wall and from the lantern over the
 * middle, with real shadows, then once more from whatever those two light up. r = daylight, g = light off the paint.
 */
export const whipBakeFrag = `#version 300 es
precision highp float;
in vec3 at;
in vec3 facing;
uniform vec4 where[${WHIP_BLOCKS}];   // blocks: x, z, cos and sin of the turn
uniform vec4 size[${WHIP_BLOCKS}];    // near, far, foot, head
uniform vec2 more[${WHIP_BLOCKS}];    // half width, painted or not
uniform vec4 room;            // distance of the wall, depth of the slot, size of the lantern, tangent of half a bay
uniform vec3 door;            // x, half width, top
uniform vec4 steel;           // the column
out vec4 o;
const float FLOOR = ${WHIP_FLOOR.toFixed(3)}, ROOF = ${WHIP_ROOF.toFixed(3)}, PI = 3.14159265;
/* The nearest block along a ray, or 1e4. */
float strike(vec3 p, vec3 d, out float red) {
  float near = 1e4;
  red = 0.0;
  for (int i = 0; i < ${WHIP_BLOCKS}; i++) {
    vec4 a = where[i], b = size[i];
    vec2 u = vec2(a.z, -a.w), v = vec2(-u.y, u.x), r = p.xz - a.xy;
    vec3 q = vec3(dot(r, u), p.y, dot(r, v)), e = vec3(dot(d.xz, u), d.y, dot(d.xz, v));
    e += vec3(lessThan(abs(e), vec3(1e-5))) * 2e-5;
    vec3 k0 = (vec3(-more[i].x, b.z, -b.x) - q) / e, k1 = (vec3(more[i].x, b.w, b.y) - q) / e;
    vec3 lo = min(k0, k1), hi = max(k0, k1);
    float s = max(lo.x, max(lo.y, lo.z)), f = min(hi.x, min(hi.y, hi.z));
    if (f > max(s, 0.0) && f > 0.004 && s < near) { near = max(s, 0.0); red = more[i].y; }
  }
  return near;
}
/* The neighbouring bays are mirror images: fold a point or a direction over the seam between them. */
vec3 fold(vec3 p, float side) {
  vec2 n = normalize(vec2(side, -room.w));
  p.xz -= 2.0 * dot(p.xz, n) * n;
  return p;
}
/* Every ray goes through one loop, written out once: compilers that unroll have little to chew on. */
const int SLOT = 60, LANTERN = 28, ROUND = 40;
void main() {
  vec3 n = normalize(facing), p = at + n * 0.012;
  if (abs(p.x) > p.z * room.w) { float s = p.x < 0.0 ? -1.0 : 1.0; p = fold(p, s); n = fold(n, s); }
  vec3 t = normalize(abs(n.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0)), b = normalize(cross(n, t));
  t = cross(b, n);
  float day = 0.0, hue = 0.0, W = room.x, across = (W - room.y * 0.5) * room.w;
  for (int i = 0; i < SLOT + LANTERN + ROUND; i++) {
    vec3 d;
    float give, far = 1e4;
    if (i < SLOT + LANTERN) {
      vec3 l;
      float much;
      if (i < SLOT) { // the slot, in this bay and in both neighbours
        float bay = floor(float(i) / 20.0) - 1.0, k = float(i) - (bay + 1.0) * 20.0;
        l = vec3(((k + 0.5) / 10.0 - 1.0) * across, ROOF + 0.2, W - room.y * (0.15 + 0.7 * fract(k * 0.618034)));
        if (abs(bay) > 0.5) l = fold(l, bay);
        much = 1.35 * across * 2.0 * room.y / 20.0;
      } else {
        float k = float(i - SLOT), a = k * 2.39996, r = sqrt((k + 0.5) / 28.0) * room.z;
        l = vec3(cos(a) * r, ROOF, sin(a) * r);
        much = 0.46 * PI * room.z * room.z / 28.0;
      }
      d = l - p;
      float r2 = dot(d, d);
      give = d.y > 0.0 ? dot(n, d) * d.y / (r2 * r2 + 0.1) * much : 0.0;
      far = sqrt(r2);
      d /= far;
    } else { // second bounce, from surfaces whose own light is known well enough
      float k = float(i - SLOT - LANTERN), a = k * 2.39996, r = sqrt((k + 0.5) / 40.0);
      d = t * cos(a) * r + b * sin(a) * r + n * sqrt(1.0 - r * r);
      give = 0.85 / 40.0;
    }
    if (give <= 0.0) continue;
    vec3 q = p;
    float red = 0.0, s = 1e4;
    for (int k = 0; k < 2; k++) {
      s = strike(q, d, red);
      float side = d.x < 0.0 ? -1.0 : 1.0, rate = abs(d.x) - room.w * d.z;
      if (rate < 1e-4 || k == 1) break;
      if (min(s, far) < (room.w * q.z - side * q.x) / rate) break;
      q = fold(q, side);
      d = fold(d, side);
    }
    if (i < SLOT + LANTERN) { day += s < far - 0.01 ? 0.0 : give; continue; }
    float down = d.y < 0.0 ? (FLOOR - q.y) / d.y : 1e4, high = d.y > 0.0 ? (ROOF - q.y) / d.y : 1e4, wall = d.z > 0.0 ? (W - q.z) / d.z : 1e4;
    float next = min(min(down, high), wall);
    vec3 h = q + d * min(next, 100.0);
    float seen;
    if (s < next) seen = red > 0.5 ? 0.06 : 0.14;
    else if (next > 9e3) seen = 0.2;
    else if (next == wall) seen = abs(h.x - door.x) < door.y && h.y < door.z ? 0.75 : 0.11 + 0.62 * exp((h.y - ROOF) * 0.55);
    else if (next == down) seen = 0.17;
    else seen = h.z > W - room.y || dot(h.xz, h.xz) < room.z * room.z ? 0.0 : 0.10;
    day += seen * give;
  }
  // The paint, as a tall strip: the nearest stretch of it does most of the work.
  vec3 post = vec3(steel.x, clamp(p.y, FLOOR, ROOF), steel.y) - p;
  post.y *= 0.5;
  float q2 = dot(post, post) + 0.03;
  hue = max(0.0, dot(post / sqrt(q2), n) + 0.1) * steel.w * 0.34 / (sqrt(q2) * (0.5 + sqrt(q2)));
  o = vec4(day, hue, 0.0, 1.0);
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
uniform vec2 loose;           // how far a sample may stray, along its way and across the lens: only where samples lie apart, or edges fray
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
  float j = count > 1 ? grain(gl_FragCoord.xy) : 0.5, l = 0.5 + (j - 0.5) * loose.y;
  float row = -p.y * time.y;
  vec3 sum = vec3(0.0);
  vec2 spin = vec2(cos(l * 6.2832), sin(l * 6.2832));
  for (int i = 0; i < ${WHIP_MOST}; i++) {
    if (i >= count) break;
    float s = float(i);
    float t = row + time.x * (2.0 * (s + 0.5 + (j - 0.5) * loose.x) / n - 1.0);
    // A golden-angle spiral over the lens, unrelated to the order in time.
    vec3 q = vec3(p, 1.0);
    if (lens.z > 0.0) {
      spin = vec2(spin.x * -0.737369 - spin.y * 0.675490, spin.x * 0.675490 + spin.y * -0.737369);
      q.xy += spin * sqrt(fract(s * 0.618034 + l)) * lens.yz;
    }
    // The picture itself comes straight from its plate while the camera is slow enough to read it; the room around it from the view.
    float w = 0.0;
    vec3 c = vec3(0.0);
    if (time.w > 0.0) {
      vec3 h = p0 * q + t * (p1 * q + t * (p2 * q));
      vec2 m = h.xy / h.z;
      vec2 in_ = clamp((1.0 - abs(m)) * 0.5 / px + 0.5, 0.0, 1.0);
      w = time.w * in_.x * in_.y;
      if (w > 0.0) {
        vec2 at = vec2(m.x, -m.y) * 0.5 + 0.5;
        vec3 print = crisp < 1.0 ? textureLod(plate, at, level).rgb : vec3(0.0);
        if (crisp > 0.0) print = mix(print, fine(at), crisp);
        c = print * w;
      }
    }
    if (w < 1.0) {
      vec3 e = v0 * q + t * (v1 * q + t * (v2 * q));
      c += textureLod(view, (e.xy / e.z - window.xy) * window.zw, level).rgb * (1.0 - w);
    }
    sum += c;
  }
  vec3 c = sum / n;
  c *= 1.0 - lens.w * r2 * r2;
  // More than white: the hue goes last, and slowly.
  float top = max(c.r, max(c.g, c.b));
  if (top > 1.0) c = mix(c / top, vec3(1.0), 1.0 - 1.0 / (1.0 + 0.12 * (top - 1.0)));
  o = vec4(toSrgb(c) + dither(gl_FragCoord.xy), 1.0);
}`;

export const whipRestFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D plate;
out vec4 o;
${glslKit}
void main() { o = vec4(toSrgb(texture(plate, vec2(uv.x, 1.0 - uv.y)).rgb), 1.0); }`;
