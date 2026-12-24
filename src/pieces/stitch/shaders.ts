/** Light and thread. Shared by the deferred pass and the loose thread drawn on top of it. */
const stitchLight = `
uniform vec3 lamp;        // where the light hangs, world units
uniform vec3 lampCol, sky;
uniform float gloss, lampRef; // lampRef: distance at which the lamp has its nominal strength
uniform vec4 pane;        // window: direction across it, offset, how much of it there is
/* Late sun through a studio window: two panes and the bar between them, soft at the edges. */
float window(vec2 p, float unit) {
  float c = dot(p, pane.xy) / unit + pane.z + dot(p, vec2(-pane.y, pane.x)) / unit * 0.16;
  float w = smoothstep(-1.0, -0.86, c) * (1.0 - smoothstep(0.80, 1.04, c));
  w *= 1.0 - 0.9 * smoothstep(0.08, 0.035, abs(c - 0.02));
  return mix(1.0, w, pane.w);
}
/* Thread is a bundle of filaments: it is brightest where the light crosses it at a right angle. */
vec3 threadLight(vec3 own, vec3 N, vec3 T, vec3 V, vec3 L, float lit, float open) {
  vec3 H = normalize(L + V);
  float tl = dot(T, L), th = dot(T, H), nl = dot(N, L);
  float wrap = max((nl + 0.18) / 1.18, 0.0);
  float body = wrap * mix(1.0, sqrt(max(1.0 - tl * tl, 0.0)), 0.75);
  float s = sqrt(max(1.0 - th * th, 0.0));
  float tight = pow(s, 190.0) * 1.7, wide = pow(s, 26.0) * 0.42;
  float face = smoothstep(-0.05, 0.75, nl) * (0.35 + 0.65 * pow(max(dot(N, H), 0.0), 3.0));
  vec3 c = own * lampCol * body * lit * 0.62;
  c += (own * 0.7 + 0.16) * lampCol * (tight + wide) * face * lit * gloss;
  c += (own * (0.5 + 0.5 * N.z) + 0.035 * gloss * N.z) * sky * open;
  return c + own * own * lampCol * 0.07 * open;    // light that has been inside the thread comes out warmer
}
`;
const stitchNoise = `
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
/* Surface of a plied thread. q.x runs across (-1..1), q.y along in thread widths. Returns bump across, bump along, shade. */
const float TWIST = 6.4, PLIES = 2.0;
vec3 plied(vec2 q, float seed, float fine) {
  if (fine < 0.01) return vec3(0.0, 0.0, 1.0);     // too small to see: spend nothing
  float turn = asin(clamp(q.x, -0.999, 0.999)) / 6.2832;
  float ph = (turn + q.y / TWIST + seed) * PLIES;
  float c = fract(ph) * 2.0 - 1.0;
  float groove = 1.0 - 0.5 * fine * smoothstep(0.62, 1.0, abs(c));
  // Filaments: some fifteen across a ply, each with its own way of catching the light.
  float f = vnoise(vec2(ph * 15.0 + seed * 31.0, q.y * 0.34)) - 0.5;
  float f2 = vnoise(vec2(ph * 37.0, q.y * 0.7 + seed * 17.0)) - 0.5;
  return vec3((c * 0.42 + f * 0.75 + f2 * 0.55) * fine, (f2 * 0.24 - c * 0.12) * fine, groove * (1.0 + (f * 0.4 + f2 * 0.3) * fine));
}
`;

