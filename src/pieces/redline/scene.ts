import { GL, clamp, glslKit, linear, quadVert, type Tex } from '../../core';
import { redlineTooth } from './brush';

/**
 * The photograph: a pile of proofs on a dark desk, one lamp, one pencil, a lens with a real aperture.
 *
 * World units are those of the sheet: x to the right, y down the page, z up towards the lamp.
 * Every sample of a pixel starts at another point of the lens and at another moment of the shutter, so
 * depth of field, motion blur and smooth edges all come out of the same few rays.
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

const redlineFrag = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D print, wax, under, grit, stamp;
uniform vec2 res;
uniform vec3 eye, fwd, right, up;
uniform float tanY, lens, focus, samples, settle;
uniform vec2 sheet;             // size of a proof
uniform float texel, gritScale; // texels per unit
uniform vec3 pullA, pullB, next, pile; // where a sheet lies: shift and turn
uniform vec3 lamp, aim;
uniform float lampSize, power;
uniform vec3 paper, desk, red;
uniform vec3 tipA, tipB, dirA, dirB;
uniform vec4 zone;              // the pencil's place in the picture: from, to
uniform vec2 zoneWide;          // and half its width at both ends, blur included
uniform float girth, reach;     // radius and length of the pencil; no girth, no pencil
${glslKit}
const vec3 WARM = vec3(1.0, 0.905, 0.79);
const vec3 FILL = vec3(0.052, 0.056, 0.062);
const float SHARP = 0.205;      // how steeply the pencil is sharpened

float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

/* Page coordinates of a point of the desk, for a sheet that was moved and turned about its middle. */
vec2 page(vec2 p, vec3 pose) {
  vec2 q = p - pose.xy - sheet * 0.5;
  float c = cos(pose.z), s = sin(pose.z);
  return vec2(c * q.x + s * q.y, c * q.y - s * q.x) + sheet * 0.5;
}
float rim(vec2 q) { vec2 d = abs(q - sheet * 0.5) - sheet * 0.5; return length(max(d, vec2(0.0))) + min(max(d.x, d.y), 0.0); }

/* Light of the lamp at a point, before the surface has its say. */
vec3 shine(vec3 p, vec3 n, float wrap) {
  vec3 l = lamp - p;
  float d2 = dot(l, l);
  l *= inversesqrt(d2);
  float cone = smoothstep(0.70, 0.985, dot(l, normalize(lamp - aim)));
  return WARM * (power * (0.10 + 0.90 * cone) * dot(lamp - aim, lamp - aim) / max(d2, 0.55 * dot(lamp - aim, lamp - aim)) * max((dot(n, l) + wrap) / (1.0 + wrap), 0.0));
}

/* How much of the lamp the pencil hides from a point on the paper. */
float shade(vec3 p, vec3 tip, vec3 dir) {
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
  return smoothstep(r + soft, r - soft, gap) * min(1.0, r / soft);
}

vec3 sheetLight(vec3 p, vec2 q, vec3 tooth, vec3 tip, vec3 dir) {
  // A sheet is never quite flat: it bellies, and its corners rise.
  vec2 u = q / sheet;
  vec2 belly = vec2(cos(u.x * 5.1 + u.y * 2.3), cos(u.y * 4.3 - u.x * 1.7)) * 0.016;
  vec3 n = normalize(vec3(tooth.xy * 0.22 + belly, 1.0));
  return shine(p, n, 0.0) * (1.0 - 0.93 * shade(p, tip, dir)) + FILL;
}

/* What is printed and written at one spot of a sheet, on paper of this tooth. a: how much of it is ink. */
vec4 stuff(vec4 ink, vec4 mark, float lod, float tooth) {
  // Ink spreads a little and misses the deepest pits. A blurred letter has no edge to spread.
  float crisp = 1.0 - clamp(lod - 0.6, 0.0, 1.0);
  float cover = mix(ink.a, smoothstep(0.26, 0.70, ink.a + (tooth - 0.5) * 0.2), crisp);
  vec3 base = mix(paper * (0.985 + 0.03 * tooth), toLinear(ink.rgb / max(ink.a, 0.004)), cover * (0.998 - 0.012 * smoothstep(0.75, 1.0, tooth)));
  return vec4(mix(base, toLinear(mark.rgb / max(mark.a, 0.004)), pow(mark.a, 0.75) * (1.0 - 0.35 * cover)), cover);
}
/* Wet black and wax catch a trace of the lamp. */
vec3 gloss(vec3 p, vec3 tooth) {
  vec3 h = normalize(normalize(lamp - p) + normalize(eye - p));
  return WARM * power * pow(max(dot(h, normalize(vec3(tooth.xy * 0.25, 1.0))), 0.0), 40.0) * 0.008;
}

