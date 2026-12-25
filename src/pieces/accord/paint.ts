import { ACCORD_MOST, ACCORD_THICK } from './plan';

/** Points along a panel, and the order of the attributes of its mesh. */
export const ACCORD_ACROSS = 10;
export const accordSlots = ['corner'] as const;

/** Where a point of the strip is. `pose`: start x, start z, direction, bend. `joint`: mitre at the start, at the end, layer of the back, hinge flags. */
const accordStand = `#version 300 es
precision highp float;
const float THICK = ${ACCORD_THICK};
layout(location = 0) in vec4 corner; // along the panel, up, side (-1 back, 1 front), part (0 face, 1 end, 2 top or bottom)
uniform vec4 pose[${ACCORD_MOST}];
uniform vec4 was[${ACCORD_MOST}];
uniform vec4 goal[${ACCORD_MOST}];
uniform vec4 joint[${ACCORD_MOST}];
uniform mat4 view, viewWas, viewGoal;
uniform float tall;
vec2 heading(float a) { return vec2(cos(a), sin(a)); }
/** A bent panel is part of a circle: go along its chord. */
vec2 walk(vec4 p, float s) { float h = p.w * s * 0.5; return p.xy + s * (1.0 - h * h / 6.0) * heading(p.z - p.w * 0.5 + h); }
vec3 place(vec4 p, vec4 j) {
  float s = corner.x, a = p.z + p.w * (s - 0.5);
  vec2 d = heading(a), n = vec2(-d.y, d.x);
  // Two cards that share a fold are cut to meet in it.
  float cut = mix(j.x, j.y, s) * (s < 0.001 || s > 0.999 ? 1.0 : 0.0);
  vec2 q = walk(p, s) + (n + d * cut) * corner.z * THICK * 0.5;
  return vec3(q.x, corner.y * tall, q.y);
}
`;

export const accordVert = `${accordStand}
uniform vec2 frame;      // pixels of the stage; 0 when there is no exposure before this one
uniform vec4 band;       // the word in clip space: left, bottom, 1 / width, 1 / height
out vec3 page;           // place on the panel (y down), layer
out vec4 spot;           // place in the world, how much sky the fold leaves
out vec3 normal;
out vec3 word;           // where the point lies on the word, seen from the one place where it is one
out vec4 path;           // way since the last exposure; 1 on the back
out vec4 left;           // the neighbour before: fold, tip
out vec4 right;          // the neighbour after
/** Share of the sky that a neighbour standing on this side of the panel takes away. */
float lost(vec2 at, vec2 n, vec2 fold, vec2 tip) {
  vec2 h = fold - at, t = tip - at;
  float up = dot(t, n);
  float l = max(length(t), 1e-4);
  vec2 hn = length(h) > 1e-4 ? normalize(h) : vec2(0.0);
  float a = length(h) > 1e-4 ? dot(t / l, hn) : 0.0;
  return smoothstep(0.0, 0.02, up / l) * (1.0 - a) * 0.5;
}
void main() {
  int i = gl_InstanceID;
  vec4 p = pose[i], j = joint[i];
  vec3 q = place(p, j);
  gl_Position = view * vec4(q, 1.0);
  vec4 old = viewWas * vec4(place(was[i], j), 1.0);
  path = vec4((gl_Position.xy / gl_Position.w - old.xy / max(old.w, 0.05)) * 0.5 * frame, corner.z < 0.0 && corner.w < 0.5 ? 1.0 : 0.0, 0.0);
  vec4 g = viewGoal * vec4(place(goal[i], j), 1.0);
  word = vec3((g.xy - band.xy * g.w) * band.zw, g.w);
  float s = corner.x, a = p.z + p.w * (s - 0.5);
  vec2 d = heading(a), n = vec2(-d.y, d.x) * corner.z;
  normal = corner.w < 0.5 ? vec3(n.x, 0.0, n.y) : corner.w < 1.5 ? vec3(d.x, 0.0, d.y) * (s < 0.5 ? -1.0 : 1.0) : vec3(0.0, corner.y * 2.0 - 1.0, 0.0);
  bool back = corner.z < 0.0;
  page = vec3(back ? 1.0 - s : s, 1.0 - corner.y, back ? j.z : float(i));
  // What stands next to it. A free edge has a neighbour of no size.
  int b = max(i - 1, 0), f = min(i + 1, ${ACCORD_MOST - 1});
  vec2 fold0 = p.xy, fold1 = walk(p, 1.0);
  bool first = i == 0, final = j.w > 0.5;
  left = vec4(fold0, first ? fold0 : pose[b].xy);
  right = vec4(fold1, final ? fold1 : fold1 + heading(pose[f].z));
  vec2 c = q.xz + n * 0.002;
  float gone = (first ? 0.0 : lost(c, n, left.xy, left.zw)) + (final ? 0.0 : lost(c, n, right.xy, right.zw));
  spot = vec4(q, corner.w < 0.5 ? 1.0 - clamp(gone, 0.0, 1.0) : 1.0);
}`;

