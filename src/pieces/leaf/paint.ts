import { LEAF_ACROSS, LEAF_ROWS } from './book';

/** Attribute order of the leaf meshes. */
export const leafSlots = ['corner', 'leaf', 'front', 'back', 'inks'] as const;

/*
 * corner: point across, point along, side (0 front, 1 back), part (0 sheet, 1 fore-edge, 2 tail, 3 head)
 * leaf:   row of its front in the table, row of its back, thickness, leaves in it
 * front, back: what is printed: kind, scale, centre
 * inks:   picture on the front, picture on the back (0 = before, 1 = after), seed
 * Kinds:  0 whole, 1 crop, 2 black only, 3 negative, 4 dots, 5 set on the page, 6 bare paper, 7 solid black
 */
const leafStand = `#version 300 es
precision highp float;
const float ACROSS = ${LEAF_ACROSS}.0;
const float ROWS = ${LEAF_ROWS}.0;
layout(location = 0) in vec4 corner;
layout(location = 1) in vec4 leaf;
layout(location = 2) in vec4 front;
layout(location = 3) in vec4 back;
layout(location = 4) in vec4 inks;
uniform highp sampler2D curves;
uniform mat4 view;
uniform highp sampler2D before; // the same table, one exposure earlier
uniform mat4 viewBefore;
uniform vec3 frame;             // width and height in pixels; 0 when there is no exposure before
out vec4 path;                  // way since then in pixels, over depth
uniform vec4 page;     // origin and direction of u on the stage: x0, dx, y0, dy
uniform vec4 along;    // direction of v: dx, dy; length of the spine; unused
uniform vec3 eye, toKey, toSide;
invariant gl_Position;
vec3 turn(vec3 d) { return vec3(page.y * d.x + along.x * d.y, page.w * d.x + along.y * d.y, d.z); }
/** The corner on the stage, its normal, and the light on the front and the back of the leaf. */
void stand(out vec3 place, out vec3 normal, out vec2 light) {
  float k = corner.x, j = corner.y, side = corner.z;
  ivec2 cell = ivec2(int(k * 2.0 + 0.5), int(mix(leaf.x, leaf.y, side) + j + 0.5));
  vec4 p = texelFetch(curves, cell, 0), e = texelFetch(curves, cell + ivec2(1, 0), 0);
  vec2 q = p.xy - vec2(-e.w, e.z) * leaf.z * side;
  place = turn(vec3(q.x, j / (ROWS - 1.0) * along.z, q.y)) + vec3(page.x, page.z, 0.0);
  // Along the spine the leaf may lean: the held corner is ahead of the others.
  vec3 tu = vec3(e.z, 0.0, e.w);
  vec3 n = normalize(cross(tu, vec3(p.z, along.z, p.w)));
  normal = turn(corner.w < 0.5 ? n * (1.0 - 2.0 * side) : corner.w < 1.5 ? tu : vec3(0.0, corner.w < 2.5 ? -1.0 : 1.0, 0.0));
  light = e.xy;
  gl_Position = view * vec4(place, 1.0);
}
/** Where the corner was one exposure ago, so that the shutter can close the gap. */
void trail() {
  float k = corner.x, j = corner.y, side = corner.z;
  ivec2 cell = ivec2(int(k * 2.0 + 0.5), int(mix(leaf.x, leaf.y, side) + j + 0.5));
  vec4 e = texelFetch(before, cell + ivec2(1, 0), 0), p = texelFetch(before, cell, 0);
  p.xy -= vec2(-e.w, e.z) * leaf.z * side;
  vec4 was = viewBefore * vec4(turn(vec3(p.x, j / (ROWS - 1.0) * along.z, p.y)) + vec3(page.x, page.z, 0.0), 1.0);
  path = vec4((gl_Position.xy / gl_Position.w - was.xy / max(was.w, 0.05)) * 0.5 * frame.xy * frame.z, 0.0, 0.0);
}
float sq(float x) { return x * x; }
/** A lamp seen in the surface: x to the 8th, 32nd. */
vec2 lobe(vec3 r, vec3 l) { float a = sq(sq(sq(max(dot(r, l), 0.0)))); return vec2(a, sq(sq(a))); }
`;

