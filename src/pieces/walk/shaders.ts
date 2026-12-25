import { glslKit } from '../../core';

export const WALK_WORKS = 6;

/**
 * The room, followed ray by ray: two walls, a floor, a roof with one long skylight, a pier, a doorway into the next
 * room (which is this room again), and whatever hangs or is painted on the wall. Distances are compared as 1/t, which
 * runs straight across the picture, so how many pixels an edge is away is known exactly and no edge ever steps.
 */
export const walkRoomFrag = `#version 300 es
precision highp float;
uniform vec3 eye;
uniform mat3 axes;            // right, up, ahead
uniform vec4 lens;            // middle and horizon in pixels from the top left; focal length in pixels; height of the canvas
uniform vec4 room;            // left end, corner, depth, height
uniform vec4 sky;             // skylight: near and far edge; share of light that comes from everywhere; one over the light at eye level
uniform vec4 door;            // from, to, height, thickness of the wall
uniform vec3 next;            // from this room to the one behind the door
uniform vec4 pier[2];         // x from, to; z from, to
uniform vec4 title;           // left, top, width, height on the wall
uniform sampler2D titleInk;
uniform vec3 stand;           // the one place the word is right from
uniform mat3 standAxes;
uniform vec4 word;            // left, top, width, height as seen from there, at distance one
uniform sampler2D wordInk;
uniform vec4 pics[${WALK_WORKS}];       // middle, half size
uniform vec2 picUse[${WALK_WORKS}];     // how much of its layer a picture fills
uniform vec4 notes[${WALK_WORKS}];      // left, top, width, height
uniform vec2 noteUse[${WALK_WORKS}];
uniform float cuts[${WALK_WORKS}];      // where one work ends and the next begins
uniform float count;
uniform highp sampler2DArray picture;
uniform highp sampler2DArray note;
uniform sampler2D stone;
uniform vec3 paint, accent, ink, ground;
uniform vec4 look;            // polish, frame width, frame depth, straight to the screen or not
out vec4 o;
${glslKit}
const float PI = 3.14159265;
float polished = 1.0;           // how smooth the floor is where it was last looked at
// Like if (c), but as a loop that may run once: software renderers then really skip it instead of masking it out.
#define WHEN(c) for (int once = (c) ? 0 : 1; once < 1; once++)

float grown(sampler2D s, vec2 uv, vec2 gx, vec2 gy, float crisp) {
  float c = 0.0;
  WHEN(uv.x > 0.0 && uv.y > 0.0 && uv.x < 1.0 && uv.y < 1.0) {
    c = textureGrad(s, uv, gx, gy).r;
    vec2 size = vec2(textureSize(s, 0));
    float big = crisp * smoothstep(1.3, 0.7, max(length(gx * size), length(gy * size)));
    // Seen larger than it was drawn: keep the outline, take the softness out.
    WHEN(big > 0.0 && c > 0.004 && c < 0.996) {
      vec2 g = vec2(textureGrad(s, uv + gx, gx, gy).r, textureGrad(s, uv + gy, gx, gy).r) - c;
      c = mix(c, clamp((c - 0.5) / max(length(g), 0.03) + 0.5, 0.0, 1.0), big);
    }
  }
  return c;
}
vec2 inside(vec2 p, vec2 half_, vec2 foot) { return clamp(0.5 - (abs(p) - half_) / foot, 0.0, 1.0); }
float soft(float x) { float p = clamp(x * 0.5 + 0.5, 0.0, 1.0); return p * p * (3.0 - 2.0 * p); }

/* Daylight from the long opening in the roof, worked out exactly for each way a surface can face. */
float along(float y, float a, float b) { float h = room.w - y; return 0.5 * h * (inversesqrt(h * h + a * a) - inversesqrt(h * h + b * b)); }
float across(float y, float z) { float h = max(room.w - y, 0.02); return (atan((sky.y - z) / h) - atan((sky.x - z) / h)) / (2.0 * PI); }
float under(float z) { float h = room.w, a = sky.x - z, b = sky.y - z; return 0.5 * (b * inversesqrt(b * b + h * h) - a * inversesqrt(a * a + h * h)); }
float day(float e) { return sky.z + (1.0 - sky.z) * e * sky.w; }
/* Light that has touched the coloured wall, at a distance from it. */
float blush(float s) { return 0.5 * (1.0 - s * inversesqrt(s * s + 7.0)); }

/* Kinds: 0 long wall, 1 coloured wall, 2 floor, 3 roof, 4 wall opposite, 5 wall behind, 6 pier facing back, 7 pier facing out, 8 pier elsewhere, 9 doorway. */
vec3 surface(int kind, vec3 p, vec3 d, vec3 px, vec3 py, float crisp) {
  vec3 c = paint;
  float lit = 1.0, near = max(room.y - p.x, 0.0);
  if (kind == 0) lit = day(along(p.y, sky.x, sky.y));
  else if (kind == 1) { c = accent; lit = 0.30 + 0.70 * across(p.y, p.z) * 10.2; }
  else if (kind == 3) lit = 0.62;
  else if (kind == 4) lit = day(along(p.y, room.z - sky.y, room.z - sky.x)) * 0.9;
  else if (kind == 5) lit = 0.30 + 0.70 * across(p.y, p.z) * 9.0;
  else if (kind == 6) lit = 0.34 + 0.62 * across(p.y, p.z) * 9.0;
  else if (kind == 7) lit = 0.52;
  else if (kind == 8) lit = 0.45;
  else if (kind == 9) lit = 0.80;
  if (kind != 3) lit *= 1.0 - 0.20 * exp(-p.y / 0.20);
  if (kind == 0 || kind == 1) lit *= 1.0 - 0.16 * exp(-(kind == 0 ? near : p.z) / 0.30);
  WHEN(kind == 3) {
    // The opening is a shaft: its glass lies higher up, so one of its white sides shows.
    float f = abs(py.z) + abs(px.z) + 0.004, w = abs(px.x) + abs(py.x) + 0.004;
    float open = clamp(0.5 - (abs(p.z - 0.5 * (sky.x + sky.y)) - 0.5 * (sky.y - sky.x)) / f, 0.0, 1.0);
    vec2 up = d.xz / max(d.y, 1e-3) * 0.45;
    float glass = clamp(0.5 - (abs(p.z + up.y - 0.5 * (sky.x + sky.y)) - 0.5 * (sky.y - sky.x)) / f, 0.0, 1.0);
    float bar = abs(fract((p.x + up.x) / 1.6) - 0.5) * 1.6;
    float pane = 1.0 - 0.45 * clamp(0.5 + (0.03 - bar) / w, 0.0, 1.0) * min(1.0, 0.06 / w);
    lit = 0.50 + 0.16 * exp(-p.z / 1.1) + 0.10 * exp(-near / 1.5);
    c = mix(c * lit, mix(vec3(0.80), vec3(1.04) * pane, glass), open);
    lit = 1.0;
  }
  vec3 light = vec3(lit);
  if (kind == 0) light += accent * blush(near) * 0.55;
  if (kind == 7 || kind == 6 || kind == 4) light += accent * blush(near) * 0.45;
  WHEN(kind != 3 && kind != 1 && kind != 2 && crisp > 0.0) c *= 0.985 + 0.03 * textureGrad(stone, p.xy * 0.37 + p.z * 0.21, px.xy * 0.37, py.xy * 0.37).g;
  c *= light;

  /* What is painted: the title on the long wall, and the word on everything that can be seen from its one place. */
  float black = 0.0;
  WHEN(kind == 0 && p.x < title.x + title.z) {
    vec2 k = vec2(1.0, -1.0) / title.zw;
    black = grown(titleInk, vec2(p.x - title.x, p.y - title.y) * k, px.xy * k, py.xy * k, crisp);
  }
  WHEN((kind == 0 || kind == 1 || kind == 6 || kind == 7) && p.x > stand.x) {
    vec3 r = (p - stand) * standAxes;
    WHEN(r.z > 0.4) {
      vec3 rx = px * standAxes, ry = py * standAxes;
      vec2 q = r.xy / r.z, k = vec2(1.0, -1.0) / word.zw;
      float seen = 1.0;
      WHEN(kind < 2) {
        // The painter could not reach what the pier hides from there; the paint runs on a hand's breadth behind it.
        vec3 w = p - stand;
        for (int i = 0; i < 2; i++) {
          vec2 a = (pier[i].xz + 0.03 - stand.xz) / w.xz, b = (pier[i].yw - 0.03 - stand.xz) / w.xz;
          vec2 lo = min(a, b), hi = max(a, b);
          if (max(lo.x, lo.y) < min(min(hi.x, hi.y), 1.0) && min(hi.x, hi.y) > 0.0) seen = 0.0;
        }
      }
      WHEN(seen > 0.0) black = max(black, grown(wordInk, (q - word.xy) * k, (rx.xy - q * rx.z) / r.z * k, (ry.xy - q * ry.z) / r.z * k, crisp));
    }
  }
  c = mix(c, ink * light, black);

  WHEN(kind == 0 && p.x < cuts[int(count) - 1]) {
    int w = 0;
    for (int i = 0; i < ${WALK_WORKS}; i++) if (p.x > cuts[i]) w = i + 1;
    {
      vec4 at = pics[w];
      vec2 q = p.xy - at.xy, half_ = at.zw + look.y, foot = abs(px.xy) + abs(py.xy) + 1e-5;
      // The frame keeps the daylight off the wall below it.
      vec2 e = max(abs(q) - half_, 0.0);
      vec2 s = vec2(q.x, q.y + look.z * 1.9);
      vec2 blur = vec2(0.075, 0.095);
      float shade = (soft((s.x + half_.x) / blur.x) - soft((s.x - half_.x) / blur.x)) * (soft((s.y + half_.y) / blur.y) - soft((s.y - half_.y) / blur.y));
      c *= 1.0 - 0.34 * shade - 0.30 * exp(-length(e) / 0.018);
      // Its sides, its front, and the print a little way back in it.
      vec2 slide = d.xy / min(d.z, -1e-3);
      vec2 f = inside(q, half_, foot), g = inside(q + slide * look.z, half_, foot), h = inside(q + slide * look.z * 0.7, at.zw, foot);
      vec2 mid = inside(q + slide * look.z * 0.5, half_, foot);
      float glance = pow(1.0 - min(1.0, -d.z / length(d)), 5.0);
      c = mix(c, vec3(0.006) * lit + 0.04 * glance, max(f.x * f.y, max(mid.x * mid.y, g.x * g.y)));
      vec2 inner = inside(q + slide * look.z, at.zw, foot);
      WHEN(h.x * h.y * inner.x * inner.y > 0.0) {
        vec2 k = vec2(0.5, -0.5) / at.zw * picUse[w];
        vec2 uv = clamp((q + slide * look.z * 0.7) * k + 0.5 * picUse[w], 0.5 / vec2(textureSize(picture, 0).xy), picUse[w] - 0.5 / vec2(textureSize(picture, 0).xy));
        vec3 pic = textureGrad(picture, vec3(uv, float(w)), px.xy * k, py.xy * k).rgb;
        pic = toLinear(pic) * lit * 0.96;
        c = mix(c, mix(pic, vec3(0.8), glance * 0.35), h.x * h.y * inner.x * inner.y);
      }
      vec4 n = notes[w];
      vec2 k = vec2(1.0, -1.0) / n.zw, t = (p.xy - n.xy) * k;
      WHEN(t.x > 0.0 && t.y > 0.0 && t.x < 1.0 && t.y < 1.0) {
        vec2 u = k * noteUse[w];
        c = mix(c, ink * light, textureGrad(note, vec3(t * noteUse[w], float(w)), px.xy * u, py.xy * u).r);
      }
    }
  }
  WHEN(kind == 2) {
    // Poured, ground and sealed, with a cut every three metres.
    vec2 gx = px.xz, gy = py.xz;
    float cloud = textureGrad(stone, p.xz * 0.19, gx * 0.19, gy * 0.19).r, fine = textureGrad(stone, p.zx * 1.3, gx.yx * 1.3, gy.yx * 1.3).g;
    c = ground * (0.66 + 0.50 * cloud + 0.18 * fine);
    polished = 0.72 + 0.56 * cloud;
    vec2 cut = abs(fract(vec2(p.x + 1.1, p.z + 1.2) / 3.0) - 0.5) * 3.0, w = abs(gx) + abs(gy) + 1e-4;
    vec2 line = clamp(0.5 + (0.004 - cut) / w, 0.0, 1.0) * min(vec2(1.0), 0.008 / w);
    c *= 1.0 - 0.55 * max(line.x, line.y);
    lit = sky.z * 0.92 + (1.0 - sky.z) * under(p.z) * sky.w;
    lit *= 1.0 - 0.30 * exp(-p.z / 0.16) - 0.20 * exp(-p.z / 0.7);
    if (p.x < room.y) lit *= 1.0 - 0.22 * exp(-near / 0.16);
    for (int i = 0; i < 2; i++) {
      float e = length(max(max(vec2(pier[i].x - p.x, pier[i].z - p.z), vec2(p.x - pier[i].y, p.z - pier[i].w)), 0.0));
      lit *= 1.0 - 0.42 * exp(-e / 0.14) - 0.16 * exp(-e / 0.6);
    }
    c *= vec3(lit) + accent * blush(near) * 1.5;
  }
  return c;
}

void main() {
  vec2 at = vec2(gl_FragCoord.x - lens.x, gl_FragCoord.y - (lens.w - lens.y));
  vec3 d = axes * vec3(at, lens.z), dx = axes[0], dy = axes[1];
  vec3 from = eye, sum = vec3(0.0), much = vec3(1.0);
  float depth = 0.001, rough = 0.0, floorAt = 0.0;
  bool first = true, live = true;
  // A pixel on an edge looks twice: how much the second look weighs, from where it starts, and what it must do differently.
  vec3 from2 = from, d2 = d, much2 = vec3(0.0);
  float rough2 = 0.0, floor2 = 0.0;
  int task = 0, now = 0;
  bool spare = true, again = false;
  for (int i = 0; i < 7; i++) {
    if (!live) {
      if (!again) break;
      from = from2; d = d2; much = much2; rough = rough2; floorAt = floor2; now = task;
      again = false; live = true;
    }
    float turn = rough > 0.0 ? -1.0 : 1.0;
    dx = vec3(axes[0].x, axes[0].y * turn, axes[0].z); dy = vec3(axes[1].x, axes[1].y * turn, axes[1].z);
    d += vec3(lessThan(abs(d), vec3(0.01))) * 0.02; // never exactly along a wall
    vec3 wide = vec3(d.x > 0.0 ? room.y - from.x : room.x - from.x, d.y > 0.0 ? room.w - from.y : -from.y, d.z > 0.0 ? room.z - from.z : -from.z);
    vec3 s = d / wide, sx = dx / wide, sy = dy / wide;
    int a = s.x > s.y ? (s.x > s.z ? 0 : 2) : (s.y > s.z ? 1 : 2);
    int b = a == 0 ? (s.y > s.z ? 1 : 2) : a == 1 ? (s.x > s.z ? 0 : 2) : (s.x > s.y ? 0 : 1);
    float gap = (s[a] - s[b]) / max(length(vec2(sx[a] - sx[b], sy[a] - sy[b])), 1e-9);
    if (now == 1) { int c = a; a = b; b = c; gap = 1e4; now = 0; }
    float t = 1.0 / s[a];
    // Seen in the floor, edges are as wide as the floor is dull: in pixels, more so the further the thing is from it.
    float broad = 1.0 + rough * length(d) * max(0.0, 1.0 - floorAt / t);
    float gxs = sx[a], gys = sy[a];
    int kind = a == 0 ? (d.x > 0.0 ? 1 : 5) : a == 1 ? (d.y > 0.0 ? 3 : 2) : (d.z > 0.0 ? 4 : 0);

    /* The piers, floor to roof. */
    for (int j = 0; j < 2; j++) {
      vec4 q = pier[j];
      vec2 lo = (vec2(d.x > 0.0 ? q.x : q.y, d.z > 0.0 ? q.z : q.w) - from.xz) / d.xz;
      vec2 hi = (vec2(d.x > 0.0 ? q.y : q.x, d.z > 0.0 ? q.w : q.z) - from.xz) / d.xz;
      float tn = max(lo.x, lo.y), tf = min(hi.x, hi.y);
      WHEN(tn > 0.0 && tn < t && now != 2) {
        bool sideN = lo.x > lo.y, sideF = hi.x < hi.y;
        vec2 gn = -tn * (sideN ? vec2(dx.x, dy.x) / d.x : vec2(dx.z, dy.z) / d.z), gf = -tf * (sideF ? vec2(dx.x, dy.x) / d.x : vec2(dx.z, dy.z) / d.z);
        float edge = 1.0 + rough * length(d) * max(0.0, 1.0 - floorAt / tn);
        float cover = clamp(0.5 + (tf - tn) / max(length(gf - gn) * edge, 1e-9), 0.0, 1.0);
        bool take = cover > 0.5;
        if (cover > 0.0 && cover < 1.0 && spare) {
          spare = false; again = true; take = true; task = 2;
          from2 = from; d2 = d; much2 = much * (1.0 - cover); rough2 = rough; floor2 = floorAt;
          much *= cover;
        }
        if (take) {
          t = tn; kind = sideN ? (d.x > 0.0 ? 6 : 8) : (d.z < 0.0 ? 7 : 8);
          gxs = sideN ? dx.x / (d.x * tn) : dx.z / (d.z * tn);
          gys = sideN ? dy.x / (d.x * tn) : dy.z / (d.z * tn);
          gap = 1e4;
        }
      }
    }
    vec3 p = from + d * t;
    // How far the point moves on its surface from one pixel to the next.
    vec3 px = (dx - d * gxs * t) * t, py = (dy - d * gys * t) * t;

    /* Through the doorway: the wall's thickness, then the next room, which is this one moved over. */
    bool past = false;
    WHEN(kind == 1 && now != 3) {
      vec2 e = vec2(max(door.x - p.z, p.z - door.y), p.y - door.z);
      vec2 f = clamp(0.5 - e / ((vec2(abs(px.z) + abs(py.z), abs(px.y) + abs(py.y)) + 1e-5) * broad), 0.0, 1.0);
      float cover = f.x * f.y;
      bool take = cover > 0.5;
      if (cover < 1.0 && cover > 0.0 && spare) {
        spare = false; again = true; take = true; task = 3;
        from2 = from; d2 = d; much2 = much * (1.0 - cover); rough2 = rough; floor2 = floorAt;
        much *= cover;
      }
      if (take) {
        float te = (room.y + door.w - from.x) / d.x, tz = ((d.z > 0.0 ? door.y : door.x) - from.z) / d.z, ty = d.y > 0.0 ? (door.z - from.y) / d.y : 1e4;
        gap = 1e4;
        if (min(tz, ty) < te) { t = max(min(tz, ty), t); p = from + d * t; kind = 9; }
        else if (from.y > 0.0 && from.y + d.y * te < 0.0) { t = -from.y / d.y; p = from + d * t; kind = 2; }
        else { from -= next; past = true; if (first) depth = 1.0 / te; }
      }
    }
    if (first && !past) depth = 1.0 / t;
    first = false;
    if (past) continue;
    if (gap < 0.5 * broad && spare) {
      float cover = 0.5 + gap / broad;
      spare = false; again = true; task = 1;
      from2 = from; d2 = d; much2 = much * (1.0 - cover); rough2 = rough; floor2 = floorAt;
      much *= cover;
    }
    if (rough > 0.0) {
      float blur = rough * (t - floorAt) * length(d);
      px += normalize(px + 1e-6) * blur;
      py += normalize(py + 1e-6) * blur * 2.6;
    }
    vec3 c = surface(kind, p, d, px, py, rough > 0.0 ? 0.0 : 1.0);
    live = false;
    if (kind == 2 && rough == 0.0) {
      float up = clamp(-d.y / length(d), 0.0, 1.0);
      float mirror = look.x * (0.05 + 0.80 * pow(1.0 - up, 4.0)) * polished;
      c *= 1.0 - mirror;
      sum += much * c;
      much *= mirror;
      from.y = -from.y; d.y = -d.y;
      rough = 0.034;
      floorAt = t;
      live = mirror > 0.004;
    } else sum += much * c;
  }
  o = vec4(sum, depth);
  if (look.w > 0.5) o = vec4(toSrgb(min(sum, 1.0)) + dither(gl_FragCoord.xy), 1.0);
}`;