vec3 ground(vec2 at, float lod, float fine, vec3 tip, vec3 dir, vec3 pull) {
  vec3 p = vec3(at, 0.0);
  vec2 q = page(at, pull), q2 = page(at, next), q3 = page(at, pile);
  float d = rim(q), d2 = rim(q2), d3 = rim(q3);
  vec3 g = textureLod(grit, at * gritScale, fine).xyz;
  vec3 tooth = vec3(g.xy * 2.0 - 1.0, g.z);
  vec3 toLamp = lamp - p;
  vec2 lean = toLamp.xy / toLamp.z;

  bool first = d < 0.0, second = d2 < 0.0;
  if (first || second || d3 < 0.0) {
    vec2 s = first ? q : second ? q2 : q3;
    float e = first ? d : second ? d2 : d3;
    vec4 ink = first ? textureLod(print, s / sheet, lod) : second ? textureLod(under, s / sheet, lod) : vec4(0.0);
    vec4 top = stuff(ink, first ? textureLod(wax, s / sheet, lod) : vec4(0.0), lod, tooth.z);
    vec3 base = top.rgb;
    vec3 light = sheetLight(p, s, tooth, tip, dir);
    if (!first) {
      // The sheet above throws its shadow on this one, wider while it is being pulled away.
      float h = 5.0 + 0.05 * length(pull.xy);
      float w = 3.0 + h * 0.55;
      light = mix(light, FILL * 0.8, 0.8 * smoothstep(w, -w, rim(page(at + lean * h * 0.8, pull))));
    }
    // The cut edge: bright where it faces the lamp.
    vec2 off = s - sheet * 0.5, near = sheet * 0.5 - abs(off);
    vec2 face = near.x < near.y ? vec2(off.x > 0.0 ? 1.0 : -1.0, 0.0) : vec2(0.0, off.y > 0.0 ? 1.0 : -1.0);
    base *= 1.0 + smoothstep(-1.8, -0.6, e) * (dot(face, normalize(lean)) > 0.0 ? 0.16 : -0.42);
    return base * light + gloss(p, tooth) * top.a;
  }

  // The desk: dark linoleum, a broad dull sheen where the lamp stands.
  vec3 broad = textureLod(grit, at * gritScale * 0.31, max(fine - 1.5, 0.0)).xyz;
  vec3 n = normalize(vec3((g.xy + broad.xy - 1.0) * 0.08, 1.0));
  vec3 l = normalize(toLamp), v = normalize(eye - p), h = normalize(l + v);
  float corner = smoothstep(0.55, 1.0, abs(q3.x / sheet.x * 2.0 - 1.0)) * smoothstep(0.55, 1.0, abs(q3.y / sheet.y * 2.0 - 1.0));
  float rise = 9.0 + 30.0 * corner, wide = 4.0 + rise * 0.5;
  float under1 = smoothstep(wide, -wide, min(rim(page(at + lean * rise, pile)), rim(page(at + lean * rise, next))));
  float lifted = 9.0 + 0.05 * length(pull.xy);
  float above = smoothstep(lifted, -lifted, rim(page(at + lean * lifted, pull)));
  float dark = max(under1, above) * 0.9;
  float hidden = max(dark, 0.95 * shade(p, tip, dir));
  vec3 e = shine(p, n, 0.0) * (1.0 - hidden);
  float sheen = pow(max(dot(n, h), 0.0), 22.0) * 0.16 + pow(max(dot(n, h), 0.0), 4.0) * 0.02;
  return desk * (0.9 + 0.25 * broad.z) * (e + FILL * (1.0 - 0.6 * under1)) + e * sheen * 0.45;
}

/* What shiny things see: the lamp, the dark room, the lit paper below. */
vec3 room(vec3 p, vec3 r, float rough) {
  vec3 l = normalize(lamp - p);
  float c = dot(r, l);
  vec3 sky = vec3(0.018) + WARM * power * (smoothstep(1.0 - 0.035 - rough * 0.25, 1.0 - 0.012, c) * mix(3.2, 0.7, rough) + 0.05 * pow(max(c, 0.0), 6.0));
  return mix(sky, paper * WARM * power * 0.42, smoothstep(0.05, -0.25, r.z));
}

