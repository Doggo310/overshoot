import { SEQUIN_ARM, SEQUIN_DEEP, SEQUIN_R, SEQUIN_ROW } from './field';

const f = (v: number) => v.toFixed(5);

/** Everything that has to agree on the size of a disc, the wall's own movement, and the studio around it. */
const shared = `
const float R = ${f(SEQUIN_R)}, ARM = ${f(SEQUIN_ARM)}, ROW = ${f(SEQUIN_ROW)}, DEEP = ${f(SEQUIN_DEEP)};
uniform vec3 eye;
uniform vec2 nap, axis, half_;   // half_ = half the stage, in units
uniform vec4 sway;               // phases of the slow waves in the cloth, and their height
uniform vec4 dent;               // where a hand presses: x, y, depth, radius
/* Height (z) and slope (xy) of the cloth. */
vec3 cloth(vec2 p) {
  float k = 1.0 / half_.y;
  vec2 k1 = vec2(1.15, 0.55) * k, k2 = vec2(-0.75, 1.75) * k, k3 = vec2(2.6, -1.3) * k;
  vec3 s = sin(vec3(dot(p, k1), dot(p, k2), dot(p, k3)) + sway.xyz), c = cos(vec3(dot(p, k1), dot(p, k2), dot(p, k3)) + sway.xyz);
  vec3 a = vec3(0.052, 0.024, 0.0095) * sway.w / k;
  vec3 h = vec3(k1 * a.x * c.x + k2 * a.y * c.y + k3 * a.z * c.z, dot(a, s));
  vec2 d = (p - dent.xy) / dent.w;
  float g = dent.z * exp(-dot(d, d));
  return h + vec3(2.0 * g * d / dent.w, -g);
}`;

const lamps = `
uniform vec4 lampA, lampB, lampC;  // centre and half size on the plane the lamps stand in, in half stages
uniform vec4 bulb;                 // a bare one: centre, radius, how bright
uniform vec4 power;                // how bright each of them is; w = distance of that plane
uniform vec3 panel, metal, dark;
float slab(float x, float h, float s) { return smoothstep(-s, s, x + h) * smoothstep(-s, s, h - x); }
float box(vec2 q, vec4 b, vec2 s) { return slab(q.x - b.x, b.z, s.x) * slab(q.y - b.y, b.w, s.y); }
/* What a mirror at p sees when it looks along r. s = how blurred it sees it. */
float studio(vec3 p, vec3 r, float s) {
  float far = power.w * half_.y / max(r.z, 0.05);
  vec2 q = p.xy + r.xy * far;
  q = vec2(q.x * 0.956 + q.y * 0.292, q.y * 0.956 - q.x * 0.292) / half_; // the stands are not set up square to the wall
  vec2 b = s * far / half_;
  // A cloth lamp is brighter in the middle than at its rim.
  vec2 m = (q - lampA.xy) / lampA.zw;
  float a = box(q, lampA, b) * (0.70 - 0.20 * min(m.x * m.x, 1.5) - 0.30 * m.y) * (1.0 - 0.8 * slab(m.x - 0.34, 0.035, b.x / lampA.z));
  // Small and hot: this is what makes a disc flash when it leans the right way.
  vec2 e = (q - bulb.xy) * half_ / half_.y;
  float wide = bulb.z * bulb.z + 0.6 * b.y * b.y, spark = bulb.w * exp(-dot(e, e) / wide) * bulb.z * bulb.z / wide;
  float room = 0.055 + 0.095 * smoothstep(0.6, -3.0, q.y);     // floor, lit by what falls past the wall
  return (a * power.x + box(q, lampB, b) * power.y + box(q, lampC, b) * power.z + spark + room) * smoothstep(0.0, 0.16, r.z);
}
vec3 shoulder(vec3 c) { return mix(c, 0.78 + 0.22 * (1.0 - exp(-(c - 0.78) / 0.22)), step(0.78, c)); }
/* A ray against a neighbouring disc hinged at h, turned to angle (cos, sin). x = how much of the ray it stops, y = which side is hit. */
vec2 stops(vec3 o, vec3 d, vec2 h, vec2 cs, float soft, float wide) {
  float dn = d.y * cs.y + d.z * cs.x;
  dn = abs(dn) < 0.02 ? (dn < 0.0 ? -0.02 : 0.02) : dn;
  vec3 k = vec3(h, 0.0) - o;
  float t = (k.y * cs.y + k.z * cs.x) / dn;
  vec3 q = d * t - k;
  float r = length(vec2(q.x, -q.y * cs.x + q.z * cs.y - ARM)) - R, w = soft + wide * max(t, 0.0);
  return vec2((1.0 - smoothstep(-w, w, r)) * smoothstep(0.0, 0.05, t), dn);
}`;

