import { glslKit } from '../../core';

/** Paper fibre: a slope along the light and a density, tiling. Baked once. */
export const mirrorToothFrag = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cell(vec2 p, float n) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h1(mod(i, n)), h1(mod(i + vec2(1.0, 0.0), n)), f.x), mix(h1(mod(i + vec2(0.0, 1.0), n)), h1(mod(i + 1.0, n)), f.x), f.y);
}
float tooth(vec2 p) {
  float a = cell(p * 24.0, 24.0) * 0.30 + cell(p * 61.0 + 7.0, 61.0) * 0.30 + cell(p * vec2(128.0, 97.0) + 3.0, 128.0 * 97.0) * 0.40;
  return a + 0.18 * cell(p * 7.0, 7.0);
}
void main() {
  float e = 1.0 / 512.0, a = tooth(uv);
  o = vec4(0.5 + (tooth(uv + vec2(e, 0.0)) - a) * 1.6, 0.5 + (tooth(uv + vec2(0.0, e)) - a) * 1.6, a / 1.18, 1.0);
}`;

/**
 * Light on the paper around the cylinder, in polar coordinates (angle; 0..1 inside its foot, then the logarithm of the
 * distance). x: how much of the key light arrives, y: how much of the room, z: key light thrown back by the steel.
 */
export const MIRROR_FIELD = 10; // farthest distance in the map
const mirrorPolar = `
const float PI = 3.14159265;
const float FIELD = ${MIRROR_FIELD.toFixed(1)};
vec2 toMap(vec2 p) { float r = length(p); return vec2(atan(p.y, p.x) / (2.0 * PI), r < 1.0 ? 0.2 * r : 0.2 + max(0.8 * log(r) / log(FIELD), 0.0032)); }
vec2 fromMap(vec2 m) { float a = m.x * 2.0 * PI, r = m.y < 0.2 ? m.y / 0.2 : exp((m.y - 0.2) / 0.8 * log(FIELD)); return vec2(cos(a), sin(a)) * r; }
`;
export const mirrorFieldFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec3 key;              // where the lamp stands
uniform vec2 pane;             // half its width and height
uniform vec2 body;             // foot and top of the cylinder
uniform float steel;
out vec4 o;
${mirrorPolar}
/* Along one direction, the stretch of the way that runs under the cylinder. */
vec2 chord(float m, float turn) {
  float s = m * sin(turn), k = sqrt(max(1.0 - s * s, 0.0));
  return max(m * cos(turn) + vec2(-k, k), 0.0);
}
void main() {
  vec2 p = fromMap(uv);
  float m = length(p), round_ = m < 1.0 ? PI : asin(1.0 / m);
  vec2 l = key.xy - p, to = -p / max(m, 1e-4);
  float far = length(l), wide = atan(pane.x / far);
  l /= far;
  float turn = m < 0.02 ? 0.0 : atan(l.x * to.y - l.y * to.x, dot(l, to));
  /* The lamp, sliced by height; across, the overlap of two arcs is known exactly. */
  float a = max(turn - round_, -wide), b = min(turn + round_, wide), over = clamp((b - a) / (2.0 * wide), 0.0, 1.0);
  if (m < 1.0) over = 1.0;
  vec2 run = chord(m, m < 1.0 ? turn : clamp(turn, -round_, round_) * 0.8);
  float lost = 0.0;
  for (int i = 0; i < 24; i++) {
    float h = key.z + pane.y * ((float(i) + 0.5) / 12.0 - 1.0), rise = h / far, w = pane.y / 12.0 / far * max(run.y, 0.2) + 0.002;
    lost += smoothstep(-w, w, run.y * rise - body.x) * smoothstep(-w, w, body.y - run.x * rise);
  }
  float lamp = 1.0 - over * lost / 24.0;
  /* The rest of the room is a dome: count what the cylinder takes out of it. */
  float gone = 0.0;
  float arc = m < 1.0 ? PI : round_;
  for (int i = 0; i < 12; i++) {
    float d = ((float(i) + 0.5) / 6.0 - 1.0) * arc;
    vec2 c = chord(m, m < 1.0 ? d : d * 0.99);
    vec2 e = vec2(body.x / max(c.y, 1e-3), body.y / max(c.x, 1e-3));
    e = e * e / (1.0 + e * e);
    gone += max(e.y - e.x, 0.0);
  }
  float dome = 1.0 - gone / 12.0 * arc / PI;
  /* What the steel throws back: the same reflection as the print's, with the lamp for an eye. */
  float back = 0.0;
  if (m > 1.0) for (int k = 0; k < 7; k++) {
    float s = (float(k) - 3.0) / 3.5;
    vec2 L = key.xy + vec2(-l.y, l.x) * pane.x * s;
    float dist = length(L);
    L /= dist;
    vec2 q0 = vec2(dot(p, vec2(-L.y, L.x)), dot(p, L));  // turned so that the lamp is straight ahead
    float phi = atan(q0.x, q0.y), t = phi * m / (2.0 * m - 1.0);
    for (int i = 0; i < 5; i++) {
      float sn = sin(t), cs = cos(t), w = q0.x * cs - q0.y * sn, v = q0.x * sn + q0.y * cs, lp = sqrt(max(1.0 + m * m - 2.0 * v, 1e-6));
      float g = sn - w / lp, dg = cs + v / lp - w * w / (lp * lp * lp);
      t -= clamp(g / max(dg, 0.05), -0.5, 0.5);
    }
    float cs = cos(t), v = q0.x * sin(t) + q0.y * cs, lp = sqrt(max(1.0 + m * m - 2.0 * v, 1e-6));
    float z = lp * key.z / dist, w = 0.02 + 0.14 * lp;
    if (cs > 0.0 && v > 1.0) back += cs / (cs + 2.0 * lp) * smoothstep(-w, w, z - body.x) * smoothstep(-w, w, body.y - z);
  }
  o = vec4(lamp, dome, steel * back / 7.0, 1.0);
}`;

