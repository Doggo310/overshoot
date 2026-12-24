import { glslKit } from '../../core';
import { GRAIN_SPAN } from './metal';

/**
 * One flat plate, seen through a real camera, lit by boxes of light in a dark room.
 *
 * A groove is a cylinder: it spreads a reflection across itself and hardly along itself. For GGX the slopes across
 * the groove follow t / sqrt(1 + t^2) once summed, so how much of a rectangular lamp a groove shows is an exact,
 * closed expression. No samples, no noise.
 */
export const grainFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 o;

uniform vec3 eye, eyeB;            // camera when the shutter is half open, and half an exposure later
uniform mat3 axes, axesB;
uniform vec2 lens;
uniform vec4 focus;                // distance in focus, blur per unit of defocus, pixel at that distance, exposure
uniform vec2 plate;                // half extents
uniform float thick;
uniform vec3 hub;
uniform vec2 turn;                 // centre of the arcs in the letters
uniform vec2 dir;                  // straight grain
uniform sampler2D letters;
uniform vec4 field;
uniform sampler2D scratches;
uniform vec4 cut;                  // depth of the scratches, scale, spread across, spread along
uniform vec4 wave;                 // waviness, and three phases
uniform vec4 lamp;                 // centre, half size (across the way it came, along it)
uniform vec4 lampB;                // axis, distance travelled during the exposure (in its own axes)
uniform vec4 strip;                // the dim end of the studio: centre, reach
uniform vec4 power;                // lamp, strip, room, how evenly the lamp is lit (straight overhead: 1)
uniform vec3 bar;                  // the tube in the overhead box: a place on its line, width
uniform float high;                // how far up the lamps hang
uniform vec3 metal, base, tint;
uniform float solid;
uniform vec4 tool;                 // orbit radius, angle, radius of the cutter, arc travelled during the exposure
uniform vec4 pass;                 // turned so far (radians), first radius, feed per turn, first angle
uniform vec3 body;                 // height of the cutter, how far it floats above the plate, presence
uniform sampler2D strokes;
uniform float brushed;
${glslKit}
const float TAU = 6.2831853;
const float PERIOD = 0.42;         // the scratches repeat after this much plate

/** What the film makes of it. Done before edges are blended, or a bright edge would keep its steps. */
vec3 expose(vec3 c) { return vec3(1.0) - exp(-c * focus.w); }

float cdf(float x) { return 0.5 + 0.5 * x / sqrt(1.0 + x * x); }

/** Share of a lamp seen by facets whose reflections run along the line q + s * d, with a spread w around it. */
float seen(vec2 q, vec2 d, vec2 w2, vec2 size) {
  vec2 sd = sqrt(d * d + w2);
  vec2 sg = vec2(d.x < 0.0 ? -1.0 : 1.0, d.y < 0.0 ? -1.0 : 1.0);
  vec2 hi = (size - sg * q) / sd, lo = (-size - sg * q) / sd;
  vec2 U = vec2(cdf(hi.x), cdf(hi.y)), L = vec2(cdf(lo.x), cdf(lo.y));
  vec2 P = U - L;
  float line = max(min(U.x, U.y) - max(L.x, L.y), 0.0);
  float one = (d.x * d.x * d.y * d.y) / (sd.x * sd.x * sd.y * sd.y);   // 1 when both limits belong to the same line
  return mix(P.x * P.y, line, one);
}

/** Straight overhead the box is a whole ceiling, and lights both grains alike. All there is to see is the tube inside it, passing. */
float tube(vec2 q) {
  float d = dot(q - bar.xy, vec2(0.94, 0.34)) / bar.z;
  return 0.30 + 1.15 * exp(-d * d);
}
vec2 ripple(vec2 p) {
  vec3 c = cos(vec3(2.67, -1.97, 1.34) * p.x + vec3(1.58, 4.28, -7.74) * p.y + wave.yzw);
  return wave.x * vec2(dot(c, vec3(0.86, -0.34, 0.08)), dot(c, vec3(0.51, 0.73, -0.44)));
}

/**
 * Light leaving the plate towards the camera, for a grain that runs along t.
 * across: the coordinate counted across the scratches; run: along them, 0..1 per tile.
 */
