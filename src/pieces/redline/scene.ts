import { GL, clamp, glslKit, linear, quadVert, type Target, type Tex } from '../../core';
import { redlineTooth } from './brush';

/**
 * The photograph: a pile of proofs on a dark desk, one lamp, one pencil, a lens with a real aperture.
 *
 * World units are those of the sheet: x to the right, y down the page, z up towards the lamp.
 * Everything but the pencil is flat, so the blur of lens and shutter is known beforehand at every point:
 * print is averaged over that blur before it is lit, and edges are drawn as wide as the blur makes them.
 */
export type Vec3 = [number, number, number];
export interface RedlineCamera { eye: Vec3; fwd: Vec3; right: Vec3; up: Vec3; /** Tangent of half the height of the picture. */ tan: number; aspect: number }

const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add3 = (a: Vec3, b: Vec3, k = 1): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit3 = (a: Vec3): Vec3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Where a point of the world falls in the picture, -1..1, y up; and how deep it lies. */
export function redlineProject(c: RedlineCamera, p: Vec3): Vec3 {
  const v = add3(p, c.eye, -1);
  const z = Math.max(1e-3, dot3(v, c.fwd));
  return [dot3(v, c.right) / (z * c.tan * c.aspect), dot3(v, c.up) / (z * c.tan), z];
}

/** Stand at a reader's side of the desk and step back until the box fills the picture. */
export function redlineCamera(box: [number, number, number, number], aspect: number, view: number, fill: number, sway = 0): RedlineCamera {
  const pitch = 0.04 + view * 0.98, side = 0.3 * view + sway * 0.03, roll = -0.12 * view;
  const back: Vec3 = [Math.sin(pitch) * Math.sin(side), Math.sin(pitch) * Math.cos(side), Math.cos(pitch)];
  const r0 = unit3(add3([1, 0, 0], back, -back[0]));
  const u0 = unit3(add3(add3([0, -1, 0], back, back[1]), r0, r0[1]));
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const right = add3([r0[0] * cr, r0[1] * cr, r0[2] * cr], u0, sr);
  const up = add3([u0[0] * cr, u0[1] * cr, u0[2] * cr], r0, -sr);
  const c: RedlineCamera = { eye: [0, 0, 0], fwd: [-back[0], -back[1], -back[2]], right, up, tan: 0.36 / Math.hypot(aspect, 1), aspect };
  let aim: Vec3 = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2, 0];
  let far = 3000;
  for (let i = 0; i < 24; i++) {
    c.eye = add3(aim, back, far);
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const x of [box[0], box[2]]) for (const y of [box[1], box[3]]) { const q = redlineProject(c, [x, y, 0]); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    // With room to spare the type stands to the left, and the pencil has the rest of the page.
    const slack = Math.max(0, 1 - (x1 - x0) / 2 / Math.max(1e-6, (y1 - y0) / 2));
    const mx = ((x0 + x1) / 2 + slack * 0.62 * fill) * far * c.tan * aspect, my = ((y0 + y1) / 2) * far * c.tan;
    aim = add3(add3(aim, right, mx), up, my);
    // Stay on the desk: slide along the line of sight back to z = 0.
    aim = add3(aim, back, -aim[2] / back[2]);
    far *= Math.max((x1 - x0) / 2, (y1 - y0) / 2) / fill;
  }
  c.eye = add3(aim, back, far);
  return c;
}

/** What both programs know: the camera, the lamp and where the pencil is. */
const redlineCommon = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform vec2 res;
uniform vec3 eye, fwd, right, up;
uniform float tanY;
uniform vec3 lamp, aim;
uniform float power;
uniform vec3 paper, red;
uniform vec3 tip, dir;
uniform float girth, reach;     // radius and length of the pencil; no girth, no pencil
${glslKit}
const vec3 WARM = vec3(1.0, 0.905, 0.79);
const vec3 FILL = vec3(0.052, 0.056, 0.062);
const float SHARP = 0.205;      // how steeply the pencil is sharpened

