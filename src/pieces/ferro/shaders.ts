import { glslKit } from '../../core';

/* The surface is kept as height squared: z * z = q(x, y). Where q crosses nought the liquid ends with an upright wall. */

/** Pool: the free liquid between its grid points, and the resting shape wherever the liquid has settled into it. */
export const ferroPoolFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D grid;                // height squared of the free liquid, how firmly it is held, flow
uniform sampler2D shapes;
uniform vec2 size, cells;
uniform vec3 levels;                   // of the free liquid; how much of the pool has gone into the cones; largest value of a shape
uniform vec2 crests;
uniform float peak;                    // heights are written down from here
uniform float which, settle;           // 0 = the word, 1 = the drop; 1 = everything has come to rest in it
uniform vec4 magnet, hand;             // place, how far it lifts the pool
uniform vec4 ripple;                   // middle, height, phase
uniform vec2 breath;                   // height, phase
out vec4 o;
/* cubic B-spline from four bilinear samples */
vec4 soft(vec2 at) {
  vec2 p = at * cells - 0.5, i = floor(p), f = p - i, g = 1.0 - f;
  vec2 w0 = g * g * g / 6.0, w1 = (3.0 * f * f * f - 6.0 * f * f + 4.0) / 6.0, w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3, s = (i - 0.5 + w1 / a) / cells, t = (i + 1.5 + w3 / b) / cells;
  return (textureLod(grid, vec2(s.x, s.y), 0.0) * a.x + textureLod(grid, vec2(t.x, s.y), 0.0) * b.x) * a.y
       + (textureLod(grid, vec2(s.x, t.y), 0.0) * a.x + textureLod(grid, vec2(t.x, t.y), 0.0) * b.x) * b.y;
}
float swell(vec2 pos, vec4 m) { if (m.z < 1e-6) return 0.0; vec2 d = pos - m.xy; return m.z * exp(-dot(d, d) / (m.w * m.w)); }
void main() {
  vec4 g = soft(uv);
  vec2 pos = (uv - 0.5) * size;
  vec2 rest = textureLod(shapes, uv, 0.0).xy;
  float top = levels.z, own = mix(rest.x + crests.x, rest.y + crests.y, which);
  own = own < 0.0 ? own / (1.0 - own / (0.4 * top)) : own;
  /* where the liquid has settled the resting shape takes over; between the two the outline slides from one to the other */
  float q = mix(max(g.x * levels.x, -0.4 * top), own, max(smoothstep(0.25, 1.0, g.y), settle));
  float in_ = smoothstep(-0.05, 0.35, q / top);
  q *= 1.0 - levels.y * in_;
  q += (swell(pos, magnet) + swell(pos, hand)) * in_;
  if (ripple.z > 0.0001) { float r = length(pos - ripple.xy); q += in_ * ripple.z * top * cos(r * 58.0 - ripple.w) * exp(-r * 3.0); }
  if (breath.x > 0.0) q += in_ * breath.x * top * sin(pos.x * 15.0 + pos.y * 9.0 + breath.y);
  o = vec4(max(q, -top) - peak, 0.0, g.zw);      // counted down from the top: 16 bits are finest near nought
}`;

/** One cone: a slanted one, whose axis runs along the field, with hollow flanks and a round tip. */
export const ferroConeVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 at;       // place, height, radius
layout(location = 2) in vec2 lean;     // how far the tip stands from the foot
uniform vec2 size;
out vec2 p;
out vec2 tip;
out vec2 made;                         // height, radius
void main() {
  p = corner * at.w * 1.02;
  tip = lean;
  made = at.zw;
  gl_Position = vec4((at.xy + p) / size * 2.0, 0.0, at.z > 0.0005 ? 1.0 : -1.0);
}`;
export const ferroConeFrag = `#version 300 es
precision highp float;
in vec2 p;
in vec2 tip;
in vec2 made;
uniform float blunt;
out vec4 o;
void main() {
  /* the height at which the slanted circle of this cone passes through here */
  float tall = made.x, foot = made.y, a = foot * foot - dot(tip, tip), b = foot * foot - dot(p, tip), c = foot * foot - dot(p, p);
  if (c <= 0.0) discard;
  float s = (b - sqrt(max(b * b - a * c, 0.0))) / a;
  float r = 1.0 - s, e = blunt;
  s = clamp(1.0 - (sqrt(r * r + e * e) - e) / (sqrt(1.0 + e * e) - e), 0.0, 1.0);
  float h = tall * (0.55 * s * s + 0.45 * s * s * s);
  o = vec4(0.0, h * h, 0.0, 0.0);
}`;