vec3 turnedLight(vec2 q0, vec2 T, vec2 t, float across, float run, float foot, float feed) {
  vec2 b = vec2(-t.y, t.x);
  float scale = PERIOD * cut.y;
  float lod = log2(max(foot * ${'2048.0'} / scale, 1.0));
  vec2 g = textureLod(scratches, vec2(run, across / scale), lod).xy;
  vec2 g2 = textureLod(scratches, vec2(run * 5.0 + 0.37, across * 6.3 / scale), lod + 2.66).xy;   // finer still, for the close-up
  float m = (g.x * 2.0 - 1.004) * ${GRAIN_SPAN}.0, m2 = (g2.x * 2.0 - 1.004) * ${GRAIN_SPAN}.0;
  float lost = max(g.y * ${GRAIN_SPAN * GRAIN_SPAN}.0 - m * m, 0.0) + 0.3 * max(g2.y * ${GRAIN_SPAN * GRAIN_SPAN}.0 - m2 * m2, 0.0);
  // The feed of the lathe: a regular ridge, finer than anything seen from afar.
  float ridge = 0.0;
  if (feed >= 0.0) {
    float pitch = 0.0052 * cut.y, f = foot * 2.4 / pitch, keep = 0.0;
    if (f < 2.6) {
      keep = exp(-f * f);
      ridge = 0.8 * keep * sin(TAU * (across / pitch - feed));
    }
    lost += 0.32 * (1.0 - keep * keep);
  }
  float s = cut.x * (m + 0.55 * m2 + ridge);
  float wide = sqrt(cut.z * cut.z + cut.x * cut.x * lost);
  vec2 lift = b * s;
  float k = -2.0 * high;
  vec2 q = q0 + k * (lift + T * dot(lift, T));
  vec2 d = k * wide * (b + T * dot(b, T));
  float w = 2.0 * high * cut.w;
  vec2 X = lampB.xy, Y = vec2(-X.y, X.x);
  vec2 r = q - lamp.xy;
  float P = seen(vec2(dot(r, X), dot(r, Y)), vec2(dot(d, X), dot(d, Y)), w * w + lampB.zw * lampB.zw, lamp.zw);
  float off = (r.x * d.y - r.y * d.x) / max(length(d), 1e-4);         // how far from its middle the streak crosses the lamp
  P *= mix(mix(1.0, 0.5, smoothstep(0.1, 1.6, abs(off))), tube(q0), power.w); // a soft box is brightest there
  vec2 r2 = (q0 - strip.xy) / strip.zw;
  float S = (0.35 + 0.3 * clamp(s * 3.0, -1.0, 1.0)) / (1.0 + dot(r2, r2));                              // the dim end of the studio
  float shade = 1.0 - 0.1 * (1.0 - 0.86 * power.w) * clamp(abs(s) / max(cut.x, 0.02), 0.0, 1.5);
  vec3 c = metal * (P * power.x + S * power.y + power.z) * shade;
  if (body.z > 0.0) {
    // The cutter stands on the metal and is mirrored in it, drawn out across the grain like everything else.
    float near = body.y + body.x * 0.5;
    vec2 at = hub.xy + tool.x * vec2(cos(tool.y), sin(tool.y));
    vec2 k2 = -2.0 * near * (lift + T * dot(lift, T));
    vec2 e = (q0 + T * high) - T * near + k2 - at;
    vec2 d2 = d * near / high;
    float smear = tool.x * tool.w * 0.3;
    vec2 way = vec2(-sin(tool.y), cos(tool.y));
    float M = seen(e, d2, vec2(0.22 * tool.z * tool.z) + way * way * smear * smear, vec2(tool.z * 0.8)) * body.z * smoothstep(0.35, 0.0, tool.w * 0.12);
    c = mix(c, tint * (0.05 + 0.35 * power.z + 0.9 * min(P, 0.5)), clamp(M * 1.4, 0.0, 0.92));
  }
  return expose(c);
}

float letterDistance(vec2 p) {
  vec2 q = (p - field.xy) / field.zw;
  vec2 far = abs(q - 0.5) - 0.5;
  if (max(far.x, far.y) > 0.0) return length(max(far, 0.0) * field.zw) + 0.02;
  return textureLod(letters, vec2(q.x, 1.0 - q.y), 0.0).r;
}
float hubDistance(vec2 p) { return length(p - hub.xy) - hub.z; }