/* Light of the lamp at a point, before the surface has its say. */
vec3 shine(vec3 p, vec3 n, float wrap) {
  vec3 l = lamp - p, axis = lamp - aim;
  float d2 = dot(l, l), a2 = dot(axis, axis);
  l *= inversesqrt(d2);
  float cone = smoothstep(0.70, 0.985, dot(l, axis) * inversesqrt(a2));
  return WARM * (power * (0.10 + 0.90 * cone) * a2 / max(d2, 0.55 * a2) * max((dot(n, l) + wrap) / (1.0 + wrap), 0.0));
}
`;

/**
 * The pencil by itself, sharp and standing still, on a clear ground. It is the only solid thing in the
 * picture; the second program blurs it as the lens and the shutter would.
 */
const redlinePencilFrag = `${redlineCommon}
uniform sampler2D stamp;
uniform float finer;            // size of a pixel in the stamp's texels, where the tip is

/* What shiny things see: the lamp, the dark room, the lit paper below. */
vec3 room(vec3 p, vec3 r, float rough) {
  vec3 l = normalize(lamp - p);
  float c = dot(r, l);
  vec3 sky = vec3(0.018) + WARM * power * (smoothstep(1.0 - 0.035 - rough * 0.25, 1.0 - 0.012, c) * mix(3.2, 0.7, rough) + 0.05 * pow(max(c, 0.0), 6.0));
  return mix(sky, paper * WARM * power * 0.42, 1.0 - smoothstep(-0.25, 0.05, r.z));
}

/* A hexagonal prism cut by a cone: both are convex, so one entry and one exit are all there is to find.
   The scallops where lacquer meets wood come out by themselves. */
