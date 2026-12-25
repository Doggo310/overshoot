import { glslKit } from '../../core';

/* Lengths in blade widths, the wire at x = 0, z away from the table. `east` and `north` are right and up in the picture. */
const tapeKit = `
uniform vec3 eye, R, U, F;
uniform vec2 mid;                 // pixels
uniform float far, scale;         // to the point looked at; device pixels per unit there
uniform vec2 east, north;
${glslKit}
/** toSrgb without powers: roots are cheap on every machine, and the eye does not see the difference. */
vec3 ink_(vec3 c) { vec3 a = sqrt(max(c, 0.0)), b = sqrt(a), d = sqrt(b); return max(0.662002687 * a + 0.684122060 * b - 0.323583601 * d - 0.0225411470 * c, 0.0); }
vec3 ray(vec2 pixel) { vec2 q = (pixel - mid) / scale; return R * q.x + U * q.y - F * far; }
vec3 meet(vec3 dir, float z) { return eye + dir * ((z - eye.z) / dir.z); }
float grit(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float near01(float a, float b, float x) { float t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
/** The studio in a reflection: a long soft box above, a narrow one on the right, dark between them. */
float studio(vec3 r, float rough) {
  float z = max(r.z, 0.08);
  vec2 q = vec2(dot(r.xy, east), dot(r.xy, north)) / z;
  float box_ = near01(1.5 + rough, 1.5 - rough, abs(q.x + 0.25)) * near01(0.34 + rough, 0.34 - rough, abs(q.y - 0.62));
  float side = near01(0.16 + rough, 0.16 - rough, abs(q.x - 1.55)) * near01(1.3 + rough, 1.3 - rough, abs(q.y));
  return (box_ + side * 0.7) * step(0.0, r.z);
}
`;