export const mirrorFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D word, tooth, field;
uniform vec3 eye0, eye1, right0, right1, up0, up1, front0, front1;  // now, and when the shutter closes
uniform vec4 lens0, lens1;     // shift, and half the frame
uniform vec4 body0, body1;     // middle of the cylinder, foot and top
uniform vec2 px;               // one pixel, in frames
uniform vec4 stand;            // where the word is read from: distance on the ground, height, cos and sin of the way down
uniform vec4 plate;            // the word there: left, bottom, one over width and height
uniform vec4 look;             // blank edge of the plate, texels, roughness, outer radius of the print
uniform vec3 paper, first, second, steel;
uniform vec3 key, keyRight, keyUp;
uniform vec4 pane;             // half width and height of the lamp, its radiance, strength on paper
uniform vec2 room;             // light from everywhere; tooth
uniform vec2 rim;              // the line on the paper where the cylinder belongs; where the paper ends
uniform float mirrored;        // the studio is set up the other way round when the camera comes from the left
uniform int taps;
uniform float loose;           // farther than this from the cylinder no edge of it can matter
out vec4 o;
${glslKit}${mirrorPolar}

/** One ray and the upright cylinder. x: inside its outline, y and z: height where the ray enters and leaves, w: how far away. */
vec4 meet(vec3 e, vec3 d, vec2 mid) {
  vec2 h = e.xy - mid;
  float a = max(dot(d.xy, d.xy), 1e-7), b = dot(h, d.xy), c = h.x * d.y - h.y * d.x, k = sqrt(max(a - c * c, 0.0));
  vec2 t = (-b + vec2(-k, k)) / a;
  return vec4(1.0 - abs(c) / sqrt(a), e.z + d.z * t, t.x);
}
/** Its outline, in parts that all change evenly across the frame: the straight sides, the discs at the top and at the foot, and where the middle of the ray is. */
vec4 outline(vec3 e, vec3 d, vec4 b) {
  vec2 h = e.xy - b.xy;
  float a = max(dot(d.xy, d.xy), 1e-7);
  vec2 t = min((b.wz - e.z) / d.z, 200.0);
  return vec4(1.0 - abs(h.x * d.y - h.y * d.x) / sqrt(a), t.x > 0.0 ? 1.0 - length(h + d.xy * t.x) : -1.0, t.y > 0.0 ? 1.0 - length(h + d.xy * t.y) : -1.0, e.z - d.z * dot(h, d.xy) / a);
}
const vec3 TUBE_A = vec3(0.032, -0.7314, -0.6820), TUBE_B = vec3(0.03, -0.9135, 0.4067);  // half width, and the way square to it
vec2 table(vec3 e, vec3 d) { return e.xy - d.xy * (e.z / d.z); }
/** Off the steel and down to the table. */
vec2 bounce(vec3 e, vec3 d, vec2 mid) {
  vec4 m = meet(e, d, mid);
  vec2 q = e.xy - mid + d.xy * m.w;
  q /= max(length(q), 1e-4);
  return mid + q - (d.xy - 2.0 * dot(d.xy, q) * q) * (m.y / d.z);
}
/** From a place on the steel, at angle t, to the picture that the reader sees. */
vec2 seen(float t, vec2 p) {
  float s = sin(t), c = cos(t);
  vec2 q = vec2(s, -c);
  float le = length(vec2(s, stand.x - c)), lp = length(p - q), z = stand.y * lp / (le + lp);
  float y = stand.x - c, h = z - stand.y, den = y * stand.z - h * stand.w;
  return (vec2(s, y * stand.w + h * stand.z) / den - plate.xy) * plate.zw;
}
/**
 * The print. For a place on the table: where on the steel must light turn to reach the reader (Alhazen's problem),
 * and which part of the word lies on that ray? Newton finds it; the slope of the answer gives the footprint.
 */