bool pencil(vec3 ro, vec3 rd, out vec3 color) {
  color = vec3(0.0);
  vec3 bx = normalize(cross(dir, vec3(0.0, 0.0, 1.0)) + vec3(1e-5, 0.0, 0.0)), by = cross(bx, dir);
  vec3 q = ro - tip;
  vec3 a = vec3(dot(q, bx), dot(q, by), dot(q, dir)), d = vec3(dot(rd, bx), dot(rd, by), dot(rd, dir));
  // Nothing within the barrel's own circle: skip the rest.
  float dd = max(dot(d.xy, d.xy), 1e-9), tm = -dot(a.xy, d.xy) / dd;
  if (length(a.xy + d.xy * tm) > girth * 1.16) return false;
  float t0 = 0.0, t1 = 1e9;
  int side = -1;
  for (int i = 0; i < 3; i++) {
    float w = float(i) * 1.0471976 + 0.5235988;
    vec2 n = vec2(cos(w), sin(w));
    float k = 1.0 / (dot(d.xy, n) + 1e-7), m = -dot(a.xy, n) * k, h = abs(k) * girth * 0.93;
    if (m - h > t0) { t0 = m - h; side = i; }
    t1 = min(t1, m + h);
  }
  float kz = 1.0 / (d.z + 1e-7), z0 = -a.z * kz, z1 = (reach - a.z) * kz;
  if (min(z0, z1) > t0) { t0 = min(z0, z1); side = z0 < z1 ? 3 : 5; }
  t1 = min(t1, max(z0, z1));
  float r0 = girth * 0.10;
  float A = dot(d.xy, d.xy) - SHARP * SHARP * d.z * d.z;
  float B = dot(a.xy, d.xy) - SHARP * (r0 + SHARP * a.z) * d.z;
  float C = dot(a.xy, a.xy) - (r0 + SHARP * a.z) * (r0 + SHARP * a.z);
  float disc = B * B - A * C;
  if (abs(A) < 1e-7) A = 1e-7;
  if (disc < 0.0) { if (A > 0.0) return false; }
  else {
    float s = sqrt(disc), u0 = (-B - s) / A, u1 = (-B + s) / A;
    float lo = min(u0, u1), hi = max(u0, u1);
    if (A > 0.0) { if (lo > t0) { t0 = lo; side = 4; } t1 = min(t1, hi); }
    else if (d.z > 0.0) { if (hi > t0) { t0 = hi; side = 4; } }
    else t1 = min(t1, lo);
  }
  if (t0 >= t1 || t0 <= 0.0) return false;
  vec3 p = a + d * t0, world = ro + rd * t0;
  vec2 out2 = p.xy / max(length(p.xy), 1e-4);
  vec3 n, base;
  float coat = 1.0, rough = 0.0;
  if (side == 4 || side == 3) {
    n = normalize(vec3(out2, -SHARP));
    float turn = atan(p.y, p.x);
    float lead = girth * (1.95 + 0.10 * sin(turn * 3.0 + 1.0) + 0.05 * sin(turn * 7.0));
    float wood = smoothstep(lead - girth * 0.04, lead + girth * 0.04, p.z);
    float grain = 0.5 + 0.5 * sin(turn * 9.0 + 2.6 * sin(p.z / girth * 0.7 + turn) + p.z / girth * 0.35);
    vec3 cedar = mix(vec3(0.50, 0.315, 0.175), vec3(0.62, 0.43, 0.265), grain);
    cedar *= 0.94 + 0.06 * sin(p.z / girth * 41.0); // the sharpener's chatter
    base = mix(red * 0.74, cedar, wood);
    coat = mix(0.22, 0.03, wood);
    rough = 1.0;
  } else if (side == 5) {
    n = vec3(0.0, 0.0, 1.0);
    base = length(p.xy) < girth * 0.42 ? red * 0.8 : vec3(0.52, 0.34, 0.2);
    coat = 0.0;
  } else {
    float w = float(side) * 1.0471976 + 0.5235988;
    vec2 f = vec2(cos(w), sin(w));
    f *= dot(p.xy, f) < 0.0 ? -1.0 : 1.0;
    float across = dot(p.xy, vec2(-f.y, f.x)) / (girth * 0.537);
    n = normalize(vec3(mix(f, out2, smoothstep(0.80, 1.0, abs(across)) * 0.95), 0.0));
    base = red * 0.60;
    if (side == 1) {
      vec2 st = vec2((p.z - girth * 9.0) / (girth * 13.0), 0.5 + 0.5 * across * (dot(p.xy, f) < 0.0 ? -1.0 : 1.0));
      if (st.x > 0.0 && st.x < 1.0) base = mix(base, vec3(0.86, 0.84, 0.80), textureLod(stamp, st, finer).a * 0.92);
    }
  }
  vec3 wn = normalize(bx * n.x + by * n.y + dir * n.z);
  vec3 r = reflect(rd, wn);
  // Lit paper below throws its light back up.
  float bounce = 0.5 - 0.5 * wn.z;
  vec3 light = shine(world, wn, 0.18) + FILL * 2.6 + paper * WARM * power * 0.40 * bounce * bounce;
  float fres = 0.045 + 0.60 * pow(1.0 - max(dot(-rd, wn), 0.0), 5.0);
  color = base * light + room(world, r, rough) * fres * coat;
  return true;
}

void main() {
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    // Four points of a turned square: enough for a clean edge.
    vec2 at = i == 0 ? vec2(-0.125, -0.375) : i == 1 ? vec2(0.375, -0.125) : i == 2 ? vec2(0.125, 0.375) : vec2(-0.375, 0.125);
    vec2 s = ((gl_FragCoord.xy + at) * 2.0 - res) / res.y;
    vec3 c;
    if (pencil(eye, normalize(fwd + right * (s.x * tanY) + up * (s.y * tanY)), c)) sum += vec4(min(c, vec3(3.0)), 1.0);
  }
  o = sum * 0.25;
}`;

/** The desk, the paper and what is on it; then the pencil in front, out of focus where it leaves the page. */
const redlineFrag = `${redlineCommon}
uniform sampler2D print, wax, under, grit, layer;
uniform float lens, focus, taps, pencilTaps;
uniform vec2 sheet;             // size of a proof
uniform float texel, gritScale; // texels per unit
uniform float waxed;            // is there any wax on the page?
uniform vec3 pull, rush, next, pile; // where a sheet lies: shift and turn; and how far the top one goes while the shutter is open
uniform float lift;             // how high the top sheet is above the pile
uniform float lampSize;
uniform vec3 desk;
uniform vec4 zone;              // the pencil's place in the picture: from, to
uniform vec4 haze;              // blur of the lens at both ends, signed, and half the pencil's width there
uniform vec4 smear;             // way of both ends while the shutter is open

