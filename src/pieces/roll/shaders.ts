import { glslKit } from '../../core';
import { ROLL_REACH } from './page';

/**
 * One pass per moment of the shutter. The lens looks straight down on the sheet, shifted towards the printed side as
 * on a view camera: the page stays square and its type as sharp as it was drawn, only the cylinder has perspective.
 * Coordinates: x along the way, y across it, z up, all in CSS pixels.
 */
export const rollFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 o;
uniform sampler2D form, rim, ink, noise;
uniform vec2 stage;      // CSS px
uniform float down;      // travels down the stage
uniform float web;       // how far the sheet has been moved on
uniform vec3 eye;
uniform vec3 roller;     // where it touches, radius, height of the type
uniform vec2 turn;       // start of the page, circumference
uniform vec2 jitter;     // for the edges of the cylinder
uniform float texel;     // texels of the form per CSS px
uniform float dry, fat, fresh, lamp, clear;
uniform float finish; // the only exposure of this frame: hand it over ready for the screen
uniform vec3 paper, hot, dark;
${glslKit}
float grain(vec2 p) { return textureLod(noise, p / 256.0, 0.0).r; }
vec2 place(vec2 q) { vec2 p = mix(q, q.yx, down); return p / stage; }
vec2 formAt(vec2 q, float lod) {
  vec2 p = place(q);
  vec2 inside = step(vec2(0.0), p) * step(p, vec2(1.0));
  return textureLod(form, p, lod).rg * inside.x * inside.y;
}
float edgeAt(vec2 q) { return (textureLod(rim, place(q), 0.0).r - 0.5) * ${(ROLL_REACH * 2).toFixed(1)}; }

/* ---- the studio: a lamp overhead, a long soft box on the printed side, a thin tube on the far side ---- */
float box(float x, float a, float b, float s) { return smoothstep(a - s, a + s, x) * (1.0 - smoothstep(b - s, b + s, x)); }
vec3 studio(vec3 r, float soft) {
  float up = max(r.z, 0.02);
  vec2 c = r.xy / up;
  float over = smoothstep(-0.02 - soft * 0.3, 0.02 + soft * 0.3, c.x - lamp) * exp(-max(c.x - lamp, 0.0) * 6.5) * box(c.y, -1.1, 0.8, 0.1 + soft);
  float fall = smoothstep(-3.4, -0.7, c.x);
  float key = box(c.x, -3.4, -0.72 + lamp * 0.6, 0.05 + soft) * box(c.y, -2.2, 1.5, 0.6 + soft) * fall * fall;
  float tube = box(c.x, 1.5 + lamp, 1.95 + lamp, 0.04 + soft) * box(c.y, -2.4, 2.8, 0.6);
  return vec3(over * 7.0 + key * 2.2 + tube * 2.2 + 0.02);
}

/* ---- light on the sheet: what a cylinder takes away from an open sky and from a wide lamp ---- */
float lightAt(float x) {
  float d = x - roller.x, r = roller.y, a = abs(d) + 0.001;
  float open = a * a / (a * a + r * r);
  float cover = 2.0 * atan(r / a);
  // The lamp stands on the printed side, 38 to 74 degrees up.
  float key = d > 0.0 ? 1.0 - smoothstep(0.66, 1.3, cover) : 1.0 - smoothstep(1.85, 2.48, cover);
  return 0.5 * open + 0.5 * key;
}