/** What the shutter collects: light times weight, and the way it came, the fast louder than the slow. */
export const leafGather = `
layout(location = 0) out vec4 colour;
layout(location = 1) out vec4 way;
void expose(vec3 c, float weight, vec2 v) { float l = min(length(v), 90.0); colour = vec4(c * weight, weight); way = vec4(v / max(length(v), 1e-4) * l * l, l, 0.0); }
`;

/** Highlights roll over instead of clipping. */
const leafRoll = `
vec3 roll(vec3 c) { return c / (1.0 + max(c - 0.7, 0.0) * 0.75); }
`;

export const leafVert = `${leafStand}
uniform float open, sheer, gloss, life;
uniform vec2 stage;    // width and height in page widths
out vec4 spot;         // place on the page, distance from the fore-edge, seed
out vec4 look;         // place on the picture; place in the window, -1..1
out vec4 past;         // the same for the other side: place on the picture, kind, which
out vec4 ink;          // kind, which, scale
out vec3 light;        // on this side, on the other side, seen in the gloss
vec2 upright(vec2 q) {
  vec2 at = vec2(page.x + page.y * q.x + along.x * q.y * along.z, page.z + page.w * q.x + along.y * q.y * along.z);
  return vec2(at.x / stage.x, 1.0 - at.y / stage.y);
}
const vec2 FRAME = vec2(0.46, 0.62);
vec2 middle(vec4 what) { return vec2(0.1 + 0.34 * step(0.5, fract(what.z * 7.0)), 0.12) + FRAME * 0.5; }
vec2 onPicture(vec2 uv, vec4 what) {
  if (what.x > 4.5 && what.x < 5.5) return (uv - middle(what)) * 1.6 / what.y + what.zw;
  return (uv - what.zw) / what.y + what.zw;
}
void main() {
  vec3 place, n;
  vec2 lit;
  stand(place, n, lit);
  trail();
  float side = corner.z;
  vec2 q = vec2(corner.x / (ACROSS - 1.0), corner.y / (ROWS - 1.0));
  // The back reads the right way round once it has landed on the other side.
  vec2 a = upright(q), b = upright(vec2(1.0 - q.x, q.y));
  vec2 mine = side < 0.5 ? a : b, theirs = side < 0.5 ? b : a;
  vec4 what = side < 0.5 ? front : back, other = side < 0.5 ? back : front;
  spot = vec4(mine, 1.0 - q.x, inks.z);
  look = vec4(onPicture(mine, what), (mine - middle(what)) / (FRAME * 0.5));
  past = vec4(onPicture(theirs, other), other.x, side < 0.5 ? inks.y : inks.x);
  ink = vec4(what.x, side < 0.5 ? inks.x : inks.y, what.y, 0.0);
  // The lamp hangs over the head of the book: towards the reader the page falls off a little.
  vec2 l = (side < 0.5 ? lit : lit.yx) / open;
  // White paper lights white paper: between two pages it never gets as dark as the lamp alone would leave it.
  l.x = l.x < 1.0 ? l.x / (0.32 + 0.68 * l.x) : 1.0 + 0.8 * (l.x - 1.0);
  l *= mix(1.0, 0.76 + 0.38 * q.y - 0.1 * q.x, life);
  vec3 v = normalize(eye - place), r = reflect(-v, n);
  float glance = 0.035 + 0.55 * sq(sq(1.0 - clamp(dot(n, v), 0.0, 1.0)));
  light = vec3(l.x, l.y * sheer, gloss * glance * clamp(l.x * 1.4, 0.0, 1.0) * (dot(lobe(r, toKey), vec2(0.8, 4.4)) + lobe(r, toSide).y * 1.7));
}`;

/**
 * The face of a leaf. Some machines run every branch for every pixel, so there are none: each kind of printing
 * says where to look on the picture, one look is taken, and the inks are chosen after. With `through` the light
 * from behind comes in as well, which costs a second look.
 */