float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

/* Page coordinates of a point of the desk, for a sheet that was moved and turned about its middle. */
vec2 page(vec2 p, vec3 pose) {
  vec2 q = p - pose.xy - sheet * 0.5;
  float c = cos(pose.z), s = sin(pose.z);
  return vec2(c * q.x + s * q.y, c * q.y - s * q.x) + sheet * 0.5;
}
float rim(vec2 q) { vec2 d = abs(q - sheet * 0.5) - sheet * 0.5; return length(max(d, vec2(0.0))) + min(max(d.x, d.y), 0.0); }

/* Share of a spot of size w that lies inside an edge at distance e. */
float inside(float e, float w) { return 1.0 - smoothstep(-w, w, e); }

/* How much of the lamp the pencil hides from a point on the paper. */
float shade(vec3 p) {
  if (girth <= 0.0) return 0.0;
  vec3 l = lamp - p, w = tip - p;
  float far = length(l);
  l /= far;
  float b = dot(dir, l), d = dot(dir, w), e = dot(l, w);
  float q = clamp((b * e - d) / max(1.0 - b * b, 1e-4), 0.0, reach);
  vec3 a = tip + dir * q;
  float s = max(dot(a - p, l), 0.0);
  float gap = length(a - p - l * s);
  float r = min(girth * 0.95, 0.06 * girth + q * SHARP);
  float soft = lampSize * s / far + 0.6;
  return (1.0 - smoothstep(r - soft, r + soft, gap)) * min(1.0, r / soft);
}