/* A hexagonal prism cut by a cone: both are convex, so one entry and one exit are all there is to find.
   The scallops where lacquer meets wood come out by themselves. */
bool pencil(vec3 ro, vec3 rd, vec3 tip, vec3 dir, out float hitAt, out vec3 color) {
  hitAt = 1e9;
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
  hitAt = t0;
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
      if (st.x > 0.0 && st.x < 1.0) base = mix(base, vec3(0.86, 0.84, 0.80), textureLod(stamp, st, 1.0).a * 0.92);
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

/* A ray from somewhere on the lens through a point of the picture. */
void aimRay(vec2 s, vec2 disc, out vec3 from, out vec3 rd) {
  vec3 ray = fwd + right * (s.x * tanY) + up * (s.y * tanY);
  from = eye + (right * disc.x + up * disc.y) * lens;
  rd = normalize(eye + ray * focus - from);
}
/* Order in which the first few points already cover the lens. */
vec2 iris(float i, float seed) {
  float w = 6.2831853 * (seed + i * 0.6180340);
  return vec2(cos(w), sin(w)) * sqrt(fract(0.37 + seed + i * 0.7548777));
}
vec2 spot(float i) { return ((gl_FragCoord.xy + fract(vec2(0.7548777, 0.5698403) * (i + 0.5)) - 0.5) * 2.0 - res) / res.y; }

/* The desk and everything lying flat on it. */
vec3 flatWorld(vec2 s, float seed) {
  vec3 ray = fwd + right * (s.x * tanY) + up * (s.y * tanY);
  vec3 p = eye - ray * (eye.z / ray.z);
  float deep = dot(p - eye, fwd), foot = deep * tanY * 2.0 / res.y * 0.8, blot = lens * abs(deep - focus) / focus;
  vec2 q = page(p.xy, pullA);
  float d = rim(q), clear = blot * 1.5 + 4.0;
  float fine = max(log2(max(foot, blot * 1.2) * gritScale * 256.0), 0.0);
  vec3 tip = mix(tipA, tipB, 0.5), dir = normalize(dirA + dirB);
  // Most of the picture is one plain surface, and its light changes slowly: ask once, and spend the taps on the print.
  if (pullA == pullB && d < -clear) {
    vec3 g = textureLod(grit, p.xy * gritScale, fine).xyz, tooth = vec3(g.xy * 2.0 - 1.0, g.z);
    float taps = blot < foot ? 2.0 : max(3.0, floor(samples * 0.36));
    float wide = blot < foot ? foot * 0.75 : max(foot, blot * 2.2 / sqrt(taps)), lod = max(log2(wide * texel), 0.0);
    vec4 all = vec4(0.0);
    for (float i = 0.0; i < 24.0; i++) {
      if (i >= taps) break;
      vec2 at = (q + iris(i, seed) * max(blot, foot * 0.5)) / sheet;
      all += stuff(textureLod(print, at, lod), textureLod(wax, at, lod), lod, tooth.z);
    }
    all /= taps;
    return all.rgb * sheetLight(p, q, tooth, tip, dir) + gloss(p, tooth) * all.a;
  }
  if (min(d, min(rim(page(p.xy, next)), rim(page(p.xy, pile)))) > clear) return ground(p.xy, 0.0, fine, tip, dir, pullA);
  // Edges, and anything that moves.
  vec3 sum = vec3(0.0), lo = vec3(9.0), hi = vec3(-9.0);
  float n = 0.0, spread = 1.5 / sqrt(samples);
  for (float i = 0.0; i < 48.0; i++) {
    if (i >= samples || (i == settle && pullA == pullB && all(lessThan(hi - lo, vec3(0.012) + lo * 0.06)))) break;
    vec3 from, rd;
    aimRay(spot(i), iris(i, seed), from, rd);
    vec3 at = from - rd * (from.z / rd.z);
    float w = max(foot, 2.0 * blot * spread);
    vec3 c = ground(at.xy, max(log2(w * texel), 0.0), max(log2(w * gritScale * 256.0), 0.0), tip, dir, mix(pullA, pullB, fract(seed + i * 0.5436890)));
    lo = min(lo, c); hi = max(hi, c); sum += c; n++;
  }
  return sum / n;
}

void main() {
  float seed = ign(gl_FragCoord.xy);
  vec2 s = (gl_FragCoord.xy * 2.0 - res) / res.y;
  vec3 sum = vec3(0.0);
  float n = 0.0, met = 0.0;
  vec2 along = zone.zw - zone.xy;
  float u = clamp(dot(s - zone.xy, along) / max(dot(along, along), 1e-6), 0.0, 1.0);
  if (girth > 0.0 && length(s - zone.xy - along * u) < mix(zoneWide.x, zoneWide.y, u)) {
    for (float i = 0.0; i < 48.0; i++) {
      if (i >= samples || (i == settle * 2.0 && met == 0.0)) break;
      float shut = fract(seed + i * 0.5436890);
      vec3 from, rd, c;
      float t;
      aimRay(spot(i), iris(i, seed), from, rd);
      if (pencil(from, rd, mix(tipA, tipB, shut), normalize(mix(dirA, dirB, shut)), t, c)) { sum += min(c, vec3(3.0)); met++; }
      n++;
    }
  }
  vec3 c = met > 0.0 ? sum / met : vec3(0.0);
  if (met < n || n == 0.0) c = mix(flatWorld(s, seed), c, n > 0.0 ? met / n : 0.0);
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
  send(c: HTMLCanvasElement) {
    const { gl } = this;
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (c.width === this.width && c.height === this.height) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, c);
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
  pull: [Vec3, Vec3];
  next: Vec3;
  lamp: Vec3;
  aim: Vec3;
  paper: string;
  desk: string;
  red: string;
  tip: [Vec3, Vec3];
  dir: [Vec3, Vec3];
  girth: number;
  /** Length of the pencil: long enough to leave the picture, where the hand would be. */
  reach: number;
  still: boolean;
  quality: number;
}

export const REDLINE_PILE: Vec3 = [9, 13, 0.012]; // how the next proof lies under the first

export class RedlineScene {
  readonly print: RedlinePlate;
  readonly wax: RedlinePlate;
  readonly under: RedlinePlate;
  private stamp: RedlinePlate;
  private g: GL;
  private program;
  private grit: Tex;
  constructor(canvas: HTMLCanvasElement) {
    const g = (this.g = new GL(canvas));
    this.program = g.program(quadVert, redlineFrag);
    this.print = new RedlinePlate(g.gl);
    this.wax = new RedlinePlate(g.gl);
    this.under = new RedlinePlate(g.gl);
    this.stamp = new RedlinePlate(g.gl);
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
    const { camera: c } = s;
    const rgb = (css: string) => linear(css).slice(0, 3);
    const n = s.still ? 32 : s.quality > 0.8 ? 12 : s.quality > 0.5 ? 9 : 6;
    const focus = redlineProject(c, s.sharp)[2];
    // Which part of the picture the pencil can touch, however much it is out of focus.
    const { reach } = s;
    const ends = s.girth ? [0, 1].map((i) => {
      const at = s.tip.map((p, j) => redlineProject(c, add3(p, s.dir[j], i * reach)));
      const [x, y, z] = [0, 1, 2].map((a) => (at[0][a] + at[1][a]) / 2);
      const wide = (s.girth * 1.15 + (s.lens * Math.abs(z - focus)) / focus) / (z * c.tan) + Math.hypot((at[0][0] - at[1][0]) * c.aspect, at[0][1] - at[1][1]) / 2;
      return { x: x * c.aspect, y, wide: wide + 8 / g.canvas.height };
    }) : [{ x: 9, y: 9, wide: 0 }, { x: 9, y: 9, wide: 0 }];
    g.blend('off');
    g.begin(null);
    this.program.use({
      print: this.print, wax: this.wax, under: this.under, grit: this.grit, stamp: this.stamp,
      res: [g.canvas.width, g.canvas.height], eye: c.eye, fwd: c.fwd, right: c.right, up: c.up, tanY: c.tan,
      lens: s.lens, focus, samples: n, settle: s.still ? 7 : 4,
      sheet, texel: this.print.width / sheet[0], gritScale: 1 / (256 * 0.6),
      pullA: s.pull[0], pullB: s.pull[1], next: s.next, pile: REDLINE_PILE,
      lamp: s.lamp, aim: s.aim, lampSize: 85, power: 1.22,
      paper: rgb(s.paper), desk: rgb(s.desk), red: rgb(s.red),
      tipA: s.tip[0], tipB: s.tip[1], dirA: s.dir[0], dirB: s.dir[1], girth: s.girth, reach,
      zone: [ends[0].x, ends[0].y, ends[1].x, ends[1].y], zoneWide: [ends[0].wide, ends[1].wide],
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