/** One disc is a single triangle: its round outline and the thickness of its edge are worked out per pixel. */
export const sequinVert = `#version 300 es
precision highp float;
layout(location = 0) in vec4 ring;     // corner of the triangle, in radii; its place in the grid
layout(location = 1) in vec4 seat;     // hinge, roll, own number 0..1
uniform highp sampler2D grid;          // per disc: cosine and sine of its angle, blur, speed
${shared}
uniform vec3 camR, camU, camF, lens;   // lens: focal / aspect, focal, thickness of a disc
uniform vec2 depth;
uniform float lag;
out vec3 at;                  // on the wall
out vec3 local;               // seen from the hinge along axis, nap and z
out vec4 spot;                // on the outline, in radii; z = share of it that is face, signed towards the edge that shows; w = 1 bright side
out vec3 normal;
out vec3 side;
out vec4 nc;
out vec4 ns;
out float own;
void main() {
  ivec2 cell = ivec2(ring.zw + 0.5);
  int left = (cell.y & 1) - 1;
  vec4 me = texelFetch(grid, cell, 0);
  vec2 n0 = texelFetch(grid, cell + ivec2(left, 1), 0).xy, n1 = texelFetch(grid, cell + ivec2(left + 1, 1), 0).xy;
  vec2 n2 = texelFetch(grid, cell + ivec2(left, -1), 0).xy, n3 = texelFetch(grid, cell + ivec2(left + 1, -1), 0).xy;
  nc = vec4(n0.x, n1.x, n2.x, n3.x); ns = vec4(n0.y, n1.y, n2.y, n3.y);
  float turn = me.w * lag, c = me.x * cos(turn) - me.y * sin(turn), s = me.y * cos(turn) + me.x * sin(turn);
  vec3 w = cloth(seat.xy);
  // Frame of the wall at this place, then of the disc: along the hinge, away from it, out of its dark side.
  vec3 out_ = normalize(vec3(-w.xy, 1.0));
  vec3 X = normalize(vec3(axis, dot(axis, w.xy))), N = cross(out_, X);
  vec3 d = -c * N + s * out_, m = s * N + c * out_;
  X = normalize(X + seat.z * m); m = cross(X, d) * sign(dot(cross(X, d), m));
  vec3 hinge = vec3(seat.xy, w.z);
  float bright = dot(m, eye - hinge - d * ARM) < 0.0 ? 1.0 : 0.0;
  vec3 face = bright > 0.5 ? -m : m;
  // Seen at a slant the outline is the face plus the edge of the sheet it is cut from.
  vec3 v = normalize(eye - hinge - d * ARM), M = normalize(cross(v, X));
  M *= dot(M, d) < 0.0 ? -1.0 : 1.0;
  float flat_ = abs(dot(face, v)), slant = sqrt(max(1.0 - flat_ * flat_, 0.0));
  vec3 rel = X * ring.x * R + d * (ARM + ring.y * R) + M * ring.y * lens.z * 0.5 * slant;
  at = hinge + rel;
  local = vec3(dot(rel, vec3(axis, 0.0)), dot(rel, vec3(nap, 0.0)), rel.z);
  float share = R * flat_ / (R * flat_ + lens.z * 0.5 * slant);
  spot = vec4(ring.xy, share * (dot(face, M) < 0.0 ? -1.0 : 1.0), bright);
  normal = face;
  side = X;
  own = seat.w;
  vec3 q = at - eye;
  float z = dot(q, camF);
  gl_Position = vec4(dot(q, camR) * lens.x, dot(q, camU) * lens.y, ((z - depth.x) / (depth.y - depth.x) * 2.0 - 1.0) * z, z);
}`;