const tapeShape = `
uniform vec4 body_;               // left, right, half height, thickness
uniform vec4 notch;               // depth, half height, how far the case is pushed, focus
float slab(vec2 p, vec2 lo, vec2 hi, float r) { vec2 c = (lo + hi) * 0.5, q = abs(p - c) - (hi - lo) * 0.5 + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float outline(vec2 p) {
  float whole = slab(p, vec2(body_.x, -body_.z), vec2(body_.y, body_.z), 0.075);
  float cut = slab(p, vec2(body_.x - 1.0, -notch.y), vec2(notch.x, notch.y), 0.05);
  return max(whole, -cut);
}
`;
const tapeCaseKit = `${tapeShape}
uniform vec4 box;                 // of the number: x from, to; across from, to
uniform sampler2D number_;
uniform vec3 shell, digits, mark;
uniform float upright;
/** The case under this pixel: colour and coverage, and how high above the table it was met. */
vec4 case_(vec3 dir, out float height) {
  vec3 a = meet(dir, body_.w), b = meet(dir, 0.0);
  a.x -= notch.z; b.x -= notch.z;
  vec2 run = b.xy - a.xy;
  float long_ = length(run), px = length(a - eye) / (scale * far), d = outline(a.xy);
  vec3 col = vec3(0.0);
  float face = clamp(0.5 - d / px, 0.0, 1.0), wall = 0.0;
  height = body_.w;
  if (d < long_ + px) {
    vec2 e = vec2(0.004, 0.0);
    if (face < 1.0) {
      /* straight to the block the case was cut from, then feel the way to its rounded corners and into the notch */
      vec2 way = vec2(abs(run.x) < 1e-5 ? 1e-5 : run.x, abs(run.y) < 1e-5 ? 1e-5 : run.y), c = vec2(body_.x + body_.y, 0.0) * 0.5, h2 = vec2((body_.y - body_.x) * 0.5, body_.z);
      vec2 t0 = (c - sign(way) * h2 - a.xy) / way;
      float t = clamp(max(t0.x, t0.y), 0.0, 1.0), least = d, dd = d;
      for (int i = 0; i < 12; i++) {
        dd = outline(a.xy + run * min(t, 1.0));
        least = min(least, dd);
        if (dd < px * 0.3 || t >= 1.0) break;
        t += max(dd, px * 0.5) / max(long_, 1e-4);
      }
      wall = clamp(1.25 - least / px, 0.0, 1.0);
      t = min(t, 1.0);
      vec2 h = a.xy + run * t;
      vec2 n = vec2(outline(h + e.xy) - outline(h - e.xy), outline(h + e.yx) - outline(h - e.yx));
      n /= max(length(n), 1e-4);
      float up = 1.0 - t;
      vec3 r = reflect(normalize(dir), vec3(n, 0.0));
      // Walls look at the table and at the room, and stand in their own shade further down.
      float lit = 0.5 + 0.5 * dot(n, normalize(north * 0.4 - east));
      col = shell * (0.25 + 0.5 * lit * up) + vec3(0.030 * lit * (0.25 + 0.75 * up)) + vec3(0.035) * studio(vec3(r.xy, abs(r.z) + 0.25), 0.4) * up;
      height = mix(body_.w * up, body_.w, step(0.5, face));
    }
    if (face > 0.0) {
      vec2 cell = floor(a.xy * 170.0), q = vec2(dot(a.xy, east), dot(a.xy, north)) - vec2(-0.4, 1.3);
      float fine = (grit(cell) - 0.5) * clamp(0.5 / (px * 170.0), 0.0, 1.0), key = 1.0 / (1.0 + 0.10 * dot(q, q));
      vec3 top = shell * (0.45 + 0.65 * key) + vec3(0.030) * key * key * key * (1.0 + fine * 0.35);
      if (d > -0.040) {
        vec2 g = vec2(outline(a.xy + e.xy) - outline(a.xy - e.xy), outline(a.xy + e.yx) - outline(a.xy - e.yx));
        g /= max(length(g), 1e-4);
        float bevel = near01(-0.040, 0.0, d);
        top += vec3(0.55) * studio(reflect(normalize(dir), normalize(vec3(g * bevel * 0.5, 1.0))), 0.20) * bevel * (0.35 + 0.65 * key);
      }
      vec2 u = upright > 0.5 ? vec2((a.y - box.z) / (box.w - box.z), (a.x - box.x) / (box.y - box.x)) : vec2((a.x - box.x) / (box.y - box.x), (box.w - a.y) / (box.w - box.z));
      if (u.x > 0.0 && u.x < 1.0 && u.y > 0.0 && u.y < 1.0) {
        float ink = textureLod(number_, u, 0.0).r;
        top = mix(top, digits * (0.93 + 0.07 * key), sqrt(ink) * (0.35 + 0.65 * ink));
      }
      if (notch.w > 0.0) top = mix(top, mark, clamp((0.017 - abs(d + 0.066)) / px + 0.5, 0.0, 1.0));
      col = mix(col, top, face);
    }
  }
  return vec4(col, max(face, wall));
}
`;

const tapeHead = `#version 300 es
precision highp float;
precision highp sampler2D;
`;

/** What case and blade keep from the table. All of it is soft, so a small picture is enough. */
export const tapeShadeFrag = `${tapeHead}
in vec2 uv;
out vec4 o;
uniform sampler2D profile;        // height of the blade above its mouth
uniform vec4 blade;               // mouth, length out, blur of its end, nodes * gap
uniform float less;               // pixels of the picture for one here
${tapeKit}
${tapeShape}
float high(float q) { return blade.x + textureLod(profile, vec2(clamp(q / blade.w, 0.0, 1.0), 0.5), 0.0).r; }
void main() {
  vec2 p = meet(ray(gl_FragCoord.xy * less), 0.0).xy, k = east * 0.62 - north * 0.72;
  /* the blade: what of the sky it hides, exactly, for a strip that goes on and on; and one large lamp */
  float q = -p.x, h = max(high(q), 0.03);
  float end_ = clamp((blade.y - q) / (blade.z + 0.5 * h + 0.03) + 0.5, 0.0, 1.0);
  float a = p.y + 0.5, b = p.y - 0.5;
  float sky = 0.5 * (a / sqrt(a * a + h * h) - b / sqrt(b * b + h * h)) * end_;
  float q2 = q + k.x * h, h2 = max(high(q2), 0.03), y2 = p.y - k.y * h2, s = 0.34 * h2 + 0.012;
  float lamp = near01(-s, s, y2 + 0.5) * near01(s, -s, y2 - 0.5) * near01(-s - blade.z, s + blade.z, blade.y - q2);
  /* the case: a wall that hides half the sky at its foot */
  vec2 c = p - vec2(notch.z, 0.0);
  float d = max(outline(c), 0.0), T = body_.w;
  float wall = 0.5 * (1.0 - d / sqrt(d * d + T * T * 0.55)), thrown = 0.0;
  for (int i = 0; i < 6; i++) {
    float z = (float(i) + 0.5) / 6.0 * T, w = 0.36 * z + 0.02;
    thrown = max(thrown, near01(w, -w, outline(c - k * z)));
  }
  float dark = 1.0 - (1.0 - sky * 0.62) * (1.0 - wall * 0.72);
  /* the notch has walls on three sides */
  dark = max(dark, 1.6 * near01(body_.x - 0.05, body_.x + 0.22, c.x) * step(c.x, body_.y - 0.2) * near01(0.06, -0.02, abs(c.y) - notch.y));
  o = vec4(1.0 - (1.0 - dark * 0.60) * (1.0 - max(lamp, thrown) * 0.27));
}`;

