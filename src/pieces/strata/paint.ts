import { glslKit } from '../../core';
import { STRATA_MAX } from './plan';

/**
 * One ray per pixel, straight down through the stack. Every sheet is a plane with a hole, and every hole is the same
 * distance field cut at another height, so where the ray lands, what stands in the way of the light and how much sky is
 * left are all questions to one texture. The holes shrink steadily downwards, so the ray can jump straight to the sheet
 * it hits.
 *
 * Every question is asked in one place only, inside a loop: some drivers work through both sides of every branch, and
 * for them the length of the text is the price of the picture.
 */
export const strataFrag = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 o;
const int MOST = ${STRATA_MAX};
uniform vec2 sheet[MOST + 1]; // half width of the hole beyond the letter; how far that moves in one exposure
uniform vec2 halfs, home, scale, eye, sun, finger;
uniform float px, zoom, count;
uniform float gap, thick, bevel, soft, block, ledge, open_, press, tooth, rough, sure, lens, slope, every;
uniform vec3 paper, ground, core;
uniform vec3 reach;           // the list: where it begins, steps for one unit of the world, the last one
uniform sampler2D field, fibre, stair;
${glslKit}

/* Distance to the letters. */
float sdf(vec2 q) { return textureLod(field, q * scale + 0.5, 0.0).r; }
float cover(float d, float w) { return clamp(0.5 + d / w, 0.0, 1.0); }
/* The knife goes in at a slant: how much narrower the hole is at the bottom of a sheet than at the top. */
float slant(float r) { return min(bevel, bevel * 0.5 + max(r, 0.0) * 0.5); }

float dent;   // how far the paper is pushed down here
float wide;   // and how much further the holes stand open
float noise;  // slow and uneven
vec2 lean;    // how the ray drifts sideways on its way down

/* To and fro between -1 and 1, once for every 1. */
float sway(float x) { return abs(fract(x) * 4.0 - 2.0) - 1.0; }

/* What the kit's toSrgb does, to a thousandth, with roots in place of powers: this runs on every pixel. */
vec3 encode(vec3 c) { vec3 a = sqrt(c), b = sqrt(a); return 0.662002687 * a + 0.684122060 * b - 0.323583601 * sqrt(b) - 0.0225411470 * c; }

/* No two sheets are cut the same: every edge wanders by a hair, in its own way. */
float rim(float k) { return sheet[int(k + 0.5)].x + wide + rough * sway(noise * 0.8 + k * 0.382); }

/* Which sheet does one meet this far out from the letter? Asked of a list, counted on between two rims. */
float level(float s) { return texelFetch(stair, ivec2(clamp((s - wide - reach.x) * reach.y, 0.0, reach.z), 0), 0).r; }

/*
 From a place at depth z: how much of the lamp, how much of the room. While it plays only two sheets are asked: the one
 just above draws the short sharp shadow, the topmost the long one; in a shaft one more, between them. A standing picture asks them all.
*/
vec2 light(vec2 q, float z, float at, float above) {
  float lit = 1.0, last = 1.0, rise = 0.0;
  for (int n = 0; n < MOST; n++) {
    if (every < 0.5 && n >= (sure > 0.5 ? 2 : 3)) break;
    float i = above - float(n);
    if (every < 0.5) i = floor(above * (1.0 - (sure > 0.5 ? 1.0 : 0.5) * float(n)));
    if (every < 0.5 && n > 0 && above < 0.5) break;
    if (i < -0.5 || lit < 0.01) break;
    // Paper never lies quite flat: the sheet above stands off a little more here, a little less there.
    float h = z - i * gap;
    h += min(h, gap) * 0.05 * sway(noise * 0.64 + i * 0.27);
    float r = rim(i), w = soft * h * (0.6 + slope) + sheet[int(i + 0.5)].y + px * 0.6 + gap * slope * 0.25 * min(float(n), 3.0);
    rise = max(rise, 0.6 * h / max(r - at, h * 0.05));
    // Between the shadows of two neighbours there is a wall, not a gap: together they are one soft edge, not a comb.
    float a = 1.0 - smoothstep(-w, w, sdf(q + sun * h) - r), least = min(last, a), m = max(1.0 - abs(last - a) * 1.6, 0.0);
    lit = min(lit, least * (1.0 - 0.6 * m * m * (1.0 - least)));
    last = a;
  }
  return vec2(lit, 1.0 / sqrt(1.0 + rise * rise));
}

/* A lit, open sheet is exactly the colour of the paper. */
float tone(vec2 l, float fog) { return 0.73 * l.x * (0.90 + 0.10 * l.y) + 0.27 * (0.25 + 0.75 * l.y) * fog; }

/* The cut itself, the thickness of the paper: bright where it turns to the lamp. */
float cut(vec2 l, float face) { return 0.20 * (0.4 + 0.6 * l.y) + 0.12 * (0.5 + 0.5 * face) + 0.95 * l.x * max(face + 0.10, 0.0); }