/** The open shutter. The room stands still, so where a pixel came from and goes to follows from its distance and the two poses. */
export const walkFilmFrag = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D scene;
uniform vec3 eye, eye0, eye1;
uniform mat3 axes, axes0, axes1;
uniform vec4 lens;
uniform vec2 size;
uniform float taps;
out vec4 o;
${glslKit}
vec2 seen(vec3 p, vec3 e, mat3 m) { vec3 v = (p - e) * m; return v.xy / max(v.z, 0.05) * lens.z; }
void main() {
  vec4 here = textureLod(scene, uv, 0.0);
  vec2 at = vec2(gl_FragCoord.x - lens.x, gl_FragCoord.y - (lens.w - lens.y));
  vec3 p = eye + axes * vec3(at, lens.z) / max(here.a, 1e-4);
  vec2 a = clamp(seen(p, eye0, axes0) - at, -size * 0.12, size * 0.12), b = clamp(seen(p, eye1, axes1) - at, -size * 0.12, size * 0.12);
  float n = clamp(ceil(length(b - a) / 1.5), 1.0, taps), g = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  vec3 c = here.rgb;
  if (n > 1.0) {
    c = vec3(0.0);
    for (int i = 0; i < 48; i++) {
      if (float(i) >= n) break;
      float s = (float(i) + 0.5 + g * 0.9) / n * 2.0 - 1.0;
      c += textureLod(scene, uv + (s < 0.0 ? a * -s : b * s) / size, 0.0).rgb;
    }
    c /= n;
  }
  o = vec4(toSrgb(min(c, 1.0)) + dither(gl_FragCoord.xy), 1.0);
}`;