/** The table. */
export const tapeGroundFrag = `${tapeHead}
in vec2 uv;
out vec4 o;
uniform sampler2D shade;
uniform vec3 ground;              // as it is on the screen
uniform float bare, soft;
${tapeKit}
void main() {
  float dark = textureLod(shade, uv, 0.0).r, light_ = 1.0 - dark;
  if (soft > 0.0) {
    vec2 p = meet(ray(gl_FragCoord.xy), 0.0).xy, q = vec2(dot(p, east), dot(p, north)) - vec2(-1.2, 1.2);
    light_ *= 1.0 - soft * 0.13 * near01(1.0, 7.0, length(q));
  }
  float a = sqrt(max(light_, 0.0)), b = sqrt(a), all = mix(1.0, dark, bare);
  float seen = max(0.662002687 * a + 0.684122060 * b - 0.323583601 * sqrt(b) - 0.0225411470 * light_, 0.0);
  o = vec4(ground * seen * (1.0 - bare) + dither(gl_FragCoord.xy) * all, all);
}`;

/** The case: all of it, or what stands in front of the blade. */
export const tapeFrontFrag = `${tapeHead}
in vec2 uv;
out vec4 o;
uniform float above;              // only what is higher than this
${tapeKit}
${tapeCaseKit}
void main() {
  float height = 0.0;
  vec4 c = case_(ray(gl_FragCoord.xy), height);
  c.a *= step(above, height);
  o = vec4((ink_(c.rgb) + dither(gl_FragCoord.xy)) * c.a, c.a);
}`;

/** The blade as a strip of spring steel. */
export const tapeBladeVert = `#version 300 es
precision highp float;
precision highp sampler2D;
layout(location = 0) in vec2 corner;
uniform sampler2D profile;
uniform mat4 view;
uniform vec4 span;                // from and to, outwards from the wire; mouth; gap between nodes
uniform vec4 make;                // hollow, lock, skirt, steps per blade width
uniform float out_, offset, nodes;
uniform vec4 roll;                // where it turns down and how tightly: outwards, inwards
out vec3 P;
out vec4 S;                       // steps, across, distance from the hook, speed up and down
out vec3 lean;                    // along, across, how far round the edge (radians)
vec2 node(int i) { return i < 0 ? vec2(0.0) : texelFetch(profile, ivec2(min(i, int(nodes) - 1), 0), 0).rg; }
void main() {
  float q = mix(span.x, span.y, corner.x), w = corner.y * (0.5 + make.z), at = max(q, 0.0) / span.w, k = floor(at), f = at - k;
  int i = int(k);
  vec2 a = node(i - 1), b = node(i), c = node(i + 1), d = node(i + 2);
  vec2 h = b + 0.5 * f * (c - a + f * (2.0 * a - 5.0 * b + 4.0 * c - d + f * (3.0 * (b - c) + d - a)));
  float slope = 0.5 * ((c.x - a.x) + 2.0 * f * (2.0 * a.x - 5.0 * b.x + 4.0 * c.x - d.x) + 3.0 * f * f * (3.0 * (b.x - c.x) + d.x - a.x)) / span.w;
  if (q <= 0.0) { h = vec2(0.0); slope = 0.0; }
  float bent = abs(a.x - 2.0 * b.x + c.x) / (span.w * span.w);
  // The roller in the mouth presses the hollow flat, and so does a sharp bend.
  float grip = exp(-q * q * 2.4) * (0.45 + 0.45 * make.y), hollow = make.x * (1.0 - grip) / (1.0 + bent * 0.5);
  float dip = 0.035 * make.y * exp(-q * q * 4.0);
  float z = span.z + h.x - dip + hollow * (4.0 * w * w - 0.3);
  /* over the edge, and down behind the wire: same length, less and less of it seen */
  float x = -q, turn = 0.0;
  if (q > roll.x) { turn = min((q - roll.x) / roll.y, 1.5708); x = -roll.x - roll.y * sin(turn); z -= roll.y * (1.0 - cos(turn)); turn = -turn; }
  if (q < -roll.z) { turn = min((-q - roll.z) / roll.w, 1.5708); x = roll.z + roll.w * sin(turn); z -= roll.w * (1.0 - cos(turn)); }
  P = vec3(x, w, z);
  S = vec4(offset - q * make.w, w, out_ - q, h.y);
  lean = vec3(-slope, hollow * 8.0 * w, turn);
  gl_Position = view * vec4(P, 1.0);
}`;