/** Has the cutter been here? Negative where it has. The front is a spiral, blurred along the orbit by the shutter. */
float fresh(vec2 p, out float front) {
  vec2 v = p - hub.xy + vec2(1e-7);
  float r = length(v);
  float back = pass.x - (atan(v.y, v.x) - pass.w);
  back -= floor(back / TAU) * TAU;                          // radians since the last time it came by
  float turns = (pass.x - back) / TAU;
  float outer = pass.y + pass.z * turns + tool.z;
  front = clamp(back / max(tool.w, 0.02), 0.0, 1.0);
  return r - mix(max(outer - pass.z, pass.y), outer, front);
}
float boxDistance(vec2 p, vec2 size, float r) {
  vec2 q = abs(p) - size + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

/** Share of the exposure during which a disc of radius a, orbiting the hub at R, covers this point. */
float orbit(vec2 p, float R, float a, float px) {
  vec2 v = p - hub.xy + vec2(1e-7);
  float r = max(length(v), 1e-4);
  float th = atan(v.y, v.x) - tool.y;
  th -= floor(th / TAU + 0.5) * TAU;
  float arc = tool.w * 0.5;
  vec2 c = vec2(cos(tool.y), sin(tool.y));
  float still = clamp(0.5 - (length(v - c * R) - a) / px, 0.0, 1.0);
  if (arc * r < px) return still;
  // How far round the disc reaches at this radius.
  float cosine = (r * r + R * R - a * a) / (2.0 * r * R);
  float reach = acos(clamp(cosine, -1.0, 1.0)) * smoothstep(1.0 + 0.5 * px, 1.0 - 0.5 * px, cosine);
  float lap = min(th + reach, arc) - max(th - reach, -arc);
  float soft = px / r;
  return clamp((lap + soft * 0.5) / (2.0 * arc + soft), 0.0, 1.0) * smoothstep(0.0, soft, reach);
}

void main() {
  vec2 s = (uv * 2.0 - 1.0) * lens;
  vec3 ray = axes * vec3(s, 1.0), rayB = axesB * vec3(s, 1.0);
  ray.z = min(ray.z, -0.02);
  rayB.z = min(rayB.z, -0.02);
  vec2 slope = ray.xy / ray.z;
  vec2 p = eye.xy - slope * eye.z;
  vec2 moved = (eyeB.xy - rayB.xy / rayB.z * eyeB.z - p) * 2.0;    // over the whole exposure
  vec2 px = dFdx(p), py = dFdy(p);
  float pix = max(sqrt(abs(px.x * py.y - px.y * py.x)), 1e-6);
  vec2 T = slope;                                                   // lean of the view, per unit of height
  vec2 q0 = p - T * high;
  float depth = dot(vec3(p, 0.0) - eye, vec3(axes[2]));
  float blur = focus.y * abs(depth / focus.x - 1.0);                // circle of confusion on the plate

  /* what lies beside the plate */
  float gone = boxDistance(p, plate, 0.018);
  vec3 under = vec3(0.0);
  float alpha = 1.0;
  float rim = clamp(0.5 - gone / (pix + blur), 0.0, 1.0);
  if (rim < 1.0) {
    vec2 g = p - slope * thick;                                     // where the ray meets the table
    float out2 = boxDistance(g, plate, 0.018);
    // Contact shadow, and the soft one the lamp throws the other way.
    vec2 toLamp = lamp.xy / high;
    float thrown = boxDistance(g + toLamp * thick, plate, 0.018);
    float shade = (1.0 - 0.94 * exp(-max(out2, 0.0) / (thick * 0.55))) * mix(0.35, 1.0, smoothstep(-0.2 * thick, 1.6 * thick, thrown));
    vec2 to = g - lamp.xy * 0.45;
    float falloff = 1.0 / (1.0 + dot(to, to) * 0.35);
    vec2 glint = g - slope * high - lamp.xy;
    float sheen = 1.0 / (1.0 + dot(glint, glint) * 1.1);
    under = (base * (0.35 + power.x * 0.24 * falloff) + vec3(0.0045) * power.x * sheen * solid) * shade;
    alpha = mix(1.0 - shade * 0.999, 1.0, solid);
    under *= solid;
    float wall = clamp(0.5 - out2 / pix, 0.0, 1.0);
    if (wall > 0.0) {
      // The machined wall of the plate: fine vertical tool marks, brightest just under the edge.
      vec2 n = abs(g.x) - plate.x > abs(g.y) - plate.y ? vec2(g.x < 0.0 ? -1.0 : 1.0, 0.0) : vec2(0.0, g.y < 0.0 ? -1.0 : 1.0);
      float down = clamp(gone / max(gone - out2, 1e-4), 0.0, 1.0);
      vec2 hit = mix(p, g, down);
      float facing = 0.5 + 0.5 * dot(n, normalize(lamp.xy + vec2(1e-3)));
      float mill = textureLod(scratches, vec2(0.3, (hit.x + hit.y) * 3.1), log2(max(pix * 2048.0 * 3.1, 1.0))).x * 2.0 - 1.0;
      under = mix(under, metal * (0.045 + 0.5 * facing * facing * (1.0 - 0.75 * down)) * (1.0 + 0.8 * mill) * (0.4 + 0.12 * power.x), wall);
      alpha = max(alpha, wall);
    }
  }

  vec3 col = expose(under);
  if (rim > 0.0) {
    q0 += -2.0 * high * ripple(p);
    vec2 pA = p - moved * 0.5, pB = p + moved * 0.5;
    float mark = letterDistance(pA), disc = hubDistance(pA), dA = min(mark, disc), dB = dA;
    vec2 centre = disc < mark ? hub.xy : turn;
    if (dot(moved, moved) > 0.04 * pix * pix) dB = min(letterDistance(pB), hubDistance(pB));
    float front = 1.0;
    float cover = clamp(0.5 - 0.5 * (dA + dB) / (abs(dA - dB) + pix + blur), 0.0, 1.0);
    if (pass.x > 0.0) {
      float f = fresh(p, front);
      if (f < 0.0) centre = hub.xy;
      cover = max(cover, clamp(0.5 - f / (pix + blur), 0.0, 1.0));
    }
    float laid = 0.0;
    vec4 stroke = vec4(0.0);
    if (brushed > 0.5) {
      stroke = textureLod(strokes, p / plate * 0.5 + 0.5, 0.0);
      laid = clamp(stroke.a, 0.0, 1.0);
    }
    vec3 c = vec3(0.0);
    float near2 = pix * pix * 2.0 + blur * blur;
    if (cover < 1.0 && laid < 1.0) {
      vec2 n = vec2(-dir.y, dir.x);
      float mv = dot(moved, n);
      c += (1.0 - cover) * turnedLight(q0, T, dir, dot(p, n) + 0.21, dot(p, dir) * 0.7, sqrt(near2 + mv * mv), -1.0);
    }
    if (cover > 0.0 && laid < 1.0) {
      vec2 v = p - centre + vec2(1e-7);
      float r = length(v);
      vec2 n = v / max(r, 1e-5);
      float mv = dot(moved, n);
      float round_ = atan(v.y, v.x) / TAU;
      c += cover * turnedLight(q0, T, vec2(n.y, -n.x), r, round_, sqrt(near2 + mv * mv), fract(round_ + 1.0)) * smoothstep(0.0, 0.004, r);
    }
    if (laid > 0.0) {
      vec2 t = normalize(stroke.xy + vec2(1e-6));
      c = c * (1.0 - laid) + laid * turnedLight(q0, T, t, stroke.z / laid, dot(p, t) * 0.7, sqrt(near2), -1.0);
    }
    // A broken edge, a hair wide: it catches the lamp on one side and loses it on the other.
    float bevel = 0.007;
    float onEdge = clamp(0.5 + (gone + bevel) / pix, 0.0, 1.0);
    if (onEdge > 0.0) {
      vec2 n = normalize(max(abs(p) - plate + 0.018, vec2(1e-5))) * vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
      vec2 way = normalize(lamp.xy + vec2(1e-3));
      float catchs = smoothstep(-0.2, 1.0, dot(n, way)) * clamp(length(lamp.xy) / high * 1.4, 0.15, 1.0);
      c = mix(c, expose(metal * (0.05 + 0.26 * catchs * power.x)), onEdge);
    }
    if (body.z > 0.0) {
      vec2 foot = p - (lamp.xy / high) * body.y * 0.6;
      float soft = 0.02 + body.y * 0.9;
      float dark = orbit(foot, tool.x, tool.z + soft * 0.4, soft * 1.6);
      c *= 1.0 - 0.8 * dark * body.z * exp(-body.y * 5.0);
    }
    col = mix(col, c, rim);
    alpha = mix(alpha, 1.0, rim);
  }

  /* the cutter: a red cylinder on its orbit */
  if (body.z > 0.0) {
    float lowAt = body.y, topAt = body.y + body.x;
    vec2 p0 = p + T * lowAt, p1 = p + T * topAt;
    float a = tool.z;
    vec2 mid = (p0 + p1) * 0.5;
    float side = max(orbit(p0, tool.x, a, pix), orbit(mid, tool.x, a, pix));
    float top = orbit(p1, tool.x, a, pix);
    vec2 c = hub.xy + tool.x * vec2(cos(tool.y), sin(tool.y));
    vec2 v = p1 - c;
    float r = length(v) / a;
    vec2 aim = lamp.xy - c + T * high;                              // where on the drum the lamp shows
    vec2 way = aim / max(length(aim), 1e-3);
    float still = smoothstep(0.6, 0.15, tool.w);
    vec2 n0 = normalize(mid - c + vec2(1e-5));
    float turnTo = dot(n0, way);
    float gloss = smoothstep(0.72, 0.86, turnTo) * smoothstep(0.995, 0.93, turnTo);
    vec3 wall = tint * (0.05 + 0.5 * (0.5 + 0.5 * turnTo) * (0.5 + 0.5 * turnTo)) + vec3(0.5) * gloss * still;
    // Its top was turned as well: the same bow tie, in lacquer.
    vec2 n = v / max(length(v), 1e-5);
    vec2 up = p1 - T * (high - topAt) - lamp.xy - 1.5 * v / a;      // the top is very slightly domed
    vec2 X = lampB.xy;
    vec2 e = -2.0 * high * 0.17 * n;
    float bow = seen(vec2(dot(up, X), dot(up, vec2(-X.y, X.x))), vec2(dot(e, X), dot(e, vec2(-X.y, X.x))), vec2(0.05), lamp.zw);
    float ring = smoothstep(0.9, 0.94, r) * smoothstep(1.0, 0.97, r);
    float hollow = smoothstep(0.2, 0.17, r);
    vec3 cap = tint * mix(0.6, 0.1 + 1.35 * bow, still) + vec3(0.07) * bow * still;
    cap += (tint + 0.35) * ring * still * (0.1 + 1.3 * smoothstep(0.2, 1.0, dot(n, way)));
    cap = mix(cap, tint * (0.02 + 0.35 * smoothstep(-0.3, -1.0, dot(n, way)) * smoothstep(0.05, 0.19, r)), hollow * still);
    col = mix(col, expose(wall), side * body.z);
    col = mix(col, expose(cap), top * body.z);
    alpha = max(alpha, max(side, top) * body.z);
  }

  vec3 e = toSrgb(col / max(alpha, 1e-3)) + dither(gl_FragCoord.xy);
  o = vec4(e * alpha, alpha);
}`;

/** One stroke of the pad: a capsule that lays its own direction down, over whatever was there. */
export const grainStrokeVert = `#version 300 es
in vec2 corner;
in vec4 seg;
in vec3 info;
uniform vec2 plate;
uniform float pad;
out vec2 at;
out vec4 line;
out vec3 note;
void main() {
  vec2 a = seg.xy, d = seg.zw - seg.xy;
  float l = max(length(d), 1e-5);
  vec2 t = d / l, n = vec2(-t.y, t.x);
  at = vec2(corner.x < 0.0 ? -pad : l + pad, corner.y * pad);
  line = vec4(t, l, 0.0);
  note = info;
  gl_Position = vec4((a + t * at.x + n * at.y) / plate, 0.0, 1.0);
}`;
export const grainStrokeFrag = `#version 300 es
precision highp float;
in vec2 at;
in vec4 line;
in vec3 note;
uniform float pad, soft;
out vec4 o;
void main() {
  float past = max(max(-at.x, at.x - line.z), 0.0);
  float a = clamp((pad - length(vec2(past, at.y))) / soft, 0.0, 1.0);
  if (a <= 0.0) discard;
  // Turning from the direction of the segment before into its own, so a curve has no facets.
  vec2 t = mix(note.yz, line.xy, clamp(at.x / line.z, 0.0, 1.0));
  o = vec4(normalize(t + vec2(1e-6)), at.y + note.x, 1.0) * a;
}`;