/** Every stitch is one instance; where it stands in its life follows from its number alone. */
export const stitchVert = `#version 300 es
layout(location = 0) in vec2 corner;   // along 0..1, across -1..1
layout(location = 1) in vec4 ends;
layout(location = 2) in vec4 bed;      // layers under start, middle, end; thread width
layout(location = 3) in vec4 tag;      // random, loft, holes at either end
uniform mat4 vp;
uniform float ages[12];                // stitch number the needle had reached, PAST[k] seconds ago
uniform float loosen[6];               // stitch number the pull will have reached, k steps ahead
out vec2 q;
out float warm, seed, high;
const float PAST[12] = float[12](0.0, 0.02, 0.04, 0.07, 0.1, 0.14, 0.19, 0.25, 0.32, 0.4, 0.5, 0.62);
out vec3 fwd, side;
float rise(float s, float len, float slack) {
  float d = min(s, 1.0 - s) * len / bed.w;
  float up = 1.0 - exp(-d * 1.9);
  float lay = mix(mix(bed.x, bed.y, smoothstep(0.1, 0.5, s)), bed.z, smoothstep(0.5, 0.9, s));
  float dome = 4.0 * s * (1.0 - s);
  float dig = tag.y > 0.5 || tag.y < 0.35 ? 0.42 : -0.3;   // joints inside a broad fill stay on the surface
  return bed.w * (up * (0.5 + min(lay, 5.0) * 0.5 + tag.x * 0.12) - (dig - min(lay, 2.0) * 0.5) * (1.0 - up)) + len * dome * (0.10 * tag.y + slack);
}
void main() {
  float id = float(gl_InstanceID);
  // Just sewn: still a loose loop, tightening. About to be pulled: lifting off.
  float age = 9.0;
  if (id >= ages[11]) for (int k = 0; k < 11; k++) if (ages[k] >= id && ages[k + 1] < id) { age = mix(PAST[k], PAST[k + 1], clamp((ages[k] - id) / max(ages[k] - ages[k + 1], 1e-4), 0.0, 1.0)); break; }
  float ahead = 9.0;
  if (id >= loosen[5]) for (int k = 0; k < 5; k++) if (loosen[k] >= id && loosen[k + 1] < id) { ahead = float(k) + clamp((loosen[k] - id) / max(loosen[k] - loosen[k + 1], 1e-4), 0.0, 1.0); break; }
  float slack = 0.09 * exp(-age * 22.0) * step(age, 8.9) + 0.5 * exp(-ahead * 1.1) * step(ahead, 5.1);
  // What moves is red, and stays warm for a moment.
  warm = max(1.0 - smoothstep(0.05, 0.52, age), (1.0 - smoothstep(1.0, 5.0, ahead)));
  vec2 a = ends.xy, b = ends.zw;
  float len = max(length(b - a), 1e-3);
  vec2 dir = (b - a) / len, nrm = vec2(-dir.y, dir.x);
  float s = corner.x;
  float bow = (tag.x - 0.5) * bed.w * 0.2 + slack * len * (fract(tag.x * 7.0) - 0.5) * 0.8;
  float arc = 4.0 * s * (1.0 - s);
  float z = rise(s, len, slack);
  float e = 0.02;
  float s0 = max(s - e, 0.0), s1 = min(s + e, 1.0);
  float slope = (rise(s1, len, slack) - rise(s0, len, slack)) / ((s1 - s0) * len);
  float veer = bow * 4.0 * (1.0 - 2.0 * s) / len;
  vec3 T = normalize(vec3(dir + nrm * veer, slope));
  side = vec3(-T.y, T.x, 0.0) / max(length(T.xy), 1e-3);
  fwd = T;
  float half_ = bed.w * 0.5 * (0.72 + 0.28 * smoothstep(0.0, 1.2, min(s, 1.0 - s) * len / bed.w));
  vec3 p = vec3(mix(a, b, s) + nrm * bow * arc, z);
  p += side * corner.y * half_;
  p.z -= abs(corner.y) * half_ * 0.85;
  q = vec2(corner.y, s * len / bed.w);
  seed = tag.x; high = p.z;
  gl_Position = vp * vec4(p, 1.0);
}`;

/** Writes what the light will need: normal, height, fibre direction, how lately it moved. */
export const stitchFrag = `#version 300 es
precision highp float;
in vec2 q;
in float warm, seed, high;
in vec3 fwd, side;
layout(location = 0) out vec4 g0;      // normal xy, height, coverage
layout(location = 1) out vec4 g1;      // fibre xy, how recently it moved, shade; on bare cloth: which way a hole pushes the yarns, pressed, needle hole
${stitchNoise}
void main() {
  if (high < -0.6) discard;
  float across = clamp(q.x, -1.0, 1.0);
  float px = fwidth(q.y) + fwidth(q.x) * 0.5;       // thread widths per pixel
  float fine = 1.0 - smoothstep(0.12, 0.42, px);
  vec3 T = normalize(fwd), S = normalize(side), U = cross(T, S);
  if (U.z < 0.0) U = -U;
  vec3 ply = plied(vec2(across, q.y), seed, fine);
  float bend = clamp(across * abs(across) * 0.78 + across * 0.1 + ply.x * 0.5, -0.95, 0.95); // floss lies flat, only its flanks turn away
  vec3 N = normalize(S * bend + U * sqrt(1.0 - bend * bend) + T * ply.y);
  float tw = 0.42 * (1.0 - 0.6 * across * across);
  vec3 F = normalize(T + S * tw * 0.62 * sqrt(1.0 - across * across));
  if (F.z < 0.0) F = -F;
  float crease = 1.0 - 0.42 * pow(abs(across), 4.0);
  g0 = vec4(N.xy, high, 1.0);
  g1 = vec4(F.xy, warm, ply.z * crease * (0.93 + 0.14 * fract(seed * 13.0)));
}`;