export const tapeBladeFrag = `${tapeHead}
in vec3 P;
in vec4 S;
in vec3 lean;
out vec4 o;
uniform sampler2D figures;
uniform vec4 make;
uniform vec4 sheet;               // texels: length of a figure's stretch, height; blade widths it is high; its middle
uniform vec4 count;               // steps per figure, per red one; first and last step
uniform vec4 lines;               // half a short line, half a long one, in steps; the cell that is number zero; ticks up or down
uniform vec3 enamel, ink, mark;
uniform vec2 rush;                // half the way in steps while the shutter is open; seconds it is open
uniform float gloss, lock, faded, wireAt, dense;   // dense: texels per step
uniform int shots;
${tapeKit}
float comb(float s, float b, float every, float half_) {
  float lo = (s - b) / every, hi = (s + b) / every, k = half_ / every, i = floor(lo + 0.5), j = floor(hi + 0.5);
  float A = i * 2.0 * k + clamp(lo - i + k, 0.0, 2.0 * k), B = j * 2.0 * k + clamp(hi - j + k, 0.0, 2.0 * k);
  return (B - A) / (hi - lo);
}
float reach_(float long_, float e, float b) { return clamp((long_ - e) / (2.0 * b) + 0.5, 0.0, 1.0); }
/** The lines, averaged over a stretch along the blade and one across: black, red. */
vec2 ruled(float s, float w, float bs, float bw) {
  float e = 0.5 - w * lines.w, f = 0.5 + w * lines.w, M = count.x;
  float a = reach_(0.135, e, bw), b = reach_(0.195, e, bw), c = reach_(0.27, e, bw), d = reach_(0.10, f, bw), k = 0.0, r = 0.0;
  {
    bool halves = mod(M, 2.0) < 0.5 && M > 3.5;
    float own = halves ? b : a, rest = clamp(1.0 - c - d, 0.0, 1.0);   // how far the thin line reaches that a thick one replaces; the rest of its way it is thin again
    k = (a > 0.0 ? comb(s, bs, 1.0, lines.x) * a : 0.0) + (halves && b > 0.0 ? comb(s, bs, M * 0.5, lines.x) * (b - a) : 0.0);
    k += comb(s, bs, M, lines.y) * (c + d) + comb(s, bs, M, lines.x) * rest - (own > 0.0 ? comb(s, bs, M, lines.x) * own : 0.0);
    r = comb(s, bs, count.y, lines.y) * (c + d) + comb(s, bs, count.y, lines.x) * rest;
    k = max(k - r, 0.0);
  }
  return vec2(k, r) * clamp((s - count.z - 0.5) * 4.0, 0.0, 1.0) * clamp((count.w + 0.5 - s) * 4.0, 0.0, 1.0);
}
/** The figures at one moment while the shutter is open: \`level\` halves them that often along the blade. */
vec2 figure(float s, float w, float bs, float level) {
  float M = count.x, cell = floor(s / M) + 1.0, local = (s - cell * M + 0.5 * M) * dense / sheet.x + 0.5, slot = mod(cell + lines.z, 32.0), wide = sheet.x * exp2(-level);
  float x = sheet.x * 2.0 * (1.0 - exp2(-level)) + clamp(local * wide, 0.5, wide - 0.5), y = (sheet.w - w) / sheet.z + 0.5;
  vec2 t = vec2(x + mod(slot, 2.0) * sheet.x * 2.0, clamp(y * sheet.y, 0.5, sheet.y - 0.5) + floor(slot * 0.5) * sheet.y) / vec2(sheet.x * 4.0, sheet.y * 16.0);
  return textureLod(figures, t, 0.0).rg * step(0.0, y) * step(y, 1.0) * mix(1.0, sheet.x / (M * dense), clamp(2.0 * bs / M, 0.0, 1.0));
}
void main() {
  vec3 dir = ray(gl_FragCoord.xy), v = -normalize(dir);
  float fs = fwidth(S.x) * 0.5, fw = fwidth(S.y) * 0.5, unit = fs / make.w;
  float sweep = S.w * rush.y * dir.y / dir.z * 0.5;               // half the way across while it is thrown up or down
  float bs = max(fs, abs(rush.x)), bw = max(fw, abs(sweep));
  float side = clamp((min(S.y + bw, 0.5) - max(S.y - bw, -0.5)) / (2.0 * bw), 0.0, 1.0);
  float ends = clamp((S.z + bs / make.w) / (2.0 * bs / make.w), 0.0, 1.0);
  float cover = side * ends;
  float ct = cos(lean.z), st = sin(lean.z);
  vec3 n = normalize(vec3(st - lean.x * ct, -lean.y, max(ct + lean.x * st, 0.02))), r = reflect(-v, n);
  vec3 K = normalize(vec3(north * 0.62 - east * 0.42, 1.0));
  vec2 inks = vec2(0.0);
  float m = float(shots), jit = m > 1.5 ? dither(gl_FragCoord.xy) * 255.0 : 0.0;
  float part = max(fs, abs(rush.x) / m), level = clamp(ceil(log2(max(2.0 * part * dense, 1.0))), 0.0, log2(sheet.x));
  for (int i = 0; i < 9; i++) {
    if (i >= shots) break;
    float tau = m > 1.5 ? (float(i) + 0.5 + jit * 0.9) / m * 2.0 - 1.0 : 0.0;
    inks += figure(S.x + rush.x * tau, S.y - sweep * tau, part, level);
  }
  inks = min(inks / m + ruled(S.x, S.y, bs, bw), 1.0);
  inks = mix(inks, inks * vec2(0.45, 0.45), faded);
  /* white enamel: a body that scatters, a clear skin that mirrors the soft box */
  float key = max(dot(n, K), 0.0) / K.z, sky = 0.5 + 0.5 * n.z;
  vec3 base = enamel * (1.0 - inks.x - inks.y) + ink * inks.x + mark * inks.y;
  float line = grit(vec2(floor((S.y + 0.5) * 210.0), 3.0)) - 0.5;
  vec3 col = base * (0.70 * key + 0.20 * sky);
  float skin = gloss + 0.35 * pow(1.0 - max(dot(n, v), 0.0), 4.0);
  col += vec3(studio(r, 0.16) * skin * (1.0 + line * 0.25) * 2.2);
  /* the bare edge of the steel */
  float bare_ = clamp((abs(S.y) - 0.488) / fw + 0.5, 0.0, 1.0);
  col = mix(col, vec3(0.16 + 0.75 * studio(r, 0.4)), bare_ * 0.8);
  /* hook plate and rivets */
  float A = S.z, bA = bs / make.w;
  float plate = clamp((0.52 - A) / (2.0 * bA) + 0.5, 0.0, 1.0) * clamp((0.41 - abs(S.y)) / (2.0 * bw) + 0.5, 0.0, 1.0);
  float lip = near01(0.60, 0.52, A) * near01(0.50, 0.41, abs(S.y));
  col *= 1.0 - 0.45 * lip * (1.0 - plate);
  if (plate > 0.0) {
    float brush = grit(vec2(floor((S.y + 0.5) * 300.0), 11.0)) - 0.5;
    vec3 pn = normalize(vec3(n.x, n.y * 0.4 + brush * 0.10, 1.0)), pr = reflect(-v, pn);
    vec3 steel = vec3(0.20 + 0.10 * brush) + vec3(0.62) * studio(pr, 0.55) + vec3(0.16 * key);
    float rim = clamp(1.0 - (0.52 - A) / 0.02, 0.0, 1.0);
    steel += vec3(0.35) * rim * clamp(0.03 / bA, 0.0, 1.0);
    float shut = clamp(0.03 / bA, 0.0, 1.0);
    for (int i = 0; i < 2; i++) {
      float cy = i == 0 ? 0.2 : -0.2;
      vec2 rq = vec2(A - 0.195, S.y - cy);
      float rd = length(rq), on = clamp((0.056 - rd) / (2.0 * fw) + 0.5, 0.0, 1.0) * shut;
      steel *= 1.0 - 0.5 * near01(0.082, 0.052, rd) * shut;
      // A flat dome: light where it leans towards the lamp, a dark ring where it meets the plate.
      vec3 bn = normalize(vec3(rq / 0.056 * 0.6, 1.0));
      steel = mix(steel, vec3(0.05 + 0.50 * pow(max(dot(bn, normalize(vec3(north * 0.6 - east * 0.5, 0.9))), 0.0), 3.0)) + vec3(0.25) * studio(reflect(-v, bn), 0.3) + 0.03, on);
    }
    col = mix(col, steel, plate);
  }
  /* the rivet at the other end */
  float past = S.x - count.w;
  vec2 zq = vec2(past / make.w - 0.17, abs(S.y) - 0.365);
  float zd = length(zq), zo = clamp((0.055 - zd) / (2.0 * fw) + 0.5, 0.0, 1.0);
  col *= 1.0 - 0.5 * near01(0.085, 0.05, zd) * step(0.0, past);
  vec3 zn = normalize(vec3(zq.x, zq.y * sign(S.y), 0.04));
  col = mix(col, vec3(0.10) + vec3(0.9) * studio(reflect(-v, zn), 0.3), zo);
  /* in the mouth it is dark, and the wire lays a fine shadow */
  col *= 1.0 - 0.80 * near01(0.35, 1.45, -lean.z);
  float x = P.x - wireAt;
  col *= (1.0 - 0.10 * near01(-0.55, 0.0, x)) * mix(1.0, 0.06, near01(-0.06, 0.15, x));
  float wx = (x - 0.035) / (0.028 + 0.018 * (1.0 - lock));
  col *= 1.0 - 0.38 * exp(-wx * wx);
  o = vec4((ink_(col) + dither(gl_FragCoord.xy)) * cover, cover);
}`;

