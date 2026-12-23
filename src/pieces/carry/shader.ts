import { glslKit } from '../../core';

/** Most drums one counter can hold. */
export const CARRY_MAX = 11;

/**
 * The whole instrument, ray-traced. Lengths are in drum radii: the drums are cylinders of radius 1
 * around the x axis, the front plate faces +z, the ground is a wall behind.
 *
 * Numerals come from a summed-area table, so the average ink over any rectangle of the drum's skin
 * costs four look-ups. The rectangle is one pixel wide and as tall as the drum turned while the
 * shutter was open: that average IS the motion blur, not an approximation of it.
 */
export const carryFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
#define MAX ${CARRY_MAX}
in vec2 uv;
out vec4 o;
uniform sampler2D table;       // summed-area table of the numeral strip, mean removed
uniform vec2 strip;            // its size in texels
uniform float mean;            // the ink that was removed
uniform sampler2D face;        // r: ink on the unit plates, g: paint on the front plate
uniform vec2 res, jitter;
uniform vec3 eye, look, key, keyTint;
uniform float fov, count, wide, gap, left;   // drum width, gap width, left edge of the first drum
uniform vec4 drums[MAX];       // position (turns) at shutter open, turns while open, axial play, decimal?
uniform vec4 gears[MAX];       // per gap: ring angle, ring blur, sector angle, sector blur
uniform vec4 body;             // front plate: centre, half size
uniform vec4 plates[2];        // unit plates: centre, half size (0 = none)
uniform vec4 screws;           // offsets from the centre, slot angles
uniform vec2 win;              // half size of the window
uniform vec3 lever;            // cos, sin of the reset lever, pinion lift
uniform vec2 recoil;           // drop, pitch
uniform vec3 shellTint, drumTint, inkTint, accentTint, accentInk, markTint, groundTint;
uniform float opaque;
${glslKit}
const float PI = 3.14159265;
const float FRONT = 1.2, BACK = -0.9, LIP = 0.17, SHEET = 0.2;
const float RING = 0.86, TOOTH = 0.034;
const float PINION = RING * 8.0 / 30.0;      // 30 teeth on the ring, 8 on the pinion
const float MESH = -0.86;                    // where on the drum the pinion sits, below the reading line
const vec3 BRASS = vec3(0.90, 0.58, 0.27), STEEL = vec3(0.56, 0.55, 0.53);

float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float rbox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float smax(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25; }
/* Entry and exit of a cylinder along x. */
vec2 tube(vec3 ro, vec3 rd, vec2 c, float r) {
  vec2 q = ro.yz - c;
  float a = dot(rd.yz, rd.yz), b = dot(q, rd.yz), h = b * b - a * (dot(q, q) - r * r);
  if (h < 0.0) return vec2(1e5, -1e5);
  h = sqrt(h);
  return vec2(-b - h, -b + h) / a;
}

/* ---- numerals ---- */
float corner(vec2 p) {
  float turn = floor(p.y / strip.y);
  p.y -= turn * strip.y;
  ivec2 i = ivec2(p);
  vec2 f = p - vec2(i);
  ivec2 j = min(i + 1, ivec2(strip));
  float a = mix(texelFetch(table, i, 0).r, texelFetch(table, ivec2(j.x, i.y), 0).r, f.x);
  float b = mix(texelFetch(table, ivec2(i.x, j.y), 0).r, texelFetch(table, j, 0).r, f.x);
  float s = mix(a, b, f.y);
  // The strip closes on itself: every full turn adds the bottom row once.
  if (turn != 0.0) s += turn * mix(texelFetch(table, ivec2(i.x, int(strip.y)), 0).r, texelFetch(table, ivec2(j.x, int(strip.y)), 0).r, f.x);
  return s;
}
/* Average ink between two corners given in texels. */
float inkIn(vec2 a, vec2 b) {
  a.x = clamp(a.x, 0.0, strip.x); b.x = clamp(b.x, 0.0, strip.x);
  if (b.x - a.x < 0.01) return 0.0;
  float s = corner(b) - corner(vec2(a.x, b.y)) - corner(vec2(b.x, a.y)) + corner(a);
  return clamp(s / ((b.x - a.x) * (b.y - a.y)) + mean, 0.0, 1.0);
}