/** What sewing leaves in the cloth: here and there an opened hole, and a crease where the thread lay. */
export const stitchHoleVert = `#version 300 es
layout(location = 0) in vec3 corner;   // corner of a square, and which: 0 crease, 1 first hole, 2 second hole
layout(location = 1) in vec4 ends;
layout(location = 2) in vec4 bed;
layout(location = 3) in vec4 tag;
uniform mat4 vp;
uniform float left, weave;             // stitches from this number on have been pulled out; width of a yarn
out vec2 q;
out float kind, size, odd, loft;
const float SPREAD = 2.6;              // the yarns are disturbed this far out, in holes
void main() {
  q = corner.xy; kind = corner.z; size = 1.0; odd = tag.x; loft = tag.y;
  vec2 p;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  if (float(gl_InstanceID) < left) return;             // still sewn: the thread hides it
  if (kind < 0.5) {
    if (tag.y < 0.01) return;                          // running stitches lay under the satin and never touched the light
    vec2 dir = normalize(ends.zw - ends.xy + 1e-5);
    p = mix(ends.xy, ends.zw, corner.x * 0.5 + 0.5) + vec2(-dir.y, dir.x) * corner.y * bed.w * 0.62;
    size = length(ends.zw - ends.xy) / bed.w;
  } else {
    float r = kind < 1.5 ? tag.z : tag.w;
    if (r < 0.01) return;
    p = kind < 1.5 ? ends.xy : ends.zw;
    // A needle slips between the yarns: the hole opens at the nearest crossing.
    p = mix(p, floor(p / weave + 0.5) * weave, 0.8) + corner.xy * bed.w * r * SPREAD;
    odd = fract(tag.x * 17.0 + kind * 0.37);
  }
  gl_Position = vp * vec4(p, 0.0, 1.0);
}`;
export const stitchHoleFrag = `#version 300 es
precision highp float;
in vec2 q;
in float kind, size, odd, loft;
uniform float heal;
layout(location = 0) out vec4 g0;
layout(location = 1) out vec4 g1;
void main() {
  g0 = vec4(0.0);
  if (kind < 0.5) {
    // Pressed deepest under the crown of the satin, fading before the edge: a memory, not an outline.
    float in_ = (1.0 - abs(q.x)) * 0.5 * size;
    float deep = smoothstep(0.0, min(3.2, size * 0.4), in_) * (0.62 + 0.26 * odd) * smoothstep(0.1, 1.0, loft);
    g1 = vec4(0.0, 0.0, deep * (0.5 + 0.5 * sqrt(max(1.0 - q.y * q.y, 0.0))) * heal, 0.0);
    return;
  }
  float d = length(q) * 2.6, a = atan(q.y, q.x + 1e-5);
  if (d > 2.6) discard;
  // Never a drilled circle: longer one way, with a yarn or two hanging in.
  float edge = 1.0 + 0.24 * cos(2.0 * a + odd * 6.28) + 0.12 * sin(3.0 * a + odd * 40.0);
  float core = (1.0 - smoothstep(0.45, 1.1, d / edge)) * (0.62 + 0.38 * fract(odd * 9.0));
  float push = smoothstep(0.3, 0.9, d) * (1.0 - smoothstep(1.0, 2.6, d));
  vec2 away = q / max(length(q), 1e-3) * push;
  g1 = vec4((away * 0.5 + 0.5) * step(0.002, push) * step(0.05, heal), 0.0, core * heal);
}`;

