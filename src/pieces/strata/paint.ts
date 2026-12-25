import { glslKit } from '../../core';
import { STRATA_MAX } from './plan';

/**
 * One ray per pixel, straight down through the stack. Every sheet is a plane with a hole, and every hole is the same
 * distance field cut at another height, so where the ray lands, what stands in the way of the light and how much sky is
 * left are all questions to one texture.
 *
 * Two programs from one text. While the sheets lie, the holes shrink steadily downwards and the ray can jump straight
 * to the sheet it hits. While they are being pulled away nothing is certain and it has to climb down one by one.
 *
 * Every question is asked in one place only, inside a loop: some drivers work through both sides of every branch, and
 * for them the length of the text is the price of the picture.
 */
export const strataFrag = (pulled: boolean) => `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 o;
const int MOST = ${STRATA_MAX};
uniform vec4 sheet[MOST + 1]; // half width of the hole beyond the letter; how far that moves in one exposure; how far the sheet is pulled; and moves
uniform vec2 halfs, home, box, eye, sun, pull, finger, shear;
uniform float px, zoom, count, lying;   // sheets in all; how many of them, from the top, are not being pulled
uniform float gap, thick, bevel, soft, block, ledge, open_, pitch, ajar, press, tooth, hasWord, lens, slope, every;
uniform vec3 paper, ground, core;
uniform vec2 reach;           // steps of the list for one unit of the world, and the last one
uniform sampler2D field, fibre, stair;
${glslKit}

/* Distance to the letters. */
float sdf(vec2 q) {
  vec2 a = max(abs(q) - box, 0.0);
  return mix(9.0, textureLod(field, vec2(q.x, -q.y) / box * 0.5 + 0.5, 0.0).r + 2.0 * (a.x + a.y), hasWord);
}
float cover(float d, float w) { return clamp(0.5 + d / w, 0.0, 1.0); }
/* The knife goes in at a slant: how much narrower the hole is at the bottom of a sheet than at the top. */
float slant(float r) { return min(bevel, bevel * 0.5 + max(r, 0.0) * 0.5); }

float dent;   // how far the paper is pushed down here
float wide;   // and how much further the holes stand open
vec2 lean;    // how the ray drifts sideways on its way down
vec2 lamp;    // the way to the lamp, for every unit of height

float rim(float k) { return sheet[int(k + 0.5)].x + wide; }

/* Which sheet does one meet this far out from the letter? Asked of a list, counted on between two rims. */
float level(float s) { return texelFetch(stair, ivec2(clamp((s - wide) * reach.x, 0.0, reach.y), 0), 0).r; }
${pulled ? `
/* The hole of a sheet that is pulled. The other half of a sheet is the next page: cut, but nothing has moved yet. */
float hole(vec2 q, float slip) {
  q -= pull * slip;
  return max(sdf(q), dot(q, pull) < -0.5 * pitch ? 9.0 : -9.0);
}
` : ''}
/*
 From a place at depth z: how much of the lamp, how much of the room. The sheets just above draw the sharp shadows, the
 ones far up only soft ones, so while it plays those are asked more and more
 sparsely. A standing picture asks them all.
*/
vec2 light(vec2 q, float z, float sd, float above) {
  float lit = 1.0, rise = 0.0;
  for (int n = 0; n < MOST; n++) {
    if (every < 0.5 && n >= 3) break;
    float i = above - (every > 0.5 ? float(n) : float(n * (n + 1)) * ${pulled ? '0.5' : '1.0'});
    if (i < -0.5 || lit < 0.01) break;
    float h = z - i * gap;
    vec4 s = sheet[int(i + 0.5)];
    float r = s.x + wide, w = soft * h * (0.6 + slope) + s.y + px * 0.6 + gap * slope * mix(float(n) * 0.9, min(float(n), 3.0) * 0.25, every);
${pulled ? `    float d = hole(q + lamp * h, s.z) - r;
    rise = max(rise, h / max(s.z == 0.0 ? r - sd : slope * h * 0.6 - d, h * 0.05));
    lit = min(lit, 1.0 - smoothstep(-w, w + s.w * 0.25, d));`
    : `    rise = max(rise, h / max(r - sd, h * 0.05));
    lit = min(lit, 1.0 - smoothstep(-w, w, sdf(q + lamp * h) - r));`}
  }
  return vec2(lit, 1.0 / sqrt(1.0 + rise * rise));
}

/* A lit, open sheet is exactly the colour of the paper. */
float tone(vec2 l, float fog) { return 0.73 * l.x * (0.90 + 0.10 * l.y) + 0.27 * (0.25 + 0.75 * l.y) * fog; }

/* The cut itself, the thickness of the paper: bright where it turns to the lamp. */
float cut(vec2 l, float face) { return 0.20 * (0.4 + 0.6 * l.y) + 0.12 * (0.5 + 0.5 * face) + 0.95 * l.x * max(face + 0.10, 0.0); }

/* How far the cut turns to the lamp: 1 straight at it, -1 away from it. d is the distance at q. */
float facing(vec2 q, float d) {
  float e = max(px, 0.003);
  return clamp((d - sdf(q + lamp / max(slope, 1e-3) * e)) / e, -1.0, 1.0);
}

/* Fibres under a raking lamp. */
float grain(vec2 q, float seed) { return 1.0 + tooth * dot(texture(fibre, q * 0.9 + vec2(seed * 0.37, seed * 0.71)).rg - 0.5, sun); }

void main() {
  vec2 p = (uv * 2.0 - 1.0) * halfs * zoom - home;
  vec2 f = p - finger;
  float g = press * exp(-dot(f, f) * 7.0);
  dent = g * 0.10; wide = g * 0.13;
  lean = (p - eye) * lens - shear;
  lamp = sun + shear;
  float bottom = ${pulled ? 'lying * gap' : 'block < 0.0 ? count * gap + thick : block'};
  float near = sdf(p + lean * dent);
  vec3 x = vec3(0.0);
  float T = 1.0, sum = 0.0;

  /* Which sheet does the ray meet? Guess from above, look from that depth, and with what was learnt there guess again. */
  float j = min(ceil(level(near)), lying), zb = 0.0, sb = near, m = 0.0;
  for (int n = 0; n < 3; n++) {
    zb = j < lying ? j * gap : bottom;
    sb = sdf(p + lean * (zb + dent));
    m = (sb - near) / max(zb, gap * 0.5);
    float c = level(near + m * level(sb) * gap);
    c = min(ceil(level(near + m * c * gap)), lying);
    if (c == j || n == 2) break; // j, zb and sb always belong together
    j = c;
  }
${pulled ? `
  /* From the sheet above that one downwards, one after the other: the three that show most of themselves. */
  vec4 hits[3];
  hits[0] = vec4(0.0); hits[1] = vec4(0.0); hits[2] = vec4(0.0);
  float was = near, zw = 0.0, k = max(j - 3.0, 0.0);
  for (int i = 0; i <= MOST + 1; i++) {
    if (k > count || T < 0.004) break;
    float z = k * gap;
    vec4 s = sheet[int(k + 0.5)];
    vec2 q = p + lean * (z + dent);
    float r = s.x + wide, w = px + s.y, d = hole(q, s.z), c = 1.0, side = 0.0;
    if (k < count) {
      c = cover(d - r, w);
      /* the mean over the way it goes while the shutter is open */
      float run = s.w, in_ = slant(s.x) + (s.z == 0.0 ? (d - was) * thick / max(z - zw, gap) : 0.0);
      bool moves = run > px && abs(d - r) < run * 0.5 + w + bevel;
      side = cover(d - r + in_, w);
      vec2 blur = vec2(0.0);
      float part = run / 6.0, fine = max(part, w); // each ramp exactly as wide as the way to the next: no copies to count
      for (int n = 0; n < 6; n++) {
        if (!moves) break;
        float e = hole(q, s.z + (float(n) - 2.5) * part) - r;
        blur += vec2(cover(e, fine), cover(e + in_, fine)) / 6.0;
      }
      if (moves) { c = blur.x; side = blur.y; }
      side = max(side - c, 0.0);
    }
    was = d; zw = z;
    if (i == 0 && k > 0.5 && c > 0.99) { k = 0.0; was = near; zw = 0.0; continue; } // too deep: something above is in the way
    vec4 hit = vec4(T * c, T * side, d, k);
    T *= 1.0 - c - side;
    if (hit.x + hit.y > 0.004) { if (hits[0].w == 0.0 && hits[0].x + hits[0].y == 0.0) hits[0] = hit; else if (hits[1].x + hits[1].y == 0.0) hits[1] = hit; else if (hit.x + hit.y > hits[2].x + hits[2].y) hits[2] = hit; }
    k += 1.0;
  }
  float face = facing(p + lean * (hits[0].w * gap + dent) - pull * sheet[int(hits[0].w + 0.5)].z, hits[0].z);
  for (int n = 0; n < 3; n++) {
    vec4 hit = hits[n];
    if (hit.x + hit.y < 0.004) break;
    float k = hit.w, z = k * gap;
    vec4 s = sheet[int(k + 0.5)];
    vec2 q = p + lean * (z + dent), l = light(q, z, hit.z, k - 1.0);
    q -= pull * s.z;
    /* the next page: its letters are cut out and lie a little low in their holes */
    bool fresh = k < count && dot(q, pull) < -0.5 * pitch;
    if (fresh) q += pull * pitch;
    float d = sdf(q), h = ajar * gap;
    // Only near an outline: the middle of a letter is as flat as the page.
    fresh = fresh && d < px + s.w && d > -s.w - h * (4.0 + slope + soft) - px * 3.0;
    float taps = s.w > px * 1.5 ? 5.0 : 1.0, dark = 0.0, line = 0.0;
    for (int i = 0; i < 5; i++) {
      if (!fresh || float(i) >= taps) break;
      vec2 v = q + pull * s.w * ((float(i) + 0.5) / taps - 0.5);
      float e = sdf(v), fine = px + s.w / taps, w = soft * h * (0.6 + slope) + fine * 0.6;
      float under = cover(-e - slant(0.0), fine);
      line += cover(-e, fine) - under;
      dark += under * smoothstep(-w, w, sdf(v + sun * h));
    }
    l.x *= 1.0 - dark / taps;
    hit.xy = vec2(hit.x * (1.0 - line / taps), hit.y + hit.x * line / taps);
    x += (hit.x * (k < count ? paper : ground) * tone(l, k < count ? exp(-z * 4.4) : 1.0) + hit.y * core * cut(l, face)) * grain(q, k);
    sum += hit.x + hit.y;
  }
  x /= max(sum, 1e-3);` : `
  float above = j < lying ? j - 1.0 : ledge, za = above * gap;
  float sa = above < -0.5 ? sb : sdf(p + lean * (za + dent));
  /* Where walls lean over or two letters meet, the guess can be wrong: then one by one. */
  bool good = (above < -0.5 || sa < rim(max(above, 0.0)) + px) && (j >= lying || sb > rim(j) - px);
  for (int i = 0; i <= MOST; i++) {
    if (good) break;
    float k = float(i), s = sdf(p + lean * ((k > ledge ? bottom : k * gap) + dent));
    good = k > ledge || s >= sheet[i].x + wide;
    sa = i == 0 ? s : sb; sb = s;
    j = k > ledge ? lying : k; above = k - 1.0;
    za = above * gap; zb = j < lying ? j * gap : bottom;
  }
  float steep = above < -0.5 ? m : (sb - sa) / max(zb - za, 1e-4);

  /* That sheet, what shows of the one above it, and what shows through: a pixel on an edge sees all three. */
  bool lip = above > -0.5 && sa > rim(max(above, 0.0)) - bevel - px * 2.0 - abs(steep) * thick;
  float k = lip ? above : j, z = lip ? za : zb, sd = lip ? sa : sb, face = facing(p + lean * (z + dent), sd);
  for (int n = 0; n < 3; n++) {
    if (T < 0.004) break;
    bool last = k >= lying;
    vec4 s = sheet[int(min(k, count) + 0.5)];
    float r = s.x + wide, w = px + s.y;
    float top = last ? T : T * cover(sd - r, w);
    float side = (T - top) * cover(sd + steep * thick - r + slant(s.x), w);
    vec2 q = p + lean * (z + dent), l = vec2(1.0);
    if (top + side > 0.004) l = light(q, z, sd, last ? ledge : k - 1.0);
    vec3 c = paper * tone(l, exp(-z * 4.4));
    /* in the letter lies the block that was cut out, on its way down, and under it the ground */
    if (last) c = mix(c, ground * tone(l, 1.0), block < 0.0 ? 1.0 : cover(open_ - sd, px * 2.0));
    x += (top * c + side * core * cut(l, face)) * grain(q, last ? 5.0 : k);
    T -= top + side;
    float next = lip && n == 0 ? j : k + 0.5 > ledge ? lying : k + 1.0, deeper = next < lying ? next * gap : bottom;
    sd = lip && n == 0 ? sb : sd + steep * (deeper - z);
    k = next; z = deeper;
  }`}
  /* a dent is a slope: one side turns to the lamp */
  x *= 1.0 + clamp(dot(f, sun) * g * 1.5, -0.5, 0.35);
  o = vec4(toSrgb(min(x, 1.0)) + dither(gl_FragCoord.xy), 1.0);
}`;