export const leafFrag = (through: boolean) => `#version 300 es
precision highp float;
in vec4 spot;
in vec4 look;
in vec4 past;
in vec4 ink;
in vec3 light;
in vec4 path;
uniform highp sampler2DArray plates; // the two pictures, one behind the other
uniform vec3 edge, paper;
uniform float life, exposure, cells, heavy;
uniform vec2 stage;
${leafGather}
// sRGB to linear without a power: off by less than the eye can tell, and this runs for every pixel of every sub-frame.
vec3 toLight(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
float grey(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float is(float kind, float k) { return step(k - 0.5, kind) * step(kind, k + 0.5); }
${leafRoll}
void main() {
  float kind = ink.x;
  float dots = is(kind, 4.0), inset = is(kind, 5.0);
  vec2 px = fwidth(look.xy) * vec2(textureSize(plates, 0).xy);
  float lod = log2(max(max(px.x, px.y), 1e-3)) - 0.45;
  vec3 seen = textureLod(plates, vec3(look.xy, ink.y), max(lod, 1.6 * dots)).rgb;
  float tone = grey(seen);
  // Dots: one screen, 45 degrees, big enough to read.
  vec2 s = spot.xy * stage * cells;
  s = vec2(s.x + s.y, s.y - s.x) * 0.7071;
  float w = 0.7 * (fwidth(s.x) + fwidth(s.y)) + 0.02;
  float white = clamp((length(fract(s) - 0.5) - sqrt(clamp(1.0 - tone, 0.0, 1.0)) * 0.76) / w + 0.5, 0.0, 1.0);
  // Dots too small for the pixels there are run together into the tone they stand for.
  float fine = smoothstep(0.16, 0.42, max(fwidth(s.x), fwidth(s.y)));
  float push = smoothstep(0.06, 0.94, mix(tone, 1.0 - tone, is(kind, 3.0)));
  white = mix(white, push * push, step(kind, 3.5));
  white = mix(white, 1.0 - step(6.5, kind), step(4.5, kind));
  vec2 cut = clamp((1.0 - abs(look.zw)) / fwidth(look.zw) + 0.5, 0.0, 1.0);
  vec3 mine = mix(mix(vec3(0.0036), paper, white), toLight(seen), max(step(kind, 1.5), inset * cut.x * cut.y));
  // The spray creeps a hair's breadth onto every page but the two that matter.
  float creep = 0.0125 + 0.002 * sin(spot.y * 5.0 + spot.w * 90.0), fw = fwidth(spot.z);
  mine = mix(mine, paper * dot(toLight(seen), vec3(0.2126, 0.7152, 0.0722)), fine * dots);
  float red = clamp((creep - spot.z) / fw + 0.5, 0.0, 1.0) * 0.95 * step(0.5, kind);
  mine = mix(mine, edge, red);
  vec3 c = mine * light.x;
${through ? `  // What comes through has crossed both inks.
  vec3 behind = textureLod(plates, vec3(past.xy, past.w), max(lod, 0.0)).rgb;
  behind = toLight(mix(behind, vec3(mix(grey(behind), 1.0 - grey(behind), is(past.z, 3.0))), step(1.5, past.z) * step(past.z, 4.5)));
  behind = mix(behind, mix(paper, vec3(0.0036), step(6.5, past.z)), step(4.5, past.z));
  vec3 both = mine * behind;
  c += (sqrt(both) * 0.35 + both * 0.75) * light.y;
` : ''}  c += light.z;
  c = mix(mine, c * exposure, life);
  expose(mix(c, roll(c), life), 1.0 + heavy * red * life, path.xy);
}`;

/** Only depth: every pixel is then shaded once, however many leaves are in the air. */
export const leafDepthFrag = `#version 300 es
precision highp float;
out vec4 colour;
void main() { colour = vec4(0.0); }`;

export const leafRimVert = `${leafStand}
out vec3 normal;
out vec3 toEye;
out vec4 layer;        // through the thickness, leaves in it, part, seed
void main() {
  vec3 place;
  vec2 lit;
  stand(place, normal, lit);
  trail();
  // A single leaf is thinner than a pixel from here. It is drawn just wide enough not to break up into dots.
  if (leaf.w < 1.5 && corner.w < 2.5) {
    vec4 e = texelFetch(curves, ivec2(int(corner.x * 2.0 + 0.5) + 1, int(leaf.x + corner.y + 0.5)), 0);
    vec3 t = turn(vec3(-e.w, 0.0, e.z)) * leaf.z;
    vec4 top = view * vec4(place + t * corner.z, 1.0), foot = top - view * vec4(t, 0.0);
    vec2 d = (top.xy / top.w - foot.xy / foot.w) * 0.5 * frame.xy;
    float wide = length(d), more = max(0.0, 1.3 * smoothstep(0.02, 0.3, wide) - wide);
    gl_Position.xy += d / max(wide, 1e-4) * more * (0.5 - corner.z) * 2.0 / frame.xy * gl_Position.w;
  }
  toEye = eye - place;
  layer = vec4(corner.z, leaf.w, corner.w, inks.z);
}`;