/** The tallest point near every place: tells a ray where it need not look. */
export const ferroCapFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D skin;
uniform vec2 texel;
uniform float peak;
out vec4 o;
void main() {
  float m = -1.0;
  for (int j = 0; j < 5; j++) for (int i = 0; i < 5; i++) {
    vec4 s = textureLod(skin, uv + texel * vec2(float(i) - 2.0, float(j) - 2.0) * 2.1, 0.0);
    m = max(m, s.x + s.y + peak);
  }
  o = vec4(m > 0.0 ? sqrt(m) : 0.0, 0.0, 0.0, 1.0);
}`;

/** The same along every line of sight that ends here: one look tells a pixel whether there is anything to see. */
export const ferroSightFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D cap;
uniform vec2 size;
uniform vec3 eye;
uniform float tops;
out vec4 o;
void main() {
  vec2 foot = (uv - 0.5) * size, run = (foot - eye.xy) / -eye.z, e = 0.5 / vec2(textureSize(cap, 0));
  float high = 0.0;
  for (int i = 0; i < 9; i++) {
    vec2 c = (foot + run * tops * float(i) / 8.0) / size + 0.5;
    for (int j = 0; j < 4; j++) high = max(high, textureLod(cap, c + e * vec2(j == 0 || j == 2 ? -1.0 : 1.0, j < 2 ? -1.0 : 1.0), 0.0).x);
  }
  o = vec4(high, 0.0, 0.0, 1.0);
}`;

/** Takes the grain out of the shadow. */
export const ferroSmoothFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D shade;
uniform vec2 texel;
out vec4 o;
void main() {
  vec4 s = vec4(0.0);
  for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) s += textureLod(shade, uv + texel * vec2(float(i) - 1.0, float(j) - 1.0) * 1.4, 0.0) * (i == 1 ? 0.5 : 0.25) * (j == 1 ? 0.5 : 0.25);
  o = s;
}`;

/** Mean height of four by four places. */
export const ferroLowFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D skin;
uniform vec2 texel;
uniform float peak;
out vec4 o;
void main() {
  float h = 0.0;
  for (int i = 0; i < 4; i++) { vec4 s = textureLod(skin, uv + texel * vec2(i == 0 || i == 2 ? -1.0 : 1.0, i < 2 ? -1.0 : 1.0), 0.0); h += sqrt(max(s.x + s.y + peak, 0.0)); }
  o = vec4(h * 0.25, 0.0, 0.0, 1.0);
}`;