/** The sheet with whatever is printed on it. alpha: how much of it is ink or shadow. */
vec4 sheet(vec2 q, float lod, float near) {
  vec2 got = formAt(q, lod);
  float light = lightAt(q.x);
  vec3 base = paper;
  vec3 col = base * light;
  float on = 0.0;
  if (got.r > 0.002) {
    vec3 h = textureLod(ink, vec2((q.x - turn.x) / turn.y, 0.5), 0.0).rgb;
    float amount = h.g * step(turn.x, q.x) * step(q.x, turn.x + turn.y);
    on = clamp(got.r, 0.0, 1.0) * min(1.0, amount * 40.0);
    float keep = got.g / max(got.r, 0.02);
    float inside = near > 0.5 ? edgeAt(q) : 4.0;
    // Where little ink came, the tooth of the paper shows; pressing twice fills it.
    float load = 1.0 - exp(-amount * (0.9 + 2.6 * fat));
    float tooth = near > 0.5 ? 0.62 * grain(q * 1.35) + 0.38 * grain(q * 0.31 + 7.0) : 0.5;
    float lack = near > 0.5 ? smoothstep(load - 0.10, load + 0.16, tooth * 0.86 + 0.1) : 0.0;
    float rimmed = exp(-pow((inside - 1.1) / 0.9, 2.0));
    lack *= smoothstep(0.4, 3.2, inside);
    // Dries from the edge of the letter inwards, and not everywhere at once.
    float slow = 0.88 + 0.12 * smoothstep(0.0, ${ROLL_REACH.toFixed(1)}, inside) + (near > 0.5 ? 0.12 * (grain(q * 0.045 + 3.0) - 0.5) + 0.22 * (tooth - 0.5) : 0.0);
    float set = smoothstep(0.55, 1.1, h.r / max(dry * slow, 0.001));
    float wet = max(1.0 - set, keep);
    vec3 film = mix(dark, hot, wet);
    film *= mix(1.0, 0.88, rimmed * wet);
    film = mix(film, base, lack * mix(0.05, 0.85, smoothstep(0.75, 0.2, load)));
    // Wet ink is a mirror with a skin: the lamp in it, broken by the tooth, and a bright lip along the edge.
    float gloss = 0.0;
    if (near > 0.5 && wet > 0.01 && inside < 3.6) {
      vec2 e = vec2(1.6, 0.0);
      vec2 slope = vec2(edgeAt(q + e.xy) - edgeAt(q - e.xy), edgeAt(q + e.yx) - edgeAt(q - e.yx)) / 3.2;
      slope *= smoothstep(3.4, 0.6, inside) * 0.55;
      vec2 skin = 1.6 * vec2(grain(q * 0.42 + 1.7) - grain(q * 0.42 + vec2(2.0, 1.7)), grain(q * 0.42 + 9.1) - grain(q * 0.42 + vec2(9.1, 11.0))) * 0.05;
      vec3 n = normalize(vec3(-slope - skin, 1.0));
      vec3 v = normalize(vec3(q, 0.0) - eye);
      vec3 r = reflect(v, n);
      gloss = studio(r, 0.12).r * 0.24 * dot(slope, slope) * wet * mix(0.35, 0.8, exp(-h.r * 1.2));
    }
    col = mix(base * light, film * light + gloss * light, on);
  }
  return vec4(col, max(on, 1.0 - light));
}

float typeAt(float u, float y, float lod) {
  float x = turn.x + mod(u - turn.x, turn.y);
  return smoothstep(0.16, 0.66, formAt(vec2(x, y), lod).r);
}