export const sequinFrag = `#version 300 es
precision highp float;
in vec3 at; in vec3 local; in vec4 spot; in vec3 normal; in vec3 side;
in vec4 nc; in vec4 ns; in float own;
out vec4 o;
${shared}
${lamps}
uniform vec3 toLight;                  // along axis, nap, z
uniform float hard;                    // coverage below which there is no disc: 0 when the edges are multisampled
uniform vec4 finish;                   // cup, roughness of the bright side, size of a pixel, red that comes back from the panel
void main() {
  float edge = length(spot.xy), alpha = clamp((1.0 - edge) / fwidth(edge) + 0.5, 0.0, 1.0);
  if (alpha <= max(hard, 0.0)) discard;
  vec3 n = normalize(normal), X = normalize(side), Y = cross(n, X), v = normalize(eye - at);
  Y *= spot.w > 0.5 ? 1.0 : -1.0;
  float bright = spot.w, share = abs(spot.z);
  vec2 on = vec2(spot.x, (spot.y - (1.0 - share) * sign(spot.z)) / max(share, 0.02));
  float rho = length(on), wall = smoothstep(1.0, 1.0 + 1.5 * fwidth(edge) / max(share, 0.02), rho);
  on /= max(rho, 1.0); rho = min(rho, 1.0);
  vec3 radial = X * on.x + Y * on.y;
  /* Stamped, not cut: the disc is a very shallow bowl, and its rim is rolled over. */
  float px = finish.z / R;
  float roll = smoothstep(0.90 - px, 0.98, rho);
  vec3 plate = n;
  n = normalize(n + radial * (finish.x + roll * 0.55));
  n = normalize(mix(n, normalize(radial + plate * 0.25), wall));
  vec3 r = reflect(-v, n);
  /* the same in the frame of the lattice, where neighbours are easy to find */
  vec3 o3 = local, r3 = vec3(dot(r, vec3(axis, 0.0)), dot(r, vec3(nap, 0.0)), r.z);
  vec3 ray = bright > 0.5 ? r3 : toLight;
  float soft = 0.02 + finish.z * 0.7, wide = bright > 0.5 ? 0.10 : 0.55;
  // A ray that leaves upwards can only meet the row above, one that leaves downwards the row below.
  bool rising = ray.y > 0.0;
  float next_ = rising ? ROW : -ROW;
  vec4 pair = rising ? vec4(nc.xy, ns.xy) : vec4(nc.zw, ns.zw);
  vec2 h0 = stops(o3, ray, vec2(-0.5, next_), pair.xz, soft, wide), h1 = stops(o3, ray, vec2(0.5, next_), pair.yw, soft, wide);
  float hit = 1.0 - (1.0 - h0.x) * (1.0 - h1.x);
  float curl = finish.x + roll * 0.4;
  float behind = smoothstep(0.10, -0.10, r.z);
  vec3 red = panel * finish.w;
  vec3 c;
  if (bright > 0.5) {
    float see = studio(at, r, finish.y + 2.0 * px * curl);
    // What stands in the way is the back of a neighbour: dark if it hangs, steel if it is turned.
    float steel = h0.x * step(0.0, h0.y) + h1.x * step(0.0, h1.y);
    vec3 other = mix(dark * 0.5 + 0.012, metal * 0.16, clamp(steel, 0.0, 1.0));
    c = metal * mix(mix(vec3(see), red, behind), other, hit * 0.92);
    c *= 0.93 + 0.14 * own;
  } else {
    float nl = clamp(dot(n, vec3(axis * toLight.x + nap * toLight.y, toLight.z)), 0.0, 1.0);
    float fres = 0.036 + 0.75 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
    float see = studio(at, r, 0.085 + 1.5 * px * curl);
    float open = 1.0 - hit;
    c = dark * (nl * open * 0.9 + 0.06) + vec3(fres * see) * mix(0.25, 1.0, open) + (dark + 0.02) * red * behind;
  }
  // The cut edge is bare steel on both sides.
  if (wall > 0.0) c = mix(c, metal * mix(vec3(studio(at, r, 0.35) * 0.6 + 0.03), red * 0.6, behind), wall);
  o = vec4(sqrt(shoulder(c)), alpha);
}`;