void main() {
  vec2 p = (uv * 2.0 - 1.0) * halfs * zoom - home;
  vec2 f = p - finger;
  float g = press * exp(-dot(f, f) * 7.0);
  dent = g * 0.10; wide = g * 0.13;
  lean = (p - eye) * lens;
  float bottom = block < 0.0 ? count * gap + thick : block;
  noise = (textureLod(fibre, p * 0.29, 1.0).r - 0.5) * 5.0;
  float sb = sdf(p + lean * dent), sa = sb;
  vec3 x = vec3(0.0);
  vec2 seen = vec2(1.0);
  float T = 1.0;

  /* Which sheet does the ray meet? The page itself is certain. Else guess from above, look from that depth, and with what was learnt there guess again. */
  bool page = sb >= rim(0.0) - bevel - px * 0.5; // its cut edge included
  float j = page ? 0.0 : ceil(level(sb)), zb = 0.0, was = 0.0, off = j;
  for (int n = 0; n < 3; n++) {
    if (page) break;
    zb = j < count ? j * gap : bottom;
    sb = sdf(p + lean * (zb + dent));
    float miss = ceil(level(sb)) - j;
    if (miss == 0.0 || n == 2) break;
    // A straight wall: two misses say where the third try hits.
    float next = abs(off - miss) < 0.5 ? j + miss : j + miss * (j - was) / (off - miss);
    was = j; off = miss;
    j = clamp(floor(next + 0.5), 0.0, count);
    if (j == was) j = clamp(j + sign(miss), 0.0, count);
  }
  float above = j < count ? j - 1.0 : ledge, za = above * gap;
  sa = above < -0.5 ? sb : sdf(p + lean * (za + dent));
  /* Where walls stand upright a ray may pass one sheet and meet another anywhere: nothing is sure. And where walls lean over, two letters meet or an edge wanders, the guess can be wrong: then one by one. */
  float low = above < -0.5 ? -1.0 : sa - rim(above), high = j >= count ? 1.0 : sb - rim(j);
  float slack = px + rough * (1.0 - every); // while it plays a hair does not matter
  bool good = page || (sure > 0.5 && low < slack && high > -slack);
  for (int i = 0; i <= MOST; i++) {
    if (good) break;
    float k = float(i);
    float s = sdf(p + lean * ((k > ledge ? bottom : k * gap) + dent));
    good = k > ledge || s >= rim(k);
    sb = s;
    j = k > ledge ? count : k; above = k - 1.0;
    za = above * gap; zb = j < count ? j * gap : bottom;
    if (good && above > -0.5) sa = sdf(p + lean * (za + dent));
  }
  float steep = above < -0.5 ? 0.0 : (sb - sa) / max(zb - za, 1e-4);

  /* That sheet, what shows of the one above it, and what shows through: a pixel on an edge sees all three. */
  bool lip = above > -0.5 && sa > rim(max(above, 0.0)) - bevel * 1.3 - px - sheet[int(max(above, 0.0) + 0.5)].y - abs(steep) * thick;
  float k = lip ? above : j, z = lip ? za : zb;
  float sd = lip ? sa : sb;
  vec2 v = p + lean * (z + dent);
  /* How far the cut turns to the lamp: 1 straight at it, -1 away from it. */
  float e = max(px, 0.003), face = 0.0;
  if (k < count && sd < rim(min(k, count)) + px + sheet[int(min(k, count) + 0.5)].y) face = clamp((sd - sdf(v + sun / max(slope, 1e-3) * e)) / e, -1.0, 1.0);
  /* fibres under a raking lamp */
  float grain = 1.0 + tooth * dot(texture(fibre, v * 0.9 + vec2(k * 0.37, k * 0.71)).rg - 0.5, sun);
  for (int n = 0; n < 3; n++) {
    if (T < 0.004) break;
    bool last = k >= count, end = last || n == 2 || (every < 0.5 && n == 1); // whatever is left goes to the last one asked
    float r = last ? 0.0 : rim(k), w = px + sheet[int(min(k, count) + 0.5)].y;
    float top = end ? T : T * cover(sd - r, w);
    float thickness = slant(r) * (1.0 + 0.25 * sway(noise * 1.1 + k * 0.21));
    float side = (T - top) * cover(sd + steep * thick - r + thickness, w);
    vec2 q = p + lean * (z + dent), l = seen;
    if (n == 0 || T > mix(0.5, 0.004, every)) l = light(q, z, sd, last ? ledge : k - 1.0);
    seen = l;
    vec3 c = paper * tone(l, 1.0 / (1.0 + z * (4.4 + z * 9.7)));
    /* in the letter lies the block that was cut out, on its way down, and under it the ground */
    if (last) c = mix(c, ground * tone(l, 1.0), block < 0.0 ? 1.0 : cover(open_ - sd, px * 2.0));
    x += top * c + side * core * cut(l, face);
    T -= top + side;
    float next = lip && n == 0 ? j : k + 0.5 > ledge ? count : k + 1.0, deeper = next < count ? next * gap : bottom;
    sd = lip && n == 0 ? sb : sd + steep * (deeper - z);
    k = next; z = deeper;
  }
  /* a dent is a slope: one side turns to the lamp */
  x *= grain * (1.0 + clamp(dot(f, sun) * g * 1.5, -0.5, 0.35));
  o = vec4(encode(clamp(x, 0.0, 1.0)) + dither(gl_FragCoord.xy), 1.0);
}`;