vec2 ink(vec2 p, vec2 da, vec2 db, vec2 dm, vec2 dr) {
  float r = length(p);
  float cut = length(da) + length(db) + 2.0 * length(dr);
  if (r > look.w + cut || r < 1.0 || p.y > rim.y) return vec2(0.0);
  float phi = atan(p.x, -p.y), far = r / max(r - 1.0, 0.002), near = stand.x / (stand.x - 1.0);
  float t = phi * far / (far + near), g = 0.0, dg = 1.0, s = 0.0, c = 1.0, w = 0.0, v = 0.0, lp = 1.0, le = 1.0;
  for (int i = 0; i < 4; i++) {
    s = sin(t); c = cos(t);
    w = p.x * c + p.y * s; v = p.x * s - p.y * c;
    lp = 1.0 / sqrt(max(1.0 + r * r - 2.0 * v, 1e-8)); le = 1.0 / sqrt(1.0 + stand.x * stand.x - 2.0 * stand.x * c);
    g = stand.x * s * le - w * lp;
    dg = stand.x * c * le - stand.x * s * stand.x * s * le * le * le + v * lp - w * w * lp * lp * lp;
    if (i < 3) t = clamp(t - clamp(g / max(dg, 0.08), -0.5, 0.5), -1.55, 1.55);
  }
  if (v < 1.02 || c * stand.x < 1.02) return vec2(0.0);
  vec2 at = seen(t, p);
  if (abs(at.x - 0.5) > 1.0 || abs(at.y - 0.5) > 1.0 + 40.0 * look.z) return vec2(0.0);
  /* How the picture moves when the place on the table does. */
  vec2 q = vec2(s, -c), slope = (vec2(c, s) * lp - w * (p - q) * lp * lp * lp) / dg;
  const float E = 0.004;
  vec2 ax = (seen(t + slope.x * E, p + vec2(E, 0.0)) - at) / E, ay = (seen(t + slope.y * E, p + vec2(0.0, E)) - at) / E;
  mat2 J = mat2(ax, ay);
  vec2 span = look.y / plate.zw * min(plate.z, plate.w);
  vec2 a = J * da * span, b = J * db * span, m = J * dm * span, f = J * dr * span;
  /* Everything that smears one pixel, as one ellipse: the pixel, the shutter, the brushed steel. */
  float xx = 0.7 * (a.x * a.x + b.x * b.x) + m.x * m.x + f.x * f.x, yy = 0.7 * (a.y * a.y + b.y * b.y) + m.y * m.y + f.y * f.y, xy = 0.7 * (a.x * a.y + b.x * b.y) + m.x * m.y + f.x * f.y;
  float mean = 0.5 * (xx + yy), off = sqrt(max(0.25 * (xx - yy) * (xx - yy) + xy * xy, 0.0));
  float major = sqrt(mean + off), minor = sqrt(max(mean - off, 0.0));
  vec2 way = off < 1e-9 ? vec2(1.0, 0.0) : abs(xx - mean - off) > abs(yy - mean - off) ? vec2(xy, mean + off - xx) : vec2(mean + off - yy, xy);
  way /= max(length(way), 1e-9);
  major = min(major, look.y);
  float n = clamp(ceil(major / max(minor, 0.9) * 1.4), 1.0, float(taps)), level = log2(max(max(minor, 0.9 * major / n), 0.7));
  vec2 step_ = way * major / span / n * 1.5;                // tapered ends, so the outer taps reach further
  // Every pixel opens its shutter at a slightly different moment: no copies to count.
  float late = n > 2.5 ? fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5 : 0.0;
  vec2 sum = vec2(0.0);
  float all = 0.0;
  for (int i = 0; i < 14; i++) {
    if (float(i) >= n) break;
    float k = float(i) - 0.5 * (n - 1.0) + late;
    vec2 u = at + step_ * k;
    vec2 inside = step(vec2(-0.03), u) * step(u, vec2(1.03));
    float weight = max(1.0 - 0.9 * abs(k) / (0.5 * n), 0.0);
    sum += textureLod(word, look.x + u * (1.0 - 2.0 * look.x), level).rg * inside.x * inside.y * weight;
    all += weight;
  }
  return sum / all;
}
/** What stands in the dark end of the room, as the waxed table shows it: two upright tubes and a faint backdrop. */
float wax(vec3 from, float fine) {
  vec2 a = -from.xy * vec2(mirrored, 1.0) / max(length(from.xy), 1e-3), wide = vec2(TUBE_A.x, TUBE_B.x);
  float gloss = 0.04 + 0.96 * pow(1.0 - clamp(from.z, 0.0, 1.0), 5.0);
  vec2 off = abs(vec2(dot(a, TUBE_A.yz), dot(a, TUBE_B.yz))) , ahead = vec2(dot(a, vec2(TUBE_A.z, -TUBE_A.y)), dot(a, vec2(TUBE_B.z, -TUBE_B.y)));
  float soft = max(fine, 0.03);
  vec2 on = clamp((wide - off) / soft + 0.5, 0.0, 1.0) * min(vec2(1.0), 2.0 * wide / soft) * step(0.0, ahead);
  return gloss * (8.0 * on.x + 6.0 * on.y + 0.09 * exp(-2.0 * (1.0 - a.y)));
}
/** Paper with its print and its light. The four vectors are what one pixel covers there, fine is the angle it covers. */
vec3 ground(vec2 p, vec2 da, vec2 db, vec2 dm, vec2 dr, vec3 from, vec2 mid, float fine) {
  /* Behind the paper's edge the table goes on: black, waxed, with a broad reflection of the lamp. */
  float past = clamp(0.5 + (p.y - rim.y) / (abs(da.y) + abs(db.y) + abs(dm.y) + abs(dr.y) + 0.01), 0.0, 1.0);
  float size = length(da) + length(db) + length(dm) + length(dr);
  vec2 q = p - mid;
  float reach = length(q);
  vec3 lit = reach > FIELD - 0.2 ? vec3(1.0, 1.0, 0.0) : mix(textureLod(field, toMap(q), 0.0).xyz, vec3(1.0, 1.0, 0.0), smoothstep(FIELD * 0.6, FIELD - 0.3, reach));
  vec3 way = key - vec3(p, 0.0);
  float d2 = dot(way, way), d = sqrt(d2), fall = way.z * way.z / d2 * dot(key, key) / d2;   // a large lamp seen at a slant
  float strong = pane.w * fall;
  vec3 h = normalize(from) + way / d, table_ = vec3(0.0);
  if (past > 0.0) {
    table_ += 0.006 * (strong * (lit.x + lit.z) + room.x * lit.y) + 0.035 * exp(-2.2 * dot(h.xy, h.xy) / (h.z * h.z)) * lit.x + wax(from, fine);
    if (past >= 1.0) return table_;
  }
  vec3 fibre = textureLod(tooth, p * 0.55, log2(max(size * 0.55 * 512.0, 1.0))).xyz;
  float grain = dot(fibre.xy - 0.5, way.xy) / way.z;
  vec3 light = vec3(strong * (lit.x * (1.0 + room.y * grain) + lit.z) + room.x * lit.y);
  vec2 k = ink(p, da, db, dm, dr);
  float r = length(p), line = clamp((rim.x * 0.5 + size * 0.35 - abs(r - 1.0)) / max(size * 0.7, 1e-4), 0.0, 1.0) * min(1.0, rim.x / max(size * 0.7, 1e-4));
  k.x = max(k.x, rim.x > 0.0 ? line : 0.0);
  float dark = clamp(k.x + k.y, 0.0, 1.0);
  vec3 c = mix(paper * (1.0 - 0.05 * room.y * (fibre.z - 0.5)), (first * k.x + second * k.y) / max(k.x + k.y, 1e-3), dark);
  /* Ink lies on the paper as a film and has a soft shine of its own. */
  float shine = exp(-40.0 * dot(h.xy, h.xy) / (h.z * h.z)) * lit.x;
  c = c * light + dark * (0.012 * light + 0.022 * shine);
  return past > 0.0 ? mix(c, table_, past) : c;
}
float pane_(vec3 d, vec3 n, vec3 r, vec3 u, vec2 half_, float soft) {
  float k = dot(d, n);
  if (k < 0.02) return 0.0;
  vec2 q = abs(vec2(dot(d, r), dot(d, u)) / k) - half_;
  vec2 e = 1.0 - smoothstep(-soft, soft, q);
  vec2 m = (q + half_) / half_;
  return e.x * e.y / (1.0 + 0.7 * dot(m, m));      // a soft box is brightest in its middle
}
/** The studio, for what looks up: a dark room, the lamp, two strips, a window far behind, and a pale wall low down. */
vec3 studio(vec3 d, float soft) {
  float dist = length(key);
  vec3 w = vec3(d.x * mirrored, d.yz);
  float c = pane.z * pane_(d, key / dist, keyRight, keyUp, pane.xy / dist, 0.05 + soft);
  vec3 a = normalize(vec3(-keyRight.xy * 0.2 - key.xy / dist, 0.55));
  c += 1.5 * pane_(d, a, normalize(vec3(-a.y, a.x, 0.0)), normalize(vec3(-a.x * a.z, -a.y * a.z, dot(a.xy, a.xy))), vec2(1.1, 0.10), 0.05 + soft);
  c += 2.6 * pane_(d, vec3(0.0, -0.45, 0.893), vec3(1.0, 0.0, 0.0), vec3(0.0, 0.893, 0.45), vec2(0.75, 0.10), 0.04 + soft);
  c += 18.0 * pane_(w, vec3(0.37, 0.795, 0.48), vec3(0.907, -0.422, 0.0), vec3(-0.202, -0.435, 0.877), vec2(0.085, 0.42), 0.02 + soft);
  c += 0.30 * exp(-abs(d.z) * 3.0) + 0.045;
  return vec3(c);
}
/** Light that a turned surface scatters up and down but not sideways: a lamp becomes a vertical streak. */
float streak(vec2 d, float down, float spread, vec2 lamp, float half_, float low, float high) {
  float a = atan(d.x * lamp.y - d.y * lamp.x, dot(d, lamp));
  float across = smoothstep(-half_ - 0.16, -half_ + 0.16, a) * (1.0 - smoothstep(half_ - 0.16, half_ + 0.16, a));
  return across * (atan((high + down) / spread) - atan((low + down) / spread)) / PI;
}
void main() {
  vec2 f = uv * 2.0 - 1.0;
  vec2 g = f * lens0.zw + lens0.xy;
  vec3 d = front0 + right0 * g.x + up0 * g.y, dx = right0 * (2.0 * px.x * lens0.z), dy = up0 * (2.0 * px.y * lens0.w);
  vec2 g1 = f * lens1.zw + lens1.xy;
  vec3 d1 = front1 + right1 * g1.x + up1 * g1.y;
  d.z = min(d.z, -0.02); d1.z = min(d1.z, -0.02);
  vec4 m = meet(eye0, d, body0.xy);
  float hit = 0.0, lid = 0.0, slide = 0.0;
  if (m.w > 0.0 && body0.z < min(40.0, eye0.z - 0.05) && m.x > -loose && m.y > body0.z - loose * 4.0 && m.z < body0.w + loose * 4.0) {
    /* Edges: how far inside, against how much that changes over one pixel and over the open shutter. */
    vec4 in0 = outline(eye0, d, body0), run = 2.0 * (outline(eye1, d1, body1) - in0);
    vec4 wide = abs(outline(eye0, d + dx, body0) - in0) + abs(outline(eye0, d + dy, body0) - in0) + abs(run) + 1e-5;
    vec3 cov = clamp(0.5 + in0.xyz / wide.xyz, 0.0, 1.0);
    lid = cov.y;
    float up = step(body0.z, in0.w) * step(in0.w, body0.w);
    hit = max(max(cov.y, cov.z), cov.x * up);
    slide = abs(run.y);
  }
  vec3 c = vec3(0.0);
  vec3 toEye = -normalize(d);
  if (hit < 1.0) {
    vec2 p = table(eye0, d);
    c = (1.0 - hit) * ground(p, table(eye0, d + dx) - p, table(eye0, d + dy) - p, (table(eye1, d1) - p) * 2.0, vec2(0.0), toEye, body0.xy, 2.0 * px.x * lens0.z);
  }
  if (hit > 0.0) {
    vec2 h = eye0.xy - body0.xy + d.xy * m.w;
    vec2 n = h / max(length(h), 1e-4);
    vec3 v = -toEye;
    float top = body0.w - m.y;                        // below the upper edge
    float wt = min(abs(meet(eye0, d + dx, body0.xy).y - m.y) + abs(meet(eye0, d + dy, body0.xy).y - m.y) + slide * abs(d.z) + 1e-4, 1.0);
    float side = 1.0 - lid / hit, bevel = 0.028;
    vec3 s = vec3(0.0);
    float face = clamp(-dot(v.xy, n), 0.0, 1.0);
    if (side > 0.0) {
      vec2 p = bounce(eye0, d, body0.xy);
      vec2 out_ = (d.xy - 2.0 * dot(d.xy, n) * n), way = normalize(out_ + 1e-6);
      float level = max(length(v.xy), 1e-3), down = atan(-v.z / level), long_ = length(p - body0.xy - n);
      // Rings left by the lathe tip the reflection up and down, the more the farther it has to go.
      vec2 rough = way * long_ * look.z * 2.0 / max(sin(down) * cos(down), 0.15);
      vec3 sees = ground(p, bounce(eye0, d + dx, body0.xy) - p, bounce(eye0, d + dy, body0.xy) - p, (bounce(eye1, d1, body1.xy) - p) * 2.0, rough, vec3(-way * level, -v.z), body0.xy, 4.0 * px.x * lens0.z * m.w / max(face, 0.05));
      float fres = pow(1.0 - face * level, 5.0);
      vec3 F = steel + (1.0 - steel) * fres;
      float rings = textureLod(tooth, vec2(0.37, m.y * 0.9), log2(max(wt * 0.9 * 512.0, 1.0))).z - 0.42;
      float spread = 0.10 + look.z * 6.0, dist = length(key.xy), low = atan((key.z - pane.y) / dist), high = atan((key.z + pane.y) / dist);
      float haze = pane.z * streak(way, down, spread, key.xy / dist, pane.x / dist, low, high);
      haze += 2.0 * streak(way, down, spread, vec2(-0.77 * mirrored, 0.638), 0.2, -0.1, 0.9);
      haze *= 1.0 + 1.5 * rings;
      F *= 1.0 + (0.06 + 0.5 * look.z) * rings;
      float lost = min(0.5, look.z * 3.0);
      s = side * (F * (sees * (1.0 - lost) + vec3(haze + lost * 0.35)));
    }
    if (side < 1.0) {
      vec3 q = eye0 + d * ((body0.w - eye0.z) / d.z);
      vec2 rad = q.xy - body0.xy;
      float r = length(rad);
      rad /= max(r, 0.02);
      vec3 sum = vec3(0.0);
      float sig = 0.10 + look.z * 2.0, rings = textureLod(tooth, vec2(0.71, r * 0.8), log2(max(wt * 0.8 * 512.0, 1.0))).z - 0.42;
      for (int i = 0; i < 9; i++) {
        float a = (float(i) - 4.0) / 4.0 + rings * 0.3;
        a *= 0.3 + 0.7 * abs(a);                       // most facets lie almost flat, a few lean a lot
        vec3 nn = normalize(vec3(rad * a * sig * 4.0, 1.0));
        sum += studio(reflect(v, nn), 0.09) / 9.0;
      }
      // Facing the lamp squarely it burns, as steel does, but never so far that the turning marks are lost.
      s += (1.0 - side) * steel * 1.45 * (1.0 - exp(-sum / 1.45)) * (1.0 + 0.7 * rings);
    }
    /* The broken edge between side and top catches whatever stands above it. */
    float be = clamp((bevel - top) / wt + 0.5, 0.0, 1.0) * side * smoothstep(0.02, 0.2, face) * min(1.0, bevel / wt * 2.0);
    vec3 nb = normalize(vec3(n, 1.0));
    s = mix(s, (steel + 0.1) * studio(reflect(v, nb), 0.25), be);
    c += hit * s;
  }
  c = mix(c, 0.8 + 0.2 * (1.0 - exp(-(c - 0.8) / 0.2)), step(0.8, c));
  o = vec4(toSrgb(c) + dither(gl_FragCoord.xy), 1.0);
}`;