/** The lip of the hook: a bar of steel across the end of the blade. */
export const tapeLipVert = `#version 300 es
layout(location = 0) in vec2 corner;
uniform vec4 rect;                // in clip space
void main() { gl_Position = vec4(mix(rect.xy, rect.zw, corner), 0.0, 1.0); }`;
export const tapeLipFrag = `${tapeHead}
out vec4 o;
uniform vec4 lip;                 // x of its inner face, height of the blade there, slope, way during the shutter
uniform vec4 size;                // thickness, half width, above and below the blade
uniform float shades;
uniform int shots;
${tapeKit}
void main() {
  vec3 dir = ray(gl_FragCoord.xy), v = -normalize(dir);
  vec3 a = meet(dir, lip.y + size.z), b = meet(dir, lip.y - size.w);
  a.x += lip.z * size.z; b.x -= lip.z * size.w;
  vec2 run = b.xy - a.xy;
  float px = length(a - eye) / (scale * far), m = float(shots), jit = m > 1.5 ? dither(gl_FragCoord.xy) * 255.0 : 0.0, slot = abs(lip.w) / m;
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 9; i++) {
    if (i >= shots) break;
    float tau = m > 1.5 ? (float(i) + 0.5 + jit * 0.9) / m - 0.5 : 0.0, x0 = lip.x + lip.w * tau;
    vec2 c = vec2(x0 - size.x * 0.5, 0.0), h = vec2(size.x * 0.5, size.y);
    vec2 q = abs(a.xy - c) - h;
    float bx = px + slot, face = clamp(0.5 - q.x / bx, 0.0, 1.0) * clamp(0.5 - q.y / px, 0.0, 1.0);
    /* the first wall the ray meets on its way down: a box needs no marching */
    vec2 way = vec2(abs(run.x) < 1e-5 ? 1e-5 : run.x, abs(run.y) < 1e-5 ? 1e-5 : run.y);
    vec2 t0 = (c - sign(way) * (h + vec2(slot * 0.5, 0.0)) - a.xy) / way, t1 = (c + sign(way) * (h + vec2(slot * 0.5, 0.0)) - a.xy) / way;
    float tn = max(t0.x, t0.y), tf = min(min(t1.x, t1.y), 1.0), len = max(length(run), 1e-4);
    float wall = clamp((tf - max(tn, 0.0)) * len / px, 0.0, 1.0) * step(0.0, tf) * clamp((size.x + slot) > 0.0 ? size.x / (size.x + slot) : 1.0, 0.0, 1.0);
    vec3 wn = t0.x > t0.y ? vec3(-sign(way.x), 0.0, 0.0) : vec3(0.0, -sign(way.y), 0.0);
    float depth = clamp(tn, 0.0, 1.0);
    vec3 wr = reflect(-v, wn);
    // Polished steel standing on end mirrors the table: bright below, a dark horizon, the room above.
    vec3 side = mix(vec3(0.045), vec3(0.42), near01(0.30, 1.0, depth)) + vec3(0.16) * near01(0.26, 0.0, depth) + vec3(0.10) * wn.y * wn.y;
    vec2 e = vec2(clamp((a.x - c.x) / h.x, -1.0, 1.0), clamp(a.y / h.y, -1.0, 1.0));
    vec3 tn3 = normalize(vec3(e.x * e.x * e.x * 0.55, pow(abs(e.y), 24.0) * sign(e.y), 1.0));
    float hair = grit(vec2(floor(a.y * 260.0), 5.0)) - 0.5;
    vec3 top = vec3(0.15 + 0.08 * hair) + vec3(0.42) * studio(reflect(-v, tn3), 0.35) + vec3(0.16) * max(dot(tn3, normalize(vec3(north * 0.6 - east * 0.4, 1.0))), 0.0);
    float all = max(face, wall);
    sum += vec4(mix(side, top, all > 0.0 ? face / all : 0.0), 1.0) * all;
  }
  sum /= m;
  vec3 col = sum.a > 0.0 ? sum.rgb / sum.a : vec3(0.0);
  col *= shades;
  o = vec4((ink_(col) + dither(gl_FragCoord.xy)) * sum.a, sum.a);
}`;