/** The cut edge: sprayed on the fore-edge, bare paper at head and tail. */
export const leafRimFrag = `#version 300 es
precision highp float;
in vec3 normal;
in vec3 toEye;
in vec4 layer;
in vec4 path;
uniform vec3 toKey, toSide, edge, paper;
uniform float gloss, exposure, heavy;
${leafGather}
${leafRoll}
float grain(float x) {
  x += layer.w * 50.0;
  float i = floor(x), f = x - i;
  vec2 h = fract(sin(vec2(i, i + 1.0) * 12.9898) * 43758.5453);
  return mix(h.x, h.y, f * f * (3.0 - 2.0 * f));
}
void main() {
  vec3 n = normalize(normal), r = reflect(-normalize(toEye), n);
  float lines = layer.y, at = layer.x * lines, block = step(1.5, lines);
  // Single leaves while they are wide enough to be seen; from further off a block shows only its streaks.
  float see = 1.0 - smoothstep(0.35, 0.9, fwidth(at));
  float gap = mix(smoothstep(0.0, 0.3, 1.0 - layer.x), smoothstep(0.0, 0.25, fract(at)), block);
  float streak = block * (grain(at * 0.9) * 0.4 + grain(at * 0.37 + 40.0) * 0.7 + grain(at * 0.11 + 90.0) * 0.6 - 0.85);
  float cut = mix(0.86, mix(0.55, 1.0, gap), see) * (1.0 + streak * 0.42);
  float e = 0.4 + 1.15 * max(dot(n, toSide), 0.0) + 0.75 * max(dot(n, toKey), 0.0);
  vec3 c = (layer.z < 1.5 ? edge : paper * 0.8) * cut * e * exposure;
  c += gloss * 0.05 * pow(max(dot(r, toSide), 0.0), 8.0) * cut;
  expose(roll(c), 1.0 + heavy * (1.0 - step(1.5, layer.z)), path.xy);
}`;

export const leafDeskVert = `#version 300 es
precision highp float;
out vec2 at;
void main() {
  at = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
  gl_Position = vec4(at, 0.99999, 1.0);
}`;

export const leafDeskFrag = `#version 300 es
precision highp float;
in vec2 at;
uniform vec3 eye, right, up, ahead, toKey, desk;
uniform vec2 lens;
uniform vec4 page, along;
uniform float level, exposure, shade, bulk;
${leafGather}
float box(vec2 p, vec2 lo, vec2 hi, float r) {
  vec2 d = abs(p - (lo + hi) * 0.5) - (hi - lo) * 0.5;
  return 1.0 - smoothstep(-r, r, length(max(d, 0.0)) + min(max(d.x, d.y), 0.0));
}
void main() {
  vec3 ray = ahead + right * at.x * lens.x + up * at.y * lens.y;
  float k = (level - eye.z) / min(ray.z, -1e-3);
  vec3 p = eye + ray * k;
  vec2 q = vec2(dot(p.xy - page.xz, page.yw), dot(p.xy - page.xz, along.xy));
  // One pool of light, a little behind the spine; the corners of the desk fall away into the dark.
  vec2 far = q - vec2(-0.15, along.z * 0.85);
  float pool = 1.0 / (1.0 + dot(far, far));
  vec2 off = -vec2(dot(toKey.xy, page.yw), dot(toKey.xy, along.xy)) / toKey.z * bulk;
  vec2 lo = vec2(-1.0, 0.0), hi = vec2(1.0, along.z);
  float dark = max(box(q - off, lo, hi, bulk * 0.5), max(box(q, lo, hi, 0.05), 0.55 * box(q, lo, hi, 0.22)));
  vec3 v = -normalize(ray);
  float sheen = pow(max(dot(reflect(-v, vec3(0.0, 0.0, 1.0)), toKey), 0.0), 9.0) * 0.05;
  expose((desk * 1.35 * pool * sqrt(pool) + sheen * pool) * exposure * (1.0 - 0.92 * shade * dark), 1.0, vec2(0.0));
}`;