/*
 One sheet at one pixel. ex, ey: the pixel's own footprint on it; blot: radius of the lens blur; way: motion.
 Print and wax are averaged over all three before any light falls on them. That is what keeps edges clean.
*/
vec3 sheetAt(vec3 p, vec2 q, vec2 ex, vec2 ey, float blot, vec2 way, float foot, float top, float bend) {
  vec3 g = textureLod(grit, q * gritScale, max(log2(max(foot, blot) * gritScale * 256.0), 0.0)).xyz;
  vec2 slope = g.xy * 2.0 - 1.0;
  vec4 ink = vec4(0.0), mark = vec4(0.0);
  float fast = length(way);
  // Sharp pixels need few looks, blurred ones more.
  float n = min(fast > foot * 2.0 ? min(taps * 2.0, 20.0) : blot > foot * 0.9 ? taps : max(4.0, floor(taps * 0.5)), 24.0);
  float size = 0.62 * foot + blot, lod = max(log2(max(1.25 * size / sqrt(n), 1.7 * fast / n) * texel), 0.0);
  q += slope * 0.7 * (1.0 - smoothstep(0.35, 1.3, foot)); // ink creeps along the fibres
  // One look at a small copy tells whether there is anything here at all. Most of a page is white, and most of a letter black.
  float far = max(log2((size + fast * 0.5) * 2.6 * texel) + 1.0, 0.0);
  vec2 spot = q / sheet;
  if (top > 0.5) { ink = textureLod(print, spot, far); if (waxed > 0.5) mark = textureLod(wax, spot, far); }
  else ink = textureLod(under, spot, far);
  if ((ink.a > 0.002 && ink.a < 0.998) || mark.a > 0.002) {
    vec2 d = vec2(1.0, 0.0);
    bool marked = mark.a > 0.002;
    ink = mark = vec4(0.0);
    for (float i = 0.0; i < 24.0; i++) {
      if (i >= n) break;
      d = vec2(-0.7373688 * d.x - 0.6754903 * d.y, 0.6754903 * d.x - 0.7373688 * d.y); // the golden angle
      vec2 k = d * sqrt((i + 0.5) / n);
      vec2 at = (q + (ex * k.x + ey * k.y) * 0.62 + k * blot + way * ((i + 0.5) / n - 0.5)) / sheet;
      if (top > 0.5) { ink += textureLod(print, at, lod); if (marked) mark += textureLod(wax, at, lod); }
      else ink += textureLod(under, at, lod);
    }
    ink /= n;
    mark /= n;
  }
  vec3 base = paper * (0.985 + 0.03 * g.z);
  if (ink.a > 0.002) base = mix(base, toLinear(ink.rgb / ink.a), ink.a * (0.998 - 0.012 * smoothstep(0.75, 1.0, g.z)));
  if (mark.a > 0.002) base = mix(base, toLinear(mark.rgb / mark.a), pow(mark.a, 0.8) * (1.0 - 0.35 * ink.a));
  // A sheet is never quite flat: it bellies, and its corners rise.
  vec2 u = q / sheet;
  vec2 belly = vec2(cos(u.x * 5.1 + u.y * 2.3) + bend, cos(u.y * 4.3 - u.x * 1.7)) * 0.016;
  vec3 light = shine(p, normalize(vec3(slope * 0.22 + belly, 1.0)), 0.0) * (1.0 - 0.93 * shade(p)) + FILL;
  vec3 c = base * light;
  if (ink.a > 0.01) {
    // Wet black catches a trace of the lamp.
    vec3 h = normalize(normalize(lamp - p) + normalize(eye - p));
    c += WARM * power * pow(max(dot(h, normalize(vec3(slope * 0.25, 1.0))), 0.0), 40.0) * 0.008 * ink.a;
  }
  return c;
}
/* The cut edge: bright where it faces the lamp. */
float cut(vec2 q, float e, float foot) {
  vec2 off = q - sheet * 0.5, near = sheet * 0.5 - abs(off), lean = lamp.xy - aim.xy;
  float face = near.x < near.y ? sign(off.x) * lean.x : sign(off.y) * lean.y;
  return 1.0 + smoothstep(-1.8 - foot, -0.6, e) * (face > 0.0 ? 0.16 : -0.42);
}

/* The desk: dark linoleum, a broad dull sheen where the lamp stands. */
vec3 deskAt(vec3 p, vec2 lean, float foot) {
  float fine = max(log2(foot * gritScale * 256.0), 0.0);
  vec3 g = textureLod(grit, p.xy * gritScale, fine).xyz, broad = textureLod(grit, p.xy * gritScale * 0.31, max(fine - 1.5, 0.0)).xyz;
  vec3 n = normalize(vec3((g.xy + broad.xy - 1.0) * 0.08, 1.0));
  vec3 h = normalize(normalize(lamp - p) + normalize(eye - p));
  vec2 q = page(p.xy, pile);
  float corner = smoothstep(0.55, 1.0, abs(q.x / sheet.x * 2.0 - 1.0)) * smoothstep(0.55, 1.0, abs(q.y / sheet.y * 2.0 - 1.0));
  float rise = 9.0 + 30.0 * corner, wide = 4.0 + rise * 0.5, high = 9.0 + lift;
  float low = inside(min(rim(page(p.xy + lean * rise, pile)), rim(page(p.xy + lean * rise, next))), wide);
  float hidden = max(max(low, inside(rim(page(p.xy + lean * high, pull)), high)) * 0.9, 0.95 * shade(p));
  vec3 e = shine(p, n, 0.0) * (1.0 - hidden);
  float gleam = max(dot(n, h), 0.0);
  return desk * (0.9 + 0.25 * broad.z) * (e + FILL * (1.0 - 0.6 * low)) + e * (pow(gleam, 22.0) * 0.072 + pow(gleam, 4.0) * 0.009);
}

