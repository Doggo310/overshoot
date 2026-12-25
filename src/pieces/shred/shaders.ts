import { glslKit } from '../../core';

/** Where a point of the scene lands on the stage. Lengths are sheet heights, the lens sits in front of the middle of the stage. */
const lens = `
uniform vec2 stage;   // px
uniform vec3 eye;     // px across, px down, px per sheet height: where the middle of the slit is
uniform vec2 nudge;   // px, for smooth edges
uniform float shade;  // 1.0 = the shadow on the wall instead of the thing itself
const float FAR = 4.2;
const float WALL = -0.055;
vec4 place(vec3 p) {
  float near = FAR / (FAR - min(p.z, 3.0));
  if (shade > 0.5) { p.xy += (p.z - WALL) * vec2(0.55, -0.62); near = FAR / (FAR - WALL); }
  vec2 mid = vec2(stage.x * 0.5 - eye.x, eye.y - stage.y * 0.5) / eye.z;
  vec2 q = mid + (p.xy - mid) * near;
  vec2 px = eye.xy + vec2(q.x, -q.y) * eye.z + nudge;
  return vec4(px.x / stage.x * 2.0 - 1.0, 1.0 - px.y / stage.y * 2.0, -p.z * 0.2, 1.0);
}
`;

/**
 * Heavy paper under one large soft light from the upper left and a harder one from the right, worked out per corner:
 * the paper bends slowly enough. Gives a factor and a sheen. A sheet that faces us straight has its own colour, exactly.
 */
const light = `
const vec3 HALF = vec3(-0.2504, 0.3179, 0.9145);
vec2 lit(vec3 n, float back) {
  float soft = 0.30 + max(dot(n, vec3(-0.44, 0.56, 0.70)), 0.0);
  float side = max(dot(n, vec3(0.93, 0.05, 0.36)), 0.0);
  float sheen = pow(max(dot(n, HALF), 0.0), 26.0) - pow(HALF.z, 26.0);
  return vec2(mix(soft, 0.86, back * 0.25) + pow(side, 5.0) * 0.45, sheen * 0.030);
}
`;
const print = `
uniform sampler2D print;
uniform vec3 stock;
uniform float weight;
uniform float shade;
uniform float smear;   // sheet heights the print runs past during one sample
/* The print comes as the canvas has it: gamma-encoded. */
vec4 inked(vec2 at) {
  float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
  vec4 c = texture(print, vec2(at.x, 1.0 - at.y + noise * smear));
  c.rgb = max(c.rgb * (c.rgb * (c.rgb * 0.305306011 + 0.682171111) + 0.012522878), c.rgb / 12.92);
  return c;
}
`;

export const shredSheetVert = `#version 300 es
layout(location = 0) in vec2 corner;
uniform float wide;
uniform vec3 pose;   // fed through, height above the slit, sideways
uniform vec3 bends;  // top over, twist, bow
uniform float rest;  // the slight belly every sheet has
uniform float flatness;
out vec2 at; out vec2 glow;
${lens}${light}
void main() {
  float m = mix(max(pose.x, 0.0), 1.0, corner.y);
  float h = m - pose.x;
  float top = max(1.0 - pose.x, 0.02);
  float s = corner.x * 2.0 - 1.0;
  float a = 3.14159265 * h / top;
  float e = bends.z * top;
  float z = bends.x * h * h + bends.y * h * h * s + e * sin(a) + rest * h * h * (1.0 - s * s * 0.6);
  float zy = 2.0 * h * (bends.x + bends.y * s) + e * cos(a) * 3.14159265 / top + rest * 2.0 * h * (1.0 - s * s * 0.6);
  float zx = (bends.y * h * h - rest * h * h * s * 1.2) * 2.0 / wide;
  glow = lit(normalize(vec3(-zx, -zy, 1.0)), 0.0);
  // One light, not very far away: it falls off across the sheet, and the bar keeps some of it from the foot.
  glow.x *= 1.0 + flatness * (0.05 * (0.5 - corner.x) + 0.05 * (m - 0.55) - 0.10 * exp(-max(h + pose.y, 0.0) * 26.0));
  at = vec2(corner.x, m);
  gl_Position = place(vec3((corner.x - 0.5) * wide + pose.z, h + pose.y - 0.4 * zy * zy * h, z));
}`;

