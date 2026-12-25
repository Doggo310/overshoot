import { glslKit } from '../../core';

/* Everything is drawn through one long lens with its axis well above the picture: fronts keep their true shape, and
   depth only moves them away from the vanishing point. A plane at depth z is therefore a scale and a shift. */

/** Iron: fine sand-cast grain. Slope of the surface in rg, height in b, larger clouds in a. Repeats. */
export const sagCastFrag = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
float rnd(vec2 p, float n) { p = mod(p, n); return fract(sin(dot(p, vec2(127.1, 311.7)) + n * 1.7) * 43758.5453); }
float cell(vec2 p, float n) {
  p *= n; vec2 i = floor(p), f = p - i; f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rnd(i, n), rnd(i + vec2(1.0, 0.0), n), f.x), mix(rnd(i + vec2(0.0, 1.0), n), rnd(i + vec2(1.0, 1.0), n), f.x), f.y);
}
float tall(vec2 p) {
  float pits = smoothstep(0.80, 0.95, cell(p, 47.0));
  return cell(p, 113.0) * 0.55 + cell(p, 67.0) * 0.42 + cell(p, 23.0) * 0.10 - pits * 0.6;
}
void main() {
  float e = 1.0 / 256.0, h = tall(uv);
  vec2 g = vec2(tall(uv + vec2(e, 0.0)) - h, tall(uv + vec2(0.0, e)) - h);
  o = vec4(clamp(g * 1.6 + 0.5, 0.0, 1.0), clamp(h * 0.8 + 0.1, 0.0, 1.0), cell(uv, 5.0) * 0.55 + cell(uv, 11.0) * 0.45);
}`;

/** One quad per letter. \`rect\` is already in the picture; the rest travels to the fragment as it is. */
export const sagIronVert = `#version 300 es
layout(location = 0) in vec2 corner;
layout(location = 1) in vec4 rect;
layout(location = 2) in vec4 pose;     // place, angle, size of an em
layout(location = 3) in vec4 rush;     // speed, turning speed, 1 = the light one
layout(location = 4) in vec4 tile;     // corner of its tile in the atlas, size, in cells
layout(location = 5) in vec4 cell;     // centre of mass in the tile, cells per em, a number of its own
uniform float wide;
out vec2 P;
out vec4 at;
out vec4 go;
out vec4 box;
out vec4 mid;
void main() {
  P = mix(rect.xy, rect.zw, corner);
  at = pose; go = rush; box = tile; mid = cell;
  gl_Position = vec4(P.x * 2.0 / wide, P.y * 2.0, 0.0, 1.0);
}`;

const sagField = `
uniform sampler2D atlas;
uniform vec2 atlasSize;
/** Distance to the outline and its slope, in em. */
vec3 feel(vec2 l, vec4 box, vec4 mid) {
  vec2 c = mid.xy + vec2(l.x, -l.y) * mid.z, q = clamp(c, vec2(0.75), box.zw - 0.75);
  vec3 s = textureLod(atlas, (box.xy + q) / atlasSize, 0.0).xyz;
  return vec3(s.x + length(c - q) / mid.z, s.y, s.z);
}
`;

/** Letters into the small map: what the lamp and the sky do not reach. */
export const sagIronShadeFrag = `#version 300 es
precision highp float;
in vec2 P;
in vec4 at;
in vec4 go;
in vec4 box;
in vec4 mid;
uniform vec3 front, back;              // scale and shift of the plane of the fronts, of the backs
uniform float soft;
out vec4 o;
${sagField}
void main() {
  float c = cos(at.z), s = sin(at.z);
  vec2 a = (P - front.yz) / front.x - at.xy, b = (P - back.yz) / back.x - at.xy;
  a = vec2(c * a.x + s * a.y, c * a.y - s * a.x) / at.w; b = vec2(c * b.x + s * b.y, c * b.y - s * b.x) / at.w;
  float len = max(length(b - a), 1e-4), t = 0.0, near_ = 9.0;
  for (int i = 0; i < 6; i++) {
    float d = feel(mix(a, b, min(t, 1.0)), box, mid).x;
    near_ = min(near_, d);
    if (d < 0.004 || t >= 1.0) break;
    t += max(d, 0.01) / len;
  }
  o = vec4(clamp(0.5 - near_ * at.w / soft, 0.0, 1.0));
}`;

/** Soft in both directions, one after the other. */
export const sagBlurFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D src;
uniform vec2 way;
out vec4 o;
void main() {
  vec4 s = textureLod(src, uv, 0.0) * 0.2;
  s += (textureLod(src, uv + way * 1.4, 0.0) + textureLod(src, uv - way * 1.4, 0.0)) * 0.18;
  s += (textureLod(src, uv + way * 3.3, 0.0) + textureLod(src, uv - way * 3.3, 0.0)) * 0.13;
  s += (textureLod(src, uv + way * 5.2, 0.0) + textureLod(src, uv - way * 5.2, 0.0)) * 0.065;
  s += (textureLod(src, uv + way * 7.2, 0.0) + textureLod(src, uv - way * 7.2, 0.0)) * 0.025;
  o = s;
}`;