/* ---- solids ---- */
vec2 axis() { return (RING + PINION + 0.012 + lever.z) * vec2(sin(MESH), cos(MESH)); }
float tooth(float phase, float still) { return clamp(cos(phase) * 1.7 - 0.35, -1.0, 1.0) * still; }

float shell(vec3 p) {
  vec2 w = vec2(rbox(p.xy - body.xy, body.zw, 0.3), abs(p.z - (FRONT + BACK) * 0.5) - (FRONT - BACK) * 0.5) + LIP;
  float d = min(max(w.x, w.y), 0.0) + length(max(w, 0.0)) - LIP;
  // The case is hollow: behind the lip of the window the drums turn free of any wall.
  d = max(d, -max(rbox(p.xy, win + 0.45, 0.07), p.z - FRONT + SHEET));
  return smax(d, -rbox(p.xy, win, 0.07), 0.1);
}
float bead(vec3 p) { return length(vec2(rbox(p.xy, win, 0.07) - 0.06, p.z - FRONT)) - 0.052; }
float outside(vec3 p) { return min(shell(p), bead(p)); }

/* Reset lever: a boss on the side, a brass arm, an ivory ball. y picks the material. */
vec2 handle(vec3 p) {
  p.x -= body.x + body.z;
  float boss = max(length(p.yz) - 0.2, abs(p.x - 0.1) - 0.16) - 0.02;
  vec2 dir = lever.yx;
  float s = clamp(dot(p.yz, dir), 0.0, 1.3);
  float arm = length(vec3(p.x - 0.2, p.yz - dir * s)) - mix(0.07, 0.045, s / 1.3);
  float ball = length(vec3(p.x - 0.2, p.yz - dir * 1.36)) - 0.17;
  float m = min(boss, arm);
  return ball < m ? vec2(ball, 1.0) : vec2(m, 0.0);
}

/* What fills the gaps: drum flanks, gear ring, transfer sector, pinion. */
int kind = 0;     // 0 drum, 1 brass, 2 axle
int slot = 0;
float works(vec3 p) {
  float pitch = wide + gap;
  float c0 = left + wide + gap * 0.5;
  float g = clamp(floor((p.x - c0) / pitch + 0.5), -1.0, count - 1.0);
  float a = p.x - c0 - g * pitch;
  float dx = g < 0.0 ? gap * 0.5 - a : g > count - 1.5 ? gap * 0.5 + a : gap * 0.5 - abs(a);
  float r = length(p.yz);
  vec2 v = vec2(dx, r - 1.0) + 0.022;
  float d = min(max(v.x, v.y), 0.0) + length(max(v, 0.0)) - 0.022;
  kind = 0; slot = int(g);
  float e = r - 0.42;
  if (e < d) { d = e; kind = 2; }
  if (g >= 0.0 && g < count - 1.5) {
    vec4 w = gears[int(g)];
    float phi = atan(p.y, p.z);
    // Ring on the higher drum.
    float ring = max(r - RING - TOOTH * tooth(30.0 * (phi - w.x), w.y), abs(a + gap * 0.25) - gap * 0.19);
    // Locking disc on the lower drum: smooth, except for the three teeth that carry.
    float off = phi - w.z; off -= 2.0 * PI * floor(off / (2.0 * PI) + 0.5);
    float on = smoothstep(0.37, 0.32, abs(off)) * w.w;
    float disc = max(r - (RING - 0.075) - on * (0.075 + TOOTH * tooth(30.0 * off, 1.0)), abs(a - gap * 0.25) - gap * 0.19);
    vec2 q = p.yz - axis();
    float psi = atan(q.x, q.y);
    float turn = 30.0 * (MESH - w.x) - PI;
    float pin = max(length(q) - PINION - TOOTH * tooth(8.0 * (psi - MESH - PI) - turn, w.y), abs(a) - gap * 0.42);
    float m = min(min(ring, disc), pin) * 0.5;
    if (m < d) { d = m; kind = 1; }
  }
  return d;
}

