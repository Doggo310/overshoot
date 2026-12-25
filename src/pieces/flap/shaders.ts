import { glslKit } from '../../core';

/** Sizes of a cell with a leaf as the unit of length. Everything that has to agree on them reads them here. */
export const flapForm = { hinge: 0.011, side: 0.05, top: 1.17, foot: 1.19, mask: 0.1, gapX: 0.10, gapY: 0.20, drum: 0.5, steps: 44 };
const F = flapForm;
const n = (v: number) => v.toFixed(5);

/**
 * The whole board in one pass. A ray meets the steel face, looks into one window, and is compared with at most three
 * falling leaves there. A leaf is a line in the plane across its hinge, and so is the lamp, which is long: how much
 * light arrives anywhere is a difference of two cosines, soft shadows included. The shutter is a sum over the way of
 * the leaf in which every part covers all the ground between it and the next, so no single leaf can be counted.
 */
export const flapFrag = `#version 300 es
precision highp float;
precision highp sampler2DArray;
out vec4 o;
uniform highp sampler2D cells;       // four texels per cell: what stands, and three leaves on their way
uniform sampler2DArray type;
uniform vec4 grid;                   // columns, rows, left edge, top edge of the first cell
uniform vec4 room;                   // half a leaf's width, pitch across, pitch down, texels per leaf
uniform vec3 eye, camR, camU, camF;
uniform vec4 lens;                   // tangents of half the view across and up, size of a pixel at distance 1, blur of the lens
uniform float focus, samples, busy;    // busy: 0 while every drum stands
uniform vec4 lamp;                   // from this angle to that one, measured from straight up; power; softness of the sheen
uniform vec4 pool;                   // where its light is centred, and how far it reaches
uniform vec4 flag;                   // the edge of a board held into the light: its direction, where it runs, how soft
uniform vec3 ink, leaf, accent, steel;
uniform float off;                   // 1 = out of service
uniform vec3 look;                   // sheen of the plastic; how unevenly leaves hang; fill light
uniform vec4 caret;                  // first and last cell of the keyboard's place (column, row); 0 cells when it is elsewhere
const float HINGE = ${n(F.hinge)}, SIDE = ${n(F.side)}, TOP = ${n(F.top)}, FOOT = ${n(F.foot)}, MASK = ${n(F.mask)}, DRUM = ${n(F.drum)}, STEP = ${n((2 * Math.PI) / F.steps)};
const float PI = 3.14159265, HALF = 1.57079633;
${glslKit}
float over(float d, float px) { return clamp(d / px + 0.5, 0.0, 1.0); }
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/* The fine tooth of sand-blasted plastic, -1 to 1. It belongs to the leaf, and is gone before it could shimmer. */
float tooth(vec2 p, float px) {
  float t = 0.0;
  if (px < 0.010) {
  p *= 110.0;
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  t = (a * 2.0 - 1.0) * (1.0 - smoothstep(0.004, 0.010, px));
  }
  return t;
}
/* Light on a surface that faces the angle a (from straight up, towards the viewer), from all of the lamp. */
float full(float a) { return sin(clamp(lamp.y - a, -HALF, HALF)) - sin(clamp(lamp.x - a, -HALF, HALF)); }
/* What a satin surface facing a shows of the lamp to somebody who looks from the angle v. */
float sheen(float a, float v) {
  float r = 2.0 * a - v, d = max(max(r - lamp.y, lamp.x - r), 0.0) / lamp.w;
  return exp(-d * d);
}
float firm(float v) { return abs(v) < 0.004 ? (v < 0.0 ? -0.004 : 0.004) : v; }
/* From when to when, 0 to 1, something on its way from a to b is between lo and hi. */
vec2 share(float a, float b, float lo, float hi) {
  float w = b - a; w = abs(w) < 0.00001 ? 0.00001 : w;
  vec2 k = clamp(vec2(lo - a, hi - a) / w, 0.0, 1.0);
  return vec2(min(k.x, k.y), max(k.x, k.y));
}
/* The printed plastic: x across the leaf, y from -1 to 1. */
vec3 printed(float code, vec2 p, float lod) {
  float id = floor(code * 0.5 + 0.01), red = code - 2.0 * id;
  float c = id > 0.5 ? textureLod(type, vec3(p.x / room.x * 0.5 + 0.5, 0.5 - p.y * 0.5, id), lod).r : 0.0;
  float crisp = clamp(-lod, 0.0, 2.0);
  c = mix(c, smoothstep(0.5 - 0.5 / (1.0 + crisp), 0.5 + 0.5 / (1.0 + crisp), c), min(crisp, 1.0));
  return mix(mix(leaf, accent, step(0.5, red)), ink, c);
}
/* Outline of a leaf: r from the hinge, notched at both ends of it. */
float outline(vec2 p, float px) {
  float x = abs(p.x), notch = 1.0 - over(x - (room.x - 0.055), px) * over(0.10 - p.y, px);
  vec2 q = vec2(x - room.x, p.y - 1.0) + 0.045;
  return over(0.045 - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0), px) * over(p.y - HINGE, px) * notch;
}
float pane(vec2 p) {
  vec2 q = abs(vec2(p.x, p.y - (TOP - FOOT) * 0.5)) - vec2(room.x + SIDE, (TOP + FOOT) * 0.5) + 0.05;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.05;
}
void main() {
  vec2 s = gl_FragCoord.xy * lens.z - lens.xy;
  vec3 D = normalize(camF + camR * s.x + camU * s.y);
  float hit = (MASK - eye.z) / D.z;
  vec3 P = eye + D * hit;
  float px = hit * lens.z + lens.w * abs(hit - focus);
  float falloff = exp(-dot((P.xy - pool.xy) * pool.zw, (P.xy - pool.xy) * pool.zw));
  falloff *= mix(0.30, 1.0, smoothstep(-flag.w, flag.w, flag.z - dot(P.xy, flag.xy)));
  float power = lamp.z * falloff, view = atan(-D.z, -D.y);
  float bright = cos(lamp.x), dim = cos(lamp.y), base = bright - dim;

  /* 1. what stands still, seen through the window the ray goes into */
  vec2 at = vec2((P.x - grid.z) / room.y, (grid.w - P.y) / room.z), cell = floor(at);
  vec2 mid = vec2(grid.z + (cell.x + 0.5) * room.y, grid.w - cell.y * room.z - TOP - ${n(F.gapY / 2)});
  float inside = step(0.0, cell.x) * step(0.0, cell.y) * step(cell.x, grid.x - 0.5) * step(cell.y, grid.y - 0.5);
  vec2 p = P.xy - mid, q = p - D.xy / D.z * MASK;       // on the steel, and behind it on the leaves
  float frame = inside > 0.5 ? pane(p) : 1.0, open = over(-frame, px);
  ivec2 slot = ivec2(clamp(cell, vec2(0.0), grid.xy - 1.0));
  vec4 still_ = inside > 0.5 ? texelFetch(cells, ivec2(slot.x * 4, slot.y), 0) : vec4(0.0);

  /* 2. leaves on their way: this window, and the ones whose leaves may lean into the ray */
  vec3 moved = vec3(0.0);
  float veil = 0.0, lit = base, litSteel = base;
  vec2 done = vec2(-9.0);
  float steps = samples, chance = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  for (int k = 0; k < 3; k++) {
    if (busy < float(k) + 0.5) break;
    float z = k == 0 ? MASK : (k == 1 ? 0.95 : 0.5);
    vec2 h = P.xy + D.xy / D.z * (z - MASK), c = floor(vec2((h.x - grid.z) / room.y, (grid.w - h.y) / room.z));
    bool good = c.x >= 0.0 && c.y >= 0.0 && c.x < grid.x && c.y < grid.y && (k == 0 || (c != cell && c != done));
    if (k == 1) done = c;
    if (good) {
      ivec2 here = ivec2(int(c.x) * 4, int(c.y));
      vec4 A = texelFetch(cells, here + ivec2(1, 0), 0);
      if (A.z < 0.0) { if (k == 0) lit = litSteel = base; continue; }
      vec4 B = texelFetch(cells, here + ivec2(2, 0), 0), C = texelFetch(cells, here + ivec2(3, 0), 0);
      vec2 m = vec2(grid.z + (c.x + 0.5) * room.y, grid.w - c.y * room.z - TOP - ${n(F.gapY / 2)});
      vec3 O = vec3(eye.xy - m, eye.z);
      vec2 mine = P.xy - m;
      float own = mine.y - D.y / D.z * MASK;           // height above this hinge, on the standing leaves
      float seen = k == 0 ? open : over(-pane(mine), px);
      float way = max(max(A.w - A.z, B.w - B.z), C.w - C.z);
      float count = way < 0.01 ? 1.0 : clamp(ceil(way * steps * 1.15), steps > 10.0 ? 6.0 : 2.0, steps);
      vec3 sum = vec3(0.0);
      float cover = 0.0, sumLit = 0.0, sumSteel = 0.0;
      // Directions of the three leaves when the shutter opens, and how far each turns from one part of it to the next.
      vec3 run3 = vec3(A.w - A.z, B.w - B.z, C.w - C.z) / count, now = vec3(A.z, B.z, C.z) + run3 * chance * 0.8 * step(1.5, count);
      vec3 cs = cos(now), sn = sin(now), dc = cos(run3), ds = sin(run3);
      for (int i = 0; i < 16; i++) {
        if (float(i) >= count) break;
        vec3 cs1 = cs * dc - sn * ds, sn1 = sn * dc + cs * ds, angle = now + run3 * (float(i) + 0.5);
        vec3 col = vec3(0.0);
        float a = 0.0, dark = own > 0.0 ? dim : bright, darkSteel = bright;
        for (int j = 0; j < 3; j++) {
          // Above the hinge the leaf that has fallen farther is in front, below it the other one.
          vec3 pick = j == 1 ? vec3(0.0, 1.0, 0.0) : ((j == 0) == (own > 0.0) ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0));
          vec4 L = A * pick.x + B * pick.y + C * pick.z;
          float turn = dot(angle, pick);
          if (L.w > 0.0) {
            // Where the ray meets the leaf at both ends of this part of the shutter.
            vec2 d0 = vec2(dot(cs, pick), dot(sn, pick)), d1 = vec2(dot(cs1, pick), dot(sn1, pick)), d = normalize(d0 + d1), f = vec2(-d.y, d.x);
            // Most rays pass above or below the whole sweep.
            float s0 = d0.x - d0.y * D.y / D.z, s1 = d1.x - d1.y * D.y / D.z;
            if (own > min(0.0, min(s0, s1)) - 0.04 && own < max(0.0, max(s0, s1)) + 0.04) {
            float l0 = firm(D.z * d0.x - D.y * d0.y), l1 = firm(D.z * d1.x - D.y * d1.y), low = firm(dot(D.yz, f));
            float f0 = (O.y * d0.y - O.z * d0.x) / l0, f1 = (O.y * d1.y - O.z * d1.x) / l1, far = -dot(O.yz, f) / low;
            vec3 H0 = O + D * f0, H1 = O + D * f1, H = O + D * far;
            float r0 = dot(H0.yz, d0), r1 = dot(H1.yz, d1), r = clamp(dot(H.yz, d), -4.0, 4.0);
            // The share of that time in which it is there: between its sides, and between hinge and tip.
            vec2 sx = share(H0.x, H1.x, -room.x, room.x), sr = share(r0, r1, HINGE, 1.0), sz = share(H0.z, H1.z, MASK, 9.0);
            float foot = px / abs(low), rush = step(px, abs(H1.x - H0.x) + abs(r1 - r0) * 0.5), swept = min(abs(r1 - r0), 0.7);
            float fast = max(min(sx.y, sr.y) - max(sx.x, sr.x), 0.0);
            float slow = over(room.x - abs(H.x), px) * over(1.0 - r, foot) * over(r - HINGE, foot);
            float cov = l0 * l1 > 0.0 ? mix(slow, fast, rush) : 0.0;
            cov *= 1.0 - over(abs(H.x) - (room.x - 0.055), px) * over(0.10 - r, foot);
            float before = clamp((H.z - MASK) / 0.02 + 0.5, 0.0, 1.0);
            before = mix(before, sz.y - sz.x, step(0.02, abs(H1.z - H0.z)));
            cov *= mix(seen, 1.0, before);
            if (cov > 0.002) {
            bool front = low < 0.0;
            float face = front ? turn + HALF : turn - HALF;
            float lod = log2(max(max(px, max(swept, min(abs(H1.x - H0.x), 0.7)) * 0.7) * room.w, 0.06));
            vec3 paint = printed(front ? L.x : L.y, vec2(H.x, front ? r : -r), lod);
            float e = max(full(face), 0.0) * power;
            paint = paint * (e + look.z) + sheen(face, view) * power * look.x * (1.0 + 0.16 * tooth(vec2(H.x, r) + L.x, max(px, swept)));
            col = mix(col, paint, cov); a = mix(a, 1.0, cov);
            }
            // Its cut edge: a hair wide, polished, and the first thing the lamp finds.
            float reach = length(D.yz), m0 = (d0.x - O.y) * D.z - (d0.y - O.z) * D.y, m1 = (d1.x - O.y) * D.z - (d1.y - O.z) * D.y;
            float thin = 0.011, wide = max(max(thin, px), abs(m1 - m0) / reach);
            float rim = over(0.5 * wide - abs(m0 + m1) * 0.5 / reach, px) * thin / wide * over(room.x - 0.03 - abs(H.x), px) * mix(seen, 1.0, smoothstep(MASK - 0.02, MASK + 0.02, d.y));
            if (rim > 0.002) {
              float glint = (max(full(turn), 0.0) * 0.8 + 0.04) * power;
              col = mix(col, vec3(glint), rim); a = mix(a, 1.0, rim);
            }
            }
            /* its shadow on what stands behind it */
            vec2 g = vec2(d.x - own, d.y);
            float cosTip = g.x / max(length(g), 0.0001);
            dark = own > 0.0 ? max(dark, cosTip) : min(dark, cosTip);
            vec2 w = vec2(d.x - mine.y, d.y - MASK);
            darkSteel = w.y > 0.0 && mine.y < 0.0 ? min(darkSteel, w.x / max(length(w), 0.0001)) : darkSteel;
          }
        }
        sum += col; cover += a;
        sumLit += own > 0.0 ? max(bright - dark, 0.0) : max(dark - dim, 0.0);
        sumSteel += max(darkSteel - dim, 0.0);
        cs = cs1; sn = sn1;
      }
      if (k == 0) { lit = sumLit / count; litSteel = sumSteel / count; }
      float ca = cover / count;
      moved = moved * (1.0 - ca) + sum / count;
      veil = veil * (1.0 - ca) + ca;
    }
  }

  /* 3. light on the standing leaves: the upper lip of the window takes its share */
  float lipY = TOP - q.y, lip = lipY / sqrt(lipY * lipY + MASK * MASK);
  float side = 0.62 + 0.38 * smoothstep(0.0, 0.16, room.x + SIDE - abs(q.x));
  vec3 back = vec3(0.0);
  if (open > 0.0) {
    float top = step(0.0, q.y), code = q.y > 0.0 ? still_.x : still_.y;
    float card = outline(vec2(q.x, abs(q.y)), px);
    float e = min(lit, max(lip - dim, 0.0)) * power * side;
    // No two leaves hang quite alike: each shows a little more or less of the lamp.
    float hang = (hash(vec2(cell) * 3.7 + vec2(code, top * 5.0)) - 0.5) * look.y;
    vec3 paint = vec3(0.0);
    if (card > 0.0) {
    paint = printed(code, q, log2(max(px * room.w, 0.06)));
    paint = (paint * (e + look.z) + sheen(HALF + hang, view) * power * look.x * clamp(lit / max(base, 0.001), 0.0, 1.0) * side * (1.0 + 0.16 * tooth(q + code, px)));
    }
    // The upper edge of the standing leaf is lit from above, the lower one of the hanging leaf is not.
    float brim = clamp(1.0 - abs(q.y - 1.0 + 0.004) / max(px, 0.008), 0.0, 1.0) * min(0.010 / max(px, 0.010), 1.0);

    if (card < 1.0) {
    /* behind it the rest of the drum: every leaf stands one step farther round */
    vec3 plastic = mix(leaf, accent, step(0.5, code - 2.0 * floor(code * 0.5 + 0.01)));
    float beyond = max(abs(q.y) - 1.0, 0.0), round_ = asin(min(beyond / DRUM, 1.0)) / STEP;
    float turn = top > 0.5 ? round_ + still_.z : round_ - still_.z, part = fract(turn), size = STEP * DRUM;
    float leafIn = over(room.x - abs(q.x), px);
    float deep = 0.25 + 0.75 * exp(-beyond * 5.0);
    vec3 pile;
    if (top > 0.5) {
      float line = clamp(1.0 - min(part, 1.0 - part) * size / max(px, 0.009), 0.0, 1.0) * min(0.012 / max(px, 0.012), 1.0);
      pile = plastic * (0.35 * e + look.z) + line * full(0.0) * power * 0.55 * smoothstep(0.0, 0.10, lipY);
    } else {
      float under = part * size, reach = under / sqrt(under * under + 0.0016);
      pile = plastic * (max(min(reach, lip) - dim, 0.0) * power * 1.5 + look.z) + 0.02 * power * smoothstep(1.0 - max(px / size, 0.18), 1.0, part);
    }
    pile = mix(pile, plastic * (0.3 * e + look.z) + 0.012 * power, still_.w) * deep;
    pile *= leafIn;
    // The axle shows at both ends of the hinge.
    float pin = over(0.052 - abs(q.y), px) * over(room.x + SIDE - abs(q.x), px);
    float turned = clamp(q.y / 0.052, -1.0, 1.0);
    vec3 rod = steel * (0.15 + 1.6 * power * max(0.0, 0.25 + 0.75 * turned) * base) * side;
    back = mix(mix(pile * step(0.001, beyond), rod * 0.55, pin * (1.0 - step(0.001, beyond))), paint, card);
    } else back = paint;
    back += brim * top * full(0.0) * power * 0.6 * over(room.x - abs(q.x), px);
    /* the cut of the window, where the steel is folded in */
    float wall = pane(q), cut = over(wall, px);
    float lean = q.y > 0.0 ? 0.0 : smoothstep(FOOT - 0.09, FOOT - 0.01, -q.y);
    back = mix(back, steel * (0.03 + lean * full(0.35) * power * 0.9), cut);
  }

  /* 4. the steel face */
  vec3 c = back;
  if (open < 1.0) {
  float bevel = 0.026, onBevel = 1.0 - over(frame - bevel, px);
  vec2 g = vec2(p.x, p.y - (TOP - FOOT) * 0.5) / vec2(room.x + SIDE, (TOP + FOOT) * 0.5);
  float upDown = step(abs(p.x) - (room.x + SIDE), abs(p.y - (TOP - FOOT) * 0.5) - (TOP + FOOT) * 0.5);
  float tilt = HALF + 0.85 * sign(g.y) * upDown;
  vec3 plate = steel * (litSteel * power + look.z) + sheen(HALF, view) * power * look.x * 0.8;
  vec3 fold = steel * (max(full(tilt), 0.0) * power * 1.6 + look.z) + sheen(tilt, view) * power * 0.10;
  c = mix(plate, fold, onBevel);
  // One seam between two rows of modules.
  float seam = abs(fract(at.y + 0.5) - 0.5) * room.z;
  c *= 1.0 - 0.75 * clamp(1.0 - seam / max(px, 0.008), 0.0, 1.0) * min(0.012 / px, 1.0) * inside;
  }

  /* 5. the place of the keyboard: the window it writes into next is framed in the signal colour */
  if (caret.z >= caret.x) {
    vec2 a = vec2(grid.z + caret.x * room.y, grid.w - caret.y * room.z), b = vec2(grid.z + (caret.z + 1.0) * room.y, a.y - room.z);
    vec2 h = abs(P.xy - 0.5 * (a + b)) - 0.5 * abs(b - a) + ${n(F.gapX / 2 - 0.04)};
    float d = max(h.x, h.y), t = max(0.055, 2.0 * px);
    float ring = over(d, px) * over(t - d, px) * caret.w;
    c = mix(c, accent, ring);
  }
  c = mix(c, back, open);
  c = c * (1.0 - veil) + moved;
  c *= 1.0 - 0.55 * off;
  c = mix(c, 0.80 + 0.20 * (1.0 - exp(-(c - 0.80) / 0.20)), step(0.80, c));
  o = vec4(toSrgb(c) + dither(gl_FragCoord.xy), 1.0);
}`;