vec3 flatWorld(vec2 s, vec3 ray, vec2 at, vec2 ex, vec2 ey) {
  float deep = eye.z / -ray.z, foot = max(length(ex), length(ey)), blot = lens * abs(deep - focus) / focus;
  float w = 0.75 * foot + blot;
  // The top sheet is a little nearer to the lens while it is being taken away.
  vec3 p = vec3(eye.xy - ray.xy * ((eye.z - lift) / ray.z), lift);
  bool still = lift == 0.0;
  vec2 q = still ? p.xy : page(p.xy, pull);
  float d = rim(q);
  // Its edge stays an edge, however fast it goes: a blurred one would look like glass.
  float w1 = still ? w : w + 1.5;
  vec3 c = vec3(0.0);
  float over = inside(d, w1);
  if (over < 1.0) {
    vec3 g = vec3(at, 0.0);
    vec2 lean = (lamp.xy - at) / lamp.z, q2 = page(at, next);
    float d2 = rim(q2), d3 = rim(page(at, pile)), paperHere = inside(min(d2, d3), w);
    if (paperHere < 1.0) c = deskAt(g, lean, foot);
    if (paperHere > 0.0) {
      vec3 b = sheetAt(g, q2, ex, ey, blot, vec2(0.0), foot, 0.0, 0.0);
      // The sheet above throws its shadow on this one, wider and softer the higher it is: a tight dark line and a broad veil.
      float high = 5.0 + lift, soft = 3.0 + high * 0.6;
      float dark = inside(rim(page(at + lean * high, pull)), soft);
      if (!still) dark = max(dark, 0.75 * inside(d - 4.0, 16.0));
      b *= mix(vec3(1.0), vec3(0.16, 0.165, 0.18), dark * 0.92) * cut(d2 < d3 ? q2 : page(at, pile), min(d2, d3), foot);
      c = mix(c, b, paperHere);
    }
  }
  if (over > 0.0) {
    vec2 way = still ? vec2(0.0) : page(p.xy, pull + rush * 0.5) - page(p.xy, pull - rush * 0.5);
    float tail = still ? 0.0 : 1.0 - smoothstep(0.0, 260.0, sheet.x - q.x); // the end that drags curls up a little
    vec3 t = sheetAt(p, q, ex, ey, blot, way, foot, 1.0, -9.0 * tail);
    if (d > -9.0) t *= cut(q, d, foot);
    c = mix(c, t, over);
  }
  return c;
}