/** On the ground: how much of the sky the liquid takes away, and how much of the lamp. */
export const ferroShadeFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D low;
uniform vec2 size;
uniform vec3 toLight;
uniform float level;
out vec4 o;
float tall(vec2 p) { return textureLod(low, p, 0.0).x; }
void main() {
  float shut = 0.0;
  for (int i = 0; i < 20; i++) {
    float a = float(i) * 2.39996, r = 0.006 + 0.0062 * float(i);
    float h = tall(uv + vec2(cos(a), sin(a)) * r / size);
    shut += h * h / (h * h + r * r) * (1.0 - float(i) / 26.0);
  }
  float rise = toLight.z / length(toLight.xy), lost = 0.0;
  vec2 way = normalize(toLight.xy), side_ = vec2(-way.y, way.x);
  for (int i = 0; i < 14; i++) {
    float far = 0.004 + 0.0105 * float(i), w = (fract(float(i) * 0.618) - 0.5) * far * 0.9;
    float over = tall(uv + (way * far + side_ * w) / size) - rise * far;
    lost = max(lost, smoothstep(-0.45 * far, 0.7 * far + 0.012, over) * (1.0 - float(i) / 15.0));
  }
  o = vec4(shut / 20.0, lost, 0.0, 1.0);
}`;

export const ferroFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D skin, sight, shade;
uniform vec2 size, texel, lens;
uniform float peak, pixel, fine, tops;
uniform vec3 eye, camR, camU, camF;
uniform vec4 box, strip;               // lamps: a soft box overhead, a strip standing behind the plate; middle, half size
uniform vec4 silk;                     // a large panel far back, that only the level parts see
uniform vec4 side_;                    // a tall narrow light on the left: x, y, half length, top
uniform vec3 lamp;                     // turn of the box (cos, sin), height
uniform vec4 puck, hand;               // magnets under the plate: place, radius, how close to it
uniform vec2 dash;                     // the way the magnet goes while the shutter is open
uniform vec3 paint, ground, body, pale; // the last one is the plate raised to 1 / 2.4: most pixels need nothing else      // colour of a magnet, of the plate, of the liquid
uniform vec4 stuff;                    // metal, roughness, reflectance, colour seen in the liquid itself
uniform float bare;                    // 1 = the plate is not drawn
uniform vec3 toLight;
out vec4 o;
${glslKit}
const int STEPS = 26;
float q(vec2 xy) { vec4 s = textureLod(skin, xy / size + 0.5, 0.0); return s.x + s.y + peak; }
float side(float x, float h, float w) { return clamp((x + h) / w + 0.5, 0.0, 1.0) - clamp((x - h) / w + 0.5, 0.0, 1.0); }
float pane(vec2 p, vec4 r, vec2 w) { p -= r.xy; return side(p.x, r.z, w.x) * side(p.y, r.w, w.y); }

/** A magnet seen through opal: the closer it is, the sharper. */
float disc(vec2 p, vec4 m) {
  if (m.w <= 0.0) return 0.0;
  float d = length(p - m.xy) - m.z, soft = 0.006 + (1.0 - m.w) * 0.16;
  return smoothstep(soft, -soft, d) * m.w;
}
/** The same while it rushes past: for how much of the open shutter does it cover this place? */
float dashed(vec2 p) {
  float a = dot(dash, dash);
  if (a < 1e-5) return disc(p, puck);
  vec2 e = p - puck.xy;
  float s = 0.0, b = dot(e, dash), l = dot(e, e);
  for (int i = 0; i < 3; i++) {
    float r = puck.z + (float(i) - 1.0) * 0.005, h = b * b - a * (l - r * r);
    if (h > 0.0) { h = sqrt(h); s += max(0.0, min((b + h) / a, 0.5) - max((b - h) / a, -0.5)); }
  }
  return s / 3.0;
}
float lightAt(vec2 p) { return 1.0 - 0.10 * smoothstep(0.2, 1.5, length(p * vec2(0.8, 1.0) - vec2(-0.1, 0.1))); }
vec3 floorAt(vec2 p) {
  float lit = lightAt(p);
  vec3 c = ground * lit;
  c = mix(c, paint * lit, max(dashed(p), disc(p, hand)));
  return c;
}

/** Height squared, its slope and its bend, measured over a few texels so that a mirror stays smooth. */
void bend(vec2 xy, out float h, out vec2 g, out vec3 k) {
  vec2 e = texel * 1.15;
  if (fine < 0.9) {
    e *= 1.2;
    float b = q(xy + vec2(0.0, e.y)), d = q(xy - vec2(e.x, 0.0)), m = q(xy), f = q(xy + vec2(e.x, 0.0)), n = q(xy - vec2(0.0, e.y));
    h = m * 0.6 + (b + d + f + n) * 0.1;
    g = vec2(f - d, b - n) / (2.0 * e);
    k = vec3((f + d - 2.0 * m) / (e.x * e.x), (b + n - 2.0 * m) / (e.y * e.y), 0.0);
    return;
  }
  float a = q(xy + vec2(-e.x, e.y)), b = q(xy + vec2(0.0, e.y)), c = q(xy + e), d = q(xy - vec2(e.x, 0.0)), m = q(xy), f = q(xy + vec2(e.x, 0.0)), l = q(xy - e), n = q(xy - vec2(0.0, e.y)), r = q(xy + vec2(e.x, -e.y));
  h = m * 0.5 + (b + d + f + n) * 0.1 + (a + c + l + r) * 0.025;
  g = vec2((c + r - a - l) + 2.0 * (f - d), (a + c - l - r) + 2.0 * (b - n)) / (8.0 * e);
  k = vec3(((a + c + l + r) + 2.0 * (d + f) - 2.0 * (b + n) - 4.0 * m) / (4.0 * e.x * e.x), ((a + c + l + r) + 2.0 * (b + n) - 2.0 * (d + f) - 4.0 * m) / (4.0 * e.y * e.y), (c + l - a - r) / (4.0 * e.x * e.y));
}

/** The studio, as a ray from the surface finds it. */
vec3 room(vec3 P, vec3 R, vec2 blur) {
  float c = 0.0, power = mix(1.0, 0.058, stuff.x);      // metal gives back twenty times as much: expose for it
  float up = max(R.z, 0.02), rise = lamp.z - P.z;
  vec2 at = P.xy + R.xy / up * rise;
  at = vec2(at.x * lamp.x + at.y * lamp.y, at.y * lamp.x - at.x * lamp.y);
  vec2 w = (blur + stuff.y) * rise / (up * up) + 0.02;
  float key = pane(at, box, w) * smoothstep(0.02, 0.12, R.z);
  c += key * 26.0 * (0.55 + 0.45 * smoothstep(box.x - box.z, box.x + box.z, at.x));
  vec2 sp = at - silk.xy;
  c += pane(at, silk, w) * smoothstep(0.02, 0.12, R.z) * (0.5 + 3.4 * smoothstep(-silk.w, silk.w, sp.y + sp.x * 0.5));
  /* the strip stands upright behind the plate */
  float back = max(R.y, 0.02), t = (strip.z - P.y) / back;
  vec2 st = vec2(P.x + R.x * t, P.z + R.z * t);
  vec2 v = (blur + stuff.y) * t / back + 0.02;
  c += side(st.x - strip.x, strip.w, v.x) * side(st.y - strip.y, 0.085, v.y) * 15.0 * smoothstep(0.02, 0.1, R.y);
  /* the light on the left draws one line down every flank */
  float left = max(-R.x, 0.02), u = (P.x - side_.x) / left;
  vec2 sq = vec2(P.y + R.y * u, P.z + R.z * u), y = (blur + stuff.y) * u / left + 0.02;
  c += side(sq.x - side_.y, side_.z, y.x) * side(sq.y - (side_.w + 0.22) * 0.5, (side_.w - 0.22) * 0.5, y.y) * 9.0 * smoothstep(0.02, 0.1, -R.x);
  /* walls: dark, a little paler low down */
  float hz = clamp(R.z, 0.0, 1.0), s = blur.y + stuff.y + 0.015;
  vec3 wall = vec3(0.02 + 0.10 * smoothstep(0.55, 0.0, hz) + 0.05 * smoothstep(0.6, 1.0, hz) + stuff.x * 0.42 * smoothstep(-0.7, 0.9, R.x + 0.5 * R.y) * smoothstep(0.95, 0.2, hz));
  /* the plate itself, as far as it goes */
  float down = smoothstep(s, -s, R.z);
  vec2 f = P.xy + R.xy / max(-R.z, 0.03) * P.z;
  vec4 near_ = textureLod(shade, f / size + 0.5, 0.0);
  vec3 low = mix(floorAt(f), ground, smoothstep(0.3, 0.7, length(f - P.xy))) * smoothstep(1.9, 0.9, length(f)) * clamp(1.0 - near_.x * 2.6, 0.0, 1.0);
  low += stuff.x * 0.30 * smoothstep(-0.95, 0.05, R.z) * (1.0 - 0.6 * near_.x);   // the plate is polished: seen from metal it gives back some of the room
  return vec3(c * power) + mix(wall, low, down);
}

/** What the liquid looks like where the ray meets it. */
vec3 surface(vec3 P, vec3 V, vec2 g, vec3 k, float shut, float high) {
  vec3 n = vec3(-0.5 * g, P.z);
  float len = max(length(n), 1e-4);
  vec3 N = n / len;
  /* how far the normal turns from one pixel to the next: an edge thinner than that must not flash */
  vec2 turns = vec2(abs(k.x) + abs(k.z), abs(k.y) + abs(k.z)) * 0.5 * pixel / len;
  float nv = max(dot(N, V), 0.05 + min(0.4, (turns.x + turns.y) * 1.2));
  vec2 blur = min(turns * 2.0, vec2(0.6));
  vec3 R = reflect(-V, N);
  /* does it look at another part of itself? */
  float clear_ = 1.0;
  for (int i = 0; i < 5; i++) {
    if (fine < 0.9 && i > 2) break;
    float far = 0.011 + (fine > 0.9 ? 0.015 : 0.024) * float(i) * (1.0 + 0.14 * float(i));
    vec3 A = P + R * far;
    if (A.z < 0.0 || A.z > high) break;
    float over = sqrt(max(q(A.xy), 0.0)) - A.z;
    clear_ = min(clear_, 1.0 - smoothstep(0.0, 0.34, over / far));
  }
  float f1 = 1.0 - nv, f5 = f1 * f1 * f1 * f1 * f1;
  vec3 F = mix(vec3(stuff.z + (1.0 - stuff.z) * f5 * 0.8), body + (1.0 - body) * f5, stuff.x);
  vec3 seen = room(P, R, blur);
  vec3 inner = vec3(0.012);
  /* bare metal shows itself: what the other flank reflects, one bounce further on */
  if (stuff.x > 0.5) inner = body * (0.02 + 0.62 * room(P, normalize(vec3(-R.xy, abs(R.z) + 0.35)), blur + 0.12));
  vec3 c = F * mix(inner, seen, clear_);
  /* a lacquer has a colour of its own under the gloss */
  float nl = max(dot(N, toLight) * 0.75 + 0.25, 0.0);
  c += body * (1.0 - stuff.x) * (stuff.w * (nl * 0.95 + 0.14) * mix(0.35, 1.0, clear_ * 0.4 + 0.6 * shut) + 0.6 * (1.0 - stuff.w));
  /* what a camera makes of it, before edges are blended: a lamp behind one tenth of a pixel is not a white pixel */
  float m = max(c.r, max(c.g, c.b)), t = m < 0.8 ? m : 0.8 + 0.2 * (1.0 - exp(-(m - 0.8) / 0.2));
  return mix(c * (t / max(m, 1e-4)), vec3(t), smoothstep(1.0, 2.4, m) * 0.9);
}

void main() {
  vec2 s = uv * 2.0 - 1.0;
  vec3 D = normalize(camF + camR * (s.x / lens.x) + camU * (s.y / lens.y));
  vec2 foot = eye.xy - D.xy / D.z * eye.z, run = D.xy / D.z;       // where the ray ends, and how it leans
  float px = pixel;

  vec2 fuv = foot / size + 0.5;
  vec4 sh = textureLod(shade, fuv, 0.0);
  float high = textureLod(sight, fuv, 0.0).x;                 // how tall the liquid is along the last stretch of this ray
  if (pale.x > 0.5 && high < 0.0005 && sh.x + sh.y < 0.0004 && length(foot - puck.xy) > puck.z + 0.04 + length(dash) && (hand.w <= 0.0 || length(foot - hand.xy) > hand.z + 0.17)) {
    o = vec4(1.055 * pale * pow(lightAt(foot), 1.0 / 2.4) - 0.055 + dither(gl_FragCoord.xy), 1.0);
    return;
  }
  vec3 col = floorAt(foot);
  float dim = clamp(1.0 - sh.x * 1.5, 0.0, 1.0) * (1.0 - 0.34 * sh.y);
  float alpha = 1.0;
  if (bare > 0.5) { float red = max(dashed(foot), disc(foot, hand)); alpha = 1.0 - (1.0 - red) * dim; col = paint * red * dim; }
  else col *= dim;

  if (high > 0.0005) {
    high = min(high * 1.03 + 0.002, tops);
    float n = clamp(ceil(high * (fine > 0.9 ? 170.0 : 84.0)) + 3.0, 6.0, float(STEPS)), dz = high / n, z = high, was = 1.0, zWas = high, hit = -1.0, low = 1e9, zLow = -1.0, before = 1e9, older = 1e9;
    for (int i = 0; i <= STEPS; i++) {
      if (float(i) > n) break;
      z = max(high - dz * float(i), 0.0);
      float G = z * z - q(foot + run * z);
      if (G <= 0.0) {
        /* between the last two: close in on it */
        float a = zWas, b = z, Ga = was, Gb = G;
        for (int j = 0; j < 3; j++) {
          if (fine < 0.9 && j > 1) break;
          float m = j == 1 ? 0.5 * (a + b) : mix(a, b, clamp(Ga / (Ga - Gb), 0.05, 0.95)), Gm = m * m - q(foot + run * m);
          if (Gm > 0.0) { a = m; Ga = Gm; } else { b = m; Gb = Gm; }
        }
        hit = mix(a, b, clamp(Ga / max(Ga - Gb, 1e-9), 0.0, 1.0));
        break;
      }
      /* the nearest miss so far, wherever the ray came close and went away again */
      float d = G / (2.0 * z + 0.05);
      if (before < older && before <= d && before < low) {
        low = before; zLow = zWas;
        /* a thin tip may stand between two steps: look closer */
        if (fine > 0.9 && before < 0.03) {
          float in_ = -1.0;
          for (int j = 0; j < 4; j++) {
            float m = zWas + dz * (j == 0 ? 0.35 : j == 1 ? -0.35 : j == 2 ? 0.68 : -0.68), Gm = m * m - q(foot + run * m), e = Gm / (2.0 * m + 0.05);
            if (Gm < 0.0) { in_ = max(in_, m); }
            else if (e < low) { low = e; zLow = m; }
          }
          if (in_ >= 0.0) { hit = in_ + dz * 0.1; break; }
        }
      }
      older = before; before = d;
      was = G; zWas = z;
    }
    if (hit < 0.0 && before < low) { low = before; zLow = 0.0; }

    /* the plate is glossy too: faintly, it shows what stands on it */
    vec2 out_ = vec2(D.x, D.y) / -D.z;
    float block = 0.0;
    if (hit < 0.0 && sh.x > 0.02 && bare < 0.5) {
      for (int i = 0; i < 5; i++) { float z = high * (float(i) + 0.4) / 5.0; block = max(block, smoothstep(-0.0004, 0.0012, q(foot + out_ * z) - z * z) * (1.0 - 0.5 * float(i) / 5.0)); }
      col *= 1.0 - 0.13 * block;
    }

    vec3 V = -D;
    for (int layer = 0; layer < 2; layer++) {
      float zz = layer == 0 ? hit : zLow, cover = 1.0;
      if (zz < 0.0 || (layer == 1 && low > px * 3.0)) continue;
      vec2 xy = foot + run * zz;
      float h; vec2 g; vec3 k;
      bend(xy, h, g, k);
      if (layer == 0) {
        /* onto the smooth surface: on a wall a hair sideways is a long way up */
        float down = 2.0 * zz - dot(g, run), go = clamp((h - zz * zz) / (abs(down) > 1e-3 ? down : 1e-3), -0.012, 0.012);
        zz = max(zz + go, 0.0);
        vec2 slip = run * go;
        xy += slip;
        g += vec2((k.x) * slip.x + k.z * slip.y, k.z * slip.x + k.y * slip.y);
      } else {
        float slope = sqrt(4.0 * zz * zz + dot(g, g));
        cover = clamp(1.0 - (zz * zz - h) / max(slope * px * 1.25, 1e-7), 0.0, 1.0);
      }
      if (cover <= 0.0) continue;
      vec3 c = surface(vec3(xy, max(zz, 0.0)), V, g, k, dim, high);
      col = mix(col, c, cover);
      alpha = mix(alpha, 1.0, cover);
    }
  }
  o = vec4((toSrgb(col / max(alpha, 1e-3)) + dither(gl_FragCoord.xy)) * alpha, alpha);
}`;