export const shredSheetFrag = `#version 300 es
precision highp float;
in vec2 at; in vec2 glow;
out vec4 o;
uniform vec4 heal;   // how far it had been cut, on, seconds since the strips came home, strips
${print}
void main() {
  // Strips that came back are not flush at first: a hair too high or too low, until each one clicks into its place.
  float n = at.x * heal.w, i = floor(n);
  float a = fract(sin(i * 12.9898 + 4.1) * 43758.5453), b = fract(sin(i * 39.3467 + 1.7) * 24634.6345);
  float since = max(heal.z - 0.03 - 0.30 * i / heal.w - 0.08 * a, 0.0);
  float loose = heal.y * exp(-since * 38.0) * cos(since * 70.0) * smoothstep(0.0, 0.10, heal.x - at.y);
  float seam = (1.0 - smoothstep(0.3, 1.5, (0.5 - abs(n - i - 0.5)) / max(fwidth(n), 0.0001))) * abs(loose);
  vec4 ink = inked(at + vec2(0.0, (a - 0.5) * 0.055 * loose));
  float shine = glow.x * (1.0 + (b - 0.5) * 0.20 * loose) * (1.0 - 0.55 * seam);
  vec3 c = (stock * (1.0 - ink.a) + ink.rgb) * shine + glow.y;
  o = shade > 0.5 ? vec4(1.0) : vec4(max(c, vec3(0.0)), 1.0) * weight;
}`;

export const shredStripSlots = ['pos', 'vel', 'along', 'mat', 'way'] as const;
export const shredStripVert = `#version 300 es
layout(location = 0) in vec3 pos;
layout(location = 1) in vec3 vel;
layout(location = 2) in vec3 along;
layout(location = 3) in vec4 mat;  // place on the sheet across, and along; its speed along; how far from the middle of the strip (half widths)
layout(location = 4) in vec3 way;  // twist, its speed, half the width
uniform float dt;
uniform float free;
out vec2 at; out vec2 glow; out float edge; out float face;
${lens}${light}
void main() {
  float a = way.x + way.y * dt;
  vec3 w = vec3(cos(a), 0.0, sin(a));
  vec3 t = normalize(along);
  w = normalize(w - t * dot(w, t));
  vec3 n = cross(w, t);
  float back = step(n.z, 0.0);
  face = n.z;
  glow = lit(n * (1.0 - 2.0 * back), back);
  vec3 p = pos + vel * dt + w * way.z * mat.w;
  at = vec2(mat.x, mat.y + mat.z * dt);
  edge = mat.w;
  // What hangs behind stands in the shade of the rest; the top is under the blades.
  glow *= (1.0 + clamp(p.z * 1.1, -0.34, 0.12)) * mix(0.42 + 0.58 * smoothstep(-0.01, 0.13, -p.y), 1.0, free);
  gl_Position = place(p);
}`;

export const shredStripFrag = `#version 300 es
precision highp float;
in vec2 at; in vec2 glow; in float edge; in float face;
out vec4 o;
${print}
void main() {
  vec4 ink = inked(at);
  vec3 c = mix(stock * (1.0 - ink.a) + ink.rgb, stock * 0.80, step(face, 0.0)) * glow.x + glow.y;
  // One cut edge catches the light, the other loses it.
  float lip = smoothstep(0.72, 1.0, abs(edge));
  c = edge < 0.0 ? c * (1.0 + 0.12 * lip) + 0.02 * lip : c * (1.0 - 0.48 * lip);
  o = shade > 0.5 ? vec4(1.0) : vec4(max(c, vec3(0.0)), 1.0) * weight;
}`;