/** The wire over the blade. */
export const tapeWireVert = `#version 300 es
layout(location = 0) in vec2 corner;
uniform vec4 line;                // from, to, in device pixels
uniform vec2 stage;
uniform float wide;
out float off;
out float along;
void main() {
  vec2 d = normalize(line.zw - line.xy), p = mix(line.xy, line.zw, corner.x);
  off = (corner.y * 2.0 - 1.0) * wide;
  along = corner.x;
  gl_Position = vec4((p + vec2(-d.y, d.x) * off) / stage * 2.0 - 1.0, 0.0, 1.0);
}`;
export const tapeWireFrag = `${tapeHead}
in float off;
in float along;
out vec4 o;
uniform vec3 mark;
uniform float thick, swing, round_;
${glslKit}
void main() {
  // A plucked wire: widest in the middle, faint where it is fast.
  float s = swing * sin(3.14159 * clamp((along - round_) / (1.0 - 2.0 * round_), 0.0, 1.0));
  float reach = thick * 0.5 + s, all = clamp(reach + 0.5 - abs(off), 0.0, 1.0), thin = thick / (thick + 1.6 * s);
  float glint = 0.35 * clamp(1.0 - abs(off + thick * 0.18) / (thick * 0.3), 0.0, 1.0) * step(2.5, thick) * thin;
  float a = all * thin;
  o = vec4(toSrgb(mark * (1.0 + glint) + glint * 0.12) * a, a);
}`;