/* ---- light ---- */
/* A strip softbox as long as a table, over the counter. s widens its edge with roughness. */
vec3 studio(vec3 r, float s) {
  vec3 c = mix(vec3(0.07, 0.06, 0.06), vec3(0.3, 0.285, 0.275), smoothstep(-0.7, 0.9, r.y));
  c = mix(c, groundTint * 0.75, smoothstep(0.05, -0.5, r.z));
  vec3 up = normalize(cross(key, vec3(1, 0, 0)));
  if (dot(up, vec3(0, 1, 0)) < 0.0) up = -up;
  float f = dot(r, key);
  if (f > 0.02) {
    vec2 q = abs(vec2(r.x, dot(r, up)) / f - vec2(0.0, 0.0));
    float h = 0.17;
    c += keyTint * 5.2 * smoothstep(h + s, h - s, q.y) * smoothstep(1.9 + s, 1.9 - s, q.x) * (h / (h + s * 0.6));
  }
  // A tall card beside the camera. Flat enamel sees its edge as a diagonal sheen, which slides with the light.
  c += 0.62 * smoothstep(-0.05, 0.3, r.y - r.x * 0.6 + (key.y - 0.68) * 0.7) * smoothstep(0.6, 0.95, r.z);
  return c;
}
/* How much of the light from direction l comes in through the window. */
float through(vec3 p, vec3 l, float soft) {
  if (p.z > FRONT) return 1.0;
  if (l.z < 0.02) return 0.0;
  float s = (FRONT + 0.03 - p.z) / l.z;
  float d = rbox(p.xy + l.xy * s, win, 0.07);
  float k = soft * s + 0.012;
  return smoothstep(k, -k, d);
}
vec3 fresnel(vec3 f0, float c) { return f0 + (1.0 - f0) * pow(1.0 - clamp(c, 0.0, 1.0), 5.0); }
vec3 metal(vec3 tint, vec3 n, vec3 rd, float rough, float vis) {
  vec3 r = reflect(rd, n);
  return fresnel(tint, dot(-rd, n)) * (studio(r, rough) * vis * 0.95) + tint * 0.10 * vis * keyTint * max(dot(n, key), 0.0);
}

vec3 shadeDrum(vec3 p, vec3 n, vec3 rd, int i, float px, bool rim) {
  vec4 d = drums[i];
  float lx = p.x - left - float(i) * (wide + gap) - d.z;
  vec3 skin = d.w > 0.5 ? accentTint : drumTint;
  vec3 mark = d.w > 0.5 ? accentInk : inkTint;
  float ink = 0.0;
  if (!rim) {
    float phi = atan(p.y, p.z);
    // One pixel on the skin, stretched by the slant, plus the turn made while the shutter was open.
    float foot = px / max(-dot(rd, n), 0.12) / (2.0 * PI);
    float v = d.x + 0.05 - phi / (2.0 * PI);
    vec2 a = vec2(lx / wide - px / wide * 0.5, v - foot * 0.5) * strip;
    vec2 b = vec2(lx / wide + px / wide * 0.5, v + d.y + foot * 0.5) * strip;
    vec2 lo = min(a, b), hi = max(a, b), grow = max(1.0 - (hi - lo), 0.0) * 0.5;
    ink = inkIn(lo - grow, hi + grow);
    // Rounded shoulders.
    float e = min(lx, wide - lx);
    float k = smoothstep(0.035, 0.0, e);
    n = normalize(n + vec3(lx < wide * 0.5 ? -1.0 : 1.0, 0, 0) * k * 0.9);
  }
  vec3 tint = mix(skin, mark, ink);
  float vis = through(p, key, 0.15);
  float open = through(p, vec3(0, 0.12, 0.99), 0.95);
  float lamb = max(dot(n, key), 0.0);
  vec3 lit = tint * (keyTint * 0.88 * lamb * vis + vec3(0.26, 0.25, 0.24) * open * (0.2 + 0.8 * n.z * n.z));
  lit += tint * groundTint * 0.10 * open;
  vec3 r = reflect(rd, n);
  float rough = mix(0.11, 0.2, ink);
  lit += fresnel(vec3(mix(0.075, 0.025, ink)), dot(-rd, n)) * studio(r, rough) * through(p, r, 0.12);
  return lit;
}