/** An open shutter: every place is drawn out along the way its liquid flows. */
export const ferroSmearFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D plain, grid;
uniform vec2 size, lens, view;
uniform float open;
uniform vec3 eye, camR, camU, camF;
out vec4 o;
void main() {
  vec2 s = uv * 2.0 - 1.0;
  vec3 D = camF + camR * (s.x / lens.x) + camU * (s.y / lens.y);
  vec2 foot = eye.xy + D.xy / D.z * (0.05 - eye.z);
  vec2 v = vec2(0.0);
  float most = 1e-6;
  for (int i = 0; i < 5; i++) {
    vec2 e = i == 0 ? vec2(0.0) : i == 1 ? vec2(0.02, 0.0) : i == 2 ? vec2(-0.02, 0.0) : i == 3 ? vec2(0.0, 0.025) : vec2(0.0, -0.025);
    vec2 w = textureLod(grid, (foot + e) / size + 0.5, 0.0).zw;
    float l = dot(w, w);
    most += l;
    v += w * l;
  }
  v /= most;
  vec3 A = vec3(foot + v * open, 0.05) - eye;
  vec2 way = (vec2(dot(A, camR) * lens.x, dot(A, camU) * lens.y) / dot(A, camF) - s) * 0.5;
  float far = length(way * view);
  if (far < 0.8) { o = textureLod(plain, uv, 0.0); return; }
  float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 9; i++) { vec4 c = textureLod(plain, uv + way * ((float(i) + n) / 9.0 - 0.5), 0.0); sum += vec4(c.rgb * c.rgb, c.a); }
  o = vec4(sqrt(sum.rgb / 9.0), sum.a / 9.0);
}`;