const accordLamp = `
uniform vec3 lamp;       // towards the lamp: x, z (unit), tangent of its height
uniform float tall;
float cross2(vec2 a, vec2 b) { return a.x * b.y - a.y * b.x; }
/** How much of the lamp a standing card hides from a point: sharp where it touches, softer the further away. */
float hides(vec2 at, float y, vec2 a, vec2 b, float whole) {
  vec2 d = b - a, m = a - at;
  float den = cross2(lamp.xy, d);
  float safe = abs(den) < 1e-4 ? 1e-4 : den;
  float s = cross2(m, d) / safe, r = cross2(m, lamp.xy) / safe;
  float soft = 0.006 + max(s, 0.0) * 0.085, w = abs(den);
  float side = smoothstep(-soft, soft, (1.0 - r) * w) * mix(1.0, smoothstep(-soft, soft, r * w), whole);
  float over = smoothstep(-soft, soft, (tall - y - s * lamp.z) * 0.62);
  return step(0.0005, s) * step(1e-3, abs(den)) * side * over;
}
`;

export const accordGather = `
layout(location = 0) out vec4 colour;
layout(location = 1) out vec4 way;
void expose(vec4 c, vec2 v) { float l = min(length(v), 90.0); colour = c; way = vec4(v / max(length(v), 1e-4) * l * l, l, 0.0); }
`;

export const accordFrag = `#version 300 es
precision highp float;
precision highp sampler2DArray;
in vec3 page;
in vec4 spot;
in vec3 normal;
in vec3 word;
in vec4 path;
in vec4 left;
in vec4 right;
uniform sampler2DArray pages;
uniform sampler2D letters;   // distance to the edge of the word
uniform vec3 ink, ground, plain;
uniform vec4 lights;         // key, sky, front, what the ground throws back
uniform float reach;         // of the distance field, in its own pixels
${accordLamp}
${accordGather}
vec3 toLight(vec3 c) { return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878); }
void main() {
  vec3 n = normalize(normal);
  // Only the last panel has something of its own on the back.
  vec3 paper = mix(plain, toLight(texture(pages, page, -0.6).rgb), step(-0.5, page.z));
  // The word runs over the backs of all panels.
  vec2 at = word.xy / word.z;
  vec2 size = vec2(textureSize(letters, 0));
  float d = (textureLod(letters, vec2(at.x, 1.0 - at.y), 0.0).r - 0.5) * reach;
  vec2 dx = dFdx(at) * size, dy = dFdy(at) * size;
  float px = max(0.5 * (length(dx) + length(dy)), 1e-4);
  float inside = step(0.0, at.x) * step(at.x, 1.0) * step(0.0, at.y) * step(at.y, 1.0);
  float black = clamp(0.5 - d / px, 0.0, 1.0) * inside * path.z;
  paper = mix(paper, ink, black);
  float key = max(dot(n, vec3(lamp.x, lamp.z, lamp.y) / sqrt(1.0 + lamp.z * lamp.z)), 0.0);
  if (key > 0.0) key *= (1.0 - hides(spot.xz, spot.y, left.xy, left.zw, 0.0)) * (1.0 - hides(spot.xz, spot.y, right.xy, right.zw, 0.0));
  float open = spot.w, sky = mix(0.3, 1.0, open);
  float light = lights.x * key + lights.y * sky + lights.z * max(n.z, 0.0) * sky;
  // Red ground under white paper: the foot of every panel is a little warmer.
  float foot = lights.w * (1.0 - smoothstep(0.0, 0.55, spot.y)) * (0.55 + 0.45 * open);
  vec3 c = paper * (vec3(light) + ground * foot);
  expose(vec4(min(c, 1.0), 1.0), path.xy);
}`;