export const shredBlurFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D src; uniform vec2 hop;
void main() {
  float s = texture(src, uv).r * 0.1964;
  s += (texture(src, uv + hop * 1.41).r + texture(src, uv - hop * 1.41).r) * 0.2969;
  s += (texture(src, uv + hop * 3.29).r + texture(src, uv - hop * 3.29).r) * 0.0945;
  s += (texture(src, uv + hop * 5.18).r + texture(src, uv - hop * 5.18).r) * 0.0104;
  o = vec4(s);
}`;

/** The wall with the word on it, the shadows, the paper, and the bar with the slit in front of everything. */
export const shredWallFrag = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D scene; uniform sampler2D dark; uniform sampler2D word;
uniform vec2 stage;    // everything here is in device pixels
uniform vec3 eye;
uniform vec4 ground;   // linear, premultiplied
uniform vec3 mark;
uniform float wide;
uniform vec2 bar;      // half its height; one CSS pixel
uniform float home;    // where the bar rests
uniform float lip;     // height of the line that stays there
uniform float rush;    // how far the bar runs while the shutter is open
uniform vec4 ring;     // focus: left, top, width of the line, on
uniform float staged;  // 1.0 = light falls off across the wall
${glslKit}
float box(float d) { return clamp(d + 0.5, 0.0, 1.0); }
void main() {
  vec2 px = vec2(uv.x, 1.0 - uv.y) * stage;
  float unit = bar.y;
  // The word stands on the wall, a little behind the sheet.
  vec2 mid = stage * 0.5;
  vec2 w = mid + (px - mid) * (4.2 + 0.055) / 4.2;
  vec2 q = vec2((w.x - eye.x) / eye.z / wide + 0.5, 1.0 - (home - w.y) / eye.z);
  vec4 ink = texture(word, clamp(q, 0.0, 1.0)) * step(abs(q.x - 0.5), 0.5) * step(abs(q.y - 0.5), 0.5);
  ink.rgb = max(ink.rgb * (ink.rgb * (ink.rgb * 0.305306011 + 0.682171111) + 0.012522878), ink.rgb / 12.92);
  float under = px.y - eye.y - bar.x;
  float shadow = texture(dark, uv).r * 0.52;
  float close = exp(-max(under, 0.0) / (eye.z * 0.05)) * step(0.0, under) * 0.34;
  shadow = 1.0 - (1.0 - shadow) * (1.0 - close);
  vec4 c = vec4(ink.rgb + ground.rgb * (1.0 - ink.a), ink.a + ground.a * (1.0 - ink.a));
  float fall = 1.0 - staged * 0.16 * smoothstep(0.25, 1.25, length((uv - vec2(0.22, 0.86)) * vec2(0.85, 0.8)));
  c.rgb *= (1.0 - shadow) * fall;
  c.a = 1.0 - (1.0 - c.a) * (1.0 - shadow);
  vec4 s = texture(scene, uv);
  s.rgb *= 1.0 + (fract(sin(dot(floor(gl_FragCoord.xy * 0.71), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.026 * (0.35 + 0.65 * staged); // tooth of the paper
  c = s + c * (1.0 - s.a);
  // The bar: black, with one edge that catches the light.
  float blurred = max(rush, 1.0), d = px.y - eye.y;
  float on = clamp((min(d + bar.x, blurred * 0.5) - max(d - bar.x, -blurred * 0.5)) / blurred, 0.0, 1.0);
  float up = clamp((px.y - eye.y + bar.x) / (2.0 * bar.x), 0.0, 1.0);
  float edge = box(unit * 0.9 - (px.y - eye.y + bar.x)) / blurred;
  vec3 b = mark * (1.0 - 0.12 * up) + (vec3(0.012) * (1.0 - up) + edge * vec3(0.20) * (0.55 + 0.45 * smoothstep(1.0, 0.1, uv.x))) * (1.0 - mark);
  // Where it rests, a lip stays behind: what falls goes in there.
  c = mix(c, vec4(mark, 1.0), box(px.y - (home + bar.x - lip)) * step(0.01, lip));
  c = mix(c, vec4(b, 1.0), on);
  // Focus: the bar grows into a frame around the sheet.
  vec2 r = vec2(min(px.x - ring.x, stage.x - ring.x - px.x), px.y - ring.y);
  float inside = min(r.x, r.y);
  float line = box(inside) * (1.0 - box(inside - ring.z)) * step(px.y, home) * ring.w;
  c = mix(c, vec4(mark, 1.0), line);
  vec3 out3 = c.a > 0.0 ? toSrgb(c.rgb / c.a) : vec3(0.0);
  o = vec4((out3 + dither(gl_FragCoord.xy) * staged) * c.a, c.a);
}`;