void main() {
  vec2 s = (gl_FragCoord.xy * 2.0 - res) / res.y;
  vec3 ray = fwd + right * (s.x * tanY) + up * (s.y * tanY);
  vec2 at = eye.xy - ray.xy * (eye.z / ray.z);
  vec2 ex = dFdx(at), ey = dFdy(at);
  vec4 front = vec4(0.0);
  if (girth > 0.0) {
    vec2 along = zone.zw - zone.xy;
    float u = clamp(dot(s - zone.xy, along) / max(dot(along, along), 1e-6), 0.0, 1.0);
    float blur = abs(mix(haze.x, haze.y, u));
    vec2 way = mix(smear.xy, smear.zw, u);
    if (length(s - zone.xy - along * u) < blur + mix(haze.z, haze.w, u) + length(way) + 6.0 / res.y) {
      float half1 = res.y * 0.5, size = blur * half1 + 0.5 * length(way) * half1;
      if (size < 0.6) front = textureLod(layer, uv, 0.0);
      else {
        // Each look covers its share of the lens through the smaller copies of the layer, so none stands out.
        float n = min(pencilTaps, 32.0), lod = max(log2(2.3 * size / sqrt(n)), 0.0);
        float turn = 0.9 * ign(gl_FragCoord.xy); // one step of the spiral is enough to break it up
        vec2 d = vec2(cos(turn), sin(turn));
        for (float i = 0.0; i < 32.0; i++) {
          if (i >= n) break;
          d = vec2(-0.7373688 * d.x - 0.6754903 * d.y, 0.6754903 * d.x - 0.7373688 * d.y);
          vec2 k = d * (sqrt((i + 0.5) / n) * blur) + way * (fract(i * 0.6180340 + 0.5) - 0.5);
          front += textureLod(layer, uv + k * half1 / res, lod);
        }
        front /= n;
      }
    }
  }
  vec3 c = front.rgb;
  if (front.a < 0.996) c += flatWorld(s, ray, at, ex, ey) * (1.0 - front.a);
  c = c * (1.0 + c * 0.05) / (1.0 + c * 0.17); // a soft shoulder, so the brightest paper keeps its tooth
  o = vec4(toSrgb(c) + dither(gl_FragCoord.xy), 1.0);
}`;

/** A canvas on the graphics card that is sent again when it was drawn on. */
class RedlinePlate implements Tex {
  readonly tex: WebGLTexture;
  width = 0;
  height = 0;
  private gl: WebGL2RenderingContext;
  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.tex = gl.createTexture()!;
  }
  /** Send the whole canvas, or only a box of it: x, y, width, height. */
  send(c: HTMLCanvasElement, box?: readonly number[]) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    const same = c.width === this.width && c.height === this.height;
    if (same && box) {
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, box[0]);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, box[1]);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, box[0], box[1], box[2], box[3], gl.RGBA, gl.UNSIGNED_BYTE, c);
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0);
      gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    } else if (same) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c);
    else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
      this.width = c.width;
      this.height = c.height;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
  }
}

export interface RedlineShot {
  camera: RedlineCamera;
  /** Point the lens is focused on. */
  sharp: Vec3;
  lens: number;
  /** Where the top sheet is, how far it goes while the shutter is open, and its height above the pile. */
  pull: Vec3;
  rush: Vec3;
  lift: number;
  next: Vec3;
  /** Is there any wax on the page? */
  waxed: boolean;
  lamp: Vec3;
  aim: Vec3;
  paper: string;
  desk: string;
  red: string;
  /** Point and direction of the pencil when the shutter opens and when it closes. */
  tip: [Vec3, Vec3];
  dir: [Vec3, Vec3];
  girth: number;
  /** Length of the pencil: long enough to leave the picture, where the hand would be. */
  reach: number;
  still: boolean;
  quality: number;
}

export const REDLINE_PILE: Vec3 = [9, 13, 0.012]; // how the next proof lies under the first
export const REDLINE_GRAIN = 0.8; // units per texel of the paper's tooth, the same for wax and scene

export class RedlineScene {
  readonly print: RedlinePlate;
  readonly wax: RedlinePlate;
  readonly under: RedlinePlate;
  private stamp: RedlinePlate;
  private g: GL;
  private pencil;
  private picture;
  private grit: Tex;
  private layer: Target;
  constructor(canvas: HTMLCanvasElement) {
    const g = (this.g = new GL(canvas));
    this.pencil = g.program(quadVert, redlinePencilFrag);
    this.picture = g.program(quadVert, redlineFrag);
    this.print = new RedlinePlate(g.gl);
    this.wax = new RedlinePlate(g.gl);
    this.under = new RedlinePlate(g.gl);
    this.stamp = new RedlinePlate(g.gl);
    this.layer = g.target(4, 4, { float: true });
    this.grit = g.texture({ data: redlineGrit(), width: 256, height: 256, channels: 4 }, { repeat: true, mipmap: true });
    // Foil on the barrel.
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 64;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.font = '600 40px "Helvetica Neue", Arial, sans-serif';
    ctx.textBaseline = 'middle';
    let x = 8;
    for (const ch of 'OVERSHOOT  744  CARMINE') { ctx.fillText(ch, x, 34); x += ctx.measureText(ch).width + 9; }
    this.stamp.send(c);
  }
  draw(s: RedlineShot, sheet: [number, number]) {
    const { g } = this;
    const { gl } = g;
    const { camera: c, reach, girth } = s;
    const { width: W, height: H } = g.canvas;
    const rgb = (css: string) => linear(css).slice(0, 3);
    const mid = (a: Vec3, b: Vec3): Vec3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    const focus = redlineProject(c, s.sharp)[2];
    const tip = mid(...s.tip), dir = unit3(mid(...s.dir));
    const common = {
      res: [W, H], eye: c.eye, fwd: c.fwd, right: c.right, up: c.up, tanY: c.tan,
      lamp: s.lamp, aim: s.aim, power: 1.22, paper: rgb(s.paper), red: rgb(s.red), tip, dir, girth, reach,
    };
    g.blend('off');
    // Both ends of the pencil in the picture: where, how wide, how blurred, how far they move. All of it is linear in between.
    const ends = [0, reach].map((far) => {
      const at = [0, 1].map((i) => redlineProject(c, add3(s.tip[i], s.dir[i], far)));
      const [x, y, z] = redlineProject(c, add3(tip, dir, far));
      return { x: x * c.aspect, y, half: (girth * 1.15) / (z * c.tan), haze: (s.lens / c.tan) * (1 / focus - 1 / z), dx: (at[1][0] - at[0][0]) * c.aspect, dy: at[1][1] - at[0][1] };
    });
    if (girth) {
      g.resize(this.layer, W, H);
      g.begin(this.layer);
      const edge = (k: 'x' | 'y', by: 1 | -1, size: number, off: number) => {
        const v = by * Math.max(...ends.map((e) => by * e[k] + e.half));
        return clamp(Math.round((v * H + off) / 2) + by * 2, 0, size);
      };
      const x0 = edge('x', -1, W, W), x1 = edge('x', 1, W, W), y0 = edge('y', -1, H, H), y1 = edge('y', 1, H, H);
      if (x1 > x0 && y1 > y0) {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(x0, y0, x1 - x0, y1 - y0);
        const near = redlineProject(c, add3(tip, dir, girth * 15))[2];
        this.pencil.use({ ...common, stamp: this.stamp, finer: Math.max(0, Math.log2(((2 * near * c.tan) / H / (girth * 13)) * 1024)) });
        g.draw();
        gl.disable(gl.SCISSOR_TEST);
      }
      gl.bindTexture(gl.TEXTURE_2D, this.layer.tex);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    g.begin(null);
    const [a, b] = ends;
    this.picture.use({
      ...common, print: this.print, wax: this.wax, under: this.under, grit: this.grit, layer: this.layer,
      lens: s.lens, focus, taps: s.still ? 16 : s.quality > 0.8 ? 9 : s.quality > 0.5 ? 7 : 5, pencilTaps: s.still ? 32 : s.quality > 0.8 ? 16 : s.quality > 0.5 ? 12 : 9,
      sheet, texel: this.print.width / sheet[0], gritScale: 1 / (256 * REDLINE_GRAIN), waxed: s.waxed ? 1 : 0,
      pull: s.pull, rush: s.rush, lift: s.lift, next: s.next, pile: REDLINE_PILE,
      lampSize: 85, desk: rgb(s.desk),
      zone: [a.x, a.y, b.x, b.y], haze: [a.haze, b.haze, a.half, b.half], smear: [a.dx, a.dy, b.dx, b.dy],
    });
    g.draw();
  }
  dispose() {
    for (const p of [this.print, this.wax, this.under, this.stamp]) this.g.gl.deleteTexture(p.tex);
    this.g.dispose();
  }
}

/** Slope and height of the paper's tooth. It is the same tooth the wax was laid on. */
function redlineGrit(): Uint8Array {
  const { data, size: n } = redlineTooth();
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const h = (dx: number, dy: number) => data[((y + dy + n) % n) * n + ((x + dx + n) % n)];
      out[i * 4] = 255 * clamp(0.5 + (h(1, 0) - h(-1, 0)) * 0.5);
      out[i * 4 + 1] = 255 * clamp(0.5 + (h(0, 1) - h(0, -1)) * 0.5);
      out[i * 4 + 2] = 255 * (1 - data[i]); // ranked: 0 = deepest pit
      out[i * 4 + 3] = 255;
    }
  }
  return out;
}