/** The ground: what lies in the shadow map, laid out on y = 0. */
export const accordGroundVert = `#version 300 es
precision highp float;
uniform mat4 view;
uniform vec4 patch_;  // left, back, width, depth
out vec2 at;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  at = c;
  gl_Position = view * vec4(patch_.x + c.x * patch_.z, 0.0, patch_.y + c.y * patch_.w, 1.0);
}`;
export const accordGroundFrag = `#version 300 es
precision highp float;
in vec2 at;
uniform sampler2D shade;
uniform vec4 ground;     // linear, with its cover
${accordGather}
void main() {
  vec4 s = texture(shade, at);
  float dark = 1.0 - (1.0 - 0.66 * s.r) * (1.0 - 0.5 * s.g);
  expose(vec4(ground.rgb * (1.0 - dark), ground.a + (1.0 - ground.a) * dark), vec2(0.0));
}`;

/** Shadows on the ground, seen from straight above: one patch per panel, added up. */
export const accordShadeVert = `#version 300 es
precision highp float;
uniform vec4 pose[${ACCORD_MOST}];
uniform vec4 patch_;
uniform vec3 lamp;
uniform float tall;
out vec2 at;
out vec4 card;
void main() {
  vec4 p = pose[gl_InstanceID];
  vec2 a = p.xy, d = vec2(cos(p.z), sin(p.z)), b = a + d;
  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));
  // The card, dragged away from the lamp by its own height, and a margin for the soft edge.
  float m = 0.16, side = abs(lamp.x * d.y - lamp.y * d.x);
  vec2 q;
  if (side > 0.25) q = mix(a - d * (m / side), b + d * (m / side), c.x) - lamp.xy * mix(-m, tall / lamp.z + m, c.y);
  else {
    vec2 e = vec2(-lamp.y, lamp.x);
    float l0 = min(dot(a, e), dot(b, e)) - m, l1 = max(dot(a, e), dot(b, e)) + m;
    float s0 = max(dot(a, lamp.xy), dot(b, lamp.xy)) + m, s1 = min(dot(a, lamp.xy), dot(b, lamp.xy)) - tall / lamp.z - m;
    q = e * mix(l0, l1, c.x) + lamp.xy * mix(s0, s1, c.y);
  }
  at = q;
  card = vec4(a, b);
  gl_Position = vec4((q - patch_.xy) / patch_.zw * 2.0 - 1.0, 0.0, 1.0);
}`;
export const accordShadeFrag = `#version 300 es
precision highp float;
in vec2 at;
in vec4 card;
${accordLamp}
out vec4 o;
void main() {
  vec2 d = card.zw - card.xy;
  float r = clamp(dot(at - card.xy, d), 0.0, 1.0);
  float near = length(at - card.xy - d * r);
  o = vec4(hides(at, 0.0, card.xy, card.zw, 1.0), exp(-near * 22.0) * 0.6, 0.0, 1.0);
}`;