/** The panel behind, seen only where discs are lifted: a flat coat of paint, the rods the discs hang on, and all their shadows. */
export const sequinPanelVert = `#version 300 es
precision highp float;
layout(location = 0) in vec4 ring;
layout(location = 1) in vec4 seat;
uniform highp sampler2D grid;
${shared}
uniform vec3 camR, camU, camF, lens;
uniform vec2 depth;
void main() {
  // Every disc has its own tile of the panel. It is left out while everything around it is shut.
  ivec2 cell = ivec2(ring.zw + 0.5);
  int left = (cell.y & 1) - 1;
  vec2 a = texelFetch(grid, cell, 0).xy, b = texelFetch(grid, cell + ivec2(left, 1), 0).xy, c = texelFetch(grid, cell + ivec2(left + 1, 1), 0).xy;
  vec2 d = texelFetch(grid, cell + ivec2(left, -1), 0).xy, e = texelFetch(grid, cell + ivec2(left + 1, -1), 0).xy;
  float lifted = max(max(max(a.y, b.y), max(c.y, d.y)), e.y), least = min(min(min(a.x, b.x), min(c.x, d.x)), e.x), most = max(max(max(a.x, b.x), max(c.x, d.x)), e.x);
  vec2 p = seat.xy + axis * ring.x * 0.51 + nap * ring.y * 0.51 * ROW;
  vec3 q = vec3(p, cloth(p).z - DEEP) - eye;
  float z = dot(q, camF);
  gl_Position = vec4(dot(q, camR) * lens.x, dot(q, camU) * lens.y, ((z - depth.x) / (depth.y - depth.x) * 2.0 - 1.0) * z, z);
  if (lifted < 0.42 && least * most > 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
export const sequinPanelFrag = `#version 300 es
precision highp float;
out vec4 o;
uniform vec2 texel;
${shared}
${lamps}
uniform vec3 camR, camU, camF, lens, toLight;
uniform highp sampler2D grid;
uniform vec4 where;                    // columns, rows, the column and the row in the middle
uniform vec4 finish;
void main() {
  vec2 q = (gl_FragCoord.xy * texel * 2.0 - 1.0) / lens.xy;
  vec3 rd = camF + camR * q.x + camU * q.y;
  float lift = cloth((eye + rd * (-eye.z / rd.z)).xy).z;
  vec3 a = eye + rd * ((lift - eye.z) / rd.z), p = eye + rd * ((lift - DEEP - eye.z) / rd.z);
  vec3 o3 = vec3(dot(p.xy, axis), dot(p.xy, nap), -DEEP);
  ivec4 plan = ivec4(where);
  int row = int(floor(o3.y / ROW)) + plan.w;
  float free = 1.0, sky = 1.0;
  for (int k = -1; k <= 1; k++) {
    int rr = row + k + 1;
    float odd = float(rr & 1) * 0.5, u = o3.x - odd;
    int first = int(floor(u)) + plan.z;
    for (int e = 0; e < 2; e++) {
      ivec2 cell = ivec2(first + e, rr);
      if (cell.x < 0 || cell.y < 0 || cell.x >= plan.x || cell.y >= plan.y) continue;
      vec4 g = texelFetch(grid, cell, 0);
      vec2 h = vec2(float(cell.x - plan.z) + odd, float(rr - plan.w) * ROW);
      free *= 1.0 - stops(o3, toLight, h, g.xy, 0.05, 0.62).x;
      sky *= 1.0 - (0.10 + 0.22 * abs(g.x));
    }
  }
  float b = a.y * nap.y + a.x * nap.x, rod = abs(fract(b / ROW + 0.5) - 0.5) * ROW;
  float thick = 0.030, px = finish.z;
  float cover = clamp((thick - rod) / px + 0.5, 0.0, 1.0) * min(1.0, 2.0 * thick / px);
  float under = abs(fract((o3.y + toLight.y / toLight.z * DEEP) / ROW + 0.5) - 0.5) * ROW;
  free *= 0.55 + 0.45 * smoothstep(0.0, 0.10, under);
  vec2 d = p.xy / half_ - vec2(-0.45, 0.55);
  float fall = 0.55 + 0.65 * exp(-dot(d, d) * 0.55);
  vec3 c = panel * (free * fall * 0.86 + sky * 0.34);
  c += vec3(0.05) * free * box(p.xy / half_, vec4(-0.4, 0.8, 0.5, 0.25), vec2(0.7));
  c = mix(c, vec3(0.05) + 0.35 * fall * smoothstep(0.01, 0.03, fract(b / ROW + 0.5) * ROW - 0.5 * ROW), cover);
  o = vec4(sqrt(shoulder(c)), 1.0);
}`;

/** Average of the sub-frames, or, while playing, one frame smeared along the way the discs travel; then to the screen. */
export const sequinAddFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src;
uniform float weight;
void main() { vec4 c = texture(src, uv); o = c * c * weight; }`;
export const sequinOutFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform highp sampler2D src, grid;
uniform vec4 where;      // from the screen to the grid: columns, rows, middle column, middle row
uniform vec2 nap, axis, half_, texel;
uniform float smear;     // pixels per unit of blur, 0 = none
uniform float ease;      // 1 = edges still to be softened
uniform float coded;     // 1 = the picture holds square roots, which is what fits eight bits
vec3 light(vec2 at) { vec3 c = textureLod(src, at, 0.0).rgb; return mix(c, c * c, coded); }
/* Without multisampling the edges are found in the finished picture and softened along their own direction. */
vec3 eased(vec2 at) {
  const vec3 y = vec3(0.3, 0.6, 0.1);
  vec3 m = textureLod(src, at, 0.0).rgb;
  float a = dot(textureLod(src, at + texel * vec2(-1.0, 1.0), 0.0).rgb, y), b = dot(textureLod(src, at + texel, 0.0).rgb, y);
  float c = dot(textureLod(src, at - texel, 0.0).rgb, y), d = dot(textureLod(src, at + texel * vec2(1.0, -1.0), 0.0).rgb, y), e = dot(m, y);
  float low = min(e, min(min(a, b), min(c, d))), high = max(e, max(max(a, b), max(c, d)));
  vec2 go = vec2(c + d - a - b, a + c - b - d);
  go = clamp(go / (min(abs(go.x), abs(go.y)) + 0.02 + 0.03 * (a + b + c + d)), -3.0, 3.0) * texel;
  vec3 soft = 0.25 * (textureLod(src, at - go * 0.5, 0.0).rgb + textureLod(src, at + go * 0.5, 0.0).rgb + textureLod(src, at - go / 6.0, 0.0).rgb + textureLod(src, at + go / 6.0, 0.0).rgb);
  m = mix(m, soft, smoothstep(0.04, 0.12, high - low));
  return m * m;
}
vec3 toSrgb(vec3 c) { c = max(c, 0.0); return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
void main() {
  vec3 c = ease > 0.5 ? eased(uv) : light(uv);
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (smear > 0.0) {
    vec2 p = (uv * 2.0 - 1.0) * half_;
    vec2 g = (vec2(dot(p, axis) + where.z + 0.25, dot(p, nap) / ${f(SEQUIN_ROW)} + where.w) + 0.5) / where.xy;
    float run = textureLod(grid, g, 0.0).z * smear;
    if (run > 0.8) {
      c = vec3(0.0);
      vec2 go = nap * run * texel;
      for (int i = 0; i < 7; i++) c += light(uv + go * ((float(i) + n) / 7.0 - 0.5));
      c /= 7.0;
    }
  }
  o = vec4(toSrgb(c) + (n - 0.5) / 255.0, 1.0);
}`;