void main() {
  vec2 q = (gl_FragCoord.xy + jitter) * 2.0 - res;
  q /= res.y;
  vec3 f = normalize(look - eye), rt = normalize(cross(f, vec3(0, 1, 0))), up = cross(rt, f);
  vec3 rd = normalize(f * fov + rt * q.x + up * q.y), ro = eye;
  float cone = 2.0 / res.y / fov;            // width of a pixel at distance 1

  // Ground: exact colour, only ever darkened by what stands on it.
  float tg = (BACK - ro.z) / rd.z;
  vec3 gp = ro + rd * tg;

  // Recoil moves the instrument, not the ground: bend the ray instead.
  float cs = cos(recoil.y), sn = sin(recoil.y);
  ro.y -= recoil.x;
  ro.yz = vec2(cs * ro.y - sn * ro.z, sn * ro.y + cs * ro.z);
  rd.yz = vec2(cs * rd.y - sn * rd.z, sn * rd.y + cs * rd.z);

  float best = 1e4;
  vec3 col = vec3(0);
  bool hit = false;

  // 1. Housing
  float t = (FRONT + 0.06 - ro.z) / rd.z;
  vec3 pa = ro + rd * t;
  vec3 pc = ro + rd * ((FRONT - SHEET - ro.z) / rd.z);
  bool inWindow = rbox(pa.xy, win, 0.07) < -0.03 && rbox(pc.xy, win, 0.07) < -0.03;
  float tEnd = (BACK - ro.z) / rd.z;
  vec3 pe = ro + rd * tEnd;
  bool near = min(rbox(pa.xy - body.xy, body.zw, 0.3), rbox(pe.xy - body.xy, body.zw, 0.3)) < 0.02;
  if (!inWindow && near) {
    for (int i = 0; i < 60; i++) {
      float d = outside(ro + rd * t);
      if (d < 0.0006 * t * cone * 700.0) { best = t; break; }
      t += d;
      if (t > tEnd) break;
      if (rbox(pa.xy, win, 0.07) < 0.0 && ro.z + rd.z * t < FRONT - SHEET - 0.01) { inWindow = true; break; }
    }
  }
  // 2. Lever
  float xl = body.x + body.z;
  vec3 pl = ro + rd * ((1.6 - ro.z) / rd.z);
  if (max(pl.x, pe.x) > xl - 0.05 && min(pl.x, pe.x) < xl + 0.42) {
    float s = (1.6 - ro.z) / rd.z;
    for (int i = 0; i < 48; i++) {
      vec2 h = handle(ro + rd * s);
      if (h.x < 0.0015) {
        if (s < best) {
          best = s; hit = true;
          vec3 p = ro + rd * s; vec2 e = vec2(0.003, -0.003);
          vec3 n = normalize(e.xyy * handle(p + e.xyy).x + e.yyx * handle(p + e.yyx).x + e.yxy * handle(p + e.yxy).x + e.xxx * handle(p + e.xxx).x);
          if (h.y > 0.5) {
            col = drumTint * (keyTint * 1.05 * max(dot(n, key), 0.0) + vec3(0.32) * (0.6 + 0.4 * n.y) + groundTint * 0.14);
            col += fresnel(vec3(0.045), dot(-rd, n)) * studio(reflect(rd, n), 0.05);
          } else col = metal(BRASS, n, rd, 0.14, 1.0);
        }
        break;
      }
      s += h.x * 0.95;
      if (s > tEnd) break;
    }
  }

  if (best < 1e4 && !hit) {
    hit = true;
    vec3 p = ro + rd * best;
    vec2 e = vec2(0.002, -0.002);
    vec3 n = normalize(e.xyy * outside(p + e.xyy) + e.yyx * outside(p + e.yyx) + e.yxy * outside(p + e.yxy) + e.xxx * outside(p + e.xxx));
    float dw = rbox(p.xy, win, 0.07);
    float px = best * cone;
    if (bead(p) < shell(p)) {
      col = metal(BRASS, n, rd, 0.09, 1.0);
    } else if (p.z < FRONT - 0.12 && dw < 0.02) {
      // Inside of the case: blackened, lit only by what comes through.
      col = shellTint * 0.25 * (0.15 + max(dot(n, key), 0.0) * through(p + n * 0.02, key, 0.2));
    } else {
      vec3 base = shellTint;
      float gloss = 0.028, f0 = 0.045;
      bool flatFace = n.z > 0.97 && p.z > FRONT - 0.05;
      if (flatFace) {
        // Paint and plates live on the front plate.
        vec2 fuv = (p.xy - body.xy) / body.zw * vec2(0.5, -0.5) + 0.5;
        vec2 paint = texture(face, fuv).rg;
        base = mix(base, markTint, paint.g);
        for (int k = 0; k < 2; k++) {
          vec4 b = plates[k];
          if (b.z <= 0.0) continue;
          vec2 l = p.xy - b.xy;
          float d = rbox(l, b.zw, 0.07);
          if (d < 0.05) {
            float in1 = smoothstep(px, -px, d);
            vec2 g = vec2(rbox(l + vec2(0.004, 0), b.zw, 0.07) - d, rbox(l + vec2(0, 0.004), b.zw, 0.07) - d) / 0.004;
            // Fired enamel: a pillow edge, a dark seam around it.
            n = normalize(n + vec3(g, 0.0) * smoothstep(-0.05, 0.0, d) * 0.85 * in1);
            base = mix(base * mix(0.35, 1.0, smoothstep(0.0, 0.05, d)), mix(drumTint, inkTint, paint.r), in1);
          }
        }
        // Four slotted screws give the plate its scale.
        vec2 sc = abs(p.xy - body.xy) - screws.xy;
        float sd = length(sc) - 0.075;
        if (sd < 0.03) {
          vec2 sg = step(0.0, p.xy - body.xy);
          float an = screws.z + sg.x * screws.w + sg.y * 2.3 + sg.x * sg.y * 0.8;
          vec2 l = (p.xy - body.xy) - screws.xy * (sg * 2.0 - 1.0);
          float sl = abs(dot(l, vec2(cos(an), sin(an))));
          vec3 sn2 = normalize(n + vec3(l * (3.0 + 5.0 * smoothstep(-0.025, 0.0, sd)), 0.0));
          vec3 m = metal(BRASS, sn2, rd, 0.16, 1.0) * mix(0.12, 1.0, smoothstep(0.009, 0.009 + px, sl));
          float in1 = smoothstep(px, -px, sd);
          if (in1 > 0.99) { col = m; base = vec3(-1.0); }
          else base *= mix(0.3, 1.0, smoothstep(0.0, 0.03, sd));
        }
      }
      if (base.x >= 0.0) {
        // Enamel flows a little before it sets.
        n = normalize(n + (vec3(vnoise(p.xy * 9.0), vnoise(p.xy * 9.0 + 17.0), 0.5) - 0.5) * 0.012);
        float sh = 1.0 - 0.35 * smoothstep(0.2, 0.05, dw) * step(0.05, dw);
        vec3 lit = base * (keyTint * 0.98 * max(dot(n, key), 0.0) + vec3(0.26) * (0.75 + 0.25 * n.y) * sh);
        lit += base * groundTint * 0.35 * max(-n.y * 0.5 + 0.2, 0.0);
        col = lit + fresnel(vec3(f0), dot(-rd, n)) * studio(reflect(rd, n), gloss);
      }
    }
  }

  // 3. Drums and gears, through the window
  if (!hit && inWindow) {
    hit = true;
    col = shellTint * 0.02;
    vec2 far = tube(ro, rd, vec2(0), 1.0), out1 = tube(ro, rd, axis(), PINION + 0.05);
    float start = min(far.x, out1.x);
    if (start < 1e4) {
      float pitch = wide + gap;
      float xh = (ro + rd * far.x).x, xs = (ro + rd * start).x;
      float s = (xh - left) / pitch, i = floor(s), lx = (s - i) * pitch;
      float room = lx < wide ? min(lx, wide - lx) : 0.0;
      if (i < 0.0 || i >= count) room = 0.0;
      if (far.x < 1e4 && room > abs(xh - xs) + 0.03) {
        best = far.x;
        vec3 p = ro + rd * best;
        col = shadeDrum(p, vec3(0, p.yz), rd, int(i), best * cone, false);
      } else {
        float s1 = start; bool ok = false; float d = 0.0;
        for (int k = 0; k < 80; k++) {
          d = works(ro + rd * s1);
          if (d < 0.0012) { ok = true; break; }
          s1 += d;
          if (s1 > start + 3.0) break;
        }
        best = s1;
        col = shellTint * 0.02;
        if (ok) {
          vec3 p = ro + rd * s1;
          works(p);
          int what = kind, g = slot;
          vec2 e = vec2(0.0025, -0.0025);
          vec3 n = normalize(e.xyy * works(p + e.xyy) + e.yyx * works(p + e.yyx) + e.yxy * works(p + e.yxy) + e.xxx * works(p + e.xxx));
          float r = length(p.yz);
          float a = p.x - (left + wide + gap * 0.5 + float(g) * pitch);
          // Light gets into a slot only as far as the slot is wide.
          float deep = exp(-max(1.0 - r, 0.0) * 5.5);
          float vis = through(p, key, 0.2);
          if (what == 0) {
            int di = clamp(a < 0.0 ? g : g + 1, 0, int(count) - 1);
            bool side = r < 0.975;
            col = shadeDrum(p, side ? n : vec3(0, p.yz / r), rd, di, best * cone, side) * mix(1.0, deep * 0.8, float(side));
          } else if (what == 1) {
            vec2 c = p.yz - axis();
            bool pin = length(c) < PINION + 0.06 && r > RING - 0.02;
            float occ = pin ? 1.0 : 0.25 + 0.75 * smoothstep(RING - 0.05, RING + TOOTH, r);
            col = metal(BRASS, n, rd, 0.2, (0.35 + 0.65 * vis) * (pin ? 1.0 : deep) * occ);
            // Teeth faces: a little darker where oil collects.
            if (pin) {
              float q = length(c);
              col *= 0.5 + 0.5 * smoothstep(PINION - 0.05, PINION + TOOTH, q);
              // Turned face: a raised hub, a groove around it.
              col *= mix(1.0, 0.35 + 0.65 * smoothstep(0.004, 0.02, abs(q - 0.1)) * (q < 0.1 ? 1.5 : 1.0), smoothstep(0.6, 0.9, abs(n.x)));
            }
          } else col = metal(STEEL, n, rd, 0.25, 0.15);
        }
      }
      // The pinion shaft runs in front of the drums.
      vec2 rod = tube(ro, rd, axis(), 0.042);
      if (rod.x < best) {
        vec3 p = ro + rd * rod.x;
        vec3 n = vec3(0, (p.yz - axis()) / 0.042);
        col = metal(STEEL, n, rd, 0.12, 0.3 + 0.7 * through(p, key, 0.2));
      }
    }
  }

  if (!hit) {
    // Soft shadow: the outline of the case projected from several heights, softer the higher it is.
    float sh = 0.0;
    vec2 slide = key.xy / key.z;
    for (int i = 0; i < 8; i++) {
      float h = 0.03 + float(i) * 0.27;
      float k = 0.06 + h * 0.46;
      sh = max(sh, smoothstep(k, -k * 1.25, rbox(gp.xy + slide * h * 0.8 - body.xy, body.zw - 0.05, 0.3)) * (0.8 - 0.12 * h));
    }
    float amb = smoothstep(0.55, -0.1, rbox(gp.xy - body.xy, body.zw, 0.3)) * 0.3;
    // Lever: a thin shadow that slides with it.
    float x0 = xl + 0.2;
    vec2 tip = lever.yx * 1.36, bh = vec2(-BACK, tip.y - BACK);
    vec2 A = vec2(x0, 0.0) - slide * bh.x * 0.8, B = vec2(x0, tip.x) - slide * bh.y * 0.8;
    float u = clamp(dot(gp.xy - A, B - A) / dot(B - A, B - A), 0.0, 1.0);
    float ld = length(gp.xy - mix(A, B, u));
    sh = max(sh, smoothstep(0.32, 0.0, ld - 0.03) * 0.3);
    sh = max(sh, smoothstep(0.5, -0.05, length(gp.xy - B) - 0.12) * 0.36);
    float dark = clamp(1.0 - (1.0 - sh) * (1.0 - amb), 0.0, 1.0);
    vec3 tint = groundTint * mix(vec3(1), vec3(0.34, 0.2, 0.2), dark);
    o = opaque > 0.5 ? vec4(tint, 1.0) : vec4(vec3(0.05, 0.012, 0.016) * dark * 0.62, dark * 0.62);
    return;
  }
  col = col / (1.0 + max(max(col.r, col.g), col.b) * 0.12);
  o = vec4(col, 1.0);
}`;