/** The wall behind: one lamp, so letters and band make a single shadow. */
export const sagWallFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D pool;
uniform vec3 ground;
uniform float wide, bare;
uniform vec2 lamp;
out vec4 o;
${glslKit}
void main() {
  vec4 s = textureLod(pool, uv, 0.0);
  vec2 p = vec2((uv.x - 0.5) * wide, uv.y - 0.5);
  float fall = 1.0 - 0.05 * smoothstep(0.7, 2.4, length(p - lamp));
  float iron = smoothstep(0.0, 1.0, s.x), rubber = smoothstep(0.0, 1.0, s.y) * 0.80, one = max(iron, rubber) + 0.10 * iron * rubber;
  vec3 lit = vec3(1.0 - one * 0.32);
  if (bare > 0.5) {
    float least = min(lit.x, min(lit.y, lit.z));
    o = vec4(lit - least, 1.0 - least);
    return;
  }
  o = vec4(ground * fall * lit + dither(gl_FragCoord.xy), 1.0);
}`;

/** Letters: true fronts, sides found by walking through the thickness, an open shutter for whatever flies. */
export const sagIronFrag = `#version 300 es
precision highp float;
in vec2 P;
in vec4 at;
in vec4 go;
in vec4 box;
in vec4 mid;
uniform vec3 front, back;
uniform sampler2D grit, shade;
uniform vec3 iron, light_, red, lampAt, lampWay;
uniform float pixel, open_, wide, rough, grainAt;
uniform int shots;
out vec4 o;
${glslKit}
${sagField}
float hum(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
const vec3 cold = vec3(0.80, 0.91, 1.0);
/** Raw iron from the sand: almost no colour of its own. A long soft box rakes across the fronts, a cold one hangs above. */
vec3 metal(vec3 N, vec3 p, vec3 own, float gloss, float clear_) {
  vec3 L = normalize(lampAt - p), H = normalize(L + vec3(0.0, 0.12, 1.0));
  float nl = max(dot(N, L), 0.0), nh = max(dot(N, H), 0.0);
  float broad = pow(nh, 7.0) * nl, near_ = 2.4 / max(dot(lampAt - p, lampAt - p), 0.5);
  float up = max(N.y, 0.0), tight = pow(nh, 46.0) * nl;
  return own * (nl * 1.45 + 0.12 + 0.45 * up * clear_) + (vec3(broad * 0.05 + tight * 0.10) * near_ + cold * up * up * (0.03 + 0.30 * clear_)) * gloss;
}
void main() {
  int n = open_ > 0.0 && length(go.xy) + abs(go.z) * 0.2 > 0.0 ? shots : 1;
  float slot = open_ / float(n), px = pixel / at.w;
  vec3 own = mix(iron, light_, go.w);
  float gloss = mix(1.0, 0.35, go.w), lod = max(0.0, log2(256.0 * 1.7 * px));
  vec4 around = textureLod(shade, vec2(P.x / wide, P.y) + 0.5, 0.0);
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 10; i++) {
    if (i >= n) break;
    float tau = n > 1 ? (float(i) + 0.5) * slot - open_ * 0.5 + (hum(gl_FragCoord.xy) - 0.5) * slot * 0.6 : 0.0;
    float a = at.z + go.z * tau, c = cos(a), s = sin(a);
    vec2 pf = (P - front.yz) / front.x, pb = (P - back.yz) / back.x, m = at.xy + go.xy * tau;
    vec2 f = pf - m, b = pb - m;
    vec2 run = (go.xy + vec2(-f.y, f.x) * go.z) * slot;
    f = vec2(c * f.x + s * f.y, c * f.y - s * f.x) / at.w;
    b = vec2(c * b.x + s * b.y, c * b.y - s * b.x) / at.w;
    run = vec2(c * run.x + s * run.y, c * run.y - s * run.x) / at.w;
    vec3 d = feel(f, box, mid);
    vec2 g = d.yz / max(length(d.yz), 1e-4);
    float w = px + abs(dot(g, run)), face = clamp(0.5 - d.x / w, 0.0, 1.0);
    vec3 col = vec3(0.0);
    float all = face;
    if (face > 0.0) {
      vec4 t = textureLod(grit, f * 1.7 + mid.w, lod), cloud = textureLod(grit, f * 0.33 + mid.w * 1.7, 0.0);
      float pale_ = clamp(dot(own, vec3(0.3333)) * 4.0, 0.0, 1.0);             // on light metal the same grain would look like stone
      t = mix(t, vec4(0.5), 0.6 * pale_);
      vec2 bump = (t.xy - 0.5) * 0.62 * grainAt;
      /* the corner of a casting is worn round, by a hair, and not everywhere */
      float sharp = px / (px + length(run) * 1.5), nick = smoothstep(0.42, 0.72, cloud.w + (t.w - 0.5) * 0.5);
      float worn = smoothstep(-0.009 - 0.005 * nick, -0.001, d.x) * (0.45 + 0.55 * nick) * sharp;
      vec2 tip = bump + g * worn;
      vec3 N = normalize(vec3(c * tip.x - s * tip.y, s * tip.x + c * tip.y, 1.0));
      float hollow = 0.62 + 0.76 * t.z, stain = 0.72 + 0.56 * cloud.w;
      col = metal(N, vec3(pf, 0.0), own * hollow * stain, gloss * stain * hollow * (0.8 + worn * 0.8), 0.25 + 0.5 * worn) * face;
      /* no casting is flat: every face holds a piece of the soft box, and it slides across when the letter leans */
      vec2 key = normalize(lampAt.xy);
      float u = dot(vec2(c * f.x - s * f.y, s * f.x + c * f.y), key) * 0.85 - s * key.x * 1.7 + dot(vec2(c * bump.x - s * bump.y, s * bump.x + c * bump.y), key) * 1.1 + (cloud.w - 0.5) * 0.35 - (pf.x - lampAt.x * 0.3) * key.x * -0.12;
      float box_ = smoothstep(-0.30, 0.75, u) * (1.0 - 0.6 * smoothstep(0.75, 1.5, u));
      col += vec3(0.93, 0.97, 1.0) * box_ * box_ * 0.050 * hollow * gloss * face;
      /* the band shines up at it */
      col += red * (own / (1.0 + 3.0 * own) * 1.4 + 0.012) * around.w * 0.45 * face;
    }
    if (face < 1.0) {
      vec2 way = b - f;
      float len = max(length(way), 1e-4), k = 0.0, best = d.x, was = 0.0;
      vec3 e = d;
      for (int j = 0; j < 12; j++) {
        if (e.x < 0.0 || k >= 1.0) break;
        was = k;
        float before = e.x;
        k = min(1.0, k + max(e.x * 0.98, len * 0.09) / len);
        e = feel(f + way * k, box, mid);
        if (e.x < 0.0) { k = mix(was, k, before / max(before - e.x, 1e-5)); best = -1.0; e = vec3(-1.0, feel(f + way * k, box, mid).yz); }
        else best = min(best, e.x);
      }
      vec2 q = e.yz / max(length(e.yz), 1e-4);
      float side = clamp(0.5 - best / (px + abs(dot(q, run))), 0.0, 1.0) * (1.0 - face);
      if (side > 0.0) {
        vec2 l = f + way * k;
        vec3 N = vec3(c * q.x - s * q.y, s * q.x + c * q.y, 0.0);
        vec4 t = textureLod(grit, vec2(dot(l, vec2(-q.y, q.x)), k * 0.16) * 1.35 + mid.w, lod);
        N = normalize(N + vec3((t.xy - 0.5) * 0.7 * grainAt, 0.10));
        /* a ledge inside a letter sees little of the sky */
        float clear_ = smoothstep(0.015, 0.17, feel(l + q * 0.19, box, mid).x) * (1.0 - 0.35 * k);
        /* less light the deeper in, and next to its neighbours */
        float shut = (1.0 - 0.55 * k) * (1.0 - 0.45 * around.z);
        col += (metal(N, vec3(mix(pf, pb, k), 0.0), own * (0.6 + 0.8 * t.z), gloss * (0.6 + 0.8 * t.z), clear_) * shut + red * (own * 2.0 + 0.03) * max(-N.y, 0.0) * around.w) * side;
        all += side;
      }
    }
    sum += vec4(col, all);
  }
  sum /= float(n);
  if (sum.w < 0.002) discard;
  vec3 c = toSrgb(sum.rgb / sum.w);
  o = vec4((c + dither(gl_FragCoord.xy)) * sum.w, sum.w);
}`;

/** The band, column by column: far edge, near edge, lower lip, and a margin for the soft ends of the exposure. */
export const sagBandVert = `#version 300 es
layout(location = 0) in vec4 seat;     // place in the picture, height of the far edge, of the near edge
layout(location = 1) in vec4 made;     // height of the lower lip, place along the rubber, strain, how far it travels while the shutter is open
layout(location = 2) in vec4 lies;     // place in the plane of the letters, slope, load
layout(location = 3) in float thin;    // how much of its width is left
uniform float wide;
out vec4 rim;
out vec4 own;
out vec4 on;
out float y;
void main() {
  y = seat.y; rim = vec4(seat.zw, made.x, made.w); own = vec4(made.yz, lies.zw); on = vec4(lies.xy, thin, 0.0);
  gl_Position = vec4(seat.x * 2.0 / wide, seat.y * 2.0, 0.0, 1.0);
}`;
export const sagBandShadeFrag = `#version 300 es
precision highp float;
in vec4 rim;
in vec4 own;
in vec4 on;
in float y;
uniform float soft;
out vec4 o;
void main() {
  float hi = max(rim.x, rim.y), lo = min(rim.x, rim.z);
  o = vec4(clamp((min(hi - y, soft * 0.5) + min(y - lo, soft * 0.5)) / soft, 0.0, 1.0) * (1.0 - 0.35 * own.y));
}`;
export const sagBandFrag = `#version 300 es
precision highp float;
in vec4 rim;
in vec4 own;
in vec4 on;
in float y;
uniform sampler2D grit, shade;
uniform vec3 red, lampAt;
uniform float pixel, wide, foot, only, glass, side;   // foot: half the letters against the whole band; only: 1 = the part in front of them
out vec4 o;
${glslKit}
float bell(float x) { return exp(-x * x); }
void main() {
  float top = rim.x, edge = rim.y, low = rim.z, steep = sqrt(1.0 + own.z * own.z);
  float m = max(rim.w, pixel * steep);
  float cover = clamp((min(top - y, m * 0.5) + min(y - low, m * 0.5)) / m, 0.0, 1.0);
  float deep = max(top - edge, 1e-4), v = clamp((y - edge) / deep, 0.0, 1.0);          // 0 at the near edge, 1 at the far one
  float gauge_ = max(edge - low, pixel);
  if (only > 0.5) cover *= clamp((0.5 - foot / on.z - v) * deep / (pixel * steep) + 0.5, 0.0, 1.0);
  if (cover < 0.002) discard;
  float strain = own.y, load = clamp(own.w * 9.0, 0.0, 1.0);
  /* fine lines along the rubber, that only show where it is drawn out */
  float a = textureLod(grit, vec2(own.x * 0.16, v * 0.42), 0.0).z, b = textureLod(grit, vec2(own.x * 0.05 + 0.3, v * 1.15 + 0.2), 0.0).z;
  float line = (a - 0.5) * 0.7 + (b - 0.5);
  vec2 q = vec2(on.x / wide, on.y) + 0.5;
  /* iron presses into it: the slope of the dent comes from what stands there */
  float reach = 0.016 / wide, here = textureLod(shade, q + vec2(0.0, 0.020), 0.0).z;
  float dent = textureLod(shade, q + vec2(reach, 0.016), 0.0).z - textureLod(shade, q + vec2(-reach, 0.016), 0.0).z;
  float mid_ = 1.0 - smoothstep(0.10, 0.52, abs(v - 0.5));
  /* the hem: rolled over at both edges, a little fatter than the sheet between them */
  float n1 = clamp((y - low) / (gauge_ * 1.75), 0.0, 1.0), n2 = clamp((top - y) / (gauge_ * 0.75), 0.0, 1.0);
  float hem = 1.0 - smoothstep(-0.7, 0.7, (y - low - gauge_ * 1.75) / (pixel * steep)), brim = 1.0 - smoothstep(-0.7, 0.7, (top - y - gauge_ * 0.75) / (pixel * steep));
  float ny = n1 * 1.9 - 0.92, by = 1.0 - n2 * 1.5;
  vec3 p = vec3(on.xy, (0.5 - v) * 0.3);
  vec3 sheet = normalize(vec3(-own.z - dent * 1.1 * mid_, 1.0, 0.34 * (0.5 - v) + 0.10));
  vec3 roll = normalize(vec3(-own.z * max(ny, 0.0), ny, sqrt(max(1.0 - ny * ny, 0.02)))), back_ = normalize(vec3(-own.z, sqrt(max(1.0 - by * by, 0.02)), -by * 0.9 + 0.1));
  vec3 N = normalize(mix(mix(sheet, back_, brim), roll, hem));
  vec3 L = normalize(lampAt - p);
  float nl = max(dot(N, L), 0.0);
  /* what stands on it keeps the light away: tight at the feet, long on the side away from the lamp */
  vec2 to = -normalize(lampAt.xy) * vec2(1.0 / wide, 0.6);
  float cast_ = max(textureLod(shade, q - to * 0.045 + vec2(0.0, 0.03), 0.0).z, textureLod(shade, q - to * 0.09 + vec2(0.0, 0.045), 0.0).z * 0.7);
  float shut = clamp(1.0 - 0.72 * here * (0.25 + 0.75 * mid_) * (1.0 - 0.6 * hem) - 0.42 * cast_ * smoothstep(0.15, 0.7, v), 0.0, 1.0);
  /* drawn out it is thin: more light in it, a paler red. Slack and under the feet it is deep. */
  vec3 own_ = mix(red * 0.90, red * 1.12 + vec3(0.0, 0.030, 0.004) * red.x, smoothstep(0.05, 0.95, strain));
  vec3 body = own_ * (0.46 + 0.86 * nl) * (0.30 + 0.70 * shut);
  body *= 1.0 + line * (0.05 + 0.55 * strain) * (1.0 - hem);
  /* where the roll meets the sheet there is a groove */
  float groove = bell((y - low - gauge_ * 1.95) / (gauge_ * 0.42 + pixel)) * (1.0 - hem);
  body *= 1.0 - 0.34 * groove;
  /* a long lamp above: its image lies where the band faces it, so it runs with every wave */
  vec3 V = normalize(vec3(side - on.x, 0.98 - on.y, 3.4)), R = reflect(-V, N);
  float hit = R.x / max(R.y, 0.12) - (lampAt.x - on.x) * 0.22;
  float lampImage = exp(-hit * hit * 38.0) * smoothstep(0.15, 0.6, R.y);
  float film = lampImage * (0.05 + 0.05 * strain) * (1.0 - 0.75 * mid_ * load) * (1.0 + 1.6 * line * strain);
  float bead = bell((n1 - 0.70) / 0.13) * hem * (0.10 + 0.55 * lampImage) + bell((n2 - 0.45) / 0.3) * brim * (0.05 + 0.25 * lampImage);
  body += vec3(1.0, 0.90, 0.86) * (film * (1.0 - hem) + bead * 0.75) * (0.25 + 0.75 * shut);
  /* light that has travelled through the rubber comes out below */
  body += red * 0.22 * hem * smoothstep(0.35, 0.0, n1);
  float solid = cover * (1.0 - glass * 0.07 * strain * (1.0 - hem) * (1.0 - brim) * (1.0 - only));
  o = vec4((toSrgb(body) + dither(gl_FragCoord.xy)) * solid, solid);
}`;

/** The light one: a hollow white ball. */
export const sagBallVert = `#version 300 es
layout(location = 0) in vec2 corner;
uniform vec4 rect;
uniform float wide;
out vec2 P;
void main() { P = mix(rect.xy, rect.zw, corner); gl_Position = vec4(P.x * 2.0 / wide, P.y * 2.0, 0.0, 1.0); }`;
export const sagBallFrag = `#version 300 es
precision highp float;
in vec2 P;
uniform vec4 ball;                     // place, radius, seam
uniform vec2 rush;                     // way it goes while the shutter is open
uniform vec3 light_, red, lampAt;
uniform float pixel, soft, flat_;
uniform sampler2D shade;
uniform float wide;
uniform int shots;
out vec4 o;
${glslKit}
void main() {
  vec4 sum = vec4(0.0);
  vec4 around = flat_ > 0.5 ? vec4(0.0) : textureLod(shade, vec2(P.x / wide, P.y) + 0.5, 0.0);
  int n = length(rush) > pixel ? shots : 1;
  float w = max(soft, pixel);
  for (int i = 0; i < 10; i++) {
    if (i >= n) break;
    vec2 d = P - ball.xy - rush * (n > 1 ? (float(i) + 0.5) / float(n) - 0.5 : 0.0);
    float r = length(d), c = clamp((ball.z - r) / (w + abs(dot(d / max(r, 1e-5), rush)) / float(n)) + 0.5, 0.0, 1.0);
    if (c <= 0.0) continue;
    vec2 u = d / ball.z;
    vec3 N = vec3(u, sqrt(max(1.0 - dot(u, u), 0.0)));
    float nl = dot(N, normalize(lampAt - vec3(P, 0.0)));
    float lit = smoothstep(-0.35, 0.98, nl);
    vec3 col = light_ * (0.10 + 0.92 * lit) + red * 0.42 * smoothstep(0.15, -0.95, N.y) * (0.35 + around.w);
    col += 0.25 * pow(max(dot(N, normalize(normalize(lampAt) + vec3(0.0, 0.1, 1.0))), 0.0), 60.0);
    sum += vec4(col, 1.0) * c;
  }
  sum /= float(n);
  if (flat_ > 0.5) { o = vec4(sum.w); return; }
  if (sum.w < 0.002) discard;
  o = vec4((toSrgb(sum.rgb / sum.w) + dither(gl_FragCoord.xy)) * sum.w, sum.w);
}`;