/** Lights the G-buffer: thread where there is thread, canvas everywhere else. Few steps are enough: stills average eight jittered passes. */
export const stitchShade = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D g0, g1, canvas, drape, field, brush, shadows;
uniform vec2 res, jitter, stage;
uniform mat4 vp;
uniform vec3 eye, camR, camU, camF;
uniform float fov, thread, head, sewn, total, clear, press, weave, pucker, unit, touched;
uniform float steps;                   // samples towards the light, two more than around the pixel
uniform vec3 cloth, poke, root;        // poke: where the needle goes through, and how hard; root: where the working thread comes out
uniform vec3 yarn, live;               // thread at rest, thread that moves
${stitchNoise}${stitchLight}
void main() {
  vec4 a = texture(g0, uv), b = texture(g1, uv);
  vec2 s = (gl_FragCoord.xy + jitter) / res * 2.0 - 1.0;
  s.x *= res.x / res.y;
  vec3 rd = normalize(camF + (camR * s.x + camU * s.y) * fov);
  bool isThread = a.w > 0.5;
  float z = isThread ? a.z : 0.0;
  vec3 P = eye + rd * ((z - eye.z) / rd.z);
  vec3 V = -rd;
  vec3 toL = lamp - P;
  float far = length(toL);
  vec3 L = toL / far;

  // How far the word has been sewn at this spot, and what is still there.
  vec4 f = texture(field, P.xy / stage + 0.5);
  float was = smoothstep(f.g * total - total * 0.012 - 2.0, f.g * total + total * 0.012 + 2.0, head);
  float now = smoothstep(f.g * total - total * 0.012 - 2.0, f.g * total + total * 0.012 + 2.0, sewn);
  float held = max(now, was * press * 0.55);   // without the thread the cloth relaxes, but not all the way

  // Canvas gives way under the needle.
  vec2 dp = P.xy - poke.xy;
  float rr = thread * (3.4 + 2.4 * step(poke.z, 0.0));
  float dent = exp(-dot(dp, dp) / (rr * rr)) * poke.z;
  vec2 tiltP = -dp / rr * dent * 3.4;

  // Shadows thrown by stitches on stitches and on the cloth: walk towards the light over the height map.
  float h1 = h21(gl_FragCoord.xy + jitter * 91.0);
  float block = 0.0, occ = 0.0, contact = 0.0;
  vec2 run = L.xy / max(L.z, 0.12);
  float reach = thread * 3.4, walk = isThread ? steps - 1.0 : steps;   // black thread hides a coarser shadow
  bool near = isThread || min(f.a, texture(field, (P.xy + run * reach * 0.8) / stage + 0.5).a) * total <= sewn;
  if (near) for (int i = 0; i < 12; i++) {
    if (float(i) >= walk) break;
    float k = (float(i) + h1) / walk;
    float up = reach * k * k + thread * (isThread ? 0.3 : 0.05);
    vec4 c = vp * vec4(P.xy + run * up, z + up, 1.0);
    vec4 g = textureLod(g0, c.xy / c.w * 0.5 + 0.5, 0.0);
    float hit = g.w * smoothstep(0.0, thread * (0.22 + (isThread ? 0.5 : 1.3) * k), g.z - z - up);
    block = max(block, hit);
    contact = max(contact, hit * (1.0 - k * k));       // close to what throws it, a shadow is cut off from the sky as well
  }
  float lit = 1.0 - block * (isThread ? 0.72 : 0.94);
  float loose = texture(shadows, uv).r;
  lit *= 1.0 - clamp(loose, 0.0, 1.0) * 0.86;
  lit *= window(P.xy, unit);
  // Light that never reaches down between threads.
  float pxt = thread / (length(eye - P) * fov) * 0.5;
  vec2 pxw = vec2(res.y / res.x, 1.0) * pxt;
  float around = steps - 2.0;
  if (near) for (int i = 0; i < 10; i++) {
    if (float(i) >= around) break;
    float an = (float(i) + h1) * 6.2832 / around;
    vec4 g = textureLod(g0, uv + vec2(cos(an), sin(an)) * pxw * (i % 2 == 0 ? 1.1 : 2.4), 0.0);
    occ += g.w * clamp((g.z - z) / thread * 1.3, 0.0, 1.0);
  }
  float open = (1.0 - occ / around * 0.85) * (1.0 - contact * (isThread ? 0.0 : 0.82));
  float fall = min(pow(lampRef / far, 1.5), 1.65);
  vec2 br = touched > 0.5 ? texture(brush, P.xy / stage + 0.5).rg * 2.0 - 1.0 : vec2(0.0);
  vec3 col;
  float alpha = 1.0;
  if (isThread) {
    vec3 N = vec3(a.xy, sqrt(max(1.0 - dot(a.xy, a.xy), 0.0)));
    vec3 T = vec3(b.xy, sqrt(max(1.0 - dot(b.xy, b.xy), 0.0)));
    N = normalize(N + vec3(tiltP, 0.0));
    T = normalize(T + vec3(br * 0.45, 0.0));       // brushed satin leans, and the sheen moves with it
    float hot = clamp(b.z, 0.0, 1.0);
    col = threadLight(mix(yarn, live, hot) * b.w, N, T, V, L, lit * fall, open * mix(0.55, 1.0, b.w));
  } else {
    vec2 w = (P.xy + dp * dent * 0.32) / weave;    // in yarns of the cloth, drawn towards the needle
    vec4 fold = texture(drape, w / 210.0);         // height, unevenness, slope both ways
    vec2 tilt = (fold.ba - 0.5) * 0.55;
    // The cloth is drawn in around dense sewing: its yarns bend towards the edge, and small tucks run away from it.
    if (held > 0.01) {
      vec2 slope = f.rb;
      float edge = 1.0 - exp(-length(slope) * 2.6);
      if (edge > 0.02) {
        vec2 dirE = slope / max(length(slope), 1e-4), side = vec2(-dirE.y, dirE.x);
        vec2 at = P.xy / thread * 0.17;
        float t0 = vnoise(at), t1 = vnoise(at + side * 0.3);
        tilt += (dirE * 0.16 + side * (t0 - t1) * 1.5) * edge * held * pucker;
        w -= dirE * (0.35 + t0 * 0.9) * edge * held * pucker;
      }
    }
    w -= br * 1.8;
    float px = max(length(dFdx(w)), length(dFdy(w)));   // yarns per pixel
    float dirt = b.z * press, hole = b.w;
    // Yarns shoved aside by the needle: crowded into a lip around the hole, and the lip catches the light.
    if (b.x > 0.0) { vec2 shove = (b.xy * 2.0 - 1.0) * press; w -= shove * 0.55; tilt -= shove * 0.5; }
    vec4 t = texture(canvas, w / 48.0, -0.6);
    vec2 g = (t.ba * 2.0 - 1.0) * 2.4;
    float hgt = t.r, tone = t.g;
    // Close up, the yarns come apart into spun fibres.
    float micro = 1.0 - smoothstep(0.025, 0.07, px);
    if (micro > 0.01) {
      vec2 cell = floor(w);
      bool upright = mod(cell.x + cell.y, 2.0) < 0.5;
      vec2 y = upright ? w : vec2(w.y, -w.x);         // across, along
      float strand = y.x * 11.0 + y.y * 2.6 + h21(vec2(floor(y.x), upright ? 1.0 : 2.0)) * 40.0;
      float n0 = vnoise(vec2(strand, y.y * 0.9)), n1 = vnoise(vec2(strand + 0.45, y.y * 0.9));
      float n2 = vnoise(vec2(strand * 2.3 + y.y * 1.7, y.y * 2.0 + 9.0));
      vec2 fib = vec2(n0 - n1, (n0 - n1) * 0.24) * 1.7;
      g += (upright ? fib : vec2(-fib.y, fib.x)) * micro;
      tone += (n0 * 0.6 + n2 * 0.4 - 0.5) * 0.55 * micro;
    }
    // Uneven spinning: long thick and thin places that run along single yarns and never repeat with the tile.
    float slub = (h21(vec2(floor(w.x), floor(w.y / 37.0))) - 0.5) + (h21(vec2(floor(w.y) + 0.5, floor(w.x / 41.0))) - 0.5);
    tone += slub * 0.16 * (1.0 - smoothstep(0.25, 0.6, px));
    float crease = 0.0;
    if (dirt > 0.02) {
      vec2 to = normalize(vec2(dot(vec3(L.xy, 0.0), camR), dot(vec3(L.xy, 0.0), camU)) + 1e-5) * pxw;
      crease = texture(g1, uv + to * 0.8).b * press - texture(g1, uv - to * 0.8).b * press;
      g *= 1.0 - 0.5 * dirt;                         // yarns pressed flat where thread lay
    }
    vec3 N = normalize(vec3(-g + tilt + tiltP + br * 0.25, 1.0));
    vec3 own = cloth * (0.80 + 0.40 * tone) * mix(0.5, 1.02, smoothstep(0.10, 0.70, hgt)) * (1.0 + (fold.g - 0.5) * 0.10);
    own *= 1.0 - 0.10 * dirt;
    float nl = dot(N, L), up = max(L.z, 0.12);
    float diff = max((nl + 0.10) / (up + 0.10), 0.0);  // the lamp is metered on flat cloth, whatever its angle
    diff = diff * (1.0 + 0.10) / (1.0 + diff * 0.10);
    diff += crease * 0.5;
    col = own * lampCol * 0.30 * max(diff, 0.0) * lit * fall;
    col += own * sky * open * (0.75 + 0.35 * hgt + 0.25 * N.y);
    // At the bottom of the dimple the needle has parted the yarns.
    float near_ = length(dp) / thread;
    col *= 1.0 - max(dent, 0.0) * (0.42 + 0.5 * (1.0 - smoothstep(0.8, 2.4, near_)));
    col *= 1.0 - root.z * 0.78 * (1.0 - smoothstep(0.6, 2.1, length((P.xy - root.xy) * vec2(1.0, 1.25)) / thread));
    col *= 1.0 - 0.86 * hole;
    if (clear > 0.5) { alpha = clamp((1.0 - lit) * 0.42 + (1.0 - open) * 0.3 + hole * 0.5, 0.0, 1.0); col = vec3(0.0); }
  }
  o = vec4(max(col, 0.0), alpha);
}`;

/** Depth of field. The cloth is a plane, so its blur follows from geometry and needs no depth buffer. */
const stitchFocus = `
uniform vec2 res;
uniform vec3 eye, camR, camU, camF;
uniform float fov, focus, aperture, turn;
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float blurAt(vec2 at) {
  vec2 s = at * 2.0 - 1.0; s.x *= res.x / res.y;
  vec3 rd = camF + (camR * s.x + camU * s.y) * fov;
  float d = -eye.z / min(rd.z, -0.05);
  return min(aperture * abs(d - focus) / d, res.y * 0.045);
}
/* A disc of samples. r is the blur in pixels of the full picture. */
vec4 disc(sampler2D src, vec2 at, float r, int n) {
  vec4 sum = texture(src, at);
  float w = 1.0, a = h21(gl_FragCoord.xy) * 6.28 + turn;
  for (int i = 1; i <= n; i++) {
    float k = sqrt(float(i) / float(n));
    a += 2.39996;
    vec4 q = texture(src, at + vec2(cos(a), sin(a)) * k * r / res);
    float g = 1.0 + 1.6 * smoothstep(0.55, 1.4, max(q.r, q.g));   // bright points hold their disc
    sum += q * g; w += g;
  }
  return sum / w;
}
`;
/** While playing, the soft parts of the picture are blurred at half size. */
export const stitchSoft = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D src;
${stitchFocus}
void main() {
  float r = blurAt(uv);
  o = r > 0.7 ? disc(src, uv, r, 9) : texture(src, uv);
}`;
export const stitchLens = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 o;
uniform sampler2D src, soft, over;    // the lit cloth; the same, blurred; needle and loose thread, already soft
uniform float vignette, clear, quick;
${stitchFocus}
void main() {
  float r = blurAt(uv);
  vec4 c = texture(src, uv);
  if (quick > 0.5) c = mix(c, texture(soft, uv), smoothstep(0.7, 1.9, r));
  else if (r > 0.6) c = disc(src, uv, r, 18);
  vec2 v = (uv - 0.5) * vec2(res.x / max(res.x, res.y), res.y / max(res.x, res.y)) * 2.0;
  c.rgb *= 1.0 - vignette * smoothstep(0.25, 1.35, length(v)) * (1.0 - clear);
  vec4 t = texture(over, uv);
  if (t.a > 1.0) t /= t.a;
  c = c * (1.0 - t.a) + t;
  // A soft shoulder keeps the colour in bright thread.
  float top = max(max(c.r, c.g), c.b);
  c.rgb *= (1.0 + top * 0.10) / (1.0 + top * 0.28);
  o = c;
}`;

/** Needle and loose thread: ribbons that always face the lens. */
export const stitchRibbonVert = `#version 300 es
layout(location = 0) in vec2 corner;   // points along, side -1/1
layout(location = 1) in float copy;    // which moment inside this exposure
uniform sampler2D ropes;               // a row per copy: position and length so far; deep rows on: weight, total length
uniform float first, deep, steel, thread;
uniform vec4 tips[8];                  // the needle needs no rope: point and weight are enough
uniform vec3 axis;
uniform float reach;                   // needle length
uniform vec2 cutEnds;                  // is this end of the thread free?
uniform mat4 vp;
uniform vec3 eye, camF, lamp;
uniform float focus, aperture, resY, fov, shadow, smear;
out vec2 q;
out vec3 P, T, S;
out float part, soft, weight, fray;
const vec2 shape[12] = vec2[12](vec2(0.0, 0.0), vec2(0.02, 0.045), vec2(0.06, 0.12), vec2(0.115, 0.215), vec2(0.17, 0.32), vec2(0.21, 0.43), vec2(0.25, 0.46), vec2(0.3, 0.42), vec2(0.42, 0.44), vec2(0.7, 0.5), vec2(0.78, 0.86), vec2(1.0, 0.86));   // a long point, the eye, the blade, the shank
void main() {
  vec3 p;
  float r = thread * 0.66, run;                  // under tension nothing hides it: drawn a little heavier than when sewn
  fray = 99.0;
  if (steel > 0.5) {
    vec2 s = shape[int(corner.x)];
    p = tips[int(copy)].xyz + axis * reach * s.x;
    T = axis; r = s.y * thread * 2.1; part = s.x; weight = tips[int(copy)].w; run = s.x * reach;
  } else {
    // Catmull-Rom through the simulated points, so a coarse rope draws as a smooth thread.
    int n = textureSize(ropes, 0).x, row = int(first + copy), i = min(int(corner.x), n - 2);
    float u = corner.x - float(i);
    vec4 A = texelFetch(ropes, ivec2(max(i - 1, 0), row), 0), B = texelFetch(ropes, ivec2(i, row), 0), C = texelFetch(ropes, ivec2(i + 1, row), 0), D = texelFetch(ropes, ivec2(min(i + 2, n - 1), row), 0);
    vec3 k1 = C.xyz - A.xyz, k2 = 2.0 * A.xyz - 5.0 * B.xyz + 4.0 * C.xyz - D.xyz, k3 = 3.0 * (B.xyz - C.xyz) + D.xyz - A.xyz;
    p = B.xyz + 0.5 * u * (k1 + u * (k2 + u * k3));
    T = normalize(k1 + u * (2.0 * k2 + 3.0 * u * k3) + vec3(0.0, 0.0, 1e-5));
    vec4 more = texelFetch(ropes, ivec2(i, row + int(deep)), 0);
    run = mix(B.w, C.w, u);
    part = corner.x / float(n - 1); weight = more.x;
    // A cut end comes untwisted: it opens into its fibres.
    fray = min(cutEnds.x > 0.5 ? run : 1e4, cutEnds.y > 0.5 ? more.y - run : 1e4) / thread;
    r *= 1.0 + 0.7 * (1.0 - smoothstep(0.0, 8.0, fray)) - 0.22 * (1.0 - smoothstep(6.0, 26.0, fray));
  }
  P = p;
  float depth = max(dot(p - eye, camF), 1.0);
  float unit = depth * fov * 2.0 / resY;                              // world units per pixel here
  if (shadow > 0.5) {
    vec3 g = p + (p - lamp) * max(p.z, 0.0) / max(lamp.z - p.z, 1.0);
    vec3 g2 = p + T; g2 += (g2 - lamp) * max(g2.z, 0.0) / max(lamp.z - g2.z, 1.0);
    vec2 d = normalize(g2.xy - g.xy + 1e-5);
    S = vec3(-d.y, d.x, 0.0);
    float blur = r * 0.35 + max(p.z, 0.0) * 0.10;                     // the lamp is not a point
    soft = blur / (r + blur);
    weight *= min(1.0, r / (r * 0.35 + blur) * 1.1);
    r += blur;
    p = vec3(g.xy, 0.0);
  } else {
    S = normalize(cross(T, normalize(eye - p)));
    float coc = aperture * abs(depth - focus) / depth * unit + smear;
    float edge = coc + unit * 0.75;
    soft = min(edge / (r + edge * 0.5), 1.0);
    weight *= min(1.0, 2.0 * r / (r + edge * 0.5));                  // a soft edge takes nothing from the core until the core is gone
    r += edge * 0.5;
  }
  q = vec2(corner.y, run / thread);
  gl_Position = vp * vec4(p + S * corner.y * r, 1.0);
}`;
export const stitchRibbonFrag = `#version 300 es
precision highp float;
in vec2 q;
in vec3 P, T, S;
in float part, soft, weight, fray;
out vec4 o;
uniform vec3 eye, live;
uniform float thread, steel, shadow, unit, smear;
${stitchNoise}${stitchLight}
void main() {
  // Both are round: the cloth cuts them along a curve, not a straight line.
  if (P.z + thread * (steel > 0.5 ? 1.05 : 0.6) * sqrt(max(1.0 - q.x * q.x, 0.0)) * 0.8 < 0.0) discard;
  float e = 1.0 - smoothstep(1.0 - soft * 1.0, 1.0, abs(q.x));
  float w = e * weight, open = 1.0 - smoothstep(0.0, 8.0, fray);
  if (open > 0.0) {
    float hair = 0.0;
    for (int i = 0; i < 6; i++) {
      float k = float(i), at = (k - 2.5) * 0.36 + sin(fray * 0.7 + k * 2.4) * 0.09, end = fract(k * 0.618 + 0.2) * 3.4;
      float thick = mix(0.34, 0.075, open) + soft * 0.25;
      hair = max(hair, (1.0 - smoothstep(thick * 0.55, thick, abs(q.x - at))) * smoothstep(end, end + 1.2, fray) * 0.2 / max(0.2, soft * 0.3));
    }
    w *= mix(1.0, hair, smoothstep(0.0, 0.35, open));
  }
  if (shadow > 0.5) { o = vec4(w); return; }
  float x = clamp(q.x, -0.98, 0.98);
  vec3 V = normalize(eye - P), t = normalize(T), s = normalize(S), U = normalize(cross(s, t));
  if (dot(U, V) < 0.0) U = -U;
  vec3 L = normalize(lamp - P);
  float fall = min(pow(lampRef / length(lamp - P), 1.5), 1.65);
  vec3 col;
  if (steel > 0.5) {
    // Polished steel mirrors a dark studio: the tall window in one clean line, a little pale cloth on the far side.
    vec3 N = normalize(s * x + U * sqrt(1.0 - x * x));
    float turn = dot(normalize(reflect(-V, N).xy + 1e-4), normalize(L.xy));
    vec3 room = vec3(0.016) + vec3(2.1) * smoothstep(0.80, 0.87, turn) + vec3(0.15, 0.147, 0.142) * smoothstep(-0.35, -0.95, turn);
    room *= 0.9 + 0.1 * vnoise(vec2(q.x * 9.0, part * 3.0));
    float groove = smoothstep(0.34, 0.12, abs(x + 0.05)) * smoothstep(0.27, 0.33, part) * (1.0 - smoothstep(0.7, 0.76, part));
    // The eye: a slot with polished lips, dark inside, and the thread running through it.
    float slot = length(vec2(x * 1.75, (part - 0.232) / 0.036));
    float lip = smoothstep(1.35, 1.1, slot) * smoothstep(0.85, 1.0, slot), eyeHole = 1.0 - smoothstep(0.85, 1.0, slot);
    float strand = 1.0 - smoothstep(0.7, 1.1, abs((part - 0.226) / 0.024 + x * 0.5));
    float clearly = 1.0 - smoothstep(0.12, 0.6, smear / thread);   // details drown before the shape does
    lip *= clearly; eyeHole *= clearly;
    col = room * (1.0 - 0.45 * groove) + vec3(0.42) * lip;
    col = mix(col, mix(vec3(0.012), live * lampCol * (0.30 - 0.22 * x), strand), eyeHole);
  } else {
    float px = fwidth(q.y) + fwidth(q.x) * 0.5;
    float fine = 1.0 - smoothstep(0.12, 0.42, px);
    vec3 ply = plied(vec2(x, q.y), 0.3, fine);
    float bend = clamp(x * 0.94 + ply.x * 0.6, -0.97, 0.97);
    vec3 N = normalize(s * bend + U * sqrt(1.0 - bend * bend) + t * ply.y);
    vec3 F = normalize(t + s * 0.25 * sqrt(1.0 - x * x));
    col = threadLight(live * ply.z * (1.0 - 0.45 * pow(abs(x), 3.0)), N, F, V, L, fall * mix(1.0, window(P.xy, unit), 0.8), 1.0);
  }
  // Where it goes into the cloth, the walls of the hole keep the light off it.
  col *= mix(0.16, 1.0, smoothstep(-0.2, 1.9, P.z / thread));
  o = vec4(max(col, 0.0) * w, w);
}`;