void main() {
  vec2 p = vec2(uv.x, 1.0 - uv.y) * stage;
  vec2 q = mix(p, p.yx, down);
  vec4 c = sheet(q + vec2(web, 0.0), 0.0, 1.0);

  /* ---- the cylinder ---- */
  vec2 aim = q + jitter;
  vec3 from = vec3(eye.xy, eye.z);
  vec3 dir = normalize(vec3(aim.x + web, aim.y, 0.0) - from);
  float R = roller.y, high = roller.z;
  vec2 oc = from.xz - vec2(roller.x, R);
  float A = dot(dir.xz, dir.xz), B = dot(oc, dir.xz), C = dot(oc, oc);
  float disc = B * B - A * (C - R * R);
  
  if (disc > 0.0) {
    float s = sqrt(disc), t0 = (-B - s) / A, t1 = (-B + s) / A;
    float core = B * B - A * (C - (R - high) * (R - high));
    float body = core > 0.0 ? 1.0 : 0.0;
    if (core > 0.0) t1 = (-B - sqrt(core)) / A;
    // Walk through the thin shell in which the type stands.
    float lod = max(0.0, log2(texel) + 0.35);
    int steps = int(clamp((t1 - t0) * texel / 2.2, 6.0, 40.0));
    float t = t0, before = t0, gap = 1.0, last = 1.0, near = 1e5, seen = 0.0;
    float hit = t1, u = 0.0;
    vec3 pos = from;
    for (int i = 0; i <= 40; i++) {
      if (i > steps || seen > 0.5) break;
      t = mix(t0, t1, float(i) / float(steps));
      pos = from + dir * t;
      vec2 rel = vec2(pos.x - roller.x, pos.z - R);
      float len = length(rel);
      u = roller.x + atan(rel.x, -rel.y) * R;
      gap = (len - (R - high)) - high * typeAt(u, pos.y, lod);
      near = min(near, gap);
      if (gap <= 0.001) {
        seen = 1.0;
        hit = i == 0 ? t : mix(before, t, clamp(last / max(last - gap, 0.0001), 0.0, 1.0));
      }
      if (seen < 0.5) { before = t; last = gap; }
    }
    float solid = max(body, seen);
    if (seen < 0.5) solid = max(solid, 1.0 - smoothstep(0.0, 0.8, near * texel));
    pos = from + dir * hit;
    vec2 rel = vec2(pos.x - roller.x, pos.z - R);
    vec2 n0 = normalize(rel);
    u = roller.x + atan(rel.x, -rel.y) * R;
    float y = pos.y;

    /* the shape of the letters, and their ink */
    float e = 0.75;
    float hx = typeAt(u + e, y, lod) - typeAt(u - e, y, lod), hy = typeAt(u, y + e, lod) - typeAt(u, y - e, lod);
    vec2 slope = vec2(hx, hy) * high / (2.0 * e) * 0.55;
    vec3 round_ = vec3(n0.x, 0.0, n0.y), along = vec3(-n0.y, 0.0, n0.x);
    float lathe = grain(vec2(y * 2.3, u * 0.012)) - 0.5 + 0.6 * (grain(vec2(y * 0.55 + 40.0, u * 0.006)) - 0.5);
    float home = turn.x + mod(u - turn.x, turn.y);
    vec2 got = formAt(vec2(home, y), lod);
    float face = smoothstep(0.32, 0.72, got.r);
    vec3 n = normalize(round_ - along * slope.x - vec3(0.0, slope.y + lathe * 0.014 * (1.0 - face), 0.0));

    vec3 r = reflect(dir, n);
    // What lies on the sheet is mirrored by the polished form itself; the turning marks only stroke the lamps.
    vec3 flat_ = normalize(round_ - along * slope.x - vec3(0.0, slope.y, 0.0));
    vec3 r2 = reflect(dir, flat_);
    float cosv = max(dot(-dir, n), 0.0);
    float fres = pow(1.0 - cosv, 5.0);
    float away = 1.0 - clamp(abs(atan(rel.x, -rel.y)) / 1.5, 0.0, 1.0); // 1 at the nip
    vec3 seenUp = studio(normalize(vec3(r.xy, abs(r.z) + 0.001)), 0.05 + 0.05 * abs(lathe));
    vec3 mirror = seenUp;
    if (r2.z < 0.06) {
      float go = pos.z / max(-r2.z, 0.03);
      vec2 at = pos.xy + r2.xy * go;
      float blur = clamp(log2(1.0 + go * 0.010) + log2(texel), 0.0, 6.0);
      vec3 floor_ = sheet(at, blur, 0.0).rgb;
      floor_ *= exp(-go / (R * 14.0));
      mirror = mix(seenUp, floor_, smoothstep(0.06, -0.04, r2.z));
    }
    // A cavity between two letters sees less of everything.
    float deep = 1.0 - 0.55 * (1.0 - typeAt(u, y, lod)) * smoothstep(0.0, 0.7, textureLod(form, place(vec2(home, y)), lod + 3.2).r * 1.6);
    vec3 steel = mirror * (0.085 + 0.8 * fres) * (0.97 + 0.16 * lathe) * deep + vec3(0.0035);
    // Lock-up slot where the end of the form meets its beginning.
    float slot = abs(mod(u - turn.x + 0.5 * turn.y, turn.y) - 0.5 * turn.y);
    steel *= 1.0 - 0.9 * (1.0 - smoothstep(0.7, 1.5, slot));

    float given = textureLod(ink, vec2((home - turn.x) / turn.y, 0.5), 0.0).g;
    float left = mix(1.0, max(0.0, fresh), min(1.0, given * 40.0));
    float skin = 0.6 * grain(vec2(u, y) * 1.1) + 0.4 * grain(vec2(u, y) * 0.23);
    float bounce = smoothstep(0.02, 1.3, abs(atan(rel.x, -rel.y)));
    float lit = mix(0.62 * bounce, 0.5 + 0.5 * box(n.x, -1.1, 0.35, 0.5), 0.5 + 0.5 * n.z);
    vec3 film = hot * mix(0.62 + 0.10 * skin, 0.98, left) * lit + mirror * (0.06 + 0.8 * fres) * mix(0.8, 1.0, left);
    // The cut sides of the letters: dark, but for those that face the soft box.
    float side = smoothstep(0.10, 0.45, length(vec2(hx, hy))) * (1.0 - face);
    steel = mix(steel, vec3(0.012) + 0.10 * max(dot(n, normalize(vec3(-0.75, -0.2, 0.62))), 0.0) * deep, side);
    vec3 metal = mix(steel, film, face);
    c = mix(c, vec4(metal, 1.0), clamp(solid, 0.0, 1.0));
  }
  // Without a ground the sheet is only what darkens it.
  vec4 seen_ = clear > 0.5 ? vec4(max(c.rgb - paper * (1.0 - c.a), 0.0), c.a) : vec4(c.rgb, 1.0);
  if (finish > 0.5) seen_.rgb = (toSrgb(seen_.rgb / max(seen_.a, 0.0001)) + dither(gl_FragCoord.xy)) * seen_.a;
  o = seen_;
}`;
