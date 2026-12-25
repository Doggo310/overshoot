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
uniform vec3 ring;                   // colour of the frame around the keyboard's place
uniform vec4 caret;                  // first and last cell of the keyboard's place (column, row); 0 cells when it is elsewhere
const float HINGE = ${n(F.hinge)}, SIDE = ${n(F.side)}, TOP = ${n(F.top)}, FOOT = ${n(F.foot)}, MASK = ${n(F.mask)}, DRUM = ${n(F.drum)}, STEP = ${n((2 * Math.PI) / F.steps)};
const float PI = 3.14159265, THIN = 0.011, HALF = 1.57079633;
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
  float chance = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  for (int k = 0; k < 3; k++) {
    if (busy < float(k) + 0.5) break;
    float z = k == 0 ? MASK : (k == 1 ? 0.95 : 0.5);
    vec2 h = P.xy + D.xy / D.z * (z - MASK), c = floor(vec2((h.x - grid.z) / room.y, (grid.w - h.y) / room.z));
    bool good = c.x >= 0.0 && c.y >= 0.0 && c.x < grid.x && c.y < grid.y && (k == 0 || (c != cell && c != done));
    if (k == 1) done = c;
    if (!good) continue;
    ivec2 here = ivec2(int(c.x) * 4, int(c.y));
    vec4 A = texelFetch(cells, here + ivec2(1, 0), 0);
    if (A.z < 0.0) continue;
    vec4 B = texelFetch(cells, here + ivec2(2, 0), 0), C = texelFetch(cells, here + ivec2(3, 0), 0);
    vec2 mine = P.xy - vec2(grid.z + (c.x + 0.5) * room.y, grid.w - c.y * room.z - TOP - ${n(F.gapY / 2)});
    float own = mine.y - D.y / D.z * MASK;             // height above this hinge, on the standing leaves
    vec3 there = step(0.0, vec3(A.w, B.w, C.w));

    /* their shadow on what stands behind them, at a few moments of the shutter */
    if (k == 0) {
      lit = litSteel = 0.0;
      float parts = min(samples, 3.0);
      for (int i = 0; i < 3; i++) {
        if (float(i) >= parts) break;
        vec3 turn = mix(vec3(A.z, B.z, C.z), vec3(A.w, B.w, C.w), (float(i) + 0.5 + chance * 0.5) / parts), cs = cos(turn), sn = sin(turn);
        vec3 g = cs - own, w = cs - mine.y, tip = g / sqrt(g * g + sn * sn + 0.00001), up = sn - MASK;
        vec3 rim = mix(vec3(bright), w / sqrt(w * w + up * up + 0.00001), there * step(0.0, up) * step(mine.y, 0.0));
        if (own > 0.0) {
          tip = mix(vec3(dim), tip, there);
          lit += max(bright - max(dim, max(tip.x, max(tip.y, tip.z))), 0.0);
        } else {
          tip = mix(vec3(bright), tip, there);
          lit += max(min(bright, min(tip.x, min(tip.y, tip.z))) - dim, 0.0);
        }
        litSteel += max(min(bright, min(rim.x, min(rim.y, rim.z))) - dim, 0.0);
      }
      lit /= parts; litSteel /= parts;
    }

    /* A leaf sweeps a half cylinder. The ray crosses it from one angle to another, and only a leaf that is between the two
       is ever in its way: how much of the shutter that takes is a difference of angles, and there is nothing to count. */
    float flat2 = dot(D.yz, D.yz), reach = sqrt(flat2), near = -(mine.y * D.y + MASK * D.z) / flat2;
    vec2 closest = vec2(mine.y, MASK) + D.yz * near;
    float away = length(closest), across = D.x < 0.0 ? min(D.x, -0.0001) : max(D.x, 0.0001);
    float halfWay = sqrt(max(1.0 - away * away, 0.0002) / flat2);
    vec2 sides = vec2(-room.x - px, room.x + px) - mine.x; sides /= across;
    float bed = -MASK / D.z;
    float f0 = max(near - halfWay, min(sides.x, sides.y)), f1 = min(min(near + halfWay, max(sides.x, sides.y)), bed);
    if (f1 <= f0 || away > 1.0 + px) continue;
    bool front = closest.x > 0.0;                        // above the hinge one sees the face of a leaf, below it the back
    float t0 = atan(MASK + D.z * f0, mine.y + D.y * f0), t1 = atan(max(MASK + D.z * f1, 0.0), mine.y + D.y * f1), tm = atan(MASK, mine.y);
    if (f1 >= bed) t1 += front ? -0.3 : 0.3;
    float lo = min(t0, t1), hi = max(t0, t1), seen = k == 0 ? open : over(-pane(mine), px);
    // In front of the steel nothing hides it, behind the steel it shows through its own window.
    vec2 free = f0 < 0.0 ? vec2(min(t0, tm), max(t0, tm)) : vec2(0.0, -1.0);
    float arm = mine.y * D.z - MASK * D.y, fade = over(1.0 - away, px);
    float fe = near - halfWay, tipY = mine.y + D.y * fe, tipZ = MASK + D.z * fe, tip = atan(max(tipZ, 0.0), tipY);
    float rimIn = over(room.x - 0.03 - abs(mine.x + D.x * fe), px) * THIN / max(THIN, px) * fade * mix(seen, 1.0, smoothstep(MASK - 0.02, MASK + 0.02, tipZ));
    float glint = (max(full(tip), 0.0) * 0.8 + 0.04) * power;
    vec3 col = vec3(0.0);
    float a = 0.0;
    for (int j = 0; j < 3; j++) {
      // Above the hinge the leaf that has fallen farther is in front, below it the other one.
      vec4 L = j == 1 ? B : ((j == 0) == front ? A : C);
      if (L.w > 0.0) {
        float am = 0.5 * (L.z + L.w), e = 0.5 * px * reach / max(abs(sin(am) * D.z + cos(am) * D.y), 0.25 * reach);
        float a0 = L.z - e, a1 = L.w + e, u0 = max(lo, a0), u1 = min(hi, a1), span = a1 - a0;
        if (u1 > u0) {
          float whole = (u1 - u0) / span, clear = max(min(u1, free.y) - max(u0, free.x), 0.0) / span;
          float cov = (clear + (whole - clear) * seen) * fade, way = u1 - u0;
          float r0 = clamp(arm / firm(cos(u0) * D.z - sin(u0) * D.y), -1.2, 1.2), r1 = clamp(arm / firm(cos(u1) * D.z - sin(u1) * D.y), -1.2, 1.2);
          float parts = clamp(ceil(way * 6.0), 1.0, samples), swept = max(abs(r1 - r0), abs((r1 * sin(u1) - r0 * sin(u0)) * D.x / D.z)) / parts;
          float lod = log2(max(max(px, min(swept, 0.5)) * room.w, 0.06));
          vec3 paint = vec3(0.0);
          float all = 0.0;
          if (cov > 0.002) {
          for (int i = 0; i < 6; i++) {
            if (float(i) >= parts) break;
            float turn = mix(u0, u1, (float(i) + 0.5 + chance * 0.45) / parts);
            float ct = cos(turn), st = sin(turn), r = clamp(arm / firm(ct * D.z - st * D.y), -1.2, 1.2), x = mine.x + D.x * (r * st - MASK) / D.z;
            float inLeaf = over(room.x - abs(x), px) * over(r - HINGE, px) * (1.0 - over(abs(x) - (room.x - 0.055), px) * over(0.10 - r, px));
            float face = front ? turn + HALF : turn - HALF;
            vec3 one = printed(front ? L.x : L.y, vec2(x, front ? r : -r), lod) * (max(full(face), 0.0) * power + look.z);
            one += sheen(face, view) * power * look.x * (1.0 + 0.16 * tooth(vec2(x, r) + L.x, max(px, swept)));
            paint += one * inLeaf; all += inLeaf;
          }
          cov *= all / parts;
          col = mix(col, paint / max(all, 0.001), cov); a = mix(a, 1.0, cov);
          }
        }
        // Its cut edge: a hair wide, polished, and the first thing the lamp finds. The ray meets it where it enters the half cylinder.
        float pass = max(abs(tipZ * D.z + tipY * D.y) / reach, 0.12), wide = 0.5 * max(THIN, px) / pass, soft = 0.5 * px / pass;
        float rim = max(min(tip + wide, L.w + soft) - max(tip - wide, L.z - soft), 0.0) / (L.w - L.z + 2.0 * soft);
        rim = min(rim, 1.0) * rimIn;
        col = mix(col, vec3(glint), rim); a = mix(a, 1.0, rim);
      }
    }
    moved = moved * (1.0 - a) + col;
    veil = veil * (1.0 - a) + a;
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

  /* 5. the place of the keyboard: the window it writes into next is framed */
  if (caret.z >= caret.x) {
    vec2 a = vec2(grid.z + caret.x * room.y, grid.w - caret.y * room.z), b = vec2(grid.z + (caret.z + 1.0) * room.y, a.y - room.z);
    vec2 h = abs(P.xy - 0.5 * (a + b)) - 0.5 * abs(b - a) + ${n(F.gapX / 2 - 0.04)};
    float d = max(h.x, h.y), t = max(0.055, 2.0 * px);
    c = mix(c, ring, over(d, px) * over(t - d, px) * caret.w);
  }
  c = mix(c, back, open);
  c = c * (1.0 - veil) + moved;
  c *= 1.0 - 0.55 * off;
  c = mix(c, 0.80 + 0.20 * (1.0 - exp(-(c - 0.80) / 0.20)), step(0.80, c));
  o = vec4(toSrgb(c) + dither(gl_FragCoord.xy), 1.0);
}`;
