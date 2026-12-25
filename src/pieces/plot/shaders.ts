/**
 * The line. Each instance is the way from one point to the next, bent through its neighbours (Catmull–Rom) and cut into
 * a few quads. Quads share their ends, so ink builds up only where the line really crosses itself.
 */
export const PLOT_BENDS = 3;
export const plotLineVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 a;
layout(location = 1) in vec4 b;
layout(location = 2) in vec4 c;
layout(location = 3) in vec2 d;
uniform vec4 view;   // centre of the picture on the sheet, its zoom
uniform vec2 halfs;  // half the canvas, px
uniform float upTo;  // turns drawn so far
uniform float ink;   // width of the line on the sheet
out float side;
out float wide;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  side = 0.0; wide = 0.0;
  if (b.z >= upTo) return;
  float u = floor(float(gl_VertexID) * 0.5) / ${PLOT_BENDS}.0;
  if (c.z > upTo) u *= (upTo - b.z) / max(c.z - b.z, 1e-6);
  vec2 m0 = (c.xy - a) * 0.5, m1 = (d - b.xy) * 0.5, e = c.xy - b.xy;
  vec2 k2 = 3.0 * e - 2.0 * m0 - m1, k3 = m0 + m1 - 2.0 * e;
  vec2 p = b.xy + u * (m0 + u * (k2 + u * k3));
  vec2 dir = m0 + u * (2.0 * k2 + u * 3.0 * k3);
  if (dot(dir, dir) < 1e-10) dir = e + vec2(1e-6, 0.0);
  dir = normalize(dir);
  wide = ink * mix(b.w, c.w, u) * view.z;
  side = (mod(float(gl_VertexID), 2.0) * 2.0 - 1.0) * (max(wide, 1.0) * 0.5 + 0.75);
  p = (p - view.xy) * view.z + vec2(-dir.y, dir.x) * side;
  gl_Position = vec4(p / halfs * vec2(1.0, -1.0), 0.0, 1.0);
}`;
export const plotLineFrag = `#version 300 es
precision highp float;
in float side; in float wide;
uniform vec4 color;
out vec4 o;
void main() {
  // Thinner than a pixel: a pixel wide and fainter.
  float k = clamp(max(wide, 1.0) * 0.5 + 0.5 - abs(side), 0.0, 1.0) * min(wide, 1.0);
  o = color * k;
}`;

/** One moment of one part: a tapered bar with round ends, perhaps with a rotor on its far end. Moments are added up. */
export const plotPartVert = `#version 300 es
precision highp float;
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 bar;    // both ends, px on the canvas
layout(location = 2) in vec4 form;   // half widths at both ends, radius of the disc on the far end, angle
layout(location = 3) in vec4 mask;   // which channel takes the part, which its rim
layout(location = 4) in vec4 share;   // weight; a loop run through in that moment: radius (px), first angle, sweep
layout(location = 5) in vec2 gait;    // px between this moment and the next, at both ends
uniform vec2 halfs;
uniform float rim;
out vec2 at;
out vec4 shape;
out vec2 turn;
out vec4 into;
out float part;
out vec3 loop;
out vec2 step_;
void main() {
  vec2 e = bar.zw - bar.xy;
  float l = length(e);
  vec2 u = l > 1e-4 ? e / l : vec2(1.0, 0.0);
  float more = rim + 1.0 + share.y + max(gait.x, gait.y) * 0.5, r = max(max(form.x, form.y), form.z) + more;
  at = vec2(mix(-form.x - more, l + max(form.y, form.z) + more, corner.x), (corner.y * 2.0 - 1.0) * r);
  vec2 p = bar.xy + u * at.x + vec2(-u.y, u.x) * at.y;
  shape = vec4(l, form.xyz);
  step_ = gait;
  // The half moon keeps its own angle, whatever the bar does.
  vec2 h = vec2(cos(form.w), sin(form.w));
  turn = vec2(dot(h, u), dot(h, vec2(-u.y, u.x)));
  into = mask; part = share.x;
  // Angles from the bar's own direction.
  loop = vec3(share.y, share.z - atan(u.y, u.x), share.w);
  gl_Position = vec4((p / halfs - 1.0) * vec2(1.0, -1.0), 0.0, 1.0);
}`;
export const plotPartFrag = `#version 300 es
precision highp float;
in vec2 at; in vec4 shape; in vec2 turn; in vec4 into; in float part; in vec3 loop; in vec2 step_;
uniform float rim;
uniform float hoop;   // width of the rotor's rim; below zero when the rotor is a blur
out vec4 o;
const float TAU = 6.2831853;
/** Angle covered up to x by the arc of half width h around zero, on every round. */
float plotArc(float x, float h) { float n = floor(x / TAU + 0.5); return n * 2.0 * h + clamp(x - n * TAU, -h, h); }
/** Share of the sweep in which the loop's point lies more than c radii out in the direction a. */
float plotOut(float c, float a) {
  float h = acos(clamp(c, -1.0, 1.0)), from = loop.y - a;
  return (plotArc(from + loop.z, h) - plotArc(from, h)) / loop.z;
}
/** Time a strip of half width w, moved along the loop, spends over a place at distance y from its middle. */
float plotStrip(float y, float w) {
  if (abs(y) > w + loop.x + 1.0) return 0.0;
  float sum = 0.0;
  for (int i = 0; i < 3; i++) {
    float e = (float(i) - 1.0) * 0.34;
    sum += plotOut((y - w + e) / loop.x, TAU * 0.25) - plotOut((y + w + e) / loop.x, TAU * 0.25);
  }
  return sum / 3.0;
}
/** The same for a disc of radius r around the moving point, seen from q. */
float plotRound(vec2 q, float r) {
  if (r <= 0.0) return 0.0;
  float d = max(length(q), 1e-3), a = atan(q.y, q.x + 1e-6), sum = 0.0;
  if (abs(d - loop.x) > r + 1.0) return 0.0;
  for (int i = 0; i < 3; i++) {
    float e = r + (float(i) - 1.0) * 0.34;
    float c = (d * d + loop.x * loop.x - e * e) / (2.0 * d * loop.x);
    sum += c >= 1.0 ? 0.0 : c <= -1.0 ? 1.0 : plotOut(c, a);
  }
  return sum / 3.0;
}
void main() {
  float l = max(shape.x, 1e-3), y = abs(at.y);
  float black, clear;
  if (loop.x > 0.0) {
    // The part ran along a loop: how long was it over this place?
    if (y > max(max(shape.y, shape.z), shape.w) + rim + loop.x + 1.0) discard;
    float w = mix(shape.y, shape.z, clamp(at.x / l, 0.0, 1.0));
    vec2 far = at - vec2(shape.x, 0.0);
    float tip = max(shape.z, shape.w);
    float ends = shape.x > 0.01 ? plotOut(far.x / loop.x, 0.0) * (1.0 - plotOut(at.x / loop.x, 0.0)) : 0.0;
    black = max(plotStrip(at.y, w) * ends, max(plotRound(far, tip), plotRound(at, shape.y)));
    clear = max(black, max(plotStrip(at.y, w + rim) * ends, max(plotRound(far, tip + rim), plotRound(at, shape.y + rim))));
  } else {
    // A round-ended bar whose width runs from one end to the other.
    float k = (shape.y - shape.z) / l, a = sqrt(max(1.0 - k * k, 0.0));
    vec2 q = vec2(at.x, y);
    float along = q.x * a - q.y * k;
    float d = along < 0.0 ? length(q) - shape.y : along > l * a ? length(q - vec2(l, 0.0)) - shape.z : dot(q, vec2(k, a)) - shape.y;
    // Edges are as soft as the way to the next moment is long: the moments join into one smear without a seam.
    float soft = max(1.0, mix(step_.x, step_.y, clamp(at.x / l, 0.0, 1.0)));
    black = clamp(0.5 - d / soft, 0.0, 1.0);
    clear = clamp(0.5 + (rim - d) / soft, 0.0, 1.0);
    if (shape.w > 0.0) {
      vec2 e = at - vec2(shape.x, 0.0);
      float r = length(e) - shape.w, far = max(1.0, step_.y);
      float inside = clamp(0.5 - r / far, 0.0, 1.0);
      // At full speed the half moon is an even grey.
      float moon = hoop < 0.0 ? 0.5 : clamp(0.5 - dot(e, turn), 0.0, 1.0);
      float ring = clamp(0.5 + (r + abs(hoop)) / far, 0.0, 1.0) * min(1.0, 2.0 * abs(hoop) / far);
      black = mix(black, hoop == 0.0 ? 1.0 : max(moon, ring), inside);
      clear = max(clear, clamp(0.5 + (rim - r) / far, 0.0, 1.0));
    }
  }
  o = (into * black + vec4(0.0, into.xyz) * clear) * part;
}`;

/** Everything black, laid over the sheet: the discs, then whatever lies on them, each with a rim of air around it. */
export const plotOverFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D low;    // cranks: black, rim, black, rim
uniform sampler2D high;   // arms
uniform vec2 size;
uniform vec4 disc[2];     // centre, radius, px
uniform vec2 spin[2];     // angle, sweep while the shutter is open
uniform vec4 track[4];    // windows, two rings of them a disc: from, to (px), how many, share of the way that is open
uniform float rim;
uniform vec3 ink;
out vec4 o;
const float PI = 3.14159265;
/** Length of open window between 0 and x, counted in windows. */
float plotGate(float x, float open) { return floor(x) * open + min(fract(x), open); }
/** How open a ring of windows is here, averaged over what has gone past while the shutter was open. */
float plotOpen(vec2 q, float r, vec2 s, vec4 t) {
  float ring = clamp(min(r - t.x, t.y - r) + 0.5, 0.0, 1.0);
  if (ring <= 0.0) return 0.0;
  float w = (s.y + 1.0 / max(r, 1.0)) / (2.0 * PI) * t.z;
  float x = fract((atan(q.y, q.x) - s.x) / (2.0 * PI)) * t.z + t.w * 0.5 + 8.0;
  return ring * clamp((plotGate(x + w * 0.5, t.w) - plotGate(x - w * 0.5, t.w)) / w, 0.0, 1.0);
}
void main() {
  vec2 p = vec2(uv.x, 1.0 - uv.y) * size;
  float m = 0.0;
  for (int i = 0; i < 2; i++) {
    vec2 q = p - disc[i].xy;
    float r = length(q);
    if (r > disc[i].z + rim + 1.0) continue;
    float body = clamp(disc[i].z + 0.5 - r, 0.0, 1.0);
    for (int j = 0; j < 2; j++) body *= 1.0 - plotOpen(q, r, spin[i], track[i * 2 + j]);
    m = max(m, body);
  }
  // A sum of many small shares may fall a little short: full black has to be full.
  vec4 a = min(texture(low, uv) * 1.06, 1.0), b = min(texture(high, uv) * 1.06, 1.0);
  m = m * (1.0 - a.y) + a.x;
  m = m * (1.0 - a.w) + a.z;
  m = m * (1.0 - b.y) + b.x;
  m = m * (1.0 - b.w) + b.z;
  o = vec4(ink, 1.0) * clamp(m, 0.0, 1.0);
}`;

/** The pen, on top of everything. */
export const plotPenFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D low;
uniform vec3 ink;
uniform vec3 eye;
out vec4 o;
void main() {
  vec4 a = min(texture(low, uv) * 1.06, 1.0);
  o = vec4(ink * a.x, a.x) * (1.0 - a.z) + vec4(eye, 1.0) * a.z;
}`;

/** Dry ink, pixel for pixel. */
export const plotBlotFrag = `#version 300 es
precision highp float;
uniform sampler2D sheet;
out vec4 o;
void main() { o = texelFetch(sheet, ivec2(gl_FragCoord.xy), 0); }`;

/** The drawn sheet, on its way out: moved, a little askew, smeared along its way. A fresh one lies below. */
export const plotSheetFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D sheet;
uniform vec2 size;
uniform vec3 move;    // px to the side so far, px while the shutter is open, px of paper beyond the frame
uniform vec2 lean;    // sine and cosine of the angle
uniform vec3 trim;
uniform float hair;   // the cut edge of the sheet, px
uniform float taps;
out vec4 o;
vec2 plotBack(vec2 p) {
  p.y -= size.y * 0.5;
  return vec2(p.x * lean.y + p.y * lean.x, p.y * lean.y - p.x * lean.x + size.y * 0.5);
}
void main() {
  vec2 p = vec2(uv.x + move.x / size.x, 1.0 - uv.y) * size;
  vec4 sum = vec4(0.0);
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 0; i < 16; i++) {
    if (float(i) >= taps) break;
    vec2 q = plotBack(p + vec2(move.y * ((float(i) + grain) / taps - 0.5), 0.0));
    vec4 c = textureLod(sheet, vec2(q.x, size.y - q.y) / size, 0.0);
    if (q.x > 0.0 && q.y > 0.0 && q.x < size.x && q.y < size.y) sum += c;
  }
  o = sum / taps;
  // The edge is a line: its smear is an even band.
  float d = size.x + move.z - plotBack(p).x, w = move.y + 1.0;
  float cut = (clamp(d + w * 0.5, 0.0, hair) - clamp(d - w * 0.5, 0.0, hair)) / w;
  o = o * (1.0 - cut) + vec4(trim, 1.0) * cut;
}`;
